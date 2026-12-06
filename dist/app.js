(()=>{
 'use strict';
 const $=id=>document.getElementById(id),C=ArenaCore;
 let dict=[...C.words],cfg={initial:15,decay:.94,minimum:2.5,...C.nariRecallDefaults,vocabulary:'normal',pair:0,auto:false};
 let players=[],ai={name:'개나리',score:0},running=false,round=1,pair=0,index=0,isAI=false,last='사과',used=new Set(),knowledge=new Set(),history=[],chat=[],gameCfg={...cfg},budget=15,started=0,deadline=0,plan=null,turnToken=0,lastHuman=null,assisted=false,chatReplies=0;
 let match=null,pendingDict=null,aiDecisions=[];
 const music=new Audio('word-bgm.wav');
 music.loop=true;
 const previewControl=$('wordMusicPreview');
 BossChat.registerMusic(music);
 function stopMusic(){
  music.pause();music.currentTime=0;previewControl.textContent='끝말잇기 음악 미리 듣기';
 }
 function playMusic(){
  $('wordMusicStatus').textContent='';
  music.play().catch(error=>{if(error.name==='AbortError')return;$('wordMusicStatus').textContent='재생할 수 없어. 미리 듣기를 눌러 다시 시도해 줘.';previewControl.textContent='끝말잇기 음악 미리 듣기';window.ArenaWaitingMusic?.setPreview(false);});
 }
 previewControl.addEventListener('click',()=>{
  if(!music.paused){stopMusic();window.ArenaWaitingMusic?.setPreview(false);return;}
  window.ArenaWaitingMusic?.setPreview(true);previewControl.textContent='재생 중지';playMusic();
 });
 const now=()=>performance.now();
 const matchActive=()=>!!match&&!match.completed;
 function safeText(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=text;return el;}
 function message(who,text,type=''){const el=safeText('div','message '+type,'');if(who)el.append(safeText('strong','',who));el.append(safeText('span','',text));$('chatLog').append(el);while($('chatLog').children.length>80)$('chatLog').firstChild.remove();$('chatLog').scrollTop=$('chatLog').scrollHeight;chat.push({who,text,type,at:new Date().toISOString()});}
 function boss(text,mood){displayBoss(text,mood);announceGameLine(text);}
 function displayBoss(text,mood){$('bossQuote').textContent=text;if(mood)$('bossMood').textContent=mood;message('개나리',text,'boss');}
 function feedback(text,error=false){$('feedback').textContent=text;$('feedback').className=error?'error':'';}
 const vocabularyLabels={easy:'쉬움 · 초급',normal:'보통 · 초급＋중급',hard:'어려움 · 기초사전 전체'};
 function updateVocabularyLabel(settings,size){$('aiVocabularyLabel').textContent=`AI 어휘 ${size.toLocaleString()}개 · ${vocabularyLabels[settings.vocabulary]}`;}
 function initPlayers(){players=Array.from({length:Number($('playerCount').value)},(_,i)=>({id:i,name:i===0?'요망':`아군 봇 ${String(i).padStart(2,'0')}`,bot:i!==0,score:0,out:false}));renderPlayers();}
 function renderPlayers(){
 $('countLabel').textContent=String(players.length).padStart(2,'0')+' PLAYERS';$('roster').replaceChildren();
 for(const p of players){const row=safeText('div','player'+(p.out?' out':'')+(running&&!isAI&&players[index]===p?' active':''),'');row.append(safeText('span','avatar',p.bot?'B': 'Y'));const info=safeText('div','player-name',p.name);info.append(safeText('small','',p.out?'이번 라운드 탈락':p.bot?'테스트 참가자':'나 · HUMAN'));row.append(info,safeText('span','player-score',p.score.toLocaleString()));$('roster').append(row);}
 const ranked=[...players].sort((a,b)=>b.score-a.score);$('ranking').replaceChildren();ranked.forEach((p,i)=>{const li=document.createElement('li');const rank=ranked.findIndex(x=>x.score===p.score)+1;li.append(safeText('b','',String(rank).padStart(2,'0')),safeText('span','',p.name),safeText('span','',p.score.toLocaleString()));$('ranking').append(li);});renderMatch();
 }
 function candidates(letter=last.at(-1),set=null){return C.followers(letter,dict).filter(w=>(!set||set.has(w))&&!C.legal(w,letter,used,dict));}
 function addHistory(who,word,points,elapsed,type){history.push({round,pair:pair+1,who,word,points,elapsed:Number(elapsed.toFixed(3)),budget,type,assisted});const row=safeText('div','history-row '+(type==='ai'?'ai':'')+(['timeout','resign'].includes(type)?' penalty':''),'');row.append(safeText('span','who',who),safeText('span','word',word),safeText('small','',`${elapsed.toFixed(2)}s`),safeText('span','points',['timeout','resign'].includes(type)?(points?`−${Math.abs(points).toLocaleString()}`:'0점 유지'):`+${points.toLocaleString()}`));if(!history.length)$('history').replaceChildren();$('history').prepend(row);while($('history').children.length>150)$('history').lastChild.remove();}
 function setControls(){
  const human=running&&!isAI&&!players[index].bot&&!gameCfg.auto;
  $('wordInput').disabled=!human;$('submitWord').disabled=!human;
  const active=matchActive();
  $('abortMatch').disabled=!active;
  $('dictionaryOpen').disabled=active;$('settingsOpen').disabled=active;$('wordListLink').hidden=active;
  $('dictionaryOpen').textContent=active?'사전 · 경기 중 잠금':'사전 보기';
  $('studyNotice').textContent=active?'5라운드가 끝나면 사전과 설정이 다시 열려. 라운드 사이에도 사전은 잠겨 있어.':'사전은 경기 전후에 자유롭게 볼 수 있어. 제시어의 각 음절은 초급 단어 3개, 초급＋중급 단어 10개 이상으로 시작 가능해.';
  $('start').disabled=!!active;$('start').textContent=match?.completed?'새 경기 시작하기 ↗':'5라운드 대결 시작 ↗';
  $('playerCount').disabled=!!active;$('nextRound').disabled=!active||running;
  $('nextRound').textContent=match&&round<5?`${round+1}라운드 시작`:'다음 라운드';
 }
 function matchTotals(){const result=C.teamResult(players,ai);return match?.aborted?{...result,winner:null,status:'aborted'}:result;}
 function renderMatch(){
  const result=matchTotals();
  $('humanTotal').textContent=result.humans.toLocaleString();$('aiTotal').textContent=result.ai.toLocaleString();
  $('matchState').textContent=match?.aborted?'MATCH ABORTED':match?.completed?'FINAL RESULT':match?`ROUND ${round} / 5`:'5 ROUND MATCH';
  $('teamStatus').textContent=match?.aborted?'경기 중단 · 승패 판정 없음':match?.completed?(result.winner==='humans'?'인간 팀 승리!':result.winner==='ai'?'개나리 승리':'무승부'):result.humans===result.ai?'점수는 함께 쌓고, 승부는 마지막에.':result.humans>result.ai?`인간 팀이 ${(result.humans-result.ai).toLocaleString()}점 앞서는 중`:`AI가 ${(result.ai-result.humans).toLocaleString()}점 앞서는 중`;
  $('promptLetters').replaceChildren();
  if(match){[...match.prompt].forEach((c,i)=>{const tile=safeText('span',i===round-1?'current':i<round-1?'done':'',c);tile.append(safeText('small','',`${i+1}R`));$('promptLetters').append(tile);});}
  else for(let i=0;i<5;i++)$('promptLetters').append(safeText('span','','?'));
  $('promptHelp').textContent=match?`${round}라운드 시작 글자: ${match.prompt[round-1]} · 매 라운드 첫 사람은 순서대로 교대`:'각 음절에 익숙한 시작 단어가 충분한 제시어만 골라.';
  $('roundResults').replaceChildren();
  for(const r of match?.rounds||[]){const row=safeText('div','round-result','');row.append(safeText('b','',`${r.round}R · ${r.letter}`),safeText('span','',`${r.loser} ${r.reason==='resign'?'기권':'시간 초과'}`),safeText('strong','',r.penalty?`−${r.penalty}점`:'0점 유지'));$('roundResults').append(row);}
 }
 function choosePlan(){
  plan=null;if(!isAI&&!players[index].bot&&!gameCfg.auto)return;
  plan=C.recallPlan(C.recallOrder(candidates(last.at(-1),knowledge)),gameCfg,started);
  plan.token=turnToken;
 }
 function advancePlan(time){
  if(!plan||plan.token!==turnToken||time<plan.at)return;
  const event=C.advanceRecall(plan,time,gameCfg);if(!event)return;
  if(isAI)aiDecisions.push({round,pair:pair+1,elapsed:Number(((time-started)/1000).toFixed(3)),...event});
  if(event.type==='submit'){const word=event.word;plan=null;submit(word);}
  else if(event.type==='exhausted'||(event.type==='forgotten'&&event.exhausted)){finishRound('resign',(time-started)/1000,event.type==='exhausted'?'no-candidates':'recall-exhausted');}
  else if(isAI&&event.type==='remembered'){$('stageKicker').textContent='AI가 단어를 떠올리고 입력하는 중';$('bossMood').textContent='떠올렸다!';}
  else if(isAI&&event.type==='forgotten'){$('stageKicker').textContent=`AI가 다시 생각하는 중 · ${event.rank}번 회상 실패`;$('bossMood').textContent='잠깐, 그 단어가…';}
 }
 function showChainWord(){
  const letters=Array.from(last),rack=$('lastWord');
  rack.replaceChildren(safeText('mark','chain-first',letters[0]));
  if(letters.length>1)rack.append(letters.slice(1,-1).join(''),safeText('mark','chain-last',letters.at(-1)));
 }
 function beginTurn(){
  turnToken++;budget=C.limit(pair,gameCfg);started=now();deadline=started+budget*1000;assisted=false;
  showChainWord();
  $('wordInput').value='';$('nextLetter').textContent=C.initials(last.at(-1)).join(' / ');$('stageKicker').textContent=isAI?'개나리가 대답을 고르는 중':'이 단어를 이어 줘';$('statusPill').textContent=isAI?'BOSS TURN':'HUMAN TURN';$('turnLabel').textContent=isAI?'개나리의 차례':`${players[index].name}의 차례`;$('pairLabel').textContent='TURN '+String(pair+1).padStart(2,'0');$('roundBadge').textContent=`ROUND ${round} / 5 · 진행 중`;$('timerHelp').textContent=`이번 제한 ${budget.toFixed(1)}초 · 대결마다 ${Math.round((1-gameCfg.decay)*100)}% 감소`;
  choosePlan();setControls();renderPlayers();if(!$('wordInput').disabled)$('wordInput').focus({preventScroll:true});
 }
 function nextHuman(){index=(index+1)%players.length;}
 function finishRound(reason='timeout',elapsed=budget,resignReason=null){
  if(!running)return;
  const resigned=reason==='resign',outcome=resigned?'resign':'timeout',label=resigned?'기권':'시간 초과';
  elapsed=resigned?Math.max(0,Math.min(budget,elapsed)):budget;
  if(isAI)aiDecisions.push({round,pair:pair+1,type:outcome,...(resigned?{reason:resignReason,attempts:plan?.cursor||0}:{}),phase:plan?.phase||'unknown',word:plan?.word||null,rank:(plan?.cursor||0)+(resigned?0:1),elapsed:Number(elapsed.toFixed(3))});
  const loser=isAI?ai:players[index],before=loser.score;
  loser.score=C.deduct(before);const penalty=before-loser.score;
  addHistory(loser.name,label,-penalty,elapsed,outcome);
  match.rounds.push({round,letter:match.prompt[round-1],loser:loser.name,loserId:isAI?'ai':loser.id,reason:outcome,...(resigned?{resignReason}:{}),elapsed:Number(elapsed.toFixed(3)),penalty,nominalPenalty:C.rules.penalty,before,after:loser.score,...C.teamResult(players,ai)});
  running=false;plan=null;turnToken++;stopMusic();window.ArenaWaitingMusic?.setActive(false);window.ArenaWaitingMusic?.setPreview(false);
  $('timer').textContent=Math.max(0,budget-elapsed).toFixed(1);$('timerBar').style.width=(Math.max(0,budget-elapsed)/budget*100)+'%';
  $('roundBadge').textContent=`ROUND ${round} / 5 · 종료`;
  $('turnLabel').textContent=`${loser.name} ${resigned?'기권':'응답 실패'}`;
  $('stageKicker').textContent='라운드 종료 · 점수는 다음 라운드로';
  $('statusPill').textContent='ROUND END';
  feedback(`${loser.name} ${label} · ${penalty?'−'+penalty+'점':'0점 유지 (최저 0점)'} · ${round<5?'다음 라운드는 전원 다시 참여해.':'5라운드 종료!'}`);
  message('심판',`${round}라운드 종료. ${loser.name} ${label}, ${penalty}점 감점.`, 'system');
  if(round===5){
   match.completed=true;stopMusic();const result=C.teamResult(players,ai);match.result=result;
   $('stageKicker').textContent='다섯 라운드 최종 결과';
   $('turnLabel').textContent=result.winner==='humans'?'인간 팀 최종 승리!':result.winner==='ai'?'개나리 최종 승리':'최종 무승부';
   $('statusPill').textContent=result.winner==='humans'?'HUMANS WIN':result.winner==='ai'?'BOSS WINS':'DRAW';
   boss(result.winner==='humans'?(players.length===1?'혼자서 이겼다고 그렇게 좋아해? …다음 판 켜.':'여럿이서 이겨놓고… 다음 판 켜.'):result.winner==='ai'?'다섯 번이나 기회를 줬는데, 결국 내가 이겼네 ♡':'동점? …오늘은 무승부로 해 줄게.',result.winner==='humans'?'허세 붕괴':result.winner==='ai'?'의기양양':'애써 여유');
   message('심판',`최종 결과: 인간 팀 ${result.humans}점 / AI ${result.ai}점. 개인 순위는 사람끼리 비교해.`, 'system');
  }else boss(resigned?'안 떠올라… 이번 라운드는 기권이야. 다음 글자로 와 봐.':isAI?'잠깐, 이번 글자가 좀 이상했어. 다음 라운드 켜.':'한 번 막혔다고 끝은 아니지? 다음 글자로 와 봐 ♡',isAI?'살짝 당황':'여유 만만');
  setControls();renderPlayers();
 }
 function abortMatch(){
  if(!matchActive())return;
  const elapsed=running?Math.max(0,Math.min(budget,(now()-started)/1000)):null;
  match.aborted=true;match.completed=true;match.result=null;stopMusic();window.ArenaWaitingMusic?.setActive(false);window.ArenaWaitingMusic?.setPreview(false);
  match.abort={round,elapsed,phase:running?(isAI?(plan?.phase||'ai'):'human'):'between-rounds',at:new Date().toISOString()};
  running=false;plan=null;turnToken++;
  $('timer').textContent='—';$('timerBar').style.width='0%';
  $('roundBadge').textContent=`ROUND ${round} / 5 · 중단`;
  $('turnLabel').textContent='경기를 즉시 종료했어';$('stageKicker').textContent='경기 중단 · 새 경기를 시작할 수 있어';$('statusPill').textContent='ABORTED';
  $('bossMood').textContent='다음 도전 대기';
  feedback('감점 없이 중단했어. 기록을 저장하거나 새 경기를 시작해 줘.');
  message('심판','진행자가 경기를 중단했어. 추가 감점과 승패 판정 없이 종료해.', 'system');
  setControls();renderPlayers();
 }
 function fail(){if(running)finishRound();}
 function submit(word){if(!running)return;const t=now();if(t>=deadline){fail();return;}word=word.trim().normalize('NFC');const error=C.legal(word,last.at(-1),used,dict);if(error){feedback(error,true);return;}const elapsed=(t-started)/1000,points=C.score(word.length,elapsed,budget),actor=isAI?ai:players[index];actor.score+=points;used.add(word);last=word;addHistory(actor.name,word,points,elapsed,isAI?'ai':'human');feedback(`${actor.name} · ${word.length}글자 · ${elapsed.toFixed(2)}초 · +${points}점`);
  if(!isAI&&!actor.bot&&!gameCfg.auto)WordAudio.playAnswer(word);
  const bossPlayed=isAI;
  if(isAI){pair++;isAI=false;nextHuman();}else{lastHuman=actor;isAI=true;}
  beginTurn();
  if(bossPlayed){
   const humanTurn=turnToken;
   announceGameLine(word,()=>running && turnToken===humanTurn);
  }
 }
 function beginRound(){
  window.ArenaWaitingMusic?.setActive(true);window.ArenaWaitingMusic?.setPreview(false);
  playMusic();previewControl.textContent='재생 중지';
  pair=gameCfg.pair;index=(round-1)%players.length;isAI=false;used=new Set();lastHuman=null;
  last=match.prompt[round-1];players.forEach(p=>p.out=false);running=true;
  feedback(`‘${last}’로 시작해. 길고 빠르게 이어가자!`);
  beginTurn();
 }
 function start(next=false){
  if(running)return;
  if(next){if(!match||match.completed||round>=5)return;round++;beginRound();return;}
  if(match&&!match.completed)return;
  const incoming=pendingDict||dict,choices=C.prompts(incoming);
  if(!choices.length){feedback('시작 단어가 충분한 5글자 제시어가 없어. 각 음절에 인정 단어 20개·초급＋중급 10개·초급 3개 이상이 필요해. 사전을 보완해 줘.',true);return;}
  dict=incoming;pendingDict=null;gameCfg={...cfg};knowledge=C.aiVocabulary(dict,gameCfg.vocabulary);
  const familiar=choices.filter(w=>knowledge.has(w)),pool=familiar.length?familiar:choices;
  const prompt=pool[Math.floor(Math.random()*pool.length)];
  if($('dictionaryView').open)$('dictionaryView').close();if($('settings').open)$('settings').close();
  round=1;ai.score=0;history=[];aiDecisions=[];$('history').replaceChildren();match={prompt,promptChecks:[...prompt].map(letter=>({letter,...C.startingOptions(letter,dict)})),rounds:[],completed:false,result:null};initPlayers();
  updateVocabularyLabel(gameCfg,knowledge.size);boss(`이번 제시어는 ‘${prompt}’. 다섯 라운드, 끝까지 버텨 봐 ♡`,'여유 만만');
  beginRound();
 }
 for(const tabId of ['tetrisTab','fpsTab','labTab'])$(tabId).onclick=e=>{if(matchActive()){e.preventDefault();feedback('종목을 바꾸려면 먼저 즉시종료를 눌러 줘.');}};
 $('start').onclick=()=>start();$('nextRound').onclick=()=>start(true);
 $('playerCount').onchange=()=>{if(match&&!match.completed)return;match=null;round=1;ai.score=0;initPlayers();setControls();};
 $('wordForm').onsubmit=e=>{e.preventDefault();if(!$('wordInput').disabled)submit($('wordInput').value);};
 $('abortMatch').onclick=abortMatch;
 const announceGameLine=BossChat.mount({form:$('chatForm'), input:$('chatInput'), user:text=>message('요망',text), boss:displayBoss, context:()=>'끝말잇기 · '+round+'라운드 · '+(running?'진행 중':'라운드 대기')+' · 인간 '+players.reduce((sum,p)=>sum+p.score,0)+'점, AI '+ai.score+'점', fallback:()=>['말은 잘하네? 그 실력, 단어로도 보여 줘.','요망, 다음 음절 준비됐어?'][chatReplies++%2]});
 const mapping={initial:'cfgInitial',decay:'cfgDecay',minimum:'cfgMinimum',speed:'cfgSpeed',think:'cfgThink',recallChance:'cfgRecall',pair:'cfgPair'};
 $('settingsOpen').onclick=()=>{if(matchActive())return;for(const [key,id]of Object.entries(mapping))$(id).value=(key==='decay'||key==='recallChance')?Math.round(cfg[key]*100):key==='pair'?cfg[key]+1:cfg[key];$('cfgVocabulary').value=cfg.vocabulary;$('cfgAuto').checked=cfg.auto;$('dictionary').value=dict.join('\n');$('settingsStatus').textContent='';$('settings').showModal();};
 $('saveSettings').onclick=()=>{if(matchActive())return;const next={};for(const[key,id]of Object.entries(mapping)){if(!$(id).checkValidity()||!$(id).value){$(id).reportValidity();return;}next[key]=Number($(id).value);}next.decay/=100;next.recallChance/=100;next.vocabulary=$('cfgVocabulary').value;if(!Object.hasOwn(vocabularyLabels,next.vocabulary)){$('settingsStatus').textContent='AI 어휘 난이도를 선택해 줘.';return;}next.pair-=1;next.auto=$('cfgAuto').checked;if(next.minimum>next.initial){$('settingsStatus').textContent='최소 시간은 첫 제한 시간 이하여야 해.';return;}const incoming=[...new Set($('dictionary').value.split(/\r?\n/).filter(line=>!line.trim().startsWith('#')).join(' ').split(/[\s,]+/).map(w=>w.normalize('NFC')).filter(w=>/^[가-힣]{2,100}$/.test(w)))];if(incoming.length<10||!incoming.some(w=>!C.legal(w,w[0],new Set(),incoming))){$('settingsStatus').textContent='이어갈 수 있는 한글 단어를 10개 이상 넣어 줘.';return;}cfg=next;pendingDict=incoming;if(!match||match.completed){dict=pendingDict;pendingDict=null;updateVocabularyLabel(cfg,C.aiVocabulary(dict,cfg.vocabulary).size);}$('settings').close();feedback('설정을 저장했어. 다음 경기부터 적용할게.');};
 $('download').onclick=()=>{const data={format:'yomang-arena-v5',exportedAt:new Date().toISOString(),simulation:true,round,match,teams:matchTotals(),rules:{rounds:5,aiResignation:'no-candidates-or-all-recall-attempts-failed',penalty:C.rules.penalty,lengthExponent:C.rules.lengthExponent,minimumScore:0,aiScoreScaling:1,promptMinAccepted:C.rules.promptMinAccepted,promptMinFamiliar:C.rules.promptMinFamiliar,promptMinBasic:C.rules.promptMinBasic},settings:gameCfg,players,ai,aiVocabulary:{difficulty:gameCfg.vocabulary,count:knowledge.size,source:globalThis.ArenaAILexicon.meta},aiDecisions,history,chat};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='끝말잇기-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 setInterval(()=>{if(!running)return;const t=now(),left=Math.max(0,(deadline-t)/1000);$('timer').textContent=left.toFixed(1);$('timerBar').style.width=(left/budget*100)+'%';$('timerBar').style.background=left<3?'var(--orange)':'var(--green)';if(t>=deadline){fail();return;}advancePlan(t);},40);
 const wordInfo=new Map((globalThis.ArenaDictionary?.entries||[]).map(row=>[row[0],row]));
 let wordListUrl;
 for(const link of document.querySelectorAll('a[download="dictionary-words.txt"]')){
  link.addEventListener('click',()=>{
   wordListUrl??=URL.createObjectURL(new Blob(['# 국립국어원 · CC BY-SA 2.0 KR · DICTIONARY-LICENSE.txt\n',C.words.join('\n'),'\n'],{type:'text/plain;charset=utf-8'}));
   link.href=wordListUrl;
  });
 }
 function renderDictionary(){
  if(matchActive())return;
  const query=$('dictSearch').value.trim().normalize('NFC');
  const available=$('dictAvailable').checked;
  const pool=available?candidates():dict;
  const found=pool.filter(w=>!query||($('dictPrefix').checked?w.startsWith(query):w.includes(query))).sort((a,b)=>(a===query?-1:b===query?1:a.length-b.length));
  $('dictCount').textContent=`전체 ${dict.length.toLocaleString()}개 · 검색 ${found.length.toLocaleString()}개${found.length>80?' · 앞 80개 표시':''}`;
  $('dictResults').replaceChildren();
  for(const w of found.slice(0,80)){
   const info=wordInfo.get(w),card=safeText('article','dict-result','');const heading=safeText('div','dict-word','');heading.append(safeText('strong','',w));
   const error=C.legal(w,w[0],new Set(),dict);heading.append(safeText('span',error?'blocked':'',error?'한방 금지':'사용 가능'));if(used.has(w))heading.append(safeText('span','blocked','이번 라운드 사용됨'));card.append(heading);
   if(info){card.append(safeText('p','',info[2]),safeText('small','',`명사 · ${info[1]} · 표제어 ${info[3]}${info[4]&&info[4]!==w?' · 원래 표기 '+info[4]:''}`));}else card.append(safeText('p','','직접 추가한 단어 · 뜻풀이 없음'));
   $('dictResults').append(card);
  }
  if(!found.length)$('dictResults').append(safeText('p','muted','찾는 단어가 없어. 기본 사전은 명사만 포함하고, 한 글자·구·다른 품사는 제외했어.'));
 }
 $('dictionaryOpen').onclick=()=>{if(matchActive())return;$('dictSearch').value='';$('dictAvailable').checked=false;renderDictionary();$('dictionaryView').showModal();$('dictSearch').focus();};
 $('dictSearch').oninput=renderDictionary;$('dictPrefix').onchange=renderDictionary;$('dictAvailable').onchange=()=>{if(running&&!isAI)assisted=true;renderDictionary();};
 $('dictCurrent').onclick=()=>{if(matchActive())return;$('dictSearch').value='';$('dictAvailable').checked=true;renderDictionary();};
 updateVocabularyLabel(cfg,C.aiVocabulary(dict,cfg.vocabulary).size);initPlayers();setControls();message('개나리','요망과 친구들? 좋아. 얼마나 버티는지 볼까 ♡','boss');
})();
