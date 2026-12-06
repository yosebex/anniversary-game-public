import {TRACKS} from '../dist/race-track-art.js';
import {rhythmSkillScores} from './rhythm-match.mjs';
import {countdownMs,simulateHeat} from '../dist/marble-course.mjs';
import {fpsCounterattackComparison,individualFpsRow} from '../dist/fps-kda.mjs';

const finalists=5;
const tiers={
 both:value=>value.yomang==='win'&&value.nari==='win',
 nari:value=>value.nari==='win',
 yomang:value=>value.yomang==='win'
};
const compare=(value,opponent)=>{
 if(!value||!opponent)return null;
 const difference=value[0]*opponent[1]-opponent[0]*value[1];
 return difference>0?'win':difference<0?'loss':'tie';
};
export function selectSkillAward(comparisons){
 const ids=Object.keys(comparisons);
 for(const [tier,eligible] of Object.entries(tiers)){
  const candidateIds=ids.filter(id=>eligible(comparisons[id]));
  if(!candidateIds.length)continue;
  const candidateCount=candidateIds.length,drawn=candidateCount>finalists;
  return {tier,candidateCount,candidateIds,drawn,winners:drawn?[]:[...candidateIds]};
 }
 return {tier:null,candidateCount:0,candidateIds:[],drawn:false,winners:[]};
}

// Already drawn legacy awards, short lists, and a repeated start keep the official result.
export function startMarbleAward(award,now=Date.now()){
 if(!award.drawn||award.winners.length||award.race||!(award.candidateIds?.length>finalists))return award;
 const seed=crypto.getRandomValues(new Uint32Array(1))[0];
 const arrivals=simulateHeat(award.candidateIds,seed).sort((a,b)=>a.finishMs-b.finishMs||a.slot-b.slot);
 const race={version:1,seed,startedAt:now,endsAt:now+countdownMs+arrivals.at(-1).finishMs,
  arrivals:arrivals.map(({id,finishMs})=>({id,finishMs}))};
 return {...award,race,winners:arrivals.slice(0,finalists).map(row=>row.id)};
}

export function publicMarbleAward(award,now=Date.now()){
 const person=id=>({id,name:award.viewers?.[id]??id});
 // Legacy awards have no frozen list; their original tier and winners remain authoritative.
 const ids=award.candidateIds??Object.keys(award.comparisons??{}).filter(id=>tiers[award.tier]?.(award.comparisons[id]));
 const race=award.race;
 const phase=race?(now>=race.endsAt?'finished':'racing'):(award.drawn&&!award.winners.length&&ids.length>finalists?'pending':'awarded');
 return {game:award.game,matchId:award.matchId,tier:award.tier,candidateCount:award.candidateCount,
  candidates:ids.map(person),phase,serverNow:now,
  race:race?{version:race.version,seed:race.seed,startedAt:race.startedAt,endsAt:race.endsAt,
   ...(phase==='finished'?{arrivals:race.arrivals}:{})}:null,
  winners:phase==='racing'?[]:award.winners.map(person)};
}

export function beginSkillSeries(state,roster,viewers){
 const host=roster.find(p=>p.host),nari=roster.find(p=>p.kind==='boss');
 if(!host||!nari)return;
 const series=state.skillSeries??={},game=state.game;
 const continuation=game==='fps'||game==='racing'||game==='rhythm'&&state.rhythmSet?.round>1;
 if(!series[game]||series[game].matchId||!continuation){
  series[game]={yomang:host.id,nari:nari.id,viewers:{},scores:{},comparisons:{},tracks:[]};
 }
 Object.assign(series[game].viewers,viewers);
}

function addScores(series,rows){
 for(const {id,score} of rows){
  if(!Number.isFinite(score)||id!==series.yomang&&id!==series.nari&&!Object.hasOwn(series.viewers,id))continue;
  series.scores[id]=(series.scores[id]??0)+score;
 }
}
function compareAll(series,scores){
 const yomang=scores[series.yomang],nari=scores[series.nari];
 for(const id of Object.keys(series.viewers)){
  if(scores[id])series.comparisons[id]={yomang:compare(scores[id],yomang),nari:compare(scores[id],nari)};
 }
}
function sealSeries(state,series,now,matchId=state.matchId){
 const {game}=state;
 Object.assign(series,{matchId});
 const awards=state.skillAwards??={};
 awards[game]={game,matchId,at:now,...selectSkillAward(series.comparisons),
  viewers:{...series.viewers},comparisons:{...series.comparisons}};
}

function allSpectatorsFinishedFps(state){
 if(state.fpsSet)return !!state.match?.finals;
 const complete=new Set(state.fpsCompletedIds);
 const spectators=state.players.filter(p=>!p.host&&!p.bot);
 return spectators.length>0&&spectators.every(p=>complete.has(p.id));
}

export function settleIdleSkillSeries(state,now){
 const series=state.skillSeries?.fps;
 if(state.game!=='fps'||state.phase!=='lobby'&&!state.match?.finals||!series?.lastMatchId||series.matchId||!allSpectatorsFinishedFps(state))return false;
 sealSeries(state,series,now,state.fpsSet?state.matchId:series.lastMatchId);
 return true;
}

export function recordSkillRound(state,now){
 const {game,match}=state,series=state.skillSeries?.[game];
 if(!series||series.matchId||game==='rhythm'&&match.practice)return;
 if(game==='word'){
  if(match.status!=='finished')return;
  const scores=Object.fromEntries(match.contributions.filter(card=>card?.ranked&&
   Number.isSafeInteger(card.turns)&&card.turns>0&&Number.isSafeInteger(card.score))
   .map(card=>[card.playerId,[card.score,card.turns]]));
  compareAll(series,scores);
 }else if(game==='fps'){
  const present=new Set(state.players.filter(p=>!p.bot&&!p.inLobby).map(p=>p.id));
  const scores=new Map(match.results.rows.filter(row=>row.host||row.kind==='boss'||row.personal||present.has(row.id))
   .map(individualFpsRow).filter(Boolean).map(row=>[row.id,row]));
  const opponents={yomang:scores.get(series.yomang),nari:scores.get(series.nari)};
  for(const id of Object.keys(series.viewers)){
   if(scores.has(id))series.comparisons[id]=fpsCounterattackComparison(scores.get(id),opponents);
  }
  series.lastMatchId=state.matchId;
  if(!allSpectatorsFinishedFps(state))return;
 }else{
  if(game==='tetris'){
   addScores(series,match.players.filter(p=>p?.personal).map(p=>({id:p.id,score:2*p.personal.lines+4*p.personal.attack})));
   if(match.blockSeries.phase!=='finished')return;
  }
  if(game==='rhythm'){
   addScores(series,rhythmSkillScores(match));
   if(state.rhythmSet?.songs[state.rhythmSet.round])return;
  }
  if(game==='racing'){
   const course=match.rounds.at(-1),track=course.track??String(course.round);
   if(!series.tracks.includes(track)){
    series.tracks.push(track);
    addScores(series,course.rows.map(row=>({id:row.id,score:row.points})));
   }
   if(series.tracks.length<TRACKS.length)return;
  }
  compareAll(series,Object.fromEntries(Object.entries(series.scores).map(([id,score])=>[id,[score,1]])));
 }
 sealSeries(state,series,now);
}

export function viewSkillAwards(state,viewer){
 const now=Date.now();
 const awards=Object.values(state.skillAwards??{}).sort((a,b)=>b.at-a.at).map(award=>{
  const visible=publicMarbleAward(award,now);return {
  game:award.game,matchId:award.matchId,tier:award.tier,candidateCount:award.candidateCount,drawn:award.drawn,
  winners:visible.winners.map(p=>p.name),drawPhase:visible.phase,
  me:viewer.host?null:award.comparisons[viewer.id]??null,
  candidate:Boolean(award.tier&&award.comparisons[viewer.id]&&tiers[award.tier](award.comparisons[viewer.id])),
  awarded:visible.winners.some(p=>p.id===viewer.id)
 };});
 const activeId=state.skillSeries?.[state.game]?.matchId;
 const current=(state.phase==='lobby'||activeId===state.matchId)&&awards.find(award=>award.matchId===activeId);
 return {current:current||null,awards};
}
