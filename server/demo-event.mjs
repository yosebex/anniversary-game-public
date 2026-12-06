import {applyEvents, externalTetrisPreviousSeriesId} from './event-registry.mjs';

export async function seedDemoEvent(db, now = Date.now()) {
  const entrants = ['A', 'B', 'C'].map(letter => ({id: 'demo-' + letter, name: '샘플 ' + letter}));
  const timestamp = now - 60_000;
  const actions = entrants.map(person => ({kind: 'join', ...person, code: 'DEMO'}));
  const word = {game: 'word', seriesId: 'demo:word'};
  const pendingTetris = {game: 'tetris', seriesId: externalTetrisPreviousSeriesId};
  actions.push(
    {kind: 'attend', ...word, roundId: 'demo:word:r1', entrants},
    {kind: 'score', ...word, sourceId: word.seriesId, entries: entrants.map((p, i) => ({id: p.id, units: [3864, 2856, 2156][i]}))},
    {kind: 'result', ...word, resultId: 'demo:word:result', winner: 'ai', aiShare: 55, viewerShare: 45},
    {kind: 'attend', ...pendingTetris, roundId: 'demo:tetris:site-r1', entrants},
    {kind: 'importExternalTetris', expectedSeriesId: pendingTetris.seriesId}
  );
  await applyEvents(db, actions, timestamp);
}
