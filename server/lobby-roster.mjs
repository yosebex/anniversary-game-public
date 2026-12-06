export const DISCONNECT_MS = 60000;
const viewerSeats=Array.from({length:10},(_,n)=>'red-'+n);
function audienceBot(seat){
 const index=Number(seat.slice(4))+1;
 return {id:'audience-bot-'+index,name:'시청자 봇 '+index,seat,team:'red',kind:'audience-bot',bot:true,ready:true,host:false};
}

export function lobbyRoster(state){
 if(state.matchFormat!=='alliance')return state.players;
 const reserved=new Set((state.allianceLineup??[]).filter(entry=>!entry.withdrawn).map(entry=>entry.seat));
 const players=state.players.filter(p=>!p.bot||p.kind==='boss'||state.fillAudienceBots&&!reserved.has(p.seat)).map(p=>{
  if(p.host||p.kind==='boss')return {...p,team:'blue',seat:p.host?'blue-0':'blue-1'};
  const index=(Number(p.seat.split('-')[1])-1)*2+(p.team==='red'?1:0);
  const seat='red-'+index;
  if(p.bot)return audienceBot(seat);
  return {...p,team:'red',seat};
 }).sort((a,b)=>a.seat.localeCompare(b.seat));
 // Rehearsals use the entire filled audience. Official heats need bots only
 // when there are too few eligible viewers to put two on the floor.
 if(state.game==='fps'&&state.fillAudienceBots&&state.eventMode==='official'){
  const eligible=fpsEligibleViewers(players,state.fpsCompletedIds);
  const empty=Math.max(0,2-eligible.length);
  const people=players.filter(p=>p.kind!=='audience-bot');
  if(!empty)return people;
  const fillers=players.filter(p=>p.kind==='audience-bot').slice(0,empty);
  // In a full room, a completed spectator's slot is free for this heat.
  if(fillers.length<empty){
   const bench=people.filter(p=>p.team==='red'&&!eligible.includes(p));
   fillers.push(...bench.slice(0,empty-fillers.length).map(p=>audienceBot(p.seat)));
  }
  return people.concat(fillers);
 }
 if(state.game!=='tetris'||state.blockAudienceSize!==1)return players;
 const hasAudience=players.some(p=>p.team==='red'&&!p.bot)||
  [...reserved].some(seat=>seat!=='blue-0'&&seat!=='red-0');
 const firstBot=players.find(p=>p.kind==='audience-bot');
 return players.filter(p=>p.kind!=='audience-bot'||!hasAudience&&p===firstBot);
}

export function matchRoster(state){
 if(state.matchFormat==='duel')return state.players.filter(p=>p.host||p.kind==='boss');
 const roster=lobbyRoster(state);
 if(state.matchFormat!=='alliance'||!state.allianceLineup)return roster;
 if(state.game==='fps'&&state.fpsStarters){
  return state.fpsStarters.map(p=>roster.find(member=>member.id===p.id)??(p.bot?p:{...p,inLobby:true}));
 }
 const starters=roster.filter(p=>state.allianceLineup.some(entry=>entry.id===p.id));
 return starters.concat(state.allianceMatchBots??[]).sort((a,b)=>a.seat.localeCompare(b.seat));
}

export function seatNextRound(state){
 if(state.matchFormat!=='alliance'){
  return matchRoster(state).map(p=>p.inLobby?{id:'reserve-'+p.seat,name:'봇 '+p.seat.split('-')[1],seat:p.seat,team:p.team,bot:true}:p);
 }
 const present=new Set(state.players.filter(p=>!p.inLobby).map(p=>p.id));
 state.allianceLineup=(state.allianceLineup??[]).filter(entry=>present.has(entry.id)&&!entry.withdrawn);
 const activeIds=new Set(state.allianceLineup.map(entry=>entry.id));
 const seated=lobbyRoster(state).filter(p=>activeIds.has(p.id));
 const occupied=new Set(seated.map(p=>p.seat));
 // A viewer still reading the lobby holds a physical seat, but their match slot
 // stays available to a filler until the viewer readies and is admitted.
 state.allianceMatchBots=state.fillAudienceBots?viewerSeats.filter(seat=>!occupied.has(seat)).map(audienceBot):[];
 if(state.game==='tetris'&&state.blockAudienceSize===1){
  state.allianceMatchBots=seated.some(p=>p.team==='red')?[]:state.allianceMatchBots.slice(0,1);
 }
 return matchRoster(state);
}

function fpsEligibleViewers(roster,completedIds=[]){
 const viewers=roster.filter(p=>p.team==='red'&&!p.bot);
 const seat=p=>Number(p.seat.slice(4));
 viewers.sort((a,b)=>seat(a)-seat(b));
 const remaining=viewers.filter(p=>!completedIds.includes(p.id));
 return remaining.length?remaining:viewers;
}
export function nextFpsRoster(roster,completedIds){
 const pair=[...fpsEligibleViewers(roster,completedIds),...roster.filter(p=>p.kind==='audience-bot')].slice(0,2);
 return [...roster.filter(p=>p.team==='blue'),...pair];
}

// Seed the rotation at the start of the set. Each viewer gets one complete heat.
export function fpsHeatSchedule(roster){
 const viewers=fpsEligibleViewers(roster);
 const entrants=[...viewers,...roster.filter(p=>p.kind==='audience-bot')];
 const pairs=[];
 for(let i=0;i<entrants.length;i+=2){
  const pair=entrants.slice(i,i+2).map(({id,seat,bot})=>({id,seat,bot}));
  if(pair.length===1){
   const seats=new Set(entrants.map(p=>p.seat));
   const seat=viewerSeats.find(seat=>!seats.has(seat));
   pair.push({id:audienceBot(seat).id,seat,bot:true});
  }
  pairs.push(pair);
 }
 return pairs;
}

export function fpsHeatRoster(roster,pair=[]){
 const humans=pair.map(p=>p.bot?null:roster.find(member=>member.id===p.id&&!member.inLobby));
 const occupied=new Set(humans.filter(Boolean).map(p=>p.seat));
 const audience=pair.map((entry,index)=>{
  if(humans[index])return humans[index];
  const seat=occupied.has(entry.seat)?viewerSeats.find(seat=>!occupied.has(seat)):entry.seat;
  occupied.add(seat);
  return audienceBot(seat);
 });
 return [...roster.filter(p=>p.team==='blue'),...audience];
}

// Keep the underlying 6v6 seats so switching formats never moves a returning member.
export function allianceVacancy(state,member){
 const reserved=state.allianceLineup?.filter(entry=>!entry.withdrawn)??[];
 const original=reserved.find(entry=>entry.id===member?.id);
 const open=state.players.filter(p=>p.kind==='bot'&&!reserved.some(entry=>entry.seat===p.seat&&entry.id!==member?.id));
 if(original)return open.find(p=>p.seat===original.seat);
 const blue=open.filter(p=>p.team==='blue'),red=open.filter(p=>p.team==='red');
 return open.find(p=>p.seat===member?.seat)??(member&&open.find(p=>p.team===member.team))??(blue.length>=red.length?blue[0]:red[0]);
}

export function fillSeats(state) {
 const existing = state.players;
 const players = [];
 for (const team of ['blue', 'red']) {
  for (let index = 0; index < 6; index++) {
   const seat = team + '-' + index;
   const occupant = existing.find(p => p.seat === seat);
   if (occupant) { players.push(occupant); continue; }
   const boss = team === 'red' && index === 0;
   players.push({id: crypto.randomUUID(), seat, name: boss ? '개나리' : '봇 ' + index,
    team, host: false, bot: true, kind: boss ? 'boss' : 'bot', ready: true});
  }
 }
 state.players = players;
}

// Upgrade existing waiting rooms once, keeping human memberships ahead of bots.
export function prepareRoster(state, now = Date.now()) {
 if (state.rosterVersion === 2 || state.phase !== 'lobby') return false;
 const host = state.players.find(p => p.host);
 host.team = 'blue'; host.seat = 'blue-0'; host.name = '요망';
 const boss = state.players.find(p => p.kind === 'boss');
 if (boss) { boss.team = 'red'; boss.seat = 'red-0'; }
 const humans = state.players.filter(p => !p.host && !p.bot);
 const counts = {blue: 0, red: 0};
 state.members ||= {};
 for (const p of humans) {
  if (counts[p.team] >= 5) p.team = p.team === 'blue' ? 'red' : 'blue';
  p.seat = p.team + '-' + (++counts[p.team]);
  p.resumeKey = p.token;
  p.lastSeen = now;
  state.members[p.resumeKey] = {id: p.id, name: p.name, team: p.team};
 }
 state.players = [host, ...(boss ? [boss] : []), ...humans];
 state.rosterVersion = 2;
 fillSeats(state);
 return true;
}

export function removeParticipant(state, player) {
 state.players = state.players.filter(p => p.id !== player.id);
 state.actions = state.actions.filter(a => a.playerId !== player.id);
 if (state.signals) delete state.signals[player.id];
 if (state.rosterVersion === 2) fillSeats(state);
}

export function expireParticipants(state, viewerId, now = Date.now()) {
 let changed = false;
 for (const p of [...state.players]) {
  if (p.bot || p.rehearsalBot || p.host || p.id === viewerId) continue;
  if (!p.lastSeen) { p.lastSeen = now; changed = true; continue; }
  if (now - p.lastSeen < DISCONNECT_MS) continue;
  removeParticipant(state, p);
  changed = true;
 }
 return changed;
}
