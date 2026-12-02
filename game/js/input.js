// input.js — keyboard + mouse state for Duskline Ridge GP.
// One job: turn raw key / pointer events into a clean driving state.

export const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered: consumed by the game each frame
  let muted = false;

  function isDriveKey(code) {
    return code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      DRIVE_KEYS.includes(code);
  }

  window.addEventListener('keydown', (event) => {
    if (isDriveKey(event.code)) event.preventDefault();
    if (!event.repeat) pressed.add(event.code);
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  function down(...codes) {
    return codes.some((c) => keys.has(c));
  }

  return {
    // Continuous driving state, read every frame.
    get throttle() { return down('ArrowUp', 'KeyW') ? 1 : 0; },
    get brake() { return down('ArrowDown', 'KeyS') ? 1 : 0; },
    get steer() {
      let s = 0;
      if (down('ArrowLeft', 'KeyA')) s -= 1;
      if (down('ArrowRight', 'KeyD')) s += 1;
      return s;
    },
    get drift() { return down('Space'); },
    get boost() { return down('ShiftLeft', 'ShiftRight'); },
    // Edge-triggered one-shot actions; the game calls take() once per frame.
    take(code) {
      if (pressed.has(code)) { pressed.delete(code); return true; }
      return false;
    },
    get muted() { return muted; },
    toggleMute() { muted = !muted; return muted; },
  };
}

// Wire a button (mouse or touch) to a callback; returns the element.
export function wireButton(id, onClick) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', onClick);
  return el;
}
