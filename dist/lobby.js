import {VIEWER_CHARACTERS,isViewerCharacter,audienceBotPortraits} from './viewer-characters.mjs?v=bot-portraits-1';
import {fpsComparisonLabel,fpsContributionPoints,individualFpsRow} from './fps-kda.mjs?v=fps-award-comparison-1';
import {tetrisRoundCredit} from './tetris-credit.mjs?v=credit-2';
import {releaseHeaders,readRoomResponse,switchRoomRelease} from './match-release.mjs';
(()=>{
'use strict';
const $=id=>document.getElementById(id),entry=$('entry'),room=$('room'),notice=$('roomNotice');
const contributionUi=window.ArenaContributionView.create($('roomContribution'),null,$('roomSkillResult'));
const rhythmFrame=$('roomRhythmGame'),rhythmSongSelect=$('lobbyRhythmSong');
const raceTrackSelect=$('lobbyRaceTrack');
const gameNames={word:'끝말잇기',tetris:'블록 배틀',fps:'FPS',rhythm:'리듬게임',racing:'레이싱',territory:'영역 탈환전'};
const fpsPracticeEntry=new URLSearchParams(location.search).get('practice')==='fps';
const rhythmDifficultyNames={easy:'쉬움',normal:'보통',hard:'어려움',ex:'EX'};
const rhythmSetupDialog=$('rhythmSetupDialog'),rhythmSetupForm=$('rhythmSetupForm');
const rhythmBindings=window.ArenaRhythmControls.mountEditor($('lobbyRhythmBindings'));
const rhythmHitSound=window.ArenaRhythmControls.mountHitSoundEditor($('lobbyRhythmHitSound'));
let savingRhythmSetup=false,savingRhythmSong=false,savingRaceTrack=false;
let session=null,state=null,engine=null,processed=0,lastSnapshotKey='',lastChat='',sending=false,polling=false,lastSnapshot=0,completedAt=0;
let lastRecord=null,recordActions=[];
let rhythmClock=null,visibleRhythmMatch=null;
const rhythmBridge=()=>rhythmFrame.contentWindow?.ArenaRoomRhythm;
const raceScreen=$('roomRaceGame');
let raceView=null,raceMount=null;
function updateRoomRace(next){
 if(next?.game==='racing'&&!document.getElementById('racePlayPreload')){
  const preload=document.createElement('link');
  preload.id='racePlayPreload';preload.rel='modulepreload';preload.href='./race-play.mjs?v=race-recovery-1';
  document.head.append(preload);
 }
 const active=next?.game==='racing'&&next.phase==='playing';
 raceScreen.hidden=!active;
 if(!active){
  raceMount=null;
  raceView?.destroy();
  raceView=null;
  if(raceScreen.firstChild)raceScreen.replaceChildren();
  return;
 }
 if(raceView){raceView.receive(next,session.playerId);return;}
 if(raceMount)return;
 const mount=raceMount={};
 raceScreen.textContent='서킷을 준비하고 있습니다.';
 import('./race-play.mjs?v=race-recovery-1').then(({createRacePlay})=>{
  if(raceMount!==mount)return;
  raceScreen.replaceChildren();
  raceView=createRacePlay(raceScreen,{
   getServerNow:now=>rhythmClock?.code===state?.code?now+rhythmClock.offset:undefined,
   async sendInput(input){
    if(raceMount!==mount)return false;
    if(rehearsalDriver())return true;
    const owner=session,matchId=state.matchId,result=await api('race-input',{...input,matchId});
    if(session!==owner||raceMount!==mount||state?.matchId!==matchId)return false;
    if(result.players)apply(result);
    return true;
   },
   renderRoundControls(container,room){
    if(!container.firstElementChild)container.append(createRoundReady());
    renderRoundReady(room.match.set.round,container.firstElementChild);
   },
   returnToLobby:()=>invoke('return',{matchId:state.matchId,fromResults:state.match?.status==='finished'})
  });
  raceView.receive(state,session.playerId);
 }).catch(()=>{
  if(raceMount!==mount)return;
  raceView?.destroy();raceView=null;
  const message=document.createElement('p'),retry=document.createElement('button');
  message.textContent='서킷을 열지 못했습니다.';
  retry.type='button';retry.textContent='다시 시도';
  retry.onclick=()=>{raceMount=null;updateRoomRace(state);};
  raceScreen.replaceChildren(message,retry);
 });
}
const territoryScreen=$('roomTerritoryGame');
let territoryView=null,territoryMount=null;
function updateRoomTerritory(next){
 const active=next?.phase==='playing'&&next.game==='territory';
 document.body.classList.toggle('territory-playing',active);
 territoryScreen.hidden=!active;
 if(!active){
  territoryMount=null;territoryView?.destroy();territoryView=null;
  if(territoryScreen.firstChild)territoryScreen.replaceChildren();
  return;
 }
 if(territoryView){territoryView.receive(next,session.playerId);return;}
 if(territoryMount)return;
 const mount=territoryMount={};
 territoryScreen.textContent='거점을 준비하고 있습니다.';
 import('./territory-online.mjs?v=ai-team-1').then(({createTerritoryPlay})=>{
  if(territoryMount!==mount)return;
  territoryScreen.replaceChildren();
  territoryView=createTerritoryPlay(territoryScreen,{
   playEvent:playTerritoryEvent,
   getServerNow:now=>rhythmClock?.code===state?.code?now+rhythmClock.offset:undefined,
   async sendInput(input){
    if(territoryMount!==mount)return false;
    const matchId=state.matchId,owner=session;
    const result=await api('territory-input',{...input,matchId});
    if(session!==owner||territoryMount!==mount||state?.matchId!==matchId)return false;
    apply(result);return true;
   },
   returnToLobby:()=>invoke('return',{matchId:state.matchId,fromResults:state.match?.status==='finished'})
  });
  territoryView.receive(state,session.playerId);
 }).catch(()=>{
  if(territoryMount!==mount)return;
  territoryView?.destroy();territoryView=null;
  const retry=node('button','','다시 시도');retry.onclick=()=>{territoryMount=null;updateRoomTerritory(state);};
  territoryScreen.replaceChildren(node('p','','경기판을 열지 못했습니다.'),retry);
 });
}
const showingRhythmResults=()=>state?.game==='rhythm'&&state.phase==='playing'&&state.match?.status==='finished';
function focusRoomRhythm(){
 if(!rhythmFrame.hidden)rhythmBridge()?.focus();
}
function sampleRhythmClock(data,sent){
 if(!Number.isFinite(data.serverTime))return;
 const now=performance.now(),rtt=now-sent;
 if(!rhythmClock||rhythmClock.code!==data.code||rtt<=rhythmClock.rtt||now-rhythmClock.at>15000){
  rhythmClock={code:data.code,rtt,at:now,offset:data.serverTime-(sent+now)/2};
 }
}
function lobbyRhythmTrack(room){
 return room.rhythmSongs?.find(song=>song.id===room.rhythmSongId);
}
function syncRhythmSongSelect(select,songs,songId){
 if(songs.length!==select.options.length||songs.some((song,i)=>select.options[i]?.value!==song.id)){
  select.replaceChildren(...songs.map(({id,title,practice})=>new Option(practice?'연습 · '+title:title,id)));
 }
 if(!savingRhythmSong)select.value=songId;
}
function syncRaceTrackSelect(select,tracks,trackId){
 if(tracks.length!==select.options.length||tracks.some((track,i)=>select.options[i]?.value!==track.id)){
  select.replaceChildren(...tracks.map(({id,name})=>new Option(name,id)));
 }
 if(!savingRaceTrack)select.value=trackId;
}
function updateRoomRhythm(next){
 const active=next?.phase==='playing'&&next.game==='rhythm';
 if(next?.game==='rhythm'&&!rhythmFrame.hasAttribute('src'))rhythmFrame.src='lab.html?game=rhythm&room=1&v=concert-mix-1';
 rhythmFrame.hidden=!active;
 const bridge=rhythmBridge();
 if(!active){
  if(visibleRhythmMatch)bridge?.receive(null);
  visibleRhythmMatch=null;
  if(next?.game==='rhythm')bridge?.selectSong?.(lobbyRhythmTrack(next)?.id??next.rhythmSongId);
  return;
 }
 if(!bridge)return;
 visibleRhythmMatch=next.matchId;
 bridge.receive({
  match:next.match,matchId:next.matchId,playerId:session.playerId,revision:next.revision,
  finalHighlights:Boolean(next.skill?.current&&next.match?.winner),
  serverNow:rhythmClock?.code===next.code?performance.now()+rhythmClock.offset:next.serverTime
 });
 const controls=bridge.roundControls?.();
 if(controls){
  let panel=controls.firstElementChild;
  if(next.roundReadiness&&!panel){panel=createRoundReady();controls.append(panel);}
  if(panel)renderRoundReady(next.roundReadiness?.round??null,panel);
 }
}
rhythmFrame.onload=()=>{
 updateRoomRhythm(state);
 if(state?.game==='rhythm'&&state.phase==='lobby')renderLobby();
};
window.ArenaLobbyRhythm={
 async score(data){
  if(state?.game!=='rhythm'||state.matchId!==data.matchId)throw Error('합주가 종료됐어요.');
  if(rehearsalDriver())return data.sequence;
  const result=await api('rhythm-score',data);
  apply(result);
  return result.match.scoreSeq;
 },
 async returnToLobby(matchId,fromResults=false){
  if(state?.game!=='rhythm'||state.matchId!==matchId)return false;
  if(showingRhythmResults()){
   ArenaAudio.resumePlayback();
   updateMusic();
  }
  return !!(await invoke('return',{matchId,fromResults}));
 }
};
let inputClient=crypto.randomUUID(),inputSequence=0,pendingInputs=[],outgoingInputs=[],inputTimer=null,inputInFlight=false,inputGeneration=0,inputAcks={},latestMatch=null;
let displayedPieceSerial;
function resetInputs(){inputGeneration++;clearTimeout(inputTimer);inputTimer=null;inputInFlight=false;inputClient=crypto.randomUUID();inputSequence=0;pendingInputs=[];outgoingInputs=[];inputAcks={};latestMatch=null;displayedPieceSerial=undefined;}
function queueInput(action){
 const tracksPieces=latestMatch?.tetrisInputVersion===2;
 if(tracksPieces&&!Number.isSafeInteger(displayedPieceSerial))return;
 const item={id:++inputSequence,action,round:latestMatch?.blockSeries?.round};
 if(tracksPieces)item.pieceSerial=displayedPieceSerial;
 pendingInputs.push(item);outgoingInputs.push(item);
 if(latestMatch)updateGame(latestMatch,item);
 if(!inputTimer&&!inputInFlight)inputTimer=setTimeout(flushInputs,20);
}
async function flushInputs(){
 inputTimer=null;if(inputInFlight||!outgoingInputs.length||state?.phase!=='playing'||state.game!=='tetris')return;
 const generation=inputGeneration,clientId=inputClient,batch=outgoingInputs.slice(0,24);
 inputInFlight=true;
 try{
  await api('action',{matchId:state.matchId,clientId,actions:batch});
  if(generation!==inputGeneration)return;
  outgoingInputs.splice(0,batch.length);inputInFlight=false;
 }catch{
  if(generation!==inputGeneration)return;
  inputInFlight=false;report('연결이 느려 조작을 다시 전달하고 있습니다.');
  inputTimer=setTimeout(flushInputs,250);return;
 }
 if(outgoingInputs.length)inputTimer=setTimeout(flushInputs,20);
}
let announcedAudio=0,cancelWordVoice=null;
function createMusicTrack(source){
 const track=new Audio(source);
 track.loop=true;
 BossChat.registerMusic(track);
 return track;
}
const tracks={waiting:createMusicTrack('waiting-bgm.wav'),word:createMusicTrack('word-bgm.wav'),tetris:createMusicTrack('tetris-bgm.wav')};
// The race snapshot's round is the course index, even when the host changes the set order.
const raceCourseMusic=['racing_01','racing_02','racing_03','racing_04','racing_05'];
let playingTrack='';
ArenaAudio.mount($('musicControls'));
function roomMusicTrack(){
 if(!state)return '';
 if(state.game==='tetris'){
  const phase=state.phase==='lobby'?state.blockRoundPhase:(engine??state.match)?.blockSeries?.phase;
  if(phase==='break'||phase==='countdown'||phase==='finished'&&(engine??state.match)?.warmup)return '';
 }
 if(state.phase==='lobby'||showingRhythmResults())return 'waiting';
 if(state.game==='racing'){
  const match=state.match;
  if(match?.status==='countdown'||match?.status==='running')return match.warmup?'racing_practice':raceCourseMusic[match.round]??'';
  if(match?.status==='finished'&&!match.warmup&&!match.set?.nextTrack)return 'waiting';
  return '';
 }
 if(state.game==='territory'&&state.match?.status==='finished')return 'waiting';
 if(state.game==='word'&&(engine?.status||state.match?.status)!=='playing')return '';
 return state.game;
}
function updateMusic(retryPlayback=true){
 const desired=roomMusicTrack();
 if(desired===playingTrack&&!retryPlayback)return;
 if(desired!==playingTrack){
  const previous=tracks[playingTrack];
  if(previous){previous.pause();if(playingTrack!=='waiting')previous.currentTime=0;}
  if(desired.startsWith('racing_')&&!tracks[desired])tracks[desired]=createMusicTrack('audio/'+desired+'.wav');
  playingTrack=desired;
 }
 if(tracks[desired]?.paused)tracks[desired].play().catch(()=>{});
}
document.addEventListener('pointerdown',()=>queueMicrotask(updateMusic));
document.addEventListener('keydown',()=>queueMicrotask(updateMusic));
for(const event of ['keydown','pointerup','click'])document.addEventListener(event,()=>{
 if(state?.game==='rhythm')ArenaAudio.resumePlayback();
});
function playNotes(notes,type='sine'){
 const bus=ArenaAudio.effectsBus();if(!bus)return;
 const {context,output}=bus;
 const start=context.currentTime+.01;
 for(const [frequency,offset,level,decay=.2] of notes){
  const tone=context.createOscillator(),envelope=context.createGain(),at=start+offset;
  tone.type=type;
  tone.frequency.value=frequency;
  envelope.gain.setValueAtTime(0,at);
  envelope.gain.linearRampToValueAtTime(level,at+.008);
  envelope.gain.exponentialRampToValueAtTime(.0001,at+decay);
  tone.connect(envelope);
  envelope.connect(output);
  tone.onended=()=>{tone.disconnect();envelope.disconnect();};
  tone.start(at);
  tone.stop(at+decay+.01);
 }
}
function ringForLobbyArrival(previous,next,self){
 if(previous?.phase!=='lobby'||next.phase!=='lobby'||previous.code!==next.code)return;
 const previousPeople=new Map(previous.players.filter(p=>!p.bot).map(p=>[p.id,p.connectionId]));
 const newcomer=next.players.some(p=>!p.bot&&p.id!==self&&
  (!previousPeople.has(p.id)||previousPeople.get(p.id)!==p.connectionId));
 if(newcomer)playNotes([[784,0,.054],[1047,.075,.036]]);
}
const territoryCues={
 cut:[[220,0,.075,.065]],
 charged:[[392,0,.075,.11],[587,.075,.07,.13]],
 banked:[[523,0,.07,.13],[659,.08,.065,.15],[784,.16,.06,.2]],
 lost:[[349,0,.075,.12],[196,.085,.065,.16]],
 relay:[[659,0,.065,.12],[988,.09,.055,.19]]
};
function playTerritoryEvent(event){
 if(!document.hidden&&territoryCues[event.kind])playNotes(territoryCues[event.kind],'triangle');
}
let mentionProcessing=false,nextMentionAt=0;
try{session=JSON.parse(sessionStorage.getItem('arenaRoomSession')||'null');}catch{}
function saveSession(value){session=value;try{if(value)sessionStorage.setItem('arenaRoomSession',JSON.stringify(value));else sessionStorage.removeItem('arenaRoomSession');}catch{}}
function savedMembership(code){try{return JSON.parse(localStorage.getItem('arenaMembership:'+code)||'null');}catch{return null;}}
function rememberMembership(next){
 if(!next.resumeKey||!session)return;
 const me=next.players.find(p=>p.id===session.playerId);if(!me)return;
 try{localStorage.setItem('arenaMembership:'+next.code,JSON.stringify({resumeKey:next.resumeKey,team:me.team,name:me.name}));}catch{}
}
let chooseTeamCode='';
function updateEntryTeam(){
 const code=$('code').value.trim().toUpperCase(),saved=savedMembership(code);
 const choose=!!code&&code===chooseTeamCode&&!saved;
 $('entryTeams').hidden=!choose;$('entryTeams').disabled=!choose;
 if(saved&&!$('nickname').value)$('nickname').value=saved.name;
 for(const radio of document.querySelectorAll('[name=entryTeam]')){
  radio.disabled=!choose;
  if(!choose)radio.checked=false;
 }
 $('teamEntryNote').textContent=saved?'재입장은 처음 선택한 '+(saved.team==='blue'?'요망':'나리')+' 팀으로만 가능합니다. 빈자리가 생길 때까지 기다려 주세요.':'팀별 동료는 최대 5명입니다. 처음 선택한 팀은 고정되며, 같은 브라우저에서 재입장할 수 있습니다.';
}
$('code').addEventListener('input',updateEntryTeam);
function report(text){if(session)notice.textContent=text;else $('entryNotice').textContent=text;}
const lobbyHeaders={...releaseHeaders,'X-Arena-Tetris':'2'};
const roomViewHeaders=()=>touchWordInput.matches?{...lobbyHeaders,'X-Arena-View':'word-messenger'}:lobbyHeaders;
const rehearsalDriver=()=>state?.localRehearsal&&state.players.some(p=>p.id===session?.playerId&&p.rehearsalDriver);
const reconnectNotice='연결이 끊어졌습니다. 다시 연결하고 있습니다.';
async function api(path,data={}){
 const sent=performance.now();
 const timeout=path==='nari-reply'?45000:path==='rhythm-score'?5000:10000;
 const signal=AbortSignal.timeout(timeout);
 try{
  const response=await fetch('/api/room/'+path,{method:'POST',headers:{'Content-Type':'application/json',...roomViewHeaders()},body:JSON.stringify({code:session?.code||$('code').value,token:session?.token,...data}),signal});
  const body=await readRoomResponse(response);if(!response.ok){if(session&&body.banned)window.ArenaEvent.banned(body);const error=Error(body.error||'요청을 처리하지 못했습니다.');error.status=response.status;error.resetMembership=body.resetMembership;error.chooseTeam=body.chooseTeam;throw error;}sampleRhythmClock(body,sent);return body;
 }catch(error){
  if(signal.aborted||error instanceof TypeError)throw Error(session?reconnectNotice:'서버에 연결하지 못했습니다. 다시 시도해 주세요.');
  throw error;
 }
}
async function invoke(path,data={}){
 const owner=session;
 try{
  const result=await api(path,data);
  if(session!==owner)return null;
  if(result.players)apply(result);
  notice.textContent='';return result;
 }catch(error){if(session===owner)report(error.message);return null;}
}
$('randomCode').onclick=()=>{const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',bytes=crypto.getRandomValues(new Uint8Array(4));$('code').value=[...bytes].map(b=>chars[b%chars.length]).join('');updateEntryTeam();};
if(fpsPracticeEntry){
 $('entryTitle').textContent='FPS 연습 대기실';
 $('practiceEntryHelp').hidden=false;
 $('createRoom').textContent='FPS 연습방 만들기';
 $('createRoom').classList.add('entry-primary','primary');
 $('joinRoom').hidden=true;
 $('entryForm').append($('createRoom'));
 if(!session){
  $('nickname').value='요망';
  $('randomCode').click();
 }
}
async function enter(path,hostSecret,passkey){
 $('entryNotice').textContent='';const code=$('code').value.trim().toUpperCase(),nickname=$('nickname').value.trim();
 if(!code||!nickname){$('entryForm').reportValidity();return;}
 ArenaAudio.resumePlayback();
 const membership=path==='join'?savedMembership(code):null,team=membership?.team||document.querySelector('[name=entryTeam]:checked')?.value;
 try{const result=await api(path,{code,nickname,team,resumeKey:membership?.resumeKey,...(path==='create'?{matchFormat:'alliance',practiceGame:fpsPracticeEntry?'fps':undefined}:{}),...(hostSecret?{hostSecret}:{}),...(passkey||{})});saveSession({code,token:result.token,playerId:result.playerId});nextMentionAt=0;apply(result);poll();}
 catch(error){
  if(path==='create'&&fpsPracticeEntry&&error.status===403&&!hostSecret&&!passkey){
   $('hostSecret').value='';$('passkeyStatus').textContent='';$('hostDialog').showModal();return;
  }
  if(error.chooseTeam){chooseTeamCode=code;updateEntryTeam();}
  if(error.resetMembership){try{localStorage.removeItem('arenaMembership:'+code);}catch{}updateEntryTeam();for(const radio of document.querySelectorAll('[name=entryTeam]'))radio.checked=false;}
  report(error.message);
 }
}
$('entryForm').onsubmit=e=>{e.preventDefault();if(fpsPracticeEntry)$('createRoom').click();else enter('join');};
$('createRoom').onclick=async()=>{
 if(!$('nickname').reportValidity()||!$('code').reportValidity())return;
 if(['localhost','127.0.0.1'].includes(location.hostname)){
  const button=$('createRoom');button.disabled=true;
  try{await enter('create');}finally{button.disabled=false;}
  return;
 }
 $('hostSecret').value='';$('passkeyStatus').textContent='';$('hostDialog').showModal();
};
$('cancelHost').onclick=()=>$('hostDialog').close();
$('hostForm').onsubmit=e=>{e.preventDefault();const key=$('hostSecret').value;$('hostSecret').value='';$('hostDialog').close();void enter('create',key);};
const decode64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const encode64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function credentialJSON(c,registration){const r=c.response;return {id:c.id,rawId:encode64(c.rawId),type:c.type,authenticatorAttachment:c.authenticatorAttachment,clientExtensionResults:c.getClientExtensionResults(),response:registration?{clientDataJSON:encode64(r.clientDataJSON),attestationObject:encode64(r.attestationObject),transports:r.getTransports?.()||[]}:{clientDataJSON:encode64(r.clientDataJSON),authenticatorData:encode64(r.authenticatorData),signature:encode64(r.signature),userHandle:r.userHandle?encode64(r.userHandle):undefined}};}
function binaryOptions(options,registration){const o={...options,challenge:decode64(options.challenge)};if(registration){o.user={...o.user,id:decode64(o.user.id)};o.excludeCredentials=(o.excludeCredentials||[]).map(c=>({...c,id:decode64(c.id)}));}else o.allowCredentials=(o.allowCredentials||[]).map(c=>({...c,id:decode64(c.id)}));return o;}
function passkeyError(e){return e.name==='NotAllowedError'?'인증이 취소되었거나 시간이 지났습니다.':e.message||'패스키를 사용할 수 없습니다.';}
window.ArenaEvent.setPasskey(async()=>{
 if(!window.PublicKeyCredential)throw Error('이 브라우저에서 패스키를 사용할 수 없습니다.');
 const {options,challengeId}=await api('passkey-auth-options');
 try {
  const credential=await navigator.credentials.get({publicKey:binaryOptions(options,false)});
  if(!credential)throw Error('패스키 인증이 취소되었습니다.');
  return {challengeId,credential:credentialJSON(credential,false)};
 } catch(error){throw Error(passkeyError(error));}
});
$('registerPasskey').onclick=async()=>{const key=$('hostSecret').value;if(!key){$('passkeyStatus').textContent='기존 진행자 인증키를 먼저 입력해 주세요.';return;}try{if(!window.PublicKeyCredential)throw Error('이 브라우저에서 패스키를 사용할 수 없습니다.');$('passkeyStatus').textContent='이 기기에서 패스키 등록을 진행해 주세요.';const {options,challengeId}=await api('passkey-register-options',{hostSecret:key});const c=await navigator.credentials.create({publicKey:binaryOptions(options,true)});if(!c)throw Error('패스키 등록이 취소됐습니다.');await api('passkey-register',{hostSecret:key,challengeId,credential:credentialJSON(c,true)});$('passkeyStatus').textContent='패스키를 등록했습니다. 이제 패스키로 대기실을 만들 수 있습니다.';}catch(e){$('passkeyStatus').textContent=passkeyError(e);}finally{$('hostSecret').value='';}};
$('passkeyCreate').onclick=async()=>{try{if(!window.PublicKeyCredential)throw Error('이 브라우저에서 패스키를 사용할 수 없습니다.');$('passkeyStatus').textContent='패스키로 인증해 주세요.';const {options,challengeId}=await api('passkey-auth-options');const c=await navigator.credentials.get({publicKey:binaryOptions(options,false)});if(!c)throw Error('패스키 인증이 취소됐습니다.');$('hostDialog').close();await enter('create',null,{challengeId,credential:credentialJSON(c,false)});}catch(e){$('passkeyStatus').textContent=passkeyError(e);}};
$('leaveRoom').onclick=async e=>{
 if(state?.phase!=='lobby'||e.detail>1)return;
 const button=$('leaveRoom');button.disabled=true;
 try{
  if(!await invoke('leave'))return;
  $('code').value=session.code;
  updateEntryTeam();
  showEntry();
 }finally{button.disabled=false;}
};
$('readyButton').onclick=()=>{
 const me=state.players.find(p=>p.id===session.playerId);
 const next=state.nextRoundEntry;
 if(next){
  if(state.game==='rhythm'&&!next.ready)rhythmBridge()?.prime();
  void invoke('round-join-ready',{matchId:state.matchId,round:next.round,ready:!next.ready});
  return;
 }
 if(state.game==='rhythm'&&!me.ready)rhythmBridge()?.prime();
 invoke('ready',{ready:!me.ready});
};
$('gameSelect').onchange=()=>invoke('game',{game:$('gameSelect').value});
let savingAudienceBots=false;
async function saveAudienceBots(){
 const enabled=$('audienceBots').checked;
 const size=state?.game==='tetris'?Number($('blockAudienceSize').value):undefined;
 savingAudienceBots=true;
 $('blockAudienceSize').disabled=$('audienceBots').disabled=$('startButton').disabled=true;
 try{await invoke('audience-bots',{enabled,size});}
 finally{savingAudienceBots=false;if(state?.phase==='lobby')renderLobby();}
}
$('audienceBots').onchange=saveAudienceBots;
$('blockAudienceSize').onchange=saveAudienceBots;
$('matchFormat').onchange=async()=>{
 const select=$('matchFormat');
 select.disabled=true;
 await invoke('match-format',{format:select.value});
 if(state?.phase==='lobby')renderLobby();
};
$('lobbyFpsWeapon').onchange=()=>invoke('fps-config',{weapon:$('lobbyFpsWeapon').value});
function raceGarageAvailable(){
 if(state?.game!=='racing')return false;
 if(state.phase==='lobby')return state.matchInProgress?
  !!state.nextRoundEntry&&!state.nextRoundEntry.ready&&!state.nextRoundEntry.locked:
  !state.players.some(p=>p.id===session.playerId&&!p.host&&p.ready);
 const ready=state.roundReadiness;
 return !!state.match?.set?.nextTrack&&state.match.status==='finished'&&!!ready&&!ready.started&&!ready.ids.includes(session.playerId);
}
async function openRoomRaceGarage(){
 const owner=session;
 const matchId=state?.matchId;
 const inGarage=()=>owner&&owner===session&&state?.matchId===matchId&&raceGarageAvailable();
 if(!inGarage())return;
 try{
  const {openRaceGarage}=await import('./race-garage.js?v=viewer-roster-12');
  if(!inGarage()||$('raceGarageDialog')?.open)return;
  const me=state.players.find(p=>p.id===session.playerId);
  await openRaceGarage({
   config:state.raceConfig??me.raceConfig,role:me.host?'host':me.kind||'player',team:me.team,
   async onSave(config){
    if(!inGarage())throw Error('경기가 시작되어 차고 설정을 바꿀 수 없습니다.');
    const round=state.roundReadiness?.round??state.nextRoundEntry?.round;
    const result=await api('race-config',round==null?config:{...config,matchId,round});
    if(owner===session)apply(result);
   }
  });
 }catch(error){if(inGarage())report(error.message||'차고를 열지 못했습니다.');}
}
$('openRaceGarage').onclick=openRoomRaceGarage;
rhythmSongSelect.onchange=async()=>{
 if(savingRhythmSong||state?.game!=='rhythm'||state.phase!=='lobby')return;
 savingRhythmSong=true;
 rhythmSongSelect.disabled=$('startButton').disabled=true;
 try{await invoke('rhythm-song',{songId:rhythmSongSelect.value});}
 finally{
  savingRhythmSong=false;
  if(state?.phase==='lobby')renderLobby();
 }
};
raceTrackSelect.onchange=async()=>{
 if(savingRaceTrack||state?.game!=='racing'||state.phase!=='lobby')return;
 savingRaceTrack=true;
 raceTrackSelect.disabled=$('startButton').disabled=true;
 try{await invoke('race-track',{trackId:raceTrackSelect.value});}
 finally{
  savingRaceTrack=false;
  if(state?.phase==='lobby')renderLobby();
 }
};
window.ArenaRhythmSkins.fillSelector($('lobbyRhythmSkin'));
$('openRhythmSetup').onclick=()=>{
 const tuning=rhythmBridge()?.getTuning();
 if(!tuning)return;
 $('lobbyRhythmDifficulty').value=state.rhythmDifficulty??'normal';
 $('lobbyRhythmSpeed').value=tuning.speed.toFixed(1);
 $('lobbyRhythmOffset').value=String(tuning.offsetMs);
 $('lobbyRhythmSkin').value=tuning.skin;
 rhythmBindings.set(tuning.keys);
 rhythmHitSound.set(tuning.hitSound);
 $('rhythmSetupNotice').textContent='';
 rhythmSetupDialog.showModal();
};
$('closeRhythmSetup').onclick=()=>rhythmSetupDialog.close();
$('lobbyAutoSync').onclick=()=>ArenaRhythmCalibration.open({
 keys:rhythmBindings.get(),
 onMeasurementChange:active=>BossChat.setMusicMuted(tracks.waiting,active),
 apply:offset=>{
  $('lobbyRhythmOffset').value=String(offset);
  $('rhythmSetupNotice').textContent='보정값을 입력했습니다. 아래 적용 버튼을 눌러 저장해 주세요.';
 }
});
rhythmSetupDialog.addEventListener('close',()=>ArenaRhythmCalibration.close());
rhythmSetupForm.onsubmit=async event=>{
 event.preventDefault();
 if(savingRhythmSetup||state?.phase!=='lobby'||state.game!=='rhythm')return;
 const bridge=rhythmBridge();
 if(!bridge)return;
 const difficulty=$('lobbyRhythmDifficulty').value;
 const tuning={
  speed:$('lobbyRhythmSpeed').value,offsetMs:$('lobbyRhythmOffset').value,
  keys:rhythmBindings.get(),skin:$('lobbyRhythmSkin').value,hitSound:rhythmHitSound.get()
 };
 if(difficulty!==state.rhythmDifficulty&&!$('lobbyRhythmDifficulty').disabled){
  savingRhythmSetup=true;
  renderLobby();
  const result=await invoke('rhythm-config',{difficulty});
  savingRhythmSetup=false;
  if(state?.phase!=='lobby'||state.game!=='rhythm')return;
  renderLobby();
  if(!result){$('rhythmSetupNotice').textContent=notice.textContent;return;}
 }
 bridge.setTuning(tuning);
 rhythmSetupDialog.close();
};
let vocabularyRequest,preparingWordStart=false;
function loadWordVocabulary(){
 if(ArenaCore.words.length)return Promise.resolve(ArenaCore.words);
 if(!vocabularyRequest){
  vocabularyRequest=(async()=>{
   const response=await fetch('dictionary-words.txt?v=opendict-1',{signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw Error();
   const words=(await response.text()).split(/\r?\n/).filter(word=>word&&!word.startsWith('#'));
   for(const row of ArenaDictionary.basicEntries??[])words.push(row[0]);
   if(words.length!==ArenaDictionary.meta.count)throw Error();
   ArenaCore.words=words;
   return words;
  })().catch(()=>{throw Error('단어 목록을 불러오지 못했습니다.');}).finally(()=>{vocabularyRequest=null;});
 }
 return vocabularyRequest;
}
async function startRhythmSet(){
 const owner=session,songId=state.rhythmSongId,serverVersion=state.rhythmChartVersion,bridge=rhythmBridge();
 if(!bridge||savingRhythmSong)return;
 bridge.prime();
 const clientVersion=bridge.chartVersion??7;
 // Servers before negotiation treat an unknown version as V1. A V1-compatible
 // opening song could then start a single-song practice instead of the full set.
 const canTryLatest=state.eventMode==='official'||songId==='intro'||songId==='outro';
 const version=Math.min(clientVersion,serverVersion??(canTryLatest?8:7));
 const sameSelection=()=>session===owner&&state?.phase==='lobby'&&state.game==='rhythm'&&state.rhythmSongId===songId;
 const start=chartVersion=>api('start',{rhythmChartVersion:chartVersion,rhythmSet:true});
 savingRhythmSong=true;renderLobby();
 try{
  if(serverVersion==null&&version===8&&songId==='intro'){
   // An unset legacy selection displays intro, but V1 would default to sul-dambae.
   const selected=await api('rhythm-song',{songId});
   if(!sameSelection())return;
   apply(selected);
   if(!sameSelection())return;
  }
  let result;
  try{result=await start(version);}
  catch(error){
   const versionRejected=error.status===409&&['새 곡을 연주하려면 새로고침해 주세요.','공식 리듬게임은 새로고침한 뒤 전체 곡으로 시작해 주세요.'].includes(error.message);
   if(serverVersion!=null||version!==8||!versionRejected||!sameSelection())throw error;
   result=await start(7);
  }
  if(session===owner){apply(result);notice.textContent='';}
 }catch(error){if(session===owner)report(error.message);}
 finally{savingRhythmSong=false;if(state?.phase==='lobby')renderLobby();}
}
$('startButton').onclick=async()=>{
 if(state?.game==='word'&&!ArenaCore.words.length){
  if(preparingWordStart)return;
  const owner=session;
  preparingWordStart=true;renderLobby();
  try{await loadWordVocabulary();}
  catch(error){if(session===owner&&state?.game==='word')report(error.message+' 시작을 다시 눌러 주세요.');return;}
  finally{preparingWordStart=false;if(state?.phase==='lobby')renderLobby();}
  if(session!==owner||state?.phase!=='lobby'||state.game!=='word'||$('startButton').disabled)return;
 }
 if(state?.game==='rhythm')await startRhythmSet();
 else await invoke('start',['word','tetris','racing'].includes(state?.game)?{openingWarmup:true}:{});
};
function finishRecord(aborted=false){
 if(!engine)return;
 lastRecord={format:'yomang-multiplayer-v1',game:engine.game,aborted,exportedAt:new Date().toISOString(),result:engine.snapshot(),actions:recordActions};
}
function ensureBlockHost(){
 if(engine||state.game!=='tetris'||state.hostId!==session.playerId)return;
 engine=MultiplayerGames.BlockMatch.restore(state.players,session.playerId,state.match,state.blockCheckpoint,state.matchFormat);
 recordActions=[];processed=state.blockCheckpoint?.processed??0;inputAcks={...state.match?.inputAcks};
 completedAt=0;lastSnapshot=0;lastSnapshotKey='';announcedAudio=engine.audioSequence;
 updateGame(engine.snapshot());
}
let wordHostRequest=null,releaseWordHost=null;
function saveWordProgress(match){
 if(engine?.game!=='word'||!wordHostRequest)return;
 try{
  sessionStorage.setItem('arenaWordHost',JSON.stringify({matchId:wordHostRequest.matchId,match,
   checkpoint:engine.checkpoint(),processed,recordActions}));
 }catch{/* The server still keeps the latest acknowledged turn. */}
}
function stopWordHost(){
 wordHostRequest=null;
 releaseWordHost?.();releaseWordHost=null;
 if(engine?.game==='word')engine=null;
}
function ensureWordHost(matchId){
 if(wordHostRequest?.matchId===matchId)return;
 const request={matchId};
 wordHostRequest=request;
 const active=()=>wordHostRequest===request&&state?.phase==='playing'&&state.matchId===matchId;
 async function run(){
  if(!active())return;
  await loadWordVocabulary();
  if(!active())return;
  const remote=await api('word-resume',{matchId});
  if(!active())return;
  let cached;
  try{cached=JSON.parse(sessionStorage.getItem('arenaWordHost'));}catch{}
  const useCache=cached?.matchId===matchId&&cached.match?.clockAt>=(remote.match?.clockAt??0);
  const {match,checkpoint}=useCache?cached:remote;
  engine=match?.players?MultiplayerGames.WordMatch.restore(remote.players,match,checkpoint):new MultiplayerGames.WordMatch(remote.players,match?.started,remote.matchFormat,match?.warmup===true);
  processed=useCache?cached.processed:(checkpoint?.processed??0);
  recordActions=cached?.matchId===matchId?cached.recordActions:[];
  lastSnapshotKey='';lastSnapshot=0;completedAt=0;
  wordClockKey='';
  updateGame(engine.snapshot());
  await new Promise(resolve=>{releaseWordHost=resolve;});
 }
 const running=navigator.locks?navigator.locks.request('arena-word-'+matchId,{ifAvailable:true},lock=>lock&&run()):run();
 running.catch(error=>{if(active())report(error.message);}).finally(()=>{
  if(wordHostRequest===request)stopWordHost();
 });
}
window.addEventListener('pagehide',()=>{
 if(engine?.game==='word')saveWordProgress(engine.snapshot());
 stopWordHost();
});
window.addEventListener('pageshow',event=>{if(event.persisted)void poll();});
$('saveRecord').onclick=()=>{if(!lastRecord)return;const url=URL.createObjectURL(new Blob([JSON.stringify(lastRecord,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=gameNames[lastRecord.game]+'-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
function isWordFinal(match){
 return match?.game==='word'&&match.roundLimit===7&&match.status==='finished';
}
function renderWordExit(match){
 const button=$('endGame'),final=isWordFinal(match)&&state.hostId===session.playerId;
 button.toggleAttribute('data-word-final',final);
 button.disabled=final&&!isWordFinal(state.match);
 setText(button,final?'모두 대기실로':'즉시종료');
 if(final)$('returnToLobby').hidden=true;
}
$('returnToLobby').onclick=async()=>{
 if(state?.phase!=='playing')return;
 if(state.hostId===session.playerId&&isWordFinal(currentWord)&&!isWordFinal(state.match))return;
 const button=$('returnToLobby');button.disabled=true;
 try{
  const bridge=state.game==='rhythm'&&rhythmBridge();
  if(bridge?.returnToLobby)await bridge.returnToLobby();
  else await invoke('return',{matchId:state.matchId,fromResults:(state.game==='territory'||state.game==='racing'&&state.match?.set&&!state.match.set.nextTrack)&&state.match?.status==='finished'});
 }finally{button.disabled=false;}
};
$('endGame').onclick=()=>$('returnToLobby').click();
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(state.code);$('copyCode').textContent='복사됨';setTimeout(()=>$('copyCode').textContent='복사',1500);}catch{report('입장 코드를 선택해 복사해 주세요.');}};
const fullscreenHelp=$('fullscreenHelp');
function showFullscreenHelp(){
 if(fullscreenHelp.open)return;
 const appleMobile=/iP(?:hone|ad|od)/.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const standalone=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
 $('fullscreenSafariHelp').hidden=!appleMobile||standalone;
 setText($('fullscreenStatus'),standalone
  ?'이미 홈 화면 앱으로 열려 있습니다.'
  :appleMobile?'Safari에서는 기기에 따라 버튼으로 전체 화면으로 전환할 수 없습니다.'
  :'이 브라우저에서 전체 화면으로 전환할 수 없습니다.');
 fullscreenHelp.showModal();
}
$('fullScreen').onclick=async()=>{
 const root=document.documentElement;
 try{
  if(document.fullscreenElement&&document.exitFullscreen)await document.exitFullscreen();
  else if(document.webkitFullscreenElement&&document.webkitExitFullscreen)await document.webkitExitFullscreen();
  else if(root.requestFullscreen&&document.fullscreenEnabled!==false)await root.requestFullscreen();
  else if(root.webkitRequestFullscreen&&document.webkitFullscreenEnabled!==false)await root.webkitRequestFullscreen();
  else {showFullscreenHelp();return;}
  focusRoomRhythm();
 }catch{showFullscreenHelp();}
};
document.addEventListener('webkitfullscreenerror',showFullscreenHelp);
$('workbenchButton').onclick=()=>{location.href='characters.html';};
for(const button of document.querySelectorAll('[data-solo-duel]')){
 button.onclick=()=>{location.href='event.html?game='+button.dataset.soloDuel+'&duel=1';};
}
let chatMode='',chatDrafts={},chatComposing=false,wordComposerTurn=null;
function showEntry(){
 stopWordVoice();
 window.ArenaEvent.setRoom(null,null);saveSession(null);state=null;stopWordHost();engine=null;currentWord=null;resetInputs();
 wordFocusPending=false;chatDrafts={};chatMode='';chatComposing=false;wordComposerTurn=null;
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 $('chatInput').blur();$('chatInput').value='';
 room.hidden=true;entry.hidden=false;
 document.body.classList.remove('playing','word-playing','block-playing','block-results','race-results');
 updateRoomRhythm(null);updateRoomRace(null);updateRoomTerritory(null);updateMusic();scheduleWordViewport();
}
const mobileWordChat=()=>chatMode.endsWith('/word-mobile');
const wordViewport=window.visualViewport;
let wordViewportFrame=0;
function syncWordViewport(){
 wordViewportFrame=0;
 const wordMatch=mobileWordChat()&&document.body.classList.contains('word-playing');
 const touchLobby=touchWordInput.matches&&!document.body.classList.contains('playing');
 const active=(wordMatch||touchLobby)&&!room.hidden;
 // Once the editor loses focus Safari can still report the keyboard-sized viewport.
 // Let CSS size the room immediately, including while the closing animation runs.
 if(!active||document.activeElement!==$('chatInput')||!wordViewport||Math.abs(wordViewport.scale-1)>.01||wordViewport.height<1){
  room.classList.remove('word-messenger-keyboard');
  room.style.removeProperty('--word-messenger-top');
  room.style.removeProperty('--word-messenger-height');
  return;
 }
 const height=Math.floor(wordViewport.height);
 // A fixed room follows the visual viewport within the layout viewport.
 const hiddenHeight=Math.max(0,Math.max(innerHeight,document.documentElement.clientHeight)-height);
 const top=Math.max(0,Math.min(wordViewport.offsetTop,hiddenHeight));
 room.style.setProperty('--word-messenger-top',top+'px');
 room.style.setProperty('--word-messenger-height',height+'px');
 room.classList.toggle('word-messenger-keyboard',wordMatch&&document.activeElement===$('chatInput')&&hiddenHeight>=96);
}
function scheduleWordViewport(){
 if(!wordViewportFrame)wordViewportFrame=requestAnimationFrame(syncWordViewport);
}
wordViewport?.addEventListener('resize',scheduleWordViewport);
wordViewport?.addEventListener('scroll',scheduleWordViewport);
window.addEventListener('resize',scheduleWordViewport);
window.addEventListener('pageshow',scheduleWordViewport);
$('chatInput').addEventListener('focus',scheduleWordViewport);
$('chatInput').addEventListener('blur',()=>{
 chatComposing=false;
 updateWordComposer();
 scheduleWordViewport();
});
const compactLobby=matchMedia('(max-width:700px), (max-width:999px) and (max-height:510px)');
function updateLobbyInfo(){
 const info=$('lobbyInfo'),dialog=$('lobbyInfoDialog');
 if(compactLobby.matches)dialog.prepend(info);
 else {
  if(dialog.open)dialog.close();
  $('lobbyView').insertBefore(info,$('lobbyView').querySelector('.lobby-footer'));
 }
}
compactLobby.addEventListener('change',updateLobbyInfo);
updateLobbyInfo();
$('openLobbyInfo').onclick=()=>$('lobbyInfoDialog').showModal();
function selectLobbyPage(chat){
 if(!chat){
  if(document.activeElement===$('chatInput'))$('chatInput').blur();
  chatComposing=false;
 }
 room.dataset.lobbyPage=chat?'chat':'roster';
 $(chat?'lobbyChatPage':'lobbyRosterPage').checked=true;
 if(chat)$('messages').scrollTop=$('messages').scrollHeight;
 scheduleWordViewport();
}
$('lobbyChatPage').addEventListener('change',()=>selectLobbyPage(true));
$('lobbyRosterPage').addEventListener('change',()=>selectLobbyPage(false));
let wordTouchStartY=0,wordTouchY=0;
room.addEventListener('touchstart',e=>{
 if(e.touches.length===1)wordTouchStartY=wordTouchY=e.touches[0].clientY;
},{passive:true});
room.addEventListener('touchmove',e=>{
 if(!room.classList.contains('word-messenger-keyboard')||e.touches.length!==1||!e.cancelable)return;
 const y=e.touches[0].clientY,delta=y-wordTouchY;
 wordTouchY=y;
 // Let a slightly moving finger finish tapping a control above the keyboard.
 if(!delta||e.target.closest('input,select')||(e.target.closest('button')&&Math.abs(y-wordTouchStartY)<8))return;
 const list=$('messages');
 const atEdge=delta>0?list.scrollTop<=0:list.scrollHeight-list.clientHeight-list.scrollTop<=1;
 if(!list.contains(e.target)||atEdge)e.preventDefault();
},{passive:false});
let followWordMessages=true;
const nearMessageEnd=list=>list.scrollHeight-list.scrollTop-list.clientHeight<48;
$('messages').addEventListener('scroll',e=>{
 if(mobileWordChat())followWordMessages=nearMessageEnd(e.currentTarget);
 },{passive:true});
new ResizeObserver(()=>{
 if(mobileWordChat()&&followWordMessages)$('messages').scrollTop=$('messages').scrollHeight;
}).observe($('messages'));
$('chatInput').addEventListener('compositionstart',()=>{chatComposing=true;});
$('chatInput').addEventListener('compositionend',()=>{chatComposing=false;updateWordComposer();});
function setChatMode(inWord){
 const mobile=inWord&&touchWordInput.matches;
 const mode=state.code+(mobile?'/word-mobile':inWord?'/word':'/lobby');
 if(chatMode===mode)return;
 const input=$('chatInput');
 if(chatMode&&wordComposerTurn===null)chatDrafts[chatMode]=input.value;
 if(document.activeElement===input)input.blur();
 chatComposing=false;
 wordComposerTurn=null;
 chatMode=mode;input.value=chatDrafts[mode]||'';
 if(!inWord)selectLobbyPage(false);
 scheduleWordViewport();
 if(inWord)wordClockKey='';
 $('lobbyChatHint').hidden=inWord;
 if(mobile){
  // Starting from the lobby footer can leave the document scrolled on iOS.
  if(window.scrollY)window.scrollTo(0,0);
  updateWordComposer();
 }
 else{
  delete $('chatPanel').dataset.wordInput;
  input.maxLength=200;
  input.setAttribute('aria-label','대화 입력');
  setText($('chatSubmit'),'전송');
  input.placeholder=inWord?'메시지 입력 · @로 개나리 부르기':'대화를 입력해 주세요';
 }
}
function updateWordComposer(){
 if(!mobileWordChat()||chatComposing)return;
 const input=$('chatInput');
 const canAnswer=state?.phase==='playing'&&currentWord?.status==='playing'&&
  currentWord.turnId===session?.playerId&&$('wordAnswer')?.getAttribute('aria-disabled')==='false';
 const turn=canAnswer?currentWord.deadline:null;
 if(turn!==wordComposerTurn){
  // Out-of-turn chat drafts stay private until chat mode resumes.
  if(wordComposerTurn===null)chatDrafts[chatMode]=input.value;
  input.value=canAnswer?'':chatDrafts[chatMode]||'';
  wordComposerTurn=turn;
 }
 const kind=canAnswer?'answer':'chat',chat=$('chatPanel');
 if(chat.dataset.wordInput===kind)return;
 chat.dataset.wordInput=kind;
 input.maxLength=canAnswer?100:200;
 input.placeholder=canAnswer?'이어갈 단어를 입력해 주세요':'메시지 입력 · @로 개나리 부르기';
 input.setAttribute('aria-label',canAnswer?'답안 입력':'채팅 입력');
}
$('chatForm').onkeydown=e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault();};
$('chatSubmit').addEventListener('pointerdown',e=>{
 if(mobileWordChat()&&e.pointerType==='touch'&&document.activeElement===$('chatInput'))e.preventDefault();
});
$('chatForm').onsubmit=async e=>{
 e.preventDefault();
 if(chatComposing)return;
 const input=$('chatInput'),mode=chatMode,turn=wordComposerTurn,mobile=mobileWordChat();
 if(mobile){
  updateWordComposer();
  if(turn!==wordComposerTurn)return;
 }
 const draft=input.value,text=draft.trim();
 if(!text)return;
 if(mobile&&document.activeElement!==input)input.focus({preventScroll:true});
 if(mobile&&turn!==null){
  input.value='';
  if(!await sendAction(text)&&chatMode===mode&&wordComposerTurn===turn&&!input.value)input.value=draft;
  return;
 }
 const result=await invoke('chat',{text});
 if(!result||chatMode!==mode)return;
 if(mobile&&wordComposerTurn!==null){
  if(chatDrafts[mode]===draft)chatDrafts[mode]='';
 }else if(input.value===draft){
  input.value='';
  if(wordFocusPending&&compactWordChat.matches&&document.activeElement===input)setWordChat(false);
  if(wordFocusPending)focusWordAnswer();
 }
};
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
const announce=BossChat.mount({form:$('bossForm'),input:$('bossInput'),voiceToggle:$('nariVoiceEnabled'),user:()=>{},boss:text=>{if(state?.phase==='lobby')void invoke('boss-reply',{text});},context:()=>state?.phase==='playing'?'경기 중':'대기실',fallback:()=>'흐음, 지금은 생각이 안 나네. 다시 물어봐.'});
function stopWordVoice(){
 cancelWordVoice?.();
 cancelWordVoice=null;
}
function playWordVoice(){
 const match=currentWord;
 if(!match || match.status==='playing')return;
 const clip=WordCommentary.recordingFor(match.nariLine);
 if(!clip)return;
 const matchId=state.matchId;
 const isCurrent=()=>state?.phase==='playing'&&state.matchId===matchId&&
  currentWord?.round===match.round&&currentWord.status===match.status;
 stopWordVoice();
 cancelWordVoice=announce(match.nariLine,isCurrent,false,null,clip);
}
$('openMusic').onclick=()=>$('musicDialog').showModal();
$('closeMusic').onclick=()=>$('musicDialog').close();
const definitionParts=new Map();
function loadDefinitionPart(number){
 if(!definitionParts.has(number)){
  const script=document.createElement('script');
  script.src='dictionary-part-'+String(number).padStart(2,'0')+'.js?v=opendict-1';
  const request=new Promise((resolve,reject)=>{
   script.onload=resolve;
   script.onerror=()=>reject(Error('사전 뜻풀이를 불러오지 못했습니다.'));
   document.head.append(script);
  }).catch(error=>{definitionParts.delete(number);throw error;}).finally(()=>script.remove());
  definitionParts.set(number,request);
 }
 return definitionParts.get(number);
}
$('openDictionary').onclick=()=>{
 $('dictionarySearch').value='';$('dictionaryDialog').showModal();showDictionaryResults();$('dictionarySearch').focus();
};
$('closeDictionary').onclick=()=>$('dictionaryDialog').close();
$('openWordRanking').onclick=()=>{
 const ranking=$('wordRanking');
 if(!ranking||ranking.hidden)return;
 const copy=ranking.cloneNode(true);copy.removeAttribute('id');
 $('wordRankingDialogContent').replaceChildren(copy);
 $('wordRankingDialog').showModal();
 $('wordRankingDialog').scrollTop=0;
};
let dictionarySearchId=0;
async function showDictionaryResults(){
 const id=++dictionarySearchId;
 const query=$('dictionarySearch').value.trim().normalize('NFC'),results=$('dictionaryResults');results.replaceChildren();
 $('retryDictionary').hidden=true;
 if(!query){$('dictionaryCount').textContent='단어를 검색해 주세요.';return;}
 $('dictionaryCount').textContent='사전을 불러오는 중입니다.';
 try{
  const words=await loadWordVocabulary();
  if(id!==dictionarySearchId||!$('dictionaryDialog').open)return;
  const matches=[];
  let count=0;
  for(let i=0;i<words.length;i++){
   if(!words[i].startsWith(query))continue;
   count++;
   if(words[i]===query)matches.unshift(i);
   else if(matches.length<60)matches.push(i);
  }
  const indices=matches.slice(0,60),shown=indices.map(index=>words[index]);
  const baseCount=ArenaDictionary.meta.baseCount??ArenaDictionary.meta.count;
  const parts=new Set(indices.filter(index=>index<baseCount).map(index=>1+Math.floor(index/25000)));
  await Promise.all(Array.from(parts,loadDefinitionPart));
  if(id!==dictionarySearchId||!$('dictionaryDialog').open)return;
  const wanted=new Set(shown),definitions=new Map();
  for(const row of ArenaDictionary.entries)if(wanted.has(row[0]))definitions.set(row[0],row);
  for(const row of ArenaDictionary.basicEntries??[])if(wanted.has(row[0]))definitions.set(row[0],row);
  $('dictionaryCount').textContent='검색 '+count.toLocaleString()+'개'+(count>60?' · 앞 60개 표시':'');
  for(const word of shown){
   const row=definitions.get(word),card=node('article');
   card.append(node('strong','',word),node('p','',row?.[2]||''));
   if(row?.[5]==='opendict'||row?.[5]==='krdict'){
    const basic=row[5]==='krdict';
    const source=node('a','',basic?'한국어기초사전':'우리말샘');
    source.href=(basic?'https://krdict.korean.go.kr/kor/dicSearch/SearchView?ParaWordNo=':'https://opendict.korean.go.kr/dictionary/view?sense_no=')+encodeURIComponent(row[3]);
    source.target='_blank';source.rel='noopener';card.append(source);
   }
   results.append(card);
  }
 }catch(error){
  if(id!==dictionarySearchId||!$('dictionaryDialog').open)return;
  $('dictionaryCount').textContent=error.message+' 다시 시도해 주세요.';$('retryDictionary').hidden=false;
 }
}
$('dictionarySearch').oninput=$('retryDictionary').onclick=showDictionaryResults;
let botPortraits=new Map();
function viewerPortrait(player){
 const botCharacter=botPortraits.get(player.id);
 if(botCharacter)return botCharacter;
 const choice=player.raceConfig?.character;
 if(player.host||player.bot)return 'default';
 if(isViewerCharacter(choice))return choice;
 // Running rehearsals created before browser stand-ins picked characters still
 // have two named seats with no portrait. Use the remaining faces in seat order.
 if(state?.localRehearsal&&player.rehearsalDriver){
  const used=new Set(state.players.map(p=>p.raceConfig?.character||botPortraits.get(p.id)));
  const missing=state.players.filter(p=>!p.host&&p.rehearsalDriver&&!isViewerCharacter(p.raceConfig?.character));
  const seat=missing.findIndex(p=>p.id===player.id);
  return [...botPortraits.values()].filter(id=>!used.has(id))[seat]??'default';
 }
 return 'default';
}
function playerFace(player,className='word-turn-face'){
 const face=node('span',className);
 face.setAttribute('aria-hidden','true');
 const character=viewerPortrait(player);
 if(player.host||player.kind==='boss')face.classList.add(player.host?'portrait-yomang':'portrait-nari');
 else if(character!=='default'){
  const portrait=document.createElement('img'),src='portraits/'+character;
  portrait.alt='';portrait.src=src+'.png?v=face-close-1';
  portrait.srcset=src+'@2x.png?v=face-close-1 2x';
  face.append(portrait);
 }else if(player.bot){
  face.classList.add('word-turn-bot');
  face.textContent='봇';
 }else face.textContent=player.name.slice(0,1);
 return face;
}
function renderPlayer(p,me,row){
 if(!row){
  row=node('div','player');
  row.dataset.playerId=p.id;
  const info=node('div','player-info');info.append(node('div','player-name'),node('small'));
  const avatar=node('span','avatar');
  avatar.append(node('span'));
  row.append(avatar,info);
 }
 const boss=p.kind==='boss',[avatar,info]=row.children;
 const remove=row.querySelector('button');
 if(p.vacant){
  row.classList.add('vacant');
  avatar.hidden=true;info.lastElementChild.hidden=true;
  setText(info.firstElementChild,'빈자리');
  return row;
 }
 row.classList.toggle('self',p.id===me.id);
 row.classList.toggle('filler',p.bot&&!boss);
 avatar.classList.toggle('portrait-nari',boss);
 avatar.classList.toggle('portrait-yomang',p.host);
 const choice=viewerPortrait(p);
 avatar.dataset.character=choice;
 setText(avatar.firstElementChild,boss||p.host||choice!=='default'?'':p.bot?'봇':p.name.slice(0,1));
 setText(info.firstElementChild,p.name);
 const alliance=state.matchFormat==='alliance';
 const detail=p.host?(alliance?'부역자':'팀장'):boss?(alliance?'주인':'팀장'):p.bot?'자동 참가':p.inLobby?'대기실':p.ready?'준비 완료':'준비 전';
 const rotation=state.fpsAudienceIds&&p.team==='red'?(state.fpsAudienceIds.includes(p.id)?'이번 출전':'교대 대기'):'';
 setText(info.lastElementChild,rotation?(rotation==='교대 대기'?rotation:rotation+' · '+detail):detail);
 if(me.host&&!state.matchInProgress&&!p.host&&!p.bot){
  if(!remove){
   const button=node('button','','내보내기');
   button.onclick=()=>invoke('kick',{playerId:p.id});
   row.append(button);
  }
 }else remove?.remove();
 if(p.id===me.id&&!p.host&&!p.bot){
  let select=row.querySelector('.viewer-character');
  if(!select){
   select=node('select','viewer-character');
   select.setAttribute('aria-label','내 캐릭터');
   select.append(new Option('기본 외형','default'));
   for(const [id,label] of Object.entries(VIEWER_CHARACTERS))select.append(new Option(label,id));
   select.onchange=async()=>{
    select.disabled=true;
    select.dataset.saving='true';
    await invoke('character',{character:select.value});
    delete select.dataset.saving;
    if(state?.phase==='lobby'&&row.isConnected)renderLobby();
   };
   avatar.append(select);
  }
  if(!select.dataset.saving)select.value=choice;
  select.disabled=!!select.dataset.saving||p.ready||!!state.matchInProgress;
  select.title=select.disabled?'준비 전 대기실에서 캐릭터를 바꿀 수 있습니다.':'내 캐릭터 변경';
 }
 return row;
}
function markWordEdges(field,word){
 const letters=Array.from(word);
 if(!letters.length)return;
 field.append(node('mark','chain-first',letters[0]));
 if(letters.length>1)field.append(letters.slice(1,-1).join(''),node('mark','chain-last',letters.at(-1)));
}
function chatRender(){
 let messages=state.phase==='playing'&&state.game==='word'
  ?state.messages.filter(m=>m.sender!=='boss'||m.kind==='reply')
  :state.messages;
 const mobile=mobileWordChat(),inWord=state.phase==='playing'&&state.game==='word';
 const context=state.code+(inWord?'/'+state.matchId:'/chat');
 if(inWord&&currentWord){
  const openers=currentWord.roundOpeners??(currentWord.status==='playing'&&!currentWord.last?[{
   round:currentWord.round,playerId:currentWord.turnId,letter:currentWord.letter,at:currentWord.deadline-currentWord.budget*1000
  }]:[]);
  const reminders=openers.filter(opener=>opener.playerId===session.playerId).map(opener=>{
   const letters=ArenaCore.initials(opener.letter).map(ch=>'‘'+ch+'’').join(' 또는 ');
   const startText=(currentWord.warmup?'연습 라운드':opener.round+'라운드')+' 첫 차례입니다. 시작 글자는 ';
   return {id:'opener-'+opener.round,name:'경기 안내',kind:'round-opener',at:opener.at,
    startLetters:letters,startText,text:startText+letters+'입니다.'};
  });
  messages=[...messages,...reminders];
 }
 if(mobile&&currentWord){
  const match=currentWord;
  const last=match.players.find(p=>p.id===match.lastActor);
  const submissions=match.submissions??(match.last?[{id:'legacy-'+match.round+'-'+match.last,playerId:match.lastActor,
   name:match.lastActor==='boss'?'개나리':last?.name||'참가자',boss:match.lastActor==='boss',word:match.last,at:match.clockAt}]:[]);
  messages=[...messages,...submissions.map(answer=>({
   id:'answer-'+answer.id,sender:answer.boss?'boss':answer.playerId,name:answer.name,
   text:answer.word,kind:answer.reason?'rejected':'answer',reason:answer.reason,at:answer.at,
   character:viewerPortrait(state.players.find(p=>p.id===answer.playerId)??{id:answer.playerId})
  }))];
  messages.push(...(match.roundReactions??[]).map(({round,text,at})=>({
   id:'nari-round-'+round,sender:'boss',name:'개나리',kind:'reply',text,at
  })));
 }
 if(inWord)messages.sort((a,b)=>a.at-b.at);
 const signature=context+JSON.stringify(messages);if(signature===lastChat)return;lastChat=signature;
 const latest=messages.at(-1);$('wordChatPreview').textContent=latest?latest.name+' · '+latest.text:'';
 const list=$('messages'),scroll=list.scrollTop;
 const follow=!mobile||list.dataset.context!==context||followWordMessages||
  (latest?.sender===session.playerId&&latest.id!==list.lastElementChild?.dataset.id);
 if(mobile)followWordMessages=follow;
 list.dataset.context=context;
 list.replaceChildren();
 for(const message of messages){
  if(message.kind==='round-opener'){
   const row=node('div','message word-round-opener');
   const text=node('p');
   text.append(message.startText,node('mark','chain-first',message.startLetters),'입니다.');
   row.append(text);
   row.dataset.id=message.id;
   list.append(row);continue;
  }
  const word=message.kind==='answer'||message.kind==='rejected';
  const own=message.sender===session.playerId;
  const row=node('div','message'+(own?' mine':'')+(word?' word-submission':'')),bubble=node('div','bubble'),avatar=message.sender==='boss'?document.createElement('img'):node('span','avatar',message.name.slice(0,1));
  row.dataset.id=message.id;
  if(message.sender==='boss'){avatar.src='nari-2026.png';avatar.alt='';}
  else if(isViewerCharacter(message.character)){avatar.textContent='';avatar.dataset.character=message.character;}
  const tag=word?(message.kind==='rejected'?' · 오답':' · 답안'):'';
  const text=node('p');
  if(message.kind==='answer')markWordEdges(text,message.text);
  else text.textContent=message.text;
  bubble.append(node('strong','',message.name+tag+(message.toNari?' → 개나리':'')),text);
  if(message.reason)bubble.append(node('small','word-submission-reason',message.reason));
  row.append(avatar,bubble);list.append(row);
 }
 list.scrollTop=follow?list.scrollHeight:scroll;
}
function renderRoomCode(){
 const code=$('roomCode');
 if(code.textContent!==state.code){
  code.textContent=state.code;
  const width=[...state.code].reduce((em,character)=>em+(/[A-Z0-9]/.test(character) ? .62 : 1.02),0);
  code.parentElement.style.setProperty('--room-code-em',width);
 }
}
function lobbyTeamSeats(players,team,alliance){
 if(!alliance||team!=='red')return players;
 const bySeat=new Map(players.map(player=>[player.seat,player]));
 return Array.from({length:10},(_,index)=>{
  const seat='red-'+index;
  return bySeat.get(seat)??{id:'vacant-'+seat,seat,vacant:true};
 });
}
function renderLobby(){
 const me=state.players.find(p=>p.id===session.playerId);if(!me)return;
 const duel=state.matchFormat==='duel',alliance=state.matchFormat==='alliance',territory=state.game==='territory';
 const roster=duel?state.players.filter(p=>p.host||p.kind==='boss'):state.players;
 const fpsRotation=state.game==='fps'&&alliance;
 const nextRound=state.nextRoundEntry;
 const nextRoundNumber=nextRound?.scoredRound??nextRound?.round;
 const entrants=fpsRotation?roster.filter(p=>p.team==='blue'||state.fpsAudienceIds?.includes(p.id)):roster;
 const needsReady=entrants.some(p=>!p.bot&&!p.host&&!p.ready);
 room.dataset.matchFormat=state.matchFormat||'teams';
 $('hostTools').hidden=!me.host;
 const racing=state.game==='racing';
 $('openRaceGarage').hidden=!racing;
 $('openRaceGarage').disabled=!raceGarageAvailable();
 const rhythm=state.game==='rhythm',difficulty=state.rhythmDifficulty??'normal';
 const songs=state.rhythmSongs??[];
 const track=lobbyRhythmTrack(state);
 const trackText=track?(track.practice?'연습 · ':'')+track.title:'';
 const courses=state.raceTracks??[];
 const selection=racing?courses.find(course=>course.id===state.raceTrackId)?.name:trackText;
 const audienceCount=roster.filter(p=>p.team==='red'&&!p.bot).length;
 const practiceBots=alliance?roster.filter(p=>p.kind==='audience-bot').length:0;
 const blocks=state.game==='tetris';
 $('audienceBotOption').hidden=!alliance||!me.host;
 $('audienceBots').disabled=!alliance||!me.host||state.matchInProgress||savingAudienceBots;
 if(!savingAudienceBots)$('audienceBots').checked=!!state.fillAudienceBots;
 $('blockAudienceOption').hidden=!alliance||!me.host||!blocks||(!state.fillAudienceBots&&!savingAudienceBots);
 $('blockAudienceSize').disabled=state.matchInProgress||savingAudienceBots;
 if(!savingAudienceBots)$('blockAudienceSize').value=state.blockAudienceSize??10;
 $('gameChoice').hidden=!me.host;
 setText($('blueTeamTitle'),alliance?'AI 팀':'요망 팀');setText($('redTeamTitle'),alliance?'시청자 팀':'나리 팀');
 setText($('guestGame'),me.host?'':gameNames[state.game]+(selection?' · '+selection:'')+(alliance?' · AI 팀 vs 시청자 팀':duel?' · 요망 vs 나리':''));
 $('matchFormat').querySelector('[value="alliance"]').disabled=!territory&&!rhythm&&!blocks&&!racing&&state.game!=='word'&&state.game!=='fps';
 $('matchFormat').value=state.matchFormat||'teams';$('matchFormat').disabled=state.matchInProgress||territory;
 $('gameSelect').value=state.game;$('gameSelect').disabled=state.matchInProgress||savingRhythmSong;$('fpsWeaponChoice').hidden=state.game!=='fps'||alliance;$('lobbyFpsWeapon').value=state.fpsConfig?.weapon||'studio';
 $('rhythmSongChoice').hidden=!rhythm||!songs.length||state.matchInProgress;
 $('raceTrackChoice').hidden=!racing||!courses.length;
 if(racing){
  syncRaceTrackSelect(raceTrackSelect,courses,state.raceTrackId);
  raceTrackSelect.disabled=savingRaceTrack||state.matchInProgress;
 }
 if(rhythm&&!state.matchInProgress){
  syncRhythmSongSelect(rhythmSongSelect,songs,state.rhythmSongId);
  rhythmSongSelect.disabled=savingRhythmSong||state.matchInProgress;
 }
 const setup=$('openRhythmSetup');
 setup.hidden=!rhythm;
 setup.disabled=!rhythmBridge()||state.matchInProgress&&(!nextRound||nextRound.ready||nextRound.locked);
 setText(setup,'내 연주 설정 · '+rhythmDifficultyNames[difficulty]);
 $('lobbyRhythmDifficulty').disabled=savingRhythmSetup||(!me.host&&me.ready);
 $('saveRhythmSetup').disabled=savingRhythmSetup;
 setText($('rhythmDifficultyStatus'),!me.host&&me.ready?'난이도를 바꾸려면 준비를 취소해 주세요.':'');
 if(!rhythm&&rhythmSetupDialog.open)rhythmSetupDialog.close();
 const blockRounds=(state.supportsOpeningWarmup?'연습 한 판 뒤 본 경기 5라운드를 진행합니다. ':'본 경기 5라운드를 진행합니다. ')+'한 팀이 전멸하면 라운드가 끝납니다. 모든 참가자가 준비하면 진행자가 다음 라운드를 시작합니다. 본 경기에서 더 많이 이긴 팀이 승리합니다.';
 const raceRounds=(state.supportsOpeningWarmup?'피트 연습장에서 한 바퀴 연습한 뒤, ':'')+'본 경기 5개 코스를 각각 세 바퀴씩 달립니다. ';
 const allianceHelp={
  fps:'시청자 팀은 2명씩 교대로 출전합니다. '+(practiceBots&&state.eventMode!=='official'&&state.fillAudienceBots?'현재 편성은 '+Math.ceil((audienceCount+practiceBots)/2)+'라운드이며 한 라운드는 3분입니다. 진행자는 라운드 점수판에서 모의 기여도를 확인하고 다음 라운드로 넘어갑니다.':'한 라운드는 3분이며 홀수로 남는 자리는 봇이 채웁니다. 관전 중에는 시청자 팀 선수의 시점을 선택할 수 있습니다.')+' 모든 라운드의 킬 수를 합산해 승리 팀을 정합니다.',
  racing:raceRounds+'선두 완주 10초 뒤에 경기가 끝나며, 모두 완주하면 바로 끝납니다. 팀 점수는 순위 점수의 평균입니다. 개인 기여도는 본 경기 코스별 첫 기록으로 최대 20점이며, 미완주 시 마감까지 달린 거리와 시간으로 계산합니다. 차량이 많으면 미사일·캐논이 덜 나옵니다. Ctrl로 아이템을 사용하고 Tab으로 교체해 주세요. 조준할 때는 Ctrl을 눌렀다 놓아 주세요.',
  tetris:'3초마다 시작 인원으로 나눈 팀 공격을 비교합니다. 겹친 공격의 절반을 상쇄한 뒤 남은 줄을 보냅니다. '+blockRounds,
  word:(state.supportsOpeningWarmup?'연습 한 판을 마치면 본 경기 7라운드가 시작됩니다. 점수와 기여도는 본 경기부터 쌓입니다. ':'7라운드 동안 진행합니다. ')+'두 팀이 번갈아 답하며, 시청자 차례는 앞서 차례를 적게 받은 분부터 돌아갑니다. 차례가 없던 라운드는 경기 종료 시 직접 플레이한 라운드의 평균 기여도로 정산합니다. 모두 준비하면 진행자가 다음 라운드를 시작합니다.',
  rhythm:'곡마다 팀 평균 점수로 승부합니다. 참가자가 모두 준비하면 진행자가 다음 곡을 시작합니다.',
  territory:'시청자 팀은 A와 B를 선으로 감싼 뒤 자기 땅으로 돌아와 두 중계기를 켜세요. 요망은 상대 선을 끊어 얻은 에너지를 기지에 두 번 가져오면 승리합니다.'
 }[state.game];
 const rhythmHelp=rhythm&&songs.some(song=>song.practice)&&!state.matchInProgress?'인트로는 선택 연습곡입니다. 정규 '+songs.filter(song=>!song.practice).length+'곡은 한 번씩 연주합니다. ':'';
 setText($('rosterHelp'),rhythmHelp+(alliance?allianceHelp:blocks?blockRounds:racing?raceRounds+'선두가 완주한 뒤 10초 안에 도착해야 순위 점수를 받습니다. Ctrl로 아이템을 사용하고 Tab으로 순서를 바꾸세요. 조준 아이템은 Ctrl로 락온한 뒤 키를 놓아 사용하세요.':duel?'요망과 나리만 경기합니다. 다른 참가자는 대기실에서 다음 팀전을 기다릴 수 있습니다.':rhythm?'두 팀이 같은 곡을 연주합니다. 빈자리는 봇이 채우고, 곡이 끝나면 점수가 높은 팀이 승리합니다.':'빈자리는 봇이 채웁니다. 경기 중에 입장하면 해당 자리의 진행 상태를 이어받습니다.'));
 for(const team of ['blue','red']){
  const list=$(team+'Players'),players=roster.filter(p=>p.team===team);
  const seats=lobbyTeamSeats(players,team,alliance);
  const rows=new Map(Array.from(list.children,row=>[row.dataset.playerId,row]));
  const activeIds=new Set(seats.map(p=>p.id));
  // Keep existing rows in place so scroll anchoring and focus survive room polls.
  for(const [id,row] of rows)if(!activeIds.has(id))row.remove();
  for(const [index,player] of seats.entries()){
   const row=renderPlayer(player,me,rows.get(player.id));
   if(row!==list.children[index])list.insertBefore(row,list.children[index]??null);
  }
  const humans=players.filter(p=>!p.bot&&!p.host).length;
  const reserved=state.reservedViewerCount||0;
  const audienceLabel=(practiceBots?'시청자 '+humans+' · 봇 '+practiceBots:(humans+reserved)+' / 10명')+(reserved?' · 재접속 대기 '+reserved+'명':'');
  setText($(team+'SeatCount'),alliance?(team==='blue'?'':audienceLabel):duel?'':'동료 '+humans+' / 5 · 봇 '+(5-humans));
 }
 $('readyButton').hidden=me.host||duel||state.matchInProgress&&!nextRound||(fpsRotation&&!state.fpsAudienceIds?.includes(me.id));
 setText($('readyButton'),nextRound?(nextRound.ready?'준비 취소':nextRoundNumber+'라운드 준비'):me.ready?'준비 취소':'준비');
 const loadingRhythm=rhythm&&!rhythmBridge();
 $('readyButton').disabled=loadingRhythm||savingRhythmSetup||nextRound?.locked===true;
 $('saveRecord').hidden=!me.host||!lastRecord;
 const loadingWords=preparingWordStart&&state.game==='word';
 $('startButton').hidden=!me.host;$('startButton').disabled=state.matchInProgress||loadingWords||loadingRhythm||savingRhythmSetup||savingRhythmSong||savingRaceTrack||savingAudienceBots||needsReady||!roster.some(p=>p.team==='blue')||!roster.some(p=>p.team==='red');
 setText($('startButton'),loadingWords?'준비 중':'시작');
 $('leaveRoom').title=me.host?'방을 닫고 모두 내보내기':'퇴장 후 같은 팀으로 재입장';
 setText($('readyStatus'),loadingWords?'끝말잇기 단어 목록을 불러오는 중입니다.':duel?(me.host?'나리와 바로 시작할 수 있습니다.':'나리와의 1대1 경기입니다. 다음 팀전을 기다려 주세요.'):state.matchInProgress?(fpsRotation?'경기 중입니다. 출전할 차례가 되면 입장 화면이 열립니다.':'이번 경기가 끝나면 다음 경기에 참가할 수 있습니다.'):fpsRotation&&!me.host&&!state.fpsAudienceIds?.includes(me.id)?'경기가 시작되면 시청자 팀의 플레이를 관전할 수 있습니다.':alliance&&!audienceCount?(practiceBots?'시청자 봇과 바로 시작할 수 있습니다.':'시청자를 기다리거나 빈자리 봇 채우기를 켜 주세요.'):needsReady?'참가자의 준비를 기다리고 있습니다.':'팀을 확인하고 시작해 주세요.');
 if(nextRound)setText($('readyStatus'),nextRound.ready?nextRoundNumber+'라운드가 시작되면 자동으로 입장합니다.':nextRound.locked?'다음 라운드를 시작하고 있습니다.':nextRoundNumber+'라운드부터 참가할 수 있습니다.');
}
function apply(next){
 if(state&&next.code===state.code&&(next.revision<state.revision||
  next.revision===state.revision&&next.serverTime<state.serverTime))return;
 if(switchRoomRelease(next))return;
 const startsScoredBoard=state?.match?.warmup&&state.matchId!==next.matchId&&state.game===next.game&&['word','tetris'].includes(next.game);
 if((!state||state.phase!=='playing'||state.game!==next.game||startsScoredBoard)&&next.phase==='playing'){
  if(startsScoredBoard){stopWordVoice();engine=null;}
  if(next.game==='tetris')TetrisControls.observeEliminations(null,0,null,[]);
  if($('lobbyInfoDialog').open)$('lobbyInfoDialog').close();
  if(rhythmSetupDialog.open)rhythmSetupDialog.close();
  resetInputs();setWordChat(false);$('room').classList.remove('tools-open');$('matchTools').setAttribute('aria-expanded','false');
  $('gameContent').textContent=next.game==='tetris'?'':'경기를 준비하고 있습니다.';$('gameControls').replaceChildren();
  $('blockRoundLabel').hidden=true;
  currentWord=null;wordClockKey='';wordFocusPending=false;
  if(next.game==='word'){
   room.classList.remove('word-own-turn');
   setText($('wordMessengerTurn'),'경기 준비 중');
   contributionUi.highlights($('wordMessengerHighlights'),null);
   $('wordMessengerOwnRanks').hidden=true;
   $('wordMessengerLetter').hidden=false;
   for(const id of ['wordMessengerLetter','wordMessengerTime','wordMessengerScore'])setText($(id),'');
   $('wordMessengerLetter').removeAttribute('aria-label');
   $('wordMessengerBar').style.transform='scaleX(0)';
  }
 }
 if(state?.phase==='playing'&&next.phase!=='playing'){
  stopWordVoice();
  if(engine)finishRecord(engine.status!=='finished');
  if(['territory','rhythm','racing'].includes(state.game)&&state.match)lastRecord={format:'yomang-multiplayer-v1',game:state.game,aborted:state.match.status!=='finished',exportedAt:new Date().toISOString(),result:state.match};
  resetInputs();
  $('blockRoundLabel').hidden=true;
 }
 const previous=state;
 if(previous?.hostId!==next.hostId)botPortraits=audienceBotPortraits(next.hostId);
 if(wordHostRequest&&(next.phase!=='playing'||next.matchId!==wordHostRequest.matchId))stopWordHost();
 state=next;window.ArenaEvent.setRoom(next,session);rememberMembership(next);entry.hidden=true;room.hidden=false;
 const fpsFinal=state.phase==='playing'&&state.game==='fps'&&Boolean(state.match?.finals);
 if(state.phase==='playing'&&state.game==='fps'&&!fpsFinal){location.replace('fps-online.html?v=live-kda-1');return;}
 const me=state.players.find(p=>p.id===session.playerId)||(fpsFinal&&state.fpsSpectators?.find(p=>p.id===session.playerId));if(!me){showEntry();return;}
 ringForLobbyArrival(previous,next,me.id);
 const playing=state.phase==='playing',inWord=playing&&state.game==='word',inRhythm=playing&&state.game==='rhythm';
 const inBlocks=playing&&state.game==='tetris';
 contributionUi.render(window.ArenaEvent.contribution(state.contribution),me.id,playing||state.eventMode==='official',state.skill,inWord||inBlocks||fpsFinal?false:gameFinalHighlights(state,playing,me.id));
 if(inWord&&currentWord){
  renderWordFinal(currentWord);
  if(currentWord.status==='break'||currentWord.status==='finished')updateWordRoundCredits(currentWord);
 }
 document.body.classList.toggle('playing',playing);document.body.classList.toggle('word-playing',inWord);
 document.body.classList.toggle('block-playing',inBlocks||fpsFinal);
 if(!inBlocks)document.body.classList.toggle('block-results',fpsFinal);
 const inRace=playing&&state.game==='racing',inTerritory=playing&&state.game==='territory';
 const raceResults=inRace&&state.match?.status==='finished'&&!!state.match.set;
 document.body.classList.toggle('race-results',raceResults);
 if($('raceGarageDialog')?.open&&!raceGarageAvailable())$('raceGarageDialog').close();
 if(!inWord){
  room.classList.remove('word-has-results');
  $('wordAi').hidden=true;
  $('openWordRanking').hidden=true;
  if($('wordRankingDialog').open)$('wordRankingDialog').close();
 }
 setText($('roomTitle'),inRhythm&&state.match?.practice?'리듬게임 연습':playing?gameNames[state.game]:'대기실');
 renderRoomCode();
 $('lobbyView').hidden=playing;$('gameView').hidden=!playing||inRhythm||inRace||inTerritory;$('leaveRoom').hidden=playing;
 $('returnToLobby').hidden=!playing||(inRace&&!state.match?.set&&Number.isFinite(state.match?.resultsReturnAt));
 $('returnToLobby').title=me.host?'경기를 종료하고 모두 대기실로 돌아가기':'이번 경기에서 빠지고 대기실로 돌아가기';
 updateRoomRhythm(next);
 updateRoomRace(next);
 updateRoomTerritory(next);
 updateMusic();
 $('endGame').hidden=!playing||!me.host;$('openDictionary').hidden=!playing||state.game!=='word';
 renderWordExit(inWord?(isWordFinal(currentWord)?currentWord:state.match):null);
 if(playing)$('openDictionary').disabled=!currentWord||currentWord.status==='playing';
 if(!playing||inWord||fpsFinal||raceResults||inBlocks&&blockResults(state.match)){setChatMode(inWord);chatRender();}
 if(next.nariPending)void respondToMentions();
 if(!playing){
  engine=null;currentWord=null;wordFocusPending=false;
  if($('dictionaryDialog').open)$('dictionaryDialog').close();
  renderLobby();
 }else if(fpsFinal)renderFpsSeriesResult(state.match);
 else if(engine)engine.syncRoster(state.players);
 else if(!inRhythm&&!inRace&&!inTerritory&&state.match?.players)updateGame(state.match);
 if(inWord&&me.host&&!engine)ensureWordHost(next.matchId);
 if(playing&&state.game==='tetris')ensureBlockHost();
}
let currentWord=null,wordClockKey='',wordClockEnd=0,wordClockLength=0,wordFocusPending=false;
const roomyWordLog=window.matchMedia('(min-width: 761px) and (min-height: 510px)');
roomyWordLog.addEventListener('change',e=>{if(currentWord)$('wordAi').open=e.matches;});
function setText(element,text){const value=String(text);if(element.textContent!==value)element.textContent=value;}
const touchWordInput=matchMedia('(pointer:coarse)');
function setWordInputAvailable(available,playing){
 const input=$('wordAnswer'),submit=$('wordForm').querySelector('button');
 room.classList.toggle('word-own-turn',playing&&available);
 // Keep the same native editor open between turns once a phone user is typing.
 const keepKeyboard=playing&&touchWordInput.matches&&document.activeElement===input;
 input.disabled=!available&&!keepKeyboard;
 input.setAttribute('aria-disabled',String(!available));
 submit.disabled=!available;
}
const compactWordChat=matchMedia('(max-width:760px) and (orientation:portrait)');
function setWordChat(open){
 $('wordChatToggle').setAttribute('aria-expanded',String(open));
 $('chatPanel').classList.toggle('chat-open',open);
}
$('wordChatToggle').onclick=()=>{
 const open=!$('chatPanel').classList.contains('chat-open');
 setWordChat(open);
 if(open)$('chatInput').focus({preventScroll:!touchWordInput.matches});
 else {wordFocusPending=!!currentWord&&!$('wordForm').querySelector('button').disabled;focusWordAnswer();}
};
$('matchTools').onclick=()=>{
 const open=$('room').classList.toggle('tools-open');
 $('matchTools').setAttribute('aria-expanded',String(open));
};
function focusWordAnswer(){
 if(!wordFocusPending||!currentWord||$('wordAnswer')?.getAttribute('aria-disabled')!=='false'||document.querySelector('dialog[open]')||chatComposing)return;
 const chatEditing=compactWordChat.matches?$('chatPanel').classList.contains('chat-open'):Boolean($('chatInput').value);
 if(chatEditing&&document.activeElement===$('chatInput'))return;
 const input=$('wordAnswer');
 const touch=touchWordInput.matches;
 // Let the player open the native keyboard by tapping the editor.
 if(!touch)input.focus({preventScroll:true});
 wordFocusPending=!touch&&document.activeElement!==input;
}
for(const dialog of [$('musicDialog'),$('dictionaryDialog'),fullscreenHelp])dialog.addEventListener('close',focusWordAnswer);
for(const dialog of [$('musicDialog'),fullscreenHelp])dialog.addEventListener('close',focusRoomRhythm);
function drawWordClock(){
 if(!currentWord)return;
 const left=Math.max(0,Math.min(wordClockLength,currentWord.pausedBreakMs??(wordClockEnd-performance.now())));
 const resting=currentWord.status==='break',finished=currentWord.status==='finished';
 const time=finished||resting&&currentWord.roundLimit===7?'':(resting?Math.ceil(left/1000):(left/1000).toFixed(1))+'초';
 const scale='scaleX('+(wordClockLength?left/wordClockLength:0)+')';
 setText($('wordTime'),time);
 $('wordBar').style.transform=scale;
 if(mobileWordChat()){
  setText($('wordMessengerTime'),time);
  $('wordMessengerBar').style.transform=scale;
 }
 if(!resting&&!finished&&left===0){
  if(!$('wordForm').querySelector('button').disabled){
   setWordInputAvailable(false,true);
   updateWordComposer();
  }
 }
}
const scoreSegments=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
function showScore(element,value){
 const score=String(value);
 if(element.dataset.score===score)return;
 element.dataset.score=score;
 element.replaceChildren(...Array.from(score,char=>{
  const digit=node('span','score-digit',char);
  for(const segment of (char==='-'?'g':scoreSegments[char]||''))digit.append(node('i','seg-'+segment));
  return digit;
 }));
}
function showWord(word,mode){
 const rack=$('wordLast');
 if(rack.dataset.mode===mode&&rack.textContent===word)return;
 rack.dataset.mode=mode;
 rack.setAttribute('aria-label',word);
 if(mode==='result'){
  rack.classList.remove('long-word');
  rack.replaceChildren(node('span','word-glyph',word));return;
 }
 const letters=Array.from(word);
 rack.style.setProperty('--letters',letters.length);
 rack.classList.toggle('long-word',letters.length>8);
 rack.replaceChildren(...letters.map((letter,index)=>{
  const tile=node('span','word-tile');
  if(index===0)tile.classList.add('word-tile-first');
  if(mode==='word'&&index===letters.length-1)tile.classList.add('word-tile-last');
  tile.append(node('span','word-glyph',letter));
  return tile;
 }));
}
function wordClockIdentity(match){
 return [match.round,match.status,match.turnSequence,match.turnId,match.deadline,match.resumeAt,match.pausedBreakMs].join('/');
}
let pendingAnswerSound=null;
function confirmAnswerSound(match){
 const pending=pendingAnswerSound;
 if(!pending)return;
 if(pending.matchId===state.matchId){
  const answer=match.submissions?.find(row=>row.id>pending.after&&row.round===pending.round&&
   row.playerId===session.playerId&&!row.reason&&pending.words.has(row.word));
  if(answer){pendingAnswerSound=null;WordAudio.playAnswer(answer.word);return;}
  if(match.status==='playing'&&match.deadline===pending.deadline)return;
 }
 pendingAnswerSound=null;
}
let roundReadySending=false;
function createRoundReady(){
 const panel=$('roundReadyTemplate').content.firstElementChild.cloneNode(true);
 if(state.game==='word'&&state.hostId===session.playerId){
  const count=panel.querySelector('#wordReadyCount'),toggle=node('button','word-ready-list-toggle');
  toggle.type='button';toggle.title='미준비 참가자 보기';toggle.setAttribute('aria-haspopup','dialog');
  count.replaceWith(toggle);toggle.append(count);
  const dialog=node('dialog','word-ready-list-dialog'),head=node('header'),pending=panel.querySelector('#wordReadyPending');
  const title=pending.querySelector('b'),close=node('button','','닫기');
  title.textContent='미준비 참가자';title.id='wordReadyListTitle';dialog.setAttribute('aria-labelledby',title.id);
  close.type='button';close.onclick=()=>dialog.close();head.append(title,close);dialog.append(head,pending);panel.append(dialog);
  toggle.onclick=()=>dialog.showModal();
 }
 if(state.game==='racing'){
  const options=node('div','race-next-options'),host=state.hostId===session.playerId;
  const choice=node(host?'label':'p','race-next-course','다음 코스 ');
  if(host){
   const select=node('select');
   choice.append(select);
   select.onchange=async()=>{
    if(savingRaceTrack||roundReadySending)return;
    const round=Number(panel.dataset.round),matchId=state.matchId;
    savingRaceTrack=true;renderRoundReady(round,panel);
    try{await invoke('race-track',{trackId:select.value,matchId,round});}
    finally{
     savingRaceTrack=false;
     if(panel.isConnected&&state?.matchId===matchId)renderRoundReady(round,panel);
    }
   };
  }else choice.append(node('b'));
  const garage=node('button','race-garage','내 차고');
  garage.type='button';garage.setAttribute('aria-haspopup','dialog');garage.onclick=openRoomRaceGarage;
  options.append(choice,garage);panel.prepend(options);
 }
 if(state.game==='rhythm'&&state.hostId===session.playerId){
  const choice=node('label','rhythm-next-choice','곡 선택');
  const select=node('select');
  choice.append(select);panel.prepend(choice);
  select.onchange=async()=>{
   if(savingRhythmSong||roundReadySending)return;
   const round=Number(panel.dataset.round),matchId=state.matchId;
   savingRhythmSong=true;renderRoundReady(round,panel);
   try{await invoke('rhythm-song',{songId:select.value,matchId,round});}
   finally{
    savingRhythmSong=false;
    if(panel.isConnected&&state?.matchId===matchId)renderRoundReady(round,panel);
   }
  };
 }
 panel.querySelector('#wordReadyButton').onclick=async()=>{
  if(roundReadySending||state.game==='rhythm'&&savingRhythmSong||state.game==='racing'&&savingRaceTrack)return;
  const round=Number(panel.dataset.round);
  const path=state.hostId===session.playerId?'round-start':'round-ready';
  if(state.game==='rhythm')rhythmBridge()?.prime();
  roundReadySending=true;renderRoundReady(round,panel);
  const raceReady=state.game==='racing'&&path==='round-ready'?{ready:!state.roundReadiness.ids.includes(session.playerId)}:{};
  try{await invoke(path,{matchId:state.matchId,round,...raceReady});}
  finally{
   roundReadySending=false;
   if(panel.isConnected&&!panel.hidden&&Number(panel.dataset.round)===round)renderRoundReady(round,panel);
  }
 };
 return panel;
}
function renderRoundReady(round,panel=$('wordReadyPanel')){
 const button=panel.querySelector('#wordReadyButton');
 const listToggle=panel.querySelector('.word-ready-list-toggle'),listDialog=panel.querySelector('.word-ready-list-dialog');
 panel.hidden=round===null;
 if(panel.hidden){if(listDialog?.open)listDialog.close();return;}
 panel.dataset.round=round;
 const progress=state.game==='word'?state.wordReadiness:state.roundReadiness;
 const ready=progress?.round===round?progress:null;
 const host=state.hostId===session.playerId,alreadyReady=ready?.ids.includes(session.playerId);
 const race=state.game==='racing';
 const everyoneReady=ready&&ready.ids.length===ready.total;
 panel.toggleAttribute('data-host',host);
 const choice=panel.querySelector('.rhythm-next-choice');
 if(choice){
  const songs=state.rhythmSongs??[],select=choice.querySelector('select');
  choice.hidden=!songs.length;
  syncRhythmSongSelect(select,songs,state.match?.set?.nextSong?.id);
  select.disabled=savingRhythmSong||roundReadySending||!ready||ready.started||songs.length<=1;
 }
 if(race){
  const course=panel.querySelector('.race-next-course'),select=course.querySelector('select'),next=state.match.set.nextTrack;
  if(select){
   const tracks=state.raceTracks??[];
   syncRaceTrackSelect(select,tracks,next?.id);
   select.disabled=savingRaceTrack||roundReadySending||!ready||ready.started||tracks.length<=1;
  }else setText(course.querySelector('b'),next?.name??'');
  panel.querySelector('.race-garage').disabled=roundReadySending||!raceGarageAvailable();
 }
 button.disabled=roundReadySending||!ready||ready.started||(host?!everyoneReady||state.game==='rhythm'&&savingRhythmSong||race&&savingRaceTrack:alreadyReady&&!race);
 const subject=state.match?.warmup?'본 경기':race?'다음 코스':state.game==='rhythm'?'다음 곡':'다음 라운드';
 setText(button,host?subject+' 시작':alreadyReady?(race?'준비 취소':'준비 완료'):subject+' 준비');
 const queue=host?state.roundQueue:null;
 const count=ready?'시청자 준비 '+ready.ids.length+' / '+ready.total+'명'+(queue?' · 새 참가자 준비 '+queue.ready+' / '+queue.total+'명':''):'준비 상태를 확인하고 있습니다.';
 let status=count;
 if(ready?.started)status='다음 라운드를 시작하고 있습니다.';
 else if(!race&&host&&ready?.total===0&&!queue)status='준비할 시청자가 없습니다.';
 else if(!race&&!host&&everyoneReady)status='진행자의 시작을 기다리고 있습니다.';
 setText(panel.querySelector('#wordReadyCount'),status);
 const pending=panel.querySelector('#wordReadyPending');
 const unready=host&&ready&&!everyoneReady&&!ready.started?state.players
  .filter(p=>!p.host&&!p.bot&&!p.inLobby&&!ready.ids.includes(p.id)):[];
 if(listToggle){
  listToggle.disabled=!unready.length;
  if(listToggle.disabled&&listDialog.open)listDialog.close();
 }
 pending.hidden=!unready.length;
 const list=panel.querySelector('#wordReadyNames'),matchId=state.matchId;
 const listKey=[matchId,round,...unready.map(p=>p.id)].join('|');
 if(list.dataset.rendered===listKey)return;
 list.dataset.rendered=listKey;
 list.replaceChildren(...unready.map(p=>{
  const row=node('li'),remove=node('button','','내보내기');
  remove.type='button';
  remove.setAttribute('aria-label',p.name+' 님 내보내기');
  remove.onclick=async()=>{
   if(!confirm(p.name+' 님을 방에서 내보내시겠습니까?'))return;
   remove.disabled=true;
   try{await invoke('kick',{playerId:p.id,matchId,round});}
   finally{remove.disabled=false;}
  };
  row.append(node('span','',p.name),remove);
  return row;
 }));
}
function renderWordReady(match){
 const warmupComplete=match.warmup&&match.status==='finished';
 renderRoundReady(warmupComplete?0:match.status==='break'&&match.roundLimit===7?match.round:null);
}
const wordRankNumber=new Intl.NumberFormat('ko-KR',{signDisplay:'exceptZero'});
const resultNumber=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0});
function gameFinalHighlights(state,playing,playerId){
 const match=state.match;
 if(!playing||!state.skill?.current||!match?.winner)return null;
 const winner=match.winner==='draw'?'무승부':match.winner==='red'?'시청자 팀 승리':'AI 팀 승리';
 if(state.game==='rhythm'){
  const mine=match.results?.find(p=>p.id===playerId);
  return {winner,teamDetail:'마지막 곡',score:mine?resultNumber.format(mine.score)+'점':'—',scoreDetail:'마지막 곡 점수',includeSkill:true};
 }
 if(state.game==='racing'){
  const mine=match.rounds?.at(-1)?.rows.find(p=>p.id===playerId);
  if(state.contribution?.setPoints!=null)return {winner,teamDetail:'마지막 코스',score:state.contribution.setPoints+'/100',scoreDetail:'다섯 코스 누적 기여도',includeSkill:true};
  return {winner,teamDetail:'마지막 코스',score:mine?resultNumber.format(mine.points)+'점':'—',scoreDetail:'마지막 코스 순위 점수',includeSkill:true};
 }
 return null;
}
function renderWordFinal(match){
 const board=$('wordFinalHighlights');
 if(!board)return;
 const final=!match.warmup&&match.status==='finished'&&Array.isArray(match.contributions);
 let summary=null;
 if(final){
  const alliance=match.matchFormat==='alliance';
  const difference=match.scores.blue-match.scores.red;
  const winningTeam=difference>0?(alliance?'AI 팀':'요망 팀'):(alliance?'시청자 팀':'나리 팀');
  const myCard=match.contributions.find(card=>card.ranked&&card.playerId===session.playerId);
  summary={
   winner:difference===0?'무승부':winningTeam+' 승리',
   teamDetail:difference===0?'팀 점수 동률':resultNumber.format(Math.abs(difference))+'점 차',
   score:(state.contribution?.setPoints??MultiplayerGames.wordContributionRating(myCard))+'/100',includeSkill:alliance&&Boolean(state.skill)
  };
 }
 contributionUi.highlights(board,summary);
 contributionUi.highlights($('wordMessengerHighlights'),summary);
 $('wordLast').hidden=$('wordMessengerLetter').hidden=final;
}
function wordBreakScoreBase(match){
 return match.roundScoreBase??(match.round===1?{blue:0,red:0,cards:{}}:null);
}
const wordCreditNumber=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2,signDisplay:'exceptZero'});
const wordCreditTotalNumber=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
function wordCreditTotalText(points){
 return Number.isFinite(points)?wordCreditTotalNumber.format(points)+'점':'기록 없음';
}
function wordAIConvertedScores(match,id){
 const card=match.contributions.find(c=>c.ranked&&c.team==='blue'&&c.playerId===id);
 const points=MultiplayerGames.wordPlayedRoundCredit(match,card);
 const total=match.aiSetCredits?.[id]??MultiplayerGames.wordSetCredit(match,card);
 return {round:points!==null?wordCreditNumber.format(points)+'점':wordBreakScoreBase(match)?'차례 없음':'기록 없음',total:wordCreditTotalText(total)};
}
function wordViewerCredits(match,id){
 const member=state.players.find(p=>p.id===id);
 if(member?.team==='blue'||member?.kind==='audience-bot')return {round:'대상 아님',total:'—'};
 const saved=state.match,ledger=state.contribution;
 const pending={round:'집계 중',total:'집계 중'};
 if(!ledger||saved?.status!==match.status||saved.round!==match.round)return pending;
 const card=saved.contributions?.find(c=>c.playerId===id&&c.ranked);
 const final=saved.status==='finished';
 const noTurn=final?'차례 없음':'종료 후 정산';
 // On an older server a final snapshot may lack the makeup credits posted to the ledger.
 const snapshotTotal=()=>final?'기록 없음':wordCreditTotalText(MultiplayerGames.wordSetCredit(saved,card));
 if(Object.hasOwn(ledger,'wordRound')){
  const summary=ledger.wordRound;
  if(summary?.matchId!==state.matchId||summary.round!==match.round)return pending;
  const entry=summary.entries[id];
  const round=entry?.status==='credited'?wordCreditNumber.format(entry.points)+'점':entry?.status==='waiting'?noTurn:'적립 없음';
  if(summary.totals)return {round,total:Object.hasOwn(summary.totals,id)?wordCreditTotalText(summary.totals[id]):'—'};
  return {round,total:snapshotTotal()};
 }
 // Older rehearsal servers confirm the break and publish the underlying turn and score totals.
 const base=wordBreakScoreBase(saved),points=MultiplayerGames.wordPlayedRoundCredit(saved,card);
 const total=snapshotTotal();
 if(points!==null&&ledger.rows.some(row=>row.id===id))return {round:wordCreditNumber.format(points)+'점',total};
 if(saved.unofferedViewerIds?.includes(id)&&member&&!member.bot&&!member.inLobby)return {round:noTurn,total};
 return {round:card&&!base?'기록 없음':'적립 없음',total};
}
function updateWordRoundCredits(match){
 if(match.warmup||match.matchFormat!=='alliance')return;
 const receipt=state.contribution?.wordRound;
 const current=receipt?.matchId===state.matchId&&receipt.round===match.round&&state.match?.status===match.status?receipt:null;
 const ranks=current?.ranks??(state.hostId===session.playerId
  ?MultiplayerGames.wordCreditRanks(match,state.players,state.eventMode!=='official',current)
  :null);
 const myId=session.playerId;
 const comparison=state.hostId===myId&&state.eventMode==='official';
 const ownRanks=comparison?(current&&MultiplayerGames.wordHostComparisonRanks(match,state.players,current)):ranks;
 const card=comparison&&match.contributions?.find(c=>c.playerId===myId&&c.ranked);
 const base=wordBreakScoreBase(match);
 const noTurn=current?.entries?.[myId]?.status==='waiting'||match.unofferedViewerIds?.includes(myId)||
  comparison&&base&&(card?.turns??0)===(base.cards[myId]?.turns??0);
 const missing=ownRanks?'순위 없음':current?'미집계':'집계 중';
 const myRoundRank=ownRanks?.round[myId],myTotalRank=ownRanks?.total[myId];
 for(const summary of document.querySelectorAll('.word-own-ranks:not([hidden])')){
  setText(summary.querySelector('.word-own-rank-round'),myRoundRank?myRoundRank+'위':noTurn?'차례 없음':missing);
  setText(summary.querySelector('.word-own-rank-total'),myTotalRank?myTotalRank+'위':missing);
 }
 for(const row of document.querySelectorAll('.word-ranking-seat[data-standing-id]')){
  const id=row.dataset.standingId;
  for(const metric of ['round','total']){
   const place=row.querySelector('.word-rank-'+metric+'-place'),rank=ranks?.[metric][id];
   setText(place,rank?rank+'위':'—');
   place.setAttribute('aria-label',(metric==='round'?'이번 라운드':'누적')+' 기여도 '+(rank?rank+'위':'순위 없음'));
  }
 }
 const saved=state.match;
 const aiMatch=state.hostId!==myId&&saved?.status===match.status&&saved.round===match.round?saved:match;
 for(const cell of document.querySelectorAll('.word-rank-credit[data-player-id]')){
  const {round,total}=cell.hasAttribute('data-ai')?wordAIConvertedScores(aiMatch,cell.dataset.playerId):wordViewerCredits(match,cell.dataset.playerId);
  setText(cell,round);
  setText(cell.closest('.word-ranking-seat').querySelector('.word-rank-credit-total'),total);
 }
}
function wordScoreGuide(alliance){
 const guide=node('details','word-score-guide');
 guide.append(node('summary','','점수 계산법'),
  node('p','','긴 단어를 빠르게 제출할수록 득점이 커집니다. 상대의 실패를 유도하면 150점을 얻고, 자기 차례에 실패하면 150점을 잃습니다. 팀 누적 점수는 팀원들의 득실을 합한 값입니다.'),
  node('p','',alliance?'이번 순위는 한 라운드에서 얻은 기여도로, 누적 순위는 이번 경기에서 쌓은 기여도로 정합니다. 기여도가 같으면 공동 순위입니다. 차례가 없었던 참가자는 이번 순위에서 제외합니다.':'개인 순위는 누적 득점을 진행한 턴 수로 나눈 값으로 정합니다. 턴당 평점은 이 값을 반올림해 0~100으로 표시합니다.'));
 if(alliance)guide.append(node('p','','참가 시청자는 이번 라운드에서 얻은 턴당 평점의 1/7을 기여도로 적립합니다. 누적 기여도는 이번 끝말잇기 경기에서 적립한 점수의 합입니다. 소수 둘째 자리까지 표시합니다. 참가 중 차례를 받지 못한 라운드는 종목 종료 시 본인이 플레이한 라운드의 평균으로 정산합니다.'));
 if(alliance)guide.append(node('p','','요망과 개나리의 이번 환산점수는 각자 이번 라운드에서 얻은 턴당 평점의 1/7입니다. 누적 환산점수는 본 경기에서 얻은 환산점수의 합입니다.'));
 if(alliance&&state.eventMode==='official'&&state.hostId===session.playerId)guide.append(node('p','','요망의 비교 순위는 요망과 개나리의 환산점수를 참가 시청자의 기여도와 함께 비교해 매깁니다.'));
 if(alliance&&state.eventMode!=='official'&&state.hostId===session.playerId)guide.append(node('p','','연습에서는 요망·개나리·시청자 봇도 같은 계산식으로 모의 기여도를 표시합니다. 시상용 순위에는 실제 시청자의 공식 경기 기록만 반영합니다.'));
 return guide;
}
function wordRankColumns(alliance,team){
 const columns=node('div','word-rank-columns');
 columns.setAttribute('aria-hidden','true');
 for(let side=0;side<(alliance?2:1);side++){
  const half=node('div','word-rank-half-head');
  half.append(node('span','',alliance?'참가자':'순위 · 참가자'),node('span','','이번 득점'));
  if(alliance)half.append(node('span','',team==='blue'?'이번 환산점수':'이번 기여도 순위'),node('span','',team==='blue'?'누적 환산점수':'누적 기여도 순위'));
  columns.append(half);
 }
 return columns;
}
function renderWordRanking(match){
 const board=$('wordRanking'),visible=!match.warmup&&match.status!=='playing'&&Array.isArray(match.contributions);
 room.classList.toggle('word-has-results',visible);
 const ownSummary=$('wordMessengerOwnRanks');
 ownSummary.hidden=!visible||match.matchFormat!=='alliance'||!match.players.some(p=>p.id===session.playerId);
 board.hidden=$('openWordRanking').hidden=!visible;
 renderWordFinal(match);
 if(!visible){
  if($('wordRankingDialog').open)$('wordRankingDialog').close();
  return;
 }
 const alliance=match.matchFormat==='alliance';
 const roundBoard=alliance||match.status==='break',base=roundBoard?wordBreakScoreBase(match):null;
 board.classList.toggle('word-ranking-break',roundBoard);
 const ranks=MultiplayerGames.wordContributionRanks(match.contributions,state.players);
 const heading=node('header','word-ranking-head');
 const practice=state.eventMode!=='official';
 if(!alliance)heading.append(node('p','',roundBoard?'누적 턴당 평균 득점 순':'턴당 평점(100점) · 누적 점수'));
 if(roundBoard)heading.append(wordScoreGuide(alliance));
 const teams=node('div','word-ranking-teams');
 teams.classList.toggle('alliance',alliance);
 const isHost=state.hostId===session.playerId;
 const roster=new Map(state.players.map(p=>[p.id,p]));
 for(const [team,label] of [['blue',alliance?'AI 팀':'요망 팀'],['red',alliance?'시청자 팀':'나리 팀']]){
  const group=node('section','word-ranking-team '+team);
  const members=match.players.filter(p=>p.team===team);
  group.classList.toggle('word-team-credits',alliance);
  group.append(node('h4','',label));
  if(roundBoard)group.append(wordRankColumns(alliance,team));
  const seats=node('ul','word-ranking-seats');
  for(const player of lobbyTeamSeats(members,team,alliance)){
   const rank=ranks.get(player.id);
   const member=roster.get(player.id)??player;
   const row=node('li','word-ranking-seat');
   row.dataset.seat=player.seat??player.id;
   row.classList.toggle('vacant',!!player.vacant);
   row.classList.toggle('self',player.id===session.playerId);
   const name=node('span','word-rank-name',player.vacant?'빈자리':player.name);
   name.title=name.textContent;
   const identity=node('span','word-rank-player');
   if(!player.vacant)identity.append(playerFace(member));
   identity.append(name);
   const result=node('span','word-rank-points');
   if(rank){
    row.dataset.played='';
    if(roundBoard){
     const prior=base?.cards[rank.id];
     const round=!base?'미기록':rank.turns===(prior?.turns??0)?'차례 없음':wordRankNumber.format(rank.score-(prior?.score??0));
     result.classList.add('word-rank-round');
     result.append(node('span','word-metric-label','이번 득점 '),round);
    }else result.append(node('b','',MultiplayerGames.wordContributionRating(rank)),node('small','',wordRankNumber.format(rank.score)));
   }else result.textContent=player.vacant?'—':roundBoard&&base?'차례 없음':'기록 없음';
   if(!alliance)row.append(node('b','word-rank-place',rank?rank.rank+'위':'—'));
   row.append(identity,result);
   if(alliance){
    const credit=node('b','word-rank-credit','—');
    const total=node('b','word-rank-credit-total','—');
    total.title='이번 끝말잇기 경기 누적 기여도';
    const practiceBot=member.kind==='audience-bot';
    if(!player.vacant&&team==='blue'){
     credit.dataset.playerId=player.id;
     credit.dataset.ai='';
     credit.title=player.name+' 이번 환산점수';
     total.title=player.name+' 누적 환산점수';
    }else if(!player.vacant&&isHost&&practice&&practiceBot){
     const points=MultiplayerGames.wordPlayedRoundCredit(match,rank);
     credit.textContent=points!==null?wordCreditNumber.format(points)+'점':base?'차례 없음':'기록 없음';
     total.textContent=wordCreditTotalText(MultiplayerGames.wordSetCredit(match,rank));
     credit.title=player.name+' 이번 라운드 모의 기여도';
    }else if(!player.vacant&&!practiceBot&&(isHost||player.id===session.playerId)){
     credit.dataset.playerId=player.id;
     credit.title=player.name+' 이번 라운드 기여도';
    }else if(!player.vacant&&!practice&&practiceBot&&isHost){
     credit.textContent='대상 아님';credit.classList.add('uncredited');
    }else{
     credit.hidden=total.hidden=true;
    }
    const roundGroup=node('span','word-rank-standing'),totalGroup=node('span','word-rank-standing');
    if(team==='red'||practice){
     if(!player.vacant)row.dataset.standingId=player.id;
     roundGroup.append(node('b','word-rank-round-place','—'));
     totalGroup.append(node('b','word-rank-total-place','—'));
    }
    roundGroup.append(credit);
    totalGroup.append(total);
    row.append(roundGroup,totalGroup);
   }
   seats.append(row);
  }
  group.append(seats);teams.append(group);
 }
 board.replaceChildren();
 if(!ownSummary.hidden){
  setText(ownSummary.querySelector('.word-own-rank-label'),isHost&&!practice?'내 비교 순위':'내 순위');
  const summary=ownSummary.cloneNode(true);
  summary.removeAttribute('id');
  board.append(summary);
 }
 board.append(heading,teams);
 if(alliance)updateWordRoundCredits(match);
 if(roundBoard&&!base)heading.append(node('p','word-break-missing','라운드 시작 기록이 없어 이번 득점을 표시할 수 없습니다.'));
}
function renderWordTurnQueue(match){
 const panel=$('wordTurnQueue'),order=match.turnQueue;
 panel.hidden=match.status!=='playing'||!order?.length;
 if(panel.hidden)return;
 const roster=state.players;
 const key=JSON.stringify([state.hostId,match.round,match.turnSequence,order,roster.map(p=>[p.id,p.name,p.kind,p.host,p.bot,p.raceConfig?.character])]);
 if(panel.dataset.rendered===key)return;
 panel.dataset.rendered=key;
 const list=$('wordTurnSeats'),mine=$('wordMyNextTurn'),ownOffset=order.indexOf(session.playerId);
 const participants=new Map(match.players.map(p=>[p.id,p]));
 const members=new Map(roster.map(p=>[p.id,p]));
 const remaining=new Set(order),seats=[];
 for(const [index,id] of order.entries()){
  const player=members.get(id)??participants.get(id);
  if(!player)continue;
  const seat=node('li',player.team+(id===session.playerId?' self':''));
  seat.dataset.playerId=id;seat.dataset.turnOffset=index;
  if(index===0)seat.setAttribute('aria-current','step');
  const face=playerFace(player);
  const name=player.name+(id===session.playerId?' (나)':'');
  const text=node('span','word-turn-label');
  text.append(node('small','',index===0?'지금':index===1?'다음':index+'턴 뒤'),node('b','',name));
  seat.title=name;seat.append(face,text);seats.push(seat);
  // Show up to everyone's next turn, including the intervening repeated turns of the AI team.
  remaining.delete(id);
  if(!remaining.size)break;
 }
 list.replaceChildren(...seats);
 list.scrollLeft=0;
 mine.disabled=ownOffset<0;
 setText(mine,ownOffset===0?'지금 내 차례':ownOffset>0?'내 차례 · '+ownOffset+'턴 뒤':'이번 라운드 관전');
 mine.title=ownOffset<0?'':'순서표에서 내 위치 보기';
 mine.onclick=()=>{
  const self=list.querySelector('.self');
  if(self)list.scrollLeft+=self.getBoundingClientRect().left-list.getBoundingClientRect().left;
 };
 setText($('wordTurnRule'),match.matchFormat==='alliance'?
  'AI 팀과 시청자 팀이 번갈아 단어를 냅니다. 라운드마다 선공 팀이 바뀝니다. 시청자 팀은 실제 참가자가 봇보다 먼저, 같은 조건에서는 지금까지 마친 턴이 적은 사람이 먼저 나옵니다.':
  '표시된 순서대로 한 사람씩 단어를 냅니다. 마지막 차례가 지나면 처음으로 돌아갑니다.');
}
function renderWord(match){
 confirmAnswerSound(match);
 const content=$('gameContent'),playing=match.status==='playing',resting=match.status==='break';
 const warmupComplete=match.warmup&&match.status==='finished';
 const key=wordClockIdentity(match);
 const rejections=match.rejections||[],rejected=rejections.at(-1);
 if(!content.querySelector('.word-view')){
  content.replaceChildren($('wordTemplate').content.cloneNode(true));
  content.querySelector('.word-entry').insertBefore(createRoundReady(),$('pauseWordBreak'));
  $('pauseWordBreak').onclick=()=>{
   if(engine?.game!=='word'||engine.status!=='break')return;
   engine.setBreakPaused(engine.pausedBreakMs===null);
   updateGame(engine.snapshot());
  };
  $('skipWordBreak').onclick=()=>{
   if(engine?.game!=='word'||engine.status!=='break')return;
   engine.nextRound();
   updateGame(engine.snapshot());
  };
  $('wordAi').open=roomyWordLog.matches;
  $('wordDecisions').replaceChildren();delete $('wordDecisions').dataset.latest;
  $('wordForm').onsubmit=e=>{
   e.preventDefault();const input=$('wordAnswer'),word=input.value.trim();
   if(!$('wordForm').querySelector('button').disabled&&word){
    if(!touchWordInput.matches&&document.activeElement!==input)input.focus({preventScroll:true});
    input.value='';sendAction(word);
   }
  };
  const editor=$('wordAnswer');
  $('wordForm').querySelector('button').addEventListener('pointerdown',e=>{
   if(e.pointerType==='touch'&&document.activeElement===editor)e.preventDefault();
  });
  editor.addEventListener('beforeinput',e=>{if(editor.getAttribute('aria-disabled')==='true')e.preventDefault();});
  editor.addEventListener('input',()=>{if(editor.getAttribute('aria-disabled')==='true')editor.value='';});
  editor.addEventListener('blur',()=>{if(editor.getAttribute('aria-disabled')==='true')editor.disabled=true;});
  $('wordAnswer').onfocus=()=>{if(compactWordChat.matches)setWordChat(false);};
  $('wordForm').onkeydown=e=>{if(e.key==='Enter'&&(e.isComposing||e.keyCode===229))e.preventDefault();};
 }
 renderWordTurnQueue(match);
 if(currentWord&&wordClockKey===key&&currentWord.notice===match.notice&&currentWord.decisions?.at(-1)?.id===match.decisions?.at(-1)?.id&&currentWord.rejections?.at(-1)?.id===rejected?.id){
  renderWordReady(match);drawWordClock();return;
 }
 const previousWord=currentWord;
 currentWord=match;
 if(previousWord?.round!==match.round || previousWord?.status!==match.status)stopWordVoice();
 if(!playing && previousWord?.status==='playing' && previousWord.round===match.round)playWordVoice();
 renderWordReady(match);
 if(wordClockKey!==key){
  wordClockKey=key;
  renderWordExit(match);
  content.firstElementChild.dataset.phase=warmupComplete?'break':match.status;
  const input=$('wordAnswer');
  if(!playing&&document.activeElement===input)input.blur();
  $('wordForm').hidden=!playing;
  const canManageBreak=resting&&match.roundLimit!==7&&engine?.game==='word'&&state.hostId===session.playerId;
  $('pauseWordBreak').hidden=$('skipWordBreak').hidden=!canManageBreak;
  setText($('pauseWordBreak'),match.pausedBreakMs!=null?'휴식 재개':'휴식 일시정지');
  const now=engine?Date.now():state.wordClock??Date.now();
  wordClockLength=playing?match.budget*1000:resting?(match.breakMs??0):0;
  wordClockEnd=performance.now()+((resting?match.resumeAt:match.deadline)??now)-now;
  const mine=playing&&match.turnId===session.playerId;
  if(playing&&previousWord)WordAudio.playTurn(mine);
  if(!previousWord||previousWord.round!==match.round||previousWord.status!==match.status||previousWord.turnId!==match.turnId||previousWord.last!==match.last)input.value='';
  setWordInputAvailable(mine,playing);
  input.placeholder=mine?'이어갈 단어를 입력해 주세요':playing?'내 차례에 입력할 수 있습니다':resting?'라운드 휴식 중':'경기가 끝났습니다';
  $('openDictionary').disabled=playing;
  if(playing&&$('dictionaryDialog').open)$('dictionaryDialog').close();
  wordFocusPending=mine;focusWordAnswer();updateMusic();
 }
 setText($('gameInfo'),match.warmup?'연습 라운드':match.round+' / '+(match.roundLimit??5)+' 라운드');
 const alliance=match.matchFormat==='alliance';
 const blue=alliance?'AI 팀':'요망 팀',red=alliance?'시청자 팀':'나리 팀';
 setText($('wordBlueName'),resting?blue+' 누적':blue);
 setText($('wordRedName'),resting?red+' 누적':red);
 showScore($('wordBlue'),match.scores.blue);showScore($('wordRed'),match.scores.red);
 setText($('wordTurn'),playing?(match.turnId===session.playerId?'내 차례':match.turnName+'님의 차례'):warmupComplete?'연습 라운드 종료':resting?'라운드 휴식':'최종 결과');
 const winner=match.scores.blue===match.scores.red?'무승부':(match.scores.blue>match.scores.red?blue:red)+' 승리';
 showWord(playing?(match.last||match.letter):resting?match.round+'라운드 종료':winner,playing?(match.last?'word':'opening'):'result');
 renderWordRanking(match);
 $('wordNext').hidden=!playing&&(!resting||match.roundLimit===7);
 setText($('wordNextLabel'),playing?'이어갈 글자':'다음 시작 글자');
 setText($('wordNextLetter'),playing?ArenaCore.initials(match.letter).join(' / '):resting&&match.roundLimit!==7?match.prompt?.[match.round]??'':'');
 setText($('wordClockLabel'),match.pausedBreakMs!=null?'휴식 일시정지 중':playing?'남은 시간':resting?(match.roundLimit===7?'다음 라운드 준비':'다음 라운드까지'):'');
 const mistakes=$('wordMistakes'),history=$('wordMistakeList');
 mistakes.hidden=!rejected&&!(playing&&match.notice);
 const attemptLabel=rejected?'최근 오답 · '+rejected.name+' ‘'+rejected.word+'’':'';
 const feedback=playing?[attemptLabel,match.notice].filter(Boolean).join(' · '):$('wordClockLabel').textContent+' · 오답 기록';
 setText($('wordFeedback'),feedback);
 if(rejected&&history.dataset.latest!==String(rejected.id)){
  history.dataset.latest=rejected.id;
  history.replaceChildren(...rejections.slice().reverse().map(r=>{
   const li=node('li');li.append(node('b','',r.round+'R · '+r.name+' ‘'+r.word+'’'),node('small','',r.reason));return li;
  }));
 }
 const settlement=resting||warmupComplete?match.roundSettlement:null;
 let outcome=match.notice||'';
 if(settlement){
  outcome+=' (−'+settlement.points+'점)';
  if(settlement.bonusName)outcome+=' · '+settlement.bonusName+' 승리 유도 (+'+settlement.points+'점)';
 }
 if(warmupComplete)outcome+=(outcome?' · ':'')+'점수와 기여도는 본 경기부터 쌓입니다.';
 setText($('wordOutcome'),playing?'':outcome);
 $('wordNari').hidden=playing||!match.nariLine;
 setText($('wordNariLine'),playing?'':match.nariLine||'');
 chatRender();
 if(mobileWordChat()){
  $('wordAi').hidden=true;
  const roundResult=resting&&match.roundLimit===7;
  setText($('wordMessengerTurn'),roundResult?match.round+'라운드 종료':(match.warmup?(playing?'연습 · ':''):match.round+'R · ')+$('wordTurn').textContent);
  const chain=$('wordMessengerLetter'),next=$('wordNextLetter').textContent;
  if(playing&&match.last){
   chain.setAttribute('aria-label','마지막 글자 '+match.letter+'. 이어갈 첫 글자 '+next);
   chain.replaceChildren(node('mark','chain-last',match.letter),node('span','chain-arrow','→'),node('mark','chain-first',next));
  }else{
   chain.removeAttribute('aria-label');
   if(playing||resting&&next)chain.replaceChildren('시작 ',node('mark','chain-first',next));
   else if(resting)setText(chain,'');
   else setText(chain,winner);
  }
  setText($('wordMessengerScore'),(resting?'팀 누적 · ':'')+(alliance?blue:'요망')+' '+match.scores.blue+' · '+(alliance?red:'나리')+' '+match.scores.red+(playing||!outcome?'':' · '+outcome));
  drawWordClock();
  updateWordComposer();
  return;
 }
 const events=match.decisions||[],log=$('wordDecisions'),last=events.at(-1);
 log.parentElement.hidden=!state.players.some(p=>p.bot);
 setText($('wordAiLatest'),last?last.name+' · '+last.text:'첫 AI 차례 대기');
 if(!last&&!log.children.length)log.append(node('li','','첫 AI 차례를 기다리고 있습니다.'));
 if(last&&log.dataset.latest!==String(last.id)){
  log.dataset.latest=last.id;
  const follow=log.scrollTop<5,anchor=log.scrollHeight;
  log.replaceChildren(...events.slice().reverse().map(event=>{
   const item=node('li');item.append(node('small','',event.round+'R'),node('b','',event.name),node('span','',event.text));return item;
  }));
  if(!follow)log.scrollTop+=log.scrollHeight-anchor;
 }
 drawWordClock();
}
function updateGame(match,localInput){
 if(!match?.players)return;
 setText($('gameTitle'),match.game==='word'?'끝말잇기':'블록 배틀');
 const hasResultPanel=blockResults(match);
 setText($('gameNotice'),match.game==='word'||hasResultPanel?'':match.notice||'');
 const content=$('gameContent'),controls=$('gameControls');
 if(match.game==='word'){
  renderWord(match);
 }else{
  if(engine)updateMusic(false);
  else{
   latestMatch=match;
   const ack=match.inputAcks?.[session.playerId];
   pendingInputs=pendingInputs.filter(item=>(!match.blockSeries||item.round===match.blockSeries.round)&&
    (ack?.clientId!==inputClient||item.id>ack.seq));
  }
  renderBlocks(match,content,controls,localInput);
 }
}
function makeBlockCard(player,focus='',alliance=false){
 const card=node('section','board-card '+player.team+' '+focus);card.dataset.id=player.id;
 const heading=node('div','board-card-head'),name=node('strong','board-name',player.name);
 const team=player.team==='blue'?(alliance?'AI 팀':'요망 팀'):(alliance?'시청자 팀':'나리 팀');
 card.setAttribute('aria-label',player.name+' · '+team);
 heading.append(node('span','board-role',focus==='self'?team+' · 내 보드':team),name);
 const body=node('div','board-body'),canvas=document.createElement('canvas');
 canvas.className='playfield';canvas.width=160;canvas.height=320;canvas.setAttribute('aria-label',player.name+'의 보드');
 body.append(canvas);card.append(heading,body);
 if(focus==='self'){
  canvas.tabIndex=0;
  TetrisControls.bindBoard(canvas,sendAction);
  canvas.setAttribute('aria-description','탭하면 회전합니다. 좌우로 밀면 이동하고 위로 밀면 보관합니다. 아래로 천천히 밀면 내리고 빠르게 쓸면 즉시 낙하합니다.');
  const previews=node('div','block-previews');
  for(const [key,label,height] of [['hold','보관',52],['next','다음 5개',190]]){
   const panel=node(key==='hold'?'button':'div','block-preview'),preview=document.createElement('canvas');
   if(key==='hold'){
    panel.type='button';panel.dataset.action='hold';panel.setAttribute('aria-label','블록 보관 또는 교환 (C)');
    panel.onclick=()=>{sendAction('hold');canvas.focus({preventScroll:true});};
   }
   preview.className='preview-'+key;preview.width=80;preview.height=height;preview.setAttribute('aria-label',label+' 블록');
   const caption=node('span','',label);if(key==='hold')caption.append(node('kbd','','C'));
   panel.append(caption,preview);previews.append(panel);
  }
  const pending=node('div','block-preview pending-preview');
  pending.append(node('span','','대기 공격'),node('strong','','0줄'));previews.append(pending);body.append(previews);
 }
 if(focus){
  const stats=node('dl','board-stats');
  for(const [key,label] of [['lines','지운 줄'],['sent',alliance?'공격 생성':'발송'],['defended','상쇄']]){
   const column=node('div',''),value=node('dd','','0');value.dataset.stat=key;
   column.append(node('dt','',label),value);stats.append(column);
  }
  card.append(stats);
 }
 return card;
}
const compactBlockGallery=matchMedia('(max-width:760px) and (orientation:portrait), (pointer:coarse) and (orientation:landscape) and (max-height:550px)');
compactBlockGallery.addEventListener('change',e=>{
 const gallery=document.querySelector('.block-spectators');if(gallery)gallery.open=!e.matches;
});
function renderFpsSeriesResult(match){
 const final=match.finals,content=$('gameContent'),self=session.playerId;
 const credit=state.contribution?.fpsRound,practice=state.eventMode!=='official';
 const viewKey=JSON.stringify([state.matchId,credit]);
 let board=content.querySelector('.fps-series-board');
 if(!board||board.dataset.credit!==viewKey){
  board=node('section','block-result-board fps-series-board');
  board.dataset.credit=viewKey;
  const hero=node('header','block-result-hero');
  hero.append(node('p','block-result-round',match.round+' / '+match.roundLimit+' 라운드 종합 결과'),node('section','block-result-summary'));
  const awardRule='인류의 반격상은 출전한 라운드의 KDA로 요망, 나리와 각각 비교합니다.';
  hero.append(node('p','block-result-note',practice?awardRule+' 연습 경기의 모의 기여도는 시상 기록에서 제외합니다.':awardRule));
  const lastRoundRatings=new Map();
  for(const seat of match.results?.rows??[]){
   const player=individualFpsRow(seat);
   if(player)lastRoundRatings.set(player.id,fpsContributionPoints(player));
  }
  const groups=node('div','block-result-rosters');
  for(const [team,label] of [['blue','AI 팀'],['red','시청자 팀']]){
   const section=node('section','block-result-team '+team);
   const list=node('ol','block-result-seats');
   for(const row of final.rows.filter(row=>row.team===team)){
    const card=node('li','block-result-player');
    card.classList.toggle('mine',row.id===self);
    const avatar=playerFace(row,'block-result-avatar');
    const info=node('div','block-result-player-info');
    info.append(node('strong','',row.name),node('small','',row.rounds+'회 출전 · 처치 '+row.kills+' · 데스 '+row.deaths+' · 도움 '+row.assists));
    if(lastRoundRatings.has(row.id))info.append(node('small','fps-last-rating',match.round+'라운드 평점 '+lastRoundRatings.get(row.id)+'점'));
    card.append(avatar,info);
    if(team==='blue'){
     const opponent=Object.values(credit?.opponents??{}).find(player=>player?.id===row.id);
     const points=node('span','block-result-points fps-opponent-points');
     if(opponent){
      points.append(node('small','','누적 평점'),node('b','fps-opponent-total',opponent.ratingSum+'/'+(100*opponent.rounds)+'점'));
     }
     const average=opponent?.averageRating??row.rating;
     if(Number.isFinite(average))points.append(node('small','fps-opponent-average','출전 평균 '+average+'점'));
     if(points.childElementCount)card.append(points);
    }
    if(team==='red'&&(state.hostId===self||row.id===self)){
     const comparison=credit?.comparisons?.[row.id];
     if(comparison)info.append(node('small','fps-vs-result',comparison.round+'라운드 · '+fpsComparisonLabel(comparison)));
     const total=credit?.totals?.[row.id];
     const points=node('span','block-result-points');
     points.append(node('small','','FPS 누적 기여도'),node('b','',Number.isFinite(total)?total+'점':'—'));
     card.append(points);
    }
    list.append(card);
   }
   section.append(node('h3','',label+' · '+final.teams[team].kills+'킬'),list);groups.append(section);
  }
  board.append(hero,groups);content.replaceChildren(board);
 }
 const own=credit?.totals[self],winner=final.winner,isHost=state.hostId===self;
 const high=Math.max(-Infinity,...Object.values(credit?.totals??{}));
 const leaders=isHost?final.rows.filter(row=>credit?.totals[row.id]===high):[];
 const leaderDetail=leaders.length?leaders[0].name+(leaders.length>1?' 외 '+(leaders.length-1)+'명':''):'집계된 시청자 없음';
 contributionUi.highlights(board.querySelector('.block-result-summary'),{
  winner:winner==='draw'?'무승부':(winner==='blue'?'AI 팀':'시청자 팀')+' 승리',
  teamDetail:'AI 팀 '+final.teams.blue.kills+' : '+final.teams.red.kills+' 시청자 팀',
  scoreLabel:isHost?'최고 기여도':'내 기여도',
  score:isHost?(leaders.length?high+'점':'—'):(Number.isFinite(own)?own+'점':'—'),
  scoreDetail:isHost?leaderDetail:Number.isFinite(own)?'이번 FPS 누적':'기여도 기록 없음',includeSkill:true
 });
}
function blockResults(match){
 return Boolean(match&&(match.status==='finished'||match.blockSeries?.phase==='break'));
}
function blockRoundLabel(series){
 return series?.roundLimit?series.round+'/'+series.roundLimit+' 라운드':(series?.round??1)+'라운드';
}
function blockRoundRecords(match){
 return match.players.map(p=>({id:p.id,lines:p.stats?.lines??0,attack:(p.stats?.sent??0)+(p.stats?.defended??0)}));
}
function blockBreakScores(series,blue,red){
 const scores=node('div','word-scores tetris-break-scores');
 for(const [team,name] of [['blue',blue],['red',red]]){
  const side=node('div'),score=node('b');
  showScore(score,series.score[team]);
  side.append(node('span','',name+' 누적 승수'),score);
  scores.append(side);
 }
 return scores;
}
function blockCreditGuide(series,limit){
 const formula=series?.creditVersion===2
  ?'지운 줄에 공격 줄의 두 배를 더한 값이 실적입니다. 개인 평점은 125 × 실적 ÷ (실적 + 60)을 반올림해 계산합니다.'
  :'지운 줄 1개당 2점, 공격 줄 1개당 4점으로 개인 평점을 계산합니다.';
 return formula+' 평점은 최대 100점이며, 이를 '+limit+'로 나누어 라운드당 최대 '+(100/limit)+'점의 기여도를 적립합니다.';
}
function blockBreakGuide(showPoints,practice,series,limit){
 const tools=node('header','word-ranking-head tetris-break-tools');
 const guide=node('details','word-score-guide tetris-score-guide');
 guide.append(node('summary','','점수 계산법'),node('p','','한 팀의 보드가 모두 탈락하면 상대 팀이 1승을 얻습니다. 공격은 블록을 놓아 생성한 공격 줄 수입니다. 내 보드의 대기 공격을 상쇄한 줄도 포함합니다.'));
 if(showPoints){
  guide.append(node('p','',blockCreditGuide(series,limit)+' 누적 기여도는 이번 경기에서 적립한 점수의 합입니다.'));
  if(practice)guide.append(node('p','','연습 경기의 모의 기여도입니다. 모의 기여도는 시상 기록에서 제외합니다.'));
 }
 tools.append(guide);
 return tools;
}
function blockBreakColumns(showPoints,reference){
 const columns=node('div','word-rank-columns tetris-break-columns');
 columns.setAttribute('aria-hidden','true');
 const label=reference?'환산점수':'기여도';
 for(let i=0;i<2;i++){
  const half=node('div','word-rank-half-head tetris-break-half-head');
  for(const title of ['참가자','지운 줄','공격'])half.append(node('span','',title));
  if(showPoints)half.append(node('span','','이번 '+label),node('span','','누적 '+label));
  columns.append(half);
 }
 return columns;
}
function renderBlockResults(match,content,alliance,blue,red){
 const warmup=match.warmup===true;
 const series=match.blockSeries,final=match.status==='finished'&&!warmup,last=series?.history?.at(-1);
 const winner=final?match.winner:last?.winner;
 const winnerTitle=winner==='blue'?blue+' 승리':winner==='red'?red+' 승리':'무승부';
 const practice=state.eventMode!=='official',host=session.playerId===state.hostId;
 const round=series?.round??1,limit=series?.roundLimit??5;
 const settled=state.contribution?.tetrisRound;
 let credit=settled?.matchId===state.matchId&&settled.round===round?settled:null;
 const showPoints=alliance&&Boolean(series)&&!warmup;
 const savedRound=state.match?.blockSeries;
 // A running pre-update room may have round history but no per-round receipt in its response.
 const legacy=showPoints&&savedRound?.round===round&&savedRound.phase===series.phase&&!Object.hasOwn(state.contribution??{},'tetrisRound');
 if(showPoints&&!credit&&(practice||legacy)){
  const viewerIds=state.players.filter(p=>p.team==='red'&&!p.bot&&!p.inLobby&&(host||p.id===session.playerId)).map(p=>p.id);
  credit=tetrisRoundCredit(match,{practice,viewerIds});
 }
 let board=content.querySelector(final?'.tetris-result-board:not(.tetris-round-break)':'.tetris-round-break');
 if(!board){
  board=node('section','block-result-board tetris-result-board');
  const frame=final?board:node('div','word-board tetris-break-frame');
  const rosters=node('div','block-result-rosters');
  if(!final){
   board.classList.add('tetris-round-break');
   board.append(frame);
   rosters.classList.add('word-ranking','word-ranking-break');
   const mine=node('p','word-own-ranks'),teams=node('div','word-ranking-teams');
   teams.classList.toggle('alliance',alliance);
   mine.setAttribute('role','status');mine.hidden=true;
   const roundRank=node('span','','이번 라운드 '),totalRank=node('span','','누적 ');
   roundRank.append(node('b','word-own-rank-round'));totalRank.append(node('b','word-own-rank-total'));
   mine.append(node('span','word-own-rank-label','내 순위'),roundRank,totalRank);
   rosters.append(blockBreakGuide(showPoints,practice,series,limit),mine,teams);
  }
  frame.append(node('header','block-result-hero'),rosters);
  board.append(createRoundReady());
  content.replaceChildren(board);
 }
 const hero=board.querySelector('.block-result-hero'),rosters=board.querySelector('.block-result-rosters');
 renderRoundReady(warmup?0:!final&&series?.roundLimit===5?series.round:null,board.lastElementChild);
 const key=JSON.stringify([state.matchId,round,match.status,winner,credit,credit===settled]);
 const tally=series?blue+' '+series.score.blue+'승 · '+red+' '+series.score.red+'승':'';
 if(board.dataset.result!==key){
  board.dataset.result=key;
  const current=last?.records??blockRoundRecords(match);
  const fullHistory=series?.history?.length===round&&series.history.every(r=>Array.isArray(r.records));
  const history=fullHistory?series.history.map(r=>r.records):[current];
  const currentById=new Map(current.map(r=>[r.id,r]));
  const totals=new Map();
  for(const records of history)for(const row of records){
   const total=totals.get(row.id)??{lines:0,attack:0};
   total.lines+=row.lines;
   total.attack+=row.attack;
   totals.set(row.id,total);
  }
  if(final){
   const summary=node('section','block-result-summary');summary.hidden=true;
   hero.replaceChildren(node('p','block-result-round',blockRoundLabel(series)+' 종합 결과'),summary);
  }else if(warmup){
   hero.replaceChildren(node('p','block-result-tally','연습 라운드 종료'),node('h2','block-result-title',winnerTitle),
    node('p','block-result-tally',alliance?'승수와 기여도는 본 경기부터 쌓입니다.':'승수는 본 경기부터 쌓입니다.'));
  }else{
   const progress=series.roundLimit?round+' / '+series.roundLimit+' 라운드 종료':round+'라운드 종료';
   hero.replaceChildren(blockBreakScores(series,blue,red),node('p','block-result-tally',progress),node('h2','block-result-title',winnerTitle));
  }
  const roster=new Map(state.players.map(player=>[player.id,player]));
  const ai=showPoints?tetrisRoundCredit(match,{practice:true}):null;
  const ranks=host||credit===settled?credit?.ranks:null;
  const groups=[['blue',blue],['red',red]].map(([team,name])=>{
   const group=node('section','block-result-team '+team);
   const list=node('ol','block-result-seats');
   group.append(node('h3','',name));
   if(!final){
    group.classList.add('word-ranking-team');
    group.classList.toggle('word-team-credits',showPoints);
    list.classList.add('word-ranking-seats');
    group.append(blockBreakColumns(showPoints,team==='blue'));
   }
   const players=match.players.filter(p=>p.team===team);
   for(const player of lobbyTeamSeats(players,team,alliance)){
    const card=node('li','block-result-player');
    if(!final)card.classList.add('word-ranking-seat');
    if(player.vacant){card.classList.add('vacant');card.append(node('span',final?'':'tetris-break-identity','빈자리'));list.append(card);continue;}
    const self=player.id===session.playerId;
    card.dataset.playerId=player.id;
    card.classList.toggle('mine',self);
    const member=roster.get(player.id);
    const avatar=playerFace({...player,...member,host:player.id===state.hostId},'block-result-avatar');
    const row=final?totals.get(player.id):currentById.get(player.id);
    const rank=(final?ranks?.total:ranks?.round)?.[player.id];
    if(final){
     const info=node('div','block-result-player-info');
     info.append(node('strong','',player.name),node('small','',(rank?rank+'위 · ':'')+'지운 줄 '+(row?.lines??0)+' · 공격 '+(row?.attack??0)));
     card.append(avatar,info);
    }else{
     const identity=node('span','word-rank-player tetris-break-identity'),nickname=node('strong','word-rank-name',player.name);
     nickname.title=player.name;
     if(rank)identity.append(node('b','tetris-break-place',rank+'위'));
     identity.append(avatar,nickname);
     const lines=node('span','tetris-break-lines',row?.lines??0),attack=node('span','tetris-break-attacks',row?.attack??0);
     lines.setAttribute('aria-label','지운 줄 '+lines.textContent);attack.setAttribute('aria-label','공격 '+attack.textContent+'줄');
     card.append(identity,lines,attack);
    }
    const reference=team==='blue';
    const audienceBot=player.kind==='audience-bot'||player.id.startsWith('audience-bot-');
    const eligibleSeat=audienceBot?practice:!player.id.startsWith('fill:')&&!member?.bot;
    if(showPoints&&(reference||(host||self)&&(eligibleSeat||Object.hasOwn(credit?.totals??{},player.id)))){
     const scores=reference?ai:credit;
     const gained=scores?.entries[player.id],total=scores?.totals[player.id];
     const score=node('div','block-result-points tetris-result-credit');
     const label=reference?'환산점수':'기여도';
     const kind=reference?'reference':'credit';
     const missing=reference||credit?'—':'집계 중';
     const gainValue=Number.isFinite(gained)?wordCreditNumber.format(gained)+'점':missing;
     const totalValue=Number.isFinite(total)?wordCreditTotalNumber.format(total)+'점':missing;
     score.append(node('small','','이번 '+label),node('b','tetris-round-'+kind,gainValue),
      node('small','','누적 '+label),node('b','tetris-total-'+kind,totalValue));
     if(!final){
      score.children[1].setAttribute('aria-label','이번 '+label+' '+gainValue);
      score.children[3].setAttribute('aria-label','누적 '+label+' '+totalValue);
     }
     card.append(score);
    }
    list.append(card);
   }
   group.append(list);
   return group;
  });
  if(final){
   const note=node('p','block-result-note',showPoints?
    (practice?'연습 경기의 모의 기여도입니다. ':'')+blockCreditGuide(series,limit):'');
   rosters.replaceChildren(...groups,note);
  }else{
   const mine=rosters.querySelector('.word-own-ranks'),myRound=ranks?.round?.[session.playerId],myTotal=ranks?.total?.[session.playerId];
   mine.hidden=!showPoints||!myRound&&!myTotal;
   setText(mine.querySelector('.word-own-rank-round'),myRound?myRound+'위':'—');
   setText(mine.querySelector('.word-own-rank-total'),myTotal?myTotal+'위':'—');
   rosters.querySelector('.word-ranking-teams').replaceChildren(...groups);
  }
 }
 if(final){
  const own=credit?.totals[session.playerId],high=Math.max(-Infinity,...Object.entries(credit?.totals??{})
   .filter(([id])=>id!==state.hostId&&!match.players.some(p=>p.id===id&&p.kind==='boss')).map(([,points])=>points));
  const score=host?high:own;
  contributionUi.highlights(hero.querySelector('.block-result-summary'),{
   winner:winnerTitle,teamDetail:tally,scoreLabel:showPoints&&host?'최고 기여도':'내 기여도',
   score:showPoints&&Number.isFinite(score)?wordCreditTotalNumber.format(score)+'/100':'—',
   scoreDetail:showPoints?limit+'라운드 합산':null,includeSkill:alliance&&Boolean(state.skill)
  });
 }
}
function renderBlocks(match,content,controls,localInput){
 const players=match.players,me=players.find(p=>p.id===session.playerId);
 const series=match.blockSeries;
 if(!localInput){
  const team=me?.team??state.players.find(p=>p.id===session.playerId)?.team;
  TetrisControls.observeEliminations(state.matchId,series?.round??1,team,players);
 }
 const format=series?.format??(series?'alliance':state.matchFormat);
 const alliance=format==='alliance';
 const playing=match.status==='playing'&&(!series||series.phase==='playing');
 const blue=alliance?'AI 팀':format==='duel'?'요망':'요망 팀',red=alliance?'시청자 팀':format==='duel'?'나리':'나리 팀';
 const results=blockResults(match);
 const wasResults=document.body.classList.contains('block-results');
 document.body.classList.toggle('block-results',results);
 const roundLabel=$('blockRoundLabel');
 roundLabel.hidden=results;
 if(!roundLabel.firstElementChild){
  const speed=node('small','block-pace');
  speed.setAttribute('role','status');
  roundLabel.append(node('span'),speed);
 }
 setText(roundLabel.firstElementChild,match.warmup?'연습 라운드':blockRoundLabel(series));
 const pace=playing&&!match.warmup&&series?.pace;
 const speedText=pace?.level>0?'낙하 가속 '+pace.level+'단계':pace&&pace.startsInMs<=5000?'잠시 후 낙하 가속':'';
 setText(roundLabel.lastElementChild,speedText);
 const spin=playing&&me?.lastSpinClear;
 setText($('gameInfo'),spin?'T스핀 '+['','싱글','더블','트리플'][spin.lines]+' · 공격 '+spin.attack+'줄 생성':'');
 if(results){
  controls.replaceChildren();
  if(!wasResults){setChatMode(false);chatRender();$('messages').scrollTop=$('messages').scrollHeight;}
  renderBlockResults(match,content,alliance,blue,red);
  return;
 }
 if(wasResults&&document.activeElement===$('chatInput'))$('chatInput').blur();
 let wrap=content.querySelector('.boards');
 if(!wrap){wrap=node('div','boards');content.replaceChildren(wrap);}
 const ids=[format,...players.map(p=>[p.id,p.kind,p.team,p.name].join(':'))].join(',');
 if(wrap.dataset.ids!==ids){
  wrap.dataset.ids=ids;wrap.replaceChildren();
  const opponent=players.find(p=>p!==me&&p.team!==me?.team);
  const featured=(alliance&&players.length===3?opponent:null)||players.find(p=>p.kind==='boss'&&p!==me)||opponent;
  if(me)wrap.append(makeBlockCard(me,'self',alliance));
  if(featured)wrap.append(makeBlockCard(featured,'featured',alliance));
  const others=players.filter(p=>p!==me&&p!==featured);
  if(others.length){
   const section=node('details','block-spectators'),gallery=node('div','board-gallery');
   section.open=!compactBlockGallery.matches;
   const summary=node('summary','','관전석');summary.append(node('small','',others.length+'명'));
   section.append(summary,gallery);
   for(const p of others)gallery.append(makeBlockCard(p,'',alliance));
   wrap.append(section);
  }
 }
 const cards=new Map(Array.from(wrap.querySelectorAll('.board-card'),card=>[card.dataset.id,card]));
 for(const p of players){
  const card=cards.get(p.id);if(!card)continue;
  const playNewInput=localInput?item=>{if(item===localInput)TetrisControls.play(item.action);}:null;
  const shown=!engine&&p===me&&pendingInputs.length?TetrisPrediction.predict(p,pendingInputs,playNewInput):p;
  card.classList.toggle('eliminated',!!shown.dead);
  drawBoard(card.querySelector('.playfield'),shown);
  if(p===me){
   displayedPieceSerial=shown.pieceSerial;
   if(p.stats){
    const top=p.grid.findIndex(row=>row.some(Boolean));
    TetrisControls.observeBoard(state.matchId,p.stats,top<0?0:p.grid.length-top,p.dead);
   }
   drawPreview(card.querySelector('.preview-hold'),shown.hold?[shown.hold]:[]);
   drawPreview(card.querySelector('.preview-next'),shown.queue?.slice(0,5)||[]);
   card.querySelector('[data-action=hold]').disabled=shown.holdUsed||shown.dead||!playing;
   setText(card.querySelector('.pending-preview strong'),shown.pending+'줄');
   card.querySelector('.pending-preview').classList.toggle('incoming',shown.pending>0);
  }
  const fields=card.querySelectorAll('.board-stats dd');
  fields.forEach(field=>setText(field,shown.stats?.[field.dataset.stat]||0));
 }
 if(!controls.children.length){
  const actions=[['left','왼쪽','←'],['down','한 칸 아래','↓'],['right','오른쪽','→'],['ccw','왼쪽 회전','Z'],['cw','오른쪽 회전','X'],['drop','즉시 낙하','Space']];
  const glyphs={left:'←',right:'→',down:'↓',ccw:'↶',cw:'↷'};
  for(const [key,label,shortcut] of actions){
   const b=node('button','block-key');b.type='button';b.dataset.action=key;
   b.setAttribute('aria-label',label);b.append(node('kbd','',shortcut));
   if(glyphs[key]){const icon=node('span','block-touch-icon',glyphs[key]);icon.setAttribute('aria-hidden','true');b.append(icon);}
   b.append(node('span','block-key-label',label));
   b.onclick=()=>{sendAction(key);wrap.querySelector('.self .playfield')?.focus({preventScroll:true});};controls.append(b);
  }
 }
 for(const b of controls.children)b.disabled=!me||me.dead||!playing;
}
const blockColors=['','#00d8f7','#5489ff','#ff923e','#ffda38','#86ed43','#c36aff','#ff5478','#849a93'];
function blockSurface(canvas){
 // Match the backing store to the displayed content box, including Retina and browser zoom.
 const ratio=window.devicePixelRatio||1;
 const width=Math.round(canvas.clientWidth*ratio),height=Math.round(canvas.clientHeight*ratio);
 if(!width||!height)return null;
 if(canvas.width!==width)canvas.width=width;
 if(canvas.height!==height)canvas.height=height;
 return canvas.getContext('2d');
}
function paintTile(ctx,value,x,y,width,height){
 const rim=Math.max(1,Math.round(Math.min(width,height)*.07));
 ctx.fillStyle=blockColors[value];ctx.fillRect(x,y,width-1,height-1);
 ctx.fillStyle='#ffffff75';ctx.fillRect(x,y,width-1,rim);ctx.fillRect(x,y+rim,rim,height-rim-1);
 ctx.fillStyle='#00181050';ctx.fillRect(x+rim,y+height-rim-1,width-rim-1,rim);
}
function drawPreview(canvas,kinds){
 const ctx=blockSurface(canvas);if(!ctx)return;
 const {width,height}=canvas,rows=canvas.classList.contains('preview-next')?5:1;
 ctx.clearRect(0,0,width,height);
 const rowHeight=height/rows,size=Math.max(1,Math.floor(Math.min(width/4.6,rowHeight/2.7,23*devicePixelRatio)));
 kinds.forEach((kind,index)=>{
  const shape=BlockArena.shapes[kind];if(!shape)return;
  const cells=[];shape.forEach((row,y)=>row.forEach((v,x)=>{if(v)cells.push({x,y,v});}));
  const xs=cells.map(c=>c.x),ys=cells.map(c=>c.y),minX=Math.min(...xs),minY=Math.min(...ys);
  const left=Math.round((width-(Math.max(...xs)-minX+1)*size)/2);
  const top=Math.round(index*rowHeight+(rowHeight-(Math.max(...ys)-minY+1)*size)/2);
  for(const c of cells)paintTile(ctx,c.v,left+(c.x-minX)*size,top+(c.y-minY)*size,size,size);
 });
}
function drawBoard(canvas,p){
 const ctx=blockSurface(canvas);if(!ctx)return;
 const spawnRows=Number.isSafeInteger(p.pieceSerial)?BlockArena.HIDDEN:0;
 const rows=20+spawnRows;
 const {width,height}=canvas,col=x=>Math.round(x*width/10),row=y=>Math.round(y*height/rows);
 ctx.fillStyle='#081511';ctx.fillRect(0,0,width,height);
 if(spawnRows){ctx.fillStyle='#112620';ctx.fillRect(0,0,width,row(spawnRows));}
 ctx.fillStyle='#21372e';
 for(let x=1;x<10;x++)ctx.fillRect(col(x),0,1,height);
 for(let y=1;y<rows;y++)ctx.fillRect(0,row(y),width,1);
 if(spawnRows){ctx.fillStyle='#406054';ctx.fillRect(0,row(spawnRows),width,1);}
 const square=(x,y,v)=>{
  if(y<0||y>=rows)return;
  const left=col(x),top=row(y);
  paintTile(ctx,v,left,top,col(x+1)-left,row(y+1)-top);
 };
 if(spawnRows)p.hiddenGrid?.forEach((line,y)=>line.forEach((v,x)=>{if(v)square(x,y,v);}));
 p.grid.forEach((line,y)=>line.forEach((v,x)=>{if(v)square(x,y+spawnRows,v);}));
 if(!p.dead&&p.current){
  p.current.m.forEach((line,y)=>line.forEach((v,x)=>{
   if(!v||!Number.isFinite(p.ghost))return;
   const gx=p.current.x+x,gy=p.ghost+y+spawnRows;if(gy<0||gy>=rows)return;
   const left=col(gx),top=row(gy),w=col(gx+1)-left,h=row(gy+1)-top;
   const edge=Math.max(1,Math.round(Math.min(w,h)*.06));
   ctx.fillStyle='#a4dac0';ctx.fillRect(left+1,top+1,w-2,h-2);
   ctx.fillStyle='#213a30';ctx.fillRect(left+edge+1,top+edge+1,Math.max(0,w-2*edge-2),Math.max(0,h-2*edge-2));
  }));
  p.current.m.forEach((line,y)=>line.forEach((v,x)=>{if(v)square(p.current.x+x,p.current.y+y-BlockArena.HIDDEN+spawnRows,v);}));
 }
 if(p.dead){
  ctx.fillStyle='#06120ed9';ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#fff0d8';ctx.font='bold '+Math.round(width*.17)+'px "Sebang Gothic 2",sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('탈락',width/2,height/2);
 }
}
async function sendAction(action){
 if(!state||state.phase!=='playing'||action.length>100)return;
 if(state.game==='tetris'){
  if(engine){
   if(engine.act(session.playerId,action,engine.blockSeries?.round))TetrisControls.play(action);
   recordActions.push({playerId:session.playerId,action,at:Date.now()});updateGame(engine.snapshot());
  }else if(latestMatch?.status==='playing'&&(!latestMatch.blockSeries||latestMatch.blockSeries.phase==='playing')&&latestMatch.players.some(p=>p.id===session.playerId&&!p.dead))queueInput(action);
  return;
 }
 if(!currentWord||currentWord.status!=='playing'||currentWord.turnId!==session.playerId)return;
 if(!pendingAnswerSound||pendingAnswerSound.matchId!==state.matchId||pendingAnswerSound.deadline!==currentWord.deadline){
  pendingAnswerSound={matchId:state.matchId,round:currentWord.round,deadline:currentWord.deadline,
   after:currentWord.submissions?.at(-1)?.id??0,words:new Set()};
 }
 pendingAnswerSound.words.add(action.trim().normalize('NFC'));
 if(engine){
  engine.act(session.playerId,action,currentWord.deadline);recordActions.push({playerId:session.playerId,action,at:Date.now()});
  updateGame(engine.snapshot());
  return true;
 }
 return !!await invoke('action',{matchId:state.matchId,action,turnDeadline:currentWord.deadline});
}
window.addEventListener('keydown',e=>{
 if(e.key!=='Backspace'||e.isComposing||e.keyCode===229||room.hidden||state?.phase!=='playing'||state.game!=='word')return;
 const field=e.target;
 if(field.isContentEditable)return;
 if(field.matches?.('textarea,input:not([type]),input[type=text],input[type=search],input[type=password]')&&
    !field.disabled&&!field.readOnly&&field.value.length)return;
 // A held key can move to the page when a turn change disables the word field.
 e.preventDefault();
},true);
for(const type of ['keydown','keyup'])window.addEventListener(type,event=>{
 if(rhythmFrame.hidden||event.defaultPrevented)return;
 const speedKey=event.code==='PageUp'||event.code==='PageDown';
 if(type==='keydown'&&(document.querySelector('dialog[open]')||event.target.isContentEditable||
    event.target.closest?.('input,textarea,select')||(!speedKey&&event.target.closest?.('a,button'))))return;
 if(rhythmBridge()?.playKey(event))event.preventDefault();
});
window.addEventListener('blur',()=>{if(!rhythmFrame.hidden)rhythmBridge()?.releaseKeys();});
window.addEventListener('keydown',e=>{if(!state||state.phase!=='playing'||state.game!=='tetris'||document.querySelector('#arenaEventDesk[open]')||e.target.closest?.('input,button,select,textarea'))return;
 const action={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'cw',KeyX:'cw',KeyZ:'ccw',KeyC:'hold',ShiftLeft:'hold',Space:'drop'}[e.code];
 if(action){e.preventDefault();if(!e.repeat||['left','right','down'].includes(action))sendAction(action);}
});
async function respondToMentions(){
 if(mentionProcessing||Date.now()<nextMentionAt)return;
 const owner=session;
 mentionProcessing=true;
 try{
  const {retryAfter,speech}=await api('nari-reply',{voice:$('nariVoiceEnabled').checked});
  if(session!==owner)return;
  if(retryAfter)nextMentionAt=Date.now()+retryAfter;
  if(speech?.ticket)announce(speech.text,()=>session===owner,false,speech.ticket);
 }catch{nextMentionAt=Date.now()+1500;}
 finally{mentionProcessing=false;}
}
async function poll(){
 if(!session||polling)return;polling=true;const owner=session;
 const sent=performance.now();
 try{const res=await fetch('/api/room/state?code='+encodeURIComponent(session.code),{headers:{Authorization:'Bearer '+session.token,...roomViewHeaders()},cache:'no-store',signal:AbortSignal.timeout(6000)});const data=await readRoomResponse(res);
  if(session!==owner)return;
  if(!res.ok){if(window.ArenaEvent.banned(data))return;if(res.status===401||res.status===404){$('code').value=owner.code;updateEntryTeam();showEntry();}report(data.error);return;}
  sampleRhythmClock(data,sent);
  apply(data);
  if(notice.textContent===reconnectNotice)notice.textContent='';
  if(engine&&state.phase==='playing')for(const action of state.actions||[]){
   if(action.seq<=processed)continue;
   engine.act(action.playerId,action.action,engine.blockSeries?action.round:action.turnDeadline,action.pieceSerial);
   recordActions.push({...action,at:Date.now()});
   processed=action.seq;
   if(action.clientId)inputAcks[action.playerId]={clientId:action.clientId,seq:action.clientSeq};
  }
 }catch{if(session===owner)report(reconnectNotice);}finally{polling=false;}
}
window.addEventListener('online',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
let nextPoll=0,endingMatch=null;
setInterval(()=>{if(session&&Date.now()>=nextPoll){const live=state?.phase==='playing';nextPoll=Date.now()+(live&&state.game==='territory'?200:live&&state.game==='tetris'?(engine?120:250):500);poll();}},100);
setInterval(async()=>{
 if(!engine&&state?.phase==='playing'&&state.game==='word')drawWordClock();
 if(!engine||!state||state.phase!=='playing')return;
 const ready=state.wordReadiness;
 if(engine.game==='word'&&engine.roundLimit===7&&engine.status==='break'&&ready?.round===engine.round&&ready.started)engine.nextRound(state.players);
 const blockReady=state.roundReadiness,blockSeries=engine.blockSeries;
 if(blockSeries?.roundLimit===5&&blockSeries.phase==='break'&&blockReady?.round===blockSeries.round&&blockReady.started)engine.startNextRound(Date.now(),state.players);
 engine.tick();const snapshot=engine.snapshot();if(snapshot.game==='tetris')snapshot.inputAcks={...inputAcks};updateGame(snapshot);
 if(snapshot.game==='tetris'&&snapshot.audioSequence>announcedAudio){
  announcedAudio=snapshot.audioSequence;const source=engine,owner=session;
  announce(snapshot.audioLine,()=>session===owner&&(engine===source&&source.audioSequence===snapshot.audioSequence||snapshot.resultLine&&state?.phase==='lobby'));
 }
 const holdFinal=snapshot.warmup===true||isWordFinal(snapshot)||Boolean(blockSeries?.roundLimit);
 if(snapshot.status==='finished'&&!holdFinal){
  if(!completedAt)completedAt=Date.now();
  if(Date.now()-completedAt>6000){
   const matchId=state.matchId;
   if(endingMatch===matchId)return;
   endingMatch=matchId;completedAt=Date.now()-4000;
   try{await invoke('end',{matchId});}finally{if(endingMatch===matchId)endingMatch=null;}
   return;
  }
 }
 const snapshotKey=snapshot.game==='word'?[wordClockIdentity(snapshot),snapshot.notice,snapshot.decisions.at(-1)?.id,snapshot.submissions.at(-1)?.id,processed].join('|'):
  blockSeries?.roundLimit&&['break','finished'].includes(blockSeries.phase)?'tetris|'+blockSeries.phase+'|'+blockSeries.round+'|'+processed:'';
 if(snapshot.status==='finished'&&holdFinal&&snapshotKey===lastSnapshotKey)return;
 const interval=snapshotKey&&snapshotKey===lastSnapshotKey?4000:200;
 if(Date.now()-lastSnapshot<interval||sending)return;sending=true;lastSnapshot=Date.now();
 const checkpoint=engine.game==='word'||engine.blockSeries?{...engine.checkpoint(),processed}:undefined;
 if(checkpoint)saveWordProgress(snapshot);
 const matchId=state.matchId;
 try{await api('snapshot',{matchId,match:snapshot,ack:processed,checkpoint});if(state?.matchId===matchId)lastSnapshotKey=snapshotKey;}
 catch(error){if(state?.matchId===matchId)report(error.message);}finally{sending=false;}
},50);
if(session)poll();
})();

