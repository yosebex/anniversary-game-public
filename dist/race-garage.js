import * as T from './vendor/three.module.js';
import {createRaceVehicle, disposeRaceVehicle} from './race-vehicle.js?v=viewer-roster-12';
import {RACE_MODELS, RACE_CHARACTERS, allowedRaceCharacters} from './race-styles.mjs?v=viewer-roster-12';
import {drawRaceSprite,loadRaceSprites} from './race-sprites.js?v=viewer-roster-12';

const paints=[
  ['아쿠아','#55c9ef'],['코럴','#fa9076'],['골드','#f7c649'],['라임','#b4dc62'],
  ['라벤더','#b9a6ec'],['체리','#d04459'],['아이보리','#f0ede1'],['미드나이트','#344259']
];
function tag(name,cls,copy) {
  const node=document.createElement(name);
  if(cls) node.className=cls;
  if(copy!==undefined) node.textContent=copy;
  return node;
}
function btn(content,cls) {
  const b=tag('button',cls,content);b.type='button';return b;
}
function spriteShowroom(canvas,description) {
  const flat=canvas.cloneNode(false);canvas.replaceWith(flat);
  const ctx=flat.getContext('2d');
  let cfg,view='front',disposed=false;
  function draw() {
    if(disposed||!cfg||!ctx)return;
    const w=flat.clientWidth,h=flat.clientHeight,ratio=Math.min(2,window.devicePixelRatio||1);
    if(!w||!h)return;
    flat.width=Math.round(w*ratio);flat.height=Math.round(h*ratio);
    ctx.scale(ratio,ratio);
    const scale=Math.min(w/4.25,h/3.10);
    ctx.fillStyle='#748f9c40';
    ctx.beginPath();ctx.ellipse(w*.5,h*.70,scale*1.15,scale*.32,0,0,Math.PI*2);ctx.fill();
    drawRaceSprite(ctx,cfg,w*.5,h*.72,scale,view);
  }
  const resize=new ResizeObserver(draw);resize.observe(flat);
  return {
    update(config){
      cfg=config;
      const driver=cfg.character;
      draw();
      loadRaceSprites(driver).then(ready=>{
        if(disposed||cfg.character!==driver)return;
        description.textContent=ready?'':'미리보기를 불러올 수 없습니다. 차량 외형은 설정할 수 있습니다.';
        if(ready)draw();
      });
    },
    turn(){view=view==='front'?'rear':'front';draw();},
    dispose(){disposed=true;resize.disconnect();}
  };
}
function showroom(canvas,description) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(29,1,.1,30);
  let renderer;
  try {
    renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  } catch {
    return spriteShowroom(canvas,description);
  }
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  renderer.setClearColor(0,0);
  scene.add(new T.HemisphereLight(0xfff5df,0xa1b3b9,1.6));
  const sun=new T.DirectionalLight(0xfff0df,2.1);sun.position.set(-3,5,4);scene.add(sun);
  const rim=new T.DirectionalLight(0xd0ebff,1.3);rim.position.set(3,2,-3);scene.add(rim);
  const shade=[];
  for(let i=0;i<3;i++){
    const shadow=new T.Mesh(new T.CircleGeometry(1,54),new T.MeshBasicMaterial({color:0x415565,transparent:true,opacity:.048+i*.034,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=.007+i*.002;shadow.scale.set(1.13-i*.12,1.78-i*.15,1);shade.push(shadow);scene.add(shadow);
  }
  const ring=new T.Mesh(new T.RingGeometry(1.90,1.907,100),new T.MeshBasicMaterial({color:0x85a3a8,transparent:true,opacity:.58,side:T.DoubleSide}));
  ring.rotation.x=-Math.PI/2;scene.add(ring);
  let vehicle,angle=.70,frame=0,modelKey='';
  function draw() {
    frame=0;
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    const distance=Math.max(6.3,7/camera.aspect);
    camera.position.set(Math.sin(angle)*distance,.79+distance*.34,Math.cos(angle)*distance);
    camera.lookAt(0,.76,0);renderer.render(scene,camera);
  }
  function schedule(){if(!frame) frame=requestAnimationFrame(draw);}
  const observer=new ResizeObserver(schedule);observer.observe(canvas);
  let pointer=null,lastX;
  canvas.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;lastX=e.clientX;canvas.setPointerCapture(pointer);};
  canvas.onpointermove=e=>{if(e.pointerId!==pointer)return;angle+=(lastX-e.clientX)*.014;lastX=e.clientX;schedule();};
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{pointer=null;};
  return {
    update(cfg) {
      const key=cfg.model+'-'+cfg.character;
      if(key!==modelKey) {disposeRaceVehicle(vehicle);vehicle=createRaceVehicle(cfg);scene.add(vehicle);modelKey=key;}
      vehicle.userData.paint.color.set(cfg.color);schedule();
    },
    turn() {angle+=Math.PI;schedule();},
    dispose() {
      observer.disconnect();cancelAnimationFrame(frame);disposeRaceVehicle(vehicle);
      for(const mesh of [...shade,ring]) {mesh.geometry.dispose();mesh.material.dispose();}
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}

export function openRaceGarage({config={},role='viewer',team='yomang',onSave}={}) {
  const previous=document.getElementById('raceGarageDialog');
  if(previous?.open) return Promise.resolve(false);
  previous?.removeAttribute('id');
  const allowed=allowedRaceCharacters(role);
  const cfg={
    model:RACE_MODELS.some(m=>m.id===config?.model)?config.model:'curve',
    color:/^#[0-9a-f]{6}$/i.test(config?.color)?config.color.toLowerCase():team==='red'?'#fa9076':'#55c9ef',
    character:allowed.includes(config?.character)?config.character:allowed[0]
  };
  const initialCharacter=cfg.character;
  const dialog=tag('dialog','rg-dialog');dialog.id='raceGarageDialog';
  dialog.setAttribute('aria-labelledby','rg-title');
  const header=tag('header','rg-header'),title=tag('h2','','내 차고'),close=btn('닫기','rg-close');
  title.id='rg-title';header.append(title,close);
  const body=tag('div','rg-body'), stage=tag('div','rg-stage'),modelLabel=tag('div','rg-marque'),nameplate=tag('strong'),subname=tag('span');
  modelLabel.append(subname,nameplate);
  const canvas=tag('canvas','rg-canvas');canvas.setAttribute('aria-label','운전자와 차량 외형 미리보기');
  const view=btn('반대쪽 보기','rg-turn'),description=tag('span','rg-preview-status');
  stage.append(modelLabel,canvas,description,view);
  const controls=tag('div','rg-controls');
  function field(label) {
    const set=tag('fieldset','rg-field'),caption=tag('legend','',label);set.append(caption);controls.append(set);return set;
  }
  const mf=field('차종'),mOptions=tag('div','rg-models');
  const models=RACE_MODELS.map(m=>{
    const button=btn(m.name,'rg-model');
    button.onclick=()=>{cfg.model=m.id;refresh();};
    mOptions.append(button);
    return button;
  });
  mf.append(mOptions);
  const charField=field('드라이버'),charSelect=tag('select','rg-driver');
  charSelect.setAttribute('aria-label','드라이버');
  for(const id of allowed){
    const character=RACE_CHARACTERS.find(c=>c.id===id);
    const opt=tag('option','',character.name);opt.value=id;charSelect.append(opt);
  }
  charSelect.value=cfg.character;charSelect.onchange=()=>{cfg.character=charSelect.value;refresh();};charField.append(charSelect);
  const paintField=field('차체 색상'),colors=tag('div','rg-swatches');
  const chips=paints.map(([name,hex])=>{
    const swatch=btn('','rg-swatch');swatch.style.setProperty('--paint',hex);swatch.title=name;swatch.setAttribute('aria-label',name);
    swatch.onclick=()=>{cfg.color=hex;refresh();};colors.append(swatch);return swatch;
  });
  const custom=tag('label','rg-custom'),customInput=tag('input'),customText=tag('span','','직접 선택'),hex=tag('output','rg-hex');
  customInput.type='color';customInput.setAttribute('aria-label','원하는 차체 색상 선택');
  customInput.oninput=()=>{cfg.color=customInput.value.toLowerCase();refresh();};
  custom.append(customInput,customText,hex);paintField.append(colors,custom);
  const footer=tag('footer','rg-footer'),hint=tag('span','rg-hint','모든 차종의 주행 성능은 같습니다.'),save=btn('저장','rg-save'),error=tag('p','rg-error');
  error.setAttribute('role','alert');error.hidden=true;controls.append(error);footer.append(hint,save);
  body.append(stage,controls);dialog.append(header,body,footer);document.body.append(dialog);
  dialog.showModal();
  const preview=showroom(canvas,description);
  function refresh() {
    const model=RACE_MODELS.find(m=>m.id===cfg.model);subname.textContent=model.label;nameplate.textContent=model.name;
    models.forEach((button,i)=>button.setAttribute('aria-pressed',String(RACE_MODELS[i].id===cfg.model)));
    chips.forEach((chip,i)=>chip.setAttribute('aria-pressed',String(paints[i][1]===cfg.color)));
    customInput.value=cfg.color;hex.value=cfg.color.toUpperCase();preview.update(cfg);
  }
  refresh();view.onclick=preview.turn;
  close.onclick=()=>dialog.close();
  let saved=false;
  save.onclick=async()=>{
    if(save.disabled)return;
    save.disabled=true;save.textContent='저장 중';error.hidden=true;
    try{
      const selection={...cfg};
      if(cfg.character===initialCharacter)delete selection.character;
      await onSave?.(selection);
      saved=true;
      if(dialog.open)dialog.close();
    }
    catch{error.textContent='차고 설정을 저장하지 못했습니다. 다시 시도해 주세요.';error.hidden=false;}
    finally{save.disabled=false;save.textContent='저장';}
  };
  return new Promise(resolve=>dialog.addEventListener('close',()=>{
    preview.dispose();dialog.remove();resolve(saved);
  },{once:true}));
}

