const assert=require('node:assert/strict');
const {test}=require('node:test');
require('../dist/tetris-core.js');
const {Board,Battle}=globalThis.BlockArena;

test('a J can slide beneath an overhang during the full post-contact window',()=>{
 const b=new Board(1);b.spawn('J');
 b.grid[19].splice(5,3,2,2,2);
 b.grid[20][7]=2;b.grid[21][7]=8;
 Object.assign(b.current,{x:1,y:19});
 assert.equal(b.step(700),null);
 assert.equal(b.grounded,0);
 assert.equal(b.step(849),null);
 for(let i=0;i<3;i++)assert(b.move(1));
 assert.equal(b.move(1),false);
 assert.equal(b.step(849),null);
 assert(b.step(1));
 assert.deepEqual(b.grid[21].slice(4,7),[2,2,2]);
});

test('only successful grounded adjustments refresh the lock, with a finite budget',()=>{
 const b=new Board(2);b.spawn('T');
 for(let i=0;i<16;i++)assert(b.turn(1));
 assert.equal(b.lockResets,0);
 b.current.y=b.ghostY();assert.equal(b.step(840),null);assert(b.turn(1));
 assert.equal(b.lockResets,1);assert.equal(b.grounded,0);
 b.current.y=b.ghostY();
 for(let i=0;i<14;i++)assert(b.move(i%2?-1:1));
 assert.equal(b.step(849),null);assert(b.move(1));
 assert.equal(b.lockResets,15);assert(b.step(1));
 b.spawn();assert(b.hardDrop());assert.equal(b.stats.pieces,2);
});

test('a new piece and a successful hold each get a distinct input serial',()=>{
 const board=new Board(1);
 assert.equal(board.pieceSerial,1);
 assert(board.swap());
 assert.equal(board.pieceSerial,2);
 assert.equal(board.swap(),false);
 assert(board.turn());
 assert(board.move(-1));
 assert.equal(board.pieceSerial,2);
 assert(board.hardDrop());
 board.spawn();
 assert.equal(board.pieceSerial,4);
 assert(board.swap());
 assert.equal(board.pieceSerial,5);
 const other=new Board(1);
 assert(other.hardDrop());
 other.spawn();
 assert.equal(other.pieceSerial,3);
});

test('incoming garbage waits for one lock and only lifts the already placed colors',()=>{
 const battle=new Battle({seed:3,count:1});
 const player=battle.humans[0],board=player.board;
 board.spawn('O');
 const serial=board.pieceSerial;
 battle.attack(battle.boss,10);
 battle.tick(650);
 assert.equal(board.stats.received,0);
 assert.equal(board.stats.pieces,0);
 assert.equal(board.pieceSerial,serial);
 assert.equal(board.current.y,0);
 assert(battle.action('drop'));
 assert.equal(board.stats.received,8);
 assert.equal(battle.pendingLines(player),2);
 assert.equal(board.stats.pieces,1);
 assert.equal(board.pieceSerial,serial+2);
 assert.equal(board.grounded,0);
 assert.equal(board.current.y,0);
 const colors=board.grid.flatMap((row,y)=>row.flatMap((value,x)=>value>0&&value<8?[[x,y,value]]:[]));
 assert.deepEqual(colors,[[4,12,4],[5,12,4],[4,13,4],[5,13,4]]);
});
