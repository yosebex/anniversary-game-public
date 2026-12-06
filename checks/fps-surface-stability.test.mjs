import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../dist/vendor/three.module.js';
import {buildAirCabin} from '../dist/fps-air-cabin.js';
import {buildBlockoutScene} from '../dist/fps-blockout-scene.js';
// Canvas drawing is irrelevant to the geometry audit; inspect the actual built meshes.
const gradient=()=>({addColorStop(){}});
const paintedText=[];
const recordText=value=>paintedText.push(value);
const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,fillText:recordText,strokeText:recordText},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={
 createElement:()=>({width:0,height:0,getContext:()=>context}),
 createElementNS:()=>new EventTarget()
};
const scope={};for(const name of ['lab-core.js','fps-core.js'])vm.runInNewContext(fs.readFileSync(new URL('../dist/'+name,import.meta.url),'utf8'),scope);
const scene=new THREE.Scene(),map=new scope.ArenaLab.FPS({map:'airforce'}).map;buildAirCabin(scene,map);scene.updateMatrixWorld(true);
const boxes=[],matrix=new THREE.Matrix4();scene.traverse(o=>{if(!o.isInstancedMesh)return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);boxes.push({bounds:new THREE.Box3(new THREE.Vector3(-.5,-.5,-.5),new THREE.Vector3(.5,.5,.5)).applyMatrix4(matrix),color:o.material.color.getHex()});}});
const conflicts=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(a.color===b.color)continue;for(const axis of ['x','y','z'])for(const side of ['min','max']){if(Math.abs(a.bounds[side][axis]-b.bounds[side][axis])>1e-4)continue;const others=['x','y','z'].filter(k=>k!==axis),ranges=others.map(k=>[Math.max(a.bounds.min[k],b.bounds.min[k]),Math.min(a.bounds.max[k],b.bounds.max[k])]);if(ranges.some(([lo,hi])=>hi-lo<.002))continue;const probe=new THREE.Vector3();probe[axis]=(a.bounds[side][axis]+b.bounds[side][axis])/2+(side==='max'?.002:-.002);others.forEach((k,n)=>probe[k]=(ranges[n][0]+ranges[n][1])/2);if(boxes.some((o,k)=>k!==i&&k!==j&&o.bounds.containsPoint(probe)))continue;conflicts.push({i,j,axis,side,at:probe.toArray()});}}
assert.equal(conflicts.length,0,'Different-colored exposed furniture faces must not occupy the same plane: '+JSON.stringify(conflicts.slice(0,8)));
console.log('PASS: '+boxes.length+' built cabin boxes have no exposed coplanar faces with competing colors.');

vm.runInNewContext(fs.readFileSync(new URL('../dist/fps-layouts.js',import.meta.url),'utf8'),scope);
function checkStudioTrim(bodies,layout,overhangs) {
 const axes=['x','y','z'];
 // A raised fold and its fabric backing can also fight along their two end caps.
 const onEndWall=body=>Math.abs(body.center.z)>layout.depth/2-.6 &&
  body.box.min.y>.01 && body.box.max.y<layout.ceiling;
 const conflicts=[];
 for(const [i,a] of bodies.entries()) {
  for(const b of bodies.slice(i+1)) {
   const aroundOverhang=overhangs.has(a)||overhangs.has(b);
   if(!aroundOverhang && !(onEndWall(a)&&onEndWall(b)))continue;
   for(const axis of axes)for(const side of ['min','max']){
    if(!aroundOverhang&&axis!=='y')continue;
    const plane=a.box[side][axis];
    if(Math.abs(plane-b.box[side][axis])>1e-4)continue;
    const otherAxes=axes.filter(k=>k!==axis);
    if(otherAxes.some(k=>Math.min(a.box.max[k],b.box.max[k])-Math.max(a.box.min[k],b.box.min[k])<.002))continue;
    conflicts.push({axis,side,plane,first:a.center.toArray(),second:b.center.toArray()});
   }
  }
 }
 assert.equal(conflicts.length,0,'Studio trim overlaps a lintel, marquee or curtain cap: '+JSON.stringify(conflicts.slice(0,3)));
}
for (const layout of Object.values(scope.ArenaFPSLayouts)) {
 const world=new THREE.Scene();
 paintedText.length=0;
 buildBlockoutScene(world,layout);
 world.updateMatrixWorld(true);
 const bodies=[];
 world.traverse(mesh=>{
  if(!mesh.isInstancedMesh||mesh.geometry.type!=='BoxGeometry')return;
  mesh.geometry.computeBoundingBox();
  for(let i=0;i<mesh.count;i++){
   mesh.getMatrixAt(i,matrix);
   const box=mesh.geometry.boundingBox.clone().applyMatrix4(matrix.premultiply(mesh.matrixWorld));
   bodies.push({box,center:box.getCenter(new THREE.Vector3()),size:box.getSize(new THREE.Vector3())});
  }
 });
 const overhangs=new Set();
 for (const wall of [...layout.walls,...layout.overhangs]) {
  const center=new THREE.Vector3(wall.x,(wall.y||0)+wall.h/2,wall.z);
  const size=new THREE.Vector3(wall.w,wall.h,wall.d);
  const body=bodies.find(b=>b.center.distanceTo(center)<1e-5&&b.size.distanceTo(size)<1e-5);
  assert.ok(body,layout.name+' '+wall.kind);
  if(layout.overhangs.includes(wall))overhangs.add(body);
 }
 if(layout.theme==='studio'){
  checkStudioTrim(bodies,layout,overhangs);
  assert.deepEqual(paintedText,[], 'The studio scenery must not paint lettering or digits');
 }
}
console.log('All playable layouts render walls and overhangs at their collision bounds.');
