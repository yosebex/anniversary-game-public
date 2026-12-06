(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const frame=$('labRhythmFrame'),gauge=$('labDuelGauge'),roster=$('labDuelRoster');
 const skin=$('labRhythmSkin'),practice=$('labPracticeTotals'),needle=$('labDuelNeedle'),lead=$('labDuelLead');
 const groups={blue:$('labBluePlayers'),red:$('labRedPlayers')};
 const cards=new Map(),integer=new Intl.NumberFormat('ko-KR');
 let seats=[],selfId=null,palette;

 function updateText(element,value){
  const text=String(value);
  if(element.textContent!==text)element.textContent=text;
 }

 function selectSkin(value){
  palette=window.ArenaRhythmSkins.resolve(value);
  skin.value=palette.id;
  document.body.dataset.rhythmSkin=palette.id;
  if(saved!==palette.id){
   try{localStorage.setItem('arena-rhythm-skin',palette.id);}catch{}
  }
  saved=palette.id;
 }

 let saved;
 try{saved=localStorage.getItem('arena-rhythm-skin');}catch{}
 window.ArenaRhythmSkins.fillSelector(skin);
 selectSkin(saved);
 skin.addEventListener('change',()=>selectSkin(skin.value));

 function robotPortrait(seat){
  const tile=document.createElement('canvas');
  tile.width=tile.height=80;
  const ctx=tile.getContext('2d'),number=Number(seat.seat.split('-').at(-1))||0;
  const color=getComputedStyle(frame).getPropertyValue(seat.team==='blue'?'--team-sky':'--team-apricot').trim();
  ctx.strokeStyle=color;
  ctx.fillStyle=color;
  ctx.lineWidth=3.5;
  ctx.lineCap='round';
  ctx.beginPath();
  ctx.roundRect(20,29,40,28,9);
  ctx.moveTo(40,28);
  ctx.lineTo(40,22);
  ctx.moveTo(15,38);
  ctx.lineTo(15,46);
  ctx.moveTo(65,38);
  ctx.lineTo(65,46);
  ctx.stroke();
  for(const [x,y,radius] of [[40,17,3],[32,42,2.75],[48,number%3===0?39:42,2.75]]){
   ctx.beginPath();
   ctx.arc(x,y,radius,0,2*Math.PI);
   ctx.fill();
  }
  return tile;
 }

 function updateAvatar(node,seat){
  const key=seat.boss?'nari':seat.bot?'bot-'+seat.seat:'human-'+seat.name;
  if(node.dataset.face===key)return;
  node.dataset.face=key;
  if(seat.boss){
   const image=document.createElement('img');
   image.src='nari-2026.png';image.className='nari';image.alt='';
   node.replaceChildren(image);
  }else if(seat.bot)node.replaceChildren(robotPortrait(seat));
  else node.textContent=Array.from(seat.name)[0]??'·';
 }

 function makeCard(seat){
  const row=document.createElement('li'),avatar=document.createElement('span'),name=document.createElement('b');
  const score=document.createElement('span'),verdict=document.createElement('span');
  row.className='rhythm-seat';row.dataset.seat=seat.seat;
  avatar.className='rhythm-seat-avatar';avatar.setAttribute('aria-hidden','true');
  name.className='rhythm-seat-name';score.className='rhythm-seat-score';verdict.className='rhythm-seat-verdict';
  row.append(avatar,name,score,verdict);
  groups[seat.team].append(row);
  return {row,avatar,name,score,verdict};
 }

 function setJudgement(card,result){
  if(card.verdict.dataset.result===(result||''))return;
  card.verdict.dataset.result=result||'';
  updateText(card.verdict,result?result.toUpperCase():'—');
 }

 function update(match,playerId){
  const duel=!!match?.teams;
  gauge.hidden=roster.hidden=!duel;
  practice.hidden=duel;
  const alliance=match?.matchFormat==='alliance';
  frame.toggleAttribute('data-alliance',alliance);
  frame.toggleAttribute('data-large-audience',alliance&&match.teamCounts.red>4);
  if(!duel){seats=[];return;}
  seats=match.seats;
  selfId=playerId;
  const occupied=new Set(seats.map(seat=>seat.seat));
  for(const [seat,card] of cards){
   if(!occupied.has(seat)){card.row.remove();cards.delete(seat);}
  }
  const own=seats.find(seat=>seat.id===playerId)?.team??'blue',enemy=own==='blue'?'red':'blue';
  frame.dataset.ownTeam=own;
  const homeSection=groups[own].parentElement;
  if(roster.firstElementChild!==homeSection)roster.prepend(homeSection);
  for(const team of [own,enemy]){
   const section=groups[team].parentElement;
   section.dataset.home=String(team===own);
   const relation=team===own?'우리 팀':'상대 팀';
   const label=team==='blue'?'AI 팀':'시청자 팀';
   updateText(section.querySelector('.rhythm-team-relation'),alliance?label:relation);
   updateText(section.querySelector('small'),alliance?relation+' · '+match.teamCounts[team]+'명':team==='blue'?'요망':'나리');
   const average=section.querySelector('.rhythm-team-average');
   average.hidden=!alliance;
   if(alliance){
    const count=match.teamCounts[team];
    section.style.setProperty('--team-rows',Math.max(1,Math.ceil(count/2)));
    section.style.setProperty('--team-people',Math.max(1,count));
    updateText(average,'평균 '+integer.format(match.teams[team])+'점');
   }
  }
  const difference=Math.round(100*(match.teams[own]-match.teams[enemy]))/100;
  const relative=difference/Math.max(1,match.teams[own]+match.teams[enemy]);
  needle.style.setProperty('--angle',(-Math.sign(relative)*Math.sqrt(Math.abs(relative))*86).toFixed(1)+'deg');
  updateText(lead,(difference>0?'+':'')+difference);
  for(const seat of seats){
   if(!cards.has(seat.seat))cards.set(seat.seat,makeCard(seat));
   const card=cards.get(seat.seat);
   card.row.dataset.self=String(seat.id===playerId);
   card.row.title=seat.name+(seat.id===playerId?' · 내 자리':'');
   updateAvatar(card.avatar,seat);
   updateText(card.name,seat.name);
   updateText(card.score,integer.format(seat.score));
   setJudgement(card,seat.judgement?.result);
  }
 }

 function animate(elapsed,localJudgement){
  for(const seat of seats){
   let last=seat.judgement;
   for(const judgement of seat.judgements??[]){
    if(judgement.at<=elapsed&&(!last||judgement.at>=last.at))last=judgement;
   }
   if(seat.id===selfId&&localJudgement&&(!last||localJudgement.at>=last.at))last=localJudgement;
   setJudgement(cards.get(seat.seat),last?.result);
  }
 }

 window.ArenaRhythmDuel={update,animate,get palette(){return palette;}};
})();
