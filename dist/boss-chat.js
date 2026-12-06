(() => {
  const errors = {chat_setup:'OpenAI 키 설정 필요', voice_setup:'서버에 ElevenLabs API 키를 설정해 주세요.', choose_voice:'Voice ID를 추가하거나 서버 기본 목소리를 설정해 주세요.',voice_not_found:'ElevenLabs 계정에서 사용할 수 있는 Voice ID인지 확인해 주세요.',busy:'요청이 몰렸습니다', chat_unavailable:'보스 연결 지연'};
  const musicTracks = new Set(), playingVoices = new Set();
  const mutedMusicTracks = new WeakSet();
  let decoder;
  function updateMusicVolume() {
    const duck = playingVoices.size && ArenaAudio.volume('effects') > 0;
    const level = ArenaAudio.volume('music') * (duck ? 0.3 : 1);
    for (const track of musicTracks) ArenaAudio.setMediaVolume(track, mutedMusicTracks.has(track) ? 0 : level);
  }
  function registerMusic(track) {
    musicTracks.add(track);
    updateMusicVolume();
  }
  function setMusicMuted(track, muted) {
    if (muted) mutedMusicTracks.add(track);
    else mutedMusicTracks.delete(track);
    updateMusicVolume();
  }
  ArenaAudio.subscribe(updateMusicVolume);
  function setVoicePlaying(voice, playing) {
    const wasSpeaking = playingVoices.size > 0;
    if (playing) playingVoices.add(voice);
    else playingVoices.delete(voice);
    if (wasSpeaking === (playingVoices.size > 0)) return;
    updateMusicVolume();
  }
  async function normalizeVoice(blob) {
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Context) return blob;
    try {
      decoder ??= new Context(1, 1, 44100);
      const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
      const channels = Array.from({length: buffer.numberOfChannels}, (_, i) => buffer.getChannelData(i));
      const frameSize = Math.round(buffer.sampleRate * 0.04);
      const frames = [];
      let loudest = 0;
      for (let start = 0; start < buffer.length; start += frameSize) {
        const end = Math.min(start + frameSize, buffer.length);
        let energy = 0;
        for (const samples of channels) {
          for (let i = start; i < end; i++) energy += samples[i] ** 2;
        }
        const count = (end - start) * channels.length;
        loudest = Math.max(loudest, energy / count);
        frames.push({energy, count});
      }
      // Ignore silence and quiet tails so they don't inflate the gain of short lines.
      const gate = Math.max(10 ** (-55 / 10), loudest * 10 ** (-18 / 10));
      let energy = 0, count = 0;
      for (const frame of frames) {
        if (frame.energy / frame.count < gate) continue;
        energy += frame.energy;
        count += frame.count;
      }
      if (!count) return blob;
      const scale = Math.min(8, 10 ** (-17 / 20) / Math.sqrt(energy / count));

      // PCM keeps the gain baked in for both first play and replay.
      const data = new ArrayBuffer(44 + buffer.length * channels.length * 2);
      const wav = new DataView(data);
      const header = (offset, text) => {
        for (let i = 0; i < text.length; i++) wav.setUint8(offset + i, text.charCodeAt(i));
      };
      header(0, 'RIFF'); wav.setUint32(4, data.byteLength - 8, true);
      header(8, 'WAVEfmt '); wav.setUint32(16, 16, true);
      wav.setUint16(20, 1, true); wav.setUint16(22, channels.length, true);
      wav.setUint32(24, buffer.sampleRate, true);
      wav.setUint32(28, buffer.sampleRate * channels.length * 2, true);
      wav.setUint16(32, channels.length * 2, true); wav.setUint16(34, 16, true);
      header(36, 'data'); wav.setUint32(40, data.byteLength - 44, true);
      let offset = 44;
      for (let i = 0; i < buffer.length; i++) {
        for (const samples of channels) {
          const sample = samples[i] * scale, peak = Math.abs(sample);
          // Leave peak headroom for the music without reducing the gain of the whole line.
          const limited = peak > 0.57
            ? Math.sign(sample) * (0.57 + 0.15 * Math.tanh((peak - 0.57) / 0.15))
            : sample;
          wav.setInt16(offset, Math.round(limited * 32767), true);
          offset += 2;
        }
      }
      return new Blob([data], {type:'audio/wav'});
    } catch {
      return blob;
    }
  }
  window.BossChat = {registerMusic, setMusicMuted, mount({form, input, user, boss, context, fallback, voiceToggle}) {
    const tools = form.parentElement.querySelector('.boss-controls') || document.querySelector('#studioDrawer .boss-controls');
    const status=tools.querySelector('[role=status]'), toggle=voiceToggle || tools.querySelector('input'), replay=tools.querySelector('button');
    const send=form.querySelector('button'), history=[];
    let pending=false, generation=0, audio=null, audioUrl='';
    ArenaAudio.subscribe(() => {if(audio) ArenaAudio.setMediaVolume(audio, ArenaAudio.volume('effects'));});
    try {toggle.checked=localStorage.getItem('arena-boss-voice')!=='off';} catch {}
    const baseline = value => {status.textContent=value;};
    function resetAudio() {
      generation++;
      if(audio) {setVoicePlaying(audio, false); audio.pause(); ArenaAudio.releaseMedia(audio); audio=null;}
      if(audioUrl) {URL.revokeObjectURL(audioUrl); audioUrl='';}
      replay.hidden=true;
    }
    async function post(path,payload) {
      const headers={'Content-Type':'application/json'};
      try{const session=JSON.parse(sessionStorage.getItem('arenaRoomSession')||'null');if(session?.code&&session?.token){headers['X-Arena-Room']=session.code;headers['X-Arena-Session']=session.token;}}catch{}
      const response=await fetch('/api/boss/'+path,{method:'POST',headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(22000)});
      if (!response.ok) {
        const body=await response.json().catch(()=>({}));
        throw Error(body.error || 'chat_unavailable');
      }
      return response;
    }
    const serverName=['127.0.0.1','localhost','[::1]'].includes(location.hostname)?'PC 서버':'배포 서버';
    const missingChatKey=serverName+'에 OpenAI 키 설정 필요';
    let serverState=null;
    function voiceHint(){
      if(!serverState) return '음성 설정 확인';
      return serverState.voiceKey?'개나리 목소리 준비':'ElevenLabs 키 설정 필요';
    }
    function showReady(){
      if(!serverState)return;
      const voiceReady=serverState.voice || (serverState.voiceKey && currentVoice());
      const voiceStatus=!toggle.checked?'음성 꺼짐':voiceReady?'음성 준비':voiceHint();
      baseline((serverState.chat?'개나리 채팅 준비':'로컬 대사 · '+missingChatKey)+' · '+voiceStatus);
    }
    const currentVoice=()=> 'mDxkcO3nsRCNeB4si9qg';
    fetch('/api/boss/status',{cache:'no-store'}).then(r=>r.json()).then(state=>{
      serverState=state;
      if (!pending && !history.length) showReady();
    }).catch(()=>{if(!pending && !history.length) baseline('로컬 대사 · 서버 연결 필요');});
    replay.onclick=()=>{if(audio){audio.currentTime=0;audio.play().catch(()=>baseline('음성 재생을 허용해 주세요'));}};
    toggle.onchange=()=>{
      try {localStorage.setItem('arena-boss-voice',toggle.checked?'on':'off');} catch {}
      if(!toggle.checked) resetAudio();
      showReady();
    };
    const eventAudio=new Map();
    let preparingVoice=-1;
    async function speak(reply,ticket,version,isCurrent,clip) {
      preparingVoice=version;
      try {
        if (!clip) {
          const voiceId=currentVoice(),cacheKey=JSON.stringify([voiceId,reply]);
          let blob=ticket?null:eventAudio.get(cacheKey);
          if(!blob){
            const response=await post(ticket?'voice':'voice-event',{reply,...ticket,voiceId});
            if(response.status===204){if(generation===version)showReady();return;}
            if(generation!==version || !toggle.checked) return;
            blob=await normalizeVoice(await response.blob());
            if(!ticket){
              if(eventAudio.size>=16)eventAudio.delete(eventAudio.keys().next().value);
              eventAudio.set(cacheKey,blob);
            }
          }
          if (generation!==version || !toggle.checked) return;
          if (isCurrent && !isCurrent()) {showReady();return;}
          audioUrl=URL.createObjectURL(blob);
        }
        audio=new Audio(clip || audioUrl);
        const voice=audio;
        ArenaAudio.setMediaVolume(voice, ArenaAudio.volume('effects'));
        voice.addEventListener('playing', () => {
          if(audio===voice && !voice.paused && !voice.ended) setVoicePlaying(voice, true);
        });
        for (const event of ['waiting','pause','ended','error']) {
          voice.addEventListener(event, () => setVoicePlaying(voice, false));
        }
        replay.hidden=false;
        await audio.play();
        if(generation===version) baseline('개나리 음성 연결됨');
      } catch(error) {
        if(generation===version) baseline(audio?'다시 듣기를 눌러서 음성 재생':errors[error.message]||'개나리 음성 재생 실패');
      } finally {
        if(preparingVoice===version) preparingVoice=-1;
      }
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      const message=input.value.trim();
      if (!message || pending) return;
      resetAudio();
      const version=generation;
      user(message); input.value=''; pending=true;send.disabled=true; baseline('개나리가 답하는 중…');
      try {
        const response=await post('chat',{message,history,context:context(),voice:toggle.checked,voiceId:currentVoice()});
        const {reply,ticket}=await response.json();
        if (typeof reply!=='string' || !reply.trim()) throw Error('chat_unavailable');
        boss(reply);
        history.push({role:'user',content:message},{role:'assistant',content:reply});history.splice(0,Math.max(0,history.length-6));
        baseline(toggle.checked?(ticket?'음성 준비 중…':'채팅 연결됨 · '+voiceHint()):'채팅 연결됨');
        if(ticket && toggle.checked && version===generation) void speak(reply,ticket,version);
      } catch(error) {
        boss('〔로컬 대사〕 '+fallback());
        baseline('로컬 대사 · '+(error.message==='chat_setup'?missingChatKey:(errors[error.message]||'서버 연결 필요')));
      } finally {pending=false;send.disabled=false;}
    };
    window.addEventListener('pagehide',resetAudio);
    return function announceGameLine(text,isCurrent,onlyWhenQuiet=false,ticket=null,clip=null){
      if(!toggle.checked || tools.querySelector('dialog[open]'))return;
      if(onlyWhenQuiet && (pending || preparingVoice===generation || (audio && !audio.paused && !audio.ended)))return;
      if(!clip && serverState && (!serverState.voiceKey || !(currentVoice() || serverState.voice))){showReady();return;}
      if(isCurrent && !isCurrent())return;
      resetAudio();
      const version=generation;
      baseline('개나리 음성 준비 중…');
      void speak(text,ticket,version,isCurrent,clip);
      return ()=>{if(generation===version)resetAudio();};
    };
  }};
})();

