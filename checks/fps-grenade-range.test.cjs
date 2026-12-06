const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = {};
for (const file of ['lab-core.js', 'fps-core.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../dist', file), 'utf8'), scope);
}

function throwInTestArena(walls, yaw = 0) {
  const game = new scope.ArenaLab.FPS({count: 1, seed: 7});
  game.advanceTo(3000);
  game.map = {width: 120, depth: 120, walls};
  Object.assign(game.actors[0], {x: 0, z: 0, yaw, pitch: 0});
  assert.ok(game.throwGrenade());
  const orb = game.grenades[0];
  const samples = [{...orb}];
  while (game.grenades.length && game.time < 5000) {
    game.time += 20;
    game.grenadesStep(.02);
    samples.push({...orb});
  }
  assert.equal(game.time, 4500);
  assert.equal(game.events.filter(e => e.type === 'blast').length, 1);
  return samples;
}

const open = throwInTestArena([]);
assert.ok(-open.find(p => p.y <= .15).z > 17);
assert.ok(-open.at(-1).z > 23 && -open.at(-1).z < 24);
const wall = {x: 0, z: -5, w: 50, d: .03, h: 10};
for (const yaw of [0, .45]) {
  const path = throwInTestArena([wall], yaw);
  const index = path.findIndex(p => p.vz > 0);
  assert.ok(index > 0);
  assert.ok(path.every(p => p.z > wall.z));
  assert.ok(Math.abs(path[index].vz / -path[index-1].vz - .78) < 1e-8);
  assert.equal(path[index].vx, path[index-1].vx);
}

for (const file of ['fps-layouts.js', 'fps-online-core.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../dist', file), 'utf8'), scope);
}
const roster = [
  {id: 'host', name: '요망', team: 'blue', seat: 'blue-0', host: true},
  {id: 'guest', name: '손님', team: 'red', seat: 'red-1'}
];
// Exercise the authoritative projectile and the same snapshots received by a guest.
for (const weapon of ['pistol', 'grenade']) {
  for (const respawnBeforeBlast of [false, true]) {
    const game = new scope.OnlineFPS.OnlineMatch(roster, 'host', weapon, 7);
    game.map.walls = [];
    game.map.width = game.map.depth = 120;
    const thrower = game.participantActors.get('guest'), target = game.participantActors.get('host');
    game.advanceTo(3000);
    Object.assign(thrower, {x: 0, z: 0, yaw: 0, pitch: 0});
    Object.assign(target, {x: 30, z: 30});
    game.request('guest', 'grenade');
    const projectile = game.snapshot().grenades[0];
    assert.ok(projectile);

    if (!respawnBeforeBlast) game.advanceTo(4300);
    game.damage(target.id, thrower, 100);
    assert.equal(game.snapshot().grenades[0].id, projectile.id);
    assert.equal(game.damage(thrower.id, target, 100, 'pistol'), 0);
    if (respawnBeforeBlast) {
      const replacement = {...roster[1], id: 'replacement', name: '새 손님'};
      game.syncRoster([roster[0], {...replacement, id: 'seat-bot', bot: true}]);
      game.syncRoster([roster[0], replacement]);
      assert.equal(game.participantActors.get(replacement.id), thrower);
      assert.equal(game.snapshot().grenades[0].id, projectile.id);
    }
    game.advanceTo(4300);
    assert.equal(thrower.hp > 0, respawnBeforeBlast);
    const orb = game.snapshot().grenades[0];
    assert.equal(orb.id, projectile.id);
    Object.assign(target, {x: orb.x, z: orb.z, hp: 1});
    game.advanceTo(4500);
    const result = game.snapshot(), blast = result.events.filter(e => e.type === 'blast');
    assert.equal(result.grenades.length, 0);
    assert.equal(blast.length, 1);
    assert.equal(blast[0].actor, thrower.id);
    assert.equal(target.hp, 0);
    assert.equal(thrower.stats.kills, 1);
    assert.equal(result.aiScore, 2);
    const damage = result.events.find(e => e.type === 'damage' && e.kind === 'grenade');
    assert.equal(damage.sourceZ, blast[0].z);
  }
}
const shortRound = new scope.OnlineFPS.OnlineMatch(roster, 'host', 'grenade', 7);
assert.equal(shortRound.remainingPlayMs(0), 120000);
assert.equal(shortRound.remainingPlayMs(shortRound.countdown), 120000);
shortRound.advanceTo(122980);
assert.equal(shortRound.status, 'running');
assert.equal(shortRound.remainingPlayMs(), 20);
shortRound.advanceTo(123000);
assert.equal(shortRound.snapshot().status, 'finished');
assert.equal(shortRound.remainingPlayMs(), 0);
assert.equal(shortRound.export().state.rules.playMs, 120000);
for (const weapon of ['pistol', 'rifle', 'sniper', 'knife']) {
  const round = new scope.OnlineFPS.OnlineMatch(roster, 'host', weapon, 7);
  assert.equal(round.remainingPlayMs(), 300000);
}
