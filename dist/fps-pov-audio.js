const audibleActions = new Set(['step','jump','land','equip','cloth','shot','reload','grenade']);

// A viewer hears the selected seat's actions. The packet contains no world positions.
export function broadcastPovSound(peers, actor, kind, event, send) {
 if (actor?.roomTeam !== 'red' || !audibleActions.has(kind)) return;
 for (const rec of peers.values()) {
  if (!rec.spectator || rec.watchId !== actor.roomId || rec.channel.bufferedAmount > 60000) continue;
  send(rec.channel,{type:'pov-sound',id:actor.roomId,kind,weapon:event.weapon ?? actor.weapon,
   surface:event.surface,crouching:event.crouching,sprinting:event.sprinting,knifeOutcome:event.knifeOutcome,
   duration:kind === 'reload' ? event.until - event.at : undefined});
 }
}

export function receivePovSound(data, selectedId, audio) {
 if (data.id !== selectedId || !audibleActions.has(data.kind)) return;
 if (data.kind === 'equip') audio.stopReload(selectedId);
 audio.play(data.kind,{...data,actor:selectedId,at:0,until:data.duration});
}
