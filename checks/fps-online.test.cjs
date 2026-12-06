const assert=require('node:assert/strict');
require('../dist/lab-core.js');require('../dist/fps-layouts.js');require('../dist/fps-core.js');require('../dist/fps-online-core.js');
const roster=[{id:'host',name:'요망',team:'blue',host:true},{id:'guest',name:'손님',team:'red'},{id:'ally',name:'친구',team:'blue'},{id:'bot',name:'봇',team:'red',bot:true}];
{
 const members=[{...roster[0],seat:'blue-0',rehearsalDriver:true},{...roster[1],seat:'red-1',rehearsalBot:true,raceConfig:{character:'elder'}}];
 const room=new OnlineFPS.OnlineMatch(members,'host','studio',31);
 const before=room.snapshot().actors;
 room.advanceTo(21000);
 const after=room.snapshot().actors;
 for(const actor of after){
  const start=before.find(a=>a.id===actor.id);
  assert.ok(Math.hypot(actor.x-start.x,actor.z-start.z)>1,'both simulated players move without keyboard input');
  assert.equal(actor.bot,false,'the rehearsal account keeps its participant identity');
 }
 assert.equal(after.find(a=>a.roomId==='guest').character,'elder');
 assert.equal(room.resultRows().find(a=>a.id==='guest').personal.id,'guest');
 assert.equal(room.settings.autoHuman,true);
}
{
 const cat={character:'long-cat'};
 const players=[
  {...roster[0],seat:'blue-0',raceConfig:cat},
  {...roster[1],seat:'red-1',raceConfig:cat},
  {id:'boss',seat:'blue-1',name:'개나리',team:'blue',kind:'boss',bot:true,raceConfig:cat},
  {...roster[3],seat:'red-2',raceConfig:cat}
 ];
 const arena=new OnlineFPS.OnlineMatch(players,'host','studio',22);
 const appearances=()=>Object.fromEntries(arena.snapshot().actors.map(a=>[a.roomId,a.character]));
 assert.deepEqual(appearances(),{host:'yomang',guest:'long-cat',boss:'boss',bot:'bot-enemy'});
 const practiceBot={...players[3],id:'audience-bot-3',kind:'audience-bot',raceConfig:{character:'plaza-pigeon'}};
 const practicePlayers=[...players.slice(0,3),practiceBot];
 const practice=new OnlineFPS.OnlineMatch(practicePlayers,'host','studio',22);
 const snapshotBot=()=>practice.snapshot().actors.find(a=>a.roomId===practiceBot.id);
 assert.equal(snapshotBot().character,'plaza-pigeon');
 assert.equal(snapshotBot().bot,true);
 practice.syncRoster(practicePlayers.map(p=>p===practiceBot?{...p,raceConfig:{character:'schoolgirl'}}:p));
 assert.equal(snapshotBot().character,'schoolgirl');
 arena.syncRoster(players.map(p=>p.id==='guest'?{...p,inLobby:true}:p));
 assert.equal(appearances().guest,'bot-enemy');
 arena.syncRoster(players);
 assert.equal(appearances().guest,'long-cat');
 for(const character of ['elder','robot','slime','pink-rider','mad-scientist','hidden-master','plaza-pigeon','office-rookie','schoolgirl','gold-rapper','supply-pilot']){
  arena.syncRoster(players.map(p=>p.id==='guest'?{...p,raceConfig:{character}}:p));
  assert.equal(appearances().guest,character);
 }
 arena.syncRoster(players.map(p=>p.id==='guest'?{...p,raceConfig:{}}:p));
 assert.equal(appearances().guest,'bot-enemy');
}
// Use the same actor snapshots a phone receives; either room team can be the local player.
{
 const arena=new OnlineFPS.OnlineMatch(roster,'host','rifle',22);
 const time=4000,origin={x:0,y:1.52,z:0},ray=ArenaLab.fpsMath.direction(0,0);
 const shooter={id:'me',roomTeam:'red',hp:100,reloadUntil:0,shieldUntil:0};
 const target={id:'other',roomTeam:'blue',x:0,z:-10,hp:100,shieldUntil:0};
 const prop={x:0,z:-4,w:2,d:1,h:3};
 arena.map.walls=[];arena.map.overhangs=[];
 const aims=(actors=[target],t=time)=>arena.crosshairEnemy(shooter,[shooter,...actors],t,origin,ray);
 assert(aims());assert(!aims([target],2500));
 assert(!aims([{...target,x:4}]));assert(!aims([{...target,hp:0}]));
 assert(!aims([{...target,crouching:true}]));assert(!aims([{...target,z:-80}]));
 assert(!aims([{...target,shieldUntil:5000}]));
 assert(!aims([target,{...target,id:'ally',roomTeam:'red',z:-3}]));
 assert(aims([target,{...target,id:'ally',roomTeam:'red',z:-13}]));
 arena.map.walls=[prop];assert(!aims());
 arena.map.walls=[];arena.map.overhangs=[{...prop,y:1,h:.7}];assert(!aims());
 arena.map.overhangs=[];shooter.reloadUntil=5000;assert(!aims());shooter.reloadUntil=0;
 shooter.hp=0;assert(!aims());shooter.hp=100;
 for(const weapon of ['knife','grenade']){arena.weapon=ArenaLab.fpsWeapons[weapon];assert(!aims());}
}
// Standing, walking and stopping must agree in both the rifle spread and remote animation.
{
 const arena=new OnlineFPS.OnlineMatch(roster.slice(0,2),'host','rifle',22);
 arena.map.walls=[];arena.map.overhangs=[];arena.advanceTo(3100);
 for(const roomId of ['host','guest']){
  const actor=arena.participantActors.get(roomId);
  Object.assign(actor,{x:roomId==='host'?-10:10,z:0,yaw:0,pitch:0});
  for(const x of [0,1,0]){
   actor.nextShot=0;actor.lastFired=0;
   arena.inputFor(roomId,{x,yaw:0,pitch:0,fire:true});arena.advanceTo(arena.time+20);
   const event=arena.events.filter(e=>e.type==='shot'&&e.actor===actor.id).at(-1);
   assert.equal(event.at,arena.time);
   assert(Math.abs(event.spread-(x ? .0205 : .0085))<.00001);
   assert.equal(arena.snapshot().actors.find(a=>a.roomId===roomId).moving,Boolean(x));
  }
  arena.inputFor(roomId,{});
 }
}
const game=new OnlineFPS.OnlineMatch(roster,'host','pistol',22);
for(const outcome of ['air','wall','hit','shield']){
 const match=new OnlineFPS.OnlineMatch(roster.slice(0,2),'host','knife',22);
 match.advanceTo(3100);
 const source=match.participantActors.get('host'),target=match.participantActors.get('guest');
 match.map.walls=outcome==='wall'?[{x:0,z:-1.5,w:4,d:.2,h:3}]:[];
 match.map.overhangs=[];
 Object.assign(source,{x:0,z:0,yaw:0,pitch:0,hp:100,nextShot:0});
 Object.assign(target,{x:outcome==='hit'||outcome==='shield'?0:10,z:-2,hp:100,shieldUntil:outcome==='shield'?match.time+1000:0});
 assert(match.shoot(source));
 const shot=match.events.filter(e=>e.type==='shot').at(-1);
 assert.equal(shot.knifeOutcome,outcome==='shield'?'air':outcome);
 assert.equal(target.hp<100,outcome==='hit');
}
for(const [weapon,distance,radius] of [['pistol',5,6],['grenade',6.5,7.5]]){
 const match=new OnlineFPS.OnlineMatch(roster.slice(0,2),'host',weapon,22);
 match.advanceTo(3100);
 const source=match.participantActors.get('host'),target=match.participantActors.get('guest');
 match.map.walls=[];match.map.overhangs=[];
 Object.assign(source,{x:0,z:0,hp:100});Object.assign(target,{x:distance,z:0,hp:100,shieldUntil:0});
 match.grenades=[{id:1,owner:source.id,x:0,y:1.1,z:0,vx:0,vy:0,vz:0,until:match.time}];
 match.grenadesStep(0);
 assert(target.hp<100,'blast damages an enemy inside the enlarged range');
 assert.equal(match.effects.find(e=>e.type==='blast').radius,radius);
}
assert.equal(game.actors.length,4);assert.equal(game.participantActors.get('guest').onlineBot,false);assert.equal(game.participantActors.get('bot').onlineBot,true);
const guest=game.participantActors.get('guest'),x=guest.x,z=guest.z;
game.inputFor('guest',{x:1,z:0,yaw:guest.yaw,pitch:0});game.advanceTo(3500);assert(Math.hypot(guest.x-x,guest.z-z)>0);
const attacker=game.participantActors.get('host');guest.shieldUntil=0;guest.hp=1;game.damage(attacker.id,guest,100);assert.equal(game.teamScore,1,'ordinary opposing player is worth one point');
assert.equal(game.snapshot().actors.find(a=>a.roomId==='guest').stats.deaths,1);
for(const weapon of Object.keys(OnlineFPS.mapFor)){
 const nine=Array.from({length:9},(_,i)=>({id:'p'+i,name:'P'+i,team:i%2?'red':'blue',host:i===0,bot:i>1}));
 const round=new OnlineFPS.OnlineMatch(nine,'p0',weapon,7);assert.equal(round.actors.length,9);assert.equal(round.settings.map,OnlineFPS.mapFor[weapon]);round.advanceTo(3200);assert.equal(round.snapshot().actors.length,9);
}
// A full live room uses exactly twelve seats and respawns on its own side on every weapon map.
const fullRoom=['blue','red'].flatMap(team=>Array.from({length:6},(_,slot)=>({
 id:team+slot,name:team+slot,team,seat:team+'-'+slot,
 host:team==='blue'&&slot===0,bot:team==='red'||slot>0,kind:team==='red'&&slot===0?'boss':undefined
})));
for(const weapon of Object.keys(OnlineFPS.mapFor)){
 const round=new OnlineFPS.OnlineMatch(fullRoom,'blue0',weapon,12);
 assert.equal(round.settings.count,6);
 assert.equal(round.map.id,ArenaFPSLayouts[weapon].id);
 assert.equal(new Set(round.actors.map(a=>[a.x,a.z].join())).size,12);
 for(const actor of round.actors){
  const startBank=round.map.starts.slice(0,6);
  const side=actor.team==='ai'?-1:1;
  assert(startBank.some(([x,z])=>actor.x===side*x&&actor.z===side*z));
  assert(!round.enemies(actor).some(enemy=>round.visible(enemy,actor)));
  assert(round.map.exits.some(([x,z])=>Math.abs(ArenaLab.fpsMath.angle(actor.yaw-Math.atan2(actor.x-side*x,actor.z-side*z)))<1e-8));
 }
 round.advanceTo(33000);
 const snapshot=round.snapshot();
 assert.equal(snapshot.actors.length,12);
 assert(snapshot.teamScore>0&&snapshot.aiScore>0,weapon+' round has no exchange');
 for(const event of round.events.filter(e=>e.type==='respawn')){
  const actor=round.actors.find(a=>a.id===event.actor);
  assert.equal(Math.sign(event.z),actor.team==='ai'?-1:1);
  assert(round.free(event.x,event.z));
 }
}
{
 const round=new OnlineFPS.OnlineMatch(fullRoom,'blue0','sniper',20);
 const player=round.participantActors.get('blue0'),oldLife=player.spawnSerial;
 round.advanceTo(3020);
 round.damage(round.boss.id,player,100);
 round.inputFor('blue0',{yaw:.111,pitch:.955,x:1,spawnSerial:oldLife});
 round.advanceTo(3480);
 assert.equal(player.spawnSerial,oldLife+1);
 const spawnYaw=player.yaw;
 assert.notEqual(spawnYaw,.111);
 assert.equal(player.pitch,0);
 round.inputFor('blue0',{yaw:.111,pitch:.955,x:1,spawnSerial:oldLife});
 round.advanceTo(3500);
 assert.equal(player.yaw,spawnYaw);
 round.inputFor('blue0',{yaw:.111,pitch:.955,spawnSerial:player.spawnSerial});
 round.advanceTo(3520);
 assert.equal(player.yaw,.111);
}
{
 const redHost=[{id:'h',name:'host',team:'red',host:true},{id:'n',name:'개나리',team:'blue',bot:true,kind:'boss'},{id:'g',name:'guest',team:'blue'}];
 const round=new OnlineFPS.OnlineMatch(redHost,'h','pistol',7),h=round.participantActors.get('h'),boss=round.participantActors.get('n');round.advanceTo(3200);boss.shieldUntil=0;boss.hp=1;round.damage(h.id,boss,100);assert.equal(round.teamScore,2,'boss remains worth two with the host on the red team');
}
{
 const round=new OnlineFPS.OnlineMatch(roster.slice(0,2),'host','pistol',7),a=round.participantActors.get('host'),b=round.participantActors.get('guest');
 const cell=round.nav.cells.find(c=>round.free(c.x,c.z)&&round.free(c.x,c.z-2)&&round.wallDistance({x:c.x,y:1.65,z:c.z},{x:0,y:0,z:-1},2)>1.9);assert(cell);
 round.advanceTo(3200);Object.assign(a,{x:cell.x,z:cell.z,yaw:0,pitch:0,nextShot:0});Object.assign(b,{x:cell.x,z:cell.z-2,hp:100,shieldUntil:0});
 assert(round.shoot(a));assert(b.hp<100,'shot from one real participant damages the other');
}
console.log('Online FPS: both teams, human input, shared combat, scoring and snapshots passed.');
