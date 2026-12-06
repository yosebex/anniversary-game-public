const assert = require('node:assert/strict');
const test = require('node:test');
globalThis.window = globalThis;
require('../dist/tetris-core.js');
require('../dist/tetris-commentary.js');
require('../dist/tetris-scoring.js');
require('../dist/multiplayer-games.js');
require('../dist/tetris-prediction.js');
const { Board, W, H } = BlockArena;
const { BlockMatch } = MultiplayerGames;
const tripleRows = ['..##......', '....##....', '..........', '####.#####', '####..####', '####.#####'];

function stack(board, bottomRows, kind = 'T') {
  board.grid = Array.from({ length: H }, () => Array(W).fill(0));
  for (const [index, row] of bottomRows.entries()) {
    assert.equal(row.length, W);
    board.grid[H - bottomRows.length + index] = Array.from(row, cell => cell === '#' ? 8 : 0);
  }
  board.spawn(kind);
}

function input(board, action, count = 1) {
  for (let i = 0; i < count; i++) assert.equal(board.applyInput(action).changed, true, action);
}

function slot(board, lines, lip = true) {
  stack(board, [
    lip ? '...#......' : '..........',
    lines === 2 ? '###...####' : '.##...####',
    lines >= 1 ? '####.#####' : '.###.#####'
  ]);
  input(board, 'cw');
  input(board, 'down', H - 3);
  assert.ok(board.onGround());
}

function spin(board, lines) {
  slot(board, lines);
  input(board, 'cw');
  return board.applyInput('drop').lock;
}

for (const lines of [0, 1, 2]) test(`grounded T rotation clears ${lines} lines`, () => {
  const board = new Board(1);
  const result = spin(board, lines);
  assert.equal(result.tSpin, true);
  assert.equal(result.lines, lines);
  assert.equal(result.attack, lines * 2);
});

// The overhang forces the last rotation to kick down into a three-row well.
for (const mirror of [false, true]) test(`T-spin triple kicks into the ${mirror ? 'left' : 'right'} pocket`, () => {
  const board = new Board(1);
  stack(board, mirror ? tripleRows.map(row => Array.from(row).reverse().join('')) : tripleRows);
  const toward = mirror ? 'left' : 'right', away = mirror ? 'right' : 'left';
  const turn = mirror ? 'ccw' : 'cw', reverse = mirror ? 'cw' : 'ccw';
  if (mirror) input(board, 'right');
  input(board, 'down', 14);
  input(board, away, 2);
  input(board, reverse);
  input(board, 'down', 2);
  input(board, turn);
  input(board, 'down');
  input(board, toward, 2);
  input(board, turn);
  assert.equal(board.applyInput(reverse).changed, false);
  assert.equal(board.applyInput('down').changed, false);
  const lock = board.step(850);
  assert.equal(lock.lines, 3);
  assert.equal(lock.tSpin, true);
  assert.equal(lock.attack, 6);
});

test('two wall corners and one occupied front corner earn a full single', () => {
  const board = new Board(1);
  stack(board, ['.#########', '..........', '..........', '..........']);
  input(board, 'down', 16);
  input(board, 'left', 3);
  input(board, 'cw');
  assert.equal(board.current.x, -1);
  const lock = board.applyInput('drop').lock;
  assert.equal(lock.lines, 1);
  assert.equal(lock.tSpin, true);
  assert.equal(lock.attack, 2);
});

test('two occupied corners give an ordinary double after the same rotation', () => {
  const board = new Board(1);
  slot(board, 2, false);
  input(board, 'cw');
  const lock = board.applyInput('drop').lock;
  assert.equal(Boolean(lock.tSpin), false);
  assert.equal(lock.lines, 2);
  assert.equal(lock.attack, 1);
});

test('dropping from above into a three-corner slot gives an ordinary single', () => {
  const board = new Board(1);
  stack(board, ['...#......', '###...####', '####.#####']);
  input(board, 'cw');
  const lock = board.applyInput('drop').lock;
  assert.equal(Boolean(lock.tSpin), false);
  assert.equal(lock.lines, 1);
  assert.equal(lock.attack, 0);
});

test('successful player movement, gravity, hold and spawn clear the previous rotation', () => {
  const board = new Board(1);
  board.spawn('T');
  for (const action of ['right', 'left', 'down']) {
    input(board, 'cw');
    assert.equal(board.lastRotation, true);
    input(board, action);
    assert.equal(board.lastRotation, false);
  }
  input(board, 'ccw');
  board.step(700);
  assert.equal(board.lastRotation, false);
  input(board, 'cw');
  input(board, 'hold');
  assert.equal(board.lastRotation, false);
  input(board, 'cw');
  assert.equal(board.applyInput('hold').changed, false);
  assert.equal(board.lastRotation, true);
  board.spawn('T');
  assert.equal(board.lastRotation, false);
});

function ordinaryClear(board, lines) {
  stack(board, Array(lines).fill('#####.####'), 'I');
  input(board, 'cw');
  const lock = board.applyInput('drop').lock;
  assert.equal(lock.lines, lines);
  assert.equal(Boolean(lock.tSpin), false);
  return lock;
}

test('ordinary clears retain their base attacks', () => {
  for (const [index, expected] of [0, 1, 2, 4].entries()) {
    assert.equal(ordinaryClear(new Board(1), index + 1).attack, expected);
  }
});

test('rotating an O at the floor against a wall of blocks gives an ordinary single', () => {
  const board = new Board(1);
  stack(board, ['......#...', '####..####'], 'O');
  input(board, 'down', H - 2);
  input(board, 'cw');
  const lock = board.applyInput('drop').lock;
  assert.equal(Boolean(lock.tSpin), false);
  assert.equal(lock.lines, 1);
  assert.equal(lock.attack, 0);
});

test('T-spins share the four-line back-to-back chain and the existing combo bonuses', () => {
  const board = new Board(1);
  assert.equal(ordinaryClear(board, 4).attack, 4);
  assert.equal(spin(board, 1).attack, 3);
  assert.equal(spin(board, 2).attack, 6); // 4 base + 1 back-to-back + 1 combo
  assert.equal(spin(board, 0).attack, 0);
  assert.equal(board.combo, -1);
  assert.equal(ordinaryClear(board, 4).attack, 5);
  assert.equal(ordinaryClear(board, 1).attack, 0);
  assert.equal(spin(board, 2).attack, 5); // ordinary single broke the chain
});

test('defense AI earns the same triple and garbage cancellation as its placement forecast', () => {
  const board = new Board(77);
  stack(board, tripleRows);
  board.holdUsed = true;
  const pending = [{ lines: 8, hole: 2, source: 0 }];
  const choices = BlockArena.defenseChoices(board, pending, board.queue[0], true);
  const triple = choices.find(choice => choice.projected.result.tSpin && choice.projected.result.lines === 3);
  assert.ok(triple);
  assert.equal(triple.projected.result.attack, 6);
  assert.equal(triple.projected.applied, 2);
  const lock = BlockArena.defenseDrop(board, pending);
  assert.equal(lock.tSpin, true);
  assert.equal(lock.lines, 3);
  assert.equal(lock.attack, triple.projected.result.attack);
  assert.deepEqual(board.grid, triple.option.grid);
});

test('a mid-spin snapshot predicts and restores the same defense, attack and alliance credit', t => {
  let now = 10_000;
  t.mock.method(Date, 'now', () => now);
  const roster = [
    { id: 'host', seat: 'blue-0', team: 'blue', host: true },
    { id: 'viewer', seat: 'red-0', team: 'red' }
  ];
  const match = new BlockMatch(roster, 'host', 'alliance');
  const viewer = match.players[1];
  slot(viewer.board, 2);
  viewer.pending.push({ lines: 3, hole: 7 });
  assert.equal(match.act('viewer', 'cw', 1), true);
  const snapshot = structuredClone(match.snapshot());
  const checkpoint = structuredClone(match.checkpoint());
  const midSpin = snapshot.players[1];
  assert.equal(midSpin.lastRotation, true);
  const predicted = TetrisPrediction.predict(midSpin, [{ id: 1, action: 'drop' }]);
  const restored = BlockMatch.restore(roster, 'host', structuredClone(snapshot), structuredClone(checkpoint));
  for (const game of [match, restored]) {
    assert.equal(game.act('viewer', 'drop', 1), true);
    const state = game.snapshot();
    const actual = state.players[1];
    assert.equal(actual.stats.defended, 3);
    assert.equal(actual.stats.sent, 1);
    assert.deepEqual(actual.personal, { lines: 2, attack: 4 });
    assert.equal(state.blockSeries.queued.red, 1);
    assert.equal(actual.lastSpinClear.lines, 2);
    assert.equal(actual.lastSpinClear.attack, 4);
    assert.equal(predicted.stats.defended, actual.stats.defended);
    assert.deepEqual(predicted.grid, actual.grid);
    assert.deepEqual(predicted.current, actual.current);
    assert.equal(predicted.lastRotation, false);
  }
  now += 2500;
  assert.equal(match.snapshot().players[1].lastSpinClear, undefined);
  delete midSpin.lastRotation; // host checkpoints recorded before spin tracking
  const legacy = BlockMatch.restore(roster, 'host', snapshot, checkpoint);
  assert.equal(legacy.act('viewer', 'drop', 1), true);
  assert.deepEqual(legacy.players[1].personal, { lines: 2, attack: 1 });
});
