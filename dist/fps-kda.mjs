export const fpsOnlinePlayMs=180000;
export const fpsOnlineCountdownMs=3000;
export const fpsOnlineResultsMs=10000;
const sides=['blue','red'];
const fields=['kills','deaths','assists'];
export function fpsKda({kills,deaths,assists}){
 return (kills+assists)/Math.max(1,deaths);
}
export function fpsContributionPoints(row){
 const kda=fpsKda(row);
 return Math.round(100*kda/(1+kda));
}
export function individualFpsRow(row){
 return row.personal===null?null:row.personal?{...row,...row.personal}:row;
}
export function fpsCounterattackOpponents(rows){
 return {
  yomang:rows.find(row=>row.team==='blue'&&row.host),
  nari:rows.find(row=>row.team==='blue'&&row.kind==='boss')
 };
}
export function fpsCounterattackComparison(viewer,opponents){
 // Compare the exact KDA fractions before rounding the displayed 100-point ratings.
 function against(opponent){
  if(!viewer||!opponent)return null;
  const difference=(viewer.kills+viewer.assists)*Math.max(1,opponent.deaths)
   -(opponent.kills+opponent.assists)*Math.max(1,viewer.deaths);
  return difference>0?'win':difference<0?'loss':'tie';
 }
 return {yomang:against(opponents.yomang),nari:against(opponents.nari)};
}
export function fpsComparisonLabel(comparison){
 const yomang={win:'요망에게 승리',loss:'요망에게 패배',tie:'요망과 동률'};
 const nari={win:'나리에게 승리',loss:'나리에게 패배',tie:'나리와 동률'};
 return (yomang[comparison.yomang]??'요망 기록 없음')+' · '+(nari[comparison.nari]??'나리 기록 없음');
}
export function summarizeFpsKda(rows){
 const teams=Object.fromEntries(sides.map(team=>[team,{kills:0,deaths:0,assists:0}]));
 for(const row of rows)for(const field of fields)teams[row.team][field]+=row[field];
 const {blue,red}=teams;
 const difference=blue.kills-red.kills;
 for(const team of sides)teams[team].kda=fpsKda(teams[team]);
 return {teams,winner:difference>0?'blue':difference<0?'red':'draw'};
}
