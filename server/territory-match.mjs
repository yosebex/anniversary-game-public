// A capture is settled on the tick the player gets home. Walking over the
// objective with an open line leaves both the board and the score untouched.
const stepMs = 170, prepareMs = 2600, breakMs = 2100, inputLeaseMs = 1300;
const roundCount = 3;
const directions = new Set(['up', 'down', 'left', 'right', 'stop']);
const sign = actor => actor.team === 'blue' ? 1 : -1;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const distance = (m, a, b) =>
  Math.abs(a % m.w - b % m.w) + Math.abs(Math.floor(a / m.w) - Math.floor(b / m.w));

function neighbor(m, pos, dir) {
  const x = pos % m.w;
  switch (dir) {
    case 'up': return pos >= m.w ? pos - m.w : pos;
    case 'down': return pos + m.w < m.land.length ? pos + m.w : pos;
    case 'left': return x ? pos - 1 : pos;
    case 'right': return x + 1 < m.w ? pos + 1 : pos;
    default: return pos;
  }
}

function nearest(m, pos, cells) {
  let best = -1, steps = Infinity;
  for (const cell of cells) {
    const d = distance(m, pos, cell);
    if (d < steps) { best = cell; steps = d; }
  }
  return best;
}

function ownCell(m, pos, team) {
  if (m.land[pos] === team) return pos;
  let best = -1, steps = Infinity;
  for (let cell = 0; cell < m.land.length; cell++) {
    if (m.land[cell] !== team) continue;
    const d = distance(m, pos, cell);
    if (d < steps) { best = cell; steps = d; }
  }
  return best;
}

function regroup(m, a, at) {
  a.pos = ownCell(m, a.home, sign(a));
  if (a.pos < 0) { a.pos = a.home; m.land[a.pos] = sign(a); }
  a.trail = []; a.stunUntil = at; a.direction = 'stop'; a.pending = null;
  a.heldUntil = 0; a.task = a.role === 'nari' ? 'guard' : null;
  if (a.isBot && a.role === 'viewer') a.route = [];
}

const pinRows = [.5, .29, .71];
// Number of open tiles between the crowd's initial border and a fresh pin.
const attackDistance = [2, 3, 4, 4, 5, 5, 6, 6, 7, 8];
const goalColumn = (width, viewers) =>
  width - 5 - attackDistance[viewers - 1];
const relayRows = [[.30,.70],[.58,.24],[.76,.44]];
const relayColumn = (width, viewers) => width - 5 - (viewers===1?2:3 + Math.floor(viewers / 3));

function prepareRelays(m) {
  const old = new Set(m.history.flatMap(round => round.sites));
  const x = relayColumn(m.w,m.actors.length - 2);
  const sites = [];
  for (const [index, fraction] of relayRows[m.round-1].entries()) {
    const preferred = Math.round((m.h-1)*fraction)*m.w + x - ((index+m.round)%2);
    let pos = -1, best = Infinity;
    for (let y=2;y<m.h-2;y++) for (let col=3;col<m.w-4;col++) {
      const cell=y*m.w+col;
      if (old.has(cell) || sites.some(site=>distance(m,site.pos,cell)<5)) continue;
      const cost=distance(m,preferred,cell)+(m.land[cell]===-1?m.w+m.h:0);
      if (cost<best) {best=cost;pos=cell;}
    }
    sites.push({id:index?'B':'A',pos,lit:false,by:null});
    m.land[pos]=0;
  }
  m.relays=sites;m.goal=sites[0].pos;
  m.defense={carrier:null,banks:0,needed:2,bankX:m.actors[0].home%m.w-1};
  openRelayAccess(m);
}

// A stroke lying directly on a relay is uncredited. In particular, if that
// stroke seals the last opening around the tile, preserve a route to it for a
// subsequent proper circuit. Usually this takes a single boundary tile.
function openRelayAccess(m) {
  const reachable=outside(m,-1);
  for (const relay of m.relays) {
    if (relay.lit || reachable[relay.pos]) continue;
    const paths=[[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy])=>{
      let x=relay.pos%m.w,y=Math.floor(relay.pos/m.w);
      const bank=[];
      while(x>=0&&x<m.w&&y>=0&&y<m.h) {
        const p=y*m.w+x;
        if (reachable[p]) break;
        if (m.land[p]===-1) bank.push(p);
        x+=dx;y+=dy;
      }
      return bank;
    });
    const shortest=paths.reduce((a,b)=>a.length<=b.length?a:b);
    for (const p of shortest) m.land[p]=0;
  }
}

function prepareRound(m, at) {
  if (m.rulesVersion===2) prepareRelays(m);
  else prepareLegacyGoal(m);
  for (const a of m.actors) if (!a.withdrawn) regroup(m, a, 0);
  m.status = 'countdown'; m.time = at; m.phaseEndsAt = at + prepareMs;
  m.nariThinkAt = 0; m.nariMoveAt = 0; m.nariTarget = m.goal;
}

function prepareLegacyGoal(m) {
  const viewers = m.actors.length - 2;
  const desiredX = goalColumn(m.w, viewers);
  const desiredY = Math.round((m.h - 1) * pinRows[m.round - 1]);
  const target = desiredY * m.w + desiredX;
  const eligible = [];
  for (let y = 2; y < m.h - 2; y++) for (let x = 2; x < m.w - 2; x++) {
    const p = y * m.w + x;
    if (m.land[p] !== -1 && !m.history.some(r => r.goal === p)) eligible.push(p);
  }
  m.goal = eligible.length ? nearest(m, target, eligible) : target;
  // If the entire interior was already occupied, reopen the announced tile.
  if (m.land[m.goal] === -1) m.land[m.goal] = 0;
}

export function createTerritoryMatch(players, now) {
  const host = players.find(p => p.host), nari = players.find(p => p.kind === 'boss');
  const viewers = players.filter(p => !p.host && !p.inLobby &&
    (!p.bot || (p.kind === 'audience-bot' && p.team === 'red')));
  if (!host || !nari || viewers.length < 1 || viewers.length > 10) {
    throw new Error('영역 탈환전에는 요망, 나리와 시청자 1~10명이 필요합니다.');
  }
  const size = Math.floor((viewers.length - 1) / 4);
  const w = 20 + size * 3, h = 19 + size * 2, land = Array(w * h).fill(0);
  const blueEdge = relayColumn(w,viewers.length) - (viewers.length===1?5:4);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (x <= blueEdge) land[y * w + x] = 1;
    if (x >= w - 5) land[y * w + x] = -1;
  }
  const actors = [host, nari, ...viewers].map((p, i) => {
    const role = i === 0 ? 'host' : i === 1 ? 'nari' : 'viewer';
    const slot = i < 2 ? i : i - 2;
    const row = i < 2 ? Math.floor(h / 2) + (i === 0 ? -3 : 3)
      : 2 + Math.floor((h - 4) * (slot + .5) / viewers.length);
    return {id:p.id, name:p.name, role, team:i < 2 ? 'blue' : 'red', slot, isBot:i === 1 || !!p.bot,
      home:row * w + (i < 2 ? blueEdge : w - 5), seq:0, cuts:0, captures:0};
  });
  const m = {game:'territory', rulesVersion:2, w,h, land,actors, started:now, round:1, roundCount, tickMs:stepMs,
    roundMs:32000 - 600 * (viewers.length - 1), points:{blue:0,red:0}, history:[], events:[], nextEventId:1,winner:null};
  prepareRound(m, now);
  return m;
}

// As in local territory play, only cells made unreachable from the outside by
// THIS line are awarded; unrelated holes and existing land do not score.
function outside(m, team, wall) {
  const seen = new Uint8Array(m.land.length), queue = new Uint16Array(m.land.length);
  let head = 0, tail = 0;
  function add(p) {
    if (!seen[p] && m.land[p] !== team && !wall?.has(p)) {
      seen[p] = 1; queue[tail++] = p;
    }
  }
  for (let x = 0; x < m.w; x++) { add(x); add((m.h - 1) * m.w + x); }
  for (let y = 1; y < m.h - 1; y++) { add(y * m.w); add((y + 1) * m.w - 1); }
  while (head < tail) {
    const p = queue[head++], x = p % m.w;
    if (x) add(p - 1);
    if (x + 1 < m.w) add(p + 1);
    if (p >= m.w) add(p - m.w);
    if (p + m.w < m.land.length) add(p + m.w);
  }
  return seen;
}

function closeLine(m, a) {
  const team = sign(a), path = new Set(a.trail);
  const before = outside(m, team), after = outside(m, team, path);
  const cells = [];
  for (let p = 0; p < m.land.length; p++)
    if (m.land[p] !== team && (path.has(p) || (before[p] && !after[p]))) cells.push(p);
  return cells;
}

function stepToward(m, pos, target) {
  if (target < 0 || target === pos) return pos;
  const dx = target % m.w - pos % m.w, dy = Math.floor(target / m.w) - Math.floor(pos / m.w);
  if (Math.abs(dy) > Math.abs(dx)) return pos + Math.sign(dy) * m.w;
  return pos + Math.sign(dx);
}

// Plot the two ends of an excursion on the CURRENT red boundary. On later
// rounds this can include land won by another viewer a moment earlier.
function redLanding(m, x, y) {
  const row = y * m.w;
  for (let col = x + 1; col < m.w; col++) if (m.land[row + col] === -1) return row + col;
  return ownCell(m, row + x, -1);
}

function plotAudienceRoute(m, a) {
  a.attempt = (a.attempt ?? 0) + 1;
  const remaining=m.relays?.filter(r=>!r.lit);
  const relay=remaining?.[(a.slot + m.round + a.attempt)%remaining.length];
  const target=relay?.pos??m.goal, x = target % m.w, y = Math.floor(target / m.w);
  if (relay) a.targetRelay=relay.id;
  // Replays use only persisted information. Neighboring pilots need different
  // flanks; retries should also be able to take a previously unguarded route.
  let pattern = Math.imul((m.started ^ (a.slot * 733 + m.round * 199 + a.attempt * 2371)), 2654435761);
  pattern = (pattern ^ (pattern >>> 16)) >>> 0;
  const flank = pattern & 1 ? -1 : 1, direct = !relay && pattern % 4 === 0;
  const launchY = clamp(y + (direct ? 0 : flank * (1 + (pattern >>> 3) % 4)), 1, m.h - 2);
  const returnY = clamp(y - flank * (1 + (pattern >>> 6) % 3), 1, m.h - 2);
  const turnX = direct ? x : Math.max(1, x - 1 - (pattern >>> 9) % 2);
  const launch = redLanding(m, x, launchY), landing = redLanding(m, x, returnY);
  a.route = [launch, launchY * m.w + turnX, returnY * m.w + turnX, landing].filter(p => p >= 0);
}

function audienceMove(m, a, at) {
  // Visible hesitations stagger waves without increasing anyone's movement rate.
  const tick = Math.floor((at - m.started) / stepMs);
  if ((tick + a.slot * 3) % 9 === 0) return a.pos;
  if (m.rulesVersion===2) {
    const host=m.actors[0];
    if (m.defense.carrier && a.slot%3===0 && host.trail.length) {
      const intercept=nearest(m,a.pos,host.trail);
      if (distance(m,a.pos,intercept)<=2) return stepToward(m,a.pos,intercept);
    }
    if (!a.trail.length && a.route?.length && m.relays.some(r=>r.id===a.targetRelay&&r.lit)) a.route=[];
  }
  if (!a.route?.length) {
    if (a.trail.length) {
      const home = ownCell(m, a.pos, -1);
      if (home >= 0) a.route = [home];
    }
    if (!a.route?.length) plotAudienceRoute(m, a);
  }
  while (a.route.length && a.route[0] === a.pos) a.route.shift();
  return a.route.length ? stepToward(m, a.pos, a.route[0]) : a.pos;
}

function nariDecision(m, nari, at) {
  const host = m.actors[0], viewers = m.actors.slice(2).filter(a => !a.withdrawn && a.stunUntil <= at);
  const refuge = ownCell(m, nari.pos, 1);
  let intercept = -1, best = Infinity, threat = Infinity, cover = -1, coverDistance = Infinity;
  for (const rival of viewers) {
    for (const p of nari.trail) threat = Math.min(threat, distance(m, p, rival.pos));
    for (const p of host.trail) {
      const d = distance(m, rival.pos, p);
      if (d < coverDistance) { cover = p; coverDistance = d; }
    }
    if (!rival.trail.length || (rival.stunUntil > 0 && at < rival.stunUntil + 1100)) continue;
    const p = nearest(m, nari.pos, rival.trail);
    const d = distance(m, nari.pos, p), safe = ownCell(m, rival.pos, -1);
    // She has the same board as the host, not the rival's next input.
    if (d <= 4 && d < best && (d === 1 || safe < 0 || d <= distance(m, rival.pos, safe))) {
      intercept = p; best = d;
    }
  }
  if (m.defense?.carrier && cover>=0 && coverDistance<=4) {
    nari.task='cover';m.nariTarget=cover;
  } else if (nari.trail.length >= 3 && refuge >= 0 && (threat <= 2 || nari.trail.length >= 8) && best > 1) {
    nari.task = 'return'; m.nariTarget = refuge;
  } else if (cover >= 0 && coverDistance <= 4 && best > 1) {
    nari.task = 'cover'; m.nariTarget = cover;
  } else if (intercept >= 0) {
    nari.task = 'intercept'; m.nariTarget = intercept;
  } else if (host.trail.length && cover >= 0) {
    nari.task = 'cover'; m.nariTarget = cover;
  } else {
    nari.task = 'guard';
    // Guard the flank opposite the host. A stationary Nari does not occupy the
    // pin itself, so a lone attacker can feint and approach from either side.
    let goal=m.goal;
    const other=m.relays?.find(r=>!r.lit && distance(m,host.pos,r.pos)>distance(m,host.pos,goal));
    if (other) goal=other.pos;
    const flank = Math.floor(host.pos / m.w) <= Math.floor(goal / m.w) ? 1 : -1;
    const row = clamp(Math.floor(goal / m.w) + flank * 2, 1, m.h - 2);
    m.nariTarget = row * m.w + goal % m.w - 2;
  }
}

function nextPosition(m, a, at) {
  if (a.withdrawn || a.stunUntil > at) return a.pos;
  if (a.isBot && a.role === 'viewer') return audienceMove(m, a, at);
  if (a.role !== 'nari') {
    const direction = a.pending ?? (at <= a.heldUntil ? a.direction : 'stop');
    a.pending = null;
    return neighbor(m, a.pos, direction);
  }
  if (at >= m.nariThinkAt) {
    nariDecision(m, a, at);
    m.nariThinkAt = at + 3 * stepMs;
  }
  if (at < m.nariMoveAt) return a.pos;
  const cadence=m.rulesVersion===2 && m.actors.length===3?3:m.actors.length<5?2:1;
  m.nariMoveAt = at + cadence * stepMs;
  return stepToward(m, a.pos, m.nariTarget);
}

function award(m, team, at, scorer, reason = team==='red'?'captured':'held') {
  m.points[team]++;
  m.history.push({round:m.round, goal:m.goal, team, at, scorer, reason,
    ...(m.relays?{sites:m.relays.map(r=>r.pos),relays:m.relays.filter(r=>r.lit).length,banks:m.defense.banks}:{})});
  if (m.round === roundCount) {
    m.status = 'finished'; m.winner = m.points.blue > m.points.red ? 'blue' : 'red'; m.phaseEndsAt = at;
  } else {
    m.status = 'break'; m.phaseEndsAt = at + breakMs;
  }
}

function event(m,kind,at,cell,actor,extra={}) {
  if (kind==='cut' && m.events.some(e=>e.kind==='cut'&&e.actor===actor&&at-e.at<680)) return;
  m.events.push({id:m.nextEventId++,round:m.round,kind,at,cell,actor,...extra});
  if (m.events.length>20) {
    const minor=m.events.findIndex(e=>at-e.at>=3000 || e.kind==='cut');
    m.events.splice(minor<0?0:minor,1);
  }
}

function move(m, at) {
  const actors = m.actors, next = actors.map(a => nextPosition(m, a, at)), cut = new Set();
  const nari = actors[1], host=actors[0], cutters=new Map();
  for (let i = 0; i < actors.length; i++) {
    const attacker = actors[i];
    if (attacker.withdrawn || attacker.stunUntil > at) continue;
    for (let j = 0; j < actors.length; j++) {
      const victim = actors[j];
      if (attacker.team === victim.team || cut.has(j) || victim.stunUntil > at || !victim.trail.length) continue;
      const p = next[i];
      if (!victim.trail.includes(p) && !(p === next[j] && m.land[p] !== sign(victim))) continue;
      if (victim.role === 'host' && nari.stunUntil <= at && nari.task === 'cover' && next[1] === p) continue;
      cut.add(j); attacker.cuts++;cutters.set(j,attacker);
    }
  }
  if (m.defense) {
    for (const [victim,cutter] of cutters) {
      const pos=next[actors.indexOf(cutter)];
      event(m,'cut',at,pos,cutter.id,{target:actors[victim].id});
      if (actors[victim].id===m.defense.carrier) {
        m.defense.carrier=null;event(m,'lost',at,pos,cutter.id,{target:actors[victim].id});
      }
    }
    if (!cut.has(0) && !m.defense.carrier && m.land[next[0]]!==1) {
      const hit=[...cutters].find(([,a])=>a===host);
      if (hit) {
        m.defense.carrier=host.id;
        event(m,'charged',at,next[0],host.id,{target:actors[hit[0]].id});
      }
    }
  }
  const claims = new Map(), enclosed=new Map();
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i];
    if (cut.has(i) || a.stunUntil > at || next[i] === a.pos) continue;
    a.pos = next[i];
    const returning=m.defense?.carrier===a.id;
    if (m.land[a.pos] !== sign(a) || returning && a.pos%m.w>m.defense.bankX) {
      if (!a.trail.includes(a.pos)) a.trail.push(a.pos);
    } else if (a.trail.length) {
      for (const cell of closeLine(m, a)) {
        if (!claims.has(cell)) claims.set(cell, []);
        claims.get(cell).push(a);
        if (m.relays && a.team==='red' && m.relays.some(r=>!r.lit && r.pos===cell) && !a.trail.includes(cell))
          enclosed.set(cell,enclosed.get(cell)??a);
      }
      if (returning) {
        m.defense.carrier=null;m.defense.banks++;event(m,'banked',at,a.pos,a.id);
      }
      a.captures++; a.trail = [];
    }
  }
  let scorer = null;
  for (const [cell, group] of claims) {
    const team = group[0].team;
    if (group.some(a => a.team !== team)) continue;
    const relay=m.relays?.find(r=>!r.lit && r.pos===cell);
    if (team==='red' && relay) {
      const actor=enclosed.get(cell);
      if (!actor) {m.land[cell]=0;continue;}
      relay.lit=true;relay.by=actor.id;scorer=actor.id;
      event(m,'relay',at,cell,actor.id,{relay:relay.id});
    }
    m.land[cell] = sign(group[0]);
    if (!m.relays && cell === m.goal && team === 'red') scorer = group[0].id;
  }
  // A lone viewer must be able to use a successful counter-cut to finish a
  // circuit before both defenders converge again.
  for (const i of cut) {
    const recovery=m.rulesVersion===2 && actors.length===3 && i<2?2200:850;
    regroup(m,actors[i],at+recovery);
  }
  // Without land a team cannot close a new loop. Restore one cell, not a full base.
  for (const captain of [actors[0], actors.find(a=>a.role === 'viewer' && !a.withdrawn)])
    if (captain && !m.land.includes(sign(captain))) regroup(m, captain, at + 850);
  if (m.relays) {
    // Preserve one docking cell if a very large late circuit engulfs the base.
    const dock=host.home-1;
    if (claims.has(dock)) m.land[dock]=1;
    const unlit=m.relays.find(r=>!r.lit);
    // A simultaneous full attack and second bank favors the completed assault.
    // Cuts already resolved above can prevent either closure.
    if (!unlit) award(m,'red',at,scorer);
    else if (m.defense.banks>=m.defense.needed) award(m,'blue',at,host.id,'banked');
    else {
      m.goal=unlit.pos;
      if (claims.size) openRelayAccess(m);
    }
  } else if (scorer !== null) award(m, 'red', at, scorer);
}

export function advanceRoomTerritory(m, now) {
  if (m?.game !== 'territory' || m.status === 'finished' || !Number.isFinite(now)) return false;
  let changed = false;
  // Three timed rounds bound catch-up work even if every browser was suspended.
  while (m.status !== 'finished') {
    if (m.status === 'playing') {
      const next = m.time + stepMs;
      if (next <= now && next <= m.phaseEndsAt) { m.time = next; move(m, next); }
      else if (now >= m.phaseEndsAt) { m.time = m.phaseEndsAt; award(m, 'blue', m.time, null); }
      else break;
    } else {
      if (now < m.phaseEndsAt) break;
      m.time = m.phaseEndsAt;
      if (m.status === 'countdown') {
        m.status = 'playing'; m.phaseEndsAt = m.time + m.roundMs;
      } else {
        m.round++; prepareRound(m, m.time);
      }
    }
    changed = true;
  }
  return changed;
}

export function acceptTerritoryInput(m, playerId, data, now) {
  const a = m?.game === 'territory' && m.actors.find(actor => actor.id === playerId && actor.role !== 'nari' && !actor.isBot && !actor.withdrawn);
  if (!a) return {status:403, message:'이번 경기에 참가한 플레이어만 이동할 수 있습니다.'};
  if (!Number.isSafeInteger(data.seq) || data.seq < 1 || !directions.has(data.direction) || !Number.isInteger(data.round))
    return {status:400, message:'이동 방향과 순서를 확인해 주세요.'};
  advanceRoomTerritory(m, now);
  if (data.round !== m.round || m.status === 'finished' || m.status === 'break' || data.seq <= a.seq) return null;
  a.seq = data.seq;
  // Keep one down/up tap between ticks, but never turn key repeat into extra moves.
  if (data.direction !== 'stop' && data.direction !== a.direction && m.status === 'playing' && a.stunUntil <= now)
    a.pending = data.direction;
  a.direction = data.direction;
  a.heldUntil = now + inputLeaseMs;
  return null;
}

// Connection loss is handled by the input lease. An explicit withdrawal is
// permanent for this match and leaves already settled team and personal scores intact.
export function withdrawTerritoryPlayer(m, playerId) {
  const a = m?.game === 'territory' && m.actors.find(actor => actor.id === playerId && actor.role === 'viewer' && !actor.isBot);
  if (!a || a.withdrawn || m.status === 'finished') return false;
  a.withdrawn = true; a.trail = []; a.direction = 'stop'; a.heldUntil = 0; a.pending = null;
  return true;
}

export function viewTerritory(m) {
  const {w,h,land,started,round,roundCount,tickMs,points,history,goal,status,phaseEndsAt,time,winner} = m;
  return {game:'territory', w,h,land,started,round,roundCount,tickMs,points,history,goal,status,phaseEndsAt,time,winner,
    ...(m.rulesVersion===2?{rulesVersion:2,relays:m.relays,defense:m.defense,events:m.events}:{}),
    actors:m.actors.map(({direction,heldUntil,pending,route,attempt,targetRelay,...actor}) => actor)};
}
