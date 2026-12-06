(function(root){
 'use strict';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const rhythmOffsetLimit=700,matchStepMs=20;
 function rng(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
 const sum=(a,fn)=>a.reduce((n,v)=>n+fn(v),0);
 class Match{
  static playerCounts=[1,4,10];
  constructor({count=4,seed=1,difficulty='normal',autoHuman=false,offsetMs=0,ready=false}={}){
   if(!new.target.playerCounts.includes(count))throw Error('Unsupported count');
   if(!new.target.difficulties.includes(difficulty))throw Error('Unsupported difficulty');
   this.settings=Object.freeze({count,difficulty,autoHuman,offsetMs:clamp(Number(offsetMs)||0,-rhythmOffsetLimit,rhythmOffsetLimit)});this.seed=seed>>>0;this.random=rng(seed);this.status=ready?'ready':'running';this.winner=null;this.time=0;this.events=[];this.duration=45000;
   this.players=Array.from({length:count},(_,id)=>({id,name:id?'아군 봇 '+String(id).padStart(2,'0'):'요망',bot:id!==0,contribution:0,stats:{}}));
  }
  emit(type,data={}){this.events.push({at:Math.round(this.time),type,...data});}
  finish(winner,reason){if(this.status!=='running')return;this.status='finished';this.winner=winner;this.emit('finish',{winner,reason});}
  abort(){if(this.status!=='running')return;this.status='aborted';this.winner=null;this.emit('abort');}
  advanceTo(ms){if(this.status!=='running'||!Number.isFinite(ms))return;const target=clamp(ms,this.time,this.duration);while(this.time<target&&this.status==='running'){this.time=Math.min(target,this.time+matchStepMs);this.step();}if(this.status==='running'&&this.time>=this.duration)this.timeout();}
  automated(p){return p.bot||this.settings.autoHuman;}
  timeout(){this.finish('ai','time-limit');}
  exportState(){return {};}
  export(){return JSON.parse(JSON.stringify({format:'yomang-lab-v1',gameId:this.id,gameVersion:1,simulation:true,seed:this.seed,settings:this.settings,status:this.status,winner:this.winner,elapsedMs:Math.round(this.time),durationMs:this.duration,players:this.players.map(p=>({id:p.id,name:p.name,bot:p.bot,rawContribution:p.contribution,stats:p.stats})),state:this.exportState(),events:this.events}));}
 }
 Match.difficulties=['easy','normal','hard'];
 class Aim extends Match{
  constructor(cfg){super(cfg);this.id='aim';this.targets=[];this.effects=[];this.serial=0;this.nextSpawn=0;this.aiAim=null;this.nextAI=300;this.ai={score:0,shots:0,hits:0,disrupted:0};this.nextBot=this.players.map(p=>900+p.id*180);this.spawnEvery=Math.max(210,850/(1+this.players.length*.3));this.windup=Math.max(240,({easy:1050,normal:800,hard:580}[this.settings.difficulty])/Math.sqrt(this.players.length));this.accuracy={easy:.56,normal:.73,hard:.88}[this.settings.difficulty];for(const p of this.players)p.stats={shots:0,hits:0,bullseyes:0,misses:0};}
  spawn(){let x=0,y=0,r=0;for(let tries=0;tries<25;tries++){r=23+this.random()*10;x=50+this.random()*860;y=55+this.random()*420;if(this.targets.every(t=>Math.hypot(x-t.x,y-t.y)>r+t.r+14)){this.targets.push({id:++this.serial,x,y,r,born:this.time,expires:this.time+2600});return;}}}
  take(target,player,bull=false){const index=this.targets.indexOf(target);if(index<0)return false;this.targets.splice(index,1);const points=bull?15:10;if(player==='ai'){this.ai.hits++;this.ai.score+=points;}else{const p=this.players[player];p.stats.hits++;if(bull)p.stats.bullseyes++;p.contribution+=points;}this.effects.push({x:target.x,y:target.y,at:this.time,points,side:player});this.emit('hit',{actor:player,target:target.id,points,bullseye:bull});return true;}
  shoot(x,y,actor=0){if(this.status!=='running'||(actor===0&&this.settings.autoHuman))return false;const p=this.players[actor];if(!p||!Number.isFinite(x)||!Number.isFinite(y))return false;p.stats.shots++;const target=this.targets.find(t=>Math.hypot(x-t.x,y-t.y)<=t.r);if(!target){p.stats.misses++;this.emit('miss',{actor});return false;}return this.take(target,actor,Math.hypot(x-target.x,y-target.y)<=target.r*.35);}
  step(){this.targets=this.targets.filter(t=>t.expires>this.time);this.effects=this.effects.filter(e=>this.time-e.at<650);if(this.time>=this.nextSpawn){this.spawn();this.nextSpawn+=this.spawnEvery;}
   if(this.aiAim&&this.time>=this.aiAim.due){this.ai.shots++;const target=this.targets.find(t=>t.id===this.aiAim.id);if(!target){this.ai.disrupted++;this.emit('disrupted',{actor:'ai'});}else if(this.random()<this.accuracy)this.take(target,'ai',this.random()<.18);else this.emit('miss',{actor:'ai'});this.aiAim=null;this.nextAI=this.time+180;}
   if(!this.aiAim&&this.time>=this.nextAI&&this.targets.length)this.aiAim={id:this.targets[0].id,start:this.time,due:this.time+this.windup};
   for(const p of this.players)if(this.automated(p)&&this.time>=this.nextBot[p.id]){this.nextBot[p.id]=this.time+1050+this.random()*500;const aimed=this.targets.find(t=>t.id===this.aiAim?.id),target=(this.random()<.5&&aimed)||this.targets[0];if(!target)continue;p.stats.shots++;if(this.random()<.67)this.take(target,p.id,this.random()<.15);else{p.stats.misses++;this.emit('miss',{actor:p.id});}}
  }
  timeout(){const team=sum(this.players,p=>p.contribution);this.finish(team>this.ai.score?'humans':team<this.ai.score?'ai':'draw','score-race');}
  exportState(){return {ai:this.ai,teamScore:sum(this.players,p=>p.contribution),rules:{duration:45,hit:10,bullseye:15,aiWindupMs:this.windup,aiAccuracy:this.accuracy}};}
 }
 const legacyRhythmWindows=Object.freeze({perfectMs:90,goodMs:160,okMs:250,missMs:250});
 const rhythmWindows=Object.freeze({perfectMs:50,goodMs:100,okMs:150,missMs:200});
 const rhythmScoreMax=1000000;
 const botRhythmWindows=Object.freeze({perfectMs:40,goodMs:90,okMs:150});
 const rhythmHoldReleaseGraceMs=150;
 const rhythmMinimumHoldMs=80;
 const rhythmHoldTickMs=150;
 const rhythmPoints=Object.freeze({perfect:100,good:70,ok:40,emptyPenalty:25});
 const rhythmGoalRatios=Object.freeze({easy:.58,normal:.68,hard:.78,ex:.82});
 const rhythmFever=Object.freeze({threshold:20,durationMs:8000});
 function rhythmChain(previous={}){
  return {combo:previous.combo??0,charge:previous.charge??0,tier:previous.tier??1,until:previous.until??0};
 }
 function rhythmChainJudge(chain,result,at){
  if(result==='miss'){
   Object.assign(chain,rhythmChain());
   return;
  }
  if(at>=chain.until&&++chain.charge>=rhythmFever.threshold){
   chain.tier=chain.tier===1?3:5;
   chain.until=at+rhythmFever.durationMs;
   chain.charge=0;
  }
  chain.combo+=at<chain.until?chain.tier:1;
 }
 function nextSongChain(previous,duration){
  const chain=rhythmChain(previous);
  chain.until=Math.max(0,chain.until-duration);
  return chain;
 }
 const rhythmHoldReleaseAt=(head,tail,delta)=>Math.min(tail,Math.max(tail-rhythmHoldReleaseGraceMs,head+delta+rhythmMinimumHoldMs));
 // A closing note can still be held after the recording ends with a positive sync offset.
 function rhythmPlayDuration(song,offsetMs){
  if(!song)return 30000;
  if(song.judgementEndMs===undefined)return song.durationMs;
  return Math.max(song.durationMs,song.judgementEndMs+offsetMs+matchStepMs);
 }
 function rhythmJudgement(delta,windows=rhythmWindows){
  const distance=Math.abs(delta);
  return distance<=windows.perfectMs?'perfect':distance<=windows.goodMs?'good':distance<=windows.okMs?'ok':null;
 }
 function rhythmNotePoints(result,delta,precision,stepped){
  if(!precision)return rhythmPoints[result]??0;
  const gap=Math.abs(delta);
  if(stepped){
   if(result==='perfect')return 100;
   if(result==='good')return [85,75,65,55][Math.max(0,Math.min(3,Math.ceil((gap-50)/12.5)-1))];
   if(result==='ok')return [45,38,31,25][Math.max(0,Math.min(3,Math.ceil((gap-100)/12.5)-1))];
   return 0;
  }
  if(result==='perfect')return 100-.3*gap;
  if(result==='good')return 85-.6*(gap-50);
  if(result==='ok')return 55-.6*(gap-100);
  return 0;
 }
 class Rhythm extends Match{
  static difficulties=[...Match.difficulties,'ex'];
  constructor(cfg){
   super(cfg);
   this.id='rhythm';
   this.song=cfg?.song;
   this.holdCombo=cfg?.holdCombo!==false;
   this.precision=cfg?.precision!==false;
   this.stepped=cfg?.stepped!==false;
   this.windows=this.precision?rhythmWindows:legacyRhythmWindows;
   this.duration=rhythmPlayDuration(this.song,this.settings.offsetMs);
   this.notes=[];
   if(this.song){
    const difficulty=this.settings.difficulty,layerCount={easy:1,normal:2,hard:3,ex:3}[difficulty];
    const chart=this.song.charts?.[difficulty]??this.song.layers.slice(0,layerCount).flat();
    this.notes=chart.map(([at,lane,endAt])=>endAt===undefined?{at,lane}:{at,lane,endAt});
   }else{
    let previous=-1;
    for(let i=0;i<56;i++){
     let lane=Math.floor(this.random()*4);
     if(lane===previous)lane=(lane+1+Math.floor(this.random()*3))%4;
     this.notes.push({at:2000+i*500,lane});
     if(i%8===7)this.notes.push({at:2000+i*500,lane:(lane+2)%4});
     previous=lane;
    }
   }
   this.notes.sort((a,b)=>a.at-b.at||a.lane-b.lane);
   this.judged=this.players.map(()=>Array(this.notes.length).fill(null));
   this.holds=this.players.map(()=>Array(4).fill(null));
   this.missCursors=this.players.map(()=>0);
   this.goalRatio=rhythmGoalRatios[this.settings.difficulty];
   this.goal=Math.round(this.notes.length*100*this.players.length*this.goalRatio);
   this.autoEvents=[];
   this.autoCursor=0;
   this.feedback=[];
   for(const p of this.players){
    const chain=rhythmChain(p.id===0?cfg?.chain:undefined);
    p.stats={perfect:0,good:0,ok:0,miss:0,empty:0,...chain,maxCombo:chain.combo,holdsComplete:0,holdsMissed:0};
    p.lastJudgement=null;
    if(this.automated(p))for(let i=0;i<this.notes.length;i++)if(this.random()>.09)this.autoEvents.push({at:this.notes[i].at+(this.random()+this.random()-1)*150,id:p.id,note:i});
   }
   this.autoEvents.sort((a,b)=>a.at-b.at);
  }
  feverMultiplier(){const stats=this.players[0].stats;return this.time<stats.until?stats.tier:1;}
  resumePerformance({at,since,resolved,rawScore,judgement,activeHolds=[]}){
   const player=this.players[0];
   this.time=Math.min(this.duration,at);
   player.contribution=rawScore;
   player.lastJudgement=judgement;
   for(const [i,note] of this.notes.entries()){
    if((resolved[i>>3]&(1<<(i%8)))||(since>0&&this.noteTime(note)<since))this.judged[0][i]='past';
   }
   // Key state is lost on reload. End the restored holds as missed at the resume time.
   for(const index of activeHolds)this.judge(0,index,'miss',null);
   this.step();
  }
  addCombo(player,result){
   rhythmChainJudge(player.stats,result,Math.round(this.time));
   player.stats.maxCombo=Math.max(player.stats.maxCombo,player.stats.combo);
  }
  judge(id,index,result,delta){
   if(this.judged[id][index])return false;
   const p=this.players[id],note=this.notes[index];
   this.judged[id][index]=result;
   p.stats[result]++;
   if(note.endAt!==undefined)p.stats[result==='miss'?'holdsMissed':'holdsComplete']++;
   if(result==='miss'||note.endAt===undefined||!this.holdCombo)this.addCombo(p,result);
   p.contribution+=rhythmNotePoints(result,delta,this.precision,this.stepped);
   p.lastJudgement={at:Math.round(this.time),result};
   this.emit('judgement',{actor:id,note:index,lane:note.lane,result,delta:delta===null?null:Math.round(delta)});
   if(id===0)this.feedback.push({
    at:this.time,lane:note.lane,result,
    holdPhase:note.endAt!==undefined&&result!=='miss'?'complete':undefined
   });
   return true;
  }
  noteTime(note,player=this.players[0]){
   return note.at+(this.automated(player)?0:this.settings.offsetMs);
  }
  startNote(id,index,result,delta){
   const note=this.notes[index];
   if(this.judged[id][index]||this.holds[id][note.lane])return false;
   if(note.endAt===undefined)return this.judge(id,index,result,delta);
   const head=this.noteTime(note,this.players[id]),until=head+note.endAt-note.at;
   const releaseAt=rhythmHoldReleaseAt(head,until,delta);
   const nextTick=Math.round(this.time)+rhythmHoldTickMs;
   this.holds[id][note.lane]={index,until,releaseAt,result,delta,nextTick};
   if(this.holdCombo)this.addCombo(this.players[id],result);
   if(id===0)this.feedback.push({at:this.time,lane:note.lane,holdPhase:'start'});
   this.emit('hold-start',{actor:id,note:index,lane:note.lane,delta:Math.round(delta)});
   return true;
  }
  finishHold(id,lane,complete){
   const hold=this.holds[id][lane];
   if(!hold)return false;
   this.holds[id][lane]=null;
   return this.judge(id,hold.index,complete?hold.result:'miss',complete?hold.delta:null);
  }
  releaseHold(lane,inputAt=this.time){
   if(this.status!=='running'||this.settings.autoHuman||!Number.isInteger(lane)||lane<0||lane>3||!Number.isFinite(inputAt))return false;
   const hold=this.holds[0][lane];
   return !!hold&&this.finishHold(0,lane,inputAt>=hold.releaseAt);
  }
  hit(lane,inputAt=this.time){
   if(this.status!=='running'||this.settings.autoHuman||!Number.isInteger(lane)||lane<0||lane>3||!Number.isFinite(inputAt))return false;
   if(this.holds[0][lane])return false;
   let best=-1,distance=Infinity;
   for(let i=this.missCursors[0];i<this.notes.length;i++){
    const note=this.notes[i],delta=inputAt-this.noteTime(note);
    if(delta< -this.windows.missMs)break;
    const gap=Math.abs(delta);
    if(note.lane===lane&&!this.judged[0][i]&&gap<=this.windows.missMs&&gap<distance){
     best=i;
     distance=gap;
    }
   }
   if(best>=0){
    const offset=inputAt-this.noteTime(this.notes[best]);
    const delta=this.precision?Math.sign(offset)*Math.ceil(Math.abs(offset)):offset;
    const result=rhythmJudgement(delta,this.windows);
    return result?this.startNote(0,best,result,delta):this.judge(0,best,'miss',delta);
   }
   if(this.precision)return false;
   const p=this.players[0],penalty=Math.min(rhythmPoints.emptyPenalty,p.contribution);
   p.stats.empty++;
   rhythmChainJudge(p.stats,'miss',Math.round(this.time));
   p.lastJudgement={at:Math.round(this.time),result:'miss'};
   this.feedback.push({...p.lastJudgement,lane});
   p.contribution-=penalty;
   this.emit('empty-input',{actor:0,lane,penalty});
   return false;
  }
  step(){
   for(const p of this.players){
    for(const [lane,hold] of this.holds[p.id].entries()){
     if(!hold)continue;
     while(this.holdCombo&&hold.nextTick<hold.until&&hold.nextTick<=Math.round(this.time)){
      this.addCombo(p,hold.result);
      this.emit('hold-tick',{actor:p.id,note:hold.index});
      hold.nextTick+=rhythmHoldTickMs;
     }
     if(hold.until<=this.time)this.finishHold(p.id,lane,true);
    }
   }
   while(this.autoCursor<this.autoEvents.length&&this.autoEvents[this.autoCursor].at<=this.time){
    const e=this.autoEvents[this.autoCursor++],delta=e.at-this.notes[e.note].at;
    const result=rhythmJudgement(delta,this.precision?rhythmWindows:botRhythmWindows);
    if(result)this.startNote(e.id,e.note,result,delta);
    else this.judge(e.id,e.note,'miss',delta);
   }
   for(const p of this.players){
    const window=this.automated(p)&&!this.precision?botRhythmWindows.okMs:this.windows.missMs;
    let cursor=this.missCursors[p.id];
    while(cursor<this.notes.length&&this.time>this.noteTime(this.notes[cursor],p)+window){
     const lane=this.notes[cursor].lane;
     if(this.holds[p.id][lane]?.index!==cursor)this.judge(p.id,cursor,'miss',null);
     cursor++;
    }
    this.missCursors[p.id]=cursor;
   }
   this.feedback=this.feedback.filter(f=>this.time-f.at<500);
  }
  timeout(){
   for(const p of this.players){
    for(let lane=0;lane<4;lane++)this.finishHold(p.id,lane,false);
    for(let i=this.missCursors[p.id];i<this.notes.length;i++)this.judge(p.id,i,'miss',null);
   }
   this.finish(sum(this.players,p=>p.contribution)>=this.goal?'humans':'ai','boss-health');
  }
  abort(){
   super.abort();
   if(this.status==='aborted')for(const lanes of this.holds)lanes.fill(null);
  }
  exportState(){const damage=sum(this.players,p=>p.contribution);return {damage,goal:this.goal,bossRemaining:Math.max(0,this.goal-damage),notes:this.notes,...(this.song?{songId:this.song.id}:{}),rules:{...(this.song?{}:{tempo:120}),goalRatio:this.goalRatio,...this.windows,botWindows:botRhythmWindows,holdReleaseGraceMs:rhythmHoldReleaseGraceMs,minimumHoldMs:rhythmMinimumHoldMs,holdTickMs:this.holdCombo?rhythmHoldTickMs:0,points:rhythmPoints}};}
 }
 const compareCode=(guess,secret)=>{let strike=0,ball=0;for(let i=0;i<4;i++)if(guess[i]===secret[i])strike++;else if(secret.includes(guess[i]))ball++;return {strike,ball};};
 let allCodes;
 function codes(){if(!allCodes){allCodes=[];for(let n=0;n<10000;n++){const s=String(n).padStart(4,'0');if(new Set(s).size===4)allCodes.push(s);}}return allCodes;}
 const chooseCode=(pool,random)=>pool[Math.floor(random()*pool.length)];
 class Code extends Match{
  constructor(cfg){super(cfg);this.id='code';this.duration=90000;this.teamCandidates=codes().slice();this.aiCandidates=codes().slice();this.secretTeam=chooseCode(codes(),this.random);this.secretAI=chooseCode(codes(),this.random);this.turn=0;this.nextTeam=0;this.aiInterval={easy:16000,normal:12000,hard:8000}[this.settings.difficulty];this.nextAI=this.aiInterval;this.teamHistory=[];this.aiHistory=[];for(const p of this.players)p.stats={guesses:0,informationBits:0,solved:false};}
  validate(value){if(!/^\d{4}$/.test(value)||new Set(value).size!==4)return '서로 다른 숫자 네 개를 입력해 주세요. 0으로 시작할 수 있습니다.';if(this.teamHistory.some(h=>h.guess===value))return '이미 제출한 추측입니다.';return '';}
  guess(value){if(this.status!=='running'||this.turn!==0||this.settings.autoHuman)return {ok:false,message:'지금은 입력할 차례가 아닙니다.'};if(this.time<this.nextTeam)return {ok:false,message:'다음 추측을 준비하고 있습니다.'};value=String(value).trim();const error=this.validate(value);if(error)return {ok:false,message:error};this.teamGuess(value);return {ok:true};}
  teamGuess(value){const p=this.players[this.turn],result=compareCode(value,this.secretTeam),before=this.teamCandidates.length;this.teamCandidates=this.teamCandidates.filter(w=>{const r=compareCode(value,w);return r.strike===result.strike&&r.ball===result.ball;});const bits=Math.log2(before/Math.max(1,this.teamCandidates.length));p.stats.guesses++;p.stats.informationBits+=bits;p.stats.solved=result.strike===4;p.contribution+=Math.round(bits*10)+(result.strike===4?20:0);const h={actor:p.id,guess:value,...result,before,after:this.teamCandidates.length,bits:Number(bits.toFixed(3))};this.teamHistory.push(h);this.emit('guess',h);if(result.strike===4){this.finish('humans','code-solved');return;}this.turn=(this.turn+1)%this.players.length;this.nextTeam=this.time+3500;}
  step(){const p=this.players[this.turn];if(this.automated(p)&&this.time>=this.nextTeam){const available=this.teamCandidates.filter(w=>!this.teamHistory.some(h=>h.guess===w));if(available.length)this.teamGuess(chooseCode(available,this.random));}if(this.status!=='running')return;if(this.time>=this.nextAI){const guess=chooseCode(this.aiCandidates,this.random),result=compareCode(guess,this.secretAI);this.aiCandidates=this.aiCandidates.filter(w=>{const r=compareCode(guess,w);return r.strike===result.strike&&r.ball===result.ball;});const h={guess,...result,remaining:this.aiCandidates.length};this.aiHistory.push(h);this.emit('ai-guess',h);this.nextAI=this.time+this.aiInterval;if(result.strike===4)this.finish('ai','code-solved');}}
  timeout(){this.finish('draw','neither-code-solved');}
  exportState(){return {turn:this.turn,teamCandidates:this.teamCandidates.length,aiCandidates:this.aiCandidates.length,teamHistory:this.teamHistory,aiHistory:this.aiHistory,...(this.status==='finished'||this.status==='aborted'?{secretTeam:this.secretTeam,secretAI:this.secretAI}:{}),rules:{digits:4,distinct:true,leadingZero:true,teamCooldownMs:3500,aiIntervalMs:this.aiInterval}};}
 }
 class Territory extends Match{
  constructor(cfg){super(cfg);this.id='territory';this.duration=90000;this.w=this.players.length===10?60:this.players.length===1?36:48;this.h=this.players.length===10?34:this.players.length===1?24:30;this.grid=Array(this.w*this.h).fill(0);for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++)if(x<4||y===0||y===this.h-1||x===this.w-1)this.grid[y*this.w+x]=-1;this.boss={x:this.w-9,y:Math.floor(this.h/2),direction:0};this.target=.65;this.nextBoss=0;this.bossInterval={easy:180,normal:130,hard:100}[this.settings.difficulty];this.vision={easy:10,normal:14,hard:18}[this.settings.difficulty];this.direction={x:0,y:0};for(const p of this.players){p.x=3;p.y=clamp(2+p.id*3,1,this.h-2);p.trail=new Set();p.plan=[];p.nextMove=0;p.stunnedUntil=0;p.stats={captured:0,cuts:0,closures:0};}}
  index(x,y){return y*this.w+x;}
  fraction(){return this.grid.filter(Boolean).length/this.grid.length;}
  setDirection(x,y){if(!Number.isInteger(x)||!Number.isInteger(y)||Math.abs(x)+Math.abs(y)>1)return;this.direction={x,y};}
  cut(p){if(!p.trail.size)return;p.trail.clear();p.plan=[];p.x=3;p.y=clamp(2+p.id*3,1,this.h-2);p.stunnedUntil=this.time+1800;p.stats.cuts++;this.emit('cut',{actor:p.id});}
  capture(p){if(!p.trail.size)return;let gain=0;for(const cell of p.trail)if(!this.grid[cell]){this.grid[cell]=p.id+1;gain++;}p.trail.clear();const outside=new Uint8Array(this.grid.length),start=this.index(this.boss.x,this.boss.y),queue=[start];outside[start]=1;for(let head=0;head<queue.length;head++){const cell=queue[head],x=cell%this.w,y=Math.floor(cell/this.w);for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=this.w||ny>=this.h)continue;const n=this.index(nx,ny);if(!this.grid[n]&&!outside[n]){outside[n]=1;queue.push(n);}}}for(let i=0;i<this.grid.length;i++)if(!this.grid[i]&&!outside[i]){this.grid[i]=p.id+1;gain++;}p.stats.captured+=gain;p.stats.closures++;p.contribution+=gain;for(const other of this.players)for(const cell of other.trail)if(this.grid[cell])other.trail.delete(cell);this.emit('capture',{actor:p.id,cells:gain,fraction:Number(this.fraction().toFixed(4))});if(this.fraction()>=this.target)this.finish('humans','area-target');}
  move(p,dx,dy){if(this.time<p.stunnedUntil||(!dx&&!dy))return;const x=p.x+dx,y=p.y+dy;if(x<0||y<0||x>=this.w||y>=this.h)return;const cell=this.index(x,y);if(!this.grid[cell]&&x===this.boss.x&&y===this.boss.y){p.trail.add(cell);this.cut(p);return;}p.x=x;p.y=y;if(this.grid[cell])this.capture(p);else p.trail.add(cell);}
  botPlan(p){const start=this.index(p.x,p.y),parent=new Int32Array(this.grid.length).fill(-1),queue=[start],frontiers=[];parent[start]=start;for(let head=0;head<queue.length;head++){const cell=queue[head],x=cell%this.w,y=Math.floor(cell/this.w);for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx<1||ny<1||nx>=this.w-1||ny>=this.h-1)continue;const n=this.index(nx,ny);if(!this.grid[n])frontiers.push({cell,dx,dy,score:Math.abs(x-this.boss.x)+Math.abs(y-this.boss.y)+this.random()*8});else if(parent[n]===-1){parent[n]=cell;queue.push(n);}}}if(!frontiers.length)return [];frontiers.sort((a,b)=>b.score-a.score);const f=frontiers[Math.floor(this.random()*Math.min(8,frontiers.length))],route=[];let cell=f.cell;while(cell!==start&&cell>=0){route.push(cell);cell=parent[cell];}route.reverse();let x=f.cell%this.w,y=Math.floor(f.cell/this.w),px=-f.dy,py=f.dx;if(this.random()<.5){px=-px;py=-py;}const width=4+Math.floor(this.random()*5),height=3+Math.floor(this.random()*4),endX=x+f.dx*width+px*height,endY=y+f.dy*width+py*height;if(endX<1||endY<1||endX>=this.w-1||endY>=this.h-1)return route;for(const [dx,dy,n]of [[f.dx,f.dy,width],[px,py,height],[-f.dx,-f.dy,width],[-px,-py,height]])for(let i=0;i<n;i++){x+=dx;y+=dy;route.push(this.index(x,y));}return route;}
  moveBoss(){const start=this.index(this.boss.x,this.boss.y),trail=new Set(this.players.flatMap(p=>[...p.trail])),parent=new Int32Array(this.grid.length).fill(-1),distance=new Int16Array(this.grid.length),queue=[start];parent[start]=start;let found=-1;for(let head=0;head<queue.length;head++){const cell=queue[head];if(trail.has(cell)){found=cell;break;}if(distance[cell]>=this.vision)continue;const x=cell%this.w,y=Math.floor(cell/this.w);for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=this.w||ny>=this.h)continue;const n=this.index(nx,ny);if(!this.grid[n]&&parent[n]===-1){parent[n]=cell;distance[n]=distance[cell]+1;queue.push(n);}}}if(found!==-1){let next=found;while(parent[next]!==start&&next!==start)next=parent[next];this.boss.x=next%this.w;this.boss.y=Math.floor(next/this.w);}else{const dirs=[[1,0],[0,1],[-1,0],[0,-1]];if(this.random()<.18)this.boss.direction=Math.floor(this.random()*4);for(let n=0;n<4;n++){const [dx,dy]=dirs[(this.boss.direction+n)%4],x=this.boss.x+dx,y=this.boss.y+dy;if(x>=0&&y>=0&&x<this.w&&y<this.h&&!this.grid[this.index(x,y)]){this.boss.x=x;this.boss.y=y;this.boss.direction=(this.boss.direction+n)%4;break;}}}for(const p of this.players)if(p.trail.has(this.index(this.boss.x,this.boss.y)))this.cut(p);}
  step(){for(const p of this.players){if(this.status!=='running')break;if(this.time<p.nextMove||this.time<p.stunnedUntil)continue;p.nextMove=this.time+(this.automated(p)?330:100);if(this.automated(p)){if(!p.plan.length)p.plan=this.botPlan(p);while(p.plan[0]===this.index(p.x,p.y))p.plan.shift();if(p.plan.length){const next=p.plan.shift(),x=next%this.w,y=Math.floor(next/this.w);if(Math.abs(x-p.x)+Math.abs(y-p.y)===1)this.move(p,x-p.x,y-p.y);else p.plan=[];}}else this.move(p,this.direction.x,this.direction.y);}if(this.status==='running'&&this.time>=this.nextBoss){this.nextBoss=this.time+this.bossInterval;this.moveBoss();}}
  exportState(){return {width:this.w,height:this.h,target:this.target,fraction:this.fraction(),boss:this.boss,grid:this.grid,rules:{duration:90,respawnMs:1800,bossStepMs:this.bossInterval,vision:this.vision},positions:this.players.map(p=>({id:p.id,x:p.x,y:p.y,trail:[...p.trail]}))};}
 }
 root.ArenaLab={Match,Aim,Rhythm,Code,Territory,rng,compareCode,codes,rhythmPlayDuration,rhythmJudgement,rhythmWindows,legacyRhythmWindows,rhythmNotePoints,rhythmScoreMax,rhythmOffsetLimit,rhythmHoldReleaseGraceMs,rhythmHoldReleaseAt,rhythmHoldTickMs,matchStepMs,rhythmPoints,rhythmGoalRatios,rhythmFever,rhythmChain,rhythmChainJudge,nextSongChain,create:(id,cfg)=>new({aim:Aim,rhythm:Rhythm,code:Code,territory:Territory}[id])(cfg)};
})(globalThis);
