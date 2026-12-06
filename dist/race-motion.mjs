import {clamp,driveEdges,kartLaneLimit,lapsPerRound,lateralSpeed,maxRaceSpeed,maxReverseSpeed,neutralInput,progressSpeed,signedKartSpeed} from './kart-rules.mjs?v=race-recovery-1';
import {captureContactStarts,resolveKartContacts} from './kart-contacts.mjs?v=race-recovery-1';
import {applyItemControl,collectItem,driveItemKart,refreshItemAim,resolveItemImpacts,swapRaceItems} from './race-items.mjs?v=race-recovery-1';
import {advanceFinishRoll,startFinishRoll} from './race-finish.mjs?v=14';

const tickMs=50, remoteDelay=250, historyMs=4000;
const travelHeading=car=>car.travelHeading??car.heading;
const copyCar=car=>({...car,travelHeading:travelHeading(car)});
function applyControls(car,input,cars,course,time,go){
 if(!(car.airborneUntil>time))driveEdges(car,input,time);
 if(time>=go){
  if(input.swapItem)swapRaceItems(car);
  applyItemControl(car,!!input.use,cars,course,time,!!input.cancelUse);
 }
}
const lapGap=(a,b,length)=>Math.abs(((a-b+length/2)%length+length)%length-length/2);
const angleDelta=(to,from)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
function setVelocity(car,velocity){
 car.speed=clamp(velocity,0,maxRaceSpeed);
 if(car.recoveryEnabled)car.reverseSpeed=clamp(-velocity,0,maxReverseSpeed);
}

// Every sample is dated by the simulation tick that produced it. The time an
// HTTP response reached the browser can differ by hundreds of milliseconds.
export class RaceMotion {
 constructor(course){
  this.course=course;
  this.finishDistance=course.length*(course.laps??lapsPerRound);
  this.samples=[];
  this.controls=[];
  this.errors=new Map();
  this.previous=new Map();
  this.frameAt=null;
  this.checkpoint=null;
 }
 inputAnchor(time,seq){
  // A snapshot can be dated after this press while its car has yet to apply it.
  let anchor=null;
  if(Number.isSafeInteger(seq)&&this.match&&['running','countdown'].includes(this.match.status)){
   const car=this.predictedField(time).find(c=>c.id===this.playerId);
   if(car)anchor=car;
  }
  const prior=this.controls.at(-1)?.input??anchor?.drive??neutralInput;
  this.checkpoint=null;
  return {time,seq,anchor,prior};
 }
 setInput(input,time,seq){
  this.controls.push({...this.inputAnchor(time,seq),input:{...input}});
  while(this.controls.length>1&&this.controls[1].time<=time-historyMs)this.controls.shift();
 }
 // Replay just the difference caused by outstanding keys. Both paths start
 // at the very same pose on the key-down frame, so a later snapshot can
 // still correct a real position error or an impact unrelated to the input.
 restorePendingMotion(car,tick){
  const applied=car.appliedSeq??car.seq??0;
  const pending=this.controls.filter(change=>change.time<tick&&change.seq>applied);
  const first=pending[0];
  const window=Math.max(500,tick-(this.match.settledAt??tick)+tickMs);
  if(!first?.anchor||tick-first.time>window||car.finished!=null||car.wallContact||
     first.anchor.finished!=null||first.anchor.wallContact||car.airborneUntil>=first.time||
     (car.recoveredAt??0)!==(first.anchor.recoveredAt??0)||
     (car.impactAt>0&&car.impactAt>=first.time)||
     (first.anchor.impactAt>0&&first.time-first.anchor.impactAt<=tickMs)||Math.abs(first.anchor.impactYawRate||0)>.02)return;
  const requested=copyCar(first.anchor),held=copyCar(first.anchor);
  const nearby=this.match.cars.filter(c=>c.id!==car.id);
  const requestedField=[requested,...nearby.map(copyCar)],heldField=[held,...nearby.map(copyCar)];
  const go=car.goAt??-Infinity;
  let at=first.time,edge=0,input=first.prior;
  while(at<tick){
   while(edge<pending.length&&pending[edge].time<=at){
    const change=pending[edge++];
    input=change.input;
    applyControls(requested,input,requestedField,this.course,at,go);
   }
   const tickEnd=tick-(Math.ceil((tick-at)/tickMs)-1)*tickMs;
   const next=Math.min(tickEnd,pending[edge]?.time??Infinity,at<go?go:Infinity);
   if(at>=go){
    const dt=(next-at)/1000;
    driveItemKart(requested,input,requestedField,this.course,dt,next);
    driveItemKart(held,first.prior,heldField,this.course,dt,next);
    if(requested.wallContact||held.wallContact)return;
   }
   at=next;
  }
  car.distance+=requested.distance-held.distance;
  car.lane+=requested.lane-held.lane;
  car.travelHeading=travelHeading(car)+angleDelta(requested.travelHeading,held.travelHeading);
  car.heading+=angleDelta(requested.heading,held.heading);
  car.steering=clamp((car.steering??0)+requested.steering-held.steering,-1,1);
  setVelocity(car,signedKartSpeed(car)+signedKartSpeed(requested)-signedKartSpeed(held));
  if(car.recoveryEnabled)car.reverseHeld=Math.max(0,(car.reverseHeld??0)+(requested.reverseHeld??0)-(held.reverseHeld??0));
  const edgeLimit=kartLaneLimit(this.course,car.heading);
  car.lane=clamp(car.lane,-edgeLimit,edgeLimit);
 }
 // Keep complete physics ticks for this snapshot. A render between ticks works
 // on a disposable copy: a partial frame can neither change a later impulse
 // nor apply it twice. Input changes invalidate the checkpoint for replay.
 beginPrediction(){
  const cars=this.match.cars.map(copyCar);
  for(const car of cars){
   // Until a crossing is settled, remove the kart from both contact passes
   // while leaving its public finish time in the hands of the race official.
   if(car.crossedLine&&car.finished==null)car.finished=car.finishRoll?.at??this.match.time;
  }
  const local=cars.find(car=>car.id===this.playerId);
  const releaseAt=local?.driveUntil??this.match.time+2500;
  const state={at:this.match.time,cars,local,input:local?.drive??neutralInput,control:0,releaseAt};
  if(!local||local.finished!=null)return state;
  this.restorePendingMotion(local,state.at);
  while(state.control<this.controls.length&&this.controls[state.control].time<state.at){
   const change=this.controls[state.control++];
   const replay=change.seq==null?(state.control===this.controls.length||this.controls[state.control].time>=state.at):change.seq>(local.appliedSeq??local.seq??0);
   if(replay){
    state.input=change.input;
    applyControls(local,state.input,cars,this.course,change.time,local.goAt??-Infinity);
    if(local.driveUntil!=null)state.releaseAt=Math.max(state.releaseAt,change.time+1600);
   }
  }
  return state;
 }
 applyCurrentInputs(state,go){
  const {local,cars}=state;
  while(state.control<this.controls.length&&this.controls[state.control].time<=state.at){
   const change=this.controls[state.control++];
   if(!local)continue;
   if(change.seq!=null&&change.time<=this.match.time&&change.seq<=(local.appliedSeq??local.seq??0))continue;
   state.input=change.input;
   applyControls(local,state.input,cars,this.course,change.time,local.goAt??go);
   if(local.driveUntil!=null)state.releaseAt=Math.max(state.releaseAt,change.time+1600);
  }
  if(local?.itemHeld&&state.at>=state.releaseAt)applyItemControl(local,false,cars,this.course,state.at,true);
 }
 advanceField(state,end){
  const start=this.match.time;
  const go=this.match.status==='countdown'?this.match.phaseEndsAt:-Infinity;
  const cutoff=this.match.status==='running'?this.match.phaseEndsAt:Infinity;
  const {local,cars}=state;
  this.applyCurrentInputs(state,go);
  resolveItemImpacts(cars,state.at);
  while(state.at<end){
   const tickEnd=start+(Math.floor((state.at-start)/tickMs)+1)*tickMs;
   let next=Math.min(end,tickEnd,this.controls[state.control]?.time??Infinity,
    state.at<go?go:Infinity,state.at<cutoff?cutoff:Infinity,
    state.at<state.releaseAt?state.releaseAt:Infinity);
   for(const car of cars)if(car.missileTargetId&&car.missileAt>state.at)next=Math.min(next,car.missileAt);
   for(const car of cars)advanceFinishRoll(car,this.course,next);
   if(state.at>=go&&state.at<cutoff){
    const dt=(next-state.at)/1000,starts=captureContactStarts(cars);
    for(const car of cars){
     if(car.finished!=null||car.retired)continue;
     if(car===local)driveItemKart(car,state.at<state.releaseAt?state.input:neutralInput,cars,this.course,dt,next);
     else if(car.drive||car.airborneUntil>state.at||car.magnetUntil>state.at||state.at>=start+2000){
      // Only the applied input is known. Retire an unconfirmed turn after one
      // polling interval; a dropped packet cannot hold a remote wheel forever.
      const drive=state.at<start+500&&car.drive?car.drive:neutralInput;
      driveItemKart(car,drive,cars,this.course,dt,next);
     }else{
      // Older snapshots have no public control sample. Carry their last
      // known velocity and any bumper impulse forward on the same clock.
      const forwardMs=Math.max(0,Math.min(next,start+2000)-state.at);
      car.distance+=progressSpeed(car,this.course)*forwardMs/1000;
      const sideMs=Math.max(0,Math.min(next,Math.max(start,car.impactAt||0)+350)-state.at);
      const edge=kartLaneLimit(this.course,car.heading);
      car.lane=clamp(car.lane+lateralSpeed(car)*sideMs/1000,-edge,edge);
     }
    }
    resolveKartContacts(cars,starts,this.course,tickEnd,dt);
    if(local&&Number.isInteger(this.match.itemSeed)){
     const index=cars.indexOf(local);
     collectItem(local,starts[index],this.course,this.match.itemSeed,next,cars);
    }
    if(local?.itemArmed)refreshItemAim(local,cars,this.course,next);
    const finish=this.finishDistance;
    for(const car of cars){
     if(car.finished==null&&car.distance>=finish){
      // Coast immediately on screen. Only the server publishes a finish time.
      car.crossedLine=true;car.finished=next;
      startFinishRoll(car,this.course,next);
     }
    }
   }
   if(next>=cutoff){
    for(const car of cars)if(car.finished==null){car.retired=true;car.speed=0;}
   }
   state.at=next;
   this.applyCurrentInputs(state,go);
   resolveItemImpacts(cars,state.at);
  }
 }
 predictedField(time){
  if(!this.checkpoint||time<this.checkpoint.at)this.checkpoint=this.beginPrediction();
  const start=this.match.time,end=clamp(time,start,start+10000);
  const whole=start+Math.floor((end-start)/tickMs)*tickMs;
  this.advanceField(this.checkpoint,whole);
  const cars=this.checkpoint.cars.map(copyCar);
  const partial={...this.checkpoint,cars,local:cars.find(car=>car.id===this.playerId)};
  this.advanceField(partial,end);
  return cars;
 }
 sampleRemote(car,target){
  if(car.finished!=null&&target>=car.finished)return {...car};
  let left=null,right=null;
  for(const sample of this.samples){
   const pose=sample.byId.get(car.id);
   // The recovery action places this kart on a new racing line instantly.
   // Interpolating from before the reset would show it crossing intervening cars.
   if(!pose||(pose.recoveredAt??0)!==(car.recoveredAt??0))continue;
   if(sample.time<=target)left={time:sample.time,pose};
   else {right={time:sample.time,pose};break;}
  }
  if(!left)return {...car,...right?.pose};
  const a=left.pose;
  if(!right){
   const seconds=Math.min(2,Math.max(0,(target-left.time)/1000));
   const side=lateralSpeed(a)*Math.min(.35,seconds),edge=kartLaneLimit(this.course,a.heading);
   return {...car,travelHeading:travelHeading(a),distance:Math.min(this.finishDistance,a.distance+progressSpeed(a,this.course)*seconds),lane:clamp(a.lane+side,-edge,edge)};
  }
  const b=right.pose,end=b.finished??right.time;
  if(end<=left.time)return {...b};
  const seconds=(end-left.time)/1000,t=clamp((target-left.time)/(end-left.time),0,1);
  // Cubic Hermite uses each sample's forward velocity. Limit the tangents at
  // sharp speed changes so interpolation cannot run backwards or overshoot.
  const distance=b.distance-a.distance;
  const direction=Math.sign(distance),span=Math.abs(distance);
  const first=clamp(direction*progressSpeed(a,this.course)*seconds,0,3*span);
  const last=clamp(direction*progressSpeed(b,this.course)*seconds,0,3*span-first);
  const v0=direction*first,v1=direction*last;
  const travel=t*t*(3-2*t)*distance+t*(1-t)*((1-t)*v0-t*v1);
  const pose={...car,finished:a.finished,distance:a.distance+travel,lane:a.lane+(b.lane-a.lane)*t,
   heading:a.heading+angleDelta(b.heading,a.heading)*t,travelHeading:travelHeading(a)+angleDelta(travelHeading(b),travelHeading(a))*t};
  setVelocity(pose,signedKartSpeed(a)+(signedKartSpeed(b)-signedKartSpeed(a))*t);
  return pose;
 }
 poses(time){
  if(this.match.status!=='running'&&!(this.match.status==='countdown'&&time>=this.match.phaseEndsAt)){
   return this.match.cars.map(copyCar);
  }
  const cars=this.predictedField(time);
  const driver=cars.find(car=>car.id===this.playerId);
  return cars.map((pose,index)=>{
   const source=this.match.cars[index];
   if(pose.id===this.playerId||pose.retired||source.finishRoll||source.crossedLine||pose.airborneUntil>time||
      pose.id===driver?.aimId||pose.id===driver?.magnetId||pose.id===driver?.missileTargetId)return pose;
   const gap=driver?lapGap(pose.distance,driver.distance,this.course.length):Infinity;
   // At racing speed, a quarter-second of buffering can hide a nearby bumper.
   // Show approaching cars on the driver's clock with enough time to react.
   const speed=Math.max(pose.speed,driver?.speed??0);
   const liveDistance=Math.max(25,speed*.65);
   if(gap<=liveDistance||this.match.status==='countdown')return pose;
   const mix=1-clamp((gap-liveDistance)/Math.max(45,speed*.85),0,1);
   const buffered=this.sampleRemote(source,time-remoteDelay*(1-mix));
   if(!mix||buffered.finished!=null||source.finished!=null)return buffered;
   for(const key of ['distance','lane']){
    buffered[key]+=(pose[key]-buffered[key])*mix;
   }
   setVelocity(buffered,signedKartSpeed(buffered)+(signedKartSpeed(pose)-signedKartSpeed(buffered))*mix);
   for(const key of ['heading','travelHeading']){
    buffered[key]+=angleDelta(pose[key],buffered[key])*mix;
   }
   return buffered;
  });
 }
 receive(match,playerId,time){
  if(this.match&&(match.time<this.match.time||(match.time===this.match.time&&match.now<this.match.now)))return;
  const predictedStart=this.match?.status==='countdown'&&time>=this.match.phaseEndsAt;
  const continuous=(this.match?.status==='running'||predictedStart)&&match.status==='running'&&time-this.frameAt<historyMs;
  const before=continuous?new Map(this.frame(time).map(c=>[c.id,c])):new Map();
  if(!continuous)this.samples=[];
  this.checkpoint=null;
  this.match=match;this.playerId=playerId;
  if(this.samples.at(-1)?.time===match.time)this.samples.pop();
  this.samples.push({time:match.time,byId:new Map(match.cars.map(c=>[c.id,c]))});
  while(this.samples.length>2&&this.samples[1].time<=match.time-historyMs)this.samples.shift();
  this.errors.clear();this.previous=before;this.frameAt=time;
  for(const [index,pose] of this.poses(time).entries()){
   const old=before.get(pose.id);
   if(!old)continue;
   const distance=old.distance-pose.distance,lane=old.lane-pose.lane;
   const wall=match.cars[index].wallContact;
   // A kart stopped at a confirmed barrier must be drawn at that barrier.
   // A large correction or recovery also starts a new visual contact sweep.
   if((pose.recoveredAt??0)>(old.recoveredAt??0)||
      pose.id===playerId&&(Math.abs(distance)>6||Math.abs(lane)>2.5||
        wall&&(Math.abs(lane)>.35||Math.abs(distance)>1||Math.abs(angleDelta(old.heading,pose.heading))>.2))){
    this.previous.set(pose.id,pose);
    continue;
   }
   if((pose.finished!=null&&!pose.finishRoll)||(pose.airborneFrom??0)>(old.airborneFrom??0))continue;
   this.errors.set(pose.id,{distance,lane,
    heading:angleDelta(old.heading,pose.heading),travelHeading:angleDelta(travelHeading(old),travelHeading(pose)),speed:signedKartSpeed(old)-signedKartSpeed(pose)});
  }
 }
 frame(time){
  if(!this.match)return [];
  const dt=Math.max(0,(time-this.frameAt)/1000),fraction=1-Math.exp(-5*dt);
  this.frameAt=time;
  const cars=this.poses(time);
  for(const pose of cars){
   const error=this.errors.get(pose.id);
   if(error&&!pose.retired&&(pose.finished==null||pose.finishRoll)){
    // At speed, keep the camera moving forward. At rest, let an overshoot
    // settle back to the actual bumper instead of waiting for the next launch.
    const step=(2+pose.speed*.09)*dt;
    error.distance-=clamp(error.distance*fraction,-step,step);
    const reverse=Math.max(0,2-pose.speed)*dt,previousDistance=this.previous.get(pose.id)?.distance??-Infinity;
    const limit=pose.finishRoll?Infinity:this.finishDistance;
    const minDistance=signedKartSpeed(pose)<0?-Infinity:Math.min(previousDistance-reverse,limit);
    pose.distance=clamp(pose.distance+error.distance,minDistance,limit);
    pose.travelHeading=travelHeading(pose);
    // A late rival can be on the opposite side of a corner. Retire that
    // lateral error gradually instead of jerking across several lane widths.
    const lateralStep=Math.min(5.5,2+pose.speed*.12)*dt;
    error.lane-=clamp(error.lane*fraction,-lateralStep,lateralStep);
    pose.lane+=error.lane;
    for(const key of ['heading','travelHeading']){
     error[key]*=1-fraction;
     pose[key]+=error[key];
    }
    error.speed*=1-fraction;
    if(!pose.finishRoll)setVelocity(pose,signedKartSpeed(pose)+error.speed);
   }
   const edge=kartLaneLimit(this.course,pose.heading);
   pose.lane=clamp(pose.lane,-edge,edge);
   if(pose.airborneUntil>time)pose.speed=0;
  }
  if(this.match.status==='running'&&cars.length>1){
   const starts=captureContactStarts(cars.map(p=>this.previous.get(p.id)??p));
   const before=cars.map(p=>({distance:p.distance,lane:p.lane}));
   if(resolveKartContacts(cars,starts,this.course,time,Math.min(.05,dt),true)){
    // Reconciliation can momentarily put two solid bodies back together.
    // Keep this displacement in the correction so each frame starts on the
    // same side of the other body until the authoritative paths separate.
    for(const [index,pose] of cars.entries()){
     const ds=pose.distance-before[index].distance,dl=pose.lane-before[index].lane;
     if(Math.abs(ds)+Math.abs(dl)<1e-6)continue;
     const error=this.errors.get(pose.id)??{distance:0,lane:0,heading:0,travelHeading:0,speed:0};
     error.distance+=ds;error.lane+=dl;this.errors.set(pose.id,error);
    }
   }
  }
  for(const pose of cars){
   if(pose.crossedLine)pose.finished=null;
   this.previous.set(pose.id,pose);
  }
  return cars;
 }
}
