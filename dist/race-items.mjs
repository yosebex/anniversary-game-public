// Shared by live rooms and their local prediction. All times are room milliseconds.
import {activateBoost,clamp,curveAt,driveKart,kartBodyWidth,kartLaneLimit,progressSpeed,raceOrder} from './kart-rules.mjs?v=race-recovery-1';
import {trackGap} from './kart-contacts.mjs?v=race-recovery-1';

export const lockMs=90;
export const lockGraceMs=950;
const acquisitionGraceMs=200;
const acquireCone=.50, holdCone=.70, graceCone=1.13, targetRange=125;
export const demonDurationMs=2500;
const items=['boost','missile','magnet','cannon','shield'];
const supportItems=['shield','magnet','boost'];
const rowsByCourse=new WeakMap();
const isAimed=item=>item==='missile'||item==='magnet';
const airborneMs=1050;
const leaderStrikeFlightMs=1500,leaderStrikeRecoveryMs=10000;
export function freshItemState(){
  return {item:null,reserveItem:null,itemHeld:false,itemArmed:false,aimId:null,aimSince:0,aimSeenAt:0,aimLocked:false,lastBoxPass:-1,shieldUntil:0,reversedUntil:0,
    airborneFrom:0,airborneUntil:0,magnetId:null,magnetUntil:0,missileTargetId:null,missileItem:null,missileFrom:0,missileAt:0,leaderStrikeProtectedUntil:0,itemEvent:null,boxPickup:null};
}
export function itemBoxRows(course){
  if(!rowsByCourse.has(course)){
    const lanes=[-.67,-.335,0,.335,.67].map(x=>x*course.halfWidth);
    rowsByCourse.set(course,Array.from({length:8},(_,i)=>({distance:(i+.56)*course.length/8,lanes})));
  }
  return rowsByCourse.get(course);
}
export function nextBox(car,course){
  const rows=itemBoxRows(course),spacing=course.length/rows.length;
  const pass=Math.max(0,Math.floor(car.distance/spacing-.56)+1);
  const row=rows[pass%rows.length];
  return {pass,distance:Math.floor(pass/rows.length)*course.length+row.distance,lanes:row.lanes};
}
function report(car,kind,item,targetId,at){
  car.itemEvent={kind,item,targetId,at};
}
export function collectItem(car,start,course,seed,now,cars){
  if(car.reserveItem||car.retired||car.finished!=null||car.airborneUntil>now||car.distance<=start.distance)return;
  const {pass,distance,lanes}=nextBox(start,course);
  if(pass<=car.lastBoxPass||distance>car.distance)return;
  car.lastBoxPass=pass;
  const fraction=(distance-start.distance)/(car.distance-start.distance);
  const lane=start.lane+(car.lane-start.lane)*fraction;
  let box=0;
  for(let i=1;i<lanes.length;i++){
    if(Math.abs(lanes[i]-lane)<Math.abs(lanes[box]-lane))box=i;
  }
  if(Math.abs(lanes[box]-lane)>kartBodyWidth/2+.76)return;
  // Roll once per seat, row and lap. Projecting a room cannot change its rolls.
  let roll=seed^Math.imul(pass+1,0x45d9f3b)^Math.imul((car.grid||0)+1,0x5bd1e995)^Math.imul(box+1,0x27d4eb2d);
  roll=Math.imul(roll^(roll>>>16),0x45d9f3b);
  const value=(roll^(roll>>>16))>>>0;
  let item=!car.individualItems&&value%200<3?'demon':items[Math.floor(value/200)%items.length];
  if(car.individualItems&&car.itemFieldSize>3&&(item==='missile'||item==='cannon')){
    // Keep offensive draws per row at the three-car baseline across the whole field.
    // Derive independent bits from this pickup so client prediction consumes no extra RNG state.
    const rollAttack=(Math.imul(value^0x39bc743d,0x27d4eb2d)>>>0)/0x100000000;
    if(rollAttack>3/car.itemFieldSize)item=supportItems[Math.floor(value/65536)%supportItems.length];
  }
  if(car.leaderStrikeEnabled&&cars&&item!=='demon'){
    const draw=(Math.imul(value^0x7a12db3f,0x85ebca6b)>>>0)/0x100000000;
    if(draw<.08){
      const field=raceOrder(cars.filter(other=>!other.retired));
      const trailers=Math.floor(field.length/2);
      // Share a small drop budget among the trailing half, including in a two-kart duel.
      if(trailers>0&&draw<.24/trailers&&field.slice(-trailers).includes(car)&&
        !field.some(other=>other.finished!=null||other.crossedLine)&&canAttack(car,field[0]))item='leaderStrike';
    }
  }
  const slot=car.item?'reserveItem':'item';
  car[slot]=item;
  car.boxPickup={pass,laneIndex:box,at:now,item,slot};
  report(car,'pickup',item,null,now);
}
export function swapRaceItems(car){
  if(car.finished==null&&car.item&&car.reserveItem&&!car.itemArmed){
    const front=car.item;
    car.item=car.reserveItem;
    car.reserveItem=front;
  }
}
function consumeItem(car){
  car.item=car.reserveItem??null;
  car.reserveItem=null;
}
function clearAim(car){car.aimId=null;car.aimSince=0;car.aimSeenAt=0;car.aimLocked=false;}
const canAttack=(source,target)=>source.id!==target.id&&(source.individualItems||target.team!==source.team);
export function leaderStrikeTarget(source,cars){
  const leader=raceOrder(cars.filter(car=>!car.retired))[0];
  if(!leader||leader.finished!=null||leader.crossedLine||!canAttack(source,leader))return null;
  return leader;
}
const leaderProtected=(target,now)=>target.airborneUntil>now||target.leaderStrikeProtectedUntil>now;
function aimAngle(car,other,own,course,item,now){
  if(other.id===car.id||other.retired||other.finished!=null||other.airborneUntil>now||
    (item==='missile'&&!canAttack(car,other)))return null;
  const gap=trackGap(car.distance,other.distance,course.length);
  if(gap<1.2||gap>targetRange)return null;
  const target=course.sample(other.distance,other.lane),dx=target.x-own.x,dz=target.z-own.z;
  // Target along the same forward stretch of road. A short world-space
  // distance alone could select a kart on the other side of a hairpin.
  if(dx*Math.sin(own.yaw)+dz*Math.cos(own.yaw)<gap*.45)return null;
  const bearing=Math.atan2(dx,dz),nose=own.yaw-car.heading;
  if(Math.cos(bearing-nose)<=0)return null;
  // Following a turn on the same line should not require turning the wheel
  // away from the line. Give the sight a small lead along the road.
  const ahead=course.sample(other.distance,car.lane);
  const bend=Math.atan2(ahead.x-own.x,ahead.z-own.z)-own.yaw;
  const lead=clamp(Math.atan2(Math.sin(bend),Math.cos(bend)),-.16,.16);
  const offset=bearing-nose-lead;
  return {offset:Math.abs(Math.atan2(Math.sin(offset),Math.cos(offset))),gap};
}
export function targetForItem(car,cars,course,item=car.item,now=0){
  if(!isAimed(item))return null;
  const own=course.sample(car.distance,car.lane);
  let best=null,bestError=Infinity;
  for(const other of cars){
    const angle=aimAngle(car,other,own,course,item,now);
    if(!angle||angle.offset>acquireCone+Math.atan2(kartBodyWidth*.48,angle.gap))continue;
    if(car.bot&&(angle.gap>85||angle.offset>.24))continue;
    const error=angle.offset+angle.gap*.002;
    if(error<bestError){best=other;bestError=error;}
  }
  return best;
}
export function refreshItemAim(car,cars,course,now){
  if(!car.itemArmed||!isAimed(car.item)||car.airborneUntil>now){clearAim(car);return null;}
  const previous=car.aimId!=null?cars.find(other=>other.id===car.aimId):null;
  if(previous){
    const own=course.sample(car.distance,car.lane),angle=aimAngle(car,previous,own,course,car.item,now);
    if(angle){
      const cone=(car.aimLocked?holdCone:acquireCone)+Math.atan2(kartBodyWidth*.48,angle.gap);
      if(angle.offset<=cone){
        car.aimSeenAt=now;
        if(now-car.aimSince>=lockMs)car.aimLocked=true;
        return previous;
      }
      const grace=car.aimLocked?lockGraceMs:acquisitionGraceMs;
      if(angle.offset<=graceCone&&now-(car.aimSeenAt??car.aimSince)<=grace)return previous;
    }
  }
  clearAim(car);
  const target=targetForItem(car,cars,course,car.item,now);
  if(target){car.aimId=target.id;car.aimSince=now;car.aimSeenAt=now;}
  return target;
}
export function cannonTargets(car,cars,course,now){
  return cars.filter(other=>{
    if(!canAttack(car,other)||other.retired||other.finished!=null||other.airborneUntil>now)return false;
    const gap=trackGap(car.distance,other.distance,course.length);
    return gap>0&&gap<=40;
  });
}
function hit(target,attacker,item,now){
  if(target.shieldUntil>now){report(target,'blocked',item,attacker.id,now);return;}
  if(target.retired||target.finished!=null||target.airborneUntil>now)return;
  target.airborneFrom=now;target.airborneUntil=now+airborneMs;
  target.speed=0;target.boosted=0;target.boostKind=null;target.miniUntil=0;
  if(target.recoveryEnabled){target.reverseSpeed=0;target.reverseHeld=0;}
  target.magnetId=null;target.magnetUntil=0;target.impactYawRate=0;
  target.drifting=false;target.driftCharge=0;target.travelHeading=target.heading;
  target.itemArmed=false;clearAim(target);report(target,'hit',item,attacker.id,now);
}
export function resolveItemImpacts(cars,now){
  for(const source of cars){
    if(!source.missileTargetId||source.missileAt>now)continue;
    const target=cars.find(other=>other.id===source.missileTargetId);
    if(target&&target.finished==null&&!target.retired&&canAttack(source,target))hit(target,source,source.missileItem??'missile',source.missileAt);
    source.missileTargetId=null;source.missileItem=null;source.missileAt=0;source.missileFrom=0;
  }
}
export function applyItemControl(car,held,cars,course,now,cancel=false){
  if(cancel){car.itemHeld=false;car.itemArmed=false;clearAim(car);return;}
  if(car.itemHeld===held||car.finished!=null||car.retired)return;
  const item=car.item;
  if(held){
    car.itemHeld=true;
    if(!item||car.airborneUntil>now||((item==='missile'||item==='leaderStrike')&&car.missileAt>now))return;
    if(isAimed(item)){car.itemArmed=true;refreshItemAim(car,cars,course,now);return;}
    if(item==='leaderStrike'){
      const leader=leaderStrikeTarget(car,cars);
      if(!leader||leaderProtected(leader,now)){report(car,leader?'protected':'noTarget',item,leader?.id??null,now);return;}
      consumeItem(car);
      car.missileItem=item;car.missileTargetId=leader.id;car.missileFrom=now;car.missileAt=now+leaderStrikeFlightMs;
      leader.leaderStrikeProtectedUntil=car.missileAt+leaderStrikeRecoveryMs;
      report(car,item,item,leader.id,now);return;
    }
    consumeItem(car);
    if(item==='boost')activateBoost(car,'item',now);
    else if(item==='shield')car.shieldUntil=now+2600;
    else if(item==='cannon')for(const target of cannonTargets(car,cars,course,now))hit(target,car,item,now);
    else if(item==='demon'&&!car.individualItems){
      for(const target of cars){
        if(target.team===car.team||target.finished!=null||target.retired)continue;
        target.reversedUntil=now+demonDurationMs;
        report(target,'reversed',item,car.id,now);
      }
    }
    report(car,item,item,null,now);
    return;
  }
  const target=refreshItemAim(car,cars,course,now);
  const locked=target&&car.aimLocked;
  const armed=car.itemArmed;
  car.itemHeld=false;car.itemArmed=false;clearAim(car);
  if(!armed||!isAimed(item))return;
  consumeItem(car);
  if(!locked||car.airborneUntil>now){report(car,'miss',item,null,now);return;}
  if(item==='missile'){
    const gap=trackGap(car.distance,target.distance,course.length);
    car.missileItem=item;car.missileTargetId=target.id;car.missileFrom=now;
    car.missileAt=now+Math.round(clamp(145+gap*4.2,160,510));
  }else{
    car.magnetId=target.id;car.magnetUntil=now+2600;
  }
  report(car,item,item,target.id,now);
}
// The attraction travels along the course, including its bends. Limit the pull
// on approach to leave physical room for both bumpers, including across lap zero.
export function driveItemKart(car,input,cars,course,dt,now){
  if(car.finished!=null||car.retired||dt<=0)return;
  if(car.airborneUntil>now){car.speed=0;return 0;}
  if(car.airborneUntil>now-dt*1000)dt=(now-car.airborneUntil)/1000;
  const target=car.magnetUntil>now&&car.magnetId?cars.find(other=>other.id===car.magnetId&&other.finished==null&&!other.retired&&other.airborneUntil<=now):null;
  const gap=target?trackGap(car.distance,target.distance,course.length):0;
  if(!target||gap<2||gap>145||(gap<=5.4&&Math.abs(target.lane-car.lane)<1.1)){
    if(car.magnetId){car.magnetId=null;car.magnetUntil=0;if(target&&gap<=5.4)car.speed=Math.min(car.speed,target.speed);}
    const reverseFor=clamp((car.reversedUntil??0)-(now-dt*1000),0,dt*1000)/1000;
    if(reverseFor>0&&input.steer)driveKart(car,{...input,steer:-input.steer},course,reverseFor,now-dt*1000+reverseFor*1000);
    const regular=input.steer?dt-reverseFor:dt;
    if(regular>1e-8)driveKart(car,input,course,regular,now);
    return;
  }
  // Follow the target's rear bumper on the road, with bounded acceleration.
  // The HUD and collisions use the velocity of this movement, including pull.
  if(car.recoveryEnabled){car.reverseSpeed=0;car.reverseHeld=0;}
  const lateralError=target.lane-car.lane;
  const targetRate=progressSpeed(target,course);
  const curvature=curveAt(course,car.distance);
  const arcScale=Math.max(.55,1+curvature*car.lane);
  const desired=Math.max(0,targetRate+clamp((gap-4.5)*2.5,0,46))*arcScale;
  const endSpeed=car.speed+clamp(desired-car.speed,-160*dt,120*dt);
  const moved=Math.min(Math.max(0,gap-4.5),(car.speed+endSpeed)*.5*dt/arcScale);
  const side=Math.sign(lateralError)*Math.min(Math.abs(lateralError),Math.min(9,endSpeed*.45)*dt);
  car.distance+=moved;
  const courseAngle=Math.atan2(side,Math.max(.05,moved*arcScale));
  const change=clamp(courseAngle-car.heading,-2.25*dt,2.25*dt);
  car.heading+=change;car.travelHeading=courseAngle;car.drifting=false;car.driftCharge=0;
  const edge=kartLaneLimit(course,car.heading);
  const nextLane=clamp(car.lane+side,-edge,edge);
  car.speed=dt>0?Math.hypot(moved*arcScale,nextLane-car.lane)/dt:0;
  // When accelerating, carry the end-of-step velocity into the next interval.
  if(moved<gap-4.5&&endSpeed>0)car.speed=Math.hypot(endSpeed,(nextLane-car.lane)/dt);
  car.lane=nextLane;car.wallContact=false;
  if(gap-moved<=5.4&&Math.abs(target.lane-car.lane)<1.1){
    car.magnetId=null;car.magnetUntil=0;car.speed=Math.min(car.speed,target.speed);
  }
  return 0;
}
