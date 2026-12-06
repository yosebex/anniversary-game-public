(function(root){
 'use strict';
 const A=root.ArenaLab,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),angle=n=>Math.atan2(Math.sin(n),Math.cos(n));
 const ACTOR_HIT_BOX=Object.freeze({bottom:.12,width:.76,depth:.76,height:1.7,headThreshold:1.38});
 const MOTION=Object.freeze({walk:4,sprint:6.2,crouch:2.2,standingEye:1.52,crouchEye:.98,crouchHeight:1.1,crouchHead:.86,respawnMs:450,shieldMs:800});
 function hitBox(a){const box=a.crouching?{...ACTOR_HIT_BOX,height:MOTION.crouchHeight,headThreshold:MOTION.crouchHead}:ACTOR_HIT_BOX;return {...box,bottom:box.bottom+(a.y||0),headThreshold:box.headThreshold+(a.y||0)};}
 const GRENADE=Object.freeze({horizontalSpeed:18, liftSpeed:10, wallBounce:.78, maxHorizontalStep:.18});
 function eyeHeight(a){return (a.y||0)+(a.crouching?MOTION.crouchEye:MOTION.standingEye);}
 const WEAPONS=Object.freeze({
  knife:{id:'knife',name:'칼',magazine:1,intervalMs:480,reloadMs:0,bodyDamage:55,headDamage:55,range:2.5},
  sniper:{id:'sniper',name:'저격소총',magazine:4,intervalMs:1050,reloadMs:1800,bodyDamage:80,headDamage:100},
  grenade:{id:'grenade',name:'수류탄',magazine:1,intervalMs:1450,reloadMs:0},
  pistol:Object.freeze({id:'pistol',name:'권총',magazine:12,intervalMs:280,reloadMs:1100,bodyDamage:34,headDamage:50}),rifle:Object.freeze({id:'rifle',name:'돌격소총',magazine:30,intervalMs:120,reloadMs:1700,bodyDamage:22,headDamage:36})});
 const MAP={id:'yard-v1',width:32,depth:24,walls:[
  {x:0,z:-12,w:32,d:.6,h:4},{x:0,z:12,w:32,d:.6,h:4},{x:-16,z:0,w:.6,d:24,h:4},{x:16,z:0,w:.6,d:24,h:4},
  {x:-4,z:0,w:3,d:2.5,h:2.4},{x:4,z:0,w:3,d:2.5,h:2.4},
  {x:0,z:-4.3,w:3.5,d:1.6,h:2.3},{x:0,z:4.3,w:3.5,d:1.6,h:2.3},
  {x:-10,z:-5,w:2,d:4,h:2.1},{x:10,z:5,w:2,d:4,h:2.1},
  {x:-10,z:6,w:4,d:1.5,h:1.15},{x:10,z:-6,w:4,d:1.5,h:1.15}
 ],spawns:[[-13,-9],[-6,-9],[1,-9],[8,-9],[13,-9],[-13,0],[13,0],[-13,9],[-6,9],[1,9],[8,9],[13,9],[-6,-4],[6,4],[-6,4],[6,-4],[-13,-3],[13,3],[-3,-8],[3,8]]};
 const TEAM_STARTS=[[0,15],[-4,15],[4,15],[-8,15],[8,15],[-12,15],[12,15],[-16,15],[16,15],[19,12]];
 const TEAM_MAP={id:'yard-v2-teams',width:44,depth:36,walls:[
  {x:0,z:-18,w:44,d:.6,h:4},{x:0,z:18,w:44,d:.6,h:4},{x:-22,z:0,w:.6,d:36,h:4},{x:22,z:0,w:.6,d:36,h:4},
  {x:-4,z:0,w:3,d:6,h:2.5},{x:4,z:0,w:3,d:6,h:2.5},
  {x:0,z:-6,w:5,d:1.6,h:2.4},{x:0,z:6,w:5,d:1.6,h:2.4},
  {x:-10,z:-7,w:2,d:7,h:2.5},{x:10,z:7,w:2,d:7,h:2.5},
  {x:-10,z:7,w:2,d:7,h:2.5},{x:10,z:-7,w:2,d:7,h:2.5},
  {x:-16,z:0,w:4,d:2,h:2.3},{x:16,z:0,w:4,d:2,h:2.3},
  {x:-5,z:-11,w:4,d:1.5,h:1.15},{x:5,z:11,w:4,d:1.5,h:1.15},
  {x:5,z:-11,w:3,d:1.5,h:1.8},{x:-5,z:11,w:3,d:1.5,h:1.8},
  {x:-16,z:-9,w:3,d:2,h:1.15},{x:16,z:9,w:3,d:2,h:1.15},
  {x:16,z:-9,w:3,d:2,h:1.15},{x:-16,z:9,w:3,d:2,h:1.15}
 ],spawns:[...TEAM_STARTS,...TEAM_STARTS.map(([x,z])=>[-x,-z]),[-19,-5],[-19,5],[19,-5],[19,5],[-13,-3],[-13,3],[13,-3],[13,3],[-6,-6],[6,6],[-6,6],[6,-6]]};
 // A deliberately oversized fictional cabin for the arcade, independent of real aircraft layouts.
 const AIR_STARTS=[[-9,21],[-6,21],[-3,21],[0,21],[3,21],[6,21],[9,21],[-9,18],[0,18],[9,18]];
 const AIR_MAP={id:'airforce-arcade-v1',name:'에어포스원',width:26,depth:50,ceiling:5.6,starts:AIR_STARTS,previewZ:20,walls:[
  {x:0,z:-25,w:26,d:.6,h:5.6,kind:'shell'},{x:0,z:25,w:26,d:.6,h:5.6,kind:'shell'},
  {x:-13,z:0,w:.6,d:50,h:5.6,kind:'shell'},{x:13,z:0,w:.6,d:50,h:5.6,kind:'shell'},
  ...[-16,-11,-6,6,11,16].flatMap(z=>[-4.6,4.6].map(x=>({x,z,w:3.2,d:1.8,h:1.35,kind:'seats',facing:z<0?1:-1}))),
  ...[-7,7].map(x=>({x,z:0,w:5.2,d:1,h:2.8,kind:'partition'})),
  ...[-10,10].map(z=>({x:0,z,w:3.4,d:1.2,h:2.4,kind:'cabinet'}))
 ],spawns:[...AIR_STARTS,...AIR_STARTS.map(([x,z])=>[-x,-z]),...[-9,0,9].flatMap(x=>[-18,-3,3,18].map(z=>[x,z]))]};
 // Orthogonal shop footprints and counters traced from the approved overhead plan.
 const marketBlocks=[
  [0, -25.85, 78, 2.3],
  [-37.3, -21.7, 3.4, 6],
  [37.45, -21.7, 3.1, 6],
  [-37.25, -12.05, 3.5, 13.3],
  [-17.9, -18.4, 23, 0.6],
  [14.35, -16.85, 28.1, 3.7],
  [36.15, -12.75, 5.7, 11.9],
  [-18.55, -16.9, 21.7, 2.4],
  [-27.85, -15.25, 3.1, 0.9],
  [-14, -15.3, 12.6, 0.8],
  [14.95, -12.9, 26.9, 4.2],
  [-13.35, -14.85, 13.9, 0.1],
  [-23.75, -10.65, 11.3, 0.7],
  [-9, -10.65, 5.2, 0.7],
  [14.35, -10.5, 28.1, 0.6],
  [-17.9, -9.65, 23, 1.3],
  [12.35, -9.6, 24.1, 1.2],
  [-18.1, -8.55, 22.6, 0.9],
  [15.75, -8.6, 17.3, 0.8],
  [15.45, -7.1, 16.7, 2.2],
  [-18.65, -6.8, 21.5, 2.6],
  [36.1, -6.05, 5.8, 1.5],
  [17.45, -5.55, 12.7, 0.9],
  [-18.1, -5.45, 22.6, 0.1],
  [-37.5, -2.95, 3, 4.9],
  [-15.3, -4.25, 17, 2.3],
  [33.75, 0.6, 10.5, 11.8],
  [-11.25, -2.55, 25.1, 1.1],
  [-22.7, -1.45, 2.2, 1.1],
  [-7.25, -1.45, 17.1, 1.1],
  [10.55, -0.75, 6.3, 0.7],
  [21.95, -0.65, 3.7, 0.9],
  [-33.7, 5.8, 10.6, 12.6],
  [11.05, -0.3, 5.3, 0.2],
  [15.55, 1.4, 14.3, 3.2],
  [15.05, 3.55, 15.3, 1.1],
  [-19, 3.6, 9.6, 0.8],
  [-3.4, 3.55, 9.4, 0.7],
  [-6.35, 3.95, 3.5, 0.1],
  [-14.2, 5.45, 19.2, 2.9],
  [15.6, 5.95, 16.4, 3.7],
  [37.4, 8.1, 3.2, 3.2],
  [-14.3, 9.5, 19, 5.2],
  [15.35, 8.1, 16.9, 0.6],
  [15.9, 9.35, 18, 1.9],
  [37.6, 16.35, 2.8, 13.3],
  [12.8, 10.85, 24.2, 1.1],
  [16.05, 13.8, 30.7, 4.8],
  [-36.55, 13.15, 4.9, 2.1],
  [-14.75, 13.75, 18.1, 3.3],
  [-36.75, 19.15, 4.5, 9.9],
  [-15.25, 16.05, 19.1, 1.3],
  [16.8, 17.65, 29.2, 2.9],
  [-17.45, 16.75, 23.5, 0.1],
  [-17, 17.75, 24.4, 1.9],
  [-25.7, 19.25, 7, 1.1],
  [-10.1, 19.25, 10.6, 1.1],
  [16.05, 19.45, 30.7, 0.7],
  [36.15, 23.85, 5.7, 1.7],
  [-36.1, 24.4, 5.8, 0.6],
  [-11.95, 25.1, 54.1, 0.8],
  [30.95, 25.1, 16.1, 0.8],
  [0, 26.25, 78, 1.5]
 ].map(([x,z,w,d])=>({x,z,w,d,h:z< -24?.28:4.8,kind:"building"}));
 const marketStalls=[
  [-23.3, -14.85, 6, 1.7],
  [-14.85, -11.1, 6.5, 1.6],
  [-6.4, -16.5, 2.6, 3.2],
  [0.25, -12.9, 2.5, 4.2],
  [-6.5, -6.8, 2.8, 2.6],
  [7.3, 1.3, 2.2, 3.4],
  [-18.7, -1, 5.8, 2],
  [-11.15, 3.05, 6.1, 1.9],
  [8.7, -5.1, 4.8, 1.8],
  [16.9, -1.25, 6.4, 2.1],
  [23.8, 1.95, 2.2, 4.3],
  [-4.45, 14.45, 2.5, 4.7],
  [0.9, 17.65, 2.6, 2.9],
  [-18.8, 19.75, 6.8, 2.1],
  [19, 24.5, 7.8, 2],
  [32.85, 16.5, 2.3, 3.4]
 ].map(([x,z,w,d],shop)=>({x,z,w,d,h:1.18,kind:"stall",shop}));
 const marketStarts=[0,-5,6,-10,12,-16,17,-21,22,28].map(x=>[x,22]);
 const MARKET_MAP={id:"namdaemun-lanes-v2",name:"남대문시장",width:78,depth:54,previewZ:20.4,starts:marketStarts,
 walls:[...marketBlocks,...marketStalls],overhangs:marketStalls.map(s=>({x:s.x,z:s.z,w:s.w+.36,d:s.d+.36,h:.12,y:2.8})),
 spawns:[...marketStarts,...marketStarts.map(([x,z])=>[-x,-z]),[-32,0],[-26,6],[26,-2],[4,-1],[-2,8]].filter(([x,z])=>![...marketBlocks,...marketStalls].some(b=>Math.abs(b.x-x)<b.w/2+.55&&Math.abs(b.z-z)<b.d/2+.55))};
 function rayBox(o,d,b,max=100){let low=0,high=max;for(const [key,min,maxV] of [['x',b.x-b.w/2,b.x+b.w/2],['y',b.y||0,(b.y||0)+b.h],['z',b.z-b.d/2,b.z+b.d/2]]){const v=d[key];if(Math.abs(v)<1e-9){if(o[key]<min||o[key]>maxV)return null;continue;}let a=(min-o[key])/v,c=(maxV-o[key])/v;if(a>c)[a,c]=[c,a];low=Math.max(low,a);high=Math.min(high,c);if(low>high)return null;}return low;}
 function actorRayDistance(origin,ray,actor,range){
  const bounds=hitBox(actor);
  return rayBox(origin,ray,{x:actor.x,y:bounds.bottom,z:actor.z,w:bounds.width,d:bounds.depth,h:bounds.height},range);
 }
 function flightForces(time){
  const wave=(start,end)=>time<=start||time>=end?0:Math.sin(Math.PI*(time-start)/(end-start));
  return {slope:wave(3000,29000)-wave(275000,303000),sway:wave(130000,152000)*(Math.sin(time*.0038)+.4*Math.sin(time*.0081))};
 }
 function direction(yaw,pitch=0){const c=Math.cos(pitch);return {x:-Math.sin(yaw)*c,y:Math.sin(pitch),z:-Math.cos(yaw)*c};}
 class FPS extends A.Match{
  static playerCounts=[1,4,6,10];
  constructor(cfg){
   super(root.ArenaFPSLayouts?{count:6,...cfg}:cfg);
   const weapon=Object.hasOwn(WEAPONS,cfg?.weapon)?cfg.weapon:'pistol';
   const requestedMap=cfg?.map??weapon;
   const layouts=root.ArenaFPSLayouts||{};
   const classic=root.ArenaAnniversaryMaps||{};
   const map=Object.hasOwn(layouts,requestedMap)||Object.hasOwn(classic,requestedMap)||['airforce','namdaemun'].includes(requestedMap)?requestedMap:'yard';
   this.settings=Object.freeze({...this.settings,enemyBots:cfg?.enemyBots??Object.hasOwn(layouts,map),map,weapon});
   this.weapon=WEAPONS[weapon];this.id=weapon;this.countdown=3000;
   this.playMs=weapon==='grenade'?120000:300000;this.duration=this.countdown+this.playMs;
   const geometry=layouts[map]||classic[map]||(map==='namdaemun'?MARKET_MAP:map==='airforce'?AIR_MAP:this.settings.enemyBots?TEAM_MAP:MAP);
   this.map=JSON.parse(JSON.stringify(geometry));
   this.fixedTime=0;this.stepMs=20;this.teamScore=0;this.aiScore=0;this.input={x:0,z:0,fire:false,sprint:false,crouch:false};this.hatchCharge=0;this.grenades=[];this.effects=[];this.serial=0;this.nextHistory=4000;this.history=[];this.controls=[];this.lastControl='';this.requireFireRelease=false;this.spawnHistory=[];this.nav=this.makeNav();
   for(const p of this.players)p.stats={kills:0,deaths:0,assists:0,damage:0,damageTaken:0,shots:0,hits:0,headshots:0,reloads:0,grenades:0};
   this.actors=[...this.players.map(p=>this.makeActor(p.id)),this.makeActor('ai'),...Array.from({length:this.settings.enemyBots?this.players.length-1:0},(_,i)=>this.makeActor('enemy-'+(i+1)))];this.boss=this.actors.find(a=>a.id==='ai');this.bossStats=this.boss.stats;
   this.profile={easy:{reaction:650,error:.115,turn:1.8},normal:{reaction:430,error:.066,turn:2.3},hard:{reaction:260,error:.034,turn:2.8}}[this.settings.difficulty];
   this.actors.forEach(a=>this.spawn(a,true));this.captureVisualPrevious();
  }
  remainingPlayMs(time=this.time){return Math.max(0,this.duration-Math.max(this.countdown,time));}
  makeActor(id){const enemy=typeof id==='string',slot=id==='ai'?0:enemy?Number(id.slice(6)):id;return {id,team:enemy?'ai':'humans',slot,crouching:false,sprinting:false,deadUntil:0,lastDeath:null,stats:enemy?{kills:0,deaths:0,assists:0,damage:0,damageTaken:0,shots:0,hits:0,headshots:0,reloads:0,grenades:0}:this.players[id].stats,x:0,z:0,yaw:0,pitch:0,hp:100,ammo:12,grenade:1,reloadUntil:0,nextShot:0,shieldUntil:0,spawnSerial:0,lastSpawn:0,damageBy:{},nextThink:0,seenAt:0,target:null,aimReady:0,path:[],nextPath:0,goal:null,moveX:0,moveZ:0};}
  isAI(id){return typeof id==='string';}
  statsFor(id){return this.actors.find(a=>a.id===id).stats;}
  actorName(id){return id==='ai'?'개나리':this.isAI(id)?'적군 봇 '+String(this.actors.find(a=>a.id===id).slot).padStart(2,'0'):this.players[id].name;}
  free(x,z,r=.36){const hx=this.map.width/2-.7,hz=this.map.depth/2-.7;if(x< -hx+r||x>hx-r||z< -hz+r||z>hz-r)return false;return !this.map.walls.some(w=>x>w.x-w.w/2-r&&x<w.x+w.w/2+r&&z>w.z-w.d/2-r&&z<w.z+w.d/2+r);}
  wallDistance(o,d,max=80){let nearest=max;for(const b of [...this.map.walls,...(this.map.overhangs||[])]){const t=rayBox(o,d,b,max);if(t!==null)nearest=Math.min(nearest,t);}if(this.map.ceiling){for(const y of [this.map.ceiling,-.15]){const t=rayBox(o,d,{x:0,z:0,y,w:this.map.width,d:this.map.depth,h:.15},max);if(t!==null)nearest=Math.min(nearest,t);}}return nearest;}
  weaponFor(){return this.weapon;}
  crosshairEnemy(shooter,actors,time,origin,ray){
   const weapon=this.weaponFor(shooter);
   if(!weapon.reloadMs||!shooter||shooter.hp<=0||time<=this.countdown||shooter.reloadUntil>time||shooter.shieldUntil>time)return false;
   const range=weapon.range||70;
   let nearest=range,front=null;
   for(const actor of actors){
    if(actor.id===shooter.id||actor.hp<=0||!!actor.diving!==!!shooter.diving)continue;
    const distance=actorRayDistance(origin,ray,actor,nearest);
    if(distance!==null&&distance<nearest){nearest=distance;front=actor;}
   }
   return !!front&&(front.roomTeam??front.team)!==(shooter.roomTeam??shooter.team)&&
    front.shieldUntil<=time&&this.wallDistance(origin,ray,range)>nearest;
  }
  visible(a,b){const dx=b.x-a.x,dz=b.z-a.z,dist=Math.hypot(dx,dz);if(dist<.01)return true;return this.wallDistance({x:a.x,y:eyeHeight(a),z:a.z},{x:dx/dist,y:((b.y||0)+(b.crouching?.8:1.25)-eyeHeight(a))/Math.max(.01,dist),z:dz/dist},dist)>=dist-.1;}
  enemies(a){return this.actors.filter(b=>a.team!==b.team&&b.hp>0&&!!a.diving===!!b.diving);}
  spawn(a,initial=false){
   let place;if(initial){if(this.map.starts){const [x,z]=this.map.starts[a.slot];place=a.team==='ai'?[-x,-z]:[x,z];}else if(this.settings.enemyBots){const [x,z]=TEAM_STARTS[a.slot];place=a.team==='ai'?[-x,-z]:[x,z];}else place=a.id==='ai'?[1,-9]:[[1,9],[-6,9],[8,9],[-13,9],[13,9],[-4,7],[4,7],[-13,4],[13,7],[-6,6]][a.id];}else{const c=this.pickSpawn(a);place=[c.x,c.z];a.spawnChoice=c;}
   a.diving=false;[a.x,a.z]=place;a.y=0;a.vy=0;a.yaw=Math.atan2(a.x,a.z);a.pitch=0;a.hp=100;a.deadUntil=0;a.crouching=false;a.sprinting=false;a.ammo=this.weapon.magazine;a.coverPlan=null;a.burst=0;a.lastFired=-10000;a.grenade=1;a.reloadUntil=0;a.nextShot=this.time+200;a.shieldUntil=initial?this.countdown:this.time+MOTION.shieldMs;a.spawnSerial++;a.lastSpawn=this.time;a.damageBy={};a.path=[];a.goal=null;a.nextThink=this.time+180;a.target=null;a.moveX=0;a.moveZ=0;
   a.pathGoal=null;a.nextPath=0;a.lastSeen=null;a.seenAt=-Infinity;a.combatUntil=0;a.sideUntil=0;
   if(this.map.rally?.length){
    const [x,z]=this.map.rally[(a.slot+a.spawnSerial-1)%this.map.rally.length];
    const side=a.team==='ai'?-1:1;
    a.goal={x:side*x,z:side*z};a.nextPath=0;
    let closest=Infinity;
    for(const [exitX,exitZ] of this.map.exits){
     const exit={x:side*exitX,z:side*exitZ};
     const distance=Math.hypot(a.x-exit.x,a.z-exit.z);
     if(distance>=closest||!this.visible(a,exit))continue;
     a.yaw=Math.atan2(a.x-exit.x,a.z-exit.z);closest=distance;
    }
   }
   if(!initial){this.spawnHistory.push({at:this.time,x:a.x,z:a.z,actor:a.id});this.spawnHistory=this.spawnHistory.filter(p=>this.time-p.at<12000);}if(!initial&&a.id===0&&!this.settings.autoHuman){this.input.fire=false;this.requireFireRelease=true;}if(!initial)this.emit('respawn',{actor:a.id,x:a.x,z:a.z,yaw:a.yaw,spawnSerial:a.spawnSerial,shieldUntil:a.shieldUntil,selection:a.spawnChoice,fireReleaseRequired:a.id===0&&!this.settings.autoHuman});
  }
  pickSpawn(a){
   this.spawnHistory=this.spawnHistory.filter(p=>this.time-p.at<12000);
   const enemies=this.enemies({...a,diving:false}),candidates=[];
   const occupied=(x,z)=>this.actors.some(b=>b!==a&&b.hp>0&&Math.hypot(x-b.x,z-b.z)<1.8);
   if(this.map.graybox){
    const side=a.team==='ai'?-1:1;
    for(const [x,z] of [...this.map.starts.slice(0,Math.max(6,this.settings.count)),...(this.map.reserves||[])]){
     candidates.push({x:side*x,z:side*z});
    }
    if(candidates.every(c=>occupied(c.x,c.z))){
     for(const cell of this.nav.cells){
      if(cell.z*side>this.map.depth*.25&&!occupied(cell.x,cell.z))candidates.push({x:cell.x,z:cell.z});
     }
    }
   }else{
    const used=new Set(),attempts=Math.min(160,this.nav.cells.length);
    for(let n=0;n<attempts;n++){const i=Math.floor(this.random()*this.nav.cells.length);if(used.has(i))continue;used.add(i);const cell=this.nav.cells[i],x=cell.x+(this.random()-.5)*.6,z=cell.z+(this.random()-.5)*.6;if(this.free(x,z))candidates.push({x,z});}
    for(const [x,z]of this.map.spawns)if(this.free(x,z))candidates.push({x,z});
   }
   for(const c of candidates){c.occupied=occupied(c.x,c.z);c.seen=enemies.filter(b=>this.visible(b,{...c,crouching:false})).length;c.nearest=enemies.length?Math.min(...enemies.map(b=>Math.hypot(c.x-b.x,c.z-b.z))):30;const recent=this.spawnHistory.filter(p=>Math.hypot(c.x-p.x,c.z-p.z)<4).length,deathDistance=a.lastDeath?Math.hypot(c.x-a.lastDeath.x,c.z-a.lastDeath.z):20;c.score=Math.min(c.nearest,16)-c.seen*12-recent*6-Math.max(0,6-deathDistance)*2;}
   const empty=candidates.filter(c=>!c.occupied),pool=empty.length?empty:candidates,safe=pool.filter(c=>c.seen===0&&c.nearest>=7),hidden=pool.filter(c=>c.seen===0),ranked=(safe.length?safe:hidden.length?hidden:pool).sort((a,b)=>b.score-a.score),top=ranked.filter(c=>c.score>=ranked[0].score-4).slice(0,12),c=top[Math.floor(this.random()*top.length)];return {x:c.x,z:c.z,visibleEnemies:c.seen,nearestEnemy:Number(c.nearest.toFixed(2)),fallback:safe.length?'hidden-distant':hidden.length?'hidden':'least-exposed'};
  }
  jump(a){if(this.status!=='running'||this.time<=this.countdown||!a||a.hp<=0||a.y>0||a.vy>0)return false;a.vy=5;return true;}
  jumpStep(a,dt){if(a.diving)return;if(!a.vy&&!a.y)return;a.vy-=15*dt;a.y=Math.max(0,(a.y||0)+a.vy*dt);if(a.y===0)a.vy=0;}
  stance(a,{crouch=false,sprint=false,moving=false,fire=false}={}){a.crouching=!!crouch;a.sprinting=!!sprint&&moving&&!a.crouching&&!fire&&a.reloadUntil<=this.time;}
  setInput({x=0,z=0,fire=false,sprint=false,crouch=false}={}){if(!fire)this.requireFireRelease=false;this.input={x:clamp(Number(x)||0,-1,1),z:clamp(Number(z)||0,-1,1),fire:!!fire&&!this.requireFireRelease,sprint:!!sprint,crouch:!!crouch};}
  look(yaw,pitch){if(this.status!=='running'||this.settings.autoHuman||this.actors[0].hp<=0)return;const a=this.actors[0];a.yaw=angle(a.yaw+(Number(yaw)||0));a.pitch=clamp(a.pitch+(Number(pitch)||0),-1.15,1.15);}
  reload(id=0){const a=this.actors.find(a=>a.id===id),weapon=this.weaponFor(a);if(!weapon.reloadMs)return false;if(this.status!=='running'||this.time<this.countdown||!a||a.hp<=0||a.ammo===weapon.magazine||a.reloadUntil>this.time)return false;a.reloadUntil=this.time+weapon.reloadMs;this.emit('reload',{actor:id,weapon:weapon.id,x:a.x,z:a.z,until:a.reloadUntil});this.statsFor(id).reloads++;
   if(this.isBotParticipant(a)&&!a.diving&&!this.map.sniperPosts)a.coverPlan=this.findReloadCover(a);
   return true;}
  movingForShot(a){return a.id===0&&!this.settings.autoHuman?Math.hypot(this.input.x,this.input.z)>.1:Math.hypot(a.moveX,a.moveZ)>.1;}
  shoot(a){const weapon=this.weaponFor(a);if(this.status!=='running'||this.time<this.countdown||a.hp<=0||a.sprinting||(a.id===0&&!this.settings.autoHuman&&this.requireFireRelease)||this.time<a.nextShot||a.reloadUntil>this.time)return false;if(weapon.id==='grenade')return this.throwGrenade(a.id);
   if(a.ammo<=0){this.reload(a.id);return false;}if(weapon.id!=='knife')a.ammo--;a.nextShot=this.time+weapon.intervalMs;a.shieldUntil=0;let spread=0,kick=0;if(weapon.id==='rifle'){a.burst=this.time-a.lastFired>260?1:Math.min(12,(a.burst||0)+1);const moving=this.movingForShot(a);spread=(.006+a.burst*.0025+(moving?.012:0))*(a.crouching?.6:1);kick=Math.min(.026,(a.burst-1)*.003);}a.lastFired=this.time;const d=direction(a.yaw+(spread?(this.random()-.5)*spread*2:0),a.pitch+kick+(spread?(this.random()-.5)*spread:0)),o={x:a.x,y:eyeHeight(a),z:a.z},wall=this.wallDistance(o,d,weapon.range||70);let hit=null,nearest=wall;
   for(const b of this.enemies(a)){const t=actorRayDistance(o,d,b,nearest);if(t!==null&&t<nearest){nearest=t;hit=b;}}
   if(this.map.flight&&!a.diving&&this.hatchCharge<this.map.flight.charges){
    const t=rayBox(o,d,this.map.flight.hatch,nearest);
    if(t!==null&&t<nearest){hit=null;nearest=t;this.hatchCharge++;}
   }
   const end={x:o.x+d.x*nearest,y:o.y+d.y*nearest,z:o.z+d.z*nearest},stats=a.stats;stats.shots++;this.effects.push({type:'shot',weapon:weapon.id,at:this.time,actor:a.id,spawn:a.spawnSerial,x:o.x,y:o.y,z:o.z,...{ex:end.x,ey:end.y,ez:end.z},hit:!!hit});this.emit('shot',{weapon:weapon.id,spread,burst:a.burst||0,actor:a.id,ammo:a.ammo,hit:hit?.id??null,x:a.x,z:a.z,spawn:a.spawnSerial,...(weapon.id==='knife'?{knifeOutcome:hit?(hit.shieldUntil>this.time?'air':'hit'):(wall<(weapon.range||70)-.01?'wall':'air')}:{})});if(nearest<(weapon.range||70)-.01)this.effects.push({type:'impact',at:this.time,x:end.x,y:end.y,z:end.z,kind:hit?'actor':'wall',head:!!hit&&end.y>hitBox(hit).headThreshold});
   if(hit){const head=end.y>hitBox(hit).headThreshold;if(hit.shieldUntil>this.time){this.emit('shield-hit',{actor:a.id,target:hit.id,spawn:hit.spawnSerial});this.effects.push({type:'shield',at:this.time,target:hit.id,spawn:hit.spawnSerial});}this.damage(a.id,hit,head?weapon.headDamage:weapon.bodyDamage,weapon.id,head,end);}return true;
  }
  damage(source,target,amount,kind='pistol',head=false,impact=null,origin=null){if(this.status!=='running'||this.time<this.countdown||target.shieldUntil>this.time||target.hp<=0)return 0;const attacker=this.actors.find(a=>a.id===source);if(!attacker||attacker.team===target.team||(attacker.hp<=0&&kind!=='grenade'))return 0;const dealt=Math.min(target.hp,amount),stats=attacker.stats;target.hp-=dealt;target.stats.damageTaken+=dealt;target.damageBy[source]=(target.damageBy[source]||0)+dealt;stats.damage+=dealt;stats.hits++;if(!this.isAI(source))this.players[source].contribution=stats.damage;if(head)stats.headshots++;const data={actor:source,target:target.id,amount:dealt,hp:target.hp,kind,head,x:target.x,z:target.z,sourceX:origin?.x??attacker.x,sourceZ:origin?.z??attacker.z,spawn:target.spawnSerial,impact:impact||{x:target.x,y:head?1.6:1.05,z:target.z}};this.emit('damage',data);this.effects.push({type:'damage',at:this.time,...data});if(target.hp<=0)this.kill(source,target,kind,head,origin);return dealt;}
  pointsForKill(target){return target.special===undefined?(target.id==='ai'||target.id===0?2:1):(target.special?2:1);}
  kill(source,target,kind,head=false,origin=null){const points=this.pointsForKill(target),attacker=this.actors.find(a=>a.id===source),assists=this.actors.filter(a=>a.id!==source&&a.team===attacker.team&&target.damageBy[a.id]>0).map(a=>a.id);if(target.team==='ai')this.teamScore+=points;else this.aiScore+=points;attacker.stats.kills++;target.stats.deaths++;for(const id of assists)this.statsFor(id).assists++;const viewpoint=target.id===0?{pitch:target.pitch,eyeY:eyeHeight(target),sourcePosition:origin?{x:origin.x,y:origin.y,z:origin.z}:{x:attacker.x,y:eyeHeight(attacker)-.18,z:attacker.z}}:{};this.emit('kill',{actor:source,target:target.id,points,kind,head,...viewpoint,y:target.y||0,teamScore:this.teamScore,aiScore:this.aiScore,x:target.x,z:target.z,yaw:target.yaw,spawn:target.spawnSerial,assists});this.effects.push({type:'death',at:this.time,target:target.id,x:target.x,z:target.z,yaw:target.yaw,spawn:target.spawnSerial});target.hp=0;target.deadUntil=this.time+MOTION.respawnMs;target.lastDeath={x:target.x,z:target.z};target.sprinting=false;target.moveX=target.moveZ=0;if(target.id===0&&!this.settings.autoHuman){this.input.fire=false;this.requireFireRelease=true;}}
  throwGrenade(id=0){const a=this.actors.find(a=>a.id===id);if(this.status!=='running'||this.time<this.countdown||!a||a.hp<=0||a.sprinting||(this.weapon.id==='grenade'?this.time<a.nextShot:a.grenade<1))return false;if(this.weapon.id==='grenade')a.nextShot=this.time+this.weapon.intervalMs;else a.grenade--;a.shieldUntil=0;const d=direction(a.yaw,clamp(a.pitch+.24,-.5,.9)),g={id:++this.serial,owner:id,diving:a.diving,spawn:a.spawnSerial,x:a.x+d.x*.55,y:eyeHeight(a)-.07,z:a.z+d.z*.55,vx:d.x*GRENADE.horizontalSpeed,vy:d.y*GRENADE.liftSpeed+2,vz:d.z*GRENADE.horizontalSpeed,until:this.time+1500};if(!a.diving&&!this.free(g.x,g.z,.13)){g.x=a.x;g.z=a.z;}this.grenades.push(g);a.stats.grenades++;this.emit('grenade',{actor:id,id:g.id,x:a.x,z:a.z});return true;}
  orbFree(x,y,z){if(this.map.flight&&x>this.map.flight.sky.x/2)return true;if(Math.abs(x)>this.map.width/2-.5||Math.abs(z)>this.map.depth/2-.5)return false;return !this.map.walls.some(w=>y<w.h+.12&&x>w.x-w.w/2-.12&&x<w.x+w.w/2+.12&&z>w.z-w.d/2-.12&&z<w.z+w.d/2+.12);}
  grenadesStep(dt){const due=[];for(const g of this.grenades){ // Resolve short horizontal steps so fast throws cannot skip thin scenery.
   if(this.map.flight&&!g.diving){
    const {slope,sway}=flightForces(this.time);
    g.vz+=slope*11*dt;g.vx+=sway*8*dt;
   }
   const steps=Math.max(1,Math.ceil(Math.max(Math.abs(g.vx),Math.abs(g.vz))*dt/GRENADE.maxHorizontalStep));
   const step=dt/steps;
   const incoming={x:g.vx,y:g.vy,z:g.vz};
   for(let i=0;i<steps;i++){
    const nx=g.x+g.vx*step;
    if(this.orbFree(nx,g.y,g.z))g.x=nx;
    else g.vx*=-GRENADE.wallBounce;
    const nz=g.z+g.vz*step;
    if(this.orbFree(g.x,g.y,nz))g.z=nz;
    else g.vz*=-GRENADE.wallBounce;
   }
   const previousY=g.y;
   g.vy-=12*dt;const nextY=g.y+g.vy*dt;if(this.map.overhangs?.some(w=>g.x>w.x-w.w/2-.13&&g.x<w.x+w.w/2+.13&&g.z>w.z-w.d/2-.13&&g.z<w.z+w.d/2+.13&&Math.max(g.y,nextY)>=w.y-.13&&Math.min(g.y,nextY)<=w.y+w.h+.13))g.vy*= -.35;else if(nextY<previousY && this.orbFree(g.x,previousY,g.z) && !this.orbFree(g.x,nextY,g.z)){g.vy=Math.abs(g.vy)*.35;g.vx*=.7;g.vz*=.7;}else g.y=nextY;if(!g.diving&&this.map.ceiling&&g.y>this.map.ceiling-.15){g.y=this.map.ceiling-.15;g.vy=-Math.abs(g.vy)*.35;}if(g.y<.15){g.y=.15;g.vy=Math.abs(g.vy)*.35;const drag=this.map.flight ? .96 : .7;g.vx*=drag;g.vz*=drag;}const impactSpeed=Math.max(
    incoming.x*g.vx<0?Math.abs(incoming.x):0,
    incoming.z*g.vz<0?Math.abs(incoming.z):0,
    incoming.y*g.vy<0&&Math.abs(g.vy-incoming.y)>2?Math.abs(incoming.y):0
   );
   if(impactSpeed>2 && this.time-(g.lastBounceSound??-1000)>100) {
    this.effects.push({type:'grenade-bounce',at:this.time,x:g.x,z:g.z,strength:Math.min(1,impactSpeed/12)});
    g.lastBounceSound=this.time;
   }
   if(this.weapon.id==='grenade'&&this.time>g.until-1180){
    const owner=this.actors.find(a=>a.id===g.owner);
    const contact=this.enemies({...owner,diving:g.diving}).some(a=>Math.hypot(a.x-g.x,(a.y||0)+(a.crouching?.7:1.1)-g.y,a.z-g.z)<1.8);
    if(contact)g.until=this.time;
   }
   if(this.time>=g.until)due.push(g);}for(const g of due){this.grenades=this.grenades.filter(n=>n!==g);this.effects.push({type:'blast',at:this.time,x:g.x,y:g.y,z:g.z,owner:g.owner,radius:this.weapon.id==='grenade'?7.5:6});this.emit('blast',{actor:g.owner,x:g.x,z:g.z});const owner=this.actors.find(a=>a.id===g.owner);for(const target of this.enemies({...owner,diving:g.diving})){const dx=target.x-g.x,dy=(target.y||0)+(target.crouching?.65:1.1)-g.y,dz=target.z-g.z,dist=Math.hypot(dx,dy,dz),clear=dist<.01||this.wallDistance({x:g.x,y:g.y,z:g.z},{x:dx/dist,y:dy/dist,z:dz/dist},dist)>=dist-.1;const paint=this.weapon.id==='grenade',radius=paint?7.5:6;
    if(dist<radius&&clear)this.damage(g.owner,target,Math.round(paint?110*(1-dist/(radius*1.9)):100*(1-dist/(radius*1.3))),'grenade',false,null,g);}}}
  cabinSupply(a){
   const flight=this.map.flight;
   if(!flight||!a||a.hp<=0||a.diving||this.status!=='running'||this.time<=this.countdown||this.time<(a.supplyUntil||0))return false;
   if(Math.hypot(a.x-flight.lounge.x,a.z-flight.lounge.z)>2.55)return false;
   if(a.hp===100&&a.ammo===this.weapon.magazine)return false;
   a.hp=100;a.ammo=this.weapon.magazine;a.reloadUntil=0;a.supplyUntil=this.time+flight.supplyDelay;
   return true;
  }
  enterDive(a){
   const sky=this.map.flight.sky;
   a.diving=true;a.vy=0;a.sprinting=false;a.crouching=false;a.y=10+(a.slot%3);a.z=(a.team==='ai'?-1:1)*(5+a.slot%4);
   a.x=sky.x+(a.slot%5-2)*1.3;a.yaw=a.team==='ai'?Math.PI:0;a.path=[];a.goal=null;
  }
  move(a,x,z,dt,time=this.time){const length=Math.hypot(x,z);if(length>1){x/=length;z/=length;}if(a.hp<=0)return;const flight=this.map.flight;
   if(flight&&a.diving){
    const sky=flight.sky;
    a.x=clamp(a.x+x*6*dt,sky.x-sky.halfWidth,sky.x+sky.halfWidth);
    a.z=clamp(a.z+z*6*dt,-sky.halfDepth,sky.halfDepth);
    a.y=clamp(a.y+Math.sin(a.pitch)*4*dt,sky.minY,sky.maxY);
    return;
   }
   if(flight){
    const {slope,sway}=flightForces(time);
    x+=sway*.42;z*=1+Math.sign(z)*slope*.38;
    if(this.hatchCharge>=flight.charges&&x>.05&&a.x>flight.hatch.x-.82&&Math.abs(a.z-flight.hatch.z)<.95){this.enterDive(a);return;}
   }
   const startX=a.x,startZ=a.z;
   const speed=a.crouching?MOTION.crouch:a.sprinting?MOTION.sprint:MOTION.walk,dx=x*speed*dt,dz=z*speed*dt;
   if(this.free(a.x+dx,a.z))a.x+=dx;
   if(this.free(a.x,a.z+dz))a.z+=dz;
   if(this.map.jumpPads&&time>this.countdown&&a.y===0&&a.vy<=0){
    for(const pad of this.map.jumpPads){
     if(Math.hypot(startX-pad.x,startZ-pad.z)>pad.r&&Math.hypot(a.x-pad.x,a.z-pad.z)<=pad.r){
      a.vy=8.4;
      break;
     }
    }
   }
  }
  makeNav(){
   const cells=[];
   for(let z=-this.map.depth/2+2;z<=this.map.depth/2-2;z++){
    for(let x=-this.map.width/2+2;x<=this.map.width/2-2;x++)if(this.free(x,z,.52))cells.push({x,z});
   }
   const lookup=new Map(cells.map((p,i)=>[p.x+','+p.z,i]));
   const neighbors=cells.map(({x,z})=>[[1,0],[-1,0],[0,1],[0,-1]]
    .map(([dx,dz])=>lookup.get((x+dx)+','+(z+dz))).filter(i=>i!==undefined));
   return {cells,lookup,neighbors};
  }
  walkClear(from,to){
   const radius=.36;
   if(Math.abs(to.x)>this.map.width/2-.7-radius||Math.abs(to.z)>this.map.depth/2-.7-radius)return false;
   const dx=(to.x-from.x)/2,dz=(to.z-from.z)/2,absX=Math.abs(dx),absZ=Math.abs(dz);
   // Sweep the same footprint used by move(), including short cover below eye level.
   for(const wall of this.map.walls){
    const w=wall.w/2+radius,d=wall.d/2+radius;
    const x=from.x+dx-wall.x,z=from.z+dz-wall.z;
    if(Math.abs(x)>=w+absX||Math.abs(z)>=d+absZ)continue;
    if(Math.abs(x*dz-z*dx)<=w*absZ+d*absX)return false;
   }
   return true;
  }
  nearestNavCell(p){
   const {cells,lookup}=this.nav;
   const rounded=lookup.get(Math.round(p.x)+','+Math.round(p.z));
   if(rounded!==undefined&&this.walkClear(p,cells[rounded]))return rounded;
   let best=Infinity,index=-1;
   for(let i=0;i<cells.length;i++){
    const c=cells[i],distance=(c.x-p.x)**2+(c.z-p.z)**2;
    if(distance<best&&this.walkClear(p,c)){best=distance;index=i;}
   }
   return index;
  }
  route(actor,goal){
   if(this.walkClear(actor,goal))return [{x:goal.x,z:goal.z}];
   const {cells,neighbors}=this.nav,start=this.nearestNavCell(actor),end=this.nearestNavCell(goal);
   if(start<0||end<0)return [];
   const parents=new Int32Array(cells.length).fill(-1),queue=[start];
   parents[start]=start;
   for(let n=0;n<queue.length&&parents[end]<0;n++){
    for(const next of neighbors[queue[n]]){
     if(parents[next]>=0)continue;
     parents[next]=queue[n];queue.push(next);
    }
   }
   if(parents[end]<0)return [];
   const path=[{x:goal.x,z:goal.z}];
   for(let i=end;i!==start;i=parents[i])path.push(cells[i]);
   path.push(cells[start]);path.reverse();
   const turns=[];
   let anchor=actor;
   for(let i=1;i<path.length;i++){
    if(!this.walkClear(anchor,path[i])){anchor=path[i-1];turns.push(anchor);}
   }
   turns.push(path[path.length-1]);
   return turns;
  }
  walkTo(actor,goal,stop=.18){
   actor.moveX=actor.moveZ=0;
   if(!goal||Math.hypot(goal.x-actor.x,goal.z-actor.z)<=stop)return false;
   const direct=this.walkClear(actor,goal);
   let waypoint=goal;
   if(direct){actor.path=[];actor.pathGoal=null;}
   else {
    const moved=actor.pathGoal?Math.hypot(goal.x-actor.pathGoal.x,goal.z-actor.pathGoal.z):Infinity;
    if(moved>4||(moved>.65&&this.time>=actor.nextPath)||(!actor.path.length&&this.time>=actor.nextPath)){
     actor.path=this.route(actor,goal);
     actor.pathGoal={x:goal.x,z:goal.z};actor.nextPath=this.time+420;
    }
    while(actor.path.length){
     waypoint=actor.path[0];
     if(Math.hypot(waypoint.x-actor.x,waypoint.z-actor.z)>.15)break;
     if(actor.path[1]&&!this.walkClear(actor,actor.path[1]))break;
     actor.path.shift();
    }
    if(!actor.path.length)return false;
    waypoint=actor.path[0];
    // A dodge or change of controller may have moved us away from the saved route.
    if(!this.walkClear(actor,waypoint)){actor.pathGoal=null;return false;}
   }
   const dx=waypoint.x-actor.x,dz=waypoint.z-actor.z;
   const length=Math.max(Math.hypot(dx,dz),MOTION.sprint*this.stepMs/1000);
   actor.moveX=dx/length;actor.moveZ=dz/length;
   return true;
  }
  findReloadCover(actor){
   const threat=this.enemies(actor).find(enemy=>enemy.id===actor.target);
   if(!threat)return null;
   const start=this.nav.cells[this.nearestNavCell(actor)];
   if(!start)return null;
   const queue=[{...start,path:[]}],visited=new Set([start.x+','+start.z]);
   const reach=Math.floor(this.weaponFor(actor).reloadMs*MOTION.walk/1000);
   for(let i=0;i<queue.length;i++){
    const cell=queue[i];
    const center=cell.path.length?cell:actor;
    const hidden=(dx,dz)=>!this.visible(threat,{x:center.x+dx,z:center.z+dz,crouching:true});
    if(hidden(0,0)&&(!cell.path.length||[[.16,.16],[-.16,.16],[.16,-.16],[-.16,-.16]].every(([dx,dz])=>hidden(dx,dz)))){
     const steps=cell.path;
     return {steps:[...steps],returnSteps:[...steps.slice(0,-1).reverse(),{x:actor.x,z:actor.z}],threat:threat.id};
    }
    if(cell.path.length>=reach)continue;
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
     const next={x:cell.x+dx,z:cell.z+dz},key=next.x+','+next.z;
     if(visited.has(key)||!this.nav.lookup.has(key))continue;
     visited.add(key);queue.push({...next,path:[...cell.path,next]});
    }
   }
   return null;
  }
  followReloadCover(actor){
   const plan=actor.coverPlan;
   if(!plan)return false;
   const loading=actor.reloadUntil>this.time;
   if(!loading&&(!plan.returnUntil||this.time>=plan.returnUntil)){
    if(plan.returnUntil){actor.coverPlan=null;return false;}
    plan.returnUntil=this.time+1500;
   }
   const path=loading?plan.steps:plan.returnSteps;
   if(!loading&&plan.steps.length){actor.coverPlan=null;return false;}
   const threat=this.actors.find(enemy=>enemy.id===plan.threat);
   if(!loading&&(!threat||threat.hp<=0||this.visible(actor,threat))){actor.coverPlan=null;return false;}
   while(path.length&&Math.hypot(path[0].x-actor.x,path[0].z-actor.z)<.15)path.shift();
   if(!path.length&&!loading){actor.coverPlan=null;return false;}
   this.stance(actor,{crouch:loading&&!path.length});
   actor.moveX=actor.moveZ=0;
   if(path.length)this.walkTo(actor,path[0],.12);
   return true;
  }
  selectSniperPost(actor, previousIndex){
   const side=actor.team==='ai'?-1:1;
   const occupied=new Set(this.actors.filter(ally=>ally!==actor&&ally.team===actor.team&&ally.hp>0&&ally.sniperPost?.spawn===ally.spawnSerial).map(ally=>ally.sniperPost.index));
   let best;
   for(const [index,point] of this.map.sniperPosts.entries()){
    const x=point[0]*side,z=point[1]*side;
    const score=Math.hypot(actor.x-x,actor.z-z)+this.random()*8+(occupied.has(index)?90:0)+(index===previousIndex?60:0);
    if(!best||score<best.score)best={x,z,index,score};
   }
   actor.sniperPost={...best,spawn:actor.spawnSerial,arrived:false,hp:actor.hp,shot:actor.lastFired};
   return actor.sniperPost;
  }
  playSniperPost(actor,target){
   let post=actor.sniperPost;
   if(!post||post.spawn!==actor.spawnSerial)post=this.selectSniperPost(actor);
   const injured=actor.hp<post.hp;
   post.hp=actor.hp;
   if(post.arrived&&this.time>=post.moveAt&&actor.reloadUntil<=this.time&&(!target||post.reposition)){
    post=this.selectSniperPost(actor,post.index);
   }
   const distance=Math.hypot(actor.x-post.x,actor.z-post.z);
   if(distance>.18){
    this.stance(actor,{sprint:!target&&distance>3,moving:true});
    this.walkTo(actor,post);
    return;
   }
   actor.moveX=actor.moveZ=0;
   if(!post.arrived){
    post.arrived=true;post.hidden=true;post.until=this.time+300+this.random()*1100;
    post.moveAt=this.time+9000+this.random()*6000;
   }
   if(injured||actor.lastFired!==post.shot){
    post.shot=actor.lastFired;post.hidden=true;post.until=this.time+700+this.random()*550;
    if(injured){post.reposition=true;post.moveAt=Math.min(post.moveAt,post.until);}
   }else if(this.time>=post.until){
    post.hidden=!post.hidden;
    post.until=this.time+(post.hidden?650:1800)+this.random()*900;
   }
   this.stance(actor,{crouch:post.hidden||actor.reloadUntil>this.time});
  }
  isBotParticipant(actor){
   return actor.onlineBot??(actor.team==='ai'||this.automated(this.players[actor.id]));
  }
  isKnifeScout(actor){
   return !this.actors.some(ally=>ally.team===actor.team&&ally.slot>actor.slot&&this.isBotParticipant(ally));
  }
  modeBotTarget(actor,visible){
   if(!visible.length)return null;
   // One teammate keeps checking the far entrances. A skirmish in the middle
   // shouldn't pull every duelist away from the outside loop.
   const side=actor.team==='ai'?-1:1;
   const sweeping=this.isKnifeScout(actor)&&actor.z*side>-this.map.depth/4;
   let best=null,bestScore=Infinity;
   for(const enemy of visible){
    const distance=Math.hypot(enemy.x-actor.x,enemy.z-actor.z);
    const reach=sweeping?this.weaponFor(actor).range+.4:actor.target===enemy.id?13:10;
    if(distance>reach)continue;
    const claimed=this.actors.some(ally=>{
     if(ally===actor||ally.team!==actor.team||ally.hp<=0)return false;
     if(this.isBotParticipant(ally))return ally.target===enemy.id&&this.time-ally.seenAt<600;
     return Math.hypot(ally.x-enemy.x,ally.z-enemy.z)<3.2&&this.visible(ally,enemy);
    });
    const defending=enemy.target===actor.id&&this.time-enemy.seenAt<500;
    if(claimed&&!defending)continue;
    const score=distance+(claimed?7:0)-(actor.target===enemy.id?2:0);
    if(score<bestScore){best=enemy;bestScore=score;}
   }
   return best;
  }
  patrolKnifeLane(actor,target){
   let patrol=actor.knifePatrol;
   const laneCount=this.isKnifeScout(actor)?this.map.outerLoopCount:this.map.patrolLoops.length;
   if(!patrol||patrol.spawn!==actor.spawnSerial){
    const side=actor.team==='ai'?-1:1;
    const occupied=new Set(this.actors.filter(ally=>ally!==actor&&ally.team===actor.team&&ally.hp>0&&ally.knifePatrol?.spawn===ally.spawnSerial).map(ally=>ally.knifePatrol.lane));
    let lane=0,best=Infinity;
    for(let i=0;i<laneCount;i++){
     const [x,z]=this.map.patrolLoops[i][0];
     const cost=Math.hypot(actor.x-x*side,actor.z-z*side)+(occupied.has(i)?16:0)+this.random()*2;
     if(cost<best){lane=i;best=cost;}
    }
    patrol=actor.knifePatrol={spawn:actor.spawnSerial,lane,step:0};
   }
   if(target){
    const distance=Math.hypot(target.x-actor.x,target.z-actor.z);
    this.stance(actor,{sprint:distance>4.2,moving:true});
    this.walkTo(actor,target,1.4);
    return;
   }
   this.stance(actor,{sprint:true,moving:true});
   if(actor.lastSeen&&this.time-actor.lastSeen.at<650){
    if(this.walkTo(actor,actor.lastSeen,.35))return;
    actor.lastSeen=null;
   }
   const loop=this.map.patrolLoops[patrol.lane],side=actor.team==='ai'?-1:1;
   const [x,z]=loop[patrol.step];
   const destination={x:x*side,z:z*side};
   if(Math.hypot(actor.x-destination.x,actor.z-destination.z)>.45){
    this.walkTo(actor,destination,.45);
   }else{
    actor.moveX=actor.moveZ=0;
    patrol.step=(patrol.step+1)%loop.length;
    if(!patrol.step)patrol.lane=(patrol.lane+1)%laneCount;
   }
  }
  modeBot(actor,target){
   if(this.weaponFor(actor).id==='sniper'&&this.map.sniperPosts){
    this.playSniperPost(actor,target);return true;
   }
   if(this.weaponFor(actor).id==='knife'&&this.map.patrolLoops){
    this.patrolKnifeLane(actor,target);return true;
   }
   return false;
  }
  chooseBotTarget(actor,visible){
   const nearest=visible[0],current=visible.find(enemy=>enemy.id===actor.target);
   if(!current){
    // A target crossing a cover edge can disappear for just one simulation tick.
    if(actor.target!==null&&this.time-actor.seenAt<200&&this.actors.some(b=>b.id===actor.target&&b.hp>0))return null;
    return nearest;
   }
   if(current===nearest||this.time<actor.focusUntil)return current;
   const distance=enemy=>Math.hypot(actor.x-enemy.x,actor.z-enemy.z);
   return distance(current)<=distance(nearest)*1.2+1?current:nearest;
  }
  combatMovement(actor,target,distance){
   if(this.weaponFor(actor).id==='knife'){this.walkTo(actor,target,1.25);return;}
   if(this.time<actor.combatUntil&&this.walkTo(actor,actor.goal))return;
   const dx=(target.x-actor.x)/Math.max(.01,distance),dz=(target.z-actor.z)/Math.max(.01,distance);
   if(this.time>=actor.sideUntil){
    actor.side=this.random()<.5?-1:1;actor.sideUntil=this.time+1500+this.random()*1100;
   }
   // Visible over a counter does not mean walkable. Commit to a route around it.
   if(distance>8&&!this.walkClear(actor,target))actor.goal={x:target.x,z:target.z};
   else {
    const forward=distance>8?2.5:distance<3.5?-1.2:0;
    actor.goal=null;
    for(const side of [actor.side,-actor.side]){
     const point={x:actor.x+dx*forward-dz*side*2.3,z:actor.z+dz*forward+dx*side*2.3};
     if(this.walkClear(actor,point)){actor.goal=point;actor.side=side;break;}
    }
    if(!actor.goal&&distance>4)actor.goal={x:target.x,z:target.z};
    if(!actor.goal){
     const nearby=this.nav.neighbors[this.nearestNavCell(actor)]||[];
     actor.goal=nearby.map(i=>this.nav.cells[i]).filter(p=>this.walkClear(actor,p))
      .sort((p,q)=>Math.hypot(q.x-target.x,q.z-target.z)-Math.hypot(p.x-target.x,p.z-target.z))[0];
    }
   }
   actor.combatUntil=this.time+680+actor.slot*26;
   this.walkTo(actor,actor.goal);
  }
  bot(a){
   if(this.map.flight&&!a.diving&&this.hatchCharge>=this.map.flight.charges&&this.actors.some(b=>b.diving&&b.team!==a.team)){
    const hatch=this.map.flight.hatch;
    if(Math.hypot(a.x-hatch.x,a.z-hatch.z)<1.4){a.moveX=1;a.moveZ=clamp(-a.z,-1,1);}
    else {
     this.walkTo(a,{x:hatch.x-.65,z:hatch.z});
    }
    return;
   }
   if(!a.diving&&a.coverPlan&&this.followReloadCover(a))return;
   const ai=a.networkBoss??(a.id==='ai'),profile=ai?this.profile:{reaction:570,error:.095,turn:2.1};
   const distance=b=>Math.hypot(a.x-b.x,a.z-b.z);
   const visible=this.enemies(a).filter(b=>this.visible(a,b)).sort((b,c)=>distance(b)-distance(c));
   this.selectBotWeapon?.(a,visible[0]);
   const weapon=this.weaponFor(a),melee=weapon.id==='knife';
   const target=melee&&this.map.patrolLoops?this.modeBotTarget(a,visible):this.chooseBotTarget(a,visible);
   if(target){
    if(a.target!==target.id){a.aimReady=this.time+profile.reaction;a.focusUntil=this.time+600;}
    a.target=target.id;a.seenAt=this.time;a.lastSeen={x:target.x,z:target.z,at:this.time,id:target.id};
   }else if(this.time-a.seenAt>2000)a.target=null;
   this.stance(a,{sprint:!target&&!!a.goal&&distance(a.goal)>8,moving:true});
   const modeMoved=!a.diving&&this.modeBot(a,target);
   if(target){
    const dist=distance(target),desired=Math.atan2(a.x-target.x,a.z-target.z),diff=angle(desired-a.yaw),step=profile.turn*.02;
    a.yaw=angle(a.yaw+clamp(diff,-step,step));
    a.pitch+=(Math.atan2((target.y||0)+(target.crouching?.76:1.22)-eyeHeight(a),Math.max(1,dist))-a.pitch)*.12;
    if(a.diving){
     const advance=dist>7?.55:0,side=Math.sin(this.time/1200+a.slot*1.9)*.6;
     a.moveX=-Math.sin(desired)*advance+Math.cos(desired)*side;
     a.moveZ=-Math.cos(desired)*advance-Math.sin(desired)*side;
    }else if(!modeMoved)this.combatMovement(a,target,dist);
    const canFire=(!melee||dist<2.8)&&!(this.map.sniperPosts&&a.crouching);
    if(canFire&&this.time>=a.aimReady&&Math.abs(diff)<.15&&this.time>=a.nextShot){const yaw=a.yaw,pitch=a.pitch;a.yaw+= (this.random()-.5)*profile.error*2;a.pitch+=(this.random()-.5)*profile.error;this.shoot(a);a.yaw=yaw;a.pitch=pitch;}
    if(weapon.id!=='grenade'&&!this.map.patrolLoops&&!a.crouching&&a.grenade&&dist>12&&dist<24&&this.time-a.lastSpawn>4500&&this.random()<.006)this.throwGrenade(a.id);
   }else{
    if(!modeMoved){
     if(a.diving){a.moveX=0;a.moveZ=0;}
     else {
      if(a.lastSeen&&a.target!==null&&this.time>=a.combatUntil){
       a.goal=a.lastSeen;
       if(distance(a.goal)<.45)a.target=null;
      }
      if(!a.goal||distance(a.goal)<.45)a.goal=this.nav.cells[Math.floor(this.random()*this.nav.cells.length)];
      if(!this.walkTo(a,a.goal))a.goal=null;
     }
    }
    if(Math.hypot(a.moveX,a.moveZ)>.01){
     const desired=Math.atan2(-a.moveX,-a.moveZ);
     a.yaw=angle(a.yaw+clamp(angle(desired-a.yaw),-.055,.055));
    }
    a.pitch*=.96;
   }
   if(a.ammo===0)this.reload(a.id);
  }
  tick(){if(this.time<=this.countdown)return;const dt=.02,own=this.actors[0],signature=[this.input.x,this.input.z,this.input.fire,this.input.sprint,this.input.crouch,Math.round(own.yaw*100),Math.round(own.pitch*100)].join(',');if(!this.settings.autoHuman&&signature!==this.lastControl){this.controls.push({at:this.time,x:this.input.x,z:this.input.z,fire:this.input.fire,sprint:this.input.sprint,crouch:this.input.crouch,yaw:own.yaw,pitch:own.pitch});this.lastControl=signature;}
   for(const a of this.actors){if(a.hp<=0){if(this.time>=a.deadUntil)this.spawn(a);else continue;}this.jumpStep(a,dt);if(a.reloadUntil&&this.time>=a.reloadUntil){a.ammo=this.weapon.magazine;a.burst=0;a.reloadUntil=0;}if(a.team==='ai'||this.automated(this.players[a.id])){this.bot(a);this.move(a,a.moveX,a.moveZ,dt);}else{const {x,z,fire,sprint,crouch}=this.input;this.stance(a,{sprint,crouch,moving:z>0,fire});this.move(a,Math.cos(a.yaw)*x-Math.sin(a.yaw)*z,-Math.sin(a.yaw)*x-Math.cos(a.yaw)*z,dt);if(fire)this.shoot(a);}}
   this.grenadesStep(dt);this.effects=this.effects.filter(e=>this.time-e.at<(e.type==='death'?650:e.type==='blast'?550:e.type==='damage'?400:e.type==='impact'?180:e.type==='shield'?250:100));if(this.time>=this.nextHistory){this.nextHistory+=1000;this.history.push({at:this.time,teamScore:this.teamScore,aiScore:this.aiScore,actors:this.actors.map(a=>({id:a.id,x:Number(a.x.toFixed(2)),z:Number(a.z.toFixed(2)),hp:a.hp,crouching:a.crouching,sprinting:a.sprinting,deadUntil:a.deadUntil,spawn:a.spawnSerial}))});}
  }
  captureVisualPrevious(){this.visualPrevious=this.actors.map(a=>({id:a.id,diving:a.diving,x:a.x,z:a.z,yaw:a.yaw,pitch:a.pitch,hp:a.hp,spawnSerial:a.spawnSerial}));}
  advanceTo(ms){if(this.status!=='running'||!Number.isFinite(ms))return;const target=clamp(ms,this.fixedTime,this.duration);while(this.fixedTime+20<=target&&this.status==='running'){this.captureVisualPrevious();this.fixedTime+=20;this.time=this.fixedTime;this.tick();}if(this.status==='running'&&this.time>=this.duration)this.timeout();}
  timeout(){this.finish(this.teamScore>this.aiScore?'humans':this.aiScore>this.teamScore?'ai':'draw',this.weapon.id==='grenade'?'two-minute-score':'five-minute-score');this.grenades=[];}
  abort(){super.abort();this.input={x:0,z:0,fire:false,sprint:false,crouch:false};this.grenades=[];}
  export(){return {...super.export(),gameVersion:this.weapon.id==='rifle'?5:4};}
  exportState(){return {presentationVersion:2,map:this.map.id,mapName:this.map.name||'훈련장',mapSize:{width:this.map.width,depth:this.map.depth},teamScore:this.teamScore,aiScore:this.aiScore,bossStats:this.bossStats,actors:this.actors.map(a=>({id:a.id,team:a.team,name:this.actorName(a.id),stats:a.stats,crouching:a.crouching,sprinting:a.sprinting,deadUntil:a.deadUntil,x:a.x,z:a.z,yaw:a.yaw,pitch:a.pitch,hp:a.hp,ammo:a.ammo,grenade:a.grenade,spawnSerial:a.spawnSerial})),history:this.history,controls:this.controls,rules:{playMs:this.playMs,countdownMs:this.countdown,points:{boss:2,yomang:2,other:1},hp:100,weapon:{...this.weapon},magazine:this.weapon.magazine,reloadMs:this.weapon.reloadMs,respawn:'victim-only-after-450ms',respawnDelayMs:MOTION.respawnMs,spawnSelection:this.map.graybox?'team-side-hidden-with-fallback':'dynamic-hidden-distant-with-fallback',movement:{...MOTION},respawnShieldMs:800,respawnFacing:this.map.exits?'visible-team-exit':'arena-center',fireReleaseAfterDeath:true,grenadePerLife:this.weapon.id==='grenade'?null:1,friendlyFire:false,rawContribution:'damage to AI team; kills and assists recorded separately',teamSizes:{humans:this.players.length,ai:this.actors.filter(a=>a.team==='ai').length},botProfile:{reaction:570,error:.095,turn:2.1}},aiProfile:this.profile};}
 }
 A.FPS=FPS;A.fpsWeapons=WEAPONS;A.fpsMath={flightForces,rayBox,direction,angle,actorHitBox:ACTOR_HIT_BOX,hitBox,eyeHeight,motion:MOTION};
})(globalThis);
