import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {roomApi} from '../server/lobby.mjs';
const db=new DatabaseSync(':memory:');db.exec(await readFile(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...values){return {async first(){return db.prepare(sql).get(...values)||null},async run(){return {meta:{changes:Number(db.prepare(sql).run(...values).changes)}}}}}}}};
const env={DB,ARENA_HOST_SECRET_HASH:'a'.repeat(64),LOCAL_TRUSTED:true};
async function post(path,body){const r=await roomApi(new Request('https://arena.example/api/room/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({team:"blue",...body})}),env);return r.status;}
assert.equal(await post('create',{code:'A234',nickname:'host'}),200);
for(let i=0;i<10;i++)assert.equal(await post('join',{code:'BAD1',nickname:'guest'}),404);
assert.equal(await post('join',{code:'A234',nickname:'guest'}),429);
const clock=Date.now;Date.now=()=>clock()+10*60*1000+1;
try{assert.equal(await post('join',{code:'A234',nickname:'guest'}),200);for(let i=0;i<20;i++)assert.equal(await post('join',{code:'A234',nickname:'guest'}),409,'duplicate name must not count as a bad code');assert.equal(await post('join',{code:'A234',nickname:'guest2'}),200);}finally{Date.now=clock;}
for(const code of ['A234','BAD1']){const r=await roomApi(new Request('https://arena.example/api/room/state?code='+code,{headers:{Authorization:'Bearer invalid'}}),env);assert.equal(r.status,401,'room existence is not revealed');}
{
 const prod={DB,ARENA_HOST_SECRET_HASH:'b'.repeat(64)};
 async function join(ip,code,name){const r=await roomApi(new Request('https://arena.example/api/room/join',{method:'POST',headers:{'content-type':'application/json',...(ip?{'CF-Connecting-IP':ip}:{})},body:JSON.stringify({code,nickname:name,team:"blue"})}),prod);return r.status;}
 assert.equal(await join(null,'BAD1','x'),503);
 for(let i=0;i<10;i++)assert.equal(await join('192.0.2.1','BAD1','x'),404);
 assert.equal(await join('192.0.2.1','A234','guest3'),429);
 assert.equal(await join('192.0.2.2','A234','guest3'),200,'other networks are unaffected');
 const original=Date.now,base=original();let now=base;Date.now=()=>now;
 try{for(let i=0;i<9;i++)assert.equal(await join('192.0.2.3','BAD1','x'),404);now=base+9*60*1000;assert.equal(await join('192.0.2.3','BAD1','x'),404);now=base+10*60*1000+1;assert.equal(await join('192.0.2.3','A234','guest4'),429,'lock lasts ten minutes after the tenth error');now=base+19*60*1000+1;assert.equal(await join('192.0.2.3','A234','guest4'),200);}finally{Date.now=original;}
}
console.log('Ten bad codes trigger a timed limit; valid codes and unrelated lobby errors do not count.');
