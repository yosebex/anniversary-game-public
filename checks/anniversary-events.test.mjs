import assert from 'node:assert/strict';
import '../dist/lab-core.js';
import '../dist/territory-duel.js';
import '../dist/twenty-words.js';
import '../dist/twenty-game.js';
import {KartCup} from '../dist/kart-cup.js';
import {bossApi} from '../server/boss.mjs';
const {Match:Quiz,findWord}=TwentyGame;
assert.equal(findWord('가수 임재범'),findWord('임재범'));
for(const count of [1,4,10]){
  const options={count,seed:3421,autoHuman:true};
  const g=new TerritoryDuel(options);assert.equal(g.agents.length,2*count);
  assert.equal(g.totals[0],g.totals[1]);g.advanceTo(60000);
  assert.equal(g.status,'finished');assert.equal(g.time,60000);
  for(const team of [1,-1])assert(g.events.some(e=>e.type==='close'&&e.team===team),'both teams must claim');
  assert(g.totals[0]+g.totals[1]<=g.w*g.h);
  const race=new KartCup(options);race.advanceTo(race.duration);
  assert.equal(race.status,'finished');assert.equal(race.results.length,3);
  for(const round of race.results){
    assert.equal(round.rows.length,count*2);assert.equal(round.rows[0].laps,3);
    assert(round.rows.some(r=>r.items>0));assert.equal(new Set(round.rows.map(r=>r.rank)).size,count*2);
  }
  assert.equal(race.points[0]+race.points[1],3*count*(2*count+1));
  const quiz=new Quiz(options);quiz.advanceTo(quiz.duration);
  assert.equal(quiz.status,'finished');assert.equal(quiz.rounds.length,2*count);
  for(const r of quiz.rounds){assert(r.turns.length<=20);assert.notEqual(findWord(r.secret),undefined);}
  console.log(count,'players',g.totals,'cup',race.points,'quiz',quiz.teamPoints,quiz.aiPoints);
}
{
  const g=new TerritoryDuel({count:1});
  // Human loop around a three-cell enemy patch on neutral ground.
  g.land.fill(0);const p=g.agents[0];g.land[g.cell(4,4)]=1;g.land[g.cell(5,5)]=-1;
  for(const [x,y] of [[5,4],[6,4],[6,5],[6,6],[5,6],[4,6],[4,5]])p.trail.add(g.cell(x,y));
  assert(g.enclose(p).includes(g.cell(5,5)));assert(!g.enclose(p).includes(g.cell(10,10)));
  // Simultaneous opposed crossings cancel both trails independent of iteration order.
  const [blue,red]=g.agents;blue.pos=g.cell(8,8);red.pos=g.cell(8,9);
  blue.trail=new Set([blue.pos]);red.trail=new Set([red.pos]);
  g.nextPosition=a=>a===blue?red.pos:blue.pos;g.move();
  assert(!blue.trail.size&&!red.trail.size);assert.equal(blue.cuts,1);assert.equal(red.cuts,1);
}
{
  const q=new Quiz({count:1});assert(!q.pick('사전에 없는 말'));assert(q.pick('임재범'));
  assert(q.pool.length===TwentyWords.entries.length);q.advanceTo(40000);assert.equal(q.phase,'revealBoss');q.next();
  const turns=q.turns.length;assert(!q.answer('모호한가?','판정 보류'));assert.equal(q.turns.length,turns);
  assert(!q.guess('없는 말'));assert(q.guess(TwentyWords.entries[q.secret].name));q.next();assert.equal(q.status,'finished');
}
{
 const post=data=>new Request('http://localhost/api/boss/twenty',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const env={OPENAI_API_KEY:'test'};
 const ask=async(reply,word='임재범')=>bossApi(post({word,question:'록 밴드에서 노래했어?'}),env,async()=>Response.json({output:[{type:'message',content:[{type:'output_text',text:reply}]}]}));
 assert.equal((await(await ask('YES')).json()).answer,'예');assert.equal((await(await ask('정답은 임재범')).json()).answer,'판정 보류');assert.equal((await ask('NO','없는 항목')).status,400);
}

