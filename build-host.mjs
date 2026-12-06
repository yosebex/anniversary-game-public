import {mkdir, readdir, readFile, writeFile, cp, copyFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
const project=path.dirname(fileURLToPath(import.meta.url)), dist=path.join(project,'dist');
const client=path.join(dist,'client'), server=path.join(dist,'server');
await mkdir(client,{recursive:true});await mkdir(server,{recursive:true});
for (const entry of await readdir(dist,{withFileTypes:true})) {
  if (entry.name.startsWith('.') || ['client','server'].includes(entry.name)) continue;
  await cp(path.join(dist,entry.name),path.join(client,entry.name),{recursive:true});
}
// The asset host serves index.html directly for / before the Worker can route it.
// Keep the previous standalone game reachable while making the lobby the entry page.
await copyFile(path.join(client,'index.html'),path.join(client,'solo-word.html'));
await copyFile(path.join(client,'lobby.html'),path.join(client,'index.html'));
for (const output of [client,server]) {
  await copyFile(path.join(project,'LICENSE'),path.join(output,'LICENSE.txt'));
}
await copyFile(path.join(dist,'AI-DICTIONARY-LICENSE.txt'),path.join(server,'AI-DICTIONARY-LICENSE.txt'));
const api=await readFile(path.join(project,'server/boss.mjs'),'utf8');
await copyFile(path.join(project,'server','twenty-duel.mjs'),path.join(server,'twenty-duel.mjs'));
const roomBuild=await build({entryPoints:[path.join(project,'server/lobby.mjs')],bundle:true,platform:'browser',format:'esm',target:'es2022',write:false,legalComments:'inline'});
const rooms=roomBuild.outputFiles[0].text;
await writeFile(path.join(server,'rooms.mjs'),rooms);
let workerApi=api;
for(const asset of ['ai-lexicon.js','tetris-commentary.js','word-commentary.js','twenty-words.js']){
 const source=await readFile(path.join(dist,asset),'utf8');
 workerApi=workerApi.replace(`import '../dist/${asset}';`,()=>source);
}
await writeFile(path.join(server,'index.js'),workerApi+`\nimport {roomApi,authorizeBossRequest} from './rooms.mjs';

export default {async fetch(request,env) {
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/room/')) return roomApi(request,env,bossApi);
 if(url.pathname.startsWith('/api/boss/')){
  if(url.pathname!=='/api/boss/status'){
   const rejected=await authorizeBossRequest(request,env);
   if(rejected)return rejected;
  }
  return bossApi(request,env);
 }
 if(env.ASSETS){
  if(url.pathname==='/')return env.ASSETS.fetch(new Request(new URL('/lobby.html',url),request));
  return env.ASSETS.fetch(request);
 }
 return new Response('Not found',{status:404});
}};
`);
await writeFile(path.join(server,'wrangler.json'),JSON.stringify({name:'yomang-arcade',main:'index.js',compatibility_date:'2025-05-15',d1_databases:[{binding:'DB',database_name:'anniversary-demo',database_id:'00000000-0000-4000-8000-000000000000'}],assets:{directory:'../client',binding:'ASSETS',run_worker_first:['/','/api/*']}},null,2));


