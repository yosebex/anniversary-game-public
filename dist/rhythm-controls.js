(function(){
 'use strict';
 const defaults=['KeyD','KeyF','KeyJ','KeyK'];
 const symbols={
  Space:'Space',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',ShiftLeft:'L Shift',ShiftRight:'R Shift',
  Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',IntlBackslash:'Intl \\',
  Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',NumpadAdd:'Num +',NumpadSubtract:'Num −',
  NumpadMultiply:'Num ×',NumpadDivide:'Num ÷',NumpadDecimal:'Num .'
 };
 function keyLabel(code){
  if(typeof code!=='string')return '';
  if(/^Key[A-Z]$/.test(code))return code.slice(3);
  if(/^Digit[0-9]$/.test(code))return code.slice(5);
  if(/^Numpad[0-9]$/.test(code))return 'Num '+code.slice(6);
  return Object.hasOwn(symbols,code)?symbols[code]:'';
 }
 function normalizeKeys(keys){
  return Array.isArray(keys)&&keys.length===4&&keys.every(code=>!!keyLabel(code))&&new Set(keys).size===4
   ?keys.slice():defaults.slice();
 }
 function mountEditor(field,initial,onChange){
  let keys=normalizeKeys(initial),listening=-1;
  const row=document.createElement('div'),status=document.createElement('small');
  row.className='rhythm-binding-row';
  status.setAttribute('role','status');
  const buttons=keys.map((_,lane)=>{
   const button=document.createElement('button'),label=document.createElement('span'),value=document.createElement('b');
   button.type='button';
   label.textContent=(lane+1)+'번 레인';
   button.append(label,value);
   row.append(button);
   button.onclick=()=>{
    button.focus({preventScroll:true});
    listening=lane;
    paint();
    status.textContent='이 레인에서 사용할 키를 눌러 주세요.';
   };
   button.onblur=()=>{if(listening===lane)cancel();};
   button.onkeydown=event=>{
    if(listening!==lane)return;
    if(event.code==='Tab'){cancel();return;}
    event.preventDefault();
    event.stopPropagation();
    if(event.code==='Escape'){cancel();return;}
    if(event.repeat)return;
    if(!keyLabel(event.code)||event.metaKey||event.ctrlKey||event.altKey){
     status.textContent='문자, 숫자, 기호, 방향키, Shift 또는 Space 키를 눌러 주세요.';
     return;
    }
    const previous=keys.indexOf(event.code);
    if(previous!==-1&&previous!==lane)keys[previous]=keys[lane];
    keys[lane]=event.code;
    listening=-1;
    paint();
    status.textContent=previous!==-1&&previous!==lane
     ?(lane+1)+'번과 '+(previous+1)+'번 레인의 키를 서로 바꿨습니다.'
     :(lane+1)+'번 레인의 키를 지정했습니다.';
    onChange?.(keys.slice());
   };
   return button;
  });
  function paint(){
   buttons.forEach((button,lane)=>{
    const name=keyLabel(keys[lane]);
    button.lastChild.textContent=listening===lane?'…':name;
    button.setAttribute('aria-label',(lane+1)+'번 레인 키 '+name+' 변경');
    button.setAttribute('aria-pressed',String(listening===lane));
   });
  }
  function cancel(){
   listening=-1;
   paint();
   status.textContent='레인을 선택한 뒤 사용할 키를 눌러 주세요.';
  }
  field.append(row,status);
  cancel();
  return {get:()=>keys.slice(),set(next){keys=normalizeKeys(next);cancel();}};
 }
 const hitSoundKey='arena-rhythm-hit-sound';
 function normalizeHitSound(value){
  return {
   enabled:value?.enabled!==false,
   volume:Number.isFinite(value?.volume)?Math.max(0,Math.min(100,Math.round(value.volume))):70
  };
 }
 function readHitSound(){
  try{return normalizeHitSound(JSON.parse(localStorage.getItem(hitSoundKey)));}catch{return normalizeHitSound(null);}
 }
 let hitSound=readHitSound();
 const liveHitSoundEditors=new Set();
 function setHitSound(value){
  hitSound=normalizeHitSound(value);
  try{localStorage.setItem(hitSoundKey,JSON.stringify(hitSound));}catch{}
  for(const paint of liveHitSoundEditors)paint(hitSound);
 }
 window.addEventListener('storage',event=>{
  if(event.key!==hitSoundKey&&event.key!==null)return;
  hitSound=readHitSound();
  for(const paint of liveHitSoundEditors)paint(hitSound);
 });
 function mountHitSoundEditor(field,{live=false}={}){
  const row=document.createElement('div');
  row.className='hit-sound-row';
  row.innerHTML='<label><input type="checkbox"> 켜기</label><label>볼륨 <input type="range" min="0" max="100" step="1"><span aria-hidden="true"></span></label>';
  field.append(row);
  const [toggle,slider]=row.querySelectorAll('input'),value=row.querySelector('span');
  const get=()=>({enabled:toggle.checked,volume:slider.valueAsNumber});
  function paint(settings=hitSound){
   toggle.checked=settings.enabled;
   slider.value=String(settings.volume);
   slider.disabled=!settings.enabled;
   value.textContent=settings.volume+'%';
   slider.setAttribute('aria-valuetext',value.textContent);
  }
  function changed(){if(live)setHitSound(get());else paint(get());}
  toggle.onchange=changed;
  slider.oninput=changed;
  if(live)liveHitSoundEditors.add(paint);
  paint(hitSound);
  return {get,set:paint};
 }
 window.ArenaRhythmControls={normalizeKeys,mountEditor,getHitSound:()=>hitSound,setHitSound,mountHitSoundEditor};
})();
