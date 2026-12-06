import test from 'node:test';
import assert from 'node:assert/strict';
import {addRoundViewers,beginContributions,closeWordOpportunities,finalSetContribution,settleContributions,viewContributions,viewTetrisRoundCredit,viewWordRoundCredit} from '../server/contribution-ledger.mjs';

function roster(viewers){
 return [{id:'host',host:true,team:'blue'},{id:'nari',kind:'boss',bot:true,team:'blue'},
  ...viewers.map(id=>({id,name:id,team:'red'}))];
}

test('Tetris ranks earned round and set credit independently, preserving personal play through departures',()=>{
 const state={game:'tetris',matchId:'blocks',hostId:'host',eventMode:'official',matchFormat:'alliance',
  players:roster(['a','b']),allianceLineup:[{id:'a'},{id:'b'}]};
 const bot={id:'audience-bot-1',team:'red',bot:true,kind:'audience-bot'};
 state.players.push(bot);
 beginContributions(state,state.players);
 const personal=(id,lines,attack)=>({id,personal:{lines,attack}});
 const history=[];
 function finish(round,players,records){
  history.push({round,records});
  state.match={game:'tetris',players,blockSeries:{round,roundLimit:5,history,phase:round===5?'finished':'break'}};
  assert.equal(settleContributions(state,round),true);
  assert.equal(settleContributions(state,round),false);
  return viewTetrisRoundCredit(state,null);
 }
 // A departs after clearing a line. Their substitute's extra lines belong to the seat.
 state.allianceLineup[0].withdrawn=true;
 const first=finish(1,[personal('a',1,0),personal('b',1,1),personal(bot.id,0,0)],[
  {id:'a',rating:2,lines:30,attack:12},{id:'b',rating:6},{id:bot.id,rating:0,lines:9,attack:3}]);
 assert.deepEqual(first.entries,{a:0.4,b:1.2});
 assert.deepEqual(first.ranks,{round:{a:2,b:1},total:{a:2,b:1}});
 state.players=roster(['b','late']);
 addRoundViewers(state,state.players);
 const second=finish(2,[personal('a',0,0),personal('b',0,0),personal('late',1,0)],[
  {id:'a',rating:0,lines:35,attack:15},{id:'b',rating:0},{id:'late',rating:2}]);
 assert.deepEqual(second.entries,{b:0,late:0.4});
 assert.deepEqual(second.totals,{a:0.4,b:1.2,late:0.4});
 assert.deepEqual(second.ranks,{round:{late:1,b:2},total:{b:1,a:2,late:2}});
 assert.equal(state.contributionLedger.a.rounds,1);
 assert.deepEqual(viewTetrisRoundCredit(state,'late'),{...second,entries:{late:0.4},totals:{late:0.4}});
 assert.deepEqual(viewTetrisRoundCredit(state,'a').entries,{});
 // Replayed snapshots and earlier disciplines must never change this receipt.
 state.contributionLedger.b.total+=14000;
 history[1].records[1].rating=100;
 assert.deepEqual(viewTetrisRoundCredit(state,null),second);
 state.eventMode='practice';
 assert.equal(viewTetrisRoundCredit(state,null).totals[bot.id],6);
 assert.equal(state.contributionLedger[bot.id],undefined);
 // Rooms settled before receipts were stored can recover personal credit without using the seat totals.
 delete state.contributionProgress.tetrisRounds[1];
 assert.deepEqual(viewTetrisRoundCredit(state,'a').totals,{a:0.4});
 delete history[0].records[0].rating;
 assert.deepEqual(viewTetrisRoundCredit(state,'a').totals,{});
 history.shift();
 assert.deepEqual(viewTetrisRoundCredit(state,'b').entries,{b:0});
 assert.deepEqual(viewTetrisRoundCredit(state,'b').totals,{});
 state.match.blockSeries.phase='playing';
 assert.equal(viewTetrisRoundCredit(state,null),null);
});
function playWordSet(rounds){
 const members=roster(['player','waiting','absent','substitute']);
 const state={game:'word',matchId:'one',matchFormat:'alliance',players:members,
  allianceLineup:[{id:'absent',withdrawn:true}]};
 beginContributions(state,members);
 let score=0,turns=0;
 for(const [index,value] of rounds.entries()){
  const round=index+1;
  if(value!==null){score+=value;turns++;}
  state.match={game:'word',round,roundLimit:7,status:round===7?'finished':'break',
   contributions:[{ranked:true,playerId:'player',score,turns},{ranked:false,playerId:'substitute',score:90*round,turns:round}],
   unofferedViewerIds:['waiting','absent','outsider',...(value===null?['player','player']:[])]};
  assert.equal(settleContributions(state,round),true);
  assert.equal(settleContributions(state,round),false);
 }
 return state;
}

test('a missed opportunity is valued like the mean played round irrespective of its position',()=>{
 const sets=[
  [null,100,null,50,null,0,null],
  [0,null,50,null,null,null,100],
  [0,100,null,null,null,50,null],
 ];
 for(const rounds of sets){
  const state=playWordSet(rounds);
  assert.deepEqual(Object.keys(state.contributionLedger),['player']);
  assert.equal(viewContributions(state.contributionLedger,'player').me.points,50);
  assert.equal(state.contributionLedger.player.rounds,7);
  assert.equal(finalSetContribution(state,'player'),50);
  assert.equal(finalSetContribution(state,'waiting'),0);
  closeWordOpportunities(state);
  assert.equal(state.contributionLedger.player.total,50*140);
 }
});

test('an interrupted word set settles only completed rounds, including eligible waits',()=>{
 const state=playWordSet([100,null,50]);
 assert.equal(state.contributionLedger.player.rounds,2);
 closeWordOpportunities(state);
 closeWordOpportunities(state);
 assert.equal(state.contributionLedger.player.total,225*20);
 assert.equal(state.contributionLedger.player.rounds,3);
 assert.equal(state.contributionLedger.player.latest.units,125*20);
});

test('a word break exposes only that round’s actual credit or eligible wait',()=>{
 const played=playWordSet([0,81]),waited=playWordSet([81,null]);
 const grant={status:'credited',points:81/7},wait={status:'waiting'};
 assert.deepEqual(viewWordRoundCredit(played,null),{matchId:'one',round:2,entries:{player:grant,waiting:wait},totals:{player:81/7,waiting:0,absent:0,substitute:0},ranks:{round:{player:1},total:{player:1}}});
 assert.deepEqual(viewWordRoundCredit(waited,'player').entries,{player:wait});
 assert.deepEqual(viewWordRoundCredit(waited,'player').totals,{player:81/7});
 // A later departure cannot undo a completed wait. Legacy records use the saved waiting list.
 waited.allianceLineup.push({id:'player',withdrawn:true});
 assert.deepEqual(viewWordRoundCredit(waited,'player').entries,{player:wait});
 delete played.contributionProgress.wordOpportunities.waiting.lastWaitingRound;
 assert.deepEqual(viewWordRoundCredit(played,'waiting').entries,{waiting:wait});
 for(const id of ['absent','substitute','host','newcomer'])assert.deepEqual(viewWordRoundCredit(played,id).entries,{});
 played.matchId='next';
 assert.equal(viewWordRoundCredit(played,null),null);
 delete played.contributionProgress;
 assert.deepEqual(viewWordRoundCredit(played,null),{matchId:'next',round:2,entries:{},totals:{},ranks:{round:{},total:{}}});
});

test('a break shows unrounded credit from this word set alone even after a prior set',()=>{
 const state=playWordSet([81,82,0]);
 state.contributionLedger.player.total+=14000;
 state.contributionLedger.player.games.word+=14000;
 assert.deepEqual(viewWordRoundCredit(state,'player').totals,{player:163/7});
 assert.deepEqual(viewWordRoundCredit(state,'host').totals,{});
 state.contributionProgress.partialWordHistory=true;
 assert.deepEqual(viewWordRoundCredit(state,'player').totals,{player:null});
});

test('final standings use makeup in the set total and keep last-round credit separate and private',()=>{
 const rounds={a:[100,null,null,null,null,null,50],b:[40,40,40,40,40,40,60],c:[0,null,null,null,null,null,null],d:Array(7).fill(null)};
 const players=roster(Object.keys(rounds)),state={game:'word',matchId:'word-set',eventMode:'official',matchFormat:'alliance',players};
 beginContributions(state,players);
 for(let i=0;i<7;i++){
  const contributions=Object.entries(rounds).map(([id,scores])=>{
   const played=scores.slice(0,i+1).filter(value=>value!==null);
   return {ranked:true,team:'red',playerId:id,score:played.reduce((sum,value)=>sum+value,0),turns:played.length};
  });
  state.match={game:'word',round:i+1,roundLimit:7,status:i===6?'finished':'break',contributions,
   unofferedViewerIds:Object.keys(rounds).filter(id=>rounds[id][i]===null)};
  assert.ok(settleContributions(state,i));
 }
 const host=viewWordRoundCredit(state,null),viewer=viewWordRoundCredit(state,'a');
 assert.deepEqual(host.entries,{a:{status:'credited',points:50/7},b:{status:'credited',points:60/7}});
 assert.deepEqual(host.totals,{a:75,b:300/7,c:0,d:0});
 assert.deepEqual(host.ranks,{round:{b:1,a:2},total:{a:1,b:2,c:3}});
 assert.deepEqual(viewer.ranks,host.ranks);
 assert.deepEqual(viewer.entries,{a:host.entries.a});
 assert.deepEqual(viewer.totals,{a:75});
 assert.equal(finalSetContribution(state,'a'),75);
 assert.equal(settleContributions(state,8),false);
 assert.deepEqual(viewWordRoundCredit(state,null),host);
});

test('seven attended rounds with one perfect opportunity can earn 100, no play earns zero',()=>{
 const state=playWordSet([null,null,null,100,null,null,null]);
 assert.equal(finalSetContribution(state,'player'),100);
 assert.equal(finalSetContribution(state,'waiting'),0);
 assert.equal(finalSetContribution(state,'host'),null);
});

test('racing contribution uses the course record and credits each viewer once per course',()=>{
 const state={game:'racing',matchFormat:'alliance'};
 for(const [index,track] of ['harbor','harbor','orchard','workshop','glacier','metro'].entries()){
  state.players=roster(index===0?['a']:['a','b']);
  state.matchId='race-'+index;
  beginContributions(state,state.players);
  const rows=state.players.map(p=>({id:p.id,points:p.id==='a'?0:30,contributionRating:64}));
  state.match={game:'racing',status:'finished',rounds:[{track,rows}]};
  assert.equal(settleContributions(state,index),true);
  if(index===1){
   assert.equal(rows.find(p=>p.id==='a').previouslyCredited,true);
   assert.equal(rows.find(p=>p.id==='b').previouslyCredited,undefined);
  }
  assert.equal(settleContributions(state,index),false);
 }
 for(const id of ['a','b']){
  assert.equal(state.contributionLedger[id].rounds,5);
  assert.equal(viewContributions(state.contributionLedger,id).me.points,64);
  assert.equal(finalSetContribution(state,id),64);
 }
});
