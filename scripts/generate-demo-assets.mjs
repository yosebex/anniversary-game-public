
import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../dist/demo-rhythm.js';
import { VIEWER_CHARACTERS } from '../dist/viewer-characters.mjs';
import { RACE_MODELS, RACE_CHARACTERS } from '../dist/race-styles.mjs';
import { clips } from '../dist/fps-sound-clips.js';

async function save(name, bytes) {
  const file = fileURLToPath(new URL('../dist/' + name, import.meta.url));
  await mkdir(dirname(file), {recursive: true});
  await writeFile(file, bytes);
}

function pngChunk(type, data) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length);
  header.write(type, 4);
  let crc = 0xffffffff;
  for (const byte of Buffer.concat([header.subarray(4), data])) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const trailer = Buffer.alloc(4);
  trailer.writeUInt32BE((~crc) >>> 0);
  return Buffer.concat([header, data, trailer]);
}

function png(width, height, pixel) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4 + 1;
  const data = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(pixel(x, y), y * stride + x * 4 + 1);
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(data)), pngChunk('IEND', Buffer.alloc(0))]);
}

const palette = [[38,49,76], [104,59,92], [37,93,90], [124,68,51], [45,78,126], [92,77,44]];
const invisible = [0,0,0,0];
function avatar(index, poster = false, size = poster ? 320 : 160) {
  const background = palette[index % palette.length];
  const accent = palette[(index + 2) % palette.length].map(channel => Math.min(255, channel + 105));
  return png(size, size, (x, y) => {
    const a = x / size, b = y / size;
    const shoulders = ((a - .5) / .36) ** 2 + ((b - .84) / .26) ** 2 < 1;
    const head = ((a - .5) / .22) ** 2 + ((b - .4) / .245) ** 2 < 1;
    const visor = head && b > .38 && b < .46 && Math.abs(a - .5) < .19;
    if (visor) return [...accent,255];
    if (head || shoulders) return [...background.map(channel => channel + (head ? 55 : 30)),255];
    if (poster) return invisible;
    const grid = (x % 24 === 0 || y % 24 === 0) ? 18 : 0;
    return [...background.map(channel => channel + grid),255];
  });
}

for (const [index, id] of Object.keys(VIEWER_CHARACTERS).entries()) {
  const art = avatar(index);
  await Promise.all([save(id + '.png', art), save('portraits/' + id + '.png', art),
    save('portraits/' + id + '@2x.png', avatar(index, false, 320))]);
}
for (const [index, name] of ['boss-portrait', 'yomang-poster', 'nari-poster', 'nari-2026'].entries()) {
  await save(name + '.png', avatar(index, name !== 'boss-portrait'));
}

const textures = ['market-alley-brick','market-building-front','market-cloud-sky','shop-asphalt_02',
  'shop-cotton','shop-plywood','shop-shelves-1024','shop-shelves-512','studio-night','yard-concrete','yomang-shop-shutter'];
for (const [index, name] of textures.entries()) {
  const sky = name.includes('sky') || name === 'studio-night';
  const base = sky ? [28,40,68] : palette[index % palette.length];
  await save(name + '.png', png(128, 128, (x,y) => {
    const noise = ((x*91 + y*37)*(x+y+17) & 15) - 8;
    const grain = sky ? Math.round(y / 6) : (x % 32 === 0 || y % 24 === 0) ? -13 : 0;
    return [...base.map(channel => channel + noise + grain),255];
  }));
}

// Tile dimensions and mask rows match the garage's sprite interface.
function vehicleAtlas(rows, maskOnly = false, splitAt = rows) {
  return png(260 * RACE_MODELS.length, 180 * rows, (x,y) => {
    const column = Math.floor(x / 260), row = Math.floor(y / 180);
    const a = x % 260, b = y % 180;
    const body = Math.abs(a - 130) < 86 && 85 < b && b < 138;
    const glass = Math.abs(a - 130) < 58 - Math.max(0, 62 - b) && 56 < b && b <= 85;
    const tires = (a > 48 && a < 76 || a > 184 && a < 212) && b >= 138 && b < 151;
    if (maskOnly || row >= splitAt) return body ? [0,0,0,220] : invisible;
    if (glass) return [99,137,151,255];
    if (tires) return [17,23,30,255];
    if (body) {
      if ((a < 75 || a > 185) && b > 97 && b < 111) return row % 2 ? [251,116,107,255] : [255,238,173,255];
      return [34 + column * 4,42,47,255];
    }
    return invisible;
  });
}
const defaultRows = 2 * RACE_CHARACTERS.filter(driver => !driver.sprite).length;
await save('race-sprite-base.png', vehicleAtlas(defaultRows));
await save('race-sprite-coat.png', vehicleAtlas(defaultRows,true));
const driverAtlas = vehicleAtlas(4,false,2);
for (const {sprite} of RACE_CHARACTERS) if (sprite) await save(sprite.slice(2), driverAtlas);

const sampleRate = 16000;
const tau = Math.PI * 2;
function wav(seconds, render) {
  const size = Math.ceil(seconds * sampleRate), buffer = Buffer.alloc(44 + size * 2);
  buffer.write('RIFF'); buffer.writeUInt32LE(buffer.length - 8,4); buffer.write('WAVEfmt ',8);
  buffer.writeUInt32LE(16,16); buffer.writeUInt16LE(1,20); buffer.writeUInt16LE(1,22);
  buffer.writeUInt32LE(sampleRate,24); buffer.writeUInt32LE(sampleRate * 2,28);
  buffer.writeUInt16LE(2,32); buffer.writeUInt16LE(16,34); buffer.write('data',36);
  buffer.writeUInt32LE(size * 2,40);
  const samples = new Float32Array(size);
  const tone = (start,length,frequency,volume) => {
    const offset = Math.round(start * sampleRate);
    for (let sample = 0; sample < length * sampleRate && offset + sample < size; sample++) {
      const time = sample / sampleRate;
      const gain = Math.min(1,time / .008) * Math.exp(-4 * time / length);
      samples[offset + sample] += gain * volume * (Math.sin(tau * frequency * time) + .26 * Math.sin(tau * frequency * time * 2));
    }
  };
  render(tone);
  for (let i = 0; i < size; i++) buffer.writeInt16LE(Math.round(Math.max(-1,Math.min(1,samples[i])) * 32767),44 + i*2);
  return buffer;
}
const pitches = [261.626,329.628,391.995,523.251];
for (const song of globalThis.ArenaRhythmRechartsV8) {
  await save(song.audio, wav(song.durationMs / 1000, tone => {
    for (const [time,lane,end] of song.charts.ex) tone(time / 1000, end ? (end - time) / 1000 : .19, pitches[lane], .23);
    for (const [time,lane] of song.charts.easy) tone(time / 1000, .15, 65.406 * (lane % 2 + 1), .18);
  }));
}
const lobbyLoops = ['waiting-bgm','word-bgm','tetris-bgm'];
const raceLoops = ['practice','01','02','03','04','05'].map(id => 'audio/racing_' + id);
for (const [index, name] of [...lobbyLoops, ...raceLoops].entries()) {
  await save(name + '.wav', wav(8, tone => {
    for (let step = 0; step < 16; step++) {
      tone(step * .5, .26, pitches[(step * 3 + index) % 4] / 2, .11);
      if (step % 4 === 0) tone(step * .5, .28, 65.406, .12);
    }
  }));
}
const foleyLength = Math.max(...Object.values(clips).map(([start, length])=>start+length));
await save('audio/fps-foley.wav', wav(foleyLength,tone => {
  for (const [index,[start,length]] of Object.values(clips).entries()) {
    tone(start,Math.min(length,.22),86 + (index % 7) * 38,.3);
    tone(start,Math.min(length,.09),510 + (index % 4) * 83,.13);
  }
}));
