import {clamp,curveAt,kartBodyArm,kartBodyWidth,kartLaneLimit,lateralSpeed,maxRaceSpeed,maxReverseSpeed,signedKartSpeed} from './kart-rules.mjs?v=race-recovery-1';

// Signed physical gap, so a leader catching a lapped racer sees them too.
export function trackGap(a,b,length){
  const gap=(b-a)%length;
  return gap>length/2?gap-length:gap< -length/2?gap+length:gap;
}
// A capsule follows the nose into a slide: 3.85 m bumper to bumper, 1.90 m across.
const bodyLength=2*kartBodyArm+kartBodyWidth;
function recordImpact(a,b,strength,now){
  if(strength<2.1)return;
  if(now-(a.impactAt??0)>=500)a.impactAt=now;
  if(now-(b.impactAt??0)>=500)b.impactAt=now;
}
function contactPlane(dx,dy,a,b){
  let gap=-Infinity,nx=0,ny=0;
  function axis(x,y){
    const distance=dx*x+dy*y;
    const radius=kartBodyWidth+kartBodyArm*(Math.abs(a.x*x+a.y*y)+Math.abs(b.x*x+b.y*y));
    const clearance=Math.abs(distance)-radius;
    if(clearance>gap){
      const sign=distance<0?-1:1;
      gap=clearance;nx=x*sign;ny=y*sign;
    }
  }
  // A closest feature is either the side of a centre segment or two round caps.
  axis(-a.y,a.x);axis(-b.y,b.x);
  for(const endA of [-kartBodyArm,kartBodyArm]){
    for(const endB of [-kartBodyArm,kartBodyArm]){
      const x=dx+b.x*endB-a.x*endA,y=dy+b.y*endB-a.y*endA;
      const length=Math.hypot(x,y);
      if(length>1e-6)axis(x/length,y/length);
    }
  }
  // Collinear, overlapping centre segments can have coincident end caps.
  axis(a.x,a.y);axis(b.x,b.y);
  return {gap,nx,ny};
}
function pushVelocity(car,forward,side,lever,course){
  const previous=car.travelHeading??car.heading;
  const longitudinal=signedKartSpeed(car)*Math.cos(previous)+forward;
  const reversing=car.recoveryEnabled&&longitudinal<0;
  const x=reversing?longitudinal:Math.max(0,longitudinal);
  const y=lateralSpeed(car)+side;
  const speed=Math.hypot(x,y);
  car.speed=reversing?0:Math.min(maxRaceSpeed,speed);
  if(car.recoveryEnabled)car.reverseSpeed=reversing?Math.min(maxReverseSpeed,speed):0;
  const angle=clamp(reversing?Math.atan2(-y,-x):Math.atan2(y,x),-1.38,1.38);
  // The side force on the nose and on the tail turns the body in opposite
  // directions. A centred impact changes its velocity without steering it.
  const cross=side*Math.cos(car.heading)-forward*Math.sin(car.heading);
  car.impactYawRate=clamp((car.impactYawRate||0)+.28*lever*cross,-.9,.9);
  car.travelHeading=angle;
  // A kart pinned to a rail cannot take additional velocity into it.
  const limit=kartLaneLimit(course,car.heading);
  if(Math.abs(car.lane)>=limit){
    const edge=Math.sign(car.lane);
    car.lane=edge*limit;
    if(edge*y>0){
      if(reversing)car.reverseSpeed=Math.min(maxReverseSpeed,-x);
      else car.speed=Math.min(maxRaceSpeed,x);
      car.travelHeading=0;
    }
    car.wallContact=true;
  }
}
// Track distance follows the centre line. At an inside rail the same span
// can be over a metre shorter than it looks in lap coordinates.
function worldBody(car,course){
  const p=course.sample(car.distance,car.lane),yaw=p.yaw||0;
  const fx=Math.cos(yaw),fy=Math.sin(yaw),rx=p.rightZ??fy,ry=p.rightX??-fx;
  const ct=car.heading==null?car.x:Math.cos(car.heading);
  const st=car.heading==null?car.y:Math.sin(car.heading);
  return {x:fx*ct+rx*st,y:fy*ct+ry*st,fx,fy,rx,ry,wx:p.z,wy:p.x};
}
function displacement(a,b,roadGap,laneGap){
  // A bare, straight course fixture only supplies yaw.
  return a.wx==null?{dx:roadGap,dy:-laneGap}:{dx:b.wx-a.wx,dy:b.wy-a.wy};
}
// Even with clear endpoints, a boosted kart can travel through a rival in
// 50 ms. Advance along the relative path by the measured clearance. The
// motion bound includes rotation of both rounded noses.
function sweptContact(oldA,oldB,endA,endB,oldDelta,dx,dy){
  const vx=dx-oldDelta.dx,vy=dy-oldDelta.dy,travel=Math.hypot(vx,vy);
  const turnA=Math.atan2(oldA.x*endA.y-oldA.y*endA.x,oldA.x*endA.x+oldA.y*endA.y);
  const turnB=Math.atan2(oldB.x*endB.y-oldB.y*endB.x,oldB.x*endB.x+oldB.y*endB.y);
  const spin=kartBodyArm*(Math.abs(turnA)+Math.abs(turnB));
  if(travel+spin<1e-6)return;
  const nearest=travel?clamp(-(oldDelta.dx*vx+oldDelta.dy*vy)/(travel*travel),0,1):0;
  if(Math.hypot(oldDelta.dx+nearest*vx,oldDelta.dy+nearest*vy)>=bodyLength)return;
  const angleA=Math.atan2(oldA.y,oldA.x),angleB=Math.atan2(oldB.y,oldB.x);
  let t=0;
  for(let i=0;i<28&&t<=1;i++){
    const ra=angleA+turnA*t,rb=angleB+turnB*t;
    const plane=contactPlane(oldDelta.dx+vx*t,oldDelta.dy+vy*t,
      {x:Math.cos(ra),y:Math.sin(ra)},{x:Math.cos(rb),y:Math.sin(rb)});
    if(plane.gap<1e-5){
      if(t===0&&vx*plane.nx+vy*plane.ny>=0)return;
      return plane;
    }
    const closing=spin-vx*plane.nx-vy*plane.ny;
    if(closing<=0)return;
    t+=plane.gap/closing;
  }
}
function resolveContact(a,b,startA,startB,course,now,maxStep,positionOnly,sweep){
  const roadGap=trackGap(a.distance,b.distance,course.length),laneGap=b.lane-a.lane;
  const startRoad=trackGap(startA.distance,startB.distance,course.length),startLane=startB.lane-startA.lane;
  const alongLimit=bodyLength/.55+.25,sideLimit=bodyLength+.25;
  if(roadGap>alongLimit&&startRoad>alongLimit||roadGap< -alongLimit&&startRoad< -alongLimit||
      laneGap>sideLimit&&startLane>sideLimit||laneGap< -sideLimit&&startLane< -sideLimit)return;
  const endA=worldBody(a,course),endB=worldBody(b,course);
  const {dx,dy}=displacement(endA,endB,roadGap,laneGap);
  const endpoint=Math.hypot(dx,dy)<bodyLength?contactPlane(dx,dy,endA,endB):null;
  let plane=endpoint;
  if(sweep&&(Math.abs(roadGap-startRoad)>.35||Math.abs(laneGap-startLane)>.35)){
    const oldA=worldBody(startA,course),oldB=worldBody(startB,course);
    const delta=displacement(oldA,oldB,startRoad,startLane);
    const hit=sweptContact(oldA,oldB,endA,endB,delta,dx,dy);
    if(hit){
      const {nx,ny}=hit;
      const gap=dx*nx+dy*ny-kartBodyWidth-kartBodyArm*(Math.abs(nx*endA.x+ny*endA.y)+Math.abs(nx*endB.x+ny*endB.y));
      if(gap<0)plane={nx,ny,gap};
    }
  }
  if(!plane||plane.gap>=-1e-5)return;
  const {gap,nx,ny}=plane;
  const forwardA=nx*endA.fx+ny*endA.fy,sideA=nx*endA.rx+ny*endA.ry;
  const forwardB=nx*endB.fx+ny*endB.fy,sideB=nx*endB.rx+ny*endB.ry;
  const penetration=-gap;
  const limitA=kartLaneLimit(course,a.heading),limitB=kartLaneLimit(course,b.heading);
  // When the outside car is against the rail and the inside car is at top
  // speed, the outside car can still yield lengthwise and the inside one sideways.
  // Distribute the two components separately so neither constraint pins the pair.
  const across=penetration*(sideA+sideB)/2,along=penetration*(forwardA+forwardB)/2;
  const scaleA=Math.max(.55,1+curveAt(course,a.distance)*a.lane);
  const scaleB=Math.max(.55,1+curveAt(course,b.distance)*b.lane);
  const side=Math.sign(across),fore=Math.sign(along);
  const leftShift=Math.min(Math.abs(across)/2,Math.max(0,limitA+side*a.lane));
  const rightShift=Math.min(Math.abs(across)-leftShift,Math.max(0,limitB-side*b.lane));
  a.lane=clamp(a.lane-side*(Math.abs(across)-rightShift),-limitA,limitA);
  b.lane=clamp(b.lane+side*rightShift,-limitB,limitB);
  const roomA=fore<0?Math.max(0,startA.distance+maxStep-a.distance)*scaleA:Infinity;
  const roomB=fore>0?Math.max(0,startB.distance+maxStep-b.distance)*scaleB:Infinity;
  const stepA=Math.min(Math.abs(along)/2,roomA);
  const stepB=Math.min(Math.abs(along)-stepA,roomB);
  a.distance-=fore*(Math.abs(along)-stepB)/scaleA;b.distance+=fore*stepB/scaleB;
  if(positionOnly)return true;
  const approachA=signedKartSpeed(a)*Math.cos(a.travelHeading??a.heading)*forwardA+lateralSpeed(a)*sideA;
  const approachB=signedKartSpeed(b)*Math.cos(b.travelHeading??b.heading)*forwardB+lateralSpeed(b)*sideB;
  const closing=approachA-approachB;
  if(closing<=0)return true;
  // Equal masses share normal momentum. Tangential speed survives a scrape.
  const impulse=closing*.51;
  // The contact lies between the two centres on the overlapping section of
  // the rounded bodies. Keep the lever inside each central segment.
  const leverA=clamp((dx*endA.x+dy*endA.y)*.5,-kartBodyArm,kartBodyArm);
  const leverB=clamp(-(dx*endB.x+dy*endB.y)*.5,-kartBodyArm,kartBodyArm);
  pushVelocity(a,-impulse*forwardA,-impulse*sideA,leverA,course);
  pushVelocity(b,impulse*forwardB,impulse*sideB,leverB,course);
  recordImpact(a,b,closing,now);
  return true;
}
export function contactStart(car){
  return {distance:car.distance,lane:car.lane,x:Math.cos(car.heading),y:Math.sin(car.heading)};
}
export function captureContactStarts(cars){return cars.map(contactStart);}

// Supply the same stable roster and its pre-step poses. The final render pass
// may project positions back outside the bodies without applying another impulse.
export function resolveKartContacts(cars,starts,course,now,dtSeconds,positionOnly=false){
  const maxStep=maxRaceSpeed*dtSeconds;
  let contacted=false;
  // Revisit adjacent contacts when a third car is pushing on the group.
  for(let pass=0;pass<5;pass++){
    let touched=false;
    for(let i=0;i<cars.length;i++){
      const a=cars[i];if(a.finished!=null||a.retired||(a.airborneUntil||-Infinity)>=now)continue;
      for(let j=i+1;j<cars.length;j++){
        const b=cars[j];
        if(b.finished!=null||b.retired||(b.airborneUntil||-Infinity)>=now)continue;
        if(resolveContact(a,b,starts[i],starts[j],course,now,maxStep,positionOnly,pass===0&&!positionOnly))touched=true;
      }
    }
    if(!touched)break;
    contacted=true;
  }
  return contacted;
}
