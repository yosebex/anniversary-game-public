import {normalRaceSpeed} from './kart-rules.mjs?v=14';

// Keep the motor and tyre sounds on the same effects fader as the rest of the room.
export function createRaceAudio() {
 let motor,previous=null,nextMix=0,lastImpact=0,disposed=false;
 function makeMotor({context,output}) {
  const tone=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
  tone.type='sawtooth';
  filter.type='lowpass';
  filter.Q.value=.45;
  gain.gain.value=0;
  tone.connect(filter).connect(gain).connect(output);
  const noise=context.createBuffer(1,Math.ceil(context.sampleRate*.4),context.sampleRate);
  const samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  const tyres=context.createBufferSource(),band=context.createBiquadFilter(),rub=context.createGain();
  tyres.buffer=noise;tyres.loop=true;band.type='bandpass';band.frequency.value=1480;band.Q.value=1.1;rub.gain.value=0;
  tyres.connect(band).connect(rub).connect(output);
  tone.start();tyres.start();
  return {context,tone,filter,gain,tyres,band,rub};
 }
 function cue(bus,notes) {
  for(const [delay,hz,length] of notes) {
   const {context,output}=bus,at=context.currentTime+delay;
   const tone=context.createOscillator(),gain=context.createGain();
   tone.type='triangle';tone.frequency.value=hz;
   gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(.13,at+.008);
   gain.gain.exponentialRampToValueAtTime(.0001,at+length);
   tone.connect(gain).connect(output);
   tone.onended=()=>{tone.disconnect();gain.disconnect();};
   tone.start(at);tone.stop(at+length);
  }
 }
 function bumper(bus) {
  const {context,output}=bus,t=context.currentTime;
  const knock=context.createOscillator(),level=context.createGain();
  knock.type='triangle';knock.frequency.setValueAtTime(280,t);
  knock.frequency.exponentialRampToValueAtTime(87,t+.075);
  level.gain.setValueAtTime(.001,t);level.gain.exponentialRampToValueAtTime(.21,t+.005);
  level.gain.exponentialRampToValueAtTime(.001,t+.095);
  knock.connect(level).connect(output);
  knock.onended=()=>{knock.disconnect();level.disconnect();};
  knock.start(t);knock.stop(t+.10);
  if(!motor)return;
  const tap=context.createBufferSource(),band=context.createBiquadFilter(),hit=context.createGain();
  tap.buffer=motor.tyres.buffer;band.type='bandpass';band.frequency.value=820;band.Q.value=.75;
  hit.gain.setValueAtTime(.19,t);hit.gain.exponentialRampToValueAtTime(.001,t+.055);
  tap.connect(band).connect(hit).connect(output);
  tap.onended=()=>{tap.disconnect();band.disconnect();hit.disconnect();};
  tap.start(t);tap.stop(t+.06);
 }
 function update(frame) {
  if(disposed)return;
  const bus=window.ArenaAudio?.effectsBus();
  if(previous?.round!==frame.round)lastImpact=frame.impactAt||0;
  if(bus&&!document.hidden) {
   const sameRound=previous?.round===frame.round;
   if(frame.countdown>0&&(!sameRound||previous.countdown!==frame.countdown))cue(bus,[[0,494,.13]]);
   else if(sameRound&&previous.countdown>0&&frame.racing)cue(bus,[[0,988,.38]]);
   else if(sameRound&&frame.finished&&!previous.finished)cue(bus,[[0,523,.15],[.11,659,.15],[.22,784,.28]]);
   else if(sameRound&&frame.racing){
    const event=frame.itemEvent;
    if(event&&event.at!==previous.itemEvent?.at&&frame.time-event.at<900){
     const notes={pickup:[[0,660,.09],[.075,880,.13]],miss:[[0,294,.10],[.09,196,.14]],shield:[[0,523,.12],[.08,784,.20]],
      blocked:[[0,784,.10],[.07,1046,.18]],missile:[[0,880,.065],[.055,523,.11]],cannon:[[0,147,.16]],magnet:[[0,392,.10],[.08,587,.16]],
      demon:[[0,196,.16],[.12,294,.22]],reversed:[[0,294,.12],[.08,196,.19]],leaderStrike:[[0,392,.08],[.075,587,.08],[.15,880,.12]]};
     if(notes[event.kind])cue(bus,notes[event.kind]);
     if(event.kind==='hit')bumper(bus);
    }
    if(frame.locked&&!previous.locked)cue(bus,[[0,988,.08],[.065,988,.09]]);
    if(frame.incomingStrike&&!previous.incomingStrike)cue(bus,[[0,880,.12],[.16,660,.15]]);
    if(frame.boost&&(!previous.boost||frame.boostKind!==previous.boostKind)){
     const pitch=frame.boostKind==='mini'?330:220;
     cue(bus,[[0,pitch,.09],[.055,pitch*2,.12]]);
    }
    // A predicted hit and its server acknowledgement can have slightly
    // different timestamps, but belong to the same bumper contact.
    if(frame.impactAt>0&&frame.impactAt-lastImpact>380&&frame.time-frame.impactAt<350){
     bumper(bus);lastImpact=frame.impactAt;
    }
   }
   motor??=makeMotor(bus);
  }
  if(motor&&motor.context.currentTime>=nextMix) {
   const {context,tone,filter,gain,rub}=motor,t=context.currentTime;
   const driving=!!bus&&frame.racing&&!document.hidden;
   const speed=Math.max(0,Number(frame.speed)||0),pace=speed/normalRaceSpeed;
   const gear=Math.min(5,Math.floor(pace*5.25));
   tone.frequency.setTargetAtTime(36+pace*110-gear*8+(frame.boost?10:0),t,.09);
   filter.frequency.setTargetAtTime(160+pace*750,t,.1);
   const engineVolume=driving ? .025+Math.min(1,pace)*.03 : 0;
   const slip=Math.min(1,Math.abs(Math.sin(frame.slipAngle||0))/.55);
   const tyreVolume=driving&&speed>5 ? Math.min(1,pace*2)*((frame.drift ? .018 : 0)+.075*slip) : 0;
   gain.gain.setTargetAtTime(engineVolume,t,.07);
   rub.gain.setTargetAtTime(tyreVolume,t,.045);
   nextMix=t+.04;
  }
  previous=frame;
 }
 function silenceOnHide() {
  if(!document.hidden||!motor)return;
  for(const node of [motor.gain,motor.rub])node.gain.setTargetAtTime(0,motor.context.currentTime,.035);
 }
 document.addEventListener('visibilitychange',silenceOnHide);
 return {update,destroy() {
  disposed=true;
  document.removeEventListener('visibilitychange',silenceOnHide);
  if(!motor)return;
  motor.tone.stop();motor.tyres.stop();
  for(const node of [motor.tone,motor.filter,motor.gain,motor.tyres,motor.band,motor.rub])node.disconnect();
  motor=null;
 }};
}
