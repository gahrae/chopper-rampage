// Field operations: operations built around rivers, airfields, passes, beaches, lakes and camps, the
// units and set pieces they use, and their effects (shell trails, parachutes, coloured smoke, oil-well
// smoke, heat shimmer, cracking ice). installField() merges the tables into game.js and adds the
// methods to Game's prototype; game.js calls into them from a handful of hooks.

import { SPR, drawSprite } from './sprites.js';
import { drawText as text } from './font.js';

let W = 1280, H = 960, GROUND = null, VEHICLES = null;
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const near = (a, b, r) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy < r * r; };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
const R = (ctx, c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const live = (g) => g && !g.dead && !g.gone;

// Unit table entries. fx: handled here. flat: drawn in the first pass, under everything else.
// civ: civilian or neutral (strikes damage it, guns and seekers ignore it); pen: hitting it is civilian
// damage. hot: an engine that shimmers while running. unarmed: an ally that doesn't shoot.
const SCENERY = { hp: 999, r: 0, score: 0, cd: 99, friendly: true, fx: true, scenery: true };
const CIV = { cd: 99, friendly: true, civ: true, pen: true, fx: true, score: 0 };
export const FIELD_GROUND = {
  manpads:   { hp: 1, r: 10, score: 150, cd: 99, soft: true, fx: true },
  eng:       { hp: 1, r: 9, score: 120, cd: 99, soft: true, fx: true },
  bridgetruck: { hp: 3, r: 20, score: 500, cd: 99, soft: true, fx: true, hot: true },
  fengineer: { hp: 2, r: 9, score: 0, cd: 99, friendly: true, soft: true, ally: true, unarmed: true, fx: true },
  fbridgetruck: { hp: 5, r: 20, score: 0, cd: 99, friendly: true, ally: true, unarmed: true, fx: true, hot: true },
  quadaa:    { hp: 3, r: 20, score: 450, cd: 3.2, fx: true, hot: true },
  hovercraft: { hp: 4, r: 24, score: 500, cd: 2.8, soft: true, fx: true, hot: true },
  fhover:    { hp: 8, r: 24, score: 0, cd: 99, friendly: true, ally: true, unarmed: true, fx: true, hot: true },
  flander:   { hp: 8, r: 26, score: 0, cd: 99, friendly: true, ally: true, unarmed: true, fx: true },
  watchtower: { hp: 2, r: 16, score: 350, cd: 2.6, fx: true },
  fence:     { hp: 1, r: 16, score: 20, cd: 99, fx: true, flat: true },
  barracks:  { hp: 4, r: 30, score: 500, cd: 99, fx: true },
  prisonhut: { ...CIV, hp: 2, r: 18 },
  mortar:    { hp: 2, r: 16, score: 300, cd: 99, soft: true, fx: true },
  howitzer:  { hp: 3, r: 20, score: 600, cd: 99, fx: true },
  mrl:       { hp: 3, r: 20, score: 600, cd: 99, soft: true, fx: true, hot: true },
  launcher:  { hp: 3, r: 22, score: 900, cd: 99, soft: true, fx: true, hot: true },
  decoy:     { hp: 1, r: 22, score: 0, cd: 99, soft: true, fx: true },
  hedgehog:  { hp: 2, r: 12, score: 40, cd: 99, fx: true, flat: true },
  wire:      { hp: 1, r: 16, score: 20, cd: 99, fx: true, flat: true },
  pillbox:   { hp: 4, r: 22, score: 550, cd: 3.2, fx: true },
  mgnest:    { hp: 2, r: 16, score: 250, cd: 2.6, soft: true, fx: true },
  pumpstation: { hp: 3, r: 22, score: 500, cd: 99, fx: true },
  ferry:     { hp: 2, r: 24, score: 400, cd: 99, soft: true, fx: true },
  odam:      { hp: 6, r: 50, score: 2500, cd: 99, fx: true },
  medevac:   { hp: 10, r: 22, score: 0, cd: 99, friendly: true, ally: true, unarmed: true, fx: true },
  bus:       { hp: 4, r: 20, score: 0, cd: 99, friendly: true, ally: true, unarmed: true, fx: true, hot: true },
  hospital:  { ...CIV, hp: 4, r: 40 },
  hut:       { ...CIV, hp: 2, r: 18 },
  stall:     { ...CIV, hp: 1, r: 14 },
  washing:   { ...CIV, hp: 1, r: 14, flat: true },
  pen:       { ...CIV, hp: 1, r: 18 },
  cart:      { ...CIV, hp: 1, r: 12 },
  haystack:  { ...CIV, hp: 1, r: 12 },
  silo:      { ...CIV, pen: false, hp: 3, r: 16, score: 150 },
  windmill:  { ...CIV, pen: false, hp: 2, r: 16, score: 150 },
  greenhouse: { ...CIV, pen: false, hp: 1, r: 22, score: 100 },
  pipeline:  { ...SCENERY, flat: true },
  ropebridge: { ...SCENERY, flat: true },
  seawall:   { ...SCENERY, flat: true },
  valley:    { ...SCENERY, flat: true },
  tunnel:    { ...SCENERY, r: 30 },
  oilwell:   { ...SCENERY, r: 18 },
};
export const FIELD_OPS = {
  battery: 'COUNTER-BATTERY',
  beach: 'BEACHHEAD',
  damtime: 'BREACH THE DAM ON TIME',
  medevac: 'MEDEVAC ESCORT',
  prison: 'FREE THE PRISONERS',
};
const FIELD_FOES = ['BATTERY', 'DEFENCES', 'DAM', 'WATCHTOWER', 'FENCE', 'THREAT', 'ATTACKERS'];
// Which of these operations each area offers (the older ones are listed in game.js).
const FIELD_BIOMES = {
  farm: ['battery', 'damtime', 'medevac', 'prison'],
  desert: ['battery', 'medevac'],
  canyon: ['damtime', 'medevac'],
  snow: ['battery', 'medevac'],
  coast: ['beach', 'medevac'],
  jungle: ['medevac', 'prison'],
};
const WHEELS = new Set(['truck', 'supply', 'jeep', 'bridgetruck', 'mrl', 'launcher', 'tank', 'quadaa', 'samtruck']);
const PRE = {
  battery: 'OUR FIREBASE IS UNDER ARTILLERY FIRE',
  beach: 'THE LANDING BEACH IS AHEAD',
  damtime: 'A DAM ABOVE THE ENEMY ROUTE',
  medevac: 'A MEDEVAC NEEDS AN ESCORT',
  prison: 'A PRISON CAMP AHEAD',
};

export function installField(Game, deps) {
  W = deps.W; H = deps.H; GROUND = deps.GROUND; VEHICLES = deps.VEHICLES;
  Object.assign(GROUND, FIELD_GROUND);
  Object.assign(deps.OP_NAMES, FIELD_OPS);
  for (const l of FIELD_FOES) deps.FOE_LABELS.add(l);
  Object.assign(deps.CLASS, {
    quadaa: 'armour', howitzer: 'armour', launcher: 'soft', decoy: 'soft', mrl: 'soft', bridgetruck: 'soft',
    hovercraft: 'soft', ferry: 'soft', eng: 'soft', manpads: 'soft', mortar: 'soft', mgnest: 'soft',
  });
  Object.assign(deps.SECONDARY, { mrl: 3, launcher: 4, pumpstation: 4, bridgetruck: 2, howitzer: 2 });
  for (const k of ['quadaa', 'mrl', 'bridgetruck', 'hovercraft', 'launcher', 'ferry']) VEHICLES.add(k);
  for (const k of ['eng', 'fengineer', 'manpads']) deps.ON_FOOT.add(k);
  for (const [k, v] of Object.entries(Field)) Game.prototype[k] = v;
}

const Field = {
  // ------------------------------------------------------------ shared helpers

  fieldChoices() {
    return FIELD_BIOMES[this.biome] || [];
  },

  // Leave an operation that can't run here (no beach on screen for the beachhead).
  fieldAbort(op, why) {
    this.popups.push({ x: W / 2, y: H * 0.4, text: why, t: 0 });
    for (const g of this.ground) if (g.op && g.kind !== 'pad') g.gone = true;
    this.scroll = op.saved || 60;
    this.op = null;
  },

  // A row across the river near the middle of the screen, and the open water either side of it.
  findRiverY() {
    let best = null;
    for (let y = H * 0.22; y < H * 0.72; y += 24) {
      if (this.riverXAt(y) == null) continue;
      const s = this.riverSpan(y);
      if (s.x1 - s.x0 < 50 || s.x1 - s.x0 > 560) continue;
      if (best == null || Math.abs(y - H * 0.45) < Math.abs(best - H * 0.45)) best = y;
    }
    return best;
  },

  riverSpan(y) {
    const rx = this.riverXAt(y);
    const wet = (x) => { const t = this.terrainAt(x, y); return t === 'water' || t === 'shore' || t === 'ford'; };
    let x0 = rx, x1 = rx;
    while (x0 > 0 && wet(x0 - 6)) x0 -= 6;
    while (x1 < W && wet(x1 + 6)) x1 += 6;
    return { x0: x0 - 6, x1: x1 + 6, rx };
  },

  // Drive a unit toward a point at a speed (sets its velocity and facing).
  steer(g, tx, ty, sp, dt) {
    const dx = tx - g.x, dy = ty - g.y, d = Math.hypot(dx, dy);
    if (d < 4) { g.vx = 0; g.vy = 0; return true; }
    g.vx = dx / d * sp;
    g.vy = dy / d * sp;
    g.body = turnTo(g.body || 0, Math.atan2(dy, dx) + Math.PI / 2, 5 * dt);
    if (g.kind === 'eng' || g.kind === 'fengineer' || g.kind === 'soldier' || g.kind === 'commando' || g.kind === 'survivor') g.spin += dt * 10;
    return false;
  },

  civHit(g, loss) {
    if (this.attract || this.state !== 'playing') return;
    this.civHits++;
    this.score = Math.max(0, this.score - loss);
    this.popups.push({ x: g.x, y: g.y - 30, text: 'CIVILIAN DAMAGE -' + loss, t: 0 });
  },

  // A vehicle goes under the water (the dam flood): no explosion, just a splash and the score.
  sinkUnit(g, label = 'SUNK') {
    if (g.dead) return;
    g.dead = true;
    if (g.group) this.groupKill(g);
    const st = GROUND[g.kind];
    if (this.stats && !st.friendly) this.stats.kills.ice = (this.stats.kills.ice || 0) + 1;
    (this.sinkers || (this.sinkers = [])).push({ x: g.x, y: g.y, rot: g.body || 0, kind: g.kind, t: 0 });
    this.splash(g.x, g.y);
    this.sfx.at(g.x, g.y).splash && this.sfx.at(g.x, g.y).splash();
    if (!st.friendly) {
      this.kill(st.score, g.x, g.y - 20, label);
      if (VEHICLES.has(g.kind)) this.objective('vehicles');
    }
  },

  // Coloured smoke: green for friendlies, red on targets.
  smokePuff(x, y, col) {
    const c = col === 'red' ? '235,70,60' : col === 'yellow' ? '240,210,80' : '110,230,110';
    this.parts.push({ type: 'smoke', x: x + rand(-4, 4), y: y + rand(-4, 4), vx: rand(4, 16), vy: rand(-40, -18), life: rand(1.2, 1.8), t: 0, size: rand(6, 11), col: c });
  },

  // ------------------------------------------------------------ shells, rockets and their trails

  // A lobbed round from (x0,y0) to (x1,y1). air: bursts at the gunship's height instead of on the ground.
  lob(x0, y0, x1, y1, o = {}) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    const s = { x0, y0, x1, y1, t: 0, dur: o.dur || clamp(d / 260, 1.2, 3.4), h: o.h ?? clamp(d * 0.35, 60, 260), dmg: o.dmg || 1,
      air: !!o.air, rocket: !!o.rocket, onHit: o.onHit, pts: [], trailT: 0, r: o.r || 40 };
    (this.shells || (this.shells = [])).push(s);
    return s;
  },

  shellPos(s) {
    const k = Math.min(1, s.t / s.dur);
    return { x: s.x0 + (s.x1 - s.x0) * k, y: s.y0 + (s.y1 - s.y0) * k - s.h * 4 * k * (1 - k), gy: s.y0 + (s.y1 - s.y0) * k };
  },

  updateShells(dt) {
    if (!this.shells) return;
    const sc = this.scroll * dt;
    const p = this.player;
    for (const s of this.shells) {
      s.y0 += sc; s.y1 += sc;
      for (const q of s.pts) q[1] += sc;
      s.t += dt;
      if ((s.trailT -= dt) <= 0) {
        s.trailT = s.rocket ? 0.03 : 0.05;
        const q = this.shellPos(s);
        s.pts.push([q.x, q.y]);
        if (s.rocket && Math.random() < 0.6) this.parts.push({ type: 'smoke', x: q.x, y: q.y, vx: 0, vy: 0, life: 0.7, t: 0, size: 5, light: true });
      }
      if (s.t < s.dur) continue;
      s.dead = true;
      (this.trails || (this.trails = [])).push({ pts: s.pts, t: 0, life: s.rocket ? 2.5 : 5, rocket: s.rocket });
      if (s.air) {
        this.bursts.push({ x: s.x1, y: s.y1, t: 0, life: 0.75, r: 46 });
        this.sfx.at(s.x1).boom(false);
        continue;
      }
      if (this.terrainAt(s.x1, s.y1) === 'water') this.splash(s.x1, s.y1);
      else this.explode(s.x1, s.y1, s.rocket ? 0.6 : 0.8, { debris: true });
      this.sfx.at(s.x1, s.y1).thump();
      const at = { x: s.x1, y: s.y1 };
      for (const a of this.ground) {
        if (a.dead) continue;
        if (GROUND[a.kind].ally && near(a, at, s.r * 0.6 + a.r) && !(a.kind === 'medevac' && a.z > 0.3)) this.allyHurt(a, s.dmg);
      }
      // A round that lands right under a low gunship still catches it.
      if (p && p.alive && near(p, at, 26) && !this.dev.god && !(p.inv > 0)) this.hurtPlayer();
      if (s.onHit) s.onHit(at);
    }
    this.shells = this.shells.filter((s) => !s.dead);
    if (this.trails) {
      for (const tr of this.trails) { tr.t += dt; for (const q of tr.pts) q[1] += sc; }
      this.trails = this.trails.filter((tr) => tr.t < tr.life);
    }
  },

  drawShells(ctx) {
    // Faint trails hang in the sky and point back to the guns.
    for (const tr of this.trails || []) {
      const a = (1 - tr.t / tr.life) * (tr.rocket ? 0.35 : 0.3);
      ctx.fillStyle = 'rgba(235,235,225,' + a.toFixed(3) + ')';
      for (const q of tr.pts) ctx.fillRect(Math.round(q[0]) - 2, Math.round(q[1]) - 2, 4, 4);
    }
    for (const s of this.shells || []) {
      ctx.fillStyle = 'rgba(240,240,230,0.35)';
      for (const q of s.pts) ctx.fillRect(Math.round(q[0]) - 2, Math.round(q[1]) - 2, 4, 4);
      const q = this.shellPos(s);
      // its shadow on the ground, then the round itself
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(Math.round(q.x) - 2, Math.round(q.gy) - 1, 5, 3);
      R(ctx, s.rocket ? '#ffd34d' : '#fff3b0', Math.round(q.x) - 3, Math.round(q.y) - 3, 6, 6);
      if (s.rocket) R(ctx, '#ff8a2a', Math.round(q.x) - 2, Math.round(q.y) + 3, 4, 4);
      // where it will land
      if (!s.air && s.t > s.dur * 0.4) {
        const k = 0.4 + 0.4 * Math.sin(this.time * 18);
        ctx.strokeStyle = 'rgba(255,80,60,' + k.toFixed(2) + ')';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x1, s.y1, 12, 0, TAU); ctx.stroke();
      }
    }
  },

  // ------------------------------------------------------------ parachutes and transport planes

  // A transport crosses the screen and drops n parachutes around (x, y). kind: soldier, crate, commando.
  paraDrop(x, y, n, kind = 'soldier', fromLeft = Math.random() < 0.5) {
    const plane = { x: fromLeft ? -120 : W + 120, y: y - 30, vx: fromLeft ? 260 : -260, drops: [], kind };
    for (let k = 0; k < n; k++) plane.drops.push(x + (k - (n - 1) / 2) * 46 * (fromLeft ? 1 : -1));
    (this.planes || (this.planes = [])).push(plane);
  },

  updateChutes(dt) {
    const sc = this.scroll * dt;
    const wind = (this.weather && this.weather.wind) || 0;
    for (const pl of this.planes || []) {
      pl.x += pl.vx * dt; pl.y += sc;
      while (pl.drops.length && (pl.vx > 0 ? pl.x >= pl.drops[0] : pl.x <= pl.drops[0])) {
        pl.drops.shift();
        (this.chutes || (this.chutes = [])).push({ x: pl.x, y: pl.y + 20, z: 120, kind: pl.kind, sway: rand(0, TAU) });
      }
      if (pl.x < -200 || pl.x > W + 200) pl.dead = true;
    }
    if (this.planes) this.planes = this.planes.filter((pl) => !pl.dead);
    for (const c of this.chutes || []) {
      c.sway += dt;
      c.y += sc;
      c.x += (wind * 0.4 + Math.sin(c.sway * 1.6) * 8) * dt;
      c.z -= (c.cut ? 260 : 34) * dt;
      if (!c.cut) for (const s of this.pShots) if (!s.dead && Math.abs(s.x - c.x) < 14 && Math.abs(s.y - (c.y - 10)) < 14) {
        s.dead = true; c.cut = true;
        this.popups.push({ x: c.x, y: c.y - 24, text: 'CHUTE CUT', t: 0 });
      }
      if (c.z > 0) continue;
      c.dead = true;
      if (this.terrainAt(c.x, c.y) === 'water') { this.splash(c.x, c.y); continue; }
      if (c.cut) { if (c.kind === 'crate') this.explode(c.x, c.y, 0.4); else this.kill(GROUND.soldier.score, c.x, c.y - 16); continue; }
      if (c.kind === 'crate') this.addGround('crate', c.x, c.y, { op: !!this.op });
      else if (c.kind === 'commando') this.addGround('commando', c.x, c.y, { op: true, hp: 2, fireT: 1 });
      else this.addGround('soldier', c.x, c.y, { vx: rand(-10, 10), vy: rand(4, 12), fireT: rand(1, 3), op: !!this.op, foe: !!this.op });
    }
    if (this.chutes) this.chutes = this.chutes.filter((c) => !c.dead);
  },

  drawChutes(ctx) {
    for (const c of this.chutes || []) {
      const sx = c.z * 0.25, sy = c.z * 0.4;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(Math.round(c.x + sx) - 9, Math.round(c.y + sy) - 6, 18, 9);
      const x = Math.round(c.x), y = Math.round(c.y);
      if (c.kind === 'crate') this.drawCrate(ctx, x, y, false, 0.8);
      else drawSprite(ctx, SPR.soldier, x, y, 0, {});
      if (c.cut) continue;
      // canopy: lines to the load, then the dome
      ctx.fillStyle = 'rgba(30,30,30,0.6)';
      ctx.fillRect(x - 9, y - 18, 2, 14); ctx.fillRect(x + 7, y - 18, 2, 14);
      const col = c.kind === 'soldier' ? '#8a8f6a' : '#e8e4d8';
      R(ctx, col, x - 15, y - 27, 30, 9);
      R(ctx, col, x - 12, y - 30, 24, 3);
      R(ctx, 'rgba(0,0,0,0.18)', x - 15, y - 21, 30, 3);
      R(ctx, 'rgba(255,255,255,0.25)', x - 3, y - 30, 6, 12);
    }
    for (const pl of this.planes || []) {
      drawSprite(ctx, SPR.transport, pl.x + 40, pl.y + 70, pl.vx > 0 ? Math.PI / 2 : -Math.PI / 2, { shadow: true });
      drawSprite(ctx, SPR.transport, pl.x, pl.y, pl.vx > 0 ? Math.PI / 2 : -Math.PI / 2, {});
    }
  },

  // ------------------------------------------------------------ pipelines

  pipeIgnite(pl, x) {
    if (pl.fires.some((f) => x >= f.a - 20 && x <= f.b + 20)) return;
    pl.fires.push({ a: x, b: x, t: 0 });
    this.sfx.at(x, pl.y).crackle && this.sfx.at(x, pl.y).crackle();
    this.popups.push({ x, y: pl.y - 30, text: 'PIPELINE ALIGHT', t: 0 });
  },

  updatePipe(dt, pl) {
    for (const f of pl.fires) {
      f.t += dt;
      f.a = Math.max(pl.x0, f.a - 150 * dt);
      f.b = Math.min(pl.x1, f.b + 150 * dt);
      // Fire along the burning stretch, fiercest at the running fronts.
      for (const fx of [f.a, f.b]) if (Math.random() < dt * 30) this.parts.push({ type: 'spark', x: fx + rand(-6, 6), y: pl.y + rand(-6, 4), vx: rand(-12, 12), vy: rand(-90, -40), life: rand(0.3, 0.6), t: 0, size: 3, col: pick(['#fff3b0', '#ffd34d', '#ff8a2a']) });
      if (f.t < 9 && Math.random() < dt * 18) { const x = rand(f.a, f.b); this.parts.push({ type: 'spark', x, y: pl.y + rand(-4, 4), vx: rand(-10, 10), vy: rand(-70, -30), life: rand(0.3, 0.6), t: 0, size: 3, col: pick(['#ffd34d', '#ff8a2a', '#e0402a']) }); }
      if (f.t < 12 && Math.random() < dt * 5) this.parts.push({ type: 'smoke', x: rand(f.a, f.b), y: pl.y - 6, vx: rand(5, 15), vy: rand(-30, -14), life: 1.6, t: 0, size: rand(7, 12) });
      for (const g of this.ground) if (g.kind === 'pumpstation' && !g.dead && g.pipe === pl && g.x >= f.a - 10 && g.x <= f.b + 10) { this.src = 'chain'; this.killGround(g); }
    }
  },

  // ------------------------------------------------------------ the global tick (after updateGround)

  tickField(dt) {
    this.updateShells(dt);
    this.updateChutes(dt);
    if (this.sinkers) { for (const s of this.sinkers) { s.t += dt; s.y += this.scroll * dt; } this.sinkers = this.sinkers.filter((s) => s.t < 2.4); }
    if (this.fdecals) { for (const d of this.fdecals) d.y += this.scroll * dt; this.fdecals = this.fdecals.filter((d) => d.y < H + 120); }
    if (this.fflyers) this.updateFlyers2(dt);
    if (this.flood) this.updateFlood(dt);
    this.updateMarkers(dt);
    const p = this.player;
    for (const g of this.ground) {
      if (g.dead || g.gone) continue;
      if (g.smoke && (g.smokeT = (g.smokeT || 0) - dt) <= 0) { g.smokeT = 0.1; this.smokePuff(g.x + 6, g.y - 4, g.smoke); }
      if (g.kind === 'radar') this.sweepRadar(g, dt, p);
      else if (g.kind === 'pipeline') this.updatePipe(dt, g);
      else if (g.kind === 'oilwell' && Math.random() < dt * 20) this.parts.push({ type: 'spark', x: g.x + rand(-8, 8), y: g.y - 6, vx: rand(-10, 10), vy: rand(-90, -40), life: rand(0.3, 0.5), t: 0, size: 3, col: pick(['#fff3b0', '#ffd34d', '#ff8a2a']) });
    }
  },

  // Bits that come off breaking things: windmill sails, a toppling silo, sheets of glass.
  updateFlyers2(dt) {
    for (const f of this.fflyers) {
      f.t += dt;
      f.y += this.scroll * dt;
      if (f.kind === 'sail') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.98; f.vy *= 0.98; f.rot += f.spin * dt; f.spin *= 0.985; }
      if (f.kind === 'silo') f.fall = Math.min(1, f.fall + dt * (0.6 + f.fall * 2.4));
    }
    this.fflyers = this.fflyers.filter((f) => f.kind === 'silo' ? f.y < H + 100 : f.t < 2.2);
  },

  // ------------------------------------------------------------ per-unit behaviour (from updateGround)

  updateField(g, dt, canTarget, p) {
    switch (g.kind) {
      case 'manpads': {
        // A short warning (a red line to the gunship) and then one fast missile.
        if (!canTarget || g.y < 40 || g.y > H - 60) { g.aimT = null; break; }
        const d = Math.hypot(p.x - g.x, p.y - g.y);
        if (g.aimT == null) {
          if ((g.fireT -= dt) <= 0 && d < 560 && !this.hidden(g)) { g.aimT = 0.9; this.sfx.lock(); }
        } else if ((g.aimT -= dt) <= 0) {
          g.aimT = null;
          g.fireT = rand(7, 10);
          g.revealT = 4;
          if (this.rockets.length < 7) {
            this.fireRocket({ x: g.x, y: g.y - 8, a: Math.atan2(p.y - g.y, p.x - g.x), speed: 200, life: 4, smokeT: 0, fast: true });
            this.sfx.at(g.x).rocket();
            for (let k = 0; k < 8; k++) this.parts.push({ type: 'smoke', x: g.x + rand(-10, 10), y: g.y + rand(-6, 6), vx: rand(-30, 30), vy: rand(-30, 10), life: rand(0.8, 1.4), t: 0, size: rand(8, 13), light: true });
          }
        }
        break;
      }
      case 'quadaa': {
        if (canTarget) g.turret = turnTo(g.turret, Math.atan2(p.y - g.y, p.x - g.x), 3 * dt);
        // It stops to fire.
        if (g.burst > 0) { if (!g.stopped) { g.stopped = [g.vx, g.vy]; g.vx = 0; g.vy = 0; } }
        else if (g.stopped) { [g.vx, g.vy] = g.stopped; g.stopped = null; }
        break;
      }
      case 'hovercraft': case 'fhover': {
        if ((g.fxT -= dt) <= 0) {
          g.fxT = 0.05;
          const wet = this.terrainAt(g.x, g.y) === 'water';
          for (let k = 0; k < 2; k++) {
            const a = rand(0, TAU);
            this.parts.push({ type: wet ? 'foam' : 'dust', x: g.x + Math.cos(a) * 24, y: g.y + Math.sin(a) * 30, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, life: rand(0.5, 0.9), t: 0, ground: true, size: 8,
              col: wet ? (Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4') : '200,180,140' });
          }
        }
        g.spin += dt * 20;
        if (g.tx != null && !g.unloaded && Math.abs(g.x - g.tx) < 8) {
          g.vx = 0; g.vy = 0; g.unloaded = true;
          if (g.kind === 'hovercraft') { if (Math.random() < 0.5) this.spawnTroops(g.x + 30, g.y, 10, rand(-5, 5)); else this.addGround('jeep', g.x + 34, g.y, { vx: 50, vy: rand(-20, 20), roam: true }); }
          else if (g.onLand) g.onLand(g);
          this.later(3, () => { if (live(g)) { g.vx = g.kind === 'hovercraft' ? -70 : 0; g.body = -Math.PI / 2; g.leaving = true; } });
        }
        break;
      }
      case 'flander': {
        // A landing craft runs in until its bow is on the sand, then drops the ramp. Off screen there is no
        // terrain to read, which must not count as sand (it used to land them off the left edge).
        const bow = g.x > 20 ? this.terrainAt(g.x + 30, g.y) : null;
        if (!g.done && bow && bow !== 'water') {
          g.done = true; g.vx = 0;
          if (g.onLand) g.onLand(g);
        }
        break;
      }
      case 'watchtower': g.sweep = (g.sweep || rand(0, TAU)) + dt * 0.9; break;
      case 'mortar': case 'howitzer': {
        g.blastT = Math.max(0, (g.blastT || 0) - dt);
        if (g.y < 10 || g.y > H - 10 || this.state !== 'playing') break;
        if ((g.fireT -= dt) > 0) break;
        const tgt = this.lobTarget(g);
        if (!tgt) { g.fireT = 1; break; }
        g.fireT = g.kind === 'howitzer' ? rand(6.5, 8.5) : rand(4.5, 6.5);
        g.turret = Math.atan2(tgt.y - g.y, tgt.x - g.x);
        g.blastT = 0.25;
        const spread = g.kind === 'howitzer' ? 40 : 30;
        const s = this.lob(g.x, g.y - 8, tgt.x + rand(-spread, spread), tgt.y + rand(-spread, spread), { h: g.kind === 'howitzer' ? 300 : 150, dur: g.kind === 'howitzer' ? 3.2 : 2.2, air: tgt.air, onHit: tgt.onHit });
        if (g.kind === 'mortar') g.revealT = 2;
        for (let k = 0; k < 5; k++) this.parts.push({ type: 'smoke', x: g.x + rand(-6, 6), y: g.y - 10, vx: rand(-15, 15), vy: rand(-40, -15), life: rand(0.6, 1), t: 0, size: rand(6, 10), light: true });
        this.parts.push({ type: 'spark', x: g.x, y: g.y - 10, vx: 0, vy: -30, life: 0.12, t: 0, size: 9, col: '#fff3b0' });
        this.sfx.at(g.x, g.y).thump();
        s.from = g;
        break;
      }
      case 'mrl': {
        // A ripple of rockets at a friendly position (or the gunship), then a long reload.
        if (g.y < 20 || g.y > H - 20 || this.state !== 'playing') break;
        if (g.salvo > 0) {
          if ((g.salvoT -= dt) <= 0) {
            g.salvo--; g.salvoT = 0.14;
            const t = g.target;
            this.lob(g.x + rand(-8, 8), g.y - 10, t.x + rand(-70, 70), t.y + rand(-50, 50), { rocket: true, h: 90, dur: rand(1.2, 1.6), air: t.air, r: 34, onHit: t.onHit });
            this.sfx.at(g.x).rocket();
            this.parts.push({ type: 'smoke', x: g.x, y: g.y, vx: rand(-20, 20), vy: rand(-20, 0), life: 1.2, t: 0, size: 10, light: true });
            if (!g.salvo) g.fireT = rand(9, 12);
          }
        } else if ((g.fireT -= dt) <= 0) {
          const t = this.lobTarget(g);
          if (t) { g.target = t; g.salvo = 10; g.salvoT = 0; g.revealT = 3; } else g.fireT = 1;
        }
        break;
      }
      case 'ferry': {
        // Back and forth across the river with a truck aboard, waiting a moment at each bank.
        if (g.wait > 0) { g.wait -= dt; g.vx = 0; break; }
        g.vx = g.dir * 30;
        if ((g.dir > 0 && g.x >= g.x1) || (g.dir < 0 && g.x <= g.x0)) { g.dir *= -1; g.wait = 2.5; }
        break;
      }
      case 'windmill': g.spin += dt * 2.4; break;
      case 'medevac': g.spin += dt * 30; break;
      case 'decoy': case 'launcher': g.erect = g.erect || 0; if (g.devRaise) g.erect = Math.min(1, g.erect + dt / 6); break;
      case 'tunnel': {
        // A standalone tunnel (dev panel or normal play) sends out a vehicle now and then until sealed.
        if (g.sealed || !g.auto || this.state !== 'playing') break;
        if ((g.fxT -= dt) <= 0) { g.fxT = rand(5, 8); this.tunnelSpawn(g, pick(['jeep', 'truck', 'tank'])); }
        break;
      }
    }
  },

  // Where artillery aims: the op's base, else our troops and vehicles, else the gunship.
  lobTarget(g) {
    const op = this.op;
    if (op && op.base && live(op.base) && op.baseHp != null) return { x: op.base.x, y: op.base.y, onHit: (at) => { if (near(at, op.base, 80)) { op.baseHp--; op.base.flash = 0.15; } } };
    let best = null, bd = 760;
    for (const a of this.ground) {
      if (a.dead || a.gone) continue;
      const k = a.kind;
      if (!GROUND[k].ally || (k === 'medevac' && a.z > 0.3)) continue;
      const d = Math.hypot(a.x - g.x, a.y - g.y);
      if (d < bd) { bd = d; best = a; }
    }
    if (best) return { x: best.x, y: best.y };
    const p = this.player;
    if (p && p.alive && this.state === 'playing') return { x: p.x + p.vx * 0.8, y: p.y + p.vy * 0.8, air: true };
    return null;
  },

  fireField(g, aim) {
    switch (g.kind) {
      case 'quadaa': g.burst = 8; g.burstT = 0; break;
      case 'hovercraft': case 'watchtower': case 'mgnest':
        g.turret = aim; g.burst = g.kind === 'watchtower' ? 4 : 3; g.burstT = 0; break;
      case 'pillbox':
        for (let k = -1; k <= 1; k++) this.shot(g.x, g.y, aim + k * 0.25, 200);
        break;
    }
  },

  // Called from damageGround: camouflage burns off at the first hit.
  fieldDamage(g) {
    if (g.net && !g.netGone) {
      g.netGone = true;
      for (let k = 0; k < 10; k++) this.parts.push({ type: 'spark', x: g.x + rand(-20, 20), y: g.y + rand(-20, 20), vx: rand(-20, 20), vy: rand(-60, -20), life: rand(0.4, 0.8), t: 0, size: 3, col: pick(['#ffd34d', '#ff8a2a']) });
      this.parts.push({ type: 'smoke', x: g.x, y: g.y, vx: 0, vy: -20, life: 1.2, t: 0, size: 14 });
    }
  },

  // From killGround. Returns true when it has dealt with the whole death.
  killField(g) {
    const k = g.kind, st = GROUND[k];
    if (st.scenery) { g.dead = false; return true; }
    if (k === 'decoy') {
      this.parts.push({ type: 'smoke', x: g.x, y: g.y, vx: 0, vy: -10, life: 0.8, t: 0, size: 16, light: true });
      this.popups.push({ x: g.x, y: g.y - 30, text: 'DECOY', t: 0 });
      this.sfx.at(g.x, g.y).pop && this.sfx.at(g.x, g.y).pop();
      (this.fdecals || (this.fdecals = [])).push({ kind: 'decoy', x: g.x, y: g.y, rot: g.body || 0 });
      return true;
    }
    if (st.civ) {
      this.explode(g.x, g.y, k === 'hospital' ? 1.4 : 0.6, { debris: true });
      this.sfx.at(g.x, g.y).crumble && this.sfx.at(g.x, g.y).crumble();
      this.breakCiv(g);
      if (st.pen) this.civHit(g, k === 'hospital' ? 1000 : 200);
      else this.addScore(st.score, g.x, g.y - 20);
      if (k === 'prisonhut' && this.op && this.op.type === 'prison' && !g.freed) { this.op.lost += g.inside || 0; this.popups.push({ x: g.x, y: g.y - 46, text: 'PRISONERS KILLED', t: 0 }); }
      if (k === 'hospital' && this.op && this.op.type === 'medevac') this.endOp(this.op, false, 'THE FIELD HOSPITAL WAS HIT');
      return true;
    }
    if (k === 'fence') { g.noDecal = true; if (this.op && this.op.type === 'prison') this.op.gap = true; }
    if (k === 'eng' || k === 'manpads' || k === 'mortar' || k === 'mgnest' || k === 'hedgehog' || k === 'wire') g.noDecal = true;
    if (k === 'hovercraft' || k === 'ferry') {
      g.noDecal = true;
      if (this.terrainAt(g.x, g.y) === 'water') this.splash(g.x, g.y);
      else this.decals.push({ spr: SPR.wreckTruck, x: g.x, y: g.y, rot: g.body, smoke: rand(2, 4), fire: rand(1, 3) });
    }
    if (['quadaa', 'mrl', 'launcher', 'bridgetruck'].includes(k)) {
      g.noDecal = true;
      this.decals.push({ spr: k === 'quadaa' ? SPR.wreck : SPR.wreckTruck, x: g.x, y: g.y, rot: g.body, smoke: rand(3, 5), fire: rand(2, 4) });
    }
    if (k === 'watchtower') {
      (this.fflyers || (this.fflyers = [])).push({ kind: 'silo', x: g.x, y: g.y, rot: rand(0, TAU), fall: 0, t: 0, len: 46, col: '#7a5a3a', wid: 12 });
      g.noDecal = true;
    }
    if (k === 'odam') { g.noDecal = true; this.damBreach(g); }
    return false;
  },

  // How each civilian or farm structure breaks.
  breakCiv(g) {
    const k = g.kind;
    const fl = this.fflyers || (this.fflyers = []);
    if (k === 'silo') {
      fl.push({ kind: 'silo', x: g.x, y: g.y, rot: rand(-0.6, 0.6) + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2), fall: 0, t: 0, len: 66, col: '#b8bcc0', wid: 27 });
      for (let n = 0; n < 12; n++) this.parts.push({ type: 'dust', x: g.x + rand(-30, 30), y: g.y + rand(-20, 20), vx: rand(-60, 60), vy: rand(-40, 40), life: 1, t: 0, size: 14, col: '200,190,170', ground: true });
    } else if (k === 'windmill') {
      for (let n = 0; n < 4; n++) { const a = g.spin + n * Math.PI / 2; fl.push({ kind: 'sail', x: g.x, y: g.y - 6, vx: Math.cos(a) * rand(80, 160), vy: Math.sin(a) * rand(80, 160), rot: a, spin: rand(-12, 12), t: 0 }); }
    } else if (k === 'greenhouse') {
      // glass: lots of glinting shards
      for (let n = 0; n < 34; n++) this.parts.push({ type: 'spark', x: g.x + rand(-22, 22), y: g.y + rand(-14, 14), vx: rand(-140, 140), vy: rand(-140, 140), life: rand(0.5, 1.2), t: 0, size: 3, col: pick(['#ffffff', '#d8f4ff', '#a8e0f0']) });
    } else if (k === 'haystack') {
      for (let n = 0; n < 24; n++) this.parts.push({ type: 'debris', x: g.x, y: g.y, vx: rand(-120, 120), vy: rand(-120, 120), z: 0, vz: rand(120, 260), life: rand(0.8, 1.4), t: 0, size: 3, col: pick(['#e8c860', '#c8a040']) });
    } else if (k === 'pen') {
      // the animals scatter
      for (let n = 0; n < 4; n++) { const a = rand(0, TAU); fl.push({ kind: 'sail', critter: true, x: g.x, y: g.y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, rot: a, spin: 0, t: 0 }); }
    } else if (k === 'washing' || k === 'stall') {
      for (let n = 0; n < 12; n++) this.parts.push({ type: 'debris', x: g.x, y: g.y, vx: rand(-100, 100), vy: rand(-100, 100), z: 0, vz: rand(100, 220), life: rand(0.8, 1.3), t: 0, size: 6, col: pick(['#e0503a', '#f2d14b', '#8ec5f0', '#f4f4f0', '#9e2b25']) });
    }
    if (k !== 'washing' && k !== 'pen') this.paintBlast(g.x, g.y, k === 'hospital' ? 14 : 8);
  },

  // ------------------------------------------------------------ blasts (from detonate)

  fieldBlast(x, y, type, radius) {
    const heavy = type === 'buster' || type === 'missile' || type === 'guided' || type === 'drum';
    const power = { buster: 3, drum: 3, missile: 2, guided: 2, bomblet: 0.6 }[type] || 1;
    for (const g of this.ground) {
      if (g.dead) continue;
      switch (g.kind) {
        case 'tunnel':
          if (heavy && !g.sealed && near(g, { x, y }, g.r + radius * 0.7 + 10)) {
            g.hits = (g.hits || 0) + 1;
            g.flash = 0.2;
            if (g.hits >= 2) this.sealTunnel(g);
            else this.popups.push({ x: g.x, y: g.y - 40, text: 'TUNNEL CRACKED: HIT IT AGAIN', t: 0 });
          }
          break;
        case 'pipeline': if (x > g.x0 - 10 && x < g.x1 + 10 && Math.abs(y - g.y) < radius + 12) this.pipeIgnite(g, clamp(x, g.x0, g.x1)); break;
        case 'ropebridge':
          if (!g.snapped && x > g.x0 - radius && x < g.x1 + radius && Math.abs(y - g.y) < radius + 10) {
            g.snapped = true;
            this.popups.push({ x: (g.x0 + g.x1) / 2, y: g.y - 30, text: 'BRIDGE SNAPPED', t: 0 });
            for (const o of this.ground) if (!o.dead && (o.kind === 'soldier' || o.kind === 'eng') && Math.abs(o.y - g.y) < 16 && o.x > g.x0 && o.x < g.x1) this.sinkUnit(o, 'FELL');
          }
          break;
      }
    }
  },

  sealTunnel(g) {
    g.sealed = true;
    for (let k = 0; k < 26; k++) this.parts.push({ type: 'debris', x: g.x + rand(-24, 24), y: g.y + rand(-24, 24), vx: rand(-80, 80) - g.side * 60, vy: rand(-80, 80), z: 0, vz: rand(160, 320), life: rand(0.8, 1.4), t: 0, size: 6, col: pick(['#6a645c', '#8a7a68', '#4a4036']) });
    for (let k = 0; k < 10; k++) this.parts.push({ type: 'dust', x: g.x - g.side * 20, y: g.y + rand(-30, 30), vx: -g.side * rand(40, 100), vy: rand(-30, 30), life: 1.2, t: 0, size: 16, col: '150,130,110', ground: true });
    this.shake = Math.max(this.shake, 10);
    this.sfx.at(g.x, g.y).crumble && this.sfx.at(g.x, g.y).crumble();
    this.sfx.at(g.x, g.y).boom(true);
    let buried = g.queue ? g.queue.length : 0;
    if (g.queue) g.queue.length = 0;
    for (const o of this.ground) if (!o.dead && o !== g && near(o, g, 70) && !GROUND[o.kind].friendly) { this.src = 'chain'; this.killGround(o); buried++; }
    this.kill(800 + buried * 200, g.x - g.side * 40, g.y - 30, buried ? 'TUNNEL SEALED, ' + buried + ' BURIED' : 'TUNNEL SEALED');
  },

  // A vehicle comes out of a tunnel mouth and drives in from the edge.
  tunnelSpawn(g, kind) {
    const v = this.addGround(kind, g.x - g.side * 20, g.y + rand(-8, 8), { op: !!g.op, foe: !!g.op, body: -g.side * Math.PI / 2, troops: kind === 'truck' });
    v.vx = -g.side * 50; v.vy = 0; v.fromTunnel = g; v.turnAt = g.x - g.side * rand(140, 260);
    return v;
  },


  // ------------------------------------------------------------ the dam (breach on time)

  damBreach(g) {
    const v = this.ground.find((o) => o.kind === 'valley' && !o.dead);
    this.flood = { x: v ? v.x : g.x, w: v ? v.w : 220, y0: g.y + 20, front: g.y + 20, t: 0 };
    this.banner = { text: 'DAM BREACHED!', t: 2 };
    this.sfx.at(g.x, g.y).flood();
    this.shake = Math.max(this.shake, 14);
    for (let k = -3; k <= 3; k++) this.explode(g.x + k * 30, g.y + rand(-8, 8), 1.3, { debris: true });
  },

  updateFlood(dt) {
    const f = this.flood;
    f.t += dt;
    f.y0 += this.scroll * dt;
    f.front = Math.min(H + 60, f.front + (this.scroll + 300) * dt);
    if (f.t < 10) {
      for (let k = 0; k < 4; k++) this.parts.push({ type: 'foam', x: f.x + rand(-f.w / 2, f.w / 2), y: f.front + rand(-10, 6), vx: rand(-30, 30), vy: rand(10, 60), life: rand(0.5, 0.9), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
      for (const g of this.ground) {
        if (g.dead || GROUND[g.kind].scenery || g.kind === 'odam' || Math.abs(g.x - f.x) > f.w / 2 || g.y < f.y0 || g.y > f.front) continue;
        if (GROUND[g.kind].friendly && !GROUND[g.kind].civ) continue;
        if (g.col && this.op && this.op.type === 'damtime') this.op.swept++;
        this.sinkUnit(g, 'SWEPT AWAY');
      }
    }
    if (f.t > 18) this.flood = null;
  },

  // Water to drive round: true while the flooded valley is still impassable at x.
  flooded(x) { const f = this.flood; return f && f.t < 14 && Math.abs(x - f.x) < f.w / 2 + 50; },

  // ------------------------------------------------------------ dressing new rows in normal play

  dressRow(row) {
    if (this.attract || row.info.i < 16) return;
    const info = row.info, cy = row.y + 48 / 2, b = info.biome;
    const gm = this.dev.groundMul;
    const cols = (f) => { const out = []; info.tiles.forEach((t, c) => { if (f(t, c)) out.push(c); }); return out; };
    const at = (c) => (c * 16 + 8) * 3;
    // Camouflage nets over some of the guns and tanks that just appeared.
    for (const g of this.ground) if (!g.op && !g.netChecked && Math.abs(g.y - cy) < 48 && ['tank', 'aa', 'sam', 'flak'].includes(g.kind)) { g.netChecked = true; if (this.sector >= 2 && (b === 'farm' || b === 'jungle' || b === 'snow') && Math.random() < 0.1) g.net = true; }
    // Village life round the houses.
    if ((b === 'farm' || b === 'jungle' || b === 'coast') && info.tiles.includes('house') && Math.random() < 0.35) {
      const c = cols((t, i) => (t === 'grass' || t === 'field') && (info.tiles[i - 1] === 'house' || info.tiles[i + 1] === 'house'));
      if (c.length) this.addGround(pick(['stall', 'washing', 'pen', 'cart', 'haystack']), at(pick(c)) + rand(-10, 10), cy + rand(-8, 8));
    }
    // Farm buildings out in the fields.
    if (b === 'farm' && Math.random() < 0.06 * gm) {
      const c = cols((t, i) => (t === 'grass' || t === 'field') && i > 1 && i < 25);
      if (c.length) { const x = at(pick(c)); const k = pick(['silo', 'silo', 'windmill', 'greenhouse']); this.addGround(k, x, cy, { spin: rand(0, TAU) }); if (k === 'silo' && Math.random() < 0.5) this.addGround('silo', x + 33, cy + 3); }
    }
    // Desert: a pipeline with pumping stations, and burning wells.
    if (b === 'desert' && info.i - (this.lastPipe || -99) > 40 && Math.random() < 0.04 * gm) {
      this.lastPipe = info.i;
      this.spawnPipeline(cy);
    } else if (b === 'desert' && Math.random() < 0.02 * gm) {
      const c = cols((t, i) => t === 'grass' && i > 2 && i < 24);
      if (c.length) this.addGround('oilwell', at(pick(c)), cy);
    }
    // Jungle rivers: rope footbridges and log ferries.
    if (b === 'jungle' && info.tiles.includes('water') && !info.bridges.length && Math.random() < 0.05 * gm) {
      const y = cy, rx = this.riverXAt(y);
      if (rx != null) {
        const s = this.riverSpan(y);
        if (s.x1 - s.x0 < 300) {
          if (Math.random() < 0.5) this.addGround('ropebridge', (s.x0 + s.x1) / 2, y, { x0: s.x0, x1: s.x1 });
          else this.addGround('ferry', s.x0 + 20, y, { x0: s.x0 + 20, x1: s.x1 - 20, dir: 1, wait: 1, body: Math.PI / 2, cargo: true });
        }
      }
    }
    // Coast: now and then a hovercraft comes in from the sea.
    if (info.sea > 0 && this.state === 'playing' && this.sector >= 2 && !this.calm() && Math.random() < 0.012 * gm) {
      this.addGround('hovercraft', -40, cy, { vx: 80, body: Math.PI / 2, tx: info.sea * 3 + 160 });
    }
  },

  spawnPipeline(y, x0 = 40, x1 = W - 40) {
    const pl = this.addGround('pipeline', (x0 + x1) / 2, y, { x0, x1, fires: [] });
    for (let x = x0 + 160; x < x1 - 80; x += rand(320, 460)) this.addGround('pumpstation', x, y, { pipe: pl, op: pl.op });
    return pl;
  },

  // ------------------------------------------------------------ operations: shared

  // The pad for operations that need it somewhere particular. True when handled.
  fieldPad(op) {
    if (op.type === 'beach') {
      op.pad = this.addGround('pad', this.landX(W - 150, H * 0.64, 80), Math.round(H * 0.64), { op: true });
      return true;
    }
    return false;
  },

  // ------------------------------------------------------------ 188 counter-battery

  beginOp_battery(op) {
    const y = Math.round(H * 0.7), bx = this.landX(W / 2, y, 220);
    op.base = op.unit('outpost', bx, y, { captured: true, smoke: 'green' });
    op.baseHp = op.baseMax = 16;
    op.unit('allyaa', bx + 70, y + 26, { fireT: 1 });
    const xs = [W * 0.18, W * 0.5, W * 0.82].sort(() => Math.random() - 0.5);
    op.guns = xs.map((x, i) => {
      const gy = H * rand(0.1, 0.36);
      return op.unit('howitzer', this.landX(x + rand(-80, 80), gy, 120), gy, { foe: true, net: true, fireT: 3 + i * 2.6, turret: Math.PI / 2 });
    });
    op.unit('aa', W * rand(0.3, 0.7), H * 0.3, { foe: true });
    Object.assign(op, { heldT: 0, waves: 0, waveT: 16 });
  },

  tickOp_battery(op, dt, held) {
    if (!held || !op.guns) { op.step = PRE.battery; return; }
    op.heldT += dt;
    const guns = op.guns.filter(live);
    if ((op.waveT -= dt) <= 0 && op.waves < 3) {
      op.waveT = 22; op.waves++;
      const sx = rand(120, W - 120);
      this.opSquad(sx, op.base.x + rand(-100, 100), op.base.y - 150, 6);
    }
    op.step = 'FOLLOW THE SHELL TRAILS BACK TO THE GUNS  (' + guns.length + ' LEFT, BASE ' + Math.max(0, op.baseHp) + '/' + op.baseMax + ')';
    op.guide = () => {
      if (op.heldT < 30) return null;
      const t = (this.trails || []).filter((q) => !q.rocket && q.pts.length).slice(-1)[0];
      return t ? { x: t.pts[0][0], y: t.pts[0][1], label: 'BATTERY' } : null;
    };
    if (!guns.length) return this.endOp(op, true);
    if (op.baseHp <= 0) {
      for (let k = 0; k < 4; k++) this.explode(op.base.x + rand(-30, 30), op.base.y + rand(-20, 20), 1.4, { debris: true });
      op.base.dead = true;
      this.endOp(op, false, 'THE FIREBASE FELL');
    }
  },


  // ------------------------------------------------------------ 192 hunt the launchers



  // ------------------------------------------------------------ 193 beachhead

  // Screen x of the shoreline at height y, or null when there's no beach there with room for the defences
  // (no sea, or open sea right across, as on the diagonal where the ocean meets the coast).
  beachSeaX(y) {
    const r = this.rows.find((q) => y >= q.y && y < q.y + 48);
    return r && r.info.sea > 0 && r.info.sea * 3 < W - 480 ? r.info.sea * 3 : null;
  },

  beginOp_beach(op) {
    const sx = this.beachSeaX(H * 0.5);
    // Every landing lane needs a beach on screen, or its craft would sail straight past.
    if (sx == null || [0.78, 0.5, 0.22].some((f) => this.beachSeaX(H * f) == null)) return this.fieldAbort(op, 'NO BEACH ON SCREEN FOR THIS OPERATION');
    op.sx = sx;
    const sea = (y) => this.beachSeaX(y) ?? sx;
    for (let k = 0; k < 9; k++) { const y = H * (0.08 + k * 0.105) + rand(-14, 14); op.unit('hedgehog', sea(y) + rand(30, 110), y, { body: rand(0, 1) }); }
    for (let k = 0; k < 5; k++) { const y = H * (0.1 + k * 0.2); op.unit('wire', sea(y) + 150, y, {}); }
    const pts = [];
    for (let y = 0; y <= H + 48; y += 48) pts.push([sea(y) + 190, y]);
    op.unit('seawall', sx + 190, H / 2, { pts });
    op.bandY = [0.78, 0.5, 0.22].map((f) => Math.round(H * f));
    op.bands = op.bandY.map((y, k) => {
      const s = sea(y);
      return [op.unit('pillbox', s + 280, y, { foe: true }), op.unit('mgnest', s + 250, y - 66, { foe: true }), op.unit('mgnest', s + 250, y + 66, { foe: true }), op.unit('aa', s + 400, y + rand(-30, 30), { foe: true })];
    });
    Object.assign(op, { wave: 0, stageT: 0, lost: 0, holdT: 0, craft: null });
  },

  beachLand(op, g) {
    g.landed = true;
    op.wave++;
    op.craft = null;
    op.stageT = 0;
    const inland = (this.beachSeaX(g.y) ?? op.sx) + 420 + rand(0, 90);
    const t = op.unit('ftank', g.x + 40, g.y, { hp: 8, fireT: 1, body: Math.PI / 2, turret: 0, push: inland });
    for (let k = 0; k < 3; k++) op.unit('commando', g.x + 30, g.y + rand(-24, 24), { hp: 2, fireT: rand(0.5, 1.5), push: inland - 40 + rand(-20, 20) });
    this.popups.push({ x: g.x + 60, y: g.y - 40, text: 'WAVE ' + op.wave + ' ASHORE', t: 0 });
    this.sfx.bonus();
    const n = op.wave === 3 ? 3 : op.wave === 1 ? 1 : 0;
    for (let k = 0; k < n; k++) this.later(4 + k * 3, () => {
      if (!this.op || this.op !== op || op.ended) return;
      const e = op.unit('tank', W + 30, H * rand(0.25, 0.75), { foe: true, body: -Math.PI / 2, turret: Math.PI, counter: W * rand(0.55, 0.75) });
      e.vx = -30;
    });
    if (n) this.popups.push({ x: W - 200, y: H * 0.5, text: 'ENEMY ARMOUR COUNTER-ATTACKING', t: 0 });
    return t;
  },

  tickOp_beach(op, dt, held) {
    if (!held || !op.bands) { op.step = PRE.beach; return; }
    op.stageT += dt;
    if (op.wave < 3 && !op.craft) {
      const band = op.bands[op.wave].filter(live);
      if (!band.length || op.stageT > 40) {
        const y = op.bandY[op.wave], kind = op.wave === 1 ? 'fhover' : 'flander';
        const c = op.unit(kind, -40, y, { body: Math.PI / 2, smoke: 'green' });
        c.vx = kind === 'fhover' ? 80 : 60;
        if (kind === 'fhover') c.tx = (this.beachSeaX(y) ?? op.sx) + 300;
        c.onLand = (g) => this.beachLand(op, g);
        op.craft = c;
        this.popups.push({ x: 180, y: y - 44, text: 'WAVE ' + (op.wave + 1) + ' GOING IN', t: 0 });
      }
    }
    // A craft that's sunk, or somehow gone without landing, counts as lost (so the operation never waits on it).
    if (op.craft && (op.craft.dead || op.craft.gone) && !op.craft.landed) {
      op.lost++; op.craft = null; op.stageT = 28;
      if (op.lost >= 2) return this.endOp(op, false, 'TWO LANDING CRAFT WERE LOST');
    }
    const allies = this.opUnits((g) => g.kind === 'ftank' || g.kind === 'commando');
    for (const a of allies) {
      if (a.push == null) continue;
      const foe = this.ground.some((g) => !g.dead && g.foe && near(g, a, 160));
      a.vx = !foe && a.x < a.push ? (a.kind === 'ftank' ? 24 : 30) : 0;
      a.vy = 0;
      if (a.kind === 'commando' && a.vx) a.spin += dt * 10;
    }
    for (const e of this.opUnits((g) => g.counter != null)) if (e.x <= e.counter) { e.vx = 0; e.counter = null; }
    if (op.wave >= 3) {
      op.holdT += dt;
      if (!allies.length) return this.endOp(op, false, 'THE BEACHHEAD WAS LOST');
      if (op.holdT >= 25) return this.endOp(op, true);
      op.step = 'HOLD THE BEACHHEAD AGAINST THE COUNTER-ATTACK  (' + Math.ceil(25 - op.holdT) + 'S)';
      op.guide = () => { const e = this.opUnits((g) => g.foe)[0]; return e ? { x: e.x, y: e.y, label: 'ATTACKERS' } : null; };
      return;
    }
    const band = op.bands[op.wave].filter(live);
    op.step = op.craft ? 'COVER WAVE ' + (op.wave + 1) + ' ONTO THE BEACH' : 'CLEAR THE BLUFF DEFENCES AHEAD OF WAVE ' + (op.wave + 1) + '  (' + band.length + ' LEFT)';
    op.guide = () => (band[0] ? { x: band[0].x, y: band[0].y, label: 'DEFENCES' } : op.craft ? { x: op.craft.x, y: op.craft.y, label: 'LANDING CRAFT' } : null);
  },

  // ------------------------------------------------------------ 194 breach the dam on time

  beginOp_damtime(op) {
    const vx = Math.round(clamp(this.landX(W / 2 + rand(-120, 120), H * 0.5, 120), 320, W - 320));
    op.vx = vx; op.dy = Math.round(H * 0.16);
    op.unit('valley', vx, H / 2, { w: 290, y0: op.dy });
    op.dam = op.unit('odam', vx, op.dy, { foe: true, w: 300 });
    op.queue = ['jeep', 'tank', 'truck', 'tank', 'truck', 'quadaa', 'truck', 'tank'];
    op.unit('aa', clamp(vx + 300, 60, W - 60), op.dy + 70, { foe: true });
    this.flood = null;
    Object.assign(op, { total: op.queue.length, swept: 0, out: 0, spawnT: 0, cy: Math.round(H * 0.56) });
  },

  tickOp_damtime(op, dt, held) {
    if (!held || op.vx == null) { op.step = PRE.damtime; return; }
    if (op.queue.length && (op.spawnT -= dt) <= 0) { op.spawnT = 2; op.unit(op.queue.shift(), -40, op.cy + rand(-10, 10), { foe: true, col: true, body: Math.PI / 2 }); }
    const col = this.opUnits((g) => g.col);
    for (const c of col) {
      // The valley floor is rough going: the column slows and bunches up crossing it.
      const rough = Math.abs(c.x - op.vx) < 160;
      let stop = this.flooded(c.x + 60) && c.x < op.vx - 130;
      for (const o of col) if (o !== c && o.x > c.x && o.x - c.x < (rough ? 50 : 64)) stop = true;
      c.vx = stop ? 0 : rough ? 18 : 40;
      c.vy = (op.cy - c.y) * 2;
      if (c.x > W + 30) { c.gone = true; op.out++; }
    }
    const need = Math.ceil(op.total / 2);
    const inValley = col.filter((c) => Math.abs(c.x - op.vx) < 145).length;
    op.step = (live(op.dam) ? 'BREACH THE DAM WHILE THE COLUMN IS IN THE VALLEY' : 'THE FLOOD IS COMING DOWN THE VALLEY') + '  (SWEPT ' + op.swept + '/' + need + ', ' + inValley + ' IN THE VALLEY)';
    op.guide = () => (live(op.dam) ? { x: op.dam.x, y: op.dam.y, label: 'DAM' } : null);
    if (op.swept >= need) this.endOp(op, true);
    else if (!op.queue.length && !this.opUnits((g) => g.col).length) this.endOp(op, false, 'THE COLUMN GOT THROUGH');
    else if (!live(op.dam) && !this.flood) this.endOp(op, false, 'THE FLOOD CAME AT THE WRONG TIME');
  },

  // ------------------------------------------------------------ 195 medevac escort

  beginOp_medevac(op) {
    const hx = W - 220, hy = Math.round(H * 0.2);
    op.hosp = op.unit('hospital', hx, hy, {});
    op.route = [[170, H * 0.8], [W * 0.32, H * 0.6], [W * 0.55, H * 0.5], [W * 0.72, H * 0.34], [hx, hy]];
    op.med = op.unit('medevac', 120, H + 40, { z: 1, hp: 10, maxHp: 10, leg: 0, body: 0 });
    op.unit('aa', W * 0.3, H * 0.44, { foe: true });
    op.unit('mgnest', W * 0.47, H * 0.66, { foe: true });
    op.unit('flak', W * 0.6, H * 0.3, { foe: true });
    op.unit('manpads', W * 0.83, H * 0.48, { foe: true, fireT: 8 });
    op.unit('mgnest', W * 0.66, H * 0.17, { foe: true });
    Object.assign(op, { heliT: 20, helis: 0 });
  },

  tickOp_medevac(op, dt, held) {
    if (!held || !op.med) { op.step = PRE.medevac; return; }
    const m = op.med;
    if (!live(m)) return this.endOp(op, false, 'THE MEDEVAC WAS SHOT DOWN');
    if (m.landing) {
      m.vx = 0; m.vy = 0;
      m.z = Math.max(0, m.z - dt * 0.5);
      if (m.z <= 0) { this.addScore(2000, m.x, m.y - 40, 'MEDEVAC LANDED'); return this.endOp(op, true); }
    } else {
      const [tx, ty] = op.route[m.leg];
      const threat = this.ground.some((g) => !g.dead && g.foe && GROUND[g.kind].cd < 99 && near(g, m, 230));
      if (this.steer(m, tx, ty, threat ? 26 : 48, dt)) { m.leg++; if (m.leg >= op.route.length) { m.leg = op.route.length - 1; m.landing = true; } }
    }
    if ((op.heliT -= dt) <= 0 && op.helis < 2) { op.heliT = 25; op.helis++; this.spawnAir('heli'); }
    op.step = 'GET THE MEDEVAC TO THE FIELD HOSPITAL  (ITS ARMOUR ' + Math.max(0, Math.ceil(m.hp)) + '/' + m.maxHp + ')';
    op.guide = () => {
      const f = this.ground.find((g) => !g.dead && g.op && g.foe && GROUND[g.kind].cd < 99 && near(g, m, 420));
      return f ? { x: f.x, y: f.y, label: 'THREAT' } : { x: m.x, y: m.y, label: 'MEDEVAC' };
    };
  },

  // ------------------------------------------------------------ 196 seal the tunnels



  // ------------------------------------------------------------ 197 free the prisoners

  beginOp_prison(op) {
    const cx = Math.round(clamp(this.landX(W / 2, H * 0.3, 160), 300, W - 300)), cy = Math.round(H * 0.3);
    const hw = 216, hh = 108;
    op.cx = cx; op.cy = cy;
    for (let x = cx - hw + 24; x < cx + hw; x += 48) { op.unit('fence', x, cy - hh, { vert: false }); op.unit('fence', x, cy + hh, { vert: false }); }
    for (let y = cy - hh + 24; y < cy + hh; y += 48) { op.unit('fence', cx - hw, y, { vert: true }); op.unit('fence', cx + hw, y, { vert: true }); }
    op.towers = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => op.unit('watchtower', cx + sx * (hw + 20), cy + sy * (hh + 20), { foe: true, sweep: rand(0, TAU) }));
    op.barracks = op.unit('barracks', cx, cy - 58, { foe: true });
    op.huts = [[-136, 44], [0, 54], [136, 44]].map(([dx, dy]) => op.unit('prisonhut', cx + dx, cy + dy, { inside: 5 }));
    for (let k = 0; k < 4; k++) op.unit('soldier', cx + rand(-170, 170), cy + rand(-90, -10), { foe: true, fireT: rand(1, 3) });
    op.lz = { x: cx, y: Math.round(Math.min(H * 0.62, cy + hh + 150)) };
    Object.assign(op, { ferry: true, lost: 0, freed: false, gap: false, waveT: 12, guardT: 10, delivered: 0 });
  },

  tickOp_prison(op, dt, held) {
    if (!held || !op.towers) { op.step = PRE.prison; return; }
    const p = this.player;
    const towers = op.towers.filter(live);
    if (!op.freed && !towers.length && op.gap) {
      op.freed = true;
      for (const h of op.huts) if (live(h)) {
        for (let k = 0; k < h.inside; k++) op.unit('survivor', h.x + rand(-14, 14), h.y + rand(-10, 10), { rescueT: 0, walk: { x: op.lz.x + rand(-44, 44), y: op.lz.y + rand(-26, 26) } });
        h.freed = true; h.inside = 0;
      }
      this.popups.push({ x: op.cx, y: op.cy - 150, text: 'THE PRISONERS ARE RUNNING FOR THE LZ', t: 0 });
      this.sfx.bonus();
    }
    for (const s of this.opUnits((g) => g.kind === 'survivor' && g.walk)) if (this.steer(s, s.walk.x, s.walk.y, 46, dt)) s.walk = null;
    if ((op.waveT -= dt) <= 0) {
      op.waveT = 15;
      const sx = rand(80, W - 80);
      this.opSquad(sx, op.cx + rand(-150, 150), op.cy + 40, 5);
      if (op.freed) this.opReinforce('jeep', sx, op.lz.x, op.lz.y - 130);
    }
    if (live(op.barracks) && (op.guardT -= dt) <= 0) { op.guardT = 14; for (let k = 0; k < 2; k++) op.unit('soldier', op.barracks.x + rand(-20, 20), op.barracks.y + 26, { foe: true, fireT: rand(1, 3) }); }
    const waiting = this.opUnits((g) => g.kind === 'survivor').length;
    const caged = op.huts.reduce((n, h) => n + (live(h) ? h.inside : 0), 0);
    const aboard = (p && p.passengers) || 0;
    op.step = !op.freed ? (towers.length ? 'KNOCK OUT THE WATCHTOWERS, NOT THE HUTS  (' + towers.length + ' LEFT)' : 'BLOW A GAP IN THE FENCE')
      : 'FERRY THE PRISONERS TO THE PAD, 6 AT A TIME  (' + op.delivered + '/12)';
    op.guide = () => {
      if (!op.freed) {
        if (towers[0]) return { x: towers[0].x, y: towers[0].y, label: 'WATCHTOWER' };
        const f = this.opUnits((g) => g.kind === 'fence')[0];
        return f ? { x: f.x, y: f.y, label: 'FENCE' } : null;
      }
      if (aboard >= 6 || (aboard > 0 && !waiting)) return op.pad && !op.pad.gone ? { x: op.pad.x, y: op.pad.y, label: 'LAND HERE' } : null;
      const s = this.opUnits((g) => g.kind === 'survivor')[0];
      return s ? { x: s.x, y: s.y, label: 'PICK UP' } : null;
    };
    if (op.delivered >= 12) this.endOp(op, true);
    else if (op.delivered + aboard + waiting + caged < 12) this.endOp(op, false, 'TOO MANY PRISONERS WERE LOST');
  },

  // ------------------------------------------------------------ 198 ice road



  // ------------------------------------------------------------ radar sweeps link SAM sites

  // A SAM near a working radar only fires while the gunship is in (or just left) the radar's beam.
  samBlind(g) {
    let radar = null;
    for (const r of this.ground) if (r.kind === 'radar' && !r.dead && near(r, g, 520)) { radar = r; break; }
    return radar ? !(radar.litT > 0) : false;
  },

  sweepRadar(g, dt, p) {
    g.litT = Math.max(0, (g.litT || 0) - dt);
    if (!p || !p.alive || this.blackoutT > 0) return;
    const a = g.spin - Math.PI / 2;
    if (near(g, p, 620) && Math.abs(angDiff(a, Math.atan2(p.y - g.y, p.x - g.x))) < 0.2) g.litT = 1.6;
  },

  // ------------------------------------------------------------ engines, nets

  shimmers(g) {
    if (g.dead || g.gone) return false;
    if (g.engine) return true;
    if (!(GROUND[g.kind].hot || VEHICLES.has(g.kind))) return false;
    return !!(g.vx || g.vy || (g.line && g.v) || g.burst > 0);
  },

  // A faint wobble of hot air over a running engine.
  drawShimmer(ctx, g) {
    const t = this.time;
    for (let k = 0; k < 3; k++) {
      const yy = Math.round(g.y - 14 - k * 6 - ((t * 24 + g.x) % 6));
      const xx = Math.round(g.x + Math.sin(t * 11 + k * 2 + g.x * 0.1) * 3);
      ctx.fillStyle = 'rgba(255,250,235,' + (0.08 + 0.04 * Math.sin(t * 17 + k)).toFixed(3) + ')';
      ctx.fillRect(xx - 9 + k * 2, yy, 18 - k * 4, 2);
      ctx.fillStyle = 'rgba(20,20,20,0.06)';
      ctx.fillRect(xx - 7 + k * 2, yy + 2, 14 - k * 4, 1);
    }
  },

  drawNet(ctx, g, a = 1) {
    const r = Math.round(Math.max(24, g.r + 10)), x = Math.round(g.x), y = Math.round(g.y);
    const b = this.biomeAtY(y);
    const cols = b === 'snow' ? ['#e4e8e4', '#b0b8b0', '#8a948a'] : b === 'desert' || b === 'canyon' ? ['#c8ae80', '#9a7e52', '#7a6440'] : ['#6a7a40', '#4a5a30', '#36422a'];
    const disc = (col, cx, cy, rr) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.fill(); };
    const seed = (g.x * 7 + g.y * 3) | 0;
    // A lumpy draped shape: overlapping blobs, a dappled pattern, and the odd strip of hessian.
    const blobs = [];
    for (let i = 0; i < 7; i++) {
      const a2 = i / 7 * TAU + (seed % 7) * 0.3;
      blobs.push([x + Math.cos(a2) * r * 0.55, y + Math.sin(a2) * r * 0.42, r * (0.42 + ((seed >> i) & 3) * 0.06)]);
    }
    ctx.globalAlpha = a;
    for (const [bx, by, br] of blobs) disc('rgba(0,0,0,0.2)', bx + 6, by + 7, br);
    disc(cols[1], x, y, r * 0.62);
    for (const [bx, by, br] of blobs) disc(cols[1], bx, by, br);
    for (let i = 0; i < 12; i++) {
      const a2 = (i * 2.4 + seed) % TAU, d = r * 0.18 + ((i * 37 + seed) % Math.round(r * 0.6));
      disc(cols[i % 3 === 0 ? 0 : 2], x + Math.cos(a2) * d, y + Math.sin(a2) * d * 0.8, 4 + (i % 3) * 2);
    }
    for (let i = 0; i < 4; i++) R(ctx, cols[0], Math.round(x - r * 0.6 + ((i * 23 + seed) % Math.round(r * 1.2))), Math.round(y - r * 0.4 + i * r * 0.25), 9, 3);
    ctx.globalAlpha = 1;
  },

  // ------------------------------------------------------------ drawing the new units (from drawGround)

  drawTruckish(ctx, g, flash, cab, bed, fn) {
    const c = (col) => (flash ? '#ffffff' : col);
    ctx.save();
    ctx.translate(Math.round(g.x), Math.round(g.y));
    ctx.rotate(g.body || 0);
    R(ctx, 'rgba(0,0,0,0.28)', -8, -19, 24, 48);
    for (const [wx, wy, wh] of [[-13, -18, 9], [10, -18, 9], [-13, 6, 15], [10, 6, 15]]) R(ctx, '#1c1c1c', wx, wy, 3, wh);
    R(ctx, c(bed), -11, -10, 22, 34);
    R(ctx, c(cab), -10, -24, 20, 14);
    R(ctx, c('#2a3446'), -7, -21, 14, 4);
    R(ctx, 'rgba(255,255,255,0.12)', -11, -10, 22, 3);
    if (fn) fn(c);
    ctx.restore();
  },

  drawField(ctx, g, flash) {
    const k = g.kind, x = Math.round(g.x), y = Math.round(g.y);
    const c = (col) => (flash ? '#ffffff' : col);
    const sh = 'rgba(0,0,0,0.28)';
    const disc = (col, cx, cy, r) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); };
    switch (k) {
      case 'manpads':
        drawSprite(ctx, SPR.soldier, x - 7, y + 2, 0, { flash });
        drawSprite(ctx, SPR.soldier, x + 7, y - 2, 0, { flash });
        R(ctx, c('#3f4a2c'), x + 6, y - 15, 5, 15);
        R(ctx, '#141414', x + 6, y - 17, 5, 3);
        break;
      case 'eng': case 'fengineer':
        drawSprite(ctx, SPR.soldier, x, y + Math.sin(g.spin) * 1.5, 0, { flash });
        R(ctx, c(k === 'eng' ? '#f08a24' : '#f2d14b'), x - 3, y - 2, 6, 3);
        if (k === 'fengineer') this.allyMark(ctx, g);
        break;
      case 'bridgetruck': case 'fbridgetruck': {
        const fr = k === 'fbridgetruck';
        this.drawTruckish(ctx, g, flash, fr ? '#4b6a3a' : '#4a4f55', fr ? '#5a7a44' : '#5f6b32', (cc) => {
          R(ctx, cc(fr ? '#7d6a4a' : '#6a645c'), -13, -6, 26, 12);
          R(ctx, 'rgba(0,0,0,0.25)', -13, -1, 26, 2);
          R(ctx, cc('#e0b030'), -2, 6, 5, 22);
          R(ctx, '#1c1c1c', -2, 28, 5, 4);
        });
        if (fr) this.allyMark(ctx, g);
        break;
      }
      case 'mrl':
        this.drawTruckish(ctx, g, flash, '#5e6a48', '#3e4632', (cc) => {
          for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
            R(ctx, cc('#2a2e24'), -9 + i * 6, -7 + j * 7, 5, 6);
            if (!(g.salvo === 0 && g.fireT > 2 && g.target) && (g.salvo || 0) < 12 - (i * 4 + j)) R(ctx, '#d8d0b0', -8 + i * 6, -6 + j * 7, 3, 3);
          }
        });
        break;
      case 'bus': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(g.body || 0);
        R(ctx, sh, -9, -27, 24, 60);
        R(ctx, c(g.paint || '#d8c89a'), -12, -30, 24, 60);
        R(ctx, 'rgba(255,255,255,0.2)', -9, -27, 18, 54);
        for (let j = 0; j < 6; j++) { R(ctx, '#2f3f58', -12, -21 + j * 8, 3, 5); R(ctx, '#2f3f58', 9, -21 + j * 8, 3, 5); }
        R(ctx, '#2f3f58', -9, -30, 18, 4);
        R(ctx, 'rgba(0,0,0,0.25)', -12, 27, 24, 3);
        ctx.restore();
        this.allyMark(ctx, g);
        break;
      }
      case 'launcher': case 'decoy': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(g.body || 0);
        R(ctx, sh, -9, -30, 24, 66);
        for (let j = -24; j <= 18; j += 14) { R(ctx, '#1c1c1c', -14, j, 3, 9); R(ctx, '#1c1c1c', 11, j, 3, 9); }
        R(ctx, c('#4e5a3c'), -12, -33, 24, 66);
        R(ctx, c('#3e4a2e'), -12, -33, 24, 15);
        R(ctx, '#2a3446', -9, -30, 18, 4);
        const e = g.erect || 0, len = Math.round(48 * (1 - e * 0.55));
        if (e > 0) R(ctx, '#2a2a2a', -7, 6, 14, 6);
        R(ctx, c('#d8d8d0'), -4, 24 - len - Math.round(e * 10), 8, len);
        R(ctx, c('#e0503a'), -4, 24 - len - Math.round(e * 10), 8, 6);
        R(ctx, 'rgba(0,0,0,0.2)', 1, 24 - len - Math.round(e * 10), 3, len);
        ctx.restore();
        break;
      }
      case 'quadaa': {
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.body || 0);
        R(ctx, sh, -11, -17, 30, 42);
        R(ctx, c('#2a2c28'), -15, -21, 6, 42); R(ctx, c('#2a2c28'), 9, -21, 6, 42);
        for (let j = -18; j < 21; j += 6) { R(ctx, '#45473f', -15, j, 6, 2); R(ctx, '#45473f', 9, j, 6, 2); }
        R(ctx, c('#5e6a48'), -9, -21, 18, 42);
        R(ctx, c('#4a553a'), -9, 12, 18, 9);
        ctx.restore();
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.turret + Math.PI / 2);
        R(ctx, c('#6e7a56'), -10, -9, 20, 18);
        R(ctx, c('#4a553a'), -6, -6, 12, 12);
        for (const bx of [-10, -5, 2, 7]) R(ctx, c('#1f211e'), bx, -28, 3, 20);
        if (g.burst > 0 && Math.floor(this.time * 30) % 2) R(ctx, '#fff3b0', -11, -34, 22, 6);
        ctx.restore();
        break;
      }
      case 'hovercraft': case 'fhover': {
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.body || 0);
        R(ctx, sh, -17, -27, 42, 60);
        R(ctx, c('#26282b'), -21, -30, 42, 60);
        R(ctx, c('#26282b'), -18, -33, 36, 66);
        R(ctx, c(k === 'fhover' ? '#7a8a68' : '#7a8068'), -18, -27, 36, 51);
        R(ctx, c('#4a5048'), -9, -21, 18, 15);
        R(ctx, '#2f3f58', -6, -21, 12, 3);
        for (const fx of [-9, 9]) {
          disc(c('#3a3c3a'), fx, 21, 8);
          ctx.save(); ctx.translate(fx, 21); ctx.rotate(g.spin || 0);
          R(ctx, '#9a9a90', -7, -1, 14, 3); R(ctx, '#9a9a90', -1, -7, 3, 14);
          ctx.restore();
        }
        ctx.restore();
        if (k === 'fhover') this.allyMark(ctx, g);
        break;
      }
      case 'flander': {
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.body || 0);
        R(ctx, sh, -12, -24, 30, 54);
        R(ctx, c('#5a6e58'), -15, -27, 30, 54);
        R(ctx, c('#3c4e3c'), -12, -21, 24, 39);
        R(ctx, c('#7d9074'), -15, 21, 30, 6);
        if (!g.done) { R(ctx, '#4a6a34', -9, -18, 18, 15); R(ctx, '#4a6a34', -9, 0, 18, 15); }
        if (g.done) R(ctx, c('#6d8066'), -12, -39, 24, 12); else R(ctx, c('#6d8066'), -15, -30, 30, 3);
        ctx.restore();
        this.allyMark(ctx, g);
        break;
      }
      case 'watchtower': {
        const a = g.sweep || 0;
        ctx.fillStyle = 'rgba(255,240,180,0.07)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a - 0.2) * 240, y + Math.sin(a - 0.2) * 240);
        ctx.lineTo(x + Math.cos(a + 0.2) * 240, y + Math.sin(a + 0.2) * 240);
        ctx.closePath();
        ctx.fill();
        R(ctx, sh, x - 6, y - 6, 30, 30);
        R(ctx, c('#5e4126'), x - 15, y - 15, 3, 30); R(ctx, c('#5e4126'), x + 12, y - 15, 3, 30);
        R(ctx, c('#7a5a3a'), x - 12, y - 12, 24, 24);
        R(ctx, c('#5e4126'), x - 15, y - 15, 30, 6);
        R(ctx, c('#4a3420'), x - 15, y - 15, 30, 3);
        R(ctx, '#f2d14b', x - 3 + Math.round(Math.cos(a) * 6), y - 3 + Math.round(Math.sin(a) * 6), 6, 6);
        break;
      }
      case 'fence': {
        const v = g.vert;
        for (let i = -24; i <= 24; i += 12) R(ctx, c('#4a3a2a'), v ? x - 2 : x + i - 2, v ? y + i - 2 : y - 3, v ? 6 : 4, v ? 4 : 6);
        if (v) { R(ctx, '#9a9a90', x - 3, y - 24, 2, 48); R(ctx, '#9a9a90', x + 2, y - 24, 2, 48); }
        else { R(ctx, '#9a9a90', x - 24, y - 3, 48, 2); R(ctx, '#9a9a90', x - 24, y + 2, 48, 2); }
        break;
      }
      case 'barracks':
        R(ctx, sh, x - 32, y - 14, 72, 36);
        R(ctx, c('#6a6f64'), x - 36, y - 18, 72, 36);
        for (let i = -33; i < 36; i += 6) R(ctx, 'rgba(0,0,0,0.15)', x + i, y - 18, 2, 36);
        R(ctx, c('#8a8f84'), x - 36, y - 2, 72, 3);
        R(ctx, '#2a2a28', x - 6, y + 15, 12, 3);
        break;
      case 'prisonhut': case 'hut': {
        const p = k === 'hut';
        R(ctx, sh, x - 14, y - 10, 36, 32);
        R(ctx, c(p ? '#b0603a' : '#9a7a4a'), x - 18, y - 16, 36, 32);
        R(ctx, c(p ? '#8a4a2a' : '#7a5a34'), x - 18, y - 2, 36, 4);
        R(ctx, 'rgba(255,255,255,0.15)', x - 18, y - 16, 36, 3);
        if (!p) { R(ctx, '#2a2018', x - 6, y + 10, 12, 6); for (let i = 0; i < 3; i++) R(ctx, '#2a2018', x + 8 + i * 3, y - 12, 1, 6); }
        break;
      }
      case 'mortar': {
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; R(ctx, c('#b8a57a'), Math.round(x + Math.cos(a) * 15) - 4, Math.round(y + Math.sin(a) * 12) - 3, 9, 6); }
        R(ctx, c('#2a2c28'), x - 6, y - 7, 4, 10); R(ctx, c('#2a2c28'), x + 3, y - 5, 4, 10);
        R(ctx, c('#4b5a32'), x - 2, y + 3, 5, 5);
        if (g.blastT > 0) R(ctx, '#fff3b0', x - 7, y - 13, 14, 6);
        break;
      }
      case 'howitzer': {
        ctx.save(); ctx.translate(x, y); ctx.rotate((g.turret ?? Math.PI / 2) + Math.PI / 2);
        R(ctx, sh, -9, -6, 24, 30);
        R(ctx, c('#4a4f3a'), -12, 6, 4, 18); R(ctx, c('#4a4f3a'), 8, 6, 4, 18);
        R(ctx, '#1c1c1c', -14, -4, 4, 10); R(ctx, '#1c1c1c', 10, -4, 4, 10);
        R(ctx, c('#5a6048'), -10, -6, 20, 14);
        R(ctx, c('#3a3e30'), -3, -34, 6, 30);
        if (g.blastT > 0) R(ctx, '#fff3b0', -6, -43, 12, 9);
        ctx.restore();
        break;
      }
      case 'hedgehog':
        ctx.save(); ctx.translate(x, y); ctx.rotate((g.body || 0) + Math.PI / 4);
        R(ctx, 'rgba(0,0,0,0.25)', -10, 2, 24, 4);
        R(ctx, c('#3a3836'), -12, -2, 24, 4); R(ctx, c('#3a3836'), -2, -12, 4, 24);
        R(ctx, '#6a6660', -12, -2, 24, 1);
        ctx.restore();
        break;
      case 'wire':
        ctx.strokeStyle = flash ? '#ffffff' : '#8a8a84';
        ctx.lineWidth = 2;
        for (let i = -15; i <= 15; i += 6) { ctx.beginPath(); ctx.arc(x, y + i, 6, 0, TAU); ctx.stroke(); }
        break;
      case 'seawall':
        for (let i = 0; i < (g.pts || []).length - 1; i++) {
          const [px, py] = g.pts[i];
          R(ctx, 'rgba(0,0,0,0.25)', Math.round(px) + 6, py, 6, 48);
          R(ctx, '#8a8a80', Math.round(px) - 6, py, 12, 48);
          R(ctx, '#a8a89c', Math.round(px) - 6, py, 3, 48);
          R(ctx, '#5a5a52', Math.round(px) - 6, py, 12, 2);
        }
        break;
      case 'pillbox':
        disc(c('#c8b080'), x, y, 26);
        R(ctx, c('#8a8a80'), x - 15, y - 12, 30, 24);
        R(ctx, c('#6a6a62'), x - 15, y + 6, 30, 6);
        R(ctx, '#141414', x - 9, y + 3, 18, 3);
        R(ctx, 'rgba(255,255,255,0.15)', x - 15, y - 12, 30, 3);
        break;
      case 'mgnest':
        for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; R(ctx, c('#b8a57a'), Math.round(x + Math.cos(a) * 15) - 4, Math.round(y + Math.sin(a) * 13) - 3, 9, 6); }
        ctx.save(); ctx.translate(x, y); ctx.rotate((g.turret ?? Math.PI / 2) + Math.PI / 2);
        R(ctx, '#1c1c1c', -1, -18, 3, 15);
        ctx.restore();
        R(ctx, c('#4b5a32'), x - 3, y - 1, 6, 6);
        break;
      case 'pumpstation':
        R(ctx, sh, x - 14, y - 10, 36, 30);
        R(ctx, c('#8a8478'), x - 18, y - 15, 36, 30);
        R(ctx, c('#6a645c'), x - 18, y + 9, 36, 6);
        ctx.strokeStyle = '#c03028'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, y - 3, 6, 0, TAU); ctx.stroke();
        break;
      case 'odam': {
        const w = g.w || 300, x0 = Math.round(x - w / 2);
        R(ctx, c('#a8a49a'), x0, y - 9, w, 18);
        R(ctx, '#c8c4ba', x0, y - 9, w, 3);
        R(ctx, '#7a766c', x0, y + 6, w, 3);
        for (let i = x0 + 30; i < x0 + w - 20; i += 40) R(ctx, '#8a867c', i, y - 6, 3, 12);
        break;
      }
      case 'valley': {
        const w = g.w, x0 = Math.round(x - w / 2), top = g.y0, f = this.flood;
        const live2 = this.ground.some((o) => o.kind === 'odam' && !o.dead);
        R(ctx, live2 ? '#2f6a9e' : '#3a6a8a', x0 - 70, top - 260, w + 140, 254);
        for (let i = 0; i < 6; i++) R(ctx, 'rgba(210,235,255,0.14)', x0 - 50 + ((i * 97 + Math.floor(this.time * 20)) % (w + 100)), top - 240 + i * 38, 24, 3);
        R(ctx, '#8a7a5a', x0 - 9, top, w + 18, H - top + 60);
        R(ctx, '#b0a080', x0, top, w, H - top + 60);
        for (let i = 0; i < 46; i++) R(ctx, i % 3 ? '#9a8a6a' : '#c8b898', x0 + ((i * 97) % (w - 6)), top + ((i * 53) % Math.max(60, H - top)), 6, 3);
        if (f) {
          const a = f.t < 12 ? 0.92 : Math.max(0, 0.92 - (f.t - 12) / 6);
          ctx.globalAlpha = a;
          R(ctx, '#3a78b0', x0, f.y0, w, Math.max(0, f.front - f.y0));
          for (let i = 0; i < 8; i++) R(ctx, '#d8ecff', x0 + ((i * 41 + Math.floor(this.time * 60)) % w), f.front - 6 - (i % 3) * 3, 12, 3);
          ctx.globalAlpha = 1;
        }
        break;
      }
      case 'medevac': {
        const z = g.z ?? 1;
        R(ctx, 'rgba(0,0,0,0.25)', Math.round(x + z * 30) - 6, Math.round(y + z * 44) - 15, 12, 30);
        disc('rgba(0,0,0,0.1)', x + z * 30, y + z * 44, 26);
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.body || 0);
        R(ctx, c('#e8e8e0'), -6, -18, 12, 30);
        R(ctx, c('#e8e8e0'), -3, 12, 6, 18);
        R(ctx, '#9a9a90', -6, 27, 12, 3);
        R(ctx, '#d02a20', -2, -7, 4, 12); R(ctx, '#d02a20', -6, -3, 12, 4);
        R(ctx, '#2f3f58', -4, -18, 8, 5);
        ctx.restore();
        disc('rgba(200,200,200,0.12)', x, y, 27);
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.spin || 0);
        R(ctx, 'rgba(40,40,40,0.7)', -27, -1, 54, 3); R(ctx, 'rgba(40,40,40,0.7)', -1, -27, 3, 54);
        ctx.restore();
        this.allyMark(ctx, { x, y, r: 30 });
        break;
      }
      case 'hospital':
        for (const [dx, dy] of [[-30, -15], [0, -22], [30, -15]]) {
          R(ctx, sh, x + dx - 6, y + dy - 4, 21, 18);
          R(ctx, c('#e8e4d8'), x + dx - 10, y + dy - 9, 21, 18);
          R(ctx, c('#c8c4b8'), x + dx - 1, y + dy - 9, 3, 18);
        }
        R(ctx, '#d02a20', x - 4, y - 28, 8, 3); R(ctx, '#d02a20', x - 1, y - 31, 3, 9);
        disc(c('#d8d4c8'), x, y + 20, 16);
        R(ctx, '#d02a20', x - 9, y + 17, 18, 6); R(ctx, '#d02a20', x - 3, y + 11, 6, 18);
        break;
      case 'stall':
        R(ctx, sh, x - 11, y - 8, 30, 24);
        for (let i = 0; i < 5; i++) R(ctx, c(i % 2 ? '#f4f4f0' : '#c03028'), x - 15 + i * 6, y - 12, 6, 12);
        R(ctx, c('#7a5a3a'), x - 15, y, 30, 9);
        ['#f08a24', '#7ac040', '#e0503a', '#f2d14b'].forEach((col, i) => R(ctx, col, x - 12 + i * 6, y + 3, 3, 3));
        break;
      case 'washing': {
        R(ctx, '#5e4126', x - 22, y - 8, 3, 12); R(ctx, '#5e4126', x + 19, y - 8, 3, 12);
        R(ctx, '#d8d8d0', x - 22, y - 7, 44, 1);
        const sw = Math.round(Math.sin(this.time * 3 + x) * 1.5);
        ['#e0503a', '#8ec5f0', '#f4f4f0', '#f2d14b'].forEach((col, i) => R(ctx, c(col), x - 16 + i * 9 + sw, y - 6, 6, 9));
        break;
      }
      case 'pen':
        R(ctx, c('#7a5a3a'), x - 21, y - 15, 42, 3); R(ctx, c('#7a5a3a'), x - 21, y + 12, 42, 3);
        R(ctx, c('#7a5a3a'), x - 21, y - 15, 3, 30); R(ctx, c('#7a5a3a'), x + 18, y - 15, 3, 30);
        for (let i = 0; i < 3; i++) {
          const ax = x - 10 + i * 10 + Math.round(Math.sin(this.time * 0.7 + i * 2 + x) * 3);
          R(ctx, c(i === 1 ? '#8a5a3a' : '#f0ece0'), ax - 4, y - 4 + (i % 2) * 6, 9, 6);
          R(ctx, '#2a2a2a', ax + 4, y - 3 + (i % 2) * 6, 3, 3);
        }
        break;
      case 'cart':
        ctx.save(); ctx.translate(x, y); ctx.rotate(g.body || 0);
        R(ctx, sh, -5, -7, 15, 24);
        R(ctx, '#3a2a1a', -10, 0, 3, 9); R(ctx, '#3a2a1a', 7, 0, 3, 9);
        R(ctx, c('#8a6a42'), -7, -9, 15, 21);
        R(ctx, c('#6a4a2a'), -7, -9, 15, 3);
        R(ctx, '#6a4a2a', -5, -18, 2, 9); R(ctx, '#6a4a2a', 3, -18, 2, 9);
        ctx.restore();
        break;
      case 'haystack':
        disc('rgba(0,0,0,0.25)', x + 4, y + 5, 12);
        disc(c('#d8b850'), x, y, 12);
        disc('#e8d070', x - 3, y - 3, 6);
        break;
      case 'silo':
        R(ctx, sh, x, y - 6, 54, 15);
        disc(c('#b8bcc0'), x, y, 15);
        disc(c('#d8dce0'), x - 4, y - 4, 8);
        R(ctx, '#6a6e72', x - 2, y - 2, 4, 4);
        break;
      case 'windmill':
        R(ctx, sh, x - 6, y - 3, 30, 15);
        disc(c('#c8b89a'), x, y, 12);
        R(ctx, c('#7a5a3a'), x - 6, y - 10, 12, 9);
        ctx.save(); ctx.translate(x, y - 6); ctx.rotate(g.spin || 0);
        for (let n = 0; n < 4; n++) { ctx.rotate(Math.PI / 2); R(ctx, c('#e8e4d8'), -3, -33, 6, 28); R(ctx, '#8a7a5a', -1, -33, 2, 28); }
        ctx.restore();
        break;
      case 'greenhouse':
        R(ctx, sh, x - 20, y - 11, 48, 30);
        R(ctx, flash ? '#ffffff' : 'rgba(180,225,235,0.8)', x - 24, y - 15, 48, 30);
        for (let i = -24; i <= 24; i += 8) R(ctx, 'rgba(255,255,255,0.55)', x + i, y - 15, 2, 30);
        R(ctx, '#f4f4f0', x - 24, y - 1, 48, 2);
        if (Math.sin(this.time * 2 + x) > 0.9) R(ctx, '#ffffff', x - 12, y - 11, 4, 4);
        break;
      case 'pipeline': {
        const x0 = g.x0, w = g.x1 - g.x0;
        for (let sx = x0 + 24; sx < g.x1; sx += 48) R(ctx, '#4a4440', sx - 3, y + 2, 6, 7);
        R(ctx, 'rgba(0,0,0,0.25)', x0 + 3, y + 3, w, 9);
        R(ctx, '#7a7a72', x0, y - 6, w, 9);
        R(ctx, '#a4a49a', x0, y - 6, w, 3);
        R(ctx, '#55554e', x0, y, w, 3);
        for (let fx = x0 + 48; fx < g.x1; fx += 96) R(ctx, '#5a5a52', fx, y - 8, 3, 13);
        for (const f of g.fires) {
          R(ctx, 'rgba(24,18,14,0.9)', f.a, y - 6, f.b - f.a, 9);
          if (f.t < 9) R(ctx, 'rgba(255,140,40,0.55)', f.a, y - 9, f.b - f.a, 3);
        }
        break;
      }
      case 'ropebridge': {
        const x0 = Math.round(g.x0), x1 = Math.round(g.x1);
        for (const px of [x0 - 6, x1]) { R(ctx, '#5e4126', px, y - 10, 6, 6); R(ctx, '#5e4126', px, y + 5, 6, 6); }
        if (!g.snapped) {
          R(ctx, '#3a2a1a', x0, y - 8, x1 - x0, 2); R(ctx, '#3a2a1a', x0, y + 6, x1 - x0, 2);
          for (let i = x0; i < x1; i += 6) R(ctx, '#8a6a42', i, y - 5, 4, 11);
        } else {
          R(ctx, '#8a6a42', x0, y - 5, 10, 11); R(ctx, '#8a6a42', x1 - 10, y - 5, 10, 11);
          R(ctx, '#3a2a1a', x0 + 8, y, 2, 22); R(ctx, '#3a2a1a', x1 - 10, y, 2, 22);
        }
        break;
      }
      case 'ferry':
        R(ctx, sh, x - 23, y - 11, 54, 30);
        for (let i = -15; i <= 9; i += 6) R(ctx, c((i / 6) % 2 ? '#8a6a42' : '#6e5232'), x - 27, y + i, 54, 6);
        R(ctx, '#3a2a1a', x - 27, y - 15, 54, 2);
        if (g.cargo !== false) drawSprite(ctx, SPR.truck, x, y, Math.PI / 2, { flash, scale: 0.9 });
        break;
      case 'oilwell': {
        disc('rgba(20,16,12,0.7)', x, y, 22);
        R(ctx, '#3a3430', x - 9, y - 12, 3, 18); R(ctx, '#3a3430', x + 6, y - 12, 3, 18); R(ctx, '#3a3430', x - 9, y - 12, 18, 3); R(ctx, '#3a3430', x - 6, y - 3, 15, 2);
        const fc = ['#e0402a', '#ff8a2a', '#ffd34d', '#fff3b0'];
        for (let i = 0; i < 4; i++) disc(fc[i], x + Math.sin(this.time * 9 + i) * 3, y - 4 - i * 4, 10 - i * 2);
        break;
      }
      case 'tunnel': {
        const s = g.side || -1, ox = x - s * 24;
        R(ctx, c('#5a4c40'), Math.min(x - 60, ox - 30), y - 54, 96, 108);
        R(ctx, '#7a6a58', Math.min(x - 60, ox - 30), y - 54, 96, 6);
        R(ctx, '#3a3028', Math.min(x - 60, ox - 30), y + 48, 96, 6);
        for (let i = 0; i < 8; i++) R(ctx, i % 2 ? '#6a5a48' : '#4a3e34', Math.min(x - 60, ox - 30) + ((i * 37) % 84), y - 48 + ((i * 29) % 90), 9, 6);
        if (!g.sealed) {
          R(ctx, '#8a8070', ox - 15, y - 30, 30, 60);
          R(ctx, '#0c0a08', ox - 12, y - 24, 24, 48);
          R(ctx, '#0c0a08', ox - 9, y - 27, 18, 3);
          if (g.hits) { R(ctx, '#1a1410', ox - 3, y - 30, 3, 18); R(ctx, '#1a1410', ox + 3, y + 12, 3, 15); }
        } else for (let i = 0; i < 10; i++) R(ctx, i % 2 ? '#7a6a58' : '#5a4c40', ox - 15 + ((i * 7) % 24), y - 27 + ((i * 13) % 48), 9, 9);
        break;
      }
      default: break;
    }
  },

  // ------------------------------------------------------------ layers: under the units, and over them

  drawFieldUnder(ctx) {
    // radar beams sweeping the ground
    if (this.blackoutT <= 0) for (const g of this.ground) {
      if (g.kind !== 'radar' || g.dead || g.y < -200 || g.y > H + 200) continue;
      const a = g.spin - Math.PI / 2;
      ctx.fillStyle = g.litT > 0 ? 'rgba(255,90,70,0.14)' : 'rgba(150,255,150,0.07)';
      ctx.beginPath();
      ctx.moveTo(g.x, g.y);
      ctx.lineTo(g.x + Math.cos(a - 0.2) * 620, g.y + Math.sin(a - 0.2) * 620);
      ctx.lineTo(g.x + Math.cos(a + 0.2) * 620, g.y + Math.sin(a + 0.2) * 620);
      ctx.closePath();
      ctx.fill();
    }
    // the smoke pillars' shadows
    const wind = (this.weather && this.weather.wind) || 0;
    for (const g of this.ground) if (g.kind === 'oilwell' && !g.dead) for (let i = 1; i < 8; i++) {
      ctx.fillStyle = 'rgba(0,0,0,' + (0.16 - i * 0.015).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(g.x + 30 + i * (24 + wind * 0.3), g.y + 26 + i * 18, 16 + i * 4, 0, TAU); ctx.fill();
    }
    for (const d of this.fdecals || []) {
      if (d.kind === 'decoy') {
        ctx.save(); ctx.translate(Math.round(d.x), Math.round(d.y)); ctx.rotate(d.rot);
        R(ctx, 'rgba(70,80,56,0.85)', -15, -27, 30, 54);
        R(ctx, 'rgba(50,58,40,0.8)', -9, -18, 6, 36); R(ctx, 'rgba(50,58,40,0.8)', 3, -12, 6, 30);
        ctx.restore();
      }
    }
    for (const s of this.sinkers || []) {
      const k = s.t / 2.4;
      ctx.globalAlpha = Math.max(0, 1 - k);
      const spr = s.kind === 'tank' || s.kind === 'quadaa' ? SPR.tankBody : SPR[s.kind] || SPR.truck;
      drawSprite(ctx, spr, s.x, s.y, s.rot + k * 0.5, { scale: 1 - k * 0.5 });
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(220,240,255,' + (0.6 * (1 - k)).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, 10 + k * 34, 0, TAU); ctx.stroke();
    }
    for (const f of this.fflyers || []) {
      if (f.kind === 'silo') {
        ctx.save(); ctx.translate(Math.round(f.x), Math.round(f.y)); ctx.rotate(f.rot);
        const len = Math.round(f.len * f.fall);
        R(ctx, 'rgba(0,0,0,0.25)', -f.wid / 2 + 4, -len + 4, f.wid, len);
        R(ctx, f.col, -f.wid / 2, -len, f.wid, len);
        R(ctx, 'rgba(255,255,255,0.2)', -f.wid / 2, -len, 4, len);
        ctx.restore();
      }
    }
  },

  drawFieldTop(ctx) {
    this.drawShells(ctx);
    for (const f of this.fflyers || []) {
      if (f.kind !== 'sail') continue;
      ctx.globalAlpha = Math.max(0, 1 - f.t / 2.2);
      ctx.save(); ctx.translate(Math.round(f.x), Math.round(f.y)); ctx.rotate(f.rot);
      if (f.critter) R(ctx, '#f0ece0', -4, -3, 9, 6); else { R(ctx, '#e8e4d8', -3, -15, 6, 28); R(ctx, '#8a7a5a', -1, -15, 2, 28); }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // smoke pillars from burning wells lean with the wind
    const wind = (this.weather && this.weather.wind) || 0;
    for (const g of this.ground) if (g.kind === 'oilwell' && !g.dead) for (let i = 0; i < 16; i++) {
      const t = (this.time * 0.3 + i / 16) % 1;
      ctx.fillStyle = 'rgba(28,26,24,' + ((1 - t) * 0.6).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(g.x + t * (60 + wind * 3) + Math.sin(i * 1.7 + this.time) * 6, g.y - 12 - t * 380, 10 + t * 32, 0, TAU);
      ctx.fill();
    }
    this.drawChutes(ctx);
    for (const m of this.markers || []) { R(ctx, '#2a2a2a', Math.round(m.x) - 3, Math.round(m.y) - 3, 6, 6); }
    // manpads warnings: a red line to the gunship just before they fire
    const p = this.player;
    if (p && p.alive) for (const g of this.ground) if (g.kind === 'manpads' && g.aimT != null && !g.dead && Math.floor(this.time * 12) % 2) {
      for (let t = 0.08; t < 1; t += 0.07) R(ctx, 'rgba(255,60,50,0.75)', Math.round(g.x + (p.x - g.x) * t) - 2, Math.round(g.y + (p.y - g.y) * t) - 2, 4, 4);
    }
    const op = this.op;
    if (!op || op.ended || !op.held) return;
    const bar = (x, y, f, label, col) => {
      text(ctx, label, x, y - 10, 12, col || '#9dff7a', 'center');
      R(ctx, 'rgba(0,0,0,0.6)', x - 40, y, 80, 7);
      R(ctx, f > 0.5 ? '#9dff7a' : f > 0.25 ? '#ffd34d' : '#ff4d3a', x - 39, y + 1, Math.round(78 * clamp(f, 0, 1)), 5);
    };
    if (op.type === 'battery' && live(op.base)) bar(op.base.x, op.base.y - 56, op.baseHp / op.baseMax, 'FIREBASE');
    if (op.type === 'medevac' && live(op.med)) bar(op.med.x, op.med.y - 44, op.med.hp / op.med.maxHp, 'MEDEVAC');
    if (op.type === 'medevac' && live(op.hosp)) text(ctx, 'FIELD HOSPITAL: DO NOT HIT', op.hosp.x, op.hosp.y - 52, 12, '#9dff7a', 'center');
    if (op.type === 'prison' && op.freed && op.lz) {
      ctx.strokeStyle = 'rgba(157,255,122,0.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(op.lz.x, op.lz.y, 56, 0, TAU); ctx.stroke();
      text(ctx, 'LZ', op.lz.x, op.lz.y - 66, 14, '#9dff7a', 'center');
    }
  },

  updateMarkers(dt) {
    if (!this.markers) return;
    for (const m of this.markers) {
      m.t += dt; m.y += this.scroll * dt;
      if ((m.puffT = (m.puffT || 0) - dt) <= 0) { m.puffT = 0.07; this.smokePuff(m.x, m.y, m.col); }
    }
    this.markers = this.markers.filter((m) => m.t < 15 && m.y < H + 40);
  },

  // ------------------------------------------------------------ dev panel spawns. True when handled.

  devField(kind) {
    const x = rand(220, W - 220), p = this.player;
    const add = (k, px, py, extra = {}) => this.addGround(k, px, py, extra);
    const river = () => { const y = this.findRiverY(); if (y == null) { this.popups.push({ x: W / 2, y: 140, text: 'NO RIVER ON SCREEN', t: 0 }); return null; } return { y, s: this.riverSpan(y) }; };
    switch (kind) {
      case 'quadaa': add('quadaa', x, 120, { body: Math.PI, vy: 12 }); return true;
      case 'mortar': add('mortar', x, 170, { fireT: 1 }); return true;
      case 'howitzer': add('howitzer', x, 170, { fireT: 1, turret: Math.PI / 2 }); return true;
      case 'mrl': add('mrl', x, 170, { fireT: 1, body: Math.PI }); return true;
      case 'manpads': add('manpads', x, 220, { fireT: 1 }); return true;
      case 'netted': add(pick(['tank', 'aa', 'sam']), x, 220, { net: true, body: Math.PI }); this.popups.push({ x, y: 170, text: 'UNDER A NET: GET CLOSE OR SHOOT IT', t: 0 }); return true;
      case 'launcher': add('launcher', x, 240, { engine: true, erect: 0, body: 0.2, devRaise: true }); add('decoy', x + (x > W / 2 ? -160 : 160), 240, { erect: 0, body: -0.2 }); return true;
      case 'hovercraft': { const sx = this.beachSeaX(300); add('hovercraft', -40, 300, { vx: 80, body: Math.PI / 2, tx: sx != null ? sx + 200 : W / 2 }); return true; }
      case 'medevac': add('medevac', -40, H * 0.5, { z: 1, hp: 10, maxHp: 10, body: Math.PI / 2, vx: 60 }); return true;
      case 'bus': add('bus', x, -30, { body: Math.PI, vy: 30, paint: pick(['#8fb0c8', '#d8c89a', '#c88070']) }); return true;
      case 'engineers':
        add('fbridgetruck', x - 90, 240, { body: Math.PI / 2 });
        for (let k = 0; k < 3; k++) add('fengineer', x - 90 + rand(-40, 40), 280 + rand(-14, 14));
        add('bridgetruck', x + 90, 240, { body: -Math.PI / 2 });
        for (let k = 0; k < 3; k++) add('eng', x + 90 + rand(-40, 40), 280 + rand(-14, 14));
        return true;
      case 'tunnel': { const left = Math.random() < 0.5; add('tunnel', left ? 30 : W - 30, 280, { side: left ? -1 : 1, auto: true, fxT: 1 }); return true; }
      case 'pipeline': this.spawnPipeline(260); this.popups.push({ x: W / 2, y: 220, text: 'HIT THE PIPE: FIRE RUNS TO THE PUMPS', t: 0 }); return true;
      case 'oilwell': add('oilwell', x, 260); return true;
      case 'ropebridge': { const r = river(); if (r) add('ropebridge', (r.s.x0 + r.s.x1) / 2, r.y, { x0: r.s.x0, x1: r.s.x1 }); return true; }
      case 'ferry': { const r = river(); if (r) add('ferry', r.s.x0 + 24, r.y, { x0: r.s.x0 + 24, x1: r.s.x1 - 24, dir: 1, wait: 0, cargo: true }); return true; }
      case 'beachdef': {
        const sx = this.beachSeaX(300) ?? 200;
        for (let k = 0; k < 4; k++) add('hedgehog', sx + 40 + k * 22, 220 + k * 40, { body: rand(0, 1) });
        add('wire', sx + 150, 240); add('wire', sx + 150, 330);
        const pts = []; for (let yy = 120; yy <= 480; yy += 48) pts.push([(this.beachSeaX(yy) ?? sx) + 190, yy]);
        add('seawall', sx + 190, 300, { pts });
        add('pillbox', sx + 280, 290); add('mgnest', sx + 250, 220); add('mgnest', sx + 250, 360);
        return true;
      }
      case 'prisoncamp':
        for (let k = -2; k <= 2; k++) add('fence', x + k * 48, 330, { vert: false });
        add('watchtower', x - 140, 340, {}); add('watchtower', x + 140, 340, {});
        add('prisonhut', x - 50, 270, { inside: 5 }); add('barracks', x + 60, 270, {});
        return true;
      case 'hospital': add('hospital', x, 260); return true;
      case 'village': ['hut', 'stall', 'washing', 'pen', 'cart', 'haystack'].forEach((k, i) => add(k, x - 150 + i * 60, 260 + (i % 2) * 40, { body: rand(-0.5, 0.5) })); return true;
      case 'farm': add('silo', x - 120, 260); add('silo', x - 87, 263); add('windmill', x, 260, { spin: 0 }); add('greenhouse', x + 120, 260); return true;
      case 'shells':
        for (let k = 0; k < 6; k++) this.later(k * 0.45, () => {
          const tx = p ? p.x + rand(-200, 200) : W / 2, ty = p ? p.y + rand(-180, 60) : H / 2;
          this.lob(W + 40, rand(40, H * 0.4), tx, ty, { h: 260, dur: 2.8 });
        });
        return true;
      case 'paradrop': this.paraDrop(W / 2, 240, 5, 'soldier'); return true;
      case 'supplychute': this.paraDrop(p ? p.x : W / 2, p ? Math.max(160, p.y - 160) : 300, 3, 'crate'); return true;
      case 'smoke': (this.markers || (this.markers = [])).push({ x: W * 0.35, y: 280, col: 'green', t: 0 }, { x: W * 0.65, y: 280, col: 'red', t: 0 }); return true;
      case 'shimmer':
        add('truck', 200, 260, { body: Math.PI / 2, vx: 30 });
        add('launcher', x, 330, { engine: true, erect: 0, body: 0 });
        add('decoy', x + (x > W / 2 ? -140 : 140), 330, { erect: 0, body: 0 });
        this.popups.push({ x: W / 2, y: 200, text: 'HEAT SHIMMER: ONLY RUNNING ENGINES', t: 0 });
        return true;
      case 'radarsite': add('radar', x, 220); add('sam', x - 90, 250); add('sam', x + 90, 250); this.popups.push({ x, y: 170, text: 'SAMS FIRE ONLY WHILE THE BEAM IS ON YOU', t: 0 }); return true;
      default: return false;
    }
  },
};
