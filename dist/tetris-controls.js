(() => {
 'use strict';
 function bindBoard(canvas,send){
  // Only the player's well consumes touch gestures. The surrounding UI can still scroll.
  canvas.style.touchAction='none';
  canvas.addEventListener('contextmenu',event=>event.preventDefault());
  let gesture=null;
  canvas.addEventListener('pointerdown',event=>{
   if(event.pointerType==='mouse')return;
   if(!event.isPrimary){gesture=null;return;}
   const cell=Math.max(14,Math.min(32,canvas.getBoundingClientRect().width/10));
   gesture={id:event.pointerId,x:event.clientX,y:event.clientY,at:event.timeStamp,cell,axis:'',movedX:0,soft:0};
   canvas.setPointerCapture(event.pointerId);
  });
  function read(event,released){
   const g=gesture;
   if(!g||event.pointerId!==g.id)return;
   const dx=event.clientX-g.x,dy=event.clientY-g.y,elapsed=Math.max(1,event.timeStamp-g.at);
   const slop=Math.max(9,g.cell*.5);
   if(!g.axis&&Math.max(Math.abs(dx),Math.abs(dy))>=slop)
    g.axis=Math.abs(dx)>Math.abs(dy)?'horizontal':dy<0?'up':'down';
   if(g.axis==='horizontal'){
    const distance=dx-g.movedX;
    const steps=Math.trunc(distance/g.cell);
    for(let i=0;i<Math.min(10,Math.abs(steps));i++)send(steps>0?'right':'left');
    g.movedX+=steps*g.cell;
    if(released&&!g.movedX&&Math.abs(dx)>=slop)send(dx>0?'right':'left');
   }else if(g.axis==='down'){
    const flick=dy>=Math.max(35,g.cell*2)&&dy/elapsed>=.55;
    if(released&&flick&&!g.soft)send('drop');
    else if(!flick&&(released||elapsed>=110)){
     const target=dy>=slop?Math.max(1,Math.min(20,Math.floor(dy/g.cell))):0;
     while(g.soft<target){send('down');g.soft++;}
    }
   }else if(released){
    if(g.axis==='up'&&dy<=-slop)send('hold');
    if(!g.axis&&elapsed<450)send('cw');
   }
   if(released)gesture=null;
  }
  canvas.addEventListener('pointermove',event=>read(event,false));
  canvas.addEventListener('pointerup',event=>read(event,true));
  for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{
   if(gesture?.id===event.pointerId)gesture=null;
  });
 }

 function play(cue,delay=0){
  if(!['drop','cw','ccw','hold','attack','hit','danger','ally-out','enemy-out'].includes(cue))return;
  const bus=ArenaAudio.effectsBus();
  if(!bus)return;
  const {context,output}=bus,now=context.currentTime+delay;
  function tone(type,pitch,endPitch,offset,length,level){
   const oscillator=context.createOscillator(),envelope=context.createGain();
   const start=now+offset,end=start+length;
   oscillator.type=type;
   oscillator.frequency.setValueAtTime(pitch,start);
   oscillator.frequency.exponentialRampToValueAtTime(endPitch,end);
   envelope.gain.setValueAtTime(.0001,start);
   envelope.gain.exponentialRampToValueAtTime(level,start+.003);
   envelope.gain.exponentialRampToValueAtTime(.0001,end);
   oscillator.connect(envelope);envelope.connect(output);
   oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
   oscillator.start(start);oscillator.stop(end);
  }
  switch(cue){
   case 'drop':
    tone('sine',170,43,0,.14,.37);
    tone('triangle',700,120,0,.035,.15);
    break;
   case 'cw':case 'ccw':
    for(let i=0;i<3;i++)tone('square',990-i*145,340,i*.012,.009,.059);
    break;
   case 'hold':
    tone('sine',523,523,0,.07,.18);tone('sine',784,784,.045,.095,.15);
    break;
   case 'attack':
    tone('triangle',330,880,0,.12,.2);tone('triangle',660,1175,.065,.11,.14);
    break;
   case 'hit':
    tone('sawtooth',215,64,0,.15,.14);tone('sine',114,42,.045,.16,.23);
    break;
   case 'danger':
    tone('triangle',698,659,0,.13,.22);tone('triangle',698,659,.19,.16,.22);
    break;
   case 'ally-out':
    tone('triangle',330,311,0,.11,.25);
    tone('triangle',247,233,.09,.13,.26);
    tone('triangle',196,175,.19,.20,.27);
    tone('sine',98,87,.19,.20,.19);
    break;
   case 'enemy-out':
    tone('sine',659,659,0,.10,.30);
    tone('sine',988,988,.08,.18,.32);
    tone('triangle',1976,1976,.08,.07,.09);
    break;
  }
 }
 let last=null;
 function observeBoard(match,stats,height,dead){
  const danger=!dead&&height>=BlockArena.HEIGHT_DANGER;
  if(last?.match===match){
   if(stats.sent>last.sent)play('attack');
   if(stats.received>last.received)play('hit');
   if(danger&&!last.danger)play('danger');
  }
  last={match,sent:stats.sent,received:stats.received,danger};
 }
 let eliminations=null;
 function observeEliminations(match,round,team,players){
  if(match==null||team==null){eliminations=null;return;}
  if(eliminations?.match===match&&round<eliminations.round)return;
  if(eliminations?.match!==match||eliminations.round!==round||eliminations.team!==team){
   eliminations={match,round,team,dead:new Map()};
  }
  let allyOut=false,enemyOut=false;
  for(const player of players){
   const seat=player.seat??player.id;
   if(seat==null||player.team==null||typeof player.dead!=='boolean')continue;
   const wasDead=eliminations.dead.get(seat);
   if(wasDead===true)continue; // A stale live snapshot cannot revive this round's board.
   eliminations.dead.set(seat,player.dead);
   if(wasDead!==false||!player.dead)continue;
   if(player.team===team)allyOut=true;
   else enemyOut=true;
  }
  if(allyOut)play('ally-out');
  if(enemyOut)play('enemy-out',allyOut ? 0.40 : 0);
 }
 window.TetrisControls={bindBoard,play,observeBoard,observeEliminations};
})();
