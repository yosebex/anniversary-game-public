import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../dist/vendor/three.module.js';
import {createCombatCharacter,updateCombatCharacter,equipCombatCharacter,cloneCombatGhost,disposeSceneObject,attachHitBounds,updateHitBounds,setCombatFade,observerCamera} from '../dist/fps-characters.js';

const ctx={};for(const f of ['lab-core.js','fps-core.js'])vm.runInNewContext(fs.readFileSync(new URL('../dist/'+f,import.meta.url),'utf8'),ctx);
const game=new ctx.ArenaLab.FPS({count:1,seed:4}),bounds=ctx.ArenaLab.fpsMath.actorHitBox;
assert.equal(bounds.width,.76);assert(Math.abs(bounds.bottom+bounds.height-1.82)<1e-9);assert.equal(bounds.headThreshold,1.38);
const host=createCombatCharacter('yomang'),boss=createCombatCharacter('boss'),other=createCombatCharacter('boss');
const bots=Array.from({length:9},()=>createCombatCharacter('bot'));
const enemyBot=createCombatCharacter('bot-enemy');
const scientist=createCombatCharacter('mad-scientist');
assert.equal(scientist.rig.type,'mad-scientist');
const master=createCombatCharacter('hidden-master','rifle');
assert.equal(master.rig.type,'hidden-master');
const rifle=createCombatCharacter('yomang','rifle');
updateCombatCharacter(rifle,{actor:game.actors[0],time:3000});updateCombatCharacter(host,{actor:game.actors[0],time:3000});
assert.equal(rifle.weaponKind,'rifle');assert.ok(rifle.muzzlePosition(new THREE.Vector3()).z<host.muzzlePosition(new THREE.Vector3()).z-.25);
assert.ok(new THREE.Box3().setFromObject(rifle.weapon).getSize(new THREE.Vector3()).length()>new THREE.Box3().setFromObject(host.weapon).getSize(new THREE.Vector3()).length());
disposeSceneObject(rifle.root);
const actor={...game.boss,x:0,z:0,pitch:0};
const slime=createCombatCharacter('slime','rifle');
for(const crouching of [false,true,false])for(const time of [4100,4250,4400]){
 const pose={...actor,crouching};
 updateCombatCharacter(slime,{actor:pose,time,moving:true});
 slime.root.updateMatrixWorld(true);
 const box=ctx.ArenaLab.fpsMath.hitBox(pose);
 const body=new THREE.Box3().setFromObject(slime.rig.mesh,true);
 assert.ok(body.max.y<box.bottom+box.height+.02,'slime fits the standing and crouching hit height');
 assert.ok(slime.weapon.visible);
 assert.ok(Number.isFinite(slime.muzzlePosition(new THREE.Vector3()).y));
}
disposeSceneObject(slime.root);
for(const type of ['office-rookie','schoolgirl','gold-rapper','supply-pilot']){
 const avatar=createCombatCharacter(type,'rifle');
 assert.equal(avatar.rig.type,type);
 if(type==='gold-rapper')assert.equal(avatar.rig.mic.visible,false,'the equipment hand puts away the workshop microphone');
 for(const kind of ['pistol','rifle','sniper','knife','grenade']){
  equipCombatCharacter(avatar,kind);
  const twoHanded=kind==='rifle'||kind==='sniper';
  for(const crouching of [false,true,false])for(const pitch of [-1,0,1]){
   const pose={...actor,crouching,pitch};
   updateCombatCharacter(avatar,{actor:pose,time:4500});
   avatar.root.updateMatrixWorld(true);
   const rig=avatar.rig,eyes=rig.head.localToWorld(new THREE.Vector3(0,0,.29));
   assert.ok(Math.abs(eyes.y-ctx.ArenaLab.fpsMath.eyeHeight(pose))<.05,type+' follows standing and crouching eye height');
   const box=ctx.ArenaLab.fpsMath.hitBox(pose),head=new THREE.Box3().setFromObject(rig.head,true);
   assert.ok(head.max.y<box.bottom+box.height+.016,type+' crown follows the shared hit volume');
   for(const {foot} of rig.legs)assert.ok(Math.abs(new THREE.Box3().setFromObject(foot,true).min.y)<.035,type+' shoes stay on the floor');
   for(let i=twoHanded?0:1;i<2;i++){
    const local=i===0?new THREE.Vector3(0,-.07,.21):new THREE.Vector3(0,twoHanded?-.14:kind==='pistol'?-.085:0,twoHanded?.05:0);
    const grip=avatar.weapon.localToWorld(local);
    assert.ok(grip.distanceTo(rig.arms[i].hand.getWorldPosition(new THREE.Vector3()))<.012,type+' holds the selected equipment');
   }
   if(rig.folders)assert.ok(rig.body.worldToLocal(rig.folders.getWorldPosition(new THREE.Vector3())).z<0,'paperwork is stowed behind her in combat');
  }
 }
 if(type==='schoolgirl'){
  updateCombatCharacter(avatar,{actor:{...actor,crouching:true,pitch:0},time:4500});
  avatar.root.updateMatrixWorld(true);
  const {body,legs,skirt}=avatar.rig;
  for(const [i,{leg}] of legs.entries())for(const z of [.34,.49]){
   const x=i?.15:-.15,above=body.localToWorld(new THREE.Vector3(x,3,z));
   const down=body.localToWorld(new THREE.Vector3(x,2,z)).sub(above).normalize();
   const ray=new THREE.Raycaster(above,down);
   const fabric=ray.intersectObject(skirt)[0],thigh=ray.intersectObject(leg)[0];
   assert.ok(fabric&&thigh&&fabric.distance<thigh.distance,'the pleated hem covers both bent thighs');
  }
 }
 disposeSceneObject(avatar.root);
}
const pigeon=createCombatCharacter('plaza-pigeon','rifle');
assert.equal(pigeon.rig.type,'plaza-pigeon');
for(const crouching of [false,true,false])for(const pitch of [-.6,0,.6]){
 const pose={...actor,crouching,pitch};
 const hit=ctx.ArenaLab.fpsMath.hitBox(pose),eyeHeight=ctx.ArenaLab.fpsMath.eyeHeight(pose);
 updateCombatCharacter(pigeon,{actor:pose,time:4500});
 pigeon.root.updateMatrixWorld(true);
 for(const eye of pigeon.rig.eyes)assert.ok(Math.abs(eye.getWorldPosition(new THREE.Vector3()).y-eyeHeight)<.065,'pigeon eyes track both shooting stances');
 const head=new THREE.Box3().setFromObject(pigeon.rig.head,true);
 assert.ok(head.min.y>hit.headThreshold-.07&&head.max.y<hit.bottom+hit.height+.035,'head fits the shared head band');
 assert.ok(head.min.z>=-hit.depth/2-.025&&head.max.z<=hit.depth/2+.025,'bill and skull stay in the damage volume');
 const neck=new THREE.Box3().setFromObject(pigeon.rig.body.getObjectByName('neck-feathers'),true);
 assert.ok(neck.max.y<=head.max.y&&neck.max.y>=head.min.y-.11,'combat neck geometry follows the gathered head');
 for(const {shoulder} of pigeon.rig.arms){
  const wing=new THREE.Box3().setFromObject(shoulder,true);
  assert.ok(Math.max(-wing.min.x,wing.max.x,-wing.min.z,wing.max.z)<hit.width/2+.012,'aimed wings fit the shared footprint');
 }
 for(const {foot} of pigeon.rig.legs)assert.ok(Math.abs(new THREE.Box3().setFromObject(foot,true).min.y)<.045,'pigeon toes rest on the floor');
}
for(const kind of ['pistol','rifle','sniper','knife','grenade']){
 equipCombatCharacter(pigeon,kind);
 const twoHanded=kind==='rifle'||kind==='sniper';
 for(const crouching of [false,true])for(const pitch of [-1,0,1]){
  updateCombatCharacter(pigeon,{actor:{...actor,crouching,pitch},time:4500});
  for(let i=twoHanded?0:1;i<2;i++){
   const local=i===0?new THREE.Vector3(-.045,.015,.07):new THREE.Vector3(0,twoHanded?-.14:kind==='pistol'?-.085:0,twoHanded?.05:0);
   assert.ok(pigeon.weapon.localToWorld(local).distanceTo(pigeon.rig.arms[i].hand.getWorldPosition(new THREE.Vector3()))<.02,'flight feathers meet the equipment');
  }
 }
}
disposeSceneObject(pigeon.root);
const cat=createCombatCharacter('long-cat','rifle');
for(const crouching of [false,true,false]){
 const pose={...actor,crouching};
 updateCombatCharacter(cat,{actor:pose,time:4500});
 const head=cat.rig.head.getWorldPosition(new THREE.Vector3());
 assert.ok(Math.abs(head.y-ctx.ArenaLab.fpsMath.eyeHeight(pose))<.04,'cat face follows the shared eye line');
 for(const {paw} of cat.rig.legs){
  assert.ok(Math.abs(paw.localToWorld(new THREE.Vector3(0,-.07,.025)).y)<.04,'hind paws rest on the floor');
 }
}
for(const [kind,gripY,gripZ] of [['knife',0,0],['grenade',0,0],['pistol',-.085,0],['sniper',-.14,.05],['rifle',-.14,.05]]){
 equipCombatCharacter(cat,kind);
 for(const pitch of [-1,0,1]){
  updateCombatCharacter(cat,{actor:{...actor,pitch},time:4500});
  const paw=cat.rig.arms[1].paw.getWorldPosition(new THREE.Vector3());
  const grip=cat.weapon.localToWorld(new THREE.Vector3(0,gripY,gripZ));
  assert.ok(grip.distanceTo(paw)<.01,'equipment remains in the paw');
 }
}
disposeSceneObject(cat.root);
for(const kind of ['pistol','rifle','sniper','grenade','knife']){
 equipCombatCharacter(master,kind);
 const twoHanded=kind==='rifle'||kind==='sniper';
 for(const crouching of [true,false])for(const pitch of [-1,0,1]){
  const pose={...actor,crouching,pitch};
  updateCombatCharacter(master,{actor:pose,time:4500});
  master.root.updateMatrixWorld(true);
  assert.ok(Math.abs(master.rig.head.getWorldPosition(new THREE.Vector3()).y-ctx.ArenaLab.fpsMath.eyeHeight(pose))<.035);
  for(const {foot} of master.rig.legs)assert.ok(Math.abs(new THREE.Box3().setFromObject(foot,true).min.y)<.03,'master feet rest on the floor');
  const grip=master.weapon.localToWorld(new THREE.Vector3(0,twoHanded?-.14:kind==='pistol'?-.085:0,twoHanded?.05:0));
  assert.ok(grip.distanceTo(master.rig.arms[1].hand.getWorldPosition(new THREE.Vector3()))<.015,'master holds the grip');
  if(twoHanded){
   const support=master.weapon.localToWorld(new THREE.Vector3(0,-.07,.27));
   assert.ok(support.distanceTo(master.rig.arms[0].hand.getWorldPosition(new THREE.Vector3()))<.02,'master supports the equipment');
  }
  assert.ok(Math.abs(master.weapon.getWorldScale(new THREE.Vector3()).z-.60)<.0001,'all players see the same equipment size');
 }
}
for(const crouching of [true,false]){
 updateCombatCharacter(scientist,{actor:{...actor,crouching},time:4500});
 scientist.root.updateMatrixWorld(true);
 for(const {foot} of scientist.rig.legs){
  assert.ok(Math.abs(new THREE.Box3().setFromObject(foot,true).min.y)<.026,'scientist soles touch the floor');
 }
 for(const tail of scientist.rig.coatTails){
  assert.ok(new THREE.Box3().setFromObject(tail,true).min.y>0,'coat hem clears the floor');
  if(!crouching)assert.equal(tail.scale.y,1);
 }
}
for(const m of [host,boss,other,...bots,enemyBot,scientist,master]){
 updateCombatCharacter(m,{actor,time:3000});m.root.updateMatrixWorld(true);
 assert(Math.abs(m.rig.head.getWorldPosition(new THREE.Vector3()).y-1.518)<.03);
 assert(new THREE.Vector3(0,0,1).transformDirection(m.rig.head.matrixWorld).z<-.95);
 assert(m.muzzlePosition(new THREE.Vector3()).z<-.3);
 const debug=attachHitBounds(m.root,bounds);debug.children[0].geometry.computeBoundingBox();const size=debug.children[0].geometry.boundingBox.getSize(new THREE.Vector3());assert(Math.abs(size.x-bounds.width)<1e-6);assert(Math.abs(size.y-bounds.height)<1e-6);assert.equal(debug.visible,false);
 m.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));
}
let botTriangles=0;bots[0].rig.root.traverse(o=>{if(o.isMesh&&!o.userData.isOutline)botTriangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});assert(botTriangles<2500);
const botShell=m=>m.rig.head.children.find(o=>o.isMesh).material;
const luminance=material=>.2126*material.color.r+.7152*material.color.g+.0722*material.color.b;
assert(luminance(botShell(bots[0]))-luminance(botShell(enemyBot))>.4);
const allySize=new THREE.Box3().setFromObject(bots[0].root).getSize(new THREE.Vector3()),enemySize=new THREE.Box3().setFromObject(enemyBot.root).getSize(new THREE.Vector3());assert(allySize.distanceTo(enemySize)<1e-6);
updateCombatCharacter(enemyBot,{actor,time:303000,finished:true,winner:'humans'});assert(enemyBot.weapon.visible);
updateCombatCharacter(enemyBot,{actor,time:303000,finished:true,winner:'ai'});assert(!enemyBot.weapon.visible);
assert.notEqual(botShell(bots[0]),botShell(bots[1]));botShell(bots[0]).opacity=.22;assert.equal(botShell(bots[1]).opacity,1);
for(const m of bots)for(const motion of [{moving:true},{finished:true,winner:'humans'},{}]){updateCombatCharacter(m,{actor,time:4000,...motion});m.root.updateMatrixWorld(true);m.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));}
// Per-actor tint/fade must not affect another actor or the workshop factory.
const first=boss.rig.root.children[0].children.find(o=>o.isMesh),second=other.rig.root.children[0].children.find(o=>o.isMesh);
assert(first&&second);assert.notEqual(first.material,second.material);assert.notEqual(first.geometry,second.geometry);
first.material.opacity=.22;assert.equal(second.material.opacity,1);
updateCombatCharacter(boss,{actor,time:4000,moving:true});assert(boss.rig.arms.every(a=>!a.peace.visible));assert(boss.weapon.visible);
updateCombatCharacter(boss,{actor,time:303000,finished:true,winner:'ai'});assert(boss.rig.arms.every(a=>a.peace.visible));assert(!boss.weapon.visible);
updateCombatCharacter(boss,{actor,time:303000,finished:true,winner:'humans'});assert(boss.rig.arms.every(a=>!a.peace.visible));assert(boss.weapon.visible);
boss.hitAt=5000;updateCombatCharacter(boss,{actor,time:5050});assert(boss.rig.fluster.visible);
updateCombatCharacter(boss,{actor,time:5300});assert(boss.rig.smug.visible);
// Fading death clones own their materials, while their source geometry stays alive.
const ghost=cloneCombatGhost(boss);let sourceDisposed=0;first.geometry.addEventListener('dispose',()=>sourceDisposed++);disposeSceneObject(ghost);assert.equal(sourceDisposed,0);assert.equal(first.material.opacity,.22);
const close=observerCamera({wallDistance:()=>.8},{x:0,z:0,yaw:0});assert(close.distance<=.62+.0001);assert(close.position.z>.1);assert(close.target.z<0);
// Faded allies keep their original color and cannot show an ink shell through the body.
setCombatFade(bots[0],.28);assert.ok(bots[0].fadeOutlines.every(p=>!p.object.visible));for(const p of bots[0].fadeParts){assert.equal(p.material.alphaHash,false);assert.equal(p.material.transparent,true);assert.equal(p.material.depthWrite,false);}setCombatFade(bots[0],1);assert.ok(bots[0].fadeOutlines.every(p=>p.object.visible===p.visible));for(const p of bots[0].fadeParts)assert.equal(p.material.opacity,p.opacity);
updateCombatCharacter(bots[1],{actor:{...actor,crouching:true},time:5000});assert.ok(bots[1].rig.body.position.y<-.7);assert.equal(bots[1].rig.legs[0].shin.rotation.x,2.8);updateCombatCharacter(bots[1],{actor:{...actor,crouching:false},time:5020});assert.ok(bots[1].rig.body.position.y>-.1);
console.log('PASS: noise-free ally fade restores materials/outlines; crouch pose resets.');

disposeSceneObject(boss.root);assert.equal(sourceDisposed,1);assert.equal(second.material.opacity,1);disposeSceneObject(other.root);disposeSceneObject(host.root);
bots.forEach(m=>disposeSceneObject(m.root));
disposeSceneObject(enemyBot.root);
disposeSceneObject(scientist.root);
disposeSceneObject(master.root);
console.log('PASS: character poses/resources, nine lightweight bots, black/white contrast with identical dimensions, team victory, death clones and observer wall clearance.');
