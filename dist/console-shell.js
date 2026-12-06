(() => {
  const $ = selector => document.querySelector(selector);
  const games = [
    ['01','끝말잇기','index.html'], ['02','블록 배틀','tetris.html'], ['03','에임 쟁탈전','fps.html'],
    ['04','리듬게임','lab.html?game=rhythm'], ['05','스무고개','event.html?game=code'],
    ['06','영역 탈환전','event.html?game=territory'], ['07','보스 추격전','event.html?game=racing']
  ];
  const page = document.body.dataset.console;
  const rhythmRoom = document.body.dataset.rhythmRoom==='true';
  const index = {word:0,tetris:1,fps:2,rhythm:3,code:4,territory:5,racing:6}[page];
  const workshopPage=page==='characters';
  if (index === undefined && !workshopPage) return;
  function mount() {
    const [number,title] = workshopPage?['','캐릭터 작업대']:games[index];
    const shell = document.createElement('div');
    shell.className='studio';
    shell.innerHTML='<section class="play-surface" aria-label="게임"><div class="surface-bar"><button type="button" class="drawer-toggle" aria-label="메뉴 열기" aria-controls="studioDrawer" aria-haspopup="dialog"><i></i><i></i><i></i></button><b class="game-no"></b><h1></h1><div class="round-actions"></div></div><div class="play-content"></div></section><aside class="live-chat" aria-label="개나리 채팅"><div class="channel-name"><img src="nari-2026.png" alt=""><h2>개나리 채팅</h2></div></aside>';
    document.body.append(shell);
    $('.game-no').textContent=number; $('.surface-bar h1').textContent=title;
    const drawer=document.createElement('dialog');drawer.id='studioDrawer';drawer.setAttribute('aria-label','게임 메뉴');
    drawer.innerHTML='<div class="drawer-head"><h2>게임 메뉴</h2><button type="button" aria-label="메뉴 닫기">×</button></div><nav aria-label="종목 선택"></nav><p class="drawer-notice" role="status"></p><div class="drawer-sections"></div>';
    document.body.append(drawer);
    const actions=$('.round-actions'), content=$('.play-content'), chat=$('.live-chat');
    function move(parent,...selectors){for(const selector of selectors){const el=$(selector);if(el)parent.append(el);}}
    function section(label,...selectors){
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='drawer-group';summary.textContent=label;details.append(summary);drawer.querySelector('.drawer-sections').append(details);
      move(details,...selectors);return details;
    }
    const gameSection=section('경기 설정');
    function drawerAction(label,fn,parent=gameSection){
      const button=document.createElement('button');button.type='button';button.className='outline';button.textContent=label;button.onclick=fn;parent.append(button);return button;
    }
    const ids = {
      word:['#start','#abortMatch'], tetris:['#tStart','#tAbort'], fps:['#fpsStart','#fpsAbort'],
      rhythm:['#labStart','#labAbort']
    }[page] || ['#eventStart','#eventAbort'];
    const abort=$(ids[1]);
    for(const [n,name,url] of rhythmRoom?[]:games){
      const a=document.createElement('a');a.href=url;a.innerHTML='<b></b><span></span>';a.firstChild.textContent=n;a.lastChild.textContent=name;
      if(n===number)a.setAttribute('aria-current','page');
      a.onclick=e=>{if(abort && !abort.disabled){e.preventDefault();$('.drawer-notice').textContent='종목을 바꾸려면 경기를 먼저 종료해 주세요.';}};
      drawer.querySelector('nav').append(a);
    }
    const open=()=>{if(document.pointerLockElement)document.exitPointerLock();window.dispatchEvent(new Event('blur'));$('.drawer-notice').textContent='';drawer.showModal();};
    $('.drawer-toggle').onclick=open;
    drawer.querySelector('.drawer-head button').onclick=()=>drawer.close();
    drawer.onclick=e=>{if(e.target===drawer && e.clientX>drawer.getBoundingClientRect().right)drawer.close();};
    move(actions,ids[0],...(page==='word'?['#nextRound']:[]),ids[1]);
    const existingChat=$('.chat-log'), chatForm=$('.chat-entry'),voice=$('.boss-controls');
    if(existingChat)chat.append(existingChat);
    if(chatForm)chat.append(chatForm);
    if(voice){const voiceSection=section('개나리 음성','.boss-controls');voiceSection.hidden=true;}
    const soundSection=workshopPage||rhythmRoom?null:section('소리 설정');
    if(soundSection){
      const mixer=document.createElement('div');
      soundSection.append(mixer);
      ArenaAudio.mount(mixer);
    }
    if(workshopPage){
      shell.classList.add('workshop-surface');chat.remove();move(content,'.viewport');
      move(gameSection,'aside.controls','#resetView');gameSection.open=true;
    }else if(page==='word'){
      move(content,'.match-board','.arena');
      move(gameSection,'label[for="playerCount"]','#playerCount','#settingsOpen','#dictionaryOpen');
      section('도전자 · 경기 기록','.roster','#history','.dictionary-note','#aiVocabularyLabel');
      move(soundSection,'#wordMusicSettings');
      $('#settingsOpen').textContent='끝말잇기 규칙 설정';
      const download=$('#download');if(download)download.textContent='경기 기록 저장';
    }else if(page==='tetris'){
      move(content,'.t-match-bar','.t-boards','.t-touch');
      move(gameSection,'#tBotsOpen','#tDifficulty');
      const controls=document.createElement('div');
      controls.id='tetrisMusicSettings';
      controls.innerHTML='<button type="button" id="tetrisMusicPreview">블록 배틀 음악 미리 듣기</button><p id="tetrisMusicStatus" role="status"></p>';
      soundSection.append(controls);
      const music=new Audio('tetris-bgm.wav'),preview=$('#tetrisMusicPreview'),status=$('#tetrisMusicStatus');
      music.loop=true;
      BossChat.registerMusic(music);
      function stopMusic(){
        music.pause();music.currentTime=0;preview.textContent='블록 배틀 음악 미리 듣기';
      }
      function playMusic(){
        status.textContent='';
        music.play().catch(error=>{
          if(error.name==='AbortError')return;
          status.textContent='재생할 수 없습니다. 미리 듣기를 눌러 다시 시도해 주세요.';
          preview.textContent='블록 배틀 음악 미리 듣기';window.ArenaWaitingMusic?.setPreview(false);
        });
      }
      preview.addEventListener('click',()=>{
        if(!music.paused){stopMusic();window.ArenaWaitingMusic?.setPreview(false);return;}
        window.ArenaWaitingMusic?.setPreview(true);preview.textContent='재생 중지';playMusic();
      });
      $('#tStart').addEventListener('click',()=>{
        if(abort.disabled)return;
        window.ArenaWaitingMusic?.setActive(true);window.ArenaWaitingMusic?.setPreview(false);
        preview.textContent='재생 중지';playMusic();
      });
      let wasActive=!abort.disabled;
      new MutationObserver(()=>{
        const isActive=!abort.disabled;
        if(wasActive&&!isActive){stopMusic();window.ArenaWaitingMusic?.setPreview(false);}
        wasActive=isActive;
      }).observe(abort,{attributes:true,attributeFilter:['disabled']});
      section('아군 보드 · 경기 기록','#tAlliesPanel','.t-contributions','.t-attack-log','#tExport');
      section('조작과 규칙','.t-key-help','.t-rulebook');
    }else if(page==='fps'){
      move(content,'#fpsStage');move(gameSection,'.fps-options');
      section('조작과 소리','.fps-help');section('공헌 · 경기 기록','.fps-roster-panel','#fpsExport','.fps-rules');
      $('#fpsChatPanel').hidden=true;
    }else if(page==='rhythm'){
      const status=$('.lab-state'),time=$('#labTime'),frame=$('#labRhythmFrame');
      const meter=$('.lab-progress');
      status.classList.add('rhythm-match-status');
      content.append(status,frame);
      $('.rhythm-time-caption').append(time);
      time.classList.add('rhythm-clock');
      time.setAttribute('aria-label','남은 시간');
      time.setAttribute('role','timer');
      frame.hidden=false;
      meter.setAttribute('role','meter');
      meter.setAttribute('aria-label','곡의 남은 시간');
      move($('.rhythm-playfield'),'#labCanvasWrap');
      move($('#labPracticeTotals'),'.lab-scoreboard');
      $('.rhythm-time-track').append(meter);
      move(gameSection,'.lab-settings','#labRhythmTuning');
      section('조작 · 경기 기록','#labControlsHelp','.lab-contributions','#labExport','.lab-rule-panel');
      if(rhythmRoom){
        drawer.querySelector('h2').textContent='연주 설정';
        drawer.addEventListener('close',()=>$('#labCanvas').focus({preventScroll:true}));
      }
    }else{
      move(content,'#eventSurface');
      move(gameSection,'#eventSettings');
      section('조작과 규칙','#eventRules');section('순위 · 경기 기록','#eventResults','#eventExport');
    }
    if(!workshopPage&&!rhythmRoom){
      const controls=document.createElement('div');
      controls.id='waitingMusicSettings';
      controls.innerHTML='<button type="button" id="waitingMusicPlay">대기 음악 켜기</button><p id="waitingMusicStatus" role="status"></p>';
      soundSection.append(controls);
      const music=new Audio('waiting-bgm.wav'),play=$('#waitingMusicPlay'),status=$('#waitingMusicStatus');
      music.loop=true;
      BossChat.registerMusic(music);
      let active=false,preview=false,enabled=true;
      try {
        enabled=localStorage.getItem('waitingMusicEnabled')!=='false';
      }catch{}
      if(page==='rhythm')play.remove();
      function settings(){
        if(page==='rhythm')return;
        play.textContent=enabled?'대기 음악 끄기':'대기 음악 켜기';
        try{localStorage.setItem('waitingMusicEnabled',String(enabled));}catch{}
      }
      function sync(){
        if(!enabled||active||preview){music.pause();return;}
        if(!music.paused)return;
        music.play().then(()=>{status.textContent='';}).catch(error=>{
          if(error.name==='NotAllowedError')status.textContent='화면을 누르면 대기 음악이 재생됩니다.';
          else if(error.name!=='AbortError')status.textContent='대기 음악을 재생하지 못했습니다.';
        });
      }
      play.addEventListener('click',()=>{enabled=!enabled;settings();sync();});
      document.addEventListener('pointerdown',()=>queueMicrotask(sync));
      document.addEventListener('keydown',()=>queueMicrotask(sync));
      window.ArenaWaitingMusic={
        setActive(value){active=value;sync();},
        setPreview(value){preview=value;sync();}
      };
      if(page!=='word'&&abort){
        const update=()=>window.ArenaWaitingMusic.setActive(!abort.disabled);
        new MutationObserver(update).observe(abort,{attributes:true,attributeFilter:['disabled']});
        update();
      }
      settings();sync();
    }
    if(!rhythmRoom){
      const display=section('화면');
      drawerAction('전체 화면 전환',async()=>{drawer.close();try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{}},display);
      if(!workshopPage)drawerAction('캐릭터 작업대',()=>{if(abort&&!abort.disabled){$('.drawer-notice').textContent='경기를 먼저 종료해 주세요.';return;}location.href='characters.html';},display);
    }
    drawer.addEventListener('click',e=>{if(['settingsOpen','dictionaryOpen','tBotsOpen'].includes(e.target.id)&&document.querySelector('dialog[open]:not(#studioDrawer)'))drawer.close();});
    document.body.classList.add('studio-ready');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
