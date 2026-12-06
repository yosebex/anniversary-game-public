import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {FootstepTracker} from '../dist/fps-audio.js';
import {clips} from '../dist/fps-sound-clips.js';
import {studioSurfaceAt} from '../dist/fps-studio-floor.js';
import {broadcastPovSound,receivePovSound} from '../dist/fps-pov-audio.js';

function actor(id, x) {
 return {id,x,y:0,z:0,hp:100,spawnSerial:1,weapon:'rifle'};
}
function track(actors) {
 const tracker=new FootstepTracker();
 const game={actors,time:3000,countdown:3000,status:'running',settings:{map:'studio'},visible:()=>false};
 const heard=[], actions=[];
 function tick(dt=50) {
  game.time+=dt;
  tracker.update(game,(kind,event,listener,occluded)=>heard.push({kind,...event,occluded}),
   (actor,kind)=>actions.push([actor.id,kind]));
 }
 tick(0);
 return {tick,heard,actions,game};
}

test('studio footsteps match the floor and every material has three audible takes',()=>{
 const pads=[{x:5,z:0,r:1.15}];
 for(const [x,z,want] of [[0,0,'wood'],[5,0,'metal'],[0,8,'concrete'],[-8,12,'metal'],[8,12,'carpet'],[-10,15,'carpet']]){
  assert.equal(studioSurfaceAt(x,z,pads),want);
 }
 const bytes=readFileSync(new URL('../dist/audio/fps-foley.wav',import.meta.url));
 const rate=bytes.readUInt32LE(24);
 assert.equal(rate,16000);
 for(const name of Object.keys(clips)){
  const [start,duration]=clips[name],offset=44+Math.round(start*rate)*2;
  const end=offset+Math.round(duration*rate)*2;
  assert.ok(end<=bytes.length,name);
  let peak=0;
  for(let i=offset;i<end;i+=2)peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)));
  assert.ok(peak>1000,name);
 }
 for(const surface of ['wood','concrete','metal','carpet']){
  for(let i=0;i<3;i++)assert.ok(clips[surface+i]);
 }
});

test('actual displacement drives footsteps and airborne movement never creates steps',()=>{
 const player=actor(0,0),t=track([player]);
 t.tick();player.x+=.9;t.tick();t.tick(0);
 player.y=.25;t.tick();player.x+=1.7;t.tick();
 player.y=0;t.tick();player.weapon='pistol';t.tick();
 player.crouching=true;t.tick();
 assert.deepEqual(t.heard.map(e=>e.kind),['step','jump','land','equip','cloth']);
 assert.equal(t.heard[0].surface,'wood');
 // Respawn, stale packet, silence at rest, and countdown never trigger foley.
 player.spawnSerial++;player.x=14;player.weapon='rifle';t.tick();
 player.x+=1.9;t.tick(800);t.tick();player.hp=0;t.tick();
 t.game.time=0;t.tick();assert.equal(t.heard.length,5);
});

test('local hearing is distance- and wall-limited, independent of other active seats',()=>{
 const self=actor(0,0),other=actor(1,3),t=track([self,other]);
 other.x+=1;t.tick();other.weapon='knife';t.tick();
 assert.deepEqual(t.heard.map(e=>[e.kind,e.occluded]),[['remoteStep',true],['remoteEquip',true]]);
 other.x=17;t.tick();other.x+=1;t.tick();
 assert.equal(t.heard.length,2);assert.deepEqual(t.actions.at(-1),[1,'step']);
});

test('spectator receives only the selected viewer and no positions or other actors',()=>{
 const peers=[
  {spectator:true,watchId:'viewer-1',channel:{bufferedAmount:0}},
  {spectator:true,watchId:'viewer-2',channel:{bufferedAmount:0}},
  {spectator:false,watchId:'viewer-1',channel:{bufferedAmount:0}}
 ],source={roomId:'viewer-1',roomTeam:'red',weapon:'sniper'},packets=[];
 const send=(channel,packet)=>packets.push([channel,JSON.parse(JSON.stringify(packet))]);
 const detail={surface:'wood',x:42,z:14,actor:3};
 broadcastPovSound(peers,source,'step',detail,send);
 broadcastPovSound(peers,{...source,roomTeam:'blue'},'step',detail,send);
 broadcastPovSound(peers,source,'remoteStep',detail,send);
 assert.deepEqual(packets,[[peers[0].channel,{type:'pov-sound',id:'viewer-1',kind:'step',weapon:'sniper',surface:'wood'}]]);
 const heard=[],audio={play:kind=>heard.push(kind),stopReload:()=>{}};
 receivePovSound(packets[0][1],'viewer-2',audio);
 receivePovSound(packets[0][1],'viewer-1',audio);
 assert.deepEqual(heard,['step']);
});
