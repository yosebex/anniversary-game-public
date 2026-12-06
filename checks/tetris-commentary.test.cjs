const assert = require('node:assert/strict');
require('../dist/tetris-core.js');
require('../dist/tetris-commentary.js');

const height = BlockArena.HEIGHT_DANGER;
const match = new BlockArena.Battle();
const react = TetrisCommentary.create(height, match.humans[0].id);
match.attack(match.humans[0], 2);
match.attack(match.boss, 2);
assert.equal(react(match.events, 0, 5000), undefined); // fully cancelled
match.attack(match.boss, 1);
const attack = match.events.slice(-1);
assert.equal(react(attack, 0, 5000).kind, 'attack');
assert.equal(react(attack, 0, 12000), undefined);
assert.equal(react(attack, height, 23000).kind, 'danger');
assert.equal(react(attack, height, 40000), undefined);
react([], height - 1, 41000);
assert.equal(react([], height, 42000), undefined);
react([], height - 3, 43000);
assert.equal(react([], height, 44000).kind, 'danger');
const fresh = TetrisCommentary.create(height, match.humans[0].id);
assert.equal(fresh(attack, 0, 0), undefined);
assert.equal(fresh([], 0, 5000), undefined);
const team = new BlockArena.Battle({count:4});
const onHit = TetrisCommentary.create(height, team.humans[0].id);
team.attack(team.humans[0], 3);
team.attack(team.humans[1], 2);
assert.equal(onHit(team.events, 0, 6000), undefined);
team.applyGarbage(team.boss);
const hits = team.events.filter(e => e.type === 'garbage');
assert.equal(hits.length, 2);
assert.deepEqual(onHit(hits, 5, 6000), {kind:'hit',text:'아프잖아!'});
assert.equal(onHit(hits, 7, 6100), undefined);
assert.equal(onHit([{...hits[0], target:0}], 7, 13000), undefined);
assert.equal(onHit(hits, height, 13000).kind, 'danger');
assert.deepEqual(onHit(hits, height, 20000), {kind:'hit',text:'아프잖아!'});
console.log('Tetris boss reactions passed');

globalThis.window=globalThis;
require('../dist/multiplayer-games.js');
for(const nariTeam of ['blue','red']){
  const otherTeam=nariTeam==='blue'?'red':'blue';
  const players=[{id:'boss',kind:'boss',team:nariTeam,bot:true},{id:'human',team:otherTeam}];
  for(const [winner,kind] of [[nariTeam,'win'],[otherTeam,'loss'],['draw','draw']]){
    const game=new MultiplayerGames.BlockMatch(players,'human');
    game.syncRoster(players.map(p=>({...p,inLobby:p.team!==winner})));
    const result=game.snapshot();
    assert.equal(result.winner,winner);
    assert(TetrisCommentary.lines[kind].includes(result.resultLine));
    assert.equal(result.audioLine,result.resultLine);
    game.tick();
    game.check();
    assert.equal(game.snapshot().audioSequence,1);
  }
}
const peers=[{id:'a',team:'blue'},{id:'b',team:'red'}];
const humanMatch=new MultiplayerGames.BlockMatch(peers,'a');
humanMatch.syncRoster(peers.slice(0,1));
assert.equal(humanMatch.snapshot().resultLine,'');

for (const count of [4, 10]) {
  const battle = new BlockArena.Battle({count});
  const listeners = battle.humans.map(p => TetrisCommentary.create(height, p.id));
  for (let turn = 0; turn <= count; turn++) {
    battle.attack(battle.boss, 1);
    const event = battle.events.at(-1);
    const heard = listeners.map(listen => listen([event], 0, 5000 + turn * 18000)?.kind);
    assert.equal(event.target, turn % count);
    assert.deepEqual(heard, battle.humans.map(p => p.id === event.target ? 'attack' : undefined));
  }
}
