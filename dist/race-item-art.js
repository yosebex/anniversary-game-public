import {itemBoxRows} from './race-items.mjs?v=race-leader-1';

// Small, reusable pit-lane pictograms. All measurements in this atlas are 32 × 32.
export const itemNames={boost:'부스터',missile:'미사일',magnet:'자석',cannon:'캐논',shield:'실드',demon:'대마왕',leaderStrike:'선두 추격탄'};
const palette={boost:'#ffcc60',missile:'#ff936e',magnet:'#ff87b3',cannon:'#c5adff',shield:'#7aebdf',demon:'#da92ff',leaderStrike:'#ffe178'};
const paths={
 boost:['M18 2 5 18h8l-2 12 16-19h-9z'],
 missile:['M27 4c0 9-6 17-14 18l-4-4C11 10 19 4 27 4z','M13 12 6 14l-3 6 8-2m10 1-2 7-6 3 2-8','M8 22 3 28l7-4'],
 leaderStrike:['M3 6l8 5 5-8 5 8 8-5-4 13H7z','M7 21l9 4 9-4-2 5-7 4-7-4z'],
 magnet:['M4 6h6v12a6 6 0 0 0 12 0V6h6v12a12 12 0 0 1-24 0z'],
 cannon:['M5 18 24 6l4 7-19 12z','M9 23h12v4H8z'],
 shield:['M16 3 27 7v8c0 6-5 11-11 15C10 26 5 21 5 15V7z'],
 demon:['M5 4q3 5 6 6h10q3-1 6-6l-1 11 3 5-6 7H9l-6-7 3-5z']
};
const glyphs=new Map();
export function paintItemIcon(canvas,item){
 const c=canvas.getContext('2d'),size=canvas.width;
 c.clearRect(0,0,size,size);c.save();c.scale(size/32,size/32);
 if(itemNames[item]){
  if(!glyphs.has(item))glyphs.set(item,paths[item].map(d=>new Path2D(d)));
  c.fillStyle=palette[item];c.lineWidth=1.3;c.lineJoin='round';c.strokeStyle='#14263d';
  for(const glyph of glyphs.get(item)){c.fill(glyph);c.stroke(glyph);}
  if(item==='magnet'){c.fillStyle='#f5fbff';c.fillRect(4.5,6.6,5,4);c.fillRect(22.5,6.6,5,4);}
  if(item==='missile'){c.fillStyle='#fff2c7';c.beginPath();c.arc(20,11,2.5,0,2*Math.PI);c.fill();}
  if(item==='cannon'){c.fillStyle='#eff0ff';c.beginPath();c.arc(12,25,4.3,0,2*Math.PI);c.fill();c.stroke();}
  if(item==='shield'){c.lineWidth=2;c.strokeStyle='#164f64';c.beginPath();c.moveTo(10.5,15);c.lineTo(14.5,19);c.lineTo(22,11);c.stroke();}
  if(item==='demon'){c.fillStyle='#3e185c';c.fillRect(8,16,6,2.6);c.fillRect(18,16,6,2.6);c.fillRect(13,22,6,2);}
 }else{
  c.strokeStyle='#b2c8d7';c.lineWidth=2;c.setLineDash([3,3]);c.strokeRect(6,6,20,20);
 }
 c.restore();
}

// One transparent texture for both renderers; its footprint stays in course metres.
export function createBoxArt(){
 const image=document.createElement('canvas');image.width=image.height=96;
 const c=image.getContext('2d');c.lineWidth=3;c.lineJoin='round';c.strokeStyle='#1d3550';
 function face(points,fill){c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.closePath();c.fillStyle=fill;c.fill();c.stroke();}
 face([[8,25],[48,6],[88,25],[48,46]],'#b1fff0');
 face([[8,25],[48,46],[48,91],[8,69]],'#39a7c3');
 face([[48,46],[88,25],[88,69],[48,91]],'#ffcb59');
 c.save();c.transform(1,.51,0,1,8,25);c.fillStyle='#fff';c.font='900 36px Arial';c.textAlign='center';c.fillText('?',21,33);c.restore();
 c.save();c.transform(1,-.51,0,1,48,46);c.fillStyle='#3c3652';c.font='900 36px Arial';c.textAlign='center';c.fillText('?',20,32);c.restore();
 return image;
}
export function kartLift(car,now){
 const t=(now-car.airborneFrom)/(car.airborneUntil-car.airborneFrom);
 return t>0&&t<1?4.8*4*t*(1-t):0;
}

export function boxPickupScale(pickup,pass,laneIndex,now,reducedMotion=false){
 if(pickup?.pass!==pass||pickup.laneIndex!==laneIndex||now<pickup.at)return 1;
 if(reducedMotion)return 0;
 const elapsed=now-pickup.at;
 // Brief contact stamp, then collapse before the rear bumper passes the box.
 if(elapsed<20)return 1+.13*elapsed/20;
 return 1.13*Math.max(0,1-(elapsed-20)/105)**1.8;
}

const burstLife=400, haloLife=510;
const shardColors=['#b1fff0','#39a7c3','#ffcb59','#fff6ce'];
const shardPaths=Array.from({length:12},(_,index)=>{
 const angle=index*2.399963;
 return {side:Math.cos(angle),forward:Math.sin(angle),rise:.8+(index%4)*.33,color:shardColors[index%shardColors.length]};
});
function drawPickup(c,pickup,own,course,age,project,reducedMotion){
 if(!reducedMotion&&age<burstLife){
  const rows=itemBoxRows(course),row=rows[pickup.pass%rows.length];
  const lane=row?.lanes[pickup.laneIndex];
  if(lane!=null){
   const point=course.sample(row.distance,lane),t=age/burstLife;
   const spread=.24+2.8*t;
   c.save();
   c.globalAlpha=1-t;
   const center=project(point.x,point.y+1.6,point.z);
   if(center&&t<.4){
    const radius=Math.min(84,center.k*(.65+t*2.9));
    c.strokeStyle='#fff2a6';c.lineWidth=2.5;
    c.beginPath();c.arc(center.x,center.y,radius,0,2*Math.PI);c.stroke();
   }
   for(const {side,forward,rise,color} of shardPaths){
    const offset=side*spread,travel=forward*spread*.76;
    const shard=project(point.x+point.rightX*offset+point.tx*travel,
     point.y+1.55+rise*6*t*(1-t),point.z+point.rightZ*offset+point.tz*travel);
    if(!shard)continue;
    const size=Math.max(2,Math.min(11,shard.k*.19))*(1-.48*t);
    c.fillStyle=color;c.strokeStyle='#244157';c.lineWidth=1;
    c.beginPath();c.moveTo(shard.x,shard.y-size);c.lineTo(shard.x+size*.85,shard.y);
    c.lineTo(shard.x,shard.y+size);c.lineTo(shard.x-size*.75,shard.y);c.closePath();c.fill();c.stroke();
   }
   c.restore();
  }
 }
 // The local car carries the last pulse forward after the shattering box
 // moves behind the camera. Keep its centre transparent for reading the road.
 const road=course.sample(own.distance,own.lane);
 const light=project(road.x,road.y+.24,road.z);
 if(!light)return;
 const t=age/haloLife;
 const radius=Math.min(105,light.k*(1.28+(reducedMotion ? .25 : t*1.38)));
 c.save();
 c.globalAlpha=.85*(1-t);c.strokeStyle=palette[pickup.item]??'#ffcb59';
 c.lineWidth=reducedMotion?2.5:3.7-1.8*t;
 c.beginPath();c.ellipse(light.x,light.y,radius,radius*.37,0,0,2*Math.PI);c.stroke();
 if(!reducedMotion){
  c.globalAlpha*=.6;c.strokeStyle='#fff7d4';c.lineWidth=1.7;
  c.beginPath();c.ellipse(light.x,light.y,radius*.88,radius*.32,0,0,2*Math.PI);c.stroke();
 }
 c.restore();
}

export class ItemOverlay {
 constructor(canvas){this.canvas=canvas;this.ctx=canvas?.getContext('2d');}
 draw(cars,own,course,now,project,lockMs,reducedMotion=false){
  if(!this.ctx)return;
  const canvas=this.canvas,c=this.ctx,w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const pixel=Math.min(window.devicePixelRatio||1,1.5);
  if(canvas.width!==Math.round(w*pixel)||canvas.height!==Math.round(h*pixel)){
   canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  }
  const aiming=own.itemArmed&&(own.item==='missile'||own.item==='magnet');
  const pickupAge=now-own.boxPickup?.at;
  const showingPickup=pickupAge>=0&&pickupAge<haloLife;
  const active=aiming||showingPickup||cars.some(car=>car.shieldUntil>now||car.magnetUntil>now||car.missileAt>now||
   (car.itemEvent?.at>now-430&&['cannon','blocked','hit'].includes(car.itemEvent.kind)));
  if(!active&&!this.painted)return;
  c.clearRect(0,0,w,h);
  this.painted=active;
  if(!active)return;
  if(showingPickup)drawPickup(c,own.boxPickup,own,course,pickupAge,project,reducedMotion);
  const dots=new Map(),incomingStrikes=new Map();
  for(const car of cars){
   if(car.missileItem==='leaderStrike'&&car.missileAt>now)incomingStrikes.set(car.missileTargetId,car);
   const delta=car.distance-own.distance;
   const gap=delta-Math.round(delta/course.length)*course.length;
   if(car.id!==own.id&&(Math.abs(gap)>200||car.finished!=null))continue;
   const road=course.sample(car.distance,car.lane),dot=project(road.x,road.y+.85+kartLift(car,now),road.z);
   if(dot&&dot.k>0&&dot.x>-90&&dot.x<w+90&&dot.y>-90&&dot.y<h+90)dots.set(car.id,dot);
  }
  for(const car of cars){
   const dot=dots.get(car.id);if(!dot)continue;
   const event=car.itemEvent,age=now-event?.at;
   // Mark the target even when the attacker is off-camera or a full lap away.
   const strike=incomingStrikes.get(car.id);
   if(strike){
    const t=Math.max(0,(now-strike.missileFrom)/(strike.missileAt-strike.missileFrom));
    const radius=Math.min(68,Math.max(16,dot.k*1.9))*(reducedMotion?1:1.35-.45*t);
    c.save();c.translate(dot.x,dot.y);c.lineWidth=3;c.strokeStyle=palette.leaderStrike;
    for(let i=0;i<4;i++){
     c.beginPath();c.arc(0,0,radius,i*Math.PI/2+.15,(i+1)*Math.PI/2-.15);c.stroke();
    }
    if(!reducedMotion){
     const tip=-radius-4-(1-t)*40;
     c.beginPath();c.moveTo(-5,tip-6);c.lineTo(0,tip);c.lineTo(5,tip-6);c.stroke();
    }
    c.restore();
   }
   if(car.shieldUntil>now){
    const r=Math.max(4,dot.k*1.65);
    c.save();c.translate(dot.x,dot.y);c.scale(1,.81);c.beginPath();c.arc(0,0,r,0,Math.PI*2);
    c.fillStyle='rgba(95,255,231,.13)';c.fill();c.strokeStyle='#83faec';c.lineWidth=2;c.stroke();
    c.beginPath();c.arc(0,0,r*.90,3.5,4.55);c.lineWidth=3;c.strokeStyle='#e3ffff';c.stroke();c.restore();
   }
   if(car.magnetUntil>now&&dots.has(car.magnetId)){
    const to=dots.get(car.magnetId);
    c.save();c.setLineDash([8,10]);c.lineDashOffset=-now*.065;c.strokeStyle='#ff88bc';c.lineWidth=2.5;
    for(const side of [-1,1]){
     c.beginPath();c.moveTo(dot.x+side*dot.k*.7,dot.y);c.quadraticCurveTo((dot.x+to.x)/2+side*16,(dot.y+to.y)/2-6,to.x+side*to.k*.6,to.y);c.stroke();
    }
    c.restore();
   }
   if(car.missileItem!=='leaderStrike'&&car.missileAt>now&&dots.has(car.missileTargetId)){
    const end=dots.get(car.missileTargetId),t=Math.max(0,(now-car.missileFrom)/(car.missileAt-car.missileFrom));
    const arc=Math.min(60,.18*Math.hypot(end.x-dot.x,end.y-dot.y)+12);
    const point=v=>[dot.x+(end.x-dot.x)*v,dot.y+(end.y-dot.y)*v-arc*Math.sin(Math.PI*v)];
    c.save();c.lineCap='round';c.lineWidth=4;c.strokeStyle='#ff9971';c.beginPath();
    c.moveTo(...point(Math.max(0,t-.15)));c.lineTo(...point(t));c.stroke();
    c.fillStyle='#fff1a8';c.beginPath();c.arc(...point(t),3,0,Math.PI*2);c.fill();c.restore();
   }
   if(age>=0&&age<430&&['cannon','blocked','hit'].includes(event.kind)){
    const t=age/430;
    c.save();c.globalAlpha=1-t;
    const r=(.45+t*2.3)*dot.k;
    c.strokeStyle=event.kind==='blocked'?'#b2fff3':event.kind==='cannon'?'#d6b0ff':'#ffa766';c.lineWidth=2.8;c.beginPath();
    c.ellipse(dot.x,dot.y,r,r*(event.kind==='cannon'?.38:.8),0,0,2*Math.PI);c.stroke();
    c.restore();
   }
  }
  if(!aiming)return;
  const dot=dots.get(own.aimId);
  const locked=own.aimLocked;
  const progress=dot?(locked?1:Math.min(.99,Math.max(0,(now-own.aimSince)/lockMs))):0;
  // The chase camera follows the direction of travel during a slide. Keep
  // the empty sight on the nose, which is the direction used for lock-on.
  const road=course.sample(own.distance,own.lane),yaw=road.yaw-own.heading;
  const sight=dot??project(road.x+Math.sin(yaw)*35,road.y+.85+35*Math.tan(road.slope),road.z+Math.cos(yaw)*35);
  if(!sight)return;
  const x=sight.x,y=sight.y,side=dot?Math.max(13,Math.min(58,dot.k*1.45)):18;
  c.save();c.translate(x,y);c.strokeStyle=locked&&dot?'#ff5a68':'#81ffb6';c.lineWidth=2.6;
  c.shadowColor='#15253b';c.shadowBlur=3;
  for(const sx of [-1,1])for(const sy of [-1,1]){c.beginPath();c.moveTo(sx*(side-7),sy*side);c.lineTo(sx*side,sy*side);c.lineTo(sx*side,sy*(side-7));c.stroke();}
  if(dot){c.beginPath();c.arc(0,0,side+5,-Math.PI/2,-Math.PI/2+2*Math.PI*progress);c.lineWidth=2;c.stroke();}
  c.restore();
 }
}
