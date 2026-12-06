import * as THREE from './vendor/three.module.js';
import {allyFadeTarget} from './fps-visual-motion.js?v=market-surface-03';
import {CombatAudio,FootstepTracker} from './fps-audio.js?v=audio-settings-1';
import {cloneCombatGhost,disposeSceneObject,setCombatFade} from './fps-characters.js?v=market-surface-03';

const HIT_WHITE=new THREE.Color(0xffffff);
const $=id=>document.getElementById(id),clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export class CombatPresentation{
 constructor({game,scene,models,onRespawn,status}){this.game=game;this.scene=scene;this.models=models;this.onRespawn=onRespawn;this.status=status;this.audio=new CombatAudio();this.steps=new FootstepTracker();this.effects=[];this.feedback=new window.ArenaFeedback.CombatFeedback();this.seenImpacts=new WeakSet();this.spawnSerial=0;this.lastShot=-1e6;this.active=false;
  $('fpsReduceMotion').checked=matchMedia('(prefers-reduced-motion:reduce)').matches;
 }
 resumeAudio(){this.audio.resume().then(ok=>{if(!ok&&this.audio.volume)this.status('소리를 시작하지 못했어. 화면을 클릭하고 다시 시도해 줘.');});}
 async previewSound(name){
  if(this.game().status==='running'||!this.audio.volume)return false;
  if(!await this.audio.resume()){this.status('효과음을 불러오지 못했어. 다시 시도해 줘.');return false;}
  if(this.game().status==='running'||!this.audio.volume)return false;
  const [kind,detail]=name.split('-');
  if(!['shot','reload','step','grenade','bounce','blast'].includes(kind))return false;
  this.audio.stop();
  this.audio.play(kind,{weapon:detail,surface:detail,actor:0,x:0,z:0},{x:0,z:0,yaw:0});
  return true;
 }
 dispose(object){disposeSceneObject(object);}
 reset(){this.effects.forEach(e=>this.dispose(e.object));this.effects=[];this.audio.stop();this.steps.reset();this.feedback=new window.ArenaFeedback.CombatFeedback();this.seenImpacts=new WeakSet();this.spawnSerial=this.game().actors[0].spawnSerial;this.lastShot=-1e6;}
 add(object,type,at,duration,data={}){this.scene().add(object);this.effects.push({object,type,at,duration,...data});}
 floating(text,x,y,z,color,at){const c=document.createElement('canvas');c.width=192;c.height=96;const p=c.getContext('2d');p.font='800 48px sans-serif';p.textAlign='center';p.lineWidth=7;p.strokeStyle='#10221c';p.strokeText(text,96,65);p.fillStyle=color;p.fillText(text,96,65);const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;const object=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));object.position.set(x,y,z);object.scale.set(.95,.48,1);this.add(object,'number',at,560,{baseY:y});}
 ghost(e){const index=this.game().actors.findIndex(a=>a.id===e.target),model=this.models()[index];if(!model)return;const root=cloneCombatGhost(model);root.position.set(e.x,(e.y||0)+.02,e.z);root.rotation.set(0,e.yaw,0);this.add(root,'ghost',e.at,620);}
 sparks(e){const root=new THREE.Group(),color=e.kind==='wall'?0xffdf9c:0xcfffb3;for(let i=0;i<5;i++){const p=new THREE.Mesh(new THREE.SphereGeometry(.022,4,3),new THREE.MeshBasicMaterial({color,transparent:true}));p.userData.v=new THREE.Vector3(Math.sin(i*17+e.at)*.55,Math.cos(i*11)*.5,Math.sin(i*7)*.55);root.add(p);}root.position.set(e.x,e.y,e.z);this.add(root,'sparks',e.at,220);}
 events(now){const g=this.game(),start=this.feedback.cursor,cues=this.feedback.consume(g.events,now),events=g.events.slice(start).filter(e=>now-e.at<=650),models=this.models();
  let remote=0;for(const cue of cues){if(cue.kind==='remoteShot'&&remote++>=4)continue;const e=cue.event,occluded=['remoteShot','remoteReload','remoteGrenade','blast'].includes(cue.kind)&&!g.visible(g.actors[0],e);this.audio.play(cue.kind,e,g.actors[0],occluded);}
  for(const e of events){if(e.type==='shot'){if(e.actor===0)this.lastShot=e.at;const i=g.actors.findIndex(a=>a.id===e.actor),m=models[i];if(m&&g.actors[i].spawnSerial===e.spawn)m.fireAt=e.at;}
   if(e.type==='damage'){const i=g.actors.findIndex(a=>a.id===e.target),m=models[i];if(m&&g.actors[i].spawnSerial===e.spawn){m.hitAt=e.at;m.hitPower=e.amount;}if(e.actor===0)this.floating('−'+e.amount,e.impact.x,e.impact.y+.55,e.impact.z,e.head?'#ffe195':'#d2ffbc',e.at);}
   if(e.type==='kill')this.audio.stopReload(e.target);
   if(e.type==='kill'&&(e.target!==0||(g.settings.autoHuman&&$('fpsThirdPerson').checked)))this.ghost(e);
  }
  for(const e of g.effects){
   if(this.seenImpacts.has(e))continue;
   if(e.type==='impact'){this.seenImpacts.add(e);this.sparks(e);}
   if(e.type==='grenade-bounce'){this.seenImpacts.add(e);this.audio.play('bounce',e,g.actors[0],!g.visible(g.actors[0],e));}
  }
  this.steps.update(g,(kind,event,listener,occluded)=>this.audio.play(kind,event,listener,occluded));
 }
 frame({camera,gun,muzzle,dt=1/60}){const g=this.game(),a=g.actors[0],now=g.time,active=g.status==='running';if(a.spawnSerial!==this.spawnSerial){this.spawnSerial=a.spawnSerial;if(active&&!g.settings.autoHuman)this.onRespawn();}
  if(active)this.events(now);else if(this.active)this.audio.stop();this.active=active;
  const v=this.feedback.view(now,a.yaw),blackout=active?window.ArenaFeedback.respawnVeil(v.death,now):0;$('fpsRespawnVeil').style.opacity=String(blackout);$('fpsRespawnVeil').hidden=blackout<=0;$('fpsRespawnVeil').dataset.phase=a.hp<=0?'dead':'return';const veilText=a.hp<=0?'새 위치로 돌아가는 중…':'다시 출전!';if($('fpsRespawnVeilText').textContent!==veilText)$('fpsRespawnVeilText').textContent=veilText;const reduced=$('fpsReduceMotion').checked;
  $('fpsHit').hidden=!active||(!v.hit&&!v.shield);$('fpsHit').classList.toggle('headshot',!!v.hit?.head);$('fpsHit').classList.toggle('protected',!!v.shield&&!v.hit);$('fpsHitMark').textContent=v.hit?'×':'◇';$('fpsHitLabel').textContent=v.hit?(v.hit.target==='ai'?'보스':'적군')+(v.hit.head?' 헤드샷':' 명중')+' −'+v.hit.amount:'보호 중 · 피해 없음';
  $('fpsKillConfirm').hidden=!active||!v.kill;if(v.kill){$('fpsKillConfirm').classList.toggle('assist',v.kill.assist);$('fpsKillTitle').textContent=v.kill.assist?'처치 도움':v.kill.target==='ai'?'보스 처치':'적군 봇 처치';$('fpsKillDetail').textContent='인간 팀 +'+v.kill.points+(v.kill.assist?' · 피해 공헌 기록됨':' · '+g.players[0].stats.kills+' KILL');}
  const facing=active&&a.hp<=0?window.ArenaFeedback.deathView(v.death,now):null;
  const firstPerson=!g.settings.autoHuman||!$('fpsThirdPerson').checked;
  if(facing&&firstPerson&&!reduced)camera.rotation.set(facing.pitch,facing.yaw,0,'YXZ');
  $('fpsLifeEvent').hidden=!active||!v.death;
  if(v.death){
   const who=g.actorName(v.death.actor);
   const zone=window.ArenaFeedback.zoneAt(a.x,a.z,g.map);
   $('fpsRespawnDetail').textContent=facing?who+' · 사망 당시 내 '+facing.side:
    who+'에게 처치됨 · '+(a.hp>0?zone.name+'에서 재등장':'재등장 대기');
  }
  $('fpsIncoming').hidden=!active||!v.hurt;if(v.hurt)$('fpsIncoming').style.transform='translate(-50%,-50%) rotate('+v.bearing+'rad)';
  const hurt=active&&v.hurt?Math.max(0,1-(now-v.hurt.at)/480):0,death=active&&v.death?Math.max(0,1-(now-v.death.at)/650):0;$('fpsDamageFlash').style.opacity=String(Math.max(hurt*.83,death*(facing ? .32 : .9)));
  if(hurt&&!reduced)camera.rotation.z=Math.sin((now-v.hurt.at)/32)*.012*hurt;
  const zone=window.ArenaFeedback.zoneAt(a.x,a.z,g.map);$('fpsZoneName').textContent=zone.name;$('fpsZoneName').style.color=zone.color;const d=window.ArenaLab.fpsMath.direction(facing&&firstPerson&&!reduced?facing.yaw:a.yaw),heading=Math.abs(d.z)>Math.abs(d.x)?d.z<0?'북쪽을 보는 중':'남쪽을 보는 중':d.x<0?'서쪽을 보는 중':'동쪽을 보는 중';$('fpsHeading').textContent=g.settings.map==='airforce'?heading.replace('북쪽','앞쪽').replace('남쪽','뒤쪽').replace('서쪽','왼쪽').replace('동쪽','오른쪽'):heading;
  $('fpsLastEvent').hidden=!active||!v.lastEvent;if(v.lastEvent){$('fpsLastEvent').textContent=v.lastEvent.text;$('fpsLastEvent').dataset.kind=v.lastEvent.kind;}
  $('fpsStage').classList.toggle('low-health',active&&a.hp<=34);$('fpsStage').classList.toggle('recent-respawn',active&&!!v.respawn);$('fpsStage').classList.toggle('motion-reduced',reduced);
  const rifle=g.weapon.id==='rifle',bloom=rifle?Math.min(8,(a.burst||0)*.8)*Math.max(0,1-(now-(a.lastFired??-10000))/260)*(a.crouching?.6:1):0;$('fpsCrosshair').style.setProperty('--bloom',bloom+'px');const recoil=clamp(1-(now-this.lastShot)/(rifle?110:150),0,1);muzzle.visible=active&&recoil>.55&&!['knife','grenade'].includes(g.weapon.id);gun.position.set(.23,-.12-(reduced?0:recoil*.012),-.72+(reduced?0:recoil*.06));gun.rotation.x=reduced?0:recoil*.11;gun.rotation.z=reduced?0:-recoil*.025;
  const models=this.models();for(let i=0;i<models.length;i++){const m=models[i],actor=g.actors[i],flash=clamp(1-(now-(m.hitAt??-1e6))/140,0,1);if(!m.materials){m.materials=[];m.root.traverse(o=>{if(o.material?.emissive)m.materials.push({material:o.material,base:o.material.emissive.clone(),intensity:o.material.emissiveIntensity});});}
   for(const p of m.materials){p.material.emissive.copy(p.base).lerp(HIT_WHITE,flash*.85);p.material.emissiveIntensity=flash?1.3:p.intensity;}
   if(flash&&!reduced){m.root.rotation.z=Math.sin((now-m.hitAt)/35)*.02*flash;m.root.position.y=.008*flash;}else m.root.rotation.z=0;
   const target=g.status==='running'?allyFadeTarget(a,actor):1;m.fadeOpacity=(m.fadeOpacity??1)+(target-(m.fadeOpacity??1))*(1-Math.exp(-18*Math.min(.1,dt)));if(Math.abs(m.fadeOpacity-target)<.002)m.fadeOpacity=target;setCombatFade(m,m.fadeOpacity);
   if(!m.muzzle){m.muzzle=new THREE.Mesh(new THREE.SphereGeometry(.06,6,4),new THREE.MeshBasicMaterial({color:actor.id==='ai'?0xffc48c:0xe3ffb8}));m.muzzle.position.set(.38,1.12,-.62);m.muzzle.userData.annotation=true;m.root.add(m.muzzle);}m.muzzle.visible=active&&now-(m.fireAt??-1e6)<65;
  }
  for(let i=this.effects.length-1;i>=0;i--){const e=this.effects[i],t=clamp((now-e.at)/e.duration,0,1);if(!active||t>=1){this.dispose(e.object);this.effects.splice(i,1);continue;}if(e.type==='number'){e.object.position.y=e.baseY+t*.65;e.object.material.opacity=1-t*t;}if(e.type==='ghost'){e.object.rotation.z=Math.min(1.3,t*2.3);e.object.traverse(o=>{if(o.material)o.material.opacity=(1-t)*.85;});}if(e.type==='sparks'){e.object.children.forEach(p=>{p.position.copy(p.userData.v).multiplyScalar(t);p.material.opacity=1-t;});}}
 }
}
