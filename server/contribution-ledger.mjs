import {fpsContributionPoints,fpsCounterattackComparison,fpsCounterattackOpponents,individualFpsRow} from '../dist/fps-kda.mjs';
import {pointTable} from '../dist/kart-rules.mjs';
import {tetrisRating,tetrisRoundCredit} from '../dist/tetris-credit.mjs';
import {rhythmContributionScores,rhythmResultsReady,rhythmSetProgress,rhythmSetSongs} from './rhythm-match.mjs';
import {beginSkillSeries,recordSkillRound} from './skill-awards.mjs';
import {eventCredit} from './event-room.mjs';
import wordCredit from '../dist/word-credit.js';

// A complete scheduled set is worth up to 100 points per discipline.
const roundsPerSet={word:7,tetris:5,fps:1,rhythm:4,racing:5};
const unitsPerPoint=140;
const rating=value=>Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):0;
const points=units=>Math.round(units/unitsPerPoint);
const activeViewers=roster=>Object.fromEntries(roster.filter(p=>p.team==='red'&&!p.bot&&!p.host&&!p.inLobby).map(p=>[p.id,p.name]));

export function beginContributions(state,roster){
 delete state.contributionProgress;
 if(state.openingWarmup||state.matchFormat!=='alliance'||!roundsPerSet[state.game]||state.game==='rhythm'&&state.match?.practice)return;
 const viewers=activeViewers(roster);
 if(!Object.keys(viewers).length)return;
 state.contributionProgress={matchId:state.matchId,round:0,viewers};
 beginSkillSeries(state,roster,viewers);
}

export function addRoundViewers(state,roster){
 if(!state.contributionProgress){beginContributions(state,roster);return;}
 const viewers=activeViewers(roster);
 Object.assign(state.contributionProgress.viewers,viewers);
 if(state.game==='tetris'){
  // A withdrawal during play keeps the participant's earned score. A seat
  // already withdrawn at the next start plays that whole round by itself.
  state.contributionProgress.tetrisWithdrawn=(state.allianceLineup??[]).filter(p=>p.withdrawn).map(p=>p.id);
 }
 const series=state.skillSeries?.[state.game];
 if(series)Object.assign(series.viewers,viewers);
}

function wordPerformance(match,progress){
 const previous=progress.word??{},current={...previous},ratings=[];
 for(const card of match.contributions){
  if(!card?.ranked||!Object.hasOwn(progress.viewers,card.playerId)||!Number.isSafeInteger(card.turns)||
     card.turns<1||!Number.isSafeInteger(card.score))continue;
  const id=card.playerId,prior=previous[id]??{score:0,turns:0};
  current[id]={score:card.score,turns:card.turns};
  if(card.turns>prior.turns)ratings.push([id,(card.score-prior.score)/(card.turns-prior.turns)]);
 }
 progress.word=current;
 return ratings;
}

function credit(state,progress,id,units,rounds=1){
 eventCredit(state,id,progress.viewers[id],units);
 const game=state.game,ledger=state.contributionLedger??={};
 const record=ledger[id]??={name:progress.viewers[id],total:0,rounds:0,games:{},latest:null};
 record.total+=units;
 record.rounds+=rounds;
 record.games[game]=(record.games[game]??0)+units;
 record.latest={game,units};
}

// Only rounds spent at the table without an offered turn can be made up.
// Use all played rounds for the estimate, so the position of a bye doesn't affect the score.
export function closeWordOpportunities(state){
 const progress=state.contributionProgress;
 if(state.game!=='word'||!progress?.wordOpportunities)return;
 for(const [id,record] of Object.entries(progress.wordOpportunities)){
  if(!record.played||!record.waiting)continue;
  const units=Math.round(record.earned*record.waiting/record.played);
  const latestUnits=record.lastRound===progress.round?state.contributionLedger[id].latest.units:0;
  credit(state,progress,id,units,record.waiting);
  state.contributionLedger[id].latest.units+=latestUnits;
  record.earned+=units;
  record.waiting=0;
 }
}

function settleWordRound(state,progress,round){
 if(progress.round>0&&!progress.wordOpportunities)progress.partialWordHistory=true;
 const match=state.match,played=new Map(wordPerformance(match,progress));
 const waiting=new Set(Array.isArray(match.unofferedViewerIds)?match.unofferedViewerIds:[]);
 const withdrawn=new Set((state.allianceLineup??[]).filter(p=>p.withdrawn).map(p=>p.id));
 const opportunities=progress.wordOpportunities??={};
 for(const id of Object.keys(progress.viewers)){
  const record=opportunities[id]??={earned:0,played:0,waiting:0};
  if(played.has(id)){
   const units=rating(played.get(id))*(unitsPerPoint/roundsPerSet.word);
   credit(state,progress,id,units);
   record.earned+=units;
   record.played++;
   record.lastRound=round;
   record.lastUnits=units;
  }else if(waiting.has(id)&&!withdrawn.has(id)){
   record.waiting++;
   record.lastWaitingRound=round;
  }
 }
}

// The last credit persists across rounds and games. Only show it when this set
// recorded a played turn in this specific round. Keep fractional points here.
export function viewWordRoundCredit(state,viewerId,roster=state.players??[]){
 const {match,matchId,contributionProgress:progress}=state;
 if(match?.game!=='word'||!['break','finished'].includes(match.status))return null;
 const round=match.round,entries={},totals={},playedViewerIds=[];
 if(progress&&(progress.matchId!==matchId||progress.round!==round))return null;
 const priorWait=new Set(match.unofferedViewerIds??[]);
 for(const id of Object.keys(progress?.viewers??{})){
  const record=progress.wordOpportunities?.[id];
  totals[id]=progress.partialWordHistory||!progress.wordOpportunities?null:(record?.earned??0)/unitsPerPoint;
  if(!record)continue;
  if(record.played>0)playedViewerIds.push(id);
  const latest=state.contributionLedger?.[id]?.latest;
  if(record.lastRound===round){
   const units=record.lastUnits??(match.status==='break'&&latest?.game==='word'?latest.units:null);
   const amount=units!==null?units/unitsPerPoint:wordCredit.wordPlayedRoundCredit(match,match.contributions?.find(c=>c.ranked&&c.playerId===id));
   if(amount!==null)entries[id]={status:'credited',points:amount};
  }else if(match.status==='break'&&(record.lastWaitingRound===round || (record.lastWaitingRound===undefined && record.waiting>0 &&
    priorWait.has(id) && !state.allianceLineup?.some(p=>p.id===id&&p.withdrawn)))){
   // Rooms settled before lastWaitingRound was saved still have the round's waiting list.
   entries[id]={status:'waiting'};
  }
 }
 const ranks=wordCredit.wordCreditRanks(match,roster,state.eventMode!=='official',{entries,totals},playedViewerIds);
 if(viewerId===null)return {matchId,round,entries,totals,ranks};
 return {matchId,round,entries:Object.hasOwn(entries,viewerId)?{[viewerId]:entries[viewerId]}:{},
  totals:Object.hasOwn(totals,viewerId)?{[viewerId]:totals[viewerId]}:{},ranks};
}

function completedRound(state,now){
 const match=state.match;
 if(match?.game==='word'&&['break','finished'].includes(match.status)&&Array.isArray(match.contributions))return match.round;
 if(match?.game==='tetris'&&['break','finished'].includes(match.blockSeries?.phase)&&Array.isArray(match.players))return match.blockSeries.round;
 if(match?.game==='fps'&&match.status==='finished'&&Array.isArray(match.results?.rows))return 1;
 if(match?.game==='rhythm'&&!match.practice&&rhythmResultsReady(match,now))return 1;
 if(match?.game==='racing'&&match.rounds?.length)return match.rounds.length;
 return 0;
}

export function settleContributions(state,now){
 const progress=state.contributionProgress;
 if(!progress||progress.matchId!==state.matchId||state.match?.game!==state.game)return false;
 const round=completedRound(state,now);
 if(!Number.isSafeInteger(round)||round<=progress.round)return false;
 const match=state.match;
 let scores=[];
 if(match.game==='word')settleWordRound(state,progress,round);
 if(match.game==='tetris'){
  const withdrawn=new Set(progress.tetrisWithdrawn);
  const version=match.blockSeries.creditVersion??1;
  scores=match.players.filter(row=>row?.personal&&!withdrawn.has(row.id)).map(row=>[row.id,tetrisRating(row.personal.lines,row.personal.attack,version)]);
  (progress.tetrisRounds??={})[round]={};
 }
 if(match.game==='fps'){
  const present=new Set(state.players.filter(p=>!p.bot&&!p.inLobby).map(p=>p.id));
  scores=match.results.rows.filter(row=>row.personal||present.has(row.id)).map(individualFpsRow).filter(Boolean)
   .map(row=>[row.id,fpsContributionPoints(row)]);
 }
 if(match.game==='rhythm')scores=rhythmContributionScores(match).map(row=>[row.id,row.score/10000]);
 if(match.game==='racing'){
  const course=match.rounds.at(-1),series=state.skillSeries?.racing;
  if(series?.tracks.length&&!series.contributionUnits)series.partialContributionHistory=true;
  for(const row of course.rows){
   if(series?.creditedTracks?.[row.id]?.includes(course.track))row.previouslyCredited=true;
   else scores.push([row.id,row.contributionRating??row.points*100/pointTable[0]]);
  }
 }

 const roundCount=match.game==='rhythm'&&match.chartVersion>=7
  ?rhythmSetProgress(state.rhythmSet??{songs:rhythmSetSongs(match.chartVersion),round:1}).scoredTotal:roundsPerSet[match.game];
 for(const [id,value] of new Map(scores)){
  if(!Object.hasOwn(progress.viewers,id))continue;
  const earned=rating(value),units=earned*(unitsPerPoint/roundCount);
  credit(state,progress,id,units);
  if(match.game==='tetris')progress.tetrisRounds[round][id]=earned;
  if(match.game==='fps'&&state.fpsSet){
   const rounds=state.fpsSet.creditedRounds??={};
   (rounds[match.round]??={})[id]=units/unitsPerPoint;
  }
  if(match.game==='racing'&&state.skillSeries?.racing){
   const series=state.skillSeries.racing,earned=series.contributionUnits??={};
   earned[id]=(earned[id]??0)+units;
   const track=match.rounds.at(-1).track;
   if(track){
    const tracks=series.creditedTracks??={};
    (tracks[id]??=[]).push(track);
   }
  }
 }
 recordSkillRound(state,now);
 progress.round=round;
 if(match.game==='word'&&match.status==='finished')closeWordOpportunities(state);
 return true;
}

export function viewTetrisRoundCredit(state,viewerId){
 const {match,matchId,contributionProgress:progress}=state;
 if(match?.game!=='tetris'||progress&&(progress.matchId!==matchId||progress.round!==match.blockSeries?.round))return null;
 const result=tetrisRoundCredit(match,{practice:state.eventMode!=='official',viewerIds:Object.keys(progress?.viewers??{}),
  creditedRounds:progress?.tetrisRounds,hostId:state.hostId,bossId:state.players?.find(p=>p.kind==='boss')?.id});
 if(!result)return null;
 const own=scores=>viewerId===null?scores:Object.hasOwn(scores,viewerId)?{[viewerId]:scores[viewerId]}:{};
 return {matchId,round:result.round,entries:own(result.entries),totals:own(result.totals),ranks:result.ranks};
}

// Actual viewer scores come from the settled ledger. Practice fillers are
// calculated from the same formula and never written to attendance or awards.
export function viewFpsRoundCredit(state,viewerId){
 const set=state.fpsSet;
 if(state.game!=='fps'||!set?.heats?.length)return null;
 const current=set.heats.length,entries={},totals={},opponents={},comparisons={};
 for(const [index,heat] of set.heats.entries()){
  const round=index+1,posted=set.creditedRounds?.[round];
  const rows=heat.rows.map(individualFpsRow).filter(Boolean);
  const heatOpponents=fpsCounterattackOpponents(rows);
  for(const [role,row] of Object.entries(heatOpponents)){
   if(!row)continue;
   const record=opponents[role]??={id:row.id,rounds:0,ratingSum:0};
   record.rounds++;
   record.ratingSum+=fpsContributionPoints(row);
  }
  for(const row of rows){
   if(row.team!=='red'||viewerId!==null&&row.id!==viewerId)continue;
   const simulated=state.eventMode!=='official'&&row.kind==='audience-bot';
   const amount=simulated?fpsContributionPoints(row):posted?.[row.id];
   if(Number.isFinite(amount)){
    totals[row.id]=(totals[row.id]??0)+amount;
    if(round===current)entries[row.id]=amount;
   }else{
    // Earlier rooms saved confirmed skill comparisons before per-heat credit was stored.
    if(posted||row.bot||!Object.hasOwn(state.skillSeries?.fps?.comparisons??{},row.id))continue;
   }
   comparisons[row.id]={round,...fpsCounterattackComparison(row,heatOpponents)};
  }
 }
 for(const record of Object.values(opponents))record.averageRating=Math.round(record.ratingSum/record.rounds);
 return {round:current,entries,totals,opponents,comparisons};
}

export function finalSetContribution(state,viewerId){
 if(state.game==='word'&&state.match?.status==='finished'){
  const progress=state.contributionProgress;
  if(progress?.wordOpportunities&&!progress.partialWordHistory&&Object.hasOwn(progress.viewers,viewerId)){
   return points(progress.wordOpportunities[viewerId]?.earned??0);
  }
 }
 if(state.game==='racing'&&state.match?.status==='finished'){
  const series=state.skillSeries?.racing;
  if(series?.matchId===state.matchId&&series.contributionUnits&&!series.partialContributionHistory&&Object.hasOwn(series.viewers,viewerId)){
   return points(series.contributionUnits[viewerId]??0);
  }
 }
 return null;
}

export function viewContributions(ledger,viewerId){
 const rows=Object.entries(ledger??{}).map(([id,row])=>({
  id,name:row.name,points:points(row.total),rounds:row.rounds,
  games:Object.fromEntries(Object.entries(row.games).map(([game,units])=>[game,points(units)]))
 })).sort((a,b)=>ledger[b.id].total-ledger[a.id].total||a.name.localeCompare(b.name,'ko'));
 let rank=0;
 for(const [index,row] of rows.entries()){
  if(index===0||ledger[row.id].total!==ledger[rows[index-1].id].total)rank=index+1;
  row.rank=rank;
 }
 const current=viewerId&&ledger?.[viewerId];
 const me=viewerId?{points:points(current?.total??0),rank:rows.find(row=>row.id===viewerId)?.rank??null,
  latest:current?{game:current.latest.game,points:points(current.latest.units)}:null}:null;
 return {rows,me};
}
