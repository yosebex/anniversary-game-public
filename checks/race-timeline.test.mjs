import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceRace,advanceRoomRace,applyRaceInput,createRaceMatch,viewRace,raceInputWindowMs} from '../server/race-match.mjs';
import {createSpeedCourse} from '../dist/race-track-art.js';

const roster=Array.from({length:12},(_,i)=>{
  const team=i%2?'red':'blue',seat=team+'-'+Math.floor(i/2);
  return {id:seat,seat,team,bot:i!==0,name:seat};
});
const command=(seq,at,steer,extra={})=>({seq,actionAt:at,gas:true,brake:false,drift:false,use:false,steer,...extra});
const packet=(m,edges)=>({...edges.at(-1),inputs:edges,round:m.round});

test('late, overlapping control packets settle to the exact same 12-car race on both sides of a contact',()=>{
  // Two close cars make the predicted contact and the authoritative contact
  // compete for the same space. Include other active racers and a boost item.
  const base=createRaceMatch(roster,0);advanceRace(base,3000);
  const [rear,front]=base.cars;
  for(const [i,c] of base.cars.entries())c.distance=70+i*14;
  Object.assign(rear,{distance:70,lane:0,speed:29,item:'boost'});
  Object.assign(front,{distance:74.2,lane:0,speed:13});
  const edges=[command(1,3040,0),command(2,3210,1),command(3,3380,0),
    command(4,3470,-1),command(5,3560,0),command(6,3820,1,{use:true}),command(7,3870,0)];
  function run(delays){
    let match=structuredClone(base);
    const deliveries=edges.map((e,i)=>({i,at:e.actionAt+delays[i]})).sort((a,b)=>a.at-b.at);
    const snapshots=[];
    for(let t=3000;t<=4500;t+=10){
      advanceRoomRace(match,t);
      while(deliveries.length&&deliveries[0].at<=t){
        const {i}=deliveries.shift();
        assert.ok(applyRaceInput(match,roster[0],packet(match,edges.slice(0,i+1)),t));
      }
      if(t===3640||t===3990){
        const saved=JSON.stringify(match);
        const visible=viewRace(match,t);
        snapshots.push(visible);
        assert.equal(JSON.stringify(match),saved,'a preview cannot consume an item or contacts');
        match=JSON.parse(saved);
      }
    }
    return {match,snapshots};
  }
  const instant=run([0,0,0,0,0,0,0]);
  const reordered=run([60,465,20,130,20,110,20]);
  for(const [i,visible] of reordered.snapshots.entries()){
    assert.deepEqual(visible.cars,instant.snapshots[i].cars,'all inputs had arrived by this snapshot');
    assert.equal(visible.time-visible.settledAt,raceInputWindowMs);
  }
  assert.deepEqual(reordered.match,instant.match);
  assert.ok(reordered.match.cars[0].impactAt>=3000&&reordered.match.cars[1].impactAt>=3000);
  assert.equal(reordered.match.cars[0].boostKind,'item');
});

test('a burst entirely behind the settled world cannot replay an abandoned steering direction',()=>{
  const m=createRaceMatch([roster[0]],0);
  advanceRoomRace(m,3900);
  const controls=[command(1,3100,1),command(2,3170,-1),command(3,3220,0)];
  assert.ok(applyRaceInput(m,roster[0],packet(m,controls),3900));
  const allNeutral=structuredClone(m);
  for(const p of allNeutral.cars[0].pendingInputs)p.steer=0;
  for(let t=3900;t<=4250;t+=10){
    advanceRoomRace(m,t);advanceRoomRace(allNeutral,t);
    const car=viewRace(m,t).cars[0],neutral=viewRace(allNeutral,t).cars[0];
    assert.equal(car.drive.steer,0);
    for(const key of ['distance','lane','heading','steering'])assert.equal(car[key],neutral[key],key);
  }
});

test('a half-second transit preserves both ends of a sub-tick turn inside the advertised window',()=>{
  const base=createRaceMatch([roster[0]],0);advanceRace(base,3000);
  Object.assign(base.cars[0],{distance:110,lane:0,speed:26});
  const edges=[command(1,3107,1),command(2,3276,0)];
  const timely=structuredClone(base),late=structuredClone(base);
  for(let t=3000;t<=4300;t++){
    advanceRoomRace(timely,t);advanceRoomRace(late,t);
    const i=edges.findIndex(edge=>edge.actionAt===t);
    if(i!==-1)applyRaceInput(timely,roster[0],packet(timely,edges.slice(0,i+1)),t);
    if(t===edges[0].actionAt+raceInputWindowMs)applyRaceInput(late,roster[0],packet(late,edges),t);
  }
  assert.deepEqual(late,timely);
  assert.ok(late.cars[0].lane>1.0);
});

test('a projected final crossing is scored once when it settles and never rewinds the public clock',()=>{
  const m=createRaceMatch([roster[0]],0);advanceRoomRace(m,3050+raceInputWindowMs);
  m.round=4;const line=createSpeedCourse(4).length*3;
  Object.assign(m.cars[0],{distance:line-.25,lane:0,speed:26,travelHeading:0,heading:0});
  let visible=viewRace(m,3050+raceInputWindowMs);
  assert.equal(visible.cars[0].crossedLine,true);assert.equal(visible.cars[0].finished,null);
  assert.ok(visible.cars[0].distance>line&&visible.cars[0].speed>0);
  assert.deepEqual(visible.points,{blue:0,red:0});
  assert.equal(visible.rounds.length,0);assert.equal(m.cars[0].finished,null);
  let last=visible.time;
  for(let t=3060+raceInputWindowMs;t<=7300;t+=10){
    advanceRoomRace(m,t);visible=viewRace(m,t);
    assert.ok(visible.time>=last);last=visible.time;
    if(t>=3100+raceInputWindowMs)assert.equal(visible.status,'finished','publish as soon as the final crossing settles');
  }
  assert.equal(visible.status,'finished');assert.ok(visible.cars[0].finished>3050);
  assert.equal(visible.cars[0].crossedLine,undefined);
  assert.ok(visible.cars[0].distance>=line);
  assert.equal(visible.cars[0].score,30);assert.equal(visible.points.blue,30);assert.equal(visible.rounds.length,1);
});

test('intermission gives the next round its full countdown and a fresh boost window',()=>{
  const m=createRaceMatch([roster[0]],0);delete m.singleCourse;
  advanceRoomRace(m,3050+raceInputWindowMs);
  Object.assign(m.cars[0],{distance:createSpeedCourse(0).length*3-.25,lane:0,speed:26});
  advanceRoomRace(m,6600+raceInputWindowMs);
  assert.equal(m.status,'intermission');
  const next=m.phaseEndsAt;
  advanceRoomRace(m,next-1);assert.equal(viewRace(m,next-1).round,0);
  advanceRoomRace(m,next);
  const grid=viewRace(m,next);
  assert.equal(grid.round,1);assert.equal(grid.status,'countdown');assert.equal(grid.phaseEndsAt-next,3000);
  assert.equal(grid.cars[0].crossedLine,undefined);
  advanceRoomRace(m,next+3000);
  assert.equal(viewRace(m,next+3000).status,'running');
  assert.equal(m.rounds.length,1);
});

test('the leader coasts while others race, but the result immediately closes a fractional deadline',()=>{
  const match=createRaceMatch(roster.slice(0,3).map(p=>({...p,bot:false})),0);
  advanceRace(match,3000);
  const line=createSpeedCourse(0).length*3,[first,second,late]=match.cars;
  Object.assign(first,{distance:line-.4,lane:-2,speed:30});
  Object.assign(second,{distance:line-40,lane:2,speed:0});
  Object.assign(late,{distance:line-40,lane:7,speed:0});
  advanceRace(match,3050);
  assert.equal(match.phaseEndsAt,first.finished+10000);
  const deadline=match.phaseEndsAt;
  advanceRace(match,3550);
  assert.equal(match.status,'running');
  assert.ok(first.distance>line&&first.speed>0&&first.speed<30);
  advanceRace(match,13000);
  Object.assign(second,{distance:line-.1,speed:20});
  Object.assign(late,{distance:line-.6,speed:20});
  advanceRace(match,13050);
  assert.equal(match.status,'finished');
  assert.equal(match.phaseAt,deadline);
  assert.ok(second.finished>=13000&&second.finished<=deadline);
  assert.equal(late.finished,null);assert.equal(late.retired,true);assert.equal(late.speed,0);
  assert.ok(late.distance<line);
  advanceRace(match,16400);
  assert.equal(match.rounds.length,1);
  assert.deepEqual(match.rounds[0].rows.map(row=>row.points),[30,15,0]);
});

test('steering into clear track is identical alone and amid 11 cars outside contact range',()=>{
  const grid=createRaceMatch(roster,0);advanceRace(grid,3000);
  // Reserve the slots so this test isolates steering from item use and impacts.
  for(const [i,car] of grid.cars.entries())Object.assign(car,{distance:100+i*35,lane:0,speed:27,item:'shield'});
  const alone=structuredClone(grid);alone.cars.length=1;
  const edges=[command(1,3100,0),command(2,3260,1),command(3,3390,0),command(4,3460,-1),command(5,3520,0)];
  const delivery=[3170,3480,3420,3520,3550];
  for(let t=3000;t<=4800;t+=10){
    for(const match of [grid,alone]){
      advanceRoomRace(match,t);
      for(const [i,at] of delivery.entries())if(at===t)applyRaceInput(match,roster[0],packet(match,edges.slice(0,i+1)),t);
    }
    const frame=viewRace(grid,t),solo=viewRace(alone,t).cars[0];
    assert.ok(frame.cars.slice(1).every(c=>c.distance-frame.cars[0].distance>10));
    const c=frame.cars[0];
    for(const key of ['distance','lane','heading','travelHeading','steering','speed','impactAt'])assert.equal(c[key],solo[key],key);
    assert.equal(c.impactAt,0);
  }
});

test('buffered rooms accept single-state legacy clients and resume a slept room with a bounded projection',()=>{
  const m=createRaceMatch([roster[0]],0);advanceRoomRace(m,3300);
  assert.ok(applyRaceInput(m,roster[0],{...command(1,3290,-1),round:0},3300));
  const driving=viewRace(m,3300).cars[0];
  assert.equal(driving.appliedSeq,1);assert.equal(driving.drive.steer,-1);assert.equal(driving.driveUntil,4890);
  for(let t=3350;t<=3650;t+=50)advanceRoomRace(m,t);
  const settled=m.time,gap=55000;
  advanceRoomRace(m,3650+gap);
  const returned=viewRace(m,3650+gap);
  assert.ok(m.time>settled+gap-100);
  assert.ok(returned.time-returned.settledAt<=raceInputWindowMs);
  assert.equal(returned.cars[0].drive.steer,0);
});
