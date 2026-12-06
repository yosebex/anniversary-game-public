import {bindAimButtons, normalFov, scopeFov, scopeSensitivity} from './fps-scope.js?v=toggle-1';
import {landscapePlay} from './fps-landscape.js';
import {renderActorPose,walkWeight} from './fps-visual-motion.js?v=market-surface-03';
import {buildBlockoutScene} from './fps-blockout-scene.js';
import * as THREE from './vendor/three.module.js';
import {CombatPresentation} from './fps-presentation.js?v=audio-settings-1';
import {createCombatCharacter,createWeaponModel,updateCombatCharacter,attachHitBounds,updateHitBounds,disposeSceneObject,observerCamera,COMBAT_CHARACTER_VERSION} from './fps-characters.js?v=market-surface-03';

const $=id=>document.getElementById(id),canvas=$('fpsCanvas'),stage=$('fpsStage'),F=window.ArenaLab.FPS;
const requested=new URLSearchParams(location.search).get('weapon');
const initialWeapon=Object.hasOwn(globalThis.ArenaLab.fpsWeapons,requested)?requested:'pistol';
$('fpsWeapon').value=initialWeapon;
let fireDrag=null;
let game=new F({count:Number($('fpsCount').value),enemyBots:true,weapon:initialWeapon,map:initialWeapon,ready:true}),renderer,scene,camera,viewScene,viewCamera,gun,muzzle,models=[],worldEffects=[],grenadeModels=new Map(),startAt=0,lastFrame=0,lastHUD=0,shownStatus='',eventCursor=0,seenEffect=new WeakSet(),pressed=new Set(),mouseFire=false,touchFire=false,touchSprint=false,touchCrouch=false,joy={x:0,z:0},drag=null,audio=null,ready=false;
const aim=bindAimButtons(canvas,{
 canPlay:()=>playing()&&own().hp>0,
 canScope:()=>game.weapon.id==='sniper',
 setFire:value=>{mouseFire=value;}
});
const touchDevice=matchMedia('(pointer:coarse)');
const landscape=landscapePlay({exitLabel:'경기 종료',onExit:()=>$('fpsAbort').click(),onChange:blocked=>{if(blocked)release();}});
const aimRay=new THREE.Vector3();
function autoFire(){
 if(!touchDevice.matches||!$('fpsTouch').checked||!playing()||document.hidden||!camera)return false;
 return game.crosshairEnemy(own(),game.actors,game.time,camera.position,camera.getWorldDirection(aimRay));
}
const presentation=new CombatPresentation({game:()=>game,scene:()=>scene,models:()=>models,onRespawn:()=>{aim.reset();mouseFire=false;touchFire=false;fireDrag=null;pressed.delete('Space');},status:value=>status(value)});
const config=()=>({count:Number($('fpsCount').value),difficulty:$('fpsDifficulty').value,autoHuman:$('fpsAuto').checked,enemyBots:$('fpsTeams').value==='matched',map:$('fpsWeapon').value,weapon:$('fpsWeapon').value});
const running=()=>game.status==='running',own=()=>game.actors[0],elapsed=()=>Math.max(0,performance.now()-startAt);
function setText(id,value){const el=$(id);if(el.textContent!==String(value))el.textContent=String(value);}
function status(value){setText('fpsStatus',value);}
function box(w,h,d,color,x,y,z,parent=scene,emissive=0){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.75,metalness:.12,emissive,emissiveIntensity:.6}));m.position.set(x,y,z);parent.add(m);return m;}
function texture(draw,w=256,h=128){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function labelTexture(text,color='#c4f378'){return texture((c,w,h)=>{c.fillStyle='#0e2017d9';c.fillRect(0,0,w,h);c.strokeStyle=color;c.lineWidth=5;c.strokeRect(4,4,w-8,h-8);c.fillStyle=color;c.font='700 34px sans-serif';c.textAlign='center';c.fillText(text,w/2,80);});}
function buildWorld(){
 scene=new THREE.Scene();
 camera=new THREE.PerspectiveCamera(76,1,.06,Math.max(game.map.width,game.map.depth)*3);
 camera.rotation.order='YXZ';scene.add(camera);
 buildBlockoutScene(scene,game.map);
 viewScene=new THREE.Scene();viewCamera=new THREE.PerspectiveCamera(76,1,.01,10);viewScene.add(viewCamera);viewScene.add(new THREE.HemisphereLight(0xeaf0ee,0x33453a,2));const viewLight=new THREE.DirectionalLight(0xffffff,1.8);viewLight.position.set(-1,2,1);viewScene.add(viewLight);gun=new THREE.Group();viewCamera.add(gun);gun.scale.setScalar(.78);gun.position.set(.23,-.12,-.72);const held=createWeaponModel(game.weapon.id,game.weapon.id==='rifle'?0xb9a27c:0x83bce7);held.weapon.rotation.y=Math.PI;gun.add(held.weapon);muzzle=held.muzzle;box(.14,.1,.22,0xffddce,-.01,-.2,.18,gun);box(.17,.13,.24,0x202232,-.01,-.25,.31,gun);if(game.weapon.id==='rifle'){box(.12,.1,.18,0xffddce,-.10,-.12,-.31,gun);box(.15,.12,.20,0x202232,-.15,-.16,-.39,gun);}

 rebuildActors();
}
function rebuildWorld(){presentation.reset();for(const e of worldEffects)disposeSceneObject(e.mesh);worldEffects=[];for(const m of grenadeModels.values())disposeSceneObject(m);grenadeModels.clear();models=[];if(scene){scene.traverse(object=>{if(object.isInstancedMesh)object.dispose();});disposeSceneObject(scene);}if(viewScene)disposeSceneObject(viewScene);buildWorld();resize();}
function rebuildActors(){
 for(const m of models)disposeSceneObject(m.root);models=[];
 for(const a of game.actors){
  const boss=a.id==='ai',enemy=a.team==='ai',m=createCombatCharacter(boss?'boss':a.id===0?'yomang':enemy?'bot-enemy':'bot',game.weapon.id,false);
  scene.add(m.root);
  const label=new THREE.Sprite(new THREE.SpriteMaterial({map:labelTexture(boss?'GAENARI':a.id===0?'YOMANG':(enemy?'ENEMY ':'ALLY ')+a.slot,boss?'#ffe09c':a.id===0?'#a9d8fb':enemy?'#cbb7ad':'#aebeb0'),depthTest:true}));label.position.set(0,boss||a.id===0?2.15:2.02,0);label.scale.set(boss||a.id===0?1.15:.70,boss||a.id===0?.43:.26,1);label.userData.annotation=true;m.label=label;m.root.add(label);
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(.43,16),new THREE.MeshBasicMaterial({color:0x10231a,transparent:true,opacity:.3,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.018;shadow.userData.annotation=true;m.root.add(shadow);
  m.hitBounds=attachHitBounds(m.root,window.ArenaLab.fpsMath.actorHitBox);m.lastX=a.x;m.lastZ=a.z;models.push(m);
 }
}
$('fpsAuditionPlay').onclick=()=>{if(!ArenaAudio.volume('effects')){status('소리 설정에서 마스터와 효과음 볼륨을 올려 줘.');return;}void presentation.previewSound($('fpsAudition').value);};
function beginAudio(){presentation.resumeAudio();}
function requestLock(){if($('fpsTouch').checked||game.settings.autoHuman)return;try{const p=canvas.requestPointerLock?.();p?.catch(()=>status('화면 드래그로 시점을 돌릴 수 있어. 방향키도 지원해.'));}catch{status('화면을 드래그해서 시점을 돌려 줘.');}}
function release(){aim.reset();pressed.clear();for(const id of ['fpsTouchSprint','fpsTouchCrouch'])$(id).classList.remove('held');mouseFire=false;touchFire=false;fireDrag=null;touchSprint=false;touchCrouch=false;joy={x:0,z:0};drag=null;game.setInput();$('fpsJoystickKnob').style.transform='';}
function start(){if(!ready||running())return;release();void landscape.start();game=new F({...config(),seed:crypto.getRandomValues(new Uint32Array(1))[0]});startAt=performance.now();eventCursor=0;shownStatus='';seenEffect=new WeakSet();for(const e of worldEffects){scene.remove(e.mesh);e.mesh.geometry.dispose();e.mesh.material.dispose();}worldEffects=[];for(const m of grenadeModels.values()){scene.remove(m);m.geometry.dispose();m.material.dispose();}grenadeModels.clear();rebuildActors();presentation.reset();beginAudio();status(game.settings.autoHuman?'내 자리도 봇이 조작하고 있어. '+game.playMs/60000+'분 동안의 팀 대결을 확인해 봐.':$('fpsTouch').checked?'왼쪽 조이스틱으로 이동하고 오른쪽 화면을 밀어서 조준해.':'WASD 이동 · Shift 달리기 · Ctrl 숙이기 · 클릭 발사 · Space 점프 · R 재장전 · G 수류탄');canvas.focus({preventScroll:true});requestLock();renderHUD();}
$('fpsStart').onclick=start;
$('fpsAbort').onclick=()=>{if(!running())return;game.advanceTo(elapsed());game.abort();release();document.exitPointerLock?.();renderHUD();};
$('fpsExport').onclick=()=>{const data={...game.export(),presentation:{version:7,motionSmoothing:{fixedStepMs:game.stepMs,interpolation:true,noiseFreeAllyFade:true},characterVersion:COMBAT_CHARACTER_VERSION,characterModels:models.map((m,i)=>({actor:game.actors[i].id,character:m.character})),view:game.settings.autoHuman&&$('fpsThirdPerson').checked?'third-person-auto':'first-person',hitBounds:{standing:{...window.ArenaLab.fpsMath.actorHitBox},crouching:{...window.ArenaLab.fpsMath.hitBox({crouching:true})}},respawnFadeMs:650,soundEnabled:ArenaAudio.volume('effects')>0,volume:ArenaAudio.volume('effects'),reduceMotion:$('fpsReduceMotion').checked,processedFeedbackEvents:{...presentation.feedback.total}},exportedAt:new Date().toISOString()},url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=(game.weapon.name+'전')+'-경기기록.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('fpsFullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.().catch(()=>status('브라우저 창을 넓혀서 플레이해 줘.'));};
$('fpsResume').onclick=()=>{canvas.focus();requestLock();};
for(const id of ['fpsCount','fpsDifficulty','fpsAuto','fpsTeams','fpsWeapon'])$(id).onchange=()=>{if(running())return;if(id==='fpsWeapon'){const url=new URL(location.href);url.searchParams.set('weapon',$('fpsWeapon').value);history.replaceState(null,'',url);}game=new F({...config(),ready:true});rebuildWorld();shownStatus='';renderHUD();};
function touchMode(){const on=$('fpsTouch').checked;$('fpsTouchUI').hidden=!on;stage.classList.toggle('touch-enabled',on);if(on)document.exitPointerLock?.();release();}
$('fpsTouch').checked=matchMedia('(pointer:coarse)').matches;$('fpsTouch').onchange=touchMode;touchMode();
$('fpsSensitivity').oninput=()=>setText('fpsSensitivityValue',$('fpsSensitivity').value);
document.querySelectorAll('.fps-nav,.brand').forEach(a=>a.addEventListener('click',e=>{if(running()){e.preventDefault();status('종목을 바꾸려면 먼저 즉시종료를 눌러 줘.');}}));
const chatPanel=$('fpsChatPanel'),chatButton=$('fpsChatOpen');
const chatTyping=()=>document.activeElement===$('fpsChatInput');
function showChat(open) {
 release();
 chatPanel.dataset.typing=open?'yes':'no';
 chatButton.setAttribute('aria-expanded',String(open));
 if(open) {
   if(document.pointerLockElement===canvas) document.exitPointerLock();
   $('fpsChatInput').focus({preventScroll:true});
 } else {
   canvas.focus({preventScroll:true});
   if(running()) requestLock();
 }
}
chatButton.onclick=()=>showChat(true);
$('fpsChatInput').addEventListener('focus',()=>{release();if(document.pointerLockElement===canvas)document.exitPointerLock();});
$('fpsChatClose').onclick=()=>showChat(false);
window.addEventListener('keydown',event=>{
 if(event.isComposing || event.keyCode===229) return;
 if(chatTyping() && event.key==='Escape'){event.preventDefault();showChat(false);}
 else if(!chatTyping() && event.key==='Enter' && !event.repeat && !event.target.closest?.('input,button,textarea,select,a')) {event.preventDefault();showChat(true);}
});
function chatLine(name,text,kind='') {
 const line=document.createElement('div'), label=document.createElement('strong'),body=document.createElement('span');
 line.className='message '+kind;label.textContent=name;body.textContent=text;line.append(label,body);
 const log=$('fpsChatLog');log.append(line);while(log.children.length>60)log.firstChild.remove();log.scrollTop=log.scrollHeight;
}
BossChat.mount({form:$('fpsChatForm'),input:$('fpsChatInput'),user:text=>chatLine('요망',text),boss:text=>chatLine('개나리',text,'boss'),
 context:()=>[game.map.name||'훈련장',game.weapon.name,game.status,'남은 시간 '+$('fpsClock').textContent,'인간 '+game.teamScore+' 대 AI '+game.aiScore].join(' · '),
 fallback:()=>game.teamScore>game.aiScore?'점수판 봤어. 아직 웃기엔 이르지 않아?':'나 여기 있어. 이번 판 끝나고도 그 말 할 수 있겠어?'});
const playing=()=>running()&&!landscape.blocked()&&!game.settings.autoHuman && !chatTyping() && !document.querySelector('dialog[open]');
function action(name){if(!playing())return;game.advanceTo(elapsed());if(name==='reload')game.reload();else game.throwGrenade();canvas.focus({preventScroll:true});renderHUD();}
window.addEventListener('keydown',e=>{if(!playing()||/^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(document.activeElement?.tagName||''))return;if(['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyR','KeyG','KeyQ','ShiftLeft','ShiftRight','ControlLeft','ControlRight'].includes(e.code)){e.preventDefault();if(e.code==='Space'&&e.repeat)return;pressed.add(e.code);if(!e.repeat&&e.code==='Space')game.jump(own());if(!e.repeat&&e.code==='KeyQ')aim.toggle();if(!e.repeat&&e.code==='KeyR')action('reload');if(!e.repeat&&e.code==='KeyG')action('grenade');}});
window.addEventListener('keyup',e=>pressed.delete(e.code));window.addEventListener('blur',release);document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement!==canvas){release();if(running())status('마우스 해제 중 · 클릭해서 고정하거나 드래그로 조준해. 경기 시간은 계속 흘러.');}else status('WASD 이동 · 클릭 발사 · Space 점프 · R 재장전 · G 수류탄 · ESC 키로 마우스 해제');});
canvas.onpointerdown=e=>{if(chatTyping())canvas.focus({preventScroll:true});if(!playing())return;canvas.focus({preventScroll:true});if(e.pointerType==='touch'){e.preventDefault();drag={id:e.pointerId,x:e.clientX,y:e.clientY,touch:true};canvas.setPointerCapture(e.pointerId);}else if((e.button===0||e.button===2)&&document.pointerLockElement!==canvas){drag={id:e.pointerId,x:e.clientX,y:e.clientY,touch:false};canvas.setPointerCapture(e.pointerId);requestLock();}};
canvas.onpointermove=e=>{if(!playing())return;const sensitivity=Number($('fpsSensitivity').value)*.0011*(aim.active?scopeSensitivity:1);if(document.pointerLockElement===canvas)game.look(-e.movementX*sensitivity,-e.movementY*sensitivity);else if(drag&&e.pointerId===drag.id){game.look(-(e.clientX-drag.x)*sensitivity*(drag.touch?1.7:1),-(e.clientY-drag.y)*sensitivity*(drag.touch?1.7:1));drag.x=e.clientX;drag.y=e.clientY;}};
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null;if(type==='pointercancel'&&e.pointerType!=='touch'){mouseFire=false;aim.reset();}});
const stick=$('fpsJoystick');function stickMove(e){const r=stick.getBoundingClientRect(),max=r.width*.34,x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,length=Math.hypot(x,y),scale=Math.min(1,max/Math.max(1,length));joy={x:x*scale/max,z:-y*scale/max};$('fpsJoystickKnob').style.transform=`translate(${x*scale}px,${y*scale}px)`;}
stick.onpointerdown=e=>{e.preventDefault();if(!playing())return;stick.setPointerCapture(e.pointerId);stick.dataset.pointer=String(e.pointerId);stickMove(e);};stick.onpointermove=e=>{if(stick.dataset.pointer===String(e.pointerId))stickMove(e);};for(const type of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(type,()=>{delete stick.dataset.pointer;joy={x:0,z:0};$('fpsJoystickKnob').style.transform='';});
const fireButton=$('fpsTouchFire');
fireButton.onpointerdown=e=>{
 if(!playing()||fireDrag)return;
 e.preventDefault();
 fireButton.setPointerCapture(e.pointerId);
 fireDrag={id:e.pointerId,x:e.clientX,y:e.clientY};
 touchFire=true;
};
fireButton.onpointermove=e=>{
 if(!playing()||fireDrag?.id!==e.pointerId)return;
 const sensitivity=Number($('fpsSensitivity').value)*.0011*1.7*(aim.active?scopeSensitivity:1);
 game.look((fireDrag.x-e.clientX)*sensitivity,(fireDrag.y-e.clientY)*sensitivity);
 fireDrag.x=e.clientX;
 fireDrag.y=e.clientY;
};
for(const type of ['pointerup','pointercancel','lostpointercapture']){
 fireButton.addEventListener(type,e=>{
  if(fireDrag?.id!==e.pointerId)return;
  fireDrag=null;
  touchFire=false;
 });
}
$('fpsScope').onclick=()=>aim.toggle();
$('fpsTouchReload').onclick=()=>action('reload');$('fpsTouchGrenade').onclick=()=>action('grenade');
for(const [id,kind]of [['fpsTouchSprint','sprint'],['fpsTouchCrouch','crouch']]){const button=$(id),set=value=>{if(kind==='sprint')touchSprint=value;else touchCrouch=value;button.classList.toggle('held',value);};button.onpointerdown=e=>{e.preventDefault();if(!playing())return;button.setPointerCapture(e.pointerId);set(true);};for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,()=>set(false));}
function drawMap(){const c=$('fpsMap').getContext('2d'),sx=Math.min(150/game.map.width,116/game.map.depth),sz=sx,ox=(150-game.map.width*sx)/2,oz=(116-game.map.depth*sz)/2,hx=game.map.width/2,hz=game.map.depth/2;c.fillStyle='#10221a';c.fillRect(0,0,150,116);c.save();c.translate(ox,oz);for(const w of game.map.walls){c.fillStyle='#6d8265';c.fillRect((w.x-w.w/2+hx)*sx,(w.z-w.d/2+hz)*sz,w.w*sx,w.d*sz);}for(const a of game.actors){if(a.hp<=0||!!a.diving!==!!own().diving||(a.team==='ai'&&!game.visible(own(),a)))continue;c.fillStyle=a.id==='ai'?'#ff9363':a.team==='ai'?'#d6a79e':a.id===0?'#eefcde':'#dbe0df';c.beginPath();c.arc((a.x+hx)*sx,(a.z+hz)*sz,a.id===0?3.2:2.2,0,Math.PI*2);c.fill();}const d=window.ArenaLab.fpsMath.direction(own().yaw),x=(own().x+hx)*sx,z=(own().z+hz)*sz;c.strokeStyle='#e6f9d8';c.beginPath();c.moveTo(x,z);c.lineTo(x+d.x*8,z+d.z*8);c.stroke();c.restore();}
function renderHUD(){const active=running(),a=own(),stats=game.players[0].stats;$('fpsAuditionPlay').disabled=active;for(const id of ['fpsCount','fpsDifficulty','fpsAuto','fpsTeams','fpsWeapon'])$(id).disabled=active;$('fpsThirdPerson').disabled=!game.settings.autoHuman;$('fpsStart').disabled=!ready||active;$('fpsAbort').disabled=!active;$('fpsExport').disabled=!['finished','aborted'].includes(game.status);setText('fpsStart',game.weapon.name+'전 시작');const modeName=game.weapon.name+'전',minutes=game.playMs/60000;setText('fpsRuleMinutes',minutes+' MINUTES');setText('fpsRoundMinutes',minutes+'분');setText('fpsModeName',modeName+'.');setText('fpsModeBadge',game.map.name);setText('fpsMapChoice',game.map.name);setText('fpsMapTitle',game.map.name||'훈련장');document.title=modeName+' — 인류의 배신자: 김요망';setText('fpsMag','/ '+game.weapon.magazine);setText('fpsWeaponRule',game.weapon.id==='grenade'?'수류탄전은 색 구슬이 상대 가까이에서 터져. 한 번 던지면 1.45초 뒤 다시 던질 수 있어.':game.weapon.id==='knife'?'칼전은 가까이 다가가 맞혀. 생명마다 보조 수류탄 1개를 받아.':'전원 같은 '+game.weapon.name+' · 체력 100 · 탄창 '+game.weapon.magazine+'발.');$('fpsRifleRule').hidden=game.weapon.id!=='rifle';setText('fpsIntroText',(game.map.name||'훈련장')+'에서 '+minutes+'분 '+modeName+'. 백색은 우리 팀, 흑색은 보스 팀. 요망과 개나리는 2점이야.');setText('fpsTeamSummary',game.players.length+'명 vs '+game.actors.filter(a=>a.team==='ai').length+'명 · '+(game.map.name||(game.settings.enemyBots?'확장 훈련장':'기본 훈련장')));setText('fpsHumanPoints',game.settings.enemyBots?'보스 +2 · 적군 봇 +1':'보스 처치 +2');setText('fpsHumanScore',game.teamScore);setText('fpsBossScore',game.aiScore);const seconds=Math.ceil(game.remainingPlayMs()/1000);setText('fpsClock',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));setText('fpsHP',a.hp);$('fpsHPBar').style.width=a.hp+'%';setText('fpsAmmo',game.weapon.reloadMs?a.ammo:'∞');if(!game.weapon.reloadMs)setText('fpsMag','');setText('fpsBossHP',game.boss.hp);$('fpsBossBar').style.width=game.boss.hp+'%';setText('fpsGrenadeCount',game.weapon.id==='grenade'?'수류탄 무제한':'수류탄 '+a.grenade);setText('fpsReloadState',a.reloadUntil>game.time?'재장전 '+((a.reloadUntil-game.time)/1000).toFixed(1)+'초':game.weapon.name);setText('fpsMovement',active?(a.hp<=0?'재등장 대기':a.crouching?'숙이기 · Ctrl':a.sprinting?'달리기 · Shift':''):'');setText('fpsOwnStats',`${stats.kills} K / ${stats.deaths} D / ${stats.assists} A · 피해 ${stats.damage}`);setText('fpsShield',a.shieldUntil>game.time&&game.time>game.countdown?'리스폰 보호 중':'');setText('fpsControlHint',game.settings.autoHuman?'내 자리도 아군 봇이 조작 중':'WASD 이동 · Shift 달리기 · Ctrl 숙이기 · 클릭 발사 · Space 점프 · R 재장전 · G 수류탄');
 const phase=active?'LIVE':game.status==='ready'?'READY':game.status==='aborted'?'ABORTED':game.winner==='humans'?'HUMANS WIN':game.winner==='ai'?'BOSS WIN':'DRAW';setText('fpsPhase',phase);const countdown=active&&game.time<game.countdown,center=$('fpsCenter');center.hidden=active&&!countdown;center.classList.toggle('countdown',countdown);$('fpsResume').hidden=true;if(countdown){setText('fpsCenterTag','GET READY');setText('fpsCenterTitle',Math.ceil((game.countdown-game.time)/1000));setText('fpsCenterText','같은 전장 · 같은 '+game.weapon.name+' · '+minutes+'분 승부');}else if(!active){setText('fpsCenterTag',phase);setText('fpsCenterTitle',game.status==='ready'?(game.map.name||'훈련장'):game.status==='aborted'?'즉시종료':game.winner==='humans'?'인간 팀 승리!':game.winner==='ai'?'보스 승리':'무승부');setText('fpsCenterText',game.status==='ready'?(game.settings.enemyBots?'백색은 아군, 흑색은 적군. 위쪽 시작 버튼으로 출전해 봐.':'요망과 보스 출전 준비. 위쪽 시작 버튼으로 시작해 봐.'):'경기 기록을 저장하거나 새 경기로 다시 붙어봐.');}
 if(shownStatus!==game.status){shownStatus=game.status;if(!active){release();landscape.stop();if(document.pointerLockElement===canvas)document.exitPointerLock();status(game.status==='ready'?'캐릭터 출전 준비 완료. 자동 진행 + 3인칭을 켜면 요망의 전신도 볼 수 있어.':game.status==='aborted'?'승패 없이 즉시종료했어. 기록은 저장할 수 있어.':minutes+'분 대결 종료 · 인간 '+game.teamScore+' : AI '+game.aiScore+' · 경기 기록을 저장해 줘.');}}
 if(touchDevice.matches&&$('fpsTouch').checked){
  const hint=game.weapon.reloadMs?'오른쪽을 밀어 조준 · 적을 겨누면 자동 발사':'오른쪽을 밀어 조준';
  const lookHint=stage.querySelector('.fps-look-hint');if(lookHint.textContent!==hint)lookHint.textContent=hint;
 }
 $('fpsTouchReload').hidden=!game.weapon.reloadMs;$('fpsTouchGrenade').hidden=game.weapon.id==='grenade';
 $('fpsScope').hidden=game.weapon.id!=='sniper';$('fpsScope').setAttribute('aria-pressed',String(aim.active));
 setText('fpsTouchFire',game.weapon.id==='grenade'?'던지기':game.weapon.id==='knife'?'휘두르기':'발사');
 if(game.weapon.id==='sniper'&&!game.settings.autoHuman)setText('fpsControlHint','우클릭 · 조준경 전환 / Q 전환 · 좌클릭 발사 · R 재장전');const key=game.seed+JSON.stringify(game.players.map(p=>p.stats));if($('fpsRoster').dataset.signature!==key){$('fpsRoster').dataset.signature=key;$('fpsRoster').replaceChildren(...game.players.slice().sort((a,b)=>b.stats.damage-a.stats.damage||a.id-b.id).map(p=>{const tr=document.createElement('tr');for(const value of [p.name+(p.id===0?' · 나':''),p.stats.damage,p.stats.kills,p.stats.deaths,p.stats.assists]){const td=document.createElement('td');td.textContent=value;tr.append(td);}return tr;}));}
 const kills=game.events.filter(e=>e.type==='kill'&&game.time-e.at<9000).slice(-4),feedKey=kills.map(e=>e.at+':'+e.actor+':'+e.target).join('|');if($('fpsFeed').dataset.key!==feedKey){$('fpsFeed').dataset.key=feedKey;$('fpsFeed').replaceChildren(...kills.map(e=>{const p=document.createElement('p');p.className=game.isAI(e.actor)?'boss':'';const name=id=>game.actorName(id);p.textContent=name(e.actor)+' → '+name(e.target)+'  +'+e.points;return p;}));}drawMap();
}
function sceneUpdate(dt=1/60){const alpha=running()?Math.max(0,Math.min(1,(elapsed()-game.time)/game.stepMs)):1,poses=game.actors.map((actor,i)=>renderActorPose(actor,game.visualPrevious?.[i],alpha));if(!game.settings.autoHuman){poses[0].yaw=own().yaw;poses[0].pitch=own().pitch;}const a=poses[0],preview=game.status==='ready',third=!preview&&game.settings.autoHuman&&$('fpsThirdPerson').checked;
 if(a.hp<=0)aim.reset();
 const zoom=aim.active&&!preview&&!third&&game.weapon.id==='sniper',fov=zoom?scopeFov:normalFov;
 if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
 $('scopeView').hidden=!zoom;
 stage.classList.toggle('character-preview',preview);stage.classList.toggle('observing',third);$('fpsCrosshair').hidden=preview||third||zoom;$('fpsViewTag').hidden=!third;$('fpsBoundsNote').hidden=!$('fpsHitBounds').checked;
 let observerDistance=0;if(preview){
  const height=.72*Math.max(game.map.depth,game.map.width/camera.aspect);
  camera.position.set(0,height,game.map.depth*.30);camera.lookAt(0,0,0);
 }else if(third){const view=observerCamera(game,a);camera.position.copy(view.position);camera.lookAt(view.target);observerDistance=view.distance;}else{camera.position.set(a.x,window.ArenaLab.fpsMath.eyeHeight(a),a.z);camera.rotation.set(a.pitch,a.yaw,0,'YXZ');}
 const fresh=game.effects.filter(e=>!seenEffect.has(e));for(const e of fresh){seenEffect.add(e);if(e.type==='shot'&&e.weapon!=='knife'){const start=new THREE.Vector3(e.x,e.y,e.z);if(e.actor===0&&!third){muzzle.getWorldPosition(start);camera.updateMatrixWorld();start.applyMatrix4(camera.matrixWorld);}else{const actorIndex=game.actors.findIndex(a=>a.id===e.actor);models[actorIndex]?.muzzlePosition?.(start);}const geometry=new THREE.BufferGeometry().setFromPoints([start,new THREE.Vector3(e.ex,e.ey,e.ez)]),mesh=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:game.isAI(e.actor)?0xffb58f:0xe1f6b5,transparent:true,opacity:.7}));scene.add(mesh);worldEffects.push({mesh,until:e.at+90,type:'shot'});}else if(e.type==='blast'){const mesh=new THREE.Mesh(new THREE.SphereGeometry(.4,12,8),new THREE.MeshBasicMaterial({color:game.isAI(e.owner)?0xffa16b:0xd6f892,transparent:true,opacity:.5,wireframe:true}));mesh.position.set(e.x,e.y,e.z);scene.add(mesh);worldEffects.push({mesh,until:e.at+550,type:'blast',born:e.at,paint:game.weapon.id==='grenade'});}}
 for(let i=worldEffects.length-1;i>=0;i--){const e=worldEffects[i];if(game.time>e.until){scene.remove(e.mesh);e.mesh.geometry.dispose();e.mesh.material.dispose();worldEffects.splice(i,1);}else if(e.type==='blast'){const t=(game.time-e.born)/550;e.mesh.scale.setScalar(1+t*(e.paint?11:7));e.mesh.material.opacity=(1-t)*.55;}}
 const shooting=game.effects.some(e=>e.type==='shot'&&e.actor===0&&game.time-e.at<80);muzzle.visible=shooting;gun.position.z=shooting?-.50:-.56;gun.visible=!preview&&!third&&!zoom&&a.hp>0;
 for(let i=0;i<models.length;i++){
  const actor=game.actors[i],pose=poses[i],m=models[i];m.walkBlend=walkWeight(m.walkBlend??0,actor,game.visualPrevious?.[i],game.stepMs,dt);const moving=m.walkBlend>.001;
  m.root.visible=actor.hp>0&&(preview||i!==0||(third&&observerDistance>.85));
  m.root.position.set(pose.x,actor.y||0,pose.z);m.root.rotation.y=pose.yaw;
  m.label.visible=!(third&&i===0);m.label.position.y=(actor.id===0||actor.id==='ai'?2.15:2.02)-(actor.crouching?.5:0);m.hitBounds.visible=$('fpsHitBounds').checked&&m.root.visible;m.hitBounds.rotation.y=-m.root.rotation.y;updateHitBounds(m.hitBounds,window.ArenaLab.fpsMath.hitBox(actor));
  if(m.rig)updateCombatCharacter(m,{actor:preview?{...actor,pitch:0}:pose,time:game.time,animationTime:preview||running()||game.status==='finished'?performance.now():game.time,moving:!preview&&moving,moveBlend:preview?0:m.walkBlend,finished:game.status==='finished',winner:game.winner,reduced:$('fpsReduceMotion').checked});
  else{const swing=moving?Math.sin(game.time/110+i)*.3:0;m.legs[0].rotation.x=swing;m.legs[1].rotation.x=-swing;}
  m.lastX=actor.x;m.lastZ=actor.z;
 }
 const ids=new Set(game.grenades.map(g=>g.id));for(const [id,m]of grenadeModels)if(!ids.has(id)){scene.remove(m);m.geometry.dispose();m.material.dispose();grenadeModels.delete(id);}for(const g of game.grenades){if(!grenadeModels.has(g.id)){const m=new THREE.Mesh(new THREE.SphereGeometry(game.weapon.id==='grenade'?.32:.14,10,8),new THREE.MeshBasicMaterial({color:game.isAI(g.owner)?0xff9363:0x6bceff}));scene.add(m);grenadeModels.set(g.id,m);}grenadeModels.get(g.id).position.set(g.x,g.y,g.z);}
 presentation.frame({camera,gun,muzzle,dt});for(let i=0;i<models.length;i++){const m=models[i],actor=game.actors[i];m.hitBounds.quaternion.copy(m.root.quaternion).invert();m.hitBounds.position.set(preview?0:actor.x-m.root.position.x,-m.root.position.y,preview?0:actor.z-m.root.position.z).applyQuaternion(m.hitBounds.quaternion);}renderer.render(scene,camera);if(gun.visible){renderer.autoClear=false;renderer.clearDepth();renderer.render(viewScene,viewCamera);renderer.autoClear=true;}
}
function resize(){if(!renderer)return;const r=stage.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();if(viewCamera){viewCamera.aspect=camera.aspect;viewCamera.updateProjectionMatrix();}}
function frame(now){const dt=Math.min(.05,(now-lastFrame)/1000||0);lastFrame=now;if(running()){if(!game.settings.autoHuman){const x=(pressed.has('KeyD')?1:0)-(pressed.has('KeyA')?1:0)+joy.x,z=(pressed.has('KeyW')?1:0)-(pressed.has('KeyS')?1:0)+joy.z;game.setInput({x,z,fire:mouseFire||touchFire||autoFire(),sprint:touchSprint||pressed.has('ShiftLeft')||pressed.has('ShiftRight'),crouch:touchCrouch||pressed.has('ControlLeft')||pressed.has('ControlRight')});game.look(((pressed.has('ArrowLeft')?1:0)-(pressed.has('ArrowRight')?1:0))*dt*1.5,((pressed.has('ArrowUp')?1:0)-(pressed.has('ArrowDown')?1:0))*dt);}game.advanceTo(elapsed());}if(now-lastHUD>80){renderHUD();lastHUD=now;}sceneUpdate(dt);requestAnimationFrame(frame);}
try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;buildWorld();new ResizeObserver(resize).observe(stage);resize();ready=true;renderHUD();requestAnimationFrame(frame);}catch(error){status('이 브라우저에서 3D 화면을 시작하지 못했어. WebGL 2를 지원하는 브라우저에서 다시 열어 줘.');setText('fpsCenterTitle','3D 화면을 준비할 수 없어');setText('fpsCenterText','브라우저의 그래픽 가속 설정을 확인해 줘.');console.error('3D initialization failed',error);}
