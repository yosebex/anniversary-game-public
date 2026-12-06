import * as T from './vendor/three.module.js';
import {studioFloor} from './fps-studio-floor.js';

export function surface(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Bake finishes and light pools into the floor once. All coordinates are map metres.
export function paintStudioFloor(c, map) {
  const halfW = map.width / 2, halfD = map.depth / 2;
  const {galleryEdge,greenRoomEdge,stageRadius} = studioFloor;
  const random = seeded(410);
  c.fillStyle = '#515668';
  c.fillRect(-halfW, -halfD, map.width, map.depth);
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? '#20263b23' : '#d4dce320';
    c.fillRect(random() * map.width - halfW, random() * map.depth - halfD, .045, .045);
  }
  // Access-floor joints take the wear of rolling road cases.
  c.fillStyle = '#323849';
  for (let z = -halfD; z < halfD; z += 3) c.fillRect(-halfW, z, map.width, .032);
  for (let x = -halfW; x < halfW; x += 3) c.fillRect(x, -halfD, .032, map.depth);

  c.fillStyle = '#334454';
  c.fillRect(-halfW, -halfD, halfW - galleryEdge, map.depth);
  for (let x = -halfW + .18; x < -galleryEdge; x += 1.25) {
    c.fillStyle = '#222f40';
    c.fillRect(x, -halfD, .38, map.depth);
    c.fillStyle = '#748594';
    for (let z = -halfD; z < halfD; z += .24) c.fillRect(x, z, .38, .045);
  }
  c.fillStyle = '#554555';
  c.fillRect(galleryEdge, -halfD, halfW - galleryEdge, map.depth);
  for (let z = -halfD; z < halfD; z += 1.25) {
    c.fillStyle = '#796475';
    c.fillRect(galleryEdge, z, halfW - galleryEdge, .038);
    for (let x = galleryEdge; x < halfW; x += 1.25) c.fillRect(x, z, .024, 1.25);
  }
  for (const side of [-1, 1]) {
    const z0 = side > 0 ? greenRoomEdge : -halfD;
    c.fillStyle = side > 0 ? '#354c5a' : '#534452';
    c.fillRect(-halfW, z0, map.width, halfD - greenRoomEdge);
    c.fillStyle = '#19273560';
    for (let z = z0 + .08; z < z0 + halfD - greenRoomEdge; z += .15) c.fillRect(-halfW, z, map.width, .032);
  }

  c.save();
  c.beginPath(); c.arc(0, 0, stageRadius, 0, Math.PI * 2); c.clip();
  const boards = ['#835c51','#976e58','#926753','#8c6656','#9d745d'];
  for (let row = 0; row < 27; row++) {
    const z = row * .56 - 7.2;
    for (let x = -10 + random() * 2; x < 7.2; x += 3.7) {
      c.fillStyle = '#5a4446'; c.fillRect(x, z, 3.7, .56);
      c.fillStyle = boards[Math.floor(random() * boards.length)];
      c.fillRect(x + .023, z + .022, 3.677, .538);
      for (let j = 0; j < 5; j++) {
        c.fillStyle = j % 2 ? '#462e362d' : '#e9bb862b';
        c.fillRect(x + random() * 2.4, z + .06 + random() * .45, .3 + random(), .018);
      }
    }
  }
  c.restore();

  for (const [x,z,r,color] of [[0,0,8,'#ffdf9959'],[-11,-5,6,'#66d9ea38'],
    [-11,8,6,'#66d9ea38'],[12,-7,6,'#ef809838'],[12,7,6,'#ef809838']]) {
    const pool = c.createRadialGradient(x,z,0,x,z,r);
    pool.addColorStop(0,color); pool.addColorStop(1,'transparent');
    c.fillStyle = pool; c.fillRect(x-r,z-r,r*2,r*2);
  }
}

export function consoleArtwork() {
  return surface(768,288,c => {
    c.fillStyle = '#273643'; c.fillRect(0,0,768,288);
    for (let i=0;i<12;i++) {
      const x=25+i*41;
      c.fillStyle=i%4===0?'#556875':'#354454'; c.fillRect(x,12,39,264);
      for (let y=0;y<3;y++) {
        c.fillStyle=['#d5ac65','#78b4c9','#ad8c9c'][y];
        c.beginPath(); c.arc(x+19,36+y*24,8,0,Math.PI*2); c.fill();
      }
      c.fillStyle='#111c27'; c.fillRect(x+16,112,6,122);
      c.fillStyle='#e1d8c1'; c.fillRect(x+6,132+(i*17)%85,26,13);
      c.fillStyle=i%3?'#74948d':'#dc895f'; c.fillRect(x+9,251,20,10);
    }
    c.fillStyle='#121f2c'; c.fillRect(530,15,213,185);
    for(let i=0;i<16;i++) {
      const h=16+Math.abs(Math.sin(i*.74))*77+Math.abs(Math.cos(i*.34))*42;
      c.fillStyle=i>12?'#e89b78':'#7bc7ca';
      c.fillRect(544+i*12,177-h,8,h);
    }
    c.fillStyle='#a3b1b1';
    for(let i=0;i<4;i++) c.fillRect(545+i*48,229,32,24);
  });
}
