(function(root){
 'use strict';
 const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
 const weapons=root.ArenaLab.fpsWeapons;
 const mapFor=Object.freeze({...Object.fromEntries(Object.keys(weapons).map(id=>[id,id])),studio:'studio'});
 const isPrimary=id=>id==='rifle'||id==='sniper';
 const personalFields=['kills','deaths','assists','damage','damageTaken'];
 const viewerSkins=new Set(['elder','robot','slime','pink-rider','long-cat','mad-scientist','hidden-master','plaza-pigeon','office-rookie','schoolgirl','gold-rapper','supply-pilot']);
 function combatCharacter(member,hostTeam){
  if(member.host)return 'yomang';
  if(member.kind==='boss')return 'boss';
  const selected=member.raceConfig?.character;
  if(!member.inLobby&&(!member.bot||member.kind==='audience-bot')&&viewerSkins.has(selected))return selected;
  return member.team===hostTeam?'bot':'bot-enemy';
 }
 function personalValues(actor){
  return Object.fromEntries(personalFields.map(key=>[key,actor.humanTotals[key]+
   (actor.humanFrom?actor.stats[key]-actor.humanFrom[key]:0)]));
 }
 class OnlineMatch extends root.ArenaLab.FPS{
  constructor(roster,hostId,weapon,seed,roundRules){
   const host=roster.find(p=>p.id===hostId&&!p.bot);
   if(!host||!roster.some(p=>p.team!==host.team))throw Error('양 팀 참가자가 필요합니다.');
   if(!Object.hasOwn(mapFor,weapon))throw Error('지원하지 않는 FPS 종목입니다.');
   const allies=[host,...roster.filter(p=>p.id!==hostId&&p.team===host.team)],enemies=roster.filter(p=>p.team!==host.team);
   if(allies.length>6||enemies.length>6)throw Error('각 팀은 6명까지 입장할 수 있습니다.');
   const headToHead=allies.length===1&&enemies.length===1;
   super({count:headToHead?1:6,enemyBots:true,autoHuman:!!host.rehearsalDriver,weapon:weapon==='studio'?'rifle':weapon,map:mapFor[weapon],seed,difficulty:'normal'});
   this.roundRules=roundRules;
   if(roundRules){
    this.playMs=roundRules.playMs;this.countdown=roundRules.countdownMs;
    this.duration=this.countdown+this.playMs;
   }
   this.mode=weapon;
   this.hostId=hostId;this.hostTeam=host.team;this.remoteInputs=new Map();this.participantActors=new Map();
   const boss=enemies.find(p=>p.kind==='boss'),enemyOrder=boss?[boss,...enemies.filter(p=>p!==boss)]:enemies;
   const selected=[];
   const assign=(p,a)=>{a.roomId=p.id;a.seat=p.seat;a.connectionId=p.connectionId;a.roomTeam=p.team;a.displayName=p.name;a.onlineBot=!!(p.bot||p.inLobby);a.networkBoss=p.kind==='boss';a.special=!!p.host||a.networkBoss;a.character=combatCharacter(p,this.hostTeam);selected.push(a);this.participantActors.set(p.id,a);if(!a.onlineBot)this.remoteInputs.set(p.id,{x:0,z:0,yaw:a.yaw,pitch:a.pitch,fire:false,sprint:false,crouch:false,seen:Date.now()});};
   allies.forEach((p,i)=>assign(p,this.actors.find(a=>a.id===i)));
   enemyOrder.forEach((p,i)=>assign(p,this.actors.find(a=>a.id===(i===0?'ai':'enemy-'+i))));
   for(const member of roster)this.participantActors.get(member.id).rehearsalDriving=!!(member.rehearsalDriver||member.rehearsalBot);
   for(const member of roster.filter(p=>!p.bot&&!p.host)){
    const actor=this.participantActors.get(member.id);
    actor.humanId=member.id;
    actor.humanTotals=Object.fromEntries(personalFields.map(key=>[key,0]));
    actor.humanFrom=actor.onlineBot?null:{...actor.stats};
   }
   if(this.mode==='studio')for(const member of roster){
    const actor=this.participantActors.get(member.id);
    actor.primary=isPrimary(member.fpsPrimary)?member.fpsPrimary:actor.onlineBot&&actor.slot%2===1?'sniper':'rifle';
    this.resetLoadout(actor);
   }
   this.actors=selected;this.players=this.players.slice(0,allies.length);for(const p of allies){const a=this.participantActors.get(p.id);this.players[a.id].name=p.name;this.players[a.id].bot=!!p.bot;}
   this.boss=this.actors.find(a=>a.networkBoss)||null;this.bossStats=this.boss?.stats||{};this.captureVisualPrevious();
  }
  actorName(id){return this.actors.find(a=>a.id===id)?.displayName||'참가자';}
  weaponFor(actor){
   return this.mode==='studio'&&actor?.weapon&&Object.hasOwn(weapons,actor.weapon)?weapons[actor.weapon]:this.weapon;
  }
  pointsForKill(target){return this.roundRules||this.mode==='studio'?1:super.pointsForKill(target);}
  resetLoadout(actor){
   actor.primary=actor.nextPrimary??actor.primary;
   actor.weapon=actor.primary;
   actor.magazines={pistol:weapons.pistol.magazine,rifle:weapons.rifle.magazine,sniper:weapons.sniper.magazine};
   actor.ammo=actor.magazines[actor.weapon];
  }
  spawn(actor,initial=false){
   super.spawn(actor,initial);
   if(this.mode==='studio')this.resetLoadout(actor);
  }
  equip(actor,slot){
   const next=slot==='primary'?actor.primary:slot;
   if(next!==actor.primary&&!['pistol','grenade','knife'].includes(next))return false;
   if(actor.weapon===next)return true;
   if(this.weaponFor(actor).reloadMs)actor.magazines[actor.weapon]=actor.ammo;
   actor.weapon=next;
   actor.ammo=actor.magazines[next]??(next==='grenade'?actor.grenade:1);
   actor.burst=0;
   actor.reloadUntil=0;
   actor.coverPlan=null;
   actor.nextShot=Math.max(actor.nextShot,this.time+160);
   return true;
  }
  selectBotWeapon(actor,nearest){
   if(this.mode!=='studio'||actor.reloadUntil||this.time<(actor.nextEquipThink||0))return;
   actor.nextEquipThink=this.time+350;
   const distance=nearest?Math.hypot(nearest.x-actor.x,nearest.z-actor.z):Infinity;
   let slot='primary';
   if(distance<(actor.weapon==='knife'?5.5:3.8))slot='knife';
   else if(actor.primary==='sniper'&&distance<(actor.weapon==='pistol'?10:7))slot='pistol';
   this.equip(actor,slot);
  }
  throwGrenade(id=0){
   if(!super.throwGrenade(id))return false;
   if(this.mode==='studio'){
    const actor=this.actors.find(a=>a.id===id);
    if(actor.weapon==='grenade'){
     this.equip(actor,'primary');
     actor.releaseBeforeFire=true;
    }
   }
   return true;
  }
  syncRoster(players){
   if(this.actors.every(a=>a.seat)&&players.every(p=>p.seat)){
    for(const actor of this.actors){
     const member=players.find(p=>p.seat===actor.seat);if(!member)continue;
     actor.character=combatCharacter(member,this.hostTeam);
     actor.rehearsalDriving=!!(member.rehearsalDriver||member.rehearsalBot);
     const bot=member.bot||!!member.inLobby;
     if(actor.roomId===member.id&&actor.onlineBot===bot&&actor.connectionId===member.connectionId)continue;
     if(actor.humanId){
      actor.humanTotals=personalValues(actor);
      actor.humanFrom=!bot&&member.id===actor.humanId?{...actor.stats}:null;
     }
     this.remoteInputs.delete(actor.roomId);this.participantActors.delete(actor.roomId);
     actor.roomId=member.id;actor.connectionId=member.connectionId;actor.displayName=member.name;actor.onlineBot=bot;
     this.participantActors.set(member.id,actor);
     if(!bot)this.remoteInputs.set(member.id,{x:0,z:0,yaw:actor.yaw,pitch:actor.pitch,fire:false,sprint:false,crouch:false,seen:Date.now()});
     if(actor.team==='humans'&&this.players[actor.id]){this.players[actor.id].name=member.name;this.players[actor.id].bot=bot;}
    }
    return;
   }
   for(const [id,actor] of this.participantActors){
    if(players.some(p=>p.id===id))continue;
    this.remoteInputs.delete(id);this.participantActors.delete(id);
    this.actors=this.actors.filter(a=>a!==actor);
   }
  }
  inputFor(id,input){
   const previous=this.remoteInputs.get(id);if(!previous||!input||typeof input!=='object')return;
   if(input.spawnSerial!==undefined&&input.spawnSerial!==this.participantActors.get(id)?.spawnSerial)return;
   const num=(v,a,b,fallback=0)=>Number.isFinite(v)?clamp(v,a,b):fallback;
   this.remoteInputs.set(id,{x:num(input.x,-1,1),z:num(input.z,-1,1),yaw:num(input.yaw,-Math.PI,Math.PI,previous.yaw),pitch:num(input.pitch,-1.15,1.15,previous.pitch),fire:!!input.fire,sprint:!!input.sprint,crouch:!!input.crouch,seen:Date.now()});
  }
  request(id,action){
   const a=this.participantActors.get(id);
   if(!a||a.onlineBot||typeof action!=='string'||this.status!=='running')return false;
   if(this.mode==='studio'&&action.startsWith('primary:')){
    const primary=action.slice(8);
    if(!isPrimary(primary))return false;
    a.nextPrimary=primary;
    if(this.time<=this.countdown)this.resetLoadout(a);
    return true;
   }
   if(a.hp<=0)return false;
   if(this.mode==='studio'&&action.startsWith('equip:'))return this.equip(a,action.slice(6));
   if(action==='supply')return this.cabinSupply(a);
   if(action==='jump')return this.jump(a);
   if(action==='reload')return this.reload(a.id);
   if(action==='grenade')return this.throwGrenade(a.id);
   return false;
  }
  move(actor,dx,dz,dt,time=this.time){
   const {x,z}=actor;
   super.move(actor,dx,dz,dt,time);
   actor.moving=Math.hypot(actor.x-x,actor.z-z)>.0001;
  }
  movingForShot(actor){return actor.moving;}
  tick(){
   if(this.time<=this.countdown)return;
   for(const a of this.actors){
    if(a.hp<=0){
     a.releaseBeforeFire=true;
     if(this.time<a.deadUntil)continue;
     this.spawn(a);
     const oldInput=this.remoteInputs.get(a.roomId);
     if(oldInput)Object.assign(oldInput,{yaw:a.yaw,pitch:a.pitch,x:0,z:0,sprint:false,crouch:false});
    }
    this.jumpStep(a,.02);
    if(a.reloadUntil&&this.time>=a.reloadUntil){a.ammo=this.weaponFor(a).magazine;a.burst=0;a.reloadUntil=0;}
    if(a.onlineBot||a.rehearsalDriving){this.bot(a);this.move(a,a.moveX,a.moveZ,.02);continue;}
    const v=this.remoteInputs.get(a.roomId);if(!v)continue;
    const stale=Date.now()-v.seen>700,fire=!stale&&v.fire;
    if(!fire){a.releaseBeforeFire=false;if(a.id===0)this.requireFireRelease=false;}
    a.yaw=v.yaw;a.pitch=v.pitch;const x=stale?0:v.x,z=stale?0:v.z;
    this.stance(a,{sprint:!stale&&v.sprint,crouch:!stale&&v.crouch,moving:z>0,fire});
    this.move(a,Math.cos(a.yaw)*x-Math.sin(a.yaw)*z,-Math.sin(a.yaw)*x-Math.cos(a.yaw)*z,.02);
    if(fire&&!a.releaseBeforeFire)this.shoot(a);
   }
   this.grenadesStep(.02);this.effects=this.effects.filter(e=>this.time-e.at<650);
  }
  timeout(){
   if(!this.roundRules){super.timeout();return;}
   const {winner}=this.roundRules.summarize(this.resultRows());
   this.finish(winner==='draw'?'draw':winner===this.hostTeam?'humans':'ai','five-minute-kills');
   this.grenades=[];
  }
  resultRows(){
   return this.actors.map(a=>{
    const row={seat:a.seat,id:a.roomId,name:a.displayName,team:a.roomTeam,
     kills:a.stats.kills,deaths:a.stats.deaths,assists:a.stats.assists,damageDealt:a.stats.damage,damageTaken:a.stats.damageTaken};
    if(a.humanId){
     const {damage,...stats}=personalValues(a);row.personal={id:a.humanId,...stats,damageDealt:damage};
    }
    return row;
   });
  }
  snapshot(){return {type:'state',hatchCharge:this.hatchCharge,time:this.time,status:this.status,winner:this.winner,teamScore:this.teamScore,aiScore:this.aiScore,hostTeam:this.hostTeam,mode:this.mode,weapon:this.weapon.id,map:this.settings.map,
   actors:this.actors.map(a=>({id:a.id,roomId:a.roomId,seat:a.seat,name:a.displayName,roomTeam:a.roomTeam,bot:a.onlineBot,boss:a.networkBoss,host:a.special&&!a.networkBoss,character:a.character,diving:a.diving,supplyUntil:a.supplyUntil||0,x:a.x,y:a.y,z:a.z,yaw:a.yaw,pitch:a.pitch,hp:a.hp,weapon:this.weaponFor(a).id,primary:a.primary,nextPrimary:a.nextPrimary??a.primary,ammo:a.ammo,grenade:a.grenade,reloadUntil:a.reloadUntil,shieldUntil:a.shieldUntil,spawnSerial:a.spawnSerial,crouching:a.crouching,sprinting:a.sprinting,moving:!!a.moving,stats:{...a.stats,damageDealt:a.stats.damage}})),
   effects:this.effects.slice(-35),events:this.events.slice(-25),grenades:this.grenades.map(({id,x,y,z})=>({id,x,y,z}))};}
 }
 root.OnlineFPS={OnlineMatch,mapFor};
})(globalThis);
