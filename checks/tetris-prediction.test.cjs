const assert=require('node:assert/strict');
globalThis.window=globalThis;
require('../dist/tetris-core.js');
require('../dist/tetris-commentary.js');
require('../dist/multiplayer-games.js');
require('../dist/tetris-prediction.js');
const players=[{id:'a',name:'A',team:'blue',bot:false},{id:'b',name:'B',team:'red',bot:false}];
for(const actions of [
 ['left','left','cw','drop'],['hold','right','ccw','drop','left','drop'],
 ['down','right','right','cw','drop','hold','drop']
]){
 const match=new MultiplayerGames.BlockMatch(players,'a');
 match.players[0].pending.push({lines:3,hole:4});
 const before=structuredClone(match.snapshot().players[0]);
 const unchanged=structuredClone(before);
 const predicted=TetrisPrediction.predict(before,actions.map((action,id)=>({id:id+1,action})));
 for(const action of actions)match.act('a',action);
 const actual=match.snapshot().players[0];
 assert.deepEqual(before,unchanged,'prediction must not mutate the snapshot');
 for(const field of ['grid','current','dead','ghost','pending','queue','hold'])assert.deepEqual(predicted[field],actual[field],field);
 for(const field of ['lines','defended'])assert.equal(predicted.stats[field],actual.stats[field],field);
}
{
 const match=new MultiplayerGames.BlockMatch(players,'a');
 match.players[0].pending.push({lines:2,hole:4});
 match.settle(match.players[0],{attack:3});
 const snapshot=match.snapshot().players[0];
 assert.equal(snapshot.stats.defended,2);
 assert.equal(snapshot.stats.sent,1);
 assert.equal(snapshot.pending,0);
}
{
 const match=new MultiplayerGames.BlockMatch(players,'a');
 const actor=match.players[0],board=actor.board;
 while(board.move(-1)){}
 board.current.y=board.ghostY();
 const previous=board.pieceSerial;
 actor.pending.push({lines:4,hole:9});
 match.settle(actor,board.step(850));
 const snapshot=match.snapshot().players[0];
 assert.ok(snapshot.pieceSerial>previous);
 assert.equal(snapshot.stats.received,4);
 const applied=[];
 const predicted=TetrisPrediction.predict(snapshot,[
  {action:'drop',pieceSerial:previous}, {action:'left',pieceSerial:snapshot.pieceSerial}
 ],item=>applied.push(item.action));
 assert.deepEqual(applied,['left'],'a late hard drop must not transfer to the new piece');
 assert.deepEqual(predicted.grid,snapshot.grid,'no extra coloured piece may land on the garbage');
 assert.equal(predicted.current.x,snapshot.current.x-1);
 assert.equal(predicted.stats.pieces,snapshot.stats.pieces);
 assert.equal(predicted.pieceSerial,snapshot.pieceSerial);
}
{
 const match=new MultiplayerGames.BlockMatch(players,'a');
 const actor=match.players[0];
 actor.board.grid[5][9]=7;
 actor.pending.push({lines:4,hole:9});
 const snapshot=structuredClone(match.snapshot().players[0]);
 const predicted=TetrisPrediction.predict(snapshot,[{action:'drop',pieceSerial:snapshot.pieceSerial}]);
 match.act('a','drop');
 const actual=match.snapshot().players[0];
 assert.equal(actual.dead,true);
 assert.equal(actual.hiddenGrid[1][9],7);
 assert.deepEqual(predicted.hiddenGrid,actual.hiddenGrid,'rising blocks enter the visible spawn area');
}
{
 const match=new MultiplayerGames.BlockMatch(players,'a');
 const snapshot=structuredClone(match.snapshot().players[0]),serial=snapshot.pieceSerial;
 match.act('a','hold');
 const held=match.players[0].board.pieceSerial;
 match.act('a','drop');
 const following=match.players[0].board.pieceSerial;
 const input=[
  {action:'hold',pieceSerial:serial}, {action:'drop',pieceSerial:serial},
  {action:'left',pieceSerial:held}, {action:'drop',pieceSerial:held},
  {action:'right',pieceSerial:following}
 ];
 const applied=[];
 const predicted=TetrisPrediction.predict(snapshot,input,item=>applied.push(item.action));
 assert.deepEqual(applied,['hold','left','drop','right']);
 assert.equal(predicted.stats.pieces,1);
 assert.equal(predicted.pieceSerial,following);
 const shortQueue={...snapshot,queue:['T']};
 const limited=TetrisPrediction.predict(shortQueue,input);
 assert.deepEqual(limited.queue,[]);
 assert.equal(limited.current.kind,'T');
 assert.equal(limited.pieceSerial,held,'do not invent pieces beyond the known queue');
}
console.log('Local prediction matches authoritative moves, hold, drops and garbage.');
