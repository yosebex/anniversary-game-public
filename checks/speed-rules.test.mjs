import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceRace,applyRaceInput,createRaceMatch} from '../server/race-match.mjs';
import {brakeDeceleration,driveKart,kartLaneLimit,lateralSpeed,neutralInput,normalRaceSpeed} from '../dist/kart-rules.mjs';
import {TRACKS,createCourse,createSpeedCourse} from '../dist/race-track-art.js';

const members=Array.from({length:12},(_,i)=>{
  const team=i%2?'red':'blue',seat=team+'-'+(i>>1);
  return {id:seat,name:seat,team,seat,bot:false};
});
const input={...neutralInput,gas:true,use:false};
const straight={length:2000,halfWidth:8,sample:()=>({yaw:0})};
function room(now=3000){
  const m=createRaceMatch(members,0);
  if(now)advanceRace(m,now);
  return m;
}
function send(m,car,now,changes){
  return applyRaceInput(m,car,{...input,round:m.round,seq:car.seq+1,...changes},now);
}
function isolate(m){
  for(const [i,car] of m.cars.entries())Object.assign(car,{distance:i*40+100,lane:0,speed:20,heading:0});
}
function driveFor(car,course,controls,fromMs,toMs,tickMs=50){
  const keys={...input,...controls};
  for(let from=fromMs;from<toMs;from+=tickMs){
    const to=Math.min(from+tickMs,toMs);
    driveKart(car,keys,course,(to-from)/1000,5000+to);
  }
}
test('GO responds once to a timed Shift edge, including bounded transit compensation',()=>{
  const m=room(0),[early,timed,late,compensated]=m.cars;
  send(m,early,2400,{drift:true});send(m,timed,2840,{drift:true});
  advanceRace(m,3050);send(m,early,3050,{drift:true});
  send(m,late,3460,{drift:true});
  send(m,compensated,3500,{drift:true,actionAt:3320});
  assert.equal(early.launched,false);assert.equal(timed.boostKind,'start');
  assert.equal(late.launched,false);assert.equal(compensated.launched,true);
  const until=timed.boosted;
  send(m,timed,3250,{drift:false});send(m,timed,3300,{drift:true});
  assert.equal(timed.boosted,until);
  const stale=m.cars[4];
  send(m,stale,4100,{drift:true,actionAt:3030});
  assert.equal(stale.launched,false);
});
test('drift exit requires a fresh throttle tap; turns and quick releases share one edge path',()=>{
  const m=room(),[car]=m.cars;
  isolate(m);car.lane=-4;
  advanceRace(m,3700);
  send(m,car,3700,{steer:.8,drift:true});
  advanceRace(m,4550);
  assert.ok(car.drifting&&car.driftCharge>=.32);
  assert.equal('gauge' in car,false);assert.equal('teamGauge' in m,false);
  send(m,car,4551,{drift:false});
  assert.equal(car.boosted,0);
  assert.equal(car.miniUntil,5351);
  send(m,car,4552,{gas:false});send(m,car,4553,{gas:true});
  assert.equal(car.boostKind,'mini');assert.equal(car.miniUntil,0);
  const expired=m.cars[2];
  Object.assign(expired,{miniUntil:5000,gasDown:false});
  send(m,expired,5100,{});
  assert.equal(expired.boosted,0);
});
test('item boost consumes one pickup and held or repeated packets cannot consume another',()=>{
  const m=room();isolate(m);
  const car=m.cars[0];car.item='boost';car.boosted=0;
  const press={...input,round:0,seq:car.seq+1,use:true};
  applyRaceInput(m,car,press,3200);assert.equal(car.boostKind,'item');
  assert.equal(car.item,null);const until=car.boosted;assert.ok(until>3200);
  car.item='shield';applyRaceInput(m,car,press,3220);send(m,car,3240,{use:true});
  assert.equal(car.item,'shield');assert.equal(car.shieldUntil,0);
  send(m,car,3300,{use:false});send(m,car,3340,{use:true});
  assert.equal(car.item,null);assert.ok(car.shieldUntil>3340);assert.equal(car.boosted,until);
});
test('front/back, side-by-side and lap-seam contact separate twelve real seats without gridlock',()=>{
  const m=room();isolate(m);
  const course=createSpeedCourse(0),[rear,front,left,right,follower,leader]=m.cars;
  Object.assign(rear,{distance:110,lane:0,speed:29});Object.assign(front,{distance:114,lane:0,speed:12});
  Object.assign(left,{distance:280,lane:0,heading:.2,travelHeading:.2,speed:24});
  Object.assign(right,{distance:280,lane:1.1,heading:-.2,travelHeading:-.2,speed:24});
  Object.assign(follower,{distance:course.length-1.9,lane:2,speed:30});
  Object.assign(leader,{distance:1.9,lane:2,speed:16,bot:true});
  advanceRace(m,3050);
  assert.ok(front.speed>12&&rear.speed<28);assert.ok(front.distance-rear.distance>=3.84);
  assert.ok(right.lane-left.lane>=1.89);
  assert.ok(lateralSpeed(right)-lateralSpeed(left)>-.10,'side contact must remove their closing velocity immediately');
  assert.equal(left.impactAt,3050);assert.equal(rear.impactAt,3050);
  assert.ok(leader.distance+course.length-follower.distance>=3.84);
  assert.ok(follower.speed<29);
  // Keep two drivers accelerating after impact, including a human/AI pair.
  rear.bot=true;
  for(let t=3100;t<=7100;t+=100){
    send(m,front,t,{});send(m,follower,t,{});advanceRace(m,t);
  }
  assert.ok(rear.distance>180&&front.distance>181);
  assert.ok(leader.distance>80&&follower.distance>course.length+80);
});
test('left and right steering turn the nose, and a drifting kart carries its old velocity into the turn',()=>{
  const base={...room().cars[0],distance:0,lane:0,speed:29};
  const road={...straight,halfWidth:80};
  for(const side of [-1,1]){
    const grip={...base},drift={...base};
    for(let now=50;now<=450;now+=50){
      driveKart(grip,{...input,steer:side},road,.05,now);
      driveKart(drift,{...input,steer:side,drift:true},road,.05,now);
    }
    assert.ok(grip.heading*side>.25&&grip.travelHeading*side>.15&&grip.lane*side>.5);
    assert.ok((drift.heading-grip.heading)*side>.1);
    const slip=Math.abs(drift.heading-drift.travelHeading);
    assert.ok(slip>Math.abs(grip.heading-grip.travelHeading)+.12);
    const turn=grip.heading*side;
    for(let now=500;now<=800;now+=50){
      driveKart(grip,input,road,.05,now);
      driveKart(drift,input,road,.05,now);
    }
    assert.ok(grip.heading*side>=turn-.025&&Math.abs(grip.steering)<.04);
    assert.ok(Math.abs(drift.heading-drift.travelHeading)<slip*.25);
  }
});
test('a held accelerator misses the first right-hander; timed arrow keys can run through it at speed',()=>{
  const course=createSpeedCourse(0),base={...room().cars[0],lane:0,distance:0,speed:0};
  const neutral={...base},steered={...base};
  const startYaw=course.sample(0).yaw;
  // A simple keyboard replay from turn-in through the exit. No analogue
  // control, countersteering, frame-by-frame aim or knowledge of the road.
  const rightKey=[[5500,5700],[6700,7100],[8000,8600],[9000,10000],[10500,10900]];
  function steerAt(now){
    const steer=rightKey.some(([down,up])=>now>down&&now<=up)?1:0;
    const brake=now>6400&&now<=6950,gas=now<=6400||now>=8250;
    driveKart(steered,{...input,steer,brake,gas},course,.05,now);
    assert.equal(steered.wallContact,false);
  }
  let touched=false;
  for(let now=50;now<=10500;now+=50){
    driveKart(neutral,input,course,.05,now);
    if(!touched){
      const worldYaw=course.sample(neutral.distance).yaw-neutral.heading;
      assert.ok(Math.abs(worldYaw-startYaw)<.022,'without steering the nose must keep its direction before contact');
    }
    touched||=neutral.wallContact;
    steerAt(now);
  }
  assert.ok(touched&&neutral.speed<2&&steered.speed>52);
  assert.ok(steered.distance-neutral.distance>55);
  assert.ok(startYaw-course.sample(steered.distance).yaw>1.45,'the driver must reach the apex');
  for(let now=10550;now<=12100;now+=50)steerAt(now);
  assert.ok(steered.distance>565&&steered.speed===normalRaceSpeed,'the key presses and braking zone should clear the entire first corner');
});
test('a bend cannot turn an unsteered kart, including across a lap seam and against the outside rail',()=>{
  for(let map=0;map<TRACKS.length;map++){
    const course=createSpeedCourse(map);
    for(const start of [244,course.length-.5]){
      const car={speed:29,distance:start,lane:2,heading:.17,travelHeading:.17};
      const yaw=course.sample(start).yaw-car.heading;
      let duration=0;
      for(let tick=0;tick<30;tick++){
        driveKart(car,input,course,.05,5000+tick*50);
        if(car.wallContact)break;
        const diff=course.sample(car.distance).yaw-car.heading-yaw;
        assert.ok(Math.abs(Math.atan2(Math.sin(diff),Math.cos(diff)))<1e-8);
        duration++;
      }
      assert.ok(duration>=2);
    }
  }
  const harbor=createSpeedCourse(0);
  for(const tick of [50,1000/60]){
    const car={distance:0,lane:0,speed:0,heading:0,travelHeading:0};
    const yaw=harbor.sample(0).yaw;
    driveFor(car,harbor,{},0,60000,tick);
    const before=car.distance;
    driveFor(car,harbor,{},60000,70000,tick);
    const diff=harbor.sample(car.distance).yaw-car.heading-yaw;
    assert.ok(Math.abs(Math.atan2(Math.sin(diff),Math.cos(diff)))<1e-8,'the outside rail must not turn the nose');
    assert.ok(car.wallContact&&car.speed<.5&&car.distance-before<3,'almost head-on tires cannot drag the kart around the corner');
    driveFor(car,harbor,{steer:1},70000,72900,tick);
    driveFor(car,harbor,{},72900,73250,tick);
    assert.ok(!car.wallContact&&car.lane>-5&&car.speed>15,'gas and a deliberate turn must let the driver leave the rail');
  }
});
test('countersteering as Shift is released changes the racing line as soon as the wheels cross centre',()=>{
  const road={...straight,halfWidth:100},deg=Math.PI/180;
  for(const side of [-1,1]){
    for(const tick of [50,1000/60,1000/144]){
      const start={distance:0,lane:0,speed:29,heading:0,travelHeading:0};
      driveFor(start,road,{steer:side,drift:true},0,800,tick);
      const coast={...start},counter={...start};
      driveFor(coast,road,{},800,850,tick);
      driveFor(counter,road,{steer:-side},800,850,tick);
      assert.ok((coast.travelHeading-counter.travelHeading)*side>.25*deg,'opposite lock must reach the path within 50 ms');
      driveFor(coast,road,{},850,900,tick);
      driveFor(counter,road,{steer:-side},850,900,tick);
      assert.ok((coast.travelHeading-counter.travelHeading)*side>1.7*deg);
      assert.ok((counter.travelHeading-start.travelHeading)*side>0,'the kart should retain some slide momentum');
    }
  }
});
test('a short keyboard tap and a mid-corner brake respond equally across simulation rates',()=>{
  const base={...room().cars[0],distance:0,lane:0,speed:29};
  for(const side of [-1,1]){
    const trials=[50,25,10,5].map(tick=>{
      const tap={...base};
      driveFor(tap,straight,{steer:side},0,50,tick);
      driveFor(tap,straight,{},50,650,tick);
      const corner={...base};
      driveFor(corner,straight,{steer:side},0,300,tick);
      const startHeading=corner.heading;
      driveFor(corner,straight,{steer:side,gas:false,brake:true},300,600,tick);
      assert.ok(side*corner.heading>side*startHeading+.2&&corner.speed<base.speed-5);
      assert.ok(side*tap.heading>.035&&side*tap.heading<.08);
      return {tap:tap.heading,corner:corner.heading,lane:corner.lane};
    });
    for(const result of trials){
      assert.ok(Math.abs(result.tap-trials[0].tap)<.001);
      assert.ok(Math.abs(result.corner-trials[0].corner)<.002);
      assert.ok(Math.abs(result.lane-trials[0].lane)<.04);
    }
  }
});
test('ordinary tyre grip follows a short tap and lets a countersteer change the racing line immediately',()=>{
  const road={...straight,halfWidth:80},deg=Math.PI/180;
  for(const side of [-1,1]){
    for(const tick of [50,10,5]){
      const tap={...room().cars[0],distance:0,lane:0,speed:29};
      driveFor(tap,road,{steer:side},0,80,tick);
      const during=side*tap.travelHeading;
      driveFor(tap,road,{},80,650,tick);
      assert.ok(during>side*tap.travelHeading*.5,'most of a short input should turn the velocity before key-up');
      const car={...room().cars[0],distance:0,lane:0,speed:29};
      driveFor(car,road,{steer:side},0,400,tick);
      const atRelease={...car};
      assert.ok(Math.abs(car.heading-car.travelHeading)<1.2*deg,'a grip turn should keep the body and tyres together');
      driveFor(car,road,{},400,700,tick);
      assert.ok(Math.abs(car.travelHeading-atRelease.travelHeading)<3.2*deg);
      const lateralDeviation=(car.lane-atRelease.lane)*Math.cos(atRelease.travelHeading)-
        (car.distance-atRelease.distance)*Math.sin(atRelease.travelHeading);
      assert.ok(Math.abs(lateralDeviation)<.42,'the racing line should settle near the tangent at key-up');
      const counter={...atRelease};
      driveFor(counter,road,{steer:-side},400,440,tick);
      const first=side*counter.travelHeading;
      driveFor(counter,road,{steer:-side},440,485,tick);
      assert.ok(side*counter.travelHeading<first&&side*counter.travelHeading<side*atRelease.travelHeading);
    }
  }
});
test('a borderline mini boost and the path after it agree at every steering update rate',()=>{
  const road={...straight,halfWidth:80};
  for(const duration of [369,380,390]){
    const runs=[50,20,1000/144].map(tick=>{
      const car={...room().cars[0],distance:0,lane:0,speed:25};
      driveFor(car,road,{gas:false,steer:1,drift:true},0,duration,tick);
      const charge=car.driftCharge;
      driveFor(car,road,{},duration,duration+420,tick);
      return {charge,mini:car.boostKind==='mini',lane:car.lane,distance:car.distance};
    });
    for(const run of runs){
      assert.equal(run.mini,duration===390);
      assert.ok(Math.abs(run.charge-runs[0].charge)<.0001);
      assert.ok(Math.hypot(run.lane-runs[0].lane,run.distance-runs[0].distance)<.07);
    }
  }
});
test('bots hold separate lanes when pinned together and pass a parked kart on its open side',()=>{
  const course=createSpeedCourse(0),edge=kartLaneLimit(course,0);
  const players=members.slice(0,2).map(p=>({...p,bot:true}));
  for(const side of [-1,1]){
    for(const parked of [false,true]){
      const m=createRaceMatch(players,0);
      advanceRace(m,3000);m.seed=2;
      const [inner,outer]=m.cars;
      for(const [i,car] of m.cars.entries()){
        // The passing manoeuvre is independent of attacks from the first item row.
        Object.assign(car,{lastBoxPass:0,grid:i,pace:27,goAt:0,launched:true,launchDelay:0,nextDriftAt:100000,thinkAt:0,
          passUntil:8800,passSide:side,lane:side*(edge-2.25),distance:50,heading:side*.29,
          travelHeading:side*.03,speed:1.2});
      }
      Object.assign(outer,{distance:50.2,lane:side*kartLaneLimit(course,-side*.06),heading:-side*.06,travelHeading:0,wallContact:true});
      if(parked){
        // A lapped human is facing the barrier, 23 m ahead. The passing bot
        // still remembers a move towards the rail behind a previous kart.
        Object.assign(inner,{distance:course.length+50,lane:side*(edge-.2),heading:0,travelHeading:0,speed:25});
        Object.assign(outer,{bot:false,distance:73,lane:side*kartLaneLimit(course,1.14),heading:side*1.14,speed:0,wallContact:false});
      }
      advanceRace(m,3050);
      assert.ok(side*(inner.lane-inner.aim)>1,'the next steering target must clear the occupied outside lane');
      if(!parked)assert.ok(Math.abs(outer.aim-outer.lane)<.15,'the pinned kart should hold its side');
      advanceRace(m,10000);
      assert.ok(inner.speed>24);
      if(parked){
        assert.equal(outer.impactAt,0);assert.ok(Math.abs(outer.distance-73)<.005);
        assert.ok(inner.distance>course.length+180);
      }else{
        assert.ok(outer.speed>24&&Math.min(inner.distance,outer.distance)>180);
      }
    }
  }
});
test('barrier scrubbing varies with impact angle and a stopped driver can steer out on either side',()=>{
  const base={...room().cars[0],distance:0,speed:29};
  for(const side of [-1,1]){
    const cars=[5.6,5.8,25,40,80].map(degrees=>{
      const heading=side*degrees*Math.PI/180;
      const edge=kartLaneLimit(straight,heading);
      const car={...base,lane:side*(edge-.01),heading,travelHeading:heading};
      driveFor(car,straight,{},0,1500);
      assert.ok(car.wallContact);
      return car;
    });
    const [graze,slightlySteeper,oblique,steep,headOn]=cars;
    assert.ok(graze.speed>base.speed*.9&&Math.abs(graze.speed-slightlySteeper.speed)<.4);
    assert.ok(slightlySteeper.speed>oblique.speed&&oblique.speed>steep.speed&&steep.speed>headOn.speed);
    assert.ok(headOn.speed<base.speed*.16,'the rail must not convey head-on karts at a fixed racing speed');
    driveFor(headOn,straight,{gas:false,brake:true},1500,2000);
    assert.equal(headOn.speed,0);
    driveFor(headOn,straight,{steer:-side},2000,4150);
    assert.ok(!headOn.wallContact&&side*headOn.lane<kartLaneLimit(straight,headOn.heading)-1&&headOn.speed>10);
  }
});
test('the angled bumper stays inside the rail, including when steering at rest and pulling away',()=>{
  const base={...room().cars[0],distance:0,speed:29};
  for(const side of [-1,1]){
    for(const hz of [20,60,144]){
      const heading=side*80*Math.PI/180;
      const car={...base,heading,travelHeading:heading,lane:side*(kartLaneLimit(straight,heading)-.2)};
      let parkedLane,contacts=0,pointingAway=false;
      for(let frame=0;frame<4.75*hz;frame++){
        const t=frame/hz,wasTouching=car.wallContact;
        const stopping=t>=.5&&t<2;
        // Straighten once the nose is clear. Holding opposite lock indefinitely
        // would drive a grippy kart across the test road into the opposite wall.
        if(t>=2&&side*car.heading<-.25)pointingAway=true;
        const steer=t>=2?(pointingAway?0:-side):t>=1?side:0;
        const keys={gas:!stopping,brake:stopping,steer,drift:false};
        driveKart(car,keys,straight,1/hz,5000+(frame+1)*1000/hz);
        // Measure both ends of the 3.85 x 1.90 m capsule in road coordinates.
        const arm=.975*Math.sin(car.heading);
        assert.ok(Math.max(Math.abs(car.lane+arm),Math.abs(car.lane-arm))+.95<=straight.halfWidth-.009);
        if(!wasTouching&&car.wallContact)contacts++;
        if(t>=1&&t<2){
          assert.equal(car.speed,0);
          parkedLane??=car.lane;
          assert.equal(car.lane,parkedLane,'steering at rest should not drag the centre sideways');
        }
      }
      assert.ok(pointingAway&&contacts>0&&contacts<=3,'one recovery must not repeatedly hit the same rail');
      assert.ok(!car.wallContact&&side*car.lane<kartLaneLimit(straight,car.heading)-1);
    }
  }
});
test('drift exit sheds slip progressively and responds to countersteering at different update rates',()=>{
  const road={...straight,halfWidth:100},base={...room().cars[0],distance:0,lane:0,speed:29};
  const slip=car=>Math.abs(car.heading-car.travelHeading);
  for(const side of [-1,1]){
    const settled=[50,10].map(tick=>{
      const car={...base};
      driveFor(car,road,{steer:side,drift:true},0,800,tick);
      const counter={...car},initial=slip(car);
      driveFor(car,road,{},800,900,tick);
      driveFor(counter,road,{steer:-side},800,900,tick);
      const early=slip(car);
      assert.ok(early>initial*.5&&early<initial*.85&&slip(counter)<early);
      driveFor(car,road,{},900,1200,tick);
      assert.ok(slip(car)<.04);
      return early;
    });
    assert.ok(Math.abs(settled[0]-settled[1])<.01);
  }
});
test('ordinary cruise covers 300 metres in five seconds, with higher caps for temporary boosts',()=>{
  const road={...straight,halfWidth:200};
  for(const tick of [50,1000/60,1000/144]){
    const car={lane:0,distance:0,heading:0,travelHeading:0,speed:0};
    driveFor(car,road,{},0,8000,tick);
    assert.equal(car.speed*3.6,216);
    assert.ok(Math.abs(car.distance-377.14)<.01,'eight seconds of throttle must use the actual physical acceleration');
    const initial=car.distance;
    driveFor(car,road,{},8000,13000,tick);
    assert.ok(Math.abs(car.distance-initial-300)<.001);
    for(const [kind,kmh] of [['mini',235],['item',275],['start',255]]){
      const boosted={...car,boostKind:kind,boosted:19500};
      driveFor(boosted,road,{},13000,14000,tick);
      assert.equal(Math.round(boosted.speed*3.6),kmh,kind);
      assert.ok(boosted.distance-car.distance>normalRaceSpeed);
    }
    driveFor(car,road,{gas:false,brake:true},13000,16000,tick);
    assert.equal(car.speed,0);
    assert.ok(Math.abs(car.distance-initial-300-normalRaceSpeed**2/(2*brakeDeceleration))<.06);
  }
});
test('a sustained Shift turn opens the rear on a real bend and can be caught at racing speed',()=>{
  const harbor=createSpeedCourse(0),wide={...straight,halfWidth:180},deg=Math.PI/180;
  for(const tick of [50,1000/60,1000/144]){
    const entry={distance:305,lane:0,heading:0,travelHeading:0,speed:28};
    const asphalt={...entry},slide={...entry};
    driveFor(asphalt,harbor,{gas:false,steer:.55},0,1000,tick);
    driveFor(slide,harbor,{gas:false,steer:.55,drift:true},0,1000,tick);
    assert.ok(!asphalt.wallContact&&!slide.wallContact);
    assert.ok(Math.abs(asphalt.heading-asphalt.travelHeading)<.6*deg);
    assert.ok(slide.heading-slide.travelHeading>23*deg&&slide.heading-slide.travelHeading<26*deg);
    for(const side of [-1,1]){
      const high={...entry,speed:normalRaceSpeed};
      driveFor(high,wide,{steer:.55*side,drift:true},0,1000,tick);
      assert.ok(side*(high.heading-high.travelHeading)>25*deg);
      driveFor(high,wide,{steer:-side},1000,1200,tick);
      assert.ok(Math.abs(high.heading-high.travelHeading)<5*deg);
      driveFor(high,wide,{},1200,1550,tick);
      assert.ok(Math.abs(high.heading-high.travelHeading)<.1*deg);
    }
  }
});
test('car bodies share handling, old stored races retain progress, and rounds reset action windows',()=>{
  const m=room(),h=m.cars[0],course=createSpeedCourse(0);
  const trials=['cruiser','sprint','curve','tourer'].map(model=>{
    const car={...h,model,lane:-3};
    for(let t=3100;t<=5600;t+=50)driveKart(car,{...input,steer:.55,drift:t>3900},course,.05,t);
    return [car.lane,car.distance,car.speed,car.heading];
  });
  for(const pose of trials)assert.deepEqual(pose,trials[0]);
  delete m.rulesVersion;m.points.blue=12;
  const oldCourse=createCourse(0);
  Object.assign(h,{distance:oldCourse.length*1.4,item:'oil',slowed:3120});
  m.traps=[{until:10000}];m.boxLocks={};m.events=[];
  advanceRace(m,3000);
  assert.equal(m.rulesVersion,5);assert.ok(Math.abs(h.distance/course.length-1.4)<.00001);
  assert.equal(m.points.blue,12);assert.equal(h.item,null);assert.equal('traps' in m,false);
  Object.assign(h,{item:'shield',launched:true,miniUntil:7000});
  m.status='intermission';m.phaseEndsAt=3050;
  advanceRace(m,3050);
  assert.equal(m.round,1);assert.equal(m.status,'countdown');assert.equal(h.item,null);
  assert.equal(h.launched,false);assert.equal(h.miniUntil,0);assert.equal('teamGauge' in m,false);
});
test('a live speed race upgrades the handling in place, preserving positions, controls and points while clearing old stock',()=>{
  const m=room(),[h]=m.cars;
  m.rulesVersion=2;m.points.blue=55;m.teamGauge={blue:0,red:.83};
  for(const c of m.cars){delete c.travelHeading;delete c.wallContact;}
  Object.assign(h,{heading:.23,distance:3521.6,lane:-1.4,score:18,boosters:['team','normal'],gauge:.6,controls:{...input,steer:-1}});
  const before=structuredClone(h);
  advanceRace(m,m.time);
  assert.equal(m.rulesVersion,5);
  for(const key of ['distance','heading','lane','score','controls','speed'])assert.deepEqual(h[key],before[key]);
  assert.equal(h.travelHeading,h.heading);assert.equal(h.wallContact,false);assert.equal(h.item,null);assert.equal('boosters' in h,false);
  assert.equal('teamGauge' in m,false);assert.equal(m.points.blue,55);assert.ok(m.phaseEndsAt>m.time);
  advanceRace(m,m.time+50);assert.ok(h.distance>=before.distance);
});
