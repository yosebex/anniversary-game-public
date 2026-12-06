(function(root){
 'use strict';
 const A=root.ArenaLab,TAU=Math.PI*2,clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),wrap=(n,m)=>(n%m+m)%m,angle=n=>wrap(n+Math.PI,TAU)-Math.PI;
 // The same sampled centre line, checkpoints and vehicle physics serve every driver.
 function makeTrack(){
  const knots=[[220,107],[620,87],[819,163],[806,350],[665,421],[532,386],[448,274],[319,386],[155,403],[111,258],[148,151]],points=[];
  for(let i=0;i<knots.length;i++)for(let j=0;j<32;j++){
   const p=knots[(i+knots.length-1)%knots.length],q=knots[i],r=knots[(i+1)%knots.length],s=knots[(i+2)%knots.length],t=j/32,t2=t*t,t3=t2*t;
   const f=k=>.5*(2*q[k]+(-p[k]+r[k])*t+(2*p[k]-5*q[k]+4*r[k]-s[k])*t2+(-p[k]+3*q[k]-3*r[k]+s[k])*t3);
   points.push({x:f(0),y:f(1),s:0});
  }
  let length=0;for(let i=0;i<points.length;i++){points[i].s=length;const a=points[i],b=points[(i+1)%points.length];a.length=Math.hypot(b.x-a.x,b.y-a.y);length+=a.length;}
  return {points,length,width:62,gates:32,laps:3};
 }
 function pointAt(track,d){const s=wrap(d,track.length),ps=track.points;let lo=0,hi=ps.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(ps[mid].s<=s)lo=mid;else hi=mid-1;}const p=ps[lo],q=ps[(lo+1)%ps.length],t=(s-p.s)/p.length,tx=(q.x-p.x)/p.length,ty=(q.y-p.y)/p.length;return {x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t,tx,ty,heading:Math.atan2(ty,tx),s};}
 function project(track,x,y){let best=null;for(let i=0;i<track.points.length;i++){const a=track.points[i],b=track.points[(i+1)%track.points.length],dx=b.x-a.x,dy=b.y-a.y,t=clamp(((x-a.x)*dx+(y-a.y)*dy)/(a.length*a.length),0,1),px=a.x+t*dx,py=a.y+t*dy,d2=(x-px)**2+(y-py)**2;if(!best||d2<best.d2)best={x:px,y:py,s:a.s+t*a.length,d2,heading:Math.atan2(dy,dx)};}return {...best,distance:Math.sqrt(best.d2)};}
 class Race extends A.Match{
  constructor(cfg){super(cfg);this.id='racing';this.duration=93000;this.countdown=3000;this.track=makeTrack();this.totalDistance=this.track.length*this.track.laps;this.gateStep=this.track.length/this.track.gates;this.input={throttle:false,brake:false,steer:0};this.fixedTime=0;this.physicsStep=10;this.effects=[];this.history=[];this.nextHistory=4000;this.slowOwner=null;this.slowUntil=0;this.immuneUntil=0;
   for(const p of this.players)p.stats={pulses:0,blockedPulses:0,supportMs:0,offroadMs:0,resets:0,topSpeed:0,bestProgress:0,finishAtMs:null};
   this.cars=[...this.players.map(p=>this.makeCar(p.id)),this.makeCar('ai')];this.ai=this.cars.at(-1);this.aiProfile={easy:{pace:.83,reaction:180,error:.13},normal:{pace:.94,reaction:130,error:.07},hard:{pace:1,reaction:90,error:.035}}[this.settings.difficulty];
  }
  makeCar(id){const index=id==='ai'?0:id,s=id==='ai'?0:-Math.floor(index/3)*18,lane=id==='ai'?-11:index===0?12:(index%3-1)*15,pt=pointAt(this.track,s);return {id,x:pt.x-pt.ty*lane,y:pt.y+pt.tx*lane,heading:pt.heading,speed:0,course:s,projected:wrap(s,this.track.length),gates:0,progress:0,bestProgress:0,offroad:0,offroadDistance:Math.abs(lane),controls:{throttle:false,brake:false,steer:0},nextThink:0,resetUntil:0,nextReset:0,pulseReadyAt:4500,nextPulseTry:4800+index*650,lane:id==='ai'?-4:index===0?4:(index%3-1)*4,error:0,errorUntil:0,nextError:6000+index*800,lastAdvance:3000,lastBest:0,finishAt:null,lapSplits:[]};}
  setInput({throttle=false,brake=false,steer=0}={}){this.input={throttle:!!throttle,brake:!!brake,steer:clamp(Number(steer)||0,-1,1)};}
  rank(){return this.cars.slice().sort((a,b)=>b.progress-a.progress||(a.id==='ai'?1:b.id==='ai'?-1:a.id-b.id));}
  pulse(id=0,automatic=false){const car=this.cars.find(c=>c.id===id);if(this.status!=='running'||this.time<this.countdown||!car||id==='ai')return {ok:false,message:'출발 신호 뒤에 쓸 수 있어.'};if(id===0&&this.settings.autoHuman&&!automatic)return {ok:false,message:'지금은 내 자리도 자동 진행 중이야.'};if(this.time<car.pulseReadyAt)return {ok:false,message:Math.ceil((car.pulseReadyAt-this.time)/1000)+'초 후에 다시 쓸 수 있어.'};if(this.time<this.immuneUntil){this.players[id].stats.blockedPulses++;return {ok:false,message:'AI 보호막이 사라지면 다시 써 줘.'};}car.pulseReadyAt=this.time+12000;this.slowOwner=id;this.slowUntil=this.time+1100;this.immuneUntil=this.slowUntil+2800;this.players[id].stats.pulses++;this.effects.push({at:this.time,id});this.emit('pulse',{actor:id,durationMs:1100,shieldUntil:this.immuneUntil});return {ok:true,message:'펄스 적중! AI가 잠깐 감속해.'};}
  reset(id=0,automatic=false){const car=this.cars.find(c=>c.id===id);if(this.status!=='running'||this.time<this.countdown||!car||this.time<car.nextReset)return false;const s=car.gates*this.gateStep,pt=pointAt(this.track,s);car.x=pt.x;car.y=pt.y;car.heading=pt.heading;car.speed=0;car.course=s;car.projected=wrap(s,this.track.length);car.offroad=0;car.offroadDistance=0;car.lastAdvance=this.time;car.resetUntil=this.time+1000;car.nextReset=this.time+3000;car.controls={throttle:false,brake:false,steer:0};if(id!=='ai')this.players[id].stats.resets++;this.emit('reset',{actor:id,automatic,gate:car.gates});return true;}
  driver(car){const isAI=car.id==='ai',profile=isAI?this.aiProfile:{pace:.88+(car.id%4)*.018,reaction:150,error:.06},look=26+car.speed*.31,aim=pointAt(this.track,car.course+look),curveA=pointAt(this.track,car.course+20),curveB=pointAt(this.track,car.course+105),bend=Math.abs(angle(curveB.heading-curveA.heading)),lane=car.lane;
   let target=Math.atan2(aim.y+aim.tx*lane-car.y,aim.x-aim.ty*lane-car.x),diff=angle(target-car.heading);
   if(this.time>=car.nextError){car.nextError=this.time+5500+this.random()*7000;car.error=(this.random()-.5)*profile.error*2;car.errorUntil=this.time+300+this.random()*350;this.emit('driver-adjustment',{actor:car.id,bias:Number(car.error.toFixed(3)),until:Math.round(car.errorUntil)});}
   if(this.time<car.errorUntil)diff+=car.error;
   const safe=clamp(182/(1+bend*1.2),72,182)*profile.pace,desired=Math.abs(diff)>1?Math.min(75,safe):safe;
   car.controls={throttle:car.speed<desired-3,brake:car.speed>desired+9,steer:clamp(diff*2.4,-1,1)};car.nextThink=this.time+profile.reaction;
  }
  physics(car,dt){
   if(this.time<car.resetUntil)return;
   const c=car.controls,onRoad=car.offroadDistance<=this.track.width/2,slowed=car.id==='ai'&&this.time<this.slowUntil;
   const limit=onRoad?190:57,accel=c.brake?-190:c.throttle?100:-42;
   car.speed=clamp(car.speed+accel*dt,0,190);if(car.speed>limit)car.speed=Math.max(limit,car.speed-(onRoad?70:180)*dt);if(slowed)car.speed=Math.min(car.speed,65);
   const turning=2.8*Math.min(1,car.speed/55);car.heading=angle(car.heading+c.steer*turning*dt);if(onRoad&&Math.abs(c.steer)>.72&&car.speed>132)car.speed=Math.max(132,car.speed-80*dt);
   const previousCourse=car.course,dx=Math.cos(car.heading)*car.speed*dt,dy=Math.sin(car.heading)*car.speed*dt;car.x=clamp(car.x+dx,35,925);car.y=clamp(car.y+dy,45,475);
   const near=project(this.track,car.x,car.y),delta=angle((near.s-car.projected)/this.track.length*TAU)/TAU*this.track.length;
   if(Math.abs(delta)<=car.speed*dt*2+2){car.course+=delta;car.projected=near.s;}
   car.offroadDistance=near.distance;if(near.distance>this.track.width/2){car.offroad+=dt*1000;if(car.id!=='ai')this.players[car.id].stats.offroadMs+=dt*1000;}else car.offroad=0;
   const gate=(car.gates+1)*this.gateStep;
   if(car.course>=gate&&previousCourse<=gate+3&&car.course<gate+this.gateStep*.65&&near.distance<this.track.width/2+5&&Math.abs(angle(car.heading-near.heading))<Math.PI/2){car.gates++;this.emit('checkpoint',{actor:car.id,gate:car.gates});if(car.gates%this.track.gates===0){car.lapSplits.push(Math.round(this.time-this.countdown));this.emit('lap',{actor:car.id,lap:car.gates/this.track.gates,elapsedMs:Math.round(this.time-this.countdown)});}}
   car.progress=clamp(Math.min(car.course,(car.gates+1)*this.gateStep-.001),0,this.totalDistance);car.bestProgress=Math.max(car.bestProgress,car.progress);
   if(car.id!=='ai'){const p=this.players[car.id];p.stats.topSpeed=Math.max(p.stats.topSpeed,car.speed);p.stats.bestProgress=car.bestProgress;p.contribution=Math.round(car.bestProgress/this.totalDistance*1000+p.stats.supportMs/100);}
   if(car.offroad>=4000)this.reset(car.id,true);
   if(car.gates>=this.track.gates*this.track.laps&&car.course>=this.totalDistance&&car.finishAt===null){car.finishAt=this.time-this.countdown;if(car.id!=='ai')this.players[car.id].stats.finishAtMs=Math.round(car.finishAt);this.emit('car-finish',{actor:car.id,elapsedMs:Math.round(car.finishAt)});}
  }
  tick(){if(this.time<=this.countdown)return;const dt=this.physicsStep/1000;
   for(const car of this.cars){const auto=car.id==='ai'||this.automated(this.players[car.id]);if(auto&&this.time>=car.nextThink)this.driver(car);if(!auto)car.controls={...this.input};this.physics(car,dt);if(car.bestProgress>car.lastBest+5){car.lastBest=car.bestProgress;car.lastAdvance=this.time;}if(auto&&this.time-car.lastAdvance>5000)this.reset(car.id,true);}
   if(this.slowOwner!==null&&this.time<this.slowUntil&&this.ai.speed>5&&this.time>=this.ai.resetUntil){const p=this.players[this.slowOwner];p.stats.supportMs+=this.physicsStep;p.contribution=Math.round(p.stats.bestProgress/this.totalDistance*1000+p.stats.supportMs/100);}
   for(const p of this.players)if(this.automated(p)&&this.time>=this.cars[p.id].nextPulseTry){const car=this.cars[p.id];car.nextPulseTry=this.time+900+this.random()*1100;if(this.ai.progress>car.progress+15&&this.time>=car.pulseReadyAt&&this.time>=this.immuneUntil){this.pulse(p.id,true);}}
   const finished=this.cars.filter(c=>c.finishAt!==null);if(finished.length){const first=Math.min(...finished.map(c=>c.finishAt)),humans=finished.some(c=>c.id!=='ai'&&c.finishAt===first),ai=finished.some(c=>c.id==='ai'&&c.finishAt===first);this.finish(humans&&ai?'draw':humans?'humans':'ai','first-finish');}
   if(this.time>=this.nextHistory){this.nextHistory+=1000;this.history.push({at:this.time,cars:this.cars.map(c=>({id:c.id,x:Number(c.x.toFixed(1)),y:Number(c.y.toFixed(1)),progress:Math.round(c.progress),speed:Number(c.speed.toFixed(1)),gate:c.gates}))});}
   this.effects=this.effects.filter(e=>this.time-e.at<800);
  }
  advanceTo(ms){if(this.status!=='running'||!Number.isFinite(ms))return;const target=clamp(ms,this.fixedTime,this.duration);while(this.fixedTime+this.physicsStep<=target&&this.status==='running'){this.fixedTime+=this.physicsStep;this.time=this.fixedTime;this.tick();}if(this.status==='running'&&this.time>=this.duration)this.timeout();}
  timeout(){this.finish('draw','race-time-limit');}
  exportState(){return {track:{length:this.track.length,width:this.track.width,laps:this.track.laps,checkpointsPerLap:this.track.gates},cars:this.cars.map(c=>({id:c.id,x:c.x,y:c.y,heading:c.heading,speed:c.speed,progress:c.progress,bestProgress:c.bestProgress,gates:c.gates,finishAtMs:c.finishAt,lapSplits:c.lapSplits})),history:this.history,rules:{countdownMs:3000,raceLimitMs:90000,firstHumanFinishWins:true,alliedCollision:false,vehicle:{maxSpeed:190,acceleration:100,braking:190,offroadLimit:57},pulse:{durationMs:1100,cooldownMs:12000,shieldMs:2800},resetStopMs:1000,provisionalContribution:'round(bestProgress / totalDistance * 1000 + supportMs / 100)'},aiProfile:this.aiProfile};}
 }
 const create=A.create;A.Race=Race;A.racingTrack={makeTrack,pointAt,project};A.create=(id,cfg)=>id==='racing'?new Race(cfg):create(id,cfg);
})(globalThis);
