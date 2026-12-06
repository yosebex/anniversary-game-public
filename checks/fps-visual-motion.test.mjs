import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {renderActorPose,walkWeight,allyFadeTarget} from '../dist/fps-visual-motion.js';
const scope={};for(const f of ['lab-core.js','fps-core.js'])vm.runInNewContext(fs.readFileSync(new URL('../dist/'+f,import.meta.url),'utf8'),scope);
const make=()=>new scope.ArenaLab.FPS({count:1,seed:42}),g=make();g.advanceTo(3000);Object.assign(g.actors[0],{x:6,z:9,yaw:0});g.captureVisualPrevious();g.setInput({z:1});
// A 144Hz display receives many frames between 50Hz simulation steps. Walking
// must remain continuous and positions must advance smoothly on those frames.
let weight=0,priorZ=9,framesBetweenSteps=0,priorTime=3000;for(let frame=1;frame<=144;frame++){const time=3000+frame*1000/144;g.advanceTo(time);if(g.time===priorTime)framesBetweenSteps++;priorTime=g.time;const a=g.actors[0],previous=g.visualPrevious[0],pose=renderActorPose(a,previous,(time-g.time)/20);weight=walkWeight(weight,a,previous,20,1/144);if(frame>25){assert.ok(weight>.9,'walking flipped to idle between ticks');assert.ok(pose.z<priorZ,'render position stalled despite continuous movement');assert.ok(priorZ-pose.z<.04,'render position jumped by a whole simulation step');}priorZ=pose.z;}assert.ok(framesBetweenSteps>70);
// Angle wrap takes the short arc; teleport and death never interpolate through the map.
const actor={id:1,x:10,z:0,yaw:-Math.PI+.02,pitch:0,hp:100,spawnSerial:2},previous={...actor,x:0,yaw:Math.PI-.02};const midpoint=renderActorPose(actor,previous,.5);assert.equal(midpoint.x,5);assert.ok(Math.abs(Math.abs(midpoint.yaw)-Math.PI)<1e-8);assert.equal(renderActorPose({...actor,spawnSerial:3},previous,.1).x,10);assert.equal(renderActorPose(actor,{...previous,hp:0},.1).x,10);
const observer={id:0,x:0,z:0,yaw:0},ally={id:1,team:'humans',x:0,z:-1};assert.equal(allyFadeTarget(observer,ally),.28);assert.equal(allyFadeTarget(observer,{...ally,team:'ai'}),1);assert.equal(allyFadeTarget(observer,{...ally,z:-10}),1);let last=allyFadeTarget(observer,{...ally,z:-2});for(let z=2;z<=6;z+=.01){const value=allyFadeTarget(observer,{...ally,z:-z});assert.ok(value>=last-1e-10);assert.ok(value-last<.02);last=value;}
const a=make(),b=make();a.setInput({z:1});b.setInput({z:1});a.advanceTo(8000);for(let t=7;t<8000;t+=7)b.advanceTo(t);b.advanceTo(8000);assert.deepEqual(a.export(),b.export());assert.equal('visualPrevious' in a.export().state,false);
console.log('PASS: 144Hz animation continuity, sub-tick motion, shortest-angle rotation, respawn snap, continuous ally visibility and unchanged deterministic records.');
