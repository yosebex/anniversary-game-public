import {clamp,kartLaneLimit,lateralSpeed,progressSpeed} from './kart-rules.mjs?v=14';

export function startFinishRoll(car,course,now){
  // Slightly stagger braking so equally fast karts don't all stop on the same patch.
  car.finishRoll={
    at:now,duration:car.speed>0?2500+65*(car.grid??0):0,
    distance:car.distance,lane:car.lane,heading:car.heading,
    travelHeading:car.travelHeading??car.heading,
    speed:car.speed,forward:progressSpeed(car,course),side:lateralSpeed(car)
  };
  car.boosted=0;car.boostKind=null;
  car.drifting=false;car.driftCharge=0;car.steering=0;car.wallContact=false;
  car.itemArmed=false;car.itemHeld=false;car.aimLocked=false;car.aimId=null;
  car.magnetId=null;car.magnetUntil=0;
}

export function advanceFinishRoll(car,course,now){
  const roll=car.finishRoll;
  if(!roll)return;
  const elapsed=clamp(now-roll.at,0,roll.duration),progress=roll.duration?elapsed/roll.duration:1;
  const remaining=1-progress,seconds=elapsed/1000;
  const settle=clamp(elapsed/550,0,1);
  car.distance=roll.distance+roll.forward*seconds*(1-progress/2);
  car.speed=roll.speed*remaining;
  car.heading=roll.heading*(1-settle)**2;
  car.travelHeading=roll.travelHeading*(1-settle)**2;
  const edge=kartLaneLimit(course,car.heading);
  car.lane=clamp(roll.lane+roll.side*.275*(1-(1-settle)**2),-edge,edge);
}
