import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceRace,advanceRoomRace,applyRaceInput,createRaceMatch,viewRace,raceInputWindowMs} from '../server/race-match.mjs';
import {canRecoverKart,recoveryCooldownMs} from '../dist/race-recovery.mjs';

const drivers=['blue','red'].map(team=>({id:team,seat:team+'-0',name:team,team,bot:false}));
function running(){
  const match=createRaceMatch(drivers,0);
  advanceRace(match,3000);
  Object.assign(match.cars[0],{distance:200,lane:6,wallContact:true,heading:1.45,speed:0});
  Object.assign(match.cars[1],{distance:200,lane:0,speed:0});
  return match;
}
const command=(seq,actionAt,fields={})=>({seq,actionAt,gas:false,steer:0,brake:false,drift:false,use:false,...fields});
function submit(match,at,cmd){
  return applyRaceInput(match,drivers[0],{round:match.round,...cmd,inputs:[cmd]},at);
}

test('a replayed recovery edge returns a stranded driver once to unoccupied road without granting progress or items',()=>{
  const match=running(),[car,other]=match.cars;
  Object.assign(car,{item:'shield',lastBoxPass:2,score:10});
  const recover=command(1,3025,{recover:true});
  advanceRoomRace(match,3100);
  assert.ok(submit(match,3100,recover));
  const projected=viewRace(match,3100).cars[0];
  assert.equal(projected.recoveredAt,3025);assert.equal(car.recoveredAt,0);
  assert.ok(submit(match,3100,recover));
  advanceRoomRace(match,3100+raceInputWindowMs);
  assert.equal(car.recoveredAt,projected.recoveredAt);
  assert.ok(car.distance<=200&&car.distance<other.distance);
  assert.equal(car.heading,0);assert.equal(car.wallContact,false);
  assert.equal(car.lastBoxPass,2);assert.equal(car.item,'shield');assert.equal(car.score,10);
  assert.equal(other.distance,200);assert.equal(other.speed,0);
  assert.ok(submit(match,3200,command(2,3150,{recover:true})));
  advanceRace(match,3200);
  assert.equal(car.recoveredAt,3025);
  assert.equal(canRecoverKart(car,3025+recoveryCooldownMs),true);
});

test('recovery rejects moving, airborne, finished and older karts and ignores pre-start presses',()=>{
  const match=running(),[car]=match.cars;
  for(const fields of [{speed:30,wallContact:false},{airborneUntil:5000},{magnetUntil:5000},{retired:true},{finished:3024},{recoveryEnabled:false}]){
    assert.equal(canRecoverKart({...car,...fields},3025),false);
  }
  const countdown=createRaceMatch(drivers,0);
  assert.ok(submit(countdown,2000,command(1,2000,{recover:true})));
  advanceRace(countdown,3200);
  assert.equal(countdown.cars[0].recoveredAt,0);
});

test('room inputs opt into reverse without changing ordinary brake packets',()=>{
  for(const reverse of [false,true]){
    const match=running(),[car]=match.cars;
    Object.assign(car,{lane:0,heading:0,wallContact:false,speed:0});
    match.cars[1].distance+=100;
    const cmd=command(1,3000,{brake:true,...(reverse?{reverse}: {})});
    assert.ok(submit(match,3000,cmd));
    advanceRace(match,4000);
    assert.equal(car.distance<200,reverse);assert.equal(!!car.reverseSpeed,reverse);
  }
});
