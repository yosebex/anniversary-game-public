import assert from 'node:assert/strict';
import test from 'node:test';
import {createSpeedCourse,TRACKS} from '../dist/race-track-art.js';
import {advanceRace,advanceRoomRace,createRaceMatch,syncRaceRoster,viewRace} from '../server/race-match.mjs';
import {collectItem,itemBoxRows} from '../dist/race-items.mjs';
import {RaceMotion} from '../dist/race-motion.mjs';

function drivers(viewers){
  return ['host','nari',...Array.from({length:viewers},(_,i)=>'v'+i)].map((id,i)=>({
    id,name:id,team:i<2?'blue':'red',seat:i<2?'blue-'+i:'red-'+(i-2),bot:false
  }));
}

test('identical classified three-lap times earn identical credit across every track and viewer count',()=>{
  for(const track of TRACKS){
    const finish=createSpeedCourse(track.id).length*3;
    let reference;
    for(let viewers=1;viewers<=10;viewers++){
      const match=createRaceMatch(drivers(viewers),1000,'alliance',track.id);
      advanceRace(match,4000);
      const {phaseAt:go}=match;
      const tested=match.cars[2],others=match.cars.filter(car=>car!==tested);
      const elapsed=145000;
      match.time=go+elapsed;
      for(const [index,car] of others.entries()){
        car.finished=go+elapsed-5000-100*index;
        car.distance=finish;
      }
      match.firstFinishAt=Math.min(...others.map(car=>car.finished));
      Object.assign(tested,{distance:finish,lane:0,speed:20});
      advanceRace(match,match.time+50);
      assert.equal(match.status,'finished');
      const row=match.rounds[0].rows.find(r=>r.id===tested.id);
      assert.equal(row.finished,true);
      assert.ok(row.points>0);
      assert.equal(row.elapsedMs,elapsed);
      assert.ok(row.contributionRating>0&&row.contributionRating<100);
      reference??=row.contributionRating;
      assert.equal(row.contributionRating,reference);
    }
  }
});

test('a leader starts a ten-second deadline; idle and save/restore preserve the actual racing time used for partial credit',()=>{
  let match=createRaceMatch(drivers(1),1000,'alliance');
  advanceRace(match,4000);
  const {phaseAt:go}=match,finish=createSpeedCourse(0).length*3;
  match.time=go+120000;
  Object.assign(match.cars[0],{distance:finish,speed:20});
  match.cars[2].distance=finish*.625;
  advanceRace(match,match.time+100);
  assert.equal(match.firstFinishAt,go+120000);
  assert.equal(match.phaseEndsAt,match.firstFinishAt+10000);
  match=JSON.parse(JSON.stringify(match));
  const deadline=match.phaseEndsAt;
  assert.equal(deadline-match.firstFinishAt,10000);
  const sleeping=structuredClone(match);
  advanceRace(sleeping,sleeping.time+60000);
  assert.equal(sleeping.status,'finished');
  assert.equal(sleeping.phaseAt,deadline);
  advanceRace(match,deadline-50);
  assert.equal(match.status,'running');
  advanceRoomRace(match,deadline);
  assert.equal(match.status,'finished');
  const row=match.rounds[0].rows.find(r=>r.id==='v0');
  assert.equal(row.finished,false);
  assert.equal(row.points,0);
  assert.equal(row.progress,.625);
  assert.equal(row.elapsedMs,130000);
  assert.equal(row.contributionRating,Math.round(100*(.625*match.recordTargetMs/130000)**2));
  advanceRace(match,deadline+60000);
  const board=viewRace(match,deadline+60000);
  assert.equal(board.status,'finished');
  assert.equal(board.resultsReturnAt,undefined);
  assert.equal(board.rounds.length,1);
});

test('a leader crossing just before the original course limit still leaves the entire ten seconds',()=>{
  const match=createRaceMatch(drivers(1),1000,'alliance');
  advanceRace(match,4000);
  const fallback=match.phaseEndsAt,finish=createSpeedCourse(0).length*3;
  match.time=fallback-50;
  Object.assign(match.cars[0],{distance:finish-.25,speed:26});
  advanceRace(match,fallback);
  assert.ok(match.firstFinishAt>fallback-50&&match.firstFinishAt<fallback);
  const deadline=match.firstFinishAt+10000;
  assert.equal(match.phaseEndsAt,deadline);
  advanceRace(match,fallback+9950);
  assert.equal(match.status,'running');
  advanceRace(match,fallback+10000);
  assert.equal(match.status,'finished');
  assert.equal(match.phaseAt,deadline);
});

test('a saved race that already ran past its old ranking deadline settles from its last measured positions',()=>{
  const match=createRaceMatch(drivers(1),1000,'alliance');
  advanceRace(match,4000);
  const finish=createSpeedCourse(0).length*3,go=match.phaseAt;
  match.time=go+140000;
  match.firstFinishAt=go+125000;
  Object.assign(match.cars[0],{finished:match.firstFinishAt,distance:finish});
  Object.assign(match.cars[2],{distance:finish*.7,speed:40});
  // Older rooms kept their original full-course deadline after the first finisher.
  assert.ok(match.phaseEndsAt>match.time);
  const recovered=JSON.parse(JSON.stringify(match));
  advanceRace(recovered,match.time+50);
  assert.equal(recovered.status,'finished');
  assert.equal(recovered.phaseAt,match.time);
  const row=recovered.rounds[0].rows.find(r=>r.id==='v0');
  assert.equal(row.points,0);
  assert.equal(row.elapsedMs,140000);
  assert.ok(Math.abs(row.progress-.7)<1e-10);
});

test('the exact deadline accepts a crossing and one millisecond earlier freezes the unfinished distance',()=>{
  const base=createRaceMatch(drivers(1),1000,'alliance');
  advanceRace(base,4000);
  const finish=createSpeedCourse(0).length*3,go=base.phaseAt;
  base.time=go+130000;
  base.cars[0].distance=100;
  base.cars[1].distance=250;
  const startDistance=finish-.6;
  Object.assign(base.cars[2],{distance:startDistance,speed:20});
  // Measure the actual interpolated crossing in this physics tick.
  const probe=structuredClone(base);
  advanceRace(probe,base.time+50);
  const crossing=probe.cars[2].finished;
  assert.ok(crossing>base.time+1&&crossing<base.time+50);
  for(const offset of [0,-1]){
    const match=structuredClone(base),deadline=crossing+offset;
    const leader=match.cars[0];
    Object.assign(leader,{distance:finish,finished:deadline-10000});
    match.firstFinishAt=leader.finished;
    match.phaseEndsAt=deadline;
    advanceRace(match,base.time+50);
    assert.equal(match.status,'finished');
    assert.equal(match.phaseAt,deadline);
    const row=match.rounds[0].rows.find(r=>r.id==='v0');
    assert.equal(row.finished,offset===0);
    assert.equal(row.points,offset===0?15:0);
    assert.equal(row.elapsedMs,Math.round(deadline-go));
    if(offset<0){
      assert.ok(match.cars[2].distance>startDistance&&match.cars[2].distance<finish);
      assert.ok(Math.abs(row.progress-match.cars[2].distance/finish)<1e-10);
    }
  }
});

test('timeout credits partial distance with zero for idle or withdrawn racers',()=>{
  const roster=drivers(3),match=createRaceMatch(roster,1000,'alliance');
  advanceRace(match,4000);
  const finish=createSpeedCourse(0).length*3;
  match.cars[2].distance=finish*.5;
  match.cars[4].distance=finish*.9;
  syncRaceRoster(match,roster.map(p=>({...p,inLobby:p.id==='v2'})));
  match.time=match.phaseEndsAt-50;
  advanceRace(match,match.phaseEndsAt+50);
  const rows=match.rounds[0].rows;
  const elapsed=match.phaseAt-match.cars[2].goAt;
  assert.ok(rows.every(r=>!r.finished&&r.points===0));
  const partial=rows.find(r=>r.id==='v0');
  assert.equal(partial.elapsedMs,elapsed);
  assert.equal(partial.progress,.5);
  assert.equal(partial.contributionRating,Math.round(100*(.5*match.recordTargetMs/elapsed)**2));
  assert.equal(rows.find(r=>r.id==='v1').contributionRating,0);
  assert.equal(rows.find(r=>r.id==='v2').contributionRating,0);
});

test('offensive supply per field stays close to the three-car rate, retaining old rolls in small and saved races',()=>{
  const course=createSpeedCourse(0),row=itemBoxRows(course)[0],lane=row.lanes[2];
  const start={distance:row.distance-.25,lane};
  function draw(seed,fieldSize){
    const car={individualItems:true,itemFieldSize:fieldSize,grid:0,distance:row.distance+.25,lane,lastBoxPass:-1};
    collectItem(car,start,course,seed,5000);
    return car.item;
  }
  const sizes=[3,4,5,6,7,8,9,10,11,12],offensive=item=>item==='missile'||item==='cannon';
  const counts=new Map(sizes.map(size=>[size,0]));
  for(let seed=0;seed<5000;seed++){
    const old=draw(seed,undefined);
    assert.equal(draw(seed,3),old);
    for(const size of sizes){
      const item=draw(seed,size);
      if(!offensive(old))assert.equal(item,old);
      if(offensive(item))counts.set(size,counts.get(size)+1);
    }
  }
  const baseline=counts.get(3)*3;
  for(const size of sizes)assert.ok(Math.abs(counts.get(size)*size/baseline-1)<.09,'field of '+size);
});

test('a twelve-car client predicts the same replaced attack pickup as the authoritative server after loading a snapshot',()=>{
  const match=createRaceMatch(drivers(10),1000,'alliance'),course=createSpeedCourse(0);
  advanceRace(match,4000);
  const row=itemBoxRows(course)[0],car=match.cars[2];
  Object.assign(car,{distance:row.distance-.25,lane:row.lanes[2],grid:0,speed:40});
  for(let seed=0;seed<1000;seed++){
    const old={...car,itemFieldSize:undefined,distance:row.distance+.25},next={...old,itemFieldSize:12};
    collectItem(old,car,course,seed,4050);collectItem(next,car,course,seed,4050);
    if(old.item===next.item)continue;
    match.itemSeed=seed;
    const view=JSON.parse(JSON.stringify(viewRace(match,4000)));
    const motion=new RaceMotion(course);
    motion.receive(view,car.id,4000);
    const predicted=motion.predictedField(4050).find(c=>c.id===car.id);
    advanceRace(match,4050);
    assert.ok(['missile','cannon'].includes(old.item));
    assert.ok(['boost','magnet','shield'].includes(car.item));
    assert.equal(predicted.item,car.item);
    assert.deepEqual(predicted.boxPickup,car.boxPickup);
    return;
  }
  assert.fail('expected at least one substituted offensive draw');
});
