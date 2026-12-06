const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const {Rehearsal}=require('../server/rehearsal-local.cjs');

const origin='http://127.0.0.1:4173';
function make(role='viewer'){
 return new Rehearsal(role,'실제 참가자','word',origin+'/lobby.html',()=>{});
}
function response(){
 const res=new EventEmitter();
 res.writeHead=(status,headers)=>Object.assign(res,{status,headers});
 res.end=body=>{res.data=JSON.parse(body);res.emit('finish');};
 return res;
}
async function post(run,route,body,from=origin){
 const req=Readable.from([JSON.stringify(body)]);
 Object.assign(req,{method:'POST',headers:{'content-type':'application/json',origin:from}});
 const res=response();await run.handle(req,res,new URL('/api/rehearsal/'+route,origin));return res;
}
test('each rehearsal sees its own identities even though HTTP cookies are shared between loopback ports',()=>{
 const a=make(),b=make();
 const headers=new Headers({Cookie:'arena_event_admin=official; '+a.cookiePrefix+'arena_event_browser=first; '+b.cookiePrefix+'arena_event_admin=second'});
 const env={};
 assert.equal(a.prepareRequest({},response(),new URL('/api/room/state',origin),headers,env),true);
 assert.equal(headers.get('cookie'),'arena_event_browser=first');
 assert.equal(env.ARENA_LOCAL_REHEARSAL,true);
 assert.equal(a.wrapCookie('arena_event_admin=abc; Path=/; HttpOnly'),a.cookiePrefix+'arena_event_admin=abc; Path=/api; HttpOnly');
 assert.notEqual(a.adminKey,b.adminKey);
});
test('opening the real participant seat cannot mint an admin room or mark a human as automated',()=>{
 const run=make(),res=response(),env={};
 const headers=new Headers({'x-rehearsal-player':'driver'});
 assert.equal(run.prepareRequest({},res,new URL('/api/room/create',origin),headers,env),false);
 assert.equal(res.status,403);
 assert.equal(run.prepareRequest({},res,new URL('/api/room/join',origin),headers,env),true);
 assert.equal(env.REHEARSAL_DRIVER_JOIN,false);
 assert.equal(env.REHEARSAL_BOT_JOIN,false);
 const privateHeaders=new Headers({'x-rehearsal-setup':run.setupKey,'x-rehearsal-player':'stand-in'});
 run.prepareRequest({},res,new URL('/api/room/join',origin),privateHeaders,env);
 assert.equal(env.REHEARSAL_BOT_JOIN,true);
 assert.equal(privateHeaders.has('x-rehearsal-setup'),false);
});
test('a role ticket sets only its owner session, works once, and is separate from permission to end',async()=>{
 const run=make(),session={code:'PLAY',playerId:'real-viewer',token:'viewer-token'};
 run.owner={session,cookies:{}};run.drive=()=>()=>{};
 const ticket=run.ticket;
 assert.equal((await post(run,'redeem',{ticket},'http://localhost:9999')).status,400);
 const entry=await post(run,'redeem',{ticket});
 assert.equal(entry.status,200);assert.deepEqual(entry.data.session,session);
 assert.equal(entry.data.rehearsal.role,'viewer');
 assert.equal((await post(run,'redeem',{ticket})).status,410);
 assert.equal((await post(run,'end',{endToken:ticket})).status,403);
 assert.equal((await post(run,'heartbeat',{endToken:entry.data.rehearsal.endToken})).status,200);
 assert.equal((await post(run,'end',{endToken:entry.data.rehearsal.endToken})).status,200);
 assert.equal(run.closed,true);
});
