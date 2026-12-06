const assert=require('node:assert/strict');
require('../dist/lab-core.js');
require('../dist/fps-anniversary-maps.js');
require('../dist/fps-core.js');
// Exercise the archived aircraft rules directly; live pistol matches use their dedicated 6v6 layout.
const game=new ArenaLab.FPS({count:1,weapon:'pistol',map:'airforce',seed:42});
game.time=4000;
const [a,b]=game.actors;
function stride(time,direction){
 Object.assign(a,{x:0,z:0,y:0});
 game.move(a,0,direction,.1,time);
 return Math.abs(a.z);
}
assert(stride(15000,-1)<stride(15000,1));
assert(stride(288000,-1)>stride(288000,1));
a.x=a.z=0;game.move(a,0,0,.1,140000);assert.notEqual(a.x,0);
function roll(time){
 game.time=time;
 const orb={id:91,owner:a.id,x:0,y:.15,z:0,vx:0,vy:0,vz:0,until:time+1500};
 game.grenades=[orb];for(let i=0;i<20;i++)game.grenadesStep(.02);
 game.grenades=[];return orb;
}
assert(roll(15000).z>0);assert(roll(288000).z<0);assert.notEqual(roll(140000).x,0);
const f=game.map.flight;
Object.assign(a,{...f.lounge,hp:10,ammo:1});
game.cabinSupply(a);assert.equal(a.hp,100);assert.equal(a.ammo,game.weapon.magazine);
a.hp=30;game.cabinSupply(a);assert.equal(a.hp,30);
game.time+=f.supplyDelay;game.cabinSupply(a);assert.equal(a.hp,100);
Object.assign(a,{x:3,z:0,yaw:-Math.PI/2,pitch:0});
for(let i=0;i<f.charges;i++){a.nextShot=0;assert(game.shoot(a));}
assert.equal(game.hatchCharge,f.charges);
a.x=4.25;game.move(a,1,0,.02);assert(a.diving);
assert(!game.enemies(b).includes(a));
Object.assign(b,{x:4.25,z:0});game.move(b,1,0,.02);assert(b.diving);
a.yaw=0;Object.assign(a,{x:f.sky.x,z:4,y:10,pitch:0,nextShot:0});
Object.assign(b,{x:f.sky.x,z:-4,y:10});assert(game.shoot(a));assert(b.hp<100);
assert(game.actors.every(actor=>actor.diving));
game.spawn(a);assert(!a.diving);assert.equal(a.y,0);
console.log('Cabin slope, turbulence, supply, charged gate and shared sky combat verified.');
