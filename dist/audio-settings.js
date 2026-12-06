(() => {
  const storageKey = 'arena-audio-levels';
  const channels = [['master', '마스터'], ['music', '배경음악'], ['song', '연주곡'], ['effects', '효과음']];
  const listeners = new Set();
  const defaults = {master: 100, music: 30, song: 30, effects: 100};
  const clamp = value => Math.round(Math.max(0, Math.min(100, value)));
  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved) return {
        levels: Object.fromEntries(channels.map(([key]) =>
          [key, Number.isFinite(saved[key]) ? clamp(saved[key]) : defaults[key]])),
        muted: Object.fromEntries(channels.map(([key]) => [key, saved.muted?.[key] === true]))
      };
      const previous = ['waitingMusic', 'wordMusic', 'tetrisMusic'].find(key =>
        localStorage.getItem(key + 'Volume') !== null || localStorage.getItem(key + 'Mute') !== null);
      if (previous) {
        const savedVolume = localStorage.getItem(previous + 'Volume');
        const music = localStorage.getItem(previous + 'Mute') === 'true' ? 0
          : savedVolume !== null && Number.isFinite(Number(savedVolume)) ? clamp(Number(savedVolume)) : defaults.music;
        return {levels: {...defaults, music}, muted: {}};
      }
    } catch {}
    return {levels: {...defaults}, muted: {}};
  }
  let {levels, muted} = readSettings();
  const volume = channel => muted.master || muted[channel] ? 0
    : levels.master * (channel === 'master' ? 100 : levels[channel]) / 10000;
  function saveSettings() {
    try {localStorage.setItem(storageKey, JSON.stringify({...levels, muted}));} catch {}
    listeners.forEach(listener => listener());
  }
  function subscribe(listener) {
    listeners.add(listener);
    listener();
  }
  window.addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    ({levels, muted} = readSettings());
    listeners.forEach(listener => listener());
  });

  // Some mobile browsers ignore HTMLMediaElement.volume. Use a gain node there.
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  const Context = window.AudioContext || window.webkitAudioContext;
  const mediaGraphs = new WeakMap();
  const useMediaGain = probe.volume !== 0.5 && Context;
  let context, effectsOutput;
  function getContext() {
    if (!Context) throw new Error('Web Audio unavailable');
    return context ??= new Context();
  }
  function resumePlayback() {
    try {
      const playback = getContext();
      if (playback.state !== 'running') void playback.resume().catch(() => {});
    } catch {}
  }
  function unlockEffects() {
    if (!Context || !volume('effects')) return;
    try {
      context ??= new Context();
      if (!effectsOutput) {
        effectsOutput = context.createGain();
        effectsOutput.connect(context.destination);
        subscribe(() => { effectsOutput.gain.value = volume('effects'); });
      }
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch {}
  }
  for (const event of ['pointerup', 'click', 'keydown']) document.addEventListener(event, unlockEffects);
  function effectsBus() {
    if (!effectsOutput || context.state !== 'running' || !volume('effects')) return null;
    return {context, output: effectsOutput};
  }
  if (useMediaGain) {
    const resume = () => {
      if (context && context.state !== 'running') void context.resume().catch(() => {});
    };
    for (const event of ['pointerup', 'click', 'keydown']) document.addEventListener(event, resume);
  }
  function setMediaVolume(track, level) {
    track.muted = level === 0;
    if (!useMediaGain) {
      track.volume = level;
      return;
    }
    try {
      let entry = mediaGraphs.get(track);
      if (!entry) {
        context ??= new Context();
        const source = context.createMediaElementSource(track), gain = context.createGain();
        source.connect(gain).connect(context.destination);
        entry = {source, gain};
        mediaGraphs.set(track, entry);
      }
      entry.gain.gain.value = level;
      if (navigator.userActivation?.isActive && context.state !== 'running') void context.resume().catch(() => {});
    } catch {}
  }
  function releaseMedia(track) {
    const entry = mediaGraphs.get(track);
    if (!entry) return;
    entry.source.disconnect();
    entry.gain.disconnect();
    mediaGraphs.delete(track);
  }
  function mount(container, {slidersOnly = false} = {}) {
    const refresh = [];
    container.classList.add('audio-settings');
    const group = document.createElement('div');
    group.className = 'audio-subchannels';
    for (const [key, title] of channels) {
      const row = document.createElement('div'), name = document.createElement('span');
      const slider = document.createElement('input'), value = document.createElement('output');
      const mute = document.createElement('button');
      row.className = 'audio-channel';
      name.textContent = title;
      value.setAttribute('aria-hidden', 'true');
      slider.type = 'range'; slider.min = '0'; slider.max = '100';
      slider.dataset.audioChannel = key;
      slider.setAttribute('aria-label', title);
      slider.addEventListener('input', () => {
        if (slidersOnly) muted[key] = false;
        levels[key] = Number(slider.value);
        saveSettings();
      });
      mute.className = 'audio-mute';
      mute.type = 'button';
      mute.setAttribute('aria-label', title + ' 음소거');
      mute.addEventListener('click', () => {
        muted[key] = !muted[key];
        saveSettings();
      });
      const update = () => {
        const level = slidersOnly && muted[key] ? 0 : levels[key];
        slider.value = String(level);
        const display = level + '%';
        value.value = display;
        slider.setAttribute('aria-valuetext', display);
        mute.textContent = muted[key] ? '음소거 해제' : '음소거';
        mute.setAttribute('aria-pressed', String(!!muted[key]));
        mute.hidden = slidersOnly;
      };
      refresh.push(update);
      subscribe(update);
      row.append(name, slider, value, mute);
      (key === 'master' ? container : group).append(row);
    }
    container.append(group);
    container.classList.toggle('sliders-only', slidersOnly);
    return {setSlidersOnly(value) {
      if (slidersOnly === value) return;
      slidersOnly = value;
      container.classList.toggle('sliders-only', value);
      refresh.forEach(update => update());
    }};
  }
  window.ArenaAudio = {volume, subscribe, setMediaVolume, releaseMedia, effectsBus, unlockEffects, getContext, resumePlayback, mount};
})();
