import {prepareRoster,removeParticipant,expireParticipants,lobbyRoster,matchRoster,allianceVacancy,nextFpsRoster,fpsHeatSchedule,fpsHeatRoster,seatNextRound} from './lobby-roster.mjs';
import {advanceRoomTerritory,acceptTerritoryInput,withdrawTerritoryPlayer,viewTerritory} from './territory-match.mjs';
import {advanceRoomRace,applyRaceInput,createRaceMatch,createRaceWarmup,defaultRaceTrackId,raceConfigFor,raceTrackChoices,syncRaceRoster,updateRaceConfig,validRaceTrackId,viewRace} from './race-match.mjs';
import {acceptRhythmScore,createRhythmMatch,currentRhythmChartVersion,supportedRhythmChartVersion,defaultRhythmSongId,finishedRhythmChains,nextRhythmSongId,rhythmMatchExpired,rhythmResultsReady,rhythmSetProgress,rhythmSetSongs,rhythmSongChoices,syncRhythmRoster,validRhythmDifficulty,validRhythmSongId,viewRhythmMatch} from './rhythm-match.mjs';
import {fpsOnlineCountdownMs,fpsOnlinePlayMs,fpsOnlineResultsMs,summarizeFpsKda} from '../dist/fps-kda.mjs';
import {aggregateFpsResults} from '../dist/fps-series-results.mjs';
import {TETRIS_CREDIT_VERSION} from '../dist/tetris-credit.mjs';
import {beginContributions,addRoundViewers,closeWordOpportunities,finalSetContribution,settleContributions,viewContributions,viewFpsRoundCredit,viewTetrisRoundCredit,viewWordRoundCredit} from './contribution-ledger.mjs';
import {publicMarbleAward,settleIdleSkillSeries,viewSkillAwards} from './skill-awards.mjs';
import {applyEvent,getEventPerson,readEvent} from './event-registry.mjs';
import {captureEventRound,deliverReceipts,enqueueEvent,launchEventSport} from './event-room.mjs';
import {bannedResponse,blocked,browserIdentity,eventApi,grantEventAdmin} from './event-api.mjs';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {audienceBotPortraits,isViewerCharacter} from '../dist/viewer-characters.mjs';
const allianceGames=new Set(['word','rhythm','tetris','racing','fps']);
const publicChat=message=>message.scope==='all'&&message.kind!=='game-line';
const pendingMention=message=>publicChat(message)&&message.toNari&&!message.answered;
const roomJson = (value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const roomError = (message,status=400)=>roomJson({error:message},status);
const normCode=value=>String(value||'').toUpperCase().replace(/\s/g,'');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
const cleanName=value=>String(value||'').normalize('NFC').trim().replace(/\s+/g,' ');
const cleanText=value=>String(value||'').normalize('NFC').trim();
const sameOrigin=request=>{const origin=request.headers.get('origin');return !origin||origin===new URL(request.url).origin;};
const allowedCode=code=>/^[A-Z0-9가-힣]{4,12}$/u.test(code);
const bytes64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const from64=text=>Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const passkeyRow='!passkey:credentials',passkeyChallenge=id=>'!passkey:challenge:'+id;
async function validHostSecret(value,expected){
 if(typeof value!=='string'||value.length<24||value.length>256||!/^[a-f0-9]{64}$/.test(expected||''))return false;
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
 const candidate=Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
 let difference=0;for(let i=0;i<64;i++)difference|=candidate.charCodeAt(i)^expected.charCodeAt(i);
 return difference===0;
}
const readRow=async(db,code)=>db.readArenaRoom?db.readArenaRoom(code):db.prepare('SELECT code, state, revision FROM arena_rooms WHERE code = ?').bind(code).first();
async function getRoom(db,code){
 const row=await readRow(db,code);
 if(row&&allowedCode(code)&&row.state.includes('"eventReceipts":')){
  await deliverReceipts(db,row,JSON.parse(row.state));
  return readRow(db,code);
 }
 return row;
}
async function saveRoom(db,row,state){
 if(state.activeEventSport)captureEventRound(state);
 const result=await db.prepare('UPDATE arena_rooms SET state = ?, revision = revision + 1, updated_at = ? WHERE code = ? AND revision = ?').bind(JSON.stringify(state),Date.now(),row.code,row.revision).run();
 if(result.meta?.changes&&state.eventReceipts?.length)await deliverReceipts(db,{code:row.code,revision:row.revision+1},state);
 return result;
}
const JOIN_WINDOW_MS=10*60*1000,JOIN_LIMIT=10;
const CHAT_LIMIT=300,CHAT_INTERVAL_MS=3000;
async function joinAttempt(request,env,prefix='!join:'){
 const ip=env.LOCAL_TRUSTED?'local':request.headers.get('CF-Connecting-IP');
 if(!ip||(!env.LOCAL_TRUSTED&&!/^[a-f0-9]{64}$/.test(env.ARENA_HOST_SECRET_HASH||'')))return null;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.ARENA_HOST_SECRET_HASH||'local-test-only'),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const digest=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(ip)));
 const id=prefix+Array.from(digest,x=>x.toString(16).padStart(2,'0')).join(''),now=Date.now(),cutoff=now-JOIN_WINDOW_MS;
 if(Math.random()<.01)await env.DB.prepare("DELETE FROM arena_rooms WHERE (code LIKE '!join:%' OR code LIKE '!passkey:limit:%') AND updated_at < ?").bind(now-24*60*60*1000).run();
 const row=await env.DB.prepare("INSERT INTO arena_rooms (code,state,revision,updated_at) VALUES (?, '1', 1, ?) ON CONFLICT(code) DO UPDATE SET state = CASE WHEN updated_at <= ? THEN '1' ELSE CAST(CAST(state AS INTEGER) + 1 AS TEXT) END, updated_at = CASE WHEN updated_at <= ? OR CAST(state AS INTEGER) = 9 THEN ? ELSE updated_at END, revision = revision + 1 RETURNING state, updated_at").bind(id,now,cutoff,cutoff,now).first();
 return {id,count:Number(row.state),resetAt:Number(row.updated_at)+JOIN_WINDOW_MS};
}
async function releaseJoinAttempt(db,attempt){
 await db.prepare("UPDATE arena_rooms SET state = CAST(MAX(0, CAST(state AS INTEGER) - 1) AS TEXT), revision = revision + 1 WHERE code = ? AND updated_at = ?").bind(attempt.id,attempt.resetAt-JOIN_WINDOW_MS).run();
}
async function passkeyOptions(request,env,data,registration){
 const attempt=await joinAttempt(request,env,'!passkey:limit:');if(!attempt)return roomError('인증을 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.',503);
 if(attempt.count>20)return roomError('인증 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',429);
 if(registration&&!env.LOCAL_TRUSTED&&!await validHostSecret(data.hostSecret,env.ARENA_HOST_SECRET_HASH))return roomError('진행자 인증키가 올바르지 않습니다.',403);
 const url=new URL(request.url),row=await getRoom(env.DB,passkeyRow),saved=row?JSON.parse(row.state):{credentials:[]};
 const credentials=saved.credentials.filter(c=>c.rpID===url.hostname);
 if(!registration&&!credentials.length)return roomError('등록된 패스키가 없습니다. 먼저 진행자 인증키로 등록해 주세요.',404);
 if(registration&&credentials.length>=5)return roomError('등록된 패스키가 너무 많습니다.',409);
 const options=registration?await generateRegistrationOptions({rpName:'인류의 배신자: 김요망',rpID:url.hostname,userName:'진행자',userDisplayName:'요망 · 진행자',userID:new TextEncoder().encode('yomang-arena-owner-v1'),attestationType:'none',supportedAlgorithmIDs:[-7,-257],excludeCredentials:credentials.map(c=>({id:c.id,transports:c.transports})),authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'}}):await generateAuthenticationOptions({rpID:url.hostname,userVerification:'required',allowCredentials:credentials.map(c=>({id:c.id,transports:c.transports}))});
 const id=token(),value={kind:registration?'register':'authenticate',challenge:options.challenge,origin:url.origin,rpID:url.hostname,expires:Date.now()+120000,authVersion:env.ARENA_HOST_SECRET_HASH||'local'};
 await env.DB.prepare('INSERT INTO arena_rooms (code,state,revision,updated_at) VALUES (?,?,1,?)').bind(passkeyChallenge(id),JSON.stringify(value),Date.now()).run();
 if(Math.random()<.01)await env.DB.prepare("DELETE FROM arena_rooms WHERE code LIKE '!passkey:challenge:%' AND updated_at < ?").bind(Date.now()-600000).run();
 return roomJson({options,challengeId:id});
}
async function consumePasskeyChallenge(db,id,kind,request,env){
 if(typeof id!=='string'||!/^[a-f0-9]{48}$/.test(id))return null;
 const row=await db.prepare('DELETE FROM arena_rooms WHERE code = ? RETURNING state').bind(passkeyChallenge(id)).first();if(!row)return null;
 const record=JSON.parse(row.state),url=new URL(request.url);
 return record.kind===kind&&record.expires>=Date.now()&&record.origin===url.origin&&record.rpID===url.hostname&&record.authVersion===(env.ARENA_HOST_SECRET_HASH||'local')?record:null;
}
async function registerPasskey(request,env,data){
 if(!env.LOCAL_TRUSTED&&!await validHostSecret(data.hostSecret,env.ARENA_HOST_SECRET_HASH))return roomError('진행자 인증키가 올바르지 않습니다.',403);
 const challenge=await consumePasskeyChallenge(env.DB,data.challengeId,'register',request,env);if(!challenge)return roomError('등록 시간이 만료됐습니다. 다시 시도해 주세요.',400);
 let result;try{result=await verifyRegistrationResponse({response:data.credential,expectedChallenge:challenge.challenge,expectedOrigin:challenge.origin,expectedRPID:challenge.rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});}catch{return roomError('패스키 등록을 확인하지 못했습니다.',400);}
 if(!result.verified)return roomError('패스키 등록을 확인하지 못했습니다.',400);
 const {credential}=result.registrationInfo,entry={id:credential.id,publicKey:bytes64(credential.publicKey),counter:credential.counter,transports:credential.transports||[],rpID:challenge.rpID};
 for(let i=0;i<8;i++){
  const row=await getRoom(env.DB,passkeyRow),value=row?JSON.parse(row.state):{credentials:[]};
  if(value.credentials.some(c=>c.id===entry.id))return roomError('이미 등록된 패스키입니다.',409);
  if(value.credentials.filter(c=>c.rpID===entry.rpID).length>=5)return roomError('등록된 패스키가 너무 많습니다.',409);
  value.credentials.push(entry);
  if(!row){try{await env.DB.prepare('INSERT INTO arena_rooms (code,state,revision,updated_at) VALUES (?,?,1,?)').bind(passkeyRow,JSON.stringify(value),Date.now()).run();return roomJson({registered:true});}catch{continue;}}
  if((await saveRoom(env.DB,row,value)).meta?.changes)return roomJson({registered:true});
 }
 return roomError('등록이 겹쳤습니다. 다시 시도해 주세요.',409);
}
async function verifyPasskey(request,env,data){
 const challenge=await consumePasskeyChallenge(env.DB,data.challengeId,'authenticate',request,env);if(!challenge)return false;
 const row=await getRoom(env.DB,passkeyRow);if(!row)return false;
 const value=JSON.parse(row.state),entry=value.credentials.find(c=>c.id===data.credential?.id&&c.rpID===challenge.rpID);if(!entry)return false;
 let result;try{result=await verifyAuthenticationResponse({response:data.credential,expectedChallenge:challenge.challenge,expectedOrigin:challenge.origin,expectedRPID:challenge.rpID,credential:{id:entry.id,publicKey:from64(entry.publicKey),counter:entry.counter,transports:entry.transports},requireUserVerification:true});}catch{return false;}
 if(!result.verified)return false;entry.counter=result.authenticationInfo.newCounter;
 return !!(await saveRoom(env.DB,row,value)).meta?.changes;
}
function endMatch(state){
 closeWordOpportunities(state);
 captureEventRound(state);
 delete state.activeEventSport;
 delete state.openingWarmup;
 delete state.openedWithWarmup;
 if(state.match?.game==='rhythm'){
  const now=Date.now();
  state.rhythmChains=finishedRhythmChains(state.match,now);
  if(state.rhythmSet&&state.match.chartVersion>=7)state.rhythmSongId=defaultRhythmSongId;
  else if(now>=state.match.started+state.match.durationMs)state.rhythmSongId=nextRhythmSongId(state.match.songId??'agg',state.match.chartVersion??1);
 }
 state.phase='lobby';state.match=null;state.matchId=null;state.actions=[];state.signals={};
 delete state.matchRelease;
 delete state.fpsConnectionVersion;
 delete state.tetrisInputVersion;
 delete state.allianceLineup;
 delete state.allianceMatchBots;
 delete state.wordCheckpoint;
 delete state.wordRoster;
 delete state.wordReady;
 delete state.wordRemovedIds;
 delete state.roundReady;
 delete state.roundRemovedIds;
 delete state.raceSet;
 delete state.rhythmSet;
 delete state.contributionProgress;
 delete state.blockCheckpoint;
 if(state.fpsSet){delete state.fpsSet;delete state.fpsCompletedIds;}
 delete state.fpsStarters;
 delete state.fpsEntrants;
 for(const p of state.players){delete p.inLobby;delete p.nextRoundReady;p.lastSeen=Date.now();if(!p.bot&&!p.host)p.ready=false;}
 prepareRoster(state);
 replaceParkedGame(state);
}
function resetAudienceReady(state){
 for(const p of state.players)if(!p.host&&!p.bot)p.ready=false;
}
function replaceParkedGame(state){
 if(state.phase!=='lobby'||state.game!=='territory')return false;
 state.game='rhythm';
 resetAudienceReady(state);
 return true;
}
function manualRound(state,match=state.match){
 if(state.openingWarmup){
  return match?.status==='finished'?{round:0,phase:'break'}:null;
 }
 if(state.game==='word'&&match?.roundLimit===7)return {round:match.round,phase:match.status};
 if(state.game==='tetris'&&match?.blockSeries?.roundLimit===5)return match.blockSeries;
 if(state.game==='rhythm'&&state.rhythmSet?.songs[state.rhythmSet.round]&&rhythmResultsReady(match,Date.now())){
  return {round:state.rhythmSet.round,phase:'break'};
 }
 if(state.game==='racing'&&state.raceSet?.tracks[state.raceSet.round]&&match?.status==='finished'){
  return {round:state.raceSet.round,phase:'break'};
 }
 return null;
}
function nextManualRound(state){
 if(state.phase!=='playing')return null;
 if(state.openingWarmup&&(state.matchFormat==='alliance'||state.game==='racing'&&state.matchFormat!=='duel'))return 1;
 if(state.game==='racing'&&state.matchFormat!=='duel'){
  const set=state.raceSet;
  return set?.tracks[set.round]?set.round+1:null;
 }
 if(state.matchFormat!=='alliance')return null;
 const match=state.match;
 const series=state.game==='word'&&match?.roundLimit===7?match:
  state.game==='tetris'&&match?.blockSeries?.roundLimit===5?match.blockSeries:
  state.game==='rhythm'?state.rhythmSet:null;
 const limit=series?.roundLimit??series?.songs?.length;
 return series?.round<limit?series.round+1:null;
}
function admitNextRoundViewers(state,round){
 const admitted=state.players.filter(p=>p.inLobby&&p.nextRoundReady===round);
 if(!admitted.length)return [];
 for(const p of admitted){
  delete p.inLobby;
  delete p.nextRoundReady;
  if(!state.allianceLineup)continue;
  const starter=state.allianceLineup.find(entry=>entry.id===p.id);
  if(starter)Object.assign(starter,{seat:p.seat,withdrawn:false});
  else state.allianceLineup.push({id:p.id,seat:p.seat});
 }
 const ids=new Set(admitted.map(p=>p.id));
 if(state.roundRemovedIds)state.roundRemovedIds=state.roundRemovedIds.filter(id=>!ids.has(id));
 if(state.wordRemovedIds)state.wordRemovedIds=state.wordRemovedIds.filter(id=>!ids.has(id));
 const seats=new Set(lobbyRoster(state).filter(p=>ids.has(p.id)).map(p=>p.seat));
 state.allianceMatchBots=(state.allianceMatchBots??[]).filter(p=>!seats.has(p.seat));
 if(state.rhythmSet)state.rhythmSet.participantIds=[...new Set([...state.rhythmSet.participantIds,...ids])];
 return [...ids];
}

// Each map owns its own match ID, personal ledger and official receipt. Keep
// the route separately so changing the next map never changes a finished heat.
function prepareRaceSet(state){
 if(state.raceSet||state.match?.game!=='racing'||!state.match.singleCourse)return false;
 if(state.openingWarmup){
  const first=state.raceTrackId??defaultRaceTrackId;
  state.raceSet={round:0,tracks:[first,...raceTrackChoices.map(t=>t.id).filter(id=>id!==first)]};
  return true;
 }
 const track=raceTrackChoices[state.match.round]?.id;
 if(!track)return false;
 const series=state.skillSeries?.racing;
 const recorded=state.eventMode==='official'?Object.keys(state.officialSports?.racing?.legs??{}):
  (!series?.matchId||series.matchId===state.matchId?series?.tracks??[]:[]);
 const previous=[...new Set(recorded.filter(id=>id!==track&&validRaceTrackId(id)))];
 const tracks=[...previous,track,...raceTrackChoices.map(t=>t.id).filter(id=>id!==track&&!previous.includes(id))];
 state.raceSet={tracks,round:previous.length+1};
 return true;
}
function startNextRaceCourse(state,now){
 const set=state.raceSet,track=set.tracks[set.round];
 const roster=seatNextRound(state);
 if(!roster.some(p=>p.team==='red'&&!p.inLobby))return false;
 captureEventRound(state,now);
 delete state.openingWarmup;
 state.raceTrackId=track;
 state.matchId=crypto.randomUUID();
 state.match=createRaceMatch(roster,now,state.matchFormat,track);
 set.round++;delete state.roundReady;
 for(const player of state.players)delete player.nextRoundReady;
 beginContributions(state,roster);
 return true;
}
function newBoardMatch(state,now){
 const match={game:state.game,started:now};
 if(state.game==='tetris'&&state.tetrisInputVersion===2)match.tetrisInputVersion=2;
 if(state.game==='tetris'&&state.matchFormat==='alliance'&&!state.openingWarmup)match.tetrisCreditVersion=TETRIS_CREDIT_VERSION;
 return match;
}
function startScoredBoard(state,now){
 const roster=state.matchFormat==='alliance'?seatNextRound(state):matchRoster(state);
 if(!roster.some(p=>p.team==='red'&&!p.inLobby))return false;
 delete state.openingWarmup;
 delete state.wordCheckpoint;
 delete state.blockCheckpoint;
 delete state.matchSyncedAt;
 delete state.wordReady;
 delete state.roundReady;
 delete state.roundRemovedIds;
 delete state.wordRemovedIds;
 for(const p of state.players)delete p.nextRoundReady;
 state.matchId=crypto.randomUUID();
 state.match=newBoardMatch(state,now);
 state.actions=[];
 state.signals={};
 if(state.game==='word'&&state.matchFormat==='alliance')state.wordRoster=wordRosterEntries(roster);
 beginContributions(state,roster);
 return true;
}
function wordRosterEntries(roster){
 return roster.map(({id,name,team,seat,kind,bot,host,rehearsalBot,rehearsalDriver})=>({id,name,team,seat,kind,bot,host,rehearsalBot,rehearsalDriver}));
}
function roundReadiness(state,roster){
 const series=manualRound(state);
 if(state.phase!=='playing'||series?.phase!=='break')return null;
 const {round}=series;
 const spectators=roster.filter(p=>!p.host&&!p.bot&&!p.inLobby);
 const saved=state.roundReady??state.wordReady;
 const progress=saved?.round===round?saved:null;
 const ids=spectators.filter(p=>progress?.ids.includes(p.id)).map(p=>p.id);
 return {round,ids,total:spectators.length,started:progress?.started===true};
}
function startNextRhythmSong(state,roster,now){
 captureEventRound(state,now);
 const match=state.match,set=state.rhythmSet;
 const active=new Map(roster.filter(p=>!p.inLobby).map(p=>[p.seat,p]));
 // Keep the same seats across the set. A spectator who withdraws is replaced
 // by a bot, while a disconnected spectator can still reconnect to their seat.
 const players=Object.values(match.slots).map(slot=>{
  const {id,seat,team,name,bot,boss}=slot;
  if(active.has(seat)){
   const player=active.get(seat);active.delete(seat);return player;
  }
  if(!state.roundRemovedIds?.includes(id))return {id,seat,team,name,bot,kind:boss?'boss':undefined,rhythmDifficulty:match.playerDifficulties[id]};
  return {id:'fill:'+seat,seat,team,name:'봇 '+seat.split('-')[1],bot:true};
 });
 players.push(...active.values());
 const chains=finishedRhythmChains(match,now);
 state.match=createRhythmMatch(match.difficulty,players,now,chains,set.songs[set.round],match.chartVersion,state.matchFormat);
 state.matchId=crypto.randomUUID();
 set.round++;
 beginContributions(state,players);
 delete state.roundReady;
}
const fpsEntrants=roster=>roster.map(({id,seat,name,team,host,kind,bot,connectionId,raceConfig,rehearsalBot,rehearsalDriver})=>({
 id,seat,name,team,host,kind,bot,connectionId,rehearsalBot,rehearsalDriver,
 ...(isViewerCharacter(raceConfig?.character)?{raceConfig:{character:raceConfig.character}}:{})
}));
function scheduleFpsViewer(state,player){
 const {fpsSet:set,match}=state;
 if(!set||match.finals||set.pairs.some(pair=>pair.some(p=>p.id===player.id)))return;
 const roster=lobbyRoster(state);
 const seat=roster.find(p=>p.id===player.id).seat;
 const withdrawn=new Set(state.allianceLineup.filter(entry=>entry.withdrawn).map(entry=>entry.id));
 const vacant=entry=>entry.bot||withdrawn.has(entry.id);
 const pair=set.pairs.slice(match.round).find(pair=>pair.some(vacant));
 if(pair)pair[pair.findIndex(vacant)]={id:player.id,seat,bot:false};
 else set.pairs.push(...fpsHeatSchedule(roster.filter(p=>p.id===player.id)));
 if(!state.allianceLineup.some(p=>p.id===player.id))state.allianceLineup.push({id:player.id,seat:player.seat});
 match.roundLimit=set.pairs.length;
}
function advanceFpsSet(state,now,requested=false){
 const set=state.fpsSet,match=state.match;
 if(!set||match?.game!=='fps'||match.status!=='finished'||match.round>=set.pairs.length)return false;
 if(match.awaitingNextRound){
  if(!requested)return false;
 }else if(!Number.isFinite(match.resultsReturnAt)||now<match.resultsReturnAt)return false;
 captureEventRound(state,now);
 const roster=fpsHeatRoster(lobbyRoster(state),set.pairs[match.round]);
 state.matchId=crypto.randomUUID();
 state.match={game:'fps',started:now,status:'connecting',round:match.round+1,roundLimit:set.pairs.length,
  previousResult:{round:match.round,...match.results}};
 state.fpsStarters=state.fpsEntrants=fpsEntrants(roster);
 state.actions=[];state.signals={};
 beginContributions(state,roster);
 return true;
}
function finalizeFps(state,rows){
 const entrants=state.fpsEntrants;
 if(!Array.isArray(rows)||!entrants||rows.length!==entrants.length)return null;
 const valid=count=>Number.isSafeInteger(count)&&count>=0&&count<=100000;
 const records=new Map();
 for(const row of rows){
  if(!row||typeof row.seat!=='string'||records.has(row.seat)||![row.kills,row.deaths,row.assists].every(valid))return null;
  const {kills,deaths,assists,damageDealt=0,damageTaken=0}=row;
  if(![damageDealt,damageTaken].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000))return null;
  const totals={kills,deaths,assists,damageDealt,damageTaken};
  if(state.matchFormat==='alliance'&&row.personal){
   const entrant=entrants.find(p=>p.seat===row.seat);
   if(entrant?.bot||entrant?.host||row.personal.id!==entrant?.id)return null;
   const personal={id:entrant.id};
   for(const [key,limit] of Object.entries(totals)){
    const count=row.personal[key]??0;
    if(!Number.isSafeInteger(count)||count<0||count>limit)return null;
    personal[key]=count;
   }
   totals.personal=personal;
  }
  records.set(row.seat,totals);
 }
 if(entrants.some(player=>!records.has(player.seat)))return null;
 const active=new Map(matchRoster(state).map(player=>[player.seat,player]));
 const results=entrants.map(player=>{
  const current=active.get(player.seat)??player;
  const {connectionId,...entrant}=player;
  const values=records.get(player.seat);
  if(state.matchFormat==='alliance'&&!player.bot&&!player.host){
   // Legacy hosts report only seat totals. A changed or missing session cannot
   // prove which part was earned before a substitute took over.
   if(!values.personal&&(current.inLobby||current.bot||current.id!==player.id||!connectionId||connectionId!==current.connectionId))values.personal=null;
   return {...entrant,...values};
  }
  return {...entrant,id:current.id,name:current.name,host:current.host,bot:current.bot,kind:current.kind,...values};
 });
 return {rows:results,...summarizeFpsKda(results)};
}
function recordFpsSignal(signals,peer,data){
 const {offerId,sdp}=data;
 if(typeof offerId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(offerId))return roomError('연결 요청을 확인해 주세요.',400);
 const current=signals[peer.id];
 const conflict=()=>roomError('연결 요청이 바뀌었습니다. 새 요청을 확인해 주세요.',409);
 if(data.kind==='answer'){
  if(current?.offerId!==offerId||(current.answer&&current.answer!==sdp))return conflict();
  current.answer=sdp;
 }else{
  if((peer.connectionId??null)!==(data.connectionId??null))return conflict();
  if(current?.offerId===offerId)return current.offer===sdp?null:conflict();
  if(data.replacesOfferId!==(current?.offerId??null))return conflict();
  signals[peer.id]={offerId,offer:sdp};
 }
 return null;
}
function view(state,viewer,wordMessenger){
 const admitted=state.roundReady?.admitted?.includes(viewer.id);
 const waiting=state.phase==='playing'&&(!!viewer.inLobby||!!admitted);
 const players=state.phase==='playing'&&!waiting?matchRoster(state):lobbyRoster(state);
 const result={resumeKey:viewer.resumeKey,rosterVersion:state.rosterVersion,code:state.code,phase:waiting?'lobby':state.phase,matchInProgress:waiting,matchFormat:state.matchFormat??'teams',matchId:state.matchId??null,game:state.game,players:players.map(({token,resumeKey,lastSeen,hostAuthVersion,apiUsage,inputClient,inputSeq,...player})=>player),hostId:state.hostId,match:waiting?null:state.match,
  supportsOpeningWarmup:true,
  messages:state.messages.filter(publicChat),revision:state.serial,
  fpsConfig:state.matchFormat==='alliance'?{weapon:'studio'}:state.fpsConfig??{weapon:state.phase==='playing'?'pistol':'studio'}};
 if(state.game==='fps'&&state.matchFormat==='alliance'){
  if(state.eventMode!=='official'){
   const portraits=audienceBotPortraits(state.hostId);
   for(const player of result.players){
    if(player.kind==='audience-bot'&&portraits.has(player.id))
     player.raceConfig={...player.raceConfig,character:portraits.get(player.id)};
   }
  }
  const starters=state.fpsStarters??(state.fpsCompletedIds?.length?nextFpsRoster(players,state.fpsCompletedIds):fpsHeatRoster(players,fpsHeatSchedule(players)[0]));
  if(state.fpsSet&&result.phase==='playing'){
   const active=new Set(starters.map(p=>p.id));
   result.fpsSpectator=!active.has(viewer.id);
   if(result.fpsSpectator){
    const index=state.fpsSet.pairs.findIndex((pair,i)=>i>=state.match.round&&pair.some(p=>p.id===viewer.id));
    if(index>=0)result.fpsNextRound=index+1;
   }
   result.fpsSpectators=state.players.filter(p=>!p.bot&&!p.host&&!p.inLobby&&!active.has(p.id))
    .map(({id,name,connectionId,rehearsalBot,rehearsalDriver})=>({id,name,connectionId,rehearsalBot,rehearsalDriver}));
  }
  result.fpsAudienceIds=starters.filter(p=>p.team==='red').map(p=>p.id);
 }
 if(state.matchFormat==='alliance'){
  result.eventMode=state.eventMode??'practice';
  result.fillAudienceBots=state.fillAudienceBots===true;
  result.contribution=viewContributions(state.contributionLedger,viewer.host?null:viewer.id);
  if(state.game==='fps'&&!waiting)result.contribution.fpsRound=viewFpsRoundCredit(state,viewer.host?null:viewer.id);
  const setPoints=finalSetContribution(state,viewer.id);
  if(setPoints!==null)result.contribution.setPoints=setPoints;
  result.skill=viewSkillAwards(state,viewer);
  if(result.eventMode==='practice')for(const award of result.skill.awards)award.isPractice=true;
 }
 if(state.matchFormat==='alliance'&&state.game==='tetris')result.blockAudienceSize=state.blockAudienceSize??10;
 if(waiting&&(state.matchFormat==='alliance'||state.game==='racing')){
  const present=new Set(players.map(p=>p.id));
  result.reservedViewerCount=(state.allianceLineup??[]).filter(p=>!p.withdrawn&&!present.has(p.id)).length;
  const round=nextManualRound(state);
  if(round!==null)result.nextRoundEntry={round,ready:viewer.nextRoundReady===round||!!admitted,locked:(state.roundReady??state.wordReady)?.started===true};
  if(result.nextRoundEntry&&state.rhythmSet&&state.match?.chartVersion>=7)result.nextRoundEntry.scoredRound=rhythmSetProgress(state.rhythmSet,round).scoredRound;
 }
 if(result.phase==='playing'&&state.game==='fps'){
  result.serverTime=Date.now();
  if(state.fpsConnectionVersion===2)result.fpsConnectionVersion=2;
  result.signals=viewer.host?(state.signals||{}):{[viewer.id]:state.signals?.[viewer.id]||{}};
 }
 if(result.phase==='playing'&&state.game==='territory'){
  result.serverTime=Date.now();result.match=viewTerritory(state.match);
 }
 if(state.game==='racing'){
  result.serverTime=Date.now();result.raceConfig=raceConfigFor(players.find(p=>p.id===viewer.id)??viewer);
  if(result.phase==='playing'){
   result.match=viewRace(state.match,result.serverTime);
   if(state.raceSet){
    const {round,tracks}=state.raceSet;
    const remaining=tracks.slice(round).map(id=>raceTrackChoices.find(t=>t.id===id));
    result.match.set={round,total:tracks.length,nextTrack:remaining[0]??null};
    result.roundReadiness=roundReadiness(state,players);
    if(result.roundReadiness){
     result.raceTrackId=remaining[0].id;
     if(viewer.host)result.raceTracks=remaining;
    }
   }
  }
  else {
   result.raceTrackId=state.raceTrackId??defaultRaceTrackId;
   result.raceTracks=raceTrackChoices;
  }
 }
 if(state.game==='rhythm'){
  result.serverTime=Date.now();
  result.rhythmChartVersion=currentRhythmChartVersion;
  result.rhythmSongId=state.match?.songId??state.rhythmSongId??defaultRhythmSongId;
  result.rhythmDifficulty=viewer.rhythmDifficulty??state.rhythmDifficulty??'normal';
  if(result.phase==='playing'){
   result.match=viewRhythmMatch(state.match,viewer.id,result.serverTime);
   if(state.rhythmSet){
    const {round,songs}=state.rhythmSet;
    result.match.set={round,total:songs.length,...rhythmSetProgress(state.rhythmSet),nextSong:rhythmSongChoices.find(song=>song.id===songs[round])??null};
    result.roundReadiness=roundReadiness(state,players);
    if(viewer.host&&result.roundReadiness){
     result.rhythmSongs=songs.slice(round).map(id=>rhythmSongChoices.find(song=>song.id===id)).filter(Boolean);
    }
   }
  }else result.rhythmSongs=rhythmSongChoices;
 }
 if(result.phase==='playing'&&state.game==='word'){
  const base=result.match?.roundScoreBase;
  if(!viewer.host&&base?.cards){
   const cards=Object.fromEntries(Object.entries(base.cards).map(([id,card])=>{
    if(id===viewer.id||!card||!Object.hasOwn(card,'ratingSum'))return [id,card];
    const {ratingSum,...publicScore}=card;
    return [id,publicScore];
   }));
   result.match={...result.match,roundScoreBase:{...base,cards}};
  }
  if(Number.isFinite(state.match?.clockAt)&&state.matchSyncedAt)result.wordClock=state.match.clockAt+Math.max(0,Date.now()-state.matchSyncedAt);
  result.wordReadiness=roundReadiness(state,players);
  if(!state.openingWarmup&&result.contribution&&['break','finished'].includes(state.match?.status))
   result.contribution.wordRound=viewWordRoundCredit(state,viewer.host?null:viewer.id,players);
 }
 if(result.phase==='playing'&&state.game==='tetris'){
  result.roundReadiness=roundReadiness(state,players);
  if(!state.openingWarmup&&result.contribution&&['break','finished'].includes(state.match?.blockSeries?.phase))
   result.contribution.tetrisRound=viewTetrisRoundCredit(state,viewer.host?null:viewer.id);
 }
 if(waiting&&state.game==='tetris'){
  result.blockRoundPhase=state.openingWarmup&&state.match.status==='finished'?'break':state.match?.blockSeries?.phase;
 }
 if(viewer.host&&(result.wordReadiness||result.roundReadiness)){
  const waitingViewers=state.players.filter(p=>p.inLobby&&!p.bot);
  if(waitingViewers.length)result.roundQueue={total:waitingViewers.length,ready:waitingViewers.filter(p=>p.nextRoundReady===nextManualRound(state)).length};
 }
 if(wordMessenger&&result.phase==='playing'&&state.game==='word'&&result.match){
  const {decisions,...match}=result.match;
  result.match=match;
 }
 if(viewer.host){
  result.eventOccupants=state.players.filter(p=>!p.bot&&!p.host).map(({id,eventId,name,inLobby})=>({id,eventId:eventId??id,name,inLobby:!!inLobby}));
  result.actions=state.actions;
  if(state.phase==='playing'&&state.game==='tetris')result.blockCheckpoint=state.blockCheckpoint;
  result.nariPending=!(state.nariJob?.until>Date.now())&&state.messages.some(pendingMention);
 }
 return result;
}
function mentionHistory(messages){
 const history=[];
 for(const reply of messages){
  if(reply.sender!=='boss'||!reply.replyTo||!publicChat(reply))continue;
  const question=messages.find(m=>m.id===reply.replyTo&&publicChat(m));
  if(question)history.push({role:'user',content:question.text},{role:'assistant',content:reply.text});
 }
 return history.slice(-6);
}
function appendChat(messages,message){
 messages.push(message);
 while(messages.length>100){
  // A burst of chat must not discard a question still waiting for its answer.
  const index=messages.findIndex((m,i)=>i<messages.length-1&&!pendingMention(m));
  if(index<0)break;
  messages.splice(index,1);
 }
}
async function answerMention(request,env,code,data,bossApi){
 for(let attempt=0;attempt<8;attempt++){
  const row=await getRoom(env.DB,code);
  const state=row&&JSON.parse(row.state);
  const host=state?.players.find(p=>p.host&&p.verified&&p.token===data.token);
  if(!host||(!env.LOCAL_TRUSTED&&(!env.ARENA_HOST_SECRET_HASH||host.hostAuthVersion!==env.ARENA_HOST_SECRET_HASH)))return roomError('진행자 연결이 필요합니다.',403);
  const now=Date.now(),ask=state.messages.find(pendingMention);
  if(!ask||state.nariJob?.until>now)return roomJson({});
  const usage=host.apiUsage||={chat:0,voice:0,chatAt:0,voiceAt:0};
  if(now-usage.chatAt<CHAT_INTERVAL_MS)return roomJson({retryAfter:CHAT_INTERVAL_MS-(now-usage.chatAt)});
  const available=usage.chat<CHAT_LIMIT;
  if(available){usage.chat++;usage.chatAt=now;}
  const job=crypto.randomUUID();
  state.nariJob={id:job,until:now+30000};
  if(!(await saveRoom(env.DB,row,state)).meta?.changes)continue;
  let text='〔로컬 대사〕 잠깐, 연결이 끊겼어. 조금 있다 다시 불러 줘.',ticket=null;
  if(available){
   try{
    const response=await bossApi(new Request(new URL('/api/boss/chat',request.url),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
     message:ask.text,history:mentionHistory(state.messages),context:ask.context,
     voice:data.voice===true,voiceId:'mDxkcO3nsRCNeB4si9qg'
    })}),env);
    if(response.ok){const result=await response.json();text=result.reply;ticket=result.ticket;}
   }catch{/* Keep the visible connection fallback. */}
  }else text='〔로컬 대사〕 오늘은 목이 다 쉬었어. 이번에는 채팅 좀 구경할게.';
  for(let retry=0;retry<8;retry++){
   const latest=await getRoom(env.DB,code);
   if(!latest)return roomJson({});
   const next=JSON.parse(latest.state);
   if(next.nariJob?.id!==job)return roomJson({});
   delete next.nariJob;
   const question=next.messages.find(m=>m.id===ask.id);
   if(question&&!question.answered){
    question.answered=true;
    appendChat(next.messages,{id:crypto.randomUUID(),sender:'boss',name:'개나리',kind:'reply',replyTo:ask.id,
     scope:'all',text,at:Date.now()});
   }
   next.serial++;
   if((await saveRoom(env.DB,latest,next)).meta?.changes)return roomJson(question&&ticket?{speech:{text,ticket}}:{});
  }
  break;
 }
 return roomError('잠시 후 다시 시도해 주세요.',409);
}
function eventFailure(message,status=409){const error=new Error(message);error.status=status;throw error;}
async function updateEventRoom(db,code,change){
 if(!allowedCode(code))return null;
 for(let attempt=0;attempt<12;attempt++){
  const row=await getRoom(db,code);if(!row)return null;
  const state=JSON.parse(row.state);
  if(!change(state))return state;
  state.serial++;
  if((await saveRoom(db,row,state)).meta?.changes)return state;
 }
 eventFailure('동시에 변경되었습니다. 잠시 후 다시 시도해 주세요.');
}
async function operations(request,env,data){
 const code=normCode(data.code),db=env.DB;
 let room=null;
 if(allowedCode(code)){const row=await getRoom(db,code);room=row&&JSON.parse(row.state);}
 const moderator=room?.players.find(p=>p.host&&p.verified&&p.token===data.token&&(env.LOCAL_TRUSTED||p.hostAuthVersion===env.ARENA_HOST_SECRET_HASH));
 const mode=async value=>{
  if(value===undefined)return room?.eventMode??'practice';
  if(!room||!['practice','official'].includes(value))eventFailure('대기실과 경기 구분을 확인해 주세요.');
  room=await updateEventRoom(db,code,state=>{
   if(state.phase!=='lobby')eventFailure('경기가 끝난 뒤 공식·연습 설정을 변경해 주세요.');
   if((state.eventMode??'practice')===value)return false;
   // Keep five-course racing progression separate when practice intervenes.
   const old=state.eventMode??'practice';
   (state.modeSkillSeries??={})[old]=state.skillSeries??{};
   (state.modeSkillAwards??={})[old]=state.skillAwards??{};
   state.skillSeries=state.modeSkillSeries[value]??{};
   state.skillAwards=state.modeSkillAwards[value]??{};
   state.eventMode=value;return true;
  });
 };
 return eventApi(request,env,data,{json:roomJson,error:roomError,mode,
  host:async()=>!!moderator||await validHostSecret(data.hostSecret,env.ARENA_HOST_SECRET_HASH)||
   (!!data.credential&&await verifyPasskey(request,env,data)),
  publicAttempt:async action=>{const hit=await joinAttempt(request,env,'!join:event-'+action+':');return !!hit&&hit.count<=20;},
  prepareBan:async id=>{
   if(!/^[\w:-]{1,128}$/.test(id??''))eventFailure('대상 참가자를 확인해 주세요.',400);
   if(room?.players.some(p=>p.id===id&&(p.host||p.bot)))eventFailure('시청자만 강제퇴장할 수 있습니다.',400);
   if(!await getEventPerson(db,id)&&!room?.players.some(p=>!p.bot&&!p.host&&(p.eventId??p.id)===id))eventFailure('대상 참가자를 찾을 수 없습니다.',404);
  },
  evict:async id=>{
   const entry=await getEventPerson(db,id);
   for(const targetCode of new Set([...(entry?.roomCodes??[]),code])){
    await updateEventRoom(db,targetCode,state=>{
     const target=state.players.find(p=>!p.host&&!p.bot&&(p.eventId??p.id)===id);
     if(!target)return false;
     const tracked=state.allianceLineup?.find(p=>p.id===target.id);
     if(tracked)tracked.withdrawn=true;
     if(state.phase==='playing')(state.roundRemovedIds??=[]).push(target.id);
     const member=state.members?.[target.resumeKey];if(member)member.eventId=id;
     (state.ejectedSessions??={})[target.token]=id;
     const departing=matchRoster(state).find(p=>p.id===target.id);
     if(departing)syncRaceRoster(state.match,[{...departing,inLobby:true}]);
     removeParticipant(state,target);
     syncRaceRoster(state.match,matchRoster(state));
     syncRhythmRoster(state.match,matchRoster(state),Date.now());
     return true;
    });
   }
  },
  clearSeries:async(game,seriesId)=>{await updateEventRoom(db,code,state=>{
   if(state.officialSports?.[game]?.seriesId!==seriesId)return false;
   if(state.activeEventSport===game)delete state.activeEventSport;
   delete state.officialSports[game];
   if(state.eventMode==='official'){delete state.skillSeries?.[game];delete state.skillAwards?.[game];}
   delete state.modeSkillSeries?.official?.[game];delete state.modeSkillAwards?.official?.[game];
   return true;
  });}
 });
}
async function reserveOfficialSport(db,state,data){
 if(state.eventMode!=='official')return;
 if(state.matchFormat!=='alliance')eventFailure('공식 경기는 AI 팀과 시청자 팀 방식으로 시작해 주세요.');
 const {game}=state,event=await readEvent(db),official=event.series[event.official[game]];
 let previous=state.officialSports?.[game];
 if(previous&&event.series[previous.seriesId]?.void){
  // The operator may have voided this series from the title or another room.
  delete state.officialSports[game];
  delete state.skillSeries?.[game];delete state.skillAwards?.[game];
  previous=null;
 }
 const continued=previous&&!previous.finished&&(game==='racing'||previous.awaitingScoredRound||game==='rhythm'&&previous.awaitingScoredSong);
 const seriesId=continued?previous.seriesId:state.hostId+':'+game+':'+((state.eventSeriesCount?.[game]??0)+1);
 const alreadyRegistered='이미 공식 경기가 등록된 종목입니다. 연습으로 시작하거나 행사 운영에서 기존 경기를 무효 처리해 주세요.';
 if(official&&(official.id!==seriesId||official.result||official.excluded))eventFailure(alreadyRegistered);
 if(continued&&game==='racing'&&previous.legs[state.raceTrackId??defaultRaceTrackId])eventFailure('이미 공식 기록이 있는 코스입니다. 다른 코스를 선택해 주세요.');
 if(game==='rhythm'&&(!data.rhythmSet||data.rhythmChartVersion!==currentRhythmChartVersion))eventFailure('공식 리듬게임은 새로고침한 뒤 전체 곡으로 시작해 주세요.');
 if(!(await applyEvent(db,{kind:'reserveSeries',game,seriesId})).official)eventFailure(alreadyRegistered);
 return seriesId;
}
async function handleRoom(request,env,bossApi){
 if(!env.DB)return roomError('대기실 저장소가 준비되지 않았습니다.',503);
 if(!sameOrigin(request))return roomError('허용되지 않은 요청입니다.',403);
 const url=new URL(request.url),path=url.pathname.split('/').at(-1);
 const wordMessenger=request.headers.get('X-Arena-View')==='word-messenger';
 const roomView=(state,viewer)=>{
  const result=view(state,viewer,wordMessenger);
  return env.releaseView?env.releaseView(result,state.phase):result;
 };
 const officialView=async(state,player)=>{
  const response=roomView(state,player),current=response.skill?.current;
  if(state.eventMode!=='official'||!current)return response;
  const event=await readEvent(env.DB),award=event.draws[current.matchId];
  if(!award)return response;
  const visible=publicMarbleAward(award,Date.now());
  const winners=visible.winners.filter(p=>!event.people[award.eventIds?.[p.id]??p.id]?.disqualified);
  Object.assign(current,{drawPhase:visible.phase,winners:winners.map(p=>p.name),
   awarded:winners.some(p=>p.id===player.id),candidate:current.candidate&&!event.people[player.eventId]?.disqualified});
  return response;
 };
 if(request.method==='GET'&&path==='state'){
  const code=normCode(url.searchParams.get('code')),key=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!allowedCode(code))return roomError('다시 입장해 주세요.',401);
  for(let retry=0;retry<8;retry++){
   const row=await getRoom(env.DB,code);if(!row)return roomError('다시 입장해 주세요.',401);
   const state=JSON.parse(row.state),player=state.players.find(p=>p.token===key&&!p.bot);
   if(!player)return state.ejectedSessions?.[key]?bannedResponse():roomError('다시 입장해 주세요.',401);
   if(player.eventId&&await blocked(env.DB,player.eventId))return bannedResponse();
   let migration=null;
   if(!player.eventId&&!player.host&&player.resumeKey){
    const member=state.members?.[player.resumeKey];
    if(member){
     migration=await browserIdentity(request,member.eventBrowserKey);
     player.eventId=member.eventId??migration.id;
     member.eventId=player.eventId;member.eventBrowserKey=migration.key;
     if(await blocked(env.DB,player.eventId))return bannedResponse();
     await applyEvent(env.DB,{kind:'join',id:player.eventId,name:player.name,code});
    }
   }
   const now=Date.now();
   const raceTime=state.match?.time, raceStatus=state.match?.status, raceRules=state.match?.rulesVersion;
   const raceSetAdded=prepareRaceSet(state);
   advanceRoomRace(state.match,now);
   const changedTerritory=state.match?.game==='territory'&&advanceRoomTerritory(state.match,now);
   const upgraded=prepareRoster(state,now),expired=expireParticipants(state,player.id,now);
   const replacedGame=replaceParkedGame(state);
   const contributionChanged=settleContributions(state,now)||settleIdleSkillSeries(state,now);
   captureEventRound(state,now);
   const advanced=advanceFpsSet(state,now);
   const raceReadersGone=state.match?.game==='racing'&&state.match.status==='finished'&&
    !state.raceSet?.tracks[state.raceSet.round]&&!state.players.some(p=>!p.bot&&!p.inLobby);
   const settled=state.phase==='playing'&&(!state.rhythmSet&&rhythmMatchExpired(state.match,now)||
     raceReadersGone||
     (!state.fpsSet&&state.match?.game==='fps'&&now>=state.match.resultsReturnAt)||
     (state.match?.game==='territory'&&state.match.status==='finished'&&now-state.match.phaseEndsAt>=90000));
   if(settled)endMatch(state);
   const changedRhythm=syncRhythmRoster(state.match,matchRoster(state),now);
   const changedRace=syncRaceRoster(state.match,matchRoster(state))||raceSetAdded||state.match?.game==='racing'&&
     (state.match.rulesVersion!==raceRules||state.match.status!==raceStatus||state.match.time-raceTime>=2000);
   const heartbeat=now-(player.lastSeen||0)>=15000;
   if(advanced||upgraded||expired||replacedGame||settled||changedRhythm||changedRace||changedTerritory||contributionChanged)state.serial++;
   if(advanced||upgraded||expired||replacedGame||settled||changedRhythm||changedRace||changedTerritory||contributionChanged||heartbeat||migration||state.eventReceipts?.length){
    player.lastSeen=now;
    if(!(await saveRoom(env.DB,row,state)).meta?.changes)continue;
   }
   const response=roomJson(await officialView(state,player));return migration?migration.attach(response):response;
  }
  return roomError('연결을 다시 확인하고 있습니다.',409);
 }
 if(request.method!=='POST')return roomError('요청을 처리할 수 없습니다.',405);
 if(!request.headers.get('content-type')?.startsWith('application/json'))return roomError('요청 형식이 올바르지 않습니다.',415);
 let data;try{const raw=await request.text();if(raw.length>100000)throw Error();data=JSON.parse(raw);}catch{return roomError('요청이 너무 크거나 올바르지 않습니다.',400);}
 if(!data||typeof data!=='object'||Array.isArray(data))return roomError('요청 형식을 확인해 주세요.',400);
 if(path==='event')return operations(request,env,data);
 if(path==='passkey-register-options')return passkeyOptions(request,env,data,true);
 if(path==='passkey-register')return registerPasskey(request,env,data);
 if(path==='passkey-auth-options')return passkeyOptions(request,env,data,false);
 const code=normCode(data.code);
 if(!allowedCode(code))return roomError('입장 코드는 한글, 영문, 숫자 4~12자로 입력해 주세요.');
 if(path==='fps-relay'){
  const row=await getRoom(env.DB,code);
  if(!row)return roomError('다시 입장해 주세요.',401);
  const state=JSON.parse(row.state);
  const player=state.players.find(p=>p.token===data.token&&!p.bot&&!p.inLobby);
  if(!player||state.phase!=='playing'||state.game!=='fps')return roomError('경기 참가자만 연결할 수 있습니다.',403);
  if(player.eventId&&await blocked(env.DB,player.eventId))return bannedResponse();
  if(!env.TURN_KEY_ID||!env.TURN_API_TOKEN)return roomError('중계 서버 설정이 필요합니다. 진행자에게 알려 주세요.',503);
  try{
   const response=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(env.TURN_KEY_ID)+'/credentials/generate-ice-servers',{
    method:'POST',headers:{Authorization:'Bearer '+env.TURN_API_TOKEN,'Content-Type':'application/json'},
    body:JSON.stringify({ttl:3600}),signal:AbortSignal.timeout(8000)
   });
   if(!response.ok)throw Error('TURN credential request failed');
   const payload=await response.json();
   const iceServers=(Array.isArray(payload.iceServers)?payload.iceServers:[payload.iceServers]).filter(s=>s&&s.username&&s.credential&&(Array.isArray(s.urls)?s.urls:[s.urls]).some(url=>typeof url==='string'&&/^turns?:/i.test(url)));
   if(!iceServers.length)throw Error('No relay servers');
   return roomJson({iceServers});
  }catch{return roomError('중계 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',503);}
 }
 if(path==='nari-reply')return answerMention(request,env,code,data,bossApi);
 let attempt=null;
 if(path==='join'){
  attempt=await joinAttempt(request,env);if(!attempt)return roomError('입장 확인을 할 수 없습니다. 잠시 후 다시 시도해 주세요.',503);
  if(attempt.count>JOIN_LIMIT)return roomJson({error:'입장 시도가 너무 많습니다. 10분 후 다시 시도해 주세요.'},429);
 }
 if(path==='create'){
  if(data.credential?!await verifyPasskey(request,env,data):!env.LOCAL_TRUSTED&&!await validHostSecret(data.hostSecret,env.ARENA_HOST_SECRET_HASH))return roomError('진행자 인증을 확인하지 못했습니다.',403);
  const key=token(),name=cleanName(data.nickname||'요망');
  if(!name||name.length>16)return roomError('닉네임은 1~16자로 입력해 주세요.');
  const host={id:crypto.randomUUID(),name,team:'blue',host:true,verified:true,hostAuthVersion:env.ARENA_HOST_SECRET_HASH||'local',bot:false,ready:true,token:key};
  if(env.LOCAL_TRUSTED===true&&env.ARENA_LOCAL_REHEARSAL===true&&env.REHEARSAL_DRIVER_JOIN===true)host.rehearsalDriver=true;
  const state={code,hostId:host.id,players:[host],phase:'lobby',game:'word',match:null,messages:[],actions:[],serial:1,created:Date.now()};
  if(data.matchFormat==='alliance'){state.game='rhythm';state.matchFormat='alliance';state.prefersAlliance=true;}
  if(state.matchFormat==='alliance'&&data.practiceGame==='fps'){
   state.game='fps';state.eventMode='practice';state.fillAudienceBots=true;
  }
  prepareRoster(state);
  try{await env.DB.prepare('INSERT INTO arena_rooms (code,state,revision,updated_at) VALUES (?,?,1,?)').bind(code,JSON.stringify(state),Date.now()).run();}
  catch{return roomError('이미 사용 중인 입장 코드입니다.',409);}
  return grantEventAdmin(roomJson({token:key,playerId:host.id,...roomView(state,host)}),request,env);
 }
 // All eleven human seats can send their first driving input on the same light.
 const writeAttempts=['race-input','territory-input'].includes(path)?16:8;
 for(let tries=0;tries<writeAttempts;tries++){
  const row=await getRoom(env.DB,code);if(!row)return path==='join'?roomError('입장 코드를 확인해 주세요.',404):roomError('다시 입장해 주세요.',401);
  if(attempt){await releaseJoinAttempt(env.DB,attempt);attempt=null;}
  const state=JSON.parse(row.state);
  prepareRoster(state);
  replaceParkedGame(state);
  let player=state.players.find(p=>p.token===data.token&&!p.bot),result={},identity;
  prepareRaceSet(state);
  if(player?.eventId&&await blocked(env.DB,player.eventId))return bannedResponse();
  if(player||path==='join')advanceRoomRace(state.match,Date.now());
  if((player||path==='join')&&state.match?.game==='territory')advanceRoomTerritory(state.match,Date.now());
  expireParticipants(state,player?.id);
  if(player){
   const now=Date.now();
   settleContributions(state,now);
   settleIdleSkillSeries(state,now);
   captureEventRound(state,now);
  }
  syncRhythmRoster(state.match,matchRoster(state),Date.now());
  if(player)player.lastSeen=Date.now();
  if(path==='join'){
   const name=cleanName(data.nickname);
   if(!name||name.length>16)return roomError('닉네임은 1~16자로 입력해 주세요.');
   if(state.rosterVersion!==2)return roomError('이전 버전의 경기가 끝나면 입장할 수 있습니다.',409);
   const resume=typeof data.resumeKey==='string'&&/^[a-f0-9]{48}$/.test(data.resumeKey)?state.members[data.resumeKey]:null;
   identity=await browserIdentity(request,resume?.eventBrowserKey);
   if(await blocked(env.DB,identity.id)||resume?.eventId&&await blocked(env.DB,resume.eventId))return bannedResponse();
   const known=Object.entries(state.members).find(([,p])=>p.eventId===identity.id);
   const member=resume??known?.[1];
   if(data.resumeKey&&!member)return roomJson({error:'새로 만들어진 대기실입니다. 참가 팀을 다시 선택해 주세요.',resetMembership:true},409);
   const activeMember=member&&state.players.find(p=>p.id===member.id);
   const alliance=state.matchFormat==='alliance';
   let team=member?.team||data.team;
   if(!alliance&&!['blue','red'].includes(team))return roomJson({error:'이 경기는 팀을 선택한 뒤 참가해 주세요.',chooseTeam:true},400);
   const vacancy=activeMember||(alliance?allianceVacancy(state,member):state.players.find(p=>p.team===team&&p.bot&&p.kind!=='boss'));
   if(alliance&&!vacancy)return roomError('시청자 팀 10자리가 모두 찼습니다.',409);
   if(!vacancy)return roomError(member?'처음 선택한 팀이 만석이라 재참여할 수 없습니다.':(team==='blue'?'요망':'나리')+' 팀 동료 5명이 모두 찼습니다. 다른 팀을 선택하거나 입장을 취소해 주세요.',409);
   if(alliance)team=vacancy.team;
   if(state.players.some(p=>p.id!==member?.id&&p.name.toLocaleLowerCase()===name.toLocaleLowerCase())||
      Object.values(state.members).some(m=>m!==member&&m.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return roomError('이미 사용된 닉네임입니다. 재입장은 처음 참가한 브라우저에서 해 주세요.',409);
   const key=token(),resumeKey=resume?data.resumeKey:known?.[0]??token(),eventId=member?.eventId??identity.id;
   if(member?.eventId&&!identity.fresh&&member.eventId!==identity.id)return roomError('처음 참가한 브라우저에서 다시 입장해 주세요.',403);
   player={id:member?.id||eventId,eventId,name:member?.name||name,team,seat:vacancy.seat,host:false,bot:false,ready:state.phase==='playing',token:key,resumeKey,connectionId:crypto.randomUUID(),lastSeen:Date.now()};
   if(member?.rhythmDifficulty)player.rhythmDifficulty=member.rhythmDifficulty;
   if(member?.raceConfig)player.raceConfig=member.raceConfig;
   if(env.LOCAL_TRUSTED===true&&env.ARENA_LOCAL_REHEARSAL===true){
    if(env.REHEARSAL_BOT_JOIN===true||activeMember?.rehearsalBot)player.rehearsalBot=true;
    if(env.REHEARSAL_DRIVER_JOIN===true||activeMember?.rehearsalDriver)player.rehearsalDriver=true;
   }
   if(activeMember?.nextRoundReady)player.nextRoundReady=activeMember.nextRoundReady;
   if(state.match?.game==='racing'&&state.match.status==='finished'&&
     (activeMember?.inLobby||!state.match.cars.some(c=>c.id===player.id&&!c.withdrawn))){
    player.inLobby=true;player.ready=false;
   }
   if(state.phase==='playing'&&state.matchFormat==='duel'){player.inLobby=true;player.ready=false;}
   const lineupEntry=state.allianceLineup?.find(entry=>entry.id===player.id);
   if(alliance&&state.phase==='playing'&&(lineupEntry?.withdrawn||!lineupEntry&&!state.fpsSet||activeMember?.inLobby)){
    player.inLobby=true;player.ready=false;
   }
   if(state.rhythmSet&&!state.rhythmSet.participantIds.includes(player.id)){
    player.inLobby=true;player.ready=false;
   }
   if(state.phase==='playing'&&(state.roundRemovedIds??state.wordRemovedIds)?.includes(player.id)){
    player.inLobby=true;player.ready=false;
   }
   if(activeMember){state.actions=state.actions.filter(a=>a.playerId!==player.id);if(state.signals)delete state.signals[player.id];}
   // A returning seat retains its first admission to this room. Membership
   // keys stay in insertion order across exits and identify pre-upgrade seats.
   const memberKeys=Object.keys(state.members);
   const roomJoinOrder=member?.roomJoinOrder??(member?memberKeys.indexOf(resumeKey)+1:memberKeys.length+1);
   state.members[resumeKey]={...member,id:player.id,eventId,eventBrowserKey:identity.key,name:player.name,team,seat:player.seat,roomJoinOrder};
   await applyEvent(env.DB,{kind:'join',id:eventId,name:player.name,code});
   state.players=state.players.map(p=>p.id===vacancy.id?player:p);
   if(state.phase==='playing'&&state.fpsSet&&!player.inLobby)scheduleFpsViewer(state,player);
   result={token:key,playerId:player.id};
  }else{
   if(!player)return state.ejectedSessions?.[data.token]?bannedResponse():roomError('다시 입장해 주세요.',401);
   const host=player.host;
   if(path==='word-resume'){
    if(!host||state.phase!=='playing'||state.game!=='word'||state.matchId!==data.matchId)return roomError('진행 중인 끝말잇기를 확인해 주세요.',409);
    const active=roomView(state,player).players;
    const players=state.wordRoster?.map(member=>active.find(p=>p.id===member.id)??{...member,inLobby:true})??active;
    return roomJson({match:state.match,checkpoint:state.wordCheckpoint,players,matchFormat:state.matchFormat});
   }
   const matchScoped=state.openedWithWarmup&&(path==='snapshot'||path==='action');
   if(state.phase==='playing'&&(matchScoped||['return','end','snapshot'].includes(path)&&'matchId' in data)&&data.matchId!==state.matchId)return roomError('새 경기가 시작됐어요. 화면을 확인해 주세요.',409);
   if(path==='leave'){
    if(state.phase!=='lobby'&&!player.inLobby)return roomError('먼저 대기실로 돌아가 주세요.',409);
    if(host){const deleted=await env.DB.prepare('DELETE FROM arena_rooms WHERE code = ? AND revision = ?').bind(code,row.revision).run();if(deleted.meta?.changes)return roomJson({closed:true});continue;}
    removeParticipant(state,player);result={left:true};
   }else if(path==='return'){
    if(state.phase==='lobby'||player.inLobby)return roomJson(roomView(state,player));
    const wordFinal=state.game==='word'&&state.match?.roundLimit===7&&state.match.status==='finished';
    const resultsReady=wordFinal||rhythmResultsReady(state.match,Date.now())||['racing','territory','fps'].includes(state.match?.game)&&state.match.status==='finished',fromResults=data.fromResults===true;
    if(fromResults&&state.openingWarmup)return roomError('연습 결과 화면에서 본 경기를 준비해 주세요.',409);
    if(fromResults&&!resultsReady)return roomError('참가자 점수를 집계하고 있습니다. 잠시 뒤 다시 눌러 주세요.',409);
    if(fromResults&&state.rhythmSet?.songs[state.rhythmSet.round])return roomError('다음 곡을 준비하고 있습니다. 결과 화면에서 준비해 주세요.',409);
    if(fromResults&&state.raceSet?.tracks[state.raceSet.round])return roomError('결과 화면에서 다음 코스를 준비해 주세요.',409);
    const automaticReturnAt=state.match?.game==='fps'?state.match.resultsReturnAt:null;
    if(Number.isFinite(automaticReturnAt)){
     if(Date.now()<automaticReturnAt)return roomJson(roomView(state,player));
     if(!advanceFpsSet(state,Date.now()))endMatch(state);
    }else if(host&&(!fromResults||wordFinal||state.match?.finals||state.match?.awaitingNextRound))endMatch(state);
    else{
     player.inLobby=true;player.ready=false;
     const starter=state.allianceLineup?.find(entry=>entry.id===player.id);if(starter)starter.withdrawn=true;
     if(state.rhythmSet||state.raceSet)(state.roundRemovedIds??=[]).push(player.id);
     if(!host&&state.match?.game==='territory')withdrawTerritoryPlayer(state.match,player.id);
     state.actions=state.actions.filter(a=>a.playerId!==player.id);
     if(state.signals)delete state.signals[player.id];
     if(resultsReady){
      if(!state.players.some(p=>!p.bot&&!p.inLobby))endMatch(state);
     }else if(state.rosterVersion!==2&&state.game!=='tetris'&&!state.players.some(p=>p.team===player.team&&!p.inLobby))endMatch(state);
    }
   }else if(path==='ready'){
    if(state.phase!=='lobby'||player.bot||host)return roomError('준비 상태를 변경할 수 없습니다.',409);
    player.ready=Boolean(data.ready);
   }else if(path==='team'){
    return roomError('처음 선택한 팀으로 고정됩니다.',409);
   }else if(path==='bot'){
    return roomError('빈 자리는 봇이 자동으로 채웁니다. 팀장과 봇은 수동으로 변경할 수 없습니다.',409);
   }else if(path==='game'){
    if(!host||state.phase!=='lobby'||!['word','tetris','fps','rhythm','racing'].includes(data.game))return roomError('종목을 변경할 수 없습니다.',403);
    const changed=state.game!==data.game,wasAlliance=state.matchFormat==='alliance';
    state.game=data.game;
    if(allianceGames.has(data.game)&&state.prefersAlliance&&state.matchFormat!=='duel')state.matchFormat='alliance';
    else if(state.matchFormat==='alliance'&&!allianceGames.has(data.game))state.matchFormat='teams';
    if(changed&&(wasAlliance||state.matchFormat==='alliance'))resetAudienceReady(state);
   }else if(path==='match-format'){
    if(!host||state.phase!=='lobby'||!['teams','duel','alliance'].includes(data.format))return roomError('진행자만 대기실에서 경기 방식을 변경할 수 있습니다.',403);
    if(data.format==='alliance'&&!allianceGames.has(state.game))return roomError('이 종목에서 사용할 수 없는 경기 방식입니다.',409);
    if(state.matchFormat!==data.format&&(state.matchFormat==='alliance'||data.format==='alliance'))resetAudienceReady(state);
    state.matchFormat=data.format;
    state.prefersAlliance=data.format==='alliance';
   }else if(path==='audience-bots'){
    if(!host||state.phase!=='lobby'||state.matchFormat!=='alliance'||!allianceGames.has(state.game))return roomError('진행자만 경기 시작 전에 시청자 봇을 설정할 수 있습니다.',403);
    if(typeof data.enabled!=='boolean')return roomError('봇 채우기 설정을 확인해 주세요.');
    if(data.size!==undefined&&(state.game!=='tetris'||![1,10].includes(data.size)))return roomError('시청자 팀 인원 설정을 확인해 주세요.');
    if(Boolean(state.fillAudienceBots)!==data.enabled||data.size!==undefined&&data.size!==(state.blockAudienceSize??10))resetAudienceReady(state);
    state.fillAudienceBots=data.enabled;
    if(data.size!==undefined)state.blockAudienceSize=data.size;
   }else if(path==='race-track'){
    if(!host||state.game!=='racing')return roomError('진행자만 코스를 선택할 수 있습니다.',403);
    if(!validRaceTrackId(data.trackId))return roomError('레이싱 코스를 확인해 주세요.');
    if(state.phase==='lobby'&&data.matchId===undefined)state.raceTrackId=data.trackId;
    else{
     const ready=roundReadiness(state,matchRoster(state)),set=state.raceSet;
     if(!ready&&data.matchId===undefined)return roomError('주행 중에는 코스를 변경할 수 없습니다.',403);
     if(!set||!ready||data.matchId!==state.matchId||data.round!==ready.round)return roomError('코스 결과 화면에서 다음 코스를 선택해 주세요.',409);
     const index=set.tracks.indexOf(data.trackId,set.round);
     if(index<0)return roomError('아직 달리지 않은 코스를 선택해 주세요.',409);
     const [track]=set.tracks.splice(index,1);set.tracks.splice(set.round,0,track);
    }
   }else if(path==='race-config'||path==='character'){
    const member=state.members?.[player.resumeKey];
    if(path==='character'){
     if(host||player.bot)return roomError('시청자만 캐릭터를 변경할 수 있습니다.',403);
     if(state.phase!=='lobby'||player.ready)return roomError('캐릭터를 바꾸려면 대기실에서 준비를 취소해 주세요.',409);
     if(data.character!=='default'&&!isViewerCharacter(data.character))return roomError('캐릭터를 확인해 주세요.');
     if(data.character==='default'){
      if(player.raceConfig)delete player.raceConfig.character;
     }else player.raceConfig={...player.raceConfig,character:data.character};
    }else{
     const ready=roundReadiness(state,matchRoster(state));
     const waiting=player.inLobby&&nextManualRound(state)!==null;
     const locked=state.phase==='lobby'?player.ready:ready?.ids.includes(player.id)||waiting&&player.nextRoundReady===nextManualRound(state);
     if(state.game!=='racing'||state.phase!=='lobby'&&!waiting&&!ready||!host&&locked)return roomError('차량 설정을 바꾸려면 준비를 취소해 주세요.',409);
     if(!updateRaceConfig(player,data))return roomError('차량, 색상, 캐릭터를 확인해 주세요.');
    }
    if(member)member.raceConfig=player.raceConfig;
   }else if(path==='rhythm-song'){
    if(!host||state.game!=='rhythm'||!validRhythmSongId(data.songId))return roomError('연주할 곡을 변경할 수 없습니다.',403);
    if(state.phase==='lobby'&&data.matchId===undefined)state.rhythmSongId=data.songId;
    else if(state.phase==='playing'&&state.rhythmSet){
     const ready=roundReadiness(state,matchRoster(state)),set=state.rhythmSet;
     if(!ready||ready.started||data.matchId!==state.matchId||data.round!==ready.round)return roomError('현재 곡이 끝난 뒤 다음 곡을 골라 주세요.',409);
     const index=set.songs.indexOf(data.songId,set.round);
     if(index<0)return roomError('아직 연주하지 않은 곡을 골라 주세요.',409);
     if(index!==set.round){
      const [song]=set.songs.splice(index,1);
      set.songs.splice(set.round,0,song);
     }
    }else return roomError('연주할 곡을 변경할 수 없습니다.',403);
   }else if(path==='rhythm-config'){
    const waiting=player.inLobby&&nextManualRound(state)!==null;
    if(state.phase!=='lobby'&&!waiting||state.game!=='rhythm'||!validRhythmDifficulty(data.difficulty))return roomError('리듬게임 설정을 변경할 수 없습니다.',403);
    if(!host&&(player.ready||waiting&&player.nextRoundReady===nextManualRound(state)))return roomError('난이도를 바꾸려면 준비를 취소해 주세요.',409);
    player.rhythmDifficulty=data.difficulty;
    if(state.members?.[player.resumeKey])state.members[player.resumeKey].rhythmDifficulty=data.difficulty;
   }else if(path==='fps-config'){
    if(!host||state.phase!=='lobby'||state.game!=='fps'||state.matchFormat==='alliance'||!['studio','pistol','rifle','sniper','grenade','knife'].includes(data.weapon))return roomError('FPS 설정을 변경할 수 없습니다.',403);
    state.fpsConfig={weapon:data.weapon};
   }else if(path==='kick'){
    const inMatch=state.phase==='playing';
    if(!host||inMatch&&!['word','tetris','rhythm','racing'].includes(state.game))return roomError('진행자만 참가자를 내보낼 수 있습니다.',403);
    const target=state.players.find(p=>p.id===data.playerId&&!p.host&&!p.bot);
    if(!target)return roomError('참가자를 찾을 수 없습니다.',404);
    if(inMatch||'matchId' in data||'round' in data){
     const roster=matchRoster(state),ready=roundReadiness(state,roster);
     if(data.matchId!==state.matchId||!ready||data.round!==ready.round||ready.started||
        ready.ids.includes(target.id)||!roster.some(p=>p.id===target.id&&!p.inLobby)){
      return roomError('라운드 휴식 중 아직 준비하지 않은 참가자만 내보낼 수 있습니다.',409);
     }
     const starter=state.allianceLineup?.find(entry=>entry.id===target.id);
     if(starter)starter.withdrawn=true;
     (state.roundRemovedIds??=state.wordRemovedIds??[]).push(target.id);
    }
    removeParticipant(state,target);
   }else if(path==='start'){
    if(!host||state.phase!=='lobby')return roomError('진행자만 시작할 수 있습니다.',403);
    const chartVersion=supportedRhythmChartVersion(data.rhythmChartVersion);
    if(state.game==='rhythm'&&data.rhythmSet===true&&chartVersion<6)return roomError('새 곡을 연주하려면 새로고침해 주세요.',409);
    let songId=state.rhythmSongId??(chartVersion>=7?defaultRhythmSongId:'sul-dambae');
    const fullRhythmSet=state.game==='rhythm'&&data.rhythmSet===true&&chartVersion>=6;
    const songs=fullRhythmSet?rhythmSetSongs(chartVersion,songId):null;
    if(songs)songId=songs[0];
    if(state.game==='rhythm'&&!fullRhythmSet&&!validRhythmSongId(songId,chartVersion))return roomError('새 곡을 연주하려면 새로고침해 주세요.',409);
    const rotating=state.game==='fps'&&state.matchFormat==='alliance';
    const candidates=rotating?lobbyRoster(state):null;
    const pairs=rotating?fpsHeatSchedule(candidates):null;
    const roster=rotating?fpsHeatRoster(candidates,pairs[0]):matchRoster(state);
    if(roster.some(p=>!p.bot&&!p.host&&!p.ready))return roomError('모든 참가자가 준비해야 합니다.',409);
    if(state.matchFormat==='alliance'&&!roster.some(p=>p.team==='red'))return roomError('시청자를 기다리거나 빈자리 봇 채우기를 켜 주세요.',409);
    if(!roster.some(p=>p.team==='blue')||!roster.some(p=>p.team==='red'))return roomError('각 팀에 한 명 이상 필요합니다.',409);
    const now=Date.now();
    if(state.matchFormat==='duel'){
     for(const p of state.players)if(!p.bot&&!p.host){p.inLobby=true;p.ready=false;}
    }
    state.phase='playing';state.matchId=crypto.randomUUID();
    state.matchRelease='broadcast-final-1';
    const seriesId=await reserveOfficialSport(env.DB,state,data);
    const raceInProgress=state.game==='racing'&&state.matchFormat==='alliance'&&(state.eventMode==='official'
     ?Object.keys(state.officialSports?.racing?.legs??{}).length>0
     :!state.skillSeries?.racing?.matchId&&state.skillSeries?.racing?.tracks?.length>0);
    if(data.openingWarmup===true&&['word','tetris','racing'].includes(state.game)&&!raceInProgress){
     state.openedWithWarmup=true;
     state.openingWarmup=true;
    }
    launchEventSport(state,now,seriesId,state.openingWarmup||Boolean(songs&&rhythmSongChoices.find(song=>song.id===songId)?.practice));
    if(state.game==='tetris')state.tetrisInputVersion=2;
    if(state.game==='fps'){
     state.fpsConnectionVersion=2;
     if(!state.fpsConfig)state.fpsConfig={weapon:'studio'};
     state.fpsEntrants=fpsEntrants(roster);
    }
    if(state.matchFormat==='alliance'){
     const entrants=new Set(roster.map(p=>p.id));
     state.allianceLineup=state.players.filter(p=>(rotating||entrants.has(p.id))&&(!p.bot||p.kind==='boss')).map(({id,seat})=>({id,seat}));
     if(rotating){
      state.fpsSet={pairs,heats:[],reviewHeats:state.eventMode!=='official'&&state.fillAudienceBots===true};
      state.fpsStarters=state.fpsEntrants;
      state.fpsCompletedIds=[];
      if(state.skillSeries)delete state.skillSeries.fps;
     }
     state.allianceMatchBots=roster.filter(p=>p.kind==='audience-bot');
     if(state.game==='word')state.wordRoster=wordRosterEntries(roster);
    }
    if(songs){
     state.rhythmSet={songs,round:1,participantIds:roster.filter(p=>!p.bot).map(p=>p.id)};
     if(state.skillSeries)delete state.skillSeries.rhythm;
    }
    state.match=state.game==='rhythm'
     ?createRhythmMatch(state.rhythmDifficulty??'normal',roster,now,state.rhythmChains,songId,chartVersion,state.matchFormat)
     :state.game==='racing'&&state.openingWarmup?createRaceWarmup(roster,now,state.matchFormat)
     :state.game==='racing'?createRaceMatch(roster,now,state.matchFormat,state.raceTrackId)
     :state.game==='fps'?{game:'fps',started:now,status:'connecting'}:newBoardMatch(state,now);
    if(state.openingWarmup)state.match.warmup=true;
    prepareRaceSet(state);
    if(rotating)Object.assign(state.match,{round:1,roundLimit:pairs.length});
    beginContributions(state,roster);
    delete state.rhythmChains;
    state.actions=[];state.signals={};
   }else if(path==='territory-input'){
    if(state.phase!=='playing'||state.game!=='territory'||player.inLobby||data.matchId!==state.matchId)return roomError('이번 영역 탈환전 참가자만 조작할 수 있습니다.',409);
    const error=acceptTerritoryInput(state.match,player.id,data,Date.now());
    if(error)return roomError(error.message,error.status);
   }else if(path==='race-input'){
    if(state.phase!=='playing'||state.game!=='racing'||player.inLobby||state.matchId!==data.matchId)return roomError('이번 레이스 참가자만 조작할 수 있습니다.',409);
    if(!applyRaceInput(state.match,player,data,Date.now()))return roomError('조작 정보를 확인해 주세요.');
   }else if(path==='rhythm-score'){
    if(state.phase!=='playing'||state.game!=='rhythm'||player.inLobby||data.matchId!==state.matchId)return roomError('이번 리듬게임 참가자만 점수를 보낼 수 있습니다.',409);
    const performer=state.matchFormat==='alliance'?matchRoster(state).find(p=>p.id===player.id):player;
    if(!performer)return roomError('이번 곡의 출전자가 아닙니다.',409);
    const score=acceptRhythmScore(state.match,performer,data,Date.now());
    if(score.message)return roomError(score.message,score.status);
    if(score.duplicate)return roomJson(roomView(state,player));
   }else if(path==='fps-next'){
    if(!host)return roomError('진행자만 다음 라운드를 시작할 수 있습니다.',403);
    if(state.phase!=='playing'||data.matchId!==state.matchId||!state.match?.awaitingNextRound||!advanceFpsSet(state,Date.now(),true))
     return roomError('다음 라운드를 시작할 수 있는지 확인해 주세요.',409);
   }else if(path==='fps-go'||path==='fps-finish'){
    if(!host)return roomError('진행자만 경기 상태를 변경할 수 있습니다.',403);
    if(state.phase!=='playing'||state.game!=='fps'||data.matchId!==state.matchId)return roomError('진행 중인 FPS 경기를 확인해 주세요.',409);
    const match=state.match,now=Date.now();
    if(path==='fps-go'){
     if(match.playStartsAt)return roomJson(roomView(state,player));
     state.fpsEntrants??=fpsEntrants(matchRoster(state));
     match.status='running';
     match.playStartsAt=now+fpsOnlineCountdownMs;
     match.playEndsAt=match.playStartsAt+fpsOnlinePlayMs;
    }else{
     if(match.status==='finished')return roomJson(roomView(state,player));
     if(!match.playEndsAt||now<match.playEndsAt)return roomError('경기 시간이 끝난 뒤 결과를 저장해 주세요.',409);
     const results=finalizeFps(state,data.rows);
     if(!results)return roomError('FPS 결과 기록을 확인해 주세요.');
     match.status='finished';
     match.results=results;
     if(state.fpsSet)state.fpsSet.heats.push(results);
     if(state.fpsSet&&match.round===match.roundLimit)match.finals=aggregateFpsResults(state.fpsSet.heats);
     else if(state.fpsSet?.reviewHeats)match.awaitingNextRound=true;
     else match.resultsReturnAt=state.fpsSet?now:now+fpsOnlineResultsMs;
     if(state.fpsStarters){
      const audience=state.fpsStarters.filter(p=>p.team==='red'&&!p.bot).map(p=>p.id);
      state.fpsCompletedIds=[...new Set([...(state.fpsCompletedIds??[]),...audience])];
     }
     state.signals={};
    }
   }else if(path==='end'){
    if(!host)return roomError('진행자만 경기를 종료할 수 있습니다.',403);
    if(state.phase==='lobby')return roomJson(roomView(state,player));
    if(state.match?.game==='fps'&&Date.now()<state.match.resultsReturnAt)return roomJson(roomView(state,player));
    endMatch(state);
   }else if(path==='signal'){
    if((state.fpsConnectionVersion===2||data.matchId)&&data.matchId!==state.matchId)return roomError('새 라운드의 연결을 확인해 주세요.',409);
    if(state.phase!=='playing'||state.game!=='fps'||!['offer','answer'].includes(data.kind)||typeof data.sdp!=='string'||data.sdp.length>16000||!data.sdp.startsWith('v=0'))return roomError('연결 정보를 확인해 주세요.',400);
    const candidates=data.sdp.split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
    const candidateType=env.ARENA_LOCAL_REHEARSAL===true&&env.LOCAL_TRUSTED===true?/ typ host(?: |$)/:/ typ relay(?: |$)/;
    if(!candidates.length||candidates.some(line=>!candidateType.test(line)||/ raddr | rport /.test(line)))return roomError('경기 연결 정보를 확인해 주세요.',400);
    const addresses=data.sdp.split(/\r?\n/).filter(line=>line.startsWith('c=IN IP')||line.startsWith('o='));
    if(addresses.some(line=>!/ IN IP4 0\.0\.0\.0$| IN IP6 ::$|^c=IN IP4 0\.0\.0\.0$|^c=IN IP6 ::$/.test(line)))return roomError('연결 주소를 확인해 주세요.',400);
    const peer=host?state.players.find(p=>p.id===data.playerId&&!p.host&&!p.bot):player;
    if(!peer||peer.inLobby||(host&&data.kind!=='offer')||(!host&&data.kind!=='answer'))return roomError('연결 권한이 없습니다.',403);
    state.signals||={};
    if(state.fpsConnectionVersion===2){
     const failure=recordFpsSignal(state.signals,peer,data);
     if(failure)return failure;
    }else{
     state.signals[peer.id]||={};state.signals[peer.id][data.kind]=data.sdp;
    }
   }else if(path==='snapshot'){
    if(!host||state.phase!=='playing'||['territory','racing','rhythm','fps'].includes(state.game)||!data.match||JSON.stringify(data.match).length>75000)return roomError('경기 상태를 저장할 수 없습니다.',403);
    if(state.game==='tetris'&&(state.matchFormat==='alliance'||data.match.blockSeries||state.match?.blockSeries)&&(!data.match.blockSeries||!data.checkpoint||
       JSON.stringify(data.checkpoint).length>10000))return roomError('블록 배틀 경기 상태를 확인해 주세요.',400);
    if(state.game==='word'&&Number.isFinite(data.match.clockAt)&&data.match.clockAt<state.match.clockAt)return roomJson(roomView(state,player));
    if(state.game==='tetris'&&data.match.blockSeries?.clockAt<state.match?.blockSeries?.clockAt)return roomJson(roomView(state,player));
    if(state.game==='tetris'&&state.matchFormat==='alliance'&&!state.openingWarmup){
     const current=state.match.blockSeries;
     const version=(current?current.creditVersion:state.match.tetrisCreditVersion)??1;
     if((data.match.blockSeries.creditVersion??1)!==version)return roomError('블록 배틀 기여도 계산 기준을 맞추려면 진행자 화면을 새로고침해 주세요.',409);
    }
    const current=manualRound(state),incoming=manualRound(state,data.match),progress=state.roundReady??state.wordReady;
    if(current?.phase==='break'&&(incoming?.phase!=='break'||incoming.round!==current.round)){
     if(data.matchId!==state.matchId||incoming?.round!==current.round+1||progress?.round!==current.round||!progress.started){
      return roomError('다음 라운드 시작 버튼을 눌러 주세요.',409);
     }
    }
    state.match=data.match;
    if(state.game==='tetris'){
     if(state.tetrisInputVersion===2)state.match.tetrisInputVersion=2;
     else delete state.match.tetrisInputVersion;
    }
    if(state.openingWarmup)state.match.warmup=true;
    else delete state.match.warmup;
    if(progress&&progress.round!==incoming?.round){
     delete state.roundReady;delete state.wordReady;
     if(state.matchFormat==='alliance'&&incoming?.round===current?.round+1){
      const roster=matchRoster(state);
      addRoundViewers(state,roster);
      if(state.game==='word'){
       const old=new Map((state.wordRoster??[]).map(p=>[p.id,p]));
       const members=new Map(roster.map(p=>[p.id,p]));
       state.wordRoster=wordRosterEntries((data.match.players??[]).map(p=>members.get(p.id)??old.get(p.id)??p));
      }
     }
    }
    if(state.game==='word'){
     state.matchSyncedAt=Date.now();
     state.wordCheckpoint=data.checkpoint;
    }
    if(state.game==='tetris'&&state.match.blockSeries)state.blockCheckpoint=data.checkpoint;
    if(Number.isInteger(data.ack))state.actions=state.actions.filter(a=>a.seq>data.ack);
   }else if(path==='round-join-ready'){
    const round=nextManualRound(state);
    if(!player.inLobby||round===null||data.round!==round||data.matchId!==state.matchId||(state.roundReady??state.wordReady)?.started){
     return roomError('다음 라운드의 준비 상태를 확인해 주세요.',409);
    }
    if(data.ready===true)player.nextRoundReady=round;
    else delete player.nextRoundReady;
   }else if(path==='round-ready'||path==='word-ready'){
    const roster=matchRoster(state),ready=roundReadiness(state,roster);
    if(data.matchId!==state.matchId||!ready||data.round!==ready.round||!roster.some(p=>p.id===player.id&&!p.host&&!p.bot&&!p.inLobby)){
     return roomError('현재 라운드가 끝난 뒤 준비해 주세요.',409);
    }
    const checked=state.game!=='racing'||data.ready!==false;
    if(ready.started||ready.ids.includes(player.id)===checked)return roomJson(roomView(state,player));
    state.roundReady={round:ready.round,ids:checked?[...ready.ids,player.id]:ready.ids.filter(id=>id!==player.id)};
   }else if(path==='round-start'||path==='word-start-round'){
    if(!host)return roomError('진행자만 다음 라운드를 시작할 수 있습니다.',403);
    const roster=matchRoster(state),ready=roundReadiness(state,roster);
    if(data.matchId!==state.matchId||!ready||data.round!==ready.round)return roomError('현재 라운드가 끝난 뒤 시작해 주세요.',409);
    if(ready.started)return roomJson(roomView(state,player));
    if(ready.ids.length!==ready.total)return roomError('모든 참가자가 준비할 때까지 기다려 주세요.',409);
    const admitted=nextManualRound(state)!==null?admitNextRoundViewers(state,ready.round+1):[];
    if((state.openingWarmup||state.game==='racing')&&state.eventMode==='official'){
     const game=state.game,event=await readEvent(env.DB),sport=state.officialSports?.[game];
     if(!sport||state.activeEventSport!==game||event.official[game]!==sport.seriesId||event.series[sport.seriesId]?.result){
      return roomError('공식 경기 기록이 변경되었습니다. 대기실로 돌아가 주세요.',409);
     }
    }
    if(state.game==='rhythm')startNextRhythmSong(state,matchRoster(state),Date.now());
    else if(state.game==='racing'){
     if(!startNextRaceCourse(state,Date.now()))return roomError('다음 코스에 참가할 시청자를 기다려 주세요.',409);
    }
    else if(state.openingWarmup){
     if(!startScoredBoard(state,Date.now()))return roomError('본 경기에 참가할 시청자를 기다려 주세요.',409);
    }
    else state.roundReady={round:ready.round,ids:[...ready.ids,...admitted],started:true,...(admitted.length?{admitted}:{})};
   }else if(path==='action'){
    if(state.phase!=='playing'||player.inLobby||['territory','racing','rhythm','fps'].includes(state.game))return roomError('지금은 조작할 수 없습니다.',409);
    if(state.roundReady?.admitted?.includes(player.id))return roomError('다음 라운드가 시작되면 조작할 수 있습니다.',409);
    const pieceScoped=state.game==='tetris'&&state.tetrisInputVersion===2;
    if(pieceScoped&&data.matchId!==state.matchId)return roomError('새 경기가 시작되었습니다. 화면을 확인해 주세요.',409);
    if(Array.isArray(data.actions)){
     const allowed=new Set(['left','right','down','cw','ccw','hold','drop']);
     if(state.game!=='tetris'||typeof data.clientId!=='string'||!/^[a-f0-9-]{36}$/.test(data.clientId)||!data.actions.length||data.actions.length>24||
        data.actions.some(item=>!item||!Number.isSafeInteger(item.id)||item.id<1||!allowed.has(item.action)||
         (pieceScoped||item.pieceSerial!==undefined)&&(!Number.isSafeInteger(item.pieceSerial)||item.pieceSerial<1)))return roomError('조작 정보를 확인해 주세요.',400);
     let last=player.inputClient===data.clientId?(player.inputSeq||0):0;
     const fresh=[];
     for(const item of data.actions){
      if(item.id<=last)continue;
      if(item.id!==last+1)return roomError('조작 순서를 다시 맞추고 있습니다.',409);
      last=item.id;fresh.push(item);
     }
     if(state.actions.length+fresh.length>160)return roomError('요청이 밀렸습니다. 잠시 후 다시 시도해 주세요.',429);
     for(const item of fresh)state.actions.push({seq:++state.serial,playerId:player.id,action:item.action,clientId:data.clientId,clientSeq:item.id,round:Number.isSafeInteger(item.round)?item.round:undefined,
      ...(pieceScoped?{pieceSerial:item.pieceSerial}:{})});
     player.inputClient=data.clientId;player.inputSeq=last;
    }else{
     if(pieceScoped)return roomError('새 조작 방식을 적용하려면 화면을 새로고침해 주세요.',409);
     if(typeof data.action!=='string'||data.action.length>100)return roomError('조작 정보를 확인해 주세요.',400);
     if(state.actions.length>=160)return roomError('요청이 밀렸습니다. 잠시 후 다시 시도해 주세요.',429);
     state.actions.push({seq:++state.serial,playerId:player.id,action:data.action,...(state.game==='word'&&Number.isFinite(data.turnDeadline)?{turnDeadline:data.turnDeadline}:{})});
    }
   }else if(path==='chat'){
    const inWord=state.phase==='playing'&&state.game==='word'&&!player.inLobby;
    const blockResults=state.phase==='playing'&&state.game==='tetris'&&!player.inLobby&&
     (state.match?.blockSeries?.phase==='break'||state.match?.status==='finished');
    const fpsChat=state.game==='fps'&&state.phase==='playing'&&(state.match.status==='finished'||
     state.fpsSet&&!state.fpsStarters.some(p=>p.id===player.id));
    const raceResults=state.game==='racing'&&state.phase==='playing'&&state.match.status==='finished';
    if(state.phase!=='lobby'&&!player.inLobby&&!inWord&&!blockResults&&!fpsChat&&!raceResults)return roomError('지금은 채팅을 사용할 수 없습니다.',409);
    const text=cleanText(data.text);if(!text||text.length>200)return roomError('메시지는 1~200자로 입력해 주세요.');
    if(data.scope==='team'||(data.scope==='all'&&text.startsWith('#')))return roomError('전체 채팅만 사용할 수 있습니다. 새로고침한 뒤 다시 입력해 주세요.',409);
    const ask=text.startsWith('@'),body=(ask?text.slice(1):text).trim();
    if(!body)return roomError('메시지를 입력해 주세요.');
    if(ask&&state.messages.filter(pendingMention).length>=100)return roomError('개나리에게 온 질문이 밀려 있습니다. 잠시 후 다시 보내 주세요.',429);
    appendChat(state.messages,{id:crypto.randomUUID(),sender:player.id,name:player.name,scope:'all',text:body,
     ...(!player.host&&isViewerCharacter(player.raceConfig?.character)?{character:player.raceConfig.character}:{}),
     ...(ask?{toNari:true,context:(inWord?'끝말잇기 '+(state.match?.round||1)+'라운드':blockResults?'블록 배틀 결과':raceResults?'레이싱 결과':'대기실')+(state.matchFormat==='alliance'?' · 요망과 나리는 같은 팀이고 상대는 시청자 팀입니다.':'')}:{}),at:Date.now()});
   }else if(path==='boss-reply'){
    if(!host)return roomError('대화 권한이 없습니다.',403);
    // Older hosts post automatic game commentary here.
    if(state.phase==='playing')return roomJson(roomView(state,player));
    const text=cleanText(data.text);if(!text||text.length>240)return roomError('메시지가 올바르지 않습니다.');
    appendChat(state.messages,{id:crypto.randomUUID(),sender:'boss',name:'개나리',scope:'all',kind:'reply',text,at:Date.now()});
   }else return roomError('요청을 찾을 수 없습니다.',404);
  }
  syncRhythmRoster(state.match,matchRoster(state),Date.now());
  syncRaceRoster(state.match,matchRoster(state));
  settleContributions(state,Date.now());
  settleIdleSkillSeries(state,Date.now());
  state.serial++;
  const saved=await saveRoom(env.DB,row,state);
  if(saved.meta?.changes){if(attempt)await releaseJoinAttempt(env.DB,attempt);if(result.left)return roomJson(result);
   const response=roomJson({...result,...await officialView(state,player)});return identity?identity.attach(response):response;}
 }
 return roomError('동시에 변경되어 다시 시도해 주세요.',409);
}

async function authorizeBossRequest(request,env){
 if(!env.DB)return roomError('대기실 저장소가 준비되지 않았습니다.',503);
 if(!/^[a-f0-9]{64}$/.test(env.ARENA_HOST_SECRET_HASH||''))return roomError('진행자 인증이 설정되지 않았습니다.',503);
 const code=normCode(request.headers.get('X-Arena-Room')),key=request.headers.get('X-Arena-Session');
 const path=new URL(request.url).pathname;
 const duel=path.endsWith('/twenty-duel');
 const category=duel||path.endsWith('/chat')||path.endsWith('/twenty')?'chat':'voice';
 for(let attempts=0;attempts<8;attempts++){
  const row=await getRoom(env.DB,code);
  if(!row)return roomError('진행자 연결이 필요합니다.',403);
  const state=JSON.parse(row.state);
  const host=state.players.find(p=>p.host&&!p.bot&&p.verified===true&&p.hostAuthVersion===env.ARENA_HOST_SECRET_HASH&&p.token===key);
  if(!host)return roomError('진행자 연결이 필요합니다.',403);
  const now=Date.now(),usage=host.apiUsage||{chat:0,voice:0,chatAt:0,voiceAt:0};
  const limit=category==='chat'?CHAT_LIMIT:1000,interval=category==='chat'&&!duel?CHAT_INTERVAL_MS:500;
  if(usage[category]>=limit||now-(usage[category+'At']||0)<interval)return roomJson({error:'busy'},429);
  usage[category]++;usage[category+'At']=now;host.apiUsage=usage;
  const result=await saveRoom(env.DB,row,state);if(result.meta?.changes)return null;
 }
 return roomJson({error:'busy'},429);
}

async function roomApi(request,env,bossApi){
 try{return await handleRoom(request,env,bossApi);}
 catch(error){if(Number.isInteger(error.status))return roomError(error.message,error.status);throw error;}
}
export {roomApi,authorizeBossRequest};
