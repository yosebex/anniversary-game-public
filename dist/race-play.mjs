import {createSpeedCourse} from './race-track-art.js?v=warmup-1';
import {raceOrder,signedKartSpeed} from './kart-rules.mjs?v=race-recovery-1';
import {canRecoverKart,recoveryCooldownMs} from './race-recovery.mjs';
import {RaceMotion} from './race-motion.mjs?v=race-recovery-1';
import {createRaceRenderer} from './race-render.js?v=warmup-1';
import {createRaceAudio} from './race-audio.js?v=race-leader-1';

import {itemNames,paintItemIcon} from './race-item-art.js?v=race-leader-1';

const teams={blue:'요망 팀',red:'나리 팀'};
const resultTeams={blue:'AI 팀',red:'시청자 팀'};
const formatPoints=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
const boostNames={start:'출발 부스터',mini:'반부스터',item:'부스터'};
const hasIncomingStrike=(cars,id,now)=>cars.some(car=>car.missileItem==='leaderStrike'&&car.missileTargetId===id&&car.missileAt>now);
const buttons={ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ShiftLeft:'drift',ShiftRight:'drift',ControlLeft:'use',ControlRight:'use'};
const timeLabel=seconds=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.floor(seconds%60)).padStart(2,'0');
const pad=n=>String(n).padStart(2,'0');
const lapAt=(distance,course)=>Math.max(1,Math.min(course.laps,1+Math.floor(distance/course.length)));
function element(tag,cls,label){const e=document.createElement(tag);e.className=cls;if(label!=null)e.textContent=label;return e;}
function showText(node,value){const label=String(value);if(node.textContent!==label)node.textContent=label;}

function nextCorner(course,car){
  const origin=course.sample(car.distance),horizon=Math.max(25,car.speed*2);
  // A fast kart can see both halves of an S-bend. Announce the first turn
  // the driver will meet, even if the road later points straight again.
  for(let i=1;i<=8;i++){
    const ahead=course.sample(car.distance+horizon*i/8);
    const cross=origin.rightX*ahead.tx+origin.rightZ*ahead.tz;
    if(Math.abs(cross)>.28)return Math.sign(cross);
  }
  return 0;
}

export function circuitMap(canvas,course){
  const samples=Array.from({length:120},(_,i)=>course.sample(course.length*i/120));
  const xMin=Math.min(...samples.map(p=>p.x)),xMax=Math.max(...samples.map(p=>p.x));
  const zMin=Math.min(...samples.map(p=>p.z)),zMax=Math.max(...samples.map(p=>p.z));
  const width=216,height=133,scale=Math.min((width-30)/(xMax-xMin),(height-22)/(zMax-zMin));
  // With +Z at the top of the map, -X is the driver's right.
  const project=p=>({x:width/2+((xMax+xMin)/2-p.x)*scale,y:height/2-(p.z-(zMax+zMin)/2)*scale});
  canvas.width=width*2;canvas.height=height*2;
  const ctx=canvas.getContext('2d');ctx.scale(2,2);
  const path=new Path2D();samples.map(project).forEach((p,i)=>i?path.lineTo(p.x,p.y):path.moveTo(p.x,p.y));path.closePath();
  return (cars,ownId)=>{
    ctx.clearRect(0,0,width,height);ctx.lineJoin='round';
    ctx.lineWidth=7;ctx.strokeStyle='#122b41dd';ctx.stroke(path);ctx.lineWidth=3;ctx.strokeStyle='#ecf5ee';ctx.stroke(path);
    for(const car of [...cars.filter(c=>c.id!==ownId),...cars.filter(c=>c.id===ownId)]){
      const p=project(course.sample(car.distance,car.lane)),own=car.id===ownId;
      ctx.beginPath();ctx.arc(p.x,p.y,own?5.1:2.85,0,Math.PI*2);
      ctx.fillStyle=own?'#fff3a6':car.individualItems?'#ecf5ee':car.team==='blue'?'#68dcff':'#ff987c';
      ctx.strokeStyle=own?'#182b42':'#193247';ctx.lineWidth=own?1.8:1;ctx.fill();ctx.stroke();
    }
  };
}


export function createRacePlay(container,{sendInput,returnToLobby,getServerNow,renderRoundControls}){
  const root=element('section','race-rink');
  root.setAttribute('aria-label','레이싱');
  root.innerHTML=`
    <canvas class="race-camera" aria-label="내 차량을 뒤에서 보는 레이싱 화면"></canvas>
    <canvas class="race-item-effects" aria-hidden="true"></canvas><div class="race-shade"></div>
    <div class="race-hud">
      <div class="race-location"><div class="race-track-tag"><i class="race-check"></i><span data-role="round"></span></div><b data-role="track"></b>
        <div class="race-progress"><span>LAP <b data-role="lap">1</b><small data-role="lapTotal"></small></span><time data-role="time">00:00</time></div>
        <p class="race-course-style" data-role="courseStyle" hidden></p><p class="race-cutoff" data-role="cutoff" hidden></p>
        <div class="race-turn" data-role="turn" hidden><b data-role="arrow"></b><span data-role="corner"></span></div>
      </div>
      <aside class="race-placing" aria-label="실시간 순위">
        <div class="race-current-rank" data-role="currentRank" role="img" hidden><span data-role="rankPosition"></span><span class="race-rank-total" data-role="rankTotal"></span></div>
        <ol class="race-standings" data-role="standings" aria-label="참가자 순위"></ol>
        <div class="race-map-info"><div class="race-gap" data-role="gap"></div><canvas class="race-map" aria-label="코스와 참가자 위치"></canvas></div>
      </aside>
      <div class="race-dash">
        <div class="race-speed"><strong data-role="speed">0</strong><small>km/h</small></div>
        <div class="race-items" role="group" aria-label="아이템 보관함">
          <div class="race-item" data-role="inventory" data-kind="empty">
            <canvas width="72" height="72" aria-hidden="true"></canvas><strong data-role="itemName">아이템 없음</strong><kbd aria-hidden="true">Ctrl</kbd>
          </div>
          <button type="button" class="race-item race-reserve-item" data-role="reserve" data-kind="empty" aria-label="대기 아이템 없음" disabled>
            <canvas width="72" height="72" aria-hidden="true"></canvas><strong data-role="reserveName">빈 슬롯</strong><kbd aria-hidden="true">Tab</kbd>
          </button>
          <button type="button" class="race-recover" data-role="recover" aria-keyshortcuts="R" title="정차하거나 방호벽에 닿았을 때 코스로 복귀합니다." hidden disabled><span data-role="recoverLabel">코스 복귀</span><kbd aria-hidden="true">R</kbd></button>
        </div>
        <p class="race-cue" data-role="cue" role="status"></p>
      </div>
      <div class="race-launch"><div class="race-call" data-role="call" role="status"></div><span class="race-prompt" data-role="prompt"></span></div>
    </div>
    <div class="race-touch" aria-label="주행 조작">
      <div class="race-wheel"><button type="button" data-drive="left" aria-label="왼쪽 조향">◀</button><button type="button" data-drive="right" aria-label="오른쪽 조향">▶</button></div>
      <div class="race-pedals"><button type="button" data-drive="drift">드리프트</button><button type="button" data-drive="use">아이템</button><button type="button" data-drive="brake">감속</button><button type="button" data-drive="gas">가속</button></div>
    </div><section class="race-result" hidden aria-label="레이싱 결과"></section>`;
  container.replaceChildren(root);
  const ui=Object.fromEntries([...root.querySelectorAll('[data-role]')].map(e=>[e.dataset.role,e]));
  const results=root.querySelector('.race-result'),hud=root.querySelector('.race-hud'),touch=root.querySelector('.race-touch');
  const touchButtons=[...touch.querySelectorAll('button')], driftButton=touch.querySelector('[data-drive="drift"]');
  const dash=root.querySelector('.race-dash'),brakeButton=touch.querySelector('[data-drive="brake"]');
  const itemIcon=ui.inventory.querySelector('canvas'),reserveIcon=ui.reserve.querySelector('canvas');
  paintItemIcon(itemIcon,null);paintItemIcon(reserveIcon,null);
  const coarse=window.matchMedia('(pointer:coarse)');
  const heldControls=new Map(),audio=createRaceAudio();
  let course,renderer,map,motion,match,matchId,playerId,shownCars=[],order=[],roundKey='';
  let clockOffset=null,clockTarget=0,clockAt=0,lastReceive=0;
  let seq=0,nextSend=0,retryAfter=0,stopped=false;
  let pendingRecoverySeq=0;
  const inFlight=new Set();
  const pending=[];
  let resultSignature='',lastHud=0,frameAt=performance.now(),raf=0,previousCall='',pickupPass=-1;
  let lastLap=0,lapCallUntil=0;
  let currentInput={gas:false,brake:false,reverse:false,steer:0,drift:false,use:false};
  const abort=new AbortController(),on=(node,event,handler)=>node.addEventListener(event,handler,{signal:abort.signal});
  // The room measures the server clock using the midpoint of a low-RTT
  // request. Ease changes in that estimate without jumping the game clock.
  function nowGame(localTime=performance.now()){
    const now=Math.max(clockAt,localTime),limit=(now-clockAt)*.04;
    clockOffset+=Math.max(-limit,Math.min(limit,clockTarget-clockOffset));
    clockAt=now;
    return now+clockOffset;
  }

  function editable(target){return target?.isContentEditable||target?.closest?.('input,textarea,select,dialog[open]');}
  const liveRace=()=>match&&(match.status==='running'||match.status==='countdown');
  const interactive=()=>liveRace()&&!document.querySelector('dialog[open]');
  function enqueue(controlsChanged=false,cancelUse=false,swapItem=false,recover=false){
    if(!liveRace()||stopped)return;
    const now=performance.now();
    const input={...currentInput,cancelUse,swapItem,seq:++seq,actionAt:Math.round(nowGame(now))};
    if(recover){input.recover=true;pendingRecoverySeq=input.seq;}
    pending.push(input);retryAfter=0;
    if(controlsChanged||swapItem)motion?.setInput(input,input.actionAt,input.seq);
    postInput(now);
  }
  function controls(cancelUse=false){
    const actions=[...heldControls.values()],active=new Set(actions);
    // When keys overlap during a countersteer the new direction takes over.
    // Releasing it restores the other key if the driver is still holding it.
    const direction=actions.findLast(action=>action==='left'||action==='right');
    // A thumb can move from the accelerator to the drift pedal, steer with the
    // other hand, then tap the accelerator again as the drift ends.
    const touchDrift=[...heldControls].some(([id,action])=>typeof id==='number'&&action==='drift');
    const brake=active.has('brake'),driver=match?.cars.find(car=>car.id===playerId);
    const next={gas:active.has('gas')||touchDrift,brake,reverse:brake&&driver?.recoveryEnabled===true,steer:direction==='right'?1:direction==='left'?-1:0,drift:active.has('drift'),use:active.has('use')};
    if(Object.keys(next).some(key=>currentInput[key]!==next[key])){
      currentInput=next;
      enqueue(true,cancelUse);
    }
    for(const b of touchButtons)b.classList.toggle('on',active.has(b.dataset.drive));
  }
  function canSwap(){
    const own=shownCars.find(car=>car.id===playerId);
    return interactive()&&match.status==='running'&&own?.finished==null&&!own?.retired&&!!own?.item&&!!own.reserveItem&&!own.itemArmed;
  }
  function reorderItems(){
    if(canSwap())enqueue(false,false,true);
  }
  function recoverKart(){
    const own=match?.cars.find(car=>car.id===playerId);
    if(!own?.recoveryEnabled||pendingRecoverySeq||!interactive()||match.status!=='running'||!canRecoverKart(own,nowGame()))return;
    enqueue(false,false,false,true);
    ui.recover.disabled=true;
  }
  function release(){
    // A blur releases the pedals. Include any unconfirmed turn in its packet
    // so an overtaking release cannot erase what the driver just did.
    heldControls.clear();
    const held=currentInput.gas||currentInput.brake||currentInput.steer||currentInput.drift||currentInput.use;
    controls(true);
    if(!held&&liveRace())enqueue();
  }
  on(window,'keydown',e=>{
    if(e.code==='KeyR'){
      if(!e.defaultPrevented&&!e.repeat&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!editable(e.target)&&interactive()&&!ui.recover.disabled){
        e.preventDefault();recoverKart();
      }
      return;
    }
    if(e.code==='Tab'){
      if(!e.defaultPrevented&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!editable(e.target)&&canSwap()){
        e.preventDefault();
        if(!e.repeat)enqueue(false,false,true);
      }
      return;
    }
    const preparing=match?.status==='intermission'&&buttons[e.code]!=='use'&&!document.querySelector('dialog[open]');
    if((!interactive()&&!preparing)||editable(e.target)||!buttons[e.code]||e.metaKey||e.altKey)return;
    e.preventDefault();if(e.repeat)return;
    heldControls.set(e.code,buttons[e.code]);controls();
  });
  on(window,'keyup',e=>{
    if(heldControls.delete(e.code)){e.preventDefault();controls();}
  });
  on(ui.reserve,'click',reorderItems);
  on(ui.recover,'click',recoverKart);
  on(window,'blur',release);on(document,'visibilitychange',()=>{if(document.hidden)release();});
  on(document,'focusin',e=>{if(editable(e.target))release();});
  for(const b of touchButtons){
    on(b,'pointerdown',e=>{if(!interactive())return;e.preventDefault();b.setPointerCapture(e.pointerId);heldControls.set(e.pointerId,b.dataset.drive);controls();});
    for(const type of ['pointerup','pointercancel','lostpointercapture'])on(b,type,e=>{if(heldControls.delete(e.pointerId))controls(type!=='pointerup');});
  }
  function postInput(now){
    if(stopped||!liveRace()||retryAfter>now)return;
    const car=match.cars.find(c=>c.id===playerId);
    if(!car||car.finished!=null||car.retired)return;
    const stamp=Math.round(nowGame(now));
    // An old backlog after a disconnect must not steer the next corner.
    if(pending.length&&stamp-pending[0].actionAt>1800){
      pending.length=0;pending.push({...currentInput,seq:++seq,actionAt:stamp});
    }
    if(inFlight.size>=4)return;
    if(!pending.length){
      const held=currentInput.gas||currentInput.brake||currentInput.steer||currentInput.drift||currentInput.use;
      if(!held||now<nextSend)return;
      pending.push({...currentInput,seq:++seq,actionAt:stamp});
    }
    // Each new packet carries unconfirmed edges with their original times.
    // Later packets can arrive first without losing or repeating an item edge.
    const inputs=pending.slice(0,16),last=inputs.at(-1),issuedKey=roundKey;
    if([...inFlight].some(packet=>packet.seq>=last.seq))return;
    const payload={matchId,round:match.round,...last,inputs};
    inFlight.add(last);nextSend=now+650;
    Promise.resolve().then(()=>sendInput(payload)).then(ok=>{
      if(ok===false)throw new Error('input delivery');
      if(roundKey===issuedKey)acknowledge(last.seq);
    }).catch(()=>{
      const covered=[...inFlight].some(packet=>packet.seq>last.seq);
      if(roundKey===issuedKey&&!covered&&pending.at(-1)?.seq===last.seq)retryAfter=performance.now()+100;
    }).finally(()=>{
      inFlight.delete(last);
      if(roundKey===issuedKey&&pending.length)postInput(performance.now());
    });
  }
  function acknowledge(sequence){
    while(pending.length&&pending[0].seq<=sequence)pending.shift();
  }

  function receive(room,viewerId){
    const m=room?.match;if(!m?.cars?.length||stopped)return;
    if(matchId===room.matchId&&match&&(m.time<match.time||m.now<match.now))return;
    const key=room.matchId+'/'+m.round;
    const fresh=key!==roundKey,localTime=performance.now();
    const resetLap=fresh||(viewerId!=null&&viewerId!==playerId)||localTime-lastReceive>4000;
    const carryKeys=fresh&&matchId===room.matchId&&match?.status!=='finished';
    playerId=viewerId??playerId;matchId=room.matchId;match=m;order=raceOrder(m.cars);
    const responseTime=m.now??Date.now();
    clockTarget=Math.max(responseTime,getServerNow?.(localTime)??responseTime)-localTime;
    // Some devices suspend performance.now() during sleep. Re-anchor after a
    // return instead of spending the next race slewing a multi-second error.
    if(clockOffset===null||fresh||localTime-lastReceive>4000||responseTime-(localTime+clockOffset)>2500){
      clockOffset=clockTarget;clockAt=localTime;
    }
    lastReceive=localTime;

    if(fresh){
      course=createSpeedCourse(m.round);
      if(renderer)renderer.load(course,m.cars,playerId);
      else renderer=createRaceRenderer(root.querySelector('.race-camera'),course,m.cars,playerId,root.querySelector('.race-item-effects'));
      map=circuitMap(root.querySelector('.race-map'),course);motion=new RaceMotion(course);
      roundKey=key;resultSignature='';pickupPass=-1;
      ui.inventory.classList.remove('is-pickup');
      ui.reserve.classList.remove('is-pickup');
      for(const id of heldControls.keys())if(!carryKeys||typeof id==='number'||heldControls.get(id)==='use')heldControls.delete(id);
      currentInput={gas:false,brake:false,reverse:false,steer:0,drift:false,use:false};
      for(const b of touchButtons)b.classList.remove('on');
      seq=0;pendingRecoverySeq=0;pending.length=0;inFlight.clear();nextSend=0;retryAfter=0;
      ui.round.textContent=m.warmup?'연습 라운드':m.set?m.set.round+' / '+m.set.total+'라운드':m.singleCourse?'레이스':'ROUND '+pad(m.round+1)+' / 05';ui.track.textContent=course.track.name;
      ui.lapTotal.textContent=' / '+course.laps;
    }else renderer.syncCars?.(m.cars,playerId);
    const driver=m.cars.find(car=>car.id===playerId);
    const lap=driver?lapAt(driver.distance,course):0;
    if(resetLap||!driver||m.status!=='running'||driver.finished!=null||driver.retired||document.hidden){
      lastLap=lap;lapCallUntil=0;
    }else if(lap>lastLap){
      if(lastLap>0&&lap===lastLap+1)lapCallUntil=localTime+1250;
      lastLap=lap;
    }
    const accepted=driver?.seq||0;
    seq=Math.max(seq,accepted);acknowledge(accepted);
    if((driver?.appliedSeq??accepted)>=pendingRecoverySeq)pendingRecoverySeq=0;
    const time=nowGame();
    motion.receive(m,playerId,time);
    shownCars=motion.frame(time);
    if(fresh&&liveRace()){
      controls();
      if(accepted>0&&!pending.length)enqueue();
    }
    if(liveRace())updateStandings();
    else{
      pending.length=0;
      if(match.status==='finished'&&heldControls.size)release();
    }
    updateHud(true);
    if(m.status==='finished'&&m.set?.nextTrack){
      const panel=results.querySelector('.race-round-controls');
      if(panel)renderRoundControls?.(panel,room);
    }
  }

  function updateStandings(){
    const position=order.findIndex(car=>car.id===playerId)+1;
    ui.currentRank.hidden=!position;
    if(position){
      showText(ui.rankPosition,position);
      showText(ui.rankTotal,'/'+order.length);
      ui.currentRank.setAttribute('aria-label',order.length+'명 중 '+position+'위');
    }
    const list=ui.standings;
    while(list.children.length>order.length)list.lastElementChild.remove();
    for(const [rank,car] of order.entries()){
      let row=list.children[rank];
      if(!row){
        row=element('li','race-standing');
        row.append(element('span','race-standing-rank',rank+1),element('b','race-standing-name'));
        list.append(row);
      }
      const [,name]=row.children;
      if(name.textContent!==car.name){
        showText(name,car.name);
      }
      const side=match.teamCounts?'individual':car.team;
      if(row.dataset.team!==side)row.dataset.team=side;
      const label=match.teamCounts?car.name:car.name+' · '+teams[car.team];
      if(name.title!==label){name.title=label;name.setAttribute('aria-label',label);}
      const own=car.id===playerId;
      if(own&&!row.hasAttribute('aria-current'))row.setAttribute('aria-current','true');
      else if(!own)row.removeAttribute('aria-current');
    }
  }
  function resultBoard(order){
    const final=match.status==='finished',round=match.rounds?.at(-1),points=match.points;
    const single=match.singleCourse,set=match.set,autoReturn=!set&&Number.isFinite(match.resultsReturnAt);
    const key=[matchId,match.round,match.status,points.blue,points.red].join('/');
    if(key!==resultSignature){
      resultSignature=key;results.replaceChildren();
      const names=match.teamCounts?resultTeams:teams;
      const tag=match.warmup?course.track.name:set?set.round+' / '+set.total+'라운드 · '+course.track.name:single?course.track.name+' · 경기 결과':final?'FINAL CLASSIFICATION':'ROUND '+pad(match.round+1)+' / 05';
      const inner=element('div','race-sheet'),kicker=element('span','race-result-tag',tag);
      const heading=element('h2','race-result-title',match.warmup?'연습 라운드 종료':final?(names[match.winner]?names[match.winner]+(set?' 승리':' 우승'):'무승부'):course.track.name+' 결과');
      inner.append(kicker,heading);
      if(match.warmup)inner.append(element('p','race-individual-leader','연습 기록은 본 경기 점수와 기여도에 반영되지 않습니다.'));
      const ownRecord=round?.rows.find(row=>row.id===playerId);
      if(ownRecord&&(match.warmup||Number.isFinite(ownRecord.contributionRating))){
        let record='미완주';
        if(ownRecord.elapsedMs!=null){
          const time=timeLabel(ownRecord.elapsedMs/1000)+'.'+String(Math.floor(ownRecord.elapsedMs%1000/10)).padStart(2,'0');
          if(ownRecord.finished===false&&Number.isFinite(ownRecord.progress)){
            const metres=Math.round(ownRecord.progress*course.length*course.laps);
            record='미완주 · '+metres.toLocaleString('ko-KR')+'m / '+time;
          }else record=time;
        }
        let contribution='';
        if(!match.warmup&&ownRecord.team==='red'){
          contribution=ownRecord.previouslyCredited?' · 이미 기여도를 적립한 코스입니다.':' · 이번 맵 기여도 '+formatPoints.format(ownRecord.contributionRating/5)+' / 20';
        }
        inner.append(element('p','race-individual-leader','내 주행 '+record+contribution));
      }
      if(autoReturn){
        const timer=element('p','race-next');timer.setAttribute('role','timer');inner.append(timer);
      }
      const positions=new Map((round?.rows??[]).map(r=>[r.seat,r]));
      const rowList=single?[...order].sort((a,b)=>positions.get(a.seat).rank-positions.get(b.seat).rank):
       final?[...order].sort((a,b)=>b.score-a.score):order;
      if(final&&(single||match.teamCounts)&&rowList[0]?.score>0){
        const leaders=rowList.filter(car=>car.score===rowList[0].score);
        const label=single?'개인 1위':leaders.length===1?'개인 종합 1위':'개인 종합 공동 1위';
        const name=leaders[0].name+(leaders.length>1?' 외 '+(leaders.length-1)+'명':'');
        inner.append(element('p','race-individual-leader',label+' · '+name+' · '+rowList[0].score+'점'));
      }
      const sheets=element('div','race-scoreboards');
      for(const side of ['blue','red']){
        const section=element('section','race-scoreboard '+side),header=element('div','race-team-score');
        const total=formatPoints.format(points[side])+'점';
        header.append(element('b','',names[side]),element('span','',(match.teamCounts?'평균 ':'')+total));
        const list=element('ol','race-score-list');
        for(const car of rowList.filter(c=>c.team===side)){
          const row=element('li',car.id===playerId?'is-me':''),r=positions.get(car.seat);
          const rank=final&&!single?rowList.findIndex(c=>c.score===car.score)+1:(r?.rank??order.indexOf(car)+1);
          const lateFinish=r?.finished===false&&r.elapsedMs!=null&&r.progress==null;
          const status=r?.finished===false?(lateFinish?'개인 완주':'리타이어'):'';
          const rankText=(!final||single)&&status?status:rank+'위';
          const name=element('b','',car.name);
          if(status&&final&&!single){name.title='마지막 라운드 리타이어';name.append(element('small','race-last-retired','리타이어'));}
          row.append(element('span','race-result-rank',rankText),name,element('span','',final?(car.score??0)+'점':'+'+(r?.points??0)));
          list.append(row);
        }
        section.append(header,list);sheets.append(section);
      }
      inner.append(sheets);
      if(final&&set?.nextTrack)inner.append(element('div','race-round-controls'));
      else if(final&&!autoReturn){
        const back=element('button','race-back','대기실로');
        back.type='button';
        back.onclick=async()=>{
          back.disabled=true;
          try{await returnToLobby();}finally{back.disabled=false;}
        };
        inner.append(back);
      }
      if(!final)inner.append(element('div','race-next'));
      results.append(inner);
    }
    if(autoReturn){
      const seconds=Math.max(0,Math.ceil((match.resultsReturnAt-nowGame())/1000));
      showText(results.querySelector('.race-next'),seconds?'대기실로 돌아가기까지 '+seconds+'초':'대기실로 이동하고 있습니다.');
    }else if(!final)showText(results.querySelector('.race-next'),'다음 코스까지 '+Math.max(0,Math.ceil((match.phaseEndsAt-nowGame())/1000))+'초');
  }

  function updateHud(force=false){
    if(!match)return;
    const now=performance.now();if(!force&&now-lastHud<65)return;lastHud=now;
    const own=shownCars.find(c=>c.id===playerId)??shownCars[0];if(!own)return;
    const serverNow=nowGame(),rank=Math.max(1,order.findIndex(c=>c.id===own.id)+1);
    const summary=!liveRace();
    const finished=own.finished!=null||own.crossedLine,retired=!!own.retired;
    results.hidden=!summary;hud.hidden=summary;touch.hidden=summary||finished||retired;
    if(summary){resultBoard(order);return;}
    const reference=rank===1?order[1]:order[rank-2];
    const gap=reference&&Math.round(Math.abs(order[rank-1].distance-reference.distance));
    showText(ui.gap,reference&&match.status==='running'&&!finished?(rank===1?'2위':'앞차')+'와 '+gap+' m':'');
    showText(ui.lap,lapAt(own.distance,course));
    const beforeGo=match.status==='countdown'&&serverNow<match.phaseEndsAt;
    const elapsed=Math.max(0,((own.finished??own.finishRoll?.at??serverNow)-(match.status==='countdown'?match.phaseEndsAt:match.phaseAt))/1000);
    showText(ui.time,timeLabel(elapsed));
    const zone=course.zoneAt?.(own.distance);
    const courseHint=!finished&&!retired&&(zone?.label||(beforeGo||elapsed<6?course.style:''));
    ui.courseStyle.hidden=!courseHint;if(courseHint)showText(ui.courseStyle,courseHint);
    const deadline=match.firstFinishAt==null?match.phaseEndsAt:Math.min(match.firstFinishAt+10000,match.phaseEndsAt);
    ui.cutoff.hidden=match.status!=='running'||serverNow<deadline-10000;
    if(!ui.cutoff.hidden){
      const seconds=Math.max(0,Math.ceil((deadline-serverNow)/1000));
      showText(ui.cutoff,'라운드 종료까지 '+seconds+'초');
    }
    const reverse=own.recoveryEnabled&&own.reverseSpeed>0;
    showText(ui.speed,(reverse?'R ':'')+Math.round(Math.abs(signedKartSpeed(own))*3.6));
    showText(brakeButton,own.recoveryEnabled?'감속·후진':'감속');
    const driver=match.cars.find(car=>car.id===playerId);
    ui.recover.hidden=!driver?.recoveryEnabled||finished||retired;
    if(!ui.recover.hidden){
      const cooldown=driver.recoveredAt?Math.max(0,Math.ceil((driver.recoveredAt+recoveryCooldownMs-serverNow)/1000)):0;
      ui.recover.disabled=match.status!=='running'||!!pendingRecoverySeq||!canRecoverKart(driver,serverNow);
      showText(ui.recoverLabel,pendingRecoverySeq?'복귀 요청 중':cooldown?'복귀 '+cooldown+'초':'코스 복귀');
    }

    const bend=nextCorner(course,own);
    ui.turn.hidden=beforeGo||finished||retired||!bend;
    if(!ui.turn.hidden){showText(ui.arrow,bend>0?'↱':'↰');showText(ui.corner,bend>0?'우회전':'좌회전');}

    const side=match.teamCounts?'individual':own.team;
    if(dash.dataset.side!==side)dash.dataset.side=side;
    const item=own.item,kind=item??'empty';
    if(ui.inventory.dataset.kind!==kind){
      ui.inventory.dataset.kind=kind;paintItemIcon(itemIcon,item);
      showText(ui.itemName,itemNames[item]??'아이템 없음');
    }
    const reserve=own.reserveItem??'empty';
    if(ui.reserve.dataset.kind!==reserve){
      ui.reserve.dataset.kind=reserve;paintItemIcon(reserveIcon,own.reserveItem);
      const name=itemNames[reserve]??'빈 슬롯';
      showText(ui.reserveName,name);
      ui.reserve.setAttribute('aria-label',own.reserveItem?name+' · 아이템 순서 바꾸기':'대기 아이템 없음');
    }
    ui.reserve.disabled=!canSwap();
    const pickup=own.boxPickup;
    if(pickup&&pickup.pass>pickupPass&&pickup.at<=serverNow){
      pickupPass=pickup.pass;
      if(serverNow-pickup.at<520){
        const slot=pickup.slot==='reserveItem'?ui.reserve:ui.inventory;
        slot.classList.remove('is-pickup');
        void slot.offsetWidth;
        slot.classList.add('is-pickup');
      }
    }
    const event=own.itemEvent,age=serverNow-event?.at;
    const aiming=own.itemArmed&&(item==='missile'||item==='magnet');
    const target=aiming&&shownCars.find(car=>car.id===own.aimId);
    const locked=target&&own.aimLocked;
    const boosting=own.boosted>serverNow,miniReady=own.miniUntil>serverNow;
    ui.speed.dataset.boost=boosting?(own.boostKind??'item'):'';
    const key=coarse.matches?'아이템 버튼':'Ctrl';
    let cue='';
    if(hasIncomingStrike(shownCars,own.id,serverNow))cue=own.shieldUntil>serverNow?'선두 추격탄 접근 · 실드 작동 중':'선두 추격탄 접근 · 실드로 방어';
    else if(own.reversedUntil>serverNow)cue='대마왕 · 좌우 반전 '+Math.ceil((own.reversedUntil-serverNow)/1000)+'초';
    else if(own.airborneUntil>serverNow)cue='피격 · 공중에 떠 있습니다';
    else if(own.recoveryEnabled&&own.wallContact)cue=coarse.matches?'감속·후진을 길게 누르거나 코스 복귀를 눌러 주세요.':'↓ 또는 S를 길게 눌러 후진 · R로 코스 복귀';
    else if(aiming)cue=target?(locked?'락온 완료 · '+target.name+' · 놓으면 발사':'조준 중 · '+target.name):'차량을 정면에 두고 조준하세요';
    else if(age>=0&&age<1150&&event.kind==='miss')cue='락온 실패 · '+(itemNames[event.item]??'아이템')+' 소모';
    else if(age>=0&&age<850&&event.kind==='blocked')cue='실드 방어 성공';
    else if(age>=0&&age<1150&&event.item==='leaderStrike'&&event.kind==='noTarget')cue='조준할 선두가 없습니다';
    else if(age>=0&&age<1150&&event.item==='leaderStrike'&&event.kind==='protected')cue='선두 보호 중 · 잠시 뒤 사용하세요';
    else if(own.missileAt>serverNow&&own.missileItem==='leaderStrike'){
      const leader=shownCars.find(car=>car.id===own.missileTargetId);
      cue=leader?'선두 추격탄 → '+leader.name:'선두 추격탄 비행 중';
    }
    else if(age>=0&&age<1200&&event.kind==='demon')cue='대마왕 발동 · 상대 팀 좌우 반전';
    else if(own.magnetUntil>serverNow)cue='자석으로 접근 중';
    else if(own.shieldUntil>serverNow)cue='실드 작동 중';
    else if(miniReady)cue=coarse.matches?'가속 다시 터치 · 반부스터':'가속 다시 입력 · 반부스터';
    else if(boosting)cue=boostNames[own.boostKind]??'부스터';
    else if(item==='missile'&&own.missileAt>serverNow)cue='미사일 비행 중';
    else if(item==='missile'||item==='magnet')cue=key+'를 길게 눌러 조준하세요';
    else if(item==='leaderStrike')cue=key+'로 거리 제한 없이 1위 추격';
    else if(item)cue=key+'로 '+itemNames[item]+' 사용';
    else if(own.wallContact&&own.heading*Math.sign(own.lane)>.1)cue=own.lane<0?'왼쪽 방호벽 접촉 · 오른쪽으로 조향':'오른쪽 방호벽 접촉 · 왼쪽으로 조향';
    else if(own.drifting&&own.driftCharge>=.32)cue=coarse.matches?'드리프트를 놓고 가속':'Shift를 놓고 다시 가속';
    else if(!coarse.matches&&(beforeGo||elapsed<5))cue=own.recoveryEnabled?'↑ 가속 · ↓ 감속·후진 · ← → 조향 · Shift 드리프트':'↑ 가속 · ← → 조향 · Shift 드리프트';
    ui.inventory.dataset.lock=aiming?(locked?'locked':'aim'):'';
    if(finished||retired)cue='';
    dash.dataset.reversed=String(!finished&&!retired&&own.reversedUntil>serverNow);
    showText(ui.cue,cue);
    showText(driftButton,beforeGo||elapsed<.55?'출발':'드리프트');
    const lapCall=now<lapCallUntil?lastLap+'/'+course.laps:'';
    let call='',prompt='';
    if(beforeGo)call=String(Math.max(1,Math.ceil((match.phaseEndsAt-serverNow)/1000)));
    else if(retired)call='리타이어';
    else if(finished)call='FINISH';
    else if(elapsed<.8)call='GO!';
    else call=lapCall;
    if(beforeGo||(call==='GO!'&&!own.launched))prompt=coarse.matches?'GO에 맞춰 출발을 누르세요':'GO에 맞춰 Shift를 누르세요';
    if(previousCall!==call){
      ui.call.parentElement.classList.toggle('is-lap',Boolean(lapCall)&&call===lapCall);
      showText(ui.call,call);ui.call.classList.remove('pop');
      if(call){void ui.call.offsetWidth;ui.call.classList.add('pop');}
      previousCall=call;
    }
    showText(ui.prompt,prompt);
    map(shownCars,own.id);
  }
  function animate(now){
    if(stopped)return;
    const dt=Math.max(0,(now-frameAt)/1000);frameAt=now;
    if(match&&!document.hidden){
      const serverNow=nowGame(now),prestart=match.status==='countdown'&&serverNow<match.phaseEndsAt;
      const running=match.status==='running'||(match.status==='countdown'&&!prestart);
      shownCars=motion.frame(serverNow);
      const own=shownCars.find(c=>c.id===playerId);
      const finished=own?.finished!=null||!!own?.crossedLine;
      postInput(now);
      if(liveRace())renderer.draw(shownCars,own??shownCars[0],match,serverNow,dt);
      const slipAngle=own?own.heading-(own.travelHeading??own.heading):0;
      audio.update({time:serverNow,speed:own?.speed??0,racing:running&&!own?.retired&&(!finished||own.speed>.3),drift:!!own?.drifting,slipAngle,boost:own?.boosted>serverNow,
        boostKind:own?.boostKind,impactAt:own?.impactAt,itemEvent:own?.itemEvent,locked:!!own?.itemArmed&&!!own.aimLocked,
        incomingStrike:!!own&&hasIncomingStrike(shownCars,own.id,serverNow),
        round:match.round,countdown:prestart?Math.ceil((match.phaseEndsAt-serverNow)/1000):0,finished});
      updateHud();
    }else if(document.hidden)audio.update({racing:false,countdown:0});
    raf=requestAnimationFrame(animate);
  }
  raf=requestAnimationFrame(animate);
  return {receive,destroy(){
    stopped=true;abort.abort();cancelAnimationFrame(raf);audio.destroy();renderer?.destroy();root.remove();
  }};
}
