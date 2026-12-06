import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {roomApi} from '../server/lobby.mjs';
import {createRaceMatch,advanceRace,applyRaceInput} from '../server/race-match.mjs';
import {TRACKS} from '../dist/race-track-art.js';
import {pointTable} from '../dist/kart-rules.mjs';

const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){return {
  async first(){return db.prepare(sql).get(...args)||null;},
  async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}
};}};}};
const env={DB,LOCAL_TRUSTED:true},code='RACE6';
async function request(path,options){
  const response=await roomApi(new Request('https://arena.test/api/room/'+path,options),env);
  return {...await response.json(),httpStatus:response.status};
}
const post=(path,token,data={})=>request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,token,...data})});
const state=token=>request('state?code='+code,{headers:{Authorization:'Bearer '+token}});
const originalNow=Date.now;
let now=originalNow();
Date.now=()=>now;
try{
  const host=await post('create',null);
  const guest=await post('join',null,{nickname:'레이서',team:'red'});
  await post('game',host.token,{game:'racing'});
  assert.deepEqual((await state(host.token)).raceTracks,TRACKS.map(({id,name})=>({id,name})));
  assert.equal((await post('race-track',guest.token,{trackId:'orchard'})).httpStatus,403);
  assert.equal((await post('race-track',host.token,{trackId:'unknown'})).httpStatus,400);
  const trackId='orchard',trackIndex=TRACKS.findIndex(track=>track.id===trackId);
  assert.equal((await post('race-track',host.token,{trackId})).raceTrackId,trackId);
  assert.equal((await state(guest.token)).raceTrackId,trackId);
  assert.equal((await state(host.token)).raceConfig.character,'yomang');
  assert.equal((await post('race-config',guest.token,{model:'sprint',character:'robot',color:'#00AAbB'})).raceConfig.color,'#00aabb');
  assert.equal((await post('race-config',guest.token,{character:'mad-scientist'})).raceConfig.character,'mad-scientist');
  assert.equal((await post('race-config',guest.token,{character:'boss'})).httpStatus,400);
  assert.equal((await post('race-config',host.token,{model:'unknown'})).httpStatus,400);
  assert.equal((await post('start',host.token)).httpStatus,409);
  await post('ready',guest.token,{ready:true});
  assert.equal((await post('race-config',guest.token,{model:'cruiser'})).httpStatus,409);
  const room=await post('start',host.token),{matchId}=room;
  assert.equal(room.match.cars.length,12);
  assert.equal(room.match.cars.filter(c=>c.team==='red').length,6);
  assert.equal(room.match.cars.find(c=>c.id===guest.playerId).model,'sprint');
  assert.equal(room.match.cars.find(c=>c.id===guest.playerId).character,'mad-scientist');
  assert.equal(room.match.cars.find(c=>c.seat==='red-0').character,'boss');
  assert.equal(room.match.status,'countdown');
  assert.equal(room.match.round,trackIndex);
  assert.equal((await post('race-track',host.token,{trackId:'metro'})).httpStatus,403);
  assert.equal((await post('snapshot',host.token,{matchId,match:{game:'racing'}})).httpStatus,403);
  const input={matchId,round:trackIndex,seq:1,gas:true,brake:false,steer:0,drift:false,use:false};
  now+=3100;
  const [first,second]=await Promise.all([post('race-input',host.token,input),post('race-input',guest.token,input)]);
  assert.equal(first.httpStatus,200);assert.equal(second.httpStatus,200);
  assert.equal((await post('race-input',guest.token,{...input,seq:2,steer:2})).httpStatus,400);
  assert.equal((await post('race-input',guest.token,{...input,seq:2,matchId:'outdated'})).httpStatus,409);
  assert.equal((await post('race-input',guest.token,{...input,seq:1,brake:true})).httpStatus,200);
  now+=850;
  const snapshot=(await state(host.token)).match;
  const myCar=snapshot.cars.find(c=>c.id===guest.playerId);
  assert.ok(myCar.speed>9);
  assert.ok(snapshot.cars.find(c=>c.id===host.playerId).speed>9);
  assert.equal(myCar.seq,1);
  assert.equal((await post('return',guest.token,{matchId,fromResults:true})).httpStatus,409);
  const rejoin=await post('join',null,{nickname:'레이서',resumeKey:guest.resumeKey});
  assert.equal(rejoin.match.cars.find(c=>c.id===guest.playerId).seq,1);
  assert.equal(rejoin.raceConfig.model,'sprint');
  const late=await post('join',null,{nickname:'교대',team:'blue'});
  const lateCar=late.match.cars.find(c=>c.id===late.playerId);
  assert.ok(lateCar&&!lateCar.bot);
  await post('return',late.token,{matchId});
  assert.equal((await state(host.token)).match.cars.find(c=>c.seat===lateCar.seat).bot,true);
  const raceStarted=room.match.phaseEndsAt;
  let result,peakSpeed=0;
  for(let i=0;i<190;i++){
    now+=10000;
    await state(rejoin.token);
    result=(await state(host.token)).match;
    peakSpeed=Math.max(peakSpeed,...result.cars.map(c=>c.speed));
    if(result.status==='finished')break;
  }
  assert.equal(result.status,'finished');
  assert.ok(peakSpeed>=216/3.6,'the field reaches real racing speed on the existing courses');
  assert.ok(now-raceStarted<300000,'a three-lap race finishes within five minutes');
  assert.equal(result.singleCourse,true);
  assert.deepEqual(result.rounds.map(round=>round.track),[trackId]);
  const totalPoints=result.rounds.flatMap(round=>round.rows).reduce((total,row)=>total+row.points,0);
  assert.equal(result.points.red+result.points.blue,totalPoints);
  assert.equal(result.cars.reduce((total,c)=>total+c.score,0),totalPoints);
  const automatedSeats=new Set(result.cars.filter(car=>car.bot).map(car=>car.seat));
  for(const round of result.rounds){
    // The two humans stopped sending inputs. Bots can finish around parked karts.
    const finishedBots=round.rows.filter(row=>row.finished&&automatedSeats.has(row.seat));
    assert.ok(finishedBots.length>0);
    assert.ok(round.rows.some(row=>!row.finished),'parked drivers must retire');
    assert.deepEqual(round.rows.map(row=>row.points),round.rows.map((row,i)=>row.finished?pointTable[i]:0));
  }
  now+=15000;
  assert.equal((await state(host.token)).match.status,'finished');
  const rest=await state(rejoin.token);
  assert.equal(rest.matchId,matchId);
  assert.equal(rest.match.set.round,1);
  const {round}=rest.roundReadiness;
  assert.equal((await post('round-start',host.token,{matchId,round})).httpStatus,409);
  assert.equal((await post('round-ready',rejoin.token,{matchId,round})).httpStatus,200);
  const next=await post('round-start',host.token,{matchId,round});
  assert.equal(next.httpStatus,200);
  assert.equal(next.match.status,'countdown');
  assert.equal(next.match.set.round,2);
  assert.notEqual(next.matchId,matchId);
  assert.notEqual(next.match.round,trackIndex);
  const back=await post('return',host.token,{matchId:next.matchId});
  const guestBack=await state(rejoin.token);
  assert.equal(back.phase,'lobby');assert.equal(back.game,'racing');
  assert.equal(guestBack.phase,'lobby');assert.equal(guestBack.matchId,null);assert.equal(guestBack.raceConfig.model,'sprint');
  assert.equal(guestBack.players.find(p=>p.id===rejoin.playerId).ready,false);
  assert.equal((await post('race-track',host.token,{trackId:'harbor'})).raceTrackId,'harbor');

  const model=createRaceMatch(room.players,0,'teams',trackId);
  advanceRace(model,3000);
  const live=structuredClone(model);
  live.rulesVersion=3;live.points.red=41;live.phaseEndsAt=399000;
  for(const car of live.cars)Object.assign(car,{distance:900,pace:27,speed:24,boosters:['team']});
  advanceRace(live,live.time);
  assert.equal(live.rulesVersion,5);assert.equal(live.points.red,41);
  assert.ok(live.phaseEndsAt<250000&&live.phaseEndsAt>live.time+60000);
  for(const car of live.cars){
    assert.ok(car.pace>55&&car.pace<=216/3.6);
    assert.equal(car.speed,24);assert.equal(car.distance,900);assert.equal(car.item,null);assert.equal('boosters' in car,false);
  }
  const h=model.cars.find(c=>c.id===host.playerId);
  assert.ok(applyRaceInput(model,{id:h.id},input,3000));
  const replay=structuredClone(model);
  advanceRace(model,18000);
  for(let t=3000;t<18000;t+=127)advanceRace(replay,t);
  advanceRace(replay,18000);
  assert.deepEqual(replay,model);
  const wake=structuredClone(model),continued=structuredClone(model);
  advanceRace(wake,258000);advanceRace(continued,21000);
  assert.equal(wake.time,258000);
  assert.deepEqual(wake.cars.map(c=>[c.distance,c.lane,c.speed]),continued.cars.map(c=>[c.distance,c.lane,c.speed]));
  assert.equal(wake.phaseEndsAt-wake.time,continued.phaseEndsAt-continued.time);
  assert.ok(applyRaceInput(wake,{id:h.id},{...input,seq:4},258000));
  advanceRace(wake,258700);
  assert.ok(wake.cars.find(c=>c.id===h.id).distance>continued.cars.find(c=>c.id===h.id).distance);
  // Fill the remaining seats and release everyone's first input together.
  const lobby=(await state(host.token)).players;
  const members=[rejoin];
  for(const slot of lobby.filter(p=>p.bot&&p.kind!=='boss')){
    const newMember=await post('join',null,{nickname:'선수'+slot.seat,team:slot.team});
    assert.equal(newMember.httpStatus,200);
    members.push(newMember);
  }
  for(const member of members)assert.equal((await post('ready',member.token,{ready:true})).httpStatus,200);
  const full=await post('start',host.token);
  now+=3100;
  assert.equal(full.match.round,0);
  const concurrent=await Promise.all([host,...members].map(member=>post('race-input',member.token,{...input,round:full.match.round,matchId:full.matchId})));
  assert.equal(concurrent.length,11);
  assert.ok(concurrent.every(response=>response.httpStatus===200));
  assert.ok((await state(host.token)).match.cars.filter(car=>!car.bot).every(car=>car.seq===1));
  console.log('12-seat online race, selected three-lap course, result readiness and manual continuation passed.');
}finally{Date.now=originalNow;db.close();}
