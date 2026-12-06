import assert from 'node:assert/strict';
import test from 'node:test';
import {captureContactStarts,resolveKartContacts} from '../dist/kart-contacts.mjs';
import {driveKart,neutralInput} from '../dist/kart-rules.mjs';
import {createSpeedCourse} from '../dist/race-track-art.js';

const kart=(distance,lane=0,overrides={})=>({
  distance,lane,heading:0,travelHeading:0,speed:0,finished:null,impactAt:0,...overrides
});
const course=createSpeedCourse(0);
const solve=(cars,track=course,positionsOnly=false)=>
  resolveKartContacts(cars,captureContactStarts(cars),track,5000,.05,positionsOnly);

// Measure bumper-to-bumper distance from track world coordinates independently
// of the collision solver. These parked pairs face along their own lanes.
function bumperGap(track,rear,front){
  function bumper(car,offset){
    const p=track.sample(car.distance,car.lane);
    return [p.x+offset*Math.sin(p.yaw-car.heading),p.z+offset*Math.cos(p.yaw-car.heading)];
  }
  const a=bumper(rear,.975),b=bumper(front,-.975);
  return Math.hypot(a[0]-b[0],a[1]-b[1])-1.9;
}
test('on each of the five bends the inside bumpers meet while the outside pair still has daylight',()=>{
  // Steep curves of both signs expose the difference between world and lap metres.
  const stations=[1837,868,2098,2180,640],inside=[-1,-1,-1,1,-1];
  for(const [i,s] of stations.entries()){
    const track=createSpeedCourse(i),lane=inside[i]*(track.halfWidth-1.24);
    const inner=[kart(s,lane),kart(s+3.85,lane)];
    assert.ok(bumperGap(track,...inner)<-.7);
    assert.equal(solve(inner,track),true);
    assert.ok(Math.abs(bumperGap(track,...inner))<.002,track.track.name);
    const outer=[kart(s,-lane),kart(s+3.55,-lane)];
    const initial=structuredClone(outer);
    assert.ok(bumperGap(track,...outer)>.35);
    assert.equal(solve(outer,track),false);
    assert.deepEqual(outer,initial);
  }
});
test('equal-mass bumper contact exchanges forward momentum and both cars keep moving',()=>{
  const pair=[kart(70,0,{speed:29}),kart(73.55,0,{speed:5})];
  solve(pair);
  assert.ok(pair[0].speed<18&&pair[1].speed>17);
  assert.ok(Math.abs(pair[0].speed+pair[1].speed-34)<.001);
  assert.ok(Math.abs(pair[0].impactYawRate)<.005&&Math.abs(pair[1].impactYawRate)<.005);
  assert.deepEqual(pair.map(p=>p.impactAt),[5000,5000]);
  const gas={...neutralInput,gas:true};
  for(let i=0;i<20;i++){
    const starts=captureContactStarts(pair),now=5050+i*50;
    for(const p of pair)driveKart(p,gas,course,.05,now);
    resolveKartContacts(pair,starts,course,now,.05);
    assert.ok(bumperGap(course,...pair)>-.01);
  }
  assert.ok(pair[0].distance>90&&pair[1].distance>94);
});
test('a car thrown into the air does not push or get pushed by ground traffic',()=>{
  for(const order of [0,1]){
    const pair=[kart(70,0,{speed:36}),kart(71.8)];
    pair[order].airborneUntil=5200;
    const before=structuredClone(pair);
    assert.equal(solve(pair),false);
    assert.equal(solve(pair,course,true),false);
    assert.equal(resolveKartContacts(pair,captureContactStarts(pair),course,5200,.05),false);
    assert.deepEqual(pair,before);
    assert.equal(resolveKartContacts(pair,captureContactStarts(pair),course,5250,.05),true);
  }
});
test('door contact preserves forward speed, and a lateral hit on the tail turns the nose away from the shove',()=>{
  for(const offset of [-1.4,0,1.4]){
    const target=kart(70,0,{speed:21});
    const other=kart(70+offset,1.8,{speed:Math.hypot(21,7),travelHeading:-Math.atan2(7,21)});
    solve([target,other]);
    assert.ok(Math.abs(target.speed*Math.cos(target.travelHeading)-21)<.001);
    assert.ok(target.speed*Math.sin(target.travelHeading)<-3);
    assert.equal(target.heading,0,'the visible body should rotate over time');
    if(offset===0){assert.ok(Math.abs(target.impactYawRate)<.001);continue;}
    const sign=-Math.sign(offset);
    assert.ok(sign*target.impactYawRate>.5&&sign*target.impactYawRate<=.9);
    driveKart(target,neutralInput,course,.05,5050);
    assert.ok(sign*target.heading>.012);
    for(let t=5100;t<=5600;t+=50)driveKart(target,neutralInput,course,.05,t);
    assert.ok(Math.abs(target.impactYawRate)<.01&&sign*target.heading<.12);
  }
});
test('correcting a rendered overlap does not apply the same impulse or impact sound twice',()=>{
  const pair=[kart(70,0,{speed:29}),kart(73.55,0,{speed:5})];
  const moving=pair.map(p=>({...p}));
  assert.equal(solve(pair,course,true),true);
  for(const [i,car] of pair.entries()){
    assert.equal(car.speed,moving[i].speed);
    assert.equal(car.heading,moving[i].heading);
    assert.equal(car.impactAt,0);
    assert.equal(car.impactYawRate,undefined);
  }
  assert.ok(bumperGap(course,...pair)>-.001);
});

test('boosted karts crossing in one physics tick collide even when their final bodies are clear',()=>{
  const road={length:5000,halfWidth:18,sample:(s,lane)=>({yaw:0,x:-lane,z:s,rightX:-1,rightZ:0})};
  function cross(from,headings,steps,turns){
    const cars=from.map(([distance,lane],i)=>kart(distance,lane,{
      heading:headings[i],travelHeading:Math.atan2(steps[i][1],steps[i][0]),speed:Math.hypot(...steps[i])/.05
    }));
    const starts=captureContactStarts(cars);
    for(const [i,car] of cars.entries()){
      car.distance+=steps[i][0];car.lane+=steps[i][1];car.heading+=turns[i];
    }
    return {hit:resolveKartContacts(cars,starts,road,5000,.05),cars};
  }
  // The two front bumpers swap sides by more than a body length.
  const edge=cross([[100,-2.45],[100,2.45]],[1.35,-1.35],[[1,4.85],[1,-4.85]],[0,0]);
  assert.ok(edge.hit);assert.ok(edge.cars[0].lane<edge.cars[1].lane);
  assert.ok(edge.cars.every(c=>c.impactAt===5000));
  // A glancing pass overlaps by 13 cm halfway through the tick and ends clear.
  const angled=(offset)=>cross([[100,0],[104.21+offset,3.89]],[.478,-.631],[[3.29,1.77],[2.28,-3.47]],[.067,.071]);
  assert.ok(angled(0).hit);
  const clear=angled(.4);
  assert.equal(clear.hit,false);assert.ok(clear.cars.every(c=>c.impactAt===0));
});
