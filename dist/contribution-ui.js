(() => {
 'use strict';
 const gameNames={word:'끝말잇기',tetris:'블록 배틀',fps:'FPS',rhythm:'리듬게임',racing:'레이싱'};
 const digits=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:0});
 function element(tag,text,cls){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
 }

 const tierNames={both:'요망과 나리를 모두 이김',nari:'나리를 이김',yomang:'요망을 이김'};
 const comparisons={
  yomang:{win:'요망을 이김',loss:'요망에게 짐',tie:'요망과 동률',missing:'요망 비교 기록 없음'},
  nari:{win:'나리를 이김',loss:'나리에게 짐',tie:'나리와 동률',missing:'나리 비교 기록 없음'}
 };
 function personalResult(award){
  const result=element('div',undefined,'skill-personal-result');
  const names=element('div',undefined,'skill-opponents');
  for(const [id,name] of [['yomang','요망'],['nari','나리']]){
   const outcome=award?.me?.[id]??'missing';
   const label=element('span',name,'skill-opponent-name');
   label.toggleAttribute('data-win',outcome==='win');
   label.setAttribute('aria-hidden','true');
   const description=element('span',comparisons[id][outcome],'skill-opponent-description');
   names.append(label,description);
  }
  const awardName=award?.isPractice?'연습 경기':award?.awarded?'인류의 반격상 수상':award?.candidate?'인류의 반격상 수상 후보':'';
  result.append(names,element('span',awardName,'skill-award-note'));
  return result;
 }
 function awardSummary(award){
  if(award.isPractice)return award.tier?'연습 경기 · '+tierNames[award.tier]+' · '+award.candidateCount+'명':'연습 경기 · 후보가 없습니다.';
  if(!award.tier)return '수상 후보가 없습니다.';
  const rule=award.drawPhase==='pending'?' · 구슬 추첨 대기':award.drawPhase==='racing'?' · 구슬 레이스 진행 중':award.drawn?' 중 5명 추첨':' 전원 선정';
  return tierNames[award.tier]+' · 후보 '+award.candidateCount+'명'+rule;
 }

 function create(button,beforeOpen,resultStrip){
  const label=element('span'),score=element('strong'),place=element('span');
  button.append(label,score,place);
  const dialog=element('dialog',undefined,'contribution-dialog'),heading=element('div',undefined,'contribution-dialog-head');
  const title=element('h2','시청자 기여도 순위');
  title.id='contributionTitle';dialog.setAttribute('aria-labelledby',title.id);
  const form=element('form'),close=element('button','닫기');
  form.method='dialog';close.autofocus=true;form.append(close);heading.append(title,form);
  const mine=element('p',undefined,'contribution-own');
  const empty=element('p','첫 기록이 집계되면 순위가 표시됩니다.');
  const table=element('table'),header=table.createTHead().insertRow(),body=table.createTBody();
  for(const name of ['순위','시청자','누적 기여도','기록 수']){
   const cell=element('th',name);cell.scope='col';header.append(cell);
  }
  const awards=element('section',undefined,'skill-awards');
  const awardTitle=element('h3','종목별 시상 결과');
  const awardList=element('ul');
  awards.append(awardTitle,awardList);
  const scale=element('p','종목별로 정해진 라운드를 모두 마치면 최대 100점을 적립할 수 있습니다.','contribution-own');
  dialog.append(heading,mine,scale,empty,table,awards);document.body.append(dialog);
  let data=null,selfId=null,last=null,skill=null,lastResult=null;
  const finalSignatures=new WeakMap();
  function updateDialog(){
   const signature=JSON.stringify([data,skill?.awards]);
   if(signature===last)return;
   last=signature;
   const rows=data?.rows??[],me=data?.me;
   mine.hidden=!me;
   if(me){
    const main=digits.format(me.points)+'점 · '+(me.rank?me.rank+'위':'순위 미집계');
    const recent=me.latest?' / 최근 '+gameNames[me.latest.game]+' '+digits.format(me.latest.points)+'점':'';
    mine.textContent='내 기록 '+main+recent;
   }
   empty.hidden=rows.length>0;table.hidden=rows.length===0;
   const views=rows.map(row=>{
    const tr=element('tr');tr.classList.toggle('self',row.id===selfId);
    const name=element('th',row.name+(row.id===selfId?' (나)':''));name.scope='row';
    tr.append(element('td',row.rank?row.rank+'위':'—'),name,element('td',digits.format(row.points)+'점'),element('td',digits.format(row.rounds)));
    return tr;
   });
   body.replaceChildren(...views);
   awards.hidden=!skill?.awards?.length;
   awardList.replaceChildren(...(skill?.awards??[]).map(award=>{
    const row=element('li');
    row.append(element('h4',gameNames[award.game]),element('p',awardSummary(award)));
    if(!award.isPractice&&award.winners.length)row.append(element('p','수상자 '+award.winners.join(' · '),'skill-winners'));
    if(!award.isPractice&&award.drawn&&['pending','racing','finished'].includes(award.drawPhase)){
     const enter=element('button',award.drawPhase==='finished'?'구슬 레이스 다시 보기':'구슬 레이스');
     enter.type='button';enter.onclick=()=>{
      dialog.close();
      window.dispatchEvent(new CustomEvent('arena:open-awards',{detail:{matchId:award.matchId}}));
     };row.append(enter);
    }
    if(data?.me)row.append(personalResult(award));
    return row;
   }));
  }
  function showDialog(showAwards=false){
   beforeOpen?.();
   updateDialog();
   dialog.showModal();
   if(showAwards)dialog.scrollTop=awards.offsetTop;
   else dialog.scrollTop=0;
  }
  button.onclick=()=>showDialog();
  function highlights(target,summary){
   if(!target)return;
   const award=summary?.includeSkill?skill?.current:null;
   const signature=JSON.stringify([summary,award,Boolean(data?.me)]);
   if(finalSignatures.get(target)===signature)return;
   finalSignatures.set(target,signature);
   target.hidden=!summary;
   target.classList.toggle('has-final-highlights',Boolean(summary));
   if(!summary){target.replaceChildren();return;}
   const grid=element('div',undefined,'final-highlights');
   grid.classList.toggle('two',!summary.includeSkill);
   function part(title,theme){
    const item=element('section',undefined,'final-highlight '+theme);
    if(title)item.append(element('h3',title));
    grid.append(item);
    return item;
   }
   const team=part(summary.winner,'final-team');
   if(summary.teamDetail)team.append(element('p',summary.teamDetail,'final-highlight-detail'));
   const own=part(summary.scoreLabel??'내 기여도','final-own');
   own.append(element('p',summary.score,'final-highlight-value'));
   if(summary.scoreDetail)own.append(element('p',summary.scoreDetail,'final-highlight-detail'));
   if(summary.includeSkill){
    const skillPart=part(null,'final-skill');
    skillPart.setAttribute('aria-label','요망과 나리 상대 전적');
    if(data?.me)skillPart.append(personalResult(award));
    else if(award)skillPart.append(element('p',awardSummary(award),'final-highlight-detail'));
    if(award)skillPart.append(awardButton());
   }
   target.replaceChildren(grid);
  }
  function awardButton(){
   const action=element('button',skill?.current?.isPractice?'연습 결과':'시상 결과');
   action.type='button';action.setAttribute('aria-haspopup','dialog');
   action.onclick=()=>showDialog(true);
   return action;
  }
  function renderResult(summary){
   if(!resultStrip)return;
   const award=skill?.current,signature=JSON.stringify([award,summary,Boolean(data?.me)]);
   if(lastResult===signature)return;
   lastResult=signature;
   if(summary){highlights(resultStrip,summary);return;}
   finalSignatures.delete(resultStrip);
   resultStrip.classList.remove('has-final-highlights');
   resultStrip.hidden=!award||summary===false;
   if(summary===false){resultStrip.replaceChildren();return;}
   if(!award){resultStrip.replaceChildren();return;}
   const copy=element('div',undefined,'skill-result-copy');
   copy.append(element('strong',gameNames[award.game]));
   copy.append(data?.me?personalResult(award):element('span',awardSummary(award)));
   resultStrip.replaceChildren(copy,awardButton());
  }
  return {
   highlights,
   render(value,id,active,skillValue,summary){
    skill=skillValue;
    if(selfId!==id)last=null;
    data=value;selfId=id;
    button.hidden=!active||!value;
    if(value){
     const me=value.me;
     const texts=me?['누적 기여도',digits.format(me.points)+'점',me.rank?me.rank+'위':'순위 미집계']:['기여도 순위','',''];
     [label,score,place].forEach((node,index)=>{
      if(node.textContent!==texts[index])node.textContent=texts[index];
      node.hidden=!texts[index];
     });
    }
    renderResult(summary);
    if(dialog.open)updateDialog();
   },
   close(){if(dialog.open)dialog.close();}
  };
 }
 window.ArenaContributionView={create};
})();
