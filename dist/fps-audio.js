import { clips } from './fps-sound-clips.js?v=studio-foley-1';
import { studioSurfaceAt } from './fps-studio-floor.js';

const clampPan = n => Math.max(-1, Math.min(1, n));
const choose = names => names[Math.floor(Math.random() * names.length)];
const shotClips = {pistol: ['pistolSelected'], rifle: ['rifleSelected'], sniper: ['sniperSelected'], knife: ['knife']};
const reloadClips = {pistol: 'reloadPistol', rifle: 'reloadRifle', sniper: 'reloadSniper'};
const reloadKinds = new Set(['reload', 'remoteReload']);
const remoteMovement = {step:'remoteStep', jump:'remoteJump', land:'remoteLand', cloth:'remoteCloth', equip:'remoteEquip'};
const spatialKinds = new Set(['remoteShot', 'remoteReload', 'remoteGrenade', 'blast', 'bounce', ...Object.values(remoteMovement)]);

// Listen to confirmed movement so a blocked input or a delayed snapshot can't invent footsteps.
export class FootstepTracker {
 constructor() { this.last = new Map(); this.time = -1; }
 reset() { this.last.clear(); this.time = -1; }
 update(game, play, onActorCue) {
  if (game.status !== 'running' || game.time < game.countdown) { this.reset(); return; }
  if (game.time === this.time) return;
  const elapsed = game.time - this.time;
  this.time = game.time;
  const listener = game.actors[0], nearby = [];
  for (const actor of game.actors) {
   const prev = this.last.get(actor.id);
   const delta = prev ? Math.hypot(actor.x - prev.x, actor.z - prev.z) : 0;
   const continuous = prev && prev.spawn === actor.spawnSerial && actor.hp > 0 && prev.alive
      && !actor.diving && !prev.diving && elapsed > 0 && elapsed < 300 && delta <= 2;
   const stride = actor.sprinting ? 1.88 : actor.crouching ? 1.18 : 1.65;
   const grounded = !actor.diving && !(actor.y > .025);
   let travelled = stride * .5, lastCloth = prev?.lastCloth ?? -Infinity;
   const cues = [];
   if (continuous) {
    if (grounded !== prev.grounded) cues.push(grounded ? 'land' : 'jump');
    else if (grounded) {
     travelled = prev.travelled + delta;
     if (delta > .001 && travelled >= stride) {
      travelled %= stride;
      cues.push('step');
     }
    }
    if (actor.weapon && prev.weapon && actor.weapon !== prev.weapon) cues.push('equip');
    if (grounded && !!actor.crouching !== prev.crouching && game.time - lastCloth > 300) {
     lastCloth = game.time;
     cues.push('cloth');
    }
   }
   this.last.set(actor.id, {x:actor.x, z:actor.z, spawn:actor.spawnSerial, alive:actor.hp > 0,
    diving:!!actor.diving, grounded, travelled, crouching:!!actor.crouching, weapon:actor.weapon, lastCloth});
   if (!cues.length) continue;
   const surface = game.settings.map === 'studio' ? studioSurfaceAt(actor.x,actor.z,game.map?.jumpPads)
    : game.settings.map === 'airforce' ? 'carpet' : 'concrete';
   const event = {actor:actor.id, x:actor.x, z:actor.z, surface, weapon:actor.weapon,
    sprinting:!!actor.sprinting, crouching:!!actor.crouching};
   const dist = Math.hypot(actor.x - listener.x, actor.z - listener.z);
   for (const kind of cues) {
    onActorCue?.(actor,kind,event);
    const radius = kind === 'cloth' || kind === 'equip' ? 6 : actor.crouching && kind === 'step' ? 5 : 14;
    if (listener.hp > 0 && !listener.diving && dist < radius) nearby.push({actor,kind,event,dist});
   }
  }
  for (const {actor,kind,event} of nearby.sort((a,b) => a.dist - b.dist).slice(0, 5)) {
   const own = actor.id === listener.id;
   play(own ? kind : remoteMovement[kind],event,listener,!own && !game.visible(listener,actor));
  }
 }
}

export class CombatAudio {
 constructor() {
  this.context = null;
  this.sources = new Set();
  this.reloads = new Map();
  this.volume = 1;
  this.lastStepClip = new Map();
  globalThis.ArenaAudio?.subscribe(() => {
   this.volume = ArenaAudio.volume('effects');
   if (this.output) this.output.gain.value = this.volume;
   if (!this.volume) this.stop();
  });
 }
 async resume() {
  try {
   if (!this.context) {
    const a = this.context = new (window.AudioContext || window.webkitAudioContext)();
    this.master = a.createGain();
    this.master.gain.value = .65;
    const limiter = a.createDynamicsCompressor();
    limiter.threshold.value = -13; limiter.knee.value = 17; limiter.ratio.value = 6;
    limiter.attack.value = .003; limiter.release.value = .12;
    this.output = a.createGain();
    this.output.gain.value = this.volume;
    this.master.connect(limiter).connect(this.output).connect(a.destination);
   }
   // Resume within the user gesture; decoding shouldn't delay audio activation.
   const resumed = this.context.resume();
   if (!this.samples && !this.loading) {
    this.loading = fetch(new URL('./audio/fps-foley.wav?v=studio-foley-1', import.meta.url))
     .then(response => {
      if (!response.ok) throw Error('Foley bank unavailable');
      return response.arrayBuffer();
     }).then(bytes => this.context.decodeAudioData(bytes))
     .then(decoded => { this.samples = decoded; })
     .finally(() => { this.loading = null; });
   }
   await Promise.all([resumed, this.loading]);
   return this.context.state === 'running';
  } catch { return false; }
 }
 stopReload(id) {
  const source = this.reloads.get(id);
  if (source) { try { source.stop(); } catch {} this.reloads.delete(id); }
 }
 stop() {
  for (const source of this.sources) { try { source.stop(); } catch {} }
  this.sources.clear(); this.reloads.clear();
 }
 play(kind, event = {}, listener = {}, occluded = false) {
  const a = this.context;
  if (!a || a.state !== 'running' || !this.volume) return;
  const remote = spatialKinds.has(kind);
  const dx = (event.x ?? listener.x) - listener.x, dz = (event.z ?? listener.z) - listener.z;
  const distance = remote ? Math.hypot(dx, dz) : 0;
  if (remote && (distance > 45 || this.sources.size >= 35)) return;
  const at = a.currentTime + .003;
  const nodes = [], gain = a.createGain();
  nodes.push(gain);
  let end = gain, pending = 0;
  if (remote) {
   if (a.createStereoPanner) {
    const panner = a.createStereoPanner(), yaw = listener.yaw || 0;
    panner.pan.value = clampPan((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(1, distance));
    end.connect(panner); end = panner; nodes.push(panner);
   }
   const lowpass = a.createBiquadFilter();
   lowpass.type = 'lowpass'; lowpass.Q.value = .7;
   lowpass.frequency.value = (occluded ? 1700 : 14500) / (1 + distance * .024);
   end.connect(lowpass); end = lowpass; nodes.push(lowpass);
  }
  gain.gain.value = remote ? (occluded ? .42 : .82) / (1 + distance * .14) : 1;
  end.connect(this.master);
  const cleanup = () => nodes.forEach(n => n.disconnect());
  const register = (source, extras = []) => {
   this.sources.add(source); pending++;
   source.onended = () => {
    this.sources.delete(source);
    if (this.reloads.get(event.actor) === source) this.reloads.delete(event.actor);
    source.disconnect(); extras.forEach(n => n.disconnect());
    if (--pending === 0) cleanup();
   };
  };
  const sample = (name, level, delay = 0, rate = 1) => {
   if (!this.samples || !clips[name]) return;
   const source = a.createBufferSource(), volume = a.createGain(), [offset, length] = clips[name];
   source.buffer = this.samples; source.playbackRate.value = rate; volume.gain.value = level;
   source.connect(volume).connect(gain); register(source,[volume]);
   if (reloadKinds.has(kind)) { this.stopReload(event.actor); this.reloads.set(event.actor, source); }
   source.start(at + delay,offset,length);
  };
  const tone = (from, to, delay, duration, level, type = 'triangle') => {
   const source = a.createOscillator(), envelope = a.createGain(), t = at + delay;
   source.type = type; source.frequency.setValueAtTime(from,t);
   source.frequency.exponentialRampToValueAtTime(to,t+duration);
   envelope.gain.setValueAtTime(.0001,t);
   envelope.gain.exponentialRampToValueAtTime(level,t+.004);
   envelope.gain.exponentialRampToValueAtTime(.0001,t+duration);
   source.connect(envelope).connect(gain); register(source,[envelope]); source.start(t); source.stop(t+duration+.005);
  };
  const vary = amount => 1 + (Math.random() - .5) * amount;
  const weapon = event.weapon || 'pistol';
  switch (kind) {
   case 'shot': case 'remoteShot':
    if (weapon === 'knife') {
     const name = {air:'knifeAir',wall:'knifeWall',hit:'knifeHit'}[event.knifeOutcome] || 'knifeAir';
     sample(name,kind === 'shot' ? .85 : .72);
    } else if (shotClips[weapon]) sample(choose(shotClips[weapon]),kind === 'shot' ? .85 : .72,0,weapon === 'pistol' || weapon === 'rifle' || weapon === 'sniper' ? 1 : vary(.065));
    break;
   case 'reload': case 'remoteReload': {
    const name = reloadClips[weapon];
    if (name) {
     const duration = ((event.until ?? 0) - (event.at ?? 0)) / 1000;
     sample(name,.52,0,duration > 0 ? clips[name][1] / duration : 1);
    }
    break;
   }
   case 'step': case 'remoteStep': case 'jump': case 'remoteJump': case 'land': case 'remoteLand': {
    const surface = ['carpet','wood','metal'].includes(event.surface) ? event.surface : 'concrete';
    const last = this.lastStepClip.get(surface) ?? -1;
    const next = (last + 1 + Math.floor(Math.random() * 2)) % 3;
    this.lastStepClip.set(surface,next);
    if (kind === 'land' || kind === 'remoteLand') {
     sample(surface+next,.57,0,.84*vary(.08));
     sample(surface+((next+1)%3),.28,.046,.93);
     sample('sling',.19,.06,.92);
    } else if (kind === 'jump' || kind === 'remoteJump') {
     sample(surface+next,.28,0,1.16);
     sample('fabric',.26,.02,1.05);
    } else {
     sample(surface+next,event.crouching ? .16 : event.sprinting ? .53 : .40,0,vary(.12));
     if (event.sprinting) sample('fabric',.075,.035,vary(.15));
    }
    break;
   }
   case 'cloth': case 'remoteCloth':
    sample('fabric',.23,0,event.crouching ? .9 : 1.13); break;
   case 'equip': case 'remoteEquip':
    sample('leather',.37,0,vary(.1));
    sample(weapon === 'grenade' ? 'grenadeMetal' : weapon === 'knife' ? 'sling' : 'draw',.27,.07,vary(.1));
    break;
   case 'grenade': case 'remoteGrenade':
    sample('grenadeMetal',.29); sample('grenadeThrow',.35,.07); break;
   case 'bounce': sample('bounce',.21 + .35 * (event.strength ?? 1),0,vary(.18)); break;
   case 'blast': sample('blastSelected',.91); break;
   case 'hit': tone(680,1100,0,.075,.13); break;
   case 'head': tone(1200,1750,0,.07,.14); tone(1750,2100,.045,.09,.1); break;
   case 'kill': tone(530,620,0,.08,.17); tone(790,960,.075,.11,.16); tone(1060,1400,.17,.14,.14); break;
   case 'assist': tone(440,660,0,.09,.1); tone(660,800,.08,.1,.08); break;
   case 'hurt': tone(110,45,0,.16,.25,'sine'); break;
   case 'death': tone(230,90,0,.16,.24,'sawtooth'); tone(120,42,.14,.25,.2,'sine'); break;
   case 'shield': tone(1600,900,0,.13,.09,'sine'); break;
  }
  if (!pending) cleanup();
 }
}
