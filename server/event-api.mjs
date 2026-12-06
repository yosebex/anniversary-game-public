import {applyEvent,eventPersonId,getEventPerson,getEventView} from './event-registry.mjs';

const secret=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('');
const cookie=(request,name)=>request.headers.get('cookie')?.split(';').map(p=>p.trim()).find(p=>p.startsWith(name+'='))?.slice(name.length+1)||'';
function setCookie(response,request,name,value,seconds){
 const secure=new URL(request.url).protocol==='https:'?'; Secure':'';
 response.headers.append('Set-Cookie',name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+secure);
}
export async function browserIdentity(request,recoveryKey){
 const existing=cookie(request,'arena_event_browser');
 const fresh=!/^[a-f0-9]{48}$/.test(existing),key=fresh?(/^[a-f0-9]{48}$/.test(recoveryKey??'')?recoveryKey:secret()):existing;
 return {id:await eventPersonId(key),key,fresh,attach(response){
  if(fresh)setCookie(response,request,'arena_event_browser',key,365*86400);
  return response;
 }};
}
async function adminKey(env){
 const value=env.ARENA_HOST_SECRET_HASH||(env.LOCAL_TRUSTED?'local-preview-only':null);
 if(!value)return null;
 return crypto.subtle.importKey('raw',new TextEncoder().encode('event-admin:'+value),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
const encode=s=>new TextEncoder().encode(s);
async function issuedAdmin(request,env){
 const [until,signature]=cookie(request,'arena_event_admin').split('.');
 if(!/^\d{10,15}$/.test(until)||!/^\w{64}$/.test(signature??'')||Number(until)<Date.now())return false;
 const key=await adminKey(env);
 return !!key&&crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g),s=>parseInt(s,16)),encode(until));
}
export async function grantEventAdmin(response,request,env){
 const key=await adminKey(env);if(!key)return response;
 const seconds=12*60*60,until=String(Date.now()+seconds*1000);
 const sign=await crypto.subtle.sign('HMAC',key,encode(until));
 const mac=Array.from(new Uint8Array(sign),b=>b.toString(16).padStart(2,'0')).join('');
 setCookie(response,request,'arena_event_admin',until+'.'+mac,seconds);return response;
}
export const bannedResponse=()=>Response.json({banned:true,error:'행사에서 강제퇴장되었습니다. 해제가 필요하면 진행자에게 문의해 주세요.'},
 {status:403,headers:{'Cache-Control':'no-store'}});
export async function blocked(db,id){
 return !!id&&!!(await getEventPerson(db,id))?.banned;
}
export async function eventApi(request,env,data,api){
 const browser=await browserIdentity(request),{DB:db}=env,action=data.action;
 const auth=await api.host(),host=auth||await issuedAdmin(request,env);
 if(!host&&await blocked(db,browser.id))return bannedResponse();
 let receipt={};
 if(action==='view'){
  if(!host&&(data.hostSecret||data.credential))return api.error('진행자 인증을 확인해 주세요.',403);
 }else if(action==='predict'||action==='claim'){
  if(!(await api.publicAttempt(action)))return api.error('시도가 많습니다. 잠시 후 다시 시도해 주세요.',429);
  const change=action==='claim'?{kind:'claim',id:browser.id,code:data.claimCode}:
   {kind:'predict',id:browser.id,name:data.name,team:data.team};
  receipt=await applyEvent(db,change);
 }else{
  if(!host)return api.error('진행자 인증이 필요합니다.',403);
  if(action==='importExternalTetris'&&env.ARENA_LOCAL_REHEARSAL)return api.error('외부 경기 정산은 공식 행사에서만 사용할 수 있습니다.',403);
  if(action==='mode')await api.mode(data.mode);
  else if(action==='ban'){
   await api.prepareBan(data.id);
   await applyEvent(db,{kind:'ban',id:data.id,name:data.name});
   await api.evict(data.id);
  }else{
   const actions={manual:{kind:'manual',name:data.name,team:data.team,requestId:data.requestId},
    importExternalTetris:{kind:'importExternalTetris',expectedSeriesId:data.expectedSeriesId,playerIds:data.playerIds},
    linkPrediction:{kind:'linkPrediction',id:data.id,manualId:data.manualId},
    unban:{kind:'unban',id:data.id},disqualify:{kind:'disqualify',id:data.id,reason:data.reason},restorePrize:{kind:'restorePrize',id:data.id,reason:data.reason},
    startDraw:{kind:'startDraw',matchId:data.matchId},voidSport:{kind:'voidSeries',game:data.game,seriesId:data.seriesId,reason:data.reason},
    excludeSport:{kind:'excludeSport',game:data.game,seriesId:data.seriesId,reason:data.reason}};
   if(!Object.hasOwn(actions,action))return api.error('운영 작업을 확인해 주세요.',400);
   receipt=await applyEvent(db,actions[action]);
   if(action==='voidSport')await api.clearSeries(data.game,data.seriesId);
  }
 }
 const options={personId:browser.id,host};
 const event=await getEventView(db,options);
 if(env.ARENA_LOCAL_REHEARSAL)delete event.externalTetrisNames;
 const response=api.json({event:{...event,isHost:!!host},...(receipt?.claimCode?{claimCode:receipt.claimCode}:{}),eventMode:await api.mode()});
 if(auth)await grantEventAdmin(response,request,env);
 return browser.attach(response);
}
