import {createCourse,createSpeedCourse,racePracticeIndex,TRACKS} from '../dist/race-track-art.js';
import {RACE_MODELS,allowedRaceCharacters} from '../dist/race-styles.mjs';
import {brakeDeceleration,clamp,curveAt,driveEdges,kartBodyArm,kartLaneLimit,neutralInput,normalRaceSpeed,pointTable,raceOrder,steeringRate} from '../dist/kart-rules.mjs?v=14';
import {applyItemControl,cannonTargets,collectItem,driveItemKart,freshItemState,leaderStrikeTarget,lockMs,nextBox,refreshItemAim,resolveItemImpacts,swapRaceItems,targetForItem} from '../dist/race-items.mjs?v=leader-strike-1';
import {captureContactStarts,contactStart,resolveKartContacts,trackGap} from '../dist/kart-contacts.mjs';
import {advanceFinishRoll,startFinishRoll} from '../dist/race-finish.mjs?v=14';
import {canRecoverKart} from '../dist/race-recovery.mjs';

const tickMs=50,countdownMs=3000,finishGraceMs=10000,breakMs=5500;
const activeRoomGapMs=18000,emptyRoomTailMs=3000,inputWindowMs=500,controlTimeoutMs=1600;
export {inputWindowMs as raceInputWindowMs};
export const raceTrackChoices=TRACKS.map(({id,name})=>({id,name}));
export const defaultRaceTrackId=TRACKS[0].id;
export const validRaceTrackId=id=>raceTrackChoices.some(track=>track.id===id);
const courses=new Map();
function geometry(round){
  if(!courses.has(round))courses.set(round,createSpeedCourse(round));
  return courses.get(round);
}
const roundLimit=(course,lead=0)=>Math.ceil(Math.max(0,course.length*course.laps-lead)/(normalRaceSpeed*.50))*1000+10000;
// Full-mark times are 95% of the median solo-bot time on each three-lap circuit.
const recordTargetsMs={harbor:116000,orchard:116000,workshop:120000,glacier:119000,metro:122000};
const recordTimeLimit=target=>Math.round(target*1.6);
const botPace=variation=>normalRaceSpeed*(.93+.07*variation);
const colors=['#55c9ef','#fa9076','#ffbe50','#aec78b','#b392eb','#61d5ce'];
function roleOf(player){return player.host?'host':player.kind==='boss'?'nari':player.bot?'bot':'viewer';}
export function raceConfigFor(player){
  const role=roleOf(player), slot=Number(String(player.seat).split('-')[1])||0;
  const bot=player.bot&&role!=='nari';
  return {
    model:bot?RACE_MODELS[(slot+(player.team==='blue'?0:1))%RACE_MODELS.length].id:'curve',
    color:bot?colors[(slot+(player.team==='blue'?1:3))%colors.length]:colors[player.team==='blue'?0:1],
    character:role==='host'?'yomang':role==='nari'?'boss':bot?(player.team==='blue'?'bot':'bot-enemy'):'elder',
    ...player.raceConfig
  };
}
export function updateRaceConfig(player,data){
  const next=raceConfigFor(player);
  if('model' in data){
    if(!RACE_MODELS.some(model=>model.id===data.model))return false;
    next.model=data.model;
  }
  if('color' in data){
    if(typeof data.color!=='string'||!/^#[a-f0-9]{6}$/i.test(data.color))return false;
    next.color=data.color.toLowerCase();
  }
  if('character' in data){
    if(!allowedRaceCharacters(roleOf(player)).includes(data.character))return false;
    next.character=data.character;
  }
  if(!('character' in data)&&!player.raceConfig?.character)delete next.character;
  player.raceConfig=next;
  return true;
}
function random(match){
  match.seed=(Math.imul(match.seed,1664525)+1013904223)>>>0;
  return match.seed/4294967296;
}
function driver(player){
  return {id:player.id,seat:player.seat,team:player.team,name:player.name,bot:!!(player.bot||player.rehearsalBot||player.rehearsalDriver),...raceConfigFor(player)};
}

function speedState(goAt){
  return {...freshItemState(),leaderStrikeEnabled:true,boosted:0,boostKind:null,miniUntil:0,launched:false,goAt,finishRoll:null,impactAt:0,impactYawRate:0,
    driftCharge:0,drifting:false,steering:0,travelHeading:0,wallContact:false,drive:neutralInput,shiftDown:false,gasDown:false,controls:{...neutralInput},inputAt:0,
    aim:0,thinkAt:0,nextDriftAt:0,botDriftUntil:0,liftUntil:0,passSide:0,passUntil:0};
}
function beginRound(match,now){
  match.phaseAt=now;match.phaseEndsAt=now+countdownMs;match.status='countdown';
  match.itemSeed=match.seed>>>0;match.rulesVersion=5;match.firstFinishAt=null;
  const size=match.cars.length,headToHead=size===2;
  for(const [position,car] of match.cars.entries()){
    const grid=match.teamCounts
      ?(position+match.gridOffset+Math.floor(match.round*size/TRACKS.length))%size
      :(Number(car.seat.split('-')[1])*2+(car.team==='blue'?0:1)+match.gridOffset+match.round*5)%(headToHead?2:12);
    // Two independent lines; the row stagger leaves room to see the next turn.
    Object.assign(car,speedState(match.phaseEndsAt),{grid,pendingInputs:[],appliedSeq:car.seq,actionAt:0,scheduledAt:0,distance:headToHead?0:-Math.floor(grid/2)*5.7-(grid%2)*1.5,
      lane:(grid%2?1:-1)*2.45,heading:0,speed:0,finished:null,retired:!!car.withdrawn,
      pace:botPace(random(match)),launchDelay:40+random(match)*490});
  }
}
export function createRaceMatch(players,now,format,trackId=defaultRaceTrackId){
  const trackIndex=Math.max(0,TRACKS.findIndex(track=>track.id===trackId));
  return createSingleCourseMatch(players,now,format,trackIndex);
}
export function createRaceWarmup(players,now,format){
  return createSingleCourseMatch(players,now,format,racePracticeIndex);
}
function createSingleCourseMatch(players,now,format,trackIndex){
  const match={game:'racing',singleCourse:true,started:now,time:now,round:trackIndex,points:{blue:0,red:0},rounds:[],winner:null,
    seed:crypto.getRandomValues(new Uint32Array(1))[0],gridOffset:0,
    cars:players.map(player=>({...driver(player),score:0,seq:0,recoveryEnabled:true,recoveredAt:0}))};
  if(trackIndex===racePracticeIndex)match.warmup=true;
  if(format==='alliance'){
    if(!match.warmup)match.recordTargetMs=recordTargetsMs[TRACKS[trackIndex].id];
    match.teamCounts={blue:0,red:0};
    for(const car of match.cars){
      match.teamCounts[car.team]++;
      car.individualItems=true;
      car.itemFieldSize=players.length;
    }
  }
  match.gridOffset=Math.floor(random(match)*(match.teamCounts?match.cars.length:12));
  beginRound(match,now);
  return match;
}
export function syncRaceRoster(match,players){
  if(match?.game!=='racing'||match.status==='finished')return false;
  let changed=false;
  for(const car of match.cars){
    if(match.teamCounts){
      const member=players.find(p=>p.id===car.id);
      if(member?.inLobby&&!car.withdrawn){
        car.withdrawn=true;
        if(car.finished===null)retireCar(car);
        changed=true;
      }
      continue;
    }
    const member=players.find(p=>p.seat===car.seat);
    // A participant who returns early hands their seat to the same generic team bot.
    const player=member?.inLobby?{id:'reserve-'+car.seat,name:'봇 '+car.seat.split('-')[1],seat:car.seat,team:car.team,bot:true}:member;
    if(!player||car.id===player.id)continue;
    // Preserve the seat's inventory and incoming projectiles during handover.
    for(const other of match.cars){
      if(other.missileTargetId===car.id)other.missileTargetId=player.id;
      if(other.magnetId===car.id)other.magnetId=player.id;
      if(other.aimId===car.id)other.aimId=player.id;
    }
    Object.assign(car,driver(player),{itemHeld:false,itemArmed:false,aimId:null,aimSince:0,aimSeenAt:0,aimLocked:false,impactYawRate:0,seq:0,appliedSeq:0,pendingInputs:[],actionAt:0,scheduledAt:0,inputAt:0,gasDown:false,shiftDown:false,drifting:false,driftCharge:0,miniUntil:0,controls:{...neutralInput},drive:neutralInput});
    changed=true;
  }
  return changed;
}

function planLine(match,car,course,bend,now){
  const personality=(car.grid*5%11)/10-.5;
  const preferred=personality*course.halfWidth*.95;
  car.aim=clamp(preferred-bend*4,-course.halfWidth*.65,course.halfWidth*.65);
  if(!car.reserveItem){
    const row=nextBox(car,course);
    if(row.distance-car.distance<Math.max(35,car.speed*1.3)){
      car.aim=row.lanes.reduce((best,lane)=>Math.abs(lane-car.aim)<Math.abs(best-car.aim)?lane:best);
    }
  }
  let blocker,gap=Infinity,leftOccupied=false,rightOccupied=false;
  for(const other of match.cars){
    if(car===other||other.finished!==null)continue;
    const ahead=trackGap(car.distance,other.distance,course.length),side=other.lane-car.lane;
    if(Math.abs(ahead)<3.2&&Math.abs(side)>1.35&&Math.abs(side)<2.9){
      if(side<0)leftOccupied=true;
      else rightOccupied=true;
    }
    const closing=car.speed-other.speed,lookAhead=Math.max(24,4+closing*1.45);
    const noseWidth=kartBodyArm*Math.abs(Math.sin(other.heading));
    if(closing>=-1.5&&ahead>0&&ahead<gap&&ahead<lookAhead&&Math.abs(side)<2.55+noseWidth){blocker=other;gap=ahead;}
  }
  if(leftOccupied||rightOccupied){
    // Alongside another kart, keep the side we already occupy. At the rail
    // hold that line; the kart with free tarmac can open the gap.
    const away=Number(leftOccupied)-Number(rightOccupied);
    const edge=kartLaneLimit(course,car.heading)-.04;
    car.aim=clamp(car.lane+away*1.6,-edge,edge);
    car.passSide=away;car.passUntil=now+850;
  }else if(blocker){
    // Commit to a passing side long enough to clear the bumper.
    if(now>=car.passUntil){
      const delta=car.lane-blocker.lane;
      car.passSide=Math.abs(delta)>.4?Math.sign(delta):car.grid%2?1:-1;
    }
    // A sideways kart occupies almost another metre on each side. Leave
    // room for its nose and tail as the passing driver straightens the wheel.
    const separation=3.2+kartBodyArm*Math.abs(Math.sin(blocker.heading));
    if(!car.passSide||Math.abs(blocker.lane+car.passSide*separation)>course.halfWidth-1.35){
      car.passSide=blocker.lane>=0?-1:1;
    }
    car.passUntil=now+850;
    car.aim=clamp(blocker.lane+car.passSide*separation,1.35-course.halfWidth,course.halfWidth-1.35);
  }else if(now<car.passUntil)car.aim=car.lane+car.passSide*.45;
  car.thinkAt=now+190+random(match)*155;
}
function botInput(match,car,course,now){
  const ahead=curveAt(course,car.distance+car.speed*.12);
  const bend=ahead*car.speed;
  if(now>=car.thinkAt)planLine(match,car,course,bend,now);
  if(now>=car.nextDriftAt&&Math.abs(bend)>.48&&car.speed>30&&now>=car.passUntil&&!car.wallContact){
    car.botDriftUntil=now+600+random(match)*450;
    car.liftUntil=car.botDriftUntil+110;
    car.nextDriftAt=car.liftUntil+1100+random(match)*1400;
  }
  const drifting=now<car.botDriftUntil;
  // Turn with the road and look towards the chosen lane. During a slide the
  // nose needs to lead the direction of travel to keep the outside wheels in.
  const desiredTravel=Math.atan2(car.aim-car.lane,Math.max(8,car.speed*.50));
  const turnRate=-bend/Math.max(.65,1+car.lane*ahead);
  const desiredHeading=desiredTravel+turnRate*(drifting?.43:.04);
  const rate=turnRate+3.2*(desiredHeading-car.heading)+(desiredTravel-(car.travelHeading??car.heading));
  const steer=clamp(rate/Math.max(.15,steeringRate(car.speed,drifting)),-1,1);
  // Check each upcoming bend over the real braking distance. A single sample
  // beyond the apex can see straight road just as the kart needs to brake.
  const braking=brakeDeceleration*.90;
  const stopping=car.speed*car.speed/(2*braking);
  const response=car.speed*.16+2;
  let cornerSpeed=Infinity;
  for(let aheadM=0;aheadM<=stopping+response+8;aheadM+=8){
    const curve=Math.abs(curveAt(course,car.distance+aheadM));
    if(curve<.001)continue;
    const apex=Math.min(Math.sqrt(65/curve),1.20/curve);
    cornerSpeed=Math.min(cornerSpeed,Math.sqrt(apex*apex+2*braking*Math.max(0,aheadM-response)));
  }
  const launch=now>=car.goAt+car.launchDelay&&now<car.goAt+car.launchDelay+150;
  const lifted=!drifting&&now<car.liftUntil;
  return {gas:!lifted&&(car.speed<Math.min(car.pace,cornerSpeed)||car.boosted>now||car.miniUntil>now),
    brake:car.speed>cornerSpeed+2,steer,drift:launch||drifting};
}
function botUsesItem(car,cars,course,now){
  if(!car.item||car.airborneUntil>now)return false;
  if(car.itemHeld&&!car.itemArmed)return false;
  const age=now-(car.itemEvent?.at??now);
  if(!car.itemHeld&&age<450+car.grid*37)return false;
  if(car.item==='missile'||car.item==='magnet'){
    if(car.itemHeld)return !(car.aimLocked&&now-car.aimSince>=lockMs+220)&&age<4800;
    return !!targetForItem(car,cars,course,car.item,now)||age>4200;
  }
  if(car.item==='shield')return cars.some(c=>c.missileTargetId===car.id&&c.missileAt>now)||age>3000;
  if(car.item==='leaderStrike'){
    const leader=leaderStrikeTarget(car,cars);
    return !!leader&&!(leader.leaderStrikeProtectedUntil>now)&&!(leader.airborneUntil>now)&&!(car.missileAt>now);
  }
  if(car.item==='cannon')return cannonTargets(car,cars,course,now).length>0||age>4500;
  return car.boosted<=now&&Math.abs(curveAt(course,car.distance)*car.speed)<.45||age>4000;
}
function scoreRound(match,now){
  const order=raceOrder(match.cars);
  const course=geometry(match.round);
  const rows=order.map((car,index)=>{
    const classified=car.finished!=null&&(match.firstFinishAt==null||car.finished<=match.firstFinishAt+finishGraceMs);
    const points=classified?pointTable[index]:0;
    match.points[car.team]+=points;car.score+=points;
    const row={id:car.id,seat:car.seat,team:car.team,name:car.name,rank:index+1,points,finished:classified};
    if(match.recordTargetMs||match.warmup){
      row.elapsedMs=Math.max(0,Math.round((car.finished??now)-car.goAt));
      row.progress=car.finished!=null?1:clamp(car.distance/(course.length*course.laps),0,1);
    }
    if(match.recordTargetMs){
      const pace=row.progress*match.recordTargetMs/Math.max(1,row.elapsedMs);
      row.contributionRating=car.withdrawn&&car.finished==null?0:Math.round(100*Math.min(1,pace)**2);
    }
    return row;
  });
  match.rounds.push({round:match.round,track:course.track.id,rows});
  match.phaseAt=now;
  if(match.singleCourse||match.round===TRACKS.length-1){
    match.status='finished';match.phaseEndsAt=now;
    const difference=match.points.blue*(match.teamCounts?.red??1)-match.points.red*(match.teamCounts?.blue??1);
    match.winner=difference===0?'draw':difference>0?'blue':'red';
  }else{
    match.status='intermission';match.phaseEndsAt=now+breakMs;
  }
}

function runCommand(car,command,at){
  car.controls={gas:command.gas,brake:command.brake,steer:command.steer,drift:command.drift};
  if(car.recoveryEnabled&&command.brake&&command.reverse)car.controls.reverse=true;
  car.drive=car.controls;
  car.inputAt=at;
  car.appliedSeq=command.seq;
  if(!(car.airborneUntil>at))driveEdges(car,car.controls,command.actionAt??at);
}
// Move a stranded kart across its current stretch of road. A crowded grid
// can require backing up, but recovery never advances a lap or an item pass.
function recoverKart(car,cars,course,now){
  if(!canRecoverKart(car,now))return false;
  const step=Math.min(3,course.halfWidth*.45);
  for(const setback of [0,6,12,18,24]){
    const distance=car.distance-setback;
    for(const lane of [0,-step,step]){
      const target=course.sample(distance,lane);
      const occupied=cars.some(other=>{
        if(other===car||other.retired||other.finished!=null)return false;
        const p=course.sample(other.distance,other.lane);
        return Math.hypot(target.x-p.x,target.z-p.z)<4.5;
      });
      if(occupied)continue;
      Object.assign(car,{distance,lane,speed:0,reverseSpeed:0,reverseHeld:0,heading:0,travelHeading:0,steering:0,
        impactYawRate:0,drifting:false,driftCharge:0,miniUntil:0,wallContact:false,recoveredAt:now});
      return true;
    }
  }
  return false;
}
function driveHuman(car,cars,course,cursor,now){
  function driveUntil(end){
    if(end<=cursor)return;
    const expiry=car.inputAt+controlTimeoutMs;
    const heldEnd=Math.min(end,expiry);
    if(cursor<heldEnd){
      driveItemKart(car,car.controls,cars,course,(heldEnd-cursor)/1000,heldEnd);
      cursor=heldEnd;
    }
    if(cursor<end)driveItemKart(car,neutralInput,cars,course,(end-cursor)/1000,end);
    car.drive=end<expiry?car.controls:neutralInput;
    cursor=end;
  }
  // A tap may start and end within a single physics tick. Integrate its actual
  // duration, including both edges of a queued burst delivered by one request.
  while(car.pendingInputs?.length&&car.pendingInputs[0].at<=now){
    const command=car.pendingInputs.shift();
    driveUntil(command.at);
    runCommand(car,command,command.at);
  }
  driveUntil(now);
}
function racingStep(match,start,now){
  const course=geometry(match.round),finish=course.length*course.laps;
  const stepMs=now-start;
  for(const car of match.cars)advanceFinishRoll(car,course,now);
  if(start>=match.phaseEndsAt||match.cars.every(car=>car.finished!=null||car.retired)){
    retireUnfinished(match);
    scoreRound(match,start);
    return;
  }
  const starts=captureContactStarts(match.cars);
  const controls=[],recoveries=[],boundaries=new Set([now]);
  function edge(car,held,at,cancel=false,swap=false){
    const time=clamp(at,start,now);
    boundaries.add(time);controls.push({car,held,time,cancel,swap});
  }
  for(const car of match.cars){
    if(car.missileTargetId&&car.missileAt<=now)boundaries.add(clamp(car.missileAt,start,now));
    if(car.finished!==null||car.retired)continue;
    if(car.bot){
      car.drive=botInput(match,car,course,now);
      const held=botUsesItem(car,match.cars,course,start);
      if(held!==car.itemHeld)edge(car,held,start);
    }else{
      let held=car.itemHeld,expiry=car.inputAt+controlTimeoutMs;
      for(const cmd of car.pendingInputs){
        if(cmd.at>now)break;
        if(cmd.recover&&cmd.actionAt>=car.goAt){
          const time=clamp(cmd.at,start,now);
          boundaries.add(time);recoveries.push({car,time});
        }
        if(held&&cmd.at>expiry){edge(car,false,expiry,true);held=false;}
        if(cmd.use!==held||cmd.cancelUse||cmd.swapItem)edge(car,cmd.use,cmd.at,cmd.cancelUse,cmd.swapItem);
        held=cmd.cancelUse?false:cmd.use;expiry=cmd.at+controlTimeoutMs;
      }
      if(held&&expiry<=now)edge(car,false,expiry,true);
    }
  }
  let cursor=start;
  for(const at of [...boundaries].sort((a,b)=>a-b)){
    for(const car of match.cars){
      if(car.finished!==null||car.retired)continue;
      if(car.bot)driveItemKart(car,car.drive,match.cars,course,(at-cursor)/1000,at);
      else driveHuman(car,match.cars,course,cursor,at);
    }
    for(const car of match.cars)if(car.itemArmed)refreshItemAim(car,match.cars,course,at);
    // Simultaneous defensive controls take precedence, regardless of seat order.
    const due=controls.filter(e=>e.time===at);
    const shieldUsers=new Set(due.filter(e=>e.car.item==='shield'&&e.held).map(e=>e.car));
    due.sort((a,b)=>Number(shieldUsers.has(b.car))-Number(shieldUsers.has(a.car)));
    for(const e of due){
      if(e.swap)swapRaceItems(e.car);
      applyItemControl(e.car,e.held,match.cars,course,at,e.cancel);
    }
    resolveItemImpacts(match.cars,at);
    for(const recovery of recoveries){
      if(recovery.time===at&&recoverKart(recovery.car,match.cars,course,at)){
        const i=match.cars.indexOf(recovery.car);
        // This relocation must not sweep through an intervening rival or box.
        starts[i]=contactStart(recovery.car);
      }
    }
    cursor=at;
  }
  resolveKartContacts(match.cars,starts,course,now,stepMs/1000);
  for(const [i,car] of match.cars.entries())collectItem(car,starts[i],course,match.itemSeed,now,match.cars);
  // A contact can carry a bumper over the line, or hold a follower behind it.
  // Use the settled position for both the crossing and its time within the tick.
  const crossings=[];
  for(const [index,car] of match.cars.entries()){
    if(car.finished!==null||car.retired||car.distance<finish)continue;
    const prev=starts[index].distance;
    const fraction=prev>=finish?0:clamp((finish-prev)/(car.distance-prev),0,1);
    crossings.push({car,at:start+stepMs*fraction});
  }
  crossings.sort((a,b)=>a.at-b.at);
  for(const {car,at} of crossings){
    if(at>match.phaseEndsAt)break;
    car.finished=at;
    if(match.firstFinishAt==null){
      match.firstFinishAt=at;
      match.phaseEndsAt=at+finishGraceMs;
    }
    startFinishRoll(car,course,now);
    car.pendingInputs=[];
  }
  if(match.cars.every(car=>car.finished!=null||car.retired)){
    scoreRound(match,crossings.at(-1)?.at??now);
  }else if(now>=match.phaseEndsAt){
    retireUnfinished(match);
    scoreRound(match,now);
  }
}
function retireCar(car){
  car.retired=true;car.speed=0;car.drive=neutralInput;car.pendingInputs=[];
  if(car.recoveryEnabled){car.reverseSpeed=0;car.reverseHeld=0;}
  car.itemArmed=false;car.itemHeld=false;car.aimId=null;car.aimLocked=false;
}
function retireUnfinished(match){
  for(const car of match.cars){
    if(car.finished!=null||car.retired)continue;
    retireCar(car);
    car.drifting=false;car.boosted=0;car.itemArmed=false;car.itemHeld=false;
  }
}
function advanceTicks(match,now){
  while(match.status!=='finished'){
    if(match.status!=='running'){
      if(now<match.phaseEndsAt){
        match.time+=Math.max(0,Math.floor((now-match.time)/tickMs))*tickMs;
        break;
      }
      match.time=match.phaseEndsAt;
      if(match.status==='countdown'){
        match.status='running';match.phaseAt=match.time;
        match.phaseEndsAt=match.time+(match.recordTargetMs?recordTimeLimit(match.recordTargetMs):roundLimit(geometry(match.round)));
      }else{
        match.round++;beginRound(match,match.time);
      }
      continue;
    }
    // A finish can fall between physics ticks. Stop inputs and distance at that exact deadline.
    const start=match.time,next=Math.min(start+tickMs,match.phaseEndsAt);
    if(next>now)break;
    match.time=next;
    racingStep(match,start,next);
  }
}

// Older rooms keep their progress and points. The first generation used
// smaller courses; subsequent versions already use the same metre scale.
function upgradeRace(match){
  if(match.status==='finished')return;
  if(!match.cars[0]?.leaderStrikeEnabled)for(const car of match.cars)car.leaderStrikeEnabled=true;
  if(match.rulesVersion===5)return;
  const course=geometry(match.round),version=match.rulesVersion||1;
  const goAt=match.status==='countdown'?match.phaseEndsAt:match.phaseAt;
  for(const car of match.cars){
    if(version<2){
      const {distance,controls,inputAt}=car;
      Object.assign(car,speedState(goAt),{distance:distance>0?distance*course.length/createCourse(match.round).length:distance,
        travelHeading:car.heading,controls:controls||{...neutralInput},inputAt:inputAt||0,launchDelay:90+car.grid*27});
      const limit=kartLaneLimit(course,car.heading);car.lane=clamp(car.lane,-limit,limit);
    }
    if(version===2){car.travelHeading=car.heading;car.wallContact=false;}
    const paceBand=version>=4?((car.pace||280/3.6)/(280/3.6)-.93)/.07:((car.pace||26)-26)/3;
    car.pace=botPace(clamp(paceBand,0,1));
    if(car.boostKind==='normal'||car.boostKind==='team'){car.boostKind=null;car.boosted=0;}
    Object.assign(car,freshItemState());
    for(const f of ['gauge','boosters','shielded','slowed','useAt'])delete car[f];
    car.pendingInputs??=[];
    for(const cmd of car.pendingInputs)cmd.use=false;
  }
  for(const field of ['traps','events','boxLocks','eventId','teamGauge'])delete match[field];
  if(match.status==='running'&&!match.cars.some(car=>car.finished!=null)){
    const lead=Math.max(0,...match.cars.map(car=>car.distance));
    match.phaseEndsAt=match.time+roundLimit(course,lead);
  }
  match.itemSeed=match.seed>>>0;match.rulesVersion=5;
}
// When every device sleeps, preserve the race and its relative clocks.
export function advanceRace(match,now){
  if(match?.game!=='racing'||match.status==='finished')return;
  upgradeRace(match);
  if(!('firstFinishAt' in match)){
    const first=Math.min(...match.cars.filter(car=>car.finished!=null).map(car=>car.finished));
    match.firstFinishAt=Number.isFinite(first)?first:null;
  }
  if(match.status==='running'&&match.firstFinishAt!=null){
    // A saved race from the previous rules may already have driven beyond the new cutoff.
    // Use its last recorded position and time together instead of inventing an earlier distance.
    match.phaseEndsAt=Math.max(match.time,match.firstFinishAt+finishGraceMs);
  }
  const gap=now-match.time;
  if(gap<=activeRoomGapMs||match.status==='running'&&match.firstFinishAt!=null){
    advanceTicks(match,now);
    return;
  }
  advanceTicks(match,match.time+emptyRoomTailMs);
  if(match.status==='finished')return;
  if(match.status==='running'&&match.firstFinishAt!=null){
    advanceTicks(match,match.phaseEndsAt);
    return;
  }
  const idle=now-match.time;
  match.time+=idle;match.phaseAt+=idle;match.phaseEndsAt+=idle;match.started+=idle;
  if(match.firstFinishAt!=null)match.firstFinishAt+=idle;
  for(const car of match.cars){
    for(const key of ['goAt','boosted','miniUntil','inputAt','thinkAt','nextDriftAt','botDriftUntil','liftUntil','passUntil','impactAt','actionAt','scheduledAt','aimSince','aimSeenAt','shieldUntil','airborneFrom','airborneUntil','magnetUntil','missileFrom','missileAt','leaderStrikeProtectedUntil','reversedUntil','recoveredAt']){
      if(car[key]>0)car[key]+=idle;
    }
    if(car.itemEvent)car.itemEvent={...car.itemEvent,at:car.itemEvent.at+idle};
    if(car.boxPickup)car.boxPickup={...car.boxPickup,at:car.boxPickup.at+idle};
    if(car.finishRoll)car.finishRoll={...car.finishRoll,at:car.finishRoll.at+idle};
    for(const command of car.pendingInputs||[]){command.at+=idle;command.actionAt+=idle;}
    if(car.finished!==null)car.finished+=idle;
  }
}
// Live rooms keep one settled world a few ticks behind the clock. Inputs
// that arrive out of order are inserted at the time the key changed without
// rewinding any settled contact, boost award or finish. Published poses are
// projected to the present by the same simulation.
export function advanceRoomRace(match,now){
  if(match?.game!=='racing'||match.status==='finished')return;
  if(match.inputWindow!==inputWindowMs){
    match.inputWindow=inputWindowMs;
    for(const car of match.cars){
      // An already-running room may contain presses queued under the old delay.
      for(const command of car.pendingInputs||[])command.at=Math.max(match.time,command.actionAt);
    }
  }
  let settled=now-inputWindowMs;
  if(match.status==='running'&&match.firstFinishAt!=null&&now>=match.firstFinishAt+finishGraceMs){
    // Once the public countdown expires, settle the remaining inputs through the cutoff.
    settled=Math.max(settled,match.firstFinishAt+finishGraceMs);
  }
  // No driving takes place between rounds. Change maps at the advertised
  // intermission deadline so the next grid gets its full countdown.
  if(match.status==='intermission')settled=Math.max(settled,Math.min(now,match.phaseEndsAt));
  advanceRace(match,Math.max(match.time,settled));
}
function validCommand(command){
  return command&&Number.isSafeInteger(command.seq)&&command.seq>0&&
    ['gas','brake','drift','use'].every(key=>typeof command[key]==='boolean')&&
    Number.isFinite(command.steer)&&Math.abs(command.steer)<=1&&
    (command.actionAt==null||Number.isFinite(command.actionAt))&&
    ['cancelUse','swapItem','recover','reverse'].every(key=>command[key]==null||typeof command[key]==='boolean');
}
function queueInputs(car,commands,tick,now){
  const pending=car.pendingInputs??=[];
  const fresh=commands.filter(command=>command.seq>car.seq);
  if(pending.length+fresh.length>64)return false;
  car.appliedSeq??=car.seq;
  for(const command of fresh){
    // Never carry an old transit delay into a later countersteer. A burst
    // entirely older than the settled world establishes its latest controls
    // at that tick; it cannot manufacture another turn after key release.
    const actionAt=clamp(command.actionAt??now,Math.max(now-inputWindowMs,car.actionAt||0),now);
    const at=Math.max(tick,actionAt);
    pending.push({seq:command.seq,at,actionAt,gas:command.gas,brake:command.brake,
      steer:command.steer,drift:command.drift,use:command.use,cancelUse:!!command.cancelUse,swapItem:!!command.swapItem,
      reverse:!!command.reverse,recover:!!command.recover});
    car.seq=command.seq;car.actionAt=actionAt;car.scheduledAt=at;
  }
  return true;
}
export function applyRaceInput(match,player,data,now){
  const car=match.cars.find(c=>c.id===player.id&&!c.bot);
  if(!car)return false;
  if(!validCommand(data)||!Number.isInteger(data.round)||data.round<0||data.round>=(match.warmup?racePracticeIndex+1:TRACKS.length))return false;
  const commands=data.inputs;
  if(commands!==undefined){
    if(!Array.isArray(commands)||commands.length<1||commands.length>16||
      commands.some((cmd,i)=>!validCommand(cmd)||!Number.isFinite(cmd.actionAt)||(i>0&&cmd.seq<=commands[i-1].seq))||
      commands[commands.length-1].seq!==data.seq)return false;
  }
  if(data.seq<=car.seq||data.round!==match.round||match.status==='finished'||match.status==='intermission')return true;
  if(car.finished!==null||car.retired){car.seq=data.seq;car.appliedSeq=data.seq;return true;}
  if(commands||match.inputWindow)return queueInputs(car,commands??[data],match.time,now);
  // Previously deployed clients send only the latest state.
  car.seq=data.seq;car.pendingInputs=[];
  car.actionAt=clamp(data.actionAt??now,Math.max(now-inputWindowMs,car.actionAt||0),now);
  car.scheduledAt=now;
  runCommand(car,{...data,actionAt:car.actionAt},now);
  if(match.status==='running'){
    if(data.swapItem)swapRaceItems(car);
    applyItemControl(car,data.use,match.cars,geometry(match.round),now,data.cancelUse);
    if(data.recover&&car.actionAt>=car.goAt)recoverKart(car,match.cars,geometry(match.round),now);
  }
  return true;
}
function projectRoomRace(match,now){
  if(!match.inputWindow||match.status==='finished'||match.status==='intermission')return match;
  const end=Math.min(now,match.time+inputWindowMs+tickMs-1);
  if(end<match.time+tickMs)return match;
  const projected={...match,points:{...match.points},rounds:[...match.rounds],
    cars:match.cars.map(car=>({...car,pendingInputs:[...(car.pendingInputs||[])]}))};
  advanceTicks(projected,end);
  return projected;
}
export function viewRace(match,now){
  const projected=projectRoomRace(match,now);
  const {seed,gridOffset,cars,inputWindow,...view}=match;
  if(match.teamCounts){
    view.points={
      blue:match.points.blue/match.teamCounts.blue,
      red:match.points.red/match.teamCounts.red
    };
  }
  const projectedRunning=projected.status==='running';
  if(projectedRunning){
    view.status='running';view.phaseAt=projected.phaseAt;view.phaseEndsAt=projected.phaseEndsAt;
  }
  view.firstFinishAt=projected.firstFinishAt;
  // A projected crossing may still be changed by an in-flight key. Publish
  // only settled finish times, round scores and results.
  const ticksAhead=Math.floor(clamp(now-match.time,0,inputWindowMs+tickMs-1)/tickMs);
  // Clients order snapshots by tick. A settled intermission or final result
  // must not arrive dated earlier than the last projected running snapshot.
  view.time=match.inputWindow?match.time+ticksAhead*tickMs:projected.time;
  return {...view,now,settledAt:match.time,cars:projected.cars.map(({controls,inputAt,actionAt,scheduledAt,pendingInputs,aim,thinkAt,pace,passSide,passUntil,nextDriftAt,botDriftUntil,driftSign,liftUntil,launchDelay,...car},i)=>({
    ...car,...(car.bot?{}:{driveUntil:inputAt+controlTimeoutMs}),
    ...(car.finished!==null&&cars[i].finished===null?{crossedLine:true}:{}),
    score:cars[i].score,finished:cars[i].finished
  }))};
}
