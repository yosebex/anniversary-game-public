import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptRhythmScore,createRhythmMatch,rhythmContributionScores,syncRhythmRoster,viewRhythmMatch} from '../server/rhythm-match.mjs';

const song=globalThis.ArenaRhythmRechartsV6.find(song=>song.id==='agg');
const host={id:'host',name:'요망',team:'blue',seat:'blue-0',rhythmDifficulty:'hard'};
const nari={id:'nari',name:'개나리',team:'blue',seat:'blue-1',bot:true,kind:'boss'};
const audience=count=>Array.from({length:count},(_,i)=>({id:'viewer'+i,name:'시청자 '+i,team:'red',seat:'red-'+i,rhythmDifficulty:i?'easy':'ex'}));
test('Nari and the stand-in use normal charts; a real host keeps their own result',()=>{
 const guest=audience(1)[0],proxy={...host,rehearsalDriver:true};
 for(const song of globalThis.ArenaRhythmRechartsV8.filter(song=>!song.practice)){
  const match=createRhythmMatch('ex',[proxy,nari,guest],0,{},song.id,8,'alliance');
  const end=match.started+match.durationMs+3000,final=viewRhythmMatch(match,host.id,end);
  const opponent=final.results.find(p=>p.id===nari.id),standIn=final.results.find(p=>p.id===host.id);
  assert.equal(final.difficulty,'normal');
  for(const row of [opponent,standIn]){
   assert.equal(row.difficulty,'normal');
   assert.equal(Object.values(row.stats).reduce((a,b)=>a+b,0),song.charts.normal.length);
   assert.equal(row.score,final.seats.find(s=>s.id===row.id).score);
  }
  assert.ok(Math.abs(opponent.score-standIn.score)<60000);
  assert.ok(opponent.score>900000&&standIn.score>900000);
  const live=createRhythmMatch('ex',[host,nari,guest],0,{},song.id,8,'alliance');
  const actual=viewRhythmMatch(live,host.id,end);
  assert.equal(actual.difficulty,'hard');
  assert.equal(actual.results.find(p=>p.id===host.id).score,0);
  assert.equal(actual.results.find(p=>p.id===nari.id).score,opponent.score);
  delete live.botProfiles; // Persisted rooms predating the performer profiles.
  assert.equal(viewRhythmMatch(live,host.id,end).results.find(p=>p.id===nari.id).difficulty,'ex');
 }
});
test('each rehearsing player gets one result and their performed score is eligible for event credit',()=>{
 const [real,standIn]=audience(2);
 const players=[{...host,rehearsalDriver:true},nari,real,{...standIn,rehearsalBot:true}];
 const match=createRhythmMatch('normal',players,0,{},song.id,6,'alliance');
 const view=viewRhythmMatch(match,real.id,match.started+match.durationMs+3000);
 assert.equal(view.results.length,4);
 const scores=rhythmContributionScores(match);
 for(const id of [host.id,standIn.id]){
  const row=view.results.find(p=>p.id===id);assert.ok(row.score>0);
  assert.deepEqual(scores.filter(p=>p.id===id),[{id,score:row.score}]);
 }
 assert.equal(scores.find(p=>p.id===real.id).score,0);
 assert.ok(!scores.some(p=>p.id===nari.id));
});

for(const count of [1,10])test('ally scoring and stable roster with '+count+' viewers',()=>{
 const viewers=audience(count),players=[host,nari,...viewers],guest=viewers[0];
 const match=createRhythmMatch('normal',players,0,{},song.id,6,'alliance');
 const view=now=>viewRhythmMatch(match,guest.id,match.started+now);
 assert.deepEqual(view(0).teamCounts,{blue:2,red:count});
 assert.equal(view(0).seats.filter(seat=>seat.bot).length,1);
 assert.equal(view(0).difficulty,'ex');
 const chart=song.charts.ex;
 const index=chart.findIndex(([head,,tail])=>head>=song.durationMs/4&&!tail),[at]=chart[index];
 const packet={sequence:1,offsetMs:0,chartVersion:6,events:[{at,note:index,delta:0}]};
 const stateTime=match.started+at;
 assert.deepEqual(acceptRhythmScore(match,guest,packet,stateTime),{duplicate:false});
 const prior=view(at),individual=prior.scores.find(score=>score.id===guest.id).score;
 assert.ok(individual>0);
 assert.equal(prior.teams.red,Math.round(individual*100/count)/100);
 assert.equal(prior.teams.blue,prior.seats.find(seat=>seat.id===nari.id).score/2);
 const borrowedSeat={...guest,id:'other'};
 assert.equal(syncRhythmRoster(match,[host,nari,borrowedSeat],stateTime),false);
 assert.equal(acceptRhythmScore(match,borrowedSeat,packet,stateTime).status,409);
 assert.deepEqual(view(at).teams,prior.teams);
 assert.deepEqual(view(at).teamCounts,prior.teamCounts);
 assert.equal(acceptRhythmScore(match,{...guest,seat:'blue-2'},packet,stateTime).duplicate,true);
 assert.equal(acceptRhythmScore(match,{...guest,seat:'blue-2'},{...packet,sequence:2},stateTime).duplicate,false);
 assert.deepEqual(view(at).teams,prior.teams);
 const final=view(match.durationMs+3000);
 assert.equal(final.results.length,count+2);
 assert.equal(final.winner,final.teams.blue>final.teams.red?'blue':'red');
 const own=final.results.find(row=>row.id===guest.id);
 assert.equal(own.stats.perfect,1);
 assert.equal(own.stats.miss,chart.length-1);
 assert.equal(own.score,individual);
 const sectionNotes=chart.filter(([head])=>head>=song.durationMs/4&&head<song.durationMs/2).length;
 assert.deepEqual(own.bestSection,{startMs:song.durationMs/4,endMs:song.durationMs/2,accuracy:100/sectionNotes});
 assert.equal(final.results.find(row=>row.id===host.id).bestSection,null);
});

test('all perfects are one million for a viewer regardless of roster size',()=>{
 const players=[host,nari,...audience(10)],guest=players[2];
 const match=createRhythmMatch('normal',players,0,{},song.id,6,'alliance');
 const chart=song.charts.ex;
 const events=chart.map(([head,,tail],note)=>({note,at:tail??head,delta:0})).sort((a,b)=>a.at-b.at);
 let sequence=0;
 for(const event of events){
  acceptRhythmScore(match,guest,{sequence:++sequence,offsetMs:0,chartVersion:6,events:[event]},match.started+event.at);
 }
 const result=viewRhythmMatch(match,guest.id,match.started+match.durationMs+3000);
 assert.equal(result.results.find(row=>row.id===guest.id).score,1000000);
 assert.equal(result.teams.red,100000);
});

for(const humanCount of [0,3])test('bot-filled viewer team with '+humanCount+' human viewers plays and scores each song',()=>{
 const viewers=audience(humanCount);
 const bots=Array.from({length:10-humanCount},(_,i)=>{
  const slot=humanCount+i;
  return {id:'audience-bot-'+(slot+1),name:'시청자 봇 '+(slot+1),team:'red',seat:'red-'+slot,kind:'audience-bot',bot:true};
 });
 const players=[host,nari,...viewers,...bots];
 for(const track of globalThis.ArenaRhythmRechartsV6){
  const match=createRhythmMatch('normal',players,0,{},track.id,6,'alliance');
  const half=match.started+Math.floor(track.durationMs/2);
  const live=viewRhythmMatch(match,host.id,half);
  const red=live.seats.filter(seat=>seat.team==='red');
  assert.deepEqual(live.teamCounts,{blue:2,red:10});
  assert.deepEqual(live.seats.filter(seat=>seat.boss).map(seat=>seat.id),[nari.id]);
  assert.deepEqual(red.filter(seat=>seat.bot).map(seat=>seat.id),bots.map(bot=>bot.id));
  for(const seat of red){
   if(seat.bot){assert.ok(seat.score>0);assert.ok(seat.judgement);}
   else{assert.equal(seat.score,0);assert.equal(seat.judgement,null);}
  }
  assert.equal(live.teams.red,Math.round(red.reduce((sum,seat)=>sum+seat.score,0)*100/10)/100);
  const endTime=match.started+match.durationMs+3000;
  const final=viewRhythmMatch(match,host.id,endTime);
  assert.deepEqual(final.results,viewRhythmMatch(match,host.id,endTime).results);
  assert.equal(new Set(final.results.map(p=>p.id)).size,12);
  assert.equal(final.results.length,12);
  for(const row of final.results){
   const player=players.find(p=>p.id===row.id),difficulty=player.rhythmDifficulty??match.difficulty;
   assert.equal(row.name,player.name);
   assert.equal(row.team,player.team);
   assert.equal(row.difficulty,difficulty);
   const total=track.charts[difficulty].length;
   assert.equal(Object.values(row.stats).reduce((a,b)=>a+b,0),total);
   assert.equal(row.score,final.seats.find(seat=>seat.id===row.id).score);
   if(player.bot){assert.equal(row.bot,true);assert.ok(row.score>0&&row.score<=1000000);}
   else{assert.equal(row.score,0);assert.equal(row.stats.miss,total);}
  }
  for(const team of ['blue','red']){
   const records=final.results.filter(p=>p.team===team);
   assert.equal(final.teams[team],Math.round(records.reduce((sum,p)=>sum+p.score,0)*100/records.length)/100);
  }
 }
});
test('the sample outro accepts packets matching the room version',()=>{
 const charts=[globalThis.ArenaRhythmRechartsV7,globalThis.ArenaRhythmRechartsV8]
  .map(catalogue=>catalogue.find(song=>song.id==='outro').charts.hard);
 const note=charts[0].findIndex(entry=>entry.length===2);
 assert.ok(note>=0);
 for(const [index,chart] of charts.entries()){
  const chartVersion=7+index,at=chart[note][0];
  const match=JSON.parse(JSON.stringify(createRhythmMatch('hard',[host,nari],0,{},'outro',chartVersion,'alliance')));
  const packet={sequence:1,offsetMs:0,chartVersion,events:[{note,at,delta:0}]};
  assert.equal(acceptRhythmScore(match,host,{...packet,chartVersion:chartVersion===7?8:7},match.started+at).status,409);
  assert.equal(acceptRhythmScore(match,host,packet,match.started+at).duplicate,false);
  const result=viewRhythmMatch(match,host.id,match.started+match.durationMs+3000).results.find(row=>row.id===host.id);
  assert.equal(result.stats.perfect,1);
  assert.equal(result.stats.miss,chart.length-1);
 }
});
