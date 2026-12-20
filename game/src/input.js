// Keyboard and mouse controls. Keys are tracked as a set; the mouse steers
// by offset from screen centre while it has moved recently, so a pilot can
// fly either way without a mode switch.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.mouseActiveUntil = 0;
    this.invertPitch = false;
    this.clicked = null;

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(key);
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', (event) => {
      this.mouseX = event.clientX / window.innerWidth;
      this.mouseY = event.clientY / window.innerHeight;
      this.mouseActiveUntil = performance.now() + 2600;
    });
    canvas.addEventListener('mousedown', (event) => {
      this.clicked = { x: event.clientX, y: event.clientY };
    });
  }

  down(...names) {
    return names.some((n) => this.keys.has(n));
  }

  wasPressed(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  endFrame() {
    this.pressed.clear();
    this.clicked = null;
  }

  // The control vector the flight model consumes this frame.
  controls() {
    let pitch = 0;
    let roll = 0;
    if (this.down('w', 'arrowup')) pitch += 1;
    if (this.down('s', 'arrowdown')) pitch -= 1;
    if (this.down('d', 'arrowright')) roll += 1;
    if (this.down('a', 'arrowleft')) roll -= 1;
    if (pitch === 0 && roll === 0 && performance.now() < this.mouseActiveUntil) {
      const dx = (this.mouseX - 0.5) * 2;
      const dy = (this.mouseY - 0.5) * 2;
      if (Math.abs(dx) > 0.08) roll = Math.max(-1, Math.min(1, dx * 1.5));
      if (Math.abs(dy) > 0.08) pitch = Math.max(-1, Math.min(1, -dy * 1.5));
    }
    if (this.invertPitch) pitch = -pitch;
    let throttleDelta = 0;
    if (this.down('shift', '=', '+')) throttleDelta += 0.55;
    if (this.down('control', '-', '_')) throttleDelta -= 0.55;
    return {
      pitch,
      roll,
      throttleDelta,
      boost: this.down(' '),
    };
  }
}
