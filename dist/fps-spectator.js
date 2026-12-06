import * as THREE from './vendor/three.module.js';
import {createWeaponModel} from './fps-characters.js?v=studio-1';

const byId=id=>document.getElementById(id);
const panel=byId('fpsWatch'),playerSelect=byId('fpsWatchPlayer'),frameImage=byId('fpsWatchFrame');
const streamStatus=byId('fpsWatchStatus'),chatStatus=byId('fpsWatchChatStatus');
let rosterVersion='',lastMessageId='',requestPlayer=null,sendChat=null;

export function setupSpectator(onPlayer,onChat){
 requestPlayer=onPlayer;sendChat=onChat;
 playerSelect.addEventListener('change',()=>{
  frameImage.hidden=true;frameImage.removeAttribute('src');streamStatus.textContent='관전 시점을 연결하고 있습니다.';
  requestPlayer(playerSelect.value);
 });
 byId('fpsWatchForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const input=byId('fpsWatchText'),button=event.currentTarget.querySelector('button'),text=input.value.trim();
  if(!text||button.disabled)return;
  button.disabled=true;
  try{await sendChat(text);if(input.value.trim()===text)input.value='';chatStatus.textContent='';}
  catch(error){chatStatus.textContent=error.message;}
  finally{button.disabled=false;}
 });
}
export function selectedPov(){return playerSelect.value;}
export function spectatorStatus(message){streamStatus.textContent=message;}
export function showSpectator(room){
 panel.hidden=false;
 const options=room.players.filter(p=>p.team==='red');
 const version=JSON.stringify(options.map(p=>[p.id,p.name,p.bot]));
 if(version!==rosterVersion){
  const current=playerSelect.value;
  playerSelect.replaceChildren(...options.map(p=>new Option(p.name,p.id)));
  playerSelect.value=options.find(p=>p.id===current)?.id??options.find(p=>!p.bot)?.id??options[0]?.id??'';
  rosterVersion=version;requestPlayer(playerSelect.value);
 }
 const next=room.fpsNextRound?' · 내 출전 '+room.fpsNextRound+'라운드':'';
 byId('fpsWatchRound').textContent=room.match?.round+' / '+room.match?.roundLimit+' 라운드'+next;
 const messages=room.messages||[],lastId=messages.at(-1)?.id??'';
 if(lastId!==lastMessageId){
  const log=byId('fpsWatchMessages'),atEnd=log.scrollHeight-log.clientHeight-log.scrollTop<28;
  log.replaceChildren(...messages.map(message=>{
   const line=document.createElement('p'),name=document.createElement('strong');name.textContent=message.name;
   line.append(name,document.createTextNode(message.text));return line;
  }));
  if(atEnd)log.scrollTop=log.scrollHeight;
  lastMessageId=lastId;
 }
}
export function receivePov(data){
 if(data.id!==playerSelect.value)return;
 if(!data.frame){
  frameImage.hidden=true;streamStatus.textContent='재등장 중입니다.';return;
 }
 if(!data.frame.startsWith('data:image/jpeg;base64,'))return;
 frameImage.src=data.frame;frameImage.hidden=false;
 const seconds=Math.max(0,Math.ceil(data.seconds));
 streamStatus.textContent='AI 팀 '+data.blue+'  ·  '+data.red+' 시청자 팀     '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

// Only the host renders these cameras. A benched viewer receives pixels for a
// selected viewer-team seat and never receives player snapshots or simulation inputs.
export function createPovBroadcaster(){
 const viewerCamera=new THREE.PerspectiveCamera(76,16/9,.06,130),viewport=new THREE.Vector4();
 viewerCamera.rotation.order='YXZ';
 const views=new Map(),weapons=new Map();
 let nextFrame=0;
 return function broadcast({renderer,scene,models,state,peers,match,teams,send}){
  const now=performance.now();
  if(now<nextFrame)return;
  const groups=new Map();
  for(const rec of peers.values()){
   if(!rec.spectator||!rec.watchId||rec.channel.readyState!=='open'||rec.channel.bufferedAmount>60000)continue;
   if(!groups.has(rec.watchId))groups.set(rec.watchId,[]);
   groups.get(rec.watchId).push(rec);
  }
  if(!groups.size)return;
  nextFrame=now+100;
  const source=renderer.domElement;
  if(source.width<2||source.height<2)return;
  const scale=Math.min(1,source.width/480,source.height/270);
  const w=Math.max(1,Math.floor(480*scale)),h=Math.max(1,Math.floor(270*scale));
  renderer.getViewport(viewport);
  try{
   const ratio=renderer.getPixelRatio();renderer.setViewport(0,0,w/ratio,h/ratio);
   for(const [id,recipients] of groups){
    const actor=state.actors.find(a=>a.roomId===id&&a.roomTeam==='red');
    if(!actor)continue;
    if(!actor.hp){for(const rec of recipients)send(rec.channel,{type:'pov',id,frame:null});continue;}
    let entry=views.get(id);
    if(!entry){const canvas=document.createElement('canvas');canvas.width=480;canvas.height=270;entry={canvas,busy:false};views.set(id,entry);}
    if(entry.busy)continue;
    viewerCamera.position.set(actor.x,ArenaLab.fpsMath.eyeHeight(actor),actor.z);
    viewerCamera.rotation.set(actor.pitch||0,actor.yaw||0,0);
    const weaponId=match.weaponFor(actor).id;
    if(!weapons.has(weaponId)){
     const model=createWeaponModel(weaponId,0xffb7a2).weapon;
     model.position.set(.25,-.22,-.7);model.rotation.y=Math.PI;model.scale.setScalar(.7);weapons.set(weaponId,model);
    }
    const held=weapons.get(weaponId);viewerCamera.add(held);scene.add(viewerCamera);
    const visibility=[];
    try{
     for(const other of state.actors){
      const root=models.get(other.id)?.root;if(!root)continue;
      visibility.push([root,root.visible]);root.visible=other.id!==actor.id&&other.hp>0&&!!other.diving===!!actor.diving;
     }
     renderer.render(scene,viewerCamera);
     entry.canvas.getContext('2d').drawImage(source,0,source.height-h,w,h,0,0,480,270);
    }finally{
     scene.remove(viewerCamera);viewerCamera.remove(held);
     for(const [root,visible] of visibility)root.visible=visible;
    }
    entry.busy=true;
    const payload={type:'pov',id,seconds:match.remainingPlayMs(state.time)/1000,blue:teams.blue.kills,red:teams.red.kills};
    entry.canvas.toBlob(blob=>{
     if(!blob||blob.size>45000){entry.busy=false;return;}
     const reader=new FileReader();
     reader.onload=()=>{for(const rec of recipients)if(rec.watchId===id&&rec.channel.bufferedAmount<60000)send(rec.channel,{...payload,frame:reader.result});};
     reader.onloadend=()=>{entry.busy=false;};reader.readAsDataURL(blob);
    },'image/jpeg',.56);
   }
  }finally{renderer.setViewport(viewport);}
 };
}
