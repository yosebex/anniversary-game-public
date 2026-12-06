import {RACE_MODELS,RACE_CHARACTERS} from './race-styles.mjs?v=viewer-roster-12';

// Each tile is photographed from the posed workbench rig. The second atlas
// stores only the amount of reflected light belonging to the painted shell.
const width=260,height=180,cache=new Map();
const sheets=new Map(),loads=new Map();
const defaultDrivers=RACE_CHARACTERS.filter(driver=>!driver.sprite);
function image(name) {
  const asset=new Image();
  asset.src=new URL(name,import.meta.url).href;
  return asset.decode().then(()=>asset);
}
function sheetFor(character) {
  return RACE_CHARACTERS.find(driver=>driver.id===character)?.sprite||'default';
}
export function loadRaceSprites(character) {
  const key=sheetFor(character);
  if(!loads.has(key)){
    // New drivers have one sheet each: front, rear, then their two paint masks.
    const request=key==='default'
      ? Promise.all([image('./race-sprite-base.png'),image('./race-sprite-coat.png')])
      : image(key).then(sheet=>[sheet,sheet]);
    loads.set(key,request.then(images=>{sheets.set(key,images);return true;}).catch(()=>false));
  }
  return loads.get(key);
}
function tile(car,view,sheet) {
  const col=Math.max(0,RACE_MODELS.findIndex(m=>m.id===car.model));
  const rear=view==='rear'?1:0;
  const row=sheet==='default'
    ? Math.max(0,defaultDrivers.findIndex(driver=>driver.id===car.character))+rear*defaultDrivers.length
    : rear;
  const color=/^#[0-9a-f]{6}$/i.test(car.color)?car.color:'#55c9ef';
  const key=[sheet,col,row,color].join('|');
  if(cache.has(key)) return cache.get(key);
  const sourceX=col*width,sourceY=row*height;
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  function pixels(atlas,offsetY=0) {
    c.clearRect(0,0,width,height);
    c.drawImage(atlas,sourceX,sourceY+offsetY,width,height,0,0,width,height);
    return c.getImageData(0,0,width,height);
  }
  const [baseAtlas,coatAtlas]=sheets.get(sheet);
  const base=pixels(baseAtlas),light=pixels(coatAtlas,sheet==='default'?0:height*2).data;
  const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  for(let i=0;i<base.data.length;i+=4){
    if(!light[i+3]||!base.data[i+3])continue;
    const reflection=light[i+3]/base.data[i+3];
    for(let k=0;k<3;k++) base.data[i+k]+=channels[k]*reflection;
  }
  c.putImageData(base,0,0);
  if(cache.size>=32)cache.delete(cache.keys().next().value);
  cache.set(key,canvas);return canvas;
}
export function drawRaceSprite(context,car,x,y,scale,view='rear') {
  const sheet=sheetFor(car.character);
  if(!sheets.has(sheet)){loadRaceSprites(car.character);return false;}
  const w=3.90*scale,h=2.70*scale;
  context.drawImage(tile(car,view,sheet),x-w*.5,y-h*.758,w,h);
  return true;
}

