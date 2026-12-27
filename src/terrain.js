// Procedural scrolling ground: grass, rivers, roads with bridges, fields, forests, farmhouses.
// The world is built one row (16 art pixels tall) at a time, rendered once into a small canvas.

import { S, makeCanvas } from './sprites.js';

export const TILE = 16;
export const COLS = 27;
export const ART_W = COLS * TILE;
export const ROW_PX = TILE * S;

export function hash(x, y = 0, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

const C = {
  grass: [78, 140, 56], grassD: [64, 122, 46], grassL: [98, 160, 66], grassShade: [50, 98, 40],
  water: [46, 92, 150], waterD: [38, 80, 134], waterL: [110, 160, 214], shallow: [72, 128, 180],
  sand: [206, 184, 128], sandD: [180, 156, 104],
  road: [72, 74, 78], roadL: [104, 106, 110], shoulder: [128, 108, 78], dash: [232, 204, 84],
  plank: [150, 104, 58], plankD: [104, 70, 38], rail: [52, 40, 30],
  soil: [120, 86, 50], soilD: [96, 66, 36], crop: [146, 176, 70], cropD: [112, 146, 52], wheat: [214, 186, 90], wheatD: [182, 150, 64],
  plough: [132, 96, 58], ploughD: [100, 70, 40], hedge: [34, 84, 34], hedgeL: [58, 116, 44], yard: [170, 148, 104], yardD: [150, 128, 88],
  barnA: [150, 74, 52], barnB: [118, 56, 40], barnG: [138, 140, 142], barnGD: [108, 110, 112],
  ballast: [118, 108, 96], ballastD: [96, 88, 78], sleeper: [84, 60, 40], steel: [196, 200, 206], girder: [96, 100, 108],
  ice: [222, 234, 246], scrub: [122, 128, 64], scrubD: [92, 98, 46], rock: [150, 140, 128], rockD: [112, 104, 96],
  pine: [30, 78, 52], pineD: [18, 54, 36], snowTop: [236, 244, 250],
  sea: [36, 84, 142], seaD: [30, 70, 124], seaL: [120, 170, 220], foam: [232, 242, 250],
  street: [84, 86, 90], streetL: [118, 120, 124], curb: [160, 160, 156],
  tree: [40, 100, 42], treeD: [24, 66, 28], treeL: [80, 148, 58], treeShadow: [46, 88, 36],
  roofA: [178, 60, 46], roofB: [136, 42, 34], roofA2: [96, 108, 128], roofB2: [70, 80, 98], ridge: [70, 26, 22], chimney: [124, 124, 124],
};

// Ground palettes per area: base, dark speckle, light speckle.
const BIOME = {
  farm:   { g: [78, 140, 56], d: [64, 122, 46], l: [98, 160, 66], shade: [50, 98, 40] },
  desert: { g: [214, 188, 132], d: [196, 168, 114], l: [230, 208, 154], shade: [176, 150, 100] },
  canyon: { g: [184, 128, 86], d: [164, 110, 72], l: [204, 150, 106], shade: [130, 82, 56] },
  snow:   { g: [232, 238, 245], d: [210, 220, 234], l: [250, 252, 255], shade: [190, 202, 220] },
  coast:  { g: [86, 146, 62], d: [70, 128, 50], l: [106, 166, 72], shade: [54, 104, 44] },
  ocean:  { g: [92, 150, 66], d: [76, 132, 54], l: [112, 170, 76], shade: [58, 108, 46] },
  jungle: { g: [50, 110, 42], d: [38, 94, 34], l: [64, 128, 52], shade: [26, 70, 24] },
};
export const BIOMES = Object.keys(BIOME);

// Seeded random numbers, so planned features don't depend on frame timing.
function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROAD_HW = 7;  // half widths in art px
export const RAIL_HW = 6;
const EDGE = 30;           // lines start and end this far (art px) beyond the screen edges

export class Terrain {
  constructor(seed) {
    this.seed = Math.floor(seed);
    this.next = 0;
    this.cache = new Map();
    this.biome = 'farm';
    this.prevBiome = 'farm';
    this.switchRow = -1000;
    // Roads and railways are planned ahead as polylines (x in art px, i = row index at the row's centre),
    // so they can turn corners and loop back. Dams are planned further ahead still.
    this.rand = rng(this.seed * 7919 + 13);
    this.lines = [];
    this.dams = [];
    this.hRows = new Set();
    this.lineSeq = 0;
    this.roadPlanned = 0;
    this.railPlanned = 0;
    this.damPlanned = 0;
    this.airfields = [];
    this.airPlanned = 60;
    this.allowAirfield = false;
  }

  // Change area: rows generated from now on use the new one, blending over a few rows.
  setBiome(b) {
    if (b === this.biome) return;
    this.prevBiome = this.next === 0 ? b : this.biome; // nothing built yet: start straight in the new area
    this.biome = b;
    this.switchRow = this.next;
  }

  biomeAt(i) { return i >= this.switchRow ? this.biome : this.prevBiome; }

  // Coast: the sea's edge (art px from the left); everything left of it is sea.
  seaEdge(t) { return 120 + Math.sin(t * 0.05 + this.seed) * 50 + Math.sin(t * 0.17) * 12; }

  // Where the sea stops (art px from the left) in a row: the coast's shoreline, the whole width out on the
  // ocean, and a diagonal sweep over the first rows where the open ocean meets land (either way round).
  seaAt(t, biome) {
    const FULL = ART_W + 40, RAMP = 14;
    const k = smooth((t - this.switchRow) / RAMP);
    if (biome === 'ocean') {
      if (this.prevBiome === 'ocean' || t >= this.switchRow + RAMP) return FULL;
      return FULL * k;
    }
    if (biome !== 'coast') {
      // Leaving the coast, the sea sweeps away to the left instead of stopping in a straight line.
      if (this.prevBiome === 'coast' && t < this.switchRow + RAMP && t >= this.switchRow) return this.seaEdge(t) * (1 - k) - 6 * k;
      return -1;
    }
    const edge = this.seaEdge(t);
    if (this.prevBiome === 'ocean' && t < this.switchRow + RAMP) return FULL + (edge - FULL) * k;
    return edge;
  }

  // Ocean islands: at most one per 18-row stretch, a lumpy oval of sand, grass and trees.
  // None in an open stretch (islandGaps), e.g. while the battleship fights, so it never sails through one.
  island(cell, gaps = true) {
    const s = this.seed, h = (n) => hash(cell, n, s + 401);
    if (cell < 1 || h(0) > 0.72) return null;
    const I = { x: 50 + h(1) * (ART_W - 100), t: cell * 18 + 4 + h(2) * 10, rx: 34 + h(3) * 46, ry: 2.4 + h(4) * 3, ph: h(5) * 6.28 };
    if (gaps) {
      const lo = I.t - I.ry * 1.3, hi = I.t + I.ry * 1.3;
      for (const g of this.islandGaps || []) if (hi >= g.from && lo <= g.to) return null;
    }
    return I;
  }

  // Start an island-free stretch from the next row that won't cut an island already being built in half.
  openIslandGap() {
    let from = this.next;
    const c = Math.floor(from / 18);
    for (let k = c - 1; k <= c + 1; k++) {
      const I = this.island(k);
      if (I && I.t - I.ry * 1.3 < from) from = Math.max(from, Math.ceil(I.t + I.ry * 1.3) + 1);
    }
    (this.islandGaps = this.islandGaps || []).push({ from, to: Infinity });
  }

  // End it: islands come back, but only ones that start after this point (none half-drawn).
  closeIslandGap() {
    for (const g of this.islandGaps || []) if (g.to === Infinity) g.to = this.next + 1;
  }

  // How far inside the nearest island a point is: below 1 is land (sand from 0.8), 1 to 1.25 the shallows round it.
  islandE(px, t) {
    if (t < this.switchRow + 16 && this.prevBiome !== 'ocean') return 9;
    const c = Math.floor(t / 18);
    let best = 9;
    for (let k = c - 1; k <= c + 1; k++) {
      const I = this.island(k);
      if (!I) continue;
      const dx = (px - I.x) / I.rx, dy = (t - I.t) / I.ry, a = Math.atan2(dy, dx);
      const e = Math.sqrt(dx * dx + dy * dy) / (1 + 0.16 * Math.sin(a * 3 + I.ph) + 0.08 * Math.sin(a * 5 + I.ph * 2));
      if (e < best) best = e;
    }
    return best;
  }

  // Canyon: half width of the valley floor (art px) around the river.
  valleyW(t) { return 62 + Math.sin(t * 0.06 + this.seed * 1.3) * 18 + Math.sin(t * 0.21) * 6; }

  // Canyon height field: 0 on the valley floor rising to 1 on the mesa, with some rough noise.
  canyonH(px, wy) {
    const t = wy / TILE;
    const rv = this.riverAt(t);
    const dx = Math.abs(px - rv.c) - this.valleyW(t);
    const rough = (Math.sin(px * 0.09 + wy * 0.05) + Math.sin(px * 0.04 - wy * 0.11)) * 5 + Math.sin(wy * 0.37 + px * 0.2) * 1.5;
    return smooth((dx + rough + 10) / 42);
  }

  fieldKey(i, col) { return Math.floor(i / 6) * 1000 + Math.floor(col / 4); }

  riverAt(t) {
    const s = this.seed;
    const pres = Math.sin(t * 0.011 + s);
    const k = smooth((pres + 0.5) / 0.4);
    const c = ART_W / 2 + Math.sin(t * 0.043 + s * 2.3) * 120 + Math.sin(t * 0.12 + s * 0.7) * 22;
    return { c: Math.max(50, Math.min(ART_W - 50, c)), hw: (19 + 8 * Math.sin(t * 0.067 + s * 3.1)) * k };
  }

  forest(i) {
    return Math.max(0, Math.sin(i * 0.045 + this.seed * 1.7)) ** 2;
  }

  // ------------------------------------------------------------ planning

  ensurePlan(i) {
    while (this.damPlanned < i + 140) this.planDam();
    while (this.airPlanned < i + 130) this.planAirfield();
    while (this.roadPlanned < i + 60) this.planRoad();
    while (this.railPlanned < i + 60) this.planRail();
    // Forget features that have scrolled well past.
    if (this.lines.length > 40) this.lines = this.lines.filter((l) => l.i1 > i - 40);
    if (this.dams.length > 6) this.dams = this.dams.filter((d) => d.i + d.lake > i - 60);
    if (this.airfields.length > 4) this.airfields = this.airfields.filter((a) => a.I1 > i - 60);
  }

  rowFree(r) { return !this.hRows.has(r - 1) && !this.hRows.has(r) && !this.hRows.has(r + 1); }

  // Is column x (art px) at row i clear of the river and of any dam valley or lake, by margin m?
  clearAt(x, i, m) {
    if (x < m + 10 || x > ART_W - m - 10) return false;
    const rv = this.riverAt(i + 0.5);
    if (rv.hw > 1 && Math.abs(x - rv.c) < rv.hw + m) return false;
    for (const d of this.dams) {
      if (i < d.i - d.len - 1 || i > d.i + d.lake + 1) continue;
      const w = i >= d.i ? d.lakeW + 4 : d.hw + 4;
      if (Math.abs(x - d.bedX(i)) < w + m) return false;
    }
    for (const a of this.airfields) {
      if (a.skip === true || i < a.I0 - 2 || i > a.I1 + 2) continue;
      if (Math.abs(x - (a.ax + a.side * 30)) < 70 + m) return false;
    }
    return true;
  }

  // Enemy airfields: a runway running up the map with an apron to one side. Planned well ahead so
  // roads and railways keep clear of it; whether it is actually built is decided when it comes into view.
  planAirfield(force) {
    const start = force ?? this.airPlanned;
    if (force === undefined) {
      this.airPlanned += 150;
      if (this.rand() > 0.6) return null;
    }
    const I0 = force ?? start + 20 + Math.floor(this.rand() * 60), I1 = I0 + 16;
    const xs = [78, 354, 104, 328];
    for (let t = 0; t < xs.length; t++) {
      const ax = xs[t], side = ax < ART_W / 2 ? 1 : -1;
      let ok = true;
      for (let i = I0 - 2; i <= I1 + 2 && ok && force === undefined; i++) {
        const rv = this.riverAt(i + 0.5);
        if (Math.abs(rv.c - ax) < rv.hw + 80 || Math.abs(rv.c - (ax + side * 50)) < rv.hw + 50) ok = false;
        for (const d of this.dams) if (i >= d.i - d.len - 2 && i <= d.i + d.lake + 2 && Math.abs(d.bedX(i) - ax) < 160) ok = false;
        if (this.hRows.has(i)) ok = false;
        for (const r of this.lineRects(i, 4)) if (!r.horiz && Math.abs(r.c - (ax + side * 30)) < r.hw + 80) ok = false;
      }
      if (!ok) continue;
      const a = { I0, I1, ax, side, skip: force !== undefined ? false : undefined };
      this.airfields.push(a);
      for (let r = I0 - 1; r <= I1 + 1; r++) this.hRows.add(r);
      return a;
    }
    return null;
  }

  bedW(d, t) { return d.hw * clamp01((t - (d.i - d.len)) / 5 * 0.85 + 0.15); }

  planDam() {
    const start = this.damPlanned;
    this.damPlanned += 110;
    if (this.rand() > 0.85) return;
    const L = 30, lake = 7, hw = 11, lakeW = 42;
    const d = start + 45 + Math.floor(this.rand() * 40);
    for (let t = 0; t < 12; t++) {
      const base = 70 + this.rand() * (ART_W - 140), ph = this.rand() * 6.28, amp = 16 + this.rand() * 16;
      const bedX = (i) => base + Math.sin(Math.min(i, d) * 0.12 + ph) * amp;
      let ok = true;
      for (let i = d - L - 2; i <= d + lake + 2 && ok; i++) {
        const x = bedX(i), w = i >= d ? lakeW : hw;
        const rv = this.riverAt(i + 0.5);
        if (x < w + 10 || x > ART_W - w - 10) ok = false;
        else if (rv.hw > 1 && Math.abs(x - rv.c) < rv.hw + w + 26) ok = false;
      }
      if (!ok) continue;
      this.dams.push({ id: this.dams.length + 1 + start, i: d, len: L, lake, hw, lakeW, bedX, breached: false, floodTo: Infinity, skip: undefined });
      for (let r = d - 1; r <= d + lake + 1; r++) this.hRows.add(r); // keep lines off the wall and the lake
      return;
    }
  }

  planRoad() {
    const start = this.roadPlanned;
    this.roadPlanned += 34;
    let r = Math.max(5, start + 6 + Math.floor(this.rand() * 20));
    for (let t = 0; t < 6 && !this.rowFree(r); t++) r++;
    if (!this.rowFree(r)) return;
    this.planShape('road', r, [['straight', 0.45], ['zig', 0.25], ['loop', 0.2], ['s', 0.1]]);
  }

  planRail() {
    const start = this.railPlanned;
    this.railPlanned += 52;
    let r = Math.max(6, start + 4 + Math.floor(this.rand() * 40));
    for (let t = 0; t < 6 && !this.rowFree(r); t++) r++;
    if (!this.rowFree(r)) return;
    this.planShape('rail', r, [['straight', 0.35], ['zig', 0.3], ['loop', 0.2], ['s', 0.15]]);
  }

  // Lay out a line starting at row r: straight across, a zigzag, a loop that comes in and goes back
  // out the same side, or an S-bend. Corners only go where the vertical run is clear of water.
  planShape(kind, r, weights) {
    const R = this.rand;
    let roll = R(), shape = weights[weights.length - 1][0];
    for (const [k, w] of weights) { if (roll < w) { shape = k; break; } roll -= w; }
    const hw = kind === 'road' ? ROAD_HW : RAIL_HW;
    const left = R() < 0.5;
    const A = left ? -EDGE : ART_W + EDGE, B = left ? ART_W + EDGE : -EDGE;
    const colOk = (c, r0, r1) => { for (let i = r0; i <= r1; i++) if (!this.clearAt(c, i, hw + 8)) return false; return true; };
    const pickCol = (lo, hi, r0, r1) => {
      for (let t = 0; t < 10; t++) {
        const c = Math.floor(lo + R() * (hi - lo)) + 0.5;
        if (colOk(c, r0, r1)) return c;
      }
      return null;
    };
    const mirror = (x) => (left ? x : ART_W - x);
    let pts = null;
    if (shape !== 'straight') {
      const k = 3 + Math.floor(R() * 4);
      if (this.rowFree(r + k)) {
        if (shape === 'zig') {
          const c = pickCol(60, ART_W - 60, r, r + k);
          if (c != null) pts = [[A, r], [c, r], [c, r + k], [B, r + k]];
        } else if (shape === 'loop') {
          const c = pickCol(140, ART_W - 60, r, r + k);
          if (c != null) { const m = Math.floor(mirror(c)) + 0.5; if (colOk(m, r, r + k)) pts = [[A, r], [m, r], [m, r + k], [A, r + k]]; }
        } else {
          const k2 = 3 + Math.floor(R() * 3);
          if (this.rowFree(r + k + k2)) {
            const c1 = pickCol(60, 190, r, r + k), c2 = c1 == null ? null : pickCol(c1 + 90, ART_W - 60, r + k, r + k + k2);
            if (c1 != null && c2 != null) {
              const m1 = Math.floor(mirror(c1)) + 0.5, m2 = Math.floor(mirror(c2)) + 0.5;
              if (colOk(m1, r, r + k) && colOk(m2, r + k, r + k + k2)) pts = [[A, r], [m1, r], [m1, r + k], [m2, r + k], [m2, r + k + k2], [B, r + k + k2]];
            }
          }
        }
      }
    }
    if (!pts) pts = [[A, r], [B, r]];
    return this.makeLine(kind, pts.map(([x, i]) => ({ x, i })));
  }

  makeLine(kind, pts) {
    const line = { id: ++this.lineSeq, kind, pts, segs: [], cuts: [], len: 0, i0: Infinity, i1: -Infinity, skip: undefined };
    let s = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1];
      const horiz = a.i === b.i;
      const len = horiz ? Math.abs(b.x - a.x) * S : Math.abs(b.i - a.i) * ROW_PX;
      line.segs.push({ a, b, s0: s, len, horiz });
      s += len;
      if (horiz) this.hRows.add(a.i);
    }
    line.len = s;
    for (const p of pts) { line.i0 = Math.min(line.i0, p.i); line.i1 = Math.max(line.i1, p.i); }
    this.lines.push(line);
    return line;
  }

  addCut(line, key, s0, s1, blocked) {
    if (line.cuts.some((c) => c.key === key)) return line.cuts.find((c) => c.key === key);
    const cut = { key, s0: Math.min(s0, s1), s1: Math.max(s0, s1), ref: null, blocked };
    line.cuts.push(cut);
    return cut;
  }

  // Distance along a horizontal segment to art x.
  segS(sg, x) { return sg.s0 + Math.abs(x - sg.a.x) * S; }

  // The pieces of road and rail that touch row i (pad: also those within pad art px of it).
  lineRects(i, pad = 0) {
    const out = [];
    const top = i * TILE + TILE - 1 + pad, bot = i * TILE - pad;
    for (const L of this.lines) {
      if (L.skip || L.i1 < i - 2 || L.i0 > i + 2) continue;
      const hw = L.kind === 'road' ? ROAD_HW : RAIL_HW;
      for (const sg of L.segs) {
        if (sg.horiz) {
          const c = sg.a.i * TILE + 7.5;
          if (c + hw < bot || c - hw > top) continue;
          out.push({ L, sg, hw, horiz: true, c, lo: Math.min(sg.a.x, sg.b.x) - hw, hi: Math.max(sg.a.x, sg.b.x) + hw });
        } else {
          const lo = Math.min(sg.a.i, sg.b.i) * TILE + 7.5 - hw, hi = Math.max(sg.a.i, sg.b.i) * TILE + 7.5 + hw;
          if (hi < bot || lo > top) continue;
          out.push({ L, sg, hw, horiz: false, c: sg.a.x, lo, hi });
        }
      }
    }
    return out;
  }

  rowInfo(i) {
    const hit = this.cache.get(i);
    if (hit) return hit;
    const info = this.buildInfo(i);
    this.cache.set(i, info);
    if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value);
    return info;
  }

  // Hill-shaded red rock: lit from the top left, with strata bands on the cliff faces.
  canyonCol(px, wy, n) {
    const h = this.canyonH(px, wy);
    const gx = this.canyonH(px + 1, wy) - this.canyonH(px - 1, wy);
    const gy = this.canyonH(px, wy + 1) - this.canyonH(px, wy - 1);
    const light = Math.max(-1, Math.min(1, (-gx * 1.0 + gy * 0.8) * 9));
    let base;
    if (h < 0.05) base = n < 0.08 ? [140, 112, 84] : n > 0.94 ? [186, 158, 120] : [166, 136, 102];
    else if (h > 0.95) base = n < 0.1 ? [140, 74, 50] : n > 0.93 ? [176, 102, 70] : [158, 88, 60];
    else {
      const band = Math.floor(h * 10 + Math.sin(px * 0.05 + wy * 0.02) * 0.7) % 4;
      base = band === 0 ? [146, 82, 56] : band === 1 ? [172, 108, 74] : band === 2 ? [124, 70, 50] : [158, 96, 66];
      if (n < 0.12) base = [100, 58, 42];
    }
    const k = 1 + light * 0.26 - (h > 0.05 && h < 0.95 ? 0.1 : 0);
    // Deep valley floor sits in shadow near the walls.
    const shadow = h < 0.05 && this.canyonH(px - 6, wy + 6) > 0.4 ? 0.72 : 1;
    return [base[0] * k * shadow, base[1] * k * shadow, base[2] * k * shadow];
  }

  // Rebuild a row (after the landscape changed, e.g. a flood).
  rebuild(i) {
    this.cache.delete(i);
    return this.rowInfo(i);
  }

  buildInfo(i) {
    this.ensurePlan(i);
    const s = this.seed;
    const biome = this.biomeAt(i);
    // Decide, as each feature first appears, whether it fits this area.
    for (const L of this.lines) {
      if (L.skip !== undefined || L.i0 > i) continue;
      L.skip = biome === 'canyon' || biome === 'jungle' || biome === 'ocean' || (L.kind === 'rail' && biome === 'coast')
        || (biome === 'coast' && L.pts.some((p) => p.x > 0 && p.x < ART_W && p.x < 215));
    }
    for (const d of this.dams) if (d.skip === undefined && i >= d.i - d.len - 2) d.skip = biome === 'coast' || biome === 'canyon' || biome === 'ocean';
    for (const a of this.airfields) if (a.skip === undefined && i >= a.I0 - 2) a.skip = !this.allowAirfield || !['farm', 'desert', 'snow'].includes(biome);
    const airfield = this.airfields.find((a) => a.skip === false && i >= a.I0 && i <= a.I1) || null;

    const rv = this.riverAt(i + 0.5);
    if (biome === 'desert') rv.hw *= 0.6;
    if (biome === 'canyon') rv.hw *= 0.4;
    const valley = biome === 'canyon' ? this.valleyW(i + 0.5) : 0;
    if (biome === 'coast' || biome === 'ocean') rv.hw = 0;
    const sea = this.seaAt(i + 0.5, biome);
    const forest = biome === 'desert' || biome === 'canyon' ? 0 : biome === 'jungle' ? 0.8 + 0.2 * this.forest(i) : this.forest(i);
    const dam = this.dams.find((d) => !d.skip && d.i === i) || null;
    const bedDam = this.dams.find((d) => !d.skip && i >= d.i - d.len && i < d.i) || null;
    const lakeDam = this.dams.find((d) => !d.skip && i > d.i && i <= d.i + d.lake) || null;
    const rects = this.lineRects(i, 20);
    const cy = i * TILE + 7.5;
    const tiles = [];
    const fieldVar = [];
    for (let col = 0; col < COLS; col++) {
      const cx = col * TILE + 8;
      const dx = Math.abs(cx - rv.c);
      let on = null, dmin = Infinity, roadNear = false;
      for (const r of rects) {
        const along = r.horiz ? cx : cy, perp = r.horiz ? cy : cx;
        const dl = Math.max(0, Math.abs(perp - r.c) - r.hw) + Math.max(0, r.lo - along, along - r.hi);
        if (dl <= 1 && (!on || dl < dmin)) on = r;
        dmin = Math.min(dmin, dl);
        if (r.L.kind === 'road' && dl < 26) roadNear = true;
      }
      const lineT = on ? on.L.kind : null;
      let t;
      const ie = biome === 'ocean' ? this.islandE(cx, i + 0.5) : 9;
      if (ie < 1) t = ie > 0.78 ? 'shore' : hash(i, col, s + 5) < 0.3 ? 'tree' : 'grass';
      else if (sea > 0 && cx < sea + 4) t = 'water';
      else if (sea > 0 && cx < sea + 14) t = 'shore';
      else if (rv.hw > 2 && dx < rv.hw + 4) t = on ? 'bridge' : 'water';
      else if (rv.hw > 2 && dx < rv.hw + 14) t = lineT || 'shore';
      else if (dam && Math.abs(cx - dam.bedX(i)) < dam.lakeW + 8) t = 'dam';
      else if (lakeDam && Math.abs(cx - lakeDam.bedX(i)) < lakeDam.lakeW * Math.sqrt(Math.max(0, 1 - ((i - lakeDam.i) / (lakeDam.lake + 0.5)) ** 2)) + 2) t = 'water';
      else if (bedDam && Math.abs(cx - bedDam.bedX(i)) < this.bedW(bedDam, i) + 5) t = bedDam.breached && i >= bedDam.floodTo ? 'water' : on ? 'ford' : 'bed';
      else if (lineT) t = lineT;
      else if (dmin < 10) t = 'grass';
      else if (biome === 'canyon') {
        // Mesa tops either side of a deep valley, with sheer cliffs between.
        const h = hash(i, col, s + 5);
        t = dx > valley + 30 ? (h < 0.05 ? 'rock' : 'mesa') : dx > valley - 8 ? 'cliff' : h < 0.06 ? 'tree' : h < 0.12 ? 'rock' : 'grass';
      } else if (biome === 'desert') {
        const h = hash(i, col, s + 5);
        t = roadNear && hash(i, col, s + 3) < 0.12 ? 'house' : h < 0.05 ? 'tree' : h < 0.08 ? 'rock' : 'grass';
      } else {
        const fh = hash(Math.floor(i / 6), Math.floor(col / 4), s + 11);
        if (fh < 0.12 * (1 - forest)) t = 'field';
        else if (roadNear && hash(i, col, s + 3) < 0.14) t = 'house';
        else if (hash(i, col, s + 5) < (biome === 'jungle' ? 0.5 + 0.42 * forest : 0.04 + 0.62 * forest)) t = 'tree';
        else t = 'grass';
      }
      tiles.push(t);
      fieldVar.push(Math.floor(hash(Math.floor(i / 6), Math.floor(col / 4), s + 12) * 3) + (hash(Math.floor(i / 6), Math.floor(col / 4), s + 13) < 0.5 ? 0 : 3));
    }
    if (biome === 'snow' || biome === 'desert' || biome === 'canyon' || biome === 'jungle' || biome === 'ocean') for (let c = 0; c < COLS; c++) if (tiles[c] === 'field') tiles[c] = 'grass';

    // Bridges, fords and shorelines along the horizontal runs in this row; traffic stops at a cut that's blocked.
    const bridges = [];
    let road = false, rail = false;
    for (const r of rects) {
      if (!r.horiz || r.sg.a.i !== i) continue;
      if (r.L.kind === 'road') road = true; else rail = true;
      const lo = r.lo + r.hw, hi = r.hi - r.hw;
      if (rv.hw > 2 && rv.c > lo && rv.c < hi) {
        const x0 = Math.floor(rv.c - rv.hw - 6), x1 = Math.ceil(rv.c + rv.hw + 6);
        const cut = this.addCut(r.L, 'b' + i, this.segS(r.sg, x0), this.segS(r.sg, x1), function () { return !!(this.ref && this.ref.broken); });
        bridges.push({ x0, x1, line: r.L, cut, kind: r.L.kind });
      }
      if (bedDam) {
        const bx = bedDam.bedX(i), w = this.bedW(bedDam, i) + 3;
        if (bx > lo && bx < hi) this.addCut(r.L, 'f' + i, this.segS(r.sg, bx - w - 4), this.segS(r.sg, bx + w + 4), () => bedDam.breached && bedDam.floodTo <= i);
      }
      if (sea > 0 && lo < sea + 10) this.addCut(r.L, 's' + i, this.segS(r.sg, Math.max(lo, -EDGE - 60)), this.segS(r.sg, sea + 12), () => true);
    }
    const lineStarts = this.lines.filter((L) => !L.skip && L.i0 === i);
    return { i, road, rail, tiles, fieldVar, bridges, biome, sea, dam, bedDam, lakeDam, lineStarts, airfield };
  }

  render(info) {
    const { i, tiles } = info;
    const s = this.seed;
    // Neighbouring rows, to find field edges for hedgerows.
    const above = this.rowInfo(i + 1), below = this.rowInfo(i - 1);
    const sameField = (inf, col2) => inf && inf.tiles[col2] === 'field' && this.fieldKey(inf.i, col2) === this.fieldKey(i, col2);
    const c = makeCanvas(ART_W, TILE);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(ART_W, TILE);
    const d = img.data;
    const put = (x, y, col) => {
      x |= 0; y |= 0;
      if (x < 0 || y < 0 || x >= ART_W || y >= TILE) return;
      const k = (y * ART_W + x) * 4;
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
    };

    // Ground, fields and water.
    const bNew = BIOME[info.biome], bOld = BIOME[this.prevBiome];
    const blending = info.biome !== this.prevBiome && i >= this.switchRow && i < this.switchRow + 6;
    const blendK = (i - this.switchRow) / 6;
    const biome = info.biome;
    const bedD = info.bedDam, lakeD = info.lakeDam, wallD = info.dam;
    for (let py = 0; py < TILE; py++) {
      const wy = i * TILE + (TILE - 1 - py); // world y in art pixels, increasing "up"
      const rv = this.riverAt(wy / TILE);
      if (biome === 'desert') rv.hw *= 0.6;
      if (biome === 'canyon') rv.hw *= 0.4;
      if (biome === 'coast' || biome === 'ocean') rv.hw = 0;
      const sea = this.seaAt(wy / TILE, biome);
      for (let px = 0; px < ART_W; px++) {
        const n = hash(px, wy, s);
        const tt = tiles[px >> 4];
        let col;
        if (tt === 'field') {
          const fc = px >> 4, fx = px & 15;
          const v = info.fieldVar[fc] % 3, vertical = info.fieldVar[fc] < 3;
          const stripe = ((vertical ? px : wy) % 4) < 2;
          col = v === 0 ? (stripe ? C.wheat : C.wheatD) : v === 1 ? (stripe ? C.crop : C.cropD) : (stripe ? C.plough : C.ploughD);
          if (n < 0.04) col = C.soilD;
          const edge = (fx === 0 && !(fc > 0 && tiles[fc - 1] === 'field' && this.fieldKey(i, fc - 1) === this.fieldKey(i, fc)))
            || (fx === 15 && !(fc < COLS - 1 && tiles[fc + 1] === 'field' && this.fieldKey(i, fc + 1) === this.fieldKey(i, fc)))
            || (py === 0 && !sameField(above, fc))
            || (py === TILE - 1 && !sameField(below, fc));
          if (edge) col = n < 0.3 ? C.hedgeL : C.hedge;
        } else if (tt === 'street') {
          const fx = px & 15;
          col = fx === 0 || fx === 15 ? C.curb : (fx === 7 || fx === 8) && wy % 12 < 6 ? C.streetL : n < 0.05 ? C.streetL : C.street;
        } else {
          const pal = blending && hash(px, wy, s + 77) > blendK ? bOld : bNew;
          col = n < 0.07 ? pal.d : n > 0.95 ? pal.l : pal.g;
          const lf = Math.sin(px * 0.06 + wy * 0.045 + s) + Math.sin(px * 0.023 - wy * 0.031);
          if (lf > 1.3 && n < 0.5) col = pal.d;
          if (pal === BIOME.canyon) col = this.canyonCol(px, wy, n);
          else if (pal === BIOME.desert) {
            const dune = Math.sin(px * 0.035 + wy * 0.12 + Math.sin(wy * 0.02 + px * 0.01) * 3);
            if (dune > 0.75) col = pal.l; else if (dune < -0.8) col = pal.d;
          }
        }
        if (rv.hw > 1) {
          const dx = Math.abs(px - rv.c);
          if (dx < rv.hw) {
            if (dx > rv.hw - 3) col = biome === 'snow' ? C.ice : C.shallow;
            else if (hash(px >> 2, wy, s + 9) < 0.05) col = C.waterL;
            else col = n < 0.3 ? C.waterD : C.water;
          } else if (dx < rv.hw + 3) {
            col = n < 0.3 ? C.sandD : C.sand;
          }
        }
        if (bedD) {
          const t = wy / TILE, bx = bedD.bedX(t), w = this.bedW(bedD, t), dxb = Math.abs(px - bx);
          const wet = bedD.breached && i >= bedD.floodTo;
          if (dxb < w) {
            if (wet) col = dxb > w - 2 ? C.shallow : hash(px >> 1, wy, s + 9) < 0.12 ? C.foam : n < 0.3 ? C.waterD : C.water;
            else col = n < 0.2 ? C.rockD : n < 0.45 ? C.rock : n < 0.7 ? C.sandD : C.sand;
          } else if (dxb < w + 3) col = wet ? C.sandD : n < 0.5 ? C.soilD : C.soil;
        }
        if (lakeD) {
          const bx = lakeD.bedX(lakeD.i);
          const ex = (px - bx) / lakeD.lakeW, ey = (wy - (lakeD.i * TILE + 12)) / (lakeD.lake * TILE + 4);
          const e = ex * ex + ey * ey;
          if (ey >= 0 && e < 1) col = e > 0.82 ? C.shallow : hash(px >> 2, wy, s + 9) < 0.05 ? C.waterL : n < 0.3 ? C.waterD : C.water;
          else if (ey >= 0 && e < 1.18) col = n < 0.3 ? C.sandD : C.sand;
        }
        if (wallD) {
          const bx = wallD.bedX(wallD.i), dxw = Math.abs(px - bx), half = wallD.lakeW + 8;
          if (dxw < half) {
            if (py < 4) col = n < 0.3 ? C.waterD : C.water;
            else if (py <= 11) {
              if (wallD.breached && dxw < wallD.hw + 2) col = py > 8 ? C.foam : hash(px, wy, s + 70) < 0.35 ? C.waterL : C.water;
              else if (wallD.breached && dxw < wallD.hw + 6) col = n < 0.5 ? [112, 106, 98] : [80, 76, 72];
              else col = py === 4 ? C.curb : py === 5 ? [176, 176, 170] : py >= 10 ? [110, 110, 106] : (px % 6 === 0 ? [126, 126, 122] : [150, 150, 144]);
            } else {
              const w = this.bedW(wallD, wallD.i - 0.01);
              if (dxw < w) col = wallD.breached ? (n < 0.5 ? C.foam : C.water) : (n < 0.4 ? C.rock : C.sand);
              else if (dxw < half - 2) col = py === 12 ? [96, 96, 92] : col;
            }
          }
        }
        const ie = biome === 'ocean' ? this.islandE(px, wy / TILE) : 9;
        if (ie < 1) {
          if (ie > 0.8) col = ie > 0.95 ? C.foam : n < 0.3 ? C.sandD : C.sand;
        } else if (sea > 0) {
          if (ie < 1.25 && px < sea) col = ie < 1.1 && hash(px >> 1, wy, s + 9) < 0.25 ? C.foam : n < 0.3 ? C.water : C.shallow;
          else if (px < sea) {
            col = (wy + Math.floor(px / 3)) % 11 === 0 && hash(px >> 2, wy, s + 9) < 0.6 ? C.seaL : n < 0.35 ? C.seaD : C.sea;
          } else if (px < sea + 2) col = C.foam;
          else if (px < sea + 8) col = n < 0.3 ? C.sandD : C.sand;
        }
        put(px, py, col);
      }
    }

    // Roads and railways: any straight runs and corners that touch this row.
    const rects = this.lineRects(i, 0);
    if (rects.length) {
      for (let py = 0; py < TILE; py++) {
        const wy = i * TILE + (TILE - 1 - py);
        const sea = this.seaAt(wy / TILE, biome);
        for (let px = 0; px < ART_W; px++) {
          let best = null, bd = 99, along = 0;
          for (const r of rects) {
            const d0 = r.horiz ? Math.abs(wy - r.c) : Math.abs(px - r.c);
            const a = r.horiz ? px : wy;
            if (d0 > r.hw - 0.5 || a < r.lo || a > r.hi) continue;
            if (d0 < bd || (best && best.L.kind === 'rail' && r.L.kind === 'road' && d0 <= bd)) { best = r; bd = d0; along = a; }
          }
          if (!best) continue;
          if (sea > 0 && px < sea + 8) continue;
          if (bedD && bedD.breached && i >= bedD.floodTo && Math.abs(px - bedD.bedX(wy / TILE)) < this.bedW(bedD, wy / TILE) + 1) continue;
          const br = best.horiz ? info.bridges.find((b) => b.line === best.L && px >= b.x0 && px <= b.x1) : null;
          let col;
          if (best.L.kind === 'road') {
            if (br) col = bd > 5.75 || px === br.x0 || px === br.x1 ? C.rail : px % 3 === 0 ? C.plankD : C.plank;
            else if (bd > 5.75) col = C.shoulder;
            else if (bd > 4.75) col = C.roadL;
            else if (bd < 1 && ((along % 12) + 12) % 12 < 6) col = C.dash;
            else col = hash(px, wy, s + 4) < 0.04 ? C.roadL : C.road;
          } else {
            if (br) col = ((px + py) % 4 === 0) ? C.ridge : C.girder;
            else if (bd > 4.75 || ((along % 4) + 4) % 4 !== 0) col = hash(px, wy, s + 60) < 0.3 ? C.ballastD : C.ballast;
            else col = C.sleeper;
            if (bd === 2.5 || (!best.horiz && bd === 3)) col = C.steel;
          }
          put(px, py, col);
        }
      }
    }

    // Farmhouses and barns, seen from above, each on a small dirt yard.
    tiles.forEach((t, col) => {
      if (t !== 'house') return;
      if (biome === 'desert') {
        // flat-roofed adobe house
        const bx = col * TILE, x0 = bx + 3, y0 = 3, w = 10, h = 10;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x0 + x + 2, y0 + y + 2, BIOME.desert.shade);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const e = x === 0 || y === 0 || x === w - 1 || y === h - 1;
          put(x0 + x, y0 + y, e ? [168, 132, 92] : hash(x0 + x, i * 16 + y, s + 54) < 0.1 ? [194, 160, 114] : [206, 174, 126]);
        }
        put(x0 + 6, y0 + 3, [90, 70, 50]); put(x0 + 7, y0 + 3, [90, 70, 50]);
        return;
      }
      const bx = col * TILE;
      const kind = hash(i, col, s + 30);
      for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) {
        if ((x === 1 || x === 14 || y === 1 || y === 14) && hash(bx + x, i * 16 + y, s + 31) < 0.5) continue;
        put(bx + x, y, hash(bx + x, i * 16 + y, s + 32) < 0.2 ? C.yardD : C.yard);
      }
      if (kind < 0.3) {
        // barn: corrugated roof
        const grey = kind < 0.12;
        const x0 = bx + 1, y0 = 2, w = 13, h = 11;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x0 + x + 2, y0 + y + 2, C.grassShade);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let c2 = (x % 2 === 0) ? (grey ? C.barnG : C.barnA) : (grey ? C.barnGD : C.barnB);
          if (y === Math.floor(h / 2)) c2 = C.ridge;
          if (x === 0 || x === w - 1 || y === 0 || y === h - 1) c2 = C.ridge;
          put(x0 + x, y0 + y, c2);
        }
      } else {
        const alt = kind > 0.75;
        const [ra, rb] = biome === 'snow' ? [C.snowTop, [206, 214, 226]] : alt ? [C.roofA2, C.roofB2] : [C.roofA, C.roofB];
        const x0 = bx + 3, y0 = 3, w = 10, h = 9;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x0 + x + 2, y0 + y + 2, C.grassShade);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let c2 = y < h / 2 ? ra : rb;
          if (y % 2 === 0 && (x + (y >> 1)) % 3 === 0) c2 = c2.map((v) => v - 22);
          if (y === Math.floor(h / 2)) c2 = C.ridge;
          if (x === 0 || x === w - 1 || y === 0 || y === h - 1) c2 = C.ridge;
          put(x0 + x, y0 + y, c2);
        }
        put(x0 + 2, y0 + 1, C.chimney); put(x0 + 3, y0 + 1, C.chimney); put(x0 + 2, y0 + 2, C.chimney); put(x0 + 3, y0 + 2, [60, 60, 60]);
      }
    });

    // Trees: all shadows first, then canopies.
    const trees = [];
    tiles.forEach((t, col) => {
      if (t !== 'tree') return;
      trees.push({
        x: col * TILE + 8 + Math.round((hash(col, i, s + 21) - 0.5) * 4),
        y: 8 + Math.round((hash(col, i, s + 22) - 0.5) * 2),
        r: biome === 'jungle' ? 6 + Math.floor(hash(col, i, s + 23) * 3) : 4 + Math.floor(hash(col, i, s + 23) * 3),
      });
    });
    const treeShadow = BIOME[biome].shade;
    for (const tr of trees) {
      for (let dy = -tr.r; dy <= tr.r; dy++) for (let dx = -tr.r; dx <= tr.r; dx++) {
        if (dx * dx + dy * dy <= tr.r * tr.r) put(tr.x + dx + 2, tr.y + dy + 2, biome === 'farm' || biome === 'coast' || biome === 'ocean' ? C.treeShadow : treeShadow);
      }
    }
    for (const tr of trees) {
      if (biome === 'desert' || biome === 'canyon') tr.r = Math.min(tr.r, 3);
      for (let dy = -tr.r; dy <= tr.r; dy++) for (let dx = -tr.r; dx <= tr.r; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 > tr.r * tr.r) continue;
        const nn = hash(tr.x + dx, i * 16 + tr.y + dy, s + 40);
        let col;
        if (biome === 'snow') {
          // pine: dark needles in a star-ish outline, dusted with snow
          if (Math.abs(dx) + Math.abs(dy) > tr.r * 1.15) continue;
          col = d2 > (tr.r - 1) * (tr.r - 1) ? C.pineD : C.pine;
          if (dx + dy < -1 && nn < 0.45) col = C.snowTop;
        } else if (biome === 'desert' || biome === 'canyon') {
          col = nn < 0.4 ? C.scrubD : C.scrub;
        } else {
          col = d2 > (tr.r - 1) * (tr.r - 1) ? C.treeD : (dx + dy < -tr.r * 0.5 ? C.treeL : C.tree);
          if (nn < 0.14) col = C.treeD;
          // jungle canopy: darker, with broad leaf highlights
          if (biome === 'jungle') col = nn < 0.2 ? [24, 70, 26] : col === C.treeL ? [72, 150, 52] : nn > 0.85 ? [92, 168, 60] : [36, 100, 36];
        }
        put(tr.x + dx, tr.y + dy, col);
      }
    }
    // desert rocks
    tiles.forEach((t, col) => {
      if (t !== 'rock') return;
      const cx = col * TILE + 8, cy = 8, r = 2 + Math.floor(hash(col, i, s + 61) * 3);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r - 1; dx <= r + 1; dx++) {
        if (dx * dx / 1.4 + dy * dy > r * r) continue;
        put(cx + dx, cy + dy, dx + dy > 0 ? C.rockD : C.rock);
      }
    });

    ctx.putImageData(img, 0, 0);
    return c;
  }
}

// Debris-filled gap drawn over a destroyed bridge.
export function brokenBridgeImage(w) {
  const c = makeCanvas(w, TILE);
  const ctx = c.getContext('2d');
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < w; x++) {
      const n = Math.random();
      let col = n < 0.3 ? C.waterD : C.water;
      const edge = Math.min(x, w - 1 - x);
      if (edge < 7 && n < 0.75 - edge * 0.1) col = n < 0.3 ? C.plankD : C.rail;
      else if (n > 0.95) col = C.plank;
      else if (n > 0.9) col = C.waterL;
      ctx.fillStyle = 'rgb(' + col.join(',') + ')';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

// Paint lasting blast damage into a terrain row canvas. (cx, cy) and r are in art pixels relative
// to this row; seed keeps the crater outline continuous across neighbouring rows.
export function scorch(row, cx, cy, r, seed) {
  const c = row.canvas;
  const x0 = Math.max(0, Math.floor(cx - r * 1.3)), x1 = Math.min(c.width - 1, Math.ceil(cx + r * 1.3));
  const y0 = Math.max(0, Math.floor(cy - r * 1.3)), y1 = Math.min(TILE - 1, Math.ceil(cy + r * 1.3));
  if (x1 < x0 || y1 < y0) return;
  const ctx = c.getContext('2d');
  const img = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  const d = img.data;
  const tiles = row.info.tiles;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const k = ((y - y0) * img.width + (x - x0)) * 4;
      const R = d[k], G = d[k + 1], B = d[k + 2];
      if (B > R + 30 && B > G) continue; // water stays water
      const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const edge = r * (0.85 + 0.2 * Math.sin(a * 5 + seed) + 0.1 * Math.sin(a * 11 + seed * 2));
      const tile = tiles[x >> 4];
      const n = Math.random();
      let out = null;
      if (tile === 'house' && dist < edge * 1.4) out = n < 0.4 ? [112, 102, 92] : n < 0.7 ? [74, 54, 42] : [52, 46, 42];
      else if (dist > edge) continue;
      else if (dist < edge * 0.45) out = n < 0.35 ? [40, 30, 22] : [58, 44, 30];
      else if (dist < edge * 0.6) out = n < 0.5 ? [124, 96, 62] : [104, 80, 52];
      else { const m = 0.5 + 0.15 * n; out = [R * m + 8, G * m + 2, B * m]; }
      d[k] = out[0]; d[k + 1] = out[1]; d[k + 2] = out[2];
    }
  }
  ctx.putImageData(img, x0, y0);
}

// Damage a house or city block in a row canvas: 1 = cracked and scorched, 2 = collapsed into rubble.
export function wreckTile(row, col, stage, seed) {
  const ctx = row.canvas.getContext('2d');
  const x0 = col * TILE;
  const img = ctx.getImageData(x0, 0, TILE, TILE);
  const d = img.data;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const k = (y * TILE + x) * 4;
      const n = hash(x + x0, y + row.info.i * 16, seed);
      let out = null;
      if (stage >= 2) {
        if (x === 0 || y === 0 || x === TILE - 1 || y === TILE - 1) { if (n < 0.5) continue; }
        out = n < 0.25 ? [112, 102, 92] : n < 0.5 ? [86, 78, 70] : n < 0.7 ? [64, 54, 46] : n < 0.82 ? [150, 140, 128] : n < 0.9 ? [96, 66, 40] : [44, 40, 38];
      } else {
        const crack = (Math.abs(x - y - 2) < 1 && n < 0.7) || (Math.abs(x + y - 16) < 1 && n < 0.6);
        if (crack) out = [40, 36, 32];
        else if (n < 0.22) out = [d[k] * 0.5, d[k + 1] * 0.48, d[k + 2] * 0.45];
      }
      if (out) { d[k] = out[0]; d[k + 1] = out[1]; d[k + 2] = out[2]; }
    }
  }
  ctx.putImageData(img, x0, 0);
}
