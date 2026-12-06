const assert = require('node:assert/strict');
require('../dist/lab-core.js');
require('../dist/fps-layouts.js');
require('../dist/fps-core.js');

const game = new ArenaLab.FPS({weapon: 'rifle', count: 6, seed: 24});
const bot = game.boss;
const target = game.actors[0];
const other = game.actors[1];
game.time = 4000;
Object.assign(bot, {x: 15.8, z: -9.2, target: target.id, seenAt: game.time});
Object.assign(target, {x: 15.8, z: 4.8});
Object.assign(other, {x: 15.8, z: 4.6});
assert.equal(game.chooseBotTarget(bot, [other, target]), target, 'near-equal distances should retain focus');
assert.equal(game.chooseBotTarget(bot, [other]), null, 'a momentary obstruction should not switch focus');
game.time += 220;
assert.equal(game.chooseBotTarget(bot, [other]), other, 'a lost target should give way to another visible opponent');

for (const actor of game.actors) if (actor !== bot && actor !== target) actor.hp = 0;
assert.ok(game.visible(bot, target), 'the target is visible over the low counter');
assert.ok(!game.walkClear(bot, target), 'the same straight path is blocked at foot level');
// Isolate movement so the bot has to get around the counter while its opponent stays put.
game.shoot = game.throwGrenade = () => false;
for (let i = 0; i < 120; i++) {
  game.time += 20;
  game.bot(bot);
  game.move(bot, bot.moveX, bot.moveZ, .02);
  assert.ok(game.free(bot.x, bot.z));
}
assert.ok(bot.z > -5.8, 'the bot must make it around the counter while maintaining contact');

for (const map of Object.keys(ArenaFPSLayouts)) {
  const match = new ArenaLab.FPS({map, weapon:map === 'studio' ? 'rifle' : map, seed: 56});
  const actor = match.actors[1];
  // Off-grid starts at corners exercise the connection to the first waypoint.
  function point() {
    for (;;) {
      const cell = match.nav.cells[Math.floor(match.random() * match.nav.cells.length)];
      const candidate = {x: cell.x + match.random() - .5, z: cell.z + match.random() - .5};
      if (match.free(candidate.x, candidate.z)) return candidate;
    }
  }
  for (let sample = 0; sample < 20; sample++) {
    const goal = point();
    Object.assign(actor, point(), {path: [], pathGoal: null, sprinting: true});
    for (let tick = 0; tick < 1000 && Math.hypot(actor.x - goal.x, actor.z - goal.z) > .18; tick++) {
      match.time += 20;
      match.walkTo(actor, goal);
      match.move(actor, actor.moveX, actor.moveZ, .02);
      assert.ok(match.free(actor.x, actor.z));
    }
    assert.ok(Math.hypot(actor.x - goal.x, actor.z - goal.z) <= .18, map + ' left the bot stranded');
  }
}
console.log('PASS: stable target selection, navigation around visible low cover and off-grid route completion on every arena.');
