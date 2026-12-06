(() => {
  const A=globalThis.ArenaLab, {entries,questions}=globalThis.TwentyWords;
  const norm=s=>String(s).normalize('NFC').toLowerCase().replace(/[^가-힣a-z0-9]/g,'');
  const names=new Map();
  entries.forEach((entry,i)=>{for(const name of [entry.name,...entry.aliases])names.set(norm(name),i);});
  const findWord=s=>names.get(norm(s));
  function askBot(pool,used,allowed,random){
    const options=allowed.filter(q=>!used.has(q.tag)).map(q=>{
      const yes=pool.reduce((n,i)=>n+Number(entries[i].tags.includes(q.tag)),0);
      return {q,split:Math.min(yes,pool.length-yes)*(0.65+random()*.35)};
    }).filter(v=>v.split>0).sort((a,b)=>b.split-a.split);
    return options[0]?.q;
  }
  const common=[
    [/^(사람|인물|실존인물)(이|인)?(야|니|가요|에요|예요|인가|입니까|맞아)?$/, 'person'],
    [/^동물(이|인)?(야|니|가요|에요|예요|인가|입니까|맞아)?$/, 'animal'],
    [/^(가수|노래하는사람)(이|인)?(야|니|가요|에요|예요|인가|입니까|맞아)?$/, 'singer']
  ];
  function preset(input){const s=norm(input);return questions.find(q=>norm(q.text)===s)||questions.find(q=>common.some(([re,tag])=>re.test(s)&&q.tag===tag));}
  class TwentyGame extends A.Match {
    constructor(cfg){
      super(cfg);this.id='code';this.duration=cfg.count*2*900000;this.seat=0;this.rounds=[];this.teamPoints=0;this.aiPoints=0;
      this.phase='choose';this.turns=[];this.nextBotAt=650;this.secrets=[];this.serial=0;this.pool=[];this.used=new Set();this.revealed='';
      this.humanTurns=[];this.auto=!!cfg.autoHuman;
    }
    get player(){return this.players[this.seat];}
    get robot(){return this.auto||this.seat>0;}
    startSide(phase,secret){
      this.serial++;this.phase=phase;this.secret=secret;this.used=new Set();this.turns=[];this.revealed='';this.phaseAt=this.time;
      this.pool=entries.map((_,i)=>i);this.nextBotAt=this.time+(this.robot?260:1150);
      // Each opponent recalls a different subset of clues and only sees its own answers.
      const recall=this.settings.difficulty==='hard'?.8:this.settings.difficulty==='easy'?.24:.43;
      this.known=questions.filter(()=>this.random()<recall);
      this.emit('phase',{seat:this.seat,phase});
    }
    pick(value){
      const id=findWord(value);
      if(this.status!=='running'||this.phase!=='choose'||id===undefined)return false;
      this.startSide('boss',id);return true;
    }
    log(kind,text,answer,tag){
      this.turns.push({kind,text,answer,at:Math.round(this.time-this.phaseAt)});
      if(tag){this.used.add(tag);this.pool=this.pool.filter(i=>entries[i].tags.includes(tag)===(answer==='예'));}
      this.emit(kind,{seat:this.seat,phase:this.phase,text,answer});
    }
    settle(solved){
      const cost=solved?this.turns.length:21;
      this.rounds.push({seat:this.seat,phase:this.phase,secret:entries[this.secret].name,solved,cost,elapsedMs:Math.round(this.time-this.phaseAt),turns:[...this.turns]});
      this.revealed=entries[this.secret].name;
      if(this.phase==='boss'){this.phase='revealBoss';}
      else{
        const bossCost=this.rounds.at(-2).cost,delta=bossCost-cost;
        this.teamPoints+=Number(delta>0);this.aiPoints+=Number(delta<0);
        this.player.contribution=Math.max(0,21-cost)+Math.max(0,bossCost-1);
        this.player.stats={bossQuestions:bossCost,humanQuestions:cost};
        this.phase='revealHuman';
      }
      this.serial++;this.nextBotAt=this.time+(this.robot?750:1600);
    }
    next(){
      if(this.status!=='running')return;
      if(this.phase==='revealBoss'){
        const unused=entries.map((_,i)=>i).filter(i=>i!==this.secret&&!this.secrets.includes(i));
        const id=unused[Math.floor(this.random()*unused.length)];this.secrets.push(id);this.startSide('human',id);
      }else if(this.phase==='revealHuman'){
        if(this.seat+1===this.players.length){this.finish(this.teamPoints===this.aiPoints?'draw':this.teamPoints>this.aiPoints?'humans':'ai','pair-score');return;}
        this.seat++;this.phase='choose';this.turns=[];this.revealed='';this.nextBotAt=this.time+200;
      }
    }
    answer(question,answer,tag){
      if(this.status!=='running'||!['human','boss'].includes(this.phase)||!['예','아니오'].includes(answer))return false;
      this.log('question',question,answer,tag);
      if(this.turns.length>=20)this.settle(false);
      return true;
    }
    guess(value){
      const id=findWord(value);
      if(this.status!=='running'||!['human','boss'].includes(this.phase)||id===undefined)return false;
      const win=id===this.secret;this.log('guess',entries[id].name,win?'정답':'오답');
      this.pool=this.pool.filter(i=>i!==id);
      if(win||this.turns.length===20)this.settle(win);
      return true;
    }
    automate(){
      const q=askBot(this.pool,this.used,this.known,this.random);
      if(this.pool.length===1||!q||this.turns.length>=19){
        const id=this.pool[Math.floor(this.random()*this.pool.length)];this.guess(entries[id].name);
      }else this.answer(q.text,entries[this.secret].tags.includes(q.tag)?'예':'아니오',q.tag);
    }
    step(){
      if(this.time<this.nextBotAt)return;
      if(this.phase==='choose'&&this.robot){this.pick(entries[Math.floor(this.random()*entries.length)].name);return;}
      if(this.phase==='boss'||(this.phase==='human'&&this.robot)){
        this.nextBotAt=this.time+(this.robot?300:1250);this.automate();
      }else if(this.robot&&this.phase.startsWith('reveal'))this.next();
    }
    exportState(){return {phase:this.phase,currentSeat:this.seat,rounds:this.rounds,currentLog:this.turns,teamPoints:this.teamPoints,aiPoints:this.aiPoints,limit:20};}
  }
  globalThis.TwentyGame={Match:TwentyGame,findWord,preset};
})();
