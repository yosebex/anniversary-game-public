const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');

function setup(viewers,seed){
 let now=10_000;
 const crypto=seed===undefined?globalThis.crypto:{getRandomValues:values=>values.fill(seed)};
 const context=vm.createContext({crypto,Math,Date:{now:()=>now}});
 context.window=context;
 for(const file of ['tetris-core.js','tetris-commentary.js','tetris-scoring.js','multiplayer-games.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'),context);
 }
 const roster=[
  {id:'host',team:'blue',seat:'blue-0',host:true},
  {id:'nari',team:'blue',seat:'blue-1',kind:'boss',bot:true},
  ...Array.from({length:viewers},(_,i)=>({id:'viewer'+i,team:'red',seat:'red-'+i}))
 ];
 const Match=context.MultiplayerGames.BlockMatch, match=new Match(roster,'host','alliance');
 const step=(at,engine=match)=>{now=at;engine.advanceSeries(now);};
 const tick=(at,engine=match)=>{now=at;engine.tick();};
 return {match,step,tick,roster,Match,arena:context.BlockArena};
}
const json=value=>JSON.parse(JSON.stringify(value));
test('late inputs cannot place a new I piece after garbage arrives or a host resumes',()=>{
 const {match,roster,Match}=setup(1,42),viewer=match.players[2],board=viewer.board;
 board.spawn('O');board.current.y=board.ghostY();board.grounded=849;
 board.queue.unshift('I');
 viewer.pending.push({lines:4,hole:1});
 const before=match.snapshot().players[2].pieceSerial;
 match.settle(viewer,board.step(1));
 assert.equal(board.stats.received,4);
 assert.equal(board.stats.pieces,1);
 assert.equal(board.current.kind,'I');
 const snapshot=json(match.snapshot()),checkpoint=json(match.checkpoint());
 const resumed=Match.restore(roster,'host',snapshot,checkpoint);
 const fresh=resumed.players[2].board;
 assert.equal(fresh.pieceSerial,board.pieceSerial);
 assert.notEqual(fresh.pieceSerial,before);
 for(const action of ['cw','right','right','right','right','drop']){
  assert.equal(resumed.act(viewer.id,action,1,before),false);
 }
 assert.deepEqual(json(resumed.snapshot().players[2].grid),snapshot.players[2].grid);
 assert.equal(fresh.stats.pieces,1);
 assert.equal(resumed.act(viewer.id,'drop',1,fresh.pieceSerial),true);
 assert.equal(fresh.stats.pieces,2);

 delete snapshot.tetrisInputVersion;
 for(const p of snapshot.players)delete p.pieceSerial;
 const legacy=Match.restore(roster,'host',snapshot,checkpoint);
 assert.equal(legacy.snapshot().tetrisInputVersion,undefined);
 assert.equal(legacy.snapshot().players[2].pieceSerial,undefined);
 assert.equal(legacy.act(viewer.id,'drop',1),true);
});
test('credit rules follow the room through host recovery and are pinned in round records',async()=>{
 const {roster,Match}=setup(1,42);
 const {TETRIS_CREDIT_VERSION,tetrisRating,tetrisRoundCredit}=await import('../dist/tetris-credit.mjs');
 assert.equal(TETRIS_CREDIT_VERSION,2);
 assert.equal(tetrisRating(0,0,2),0);
 assert.equal(tetrisRating(200,20,2),100);
 assert.equal(tetrisRating(300,200,2),100);
 assert.equal(tetrisRating(undefined,5,2),null);
 for(const [version,expected] of [[1,[100,100]],[2,[80,99]]]){
  const initial={game:'tetris',...(version===2?{tetrisCreditVersion:2}:{})};
  const match=Match.restore(roster,'host',initial,null,'alliance');
  assert.equal(match.blockSeries.creditVersion,version);
  const saved=json(match.snapshot());
  if(version===1)delete saved.blockSeries.creditVersion;
  const resumed=Match.restore(roster,'host',saved,match.checkpoint(),'alliance');
  Object.assign(resumed.players[0].personal,{lines:68,attack:20});
  Object.assign(resumed.players[1].personal,{lines:150,attack:42});
  resumed.players[2].board.dead=true;
  resumed.advanceSeries(resumed.started+1234);
  const board=resumed.snapshot();
  assert.deepEqual(json(board.blockSeries.history[0].records.slice(0,2).map(row=>row.rating)),expected);
  const credit=tetrisRoundCredit(board,{practice:true});
  assert.equal(credit.entries.host,expected[0]/5);
  assert.equal(credit.totals.nari,expected[1]/5);
  resumed.startNextRound(resumed.started+2234,roster);
  assert.equal(resumed.snapshot().blockSeries.creditVersion,version);
 }
});
test('practice fillers use seat performance and official viewers keep their posted rating',async()=>{
 const {tetrisRoundCredit}=await import('../dist/tetris-credit.mjs');
 const bot='audience-bot-1',history=[1,2].map(round=>({round,records:[
  {id:bot,lines:68,attack:20,rating:0},{id:'viewer',lines:200,attack:20,rating:11}
 ]}));
 const match={players:[{id:bot,kind:'audience-bot'},{id:'viewer',team:'red'}],blockSeries:{round:2,phase:'break',history,creditVersion:2}};
 const options={viewerIds:['viewer'],creditedRounds:{1:{viewer:13},2:{viewer:7}}};
 const official=tetrisRoundCredit(match,options);
 assert.deepEqual(official.entries,{viewer:1.4});
 assert.deepEqual(official.totals,{viewer:4});
 const practice=tetrisRoundCredit(match,{...options,practice:true});
 assert.equal(practice.entries[bot],16);assert.equal(practice.totals[bot],32);
 delete match.blockSeries.creditVersion;
 const legacy=tetrisRoundCredit(match,{...options,practice:true});
 assert.equal(legacy.entries[bot],20);assert.equal(legacy.totals[bot],40);
 assert.equal(legacy.totals.viewer,4);
});
test('with everyone alive the board falls at 700, 500, 350 and 220 ms per cell on the round clock',()=>{
 const {match,step,tick}=setup(2,42),start=match.started,board=match.players[0].board;
 const pace=()=>match.snapshot().blockSeries.pace;
 for(const [elapsed,level,interval] of [[0,0,700],[120000,1,500],[150000,2,350],[180000,3,220],[240000,3,220]]){
  if(elapsed===120000){
   step(start+115000);assert.equal(pace().startsInMs,5000);
  }
  if(elapsed>0&&elapsed<=180000){
   step(start+elapsed-1);assert.equal(pace().level,level-1);
  }
  const at=start+elapsed;
  tick(at);
  assert.equal(pace().level,level);
  assert.equal(pace().gravityMs,interval);
  board.spawn('O');
  for(let dt=100;dt<interval;dt+=100)tick(at+dt);
  tick(at+interval-1);assert.equal(board.current.y,0);
  tick(at+interval);assert.equal(board.current.y,1);
 }
});

test('the boss, filler and an absent player do not bring forward acceleration; an enrolled rehearsal player does',()=>{
 const {roster,Match,step}=setup(4,42);
 roster[2].rehearsalBot=true;
 Object.assign(roster[3],{bot:true,kind:'audience-bot'});
 const game=new Match(roster,'host','alliance');
 game.syncRoster(roster.filter(p=>p.id!==roster[4].id));
 const advance=ms=>step(game.started+ms,game);
 const eliminateAt=(ms,index)=>{
  advance(ms);
  const player=game.players[index];
  player.board.grid[0][0]=1;
  game.settle(player,player.board.hardDrop());
  advance(ms);
  assert.equal(player.board.dead,true);
 };
 eliminateAt(10000,1);eliminateAt(20000,3);eliminateAt(30000,4);
 game.syncRoster(roster);
 advance(40000);
 assert.equal(game.snapshot().blockSeries.pace.startsInMs,80000);
 eliminateAt(50000,2);
 advance(75000);
 const warning=game.snapshot().blockSeries;
 assert.equal(warning.firstEliminationMs,50000);
 assert.equal(warning.pace.startsInMs,5000);assert.equal(warning.pace.level,0);
 advance(80000);
 assert.equal(game.snapshot().blockSeries.pace.level,1);
});

test('an early host elimination waits for one minute, survives restore, and starts a fresh clock next round',()=>{
 const {match,roster,Match,step}=setup(2,42),start=match.started;
 step(start+5000);
 const host=match.players[0];
 host.board.grid[0][0]=1;
 assert.equal(match.act(host.id,'drop',1),true);
 step(start+5000);step(start+40000);
 const snapshot=json(match.snapshot()),checkpoint=json(match.checkpoint());
 assert.equal(snapshot.blockSeries.pace.startsInMs,20000);
 const rejoined=start+600000;
 step(rejoined);
 const resumed=Match.restore(roster,'host',snapshot,checkpoint);
 step(rejoined+19999,resumed);assert.equal(resumed.snapshot().blockSeries.pace.level,0);
 step(rejoined+20000,resumed);assert.equal(resumed.snapshot().blockSeries.pace.level,1);
 resumed.players[1].board.dead=true;
 step(rejoined+30000,resumed);
 const ended=resumed.snapshot().blockSeries;
 assert.equal(ended.phase,'break');
 assert.equal(ended.pace,undefined);
 assert.equal(ended.history[0].durationMs,70000);
 assert.equal(ended.history[0].firstEliminationMs,5000);
 step(rejoined+90000,resumed);
 resumed.startNextRound();
 const next=resumed.snapshot().blockSeries;
 assert.equal(next.firstEliminationMs,null);
 assert.equal(next.roundElapsedMs,0);
 assert.equal(next.pace.startsInMs,120000);
 resumed.players.filter(p=>p.team==='red').forEach(p=>p.board.dead=true);
 step(rejoined+90500,resumed);
 const instantFinish=resumed.snapshot().blockSeries.history[1];
 assert.equal(instantFinish.firstEliminationMs,500);
 assert.equal(instantFinish.durationMs,500);
});

test('the simulated host and an enrolled viewer play automatically after a host checkpoint restore',()=>{
 const {Match,roster,step}=setup(2,42);
 roster[0].rehearsalDriver=true;roster[2].rehearsalBot=true;
 const first=new Match(roster,roster[0].id,'alliance');
 const match=Match.restore(roster,roster[0].id,first.snapshot(),first.checkpoint(),'alliance');
 for(let at=10000;at<12200;at+=100){step(at,match);match.tick();}
 for(const index of [0,2])assert.ok(match.players[index].board.stats.pieces>0);
 assert.equal(match.players[3].board.stats.pieces,0);
 assert.equal(match.players[2].id,roster[2].id);assert.ok(!match.players[2].bot);
});
test('alliance Nari takes longer to place a piece under pressure while audience bots keep their own pace',()=>{
 function firstLocks(prepare,elapsedBefore=0){
  const {match,step,Match,roster}=setup(1,42);
  const start=match.started+elapsedBefore;
  step(start);
  const engine=Match.restore(roster,'host',json(match.snapshot()),json(match.checkpoint()));
  const [,nari,viewer]=engine.players;
  viewer.bot=true;
  prepare(nari);
  const first={};
  for(let elapsed=25;elapsed<=2500;elapsed+=25){
   step(start+elapsed,engine);
   engine.tick();
   for(const player of [nari,viewer]){
    if(player.board.stats.pieces&&!first[player.id])first[player.id]=elapsed;
   }
   if(first.nari&&first.viewer0)break;
  }
  return first;
 }
 const calm=firstLocks(()=>{});
 assert.deepEqual(firstLocks(()=>{},180000),calm,'maximum gravity preserves both automatic placement rates');
 const incoming=firstLocks(nari=>nari.pending.push({lines:2,hole:4}));
 const high=firstLocks(nari=>{for(const row of nari.board.grid.slice(-12))row[0]=1;});
 assert.ok(calm.nari>=1100&&calm.nari<=1350,'ordinary placement must allow about a second to react');
 for(const result of [incoming,high]){
  assert.ok(result.nari>=calm.nari+200&&result.nari<=2000,'a threatened board needs extra decision time');
 }
 assert.deepEqual([calm.viewer0,incoming.viewer0,high.viewer0],[1400,1400,1400]);
});

test('event Nari can choose three different safe O placements without drawing from the piece bag',()=>{
 const {arena}=setup(1,1);
 // On the same empty board these seeds exercise the preferred, second and third placements.
 const positions=[1,24,10].map(seed=>{
  const board=new arena.Board(seed);
  board.spawn('O');
  const randomState=board.random.state(),queue=Array.from(board.queue);
  arena.allianceBossDrop(board,false);
  assert.equal(board.dead,false);
  assert.equal(board.stats.pieces,1);
  assert.equal(board.random.state(),randomState);
  assert.deepEqual(Array.from(board.queue),queue);
  return board.grid.at(-1).findIndex(Boolean);
 });
 assert.equal(new Set(positions).size,3);
});

test('a mid-turn host reload preserves Nari placements under pressure and the shared piece stream',()=>{
 const seed=10,{match,roster,Match,arena,step}=setup(1,seed);
 const pieceStream=new arena.Board(seed);
 const nari=match.players[1];
 for(let elapsed=200;elapsed<=600;elapsed+=200){
  step(match.started+elapsed);
  match.tick();
 }
 const resumed=Match.restore(roster,'host',json(match.snapshot()),json(match.checkpoint()));
 for(let elapsed=650;elapsed<=18000&&nari.board.stats.pieces<10;elapsed+=50){
  const before=nari.board.stats.pieces,previousHold=nari.board.hold;
  step(match.started+elapsed);
  match.tick();
  resumed.tick();
  assert.equal(resumed.players[1].board.stats.pieces,nari.board.stats.pieces);
  if(nari.board.stats.pieces===before)continue;
  assert.deepEqual(json(resumed.snapshot()),json(match.snapshot()));
  // Filling an empty hold takes one extra piece from the shared sequence.
  if(!previousHold&&nari.board.hold)pieceStream.spawn();
  pieceStream.spawn();
  assert.equal(nari.board.current.kind,pieceStream.current.kind);
  assert.deepEqual(Array.from(nari.board.queue),Array.from(pieceStream.queue));
  assert.equal(nari.board.random.state(),pieceStream.random.state());
  if(nari.board.stats.pieces===2){
   for(const game of [match,resumed])game.players[1].pending.push({lines:3,hole:4});
  }
 }
 assert.equal(nari.board.stats.pieces,10);
 assert.deepEqual(json(resumed.checkpoint()),json(match.checkpoint()));
});

test('the next Tetris round starts a new seat with a clean board and updates the attack ratio',()=>{
 const {match,roster}=setup(1,1);
 const previous=match.players.at(-1);previous.board.dead=true;
 match.advanceSeries(10000);
 assert.equal(match.blockSeries.phase,'break');
 const late={id:'late',team:'red',seat:'red-1'};
 match.startNextRound(10001,[...roster,late]);
 assert.equal(match.blockSeries.round,2);
 assert.deepEqual(json(match.blockSeries.seats),{blue:2,red:2});
 assert.equal(match.blockSeries.score.blue,1);
 const board=match.players.find(p=>p.id===late.id);
 assert.equal(board.board.dead,false);assert.equal(board.score,0);
 assert.deepEqual(json(board.personal),{lines:0,attack:0});
 assert.equal(match.act(late.id,'left',2),true);
});
test('an absent human retains only their own lines and attacks through reload and reconnect',()=>{
 const {match,roster,Match}=setup(1,1),viewer=match.players.find(p=>p.id==='viewer0'),absent=roster.filter(p=>p.id!==viewer.id);
 match.settle(viewer,{lines:2,attack:1});match.syncRoster(absent);
 match.settle(viewer,{lines:4,attack:8});
 const restored=Match.restore(absent,'host',json(match.snapshot()),json(match.checkpoint()));
 const seat=restored.players.find(p=>p.id===viewer.id);
 restored.settle(seat,{lines:4,attack:8});
 assert.deepEqual(json(seat.personal),{lines:2,attack:1});
 assert.ok(seat.board.stats.sent>1);
 restored.syncRoster(roster);restored.settle(seat,{lines:1,attack:2});
 assert.deepEqual(json(seat.personal),{lines:3,attack:3});
});

test('the same viewer replay earns the same credit and receives the same garbage with one to ten viewers',()=>{
 function replay(viewers){
  const {match,step,arena}=setup(viewers,42),series=match.blockSeries;
  // Copy the first viewer's inputs to each added teammate. Both opponents
  // play the same placements across trials, with their own random streams.
  const choices=match.players.map((p,i)=>arena.rng(p.team==='red'?3:i+1));
  for(const player of match.players){
   const board=player.board;
   board.spawn('I');board.turn();
   const well=board.current.x+board.current.m[0].findIndex(Boolean);
   for(const row of board.grid.slice(-4)){row.fill(1);row[well]=0;}
   match.settle(player,board.hardDrop());
  }
  step(series.volleyAt);
  for(let drop=1;drop<=28;drop++){
   for(const [i,player] of match.players.entries()){
    match.settle(player,arena.autoDrop(player.board,true,choices[i]));
   }
   if(drop%4===0)step(series.volleyAt);
  }
  const viewer=match.players[2];
  match.players.slice(0,2).forEach(player=>player.board.dead=true);
  step(series.volleyAt);
  const record=series.history[0].records.find(row=>row.id===viewer.id);
  return {rating:record.rating,personal:json(viewer.personal),stats:json(viewer.board.stats)};
 }
 const solo=replay(1);
 assert.ok(solo.rating>0&&solo.rating<100);
 assert.ok(solo.stats.received>0);
 for(let count=2;count<=10;count++)assert.deepEqual(replay(count),solo,'viewers: '+count);
});

for(const viewers of [1,10])test('equal per-player attack sends both sides half with '+viewers+' audience boards',()=>{
 const {match,step}=setup(viewers);
 const series=match.blockSeries,[host,nari,viewer]=match.players;
 assert.equal(series.phase,'playing');
 assert.equal(series.phaseEndsAt,null);
 assert.equal(match.act(host.id,'left',1),true);
 for(const player of match.players){
  for(const attack of [2,4,4])match.settle(player,{attack});
 }
 assert.deepEqual(json(match.snapshot().blockSeries.queued),{blue:6,red:6},'each board contributes its strongest attack plus up to two more lines');
 assert.ok(match.players.every(p=>p.pending.length===0));
 step(series.volleyAt);
 assert.ok(match.players.every(p=>p.pending[0].lines===3));
 assert.equal(series.lastVolley.cancelled,3);
 for(const player of match.players)player.pending=[];
 match.settle(host,{attack:4});
 match.settle(nari,{attack:4});
 for(const player of match.players.slice(2))match.settle(player,{attack:2});
 step(series.volleyAt);
 assert.deepEqual(json(series.lastVolley.lines),{blue:3,red:1});
 assert.ok(match.players.slice(2).every(p=>p.pending[0].lines===3));
 assert.ok(match.players.slice(0,2).every(p=>p.pending[0].lines===1));
 match.settle(viewer,{attack:1});
 assert.equal(viewer.board.stats.defended,1);
 assert.deepEqual(json(match.snapshot().blockSeries.queued),{blue:0,red:0});
 assert.equal(viewer.board.stats.received,2);
});

test('fractional launches accumulate using the starting roster, even after a teammate tops out',()=>{
 const {match,step}=setup(10);
 const s=match.blockSeries,[host,,viewer,eliminated]=match.players;
 eliminated.board.dead=true;
 for(let i=1;i<=4;i++){
  match.settle(host,{attack:1});match.settle(viewer,{attack:5});
  step(s.volleyAt);
  assert.equal(host.pending.length,i<4?0:1);
  // The two sides accumulate 0.25 lines per volley without cancelling the
  // fractions against each other. Red's denominator stays at ten.
  assert.deepEqual(json(s.lastVolley.lines),i<4?{blue:0,red:0}:{blue:1,red:1});
 }
 assert.equal(host.pending[0].lines,1);
});

test('the warmup resumes as a single board and starts the scored set with fresh boards and totals',async()=>{
 const {step,roster,Match}=setup(2,10);
 const {tetrisRoundCredit}=await import('../dist/tetris-credit.mjs');
 for(const format of ['alliance','teams','duel']){
  const practice=Match.restore(roster,'host',{game:'tetris',warmup:true},null,format);
  assert.equal(practice.blockSeries.roundLimit,1);
  step(practice.started+200000,practice);
  assert.equal(practice.snapshot().blockSeries.pace,undefined);
  practice.settle(practice.players[0],{lines:4,attack:2});
  const resumed=Match.restore(roster,'host',json(practice.snapshot()),json(practice.checkpoint()),format);
  assert.equal(resumed.snapshot().warmup,true);
  resumed.players.filter(p=>p.team==='red').forEach(p=>p.board.dead=true);
  step(resumed.started+200100,resumed);
  resumed.startNextRound();step(resumed.started+260000,resumed);
  const result=resumed.snapshot();
  assert.equal(result.status,'finished');
  assert.equal(result.resultLine,'');
  assert.equal(result.blockSeries.phase,'finished');
  assert.equal(result.blockSeries.history.length,1);
  assert.equal(result.blockSeries.score.blue,1);
  assert.equal(tetrisRoundCredit(result,{practice:true}),null);
  const restored=Match.restore(roster,'host',json(result),json(resumed.checkpoint()),format);
  assert.equal(restored.status,'finished');assert.equal(restored.snapshot().warmup,true);
  const main=Match.restore(roster,'host',{game:'tetris'},null,format);
  assert.equal(main.blockSeries.roundLimit,5);
  assert.equal(main.blockSeries.round,1);
  assert.equal(main.blockSeries.phase,'playing');
  assert.equal(main.blockSeries.history.length,0);
  assert.deepEqual(json(main.blockSeries.score),{blue:0,red:0});
  assert.ok(main.players.every(p=>!p.board.dead&&!p.board.stats.lines&&!p.personal.attack));
 }
});

test('all five rounds count, with no deadline during play or breaks',()=>{
 const {match,step}=setup(10);
 const s=match.blockSeries;
 match.players[0].board.dead=true;
 match.players.slice(2,6).forEach(p=>p.board.dead=true);
 step(s.volleyAt+180000);
 assert.equal(s.phase,'playing');
 assert.equal(s.phaseEndsAt,null);
 assert.equal(s.history.length,0);
 for(const player of match.players)player.board.dead=true;
 step(s.volleyAt);
 assert.equal(s.history[0].winner,'draw');
 assert.deepEqual(json(s.score),{blue:0,red:0});
 step(s.volleyAt+200000);assert.equal(s.round,1);assert.equal(s.phaseEndsAt,null);
 match.startNextRound();assert.equal(s.round,2);
 assert.ok(match.players.every(p=>!p.board.dead&&p.pending.length===0));
 assert.equal(s.phase,'playing');
 assert.equal(match.act('host','drop',1),false);
 assert.equal(match.act('host','left',2),true);
 match.players[0].board.dead=true;
 match.players.slice(2,6).forEach(p=>p.board.dead=true);
 step(s.volleyAt);
 assert.equal(s.phase,'playing');
 match.players[1].board.dead=true;
 step(s.volleyAt);
 assert.equal(s.history[1].winner,'red');
 assert.deepEqual(json(s.history[1].alive),{blue:0,red:6});
 assert.equal(s.history[1].records.length,12);
 match.startNextRound();
 match.players.slice(0,2).forEach(p=>p.board.dead=true);
 step(s.volleyAt-1500);
 assert.equal(s.phase,'break');assert.equal(s.score.red,2);
 for(const round of [4,5]){
  match.startNextRound();assert.equal(s.round,round);assert.equal(s.phase,'playing');
  match.players.slice(2).forEach(p=>p.board.dead=true);
  step(s.volleyAt);
 }
 assert.equal(match.winner,'draw');assert.equal(s.phase,'finished');
 assert.deepEqual(json(s.score),{blue:2,red:2});
 assert.deepEqual(json(s.history.map(r=>r.winner)),['draw','red','red','blue','blue']);
 match.startNextRound();
 assert.equal(s.round,5);
});

test('other five-round formats retain immediate routing of attacks',()=>{
 const {roster,Match,step}=setup(2);
 for(const format of ['teams','duel']){
  const match=new Match(roster,'host',format),s=match.blockSeries;
  match.settle(match.players[0],{attack:4});
  assert.equal(match.players[2].pending[0].lines,4);
  assert.equal(match.players[3].pending.length,0);
  for(let round=1;round<=5;round++){
   if(round>1)match.startNextRound();
   for(const player of match.players.slice(2))player.board.dead=true;
   step(s.volleyAt,match);
  }
  assert.equal(s.score.blue,5);
  assert.equal(match.winner,'blue');
 }
});

test('a previous host checkpoint resumes without its former time limit',()=>{
 const {match,step,roster,Match}=setup(1),s=match.blockSeries;
 const snap=json(match.snapshot()),saved=json(match.checkpoint());
 snap.blockSeries.phaseEndsAt=18000;
 delete snap.blockSeries.roundElapsedMs;delete snap.blockSeries.firstEliminationMs;delete snap.blockSeries.pace;
 delete saved.remainder;
 saved.packets={blue:[4,2],red:[1,0]};
 const resume=Match.restore(roster,'host',snap,saved);
 assert.equal(resume.blockSeries.phaseEndsAt,null);
 assert.equal(resume.snapshot().blockSeries.pace.startsInMs,120000);
 step(18001,resume);
 assert.equal(resume.blockSeries.phase,'playing');
 assert.deepEqual(json(resume.blockSeries.lastVolley.lines),{blue:2,red:0});
 resume.players.at(-1).board.dead=true;step(18002,resume);
 assert.equal(resume.blockSeries.history[0].durationMs,null);
 assert.equal(resume.blockSeries.history[0].firstEliminationMs,null);
});

test('a full-cancellation checkpoint converts signed fractions without losing their amount',()=>{
 const {match,step,roster,Match}=setup(1),s=match.blockSeries;
 const snap=json(match.snapshot()),saved=json(match.checkpoint());
 saved.remainder=-1;
 const resume=Match.restore(roster,'host',snap,saved);
 assert.deepEqual(json(resume.checkpoint().remainder),{blue:0,red:2});
 resume.settle(resume.players[2],{attack:1});
 step(s.volleyAt,resume);
 assert.deepEqual(json(resume.blockSeries.lastVolley.lines),{blue:0,red:1});
 assert.deepEqual(json(resume.checkpoint().remainder),{blue:0,red:2});
});

test('restoring the host resumes the same boards, volley and piece and garbage generators',()=>{
 const {match,step,roster,Match}=setup(1),s=match.blockSeries;
 match.act('host','left',1);match.act('host','drop',1);
 match.settle(match.players[1],{attack:4});
 const resume=Match.restore(roster,'host',json(match.snapshot()),json(match.checkpoint()));
 assert.deepEqual(json(resume.snapshot()),json(match.snapshot()));
 const fireAt=s.volleyAt;
 step(fireAt,match);step(fireAt,resume);
 for(const game of [match,resume]){
  game.act('viewer0','hold',1);game.act('viewer0','drop',1);
 }
 assert.deepEqual(json(resume.snapshot()),json(match.snapshot()));
 assert.deepEqual(json(resume.checkpoint()),json(match.checkpoint()));
});

test('the personal round record excludes automatic blocks and survives a host reload',()=>{
 const {match,step,roster,Match}=setup(1);
 const audience=roster[2],viewer=match.players[2];
 match.settle(viewer,{lines:4,attack:4});
 match.syncRoster(roster.slice(0,2));
 match.settle(viewer,{lines:2,attack:1});
 const snapshot=json(match.snapshot());
 assert.deepEqual(snapshot.players[2].personal,{lines:4,attack:4});
 const restored=Match.restore(roster,'host',snapshot,json(match.checkpoint()),'alliance');
 restored.settle(restored.players[2],{lines:2,attack:1});
 assert.deepEqual(json(restored.snapshot().players[2].personal),{lines:6,attack:5});
 restored.players.slice(0,2).forEach(p=>p.board.dead=true);
 step(restored.blockSeries.volleyAt,restored);
 restored.startNextRound();
 assert.deepEqual(json(restored.snapshot().players[2].personal),{lines:0,attack:0});
});
