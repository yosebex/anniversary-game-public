import assert from 'node:assert/strict';
import test from 'node:test';
import '../dist/lab-core.js';
import '../dist/territory-duel.js';

function emptyBoard(count = 1) {
  const game = new TerritoryDuel({count, seed: 19});
  game.land.fill(0);
  return game;
}

// Leave the actor one move from closing a square around the supplied corner.
function openSquare(game, actor, x, y, side) {
  const home = game.cell(x, y);
  game.land[home] = actor.team;
  const corners = [[x + side, y], [x + side, y + side], [x, y + side], [x, y + 1]];
  for (const [tx, ty] of corners) {
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x);
      y += Math.sign(ty - y);
      actor.pos = game.cell(x, y);
      actor.trail.add(actor.pos);
    }
  }
  return home;
}

function closeSquares(game, destinations) {
  game.nextPosition = actor => destinations.get(actor) ?? actor.pos;
  game.move();
  return game.events.filter(event => event.type === 'close');
}

test('a retake counts exactly the former enemy cells, including the line and its interior', () => {
  const game = emptyBoard();
  const [blue] = game.agents;
  const home = openSquare(game, blue, 4, 4, 2);
  const interior = game.cell(5, 5), line = game.cell(6, 5);
  game.land[interior] = game.land[line] = -1;
  game.countLand();
  const leadBefore = game.totals[0] - game.totals[1];
  const [event] = closeSquares(game, new Map([[blue, home]]));
  assert.equal(event.cells, 8);
  assert.deepEqual(new Set(event.stolenCells), new Set([interior, line]));
  assert.equal(event.stolenCells.length, 2);
  assert.equal(game.totals[0] - game.totals[1] - leadBefore, 10);
});

test('opposing simultaneous claims leave contested cells untouched', () => {
  const game = emptyBoard();
  const [blue, red] = game.agents;
  const outer = openSquare(game, blue, 4, 4, 6);
  const inner = openSquare(game, red, 6, 6, 2);
  const events = closeSquares(game, new Map([[blue, outer], [red, inner]]));
  assert.equal(game.land[game.cell(7, 7)], 0);
  assert.equal(game.land[inner], 1);
  assert.deepEqual(events.find(e => e.team === 1).stolenCells, [inner]);
  assert.equal(events.find(e => e.team === 1).cells, 40);
  assert.equal(events.find(e => e.team === -1).cells, 0);
  assert.deepEqual(events.find(e => e.team === -1).stolenCells, []);
});

test('teammates who close over the same enemy tile share credit and show one retake', () => {
  const game = emptyBoard(4);
  const [blue, ally] = game.agents;
  const destinations = new Map([blue, ally].map(actor => [actor, openSquare(game, actor, 4, 4, 2)]));
  const enemy = game.cell(5, 5);
  game.land[enemy] = -1;
  const events = closeSquares(game, destinations);
  assert.deepEqual(events.flatMap(e => e.stolenCells), [enemy]);
  assert.equal(blue.gained, 4);
  assert.equal(ally.gained, 4);
});

test('only closed land counts when the 60-second duel ends', () => {
  const game = emptyBoard();
  const [blue, red] = game.agents;
  openSquare(game, blue, 4, 4, 5);
  game.land[red.pos] = game.land[game.neighbor(red.pos, 0, 1)] = -1;
  game.countLand();
  game.time = 59999;
  game.nextMove = 60001;
  game.advanceTo(60000);
  assert.equal(game.winner, 'ai');
  assert.equal(game.export().state.teams.join(':'), '1:1');
  assert.equal(game.events.some(e => e.type === 'close'), false);
  assert.equal(game.land[game.cell(5, 5)], 0);
});

test('a captain with no remaining territory gets a home tile to play from', () => {
  const game = emptyBoard(4);
  const wiped = game.agents.find(actor => actor.team === -1);
  const teammate = game.agents.find(actor => actor.team === -1 && actor.slot === 1);
  const otherPosition = teammate.pos;
  wiped.pos = game.cell(20, 7);
  wiped.trail.add(wiped.pos);
  game.land[wiped.home] = 1;
  game.land[game.agents[0].home] = 1;
  game.countLand();
  assert.equal(game.totals[1], 0);
  game.nextPosition = actor => actor.pos;
  game.move();
  assert.equal(wiped.pos, wiped.home);
  assert.equal(game.land[wiped.home], -1);
  assert.equal(wiped.trail.size, 0);
  assert.equal(game.totals[1], 1);
  assert.equal(teammate.pos, otherPosition);
  assert.equal(game.events.some(e => e.type === 'close'), false);
});

test('Nari moves to cut a reachable line before the exposed player can return', () => {
  const game = emptyBoard();
  const [human, nari] = game.agents;
  nari.pos = game.cell(15, 8);
  game.land[nari.pos] = -1;
  human.pos = game.cell(12, 8);
  game.land[game.cell(6, 8)] = 1;
  for (let x = 7; x <= 13; x++) human.trail.add(game.cell(x, 8));
  game.time = 3000;
  assert.equal(game.nextPosition(nari), game.cell(14, 8));
});

test('Nari shortens an exposed excursion when the player threatens her line', () => {
  const game = emptyBoard();
  const [human, nari] = game.agents;
  nari.pos = game.cell(12, 8);
  game.land[game.cell(15, 8)] = -1;
  human.pos = game.cell(13, 7);
  game.land[human.pos] = 1;
  for (let x = 12; x <= 14; x++) nari.trail.add(game.cell(x, 8));
  nari.route = [[8, 8]];
  game.time = 3000;
  assert.equal(game.nextPosition(nari), game.cell(13, 8));
});

test('frame cadence does not change the outcome or the timestamps of territorial play', () => {
  function play(frameMs) {
    const game = new TerritoryDuel({count: 1, autoHuman: true, seed: 37});
    for (let frame = 1; game.status === 'running'; frame++) game.advanceTo(frame * frameMs);
    return game.export();
  }
  const uninterrupted = play(60000);
  assert.deepEqual(play(1000 / 30), uninterrupted);
  assert.deepEqual(play(1000 / 60), uninterrupted);
});
