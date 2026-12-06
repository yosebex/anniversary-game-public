const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {Readable} = require('node:stream');
const {DatabaseSync}=require('node:sqlite');
const directory = path.resolve(__dirname,'../dist');
const types = {'.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.mp3':'audio/mpeg','.wav':'audio/wav','.txt':'text/plain; charset=utf-8'};
module.exports=async function start({port=Number(process.env.PORT||4173),rehearsal=null,sampleResults=false}={}) {
 const {bossApi}=await import('./boss.mjs');
 const {roomApi}=await import('./lobby-local.mjs');
 const database=new DatabaseSync(':memory:');
 database.exec(await fs.readFile(path.resolve(__dirname,'../drizzle/0000_arena_rooms.sql'),'utf8'));
 const DB={prepare(sql){return {bind(...values){return {
  async first(){return database.prepare(sql).get(...values)||null;},
  async run(){const result=database.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}};}
 };}};}};
 if (sampleResults && !rehearsal) {
   const {seedDemoEvent}=await import('./demo-event.mjs');
   await seedDemoEvent(DB);
 }
 const bossEnv=process.env.ARENA_ENABLE_ONLINE_BOSS==='1'?{
  OPENAI_API_KEY:process.env.OPENAI_API_KEY,
  OPENAI_MODEL:process.env.OPENAI_MODEL,
  ELEVENLABS_API_KEY:process.env.ELEVENLABS_API_KEY,
  ELEVENLABS_VOICE_ID:process.env.ELEVENLABS_VOICE_ID
 }:{};
 const controls=rehearsal??require('./rehearsal-local.cjs').createLauncher(start);
 const server=http.createServer(async (req,res)=>{
  try {
   const listeningPort=server.address()?.port;
   if (!['127.0.0.1:'+listeningPort,'localhost:'+listeningPort].includes(req.headers.host)) {res.writeHead(403).end();return;}
   const url=new URL(req.url,'http://'+req.headers.host);
   if(url.pathname.startsWith('/api/rehearsal/')||url.pathname==='/rehearsal/join'){
    await controls.handle(req,res,url);return;
   }
   if (url.pathname.startsWith('/api/room/')) {
    const headers=new Headers(req.headers),env={...bossEnv,DB,LOCAL_TRUSTED:true};
    if(rehearsal&&!rehearsal.prepareRequest(req,res,url,headers,env))return;
    const request=new Request(url,{method:req.method,headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
    const response=await roomApi(request,env,bossApi);
    const responseHeaders=Object.fromEntries(response.headers);
    const cookies=response.headers.getSetCookie();
    if(cookies.length)responseHeaders['set-cookie']=rehearsal?cookies.map(cookie=>rehearsal.wrapCookie(cookie)):cookies;
    res.writeHead(response.status,responseHeaders);
    if(rehearsal&&response.ok&&responseHeaders['content-type']?.includes('application/json')){
     const body=await response.json();if(body.code&&body.players)body.localRehearsal=true;
     res.end(JSON.stringify(body));return;
    }
    if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
    return;
   }
   if (url.pathname.startsWith('/api/boss/')) {
    const request=new Request(url,{method:req.method,headers:new Headers(req.headers),...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
    const response=await bossApi(request,bossEnv);
    res.writeHead(response.status,Object.fromEntries(response.headers));
    if(response.body) Readable.fromWeb(response.body).on('error',()=>res.destroy()).pipe(res); else res.end();
    return;
   }
   const name=decodeURIComponent(url.pathname==='/'||url.pathname==='/index.html'?'/lobby.html':url.pathname==='/solo-word.html'?'/index.html':url.pathname);
   if (name.split(/[\\/]/).some(part=>part.startsWith('.') || ['server','client'].includes(part)) || !['GET','HEAD'].includes(req.method)) {res.writeHead(404).end();return;}
   const file=path.resolve(directory,'.'+name);
   if (!file.startsWith(directory+path.sep)) {res.writeHead(403).end();return;}
   const body=await fs.readFile(file);
   res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
   res.end(req.method==='HEAD'?undefined:body);
  } catch { if(!res.headersSent)res.writeHead(404);res.end(); }
 });
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 }catch(error){database.close();throw error;}
 server.on('close',()=>{database.close();if(!rehearsal)controls.close();});
 const origin='http://127.0.0.1:'+server.address().port;
 if(!rehearsal)console.log('Local: '+origin);
 return {origin,close:()=>new Promise(resolve=>{server.close(resolve);server.closeIdleConnections();})};
};

