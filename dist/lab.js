(function(){
 'use strict';
 const $=id=>document.getElementById(id),canvas=$('labCanvas'),ctx=canvas.getContext('2d'),A=window.ArenaLab;
 const laneLayout=window.ArenaRhythmOutroLanes,v8=window.ArenaRhythmRechartsV8;
 const v7=laneLayout?.supportedVersions?.includes(7)?window.ArenaRhythmRechartsV7.map(laneLayout.apply):window.ArenaRhythmRechartsV7;
 const songs=v8&&laneLayout?v8.map(laneLayout.apply):v8??v7,windows=A.rhythmWindows;
 const songsById=new Map(songs.map(song=>[song.id,song]));
 const chartsByVersion=new Map([
  [1,new Map(window.ArenaRhythmSongs.map(song=>[song.id,song]))],
  [2,new Map(window.ArenaRhythmRecharts.map(song=>[song.id,song]))],
  [3,new Map(window.ArenaRhythmRechartsV3.map(song=>[song.id,song]))],
  [4,new Map(window.ArenaRhythmRechartsV4.map(song=>[song.id,song]))],
  [5,new Map(window.ArenaRhythmRechartsV5.map(song=>[song.id,song]))],
  [6,new Map(window.ArenaRhythmRechartsV6.map(song=>[song.id,song]))],
  [7,new Map(v7.map(song=>[song.id,song]))]
 ]);
 if(v8)chartsByVersion.set(8,songsById);
 const query=new URLSearchParams(location.search);
 const roomMode=query.get('room')==='1'&&window.parent!==window;
 let song=roomMode?songs[0]:songsById.get(query.get('song'))??songs[0];
 const chartNames={easy:'쉬움',normal:'보통',hard:'어려움',ex:'EX'},duelView=window.ArenaRhythmDuel;
 const resultPanel=$('labRhythmResults');
 if(roomMode)document.body.dataset.rhythmRoom='true';
 const playbackAudio=roomMode&&window.parent.ArenaAudio?.getContext?window.parent.ArenaAudio:ArenaAudio;
 // A room opened before the mixer update can still share its unlocked audio context.
 const songMixer=Number.isFinite(playbackAudio.volume('song'))?playbackAudio:ArenaAudio;
 let roomRound=null,lobbySongId=null,audioLoad=null,nextPracticeChain,practiceAudioError='';
 const roomTime=()=>roomRound?performance.now()-roomRound.localStart:0;
 const roomCountdown=()=>roomRound&&roomTime()<0;
 const roomResultsOpen=()=>roomRound?.snapshot.status==='finished'&&!resultPanel.hidden;
 const betweenRoomSongs=()=>Boolean(roomRound?.snapshot.set?.nextSong);

 const speedInput=$('labSpeed'),syncInput=$('labOffset');
 const speedRatio=5.5/4;
 const speedKey='arena-rhythm-scroll-speed-v2',syncKey='arena-rhythm-offset-ms';
 const normalize=(value,fallback,min,max)=>value.trim()&&Number.isFinite(Number(value))
  ?Math.max(min,Math.min(max,Number(value))):fallback;
 function readSetting(key,fallback){
  try{return localStorage.getItem(key)??fallback;}catch{return fallback;}
 }
 function saveSetting(key,value){
  try{localStorage.setItem(key,value);}catch{}
 }
 const readSpeed=value=>Math.round(normalize(value,1,Number(speedInput.min),Number(speedInput.max))*10)/10;
 const readOffset=value=>Math.round(normalize(value,0,-A.rhythmOffsetLimit,A.rhythmOffsetLimit));
 let scrollSpeed=readSpeed(readSetting(speedKey,String(Number(readSetting('arena-rhythm-scroll-speed','1'))*speedRatio)));
 let preferredOffset=readOffset(readSetting(syncKey,syncInput.value));
 const keyStorage='arena-rhythm-lane-keys',controls=window.ArenaRhythmControls;
 let storedKeys;
 try{storedKeys=JSON.parse(readSetting(keyStorage,'null'));}catch{}
 let laneKeys=controls.normalizeKeys(storedKeys);
 function saveLaneKeys(keys){
  laneKeys=controls.normalizeKeys(keys);
  saveSetting(keyStorage,JSON.stringify(laneKeys));
 }
 const bindingField=$('labRhythmBindings');
 $('labAutoSync').onclick=()=>ArenaRhythmCalibration.open({
  keys:laneKeys,
  apply:offset=>{syncInput.value=String(offset);syncInput.onchange();}
 });
 const bindingEditor=controls.mountEditor(bindingField,laneKeys,saveLaneKeys);
 controls.mountHitSoundEditor($('labRhythmHitSound'),{live:true});
 const speedReadout=document.createElement('output');
 speedReadout.className='rhythm-speed-readout';
 speedReadout.setAttribute('aria-label','노트 배속');
 speedReadout.hidden=true;
 $('labCanvasWrap').append(speedReadout);
 let speedReadoutTimer;
 speedInput.value=scrollSpeed.toFixed(1);
 syncInput.value=String(preferredOffset);
 speedInput.onchange=()=>{
  scrollSpeed=readSpeed(speedInput.value);
  speedInput.value=scrollSpeed.toFixed(1);
  saveSetting(speedKey,speedInput.value);
 };
 for(const input of [speedInput,syncInput]){
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){input.blur();canvas.focus({preventScroll:true});}});
 }
 const palette=['#80ceff','#6cddc4','#b6a0ff','#ffb37c','#7fb7ff','#e7a4d3','#dfe897','#89cac9','#b5c5fa','#f3d1a3'];
 const meta={
  aim:{title:'에임 쟁탈전',number:'03',label:'AIM STEAL',tag:'조준은 했어?',quote:'내 조준이 끝나기 전에 맞힐 수 있겠어? ♡',help:'마우스로 표적 클릭 · 가운데는 15점 · 주황 조준은 AI의 다음 표적',metric:'표적 점수',team:'인간 팀 표적 점수',boss:'개나리 점수',rules:['45초 동안 인간 팀의 합계 점수와 AI 점수를 비교합니다.','표적에 맞히면 10점, 작은 중앙 원에 맞히면 15점입니다. 빗나가도 감점은 없습니다.','주황 원은 AI가 노리는 표적입니다. 먼저 맞히면 AI의 조준을 방해할 수 있습니다.','빈자리는 아군 봇이 채웁니다. 인원이 늘면 표적 수가 늘고 AI의 조준도 빨라집니다.']},
  rhythm:{title:'리듬게임',number:'04',label:'RHYTHM GAME',tag:'박자 놓쳤어? ♡',quote:'다 같이 쳐도 내 체력을 못 깎는 건 아니겠지?',help:'연주 설정에서 지정한 키를 누르거나 화면의 레인을 터치해 주세요. Page Up / Page Down으로 배속을 조절할 수 있습니다. 롱노트는 끝이 판정선에 닿을 때까지 눌러 주세요.',metric:'누적 피해',team:'누적 피해',boss:'남은 체력',rules:['선택한 곡에 맞춰 네 레인을 연주해 주세요. 난이도가 높을수록 노트가 많아집니다.','PERFECT ±'+windows.perfectMs+'ms, GOOD ±'+windows.goodMs+'ms, OK ±'+windows.okMs+'ms. 곡당 만점은 100만 점입니다. PERFECT는 같은 점수이며 GOOD과 OK는 타이밍에 따라 각각 4단계로 점수를 줍니다.','롱노트는 머리가 판정선에 닿을 때 눌러 끝까지 유지해 주세요. 끝 '+A.rhythmHoldReleaseGraceMs+'ms 전부터 손을 떼도 인정됩니다.','인트로는 성적에 반영되지 않는 연습곡입니다. AI 팀과 시청자 팀은 이후 다섯 곡의 팀 평균 점수로 겨룹니다.','150ms를 초과하고 200ms 이내인 입력은 MISS입니다. 판정 범위에 노트가 없는 입력은 점수와 콤보에 영향을 주지 않습니다. 싱크를 음수로 설정하면 노트가 더 일찍, 양수로 설정하면 더 늦게 판정선에 닿습니다.']},
  code:{title:'암호 추리 경주',number:'05',label:'CODE BREAK',tag:'그 숫자, 확실해?',quote:'단서는 다 줬는데, 아직도 모르겠어? ♡',help:'서로 다른 숫자 4개를 입력해 주세요. 0으로 시작할 수 있습니다. 사람과 아군 봇이 차례로 같은 암호를 풉니다.',metric:'추리 공헌',team:'우리의 남은 후보',boss:'AI의 남은 후보',rules:['90초 안에 자기 암호를 먼저 푼 쪽이 승리합니다.','암호는 서로 다른 숫자 네 자리로 이루어집니다. S는 숫자와 자리, B는 숫자만 일치한다는 뜻입니다.','양쪽은 서로 다른 암호를 풉니다. AI도 자기 단서로 후보를 줄이고 남은 후보에서 다음 답을 고릅니다.','추측 3.5초 후에 다음 팀원이 이어받습니다. 줄인 후보의 정보량에 따라 공헌 점수를 얻으며, 정답을 맞히면 20점을 더 받습니다.']},
  racing:{title:'보스 추격전',number:'07',label:'CO-OP RACING',tag:'내 뒤꽁무니는 보여?',quote:'결승선에서 기다려줄까? 따라와 봐. ♡',help:'↑ / W 가속 · ↓ / S 브레이크 · ← → / A D 조향 · Space AI 감속 펄스 · R 최근 체크포인트 복귀',metric:'공헌 (시험)',team:'인간 선두 주행률',boss:'개나리 주행률',rules:['3초 뒤에 출발해 세 바퀴를 돕니다. 인간 팀 참가자 중 한 명이라도 AI보다 먼저 완주하면 팀이 승리합니다. 90초 안에 양쪽 모두 완주하지 못하면 무승부입니다.','모두 같은 가속·브레이크·최고 속도·노면 규칙을 따릅니다. AI도 코너에서 감속하고 조향을 보정합니다. 아군끼리는 충돌하지 않습니다.','스페이스바로 펄스를 쓰면 위치에 상관없이 AI가 1.1초간 감속합니다. 개인 재사용 대기시간은 12초이고, 감속이 끝난 AI에는 2.8초간 보호막이 생깁니다. 뒤처져도 선두를 도울 수 있습니다.','코스 밖에서는 속도가 떨어집니다. R을 누르면 최근에 통과한 체크포인트로 돌아가 1초 동안 정지합니다. 모든 체크포인트를 통과해야 완주할 수 있습니다.','시험 공헌 점수는 최고 주행률에 따른 0~1000점에 실제 감속이 적용된 1초당 10점을 더해 산정합니다. 통합 이벤트 배점은 아직 정해지지 않았습니다.']},
  territory:{title:'영역 탈환전',number:'06',label:'AREA RECLAIM',tag:'선, 끊어줄까?',quote:'욕심내다 길어지면… 내가 찾아갈게? ♡',help:'방향키 / WASD / 아래 방향 버튼 · 안전한 땅으로 돌아오면 선과 내부 영역을 확보합니다.',metric:'확보한 칸',team:'인간 팀 확보율',boss:'승리 목표',rules:['90초 안에 전체 맵의 65%를 확보하면 인간 팀이 승리합니다.','안전한 땅에서 나가 선을 긋고 돌아와 주세요. 개나리가 있는 쪽을 제외한 내부 영역을 확보합니다.','개나리가 미완성 선에 닿으면 선이 사라지고, 1.8초 뒤 출발점에서 다시 시작합니다. 이미 확보한 영역과 공헌 점수는 유지됩니다.','영역을 닫은 참가자에게 새로 확보한 칸을 기록합니다. 공동 작업의 세부 배점은 추후 조정합니다.']}
 };
 let selected=query.get('game');if(selected==='aim'){location.replace('fps.html');return;}if(!meta[selected])selected='rhythm';
 let matches=new Map(),startTime=0,starting=false,lastUI=0,lastStatus='',seenStatus='',pressed=new Set(),raceTouches=new Map(),directionKeys=new Map(),audio=null,songGain=null,songSource=null,audioOrigin=0;
 const cfg=()=>({count:Number($('labCount').value),difficulty:$('labDifficulty').value,autoHuman:$('labAuto').checked,offsetMs:readOffset(syncInput.value),song:selected==='rhythm'?song:undefined});
 const match=()=>matches.get(selected);
 meta.rhythm.rules.push('20개를 연속으로 맞히면 8초 동안 콤보가 3배로 쌓입니다. 피버가 끝난 뒤 20개를 더 이어가면 다음 피버부터 5배가 적용됩니다. 콤보는 정규 곡 사이에서 이어집니다.');
 function completedChain(game){
  if(!game.song.practice)return A.nextSongChain(game.players[0].stats,game.duration);
 }
 function startPractice(settings,seed){
  practiceAudioError='';
  const previous=match();
  const chain=selected==='rhythm'&&!settings.song.practice
   ?(previous?.status==='finished'?completedChain(previous):nextPracticeChain)
   :undefined;
  if(selected==='rhythm')nextPracticeChain=undefined;
  matches.set(selected,A.create(selected,{...settings,seed,chain}));
 }
 const running=()=>match()?.status==='running';
 const num=n=>Math.round(n).toLocaleString('ko-KR');
 const clock=()=>roomMode?Math.max(0,roomTime()):selected==='rhythm'&&audio&&audioOrigin?Math.max(0,(audio.currentTime-audioOrigin)*1000):Math.max(0,performance.now()-startTime);
 const sync=()=>{if(running())match().advanceTo(clock());};
 function text(id,value){const el=$(id),s=String(value);if(el.textContent!==s)el.textContent=s;}
 function message(who,value){const log=$('labChat'),line=document.createElement('p'),name=document.createElement('b');name.textContent=who;line.append(name,document.createTextNode('  '+value));log.append(line);while(log.children.length>40)log.firstChild.remove();log.scrollTop=log.scrollHeight;}
 function makePreview(){matches.set(selected,A.create(selected,{...cfg(),ready:true}));seenStatus='';}
 function choose(id){if(running()||starting){text('labStatus','종목을 바꾸려면 먼저 즉시종료 버튼을 눌러 주세요.');return;}release();selected=id;if(!matches.has(id))makePreview();document.querySelectorAll('[data-game]').forEach(b=>{b.classList.toggle('selected',b.dataset.game===id);b.setAttribute('aria-pressed',String(b.dataset.game===id));});const m=meta[id];text('labGameTitle',m.title);text('labModeLabel',m.number+' / '+m.label);text('labBossNumber','BOSS / '+m.number);text('labBossTagline',m.tag);text('labQuote',m.quote);text('labControlsHelp',m.help);text('labContributionLabel',m.metric);text('labTeamLabel',m.team);text('labBossLabel',m.boss);text('labStart',id==='rhythm'?'시작':m.title+' 시작 ↗');if(id==='rhythm')updateRhythmLength();else text('labLength',Math.round(match().duration/1000)+'초');$('labSongChoice').hidden=id!=='rhythm';text('labDifficultyLabel',selected==='rhythm'?'악보 난이도':'보스 난이도');$('labCanvasWrap').hidden=id==='code';$('labCanvasWrap').classList.toggle('rhythm-board',id==='rhythm');$('labRhythmTuning').hidden=id!=='rhythm';canvas.width=id==='rhythm'?360:960;canvas.height=id==='rhythm'?640:540;$('labCode').hidden=id!=='code';$('labAreaKeys').hidden=id!=='territory';$('labRaceControls').hidden=id!=='racing';canvas.setAttribute('aria-label',m.title+' 게임 화면');canvas.className=id;$('labRules').replaceChildren(...m.rules.map(s=>{const li=document.createElement('li');li.textContent=s;return li;}));const url=new URL(location.href);url.searchParams.set('game',id);history.replaceState(null,'',url);seenStatus='';renderUI();draw();}
 document.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>choose(b.dataset.game));
 for(const id of ['labCount','labDifficulty','labAuto'])$(id).onchange=()=>{if(match().status==='ready')makePreview();renderUI();draw();};
 const practiceSong=$('labSongSelect');
 practiceSong.append(...songs.map(({id,title,practice})=>new Option(practice?'연습 · '+title:title,id)));
 practiceSong.value=song.id;
 practiceSong.onchange=()=>{
  if(roomMode||selected!=='rhythm'||running()||starting)return;
  const previous=match();
  if(previous.status==='finished')nextPracticeChain=completedChain(previous);
  song=songsById.get(practiceSong.value)??songs[0];
  const url=new URL(location.href);url.searchParams.set('song',song.id);history.replaceState(null,'',url);
  practiceAudioError='';
  makePreview();
  updateRhythmLength();
  renderUI();
  draw();
 };
 function updateRhythmLength(){
  const seconds=Math.round(song.durationMs/1000);
  text('labLength',song.title+' · '+Math.floor(seconds/60)+'분 '+seconds%60+'초');
 }
 syncInput.onchange=()=>{
  preferredOffset=readOffset(syncInput.value);
  syncInput.value=String(preferredOffset);
  saveSetting(syncKey,syncInput.value);
  if(roomCountdown())makeRoomMatch(roomRound);
  else if(match().status==='ready')makePreview();
 };
 document.querySelectorAll('.games a,.brand').forEach(a=>a.addEventListener('click',e=>{if(running()||starting){e.preventDefault();text('labStatus','종목을 바꾸려면 먼저 즉시종료 버튼을 눌러 주세요.');}}));
 const trackTrimDb=new Map();
 function applySongVolume(){
  if(songGain)songGain.gain.value=songMixer.volume('song');
 }
 songMixer.subscribe(applySongVolume);
 let clickBuffer=null,clickLoading=null,clickGain=null;
 function preloadNoteClick(context){
  if(clickBuffer||clickLoading)return;
  clickLoading=fetch('audio/rhythm-note-click.wav',{signal:AbortSignal.timeout(12000)})
   .then(response=>{
    if(!response.ok)throw Error('Note click unavailable');
    return response.arrayBuffer();
   })
   .then(bytes=>context.decodeAudioData(bytes))
   .then(buffer=>{clickBuffer=buffer;})
   .catch(()=>{/* The song still plays. Retry when the next track is prepared. */})
   .finally(()=>{clickLoading=null;});
 }
 function playNoteClick(){
  const {enabled,volume}=controls.getHitSound();
  if(!enabled||!volume||!clickBuffer||audio?.state!=='running'||!playbackAudio.volume('effects'))return;
  // Room music and hits share the parent playback context even for iframe touches.
  if(!clickGain){
   playbackAudio.unlockEffects();
   const bus=playbackAudio.effectsBus();
   if(!bus)return;
   clickGain=audio.createGain();
   clickGain.connect(bus.output);
  }
  clickGain.gain.value=volume/100;
  const source=audio.createBufferSource();
  source.buffer=clickBuffer;
  source.connect(clickGain);
  source.onended=()=>source.disconnect();
  source.start();
 }
 function songContext(){
  if(audio)return audio;
  audio=playbackAudio.getContext();
  songGain=audio.createGain();
  songGain.connect(audio.destination);
  applySongVolume();
  if(roomMode)audio.addEventListener('statechange',()=>{
   if(audio.state==='running')playRoomSong();
   else stopAudio();
  });
  return audio;
 }
 async function loadSong(track){
  const context=songContext();
  preloadNoteClick(context);
  if(audioLoad?.track.audio===track.audio)return audioLoad.promise;
  const load={track,buffer:null};
  load.promise=(async()=>{
   const response=await fetch(track.audio,{signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error('Audio unavailable');
   load.buffer=await context.decodeAudioData(await response.arrayBuffer());
   return load.buffer;
  })().catch(error=>{
   if(audioLoad===load)audioLoad=null;
   throw error;
  });
  audioLoad=load;
  return load.promise;
 }
 function playSong(track,buffer,at,offset=0){
  songSource=audio.createBufferSource();
  songSource.buffer=buffer;
  const trim=audio.createGain();
  trim.gain.value=10**((trackTrimDb.get(track.audio)??0)/20);
  songSource.connect(trim).connect(songGain);
  songSource.onended=event=>{
   event.target.disconnect();
   trim.disconnect();
  };
  songSource.start(at,offset);
  audioOrigin=at-offset;
 }
 async function prepareSong(track){
  try{
   const context=songContext();
   await Promise.race([context.resume(),new Promise((_,reject)=>setTimeout(()=>reject(Error('audio timeout')),1500))]);
   if(context.state!=='running')throw Error('Audio unavailable');
   const buffer=await loadSong(track);
   playSong(track,buffer,context.currentTime+.08);
   return true;
  }catch{
   stopAudio();
   practiceAudioError=track.title+' 음원을 재생하지 못했습니다. 시작을 눌러 다시 시도해 주세요.';
   return false;
  }
 }
 function playRoomSong(){
  const songBuffer=audioLoad?.track.audio===song.audio?audioLoad.buffer:null;
  if(!roomRound||roomRound.snapshot.status==='finished'||!songBuffer||audio?.state!=='running'||songSource||roomTime()>=song.durationMs)return;
  const ahead=-roomTime()/1000,delay=Math.max(.04,ahead),offset=delay-ahead;
  if(offset<songBuffer.duration)playSong(song,songBuffer,audio.currentTime+delay,offset);
 }
 function selectRoomSong(id){
  const track=songsById.get(id);
  if(roomRound||!track||(song===track&&lobbySongId===id))return;
  song=track;
  lobbySongId=id;
  void loadSong(song).catch(()=>{});
 }
 function primeRoomSong(){
  playbackAudio.resumePlayback();
  if(!roomRound)void loadSong(song).catch(()=>{});
 }
 async function startRoomAudio(round){
  if(round!==roomRound||round.snapshot.status==='finished'||roomTime()>=song.durationMs)return;
  primeRoomSong();
  try{
   await loadSong(song);
   if(round!==roomRound)return;
   round.audioError='';
   playRoomSong();
  }catch{
   if(round!==roomRound)return;
   round.audioError='음원을 다시 불러오고 있습니다.';
   round.audioRetry=setTimeout(()=>startRoomAudio(round),2500);
  }
 }
 function makeRoomMatch(round){
  const offsetMs=round.snapshot.scoreOffset??readOffset(syncInput.value);
  const performance=round.snapshot.performance;
  const game=new A.Rhythm({count:1,difficulty:round.snapshot.difficulty,offsetMs,song,chain:performance?.chain,holdCombo:round.snapshot.holdCombo===true,precision:round.snapshot.precision===true,stepped:round.snapshot.chartVersion>=6});
  if(performance?.at>0){
   const resolved=Uint8Array.from(atob(performance.resolved),c=>c.charCodeAt(0));
   game.resumePerformance({...performance,resolved});
  }
  matches.set('rhythm',game);
 }
 function focusRoomPlayfield(){
  (roomResultsOpen()?$('labResultsTitle'):canvas).focus({preventScroll:true});
 }
 function updateRoomResultsControls(round){
  const finished=round.snapshot.status==='finished',next=round.snapshot.set?.nextSong;
  $('labResultsRound').hidden=!finished||!next;
  $('labResultsReturnHint').hidden=!finished||Boolean(next);
  if(!finished||!next)return;
  const {scoredRound,scoredTotal}=round.snapshot.set;
  const nextLabel=Number.isInteger(scoredRound)?(scoredRound+1)+' / '+scoredTotal+'라운드 · ':'';
  text('labResultsNextSong','다음 곡 · '+nextLabel+next.title);
  if(round.prefetchedNext===next.id)return;
  round.prefetchedNext=next.id;
  const track=chartsByVersion.get(round.snapshot.chartVersion)?.get(next.id);
  if(track)void loadSong(track).catch(()=>{});
 }
 function receiveRoom(update){
  $('labRhythmResults').classList.toggle('has-external-final-highlights',Boolean(update?.finalHighlights));
  if(!update){
   if(!roomRound)return;
   match()?.abort();
   clearTimeout(roomRound.audioRetry);
   roomRound=null;
   duelView.update(null);
   release();
   stopAudio();
   makePreview();
   return;
  }
  const {match:snapshot,matchId,playerId,serverNow}=update;
  if(roomRound?.id===matchId){
   if(snapshot.status==='finished'&&roomRound.snapshot.status!=='finished')stopAudio();
   roomRound.snapshot=snapshot;
   updateRoomResultsControls(roomRound);
   duelView.update(snapshot,playerId);
   return;
  }
  clearTimeout(roomRound?.audioRetry);
  release();
  stopAudio();
  const catalogue=chartsByVersion.get(snapshot.chartVersion??1);
  song=catalogue?.get(snapshot.songId)??window.ArenaRhythmSong;
  roomRound={id:matchId,playerId,snapshot,localStart:performance.now()+snapshot.started-serverNow,cursor:0,pending:null,sequence:snapshot.scoreSeq,sending:false,error:''};
  syncInput.value=String(snapshot.scoreOffset??getTuning().offsetMs);
  makeRoomMatch(roomRound);
  updateRoomResultsControls(roomRound);
  duelView.update(snapshot,playerId);
  seenStatus='';
  focusRoomPlayfield();
  void startRoomAudio(roomRound);
 }
 async function sendRoomScore(){
  const round=roomRound;
  if(!round||round.sending||roomCountdown()||round.snapshot.status==='finished')return;
  const game=match();
  if(!round.pending){
   const events=[];
   while(round.cursor<game.events.length&&events.length<48){
    const event=game.events[round.cursor++];
    if(game.holdCombo&&event.type==='hold-start')events.push({at:event.at,note:event.note,delta:event.delta,hold:'start'});
    if(game.holdCombo&&event.type==='hold-tick')events.push({at:event.at,note:event.note,hold:'tick'});
    if(event.type==='empty-input')events.push({at:event.at,empty:true});
    if(event.type==='judgement')events.push(event.result==='miss'?{at:event.at,note:event.note,miss:true,delta:event.delta}:{at:event.at,note:event.note,delta:event.delta});
   }
   if(!events.length)return;
   round.pending={matchId:round.id,chartVersion:round.snapshot.chartVersion,offsetMs:game.settings.offsetMs,sequence:round.sequence+1,events};
  }
  round.sending=true;
  try{
   round.sequence=await window.parent.ArenaLobbyRhythm.score(round.pending);
   round.pending=null;
   round.error='';
  }catch{
   round.error='점수를 다시 전송하고 있습니다.';
  }finally{
   round.sending=false;
  }
 }
 function stopAudio(){
  audioOrigin=0;
  if(!songSource)return;
  try{songSource.stop();}catch{}
  songSource=null;
 }
 $('labStart').onclick=async()=>{if(running()||starting)return;starting=true;$('labStart').disabled=true;stopAudio();release();const settings=cfg();if(selected==='rhythm'){text('labStatus',settings.song.title+' 음원을 불러오는 중…');if(!await prepareSong(settings.song)){starting=false;renderUI();return;}}const seed=crypto.getRandomValues(new Uint32Array(1))[0];startPractice(settings,seed);startTime=performance.now();starting=false;seenStatus='';lastStatus='';$('labCodeFeedback').textContent='S는 숫자와 자리, B는 숫자만 일치한다는 뜻입니다.';$('labGuess').value='';message('진행','새 '+meta[selected].title+' · '+settings.count+'명 모의 경기 시작.');renderUI();if(selected==='code'&&!settings.autoHuman)$('labGuess').focus();else canvas.focus({preventScroll:true});};
 $('labAbort').onclick=()=>{sync();match().abort();release();stopAudio();renderUI();draw();};
 async function returnToLobby(fromResults=false){
  const round=roomRound;
  if(!round||round.returning)return;
  round.returning=true;
  try{
   if(round.snapshot.status!=='finished')await sendRoomScore();
   if(roomRound===round&&!await window.parent.ArenaLobbyRhythm.returnToLobby(round.id,fromResults))round.error='대기실로 돌아가지 못했습니다. 다시 눌러 주세요.';
  }finally{round.returning=false;}
 }
 if(roomMode){
  window.ArenaRoomRhythm={chartVersion:Math.max(...chartsByVersion.keys()),prime:primeRoomSong,selectSong:selectRoomSong,receive:receiveRoom,focus:focusRoomPlayfield,returnToLobby,getTuning,setTuning,playKey,releaseKeys:release,
   roundControls:()=>$('labResultsRoundControls')};
  let pressedOnResults=false;
  document.addEventListener('pointerdown',event=>{pressedOnResults=roomResultsOpen()&&resultPanel.contains(event.target);},true);
  document.addEventListener('pointercancel',()=>{pressedOnResults=false;},true);
  resultPanel.addEventListener('click',event=>{
   if(roomResultsOpen()&&!betweenRoomSongs()&&(pressedOnResults||event.detail===0)&&window.getSelection()?.isCollapsed!==false)void returnToLobby(true);
   pressedOnResults=false;
  });
  $('labStart').hidden=true;
  const resumeRoomPlayback=()=>{if(roomRound&&roomRound.snapshot.status!=='finished'&&!songSource)primeRoomSong();};
  for(const type of ['keydown','pointerup','click'])document.addEventListener(type,resumeRoomPlayback,true);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeRoomPlayback();});
  $('labAbort').hidden=true;
  setInterval(sendRoomScore,650);
 }
 function getTuning(){
  return {speed:scrollSpeed,offsetMs:preferredOffset,keys:laneKeys.slice(),skin:$('labRhythmSkin').value,hitSound:controls.getHitSound()};
 }
 function setTuning({speed,offsetMs,keys,skin,hitSound}){
  if(roomRound)return;
  if(hitSound)controls.setHitSound(hitSound);
  if(keys){
   saveLaneKeys(keys);
   bindingEditor.set(laneKeys);
  }
  if(skin&&skin!==$('labRhythmSkin').value){
   $('labRhythmSkin').value=skin;
   $('labRhythmSkin').dispatchEvent(new Event('change'));
  }
  speedInput.value=String(speed);
  speedInput.onchange();
  syncInput.value=String(offsetMs);
  syncInput.onchange();
 }
 $('labExport').onclick=()=>{const record={...match().export(),exportedAt:new Date().toISOString()},blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=meta[selected].title+'-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('labCodeForm').onsubmit=e=>{e.preventDefault();sync();const result=match().guess($('labGuess').value);text('labCodeFeedback',result.ok?'제출했습니다. 공동 단서에서 결과를 확인해 주세요.':result.message);if(result.ok)$('labGuess').value='';renderUI();};
 $('labGuess').oninput=()=>{$('labGuess').value=$('labGuess').value.replace(/[^0-9]/g,'').slice(0,4);};
 const announceGameLine=roomMode?()=>{}:BossChat.mount({form:$('labChatForm'), input:$('labChatInput'), user:text=>message('요망',text), boss:text=>message('개나리',text), context:()=>meta[selected].title+' · '+$('labStatus').textContent, fallback:()=>meta[selected].quote});
 const laneInputs=Array.from({length:4},()=>new Set());
 const pointerLanes=new Map();
 canvas.addEventListener('contextmenu',event=>{if(selected==='rhythm')event.preventDefault();});
 function pressLane(lane,source){
  const inputs=laneInputs[lane],wasDown=inputs.size>0;
  inputs.add(source);
  if(wasDown)return;
  if(selected!=='rhythm'||!running()||roomCountdown())return;
  const at=clock(),game=match();
  game.advanceTo(at);
  // A judged tap and a long note head both give feedback on this input edge.
  if(game.hit(lane,at)&&game.feedback.at(-1).result!=='miss')playNoteClick();
  renderUI();
 }
 function liftLane(lane,source){
  const inputs=laneInputs[lane];
  if(!inputs.delete(source)||inputs.size)return;
  releaseLaneHold(lane);
 }
 function releaseLaneHold(lane){
  if(selected!=='rhythm'||!running())return;
  const at=clock(),game=match();
  game.advanceTo(at);
  game.releaseHold(lane,at);
 }
 canvas.onpointerdown=event=>{
  canvas.focus({preventScroll:true});
  if(!running()||event.button!==0)return;
  const rect=canvas.getBoundingClientRect();
  if(selected==='rhythm'){
   event.preventDefault();
   const lane=Math.max(0,Math.min(3,Math.floor(4*(event.clientX-rect.left)/rect.width)));
   pointerLanes.set(event.pointerId,lane);
   canvas.setPointerCapture(event.pointerId);
   pressLane(lane,event.pointerId);
  }else if(selected==='aim'){
   sync();
   match().shoot((event.clientX-rect.left)*960/rect.width,(event.clientY-rect.top)*540/rect.height);
   renderUI();
  }
 };
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,event=>{
  const lane=pointerLanes.get(event.pointerId);
  if(lane===undefined)return;
  pointerLanes.delete(event.pointerId);
  liftLane(lane,event.pointerId);
 });
 function direction(){const list=[...directionKeys.values()],v=list.at(-1)||[0,0];if(selected==='territory')match().setDirection(...v);}
 document.querySelectorAll('[data-dir]').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();if(selected!=='territory'||!running())return;sync();b.setPointerCapture(e.pointerId);directionKeys.set('touch',b.dataset.dir.split(',').map(Number));direction();};for(const name of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(name,()=>{directionKeys.delete('touch');direction();});});
 function raceControl(){if(selected!=='racing')return;const touches=[...raceTouches.values()],has=(...keys)=>keys.some(k=>pressed.has(k)),steer=(has('ArrowRight','KeyD')||touches.includes('right')?1:0)-(has('ArrowLeft','KeyA')||touches.includes('left')?1:0);match().setInput({throttle:has('ArrowUp','KeyW')||touches.includes('throttle'),brake:has('ArrowDown','KeyS')||touches.includes('brake'),steer});}
 document.querySelectorAll('[data-race]').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();if(selected!=='racing'||!running())return;sync();b.setPointerCapture(e.pointerId);raceTouches.set(e.pointerId,b.dataset.race);b.classList.add('pressed');raceControl();};for(const name of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(name,e=>{sync();raceTouches.delete(e.pointerId);b.classList.remove('pressed');raceControl();});});
 function raceAction(action){if(selected!=='racing'||!running())return;sync();if(action==='pulse'){const result=match().pulse();message(result.ok?'진행':'안내',result.message);}else match().reset();renderUI();canvas.focus({preventScroll:true});}
 $('labRacePulse').onclick=()=>raceAction('pulse');$('labRaceReset').onclick=()=>raceAction('reset');
 const dirs={ArrowLeft:[-1,0],KeyA:[-1,0],ArrowRight:[1,0],KeyD:[1,0],ArrowUp:[0,-1],KeyW:[0,-1],ArrowDown:[0,1],KeyS:[0,1]};
 function playKey(event){
  if(selected!=='rhythm')return false;
  if(roomResultsOpen()){
   if(betweenRoomSongs()||event.type!=='keydown'||event.repeat||event.metaKey||event.ctrlKey||event.altKey||event.isComposing||
    ['Tab','Shift','Alt','Control','Meta','CapsLock','NumLock','ScrollLock'].includes(event.key))return false;
   void returnToLobby(true);
   return true;
  }
  if(!running())return false;
  const lane=laneKeys.indexOf(event.code);
  if(event.type==='keyup'){
   if(lane<0||!laneInputs[lane].has(event.code))return false;
   liftLane(lane,event.code);
   return true;
  }
  if(event.metaKey||event.ctrlKey||event.altKey||event.isComposing)return false;
  if(event.code==='PageUp'||event.code==='PageDown'){
   speedInput.value=String(scrollSpeed+(event.code==='PageUp'?0.1:-0.1));
   speedInput.onchange();
   speedReadout.textContent=scrollSpeed.toFixed(1)+'×';
   speedReadout.hidden=false;
   clearTimeout(speedReadoutTimer);
   speedReadoutTimer=setTimeout(()=>{speedReadout.hidden=true;},1000);
   return true;
  }
  if(lane<0)return false;
  if(!event.repeat)pressLane(lane,event.code);
  return true;
 }
 function release(){
  pointerLanes.clear();
  laneInputs.forEach((inputs,lane)=>{
   if(!inputs.size)return;
   inputs.clear();
   releaseLaneHold(lane);
  });
  pressed.clear();
  raceTouches.clear();
  if(match()?.id==='racing')match().setInput();
  directionKeys.clear();
  if(match()?.id==='territory')match().setDirection(0,0);
  document.querySelectorAll('[data-race]').forEach(b=>b.classList.remove('pressed'));
 }
 window.addEventListener('keydown',e=>{if(e.defaultPrevented||document.querySelector('dialog[open]')||e.target.isContentEditable||e.target.closest?.('input,select,textarea,button,a'))return;if(playKey(e)){e.preventDefault();return;}if(!running())return;if(selected==='racing'&&(dirs[e.code]||['Space','KeyR'].includes(e.code))){e.preventDefault();if(e.repeat)return;sync();pressed.add(e.code);if(e.code==='Space')raceAction('pulse');else if(e.code==='KeyR')raceAction('reset');else raceControl();}else if(selected==='territory'&&dirs[e.code]){e.preventDefault();if(e.repeat)return;sync();directionKeys.set(e.code,dirs[e.code]);direction();}});
 window.addEventListener('keyup',e=>{if(selected==='racing'){sync();pressed.delete(e.code);raceControl();}else pressed.delete(e.code);if(playKey(e))e.preventDefault();directionKeys.delete(e.code);direction();});window.addEventListener('blur',release);
 function stats(p){const s=p.stats;return selected==='racing'?`${(s.bestProgress/match().totalDistance*100).toFixed(1)}% · 펄스 ${s.pulses}회 / 유효 ${(s.supportMs/1000).toFixed(1)}초 · 복귀 ${s.resets}회`:selected==='aim'?`${s.hits}/${s.shots} 명중 · 중앙 ${s.bullseyes}`:selected==='rhythm'?`P ${s.perfect} · G ${s.good} · OK ${s.ok} · MISS ${s.miss} · 빈 입력 ${s.empty} · 최대 ${s.maxCombo}콤보 · 롱노트 ${s.holdsComplete} 성공 / ${s.holdsMissed} 실패`:selected==='code'?`${s.guesses}회 추측 · ${s.informationBits.toFixed(2)} bit${s.solved?' · 해독 성공':''}`:`${s.closures}회 확보 · ${s.cuts}회 선 끊김`;}
 function renderCode(g){text('labCodeTurn',g.status==='running'?g.players[g.turn].name+'의 차례'+(g.time<g.nextTeam?' · '+Math.ceil((g.nextTeam-g.time)/1000)+'초 후 제출':''):'공동 단서를 모아 암호를 풀어 주세요.');text('labCodeAI',g.status==='running'?'AI 다음 추측 '+Math.ceil(Math.max(0,g.nextAI-g.time)/1000)+'초':'서로 다른 별도 암호');const enabled=g.status==='running'&&g.turn===0&&!g.settings.autoHuman&&g.time>=g.nextTeam;$('labGuess').disabled=!enabled;$('labGuessSubmit').disabled=!enabled;document.querySelectorAll('.lab-secret span').forEach((el,i)=>el.textContent=['finished','aborted'].includes(g.status)?g.secretTeam[i]:'?');for(const [id,history,ai]of [['labTeamGuesses',g.teamHistory,false],['labAIGuesses',g.aiHistory,true]]){const el=$(id),signature=selected+':'+history.length+':'+g.seed;if(el.dataset.signature===signature)continue;el.dataset.signature=signature;el.replaceChildren();if(!history.length){const p=document.createElement('p');p.className='empty muted';p.textContent='아직 제출한 추측이 없습니다.';el.append(p);}for(const h of history){const row=document.createElement('div');row.className='lab-guess-row'+(ai?' ai':'');for(const [tag,value]of [['small',ai?'개나리':g.players[h.actor].name],['b',h.guess],['span',h.strike+'S '+h.ball+'B'],['div',(ai?'남은 후보 '+h.remaining:'후보 '+h.before+' → '+h.after+' · '+h.bits+' bit')]]){const node=document.createElement(tag);node.textContent=value;if(tag==='div')node.className='lab-guess-detail';row.append(node);}el.prepend(row);}}}
 function renderRace(g){const own=g.cars[0],active=g.status==='running',auto=g.settings.autoHuman,shield=g.time<g.immuneUntil,ready=g.time>=own.pulseReadyAt,rank=g.rank();text('labRacePosition','내 '+(rank.findIndex(c=>c.id===0)+1)+' / '+g.cars.length+'위 · LAP '+Math.min(3,Math.floor(own.gates/g.track.gates)+1)+' / 3 · 속도 '+Math.round(own.speed));text('labRacePulseStatus',!active?(g.status==='ready'?'출발 신호를 기다려 주세요.':'경기 종료 · 기록 저장 가능'):g.time<g.countdown?'출발 신호를 기다려 주세요.':auto?'내 자리도 봇이 운전 중':g.time<g.slowUntil?'AI 감속 중 · '+((g.slowUntil-g.time)/1000).toFixed(1)+'초':shield?'AI 보호막 · '+((g.immuneUntil-g.time)/1000).toFixed(1)+'초':!ready?'펄스 재사용 · '+Math.ceil((own.pulseReadyAt-g.time)/1000)+'초':'펄스 준비 완료 · 어디서든 AI에게 사용');$('labRacePulse').disabled=!active||auto||g.time<g.countdown||shield||!ready;$('labRaceReset').disabled=!active||auto||g.time<g.countdown||g.time<own.nextReset;document.querySelectorAll('[data-race]').forEach(b=>b.disabled=!active||auto);const key=g.seed+':'+rank.map(c=>c.id+'-'+Math.round(c.progress/g.totalDistance*1000)).join(':');if($('labRaceStandings').dataset.signature===key)return;$('labRaceStandings').dataset.signature=key;$('labRaceStandings').replaceChildren(...rank.map((c,i)=>{const row=document.createElement('div');row.className='race-standing'+(c.id==='ai'?' boss':c.id===0?' mine':'');const name=document.createElement('span');name.textContent=(i+1)+'. '+(c.id==='ai'?'개나리':g.players[c.id].name);const value=document.createElement('b');value.textContent=(c.progress/g.totalDistance*100).toFixed(1)+'%';row.append(name,value);return row;}));}
 const practiceRhythmScore=(g,raw)=>Math.round(raw*A.rhythmScoreMax/(g.notes.length*100));
 const resultView=window.ArenaRhythmResults;
 let shownResult;
 function renderRhythmResults(g,live){
  const finished=live?live.status==='finished':g.status==='finished';
  if(!finished){
   shownResult=null;
   resultView.hide();
   return;
  }
  if(shownResult===g)return;
  shownResult=g;

  const online=Boolean(live?.teams);
  const teams=online?live.teams:{
   blue:practiceRhythmScore(g,g.players.reduce((sum,p)=>sum+p.contribution,0)),
   red:practiceRhythmScore(g,g.goal)
  };
  const results=online?live.results??[]:g.players.map(p=>({
   id:p.id,name:p.name,difficulty:g.settings.difficulty,stats:p.stats,
   score:practiceRhythmScore(g,p.contribution),accuracy:p.contribution/g.notes.length
  }));
  const practice=g.song.practice===true,set=live?.set;
  const round=set&&!practice?(set.scoredRound??set.round)+' / '+(set.scoredTotal??set.total)+'라운드 · ':'';
  resultView.show({
   song:round+g.song.title,practice,
   teams,results,online,chartNames,matchFormat:live?.matchFormat,teamCounts:live?.teamCounts,
   selfId:online?roomRound.playerId:0,ownTeam:live?.seats?.find(seat=>seat.id===roomRound.playerId)?.team,
   winner:online?live.winner:g.winner==='humans'?'blue':null
  });
 }
 function renderUI(){bindingField.hidden=roomMode||running()||starting;const g=match(),isRun=g.status==='running',m=meta[selected],total=g.players.reduce((s,p)=>s+p.contribution,0);$('labStart').disabled=isRun||starting;$('labAbort').disabled=!isRun;$('labExport').disabled=!['finished','aborted'].includes(g.status);for(const id of ['labCount','labDifficulty','labAuto','labOffset','labSongSelect'])$(id).disabled=isRun||starting;
  if(roomMode){
   syncInput.disabled=!!roomRound&&!roomCountdown();
   $('labExport').hidden=true;
  }
  document.querySelectorAll('[data-game]').forEach(b=>b.disabled=isRun||starting);const songLength=g.song?.durationMs??g.duration,seconds=Math.ceil(Math.max(0,songLength-g.time)/1000);text('labTime',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));let left=total,right=0,ratio=0,progress='',status='';
  if(selected==='aim'){right=g.ai.score;ratio=total+right?total/(total+right):.5;progress='45초 동안 더 많은 표적 점수 얻기';status='주황색 조준 표시가 있는 표적을 먼저 맞혀 보세요.';}
  else if(selected==='rhythm'){
   const live=roomRound?.snapshot;
   $('labAutoSync').disabled=isRun||starting||roomMode;
   renderRhythmResults(g,live);
   left=live?.teams?.blue??live?.damage??practiceRhythmScore(g,total);
   right=live?.teams?.red??Math.max(0,(live?.goal??practiceRhythmScore(g,g.goal))-left);
   ratio=g.time/songLength;
   status=g.time<g.noteTime(g.notes[0])-350?'첫 노트를 준비해 주세요.':'연주 중';
   const player=g.players[0],score=live?live.scores.find(entry=>entry.id===roomRound.playerId)?.score??0:practiceRhythmScore(g,player.contribution);
   text('labSongName',(g.song.practice?'연습 · ':'')+g.song.title);
   text('labChartName',chartNames[g.settings.difficulty]);
   text('labPlayerScore',num(score));
   text('labBestCombo',player.stats.maxCombo);
  }
  else if(selected==='code'){left=g.teamCandidates.length;right=g.aiCandidates.length;ratio=1-Math.log2(left)/Math.log2(5040);progress='서로 다른 암호를 90초 안에 해독해 주세요.';status=g.players[g.turn].name+'이 추리하는 중';renderCode(g);}
  else if(selected==='racing'){const leader=g.cars.filter(c=>c.id!=='ai').sort((a,b)=>b.progress-a.progress)[0],own=g.cars[0];left=(leader.progress/g.totalDistance*100).toFixed(1)+'%';right=(g.ai.progress/g.totalDistance*100).toFixed(1)+'%';ratio=leader.progress/g.totalDistance;progress='3바퀴 · 인간 한 명이 먼저 완주하면 팀 승리';status=g.time<g.countdown?'출발까지 '+Math.ceil((g.countdown-g.time)/1000)+'초':g.time<g.slowUntil?'펄스 적중 · AI 감속 중':own.offroadDistance>g.track.width/2?'코스를 벗어나 감속 중입니다. R을 누르면 복귀합니다.':'선두 '+g.players[leader.id].name+' · AI보다 먼저 결승선으로';renderRace(g);}
  else{left=(g.fraction()*100).toFixed(1)+'%';right='65%';ratio=g.fraction()/g.target;progress='65% 확보하면 즉시 승리 · 새로 확보한 '+num(total)+'칸';const p=g.players[0];status=g.time<p.stunnedUntil?'선이 끊겼습니다. '+((p.stunnedUntil-g.time)/1000).toFixed(1)+'초 후 재개':'내 미완성 선 '+p.trail.size+'칸 · 보스를 피해 돌아와 주세요.';}
  text('labTeamValue',typeof left==='number'?num(left):left);text('labBossValue',typeof right==='number'?num(right):right);text('labProgressLabel',progress);const progressBar=$('labProgressBar'),damagePercent=Math.max(0,Math.min(100,ratio*100));
  progressBar.style.width=(selected==='rhythm'?100-damagePercent:damagePercent)+'%';
  if(selected==='rhythm'){
   const health=String(Math.round(100-damagePercent)),meter=progressBar.parentElement;
   if(meter.getAttribute('aria-valuenow')!==health)meter.setAttribute('aria-valuenow',health);
  }
  let phase={ready:'READY',running:'LIVE',finished:g.winner==='humans'?'HUMANS WIN':g.winner==='ai'?'BOSS WIN':'DRAW',aborted:'ABORTED'}[g.status];if(g.status==='ready')status=starting&&selected==='rhythm'?song.title+' 음원을 불러오는 중…':'설정을 선택한 뒤 시작해 주세요.';if(g.status==='finished')status=g.winner==='humans'?'인간 팀이 승리했습니다. 공헌 기록을 확인해 주세요.':g.winner==='ai'?'개나리가 승리했습니다. 다음 경기에서 다시 도전해 보세요.':'양쪽 모두 목표를 달성하지 못해 무승부입니다.';if(g.status==='aborted')status='경기를 즉시 종료했습니다. 경기 기록은 저장할 수 있습니다.';if(roomRound){
   const shared=roomRound.snapshot;
   if(roomCountdown()){
    phase='READY';
    status='함께 시작까지 '+Math.ceil(-roomTime()/1000)+'초';
   }else if(shared.status==='finished'||g.status==='finished'){
    phase='RESULT';
    status='';
   }
  }
  if(roomMode){
   const waitingForInput=roomRound&&!roomCountdown()&&audioLoad?.buffer&&audio?.state==='suspended'&&!songSource;
   const notice=roomRound?.error||roomRound?.audioError||(waitingForInput?'연주 키를 누르거나 레인을 터치하면 음악이 이어집니다.':'');
   const showNotice=!!notice&&roomRound.snapshot.status!=='finished'&&isRun;
   $('labStatus').parentElement.dataset.notice=String(showNotice);
   if(showNotice)status=notice;
  }else if(selected==='rhythm'&&!starting&&!isRun&&practiceAudioError)status=practiceAudioError;
  text('labState',phase);text('labStatus',status);text('labMood',isRun?'대결 중':g.status==='ready'?'도전 대기':g.status==='aborted'?'재정비 중':g.winner==='humans'?'보스 격파':'대결 종료');
  const signature=g.seed+':'+g.status;if(seenStatus!==signature){seenStatus=signature;if(g.status==='finished'||g.status==='aborted'){release();stopAudio();const quote=g.status==='aborted'?'도망… 아니, 재정비야? 다음 판 켜. ♡':g.winner==='humans'?'이번엔 제법이었네… 다음에도 그럴 수 있을까? ♡':g.winner==='draw'?'승부는 다음 판으로 미뤄줄게.':'수고했어. 더 연습하고 와도 돼. ♡';text('labQuote',quote);message('개나리',quote);announceGameLine(quote);}}
  const rosterKey=selected+':'+g.seed+':'+JSON.stringify(g.players.map(p=>[p.contribution,p.stats]));if($('labRoster').dataset.signature===rosterKey)return;$('labRoster').dataset.signature=rosterKey;const rows=g.players.slice().sort((a,b)=>b.contribution-a.contribution||a.id-b.id);let rank=0,previous=-1;const frag=document.createDocumentFragment();rows.forEach((p,i)=>{if(p.contribution!==previous)rank=i+1;previous=p.contribution;const row=document.createElement('tr');if(!p.id)row.className='mine';for(const value of [rank,p.name+(p.id===0?' · 나':''),num(selected==='rhythm'&&g.precision?practiceRhythmScore(g,p.contribution):p.contribution),stats(p)]){const td=document.createElement('td');td.textContent=value;row.append(td);}frag.append(row);});$('labRoster').replaceChildren(frag);lastStatus=g.status;
 }
 function label(value,x,y,size=18,color='#ecf0df',align='left'){ctx.fillStyle=color;ctx.font=`600 ${size}px "School Wooju",sans-serif`;ctx.textAlign=align;ctx.fillText(value,x,y);}
 function background(){ctx.fillStyle='#0d1c2c';ctx.fillRect(0,0,960,540);ctx.strokeStyle='#b6d39d0a';ctx.lineWidth=1;for(let x=0;x<960;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,540);ctx.stroke();}for(let y=0;y<540;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(960,y);ctx.stroke();}}
 function circle(x,y,r,fill,stroke){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}}
 function aimDraw(g){for(const t of g.targets){circle(t.x,t.y,t.r,'#c4f37824','#c4f378');circle(t.x,t.y,t.r*.35,'#c4f378');ctx.beginPath();ctx.arc(t.x,t.y,t.r+5,-Math.PI/2,-Math.PI/2+Math.PI*2*(t.expires-g.time)/2600);ctx.strokeStyle='#c4f37866';ctx.lineWidth=2;ctx.stroke();if(g.aiAim?.id===t.id){const q=(g.time-g.aiAim.start)/(g.aiAim.due-g.aiAim.start);circle(t.x,t.y,t.r+21-q*12,null,'#ff9363');ctx.strokeStyle='#ff9363';ctx.beginPath();ctx.moveTo(t.x-50,t.y);ctx.lineTo(t.x-27,t.y);ctx.moveTo(t.x+27,t.y);ctx.lineTo(t.x+50,t.y);ctx.moveTo(t.x,t.y-50);ctx.lineTo(t.x,t.y-27);ctx.moveTo(t.x,t.y+27);ctx.lineTo(t.x,t.y+50);ctx.stroke();}}for(const e of g.effects){ctx.globalAlpha=1-(g.time-e.at)/650;label('+'+e.points,e.x,e.y-18-(g.time-e.at)*.06,22,e.side==='ai'?'#ff9363':'#c4f378','center');ctx.globalAlpha=1;}label('TARGET STEAL / 45 SEC',24,31,12,'#82977b');label('AI 조준 방해 '+g.ai.disrupted+'회',936,31,12,'#ff9363','right');if(g.status==='ready'){for(const [x,y,r]of [[200,180,32],[720,285,28],[420,380,24]]){circle(x,y,r,'#c4f3780c','#c4f37822');circle(x,y,r*.35,'#c4f37833');}}}

 const rhythmCanvas=new ResizeObserver(entries=>{
  if(selected!=='rhythm')return;
  const {width,height}=entries[0].contentRect;
  if(!width||!height)return;
  const scale=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
 });
 rhythmCanvas.observe(canvas);

 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 let shownJudgement,verdictPop;

 function rhythmDraw(g){
  const width=360,laneWidth=width/4,height=width*canvas.height/canvas.width;
  const hitY=height-5,travel=2050*speedRatio/scrollSpeed;
  const {notes:colors,alt,line,hit,noteRadius}=duelView.palette;
  const noteY=at=>hitY-(at-g.time)*hitY/travel;
  ctx.save();
  ctx.scale(canvas.width/width,canvas.width/width);
  ctx.clearRect(0,0,width,height);
  for(let lane=0;lane<4;lane++){
   const x=lane*laneWidth;
   if(lane%2){ctx.fillStyle=alt;ctx.fillRect(x,0,laneWidth,height);}
   if(laneInputs[lane].size||g.holds[0][lane]){
    const glow=ctx.createLinearGradient(0,hitY*.65,0,hitY);
    glow.addColorStop(0,'transparent');glow.addColorStop(1,colors[lane]);
    ctx.globalAlpha=.46;ctx.fillStyle=glow;ctx.fillRect(x,hitY*.65,laneWidth,hitY*.35);
    ctx.globalAlpha=1;
   }
   if(lane){ctx.fillStyle=line;ctx.fillRect(x,0,.75,hitY);}
  }
  if(!reducedMotion.matches&&g.status==='running'){
   for(const {at,lane,holdPhase} of g.feedback){
    if(!holdPhase)continue;
    const complete=holdPhase==='complete';
    const progress=(g.time-at)/(complete?185:130);
    if(progress>=1)continue;
    const x=lane*laneWidth+4,reach=(complete?38:27)*(.5+.5*progress);
    ctx.globalAlpha=(1-progress)*.58;
    ctx.fillStyle=colors[lane];
    ctx.fillRect(x,hitY-reach,laneWidth-8,reach+3);
    ctx.globalAlpha=(1-progress)*.85;
    ctx.fillStyle='#fff';
    ctx.fillRect(x,hitY-reach,laneWidth-8,2);
   }
   ctx.globalAlpha=1;
  }
  function drawNote(note,head,tail,holding=false){
   const x=laneWidth*(note.lane+.5),color=colors[note.lane];
   if(tail!==undefined){
    ctx.fillStyle=color;ctx.globalAlpha=holding ? .82 : .4;
    ctx.fillRect(x-28,tail,56,head-tail);
    ctx.globalAlpha=1;
    if(holding)ctx.fillStyle='#fff';
    ctx.fillRect(x-28,tail,56,4);
    ctx.fillRect(x-1.5,tail,3,head-tail);
   }
   ctx.fillStyle=holding?'#fff':color;
   ctx.beginPath();ctx.roundRect(x-42,head-9,84,18,noteRadius);ctx.fill();
   ctx.fillStyle='#ffffff85';ctx.fillRect(x-36,head-6,72,3);
  }
  for(let i=g.missCursors[0];i<g.notes.length;i++){
   const note=g.notes[i],at=g.noteTime(note);
   if(at-g.time>travel+30)break;
   if(g.judged[0][i]||g.holds[0][note.lane]?.index===i)continue;
   const tail=note.endAt===undefined?undefined:noteY(at+note.endAt-note.at);
   drawNote(note,noteY(at),tail);
  }
  for(const hold of g.holds[0])if(hold)drawNote(g.notes[hold.index],hitY,noteY(hold.until),true);
  ctx.globalAlpha=.46;ctx.fillStyle=hit;ctx.fillRect(0,hitY-2,width,6);
  ctx.globalAlpha=1;
  ctx.fillStyle='#fff';ctx.fillRect(0,hitY,width,1.6);
  ctx.restore();
 }

 function updateRhythmOverlay(g){
  const combo=$('labPlayerCombo').parentElement,fever=$('labFever'),verdict=$('labVerdict'),banner=$('labRhythmBanner');
  const current=g.players[0],multiplier=g.feverMultiplier(),counting=roomCountdown();
  const ended=['finished','aborted'].includes(g.status);
  text('labPlayerCombo',current.stats.combo);
  combo.hidden=counting||ended||!current.stats.combo;
  combo.dataset.fever=String(multiplier>1);
  fever.hidden=multiplier===1;
  if(multiplier>1)text('labFever','FEVER ×'+multiplier);
  const judgement=current.lastJudgement;
  verdict.hidden=counting||ended||!judgement||g.time-judgement.at>480;
  const visibleJudgement=verdict.hidden?null:judgement;
  if(visibleJudgement!==shownJudgement){
   shownJudgement=visibleJudgement;
   verdictPop?.cancel();
   verdictPop=null;
   if(visibleJudgement){
    verdict.dataset.result=judgement.result;
    text('labVerdict',judgement.result.toUpperCase());
    if(!reducedMotion.matches&&g.time-judgement.at<160){
     verdictPop=verdict.animate([
      {transform:'translateY(0) scale(.96)'},
      {transform:'translateY(-4px) scale(1.11)',offset:.3},
      {transform:'translateY(0) scale(1)'}
     ],{duration:155,easing:'ease-out'});
    }
   }
  }
  banner.hidden=!counting&&g.status!=='aborted';
  if(!banner.hidden){
   banner.dataset.countdown=String(!!counting);
   const words=counting?String(Math.ceil(-roomTime()/1000)):'즉시종료';
   text('labRhythmBanner',words);
  }
 }
 function territoryDraw(g){const cell=Math.min(920/g.w,494/g.h),ox=(960-cell*g.w)/2,oy=(540-cell*g.h)/2;for(let y=0;y<g.h;y++)for(let x=0;x<g.w;x++){const owner=g.grid[g.index(x,y)];ctx.fillStyle=owner===-1?'#354a2e':owner?palette[(owner-1)%palette.length]+'63':'#142019';ctx.fillRect(ox+x*cell+1,oy+y*cell+1,cell-1,cell-1);}for(const p of g.players){ctx.fillStyle=palette[p.id];for(const i of p.trail){const x=i%g.w,y=Math.floor(i/g.w);ctx.fillRect(ox+x*cell+cell*.22,oy+y*cell+cell*.22,cell*.56,cell*.56);}const x=ox+(p.x+.5)*cell,y=oy+(p.y+.5)*cell;circle(x,y,cell*.42,p.id===0?'#ecffdc':palette[p.id],'#101812');label(String(p.id+1),x,y+cell*.15,Math.max(8,cell*.43),'#172014','center');if(g.time<p.stunnedUntil)circle(x,y,cell*.65,null,'#ff9363');}const bx=ox+(g.boss.x+.5)*cell,by=oy+(g.boss.y+.5)*cell;circle(bx,by,cell*.68,'#ff936322');circle(bx,by,cell*.4,'#ff9363');ctx.fillStyle='#342014';ctx.fillRect(bx-cell*.2,by-cell*.1,cell*.12,cell*.12);ctx.fillRect(bx+cell*.08,by-cell*.1,cell*.12,cell*.12);}
 function draw(){
  if(selected==='code')return;
  const g=match();
  if(selected==='rhythm'){
   if(roomRound)duelView.animate(roomTime(),g.players[0].lastJudgement);
   updateRhythmOverlay(g);
   rhythmDraw(g);
   return;
  }
  background();
  if(selected==='aim')aimDraw(g);
  else if(selected==='racing')window.ArenaRaceView.draw(ctx,g);
  else territoryDraw(g);
  if(['ready','finished','aborted'].includes(g.status)){
   ctx.fillStyle='#101812bd';
   ctx.fillRect(0,0,canvas.width,canvas.height);
   const banner=g.status==='ready'?meta[selected].title:g.status==='aborted'?'즉시종료':g.winner==='humans'?'HUMANS WIN':g.winner==='ai'?'BOSS WIN':'DRAW';
   label(banner,canvas.width/2,canvas.height/2,39,'#e5f4ff','center');
  }
 }
 function frame(now){if(running())sync();if(now-lastUI>90){renderUI();lastUI=now;}draw();requestAnimationFrame(frame);}choose(selected);requestAnimationFrame(frame);
})();
