import assert from 'node:assert/strict';
import test from 'node:test';
import {brakeDeceleration,curveAt,driveKart,kartLaneLimit,maxReverseSpeed,neutralInput,normalRaceSpeed,progressSpeed,signedKartSpeed,steeringRate} from '../dist/kart-rules.mjs';
import {captureContactStarts,resolveKartContacts} from '../dist/kart-contacts.mjs';
import {createSpeedCourse,TRACKS} from '../dist/race-track-art.js';

const wrapAngle=radians=>Math.atan2(Math.sin(radians),Math.cos(radians));
const bearing=(from,to)=>Math.atan2(to.x-from.x,to.z-from.z);
const straight={length:1000,halfWidth:12,sample:()=>({yaw:0})};
const backing={...neutralInput,reverse:true,brake:true};
function reverseCar(overrides={}){
  return {distance:25,lane:0,speed:0,heading:0,travelHeading:0,recoveryEnabled:true,...overrides};
}
function driveFor(car,input,seconds,course=straight,hz=20){
  const count=Math.ceil(seconds*hz);
  for(let i=1;i<=count;i++)driveKart(car,input,course,seconds/count,1000+i*seconds/count*1000);
}

test('brake stops first, then reverses at a capped speed only for opted-in drivers and races',()=>{
  for(const hz of [20,144]){
    const car=reverseCar({speed:18});
    driveFor(car,backing,.70,straight,hz);
    assert.equal(signedKartSpeed(car),0);
    assert.ok(Math.abs(car.distance-29.5)<1e-7);
    driveFor(car,backing,1.05,straight,hz);
    assert.equal(signedKartSpeed(car),-maxReverseSpeed);
    assert.ok(Math.abs(car.distance-25.5)<1e-7);
    assert.equal(progressSpeed(car,straight),-6);
    driveFor(car,{...neutralInput,gas:true},.5,straight,hz);
    assert.ok(car.speed>5&&car.reverseSpeed===0);
    for(const [enabled,input] of [[false,backing],[true,{...neutralInput,brake:true}]]){
      const legacy=reverseCar({recoveryEnabled:enabled});
      driveFor(legacy,input,1.6,straight,hz);
      assert.equal(legacy.distance,25);
    }
  }
});

test('reversing steers the nose in the opposite direction and releasing the pedal coasts to rest',()=>{
  const car=reverseCar({reverseSpeed:5});
  driveFor(car,{...backing,steer:1},.45);
  assert.ok(car.heading<-.25&&car.lane>.12&&car.distance<23);
  driveFor(car,neutralInput,1);
  assert.equal(signedKartSpeed(car),0);
});

test('a stopped kart can back away from either rail on every course',()=>{
  for(const id of ['practice',...TRACKS.map(track=>track.id)]){
    const course=createSpeedCourse(id);
    for(const side of [-1,1]){
      const heading=side*1.4,edge=kartLaneLimit(course,heading);
      const car=reverseCar({lane:side*edge,heading,travelHeading:0,wallContact:true});
      driveFor(car,backing,1.3,course);
      assert.ok(!car.wallContact&&Math.abs(car.lane)<edge-3,id);
      assert.ok(car.distance<25&&signedKartSpeed(car)<0);
    }
  }
});

test('a reversing bumper transfers signed momentum on contact',()=>{
  const front=reverseCar({distance:25,reverseSpeed:5}),rear=reverseCar({distance:21.05});
  const pair=[front,rear],starts=captureContactStarts(pair);
  driveFor(front,backing,.05);
  resolveKartContacts(pair,starts,straight,1050,.05);
  assert.ok(rear.reverseSpeed>2&&front.reverseSpeed<4);
});

test('the course features affect actual grip, grade, acceleration, and passing width',()=>{
  const [harbor,orchard,workshop,glacier,metro]=TRACKS.map((_,i)=>createSpeedCourse(i));
  function run(course,distance,speed,steer,seconds=.3){
    const car={distance,speed,lane:0,heading:0,travelHeading:0};
    for(let i=1;i<=Math.round(seconds*60);i++)driveKart(car,{...neutralInput,gas:true,steer},course,1/60,i*1000/60);
    return car;
  }
  const strip=harbor.zones[0],iceZone=glacier.zones[0];
  assert.ok(run(harbor,strip.from+5,normalRaceSpeed,0).speed>normalRaceSpeed+2);
  const uphill=Array.from({length:190},(_,i)=>i*orchard.length/190)
    .find(s=>orchard.sample(s).ty>.095);
  assert.ok(uphill!=null);
  assert.ok(run(orchard,uphill,33,0).speed<run({...orchard,hills:false},uphill,33,0).speed-.25);
  const ice=run(glacier,iceZone.from+6,40,.45),road=run({...glacier,zoneAt:()=>undefined},iceZone.from+6,40,.45);
  assert.ok(Math.abs(ice.heading-ice.travelHeading)>Math.abs(road.heading-road.travelHeading)+.01);
  assert.ok(metro.halfWidth-workshop.halfWidth>3.5);
});

// Use full key presses and releases. Read the approaching road about five
// times a second, and start braking while the corner is still ahead.
function lapWithArrowKeys(course,hz){
  const car={distance:0,lane:0,speed:0,heading:0,travelHeading:0};
  const cadence=[.23,.17,.21],dt=1/hz;
  let input,decisions=0,decisionAt=0,turnUntil=0,wallSeconds=0,peakSpeed=0,braked=false,drifted=false;
  for(let frame=0;frame<150*hz;frame++){
    const now=frame*dt;
    if(now+1e-8>=decisionAt){
      decisionAt+=cadence[decisions++%cadence.length];
      const here=course.sample(car.distance,car.lane);
      const near=course.sample(car.distance+8+car.speed*.50);
      const turn=wrapAngle(here.yaw-car.heading-bearing(here,near));
      let targetSpeed=normalRaceSpeed;
      for(let d=0;d<110+car.speed*.30;d+=8){
        const bend=Math.max(.001,Math.abs(curveAt(course,car.distance+d)));
        const cornerSpeed=Math.min(Math.sqrt(30/bend),.90*steeringRate(car.speed)/bend);
        const roomToBrake=Math.max(0,d-8-car.speed*.24);
        targetSpeed=Math.min(targetSpeed,Math.sqrt(cornerSpeed**2+2*brakeDeceleration*.8*roomToBrake));
      }
      const brake=car.speed>targetSpeed+1.5,steer=Math.abs(turn)<.025?0:Math.sign(turn);
      const drift=car.speed>13&&Math.abs(turn)>.20&&Math.abs(curveAt(course,car.distance+car.speed*.4))>.018;
      turnUntil=now+Math.abs(turn)/Math.max(.7,steeringRate(car.speed,drift));
      input={gas:car.speed<=targetSpeed+.5,brake,steer,drift};
      braked||=brake;
    }
    if(now>=turnUntil)input.steer=0;
    driveKart(car,input,course,dt,(now+dt)*1000);
    peakSpeed=Math.max(peakSpeed,car.speed);
    drifted||=car.drifting;
    if(car.wallContact)wallSeconds+=dt;
    if(car.distance>=course.length)return {elapsed:now+dt,wallSeconds,peakSpeed,braked,drifted};
  }
  assert.fail(course.track.name+' failed to complete a lap with ordinary forward controls');
}

for(const [index,track] of TRACKS.entries()){
  test(track.name+' can be driven for a full lap with discrete steering, braking and drift',()=>{
    const course=createSpeedCourse(index);
    const laps=[20,60,144].map(hz=>lapWithArrowKeys(course,hz));
    for(const lap of laps){
      assert.ok(lap.braked&&lap.drifted,'the trial must actually exercise braking and drifting');
      assert.ok(lap.peakSpeed>=normalRaceSpeed-.1&&lap.elapsed<60,'the track should have a usable flat-out straight and a faster lap');
      assert.ok(lap.wallSeconds<1,'the route should be drivable without leaning on a wall');
      assert.ok(Math.abs(laps[0].elapsed-lap.elapsed)<3,'changing step size substantially changed the lap');
    }
  });
}
