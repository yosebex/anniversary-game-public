import * as T from './vendor/three.module.js';
import {surface} from './fps-studio-art.js?v=matte-1';

const iron = '#26303b', edge = '#788a98', shadow = '#111921';
const ice = '#a5ece8', amber = '#ffca83', tally = '#fa755b';

// Three different faces fill a standard rack: metering, a patch bay, and
// power amplifiers. Fine details live in the mipmapped face rather than meshes.
function rackFace(c) {
  c.fillStyle = '#111b24'; c.fillRect(0, 0, 384, 512);
  for (let bay = 0; bay < 3; bay++) {
    const x = 128 * bay;
    c.fillStyle = '#566671'; c.fillRect(x + 2, 0, 5, 512);
    c.fillStyle = '#38454c'; c.fillRect(x + 121, 0, 4, 512);
    for (let unit = 0; unit < 10; unit++) {
      const y = unit * 49 + 12;
      c.fillStyle = (unit + bay) % 3 ? '#283541' : '#43515a';
      c.fillRect(x + 9, y, 110, 44);
      c.fillStyle = '#6f7e82'; c.fillRect(x + 10, y, 108, 1);
      c.fillStyle = '#080f15';
      c.fillRect(x + 12, y + 8, 4, 22); c.fillRect(x + 111, y + 8, 4, 22);
      if (bay === 0 && unit < 6) {
        for (let meter = 0; meter < 2; meter++) {
          const left = x + 21 + meter * 44;
          c.fillStyle = '#161e25'; c.fillRect(left - 2, y + 6, 42, 27);
          c.fillStyle = unit % 3 === 0 ? '#c8a071' : '#849d9e';
          c.fillRect(left, y + 8, 38, 22);
          c.strokeStyle = '#43413f'; c.lineWidth = 1.5;
          c.beginPath(); c.arc(left + 19, y + 36, 20, Math.PI * 1.26, Math.PI * 1.74); c.stroke();
          c.beginPath(); c.moveTo(left + 19, y + 30);
          c.lineTo(left + 12 + (meter * 7 + unit * 5) % 19, y + 15); c.stroke();
        }
      } else if (bay === 1 && unit < 7) {
        c.fillStyle = '#a2a49e'; c.fillRect(x + 22, y + 7, 84, 5);
        for (let row = 0; row < 2; row++) for (let jack = 0; jack < 10; jack++) {
          c.fillStyle = '#0d141c'; c.fillRect(x + 22 + jack * 8.5, y + 17 + row * 12, 6, 7);
        }
      } else {
        c.fillStyle = '#101820';
        for (let i = 0; i < 6; i++) c.fillRect(x + 22, y + 8 + i * 5, 57, 2.5);
        c.fillStyle = (unit + bay) % 4 ? '#74b5a8' : '#cb8759';
        c.fillRect(x + 85, y + 20, 5, 4);
        c.fillStyle = '#0e1720';
        c.beginPath(); c.arc(x + 99, y + 23, 6, 0, 2 * Math.PI); c.fill();
      }
    }
  }
  const leads = ['#ca985b', '#697ea2', '#b66451', '#8c9287'];
  for (let j = 0; j < leads.length; j++) {
    const x = 153 + j * 10, y = 44 + j * 49;
    c.strokeStyle = leads[j]; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(x, y);
    c.bezierCurveTo(x - 9, y + 78, x + 68, y + 85, x + 33, y + 49); c.stroke();
  }
}

// An opaque illustration behind the window keeps the booth shallow enough
// to sit against the shell. Reflections and the foreground mullions sell depth.
function boothWindow(c) {
  const sky = c.createLinearGradient(0, 0, 0, 320);
  sky.addColorStop(0, '#111924'); sky.addColorStop(.53, '#304454'); sky.addColorStop(1, '#0c151e');
  c.fillStyle = sky; c.fillRect(0, 0, 1024, 320);
  c.fillStyle = '#182631'; c.fillRect(26, 49, 972, 131);
  const screenColors = ['#698e9d', '#486f87', '#af705e', '#c0a276', '#657b92', '#739e98'];
  for (let i = 0; i < 12; i++) {
    const x = 43 + i * 78;
    c.fillStyle = '#080e16'; c.fillRect(x, 65, 74, 54);
    c.fillStyle = screenColors[i % 6]; c.fillRect(x + 3, 68, 68, 48);
    if (i % 4 === 0) {
      for (let bar = 0; bar < 6; bar++) {
        c.fillStyle = screenColors[bar]; c.fillRect(x + 3 + bar * 11, 68, 11, 39);
      }
    } else {
      c.fillStyle = '#213545'; c.beginPath(); c.moveTo(x + 3, 114);
      c.lineTo(x + 23, 86 + (i % 3) * 4); c.lineTo(x + 51, 102);
      c.lineTo(x + 71, 76); c.lineTo(x + 71, 116); c.fill();
      c.fillStyle = '#a9b5ab'; c.fillRect(x + 9, 107, 23, 2);
    }
    c.fillStyle = '#4a6271'; c.fillRect(x + 5, 128, 65, 28);
    c.fillStyle = '#243440'; c.fillRect(x + 8, 131, 59, 22);
  }
  for (const x of [68, 231, 433, 643, 846]) {
    c.fillStyle = '#131f2a'; c.fillRect(x + 48, 232, 12, 25);
    c.fillStyle = '#090f16'; c.fillRect(x, 175, 114, 69);
    c.fillStyle = '#506c80'; c.fillRect(x + 5, 180, 104, 58);
    c.fillStyle = '#223546'; c.fillRect(x + 10, 185, 94, 48);
    for (let track = 0; track < 6; track++) {
      c.fillStyle = screenColors[track];
      c.fillRect(x + 16 + track % 3 * 6, 190 + track * 6, 30 + (track * 13 + x) % 47, 3);
    }
  }
  c.fillStyle = '#101921'; c.fillRect(0, 255, 1024, 65);
  c.fillStyle = '#57737a'; c.fillRect(0, 255, 1024, 3);
  c.fillStyle = '#aec6da15';
  for (const x of [-111, 396, 706]) {
    c.beginPath(); c.moveTo(x + 119, 0); c.lineTo(x + 229, 0);
    c.lineTo(x + 58, 320); c.lineTo(x, 320); c.fill();
  }
  c.fillStyle = '#ffbe79'; c.fillRect(367, 27, 123, 3);
  c.fillStyle = '#8db8c3'; c.fillRect(694, 27, 115, 3);
}

export function addStudioRig({map, box, instance, cube, disk, solid, lit}) {
  const quad = new T.PlaneGeometry();
  const racks = new T.MeshBasicMaterial({map:surface(384, 512, rackFace)});
  const booth = new T.MeshBasicMaterial({map:surface(1024, 320, boothWindow)});
  const halfWidth = map.width / 2;
  const halfDepth = map.depth / 2;

  function spotlight(x, y, z, tilt, color) {
    box(shadow, x, y - .12, z, .58, .16, .39);
    for (const side of [-1, 1]) box(edge, x + side * .27, y - .29, z, .075, .37, .13);
    const pivot = y - .43;
    function barrel(offset, diameter, length, shade, material) {
      instance(disk, material, shade, x, pivot - Math.cos(tilt) * offset, z - Math.sin(tilt) * offset,
        diameter, length, diameter, tilt);
    }
    barrel(0, .47, .57, iron, solid);
    barrel(.23, .53, .15, shadow, solid);
    barrel(.31, .40, .025, color, lit);
  }

  // The triangular web is only .68 m deep. All fittings hang above 6 m.
  const top = map.ceiling - .51, bottom = top - .68;
  const span = map.width - 1.2, bays = Math.ceil(span / 1.8), pitch = span / bays;
  for (const depthRatio of [-.64, -.22, .22, .64]) {
    const z = halfDepth * depthRatio;
    for (const side of [-1, 1]) {
      const railZ = z + side * .29;
      for (const y of [bottom, top]) box(edge, 0, y, railZ, span, .09, .09);
      for (let i = 0; i < bays; i++) {
        const angle = Math.atan2(top - bottom, pitch) * (i % 2 ? -1 : 1) * side;
        instance(cube, solid, '#73838d', -span / 2 + (i + .5) * pitch, (top + bottom) / 2, railZ,
          Math.hypot(pitch, top - bottom), .055, .055, 0, 0, angle);
      }
    }
    for (let i = 0; i <= bays; i += 2) {
      const x = -span / 2 + i * pitch;
      box(iron, x, bottom, z, .10, .10, .65);
      if (i % 6 === 0) box(iron, x, (map.ceiling + top) / 2, z, .07, map.ceiling - top, .07);
    }
    for (const [i, x] of [-13.1, -5.3, 5.3, 13.1].entries()) {
      const tilt = (z > 0 ? 1 : -1) * (i % 2 ? .71 : .44);
      spotlight(x, bottom, z, tilt, x < 0 ? ice : amber);
    }
  }

  // Stagger faces towards the room in small increments. The lowest displays
  // remain within .26 m of the inner shell, inside the player centre clearance.
  for (const z of [-halfDepth + 5, 0, halfDepth - 5]) {
    const west = -halfWidth, east = halfWidth;
    box(shadow, west + .42, 1.8, z, .15, 3.0, 2.27);
    instance(quad, racks, '#ffffff', west + .504, 1.8, z, 2.14, 2.80, 1, 0, Math.PI / 2);
    for (const side of [-1, 1]) {
      box(edge, west + .50, 1.8, z + side * 1.115, .11, 2.96, .052);
      box(iron, west + .50, 1.8 + side * 1.46, z, .13, .07, 2.26);
    }

    const width = z === 0 ? 8 : 5.45, y = 2.62, height = 2.2;
    box(shadow, east - .42, y, z, .15, height + .20, width + .20);
    instance(quad, booth, '#ffffff', east - .501, y, z, width, height, 1, 0, -Math.PI / 2);
    for (const end of [-1, 1]) {
      box(iron, east - .50, y, z + end * width / 2, .10, height, .07);
      box(edge, east - .50, y + end * height / 2, z, .11, .075, width + .10);
      box('#425762', east - .52, y, z + end * width / 4, .075, height, .05);
    }
    box(iron, east - .48, y + 1.32, z, .14, .14, .65);
    box(tally, east - .556, y + 1.32, z, .03, .075, .49, lit);
  }
}
