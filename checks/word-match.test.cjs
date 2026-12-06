const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');

// A short, deterministic dictionary lets the real recall engine reach every outcome.
function matchWith(opponent,...others){
 let clock=1000,random=.99;
 const math=Object.create(Math);math.random=()=>random;
 const ctx=vm.createContext({Math:math,Date:{now:()=>clock},crypto:{getRandomValues:array=>array.fill(0)},
  ArenaDictionary:{entries:[['가나'],['나가'],['나비'],['비가'],['나다'],['다나'],['가다']]},
  ArenaAILexicon:{entries:[['나가','초급'],['나비','초급']]}});
 ctx.window=ctx;
 for(const file of ['core.js','word-commentary.js','word-credit.js','multiplayer-games.js']){
  vm.runInContext(readFileSync(path.join(__dirname,'../dist',file),'utf8'),ctx);
 }
 ctx.ArenaCore.roundFirstLetters=(_,count)=>Array(count).fill('가');
 const make=(roster,format,warmup)=>new ctx.MultiplayerGames.WordMatch(roster,undefined,format,warmup);
 const match=make([{id:'me',name:'요망',team:'blue'},opponent,...others]);
 return {match,make,games:ctx.MultiplayerGames,advance(ms){clock+=ms;match.tick();},recall(value){random=value;}};
}

const host={id:'host',name:'요망',team:'blue',seat:'blue-0'};
const nari={id:'nari',name:'개나리',team:'blue',seat:'blue-1',bot:true,kind:'boss'};
const viewers=count=>Array.from({length:count},(_,index)=>({id:'v'+index,team:'red',seat:'red-'+index}));
test('rehearsal viewers can recall a word and their own ranked turn survives resume',()=>{
 const {make,games}=matchWith({id:'guest',team:'red'}),guest={...viewers(1)[0],rehearsalBot:true};
 const roster=[host,nari,guest],match=make(roster,'alliance');
 match.act(host.id,'가나');
 assert.equal(match.snapshot().turnId,guest.id);
 assert.equal(match.botPlan.kind,'recall');
 const resumed=games.WordMatch.restore(roster,match.snapshot(),match.checkpoint());
 assert.equal(resumed.botPlan.kind,'recall');
 resumed.act(guest.id,'나비');
 const card=resumed.snapshot().contributions.find(c=>c.playerId===guest.id);
 assert.equal(card.ranked,true);assert.equal(card.id,guest.id);assert.ok(card.score>0);
});
test('a warmup lasts one round, survives host reload and leaves all seven scored rounds fresh',()=>{
 const {make,games}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(1)];
 const practice=make(roster,'alliance',true);
 practice.act('host','가나');
 const resumed=games.WordMatch.restore(roster,practice.snapshot(),practice.checkpoint());
 assert.equal(resumed.snapshot().warmup,true);
 assert.equal(resumed.snapshot().turnId,'v0');
 resumed.lose('시간 초과');
 const result=resumed.snapshot();
 assert.equal(result.status,'finished');assert.equal(result.roundLimit,1);
 assert.ok(result.scores.blue>0);assert.ok(result.scores.red<0);
 assert.equal(result.nariLine,'거기서 막혔어? 허-접-♡');
 const hold=games.WordMatch.restore(roster,result,resumed.checkpoint());
 hold.nextRound(roster);hold.tick();
 assert.equal(hold.snapshot().status,'finished');
 const main=make(roster,'alliance'),start=main.snapshot();
 assert.equal(start.round,1);assert.equal(start.roundLimit,7);
 assert.equal(start.warmup,undefined);assert.equal(start.contributions.length,0);
 assert.equal(start.scores.blue,0);assert.equal(start.scores.red,0);
 main.act('host','가나');
 assert.equal(main.snapshot().last,'가나');
});
test('round admission keeps a replaced bot’s points with its team and gives the human a fresh record',()=>{
 const {make}=matchWith({id:'guest',team:'red'});
 const [viewer]=viewers(1),bot={...viewer,id:'bot',bot:true},roster=[host,nari,viewer];
 const match=make([host,nari,bot],'alliance');
 match.act('host','가나');match.act(bot.id,'나비');match.lose('시간 초과');
 const previous=match.snapshot();
 assert.ok(previous.scores.red>0);
 match.nextRound(roster);
 const current=match.snapshot();
 assert.equal(current.round,2);assert.equal(current.scores.red,previous.scores.red);
 assert.equal(current.roundScoreBase.red,previous.scores.red);
 assert.equal(current.roundScoreBase.cards['bot:'+bot.id].score,previous.scores.red);
 assert.equal(current.roundScoreBase.cards[viewer.id],undefined);
 assert.equal(current.players.find(p=>p.id===viewer.id).score,0);
 assert.ok(match.order.some(p=>p.id===viewer.id));
 assert.ok(match.order.every(p=>p.id!==bot.id));
 const restored=match.constructor.restore(roster,current,match.checkpoint());
 assert.equal(restored.snapshot().scores.red,previous.scores.red);
});
test('an absent viewer retains the same turn seat after host reload, with substitute credit separated',()=>{
 const {make}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(1)],absent=[host,nari];
 const original=make(roster,'alliance');
 original.act('host','가나');original.act('v0','나비');original.act('nari','비가');
 const points=original.contributions.get('v0').score;
 original.syncRoster(absent);
 const match=original.constructor.restore(absent,original.snapshot(),original.checkpoint());
 assert.equal(match.snapshot().turnId,'v0');
 assert.equal(match.players.find(p=>p.id==='v0').bot,true);
 match.act('v0','가다');
 assert.equal(match.contributions.get('v0').score,points);
 assert.equal(match.contributions.get('bot:v0').ranked,false);
 assert.equal(match.contributions.get('bot:v0').turns,1);
 match.syncRoster(roster);match.act('host','다나');match.act('v0','나가');
 assert.equal(match.contributions.get('v0').turns,2);
});
test('two passes swap the opponents, and the opening side alternates for every audience size',()=>{
 const {make}=matchWith({id:'guest',team:'red'});
 for(let count=1;count<=10;count++)for(const first of ['blue','red']){
  const roster=[host,nari,...viewers(count)],match=make(roster,'alliance');
  match.firstSide=first;match.beginRound();
  for(let round=1;round<=7;round++){
   const ids=Array.from(match.order,player=>player.id);
   assert.equal(ids.length,count*4);
   const redFirst=(first==='red')===(round%2===1);
   for(let i=redFirst?0:1;i<2*count;i+=2){
    assert.equal(ids[i],ids[i+2*count]);
    assert.notEqual(ids[(i+ids.length-1)%ids.length],ids[i-1+2*count]);
    assert.notEqual(ids[(i+1)%ids.length],ids[(i+1+2*count)%ids.length]);
   }
   assert.ok(match.order.every((p,i)=>p.team===(Boolean(i%2)!==redFirst?'red':'blue')));
   match.lose('시간 초과');match.nextRound();
  }
 }
});

test('accepted answers reach the reversed pass and the host reload keeps that exact position',()=>{
 const {make}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(2)];
 const match=make(roster,'alliance');
 for(const [id,word] of [['host','가나'],['v0','나비'],['nari','비가'],['v1','가다'],['nari','다나']]){
  assert.equal(match.snapshot().turnId,id);
  match.act(id,word,match.deadline);
 }
 assert.equal(match.snapshot().turnId,'v0');
 const json=value=>JSON.parse(JSON.stringify(value));
 const restore=match.constructor.restore(roster,json(match.snapshot()),json(match.checkpoint()));
 assert.equal(restore.snapshot().turnId,'v0');
 restore.act('v0','나가',restore.deadline);
 assert.equal(restore.snapshot().turnId,'host');
 restore.syncRoster(roster.filter(p=>p.id!=='v0'));
 assert.equal(restore.players.find(p=>p.id==='v0').bot,true);
 restore.syncRoster(roster);
 assert.equal(restore.players.find(p=>p.id==='v0').bot,false);
});

test('short rounds spread actual turns evenly for one through ten viewers and both starting teams',()=>{
 const {make}=matchWith({id:'guest',team:'red'});
 const words=['가나','나비','비가','가다','다나'];
 for(let count=1;count<=10;count++)for(const first of ['blue','red']){
  const audience=viewers(count),roster=[host,nari,...audience];
  let match=make(roster,'alliance');
  match.firstSide=first;match.beginRound();
  for(const length of [4,5,3,4,5,3,4]){
   const offered=new Set();
   for(const word of words.slice(0,length)){
    const scheduled=Array.from(match.snapshot().turnQueue);
    const id=scheduled[0];assert.equal(id,match.snapshot().turnId);offered.add(id);
    assert.deepEqual(new Set(scheduled),new Set(roster.map(p=>p.id)));
    match.act(id,word);assert.equal(match.last,word);
    const rotated=[...scheduled.slice(1),id];
    assert.deepEqual(Array.from(match.snapshot().turnQueue),rotated);
    // Restoring midway through a pass must preserve the scheduled opponents and remaining seats.
    const saved=match.checkpoint(),snapshot=match.snapshot();
    match=match.constructor.restore([...roster],snapshot,saved);
    assert.equal(match.snapshot().turnId,snapshot.turnId);
    assert.deepEqual(Array.from(match.snapshot().turnQueue),rotated);
    assert.deepEqual(Array.from(match.viewerOrder),Array.from(saved.viewerOrder));
   }
   offered.add(match.snapshot().turnId);match.lose('시간 초과');
   assert.equal(match.snapshot().turnQueue,undefined);
   assert.deepEqual(Array.from(match.snapshot().unofferedViewerIds).sort(),audience.filter(p=>!offered.has(p.id)).map(p=>p.id).sort());
   const turns=audience.map(p=>match.contributions.get(p.id)?.turns??0);
   assert.ok(Math.max(...turns)-Math.min(...turns)<=1,`${count} viewers, ${first} starts, round ${match.round}: ${turns}`);
   match.nextRound();
  }
  assert.ok(audience.every(p=>match.contributions.get(p.id)?.turns));
 }
});

test('only a present human without an offered turn qualifies for a skipped round',()=>{
 const {make}=matchWith({id:'guest',team:'red'});
 const roster=[host,nari,...viewers(5)];
 roster[2].bot=true;
 const match=make(roster,'alliance');
 assert.equal(match.snapshot().turnId,'host');
 match.syncRoster(roster.filter(p=>p.id!=='v2'));
 match.syncRoster(roster);
 match.act('host','가나');
 assert.equal(match.snapshot().turnId,'v1');
 match.lose('시간 초과');
 const snapshot=match.snapshot();
 assert.deepEqual(Array.from(snapshot.unofferedViewerIds),['v3','v4']);
 const recovered=match.constructor.restore(roster,snapshot,match.checkpoint());
 assert.deepEqual(Array.from(recovered.snapshot().unofferedViewerIds),['v3','v4']);
 recovered.syncRoster(roster.filter(p=>p.id!=='v3'));
 assert.deepEqual(Array.from(recovered.snapshot().unofferedViewerIds),['v3','v4']);
 recovered.nextRound();
 assert.equal(recovered.snapshot().turnId,'v2');
});

test('a saved match from before the rotation update finishes its existing round in its original order',()=>{
 const {make}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(3)];
 const match=make(roster,'alliance');
 match.act('host','가나');match.act('v0','나비');
 const snapshot=match.snapshot(),checkpoint=match.checkpoint();
 delete snapshot.unofferedViewerIds;delete checkpoint.viewerOrder;delete checkpoint.viewerOffset;
 const recovered=match.constructor.restore(roster,snapshot,checkpoint);
 assert.deepEqual(Array.from(recovered.order,p=>p.id),Array.from(match.order,p=>p.id));
 assert.equal(recovered.snapshot().turnId,'nari');
 recovered.lose('시간 초과');
 assert.equal(recovered.snapshot().unofferedViewerIds,undefined);
 recovered.nextRound();
 assert.equal(recovered.snapshot().turnId,'v1');
 assert.deepEqual(Array.from(recovered.snapshot().unofferedViewerIds),['v0','v2']);
});

test('a player returning to the lobby leaves the rotation and keeps earned points',()=>{
 const {match}=matchWith({id:'guest',name:'시청자',team:'red'},{id:'peer',name:'팀원',team:'red'});
 match.act('me','가나');
 match.act('guest','나비');
 match.act('peer','비가');
 const roster=match.players.map(p=>({...p,inLobby:p.id==='guest'}));
 const score=match.players.find(p=>p.id==='guest').score;
 assert(score>0);
 match.act('me','가나'); // already used, so it stays the host's turn
 match.syncRoster(roster);
 assert.equal(match.snapshot().turnId,'me');
 assert.deepEqual(Array.from(match.order,p=>p.id),['me','peer']);
 assert.equal(match.players.find(p=>p.id==='guest').score,score);
 const next=matchWith({id:'guest',team:'red'},{id:'peer',team:'red'}).match;
 next.act('me','가나');
 next.syncRoster(roster);
 assert.equal(next.snapshot().turnId,'peer');
 assert.equal(next.snapshot().last,'가나');
});

test('round opener notices keep the original player, letter and timeline time across turns',()=>{
 const {match,advance}=matchWith({id:'guest',name:'시청자',team:'red'});
 const first=JSON.parse(JSON.stringify(match.snapshot().roundOpeners));
 assert.deepEqual(first,[{round:1,playerId:'me',letter:'가',at:1000}]);
 match.act('me','가나');
 assert.deepEqual(JSON.parse(JSON.stringify(match.snapshot().roundOpeners)),first);
 advance(15000);match.nextRound();
 const openers=JSON.parse(JSON.stringify(match.snapshot().roundOpeners));
 assert.deepEqual(openers,[...first,{round:2,playerId:'guest',letter:'가',at:16000}]);
});

test('the host restores scores, used words, AI recall, turn and the ready break after reload',()=>{
 const {match,advance,recall}=matchWith({id:'boss',name:'개나리',kind:'boss',team:'red',bot:true});
 const copy=value=>JSON.parse(JSON.stringify(value));
 const resume=source=>source.constructor.restore(source.players,copy(source.snapshot()),copy(source.checkpoint()));
 match.act('me','가나');
 recall(.1);advance(1800);
 const restored=resume(match);
 assert.deepEqual(copy(restored.snapshot()),copy(match.snapshot()));
 assert.deepEqual(copy(restored.botPlan),copy(match.botPlan));
 assert.deepEqual(copy(restored.used),['가나']);
 advance(1200);restored.tick();
 assert.deepEqual(copy(restored.snapshot()),copy(match.snapshot()));
 match.lose('시간 초과');
 const paused=resume(match);
 assert.deepEqual(copy(paused.snapshot()),copy(match.snapshot()));
 paused.nextRound();
 assert.equal(paused.round,2);
 assert.equal(paused.roundOpeners.length,2);
});

test('all rejected submissions survive a quick correction in the shared snapshot',()=>{
 const {match}=matchWith({id:'guest',name:'시청자',team:'red'});
 match.act('me','가나');
 const deadline=match.deadline;
 match.act('me','차례 아님',deadline);
 match.act('guest','지난 차례',deadline-1);
 match.act('guest','오답하나',deadline);match.act('guest','오답둘',deadline);
 match.act('guest','나비',deadline);
 const snapshot=JSON.parse(JSON.stringify(match.snapshot()));
 assert.equal(snapshot.last,'나비');
 assert.equal(snapshot.turnId,'me');
 assert.deepEqual(snapshot.rejections.map(r=>[r.name,r.word]),[['시청자','오답하나'],['시청자','오답둘']]);
 assert.deepEqual(snapshot.submissions.map(r=>[r.playerId,r.word,!!r.reason]),[
  ['me','가나',false],['guest','오답하나',true],['guest','오답둘',true],['guest','나비',false]
 ]);
 assert.match(snapshot.rejections[0].reason,/사전에 없는/);
 assert.equal(snapshot.rejections[1].id,snapshot.rejections[0].id+1);
});

test('A missed recall is visible to participants; the selected word stays private until submitted',()=>{
 const {match,advance,recall}=matchWith({id:'ai',name:'개나리',kind:'boss',team:'red',bot:true});
 match.act('me','가나');
 advance(1390);
 assert.match(match.snapshot().decisions.at(-1).text,/단어 탐색/);
 advance(10);
 assert.match(match.snapshot().decisions.at(-1).text,/1번째 회상 실패/);
 recall(.1);advance(900);
 assert.match(match.snapshot().decisions.at(-1).text,/회상 성공/);
 assert(!JSON.stringify(match.snapshot().decisions).includes(match.botPlan.word));
 advance(1200);
 const snapshot=match.snapshot();
 assert.equal(snapshot.turnId,'me');assert.match(snapshot.decisions.at(-1).text,/제출/);
});

test('exhausted recall waits an unlimited time for readiness and round seven ends the match',()=>{
 const {match,advance}=matchWith({id:'ai',name:'개나리',kind:'boss',team:'red',bot:true});
 match.act('me','가나');
 advance(1800);advance(1600);
 let s=match.snapshot();assert.equal(s.status,'break');assert.equal(s.resumeAt,null);
 assert.match(s.decisions.at(-1).text,/기권/);
 const original=s.deadline;
 for(let round=2;round<=7;round++){
  advance(120000);assert.equal(match.status,'break');match.nextRound();
  s=match.snapshot();assert.equal(s.round,round);assert.equal(s.status,'playing');
  if(s.turnId==='me'){match.act('me','가나',original);assert.equal(match.last,'');}
  advance(15001);
 }
 assert.equal(match.snapshot().status,'finished');assert.equal(match.resumeAt,null);
});

test('Nari and ordinary bots use the same vocabulary and recall behavior',()=>{
 const {match,advance,recall}=matchWith({id:'bot',name:'봇 1',team:'red',kind:'bot',bot:true});
 const ai=matchWith({id:'ai',name:'개나리',team:'red',kind:'boss',bot:true});
 match.act('me','가나');ai.match.act('me','가나');
 const savedPlan=JSON.parse(JSON.stringify(match.botPlan));
 assert.deepEqual(savedPlan,JSON.parse(JSON.stringify(ai.match.botPlan)));
 assert.deepEqual(savedPlan.candidates.sort(),['나가','나비']);
 const snapshot=match.snapshot();
 const restored=match.constructor.restore(match.players,snapshot,{...match.checkpoint(),botPlan:{at:2300,word:'나다'}});
 assert.equal(restored.botPlan.kind,'recall');
 assert.equal(restored.botPlan.candidates.includes('나다'),false);
 advance(1800);ai.advance(1800);
 for(const current of [match,ai.match])assert.match(current.snapshot().decisions.at(-1).text,/회상 실패/);
 recall(.1);ai.recall(.1);advance(1600);ai.advance(1600);advance(1200);ai.advance(1200);
 assert.equal(match.last,ai.match.last);
 const answer=match.snapshot().submissions.at(-1);
 assert.equal(answer.name,'봇 1');assert.equal(answer.boss,false);
 assert.equal(ai.match.snapshot().submissions.at(-1).boss,true);
});

test('Skipping a break starts exactly one fresh turn with the same scores and next prompt',()=>{
 const {match,advance}=matchWith({id:'guest',name:'참가자',team:'red'});
 match.nextRound();assert.equal(match.round,1);
 match.act('me','가나');advance(15001);
 const rest=match.snapshot();assert.equal(rest.status,'break');
 match.nextRound();match.nextRound();
 const next=match.snapshot();
 assert.equal(next.round,2);assert.equal(next.status,'playing');assert.equal(next.turnId,'guest');
 assert.deepEqual(next.scores,rest.scores);assert.equal(next.letter,match.roundLetters[1]);
 assert.equal(next.deadline-next.clockAt,15000);assert.equal(next.resumeAt,null);
 match.round=7;match.lose('시간 초과');match.nextRound();assert.equal(match.status,'finished');assert.equal(match.round,7);
});

test('Nari reacts once to the player who lost and to the final team score',()=>{
 const {match,advance}=matchWith({id:'ai',name:'개나리',kind:'boss',team:'red',bot:true});
 advance(15001);
 const first=match.snapshot().nariLine;assert.match(first,/거기서 막혔어/);
 advance(1000);assert.equal(match.snapshot().nariLine,first);
 advance(59000);assert.equal(match.snapshot().nariLine,first);
 match.nextRound();assert.equal(match.snapshot().nariLine,'');
 advance(15001);assert.match(match.snapshot().nariLine,/내 머릿속 사전/);
 match.round=7;match.beginRound();match.players[0].score=999;
 advance(15001);assert.match(match.snapshot().nariLine,/졌네/);
 match.beginRound();match.players[0].score=0;advance(15001);assert.match(match.snapshot().nariLine,/동점/);
 match.players[0].team='red';match.players[1].team='blue';match.players[1].score=900;match.beginRound();
 advance(15001);assert.match(match.snapshot().nariLine,/점수판/);
});

test('legacy paused breaks keep their time and can resume or skip once',()=>{
 const {match,advance}=matchWith({id:'guest',name:'참가자',team:'red'});
 match.roundLimit=5;
 match.setBreakPaused(true);assert.equal(match.pausedBreakMs,null);
 advance(15001);advance(12345);match.setBreakPaused(true);
 const paused=match.snapshot();assert.equal(paused.pausedBreakMs,47655);assert.equal(paused.resumeAt,null);
 advance(90000);match.setBreakPaused(true);assert.equal(match.round,1);assert.equal(match.pausedBreakMs,47655);
 match.setBreakPaused(false);advance(1000);match.setBreakPaused(false);match.setBreakPaused(true);
 assert.equal(match.pausedBreakMs,46655);advance(60000);match.setBreakPaused(false);
 advance(46654);assert.equal(match.status,'break');advance(1);assert.equal(match.round,2);assert.equal(match.pausedBreakMs,null);
 advance(15001);match.setBreakPaused(true);match.nextRound();match.setBreakPaused(false);
 assert.equal(match.round,3);assert.equal(match.status,'playing');assert.equal(match.snapshot().pausedBreakMs,null);
 advance(15001);assert.equal(match.snapshot().resumeAt-match.snapshot().clockAt,60000);
});

test('the last valid answer earns 150 and a lost turn costs 150, including after host reload',()=>{
 const {make}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(2).map((p,i)=>({...p,name:'시청자 '+i}))];
 const match=make(roster,'alliance');
 match.act('host','가나');
 match.act('v0','가나');
 match.act('v0','나비');
 assert.equal(match.snapshot().turnId,'nari');
 const before=match.snapshot();
 const pointOf=id=>before.contributions.find(card=>card.playerId===id).score;
 const restore=match.constructor.restore(roster,JSON.parse(JSON.stringify(before)),match.checkpoint());
 restore.lose('시간 초과');
 restore.lose('시간 초과');
 const after=restore.snapshot();
 assert.equal(after.contributions.find(card=>card.playerId==='v0').score,pointOf('v0')+150);
 assert.equal(after.contributions.find(card=>card.playerId==='v0').turns,1);
 assert.equal(after.contributions.find(card=>card.playerId==='nari').score,-150);
 assert.equal(after.contributions.find(card=>card.playerId==='nari').turns,1);
 assert.equal(after.scores.blue,pointOf('host')-150);
 assert.equal(after.scores.red,pointOf('v0')+150);
 assert.equal(after.roundSettlement.points,150);
 assert.equal(after.roundSettlement.bonusName,'시청자 0');
 assert.equal(before.contributions.find(card=>card.playerId==='v0').score,pointOf('v0'));
 restore.nextRound();
 assert.equal(restore.snapshot().roundSettlement,undefined);
 const first=restore.snapshot().turnId;
 restore.lose('시간 초과');
 const next=restore.snapshot();
 assert.equal(next.roundSettlement.points,150);
 assert.equal(next.roundSettlement.bonusName,undefined);
 const previousScore=after.contributions.find(card=>card.playerId===first)?.score??0;
 assert.equal(next.contributions.find(card=>card.playerId===first).score,previousScore-150);
 assert.equal(next.scores.blue+next.scores.red,after.scores.blue+after.scores.red-150);
 assert.equal(next.roundScoreBase.red,after.scores.red);
 assert.equal(next.roundScoreBase.blue,after.scores.blue);
 for(const card of after.contributions){
  assert.equal(next.roundScoreBase.cards[card.id].score,card.score);
  assert.equal(next.roundScoreBase.cards[card.id].turns,card.turns);
 }
 const reloaded=restore.constructor.restore(roster,next,restore.checkpoint());
 assert.deepEqual(reloaded.snapshot().roundScoreBase,next.roundScoreBase);
 const oldSnapshot={...next};delete oldSnapshot.roundScoreBase;
 const legacy=restore.constructor.restore(roster,oldSnapshot,restore.checkpoint());
 assert.equal(legacy.snapshot().roundScoreBase,undefined);
 legacy.nextRound();
 assert.equal(legacy.snapshot().roundScoreBase.red,next.scores.red);
});
test('an automatic substitute changes its team score without changing the human contribution',()=>{
 const {make,games}=matchWith({id:'guest',team:'red'}),roster=[host,nari,...viewers(1)];
 const match=make(roster,'alliance');
 match.act('host','가나');
 match.act('v0','나비');
 match.act('nari','비가');
 match.syncRoster([host,nari]);
 match.act('v0','가다');
 match.lose('시간 초과');
 const {contributions,scores}=match.snapshot();
 const human=contributions.find(card=>card.playerId==='v0'&&card.ranked);
 const bot=contributions.find(card=>card.playerId==='v0'&&!card.ranked);
 assert.equal(human.turns,1);
 assert.equal(bot.turns,1);
 assert.equal(bot.score,human.score+150);
 assert.equal(scores.red,human.score+bot.score);
 assert.equal(games.wordContributionRanks(contributions,roster).get('v0').score,human.score);
});
test('the individual ranking compares exact averages, ties and negative scores, and skips bots and sit-outs',()=>{
 const {wordContributionRanks}=matchWith({id:'guest',team:'red'}).games;
 const cards=[
  {playerId:'negative',score:-20,turns:1,ranked:true},
  {playerId:'first',score:240,turns:2,ranked:true},
  {playerId:'tie',score:120,turns:1,ranked:true},
  {playerId:'third',score:200,turns:2,ranked:true},
  {playerId:'bot',score:900,turns:1,ranked:false},
  {playerId:'sit-out',score:0,turns:0,ranked:true}
 ];
 assert.deepEqual(Array.from(wordContributionRanks(cards),([id,row])=>[id,row.rank]),
  [['first',1],['tie',1],['third',3],['negative',4]]);
 assert.equal(wordContributionRanks(cards,[{id:'bot',team:'red',kind:'bot',bot:true}]).has('bot'),false);
});

test('an alliance break and final board can rank practice bots without crediting them for awards',async()=>{
 const {beginContributions,settleContributions}=await import('../server/contribution-ledger.mjs');
 const {make,games}=matchWith({id:'guest',team:'red'}),viewer={...viewers(1)[0],name:'시청자'};
 const bot=n=>({id:'audience-bot-'+n,name:'시청자 봇 '+n,team:'red',seat:'red-'+(n-1),kind:'audience-bot',bot:true});
 const active=bot(2),waiting=bot(3),roster=[{...host,host:true},nari,viewer,active,waiting];
 const match=make(roster,'alliance'),state={game:'word',matchFormat:'alliance',matchId:'mixed',players:roster};
 beginContributions(state,roster);
 for(const [id,word] of [['host','가나'],[viewer.id,'나비'],['nari','비가'],[active.id,'가다']]){
  match.act(id,word);assert.equal(match.last,word);
 }
 match.lose('시간 초과');
 const first=match.snapshot();
 assert.equal(first.status,'break');
 // This is precisely the card/seat representation cached by previous game clients.
 const oldBreak={...first,
  contributions:first.contributions.map(({id,playerId,team,seat,ranked,score,turns})=>({id,playerId,team,seat,ranked,score,turns})),
  players:first.players.map(({id,name,team,seat,score})=>({id,name,team,seat,score}))};
 const recovered=match.constructor.restore(roster,oldBreak,match.checkpoint());
 for(const snapshot of [first,oldBreak,recovered.snapshot()]){
  const ranks=games.wordContributionRanks(snapshot.contributions,roster);
  const card=snapshot.contributions.find(row=>row.playerId===active.id);
  assert.equal(ranks.get(active.id)?.score,card.score);
  assert.equal(ranks.get(active.id)?.rank,1);
  assert.ok(ranks.has(viewer.id));
  assert.equal(ranks.has(waiting.id),false);
 }
 for(let round=1;round<=7;round++){
  if(round>1){recovered.nextRound();recovered.lose('시간 초과');}
  state.match=recovered.snapshot();
  assert.equal(settleContributions(state,Date.now()),true);
 }
 assert.equal(state.match.status,'finished');
 const finalRanks=games.wordContributionRanks(state.match.contributions,roster);
 assert.equal(finalRanks.get(active.id)?.score,state.match.contributions.find(row=>row.playerId===active.id).score);
 assert.deepEqual(Object.keys(state.contributionLedger),[viewer.id]);
 assert.deepEqual(Object.keys(state.skillAwards.word.comparisons),[viewer.id]);
});

test('results show rounded contribution on a 0–100 scale',()=>{
 const {wordContributionRating}=matchWith({id:'guest',team:'red'}).games;
 assert.equal(wordContributionRating({score:189,turns:2}),95);
 assert.equal(wordContributionRating({score:283,turns:3}),94);
 assert.equal(wordContributionRating({score:361,turns:3}),100);
 assert.equal(wordContributionRating({score:-23,turns:2}),0);
 assert.equal(wordContributionRating({score:0,turns:0}),0);
 assert.equal(wordContributionRating(undefined),0);
});

test('set credit sums each completed round once and keeps human and substitute turns separate',()=>{
 const {make,games}=matchWith({id:'guest',team:'red'}),viewer=viewers(1)[0],roster=[host,nari,viewer];
 let match=make(roster,'alliance');
 const copy=value=>JSON.parse(JSON.stringify(value));
 const totals=new Map(),prior=new Map();
 for(let round=1;round<=7;round++){
  if(round>1)match.nextRound(roster);
  assert.equal(match.snapshot().aiSetCredits,undefined);
  for(const word of ['가나','나비','비가','가다']){
   const id=match.snapshot().turnId;
   if(round%2===1 && word==='가다')match.syncRoster([host,nari]);
   match.act(id,word);
   assert.equal(match.last,word);
  }
  match.lose('시간 초과');match.lose('시간 초과');
  const snapshot=match.snapshot();
  for(const card of snapshot.contributions){
   const before=prior.get(card.id)??{score:0,turns:0},turns=card.turns-before.turns;
   const rating=turns?Math.min(100,Math.max(0,Math.round((card.score-before.score)/turns))):0;
   totals.set(card.id,(totals.get(card.id)??0)+rating);
   prior.set(card.id,card);
   assert.equal(games.wordSetCredit(snapshot,card),totals.get(card.id)/7);
  }
  const aiCredits=Object.fromEntries(snapshot.contributions.filter(card=>card.team==='blue'&&card.ranked)
   .map(card=>[card.playerId,totals.get(card.id)/7]));
  assert.deepEqual(copy(snapshot.aiSetCredits),aiCredits);
  match=match.constructor.restore(roster,copy(snapshot),copy(match.checkpoint()));
  const restored=match.snapshot();
  assert.deepEqual(copy(restored.aiSetCredits),aiCredits);
  for(const card of restored.contributions)assert.equal(games.wordSetCredit(restored,card),totals.get(card.id)/7);
 }
 assert.ok(totals.get(viewer.id)>0);
 assert.ok(totals.get('bot:'+viewer.id)>0);
 assert.ok([...prior.values()].some(card=>games.wordContributionRating(card)!==totals.get(card.id)/7));
});

test('legacy set totals are recovered only when the available turns identify an exact score',()=>{
 const {wordSetCredit}=matchWith({id:'guest',team:'red'}).games;
 const card={id:'a',turns:3,score:300};
 const roundScoreBase={cards:{a:{score:42,turns:2}}};
 assert.equal(wordSetCredit({round:1},card),100/7);
 assert.equal(wordSetCredit({round:2,roundScoreBase},card),(21+100)/7);
 assert.equal(wordSetCredit({round:3,roundScoreBase},card),null);
 assert.equal(wordSetCredit({round:6},card),null);
 assert.equal(wordSetCredit({round:6},undefined),0);
 assert.equal(wordSetCredit({round:6},{id:'a',turns:1,score:81}),81/7);
 assert.equal(wordSetCredit({round:6,roundScoreBase:{cards:{}}},card),100/7);
 roundScoreBase.cards.a.ratingSum=null;
 assert.equal(wordSetCredit({round:4,roundScoreBase},card),null);
 roundScoreBase.cards.a.ratingSum=41;
 assert.equal(wordSetCredit({round:4,roundScoreBase},card),141/7);
});

test('round and set contribution ranks handle ties, zero, sit-outs and unavailable history',()=>{
 const {wordCreditRanks}=matchWith({id:'guest',team:'red'}).games;
 const roster=[host,nari,...viewers(5),{id:'audience-bot-1',kind:'audience-bot',team:'red',bot:true}];
 const totals=[[20,1],[50,1],[90,1],[90,1],[0,1],[70,1],[0,0],[80,1]];
 const contributions=roster.map((p,i)=>({id:p.id,playerId:p.id,team:p.team,ranked:p.kind!=='audience-bot',score:totals[i][0],turns:totals[i][1]}));
 contributions.push({id:'bot:v2',playerId:'v2',team:'red',ranked:false,score:100,turns:1});
 const match={status:'break',round:3,contributions,roundScoreBase:{cards:{v3:{score:70,turns:1,ratingSum:70}}}};
 const ranks=(practice)=>JSON.parse(JSON.stringify(wordCreditRanks(match,roster,practice)));
 assert.deepEqual(ranks(false),{round:{v0:1,v1:1,v2:3},total:{v0:1,v1:1,v3:3,v2:4}});
 assert.deepEqual(ranks(true),{round:{v0:1,v1:1,'audience-bot-1':3,nari:4,host:5,v2:6},
  total:{v0:1,v1:1,'audience-bot-1':3,v3:4,nari:5,host:6,v2:7}});
 match.roundScoreBase.cards.v3={score:70,turns:2};
 contributions.find(card=>card.id==='v3').turns=2;
 assert.equal(ranks(false).total.v3,undefined);
 match.status='finished';
 assert.deepEqual(ranks(false).total,{});
 assert.deepEqual(ranks(true).total,{'audience-bot-1':1,nari:2,host:3});
});

test('official host compares against both AI seats and settled viewer credits while viewer standings stay independent',()=>{
 const {wordHostComparisonRanks,wordCreditRanks}=matchWith({id:'guest',team:'red'}).games;
 const roster=[host,nari,...viewers(2),{id:'audience-bot-1',kind:'audience-bot',team:'red',bot:true}];
 const match={status:'finished',round:7,roundScoreBase:{cards:{host:{score:84,turns:2,ratingSum:94}}},contributions:[
  {id:'host',playerId:'host',team:'blue',ranked:true,score:144,turns:3},
  {id:'nari',playerId:'nari',team:'blue',ranked:true,score:90,turns:1},
  {id:'bot:audience-bot-1',playerId:'audience-bot-1',team:'red',ranked:false,score:100,turns:1}
 ]};
 const receipt={entries:{v0:{status:'credited',points:60/7}},totals:{v0:21,v1:25,unplayed:0},
  ranks:{round:{v0:1},total:{v1:1,v0:2}}};
 const comparison=wordHostComparisonRanks(match,roster,receipt);
 assert.equal(comparison.round.host,2);
 assert.equal(comparison.round.v0,2);
 assert.equal(comparison.total.host,2);
 assert.equal(comparison.total.v1,1);
 assert.equal(comparison.total.unplayed,undefined);
 assert.equal(comparison.round['audience-bot-1'],undefined);
 assert.equal(wordCreditRanks(match,roster,false,receipt),receipt.ranks);
});
