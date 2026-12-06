import assert from 'node:assert/strict';
import {getEventListeners} from 'node:events';
import test from 'node:test';
import {waitForFpsIce} from '../dist/fps-ice.mjs';

const host='a=candidate:1 1 udp 123 peer.local 5000 typ host\r\n';
const relay='a=candidate:2 1 udp 111 192.0.2.1 5002 typ relay raddr 0.0.0.0 rport 0\r\n';
function gathering(t,sdp=''){
 t.mock.timers.enable({apis:['Date','setInterval']});
 t.mock.method(performance,'now',()=>Date.now());
 return Object.assign(new EventTarget(),{iceGatheringState:'gathering',localDescription:{sdp}});
}
function complete(pc){
 pc.iceGatheringState='complete';
 pc.dispatchEvent(new Event('icegatheringstatechange'));
}
function assertDetached(pc){
 assert.equal(getEventListeners(pc,'icecandidate').length,0);
 assert.equal(getEventListeners(pc,'icegatheringstatechange').length,0);
}

test('official offer can wait past four seconds for a relay and include alternative routes',async t=>{
 const pc=gathering(t,host);
 let finished=false;
 const gathered=waitForFpsIce(pc,false).then(()=>{finished=true;});
 t.mock.timers.tick(5200);
 await Promise.resolve();
 assert.equal(finished,false);
 pc.localDescription.sdp+=relay;
 pc.dispatchEvent(new Event('icecandidate'));
 await Promise.resolve();
 assert.equal(finished,false);
 pc.localDescription.sdp+='a=candidate:3 1 udp 110 192.0.2.2 5003 typ relay\r\n';
 complete(pc);
 await gathered;
 assertDetached(pc);
});

test('a usable relay is sent even if another route never completes gathering',async t=>{
 const pc=gathering(t,relay);
 const gathered=waitForFpsIce(pc,false);
 t.mock.timers.tick(1500);
 await gathered;
 assertDetached(pc);
});

test('a stalled peer with no allowed route fails without signaling and releases listeners',async t=>{
 const pc=gathering(t,host);
 const failed=assert.rejects(waitForFpsIce(pc,false));
 t.mock.timers.tick(30000);
 await failed;
 assertDetached(pc);
});

test('a superseded peer stops waiting even if close delivers no event',async t=>{
 const pc=gathering(t);
 const failed=assert.rejects(waitForFpsIce(pc,false));
 pc.signalingState='closed';
 t.mock.timers.tick(250);
 await failed;
 assertDetached(pc);
});

test('only a local rehearsal can signal a host candidate when gathering completes',async t=>{
 const pc=gathering(t,host);
 complete(pc);
 await assert.rejects(waitForFpsIce(pc,false));
 await waitForFpsIce(pc,true);
 assertDetached(pc);
});
