const assert = require('node:assert/strict');
const test = require('node:test');
require('../dist/lab-core.js');
require('../dist/fps-layouts.js');
require('../dist/fps-core.js');
require('../dist/fps-online-core.js');

const roster = [
  {id: 'host', team: 'blue', name: '요망', host: true},
  {id: 'nari', team: 'blue', name: '나리', kind: 'boss'},
  {id: 'guest', team: 'red', name: '시청자', fpsPrimary: 'sniper'}
];
function start() {
  const match = new OnlineFPS.OnlineMatch(roster, 'host', 'studio', 11);
  match.advanceTo(3200);
  return match;
}

test('four personal slots keep independent ammo, reloads and firing profiles', () => {
  const match = start();
  const host = match.participantActors.get('host'), guest = match.participantActors.get('guest');
  const actor = id => match.snapshot().actors.find(a => a.roomId === id);
  assert.equal(match.settings.map, 'studio');
  assert.equal(match.snapshot().mode, 'studio');
  assert.equal(actor('host').weapon, 'rifle');
  assert.equal(actor('guest').primary, 'sniper');
  assert.ok(match.shoot(guest));
  assert.equal(actor('guest').ammo, 3);
  assert.equal(actor('host').ammo, 30);
  assert.ok(match.request('guest', 'equip:pistol'));
  assert.equal(actor('guest').ammo, 12);
  assert.equal(match.request('host', 'equip:sniper'), false);
  assert.equal(match.request('host', 'primary:knife'), false);
  match.advanceTo(4400);
  assert.ok(match.shoot(guest));
  assert.ok(match.request('guest', 'reload'));
  assert.equal(guest.reloadUntil, match.time + ArenaLab.fpsWeapons.pistol.reloadMs);
  assert.ok(match.request('guest', 'equip:knife'));
  assert.equal(guest.reloadUntil, 0);
  match.advanceTo(4800);
  assert.ok(match.shoot(guest));
  assert.equal(match.events.filter(e => e.type === 'shot').at(-1).weapon, 'knife');
  match.request('guest', 'equip:pistol');
  assert.equal(guest.ammo, 11);
  assert.ok(match.request('guest', 'reload'));
  match.advanceTo(6200);
  assert.equal(guest.ammo, 12);
  match.request('guest', 'equip:primary');
  assert.equal(guest.ammo, 3);
  assert.ok(match.request('guest', 'reload'));
  match.advanceTo(8200);
  assert.equal(guest.ammo, 4);
  match.request('guest', 'equip:grenade');
  match.advanceTo(8400);
  assert.ok(match.shoot(guest));
  assert.equal(guest.weapon, 'sniper');
  assert.equal(guest.grenade, 0);
  assert.equal(match.request('guest', 'grenade'), false);
  assert.equal(host.grenade, 1);
  assert.equal(match.time - match.countdown, 5400);
});

test('studio respawns with the chosen primary and tracks each elimination equally', () => {
  const match = start();
  const host = match.participantActors.get('host'), nari = match.participantActors.get('nari');
  const guest = match.participantActors.get('guest');
  const serial = nari.spawnSerial;
  assert.ok(match.request('nari', 'primary:sniper'));
  assert.equal(nari.primary, 'rifle');
  assert.equal(nari.weapon, 'rifle');
  assert.equal(match.snapshot().actors.find(a=>a.roomId==='nari').nextPrimary, 'sniper');
  assert.ok(match.request('nari', 'primary:rifle'));
  assert.equal(nari.nextPrimary, 'rifle');
  assert.ok(match.request('nari', 'primary:sniper'));
  assert.ok(match.request('nari', 'equip:pistol'));
  assert.ok(match.request('nari', 'grenade'));
  match.damage(host.id, guest, 20);
  match.damage(nari.id, guest, 100);
  assert.equal(match.teamScore, 1);
  assert.equal(host.stats.assists, 1);
  const rows=match.resultRows();
  assert.equal(rows.find(row=>row.id==='guest').damageTaken, 100);
  assert.equal(rows.find(row=>row.id==='host').damageDealt, 20);
  assert.equal(rows.find(row=>row.id==='nari').damageDealt, 80);
  assert.equal(match.snapshot().actors.find(a=>a.roomId==='guest').stats.damageTaken, 100);
  assert.equal(nari.stats.kills, 1);
  match.advanceTo(4600);
  match.damage(guest.id, nari, 100);
  assert.equal(match.aiScore, 1);
  assert.equal(nari.stats.deaths, 1);
  assert.equal(match.request('nari', 'equip:knife'), false);
  match.advanceTo(5200);
  assert.equal(nari.spawnSerial, serial + 1);
  assert.equal(nari.weapon, 'sniper');
  assert.equal(nari.ammo, 4);
  assert.equal(nari.grenade, 1);
  assert.equal(match.playMs, 300000);
  match.advanceTo(match.duration);
  assert.equal(match.status, 'finished');
  assert.equal(match.winner, 'draw');
});

test('mobile crosshair uses the received actor loadout and bots can change slots', () => {
  const match = start();
  match.map.walls = [];
  match.map.overhangs = [];
  const host = match.participantActors.get('host'), guest = match.participantActors.get('guest');
  Object.assign(host, {x: 0, z: 0});
  Object.assign(guest, {x: 0, z: -5});
  const aiming = () => {
    const actors = match.snapshot().actors.filter(a => a.roomId === 'guest' || a.roomId === 'host');
    return match.crosshairEnemy(actors[0], actors, match.time, {x: 0, y: 1.5, z: 0}, {x: 0, y: 0, z: -1});
  };
  assert.ok(aiming());
  match.request('host', 'equip:knife');
  assert.equal(aiming(), false);
  match.selectBotWeapon(guest, host);
  assert.equal(guest.weapon, 'pistol');
  match.advanceTo(match.time + 400);
  guest.onlineBot = true;
  guest.z = -.9;
  match.advanceTo(match.time + 20);
  assert.equal(guest.weapon, 'knife');
});

test('online team score counts kills through the three-minute playing window', async () => {
  const {fpsOnlinePlayMs,fpsOnlineCountdownMs,summarizeFpsKda}=await import('../dist/fps-kda.mjs');
  const roster=[
    {id:'host',name:'요망',seat:'blue-0',team:'blue',host:true},
    {id:'guest',name:'시청자',seat:'red-0',team:'red'}
  ];
  const rules={playMs:fpsOnlinePlayMs,countdownMs:fpsOnlineCountdownMs,summarize:summarizeFpsKda};
  const match=new OnlineFPS.OnlineMatch(roster,'host','grenade',1,rules);
  assert.equal(match.duration,183000);
  const [host,guest]=match.actors;
  Object.assign(host.stats,{kills:9,deaths:8,assists:0});
  Object.assign(guest.stats,{kills:8,deaths:9,assists:3});
  match.teamScore=9;match.aiScore=8;
  match.advanceTo(match.duration-20);
  assert.equal(match.status,'running');
  match.advanceTo(match.duration);
  assert.equal(match.winner,'humans');
  assert.equal(summarizeFpsKda([{team:'blue',kills:1,deaths:0,assists:0},{team:'red',kills:2,deaths:2,assists:0}]).winner,'red');
  assert.equal(summarizeFpsKda([{team:'blue',kills:4,deaths:1,assists:7},{team:'red',kills:4,deaths:8,assists:0}]).winner,'draw');
});
