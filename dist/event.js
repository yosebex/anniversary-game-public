import {KartCup,itemNames} from './kart-cup.js';
import {TwentyDuel,mountTwentyDuel} from './twenty-duel.js?v=2';
const $=id=>document.getElementById(id);
const mode=document.body.dataset.console;
const soloDuel=new URLSearchParams(location.search).get('duel')==='1';
const titles={code:'스무고개',territory:'영역 탈환전',racing:'보스 추격전'};
const rules={
 code:['나리와 한 번씩 제시어를 내고 맞힙니다. 제시어는 자유롭게 입력해 주세요.','질문과 추측을 합쳐 각자 20회까지 진행합니다. 마지막 기회에는 정답을 제출해 주세요.','더 적은 횟수로 정답을 맞히면 승리합니다. 두 사람 모두 맞히지 못했거나 같은 횟수로 맞히면 무승부입니다.'],
 territory:['60초가 끝날 때 더 많은 땅을 가진 팀이 승리합니다. 하늘색은 우리 팀, 산호색은 상대 팀입니다. 흰 테두리가 있는 말이 내 말입니다.','우리 땅을 벗어나 선을 그린 뒤 우리 땅으로 돌아오면 선과 그 안의 땅을 차지합니다. 상대 땅을 한 칸 빼앗을 때마다 두 팀의 격차가 두 칸씩 바뀝니다.','아직 닫히지 않은 상대의 선을 밟으면 끊을 수 있습니다. 선이 끊긴 말은 자기 땅에서 다시 출발합니다. 팀 땅을 모두 잃으면 팀장이 처음 출발한 한 칸에서 다시 시작합니다.'],
 racing:['서로 다른 코스를 각 3바퀴씩 달려. 파란 카트는 우리 팀, 붉은 카트는 상대 팀이야.','노란 상자를 통과하면 부스터·물방울·보호막 중 하나를 획득해. Space로 사용해. 물방울은 65m 안의 앞선 상대를 잠깐 느리게 해.','누군가 완주한 뒤 12초 또는 출발 준비 포함 140초가 지나면 라운드가 끝나. 미완주자는 도달 거리로 순위를 정해. 1위는 전체 인원만큼 점수, 이후 한 등수마다 1점씩 줄어. 세 라운드의 팀 합계로 승부해.']
};
const help={territory:'방향키 · WASD 이동  /  내 땅으로 돌아오면 점령',racing:'↑ 가속  ·  ↓ 브레이크  ·  ← → 조향  ·  Space 아이템',code:''};
const Model={code:TwentyDuel,territory:TerritoryDuel,racing:KartCup}[mode];
const cfg=()=>({count:soloDuel?1:Number($('eventCount').value),autoHuman:!soloDuel&&$('eventAuto').checked,difficulty:$('eventDifficulty').value});
const keys=new Map();let game=new Model({...cfg(),ready:true}),epoch=0,view=null,unavailable=false,lastHud=-1000,previousState='',paintedMove=-1;
const area=$('areaCanvas'),kart=$('kartCanvas'),context=mode==='territory'?area.getContext('2d'):null;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const retakeDuration=1050;
let paintedGame,areaEventCursor=0,retakes=[];
document.title=titles[mode]+' · 인류의 배신자: 김요망';
$('eventHint').textContent=help[mode];
$('eventRules').replaceChildren(...rules[mode].map(s=>{const p=document.createElement('p');p.textContent=s;return p;}));
$('quiz').hidden=mode!=='code';area.hidden=mode!=='territory';kart.hidden=mode!=='racing';
if(mode==='territory'){
  $('eventDifficulty').closest('label').hidden=true;
  $('eventClock').setAttribute('role','timer');
  $('eventClock').setAttribute('aria-label','남은 시간');
  new ResizeObserver(()=>{paintedMove=-1;}).observe(area);
}
if(soloDuel){
  $('eventCount').closest('label').hidden=true;
  $('eventAuto').closest('label').hidden=true;
  $('teamCaption').textContent='요망';
  $('aiCaption').textContent='나리';
}
if(mode==='code'){
  $('eventSettings').hidden=true;
  $('teamCaption').textContent='요망';
  $('aiCaption').textContent='나리';
}
const chat=(who,msg)=>{const el=document.createElement('div');el.className='message'+(who==='개나리'?' boss':'');const name=document.createElement('strong'),body=document.createElement('span');name.textContent=who;body.textContent=msg;el.append(name,body);const log=$('eventChatLog');log.append(el);if(log.children.length>70)log.firstChild.remove();log.scrollTop=log.scrollHeight;};
const announce=BossChat.mount({form:$('eventChatForm'),input:$('eventChatInput'),user:msg=>chat('요망',msg),boss:msg=>chat('개나리',msg),context:()=>titles[mode]+' · '+$('eventPhase').textContent,fallback:()=>'다음 수는 생각해 뒀어?'});
const quiz=mode==='code'?mountTwentyDuel(()=>game,redraw):null;
function redraw(){lastHud=-1000;hud();}
function start(){
  if(game.status==='running'||unavailable)return;
  quiz?.clear();keys.clear();game=new Model({...cfg(),seed:crypto.getRandomValues(new Uint32Array(1))[0]});epoch=performance.now();
  redraw();if(mode==='code')$('pickWord').focus();else $('eventStage').focus();
}
$('eventStart').onclick=start;
$('eventAbort').onclick=()=>{if(quiz){void quiz.stop();return;}game.abort();keys.clear();redraw();};
for(const id of ['eventCount','eventDifficulty','eventAuto'])$(id).onchange=()=>{if(game.status!=='running'){game=new Model({...cfg(),ready:true});redraw();}};
$('eventExport').onclick=()=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(game.export(),null,2)],{type:'application/json'}));a.href=url;a.download=titles[mode]+'-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const dir={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};
const codes={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',Space:'item'};
function input(){
 const values=[...keys.values()];
 if(mode==='territory')game.setDirection(...(dir[values.at(-1)]||[0,0]));
 if(mode==='racing')game.controls={gas:values.includes('up'),brake:values.includes('down'),steer:Number(values.includes('right'))-Number(values.includes('left'))};
}
function press(key,action){
 if(mode==='code'||game.status!=='running'||game.settings.autoHuman)return;
 if(action==='item'&&mode==='racing'){if(!game.use()&&game.own.item==='bubble'){$('eventHint').textContent='물방울을 맞힐 상대가 앞에 없어.';}return;}
 keys.set(key,action);input();
}
for(const [action,label] of (mode==='territory'?[['left','←'],['up','↑'],['down','↓'],['right','→']]:mode==='racing'?[['left','←'],['right','→'],['up','가속'],['down','브레이크'],['item','아이템']]:[])){
 const btn=document.createElement('button');btn.textContent=label;btn.dataset.action=action;btn.type='button';btn.setAttribute('aria-label',({left:'왼쪽',right:'오른쪽',up:mode==='racing'?'가속':'위',down:mode==='racing'?'브레이크':'아래',item:'아이템 사용'})[action]);
 btn.onpointerdown=e=>{e.preventDefault();btn.setPointerCapture(e.pointerId);press('p'+e.pointerId,action);};
 btn.onlostpointercapture=e=>{keys.delete('p'+e.pointerId);input();};btn.onclick=e=>{if(e.detail===0){press('assist',action);setTimeout(()=>{keys.delete('assist');input();},170);}};$('eventControls').append(btn);
}
window.addEventListener('keydown',e=>{if(!codes[e.code]||game.status!=='running'||mode==='code'||document.querySelector('dialog[open]')||e.target.closest('input,button,select,textarea,a'))return;e.preventDefault();if(!e.repeat)press(e.code,codes[e.code]);});
window.addEventListener('keyup',e=>{keys.delete(e.code);input();});
window.addEventListener('blur',()=>{keys.clear();input();});
function collectRetakes(g,elapsed){
 if(paintedGame!==g){paintedGame=g;areaEventCursor=0;retakes=[];}
 while(areaEventCursor<g.events.length){
   const event=g.events[areaEventCursor++];
   if(event.type!=='close'||!event.stolenCells?.length||elapsed-event.at>=retakeDuration)continue;
   let x=0,y=0;
   for(const cell of event.stolenCells){const pos=g.xy(cell);x+=pos[0]+.5;y+=pos[1]+.5;}
   const count=event.stolenCells.length;
   retakes.push({event,x:x/count,y:y/count});
 }
 retakes=retakes.filter(({event})=>g.status!=='aborted'&&elapsed-event.at<retakeDuration);
}
function drawRetakeLabels(ctx,s,ox,oy,w,h,elapsed){
 const placed=[];
 const size=Math.max(13,Math.min(24,s*.72)),lineHeight=size+6;
 ctx.save();ctx.font='bold '+size+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.lineWidth=4;
 // Place fresh labels first, so simultaneous captures never cover each other's counts.
 for(let i=retakes.length-1;i>=0;i--){
   const {event,x,y}=retakes[i],age=elapsed-event.at;
   const label=event.stolenCells.length+'칸 탈환',halfWidth=ctx.measureText(label).width/2+3;
   const cx=Math.max(halfWidth,Math.min(w-halfWidth,ox+x*s));
   const rise=reducedMotion.matches?0:Math.min(1,age/500)*Math.min(8,s*.24);
   const anchor=oy+y*s-rise;
   for(const offset of [-1,1,-2,2,0]){
     const cy=Math.max(lineHeight/2,Math.min(h-lineHeight/2,anchor+offset*lineHeight));
     if(placed.some(p=>Math.abs(cx-p.cx)<halfWidth+p.halfWidth&&Math.abs(cy-p.cy)<lineHeight))continue;
     ctx.globalAlpha=reducedMotion.matches?1:Math.min(1,(retakeDuration-age)/220);
     ctx.strokeStyle='#102034';ctx.strokeText(label,cx,cy);
     ctx.fillStyle=event.team===1?'#bfeaff':'#ffd5c6';ctx.fillText(label,cx,cy);
     placed.push({cx,cy,halfWidth});break;
   }
 }
 ctx.restore();
}
function drawArea(now){
 const g=game,ctx=context,w=area.clientWidth,h=area.clientHeight;
 if(!w||!h)return;
 const ratio=window.devicePixelRatio||1,pixelW=Math.round(w*ratio),pixelH=Math.round(h*ratio);
 if(area.width!==pixelW||area.height!==pixelH){area.width=pixelW;area.height=pixelH;}
 ctx.setTransform(pixelW/w,0,0,pixelH/h,0,0);
 const s=Math.min((w-10)/g.w,(h-10)/g.h),ox=(w-g.w*s)/2,oy=(h-g.h*s)/2;
 const elapsed=g.status==='finished'?Math.max(g.time,now-epoch):g.time;
 collectRetakes(g,elapsed);
 ctx.fillStyle='#0b192a';ctx.fillRect(0,0,w,h);
 for(let i=0;i<g.land.length;i++){const [x,y]=g.xy(i);ctx.fillStyle=g.land[i]===1?'#29648b':g.land[i]===-1?'#8a4b50':'#172d42';ctx.fillRect(ox+x*s+.5,oy+y*s+.5,s-1,s-1);}
 for(const {event} of retakes){
   const age=elapsed-event.at;
   if(age>=340)continue;
   const progress=age/340;
   for(const cell of event.stolenCells){
     if(g.land[cell]!==event.team)continue;
     const [x,y]=g.xy(cell),left=ox+x*s+.5,top=oy+y*s+.5;
     if(reducedMotion.matches){
       ctx.strokeStyle=event.team===1?'#81d7ff':'#ffae91';ctx.lineWidth=1;
       ctx.strokeRect(left+1,top+1,s-3,s-3);
     }else{
       const edge=(s-1)*progress;
       ctx.fillStyle=event.team===1?'#8a4b50':'#29648b';ctx.fillRect(left+edge,top,s-1-edge,s-1);
       ctx.fillStyle=event.team===1?'#81d7ff':'#ffae91';ctx.fillRect(left+edge,top,Math.min(1.5,s-1-edge),s-1);
     }
   }
 }
 for(const a of g.agents){
   ctx.fillStyle=a.team===1?'#81d7ff':'#ffae91';
   for(const i of a.trail){const [x,y]=g.xy(i);ctx.fillRect(ox+(x+.2)*s,oy+(y+.2)*s,s*.6,s*.6);}
   const [x,y]=g.xy(a.pos),cx=ox+(x+.5)*s,cy=oy+(y+.5)*s;ctx.beginPath();ctx.arc(cx,cy,s*.44,0,Math.PI*2);ctx.fill();ctx.strokeStyle=a.team===1&&a.slot===0?'#fff':'#0b192a';ctx.lineWidth=a.team===1&&a.slot===0?3:1.5;ctx.stroke();
   if(!a.slot){ctx.fillStyle='#0b1d2d';ctx.font='bold '+Math.max(9,s*.5)+'px sans-serif';ctx.textAlign='center';ctx.fillText(a.team===1?'나':soloDuel?'리':'B',cx,cy+s*.18);}
 }
 if(retakes.length)drawRetakeLabels(ctx,s,ox,oy,w,h,elapsed);
}
const display=(id,value)=>{const v=String(value),e=$(id);if(e.textContent!==v)e.textContent=v;};
const time=ms=>Math.floor(Math.max(0,ms)/60000)+':'+String(Math.floor(Math.max(0,ms)/1000)%60).padStart(2,'0');
function hud(){
 const g=game,run=g.status==='running';$('eventStart').disabled=run||unavailable;$('eventAbort').disabled=!run;$('eventExport').disabled=g.status==='ready';
 for(const el of $('eventSettings').querySelectorAll('select,input'))el.disabled=run;
 for(const b of $('eventControls').children)b.disabled=!run||g.settings.autoHuman;
 let ph='',clock='',blue,red,banner='';
 if(mode==='territory'){
   const n=g.land.length,remaining=g.duration-g.time,difference=g.totals[0]-g.totals[1];
   blue=(100*g.totals[0]/n).toFixed(1)+'%';red=(100*g.totals[1]/n).toFixed(1)+'%';ph=g.players.length+' 대 '+g.players.length;
   clock=time(Math.ceil(remaining/1000)*1000);
   const gap=$('territoryGap');
   gap.hidden=g.status==='ready';
   gap.dataset.leader=difference>0?'own':difference<0?'rival':'tie';
   display('territoryGap',difference?Math.abs(difference)+'칸 '+(difference>0?'우세':'열세'):'동점');
   gap.parentElement.classList.toggle('last-seconds',run&&remaining<=10000);
 }else if(mode==='racing'){
   const own=g.own,rank=g.standings().indexOf(own)+1;blue=g.points[0];red=g.points[1];ph=(g.round+1)+'/3 · '+g.course.track.name;
   clock=Math.min(3,Math.max(1,Math.floor(own.distance/g.course.length)+1))+'/3바퀴 · '+rank+'/'+g.cars.length+'위';
   const remaining=2200-(g.time-g.stageStart);if(run&&remaining>0){
     const last=g.results.at(-1),place=last?.rows.find(r=>r.id===0)?.rank;
     banner=(place?'지난 라운드 '+place+'위 · ':'')+Math.ceil(remaining/1000);
   }
   else if(run&&own.finished!==null)banner='완주 · 다른 카트 대기';else if(run&&g.noticeUntil>g.time)banner=g.notice;
   const use=$('eventControls').querySelector('[data-action=item]');if(use){use.textContent=own.item?itemNames[own.item]:'아이템 없음';use.disabled=!run||!own.item||g.settings.autoHuman;}
 }else{blue=g.teamPoints;red=g.aiPoints;ph=['choose','boss','revealBoss'].includes(g.phase)?'출제':'추론';clock='';quiz.update(g);}
 if(g.status==='ready')ph='대기';if(g.status==='aborted')ph='경기 중단';
 if(g.status==='finished')ph=g.winner==='humans'?(quiz||soloDuel?'요망 승리':'인간 팀 승리'):g.winner==='ai'?(quiz||soloDuel?'나리 승리':'AI 팀 승리'):'무승부';
 if(unavailable)banner='3D 화면을 열 수 없어. 브라우저 그래픽 가속을 확인해 줘.';
 display('teamMetric',blue);display('aiMetric',red);display('eventPhase',ph);display('eventClock',clock);
 $('gameBanner').hidden=!banner;display('gameBanner',banner);
 const state=g.seed+':'+g.status;
 if(state!==previousState){previousState=state;const result=$('eventResults');result.replaceChildren();
  if(g.status==='finished'||g.status==='aborted'){
   for(const p of [...g.players].sort((a,b)=>b.contribution-a.contribution)){const li=document.createElement('li');li.textContent=p.name+' · '+p.contribution+'점';result.append(li);}
   if(g.status==='finished'){const msg=g.winner==='humans'?'이번엔 제법이었네… 다음에도 그럴 수 있을까? ♡':g.winner==='ai'?'수고했어. 더 연습하고 와도 돼. ♡':'승부는 다음 판으로 미뤄줄게.';chat('개나리',msg);announce(msg);}
  }else result.textContent='완료한 경기가 없어.';
 }
}
function frame(now){
 if(game.status==='running'){
   game.advanceTo(now-epoch);
   if(quiz&&game.status==='aborted')void quiz.stop();
 }
 if(now-lastHud>100){hud();lastHud=now;}
 if(mode==='territory'&&(paintedGame!==game||paintedMove!==game.nextMove||retakes.length)){drawArea(now);paintedMove=game.nextMove;}
 if(mode==='racing'&&view)view.draw(game);
 requestAnimationFrame(frame);
}
if(mode==='racing'){
 try{const {CupView}=await import('./kart-view.js');view=new CupView(kart);view.draw(game);}
 catch(error){console.error(error);unavailable=true;}
}
if(mode==='territory')drawArea(performance.now());
hud();requestAnimationFrame(frame);

