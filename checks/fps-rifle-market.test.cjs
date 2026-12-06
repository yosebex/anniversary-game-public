const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),ctx={};
for(const f of ['lab-core.js','fps-core.js','fps-feedback.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),ctx);
const F=ctx.ArenaLab.FPS,make=cfg=>new F({map:'namdaemun',weapon:'rifle',enemyBots:true,count:4,seed:42,...cfg});
const g=make({count:10}),map=g.map;
assert.equal(map.id,'namdaemun-lanes-v2');assert.equal(g.id,'rifle');assert.equal(g.actors.length,20);assert.equal(new Set(g.actors.map(a=>a.x+','+a.z)).size,20);
for(const a of g.actors){assert.ok(g.free(a.x,a.z),'blocked actor '+a.id);assert.equal(a.ammo,30);assert.ok(g.route(a,a.team==='ai'?g.actors[0]:g.boss).length>0);}
for(const [x,z]of map.spawns)assert.ok(g.free(x,z),'blocked fallback '+x+','+z);
const {cells,lookup}=g.nav,seen=new Set([0]),queue=[0];for(let n=0;n<queue.length;n++){const p=cells[queue[n]];for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]]){const i=lookup.get((p.x+dx)+','+(p.z+dz));if(i!==undefined&&!seen.has(i)){seen.add(i);queue.push(i);}}}assert.equal(seen.size,cells.length);
// Counters block a crouched shot; fabric roofs also block upward shots and grenades.
const stall=map.walls.find(w=>w.kind==='stall'),origin={x:stall.x,y:.98,z:stall.z+stall.d/2+.1};
assert.ok(g.wallDistance(origin,{x:0,y:0,z:-1})<.12);
assert.ok(Math.abs(g.wallDistance({x:stall.x,y:2,z:stall.z},{x:0,y:1,z:0})-.8)<1e-6);
g.grenades.push({id:1,owner:0,spawn:1,x:stall.x,y:2.6,z:stall.z,vx:0,vy:12,vz:0,until:10000});g.grenadesStep(.02);assert.ok(g.grenades[0].vy<0);
assert.ok(g.wallDistance({x:-2.8,y:1.52,z:-14},{x:0,y:0,z:-1},24)>=24);
// Isolate manual input from bots and use engine ticks to test exact fire/reload timing.
const firing=()=>{const m=make({count:1});m.bot=()=>{};m.advanceTo(3000);Object.assign(m.boss,{x:18,z:-18});return m;};
const m=firing(),a=m.actors[0];assert.equal(m.shoot(a),true);assert.equal(a.ammo,29);assert.equal(a.nextShot,3120);m.advanceTo(3100);assert.equal(m.shoot(a),false);m.advanceTo(3120);assert.equal(m.shoot(a),true);assert.equal(a.burst,2);
const spreads=m.events.filter(e=>e.type==='shot');assert.ok(spreads[1].spread>spreads[0].spread);
m.advanceTo(3420);m.shoot(a);assert.equal(a.burst,1);m.input.crouch=true;m.advanceTo(3720);m.shoot(a);assert.ok(Math.abs(m.events.filter(e=>e.type==='shot').at(-1).spread/spreads[0].spread-.6)<1e-9);m.input.crouch=false;
assert.equal(m.reload(),true);assert.equal(a.reloadUntil,5420);assert.equal(m.shoot(a),false);m.advanceTo(5400);assert.equal(a.ammo,26);m.advanceTo(5420);assert.equal(a.ammo,30);assert.equal(a.burst,0);assert.equal(a.reloadUntil,0);
m.spawn(a);assert.equal(a.ammo,30);assert.equal(a.burst,0);assert.equal(a.lastFired,-10000);
const held=firing();held.input.fire=true;held.advanceTo(3600);assert.equal(held.actors[0].stats.shots,5);assert.equal(held.actors[0].ammo,25);
assert.equal(ctx.ArenaFeedback.zoneAt(0,-18,map).name,'숭례문 쪽');assert.equal(ctx.ArenaFeedback.zoneAt(0,18,map).name,'시장 입구');
assert.equal(new F({map:'airforce'}).weapon.id,'pistol');assert.equal(new F({map:'airforce'}).actors[0].ammo,12);
for(const count of [1,4,10]){const n=make({count,autoHuman:true});n.advanceTo(n.duration);assert.equal(n.status,'finished');assert.equal(n.history.length,300);const ai=n.actors.filter(a=>a.team==='ai'),humans=n.actors.filter(a=>a.team==='humans');assert.equal(n.teamScore,ai.reduce((s,a)=>s+a.stats.deaths*(a.id==='ai'?2:1),0));assert.equal(n.aiScore,humans.reduce((s,a)=>s+a.stats.deaths*(a.id===0?2:1),0));assert.ok(n.events.some(e=>e.type==='kill'));for(const a of n.actors){assert.ok(n.free(a.x,a.z));assert.ok(Number.isFinite(a.x+a.z+a.yaw+a.pitch));assert.ok(a.ammo>=0&&a.ammo<=30);}for(const e of n.events.filter(e=>e.type==='respawn'))assert.ok(n.free(e.x,e.z));const record=n.export();assert.equal(record.settings.weapon,'rifle');assert.equal(record.settings.map,'namdaemun');assert.equal(record.gameId,'rifle');assert.equal(record.gameVersion,5);assert.equal(record.state.rules.magazine,30);assert.equal(record.state.rules.reloadMs,1700);console.log('Market rifle '+count+'v'+count+': '+n.teamScore+' : '+n.aiScore);}
const fixed=make({count:10,autoHuman:true}),chunked=make({count:10,autoHuman:true});fixed.advanceTo(10000);for(let t=17;t<10000;t+=17)chunked.advanceTo(t);chunked.advanceTo(10000);assert.deepEqual(fixed.export(),chunked.export());fixed.abort();assert.equal(fixed.status,'aborted');assert.equal(fixed.grenades.length,0);
console.log('PASS: market connectivity/spawns, counters/awnings, rifle cadence/held fire/reload/spread/crouch/reset, 1/4/10 full rounds, scoring, records and determinism.');
