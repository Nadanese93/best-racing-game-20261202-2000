// Keyboard + mouse input. Keys are read as a live set; buttons are a list
// the HUD rebuilds every frame (title cards, START, RACE AGAIN), and a click
// dispatches to the button whose rectangle contains it.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.buttons = [];
    this.onButton = null; // (id, data) => void
    this.onKey = null; // (code) => void — for one-shot keys
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        this.keys.add(e.code);
        if (this.onKey) this.onKey(e.code);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      for (const b of this.buttons) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
          if (this.onButton) this.onButton(b.id, b.data);
          return;
        }
      }
    });
    window.addEventListener('blur', () => this.keys.clear());
  }

  // Driving input for the current frame: throttle, brake, steer.
  driving() {
    const k = this.keys;
    const throttle = k.has('ArrowUp') || k.has('KeyW') ? 1 : 0;
    const brake = k.has('ArrowDown') || k.has('KeyS') || k.has('Space') ? 1 : 0;
    let steer = 0;
    if (k.has('ArrowLeft') || k.has('KeyA')) steer -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) steer += 1;
    return { throttle, brake, steer };
  }

  clearButtons() {
    this.buttons = [];
  }
}
