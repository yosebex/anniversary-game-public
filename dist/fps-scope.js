export const normalFov = 76;
export const scopeFov = 32;
export const scopeSensitivity = Math.tan(scopeFov * Math.PI / 360) / Math.tan(normalFov * Math.PI / 360);

export function bindAimButtons(canvas, {canPlay, canScope, setFire}) {
  let toggled = false;

  canvas.addEventListener('mousedown', event => {
    if (!canPlay() || event.sourceCapabilities?.firesTouchEvents) return;
    if (event.button === 0) setFire(true);
    if (event.button === 2 && canScope()) {
      toggled = !toggled;
    }
  });
  window.addEventListener('mouseup', event => {
    if (event.button === 0) setFire(false);
  });
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') toggled = false;
  });

  return {
    get active() { return toggled; },
    toggle() { if (canPlay() && canScope()) toggled = !toggled; },
    reset() { toggled = false; }
  };
}
