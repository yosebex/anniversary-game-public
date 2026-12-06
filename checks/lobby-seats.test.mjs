import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {roomApi} from '../server/lobby.mjs';
const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
const env={DB,LOCAL_TRUSTED:true},code='SEATS12';
async function post(path,data={}){const res=await roomApi(new Request('https://arena.test/api/room/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,...data})}),env);return {status:res.status,...await res.json()};}
async function state(token,roomCode=code){const res=await roomApi(new Request('https://arena.test/api/room/state?code='+roomCode,{headers:{Authorization:'Bearer '+token}}),env);return {status:res.status,...await res.json()};}
function twelve(s){assert.equal(s.players.length,12);for(const team of ['blue','red'])assert.equal(s.players.filter(p=>p.team===team).length,6);assert.equal(new Set(s.players.map(p=>p.seat)).size,12);assert.equal(s.players.find(p=>p.host).team,'blue');assert.equal(s.players.find(p=>p.kind==='boss').team,'red');}
const host=await post('create',{nickname:'요망'});twelve(host);
assert.equal(host.players.filter(p=>p.bot).length,11);
assert.equal((await post('join',{nickname:'팀 없음'})).status,400);
const blue=[];
for(let i=0;i<4;i++)blue.push(await post('join',{nickname:'동료'+i,team:'blue'}));
const race=await Promise.all(['마지막A','마지막B'].map(nickname=>post('join',{nickname,team:'blue'})));
assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);blue.push(race.find(r=>r.status===200));
const red=[];for(let i=0;i<5;i++)red.push(await post('join',{nickname:'상대'+i,team:'red'}));
const full=await state(host.token);twelve(full);assert.equal(full.players.filter(p=>!p.bot).length,11);
assert.equal((await post('join',{nickname:'열두번째사람',team:'red'})).status,409);
assert.equal((await post('team',{token:host.token,team:'red'})).status,409);
assert.equal((await post('bot',{token:host.token,remove:full.players.find(p=>p.kind==='boss').id})).status,409);
const original=blue[0];
assert(!JSON.stringify(full.players).includes(original.resumeKey));assert(!JSON.stringify(full).includes(original.token));
await post('leave',{token:original.token});
const replacement=await post('join',{nickname:'교대',team:'blue'});assert.equal(replacement.status,200);
await post('leave',{token:red[0].token});
assert.equal((await post('join',{nickname:'동료0',team:'red',resumeKey:original.resumeKey})).status,409,'cannot evade original-team capacity by selecting other team');
await post('leave',{token:replacement.token});
const returning=await post('join',{nickname:'동료0',team:'red',resumeKey:original.resumeKey});
assert.equal(returning.status,200);assert.equal(returning.playerId,original.playerId);assert.equal(returning.players.find(p=>p.id===original.playerId).team,'blue');
assert.equal((await state(original.token)).status,401,'old session cannot control the returned participant');
const resumed=await post('join',{nickname:'동료0',team:'red',resumeKey:returning.resumeKey});
assert.equal(resumed.status,200);twelve(resumed);assert.equal(resumed.playerId,returning.playerId);
assert.notEqual(resumed.players.find(p=>p.id===resumed.playerId).connectionId,returning.players.find(p=>p.id===returning.playerId).connectionId);
assert.equal((await state(returning.token)).status,401);Object.assign(returning,resumed);
for(const p of [...blue.slice(1),returning,...red.slice(1)])await post('ready',{token:p.token,ready:true});
const start=await post('start',{token:host.token});assert.equal(start.status,200);
const late=await post('join',{nickname:'경기중참가',team:'red'});assert.equal(late.status,200);assert.equal(late.phase,'playing');assert.equal(late.matchId,start.matchId);twelve(late);
await post('return',{token:returning.token,matchId:start.matchId});await post('leave',{token:returning.token});twelve(await state(host.token));
const originalNow=Date.now;Date.now=()=>originalNow()+61000;
try{const after=await state(host.token);twelve(after);assert.equal(after.players.filter(p=>!p.bot).length,1);assert.equal(after.phase,'playing');const rejoin=await post('join',{nickname:'동료0',resumeKey:returning.resumeKey,team:'red'});assert.equal(rejoin.status,200);assert.equal(rejoin.players.find(p=>p.id===rejoin.playerId).team,'blue');}finally{Date.now=originalNow;}
// An existing room with eight blue teammates migrates to six seats on each side.
const legacy={code:'OLDROOM',phase:'lobby',game:'word',serial:1,hostId:'h',messages:[],actions:[],players:[{id:'h',name:'host',team:'red',host:true,bot:false,token:'legacy'},...Array.from({length:8},(_,i)=>({id:'old'+i,name:'old'+i,team:'blue',bot:false,token:'legacy'+i}))]};
db.prepare('INSERT INTO arena_rooms (code,state,revision,updated_at) VALUES (?,?,1,?)').run('OLDROOM',JSON.stringify(legacy),Date.now());
const migrated=await roomApi(new Request('https://arena.test/api/room/state?code=OLDROOM',{headers:{Authorization:'Bearer legacy'}}),env);const m=await migrated.json();twelve(m);assert.equal(m.players.filter(p=>!p.bot).length,9);
assert.equal(m.players.find(p=>p.host).name,'요망');
console.log('12 seats, fixed leaders, concurrent last-seat joins, remembered teams, mid-match entry, disconnect replacement and legacy migration passed.');

const duelCode='NARIDUEL',duelPost=(path,data)=>post(path,{code:duelCode,...data});
const leader=await duelPost('create',{nickname:'요망'});
const guest=await duelPost('join',{nickname:'대기중인 참가자',team:'red'});
assert.equal((await duelPost('match-format',{token:guest.token,format:'duel'})).status,403);
const mode=await duelPost('match-format',{token:leader.token,format:'duel'});
assert.equal(mode.matchFormat,'duel');twelve(mode);
for(const game of ['word','tetris','fps','rhythm','racing']){
 await duelPost('game',{token:leader.token,game});
 const started=await duelPost('start',{token:leader.token});
 assert.equal(started.status,200,game);
 assert.deepEqual(started.players.map(p=>p.name),['요망','개나리']);
 assert.equal((await duelPost('match-format',{token:leader.token,format:'teams'})).status,403);
 const hostState=await state(leader.token,duelCode);
 assert.deepEqual(hostState.players.map(p=>p.name),['요망','개나리']);
 if(game==='racing'){
  assert.deepEqual(started.match.cars.map(c=>c.distance),[0,0]);
  assert.equal(hostState.match.cars.length,2);
 }
 if(game==='rhythm')assert.deepEqual(hostState.match.seats.map(p=>p.name),['요망','개나리']);
 if(game==='word'){
  const resume=await duelPost('word-resume',{token:leader.token,matchId:started.matchId});
  assert.equal(resume.players.length,2);
 }
 const waiting=await state(guest.token,duelCode);
 assert.equal(waiting.phase,'lobby');assert.ok(waiting.matchInProgress);assert.equal(waiting.match,null);
 assert.equal((await duelPost('action',{token:guest.token,action:'left'})).status,409);
 if(game==='racing'){
  const newcomer=await duelPost('join',{nickname:'늦게 온 참가자',team:'blue'});
  assert.equal(newcomer.phase,'lobby');assert.ok(newcomer.matchInProgress);
  assert.equal((await duelPost('race-input',{token:newcomer.token,matchId:started.matchId})).status,409);
  await duelPost('leave',{token:newcomer.token});
 }
 const back=await duelPost('return',{token:leader.token,matchId:started.matchId});
 assert.equal(back.phase,'lobby');twelve(back);
}
const teams=await duelPost('match-format',{token:leader.token,format:'teams'});
assert.equal(teams.players.find(p=>p.id===guest.playerId).seat,guest.players.find(p=>p.id===guest.playerId).seat);
assert.equal((await duelPost('start',{token:leader.token})).status,409);
await duelPost('ready',{token:guest.token,ready:true});
const teamGame=await duelPost('start',{token:leader.token});
assert.equal(teamGame.status,200);twelve(teamGame);assert.equal(teamGame.match.cars.length,12);
console.log('Five duel rosters, waiting and late guests, ending, readiness and 6v6 return passed.');
db.close();
