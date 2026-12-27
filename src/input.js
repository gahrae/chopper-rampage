// Mouse, keyboard and gamepad state, in logical game coordinates.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Input {
  // top: height of the header strip above the play area; the play area is W x H below it.
  constructor(canvas, W, H, top = 0) {
    this.canvas = canvas;
    this.W = W;
    this.H = H;
    this.top = top;
    this.x = W / 2;
    this.y = H - 120;
    this.fire = false;
    this.bomb = false;
    this.space = false;
    this.clicked = false;
    this.blurred = false;
    this.pressed = new Set();
    this.down = new Set();     // keys currently held
    this.locked = false;      // pointer lock active
    this.lockLost = false;    // pointer lock ended (Esc, alt-tab...)
    this.autoLock = false;    // request pointer lock on click
    this.sens = 1;
    this.pad = null;
    this.padActive = false;
    this.prevPad = {};

    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        const r = canvas.getBoundingClientRect();
        const k = (W / r.width) * this.sens;
        this.x = clamp(this.x + e.movementX * k, 0, W);
        this.y = clamp(this.y + e.movementY * k, 0, H);
      } else {
        const r = canvas.getBoundingClientRect();
        this.x = clamp(((e.clientX - r.left) / r.width) * W, 0, W);
        this.y = clamp(((e.clientY - r.top) / r.height) * (H + top) - top, 0, H);
      }
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.padActive = false;
    });
    // The whole window is the play area: clicks in the black borders count too, and the browser's
    // right-click menu never appears over the game (option menus and the dev panel still work normally).
    const onPanel = (e) => e.target && e.target.closest && e.target.closest('.panel');
    window.addEventListener('mousedown', (e) => {
      if (onPanel(e)) return;
      e.preventDefault();
      if (e.button === 0) this.fire = true;
      if (e.button === 2) { this.bomb = true; this.bombTap = true; }
      if (e.button === 1) this.pressed.add('Mouse1');
      else this.clicked = true;
      this.padActive = false;
      if (this.autoLock && !this.locked) this.requestLock();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) this.bomb = false;
    });
    window.addEventListener('contextmenu', (e) => { if (!onPanel(e)) e.preventDefault(); });
    window.addEventListener('wheel', (e) => {
      if (onPanel(e)) return;
      e.preventDefault();
      if (Math.abs(e.deltaY) > 2) this.pressed.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.panel')) return;
      if (e.code === 'Space') { this.space = true; this.bombTap = true; e.preventDefault(); }
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      if (e.code === 'Space') this.space = false;
    });
    window.addEventListener('blur', () => {
      this.fire = this.bomb = this.space = false;
      this.down.clear();
      this.blurred = true;
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked) {
        this.lockLost = true;
        this.fire = this.bomb = false;
      }
    });
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch { /* unsupported */ }
  }

  releaseLock() {
    if (this.locked) document.exitPointerLock();
  }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { this.pad = null; return; }
    const dz = (v) => (Math.abs(v || 0) < 0.18 ? 0 : v);
    const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const pad = {
      x: dz(gp.axes[0]), y: dz(gp.axes[1]),
      fire: b(0) || b(7),
      bomb: b(1) || b(6),
      swap: b(5),
      winch: b(2),
      start: b(9),
      smart: b(3),
      cycle: b(4),
    };
    if (pad.x || pad.y || pad.fire || pad.bomb || pad.start || pad.smart) this.padActive = true;
    if (pad.start && !this.prevPad.start) this.pressed.add('PadStart');
    if (pad.fire && !this.prevPad.fire) this.pressed.add('PadA');
    if (pad.smart && !this.prevPad.smart) this.pressed.add('PadY');
    if (pad.cycle && !this.prevPad.cycle) this.pressed.add('PadLB');
    if (pad.swap && !this.prevPad.swap) this.pressed.add('PadRB');
    if (pad.winch && !this.prevPad.winch) this.pressed.add('PadX');
    this.prevPad = pad;
    this.pad = pad;
  }

  get firing() { return this.fire || !!(this.padActive && this.pad && this.pad.fire); }
  // bombTap makes a very quick click still count for one update.
  get striking() { return this.bomb || this.space || this.bombTap || !!(this.padActive && this.pad && this.pad.bomb); }

  consumeClick() { const c = this.clicked; this.clicked = false; return c; }

  consumeKey(code) {
    if (this.pressed.has(code)) { this.pressed.delete(code); return true; }
    return false;
  }

  endFrame() { this.pressed.clear(); this.clicked = false; this.bombTap = false; }
}
