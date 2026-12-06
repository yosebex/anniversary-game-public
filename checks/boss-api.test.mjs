import assert from 'node:assert/strict';
import {bossApi} from '../server/boss.mjs';

const base='https://arcade.example/api/boss/';
const env={OPENAI_API_KEY:'test-chat',ELEVENLABS_API_KEY:'test-voice',ELEVENLABS_VOICE_ID:'test-speaker'};
const post=(path,data)=>new Request(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
assert.deepEqual(await (await bossApi(new Request(base+'status'),{})).json(),{chat:false,voice:false,voiceKey:false});
assert.equal((await bossApi(post('chat',{message:'안녕'}),{})).status,503);
const request=post('chat',{message:'보스, 점수 봤어?',context:'FPS 인간 12 대 AI 8',voice:true});
const result=await (await bossApi(request,env,async(url,options)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');
 const body=JSON.parse(options.body);
 assert.match(body.input.at(-1).content,/12 대 AI 8/);
 assert.equal(body.store,false);
 assert.equal(body.model,'gpt-6-luna');
 assert.deepEqual(body.reasoning,{effort:'none'});
 return Response.json({output:[{type:'message',content:[{type:'output_text',text:'네 점수 봤어. 내가 따라갈게.'}]}]});
})).json();
assert.ok(result.ticket);
const voice={reply:result.reply,...result.ticket};
const playback=await bossApi(post('voice',voice),env,async(url,options)=>{
 assert.match(url,/text-to-speech\/test-speaker/);
 assert.equal(JSON.parse(options.body).text,result.reply);
 assert.equal(options.headers['xi-api-key'],env.ELEVENLABS_API_KEY);
 return new Response('mock mp3');
});
assert.equal(playback.headers.get('content-type'),'audio/mpeg');
assert.equal(await playback.text(),'mock mp3');
for(const invalid of [{...voice,reply:'다른 말'},{...voice,expires:0}])
 assert.equal((await bossApi(post('voice',invalid),env)).status,403);
const other=post('chat',{message:'hi'});other.headers.set('origin','https://elsewhere.example');
assert.equal((await bossApi(other,env)).status,403);
assert.equal((await bossApi(post('chat',{message:'hi'}),env,()=>new Response(null,{status:429}))).status,502);
assert.equal((await bossApi(post('voice',voice),env,()=>{throw Error();})).status,502);
console.log('boss chat and voice contracts passed');


const keyOnly={ELEVENLABS_API_KEY:'test-key'};
const replies=[];
async function speech(url,options){
 assert.match(url,/text-to-speech\/(first|second)/);
 replies.push(JSON.parse(options.body).text);
 return new Response('test');
}
for(const id of ['first','second']){
 const sample=await bossApi(post('voice-preview',{voiceId:id,reply:'override'}),keyOnly,speech);
 assert.equal(sample.status,200);
}
assert.equal(replies[0],replies[1]);
assert.notEqual(replies[0],'override');
assert.equal((await bossApi(post('voice-preview',{voiceId:'sk_hidden'}),keyOnly,speech)).status,400);
assert.equal((await bossApi(post('voice-preview',{}),keyOnly,speech)).status,400);
assert.equal((await bossApi(post('voice-preview',{voiceId:'first'}),{},speech)).status,503);
const custom=await (await bossApi(post('chat',{message:'안녕',voice:true,voiceId:'second'}),{...env,ELEVENLABS_VOICE_ID:''},async()=>Response.json({output:[{type:'message',content:[{type:'output_text',text:'또 왔어?'}]}]}))).json();
assert.ok(custom.ticket);
assert.equal((await bossApi(post('voice',{...custom.ticket,reply:custom.reply,voiceId:'second'}),{...env,ELEVENLABS_VOICE_ID:''},speech)).status,200);

const surrender='안 떠올라… 이번 라운드는 기권이야. 다음 글자로 와 봐.';
for (const [line,spoken] of [
 ['밥솥','밥솥'],
 ['거기서 막혔어? 그 글자 기억해 둬.','거기서 막혔어? 그 글자 기억해 둬.'],
 [surrender,'안 떠올라, 이번 라운드는 기권이야. 다음 글자로 와 봐.'],
 ['이번 제시어는 ‘가나다라마’. 다섯 라운드, 끝까지 버텨 봐 ♡','이번 제시어는 가나다라마. 다섯 라운드, 끝까지 버텨 봐']
]) {
 const res=await bossApi(post('voice-event',{voiceId:'first',reply:line}),keyOnly,async(url,opts)=>{
   assert.match(url,/text-to-speech\/first/);
   assert.equal(JSON.parse(opts.body).text,spoken);
   return new Response('test speech');
 });
 assert.equal(res.status,200);
 assert.equal(res.headers.get('content-type'),'audio/mpeg');
}
assert.equal((await bossApi(post('voice-event',{voiceId:'first',reply:'arbitrary text'}),keyOnly,speech)).status,400);
assert.equal((await bossApi(post('voice-event',{voiceId:'first',reply:'가나다랴먀'}),keyOnly,speech)).status,400);
assert.equal((await bossApi(post('voice-event',{reply:surrender}),keyOnly,speech)).status,400);
assert.equal((await bossApi(post('voice',{voiceId:'first',reply:surrender}),keyOnly,speech)).status,403);

for(const [original,expected] of [
 ['**봤어?** ♡ 3.5초… 50%야! 👩‍💻','봤어? 3.5초, 50퍼센트야!'],
 ['좋아 ㅋㅋㅋ! 1~2점, +3점, -2점. 01:30','좋아! 1에서 2점, 플러스 3점, 마이너스 2점. 01:30'],
 ['♡✨👩‍💻‼️',null]
]){
 const chat=await bossApi(post('chat',{message:'안녕',voice:true}),env,async()=>Response.json({output:[{type:'message',content:[{type:'output_text',text:original}]}]}));
 const {reply,ticket}=await chat.json();
 assert.equal(reply,original);
 let calls=0;
 const response=await bossApi(post('voice',{reply,...ticket}),env,async(url,options)=>{
   calls++;
   assert.equal(JSON.parse(options.body).text,expected);
   return new Response('audio');
 });
 assert.equal(response.status,expected?200:204);
 assert.equal(calls,expected?1:0);
}
