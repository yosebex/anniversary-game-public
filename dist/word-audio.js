(() => {
  'use strict';
  // Each syllable plays the next note of the melody from the start.
  const notes = [74, 78, 81, 76, 78, 81, 83, 81, 79, 76, 74, 78, 76, 69, 73, 74, 78, 81, 86, 81, 73, 74];
  const drumKits = new WeakMap();
  function drumBuffer(context, seconds, sample) {
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      const fade = Math.min(1, t / .0015, (data.length - 1 - i) / (.004 * rate));
      data[i] = sample(t) * fade;
    }
    return buffer;
  }
  function drumKit(context) {
    if (drumKits.has(context)) return drumKits.get(context);
    const cycle = 2 * Math.PI;
    const kick = drumBuffer(context, .16, t => {
      // Drop from 155 Hz to 57 Hz. The octave stays audible on small speakers.
      const phase = cycle * (57 * t + 98 * .022 * (1 - Math.exp(-t / .022)));
      return .32 * Math.exp(-t / .046) * (Math.sin(phase) + .22 * Math.sin(2 * phase));
    });
    const snare = drumBuffer(context, .12, t => {
      const wire = (Math.random() * 2 - 1) * .24 * Math.exp(-t / .028);
      const body = Math.sin(cycle * 194 * t) * .12 * Math.exp(-t / .025);
      return wire + body;
    });
    let previousNoise = 0;
    const hat = drumBuffer(context, .055, t => {
      const noise = Math.random() * 2 - 1;
      const high = noise - previousNoise;
      previousNoise = noise;
      return .085 * high * Math.exp(-t / .013);
    });
    const kit = {kick, snare, hat};
    drumKits.set(context, kit);
    return kit;
  }
  function pluck(context, output, type, frequency, at, peak, decay) {
    const tone = context.createOscillator(), envelope = context.createGain();
    tone.type = type;
    tone.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + .005);
    envelope.gain.exponentialRampToValueAtTime(peak * .48, at + .03);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + decay);
    tone.connect(envelope).connect(output);
    tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
    tone.start(at);
    tone.stop(at + decay + .005);
  }
  function playAnswer(word) {
    const bus = ArenaAudio.effectsBus();
    if (!bus || document.hidden) return;
    const {context, output} = bus;
    const syllables = Array.from(word.normalize('NFC')).length;
    if (!syllables) return;
    const {kick, snare, hat} = drumKit(context);
    const beat = [kick, hat, snare, hat];
    // Build the ending from two to eight syllables, then hold the same headroom.
    const finish = Math.max(0, Math.min(1, (syllables - 2) / 6));
    let at = context.currentTime + .008;
    for (let i = 0; i < syllables; i++) {
      const frequency = 440 * 2 ** ((notes[i % notes.length] - 69) / 12);
      const last = i + 1 === syllables;
      const drum = context.createBufferSource();
      drum.buffer = syllables === 2 && last ? snare : beat[i % beat.length];
      drum.connect(output);
      drum.onended = () => drum.disconnect();
      drum.start(at);
      const peak = last ? .26 : i % 4 === 0 ? .24 : .20;
      pluck(context, output, 'triangle', frequency, at, peak, last ? .19 + .07 * finish : .095);
      if (last) {
        pluck(context, output, 'sine', frequency / 2, at, .08 + .09 * finish, .16 + .10 * finish);
        if (syllables >= 4) pluck(context, output, 'sine', frequency * 2, at, .055 * finish, .13 + .05 * finish);
      }
      at += i % 4 === 3 ? .15 : .105;
    }
  }
  function playTurn(own) {
    const bus = ArenaAudio.effectsBus();
    if (!bus || document.hidden) return;
    const {context, output} = bus;
    const tones = own ? [392, 523.25] : [392];
    tones.forEach((frequency, i) => {
      const at = context.currentTime + .012 + .069 * i;
      const tone = context.createOscillator(), envelope = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(own ? .09 : .055, at + .008);
      envelope.gain.exponentialRampToValueAtTime(.0001, at + .11);
      tone.connect(envelope).connect(output);
      tone.onended = () => { tone.disconnect(); envelope.disconnect(); };
      tone.start(at);
      tone.stop(at + .12);
    });
  }
  window.WordAudio = {playAnswer,playTurn};
})();
