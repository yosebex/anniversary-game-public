const assert = require('node:assert/strict');
require('../dist/lab-core.js');
require('../dist/fps-layouts.js');
require('../dist/fps-core.js');

function connectedCellCount({cells, lookup}) {
  const visited = new Set([0]);
  const queue = [0];
  for (let i = 0; i < queue.length; i++) {
    const cell = cells[queue[i]];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const index = lookup.get([cell.x + dx, cell.z + dz].join(','));
      if (index !== undefined && !visited.has(index)) {
        visited.add(index);
        queue.push(index);
      }
    }
  }
  return visited.size;
}

for (const weapon of Object.keys(ArenaLab.fpsWeapons)) {
  const game = new ArenaLab.FPS({count: 6, enemyBots: true, seed: 42, weapon, map: weapon});
  assert.equal(game.map.id, weapon + '-6v6-v1', weapon + ' uses its own blockout');
  assert.equal(connectedCellCount(game.nav), game.nav.cells.length, weapon + ' has isolated floor');
  assert.equal(new Set(game.actors.map(actor => [actor.x, actor.z].join(','))).size, 12);
  for (const [x, z] of game.map.spawns) assert.ok(game.free(x, z, .55), weapon + ' has a blocked spawn');
  for (const actor of game.actors) {
    const teamSide = actor.team === 'humans' ? 1 : -1;
    const exits = game.map.exits.filter(([x, z]) => game.visible(actor, {x: x * teamSide, z: z * teamSide}));
    assert.ok(exits.length >= 2, weapon + ' start needs two visible exits');
    for (const enemy of game.enemies(actor)) {
      assert.ok(!game.visible(actor, enemy), weapon + ' has opposing starts in direct sight');
    }
    for (const [x, z] of game.map.rally) {
      assert.ok(game.nav.lookup.has([x, z].join(',')));
      assert.ok(game.route(actor, {x, z}).length > 0, weapon + ' has an inaccessible midfield route');
    }
  }
  if (weapon === 'sniper') {
    for (const x of [-11, 11]) {
      assert.ok(game.visible({x, z: -21}, {x, z: 21}), 'parallel scoped views stay clear of barriers');
    }
    assert.ok(!game.visible({x: 0, z: -18}, {x: 0, z: 0}), 'the middle crossing has a screen');
  }
  if (weapon === 'rifle') {
    for (const z of [-5, 5]) {
      for (let x = -19; x <= 19; x++) assert.ok(game.free(x, z, .52), 'cross-lane connection is walkable');
    }
  }
}

console.log('Five weapon layouts passed 6v6 spawn, sightline and navigation checks.');

const studio = new ArenaLab.FPS({count:10, map:'studio', weapon:'rifle', enemyBots:true, seed:21});
assert.equal(studio.map.id, 'studio');
assert.equal(connectedCellCount(studio.nav), studio.nav.cells.length);
for (const [x,z] of studio.map.spawns) assert.ok(studio.free(x,z,.55));
for (const actor of studio.actors) {
  const side = actor.team === 'humans' ? 1 : -1;
  const accessible = studio.map.exits.filter(([x,z]) => studio.visible(actor,{x:x*side,z:z*side}));
  assert.ok(accessible.length >= 2, 'studio starts need two visible exits');
  assert.ok(studio.enemies(actor).every(enemy => !studio.visible(actor,enemy)), 'starting bays should be screened');
  for (const [x,z] of studio.map.rally) {
    const path = studio.route(actor,{x,z});
    assert.ok(studio.nav.lookup.has([x,z].join(',')) && path.length > 0, 'all three studio landmarks are reachable');
  }
}
for (const gap of studio.map.overhangs.filter(w=>w.kind==='shortcut')) {
  const actor=studio.actors[0], side=gap.w<gap.d;
  const dx=side?1:0, dz=side?0:1;
  for (const sign of [-1,1]) {
    Object.assign(actor,{x:gap.x-2*dx*sign,z:gap.z-2*dz*sign});
    const goal={x:gap.x+2*dx*sign,z:gap.z+2*dz*sign};
    assert.ok(studio.route(actor,goal).length>0,'bots can reach the other side of each shortcut');
    for (let i=0;i<80;i++) studio.move(actor,dx*sign,dz*sign,.02);
    assert.ok((actor.x-gap.x)*dx*sign+(actor.z-gap.z)*dz*sign>1,'walking crosses each opening in both directions');
  }
}
for (const pad of studio.map.jumpPads) {
  const actor=studio.actors[0];
  Object.assign(actor,{x:pad.x,z:pad.z-pad.r-.02,y:0,vy:0});
  studio.move(actor,0,1,.02,studio.countdown+100);
  assert.ok(actor.vy>5,'entering the marked pad triggers an encore jump');
  let peak=0;
  for (let i=0;i<90;i++) {
    studio.jumpStep(actor,.02);
    studio.move(actor,0,0,.02,studio.countdown+100);
    peak=Math.max(peak,actor.y);
  }
  assert.ok(peak>2 && actor.y===0 && actor.vy===0,'the player lands without relaunching in place');
}
assert.ok(studio.visible({x:-12,z:12},{x:-12,z:-12}), 'the signal gallery has a long uninterrupted view');
assert.ok(!studio.visible({x:10,z:11},{x:10,z:-11}), 'the edit room has shorter, interrupted views');
console.log('Studio spawn, navigation and distinct wing checks passed.');
