'use strict';

const sports = ['word', 'fps', 'tetris', 'rhythm', 'racing'];
const loopback = url => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);

function finalBoard(room) {
  const match = room.match;
  if (room.phase !== 'playing' || !match || match.warmup || room.roundReadiness || room.wordReadiness) return false;
  if (room.game === 'fps') return Boolean(match.finals);
  if (room.game === 'racing') return match.status === 'finished' && !match.set?.nextTrack;
  if (room.game === 'rhythm') return match.status === 'finished' && !match.set?.nextSong;
  if (room.game === 'tetris') return match.blockSeries?.phase === 'finished';
  return room.game === 'word' && match.status === 'finished' && match.roundLimit === 7;
}

// The signed-in human explicitly readies each round and dismisses the final board.
// The regular start button also waits for the dictionary, score chart and eligible FPS seats.
function nextAction(room, playerId, {role, participantId, nextGame}) {
  const me = [...room.players, ...(room.fpsSpectators || [])].find(p => p.id === playerId);
  const host = role === 'host';
  if (!room.localRehearsal || !me?.rehearsalDriver || host !== (room.hostId === playerId)) return;
  const human = room.players.find(p => p.id === participantId);
  const occupant = room.eventOccupants?.find(p => p.id === participantId);
  if (room.phase === 'lobby') {
    if (room.matchInProgress) {
      const entry = room.nextRoundEntry;
      if (!host && entry && !entry.ready && !entry.locked) return {
        path: 'round-join-ready', payload: {matchId: room.matchId, round: entry.round, ready: true}
      };
      return;
    }
    if (!host) {
      if (!me.ready && (!room.fpsAudienceIds || room.fpsAudienceIds.includes(playerId))) return {path: 'ready', payload: {ready: true}};
      return;
    }
    if (!human || !nextGame) return;
    if (nextGame !== room.game) return {path: 'game', payload: {game: nextGame}};
    if (human.ready || (room.game === 'fps' && room.fpsAudienceIds && !room.fpsAudienceIds.includes(participantId))) {
      return {click: '#startButton'};
    }
    return;
  }
  if (finalBoard(room)) {
    if (host && !occupant?.inLobby) return;
    return {path: host ? 'end' : 'return', payload: {matchId: room.matchId}};
  }
  const ready = room.wordReadiness || room.roundReadiness;
  if (ready && !ready.started) {
    const payload = {matchId: room.matchId, round: ready.round};
    if (!host && !ready.ids.includes(playerId)) return {path: 'round-ready', payload: {...payload, ready: true}};
    if (host && occupant && ready.ids.length === ready.total &&
      (!occupant.inLobby || (room.roundQueue && room.roundQueue.total === room.roundQueue.ready))) {
      return {path: 'round-start', payload};
    }
    return;
  }
  if (room.game === 'fps') {
    if (room.match?.awaitingNextRound && host) return {click: '#fpsNext'};
    return {click: '#connect, #activate'};
  }
}

async function roomPost(page, code, path, payload) {
  return page.evaluate(async ({code, path, payload}) => {
    const session = JSON.parse(sessionStorage.getItem('arenaRoomSession') || 'null');
    if (session?.code !== code) return null;
    const response = await fetch('/api/room/' + path, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({code, token: session.token, ...payload}), signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error('리허설 ' + path + ' 요청 실패 (' + response.status + ')');
    if (path === 'event') return (await response.json()).event?.marbles || [];
    return null;
  }, {code, path, payload});
}

function driveRehearsalPage(page, {role, participantId, games = sports, onError, onComplete} = {}) {
  if (!['host', 'viewer'].includes(role) || (role === 'host' && !participantId)) throw Error('리허설 참가자 역할을 확인해 줘.');
  let latest, playerId, code, running = false, stopped = false, index = 0, finishedSport, lastError = '', drawCheck = 0;
  const order = [...new Set([...games, ...sports])].filter(game => sports.includes(game));
  async function observed(response) {
    const url = new URL(response.url());
    if (url.pathname !== '/api/room/state' || !loopback(url) || !response.ok()) return;
    try {
      const room = await response.json();
      if (stopped || !room.localRehearsal || (latest && (room.code !== latest.code || room.revision < latest.revision))) return;
      latest = room;
    } catch { /* Navigation may discard the previous page's pending response. */ }
  }
  async function tick() {
    if (running || stopped || !latest || !loopback(page.url())) return;
    running = true;
    try {
      if (!playerId) {
        const identity = await page.evaluate(() => {
          const s = JSON.parse(sessionStorage.getItem('arenaRoomSession') || 'null');
          return s && {playerId: s.playerId, code: s.code};
        });
        if (!identity) return;
        ({playerId, code} = identity);
      }
      const room = latest;
      if (room.code !== code) return;
      const isHost = role === 'host' && room.hostId === playerId && room.players.some(p => p.id === playerId && p.rehearsalDriver);
      if (isHost && finalBoard(room)) finishedSport = room.game;
      if (isHost && finishedSport && room.phase === 'lobby' && !room.matchInProgress) {
        index = order.indexOf(finishedSport) + 1;
        finishedSport = null;
        if (index === order.length) onComplete?.();
      }
      if (isHost && (finishedSport || index > 0 && room.phase === 'lobby') && Date.now() - drawCheck > 6000) {
        drawCheck = Date.now();
        const draws = await roomPost(page, code, 'event', {action: 'view'});
        for (const draw of draws || []) {
          if (draw.phase === 'pending') await roomPost(page, code, 'event', {action: 'startDraw', matchId: draw.matchId});
        }
      }
      const action = nextAction(room, playerId, {role, participantId, nextGame: order[index]});
      if (action?.path) await roomPost(page, code, action.path, action.payload);
      if (action?.click) {
        const controls = page.locator(action.click);
        for (const button of await controls.all()) {
          if (await button.isVisible() && await button.isEnabled()) {
            await button.click({timeout: 1000});
            break;
          }
        }
      }
      lastError = '';
    } catch (error) {
      if (!stopped && !page.isClosed() && !/Execution context was destroyed|detached|Timeout 1000ms/.test(error.message) && lastError !== error.message) {
        lastError = error.message;
        onError?.(error);
      }
    } finally { running = false; }
  }
  const timer = setInterval(tick, 800);
  timer.unref?.();
  function stop() {
    stopped = true;
    clearInterval(timer);
    page.off('response', observed);
    page.off('close', stop);
  }
  page.on('response', observed);
  page.once('close', stop);
  return stop;
}

module.exports = {driveRehearsalPage, finalBoard, nextAction};
