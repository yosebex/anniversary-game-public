import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRaceVehicle,disposeRaceVehicle} from '../dist/race-vehicle.js';
import {createCharacter} from '../dist/character-models.js';
import {followDriver} from '../dist/race-render.js';
import {circuitMap} from '../dist/race-play.mjs';
import {cornerBoards} from '../dist/race-circuit-signs.js';
import {createSpeedCourse} from '../dist/race-track-art.js';
import {RACE_MODELS,RACE_CHARACTERS} from '../dist/race-styles.mjs';
import {kartLift} from '../dist/race-item-art.js';
import {driveKart,kartBodyWidth,kartBodyArm,normalRaceSpeed,maxRaceSpeed} from '../dist/kart-rules.mjs';

test('an upward-facing driver sees a left bend and their actual left and right lanes on the minimap',t=>{
  const dots=[],road=[];
  class TestPath{
    moveTo(x,y){road.push({x,y});}
    lineTo(x,y){road.push({x,y});}
    closePath(){}
  }
  const prior=Object.getOwnPropertyDescriptor(globalThis,'Path2D');
  globalThis.Path2D=TestPath;
  t.after(()=>{if(prior)Object.defineProperty(globalThis,'Path2D',prior);else delete globalThis.Path2D;});
  const context={scale(){},clearRect(){},beginPath(){},stroke(){},fill(){},arc(x,y){dots.push({x,y});}};
  const course={length:Math.PI*60,sample(s,lane=0){
    const angle=s/30;
    return {x:30-(30+lane)*Math.cos(angle),z:(30+lane)*Math.sin(angle)};
  }};
  const draw=circuitMap({getContext:()=>context},course);
  draw([{id:'left',lane:-2,distance:0},{id:'right',lane:2,distance:0},{id:'me',lane:0,distance:0}],'me');
  const [left,right,me]=dots;
  assert.ok(left.x<me.x&&me.x<right.x);
  assert.ok(road[10].y<me.y&&road[10].x<me.x);
});

test('every driver offered with an individual 2D sprite has a generated PNG sheet',async()=>{
  for(const {id,sprite} of RACE_CHARACTERS.filter(driver=>driver.sprite)){
    const data=await readFile(new URL('../dist/'+sprite,import.meta.url));
    assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a',id);
    assert.equal(data.readUInt32BE(16),260*RACE_MODELS.length,id);
    assert.equal(data.readUInt32BE(20),720,id);
  }
});

test('the seated pigeon keeps the workbench model’s multicolored breast after batching',()=>{
  const rig=createCharacter('plaza-pigeon');
  const breast=rig.root.getObjectByName('breast').geometry.attributes.color;
  const kart=createRaceVehicle({character:'plaza-pigeon'});
  const baked=kart.children.find(mesh=>mesh.material.isMeshLambertMaterial).geometry.attributes.color;
  // Compare in linear RGB at ten-bit precision to allow for Float32 storage.
  const swatches=attr=>{
    const result=new Set();
    for(let i=0;i<attr.count;i++){
      result.add([attr.getX(i),attr.getY(i),attr.getZ(i)].map(v=>Math.round(v*1023)).join(','));
    }
    return result;
  };
  const painted=swatches(breast),seated=swatches(baked);
  assert.ok(painted.size>8);
  for(const shade of painted)assert.ok(seated.has(shade),'lost plumage color '+shade);
  disposeRaceVehicle(kart);
});

test('all four painted bodies touch the same bumper in every approach direction',()=>{
  for(const {id:model} of RACE_MODELS){
    const kart=createRaceVehicle({model,character:'yomang'}),points=[];
    for(const mesh of kart.children){
      const attr=mesh.geometry.attributes.position;
      for(let i=0;i<attr.count;i++){
        // Only measure the kart, below the driver's shoulders.
        if(attr.getY(i)<1)points.push([attr.getX(i),attr.getZ(i)]);
      }
    }
    for(let degrees=0;degrees<360;degrees+=10){
      const angle=degrees*Math.PI/180,dx=Math.sin(angle),dz=Math.cos(angle);
      const extent=points.reduce((max,[x,z])=>Math.max(max,x*dx+z*dz),-Infinity);
      const physics=kartBodyWidth/2+Math.abs(dz)*kartBodyArm;
      assert.ok(Math.abs(extent-physics)<.035,model+' bumper error at '+degrees+'°: '+(extent-physics));
    }
    disposeRaceVehicle(kart);
  }
});

test('chase camera follows ordinary steering promptly and leaves a deliberate slide visible',()=>{
  const course={halfWidth:150,length:3000,sample:(s,lane=0)=>({x:-lane,z:s,y:0,yaw:0,slope:0})};
  for(const drift of [false,true]){
    const frame={},car={distance:0,lane:0,heading:0,travelHeading:0,speed:29};
    followDriver(frame,course,car,1.6,1/120);
    for(let i=1;i<=72;i++){
      driveKart(car,{gas:true,steer:i<=48?1:0,brake:false,drift},course,1/120,i*1000/120);
      followDriver(frame,course,car,1.6,1/120);
      const noseError=Math.abs(frame.yaw+car.heading);
      if(i===48)assert.ok(drift?noseError>.15:noseError<.055,'camera at turn-in, drift='+drift);
      if(i===72&&!drift)assert.ok(noseError<.015,'camera kept swinging after release');
    }
  }
});

test('a hit lifts the chassis, rises partly into its camera, and lands on its original road plane',()=>{
  const course=createSpeedCourse(0),car={distance:35,lane:0,heading:0,speed:0,airborneFrom:1200,airborneUntil:2250};
  const at=now=>{const f={};followDriver(f,course,car,1.7,1/60,now);return f.y;};
  assert.equal(kartLift(car,1200),0);assert.equal(kartLift(car,2250),0);
  const apex=kartLift(car,1725);
  assert.ok(apex>4&&at(1725)>at(1200)+1&&at(1725)<at(1200)+apex);
  assert.equal(at(1200),at(2250));assert.equal(kartLift({},1725),0);
});

test('at cruise and boost the shared chase keeps over two seconds of road in view',()=>{
  const course=createSpeedCourse(0),car={distance:25,lane:0,heading:0,travelHeading:0};
  const poses=[0,normalRaceSpeed/2,normalRaceSpeed,maxRaceSpeed].map(speed=>{
    const frame={};
    followDriver(frame,course,{...car,speed},1.7,1/60);
    if(speed>0)assert.ok(frame.sight/speed>2);
    return frame;
  });
  for(let i=1;i<poses.length;i++){
    assert.ok(poses[i].fov>poses[i-1].fov+2);
    assert.equal(poses[i].yaw,poses[0].yaw,'speed alone must not turn the camera');
  }
  const reduced={};
  followDriver(reduced,course,{...car,speed:0},1.7,1/60,100,true);
  const still={...reduced};
  followDriver(reduced,course,{...car,speed:maxRaceSpeed,boosted:1000},1.7,1/60,500,true);
  assert.equal(still.fov,reduced.fov);assert.equal(still.y,reduced.y);assert.ok(reduced.sight>200);
});

test('the physical arrow boards agree with the upcoming bend on all five circuits',()=>{
  for(let i=0;i<5;i++){
    const course=createSpeedCourse(i),boards=cornerBoards(course);
    assert.ok(boards.length>8);
    for(const b of boards){
      const a=course.sample(b.s+44),z=course.sample(b.s+80),yaw=z.yaw-a.yaw;
      assert.equal(b.direction,Math.sign(Math.atan2(Math.sin(yaw),Math.cos(yaw))));
      const lane=course.sample(b.s),side=(b.x-lane.x)*lane.rightX+(b.z-lane.z)*lane.rightZ;
      assert.ok(side*b.direction>course.halfWidth);
    }
  }
});
