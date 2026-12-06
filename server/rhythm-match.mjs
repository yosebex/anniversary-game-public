import '../dist/lab-core.js';
import '../dist/demo-rhythm.js';

const {rng,rhythmPlayDuration,rhythmJudgement,rhythmWindows,legacyRhythmWindows,rhythmNotePoints,rhythmScoreMax,rhythmOffsetLimit,rhythmPoints,rhythmHoldReleaseAt,rhythmHoldTickMs,matchStepMs,rhythmChain,rhythmChainJudge,nextSongChain}=globalThis.ArenaLab;
const songs=globalThis.ArenaRhythmRechartsV8;
const legacySong=globalThis.ArenaRhythmSong;
const songById=new Map(songs.map(song=>[song.id,song]));
const chartsByVersion=new Map([
 [1,new Map(globalThis.ArenaRhythmSongs.map(song=>[song.id,song]))],
 [2,new Map(globalThis.ArenaRhythmRecharts.map(song=>[song.id,song]))],
 [3,new Map(globalThis.ArenaRhythmRechartsV3.map(song=>[song.id,song]))],
 [4,new Map(globalThis.ArenaRhythmRechartsV4.map(song=>[song.id,song]))],
 [5,new Map(globalThis.ArenaRhythmRechartsV5.map(song=>[song.id,song]))],
 [6,new Map(globalThis.ArenaRhythmRechartsV6.map(song=>[song.id,song]))],
 [7,new Map(globalThis.ArenaRhythmRechartsV7.map(song=>[song.id,song]))],
 [8,songById]
]);
export const currentRhythmChartVersion=8;
export const supportedRhythmChartVersion=version=>chartsByVersion.has(version)?version:1;
export const rhythmSongChoices=songs.map(({id,title,practice})=>({id,title,...(practice?{practice:true}:{})}));
export const defaultRhythmSongId=songs[0].id;
export const validRhythmSongId=(id,version=currentRhythmChartVersion)=>chartsByVersion.get(version)?.has(id)===true;
export function rhythmSetSongs(version,firstSongId){
 const ids=[...chartsByVersion.get(version).keys()];
 if(version>=7){
  const first=ids.includes(firstSongId)?firstSongId:defaultRhythmSongId;
  return [first,...ids.filter(id=>id!==first&&!songById.get(id).practice)];
 }
 const first=Math.max(0,ids.indexOf(firstSongId));
 return [...ids.slice(first),...ids.slice(0,first)];
}
export function nextRhythmSongId(id,version=currentRhythmChartVersion){
 const ids=[...chartsByVersion.get(version).keys()],index=ids.indexOf(id);
 return ids[index+1]??ids[index]??ids[0];
}
export function rhythmSetProgress(set,round=set.round){
 const scored=ids=>ids.filter(id=>!songById.get(id)?.practice).length;
 return {scoredRound:scored(set.songs.slice(0,round)),scoredTotal:scored(set.songs)};
}
const versionOf=match=>match.chartVersion??1;
const songFor=match=>chartsByVersion.get(versionOf(match))?.get(match.songId)??legacySong;
const startDelayMs=6000, scoreGraceMs=2500, resultsMs=9000;

export const validRhythmDifficulty=value=>typeof value==='string'&&Object.hasOwn(legacySong.charts,value);

const botCharts=new Map();
const blankJudgements=()=>({perfect:0,good:0,ok:0,miss:0});
const judgementCount=stats=>stats.perfect+stats.good+stats.ok+stats.miss;
const botAccuracy={easy:.84,normal:.79,hard:.73,ex:.67};
// Timing distributions are fixed when a song starts. The live host's results are independent.
const featuredPerformers={
 nari:{accuracy:.995,spreadMs:73},
 yomang:{accuracy:.994,spreadMs:83}
};
const chartFor=(match,playerId)=>match.playerDifficulties?.[playerId]??(match.botProfiles?.[playerId]?'normal':match.difficulty);
const difficultyBonus={easy:0,normal:.10,hard:.20,ex:.30};
const previousDifficultyBonus={easy:0,normal:.04,hard:.08,ex:.12};
function scaledScore(match,difficulty,raw){
 if(!match.playerDifficulties)return raw;
 const max=match.precision?rhythmScoreMax:legacySong.charts.normal.length*100;
 const base=Math.min(max,raw*max/(100*songFor(match).charts[difficulty].length));
 const rates=match.difficultyBonus===2?difficultyBonus:match.difficultyBonus===true?previousDifficultyBonus:null;
 const bonus=Math.min(base,max-base)*(rates?.[difficulty]??0);
 return Math.round(base+bonus);
}
function botChart(match,slot){
 const profile=match.botProfiles?.[slot.id],performer=featuredPerformers[profile];
 const song=songFor(match),difficulty=performer?'normal':match.difficulty,{seat,boss}=slot;
 const seedKey=song===legacySong?difficulty+':'+seat+':'+boss:song.id+':'+difficulty+':'+seat+':'+boss;
 const key=versionOf(match)+':'+Boolean(match.precision)+':'+(profile??'default')+':'+seedKey;
 const windows=match.precision?rhythmWindows:legacyRhythmWindows;
 if(botCharts.has(key))return botCharts.get(key);
 const seed=[...seedKey].reduce((value,char)=>Math.imul(31,value)+char.charCodeAt(0),0);
 const random=rng(seed),accuracy=performer?.accuracy??(botAccuracy[difficulty]+(boss ? .10 : 0));
 const spreadMs=performer?.spreadMs??(boss?150:202);
 const cues=song.charts[difficulty].map(([head,lane,tail])=>{
  const delta=Math.round((random()+random()-1)*spreadMs);
  const candidate=rhythmJudgement(delta,windows);
  const hit=random()<accuracy&&!!candidate,at=Math.max(0,head+delta);
  const result=hit?candidate:'miss';
  return {at,lane,until:tail??at+100,hit,finish:tail??at,points:rhythmNotePoints(result,delta,match.precision,versionOf(match)>=6),judgement:{result,at:hit?(tail??at):head+windows.missMs}};
 }).sort((a,b)=>a.at-b.at);
 const completed=cues.filter(cue=>cue.hit).sort((a,b)=>a.finish-b.finish);
 const sums=[0];
 for(const cue of completed)sums.push(sums.at(-1)+cue.points);
 const judgements=cues.map(cue=>({...cue.judgement,head:cue.at})).sort((a,b)=>a.at-b.at);
 const longestCue=cues.reduce((longest,cue)=>Math.max(longest,cue.until-cue.at),0);
 const chart={difficulty,cues,completed,sums,judgements,longestCue};
 botCharts.set(key,chart);
 return chart;
}

function indexAt(items,time,field){
 let left=0,right=items.length;
 while(left<right){
  const mid=(left+right)>>1;
  if(items[mid][field]<time)left=mid+1;
  else right=mid;
 }
 return left;
}

function scoreBot(match,slot,elapsed){
 if(elapsed<=slot.since)return 0;
 const {completed,sums,longestCue}=botChart(match,slot);
 const first=indexAt(completed,slot.since,'finish'),end=indexAt(completed,elapsed+1,'finish');
 let score=sums[end]-sums[first];
 for(let i=first;i<end&&completed[i].finish<slot.since+longestCue;i++){
  if(completed[i].at<slot.since)score-=completed[i].points;
 }
 return score;
}

function botResult(match,slot,elapsed){
 const {cues,difficulty}=botChart(match,slot),stats=blankJudgements();
 for(const cue of cues){
  if(cue.at>=slot.since&&cue.judgement.at<=elapsed)stats[cue.judgement.result]++;
 }
 return {id:slot.id,name:slot.name,team:slot.team,difficulty,stats,raw:scoreBot(match,slot,elapsed)};
}

function scaledBotScore(match,slot,elapsed){
 return scaledScore(match,botChart(match,slot).difficulty,scoreBot(match,slot,elapsed));
}

function mergeBotResult(results,row){
 const key=row.team+':'+row.id,previous=results[key];
 if(previous){
  row.raw+=previous.raw;
  for(const kind of Object.keys(row.stats))row.stats[kind]+=previous.stats[kind];
 }
 results[key]=row;
}

function occupant(player){
 const filling=player.inLobby&&!player.bot;
 return {
  id:filling?'fill:'+player.seat:player.id,
  seat:player.seat,team:player.team,
  name:filling?'봇 '+player.seat.split('-')[1]:player.name,
  bot:!!(player.bot||filling||player.rehearsalBot||player.rehearsalDriver),boss:player.kind==='boss',
  ...((player.rehearsalBot||player.rehearsalDriver)&&!filling?{rehearsalPerformer:true}:{})
 };
}

function elapsedFor(match,now){
 return Math.max(0,Math.min(match.durationMs,now-match.started));
}

export function syncRhythmRoster(match,players,now){
 if(!match?.slots||match.matchFormat==='alliance'||rhythmResultsReady(match,now))return false;
 const elapsed=elapsedFor(match,now);
 let changed=false;
 for(const player of players){
  const next=occupant(player),previous=match.slots[next.seat];
  if(!previous||previous.id===next.id)continue;
  const bank=previous.bank+(previous.bot?scaledBotScore(match,previous,elapsed):0);
  const priorCard=match.scores[previous.id];
  if(previous.bot&&versionOf(match)>=6&&elapsed>previous.since){
   match.botResults??={};
   mergeBotResult(match.botResults,botResult(match,previous,elapsed));
  }
  if(!previous.bot&&priorCard){
   if(versionOf(match)>=6){
    const performance=readPerformance(match,previous.id,previous,priorCard.offsetMs??0);
    performance.settle(elapsed,elapsed===match.durationMs);
    // A held note is unfinished when the player gives up the seat.
    for(const note of Object.keys(performance.snapshot().activeHolds))performance.record('miss',elapsed,Number(note));
    Object.assign(priorCard,performance.snapshot(),{team:previous.team});
   }
   if(elapsed===match.durationMs)priorCard.finishedSeat=previous.seat;
   else {priorCard.chain=rhythmChain();priorCard.judgement=null;delete priorCard.activeHolds;}
  }
  match.slots[next.seat]={...next,bank,since:elapsed};
  if(!next.bot&&match.playerDifficulties&&!Object.hasOwn(match.playerDifficulties,next.id)){
   match.playerDifficulties[next.id]=player.rhythmDifficulty??match.difficulty;
  }
  changed=true;
 }
 return changed;
}

export function createRhythmMatch(difficulty,players,now,chains={},songId=legacySong.id,chartVersion=currentRhythmChartVersion,matchFormat){
 const song=songFor({songId,chartVersion});
 if(song.practice)chains={};
 const participants=players.filter(player=>!player.bot&&!player.rehearsalBot&&!player.rehearsalDriver);
 return {
  game:'rhythm',
  ...(matchFormat==='alliance'?{matchFormat}:{}),
  songId:song.id,
  ...(song.practice?{practice:true}:{}),
  chartVersion,
  holdCombo:true,
  precision:true,
  difficultyBonus:2,
  difficulty,
  botProfiles:Object.fromEntries(players.filter(p=>p.kind==='boss'||p.rehearsalDriver)
   .map(p=>[p.id,p.kind==='boss'?'nari':'yomang'])),
  playerDifficulties:Object.fromEntries(participants.map(player=>[player.id,player.rhythmDifficulty??difficulty])),
  started:now+startDelayMs,
  durationMs:rhythmPlayDuration(song,rhythmOffsetLimit),
  slots:Object.fromEntries(players.map(player=>[player.seat,{...occupant(player),bank:0,since:0}])),
  scores:Object.fromEntries(participants.map(player=>[player.id,{name:player.name,team:player.team,score:0,seq:0,chain:rhythmChain(chains[player.id])}]))
 };
}

export function rhythmMatchExpired(match,now){
 return match?.game==='rhythm'&&now>=match.started+match.durationMs+(versionOf(match)>=6?60000:resultsMs);
}

export function rhythmResultsReady(match,now){
 return match?.game==='rhythm'&&now>=match.started+match.durationMs+scoreGraceMs;
}

// A missing tap is final once its hit window closes. A hold can still be
// completed at its tail, so its deadline can come after several later taps.
const chartDeadlines=new Map(),legacyChartDeadlines=new Map();
function readPerformance(match,id,slot,offsetMs){
 const deadlinesCache=match.precision?chartDeadlines:legacyChartDeadlines;
 const card=match.scores[id]??{},chart=songFor(match).charts[chartFor(match,id)];
 if(!deadlinesCache.has(chart)){
  const deadlines=chart.map(([head,,tail],note)=>({note,head,at:tail===undefined?head+(match.precision?rhythmWindows:legacyRhythmWindows).missMs:tail+25}));
  deadlinesCache.set(chart,deadlines.sort((a,b)=>a.at-b.at||a.note-b.note));
 }
 const bits=card.credited?Uint8Array.from(atob(card.credited),c=>c.charCodeAt(0)):new Uint8Array(Math.ceil(chart.length/8));
 const chain=rhythmChain(card.chain);
 const stats={...blankJudgements(),...card.stats};
 const activeHolds={...card.activeHolds};
 let judgement=card.judgement??null,cursor=card.deadlineCursor??0;
 let maxCombo=Math.max(chain.combo,card.maxCombo??0);
 const seen=note=>!!(bits[note>>3]&(1<<(note%8)));
 function judgeCombo(result,at){
  rhythmChainJudge(chain,result,at);
  maxCombo=Math.max(maxCombo,chain.combo);
 }
 function startHold(note,result,at){
  if(activeHolds[note]!==undefined)return false;
  activeHolds[note]=at+rhythmHoldTickMs;
  judgeCombo(result,at);
  return true;
 }
 function tickHold(note,at){
  const next=activeHolds[note],tail=chart[note][2]+offsetMs;
  if(next===undefined||next>=tail||at<next||at>next+matchStepMs)return false;
  activeHolds[note]+=rhythmHoldTickMs;
  judgeCombo('perfect',at);
  return true;
 }
 function record(result,at,note){
  if(note!==undefined){
   bits[note>>3]|=1<<(note%8);
   stats[result]++;
  }
  if(result==='miss'||activeHolds[note]===undefined)judgeCombo(result,at);
  delete activeHolds[note];
  judgement={result,at};
 }
 function settle(at,ended=false){
  const deadlines=deadlinesCache.get(chart);
  while(cursor<deadlines.length){
   const entry=deadlines[cursor],deadline=entry.at+offsetMs;
   if(!ended&&deadline>=at)break;
   cursor++;
   if(!seen(entry.note)&&(!slot?.since||entry.head+offsetMs>=slot.since))record('miss',Math.max(0,Math.min(deadline+1,match.durationMs)),entry.note);
  }
 }
 function snapshot(){return {chain,maxCombo,judgement,deadlineCursor:cursor,credited:btoa(String.fromCharCode(...bits)),activeHolds,stats};}
 return {seen,startHold,tickHold,record,settle,snapshot};
}

// Attribute each note, including a hold, to the quarter where its head falls.
const sectionIndex=(head,duration)=>Math.min(3,Math.floor(head*4/duration));
function bestSection(song,difficulty,points){
 if(!points?.some(value=>value>0))return null;
 const counts=[0,0,0,0];
 for(const [head] of song.charts[difficulty])counts[sectionIndex(head,song.durationMs)]++;
 let best=null;
 for(let index=0;index<counts.length;index++){
  if(!counts[index])continue;
  const accuracy=points[index]/counts[index];
  if(!best||accuracy>best.accuracy)best={startMs:index*song.durationMs/4,endMs:(index+1)*song.durationMs/4,accuracy};
 }
 return best;
}

function rhythmResults(match){
 const bots={...match.botResults},slots=Object.values(match.slots),active=new Map(slots.filter(slot=>!slot.bot).map(slot=>[slot.id,slot]));
 for(const slot of slots){
  if(slot.bot&&slot.since<match.durationMs)mergeBotResult(bots,botResult(match,slot,match.durationMs));
 }
 const humans=Object.entries(match.scores).map(([id,card])=>{
  const slot=active.get(id);
  let stats=card.stats??blankJudgements(),maxCombo=card.maxCombo??card.chain?.combo??0;
  if(slot){
   const performance=readPerformance(match,id,slot,card.offsetMs??0);
   performance.settle(match.durationMs,true);
   ({stats,maxCombo}=performance.snapshot());
  }
  const difficulty=chartFor(match,id);
  return {id,name:card.name,team:slot?.team??card.team,difficulty,stats,maxCombo,raw:card.score,score:scaledScore(match,difficulty,card.score),
   ...(match.matchFormat==='alliance'?{bestSection:bestSection(songFor(match),difficulty,card.sectionPoints)}:{})};
 });
 const botRows=Object.values(bots).map(row=>({...row,bot:true,score:scaledScore(match,row.difficulty,row.raw)}));
 return [...humans,...botRows].map(({raw,...row})=>({...row,accuracy:judgementCount(row.stats)?Math.min(100,raw/judgementCount(row.stats)):null}));
}

export function rhythmContributionScores(match){
 if(match.practice)return [];
 const scores=Object.entries(match.scores).map(([id,card])=>({id,score:scaledScore(match,chartFor(match,id),card.score)}));
 for(const slot of Object.values(match.slots??{})){
  if(slot.rehearsalPerformer)scores.push({id:slot.id,score:scaledBotScore(match,slot,match.durationMs)});
 }
 return scores;
}

export function rhythmSkillScores(match){
 if(match.practice)return [];
 const scores=rhythmContributionScores(match);
 for(const slot of Object.values(match.slots??{})){
  if(!slot.boss||!slot.bot)continue;
  const performance=botResult(match,slot,match.durationMs);
  scores.push({id:slot.id,score:scaledScore(match,performance.difficulty,performance.raw)});
 }
 return scores;
}

export function finishedRhythmChains(match,now){
 if(match?.game!=='rhythm'||match.practice||now<match.started+match.durationMs)return {};
 const chains={};
 for(const [id,card] of Object.entries(match.scores)){
  const slot=Object.values(match.slots??{}).find(slot=>slot.id===id&&!slot.bot);
  if(!slot&&!card.finishedSeat)continue;
  const performance=readPerformance(match,id,slot,card.offsetMs??0);
  performance.settle(match.durationMs,true);
  const chain=performance.snapshot().chain;
  if(chain.combo>0)chains[id]=nextSongChain(chain,match.durationMs);
 }
 return chains;
}

export function viewRhythmMatch(match,playerId,now){
 const elapsed=now-match.started;
 const status=elapsed<0?'countdown':elapsed<match.durationMs?'playing':rhythmResultsReady(match,now)?'finished':'scoring';
 const scores=Object.entries(match.scores).map(([id,{name,score}])=>({id,name,score:scaledScore(match,chartFor(match,id),score)}));
 const view={
  game:match.game,songId:songFor(match).id,chartVersion:versionOf(match),difficulty:chartFor(match,playerId),started:match.started,durationMs:match.durationMs,holdCombo:match.holdCombo===true,precision:match.precision===true,
  scores,status,practice:match.practice===true,scoreSeq:match.scores[playerId]?.seq??0,scoreOffset:match.scores[playerId]?.offsetMs
 };
 // Rooms already playing when a new version is published can finish with their original rules.
 if(!match.slots){
  const damage=scores.reduce((total,entry)=>total+entry.score,0);
  return {...view,goal:match.goal,damage,winner:status==='finished'?(damage>=match.goal?'humans':'ai'):null};
 }
 const played=elapsedFor(match,now),humanTotals={};
 for(const [id,card] of Object.entries(match.scores)){
  for(const [seat,score] of Object.entries(card.seatCredits??{}))humanTotals[seat]=(humanTotals[seat]??0)+scaledScore(match,chartFor(match,id),score);
 }
 const seats=Object.values(match.slots).map(slot=>{
  const score=slot.bank+(humanTotals[slot.seat]??0)+(slot.bot?scaledBotScore(match,slot,played):0);
  let cues=[],judgements=[],judgement=null;
  if(slot.bot&&status!=='finished'){
   const simulation=botChart(match,slot),chart=simulation.cues;
   const first=indexAt(chart,Math.max(slot.since,played-150-simulation.longestCue),'at');
   const end=indexAt(chart,played+1250,'at');
   cues=chart.slice(first,end).filter(cue=>cue.hit&&cue.until>=played-150).map(({at,lane,until})=>({at,lane,until}));
   const timeline=simulation.judgements,prior=indexAt(timeline,played+1,'at')-1;
   if(prior>=0&&timeline[prior].head>=slot.since)judgement={result:timeline[prior].result,at:timeline[prior].at};
   judgements=timeline.slice(prior+1,indexAt(timeline,played+1300,'at')).filter(item=>item.head>=slot.since).map(({result,at})=>({result,at}));
  }else if(!slot.bot){
   const card=match.scores[slot.id]??{};
   if(card.lastCue)cues=[card.lastCue];
   judgement=card.judgement??null;
   if(slot.id===playerId){
    const performance=readPerformance(match,playerId,slot,card.offsetMs??0);
    // In-flight inputs may still arrive. Project overdue notes for a reloading
    // client without committing them ahead of its queued score packets.
    performance.settle(played);
    const resume=performance.snapshot();
    view.performance={chain:resume.chain,resolved:resume.credited,judgement:resume.judgement,rawScore:card.score??0,since:slot.since,at:played,
     activeHolds:Object.keys(resume.activeHolds).map(Number)};
   }
  }
  return {id:slot.id,seat:slot.seat,team:slot.team,name:slot.name,bot:slot.bot,boss:slot.boss,score,cues,judgement,judgements};
 });
 const teams=Object.fromEntries(['blue','red'].map(team=>[team,seats.filter(seat=>seat.team===team).reduce((total,seat)=>total+seat.score,0)]));
 if(match.matchFormat==='alliance'){
  view.matchFormat=match.matchFormat;
  view.teamCounts={blue:0,red:0};
  for(const seat of seats)view.teamCounts[seat.team]++;
  for(const team of ['blue','red']){
   const count=view.teamCounts[team];
   teams[team]=count?Math.round(100*teams[team]/count)/100:0;
  }
 }
 const winner=status!=='finished'||match.practice?null:teams.blue===teams.red?'draw':teams.blue>teams.red?'blue':'red';
 return {...view,seats,teams,winner,...(status==='finished'&&versionOf(match)>=6?{results:rhythmResults(match)}:{})};
}

export function acceptRhythmScore(match,player,data,now){
 const {sequence,offsetMs,events}=data;
 if(versionOf(match)!==1&&data.chartVersion!==versionOf(match))return {status:409,message:'최신 악보를 불러오려면 새로고침해 주세요.'};
 if(!Number.isSafeInteger(sequence)||sequence<1||!Number.isInteger(offsetMs)||Math.abs(offsetMs)>rhythmOffsetLimit||
    !Array.isArray(events)||!events.length||events.length>48||
    events.some(event=>!event||!Number.isInteger(event.at)||(event.empty!==true&&(!Number.isInteger(event.note)||
    (event.hold!=='tick'&&event.miss!==true&&!Number.isInteger(event.delta)))))){
  return {status:400,message:'합주 점수 형식을 확인해 주세요.'};
 }
 const elapsed=now-match.started;
 const previous=match.scores[player.id]??{name:player.name,score:0,seq:0};
 if(sequence<=previous.seq)return {duplicate:true};
 if(elapsed<0||elapsed>=match.durationMs+scoreGraceMs)return {status:409,message:'합주 점수 집계가 끝났거나 아직 시작하지 않았습니다.'};
 if(sequence!==previous.seq+1)return {status:409,message:'합주 점수 순서를 다시 맞추고 있습니다.'};
 if(previous.offsetMs!==undefined&&previous.offsetMs!==offsetMs)return {status:409,message:'경기 중 싱크 설정이 달라졌습니다.'};
 const chart=songFor(match).charts[chartFor(match,player.id)];
 const alliance=match.matchFormat==='alliance';
 const slot=alliance?Object.values(match.slots).find(seat=>seat.id===player.id):match.slots?.[player.seat];
 if(match.slots&&(!slot||slot.id!==player.id||slot.bot))return {status:409,message:'이 자리에서는 지금 연주할 수 없습니다.'};
 const since=slot?.since??0;
 const seatCredits={...previous.seatCredits};
 const sectionPoints=alliance?[...(previous.sectionPoints??[0,0,0,0])]:null;
 const performance=readPerformance(match,player.id,slot,offsetMs);
 // The client resolves holds and overdue taps within the same simulation step.
 // Leave that step to its explicit events, which arrive in their original order.
 const settleForEvent=at=>performance.settle(at-(match.holdCombo?matchStepMs:0));
 let score=previous.score,lastAt=previous.lastAt??0,lastCue=previous.lastCue;
 for(const event of events){
  const {at,note,delta}=event;
  if(at<lastAt||at<since||at>match.durationMs||at>elapsed+350||at<elapsed-15000)continue;
  if(event.empty===true){
   if(match.precision)continue;
   settleForEvent(at);
   performance.record('miss',at);
   const penalty=Math.min(rhythmPoints.emptyPenalty,slot?(seatCredits[slot.seat]??0):score);
   score-=penalty;
   if(slot)seatCredits[slot.seat]=(seatCredits[slot.seat]??0)-penalty;
   lastAt=at;
   continue;
  }
  const entry=chart[note];
  if(!entry||performance.seen(note))continue;
  const [start,lane,end]=entry,head=start+offsetMs;
  const windows=match.precision?rhythmWindows:legacyRhythmWindows;
  const result=event.miss===true?'miss':rhythmJudgement(delta,windows);
  if(event.hold!==undefined){
   if(!match.holdCombo||end===undefined||(since>0&&head<since))continue;
   settleForEvent(at);
   if(performance.seen(note))continue;
   if(event.hold==='start'&&event.miss!==true&&result&&Math.abs(at-head-delta)<=2){
    if(performance.startHold(note,result,at))lastAt=at;
   }else if(event.hold==='tick'&&performance.tickHold(note,at))lastAt=at;
   continue;
  }
  if(!result)continue;
  if(event.miss===true){
   const timedMiss=match.precision&&Number.isInteger(delta)&&Math.abs(delta)>windows.okMs
    &&Math.abs(delta)<=windows.missMs&&Math.abs(at-head-delta)<=2;
   if(!timedMiss&&at<Math.min(match.durationMs,head+(end===undefined?windows.missMs:-windows.missMs)))continue;
   settleForEvent(at);
   if(!performance.seen(note))performance.record('miss',at,note);
   lastAt=at;
   continue;
  }
  if(end===undefined?Math.abs(at-head-delta)>2:at<rhythmHoldReleaseAt(head,end+offsetMs,delta)-2||at>end+offsetMs+25)continue;
  settleForEvent(at);
  if(performance.seen(note))continue;
  performance.record(result,at,note);
  const points=rhythmNotePoints(result,delta,match.precision,versionOf(match)>=6);
  score+=points;
  if(sectionPoints)sectionPoints[sectionIndex(start,songFor(match).durationMs)]+=points;
  if(slot)seatCredits[slot.seat]=(seatCredits[slot.seat]??0)+points;
  lastCue={lane,at,until:at+120};
  lastAt=at;
 }
 match.scores[player.id]={name:player.name,team:slot?.team??player.team,score,seq:sequence,lastAt,offsetMs,seatCredits,lastCue,...performance.snapshot(),...(sectionPoints?{sectionPoints}:{})};
 return {duplicate:false};
}
