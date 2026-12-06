const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const scope={};for(const f of ['lab-core.js','fps-core.js','fps-feedback.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),scope);
const F=scope.ArenaLab.FPS,make=cfg=>new F({count:4,seed:42,enemyBots:true,...cfg});
const ten=make({count:10});assert.equal(ten.actors.length,20);assert.equal(ten.enemies(ten.actors[0]).length,10);assert.equal(ten.enemies(ten.boss).length,10);assert.equal(new Set(ten.actors.map(a=>a.x+','+a.z)).size,20);
assert.equal(ten.map.id,'yard-v2-teams');assert.ok(ten.map.width*ten.map.depth>32*24*2);
// Every navigable cell is connected: cover cannot split the arena or strand a spawn.
const {cells,lookup}=ten.nav,seen=new Set([0]),queue=[0];for(let i=0;i<queue.length;i++){const p=cells[queue[i]];for(const [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]]){const next=lookup.get((p.x+dx)+','+(p.z+dz));if(next!==undefined&&!seen.has(next)){seen.add(next);queue.push(next);}}}assert.equal(seen.size,cells.length);
for(const a of ten.actors){assert.ok(ten.free(a.x,a.z));assert.ok(ten.route(a,a.team==='ai'?ten.actors[0]:ten.boss).length>0);}
for(const [x,z]of ten.map.spawns)assert.ok(ten.free(x,z),'blocked spawn '+x+','+z);
// Both teams score and assist against ordinary bots; damage to allies is ignored.
const g=make();g.advanceTo(3000);const black=g.actors.find(a=>a.id==='enemy-1'),white=g.actors[1],other=g.actors[2],serial=other.spawnSerial;
assert.equal(g.damage('enemy-1',g.boss,100),0);assert.equal(g.damage(0,white,100),0);
g.damage(1,black,40);g.damage(0,black,60);assert.equal(g.teamScore,1);assert.equal(black.stats.deaths,1);assert.equal(g.players[0].stats.kills,1);assert.equal(g.players[1].stats.assists,1);assert.equal(g.players[0].contribution,60);assert.equal(g.bossStats.deaths,0);assert.equal(other.spawnSerial,serial);
g.spawn(black);g.damage('enemy-2',white,40);g.damage('enemy-1',white,60);assert.equal(g.aiScore,1);assert.equal(g.statsFor('enemy-1').kills,1);assert.equal(g.statsFor('enemy-2').assists,1);assert.equal(g.bossStats.kills,0);
g.damage('enemy-2',g.actors[0],100);assert.equal(g.aiScore,3);g.damage(2,g.boss,100);assert.equal(g.teamScore,3);
g.time+=1200;black.ammo=0;assert.equal(g.reload(black.id),true);assert.equal(black.stats.reloads,1);assert.equal(g.throwGrenade(black.id),true);assert.equal(black.stats.grenades,1);
const f=new scope.ArenaFeedback.CombatFeedback();f.consume([{at:4000,type:'damage',actor:0,target:'enemy-1',amount:34},{at:4000,type:'kill',actor:0,target:'enemy-1',points:1,assists:[]}],4000);assert.match(f.view(4000).lastEvent.text,/적군 봇 처치/);
// Full-length rounds account for every victim's point value, with isolated actor stats.
for(const count of [1,4,10]){const m=make({count,autoHuman:true});m.advanceTo(m.duration);assert.equal(m.status,'finished');assert.equal(m.history.length,300);const ai=m.actors.filter(a=>a.team==='ai'),humans=m.actors.filter(a=>a.team==='humans');assert.equal(m.teamScore,ai.reduce((s,a)=>s+a.stats.deaths*(a.id==='ai'?2:1),0));assert.equal(m.aiScore,humans.reduce((s,a)=>s+a.stats.deaths*(a.id===0?2:1),0));assert.equal(ai.reduce((s,a)=>s+a.stats.kills,0),humans.reduce((s,a)=>s+a.stats.deaths,0));assert.equal(humans.reduce((s,a)=>s+a.stats.kills,0),ai.reduce((s,a)=>s+a.stats.deaths,0));for(const a of m.actors){assert.ok(m.free(a.x,a.z));assert.ok(Number.isFinite(a.x+a.z+a.yaw+a.pitch));assert.ok((a.hp>0&&a.hp<=100)||(a.hp===0&&a.deadUntil>m.time));}assert.ok(m.players.every(p=>p.contribution===p.stats.damage));const record=m.export();assert.equal(record.gameVersion,4);assert.equal(record.state.actors.length,count*2);assert.equal(record.state.rules.teamSizes.ai,count);record.state.actors[0].stats.kills=-1;assert.ok(m.actors[0].stats.kills>=0);console.log('Matched '+count+'v'+count+': '+m.teamScore+' : '+m.aiScore);}
const a=make({count:10,autoHuman:true}),b=make({count:10,autoHuman:true});a.advanceTo(10000);for(let t=17;t<10000;t+=17)b.advanceTo(t);b.advanceTo(10000);assert.deepEqual(a.export(),b.export());
a.abort();const exported=a.export();a.advanceTo(300000);assert.deepEqual(a.export(),exported);
console.log('PASS: connected expanded map, 20 independent actors, team targeting/friendly fire, weighted scores and assists, enemy reload/grenade, 1/4/10 five-minute rounds, records, frame independence and abort.');
