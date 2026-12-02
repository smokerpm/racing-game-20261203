// Keyboard and pointer input: arrows/WASD to drive, Space to boost, P to pause,
// M to mute, Enter/Space/click to confirm. Pointer steering (hold left or right
// half of the screen) and an on-screen BOOST button cover mouse and touch play.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_BOOST = 8;

/** Create the input state for a canvas. */
export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let pointerSteer = 0;
  let pointerThrottle = false;
  let pointerBoost = false;
  let pointerDown = false;

  function keyName(event) {
    return event.key.toLowerCase();
  }

  function onKeyDown(event) {
    const key = keyName(event);
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    keys.add(key);
    if (key === ' ' || key === 'enter') actions |= ACTION_CONFIRM;
    if (key === 'p' || key === 'escape') actions |= ACTION_PAUSE;
    if (key === 'm') actions |= ACTION_MUTE;
  }

  function onKeyUp(event) {
    keys.delete(keyName(event));
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * (canvas.width / rect.width), y: (event.clientY - rect.top) * (canvas.height / rect.height) };
  }

  function onPointerDown(event) {
    pointerDown = true;
    const pos = pointerPosition(event);
    // Bottom-right corner is the BOOST button; anywhere else steers by half.
    if (pos.x > 1080 && pos.y > 580) pointerBoost = true;
    else {
      pointerSteer = pos.x < 640 ? -1 : 1;
      pointerThrottle = true;
    }
    actions |= ACTION_CONFIRM;
  }

  function onPointerMove(event) {
    if (!pointerDown || pointerBoost) return;
    const pos = pointerPosition(event);
    pointerSteer = pos.x < 640 ? -1 : 1;
  }

  function onPointerUp() {
    pointerDown = false;
    pointerSteer = 0;
    pointerThrottle = false;
    pointerBoost = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  /** Driving input for this frame: steer -1..1, throttle/brake 0..1, boost held. */
  function input() {
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    const steer = (right ? 1 : 0) - (left ? 1 : 0) + pointerSteer;
    const throttle = keys.has('arrowup') || keys.has('w') || pointerThrottle ? 1 : 0;
    const brake = keys.has('arrowdown') || keys.has('s') ? 1 : 0;
    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle,
      brake,
      boost: keys.has(' ') || pointerBoost,
    };
  }

  /** Actions pressed since the last call (edge-triggered). */
  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  return { input, takeActions };
}
