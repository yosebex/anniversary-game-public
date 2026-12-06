import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {applyEvent,applyEvents,eventPersonId,getEventPerson,getEventView,readEvent} from '../server/event-registry.mjs';

function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../drizzle/0000_arena_rooms.sql',import.meta.url),'utf8'));
 const db={prepare(query){
  return {bind(...values){return {
   first:async()=>sql.prepare(query).get(...values),
   run:async()=>({meta:sql.prepare(query).run(...values)})
  };}};
 }};
 const doAction=(kind,fields={},at=100)=>applyEvent(db,{kind,...fields},at);
 const attend=(game,seriesId,roundId,entrants,at)=>doAction('attend',{game,seriesId,roundId,entrants},at);
 const view=(opts={host:true})=>getEventView(db,opts);
 const finish=(game,seriesId,winner,aiShare=.5)=>doAction('result',{game,seriesId,resultId:game+':end',winner,aiShare,viewerShare:1-aiShare},200);
 return {sql,db,doAction,attend,view,finish};
}

test('same browser across rooms, no-turn attendance, stable ranking and concurrent checkpoints',async()=>{
 const {sql,db,doAction,attend,view}=fixture();
 const id=await eventPersonId('01'.repeat(24)),guest={id,name:'첫 참가자'},another={id:'viewer2',name:'뒤 참가자'};
 assert.equal(id,await eventPersonId('01'.repeat(24)));
 assert.notEqual(id,await eventPersonId('02'.repeat(24)));
 assert.equal(id.length,64);
 await doAction('join',{...guest,code:'AB12'});await doAction('join',{...another,code:'AB12'});
 await attend('word','series-one','match/1',[another,guest],110);
 await attend('word','series-one','match/1',[guest],111);
 assert.equal((await view()).ranking.length,2);
 assert.equal((await view()).ranking[0].id,guest.id);
 assert.equal((await view()).ranking[0].rounds,1);
 assert.equal((await view()).ranking[0].points,0);
 await Promise.all([15,44,41].map(units=>doAction('score',{game:'word',seriesId:'series-one',sourceId:'series-one',entries:[{id,units}]})));
 await doAction('score',{game:'word',seriesId:'series-one',sourceId:'series-one',entries:[{id:'viewer2',units:43}]});
 const [a,b]=(await view()).ranking;
 assert.equal(a.points,b.points);assert.equal(a.rank,1);assert.equal(b.rank,2);
 sql.prepare('DELETE FROM arena_rooms WHERE code=?').run('AB12');
 await doAction('join',{...guest,code:'XY33'});
 assert.deepEqual((await getEventPerson(db,id)).roomCodes,['AB12','XY33']);
 assert.equal((await view()).ranking[0].rank,1);
 assert.deepEqual((await view({personId:id})).ranking.map(p=>p.id),[id]);
});

test('manual and self prediction, one-time redemption and cutoff after winner clinches',async()=>{
 const {doAction,attend,view,finish}=fixture();
 const offline=await doAction('manual',{name:'오프라인',team:'ai',requestId:'abc'});
 assert.deepEqual(await doAction('manual',{name:'오프라인',team:'ai',requestId:'abc'}),offline);
 const saved=await doAction('manual',{name:'늦은 접속',team:'viewers'});
 await doAction('predict',{id:'plays',name:'출전자',team:'ai'},5);
 await attend('word','w','1',[{id:'plays',name:'출전자'}],110);
 const pick=(await view()).people.find(p=>p.id==='plays');
 assert.equal(pick.prediction,'viewers');assert.equal(pick.predictionEligible,true);
 assert.equal((await view()).people.find(p=>p.name==='오프라인').prediction,'ai');
 await assert.rejects(doAction('manual',{name:'뒷북',team:'ai'}),{status:409});
 await assert.rejects(doAction('predict',{id:'late',name:'늦게',team:'viewers'}),{status:409});
 await doAction('claim',{id:'claimed',code:offline.claimCode});
 await doAction('claim',{id:'claimed',code:offline.claimCode});
 await assert.rejects(doAction('claim',{id:'someone-else',code:offline.claimCode}),{status:409});
 await finish('word','w','viewers');
 await finish('tetris','t','viewers');
 await finish('racing','c','viewers');
 assert.equal((await view()).winner,'viewers');assert.equal((await view()).phase,'playing');
 await attend('rhythm','r','4',[{id:'claimed',name:'오프라인'},{id:'fresh',name:'새 출전'},{id:'prior',name:'늦은 접속'}],210);
 await doAction('claim',{id:'prior',code:saved.claimCode},220);
 await finish('rhythm','r','ai');await finish('fps','f','ai');
 const final=await view();
 assert.equal(final.phase,'finished');
 assert.deepEqual(final.awards.prediction.map(p=>p.id).sort(),['plays','prior']);
 assert.equal(final.people.find(p=>p.id==='claimed').prediction,'viewers');
 assert.equal(final.people.find(p=>p.id==='claimed').predictionEligible,false);
 assert.equal((await view({personId:'fresh'})).audit,undefined);
 assert.equal((await view({})).people,undefined);
});

test('exact ties receive the higher prize, attendance rewards follow first play order, ban and prize revocation independent',async()=>{
 const {doAction,attend,view,db}=fixture();
 const players=Array.from({length:21},(_,i)=>({id:'p'+i,name:'시청자'+i}));
 await applyEvents(db,players.map(p=>({kind:'join',...p,code:'0001'})));
 await attend('tetris','T','match/1',players.slice(0,10).reverse(),100);
 await attend('tetris','T','match/2',players.slice(10,20).reverse(),200);
 await attend('tetris','T','match/3',players.slice(20),300);
 await doAction('score',{game:'tetris',seriesId:'T',sourceId:'T',entries:players.map((p,i)=>({...p,units:i<2?10000:10000-i}))});
 let v=await view();
 assert.equal(v.awards.rank.length,10);
 assert.deepEqual(v.awards.rank.slice(0,3).map(p=>[p.id,p.rank,p.prize]),[['p0',1,1],['p1',1,1],['p2',3,2]]);
 assert.deepEqual(v.awards.attendance.map(p=>p.id),players.slice(10,20).map(p=>p.id));
 await doAction('ban',{id:'p0'});await assert.rejects(doAction('join',{...players[0],code:'0002'}),{status:403});
 assert.equal((await view()).awards.rank[0].id,'p0');
 await doAction('disqualify',{id:'p0'});await doAction('unban',{id:'p0'});
 v=await view();assert.equal(v.people.find(p=>p.id==='p0').disqualified,true);
 assert.equal(v.awards.rank[0].id,'p1');
 await doAction('restorePrize',{id:'p0'});
 assert.equal((await view()).awards.rank[0].id,'p0');
});

test('only a committed official start closes betting at its original time when delivery is retried',async()=>{
 const {doAction,db,view}=fixture();
 const sport={game:'fps',seriesId:'fps-1'};
 await doAction('reserveSeries',sport,10);
 assert.equal((await view()).predictionClosedAt,null);
 await doAction('predict',{id:'known',name:'기존',team:'ai'},12);
 await doAction('predict',{id:'known',name:'기존',team:'viewers'},24);
 await doAction('predict',{id:'late',name:'신규',team:'ai'},26);
 await applyEvents(db,[{kind:'openSeries',...sport,at:20}],50);
 const snapshot=await view();
 assert.equal(snapshot.predictionClosedAt,20);
 assert.equal(snapshot.people.find(p=>p.id==='known').prediction,'ai');
 assert.equal(snapshot.people.find(p=>p.id==='late').prediction,null);
 assert.equal(snapshot.ranking.length,0);
});

test('out-of-order receipts preserve earliest official appearance and its room admission order',async()=>{
 const {doAction,attend,db,view}=fixture();
 const a={id:'alpha',name:'첫 참여'},b={id:'beta',name:'두번째'};
 await doAction('join',a);await doAction('join',b);
 await attend('word','words','later',[{...b,joinOrder:1},{...a,joinOrder:2}],2000);
 await doAction('openSeries',{seriesId:'blocks',game:'tetris'},800);
 const early={kind:'attend',seriesId:'blocks',game:'tetris',roundId:'earlier',at:1000,
  entrants:[{...a,joinOrder:1},{...b,joinOrder:2}]};
 await applyEvents(db,[early],2100);
 await applyEvents(db,[early],3100);
 assert.deepEqual((await view()).ranking.map(p=>[p.id,p.rounds,p.firstPlayedAt]),
  [['alpha',2,1000],['beta',2,1000]]);
});

test('voiding official series discards its score, replacement is unique, tie break normalizes sports and excludes cancelled sport',async()=>{
 const {doAction,attend,view,finish,db}=fixture();
 await attend('word','bad','m/1',[{id:'v',name:'시청자'}],1);
 await doAction('score',{game:'word',seriesId:'bad',sourceId:'m',entries:[{id:'v',units:140}]});
 assert.deepEqual(await doAction('openSeries',{game:'word',seriesId:'practice'}),{official:false});
 await finish('word','bad','viewers',0);
 await assert.rejects(doAction('voidSeries',{game:'word',seriesId:'bad'}),{status:400});
 await doAction('voidSeries',{game:'word',seriesId:'bad',reason:'재경기'});
 assert.equal((await view()).ranking[0].points,0);
 assert.deepEqual(await finish('word','bad','viewers',0),{official:false});
 await finish('word','proper','viewers',.01);
 await finish('tetris','t','ai',.6);
 await finish('fps','f','ai',.7);
 await finish('racing','c','viewers',.1);
 await doAction('excludeSport',{game:'rhythm',reason:'종목 취소'});
 const final=await view();assert.equal(final.phase,'finished');
 assert.equal(final.winner,'viewers');assert.deepEqual(final.wins,{ai:2,viewers:2});
 assert.equal(final.archive[0].seriesId,'bad');
 assert.equal((await readEvent(db)).series.bad.result.winner,'viewers');
});

