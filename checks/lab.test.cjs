const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const sandbox={};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist/lab-core.js'),'utf8'),sandbox);const L=sandbox.ArenaLab;
const plain=x=>JSON.parse(JSON.stringify(x));
// A shot steals exactly one target; the AI loses its announced attempt.
const aim=new L.Aim({count:1,seed:7});aim.advanceTo(320);const target=aim.targets.find(t=>t.id===aim.aiAim.id);assert.ok(target);assert.ok(aim.shoot(target.x,target.y));assert.equal(aim.players[0].contribution,15);assert.equal(aim.shoot(target.x,target.y),false);aim.advanceTo(1140);assert.equal(aim.ai.disrupted,1);assert.equal(aim.ai.score,0);assert.equal(aim.players[0].stats.misses,1);
const normal=new L.Aim({count:1}),crowded=new L.Aim({count:10});assert.ok(crowded.windup<normal.windup);assert.ok(crowded.spawnEvery<normal.spawnEvery);
// Real sub-millisecond boundaries cannot corrupt a judgement or award NaN.
for(const [delta,result,score] of [[-200,'miss',0],[200,'miss',0],[150,'ok',25],[138,'ok',25],[125,'ok',38],[113,'ok',38],[112,'ok',45],[101,'ok',45],[100,'good',55],[88,'good',55],[87,'good',65],[75,'good',75],[62,'good',85],[51,'good',85],[50,'perfect',100],[-50,'perfect',100],[0,'perfect',100],[200.01,null,0],[-200.01,null,0]]){
 const r=new L.Rhythm({count:1,seed:3}),note=r.notes[0],at=note.at+delta;
 r.advanceTo(at);
 assert.equal(r.hit(note.lane,at),!!result);
 assert.equal(r.judged[0][0],delta>200?'miss':result);
 assert.equal(r.players[0].contribution,score);
}
for(const offsetMs of [-500,500]){
 const r=new L.Rhythm({count:4,offsetMs}),note=r.notes[0],at=note.at+offsetMs;
 assert.equal(r.noteTime(note),at);
 assert.equal(r.noteTime(note,r.players[1]),note.at);
 r.advanceTo(at);
 assert.equal(r.hit(note.lane),true);
 assert.equal(r.hit(note.lane),false);
 assert.equal(r.players[0].stats.combo,1);
 r.advanceTo(r.duration);
 assert.equal(r.players[0].stats.perfect+r.players[0].stats.miss,r.notes.length);
 assert.equal(r.players[0].contribution,100);
 const late=new L.Rhythm({count:1,offsetMs});
 late.advanceTo(at+200);
 assert.equal(late.judged[0][0],null);
 late.advanceTo(at+200.01);
 assert.equal(late.judged[0][0],'miss');
}
const mash=new L.Rhythm({count:1});for(let i=0;i<10;i++)mash.hit(0,0);assert.equal(mash.players[0].contribution,0);assert.equal(mash.players[0].stats.empty,0);assert.ok(mash.events.every(e=>e.penalty===0));
// Hold heads survive the tap window. Releasing one lane must not release another.
const fixture={id:'hold-test',durationMs:3400,charts:{normal:[[1000,0,2000],[1000,2,2000],[1530,1],[2400,0,2800]]}};
// Each activation requires 20 actual successes outside fever, irrespective
// of weighted combo, and a new song's clock starts from the carried balance.
const pulseSong={durationMs:30200,charts:{normal:Array.from({length:300},(_,i)=>[(i+1)*100,i%4])}};
const feverRun=new L.Rhythm({count:1,song:pulseSong});
for(const [i,[at,lane]] of pulseSong.charts.normal.entries()){
 feverRun.advanceTo(at);
 const prior=feverRun.players[0].stats.combo;
 assert.ok(feverRun.hit(lane));
 let expected=1;
 if(at>=2000&&at<10000)expected=3;
 if((at>=11900&&at<19900)||(at>=21800&&at<29800))expected=5;
 assert.equal(feverRun.feverMultiplier(),expected);
 assert.equal(feverRun.players[0].stats.combo-prior,expected);
 assert.equal(feverRun.players[0].contribution,(i+1)*100);
}
const encoreChain=L.nextSongChain(feverRun.players[0].stats,pulseSong.durationMs);
const encore=new L.Rhythm({count:1,song:pulseSong,chain:encoreChain});
assert.equal(encore.players[0].stats.combo,feverRun.players[0].stats.combo);
encore.advanceTo(351);
assert.equal(encore.players[0].stats.combo,0);
assert.equal(encore.players[0].stats.tier,1);
const carriedFever=L.nextSongChain({combo:25,charge:0,tier:3,until:9500},2000);
assert.equal(carriedFever.until,7500);
const holds=new L.Rhythm({count:1,offsetMs:125,song:fixture});
holds.advanceTo(1125);
assert.ok(holds.hit(0)&&holds.hit(2));
assert.equal(holds.hit(0),false);
assert.equal(holds.players[0].contribution,0);
assert.equal(holds.players[0].stats.combo,2);
holds.advanceTo(1274);
assert.equal(holds.players[0].stats.combo,2);
holds.advanceTo(1275);
assert.equal(holds.players[0].stats.combo,4);
holds.advanceTo(1655);
assert.ok(holds.hit(1));
assert.equal(holds.players[0].stats.combo,9);
assert.equal(holds.judged[0][0],null);
assert.equal(holds.judged[0][1],null);
holds.advanceTo(1974);
assert.ok(holds.releaseHold(0));
assert.equal(holds.judged[0][0],'miss');
assert.equal(holds.players[0].stats.combo,0);
assert.equal(holds.judged[0][1],null);
holds.advanceTo(1975);
assert.ok(holds.releaseHold(2));
assert.equal(holds.judged[0][1],'perfect');
assert.equal(holds.players[0].stats.combo,0);
holds.advanceTo(2525);
assert.ok(holds.hit(0));
holds.advanceTo(2925);
assert.equal(holds.judged[0][3],'perfect');
assert.equal(holds.releaseHold(0),false);
assert.equal(holds.players[0].contribution,300);
assert.equal(holds.players[0].stats.holdsComplete,2);
assert.equal(holds.players[0].stats.holdsMissed,1);
const feverHold=new L.Rhythm({count:1,song:fixture,chain:{combo:19,charge:19}});
feverHold.advanceTo(1000);
assert.ok(feverHold.hit(0));
assert.equal(feverHold.feverMultiplier(),3);
assert.equal(feverHold.players[0].stats.combo,22);
feverHold.advanceTo(1150);
assert.equal(feverHold.players[0].stats.combo,25);
const tappedHold=new L.Rhythm({count:1,song:fixture});
tappedHold.advanceTo(2520);
assert.ok(tappedHold.hit(0));
assert.ok(tappedHold.releaseHold(0));
assert.equal(tappedHold.judged[0][3],'miss');
const abortHold=new L.Rhythm({count:1,song:fixture});
abortHold.advanceTo(1000);
assert.ok(abortHold.hit(0));
abortHold.abort();
assert.equal(abortHold.holds[0][0],null);
assert.equal(abortHold.players[0].stats.holdsMissed,0);
// Load the charts through the same scripts the browser uses.
const browserSongs={};
browserSongs.window=browserSongs;
const labHtml=fs.readFileSync(path.join(__dirname,'../dist/lab.html'),'utf8');
for(const [,file] of labHtml.matchAll(/<script\s+src="((?:lab-core|demo-rhythm)\.js)(?:\?[^"]*)?"/g)){
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'),browserSongs);
}
const songs=browserSongs.ArenaRhythmRechartsV8;
assert.equal(songs.length,6);
assert.equal(songs.filter(song=>song.practice).length,1);
for(const song of songs){
 const audio=fs.readFileSync(path.join(__dirname,'../dist',song.audio));
 assert.equal(audio.toString('ascii',0,4),'RIFF');
 assert.equal(audio.readUInt32LE(40)/audio.readUInt32LE(28)*1000,song.durationMs);
 let previousCount=0;
 for(const difficulty of ['easy','normal','hard','ex']){
  const game=new L.Rhythm({count:10,song,difficulty});
  const ends=[0,0,0,0];
  assert.ok(game.notes.length>previousCount);
  previousCount=game.notes.length;
  for(const {at,lane,endAt} of game.notes){
   assert.ok(at>ends[lane]&&(endAt??at)<song.durationMs);
   ends[lane]=endAt??at;
   game.advanceTo(at);
   assert.ok(game.hit(lane),song.id+' '+difficulty+' '+at);
  }
  game.advanceTo(game.duration);
  assert.equal(game.status,'finished');
  assert.equal(game.players[0].stats.perfect,game.notes.length);
 }
}
// Cipher candidates follow public S/B feedback; guesses never use repeats.
assert.equal(L.codes().length,5040);assert.deepEqual(plain(L.compareCode('0123','0314')),{strike:1,ball:2});const code=new L.Code({count:4,seed:2});assert.equal('secretTeam' in code.export().state,false);assert.equal(code.guess('0012').ok,false);const guess=code.secretTeam==='0123'?'4567':'0123';assert.equal(code.guess(guess).ok,true);assert.equal(code.turn,1);assert.equal(code.guess('9876').ok,false);assert.ok(code.teamCandidates.includes(code.secretTeam));assert.ok(code.players[0].contribution>0);code.advanceTo(3500);assert.equal(code.teamHistory.length,2);assert.equal(code.teamHistory[1].actor,1);for(const item of code.teamHistory)assert.equal(new Set(item.guess).size,4);
const solve=new L.Code({count:1});assert.equal(solve.guess(solve.secretTeam).ok,true);assert.equal(solve.winner,'humans');assert.equal(solve.players[0].stats.solved,true);assert.equal(solve.export().state.secretTeam,solve.secretTeam);
// Closing a rectangle claims the small side, keeps the boss outside, and credits only new cells.
const area=new L.Territory({count:1,seed:9}),p=area.players[0],initial=area.grid.filter(Boolean).length;
for(let i=0;i<5;i++)area.move(p,1,0);for(let i=0;i<4;i++)area.move(p,0,1);for(let i=0;i<5;i++)area.move(p,-1,0);
assert.equal(p.trail.size,0);assert.equal(p.stats.closures,1);assert.equal(p.contribution,25);assert.equal(area.grid.filter(Boolean).length-initial,25);assert.equal(area.grid[area.index(area.boss.x,area.boss.y)],0);
for(let i=0;i<3;i++)area.move(p,0,-1);for(let i=0;i<8;i++)area.move(p,1,0);assert.ok(p.trail.size>0);area.cut(p);assert.equal(p.trail.size,0);assert.equal(p.stats.cuts,1);assert.equal(p.contribution,25);assert.equal(p.stunnedUntil,1800);const start=p.x;area.move(p,1,0);assert.equal(p.x,start);
// Runs at event population sizes terminate, produce finite contributions, and are reproducible.
let runs=0;for(const id of ['aim','rhythm','code','territory'])for(const count of [1,4,10]){const cfg={count,seed:42,autoHuman:true},a=L.create(id,cfg),b=L.create(id,cfg);a.advanceTo(a.duration);b.advanceTo(b.duration);assert.equal(a.status,'finished',id+' '+count);assert.deepEqual(a.export(),b.export());assert.ok(a.players.every(p=>Number.isFinite(p.contribution)&&p.contribution>=0));assert.equal(a.export().players.length,count);if(id==='rhythm')for(const p of a.players)assert.equal(p.stats.perfect+p.stats.good+p.stats.ok+p.stats.miss,a.notes.length);if(id==='territory'){assert.equal(a.grid[a.index(a.boss.x,a.boss.y)],0);assert.equal(a.grid.filter(x=>x>0).length,a.players.reduce((s,p)=>s+p.contribution,0));}runs++;}
for(const id of ['aim','rhythm','code','territory']){const g=L.create(id,{count:4,seed:4,autoHuman:true});g.advanceTo(8000);g.abort();assert.equal(g.winner,null);const snapshot=g.export();g.advanceTo(90000);assert.deepEqual(g.export(),snapshot);snapshot.players[0].rawContribution=1e9;assert.notEqual(g.export().players[0].rawContribution,1e9);const ready=L.create(id,{ready:true});ready.advanceTo(10000);assert.equal(ready.time,0);}
console.log('PASS: 4 prototype engines; input/capture/recall boundaries; '+runs+' deterministic full matches; abort/export isolation.');
