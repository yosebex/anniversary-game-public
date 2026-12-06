import {fpsContributionPoints, individualFpsRow, summarizeFpsKda} from './fps-kda.mjs';

export function aggregateFpsResults(heats){
 const players=new Map();
 for(const heat of heats){
  for(const seat of heat.rows){
   const row=individualFpsRow(seat);
   if(!row)continue;
   let total=players.get(row.id);
   if(!total){
    total={id:row.id,name:row.name,team:row.team,seat:row.seat,kind:row.kind,bot:row.bot,host:row.host,
     rounds:0,kills:0,deaths:0,assists:0,damageDealt:0,damageTaken:0,ratingSum:0};
    if(row.raceConfig?.character)total.raceConfig={character:row.raceConfig.character};
    players.set(row.id,total);
   }
   total.rounds++;
   for(const field of ['kills','deaths','assists','damageDealt','damageTaken'])total[field]+=row[field]??0;
   total.ratingSum+=fpsContributionPoints(row);
  }
 }
 const rows=Array.from(players.values(),({ratingSum,...player})=>({...player,rating:Math.round(ratingSum/player.rounds)}));
 return {...summarizeFpsKda(heats.flatMap(heat=>heat.rows)),rows};
}
