// Tiny synthesised sound effects (Web Audio), no sound files needed.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vol = 0.5;
    this.pan = 0;      // -1 left .. 1 right, applies to the next sound played
    this.dist = 0;     // distance from the gunship, muffles and quietens the next sound
    this.listener = null;
  }

  // Route a sound through a stereo panner set from this.pan.
  // Route a sound: stereo position, then a low-pass and level drop with distance, plus some reverb.
  out(wet = 0) {
    let node = this.master;
    if (this.dist > 150) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = Math.max(700, 16000 * Math.exp(-this.dist / 380));
      const g = this.ctx.createGain();
      g.gain.value = Math.max(0.3, 1 - this.dist / 1600);
      lp.connect(g).connect(this.master);
      node = lp;
    }
    if (this.pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, this.pan));
      p.connect(node);
      node = p;
    }
    if (wet > 0) {
      const send = this.ctx.createGain();
      send.gain.value = wet;
      send.connect(this.reverb);
      const split = this.ctx.createGain();
      split.connect(node);
      split.connect(send);
      return split;
    }
    return node;
  }

  at(x, y, W = 1280) {
    this.pan = (x / W) * 2 - 1;
    this.dist = this.listener && y !== undefined ? Math.hypot(x - this.listener.x, y - this.listener.y) : 0;
    return this;
  }

  // Continuous rotor thump; speed 0..1 raises its rate and pitch a little.
  rotor(on, speed = 0) {
    if (!this.ctx) return;
    if (on && !this.rotorNode) {
      const c = this.ctx;
      const src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 260;
      f.Q.value = 1.2;
      const g = c.createGain();
      g.gain.value = 0;
      const lfo = c.createOscillator();
      lfo.frequency.value = 16;
      const depth = c.createGain();
      depth.gain.value = 0.05;
      lfo.connect(depth).connect(g.gain);
      src.connect(f).connect(g).connect(this.master);
      src.start();
      lfo.start();
      this.rotorNode = { src, f, g, lfo, depth };
    }
    if (!on && this.rotorNode) {
      const r = this.rotorNode;
      r.src.stop();
      r.lfo.stop();
      r.g.disconnect();
      this.rotorNode = null;
    }
    if (on && this.rotorNode) {
      const r = this.rotorNode, t = this.ctx.currentTime;
      r.lfo.frequency.setTargetAtTime(15 + speed * 6, t, 0.1);
      r.f.frequency.setTargetAtTime(240 + speed * 120, t, 0.1);
      r.depth.gain.setTargetAtTime(0.05, t, 0.1);
    }
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.vol;
      // A compressor glues loud moments together without clipping.
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // Reverb: a convolver with a decaying noise impulse, for the big outdoor booms.
      this.reverb = this.ctx.createConvolver();
      const ir = this.ctx.createBuffer(2, Math.floor(this.ctx.sampleRate * 1.8), this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const a = ir.getChannelData(ch);
        for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / a.length, 3);
      }
      this.reverb.buffer = ir;
      // A soft-clipping bus gives explosions grit and weight.
      this.crunch = this.ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2); }
      this.crunch.curve = curve;
      this.crunch.oversample = '2x';
      const cg = this.ctx.createGain();
      cg.gain.value = 0.7;
      this.crunch.connect(cg).connect(this.master);
      // Brown-ish noise (heavier low end) for rumbles.
      this.brownBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const bd = this.brownBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; bd[i] = last * 3.5; }
      const rg = this.ctx.createGain();
      rg.gain.value = 0.5;
      this.reverb.connect(rg).connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.vol = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.vol;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.vol;
    return this.muted;
  }

  tone(f0, f1, dur, type = 'square', vol = 0.1, delay = 0, wet = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out(wet));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol, f0, f1, delay = 0, wet = 0, type = 'lowpass') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out(wet));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // Noise through the crunch bus (brown noise when low is set), for explosions.
  rumble(dur, vol, f0, f1, delay = 0, wet = 0, low = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = low ? this.brownBuf : this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const pre = this.out(wet);
    src.connect(f).connect(g);
    g.connect(this.crunch);
    g.connect(pre);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // A thump: a sine dropping fast in pitch, the body of every explosion.
  kick(f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.crunch);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // Bits of debris pattering down after a blast.
  debris(n, spread, vol) {
    for (let i = 0; i < n; i++) this.noise(0.03 + Math.random() * 0.04, vol * (0.5 + Math.random() * 0.5), 2500 + Math.random() * 3000, 800, 0.25 + Math.random() * spread, 0, 'bandpass');
  }

  done() { this.pan = 0; this.dist = 0; }

  // Each kind of target dies with its own sound, on top of the blast.
  kill(kind) {
    if (kind === 'tank' || kind === 'ftank' || kind === 'samtruck') {
      // a heavy metal clank, then the turret ringing as it flies off
      this.tone(320, 300, 0.18, 'square', 0.06); this.tone(1240, 1180, 0.5, 'triangle', 0.04, 0.05); this.kick(90, 30, 0.6, 0.4, 0.04);
    } else if (kind === 'truck' || kind === 'supply' || kind === 'jeep' || kind === 'boxcar' || kind === 'flatcar' || kind === 'loco') {
      // crunching sheet metal and glass
      this.noise(0.25, 0.16, 2200, 600, 0, 0, 'bandpass'); for (let i = 0; i < 5; i++) this.tone(2400 + Math.random() * 2000, 1800, 0.05, 'triangle', 0.02, 0.05 + i * 0.04);
    } else if (kind === 'fuel' || kind === 'tanker' || kind === 'oiltank' || kind === 'drum' || kind === 'pumpjack') {
      // a deep whump as the fuel goes up
      this.kick(70, 25, 1.1, 0.7); this.rumble(1.6, 0.4, 500, 60, 0.04, 0.5);
    } else if (kind === 'soldier') {
      this.noise(0.05, 0.05, 1800, 900, 0, 0, 'bandpass');
    } else if (kind === 'bunker' || kind === 'aa' || kind === 'flak' || kind === 'sam' || kind === 'radar') {
      // concrete and steel collapsing
      this.rumble(0.8, 0.3, 900, 80, 0.05, 0.3); this.debris(6, 0.6, 0.06);
    }
    this.done();
  }

  // An enemy missile passing close.
  nearMiss() { this.noise(0.45, 0.3, 300, 4000, 0, 0.1, 'bandpass'); this.noise(0.3, 0.15, 4000, 500, 0.15, 0, 'bandpass'); this.done(); }

  // A short collect chord.
  collect() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.35 - i * 0.04, i % 2 ? 'triangle' : 'square', 0.04, i * 0.015)); this.tone(1568, 2093, 0.2, 'sine', 0.03, 0.08); this.done(); }

  // Victory stings: op = operation complete, boss = boss down, sector = sector clear.
  sting(kind) {
    const seq = {
      op: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.12], [1047, 0.3, 0.5]],
      boss: [[392, 0, 0.15], [392, 0.15, 0.15], [392, 0.3, 0.15], [523, 0.45, 0.4], [466, 0.85, 0.15], [523, 1.0, 0.15], [784, 1.15, 0.7]],
      sector: [[523, 0, 0.18], [659, 0.18, 0.18], [784, 0.36, 0.18], [1047, 0.54, 0.25], [988, 0.8, 0.15], [1047, 0.95, 0.8]],
    }[kind] || [];
    for (const [f, d, len] of seq) {
      this.tone(f, f, len, 'square', 0.05, d, 0.2);
      this.tone(f / 2, f / 2, len, 'triangle', 0.06, d);
      this.tone(f * 1.5, f * 1.5, len * 0.8, 'triangle', 0.02, d);
    }
    this.done();
  }
  // Cannon: a short crack with a little low punch.
  shoot() {
    this.noise(0.05, 0.07, 7000, 1800, 0, 0, 'highpass');
    this.tone(220, 90, 0.05, 'square', 0.025);
    this.tone(1300, 500, 0.03, 'square', 0.012);
  }
  // Each strike weapon has its own launch.
  launch(type = 'missile') {
    if (type === 'buster') { this.tone(260, 120, 0.25, 'square', 0.08); this.tone(1400, 380, 1.2, 'sine', 0.05, 0.15); }
    else if (type === 'cluster') { this.tone(420, 200, 0.3, 'triangle', 0.09); this.noise(0.15, 0.06, 5000, 2000, 0, 0, 'highpass'); }
    else if (type === 'napalm') { this.tone(300, 250, 0.4, 'triangle', 0.07); for (let i = 0; i < 4; i++) this.noise(0.07, 0.04, 1500, 900, i * 0.1); }
    else if (type === 'guided') { this.tone(520, 160, 0.35, 'triangle', 0.08); for (let i = 0; i < 3; i++) this.tone(1900, 1900, 0.05, 'square', 0.035, 0.2 + i * 0.15); }
    else { this.noise(0.08, 0.12, 6000, 2000, 0, 0, 'highpass'); this.tone(180, 70, 0.15, 'square', 0.05); this.noise(0.6, 0.08, 1200, 3800, 0.03, 0.1, 'bandpass'); }
    this.done();
  }
  // ... and its own detonation.
  blast(type = 'missile') {
    if (type === 'buster') {
      // Deep, heavy: a sub thump, a crack, a long rolling rumble and falling debris.
      this.kick(110, 28, 1.3, 0.8);
      this.noise(0.12, 0.45, 9000, 1500, 0, 0.2, 'highpass');
      this.rumble(2.2, 0.6, 900, 35, 0.01, 0.6);
      this.rumble(1.4, 0.25, 3000, 200, 0.03, 0.3, false);
      this.debris(10, 1.2, 0.07);
    } else if (type === 'bomblet') {
      // Sharp pops that overlap into a ripple across the area.
      const d = Math.random() * 0.05;
      this.kick(180, 60, 0.18, 0.28, d);
      this.noise(0.06, 0.22, 8000, 1500, d, 0, 'highpass');
      this.rumble(0.35, 0.22, 2400, 120, d, 0.2, false);
    } else if (type === 'napalm') {
      // A whump as it ignites, then a roaring, crackling burn.
      this.kick(90, 40, 0.6, 0.45);
      this.rumble(0.5, 0.35, 600, 120, 0, 0.3);
      this.noise(2.2, 0.28, 400, 1800, 0.05, 0.3, 'bandpass');
      for (let i = 0; i < 14; i++) this.noise(0.04, 0.09, 6000, 2500, 0.2 + Math.random() * 1.8, 0, 'highpass');
    } else {
      this.kick(140, 34, 0.7, 0.6);
      this.noise(0.08, 0.35, 8000, 1500, 0, 0.15, 'highpass');
      this.rumble(1.1, 0.45, 1600, 45, 0.01, 0.4);
      this.debris(5, 0.7, 0.05);
    }
    this.done();
  }
  pop() { this.noise(0.08, 0.2, 6000, 1500, 0, 0, 'highpass'); this.tone(700, 300, 0.08, 'square', 0.05); this.done(); }
  // Rocket pod salvo: an ignition thump and a tearing hiss.
  pod() {
    this.kick(160, 70, 0.12, 0.18);
    this.noise(0.04, 0.14, 7000, 2500, 0, 0, 'highpass');
    this.noise(0.45, 0.1, 1500, 4500, 0.02, 0.1, 'bandpass');
    this.done();
  }
  select() { this.tone(1200, 1500, 0.04, 'square', 0.03); this.done(); }
  bonus() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.1, 'square', 0.05, i * 0.06)); this.done(); }
  crumble() { this.noise(1.2, 0.25, 500, 80, 0, 0.3); for (let i = 0; i < 6; i++) this.noise(0.06, 0.1, 2500, 600, Math.random() * 0.8); this.done(); }
  zap() { for (let i = 0; i < 7; i++) this.noise(0.04, 0.12, 8000, 3000, Math.random() * 0.5, 0, 'highpass'); this.tone(120, 118, 0.5, 'sawtooth', 0.04); this.done(); }
  flood() { this.noise(3.5, 0.35, 900, 200, 0, 0.5); this.noise(3, 0.2, 3000, 1200, 0.1, 0, 'bandpass'); this.done(); }
  crackle() { for (let i = 0; i < 3; i++) this.noise(0.04, 0.05, 4000, 1500, Math.random() * 0.3, 0, 'highpass'); this.done(); }
  whoosh() { this.noise(0.5, 0.12, 400, 3000, 0, 0, 'bandpass'); this.done(); }
  // A bullet hitting metal: a short ping over a click.
  hit() { this.tone(1900 + Math.random() * 600, 1200, 0.06, 'triangle', 0.045); this.noise(0.03, 0.08, 5000, 2000, 0, 0, 'highpass'); this.done(); }
  thump() { this.tone(170, 60, 0.12, 'square', 0.035); this.done(); }
  rocket() { this.noise(0.08, 0.06, 6000, 2000, 0, 0, 'highpass'); this.noise(0.8, 0.07, 3000, 900, 0.02, 0.1, 'bandpass'); this.done(); }
  boom(big = false) {
    this.kick(big ? 120 : 170, big ? 30 : 45, big ? 1.0 : 0.4, big ? 0.6 : 0.35);
    this.noise(big ? 0.1 : 0.06, big ? 0.3 : 0.2, 8000, 1500, 0, 0.1, 'highpass');
    this.rumble(big ? 1.6 : 0.6, big ? 0.5 : 0.3, big ? 1300 : 1900, 40, 0.01, big ? 0.5 : 0.25);
    if (big) this.debris(7, 1, 0.06);
    this.done();
  }
  refuel() { this.tone(500, 520, 0.05, 'triangle', 0.04); this.done(); }
  warn() { this.tone(440, 430, 0.12, 'square', 0.05); this.done(); }
  thunder() { this.noise(2.2, 0.35, 600, 40); this.done(); }
  lock() { this.tone(1760, 1700, 0.07, 'square', 0.05); this.done(); }
  splash() { this.noise(0.5, 0.15, 3000, 300); this.done(); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, f * 1.01, 0.09, 'square', 0.06, i * 0.07)); this.done(); }
  die() { this.boom(true); this.tone(420, 40, 1.1, 'sawtooth', 0.1); this.done(); }
}
