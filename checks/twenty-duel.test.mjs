import assert from 'node:assert/strict';
import {bossApi} from '../server/boss.mjs';
import '../dist/lab-core.js';
import {TwentyDuel} from '../dist/twenty-duel.js';

const env={OPENAI_API_KEY:'test-key'};
const secret='겨울 바다의 빨간 우체통';
function route(data,answer,session='host-session') {
  const request=new Request('https://arena.example/api/boss/twenty-duel',{
    method:'POST',headers:{'content-type':'application/json','X-Arena-Session':session},body:JSON.stringify(data)
  });
  return bossApi(request,env,async (_url,options)=>{
    const {input,store}=JSON.parse(options.body);
    assert.equal(store,false);
    assert.ok(answer,'a model call was not expected');
    const text=answer(JSON.parse(input));
    return Response.json({output:[{type:'message',content:[{type:'output_text',text}]}]});
  });
}

const first=await route({action:'move',word:secret,turns:[]},input=>{
  assert.deepEqual(input,{남은기회:20,경기기록:[]});
  return 'Q: 직접 손으로 만질 수 있어?';
});
const move=await first.json();
assert.deepEqual(move,{kind:'question',text:'직접 손으로 만질 수 있어?'});
const turns=[{...move,answer:'예'}];
assert.equal((await route({action:'move',turns},()=> 'Q: 직접 손으로 만질 수 있어')).status,502);
assert.equal((await route({action:'move',turns:[{...move,answer:'정답'}]})).status,400);

const start=await (await route({action:'start'},()=>JSON.stringify({word:secret,meaning:'겨울 바다에 있는 붉은 우편함',aliases:['겨울 바다 빨간 우편함']}))).json();
assert.deepEqual(Object.keys(start),['round']);
assert.ok(!start.round.includes(secret));
const reveal={action:'reveal',round:start.round};
assert.deepEqual(await (await route(reveal)).json(),{word:secret});
assert.equal((await route(reveal,null,'different-session')).status,400);
assert.equal((await route({...reveal,round:start.round+'j'})).status,400);
const ask={action:'ask',round:start.round,text:'펭귄처럼 움직이나요?',turns:[]};
assert.deepEqual(await (await route({...ask,text:'정답은 10글자야?'})).json(),{answer:'예'});
assert.deepEqual(await (await route({...ask,text:'정답은 13글자야?'})).json(),{answer:'아니오'});
assert.equal((await route(ask,null,'different-session')).status,400);
assert.equal((await route({...ask,round:start.round+'j'})).status,400);
assert.deepEqual(await (await route(ask,input=>{
  assert.equal(input.정답,secret);
  return 'UNKNOWN';
})).json(),{answer:'애매함'});

const yut=await (await route({action:'start'},()=>JSON.stringify({
  word:'윷놀이',meaning:'윷을 던져 말을 움직이는 한국 전통 놀이',aliases:['윷']
}))).json();
const question=(text,turns=[])=>({action:'ask',round:yut.round,text,turns});
for(const [text,answer] of [
  ['정답이 세 글자야?','예'],
  ['정답이 두 글자야?','아니오'],
  ['정답이 한 글자야?','아니오'],
  ['정답이 3글자인가요?','예'],
  ['정답의 이름은 3글자 이상이죠?','예'],
  ['제시어의 글자 수가 셋인가요?','예'],
  ['총 세 글자로 이루어져 있나요?','예'],
  ['제시어는 삼 음절인가요?','예'],
  ['정답이 세 글자보다 짧아?','아니오'],
  ['혹시 네 글자 미만인가요?','예'],
  ['정답이 세 글자가 아닌가요?','아니오'],
  ['정답은 두 글자가 아니야?','예']
]){
  const response=await route(question(text));
  assert.equal(response.status,200,text);
  assert.deepEqual(await response.json(),{answer},text);
}
const previousQuestions=[{kind:'question',text:'정답이 세 글자야?',answer:'아니오'}];
assert.deepEqual(await (await route(question('만질 수 있어?',previousQuestions),input=>{
  assert.equal(input.이전질문[0].answer,'예');
  assert.equal(input.정답,'윷놀이');
  return 'NO';
})).json(),{answer:'아니오'});
assert.deepEqual(await (await route(question('세 글자이고 음식이야?'),()=> 'UNKNOWN')).json(),{answer:'애매함'});

const wrong={action:'guess',round:start.round,text:'펭귄',turns:[]};
assert.deepEqual(await (await route(wrong,()=> 'NO')).json(),{correct:false});
assert.deepEqual(await (await route({...wrong,text:'겨울 바다 빨간 우편함'})).json(),{correct:true,word:secret});
const last=Array.from({length:19},(_,index)=>({kind:'question',text:'질문 '+index,answer:'애매함'}));
assert.equal((await route({...ask,turns:last})).status,400);
assert.equal((await route({action:'move',turns:last},()=> 'Q: 뭔가요?')).status,502);
assert.deepEqual(await (await route({...wrong,turns:last},()=> 'NO')).json(),{correct:false,word:secret});

const game=new TwentyDuel({count:1,difficulty:'normal'});
game.pick('진행자가 만든 말');
assert.ok(!JSON.stringify(game.export()).includes('진행자가 만든 말'));
game.record(move,'예');
game.record({kind:'guess',text:'진행자가 만든 말'},'정답');
game.reveal(true,game.playerWord);
game.beginGuessing(start.round);
assert.ok(!JSON.stringify(game.export()).includes(start.round));
game.record({kind:'guess',text:secret},'정답');
game.reveal(true,secret);
assert.equal(game.winner,'humans');
assert.equal(game.teamPoints,1);
assert.equal(game.aiPoints,0);

const stopped=new TwentyDuel({count:1,difficulty:'normal'});
stopped.pick('진행자가 만든 말');
stopped.reveal(false,stopped.playerWord);
stopped.beginGuessing(start.round);
stopped.abort();
stopped.reveal(false,secret);
assert.equal(stopped.status,'aborted');
assert.equal(stopped.winner,null);
assert.equal(stopped.rounds[1].word,secret);
assert.equal(stopped.rounds[1].stopped,true);
