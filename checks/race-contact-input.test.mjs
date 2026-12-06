import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceRace,advanceRoomRace,applyRaceInput,createRaceMatch,viewRace,raceInputWindowMs} from '../server/race-match.mjs';
import {driveKart,neutralInput} from '../dist/kart-rules.mjs';
import {createSpeedCourse} from '../dist/race-track-art.js';

const drivers=['blue','red'].map(team=>({id:team,seat:team+'-0',name:team,team,bot:false}));
function race(){
  const match=createRaceMatch(drivers,0);
  advanceRace(match,3000);
  for(const car of match.cars)Object.assign(car,{distance:110,lane:0,speed:0,heading:0,travelHeading:0});
  return match;
}
test('oblique parked bodies and a kart passing their noses do not trigger false bumper impacts',()=>{
  const match=race(),[a,b]=match.cars;
  Object.assign(a,{heading:.98,travelHeading:.98});
  Object.assign(b,{distance:113.5,heading:1,travelHeading:1});
  advanceRace(match,3050);
  assert.deepEqual([a.distance,b.distance],[110,113.5]);
  Object.assign(a,{heading:0,travelHeading:0});
  Object.assign(b,{distance:112.5,lane:2.05,speed:25,heading:-1.3,travelHeading:-1.3});
  advanceRace(match,3200);
  assert.equal(a.distance,110);
  assert.equal(a.speed,0);
});
test('turning noses touch before the centre lanes overlap, and retain speed through a glancing contact',()=>{
  const match=race(),[a,b]=match.cars;
  Object.assign(a,{speed:26,heading:.75,travelHeading:.25});
  Object.assign(b,{lane:2.9,speed:26});
  advanceRace(match,3100);
  assert.ok(b.lane>3&&b.lane-a.lane>2.4);
  assert.ok(a.speed>20&&b.speed>24);
  assert.ok(b.impactAt>0&&a.distance>110&&b.distance>110);
});
test('a high-speed head-on crossing retains the entry sides throughout the collision',()=>{
  const match=race(),[a,b]=match.cars;
  Object.assign(a,{lane:-1.96,speed:37,heading:1.38,travelHeading:1.38});
  Object.assign(b,{lane:1.96,speed:37,heading:-1.38,travelHeading:-1.38});
  for(let t=3050;t<=3200;t+=50){
    advanceRace(match,t);
    assert.ok(b.lane-a.lane>3.65);
    assert.ok(a.speed<15&&b.speed<15);
  }
});

const command=(seq,actionAt,payload)=>({...neutralInput,gas:true,use:false,seq,actionAt,...payload});
function deliver(match,actions,at){
  return applyRaceInput(match,drivers[0],{round:0,...actions.at(-1),inputs:actions},at);
}
test('a late burst retains its original tap duration in a present-day snapshot without rewriting settled physics',()=>{
  const match=race(),[car,other]=match.cars;
  Object.assign(car,{speed:26});other.distance+=100;
  const course=createSpeedCourse(0);
  const down=command(1,3100,{steer:1}),up=command(2,3160,{steer:0});
  advanceRoomRace(match,3300);
  const reference={...car};
  assert.equal(match.time,3000);
  assert.ok(deliver(match,[down,up],3300));
  assert.ok(deliver(match,[down],3310));
  const pending=JSON.stringify(match);
  const seen=viewRace(match,3300);
  assert.equal(seen.time,3300);assert.equal(seen.settledAt,3000);
  assert.equal(car.appliedSeq,0);assert.equal(seen.cars[0].appliedSeq,2);
  assert.equal('pendingInputs' in seen.cars[0],false);
  assert.equal(JSON.stringify(match),pending);
  driveKart(reference,neutralInput,course,.05,3050);
  driveKart(reference,neutralInput,course,.05,3100);
  driveKart(reference,down,course,.05,3150);
  driveKart(reference,down,course,.01,3160);
  driveKart(reference,up,course,.04,3200);
  driveKart(reference,up,course,.05,3250);
  driveKart(reference,up,course,.05,3300);
  advanceRoomRace(match,3300+raceInputWindowMs);
  assert.equal(car.appliedSeq,2);
  for(const key of ['speed','steering','heading','travelHeading','lane','distance']){
    assert.ok(Math.abs(reference[key]-car[key])<.000001,key);
    assert.equal(seen.cars[0][key],car[key],key);
  }
});
test('sub-tick presses, boost item replay, old round and malformed input bundles',()=>{
  const match=race(),[car,other]=match.cars;
  Object.assign(car,{speed:20,item:'boost'});other.distance+=100;
  const down=command(1,3010,{steer:-1,use:true}),up=command(2,3026,{steer:0});
  assert.equal(deliver(match,[down],3010),true);
  assert.equal(deliver(match,[down,up],3026),true);
  assert.equal(deliver(match,[down,up],3049),true);
  assert.equal(deliver(match,[up,down],3049),false);
  assert.equal(deliver(match,[{...up,seq:3,actionAt:NaN}],3049),false);
  assert.equal(car.seq,2);
  advanceRace(match,3050);
  assert.ok(car.heading<0&&car.steering<0);
  assert.equal(car.item,null);assert.equal(car.boostKind,'item');
  assert.equal(car.appliedSeq,2);
  const old=command(3,3060,{steer:-1});
  assert.equal(applyRaceInput(match,drivers[0],{...old,round:1,inputs:[old]},3060),true);
  assert.equal(car.seq,2);
});
test('a bumper can push a stationary kart over the line on this tick and awards one finite finish',()=>{
  const match=race(),[rear,front]=match.cars;
  const line=createSpeedCourse(0).length*3;
  Object.assign(front,{distance:line-.10,speed:0});
  Object.assign(rear,{distance:line-4,speed:35});
  advanceRace(match,3050);
  assert.ok(front.distance>=line&&front.distance<line+1);
  assert.ok(Number.isFinite(front.finished)&&front.finished>3000&&front.finished<=3050);
  assert.equal(rear.finished,null);
  const finishTime=front.finished;
  advanceRace(match,3100);
  assert.equal(front.finished,finishTime);
  assert.ok(front.distance>line);
});
test('a short countersteer keeps its duration through uneven delivery after half a second of quiet',()=>{
  const match=race(),[car,other]=match.cars;other.distance+=100;
  advanceRoomRace(match,3100);
  deliver(match,[command(1,3000,{})],3100);
  advanceRoomRace(match,3510);
  deliver(match,[command(2,3500,{steer:-1})],3510);
  const started=car.scheduledAt;
  advanceRoomRace(match,3646);
  deliver(match,[command(3,3554,{steer:0})],3646);
  assert.ok(Math.abs(car.scheduledAt-started-54)<=5);
});
test('nearby drivers receive the controls in effect on the current physics tick',()=>{
  const match=race(),[player,bot]=match.cars;
  bot.distance+=100;bot.bot=true;
  const brake=command(1,3030,{gas:false,brake:true,steer:-1});
  assert.ok(deliver(match,[brake],3030));
  assert.deepEqual(viewRace(match,3030).cars[0].drive,neutralInput);
  advanceRace(match,3050);
  const visible=viewRace(match,3050).cars;
  assert.deepEqual(visible[0].drive,{gas:false,brake:true,steer:-1,drift:false});
  assert.ok(visible[1].drive.gas);
  assert.equal('controls' in visible[0],false);
  assert.equal('pendingInputs' in visible[0],false);
  assert.ok(player.inputAt>3000);
  advanceRace(match,5000);
  assert.deepEqual(viewRace(match,5000).cars[0].drive,neutralInput);
});
