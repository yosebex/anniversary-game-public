const nicknames=['연습생 유자','연습생 모래','연습생 별밤','연습생 여울','연습생 바다','연습생 새벽','연습생 구름','연습생 보리','연습생 노을','연습생 수풀'];

// These seats register through the same room and event APIs as a viewer. The
// local game simulations play their turns, so they need no extra browser tabs.
export async function startAudience({count,join,host}){
 const initial=await host.state();
 const occupied=new Set(initial.players.map(p=>p.name));
 const names=nicknames.filter(name=>!occupied.has(name)).slice(0,count);
 if(names.length!==count)throw Error('리허설 참가자 명단을 구성하지 못했습니다.');
 const actors=new Map();
 for(const [index,name] of names.entries()){
  const actor=await join(name,{rehearsalBot:true});
  actors.set(actor.session.playerId,actor);
  if(index%3!==2)await actor.post('event',{action:'predict',name,team:index%2?'ai':'viewers'});
 }

 let running=true,timer,stage,stageAt;
 async function ready(){
  const room=await host.state();
  const rest=room.wordReadiness??room.roundReadiness;
  if(room.phase!=='lobby'&&(!rest||rest.started))return;
  const current=room.phase==='lobby'?'lobby/'+room.game+'/'+room.matchFormat:room.matchId+'/'+rest.round;
  if(stage!==current){stage=current;stageAt=Date.now();}
  const confirmed=new Set(rest?.ids);
  for(const [index,p] of room.players.entries()){
   const actor=actors.get(p.id);
   if(!running||!actor||p.inLobby||Date.now()-stageAt<250+index*180)continue;
   if(room.phase==='lobby'&&!p.ready)await actor.post('ready',{ready:true});
   else if(rest&&!confirmed.has(p.id))await actor.post('round-ready',{matchId:room.matchId,round:rest.round,ready:true});
  }
 }
 async function poll(){
  try{await ready();}catch{/* A room change or an operator removing a seat can race its ready message. */}
  if(running){timer=setTimeout(poll,1200);timer.unref();}
 }
 void poll();
 return ()=>{running=false;clearTimeout(timer);};
}
