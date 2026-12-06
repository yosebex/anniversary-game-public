import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {roomApi} from '../server/lobby.mjs';
import {currentRhythmChartVersion} from '../server/rhythm-match.mjs';
import {TRACKS} from '../dist/race-track-art.js';

function room(t){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
 t.after(()=>sql.close());
 const DB={prepare(query){return {bind(...args){return {
  first:async()=>sql.prepare(query).get(...args)??null,run:async()=>({meta:sql.prepare(query).run(...args)})
 };}};}};
 const env={DB,LOCAL_TRUSTED:true},code='공식방12';
 let now=Date.now();t.mock.method(Date,'now',()=>now);
 function client(){
  const cookies=new Map();let session;
  async function send(path,body,expected){
   const url=new URL('/api/room/'+path,'https://arena.test');
   const headers={'Content-Type':'application/json',Cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')};
   const options=body===null?{headers:{...headers,Authorization:'Bearer '+session.token}}:
    {headers,method:'POST',body:JSON.stringify({code,...(session?{token:session.token}:{}),...body})};
   if(body===null)url.searchParams.set('code',code);
   const response=await roomApi(new Request(url,options),env);
   for(const value of response.headers.getSetCookie()){
    const [key,token]=value.split(';')[0].split('=');cookies.set(key,token);
   }
   const data=await response.json();
   assert.equal(response.status,expected,path+' '+JSON.stringify(data.error??''));
   if(data.token)session={token:data.token,id:data.playerId};
   return data;
  }
  return {post:(path,data={},status=200)=>send(path,data,status),get:()=>send('state',null,200),
   status:status=>send('state',null,status),event:(action,data={},status=200)=>send('event',{...data,action},status),
   get id(){return session?.id;}};
 }
 const host=client();
 async function start(game,names=['시청자'],beforeReady,startData={}){
  await host.post('create',{nickname:'요망',matchFormat:'alliance'});
  await host.event('mode',{mode:'official'});
  await host.post('game',{game});
  const viewers=[];
  for(const nickname of names){
   const v=client();await v.post('join',{nickname});viewers.push(v);
  }
  if(beforeReady)await beforeReady(viewers);
  for(const v of viewers)await v.post('ready',{ready:true});
  const first=await host.post('start',{...(game==='rhythm'?{rhythmSet:true,rhythmChartVersion:currentRhythmChartVersion}:{}),...startData});
  return {first,viewers};
 }
 async function waitTo(when,participants){
  while(now<when){
   now=Math.min(when,now+25000);
   for(const p of participants)await p.get();
  }
 }
 function seed(change){
  const state=JSON.parse(sql.prepare('SELECT state FROM arena_rooms WHERE code=?').get(code).state);
  change(state);sql.prepare('UPDATE arena_rooms SET state=?,revision=revision+1 WHERE code=?').run(JSON.stringify(state),code);
 }
 return {host,client,start,waitTo,seed,code,get now(){return now;}};
}

for(const game of ['word','tetris']){
 const limit=game==='word'?7:5;
 test(game+' records all '+limit+' rounds through ready/start and saves full-sport score on the last snapshot',async t=>{
  const f=room(t),{first,viewers:[player]}=await f.start(game);
  const matchId=first.matchId;
  for(let round=1;round<=limit;round++){
   const final=round===limit,phase=final?'finished':'break';
   const players=first.players.map(p=>({...p,personal:{lines:p.id===player.id?50:0,attack:0}}));
   const contrib=first.players.map(p=>({playerId:p.id,score:(p.id===player.id?100:10)*round,turns:round,ranked:true}));
   const header={game,round,roundLimit:limit,started:f.now,clockAt:f.now,winner:final?'red':null};
   const snapshot=(phase,status)=>game==='word'?{...header,status:phase,scores:{blue:50,red:100},contributions:contrib}:
    {...header,status,blockSeries:{phase,round,roundLimit:limit,creditVersion:first.match.tetrisCreditVersion,clockAt:f.now,score:{blue:1,red:4}},players};
   if(round>1)await f.host.post('snapshot',{matchId,match:snapshot('playing','playing'),checkpoint:{}});
   await f.host.post('snapshot',{matchId,match:snapshot(phase,final?'finished':'playing'),checkpoint:{}});
   await f.host.get();
   if(!final){
    await player.post('round-ready',{matchId,round});
    await f.host.post('round-start',{matchId,round});
   }
  }
  const {event}=await f.host.event('view');
  assert.equal(event.ranking[0].rounds,limit);
  assert.equal(event.ranking[0].points,game==='tetris'?57:100);
  assert.equal(event.sports[game].winner,'viewers');assert.equal(event.marbles[0].winners[0].id,player.id);
 });
}

for(const game of ['word','tetris']){
 test(game+' admits a prepared mid-round joiner in round four, with no round-three record',async t=>{
  const f=room(t),{first,viewers:[existing]}=await f.start(game);
  const {matchId}=first;
  const snapshot=(round,phase,players=first.players)=>f.host.post('snapshot',{matchId,checkpoint:{},match:{
   game,round,roundLimit:7,status:game==='word'?phase:'playing',clockAt:f.now,scores:{blue:0,red:0},players,
   contributions:players.filter(p=>p.team==='red').map(p=>({playerId:p.id,ranked:true,turns:p.id===existing.id?round:1,score:p.id===existing.id?round*80:100})),
   blockSeries:game==='tetris'?{round,roundLimit:5,phase,creditVersion:first.match.tetrisCreditVersion,clockAt:f.now,score:{blue:0,red:0}}:undefined
  }});
  for(let round=1;round<=2;round++){
   await snapshot(round,'break');
   await existing.post('round-ready',{matchId,round});
   await f.host.post('round-start',{matchId,round});
   await snapshot(round+1,'playing');
  }
  const late=f.client();
  const waiting=await late.post('join',{nickname:'새 참가자'});
  assert.equal(waiting.phase,'lobby');assert.equal(waiting.match,null);
  assert.deepEqual(waiting.nextRoundEntry,{round:4,ready:false,locked:false});
  await late.post('action',{action:'left'},409);
  await late.post('round-join-ready',{matchId,round:3,ready:true},409);
  await late.post('round-join-ready',{matchId,round:4,ready:true});
  await late.post('join',{nickname:'새 참가자',resumeKey:waiting.resumeKey});
  assert.equal((await late.get()).nextRoundEntry.ready,true);
  assert.equal((await late.event('view')).event.me.firstPlayedAt,null);
  assert.ok((await f.host.get()).players.every(p=>p.id!==late.id));
  const rest=await snapshot(3,'break');
  assert.deepEqual(rest.roundQueue,{ready:1,total:1});
  await existing.post('round-ready',{matchId,round:3});
  const next=await f.host.post('round-start',{matchId,round:3});
  assert.equal((await late.get()).nextRoundEntry.locked,true);
  await late.post('action',{action:'left'},409);
  assert.equal((await late.event('view')).event.me.firstPlayedAt,null);
  const players=next.players.map(p=>({...p,personal:{lines:p.id===late.id?50:0,attack:0}}));
  await snapshot(4,'playing',players);
  assert.equal((await late.get()).phase,'playing');
  assert.equal((await late.event('view')).event.me.rounds,1);
  await snapshot(4,'break',players);
  const result=(await late.event('view')).event.me;
  assert.equal(result.rounds,1);assert.ok(result.points>0);
  await late.post('round-ready',{matchId,round:4});
 });
}

test('official FPS weapon selection and spectator wait are not appearances; two heats score exactly once',async t=>{
 const f=room(t),{first,viewers}=await f.start('fps',['첫째','둘째','셋째']);
 const [a,b,c]=viewers;
 assert.equal((await c.get()).fpsSpectator,true);
 assert.equal((await f.host.event('view')).event.ranking.length,0);
 let heat=first;
 for(let round=1;round<=2;round++){
  const {matchId}=heat;
  const run=await f.host.post('fps-go',{matchId});
  await f.waitTo(run.match.playStartsAt,[...viewers,f.host]);
  const attend=(await f.host.event('view')).event.ranking;
  assert.deepEqual(new Set(attend.map(p=>p.id)),new Set((round===1?[a,b]:viewers).map(p=>p.id)));
  assert.equal((await c.get()).fpsSpectator,round===1);
  await f.waitTo(run.match.playEndsAt,[...viewers,f.host]);
  const rows=heat.players.map(p=>({seat:p.seat,kills:p.team==='red'?12:3,assists:0,deaths:3}));
  await f.host.post('fps-finish',{matchId,rows});
  heat=await f.host.get();
 }
 const {event}=await f.host.event('view');
 assert.equal(event.sports.fps.winner,'viewers');
 assert.equal(event.ranking.length,3);
 assert.ok(event.ranking.every(p=>p.rounds===1&&p.points===80));
 assert.equal(event.marbles[0].candidateCount,3);
});

test('a FPS viewer joining the last scheduled heat gets the next heat once',async t=>{
 const f=room(t),{first,viewers}=await f.start('fps',['첫째','둘째']);
 const run=await f.host.post('fps-go',{matchId:first.matchId});
 await f.waitTo(run.match.playStartsAt,[...viewers,f.host]);
 const late=f.client(),entry=await late.post('join',{nickname:'세 번째'});
 assert.equal(entry.fpsSpectator,true);assert.equal(entry.fpsNextRound,2);
 assert.equal(entry.match.roundLimit,2);
 assert.equal((await late.event('view')).event.me.firstPlayedAt,null);
 await f.waitTo(run.match.playEndsAt,[...viewers,late,f.host]);
 await f.host.post('fps-finish',{matchId:first.matchId,rows:first.players.map(p=>({seat:p.seat,kills:0,assists:0,deaths:0}))});
 const next=await late.get();
 assert.equal(next.match.round,2);assert.equal(next.fpsSpectator,false);
 assert.equal(next.players.filter(p=>p.team==='red'&&p.bot).length,1);
 assert.equal((await late.event('view')).event.me.firstPlayedAt,null);
 const start=await f.host.post('fps-go',{matchId:next.matchId});
 await f.waitTo(start.match.playStartsAt,[...viewers,late,f.host]);
 assert.equal((await late.event('view')).event.me.rounds,1);
});

test('official rhythm counts the five scored songs once, excluding the intro from attendance, predictions, awards and team scores',async t=>{
 const f=room(t),{first,viewers:[v]}=await f.start('rhythm',['연주자']);
 const schedule=['intro','haengs','sul-dambae','agg','inbusaeng','outro'];
 let stage=first;
 for(let round=1;round<=schedule.length;round++){
  const {match,matchId}=stage;
  assert.equal(match.songId,schedule[round-1]);
  assert.equal(match.practice,round===1);
  assert.equal(match.set.scoredRound,round-1);
  assert.equal(match.set.scoredTotal,5);
  if(round===1){
   await v.event('predict',{name:'연주자',team:'ai'});
   const chart=globalThis.ArenaRhythmRechartsV8[0].charts.normal,note=chart.length-1,[head,,tail]=chart[note],at=tail??head;
   await f.waitTo(match.started+at,[v,f.host]);
   const played=await v.post('rhythm-score',{matchId,sequence:1,chartVersion:match.chartVersion,offsetMs:0,events:[{note,at,delta:0}]});
   assert.ok(played.match.performance.chain.combo>0);
  }else if(round===2){
   assert.equal((await v.get()).match.performance.chain.combo,0);
  }
  await f.waitTo(match.started+match.durationMs+3000,[v,f.host]);
  stage=await f.host.get();
  assert.equal(stage.match.status,'finished');
  if(round===1){
   const {event}=await v.event('view');
   assert.equal(event.me.firstPlayedAt,null);
   assert.equal(event.me.prediction,'ai');
   assert.equal(stage.match.winner,null);
   assert.ok(stage.match.results.some(row=>row.id===v.id&&row.score>0));
   assert.deepEqual(stage.contribution.rows,[]);
   assert.deepEqual(stage.skill.awards,[]);
  }
  if(round<schedule.length){
   if(round===1){
    assert.deepEqual((await f.host.get()).rhythmSongs.map(song=>song.id),['sul-dambae','agg','inbusaeng','haengs','outro']);
    await v.post('rhythm-song',{matchId,round,songId:'haengs'},403);
    await f.host.post('rhythm-song',{matchId:'previous-match',round,songId:'haengs'},409);
    assert.equal((await f.host.post('rhythm-song',{matchId,round,songId:'haengs'})).match.set.nextSong.id,'haengs');
    assert.equal((await v.get()).match.set.nextSong.id,'haengs');
   }
   await v.post('round-ready',{round,matchId});
   stage=await f.host.post('round-start',{round,matchId});
   assert.notEqual(stage.matchId,matchId);
  }
 }
 const {event}=await f.host.event('view');
 assert.equal(event.ranking[0].rounds,5);
 assert.equal(event.ranking[0].points,0);
 assert.equal((await v.event('view')).event.me.prediction,'viewers');
 assert.equal(event.sports.rhythm.winner,'ai');
 assert.equal(event.marbles.length,1);
});

test('official rhythm can start with a selected scored track and skip warmup',async t=>{
 const f=room(t),{first,viewers:[viewer]}=await f.start('rhythm',['연주자'],async()=>{
  await f.host.post('rhythm-song',{songId:'outro'});
 });
 assert.equal(first.match.chartVersion,first.rhythmChartVersion);
 assert.equal(first.match.songId,'outro');
 assert.equal(first.match.practice,false);
 assert.equal(first.match.set.scoredRound,1);
 assert.equal(first.match.set.total,5);
 await f.host.post('rhythm-song',{matchId:first.matchId,round:1,songId:'agg'},409);
 await f.waitTo(first.match.started,[viewer,f.host]);
 assert.equal((await viewer.event('view')).event.me.rounds,1);
});

test('a rejected official chart version leaves the room ready for the advertised version',async t=>{
 const f=room(t),viewer=f.client();
 const lobby=await f.host.post('create',{nickname:'요망',matchFormat:'alliance'});
 await f.host.event('mode',{mode:'official'});
 await f.host.post('rhythm-song',{songId:'outro'});
 await viewer.post('join',{nickname:'연주자'});
 await viewer.post('ready',{ready:true});
 await f.host.post('start',{rhythmSet:true,rhythmChartVersion:7},409);
 assert.equal((await f.host.get()).phase,'lobby');
 const {match}=await f.host.post('start',{rhythmSet:true,rhythmChartVersion:lobby.rhythmChartVersion});
 assert.equal(match.chartVersion,currentRhythmChartVersion);
 assert.equal(match.songId,'outro');
 assert.equal(match.set.scoredTotal,5);
});

test('a rhythm viewer can prepare and set their difficulty for the next song only',async t=>{
 const f=room(t),{first,viewers:[v]}=await f.start('rhythm');
 const late=f.client(),{matchId,match}=first;
 const entry=await late.post('join',{nickname:'새 연주자'});
 assert.equal(entry.nextRoundEntry.round,2);
 assert.equal(entry.nextRoundEntry.scoredRound,1);
 await late.post('rhythm-score',{matchId},409);
 await late.post('rhythm-config',{difficulty:'hard'});
 await late.post('round-join-ready',{matchId,round:2,ready:true});
 await late.post('rhythm-config',{difficulty:'easy'},409);
 assert.equal((await f.host.get()).match.teamCounts.red,1);
 await f.waitTo(match.started+match.durationMs+3000,[v,late,f.host]);
 await v.post('round-ready',{matchId,round:1});
 const next=await f.host.post('round-start',{matchId,round:1});
 assert.equal(next.match.teamCounts.red,2);
 assert.equal((await late.get()).match.difficulty,'hard');
 assert.equal((await late.event('view')).event.me.firstPlayedAt,null);
 await f.waitTo(next.match.started,[v,late,f.host]);
 assert.equal((await late.event('view')).event.me.rounds,1);
});

test('stopping during the official intro allows a fresh warmup without consuming a result or appearance',async t=>{
 const f=room(t),{first,viewers:[v]}=await f.start('rhythm');
 await f.waitTo(first.match.started+1500,[v,f.host]);
 await f.host.post('end',{matchId:first.matchId});
 await v.post('ready',{ready:true});
 const restart=await f.host.post('start',{rhythmSet:true,rhythmChartVersion:currentRhythmChartVersion});
 assert.notEqual(restart.matchId,first.matchId);
 assert.equal(restart.match.songId,'intro');
 const {event}=await v.event('view');
 assert.equal(event.me.firstPlayedAt,null);
 assert.equal(event.me.rounds,0);
 assert.equal(event.marbles.length,0);
});

async function finishRace(f,participants){
 await f.waitTo(f.now+3400,[...participants,f.host]);
 // Let the authoritative tick adjudicate the crossings and write the result.
 f.seed(state=>{for(const [i,car] of state.match.cars.entries())car.finished=state.match.time+i;});
 await f.waitTo(f.now+200,[...participants,f.host]);
 const board=await f.host.get();
 assert.equal(board.match.status,'finished');
 return board;
}

for(const game of ['word','tetris','racing']){
 test(game+' opening warmup can restart in its reservation and admits prepared viewers into a fresh scored round one',async t=>{
  const f=room(t),opening={openingWarmup:true};
  const {first,viewers:[viewer]}=await f.start(game,['시청자'],undefined,opening);
  assert.equal(first.match.warmup,true);
  const reserved=(await f.host.event('view')).event.sports[game].seriesId;
  await f.host.post('end',{matchId:first.matchId});
  await viewer.post('ready',{ready:true});
  const practice=await f.host.post('start',opening),{matchId}=practice;
  assert.equal(practice.match.warmup,true);
  assert.notEqual(matchId,first.matchId);
  assert.equal((await f.host.event('view')).event.sports[game].seriesId,reserved);
  const late=f.client(),entry=await late.post('join',{nickname:'교대 선수'});
  assert.deepEqual(entry.nextRoundEntry,{round:1,ready:false,locked:false});
  await late.post('round-join-ready',{matchId,round:1,ready:true});
  const resumed=await late.post('join',{nickname:'교대 선수',resumeKey:entry.resumeKey});
  assert.equal(resumed.nextRoundEntry.ready,true);
  // The host simulates word/Tetris locally and posts the board. Give the practice
  // board a winning team and maximum personal scores so accidental credit is visible.
  function hostBoard(stage,warmup,phase){
   const players=stage.players.map(p=>({...p,personal:{lines:120,attack:60}}));
   const header={game,round:1,roundLimit:warmup?1:game==='word'?7:5,clockAt:f.now,started:f.now,
    ...(warmup?{warmup:true}:{}),players,winner:phase==='finished'?'red':null};
   return game==='word'?{...header,status:phase,scores:{blue:0,red:100},
    contributions:players.map(p=>({playerId:p.id,ranked:true,score:100,turns:1}))}:
    {...header,status:phase==='finished'?'finished':'playing',blockSeries:{round:1,roundLimit:header.roundLimit,
     phase,creditVersion:stage.match.tetrisCreditVersion,score:{blue:0,red:1},clockAt:f.now}};
  }
  const board=game==='racing'?await finishRace(f,[viewer,late]):
   await f.host.post('snapshot',{matchId,match:hostBoard(practice,true,'finished'),checkpoint:{}});
  const ready=game==='word'?board.wordReadiness:board.roundReadiness;
  assert.equal(ready.round,0);
  assert.deepEqual(board.roundQueue,{ready:1,total:1});
  assert.equal(ready.total,1);
  assert.deepEqual(board.contribution.rows,[]);
  assert.deepEqual(board.skill.awards,[]);
  const warmupEvent=(await viewer.event('view')).event;
  assert.equal(warmupEvent.predictionClosedAt,null);
  assert.equal(warmupEvent.me.firstPlayedAt,null);
  assert.equal(warmupEvent.me.rounds,0);assert.equal(warmupEvent.me.points,0);
  assert.equal(warmupEvent.sports[game].winner,undefined);
  assert.deepEqual(warmupEvent.marbles,[]);
  if(game==='racing'){
   assert.equal(board.match.rounds[0].track,'practice');
   assert.deepEqual(new Set(board.raceTracks.map(track=>track.id)),new Set(TRACKS.map(track=>track.id)));
   await f.host.post('race-track',{matchId,round:0,trackId:TRACKS[1].id});
  }
  await f.waitTo(f.now+30000,[f.host,viewer,late]);
  assert.equal((await viewer.get()).matchId,matchId);
  await f.host.post('round-start',{matchId,round:0},409);
  await viewer.post('round-ready',{matchId,round:0});
  const main=await f.host.post('round-start',{matchId,round:0});
  assert.notEqual(main.matchId,matchId);
  assert.ok(!main.match.warmup);
  if(game==='tetris')assert.equal(main.match.tetrisCreditVersion,2);
  assert.equal((await late.get()).phase,'playing');
  assert.ok(main.players.some(p=>p.id===late.id));
  await f.host.post('round-start',{matchId,round:0},409);
  let scored;
  if(game==='racing'){
   assert.equal(main.match.set.round,1);assert.equal(main.match.set.total,TRACKS.length);
   assert.equal(TRACKS[main.match.round].id,TRACKS[1].id);
   assert.deepEqual(main.match.points,{blue:0,red:0});assert.deepEqual(main.match.rounds,[]);
   scored=await finishRace(f,[viewer,late]);
  }else{
   await f.host.post('snapshot',{matchId,match:hostBoard(practice,true,'finished'),checkpoint:{}},409);
   await viewer.post('action',{matchId,action:game==='tetris'?'left':'나무'},409);
   await f.host.post('snapshot',{matchId:main.matchId,match:hostBoard(main,false,'playing'),checkpoint:{}});
   scored=await f.host.post('snapshot',{matchId:main.matchId,match:hostBoard(main,false,'break'),checkpoint:{}});
  }
  assert.equal((game==='word'?scored.wordReadiness:scored.roundReadiness).round,1);
  const event=(await f.host.event('view')).event;
  assert.equal(event.sports[game].seriesId,reserved);
  assert.deepEqual(new Set(event.ranking.map(p=>p.id)),new Set([viewer.id,late.id]));
  assert.ok(event.ranking.every(p=>p.rounds===1&&p.points===(game==='word'?14:20)));
  assert.deepEqual(event.marbles,[]);
 });
}

test('official racing holds each result for ready/start and credits each selected course once',async t=>{
 const f=room(t),{first,viewers:[v]}=await f.start('racing');
 const late=f.client();
 const entry=await late.post('join',{nickname:'새 레이서'});
 assert.equal(entry.matchInProgress,true);
 await late.post('race-input',{matchId:first.matchId},409);
 await late.post('round-join-ready',{matchId:first.matchId,round:2,ready:true});
 const courses=[TRACKS[0],...TRACKS.slice(1).reverse()];
 let stage=first;
 for(const [i,track] of courses.entries()){
  const round=i+1,{matchId}=stage,final=round===courses.length;
  assert.equal(TRACKS[stage.match.round].id,track.id);
  assert.equal(stage.match.set.round,round);
  assert.equal(stage.match.set.total,courses.length);
  const board=await finishRace(f,[v,late]);
  assert.equal(board.match.rounds[0].track,track.id);
  await f.waitTo(f.now+30000,[f.host,v,late]);
  assert.equal((await v.get()).matchId,matchId);
  const event=(await f.host.event('view')).event;
  const credit=event.ranking.find(p=>p.id===v.id);
  assert.equal(credit.rounds,round);
  assert.equal(credit.points,20*round);
  assert.equal(event.ranking.find(p=>p.id===late.id)?.rounds??0,i);
  assert.equal(Boolean(event.sports.racing.winner),final);
  if(final){
   assert.equal(board.match.set.nextTrack,null);
   assert.ok(!board.roundReadiness);
   await f.host.post('round-start',{matchId,round},409);
   assert.equal((await v.post('return',{matchId,fromResults:true})).phase,'lobby');
   assert.equal((await late.get()).match.status,'finished');
   assert.equal((await f.host.post('return',{matchId})).phase,'lobby');
   break;
  }
  assert.equal(board.roundReadiness.total,i===0?1:2);
  assert.equal(board.roundReadiness.ids.length,0);
  assert.deepEqual(new Set(board.raceTracks.map(t=>t.id)),new Set(courses.slice(round).map(t=>t.id)));
  const nextTrack=courses[round].id;
  const selected=await f.host.post('race-track',{matchId,round,trackId:nextTrack});
  assert.equal(selected.match.set.nextTrack.id,nextTrack);
  if(i===0){
   await v.post('return',{matchId,fromResults:true},409);
   await v.post('chat',{text:'다음 코스에서 보자'});
   assert.equal((await f.host.get()).messages.at(-1).text,'다음 코스에서 보자');
  }
  await v.post('round-start',{matchId,round},403);
  await f.host.post('round-start',{matchId,round},409);
  await v.post('round-ready',{matchId,round});
  if(i===0){
   const rejoined=await late.post('join',{nickname:'새 레이서',resumeKey:entry.resumeKey});
   assert.equal(rejoined.nextRoundEntry.ready,true);
   assert.equal((await v.get()).roundReadiness.ids.includes(v.id),true);
  }
  if(i)await late.post('round-ready',{matchId,round});
  stage=await f.host.post('round-start',{matchId,round});
  assert.equal(stage.match.status,'countdown');
  assert.notEqual(stage.matchId,matchId);
  assert.ok(stage.match.cars.some(car=>car.id===late.id));
  await f.host.post('round-start',{matchId,round},409);
  assert.equal((await late.get()).matchId,stage.matchId);
 }
 const {event}=await f.host.event('view');
 assert.equal(event.ranking.find(p=>p.id===v.id).points,100);
 assert.equal(event.ranking.find(p=>p.id===late.id).points,80);
 assert.equal(event.marbles.length,1);
});

test('restarting an interrupted official race set keeps completed courses and their credit',async t=>{
 const f=room(t),{first,viewers:[v]}=await f.start('racing');
 await finishRace(f,[v]);
 const before=(await f.host.event('view')).event;
 await f.host.post('return',{matchId:first.matchId});
 await f.host.post('race-track',{trackId:TRACKS[2].id});
 await v.post('ready',{ready:true});
 const resumed=await f.host.post('start');
 assert.equal(resumed.match.set.round,2);
 assert.equal(TRACKS[resumed.match.round].id,TRACKS[2].id);
 const board=await finishRace(f,[v]);
 assert.equal(board.raceTracks.length,TRACKS.length-2);
 assert.ok(board.raceTracks.every(track=>track.id!==TRACKS[0].id&&track.id!==TRACKS[2].id));
 // Rooms saved by the previous release held one match per course, with no raceSet.
 f.seed(state=>{delete state.raceSet;});
 await f.waitTo(f.now+30000,[v,f.host]);
 const restored=await f.host.get();
 assert.equal(restored.matchId,resumed.matchId);
 assert.equal(restored.match.status,'finished');
 assert.deepEqual(restored.match.set,board.match.set);
 assert.deepEqual(restored.raceTracks,board.raceTracks);
 const after=(await f.host.event('view')).event;
 assert.equal(after.sports.racing.seriesId,before.sports.racing.seriesId);
 assert.equal(after.ranking.find(p=>p.id===v.id).points,40);
});

test('midgame ban rejects room state, chat and joins; restore and a replacement room retain zero-turn attendance',async t=>{
 const f=room(t),{first,viewers:[p]}=await f.start('word',['재입장'],async([v])=>{
  await v.event('predict',{name:'재입장',team:'ai'});
  await v.event('ban',{id:v.id},403);
 });
 const id=p.id;
 let view=(await p.event('view')).event;
 assert.equal(view.me.points,0);assert.equal(view.me.rounds,1);assert.equal(view.me.prediction,'viewers');
 await f.host.event('ban',{id});
 assert.equal((await p.status(403)).banned,true);
 assert.equal((await p.post('chat',{text:'강퇴 후 채팅'},403)).banned,true);
 assert.equal((await p.post('join',{nickname:'재입장'},403)).banned,true);
 await f.host.event('unban',{id});
 await f.host.post('end',{matchId:first.matchId});await f.host.post('leave');
 await f.host.post('create',{nickname:'요망',matchFormat:'alliance'});
 const rejoin=await p.post('join',{nickname:'재입장'});
 assert.equal(rejoin.playerId,id);
 view=(await p.event('view')).event;
 assert.equal(view.me.rank,1);assert.equal(view.me.rounds,1);assert.equal(view.me.banned,false);
});

test('a race voided from the title can restart in its original room',async t=>{
 const f=room(t),{first,viewers:[p]}=await f.start('racing');
 await f.host.post('end',{matchId:first.matchId});
 const before=(await f.host.event('view')).event.sports.racing.seriesId;
 await f.host.event('voidSport',{game:'racing',seriesId:before,reason:'코스 재경기',code:'',token:''});
 await p.post('ready',{ready:true});
 await f.host.post('start');
 assert.notEqual((await f.host.event('view')).event.sports.racing.seriesId,before);
});

for(const count of [5,6]){
 test('official award keeps '+count+' candidates after exit and never rerolls an already started heat',async t=>{
  const f=room(t),{first,viewers}=await f.start('word',Array.from({length:count},(_,i)=>'후보'+(i+1)));
  const {matchId}=first;
  for(let round=1;round<=7;round++){
   const match={game:'word',round,roundLimit:7,clockAt:f.now,scores:{blue:30,red:100},
    contributions:first.players.map(p=>({playerId:p.id,ranked:true,turns:round,score:round*(p.team==='red'?80:10)}))};
   if(round>1)await f.host.post('snapshot',{matchId,match:{...match,status:'playing'}});
   await f.host.post('snapshot',{matchId,match:{...match,status:round===7?'finished':'break'}});
   await f.host.get();
   if(round<7){
    for(const p of viewers)await p.post('round-ready',{round,matchId});
    await f.host.post('round-start',{round,matchId});
   }
  }
  await f.host.post('end',{matchId});await f.host.post('leave');
  let award=(await f.host.event('view')).event.marbles[0];
  assert.equal(award.candidateCount,count);assert.equal(award.tier,'both');
  if(count===5){
   assert.equal(award.phase,'awarded');assert.equal(award.winners.length,5);
   await f.host.event('disqualify',{id:award.winners[0].id});
   assert.equal((await f.host.event('view')).event.marbles[0].winners.length,4);
   return;
  }
  assert.equal(award.phase,'pending');assert.deepEqual(award.winners,[]);
  const watcher=f.client();
  await watcher.event('startDraw',{matchId},403);
  award=(await f.host.event('startDraw',{matchId})).event.marbles[0];
  assert.equal(award.phase,'racing');assert.deepEqual(award.winners,[]);
  const duplicate=(await f.host.event('startDraw',{matchId})).event.marbles[0];
  assert.deepEqual(duplicate.race,award.race);
  assert.deepEqual((await watcher.event('view')).event.marbles[0].race,award.race);
  await f.waitTo(award.race.endsAt+1,[]);
  const result=(await watcher.event('view')).event.marbles[0];
  assert.equal(result.winners.length,5);assert.equal(new Set(result.winners.map(p=>p.id)).size,5);
  assert.deepEqual((await f.host.event('startDraw',{matchId})).event.marbles[0].winners,result.winners);
 });
}

test('FPS disconnection after GO retains appearance, observer has zero appearances until scheduled heat',async t=>{
 const f=room(t),{first,viewers:[a,b,c]}=await f.start('fps',['출전자1','출전자2','대기자']);
 const run=await f.host.post('fps-go',{matchId:first.matchId});
 await f.waitTo(run.match.playStartsAt,[a,b,c,f.host]);
 await f.waitTo(f.now+70000,[b,c,f.host]); // a actually times out on regular polls
 assert.ok(!(await f.host.get()).players.some(p=>p.id===a.id&&!p.inLobby));
 await f.waitTo(run.match.playEndsAt,[b,c,f.host]);
 const rows=first.players.map(p=>({seat:p.seat,kills:1,assists:0,deaths:1}));
 await f.host.post('fps-finish',{matchId:first.matchId,rows});
 await f.host.get();
 const event=(await f.host.event('view')).event,record=event.ranking.find(p=>p.id===a.id);
 assert.equal(record.rounds,1);assert.equal(record.points,0);
 assert.equal(event.people.find(p=>p.id===c.id).firstPlayedAt,null);
});

test('first official appearance uses admission to its room, independent of a prior practice room and reconnection',async t=>{
 const f=room(t),code='다른공식방',a=f.client(),b=f.client();
 await f.host.post('create',{nickname:'요망',matchFormat:'alliance'});
 await a.post('join',{nickname:'연습 선착'});await b.post('join',{nickname:'공식 선착'});
 await f.host.post('leave');
 await f.host.post('create',{code,nickname:'요망',matchFormat:'alliance'});
 await f.host.event('mode',{code,mode:'official'});
 await f.host.post('game',{code,game:'word'});
 await b.post('join',{code,nickname:'공식 선착'});await a.post('join',{code,nickname:'연습 선착'});
 await b.post('leave',{code});await b.post('join',{code,nickname:'공식 선착'});
 for(const viewer of [a,b])await viewer.post('ready',{code,ready:true});
 await f.host.post('start',{code});
 const {event}=await f.host.event('view',{code});
 assert.deepEqual(event.ranking.map(p=>p.name),['공식 선착','연습 선착']);
 assert.equal(event.ranking[0].firstPlayedAt,event.ranking[1].firstPlayedAt);
});
