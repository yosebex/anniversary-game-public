const {randomBytes}=require('node:crypto');
const {existsSync}=require('node:fs');
const path=require('node:path');

const sports=['word','fps','tetris','rhythm','racing'];
const key=()=>randomBytes(24).toString('hex');
const idleMs=15*60*1000,unclaimedMs=2*60*1000;
function json(res,status,value,headers={}){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
 res.end(JSON.stringify(value));
}
async function readOptions(req,url){
 if(req.method!=='POST'||req.headers.origin&&req.headers.origin!==url.origin||!req.headers['content-type']?.startsWith('application/json'))return null;
 let text='';for await(const chunk of req){text+=chunk;if(text.length>2000)return null;}
 try{const data=JSON.parse(text);return data&&typeof data==='object'&&!Array.isArray(data)?data:null;}catch{return null;}
}
function browserOptions(chromium){
 const candidates=[process.env.ARENA_CHROME_PATH,chromium.executablePath(),
  process.env.PROGRAMFILES&&path.join(process.env.PROGRAMFILES,'Google/Chrome/Application/chrome.exe'),
  process.env['PROGRAMFILES(X86)']&&path.join(process.env['PROGRAMFILES(X86)'],'Microsoft/Edge/Application/msedge.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
 const executablePath=candidates.find(file=>file&&existsSync(file));
 if(!executablePath)throw Error('자동 참가자를 실행할 Chrome 또는 Edge를 찾을 수 없습니다.');
 return {executablePath,headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling','--disable-renderer-backgrounding','--enable-unsafe-swiftshader']};
}
function getChromium(){
 try{return require(process.env.ARENA_PLAYWRIGHT_PATH||'playwright-core').chromium;}
 catch{throw Error('리허설 브라우저 모듈(playwright-core)을 불러올 수 없습니다.');}
}
// All API secrets are exchanged by same-origin POST. The fragment is a single-use
// ticket; neither a room token nor the simulated host's credentials go into a URL.
const bootstrap=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>리허설 입장</title>
<p role="status">리허설 대기실에 입장하고 있습니다.</p><script>
(async()=>{
 try{
  const response=await fetch('/api/rehearsal/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:location.hash.slice(1)})});
  const data=await response.json();if(!response.ok)throw Error(data.error);
  sessionStorage.setItem('arenaRoomSession',JSON.stringify(data.session));
  sessionStorage.setItem('arenaRehearsal',JSON.stringify(data.rehearsal));
  location.replace('/lobby.html');
 }catch(error){document.querySelector('p').textContent=error.message||'리허설 입장에 실패했습니다. 원래 대기실에서 다시 시작해 주세요.';}
})();
</script></html>`;

function createLauncher(startServer){
 const live=new Set();
 return {
  async handle(req,res,url){
   if(url.pathname==='/api/rehearsal/status'&&req.method==='GET'){json(res,200,{available:true});return;}
   if(url.pathname!=='/api/rehearsal/start'){json(res,404,{error:'리허설을 찾을 수 없습니다.'});return;}
   const options=await readOptions(req,url);
   if(!options||!['host','viewer'].includes(options.role)||options.game!==undefined&&!sports.includes(options.game)){
    json(res,400,{error:'리허설 역할과 종목을 확인해 주세요.'});return;
   }
   const nickname=typeof options.nickname==='string'?options.nickname.normalize('NFC').trim():'연습 참가자';
   if(options.role==='viewer'&&(!nickname||nickname.length>16||['요망','개나리'].includes(nickname))){
    json(res,400,{error:'요망과 개나리를 제외한 1~16자의 닉네임을 입력해 주세요.'});return;
   }
   if(live.size>=2){json(res,409,{error:'리허설 두 개가 열려 있습니다. 사용을 마친 리허설을 종료해 주세요.'});return;}
   const run=new Rehearsal(options.role,nickname,options.game??'word',url.origin+'/lobby.html',()=>live.delete(run));
   live.add(run);
   try{const entry=await run.start(startServer);json(res,200,{url:entry});}
   catch(error){await run.close();console.error('리허설 준비:',error.message);json(res,503,{error:'리허설을 준비하지 못했습니다. '+error.message});}
  },
  close(){for(const run of live)void run.close();}
 };
}

class Rehearsal{
 constructor(role,nickname,game,returnUrl,onClose){
  Object.assign(this,{role,nickname,game,returnUrl,onClose});
  this.cookiePrefix='rehearsal_'+randomBytes(8).toString('hex')+'_';
  this.setupKey=key();this.adminKey=randomBytes(32).toString('hex');this.endToken=key();
  this.ticket=key();this.code=randomBytes(4).toString('hex').toUpperCase();
  this.drivers=[];this.workers=[];this.claimed=false;this.closed=false;
 }
 wrapCookie(cookie){
  // Rehearsal identities only need to survive refreshes in this browser session.
  return this.cookiePrefix+cookie.replace(/Path=\//i,'Path=/api').replace(/;\s*Max-Age=[1-9]\d*/gi,'');
 }
 prepareRequest(req,res,url,headers,env){
  const internal=headers.get('x-rehearsal-setup')===this.setupKey;
  const action=url.pathname.split('/').at(-1);
  if(!internal&&(action==='create'||action.startsWith('passkey-'))){
   json(res,403,{error:'현재 리허설 대기실을 이용해 주세요.'});return false;
  }
  env.ARENA_LOCAL_REHEARSAL=true;
  env.REHEARSAL_BOT_JOIN=internal&&url.pathname==='/api/room/join'&&headers.get('x-rehearsal-player')==='stand-in';
  env.REHEARSAL_DRIVER_JOIN=internal&&['/api/room/create','/api/room/join'].includes(url.pathname)&&headers.get('x-rehearsal-player')==='driver';
  env.ARENA_HOST_SECRET_HASH=this.adminKey;
  headers.delete('x-rehearsal-setup');headers.delete('x-rehearsal-player');
  // Loopback ports have separate Web Storage but share the browser's HTTP cookies.
  const scoped=(headers.get('cookie')||'').split(';').map(value=>value.trim())
   .filter(value=>value.startsWith(this.cookiePrefix)).map(value=>value.slice(this.cookiePrefix.length));
  headers.delete('cookie');if(scoped.length)headers.set('cookie',scoped.join('; '));
  if(!internal&&this.claimed&&headers.get('authorization')==='Bearer '+this.owner.session.token)this.lastActive=Date.now();
  return true;
 }
 async handle(req,res,url){
  if(url.pathname==='/api/rehearsal/status'&&req.method==='GET'){json(res,200,{available:false});return;}
  if(url.pathname==='/rehearsal/join'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end(bootstrap);return;
  }
  const data=await readOptions(req,url);
  if(!data){json(res,400,{error:'리허설 요청을 확인해 주세요.'});return;}
  if(url.pathname==='/api/rehearsal/redeem'){
   if(this.closed||!this.owner||!this.ticket||this.ticket!==data.ticket){json(res,410,{error:'입장 링크가 만료되었습니다. 원래 대기실에서 리허설을 다시 시작해 주세요.'});return;}
   this.ticket=null;this.claimed=true;this.lastActive=Date.now();
   const games=[this.game,...sports.filter(id=>id!==this.game)];
   for(const worker of this.workers){
    const stop=this.drive(worker.page,{role:worker.role,games,participantId:this.owner.session.playerId});
    this.drivers.push(stop);
   }
   json(res,200,{session:this.owner.session,rehearsal:{role:this.role,returnUrl:this.returnUrl,endToken:this.endToken}},
    {'Set-Cookie':Object.values(this.owner.cookies)});return;
  }
  if(!this.claimed||data.endToken!==this.endToken){json(res,403,{error:'이 리허설의 입장 정보를 확인해 주세요.'});return;}
  if(url.pathname==='/api/rehearsal/heartbeat'){this.lastActive=Date.now();json(res,200,{active:true});return;}
  if(url.pathname==='/api/rehearsal/end'){
   res.once('finish',()=>void this.close());
   json(res,200,{returnUrl:this.returnUrl},{'Set-Cookie':Object.keys(this.owner.cookies).map(name=>name+'=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0')});return;
  }
  json(res,404,{error:'리허설 요청을 찾을 수 없습니다.'});
 }
 async newActor(nickname,{host=false,rehearsalBot=false,driver=false}={}){
  const run=this,cookies={};
  let session=null;
  async function call(endpoint,body=null){
   const headers={'x-rehearsal-setup':run.setupKey,Cookie:Object.values(cookies).map(value=>value.split(';')[0]).join('; ')};
   if(rehearsalBot&&endpoint==='join')headers['x-rehearsal-player']='stand-in';
   if(driver&&['create','join'].includes(endpoint))headers['x-rehearsal-player']='driver';
   let url=run.local.origin+'/api/room/'+endpoint;
   let options;
   if(body===null){url+='?code='+run.code;headers.Authorization='Bearer '+session.token;options={headers};}
   else{
    headers['Content-Type']='application/json';options={method:'POST',headers,
     body:JSON.stringify({code:run.code,...(session?{token:session.token}:{}),...body})};
   }
   const res=await fetch(url,options);
   for(const cookie of res.headers.getSetCookie())cookies[cookie.slice(0,cookie.indexOf('='))]=cookie;
   const data=await res.json();
   if(!res.ok)throw Error(data.error||'리허설 참가자를 연결하지 못했습니다.');
   return data;
  }
  const result=await call(host?'create':'join',host?{nickname:'요망',matchFormat:'alliance'}:{nickname});
  session={code:run.code,token:result.token,playerId:result.playerId};
  if(!host)await call('character',{character:this.viewerCharacters.next().value});
  return {session,cookies,post:(action,data={})=>call(action,data),state:()=>call('state')};
 }
 async addBrowserPlayer(actor,role){
  const context=await this.browser.newContext({viewport:{width:960,height:650},deviceScaleFactor:1});
  await context.addCookies(Object.entries(actor.cookies).map(([name,cookie])=>({name,
   value:cookie.split(';')[0].slice(name.length+1),url:this.local.origin+'/api/',httpOnly:true,sameSite:'Lax'})));
  await context.addInitScript(({session,origin})=>{
   if(location.origin===origin&&!sessionStorage.getItem('arenaRehearsalWorkerInstalled')){
    sessionStorage.setItem('arenaRoomSession',JSON.stringify(session));
    sessionStorage.setItem('arenaRehearsalWorkerInstalled','1');
   }
  },{session:actor.session,origin:this.local.origin});
  const page=await context.newPage();
  await page.goto(this.local.origin+'/lobby.html',{waitUntil:'domcontentloaded'});
  this.workers.push({page,role});
 }
 async start(startServer){
  this.drive=require('../scripts/rehearsal-driver.cjs').driveRehearsalPage;
  const chromium=getChromium(),options=browserOptions(chromium);
  this.local=await startServer({port:0,rehearsal:this});
  this.browser=await chromium.launch(options);
  const host=await this.newActor('요망',{host:true,driver:this.role==='viewer'});
  const {audienceBotPortraits}=await import('../dist/viewer-characters.mjs');
  this.viewerCharacters=audienceBotPortraits(host.session.playerId).values();
  await host.post('game',{game:this.game});
  await host.post('audience-bots',{enabled:true});
  await host.post('event',{action:'mode',mode:'official'});
  this.owner=this.role==='host'?host:await this.newActor(this.nickname);
  const actors=this.role==='viewer'?[{actor:host,role:'host'}]:[];
  const names=['연습생 해솔','연습생 다온','연습생 지우'];
  for(const name of names.filter(name=>name!==this.nickname).slice(0,this.role==='host'?2:1)){
   const actor=await this.newActor(name,{driver:true});actors.push({actor,role:'viewer'});
   await actor.post('event',{action:'predict',name,team:actors.length%2?'viewers':'ai'});
  }
  const {startAudience}=await import('./rehearsal-audience.mjs');
  this.stopAudience=await startAudience({count:8,roomCode:this.code,join:(name,config)=>this.newActor(name,config),host,role:this.role});
  await Promise.all(actors.map(({actor,role})=>this.addBrowserPlayer(actor,role)));
  this.lastActive=Date.now();
  this.timer=setInterval(()=>{if(Date.now()-this.lastActive>(this.claimed?idleMs:unclaimedMs))void this.close();},15000);
  this.timer.unref();
  return this.local.origin+'/rehearsal/join#'+this.ticket;
 }
 async close(){
  if(this.closed)return;
  this.closed=true;clearInterval(this.timer);
  for(const stop of this.drivers)stop?.();
  this.stopAudience?.();
  try{await this.browser?.close();}finally{try{await this.local?.close();}finally{this.onClose();}}
 }
}
module.exports={createLauncher,Rehearsal};
