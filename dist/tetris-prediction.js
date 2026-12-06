(() => {
 'use strict';
 const T=globalThis.BlockArena;

 // Reapply unconfirmed local inputs to the newest authoritative board.
 function predict(player,actions,onApplied){
  if(!player || !actions.length || player.dead || !player.current || !Array.isArray(player.hiddenGrid) || !Array.isArray(player.queue))return player;
  const board=new T.Board(1);
  board.grid=[...player.hiddenGrid,...player.grid].map(row=>row.slice());
  board.current={...player.current,m:player.current.m.map(row=>row.slice())};
  board.queue=player.queue.slice();
  const tracksPieces=Number.isSafeInteger(player.pieceSerial);
  if(tracksPieces){
   board.pieceSerial=player.pieceSerial;
   // The host owns the shuffled bag. Predict only the pieces it has shared.
   board.fill=()=>{};
  }
  board.hold=player.hold;
  board.holdUsed=player.holdUsed;
  board.grounded=player.grounded||0;
  board.lockResets=player.lockResets||0;
  board.lastRotation=player.lastRotation===true;
  board.combo=player.combo??-1;
  board.b2b=!!player.b2b;
  if(player.stats)board.stats={...player.stats};
  board.dead=player.dead;
  const pending=(player.pendingQueue||[]).map(item=>({...item}));
  for(const item of actions){
   if(board.dead)break;
   if(tracksPieces){
    if(item.pieceSerial!==undefined&&item.pieceSerial!==board.pieceSerial)continue;
    const needsNext=item.action==='drop'||(item.action==='hold'&&!board.holdUsed&&!board.hold);
    if(needsNext&&!board.queue.length)break;
   }
   const {lock:result,changed}=board.applyInput(item.action);
   if(changed)onApplied?.(item);
   if(result){
    let attack=result.attack;
    while(attack>0&&pending.length){
     const n=Math.min(attack,pending[0].lines);
     pending[0].lines-=n;attack-=n;board.stats.defended+=n;
     if(!pending[0].lines)pending.shift();
    }
    let allowance=8;
    while(allowance&&pending.length&&!board.dead){
     const n=Math.min(allowance,pending[0].lines);
     board.addGarbage(n,pending[0].hole);pending[0].lines-=n;allowance-=n;
     if(!pending[0].lines)pending.shift();
    }
    if(!board.dead)board.spawn();
   }
  }
  return {...player,dead:board.dead,hiddenGrid:board.grid.slice(0,T.HIDDEN),grid:board.grid.slice(T.HIDDEN),current:board.current,queue:board.queue.slice(),hold:board.hold,holdUsed:board.holdUsed,stats:{...board.stats},
   ...(tracksPieces?{pieceSerial:board.pieceSerial}:{}),
   lastRotation:board.lastRotation,combo:board.combo,b2b:board.b2b,
   ghost:board.dead?null:board.ghostY()-2,pending:pending.reduce((sum,item)=>sum+item.lines,0)};
 }
 globalThis.TetrisPrediction={predict};
})();
