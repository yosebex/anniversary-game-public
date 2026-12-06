const assert = require('node:assert/strict');
require('../dist/lab-core.js');
require('../dist/fps-layouts.js');
require('../dist/fps-core.js');
require('../dist/fps-online-core.js');

const roster = ['humans', 'boss'].flatMap(team => Array.from({length: 6}, (_, slot) => ({
  id: team + slot, team, name: team + slot,
  host: team === 'humans' && slot === 0,
  bot: team !== 'humans' || slot !== 0,
  kind: team === 'boss' && slot === 0 ? 'boss' : 'player'
})));
const match = weapon => new OnlineFPS.OnlineMatch(roster, 'humans0', weapon, 42);
const sniper = match('sniper');
for (const [x, z] of sniper.map.spawns) {
  const side = z < 0 ? 1 : -1;
  for (const [u, v] of sniper.map.exits) {
    assert.ok(!sniper.visible({x, z}, {x: u * side, z: v * side}), 'spawn must not see the opposing exits');
  }
}
for (const [x, z] of sniper.map.sniperPosts) {
  const lane = {x, z: z - 3.4};
  assert.ok(sniper.free(x, z, .52) && sniper.free(lane.x, lane.z));
  assert.ok(!sniper.visible(lane, {x, z, crouching: true}), 'low screen shelters a crouching sniper');
  assert.ok(sniper.visible({x, z}, lane), 'standing sniper can look over the screen');
}
sniper.advanceTo(3020);
const defenders = sniper.actors.filter(a => a.team === 'ai');
assert.equal(new Set(defenders.map(a => a.sniperPost.index)).size, 6, 'each sniper has their own cover');
const bot = defenders[0], firstPost = bot.sniperPost, opponent = sniper.actors[0];
Object.assign(bot, {x: firstPost.x, z: firstPost.z});
sniper.playSniperPost(bot, opponent);
assert.ok(bot.crouching);
sniper.time = firstPost.until + 1;
sniper.playSniperPost(bot, opponent);
assert.ok(!bot.crouching);
bot.lastFired = sniper.time;
sniper.playSniperPost(bot, opponent);
assert.ok(bot.crouching, 'sniper ducks after firing');
bot.hp = 65;
sniper.playSniperPost(bot, opponent);
sniper.time = firstPost.moveAt + 1;
sniper.playSniperPost(bot, opponent);
assert.notEqual(bot.sniperPost.index, firstPost.index, 'injury prompts a new post even when the opponent stays visible');

const knife = match('knife');
const [host, ally, teammate] = knife.actors;
const [challenged, available] = knife.enemies(ally);
Object.assign(ally, {x: 0, z: 0});
Object.assign(host, {x: 0, z: 12});
Object.assign(teammate, {target: challenged.id, seenAt: knife.time});
Object.assign(challenged, {x: 0, z: 2});
Object.assign(available, {x: 2, z: -2});
assert.equal(knife.modeBotTarget(ally, [challenged, available]), available, 'a bot leaves a teammate their duel');
assert.equal(knife.modeBotTarget(ally, [challenged]), null, 'a nearby duel alone does not invite another attacker');
const liveKnife = match('knife');
liveKnife.advanceTo(63000);
assert.ok(liveKnife.events.some(event => event.type === 'damage' && event.kind === 'knife' && event.target === 0),
  'an idle host at spawn is found and challenged during a 6v6 round');
console.log('PASS: 6v6 sniper screens, peek and reposition, knife duels and spawn patrol.');
