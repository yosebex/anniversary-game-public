(()=>{
 'use strict';
 const $=id=>document.getElementById(id),T=BlockArena,colors=['','#5ed9ee','#6b8fff','#ffb36a','#f2d466','#a1df74','#c995ff','#fc8093','#687b69'];
 let cfg={count:1,aiPps:T.defaultAiPps(1),aiSpeedMode:'participants',botPps:.65,gravity:700,autoHuman:false},battle=null,preview=new T.Battle(cfg),lastFrame=performance.now(),lastRender=0,eventCursor=0,finishedShown=false,held=new Set(),horizontal=0,repeatAt=0,chatTurn=0;
 const text=(tag,cls,value)=>{const el=document.createElement(tag);el.className=cls||'';el.textContent=value;return el;};
 const active=()=>battle?.status==='running';
 function act(action){if(battle?.action(action))TetrisControls.play(action);}
 TetrisControls.bindBoard($('tHumanBoard'),action=>{act(action);if(active())render();});
 if(matchMedia('(pointer:coarse)').matches)document.querySelector('.t-key-help').textContent='내 보드를 탭하면 회전합니다. 좌우로 밀면 이동하고 위로 밀면 보관합니다. 아래로 천천히 밀면 한 칸씩 내리고 빠르게 쓸면 즉시 낙하합니다.';
 const actorName=id=>id==='ai'?'개나리':id===0?'요망':`아군 봇 ${String(id).padStart(2,'0')}`;
 const time=ms=>`${String(Math.floor(ms/60000)).padStart(2,'0')}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`;
 function chat(who,message,type=''){const el=text('div','message '+type,'');el.append(text('strong','',who),text('span','',message));$('tChatLog').append(el);while($('tChatLog').children.length>70)$('tChatLog').firstChild.remove();$('tChatLog').scrollTop=$('tChatLog').scrollHeight;}
 function boss(text,mood){displayBoss(text,mood);announceGameLine(text);}
 function displayBoss(message,mood){$('tQuote').textContent=message;$('tMood').textContent=mood||'여유 만만';}
 function cell(ctx,x,y,s,value,ghost=false){
  if(y<0||y>=T.H)return;
  ctx.fillStyle=ghost?'#c4f37827':colors[value];ctx.fillRect(x*s+1,y*s+1,s-2,s-2);
  if(ghost){
   ctx.strokeStyle='#c4f37866';ctx.strokeRect(x*s+1.5,y*s+1.5,s-3,s-3);
  }else{
   ctx.fillStyle='#ffffff20';ctx.fillRect(x*s+2,y*s+2,s-4,Math.max(1,s*.12));
   ctx.fillStyle='#00000022';ctx.fillRect(x*s+2,(y+1)*s-4,s-4,2);
  }
 }
 function drawBoard(canvas,board){
  const ctx=canvas.getContext('2d'),s=canvas.width/T.W,height=T.H*s;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();ctx.scale(1,canvas.height/height);
  ctx.fillStyle='#0a1724';ctx.fillRect(0,0,canvas.width,height);
  ctx.fillStyle='#152735';ctx.fillRect(0,0,canvas.width,T.HIDDEN*s);
  ctx.strokeStyle='#9fd8ff12';ctx.lineWidth=1;
  for(let x=0;x<=T.W;x++){ctx.beginPath();ctx.moveTo(x*s,0);ctx.lineTo(x*s,height);ctx.stroke();}
  for(let y=0;y<=T.H;y++){ctx.beginPath();ctx.moveTo(0,y*s);ctx.lineTo(canvas.width,y*s);ctx.stroke();}
  ctx.fillStyle='#3b5364';ctx.fillRect(0,T.HIDDEN*s,canvas.width,1);
  board.grid.forEach((row,y)=>row.forEach((v,x)=>{if(v)cell(ctx,x,y,s,v);}));
  if(!board.dead&&board.current){
   const p=board.current,gy=board.ghostY();
   for(const [row,ghost] of [[gy,true],[p.y,false]]){
    p.m.forEach((line,y)=>line.forEach((v,x)=>{if(v)cell(ctx,p.x+x,row+y,s,v,ghost);}));
   }
  }
  ctx.restore();
  if(board.dead){
   ctx.fillStyle='#0a110bd9';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.fillStyle='#ffad89';ctx.textAlign='center';ctx.font='700 '+Math.max(10,s*.75)+'px sans-serif';
   ctx.fillText('탈락',canvas.width/2,canvas.height/2);
  }
 }
 function drawPieces(canvas,kinds){const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);const size=14;for(let i=0;i<kinds.length;i++){const m=T.shapes[kinds[i]];if(!m)continue;const occupied=[];m.forEach((r,y)=>r.forEach((v,x)=>{if(v)occupied.push({x,y,v});}));const minX=Math.min(...occupied.map(c=>c.x)),maxX=Math.max(...occupied.map(c=>c.x)),minY=Math.min(...occupied.map(c=>c.y));const ox=(canvas.width-(maxX-minX+1)*size)/2;for(const c of occupied){ctx.fillStyle=colors[c.v];ctx.fillRect(ox+(c.x-minX)*size,i*54+10+(c.y-minY)*size,size-2,size-2);}}}
 function buildAllies(b){$('tAllyBoards').replaceChildren();for(const actor of b.humans.slice(1)){const card=text('div','t-ally','');card.id='tAlly'+actor.id;const name=text('div','t-ally-name','');name.append(text('b','',actor.name),text('span','', '생존'));const canvas=document.createElement('canvas');canvas.width=100;canvas.height=200;canvas.id='tAllyCanvas'+actor.id;canvas.setAttribute('aria-label',actor.name+' 보드');card.append(name,canvas,text('p','','실착 0줄'));$('tAllyBoards').append(card);}$('tBotCount').textContent=`아군 봇 ${b.humans.length-1}명`;$('tSoloNote').hidden=b.humans.length>1;}
 function upcoming(b){for(let n=0;n<b.humans.length;n++){const p=b.humans[(b.cursor+n)%b.humans.length];if(!p.board.dead)return p.name;}return '없음';}
 function controls(){const running=active();$('tStart').disabled=running;$('tStart').textContent=battle?'새 협동전 시작 ↗':'협동전 시작 ↗';$('tAbort').disabled=!running;$('tSettingsOpen').disabled=running;$('tBotsOpen').disabled=running;for(const el of document.querySelectorAll('[data-t-action]'))el.disabled=!running||battle.humans[0].board.dead||cfg.autoHuman;}
 let reactToBoard;
 function showEvents(){
  if(!battle)return;
  const players=battle.humans.map(p=>({id:p.id,team:'humans',dead:p.board.dead}));
  players.push({id:battle.boss.id,team:'ai',dead:battle.boss.board.dead});
  TetrisControls.observeEliminations(battle,1,'humans',players);
  const events=battle.events.slice(eventCursor);for(const event of events){let message='';
   if(event.type==='lock'&&event.tSpin&&event.lines>0){
    const move=['','싱글','더블','트리플'][event.lines];
    message=actorName(event.actor)+' · T스핀 '+move+' · 공격 '+event.attack+'줄 생성';
   }
   if(event.type==='attack')message=`${actorName(event.source)} → ${actorName(event.target)} · ${event.lines}줄 발송`;if(event.type==='garbage')message=`${actorName(event.target)} 보드에 ${event.lines}줄 실착`;if(event.type==='topout')message=actorName(event.actor)+' 탈락';if(event.type==='abort')message='진행자가 경기를 중단했어.';if(event.type==='finish')message=event.winner==='humans'?'인간 팀 승리!':event.winner==='ai'?'개나리 승리':'동시 탈락 · 무승부';if(message){const row=text('div','t-event','');row.append(text('time','',time(event.at)),text('span','',message));$('tEvents').prepend(row);while($('tEvents').children.length>50)$('tEvents').lastChild.remove();}}eventCursor=battle.events.length;
  if(!active())return;
  const match=battle, now=match.elapsed;
  const cue=reactToBoard(events,match.boss.heightRecord.current,now);
  if(!cue)return;
  const moods={attack:'의기양양',danger:'살짝 당황',hit:'움찔'};
  displayBoss(cue.text,moods[cue.kind]);
  announceGameLine(cue.text,()=>battle===match && active() && match.elapsed-now<5000 && (cue.kind!=='danger' || match.boss.heightRecord.current>=T.HEIGHT_DANGER),true);
 }
 function render(){const b=battle||preview,h=b.humans[0].board,a=b.boss.board;if(battle)TetrisControls.observeBoard(battle,h.stats,T.boardHeight(h),h.dead);drawBoard($('tHumanBoard'),h);drawBoard($('tBossBoard'),a);drawPieces($('tHumanHold'),h.hold?[h.hold]:[]);drawPieces($('tHumanNext'),h.queue.slice(0,5));drawPieces($('tBossHold'),a.hold?[a.hold]:[]);drawPieces($('tBossNext'),a.queue.slice(0,5));$('tHumanPending').textContent=b.pendingLines(b.humans[0]);$('tBossPending').textContent=b.pendingLines(b.boss);$('tHumanLines').textContent=h.stats.lines;$('tHumanSent').textContent=h.stats.sent;$('tHumanDefended').textContent=h.stats.defended;$('tBossSent').textContent=a.stats.sent;$('tHumanState').textContent=h.dead?'탈락 · 아군 관전':cfg.autoHuman?'자동 진행':'YOUR BOARD';$('tBossState').textContent=a.dead?'격파 성공':'AI PLAYING';$('tTeamAttack').textContent=b.humans.reduce((n,p)=>n+p.board.stats.landed,0);$('tTime').textContent=time(battle?.elapsed||0);$('tAlive').textContent=`${b.humans.filter(p=>!p.board.dead).length} / ${b.humans.length}명 생존`;$('tNextTarget').textContent=upcoming(b);$('tDifficulty').textContent=`AI ${b.settings.aiPps}개/초 · 시작 ${b.humans.length}명 기준 고정 · ${b.settings.aiSpeedMode==='participants'?'자동':'직접 설정'}`;
  for(const p of b.humans.slice(1)){const card=$('tAlly'+p.id);if(!card)continue;card.className='t-ally'+(p.board.dead?' dead':'');card.querySelector('span').textContent=p.board.dead?'탈락':'생존';card.querySelector('p').textContent=`실착 ${p.board.stats.landed} · 대기 ${b.pendingLines(p)}줄`;drawBoard($('tAllyCanvas'+p.id),p.board);}
  $('tRanking').replaceChildren();const ranked=[...b.humans].sort((p,q)=>q.board.stats.landed-p.board.stats.landed);for(const p of ranked){const row=document.createElement('tr');const rank=ranked.findIndex(q=>q.board.stats.landed===p.board.stats.landed)+1;for(const value of [rank,p.name,p.board.stats.landed,p.board.stats.sent,p.board.stats.defended,p.board.dead?'관전 중':'생존'])row.append(text('td','',String(value)));$('tRanking').append(row);}controls();showEvents();
  if(battle&&battle.status!=='running'&&!finishedShown){finishedShown=true;held.clear();horizontal=0;$('tMatchState').textContent=battle.status==='aborted'?'경기 중단':battle.winner==='humans'?'인간 팀 승리':battle.winner==='ai'?'AI 팀 승리':'무승부';$('tStatus').textContent=battle.status==='aborted'?'승패 판정 없이 중단했어. 기록을 저장하거나 새 경기를 시작해.':battle.winner==='humans'?'AI 격파! 먼저 탈락한 사람의 공헌도 함께 남았어.':battle.winner==='ai'?'전원 탈락. 설정을 조절해서 다시 도전해 보자.':'서로 끝까지 버텼네. 결과는 무승부.';if(battle.status==='finished')boss(TetrisCommentary.forResult(battle.winner,'ai'),battle.winner==='humans'?'허세 붕괴':'의기양양');}
 }
 function start(){if(active())return;held.clear();horizontal=0;eventCursor=0;finishedShown=false;const seed=crypto.getRandomValues(new Uint32Array(1))[0];battle=new T.Battle({...cfg,seed});reactToBoard=TetrisCommentary.create(T.HEIGHT_DANGER,battle.humans[0].id);$('tEvents').replaceChildren();buildAllies(battle);$('tMatchState').textContent='진행 중';$('tStatus').textContent='사람 팀의 공격은 AI로, AI 공격은 생존자에게 차례대로!';boss('다 같이 와도 괜찮아. 쌓이는 건 너희 보드일 테니까 ♡');lastFrame=performance.now();render();$('tHumanBoard').focus({preventScroll:true});$('tHumanBoard').scrollIntoView({block:'center'});}
 $('tStart').onclick=start;$('tAbort').onclick=()=>{if(!active())return;battle.abort();held.clear();render();};
 function openSettings(){if(active())return;$('tCount').value=String(cfg.count);$('tAiPps').value=String(cfg.aiPps);$('tAutoSpeed').checked=cfg.aiSpeedMode==='participants';syncSpeedControls();$('tBotPps').value=String(cfg.botPps);$('tGravity').value=String(cfg.gravity);$('tAutoHuman').checked=cfg.autoHuman;$('tSettingsStatus').textContent='';$('tSettings').showModal();}
 $('tSettingsOpen').onclick=openSettings;
 $('tBotsOpen').onclick=()=>{if(active())return;openSettings();$('tCount').focus();};
 function syncSpeedControls(){const automatic=$('tAutoSpeed').checked;$('tAiPps').disabled=automatic;if(automatic)$('tAiPps').value=T.defaultAiPps(Number($('tCount').value)).toFixed(1);}
 $('tCount').onchange=syncSpeedControls;$('tAutoSpeed').onchange=syncSpeedControls;
 $('tSaveSettings').onclick=()=>{if(active())return;for(const id of ['tAiPps','tBotPps','tGravity'])if(!$(id).value||!$(id).checkValidity()){$(id).reportValidity();return;}const count=Number($('tCount').value);if(![1,4,10].includes(count))return;const aiSpeedMode=$('tAutoSpeed').checked?'participants':'manual';cfg={count,aiSpeedMode,aiPps:aiSpeedMode==='participants'?T.defaultAiPps(count):Number($('tAiPps').value),botPps:Number($('tBotPps').value),gravity:Number($('tGravity').value),autoHuman:$('tAutoHuman').checked};preview=new T.Battle(cfg);battle=null;finishedShown=false;eventCursor=0;$('tEvents').replaceChildren();buildAllies(preview);$('tMatchState').textContent='대기';$('tStatus').textContent='설정을 저장했어. 협동전 시작을 눌러 줘.';$('tSettings').close();render();};
 $('tExport').onclick=()=>{if(!battle){$('tStatus').textContent='한 경기를 시작하면 기록을 저장할 수 있어.';return;}const data={exportedAt:new Date().toISOString(),...battle.export()},url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='블록 배틀-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 for(const tabId of ['tWordLink','fpsTab','labTab'])$(tabId).onclick=e=>{if(active()){e.preventDefault();$('tStatus').textContent='종목을 바꾸려면 먼저 즉시종료를 눌러 줘.';}};
 const announceGameLine=BossChat.mount({form:$('tChatForm'), input:$('tChatInput'), user:text=>chat('요망',text), boss:reply=>{displayBoss(reply);chat('개나리',reply,'boss');}, context:()=>'블록 배틀 · '+$('tMatchState').textContent+' · 생존 '+$('tAlive').textContent+' · 팀 공격 '+$('tTeamAttack').textContent, fallback:()=>['채팅은 잘 치네. 블록도 그렇게 놓아 봐.','그 빈칸, 작전이겠지?'][chatTurn++%2]});
 const keyAction={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'cw',KeyX:'cw',KeyZ:'ccw',Space:'drop',KeyC:'hold',ShiftLeft:'hold',ShiftRight:'hold'};
 window.addEventListener('keydown',e=>{if(!active()||e.target.closest('input,textarea,select,button,a'))return;if(!keyAction[e.code]&&e.code!=='ArrowDown')return;e.preventDefault();if(e.repeat)return;held.add(e.code);if(e.code==='ArrowLeft'||e.code==='ArrowRight'){horizontal=e.code==='ArrowLeft'?-1:1;repeatAt=performance.now()+150;}if(keyAction[e.code])act(keyAction[e.code]);render();});
 window.addEventListener('keyup',e=>{held.delete(e.code);if(e.code==='ArrowLeft'||e.code==='ArrowRight')horizontal=held.has('ArrowLeft')?-1:held.has('ArrowRight')?1:0;});window.addEventListener('blur',()=>{held.clear();horizontal=0;});
 for(const button of document.querySelectorAll('[data-t-action]')){button.addEventListener('pointerdown',e=>{e.preventDefault();if(!active())return;const action=button.dataset.tAction;if(action==='soft')held.add('ArrowDown');else{act(action);if(action==='left'||action==='right'){horizontal=action==='left'?-1:1;held.add(action==='left'?'ArrowLeft':'ArrowRight');repeatAt=performance.now()+150;}}render();});const release=()=>{held.delete('ArrowDown');held.delete('ArrowLeft');held.delete('ArrowRight');horizontal=0;};button.addEventListener('pointerup',release);button.addEventListener('pointerleave',release);button.addEventListener('pointercancel',release);button.addEventListener('click',e=>{if(e.detail===0&&active()&&button.dataset.tAction!=='soft'){act(button.dataset.tAction);render();}});}
 function frame(now){const dt=Math.min(100,Math.max(0,now-lastFrame));lastFrame=now;if(active()){if(horizontal&&now>=repeatAt){act(horizontal<0?'left':'right');repeatAt=now+45;}battle.tick(dt,held.has('ArrowDown'));if(battle.humans[0].board.dead&&battle.humans.some(p=>!p.board.dead))$('tStatus').textContent='요망은 탈락했어. 남은 아군이 보스를 잡는지 지켜보자!';}if(now-lastRender>50){render();lastRender=now;}requestAnimationFrame(frame);}
 buildAllies(preview);render();requestAnimationFrame(frame);
})();
