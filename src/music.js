// Chopper Rampage music: a small multi-channel sequencer. Every tune here is an original composition.
// A song is a list of sections; each section has one chord per bar (or 'F|G' to split a bar), a lead line
// written in eighth notes ('A4', '.' to hold, '-' rest, 'E5/D5' for two sixteenths), and styles for the
// bass, arpeggio, drums and pad. The arpeggio and bass follow the chords automatically.

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const midi = (n) => { const m = /^([A-G][#b]?)(\d)$/.exec(n); return NOTE[m[1]] + (Number(m[2]) + 1) * 12; };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], dim: [0, 3, 6], 5: [0, 7] };
function chord(name) {
  const m = /^([A-G][#b]?)(.*)$/.exec(name);
  return { root: NOTE[m[1]], tones: QUAL[m[2]] ?? QUAL[''] };
}
const toks = (s) => s.trim().split(/\s+/);

// Drum patterns: 16 steps per bar. k kick, s snare, h hat, o open hat, c crash, t tom.
const DRUMS = {
  none: '................',
  title: 'k...h...s...h..h',
  rock: 'k.h.s.h.k.hks.h.',
  drive: 'k.hkk.h.s.hkk.ho',
  half: 'k...h.h.s...h.hh',
  tabla: 'k..h.hs.k.hh.s.h',
  four: 'k.h.k.h.k.h.k.hh',
  boss: 'k.h.s.hkk.h.s.hh',
  march: 'k.s.k.s.k.s.ksss',
};
const FILL = 'k.t.t.s.t.t.ssss';

export const SONGS = {
  // "Dawn Patrol": title theme. Calm and hopeful.
  title: {
    bpm: 92, lead: 'pulse',
    sections: {
      intro: { chords: 'Am F C G', drums: 'none', bass: 'long', arp: 'bell', pad: true },
      a: { chords: 'Am F C G Am F E E', drums: 'title', bass: 'walk', arp: 'bell', pad: true,
        lead: 'A4 . . C5 E5 . D5 C5  C5 . A4 . F4 . A4 C5  E5 . . G5 E5 . D5 C5  D5 . . . B4 . G4 .  A4 . . C5 E5 . A5 .  G5 . F5 . E5 . D5 C5  B4 . C5 . D5 . G#4 .  B4 . . . - . E4 .' },
      b: { chords: 'F G Em Am Dm G C E', drums: 'title', bass: 'walk', arp: 'up', pad: true, harm: true,
        lead: 'A4 . C5 . F5 . E5 .  D5 . B4 . G4 . D5 .  E5 . G5 . B5 . A5 G5  A5 . . . E5 . . .  F5 . E5 D5 A4 . D5 .  G5 . F5 E5 D5 . B4 .  C5 . E5 . G5 . E5 C5  B4 . . . G#4 . . .' },
    },
    order: ['intro', 'a', 'b', 'a', 'intro'],
  },
  // "Low Level Run": farmland.
  run: {
    bpm: 138, lead: 'pulse',
    sections: {
      a: { chords: 'Am F|G Am F|G|Am|E F|C Dm|Am Bb|C E', drums: 'rock', bass: 'drive', arp: 'off',
        lead: 'E5 . - E5 D5 . E5 .  G5 . E5 . D5 . B4 .  C5 . - C5 B4 . C5 .  D5 . B4 . A4 . . .  E5 . - E5 D5 . E5 .  A5 . G5 . E5 . D5 .  C5 . D5 . E5 . . .  - . B4 . A4 . . .' },
      a2: { chords: 'F C Dm Am Bb C E E', drums: 'drive', bass: 'drive', arp: 'up', fill: true,
        lead: 'A5 . G5 . E5 . G5 .  A5 . . . C6 . B5 .  A5 . G5 . E5 . D5 .  E5 . . . - . . .  F5 . E5 . D5 . C5 .  D5 . E5 . F5 . G5 .  E5 . . . D5 . . .  E5 . . . - . . .' },
      b: { chords: 'F G Am Am F G E E', drums: 'drive', bass: 'syncop', arp: 'up', harm: true, fill: true,
        lead: 'C6 . A5 . F5 . A5 C6  B5 . G5 . D5 . G5 B5  C6 . B5 . A5 . E5 .  A5 . . . - . E5 G5  A5 . G5 F5 E5 . F5 A5  G5 . F5 E5 D5 . E5 G5  G#5 . . . B5 . . .  E6 . . . - . . .' },
      brk: { chords: 'Am F C G', drums: 'half', bass: 'pulse', arp: 'up', pad: true },
      build: { chords: 'F G E E', drums: 'four', bass: 'pulse', arp: 'updown', fill: true },
    },
    order: ['a', 'a2', 'b', 'brk', 'build', 'a', 'b'],
  },
  // "Sand Runner": desert. Phrygian dominant, a galloping bass and hand-drum groove.
  sand: {
    bpm: 128, lead: 'reed',
    sections: {
      a: { chords: 'E F E Dm E F G F|E', drums: 'tabla', bass: 'gallop', arp: 'off',
        lead: 'E5 . F5 G#5 B5 . G#5 F5  A5 . G#5 F5 E5 . F5 .  G#5 . F5 E5 D5 . E5 F5  D5 . . . F5 . A5 .  B5 . A5 G#5 A5 . B5 C6  C6 . B5 A5 G#5 . A5 .  B5 . A5 G5 F5 . E5 D5  E5 . . . - . . .' },
      b: { chords: 'Am Am G F E E Dm E', drums: 'tabla', bass: 'walk', arp: 'up', harm: true, fill: true,
        lead: 'A4 . C5 . E5 . C5 A4  E5 . F5 . E5 . C5 .  B4 . D5 . G5 . F5 D5  C5 . A4 . F4 . A4 .  G#4 . B4 . E5 . F5 .  G#5 . F5 . E5 . D5 .  F5 . E5 D5 C5 . A4 .  B4 . . . G#4 . . .' },
      brk: { chords: 'E F E F', drums: 'half', bass: 'long', arp: 'updown', pad: true },
    },
    order: ['a', 'b', 'brk', 'a', 'b'],
  },
  // "Cold Front": tundra. Sparse, bell-like, half-time.
  cold: {
    bpm: 112, lead: 'pulse',
    sections: {
      intro: { chords: 'Dm Bb F C', drums: 'none', bass: 'long', arp: 'bell', pad: true },
      a: { chords: 'Dm Bb F C Dm Bb Gm A', drums: 'half', bass: 'long', arp: 'bell', pad: true,
        lead: 'D5 . . . F5 . . .  A5 . . . G5 . F5 .  C5 . . . F5 . A5 .  G5 . . . E5 . . .  D5 . F5 . A5 . D6 .  C6 . Bb5 . A5 . F5 .  G5 . Bb5 . D6 . C6 Bb5  A5 . . . C#6 . . .' },
      b: { chords: 'Gm Dm Bb A Gm Dm E A', drums: 'rock', bass: 'walk', arp: 'up', harm: true, fill: true,
        lead: 'Bb5 . . . A5 . G5 .  F5 . . . D5 . . .  D6 . . . C6 . Bb5 .  A5 . . . E5 . . .  G5 . A5 . Bb5 . D6 .  A5 . . . F5 . D5 .  E5 . G#5 . B5 . D6 .  C#6 . . . A5 . . .' },
    },
    order: ['intro', 'a', 'b', 'a'],
  },
  // "Coastal Strike": coast. Driving minor key.
  coast: {
    bpm: 144, lead: 'pulse',
    sections: {
      a: { chords: 'Cm Cm Ab Bb Cm Cm Ab|Bb G', drums: 'drive', bass: 'drive', arp: 'off',
        lead: 'C5 . Eb5 . G5 . C6 .  Bb5 . G5 . Eb5 . F5 G5  Ab5 . G5 . F5 . Eb5 .  F5 . . . D5 . Bb4 .  C5 . Eb5 . G5 . C6 D6  Eb6 . D6 . C6 . G5 .  Ab5 . C6 . Bb5 . D6 .  B5 . . . G5 . . .' },
      b: { chords: 'Fm Gm Ab Bb Fm G Cm G', drums: 'rock', bass: 'syncop', arp: 'up', harm: true, fill: true,
        lead: 'F5 . Ab5 . C6 . Ab5 .  G5 . Bb5 . D6 . Bb5 .  C6 . Eb6 . Ab5 . C6 .  D6 . . . Bb5 . . .  C6 . Ab5 . F5 . Ab5 .  B5 . D6 . G5 . B5 .  C6 . G5 . Eb5 . C5 .  D5 . . . B4 . G4 .' },
      brk: { chords: 'Ab Bb Cm Cm', drums: 'four', bass: 'pulse', arp: 'updown', fill: true },
    },
    order: ['a', 'b', 'brk', 'a', 'b'],
  },
  // "Iron Fortress": boss theme. Tense and chromatic.
  boss: {
    bpm: 152, lead: 'saw',
    sections: {
      a: { chords: 'Dm Eb|Dm Dm Bb|A Gm Eb|A Dm A', drums: 'boss', bass: 'drive', arp: 'off',
        lead: 'D5 . Eb5 . D5 . A4 .  Bb4 . A4 . F4 . E4 .  D5 . Eb5 . F5 . Eb5 .  D5 . C#5 . D5 . . .  G5 . F5 . Eb5 . D5 .  C#5 . D5 . Eb5 . C#5 .  D5 . . . A5 . . .  G#5 . . . A5 . . .' },
      b: { chords: 'Dm Dm Bb A Gm Gm A A', drums: 'march', bass: 'pulse', arp: 'up', harm: true, fill: true,
        lead: 'D4 . . . F4 . . .  E4 . . . C#4 . . .  D4 . F4 . Bb4 . A4 .  G#4 . . . A4 . . .  G4 . Bb4 . D5 . C5 Bb4  A4 . G4 . F4 . E4 .  C#5 . E5 . G5 . A5 .  Bb5 . A5 . G#5 . A5 .' },
    },
    order: ['a', 'b', 'a'],
  },
};
// Which song plays where.
export const AREA_SONG = { farm: 'run', desert: 'sand', snow: 'cold', coast: 'coast', canyon: 'sand', jungle: 'run', ocean: 'coast' };

export class Music {
  constructor(sfx) {
    this.sfx = sfx;
    this.vol = 0.35;
    this.timer = null;
    this.name = null;
  }

  setVolume(v) {
    this.vol = v;
    if (this.gain) this.gain.gain.value = v;
  }

  // Dip the music under a victory sting for a moment.
  duck(secs = 1.6) {
    if (!this.gain || !this.sfx.ctx) return;
    const g = this.gain.gain, t = this.sfx.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this.vol * 0.25, t + 0.08);
    g.setValueAtTime(this.vol * 0.25, t + secs);
    g.linearRampToValueAtTime(this.vol, t + secs + 0.6);
  }

  setup() {
    const ctx = this.sfx.ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = this.vol;
    this.gain.connect(this.sfx.master);
    // Echo on the lead: a delay with filtered feedback.
    this.echo = ctx.createDelay(1);
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    this.echoIn = ctx.createGain();
    this.echoIn.gain.value = 0.28;
    this.echoIn.connect(this.echo);
    this.echo.connect(lp).connect(fb).connect(this.echo);
    lp.connect(this.gain);
    // Pulse waves (25% and 12.5% duty) for that chiptune lead, built from Fourier series.
    const pulse = (duty) => {
      const n = 32, re = new Float32Array(n), im = new Float32Array(n);
      for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      return ctx.createPeriodicWave(re, im);
    };
    this.waves = { pulse: pulse(0.25), thin: pulse(0.125) };
  }

  play(name) {
    const ctx = this.sfx.ctx;
    if (!ctx || this.name === name) return;
    this.stop();
    if (!this.gain) this.setup();
    const song = SONGS[name];
    if (!song) return;
    this.name = name;
    this.song = song;
    // Flatten the song into bars.
    this.bars = [];
    for (const secName of song.order) {
      const sec = song.sections[secName];
      const chords = toks(sec.chords);
      const lead = sec.lead ? toks(sec.lead) : null;
      chords.forEach((c, b) => this.bars.push({
        sec, first: b === 0, last: b === chords.length - 1,
        chords: c.split('|').map(chord),
        lead: lead ? lead.slice(b * 8, b * 8 + 8) : null,
      }));
    }
    this.step = 0;
    this.stepT = 60 / song.bpm / 4;
    this.nextT = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.name = null;
  }

  schedule() {
    const ctx = this.sfx.ctx;
    while (this.nextT < ctx.currentTime + 0.2) {
      this.playStep(this.step, this.nextT);
      this.step++;
      this.nextT += this.stepT;
    }
  }

  playStep(s, t) {
    const bar = this.bars[Math.floor(s / 16) % this.bars.length];
    const sec = bar.sec, pos = s % 16, st = this.stepT;
    const ci = Math.min(bar.chords.length - 1, Math.floor(pos / (16 / bar.chords.length)));
    const ch = bar.chords[ci];
    const chordStart = pos % (16 / bar.chords.length) === 0;
    const tone = (k, oct) => 12 * (oct + 1) + ch.root + ch.tones[((k % ch.tones.length) + ch.tones.length) % ch.tones.length] + 12 * Math.floor(k / ch.tones.length);

    // Lead (eighth-note tokens; a token can split into two sixteenths).
    if (bar.lead && pos % 2 === 0) {
      const i = pos / 2, tk = bar.lead[i];
      if (tk && tk !== '.' && tk !== '-') {
        if (tk.includes('/')) {
          tk.split('/').forEach((n, j) => this.lead(midi(n), t + j * st, st * 0.9, sec.harm, ch));
        } else {
          let len = 1;
          while (i + len < 8 && bar.lead[i + len] === '.') len++;
          this.lead(midi(tk), t, len * 2 * st * 0.92, sec.harm, ch);
        }
      }
    }
    // Arpeggio.
    if (sec.arp === 'up') this.voice(hz(tone(pos % 4, 5)), t, st * 0.8, 'thin', 0.035);
    else if (sec.arp === 'updown') { const k = [0, 1, 2, 3, 2, 1][pos % 6]; this.voice(hz(tone(k, 5)), t, st * 0.8, 'thin', 0.035); }
    else if (sec.arp === 'bell' && pos % 2 === 0) this.bell(hz(tone([0, 2, 1, 2][(pos / 2) % 4], 5)), t);
    // Bass.
    const r = 12 * 3 + ch.root;
    const B = (m, len, acc = 1) => this.bass(hz(m), t, len * st, acc);
    switch (sec.bass) {
      case 'long': if (chordStart) B(r, 16 / bar.chords.length - 1); break;
      case 'walk': if (pos % 4 === 0) B([r, r + 7, r + 12, r + 7][pos / 4], 3.5); break;
      case 'drive': if (pos % 2 === 0) B(pos % 8 === 4 ? r + 12 : r, 1.6, pos % 4 === 0 ? 1 : 0.7); break;
      case 'gallop': if ([0, 2, 3].includes(pos % 4)) B(pos % 8 === 4 ? r + 7 : r, 0.9, pos % 4 === 0 ? 1 : 0.6); break;
      case 'syncop': if ([0, 3, 6, 10, 12].includes(pos)) B(pos === 6 || pos === 12 ? r + 12 : r, 2); break;
      case 'pulse': B(r, 0.6, pos % 4 === 0 ? 1 : 0.5); break;
    }
    // Pad: sustained chord.
    if (sec.pad && chordStart) for (let k = 0; k < 3; k++) this.pad(hz(tone(k, 4)), t, st * (16 / bar.chords.length));
    // Drums: crash at the start of a section, a fill at the end of sections that ask for one.
    const pat = bar.last && sec.fill ? FILL : DRUMS[sec.drums] || DRUMS.none;
    const d = pat[pos];
    if (pos === 0 && bar.first && sec.drums !== 'none') this.drum(t, 'c');
    if (d !== '.') this.drum(t, d);
  }

  // Lead voice with delayed vibrato; with harm, a second voice a chord tone below.
  lead(m, t, dur, harm, ch) {
    const type = this.song.lead;
    this.voice(hz(m), t, dur, type === 'saw' ? 'sawtooth' : type === 'reed' ? 'thin' : 'pulse', 0.075, true);
    if (harm) {
      let h = m - 3;
      for (let k = 3; k <= 5; k++) { const pc = (m - k - ch.root + 120) % 12; if (ch.tones.includes(pc)) { h = m - k; break; } }
      this.voice(hz(h), t, dur, 'thin', 0.04, false);
    }
  }

  voice(f, t, dur, wave, vol, vib = false) {
    const ctx = this.sfx.ctx;
    const o = ctx.createOscillator();
    if (this.waves[wave]) o.setPeriodicWave(this.waves[wave]); else o.type = wave;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.setValueAtTime(vol * 0.75, t + Math.min(dur, 0.06));
    g.gain.linearRampToValueAtTime(0, t + dur);
    if (vib && dur > 0.25) {
      const l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = 5.5;
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(f * 0.012, t + Math.min(dur, 0.4));
      l.connect(lg).connect(o.frequency);
      l.start(t);
      l.stop(t + dur + 0.02);
    }
    o.connect(g).connect(this.gain);
    if (vib) g.connect(this.echoIn);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  bell(f, t) {
    const ctx = this.sfx.ctx;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o2.type = 'sine';
    o.frequency.value = f * 2; o2.frequency.value = f * 5.02;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g); o2.connect(g2).connect(g);
    g.connect(this.gain); g.connect(this.echoIn);
    o.start(t); o2.start(t); o.stop(t + 0.95); o2.stop(t + 0.95);
  }

  bass(f, t, dur, acc) {
    const ctx = this.sfx.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = this.song.bpm < 100 ? 'triangle' : 'sawtooth';
    o.frequency.value = f;
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.linearRampToValueAtTime(260 + 1300 * acc, t + 0.01);
    lp.frequency.exponentialRampToValueAtTime(300, t + Math.max(0.05, dur * 0.8));
    const v = (o.type === 'triangle' ? 0.24 : 0.13) * (0.6 + 0.4 * acc);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.006);
    g.gain.setValueAtTime(v, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(lp).connect(g).connect(this.gain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  pad(f, t, dur) {
    const ctx = this.sfx.ctx;
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.022, t + Math.min(0.4, dur / 3));
    g.gain.setValueAtTime(0.022, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(g).connect(this.gain);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  drum(t, kind) {
    const ctx = this.sfx.ctx;
    const g = ctx.createGain();
    g.connect(this.gain);
    if (kind === 'k' || kind === 't') {
      const o = ctx.createOscillator();
      const f0 = kind === 'k' ? 150 : 220;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(kind === 'k' ? 42 : 90, t + 0.14);
      g.gain.setValueAtTime(kind === 'k' ? 0.55 : 0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'k' ? 0.18 : 0.16));
      o.connect(g);
      o.start(t);
      o.stop(t + 0.2);
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.sfx.noiseBuf;
    const f = ctx.createBiquadFilter();
    const spec = { s: ['bandpass', 1900, 0.13, 0.3], h: ['highpass', 7500, 0.035, 0.08], o: ['highpass', 6500, 0.2, 0.08], c: ['highpass', 4500, 0.9, 0.12] }[kind];
    if (!spec) return;
    f.type = spec[0];
    f.frequency.value = spec[1];
    g.gain.setValueAtTime(spec[3], t);
    g.gain.exponentialRampToValueAtTime(0.001, t + spec[2]);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 0.5);
    src.stop(t + spec[2] + 0.02);
    if (kind === 's') {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(240, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.06);
      og.gain.setValueAtTime(0.14, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(og).connect(this.gain);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
}
