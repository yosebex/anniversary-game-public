import assert from 'node:assert/strict';
import {bindAimButtons} from '../dist/fps-scope.js';

const canvas = new EventTarget();
globalThis.window = new EventTarget();
let playing = true, weapon = 'sniper', firing = false;
const aim = bindAimButtons(canvas, {
  canPlay: () => playing,
  canScope: () => weapon === 'sniper',
  setFire: value => { firing = value; }
});
function mouse(target, type, button) {
  target.dispatchEvent(Object.assign(new Event(type), {button}));
}
mouse(canvas, 'mousedown', 2);
mouse(window, 'mouseup', 2);
assert.equal(aim.active, true, 'scope stays open after release');
mouse(canvas, 'mousedown', 0);
assert.equal(firing, true);
mouse(window, 'mouseup', 0);
assert.equal(aim.active, true, 'firing does not close scope');
mouse(canvas, 'mousedown', 2);
mouse(window, 'mouseup', 2);
assert.equal(aim.active, false, 'second right click closes scope');
aim.toggle();
assert.equal(aim.active, true);
aim.reset();
assert.equal(aim.active, false);
weapon = 'rifle';
mouse(canvas, 'mousedown', 2);
assert.equal(aim.active || firing, false);
aim.toggle();
assert.equal(aim.active, false);
playing = false;
mouse(canvas, 'mousedown', 0);
assert.equal(firing, false);
console.log('Scoped and unscoped mouse chords passed.');
