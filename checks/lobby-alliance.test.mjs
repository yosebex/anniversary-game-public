import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {roomApi} from '../server/lobby.mjs';
import {lobbyRoster,matchRoster,fpsHeatSchedule,fpsHeatRoster} from '../server/lobby-roster.mjs';
import {audienceBotPortraits} from '../dist/viewer-characters.mjs';
import {createTerritoryMatch} from '../server/territory-match.mjs';
import {advanceRace,createRaceMatch,viewRace} from '../server/race-match.mjs';
import {pointTable} from '../dist/kart-rules.mjs';
import {TRACKS} from '../dist/race-track-art.js';

const schema=await readFile(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8');
function room(t) {
 const db=new DatabaseSync(':memory:');
 db.exec(schema);
 t.after(()=>db.close());
 const DB={prepare(sql){const statement=db.prepare(sql);return {bind(...args){return {
  first:async()=>statement.get(...args)??null,
  run:async()=>({meta:{changes:statement.run(...args).changes}})
 };}};}};
 const env={DB,LOCAL_TRUSTED:true},code='ALLYTEST';
 async function request(path,options) {
  const res=await roomApi(new Request('https://arena.test/api/room/'+path,options),env);
  return {status:res.status,...await res.json()};
 }
 return {
  post:(path,body={})=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,...body})}),
  get:token=>request('state?code='+code,{headers:{Authorization:'Bearer '+token}}),
  seedRoom(update){
   const {state}=db.prepare('SELECT state FROM arena_rooms WHERE code = ?').get(code);
   const seeded=JSON.parse(state);
   update(seeded);
   db.prepare('UPDATE arena_rooms SET state = ? WHERE code = ?').run(JSON.stringify(seeded),code);
  },
 };
}
function assertDuo(state,viewers) {
 assert.equal(state.matchFormat,'alliance');
 assert.deepEqual(state.players.filter(p=>p.team==='blue').map(p=>p.name),['요망','개나리']);
 assert.equal(state.players.filter(p=>p.team==='red').length,viewers);
 assert.equal(state.players.filter(p=>p.bot).length,1);
 assert.equal(new Set(state.players.map(p=>p.seat)).size,viewers+2);
}

for (const choice of ['elder','robot','slime','pink-rider','long-cat','mad-scientist','hidden-master','plaza-pigeon','office-rookie','schoolgirl','gold-rapper','supply-pilot']) {
test(`a viewer can carry ${choice} into either game and reset their appearance`,async t=>{
 const alternate=choice==='pink-rider'?'long-cat':'pink-rider';
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 const viewer=await post('join',{nickname:'레이서'});
 const ownPlayer=state=>state.players.find(p=>p.id===viewer.playerId);
 const character=(token,choice)=>post('character',{token,character:choice});
 assert.equal((await character(token,choice)).status,403);
 assert.equal((await character(viewer.token,'boss')).status,400);
 const selection=await character(viewer.token,choice);
 assert.deepEqual(ownPlayer(selection).raceConfig,{character:choice});
 const chat=await post('chat',{token:viewer.token,text:'안녕하세요'});
 assert.equal(chat.messages.at(-1).character,choice);
 await post('game',{token,game:'fps'});
 await post('ready',{token:viewer.token,ready:true});
 assert.equal((await character(viewer.token,'default')).status,409);
 const fps=await post('start',{token});
 assert.equal(fps.phase,'playing');
 assert.equal(ownPlayer(fps).raceConfig.character,choice);
 await post('end',{token,matchId:fps.matchId});
 await post('game',{token,game:'racing'});
 await post('ready',{token:viewer.token,ready:false});
 await post('race-config',{token:viewer.token,character:'robot',model:'tourer',color:'#234567'});
 await character(viewer.token,alternate);
 await character(viewer.token,choice);
 await post('leave',{token:viewer.token});
 const back=await post('join',{nickname:'레이서',resumeKey:viewer.resumeKey});
 assert.deepEqual(back.raceConfig,{model:'tourer',color:'#234567',character:choice});
 const reset=await character(back.token,'default');
 assert.equal(reset.raceConfig.character,'elder');
 assert.deepEqual(ownPlayer(reset).raceConfig,{model:'tourer',color:'#234567'});
 await post('race-config',{token:back.token,color:'#234567'});
 assert.equal(ownPlayer(await get(token)).raceConfig.character,undefined);
 await post('race-config',{token:back.token,character:choice});
 assert.equal(ownPlayer(await get(token)).raceConfig.character,choice);
 await post('ready',{token:back.token,ready:true});
 const race=await post('start',{token});
 const car=race.match.cars.find(c=>c.id===viewer.playerId);
 assert.deepEqual([car.character,car.model,car.color],[choice,'tourer','#234567']);
});
}

test('all alliance racers run together and new viewers wait without taking a ranked seat',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 assert.equal((await post('game',{token,game:'racing'})).matchFormat,'alliance');
 const viewer=await post('join',{nickname:'레이서'});
 await post('ready',{token:viewer.token,ready:true});
 const start=await post('start',{token});
 assert.equal(start.status,200);
 assert.deepEqual(start.match.teamCounts,{blue:2,red:1});
 assert.equal(start.match.cars.length,3);
 assert.deepEqual(start.match.cars.filter(c=>c.team==='blue').map(c=>c.character),['yomang','boss']);
 assert.ok(start.match.cars.every(c=>c.individualItems));
 const late=await post('join',{nickname:'다음경기'});
 assert.equal(late.matchInProgress,true);
 assert.equal(late.match,null);
 const order=start.match.cars.map(c=>c.id);
 await post('return',{token:viewer.token,matchId:start.matchId});
 const current=(await get(token)).match;
 assert.deepEqual(current.cars.map(c=>c.id),order);
 assert.deepEqual(current.teamCounts,{blue:2,red:1});
 assert.ok(current.cars.find(c=>c.id===viewer.playerId).retired);
});

test('alliance kart ranks determine individual points and the starting-size team average',()=>{
 const roster=[{id:'host',host:true,seat:'blue-0',team:'blue'},{id:'nari',bot:true,seat:'blue-1',team:'blue',kind:'boss'},
  ...Array.from({length:10},(_,i)=>({id:'r'+i,bot:true,seat:'red-'+i,team:'red'}))];
 for(const [i,track] of TRACKS.entries()){
  const match=createRaceMatch(roster,0,'alliance',track.id);
  assert.equal(match.round,i);
  assert.deepEqual(match.cars.map(c=>c.grid).sort((a,b)=>a-b),roster.map((_,index)=>index));
  advanceRace(match,match.phaseEndsAt);
  for(const [index,car] of match.cars.entries())car.finished=match.time+index;
  advanceRace(match,match.time+50);
  assert.deepEqual(match.rounds[0].rows.map(r=>r.points),pointTable);
  assert.equal(match.rounds.length,1);
  assert.equal(match.rounds[0].track,track.id);
  const view=viewRace(match,match.time);
  assert.equal(view.status,'finished');assert.equal(view.winner,'blue');
  assert.equal(view.points.blue,22.5);assert.equal(view.points.red,5.5);
  assert.ok(match.points.red>match.points.blue,'the raw team totals would select the other winner');
  assert.equal(view.cars.find(c=>c.id==='host').score,30);
 }
});

test('Tetris bot presets start 2v1 or 2v10 without changing rhythm practice',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 assert.equal((await post('game',{token,game:'tetris'})).matchFormat,'alliance');
 for(const size of [1,10]){
  const lobby=await post('audience-bots',{token,enabled:true,size});
  assert.equal(lobby.blockAudienceSize,size);
  const start=await post('start',{token});
  assert.equal(start.status,200);
  assert.equal(start.players.filter(p=>p.kind==='audience-bot').length,size);
  assert.equal(start.players.length,size+2);
  const matchId=start.matchId;
  await post('return',{token,matchId});
 }
 const solo=await post('audience-bots',{token,enabled:true,size:1});
 assert.equal(solo.players.filter(p=>p.kind==='audience-bot').length,1);
 const viewer=await post('join',{nickname:'시청자'});
 assert.equal(viewer.players.filter(p=>p.kind==='audience-bot').length,0);
 assert.equal((await post('audience-bots',{token:viewer.token,enabled:true,size:10})).status,403);
 assert.equal((await get(token)).players.length,3);
 const rhythm=await post('game',{token,game:'rhythm'});
 assert.equal(rhythm.players.filter(p=>p.kind==='audience-bot').length,9);
});

test('rhythm practice starts solo and locks bot seats until the next match',async t=>{
 const {post,get}=room(t);
 const host=await post('create',{nickname:'요망',matchFormat:'alliance'}),token=host.token;
 assert.equal(host.game,'rhythm');
 assert.equal((await post('start',{token})).status,409);
 const filled=await post('audience-bots',{token,enabled:true});
 assert.equal(filled.fillAudienceBots,true);
 const botIds=filled.players.filter(p=>p.kind==='audience-bot').map(p=>p.id);
 assert.equal(new Set(botIds).size,10);assert.equal(filled.players.length,12);
 const started=await post('start',{token,rhythmChartVersion:6}),matchId=started.matchId;
 assert.equal(started.status,200);
 const competing=m=>m.seats.filter(p=>p.team==='red').map(p=>p.id);
 assert.deepEqual(competing(started.match).sort(),[...botIds].sort());
 assert.equal((await post('audience-bots',{token,enabled:false})).status,403);
 const guest=await post('join',{nickname:'늦게온시청자'});
 assert.equal(guest.matchInProgress,true);assert.equal(guest.match,null);
 assert.equal(guest.players.filter(p=>p.kind==='audience-bot').length,9);
 const live=await get(token);
 assert.deepEqual(live.players.filter(p=>p.team==='red').map(p=>p.id),botIds);
 assert.deepEqual(competing(live.match).sort(),[...botIds].sort());
 await post('return',{token,matchId});
 assert.equal((await post('audience-bots',{token:guest.token,enabled:false})).status,403);
 assert.equal((await post('start',{token})).status,409);
 await post('ready',{token:guest.token,ready:true});
 const mixed=await post('start',{token,rhythmChartVersion:6});
 assert.equal(mixed.status,200);
 assert.ok(competing(mixed.match).includes(guest.playerId));assert.equal(competing(mixed.match).length,10);
 await post('return',{token,matchId:mixed.matchId});
 const disabled=await post('audience-bots',{token,enabled:false});
 assertDuo(disabled,1);
 assert.equal(disabled.fillAudienceBots,false);
});

test('admission, public chat, legacy format switching and ten-viewer capacity',async t=>{
 const {post,get}=room(t);
 const host=await post('create',{nickname:'요망',matchFormat:'alliance'}),token=host.token;
 assertDuo(host,0);assert.equal(host.game,'rhythm');
 assert.equal((await post('game',{token,game:'territory'})).status,403);
 assert.equal((await post('start',{token})).status,409);
 const guests=[];
 for(let i=0;i<10;i++){
  const guest=await post('join',{nickname:'시청자'+i});
  assert.equal(guest.status,200);guests.push(guest);
 }
 const full=await get(token);
 assertDuo(full,10);
 assert.deepEqual(full.players.filter(p=>p.team==='red').map(p=>p.id),guests.map(p=>p.playerId));
 await post('ready',{token:guests[0].token,ready:true});
 await post('game',{token,game:'fps'});
 assert.ok(!(await get(guests[0].token)).players.find(p=>p.id===guests[0].playerId).ready);
 await post('game',{token,game:'rhythm'});
 assert.equal((await post('join',{nickname:'열한번째'})).status,409);
 const text='# 이쪽에서 출발해요';
 assert.equal((await post('chat',{token:guests[0].token,text})).status,200);
 assert.ok((await get(guests[1].token)).messages.some(m=>m.text===text));
 assert.ok((await get(token)).messages.some(m=>m.text===text));
 assert.equal((await post('chat',{token,text:'예전 팀 대화',scope:'team'})).status,409);
 assert.equal((await post('chat',{token,text:'# 예전 팀 명령어',scope:'all'})).status,409);
 assert.ok(!(await get(guests[0].token)).messages.some(m=>m.text.includes('예전 팀')));
 assert.equal((await post('start',{token})).status,409);
 for(const guest of guests)await post('ready',{token:guest.token,ready:true});
 const started=await post('start',{token});
 assertDuo(started,10);assert.equal(started.match.seats.length,12);
 assert.ok(!JSON.stringify(started.match).includes(guests[0].resumeKey));
 await post('return',{token,matchId:started.matchId});
 const studio=await post('game',{token,game:'fps'});
 assertDuo(studio,10);
 assert.equal(studio.fpsConfig.weapon,'studio');
 const legacy=await post('match-format',{token,format:'teams'});
 assert.equal(legacy.matchFormat,'teams');
 assert.equal(legacy.players.filter(p=>p.team==='blue').length,6);
 assert.equal(legacy.players.find(p=>p.kind==='boss').team,'red');
 assertDuo(await post('match-format',{token,format:'alliance'}),10);
 assertDuo(await post('game',{token,game:'rhythm'}),10);
});

test('studio gives each of 1–10 spectators exactly one spot per cycle',()=>{
 for(let count=1;count<=10;count++){
  const roster=Array.from({length:count},(_,i)=>({team:'red',seat:'red-'+i,id:i}));
  const schedule=fpsHeatSchedule(roster);
  assert.equal(schedule.length,Math.ceil(count/2));
  const played=[];
  for(const pair of schedule){
   const heat=fpsHeatRoster(roster,pair);
   assert.equal(heat.length,2);
   assert.notEqual(heat[0].seat,heat[1].seat);
   played.push(...heat.filter(p=>!p.bot).map(p=>p.id));
  }
  assert.deepEqual(played,roster.map(p=>p.id));
 }
});

test('studio keeps humans first in a full rehearsal and admits late spectators at the next heat',async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'fps'});
 assert.equal((await post('start',{token})).status,409);
 await post('audience-bots',{token,enabled:true});
 const practice=await post('start',{token});
 assert.equal(practice.fpsConfig.weapon,'studio');
 assert.deepEqual(practice.players.map(p=>p.name),['요망','개나리','시청자 봇 1','시청자 봇 2']);
 await post('end',{token,matchId:practice.matchId});
 const a=await post('join',{nickname:'첫째'});
 assert.equal((await get(token)).players.filter(p=>p.kind==='audience-bot').length,9);
 const b=await post('join',{nickname:'둘째'}),c=await post('join',{nickname:'셋째'});
 for(const guest of [a,b])await post('ready',{token:guest.token,ready:true});
 const first=await post('start',{token});
 assert.equal(first.status,200);
 assert.deepEqual(first.fpsAudienceIds,[a.playerId,b.playerId]);
 assert.deepEqual(first.players.filter(p=>p.team==='red').map(p=>p.id),first.fpsAudienceIds);
 const spectator=await get(c.token);
 assert.equal(spectator.phase,'playing');
 assert.equal(spectator.fpsSpectator,true);
 assert.equal(spectator.fpsConnectionVersion,2);
 assert.deepEqual(first.fpsSpectators.map(p=>p.id),[c.playerId]);
 assert.equal((await post('chat',{token:c.token,text:'관전 중이에요'})).status,200);
 assert.equal((await post('chat',{token:b.token,text:'플레이 중'})).status,409);
 assert.equal((await post('fps-relay',{token:c.token})).status,503);
 const late=await post('join',{nickname:'넷째'});
 assert.equal(late.fpsSpectator,true);
 assert.equal(late.fpsNextRound,2);
 await post('return',{token:a.token,matchId:first.matchId});
 await post('leave',{token:a.token});
 assert.equal((await get(token)).players.find(p=>p.id===a.playerId).inLobby,true);
 await post('fps-go',{token,matchId:first.matchId});
 seedRoom(state=>{state.match.playEndsAt=Date.now();});
 const rows=first.players.map(p=>({seat:p.seat,kills:0,deaths:0,assists:0}));
 assert.equal((await post('fps-finish',{token,matchId:first.matchId,rows})).status,200);

 assert.equal((await get(token)).match.awaitingNextRound,true);
 assert.equal((await post('fps-next',{token:c.token,matchId:first.matchId})).status,403);
 const next=await post('fps-next',{token,matchId:first.matchId});
 assert.equal(next.match.status,'connecting');
 assert.equal(next.fpsConnectionVersion,2);
 assert.equal(next.match.round,2);assert.equal(next.match.roundLimit,5);
 assert.equal(next.players.filter(p=>p.team==='red'&&p.bot).length,0);
 assert.deepEqual(next.players.filter(p=>p.team==='red'&&!p.bot).map(p=>p.id),[c.playerId,late.playerId]);
 assert.equal((await get(late.token)).fpsSpectator,false);
 assert.equal((await get(c.token)).fpsSpectator,false);
 assert.equal((await get(b.token)).fpsSpectator,true);
});

test('ten rehearsal bots rotate through five full studio heats without entering award records',async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{matchFormat:'alliance'});
 await post('game',{token,game:'fps'});
 const lobby=await post('audience-bots',{token,enabled:true});
 const botIds=lobby.players.filter(p=>p.kind==='audience-bot').map(p=>p.id);
 const portraits=audienceBotPortraits(lobby.hostId);
 assert.equal(new Set(botIds).size,10);
 const seen=[],characters=new Set();
 let heat=await post('start',{token});
 // An FPS set already on air when signaling v2 ships keeps its protocol for all heats.
 seedRoom(state=>{delete state.fpsConnectionVersion;});
 for(let round=1;round<=5;round++){
  assert.equal(heat.status,200);
  assert.equal(heat.match.round,round);
  assert.equal(heat.match.roundLimit,5);
  assert.equal(heat.players.length,4);
  for(const player of heat.players.filter(p=>p.team==='red')){
   seen.push(player.id);
   assert.equal(player.raceConfig.character,portraits.get(player.id));
   characters.add(player.raceConfig.character);
  }
  const matchId=heat.matchId;
  assert.equal((await post('fps-next',{token,matchId})).status,409);
  const running=await post('fps-go',{token,matchId});
  assert.equal(running.fpsConnectionVersion,undefined);
  assert.equal(running.match.playEndsAt-running.match.playStartsAt,180000);
  seedRoom(state=>{state.match.playEndsAt=Date.now();});
  const rows=heat.players.map(p=>({seat:p.seat,kills:p.team==='red'?4:3,deaths:3,assists:1}));
  const finished=await post('fps-finish',{token,matchId,rows});
  assert.equal(finished.status,200);
  assert.equal(finished.match.results.teams.red.kills,8);
  assert.deepEqual(finished.contribution.rows,[]);
  const recap=finished.contribution.fpsRound;
  for(const role of ['yomang','nari']){
   assert.equal(recap.opponents[role].rounds,round);
   assert.equal(recap.opponents[role].ratingSum,round*57);
   assert.equal(recap.opponents[role].averageRating,57);
  }
  assert.deepEqual(Object.keys(recap.comparisons).sort(),[...seen].sort());
  for(const id of heat.fpsAudienceIds)assert.deepEqual(recap.comparisons[id],{round,yomang:'win',nari:'win'});
  assert.equal(finished.skill.current,null);
  if(round<5){
   assert.equal(finished.match.awaitingNextRound,true);
   assert.equal((await get(token)).matchId,matchId);
   heat=await post('fps-next',{token,matchId});
   assert.equal(heat.fpsConnectionVersion,undefined);
   assert.equal((await post('fps-next',{token,matchId})).status,409);
   assert.equal(heat.match.previousResult.round,round);
  }else{
   assert.equal(finished.match.finals.teams.red.kills,40);
   assert.equal(finished.match.finals.rows.filter(p=>p.bot&&p.rounds===1).length,10);
   assert.equal((await post('fps-next',{token,matchId})).status,409);
  }
 }
 assert.deepEqual(seen,botIds);
 assert.equal(characters.size,10);
 seedRoom(state=>{
  assert.equal(state.activeEventSport,undefined);
  // Official rooms can still use the traditional two-bot opening when empty.
  const official={...state,phase:'lobby',eventMode:'official'};
  const pairs=fpsHeatSchedule(lobbyRoster(official));
  assert.equal(pairs.length,1);assert.equal(pairs[0].length,2);
 });
});

test('studio fills a withdrawn viewer’s future place once, even when two viewers join together',async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{matchFormat:'alliance'});
 await post('game',{token,game:'fps'});
 const viewers=[];
 for(const nickname of ['처음','두 번째','포기','예약'])viewers.push(await post('join',{nickname}));
 const [a,b,withdrawn,reserved]=viewers;
 for(const p of [a,b])await post('ready',{token:p.token,ready:true});
 const first=await post('start',{token});
 await post('fps-go',{token,matchId:first.matchId});
 await post('return',{token:withdrawn.token,matchId:first.matchId});
 await post('leave',{token:withdrawn.token});
 const joined=await Promise.all(['새 시청자 A','새 시청자 B'].map(nickname=>post('join',{nickname})));
 assert.ok(joined.every(p=>p.status===200&&p.fpsSpectator));
 const pending=await Promise.all(joined.map(p=>get(p.token)));
 assert.deepEqual(pending.map(p=>p.fpsNextRound).sort(),[2,3]);
 const replacement=joined[pending.findIndex(p=>p.fpsNextRound===2)];
 const reconnect=await post('join',{nickname:'예약',resumeKey:reserved.resumeKey});
 assert.equal(reconnect.playerId,reserved.playerId);
 assert.equal(reconnect.fpsNextRound,2);
 assert.deepEqual((await get(token)).fpsAudienceIds,[a.playerId,b.playerId]);
 async function finish(heat){
  await post('fps-go',{token,matchId:heat.matchId});
  seedRoom(state=>{state.match.playEndsAt=Date.now();});
  const rows=heat.players.map(p=>({seat:p.seat,kills:0,deaths:0,assists:0}));
  assert.equal((await post('fps-finish',{token,matchId:heat.matchId,rows})).status,200);
 }
 await finish(first);
 const next=await get(token);
 assert.deepEqual(next.fpsAudienceIds,[replacement.playerId,reserved.playerId]);
 assert.equal(new Set(next.players.map(p=>p.seat)).size,4);
 await finish(next);
 const last=await get(token);
 assert.equal(last.match.round,3);
 assert.ok(last.fpsAudienceIds.includes(joined.find(p=>p!==replacement).playerId));
});

test('a saved FPS heat never assigns its fallback bot to an active viewer’s seat',()=>{
 const viewer={id:'new',team:'red',seat:'red-0'};
 const audience=fpsHeatRoster([viewer],[{id:'withdrawn',seat:'red-0'},viewer]);
 assert.equal(audience.length,2);
 assert.equal(audience[1],viewer);
 assert.equal(audience[0].bot,true);
 assert.notEqual(audience[0].seat,viewer.seat);
});

test('studio fills the last odd slot with a bot and retries an unfinished heat',async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'fps'});
 await post('audience-bots',{token,enabled:true});
 const viewers=[];
 for(const nickname of ['가','나','다','라','마'])viewers.push(await post('join',{nickname}));
 const play=async members=>{
  for(const p of members)await post('ready',{token:p.token,ready:true});
  const started=await post('start',{token});
  assert.equal(started.status,200);
  assert.deepEqual(started.players.filter(p=>p.team==='red'&&!p.bot).map(p=>p.id),members.map(p=>p.playerId));
  assert.equal(started.players.filter(p=>p.team==='red').length,2);
  return started;
 };
 const opening=await play(viewers.slice(0,2));
 await post('end',{token,matchId:opening.matchId});
 assert.deepEqual((await get(token)).fpsAudienceIds,viewers.slice(0,2).map(p=>p.playerId));
 await post('audience-bots',{token,enabled:false});
 let started=await play(viewers.slice(0,2));
 for(const group of [viewers.slice(0,2),viewers.slice(2,4),viewers.slice(4)]){
  assert.deepEqual(started.players.filter(p=>p.team==='red'&&!p.bot).map(p=>p.id),group.map(p=>p.playerId));
  assert.equal(started.players.length,4);
  const matchId=started.matchId;
  await post('fps-go',{token,matchId});
  seedRoom(state=>{state.match.playEndsAt=Date.now();});
  const rows=started.players.map(p=>({seat:p.seat,kills:0,deaths:0,assists:0}));
  const finished=await post('fps-finish',{token,matchId,rows});
  assert.equal(finished.status,200);
  if(finished.match.finals){
   assert.equal(finished.match.resultsReturnAt,undefined);
   assert.equal(finished.match.finals.rows.find(p=>p.host).rounds,3);
   assert.equal((await post('chat',{token:group[0].token,text:'수고하셨어요'})).status,200);
   assert.equal((await post('return',{token,matchId,fromResults:true})).phase,'lobby');
  }else{

   started=await get(token);
  }
 }
 assert.deepEqual((await get(token)).fpsAudienceIds,viewers.slice(0,2).map(p=>p.playerId));
 await play(viewers.slice(0,2));
});

test('FPS uses three minutes, scores total kills, then admits the next pair directly',async t=>{
 const {post,get,seedRoom}=room(t);
 let now=Date.now();const clock=Date.now;
 Date.now=()=>now;t.after(()=>{Date.now=clock;});
 const setTime=time=>{
  now=time;
  seedRoom(room=>{for(const player of room.players)player.lastSeen=now;});
 };
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'fps'});
 const viewers=[];
 for(const nickname of ['일번','이번','삼번','사번'])viewers.push(await post('join',{nickname}));
 for(const p of viewers.slice(0,2))await post('ready',{token:p.token,ready:true});
 const {matchId,players}=await post('start',{token});
 const data={token,matchId};
 assert.equal((await post('fps-go',{...data,token:viewers[0].token})).status,403);
 const live=await post('fps-go',data);
 assert.equal(live.match.playStartsAt-now,3000);
 assert.equal(live.match.playEndsAt-live.match.playStartsAt,180000);
 assert.equal((await post('fps-go',data)).match.playEndsAt,live.match.playEndsAt);
 const rows=players.map((p,i)=>({seat:p.seat,kills:[6,6,5,5][i],deaths:[5,5,6,6][i],assists:[0,0,4,4][i],damageDealt:1000+i,damageTaken:500+i}));
 setTime(live.match.playEndsAt-1);
 assert.equal((await post('fps-finish',{...data,rows})).status,409);
 setTime(live.match.playEndsAt);
 assert.equal((await post('fps-finish',{...data,rows:rows.slice(1)})).status,400);
 assert.equal((await post('fps-finish',{...data,token:viewers[0].token,rows})).status,403);
 const finished=await post('fps-finish',{...data,rows});
 assert.equal(finished.match.results.winner,'blue');
 assert.equal(finished.match.results.rows[0].damageDealt,1000);
 assert.equal(finished.match.results.rows[1].damageTaken,501);
 assert.equal(finished.match.results.teams.blue.kda,1.2);
 assert.equal(finished.match.results.teams.red.kda,1.5);
 assert.equal(finished.match.resultsReturnAt,now);
 assert.equal((await post('fps-finish',{...data,rows})).match.resultsReturnAt,now);
 const [next,guest]=await Promise.all([get(token),get(viewers[0].token)]);
 assert.equal(next.phase,'playing');
 assert.equal(guest.fpsSpectator,true);
 assert.notEqual(next.matchId,matchId);
 assert.equal(guest.matchId,next.matchId);
 assert.deepEqual(next.match.previousResult,{round:1,...finished.match.results});
 assert.deepEqual(next.fpsAudienceIds,viewers.slice(2).map(p=>p.playerId));
 assert.equal((await post('signal',{...data,kind:'offer'})).status,409);
 assert.equal((await post('fps-finish',{...data,rows})).status,409);
});

for(const usePoll of [true,false])test('parked waiting room switches to rhythm via '+(usePoll?'refresh':'start'),async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 const member=await post('join',{nickname:'시청자'});
 await post('ready',{token:member.token,ready:true});
 await post('audience-bots',{token,enabled:true});
 await post('ready',{token:member.token,ready:true});
 seedRoom(state=>{state.game='territory';});
 if(usePoll){
  const migrated=await get(token);
  assert.equal(migrated.game,'rhythm');
  assert.equal(migrated.fillAudienceBots,true);
  assert.equal(migrated.players.find(p=>p.id===member.playerId).ready,false);
 }
 assert.equal((await post('start',{token})).status,409);
 await post('ready',{token:member.token,ready:true});
 const started=await post('start',{token});
 assert.equal(started.game,'rhythm');assert.equal(started.match.game,'rhythm');
 assert.deepEqual(started.match.teamCounts,{blue:2,red:10});
});

test('an existing territory match can finish before returning to rhythm',async t=>{
 const {post,get,seedRoom}=room(t);
 let now=Date.now();const original=Date.now;
 Date.now=()=>now;t.after(()=>{Date.now=original;});
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 const member=await post('join',{nickname:'공략대장'});
 await post('ready',{token:member.token,ready:true});
 const matchId='active-territory';
 seedRoom(state=>{
  const roster=matchRoster(state);
  state.game='territory';
  state.phase='playing';
  state.matchId=matchId;
  state.allianceLineup=state.players.filter(p=>!p.bot||p.kind==='boss').map(({id,seat})=>({id,seat}));
  state.match=createTerritoryMatch(roster,now);
 });
 const start=await get(token);
 assert.equal(start.match.rulesVersion,2);
 assert.deepEqual(start.match.relays.map(r=>[r.id,r.lit]),[['A',false],['B',false]]);
 assert.equal(start.match.defense.carrier,null);
 assert.equal(start.match.defense.banks,0);
 assert.equal(start.match.defense.needed,2);
 now=start.match.phaseEndsAt;
 const active=await get(member.token);
 assert.deepEqual(active.match.relays,start.match.relays);
 const actor=active.match.actors.find(p=>p.id===member.playerId);
 const direction={matchId,round:active.match.round,seq:actor.seq+1,direction:'left'};
 assert.equal((await post('territory-input',{token:member.token,...direction})).status,200);
 now+=300;
 assert.notEqual((await get(token)).match.actors.find(p=>p.id===member.playerId).pos,actor.pos);
 const late=await post('join',{nickname:'다음경기'});
 assert.equal(late.matchInProgress,true);assert.equal(late.match,null);
 assert.equal((await post('territory-input',{token:late.token,...direction})).status,409);
 const returned=await post('return',{token:member.token,matchId});
 assert.equal(returned.phase,'lobby');
 assert.equal((await get(token)).match.actors.find(p=>p.id===member.playerId).withdrawn,true);
 // Explicitly returning to the lobby cannot be undone by opening a new browser tab.
 const resumed=await post('join',{nickname:'공략대장',resumeKey:member.resumeKey});
 assert.equal(resumed.phase,'lobby');
 let state=await get(token);
 for(let step=0;step<8&&state.match.status!=='finished';step++){
  now=state.match.phaseEndsAt+1;
  await get(resumed.token);
  state=await get(token);
 }
 assert.equal(state.match.status,'finished');
 assert.deepEqual(state.match.points,{blue:3,red:0});
 const returnedHost=await post('return',{token,matchId,fromResults:true});
 assert.equal(returnedHost.phase,'lobby');
 assert.equal(returnedHost.game,'rhythm');
 const returnedViewer=await get(resumed.token);
 assert.equal(returnedViewer.matchInProgress,false);
 assert.equal(returnedViewer.game,'rhythm');
});

test('rhythm holds starting places and team means through a disconnect and reconnection',async t=>{
 const {post,get}=room(t);
 let now=Date.now();const original=Date.now;
 Date.now=()=>now;t.after(()=>{Date.now=original;});
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'rhythm'});
 const member=await post('join',{nickname:'연주자'});
 await post('ready',{token:member.token,ready:true});
 const start=await post('start',{token,rhythmChartVersion:6});
 assert.deepEqual(start.match.teamCounts,{blue:2,red:1});
 now+=61000;
 const disconnected=await get(token);
 assert.deepEqual(disconnected.match.teamCounts,{blue:2,red:1});
 const late=await post('join',{nickname:'새연주자'});
 assert.equal(late.matchInProgress,true);
 assert.equal(late.reservedViewerCount,1);
 assert.equal((await post('rhythm-score',{token:late.token,matchId:start.matchId})).status,409);
 const back=await post('join',{nickname:'연주자',resumeKey:member.resumeKey});
 assert.equal(back.phase,'playing');assert.equal(back.playerId,member.playerId);
 assert.deepEqual(back.match.teamCounts,{blue:2,red:1});
 assert.equal(back.match.seats.find(p=>p.id===member.playerId).seat,start.match.seats.find(p=>p.id===member.playerId).seat);
 assert.equal((await get(member.token)).status,401);
 now=start.match.started+start.match.durationMs+4000;
 const result=await get(back.token);
 assert.equal(result.match.results.length,3);
 assert.equal(result.match.teams.red,result.match.results.find(p=>p.id===member.playerId).score);
 assert.equal((await post('return',{token:back.token,matchId:start.matchId,fromResults:true})).matchInProgress,true);
 await post('return',{token,matchId:start.matchId,fromResults:true});
 assert.equal((await get(back.token)).matchInProgress,false);
});

test('word alliance keeps the starting turn seats for the host after a viewer departs',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 assert.equal((await post('game',{token,game:'word'})).matchFormat,'alliance');
 const viewer=await post('join',{nickname:'시청자'});
 await post('ready',{token:viewer.token,ready:true});
 const start=await post('start',{token});
 assertDuo(start,1);
 await post('return',{token:viewer.token,matchId:start.matchId});
 await post('leave',{token:viewer.token});
 const late=await post('join',{nickname:'다음경기'});
 assert.equal(late.matchInProgress,true);
 assert.equal((await get(token)).players.some(p=>p.id===late.playerId),false);
 const resume=await post('word-resume',{token,matchId:start.matchId});
 assert.equal(resume.matchFormat,'alliance');
 assert.deepEqual(resume.players.map(p=>p.name),['요망','개나리','시청자']);
 assert.equal(resume.players[2].inLobby,true);
});

test('word breaks wait for active spectators and a separate host start',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'word'});
 await post('audience-bots',{token,enabled:true});
 const viewer=await post('join',{nickname:'시청자'});
 await post('ready',{token:viewer.token,ready:true});
 const {matchId}=await post('start',{token});
 const breakSnapshot=round=>({game:'word',clockAt:Date.now(),status:'break',roundLimit:7,round});
 const snapshot=match=>post('snapshot',{token,matchId,match});
 const ready=(key=viewer.token,round=1,id=matchId)=>post('word-ready',{token:key,round,matchId:id});
 const next=(key=token,round=1,id=matchId)=>post('word-start-round',{token:key,round,matchId:id});
 assert.equal((await ready()).status,409);
 assert.equal((await next()).status,409);
 await snapshot(breakSnapshot(1));
 assert.deepEqual((await get(viewer.token)).wordReadiness,{round:1,ids:[],total:1,started:false});
 assert.equal((await next()).status,409);
 assert.equal((await next(viewer.token)).status,403);
 assert.equal((await ready(token)).status,409);
 assert.equal((await ready(viewer.token,2)).status,409);
 assert.equal((await ready(viewer.token,1,'different')).status,409);
 const waiting=await post('join',{nickname:'늦게 들어온 시청자'});
 assert.equal((await ready(waiting.token)).status,409);
 const allReady={round:1,ids:[viewer.playerId],total:1,started:false};
 assert.deepEqual((await ready()).wordReadiness,allReady);
 assert.deepEqual((await ready()).wordReadiness,allReady);
 const playing={...breakSnapshot(2),status:'playing'};
 assert.equal((await snapshot(playing)).status,409);
 assert.equal((await get(token)).match.round,1);
 assert.equal((await next(token,1,'different')).status,409);
 assert.equal((await next(token,2)).status,409);
 assert.deepEqual((await next()).wordReadiness,{...allReady,started:true});
 assert.deepEqual((await next()).wordReadiness,{...allReady,started:true});
 assert.equal((await snapshot({...playing,round:3})).status,409);
 assert.equal((await snapshot(playing)).match.round,2);
 await snapshot(breakSnapshot(2));
 assert.deepEqual((await get(token)).wordReadiness,{round:2,ids:[],total:1,started:false});
 assert.equal((await next()).status,409);
 await post('return',{token:viewer.token,matchId});
 assert.deepEqual((await get(token)).wordReadiness,{round:2,ids:[],total:0,started:false});
 assert.equal((await next(token,2)).wordReadiness.started,true);
});

test('only the host can remove unready word players during the matching break',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'word'});
 const waiting=await post('join',{nickname:'아직준비중'});
 const ready=await post('join',{nickname:'준비완료'});
 for(const viewer of [waiting,ready])await post('ready',{token:viewer.token,ready:true});
 const {matchId}=await post('start',{token});
 const kick=(target=waiting,options={})=>post('kick',{token,playerId:target.playerId,matchId,round:1,...options});
 assert.equal((await kick()).status,409);
 await post('snapshot',{token,matchId,match:{game:'word',clockAt:Date.now(),status:'break',roundLimit:7,round:1}});
 await post('word-ready',{token:ready.token,matchId,round:1});
 assert.equal((await kick(ready)).status,409);
 assert.equal((await kick(waiting,{round:2})).status,409);
 assert.equal((await kick(waiting,{token:ready.token})).status,403);
 const removed=await kick();
 assert.deepEqual(removed.wordReadiness,{round:1,ids:[ready.playerId],total:1,started:false});
 assert.equal((await get(waiting.token)).status,401);
 const rejoined=await post('join',{nickname:'아직준비중',resumeKey:waiting.resumeKey});
 assert.equal(rejoined.matchInProgress,true);
 assert.equal(rejoined.phase,'lobby');
 assert.equal(rejoined.playerId,waiting.playerId);
 assert.equal((await kick(waiting)).status,409);
 assert.equal((await post('word-start-round',{token,matchId,round:1})).wordReadiness.started,true);
 await post('return',{token,matchId});
 assert.equal((await kick(waiting)).status,409);
 const back=await get(rejoined.token);
 assert.equal(back.matchInProgress,false);
 assert.ok(back.players.some(p=>p.id===waiting.playerId));
});

test('Tetris uses the same round start and unready participant controls',async t=>{
 const {post,get}=room(t);
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 await post('game',{token,game:'tetris'});
 const viewers=[await post('join',{nickname:'참가자1'}),await post('join',{nickname:'참가자2'})];
 for(const viewer of viewers)await post('ready',{token:viewer.token,ready:true});
 const {matchId,match:seed}=await post('start',{token});
 assert.equal(seed.tetrisCreditVersion,2);
 const checkpoint={boards:{},processed:0};
 const snapshot=(round,phase,policy={creditVersion:seed.tetrisCreditVersion})=>post('snapshot',{token,matchId,checkpoint,match:{
  game:'tetris',status:phase==='finished'?'finished':'playing',blockSeries:{round,roundLimit:5,phase,clockAt:Date.now(),...policy}
 }});
 const outdated=await snapshot(1,'break',{});
 assert.equal(outdated.status,409);
 assert.match(outdated.error,/새로고침/);
 const next=(round,key=token)=>post('round-start',{token:key,round,matchId});
 await snapshot(1,'break');
 const waiting=await post('join',{nickname:'대기 시청자'});
 assert.equal(waiting.phase,'lobby');assert.equal(waiting.match,null);
 assert.equal(waiting.blockRoundPhase,'break');
 assert.deepEqual((await get(token)).roundReadiness,{round:1,ids:[],total:2,started:false});
 assert.equal((await snapshot(2,'countdown')).status,409);
 assert.equal((await next(1)).status,409);
 assert.equal((await next(1,viewers[0].token)).status,403);
 await post('round-ready',{token:viewers[0].token,matchId,round:1});
 const kick=viewer=>post('kick',{token,playerId:viewer.playerId,round:1,matchId});
 assert.equal((await kick(viewers[0])).status,409);
 assert.equal((await kick(viewers[1])).roundReadiness.total,1);
 for(let round=1;round<5;round++){
  if(round>1){
   await snapshot(round,'break');
   assert.equal((await next(round)).status,409);
   await post('round-ready',{token:viewers[0].token,matchId,round});
  }
  assert.equal((await next(round)).roundReadiness.started,true);
  assert.equal((await snapshot(round+1,'countdown')).match.blockSeries.round,round+1);
  assert.equal((await get(token)).roundReadiness,null);
  if(round===1){
   assert.equal((await get(waiting.token)).blockRoundPhase,'countdown');
   await snapshot(2,'playing');
   assert.equal((await get(waiting.token)).blockRoundPhase,'playing');
  }
 }
 await snapshot(5,'finished');
 assert.equal((await next(5)).status,409);
 assert.deepEqual((await get(token)).blockCheckpoint,checkpoint);
});

for(const version of [undefined,2])test('a Tetris warmup keeps its input rules through scored play: '+(version??'legacy'),async t=>{
 const {post,seedRoom}=room(t);
 const {token}=await post('create',{matchFormat:'alliance'});
 const viewer=await post('join',{nickname:'시청자'});
 await post('game',{token,game:'tetris'});
 await post('ready',{token:viewer.token,ready:true});
 const start=await post('start',{token,openingWarmup:true});
 assert.equal(start.match.tetrisInputVersion,2);
 if(!version)seedRoom(state=>{delete state.tetrisInputVersion;delete state.match.tetrisInputVersion;});
 const {matchId}=start;
 const clientId=crypto.randomUUID();
 const oldInput=()=>post('action',{token:viewer.token,matchId,clientId,actions:[{id:1,action:'left'}]});
 assert.equal((await oldInput()).status,version?400:200);
 const finished=await post('snapshot',{token,matchId,checkpoint:{},match:{game:'tetris',warmup:true,status:'finished',tetrisInputVersion:2,
  blockSeries:{round:1,roundLimit:1,phase:'finished',clockAt:Date.now()}}});
 assert.equal(finished.match.tetrisInputVersion,version);
 await post('round-ready',{token:viewer.token,matchId,round:0});
 const main=await post('round-start',{token,matchId,round:0});
 assert.equal(main.status,200);
 assert.notEqual(main.matchId,matchId);
 assert.equal(main.match.tetrisInputVersion,version);
 assert.equal((await post('action',{token:viewer.token,matchId:main.matchId,action:'right'})).status,version?409:200);
 await post('end',{token,matchId:main.matchId});
 await post('ready',{token:viewer.token,ready:true});
 assert.equal((await post('start',{token})).match.tetrisInputVersion,2);
});

test('Tetris preserves the scoring of a running unversioned set across snapshots and reconnects',async t=>{
 const {post,get,seedRoom}=room(t);
 const {token}=await post('create',{matchFormat:'alliance'});
 const viewer=await post('join',{nickname:'참가자'});
 await post('game',{token,game:'tetris'});
 await post('ready',{token:viewer.token,ready:true});
 const {matchId}=await post('start',{token});
 seedRoom(state=>{delete state.match.tetrisCreditVersion;});
 const match={game:'tetris',players:[{id:viewer.playerId,personal:{lines:50,attack:0}}],
  blockSeries:{phase:'break',round:1,roundLimit:5,clockAt:Date.now()}};
 const save=match=>post('snapshot',{token,matchId,match,checkpoint:{}});
 assert.equal((await save({...match,blockSeries:{...match.blockSeries,creditVersion:2}})).status,409);
 assert.equal((await save(match)).status,200);
 assert.equal((await save(match)).status,200);
 assert.equal((await save({...match,blockSeries:{...match.blockSeries,creditVersion:2}})).status,409);
 const restored=(await post('join',{nickname:'참가자',resumeKey:viewer.resumeKey})).contribution;
 assert.equal(restored.me.points,20);
 assert.deepEqual(restored.tetrisRound.totals,{[viewer.playerId]:20});
 assert.equal((await get(token)).contribution.rows[0].rounds,1);
});

test('word final stays on the board until the host returns everyone, including after reconnect',async t=>{
 const {post,get}=room(t);
 let now=Date.now();const clock=Date.now;
 Date.now=()=>now;t.after(()=>{Date.now=clock;});
 const {token}=await post('create',{matchFormat:'alliance'});
 await post('game',{token,game:'word'});
 const guest=await post('join',{nickname:'시청자'}),other=await post('join',{nickname:'시청자 2'});
 for(const p of [guest,other])await post('ready',{token:p.token,ready:true});
 const {matchId}=await post('start',{token});
 const final={game:'word',roundLimit:7,round:7,status:'finished',clockAt:now,contributions:[]};
 assert.equal((await post('snapshot',{token,matchId,match:final})).status,200);
 for(let i=0;i<6;i++){
  now+=15000;
  for(const key of [guest.token,other.token])assert.equal((await get(key)).match.status,'finished');
 }
 assert.equal((await get(token)).match.status,'finished');
 assert.equal((await post('word-resume',{token,matchId})).match.status,'finished');
 assert.equal((await post('end',{token:guest.token,matchId})).status,403);
 assert.equal((await post('return',{token:guest.token,matchId})).phase,'lobby');
 assert.equal((await get(other.token)).match.status,'finished');
 assert.equal((await post('return',{token,matchId,fromResults:true})).phase,'lobby');
 assert.equal((await post('return',{token,matchId})).phase,'lobby');
 assert.equal((await get(other.token)).phase,'lobby');
});

test('rhythm set rotates all songs and waits for a new ready vote and the host every time',async t=>{
 const {post,get,seedRoom}=room(t);
 let now=Date.now();const clock=Date.now;
 Date.now=()=>now;t.after(()=>{Date.now=clock;});
 const setTime=time=>{
  now=time;
  seedRoom(room=>{for(const player of room.players)player.lastSeen=now;});
 };
 const {token}=await post('create',{nickname:'요망',matchFormat:'alliance'});
 const viewer=await post('join',{nickname:'연주자'});
 const absent=await post('join',{nickname:'다른연주자'});
 for(const player of [viewer,absent])await post('ready',{token:player.token,ready:true});
 await post('rhythm-song',{token,songId:'agg'});
 let current=await post('start',{token,rhythmChartVersion:6,rhythmSet:true});
 const songs=['agg','inbusaeng','haengs','sul-dambae'];
 assert.equal((await post('round-start',{token,matchId:current.matchId,round:1})).status,409);
 const chart=globalThis.ArenaRhythmRechartsV6.find(song=>song.id==='agg').charts.normal;
 const note=chart.length-1,[at]=chart[note];
 setTime(current.match.started+at+20);
 const score=await post('rhythm-score',{token,chartVersion:6,offsetMs:0,matchId:current.matchId,sequence:1,
  events:[{at,note,delta:0}]});
 const carry=score.match.performance.chain.combo;
 assert.ok(carry>0);
 for(let round=1;round<=songs.length;round++){
  const {matchId,match}=current;
  assert.equal(match.songId,songs[round-1]);
  assert.equal(match.set.round,round);
  assert.equal(match.set.total,songs.length);
  assert.equal(match.set.nextSong?.id,songs[round]);
  assert.equal(current.roundReadiness,null);
  const input={matchId,round};
  setTime(match.started+match.durationMs+120000);
  const results=await get(token);
  assert.equal(results.phase,'playing');
  assert.equal(results.match.status,'finished');
  if(round===songs.length){
   assert.equal(results.roundReadiness,null);
   assert.equal((await post('round-start',{token,...input})).status,409);
   assert.equal((await post('return',{token,matchId,fromResults:true})).phase,'lobby');
   break;
  }
  assert.equal((await post('return',{token,matchId,fromResults:true})).status,409);
  assert.equal((await post('round-start',{token,...input})).status,409);
  assert.equal((await post('round-start',{token:viewer.token,...input})).status,403);
  assert.equal((await post('round-ready',{token:viewer.token,...input})).roundReadiness.ids.length,1);
  if(round===1){
   const kick=playerId=>post('kick',{token,playerId,...input});
   assert.equal((await kick(viewer.playerId)).status,409);
   assert.equal((await kick(absent.playerId)).roundReadiness.total,1);
   const back=await post('join',{nickname:'다른연주자',resumeKey:absent.resumeKey});
   assert.equal(back.phase,'lobby');
  }
  assert.equal((await get(token)).matchId,matchId);
  current=await post('round-start',{token,...input});
  assert.equal(current.match.status,'countdown');
  assert.notEqual(current.matchId,matchId);
  assert.equal(current.match.teamCounts.red,2);
  assert.ok(current.match.seats.some(seat=>seat.team==='red'&&seat.bot));
  if(round===1)assert.equal(current.match.performance.chain.combo,carry);
  assert.equal((await post('round-start',{token,...input})).status,409);
  assert.equal((await post('rhythm-score',{token,matchId,sequence:1})).status,409);
 }
});

test('persistent contribution follows a viewer across rounds, games and a new session',async t=>{
 const {post,get,seedRoom}=room(t);
 const host=await post('create',{matchFormat:'alliance'});
 const first=await post('join',{nickname:'하나'}),second=await post('join',{nickname:'둘'});
 const {token}=host;
 const start=async game=>{
  assert.equal((await post('game',{token,game})).status,200);
  await post('ready',{token:first.token,ready:true});
  await post('ready',{token:second.token,ready:true});
  return post('start',{token,rhythmChartVersion:6,rhythmSet:true});
 };
 const game=await start('word'),matchId=game.matchId;
 const a=score=>({ranked:true,playerId:first.playerId,score,turns:1});
 const b={ranked:true,playerId:second.playerId,score:-150,turns:1};
 const boss=game.players.find(p=>p.kind==='boss');
 const input={game:'word',roundLimit:7,status:'break',round:1,clockAt:1000,contributions:[
  a(100),b,{...a(400),playerId:boss.id},{...a(400),playerId:host.playerId},
  {...a(400),ranked:false}
 ]};
 // Repeated and concurrent polls/snapshots cannot record the same result twice.
 await Promise.all([post('snapshot',{token,matchId,match:input}),post('snapshot',{token,matchId,match:input}),get(token)]);
 const saved=await get(first.token);
 assert.deepEqual(saved.contribution.rows.map(({name,points,rank,rounds})=>({name,points,rank,rounds})),[
  {name:'하나',points:14,rank:1,rounds:1},{name:'둘',points:0,rank:2,rounds:1}
 ]);
 assert.deepEqual(saved.contribution.me,{points:14,rank:1,latest:{game:'word',points:14}});
 const firstGrant={status:'credited',points:100/7},zeroGrant={status:'credited',points:0};
 const places={[host.playerId]:1,[boss.id]:1,[first.playerId]:1,[second.playerId]:4};
 const firstRanks={round:places,total:places};
 assert.deepEqual(saved.contribution.wordRound,{matchId,round:1,entries:{[first.playerId]:firstGrant},totals:{[first.playerId]:100/7},ranks:firstRanks});
 const hostLedger=(await get(token)).contribution;
 assert.equal(hostLedger.me,null);
 assert.deepEqual(hostLedger.wordRound,{matchId,round:1,entries:{[first.playerId]:firstGrant,[second.playerId]:zeroGrant},totals:{[first.playerId]:100/7,[second.playerId]:0},ranks:firstRanks});
 for(const player of [first,second])await post('round-ready',{token:player.token,matchId,round:1});
 assert.equal((await post('round-start',{token,matchId,round:1})).status,200);
 const cards={[first.playerId]:{score:100,turns:1,ratingSum:100},[second.playerId]:{score:-150,turns:1,ratingSum:0}};
 const round2={...input,round:2,status:'playing',clockAt:2000,roundScoreBase:{cards},contributions:[a(100),b]};
 await post('snapshot',{token,matchId,match:round2});
 assert.equal((await get(first.token)).contribution.wordRound,undefined);
 assert.deepEqual((await get(first.token)).match.roundScoreBase.cards,{[first.playerId]:cards[first.playerId],[second.playerId]:{score:-150,turns:1}});
 assert.deepEqual((await get(token)).match.roundScoreBase.cards,cards);
 await post('snapshot',{token,matchId,match:{...round2,status:'break',clockAt:2001,contributions:[
  {...a(150),turns:2},{...b,score:-50,turns:2}
 ]}});
 assert.deepEqual((await get(first.token)).contribution.wordRound,{matchId,round:2,entries:{[first.playerId]:{status:'credited',points:50/7}},totals:{[first.playerId]:150/7},
  ranks:{round:{[first.playerId]:2,[second.playerId]:1},total:{[first.playerId]:1,[second.playerId]:2}}});
 await post('end',{token,matchId});
 assert.equal((await get(first.token)).contribution.me.points,21);
 assert.equal((await get(second.token)).contribution.me.points,14);
 const tetris=await start('tetris');
 const tetrisResult={game:'tetris',status:'playing',blockSeries:{phase:'break',format:'alliance',roundLimit:5,round:1,clockAt:Date.now(),creditVersion:tetris.match.tetrisCreditVersion},
  players:[{id:first.playerId,personal:{lines:10,attack:20}},{id:second.playerId,personal:{lines:0,attack:0}},{id:boss.id,personal:{lines:40,attack:25}}]};
 assert.equal((await post('snapshot',{token,matchId:tetris.matchId,match:tetrisResult,checkpoint:{}})).status,200);
 const tetrisViewer=(await get(first.token)).contribution;
 assert.equal(tetrisViewer.me.points,33);
 assert.deepEqual(tetrisViewer.tetrisRound.entries,{[first.playerId]:11.4});
 assert.deepEqual(tetrisViewer.tetrisRound.totals,{[first.playerId]:11.4});
 assert.deepEqual(tetrisViewer.tetrisRound.ranks.round,{[boss.id]:1,[first.playerId]:2,[second.playerId]:3});
 assert.equal((await get(token)).contribution.tetrisRound.entries[second.playerId],0);
 await post('end',{token,matchId:tetris.matchId});
 const fps=await start('fps');
 await post('fps-go',{token,matchId:fps.matchId});
 seedRoom(state=>{state.match.playEndsAt=Date.now()-1;});
 const rows=fps.players.map(p=>({seat:p.seat,kills:p.id===second.playerId?3:0,assists:0,deaths:1}));
 const end=await post('fps-finish',{token,matchId:fps.matchId,rows});
 assert.equal(end.contribution.rows[0].name,'둘');
 assert.equal(end.contribution.rows[0].points,89);
 await post('return',{token,matchId:fps.matchId,fromResults:true});
 const rhythm=await start('rhythm');
 seedRoom(state=>{
  state.match.started=Date.now()-state.match.durationMs-3000;
  state.match.scores[first.playerId].score=10000000;
 });
 const newSong=await get(first.token);
 assert.equal(newSong.contribution.me.points,58);
 assert.equal(newSong.contribution.me.latest.game,'rhythm');
 await post('end',{token,matchId:rhythm.matchId});
 const race=await start('racing');
 seedRoom(state=>{
  const match=state.match;match.status='finished';match.phaseAt=Date.now()-15000;
  match.rounds=[{round:match.round,rows:[{id:first.playerId,points:30},{id:second.playerId,points:0}]}];
 });
 assert.equal((await get(first.token)).contribution.me.points,78);
 const rejoined=await post('join',{nickname:'하나',resumeKey:first.resumeKey});
 assert.equal(rejoined.playerId,first.playerId);
 assert.equal(rejoined.contribution.me.points,78);
 assert.equal(rejoined.contribution.me.rank,2);
 assert.equal(rejoined.contribution.rows.find(row=>row.id===first.playerId).rounds,6);
 assert.equal(rejoined.contribution.rows.length,2);
});

test('word awards freeze the official candidates after the final round and wait for a host draw',async t=>{
 const {post,get}=room(t);
 const host=await post('create',{matchFormat:'alliance'}),{token}=host;
 await post('game',{token,game:'word'});
 await post('audience-bots',{token,enabled:true});
 const spectators=[];
 for(let i=1;i<=8;i++){
  const viewer=await post('join',{nickname:'시청자 '+i});
  spectators.push(viewer);await post('ready',{token:viewer.token,ready:true});
 }
 const start=await post('start',{token}),{matchId}=start,nari=start.players.find(p=>p.kind==='boss'),bot=start.players.find(p=>p.kind==='audience-bot');
 const cards=[[host.playerId,100,2],[nari.id,80,2],[bot.id,1000,2],...spectators.map((p,i)=>[p.playerId,i<7?99:45,1])]
  .map(([playerId,score,turns])=>({playerId,score,turns,ranked:true}));
 const snapshot={game:'word',roundLimit:7,round:6,status:'playing',clockAt:1000,contributions:cards};
 await post('snapshot',{token,matchId,match:snapshot});
 assert.equal((await get(token)).skill.current,null);
 await post('snapshot',{token,matchId,match:{...snapshot,status:'break',clockAt:1001}});
 assert.equal((await get(token)).skill.current,null);
 for(const viewer of spectators)await post('round-ready',{token:viewer.token,matchId,round:6});
 await post('round-start',{token,matchId,round:6});
 const final={...snapshot,round:7,status:'finished',clockAt:1002,contributions:cards};
 const copies=await Promise.all(Array.from({length:3},()=>post('snapshot',{token,matchId,match:final})));
 assert.equal(copies[0].skill.current.tier,'both');
 assert.ok(copies.every(copy=>copy.skill.current.candidateCount===7&&copy.skill.current.drawPhase==='pending'));
 assert.ok(copies.every(copy=>copy.skill.current.winners.length===0));
 const last=await get(spectators.at(-1).token);
 assert.deepEqual(last.skill.current.me,{yomang:'loss',nari:'win'});
 assert.equal(last.skill.current.awarded,false);
 await post('end',{token,matchId});
 const first=await post('join',{nickname:'시청자 1',resumeKey:spectators[0].resumeKey});
 assert.deepEqual(first.skill.current.winners,[]);
 assert.deepEqual(first.skill.current.me,{yomang:'win',nari:'win'});
 assert.equal(first.skill.current.candidate,true);
 assert.equal(first.skill.current.awarded,false);
});
test('FPS skill outcomes preserve the two individual comparisons from each own heat',async t=>{
 const {post,get,seedRoom}=room(t);
 const host=await post('create',{matchFormat:'alliance'}),{token}=host;
 await post('game',{token,game:'fps'});
 const viewers=[];
 for(let i=0;i<4;i++)viewers.push(await post('join',{nickname:'시청자 '+i}));
 const heat=async (i)=>{
  const eligible=(await get(token)).fpsAudienceIds;
  for(const viewer of viewers.filter(p=>eligible.includes(p.playerId)))await post('ready',{token:viewer.token,ready:true});
  const start=i===0?await post('start',{token}):await get(token),{matchId}=start;
  await post('fps-go',{token,matchId});
  seedRoom(state=>{state.match.playEndsAt=Date.now()-1;});
  const rows=start.players.map(p=>({seat:p.seat,deaths:1,assists:0,kills:p.host?(i===0?5:1):p.kind==='boss'?2:4}));
  return post('fps-finish',{token,matchId,rows});
 };
 const first=await heat(0);
 assert.equal(first.skill.current,null);
 await get(token);
 const last=await heat(1);
 assert.equal(last.skill.current.candidateCount,2);
 assert.equal(last.skill.current.tier,'both');
 const earlier=await get(viewers[0].token);
 assert.deepEqual(earlier.skill.current.me,{yomang:'loss',nari:'win'});
 assert.deepEqual(earlier.contribution.fpsRound.comparisons,{[viewers[0].playerId]:{round:1,...earlier.skill.current.me}});
 assert.deepEqual(earlier.contribution.fpsRound.opponents,last.contribution.fpsRound.opponents);
 assert.equal(earlier.skill.current.awarded,false);
 const later=await get(viewers[2].token);
 assert.deepEqual(later.skill.current.me,{yomang:'win',nari:'win'});
 assert.deepEqual(later.contribution.fpsRound.comparisons,{[viewers[2].playerId]:{round:2,...later.skill.current.me}});
 assert.equal(later.skill.current.awarded,true);
});
test('FPS counts every team kill but preserves only a withdrawn viewer’s own contribution and skill comparison',async t=>{
 const {post,seedRoom}=room(t);
 const host=await post('create',{matchFormat:'alliance'}),{token}=host;
 await post('game',{token,game:'fps'});
 const player=await post('join',{nickname:'플레이어'}),legacy=await post('join',{nickname:'이전 버전'});
 for(const p of [player,legacy])await post('ready',{token:p.token,ready:true});
 const start=await post('start',{token}),{matchId}=start;
 await post('fps-go',{token,matchId});
 for(const p of [player,legacy])await post('return',{token:p.token,matchId});
 seedRoom(s=>{s.match.playEndsAt=Date.now()-1;});
 const rows=start.players.map(p=>({seat:p.seat,kills:p.team==='red'?14:4,deaths:1,assists:0,
  ...(p.id===player.playerId?{personal:{id:p.id,kills:2,deaths:1,assists:0}}:{})}));
 const result=await post('fps-finish',{token,matchId,rows}),award=result.skill.current;
 assert.equal(result.match.finals.teams.red.kills,28);
 assert.equal(result.match.finals.rows.find(p=>p.id===player.playerId).kills,2);
 assert.equal(result.contribution.rows.find(p=>p.id===player.playerId).points,67);
 assert.equal(result.contribution.rows.some(p=>p.id===legacy.playerId),false);
 assert.deepEqual(result.contribution.fpsRound.comparisons,{[player.playerId]:{round:1,yomang:'loss',nari:'loss'}});
 assert.equal(award.candidateCount,0);
 assert.equal(result.match.results.rows.find(p=>p.id===legacy.playerId).personal,null);
});
test('racing waits for five distinct courses and sums each course once',async t=>{
 const {post,get,seedRoom}=room(t);
 const host=await post('create',{matchFormat:'alliance'}),{token}=host;
 const viewer=await post('join',{nickname:'레이서'});
 await post('game',{token,game:'racing'});
 await post('ready',{token:viewer.token,ready:true});
 let stage=await post('start',{token});
 for(const [index,track] of TRACKS.entries()){
  assert.equal(stage.status,200);
  assert.equal(TRACKS[stage.match.round].id,track.id);
  seedRoom(state=>{
   const match=state.match;match.status='finished';match.phaseAt=Date.now()-11000;
   const rows=match.cars.map(p=>({id:p.id,points:p.id===viewer.playerId?15:p.id===host.playerId?10:8}));
   match.rounds=[{round:match.round,track:track.id,rows}];
  });
  const result=await get(viewer.token);
  if(index+1<TRACKS.length){
   assert.equal(result.skill.current,null);
   const round={matchId:stage.matchId,round:index+1};
   assert.notEqual((await post('race-track',{token,...round,trackId:track.id})).status,200);
   await post('race-track',{token,...round,trackId:TRACKS[index+1].id});
   await post('round-ready',{token:viewer.token,...round});
   stage=await post('round-start',{token,...round});
  }
  else{
   assert.equal(result.skill.current.tier,'both');
   assert.deepEqual(result.skill.current.me,{yomang:'win',nari:'win'});
   assert.deepEqual(result.skill.current.winners,['레이서']);
  }
 }
});

test('Tetris and rhythm compare accumulated personal scores only after their complete sets',async t=>{
 const {post,get,seedRoom}=room(t);
 const host=await post('create',{matchFormat:'alliance'}),{token}=host;
 const viewer=await post('join',{nickname:'참가자'});
 const start=async game=>{
  await post('game',{token,game});
  await post('ready',{token:viewer.token,ready:true});
  return post('start',{token,rhythmChartVersion:6,rhythmSet:true});
 };
 const blocks=await start('tetris'),nari=blocks.players.find(p=>p.kind==='boss');
 for(let round=1;round<=5;round++){
  const phase=round===5?'finished':'break';
  const match={game:'tetris',status:round===5?'finished':'playing',
   blockSeries:{format:'alliance',roundLimit:5,round,phase,clockAt:1000+round*2,creditVersion:blocks.match.tetrisCreditVersion},
   players:[{id:host.playerId,personal:{lines:3,attack:0}},{id:nari.id,personal:{lines:10,attack:2}},
    {id:viewer.playerId,personal:{lines:round===5?0:5,attack:0}}]};
  const result=await post('snapshot',{token,matchId:blocks.matchId,match,checkpoint:{}});
  assert.equal(result.status,200);
  const chat=await post('chat',{token:viewer.token,text:'라운드 '+round+' 수고하셨어요'});
  assert.equal(chat.status,200);
  assert.equal((await get(token)).messages.at(-1).text,'라운드 '+round+' 수고하셨어요');
  if(round===5){
   assert.deepEqual((await get(viewer.token)).skill.current.me,{yomang:'win',nari:'loss'});
   assert.equal(result.skill.current.tier,'yomang');
   const credit=(await get(viewer.token)).contribution;
   assert.equal(credit.me.points,8);
   assert.deepEqual(credit.tetrisRound.entries,{[viewer.playerId]:0});
   assert.deepEqual(credit.tetrisRound.totals,{[viewer.playerId]:8});
   break;
  }
  assert.equal(result.skill.current,null);
  await post('round-ready',{token:viewer.token,matchId:blocks.matchId,round});
  await post('round-start',{token,matchId:blocks.matchId,round});
  const next={...match,blockSeries:{...match.blockSeries,phase:'playing',round:round+1,clockAt:1001+round*2}};
  await post('snapshot',{token,matchId:blocks.matchId,match:next,checkpoint:{}});
  assert.equal((await post('chat',{token:viewer.token,text:'플레이 중 메시지'})).status,409);
 }
 await post('end',{token,matchId:blocks.matchId});
 await start('rhythm');
 const totals=new Map();
 for(let round=1;round<=4;round++){
  seedRoom(state=>{
   state.match.started=Date.now()-state.match.durationMs-3000;
   state.match.scores[viewer.playerId].score=round===4?0:10000000;
   state.match.scores[host.playerId].score=round===4?10000000:0;
  });
  const result=await get(viewer.token);
  for(const player of result.match.results)totals.set(player.id,(totals.get(player.id)??0)+player.score);
  if(round===4){
   const vsNari=totals.get(viewer.playerId)-totals.get(nari.id);
   assert.deepEqual(result.skill.current.me,{yomang:'win',nari:vsNari>0?'win':vsNari<0?'loss':'tie'});
   assert.deepEqual(new Set(result.skill.awards.map(award=>award.game)),new Set(['tetris','rhythm']));
   break;
  }
  assert.equal(result.skill.current,null);
  await post('round-ready',{token:viewer.token,matchId:result.matchId,round});
  await post('round-start',{token,matchId:result.matchId,round});
 }
});
