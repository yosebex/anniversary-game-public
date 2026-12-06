import {applyEvents} from './event-registry.mjs';
import {matchRoster} from './lobby-roster.mjs';
import {rhythmResultsReady,viewRhythmMatch} from './rhythm-match.mjs';
import {TRACKS} from '../dist/race-track-art.js';

// Room changes and their event receipts commit together. A later request can
// finish delivering receipts after a disconnect or a failed registry write.
export function enqueueEvent(state,action,at=Date.now()){
 (state.eventReceipts??=[]).push({...action,at});
}
export async function deliverReceipts(db,row,state){
 if(!state.eventReceipts?.length)return;
 await applyEvents(db,state.eventReceipts);
 delete state.eventReceipts;
 await db.prepare('UPDATE arena_rooms SET state = ?, revision = revision + 1, updated_at = ? WHERE code = ? AND revision = ?')
  .bind(JSON.stringify(state),Date.now(),row.code,row.revision).run();
}

export function launchEventSport(state,now,seriesId,opensWithPractice=false){
 if(state.eventMode!=='official'||state.matchFormat!=='alliance'){delete state.activeEventSport;return;}
 const games=state.officialSports??={},game=state.game;
 if(!games[game]||games[game].seriesId!==seriesId){
  games[game]={seriesId,units:{},legs:{},lastRound:null};
  (state.eventSeriesCount??={})[game]=(state.eventSeriesCount?.[game]??0)+1;
 }
 state.activeEventSport=game;
 if(opensWithPractice){
  if(game==='rhythm')games[game].awaitingScoredSong=true;
  else games[game].awaitingScoredRound=true;
 }
 if(!opensWithPractice)enqueueEvent(state,{kind:'openSeries',game,seriesId:games[game].seriesId},now);
}

export function eventCredit(state,id,name,units){
 const sport=state.officialSports?.[state.activeEventSport];
 if(!sport||sport.finished)return;
 const member=Object.values(state.members??{}).find(m=>m.id===id);
 if(!member?.eventId)return;
 const entry=sport.units[member.eventId]??={id:member.eventId,name,units:0};
 entry.units+=units;
 sport.scoresChanged=true;
}

function roundKey(state,match,now){
 if(state.game==='fps'&&(!match.playStartsAt||now<match.playStartsAt))return null;
 if(state.game==='racing'&&match.status==='countdown')return null;
 if(state.game==='rhythm'&&now<match.started)return null;
 return state.matchId+'/'+(match.blockSeries?.round??match.round??1);
}
function recordTeamResult(state,sport,now){
 const {game,match}=state;
 let scores;
 if(game==='word'&&match.status==='finished')scores=match.scores;
 if(game==='tetris'&&match.blockSeries?.phase==='finished')scores=match.blockSeries.score;
 if(game==='fps'&&match.finals)scores={blue:match.finals.teams.blue.kills,red:match.finals.teams.red.kills};
 if(game==='racing'&&match.status==='finished'){
  for(const course of match.rounds??[]){
   if(sport.legs[course.track])continue;
   const totals={blue:0,red:0};
   for(const row of course.rows)totals[row.team]+=row.points;
   for(const team of ['blue','red'])totals[team]/=Math.max(1,match.teamCounts?.[team]??1);
   sport.legs[course.track]=totals;
  }
  if(Object.keys(sport.legs).length===TRACKS.length)scores=sumLegs(sport);
 }
 if(game==='rhythm'&&rhythmResultsReady(match,now)){
  sport.legs[match.songId]??=viewRhythmMatch(match,'',now).teams;
  if(!state.rhythmSet?.songs[state.rhythmSet.round])scores=sumLegs(sport);
 }
 if(!scores||!Number.isFinite(scores.blue)||!Number.isFinite(scores.red))return;
 const {blue,red}=scores;
 // Word penalties can take a side below zero. Shift both by the same
 // amount before computing their shares to preserve the winning side.
 const floor=Math.min(0,blue,red),total=blue+red-2*floor;
 const aiShare=total?(blue-floor)/total:0.5;
 enqueueEvent(state,{kind:'result',game,seriesId:sport.seriesId,resultId:state.matchId,
  winner:blue===red?'draw':blue>red?'ai':'viewers',aiShare,viewerShare:1-aiShare},now);
 sport.finished=true;
}
function sumLegs(sport){
 const scores={blue:0,red:0};
 for(const leg of Object.values(sport.legs)){scores.blue+=leg.blue;scores.red+=leg.red;}
 return scores;
}
export function captureEventRound(state,now=Date.now()){
 const {game,match}=state,sport=state.officialSports?.[state.activeEventSport];
 if(!match||!sport||state.activeEventSport!==game||state.openingWarmup||game==='rhythm'&&match.practice)return;
 if(sport.awaitingScoredSong||sport.awaitingScoredRound){
  enqueueEvent(state,{kind:'openSeries',game,seriesId:sport.seriesId},now);
  delete sport.awaitingScoredSong;
  delete sport.awaitingScoredRound;
 }
 const roundId=roundKey(state,match,now);
 if(roundId&&!sport.finished&&sport.lastRound!==roundId){
  const players=matchRoster(state).filter(p=>p.eventId&&!p.bot&&!p.inLobby&&!p.host);
  const orders=new Map(Object.values(state.members??{}).map((member,i)=>[member.id,member.roomJoinOrder??i+1]));
  enqueueEvent(state,{kind:'attend',roundId,game,seriesId:sport.seriesId,
   entrants:players.map(p=>({id:p.eventId,name:p.name,joinOrder:orders.get(p.id)}))},now);
  sport.lastRound=roundId;
 }
 if(sport.scoresChanged){
  enqueueEvent(state,{kind:'score',sourceId:sport.seriesId,game,seriesId:sport.seriesId,
   entries:Object.values(sport.units).map(entry=>({...entry}))},now);
  delete sport.scoresChanged;
 }
 const award=state.skillAwards?.[game];
 if(award?.matchId===state.matchId&&sport.sealed!==award.matchId){
  const eventIds=Object.fromEntries(Object.values(state.members??{}).filter(m=>m.eventId).map(m=>[m.id,m.eventId]));
  enqueueEvent(state,{kind:'sealAward',seriesId:sport.seriesId,game,award:{...award,eventIds,roomCode:state.code}},now);
  sport.sealed=award.matchId;
 }
 if(!sport.finished)recordTeamResult(state,sport,now);
}
