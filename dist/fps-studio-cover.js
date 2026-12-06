import * as T from './vendor/three.module.js';
import {surface} from './fps-studio-art.js?v=matte-1';
import {finishCabinBatch, loadWallMap} from './fps-wall-finishes.js';

// Neutral albedo lets each piece use its studio wing's tint. The fabric tile
// includes a recessed stitched channel with soft shoulders and individual yarns.
function acousticCloth(c) {
  c.fillStyle = '#c5c6c6';
  c.fillRect(0,0,256,256);
  for (let x=0; x<256; x+=4) {
    c.fillStyle = x%12 ? '#ffffff28' : '#ffffff42';
    c.fillRect(x,0,1,256);
    c.fillStyle = '#34373a39';
    c.fillRect(x+2,0,1,256);
  }
  for (let y=0; y<256; y+=4) {
    c.fillStyle = '#383e403a';
    c.fillRect(0,y,256,1);
    c.fillStyle = '#fcfcfa55';
    for (let x=y%8; x<256; x+=8) c.fillRect(x,y+1,4,1);
  }
  for (let x=0; x<256; x+=64) {
    const seam = c.createLinearGradient(x,0,x+18,0);
    seam.addColorStop(0,'#10171c00');
    seam.addColorStop(.34,'#10171c29');
    seam.addColorStop(.51,'#10171c67');
    seam.addColorStop(.72,'#ffffff32');
    seam.addColorStop(1,'#ffffff00');
    c.fillStyle=seam; c.fillRect(x,0,18,256);
  }
}

// A fine brushed finish at arm's length, with subtle pressed edges and
// rivet heads that still describe the surface from across the studio.
function caseMetal(c) {
  c.fillStyle='#b9c0c5'; c.fillRect(0,0,256,256);
  let seed=410;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  for(let i=0;i<1200;i++) {
    c.fillStyle=i%3?'#eef3f41c':'#29324231';
    c.fillRect(random()*256,random()*256,2+random()*23,.6+random()*.6);
  }
  c.fillStyle='#747c82'; c.fillRect(0,0,256,2); c.fillRect(0,0,2,256);
  c.fillStyle='#d4d8d9'; c.fillRect(2,2,254,1); c.fillRect(2,2,1,254);
  for (const x of [12,244]) for (const y of [12,244]) {
    c.fillStyle='#7b858d'; c.beginPath(); c.arc(x,y,3.5,0,Math.PI*2); c.fill();
    c.fillStyle='#dae0e1'; c.beginPath(); c.arc(x-.4,y-.7,2.4,0,Math.PI*2); c.fill();
    c.fillStyle='#7b8489'; c.fillRect(x-1.5,y-.65,3,1.3);
  }
}

export function createCoverMaterials() {
  const acoustic = new T.MeshStandardMaterial({roughness:.99});
  const wood = new T.MeshStandardMaterial({roughness:.76});
  const metal = new T.MeshStandardMaterial({roughness:.59,metalness:.30});
  const clothMap = surface(256,256,acousticCloth);
  const metalMap = surface(256,256,caseMetal);
  for (const map of [clothMap,metalMap]) map.wrapS=map.wrapT=T.RepeatWrapping;
  finishCabinBatch(acoustic,clothMap,.71,.71);
  finishCabinBatch(wood,loadWallMap('./shop-plywood.png'),1.82,1.05);
  finishCabinBatch(metal,metalMap,1.35,.84);
  return {acoustic,wood,metal};
}
