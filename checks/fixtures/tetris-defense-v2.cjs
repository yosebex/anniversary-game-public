(function(root){
 'use strict';
 const W=10,H=22,HIDDEN=2;
 const shapes={I:[[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],J:[[2,0,0],[2,2,2],[0,0,0]],L:[[0,0,3],[3,3,3],[0,0,0]],O:[[4,4],[4,4]],S:[[0,5,5],[5,5,0],[0,0,0]],T:[[0,6,0],[6,6,6],[0,0,0]],Z:[[7,7,0],[0,7,7],[0,0,0]]};
 const copy=m=>m.map(row=>row.slice());
 function rng(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
 function rotate(m,dir=1){const n=m.length;return Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>dir>0?m[n-1-x][y]:m[x][n-1-y]));}
 function fits(grid,m,x,y){for(let dy=0;dy<m.length;dy++)for(let dx=0;dx<m[dy].length;dx++)if(m[dy][dx]){const xx=x+dx,yy=y+dy;if(xx<0||xx>=W||yy<0||yy>=H||grid[yy][xx])return false;}return true;}
 function cleared(grid){const rows=grid.filter(row=>!row.every(Boolean)),n=H-rows.length;while(rows.length<H)rows.unshift(Array(W).fill(0));return {grid:rows,lines:n};}
 function evaluate(grid,lines){const heights=Array(W).fill(0);let holes=0;for(let x=0;x<W;x++){let seen=false;for(let y=0;y<H;y++){if(grid[y][x]){if(!seen)heights[x]=H-y;seen=true;}else if(seen)holes++;}}const aggregate=heights.reduce((a,b)=>a+b,0),bump=heights.slice(1).reduce((s,h,i)=>s+Math.abs(h-heights[i]),0),max=Math.max(...heights);return 1.6*lines-.49*aggregate-.82*holes-.22*bump-.3*Math.max(0,max-12)**2;}
 class Board{
  constructor(seed=1){this.grid=Array.from({length:H},()=>Array(W).fill(0));this.random=rng(seed);this.queue=[];this.current=null;this.hold=null;this.holdUsed=false;this.dead=false;this.fall=0;this.grounded=0;this.lockResets=0;this.combo=-1;this.b2b=false;this.stats={pieces:0,lines:0,sent:0,landed:0,defended:0,received:0};this.fill();this.spawn();}
  fill(){while(this.queue.length<7){const bag=Object.keys(shapes);for(let i=bag.length-1;i>0;i--){const j=Math.floor(this.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}this.queue.push(...bag);}}
  spawn(kind){if(!kind){this.fill();kind=this.queue.shift();this.fill();}const m=copy(shapes[kind]);this.current={kind,m,x:Math.floor((W-m.length)/2),y:0};this.fall=0;this.grounded=0;this.lockResets=0;if(!fits(this.grid,m,this.current.x,0))this.dead=true;}
  move(dx,dy=0){if(this.dead)return false;const p=this.current;if(!fits(this.grid,p.m,p.x+dx,p.y+dy))return false;const wasGrounded=!fits(this.grid,p.m,p.x,p.y+1);p.x+=dx;p.y+=dy;if(wasGrounded&&this.lockResets<15){this.grounded=0;this.lockResets++;}return true;}
  turn(dir=1){if(this.dead)return false;const p=this.current,m=rotate(p.m,dir);for(const [dx,dy]of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1],[0,-2]])if(fits(this.grid,m,p.x+dx,p.y+dy)){p.m=m;p.x+=dx;p.y+=dy;if(this.lockResets<15){this.grounded=0;this.lockResets++;}return true;}return false;}
  swap(){if(this.dead||this.holdUsed)return false;const old=this.current.kind,next=this.hold;this.hold=old;this.spawn(next||undefined);this.holdUsed=true;return true;}
  ghostY(){const p=this.current;let y=p.y;while(fits(this.grid,p.m,p.x,y+1))y++;return y;}
  lock(){if(this.dead)return null;const p=this.current;for(let y=0;y<p.m.length;y++)for(let x=0;x<p.m[y].length;x++)if(p.m[y][x])this.grid[p.y+y][p.x+x]=p.m[y][x];const result=cleared(this.grid);this.grid=result.grid;this.stats.pieces++;this.stats.lines+=result.lines;let attack=[0,0,1,2,4][result.lines]||0;if(result.lines){this.combo++;if(result.lines===4&&this.b2b)attack++;attack+=Math.min(3,Math.floor(Math.max(0,this.combo)/2));this.b2b=result.lines===4;}else this.combo=-1;this.holdUsed=false;this.dead=this.grid.slice(0,HIDDEN).some(row=>row.some(Boolean));return {lines:result.lines,attack,combo:this.combo};}
  hardDrop(){if(this.dead)return null;this.current.y=this.ghostY();return this.lock();}
  step(dt,soft=false,gravity=700){if(this.dead)return null;this.fall+=dt;const interval=soft?35:gravity;while(this.fall>=interval){this.fall-=interval;if(!this.move(0,1))break;}const p=this.current;if(!fits(this.grid,p.m,p.x,p.y+1)){this.grounded+=dt;if(this.grounded>=500)return this.lock();}else this.grounded=0;return null;}
  addGarbage(lines,hole){for(let i=0;i<lines;i++){if(this.grid[0].some(Boolean))this.dead=true;this.grid.shift();const row=Array(W).fill(8);row[hole]=0;this.grid.push(row);}if(this.grid.slice(0,HIDDEN).some(row=>row.some(Boolean)))this.dead=true;this.stats.received+=lines;}
 }
 function placements(board,score=evaluate,includeGrid=false){const found=[],p=board.current;let m=copy(p.m);for(let r=0;r<4;r++){for(let x=-3;x<W;x++){if(!fits(board.grid,m,x,p.y))continue;let y=p.y;while(fits(board.grid,m,x,y+1))y++;const grid=copy(board.grid);for(let dy=0;dy<m.length;dy++)for(let dx=0;dx<m[dy].length;dx++)if(m[dy][dx])grid[y+dy][x+dx]=m[dy][dx];const c=cleared(grid);found.push({m:copy(m),x,y,value:score(c.grid,c.lines),...(includeGrid?{grid:c.grid,lines:c.lines}:{})});}m=rotate(m);}return found.sort((a,b)=>b.value-a.value);}
 function autoDrop(board,imperfect=false,random=Math.random){if(board.dead)return null;const options=placements(board);if(!options.length){board.dead=true;return null;}const choice=options[imperfect&&random()<.18?Math.floor(random()*Math.min(4,options.length)):0];board.current.m=choice.m;board.current.x=choice.x;board.current.y=choice.y;return board.lock();}
 function attackScore(grid,lines,board,pressure=0){
  let height=0,ready=0;
  const top=grid.findIndex(row=>row.some(Boolean));height=top<0?0:H-top;
  if(grid.slice(0,HIDDEN).some(row=>row.some(Boolean)))return -1000000;
  const danger=Math.min(1,Math.max(0,(height+Math.min(8,pressure)-10)/6));
  for(let x=0;x<W;x++){
   let blocked=false,n=0;
   for(let y=0;y<H;y++){
    if(grid[y][x])blocked=true;
    else if(!blocked&&grid[y].every((v,col)=>col===x||v))n++;
   }
   ready=Math.max(ready,Math.min(4,n));
  }
  const combo=lines?board.combo+1:-1;
  let attack=[0,0,1,2,4][lines]||0;
  if(lines){if(lines===4&&board.b2b)attack++;attack+=Math.min(3,Math.floor(Math.max(0,combo)/2));}
  return evaluate(grid,lines)+6*attack+4.8*ready*(1-danger)-.7*Math.max(0,height+Math.min(8,pressure)-12)**2;
 }
 function attackPlacements(board,pressure=0){
  const seen=new Set();
  return placements(board,(grid,lines)=>attackScore(grid,lines,board,pressure),true).filter(option=>{
   const cells=[];
   for(let y=0;y<option.m.length;y++)for(let x=0;x<option.m[y].length;x++)if(option.m[y][x])cells.push((option.y+y)*W+option.x+x);
   const key=cells.join(',');if(seen.has(key))return false;seen.add(key);return true;
  });
 }
 function attackChoice(board,pressure=0){
  if(board.dead)return null;
  const options=attackPlacements(board,pressure);
  if(!options.length){board.dead=true;return null;}
  let choice=options[0],best=-Infinity;
  for(const option of options.slice(0,6)){
   let value=option.value;
   if(!pressure&&option.value>-1000000){
    const kind=board.queue[0],m=copy(shapes[kind]),next={grid:option.grid,current:{kind,m,x:Math.floor((W-m.length)/2),y:0},combo:option.lines?board.combo+1:-1,b2b:option.lines?option.lines===4:board.b2b};
    if(fits(next.grid,m,next.current.x,0)){
     const follow=attackPlacements(next);
     value=.45*value+.55*(follow[0]?.value??-1000000);
    }else value=-1000000;
   }
   if(value>best){best=value;choice=option;}
  }
  return choice;
 }
 function attackDrop(board,pressure=0){const choice=attackChoice(board,pressure);if(!choice){board.dead=true;return null;}  board.current.m=choice.m;board.current.x=choice.x;board.current.y=choice.y;
  return board.lock();
 }

 function predictedClear(board,lines){
  const combo=lines?board.combo+1:-1,b2b=lines?lines===4:board.b2b;
  let attack=[0,0,1,2,4][lines]||0;
  if(lines){if(lines===4&&board.b2b)attack++;attack+=Math.min(3,Math.floor(Math.max(0,combo)/2));}
  return {lines,attack,combo,b2b};
 }
 function projectDefense(board,option,pending,nextKind){
  const result=predictedClear(board,option.lines),grid=copy(option.grid),remaining=pending.map(p=>({...p}));
  let cancel=result.attack,applied=0,dead=grid.slice(0,HIDDEN).some(row=>row.some(Boolean));
  while(cancel&&remaining.length){const p=remaining[0],n=Math.min(cancel,p.lines);p.lines-=n;cancel-=n;if(!p.lines)remaining.shift();}
  while(applied<8&&remaining.length&&!dead){
   const p=remaining[0],n=Math.min(8-applied,p.lines);
   for(let i=0;i<n;i++){if(grid[0].some(Boolean))dead=true;grid.shift();const row=Array(W).fill(8);row[p.hole]=0;grid.push(row);}
   if(grid.slice(0,HIDDEN).some(row=>row.some(Boolean)))dead=true;
   applied+=n;p.lines-=n;if(!p.lines)remaining.shift();
  }
  const m=copy(shapes[nextKind]),current={kind:nextKind,m,x:Math.floor((W-m.length)/2),y:0};
  if(!fits(grid,m,current.x,0))dead=true;
  return {grid,current,combo:result.combo,b2b:result.b2b,pending:remaining,dead,result,applied};
 }
 function defenseFeatures(grid){
  const heights=Array(W).fill(0);let holes=0,holeDepth=0,garbage=0,cover=0,ready=0;
  for(let x=0;x<W;x++){let above=0;for(let y=0;y<H;y++){const v=grid[y][x];if(v){if(!above)heights[x]=H-y;above++;if(v===8)garbage++;}else if(above){holes++;holeDepth+=above;}}}
  const garbageTop=grid.findIndex(row=>row.includes(8));
  if(garbageTop>=0){let min=Infinity;for(let x=0;x<W;x++)if(!grid[garbageTop][x]){let n=0;for(let y=0;y<garbageTop;y++)if(grid[y][x])n++;min=Math.min(min,n);}cover=Number.isFinite(min)?min:0;}
  for(let x=0;x<W;x++){let blocked=false,run=0;for(let y=0;y<H;y++){if(grid[y][x])blocked=true;if(!blocked&&grid[y].every((v,col)=>col===x||v)){run++;ready=Math.max(ready,Math.min(4,run));}else run=0;}}
  return {height:Math.max(...heights),aggregate:heights.reduce((a,b)=>a+b,0),bump:heights.slice(1).reduce((s,h,i)=>s+Math.abs(h-heights[i]),0),holes,holeDepth,garbage,cover,ready};
 }
 function defenseValue(projected,defending){
  if(projected.dead)return -1000000;
  const f=defenseFeatures(projected.grid),pending=projected.pending.reduce((n,p)=>n+p.lines,0),risk=f.height+Math.min(8,pending);
  const danger=Math.min(1,Math.max(0,(risk-10)/6));
  return -.49*f.aggregate-.82*f.holes-.22*f.bump-.3*Math.max(0,f.height-12)**2-.7*Math.max(0,risk-12)**2+(defending?-.15*f.cover-.01*f.holeDepth:4.8*f.ready*(1-danger));
 }
 function defenseReward(board,result,pending,defending){
  const pressure=pending.reduce((n,p)=>n+p.lines,0),cancelled=Math.min(pressure,result.attack);
  return (defending?4:1.6)*result.lines+6*cancelled+6*(result.attack-cancelled);
 }
 function defensePlacements(board){
  const options=placements(board,()=>0,true),f=defenseFeatures(board.grid);
  if(f.height<10&&!f.garbage)return options;
  const queue=options.map(p=>({m:p.m,x:p.x,y:p.y,moves:0})),seen=new Set();
  const key=p=>p.m.length+':'+p.m.flat().join('')+':'+p.x+':'+p.y;
  for(const p of queue)seen.add(key(p));
  for(let i=0;i<queue.length&&i<240;i++){
   const p=queue[i];if(p.moves>=15)continue;
   const next=[{m:p.m,x:p.x-1,y:p.y},{m:p.m,x:p.x+1,y:p.y}];
   for(const dir of [1,-1]){const m=rotate(p.m,dir);for(const [dx,dy]of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1],[0,-2]])if(fits(board.grid,m,p.x+dx,p.y+dy)){next.push({m,x:p.x+dx,y:p.y+dy});break;}}
   for(const n of next){
    if(!fits(board.grid,n.m,n.x,n.y))continue;
    while(fits(board.grid,n.m,n.x,n.y+1))n.y++;
    const id=key(n);if(seen.has(id))continue;seen.add(id);n.moves=p.moves+1;queue.push(n);
    const grid=copy(board.grid);for(let y=0;y<n.m.length;y++)for(let x=0;x<n.m[y].length;x++)if(n.m[y][x])grid[n.y+y][n.x+x]=n.m[y][x];
    const result=cleared(grid);options.push({m:n.m,x:n.x,y:n.y,grid:result.grid,lines:result.lines,value:0});
   }
  }
  return options;
 }
 function defenseChoices(board,pending,nextKind,defending){
  const seen=new Set(),found=[];
  for(const option of defensePlacements(board)){
   const cells=[];for(let y=0;y<option.m.length;y++)for(let x=0;x<option.m[y].length;x++)if(option.m[y][x])cells.push((option.y+y)*W+option.x+x);
   const key=cells.join(',');if(seen.has(key))continue;seen.add(key);
   const projected=projectDefense(board,option,pending,nextKind),value=defenseValue(projected,defending),reward=defenseReward(board,projected.result,pending,defending);
   found.push({option,projected,value,reward,score:value+reward});
  }
  return found.sort((a,b)=>b.score-a.score);
 }
 function rescueDrop(board,pending=[]){
  if(board.dead)return null;
  const f=defenseFeatures(board.grid),defending=f.height>=12||pending.length>0;
  const options=defenseChoices(board,pending,board.queue[0],defending);
  if(!options.length)return null;
  let choice=options[0],best=-Infinity;
  for(const option of options.slice(0,8)){
   let value=option.score;
   if(!option.projected.dead){
    const follow=defenseChoices(option.projected,option.projected.pending,board.queue[1],defending);
    if(follow.length){const next=follow[0];value=.25*option.value+.75*next.value+option.reward+.75*next.reward;}
   }
   if(value>best){best=value;choice=option;}
  }
  board.current.m=choice.option.m;board.current.x=choice.option.x;board.current.y=choice.option.y;
  return board.lock();
 }
 function defenseDrop(board,pending=[]){
  if(board.dead)return null;
  const pressure=pending.reduce((n,p)=>n+p.lines,0),choice=attackChoice(board,pressure);
  if(!choice){board.dead=true;return null;}
  const projected=projectDefense(board,choice,pending,board.queue[0]),current=defenseFeatures(board.grid),next=defenseFeatures(projected.grid);
  if(projected.dead||current.height>=14||next.height>=14){return rescueDrop(board,pending);}
  board.current.m=choice.m;board.current.x=choice.x;board.current.y=choice.y;
  return board.lock();
 }

 const defaultAiPps=count=>({1:.5,4:1.5,10:3.0}[count]||.5);
 const HEIGHT_DANGER=16,HEIGHT_CRITICAL=18;
 function boardHeight(board){const top=board.grid.findIndex(row=>row.some(Boolean));return top<0?0:H-top;}
 class Battle{
  constructor({count=1,seed=1,aiPps,aiSpeedMode=aiPps===undefined?'participants':'manual',botPps=.65,gravity=700,autoHuman=false}={}){if(![1,4,10].includes(count))throw Error('Unsupported player count');this.seed=seed;this.settings=Object.freeze({count,aiStrategy:'defense-lookahead-v2',aiPps:aiSpeedMode==='participants'?defaultAiPps(count):(aiPps??defaultAiPps(count)),aiSpeedMode,aiSpeedPolicy:'fixed-at-start',botPps,gravity,autoHuman});this.humans=Array.from({length:count},(_,id)=>({id,name:id?'아군 봇 '+String(id).padStart(2,'0'):'요망',board:new Board(seed),pending:[],clock:0}));this.boss={id:'ai',name:'AI 보스',board:new Board(seed),pending:[],clock:0};this.cursor=0;this.random=rng(seed^0x99999);this.status='running';this.winner=null;this.elapsed=0;this.events=[];for(const actor of [...this.humans,this.boss])actor.heightRecord={current:0,max:0,peakAtMs:0,dangerMs:0,criticalMs:0,lastAt:0,dead:false,history:[{at:0,height:0,dead:false}]};}
  recordHeight(actor){
   const r=actor.heightRecord,dt=Math.max(0,this.elapsed-r.lastAt);
   if(!r.dead){if(r.current>=HEIGHT_DANGER)r.dangerMs+=dt;if(r.current>=HEIGHT_CRITICAL)r.criticalMs+=dt;}
   const height=boardHeight(actor.board),dead=actor.board.dead;
   if(height>r.max){r.max=height;r.peakAtMs=this.elapsed;}
   if(height!==r.current||dead!==r.dead)r.history.push({at:Math.round(this.elapsed),height,dead});
   r.current=height;r.dead=dead;r.lastAt=this.elapsed;
  }
  exportHeight(actor){
   const r=actor.heightRecord,tail=r.dead?0:Math.max(0,this.elapsed-r.lastAt),history=r.history.map(p=>({...p})),at=Math.round(this.elapsed);
   if(history.at(-1).at!==at)history.push({at,height:r.current,dead:r.dead});
   return {current:r.current,max:r.max,peakAtMs:Math.round(r.peakAtMs),dangerMs:Math.round(r.dangerMs+(r.current>=HEIGHT_DANGER?tail:0)),criticalMs:Math.round(r.criticalMs+(r.current>=HEIGHT_CRITICAL?tail:0)),history};
  }
  emit(type,data={}){this.events.push({at:Math.round(this.elapsed),type,...data});}
  pendingLines(actor){return actor.pending.reduce((n,p)=>n+p.lines,0);}
  cancel(actor,attack){let left=attack;while(left&&actor.pending.length){const p=actor.pending[0],n=Math.min(left,p.lines);left-=n;p.lines-=n;actor.board.stats.defended+=n;if(!p.lines)actor.pending.shift();}return left;}
  nextTarget(){for(let i=0;i<this.humans.length;i++){const idx=(this.cursor+i)%this.humans.length;if(!this.humans[idx].board.dead){this.cursor=(idx+1)%this.humans.length;return this.humans[idx];}}return null;}
  attack(actor,lines){const remaining=this.cancel(actor,lines);if(!remaining)return;const target=actor===this.boss?this.nextTarget():this.boss;if(!target||target.board.dead)return;actor.board.stats.sent+=remaining;const hole=Math.floor(this.random()*W);target.pending.push({source:actor.id,lines:remaining,hole});this.emit('attack',{source:actor.id,target:target.id,lines:remaining,hole});}
  applyGarbage(actor){let allowance=8;while(allowance&&actor.pending.length&&!actor.board.dead){const p=actor.pending[0],n=Math.min(allowance,p.lines);actor.board.addGarbage(n,p.hole);this.recordHeight(actor);p.lines-=n;allowance-=n;const source=p.source==='ai'?this.boss:this.humans[p.source];if(source)source.board.stats.landed+=n;this.emit('garbage',{source:p.source,target:actor.id,lines:n,hole:p.hole});if(!p.lines)actor.pending.shift();}}
  settle(actor,result){if(this.status!=='running')return;this.recordHeight(actor);if(result){this.emit('lock',{actor:actor.id,lines:result.lines,attack:result.attack});this.attack(actor,result.attack);if(!actor.board.dead)this.applyGarbage(actor);if(!actor.board.dead)actor.board.spawn();}this.recordHeight(actor);if(actor.board.dead)this.emit('topout',{actor:actor.id});this.check();}
  check(){if(this.status!=='running')return;const humansAlive=this.humans.some(p=>!p.board.dead);if(!humansAlive||this.boss.board.dead){for(const actor of [...this.humans,this.boss])this.recordHeight(actor);this.status='finished';this.winner=this.boss.board.dead?(humansAlive?'humans':'draw'):'ai';this.emit('finish',{winner:this.winner});}}
  action(type){if(this.status!=='running')return false;const actor=this.humans[0],b=actor.board;if(b.dead||this.settings.autoHuman)return false;let result=null,changed=false;if(type==='left')changed=b.move(-1);if(type==='right')changed=b.move(1);if(type==='cw')changed=b.turn(1);if(type==='ccw')changed=b.turn(-1);if(type==='hold')changed=b.swap();if(type==='drop'){result=b.hardDrop();changed=true;}if(result||b.dead)this.settle(actor,result);return changed;}
  tick(dt,soft=false){if(this.status!=='running')return;this.elapsed+=dt;for(const actor of [...this.humans,this.boss]){if(this.status!=='running')break;if(actor.board.dead)continue;let result=null;const automated=actor===this.boss||actor.id!==0||this.settings.autoHuman;if(automated){actor.clock+=dt;const period=1000/(actor===this.boss?this.settings.aiPps:this.settings.botPps);let n=0;while(actor.clock>=period&&this.status==='running'&&!actor.board.dead&&n++<10){actor.clock-=period;result=actor===this.boss?defenseDrop(actor.board,actor.pending):autoDrop(actor.board,true,this.random);this.settle(actor,result);}}else{result=actor.board.step(dt,soft,this.settings.gravity);if(result||actor.board.dead)this.settle(actor,result);}}}
  abort(){if(this.status!=='running')return;for(const actor of [...this.humans,this.boss])this.recordHeight(actor);this.status='aborted';this.winner=null;this.emit('abort');}
  export(){return {format:'yomang-tetris-v2',heightTracking:{version:1,visibleRows:H-HIDDEN,hiddenRows:HIDDEN,dangerAtRows:HEIGHT_DANGER,criticalAtRows:HEIGHT_CRITICAL,measurement:'highest-locked-cell-from-floor-including-hidden-rows',sampling:'on-height-or-death-change-plus-export-endpoint',durations:'alive-time-only; critical-time-is-included-in-danger-time'},simulation:true,seed:this.seed,settings:this.settings,status:this.status,winner:this.winner,elapsedMs:Math.round(this.elapsed),players:this.humans.map(p=>({id:p.id,name:p.name,dead:p.board.dead,...p.board.stats,pending:this.pendingLines(p),boardHeight:this.exportHeight(p)})),ai:{dead:this.boss.board.dead,...this.boss.board.stats,pending:this.pendingLines(this.boss),boardHeight:this.exportHeight(this.boss)},events:this.events};}
 }
 root.BlockArena={W,H,HIDDEN,shapes,rotate,fits,cleared,Board,Battle,placements,autoDrop,rng,defaultAiPps,boardHeight,attackDrop,defenseDrop,projectDefense,defenseChoices,defensePlacements};
})(globalThis);
