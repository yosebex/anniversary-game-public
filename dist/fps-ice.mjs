const candidateWaitMs=30000,alternateRouteWaitMs=1500;

export function waitForFpsIce(pc,localRehearsal){
 const allowed=localRehearsal?/^a=candidate:[^\r\n]* typ host(?: |\r?$)/m:/^a=candidate:[^\r\n]* typ relay(?: |\r?$)/m;
 return new Promise((resolve,reject)=>{
  const started=performance.now();
  let firstCandidateAt;
  function check(){
   const now=performance.now();
   const closed=pc.signalingState==='closed'||pc.connectionState==='failed';
   const usable=allowed.test(pc.localDescription?.sdp??'');
   if(usable&&firstCandidateAt===undefined)firstCandidateAt=now;
   // We send one description. Give other TURN routes a moment to join the first
   // usable candidate, without waiting for every unreachable server to time out.
   const ready=usable&&now-firstCandidateAt>=alternateRouteWaitMs;
   if(!closed&&!ready&&pc.iceGatheringState!=='complete'&&now-started<candidateWaitMs)return;
   clearInterval(timer);
   pc.removeEventListener('icecandidate',check);
   pc.removeEventListener('icegatheringstatechange',check);
   if(!closed&&usable)resolve();
   else reject(new Error('사용할 수 있는 경기 연결 경로를 찾지 못했습니다.'));
  }
  // close() need not emit a state-change event on the closing peer.
  const timer=setInterval(check,250);
  pc.addEventListener('icecandidate',check);
  pc.addEventListener('icegatheringstatechange',check);
  check();
 });
}
