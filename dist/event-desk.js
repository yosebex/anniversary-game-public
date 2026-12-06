(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const games = {word:'끝말잇기',fps:'FPS',tetris:'블록 배틀',rhythm:'리듬게임',racing:'레이싱'};
  const team = side => ({ai:'AI 팀',viewers:'시청자 팀',draw:'무승부'})[side] || '미등록';
  const fmt = new Intl.NumberFormat('ko-KR', {maximumFractionDigits:0});
  const when = value => value ? new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '—';
  function el(tag, label, cls) {
    const node = document.createElement(tag);
    if (label != null) node.textContent = label;
    if (cls) node.className = cls;
    return node;
  }
  function btn(label, run, cls) {
    const node = el('button',label,cls);
    node.type='button'; node.onclick=run;
    return node;
  }
  function label(text, field, cls) {
    const node=el('label',text,cls); field.setAttribute('aria-label',text); node.append(field); return node;
  }
  function input(max, type='text') {
    const node=el('input');node.type=type;node.maxLength=max;node.required=true;return node;
  }
  function teamSelect() {
    const field=el('select');
    for(const side of ['viewers','ai']) field.append(new Option(team(side),side));
    return field;
  }
  function note(text) {return el('p',text,'ed-note');}
  const dialog=el('dialog',null,'event-desk'),head=el('header'),title=el('h2'),tabs=el('nav',null,'ed-tabs');
  title.id='arenaEventTitle';dialog.id='arenaEventDesk';dialog.setAttribute('aria-labelledby',title.id);tabs.setAttribute('aria-label','행사 메뉴');
  const message=el('p',null,'ed-message'),body=el('section',null,'ed-body');
  message.setAttribute('role','status');head.append(title,btn('닫기',()=>dialog.close()));dialog.append(head,tabs,message,body);
  document.body.append(dialog);
  let room=null,session=null,view=null,active='',hostRequested=false,busy=false,cycle=0,refreshing=false,passkey=null;
  let updateSection=null,signature='',versionAt=0;
  let manualRequest=null,manualCode=null;
  let archived=null,nextLedgerRead=0,readingLedger=false;
  function rememberLedger(event) {
    archived={code:session?.code,playerId:session?.playerId,me:event.isHost?null:event.me,rows:event.ranking??[]};
    nextLedgerRead=Date.now()+12000;
  }
  function contribution(local) {
    if(!session||room?.eventMode!=='official')return local;
    if(!document.hidden&&!readingLedger&&Date.now()>=nextLedgerRead) {
      const owner=session;
      readingLedger=true;nextLedgerRead=Date.now()+12000;
      request('view').then(data=>{
        if(session===owner&&data.event)rememberLedger(data.event);
      }).catch(()=>{}).finally(()=>{readingLedger=false;});
    }
    if(!archived||archived.code!==session.code||archived.playerId!==session.playerId)return {rows:[],me:null};
    return {me:archived.me,rows:archived.rows.map(p=>p.id===archived.me?.id?{...p,id:session.playerId}:p)};
  }
  async function request(action, payload={}) {
    const resp=await fetch('/api/room/event',{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({...(session?{code:session.code,token:session.token}:{}),...payload,action})});
    const data=await resp.json();
    if(!resp.ok) {
      if(data.banned&&session) banned(data);
      throw Error(data.error||'요청을 처리하지 못했습니다. 다시 시도해 주세요.');
    }
    return data;
  }
  function setRoom(next,owner) {
    if(session?.code!==owner?.code||session?.playerId!==owner?.playerId||room?.eventMode!==next?.eventMode) {
      archived=null;nextLedgerRead=0;
    }
    room=next;session=owner;
    const host=!!next&&(next.hostId===owner?.playerId||next.players?.some(p=>p.id===owner?.playerId&&p.host));
    const name=host?'행사 운영':'행사 기록';
    for(const id of ['eventRoomButton','eventMobileButton','eventBoardButton','eventFpsButton']) {
      const trigger=$(id);
      if(!trigger)continue;
      if(trigger.hidden===!!next)trigger.hidden=!next;
      if(trigger.textContent!==name)trigger.textContent=name;
      trigger.onclick=()=>open(host?'people':'prediction',host);
    }
    if($('eventRoomMode')) {
      const mode=next?.eventMode==='official'?'공식 경기':'연습 경기';
      $('eventRoomMode').hidden=!host;
      if($('eventRoomMode').textContent!==mode)$('eventRoomMode').textContent=mode;
      $('eventRoomMode').onclick=()=>open('sports',true);
    }
    if(dialog.open&&view) updateVisible();
  }
  let evicting=false;
  function banned(response) {
    if(!response?.banned||evicting)return false;
    evicting=true;
    try {sessionStorage.removeItem('arenaRoomSession');sessionStorage.setItem('arenaEventExit',response.error||'행사에서 강제퇴장되었습니다.');} catch {}
    window.dispatchEvent(new Event('arena:event-banned'));
    location.replace('lobby.html');
    return true;
  }
  async function refresh(ticket=cycle) {
    if(refreshing||busy)return;
    refreshing=true;
    try{const data=await request('view');if(dialog.open&&ticket===cycle&&!busy)receive(data);}
    catch(err){if(dialog.open&&ticket===cycle)message.textContent=err.message;}
    finally{refreshing=false;}
  }
  function receive(data) {
    if(!data.event)return;
    view=data.event;versionAt=performance.now();
    if(session&&room?.eventMode==='official')rememberLedger(view);
    if(room&&data.eventMode)room={...room,eventMode:data.eventMode};
    if(view.isHost&&active==='auth')activate('people');
    else updateVisible();
  }
  async function perform(action,payload,success,after) {
    if(busy)return;
    busy=true;const ticket=++cycle;
    body.inert=true;tabs.inert=true;
    try{
      const data=await request(action,payload);
      if(!dialog.open||ticket!==cycle)return;
      if(data.claimCode)manualCode={code:data.claimCode,name:payload.name};
      message.textContent=success||'저장했습니다.';
      if(data.event)receive(data);
      else receive(await request('view'));
      after?.(data);
    }catch(err){if(dialog.open&&ticket===cycle)message.textContent=err.message;}
    finally{busy=false;body.inert=false;tabs.inert=false;}
  }
  function activate(tab) {
    active=tab;signature='';updateSection=null;body.replaceChildren();body.scrollTop=0;
    updateVisible();
  }
  function updateVisible() {
    if(!view||!dialog.open)return;
    const host=!!view.isHost&&hostRequested;
    const auth=hostRequested&&!view.isHost;
    const choices=auth?[]:host?[['people','출전 명부'],['prediction','승부 예측'],['award','시상'],['sports','경기 관리']]:[['prediction','내 기록 · 예측'],['award','시상']];
    title.textContent=auth?'김요망 인증':host?'행사 운영':'4주년 행사 기록';
    let selected=auth?'auth':choices.some(([id])=>id===active)?active:choices[0][0];
    if(!updateSection||selected!==active) {
      active=selected;
      tabs.replaceChildren(...choices.map(([id,text])=>{
        const b=btn(text,()=>{message.textContent='';activate(id);});
        b.setAttribute('aria-pressed',String(id===active));return b;
      }));
      tabs.hidden=auth;body.replaceChildren();signature='';
      updateSection=({auth:authSection,people:peopleSection,prediction:()=>predictionSection(host),award:()=>awardSection(host),sports:sportsSection})[active]();
    }
    const roster=occupants();
    const nextSignature=JSON.stringify([view,room?.eventMode,room?.code,room?.phase,roster.map(p=>[p.eventId,p.name,p.inLobby]),manualCode]);
    if(nextSignature===signature)return;
    signature=nextSignature;updateSection();
  }
  function occupants(){
    return room?.eventOccupants??[...(room?.players||[]),...(room?.fpsSpectators||[])].filter(p=>!p.host&&!p.bot);
  }
  async function open(tab,host=false) {
    if(document.pointerLockElement)document.exitPointerLock?.();
    window.dispatchEvent(new Event('blur'));
    const ticket=++cycle;active=tab;hostRequested=host;updateSection=null;signature='';view=null;
    message.textContent='';title.textContent=host?'행사 운영':'4주년 행사 기록';
    tabs.replaceChildren();body.replaceChildren(el('p','행사 기록을 불러오고 있습니다.','ed-intro'));
    if(!dialog.open)dialog.showModal();
    try{const data=await request('view');if(ticket===cycle&&dialog.open)receive(data);}
    catch(err){if(ticket===cycle&&dialog.open){message.textContent=err.message;body.replaceChildren(btn('다시 불러오기',()=>open(tab,host)));}}
  }
  dialog.addEventListener('close',()=>{++cycle;view=null;manualCode=null;manualRequest=null;body.replaceChildren();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&dialog.open)void refresh();});
  setInterval(()=>{if(dialog.open&&!document.hidden&&!dialog.querySelector('dialog[open]'))void refresh();},3000);
  function authSection(){
    const secret=input(200,'password');secret.autocomplete='off';
    const form=el('form',null,'ed-inline'),submit=el('button','인증하기','ed-primary');submit.type='submit';
    form.append(label('진행자 인증키',secret,'ed-name'),submit);
    form.onsubmit=e=>{e.preventDefault();const value=secret.value;secret.value='';void perform('view',{hostSecret:value},'인증했습니다.');};
    const usePasskey=btn('패스키로 인증',async()=>{
      try{if(!passkey)throw Error('이 브라우저에서 패스키를 사용할 수 없습니다.');
        const proof=await passkey();await perform('view',proof,'인증했습니다.');
      }catch(err){message.textContent=err.message;}
    });
    body.append(el('p','방을 닫은 뒤에도 인증하면 행사 전체 기록을 확인할 수 있습니다.','ed-intro'),form,usePasskey);
    return ()=>{};
  }
  function showConfirm({title:heading,detail,reason=false,extra,accept='확인',run}) {
    const box=el('dialog',null,'ed-confirm'),actions=el('div',null,'ed-actions');
    const form=el('form'),cancel=btn('취소',()=>box.close());
    const field=input(120);field.required=reason;
    const submit=el('button',accept,'ed-primary');submit.type='submit';
    actions.append(cancel,submit);form.append(el('h3',heading),el('p',detail));
    if(reason)form.append(label('운영 기록에 남길 사유',field));
    if(extra)form.append(extra);
    form.append(actions);box.append(form);dialog.append(box);cancel.autofocus=true;
    box.setAttribute('aria-label',heading);box.addEventListener('close',()=>box.remove(),{once:true});
    form.onsubmit=e=>{e.preventDefault();if(reason&&!field.value.trim()){field.focus();return;}box.close();run(field.value.trim());};
    box.showModal();
  }
  function peopleSection(){
    const list=el('div'),filter=el('input');filter.type='search';filter.placeholder='닉네임 검색';filter.setAttribute('aria-label','참가자 닉네임 검색');
    body.append(el('p','공식 경기에 출전한 시청자는 방을 나가도 순위에 남습니다.','ed-intro'),filter,list);
    function render(){
      const connected=new Map(occupants().map(p=>[p.eventId??p.id,p]));
      const people=new Map((view.people||[]).map(p=>[p.id,p]));
      for(const [id,p] of connected)if(!people.has(id))people.set(id,{id,name:p.name});
      const rows=[...people.values()].filter(p=>p.name?.includes(filter.value.trim())).sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity)||(a.firstPlayedAt??Infinity)-(b.firstPlayedAt??Infinity)||String(a.name).localeCompare(String(b.name),'ko'));
      list.replaceChildren(...rows.map(p=>{
        const row=el('div',null,'ed-person'),info=el('div'),buttons=el('div',null,'ed-actions');
        const rank=p.rank?p.rank+'위 · ':'';
        info.append(el('strong',rank+p.name),el('span',(p.firstPlayedAt?fmt.format(p.points??0)+'점 · '+p.rounds+'라운드 · 첫 출전 '+when(p.firstPlayedAt):'공식 출전 전')+' · '+(p.banned?'차단 중':connected.has(p.id)?'현재 방에 있음':'현재 방 명단에 없음')+(p.disqualified?' · 시상 제외':''),'ed-sub'));
        const action=(kind,label,extra,reason,destructive=false)=>btn(label,()=>showConfirm({title:p.name+' · '+label,detail:extra,reason,accept:label,run:why=>perform(kind,{id:p.id,name:p.name,reason:why},p.name+' 님의 설정을 변경했습니다.')}),destructive?'ed-danger':undefined);
        if(p.banned)buttons.append(action('unban','차단 해제','같은 브라우저로 다시 입장할 수 있습니다.',false));
        else buttons.append(action('ban','강제퇴장','게임·관전·채팅 연결을 끊고 재입장을 차단합니다. 기존 출전 기록과 수상 자격은 유지됩니다.',false,true));
        if(p.disqualified)buttons.append(action('restorePrize','시상 자격 복구','이 참가자를 시상 집계에 다시 포함합니다.',true));
        else buttons.append(action('disqualify','시상 제외','이 참가자를 시상 집계에서 제외합니다. 출전 기록은 보존됩니다.',true));
        row.append(info,buttons);return row;
      }));
      if(!rows.length)list.append(el('p','표시할 참가자가 없습니다.','ed-intro'));
    }
    filter.oninput=render;return render;
  }
  function predictionSection(host) {
    const info=el('section'),field=input(32);field.autocomplete='nickname';field.value=($('nickname')?.value||'').trim();
    const side=teamSelect(),form=el('form',null,'ed-inline'),submit=el('button',host?'수기로 등록':'예측 저장','ed-primary');
    submit.type='submit';form.append(label('치지직 닉네임',field,'ed-name'),label('예측한 승리 팀',side),submit);
    const summary=el('p',null,'ed-muted'),codeLine=el('div'),registration=el('section',null,'ed-group');
    registration.append(el('h3',host?'수기 예측 등록':'승부 예측 등록'),summary,form,codeLine);
    const claim=el('form',null,'ed-inline'),code=input(100);code.autocomplete='off';code.spellcheck=false;
    const claimButton=el('button','이 브라우저에 연결');claimButton.type='submit';
    claim.append(label('요망에게 받은 연결 코드',code,'ed-name'),claimButton);
    const details=el('details');details.append(el('summary','수기 등록한 예측 연결하기'),el('p','요망이 대신 등록한 예측을 이 브라우저의 기록에 연결합니다.'),claim);
    const checklist=el('section',null,'ed-group');body.append(info,registration,host?checklist:details);
    const linking=el('section',null,'ed-group'),linkForm=el('form',null,'ed-inline'),manualPick=el('select'),personPick=el('select');
    const submitLink=el('button','두 기록 연결','ed-primary');
    if(host){
      submitLink.type='submit';manualPick.required=true;personPick.required=true;
      linkForm.append(label('미연결 수기 예측',manualPick),label('확인한 참가자',personPick),submitLink);
      linking.append(el('h3','참가자와 수기 예측 연결'),el('p','본인임을 확인한 참가자를 선택해 주세요. 같은 닉네임은 참가 식별번호로 구분할 수 있습니다.','ed-muted'),linkForm);
      body.insertBefore(linking,checklist);
      linkForm.onsubmit=e=>{
        e.preventDefault();
        const manualId=manualPick.value,id=personPick.value;
        if(!id||!manualId)return;
        const from=manualPick.selectedOptions[0].text, to=personPick.selectedOptions[0].text;
        showConfirm({title:'수기 예측을 연결할까요?',detail:from+' 예측을 '+to+' 님에게 연결합니다. 이미 출전하셨다면 시청자 팀 예측으로 집계됩니다.',accept:'기록 연결',
          run:()=>perform('linkPrediction',{manualId,id},'참가자와 수기 예측을 연결했습니다.')});
      };
    }
    function options(field,choices) {
      const optionsKey=JSON.stringify(choices);
      if(field.dataset.optionsKey===optionsKey)return;
      field.dataset.optionsKey=optionsKey;
      const previous=field.value;
      field.replaceChildren(new Option(choices.length?'선택해 주세요':'대상이 없습니다',''),...choices.map(([id,title])=>new Option(title,id)));
      if(choices.some(([id])=>id===previous))field.value=previous;
      field.disabled=!choices.length;
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const name=field.value.trim();if(!name){field.focus();return;}
      const data={name,team:side.value};
      if(host) {
        const key=JSON.stringify(data);
        if(manualRequest?.key!==key)manualRequest={key,id:crypto.randomUUID()};
        data.requestId=manualRequest.id;
      }
      void perform(host?'manual':'predict',data,host?'수기로 등록했습니다. 연결 코드를 당사자에게 전달해 주세요.':'승부 예측을 저장했습니다.',()=>{
        if(host){manualRequest=null;field.value='';}
      });
    };
    claim.onsubmit=e=>{e.preventDefault();void perform('claim',{claimCode:code.value.trim()},'수기 예측을 연결했습니다.',()=>{code.value='';details.open=false;});};
    let filled=false;
    return ()=>{
      const me=view.me;
      if(!host&&!filled&&me){if(me.name)field.value=me.name;if(me.prediction)side.value=me.prediction;filled=true;}
      info.replaceChildren();
      if(!host&&me) {
        if(me.banned)info.append(note('행사 재입장이 차단되었습니다.'));
        if(me.firstPlayedAt)info.append(el('h3','내 누적 기여도'),note((me.rank?me.rank+'위 · ':'')+fmt.format(me.points??0)+'점 · '+me.rounds+'라운드 출전'));
        if(me.prediction)info.append(el('h3','내 승부 예측'),note(team(me.prediction)+(me.predictionEligible===false?' · 예측상 지급 대상에서 제외됩니다.':'')));
        if(me.joined)info.append(el('p','내 참가 식별번호　'+me.id.slice(-8).toUpperCase(),'ed-muted'));
      }
      const closed=view.predictionClosedAt!=null||view.phase!=='open';
      const locked=!host&&Boolean(me?.firstPlayedAt);
      summary.textContent=locked?'공식 경기에 출전하셔서 시청자 팀으로 등록되었습니다.':closed?'공식 경기 시작과 함께 예측 등록이 마감되었습니다.':host?'예측 공간에 접속하기 어려운 시청자를 대신해 등록합니다.':'첫 공식 경기 시작 전까지 등록하거나 변경할 수 있습니다. 공식 경기에 출전하면 시청자 팀으로 전환됩니다.';
      form.hidden=closed||locked||(!host&&!!me?.banned);
      codeLine.replaceChildren();
      if(host&&manualCode)codeLine.append(note(manualCode.name+' 님 연결 코드　'+manualCode.code));
      if(host) {
        const entries=(view.people||[]).filter(p=>p.prediction);
        const offline=entries.filter(p=>p.hasClaim&&p.id.startsWith('manual:')&&!p.banned);
        const joined=(view.people||[]).filter(p=>p.joined&&!p.banned);
        options(manualPick,offline.map(p=>[p.id,p.name+' · '+team(p.prediction)+' · '+p.id.slice(-8).toUpperCase()]));
        options(personPick,joined.map(p=>[p.id,p.name+' · '+p.id.slice(-8).toUpperCase()]));
        submitLink.disabled=!joined.length||!offline.length;
        checklist.replaceChildren(el('h3','등록된 예측 · '+entries.length+'명'));
        if(!entries.length)checklist.append(el('p','아직 등록된 예측이 없습니다.'));
        for(const p of entries)checklist.append(el('p',p.name+' · '+team(p.prediction)+(p.predictionEligible===false?' · 지급 제외':'')));
      }
    };
  }
  function externalTetrisResult(result) {
    const heading='블록 배틀 외부 경기 · 시청자 팀 '+result.wins.viewers+'승 · AI 팀 '+result.wins.ai+'승';
    if(!view.isHost&&!result.standings?.length)return el('p',heading);
    const details=el('details');
    details.append(el('summary',heading));
    if(view.isHost&&result.rounds?.length)details.append(el('p','최종 생존자　'+result.rounds.map((round,i)=>(i+1)+'R '+round[0].name).join(' · '),'ed-muted'));
    const scores=el('ol',null,'ed-list');
    for(const p of result.standings??[])scores.append(el('li',p.name+(p.team==='ai'?' (AI 팀 대표)':'')+'　'+p.points+'점 · '+p.ko+' KO · 보낸 줄 '+p.sent+' · 받은 줄 '+p.received));
    if(scores.children.length)details.append(scores);
    return details;
  }
  function awardSection(host) {
    const summary=el('div'),external=el('div'),awards=el('section'),races=el('section',null,'ed-group');body.append(summary,external,awards,races);
    let externalSeries;
    async function watch(id) {
      try{
        const fresh=await request('view');receive(fresh);
        const race=view.marbles?.find(a=>a.matchId===id);
        if(!race)throw Error('추첨 기록을 찾을 수 없습니다.');
        const {openMarbleRace}=await import('./marble-race.mjs');
        openMarbleRace(race,{snapshotAgeMs:performance.now()-versionAt,refreshAward:async()=>{
          const latest=await request('view');
          return latest.event?.marbles?.find(award=>award.matchId===id)??null;
        }});
      }catch(err){message.textContent=err.message;}
    }
    return ()=>{
      summary.replaceChildren(el('h3',view.phase==='finished'?'행사 최종 결과':'행사 진행 상황'));
      const scheduledGames=Object.entries(games).filter(([game])=>!view.sports?.[game]?.excluded);
      if(scheduledGames.length)summary.append(el('p','경기 순서　'+scheduledGames.map(([,name])=>name).join(' → ')));
      if(view.winner)summary.append(note(view.winner==='draw'?'종합 무승부':team(view.winner)+' 종합 승리'));
      else summary.append(el('p','공식 종목 결과가 집계되면 종합 승패를 표시합니다.','ed-muted'));
      if(view.wins)summary.append(el('p','종목 승수　AI 팀 '+(view.wins.ai??0)+' · 시청자 팀 '+(view.wins.viewers??0)));
      if(Object.keys(view.sports||{}).length)summary.append(el('p','종목 승수가 같으면 각 종목의 두 팀 점유율을 같은 비중으로 합산합니다.','ed-muted'));
      if(externalSeries!==view.externalTetris?.seriesId){
        externalSeries=view.externalTetris?.seriesId;
        external.replaceChildren(...(externalSeries?[externalTetrisResult(view.externalTetris)]:[]));
      }
      awards.replaceChildren(el('h3',host?'시상 명단':'내 시상 기록'));
      if(view.phase!=='finished')awards.append(el('p','순위상·참가상·승부 예측상은 모든 공식 종목 종료 후 확정됩니다.','ed-muted'));
      const list=el('ul',null,'ed-list');
      for(const [key,label] of [['rank','순위상'],['attendance','참가상'],['prediction','승부 예측상']]) {
        for(const p of view.awards?.[key]||[])list.append(el('li',p.name+' · '+(key==='rank'?p.prize+'등상':label)));
      }
      awards.append(list.children.length?list:el('p','표시할 수상 기록이 없습니다.'));
      races.replaceChildren(el('h3','인류의 반격상'));
      if(!view.marbles?.length)races.append(el('p','종목이 끝나면 후보와 추첨 결과가 표시됩니다.'));
      for(const a of view.marbles||[]) {
        const row=el('div',null,'ed-sport'),info=el('div');
        const labels={pending:'추첨 대기',racing:'구슬 레이스 진행 중',finished:'추첨 완료',awarded:'시상 확정'};
        info.append(el('strong',games[a.game]||a.game),el('span','후보 '+a.candidateCount+'명 · '+(labels[a.phase]||''),'ed-sub'));
        if(a.candidates?.length)info.append(el('span','후보　'+a.candidates.map(p=>p.name).join(' · '),'ed-sub'));
        if(a.winners?.length)info.append(el('span','수상　'+a.winners.map(p=>p.name).join(' · '),'ed-sub'));
        row.append(info);
        if(a.phase==='pending'&&host)row.append(btn('구슬 레이스 시작',()=>perform('startDraw',{matchId:a.matchId},'추첨을 시작했습니다.',()=>watch(a.matchId)),'ed-primary'));
        if(a.phase==='racing'||a.phase==='finished')row.append(btn(a.phase==='racing'?'레이스 보기':'다시 보기',()=>watch(a.matchId)));
        races.append(row);
      }
    };
  }
  function confirmExternalTetris(expectedSeriesId) {
    const mapping=el('details'),fields=[];
    mapping.append(el('summary','참가자 직접 연결'),el('p','닉네임이 다르거나 같은 이름이 여러 명이면 본인이 알려 준 참가 식별번호를 확인해 선택해 주세요.','ed-muted'));
    const people=(view.people||[]).filter(p=>p.joined&&!p.banned).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
    for(const name of view.externalTetrisNames){
      const pick=el('select');
      pick.append(new Option('닉네임으로 자동 연결',''),...people.map(p=>new Option(p.name+' · '+p.id.slice(-8).toUpperCase(),p.id)));
      mapping.append(label(name,pick));fields.push([name,pick]);
    }
    showConfirm({title:'외부 블록 배틀 5라운드를 공식 기록으로 반영할까요?',
      detail:'시청자 팀 4승, AI 팀 1승을 기록합니다. 기존 사이트 블록 배틀 경기는 무효 처리하고 외부 경기의 출전, 기여도와 반격상을 반영합니다.',
      extra:mapping,accept:'공식 기록 반영',run:()=>{
        const playerIds=Object.fromEntries(fields.filter(([,pick])=>pick.value).map(([name,pick])=>[name,pick.value]));
        void perform('importExternalTetris',{expectedSeriesId,playerIds},'외부 블록 배틀 5라운드를 공식 기록으로 반영했습니다.');
      }});
  }
  function sportsSection(){
    const intro=el('div'),list=el('section',null,'ed-group'),history=el('details'),log=el('ul',null,'ed-list');
    history.append(el('summary','운영 변경 기록'),log);body.append(intro,list,history);
    return ()=>{
      intro.replaceChildren(el('h3','현재 방의 경기 방식'));
      if(room&&room.hostId===session?.playerId) {
        const official=room.eventMode==='official',locked=room.phase!=='lobby'||room.matchInProgress;
        const change=btn(official?'연습 경기로 변경':'공식 경기로 변경',()=>showConfirm({
          title:official?'연습 경기로 바꿀까요?':'공식 경기로 바꿀까요?',
          detail:official?'이후 연습 경기의 결과는 행사 기록에 합산되지 않습니다.':'이 방에서 공식 경기를 시작하면 시청자 출전과 시상 점수가 기록되고 승부 예측 등록이 마감됩니다.',
          accept:'경기 방식 변경',run:()=>perform('mode',{mode:official?'practice':'official'},'경기 방식을 변경했습니다.')
        }));change.disabled=locked;
        intro.append(el('p',room.code+' · '+(official?'공식 경기':'연습 경기')),change);
        if(locked)intro.append(el('p','경기가 종료된 뒤 대기실에서 변경할 수 있습니다.','ed-muted'));
      }else intro.append(el('p','대기실을 만든 뒤 이 메뉴에서 공식 경기로 변경할 수 있습니다.','ed-muted'));
      list.replaceChildren(el('h3','종목별 공식 결과'),el('p','종목 승수가 같은 경우 각 종목의 두 팀 점유율을 합산합니다.','ed-muted'));
      for(const [game,name] of Object.entries(games)) {
        const sport=view.sports?.[game]||{},row=el('div',null,'ed-sport'),info=el('div'),actions=el('div',null,'ed-actions');
        const result=sport.excluded?'제외됨':sport.winner?(sport.winner==='draw'?'무승부':team(sport.winner)+' 승리'):sport.seriesId?'경기 진행 중':'시작 전';
        info.append(el('strong',name),el('span',result,'ed-sub'));
        if(game==='tetris'&&view.externalTetris){
          actions.append(btn('외부 경기 정산 보기',()=>{activate('award');const details=body.querySelector('details');if(details){details.open=true;details.scrollIntoView({block:'nearest'});}}));
        }else if(game==='tetris'&&view.externalTetrisNames?.length){
          actions.append(btn('외부 5라운드 반영',()=>confirmExternalTetris(sport.seriesId??null),'ed-primary'));
          if(view.externalTetrisIssue)info.append(el('span',view.externalTetrisIssue,'ed-sub'));
        }
        if(Number.isFinite(sport.aiShare)&&Number.isFinite(sport.viewerShare))info.append(el('span','점유율　AI 팀 '+(sport.aiShare*100).toFixed(1)+'% · 시청자 팀 '+(sport.viewerShare*100).toFixed(1)+'%','ed-sub'));
        const edit=(action,text,detail)=>btn(text,()=>showConfirm({title:name+' · '+text,detail,reason:true,accept:text,run:why=>perform(action,{game,seriesId:sport.seriesId,reason:why},'공식 종목 기록을 변경했습니다.')}),'ed-danger');
        if(sport.seriesId||sport.excluded)actions.append(edit('voidSport',sport.excluded?'종목 복구':'공식 기록 무효',sport.excluded?'다시 공식 경기를 진행할 수 있습니다.':'이 종목의 공식 기록과 추첨 결과를 무효로 하고 재경기를 허용합니다.'));
        if(!sport.excluded)actions.append(edit('excludeSport','종목 제외','이 종목의 공식 기록을 무효로 하고 종합 승패 집계에서 제외합니다.'));
        row.append(info,actions);list.append(row);
      }
      const labels={attend:'첫 공식 출전',clinch:'종합 승패 확정',reopen:'종합 승패 재집계',sealAward:'후보 확정',predict:'승부 예측',manual:'수기 등록',claim:'수기 예측 연결',linkPrediction:'운영자가 수기 예측 연결',ban:'강제퇴장',unban:'차단 해제',disqualify:'시상 제외',restorePrize:'시상 복구',excludeSport:'종목 제외',voidSeries:'공식 기록 무효',importExternalTetris:'외부 블록 배틀 5라운드 정산',startDraw:'추첨 시작',result:'공식 결과',mode:'방 경기 방식 변경'};
      log.replaceChildren(...(view.audit||[]).slice().reverse().map(a=>el('li',[when(a.at),labels[a.action]||'행사 기록',a.name,games[a.game],a.team?team(a.team):'',a.action==='attend'&&a.previousTeam==='ai'?'AI 팀 예측을 시청자 팀으로 전환':'',a.reason].filter(Boolean).join(' · '))));
      if(!log.children.length)log.append(el('li','표시할 변경 기록이 없습니다.'));
    };
  }
  $('eventPrediction')?.addEventListener('click',()=>open('prediction'));
  $('eventHostEntry')?.addEventListener('click',()=>open('people',true));
  window.addEventListener('arena:open-awards',()=>open('award',!!room&&room.hostId===session?.playerId));
  document.addEventListener('keydown',e=>{
    if(dialog.open&&!e.target.closest?.('input,textarea,select')&&e.code!=='Tab'&&e.code!=='Escape')e.stopPropagation();
  });
  try{
    const notice=sessionStorage.getItem('arenaEventExit');
    if(notice&&$('entryNotice')){$('entryNotice').textContent=notice;sessionStorage.removeItem('arenaEventExit');}
  }catch {}
  window.ArenaEvent={setRoom,banned,contribution,setPasskey:callback=>{passkey=callback;}};
})();
