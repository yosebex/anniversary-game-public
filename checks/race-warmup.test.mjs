import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpeedCourse,racePracticeIndex} from '../dist/race-track-art.js';
import {itemBoxRows} from '../dist/race-items.mjs';
import {advanceRace,applyRaceInput,createRaceMatch,createRaceWarmup,raceTrackChoices,validRaceTrackId,viewRace} from '../server/race-match.mjs';

const players=Array.from({length:12},(_,i)=>({
  id:'driver'+i,name:'선수 '+i,team:i<2?'blue':'red',seat:i<2?'blue-'+i:'red-'+(i-2),bot:i!==0
}));

test('rehearsal drivers race under their enrolled identities while the participant keeps their controls',()=>{
 const rehearsal=players.slice(0,3).map((p,i)=>({...p,bot:false,
  rehearsalDriver:i===0,rehearsalBot:i===1,team:i===0?'blue':'red'}));
 const match=createRaceMatch(rehearsal,1000,'alliance','harbor');
 for(let at=1000;at<=10000;at+=250)advanceRace(match,at);
 for(const p of rehearsal.slice(0,2)){
  const car=match.cars.find(seat=>seat.id===p.id);
  assert.ok(car.bot);assert.ok(car.distance>0);
 }
 assert.equal(match.cars.find(c=>c.id===rehearsal[2].id).bot,false);
});

test('practice circuit is a flat one-lap course outside the competitive map list',()=>{
  const practice=createSpeedCourse('practice');
  assert.equal(createSpeedCourse(racePracticeIndex).track.id,'practice');
  assert.equal(validRaceTrackId('practice'),false);
  assert.equal(raceTrackChoices.length,5);
  assert.equal(practice.laps,1);
  assert.ok(Math.abs(practice.length-1000)<.01);
  for(let s=0;s<practice.length;s+=5)assert.equal(practice.sample(s).y,4);
  for(const track of raceTrackChoices){
    const course=createSpeedCourse(track.id);
    assert.equal(course.laps,3);
    assert.ok(course.halfWidth<practice.halfWidth);
  }
});

test('a full practice grid drives through the item rows, finishes after one lap and produces no contribution rating',()=>{
  const practice=createSpeedCourse('practice'),match=createRaceWarmup(players,1000,'alliance');
  match.seed=951;
  const input={round:match.round,seq:1,gas:true,brake:false,drift:false,use:false,steer:0};
  assert.equal(applyRaceInput(match,players[0],input,4000),true);
  const checkpoints=new Set();
  for(let at=1000;at<60000&&match.status!=='finished';at+=250){
    advanceRace(match,at);
    const leader=Math.max(...match.cars.map(car=>car.distance));
    for(const metres of [250,500,750,1000])if(leader>=metres)checkpoints.add(metres);
  }
  const results=viewRace(match,match.time);
  assert.deepEqual([...checkpoints],[250,500,750,1000]);
  assert.equal(results.status,'finished');
  assert.equal(results.warmup,true);
  assert.equal(results.rounds[0].track,'practice');
  assert.ok(match.cars.some(car=>car.lastBoxPass===itemBoxRows(practice).length-1));
  assert.ok(results.rounds[0].rows.some(row=>row.finished&&row.elapsedMs>0&&row.progress===1));
  assert.ok(results.rounds[0].rows.every(row=>row.contributionRating===undefined));
  assert.ok(results.rounds[0].rows.find(row=>row.id===players[0].id).progress<1);
  const official=createRaceMatch(players,match.time+1,'alliance','glacier');
  assert.equal(createSpeedCourse(official.round).track.id,'glacier');
  assert.equal(official.recordTargetMs,119000);
  assert.deepEqual(official.points,{blue:0,red:0});
  assert.equal(official.cars.every(car=>car.score===0&&car.finished===null),true);
});
