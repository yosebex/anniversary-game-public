import * as THREE from './vendor/three.module.js';
import {createCharacter,animateCharacter} from './character-models.js?v=supply-pilot-1';
import {reachMasterHand} from './hidden-master.js';

export const COMBAT_CHARACTER_VERSION=14;
const standardBipeds=new Set(['office-rookie','schoolgirl','gold-rapper','supply-pilot']);
const SCALE=.60;
const catAimAxis=new THREE.Vector3(1,0,0),catAimRotation=new THREE.Quaternion();
function piece(parent,size,position,color){const m=new THREE.Mesh(new THREE.BoxGeometry(...size),new THREE.MeshToonMaterial({color}));m.position.set(...position);parent.add(m);return m;}
export function disposeSceneObject(root){
 const geometries=new Set(),materials=new Set(),textures=new Set();
 root.traverse(o=>{if(o.geometry&&!root.userData.sharedGeometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){materials.add(m);if(m.map&&!root.userData.sharedGeometry)textures.add(m.map);}});
 geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());root.removeFromParent();
}
export function createWeaponModel(kind='pistol',trim=0x83bce7,flashColor=0xc7efff){
 const weapon=new THREE.Group(),dark=0x27303c;
 if(kind==='knife'){piece(weapon,[.08,.08,.18],[0,0,0],dark);piece(weapon,[.23,.055,.055],[0,0,.12],trim);const blade=piece(weapon,[.055,.11,.35],[0,.02,.31],0xd1eafd);blade.rotation.x=-.12;}
 else if(kind==='grenade'){const orb=new THREE.Mesh(new THREE.IcosahedronGeometry(.14,1),new THREE.MeshToonMaterial({color:trim}));weapon.add(orb);piece(weapon,[.10,.07,.08],[0,.14,0],dark);}
 else if(kind==='rifle'||kind==='sniper'){piece(weapon,[.18,.18,.56],[0,.03,.12],dark);piece(weapon,[.12,.12,.44],[0,.04,.60],dark);piece(weapon,[.16,.14,.27],[0,.015,-.27],0x354253);piece(weapon,[.13,.29,.15],[0,-.18,.05],0x394753);piece(weapon,[.19,.045,.50],[0,.14,.15],trim);piece(weapon,[.20,.09,.27],[0,-.07,.35],0x4f5a5e);piece(weapon,[.045,.065,.04],[0,.19,.31],trim);}else{piece(weapon,[.13,.14,.37],[0,.035,.11],dark);piece(weapon,[.11,.23,.13],[0,-.11,0],dark);piece(weapon,[.14,.035,.30],[0,.115,.11],trim);piece(weapon,[.06,.055,.025],[0,.15,.23],0xd8dfdf);}
 if(kind==='sniper'){piece(weapon,[.07,.07,.5],[0,.04,.97],dark);piece(weapon,[.13,.12,.29],[0,.22,.15],0x202838);}
 const muzzle=new THREE.Mesh(new THREE.SphereGeometry(kind==='rifle'?.065:.075,6,4),new THREE.MeshBasicMaterial({color:flashColor}));muzzle.position.set(0,.035,kind==='sniper'?1.2:kind==='rifle'?.85:.31);muzzle.visible=false;muzzle.userData.annotation=true;weapon.add(muzzle);return {weapon,muzzle};
}
export function createCombatCharacter(type,weaponKind='pistol',castShadow=true){
 const rig=createCharacter(type),root=new THREE.Group(),geometries=new Map(),materials=new Map();
 rig.setCarry?.('fps');
 if(rig.cane)rig.cane.visible=false;
 if(type==='robot'){
  for(const arm of rig.arms){
   arm.hand=new THREE.Object3D();
   arm.hand.position.set(0,-.98,.14);
   arm.elbow.add(arm.hand);
  }
 }
 // Keep the swept hair inside the shared crouching silhouette as the chin rises.
 if(type==='supply-pilot')rig.head.scale.setScalar(.91);
 // Workshop factories share their primitives. Combat feedback needs owned resources.
 function cloneMaterial(material){
  if(!materials.has(material))materials.set(material,material.clone());
  return materials.get(material);
 }
 rig.root.traverse(o=>{
  if(!castShadow)o.castShadow=false;
  if(o.geometry){if(!geometries.has(o.geometry))geometries.set(o.geometry,o.geometry.clone());o.geometry=geometries.get(o.geometry);}
  if(o.material)o.material=Array.isArray(o.material)?o.material.map(cloneMaterial):cloneMaterial(o.material);
 });
 // Nonstandard body proportions still put the face at the shared standing eye line.
 const normalizedEyes=type==='long-cat'||type==='hidden-master';
 const scale=normalizedEyes?1.52/rig.head.getWorldPosition(new THREE.Vector3()).y:SCALE;
 rig.root.scale.setScalar(scale);rig.root.rotation.y=Math.PI;root.add(rig.root);
 const trim=type==='boss'?0x9b83ce:rig.palette?rig.palette.shell:0x83bce7,{weapon,muzzle}=createWeaponModel(weaponKind,trim,type==='boss'?0xffd78f:0xc7efff);rig.body.add(weapon);
 const model={root,rig,weapon,muzzle,legs:rig.legs,lastX:0,lastZ:0,character:type,weaponKind,hitAt:-1e6,fireAt:-1e6};
 if(standardBipeds.has(type))model.restHeadY=rig.head.position.y;
 model.muzzlePosition=target=>{root.updateMatrixWorld(true);return model.muzzle.getWorldPosition(target);};
 return model;
}
export function equipCombatCharacter(model,kind){
 if(model.weaponKind===kind)return;
 model.weaponModels??=new Map([[model.weaponKind,{weapon:model.weapon,muzzle:model.muzzle}]]);
 if(!model.weaponModels.has(kind)){
  const boss=model.character==='boss';
  model.weaponModels.set(kind,createWeaponModel(kind,boss?0x9b83ce:model.rig.palette?.shell??0x83bce7,boss?0xffd78f:0xc7efff));
 }
 model.weapon.removeFromParent();
 const held=model.weaponModels.get(kind);
 model.weapon=held.weapon;model.muzzle=held.muzzle;model.weaponKind=kind;
 model.rig.body.add(model.weapon);
}
function poseCatWithWeapon(model,actor,reload,recoil){
 const {rig,weapon,weaponKind}=model;
 const pitch=reload?-.32:actor.sprinting?-.65:actor.pitch*.55;
 catAimRotation.setFromAxisAngle(catAimAxis,pitch);
 const [support,grip]=rig.arms;
 const twoHanded=weaponKind==='rifle'||weaponKind==='sniper';
 grip.shoulder.rotation.set(.44,-1.49,.13,'YXZ');
 grip.shoulder.quaternion.premultiply(catAimRotation);
 grip.elbow.rotation.set(-.85,0,0);
 if(twoHanded){
  support.shoulder.rotation.set(-.08,1.33,-.13,'YXZ');
  support.shoulder.quaternion.premultiply(catAimRotation);
  support.elbow.rotation.set(-.20,0,0);
 }
 weapon.rotation.set(pitch,0,0);
 // Keep even the short feline foreleg on the grip through breathing, crouch and reload.
 const hand=rig.body.worldToLocal(grip.paw.getWorldPosition(weapon.position));
 const gripHeight=twoHanded?.14:weaponKind==='pistol'?.085:0;
 const gripDepth=twoHanded?.05:0;
 hand.y+=gripHeight*Math.cos(pitch)+gripDepth*Math.sin(pitch);
 hand.z+=gripHeight*Math.sin(pitch)-gripDepth*Math.cos(pitch)-recoil*.017;
}
const gripPoint=new THREE.Vector3(),rightElbow=new THREE.Vector3(.5,-1,-.12),leftElbow=new THREE.Vector3(-.5,-1,-.12);
function poseBipedWithWeapon(model,actor,reload,recoil){
 const {rig,weapon,weaponKind}=model;
 const twoHanded=weaponKind==='rifle'||weaponKind==='sniper',standard=standardBipeds.has(rig.type);
 weapon.scale.setScalar(SCALE/rig.root.scale.y);
 if(standard)weapon.position.set(.095,1.84-(reload?.08:0),(twoHanded?.29:.42)-recoil*.033);
 else if(rig.type==='elder'||rig.type==='robot'){
  const elder=rig.type==='elder';
  weapon.position.set(elder?.23:.26,(elder?1.73:1.89)-(reload?.11:0),(twoHanded?.53:.62)-recoil*.033);
 }
 else weapon.position.set(.06,1.57-(reload?.1:0),.20-recoil*.033);
 weapon.rotation.set(reload?-.38:actor.sprinting?.49:-actor.pitch*.65,-.13,0,'YXZ');
 weapon.updateMatrix();
 gripPoint.set(0,twoHanded?-.14:weaponKind==='pistol'?-.085:0,twoHanded?.05:0).applyMatrix4(weapon.matrix);
 reachMasterHand(rig.arms[1],gripPoint,rightElbow);
 if(twoHanded){
  gripPoint.set(0,-.07,standard?.21:.27).applyMatrix4(weapon.matrix);
  reachMasterHand(rig.arms[0],gripPoint,leftElbow);
 }
}
const wingBend=[new THREE.Vector3(.6,-1,1.75),new THREE.Vector3(-1,-1,1.8)];
function posePigeonWithWeapon(model,actor,reload,recoil){
 const {rig,weapon,weaponKind}=model;
 const twoHanded=weaponKind==='rifle'||weaponKind==='sniper';
 const gripWing=rig.arms[1];
 // Anchor the equipment to the shoulder height so the wings and bill keep their proportions as the bird gathers.
 rig.body.worldToLocal(gripWing.shoulder.getWorldPosition(weapon.position));
 const gripHeight=twoHanded?.14:weaponKind==='pistol'?.085:0;
 // Fold the wrists forward around the breast, with the equipment just outside its right side.
 weapon.position.set(.27,weapon.position.y-.69+gripHeight-(reload?.045:0),(twoHanded?.421:.475)-recoil*.025);
 weapon.rotation.set(reload?-.38:actor.sprinting?.49:-actor.pitch*.65,-.07,0,'YXZ');
 for(let i=twoHanded?0:1;i<2;i++){
  const wing=rig.arms[i];
  if(i===0)gripPoint.set(-.045,.015,.07);
  else gripPoint.set(0,-gripHeight,twoHanded?.05:0);
  wing.shoulder.parent.worldToLocal(weapon.localToWorld(gripPoint));
  reachMasterHand(wing,gripPoint,wingBend[i]);
 }
}
function crouchBiped(rig){
 rig.body.position.y-=.54/rig.root.scale.y;
 for(const {leg,shin,foot} of rig.legs){
  // Fold the knee forward while keeping the ankle underneath the hip at rest height.
  const thigh=-shin.position.y,calf=-foot.position.y;
  const height=thigh+calf+rig.body.position.y;
  const hipAngle=-Math.acos(THREE.MathUtils.clamp((thigh*thigh+height*height-calf*calf)/(2*thigh*height),-1,1));
  const calfAngle=Math.acos(THREE.MathUtils.clamp((calf*calf+height*height-thigh*thigh)/(2*calf*height),-1,1));
  leg.rotation.set(hipAngle-rig.body.rotation.x,0,0);
  shin.rotation.set(calfAngle-hipAngle,0,0);
  foot.rotation.x=-calfAngle;
 }
}
export function updateCombatCharacter(model,{actor,time,animationTime=time,moving=false,moveBlend=moving?1:0,finished=false,winner=null,reduced=false}){
 const {rig,weapon}=model,won=finished&&(rig.type==='boss'||rig.team==='enemy'?winner==='ai':winner==='humans'),hurt=!finished&&time>=model.hitAt&&time-model.hitAt<180;
 if(rig.type==='slime'){
  animateCharacter(rig,won?'victory':hurt&&!reduced?'hit':moving&&!reduced?'walk':'idle',reduced?0:animationTime/1000);
  const crouch=actor.crouching&&!won;
  // The head and body squash together. Keep the dome inside the shared hit
  // height without moving the spreading base away from the ground.
  const stretch=rig.face.position.y/2.45;
  rig.body.scale.y=won?1:Math.min(1,(crouch?.64:.966)/stretch);
  rig.face.position.z*=.90;
  const recoil=reduced?0:Math.max(0,1-(time-model.fireAt)/130);
  weapon.visible=!won;
  weapon.position.set(0,rig.face.position.y-.72-(actor.reloadUntil>time?.12:0),.52-recoil*.06);
  weapon.rotation.set(actor.reloadUntil>time?-.32:actor.pitch*.55,0,0);
  return;
 }
 animateCharacter(rig,won?'victory':moving?'walk':'idle',animationTime/1000);
 const pigeon=rig.type==='plaza-pigeon';
 if(!won){rig.head.rotation.x=-actor.pitch*(pigeon?.28:.65);rig.legs.forEach(p=>{p.leg.rotation.x*=moveBlend;p.shin.rotation.x*=moveBlend;});if(moving){rig.body.position.y*=moveBlend;rig.body.rotation.z*=moveBlend;}}
 if(hurt&&!reduced){const impact=1-(time-model.hitAt)/180;rig.body.rotation.x+=impact*(pigeon?.045:.25);rig.head.rotation.x-=impact*(pigeon?.08:.22);}
 if(standardBipeds.has(rig.type)){
  // A low stance draws the neck into the shirt. Lifting the chin keeps the
  // actual eyes level while bringing the crown under the crouched ceiling.
  const tucked=actor.crouching&&!won;
  rig.head.position.y=model.restHeadY-(tucked?.085:0);
  if(!won)rig.head.rotation.x=-actor.pitch*.22-(tucked?.30:0);
 }
 if(rig.type==='boss'){rig.smug.visible=!hurt;rig.fluster.visible=hurt;}
 weapon.visible=!won;
 const cat=rig.type==='long-cat',biped=rig.type==='hidden-master'||standardBipeds.has(rig.type);
 const hasGrips=biped||rig.type==='elder'||rig.type==='robot';
 const reload=actor.reloadUntil>time,recoil=reduced?0:Math.max(0,1-(time-model.fireAt)/130);
 if(cat)for(const {paw} of rig.legs)paw.rotation.x=0;
 if(!won&&!cat&&!hasGrips&&!pigeon){
  rig.arms.forEach((a,i)=>{if(a.peace){a.peace.visible=false;a.fist.visible=true;}a.shoulder.rotation.set(i===1?-1.4:-1.25,0,i===1?0:.40);a.elbow.rotation.set(i===1?-.30:-.65,0,i===1?0:.60);});
  weapon.position.set(.36,2.05-(reload?.14:0),.76-recoil*.04);weapon.rotation.set(reload?-.32:actor.pitch*.55,0,0);
 }
 if(reduced){rig.body.position.y=0;rig.body.rotation.z=0;rig.head.rotation.z=0;}
 if(pigeon)rig.setGather(actor.crouching&&!won?1:0);
 else if(actor.crouching&&!won){
  rig.legs.forEach(p=>{p.leg.rotation.x=-1.45;p.shin.rotation.x=2.8;});
  if(cat){
   // Fold the short hind legs and contract the long midriff; the face and paws keep their shape.
   for(const {leg,shin,paw} of rig.legs)paw.rotation.x=-leg.rotation.x-shin.rotation.x;
   rig.body.position.y-=.36;
   rig.setSpineLength(.60);
  }else if(biped)crouchBiped(rig);
  else rig.body.position.y-=.8;
 }
 if(actor.diving&&!won){rig.legs.forEach((p,i)=>{p.leg.rotation.x=.55;p.leg.rotation.z=i?.20:-.20;p.shin.rotation.x=.7;});}
 if(rig.type==='mad-scientist'){
  const crouched=actor.crouching&&!actor.diving&&!won;
  for(const tail of rig.coatTails){
   tail.scale.y=crouched?.68:1;
   if(crouched)tail.rotation.x=.20;
  }
  if(crouched)for(const {leg,shin,foot} of rig.legs){
   shin.rotation.x=2.70;
   foot.rotation.x=-(rig.body.rotation.x+leg.rotation.x+shin.rotation.x);
  }
 }
 if(!won&&cat)poseCatWithWeapon(model,actor,reload,recoil);
 else if(!won&&hasGrips)poseBipedWithWeapon(model,actor,reload,recoil);
 else if(!won&&pigeon)posePigeonWithWeapon(model,actor,reload,recoil);
 else if(actor.sprinting&&!won){weapon.position.y-=.2;weapon.rotation.x=-.65;}
 if(pigeon)rig.updateNeck();
 rig.poseSkirt?.();
}
// Keep the ink shell hidden while using continuous opacity. Alpha hashing
// creates crawling grain on moving characters without temporal antialiasing.
export function setCombatFade(model,fade){
 if(!model.fadeParts){model.fadeParts=[];model.fadeOutlines=[];model.root.traverse(o=>{if(o.userData.isOutline){model.fadeOutlines.push({object:o,visible:o.visible});return;}let parent=o;while(parent&&parent!==model.root){if(parent.userData.annotation)return;parent=parent.parent;}if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])if(!model.fadeParts.some(p=>p.material===m))model.fadeParts.push({material:m,opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite,alphaHash:m.alphaHash});});}
 for(const p of model.fadeParts){const fading=fade<.999,m=p.material,hash=p.alphaHash,transparent=fading?true:p.transparent;if(m.alphaHash!==hash||m.transparent!==transparent)m.needsUpdate=true;m.opacity=p.opacity*fade;m.alphaHash=hash;m.transparent=transparent;m.depthWrite=fading?false:p.depthWrite;}
 for(const p of model.fadeOutlines)p.object.visible=p.visible&&fade>=.999;
}
export function attachHitBounds(root,bounds){
 const group=new THREE.Group();group.userData.annotation=true;group.userData.baseHeight=bounds.height;
 const box=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(bounds.width,bounds.height,bounds.depth)),new THREE.LineBasicMaterial({color:0x9ae5ef,transparent:true,opacity:.72}));box.position.y=bounds.bottom+bounds.height/2;group.add(box);
 const head=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-bounds.width/2,bounds.headThreshold,-bounds.depth/2],[bounds.width/2,bounds.headThreshold,-bounds.depth/2],[bounds.width/2,bounds.headThreshold,bounds.depth/2],[-bounds.width/2,bounds.headThreshold,bounds.depth/2]].map(p=>new THREE.Vector3(...p))),new THREE.LineBasicMaterial({color:0xffc884}));group.add(head);group.visible=false;root.add(group);return group;
}
export function updateHitBounds(group,bounds){const [box,head]=group.children;box.scale.y=bounds.height/group.userData.baseHeight;box.position.y=bounds.bottom+bounds.height/2;head.position.y=bounds.headThreshold-1.38;}
export function cloneCombatGhost(model){
 const root=model.root.clone(true),materials=new Map();root.visible=true;root.userData.sharedGeometry=true;
 root.traverse(o=>{if(o.userData.annotation||o.userData.isOutline)o.visible=false;if(o.material){if(!materials.has(o.material)){const m=o.material.clone();m.alphaHash=false;m.transparent=true;m.opacity=.66;m.depthWrite=false;materials.set(o.material,m);}o.material=materials.get(o.material);}});return root;
}
export function observerCamera(game,actor){
 const low=actor.crouching?.54:0,forward={x:-Math.sin(actor.yaw),z:-Math.cos(actor.yaw)},origin={x:actor.x,y:1.35-low,z:actor.z},back=new THREE.Vector3(-forward.x*3.4,1.05,-forward.z*3.4),distance=back.length();back.normalize();
 const safe=Math.max(.10,Math.min(distance,game.wallDistance(origin,back,distance)-.18));
 return {position:new THREE.Vector3(origin.x,origin.y,origin.z).addScaledVector(back,safe),target:new THREE.Vector3(actor.x+forward.x*3,1.25-low,actor.z+forward.z*3),distance:safe};
}
