import * as THREE from './vendor/three.module.js';
import {createCharacters,animateCharacter,characterInfo,setOutlines} from './character-models.js?v=supply-pilot-1';

const $=id=>document.getElementById(id),canvas=$('characterCanvas');
let renderer;
try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});}
catch{$('loadStatus').textContent='3D 화면을 켜지 못했어. WebGL 2를 지원하는 브라우저에서 다시 열어줘.';}
if(renderer)start();
function start(){
 renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xe9e5d7);scene.fog=new THREE.Fog(0xe9e5d7,19,38);
 const camera=new THREE.PerspectiveCamera(32,1,.1,70);
 scene.add(new THREE.HemisphereLight(0xf9f3df,0x6d8268,1.6));
 const sun=new THREE.DirectionalLight(0xfff8e4,2.0);sun.position.set(-4,7,6);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-8;sun.shadow.camera.right=8;sun.shadow.camera.top=5;sun.shadow.camera.bottom=-5;sun.shadow.bias=-.0004;sun.shadow.normalBias=.03;scene.add(sun);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0xe9e5d7,roughness:1}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
 const grid=new THREE.GridHelper(30,30,0xb9bfae,0xd2d2c2);grid.position.y=.005;grid.material.transparent=true;grid.material.opacity=.43;scene.add(grid);
 const group=new THREE.Group();scene.add(group);const models=createCharacters(),lineupX=i=>(i-(models.length-1)/2)*2.65;
 models.forEach((m,i)=>{m.root.position.x=lineupX(i);group.add(m.root);});
 $('modelLabels').style.setProperty('--character-count',String(models.length));
 $('modelLabels').replaceChildren(...models.map((m,i)=>{const label=document.createElement('span'),number=document.createElement('small');number.textContent=String(i+1).padStart(2,'0');label.append(number,characterInfo[m.type].name);return label;}));
 // Contact ovals anchor the feet even where a thin mesh casts a small shadow.
 const contacts=models.map(m=>{const shadow=new THREE.Mesh(new THREE.CircleGeometry(.64,32),new THREE.MeshBasicMaterial({color:0x6e7d58,transparent:true,opacity:.13,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.set(m.root.position.x,.008,0);shadow.scale.y=.7;scene.add(shadow);return shadow;});
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let selection='all',motion='idle',paused=reduce,angle=.15,elevation=.16,zoom=100,time=0,last=performance.now(),pointers=new Map(),pinch=0;
 $('pauseMotion').setAttribute('aria-pressed',String(paused));$('pauseMotion').textContent=paused?'▶ 움직임 재생':'Ⅱ 움직임 멈추기';
 function resize(){const r=canvas.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}
 new ResizeObserver(resize).observe(canvas.parentElement);resize();
 function select(key){
  selection=key;const info=characterInfo[key],pair=key==='bot-pair';$('characterName').textContent=info.name;$('characterDescription').textContent=info.description;
  $('swatches').replaceChildren(...info.colors.map(c=>{const i=document.createElement('i');i.style.setProperty('--swatch',c);return i;}));
  document.querySelectorAll('[data-character]').forEach(b=>{const on=b.dataset.character===key;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
  models.forEach((m,i)=>{m.root.visible=key==='all'||m.type===key||(pair&&(m.type==='bot'||m.type==='bot-enemy'));m.root.position.x=key==='all'?lineupX(i):pair?(m.type==='bot'?-.90:.90):0;contacts[i].visible=m.root.visible;contacts[i].position.x=m.root.position.x;});
  $('modelLabels').classList.toggle('single',key!=='all'&&!pair);$('modelLabels').classList.toggle('pair',pair);$('modelLabels').style.setProperty('--character-count',String(pair?2:models.length));[...$('modelLabels').children].forEach((label,i)=>label.hidden=!models[i].root.visible);
 }
 document.querySelectorAll('[data-character]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.character)));
 document.querySelectorAll('[data-motion]').forEach(b=>b.addEventListener('click',()=>{motion=b.dataset.motion;time=0;document.querySelectorAll('[data-motion]').forEach(other=>{const on=other===b;other.classList.toggle('selected',on);other.setAttribute('aria-pressed',String(on));});}));
 $('pauseMotion').addEventListener('click',()=>{paused=!paused;$('pauseMotion').setAttribute('aria-pressed',String(paused));$('pauseMotion').textContent=paused?'▶ 움직임 재생':'Ⅱ 움직임 멈추기';});
 $('outline').addEventListener('change',e=>models.forEach(m=>setOutlines(m,e.target.checked)));
 $('showGrid').addEventListener('change',e=>grid.visible=e.target.checked);
 function setZoom(v){zoom=THREE.MathUtils.clamp(v,60,155);$('zoom').value=String(Math.round(zoom));$('zoomValue').textContent=Math.round(zoom)+'%';}
 $('zoom').addEventListener('input',e=>setZoom(+e.target.value));
 $('resetView').addEventListener('click',()=>{angle=.15;elevation=.16;setZoom(100);$('autoRotate').checked=false;});
 canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){const [a,b]=[...pointers.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y);}});
 canvas.addEventListener('pointermove',e=>{const prev=pointers.get(e.pointerId);if(!prev)return;const next={x:e.clientX,y:e.clientY};pointers.set(e.pointerId,next);if(pointers.size===1){angle-=(next.x-prev.x)*.008;elevation=THREE.MathUtils.clamp(elevation+(next.y-prev.y)*.004,-.05,.62);$('autoRotate').checked=false;}else if(pointers.size===2){const [a,b]=[...pointers.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch>0)setZoom(zoom*d/pinch);pinch=d;}});
 const end=e=>{pointers.delete(e.pointerId);pinch=0;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
 canvas.addEventListener('wheel',e=>{e.preventDefault();setZoom(zoom-e.deltaY*.055);},{passive:false});
 canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-'].includes(e.key))return;e.preventDefault();if(e.key==='ArrowLeft')angle-=.15;if(e.key==='ArrowRight')angle+=.15;if(e.key==='ArrowUp')elevation=Math.min(.62,elevation+.05);if(e.key==='ArrowDown')elevation=Math.max(-.05,elevation-.05);if(e.key==='+'||e.key==='=')setZoom(zoom+5);if(e.key==='-')setZoom(zoom-5);});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();$('loadStatus').hidden=false;$('loadStatus').textContent='3D 연결이 끊겼어. 페이지를 새로고침해서 다시 열어줘.';});
 function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;if(!paused)time+=dt;if($('autoRotate').checked)angle+=dt*.25;
  models.forEach(m=>{if(m.root.visible)animateCharacter(m,motion,time);});
  models.forEach(m=>{m.root.rotation.y=angle;});
  const single=selection!=='all',fit=Math.max(1,(single?.78:1.45+(models.length-3)*.32)/camera.aspect),distance=(single?7.9:11.0)*fit*100/zoom;
  camera.position.set(0,1.45+distance*(.15+elevation),distance);camera.lookAt(0,1.52,0);
  renderer.render(scene,camera);
  $('renderInfo').textContent=(selection==='bot-pair'?2:single?1:models.length)+' 캐릭터 · '+Math.round(renderer.info.render.triangles/1000)+'k triangles';
  requestAnimationFrame(frame);
 }
 const initial=new URL(location.href).searchParams.get('character');
 select(Object.hasOwn(characterInfo,initial)?initial:'all');
 $('loadStatus').hidden=true;requestAnimationFrame(frame);
}
