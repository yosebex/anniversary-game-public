const assert = require('node:assert/strict');
const test = require('node:test');
const {EventEmitter} = require('node:events');
const {driveRehearsalPage, finalBoard, nextAction} = require('../scripts/rehearsal-driver.cjs');

const players = [{id:'h', host:true, rehearsalDriver:true}, {id:'p', ready:false}, {id:'v', rehearsalDriver:true}];
const lobby = {localRehearsal:true, phase:'lobby', game:'word', players, hostId:'h', eventOccupants:[{id:'p', inLobby:false}]};
const host = {role:'host', participantId:'p', nextGame:'word'};
const viewer = {role:'viewer'};

test('host starts the selected sport after the human is ready and only drives its own rehearsal seat', () => {
  assert.equal(nextAction(lobby,'h',host),undefined);
  const room = {...lobby, players:players.map(p=>({...p, ready:true}))};
  assert.deepEqual(nextAction(room,'h',host),{click:'#startButton'});
  assert.deepEqual(nextAction(room,'h',{...host,nextGame:'rhythm'}),{path:'game',payload:{game:'rhythm'}});
  assert.equal(nextAction({...room,localRehearsal:false},'h',host),undefined);
  assert.equal(nextAction(room,'p',viewer),undefined);
  assert.equal(nextAction(room,'v',host),undefined);
  assert.equal(nextAction(room,'h',{...host,nextGame:undefined}),undefined);
});

test('readiness includes the opening warmup and waits on a human who has gone to the lobby', () => {
  const match = {...lobby, phase:'playing', matchId:'m', match:{status:'finished', warmup:true}};
  const ready = {round:0, ids:['v'], total:2};
  assert.equal(finalBoard(match),false);
  assert.equal(nextAction({...match, wordReadiness:ready},'h',host),undefined);
  assert.equal(nextAction({...match, wordReadiness:ready},'v',viewer),undefined);
  assert.deepEqual(nextAction({...match, wordReadiness:{...ready, ids:[]}},'v',viewer),
    {path:'round-ready',payload:{matchId:'m', round:0, ready:true}});
  assert.equal(nextAction({...match, roundReadiness:{...ready,total:1},eventOccupants:[{id:'p',inLobby:true}],roundQueue:{ready:0,total:1}},'h',host),undefined);
  assert.deepEqual(nextAction({...match, wordReadiness:{...ready, ids:['v','p']}},'h',host),{path:'round-start',payload:{matchId:'m', round:0}});
});

test('final boards in all five sports remain visible until the human leaves', () => {
  for (const [game, match] of Object.entries({
    word:{roundLimit:7,status:'finished'}, tetris:{blockSeries:{phase:'finished'}},
    fps:{finals:{}}, rhythm:{status:'finished',set:{nextSong:null}}, racing:{status:'finished',set:{nextTrack:null}}
  })) {
    const room = {...lobby, phase:'playing', matchId:'m', game, match};
    assert.equal(finalBoard(room),true,game);
    assert.equal(nextAction(room,'h',host),undefined,game);
    assert.deepEqual(nextAction(room,'v',viewer),{path:'return',payload:{matchId:'m'}},game);
    assert.deepEqual(nextAction({...room,eventOccupants:[{id:'p',inLobby:true}]},'h',host),{path:'end',payload:{matchId:'m'}},game);
  }
  for(const [game,match] of Object.entries({
    fps:{awaitingNextRound:true,status:'finished'},tetris:{status:'finished',blockSeries:{phase:'break'}},
    rhythm:{status:'finished',set:{nextSong:'next'}},racing:{status:'finished',set:{nextTrack:'next'}}
  })) assert.equal(finalBoard({...lobby,phase:'playing',game,match}),false,game);
});

test('the hidden host carries a finished event through its draw and onto the next sport', async t => {
  const page = new EventEmitter(), calls = [];
  page.url = () => 'http://127.0.0.1:4173/lobby.html';
  page.isClosed = () => false;
  page.evaluate = async (fn, args) => {
    if (!args) return {code:'ROOM', playerId:'h'};
    calls.push([args.path,args.payload]);
    return args.payload.action === 'view' ? [{phase:'pending',matchId:'m'}] : null;
  };
  t.mock.timers.enable({apis:['setInterval']});
  const stop = driveRehearsalPage(page,host);
  t.after(stop);
  let revision = 0;
  async function observe(room) {
    page.emit('response', {
      ok:()=>true, url:()=>page.url().replace('lobby.html','api/room/state'),
      json:async()=>({...room,code:'ROOM',revision:++revision})
    });
    await new Promise(setImmediate);
    t.mock.timers.tick(800);
    await new Promise(setImmediate);
  }
  const final = {...lobby,phase:'playing',matchId:'m',match:{roundLimit:7,status:'finished'}};
  await observe(final);
  assert.deepEqual(calls,[['event',{action:'view'}],['event',{action:'startDraw',matchId:'m'}]]);
  await observe({...final,eventOccupants:[{id:'p',inLobby:true}]});
  assert.deepEqual(calls.at(-1),['end',{matchId:'m'}]);
  await observe(lobby);
  assert.deepEqual(calls.at(-1),['game',{game:'fps'}]);
  stop();
  assert.equal(page.listenerCount('response'),0);
});
