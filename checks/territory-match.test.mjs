import assert from 'node:assert/strict';
import test from 'node:test';
import {acceptTerritoryInput, advanceRoomTerritory, createTerritoryMatch, viewTerritory, withdrawTerritoryPlayer} from '../server/territory-match.mjs';

const makeRoster = n => [
  {id:'host', name:'요망', host:true, token:'private'},
  {id:'boss', name:'개나리', bot:true, kind:'boss'},
  ...Array.from({length:n}, (_, i) => ({id:'p'+i, name:'시청자 '+i, bot:false}))
];
function start(n = 1) {
  const m = createTerritoryMatch(makeRoster(n), 1000);
  advanceRoomTerritory(m,m.phaseEndsAt);
  return m;
}
function press(m, actor, direction, at = m.time + 1) {
  assert.equal(acceptTerritoryInput(m,actor.id,{round:m.round, seq:actor.seq+1, direction},at), null);
}
function steps(m, actor, direction, count) {
  for (let i = 0; i < count; i++) {
    press(m,actor,direction);
    advanceRoomTerritory(m,m.time + m.tickMs);
  }
}

test('duo and actual entrants play, with no filler bots or private roster properties in snapshots', () => {
  const roster = [...makeRoster(10), {id:'filler',bot:true}, {id:'waiting',inLobby:true}];
  const m = createTerritoryMatch(roster, 0), v = viewTerritory(m);
  assert.deepEqual(v.actors.slice(0,2).map(a=>[a.team,a.role]), [['blue','host'],['blue','nari']]);
  assert.equal(v.actors.filter(a=>a.team==='red').length,10);
  assert.equal(new Set(v.actors.map(a=>a.home)).size,12);
  assert(!JSON.stringify(v).includes('private'));
  assert(!JSON.stringify(v).includes('heldUntil'));
  assert.throws(()=>createTerritoryMatch(makeRoster(0),0));
});

function walk(m,a,x,y) {
  const dx=x-a.pos%m.w, dy=y-Math.floor(a.pos/m.w);
  steps(m,a,dy>0?'down':'up',Math.abs(dy));
  steps(m,a,dx>0?'right':'left',Math.abs(dx));
  press(m,a,'stop');
}

function surround(m,a,relays) {
  const left=Math.min(...relays.map(r=>r.pos%m.w))-1;
  const top=Math.min(...relays.map(r=>Math.floor(r.pos/m.w)))-1;
  const bottom=Math.max(...relays.map(r=>Math.floor(r.pos/m.w)))+1;
  const dock=m.w-5;
  walk(m,a,dock,top);walk(m,a,left,top);walk(m,a,left,bottom);walk(m,a,dock,bottom);
}

test('brushing a relay with a retraced line leaves it neutral and still capturable with an actual loop', () => {
  const m=start(), a=m.actors[2], [first,second]=m.relays;
  m.actors[1].stunUntil=m.phaseEndsAt;
  const x=first.pos%m.w,y=Math.floor(first.pos/m.w);
  walk(m,a,m.w-5,y);walk(m,a,x,y);walk(m,a,m.w-5,y);
  assert.equal(m.land[first.pos],0);
  assert.equal(first.lit,false);
  assert.deepEqual(m.points,{blue:0,red:0});
  surround(m,a,[first]);
  assert(first.lit);assert.equal(first.by,a.id);
  assert(!second.lit);assert.equal(m.status,'playing');assert.equal(m.goal,second.pos);
  surround(m,a,[second]);
  assert.equal(m.status,'break');assert.equal(m.history[0].relays,2);
  assert.deepEqual(m.points,{blue:0,red:1});
  assert.deepEqual(m.events.filter(e=>e.kind==='relay').map(e=>e.relay),['A','B']);
  advanceRoomTerritory(m,m.phaseEndsAt);
  assert(m.relays.every(r=>!r.lit && !m.history[0].sites.includes(r.pos)));
});

test('one riskier closed line can genuinely enclose both relays', () => {
  const m=start(), a=m.actors[2];m.actors[1].stunUntil=m.phaseEndsAt;
  surround(m,a,m.relays);
  assert.equal(m.history[0].reason,'captured');
  assert.equal(m.history[0].scorer,a.id);
  const [first,second]=m.events.filter(e=>e.kind==='relay');
  assert.equal(first.at,second.at);assert.notEqual(first.id,second.id);
});

function earnCharge(m,row) {
  const [host,,attacker]=m.actors, edge=host.home%m.w;
  walk(m,host,edge,row);
  walk(m,attacker,m.w-5,row);walk(m,attacker,edge+2,row);walk(m,attacker,edge+2,row+1);
  walk(m,host,edge+2,row);
  assert.equal(m.defense.carrier,host.id);
  assert(attacker.stunUntil>m.time);
}

test('a host banks by physically returning with a charge, and can win on the last tick', () => {
  const m=start(), host=m.actors[0], edge=host.home%m.w, row=Math.floor(host.home/m.w);
  m.actors[1].stunUntil=m.phaseEndsAt;
  earnCharge(m,row);
  walk(m,host,edge,row);
  assert.equal(m.defense.banks,0);assert(host.trail.length);assert.equal(m.defense.carrier,host.id);
  walk(m,host,m.defense.bankX,row);
  assert.equal(m.defense.banks,1);assert.equal(m.defense.carrier,null);
  steps(m,host,'stop',6);
  assert.equal(m.defense.banks,1);
  earnCharge(m,row+2);
  walk(m,host,m.defense.bankX+1,row+2);
  m.phaseEndsAt=m.time+m.tickMs;
  steps(m,host,'left',1);
  assert.equal(m.history[0].reason,'banked');assert.equal(m.history[0].banks,2);
  assert.equal(m.history[0].at,m.time);assert.equal(m.points.blue,1);
});

test('an attacker can cut the exposed carrier on the exact bank tick and cancel the deposit', () => {
  const m=start(2), [host,nari,,rival]=m.actors, row=Math.floor(host.home/m.w), edge=host.home%m.w;
  nari.stunUntil=m.phaseEndsAt;
  walk(m,rival,edge+1,row+1);
  earnCharge(m,row);
  walk(m,host,m.defense.bankX+1,row);
  press(m,rival,'up');press(m,host,'left');advanceRoomTerritory(m,m.time+m.tickMs);
  assert.equal(m.defense.carrier,null);
  assert.equal(m.defense.banks,0);
  assert(host.stunUntil>m.time);
  assert(m.events.some(e=>e.kind==='lost' && e.actor===rival.id && e.target===host.id));
});

test('cutting multiple exposed lines in one step grants the duo one charge', () => {
  const m=start(2), [host,nari,...rivals]=m.actors, row=Math.floor(host.home/m.w), edge=host.home%m.w;
  nari.stunUntil=m.phaseEndsAt;
  for (const [index,rival] of rivals.entries()) {
    walk(m,rival,m.w-5,row);
    walk(m,rival,edge+2,row);
    walk(m,rival,edge+2,row+(index?1:-1));
  }
  walk(m,host,edge+2,row);
  assert.equal(host.cuts,2);
  assert.equal(m.events.filter(e=>e.kind==='charged').length,1);
  walk(m,host,m.defense.bankX,row);
  assert.equal(m.defense.banks,1);
  assert.equal(m.status,'playing');
});

test('an idle defender on blue territory cannot earn or bank charges by repeated contact', () => {
  const m=start(), [host,nari,rival]=m.actors, row=Math.floor(host.home/m.w);
  nari.stunUntil=m.phaseEndsAt;
  for (let pass=0;pass<3;pass++) {
    walk(m,rival,m.w-5,row);
    steps(m,rival,'left',m.w-5-host.pos%m.w);
    steps(m,host,'stop',6);
  }
  assert.equal(host.cuts,3);assert.equal(m.defense.carrier,null);assert.equal(m.defense.banks,0);
  assert(!m.events.some(e=>e.kind==='charged'));
});

test('Nari covers a threatened tile of the host line and physically prevents the cut', () => {
  const m=start(), [host,nari,viewer]=m.actors;
  host.pos=m.goal-1; host.trail=[m.goal,host.pos];
  nari.pos=m.goal; viewer.pos=m.goal+1;
  press(m,viewer,'left'); advanceRoomTerritory(m,m.time+m.tickMs);
  assert.equal(nari.task,'cover');
  assert.equal(nari.pos,m.goal);
  assert.equal(host.stunUntil,0);
  assert.deepEqual(host.trail,[m.goal,m.goal-1]);
  assert.equal(viewer.cuts,0);
});

test('short taps move exactly one tile, old packets cannot steer, and a lost connection coasts to a stop', () => {
  const m=start(), a=m.actors[2], initial=a.pos;
  press(m,a,'up',m.time+10); press(m,a,'stop',m.time+20);
  assert.equal(acceptTerritoryInput(m,a.id,{seq:1,round:1,direction:'down'},m.time+30),null);
  advanceRoomTerritory(m,m.time+m.tickMs*3);
  assert.equal(a.pos,initial-m.w);
  press(m,a,'down');
  advanceRoomTerritory(m,m.time+8*m.tickMs);
  const afterLease=a.pos;
  advanceRoomTerritory(m,m.time+5*m.tickMs);
  assert.equal(a.pos,afterLease);
  assert.equal(acceptTerritoryInput(m,'latecomer',{seq:1,round:1,direction:'up'},m.time).status,403);
  assert.equal(acceptTerritoryInput(m,'boss',{seq:1,round:1,direction:'up'},m.time).status,403);
  assert.equal(acceptTerritoryInput(m,a.id,{seq:44,round:1,direction:'teleport'},m.time).status,400);
});

test('round locking, bounded catch-up and restart from stored JSON preserve the result', () => {
  const m=start(10), copy=JSON.parse(JSON.stringify(m)), viewer=m.actors[2];
  advanceRoomTerritory(m,m.phaseEndsAt);
  assert.equal(m.points.blue,1);
  advanceRoomTerritory(m,m.phaseEndsAt);
  assert.equal(m.round,2);
  assert.equal(acceptTerritoryInput(m,viewer.id,{seq:89,round:1,direction:'up'},m.time),null);
  assert.equal(viewer.seq,0);
  while(m.status!=='finished')advanceRoomTerritory(m,m.phaseEndsAt);
  advanceRoomTerritory(copy,9e12);
  assert.deepEqual(viewTerritory(copy),viewTerritory(m));
  assert.deepEqual(m.points,{blue:3,red:0});
  assert.equal(m.history.length,3);
  assert.equal(m.winner,'blue');
  assert.equal(advanceRoomTerritory(m,9e12),false);
});

test('explicit withdrawal clears the viewer line without erasing scores or changing the opponent lineup', () => {
  const m=start(2), a=m.actors[2], oldRoundMs=m.roundMs;
  steps(m,a,'left',1);
  assert(a.trail.length);
  a.cuts=3;
  assert(withdrawTerritoryPlayer(m,a.id));
  assert.equal(a.trail.length,0);
  assert.equal(acceptTerritoryInput(m,a.id,{round:1,seq:7,direction:'left'},m.time).status,403);
  const v=viewTerritory(m).actors.find(p=>p.id===a.id);
  assert.equal(v.cuts,3);
  assert(v.withdrawn);
  assert.equal(m.roundMs,oldRoundMs);
  assert.equal(withdrawTerritoryPlayer(m,a.id),false);
  assert.equal(withdrawTerritoryPlayer(m,'host'),false);
});

const practiceRoster = n => [
  ...makeRoster(0),
  ...Array.from({length:n}, (_, i) => ({
    id:'audience-bot-'+i, name:'시청자 봇 '+(i+1), seat:'red-'+i, team:'red', kind:'audience-bot', bot:true
  }))
];

test('only explicitly seated audience bots play practice and their steering plans stay private', () => {
  const m = createTerritoryMatch([...practiceRoster(2),makeRoster(1)[2],
    {kind:'audience-bot',team:'blue',bot:true}, {kind:'bot',team:'red',bot:true}], 500);
  advanceRoomTerritory(m,m.phaseEndsAt + m.tickMs*5);
  const actors = viewTerritory(m).actors, bots = actors.filter(a => a.role === 'viewer' && a.isBot);
  assert.equal(actors.length,5);
  assert.equal(bots.length,2);
  assert(bots.every(a => a.team === 'red' && !('route' in a) && !('attempt' in a)));
  assert(bots.some(a => a.pos !== a.home));
  assert.equal(acceptTerritoryInput(m,bots[0].id,{round:1,seq:1,direction:'up'},m.time).status,403);
  assert.equal(withdrawTerritoryPlayer(m,bots[0].id),false);
  const viewer = m.actors.find(a => a.id === 'p0');
  assert(!viewer.isBot);
  assert.equal(viewer.pos,viewer.home);
  steps(m,viewer,'up',1);
  assert.equal(viewer.pos,viewer.home-m.w);
});

test('practice attackers draw exposed lines and return home to earn real captures, including after persistence', () => {
  for (const count of [1,10]) {
    const m = createTerritoryMatch(practiceRoster(count),0);
    advanceRoomTerritory(m,m.phaseEndsAt);
    m.actors[1].stunUntil = m.phaseEndsAt;
    let before;
    while (m.status === 'playing') {
      before = new Map(m.actors.map(a => [a.id,{pos:a.pos,trail:a.trail.slice()}]));
      advanceRoomTerritory(m,m.time+m.tickMs);
      for (const a of m.actors.slice(2)) {
        const previous = before.get(a.id);
        assert(Math.abs(a.pos % m.w - previous.pos % m.w) +
          Math.abs(Math.floor(a.pos / m.w) - Math.floor(previous.pos / m.w)) <= 1);
      }
    }
    const event=m.history[0], scorer=m.actors.find(a => a.id === event.scorer);
    assert.equal(event.reason,'captured');
    assert(before.get(scorer.id).trail.length > 0);
    assert.deepEqual(scorer.trail,[]);
    assert.equal(m.land[scorer.pos],-1);
    assert.equal(m.land[event.goal],-1);
    advanceRoomTerritory(m,m.phaseEndsAt); // Next round, restore with AI plans in flight.
    advanceRoomTerritory(m,m.phaseEndsAt+8*m.tickMs);
    const restored=JSON.parse(JSON.stringify(m));
    while(m.status!=='finished')advanceRoomTerritory(m,m.phaseEndsAt);
    advanceRoomTerritory(restored,1e12);
    assert.deepEqual(viewTerritory(restored),viewTerritory(m));
  }
});

function defend(m) {
  const host=m.actors[0], x=p=>p%m.w, y=p=>Math.floor(p/m.w);
  let target=m.goal, shortest=Infinity;
  for (const a of m.actors.slice(2)) for (const p of a.trail) {
    const dist=Math.abs(x(p)-x(host.pos))+Math.abs(y(p)-y(host.pos));
    if (dist<shortest) {target=p;shortest=dist;}
  }
  const dx=x(target)-x(host.pos), dy=y(target)-y(host.pos);
  const direction=dx?(dx>0?'right':'left'):dy?(dy>0?'down':'up'):'stop';
  press(m,host,direction);
}

test('practice opponents can attack and be beaten by ordinary defensive inputs at each crowd size', () => {
  for (let n=1;n<=10;n++) {
    const outcomes=new Set();
    for (let seed=0; seed<24 && outcomes.size<2; seed++) {
      const m=createTerritoryMatch(practiceRoster(n),seed*947);
      while (m.status !== 'finished') {
        if (m.status === 'playing') {
          // Compare guarding in place with actively following an exposed line.
          if (seed%2) defend(m);
          advanceRoomTerritory(m,m.time+m.tickMs);
        } else advanceRoomTerritory(m,m.phaseEndsAt);
      }
      assert.equal(m.history.length,3);
      outcomes.add(m.winner);
    }
    assert.deepEqual(outcomes,new Set(['blue','red']),n+' practice opponents');
  }
});

test('one human can reverse a round deficit against an actively intercepting and banking host', () => {
  const m=createTerritoryMatch(makeRoster(1),0), [host,nari,viewer]=m.actors;
  const x=p=>p%m.w, y=p=>Math.floor(p/m.w), tile=(col,row)=>row*m.w+col;
  const distance=(p,q)=>Math.abs(x(p)-x(q))+Math.abs(y(p)-y(q));
  function steer(a,destination) {
    const dx=x(destination)-x(a.pos),dy=y(destination)-y(a.pos);
    press(m,a,dy?(dy>0?'down':'up'):dx?(dx>0?'right':'left'):'stop');
  }
  let frame=0, attempts=0, planRound=0, target, route=[];
  while (m.status!=='finished') {
    if (m.status!=='playing') {advanceRoomTerritory(m,m.phaseEndsAt);continue;}
    // The human defender revises a direction every 340ms from the visible line.
    if (frame++%2===0) {
      const nearest=viewer.trail.reduce((best,p)=>best===null||distance(host.pos,p)<distance(host.pos,best)?p:best,null);
      steer(host,m.defense.carrier?tile(m.defense.bankX,y(host.pos)):nearest??m.goal);
    }
    if (planRound!==m.round || viewer.stunUntil>m.time || !route.length || target?.lit) {
      route=[];planRound=m.round;
      if (viewer.stunUntil<=m.time) {
        const remaining=m.relays.filter(r=>!r.lit);
        target=remaining[(attempts+m.round)%remaining.length];attempts++;
        const flank=attempts%2===0?-1:1, depth=1+Math.floor(attempts/2)%3;
        const enter=y(target.pos)+flank*depth, leave=y(target.pos)-flank, bend=x(target.pos)-1;
        route=[tile(m.w-5,enter),tile(bend,enter),tile(bend,leave),tile(m.w-5,leave)];
      }
    }
    while (route[0]===viewer.pos) route.shift();
    let destination=route[0]??viewer.pos, reach=1;
    // A viewer can interrupt a defender or its carrier before resuming the loop.
    if (viewer.stunUntil<=m.time) for(const defender of [host,nari]) for(const p of defender.trail) {
      if (defender===host && nari.task==='cover' && nari.pos===p) continue;
      if (distance(viewer.pos,p)<=reach) {destination=p;reach=distance(viewer.pos,p);}
    }
    steer(viewer,destination);advanceRoomTerritory(m,m.time+m.tickMs);
  }
  assert(viewer.cuts>0);
  assert.equal(m.history[0].reason,'banked');
  assert.equal(m.winner,'red');
});
