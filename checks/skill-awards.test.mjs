import assert from 'node:assert/strict';
import test from 'node:test';
import {publicMarbleAward,selectSkillAward,startMarbleAward} from '../server/skill-awards.mjs';
import {countdownMs,positionAt,simulateHeat,courseLength} from '../dist/marble-course.mjs';

test('the award prioritizes both opponents, then Nari, then Yomang, with ties outside eligibility',()=>{
 const both={yomang:'win',nari:'win'},nari={yomang:'tie',nari:'win'},yomang={yomang:'win',nari:'loss'};
 const tied={yomang:'tie',nari:'tie'};
 assert.deepEqual(selectSkillAward({a:both,b:nari,c:yomang,d:tied}),{tier:'both',candidateCount:1,candidateIds:['a'],drawn:false,winners:['a']});
 assert.deepEqual(selectSkillAward({b:nari,c:yomang,d:tied}),{tier:'nari',candidateCount:1,candidateIds:['b'],drawn:false,winners:['b']});
 assert.deepEqual(selectSkillAward({c:yomang,d:tied}),{tier:'yomang',candidateCount:1,candidateIds:['c'],drawn:false,winners:['c']});
 assert.deepEqual(selectSkillAward({d:tied}),{tier:null,candidateCount:0,candidateIds:[],drawn:false,winners:[]});
});
test('five candidates win outright; six or more wait for the host and run just one heat',()=>{
 const both={yomang:'win',nari:'win'};
 const firstFive=Object.fromEntries(Array.from({length:5},(_,index)=>['v'+index,both]));
 const direct=selectSkillAward(firstFive);
 assert.deepEqual(direct.winners,Object.keys(firstFive));
 assert.equal(startMarbleAward(direct),direct);
 assert.equal(publicMarbleAward(direct).phase,'awarded');
 const otherWins={yomang:'loss',nari:'win'};
 const candidates={...firstFive,v5:both,v6:both,other:otherWins};
 const award={game:'word',matchId:'final',...selectSkillAward(candidates)};
 assert.equal(award.drawn,true);
 assert.equal(award.candidateCount,7);
 const pending=publicMarbleAward(award);
 assert.equal(pending.phase,'pending');
 assert.deepEqual(pending.winners,[]);
 assert.ok(pending.candidates.every(row=>row.id!=='other'));
 const now=1000,running=startMarbleAward(award,now);
 assert.equal(award.race,undefined);
 assert.equal(startMarbleAward(running,now+500),running);
 const replay=JSON.parse(JSON.stringify(running));
 assert.equal(publicMarbleAward(replay,running.race.endsAt-1).phase,'racing');
 assert.deepEqual(publicMarbleAward(replay,running.race.endsAt-1).winners,[]);
 const finished=publicMarbleAward(replay,running.race.endsAt);
 assert.equal(finished.phase,'finished');
 assert.equal(new Set(finished.winners.map(row=>row.id)).size,5);
 assert.deepEqual(finished.winners.map(row=>row.id),running.race.arrivals.slice(0,5).map(row=>row.id));
 const course=simulateHeat(finished.candidates.map(row=>row.id),finished.race.seed,true);
 assert.deepEqual(course.sort((a,b)=>a.finishMs-b.finishMs||a.slot-b.slot).map(row=>row.id),running.race.arrivals.map(row=>row.id));
 for(const row of course){
  assert.equal(positionAt(row,-1000)[0],0);
  assert.equal(positionAt(row,row.finishMs)[0],courseLength);
  assert.ok(positionAt(row,row.finishMs*.5)[0]>0);
 }
 assert.equal(now+countdownMs+course.at(-1).finishMs,running.race.endsAt);
});
test('a legacy lottery never gets rerolled on migration',()=>{
 const comparisons=Object.fromEntries(Array.from({length:6},(_,i)=>[String(i),{nari:'win',yomang:'win'}]));
 const legacy={game:'fps',matchId:'old',comparisons,tier:'both',candidateCount:6,drawn:true,winners:['1','2','3','4','5']};
 assert.equal(startMarbleAward(legacy),legacy);
 const view=publicMarbleAward(legacy);
 assert.equal(view.phase,'awarded');
 assert.equal(view.candidates.length,6);
 assert.deepEqual(view.winners.map(row=>row.id),legacy.winners);
});
