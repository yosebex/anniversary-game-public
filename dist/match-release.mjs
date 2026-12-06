// A match stays on the browser and server rules it started with.
export const currentRelease='broadcast-final-1';
const legacyRelease='v250',legacyBase='/release-v250/';
const clientRelease=location.pathname.startsWith(legacyBase)?legacyRelease:currentRelease;
export const releaseHeaders={'X-Arena-Client':clientRelease};
const roomReleases=new WeakMap();

export async function readRoomResponse(response){
 const room=await response.json(),release=response.headers.get('X-Arena-Release');
 if(response.ok&&room?.players&&release)roomReleases.set(room,release);
 return room;
}

export function switchRoomRelease(room,beforeNavigate){
 const release=roomReleases.get(room);
 if(!release||release===clientRelease)return false;
 let target;
 if(release===legacyRelease){
  const fps=room.phase==='playing'&&room.game==='fps'&&!room.match?.finals;
  target=legacyBase+(fps?'fps-online.html':'lobby.html');
 }else if(release===currentRelease){
  target='/lobby.html?v='+currentRelease;
 }else{return false;}
 beforeNavigate?.();
 location.replace(target);
 return true;
}
