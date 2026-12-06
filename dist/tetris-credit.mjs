import './tetris-scoring.js';
export const {TETRIS_CREDIT_VERSION,tetrisRating}=globalThis.TetrisScoring;
const roundsPerSet=5;

function places(scores){
 const sorted=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
 let rank=0;
 return Object.fromEntries(sorted.map(([id,score],index)=>{
  if(!index||score!==sorted[index-1][1])rank=index+1;
  return [id,rank];
 }));
}

// Receipts store each real viewer's settled integer rating. Earlier rooms
// retained the same personal rating in round history. Only a dedicated
// rehearsal bot uses the entire seat's lines and attacks.
export function tetrisRoundCredit(match,{practice=false,viewerIds=[],creditedRounds={},hostId,bossId}={}){
 if(match?.warmup)return null;
 const series=match?.blockSeries,round=series?.round;
 if(!['break','finished'].includes(series?.phase)||!Number.isInteger(round)||round<1||round>roundsPerSet)return null;
 const version=series.creditVersion??1;
 const viewers=new Set(viewerIds),roster=Array.isArray(match.players)?match.players:null;
 const players=new Map((roster??[]).filter(p=>p?.id).map(p=>[p.id,p]));
 const history=new Map((Array.isArray(series.history)?series.history:[]).filter(Boolean).map(heat=>[heat.round,heat.records]));
 const entries={},sums=new Map(),unknown=new Set();
 let viewerHistoryComplete=true,practiceHistoryComplete=true;
 for(let number=1;number<=round;number++){
  const current=number===round;
  const posted=creditedRounds[number],records=history.get(number)??(current?roster:null);
  const ratings=new Map(Object.entries(posted??{}));
  if(!Array.isArray(records)){
   if(!posted)viewerHistoryComplete=false;
   practiceHistoryComplete=false;
  }else for(const record of records){
   if(!record?.id)continue;
   const {id}=record,player=players.get(id);
   const filler=practice&&(record.kind==='audience-bot'||player?.kind==='audience-bot'||/^audience-bot-\d+$/.test(id));
   const opponent=practice&&(id===hostId||id===bossId||record.team==='blue'||player?.team==='blue');
   if(!filler&&!opponent&&(!viewers.has(id)||posted))continue;
   const seat=current?player:null;
   if(filler){
    const lines=record.lines??seat?.stats?.lines;
    const attack=record.attack??(seat?.stats&&(seat.stats.sent+seat.stats.defended));
    ratings.set(id,tetrisRating(lines,attack,version));
   }else{
    const personal=seat?.personal;
    ratings.set(id,Number.isFinite(record.rating)?record.rating:tetrisRating(personal?.lines,personal?.attack,version));
   }
  }
  for(const [id,rating] of ratings){
   if(!Number.isFinite(rating)){unknown.add(id);continue;}
   if(current)entries[id]=rating/roundsPerSet;
   sums.set(id,(sums.get(id)??0)+rating);
  }
 }
 const totals={};
 for(const [id,sum] of sums){
  if(!unknown.has(id)&&(viewers.has(id)?viewerHistoryComplete:practiceHistoryComplete))totals[id]=sum/roundsPerSet;
 }
 return {round,entries,totals,ranks:{round:places(entries),total:places(totals)}};
}
