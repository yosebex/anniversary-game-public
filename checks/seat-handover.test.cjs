const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const context=vm.createContext({crypto:globalThis.crypto,Math,Date,ArenaDictionary:{entries:[['가나'],['나가'],['나비'],['비가']]},ArenaAILexicon:{entries:[['나가','초급'],['나비','초급']]}});context.window=context;
for(const file of ['core.js','word-commentary.js','word-credit.js','tetris-core.js','tetris-commentary.js','multiplayer-games.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'),context);
context.ArenaCore.roundFirstLetters=(_,count)=>Array(count).fill('가');
const roster=['blue','red'].flatMap(team=>Array.from({length:6},(_,i)=>({id:team+i,seat:team+'-'+i,name:team+i,team,host:team==='blue'&&i===0,kind:team==='red'&&i===0?'boss':i===0?undefined:'bot',bot:team==='red'||i>0})));
const replace=(players,seat,id,bot)=>players.map(p=>p.seat===seat?{...p,id,name:id,bot,kind:bot?'bot':undefined}:p);
const word=new context.MultiplayerGames.WordMatch(roster);
const before=word.players.find(p=>p.seat==='blue-1');before.score=320;word.turn=word.order.indexOf(before);word.startTurn();const deadline=word.deadline;
const human=replace(roster,'blue-1','new-human',false);word.syncRoster(human);
assert.equal(word.snapshot().turnId,'new-human');assert.equal(word.deadline,deadline);assert.equal(before.score,320);assert.equal(word.botPlan,null);
word.syncRoster(replace(human,'blue-1','sub-bot',true));assert(word.botPlan);assert.equal(word.deadline,deadline);assert.equal(word.players.length,12);
const blocks=new context.MultiplayerGames.BlockMatch(roster,'blue0');
const b=blocks.players.find(p=>p.seat==='blue-1'),board=b.board;
board.grid[21][0]='I';board.stats.sent=7;b.pending.push({lines:3,hole:2});board.grounded=180;b.score=7;
blocks.syncRoster(human);assert.equal(b.id,'new-human');assert.equal(b.board,board);assert.equal(b.board.grid[21][0],'I');assert.equal(b.pending[0].lines,3);assert.equal(b.board.grounded,180);assert.equal(b.score,7);assert.equal(b.bot,false);
blocks.syncRoster(human.map(p=>p.id==='new-human'?{...p,inLobby:true}:p));assert.equal(b.bot,true);assert.equal(b.board.dead,false);
board.dead=true;blocks.syncRoster(replace(human,'blue-1','another-human',false));assert.equal(b.board.dead,true,'joining never revives a defeated seat');
require('../dist/lab-core.js');require('../dist/fps-layouts.js');require('../dist/fps-core.js');require('../dist/fps-online-core.js');
{
 const starters=replace(roster,'blue-1','viewer',false),match=new OnlineFPS.OnlineMatch(starters,'blue0','rifle',22);
 const actor=match.participantActors.get('viewer');
 Object.assign(actor.stats,{kills:4,deaths:2,assists:1});
 match.syncRoster(starters.map(p=>p.id==='viewer'?{...p,inLobby:true}:p));
 Object.assign(actor.stats,{kills:14,deaths:6,assists:8});
 const record=()=>match.resultRows().find(row=>row.seat==='blue-1');
 assert.equal(record().kills,14);assert.equal(record().personal.kills,4);
 match.syncRoster(starters);actor.stats.kills++;actor.stats.assists++;
 assert.deepEqual(record().personal,{id:'viewer',kills:5,deaths:2,assists:2,damageTaken:0,damageDealt:0});
}
for(const weapon of Object.keys(OnlineFPS.mapFor)){
 const match=new OnlineFPS.OnlineMatch(roster,'blue0',weapon,22);assert.equal(match.actors.length,12);match.advanceTo(3200);
 const actor=match.participantActors.get('blue1');Object.assign(actor,{hp:37,ammo:2,grenade:0,reloadUntil:4100});actor.stats.kills=3;
 const before={x:actor.x,z:actor.z,yaw:actor.yaw,spawn:actor.spawnSerial};
 match.syncRoster(human);assert.equal(match.participantActors.get('new-human'),actor);assert(!match.participantActors.has('blue1'));assert.equal(actor.hp,37);assert.equal(actor.ammo,2);assert.equal(actor.grenade,0);assert.equal(actor.stats.kills,3);assert.equal(actor.reloadUntil,4100);assert.deepEqual({x:actor.x,z:actor.z,yaw:actor.yaw,spawn:actor.spawnSerial},before);
 match.syncRoster(replace(human,'blue-1','sub-bot',true));assert.equal(actor.onlineBot,true);assert(!match.remoteInputs.has('new-human'));assert.equal(match.actors.length,12);
}
console.log('All three match engines preserve seat state across bot/human handover, including dead boards, turn deadlines and FPS reloads.');
