import assert from 'node:assert/strict';
import test from 'node:test';
import {advanceRace,advanceRoomRace,applyRaceInput,createRaceMatch,viewRace} from '../server/race-match.mjs';
import {applyItemControl,collectItem,driveItemKart,freshItemState,itemBoxRows,lockGraceMs,lockMs,refreshItemAim,resolveItemImpacts,targetForItem} from '../dist/race-items.mjs';
import {createSpeedCourse} from '../dist/race-track-art.js';
import {RaceMotion} from '../dist/race-motion.mjs';

const road={length:2000,halfWidth:10,sample:(distance,lane=0)=>({yaw:0,x:-lane,z:distance,tx:0,tz:1,rightX:-1,rightZ:0})};
const idle={gas:false,brake:false,steer:0,drift:false};
function kart(id,team,distance,lane=0){
  return {...freshItemState(),id,team,distance,lane,heading:0,travelHeading:0,speed:0,grid:0,finished:null};
}
test('individual driving permits same-score-team attacks and removes the global reversal',()=>{
  const source={...kart('s','blue',0),individualItems:true};
  const nari=kart('nari','blue',8),viewer=kart('r','red',19),shielded=kart('shielded','blue',36);
  const cars=[source,nari,viewer,shielded];
  source.item='missile';
  applyItemControl(source,true,cars,road,1000);
  assert.equal(source.aimId,'nari');
  applyItemControl(source,false,cars,road,1000+lockMs);
  assert.equal(source.missileTargetId,'nari');
  resolveItemImpacts(cars,source.missileAt);
  assert.equal(nari.itemEvent.kind,'hit');
  source.item='cannon';shielded.shieldUntil=5000;
  applyItemControl(source,true,cars,road,4000);
  assert.equal(nari.itemEvent.kind,'hit');assert.ok(nari.airborneFrom===4000);
  assert.equal(viewer.itemEvent.kind,'hit');
  assert.equal(shielded.itemEvent.kind,'blocked');
  applyItemControl(source,false,cars,road,4100);
  source.item='demon';
  applyItemControl(source,true,cars,road,4200);
  assert.ok(cars.every(car=>car.reversedUntil===0));
  const row=itemBoxRows(road)[0];
  const former={distance:row.distance-1,lane:row.lanes[0]};
  let legacyDemon=0;
  for(let seed=0;seed<1000;seed++){
    const legacy=kart('legacy','blue',row.distance+1,row.lanes[0]);
    const individual={...legacy,individualItems:true};
    collectItem(legacy,former,road,seed,5000);collectItem(individual,former,road,seed,5000);
    if(legacy.item==='demon'){
      legacyDemon++;
      assert.ok(individual.item&&individual.item!=='demon');
    }
  }
  assert.ok(legacyDemon>0);
});
test('missiles still need a confirmed lock on a rival and a cancelled press keeps the item',()=>{
  const s=kart('s','blue',0),friend=kart('ally','blue',8),enemy=kart('r','red',18);
  const cars=[s,friend,enemy],use=(held,t,cancel=false)=>applyItemControl(s,held,cars,road,t,cancel);
  s.item='missile';assert.equal(targetForItem(s,cars,road).id,'r');use(true,3000);
  assert.equal(s.aimId,'r');use(false,3000+lockMs-1);assert.equal(s.itemEvent.kind,'miss');assert.equal(enemy.airborneUntil,0);
  s.item='missile';use(true,4000);s.heading=-.84;refreshItemAim(s,cars,road,4050);
  assert.equal(s.aimId,'r');assert.equal(s.aimLocked,false);
  refreshItemAim(s,cars,road,4201);assert.equal(s.aimId,null);
  s.heading=0;refreshItemAim(s,cars,road,4310);use(false,4310+lockMs-1);
  assert.equal(s.itemEvent.kind,'miss');
  s.item='magnet';use(true,5000);assert.equal(s.aimId,'ally');use(false,5500,true);
  assert.equal(s.item,'magnet');assert.equal(s.magnetId,null);
  s.item=null;use(true,6000);s.item='missile';use(false,6700);
  assert.equal(s.item,'missile');assert.equal(s.missileAt,0);
  s.item='missile';use(true,6800);s.heading=-1.25;use(false,7250);assert.equal(s.itemEvent.kind,'miss');
});
test('a confirmed lock stays on its original rival through brief steering, yet expires or clears if the rival goes behind',()=>{
  for(const scenario of ['grace','expiry','behind','team','finished']){
    const s=kart('s','blue',30),e=kart('e','red',53,3.6),other=kart('other','red',61,9.8);
    const cars=[s,e,other];s.item='missile';
    applyItemControl(s,true,cars,road,1000);
    assert.equal(s.aimId,'e');
    refreshItemAim(s,cars,road,1000+lockMs);
    assert.equal(s.aimLocked,true);
    s.heading=.93;other.lane=-7;
    if(scenario==='behind')e.distance=s.distance-1;
    if(scenario==='team')e.team='blue';
    if(scenario==='finished')e.finished=1300;
    const delay=scenario==='expiry'?lockGraceMs+1:325;
    applyItemControl(s,false,cars,road,1000+lockMs+delay);
    assert.equal(s.missileTargetId,scenario==='grace'?'e':null,scenario);
    assert.equal(s.item,null);assert.equal(s.aimLocked,false);
  }
});

test('a short tap can acquire a rival on the other side of a wide track',()=>{
  const source=kart('s','blue',50,-4),enemy=kart('e','red',76,6),cars=[source,enemy];
  source.item='missile';
  applyItemControl(source,true,cars,road,2000);
  assert.equal(source.aimId,enemy.id);
  applyItemControl(source,false,cars,road,2100);
  assert.equal(source.missileTargetId,enemy.id);
});

test('a rare demon reverses the entire enemy team across the map and releases held steering on time',()=>{
  const source=kart('source','blue',0),ally=kart('ally','blue',15);
  const enemy=kart('enemy','red',50),farEnemy=kart('far','red',900),finished=kart('done','red',3010);
  finished.finished=900;enemy.shieldUntil=2000;source.item='demon';
  const cars=[source,ally,enemy,farEnemy,finished];
  applyItemControl(source,true,cars,road,1000);
  assert.equal(source.item,null);
  assert.equal(enemy.reversedUntil,3500);assert.equal(farEnemy.reversedUntil,3500);
  assert.equal(ally.reversedUntil,0);assert.equal(finished.reversedUntil,0);
  const control={...idle,steer:1,gas:true};
  enemy.speed=32;ally.speed=32;
  driveItemKart(enemy,control,cars,road,.18,1300);
  driveItemKart(ally,control,cars,road,.18,1300);
  assert.ok(enemy.heading<0&&ally.heading>0);
  driveItemKart(enemy,control,cars,road,.20,3650);
  assert.ok(enemy.steering>0);
  const counts={};
  for(let seed=0;seed<4800;seed++){
    const box=itemBoxRows(road)[0],c=kart('roll','blue',box.distance+1);
    collectItem(c,{distance:box.distance-1,lane:0},road,seed,1000);
    counts[c.item]=(counts[c.item]??0)+1;
  }
  assert.equal(Object.keys(counts).length,6);
  assert.ok(counts.demon>=48&&counts.demon<=96);
});
test('a magnet can lock a moving teammate one lane over while both follow a bend',()=>{
  const bendDistances=[330,555,225,405,320];
  for(const [stage,distance] of bendDistances.entries()){
    const course=createSpeedCourse(stage),s=kart('s','blue',distance,-1.5),t=kart('t','blue',distance+22,1.5);
    const cars=[s,t];s.speed=48;t.speed=48;s.item='magnet';
    applyItemControl(s,true,cars,course,2000);
    assert.equal(s.aimId,t.id,course.track.name);
    for(let elapsed=25;elapsed<=200;elapsed+=25){
      s.distance+=s.speed*.025;t.distance+=t.speed*.025;
      refreshItemAim(s,cars,course,2000+elapsed);
    }
    assert.equal(s.aimLocked,true,course.track.name);
    s.heading=-.25;s.distance+=10;t.distance+=10;
    applyItemControl(s,false,cars,course,2420);
    assert.equal(s.magnetId,t.id,course.track.name);
  }
});
test('a projectile travels before impact, a shield can intercept in flight, and a hit resets speed through landing',()=>{
  const s=kart('s','blue',50),e=kart('e','red',78),cars=[s,e];e.speed=42;
  function fire(t){s.item='missile';applyItemControl(s,true,cars,road,t);applyItemControl(s,false,cars,road,t+lockMs);return s.missileAt;}
  const first=fire(1000);assert.ok(first>1000+lockMs);assert.equal(e.speed,42);
  e.item='shield';applyItemControl(e,true,cars,road,first-20);resolveItemImpacts(cars,first);
  assert.equal(e.itemEvent.kind,'blocked');assert.equal(e.airborneUntil,0);assert.equal(e.speed,42);
  const second=fire(e.shieldUntil+50);resolveItemImpacts(cars,second);
  assert.equal(e.itemEvent.kind,'hit');assert.equal(e.speed,0);assert.equal(e.airborneFrom,second);
  driveItemKart(e,{...idle,gas:true},cars,road,.05,e.airborneUntil-1);
  assert.equal(e.distance,78);assert.equal(e.speed,0);
  driveItemKart(e,{...idle,gas:true},cars,road,.05,e.airborneUntil+10);assert.ok(Math.abs(e.speed-.175)<1e-5);
});
test('cannon covers enemies ahead across the lap line, exempting allies, shields and vehicles behind',()=>{
  const s=kart('s','blue',1990),near=kart('n','red',1997,8),lap=kart('l','red',10,-6),guard=kart('g','red',2001),
    ally=kart('a','blue',1998),behind=kart('b','red',1988),far=kart('f','red',2031);
  const cars=[s,ally,guard,near,lap,behind,far];s.item='cannon';guard.shieldUntil=4500;
  for(const c of cars)c.speed=40;
  applyItemControl(s,true,cars,road,4000);
  for(const c of [near,lap]){assert.equal(c.speed,0);assert.equal(c.itemEvent.kind,'hit');}
  for(const c of [ally,guard,behind,far])assert.equal(c.speed,40);
  assert.equal(guard.itemEvent.kind,'blocked');assert.equal(s.item,null);
});

test('leader strike locks the actual leader across laps, warns before impact and cannot be chained',()=>{
  const leader=kart('leader','red',road.length+10),second=kart('second','red',road.length-1);
  const source=kart('source','blue',0),other=kart('other','blue',42);
  const cars=[source,second,other,leader];
  source.item=other.item='leaderStrike';source.reserveItem='shield';
  source.heading=Math.PI;
  applyItemControl(source,true,cars,road,2000);
  assert.equal(source.item,'shield');
  assert.equal(source.missileTargetId,leader.id);
  assert.equal(source.missileItem,'leaderStrike');
  assert.deepEqual(source.itemEvent,{kind:'leaderStrike',item:'leaderStrike',targetId:leader.id,at:2000});
  const impact=source.missileAt;
  assert.equal(impact,3500);
  second.distance=leader.distance+10;
  resolveItemImpacts(cars,impact-1);assert.equal(leader.airborneUntil,0);
  resolveItemImpacts(cars,impact);assert.equal(leader.airborneFrom,impact);assert.equal(second.airborneFrom,0);
  resolveItemImpacts(cars,impact+50);assert.equal(leader.airborneFrom,impact);
  assert.equal(leader.itemEvent.item,'leaderStrike');
  assert.equal(source.missileTargetId,null);
  leader.distance=second.distance+20;
  applyItemControl(other,true,cars,road,impact+1500);
  assert.equal(other.item,'leaderStrike');assert.equal(other.itemEvent.kind,'protected');
  applyItemControl(other,false,cars,road,impact+1501);
  applyItemControl(other,true,cars,road,impact+10000);
  leader.item='shield';applyItemControl(leader,true,cars,road,other.missileAt-200);
  resolveItemImpacts(cars,other.missileAt);
  assert.equal(leader.itemEvent.kind,'blocked');assert.equal(leader.airborneFrom,impact);
});

test('leader strike never promotes a runner-up when the leader is friendly, the user, or already finished',()=>{
  const user=kart('user','blue',15),friend=kart('friend','blue',300),rival=kart('rival','red',100);
  const cars=[user,friend,rival];user.item='leaderStrike';
  for(const update of [()=>{},()=>{user.distance=400;},()=>{user.distance=15;friend.finished=1000;}]){
    update();applyItemControl(user,true,cars,road,2000);
    assert.equal(user.itemEvent.kind,'noTarget');assert.equal(user.item,'leaderStrike');
    assert.equal(user.missileTargetId,null);applyItemControl(user,false,cars,road,2001);
  }
  friend.finished=null;user.individualItems=true;
  applyItemControl(user,true,cars,road,3000);
  assert.equal(user.missileTargetId,friend.id,'all other drivers are opponents under individual item rules');
  friend.finished=3500;
  resolveItemImpacts(cars,user.missileAt);
  assert.equal(friend.airborneUntil,0);assert.equal(rival.airborneUntil,0);
});

test('leader strikes roll only in the trailing half, with a lower per-kart rate in a full field',()=>{
  function draws(size,rank,enabled=true){
    const row=itemBoxRows(road)[0],cars=Array.from({length:size},(_,index)=>({
      ...kart('kart'+index,index%2?'red':'blue',row.distance+1+(rank-index)*20),
      grid:index,individualItems:true,itemFieldSize:size,leaderStrikeEnabled:enabled
    }));
    const car=cars[rank],start={distance:car.distance-3,lane:0};
    let hits=0;
    for(let seed=0;seed<5000;seed++){
      car.item=null;car.lastBoxPass=-1;
      collectItem(car,start,road,seed,5000,cars);
      if(car.item==='leaderStrike')hits++;
    }
    return hits;
  }
  assert.equal(draws(12,5),0);assert.equal(draws(2,0),0);assert.equal(draws(12,11,false),0);
  const twelve=draws(12,6),two=draws(2,1);
  assert.ok(twelve>150&&twelve<250);assert.ok(two>320&&two<480);
});

test('a trailing bot fires the leader strike in an actual race and an older room preserves inventory on upgrade',()=>{
  const racers=[{id:'host',name:'h',seat:'blue-0',team:'blue',bot:false},{id:'bot',name:'b',seat:'red-0',team:'red',bot:true}];
  const match=createRaceMatch(racers,0,'alliance');advanceRace(match,3000);
  const [lead,bot]=match.cars;
  for(const car of match.cars)delete car.leaderStrikeEnabled;
  lead.item='boost';lead.distance=600;bot.distance=50;
  bot.item='leaderStrike';bot.itemEvent={kind:'pickup',item:bot.item,targetId:null,at:1000};
  advanceRace(match,3100);
  assert.equal(lead.item,'boost');assert.equal(lead.leaderStrikeEnabled,true);
  assert.equal(bot.missileTargetId,lead.id);assert.equal(bot.missileItem,'leaderStrike');
  advanceRace(match,bot.missileAt+100);assert.equal(lead.itemEvent.kind,'hit');
});

test('a live room and its driver predict the same leader strike at the box',()=>{
  const racers=[{id:'lead',name:'l',seat:'blue-0',team:'blue',bot:false},{id:'driver',name:'d',seat:'red-0',team:'red',bot:false}];
  const match=createRaceMatch(racers,0,'alliance'),course=createSpeedCourse(match.round);
  advanceRace(match,3000);
  const row=itemBoxRows(course)[0];
  match.itemSeed=0;
  Object.assign(match.cars[0],{grid:0,distance:row.distance+700});
  Object.assign(match.cars[1],{grid:1,distance:row.distance-.3,lane:0,speed:40});
  const motion=new RaceMotion(course),snapshot=viewRace(match,3000);
  motion.receive(snapshot,'driver',3000);
  const local=motion.frame(3050).find(c=>c.id==='driver');
  advanceRace(match,3050);
  assert.equal(match.cars[1].item,'leaderStrike');
  assert.deepEqual(local.boxPickup,match.cars[1].boxPickup);
  const old=structuredClone(snapshot);
  for(const car of old.cars)delete car.leaderStrikeEnabled;
  const previous=new RaceMotion(course);previous.receive(old,'driver',3000);
  assert.notEqual(previous.frame(3050).find(c=>c.id==='driver').item,'leaderStrike');
});
test('magnet closes a real forward and sideways gap on stopped and moving teammates with finite velocity',()=>{
  for(const speed of [0,52]){
    const s=kart('s','blue',40),t=kart('t','blue',96,2.8),cars=[s,t];
    s.speed=speed;t.speed=speed;s.item='magnet';
    applyItemControl(s,true,cars,road,1000);applyItemControl(s,false,cars,road,1400);
    assert.equal(s.magnetId,'t');
    let peak=s.speed;
    for(let at=1450;at<4000&&s.magnetId;at+=50){
      const before=s.distance;t.distance+=speed*.05;
      driveItemKart(s,idle,cars,road,.05,at);peak=Math.max(peak,s.speed);
      assert.ok(s.distance>=before&&t.distance-s.distance>=2.5);
      if(s.magnetId&&t.distance-s.distance>10)assert.ok(Math.abs(s.speed-(s.distance-before)/.05)<7);
    }
    assert.equal(s.magnetId,null);assert.ok(peak>speed+13);
    assert.ok(t.distance-s.distance<8&&Math.abs(s.lane-t.lane)<1);
  }
});
test('box rolls are stable, empty slot and intersected lane are required, next lap rolls again',()=>{
  const s=kart('s','blue',0),r=itemBoxRows(road)[0];s.distance=r.distance+2;
  collectItem(s,{distance:r.distance-2,lane:0},road,17,100);assert.ok(s.item);
  const copy=kart('s','blue',s.distance);collectItem(copy,{distance:r.distance-2,lane:0},road,17,100);
  assert.deepEqual(s,copy);s.item=null;collectItem(s,{distance:r.distance-2,lane:0},road,17,101);assert.equal(s.item,null);
  s.lane=9.8;s.distance=road.length+r.distance+1;
  collectItem(s,{distance:s.distance-2,lane:s.lane},road,17,120);assert.equal(s.item,null);
  s.lane=0;s.distance+=road.length;collectItem(s,{distance:s.distance-2,lane:0},road,17,140);assert.ok(s.item);
});
test('queued opposing item edges are chronological within a tick and projected outcomes never mutate the settled world',()=>{
  const roster=['blue','red'].map(team=>({id:team,seat:team+'-0',name:team,team,bot:false}));
  for(const shieldDelay of [-2,0,2]){
    const m=createRaceMatch(roster,0);advanceRace(m,3000);
    for(const [i,c] of m.cars.entries())Object.assign(c,{distance:50+i*10,heading:0,travelHeading:0,lane:0,item:i?'shield':'cannon'});
    function send(i,t){const cmd={...idle,use:true,seq:1,actionAt:t};applyRaceInput(m,roster[i],{...cmd,round:0,inputs:[cmd]},3100);}
    advanceRoomRace(m,3200);
    send(0,3070);send(1,3070+shieldDelay);
    const saved=JSON.stringify(m),snapshot=viewRace(m,3200);
    assert.equal(JSON.stringify(m),saved);
    assert.equal(snapshot.cars[1].airborneUntil>0,shieldDelay>0);
    advanceRace(m,3200);assert.equal(m.cars[1].airborneUntil,snapshot.cars[1].airborneUntil);
  }
});
test('v4 in-progress rooms preserve round progress and clear former charges',()=>{
  const m=createRaceMatch([{id:'s',name:'s',team:'blue',seat:'blue-0',bot:false}],0);advanceRace(m,3000);
  const c=m.cars[0];m.round=2;m.points.blue=32;m.rulesVersion=4;m.teamGauge={blue:.8,red:.6};
  Object.assign(c,{distance:createSpeedCourse(2).length+840,gauge:.9,boosters:['team'],boostKind:'team',boosted:9999});
  const distance=c.distance;advanceRace(m,3000);assert.equal(m.rulesVersion,5);assert.equal(m.points.blue,32);
  assert.equal(c.distance,distance);assert.equal(c.boosted,0);assert.equal(c.item,null);
  assert.equal('teamGauge' in m,false);assert.equal('boosters' in c,false);
});

test('a second pickup queues behind the active item, and a retried swap is applied once',()=>{
  const player={id:'s',name:'s',team:'blue',seat:'blue-0',bot:false};
  const match=createRaceMatch([player],0),car=match.cars[0];
  advanceRace(match,3000);
  const course=createSpeedCourse(0),rows=itemBoxRows(course);
  Object.assign(car,{distance:rows[0].distance+2,lane:0,item:'shield'});
  collectItem(car,{distance:car.distance-4,lane:0},course,17,3000);
  assert.equal(car.item,'shield');assert.ok(car.reserveItem);
  assert.equal(car.boxPickup.slot,'reserveItem');
  const second=car.reserveItem;
  car.distance=rows[1].distance+2;
  collectItem(car,{distance:car.distance-4,lane:0},course,17,3000);
  assert.equal(car.lastBoxPass,0);assert.equal(car.reserveItem,second);
  car.reserveItem='cannon';
  const edge={...idle,seq:1,actionAt:3010,use:false,swapItem:true};
  const packet={...edge,round:0,inputs:[edge]};
  assert.ok(applyRaceInput(match,player,packet,3010));
  assert.ok(applyRaceInput(match,player,packet,3020));
  advanceRace(match,3050);
  assert.equal(car.item,'cannon');assert.equal(car.reserveItem,'shield');
  applyItemControl(car,true,[car],course,3052);
  assert.equal(car.item,'shield');assert.equal(car.reserveItem,null);
});
