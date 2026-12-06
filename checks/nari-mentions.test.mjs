import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {roomApi} from '../server/lobby.mjs';

const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
const DB={prepare(sql){return {bind(...args){return {
 async first(){return db.prepare(sql).get(...args);},
 async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}
};}};}};
const env={DB,LOCAL_TRUSTED:true};
const calls=[];
let hold=null;
async function model(request){
 const body=await request.json();calls.push(body);
 if(hold)await hold;
 return Response.json({reply:body.message+'에 답했어',ticket:body.voice?{token:'public-test-ticket'}:null});
}
const code='NAR1',base='https://arena.example/api/room/';
async function post(action,token,data={}){
 const request=new Request(base+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,token,...data})});
 const result=await roomApi(request,env,model);assert.equal(result.status,200);return result.json();
}
async function view(token){
 const result=await roomApi(new Request(base+'state?code='+code,{headers:{Authorization:'Bearer '+token}}),env,model);
 return result.json();
}
const host=(await post('create',null,{nickname:'요망'})).token;
const guest=await post('join',null,{nickname:'빨강',team:'red'}),red=guest.token;
const saved=JSON.parse(db.prepare('SELECT state FROM arena_rooms WHERE code = ?').get(code).state);
saved.messages=[
 {id:'private',sender:guest.playerId,scope:'team',recipients:[guest.playerId],text:'이전 비공개 질문',toNari:true,answered:true},
 {id:'private-reply',sender:'boss',scope:'team',recipients:[guest.playerId],replyTo:'private',text:'이전 비공개 답변'},
 {id:'unanswered',sender:guest.playerId,scope:'team',recipients:[guest.playerId],text:'이전 비공개 대기',toNari:true}
];
db.prepare('UPDATE arena_rooms SET state = ? WHERE code = ?').run(JSON.stringify(saved),code);
let now=Date.now();
const clock=Date.now;
Date.now=()=>now;
try{
 const ask=async(token,text)=>post('chat',token,{text});
 const processNext=()=>post('nari-reply',host,{voice:true});
 assert.equal((await view(red)).messages.length,0);
 assert.equal((await view(host)).nariPending,false);
 await processNext();assert.equal(calls.length,0);
 await ask(red,'#@ 첫 인사');
 assert.equal((await view(host)).messages[0].text,'#@ 첫 인사');
 assert.equal((await view(host)).nariPending,false);
 await ask(red,'@다들 안녕');
 let release;hold=new Promise(resolve=>{release=resolve;});
 const pending=processNext();
 while(!calls.length)await new Promise(resolve=>setImmediate(resolve));
 await processNext();assert.equal(calls.length,1);
 const late=(await post('join',null,{nickname:'늦게 입장',team:'red'})).token;
 release();hold=null;assert.equal((await pending).speech.text,'다들 안녕에 답했어');
 assert.equal(calls[0].voice,true);assert.deepEqual(calls[0].history,[]);
 const messages=(await view(red)).messages;
 assert.equal(messages.length,3);assert.equal(messages[2].replyTo,messages[1].id);
 assert.deepEqual((await view(host)).messages,messages);
 assert.deepEqual((await view(late)).messages,messages);
 await post('ready',late,{ready:true});
 await post('ready',red,{ready:true});await post('start',host);
 await ask(red,'@두 번째 인사');
 assert((await processNext()).retryAfter>0);
 now+=3100;
 const publicResult=await processNext();
 assert.equal(publicResult.speech.text,'두 번째 인사에 답했어');
 assert.equal(calls[1].voice,true);
 assert.deepEqual(calls[1].history,[{role:'user',content:'다들 안녕'},{role:'assistant',content:'다들 안녕에 답했어'}]);
 assert.match(calls[1].context,/끝말잇기/);assert.equal((await view(host)).messages.length,5);
 await ask(red,'평범한 채팅');
 await processNext();assert.equal(calls.length,2);
 assert.equal((await view(host)).nariPending,false);
}finally{Date.now=clock;db.close();}
console.log('Public chat, mentions, replies, history, concurrency and protection for old private messages passed.');
