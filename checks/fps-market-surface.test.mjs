import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as THREE from '../dist/vendor/three.module.js';
import {buildNamdaemunMarket} from '../dist/fps-namdaemun.js';
import {createCombatCharacter} from '../dist/fps-characters.js';
// Canvas drawing is irrelevant to the geometry audit; inspect the actual built meshes.
const context=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
const scope={};for(const name of ['lab-core.js','fps-core.js'])vm.runInNewContext(fs.readFileSync(new URL('../dist/'+name,import.meta.url),'utf8'),scope);
globalThis.document.createElementNS=()=>({addEventListener(){},removeEventListener(){}});
const scene=new THREE.Scene(),map=new scope.ArenaLab.FPS({map:'namdaemun'}).map;buildNamdaemunMarket(scene,map);scene.updateMatrixWorld(true);
// A moving actor baked into the market's static shadow map leaves its silhouette behind.
for(const type of ['yomang','boss','bot']){
 const character=createCombatCharacter(type,'rifle',false);
 character.root.traverse(object=>{if(object.isMesh)assert.equal(object.castShadow,false);});
}
const gate=scene.getObjectByName('sungnyemun-structure');
assert(gate.geometry.parameters.options.depth>0,'The landmark must have real depth.');
const boxes=[],matrix=new THREE.Matrix4();scene.traverse(o=>{if(!o.isInstancedMesh||o.geometry.type!=='BoxGeometry')return;for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);matrix.premultiply(o.matrixWorld);boxes.push({bounds:new THREE.Box3(new THREE.Vector3(-.5,-.5,-.5),new THREE.Vector3(.5,.5,.5)).applyMatrix4(matrix),color:o.material.color.getHex()});}});
const conflicts=[];for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(a.color===b.color)continue;for(const axis of ['x','y','z'])for(const side of ['min','max']){if(Math.abs(a.bounds[side][axis]-b.bounds[side][axis])>1e-4)continue;if(axis==='y'&&side==='min'&&a.bounds.min.y<.02)continue;const others=['x','y','z'].filter(k=>k!==axis),ranges=others.map(k=>[Math.max(a.bounds.min[k],b.bounds.min[k]),Math.min(a.bounds.max[k],b.bounds.max[k])]);if(ranges.some(([lo,hi])=>hi-lo<.002))continue;const probe=new THREE.Vector3();probe[axis]=(a.bounds[side][axis]+b.bounds[side][axis])/2+(side==='max'?.002:-.002);others.forEach((k,n)=>probe[k]=(ranges[n][0]+ranges[n][1])/2);if(boxes.some((o,k)=>k!==i&&k!==j&&o.bounds.containsPoint(probe)))continue;conflicts.push({i,j,axis,side,at:probe.toArray()});}}
assert.equal(conflicts.length,0,'Different-colored exposed furniture faces must not occupy the same plane: '+JSON.stringify(conflicts));
console.log('PASS: '+boxes.length+' built market boxes have no exposed coplanar faces with competing colors.');
