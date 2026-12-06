import {courseLength,courseHalfWidth,countdownMs,gates,positionAt,roadCenter,roadLevel,simulateHeat} from './marble-course.mjs';

const sports={word:'끝말잇기',tetris:'블록 배틀',fps:'FPS',rhythm:'리듬게임',racing:'레이싱'};
const colors=['#ff8177','#64d9ea','#ffe075','#bca2ff','#86e9a5','#ff9bca','#80abff','#ffc18a','#c7df76','#d3bfff'];
let currentClose;

function el(tag,label,className){
  const node=document.createElement(tag);
  if(label)node.textContent=label;
  if(className)node.className=className;
  return node;
}

function drawCourse(canvas,rows,elapsed){
  const box=canvas.getBoundingClientRect(),w=box.width,h=box.height;
  if(!w||!h)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  const width=Math.round(w*ratio),height=Math.round(h*ratio);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.setTransform(ratio,0,0,ratio,0,0);
  const pack=rows.map(row=>({row,at:positionAt(row,elapsed)})).sort((a,b)=>b.at[0]-a.at[0]);
  const middle=pack[Math.floor(pack.length/2)].at[0];
  const camera=Math.min(courseLength-14,middle-(w<h?16:11));
  const focal=Math.min(w*.85,h*1.18),yaw=(roadCenter(camera+14)-roadCenter(camera))/14;
  const norm=Math.sqrt(1+yaw*yaw),eyeX=roadCenter(camera),eyeY=roadLevel(camera)+4.6;
  function project(x,y,d){
    const xx=x+roadCenter(d)-eyeX,zz=d-camera,dy=roadLevel(d)+y-eyeY;
    const depth=(zz+xx*yaw)/norm;
    const z=Math.max(.4,depth-dy*.17);
    return {x:w/2+(xx-zz*yaw)/norm*focal/z,y:h*.44-(dy+depth*.17)*focal/z,k:focal/z};
  }
  function poly(points,fill){
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
    for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  }
  function band(s,e,left,right,color,y=0){
    poly([project(left,y,s),project(right,y,s),project(right,y,e),project(left,y,e)],color);
  }
  const sky=ctx.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#282343');sky.addColorStop(.44,'#946b9c');sky.addColorStop(.72,'#f1aaa9');sky.addColorStop(1,'#4b4267');
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#ffe0b7';ctx.beginPath();ctx.arc(w*.79,h*.22,h*.11,0,2*Math.PI);ctx.fill();
  for(let ridge=0;ridge<2;ridge++){
    const points=[{x:0,y:h}];
    for(let i=0;i<=48;i++){
      const phase=i*.48+camera*.003+ridge*3;
      points.push({x:w*i/48,y:h*(.40+.042*Math.sin(phase)+.023*Math.cos(phase*1.9)+ridge*.045)});
    }
    points.push({x:w,y:h});poly(points,ridge?'#443755':'#665378');
  }
  const rail=courseHalfWidth,near=Math.max(-17,Math.floor((camera+1)/2)*2);
  for(let s=Math.min(courseLength+14,Math.floor((camera+118)/2)*2);s>=near;s-=2){
    const e=s+2,alt=Math.floor(s/6)%2===0;
    band(s,e,-rail-.33,rail+.33,alt?'#53566a':'#494e63');
    band(s,e,-rail,rail,alt?'#a7a5b5':'#a09fae');
    band(s,e,-rail+.22,-rail+.29,'#dce3ee');
    band(s,e,rail-.29,rail-.22,'#dce3ee');
    for(const side of [-1,1]){
      const r=side*rail;
      poly([project(r,0,s),project(r,.32,s),project(r,.32,e),project(r,0,e)],alt?'#614069':'#503e68');
      band(s,e,r-.105,r+.105,alt?'#ffb3a6':'#98e0e1',.32);
    }
    if(s===courseLength||s===0){
      for(let j=0;j<16;j++)for(let line=0;line<2;line++){
        const left=(j/16*2-1)*rail;
        band(s+line*.40,s+(line+1)*.40,left,left+2*rail/16,(line+j)%2?'#313449':'#fff3d4',.015);
      }
    }
  }
  const objects=[];
  for(const gate of gates){
    if(gate.distance<camera+1||gate.distance>camera+95)continue;
    for(const x of gate.pillars)objects.push({d:gate.distance,post:x});
  }
  for(const racer of pack)objects.push({d:racer.at[0],racer});
  const labels=[];
  for(const object of objects.sort((a,b)=>b.d-a.d)){
    if(object.d<camera+1)continue;
    if(!object.racer){
      const foot=project(object.post,.05,object.d),top=project(object.post,.75,object.d);
      const r=top.k*.37;
      ctx.fillStyle='#454058';ctx.fillRect(top.x-r,top.y,2*r,Math.max(1,foot.y-top.y));
      ctx.fillStyle='#ffb47e';ctx.beginPath();ctx.ellipse(top.x,top.y,r,r*.46,0,0,2*Math.PI);ctx.fill();
      continue;
    }
    const {at,row}=object.racer,ground=project(at[1],.025,at[0]),p=project(at[1],.40+at[2],at[0]),r=p.k*.4;
    ctx.fillStyle='#25203666';ctx.beginPath();ctx.ellipse(ground.x,ground.y,r*1.12,r*.36,0,0,2*Math.PI);ctx.fill();
    const shine=ctx.createRadialGradient(p.x-r*.36,p.y-r*.41,0,p.x,p.y,r);
    shine.addColorStop(0,'#ffffff');shine.addColorStop(.27,row.color);shine.addColorStop(.75,row.color);shine.addColorStop(1,'#34334b');
    ctx.fillStyle=shine;ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.fill();
    const angle=at[0]*1.85+row.slot;
    ctx.beginPath();ctx.ellipse(p.x,p.y,r*.84,Math.max(.4,r*.15),angle,0,Math.PI*1.72);
    ctx.strokeStyle='#ffffff80';ctx.lineWidth=Math.max(1,r*.095);ctx.stroke();
    labels.push({p,r,row});
  }
  // Put a name where it is legible; the standings below remain visible when the pack is tight.
  ctx.font='bold '+Math.round(w<550?12:14)+'px system-ui,sans-serif';ctx.textBaseline='middle';ctx.textAlign='center';
  const placed=[];
  for(const {p,r,row} of labels.reverse()){
    const half=ctx.measureText(row.name).width/2+6,x=Math.min(w-half,Math.max(half,p.x));
    let y=p.y-r-12;
    for(let attempt=0;attempt<3&&placed.some(b=>Math.abs(y-b.y)<18&&Math.abs(x-b.x)<half+b.half);attempt++)y-=18;
    if(y<15||placed.some(b=>Math.abs(y-b.y)<18&&Math.abs(x-b.x)<half+b.half))continue;
    placed.push({x,y,half});
    ctx.fillStyle='#1b2034dc';ctx.fillRect(x-half,y-8.5,half*2,17);
    ctx.fillStyle='#fff';ctx.fillText(row.name,x,y);
  }
}

export function openMarbleRace(award,{snapshotAgeMs=0,refreshAward}={}){
  if(!award?.race||award.race.version!==1||!award.candidates.length)return;
  currentClose?.();
  const cssUrl=new URL('./marble-race.css',import.meta.url).href;
  if(!Array.from(document.styleSheets).some(sheet=>sheet.href===cssUrl)){
    const link=el('link');link.rel='stylesheet';link.href=cssUrl;document.head.append(link);
  }
  const names=new Map(award.candidates.map(row=>[row.id,row.name]));
  const rows=simulateHeat([...names.keys()],award.race.seed,true).map(row=>({...row,name:names.get(row.id),color:colors[row.slot%colors.length]}));
  if(award.race.arrivals){
    const official=new Map(award.race.arrivals.map((row,index)=>[row.id,index]));
    rows.sort((a,b)=>official.get(a.id)-official.get(b.id));
  }else rows.sort((a,b)=>a.finishMs-b.finishMs||a.slot-b.slot);

  const dialog=el('dialog',null,'marble-dialog'),head=el('header',null,'marble-header'),titles=el('div');
  const title=el('h2','인류의 반격상 · 구슬 레이스');title.id='marble-race-heading';
  dialog.setAttribute('aria-labelledby',title.id);
  titles.append(title,el('p',(sports[award.game]??award.game)+' · 후보 '+rows.length+'명 · 결승선 통과 순 5명 수상'));
  const close=el('button','닫기');close.type='button';close.onclick=()=>dialog.close();
  head.append(titles,close);
  const stage=el('div',null,'marble-stage'),canvas=el('canvas');
  canvas.setAttribute('aria-label','인류의 반격상 구슬 경주 트랙');
  const timer=el('span',null,'marble-timer'),signal=el('div',null,'marble-signal');
  signal.setAttribute('aria-hidden','true');stage.append(canvas,timer,signal);
  const footer=el('footer',null,'marble-footer'),standings=el('div',null,'marble-standings');
  const subtitle=el('h3','현재 선두'),list=el('ol'),replay=el('button','다시 보기');
  subtitle.setAttribute('aria-live','polite');
  replay.type='button';replay.hidden=true;
  standings.append(subtitle,list);footer.append(standings,replay);dialog.append(head,stage,footer);document.body.append(dialog);
  let origin=performance.now()-(award.serverNow+Math.max(0,snapshotAgeMs)-award.race.startedAt-countdownMs);
  let frame=0,lastFrame=-Infinity,lastList=-Infinity,lastNames='',lastSignal='',lastClock='';
  let officialWinners=award.phase==='finished'?award.winners.map(row=>row.id):null,readOfficial=false;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function paint(force=false){
    const now=performance.now(),elapsed=now-origin,end=award.race.endsAt-award.race.startedAt-countdownMs;
    const done=elapsed>=end;
    if(force||now-lastFrame>(reduced?350:24)){
      drawCourse(canvas,rows,Math.min(end+1000,elapsed));
      const nextSignal=elapsed<0?String(Math.max(1,Math.ceil(-elapsed/1000))):elapsed<650?'출발':'';
      if(lastSignal!==nextSignal){lastSignal=nextSignal;signal.textContent=nextSignal;}
      const clock=(Math.max(0,Math.min(end,elapsed))/1000).toFixed(1)+'초';
      if(lastClock!==clock){lastClock=clock;timer.textContent=clock;}
      lastFrame=now;
    }
    if(force||done||now-lastList>220){
      if(done&&!officialWinners&&!readOfficial&&refreshAward){
        readOfficial=true;
        Promise.resolve().then(()=>refreshAward()).then(final=>{
          if(final?.matchId!==award.matchId||final.phase!=='finished'||!dialog.open)return;
          officialWinners=final.winners.map(row=>row.id);
          redraw();
        }).catch(()=>{});
      }
      const ranked=done?(officialWinners?rows.filter(row=>officialWinners.includes(row.id)):rows):rows.map(row=>({row,d:positionAt(row,elapsed)[0]}))
        .sort((a,b)=>b.d-a.d||a.row.slot-b.row.slot).map(entry=>entry.row);
      const heading=done?(officialWinners?'인류의 반격상 수상자':'결승선 통과 순위'):'현재 선두';
      const signature=ranked.slice(0,5).map(row=>row.id).join('|')+heading;
      if(lastNames!==signature){
        lastNames=signature;subtitle.textContent=heading;
        list.replaceChildren(...ranked.slice(0,5).map((row,i)=>{
          const item=el('li'),dot=el('i');dot.style.setProperty('--ball',row.color);
          item.append(el('b',String(i+1)),dot,el('span',row.name));return item;
        }));
      }
      lastList=now;replay.hidden=!done;
    }
    if(!done)frame=requestAnimationFrame(()=>paint());
  }
  function redraw(){cancelAnimationFrame(frame);paint(true);}
  replay.onclick=()=>{origin=performance.now()+countdownMs;redraw();};
  const observer=new ResizeObserver(redraw);
  currentClose=()=>{if(dialog.open)dialog.close();};
  dialog.addEventListener('close',()=>{
    observer.disconnect();cancelAnimationFrame(frame);dialog.remove();
    if(!document.querySelector('.marble-dialog[open]'))currentClose=null;
  },{once:true});
  dialog.showModal();observer.observe(canvas);paint(true);
}
