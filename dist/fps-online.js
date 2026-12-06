import {bindAimButtons, normalFov, scopeFov, scopeSensitivity} from './fps-scope.js?v=toggle-1';
import {releaseHeaders,readRoomResponse,switchRoomRelease} from './match-release.mjs';
import {waitForFpsIce} from './fps-ice.mjs';
import {landscapePlay} from './fps-landscape.js?v=polite-copy-1';
import * as THREE from './vendor/three.module.js';
import {buildBlockoutScene} from './fps-blockout-scene.js?v=studio-matte-1';
import {setupSpectator,selectedPov,spectatorStatus,showSpectator,receivePov,createPovBroadcaster} from './fps-spectator.js?v=next-round-entry';
import {createCombatCharacter,createWeaponModel,disposeSceneObject,equipCombatCharacter,updateCombatCharacter} from './fps-characters.js?v=viewer-roster-12';
import {CombatAudio,FootstepTracker} from './fps-audio.js?v=studio-foley-1';
import {broadcastPovSound,receivePovSound} from './fps-pov-audio.js';
import {fpsKda,fpsContributionPoints,individualFpsRow,fpsComparisonLabel,fpsOnlinePlayMs,fpsOnlineCountdownMs,summarizeFpsKda} from './fps-kda.mjs?v=fps-award-comparison-1';

const $=id=>document.getElementById(id),canvas=$('view');
let session;try{session=JSON.parse(sessionStorage.getItem('arenaRoomSession')||'null');}catch{}
if(!session)location.replace('lobby.html');
let rtcConfig=null,relayRequest=null,ejected=false;
async function ensureRelay(){
 if(rtcConfig)return;
 if(room?.localRehearsal){
  rtcConfig={iceServers:[]};
  return;
 }
 if(!relayRequest)relayRequest=post('fps-relay').then(relay=>{
  rtcConfig={iceServers:relay.iceServers,iceTransportPolicy:'relay'};
 }).finally(()=>{relayRequest=null;});
 await relayRequest;
}
let room=null,isHost=false,match=null,snapshot=null,scene=null,camera=null,renderer=null,weaponModel=null,modelById=new Map(),seed=0,startAt=0,started=false,connectionAllowed=false,connectionAt=0,sessionActive=false,ending=false,polling=false,offerSeen='',guestPeer=null,guestChannel=null,lastFrame=performance.now(),lastInputSent=0,lastStateSent=0,localYaw=0,localPitch=0,localPos=null,localSpawn=0,lastHp=100,lastEvents=new Set(),lookDrag=null,mouseFire=false,stick={x:0,z:0},touchFire=false,touchSprint=false,touchCrouch=false;
const pressed=new Set(),peers=new Map(),readyPlayers=new Set(),touch=matchMedia('(pointer:coarse)').matches,audio=new CombatAudio(),steps=new FootstepTracker(),grenadeModels=new Map(),visualEffects=[],effectSeen=new Set();
const scopeButton=document.querySelector('[data-action=scope]');
const fireButton=document.querySelector('[data-action=fire]'),throwButton=document.querySelector('[data-action=grenade]');
const slotButtons=[...document.querySelectorAll('[data-slot]')];
const slotKeys={Digit1:'primary',Digit2:'pistol',Digit3:'knife',Digit4:'grenade'};
const heldModels=new Map();
let currentWeapon='',shownPrimary='',primaryPreference='rifle';
try{if(localStorage.getItem('arenaFPSPrimary')==='sniper')primaryPreference='sniper';}catch{}
const primaryRadios=[...document.querySelectorAll('[name=primary]')];
for(const radio of primaryRadios){
 radio.checked=radio.value===primaryPreference;
 radio.addEventListener('change',()=>{
  if(!radio.checked)return;
  primaryPreference=radio.value;
  try{localStorage.setItem('arenaFPSPrimary',primaryPreference);}catch{}
  if(started&&room?.fpsConfig.weapon==='studio')command('primary:'+primaryPreference);
 });
}
const aim=bindAimButtons(canvas,{
 canPlay:()=>controlsActive()&&snapshot?.actors.some(a=>a.roomId===session.playerId&&a.hp>0),
 canScope:()=>currentWeapon==='sniper',
 setFire:value=>{mouseFire=value;}
});
const text=(id,value)=>{const el=$(id),s=String(value);if(el.textContent!==s)el.textContent=s;};
let hitUntil=0,hurtUntil=0,shotAt=-1000,hurtAt=-1000,lastMapAt=0;
const bodies=[];
const aimRay=new THREE.Vector3();
let readyInLandscape=false,lastSnapshotAt=0;
const roundRules={playMs:fpsOnlinePlayMs,countdownMs:fpsOnlineCountdownMs,summarize:summarizeFpsKda};
const resultsPanel=$('fpsResults'),formatKda=value=>value.toFixed(2);
const liveBoard=$('fpsLiveBoard'),liveStatsButton=$('stats');
let lastLiveRows='';
const broadcastPov=createPovBroadcaster();
setupSpectator(id=>{
 audio.stop();
 send(guestChannel,{type:'watch',id});
},async value=>{
 await post('chat',{text:value});void poll();
});
const contributionUi=window.ArenaContributionView.create($('fpsContribution'),()=>{
 releaseControls();
 if(document.pointerLockElement)document.exitPointerLock?.();
},$('fpsSkillResult'));
let pendingGo=false,publishingResult=false,localResult=null,resultDeadline=null,resultVersion=null,liveKda=null;
let guestReply=null;
const channelOpenTimeoutMs=60000;
const landscape=landscapePlay({
 exitLabel:'대기실로',onExit:()=>$('end').click(),
 onChange:blocked=>{
  if(blocked)releaseControls();
  else if(readyInLandscape)enterGame();
 }
});
function releaseControls(){
 setLiveBoard(false);
 aim.reset();pressed.clear();lookDrag=null;mouseFire=false;touchFire=false;touchSprint=false;touchCrouch=false;stick={x:0,z:0};
}
function controlsActive(){return started&&sessionActive&&!ending&&!document.hidden&&!landscape.blocked()&&!document.querySelector('dialog[open]')&&$('overlay').hidden;}
function status(value){text('status',value)}
function localHostRound(){
 return isHost&&(room.matchFormat==='duel'||room.matchFormat==='alliance'&&!room.players.some(p=>!p.host&&needsConnection(p)));
}
function needsConnection(player){return !player.bot&&!player.inLobby&&!(room.localRehearsal&&player.rehearsalBot);}
function openFinalBoard(){
 ending=true;sessionActive=false;releaseControls();landscape.stop();
 if(document.pointerLockElement)document.exitPointerLock?.();
 location.replace('lobby.html');
}
function teamName(team){
 if(room.matchFormat==='alliance')return team==='blue'?'AI 팀':'시청자 팀';
 return team==='blue'?'요망 팀':'나리 팀';
}
async function post(path,data={}){
 const timeout=path==='signal'&&data.offerId?AbortSignal.timeout?.(10000):undefined;
 const r=await fetch('/api/room/'+path,{method:'POST',keepalive:path==='fps-finish',headers:{'Content-Type':'application/json',...releaseHeaders},signal:timeout,body:JSON.stringify({code:session.code,token:session.token,...data})});
 const body=await r.json();if(!r.ok){window.ArenaEvent.banned(body);throw Error(body.error||'요청을 처리하지 못했습니다.');}return body;
}
async function getRoom(){const r=await fetch('/api/room/state?code='+encodeURIComponent(session.code),{headers:{Authorization:'Bearer '+session.token,...releaseHeaders},cache:'no-store'});const data=await readRoomResponse(r);if(!r.ok){window.ArenaEvent.banned(data);throw Error(data.error||'대기실 연결이 끊어졌습니다.');}return data;}
function resultNode(tag,value){
 const node=document.createElement(tag);
 if(value!==undefined)node.textContent=String(value);
 return node;
}
function drawLiveBoard(actors){
 const rows=actors.map(({roomTeam,roomId,name,stats})=>[roomTeam,roomId,name,stats.kills,stats.deaths,stats.assists]);
 const signature=JSON.stringify(rows);
 if(lastLiveRows===signature)return;
 lastLiveRows=signature;
 const table=liveBoard.querySelector('table');
 for(const group of Array.from(table.tBodies))group.remove();
 for(const team of ['blue','red']){
  const group=table.createTBody(),heading=resultNode('th',teamName(team));
  group.dataset.team=team;heading.scope='rowgroup';heading.colSpan=5;
  group.insertRow().append(heading);
  for(const [side,id,name,kills,deaths,assists] of rows){
   if(side!==team)continue;
   const row=group.insertRow(),label=resultNode('th',name);
   label.scope='row';
   if(id===session.playerId){row.dataset.self='';label.append(resultNode('small','나'));}
   row.append(label,...[kills,deaths,assists,formatKda(fpsKda({kills,deaths,assists}))].map(value=>resultNode('td',value)));
  }
 }
}
function setLiveBoard(open){
 if(open&&(!controlsActive()||!snapshot))return;
 liveBoard.hidden=!open;
 liveStatsButton.setAttribute('aria-expanded',String(open));
 if(open)drawLiveBoard(snapshot.actors);
}
function appendRoundComparisons(section,players,comparisons,round){
 const list=resultNode('dl');
 for(const player of players){
  const comparison=comparisons[player.id];
  if(!comparison||comparison.round!==round)continue;
  const entry=resultNode('div'),outcome=resultNode('dd',fpsComparisonLabel(comparison));
  outcome.className='fps-vs-result';
  entry.append(resultNode('dt',player.name),outcome);list.append(entry);
 }
 if(!list.childElementCount)return;
 const summary=resultNode('section');summary.className='fps-award-comparison';
 const heading=resultNode('h3',room.eventMode==='official'?'인류의 반격상':'인류의 반격상 · 모의 비교');
 const description=resultNode('p','각 출전자의 KDA를 같은 라운드의 요망·나리와 비교합니다.');
 summary.append(heading,description,list);section.append(summary);
}
function renderResultTeams(target,result,round){
 const alliance=room.matchFormat==='alliance',credit=room.contribution?.fpsRound;
 const players=result.rows.map(individualFpsRow).filter(Boolean);
 const teams=['blue','red'].map(team=>{
  const section=resultNode('section'),header=resultNode('h2',teamName(team));
  section.dataset.team=team;
  const ratio=resultNode('strong',result.teams[team].kills);
  ratio.setAttribute('aria-label','팀 처치 수 '+ratio.textContent);
  header.append(ratio);
  const table=resultNode('table'),thead=table.createTHead().insertRow(),tbody=table.createTBody();
  table.setAttribute('aria-label',teamName(team)+' 경기 기록');
  const showCredit=alliance&&team==='red'&&(isHost||result.rows.some(p=>p.team===team&&p.id===session.playerId));
  const showReference=alliance&&team==='blue';
  table.classList.toggle('fps-rating-table',alliance);
  const labels=['참가자','처치','데스','도움',alliance?'이번 라운드 평점':'KDA'];
  if(showReference)labels.push('누적 평점');
  if(showCredit)labels.push('FPS 누적 기여도');
  for(const label of labels){
   const cell=resultNode('th',label);cell.scope='col';
   if(label==='이번 라운드 평점')cell.title='두 팀 모두 처치·데스·도움으로 계산한 100점 만점 평점입니다.';
   if(label==='누적 평점')cell.title='이 라운드까지 받은 평점의 합계와 출전한 라운드의 만점 합계입니다.';
   thead.append(cell);
  }
  const rows=players.filter(row=>row.team===team)
   .sort((a,b)=>b.kills-a.kills||b.assists-a.assists||a.deaths-b.deaths);
  for(const player of rows){
   const row=tbody.insertRow(),name=resultNode('th',player.name);
   name.scope='row';
   if(player.id===session.playerId)row.dataset.self='';
   row.append(name,...[player.kills,player.deaths,player.assists].map(value=>resultNode('td',value)));
   const rating=resultNode('td',alliance?fpsContributionPoints(player)+'점':formatKda(fpsKda(player)));
   rating.classList.toggle('fps-round-rating',alliance);
   row.append(rating);
   if(showReference){
    const reference=credit?.round===round&&Object.values(credit?.opponents??{}).find(p=>p?.id===player.id);
    const hasReference=reference?.rounds>0&&Number.isFinite(reference.ratingSum);
    const cell=resultNode('td',hasReference?reference.ratingSum+' / '+(100*reference.rounds)+'점':'—');
    if(hasReference)cell.title=reference.rounds+'라운드 출전 · 평균 '+reference.averageRating+'점';
    row.append(cell);
   }
   if(showCredit){
    const visible=isHost||player.id===session.playerId;
    const total=credit?.round===round&&visible?credit?.totals?.[player.id]:undefined;
    const cell=resultNode('td',Number.isFinite(total)?total+'점':'—');
    cell.classList.toggle('fps-earned',Number.isFinite(total));row.append(cell);
   }
  }
  section.append(header,table);
  if(showCredit&&result!==localResult&&credit?.comparisons)appendRoundComparisons(section,rows,credit.comparisons,round);
  return section;
 });
 target.replaceChildren(...teams);
}
function presentResult(result,returnAt,serverTime){
 if(Number.isFinite(returnAt))resultDeadline=performance.now()+Math.max(0,returnAt-serverTime);
 const version=JSON.stringify([returnAt,room.match?.status,room.match?.awaitingNextRound,room.contribution?.fpsRound]);
 if(resultVersion===version&&!resultsPanel.hidden)return;
 const first=resultsPanel.hidden;resultVersion=version;
 ending=true;sessionActive=false;readyInLandscape=false;
 audio.stop();steps.reset();
 releaseControls();if(document.pointerLockElement)document.exitPointerLock?.();landscape.stop();
 if($('fpsRecapDialog').open)$('fpsRecapDialog').close();
 for(const id of ['hud','menu','overlay','touch','fpsWatch','fpsPrevious'])$(id).hidden=true;
 text('fpsResultsRound',room.match?.round?'FPS · '+room.match.round+' / '+room.match.roundLimit+' 라운드':'FPS 경기 결과');
 text('fpsResultsTitle',result.winner==='draw'?'무승부':teamName(result.winner)+' 승리');
 $('fpsCreditMode').hidden=room.matchFormat!=='alliance'||room.eventMode==='official';
 $('fpsContinue').hidden=!isHost||!room.match?.awaitingNextRound;
 renderResultTeams($('fpsResultsTeams'),result,room.match?.round);
 resultsPanel.hidden=false;updateResultTimer();
 if(first)$('fpsResultsTitle').focus({preventScroll:true});
}
function updateResultTimer(){
 if(room.match?.awaitingNextRound){text('fpsResultsReturn',isHost?'':'진행자가 다음 라운드를 준비하고 있습니다.');return;}
 if(resultDeadline===null){text('fpsResultsReturn','경기 결과를 저장하고 있습니다.');return;}
 const seconds=Math.max(0,Math.ceil((resultDeadline-performance.now())/1000));
 if(room.matchFormat==='alliance'){text('fpsResultsReturn','다음 출전 조가 입장합니다.');return;}
 text('fpsResultsReturn',seconds?'대기실로 돌아가기까지 '+seconds+'초':'대기실로 이동하고 있습니다.');
}
let lastRecap='';
function showPreviousCredit(){
 const previous=room.match?.previousResult;
 $('fpsPrevious').hidden=!previous;
 const credit=room.contribution?.fpsRound;
 const key=JSON.stringify([previous?.round,credit]);
 if(lastRecap===key)return;
 lastRecap=key;
 const panel=$('fpsEntryCredit');
 const watch=$('fpsWatchCredit');watch.hidden=true;
 panel.hidden=true;panel.replaceChildren();
 if(!previous||credit?.round!==previous.round)return;
 const label=room.eventMode==='official'?'기여도':'모의 기여도';
 const own=credit.entries[session.playerId],total=credit.totals[session.playerId];
 if(Number.isFinite(total)){
  const gain=Number.isFinite(own)?previous.round+'라운드 +'+own+'점 · ':'';
  watch.textContent='내 '+label+'　'+gain+'FPS 누적 '+total+'점';watch.hidden=false;
 }
 const visible=previous.rows.filter(p=>Number.isFinite(credit.entries[p.id]));
 if(!visible.length)return;
 panel.append(resultNode('strong',previous.round+'라운드 '+label));
 for(const p of visible)panel.append(resultNode('span',p.name+'　+'+credit.entries[p.id]+'점 · FPS 누적 '+credit.totals[p.id]+'점'));
 panel.hidden=false;
}
$('fpsPrevious').onclick=()=>{
 const previous=room?.match?.previousResult;if(!previous)return;
 releaseControls();if(document.pointerLockElement)document.exitPointerLock?.();
 text('fpsRecapTitle',previous.round+'라운드 · '+(previous.winner==='draw'?'무승부':teamName(previous.winner)+' 승리'));
 $('fpsRecapMode').hidden=room.eventMode==='official';
 renderResultTeams($('fpsRecapTeams'),previous,previous.round);
 $('fpsRecapDialog').showModal();
};
$('fpsNext').onclick=async()=>{
 const button=$('fpsNext');
 if(!isHost||!room?.match?.awaitingNextRound||button.disabled)return;
 button.disabled=true;text('fpsNextStatus','');
 try{await post('fps-next',{matchId:room.matchId});location.reload();}
 catch(error){button.disabled=false;text('fpsNextStatus',error.message);}
};
async function publishResult(){
 if(!isHost||!localResult||publishingResult||room?.match?.status==='finished')return;
 publishingResult=true;
 const matchId=room.matchId;
 try{
  const next=await post('fps-finish',{matchId,rows:localResult.rows});
  if(room?.matchId!==matchId||next.matchId!==matchId)return;
  room=next;
  if(next.match?.finals){openFinalBoard();return;}
  contributionUi.render(window.ArenaEvent.contribution(next.contribution),session.playerId,true,next.skill,false);
  presentResult(next.match.results,next.match.resultsReturnAt,next.serverTime);
 }catch{/* The next state poll retries the same result. */}
 finally{publishingResult=false;}
}
async function gather(pc){
 if(room.fpsConnectionVersion===2)return waitForFpsIce(pc,room.localRehearsal);
 if(pc.iceGatheringState==='complete')return;
 await Promise.race([new Promise(resolve=>pc.addEventListener('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete')resolve();})),new Promise(resolve=>setTimeout(resolve,4000))]);
}
function roomSdp(sdp){
 const kind=room.localRehearsal?/ typ host(?: |$)/:/ typ relay(?: |$)/;
 const lines=sdp.split(/\r?\n/).filter(line=>!line.startsWith('a=candidate:')||kind.test(line));
 return lines.map(line=>{if(line.startsWith('a=candidate:'))return line.replace(/ raddr \S+ rport \d+/g,'');if(line.startsWith('c=IN IP4 '))return 'c=IN IP4 0.0.0.0';if(line.startsWith('c=IN IP6 '))return 'c=IN IP6 ::';if(line.startsWith('o='))return line.replace(/ IN IP4 \S+$/, ' IN IP4 0.0.0.0').replace(/ IN IP6 \S+$/, ' IN IP6 ::');return line;}).join('\r\n');
}
function send(channel,data){
 if(channel?.readyState!=='open'||channel.bufferedAmount>=250000)return;
 try{channel.send(JSON.stringify(data));}catch{/* A closed or congested peer can reconnect independently. */}
}
function wire(channel,peerId,spectator=false){
 channel.onmessage=event=>{
  if(room.fpsConnectionVersion===2&&!isHost&&guestChannel!==channel)return;
  let data;try{data=JSON.parse(event.data);}catch{return;}
  if(!data||ending)return;
  if(isHost){
   const rec=peers.get(peerId);
   if(rec?.channel!==channel)return;
   if(rec.spectator){
    if(data.type==='watch'&&room.players.some(p=>p.team==='red'&&p.id===data.id))rec.watchId=data.id;
    return;
   }
   if(data.type==='input')match?.inputFor(peerId,data.input);
   else if(data.type==='action')match?.request(peerId,data.action);
   else if(data.type==='ready'){
    if(!readyPlayers.has(peerId)&&room.fpsConfig.weapon==='studio')match?.request(peerId,data.primary==='sniper'?'primary:sniper':'primary:rifle');
    readyPlayers.add(peerId);if(sessionActive)send(channel,{type:'go',playMs:match.playMs});else maybeGo();
   }
  }else if(spectator){
   if(data.type==='pov')receivePov(data);
   else if(data.type==='pov-sound')receivePovSound(data,selectedPov(),audio);
  }else if(data.type==='init')init(data);
  else if(data.type==='state')receive(data);
  else if(data.type==='go'){
   setRoundLength(data.playMs);
   sessionActive=true;
  }
 };
 channel.onopen=()=>{
  if(room.fpsConnectionVersion===2&&(ending||(isHost?peers.get(peerId)?.channel:guestChannel)!==channel))return;
  if(spectator){
   if(!isHost){send(channel,{type:'watch',id:selectedPov()});spectatorStatus('출전자의 화면을 기다리고 있습니다.');}
   return;
  }
  if(isHost){
   if(started){send(channel,{type:'init',roster:room.players,hostId:room.hostId,weapon:room.fpsConfig.weapon,seed});send(channel,match.snapshot());}
   else maybeStart();
  }else status('연결됐습니다. 다른 참가자를 기다리고 있습니다.');
 };
 channel.onclose=()=>{
  if(ending)return;
  if(isHost){
   const rec=peers.get(peerId);if(rec?.channel!==channel)return;
   peers.delete(peerId);readyPlayers.delete(peerId);rec.pc.close();return;
  }
  if(guestChannel!==channel)return;
  if(spectator){spectatorStatus('관전 시점을 다시 연결하고 있습니다.');return;}
  if(!started)return;
  releaseControls();text('title','연결이 끊어졌습니다');status('대기실로 돌아갈 수 있습니다.');$('overlay').hidden=false;$('end').hidden=false;
 };
}
async function makeOffer(player,spectator=false){
 const matchId=room.matchId,pc=new RTCPeerConnection(rtcConfig),channel=pc.createDataChannel('arena');
 const attempt=room.fpsConnectionVersion===2?{
  offerId:crypto.randomUUID(),replacesOfferId:room.signals?.[player.id]?.offerId??null,connectionId:player.connectionId
 }:null;
 const rec={pc,channel,offerId:attempt?.offerId,answer:'',connectionId:player.connectionId,spectator,watchId:null};
 peers.set(player.id,rec);wire(channel,player.id,spectator);
 pc.addEventListener('connectionstatechange',()=>{
  if(!['failed','closed'].includes(pc.connectionState)||peers.get(player.id)!==rec)return;
  peers.delete(player.id);readyPlayers.delete(player.id);pc.close();
 });
 try{
  await pc.setLocalDescription(await pc.createOffer());await gather(pc);
  if(!ending&&room.matchId===matchId&&peers.get(player.id)===rec){
   rec.offer=roomSdp(pc.localDescription.sdp);
   await post('signal',{matchId,kind:'offer',playerId:player.id,sdp:rec.offer,...attempt});
   if(attempt)rec.openDeadline=Date.now()+channelOpenTimeoutMs;
  }
 }catch{
  if(peers.get(player.id)===rec){
   peers.delete(player.id);
   if(!ending&&room.matchId===matchId)status('연결 준비가 늦어지고 있습니다. 다시 시도합니다.');
  }
  pc.close();
 }
}
// Keep the peer and original SDP when only the HTTP acknowledgement was lost.
async function publishGuestAnswer(reply){
 if(reply.sending||Date.now()<reply.retryAt||guestReply!==reply||ending)return;
 reply.sending=true;
 try{
  await post('signal',reply.data);
  if(guestReply===reply)guestReply=null;
 }catch{
  reply.retryAt=Date.now()+1000;
 }finally{reply.sending=false;}
}
async function answerOffer(offer,offerId){
 const matchId=room.matchId,spectator=room.fpsSpectator;
 offerSeen=offerId??offer;
 guestReply=null;
 if(guestChannel)guestChannel.onclose=null;
 if(offerId)guestChannel=null;
 guestPeer?.close();
 const pc=new RTCPeerConnection(rtcConfig);guestPeer=pc;
 pc.ondatachannel=event=>{
  if(offerId&&(ending||guestPeer!==pc)){event.channel.close();return;}
  guestChannel=event.channel;wire(guestChannel,room.hostId,spectator);
 };
 try{
  await pc.setRemoteDescription({type:'offer',sdp:offer});await pc.setLocalDescription(await pc.createAnswer());await gather(pc);
  if(!ending&&room.matchId===matchId&&guestPeer===pc){
   const data={matchId,kind:'answer',sdp:roomSdp(pc.localDescription.sdp)};
   if(offerId){
    data.offerId=offerId;
    guestReply={data,sending:false,retryAt:0};
    await publishGuestAnswer(guestReply);
   }else await post('signal',data);
  }
 }catch{
  if(guestPeer===pc){
   offerSeen='';
   if(!ending&&room.matchId===matchId)status('연결 준비가 늦어지고 있습니다. 다시 시도합니다.');
  }
  pc.close();
 }
}
async function checkGuestOffer(){
 const signal=room.signals?.[session.playerId];
 if(!signal?.offer)return;
 const offerId=room.fpsConnectionVersion===2?signal.offerId:null;
 const key=room.fpsConnectionVersion===2?offerId:signal.offer;
 if(key&&key!==offerSeen){
  await ensureRelay();
  void answerOffer(signal.offer,offerId);
 }else if(guestReply&&offerId===guestReply.data.offerId){
  if(signal.answer===guestReply.data.sdp)guestReply=null;
  else void publishGuestAnswer(guestReply);
 }
}
async function applyPeerAnswer(playerId,signal){
 const rec=peers.get(playerId);
 if(!rec||!signal?.answer||signal.offer!==rec.offer||signal.answer===rec.answer||rec.pc.signalingState!=='have-local-offer')return;
 if(rec.offerId&&signal.offerId!==rec.offerId)return;
 try{
  await rec.pc.setRemoteDescription({type:'answer',sdp:signal.answer});
  rec.answer=signal.answer;
  if(rec.offerId)rec.openDeadline=Date.now()+channelOpenTimeoutMs;
 }catch(error){
  if(!rec.offerId)throw error;
  if(peers.get(playerId)===rec){
   peers.delete(playerId);readyPlayers.delete(playerId);rec.pc.close();
  }
 }
}
async function poll(){
 if(!session||ejected||polling)return;polling=true;
 try{const next=await getRoom();if(ejected||switchRoomRelease(next,()=>{ending=true;}))return;
  if(next.phase!=='playing'||next.game!=='fps'||next.match?.finals){openFinalBoard();return;}
  if(room&&room.matchId!==next.matchId){ending=true;releaseControls();if(document.pointerLockElement)document.exitPointerLock?.();location.reload();return;}
  if(room&&next.revision<room.revision)return;
  room=next;isHost=room.hostId===session.playerId;window.ArenaEvent.setRoom(room,session);
  $('fpsHeatNumber').hidden=!room.match?.round;
  if(room.match?.round)text('fpsHeatNumber',room.match.round+' / '+room.match.roundLimit+' 라운드');
  contributionUi.render(window.ArenaEvent.contribution(room.contribution),session.playerId,true,room.skill,false);
  if(room.match?.results){
   presentResult(room.match.results,room.match.resultsReturnAt,room.serverTime);return;
  }
  if(localResult){void publishResult();return;}
  showPreviousCredit();
  if(room.fpsSpectator){
   if($('fpsWatch').hidden)void audio.resume();
   $('overlay').hidden=true;showSpectator(room);
   await checkGuestOffer();
   return;
  }
  if(!connectionAllowed){
   const studio=room.fpsConfig.weapon==='studio';
   $('primaryChoice').hidden=!studio;
   const help=document.querySelector('.touch-help');help.hidden=!touch;
   if(touch)help.textContent=studio?'가로 화면에서 왼쪽으로 이동하고 오른쪽으로 조준해 주세요. 상단의 장비를 누르면 전환됩니다.': ['rifle','pistol','sniper'].includes(room.fpsConfig.weapon)?'기기를 가로로 돌려 주세요. 화면 왼쪽에서 이동하고 오른쪽에서 조준합니다. 적을 겨누면 자동으로 발사합니다.':'기기를 가로로 돌려 주세요. 화면 왼쪽에서 이동하고 오른쪽에서 조준해 주세요.';
   if(studio){
    text('title',room.match?.round?'FPS · '+room.match.round+' / '+room.match.roundLimit+' 라운드':'온에어 스튜디오');
    const previous=room.match?.previousResult;
    const recap=previous?previous.round+'라운드 '+(previous.winner==='draw'?'무승부':teamName(previous.winner)+' 승리')+' ('+previous.teams.blue.kills+' 대 '+previous.teams.red.kills+'). ':'';
    const lineup=room.match?.round?room.players.filter(p=>p.team==='red').map(p=>p.name).join(' · '):'';
    status(recap+(lineup?'시청자 팀 출전 선수는 '+lineup+'입니다. ':'')+'이번 라운드에서 사용할 주무기를 골라 주세요.');text('connect','경기 입장');
   }else if(localHostRound()){
    text('title','나리와 1대1');status('경기 입장을 눌러 주세요.');text('connect','경기 입장');
   }else{
    text('title','중계 연결 안내');status('경기는 중계 서버를 통해 연결됩니다.');
   }
   $('connect').hidden=false;$('end').hidden=false;return;}
  if(isHost){
   const players=room.players.filter(p=>!p.host&&needsConnection(p));
   const spectators=(room.fpsSpectators||[]).filter(needsConnection);
   const connections=[...players,...spectators];
   for(const [id,rec] of peers){
    const expired=rec.openDeadline&&Date.now()>rec.openDeadline&&rec.channel.readyState!=='open';
    if(!expired&&connections.some(p=>p.id===id&&p.connectionId===rec.connectionId)&&rec.spectator===spectators.some(p=>p.id===id))continue;
    peers.delete(id);readyPlayers.delete(id);rec.channel.onclose=null;rec.pc.close();
   }
   if(match)match.syncRoster(room.players);
   maybeGo();
   maybeStart();
   if(connections.length)await ensureRelay();
   for(const p of connections){
    if(!peers.has(p.id))void makeOffer(p,spectators.some(s=>s.id===p.id));
    await applyPeerAnswer(p.id,room.signals?.[p.id]);
   }
  }
  else await checkGuestOffer();
  if(!started&&connectionAt&&Date.now()-connectionAt>20000){
   if(room.fpsConnectionVersion!==2)status('연결이 지연되고 있습니다. 중계 서버에 연결할 수 있는지 확인해 주세요. 진행자는 경기를 종료한 뒤 다시 시도해 주세요.');
   else if(!isHost&&guestChannel?.readyState!=='open')status('중계 연결을 기다리고 있습니다. 이번 라운드 출전자 모두 경기 입장을 눌렀는지 확인해 주세요.');
  }
 }catch(e){status('대기실에 다시 연결하고 있습니다.');}finally{polling=false;}
}
function maybeStart(){if(started||!isHost||!room)return;const humans=room.players.filter(p=>!p.host&&needsConnection(p));const ready=humans.filter(p=>peers.get(p.id)?.channel.readyState==='open').length;if(!localHostRound())status(`참가자 연결 중 ${ready+1} / ${humans.length+1}`);if(ready!==humans.length)return;seed=crypto.getRandomValues(new Uint32Array(1))[0];const initData={type:'init',roster:room.players,hostId:room.hostId,weapon:room.fpsConfig.weapon,seed};init(initData);for(const rec of peers.values())if(!rec.spectator)send(rec.channel,initData);}
async function maybeGo(){
 if(!started||sessionActive||pendingGo||ending||!isHost||!room)return;
 const humans=room.players.filter(needsConnection);
 if(humans.some(p=>!readyPlayers.has(p.id)))return;
 pendingGo=true;const matchId=room.matchId;
 try{
  const next=await post('fps-go',{matchId});
  if(ending||room?.matchId!==matchId||next.matchId!==matchId)return;
  setRoundLength(next.match.playEndsAt-next.match.playStartsAt);
  startAt=performance.now()+next.match.playStartsAt-next.serverTime-match.countdown;
  sessionActive=true;
  for(const rec of peers.values())if(!rec.spectator)send(rec.channel,{type:'go',playMs:match.playMs});
 }catch{/* Keep waiting for the shared start if the room is reconnecting. */}
 finally{pendingGo=false;}
}
function setRoundLength(playMs){
 if(!match||!Number.isFinite(playMs)||playMs<=0)return;
 match.playMs=playMs;
 match.duration=match.countdown+playMs;
}
function init(data){
 if(started)return;started=true;
 try{match=new OnlineFPS.OnlineMatch(data.roster,data.hostId,data.weapon,data.seed,roundRules);
 const studio=data.weapon==='studio';
 if(studio&&isHost)match.request(session.playerId,'primary:'+primaryPreference);
 $('stage').classList.toggle('studio',studio);$('weaponSlots').hidden=!studio;$('primaryChoice').hidden=true;
 text('blueName',teamName('blue'));text('redName',teamName('red'));
 setupScene();startAt=performance.now();const actor=match.participantActors.get(session.playerId);localYaw=actor.yaw;localPitch=actor.pitch;localPos={...actor};localSpawn=actor.spawnSerial;$('hud').hidden=false;$('menu').hidden=false;
 $('touchHint').textContent=match.weapon.reloadMs?'오른쪽을 밀어 조준 · 적을 겨누면 자동 발사':'오른쪽을 밀어 조준';$('end').hidden=false;enterGame();}
 catch(e){console.error(e);text('title','3D 화면을 열 수 없습니다');status('브라우저의 그래픽 가속 설정을 확인해 주세요.');$('end').hidden=false;}
}
function setupScene(){
 renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(76,1,.06,130);camera.rotation.order='YXZ';scene.add(camera);
 buildBlockoutScene(scene,match.map);
 showHeldWeapon(match.weapon.id);
 const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};new ResizeObserver(resize).observe(canvas);resize();
}
function syncActorAppearance(actor){
 const previous=modelById.get(actor.id);
 const type=actor.character??(actor.boss?'boss':actor.host?'yomang':actor.roomTeam===match.hostTeam?'bot':'bot-enemy');
 if(previous?.character===type)return;
 let label=previous?.nameplate;
 if(previous){
  label.removeFromParent();
  // Death poses share the model's geometry until they leave the scene.
  for(let i=bodies.length-1;i>=0;i--)if(bodies[i].source===previous){
   scene.remove(bodies[i].body);bodies.splice(i,1);
  }
  for(const held of previous.weaponModels?.values()??[])if(held.weapon!==previous.weapon)disposeSceneObject(held.weapon);
  disposeSceneObject(previous.root);
 }
 if(!label){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
  label=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),depthTest:true}));
  label.scale.set(1.1,.27,1);
 }
 const model=createCombatCharacter(type,actor.weapon??match.weapon.id,false);
 // The tallest tuft must clear the nameplate, including after a seat changes hands.
 const headTop=new THREE.Box3().setFromObject(model.rig.root).max.y;
 model.labelHeight=Math.max(2.1,headTop+label.scale.y/2+.045);
 label.position.y=model.labelHeight;
 model.nameplate=label;model.labelTexture=label.material.map;model.labelCanvas=model.labelTexture.image;
 model.root.add(label);scene.add(model.root);modelById.set(actor.id,model);
}
function showHeldWeapon(id){
 if(currentWeapon===id)return;
 aim.reset();
 weaponModel?.removeFromParent();
 if(!heldModels.has(id)){
  const model=createWeaponModel(id,0x83bce7).weapon;
  model.position.set(.25,-.22,-.7);model.scale.setScalar(.7);model.rotation.y=Math.PI;
  heldModels.set(id,model);
 }
 weaponModel=heldModels.get(id);camera.add(weaponModel);currentWeapon=id;
 scopeButton.hidden=id!=='sniper';
 fireButton.textContent=id==='knife'?'휘두르기':id==='grenade'?'던지기':'발사';
}
function showHit(kind,label,duration){
 const hit=$('hit');
 if(!kind.endsWith('kill')&&hit.dataset.kind?.endsWith('kill')&&performance.now()<hitUntil)return;
 hit.dataset.kind=kind;text('hitText',label);hit.hidden=false;hitUntil=performance.now()+duration;
}
function showHurt(amount){
 text('hurtText','피격 −'+amount);$('hurtText').hidden=false;$('damage').hidden=false;hurtUntil=performance.now()+720;
}
function receive(s){
 if(s.status==='finished'){
  if(!localResult&&resultsPanel.hidden){
   const rows=isHost?match.resultRows():s.actors.map(a=>({id:a.roomId,seat:a.seat,name:a.name,team:a.roomTeam,
    kills:a.stats.kills,deaths:a.stats.deaths,assists:a.stats.assists,damageDealt:a.stats.damageDealt,damageTaken:a.stats.damageTaken}));
   localResult={rows,...summarizeFpsKda(rows)};
   presentResult(localResult,null);
   void publishResult();
  }
  return;
 }
 if(ending)return;
 const firstSnapshot=!snapshot;snapshot=s;lastSnapshotAt=performance.now();
 if(!liveBoard.hidden){
  if(controlsActive())drawLiveBoard(s.actors);
  else setLiveBoard(false);
 }
 liveKda=summarizeFpsKda(s.actors.map(a=>({team:a.roomTeam,...a.stats}))).teams;
 const own=s.actors.find(a=>a.roomId===session.playerId);if(!own)return;
 if(firstSnapshot){localPos={...own};localYaw=own.yaw;localPitch=own.pitch;localSpawn=own.spawnSerial;lastHp=own.hp;}
 const respawned=own.spawnSerial!==localSpawn;
 if(own.hp<=0||respawned)aim.reset();
 if(respawned){
  localSpawn=own.spawnSerial;localPos={...own};localYaw=own.yaw;localPitch=own.pitch;
  mouseFire=false;touchFire=false;pressed.delete('Space');hurtUntil=0;
 }
 for(const [id,model] of modelById)if(!s.actors.some(a=>a.id===id))model.root.visible=false;
 for(const actor of s.actors)syncActorAppearance(actor);
 const actorById=id=>s.actors.find(a=>a.id===id);
 const watching=isHost&&room.fpsSpectators?.length>0;
 let hurt=0;
 for(const e of s.events||[]){
  const key=[e.at,e.type,e.actor,e.target].join(':');
  if(lastEvents.has(key))continue;
  lastEvents.add(key);
  if(s.time-e.at>=800)continue;
  const mine=e.actor===own.id,target=actorById(e.target),actor=actorById(e.actor);
  if(watching)broadcastPovSound(peers,actor,e.type,e,send);
  if(e.type==='shot'){
   const model=modelById.get(actor?.id);if(model)model.fireAt=e.at;if(mine)shotAt=performance.now();
   audio.play(mine?'shot':'remoteShot',e,own,!mine&&!match.visible(own,e));
  }else if(e.type==='reload')audio.play(mine?'reload':'remoteReload',{...e,weapon:e.weapon||actor?.weapon||s.weapon},own,!mine&&!match.visible(own,e));
  else if(e.type==='grenade')audio.play(mine?'grenade':'remoteGrenade',e,own,!mine&&!match.visible(own,e));
  else if(e.type==='blast')audio.play('blast',e,own,!match.visible(own,e));
  else if(e.type==='shield-hit'&&mine){showHit('shield','보호 중',500);audio.play('shield',e,own);}
  else if(e.type==='damage'){
   const model=modelById.get(target?.id);if(model&&target.spawnSerial===e.spawn)model.hitAt=e.at;
   if(mine){showHit(e.head?'head':'hit',(e.head?'헤드샷 ':'명중 ')+e.amount,620);if(e.hp>0)audio.play(e.head?'head':'hit',e,own);}
   if(e.target===own.id&&e.spawn===own.spawnSerial){hurt+=e.amount;hurtAt=performance.now();}
  }else if(e.type==='kill'){
   audio.stopReload(e.target);
   const name=target?.name||'참가자';
   const fallen=modelById.get(target?.id);
   if(fallen&&e.target!==own.id){const body=fallen.root.clone(true);body.visible=true;body.position.set(e.x,e.y||0,e.z);body.rotation.set(0,e.yaw,0);body.traverse(o=>{if(o.isSprite)o.visible=false;});scene.add(body);bodies.push({body,source:fallen,at:performance.now()});}
   if(mine){showHit(e.head?'head-kill':'kill',(e.head?'헤드샷 · ':'')+name+' 처치',1100);audio.play('kill',e,own);}
   const line=document.createElement('div');line.className=actor?.roomTeam||'';
   line.textContent=(actor?.name||'참가자')+' → '+name;
   $('feed').prepend(line);while($('feed').children.length>4)$('feed').lastChild.remove();
   setTimeout(()=>line.remove(),6500);
  }
 }
 if(!hurt&&!respawned&&own.hp<lastHp)hurt=lastHp-own.hp;
 if(hurt){showHurt(hurt);audio.play('hurt',{},own);}
 lastHp=own.hp;
 if(lastEvents.size>1000)lastEvents=new Set([...lastEvents].slice(-100));
 for(const effect of s.effects||[]){
  if(effect.type!=='grenade-bounce'||s.time-effect.at>250)continue;
  const key=[effect.type,effect.at,effect.x,effect.z].join(':');
  if(lastEvents.has(key))continue;
  lastEvents.add(key);
  audio.play('bounce',effect,own,!match.visible(own,effect));
 }
 steps.update({status:s.status,time:s.time,countdown:match.countdown,map:match.map,
  actors:[own,...s.actors.filter(a=>a!==own)],settings:{map:s.map},visible:(a,b)=>match.visible(a,b)},
  (kind,event,listener,occluded)=>audio.play(kind,event,listener,occluded),
  (actor,kind,event)=>{
   if(kind==='equip')audio.stopReload(actor.id);
   if(watching)broadcastPovSound(peers,actor,kind,event,send);
  });
}
function drawMinimap(state,self){
 const el=$('minimap'),ctx=el.getContext('2d'),map=match.map,scale=Math.min(164/map.width,164/map.depth),cx=el.width/2,cy=el.height/2;
 ctx.clearRect(0,0,el.width,el.height);ctx.fillStyle='#12191bd9';ctx.fillRect(0,0,el.width,el.height);
 ctx.save();ctx.translate(cx,cy);ctx.scale(scale,scale);ctx.fillStyle='#b5c4ba66';
 for(const wall of map.walls)ctx.fillRect(wall.x-wall.w/2,wall.z-wall.d/2,wall.w,wall.d);
 for(const a of state.actors){if(a.hp<=0||!!a.diving!==!!self.diving||a.roomTeam!==self.roomTeam)continue;ctx.fillStyle=a.roomId===self.roomId?'#fff3ad':'#9ee5ff';ctx.beginPath();ctx.arc(a.x,a.z,a.roomId===self.roomId?1.05:.7,0,Math.PI*2);ctx.fill();}
 ctx.translate(self.x,self.z);ctx.rotate(-localYaw);ctx.fillStyle='#fff3ad';ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(-.8,-.5);ctx.lineTo(.8,-.5);ctx.closePath();ctx.fill();ctx.restore();
}
function autoFire(){
 if(!touch||!snapshot||!camera||!ArenaLab.fpsWeapons[currentWeapon]?.reloadMs||snapshot.status!=='running'||performance.now()-lastSnapshotAt>500)return false;
 const self=snapshot.actors.find(actor=>actor.roomId===session.playerId);
 // The displayed camera includes the local movement prediction and visual kick.
 return match.crosshairEnemy(self,snapshot.actors,snapshot.time,camera.position,camera.getWorldDirection(aimRay));
}
function inputState(){
 if(!controlsActive())return {x:0,z:0,yaw:Math.atan2(Math.sin(localYaw),Math.cos(localYaw)),pitch:localPitch,fire:false,sprint:false,crouch:false};
 return {x:Math.max(-1,Math.min(1,(pressed.has('KeyD')?1:0)-(pressed.has('KeyA')?1:0)+stick.x)),z:Math.max(-1,Math.min(1,(pressed.has('KeyW')?1:0)-(pressed.has('KeyS')?1:0)+stick.z)),yaw:Math.atan2(Math.sin(localYaw),Math.cos(localYaw)),pitch:Math.max(-1.15,Math.min(1.15,localPitch)),fire:mouseFire||touchFire||autoFire(),sprint:touchSprint||pressed.has('ShiftLeft')||pressed.has('ShiftRight'),crouch:touchCrouch||pressed.has('ControlLeft')||pressed.has('ControlRight')};}
function command(action){if(isHost)match?.request(session.playerId,action);else send(guestChannel,{type:'action',action});}
function selectSlot(slot){
 if(!controlsActive()||$('weaponSlots').hidden)return;
 mouseFire=false;touchFire=false;aim.reset();
 command('equip:'+slot);
}
for(const button of slotButtons)button.addEventListener('click',()=>selectSlot(button.dataset.slot));
function frame(now){if(ejected)return;const dt=Math.min(.05,(now-lastFrame)/1000);lastFrame=now;if(!resultsPanel.hidden)updateResultTimer();else if(started&&match){const input=inputState();input.spawnSerial=localSpawn;if(isHost){match.inputFor(session.playerId,input);if(sessionActive)match.advanceTo(now-startAt);const state=match.snapshot();receive(state);if(state.status==='finished'||now-lastStateSent>=50){for(const rec of peers.values())if(!rec.spectator)send(rec.channel,state);lastStateSent=now;}}else if(now-lastInputSent>=50){send(guestChannel,{type:'input',input});lastInputSent=now;}if(resultsPanel.hidden)render(dt,input);}requestAnimationFrame(frame);}
function render(dt,input){if(!snapshot||!renderer)return;const self=snapshot.actors.find(a=>a.roomId===session.playerId);if(!self)return;
 const weapon=match.weaponFor(self),changed=currentWeapon!==weapon.id;
 showHeldWeapon(weapon.id);
 if(!$('weaponSlots').hidden&&(!shownPrimary||changed||shownPrimary!==self.primary)){
  shownPrimary=self.primary;
  text('primarySlotName',ArenaLab.fpsWeapons[self.primary].name);
  for(const button of slotButtons)button.setAttribute('aria-pressed',String((button.dataset.slot==='primary'?self.primary:button.dataset.slot)===weapon.id));
 }
 if(!$('weaponSlots').hidden){
  const empty=self.grenade<=0;
  if(throwButton.disabled!==empty){throwButton.disabled=empty;slotButtons.at(-1).disabled=empty;}
 }
 $('waiting').hidden=sessionActive;
 if(!localPos||Math.hypot(localPos.x-self.x,localPos.z-self.z)>2)localPos={...self};else{localPos.x+=(self.x-localPos.x)*Math.min(1,dt*8);localPos.z+=(self.z-localPos.z)*Math.min(1,dt*8);}
 if(self.hp>0&&snapshot.time>3000){const predicted={...self,x:localPos.x,z:localPos.z,pitch:localPitch,crouching:input.crouch,sprinting:input.sprint&&input.z>0&&!input.crouch&&!input.fire};match.move(predicted,Math.cos(localYaw)*input.x-Math.sin(localYaw)*input.z,-Math.sin(localYaw)*input.x-Math.cos(localYaw)*input.z,dt,snapshot.time);if(!!predicted.diving===!!self.diving){localPos.x=predicted.x;localPos.z=predicted.z;}}
 camera.position.set(localPos.x,ArenaLab.fpsMath.eyeHeight(self),localPos.z);let facing=localYaw;if(self.hp<=0){const death=[...(snapshot.events||[])].reverse().find(e=>e.type==='kill'&&e.target===self.id),killer=snapshot.actors.find(a=>a.id===death?.actor);if(killer)facing=Math.atan2(localPos.x-killer.x,localPos.z-killer.z);}$('respawn').hidden=self.hp>0;const visualNow=performance.now(),kick=Math.max(0,1-(visualNow-shotAt)/160),impact=Math.max(0,1-(visualNow-hurtAt)/260);
 camera.rotation.set(localPitch+kick*.025-impact*.025,facing,impact*.025);weaponModel.position.set(.25,-.22-kick*.035,-.7+kick*.08);const scoped=aim.active;
 weaponModel.visible=self.hp>0&&!scoped;
 const fov=scoped?scopeFov:normalFov;
 if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
 $('scopeView').hidden=!scoped;$('crosshair').hidden=scoped;
 if(scopeButton.getAttribute('aria-pressed')!==String(scoped))scopeButton.setAttribute('aria-pressed',String(scoped));
 for(let i=bodies.length-1;i>=0;i--){const item=bodies[i],age=performance.now()-item.at;if(age>2600){scene.remove(item.body);bodies.splice(i,1);continue;}item.body.rotation.z=Math.min(1,age/450)*1.35;}
 for(const a of snapshot.actors){const model=modelById.get(a.id);if(!model)continue;
  if(a.roomId!==session.playerId)equipCombatCharacter(model,match.weaponFor(a).id);
  if(model.labelName!==a.name){const ctx=model.labelCanvas.getContext('2d');ctx.clearRect(0,0,256,64);ctx.fillStyle='#081c2cdd';ctx.fillRect(0,0,256,64);ctx.fillStyle=a.roomTeam==='blue'?'#a6e5ff':'#ffb5a3';ctx.font='bold 28px sans-serif';ctx.textAlign='center';ctx.fillText(a.name,128,43,246);model.labelTexture.needsUpdate=true;model.labelName=a.name;}
  model.root.visible=a.hp>0&&!!a.diving===!!self.diving&&a.roomId!==session.playerId;model.root.position.set(a.x,a.y||0,a.z);model.root.rotation.y=a.yaw;updateCombatCharacter(model,{actor:a,time:snapshot.time,animationTime:performance.now(),moving:a.moving??a.sprinting});
  model.nameplate.position.y=model.labelHeight+(a.crouching?model.rig.body.position.y*model.rig.root.scale.y:0);
 }
 const activeGrenades=new Set();for(const g of snapshot.grenades||[]){activeGrenades.add(g.id);let mesh=grenadeModels.get(g.id);if(!mesh){mesh=new THREE.Mesh(new THREE.SphereGeometry(.14,8,6),new THREE.MeshStandardMaterial({color:0x83d6ff,emissive:0x18344a}));scene.add(mesh);grenadeModels.set(g.id,mesh);}mesh.position.set(g.x,g.y,g.z);}for(const [id,mesh] of grenadeModels)if(!activeGrenades.has(id)){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();grenadeModels.delete(id);}
 for(const e of snapshot.effects||[]){const key=e.at+':'+e.type+':'+e.actor+':'+e.owner;if(effectSeen.has(key))continue;effectSeen.add(key);if(e.type==='shot'){const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(e.x,e.y,e.z),new THREE.Vector3(e.ex,e.ey,e.ez)]),mesh=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xffdf9c,transparent:true,opacity:.7}));scene.add(mesh);visualEffects.push({mesh,until:e.at+100});}else if(e.type==='blast'){const mesh=new THREE.Mesh(new THREE.SphereGeometry(e.radius||6,20,12),new THREE.MeshBasicMaterial({color:0xffbf75,transparent:true,opacity:.5,wireframe:true}));mesh.position.set(e.x,e.y,e.z);scene.add(mesh);visualEffects.push({mesh,until:e.at+400});}}for(let i=visualEffects.length-1;i>=0;i--)if(snapshot.time>visualEffects[i].until){const {mesh}=visualEffects.splice(i,1)[0];scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}if(effectSeen.size>1000)effectSeen.clear();
 if(performance.now()-lastMapAt>150){drawMinimap(snapshot,self);lastMapAt=performance.now();}
 text('blue',liveKda.blue.kills);text('red',liveKda.red.kills);
 const seconds=Math.ceil(match.remainingPlayMs(snapshot.time)/1000);
 text('clock',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));$('clock').classList.toggle('urgent',seconds<=30);
 text('hp',self.hp);$('hpBar').style.transform='scaleX('+Math.max(0,Math.min(1,self.hp/100))+')';$('vitals').classList.toggle('low',self.hp<=30);
 text('ammoLabel',self.reloadUntil>snapshot.time?'재장전 중':$('weaponSlots').hidden?'탄약':weapon.name);
 text('ammo',weapon.reloadMs?self.ammo+'/'+weapon.magazine:weapon.id==='grenade'&&!$('weaponSlots').hidden?self.grenade:'∞');
 text('ordnance','수류탄 '+(weapon.id==='grenade'&&$('weaponSlots').hidden?'∞':self.grenade));
 text('kills',self.stats.kills);text('deaths',self.stats.deaths);text('assists',self.stats.assists);
 const now=performance.now();$('hit').hidden=now>=hitUntil;$('hurtText').hidden=now>=hurtUntil;
 $('damage').hidden=now>=hurtUntil-380;
 if(isHost&&room.fpsSpectators?.length){
  const visible=weaponModel.visible;weaponModel.visible=false;
  try{broadcastPov({renderer,scene,models:modelById,state:snapshot,peers,match,teams:liveKda,send});}
  finally{weaponModel.visible=visible;}
 }
 renderer.render(scene,camera);
}
$('connect').onclick=async()=>{
 const button=$('connect');button.disabled=true;
 void audio.resume();void landscape.start();
 if(!touch)canvas.requestPointerLock?.()?.catch(()=>{});
 try{
  if(!localHostRound())await ensureRelay();
  connectionAllowed=true;connectionAt=Date.now();button.hidden=true;
  $('primaryChoice').hidden=true;text('title',localHostRound()?'경기 준비 중':'참가자 연결 중');
  status('잠시만 기다려 주세요.');poll();
 }catch(error){status(error.message);button.hidden=false;}
 finally{button.disabled=false;}
};
ArenaAudio.mount($('fpsSoundSettings'));
function unlockPovAudio(){
 if(room?.fpsSpectator&&(audio.context?.state!=='running'||!audio.samples))void audio.resume();
}
document.addEventListener('click',unlockPovAudio);
document.addEventListener('keydown',unlockPovAudio);
function enterGame(){
 if(landscape.blocked()){readyInLandscape=true;return;}
 readyInLandscape=false;$('overlay').hidden=true;$('touch').hidden=!touch;canvas.focus();if(isHost){readyPlayers.add(session.playerId);maybeGo();}else send(guestChannel,{type:'ready',primary:primaryPreference});}
$('activate').onclick=()=>{void audio.resume();if(!touch)canvas.requestPointerLock?.()?.catch(()=>{});enterGame();};
$('menu').onclick=()=>{releaseControls();document.exitPointerLock?.();text('title','경기 설정');const studio=room.fpsConfig.weapon==='studio';$('primaryChoice').hidden=!studio;$('primaryChoice').querySelector('legend').textContent='다음 리스폰 주무기';status(studio?'주무기를 바꾸면 다음 리스폰부터 적용됩니다.':'게임 화면으로 돌아가거나 대기실로 이동할 수 있습니다.');$('activate').hidden=false;$('end').hidden=false;$('overlay').hidden=false;};
$('end').onclick=async()=>{
 if(!room||$('end').disabled)return;
 $('end').disabled=true;ending=true;
 try{await post('return',{matchId:room.matchId});location.replace('lobby.html');}
 catch{ending=false;$('end').disabled=false;status('대기실로 돌아가지 못했습니다. 다시 시도해 주세요.');}
};
liveStatsButton.addEventListener('click',()=>setLiveBoard(liveBoard.hidden));
window.addEventListener('keydown',event=>{
 if(event.key!=='Tab'||event.altKey||event.ctrlKey||event.metaKey||!controlsActive())return;
 if(document.pointerLockElement!==canvas&&(event.target!==canvas||event.shiftKey))return;
 event.preventDefault();
 if(!event.repeat){pressed.add('Tab');setLiveBoard(true);}
});
window.addEventListener('keyup',event=>{
 if(event.key==='Tab'&&pressed.delete('Tab'))setLiveBoard(false);
});
window.addEventListener('keydown',e=>{if(!controlsActive())return;if(slotKeys[e.code]&&!$('weaponSlots').hidden){e.preventDefault();if(!e.repeat)selectSlot(slotKeys[e.code]);return;}if(['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','ControlLeft','ControlRight','Space','KeyR','KeyG','KeyQ'].includes(e.code)){e.preventDefault();pressed.add(e.code);if(!e.repeat&&e.code==='Space')command('jump');if(!e.repeat&&e.code==='KeyR')command('reload');if(!e.repeat&&e.code==='KeyG')command('grenade');if(!e.repeat&&e.code==='KeyQ')aim.toggle();}});window.addEventListener('keyup',e=>pressed.delete(e.code));window.addEventListener('blur',releaseControls);document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseControls();});
document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas)releaseControls();});
canvas.addEventListener('pointerdown',e=>{
 if(!controlsActive())return;
 if(e.pointerType==='touch')e.preventDefault();
 else if(e.button!==0&&e.button!==2)return;
 if(document.pointerLockElement!==canvas){
  lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
  if(e.pointerType!=='touch')canvas.requestPointerLock?.()?.catch(()=>{});
 }
});
canvas.addEventListener('pointermove',e=>{if(!started||!$('overlay').hidden)return;const locked=document.pointerLockElement===canvas;
 const sensitivity=(locked ? .0022 : .004)*(aim.active?scopeSensitivity:1);
 if(locked){localYaw-=e.movementX*sensitivity;localPitch-=e.movementY*sensitivity;}else if(lookDrag?.id===e.pointerId){localYaw-=(e.clientX-lookDrag.x)*sensitivity;localPitch-=(e.clientY-lookDrag.y)*sensitivity;lookDrag.x=e.clientX;lookDrag.y=e.clientY;}localPitch=Math.max(-1.15,Math.min(1.15,localPitch));});
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{if(lookDrag?.id===e.pointerId)lookDrag=null;if(type==='pointercancel'&&e.pointerType!=='touch'){mouseFire=false;aim.reset();}});
const stickEl=$('stick');function moveStick(e){const r=stickEl.getBoundingClientRect(),x=(e.clientX-r.left-r.width/2)/(r.width*.35),z=-(e.clientY-r.top-r.height/2)/(r.height*.35),d=Math.max(1,Math.hypot(x,z));stick={x:x/d,z:z/d};}stickEl.onpointerdown=e=>{e.preventDefault();stickEl.setPointerCapture(e.pointerId);moveStick(e)};stickEl.onpointermove=e=>{if(stickEl.hasPointerCapture(e.pointerId))moveStick(e)};stickEl.onpointerup=stickEl.onpointercancel=()=>{stick={x:0,z:0}};
for(const b of document.querySelectorAll('[data-action]')){const a=b.dataset.action;b.onpointerdown=e=>{if(!controlsActive())return;e.preventDefault();b.setPointerCapture(e.pointerId);if(a==='fire')touchFire=true;else if(a==='sprint')touchSprint=true;else if(a==='crouch')touchCrouch=true;else if(a==='scope')aim.toggle();else command(a)};b.onpointerup=b.onpointercancel=()=>{if(a==='fire')touchFire=false;if(a==='sprint')touchSprint=false;if(a==='crouch')touchCrouch=false;};}
window.addEventListener('pagehide',()=>{
 if(isHost&&!ending&&session)void fetch('/api/room/end',{method:'POST',keepalive:true,
  headers:{'Content-Type':'application/json',...releaseHeaders},
  body:JSON.stringify({code:session.code,token:session.token,matchId:room?.matchId})}).catch(()=>{});
});
window.addEventListener('arena:event-banned',()=>{
 audio.stop();steps.reset();
 ejected=true;ending=true;started=false;sessionActive=false;connectionAllowed=false;releaseControls();
 if(document.pointerLockElement)document.exitPointerLock?.();
 for(const rec of peers.values()){rec.channel.onclose=null;rec.pc.close();}
 peers.clear();guestChannel?.close();guestPeer?.close();
});
if(session){poll();setInterval(poll,500);requestAnimationFrame(frame);}
