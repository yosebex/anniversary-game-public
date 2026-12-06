const palette={
  water:'#142531',grid:'#d0e6ed12',blue:'#86dbfa',red:'#ffab91',gold:'#ffe68a',
  blueLand:'#28596b',redLand:'#744947',blueEdge:'#568994',redEdge:'#ac756c',ink:'#12232e'
};
const keys={ArrowUp:'up',KeyW:'up',ArrowLeft:'left',KeyA:'left',ArrowDown:'down',KeyS:'down',ArrowRight:'right',KeyD:'right'};
const portraitControls={up:'left',right:'up',down:'right',left:'down',stop:'stop'};
const nariTasks={guard:'거점 수비',cover:'요망의 선 엄호',intercept:'시청자 선 차단',return:'아군 땅으로 복귀'};
const teamNames={blue:'AI 팀',red:'시청자 팀'};
const pad=n=>String(n).padStart(2,'0');
function text(node,value){if(node.textContent!==value)node.textContent=value;}
function clock(ms){const sec=Math.ceil(Math.max(0,ms)/1000);return pad(Math.floor(sec/60))+':'+pad(sec%60);}
function point(cell,width){return [cell%width,Math.floor(cell/width)];}
function walkablePair(a,b,w){return Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w))===1;}
const tileDistance=(a,b,w)=>Math.abs(a%w-b%w)+Math.abs(Math.floor(a/w)-Math.floor(b/w));
function inputTarget(target){return target?.isContentEditable||target?.closest?.('input,select,textarea,dialog');}

// Turn a wide map to fill a tall phone. The labels and controls stay upright.
function uprightPortrait(m){
  const turn=cell=>(cell%m.w)*m.h+m.h-1-Math.floor(cell/m.w);
  const land=new Int8Array(m.land.length);
  for(let i=0;i<m.land.length;i++)land[turn(i)]=m.land[i];
  return {...m,w:m.h,h:m.w,land,goal:turn(m.goal),bankAxis:'y',relays:m.relays?.map(r=>({...r,pos:turn(r.pos)})),
    events:m.events?.map(e=>({...e,cell:turn(e.cell)})),
    actors:m.actors.map(a=>({...a,pos:turn(a.pos),trail:a.trail.map(turn)}))};
}

function drawLand(ctx,m,s){
  const w=m.w,h=m.h;
  ctx.fillStyle=palette.water;ctx.fillRect(0,0,w*s,h*s);
  for(let y=0;y<h;y++){
    for(let x=0;x<w;){
      const owner=m.land[y*w+x];
      let right=x+1;
      while(right<w&&m.land[y*w+right]===owner)right++;
      if(owner){ctx.fillStyle=owner===1?palette.blueLand:palette.redLand;ctx.fillRect(x*s,y*s,(right-x)*s+.2,s+.2);}
      x=right;
    }
  }
  ctx.beginPath();
  for(let x=1;x<w;x++){ctx.moveTo(x*s,0);ctx.lineTo(x*s,h*s);}
  for(let y=1;y<h;y++){ctx.moveTo(0,y*s);ctx.lineTo(w*s,y*s);}
  ctx.lineWidth=.75;ctx.strokeStyle=palette.grid;ctx.stroke();
  for(const owner of [1,-1]){
    ctx.beginPath();
    for(let i=0;i<m.land.length;i++){
      if(m.land[i]!==owner)continue;
      const [x,y]=point(i,w),l=x*s,t=y*s,r=l+s,b=t+s;
      if(x===0||m.land[i-1]!==owner){ctx.moveTo(l,t);ctx.lineTo(l,b);}
      if(y===0||m.land[i-w]!==owner){ctx.moveTo(l,t);ctx.lineTo(r,t);}
      if(x===w-1||m.land[i+1]!==owner){ctx.moveTo(r,t);ctx.lineTo(r,b);}
      if(y===h-1||m.land[i+w]!==owner){ctx.moveTo(l,b);ctx.lineTo(r,b);}
    }
    ctx.lineWidth=.75;ctx.strokeStyle=owner===1?palette.blueEdge:palette.redEdge;ctx.stroke();
  }
  if(!Number.isInteger(m.defense?.bankX))return;
  const across=m.bankAxis==='y',edge=m.defense.bankX,active=!!m.defense.carrier;
  ctx.beginPath();ctx.strokeStyle=active?'#aeffdb':'#63aaa3';ctx.lineWidth=Math.max(1.3,s*(active ? .11 : .065));
  for(let i=0;i<m.land.length;i++){
    if(!bankTile(m,i))continue;
    const [x,y]=point(i,w);
    ctx.fillStyle=active?'#81daba30':'#81daba18';ctx.fillRect(x*s,y*s,s,s);
    if((across?y:x)!==edge)continue;
    if(across){ctx.moveTo(x*s,(y+1)*s);ctx.lineTo((x+1)*s,(y+1)*s);}
    else{ctx.moveTo((x+1)*s,y*s);ctx.lineTo((x+1)*s,(y+1)*s);}
  }
  ctx.stroke();
}
function drawTrail(ctx,m,a,own,s){
  if(!a.trail.length)return;
  const path=new Path2D();
  let previous=-1;
  for(const cell of a.trail){
    const [x,y]=point(cell,m.w),px=(x+.5)*s,py=(y+.5)*s;
    if(previous!==-1&&walkablePair(previous,cell,m.w))path.lineTo(px,py);
    else path.moveTo(px,py);
    previous=cell;
  }
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.lineWidth=Math.max(3,s*(own ? .38 : .25));ctx.strokeStyle=palette.ink;ctx.stroke(path);
  ctx.lineWidth=Math.max(1.6,s*(own ? .23 : .14));ctx.fillStyle=ctx.strokeStyle=own?'#fff8e8':palette[a.team];ctx.stroke(path);
  // Retreading a trail does not grow the server's ordered list. Keep every occupied cell visible.
  const radius=ctx.lineWidth*.62;
  for(const cell of a.trail){const [x,y]=point(cell,m.w);ctx.beginPath();ctx.arc((x+.5)*s,(y+.5)*s,radius,0,Math.PI*2);ctx.fill();}
}
function drawGoal(ctx,m,s){
  const [x,y]=point(m.goal,m.w),l=x*s,t=y*s,r=l+s,b=t+s,p=.08*s,j=.29*s;
  ctx.fillStyle='#fee2894d';ctx.fillRect(l,t,s,s);ctx.beginPath();
  for(const [cx,cy,dx,dy] of [[l+p,t+p,1,1],[r-p,t+p,-1,1],[l+p,b-p,1,-1],[r-p,b-p,-1,-1]]){
    ctx.moveTo(cx+dx*j,cy);ctx.lineTo(cx,cy);ctx.lineTo(cx,cy+dy*j);
  }
  ctx.lineWidth=Math.max(1.5,s*.1);ctx.lineCap='square';ctx.strokeStyle=palette.gold;ctx.stroke();
  const midX=l+s*.46,midY=t+s*.56;
  ctx.beginPath();ctx.moveTo(midX,midY+s*.16);ctx.lineTo(midX,midY-s*.26);ctx.lineTo(midX+s*.25,midY-s*.16);ctx.lineTo(midX,midY-s*.06);ctx.fillStyle=ctx.strokeStyle=palette.gold;ctx.fill();ctx.lineWidth=Math.max(1,s*.07);ctx.stroke();
}
function drawRelay(ctx,m,relay,s){
  const [x,y]=point(relay.pos,m.w),cx=(x+.5)*s,cy=(y+.5)*s,r=s*.62;
  ctx.save();ctx.beginPath();
  for(let n=0;n<6;n++){
    const angle=(n+.5)*Math.PI/3,px=cx+Math.cos(angle)*r,py=cy+Math.sin(angle)*r;
    if(!n)ctx.moveTo(px,py);else ctx.lineTo(px,py);
  }
  ctx.closePath();ctx.lineJoin='round';ctx.fillStyle=relay.lit?palette.red:'#29363a';ctx.fill();
  ctx.strokeStyle=palette.ink;ctx.lineWidth=Math.max(3,s*.21);ctx.stroke();
  ctx.strokeStyle=relay.lit?'#fff5e4':palette.gold;ctx.lineWidth=Math.max(1.4,s*.09);ctx.stroke();
  ctx.fillStyle=relay.lit?palette.ink:palette.gold;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold '+Math.max(10,s*.71)+'px sans-serif';ctx.fillText(relay.id,cx,cy+.4);
  if(relay.lit){
    ctx.beginPath();ctx.moveTo(cx+s*.23,cy+s*.30);ctx.lineTo(cx+s*.34,cy+s*.43);ctx.lineTo(cx+s*.58,cy+s*.16);
    ctx.lineWidth=Math.max(2.8,s*.17);ctx.strokeStyle=palette.ink;ctx.stroke();ctx.lineWidth=Math.max(1.4,s*.09);ctx.strokeStyle='#fff4de';ctx.stroke();
  }
  ctx.restore();
}

function bankTile(m,cell){
  const axis=m.bankAxis==='y'?Math.floor(cell/m.w):cell%m.w;
  return m.land[cell]===1&&(!Number.isInteger(m.defense.bankX)||axis<=m.defense.bankX);
}
// The home line stays at the original base even when the duo expands into neutral ground.
function objectiveMarker(m,local){
  if(m.rulesVersion!==2||m.status!=='playing')return null;
  const carrier=m.actors.find(a=>a.id===m.defense.carrier);
  const focus=carrier??local;
  if(!focus)return null;
  let cell=-1,best=Infinity;
  function consider(p){
    const d=tileDistance(focus.pos,p,m.w);
    if(d<best){best=d;cell=p;}
  }
  if(carrier){
    m.land.forEach((_,p)=>{if(bankTile(m,p))consider(p);});
    return cell<0?null:{cell,label:'회수 지점',fg:'#aeffdb',home:true};
  }
  if(local?.role!=='host'||local.stunUntil>m.time)return null;
  for(const a of m.actors)if(a.team==='red')for(const p of a.trail)if(m.land[p]!==1)consider(p);
  return cell<0?null:{cell,label:'끊기',fg:palette.red,home:false};
}
function drawMarker(ctx,m,marker,s){
  if(!marker)return;
  const [x,y]=point(marker.cell,m.w),cx=(x+.5)*s,cy=(y+.5)*s,r=s*.48,arm=r*.5;
  ctx.save();ctx.beginPath();ctx.lineCap='square';
  for(const [dx,dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]){
    const px=cx+dx*r,py=cy+dy*r;
    ctx.moveTo(px-dx*arm,py);ctx.lineTo(px,py);ctx.lineTo(px,py-dy*arm);
  }
  ctx.strokeStyle=palette.ink;ctx.lineWidth=Math.max(3,s*.17);ctx.stroke();
  ctx.strokeStyle=marker.fg;ctx.lineWidth=Math.max(1.5,s*.085);ctx.stroke();ctx.restore();
}
const eventLife=1500;
function eventFeedback(m,e){
  const actor=m.actors.find(a=>a.id===e.actor),target=m.actors.find(a=>a.id===e.target);
  const named=a=>a?.role==='host'?'요망':a?.role==='nari'?'나리':Array.from(a?.name??'시청자').slice(0,9).join('');
  const name=named(actor),targetName=named(target);
  switch(e.kind){
    case 'cut':return {cell:e.cell,label:name+' → '+targetName+' 차단',fg:palette[actor?.team]??palette.red,symbol:'×'};
    case 'charged':return {cell:e.cell,label:name+' → '+targetName+' 차단 · 에너지 획득',fg:'#aeffdb',symbol:'+'};
    case 'lost':return {cell:e.cell,label:name+' → '+targetName+' 차단 · 에너지 소실',fg:palette.red,symbol:'×'};
    case 'banked':return {cell:e.cell,label:name+' 에너지 회수',fg:'#aeffdb',symbol:'+'};
    case 'relay':return {cell:e.cell,label:name+' · '+e.relay+' 점등',fg:palette.red,symbol:'✦'};
    default:return null;
  }
}
function currentEvent(m,id,now,since=-1,personalCutsOnly=false){
  const rank={cut:1,charged:3,lost:4,banked:5,relay:5};
  let best=null,importance=0;
  for(const e of m.events??[]){
    const own=e.actor===id||e.target===id;
    if(e.round!==m.round||e.id<=since||now-e.at>eventLife||personalCutsOnly&&e.kind==='cut'&&!own)continue;
    const score=(rank[e.kind]??0)+(own?1:0);
    if(score>=importance){best=e;importance=score;}
  }
  return best;
}
function drawActor(ctx,m,a,own,s,coords,direction){
  const [x,y]=coords??point(a.pos,m.w),cx=(x+.5)*s,cy=(y+.5)*s,r=s*(a.role==='viewer' ? .33 : .39);
  ctx.save();
  if(a.stunUntil>m.time)ctx.globalAlpha=.62;
  ctx.beginPath();
  if(a.team==='red'){ctx.moveTo(cx,cy-r*1.3);ctx.lineTo(cx+r*1.15,cy);ctx.lineTo(cx,cy+r*1.3);ctx.lineTo(cx-r*1.15,cy);ctx.closePath();}
  else ctx.arc(cx,cy,r,0,Math.PI*2);
  ctx.fillStyle=palette[a.team];ctx.fill();ctx.lineWidth=Math.max(1.1,s*.095);ctx.strokeStyle=palette.ink;ctx.stroke();
  if(own){ctx.beginPath();ctx.arc(cx,cy,r+s*.14,0,Math.PI*2);ctx.strokeStyle='#fff8e8';ctx.lineWidth=Math.max(1.4,s*.1);ctx.stroke();}
  if(m.defense?.carrier===a.id){
    ctx.strokeStyle='#aeffdb';ctx.lineWidth=Math.max(1.5,s*.09);ctx.strokeRect(cx-s*.56,cy-s*.56,s*1.12,s*1.12);
    ctx.fillStyle='#aeffdb';ctx.beginPath();ctx.moveTo(cx+s*.15,cy-s*.31);ctx.lineTo(cx-s*.19,cy+.05*s);
    ctx.lineTo(cx,cy+.05*s);ctx.lineTo(cx-s*.12,cy+s*.32);ctx.lineTo(cx+s*.22,cy-s*.06);ctx.lineTo(cx,cy-s*.06);ctx.closePath();
    ctx.strokeStyle=palette.ink;ctx.stroke();ctx.fill();
  }
  if(own&&direction&&direction!=='stop'){
    const angle={up:-Math.PI/2,down:Math.PI/2,left:Math.PI,right:0}[direction];
    ctx.save();ctx.translate(cx,cy);ctx.rotate(angle);
    ctx.beginPath();ctx.moveTo(s*.78,0);ctx.lineTo(s*.55,-s*.13);ctx.lineTo(s*.55,s*.13);ctx.closePath();
    ctx.lineWidth=Math.max(1,s*.065);ctx.strokeStyle=palette.ink;ctx.stroke();ctx.fillStyle='#fff7e5';ctx.fill();ctx.restore();
  }
  if(a.role==='viewer'&&s>=12){
    ctx.font='bold '+Math.min(15,Math.max(8,s*.51))+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=palette.ink;ctx.fillText(String(a.slot+1),cx,cy+.4,r*1.65);
  }else if(a.role==='nari'){
    ctx.fillStyle=palette.ink;ctx.beginPath();ctx.moveTo(cx,cy-r*.62);ctx.lineTo(cx+r*.44,cy);ctx.lineTo(cx,cy+r*.62);ctx.lineTo(cx-r*.44,cy);ctx.closePath();ctx.fill();
    if(a.task==='cover'&&a.stunUntil<=m.time&&m.actors.find(other=>other.role==='host')?.trail.includes(a.pos)){
      ctx.beginPath();ctx.moveTo(cx-s*.43,cy-s*.39);ctx.lineTo(cx+s*.43,cy-s*.39);ctx.lineTo(cx+s*.43,cy+s*.1);
      ctx.quadraticCurveTo(cx+s*.36,cy+s*.43,cx,cy+s*.58);ctx.quadraticCurveTo(cx-s*.36,cy+s*.43,cx-s*.43,cy+s*.1);
      ctx.closePath();ctx.strokeStyle='#d6ffec';ctx.lineWidth=Math.max(1.4,s*.08);ctx.stroke();
    }
  }
  ctx.restore();
}
function drawLabels(ctx,m,playerId,focused,s,marker,feedback){
  const actors=m.actors,local=actors.find(a=>a.id===playerId);
  const anchors=m.rulesVersion===2?[]:[{cell:m.goal,label:'거점 '+m.round,fg:palette.gold}];
  if(feedback)anchors.push(feedback);
  const add=(a,label)=>{if(a)anchors.push({cell:a.pos,label,fg:a.id===playerId?'#fff8e8':palette[a.team]});};
  if(local)add(local,m.defense?.carrier===local.id?'나 · 에너지 운반':local.role==='viewer'?'내 말':local.role==='host'?'요망 · 나':'나리');
  if(marker)anchors.push(marker);
  for(const a of actors){
    if(a.id===playerId)continue;
    if(a.role==='nari'||a.role==='host'||a.id===focused)add(a,m.defense?.carrier===a.id?'요망 · 운반 중':a.role==='nari'?'나리':a.role==='host'?'요망':a.name.slice(0,16));
  }
  const size=Math.max(10,Math.min(17,s*.55)),height=size+5,bounds=[];
  const locations=m.rulesVersion===2?m.relays.map(r=>r.pos):[m.goal];
  const marks=[...actors.map(a=>a.pos),...locations].map(c=>{const [x,y]=point(c,m.w);return {x:(x+.5)*s,y:(y+.5)*s,w:s*.78,h:s*.78};});
  const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+1&&Math.abs(a.y-b.y)<(a.h+b.h)/2+1;
  ctx.font='bold '+size+'px "Sebang Gothic 2","Malgun Gothic",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const a of anchors){
    const [x,y]=point(a.cell,m.w),cw=ctx.measureText(a.label).width+8,cx=(x+.5)*s,cy=(y+.5)*s,dy=(height+s)/2+2,dx=(cw+s)/2+2;
    const candidates=[[0,-dy],[0,dy],[dx,0],[-dx,0],[dx,-dy],[-dx,dy],[0,-dy-height],[0,dy+height],[0,-dy-2*height],[0,dy+2*height]].map(([ox,oy])=>({
      x:Math.max(cw/2,Math.min(m.w*s-cw/2,cx+ox)),y:Math.max(height/2,Math.min(m.h*s-height/2,cy+oy)),w:cw,h:height}));
    const rect=candidates.find(c=>!marks.some(b=>overlaps(c,b))&&!bounds.some(b=>overlaps(c,b)))??candidates.find(c=>!bounds.some(b=>overlaps(c,b)))??(a===marker&&marker.home?candidates[0]:null);
    if(!rect)continue;
    bounds.push(rect);ctx.fillStyle='#10202df2';ctx.fillRect(rect.x-cw/2,rect.y-height/2,cw,height);ctx.fillStyle=a.fg;ctx.fillText(a.label,rect.x,rect.y+.4);
  }
}

export function createTerritoryPlay(container,{sendInput,returnToLobby,getServerNow,playEvent}){
  const root=document.createElement('section');
  root.className='territory-live';
  root.innerHTML=`
    <header class="territory-scoreboard" aria-label="거점 점수">
      <div class="territory-team territory-blue"><div class="territory-team-copy"><span>AI 팀</span><small data-ui="charge" hidden></small></div><b data-ui="blue">0</b></div>
      <div class="territory-clock"><span data-ui="round"></span><time data-ui="clock" role="timer" aria-label="남은 시간"></time></div>
      <div class="territory-team territory-red"><b data-ui="red">0</b><div class="territory-team-copy"><span>시청자 팀</span><small data-ui="relays" hidden></small></div></div>
    </header>
    <div class="territory-field"><canvas aria-label="AI 팀와 시청자 팀의 땅, 열린 선, 현재 거점"></canvas></div>
    <span class="territory-announcement" data-ui="event" role="status"></span>
    <aside class="territory-brief">
      <div class="territory-mission"><span data-ui="side"></span><strong data-ui="mission"></strong><p data-ui="hint"></p></div>
      <div class="territory-partner"><span class="territory-nari" aria-hidden="true"></span><span>나리<strong data-ui="nari"></strong></span></div>
      <div class="territory-rounds" aria-label="거점별 승리 팀" data-ui="history"></div>
      <div data-ui="result" role="status"></div><button class="territory-return" data-ui="back" type="button" hidden>대기실로</button>
    </aside>
    <footer class="territory-inputs"><span class="territory-instructions">방향키 · WASD 이동</span>
      <div class="territory-pad" role="group" aria-label="이동 방향">
        <button type="button" data-direction="left" aria-label="왼쪽">←</button><button type="button" data-direction="up" aria-label="위">↑</button>
        <button type="button" data-direction="down" aria-label="아래">↓</button><button type="button" data-direction="right" aria-label="오른쪽">→</button>
      </div>
      <span data-ui="network" role="status"></span>
    </footer>`;
  container.replaceChildren(root);
  const ui=Object.fromEntries([...root.querySelectorAll('[data-ui]')].map(n=>[n.dataset.ui,n]));
  const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),field=root.querySelector('.territory-field');
  const padButtons=[...root.querySelectorAll('[data-direction]')],pressed=new Map();
  const abort=new AbortController(),on=(node,event,handler)=>node.addEventListener(event,handler,{signal:abort.signal});
  let match=null,matchId=null,playerId=null,seq=0,serverOffset=0,lastCommandAt=0,lastCommand='stop',destroyed=false,focused=null,historyKey='',geometry=null;
  let rotated=false,portrait=null,onScreen=null,marker=null,eventId=-1,frame=0,motionAt=0;
  const starts=new Map(),reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const terrain=document.createElement('canvas'),terrainCtx=terrain.getContext('2d');
  let terrainState=null;
  function player(){return match?.actors.find(a=>a.id===playerId&&!a.withdrawn);}
  function interactive(){return match&&player()&&(match.status==='playing'||match.status==='countdown')&&!document.querySelector('dialog[open]');}
  function render(){
    if(!match||!ctx)return;
    const box=field.getBoundingClientRect(),margin=box.width<500?5:14;
    const roomW=box.width-margin*2,roomH=box.height-margin*2;
    const turn=box.width<760&&Math.min(roomW/match.h,roomH/match.w)>Math.min(roomW/match.w,roomH/match.h)*1.12;
    if(turn!==rotated){release();rotated=turn;onScreen=null;starts.clear();}
    if(rotated&&!portrait)portrait=uprightPortrait(match);
    const oriented=rotated?portrait:match;
    if(!onScreen){onScreen={...oriented,actors:oriented.actors.filter(a=>!a.withdrawn)};marker=objectiveMarker(onScreen,onScreen.actors.find(a=>a.id===playerId));}
    const s=Math.min(roomW/onScreen.w,roomH/onScreen.h);
    if(s<=1)return;
    const w=Math.floor(s*onScreen.w),h=Math.floor(s*onScreen.h),pixelRatio=Math.min(2,window.devicePixelRatio||1);
    const bw=Math.round(w*pixelRatio),bh=Math.round(h*pixelRatio);
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    canvas.style.width=w+'px';canvas.style.height=h+'px';
    ctx.setTransform(bw/(s*onScreen.w),0,0,bh/(s*onScreen.h),0,0);
    geometry={w,h};
    if(terrainState!==onScreen||terrain.width!==bw||terrain.height!==bh){
      terrain.width=bw;terrain.height=bh;
      terrainCtx.setTransform(bw/(s*onScreen.w),0,0,bh/(s*onScreen.h),0,0);
      drawLand(terrainCtx,onScreen,s);terrainState=onScreen;
    }
    ctx.drawImage(terrain,0,0,s*onScreen.w,s*onScreen.h);
    const ordered=onScreen.actors.filter(a=>a.id!==playerId).sort((a,b)=>(a.role==='viewer'?0:1)-(b.role==='viewer'?0:1));
    const self=onScreen.actors.find(a=>a.id===playerId);
    if(self)ordered.push(self);
    for(const a of ordered)drawTrail(ctx,onScreen,a,a.id===playerId,s);
    if(onScreen.rulesVersion===2){
      for(const r of onScreen.relays)drawRelay(ctx,onScreen,r,s);
      drawMarker(ctx,onScreen,marker,s);
    }else drawGoal(ctx,onScreen,s);
    const blend=reducedMotion.matches?1:Math.min(1,(performance.now()-motionAt)/80);
    for(const a of ordered){
      const prior=starts.get(a.id);
      let coords;
      if(prior!==undefined&&blend<1){
        const oldPos=rotated?(prior%match.w)*match.h+match.h-1-Math.floor(prior/match.w):prior;
        const [ox,oy]=point(oldPos,onScreen.w),[nx,ny]=point(a.pos,onScreen.w);
        coords=[ox+(nx-ox)*blend,oy+(ny-oy)*blend];
      }
      drawActor(ctx,onScreen,a,a.id===playerId,s,coords,heldDirection());
    }
    if(onScreen.rulesVersion===2){
      // A runner may cross a relay. Keep its letter visible while the large symbol is occupied.
      for(const relay of onScreen.relays)if(ordered.some(a=>a.pos===relay.pos)){
        const [rx,ry]=point(relay.pos,onScreen.w);
        ctx.font='bold '+Math.max(9,s*.45)+'px sans-serif';ctx.textAlign='right';ctx.textBaseline='top';
        ctx.strokeStyle=palette.ink;ctx.lineWidth=3;ctx.strokeText(relay.id,(rx+1.03)*s,(ry-.17)*s);
        ctx.fillStyle=relay.lit?palette.red:palette.gold;ctx.fillText(relay.id,(rx+1.03)*s,(ry-.17)*s);
      }
    }
    const event=currentEvent(onScreen,playerId,nowServer()),feedback=event&&eventFeedback(onScreen,event);
    if(feedback){
      const [x,y]=point(feedback.cell,onScreen.w),cx=(x+.5)*s,cy=(y+.5)*s;
      ctx.font='bold '+Math.max(12,s*.85)+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.strokeStyle=palette.ink;ctx.lineWidth=3;ctx.strokeText(feedback.symbol,cx,cy);ctx.fillStyle=feedback.fg;ctx.fillText(feedback.symbol,cx,cy);
    }
    drawLabels(ctx,onScreen,playerId,focused,s,marker,feedback);
    if(blend<1&&starts.size&&!frame)frame=requestAnimationFrame(()=>{frame=0;render();});
  }
  function nowServer(){const now=performance.now();return getServerNow?.(now)??now+serverOffset;}
  function updateClock(){if(match)text(ui.clock,match.status==='finished'?'종료':clock(match.phaseEndsAt-nowServer()));}
  function guidance(){
    const me=player(),attack=me?.team==='red',nari=match.actors.find(a=>a.role==='nari'),round=match.round;
    const v2=match.rulesVersion===2,lit=v2?match.relays.filter(r=>r.lit).length:0;
    root.dataset.side=attack?'red':'blue';root.dataset.phase=match.status;root.dataset.rules=v2?'2':'1';
    ui.charge.hidden=ui.relays.hidden=!v2;
    if(v2){
      text(ui.charge,'회수 '+match.defense.banks+'/'+match.defense.needed);
      text(ui.relays,'점등 '+lit+'/'+match.relays.length);
      canvas.setAttribute('aria-label','중계기 '+match.relays.map(r=>r.id+(r.lit?' 점등':' 미점등')).join(', ')+(match.defense.carrier?' · 요망이 에너지를 운반 중입니다.':''));
    }else{
      canvas.setAttribute('aria-label','AI 팀와 시청자 팀의 땅, 열린 선, 현재 거점');
    }
    text(ui.round,(v2?'라운드 ':'거점 ')+round+' / '+match.roundCount);text(ui.blue,String(match.points.blue));text(ui.red,String(match.points.red));updateClock();
    text(ui.nari,nari?.stunUntil>match.time?'재정비 중':nariTasks[nari?.task]??'거점 수비');
    text(ui.side,me?(attack?'시청자 팀 · 공격':'AI 팀 · 수비'):'관전');
    let title=attack?'거점 점령':'거점 수비',hint=attack?'거점을 감싸거나 지나간 뒤 산호색 땅으로 돌아오세요.':'열린 상대 선을 끊어 시간이 끝날 때까지 거점을 지켜 주세요.';
    if(!attack&&nari?.task==='cover')hint='나리가 밟은 내 선 한 칸은 보호됩니다. 상대의 열린 선을 끊어 주세요.';
    if(match.status==='countdown')title='거점 '+round+' 준비';
    if(v2){
      const carrying=match.defense.carrier;
      if(attack){
        title=carrying?'에너지 운반 차단':'중계기 포위';
        hint=carrying?'요망의 열린 선을 끊어 에너지 회수를 막으세요.':'A와 B를 선 안에 감싸고 산호색 땅으로 돌아오세요. 둘 다 켜면 승리합니다.';
        if(!carrying&&lit===1)hint='남은 '+match.relays.find(r=>!r.lit).id+'를 선 안에 감싸고 산호색 땅으로 돌아오세요.';
      }else{
        title=carrying?'기지로 복귀':'상대 선 차단';
        hint=carrying?'선이 끊기기 전에 초록색 귀환선을 넘어 기지로 돌아오세요.':'우리 땅 밖에서 상대 선을 끊고 기지로 돌아오세요. 두 번 회수하거나 시간까지 지키면 승리합니다.';
      }
    }
    if(match.status==='break'){
      const last=match.history.at(-1);title=last?.team==='red'?(v2?'중계기 점등 성공':'시청자 팀 점령'):last?.reason==='banked'?'에너지 회수 성공':'듀오 수비 성공';hint=v2?'다음 라운드를 준비합니다.':'다음 거점에서 경기를 이어갑니다.';
    }
    if(match.status==='finished'){title=(teamNames[match.winner]??'')+' 승리';hint=v2?'세 라운드의 공방이 끝났습니다.':'세 거점의 공방이 끝났습니다.';}
    text(ui.mission,title);text(ui.hint,hint);
    const signature=JSON.stringify([match.history,match.roundCount]);
    if(historyKey!==signature){
      historyKey=signature;
      ui.history.replaceChildren(...Array.from({length:match.roundCount},(_,idx)=>{
        const result=match.history.find(x=>x.round===idx+1),el=document.createElement('span');
        el.className='territory-round';el.dataset.team=result?.team??'pending';
        const name=result?teamNames[result.team]:'미결정';
        el.textContent=(v2?'라운드 ':'거점 ')+(idx+1);el.setAttribute('aria-label',el.textContent+' · '+name);el.title=name;return el;
      }));
    }
    const last=match.history.at(-1),scorer=match.actors.find(a=>a.id===last?.scorer);
    const result=last?.reason==='banked'?'요망이 에너지를 두 번 회수했습니다.':last?.team==='red'&&scorer?scorer.name+(v2?' 님이 마지막 중계기를 켰습니다.':' 님이 거점을 점령했습니다.'):'요망과 나리가 거점을 지켰습니다.';
    text(ui.result,match.status==='break'||match.status==='finished'?result:'');
    ui.back.hidden=match.status!=='finished';for(const b of padButtons)b.disabled=!interactive();
  }
  function heldDirection(){return [...pressed.values()].at(-1)??'stop';}
  let transfer=Promise.resolve();
  function send(direction){
    if(!match||!player()||destroyed)return;
    lastCommand=direction;lastCommandAt=performance.now();
    const thisMatch=matchId,thisRound=match.round,next=++seq,at=lastCommandAt,worldDirection=rotated?portraitControls[direction]:direction;
    // Order direction and release packets on mobile networks; discard superseded, stale inputs.
    transfer=transfer.then(async()=>{
      if(destroyed||thisMatch!==matchId||thisRound!==match?.round||!['countdown','playing'].includes(match.status))return;
      if(seq>next&&performance.now()-at>450)return;
      const result=await sendInput({seq:next,direction:worldDirection,round:thisRound});
      if(destroyed||matchId!==thisMatch||match?.round!==thisRound||seq!==next)return;
      if(result===false)throw Error();
      text(ui.network,'');
    }).catch(()=>{
      if(!destroyed&&matchId===thisMatch&&match?.round===thisRound&&seq===next&&interactive()){
        text(ui.network,'입력을 전송하지 못했습니다.');
        if(direction==='stop')lastCommand='retry-stop';
      }
    });
  }
  function syncInput(){
    const direction=heldDirection();
    for(const b of padButtons)b.classList.toggle('held',direction===b.dataset.direction);
    if(interactive()&&direction!==lastCommand)send(direction);
    if(match)render();
  }
  function release(){
    const moving=heldDirection()!=='stop'||lastCommand!=='stop';
    pressed.clear();for(const b of padButtons)b.classList.remove('held');
    if(moving&&match&&(match.status==='playing'||match.status==='countdown'))send('stop');
  }
  on(window,'keydown',event=>{
    const dir=keys[event.code];
    if(!dir||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||inputTarget(event.target)||!interactive())return;
    event.preventDefault();if(!event.repeat){pressed.set(event.code,dir);syncInput();}
  });
  on(window,'keyup',event=>{if(pressed.delete(event.code))syncInput();});
  on(window,'blur',release);on(document,'visibilitychange',()=>{if(document.hidden)release();});
  on(document,'focusin',event=>{if(inputTarget(event.target)&&!root.contains(event.target))release();});
  for(const b of padButtons){
    on(b,'pointerdown',e=>{if(!interactive()||e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);pressed.set(e.pointerId,b.dataset.direction);syncInput();});
    on(b,'lostpointercapture',e=>{if(pressed.delete(e.pointerId))syncInput();});
    on(b,'click',e=>{if(e.detail===0&&interactive()){send(b.dataset.direction);send('stop');}});
  }
  function inspect(event){
    if(!geometry||!onScreen)return;
    const rect=canvas.getBoundingClientRect(),cell=Math.floor((event.clientX-rect.left)*onScreen.w/rect.width)+Math.floor((event.clientY-rect.top)*onScreen.h/rect.height)*onScreen.w;
    const hit=onScreen.actors.find(a=>a.pos===cell&&a.role==='viewer');
    if(focused!==hit?.id){focused=hit?.id;render();}
  }
  on(canvas,'pointermove',inspect);on(canvas,'pointerdown',inspect);on(canvas,'pointerleave',()=>{if(focused){focused=null;render();}});
  on(ui.back,'click',()=>returnToLobby());
  const resize=new ResizeObserver(render);resize.observe(field);
  const timer=setInterval(()=>{
    updateClock();
    if(!interactive()){if(pressed.size)release();return;}
    if(performance.now()-lastCommandAt>=450&&(heldDirection()!=='stop'||lastCommand==='retry-stop'))send(heldDirection());
  },100);
  return {
    receive(room,id){
      if(destroyed||!room.match?.actors)return;
      const incoming=room.match,changed=matchId!==room.matchId;
      if(changed||match?.round!==incoming.round||match?.status==='playing'&&incoming.status!=='playing'){
        pressed.clear();lastCommand='stop';for(const b of padButtons)b.classList.remove('held');text(ui.network,'');
      }
      if(changed){seq=0;focused=null;historyKey='';}
      if(changed||match?.time!==incoming.time){
        starts.clear();motionAt=performance.now();
        if(!changed&&!reducedMotion.matches&&match.status==='playing'&&incoming.status==='playing'&&match.round===incoming.round&&incoming.time>match.time&&incoming.time-match.time<=incoming.tickMs*2){
          for(const a of incoming.actors){
            const former=match.actors.find(actor=>actor.id===a.id);
            if(!former||former.pos===a.pos||former.stunUntil!==a.stunUntil||a.stunUntil>incoming.time)continue;
            const [x,y]=point(a.pos,incoming.w),[oldX,oldY]=point(former.pos,incoming.w);
            if((x===oldX||y===oldY)&&Math.abs(x-oldX)+Math.abs(y-oldY)<=2)starts.set(a.id,former.pos);
          }
        }
      }
      match=incoming;portrait=null;onScreen=null;matchId=room.matchId;playerId=id;seq=Math.max(seq,player()?.seq??0);
      serverOffset=(room.serverTime??match.time)-performance.now();
      if(changed)text(ui.event,'');
      const latest=currentEvent(match,id,nowServer(),eventId,true);
      if(!changed&&latest){text(ui.event,eventFeedback(match,latest)?.label??'');playEvent?.(latest);}
      eventId=match.events?.at(-1)?.id??(changed?-1:eventId);
      guidance();render();
    },
    destroy(){if(destroyed)return;destroyed=true;abort.abort();resize.disconnect();clearInterval(timer);cancelAnimationFrame(frame);pressed.clear();root.remove();}
  };
}
