// Keyboard and pointer input. Held keys give a movement vector; one-shot presses
// (swing, eat, build, pause) are queued as flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. The mouse aims:
// its screen position is converted to world coordinates by main.js each frame.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_EAT = 4;
export const ACTION_CANCEL = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP']);
const EAT = new Set(['KeyF']);
const CANCEL = new Set(['Escape']);
const MUTE = new Set(['KeyM']);
const BUILD_KEYS = new Set(['Digit1', 'Digit2', 'Digit3']);

export function createInput(target) {
  const held = { up: false, down: false, left: false, right: false };
  let actions = 0;
  let buildKey = null;
  let mouse = { x: 0, y: 0, inside: false };
  let swingQueued = false;
  let muteQueued = false;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (CANCEL.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CANCEL;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) muteQueued = true;
    } else if (BUILD_KEYS.has(event.code)) {
      if (!event.repeat) buildKey = event.code;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    held.up = false;
    held.down = false;
    held.left = false;
    held.right = false;
  });

  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, inside: true };
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top, inside: true };
    if (event.button === 0) swingQueued = true;
    else if (event.button === 2) actions |= ACTION_CANCEL;
    event.preventDefault();
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Normalised movement vector from held keys. */
    move() {
      const x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      const y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    mouse() { return mouse; },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeSwing() { const s = swingQueued; swingQueued = false; return s; },
    takeMute() { const m = muteQueued; muteQueued = false; return m; },
    takeBuildKey() { const b = buildKey; buildKey = null; return b; },
  };
}
