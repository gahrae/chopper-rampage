// Pixel-art sprites, all drawn in code from character maps.
// Each character is one "art pixel"; the game draws art pixels at S x S screen pixels.

export const S = 3;

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export const PAL = {
  k: '#141414', d: '#4a4f55', s: '#8a9099', S: '#c5cad1', w: '#f4f4f0',
  g: '#2c5424', G: '#4b8a36', l: '#8cc152',
  r: '#9e2b25', R: '#e0503a', o: '#f08a24', y: '#f2d14b',
  b: '#2f5f9e', B: '#8ec5f0', n: '#5e4126', N: '#9a6b3c', t: '#cdb57d',
  m: '#5f6b32', M: '#8d9a52', c: '#3d3a36', C: '#6a645c',
};

// Mirror a left half (including the centre column for odd widths) into a full sprite.
function mirror(half, even = false) {
  return half.map((r) => r + [...r].reverse().slice(even ? 0 : 1).join(''));
}

function swap(rows, map) {
  return rows.map((r) => [...r].map((ch) => map[ch] ?? ch).join(''));
}

function fromRows(rows, pal = PAL) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const c = makeCanvas(w, h);
  const x = c.getContext('2d');
  for (let y = 0; y < h; y++) {
    for (let i = 0; i < w; i++) {
      const ch = rows[y][i];
      if (!ch || ch === '.') continue;
      x.fillStyle = pal[ch] ?? '#ff00ff';
      x.fillRect(i, y, 1, 1);
    }
  }
  return c;
}

function circleRows(r, fn) {
  const rows = [];
  for (let y = 0; y <= 2 * r; y++) {
    let row = '';
    for (let x = 0; x <= 2 * r; x++) {
      const dx = x - r, dy = y - r;
      row += fn(dx, dy, Math.hypot(dx, dy), x, y) || '.';
    }
    rows.push(row);
  }
  return rows;
}

export function tinted(img, color) {
  const c = makeCanvas(img.width, img.height);
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

function sprite(rows, pivot) {
  const img = fromRows(rows);
  return {
    img,
    w: img.width,
    h: img.height,
    px: pivot ? pivot[0] : img.width / 2,
    py: pivot ? pivot[1] : img.height / 2,
    white: tinted(img, '#ffffff'),
    shadow: tinted(img, 'rgba(0,0,0,0.33)'),
  };
}

// ---------------------------------------------------------------- designs

// Player gunship, nose up. Rotor is drawn separately (hub at row 8).
const HELI = mirror([
  '.......k',
  '......kB',
  '.....kBB',
  '.....kBw',
  '....kGBB',
  '....kGGG',
  '...kGGlG',
  '.kkkGlGG',
  'kssskGGG',
  'kRsskGGG',
  'kssskGGG',
  '.kkkkGGG',
  '....kGGG',
  '....kgGG',
  '.....kgG',
  '......kg',
  '......kg',
  '......kg',
  '......kg',
  '....kkkg',
  '....kGGg',
  '....kkkk',
]);

// Enemy jet, nose up (rotated at draw time).
const JET = mirror([
  '.......k',
  '......kS',
  '......kS',
  '......kB',
  '.....kSB',
  '.....kSS',
  '....kkSS',
  '...kSSsS',
  '..kSSssS',
  '.kSSsssS',
  'kSSssssS',
  'kssssrsS',
  'kkkkksss',
  '....ksss',
  '...kksss',
  '..kSSkss',
  '.kSSskss',
  '.kkkkkdd',
  '......ko',
]);

const TANK_BODY = mirror([
  'kkkk...',
  'kdsk...',
  'kddkkkk',
  'ksdkmMM',
  'kddkmMM',
  'ksdkmMM',
  'kddkmMM',
  'ksdkmMM',
  'kddkmMM',
  'ksdkmmM',
  'kddkkkk',
  'ksdk...',
  'kddk...',
  'kkkk...',
], true);

const TANK_TURRET = mirror([
  '...k',
  '..kd',
  '..kd',
  '..kd',
  '..kd',
  '..kd',
  '.kkd',
  'kMMM',
  'kMMM',
  'kmMM',
  'kmmM',
  '.kkk',
]);

const AA_GUN = [
  '.k.k.',
  '.d.d.',
  '.d.d.',
  '.d.d.',
  'kdkdk',
  'kSSSk',
  'kSdSk',
  'kSSSk',
  '.kkk.',
];

const SAM = mirror([
  'kkkkkkk',
  'kCCCCCC',
  'kCkkkCC',
  'kCkRkCC',
  'kCkwkCC',
  'kCkwkCd',
  'kCkwkdd',
  'kCkwkdd',
  'kCkkkCd',
  'kCCCCCC',
  'kCcCcCc',
  'kCCCCCC',
  'kkkkkkk',
]);

const ROCKET = ['.R.', 'kSk', 'kSk', 'kSk', 'kSk', 'k.k'];
const MISSILE = ['.y.', 'kdk', 'kdk', 'kdk', 'kdk', 'kok'];

const FUEL = circleRows(7, (dx, dy, d) => {
  if (d > 7.4) return '.';
  if (d > 6.4) return 'k';
  if (Math.abs(dy) <= 1) return 'r';
  if (dx + dy < -5) return 'w';
  if (dx + dy > 5) return 's';
  return 'S';
});

const AA_BASE = circleRows(7, (dx, dy, d) => {
  if (d > 7.4) return '.';
  if (d > 6.4) return 'k';
  if (d > 5) return (dx + dy < 0) ? 'S' : 's';
  if (d > 4) return 'k';
  return 'd';
});

const BUNKER = (() => {
  const rows = [];
  for (let y = 0; y < 13; y++) {
    let r = '';
    for (let x = 0; x < 16; x++) {
      let ch;
      if (x === 0 || y === 0 || x === 15 || y === 12) ch = 'k';
      else if (y === 9 && x > 2 && x < 13) ch = 'k';
      else if (x < 3 || y < 3) ch = 'S';
      else if (x > 12 || y > 10) ch = 'd';
      else ch = 's';
      if (y >= 5 && y <= 7 && x >= 6 && x <= 9) ch = (y === 6 && (x === 7 || x === 8)) ? 'k' : 'd';
      r += ch;
    }
    rows.push(r);
  }
  return rows;
})();

function craterRows(seed) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const jag = Array.from({ length: 16 }, () => rnd() * 1.6);
  return circleRows(8, (dx, dy, d) => {
    const a = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 16) % 16;
    const edge = 7.2 - jag[a];
    if (d > edge) return '.';
    if (d > edge - 1.5) return (dx + dy > 0) ? 'N' : 'n';
    if (d > 3) return (dx + dy < 0) ? 'c' : 'n';
    return 'k';
  });
}

// Enemy twin-rotor troop transport, nose up.
const TRANSPORT = mirror([
  '.....k', '....kM', '...kMR', '...kMR', '..kMMM', '..kMMM', '.kMMmM', '.kMMMM', '.kMmMM',
  'kkMMMM', 'kdMMMM', 'kdMmMM', 'kkMMMM', '.kMMMM', '.kMmMM', '.kMMMM', '.kMMMM', '.kMMmM',
  '.kMMMM', '..kMMM', '..kMMM', '...kMM', '...kMM', '...kkM', '....kk',
]);

const TRUCK = mirror([
  '.kkk',
  'kMMM',
  'kbbb',
  'kMMM',
  'kMMM',
  'kkkk',
  'ktNt',
  'kttt',
  'kNNN',
  'kttt',
  'kttt',
  'kNNN',
  'kttt',
  'kttt',
  'kkkk',
], true);

const JEEP = mirror([
  '.kkk',
  'kMMM',
  'kMMM',
  'kbbb',
  'kMdd',
  'kMdd',
  'kMMM',
  'kMdM',
  'kMMM',
  'kMMM',
  '.kkk',
], true);

const SOLDIER = ['.k.', 'kMk', 'mMm', '.k.'];

const BOAT = mirror([
  '....k',
  '...kS',
  '...kS',
  '..kSS',
  '..kSS',
  '.kSSs',
  '.kSsd',
  '.kSdk',
  '.kSdd',
  '.kSSs',
  '.kSSS',
  '.kSsS',
  '.kSSS',
  '.kSdS',
  '.kSSS',
  '.kSsS',
  '.kSSS',
  '.kSSS',
  '.kkkk',
]);

const RADAR_BASE = (() => {
  const rows = [];
  for (let y = 0; y < 12; y++) {
    let r = '';
    for (let x = 0; x < 12; x++) {
      if (x === 0 || y === 0 || x === 11 || y === 11) r += 'k';
      else if ((x === 5 || x === 6) && (y === 5 || y === 6)) r += 'd';
      else r += (x + y) % 4 === 0 ? 'c' : 'C';
    }
    rows.push(r);
  }
  return rows;
})();
const RADAR_DISH = [
  '.kkkkkkkkk.',
  'kSSSSSSSSSk',
  '.kSSSwSSSk.',
  '..kkkdkkk..',
  '....kdk....',
];

const FLAK_GUN = ['.k.', 'kdk', 'kdk', 'kdk', 'kdk', 'kdk', 'kdk', 'kdk', 'kSk', 'kSk', 'kkk'];

const DRONE = [
  'kkk...kkk',
  'ksk...ksk',
  'kkkk.kkkk',
  '...kSk...',
  '...SyS...',
  '...kSk...',
  'kkkk.kkkk',
  'ksk...ksk',
  'kkk...kkk',
];

// Procedural explosion animation: a fireball that cools into smoke and breaks up.
function explosionFrames(seed) {
  const frames = [];
  const R = 12, N = 10;
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const jag = Array.from({ length: 24 }, () => 0.75 + rnd() * 0.35);
  const noise = Array.from({ length: (2 * R + 1) ** 2 }, rnd);
  for (let f = 0; f < N; f++) {
    const p = f / (N - 1);
    const rad = 3 + (R - 3) * Math.sqrt(p);
    const c = makeCanvas(2 * R + 1, 2 * R + 1);
    const x = c.getContext('2d');
    for (let yy = 0; yy <= 2 * R; yy++) for (let xx = 0; xx <= 2 * R; xx++) {
      const dx = xx - R, dy = yy - R;
      const d = Math.hypot(dx, dy);
      const a = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 24) % 24;
      const edge = rad * jag[a];
      if (d > edge) continue;
      const n = noise[yy * (2 * R + 1) + xx];
      if (p > 0.55 && n < (p - 0.55) * 1.8) continue;
      const heat = (1 - d / edge) * (1 - p) * 1.7 + n * 0.25 - 0.1;
      x.fillStyle = heat > 0.95 ? '#fff6d0' : heat > 0.7 ? '#ffd34d' : heat > 0.45 ? '#ff8a2a'
        : heat > 0.25 ? '#d8402a' : p > 0.7 ? '#3a3633' : '#5a514a';
      x.fillRect(xx, yy, 1, 1);
    }
    frames.push({ img: c, w: c.width, h: c.height, px: c.width / 2, py: c.height / 2 });
  }
  return frames;
}

// Soft pixel cloud built from overlapping blobs, lit from the top left.
export function cloudImage() {
  const w = 70 + Math.floor(Math.random() * 40), h = 30 + Math.floor(Math.random() * 16);
  const blobs = [];
  for (let i = 0; i < 9; i++) {
    blobs.push({ x: w * (0.2 + 0.6 * Math.random()), y: h * (0.35 + 0.3 * Math.random()), r: h * (0.22 + 0.2 * Math.random()) });
  }
  const inside = (x, y) => blobs.some((b) => (x - b.x) ** 2 + ((y - b.y) * 1.4) ** 2 < b.r * b.r);
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    let col = '#f4f6f8';
    if (!inside(x + 3, y + 3)) col = '#c9d0da';
    else if (!inside(x - 2, y - 2)) col = '#ffffff';
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  }
  return { img: c, shadow: tinted(c, 'rgba(0,0,0,0.16)'), w, h };
}

// Friendly refuelling pad: concrete square, yellow H.
const PAD = (() => {
  const rows = [];
  for (let y = 0; y < 18; y++) {
    let r = '';
    for (let x = 0; x < 18; x++) {
      const edge = x === 0 || y === 0 || x === 17 || y === 17;
      const ring = x === 2 || y === 2 || x === 15 || y === 15;
      const h = (x === 6 || x === 11) && y >= 5 && y <= 12 || (y === 8 || y === 9) && x >= 6 && x <= 11;
      r += edge ? 'k' : h ? 'y' : ring && x >= 2 && x <= 15 && y >= 2 && y <= 15 ? 'l' : (x + y) % 5 === 0 ? 'C' : 'S';
    }
    rows.push(r);
  }
  return rows;
})();

// Build a sprite's rows from a function of (x, y) returning a palette character.
function paint(w, h, fn) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    let r = '';
    for (let x = 0; x < w; x++) r += fn(x, y) || '.';
    rows.push(r);
  }
  return rows;
}

// Railway stock, nose up (drawn rotated to run left/right).
const LOCO = mirror([
  '.kkkk', 'krrrr', 'krRRr', 'krbbb', 'krrrr', 'kdddd', 'kdSdS', 'kdddd', 'kdSdS', 'kdddd', 'kdSdS',
  'kdddd', 'kdddd', 'kdccc', 'kdcdc', 'kdccc', 'kdddd', 'krrrr', 'krrrr', 'kkkkk',
], true);
const BOXCAR = paint(10, 22, (x, y) => (x === 0 || x === 9 || y === 0 || y === 21) ? 'k' : y % 5 === 0 ? 'n' : x === 1 ? 'n' : 'N');
const TANKER = paint(10, 22, (x, y) => {
  if (x === 0 || x === 9 || y === 0 || y === 21) return 'k';
  if (y === 7 || y === 14) return 'k';
  return x < 3 ? 'w' : x < 6 ? 'S' : 's';
});
const FLATCAR = paint(10, 22, (x, y) => (x === 0 || x === 9 || y === 0 || y === 21) ? 'k' : (x + y) % 6 === 0 ? 'c' : 'C');

const SURVIVOR = ['.k.', 'kbk', 'BbB', '.k.'];

// Boss: armoured land crawler.
const CRAWLER = paint(40, 56, (x, y) => {
  if (x < 6 || x > 33) {
    if (x === 0 || x === 39 || y === 0 || y === 55 || x === 5 || x === 34) return 'k';
    return y % 3 === 0 ? 's' : 'd';
  }
  if (x === 6 || x === 33 || y === 0 || y === 55) return 'k';
  if (y < 8) return (x + y) % 4 === 0 ? 'c' : 'C';
  if (y > 44) return x % 3 === 0 ? 'k' : 'c';
  if (y === 20 || y === 36) return 'k';
  if (x % 8 === 2 && y % 8 === 2) return 'M';
  return (x + y) % 11 === 0 ? 'M' : 'm';
});

// Boss: dreadnought battleship.
const DREADNOUGHT = paint(26, 90, (x, y) => {
  const cx = 12.5;
  let hw = 12.5;
  if (y < 20) hw = 12.5 * Math.pow(y / 20, 0.6);
  if (y > 84) hw = 12.5 * Math.sqrt(Math.max(0, 1 - ((y - 84) / 6) ** 2));
  const dx = Math.abs(x - cx);
  if (dx > hw) return '.';
  if (dx > hw - 1.2) return 'k';
  if (y >= 36 && y <= 54 && x >= 9 && x <= 16) return (x === 9 || x === 16 || y === 36 || y === 54) ? 'k' : (y % 4 === 0 && x % 2 === 0) ? 'C' : 'd';
  if (y >= 56 && y <= 62 && x >= 11 && x <= 14) return 'c';
  return y % 6 === 0 ? 's' : 'S';
});

// Electricity pylon seen from above: lattice square with a long cross-arm and insulators.
const PYLON = paint(24, 14, (x, y) => {
  if ((y === 6 || y === 7) && (x === 0 || x === 1 || x === 22 || x === 23)) return 'k';
  if (y === 6 || y === 7) return y === 6 ? 'S' : 's';
  if (x >= 7 && x <= 16 && y >= 1 && y <= 12) {
    if (x === 7 || x === 16 || y === 1 || y === 12) return 'd';
    if (x - 7 === y - 1 || 16 - x === y - 1) return 's';
  }
  return null;
});

// Power station: turbine hall, two cooling towers and a striped chimney.
const POWERPLANT = paint(48, 40, (x, y) => {
  const tower = (cx, cy, r) => { const d = Math.hypot(x - cx, y - cy); return d <= r ? (d > r - 1.5 ? 'd' : d < r - 4 ? (d < r - 6 ? 'c' : 'C') : 'S') : null; };
  const t = tower(10, 10, 9) || tower(10, 30, 9);
  if (t) return t;
  if (x >= 22 && x <= 46 && y >= 4 && y <= 34) {
    if (x === 22 || x === 46 || y === 4 || y === 34) return 'k';
    if (y === 19) return 'd';
    return (x + y) % 6 === 0 ? 'C' : x < 34 ? 'n' : 'N';
  }
  if (x >= 36 && x <= 41 && y >= 0 && y <= 4) return y < 2 ? 'R' : 'w';
  return null;
});

// Substation: fenced yard of transformers.
const SUBSTATION = paint(28, 22, (x, y) => {
  if (x === 0 || x === 27 || y === 0 || y === 21) return (x + y) % 2 ? 's' : null;
  if ((x - 4) % 8 < 4 && x > 2 && x < 25 && y > 3 && y < 9) return y === 4 ? 'S' : 'd';
  if ((x - 4) % 8 < 4 && x > 2 && x < 25 && y > 12 && y < 18) return y === 13 ? 'S' : (x % 8 === 5 && y === 15) ? 'y' : 'd';
  if (y === 10 || y === 11) return 'k';
  return 'C';
});

// Oil pump jack: base, walking beam and horse head.
const PUMPJACK = paint(22, 10, (x, y) => {
  if (y >= 3 && y <= 6 && x >= 2 && x <= 19) return y === 3 ? 'N' : 'n';
  if (x >= 17 && x <= 21 && y >= 1 && y <= 8) return 'k';
  if (x >= 8 && x <= 12 && (y < 3 || y > 6) && y < 10) return 'd';
  if (x <= 3 && y >= 2 && y <= 7) return 'r';
  return null;
});

// ---------------------------------------------------------------- export

const enemyHeliRows = swap(HELI, { G: 's', l: 'S', g: 'd', B: 'R', b: 'r', w: 'y', R: 'y' });
const tankBody = sprite(TANK_BODY);

export const SPR = {
  player: sprite(HELI, [7.5, 11]),
  enemyHeli: sprite(enemyHeliRows, [7.5, 11]),
  jet: sprite(JET),
  tankBody,
  tankTurret: sprite(TANK_TURRET, [3.5, 8.5]),
  aaBase: sprite(AA_BASE),
  aaGun: sprite(AA_GUN, [2.5, 6.5]),
  sam: sprite(SAM),
  fuel: sprite(FUEL),
  bunker: sprite(BUNKER),
  rocket: sprite(ROCKET),
  missile: sprite(MISSILE),
  craters: [1, 2, 3, 4].map((k) => sprite(craterRows(k))),
  wreck: { ...tankBody, img: tinted(tankBody.img, '#2b2723') },
  truck: sprite(TRUCK),
  supply: sprite(swap(TRUCK, { t: 'w', N: 'R' })),
  jeep: sprite(JEEP),
  soldier: sprite(SOLDIER),
  boat: sprite(BOAT),
  radarBase: sprite(RADAR_BASE),
  radarDish: sprite(RADAR_DISH, [5.5, 3.5]),
  flakBase: sprite(swap(AA_BASE, { S: 'M', s: 'm' })),
  flakGun: sprite(FLAK_GUN, [1.5, 8.5]),
  drone: sprite(DRONE),
  transport: sprite(TRANSPORT),
  pad: sprite(PAD),
  loco: sprite(LOCO),
  boxcar: sprite(BOXCAR),
  tanker: sprite(TANKER),
  flatcar: sprite(FLATCAR),
  survivor: sprite(SURVIVOR),
  pylon: sprite(PYLON),
  powerplant: sprite(POWERPLANT),
  substation: sprite(SUBSTATION),
  pumpjack: sprite(PUMPJACK),
  crawler: sprite(CRAWLER),
  dreadnought: sprite(DREADNOUGHT),
  wreckCar: (() => { const t = sprite(BOXCAR); return { ...t, img: tinted(t.img, '#2b2723') }; })(),
  wreckTruck: (() => { const t = sprite(TRUCK); return { ...t, img: tinted(t.img, '#2b2723') }; })(),
  wreckJeep: (() => { const t = sprite(JEEP); return { ...t, img: tinted(t.img, '#2b2723') }; })(),
  explosions: [1, 2, 3].map(explosionFrames),
};

// Draw a sprite centred on its pivot, optionally rotated and scaled.
export function drawSprite(ctx, spr, x, y, rot = 0, opts = {}) {
  const k = S * (opts.scale ?? 1);
  const img = opts.flash ? spr.white : opts.shadow ? spr.shadow : spr.img;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (opts.sx !== undefined || opts.sy !== undefined) ctx.scale(opts.sx ?? 1, opts.sy ?? 1);
  ctx.drawImage(img, -spr.px * k, -spr.py * k, spr.w * k, spr.h * k);
  ctx.restore();
}
