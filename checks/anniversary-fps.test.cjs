const assert = require('node:assert/strict');
require('../dist/lab-core.js');
require('../dist/fps-anniversary-maps.js');
require('../dist/fps-core.js');
const FPS = globalThis.ArenaLab.FPS;

for (const [map, weapon] of [['airforce','pistol'], ['namdaemun','rifle'], ['whitehouse','sniper'], ['oval','grenade'], ['desk','knife']]) {
  for (const count of [1, 4, 10]) {
    const game = new FPS({map, weapon, count, seed:992, enemyBots:true, autoHuman:true});
    assert.equal(game.settings.map, map);
    assert.equal(game.weapon.id, weapon);
    assert.equal(game.enemies(game.boss).length, count);
    assert.equal(game.enemies(game.actors[0]).length, count);
    assert.equal(new Set(game.actors.map(a => a.x + ',' + a.z)).size, count * 2);
    assert.ok(game.actors.every(a => game.free(a.x, a.z) && game.route(a, a.team === 'ai' ? game.actors[0] : game.boss).length));
    // This duel previously stalled with both opponents visible across a low obstacle.
    const duel = count === 1 && ['knife','grenade'].includes(weapon);
    game.advanceTo(duel ? game.duration : 4000);
    if (duel) {
      assert.equal(game.status, 'finished');
      assert.ok(game.aiScore + game.teamScore > 0, weapon + ' duel stalled');
      console.log(weapon, game.teamScore, game.aiScore);
    }
    assert.ok(game.actors.every(a => game.free(a.x, a.z)));
  }
}
console.log('Five arenas and equal teams verified.');

