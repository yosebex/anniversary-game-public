import assert from 'node:assert/strict';
import test from 'node:test';
import start from '../server/local.cjs';

async function post(origin, endpoint, data) {
  const response = await fetch(origin + '/api/room/' + endpoint, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
  });
  const body = await response.json();
  assert.ok(response.ok, JSON.stringify(body));
  return body;
}

test('sample totals and round details are visible to a local host', async () => {
  const demo = await start({port: 0, sampleResults: true});
  try {
    const {origin} = demo;
    const anonymous = (await post(origin, 'event', {action: 'view'})).event;
    assert.deepEqual(anonymous.ranking, []);
    assert.deepEqual(anonymous.externalTetris.wins, {ai: 2, viewers: 3});
    const host = await post(origin, 'create', {code: 'SAMP', nickname: '데모 진행자', matchFormat: 'alliance'});
    const {event} = await post(origin, 'event', {action: 'view', code: 'SAMP', token: host.token});
    assert.equal(event.isHost, true);
    assert.equal(event.externalTetris.rounds.length, 5);
    assert.deepEqual(event.ranking.map(row => row.name).sort(), ['샘플 A', '샘플 B', '샘플 C']);
    assert.equal(event.ranking.find(row => row.name === '샘플 A').games.word, 28);
    const song = await fetch(origin + '/audio/demo-agg.wav');
    const bytes = Buffer.from(await song.arrayBuffer());
    assert.match(song.headers.get('Content-Type'), /^audio\/wav/);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    const portrait = await fetch(origin + '/portraits/robot.png');
    assert.equal(portrait.headers.get('Content-Type'), 'image/png');
    assert.equal((await fetch(origin + '/audio/agg.mp3')).status, 404);
  } finally {
    await demo.close();
  }
});

test('standard local launch leaves the event open for new records', async () => {
  const demo = await start({port: 0});
  try {
    const {event} = await post(demo.origin, 'event', {action: 'view'});
    assert.equal(event.phase, 'open');
    assert.deepEqual(event.sports, {});
  } finally {
    await demo.close();
  }
});
