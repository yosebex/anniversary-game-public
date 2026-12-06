(function(root){
 'use strict';
 const colors=['#c4f378','#6cddc4','#b6a0ff','#f3d1a3','#7fb7ff','#e7a4d3','#dfe897','#89cac9','#b5c5fa','#ffc1d7'];
 function draw(ctx,g){
  const ps=g.track.points,T=root.ArenaLab.racingTrack,car=g.cars[0];
  const text=(s,x,y,size=12,color='#a9bf9f',align='left')=>{ctx.font=`600 ${size}px "Noto Sans KR",sans-serif`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(s,x,y);};
  const path=()=>{ctx.beginPath();ps.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();};
  ctx.fillStyle='#111d16';ctx.fillRect(0,0,960,540);
  for(let y=30;y<500;y+=24)for(let x=30;x<940;x+=24){ctx.fillStyle=(x+y)%3?'#c4f37805':'#c4f37809';ctx.fillRect(x,y,2,2);}
  // Track edge, alternating kerbs, tarmac and subtle racing-line marks.
  ctx.lineJoin='round';ctx.lineCap='round';path();ctx.lineWidth=g.track.width+16;ctx.strokeStyle='#07110c';ctx.stroke();path();ctx.lineWidth=g.track.width+6;ctx.strokeStyle='#c4f37888';ctx.stroke();ctx.setLineDash([17,17]);path();ctx.strokeStyle='#e7e8c6';ctx.stroke();ctx.setLineDash([]);path();ctx.lineWidth=g.track.width-2;ctx.strokeStyle='#2b3631';ctx.stroke();ctx.setLineDash([11,18]);path();ctx.lineWidth=1;ctx.strokeStyle='#b5c2b12e';ctx.stroke();ctx.setLineDash([]);
  const start=T.pointAt(g.track,0);ctx.save();ctx.translate(start.x,start.y);ctx.rotate(start.heading);for(let y=-30;y<30;y+=7.5)for(let x=-7.5;x<7.5;x+=7.5){ctx.fillStyle=(Math.round(y/7.5)+Math.round(x/7.5))%2?'#d8e5cd':'#1c2920';ctx.fillRect(x,y,7.5,7.5);}ctx.restore();
  for(let i=1;i<=4;i++){const p=T.pointAt(g.track,g.track.length*i/4);ctx.beginPath();ctx.moveTo(p.x+p.ty*24,p.y-p.tx*24);ctx.lineTo(p.x-p.ty*24,p.y+p.tx*24);ctx.lineWidth=1;ctx.strokeStyle='#c4f37822';ctx.stroke();}
  text('Y4 / MIDNIGHT CIRCUIT',248,182,11,'#82967d');text('ONE BOSS.',250,213,24,'#b2c3aa');text('OUR FINISH LINE.',250,240,16,'#6e8567');
  text('START / FINISH →',254,55,10,'#c4f378');
  const upcoming=T.pointAt(g.track,(car.gates+1)*g.gateStep);if(g.status==='running'&&g.time>=g.countdown){ctx.beginPath();ctx.arc(upcoming.x,upcoming.y,7,0,Math.PI*2);ctx.strokeStyle='#c4f37888';ctx.lineWidth=1;ctx.stroke();}
  for(const e of g.effects){const p=g.cars.find(c=>c.id===e.id),q=g.ai,t=(g.time-e.at)/800;ctx.globalAlpha=1-t;ctx.strokeStyle=colors[e.id];ctx.lineWidth=2;ctx.setLineDash([7,9]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(q.x,q.y,15+t*55,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;}
  // Ghost allies never push a driver off the road.
  for(const c of [...g.cars.filter(c=>c.id!==0),car]){const ai=c.id==='ai',color=ai?'#ff9363':colors[c.id];ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.heading);ctx.globalAlpha=c.id===0||ai?1:.78;
   if(c.id===0){ctx.beginPath();ctx.arc(0,0,17,0,Math.PI*2);ctx.fillStyle='#c4f37819';ctx.fill();ctx.strokeStyle='#c4f37899';ctx.lineWidth=1;ctx.stroke();}
   ctx.fillStyle='#060e09';ctx.fillRect(-9,-9,7,4);ctx.fillRect(5,-9,6,4);ctx.fillRect(-9,5,7,4);ctx.fillRect(5,5,6,4);ctx.fillStyle=color;ctx.fillRect(-12,-6.5,24,13);ctx.fillStyle=ai?'#48281b':'#233b24';ctx.fillRect(-2,-5,7,10);ctx.fillStyle='#e5edda';ctx.fillRect(8,-5,3,3);ctx.fillRect(8,2,3,3);ctx.fillStyle='#c4543b';ctx.fillRect(-12,-5,2,3);ctx.fillRect(-12,2,2,3);ctx.restore();
   if(ai&&g.time<g.immuneUntil){ctx.beginPath();ctx.arc(c.x,c.y,22,0,Math.PI*2);ctx.strokeStyle=g.time<g.slowUntil?'#ff9363':'#ff936366';ctx.lineWidth=2;ctx.stroke();}
   text(ai?'AI':c.id===0?'YOU':String(c.id+1),c.x,c.y-21,ai||!c.id?12:10,color,'center');
  }
  ctx.fillStyle='#101b14ed';ctx.fillRect(625,471,298,52);ctx.strokeStyle='#3a5133';ctx.lineWidth=1;ctx.strokeRect(625,471,298,52);text('SPEED',638,490,9);text(String(Math.round(car.speed)),638,514,22,'#c4f378');text('LAP '+Math.min(3,Math.floor(car.gates/g.track.gates)+1)+' / 3',719,501,15,'#e5edda');text(g.rank().findIndex(c=>c.id===0)+1+' / '+g.cars.length+'위',905,501,15,'#c4f378','right');
  text('아군 충돌 없음 · 코너에서 감속 · R 코스 복귀',30,513,11,'#8ca183');
  if(g.status==='running'&&g.time<g.countdown){ctx.fillStyle='#0b160fc9';ctx.fillRect(0,0,960,540);text(String(Math.ceil((g.countdown-g.time)/1000)),480,270,80,'#c4f378','center');text('위쪽 키로 가속을 준비해.',480,312,17,'#d6e6cd','center');}
  else if(g.status==='running'&&g.time<car.resetUntil){text('코스로 복귀 · 1초 재정비',480,285,22,'#ffb07e','center');}
 }
 root.ArenaRaceView={draw};
})(globalThis);
