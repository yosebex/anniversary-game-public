// Orientation locking needs the same user gesture that enters fullscreen on supported phones.
export function landscapePlay({onChange,onExit,exitLabel}){
 const phone=matchMedia('(pointer:coarse)'),portrait=matchMedia('(orientation:portrait)');
 const dialog=document.createElement('dialog');
 dialog.className='fps-rotate';
 dialog.setAttribute('aria-label','가로 화면으로 전환');
 dialog.innerHTML='<span aria-hidden="true"></span><h2>휴대폰을 가로로 돌려 주세요</h2><p>가로 화면에서 바로 플레이할 수 있습니다.</p><button type="button"></button>';
 const button=dialog.querySelector('button');button.textContent=exitLabel;button.onclick=onExit;
 dialog.addEventListener('cancel',e=>e.preventDefault());
 document.body.append(dialog);
 let active=false,ownedFullscreen=false,attempt=0;
 const blocked=()=>active&&phone.matches&&portrait.matches;
 function sync(){
  if(blocked()&&!dialog.open)dialog.showModal();
  else if(!blocked()&&dialog.open)dialog.close();
  onChange(blocked());
 }
 portrait.addEventListener('change',sync);phone.addEventListener('change',sync);
 async function start(){
  if(!phone.matches||active)return;
  active=true;const token=++attempt;sync();
  try{
   if(!document.fullscreenElement&&document.documentElement.requestFullscreen){
    await document.documentElement.requestFullscreen();
    if(token!==attempt){await document.exitFullscreen();return;}
    ownedFullscreen=true;
   }
  }catch{}
  try{if(active&&token===attempt)await screen.orientation?.lock?.('landscape');}catch{}
 }
 function stop(){
  if(!active)return;
  active=false;attempt++;
  try{screen.orientation?.unlock?.();}catch{}
  if(ownedFullscreen&&document.fullscreenElement)document.exitFullscreen()?.catch(()=>{});
  ownedFullscreen=false;sync();
 }
 return {start,stop,blocked};
}
