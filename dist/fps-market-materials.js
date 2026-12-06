import * as T from './vendor/three.module.js';

// Opaque, tileable diffuse maps. Build once per scene and reuse across the stalls.
export function marketSurfaces(){
 let seed=43;
 function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
 function tile(paint){
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d');paint(ctx);
  const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;return texture;
 }
 const awning=tile(ctx=>{
  ctx.fillStyle='#ede7df';ctx.fillRect(0,0,256,256);
  for(let i=0;i<256;i+=3){
   ctx.fillStyle=i%2?'#a78a732c':'#ffffff4a';ctx.fillRect(i,0,1,256);
   ctx.fillStyle='#84746325';ctx.fillRect(0,i,256,1);
  }
  ctx.fillStyle='#76665748';ctx.fillRect(1,0,2,256);
  for(let y=0;y<256;y+=7){ctx.fillStyle='#fff5d966';ctx.fillRect(5,y,1,3);}
 });
 const roof=tile(ctx=>{
  const slope=ctx.createLinearGradient(0,0,0,256);
  slope.addColorStop(0,'#dedbd1');slope.addColorStop(.22,'#f9f5e7');slope.addColorStop(.78,'#f6f1e3');slope.addColorStop(1,'#b6b4a5');
  ctx.fillStyle=slope;ctx.fillRect(0,0,256,256);
  for(let x=0;x<256;x+=16){
   ctx.fillStyle='#535f641f';ctx.fillRect(x,0,4,256);ctx.fillStyle='#fffff58c';ctx.fillRect(x+4,0,2,256);
  }
  for(let i=0;i<580;i++){
   ctx.fillStyle=i%2?'#695c4325':'#e1ddcc65';
   ctx.fillRect(random()*256,random()*256,random()*1.5+.4,random()*22+1);
  }
 });
 const plaster=tile(ctx=>{
  ctx.fillStyle='#d6cbb7';ctx.fillRect(0,0,256,256);
  for(let i=0;i<5200;i++){
   ctx.fillStyle=i%3?'#685a4933':'#fff8e696';
   ctx.fillRect(random()*256,random()*256,1+random()*2,1+random()*2);
  }
 });
 const stone=tile(ctx=>{
  ctx.fillStyle='#817d74';ctx.fillRect(0,0,256,256);
  for(let row=0;row<4;row++)for(let column=-1;column<3;column++){
   const x=column*128+(row%2)*64,y=row*64,value=Math.floor(184+random()*24);
   ctx.fillStyle='rgb('+value+','+(value-2)+','+(value-9)+')';ctx.fillRect(x+1,y+2,126,61);
   ctx.fillStyle='#ede9d661';ctx.fillRect(x+2,y+2,125,2);
  }
  for(let i=0;i<5500;i++){
   ctx.fillStyle=i%2?'#706f682a':'#fff7db66';ctx.fillRect(random()*256,random()*256,1+random()*3,1+random()*2);
  }
 });
 stone.repeat.set(.43,.49);
 const tiles=tile(ctx=>{
  const g=ctx.createLinearGradient(0,0,32,0);
  g.addColorStop(0,'#78848a');g.addColorStop(.25,'#bcc4c5');g.addColorStop(.56,'#8d999d');g.addColorStop(.83,'#697479');g.addColorStop(1,'#929fa3');
  for(let i=0;i<8;i++){ctx.save();ctx.translate(i*32,0);ctx.fillStyle=g;ctx.fillRect(0,0,32,256);ctx.restore();}
  for(let i=0;i<4;i++){ctx.fillStyle='#37414485';ctx.fillRect(0,i*64,256,3);ctx.fillStyle='#d4d7cb55';ctx.fillRect(0,i*64+3,256,2);}
 });
 return {awning,roof,plaster,stone,tiles};
}
