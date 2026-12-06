(function(root){
 'use strict';
 const angle=n=>Math.atan2(Math.sin(n),Math.cos(n));
 const zones=Object.freeze([{id:'north',name:'북쪽 · 주황 게이트',color:'#ffaf79'},{id:'south',name:'남쪽 · 초록 게이트',color:'#c4f378'},{id:'west',name:'서쪽 · 파란 통로',color:'#8dcfff'},{id:'east',name:'동쪽 · 보라 통로',color:'#d2afff'},{id:'center',name:'중앙 교차로',color:'#e6e8cc'}]);
 const cabinZones=[{id:'forward',name:'앞쪽 객실',color:'#c7dbed'},{id:'aft',name:'뒤쪽 객실',color:'#dfc78f'},{id:'left-window',name:'왼쪽 창가',color:'#b3d8ed'},{id:'right-window',name:'오른쪽 창가',color:'#b3d8ed'},{id:'lounge',name:'중앙 라운지',color:'#e5dfca'}];
 const marketZones=[{id:'gate',name:'숭례문 쪽',color:'#e8d7b0'},{id:'entrance',name:'시장 입구',color:'#dfbb81'},{id:'clothing',name:'포목 골목',color:'#b8d4db'},{id:'food',name:'먹거리 골목',color:'#e6b38a'},{id:'market-center',name:'중앙 매대',color:'#d6dfb4'}];
 function zoneAt(x,z,map){if(map?.zones){const found=map.zones.find(v=>x>=(v.minX??-Infinity)&&x<=(v.maxX??Infinity)&&z>=(v.minZ??-Infinity)&&z<=(v.maxZ??Infinity));if(found)return found;}if(map?.id==='namdaemun-lanes-v2')return z< -9?marketZones[0]:z>9?marketZones[1]:x< -6?marketZones[2]:x>6?marketZones[3]:marketZones[4];if(map?.id==='airforce-arcade-v1')return z< -9?cabinZones[0]:z>9?cabinZones[1]:x< -6?cabinZones[2]:x>6?cabinZones[3]:cabinZones[4];return z< -6?zones[0]:z>6?zones[1]:x< -6?zones[2]:x>6?zones[3]:zones[4];}
 class CombatFeedback{
  constructor(){this.cursor=0;this.hit=null;this.kill=null;this.death=null;this.respawn=null;this.hurt=null;this.shield=null;this.lastEvent=null;this.total={hits:0,kills:0,deaths:0,hurts:0};}
  consume(events,now){const cues=[];for(;this.cursor<events.length;this.cursor++){const e=events[this.cursor];if(now-e.at>2000)continue;const recent=now-e.at<=450;
    if(e.type==='shot'&&recent)cues.push({kind:e.actor===0?'shot':'remoteShot',event:e});
    if(e.type==='blast'&&recent)cues.push({kind:'blast',event:e});
    if(e.type==='reload'&&recent)cues.push({kind:e.actor===0?'reload':'remoteReload',event:e});
    if(e.type==='grenade'&&recent)cues.push({kind:e.actor===0?'grenade':'remoteGrenade',event:e});
    if(e.type==='shield-hit'&&e.actor===0){this.shield=e;this.lastEvent={at:e.at,kind:'shield',text:'리스폰 보호 중 · 피해 없음'};if(recent)cues.push({kind:'shield',event:e});}
    if(e.type==='damage'){
     if(e.actor===0){const prior=this.hit,same=prior&&e.at-prior.at<=170&&prior.spawn===e.spawn&&prior.target===e.target&&prior.head===e.head&&prior.kind===e.kind;this.hit={...e,amount:e.amount+(same?prior.amount:0)};this.total.hits++;this.lastEvent={at:e.at,kind:e.head?'head':'hit',text:(e.target==='ai'?'보스':'적군')+(e.head?' 헤드샷':' 명중')+' · 피해 '+e.amount};if(recent)cues.push({kind:e.head?'head':'hit',event:e});}
     if(e.target===0){this.hurt=e;this.total.hurts++;this.lastEvent={at:e.at,kind:'hurt',text:'피격 · 체력 −'+e.amount};if(recent)cues.push({kind:'hurt',event:e});}
    }
    if(e.type==='kill'){
     if(e.actor===0){this.kill={...e,assist:false};this.total.kills++;this.lastEvent={at:e.at,kind:'kill',text:(e.target==='ai'?'보스 처치':'적군 봇 처치')+' · 인간 팀 +'+e.points};if(recent)cues.push({kind:'kill',event:e});}
     else if(e.assists?.includes(0)){this.kill={...e,assist:true};this.lastEvent={at:e.at,kind:'assist',text:'처치 도움 · 인간 팀 +'+e.points};if(recent)cues.push({kind:'assist',event:e});}
     if(e.target===0){this.death=e;this.total.deaths++;this.lastEvent={at:e.at,kind:'death',text:'처치당했어 · AI +'+e.points};if(recent)cues.push({kind:'death',event:e});}
    }
    if(e.type==='respawn'&&e.actor===0)this.respawn=e;
   }
   return cues.filter(c=>!(c.kind==='hurt'&&this.death?.at===c.event.at));
  }
  view(now,yaw=0){const alive=(e,ms)=>!!e&&now>=e.at&&now-e.at<ms;let bearing=0;if(this.hurt){const e=this.hurt,dx=e.sourceX-e.x,dz=e.sourceZ-e.z;bearing=angle(yaw-Math.atan2(-dx,-dz));}
   return {hit:alive(this.hit,340)?this.hit:null,kill:alive(this.kill,1200)?this.kill:null,death:alive(this.death,1800)?this.death:null,respawn:alive(this.respawn,2200)?this.respawn:null,hurt:alive(this.hurt,480)&&(!this.death||this.hurt.at>this.death.at)?this.hurt:null,shield:alive(this.shield,600)?this.shield:null,lastEvent:alive(this.lastEvent,2400)?this.lastEvent:null,bearing};}
 }
 function deathView(death,now){
  if(!death?.sourcePosition || now<death.at || now-death.at>=450)return null;
  const source=death.sourcePosition,dx=source.x-death.x,dz=source.z-death.z;
  const distance=Math.hypot(dx,dz);
  const turn=distance>.001?angle(Math.atan2(-dx,-dz)-death.yaw):0;
  const targetPitch=Math.atan2(source.y-death.eyeY,Math.max(.001,distance));
  const t=Math.min(1,(now-death.at)/210),ease=t*t*(3-2*t);
  const sides=['정면','왼쪽 앞','왼쪽','왼쪽 뒤','뒤쪽','오른쪽 뒤','오른쪽','오른쪽 앞'];
  return {yaw:death.yaw+turn*ease,pitch:death.pitch+(targetPitch-death.pitch)*ease,
   side:sides[(Math.round(turn/(Math.PI/4))+8)%8]};
 }
 function respawnVeil(death,now){if(!death)return 0;const age=now-death.at;if(age<0||age>=650)return 0;return age<340?0:age<450?(age-340)/110:1-(age-450)/200;}
 root.ArenaFeedback={CombatFeedback,zoneAt,zones,respawnVeil,deathView};
})(globalThis);
