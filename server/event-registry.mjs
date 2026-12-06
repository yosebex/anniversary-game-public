import {publicMarbleAward,selectSkillAward,startMarbleAward} from './skill-awards.mjs';
import {externalTetrisSeriesId,externalTetrisRounds,externalTetrisRoundPoints} from './external-tetris.mjs';

const EVENT_ID='!event:fourth';
export const externalTetrisPreviousSeriesId='demo:tetris:previous';
export const eventGames=['word','fps','tetris','rhythm','racing'];
const unitsPerPoint=140;
const shareScale=1000000;
const teamNames=new Set(['ai','viewers']);
const objectKeys=new Set([...Object.getOwnPropertyNames(Object.prototype),'prototype']);
const emptyEvent=()=>({people:{},series:{},official:{},manualRequests:{},claims:{},draws:{},audit:[],
  sequence:0,predictionClosedAt:null,clinchedAt:null,clinchedTeam:null});

function fail(message,status=400){
 const error=new Error(message);error.status=status;throw error;
}
function token(value){
 if(typeof value!=='string'||!/^[a-zA-Z0-9._:/-]{1,220}$/.test(value)||objectKeys.has(value))fail('유효한 식별자를 확인해 주세요.');
 return value;
}
function displayName(value){
 if(typeof value!=='string')fail('닉네임을 입력해 주세요.');
 const name=value.trim();
 if(!name||Array.from(name).length>40)fail('닉네임은 1~40자로 입력해 주세요.');
 return name;
}
function gameName(value){if(!eventGames.includes(value))fail('종목을 확인해 주세요.');return value;}
function teamName(value){if(!teamNames.has(value))fail('예측 팀을 선택해 주세요.');return value;}
function record(event,at,action,fields={}){event.audit.push({at,action,...fields});}
const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
const hash=async value=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
export async function eventPersonId(key){
 if(typeof key!=='string'||!/^[a-f0-9]{48,128}$/.test(key))fail('참가자 인증을 다시 확인해 주세요.',401);
 return hash(EVENT_ID+'|browser|'+key);
}
function person(event,id,name){
 token(id);
 const existing=event.people[id];
 if(existing){if(name)existing.name=displayName(name);return existing;}
 return event.people[id]={id,name:displayName(name),order:++event.sequence,joinOrder:null,firstPlayedAt:null,
  firstRound:null,prediction:null,predictionSource:null,predictedAt:null,predictionEligible:false,banned:false,disqualified:false};
}
function activeSeries(event,action){
 const game=gameName(action.game),id=token(action.seriesId);
 if(event.official[game]&&event.official[game]!==id)return null;
 if(event.series[id])return event.series[id].game===game&&!event.series[id].void&&!event.series[id].excluded?event.series[id]:null;
 event.official[game]=id;
 return event.series[id]={id,game,rounds:{},sources:{},result:null,awardId:null};
}
function officialSeries(event){
 return Object.values(event.official).map(id=>event.series[id]).filter(Boolean);
}
function standings(event){
 const active=officialSeries(event);
 const results=active.filter(s=>s.result&&!s.excluded).map(s=>s.result);
 const remaining=eventGames.length-active.filter(s=>s.result||s.excluded).length;
 const wins={ai:0,viewers:0},share={ai:0,viewers:0};
 for(const result of results){
  if(result.winner!=='draw')wins[result.winner]++;
  share.ai+=result.aiShareUnits;share.viewers+=shareScale-result.aiShareUnits;
 }
 let winner=null;
 const gap=wins.ai-wins.viewers,shareGap=share.ai-share.viewers;
 if(gap>remaining||gap===remaining&&shareGap>remaining*shareScale)winner='ai';
 else if(-gap>remaining||-gap===remaining&&-shareGap>remaining*shareScale)winner='viewers';
 else if(!remaining)winner=share.ai===share.viewers?'draw':share.ai>share.viewers?'ai':'viewers';
 return {remaining,wins,share,winner};
}
function updateClinch(event,now){
 const {winner}=standings(event);
 if(event.clinchedTeam===winner)return;
 event.clinchedTeam=winner;event.clinchedAt=winner?now:null;
 record(event,now,winner?'clinch':'reopen',{team:winner});
}
function closePredictions(event,at){
 if(event.predictionClosedAt!==null&&event.predictionClosedAt<=at)return;
 event.predictionClosedAt=at;
 // A committed room can replay an undelivered start receipt. Restore the
 // last choice actually made before that start, even if the room went offline.
 for(const p of Object.values(event.people)){
  if(p.firstPlayedAt!==null||p.predictedAt===null||p.predictedAt<=at)continue;
  const valid=event.audit.filter(x=>x.at<=at&&['manual','predict'].includes(x.action)&&
   (x.id===p.id||x.id===p.claimedManual)).sort((a,b)=>b.at-a.at)[0];
  p.prediction=valid?.team??null;p.predictionSource=valid?(valid.action==='manual'?'manual':'self'):null;
  p.predictedAt=valid?.at??null;p.predictionEligible=!!valid;
  record(event,at,'predictionCutoff',{id:p.id,name:p.name});
 }
}
function attend(event,action,now){
 const s=activeSeries(event,action);
 if(!s)return {official:false};
 const id=token(action.roundId);
 if(s.rounds[id]||s.result&&now>s.result.at)return {official:true};
 if(!Array.isArray(action.entrants))fail('출전 명단을 확인해 주세요.');
 const entrants=action.entrants.map(row=>person(event,row.id,row.name)).filter(p=>!p.banned);
 // The server supplies confirmed round starters, including seats without a turn.
 // Keep this snapshot immutable when someone leaves or retries a request.
 s.rounds[id]=[...new Set(entrants.map(p=>p.id))];
 closePredictions(event,now);
 for(const p of entrants){
  const submitted=action.entrants.find(row=>row.id===p.id)?.joinOrder;
  const order=Number.isSafeInteger(submitted)&&submitted>0?submitted:p.joinOrder??p.order;
  const oldOrder=p.firstRoomOrder??p.joinOrder??p.order;
  if(p.firstPlayedAt!==null&&p.firstPlayedAt<now)continue;
  if(p.firstPlayedAt===now&&(oldOrder<order||oldOrder===order&&p.firstRound<=id))continue;
  p.firstPlayedAt=now;p.firstRound=id;
  p.firstRoomOrder=order;
  const oldTeam=p.prediction;
  if(oldTeam!=='viewers'){
   p.predictionEligible=event.clinchedAt===null||now<event.clinchedAt;
   p.prediction='viewers';p.predictionSource='participation';p.predictedAt=now;
  }else if(p.predictionSource==='participation'&&now<p.predictedAt){
   p.predictedAt=now;
   if(event.clinchedAt===null||now<event.clinchedAt)p.predictionEligible=true;
  }
  record(event,now,'attend',{id:p.id,name:p.name,game:s.game,roundId:id,previousTeam:oldTeam});
 }
 return {official:true};
}
function credit(event,action){
 const s=activeSeries(event,action);
 if(!s)return {official:false};
 const key=token(action.sourceId);
 if(!Array.isArray(action.entries))fail('기여도 기록을 확인해 주세요.');
 const totals=s.sources[key]??={};
 for(const row of action.entries){
  const id=token(row.id);
  if(!event.people[id]||event.people[id].firstPlayedAt===null)continue;
  if(!Number.isSafeInteger(row.units)||row.units<0)fail('기여도 단위를 확인해 주세요.');
  // A source is an absolute cumulative checkpoint. A delayed retry must not
  // remove credit from a later checkpoint of the same official set.
  totals[id]=Math.max(totals[id]??0,row.units);
 }
 return {official:true};
}
function result(event,action,now){
 const s=activeSeries(event,action);
 if(!s)return {official:false};
 const id=token(action.resultId);
 if(s.result){
  if(s.result.id!==id)return {official:false};
  return {official:true};
 }
 if(![...teamNames,'draw'].includes(action.winner))fail('종목 승패를 확인해 주세요.');
 const ai=action.aiShare,viewers=action.viewerShare;
 if(![ai,viewers].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0))fail('두 팀의 종목 점수를 확인해 주세요.');
 const aiShareUnits=ai+viewers===0?shareScale/2:Math.round(shareScale*ai/(ai+viewers));
 s.result={id,winner:action.winner,aiShareUnits,at:now};
 record(event,now,'result',{game:s.game,seriesId:s.id,team:action.winner});
 updateClinch(event,now);
 return {official:true};
}
function voidSeries(event,action,now,updateWinner=true){
 const game=gameName(action.game),old=event.series[event.official[game]];
 const reason=String(action.reason??'').trim().slice(0,240);
 if(!reason)fail('정정 사유를 입력해 주세요.');
 if(action.kind==='excludeSport'&&old?.excluded)return {};
 if(action.seriesId&&old?.id!==action.seriesId)fail('화면을 새로고침한 뒤 대상 경기를 확인해 주세요.',409);
 if(action.kind==='voidSeries'&&!old)fail('정정할 공식 경기가 없습니다.',409);
 if(old){old.void=true;delete event.official[game];}
 if(action.kind==='excludeSport'){
  const id='excluded:'+game+':'+(++event.sequence);
  event.official[game]=id;event.series[id]={id,game,excluded:true,reason};
 }
 record(event,now,action.kind,{game,seriesId:old?.id,reason});
 if(updateWinner)updateClinch(event,now);
 return {};
}
const externalTetrisNames=externalTetrisRounds[0].map(row=>row.name).filter(name=>name!=='요망');

function canImportExternalTetris(event){
 const current=event.official.tetris,old=event.series[externalTetrisPreviousSeriesId];
 return !event.series[externalTetrisSeriesId]&&old?.game==='tetris'&&
  (current===externalTetrisPreviousSeriesId||!current&&old.void);
}
function externalTetrisEntrants(event,overrides){
 if(overrides!=null&&(typeof overrides!=='object'||Array.isArray(overrides)||
    Object.keys(overrides).some(name=>!externalTetrisNames.includes(name))))fail('외부 경기 참가자 연결을 확인해 주세요.');
 const previous=event.series[externalTetrisPreviousSeriesId];
 const previousIds=new Set(Object.values(previous.rounds??{}).flat());
 const people=Object.values(event.people).filter(p=>!p.id.startsWith('manual:')&&(p.roomCodes?.length||previousIds.has(p.id)));
 const entrants=new Map();
 for(const name of externalTetrisNames){
  let selected;
  if(overrides&&Object.hasOwn(overrides,name)){
   selected=people.find(p=>p.id===overrides[name]);
  }else{
   const matches=people.filter(p=>p.name.trim().normalize('NFC')===name);
   const previousMatches=matches.filter(p=>previousIds.has(p.id));
   const candidates=previousMatches.length?previousMatches:matches;
   if(candidates.length===1)selected=candidates[0];
  }
  if(!selected||selected.banned)fail(name+'의 행사 참가자를 확인하고 연결해 주세요.',409);
  entrants.set(name,selected);
 }
 if(new Set(entrants.values()).size!==entrants.size)fail('각 외부 선수에 서로 다른 행사 참가자를 연결해 주세요.',409);
 return entrants;
}
function importExternalTetris(event,action,now){
 const game='tetris',seriesId=externalTetrisSeriesId,sport={game,seriesId};
 const current=event.official[game]??null;
 if(current===seriesId)return {official:true};
 if(current!==action.expectedSeriesId||!canImportExternalTetris(event))fail('블록 배틀 공식 기록이 변경되었습니다. 대상 경기를 다시 확인해 주세요.',409);
 const entrants=externalTetrisEntrants(event,action.playerIds);
 if(current)voidSeries(event,{kind:'voidSeries',game,seriesId:current,reason:'외부 블록 배틀 5라운드 결과로 교체'},now,false);
 const series=activeSeries(event,sport);
 const wins={ai:0,viewers:0},totals=new Map();
 const rounds=externalTetrisRounds.map((round,index)=>{
  const roundId=seriesId+'/r'+(index+1);
  attend(event,{...sport,roundId,entrants:[...entrants.values()]},now);
  const rows=round.map((row,place)=>{
   const team=row.name==='요망'?'ai':'viewers',points=externalTetrisRoundPoints(row,place);
   const total=totals.get(row.name)??{name:row.name,team,ko:0,sent:0,received:0,points:0,wins:0};
   total.ko+=row.ko;total.sent+=row.sent;total.received+=row.received;total.points+=points;
   if(place===0){wins[team]++;total.wins++;}
   totals.set(row.name,total);
   return {...row,place:place+1,points};
  });
  const entries=rows.filter(row=>entrants.has(row.name)).map(row=>({id:entrants.get(row.name).id,units:unitsPerPoint*row.points}));
  credit(event,{...sport,sourceId:roundId,entries});
  return rows;
 });
 const standings=[...totals.values()].sort((a,b)=>b.points-a.points);
 series.externalTetris={seriesId,rounds,standings,wins};
 result(event,{...sport,resultId:seriesId+'/result',winner:wins.viewers>wins.ai?'viewers':'ai',aiShare:wins.ai,viewerShare:wins.viewers},now);
 const viewers={},eventIds={},comparisons={},benchmark=totals.get('요망').points;
 for(const [index,name] of externalTetrisNames.entries()){
  const id='external-player-'+(index+1),points=totals.get(name).points;
  viewers[id]=name;eventIds[id]=entrants.get(name).id;
  comparisons[id]={yomang:points===benchmark?'tie':points>benchmark?'win':'loss',nari:null};
 }
 const award={game,matchId:seriesId+'/award',at:now,comparisons,viewers,eventIds,...selectSkillAward(comparisons)};
 sealAward(event,seriesId,award,now);
 record(event,now,'importExternalTetris',{game,seriesId,previousSeriesId:current});
 return {official:true};
}
function predict(event,action,now){
 const p=person(event,action.id,action.name),team=teamName(action.team);
 if(p.banned)fail('행사 참여가 제한되었습니다.',403);
 if(p.prediction===team)return {};
 if(p.firstPlayedAt!==null||event.predictionClosedAt!==null||event.clinchedAt!==null)fail('승부 예측 등록과 변경이 마감되었습니다.',409);
 p.prediction=team;p.predictionSource='self';p.predictedAt=now;p.predictionEligible=true;
 record(event,now,'predict',{id:p.id,name:p.name,team});return {};
}
async function manual(event,action,now){
 const requestId=action.requestId?token(action.requestId):null;
 const prior=requestId&&event.manualRequests[requestId];
 if(prior){
  if(prior.name!==displayName(action.name)||prior.team!==teamName(action.team))fail('이미 사용된 등록 요청입니다.',409);
  return {claimCode:prior.code,id:prior.id};
 }
 if(event.predictionClosedAt!==null||event.clinchedAt!==null)fail('승부 예측 등록이 마감되었습니다.',409);
 const id='manual:'+crypto.randomUUID(),team=teamName(action.team),p=person(event,id,action.name);
 const code=hex(crypto.getRandomValues(new Uint8Array(12)));
 p.prediction=team;p.predictionSource='manual';p.predictedAt=now;p.predictionEligible=true;p.hasClaim=true;
 event.claims[await hash(code)]=id;
 if(requestId)event.manualRequests[requestId]={code,id,name:p.name,team};
 record(event,now,'manual',{id,name:p.name,team});
 return {claimCode:code,id};
}
async function claim(event,action,now){
 const id=token(action.id),operator=action.kind==='linkPrediction';
 let key,manualId;
 if(operator){
  manualId=token(action.manualId);
  if(!manualId.startsWith('manual:')||!event.people[id]?.roomCodes?.length)fail('수기 예측과 실제 입장한 참가자를 선택해 주세요.');
  if(event.people[id].claimedManual===manualId)return {};
  key=Object.keys(event.claims).find(k=>event.claims[k]===manualId);
 }else{
  const code=String(action.code??'').trim().replaceAll('-','').toLowerCase();
  if(!/^[a-f0-9]{24}$/.test(code))fail('연결 코드를 확인해 주세요.',404);
  key=await hash(code);manualId=event.claims[key];
  if(manualId===id)return {};
 }
 const manual=event.people[manualId];
 if(!key||!manual?.hasClaim||manual.banned)fail('연결할 수 없는 수기 예측입니다.',409);
 const p=person(event,id,event.people[id]?.name??manual.name);
 if(p.banned||p.claimedManual)fail('이미 연결되었거나 참여가 제한된 계정입니다.',409);
 // A first appearance always converts a manual AI pick as well. A late
 // appearance cannot turn a losing prediction into a new winning ticket.
 if(p.firstPlayedAt===null){
  if(!p.prediction||manual.predictedAt>p.predictedAt){
   p.prediction=manual.prediction;p.predictedAt=manual.predictedAt;
   p.predictionSource='manual';p.predictionEligible=manual.predictionEligible;
  }
 }else if(manual.predictionEligible&&manual.prediction==='viewers'&&manual.predictedAt<=p.firstPlayedAt){
  p.predictionEligible=true;
 }
 p.disqualified||=manual.disqualified;
 p.claimedManual=manualId;event.claims[key]=p.id;delete event.people[manualId];
 record(event,now,action.kind,{id:p.id,name:p.name,manualId,manualName:manual.name});
 return {};
}
function moderate(event,action,now){
 const id=token(action.id);
 if(!event.people[id]&&action.kind!=='ban')fail('명부에서 참가자를 찾을 수 없습니다.',404);
 const p=person(event,id,action.name??event.people[id]?.name??'참가자');
 const field=['ban','unban'].includes(action.kind)?'banned':'disqualified';
 const value=action.kind==='ban'||action.kind==='disqualify';
 if(p[field]!==value){
  p[field]=value;
  record(event,now,action.kind,{id:p.id,name:p.name,reason:String(action.reason??'').trim().slice(0,240)});
 }
 return {};
}
function sealAward(event,seriesId,award,now){
 const s=activeSeries(event,{game:award.game,seriesId});
 if(!s)return {official:false};
 const id=token(award.matchId);
 if(!s.awardId&&!event.draws[id]){s.awardId=id;event.draws[id]=award;record(event,now,'sealAward',{game:s.game,matchId:id});}
 return {official:s.awardId===id};
}
async function mutate(event,action,now){
 switch(action.kind){
  case 'join':{
   const p=person(event,action.id,action.name);
   if(p.banned)fail('행사 참여가 제한되었습니다.',403);
   if(action.code&&/^[A-Z0-9가-힣]{4,12}$/u.test(action.code)){
    const rooms=p.roomCodes??=[];
    if(!rooms.includes(action.code))rooms.push(action.code);
   }
   p.joinOrder??=++event.sequence;return {joinOrder:p.joinOrder};
  }
  case 'reserveSeries':return {official:!!activeSeries(event,action)};
  case 'openSeries':{
   const official=!!activeSeries(event,action);
   if(official)closePredictions(event,now);
   return {official};
  }
  case 'attend':return attend(event,action,now);
  case 'score':return credit(event,action);
  case 'result':return result(event,action,now);
  case 'importExternalTetris':return importExternalTetris(event,action,now);
  case 'voidSeries':case 'excludeSport':return voidSeries(event,action,now);
  case 'predict':return predict(event,action,now);
  case 'manual':return manual(event,action,now);
  case 'claim':case 'linkPrediction':return claim(event,action,now);
  case 'ban':case 'unban':case 'disqualify':case 'restorePrize':return moderate(event,action,now);
  case 'sealAward':return sealAward(event,action.seriesId,action.award,now);
  case 'startDraw':{
   const id=token(action.matchId),a=event.draws[id];
   if(!a||!officialSeries(event).some(s=>s.awardId===id))fail('이 공식 경기의 추첨을 찾을 수 없습니다.',404);
   const started=startMarbleAward(a,now);
   if(started!==a){event.draws[id]=started;record(event,now,'startDraw',{game:a.game,matchId:id});}
   return {};
  }
  default:fail('지원하지 않는 행사 요청입니다.',404);
 }
}

const selectEvent=db=>db.prepare('SELECT state, revision FROM arena_rooms WHERE code = ?').bind(EVENT_ID).first();
export async function readEvent(db){
 const row=await selectEvent(db);
 return row?JSON.parse(row.state):emptyEvent();
}
export async function getEventPerson(db,id){
 token(id);
 // This path also runs on real-time game traffic. Return only one identity
 // from SQLite instead of deserializing the entire event at the Worker.
 const row=await db.prepare("SELECT json_extract(state, ?) AS person FROM arena_rooms WHERE code = ?")
  .bind('$.people."'+id+'"',EVENT_ID).first();
 return row?.person?JSON.parse(row.person):null;
}
export async function applyEvents(db,actions,now=Date.now()){
 if(!actions.length)return [];
 for(let attempt=0;attempt<30;attempt++){
  const row=await selectEvent(db),event=row?JSON.parse(row.state):emptyEvent(),results=[];
  for(const action of actions)results.push(await mutate(event,action,Number.isSafeInteger(action.at)?action.at:now));
  const state=JSON.stringify(event);
  if(row?.state===state)return results;
  const write=row?db.prepare('UPDATE arena_rooms SET state = ?, revision = revision + 1, updated_at = ? WHERE code = ? AND revision = ?').bind(state,now,EVENT_ID,row.revision):
   db.prepare('INSERT OR IGNORE INTO arena_rooms (code,state,revision,updated_at) VALUES (?,?,1,?)').bind(EVENT_ID,state,now);
  if((await write.run()).meta.changes)return results;
 }
 fail('요청이 겹쳤습니다. 잠시 후 다시 시도해 주세요.',503);
}
export async function applyEvent(db,action,now=Date.now()){
 return (await applyEvents(db,[{...action,at:now}],now))[0];
}

function eventRanking(event){
 const totals=new Map();
 for(const p of Object.values(event.people))if(p.firstPlayedAt!==null){
  totals.set(p.id,{id:p.id,name:p.name,units:0,points:0,rounds:0,firstPlayedAt:p.firstPlayedAt,
   joinOrder:p.firstRoomOrder??p.joinOrder??p.order,games:{},rank:null,disqualified:p.disqualified});
 }
 for(const s of officialSeries(event)){
  if(s.excluded)continue;
  const scores=new Map();
  for(const round of Object.values(s.rounds))for(const id of round){
   const row=totals.get(id);if(row){row.rounds++;row.games[s.game]??=0;}
  }
  for(const source of Object.values(s.sources))for(const [id,units] of Object.entries(source)){
   scores.set(id,(scores.get(id)??0)+units);
  }
  for(const [id,units] of scores){
   const row=totals.get(id);
   if(!row)continue;
   const capped=Math.min(100*unitsPerPoint,units);
   row.games[s.game]=s.externalTetris?capped/unitsPerPoint:Math.round(capped/unitsPerPoint);
   row.units+=capped;
  }
 }
 const rows=[...totals.values()].sort((a,b)=>Number(a.disqualified)-Number(b.disqualified)||
  b.units-a.units||a.firstPlayedAt-b.firstPlayedAt||a.joinOrder-b.joinOrder||a.id.localeCompare(b.id));
 let last=null,rank=0;
 for(const [i,row] of rows.entries()){
  row.points=Math.round(row.units/unitsPerPoint);
  if(!row.disqualified){
   if(row.units!==last){rank=i+1;last=row.units;}
   row.rank=rank;
  }
 }
 return rows;
}
function prizeLists(event,ranking,winner,finished){
 const rank=ranking.filter(p=>p.rank!==null&&p.rank<=10)
  .map(({id,name,rank})=>({id,name,rank,prize:rank===1?1:rank<=4?2:3}));
 const ranked=new Set(rank.map(p=>p.id));
 const attendance=ranking.filter(p=>!p.disqualified&&!ranked.has(p.id))
  .sort((a,b)=>a.firstPlayedAt-b.firstPlayedAt||a.joinOrder-b.joinOrder||a.id.localeCompare(b.id))
  .slice(0,10).map(({id,name})=>({id,name}));
 const prediction=finished&&teamNames.has(winner)?Object.values(event.people)
  .filter(p=>!p.disqualified&&p.predictionEligible&&p.prediction===winner)
  .map(({id,name})=>({id,name})):[];
 return {rank,attendance,prediction};
}
function personView(p,row){
 return {id:p.id,name:p.name,joined:!!p.roomCodes?.length,rank:row?.rank??null,points:row?.points??0,rounds:row?.rounds??0,
  firstPlayedAt:p.firstPlayedAt,prediction:p.prediction,predictionSource:p.predictionSource,predictedAt:p.predictedAt,
  predictionEligible:p.predictionEligible,banned:p.banned,disqualified:p.disqualified,hasClaim:!!p.hasClaim};
}
export function eventView(event,{personId='',host=false,now=Date.now()}={}){
 const standingsNow=standings(event),finished=!standingsNow.remaining;
 const ranking=eventRanking(event),byId=new Map(ranking.map(p=>[p.id,p]));
 const official=officialSeries(event);
 const sports=Object.fromEntries(official.map(s=>[s.game,{
  seriesId:s.id,excluded:!!s.excluded,reason:s.reason,resultId:s.result?.id,
  winner:s.result?.winner,aiShare:s.result?s.result.aiShareUnits/shareScale:undefined,
  viewerShare:s.result?1-s.result.aiShareUnits/shareScale:undefined
 }]));
 const awards=prizeLists(event,ranking,standingsNow.winner,finished);
 if(!host)for(const key of Object.keys(awards))awards[key]=awards[key].filter(p=>p.id===personId);
 const view={
  isHost:host,phase:finished?'finished':event.predictionClosedAt===null?'open':'playing',
  predictionClosedAt:event.predictionClosedAt,clinchedAt:event.clinchedAt,winner:standingsNow.winner,
  wins:standingsNow.wins,sports,awards,
  me:event.people[personId]?personView(event.people[personId],byId.get(personId)):null,
  ranking:ranking.filter(p=>host||p.id===personId).map(({units,joinOrder,...row})=>row),
  marbles:official.filter(s=>s.awardId).map(s=>{
   const stored=event.draws[s.awardId],award=publicMarbleAward(stored,now);
   award.winners=award.winners.filter(p=>!event.people[stored.eventIds?.[p.id]??p.id]?.disqualified);
   return award;
  })
 };
 const tetris=event.series[event.official.tetris],external=tetris?.externalTetris;
 if(external){
  if(host)view.externalTetris=external;
  else{
   const award=event.draws[tetris.awardId];
   const mySlot=Object.keys(award.eventIds).find(id=>award.eventIds[id]===personId);
   const name=award.viewers[mySlot];
   view.externalTetris={seriesId:external.seriesId,wins:external.wins,standings:external.standings.filter(p=>p.name===name),
    rounds:name?external.rounds.map(round=>round.filter(p=>p.name===name)):[]};
  }
 }
 if(host){
  if(canImportExternalTetris(event))view.externalTetrisNames=externalTetrisNames;
  view.people=Object.values(event.people).map(p=>personView(p,byId.get(p.id)));
  view.predictions=view.people.filter(p=>p.prediction);
  view.audit=event.audit;
  view.archive=Object.values(event.series).filter(s=>s.void).map(s=>({
   game:s.game,seriesId:s.id,matchId:s.awardId??null,resultId:s.result?.id??null,
   winner:s.result?.winner??null
  }));
 }
 return view;
}
export async function getEventView(db,options){
 return eventView(await readEvent(db),options);
}
