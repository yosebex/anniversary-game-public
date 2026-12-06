import assert from 'node:assert/strict';
import test from 'node:test';
import {beginContributions,settleContributions,viewContributions,viewFpsRoundCredit} from '../server/contribution-ledger.mjs';
import {fpsHeatRoster,fpsHeatSchedule} from '../server/lobby-roster.mjs';
import {acceptRhythmScore,createRhythmMatch,currentRhythmChartVersion,finishedRhythmChains} from '../server/rhythm-match.mjs';

function alliance(game,count){
 const viewers=Array.from({length:count},(_,i)=>({id:'viewer'+i,name:'시청자 '+i,team:'red',seat:'red-'+i}));
 const players=[
  {id:'host',name:'요망',team:'blue',seat:'blue-0',host:true},
  {id:'nari',name:'개나리',team:'blue',seat:'blue-1',bot:true,kind:'boss'},
  ...viewers
 ];
 return {viewers,state:{game,matchFormat:'alliance',players}};
}

function checkStandings(state,viewers,rounds,points){
 const display=viewContributions(state.contributionLedger,viewers[0].id);
 assert.equal(display.rows.length,viewers.length);
 assert.equal(display.me.points,points);
 for(const {id} of viewers){
  const row=display.rows.find(row=>row.id===id);
  assert.equal(row.rounds,rounds);
  assert.equal(row.games[state.game],points);
  assert.equal(row.points,points);
  assert.equal(row.rank,1);
 }
}

test('one through ten FPS viewers each earn the same award for the same KDA over the rotation',()=>{
 for(let count=1;count<=10;count++){
  const {state,viewers}=alliance('fps',count);
  const schedule=fpsHeatSchedule(state.players);
  state.fpsSet={};
  for(const [index,pair] of schedule.entries()){
   const players=fpsHeatRoster(state.players,pair);
   state.matchId='heat-'+index;
   beginContributions(state,players);
   const rows=players.map(({id})=>({id,kills:4,deaths:2,assists:2}));
   state.match={game:'fps',status:'finished',finals:index===schedule.length-1,results:{rows}};
   assert.equal(settleContributions(state,300000),true);
  }
  checkStandings(state,viewers,1,75);
 }
});

test('FPS recaps show shared opponent ratings and only authorized viewer scores and heat comparisons',()=>{
 const {state,viewers}=alliance('fps',2);
 state.eventMode='practice';
 state.fpsSet={heats:[]};
 const filler={id:'bot',name:'시청자 봇',seat:'red-9',team:'red',kind:'audience-bot',bot:true};
 const [host,nari]=state.players;
 const first=[host,nari,viewers[0],filler].map(p=>({...p,kills:4,assists:2,deaths:2}));
 Object.assign(first[1],{kills:2,assists:0});
 // The human left after one kill. Their substitute's remaining kills count only for the team.
 first[2].personal={id:viewers[0].id,kills:1,assists:0,deaths:1};
 first.push({...viewers[0],id:'unverified',kills:8,assists:3,deaths:1,personal:null});
 const second=[host,nari,viewers[1],filler].map(p=>({...p,kills:0,assists:0,deaths:2}));
 Object.assign(second[1],{kills:4,deaths:1});
 for(const [i,rows] of [first,second].entries()){
  const heat={rows};
  state.matchId='fps-'+i;
  state.match={game:'fps',status:'finished',round:i+1,results:heat,finals:i===1};
  state.fpsSet.heats.push(heat);
  beginContributions(state,rows);
  if(i===0)state.players=state.players.filter(p=>p.id!==viewers[0].id);
  assert.equal(settleContributions(state,1),true);
  assert.equal(settleContributions(state,1),false);
 }
 const opponents={yomang:{id:'host',rounds:2,ratingSum:75,averageRating:38},nari:{id:'nari',rounds:2,ratingSum:130,averageRating:65}};
 const viewer0={round:1,yomang:'loss',nari:'tie'},viewer1={round:2,yomang:'tie',nari:'loss'};
 assert.deepEqual(viewFpsRoundCredit(state,null),{round:2,opponents,entries:{viewer1:0,bot:0},totals:{viewer0:50,viewer1:0,bot:75},
  comparisons:{viewer0,viewer1,bot:viewer1}});
 assert.deepEqual(viewFpsRoundCredit(state,'viewer0'),{round:2,opponents,entries:{},totals:{viewer0:50},comparisons:{viewer0}});
 assert.deepEqual(viewFpsRoundCredit(state,'viewer1'),{round:2,opponents,entries:{viewer1:0},totals:{viewer1:0},comparisons:{viewer1}});
 assert.deepEqual(viewFpsRoundCredit(state,'unverified'),{round:2,opponents,entries:{},totals:{},comparisons:{}});
 state.eventMode='official';
 assert.deepEqual(viewFpsRoundCredit(state,null),{round:2,opponents,entries:{viewer1:0},totals:{viewer0:50,viewer1:0},comparisons:{viewer0,viewer1}});
 assert.deepEqual(state.skillAwards.fps.comparisons,{viewer0:{yomang:'loss',nari:'tie'},viewer1:{yomang:'tie',nari:'loss'}});
 assert.deepEqual(Object.keys(state.contributionLedger),['viewer0','viewer1']);
 // A room upgraded between heats still has the first heat's official skill record.
 delete state.fpsSet.creditedRounds[1];
 assert.deepEqual(viewFpsRoundCredit(state,'viewer0'),{round:2,opponents,entries:{},totals:{},comparisons:{viewer0}});
});

test('one through ten rhythm viewers earn the same contribution for the same four-song performance',()=>{
 const songs=globalThis.ArenaRhythmRechartsV6;
 for(let count=1;count<=10;count++){
  const {state,viewers}=alliance('rhythm',count);
  state.rhythmSet={songs:songs.map(song=>song.id),round:0};
  for(const song of songs){
   state.rhythmSet.round++;
   state.matchId=song.id;
   state.match=createRhythmMatch('easy',state.players,0,{},song.id,6,'alliance');
   beginContributions(state,state.players);
   const chart=song.charts.easy;
   const taps=chart.map(([at,,tail],note)=>({at,note,tail})).filter(tap=>tap.tail===undefined);
   const replay=taps.slice(0,Math.round(chart.length/4));
   for(const player of viewers){
    for(const [i,{at,note}] of replay.entries()){
     const packet={sequence:i+1,offsetMs:0,chartVersion:6,events:[{note,at,delta:0}]};
     assert.deepEqual(acceptRhythmScore(state.match,player,packet,state.match.started+at),{duplicate:false});
    }
   }
   assert.equal(settleContributions(state,state.match.started+state.match.durationMs+3000),true);
  }
  checkStandings(state,viewers,4,25);
 }
});

test('the warmup leaves no chain or contribution, and five perfect scored songs award exactly 100 points',()=>{
 const songs=globalThis.ArenaRhythmRechartsV8;
 for(const count of [1,10]){
  const {state,viewers}=alliance('rhythm',count);
  state.rhythmSet={songs:songs.map(song=>song.id),round:0};
  for(const song of songs){
   state.rhythmSet.round++;
   state.matchId=song.id;
   const priorChains=Object.fromEntries(viewers.map(p=>[p.id,{combo:42,streak:42}]));
   state.match=createRhythmMatch('easy',state.players,0,priorChains,song.id,currentRhythmChartVersion,'alliance');
   const end=state.match.started+state.match.durationMs+3000;
   beginContributions(state,state.players);
   for(const p of viewers)state.match.scores[p.id].score=song.charts.easy.length*100;
   if(song.practice){
    assert.equal(state.match.scores[viewers[0].id].chain.combo,0);
    assert.deepEqual(finishedRhythmChains(state.match,end),{});
    assert.equal(settleContributions(state,end),false);
    assert.equal(state.contributionLedger,undefined);
    assert.equal(state.skillSeries,undefined);
    continue;
   }
   assert.equal(settleContributions(state,end),true);
   assert.equal(settleContributions(state,end),false);
   const scored=state.rhythmSet.round-1;
   checkStandings(state,viewers,scored,scored*20);
  }
  assert.equal(state.skillSeries.rhythm.scores[viewers[0].id],5000000);
 }
});
