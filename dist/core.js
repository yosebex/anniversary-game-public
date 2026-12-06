(function(root){
  'use strict';
  let words=[];
  const nariRecallDefaults=Object.freeze({think:1.2,speed:2,recallChance:.7});
  const roomRecall=Object.freeze({think:.8,speed:3.2,recallChance:.86,retryMin:.45,retryJitter:.45});
  function initials(c){
    const result=[c], code=c.charCodeAt(0)-44032;
    if(code<0||code>11171)return result;
    const onset=Math.floor(code/588),v=Math.floor(code%588/28),tail=code%28;
    if(onset===5) result.push(String.fromCharCode(44032+([2,6,7,12,17,20].includes(v)?11:2)*588+v*28+tail));
    if(onset===2&&[2,6,7,12,17,20].includes(v)) result.push(String.fromCharCode(44032+11*588+v*28+tail));
    return [...new Set(result)];
  }
  const follows=(word,c)=>initials(c).includes(word[0]);
  const indexes=new WeakMap();
  function index(dict){
    if(indexes.has(dict))return indexes.get(dict);
    const first=new Map(),has=new Set(dict);
    for(const word of dict){if(!first.has(word[0]))first.set(word[0],[]);first.get(word[0]).push(word);}
    const result={first,words:has};indexes.set(dict,result);return result;
  }
  function followers(c,dict){const idx=index(dict);return initials(c).flatMap(ch=>idx.first.get(ch)||[]);}
  const limit=(n,cfg)=>Math.max(cfg.minimum,cfg.initial*Math.pow(cfg.decay,n));
  const rules=Object.freeze({lengthExponent:1.2,penalty:300,promptMinAccepted:20,promptMinFamiliar:10,promptMinBasic:3});
  const score=(len,elapsed,budget)=>Math.round(10*Math.pow(len,rules.lengthExponent)*(2-Math.min(1,Math.max(0,elapsed/budget))));
  const legal=(word,letter,used,dict)=>{
    if(!index(dict).words.has(word))return '인정 사전에 없는 단어입니다. 다시 입력해 주세요.';
    if(!follows(word,letter))return `‘${initials(letter).join(' / ')}’로 시작해야 합니다.`;
    if(used.has(word))return '이미 사용한 단어입니다.';
    const first=index(dict).first;
    if(!initials(word.at(-1)).some(ch=>{const list=first.get(ch);return list&&(list.length>1||list[0]!==word);}))return '한방 단어는 사용할 수 없습니다.';
    return '';
  };
  words=(root.ArenaDictionary?.entries||[]).map(row=>row[0]);
  function aiVocabulary(dict,difficulty='normal'){
    const accepted=index(dict).words;
    const entries=root.ArenaAILexicon?.entries||[];
    return new Set(entries.filter(([word,level])=>accepted.has(word)&&(difficulty==='hard'||level==='초급'||(difficulty!=='easy'&&level==='중급'))).map(row=>row[0]));
  }
  const promptCache=new WeakMap();
  const startCountsCache=new WeakMap();
  const promptVocabularyCache=new WeakMap();
  function startingOptions(c,dict){
    if(!startCountsCache.has(dict))startCountsCache.set(dict,new Map());
    const cache=startCountsCache.get(dict);if(cache.has(c))return cache.get(c);
    if(!promptVocabularyCache.has(dict))promptVocabularyCache.set(dict,{basic:aiVocabulary(dict,'easy'),familiar:aiVocabulary(dict,'normal')});
    const {basic,familiar}=promptVocabularyCache.get(dict);
    const used=new Set();
    const valid=followers(c,dict).filter(w=>!legal(w,c,used,dict));
    const stats={accepted:valid.length,familiar:valid.filter(w=>familiar.has(w)).length,basic:valid.filter(w=>basic.has(w)).length};
    cache.set(c,stats);return stats;
  }
  function prompts(dict){
    if(promptCache.has(dict))return promptCache.get(dict);
    const startable=new Map();
    const canStart=c=>{if(!startable.has(c)){const n=startingOptions(c,dict);startable.set(c,n.accepted>=rules.promptMinAccepted&&n.familiar>=rules.promptMinFamiliar&&n.basic>=rules.promptMinBasic);}return startable.get(c);};
    const result=dict.filter(w=>w.length===5&&[...w].every(canStart));promptCache.set(dict,result);return result;
  }
  function roundFirstLetters(dict,count,rng=Math.random){
    const candidates=[...index(dict).first.keys()].filter(letter=>{
      const options=startingOptions(letter,dict);
      return options.accepted>=rules.promptMinAccepted&&options.familiar>=rules.promptMinFamiliar&&options.basic>=rules.promptMinBasic;
    });
    if(candidates.length<count)throw Error('라운드를 시작할 수 있는 글자가 부족합니다.');
    for(let i=0;i<count;i++){
      const j=i+Math.floor(rng()*(candidates.length-i));
      [candidates[i],candidates[j]]=[candidates[j],candidates[i]];
    }
    return candidates.slice(0,count);
  }
  const deduct=(points,amount=rules.penalty)=>Math.max(0,points-amount);
  function teamResult(players,ai){const humans=players.reduce((sum,p)=>sum+p.score,0);return {humans,ai:ai.score,winner:humans>ai.score?'humans':humans<ai.score?'ai':'draw'};}
  let familiarity;
  function recallOrder(candidates,rng=Math.random){
    if(!familiarity)familiarity=new Map((root.ArenaAILexicon?.entries||[]).map(([w,level])=>[w,level==='초급'?3:level==='중급'?2:1]));
    return candidates.map(word=>({word,key:-Math.log(Math.max(1e-9,1-rng()))/((familiarity.get(word)||1)*(1+.12*Math.min(6,word.length)))})).sort((a,b)=>a.key-b.key).map(x=>x.word);
  }
  function recallPlan(ordered,settings,time,rng=Math.random){return {kind:'recall',phase:'thinking',candidates:ordered,cursor:0,at:time+(settings.think+rng()*.6)*1000};}
  function advanceRecall(plan,time,settings,rng=Math.random){
    if(time<plan.at||plan.phase==='exhausted')return null;
    if(plan.phase==='typing'){plan.phase='submitted';plan.at=Infinity;return {type:'submit',word:plan.word,rank:plan.cursor+1};}
    if(plan.phase==='submitted')return null;
    const word=plan.candidates[plan.cursor];
    if(!word){plan.phase='exhausted';plan.at=Infinity;return {type:'exhausted',rank:plan.cursor+1};}
    if(rng()<settings.recallChance){plan.word=word;plan.phase='typing';plan.at=time+(word.length/settings.speed+.15)*1000;return {type:'remembered',word,rank:plan.cursor+1};}
    const rank=++plan.cursor;plan.at=time+((settings.retryMin??.8)+rng()*(settings.retryJitter??.7))*1000;
    if(plan.cursor>=plan.candidates.length){plan.phase='exhausted';plan.at=Infinity;}
    return {type:'forgotten',word,rank,exhausted:plan.phase==='exhausted'};
  }
  root.ArenaCore={words,initials,follows,followers,index,limit,score,legal,aiVocabulary,prompts,roundFirstLetters,startingOptions,deduct,teamResult,rules,nariRecallDefaults,roomRecall,recallOrder,recallPlan,advanceRecall};
})(globalThis);
