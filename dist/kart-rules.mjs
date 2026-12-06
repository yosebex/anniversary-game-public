// Shared by the race authority and the driver's local prediction. Distances are metres.
export const lapsPerRound=3;
export const normalRaceSpeed=216/3.6;
export const maxRaceSpeed=275/3.6;
export const brakeDeceleration=36;
export const maxReverseSpeed=6;
const reverseDelay=.25;
const driftSpeed=200/3.6;
const miniBoostSpeed=235/3.6,startBoostSpeed=255/3.6;
export const pointTable=Object.freeze([30,15,10,9,8,7,6,5,4,3,2,1]);
export const neutralInput=Object.freeze({gas:false,brake:false,steer:0,drift:false});
export const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
export const kartBodyWidth=1.9;
export const kartBodyArm=(3.85-kartBodyWidth)/2;
export function kartLaneLimit(course,heading=0){
  // The two rounded ends sweep farther sideways as the nose turns across
  // the road. Leave one centimetre between the physical body and the rail.
  return course.halfWidth-kartBodyWidth/2-.01-kartBodyArm*Math.abs(Math.sin(heading));
}

const curvatureTables=new WeakMap();
export function curveAt(course,distance){
  let table=curvatureTables.get(course);
  if(!table){
    const count=Math.ceil(course.length/4),step=course.length/count;
    const values=new Float32Array(count);
    for(let i=0;i<count;i++){
      const yaw=course.sample(i*step-2).yaw, ahead=course.sample(i*step+2).yaw;
      values[i]=Math.atan2(Math.sin(ahead-yaw),Math.cos(ahead-yaw))/4;
    }
    table={values,step};curvatureTables.set(course,table);
  }
  const f=((distance%course.length+course.length)%course.length)/table.step;
  const i=Math.floor(f)%table.values.length;
  return table.values[i]+(table.values[(i+1)%table.values.length]-table.values[i])*(f-Math.floor(f));
}
export function activateBoost(car,kind,now){
  const duration={start:1350,mini:680,item:2250}[kind];
  // A short throttle kick cannot downgrade an active launch or item boost.
  if(!duration)return;
  if(kind==='mini'&&car.boostKind!=='mini'&&car.boosted>now)return;
  if(now+duration<=(car.boosted||0))return;
  car.boostKind=kind;car.boosted=now+duration;
}
// Apply edges also on packet arrival. A pedal tap can fall entirely between two
// fixed physics ticks. Holding either key through the window is not a new tap.
export function driveEdges(car,input,now){
  if(car.finished!=null)return;
  if(car.recoveryEnabled&&(!input.brake||input.reverse!==true||input.gas||car.speed>0))car.reverseHeld=0;
  if(input.drift&&!car.shiftDown&&!car.launched&&Number.isFinite(car.goAt)&&now>=car.goAt-180&&now<=car.goAt+450){
    car.launched=true;
    activateBoost(car,'start',Math.max(now,car.goAt));
  }
  if(!input.drift&&car.shiftDown&&car.drifting){
    if(car.driftCharge>=.32)car.miniUntil=now+800;
    car.drifting=false;car.driftCharge=0;
  }
  if(input.gas&&!car.gasDown&&car.miniUntil>now){
    activateBoost(car,'mini',now);car.miniUntil=0;
  }
  car.gasDown=!!input.gas;car.shiftDown=!!input.drift;
}
// Radians per second at full lock. At motorway speed a little more yaw
// authority keeps corners reachable; braking still tightens the turning radius.
export function steeringRate(speed,drifting=false){
  const moving=Math.max(0,speed);
  const city=Math.min(moving,29),fast=clamp(moving-29,0,normalRaceSpeed-29);
  const rate=drifting?1.5-.0135*city+.005*fast:1.45-.0144*city+.0075*fast;
  return Math.min(moving*.24,rate)*(drifting?1.60:1);
}
// Integrate steering effort over the actual time interval. Using final wheel
// lock for a whole tick used to award different boosts for identical inputs.
function driftEffort(wheel,steer,endWheel,response,dt){
  const fullLock=1/1.16;
  let cursor=0,from=wheel,effort=0;
  const timeAt=angle=>-Math.log((steer-angle)/(steer-wheel))/response;
  function integrate(to,until){
    const elapsed=until-cursor;
    // Integral of wheel angle = target * elapsed - change in wheel / response.
    effort+=Math.abs((from+to)/2)>=fullLock?elapsed:
      Math.abs(steer*elapsed-(to-from)/response)*1.16;
    from=to;cursor=until;
  }
  const thresholds=wheel<endWheel?[-fullLock,0,fullLock]:[fullLock,0,-fullLock];
  for(const threshold of thresholds){
    if((threshold-from)*(threshold-endWheel)<0)integrate(threshold,timeAt(threshold));
  }
  integrate(endWheel,dt);
  return effort;
}
export function signedKartSpeed(car){
  return car.recoveryEnabled&&car.reverseSpeed>0?-car.reverseSpeed:car.speed;
}
export function lateralSpeed(car){
  return Math.sin(car.travelHeading??car.heading)*signedKartSpeed(car);
}
function limitSteering(nose,turn){
  // Limit the driver's extra lock towards a U-turn. A bend under the kart
  // must not force a stationary steering wheel to turn the nose with it.
  return turn>=0?Math.min(turn,Math.max(0,1.44-nose)):Math.max(turn,Math.min(0,-1.44-nose));
}
const tangentBefore={},tangentAfter={};
function roadYawChange(course,from,to){
  if(from===to)return 0;
  const before=course.sample(from,0,tangentBefore).yaw,after=course.sample(to,0,tangentAfter).yaw;
  const diff=after-before;
  return diff>Math.PI?diff-2*Math.PI:diff< -Math.PI?diff+2*Math.PI:diff;
}
function distanceSpeed(speed,angle,lane,curvature){
  // The outside of a bend is physically longer than the centre line.
  const scale=Math.max(.55,1+curvature*lane);
  if(speed<0)return speed*Math.cos(angle)/scale;
  return clamp(speed*Math.cos(angle)/scale,0,maxRaceSpeed);
}
export function progressSpeed(car,course){
  return distanceSpeed(signedKartSpeed(car),car.travelHeading??car.heading,car.lane,curveAt(course,car.distance));
}

// The nose and the velocity point in world directions. Store each relative to
// the road so positions still interpolate across laps and transmit compactly.
export function driveKart(car,input,course,dt,now){
  if(car.finished!=null||!(dt>0))return;
  driveEdges(car,input,now);
  if(car.recoveryEnabled){
    const backing=input.brake&&input.reverse===true&&!input.gas&&!(car.magnetUntil>now);
    // Split the exact stop out of the tick so a slow brake tap still only stops the kart.
    if(backing&&car.speed>0&&car.speed<brakeDeceleration*dt){
      const braking=car.speed/brakeDeceleration;
      dt-=braking;
      driveForward(car,input,course,braking,now-dt*1000);
      car.speed=0;
    }
    if((backing&&car.speed===0)||car.reverseSpeed>0){
      dt-=driveReverse(car,input,course,dt,now,backing);
      if(dt<=1e-9)return;
    }
  }
  driveForward(car,input,course,dt,now);
}
function driveReverse(car,input,course,dt,now,backing){
  const old=car.reverseSpeed||0;
  let wait=0;
  if(backing){
    const held=car.reverseHeld||0;
    wait=old?0:Math.min(dt,Math.max(0,reverseDelay-held));
    car.reverseHeld=Math.min(reverseDelay,held+dt);
  }
  const acceleration=backing?9:input.gas||car.boosted>now?-brakeDeceleration:-8;
  const moving=backing?dt-wait:Math.min(dt,old/-acceleration);
  if(moving<=0)return wait;
  car.reverseSpeed=clamp(old+acceleration*moving,0,maxReverseSpeed);
  car.speed=0;car.drifting=false;car.driftCharge=0;
  const ramp=Math.min(moving,Math.abs((car.reverseSpeed-old)/acceleration));
  const speed=((old+car.reverseSpeed)*.5*ramp+car.reverseSpeed*(moving-ramp))/moving;
  const steer=clamp(input.steer||0,-1,1),previousWheel=car.steering||0;
  const blend=-Math.expm1(-30*moving);
  car.steering=previousWheel+(steer-previousWheel)*blend;
  const meanWheel=steer+(previousWheel-steer)*blend/(30*moving);
  const turn=limitSteering(car.heading,-meanWheel*steeringRate(speed)*moving);
  const k=curveAt(course,car.distance);
  const first=distanceSpeed(-speed,car.heading,car.lane,k)*moving;
  const curvature=curveAt(course,car.distance+first*.5);
  const midHeading=car.heading+(turn+curvature*first)*.5;
  const lane=car.lane-speed*Math.sin(midHeading)*moving;
  const step=distanceSpeed(-speed,midHeading,(car.lane+lane)*.5,curvature)*moving;
  car.heading+=turn+roadYawChange(course,car.distance,car.distance+step);
  car.travelHeading=car.heading;
  car.distance+=step;
  const limit=kartLaneLimit(course,car.heading);
  car.lane=clamp(lane,-limit,limit);
  car.wallContact=Math.abs(lane)>=limit;
  if(car.wallContact&&lane*Math.sin(midHeading)<0)car.reverseSpeed*=Math.abs(Math.cos(midHeading));
  return wait+moving;
}
function driveForward(car,input,course,dt,now){
  // A slide can engage or leave at low speed during a single server step.
  // Resolve that transition and tyre recovery on the same short intervals
  // regardless of the display refresh rate. Straight-line driving stays cheap.
  const recovering=Math.abs(car.heading-(car.travelHeading??car.heading))>.05;
  const steps=input.drift||recovering?Math.max(1,Math.ceil(dt*100-1e-7)):1;
  const step=dt/steps;
  for(let i=1;i<=steps;i++)driveStep(car,input,course,step,now-(steps-i)*step*1000);
}
function driveStep(car,input,course,dt,now){
  const steer=clamp(input.steer||0,-1,1),wheel=car.steering||0;
  // Road steering takes up and unwinds quickly. A deliberate slide keeps the
  // slower steering response; both use the time integral of wheel lock.
  const response=input.drift?11:steer===0?36:30;
  const wheelBlend=-Math.expm1(-response*dt);
  car.steering=wheel+(steer-wheel)*wheelBlend;
  const meanWheel=steer+(wheel-steer)*wheelBlend/(response*dt);

  const nose=car.heading,travel=car.travelHeading??nose;
  const edge=kartLaneLimit(course,nose),side=Math.sign(car.lane);
  const touching=Math.abs(car.lane)>=edge-.02;
  const wallLoad=touching?Math.sin(Math.max(0,side*nose)):0;
  const drift=!!input.drift&&car.speed>=9&&(car.drifting||Math.abs(steer)>.20||Math.abs(wheel)>.20);
  car.drifting=drift;
  const magnet=car.magnetUntil>now;
  const boost=car.boosted>now;
  const boostSpeed=car.boostKind==='mini'?miniBoostSpeed:car.boostKind==='start'?startBoostSpeed:maxRaceSpeed;
  const zone=course.zoneAt?.(car.distance);
  const grade=course.hills?course.sample(car.distance).ty*(Math.cos(travel)):0;
  const slopeLimit=1-.58*Math.max(0,grade);
  const roadLimit=magnet?maxRaceSpeed:boost?boostSpeed:(drift?driftSpeed:normalRaceSpeed)*(zone?.speed??1)*slopeLimit;
  // A shallow scrape carries speed. The available drive along a rail falls
  // continuously to zero as the nose turns perpendicular to it.
  const alongWall=wallLoad>0?Math.max(0,Math.cos(nose)):1;
  const tangentSquared=alongWall*alongWall;
  const limit=Math.max(2.5*alongWall,roadLimit*tangentSquared*tangentSquared);
  const oldSpeed=car.speed;
  const powered=magnet||input.gas||boost;
  if(input.brake&&!magnet)car.speed=Math.max(0,oldSpeed-brakeDeceleration*dt);
  else if(oldSpeed>limit){
    const drag=7+18*wallLoad;
    const aboveLimit=Math.min(dt,(oldSpeed-limit)/drag);
    const coasting=powered?0:dt-aboveLimit;
    car.speed=Math.max(0,oldSpeed-drag*aboveLimit-4.8*coasting);
  }
  else if(powered)car.speed=Math.min(limit,oldSpeed+((magnet?52:boost?28:17.5*(zone?.acceleration??1))-grade*11)*dt);
  else car.speed=Math.max(0,oldSpeed-(4.8+grade*11)*dt);
  const speed=(oldSpeed+car.speed)*.5;

  // Integrate steering in world space. Tyres rotate the velocity towards the
  // nose; during a slide this takes longer and the rear steps out.
  // Driven wheels can pivot a nearly stopped kart away from a rail. The
  // low-speed steering aid never generates distance along the barrier.
  const pushingAway=touching&&input.gas&&!input.brake&&side*meanWheel<0&&side*nose>0;
  const steeringSpeed=pushingAway?Math.max(speed,car.recoveryEnabled?3:2.5):speed;
  const steeringTurn=limitSteering(nose,meanWheel*steeringRate(steeringSpeed,drift)*dt);
  let impactTurn=0;
  if(car.impactYawRate){
    const decay=-Math.expm1(-9*dt);
    impactTurn=car.impactYawRate*decay/9;
    car.impactYawRate*=1-decay;
    if(Math.abs(car.impactYawRate)<.005)car.impactYawRate=0;
  }
  const turn=steeringTurn+impactTurn;
  const surfaceGrip=zone?.grip??1;
  const grip=(drift?2.05:12)*surfaceGrip;
  const gripBlend=-Math.expm1(-grip*dt);
  // On asphalt the tyres carry most of the steering rotation directly into
  // the velocity. In a drift the body turns first and grip draws the velocity
  // around afterwards. Existing slip from a bump still decays over time.
  const laggingFraction=drift?1:.12+(1-surfaceGrip)*.92;
  const lag=gripBlend/(grip*dt);
  // Limit how fast the tyres pull a slide around on grip recovery. A driver
  // steering against the slide must still be able to reduce that rotation.
  const recovery=(nose-travel)*gripBlend+impactTurn*(1-lag);
  const steerVelocity=steeringTurn*(1-laggingFraction*lag);
  const gripLimit=2.25*surfaceGrip*dt;
  const velocityTurn=drift?recovery+steerVelocity:
    clamp(clamp(recovery,-gripLimit,gripLimit)+steerVelocity,-gripLimit,gripLimit);

  const k=curveAt(course,car.distance);
  const first=distanceSpeed(speed,travel,car.lane,k)*dt;
  const midBend=curveAt(course,car.distance+first*.5);
  // In sustained contact the wall supports the outward load throughout the
  // step. Don't integrate sideways and then lose more speed on larger ticks.
  const midTravel=travel+(velocityTurn+midBend*first)*.5;
  const nextLane=car.lane+speed*Math.sin(midTravel)*dt;
  const edgeAhead=kartLaneLimit(course,nose+turn+midBend*first);
  const supported=touching&&car.wallContact&&side*travel>=0&&side*nextLane>=edgeAhead;
  const meanLane=(car.lane+clamp(nextLane,-edgeAhead,edgeAhead))*.5;
  const step=distanceSpeed(speed,supported?0:midTravel,meanLane,midBend)*dt;
  // Positive sample yaw points left, while our lateral axis points right.
  // Subtracting the road's physical turn retains the unsteered world direction.
  const relativeTurn=roadYawChange(course,car.distance,car.distance+step);
  car.heading=nose+turn+relativeTurn;
  car.travelHeading=travel+velocityTurn+relativeTurn;
  const nextEdge=kartLaneLimit(course,car.heading);
  car.lane=clamp(nextLane,-nextEdge,nextEdge);
  car.distance+=step;

  // The barrier removes the component into it. The nose stays where the
  // driver pointed it, so a throttle-only kart scrubs along the outside
  // until the driver steers away. A glancing touch carries its momentum.
  const wall=Math.abs(nextLane)>=nextEdge;
  if(wall){
    const normal=Math.sign(nextLane),penetration=normal*car.travelHeading;
    if(penetration>0){
      const impact=car.speed*Math.sin(penetration);
      if(!car.wallContact){
        car.speed*=Math.max(0,Math.cos(penetration));
        if(impact>3&&now-(car.impactAt||0)>=500)car.impactAt=now;
      }
      // Turning changes how far the nose reaches. Carry the allowed sideways
      // speed as the body rotates along the rail, instead of bouncing between
      // contact and free flight on successive frames.
      const edgeSpeed=(nextEdge-edge)/dt;
      car.travelHeading=normal*Math.asin(clamp(edgeSpeed/Math.max(car.speed,.01),-.99,Math.sin(penetration)));
    }
  }
  car.wallContact=wall||(car.wallContact&&side*car.heading>0&&Math.abs(car.lane)>=nextEdge-.02);
  if(!drift){car.driftCharge=0;return;}
  const effort=wall||wallLoad>0?0:driftEffort(wheel,steer,car.steering,response,dt)*Math.min(1,speed/19);
  car.driftCharge=Math.min(2,(car.driftCharge||0)+effort);
}
export function raceOrder(cars){
  return [...cars].sort((a,b)=>(a.finished??Infinity)-(b.finished??Infinity)||b.distance-a.distance||a.grid-b.grid);
}
