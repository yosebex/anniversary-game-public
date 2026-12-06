(()=>{
'use strict';
function wordContributionRating(card){
 if(!card?.turns)return 0;
 return Math.min(100,Math.max(0,Math.round(card.score/card.turns)));
}
function wordSetRatingSum(round,base,card){
 if(!card?.turns)return 0;
 if(round===1||card.turns===1)return wordContributionRating(card);
 if(!base)return null;
 const prior=base.cards[card.id??card.playerId];
 if(!prior?.turns)return wordContributionRating(card);
 // Old snapshots can recover a previous total when it covers just one round or turn.
 const previous=prior.ratingSum??(round===2||prior.turns===1?wordContributionRating(prior):null);
 if(previous===null)return null;
 return previous+wordContributionRating({score:card.score-prior.score,turns:card.turns-prior.turns});
}
function wordSetCredit(match,card){
 const sum=wordSetRatingSum(match.round,match.roundScoreBase,card);
 return sum===null?null:sum/7;
}
function wordPlayedRoundCredit(match,card){
 if(!card?.turns||(!match.roundScoreBase&&match.round!==1))return null;
 const prior=match.roundScoreBase?.cards[card.id??card.playerId];
 const turns=card.turns-(prior?.turns??0);
 return turns>0?wordContributionRating({turns,score:card.score-(prior?.score??0)})/7:null;
}
function places(scores){
 const rows=Array.from(scores).sort((a,b)=>b[1]-a[1]);
 let rank=0;
 return Object.fromEntries(rows.map(([id,score],index)=>{
  if(index===0||score!==rows[index-1][1])rank=index+1;
  return [id,rank];
 }));
}
function wordCreditRanks(match,roster,practice,receipt,playedViewerIds){
 if(receipt?.ranks)return receipt.ranks;
 return rankWordCredits(match,roster,{includeAI:practice,includeBots:practice},receipt,playedViewerIds);
}
// The host sees both AI seats on the same scale as the official viewer results.
// Use the settled viewer totals, including any last-round makeup credit.
function wordHostComparisonRanks(match,roster,receipt){
 const rankedViewers=receipt?.ranks&&new Set([...Object.keys(receipt.ranks.round),...Object.keys(receipt.ranks.total)]);
 return rankWordCredits(match,roster,{includeAI:true,includeBots:false},receipt,rankedViewers);
}
function rankWordCredits(match,roster,{includeAI,includeBots},receipt,playedViewerIds){
 const round=new Map(),total=new Map(),members=new Map(roster.map(p=>[p.id,p]));
 if(playedViewerIds){
  for(const id of playedViewerIds){
   const entry=receipt.entries[id],earned=receipt.totals[id];
   if(entry?.status==='credited')round.set(id,entry.points);
   if(Number.isFinite(earned))total.set(id,earned);
  }
 }
 for(const card of match.contributions??[]){
  if(!card?.playerId||!card.turns)continue;
  const id=card.playerId,member=members.get(id),team=card.team??member?.team;
  const audienceBot=member?.kind==='audience-bot'||/^audience-bot-\d+$/.test(id);
  const simulated=includeAI&&team==='blue'&&card.ranked||includeBots&&audienceBot&&!card.ranked;
  const viewer=card.ranked&&!audienceBot&&team!=='blue'&&(team==='red'||Object.hasOwn(receipt?.totals??{},id));
  if(!simulated&&(!viewer||playedViewerIds))continue;
  const entry=viewer?receipt?.entries?.[id]:null;
  const recorded=viewer&&Object.hasOwn(receipt?.totals??{},id);
  // Only an official receipt includes adjustments for eligible waits at the end of the set.
  const totalCredit=recorded?receipt.totals[id]:viewer&&match.status==='finished'?null:wordSetCredit(match,card);
  const roundCredit=entry?.status==='credited'?entry.points:entry||recorded?null:wordPlayedRoundCredit(match,card);
  if(Number.isFinite(roundCredit))round.set(id,roundCredit);
  if(Number.isFinite(totalCredit))total.set(id,totalCredit);
 }
 return {round:places(round),total:places(total)};
}
const scoring={wordContributionRating,wordSetRatingSum,wordSetCredit,wordPlayedRoundCredit,wordCreditRanks,wordHostComparisonRanks};
if(typeof module!=='undefined'&&module.exports)module.exports=scoring;
else window.WordCredit=scoring;
})();
