(()=>{
'use strict';
const C=window.ArenaCore,T=window.BlockArena;
const rnd=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
const shuffle=a=>{const out=[...a];for(let i=out.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
const rankTeam=players=>({blue:players.filter(p=>p.team==='blue').reduce((s,p)=>s+p.score,0),red:players.filter(p=>p.team==='red').reduce((s,p)=>s+p.score,0)});
const roundBreakMs=60000;
const wordOutcomePoints=150;
function wordContributionRanks(cards,roster=[]){
 const compare=(a,b)=>b.score*a.turns-a.score*b.turns;
 // Practice opponents have their own seats. A substitute playing a viewer's seat does not.
 const audienceBots=new Set(roster.filter(p=>p.kind==='audience-bot').map(p=>p.id));
 const entries=cards.filter(card=>card.turns>0&&(card.ranked||audienceBots.has(card.playerId))).sort(compare);
 let rank=0;
 return new Map(entries.map((card,index)=>{
  if(index===0||compare(entries[index-1],card)!==0)rank=index+1;
  return [card.playerId,{...card,rank}];
 }));
}
class WordMatch{
 static restore(roster,snapshot,saved={}){
  const match=Object.create(WordMatch.prototype);
  for(const key of ['game','status','round','prompt','letter','last','lastActor','deadline','budget','resumeAt','pausedBreakMs','notice','nariLine'])
   match[key]=snapshot[key];
  match.roundLimit=snapshot.roundLimit??5;
  match.warmup=snapshot.warmup===true;
  match.retiredScores={blue:0,red:0,...snapshot.retiredScores};
  match.firstSide=saved.firstSide;
  match.viewerOffset=saved.viewerOffset??0;
  match.roundLetters=saved.roundLetters??[...snapshot.prompt];
  match.roundReactions=[...(snapshot.roundReactions??[])];
  match.turnSequence=snapshot.turnSequence??0;
  // Earlier matches keep their original scoring because their personal history is unavailable.
  match.contributions=Array.isArray(snapshot.contributions)?
   new Map(snapshot.contributions.map(card=>[card.id,{...card}])):null;
  match.roundScoreBase=snapshot.roundScoreBase;
  match.roundSettlement=snapshot.roundSettlement;
  match.lastContributor=saved.lastContributor??null;
  match.matchFormat=snapshot.matchFormat;
  match.used=saved.used??(snapshot.submissions??[]).filter(s=>s.round===match.round&&!s.reason).map(s=>s.word);
  match.pair=saved.pair??match.used.length;
  match.players=match.matchFormat==='alliance'?snapshot.players.map(old=>{
   const member=roster.find(p=>p.id===old.id);
   // A departed viewer's original seat remains part of this round's turn order.
   // Keep it under bot control across a host refresh until that same viewer returns.
   return {...old,...member,bot:!member||!!member.bot||!!member.inLobby,score:old.score};
  }):roster.map((p,index)=>{
   const old=snapshot.players.find(row=>row.id===p.id||p.seat&&row.seat===p.seat)||snapshot.players[index];
   return {...p,bot:p.bot||!!p.inLobby,score:old?.score||0};
  });
  // Keep the order chosen before this round. Turns already played must not reshuffle it on reload.
  match.order=match.makeOrder({savedOrder:saved.viewerOrder});
  if(Array.isArray(snapshot.unofferedViewerIds)){
   match.unofferedViewers=new Set(snapshot.unofferedViewerIds);
   if(match.status==='playing')for(const p of match.players)if(p.bot)match.unofferedViewers.delete(p.id);
  }
  const oldTurn=snapshot.players.find(p=>p.id===snapshot.turnId);
  const successor=roster[snapshot.players.indexOf(oldTurn)];
  match.turn=match.matchFormat==='alliance'?match.pair%match.order.length:
   Math.max(0,match.order.findIndex(p=>p.id===snapshot.turnId||p.seat&&p.seat===(oldTurn?.seat||successor?.seat)));
  for(const [log,seq] of [['submissions','submissionSeq'],['rejections','rejectionSeq'],['decisions','decisionSeq']]){
   match[log]=[...(snapshot[log]||[])];
   match[seq]=match[log].at(-1)?.id||0;
  }
  match.roundOpeners=[...(snapshot.roundOpeners||[])];
  match.turnStarted=snapshot.deadline-snapshot.budget*1000;
  match.started=saved.started??match.roundOpeners[0]?.at??match.turnStarted;
  match.timelineStarted=saved.timelineStarted??match.started;
  match.vocabulary=C.aiVocabulary(C.words,match.roundLimit===5?'normal':'hard');
  match.botPlan=null;
  if(match.status==='playing'&&autoPlays(match.order[match.turn])){
   if(saved.botPlan?.kind==='recall'&&match.order[match.turn].id===snapshot.turnId)match.botPlan=saved.botPlan;
   else match.planTurn();
  }
  return match;
 }
 checkpoint(){
  return {started:this.started,timelineStarted:this.timelineStarted,used:this.used,pair:this.pair,botPlan:this.botPlan,
   firstSide:this.firstSide,viewerOffset:this.viewerOffset,viewerOrder:this.viewerOrder,
   roundLetters:this.roundLetters,lastContributor:this.lastContributor};
 }
 constructor(players,timelineStarted,format,warmup=false){
  this.players=players.map(p=>({...p,bot:p.bot||!!p.inLobby,score:0}));this.game='word';this.round=1;this.turn=0;this.pair=0;this.used=[];this.status='playing';this.started=Date.now();this.notice='';this.botPlan=null;
  this.matchFormat=format;
  this.retiredScores={blue:0,red:0};
  this.timelineStarted=Number.isFinite(timelineStarted)?timelineStarted:this.started;
  this.submissions=[];this.submissionSeq=0;this.roundOpeners=[];
  this.decisions=[];this.decisionSeq=0;this.rejections=[];this.rejectionSeq=0;
  this.warmup=warmup;this.roundLimit=warmup?1:7;this.turnSequence=0;this.roundReactions=[];this.contributions=new Map();
  this.firstSide=rnd()<.5?'blue':'red';
  this.viewerOffset=format==='alliance'?Math.floor(rnd()*players.filter(p=>p.team==='red').length):0;
  this.roundLetters=C.roundFirstLetters(C.words,this.roundLimit,rnd);
  this.vocabulary=C.aiVocabulary(C.words,'hard');this.beginRound();
 }
 makeOrder({savedOrder,balance=false}={}){
  const blue=this.players.filter(p=>p.team==='blue'),red=this.players.filter(p=>p.team==='red'),out=[];
  if(this.matchFormat==='alliance'){
   const roundIndex=this.round-1;
   const redFirst=this.firstSide&&((this.firstSide==='red')===(roundIndex%2===0));
   const offset=(this.viewerOffset+(redFirst?Math.floor(roundIndex/2):roundIndex))%red.length;
   const blueIndex=this.firstSide?Math.floor(roundIndex/2)+(this.firstSide==='red'?1:0):roundIndex;
   let audience=red.slice(offset).concat(red.slice(0,offset));
   if(savedOrder){
    const byId=new Map(red.map(p=>[p.id,p]));
    if(savedOrder.length===red.length&&savedOrder.every(id=>byId.has(id)))audience=savedOrder.map(id=>byId.get(id));
   }else if(balance&&this.contributions){
    const turns=p=>this.contributions.get(p.id)?.turns??0;
    // Stable ties keep the rotating seat order. A substitute must not take priority over a viewer.
    audience.sort((a,b)=>Number(!!a.bot)-Number(!!b.bot)||turns(a)-turns(b));
   }
   this.viewerOrder=audience.map(p=>p.id);
   for(let pass=0;pass<2;pass++){
    for(let index=0;index<red.length;index++){
     out.push(blue[(blueIndex+pass+index)%2],audience[index]);
    }
   }
   if(redFirst)out.push(out.shift());
   return out;
  }
  for(let i=0;i<Math.max(blue.length,red.length);i++){if(blue[i])out.push(blue[i]);if(red[i])out.push(red[i]);}
  return out;
 }
 syncRoster(players){
  if(this.matchFormat==='alliance'){
   const current=this.order[this.turn],wasBot=current.bot;
   const active=new Map(players.map(player=>[player.id,player]));
   for(const player of this.players){
    const member=active.get(player.id);
    player.bot=!member||member.bot||!!member.inLobby;
    if(player.bot&&this.status==='playing')this.unofferedViewers?.delete(player.id);
   }
   if(wasBot!==current.bot&&this.status==='playing')this.planTurn();
   return;
  }
  if(this.players.every(p=>p.seat)&&players.every(p=>p.seat)){
   const current=this.order[this.turn],wasBot=current.bot;
   for(const p of this.players){
    const occupant=players.find(member=>member.seat===p.seat);
    if(occupant)Object.assign(p,{id:occupant.id,name:occupant.name,bot:occupant.bot||!!occupant.inLobby,kind:occupant.kind,host:occupant.host});
   }
   if(wasBot!==current.bot&&this.status==='playing')this.planTurn();
   return;
  }
  const remaining=this.order.filter(p=>players.some(member=>member.id===p.id&&!member.inLobby));
  if(!remaining.length||remaining.length===this.order.length)return;
  const current=this.order[this.turn];
  const next=this.order.slice(this.turn).find(p=>remaining.includes(p))||remaining[0];
  this.order=remaining;this.turn=remaining.indexOf(next);
  if(current!==next&&this.status==='playing'){this.notice='';this.startTurn();}
 }
 beginRound(){
  this.roundSettlement=null;
  const previousBase=this.roundScoreBase;
  if(this.contributions)this.roundScoreBase={...this.teamScores(),
   cards:Object.fromEntries(Array.from(this.contributions,([id,card])=>[id,{
    score:card.score,turns:card.turns,ratingSum:window.WordCredit.wordSetRatingSum(this.round-1,previousBase,card)
   }]))};
  if(!this.order||this.matchFormat==='alliance')this.order=this.makeOrder({balance:true});
  if(this.matchFormat==='alliance'&&this.contributions){
   this.unofferedViewers=new Set(this.players.filter(p=>p.team==='red'&&!p.bot).map(p=>p.id));
  }
  this.used=[];this.letter=this.roundLetters[this.round-1];this.pair=0;this.turn=this.matchFormat==='alliance'?0:(this.round-1+(this.firstSide==='red'?1:0))%this.order.length;this.last='';this.lastActor=null;this.lastContributor=null;this.resumeAt=null;this.pausedBreakMs=null;this.status='playing';this.notice='';this.nariLine='';this.startTurn();
  this.roundOpeners.push({round:this.round,playerId:this.order[this.turn].id,letter:this.letter,
   at:this.timelineStarted+this.turnStarted-this.started});
 }
 logDecision(text){
  this.decisions.push({id:++this.decisionSeq,name:this.order[this.turn].name,round:this.round,text});
  if(this.decisions.length>18)this.decisions.shift();
 }
 startTurn(){
  this.unofferedViewers?.delete(this.order[this.turn].id);
  this.turnSequence++;this.turnStarted=Date.now();this.budget=Math.max(2.5,15*Math.pow(.94,Math.floor(this.pair/2)));this.deadline=this.turnStarted+this.budget*1000;
  this.planTurn();
 }
 planTurn(){
  const player=this.order[this.turn];this.botPlan=null;
  if(!autoPlays(player))return;
  const used=new Set(this.used);
  const known=C.followers(this.letter,C.words).filter(word=>this.vocabulary.has(word)&&!C.legal(word,this.letter,used,C.words));
  this.logDecision('‘'+this.letter+'’로 시작하는 단어 탐색');
  this.botPlan=C.recallPlan(C.recallOrder(known),this.recallSettings(),this.turnStarted);
 }
 recallSettings(){return this.roundLimit===5?C.nariRecallDefaults:C.roomRecall;}
 contribution(player){
  const ranked=!player.bot||player.kind==='boss';
  // An automatic substitute keeps the seat active without inheriting the human's ranking.
  const id=ranked?player.id:'bot:'+player.id;
  if(!this.contributions.has(id)){
   this.contributions.set(id,{id,playerId:player.id,team:player.team,seat:player.seat,ranked,score:0,turns:0});
  }
  return this.contributions.get(id);
 }
 act(id,input,turnDeadline){
  if(this.status!=='playing'||this.order[this.turn].id!==id||Date.now()>=this.deadline||(turnDeadline!=null&&turnDeadline!==this.deadline))return;
  const word=input.trim().normalize('NFC'),error=C.legal(word,this.letter,new Set(this.used),C.words);
  const player=this.order[this.turn];
  this.submissions.push({id:++this.submissionSeq,playerId:id,name:player.name,boss:player.kind==='boss',
   word,round:this.round,at:this.timelineStarted+Date.now()-this.started,...(error?{reason:error}:{})});
  if(this.submissions.length>64)this.submissions.shift();
  if(error){
   this.notice=error;
   this.rejections.push({id:++this.rejectionSeq,round:this.round,name:player.name,word,reason:error});
   if(this.rejections.length>32)this.rejections.shift();
   return;
  }
  const points=C.score(word.length,(Date.now()-this.turnStarted)/1000,this.budget);
  player.score+=points;
  if(this.contributions){
   const card=this.contribution(player);
   card.score+=points;card.turns++;
   this.lastContributor=card.id;
  }
  if(player.bot)this.logDecision('‘'+word+'’ 제출');
  this.used.push(word);this.last=word;this.lastActor=player.kind==='boss'?'boss':player.id;this.letter=word.at(-1);this.turn=(this.turn+1)%this.order.length;this.pair++;this.notice='';this.startTurn();
 }
 lose(reason){
  if(this.status!=='playing')return;
  const player=this.order[this.turn];
  if(this.contributions){
   const card=this.contribution(player);
   player.score-=wordOutcomePoints;
   card.score-=wordOutcomePoints;card.turns++;
   this.roundSettlement={points:wordOutcomePoints};
   const attacker=this.contributions.get(this.lastContributor);
   if(attacker&&attacker.team!==player.team){
    const seat=this.players.find(p=>attacker.seat?p.seat===attacker.seat:p.id===attacker.playerId);
    if(seat){
     seat.score+=wordOutcomePoints;
     attacker.score+=wordOutcomePoints;
     this.roundSettlement.bonusName=seat.name;
    }
   }
  }else player.score=Math.max(0,player.score-300);
  if(player.bot)this.logDecision(reason);
  this.notice=player.name+' '+reason;this.botPlan=null;
  this.status=this.round===this.roundLimit?'finished':'break';
  this.nariLine=window.WordCommentary.forResult(this.round,this.players,player,this.teamScores(),this.warmup?7:this.roundLimit);
  this.roundReactions.push({round:this.round,text:this.nariLine,at:this.timelineStarted+Date.now()-this.started});
  this.resumeAt=this.status==='break'&&this.roundLimit===5?Date.now()+roundBreakMs:null;
 }
 teamScores(){
  const scores=rankTeam(this.players);
  return {blue:scores.blue+this.retiredScores.blue,red:scores.red+this.retiredScores.red};
 }
 nextRound(roster){
  if(this.status!=='break'||this.round>=this.roundLimit)return;
  if(roster&&this.matchFormat==='alliance'){
   const before=new Map(this.players.map(p=>[p.seat,p]));
   for(const member of roster){
    const old=before.get(member.seat);
    if(old&&old.id!==member.id)this.retiredScores[old.team]+=old.score;
    before.set(member.seat,{...member,bot:member.bot||!!member.inLobby,score:old?.id===member.id?old.score:0});
   }
   this.players=[...before.values()];
  }
  this.round++;
  this.beginRound();
 }
 setBreakPaused(paused){
  if(this.roundLimit!==5||this.status!=='break'||paused===(this.pausedBreakMs!==null))return;
  const now=Date.now();
  if(paused){
   if(now>=this.resumeAt){this.nextRound();return;}
   this.pausedBreakMs=this.resumeAt-now;
   this.resumeAt=null;
  }else{
   this.resumeAt=now+this.pausedBreakMs;
   this.pausedBreakMs=null;
  }
 }
 tick(){
  const now=Date.now();
  if(this.status==='break'&&this.resumeAt!==null&&now>=this.resumeAt){this.nextRound();return;}
  if(this.status!=='playing')return;
  if(now>=this.deadline){this.lose('시간 초과');return;}
  const plan=this.botPlan;
  if(!plan||now<plan.at)return;
  const event=C.advanceRecall(plan,now,this.recallSettings());if(!event)return;
  if(event.type==='remembered')this.logDecision('회상 성공 · '+event.word.length+'글자 입력 중');
  if(event.type==='forgotten')this.logDecision(event.rank+'번째 회상 실패');
  if(event.type==='exhausted'||event.exhausted)this.lose('이어갈 단어를 찾지 못해 기권');
  if(event.type==='submit')this.act(this.order[this.turn].id,event.word);
 }
 snapshot(){return {game:this.game,matchFormat:this.matchFormat,status:this.status,round:this.round,roundLimit:this.roundLimit,prompt:this.prompt,
  ...(this.warmup?{warmup:true}:{}),
  turnId:this.order[this.turn].id,turnName:this.order[this.turn].name,turnSequence:this.turnSequence,last:this.last,lastActor:this.lastActor,letter:this.letter,
  ...(this.status==='playing'?{turnQueue:this.order.slice(this.turn).concat(this.order.slice(0,this.turn)).map(p=>p.id)}:{}),
  deadline:this.deadline,budget:this.budget,resumeAt:this.resumeAt,pausedBreakMs:this.pausedBreakMs,breakMs:this.roundLimit===5?roundBreakMs:null,
  clockAt:Date.now(),decisions:this.decisions.slice(),rejections:this.rejections.slice(),submissions:this.submissions.slice(),
  roundOpeners:this.roundOpeners.slice(),roundReactions:this.roundReactions.slice(),notice:this.notice,nariLine:this.nariLine,
  ...(this.contributions?{contributions:Array.from(this.contributions.values(),card=>({...card}))}:{}),
  // Guests receive their own rating history. Publish the two AI results with the settled board.
  ...(this.contributions&&this.matchFormat==='alliance'&&!this.warmup&&this.status!=='playing'?{
   aiSetCredits:Object.fromEntries(Array.from(this.contributions.values()).filter(card=>card.ranked&&card.team==='blue')
    .map(card=>[card.playerId,window.WordCredit.wordSetCredit(this,card)]))
  }:{}),
  ...(this.roundScoreBase?{roundScoreBase:this.roundScoreBase}:{}),
  ...(this.roundSettlement?{roundSettlement:this.roundSettlement}:{}),
  ...(this.unofferedViewers?{unofferedViewerIds:[...this.unofferedViewers]}:{}),
  scores:this.teamScores(),retiredScores:{...this.retiredScores},players:this.players.map(p=>({id:p.id,name:p.name,team:p.team,seat:p.seat,score:p.score}))};}
}
const blockTeams=['blue','red'];
const blockTeamNames={blue:'AI 팀',red:'시청자 팀'};
const blockTeamLabel=(format,team)=>format==='alliance'?blockTeamNames[team]:
 (team==='blue'?'요망':'나리')+(format==='duel'?'':' 팀');
const blockVolleyMs=3000,blockBreakMs=3200;
const blockGravityMs=[700,500,350,220];
function blockPace(elapsedMs,firstEliminationMs){
 const start=firstEliminationMs===null?120000:Math.max(60000,Math.min(120000,firstEliminationMs+30000));
 const level=elapsedMs<start?0:Math.min(3,1+Math.floor((elapsedMs-start)/30000));
 return {level,gravityMs:blockGravityMs[level],startsInMs:Math.max(0,start-elapsedMs)};
}
const volleyLines=([first,second])=>first+Math.min(2,second);
const blockPersonalStats=()=>({lines:0,attack:0});
const blockContributionRating=({lines=0,attack=0}={},version)=>window.TetrisScoring.tetrisRating(lines,attack,version);
class BlockMatch{
 constructor(players,localPlayerId,format,warmup=false,creditVersion){
  this.game='tetris';this.warmup=warmup;this.status='playing';this.started=Date.now();this.lastTick=this.started;this.cursors={blue:0,red:0};this.notice='';
  this.tetrisInputVersion=2;
  this.events=[];this.audioSequence=0;this.audioLine='';this.resultLine='';this.react=window.TetrisCommentary.create(T.HEIGHT_DANGER,localPlayerId);
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  this.players=players.map(p=>({...p,board:new T.Board(seed),pending:[],clock:0,score:0,personal:blockPersonalStats()}));
  if(format){
   this.seriesRandom=T.rng(seed);this.seriesPackets={};this.seriesRemainder={blue:0,red:0};
   this.roundStartedAt=this.started;
   this.blockSeries={format,creditVersion:creditVersion??window.TetrisScoring.TETRIS_CREDIT_VERSION,roundLimit:warmup?1:5,round:1,phase:'playing',phaseEndsAt:null,
    roundElapsedMs:0,firstEliminationMs:null,
    volleyAt:this.started+blockVolleyMs,score:{blue:0,red:0},seats:Object.fromEntries(blockTeams.map(team=>[team,this.players.filter(p=>p.team===team).length])),
    history:[],lastVolley:null};
  }
 }
 static restore(roster,localPlayerId,snapshot,checkpoint,format='alliance'){
  const version=snapshot?.blockSeries?.creditVersion??snapshot?.tetrisCreditVersion??1;
  const match=new BlockMatch(roster,localPlayerId,snapshot?.players&&!snapshot.blockSeries?undefined:format,snapshot?.warmup===true,version);
  match.tetrisInputVersion=snapshot?.tetrisInputVersion;
  if(!snapshot?.blockSeries||!checkpoint)return match;
  const bySeat=new Map(roster.map(p=>[p.seat,p]));
  match.players=snapshot.players.map(saved=>{
   const occupant=bySeat.get(saved.seat),state=checkpoint.boards[saved.seat],board=new T.Board(0);
   Object.assign(board,{grid:[...saved.hiddenGrid,...saved.grid],current:saved.current,queue:saved.queue,hold:saved.hold,
    holdUsed:saved.holdUsed,dead:saved.dead,grounded:saved.grounded,lockResets:saved.lockResets,lastRotation:saved.lastRotation===true,
    combo:saved.combo,b2b:saved.b2b,stats:saved.stats,
    fall:state.fall,random:T.rng(state.random)});
   if(match.tetrisInputVersion===2)board.pieceSerial=saved.pieceSerial;
   return {id:saved.id,name:saved.name,team:saved.team,seat:saved.seat,kind:saved.kind,
    host:occupant?.host,rehearsalBot:occupant?.rehearsalBot,rehearsalDriver:occupant?.rehearsalDriver,bot:occupant?.id!==saved.id||occupant.bot||occupant.inLobby,board,pending:saved.pendingQueue,clock:state.clock,score:saved.score,
    personal:{...(saved.personal??blockPersonalStats())},lastSpinClear:saved.lastSpinClear,eliminationRecorded:saved.dead};
  });
  for(const key of ['status','winner','notice','resultLine','audioLine','audioSequence'])match[key]=snapshot[key];
  match.blockSeries={...snapshot.blockSeries,creditVersion:version};
  delete match.blockSeries.clockAt;
  delete match.blockSeries.queued;
  delete match.blockSeries.pace;
  const series=match.blockSeries;
  // Old checkpoints lack a per-round clock. Start gently and leave the partial duration unreported.
  if(!Number.isFinite(series.roundElapsedMs)){
   series.roundElapsedMs=0;
   if(series.phase==='playing')series.roundTimingIncomplete=true;
  }
  series.firstEliminationMs??=null;
  match.roundStartedAt=Date.now()-series.roundElapsedMs;
  match.started=checkpoint.started;
  if(checkpoint.cursors)match.cursors={...checkpoint.cursors};
  match.seriesRandom=T.rng(checkpoint.random);
  if(checkpoint.remainder!==undefined){
   match.seriesPackets=checkpoint.packets;
   const previous=checkpoint.remainder;
   match.seriesRemainder=typeof previous==='number'
    ?{blue:Math.max(0,previous)*2,red:Math.max(0,-previous)*2}:previous;
  }else{
   // Older checkpoints only record the two whole-team packets. Preserve those in
   // the first volley after a reload, then collect new packets per board.
   for(const team of blockTeams){
    const representative=match.players.find(p=>p.team===team);
    if(representative&&checkpoint.packets?.[team])match.seriesPackets[representative.seat]=checkpoint.packets[team];
   }
   if(match.blockSeries.phase==='playing')match.blockSeries.phaseEndsAt=null;
  }
  return match;
 }
 checkpoint(){
  if(!this.blockSeries)return;
  return {started:this.started,random:this.seriesRandom.state(),packets:this.seriesPackets,remainder:this.seriesRemainder,cursors:{...this.cursors},
   boards:Object.fromEntries(this.players.map(p=>[p.seat,{fall:p.board.fall,clock:p.clock,random:p.board.random.state()}]))};
 }
 aliveCounts(){
  const counts={blue:0,red:0};
  for(const player of this.players)if(!player.board.dead)counts[player.team]++;
  return counts;
 }
 recordElimination(player){
  const series=this.blockSeries;
  if(!series||!player.board.dead||player.eliminationRecorded)return;
  player.eliminationRecorded=true;
  // Rehearsal participants keep their human seats. A filler or a disconnected seat has no one waiting.
  if(series.firstEliminationMs===null&&!player.bot&&player.kind!=='boss'&&player.kind!=='audience-bot')series.firstEliminationMs=series.roundElapsedMs;
 }
 volleyTotals(){
  const total={blue:0,red:0};
  for(const player of this.players)total[player.team]+=volleyLines(this.seriesPackets[player.seat]??[0,0]);
  return total;
 }
 fireVolley(now){
  const series=this.blockSeries, seats=series.seats, totals=this.volleyTotals();
  const unitsPerLine=2*seats.blue*seats.red;
  const gross={blue:2*totals.blue*seats.red,red:2*totals.red*seats.blue};
  // Each team loses half of the overlap. Keep independent integer fractions so
  // even teams that match every attack send garbage in both directions.
  const cancelled=Math.min(gross.blue,gross.red)/2;
  const lines={blue:0,red:0};
  for(const team of blockTeams){
   const units=gross[team]-cancelled+this.seriesRemainder[team];
   lines[team]=Math.floor(units/unitsPerLine);
   this.seriesRemainder[team]=units%unitsPerLine;
   if(lines[team]){
    const hole=Math.floor(this.seriesRandom()*T.W);
    for(const player of this.players){
     if(!player.board.dead&&player.team!==team)player.pending.push({lines:lines[team],hole});
    }
   }
  }
  if(gross.blue||gross.red)series.lastVolley={at:series.volleyAt,lines,cancelled:cancelled/unitsPerLine};
  this.seriesPackets={};
  series.volleyAt+=blockVolleyMs*(1+Math.floor((now-series.volleyAt)/blockVolleyMs));
 }
 startNextRound(now=Date.now(),roster){
  const series=this.blockSeries;
  if(series?.phase!=='break')return;
  const seed=Math.floor(this.seriesRandom()*4294967296);
  if(roster&&series.format==='alliance'){
   const bySeat=new Map(this.players.map(p=>[p.seat,p]));
   for(const member of roster)bySeat.set(member.seat,{...member,bot:member.bot||!!member.inLobby});
   this.players=[...bySeat.values()];
   series.seats=Object.fromEntries(blockTeams.map(team=>[team,this.players.filter(p=>p.team===team).length]));
  }
  for(const player of this.players)Object.assign(player,{board:new T.Board(seed),pending:[],clock:0,score:0,personal:blockPersonalStats(),lastSpinClear:null,eliminationRecorded:false});
  series.round++;series.phase='playing';series.phaseEndsAt=null;series.volleyAt=now+blockVolleyMs;
  this.roundStartedAt=now;series.roundElapsedMs=0;series.firstEliminationMs=null;
  delete series.roundTimingIncomplete;
  this.lastTick=now;
  series.lastVolley=null;this.notice='';this.seriesPackets={};this.seriesRemainder={blue:0,red:0};
  this.cursors={blue:0,red:0};
 }
 advanceSeries(now){
  const series=this.blockSeries;
  if(series.phase==='break'&&series.phaseEndsAt!==null&&now>=series.phaseEndsAt)this.startNextRound(now);
  if(series.phase==='countdown'&&now>=series.phaseEndsAt){
   series.phase='playing';series.phaseEndsAt=null;
   this.roundStartedAt=now;
   series.volleyAt=now+blockVolleyMs;
  }
  if(series.phase!=='playing')return false;
  series.roundElapsedMs=Math.max(0,now-this.roundStartedAt);
  for(const player of this.players)if(player.board.dead)this.recordElimination(player);
  const alive=this.aliveCounts();
  if(!alive.blue||!alive.red){
   const winner=alive.blue?'blue':alive.red?'red':'draw',format=series.format??'alliance';
   const records=this.players.map(p=>({id:p.id,lines:p.board.stats.lines,attack:p.board.stats.sent+p.board.stats.defended,
    ...(format==='alliance'?{rating:blockContributionRating(p.personal,series.creditVersion)}:{})}));
   series.history.push({round:series.round,winner,alive,records,durationMs:series.roundTimingIncomplete?null:series.roundElapsedMs,
    firstEliminationMs:series.roundTimingIncomplete?null:series.firstEliminationMs});
   if(series.history.length>8)series.history.shift();
   if(winner!=='draw')series.score[winner]++;
   this.notice=winner==='draw'?'라운드 무승부':blockTeamLabel(format,winner)+' 라운드 승리';
   series.volleyAt=0;
   if(series.roundLimit?series.round===series.roundLimit:series.score[winner]===2){
    const {blue,red}=series.score;
    const champion=blue===red?'draw':blue>red?'blue':'red';
    const notice=this.warmup?'연습 라운드 종료':champion==='draw'?'경기 무승부':blockTeamLabel(format,champion)+' 경기 승리';
    series.phase='finished';this.finish(champion,notice);
   }else{
    series.phase='break';series.phaseEndsAt=series.roundLimit?null:now+blockBreakMs;
   }
   return false;
  }
  if((series.format??'alliance')==='alliance'&&now>=series.volleyAt)this.fireVolley(now);
  return true;
 }
 settle(player,result){
  if(!result){this.recordElimination(player);this.check();return;}
  if(result.tSpin&&result.lines)player.lastSpinClear={at:Date.now(),lines:result.lines,attack:result.attack};
  if(this.blockSeries?.format==='alliance'&&(!player.bot||player.kind==='boss')){
   player.personal.lines+=result.lines??0;
   player.personal.attack+=result.attack;
  }
  let lines=result.attack;
  while(lines>0&&player.pending.length){const n=Math.min(lines,player.pending[0].lines);player.pending[0].lines-=n;lines-=n;player.board.stats.defended+=n;if(!player.pending[0].lines)player.pending.shift();}
  if(this.blockSeries&&(this.blockSeries.format??'alliance')==='alliance'){
   if(lines){
    const [first,second]=this.seriesPackets[player.seat]??[0,0];
    this.seriesPackets[player.seat]=lines>first?[lines,first]:[first,Math.max(second,lines)];
    player.board.stats.sent+=lines;
   }
  }else{
   const enemies=this.players.filter(p=>p.team!==player.team&&!p.board.dead);
   if(lines&&enemies.length){const target=enemies[this.cursors[player.team]++%enemies.length];target.pending.push({lines,hole:Math.floor(rnd()*10)});player.board.stats.sent+=lines;this.events.push({type:'attack',source:player.kind==='boss'?'ai':player.id,target:target.kind==='boss'?'ai':target.id,lines});}
  }
  let allowance=8;
  while(allowance&&player.pending.length&&!player.board.dead){const item=player.pending[0],n=Math.min(allowance,item.lines);player.board.addGarbage(n,item.hole);item.lines-=n;allowance-=n;this.events.push({type:'garbage',target:player.kind==='boss'?'ai':player.id,lines:n});if(!item.lines)player.pending.shift();}
  if(!player.board.dead)player.board.spawn();
  this.recordElimination(player);
  player.score=player.board.stats.sent;this.check();
 }
 syncRoster(players){
  if(this.status!=='playing')return;
  if(this.blockSeries&&(this.blockSeries.format??'alliance')==='alliance'){
   for(const p of this.players){
    const occupant=players.find(member=>member.id===p.id);
    p.bot=!occupant||occupant.bot||!!occupant.inLobby;
   }
   return;
  }
  if(this.players.every(p=>p.seat)&&players.every(p=>p.seat)){
   for(const p of this.players){
    const occupant=players.find(member=>member.seat===p.seat);
    if(occupant)Object.assign(p,{id:occupant.id,name:occupant.name,bot:occupant.bot||!!occupant.inLobby,kind:occupant.kind,host:occupant.host});
   }
   return;
  }
  for(const p of this.players)if(!players.some(member=>member.id===p.id&&!member.inLobby))p.board.dead=true;
  this.check();
 }
 check(){
  if(this.blockSeries||this.status!=='playing')return;
  const blue=this.players.some(p=>p.team==='blue'&&!p.board.dead),red=this.players.some(p=>p.team==='red'&&!p.board.dead);
  if(blue&&red)return;
  const winner=blue?'blue':red?'red':'draw';
  this.finish(winner,winner==='draw'?'무승부':winner==='blue'?'요망 팀 승리':'나리 팀 승리');
 }
 finish(winner,notice){
  this.status='finished';this.winner=winner;this.notice=notice;
  const boss=this.players.find(p=>p.kind==='boss');
  if(boss&&!this.warmup){
   this.resultLine=window.TetrisCommentary.forResult(this.winner,boss.team);
   this.audioLine=this.resultLine;this.audioSequence++;
  }
 }
 act(id,action,round,pieceSerial){
  if(this.blockSeries&&(round!==this.blockSeries.round||!this.advanceSeries(Date.now())))return false;
  const p=this.players.find(x=>x.id===id&&!x.bot),b=p?.board;if(!b||b.dead||this.status!=='playing')return;
  if(this.tetrisInputVersion===2&&pieceSerial!==undefined&&pieceSerial!==b.pieceSerial)return false;
  const {lock,changed}=b.applyInput(action);
  if(lock||b.dead)this.settle(p,lock);
  return changed;
 }
 tick(){
  const now=Date.now(),dt=Math.min(200,Math.max(0,now-this.lastTick));this.lastTick=now;
  if(this.status!=='playing'||this.blockSeries&&!this.advanceSeries(now))return;
  const series=this.blockSeries;
  const gravityMs=series&&!this.warmup?blockPace(series.roundElapsedMs,series.firstEliminationMs).gravityMs:blockGravityMs[0];
  for(const p of this.players){
   if(p.board.dead)continue;
   if(autoPlays(p)){
    const alliance=this.blockSeries&&(this.blockSeries.format??'alliance')==='alliance';
    p.clock+=dt;
    let result;
    if(p.kind==='boss'&&alliance){
     const pressured=p.pending.length>0||T.boardHeight(p.board)>=12;
     if(p.clock<(pressured?1550:1200))continue;
     result=T.allianceBossDrop(p.board,pressured);
    }else if(p.kind==='boss'){
     const opponents=this.players.filter(o=>o.team!==p.team).length;
     if(p.clock<1000/T.defaultAiPps(opponents))continue;
     result=T.defenseDrop(p.board,p.pending);
    }else{
     const speed=alliance ? .72+(Number(p.seat.split('-')[1])%4)*.04 : .65;
     if(p.clock<1000/speed)continue;
     result=T.autoDrop(p.board,true,this.seriesRandom??rnd);
    }
    p.clock=0;this.settle(p,result);
   }else{const result=p.board.step(dt,false,gravityMs);if(result||p.board.dead)this.settle(p,result);}
   if(this.status!=='playing')break;
  }
  const boss=this.players.find(p=>p.kind==='boss');
  if(boss&&this.status==='playing'){const line=this.react(this.events,T.boardHeight(boss.board),now-this.started);if(line){this.audioLine=line.text;this.audioSequence++;}}
  this.events=[];
 }
 snapshot(){
  const now=Date.now(),series=this.blockSeries,totals=series?this.volleyTotals():null;
  const elapsedMs=series?.phase==='playing'?Math.max(0,now-this.roundStartedAt):series?.roundElapsedMs;
  return {game:this.game,...(this.warmup?{warmup:true}:{}),status:this.status,winner:this.winner,notice:this.notice,resultLine:this.resultLine,audioLine:this.audioLine,audioSequence:this.audioSequence,
  ...(this.tetrisInputVersion===2?{tetrisInputVersion:2}:{}),
  ...(series?{blockSeries:{...series,clockAt:now,roundElapsedMs:elapsedMs,
   ...(!this.warmup&&series.phase==='playing'?{pace:blockPace(elapsedMs,series.firstEliminationMs)}:{}),
   queued:{blue:totals.blue/series.seats.blue,red:totals.red/series.seats.red}}}:{}),
  players:this.players.map(p=>({
  id:p.id,name:p.name,team:p.team,kind:p.kind,seat:p.seat,dead:p.board.dead,grid:p.board.grid.slice(2),
  hiddenGrid:p.board.grid.slice(0,2),current:p.board.current,queue:p.board.queue.slice(),
  ...(this.tetrisInputVersion===2?{pieceSerial:p.board.pieceSerial}:{}),
  hold:p.board.hold,holdUsed:p.board.holdUsed,grounded:p.board.grounded,lockResets:p.board.lockResets,lastRotation:p.board.lastRotation===true,
  ...(p.lastSpinClear&&now-p.lastSpinClear.at<2500?{lastSpinClear:p.lastSpinClear}:{}),
  combo:p.board.combo,b2b:p.board.b2b,stats:{...p.board.stats},...(series?.format==='alliance'?{personal:{...p.personal}}:{}),pendingQueue:p.pending.map(item=>({...item})),
  ghost:p.board.dead?null:p.board.ghostY()-2,pending:p.pending.reduce((n,v)=>n+v.lines,0),score:p.score
 }))};}
}
function autoPlays(player){return player.bot||player.rehearsalBot||player.rehearsalDriver;}
window.MultiplayerGames={...window.WordCredit,WordMatch,BlockMatch,blockContributionRating,wordContributionRanks};
})();

