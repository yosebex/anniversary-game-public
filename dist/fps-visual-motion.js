const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function renderActorPose(actor,previous,alpha){
 if(!previous||!!actor.diving!==!!previous.diving||previous.id!==actor.id||previous.spawnSerial!==actor.spawnSerial||actor.hp<=0||previous.hp<=0)return {...actor};
 const t=clamp(alpha,0,1),angle=Math.atan2(Math.sin(actor.yaw-previous.yaw),Math.cos(actor.yaw-previous.yaw));
 return {...actor,x:previous.x+(actor.x-previous.x)*t,z:previous.z+(actor.z-previous.z)*t,yaw:previous.yaw+angle*t,pitch:previous.pitch+(actor.pitch-previous.pitch)*t};
}
export function walkWeight(weight,actor,previous,stepMs,dt){
 const valid=previous&&previous.id===actor.id&&previous.spawnSerial===actor.spawnSerial&&previous.hp>0&&actor.hp>0;
 const speed=valid?Math.hypot(actor.x-previous.x,actor.z-previous.z)/(stepMs/1000):0,target=speed>.08?1:0;
 return weight+(target-weight)*(1-Math.exp(-16*clamp(dt,0,.1)));
}
export function allyFadeTarget(observer,actor){
 if(actor.team!=='humans'||actor.id===observer.id)return 1;
 const dx=actor.x-observer.x,dz=actor.z-observer.z,distance=Math.hypot(dx,dz),alignment=(-dx*Math.sin(observer.yaw)-dz*Math.cos(observer.yaw))/Math.max(.01,distance);
 const near=1-smooth(1.2,2.0,distance),ahead=smooth(.86,.96,alignment)*(1-smooth(2.3,6,distance));
 return 1-.72*Math.max(near,ahead);
}
