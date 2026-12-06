(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const frame=$('labRhythmFrame'),panel=$('labRhythmResults'),title=$('labResultsTitle');
 const personal=$('labResultsPersonal'),margin=$('labResultsMargin');
 const number=new Intl.NumberFormat('ko-KR');
 const decimals=new Intl.NumberFormat('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const shares=new Intl.NumberFormat('ko-KR',{style:'percent',maximumFractionDigits:1});
 const classicTeams={blue:'요망 팀',red:'나리 팀'};
 const allianceTeams={blue:'AI 팀',red:'시청자 팀'};
 const verdicts=[['perfect','Perfect'],['good','Good'],['ok','OK'],['miss','Miss']];
 const accuracy=value=>Number.isFinite(value)?decimals.format(value)+'%':'—';

 function element(tag,value,className){
  const node=document.createElement(tag);
  if(value!==undefined)node.textContent=value;
  if(className)node.className=className;
  return node;
 }

 for(const [kind,label] of verdicts){
  const key=element('li',label);
  key.dataset.verdict=kind;
  $('labResultsLegend').append(key);
 }

 function setVisible(visible){
  if(panel.hidden===!visible)return;
  const focusResult=visible&&document.hasFocus()&&frame.contains(document.activeElement);
  panel.hidden=!visible;
  frame.toggleAttribute('data-results',visible);
  for(const sibling of frame.children){
   if(sibling!==panel)sibling.inert=visible;
  }
  if(visible)panel.scrollTop=0;
  else panel.querySelector('.rhythm-results-confetti')?.remove();
  if(focusResult)title.focus({preventScroll:true});
 }

 function celebrateWin(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!panel.animate)return;
  const layer=element('div',undefined,'rhythm-results-confetti');
  const colors=['var(--winner-color)','#ffd270','#ff91b1','#a996ee','#67dbc4'];
  const width=panel.clientWidth,narrow=width<600,travel=Math.min(width*.72,720);
  layer.setAttribute('aria-hidden','true');
  panel.prepend(layer);
  for(let i=0;i<(narrow?32:56);i++){
   const piece=element('i');
   const direction=i%2===0?1:-1;
   const x=direction*travel*(.24+Math.random()*.76),rise=30+Math.random()*65;
   const fall=(narrow?120:180)+Math.random()*150,turn=direction*(230+Math.random()*520);
   piece.style.left=direction>0?'11%':'89%';
   piece.style.backgroundColor=colors[i%colors.length];
   piece.style.width=(4+Math.random()*6)+'px';
   piece.style.height=(5+Math.random()*9)+'px';
   layer.append(piece);
   piece.animate([
    {transform:'translate3d(0,0,0) rotate(0deg) scale(.4)',opacity:0},
    {transform:`translate3d(${x*.3}px,${-rise}px,0) rotate(${turn*.34}deg)`,opacity:1,offset:.27},
    {transform:`translate3d(${x*.8}px,${fall*.38}px,0) rotate(${turn*.79}deg)`,opacity:1,offset:.7},
    {transform:`translate3d(${x}px,${fall}px,0) rotate(${turn}deg)`,opacity:0}
   ],{duration:950+Math.random()*385,delay:95+Math.random()*160,fill:'both'});
  }
  setTimeout(()=>layer.remove(),1650);
 }

 function teamBars(teams,online,winner,teamNames){
  const groups=Object.entries(teams);
  const maxScore=Math.max(1,...groups.map(([,score])=>score));
  return groups.map(([team,score])=>{
   const row=element('div',undefined,'rhythm-results-team-score');
   const heading=element('div'),name=element('span',online?teamNames[team]:team==='blue'?'연습 팀':'목표 점수');
   const track=element('div',undefined,'rhythm-results-score-track');
   const bar=element('span');
   row.dataset.team=team;
   if(online&&Object.hasOwn(teamNames,winner)){
    const label=winner===team?'승리':'패배';
    const outcome=element('small',label);
    outcome.dataset.win=String(winner===team);
    name.append(' ',outcome);
   }
   heading.append(name,element('strong',number.format(score)));
   bar.style.width=score/maxScore*100+'%';
   track.setAttribute('aria-hidden','true');
   track.append(bar);
   row.append(heading,track);
   return row;
  });
 }

 function verdictBreakdown(stats){
  const chart=element('div',undefined,'rhythm-results-breakdown');
  const bar=element('div',undefined,'rhythm-results-verdict-bar');
  const counts=element('div',undefined,'rhythm-results-counts');
  bar.setAttribute('aria-hidden','true');
  for(const [kind,label] of verdicts){
   const value=stats?.[kind]??0;
   if(value){
    const part=element('span');
    part.dataset.verdict=kind;
    part.style.flexGrow=String(value);
    bar.append(part);
   }
   const count=element('span');
   count.dataset.verdict=kind;
   count.append(element('span',label+' ','sr-only'),number.format(value));
   counts.append(count);
  }
  chart.append(bar,counts);
  return chart;
 }

 function renderPersonal(player,chartNames){
  personal.hidden=!player;
  $('labResultsNoPersonal').hidden=Boolean(player);
  if(!player)return;
  personal.dataset.team=player.team??'blue';
  $('labResultsDifficulty').textContent=chartNames[player.difficulty]??'—';
  $('labResultsOwnScore').textContent=number.format(player.score)+'점';
  const maxCombo=player.maxCombo??player.stats?.maxCombo;
  $('labResultsMaxCombo').textContent=Number.isFinite(maxCombo)?number.format(maxCombo):'—';
  $('labResultsAccuracy').textContent=accuracy(player.accuracy);
  $('labResultsAccuracyFill').setAttribute('stroke-dasharray',(player.accuracy??0)+' 100');
  const section=player.bestSection;
  $('labResultsBest').hidden=!section;
  if(section){
   const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
   $('labResultsBestRange').textContent=time(section.startMs)+' – '+time(section.endMs)+' · 정확도 '+accuracy(section.accuracy);
  }

  const total=verdicts.reduce((sum,[kind])=>sum+(player.stats?.[kind]??0),0);
  $('labResultsNoteCount').textContent='총 '+number.format(total)+'개';
  const rows=verdicts.map(([kind,label])=>{
   const count=player.stats?.[kind]??0,ratio=total?count/total:0;
   const row=element('div',undefined,'rhythm-results-judgment');
   const values=element('dd');
   const track=element('span',undefined,'rhythm-results-judgment-track'),bar=element('span');
   row.dataset.verdict=kind;
   track.setAttribute('aria-hidden','true');
   bar.style.width=ratio*100+'%';
   track.append(bar);
   values.append(track,element('strong',number.format(count)+'개'),element('small',shares.format(ratio)));
   row.append(element('dt',label),values);
   return row;
  });
  $('labResultsPersonalJudgments').replaceChildren(...rows);
 }

 function playerTable(label,players,selfId,chartNames){
  const table=element('table'),head=table.createTHead(),body=table.createTBody();
  table.setAttribute('aria-label',label+' 연주 기록');
  const headings=head.insertRow();
  for(const heading of ['참가자','점수','정확도','판정']){
   const cell=element('th',heading);
   cell.scope='col';
   headings.append(cell);
  }
  for(const player of players){
   const row=body.insertRow(),self=player.id===selfId;
   if(self)row.dataset.self='';
   const name=element('th');
   name.scope='row';
   const identity=element('strong',player.name);
   if(self)identity.append(' ',element('small','나','rhythm-results-self'));
   name.append(identity,element('small',chartNames[player.difficulty]??'—','rhythm-results-difficulty'));
   row.append(name,element('td',number.format(player.score)),element('td',accuracy(player.accuracy)));
   row.insertCell().append(verdictBreakdown(player.stats));
  }
  if(!players.length){
   const cell=body.insertRow().insertCell();
   cell.colSpan=4;
   cell.textContent='표시할 판정 기록이 없습니다.';
  }
  return table;
 }

 function show({song,practice,teams,online,winner,results,selfId,ownTeam,chartNames,matchFormat,teamCounts}){
  const alliance=matchFormat==='alliance',teamNames=alliance?allianceTeams:classicTeams;
  panel.toggleAttribute('data-alliance',alliance);
  const heading=practice?'연습 완료':online?(winner==='draw'?'무승부':teamNames[winner]+' 승리'):(winner?'연습 성공':'연습 종료');
  panel.dataset.winner=winner??'';
  panel.dataset.mode=online?'duel':'practice';
  title.textContent=heading;
  $('labResultsSong').textContent=practice?song+' · 성적 미반영':song;
  margin.hidden=Boolean(practice);
  $('labResultsMarginLabel').textContent=alliance?'평균 점수 차':online?'점수 차':teams.blue>=teams.red?'목표 초과':'목표까지';
  $('labResultsGap').textContent=number.format(Math.abs(teams.blue-teams.red))+'점';
  $('labResultsTotalsTitle').textContent=alliance?'팀 평균 점수':'팀 점수';
  $('labResultsTeams').replaceChildren(...teamBars(teams,online,practice?null:winner,teamNames));

  const me=results.find(player=>player.id===selfId);
  renderPersonal(me,chartNames);

  const groups=online?Object.entries(teamNames):[['practice','참가자']];
  const splitRosters=alliance&&groups.some(([team])=>results.filter(player=>player.team===team).length>5);
  panel.toggleAttribute('data-split-rosters',splitRosters);
  const sections=groups.map(([team,label])=>{
   const section=element('section');
   section.dataset.team=team;
   const players=results.filter(row=>!online||row.team===team).sort((left,right)=>right.score-left.score);
   if(online)section.append(element('h4',alliance?label+' · '+teamCounts[team]+'명':label));
   if(splitRosters&&players.length>1){
    const tables=element('div',undefined,'rhythm-results-table-pair');
    const middle=Math.ceil(players.length/2);
    tables.append(
     playerTable(label+' 1–'+middle,players.slice(0,middle),selfId,chartNames),
     playerTable(label+' '+(middle+1)+'–'+players.length,players.slice(middle),selfId,chartNames)
    );
    section.append(tables);
   }else section.append(playerTable(label,players,selfId,chartNames));
   return section;
  });
  $('labResultsTable').replaceChildren(...sections);
  const shouldCelebrate=panel.hidden&&!practice&&online&&Object.hasOwn(teamNames,winner)&&(me?.team??ownTeam)===winner;
  setVisible(true);
  if(shouldCelebrate)celebrateWin();
 }

 window.ArenaRhythmResults={show,hide:()=>setVisible(false)};
})();
