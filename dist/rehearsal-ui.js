(() => {
  'use strict';
  const localHost = host => host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
  if (!localHost(location.hostname)) return;

  const byId = id => document.getElementById(id);
  const title = role => role === 'host' ? '요망 리허설' : '시청자 리허설';
  const localUrl = address => {
    if (typeof address !== 'string' || !address) throw Error('리허설 주소를 확인해 주세요.');
    const url = new URL(address, location.href);
    if (url.protocol !== 'http:' || !localHost(url.hostname)) throw Error('리허설 주소를 확인해 주세요.');
    return url.href;
  };
  async function request(action, data, signal) {
    const options = {cache:'no-store', signal};
    if (data) Object.assign(options, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)});
    let response;
    try {response = await fetch('/api/rehearsal/' + action, options);}
    catch {throw Error('로컬 리허설 서버에 연결하지 못했습니다. 다시 시도해 주세요.');}
    if (!response.headers.get('Content-Type')?.includes('application/json')) throw Error('로컬 리허설 서버에 연결할 수 없습니다.');
    const result = await response.json();
    if (!response.ok) throw Error(result.error || '리허설 서버에 다시 연결해 주세요.');
    return result;
  }

  function mountEntry() {
    const group = byId('entryRehearsals');
    if (!group || new URLSearchParams(location.search).get('practice') === 'fps') return;
    request('status').then(info => {group.hidden = info.available !== true;}).catch(() => {});
    const dialog = byId('rehearsalDialog'), form = byId('rehearsalForm');
    const nickname = byId('rehearsalNickname'), game = byId('rehearsalGame');
    const submit = byId('rehearsalStart'), cancel = byId('rehearsalCancel'), status = byId('rehearsalStatus');
    let role, launching = false;
    function resetLaunch() {
      launching = false;
      game.disabled = cancel.disabled = submit.disabled = false;
      nickname.disabled = role === 'host';
    }
    window.addEventListener('pageshow', event => {
      if (event.persisted && launching) {
        resetLaunch();
        dialog.close();
      }
    });
    for (const button of group.querySelectorAll('[data-rehearsal-role]')) button.onclick = () => {
      role = button.dataset.rehearsalRole;
      byId('rehearsalTitle').textContent = title(role);
      byId('rehearsalRoleHelp').textContent = role === 'host'
        ? '요망으로 경기를 진행합니다. 대기실의 ‘행사 운영’에서 참가자와 시상 기록을 관리할 수 있습니다.'
        : '시청자 팀으로 참가합니다. 봇 요망이 경기를 진행하므로 대기실에서 준비를 눌러 주세요.';
      nickname.disabled = role === 'host';
      byId('rehearsalNicknameLabel').hidden = nickname.disabled;
      if (!nickname.disabled && !nickname.value) nickname.value = byId('nickname').value.trim() || '연습 참가자';
      status.textContent = '';
      dialog.showModal();
      if (nickname.disabled) game.focus(); else {nickname.focus(); nickname.select();}
    };
    cancel.onclick = () => dialog.close();
    dialog.addEventListener('cancel', event => {if (launching) event.preventDefault();});
    form.onsubmit = async event => {
      event.preventDefault();
      if (launching) return;
      const name = nickname.value.trim();
      if (role === 'viewer' && !name) {status.textContent = '참가 닉네임을 입력해 주세요.'; nickname.focus(); return;}
      launching = true;
      game.disabled = nickname.disabled = cancel.disabled = submit.disabled = true;
      status.textContent = '리허설 대기실을 준비하고 있습니다.';
      try {
        const info = await request('start', {role, game:game.value, ...(role === 'viewer' ? {nickname:name} : {})});
        location.assign(localUrl(info.url));
      } catch (error) {
        status.textContent = error.message || '리허설을 시작하지 못했습니다.';
        resetLaunch();
      }
    };
  }

  function mountSession(active) {
    const name = title(active.role);
    const eyebrow = document.querySelector('.room-identity .eyebrow');
    if (eyebrow) {
      const exit = document.createElement('button');
      exit.type = 'button';
      exit.className = 'rehearsal-room-exit';
      exit.dataset.rehearsalExit = '';
      exit.textContent = name + ' 종료';
      eyebrow.replaceChildren(exit);
    }
    if (byId('entryTitle')) {
      byId('entryTitle').textContent = name;
      document.querySelector('.entry-host').hidden = true;
    }
    const controls = document.querySelectorAll('[data-rehearsal-exit]');
    let ending = false;
    const goBack = address => {
      const destination = localUrl(address);
      sessionStorage.removeItem('arenaRehearsal');
      sessionStorage.removeItem('arenaRoomSession');
      location.replace(destination);
    };
    async function end() {
      if (ending || !confirm(name + '을 종료할까요? 이번 리허설의 경기와 행사 기록이 지워집니다.')) return;
      ending = true;
      controls.forEach(button => {button.disabled = true;});
      try {
        const result = await request('end', {endToken:active.endToken}, AbortSignal.timeout(8000));
        goBack(result.returnUrl || active.returnUrl);
      } catch (error) {
        if (confirm('서버의 종료 응답을 확인하지 못했습니다. 입장 화면으로 돌아갈까요?')) goBack(active.returnUrl);
        else {controls.forEach(button => {button.disabled = false;}); ending = false;}
      }
    }
    controls.forEach(button => {
      button.hidden = false;
      button.setAttribute('aria-label', name + ' 종료');
      button.onclick = end;
    });
    const ping = () => {if (!ending) request('heartbeat', {endToken:active.endToken}, AbortSignal.timeout(8000)).catch(() => {});};
    ping();
    setInterval(ping, 30000);
  }

  let active;
  try {active = JSON.parse(sessionStorage.getItem('arenaRehearsal'));} catch {}
  if (active?.endToken && active.returnUrl && ['host','viewer'].includes(active.role)) mountSession(active);
  else mountEntry();
})();
