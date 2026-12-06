const $=id=>document.getElementById(id);
const limit=20;

export class TwentyDuel extends globalThis.ArenaLab.Match {
  constructor(settings) {
    super({...settings,count:1,autoHuman:false});
    this.id='code';
    this.duration=60*60*1000;
    this.phase='choose';
    this.turns=[];
    this.rounds=[];
    this.teamPoints=0;
    this.aiPoints=0;
  }

  advanceTo(ms) {
    if(this.status==='running')this.time=Math.min(this.duration,ms);
    if(this.status==='running'&&this.time>=this.duration)this.abort();
  }

  pick(word) {
    this.playerWord=word;
    this.phase='boss';
  }

  beginGuessing(round) {
    this.round=round;
    this.turns=[];
    this.phase='human';
  }

  record(move,answer) {
    this.turns.push({...move,answer});
  }

  reveal(solved,word) {
    const nariGuessing=this.phase==='boss';
    const stopped=this.status==='aborted';
    this.rounds.push({guesser:nariGuessing?'개나리':'요망',word,solved,attempts:this.turns.length,turns:this.turns,...(stopped?{stopped}:{})});
    this.phase=nariGuessing?'revealBoss':'revealHuman';
    if(nariGuessing||stopped)return;
    const score=round=>round.solved?round.attempts:limit+1;
    const [nari,player]=this.rounds.map(score);
    this.teamPoints=Number(player<nari);
    this.aiPoints=Number(nari<player);
    this.players[0].contribution=this.teamPoints;
    this.finish(player<nari?'humans':nari<player?'ai':'draw','twenty-duel');
  }

  exportState() {
    return {phase:this.phase,rounds:this.rounds,turns:this.turns,limit};
  }
}

export function mountTwentyDuel(getGame,redraw) {
  const notice=$('quizNotice'),retryButton=$('quizRetry'),login=$('quizLogin');
  const nariMove=$('quizMove'),nariAnswers=$('quizReply');
  const ask=$('askForm'),guess=$('guessForm');
  const previous=[];
  let pending=null,move=null,retry=null,lastGame,lastTurns=-1,lastResultGame,lastResultCount=-1;

  function clear() {
    pending?.abort();
    pending=null;
    move=null;
    retry=null;
    login.hidden=true;
    notice.textContent='';
    for(const id of ['pickWord','askText','guessWord']) $(id).value='';
  }

  async function request(data, message, apply, matchStatus='running') {
    const game=getGame();
    if(pending||game.status!==matchStatus)return;
    const controller=new AbortController();
    pending=controller;
    retry=null;
    login.hidden=true;
    notice.textContent=message;
    redraw();
    let followUp;
    const current=()=>pending===controller&&getGame()===game&&game.status===matchStatus;
    try {
      const headers={'Content-Type':'application/json'};
      try {
        const session=JSON.parse(sessionStorage.getItem('arenaRoomSession')||'null');
        if(session?.code&&session?.token){
          headers['X-Arena-Room']=session.code;
          headers['X-Arena-Session']=session.token;
        }
      } catch {}
      const response=await fetch('/api/boss/twenty-duel',{
        method:'POST',headers,body:JSON.stringify(data),
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])
      });
      const result=await response.json();
      if(!response.ok)throw Object.assign(Error(),{status:response.status,code:result.error});
      if(current()){
        notice.textContent='';
        followUp=apply(result,game);
      }
    } catch(error) {
      if(current()){
        login.hidden=error.status!==403;
        notice.textContent=error.status===403?'대기실에서 진행자 인증을 마친 탭에서 열어 주세요.'
          :error.code==='chat_setup'?'나리와의 연결이 설정되지 않았습니다.'
          :error.code==='round_expired'?'제시어를 확인할 수 있는 시간이 지났습니다.'
          :error.status===429?'요청이 몰리고 있습니다. 잠시 후 다시 시도해 주세요.'
          :'나리와 연결하지 못했습니다. 다시 시도해 주세요.';
        if(error.code!=='round_expired')retry=()=>request(data,message,apply,matchStatus);
      }
    } finally {
      if(pending===controller){
        pending=null;
        redraw();
        followUp?.();
      }
    }
  }

  function askNariToMove() {
    const {turns}=getGame();
    // The player's private word stays in the browser. Send only played turns.
    return request({action:'move',turns},'나리가 다음 수를 생각하고 있습니다.',result=>{
      move=result;
      return ()=>nariAnswers.querySelector('button:not([hidden])')?.focus();
    });
  }

  $('pickForm').onsubmit=event=>{
    event.preventDefault();
    const game=getGame(),word=$('pickWord').value.trim();
    if(game.status!=='running'||game.phase!=='choose'||!word||pending)return;
    game.pick(word);
    $('pickWord').value='';
    void askNariToMove();
  };

  nariAnswers.onclick=event=>{
    const answer=event.target.closest('button')?.dataset.answer,game=getGame();
    if(game.status!=='running'||game.phase!=='boss'||pending||!move||!answer)return;
    const allowed=move.kind==='question'?['예','아니오','애매함']:['정답','오답'];
    if(!allowed.includes(answer))return;
    game.record(move,answer);
    move=null;
    if(answer==='정답'||game.turns.length===limit){
      game.reveal(answer==='정답',game.playerWord);
      redraw();
      $('quizNext').focus();
    }else void askNariToMove();
  };

  $('quizNext').onclick=()=>{
    if(getGame().phase!=='revealBoss')return;
    return request({action:'start',previous},'나리가 제시어를 고르고 있습니다.',(result,game)=>{
      game.beginGuessing(result.round);
      return ()=>$('askText').focus();
    });
  };

  function finishHuman(game,solved,word) {
    previous.unshift(word);
    previous.splice(8);
    game.reveal(solved,word);
  }

  function stop() {
    const game=getGame();
    clear();
    game.abort();
    if(game.phase==='boss')game.reveal(false,game.playerWord);
    if(game.phase==='human'&&game.round){
      return request({action:'reveal',round:game.round},'나리의 제시어를 불러오고 있습니다.',
        (result,match)=>{finishHuman(match,false,result.word);},'aborted');
    }
    redraw();
  }

  function playHuman(event,kind,id) {
    event.preventDefault();
    const game=getGame(),field=$(id),text=field.value.trim();
    if(game.status!=='running'||game.phase!=='human'||pending||!text||game.turns.length>=limit)return;
    const duplicate=game.turns.some(t=>t.kind===kind&&t.text.trim().toLowerCase()===text.toLowerCase());
    if(duplicate){notice.textContent='이미 사용한 질문이나 추측입니다.';return;}
    if(kind==='question'&&game.turns.length===limit-1)return;
    void request({action:kind==='question'?'ask':'guess',round:game.round,turns:game.turns,text},
      kind==='question'?'나리가 질문에 답하고 있습니다.':'정답을 확인하고 있습니다.',(result,match)=>{
        field.value='';
        const correct=kind==='guess'&&result.correct;
        match.record({kind,text},kind==='question'?result.answer:correct?'정답':'오답');
        if(kind==='guess'&&(correct||match.turns.length===limit))finishHuman(match,correct,result.word);
        else return ()=>$(match.turns.length===limit-1?'guessWord':id).focus();
      });
  }
  ask.onsubmit=event=>playHuman(event,'question','askText');
  guess.onsubmit=event=>playHuman(event,'guess','guessWord');
  retryButton.onclick=()=>retry?.();

  function update(game) {
    const active=game.status==='running',human=active&&game.phase==='human',nari=active&&game.phase==='boss';
    const full=game.turns.length>=limit;
    $('quizSeat').textContent='요망 vs 개나리';
    $('quizCount').textContent=game.turns.length+' / '+limit+'회';
    $('quizTask').textContent=game.status==='ready'?'나리와 스무고개 한 판':game.status==='aborted'?'대결이 중단되었습니다.'
      :{choose:'내가 출제할 차례',boss:'나리가 맞힐 차례',revealBoss:'첫 번째 차례 결과',
        human:'내가 맞힐 차례',revealHuman:'대결 결과'}[game.phase];
    const summary=$('quizResult');
    summary.hidden=!game.rounds.length||!(game.phase.startsWith('reveal')||game.status==='aborted');
    if(!summary.hidden&&(lastResultGame!==game||lastResultCount!==game.rounds.length)){
      lastResultGame=game;
      lastResultCount=game.rounds.length;
      summary.replaceChildren(...game.rounds.map(round=>{
        const card=document.createElement('div'),label=document.createElement('span');
        const answer=document.createElement('strong'),detail=document.createElement('small');
        const nariPicked=round.guesser==='요망';
        card.dataset.setter=nariPicked?'nari':'player';
        label.textContent=nariPicked?'나리의 제시어':'요망의 제시어';
        answer.textContent=round.word;
        detail.textContent=round.guesser+' · '+(round.stopped?'추리 중단':round.solved?round.attempts+'회 만에 정답':'정답 실패');
        card.append(label,answer,detail);
        return card;
      }));
    }
    $('pickForm').hidden=!(active&&game.phase==='choose');
    $('quizLog').hidden=game.phase==='choose';
    ask.hidden=!human||game.turns.length>=limit-1;
    guess.hidden=!human||full;
    for(const form of [ask,guess])for(const element of form.elements)element.disabled=!!pending;
    $('quizNext').hidden=!(active&&game.phase==='revealBoss');
    $('quizNext').disabled=!!pending;
    nariMove.hidden=!(nari&&move);
    nariAnswers.hidden=nariMove.hidden;
    if(!nariMove.hidden){
      const line=move.kind==='question'?move.text:'내 답은 ‘'+move.text+'’이야.';
      if(nariMove.textContent!==line)nariMove.textContent=line;
      for(const button of nariAnswers.querySelectorAll('button'))button.hidden=button.dataset.kind!==move.kind;
    }
    retryButton.hidden=!retry||!(active||game.status==='aborted');
    if(lastGame===game&&lastTurns===game.turns.length)return;
    lastGame=game;
    lastTurns=game.turns.length;
    const log=$('quizLog');
    log.replaceChildren(...game.turns.map((turn,i)=>{
      const li=document.createElement('li'),text=document.createElement('span'),answer=document.createElement('b');
      text.textContent=(i+1)+'. '+(turn.kind==='guess'?'추측 · ':'')+turn.text;
      answer.textContent=turn.answer;
      li.append(text,answer);
      return li;
    }));
    log.scrollTop=log.scrollHeight;
  }

  return {clear,stop,update};
}
