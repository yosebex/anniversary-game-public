import assert from 'node:assert/strict';
import test from 'node:test';
import {RaceMotion} from '../dist/race-motion.mjs';
import {driveKart,kartLaneLimit,neutralInput,normalRaceSpeed} from '../dist/kart-rules.mjs';
import {captureContactStarts,resolveKartContacts} from '../dist/kart-contacts.mjs';
import {createSpeedCourse} from '../dist/race-track-art.js';
import {freshItemState,itemBoxRows} from '../dist/race-items.mjs';
import {advanceRace,advanceRoomRace,applyRaceInput,createRaceMatch,viewRace} from '../server/race-match.mjs';

// A straight, empty road isolates interpolation from cornering and contact.
const course={length:600,halfWidth:6.3,sample:()=>({yaw:0})};
const epoch=1_800_000_000_000,gas={...neutralInput,gas:true};
function car(id,distance,speed=29,overrides={}){
  const self=id==='driver';
  return {
    id,seat:self?'blue-0':'red-1',name:id,team:self?'blue':'red',bot:!self,
    model:'curve',color:'#cc5522',character:self?'yomang':'bot-enemy',
    grid:self?1:0,score:0,seq:0,distance,speed,lane:0,heading:0,finished:null,
    boosted:0,item:null,itemHeld:false,impactAt:0,driftCharge:0,drifting:false,...overrides
  };
}
function snapshot(at,cars,status='running'){
  const tick=Math.floor(at/50)*50;
  return {game:'racing',round:0,status,started:epoch-3000,phaseAt:epoch,phaseEndsAt:epoch+115000,
    time:epoch+tick,now:epoch+at,cars,points:{blue:0,red:0},rounds:[]};
}

test('variable packet transit and late frames do not pulse either kart on a straight',()=>{
  const motion=new RaceMotion(course),packets=[];
  const transit=[55,170,63,210,75,190];
  for(let i=0;i<31;i++){
    // Two dropped snapshots produce a gap of roughly 1.5 seconds midway.
    if(i===15||i===16)continue;
    const sampled=i*500+19,tick=Math.floor(sampled/50)*50;
    const distance=30+normalRaceSpeed*tick/1000;
    packets.push({arrival:sampled+transit[i%transit.length],match:snapshot(sampled,[
      car('driver',distance,normalRaceSpeed),car('rival',distance+4,normalRaceSpeed)])});
  }
  let index=0,previous=null,lastAt=0,frame=0;
  motion.setInput(gas,epoch);
  for(let at=0;at<=15000;at+=++frame%51===0?118:1000/60){
    while(index<packets.length&&packets[index].arrival<=at){
      const packet=packets[index++];
      motion.receive(packet.match,'driver',epoch+packet.arrival);
    }
    if(!index)continue;
    const poses=motion.frame(epoch+at);
    if(previous&&at>2200){
      for(const pose of poses){
        const measured=(pose.distance-previous[pose.id])*1000/(at-lastAt);
        assert.ok(Math.abs(measured-normalRaceSpeed)<2,
          `${pose.id} at ${Math.round(at)}ms moved ${measured.toFixed(2)}m/s at full speed`);
      }
    }
    assert.equal(poses.length,2);
    previous=Object.fromEntries(poses.map(p=>[p.id,p.distance]));lastAt=at;
  }
  assert.ok(index>=28,'samples must cover the packet loss and recovery');
});

test('held controls work between messages and a collision corrects the predicted speed',()=>{
  const motion=new RaceMotion(course);
  motion.receive(snapshot(0,[car('driver',30,12)]),'driver',epoch);
  motion.setInput(gas,epoch);
  let pose;
  for(let t=20;t<=500;t+=20) [pose]=motion.frame(epoch+t);
  assert.ok(pose.speed>16&&pose.distance>36,'local throttle should act before the next response');
  motion.setInput({...gas,steer:1},epoch+500);
  assert.ok(motion.frame(epoch+520)[0].heading>0,'the nose should start turning on the next frame');
  for(let t=540;t<=700;t+=20) [pose]=motion.frame(epoch+t);
  assert.ok(pose.lane>.08&&pose.heading>.1,'the kart should follow the turn before any server response');
  motion.setInput(neutralInput,epoch+700);
  const hit=car('driver',pose.distance,11,{lane:pose.lane,heading:pose.heading,impactAt:epoch+700,seq:2});
  motion.receive(snapshot(700,[hit]),'driver',epoch+720);
  for(let t=720;t<=1500;t+=20) [pose]=motion.frame(epoch+t);
  assert.ok(pose.speed<=9,'the camera must settle to the post-impact coasting speed');
  assert.equal(pose.impactAt,hit.impactAt);
});

test('countdown stays on the grid, seat handoff replaces the bot, finish stays put',()=>{
  const motion=new RaceMotion(course),starting=[car('driver',-4,0),car('rival',0,0)];
  motion.receive(snapshot(0,starting,'countdown'),'driver',epoch);
  motion.setInput(gas,epoch);
  for(let t=50;t<=500;t+=50){
    const grid=motion.frame(epoch+t);
    assert.deepEqual(grid.map(c=>c.distance),[-4,0]);
  }
  const joined=car('new-player',10,10,{bot:false,name:'새 드라이버',model:'tourer',color:'#112233'});
  motion.receive(snapshot(500,[car('driver',6,10),joined]),'driver',epoch+510);
  const field=motion.frame(epoch+535);
  assert.deepEqual(field.map(p=>p.id),['driver','new-player']);
  assert.equal(field[1].model,joined.model);
  const finish=course.length*3;
  const done=[car('driver',finish,0,{finished:epoch+3000}),car('new-player',finish,0,{finished:epoch+2900})];
  motion.receive(snapshot(3000,done,'finished'),'driver',epoch+3040);
  const result=motion.frame(epoch+3300);
  assert.deepEqual(result.map(c=>[c.distance,c.speed,c.finished]),done.map(c=>[c.distance,c.speed,c.finished]));
  assert.deepEqual(motion.frame(epoch+5400).map(c=>c.distance),[finish,finish]);
});

test('the rival keeps moving towards the line when its finish packet arrives early',()=>{
  const motion=new RaceMotion(course),finish=course.length*3;
  motion.receive(snapshot(500,[car('rival',finish-8,20)]),'driver',epoch+520);
  motion.receive(snapshot(900,[car('rival',finish,0,{finished:epoch+900})]),'driver',epoch+960);
  const approaching=motion.frame(epoch+980)[0];
  assert.ok(approaching.distance<finish&&approaching.distance>finish-8);
  assert.equal(approaching.finished,null);
  assert.equal(motion.frame(epoch+1160)[0].distance,finish);
});

test('a close bumper stays ahead of the driver on both ends of a packet gap',()=>{
  const motion=new RaceMotion(course);
  motion.setInput(gas,epoch);
  for(const at of [0,500,1000]){
    const s=80+at*normalRaceSpeed/1000;
    motion.receive(snapshot(at,[car('driver',s,normalRaceSpeed),car('rival',s+4.05,normalRaceSpeed)]),'driver',epoch+at+90);
    for(let dt=90;dt<590;dt+=17){
      const [driver,rival]=motion.frame(epoch+at+dt);
      assert.ok(Math.abs(rival.distance-driver.distance-4.05)<.02);
    }
  }
});

test('a sliding rival travels by its momentum between snapshots while its bonnet faces into the turn',()=>{
  const motion=new RaceMotion(course);
  const rival=car('rival',35,20,{heading:.50,travelHeading:-.20,drifting:true});
  motion.receive(snapshot(0,[car('driver',25),rival]),'driver',epoch);
  const pose=motion.frame(epoch+100)[1];
  assert.ok(pose.lane<-.3&&pose.lane>-.5);
  assert.equal(pose.heading,.5);assert.equal(pose.travelHeading,-.2);
  assert.ok(Math.abs(pose.distance-35-2*Math.cos(.2))<.01);
});

test('launch reacts at GO between packets and an early held Shift does not launch',()=>{
  for(const [shiftAt,launch] of [[-60,true],[-600,false]]){
    const motion=new RaceMotion(course),goAt=epoch+1000;
    const grid=snapshot(0,[car('driver',0,0,{goAt})],'countdown');
    grid.phaseEndsAt=goAt;
    motion.receive(grid,'driver',epoch);motion.setInput(gas,epoch);
    motion.setInput({...gas,drift:true},goAt+shiftAt);
    assert.equal(motion.frame(goAt-10)[0].distance,0);
    const pose=motion.frame(goAt+160)[0];
    assert.ok(pose.distance>0);
    assert.equal(pose.boostKind==='start',launch);
  }
});

test('item boost prediction is immediate, preserves the snapshot and acknowledges exactly once',()=>{
  const motion=new RaceMotion(course);
  const driver=car('driver',30,22,{item:'boost'});
  motion.receive(snapshot(0,[driver]),'driver',epoch);
  motion.setInput(gas,epoch);motion.setInput({...gas,use:true},epoch+60,1);
  for(const dt of [80,150,320]){
    const pose=motion.frame(epoch+dt)[0];
    assert.equal(pose.boostKind,'item');assert.equal(pose.item,null);
    assert.equal(driver.item,'boost');
  }
  const authoritative=car('driver',38,26,{item:null,itemHeld:true,boostKind:'item',boosted:epoch+3460,seq:1});
  motion.receive(snapshot(350,[authoritative]),'driver',epoch+370);
  motion.setInput({...gas,use:false},epoch+400,2);
  assert.equal(motion.frame(epoch+510)[0].item,null);
});

test('a packet spanning a short start-boost tap preserves it until the server simulates it',()=>{
  const motion=new RaceMotion(course),go=epoch+1000,grid=snapshot(0,[car('driver',0,0,{goAt:go})],'countdown');
  grid.phaseEndsAt=go;motion.receive(grid,'driver',epoch);
  motion.setInput(gas,go-500,1);
  motion.setInput({...gas,drift:true},go-20,2);
  motion.setInput(gas,go+15,3);
  const racing=snapshot(1050,[car('driver',0,0,{goAt:go,seq:3,appliedSeq:1})]);
  assert.equal(motion.frame(go+130)[0].boostKind,'start');
  const before=motion.frame(go+180)[0].distance;
  motion.receive(racing,'driver',go+180);
  const after=motion.frame(go+180)[0];
  assert.equal(after.boostKind,'start');
  assert.equal(after.distance,before,'countdown confirmation must not move the camera backwards at GO');
});

test('a received booster press remains predicted until it was actually applied',()=>{
  const motion=new RaceMotion(course);
  const driver=car('driver',20,23,{item:'boost',seq:4,appliedSeq:3});
  motion.receive(snapshot(0,[driver]),'driver',epoch);
  motion.setInput({...gas,use:true},epoch+50,5);
  motion.receive(snapshot(100,[{...driver,seq:5}]),'driver',epoch+140);
  const waiting=motion.frame(epoch+145)[0];
  assert.equal(waiting.item,null);
  assert.equal(waiting.boostKind,'item');
});

test('a stopped driver settles back to a corrected position without a single-frame teleport',()=>{
  const motion=new RaceMotion(course);
  motion.receive(snapshot(0,[car('driver',40,0)]),'driver',epoch);
  const stopped=snapshot(200,[car('driver',38,0,{impactAt:epoch+200})]);
  motion.receive(stopped,'driver',epoch+220);
  let position=40;
  for(let at=220;at<=2440;at+=16){
    const next=motion.frame(epoch+at)[0].distance;
    assert.ok(Math.abs(next-position)<.04);
    position=next;
  }
  assert.ok(Math.abs(position-38)<.02,'a stationary kart should settle at the server contact point');
});

test('a rival heading toward the rail keeps the whole kart inside between snapshots',()=>{
  const motion=new RaceMotion(course);
  const rival=car('rival',33,25,{lane:4.55,heading:.52,travelHeading:.38});
  motion.receive(snapshot(0,[car('driver',25),rival]),'driver',epoch);
  for(let t=0;t<=330;t+=16){
    const visible=motion.frame(epoch+t)[1];
    assert.ok(visible.lane<=kartLaneLimit(course,visible.heading)+1e-8);
  }
});

test('a confirmed wall stop is drawn at the barrier even if prediction was still in the middle of the road',()=>{
  const motion=new RaceMotion(course),rail=kartLaneLimit(course,Math.PI/2);
  motion.receive(snapshot(0,[car('driver',100,40)]),'driver',epoch);
  for(let t=16;t<300;t+=16)motion.frame(epoch+t);
  const stopped=car('driver',108,0,{lane:rail,heading:Math.PI/2,travelHeading:0,wallContact:true});
  for(let t=300;t<=800;t+=50){
    motion.receive(snapshot(t,[stopped]),'driver',epoch+t);
    const [visible]=motion.frame(epoch+t);
    assert.ok(Math.abs(visible.lane-rail)<.05);
    assert.ok(Math.abs(visible.distance-108)<.05);
    assert.ok(visible.speed<.1);
  }
});

test('a recovery skips the old position and contact path for both the driver and a buffered rival',()=>{
  const motion=new RaceMotion(course);
  motion.receive(snapshot(0,[car('driver',100),car('rival',270)]),'driver',epoch);
  motion.frame(epoch+230);
  motion.setInput({...gas,steer:1},epoch+290,3);
  const recover={recoveryEnabled:true,recoveredAt:epoch+310,seq:2,appliedSeq:2};
  motion.receive(snapshot(350,[car('driver',92,0,recover),car('rival',245,0,recover)]),'driver',epoch+350);
  const [own,rival]=motion.frame(epoch+350);
  assert.equal(own.distance,92);
  assert.equal(own.lane,0);
  assert.equal(rival.distance,245);
  // A pending pedal is still usable at the recovered pose.
  assert.ok(motion.frame(epoch+500)[0].distance>92);
});

test('reverse motion stays signed between authoritative ticks and on buffered remote snapshots',()=>{
  const motion=new RaceMotion(course),reverse={recoveryEnabled:true,reverseSpeed:5,reverseHeld:1,drive:{...neutralInput,brake:true,reverse:true}};
  const field=t=>[car('driver',100-t*.005,0,reverse),car('rival',270-t*.005,0,reverse)];
  motion.receive(snapshot(0,field(0)),'driver',epoch);
  motion.receive(snapshot(500,field(500)),'driver',epoch+500);
  const remote=motion.sampleRemote(field(500)[1],epoch+125);
  assert.equal(remote.distance,270-.625);
  assert.equal(remote.reverseSpeed,5);
  const start=motion.frame(epoch+500)[0],end=motion.frame(epoch+600)[0];
  assert.ok(end.distance<start.distance-.3,'reverse must not be clipped by forward smoothing');
});

test('an acknowledged pre-recovery pedal does not replace authoritative neutral controls',()=>{
  const motion=new RaceMotion(course);
  motion.receive(snapshot(0,[car('driver',100,20)]),'driver',epoch);
  motion.setInput(gas,epoch+20,1);
  const stopped=car('driver',92,0,{recoveryEnabled:true,recoveredAt:epoch+220,
    seq:2,appliedSeq:2,drive:neutralInput,driveUntil:epoch+1800});
  motion.receive(snapshot(250,[stopped]),'driver',epoch+250);
  const [driver]=motion.frame(epoch+500);
  assert.equal(driver.distance,92);
  assert.equal(driver.speed,0);
});

test('closing bumpers exchange velocity on the first touching frame despite a late authoritative acknowledgement',()=>{
  const motion=new RaceMotion(course);
  const cars=[car('driver',20),car('rival',29,4,{drive:neutralInput})];
  motion.setInput(gas,epoch);
  const packets=[];
  let firstVisual=0,firstConfirmed=0;
  for(let ms=0;ms<=1200;ms+=10){
    if(ms>0&&ms%50===0){
      const starts=captureContactStarts(cars);
      driveKart(cars[0],gas,course,.05,epoch+ms);
      driveKart(cars[1],neutralInput,course,.05,epoch+ms);
      resolveKartContacts(cars,starts,course,epoch+ms,.05);
    }
    if(ms%500===0)packets.push({at:ms+100,sample:snapshot(ms,structuredClone(cars))});
    if(packets[0]?.at===ms){
      const {sample}=packets.shift();
      if(sample.cars[0].impactAt&&!firstConfirmed)firstConfirmed=ms;
      motion.receive(sample,'driver',epoch+ms);
    }
    const [own,front]=motion.frame(epoch+ms);if(!own)continue;
    assert.ok(front.distance-own.distance>=3.849,'the leading driver must stay ahead of the bumper');
    if(own.impactAt&&!firstVisual){
      firstVisual=ms;assert.ok(own.speed<21&&front.speed>12,'closing speed is physically exchanged');
    }
    if(ms===600)assert.ok(Math.abs(own.speed-cars[0].speed)<.7,'server confirmation must not halve speed again');
  }
  assert.ok(firstVisual>=180&&firstVisual<=230);
  assert.equal(firstConfirmed,600);
});

test('a remote driver can brake in front or steer into the side before another packet is available',()=>{
  for(const braking of [true,false]){
    const input=braking?{...neutralInput,brake:true}:{...gas,steer:-1};
    const cars=[car('driver',30),car('rival',braking?35:30,29,{lane:braking?0:3,steering:input.steer,drive:input})];
    const original=structuredClone(cars);
    const motion=new RaceMotion(course);motion.setInput(gas,epoch);
    motion.receive(snapshot(0,original),'driver',epoch);
    let predictedAt;
    for(let ms=0;ms<=450;ms+=10){
      if(ms&&ms%50===0){
        const starts=captureContactStarts(cars);
        driveKart(cars[0],gas,course,.05,epoch+ms);driveKart(cars[1],input,course,.05,epoch+ms);
        resolveKartContacts(cars,starts,course,epoch+ms,.05);
      }
      const visible=motion.frame(epoch+ms);
      if(visible[0].impactAt)predictedAt??=ms;
      if(ms%50===0)for(const [i,c] of visible.entries()){
        for(const field of ['distance','lane','speed','heading'])assert.ok(Math.abs(c[field]-cars[i][field])<.002,field);
      }
    }
    assert.ok(predictedAt>0&&predictedAt<400);
    assert.equal(original[0].speed,29);assert.equal(original[0].impactAt,0);
  }
});

test('a seam contact uses the same physical track while a passing kart in the next lane stays free',()=>{
  for(const beside of [false,true]){
    const motion=new RaceMotion(course);motion.setInput(gas,epoch);
    const cars=[car('driver',course.length-5),car('rival',3,3,{lane:beside?2.6:0})];
    motion.receive(snapshot(0,cars),'driver',epoch);
    const [own,rival]=motion.frame(epoch+400);
    if(beside){
      const free={...cars[0]};
      driveKart(free,gas,course,.4,epoch+400);
      assert.equal(own.impactAt,0);assert.equal(own.speed,free.speed);assert.equal(rival.speed,3);
    }
    else{assert.ok(own.impactAt>0&&rival.speed>12&&own.speed<23);assert.ok(rival.distance+course.length-own.distance>=3.849);}
  }
});


test('a late correction after taking different lines settles without a sideways jump',()=>{
  const motion=new RaceMotion(course);
  motion.setInput(gas,epoch);
  const field=(s,lane)=>[car('driver',s,normalRaceSpeed),car('rival',s+18,normalRaceSpeed,{lane,drive:gas})];
  motion.receive(snapshot(0,field(20,-4)),'driver',epoch);
  const before=motion.frame(epoch+150)[1];
  motion.receive(snapshot(150,field(20+normalRaceSpeed*.15,4)),'driver',epoch+150);
  let previous=before;
  for(let t=150;t<=2400;t+=20){
    const rival=motion.frame(epoch+t)[1];
    assert.ok(Math.abs(rival.lane-previous.lane)<=.11+1e-8,'a positional correction is bounded in metres per frame');
    previous=rival;
  }
  assert.ok(previous.lane>3.9);
});
test('the predicted finish clears the lane for the next kart without claiming an official time',()=>{
  const motion=new RaceMotion(course),finish=course.length*3;
  const cars=[car('driver',finish-10),car('rival',finish-5,29,{drive:gas})];
  motion.setInput(gas,epoch);motion.receive(snapshot(0,cars),'driver',epoch);
  const [following,leader]=motion.frame(epoch+300);
  assert.equal(leader.crossedLine,true);assert.equal(leader.finished,null);
  assert.ok(leader.distance>finish);assert.ok(leader.speed>0);
  const coast=motion.frame(epoch+1000).find(c=>c.id==='rival');
  assert.ok(coast.distance>leader.distance&&coast.speed<leader.speed);
  assert.ok(!following.crossedLine&&following.distance>finish-1.4&&following.impactAt===0);
  const finishPacket=snapshot(1100,[car('driver',finish,0,{finished:epoch+345}),car('rival',finish,0,{finished:epoch+173})]);
  motion.receive(finishPacket,'driver',epoch+1150);
  assert.deepEqual(motion.frame(epoch+1160).map(c=>c.finished),[epoch+345,epoch+173]);
});

test('a real room respects taps, releases and countersteer while speculative snapshots cover keys in flight',()=>{
  const road=createSpeedCourse(0),player={id:'driver',seat:'blue-0',team:'blue',bot:false};
  const cases=[
    [[110,1,155],[330,0,155]],
    [[110,1,200],[180,0,45]],
    [[110,1,155],[230,-1,170],[325,0,55]],
    [[110,1,465],[230,-1,440],[325,0,455]]
  ];
  for(const turns of cases){
    const match=createRaceMatch([player],epoch-3000);advanceRace(match,epoch);
    Object.assign(match.cars[0],{distance:65,lane:-3.5,speed:29,inputAt:epoch,controls:gas,drive:gas});
    const initial=viewRace(match,epoch),online=new RaceMotion(road),offline=new RaceMotion(road);
    const commands=[],sends=[],responses=[];
    let peakYaw=0,peakLane=0;
    for(const motion of [online,offline]){
      motion.receive(initial,'driver',epoch);motion.setInput(gas,epoch,1);
    }
    for(let t=0;t<=1250;t+=5){
      advanceRoomRace(match,epoch+t);
      const turn=turns.find(([at])=>at===t);
      if(turn){
        const [,steer,delay]=turn,input={...gas,steer},seq=commands.length+2;
        for(const motion of [online,offline])motion.setInput(input,epoch+t,seq);
        const command={...input,seq,use:false,actionAt:epoch+t};
        commands.push(command);
        sends.push({at:t+delay,data:{...command,round:0,inputs:[...commands]}});
      }
      const packets=sends.filter(packet=>packet.at===t);
      for(const packet of packets)assert.equal(applyRaceInput(match,player,packet.data,epoch+t),true);
      if((t>0&&t%140===0)||packets.length){
        responses.push({at:t+100,match:viewRace(match,epoch+t)});
      }
      for(const response of responses.filter(packet=>packet.at===t))online.receive(response.match,'driver',epoch+t);
      const shown=online.frame(epoch+t)[0],expected=offline.frame(epoch+t)[0];
      assert.equal(shown.impactAt,0);
      peakYaw=Math.max(peakYaw,Math.abs(shown.heading-expected.heading));
      peakLane=Math.max(peakLane,Math.abs(shown.lane-expected.lane));
    }
    assert.ok(peakYaw<.005&&peakLane<.06,`visible steering error ${peakYaw*180/Math.PI} degrees / ${peakLane} metres`);
  }
});

test('pending input retains free unwrapped yaw but cannot restore motion through a reported impact',()=>{
  const motion=new RaceMotion(course),driver=car('driver',84,0,{heading:1.55,travelHeading:1.55,seq:1,appliedSeq:1});
  motion.receive(snapshot(0,[driver]),'driver',epoch);
  motion.setInput(gas,epoch+10,2);
  motion.receive(snapshot(100,[driver]),'driver',epoch+120);
  const free=motion.poses(epoch+100)[0];
  assert.ok(Math.abs(free.heading-1.55)<1e-8&&Math.abs(free.travelHeading-1.55)<1e-8);
  assert.ok(free.speed>1);
  const hit={...driver,lane:-1.4,heading:1.57,travelHeading:1.55,impactAt:epoch+130};
  motion.receive(snapshot(150,[hit]),'driver',epoch+175);
  const corrected=motion.poses(epoch+150)[0];
  assert.equal(corrected.speed,hit.speed);assert.equal(corrected.heading,hit.heading);assert.equal(corrected.lane,hit.lane);
});

test('a public pedal expiry between physics ticks also applies to a disconnected client',()=>{
  const motion=new RaceMotion(course),driver=car('driver',15,12,{drive:gas,driveUntil:epoch+725});
  motion.receive(snapshot(0,[driver]),'driver',epoch);
  const peak=motion.frame(epoch+725)[0].speed,coast=motion.frame(epoch+1725)[0].speed;
  const reference={...driver};
  driveKart(reference,gas,course,.725,epoch+725);
  assert.ok(Math.abs(peak-reference.speed)<1e-6);
  driveKart(reference,neutralInput,course,1,epoch+1725);
  assert.ok(Math.abs(coast-reference.speed)<1e-6);
  motion.setInput(gas,epoch+1800,1);
  assert.ok(motion.frame(epoch+1900)[0].speed>coast+.8);
});

test('a projected finisher has no live or rendered contact body while awaiting the official time',()=>{
  const motion=new RaceMotion(course),finish=course.length*3;
  const follower=car('driver',finish-.95,29,{drive:gas});
  const provisional=car('rival',finish,0,{crossedLine:true,drive:gas});
  motion.receive(snapshot(250,[follower,provisional]),'driver',epoch+250);
  for(const at of [250,267,284,320]){
    const [own,leader]=motion.frame(epoch+at);
    assert.equal(own.lane,0);assert.equal(own.impactAt,0);
    assert.equal(leader.lane,0);assert.equal(leader.finished,null);assert.equal(leader.crossedLine,true);
  }
});

test('a late snapshot cannot undo the speed and position earned with an unacknowledged boost item',()=>{
  const online=new RaceMotion(course),offline=new RaceMotion(course),before=car('driver',40,29,{drive:gas,item:'boost'});
  for(const motion of [online,offline]){
    motion.receive(snapshot(0,[before]),'driver',epoch);
    motion.setInput(gas,epoch,1);
    motion.setInput({...gas,use:true},epoch+70,2);
  }
  const unconfirmed={...before,seq:2,appliedSeq:1};
  driveKart(unconfirmed,gas,course,.2,epoch+200);
  online.receive(snapshot(200,[unconfirmed]),'driver',epoch+290);
  for(const t of [290,300,380]){
    const shown=online.frame(epoch+t)[0],ideal=offline.frame(epoch+t)[0];
    assert.equal(shown.boostKind,'item');assert.equal(shown.item,null);
    assert.ok(Math.abs(shown.speed-ideal.speed)<1e-8&&Math.abs(shown.distance-ideal.distance)<1e-8);
  }
});

test('equivalent wrapped yaw samples of a rival do not rotate its nose through the road centre',()=>{
  const motion=new RaceMotion(course),left=car('rival',160,0,{heading:Math.PI-.02});
  const right={...left,heading:-Math.PI+.02};
  motion.receive(snapshot(0,[left]),'driver',epoch);
  motion.receive(snapshot(500,[right]),'driver',epoch+500);
  const middle=motion.frame(epoch+500)[0];
  assert.ok(Math.abs(Math.cos(middle.heading)+1)<.002);
});

test('passing a box gives the same local item across frames until the server confirms it',()=>{
  const road=createSpeedCourse(0),motion=new RaceMotion(road);
  const row=itemBoxRows(road)[0],driver=car('driver',row.distance-1,40,{...freshItemState(),drive:gas});
  motion.receive({...snapshot(0,[driver]),itemSeed:52},driver.id,epoch);
  const first=motion.frame(epoch+45)[0];
  assert.ok(first.item);assert.equal(first.lastBoxPass,0);assert.equal(driver.item,null);
  assert.deepEqual(first.boxPickup,{pass:0,laneIndex:2,at:first.itemEvent.at,item:first.item,slot:'item'});
  assert.equal(motion.frame(epoch+70)[0].item,first.item);
  const confirmation={...snapshot(100,[{...first,distance:row.distance+3}]),itemSeed:52};
  motion.receive(confirmation,driver.id,epoch+125);
  const confirmed=motion.frame(epoch+150)[0];
  assert.equal(confirmed.item,first.item);assert.deepEqual(confirmed.boxPickup,first.boxPickup);
});

test('a shield pressed at the incoming missile impact time blocks it in local prediction',()=>{
  const road=createSpeedCourse(0),motion=new RaceMotion(road);
  const driver=car('driver',66,0,{...freshItemState(),item:'shield'});
  const source=car('rival',44,0,{...freshItemState(),missileFrom:epoch,missileTargetId:driver.id,missileAt:epoch+205});
  motion.receive(snapshot(0,[driver,source]),driver.id,epoch);
  motion.setInput({...neutralInput,use:true},epoch+205,1);
  const pose=motion.frame(epoch+300)[0];
  assert.equal(pose.airborneUntil,0);assert.equal(pose.itemEvent.kind,'blocked');
  assert.equal(driver.item,'shield');assert.equal(source.missileTargetId,driver.id);
});

test('a predicted missile keeps its acquired target through a late snapshot after slight misalignment',()=>{
  const road=createSpeedCourse(0),motion=new RaceMotion(road);
  const fieldAt=(ms,changes={})=>[
    car('driver',31+ms*.040,40,{...freshItemState(),item:'missile',drive:gas,...changes}),
    car('rival',56+ms*.040,40,{...freshItemState(),drive:gas})
  ];
  motion.receive(snapshot(0,fieldAt(0)),'driver',epoch);
  motion.setInput({...gas,use:true},epoch+10,1);
  const green=motion.frame(epoch+235)[0];
  assert.equal(green.aimId,'rival');
  assert.equal(green.aimLocked,true);
  const authority=fieldAt(250,{heading:.30,gasDown:true,seq:1,appliedSeq:1,itemHeld:true,itemArmed:true,
    aimId:'rival',aimSince:epoch+10,aimSeenAt:epoch+205,aimLocked:true});
  motion.receive(snapshot(250,authority),'driver',epoch+290);
  assert.equal(motion.frame(epoch+296)[0].aimLocked,true);
  motion.setInput({...gas,use:false},epoch+312,2);
  const fired=motion.frame(epoch+335)[0];
  assert.equal(fired.missileTargetId,'rival');
  assert.equal(fired.item,null);
  assert.equal(authority[0].item,'missile');
});
