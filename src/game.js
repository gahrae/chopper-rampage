// Chopper Rampage: game state, entities, rules and rendering.

import { S, SPR, drawSprite, cloudImage } from './sprites.js';
import { Terrain, ROW_PX, ART_W, TILE, brokenBridgeImage, scorch, wreckTile, BIOMES, hash } from './terrain.js';
import { drawText as text, textWidth } from './font.js';
import { settings } from './settings.js';
import { installField } from './fieldops.js';
import { AREA_SONG } from './music.js';

export const W = 1280;
// Screen height comes from Options (View). Taller views show more of the battlefield.
export const VIEWS = { classic: 720, tall: 960, tower: 1024 };
export const H = VIEWS[settings.view] || VIEWS.tall;
// The header strip above the play area (score, operation panel, objectives, banners): nothing in it covers the action.
export const HUD_TOP = 120;
export const CH = H + HUD_TOP; // whole canvas height

const HI_KEY = 'chopperRampage.hiScore';
const OLD_HI_KEY = 'ironKestrel.hiScore'; // the game's working title; still read so an old high score carries over
const TAU = Math.PI * 2;
// Strike range (Options → Strike range): distance ahead of the gunship on a tap, the furthest a held
// strike reaches, and how fast (px/s) the aim point slides out while held (about 1.5 s from tap to full).
const STRIKE_RANGE = {
  short: { min: 150, max: 400, rate: 170 },
  medium: { min: 250, max: 600, rate: 235 },
  far: { min: 350, max: 800, rate: 300 },
};
// Strike weapons. 'good' is what each one is best against; damage is scaled by EFFECT below.
const STRIKES = [
  { id: 'missile', name: 'MISSILE', col: '#9dff7a', r: 42, good: 'ALL-ROUNDER' },
  { id: 'cluster', name: 'CLUSTER', col: '#ffd34d', r: 120, good: 'INFANTRY + TRUCKS' },
  { id: 'buster', name: 'BUSTER', col: '#ff8a2a', r: 28, good: 'BUNKERS + ARMOUR' },
  { id: 'napalm', name: 'NAPALM', col: '#ff4d3a', r: 90, good: 'TROOPS + WOODS' },
  { id: 'guided', name: 'GUIDED', col: '#ff6fa8', r: 34, good: 'MOVING TARGETS' },
];
// Target classes and how well each warhead does against them (damage multiplier).
const CLASS = {
  gunboat: 'armour', oiltank: 'hard', cracker: 'hard', flarestack: 'hard',
  soldier: 'soft', truck: 'soft', supply: 'soft', jeep: 'soft', boxcar: 'soft', tanker: 'soft', survivor: 'soft', boat: 'soft', parkedjet: 'soft',
  tank: 'armour', aa: 'armour', flak: 'armour', sam: 'armour', loco: 'armour', flatcar: 'armour', aacar: 'armour', samtruck: 'armour', lander: 'armour',
};
const classOf = (k) => CLASS[k] || 'hard';
const EFFECT = {
  missile: { soft: 1, armour: 1, hard: 1 },
  bomblet: { soft: 1.5, armour: 0.5, hard: 0.5 },
  buster: { soft: 0.5, armour: 1.5, hard: 2 },
  guided: { soft: 1, armour: 2, hard: 1.5 },
  drum: { soft: 1.5, armour: 1.2, hard: 1.2 },
  napalm: { soft: 1, armour: 0.5, hard: 0.5 },
};
const AMMO_MAX = 9;
const STRIKE_BY = Object.fromEntries(STRIKES.map((s) => [s.id, s]));
const DEFAULT_LOADOUT = ['cluster', 'buster'];
// Which strike weapons suit each area (their pickups turn up more often there).
const RECOMMEND = {
  farm: ['cluster', 'napalm', 'guided'], desert: ['buster', 'guided', 'cluster'], canyon: ['buster', 'guided', 'napalm'],
  snow: ['buster', 'guided', 'cluster'], coast: ['guided', 'cluster', 'buster'], jungle: ['napalm', 'cluster', 'guided'],
  ocean: ['guided', 'cluster', 'buster'],
};
// Upgrades: after each debrief a medal lets the player pick one of three cards (gold: two picks).
// desc can be a list, one line per level.
const UPGRADES = [
  { id: 'armour', name: 'ARMOUR PLATING', desc: ['+1 ARMOUR POINT', '+1 ARMOUR POINT', '+1 ARMOUR POINT', '+1 ARMOUR POINT', '+1 ARMOUR, CRASHES DO NO DAMAGE'], max: 5 },
  { id: 'racks', name: 'AMMO RACKS', desc: '+1 ROUND PER PICKUP, +3 MAX AMMO, 1 ROUND OF EACH WEAPON PER SECTOR', max: 3 },
  { id: 'reload', name: 'QUICK RELOAD', desc: 'STRIKES READY 25% SOONER', max: 2 },
  { id: 'rapid', name: 'RAPID FEED', desc: 'CANNON AND ROCKET PODS FIRE 12% FASTER', max: 3 },
  { id: 'gunners', name: 'DOOR GUNNERS', desc: ['SIDE GUNS FIRE AT TARGETS TO YOUR LEFT AND RIGHT', 'A TAIL GUN COVERS YOUR BACK'], max: 2 },
  { id: 'wingman', name: 'WINGMAN', desc: 'A FRIENDLY GUNSHIP FLIES WITH YOU. BACK EACH SECTOR IF SHOT DOWN', max: 1 },
  { id: 'sight', name: 'LONG-RANGE SIGHT', desc: 'STRIKES REACH 30% FURTHER AND AIM FASTER', max: 1 },
  { id: 'warheads', name: 'HEAVIER WARHEADS', desc: '+15% BLAST RADIUS ON EVERY STRIKE', max: 2 },
  { id: 'flares', name: 'FLARES', desc: ['FLARES DECOY HOMING MISSILES, READY EVERY 20S', 'FLARES READY EVERY 12S'], max: 2 },
  { id: 'repair', name: 'FIELD REPAIR', desc: '+1 ARMOUR EVERY 45S WITHOUT A HIT', max: 1 },
  { id: 'engines', name: 'UPRATED ENGINES', desc: '+10% SPEED AND QUICKER RESPONSE', max: 2 },
  { id: 'ap', name: 'AP ROUNDS', desc: 'EVERY 4TH CANNON HIT DAMAGES ARMOUR', max: 1 },
  { id: 'twin', name: 'TWIN STRIKE', desc: 'MISSILE STRIKES FIRE IN PAIRS', max: 1 },
  { id: 'bombbay', name: 'PRIORITY UPLINK', desc: 'CARRY 4 ORBITAL STRIKES, START EACH SECTOR WITH 2', max: 1 },
];
const UPGRADE_BY = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
const upgradeDesc = (u, lvl) => (Array.isArray(u.desc) ? u.desc[Math.min(lvl, u.desc.length) - 1] : u.desc);
// Split text into lines of at most n characters.
const wrapText = (s, n) => { const out = []; let line = ''; for (const w of s.split(' ')) { if (line && (line + ' ' + w).length > n) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; } if (line) out.push(line); return out; };
let FIREBALLS = null;
// Hand-made fireball animations: a hot core that swells, cools through orange and red, and turns to smoke.
function fireballFrames() {
  if (FIREBALLS) return FIREBALLS;
  FIREBALLS = [];
  const N = 40;
  for (let v = 0; v < 3; v++) {
    const frames = [];
    for (let f = 0; f < 10; f++) {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      const cx = c.getContext('2d'), img = cx.createImageData(N, N), d = img.data;
      const k = f / 9, R = 6 + 13 * (1 - (1 - k) * (1 - k));
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = x - N / 2 + 0.5, dy = y - N / 2 + 0.5, dist = Math.hypot(dx, dy);
        const n = (hash01(Math.floor(x / 3) + v * 17, Math.floor(y / 3) + f * 0.35) + hash01(x + v * 7, y + 3)) / 2;
        if (dist > R + n * 4) continue;
        const heat = (1 - dist / R) * 1.6 - k * 1.05 + (n - 0.5) * 0.7;
        let col, a = 255;
        if (heat > 1.0) col = [255, 250, 222];
        else if (heat > 0.75) col = [255, 222, 92];
        else if (heat > 0.5) col = [255, 150, 40];
        else if (heat > 0.3) col = [214, 70, 30];
        else if (heat > 0.12) { col = [92, 52, 40]; a = 230; }
        else if (heat > -0.15) { col = [52, 46, 44]; a = 170; }
        else continue;
        const o = (y * N + x) * 4;
        d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = a;
      }
      cx.putImageData(img, 0, 0);
      frames.push(c);
    }
    FIREBALLS.push(frames);
  }
  return FIREBALLS;
}
const AMMO_START = { cluster: 3, buster: 2, napalm: 2, guided: 2 };
const CHAIN_TIME = 2.2;    // seconds between kills to keep a multiplier chain alive
const ATTRACT_IDLE = 12;   // seconds on the title before the demo starts
const ATTRACT_LEN = 40;
const HANDLING = {
  arcade: { gain: 12, max: 720, accel: 1e9 },
  standard: { gain: 7, max: 580, accel: 2800 },
  heavy: { gain: 4.5, max: 440, accel: 1300 },
};
const DIFFICULTY = {
  easy: { pace: 0.75, spawn: 0.8, lives: 5 },
  normal: { pace: 1, spawn: 1, lives: 3 },
  hard: { pace: 1.3, spawn: 1.2, lives: 3 },
};
const BOMB_R = 42;         // strike blast radius
const SECTOR_TIME = 75;    // seconds per sector
const EXTRA_LIFE = 30000;        // score for the first extra life...
const EXTRA_LIFE_EVERY = 60000;  // ...and then one per this many more
const SHADOW = { x: 22, y: 34 };
const FIRE = ['#fff3b0', '#ffd34d', '#ff8a2a', '#e0402a'];

const GROUND = {
  tank:   { hp: 2, r: 20, score: 200, cd: 2.6 },
  aa:     { hp: 2, r: 18, score: 250, cd: 2.4 },
  sam:    { hp: 2, r: 22, score: 400, cd: 4.2 },
  fuel:   { hp: 1, r: 22, score: 500, cd: 99 },
  bunker: { hp: 4, r: 24, score: 600, cd: 3.2 },
  bridge: { hp: 1, r: 0, score: 1000, cd: 99 },
  truck:   { hp: 2, r: 18, score: 150, cd: 99, soft: true },
  supply:  { hp: 2, r: 18, score: 300, cd: 99, soft: true },
  jeep:    { hp: 2, r: 16, score: 200, cd: 2.2, soft: true },
  soldier: { hp: 1, r: 9, score: 50, cd: 4.0, soft: true },
  boat:    { hp: 4, r: 22, score: 450, cd: 2.6, soft: true },
  radar:   { hp: 2, r: 20, score: 500, cd: 99 },
  flak:    { hp: 3, r: 20, score: 350, cd: 3.2 },
  pad:     { hp: 999, r: 34, score: 0, cd: 99, friendly: true },
  dam:     { hp: 6, r: 50, score: 2500, cd: 99 },
  pylon:   { hp: 2, r: 22, score: 200, cd: 99 },
  substation: { hp: 4, r: 36, score: 700, cd: 99 },
  powerplant: { hp: 9, r: 60, score: 1500, cd: 99 },
  pumpjack: { hp: 2, r: 24, score: 450, cd: 99 },
  survivor: { hp: 1, r: 10, score: 0, cd: 99, friendly: true, soft: true },
  loco:    { hp: 6, r: 26, score: 800, cd: 99 },
  boxcar:  { hp: 2, r: 24, score: 250, cd: 99, soft: true },
  tanker:  { hp: 2, r: 24, score: 300, cd: 99, soft: true },
  flatcar: { hp: 3, r: 24, score: 350, cd: 2.6 },
  aacar:   { hp: 3, r: 24, score: 350, cd: 2.4 },
  samtruck: { hp: 3, r: 20, score: 600, cd: 99 },
  lander:  { hp: 4, r: 26, score: 500, cd: 99 },
  tower:   { hp: 4, r: 26, score: 1500, cd: 99 },
  hangar:  { hp: 5, r: 44, score: 800, cd: 99 },
  parkedjet: { hp: 1, r: 22, score: 400, cd: 99 },
  drum:    { hp: 1, r: 12, score: 0, cd: 99, lift: true },
  crate:   { hp: 1, r: 12, score: 0, cd: 99, friendly: true, lift: true },
  // Operation units. Allies are friendly; enemies shoot at them, and the player covers them.
  commando: { hp: 2, r: 9, score: 0, cd: 99, friendly: true, soft: true, ally: true },
  ftruck:  { hp: 4, r: 18, score: 0, cd: 99, friendly: true, ally: true },
  ftank:   { hp: 8, r: 20, score: 0, cd: 99, friendly: true, ally: true },
  allyaa:  { hp: 3, r: 18, score: 0, cd: 99, friendly: true },
  outpost: { hp: 999, r: 34, score: 0, cd: 99, friendly: true },
  gunboat: { hp: 6, r: 24, score: 600, cd: 2.2, soft: true },
  oiltank: { hp: 3, r: 30, score: 700, cd: 99 },
  cracker: { hp: 6, r: 26, score: 1200, cd: 99 },
  flarestack: { hp: 2, r: 14, score: 300, cd: 99 },
};
const OP_NAMES = { rescue: 'RESCUE', commando: 'COMMANDO RAID', escort: 'CONVOY ESCORT', front: 'FRONT LINE', gunboats: 'STOP THE GUNBOATS', refinery: 'REFINERY STRIKE', firebase: 'DEFEND THE FIREBASE' };
// Some operations carry straight on into a second stage at the same spot.
const OP_NEXT = { rescue: 'escort', commando: 'firebase', front: 'firebase' };
// Tiles that catch fire, and how long each burns (seconds).
const FLAMMABLE = { tree: 8, field: 5, house: 9 };
const GROUND_WEIGHTS = [['tank', 30], ['aa', 15], ['sam', 11], ['fuel', 10], ['bunker', 7], ['radar', 6], ['flak', 9], ['jeep', 10], ['troops', 9], ['armor', 7], ['compound', 5]];
const PICKUPS = {
  W: { col: '#f2c84b', label: 'WEAPON UP', weight: 36 },
  S: { col: '#6fb8ff', label: 'SHIELD', weight: 20 },
  B: { col: '#ff6a4a', label: 'ORBITAL STRIKE', weight: 18 },
  H: { col: '#c98bff', label: 'HOMING ROCKETS', weight: 13 },
  D: { col: '#9dff7a', label: 'WINGMAN DRONE', weight: 13 },
  A: { col: '#e8e8e8', label: 'AMMO', weight: 24 },
  // Strike weapons: picking one up loads it into its own slot (or tops it up).
  wcluster: { col: '#ffd34d', label: 'CLUSTER', letter: 'CL', strike: 'cluster', weight: 6 },
  wbuster: { col: '#ff8a2a', label: 'BUSTER', letter: 'BU', strike: 'buster', weight: 6 },
  wnapalm: { col: '#ff4d3a', label: 'NAPALM', letter: 'NA', strike: 'napalm', weight: 6 },
  wguided: { col: '#ff6fa8', label: 'GUIDED', letter: 'GU', strike: 'guided', weight: 6 },
  // Rocket pods: a second gun, chosen with 2 (or middle click / gamepad RB).
  gun: { col: '#c8ff9a', label: 'ROCKET PODS', letter: 'RK', weight: 8 },
};
// Things that cook off after they're destroyed: how many follow-up blasts.
const SECONDARY = { supply: 4, fuel: 6, sam: 3, samtruck: 4, tanker: 5, flak: 2, aacar: 3 };
const FOE_LABELS = new Set(['ATTACKERS', 'GUARDS', 'AMBUSH', 'ENEMY LINE', 'GUNBOAT', 'TARGET', 'COLUMN']);
const SHIELD_TIME = 15;
const ON_FOOT = new Set(['soldier', 'commando', 'survivor']); // kept out of the water
// Units that belong on water, and ones placed exactly where they're meant to be whatever the ground.
const WATER_KINDS = new Set(['boat', 'gunboat', 'lander', 'flander', 'ferry']);
const FREE_PLACE = new Set(['bridge', 'dam', 'odam', 'pylon', 'substation', 'powerplant', 'loco', 'boxcar', 'tanker', 'flatcar', 'aacar', 'hovercraft', 'fhover', 'medevac', 'ropebridge']);
const HOMING_TIME = 15, DRONE_TIME = 20, JAM_TIME = 12;
// The order the areas come round in, sector by sector (out at sea first, then the coast).
const AREA_ORDER = ['ocean', 'coast', 'farm', 'desert', 'canyon', 'snow', 'jungle'];
const BIOME_NAMES = { farm: 'FARMLAND', desert: 'DESERT', canyon: 'CANYON', snow: 'TUNDRA', coast: 'COAST', jungle: 'JUNGLE', ocean: 'OCEAN' };
const VEHICLES = new Set(['samtruck', 'lander', 'parkedjet', 'tank', 'truck', 'supply', 'jeep', 'boat', 'loco', 'boxcar', 'tanker', 'flatcar', 'aacar']);
const OBJECTIVES = {
  bridges: { label: 'BRIDGES', n: 2, biomes: ['farm', 'desert', 'snow'] },
  radar: { label: 'RADAR SITES', n: 2, not: ['ocean'] },
  vehicles: { label: 'VEHICLES', n: 12, not: ['ocean'] },
  train: { label: 'TRAINS', n: 1, biomes: ['farm', 'desert', 'snow'] },
  boats: { label: 'BOATS', n: 3, biomes: ['coast', 'ocean'] },
  power: { label: 'POWER TARGETS', n: 5, biomes: ['farm', 'desert', 'snow'] },
};
const TRAIN_GAP = 76;
const BOSS_FOR = { farm: 'crawler', desert: 'gunship', canyon: 'fortress', snow: 'train', coast: 'carrier', jungle: 'crawler', ocean: 'dreadnought' };
// The sector each enemy type first turns up in.
const UNLOCK = { samtruck: 2, airfield: 3, powerplant: 2, sam: 2, flak: 2, radar: 2, transport: 2, gunCars: 2, armor: 3, compound: 3, pincer: 4 };
const MISSION_LIMIT = 480; // seconds before command waves you on regardless
const MIN_SECTOR = 270;    // the boss never comes before this, so a sector has room to breathe
const OP_FIRST = 45, OP_GAP = 75; // when the first operation starts, and the quiet stretch after each one
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hash01 = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const WEATHERS = { clear: 'CLEAR SKIES', rain: 'RAIN', storm: 'STORM', wind: 'HIGH WINDS', snow: 'SNOW' };

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
const near = (a, b, r) => { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy < r * r; };
const weighted = (list) => {
  let t = list.reduce((s, [, w]) => s + w, 0) * Math.random();
  for (const [k, w] of list) { if ((t -= w) <= 0) return k; }
  return list[0][0];
};

export class Game {
  constructor(input, sfx, opts = {}) {
    this.input = input;
    this.sfx = sfx;
    this.hi = Number(localStorage.getItem(HI_KEY) ?? localStorage.getItem(OLD_HI_KEY)) || 0;
    this.time = 0;
    this.state = 'title';
    this.player = null;
    this.attract = false;
    this.demoForever = !!opts.demo;
    this.idleT = 0;
    this.dev = { god: false, timeScale: 1, groundMul: 1, airMul: 1 };
    this.score = 0;
    this.lives = 0;
    this.ammo = { ...AMMO_START };
    this.slots = [...STRIKES];
    this.loadout = [...DEFAULT_LOADOUT];
    this.gun = 'cannon';
    this.flares = [];
    this.upg = {};
    this.stats = { shots: 0, hits: 0, kills: {}, sweeps: 0, time: 0, ops: 0, opsFailed: 0, lost: 0, score0: 0 };
    this.avalanches = [];
    this.groups = new Map();
    this.civHits = 0;
    this.buildings = new Map();
    this.newWorld();
    if (this.demoForever) this.startAttract();
  }

  diff() { return DIFFICULTY[settings.difficulty] || DIFFICULTY.normal; }

  // Enemy aggression (fire rates): gentle in sector 1, levelling off around 1.6x on Normal.
  pace() { return (0.85 + 0.9 * (1 - Math.exp(-(this.sector - 1) / 4))) * this.diff().pace; }

  // How busy the battlefield is (spawn rates): starts low and builds within each sector and from one to the next.
  // How busy the battlefield is: builds slowly through a sector and from one sector to the next.
  heat() {
    const within = Math.min(1, (this.missionT || 0) / 220);
    const calm = this.op && !this.op.ended ? 0.6 : 1; // operations bring their own enemies
    return Math.min(1.7, 0.42 + 0.14 * (this.sector - 1) + 0.18 * within) * calm * this.surge();
  }

  unlocked(k) { return this.attract || this.sector >= (UNLOCK[k] || 1); }

  // Limits on how much can be shooting at you at once.
  airCap() { return Math.round(((this.op && !this.op.ended ? 2 : 3) + 1.4 * this.sector) * (this.wave && this.wave.phase === 'peak' ? 1.4 : 1)); }
  groundCap() { return Math.round((4 + 2 * this.sector) * (this.wave && this.wave.phase === 'peak' ? 1.4 : 1)); }
  groundThreats() { let n = 0; for (const g of this.ground) if (!g.dead && (GROUND[g.kind].cd < 99 || g.kind === 'samtruck') && g.y > -150 && g.y < H) n++; return n; }

  // Screen y of the centre of (fractional) terrain row I, and the reverse.
  rowBase() { const r = this.rows[0]; return r.y + r.info.i * ROW_PX; }
  rowY(I) { return this.rowBase() - I * ROW_PX + ROW_PX / 2; }
  rowAt(y) { return (this.rowBase() + ROW_PX / 2 - y) / ROW_PX; }

  // Position along a road or railway: s is distance in screen px from its start (extrapolated past the ends).
  linePos(L, s) {
    const segs = L.segs;
    let sg = segs[segs.length - 1];
    if (s <= 0) sg = segs[0];
    else for (const q of segs) if (s <= q.s0 + q.len) { sg = q; break; }
    const t = (s - sg.s0) / (sg.len || 1);
    const x = sg.a.x + (sg.b.x - sg.a.x) * t, I = sg.a.i + (sg.b.i - sg.a.i) * t;
    return { x: x * S, y: this.rowY(I), ang: Math.atan2(-(sg.b.i - sg.a.i) * ROW_PX, (sg.b.x - sg.a.x) * S) };
  }

  // Put a vehicle on a line at distance s, heading dir (+1 towards the line's end).
  addOnLine(kind, L, s, dir, speed, extra = {}) {
    const p = this.linePos(L, s);
    this.addGround(kind, p.x, p.y, { line: L, s, dir, speed, v: speed, body: p.ang + (dir > 0 ? 0 : Math.PI) + Math.PI / 2, ...extra });
  }

  blockedCut(L, s) { return L.cuts.find((c) => s >= c.s0 && s <= c.s1 && c.blocked()); }

  mult() { return Math.min(8, 1 + Math.floor(this.chain / 4)); }

  // ------------------------------------------------------------ setup

  newWorld() {
    this.terrain = new Terrain(Math.random() * 1000);
    this.biome = AREA_ORDER[0];
    this.terrain.setBiome(this.biome); // the first screen is already the first sector's area
    this.flyers = [];
    this.laterQ = [];
    this.rows = [];
    this.ground = [];
    this.air = [];
    this.pShots = [];
    this.eShots = [];
    this.rockets = [];
    this.bombs = [];
    this.parts = [];
    this.decals = [];
    this.pickups = [];
    this.popups = [];
    this.formations = new Map();
    this.fidSeq = 0;
    this.clouds = [];
    this.cloudT = rand(2, 6);
    this.bursts = [];
    this.fires = [];
    this.floods = [];
    this.damHint = false;
    this.powerLines = [];
    this.blackoutT = 0;
    this.burning = new Map();
    this.burnt = new Set();
    this.fireSpots = [];
    this.airfield = null;
    this.scrambles = [];
    this.drops = [];
    this.pMissiles = [];
    this.pRockets = [];
    this.avalanches = [];
    this.padT = 20;
    this.weather = { type: 'clear', next: rand(30, 50), wind: 0, windTarget: 0, level: 0, drops: [], lightT: 6, thunderT: 0, flash: 0 };
    this.nightLevel = 0;
    this.jamT = 0;
    this.flashT = 0;
    this.blastSeed = 0;
    this.scroll = 70;
    this.shake = 0;
    this.sector = 1;
    for (let y = H - ROW_PX; y > -ROW_PX * 2; y -= ROW_PX) this.addRow(y, false);
  }

  start() {
    this.newWorld();
    this.state = 'playing';
    this.attract = false;
    this.score = 0;
    this.lives = this.diff().lives;
    this.chain = 0;
    this.chainT = 0;
    this.lockWarn = false;
    this.lockBeepT = 0;
    this.nextLife = EXTRA_LIFE;
    this.sectorClock = 0;
    this.newHi = false;
    this.setSector(1);
    this.airT = 3;
    this.player = {
      x: W / 2, y: H - 110, vx: 0, vy: 0, alive: true, inv: 2.5, fireT: 0, bombT: 0, weapon: 1, respawnT: 0,
      charging: false, strikeD: 150, pendingStrike: 0, hp: 3, maxHp: 3, podSide: 1,
      shield: false, homingT: 0, homingCd: 0, droneT: 0, dx: W / 2 - 70, dy: H - 90, washT: 0, revealT: 0,
    };
    this.smartBombs = 1;
    this.upg = {};
    this.loadout = [...DEFAULT_LOADOUT];
    this.pods = false; // rocket pods fitted (from an RK pickup)
    this.gun = 'cannon'; // the active gun: 1 cannon, 2 rocket pods (middle click / gamepad RB swaps)
    this.wing = null;
    this.flares = [];
    this.flareT = 0;
    this.offer = null;
    this.stats = this.newStats();
    this.avalanches = [];
    this.groups = new Map();
    this.civHits = 0;
    this.buildings = new Map();
    this.strikeSel = 0;
    this.debrief = null;
    this.applyLoadout();
  }

  newStats() { return { shots: 0, hits: 0, kills: {}, sweeps: 0, time: 0, ops: 0, opsFailed: 0, lost: 0, score0: this.score }; }

  level(id) { return (this.upg && this.upg[id]) || 0; }

  ammoMax() { return AMMO_MAX + 3 * this.level('racks'); }
  blastMul() { return 1 + 0.15 * this.level('warheads'); }
  smartCap() { return 3 + this.level('bombbay'); }
  strikeRange() { return STRIKE_RANGE[settings.strikeRange] || STRIKE_RANGE.medium; }
  strikeMin() { return this.strikeRange().min; }
  // The resting aim distance: the tap distance until W / E move it.
  aimD() { const p = this.player; return clamp(p && p.aimD != null ? p.aimD : this.strikeMin(), 80, this.strikeMax()); }
  strikeMax() { return this.strikeRange().max * (this.level('sight') ? 1.3 : 1); }

  // A fresh run's strike weapons: the missile plus the starting loadout (pickups add more).
  applyLoadout() {
    this.ammo = {};
    for (const id of Object.keys(AMMO_START)) this.ammo[id] = this.loadout.includes(id) ? AMMO_START[id] + this.level('racks') : 0;
    this.rebuildSlots();
    const p = this.player;
    if (p) {
      p.maxHp = 3 + this.level('armour');
      p.hp = p.maxHp;
    }
  }

  // ------------------------------------------------------------ weapons from pickups, debrief

  // Every strike weapon has a fixed slot (keys 3-7); the ammo decides whether it can be used.
  rebuildSlots() {
    this.slots = [...STRIKES];
    if (!(this.strikeSel < this.slots.length)) this.strikeSel = 0;
  }

  // Pick up a strike weapon: it loads into its own slot, or tops up what's there. loadout lists the weapons
  // picked up this run (A pickups top those up).
  pickStrike(id, k) {
    const s = STRIKE_BY[id], add = AMMO_START[id] + this.level('racks');
    const msg = s.name + (this.ammo[id] > 0 ? ' +' + add : ' LOADED');
    if (!this.loadout.includes(id)) this.loadout.push(id);
    this.ammo[id] = Math.min(this.ammoMax(), (this.ammo[id] || 0) + add);
    this.strikeSel = this.slots.findIndex((q) => q.id === id);
    this.weaponFlash = 1.6;
    this.weaponTip = { t: 2.2, text: 'BEST VS ' + s.good };
    this.popups.push({ x: k.x, y: k.y - 20, text: msg, t: 0 });
  }

  // After the boss: a short debrief over the game (no screen to click through), and upgrades for a good sector.
  makeDebrief() {
    const st = this.stats;
    const acc = st.shots ? st.hits / st.shots : 0;
    const pts = (acc >= 0.3 ? 1 : 0) + (this.civHits === 0 ? 1 : 0) + (st.lost === 0 ? 1 : 0) + (st.opsFailed === 0 && st.ops > 0 ? 1 : 0);
    const medal = pts >= 4 ? 'GOLD' : pts === 3 ? 'SILVER' : pts === 2 ? 'BRONZE' : null;
    this.debrief = { acc, medal, got: [], st, civ: this.civHits };
    const picks = medal === 'GOLD' ? 2 : medal ? 1 : 0;
    const cards = picks ? this.dealCards() : null;
    this.offer = cards ? { left: picks, cards, hover: 0, t: 0 } : null;
  }

  // Three random upgrades the player hasn't maxed out yet (fewer if fewer are left).
  dealCards() {
    const open = shuffle(UPGRADES.filter((u) => this.level(u.id) < u.max));
    return open.length ? open.slice(0, 3) : null;
  }

  chooseUpgrade(i) {
    const o = this.offer, u = o && o.cards[i];
    if (!u) return;
    const lvl = this.level(u.id) + 1;
    this.upg[u.id] = lvl;
    this.debrief.got.push(u.name + (u.max > 1 ? ' ' + lvl : ''));
    this.applyUpgrade(u.id);
    this.sfx.bonus && this.sfx.bonus();
    o.left--;
    o.cards = o.left > 0 ? this.dealCards() : null;
    o.hover = 0;
    o.t = 0.6;
    if (!o.cards) this.offer = null;
  }

  // Immediate effects of a new upgrade level (most upgrades are read where they apply).
  applyUpgrade(id) {
    const p = this.player;
    if (id === 'armour' && p) { p.maxHp = 3 + this.level('armour'); p.hp = p.maxHp; }
    if (id === 'racks') for (const k of this.loadout) this.ammo[k] = Math.min(this.ammoMax(), this.ammo[k] + 1);
    if (id === 'wingman') this.spawnWing();
    if (id === 'bombbay') this.smartBombs = Math.max(this.smartBombs, 2);
  }

  // Where the upgrade cards sit under the debrief panel.
  cardRects() {
    const o = this.offer;
    if (!o) return [];
    const n = o.cards.length, cw = 300, ch = 124, gap = 20, x0 = (W - (n * cw + (n - 1) * gap)) / 2, y = this.debriefY() + 252;
    return o.cards.map((u, i) => ({ x: x0 + i * (cw + gap), y, w: cw, h: ch }));
  }

  debriefY() { return Math.round(H * 0.5) - (this.offer ? 180 : 40); }

  // Debrief input: pick a card with 1-3, a click, or LB/RB and A on a pad.
  updateOffer(dt) {
    const o = this.offer, inp = this.input;
    o.t += dt;
    const rects = this.cardRects();
    rects.forEach((r, i) => { if (inp.x >= r.x && inp.x <= r.x + r.w && inp.y >= r.y && inp.y <= r.y + r.h && !inp.padActive) o.hover = i; });
    if (inp.consumeKey('PadLB') || inp.consumeKey('ArrowLeft')) o.hover = (o.hover + rects.length - 1) % rects.length;
    if (inp.consumeKey('PadRB') || inp.consumeKey('ArrowRight')) o.hover = (o.hover + 1) % rects.length;
    if (o.t < 1.2) { inp.consumeClick(); return; } // ignore clicks left over from the fight
    for (let i = 0; i < rects.length; i++) if (inp.consumeKey('Digit' + (i + 1))) { this.chooseUpgrade(i); return; }
    if (inp.consumeKey('Enter') || inp.consumeKey('PadA')) { this.chooseUpgrade(o.hover); return; }
    if (inp.consumeClick()) {
      const i = rects.findIndex((r) => inp.x >= r.x && inp.x <= r.x + r.w && inp.y >= r.y && inp.y <= r.y + r.h);
      if (i >= 0) this.chooseUpgrade(i);
    }
  }

  drawDebrief(ctx) {
    const d = this.debrief;
    if (!d) return;
    const w = 560, x = (W - w) / 2, y = this.debriefY(), st = d.st;
    ctx.fillStyle = 'rgba(8,12,6,0.82)';
    ctx.fillRect(x, y, w, 236);
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, 234);
    text(ctx, 'SECTOR ' + this.sector + ' DEBRIEF', W / 2, y + 22, 20, '#ffd34d', 'center');
    const kills = Object.entries(st.kills).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => k.toUpperCase() + ' ' + n).join('  ');
    const rows = [
      ['TIME', Math.floor(st.time / 60) + ':' + String(Math.floor(st.time % 60)).padStart(2, '0')],
      ['ACCURACY', Math.round(d.acc * 100) + '%'],
      ['OPERATIONS', st.ops + ' DONE' + (st.opsFailed ? ', ' + st.opsFailed + ' FAILED' : '')],
      ['CIVILIAN DAMAGE', d.civ ? d.civ + ' BUILDINGS' : 'NONE'],
      ['KILLS', kills || '-'],
    ];
    rows.forEach(([k, v], i) => { text(ctx, k, x + 24, y + 54 + i * 20, 12, '#a9b79a'); text(ctx, v, x + 240, y + 54 + i * 20, 12, '#ffffff'); });
    if (d.medal) text(ctx, d.medal + ' MEDAL', x + 24, y + 166, 18, { GOLD: '#ffd34d', SILVER: '#d8dde4', BRONZE: '#d08a4a' }[d.medal]);
    d.got.forEach((g, i) => text(ctx, 'UPGRADE: ' + g, x + w - 24, y + 166 + i * 22, 14, '#9dff7a', 'right'));
    const o = this.offer;
    if (!o) {
      if (Math.floor(this.time * 2) % 2 === 0) text(ctx, 'CLICK OR PRESS ENTER TO CONTINUE', W / 2, y + 216, 12, '#a9b79a', 'center');
      return;
    }
    text(ctx, 'CHOOSE AN UPGRADE' + (o.left > 1 ? ' (' + o.left + ' PICKS)' : '') + ': CLICK OR PRESS 1-' + o.cards.length, W / 2, y + 216, 12, '#ffd34d', 'center');
    this.cardRects().forEach((r, i) => {
      const u = o.cards[i], lvl = this.level(u.id) + 1, hot = i === o.hover;
      ctx.fillStyle = hot ? 'rgba(30,40,18,0.94)' : 'rgba(8,12,6,0.86)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = hot ? '#ffd34d' : '#3a4a2c';
      ctx.lineWidth = hot ? 3 : 2;
      ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
      text(ctx, String(i + 1), r.x + 14, r.y + 20, 16, '#8a9a80');
      text(ctx, u.name, r.x + 40, r.y + 20, 16, hot ? '#ffd34d' : '#ffffff');
      text(ctx, u.max > 1 ? 'LEVEL ' + lvl + ' OF ' + u.max : 'ONE LEVEL', r.x + 40, r.y + 42, 8, '#a9b79a');
      wrapText(upgradeDesc(u, lvl), 23).slice(0, 4).forEach((ln, k) => text(ctx, ln, r.x + 14, r.y + 64 + k * 17, 12, '#c8d0c0'));
    });
  }

  startAttract() {
    this.start();
    this.attract = true;
    this.attractT = 0;
  }

  toTitle() {
    this.newWorld();
    this.state = 'title';
    this.attract = false;
    this.player = null;
    this.idleT = 0;
  }

  objective(id, k = 1) {
    if (this.phase !== 'mission') return;
    const o = this.objectives.find((x) => x.id === id);
    if (!o || o.have >= o.n) return;
    o.have = Math.min(o.n, o.have + k);
    if (o.have === o.n) this.popups.push({ x: W / 2, y: 110, text: o.label + ' COMPLETE', t: 0 });
  }

  objectiveActive(id) {
    return this.phase === 'mission' && this.objectives.some((o) => o.id === id && o.have < o.n);
  }

  // Sector flow: complete the objectives, beat the boss, then on to the next area.
  updateMission(dt) {
    if (this.attract) {
      if (this.sectorClock > SECTOR_TIME) this.setSector(this.sector + 1);
      return;
    }
    if (this.phase === 'mission') {
      this.missionT += dt;
      const opsObj = this.objectives.find((o) => o.id === 'ops');
      if (!this.op && opsObj && opsObj.have < opsObj.n && this.sectorClock >= this.opNext) this.startOp(pick(this.opChoices()));
      if (this.op) return;
      if (this.missionT > MISSION_LIMIT) {
        for (const o of this.objectives) o.have = o.n;
        this.popups.push({ x: W / 2, y: 110, text: 'COMMAND: PUSH ON TO THE TARGET', t: 0 });
      }
      const done = this.objectives.every((o) => o.have >= o.n);
      if (done && this.missionT < MIN_SECTOR && !this.toldDone) {
        this.toldDone = true;
        this.popups.push({ x: W / 2, y: 130, text: 'OBJECTIVES COMPLETE: KEEP CLEARING THE AREA', t: 0 });
      }
      if (done && this.missionT >= MIN_SECTOR) {
        this.phase = 'warning';
        this.phaseT = 3.5;
        this.banner = { text: 'WARNING: HEAVY ARMOUR', t: 3 };
        this.sfx.warn();
        // Out at sea, clear water ahead for the battleship.
        if (this.biome === 'ocean') this.terrain.openIslandGap();
      }
    } else if (this.phase === 'warning') {
      // The battleship steams in from ahead through the cleared water, once the islands have left the top half of the screen
      // (where it fights), so it never sails through one.
      const islandsShowing = this.biome === 'ocean' && this.rows.some((r) => r.y > -ROW_PX && r.y < H * 0.55 && r.info.biome === 'ocean' && r.info.tiles.some((t) => t !== 'water'));
      if ((this.phaseT -= dt) <= 0 && !islandsShowing) { this.phase = 'boss'; this.startBoss(); }
    } else if (this.phase === 'boss') {
      if (!this.boss) {
        this.terrain.closeIslandGap();
        this.phase = 'clear';
        this.phaseT = 12;
        this.makeDebrief();
        this.eShots.length = 0;
        this.rockets.length = 0;
        for (let k = 0; k < 8 && this.startPressed(); k++);
        for (const a of this.air) if (!a.dead) a.dead = true;
        this.air = this.air.filter((a) => !a.dead);
        this.banner = { text: 'SECTOR CLEAR', t: 3.5 };
        this.later(2.4, () => { this.sfx.sting('sector'); this.music && this.music.duck && this.music.duck(2); });
        this.addScore(5000 * this.sector, W / 2, H / 2 + 60, 'SECTOR BONUS');
        if (this.civHits === 0) this.addScore(3000, W / 2, H / 2 + 100, 'CLEAN RUN: NO CIVILIAN DAMAGE');
      }
    } else if (this.phase === 'clear') {
      if ((this.phaseT -= dt) <= 0) {
        this.debrief = null;
        this.setSector(this.sector + 1);
        this.stats = this.newStats();
      }
    }
  }

  // ------------------------------------------------------------ bosses

  startBoss() {
    const type = BOSS_FOR[this.biome] || 'crawler';
    const hpMul = Math.min(1.5, 0.75 + 0.15 * (this.sector - 1));
    const P = (dx, dy, hp, kind, armored, r = 22) => { hp = Math.max(2, Math.round(hp * hpMul)); return { dx, dy, hp, max: hp, kind, armored, r, fireT: rand(1, 2.5), turret: Math.PI / 2, burst: 0, burstT: 0 }; };
    let b;
    if (type === 'crawler') {
      b = { type, x: W / 2, y: -200, ty: 220, air: false, parts: [
        P(-39, -48, 6, 'cannon', true), P(39, -48, 6, 'cannon', true), P(-39, 30, 6, 'cannon', true), P(39, 30, 6, 'cannon', true),
        P(0, 66, 8, 'launcher', true)] };
    } else if (type === 'gunship') {
      b = { type, x: W / 2, y: -160, ty: 170, air: true, parts: [
        P(-62, 6, 20, 'pod', false, 20), P(62, 6, 20, 'pod', false, 20), P(0, 0, 60, 'core', false, 40)] };
    } else if (type === 'train') {
      // An armoured train on a loop of track laid across the snowfield. Cut the track to trap it.
      const R = Math.round(Math.min(165, H * 0.19)), A = 300;
      b = { type, x: W / 2, y: -300, air: false, R, A, cx: W / 2, cy: -R - 90, ty: Math.round(Math.min(H * 0.4, 380)), s: 0, dir: 1, v: 0, wait: 0, cuts: [], savedScroll: this.scroll, parts: [
        P(0, 0, 8, 'main', true), P(0, 0, 4, 'aa', false, 16), P(0, 0, 7, 'launcher', true), P(0, 0, 6, 'cannon', true), P(0, 0, 4, 'aa', false, 16)] };
      b.parts.forEach((q, k) => { q.car = k; });
      b.len = 4 * A + TAU * R;
      b.track = this.renderLoop(b);
      this.popups.push({ x: W / 2, y: 150, text: 'ARMOURED TRAIN: BOMB THE TRACK TO TRAP IT', t: 0 });
    } else if (type === 'carrier') {
      // A carrier steams up the coast, launching jets from two catapults. Close-in guns guard the deck.
      const seaX = (this.terrain.seaEdge(this.terrain.next) * S) / 2;
      b = { type, x: Math.max(150, Math.min(seaX, 260)), y: H + 260, ty: Math.round(H * 0.42), air: false, parts: [
        P(-34, -150, 7, 'catapult', true, 20), P(-34, -40, 7, 'catapult', true, 20), P(52, 10, 9, 'main', true, 26),
        P(-52, 170, 4, 'ciws', false, 14), P(52, -190, 4, 'ciws', false, 14), P(52, 150, 4, 'ciws', false, 14)] };
      this.popups.push({ x: W / 2, y: 150, text: 'CARRIER: WRECK THE CATAPULTS TO STOP THE JETS', t: 0 });
    } else if (type === 'fortress') {
      // Guns dug into both canyon walls. The blast doors only take damage while they're open.
      const dx = Math.round(W / 2 - 150);
      b = { type, x: W / 2, y: -260, cy: -260, ty: Math.round(H * 0.33), air: false, savedScroll: this.scroll, doorT: 4, open: false, parts: [
        P(-dx, -90, 6, 'cannon', true), P(-dx, 90, 6, 'cannon', true), P(dx, -90, 6, 'cannon', true), P(dx, 90, 6, 'cannon', true),
        P(-dx + 40, 0, 7, 'launcher', true), P(dx - 40, 0, 7, 'launcher', true),
        P(-dx + 70, 160, 8, 'door', false, 26), P(dx - 70, 160, 8, 'door', false, 26)] };
      this.popups.push({ x: W / 2, y: 150, text: 'FORTRESS: HIT THE BLAST DOORS WHILE THEY ARE OPEN', t: 0 });
    } else {
      // Out on the ocean the battleship steams in from ahead, through water cleared of islands; elsewhere it comes up from behind.
      const ocean = this.biome === 'ocean';
      const seaX = ocean ? W / 2 : (this.terrain.seaEdge(this.terrain.next) * S) / 2;
      b = { type, x: Math.max(130, seaX), y: ocean ? -260 : H + 200, ty: 300, air: false, parts: [
        P(0, -84, 6, 'main', true), P(0, -50, 6, 'main', true), P(0, 90, 6, 'main', true),
        P(-26, 0, 4, 'aa', false, 14), P(26, 0, 4, 'aa', false, 14), P(-26, 40, 4, 'aa', false, 14), P(26, 40, 4, 'aa', false, 14)] };
    }
    b.t = 0;
    b.flash = 0;
    b.maxHp = b.parts.reduce((s, p) => s + p.hp, 0);
    this.boss = b;
  }

  drawCarrier(ctx, b) {
    const x = Math.round(b.x), y = Math.round(b.y), hw = 78, hh = 250;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(x - hw + 10, y - hh + 12, hw * 2, hh * 2);
    // hull with a pointed bow
    ctx.fillStyle = '#5a6068';
    ctx.beginPath();
    ctx.moveTo(x - hw, y + hh); ctx.lineTo(x - hw, y - hh + 60); ctx.lineTo(x - 30, y - hh); ctx.lineTo(x + 30, y - hh); ctx.lineTo(x + hw, y - hh + 60); ctx.lineTo(x + hw, y + hh);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#3f444b';
    ctx.fillRect(x - hw + 8, y - hh + 60, hw * 2 - 16, hh * 2 - 70);
    // deck markings
    ctx.fillStyle = '#e8e4d0';
    for (let k = 0; k < 14; k++) ctx.fillRect(x - 3, y - hh + 80 + k * 30, 6, 14);
    ctx.strokeStyle = '#d8c060';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - hw + 12, y + 40); ctx.lineTo(x + 20, y - hh + 70); ctx.stroke();
    // island
    ctx.fillStyle = '#6c737b';
    ctx.fillRect(x + 36, y - 40, 34, 100);
    ctx.fillStyle = '#2a2e33';
    ctx.fillRect(x + 40, y - 30, 26, 8);
    if (this.launches) for (const l of this.launches) drawSprite(ctx, SPR.jet, l.x, l.y, 0, {});
  }

  drawFortress(ctx, b) {
    // Rock bastions on both walls with gun pits and blast doors.
    const y = Math.round(b.y);
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? 0 : W - 230;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(x0 + (side < 0 ? 12 : -12), y - 230, 230, 460);
      ctx.fillStyle = '#6a5446';
      ctx.fillRect(x0, y - 240, 230, 460);
      ctx.fillStyle = '#7d6555';
      for (let k = 0; k < 9; k++) ctx.fillRect(x0 + (side < 0 ? 200 : 0), y - 240 + k * 52, 30, 30);
      ctx.fillStyle = '#4e3e34';
      for (let k = 0; k < 6; k++) ctx.fillRect(x0 + 20 + (k % 3) * 64, y - 200 + Math.floor(k / 3) * 300, 40, 12);
    }
  }

  bossPartPos(part) {
    const b = this.boss;
    if (b.type === 'train') return this.loopPos(b, b.s - part.car * TRAIN_GAP);
    return { x: b.x + part.dx, y: b.y + part.dy };
  }

  // A point on the train boss's loop of track (a stadium shape), by distance along it.
  loopPos(b, s) {
    const A = b.A, R = b.R;
    s = ((s % b.len) + b.len) % b.len;
    if (s < 2 * A) return { x: b.cx - A + s, y: b.cy - R, ang: 0 };
    s -= 2 * A;
    if (s < Math.PI * R) { const t = -Math.PI / 2 + s / R; return { x: b.cx + A + Math.cos(t) * R, y: b.cy + Math.sin(t) * R, ang: t + Math.PI / 2 }; }
    s -= Math.PI * R;
    if (s < 2 * A) return { x: b.cx + A - s, y: b.cy + R, ang: Math.PI };
    s -= 2 * A;
    const t = Math.PI / 2 + s / R;
    return { x: b.cx - A + Math.cos(t) * R, y: b.cy + Math.sin(t) * R, ang: t + Math.PI / 2 };
  }

  // Is position c on the stretch of loop from lo forwards to hi?
  arcHas(b, lo, hi, c) {
    const L = b.len, span = (((hi - lo) % L) + L) % L, d = (((c - lo) % L) + L) % L;
    return d <= span;
  }

  renderLoop(b) {
    const pad = 24, cw = 2 * b.A + 2 * b.R + pad * 2, ch = 2 * b.R + pad * 2;
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    const tmp = { A: b.A, R: b.R, len: b.len, cx: cw / 2, cy: ch / 2 };
    for (let s = 0; s < b.len; s += 3) {
      const q = this.loopPos(tmp, s);
      ctx.fillStyle = hash01(s, 3) < 0.5 ? '#6e665c' : '#5d564e';
      ctx.fillRect(Math.round((q.x - 16) / 3) * 3, Math.round((q.y - 16) / 3) * 3, 33, 33);
    }
    for (let s = 0; s < b.len; s += 12) {
      const q = this.loopPos(tmp, s), nx = -Math.sin(q.ang), ny = Math.cos(q.ang);
      ctx.strokeStyle = '#4e3a28';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(q.x - nx * 13, q.y - ny * 13);
      ctx.lineTo(q.x + nx * 13, q.y + ny * 13);
      ctx.stroke();
    }
    for (let s = 0; s < b.len; s += 2) {
      const q = this.loopPos(tmp, s), nx = -Math.sin(q.ang), ny = Math.cos(q.ang);
      for (const o of [-8, 8]) {
        ctx.fillStyle = '#2e2a26';
        ctx.fillRect(Math.round(q.x + nx * o), Math.round(q.y + ny * o) + 1, 3, 3);
        ctx.fillStyle = '#c4c8ce';
        ctx.fillRect(Math.round(q.x + nx * o), Math.round(q.y + ny * o), 3, 3);
      }
    }
    b.trackPad = pad;
    return c;
  }

  // Bomb the loop: the train can't pass a cut, so it shuttles back and forth between them.
  cutLoop(x, y) {
    const b = this.boss;
    let best = null, bd = 34;
    for (let s = 0; s < b.len; s += 6) {
      const q = this.loopPos(b, s), d = Math.hypot(q.x - x, q.y - y);
      if (d < bd) { bd = d; best = s; }
    }
    if (best == null) return;
    const n = b.parts.length;
    if (this.arcHas(b, b.s - (n - 1) * TRAIN_GAP - 40, b.s + 40, best)) return;
    const gap = (a, c) => { const d = Math.abs(a - c) % b.len; return Math.min(d, b.len - d); };
    if (b.cuts.some((c) => gap(c, best) < 60)) return;
    b.cuts.push(best);
    this.kill(400, x, y - 24, 'TRACK CUT');
    if (b.cuts.length === 2) this.popups.push({ x: W / 2, y: 150, text: 'TRAIN TRAPPED!', t: 0 });
  }

  coreExposed() {
    return this.boss.parts.every((p) => p.kind === 'core' || p.hp <= 0 || !p.armored);
  }

  // Damage a boss part. Armoured parts only take strike damage; the armoured core waits until its guns are gone.
  hitBossPart(part, dmg, fromStrike) {
    const b = this.boss;
    if (!b || part.hp <= 0 || b.dying) return false;
    if (part.armored && !fromStrike) return false;
    if (part.kind === 'door' && !b.open) {
      const pp = this.bossPartPos(part);
      if (!b.doorTold || this.time - b.doorTold > 1.5) { b.doorTold = this.time; this.popups.push({ x: pp.x, y: pp.y - 30, text: 'DOORS SHUT: WAIT FOR THEM TO OPEN', t: 0 }); }
      return false;
    }
    if (part.kind === 'core' && part.armored && !this.coreExposed()) {
      const pp = this.bossPartPos(part);
      this.popups.push({ x: pp.x, y: pp.y - 30, text: 'ARMOURED', t: 0 });
      return false;
    }
    part.hp -= dmg;
    part.flash = 0.1;
    // Phase two: at half strength the boss gets angry, fires faster and starts burning.
    const left = b.parts.reduce((s, q) => s + Math.max(0, q.hp), 0);
    if (!b.enraged && left > 0 && left <= b.maxHp * 0.5) {
      b.enraged = true;
      b.rageT = 3;
      this.banner = { text: 'IT\'S ANGRY!', t: 2 };
      this.sfx.warn();
      this.shake = Math.max(this.shake, 10);
    }
    const pp = this.bossPartPos(part);
    if (part.hp <= 0) {
      this.explode(pp.x, pp.y, 1.6, { debris: true });
      this.sfx.at(pp.x, pp.y).boom(true);
      this.kill(800, pp.x, pp.y - 20);
      // Once every weapon (and core, if it has one) is gone, the whole machine goes up.
      if (b.parts.every((q) => q.hp <= 0) || part.kind === 'core') {
        b.dying = 4;
        b.dieT = 0;
        // The fight is won: enemy fire and any remaining enemies go, and nothing can hurt the gunship while the boss goes up.
        for (const r of this.rockets) this.explode(r.x, r.y, 0.5);
        this.clearEnemies();
        this.banner = { text: 'TARGET DESTROYED', t: 2.5 };
        this.kill(5000, b.x, b.y - 40, 'BOSS');
      }
    } else this.sfx.at(pp.x).hit();
    return true;
  }

  updateBoss(dt) {
    if (this.launches) { for (const l of this.launches) { l.vy -= 600 * dt; l.y += l.vy * dt; } this.launches = this.launches.filter((l) => l.y > -80); }
    const b = this.boss;
    if (!b) return;
    b.t += dt;
    const p = this.player;
    const alive = p && p.alive && this.state === 'playing';
    if (b.dying !== undefined) {
      b.dying -= dt;
      b.dieT += dt;
      // A chain of blasts walks across the hull, faster and faster...
      const pace = 8 + b.dieT * 10;
      if (Math.random() < dt * pace) {
        const part = pick(b.parts), pp = part ? this.bossPartPos(part) : b;
        this.explode(pp.x + rand(-40, 40), pp.y + rand(-40, 40), rand(1, 2.2), { debris: true });
        this.shake = Math.max(this.shake, 4 + b.dieT * 2);
      }
      if (Math.random() < dt * 6) this.sfx.at(b.x).boom(true);
      if (b.dying <= 0) {
        // ...then one huge blast, a white flash, falling wreckage and a shower of points.
        if (b.type === 'train' || b.type === 'fortress') this.scroll = b.savedScroll;
        this.explode(b.x, b.y, 4, { debris: true, heavy: true });
        for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; this.explode(b.x + Math.cos(a) * 110, b.y + Math.sin(a) * 90, 1.8, { debris: true }); }
        for (let k = 0; k < 40; k++) this.parts.push({ type: 'debris', x: b.x, y: b.y, vx: rand(-260, 260), vy: rand(-260, 260), z: 0, vz: rand(300, 600), life: rand(1.2, 2), t: 0, size: S * (Math.random() < 0.4 ? 2 : 1), col: pick(['#3d3a36', '#6a645c', '#2b2723', '#8a9099']), burning: Math.random() < 0.5 });
        this.parts.push({ type: 'shock', x: b.x, y: b.y, life: 0.8, t: 0, r: 420 });
        this.flashT = 0.45;
        this.shake = Math.max(this.shake, 20);
        if (!b.air) this.paintBlast(b.x, b.y, 22);
        this.sfx.at(b.x, b.y).blast('buster');
        this.sfx.sting('boss');
        this.music && this.music.duck && this.music.duck(2.2);
        this.boss = null;
      }
      return;
    }
    if (b.type === 'crawler') {
      b.y += (b.ty - b.y) * Math.min(1, dt * 0.6);
      b.sway = (b.sway || 0) + dt * (b.enraged ? 0.6 : 0.35);
      b.x = W / 2 + Math.sin(b.sway) * 280;
      if ((b.trackT = (b.trackT || 0) - dt) <= 0) { b.trackT = 0.25; this.paintBlast(b.x - 54, b.y + 60, 4); this.paintBlast(b.x + 54, b.y + 60, 4); }
    } else if (b.type === 'train') {
      // The track scrolls in with the ground, then the world stops while you fight.
      b.cy += this.scroll * dt;
      if (b.cy >= b.ty - (this.scroll * this.scroll) / 120) this.scroll = Math.max(0, this.scroll - 60 * dt);
      const n = b.parts.length;
      if (b.wait > 0) {
        b.wait -= dt;
        if (b.wait <= 0) b.dir *= -1;
      } else {
        b.v = Math.min(b.enraged ? 140 : 95, b.v + 40 * dt);
        const ds = b.v * dt * b.dir, head = b.s + 36, tail = b.s - (n - 1) * TRAIN_GAP - 36;
        const blocked = b.cuts.some((c) => (b.dir > 0 ? this.arcHas(b, head, head + ds, c) : this.arcHas(b, tail + ds, tail, c)));
        if (blocked) { b.v = 0; b.wait = 1.1; }
        else b.s += ds;
      }
      const lp = this.loopPos(b, b.s);
      b.x = lp.x;
      b.y = lp.y;
      if ((b.smokeT = (b.smokeT || 0) - dt) <= 0) {
        b.smokeT = 0.08;
        this.parts.push({ type: 'smoke', x: lp.x, y: lp.y, vx: rand(-8, 8), vy: rand(-30, -15), life: 1.4, t: 0, size: rand(8, 12) });
      }
    } else if (b.type === 'fortress') {
      b.y += this.scroll * dt;
      if (b.y >= b.ty - (this.scroll * this.scroll) / 120) this.scroll = Math.max(0, this.scroll - 60 * dt);
      if ((b.doorT -= dt) <= 0) {
        b.open = !b.open;
        b.doorT = b.open ? 3.2 : (b.enraged ? 3 : 4.5);
        if (b.open && alive) {
          // The doors roll open and a vehicle charges out.
          for (const part of b.parts) if (part.kind === 'door' && part.hp > 0) {
            const pp = this.bossPartPos(part);
            this.addGround(Math.random() < 0.5 ? 'jeep' : 'tank', pp.x, pp.y + 30, { vx: pp.x < W / 2 ? 30 : -30, vy: 35, body: Math.PI });
          }
          this.sfx.thump && this.sfx.thump();
        }
      }
    } else if (b.type === 'carrier') {
      b.y += (b.ty - b.y) * Math.min(1, dt * 0.35);
      b.x += Math.sin(b.t * 0.3) * 8 * dt;
      if ((b.wakeT = (b.wakeT || 0) - dt) <= 0) {
        b.wakeT = 0.05;
        for (const side of [-1, 1]) this.parts.push({ type: 'foam', x: b.x + side * rand(40, 70), y: b.y + 250 + rand(-6, 6), vx: side * rand(20, 40), vy: rand(20, 40), life: rand(0.8, 1.4), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
      }
    } else if (b.type === 'gunship') {
      // The sweep starts from the middle where it entered, and it eases towards its path rather than snapping.
      b.ph = (b.ph || 0) + (b.t > 2 ? dt * (b.enraged ? 1.4 : 1) : 0);
      const tx = W / 2 + Math.sin(b.ph * 0.45) * 400, ty = b.ty + Math.sin(b.ph * 0.9) * 70;
      const k = Math.min(1, dt * (b.t < 2 ? 1.2 : 3));
      b.x += (tx - b.x) * k;
      b.y += (ty - b.y) * k;
      if ((b.ringT = (b.ringT ?? 5) - dt) <= 0 && alive) {
        b.ringT = 5 / this.pace();
        for (let k = 0; k < 14; k++) this.shot(b.x, b.y, (k / 14) * TAU + b.t, 170);
      }
      if ((b.callT = (b.callT ?? 8) - dt) <= 0) { b.callT = 9; this.spawnAir('dive'); }
    } else {
      b.y += (b.ty - b.y) * Math.min(1, dt * 0.4);
      b.y = Math.max(160, b.y + Math.sin(b.t * 0.5) * 0.4);
      if (b.type === 'dreadnought') {
        // Out at sea it steams slowly from side to side, leaving a wake.
        b.sway = (b.sway || 0) + dt * (b.enraged ? 0.32 : 0.2);
        b.x += (W / 2 + Math.sin(b.sway) * 300 - b.x) * Math.min(1, dt * 0.5);
        if ((b.wakeT = (b.wakeT || 0) - dt) <= 0) {
          b.wakeT = 0.05;
          for (const side of [-1, 1]) this.parts.push({ type: 'foam', x: b.x + side * rand(20, 40), y: b.y + 140 + rand(-6, 6), vx: side * rand(20, 40), vy: rand(20, 40), life: rand(0.8, 1.4), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
        }
      }
    }
    if (b.enraged) {
      // Burning and smoking, with an extra attack: a ring of shells (or a rocket volley from the gunship).
      if (Math.random() < dt * 14) {
        const q = b.parts[Math.floor(Math.random() * b.parts.length)], pp = this.bossPartPos(q);
        this.parts.push({ type: 'smoke', x: pp.x + rand(-10, 10), y: pp.y, vx: rand(-10, 10), vy: rand(-50, -20), life: 1.4, t: 0, size: rand(10, 16) });
        this.parts.push({ type: 'spark', x: pp.x + rand(-10, 10), y: pp.y, vx: rand(-20, 20), vy: rand(-80, -30), life: 0.4, t: 0, size: S * 2, col: pick(FIRE) });
      }
      if (alive && (b.rageT -= dt) <= 0) {
        b.rageT = 6 / this.pace();
        if (b.type === 'gunship') for (let k = -1; k <= 1; k++) this.rockets.push({ x: b.x, y: b.y + 30, a: Math.atan2(p.y - b.y, p.x - b.x) + k * 0.35, speed: 140, life: 5, smokeT: 0 });
        else for (let k = 0; k < 12; k++) this.shot(b.x, b.y, (k / 12) * TAU + b.t * 0.7, 180);
      }
    }
    for (const part of b.parts) {
      part.flash = Math.max(0, (part.flash || 0) - dt);
      if (part.hp <= 0 || !alive || part.kind === 'core') continue;
      const pp = this.bossPartPos(part);
      const aim = Math.atan2(p.y - pp.y, p.x - pp.x);
      part.turret = turnTo(part.turret, aim, 2 * dt);
      if (part.burst > 0 && (part.burstT -= dt) <= 0) {
        part.burst--;
        part.burstT = 0.1;
        this.shot(pp.x + Math.cos(part.turret) * 24, pp.y + Math.sin(part.turret) * 24, part.turret + rand(-0.08, 0.08), 300);
      }
      if ((part.fireT -= dt) > 0) continue;
      const pace = this.pace() * (b.enraged ? 1.6 : 1);
      if (part.kind === 'cannon') {
        for (let k = -1; k <= 1; k++) this.shot(pp.x, pp.y, part.turret + k * 0.18, 220);
        part.fireT = 2.2 / pace;
      } else if (part.kind === 'launcher') {
        this.fireRocket({ x: pp.x, y: pp.y, a: aim, speed: 120, life: 5.5, smokeT: 0 });
        this.sfx.at(pp.x).rocket();
        part.fireT = 4 / pace;
      } else if (part.kind === 'pod' || part.kind === 'aa') {
        part.burst = part.kind === 'pod' ? 5 : 3;
        part.burstT = 0;
        part.fireT = (part.kind === 'pod' ? 2 : 2.6) / pace;
      } else if (part.kind === 'catapult') {
        // Launch: a jet races off the deck, then dives back in from the top a moment later.
        (this.launches || (this.launches = [])).push({ x: pp.x, y: pp.y + 40, vy: -120, t: 0 });
        this.scrambles.push({ t: 1.6, x: clamp(p.x + rand(-160, 160), 80, W - 80) });
        this.sfx.at(pp.x).whoosh ? this.sfx.at(pp.x).whoosh() : this.sfx.at(pp.x).rocket();
        part.fireT = 6 / pace;
      } else if (part.kind === 'ciws') {
        part.burst = 6;
        part.burstT = 0;
        part.fireT = 2.2 / pace;
      } else if (part.kind === 'door') {
        if (b.open) { for (let k = -2; k <= 2; k++) this.shot(pp.x, pp.y, aim + k * 0.2, 200); }
        part.fireT = 1.4 / pace;
      } else if (part.kind === 'main') {
        const d = Math.hypot(p.x - pp.x, p.y - pp.y);
        this.eShots.push({ flak: true, x: pp.x, y: pp.y, vx: (p.x - pp.x) / d * 380, vy: (p.y - pp.y) / d * 380, tx: p.x, ty: p.y, t: 0, dur: d / 380 });
        this.sfx.at(pp.x).thump();
        part.fireT = 3 / pace;
      }
    }
  }

  drawBoss(ctx) {
    const b = this.boss;
    if (!b) return;
    if (b.type === 'gunship') {
      drawSprite(ctx, SPR.enemyHeli, b.x + SHADOW.x * 1.6, b.y + SHADOW.y * 1.6, Math.PI, { shadow: true, scale: 3 });
      drawSprite(ctx, SPR.enemyHeli, b.x, b.y, Math.PI, { scale: 3.2 });
      this.drawBlades(ctx, b.x, b.y + 26, 120, this.time * 20);
    } else if (b.type === 'train') {
      ctx.drawImage(b.track, b.cx - b.A - b.R - b.trackPad, b.cy - b.R - b.trackPad);
      for (const c of b.cuts) {
        const q = this.loopPos(b, c);
        ctx.fillStyle = '#3b3028';
        ctx.fillRect(q.x - 18, q.y - 18, 36, 36);
        ctx.fillStyle = '#1f1a16';
        ctx.fillRect(q.x - 12, q.y - 12, 24, 24);
      }
      for (let k = b.parts.length - 1; k >= 0; k--) {
        const q = this.loopPos(b, b.s - k * TRAIN_GAP);
        const spr = k === 0 ? SPR.loco : k === 2 ? SPR.boxcar : SPR.flatcar;
        drawSprite(ctx, spr, q.x, q.y, q.ang + Math.PI / 2, { scale: 1.15 });
        // armour plate skirts
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.ang);
        ctx.fillStyle = '#3d4246';
        ctx.fillRect(-30, -18, 60, 4);
        ctx.fillRect(-30, 14, 60, 4);
        ctx.restore();
      }
    } else if (b.type === 'carrier') {
      this.drawCarrier(ctx, b);
    } else if (b.type === 'fortress') {
      this.drawFortress(ctx, b);
    } else {
      drawSprite(ctx, b.type === 'crawler' ? SPR.crawler : SPR.dreadnought, b.x, b.y, 0);
    }
    for (const part of b.parts) {
      const pp = this.bossPartPos(part);
      const flash = part.flash > 0;
      if (part.hp <= 0) {
        ctx.fillStyle = '#1e1b18';
        ctx.fillRect(pp.x - 12, pp.y - 12, 24, 24);
        continue;
      }
      const rot = part.turret + Math.PI / 2;
      if (part.kind === 'cannon') drawSprite(ctx, SPR.tankTurret, pp.x, pp.y, rot, { flash, scale: 1.3 });
      else if (part.kind === 'main') drawSprite(ctx, SPR.tankTurret, pp.x, pp.y, rot, { flash, scale: 1.5 });
      else if (part.kind === 'launcher') drawSprite(ctx, SPR.sam, pp.x, pp.y, 0, { flash, scale: 0.9 });
      else if (part.kind === 'pod' || part.kind === 'aa' || part.kind === 'ciws') drawSprite(ctx, SPR.flakGun, pp.x, pp.y, rot, { flash, scale: part.kind === 'ciws' ? 1 : 1.2 });
      else if (part.kind === 'catapult') {
        ctx.fillStyle = flash ? '#ffffff' : '#2f3236';
        ctx.fillRect(pp.x - 5, pp.y - 70, 10, 110);
        drawSprite(ctx, SPR.jet, pp.x, pp.y + 20, 0, { flash, scale: 0.9 });
      } else if (part.kind === 'door') {
        const o = b.open ? 1 : 0;
        ctx.fillStyle = '#1a1612';
        ctx.fillRect(pp.x - 26, pp.y - 20, 52, 40);
        ctx.fillStyle = flash ? '#ffffff' : '#6a6e72';
        ctx.fillRect(pp.x - 26, pp.y - 20, 26 - o * 20, 40);
        ctx.fillRect(pp.x + o * 20, pp.y - 20, 26 - o * 20, 40);
        ctx.fillStyle = b.open ? '#ff4d3a' : '#ffd34d';
        ctx.fillRect(pp.x - 3, pp.y - 28, 6, 5);
      }
      else if (part.kind === 'core') {
        const open = !part.armored || this.coreExposed();
        ctx.fillStyle = flash ? '#ffffff' : open ? 'rgba(255,' + Math.round(80 + 80 * Math.sin(this.time * 8)) + ',40,0.9)' : 'rgba(60,60,60,0.0)';
        ctx.fillRect(pp.x - 10, pp.y - 10, 20, 20);
      }
    }
  }

  isNight() { return false; } // night sectors dropped (the searchlight code stays in case they come back)

  setSector(n) {
    this.sector = n;
    this.sectorClock = 0;
    this.biome = AREA_ORDER[(n - 1) % AREA_ORDER.length];
    this.terrain.setBiome(this.biome);
    this.terrain.closeIslandGap();
    this.terrain.allowAirfield = !this.attract && n >= UNLOCK.airfield;
    this.banner = { text: 'SECTOR ' + n + ' ' + BIOME_NAMES[this.biome] + (this.isNight() ? ' - NIGHT' : ''), t: 3 };
    this.boss = null;
    this.civHits = 0;
    this.phase = 'mission';
    this.missionT = 0;
    this.toldDone = false;
    const ids = Object.keys(OBJECTIVES).filter((k) => (!OBJECTIVES[k].biomes || OBJECTIVES[k].biomes.includes(this.biome)) && !(OBJECTIVES[k].not || []).includes(this.biome) && (k !== 'radar' || n >= UNLOCK.radar));
    const chosen = [];
    while (chosen.length < 1 && ids.length) chosen.push(ids.splice(Math.floor(Math.random() * ids.length), 1)[0]);
    this.objectives = [{ id: 'ops', label: 'OPERATIONS', n: 2, have: 0 }, ...chosen.map((id) => ({ id, label: OBJECTIVES[id].label, n: Math.max(1, Math.round(OBJECTIVES[id].n * Math.min(1, 0.5 + 0.17 * n))), have: 0 }))];
    this.op = null;
    this.opNext = OP_FIRST;
    this.resumeScroll = 0;
    this.lastOp = null;
    if (this.weather) this.weather.next = Math.min(this.weather.next, 3);
    this.scroll = Math.min(95, 60 + n * 4);
    // Upgrades that refresh each sector.
    if (this.player && !this.attract) {
      if (this.level('racks')) for (const id of this.loadout) this.ammo[id] = Math.max(this.ammo[id], 1);
      if (this.level('bombbay')) this.smartBombs = Math.max(this.smartBombs, 2);
      if (this.level('wingman') && !this.wing) this.spawnWing();
    }
  }

  // ------------------------------------------------------------ wingman, door gunners, flares (upgrades)

  spawnWing() {
    const p = this.player;
    if (!p || this.wing) return;
    this.wing = { x: p.x + 90, y: H + 40, hp: 4, maxHp: 4, fireT: 0, aim: -Math.PI / 2, flash: 0, vx: 0 };
    this.popups.push({ x: p.x + 90, y: H - 120, text: 'WINGMAN JOINING', t: 0 });
  }

  // Pick the best target for a friendly gun at (x, y): rockets, then aircraft, then soft ground targets.
  friendlyTarget(x, y, range, ok = () => true) {
    let tgt = null, bd = Infinity;
    const consider = (o, bias) => {
      if (!ok(o)) return;
      const dd = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (dd < range * range && dd + bias < bd) { bd = dd + bias; tgt = o; }
    };
    for (const r of this.rockets) consider(r, 0);
    for (const a of this.air) if (a.active !== false && !a.dead && a.y > 0) consider(a, 1e6);
    for (const g of this.ground) if (GROUND[g.kind].soft && !GROUND[g.kind].friendly && !g.dead && !g.gone && g.y > 0 && !this.hidden(g)) consider(g, 2e6);
    return tgt;
  }

  friendlyShot(x, y, tgt, speed = 900, spread = 0.05) {
    const lead = Math.hypot(tgt.x - x, tgt.y - y) / speed;
    const a = Math.atan2(tgt.y + (tgt.vy || 0) * lead - y, tgt.x + (tgt.vx || 0) * lead - x) + rand(-spread, spread);
    this.pShots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, drone: true });
    return a;
  }

  updateWing(dt) {
    const w = this.wing, p = this.player;
    if (!w) return;
    w.flash = Math.max(0, w.flash - dt);
    const tx = clamp((p && p.alive ? p.x : W / 2) + (p && p.x > W - 160 ? -100 : 100), 40, W - 40);
    const ty = clamp((p && p.alive ? p.y : H - 110) + 36, 90, H - 30);
    const ox = w.x;
    w.x += (tx - w.x) * Math.min(1, 2.5 * dt);
    w.y += (ty - w.y) * Math.min(1, 2.5 * dt);
    w.vx = (w.x - ox) / dt;
    if (this.state !== 'playing') return;
    const tgt = this.friendlyTarget(w.x, w.y, 620, (o) => o.y < w.y + 40);
    if (tgt) {
      w.aim = turnTo(w.aim, Math.atan2(tgt.y - w.y, tgt.x - w.x), 6 * dt);
      if ((w.fireT -= dt) <= 0) { w.fireT = 0.16; this.friendlyShot(w.x + rand(-6, 6), w.y - 16, tgt, 950, 0.06); }
    }
  }

  hurtWing() {
    const w = this.wing;
    w.hp--;
    w.flash = 0.12;
    this.sfx.at(w.x).hit();
    if (w.hp > 0) return;
    this.explode(w.x, w.y, 2);
    this.sfx.at(w.x).boom(true);
    this.popups.push({ x: w.x, y: w.y - 40, text: 'WINGMAN DOWN: BACK NEXT SECTOR', t: 0 });
    this.wing = null;
  }

  // Door gunners: side guns (level 1) and a tail gun (level 2) fire on their own at targets off the nose.
  updateGunners(dt, p) {
    const lvl = this.level('gunners');
    if (!lvl) return;
    if ((p.gunnerT = (p.gunnerT || 0) - dt) > 0) return;
    p.gunnerT = 0.24;
    // The doors and tail turn with the gunship: f is its facing, (rx, ry) its right-hand side.
    const h = p.head ?? -Math.PI / 2, fx = Math.cos(h), fy = Math.sin(h), rx = -fy, ry = fx;
    for (const side of [-1, 1]) {
      const sx = p.x + rx * side * 14, sy = p.y + ry * side * 14;
      const t = this.friendlyTarget(sx, sy, 360, (o) => ((o.x - p.x) * rx + (o.y - p.y) * ry) * side > 50 && Math.abs((o.x - p.x) * fx + (o.y - p.y) * fy) < 260);
      if (t) this.friendlyShot(sx, sy + 2, t, 900, 0.08);
    }
    if (lvl >= 2) {
      const t = this.friendlyTarget(p.x - fx * 20, p.y - fy * 20, 360, (o) => (o.x - p.x) * fx + (o.y - p.y) * fy < -30);
      if (t) this.friendlyShot(p.x - fx * 22, p.y - fy * 22, t, 900, 0.08);
    }
  }

  // Flares: when a homing missile closes in, flares pop out and the missile chases them instead.
  updateFlares(dt) {
    for (const f of this.flares) {
      f.t += dt;
      f.x += f.vx * dt; f.y += (f.vy + this.scroll) * dt;
      f.vx *= 1 - 1.5 * dt; f.vy *= 1 - 1.5 * dt;
      if (Math.random() < dt * 30) this.parts.push({ type: 'smoke', x: f.x, y: f.y, vx: 0, vy: 0, life: 0.5, t: 0, size: 4, light: true });
      if (f.t > f.life) f.dead = true;
    }
    this.flares = this.flares.filter((f) => !f.dead);
    const lvl = this.level('flares'), p = this.player;
    if (!lvl || !p || !p.alive || this.state !== 'playing') return;
    if ((this.flareT -= dt) > 0) return;
    const threats = this.rockets.filter((r) => !r.decoy && near(r, p, 260) && Math.abs(angDiff(r.a, Math.atan2(p.y - r.y, p.x - r.x))) < 0.8);
    if (!threats.length) return;
    this.flareT = lvl >= 2 ? 12 : 20;
    const burst = [];
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 2 + (k - 2.5) * 0.45;
      const f = { x: p.x, y: p.y + 10, vx: Math.cos(a) * rand(140, 220), vy: Math.sin(a) * rand(60, 140), t: 0, life: 2.4 };
      burst.push(f);
      this.flares.push(f);
    }
    threats.forEach((r, i) => { r.decoy = burst[i % burst.length]; });
    this.popups.push({ x: p.x, y: p.y - 50, text: 'FLARES!', t: 0 });
    this.sfx.whoosh();
  }

  devOp(type) {
    if (this.op) { this.scroll = this.op.saved; this.op = null; }
    // A fresh op from the dev panel clears the last one's units so they don't pile up.
    for (const g of this.ground) if (g.op && g.kind !== 'pad') g.gone = true;
    this.phase = 'mission';
    this.startOp(type);
  }

  devSpawn(kind) {
    if (this.state !== 'playing') return;
    if (kind === 'boss') { this.phase = 'boss'; this.startBoss(); return; }
    if (kind.startsWith('op-')) { this.devOp(kind.slice(3)); return; }
    if (this.devField(kind)) return;
    if (kind === 'dreadnought' || (kind === 'boss' && this.biome === 'ocean')) this.terrain.openIslandGap();
    if (kind === 'carrier' || kind === 'fortress' || kind === 'dreadnought') { const keep = this.biome; this.biome = kind === 'carrier' ? 'coast' : kind === 'dreadnought' ? 'ocean' : 'canyon'; this.phase = 'boss'; this.startBoss(); this.biome = keep; return; }
    if (kind === 'avalanche') { this.avalancheCd = 0; this.startAvalanche(W / 2, 200); return; }
    if (kind === 'trainboss') { const keep = this.biome; this.biome = 'snow'; this.phase = 'boss'; this.startBoss(); this.biome = keep; return; }
    if (kind === 'airfield') { this.terrain.planAirfield(this.terrain.next + 2); return; }
    if (kind === 'lander') { this.addGround('lander', -40, 300, { vx: 60, vy: 0, body: Math.PI / 2, cargo: 'tanks' }); return; }
    if (kind === 'drums') { for (let k = 0; k < 3; k++) this.addGround('drum', 600 + k * 22, 260); this.addGround('crate', 760, 260); return; }
    if (kind === 'fire') { this.igniteAt(rand(300, W - 300), 300); return; }
    if (kind === 'train' || kind === 'convoy') {
      const want = kind === 'train' ? 'rail' : 'road';
      const top = this.rowAt(H - 100), bottom = this.rowAt(60);
      const L = this.terrain.lines.find((l) => l.kind === want && !l.skip && l.i0 <= bottom && l.i1 >= top);
      if (!L) { this.popups.push({ x: W / 2, y: 120, text: 'NO ' + (want === 'rail' ? 'RAILWAY' : 'ROAD') + ' ON SCREEN', t: 0 }); return; }
      if (kind === 'train') this.spawnTrain(L); else this.spawnConvoy(L);
      return;
    }
    if (kind === 'powerline' || kind === 'powerplant') {
      const i = this.rows[this.rows.length - 1].info.i - 1;
      if (kind === 'powerplant') {
        const x = rand(250, W - 250), plant = this.addGround('powerplant', x, this.rowY(i));
        this.planPowerLine(i, x, x < W / 2, plant);
      } else this.planPowerLine(i, -60, true);
      // place pylons for rows already on screen
      for (const pl of this.powerLines) for (const q of pl.pylons) {
        if (q.placed) continue;
        const y = this.rowY(q.I);
        if (y < -ROW_PX) continue;
        q.placed = true;
        if (q.x > -40 && q.x < W + 40) q.obj = this.addGround(q.kind, q.x, y, { powerId: pl.id, body: pl.ang + Math.PI / 2 });
      }
      return;
    }
    if (kind === 'pumpjack') { for (let k = 0; k < 3; k++) this.addGround('pumpjack', 400 + k * 70, 200, { spin: k }); return; }
    if (kind === 'dam') {
      const top = this.rowAt(H - 100);
      const d = this.terrain.dams.find((q) => !q.skip && q.i + q.lake > top);
      this.popups.push({ x: W / 2, y: 120, text: d ? 'DAM AHEAD IN ' + Math.round(d.i - this.rowAt(0)) + ' ROWS' : 'NO DAM PLANNED', t: 0 });
      return;
    }
    if (kind === 'survivors') {
      for (let k = 0; k < 3; k++) this.addGround('survivor', W / 2 + rand(-30, 30), 300 + rand(-15, 15), { flare: k === 0, rescueT: 0 });
      return;
    }
    if (kind === 'troops') this.spawnTroops(rand(200, W - 200), 130);
    else if (kind === 'company') this.spawnCompany(W / 2, 160);
    else if (kind === 'armor') this.spawnArmor(rand(200, W - 200), 130);
    else if (kind === 'compound') this.spawnCompound(rand(250, W - 250), 160);
    else if (kind === 'jeep') this.spawnJeep(rand(200, W - 200), 130);
    else if (kind === 'boat') {
      const y = 130, x = this.riverXAt(y);
      if (x != null) this.addGround('boat', x, y, { vy: -25 });
    } else if (GROUND[kind] && kind !== 'bridge') this.addGround(kind, rand(120, W - 120), 130, kind === 'tank' ? { body: Math.PI, vy: 8 } : {});
    else if (kind === 'pickup') this.dropPickup(rand(200, W - 200), 130);
    else if (PICKUPS[kind]) this.dropPickup(rand(200, W - 200), 130, kind);
    else this.spawnAir(kind);
  }

  devObjectives() {
    if (this.objectives) for (const o of this.objectives) o.have = o.n;
  }

  devClear() {
    for (const a of this.air) this.explode(a.x, a.y, 1);
    for (const g of this.ground) if (g.kind !== 'bridge') this.explode(g.x, g.y, 1);
    this.air = [];
    // Mark what's cleared as gone so anything still pointing at it (power-line wires, op state) lets go.
    for (const g of this.ground) if (g.kind !== 'bridge' && g.kind !== 'pad') g.gone = true;
    this.ground = this.ground.filter((g) => g.kind === 'bridge' || g.kind === 'pad');
    this.eShots = [];
    this.rockets = [];
  }

  addRow(y, spawn = true) {
    const info = this.terrain.rowInfo(this.terrain.next++);
    const row = { info, canvas: this.terrain.render(info), y };
    this.liveRow(row);
    this.rows.push(row);
    if (info.airfield) this.paintAirfield(row, spawn, info.airfield);
    if (spawn) { this.spawnGround(row); this.dressRow(row); }
  }

  // Row canvases get scorched, wrecked and flattened. The GPU renderer re-uploads one only after
  // something has drawn on it, which it learns from getContext being called.
  liveRow(row) {
    const c = row.canvas, gc = c.getContext.bind(c);
    c.dynamic = true;
    c.dirty = true;
    c.getContext = (...a) => { c.dirty = true; return gc(...a); };
  }

  // ------------------------------------------------------------ spawning

  spawnGround(row) {
    const { info } = row;
    if (info.i < 16) return;
    const cy = row.y + ROW_PX / 2;
    const gm = this.dev.groundMul;

    for (const b of info.bridges) {
      const x0 = b.x0 * S, x1 = b.x1 * S;
      b.cut.ref = this.addGround('bridge', (x0 + x1) / 2, cy, { x0, x1 });
    }
    const heat = this.heat();
    const busy = this.groundThreats() >= this.groundCap();
    const bossMul = this.phase === 'boss' || this.phase === 'warning' ? 0.4 : 1;
    // Dams: a big target that floods the dry valley below it.
    if (info.dam && !info.dam.breached) {
      const d = info.dam;
      this.addGround('dam', d.bedX(d.i) * S, cy, { dam: d });
      if (!this.damHint && this.state === 'playing' && !this.attract) {
        this.damHint = true;
        this.popups.push({ x: W / 2, y: 140, text: 'DAM AHEAD: BREACH IT TO FLOOD THE VALLEY', t: 0 });
      }
    }
    // The enemy uses the dry valley below a dam as cover.
    const calm = this.calm();
    if (info.bedDam && !info.bedDam.breached && !busy && !calm && Math.random() < 0.22 * gm) {
      const d = info.bedDam;
      const x = (d.bedX(info.i) + rand(-0.5, 0.5) * this.terrain.bedW(d, info.i)) * S;
      const kind = weighted([['tank', 3], ['supply', 2], ['troops', 2], ['fuel', 1], ['truck', 2]]);
      if (kind === 'troops') this.spawnTroops(x, cy, 0, 0);
      else this.addGround(kind, x, cy, kind === 'tank' ? { body: Math.PI + rand(-0.4, 0.4) } : { body: rand(-0.5, 0.5) });
    }
    // Traffic joins each road or railway where it first appears.
    for (const L of calm ? [] : info.lineStarts) {
      if (L.kind === 'rail') {
        if (Math.random() < (this.objectiveActive('train') ? 0.9 : 0.35 + 0.1 * heat) * Math.min(1, gm)) this.spawnTrain(L);
      } else if (!busy && Math.random() < Math.min(0.85, 0.45 * heat * gm * bossMul)) {
        if (Math.random() < 0.45) this.spawnConvoy(L);
        else {
          const n = Math.random() < 0.15 + 0.1 * heat ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const dir = Math.random() < 0.5 ? 1 : -1;
            const s = this.lineSpawnS(L, dir);
            if (s != null) this.addOnLine(k === 0 && this.unlocked('samtruck') && Math.random() < 0.3 ? 'samtruck' : 'tank', L, s - dir * k * 90, dir, rand(35, 55));
          }
        }
      }
    }
    // Pylons appear as their row scrolls in (never on water, roads or railways).
    for (const pl of this.powerLines) {
      for (const q of pl.pylons) {
        if (q.placed || Math.round(q.I) !== info.i) continue;
        q.placed = true;
        if (q.x < -40 || q.x > W + 40) continue;
        const y = cy - (q.I - info.i) * ROW_PX;
        const t = this.terrainAt(q.x, y);
        if (!t || ['water', 'bridge', 'road', 'rail', 'ford', 'bed', 'dam', 'building', 'shore'].includes(t)) continue;
        q.obj = this.addGround(q.kind, q.x, y, { powerId: pl.id, body: pl.ang + Math.PI / 2, group: pl.group });
      }
      if (pl.pylons.every((q) => q.placed) && this.groups.has(pl.group)) this.groups.get(pl.group).open = false;
    }
    this.powerLines = this.powerLines.filter((pl) => pl.pylons.some((q) => !q.placed) || pl.pylons.some((q) => q.obj && !q.obj.gone && !q.obj.dead && q.obj.y < H + 60));
    if (calm) return; // between sectors: nothing hostile turns up
    // Landing craft run up the beach and unload.
    if (info.sea > 0 && info.biome !== 'ocean' && !busy && this.state === 'playing' && Math.random() < Math.min(0.1, 0.03 * heat * gm)) {
      this.addGround('lander', -40, cy, { vx: 60, vy: 0, body: Math.PI / 2, cargo: Math.random() < 0.5 ? 'tanks' : 'troops' });
    }
    if (info.road || info.rail) return;
    if (info.tiles.includes('runway')) return;
    // Canyon: guns dug in along the rim, looking down into the valley.
    if (info.biome === 'canyon' && !busy && Math.random() < Math.min(0.4, 0.14 * heat * gm * bossMul)) {
      const cols = [];
      info.tiles.forEach((t, c) => { if (t === 'mesa' && (info.tiles[c - 1] === 'cliff' || info.tiles[c + 1] === 'cliff')) cols.push(c); });
      if (cols.length) {
        const kinds = ['aa', 'aa', 'flak', 'sam', 'bunker'].filter((k) => this.unlocked(k));
        this.addGround(pick(kinds), (pick(cols) * TILE + 8) * S, cy);
        return;
      }
    }
    // Fuel drums and supply crates that the winch can lift.
    if (this.state === 'playing' && !this.attract && Math.random() < 0.014) {
      const cols = [];
      info.tiles.forEach((t, c) => { if (this.openTile(t) && c > 2 && c < 24) cols.push(c); });
      if (cols.length) {
        const x = (pick(cols) * TILE + 8) * S;
        if (Math.random() < 0.5) this.addGround('crate', x, cy);
        else for (let k = 0; k < 3; k++) this.addGround('drum', x + (k - 1) * 22, cy + rand(-6, 6));
        return;
      }
    }
    const powerObj = this.objectiveActive('power');
    // Power stations feed a line of pylons running off to the far edge; other lines just cross the map.
    if (info.biome !== 'canyon' && info.biome !== 'ocean' && !busy && this.unlocked('powerplant') && info.i - (this.lastPlant || -99) > 30 && Math.random() < (powerObj ? 0.05 : 0.014) * gm) {
      const cols = [];
      info.tiles.forEach((t, c) => { if ((this.openTile(t) || t === 'field') && c > 4 && c < 22 && info.tiles[c - 1] !== 'water' && info.tiles[c + 1] !== 'water') cols.push(c); });
      if (cols.length) {
        const x = (pick(cols) * TILE + 8) * S;
        const plant = this.addGround('powerplant', x, cy);
        this.lastPlant = info.i;
        this.planPowerLine(info.i, x, x < W / 2, plant);
        return;
      }
    }
    if (info.biome !== 'canyon' && info.biome !== 'ocean' && info.i - (this.lastLine || -99) > 10 && Math.random() < (powerObj ? 0.07 : 0.025) * gm) {
      const left = Math.random() < 0.5;
      this.lastLine = info.i;
      this.planPowerLine(info.i, left ? -60 : W + 60, left);
    }
    // Oil fields in the desert.
    if (info.biome === 'desert' && !busy && Math.random() < 0.05 * gm) {
      const cols = [];
      info.tiles.forEach((t, c) => { if (this.openTile(t) && c > 1 && c < 25) cols.push(c); });
      if (cols.length) {
        const x = (pick(cols) * TILE + 8) * S, n = 2 + Math.floor(Math.random() * 2);
        for (let k = 0; k < n; k++) this.addGround('pumpjack', x + k * 70 - 35, cy + rand(-14, 14), { spin: rand(0, TAU) });
      }
    }
    // Patrol boats on wide stretches of river, or out at sea on the coast.
    if (info.sea > 0 && !busy && Math.random() < Math.min(0.3, (this.objectiveActive('boats') ? 0.1 : 0.04) * heat * gm * (info.biome === 'ocean' ? 2.5 : 1))) {
      // Out on the ocean, patrol boats are the main enemy on the surface, with gunboats among them.
      const gun = info.biome === 'ocean' && this.sector > 1 && Math.random() < 0.3;
      this.addGround(gun ? 'gunboat' : 'boat', rand(50, Math.min(W, info.sea * S) - 60), cy, { vy: -20, body: 0, atSea: true, turret: -Math.PI / 2 });
    }
    if (info.tiles.includes('water') && info.sea < 0 && !busy && Math.random() < Math.min(0.3, 0.07 * heat * gm)) {
      const rx = this.terrain.riverAt(info.i + 0.5);
      if (rx.hw > 12) {
        const up = Math.random() < 0.6;
        this.addGround('boat', rx.c * S, cy, { vy: up ? -25 : 30, body: up ? 0 : Math.PI });
      }
    }
    // Friendly pads turn up regularly (sooner when the gunship is damaged or carrying soldiers).
    if (this.state === 'playing' && this.padT <= 0) {
      const cols = [];
      info.tiles.forEach((t, c) => { if ((this.openTile(t) || t === 'field') && c > 3 && c < 23) cols.push(c); });
      if (cols.length) {
        this.addGround('pad', (pick(cols) * TILE + 8) * S, cy);
        this.padT = rand(26, 36);
        return;
      }
    }
    // A friendly outpost to deliver a crate to (stranded soldiers now only turn up in rescue operations).
    if (this.state === 'playing' && !this.attract && this.wantOutpost) {
      const cols = [];
      info.tiles.forEach((t, c) => { if ((this.openTile(t) || t === 'field') && c > 2 && c < 24) cols.push(c); });
      if (cols.length) {
        const x = (pick(cols) * TILE + 8) * S;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let k = 0; k < n; k++) this.addGround('survivor', x + rand(-26, 26), cy + rand(-16, 16), { flare: k === 0, rescueT: 0, outpost: true });
        this.wantOutpost = false;
        this.popups.push({ x, y: 120, text: 'FRIENDLY OUTPOST AHEAD: DROP THE CRATE THERE', t: 0 });
        return;
      }
    }
    if (!busy && Math.random() < Math.min(0.7, 0.24 * heat * this.diff().spawn * gm * bossMul)) this.randomGround(info, cy);
  }

  // One enemy (or group) of a kind the sector has unlocked, on open ground in a terrain row. False if there's no room.
  randomGround(info, cy) {
    {
      const cols = [];
      info.tiles.forEach((t, c) => { if ((this.openTile(t) || t === 'field') && c > 0 && c < 26) cols.push(c); });
      if (!cols.length) return false;
      const c = pick(cols);
      const x = (c * TILE + 8) * S;
      const kind = weighted(GROUND_WEIGHTS.filter(([k]) => this.unlocked(k)).map(([k, w]) => [k, k === 'radar' && this.objectiveActive('radar') ? w * 4 : w]));
      if (kind === 'troops') { if (Math.random() < 0.3 && this.state === 'playing') this.spawnCompany(x, cy - 60); else this.spawnTroops(x, cy); }
      else if (kind === 'jeep') this.spawnJeep(x, cy);
      else if (kind === 'armor') this.spawnArmor(x, cy);
      else if (kind === 'compound') this.spawnCompound(x, cy);
      else this.addGround(kind, x, cy, kind === 'tank' ? { body: Math.PI + rand(-0.3, 0.3), vy: rand(0, 14) } : {});
      if (kind === 'fuel' && Math.random() < 0.6) for (let k = 0; k < 2; k++) this.addGround('drum', x - 40 + k * 80, cy + rand(26, 36));
    }
    return true;
  }

  // ------------------------------------------------------------ airfield

  // Paint the runway and apron into a terrain row as it appears, and place the airfield's buildings.
  paintAirfield(row, spawn, a) {
    const i = row.info.i;
    if (!a.group) { a.group = this.newGroup('AIRFIELD DESTROYED', true); a.nextLaunch = Infinity; a.towerDown = false; }
    const ctx = row.canvas.getContext('2d');
    const img = ctx.getImageData(0, 0, ART_W, TILE), d = img.data;
    const rw = 17, apronIn = a.ax + a.side * (rw + 4), apronOut = a.ax + a.side * (rw + 66);
    const lo = Math.min(a.ax - rw - 3, apronIn, apronOut), hi = Math.max(a.ax + rw + 3, apronIn, apronOut);
    const hasApron = i >= a.I0 + 2 && i <= a.I1 - 2;
    for (let py = 0; py < TILE; py++) {
      const wy = i * TILE + (TILE - 1 - py);
      for (let px = Math.max(0, lo); px <= Math.min(ART_W - 1, hi); px++) {
        const dx = px - a.ax, n = hash01(px * 3.1, wy * 1.7);
        let col = null;
        if (Math.abs(dx) <= rw) {
          col = n < 0.1 ? [62, 64, 68] : n > 0.96 ? [96, 98, 100] : [76, 78, 82];
          if (Math.abs(dx) >= rw - 1) col = [214, 214, 206];
          else if (Math.abs(dx) <= 1 && wy % 14 < 7) col = [226, 222, 200];
          const end = wy - a.I0 * TILE, top = a.I1 * TILE + 15 - wy;
          if ((end >= 2 && end < 10) || (top >= 2 && top < 10)) col = (Math.abs(dx) % 5 < 3 && Math.abs(dx) > 2 && Math.abs(dx) < rw - 2) ? [226, 226, 220] : col;
          if (n > 0.985) col = [44, 44, 46];
        } else if (Math.abs(dx) <= rw + 3) col = n < 0.5 ? [120, 112, 96] : [132, 124, 108];
        else if (hasApron && (dx * a.side) > 0 && Math.abs(dx) <= rw + 66) {
          col = n < 0.08 ? [118, 116, 108] : [138, 136, 128];
          if ((px - lo) % 16 === 0 || wy % 16 === 0) col = [112, 110, 104];
          if (i === a.I0 + 2 || i === a.I1 - 2) if ((i === a.I0 + 2 && py === TILE - 1) || (i === a.I1 - 2 && py === 0)) col = [96, 94, 88];
        }
        if (!col) continue;
        const k = (py * ART_W + px) * 4;
        d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2];
      }
    }
    ctx.putImageData(img, 0, 0);
    for (let c = 0; c < row.info.tiles.length; c++) {
      const cx = c * TILE + 8;
      if (cx > lo - 8 && cx < hi + 8 && (hasApron || Math.abs(cx - a.ax) < rw + 10)) row.info.tiles[c] = 'runway';
    }
    if (!spawn) return;
    const cy = row.y + ROW_PX / 2, at = (dxArt) => (a.ax + a.side * dxArt) * S;
    const grp = { group: a.group, af: a };
    if (i === a.I0 + 4) this.addGround('tower', at(56), cy, grp);
    if (i === a.I0 + 10) this.addGround('hangar', at(52), cy, grp);
    if (i === a.I0 + 2 || i === a.I0 + 7 || i === a.I0 + 13) this.addGround('parkedjet', at(32), cy, { ...grp, body: -a.side * Math.PI / 2 });
    if (i === a.I0 + 2) {
      a.nextLaunch = this.time + 3;
      this.popups.push({ x: W / 2, y: 140, text: 'ENEMY AIRFIELD: TAKE OUT THE CONTROL TOWER', t: 0 });
    }
    if (i === a.I1 && this.groups.has(a.group)) this.groups.get(a.group).open = false;
  }

  // Parked jets taxi to the runway, roll and take off (then come back around as an attacker).
  updateParkedJet(g, dt) {
    const a = g.af;
    if (!g.mode) g.mode = 'park';
    if (g.mode === 'park') {
      if (a && !a.towerDown && this.state === 'playing' && !this.attract && this.time >= a.nextLaunch && !this.calm() && g.y > 60 && g.y < H * 0.7) {
        a.nextLaunch = this.time + rand(5, 8) / this.pace();
        g.mode = 'taxi';
        g.tx = a.ax * S;
        this.popups.push({ x: g.x, y: g.y - 36, text: 'SCRAMBLE!', t: 0 });
      }
    } else if (g.mode === 'taxi') {
      const dx = g.tx - g.x;
      g.x += Math.sign(dx) * Math.min(Math.abs(dx), 70 * dt);
      g.body = turnTo(g.body, Math.abs(dx) < 30 ? 0 : -Math.sign(dx) * -Math.PI / 2, 3 * dt);
      if (Math.abs(dx) < 1 && Math.abs(g.body) < 0.05) { g.mode = 'roll'; g.v = 0; g.body = 0; }
    } else if (g.mode === 'roll') {
      g.v += 240 * dt;
      g.vy = -g.v;
      g.z = Math.max(0, (g.v - 150) * 0.25);
      if ((g.fxT = (g.fxT || 0) - dt) <= 0) { g.fxT = 0.03; this.parts.push({ type: 'smoke', x: g.x, y: g.y + 26, vx: 0, vy: 20, life: 0.5, t: 0, size: 6, light: true }); }
      if (g.y < -60) {
        g.gone = true;
        this.scrambles.push({ t: rand(1.2, 2.2), x: clamp(g.x + rand(-200, 200), 80, W - 80) });
      }
    }
  }

  // ------------------------------------------------------------ mobile SAMs and landing craft

  // SAM trucks drive the roads, stop, raise their launcher and fire a few volleys before moving on.
  updateSamTruck(g, dt, canTarget, p) {
    g.raise = g.raise || 0;
    if (g.cruise === undefined) g.cruise = g.speed;
    if (!g.mode) g.mode = 'drive';
    if (g.mode === 'drive') {
      g.raise = Math.max(0, g.raise - dt);
      if (!g.braking) g.speed = g.cruise;
      if (!g.deployed && canTarget && g.y > 90 && g.y < H * 0.6 && g.x > 60 && g.x < W - 60 && (g.waitT = (g.waitT ?? rand(0.5, 2.5)) - dt) <= 0) {
        g.mode = 'deploy';
        g.deployed = true;
      }
    } else {
      g.speed = 0;
      if (g.mode === 'deploy') {
        g.raise = Math.min(1, g.raise + dt / 1.4);
        if (g.raise >= 1) { g.mode = 'fire'; g.volleys = 3; g.fireT = 0.4; }
      } else if (g.mode === 'fire') {
        if (canTarget && (g.fireT -= dt) <= 0) {
          const aim = Math.atan2(p.y - g.y, p.x - g.x);
          this.fireRocket({ x: g.x, y: g.y, a: aim, speed: 130, life: 5.5, smokeT: 0 });
          this.sfx.at(g.x, g.y).rocket();
          g.volleys--;
          g.fireT = 3.2 / this.pace();
        }
        if (g.volleys <= 0 || !canTarget) g.mode = 'pack';
      } else if (g.mode === 'pack') {
        g.raise = Math.max(0, g.raise - dt / 1.2);
        if (g.raise <= 0) g.mode = 'drive';
      }
    }
  }

  updateLander(g, dt) {
    if (!g.mode) g.mode = 'in';
    if (g.mode === 'in') {
      const ahead = this.terrainAt(g.x + 36, g.y);
      if (g.x > 0 && ahead && ahead !== 'water') { g.mode = 'unload'; g.vx = 0; g.t = 0; }
    } else if (g.mode === 'unload') {
      g.t += dt;
      if (!g.done && g.t > 0.8) {
        g.done = true;
        const x = g.x + 50;
        if (g.cargo === 'tanks') for (const dy of [-18, 18]) this.addGround('tank', x + rand(0, 16), g.y + dy, { vx: rand(16, 24), vy: rand(-4, 6), body: Math.PI / 2, turret: 0 });
        else this.spawnTroops(x, g.y, rand(16, 24), rand(-6, 6));
        this.popups.push({ x: g.x, y: g.y - 44, text: 'BEACH LANDING', t: 0 });
      }
      if (g.t > 2.6) { g.mode = 'out'; g.vx = -45; g.body = -Math.PI / 2; }
    }
    if (g.mode !== 'unload' && (g.fxT = (g.fxT || 0) - dt) <= 0) {
      g.fxT = 0.06;
      const back = g.vx > 0 ? -30 : 30;
      for (const side of [-1, 1]) this.parts.push({ type: 'foam', x: g.x + back + rand(-4, 4), y: g.y + side * rand(4, 12), vx: rand(-8, 8), vy: side * rand(16, 30), life: rand(0.8, 1.2), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
    }
  }

  // ------------------------------------------------------------ operations
  // An operation halts the advance until it is done. The panel at the top says what to do,
  // and a green arrow points the way.

  opChoices() {
    const by = {
      farm: ['rescue', 'commando', 'escort', 'front', 'firebase'], desert: ['escort', 'front', 'refinery', 'commando', 'firebase'],
      canyon: ['rescue', 'commando', 'escort', 'refinery', 'firebase'], snow: ['rescue', 'escort', 'front', 'commando', 'firebase'],
      coast: ['gunboats', 'rescue', 'refinery', 'commando'],
      jungle: ['rescue', 'commando', 'gunboats', 'escort', 'firebase'],
      ocean: ['gunboats', 'escort'],
    };
    let list = [...(by[this.biome] || ['rescue', 'commando', 'escort']), ...this.fieldChoices()];
    if (!this.waterX(H * 0.3) || !this.waterX(H * 0.8)) list = list.filter((t) => t !== 'gunboats');
    else if (this.biome !== 'coast' && this.biome !== 'ocean' && Math.random() < 0.5) list = [...list, 'gunboats'];
    const fresh = list.filter((t) => t !== this.lastOp);
    return fresh.length ? fresh : list;
  }

  waterX(y) {
    const rx = this.riverXAt(y);
    if (rx != null) return rx;
    const row = this.rows.find((r) => y >= r.y && y < r.y + ROW_PX);
    if (row && row.info.biome === 'ocean') {
      // Open ocean: the open water nearest the middle of the screen.
      let best = null;
      row.info.tiles.forEach((t, c) => { const x = c * ROW_PX + ROW_PX / 2; if (t === 'water' && x > 80 && x < W - 80 && (best == null || Math.abs(x - W / 2) < Math.abs(best - W / 2))) best = x; });
      return best;
    }
    return row && row.info.sea > 0 ? Math.min(row.info.sea * S - 80, 220) : null;
  }

  // A spot on dry, open ground near x (falls back to x when the rows aren't known yet).
  landX(x, y, spread = 160) {
    const bad = new Set(['water', 'cliff', 'mesa', 'building', 'shore', 'dam']);
    for (let k = 0; k < 24; k++) {
      const tx = clamp(x + rand(-spread, spread) * (k / 24), 60, W - 60);
      const t = this.terrainAt(tx, y);
      if (t && !bad.has(t) && (this.waterX(y) == null || Math.abs(this.waterX(y) - tx) > 70)) return tx;
    }
    return clamp(x, 60, W - 60);
  }

  startOp(type) {
    const op = { type, title: OP_NAMES[type], t: 0, anchorY: -60, holdY: Math.round(H * 0.48), saved: this.scroll, step: '', ended: false, waves: 0, waveT: 4, delivered: 0, escaped: 0 };
    this.op = op;
    this.lastOp = type;
    op.next = null; // one operation at a time: no second stages
    this.banner = { text: 'OPERATION: ' + op.title, t: 2.6 };
    this.sfx.warn();
    const ax = this.landX(rand(W * 0.3, W * 0.7), -60, 300);
    op.ax = ax;
    const unit = (kind, x, y, extra = {}) => this.addGround(kind, x, y, { op: true, ...extra });
    op.unit = unit;
    if (type === 'rescue') {
      op.total = 5;
      for (let k = 0; k < op.total; k++) unit('survivor', ax + rand(-40, 40), -60 + rand(-22, 22), { flare: k === 0, rescueT: 0, held: true });
    } else if (type === 'commando') {
      op.post = unit('outpost', ax, -60);
      for (const [dx, dy, kind] of [[-70, -10, 'aa'], [70, 0, 'aa'], [0, -50, 'bunker'], [-40, 40, 'soldier'], [40, 40, 'soldier'], [0, 30, 'soldier']]) unit(kind, ax + dx, -60 + dy, { guard: true });
      op.stage = 'lz';
    } else if (type === 'front') {
      for (const dx of [-260, 0, 260]) unit('bunker', clamp(ax + dx, 80, W - 80), -60 + rand(-12, 12), { line: null, foe: true });
    } else if (type === 'refinery') {
      for (const [dx, dy] of [[-90, -45], [90, -45], [-90, 45], [90, 45]]) unit('oiltank', ax + dx, -60 + dy, { foe: true });
      unit('cracker', ax, -60, { foe: true });
      unit('flarestack', ax + 170, -90, {});
      unit('flarestack', ax - 170, -30, {});
      unit('aa', ax - 200, -60 + 40, {});
      unit('flak', ax + 200, -60 + 30, {});
    } else if (type === 'firebase') {
      op.base = unit('outpost', ax, -60, { captured: true, firebase: true });
      for (const dx of [-80, 80]) unit('allyaa', ax + dx, -60 + 30, { fireT: 1 });
    } else if (type === 'escort' || type === 'gunboats') {
      op.anchorY = op.holdY - 60;
    }
  }

  // Carry an operation on into its second stage without letting the advance restart.
  chainOp(op) {
    const type = op.next;
    op.next = null;
    op.type = type;
    op.title = OP_NAMES[type] + '  (STAGE 2)';
    Object.assign(op, { t: 0, waves: 0, waveT: 5, delivered: 0, escaped: 0, stage: null, guide: null });
    this.banner = { text: 'STAGE 2: ' + OP_NAMES[type], t: 2.4 };
    this.sfx.warn();
    if (type === 'firebase') {
      // Hold the ground just taken.
      const at = op.post && !op.post.dead ? op.post : { x: W / 2, y: op.holdY };
      op.base = op.post && !op.post.dead ? op.post : op.unit('outpost', at.x, at.y, { captured: true });
      op.base.firebase = true;
      op.base.captured = true;
      if (!this.ground.some((g) => g.kind === 'allyaa' && !g.dead && near(g, op.base, 200))) op.unit('allyaa', at.x + 70, at.y + 30, { fireT: 1 });
      op.holdFor = 45;
    }
    this['beginOp_' + type] && this['beginOp_' + type](op);
    if (type === 'escort') this.popups.push({ x: W / 2, y: H * 0.5, text: 'TRUCKS ARE TAKING THE SURVIVORS OUT: COVER THEM', t: 0 });
  }

  // Hold a friendly base: enemies that reach it wear it down.
  beginOp_firebase(op) {
    op.holdFor = op.holdFor || 90;
    op.baseHp = op.baseMax = 40;
    op.waveT = 3;
  }

  tickOp_firebase(op, dt, held) {
    const b = op.base;
    if (!held) { op.step = 'FRIENDLY FIREBASE AHEAD: IT IS ABOUT TO BE ATTACKED'; return; }
    if (op.baseHp == null) this.beginOp_firebase(op);
    const left = Math.max(0, op.holdFor - op.t);
    const foes = this.opUnits((g) => g.foe);
    // Waves come from the top and the sides, mixing infantry, trucks, tanks and helicopters.
    if ((op.waveT -= dt) <= 0 && left > 6) {
      op.waves++;
      op.waveT = Math.max(6, 10 - op.waves * 0.4);
      const side = op.waves % 3, sx = side === 0 ? rand(b.x - 300, b.x + 300) : side === 1 ? 60 : W - 60;
      const ty = b.y - 10;
      const roll = op.waves % 4;
      if (roll === 0 || roll === 2) this.opSquad(clamp(sx, 60, W - 60), b.x, ty);
      if (roll === 1) this.opReinforce('truck', clamp(sx, 60, W - 60), b.x, ty);
      if (roll === 3) this.opReinforce('tank', clamp(sx, 60, W - 60), b.x, ty - 60);
      if (op.waves % 3 === 2) this.spawnAir('heli');
    }
    for (const f of foes) {
      // Anything that gets close stops and attacks the base.
      if (near(f, b, 110)) { f.vx = 0; f.vy = 0; f.sieging = (f.sieging || 0) + dt; if (f.sieging > 1.5) { f.sieging = 0; op.baseHp -= f.kind === 'tank' ? 3 : f.kind === 'truck' ? 2 : 0.5; this.explode(b.x + rand(-40, 40), b.y + rand(-30, 30), 0.35); } }
    }
    op.step = 'HOLD THE FIREBASE  ' + Math.ceil(left) + 's   BASE ' + Math.max(0, Math.round(op.baseHp / op.baseMax * 100)) + '%';
    op.guide = () => { const f = foes.slice().sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0]; return f ? { x: f.x, y: f.y, label: 'ATTACKERS' } : null; };
    if (op.baseHp <= 0) { this.explode(b.x, b.y, 2, { debris: true, heavy: true }); this.endOp(op, false, 'THE FIREBASE FELL'); return; }
    if (left <= 0 && !foes.some((f) => near(f, b, 110))) this.endOp(op, true);
  }

  // A friendly pad near the bottom of the hold, so armour can be patched up during long operations.
  opPad(op) {
    if (this.fieldPad(op)) return;
    const px = this.landX(op.type === 'rescue' ? (op.ax < W / 2 ? W * 0.75 : W * 0.25) : W / 2, H * 0.72, 240);
    op.pad = this.addGround('pad', px, H * 0.72, { op: true });
  }

  later(t, fn) { (this.laterQ || (this.laterQ = [])).push({ t, fn }); }

  runLater(dt) {
    if (!this.laterQ || !this.laterQ.length) return;
    const due = [];
    for (const q of this.laterQ) if ((q.t -= dt) <= 0) { q.done = true; due.push(q); }
    this.laterQ = this.laterQ.filter((q) => !q.done);
    for (const q of due) q.fn();
  }

  updateOp(dt) {
    this.updateAShots(dt);
    const op = this.op;
    if (!op) return;
    op.t += dt;
    op.anchorY += this.scroll * dt;
    if (op.ended) {
      this.scroll = Math.min(op.saved, this.scroll + 25 * dt);
      if ((op.endT -= dt) <= 0 && this.scroll >= op.saved) this.op = null;
      return;
    }
    if (op.anchorY >= op.holdY - (this.scroll * this.scroll) / 120) this.scroll = Math.max(0, this.scroll - 60 * dt);
    const held = this.scroll <= 0;
    if (held && !op.held) {
      op.held = true;
      this.opPad(op);
      this.popups.push({ x: W / 2, y: 150, text: 'ADVANCE HALTED UNTIL THE OPERATION IS DONE', t: 0 });
      this['beginOp_' + op.type] && this['beginOp_' + op.type](op);
    }
    this.updateAllies(dt, op);
    this['tickOp_' + op.type](op, dt, held);
    if (!op.ended && op.t > 200) this.endOp(op, false, 'OUT OF TIME');
  }

  endOp(op, ok, why) {
    if (op.ended) return;
    if (ok && op.next) {
      this.addScore(1000, W / 2, H * 0.4, 'STAGE 1 COMPLETE');
      this.sfx.bonus();
      this.chainOp(op);
      return;
    }
    op.ended = true;
    op.ok = ok;
    op.endT = 3;
    op.step = ok ? 'OPERATION COMPLETE' : 'OPERATION FAILED: ' + why;
    this.opNext = this.sectorClock + OP_GAP;
    if (ok) {
      this.objective('ops');
      if (this.stats) this.stats.ops++;
      this.addScore(2500, W / 2, H * 0.4, 'OPERATION COMPLETE');
      this.sfx.sting('op');
      this.music && this.music.duck && this.music.duck(1.2);
    } else {
      if (this.stats) this.stats.opsFailed++;
      this.banner = { text: 'OPERATION FAILED', t: 2.2 };
      this.sfx.warn();
    }
  }

  opUnits(f) { return this.ground.filter((g) => g.op && !g.dead && !g.gone && f(g)); }

  // A squad of infantry advancing together in a loose blob, each keeping its place in the group.
  opSquad(x, tx, ty, n = 6 + Math.floor(Math.random() * 4)) {
    const out = [];
    for (let k = 0; k < n; k++) {
      const ox = rand(-34, 34), oy = rand(-30, 30);
      const g = this.opReinforce('soldier', clamp(x + ox, 30, W - 30), clamp(tx + ox * 1.3, 30, W - 30), ty + oy);
      g.y += oy - Math.abs(oy) * 0.3;
      out.push(g);
    }
    return out;
  }

  // Enemy reinforcements arrive from the top edge and head for a target.
  opReinforce(kind, x, tx, ty) {
    const g = this.addGround(kind, x, -30, { op: true, foe: true, ty: ty, body: Math.PI });
    g.vx = (tx - x) / 6;
    if (kind === 'soldier') { g.vx = (tx - x) / 9; }
    return g;
  }

  tickOp_rescue(op, dt, held) {
    const p = this.player;
    const waiting = this.opUnits((g) => g.kind === 'survivor').length;
    if (!held) { op.step = 'SOLDIERS PINNED DOWN AHEAD'; return; }
    if ((op.waveT -= dt) <= 0 && op.waves < 4) {
      op.waveT = 9;
      op.waves++;
      const sx = op.ax + rand(-200, 200);
      this.opSquad(sx, op.ax, op.holdY - 70);
      if (op.waves % 2 === 0) this.opReinforce('jeep', clamp(op.ax + (Math.random() < 0.5 ? -260 : 260), 60, W - 60), op.ax, op.holdY - 120);
    }
    op.step = waiting > 0 ? 'HOVER OVER THE SOLDIERS TO PICK THEM UP  (' + waiting + ' WAITING)' : p.passengers > 0 ? 'FLY THEM TO THE PAD AND LAND  (' + p.passengers + ' ON BOARD)' : '';
    op.guide = () => {
      if (waiting > 0 && (p.passengers || 0) < 6) { const s = this.opUnits((g) => g.kind === 'survivor')[0]; return s && { x: s.x, y: s.y, label: 'PICK UP' }; }
      if (p.passengers > 0 && op.pad && !op.pad.gone) return { x: op.pad.x, y: op.pad.y, label: 'LAND HERE' };
      return null;
    };
    if (waiting === 0 && !(p.passengers > 0)) {
      if (op.delivered > 0) this.endOp(op, true);
      else this.endOp(op, false, 'NO ONE SAVED');
    }
  }

  tickOp_commando(op, dt, held) {
    const p = this.player;
    const guards = this.opUnits((g) => g.guard && !GROUND[g.kind].friendly);
    const team = this.opUnits((g) => g.kind === 'commando');
    if (!held) { op.step = 'ENEMY OUTPOST AHEAD'; return; }
    if (op.stage === 'lz') {
      op.lz = op.lz || { x: this.landX(op.ax + (op.ax < W / 2 ? 140 : -140), op.holdY + 230, 120), y: op.holdY + 230 };
      op.step = 'HOVER OVER THE LZ TO DROP THE COMMANDO TEAM';
      op.guide = () => ({ x: op.lz.x, y: op.lz.y, label: 'DROP ZONE' });
      const slow = Math.hypot(p.vx, p.vy) < 140;
      if (p.alive && slow && near(p, op.lz, 50)) op.lzT = (op.lzT || 0) + dt; else op.lzT = 0;
      if (op.lzT >= 1) {
        op.stage = 'advance';
        for (let k = 0; k < 4; k++) op.unit('commando', op.lz.x + rand(-20, 20), op.lz.y + rand(-14, 14), { hp: 2, fireT: rand(0.5, 1.5) });
        this.popups.push({ x: op.lz.x, y: op.lz.y - 40, text: 'TEAM DEPLOYED', t: 0 });
        this.sfx.pickup();
      }
      return;
    }
    op.step = guards.length ? 'COVER THE TEAM: TAKE OUT THE GUARDS  (' + guards.length + ' LEFT)' : 'THE TEAM IS MOVING IN';
    op.guide = () => (guards[0] ? { x: guards[0].x, y: guards[0].y, label: 'GUARDS' } : null);
    if ((op.waveT -= dt) <= 0 && op.waves < 5) {
      op.waveT = 8;
      op.waves++;
      const sx = rand(80, W - 80);
      for (const g of this.opSquad(sx, op.ax, op.holdY + 60)) g.guard = true;
    }
    for (const c of team) {
      const d = Math.hypot(op.post.x - c.x, op.post.y - c.y);
      const threat = this.ground.some((g) => !g.dead && !GROUND[g.kind].friendly && g.kind !== 'bridge' && near(g, c, 120));
      const sp = threat || d < 40 ? 0 : 30;
      c.vx = (op.post.x - c.x) / d * sp;
      c.vy = (op.post.y - c.y) / d * sp;
      c.spin += dt * (sp ? 10 : 0);
    }
    if (!team.length) { this.endOp(op, false, 'THE TEAM WAS LOST'); return; }
    if (!guards.length && team.some((c) => near(c, op.post, 60))) {
      op.post.captured = true;
      for (const g of this.ground) if (!g.dead && g.op && (g.kind === 'aa' || g.kind === 'bunker') && near(g, op.post, 160)) { g.kind = 'allyaa'; g.hp = 3; }
      this.popups.push({ x: op.post.x, y: op.post.y - 60, text: 'OUTPOST CAPTURED: ITS GUNS ARE OURS', t: 0 });
      this.endOp(op, true);
    }
  }

  beginOp_escort(op) {
    // Out on the ocean the convoy is friendly hovercraft, which cross sea and islands alike.
    op.sea = this.biome === 'ocean';
    op.vk = op.sea ? 'fhover' : 'ftruck';
    op.route = op.sea ? W / 2 + rand(-200, 200) : this.landX(W / 2 + rand(-200, 200), H * 0.5, 300);
    op.path = null;
    op.total = 3;
    op.toSend = 3;
    op.sendT = 0;
  }

  tickOp_escort(op, dt, held) {
    if (!held) { op.step = 'FRIENDLY CONVOY COMING THROUGH'; return; }
    const vk = op.vk || 'ftruck';
    // The screen has stopped, so plan the convoy's lane once: up the screen on dry ground, bridges and fords.
    if (!op.path) { if (op.sea) op.path = new Array(Math.ceil(H / 24) + 1).fill(op.route); else this.planConvoyRoute(op); }
    if (op.toSend > 0 && (op.sendT -= dt) <= 0) { op.toSend--; op.sendT = 2.2; op.unit(vk, this.routeX(op, H), H + 30, { vy: -36, body: 0, hp: op.sea ? 6 : 4, routed: true, fxT: 0, spin: 0 }); }
    for (const b of this.opUnits((g) => g.run)) this.stepBoatRun(b, dt);
    const trucks = this.opUnits((g) => g.kind === vk);
    for (const t of trucks) {
      const foe = this.ground.some((g) => !g.dead && !GROUND[g.kind].friendly && g.kind !== 'bridge' && g.y < t.y && near(g, t, 170));
      t.vy = foe ? -8 : -36;
      // Steer for the lane a little ahead, so the trucks turn before a bend rather than after it.
      const tx = this.routeX(op, t.y - 30);
      t.x += clamp((tx - t.x) * 4 * dt, -60 * dt, 60 * dt);
      t.body = clamp((tx - t.x) / 60, -0.6, 0.6);
      t.vx = 0;
      if (t.y < 40) { t.gone = true; op.delivered++; this.popups.push({ x: t.x, y: 70, text: op.sea ? 'HOVERCRAFT THROUGH' : 'TRUCK THROUGH', t: 0 }); }
    }
    if ((op.waveT -= dt) <= 0 && op.waves < 6) {
      op.waveT = 6;
      op.waves++;
      const lead = trucks[0];
      const ty = lead ? clamp(lead.y - 200, 120, H * 0.6) : H * 0.3;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = clamp(op.route + side * rand(220, 340), 50, W - 50);
      const kind = op.waves % 3 === 0 ? 'tank' : op.waves % 3 === 1 ? 'jeep' : 'soldier';
      if (op.sea) {
        // At sea the ambush comes by boat: it races in from off screen and slows to a stop on open water.
        const wx = this.seaSpot(x, ty);
        if (wx != null) this.boatRun(op, op.waves % 2 ? 'gunboat' : 'boat', wx, ty);
      } else if (kind === 'soldier') this.opSquad(x, x, ty);
      else this.opReinforce(kind, x, x, ty);
    }
    op.step = 'PROTECT THE CONVOY  (' + op.delivered + ' OF ' + (trucks.length + op.delivered + op.toSend) + (op.sea ? ' HOVERCRAFT' : ' TRUCKS') + ' THROUGH)';
    op.guide = () => { const f = this.ground.find((g) => g.op && g.foe && !g.dead); return f ? { x: f.x, y: f.y, label: 'AMBUSH' } : null; };
    if (!trucks.length && op.toSend === 0) this.endOp(op, op.delivered > 0, 'THE CONVOY WAS DESTROYED');
  }

  beginOp_front(op) {
    for (let k = 0; k < 4; k++) op.unit('ftank', 160 + k * ((W - 320) / 3), H + 30, { vy: 0, ty: H * 0.74, body: 0, turret: -Math.PI / 2, hp: 8, fireT: rand(1, 2) });
    for (let k = 0; k < 4; k++) this.opReinforce('tank', 140 + k * ((W - 280) / 3), 140 + k * ((W - 280) / 3), op.holdY - 120 + rand(-30, 30)).body = Math.PI;
  }

  // The convoy's lane: one x per 24 px row from the bottom of the screen to the top, on anything but open
  // water, moving at most 16 px sideways per row so the bends stay drivable (found by dynamic programming,
  // preferring straight runs near the planned centre). With no dry way through, the trucks go straight up and ford.
  planConvoyRoute(op) {
    const STEP = 24, COL = 16, n = Math.ceil(H / STEP) + 1, cols = Math.floor((W - 80) / COL) + 1;
    const xOf = (c) => 40 + c * COL;
    const dry = (c, r) => {
      const y = H - 1 - r * STEP, x = xOf(c);
      for (const dx of [-14, 0, 14]) { const t = this.terrainAt(clamp(x + dx, 0, W - 1), y); if (t === 'water') return false; }
      return true;
    };
    let cost = new Array(cols).fill(Infinity);
    const from = [];
    for (let c = 0; c < cols; c++) if (dry(c, 0)) cost[c] = Math.abs(xOf(c) - op.route) * 0.02;
    for (let r = 1; r < n; r++) {
      const next = new Array(cols).fill(Infinity), back = new Array(cols).fill(-1);
      for (let c = 0; c < cols; c++) {
        if (!dry(c, r)) continue;
        for (const d of [-1, 0, 1]) {
          const p = c + d;
          if (p < 0 || p >= cols || cost[p] === Infinity) continue;
          const v = cost[p] + (d ? 1 : 0) + Math.abs(xOf(c) - op.route) * 0.002;
          if (v < next[c]) { next[c] = v; back[c] = p; }
        }
      }
      from.push(back);
      cost = next;
    }
    let best = -1;
    for (let c = 0; c < cols; c++) if (cost[c] < Infinity && (best < 0 || cost[c] < cost[best])) best = c;
    if (best < 0) { op.path = new Array(n).fill(op.route); op.ford = true; return; }
    const path = new Array(n);
    for (let r = n - 1, c = best; r >= 0; r--) { path[r] = xOf(c); if (r > 0) c = from[r - 1][c]; }
    op.path = path;
  }

  // Send a boat in from off screen to (tx, ty): from whichever side has open water all the way, else from the top.
  // It enters at speed and eases off to a stop as it nears the spot.
  boatRun(op, kind, tx, ty) {
    const clear = (x0, y0, x1, y1) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 24);
      for (let k = 0; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
        if (x < 0 || x > W || y < 0) continue; // off screen: open sea
        if (this.terrainAt(x, y) !== 'water') return false;
      }
      return true;
    };
    const near = tx < W / 2 ? -1 : 1;
    let from = null;
    for (const s of [near, -near]) { const sx = s < 0 ? -60 : W + 60; if (clear(sx, ty, tx, ty)) { from = { x: sx, y: ty }; break; } }
    if (!from && clear(tx, -60, tx, ty)) from = { x: tx, y: -60 };
    if (!from) return null;
    const head = Math.atan2(ty - from.y, tx - from.x);
    return op.unit(kind, from.x, from.y, { foe: true, vx: Math.cos(head) * 230, vy: Math.sin(head) * 230, routed: true, body: head + Math.PI / 2, turret: Math.PI / 2, run: { tx, ty, sp: 230 }, fireT: 1.5 });
  }

  stepBoatRun(b, dt) {
    const r = b.run, dx = r.tx - b.x, dy = r.ty - b.y, d = Math.hypot(dx, dy);
    if (d < 3) { b.vx = 0; b.vy = 0; b.run = null; return; }
    // Full speed until about 140 px out, then a smooth slow-down to a stop.
    const want = Math.min(r.sp, 30 + d * 1.5);
    const cur = Math.hypot(b.vx, b.vy);
    const sp = cur + clamp(want - cur, -320 * dt, 400 * dt);
    b.vx = dx / d * sp;
    b.vy = dy / d * sp;
    // The bow follows the way it's going.
    const travel = Math.atan2(dy, dx) + Math.PI / 2;
    if (sp > 20) b.body = turnTo(b.body, travel, 4 * dt);
    if (sp > 40 && (b.wakeT = (b.wakeT || 0) - dt) <= 0) {
      b.wakeT = 0.04;
      const bx = b.x - dx / d * 26, by = b.y - dy / d * 26;
      for (const s of [-1, 1]) this.parts.push({ type: 'foam', x: bx + (-dy / d) * s * 8, y: by + (dx / d) * s * 8, vx: (-dy / d) * s * 30, vy: (dx / d) * s * 30, life: rand(0.5, 0.9), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
    }
  }

  // Open water near x at height y (or null).
  seaSpot(x, y) {
    for (let k = 0; k < 30; k++) {
      const tx = clamp(x + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 24, 60, W - 60);
      if (this.terrainAt(tx, y) === 'water') return tx;
    }
    return null;
  }

  // The lane's x at screen height y (between the planned rows).
  routeX(op, y) {
    if (!op.path) return op.route;
    const f = clamp((H - 1 - y) / 24, 0, op.path.length - 1), i = Math.floor(f), k = f - i;
    const a = op.path[i], b = op.path[Math.min(op.path.length - 1, i + 1)];
    return a + (b - a) * k;
  }

  tickOp_front(op, dt, held) {
    if (!held) { op.step = 'THE FRONT LINE IS AHEAD'; return; }
    const foes = this.opUnits((g) => g.foe);
    const tanks = this.opUnits((g) => g.kind === 'ftank');
    for (const t of tanks) {
      const close = foes.some((f) => near(f, t, 260));
      t.vy = t.y > t.ty ? -40 : close ? 0 : -6;
    }
    if ((op.waveT -= dt) <= 0 && op.waves < 3 && op.t > 12) {
      op.waveT = 14;
      op.waves++;
      const sx = rand(160, W - 160);
      this.opSquad(sx, sx + rand(-120, 120), op.holdY - 60, 8);
    }
    op.step = 'BREAK THE ENEMY LINE  (' + foes.length + ' LEFT, ' + tanks.length + ' OF OUR TANKS)';
    op.guide = () => (foes[0] ? { x: foes[0].x, y: foes[0].y, label: 'ENEMY LINE' } : null);
    if (!foes.length) this.endOp(op, true);
    else if (!tanks.length && op.t > 8) this.endOp(op, false, 'OUR TANKS WERE LOST');
  }

  beginOp_gunboats(op) {
    op.total = 5; op.spawned = 0; op.waveT = 1;
  }

  tickOp_gunboats(op, dt, held) {
    if (!held) { op.step = 'ENEMY GUNBOATS ON THE WATER'; return; }
    // Once the screen holds: on a river they run upriver; on the coast or out at sea they're trying to break through.
    if (!op.where) op.where = [0.3, 0.55, 0.8].some((k) => this.riverXAt(H * k) != null) ? 'GOING UPRIVER' : this.biome === 'coast' ? 'RUNNING UP THE COAST' : 'BREAKING THROUGH';
    if ((op.waveT -= dt) <= 0 && op.spawned < op.total) {
      op.waveT = 4.5;
      const wx = this.waterX(H - 10);
      if (wx != null) { op.spawned++; op.unit('gunboat', wx + rand(-20, 20), H + 30, { vy: -46, body: 0, foe: true, turret: -Math.PI / 2 }); }
    }
    const boats = this.opUnits((g) => g.kind === 'gunboat');
    for (const b of boats) {
      const wx = this.waterX(b.y);
      if (wx != null) b.x += (wx - b.x) * Math.min(1, 1.5 * dt);
      if (b.y < -20) { b.gone = true; op.escaped++; this.popups.push({ x: b.x, y: 60, text: 'GUNBOAT GOT THROUGH', t: 0 }); }
    }
    op.step = 'STOP THE GUNBOATS ' + (op.where || 'GOING UPRIVER') + '  (' + (op.total - op.spawned + boats.length) + ' LEFT, ' + op.escaped + '/2 THROUGH)';
    op.guide = () => (boats[0] ? { x: boats[0].x, y: boats[0].y, label: 'GUNBOAT' } : null);
    if (op.escaped >= 2) this.endOp(op, false, 'GUNBOATS GOT THROUGH');
    else if (op.spawned >= op.total && !boats.length) this.endOp(op, true);
  }

  tickOp_refinery(op, dt, held) {
    const left = this.opUnits((g) => g.kind === 'oiltank' || g.kind === 'cracker');
    if (!held) { op.step = 'ENEMY REFINERY AHEAD'; return; }
    op.step = 'DESTROY THE REFINERY  (' + left.length + ' LEFT, TANKS CHAIN-EXPLODE)';
    op.guide = () => (left[0] ? { x: left[0].x, y: left[0].y, label: 'TARGET' } : null);
    if ((op.waveT -= dt) <= 0 && op.waves < 3 && op.t > 10) { op.waveT = 12; op.waves++; this.scrambles && this.scrambles.push({ t: 0.5, x: rand(200, W - 200) }); }
    if (!left.length) this.endOp(op, true);
  }

  // Oil tanks go up in a fireball and set off their neighbours a moment later.
  refineryBlast(g) {
    this.detonate(g.x, g.y, 'napalm');
    for (let k = 0; k < 4; k++) this.explode(g.x + rand(-30, 30), g.y + rand(-30, 30), 1.8, { debris: true });
    this.shake = Math.max(this.shake, 12);
    for (const o of this.ground) if (!o.dead && (o.kind === 'oiltank' || o.kind === 'cracker' || o.kind === 'flarestack') && o !== g && near(o, g, 140)) this.later(rand(0.3, 0.7), () => { if (!o.dead) { this.src = 'chain'; this.killGround(o); } });
  }

  // Friendly units on an operation fight back.
  updateAllies(dt, op) {
    for (const a of this.ground) {
      if (a.dead || !(GROUND[a.kind].ally || a.kind === 'allyaa')) continue;
      if ((a.fireT -= dt) > 0) continue;
      if (a.kind === 'allyaa') {
        let best = null, bd = 420;
        for (const e of this.air) { const d = Math.hypot(e.x - a.x, e.y - a.y); if (!e.dead && d < bd) { bd = d; best = e; } }
        a.fireT = 0.5;
        if (best) { a.turret = Math.atan2(best.y - a.y, best.x - a.x); this.allyShot(a, best, 1, true); }
        continue;
      }
      if (a.kind === 'ftruck' || GROUND[a.kind].unarmed) continue;
      const range = a.kind === 'ftank' ? 340 : 170;
      let best = null, bd = range;
      for (const e of this.ground) {
        if (e.dead || GROUND[e.kind].friendly || e.kind === 'bridge' || e.kind === 'dam' || e.y < 20) continue;
        const d = Math.hypot(e.x - a.x, e.y - a.y);
        if (d < bd) { bd = d; best = e; }
      }
      a.fireT = a.kind === 'ftank' ? rand(1.6, 2.4) : rand(0.8, 1.3);
      if (best) {
        a.turret = Math.atan2(best.y - a.y, best.x - a.x);
        this.allyShot(a, best, a.kind === 'ftank' ? 2 : 1, false);
      }
    }
  }

  allyShot(a, tgt, dmg, air) {
    const ang = Math.atan2(tgt.y - a.y, tgt.x - a.x), sp = a.kind === 'ftank' ? 420 : 520;
    (this.aShots || (this.aShots = [])).push({ x: a.x + Math.cos(ang) * 16, y: a.y + Math.sin(ang) * 16, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, tgt, dmg, air, life: Math.hypot(tgt.y - a.y, tgt.x - a.x) / sp, big: a.kind === 'ftank' });
    if (a.kind === 'ftank') this.sfx.at(a.x, a.y).thump();
  }

  updateAShots(dt) {
    if (!this.aShots) return;
    for (const s of this.aShots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if ((s.life -= dt) > 0) continue;
      s.dead = true;
      const t = s.tgt;
      if (t.dead || !near(s, t, 40)) continue;
      this.src = 'allies';
      if (s.air) { t.hp -= s.dmg; t.flash = 0.08; if (t.hp <= 0) this.killAir(t); }
      else this.damageGround(t, s.dmg);
      this.explode(s.x, s.y, s.big ? 0.5 : 0.25);
    }
    this.aShots = this.aShots.filter((s) => !s.dead);
  }

  allyHurt(g, dmg) {
    g.hp -= dmg;
    g.flash = 0.12;
    if (g.hp > 0) return;
    g.dead = true;
    this.explode(g.x, g.y, g.kind === 'commando' ? 0.4 : 1.2, { debris: g.kind !== 'commando' });
    if (g.kind !== 'commando') this.decals.push({ spr: g.kind === 'ftank' ? SPR.wreck : SPR.wreckTruck, x: g.x, y: g.y, rot: g.body, smoke: rand(2, 4), fire: rand(1, 3) });
    this.popups.push({ x: g.x, y: g.y - 30, text: 'FRIENDLY LOST', t: 0 });
  }

  drawOpWorld(ctx) {
    const op = this.op;
    if (!op || op.ended) return;
    if (op.post && !op.post.captured && !op.post.dead) text(ctx, 'ENEMY OUTPOST', op.post.x, op.post.y - 56, 14, '#ff9a6a', 'center');
    if (op.type === 'firebase' && op.base && op.baseHp != null) {
      const b = op.base, f = Math.max(0, op.baseHp / op.baseMax);
      text(ctx, 'FIREBASE', b.x, b.y - 66, 14, '#9dff7a', 'center');
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(b.x - 50, b.y - 56, 100, 8);
      ctx.fillStyle = f > 0.5 ? '#9dff7a' : f > 0.25 ? '#ffd34d' : '#ff4d3a'; ctx.fillRect(b.x - 49, b.y - 55, 98 * f, 6);
    }
    if (op.lz && op.stage === 'lz') {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
      ctx.strokeStyle = 'rgba(157,255,122,' + (0.5 + 0.5 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(op.lz.x, op.lz.y, 46, 0, TAU);
      ctx.stroke();
      text(ctx, 'LZ', op.lz.x, op.lz.y, 22, '#9dff7a', 'center');
      if (op.lzT > 0) { ctx.beginPath(); ctx.arc(op.lz.x, op.lz.y, 54, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, op.lzT)); ctx.stroke(); }
    }
    if (op.type === 'escort' && op.route != null && op.held) {
      ctx.fillStyle = 'rgba(157,255,122,0.25)';
      for (let y = (this.time * 60) % 60; y < H; y += 60) {
        const rx = this.routeX(op, y);
        ctx.beginPath();
        ctx.moveTo(rx, y - 10); ctx.lineTo(rx + 10, y + 4); ctx.lineTo(rx - 10, y + 4);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // A green chevron over friendly units so they read apart from the enemy.
  allyMark(ctx, g) {
    const y = g.y - g.r - 12 + Math.sin(this.time * 5) * 2;
    ctx.fillStyle = '#9dff7a';
    ctx.beginPath();
    ctx.moveTo(g.x - 7, y - 4); ctx.lineTo(g.x, y + 3); ctx.lineTo(g.x + 7, y - 4); ctx.lineTo(g.x + 7, y - 1); ctx.lineTo(g.x, y + 6); ctx.lineTo(g.x - 7, y - 1);
    ctx.closePath();
    ctx.fill();
  }

  // The operation panel, in the middle of the header strip (x0..x1).
  drawOpPanel(ctx, x0, x1) {
    const op = this.op;
    if (!op || this.attract) return;
    const w = x1 - x0, cx = (x0 + x1) / 2, y = 44;
    const step = op.step || '';
    let lines = [step];
    if (textWidth(step, 14) > w - 20) {
      let cut = step.lastIndexOf(' ', Math.floor(step.length / 2) + 6);
      if (cut < 1) cut = Math.floor(step.length / 2);
      lines = [step.slice(0, cut).trim(), step.slice(cut).trim()];
    }
    ctx.strokeStyle = op.ended ? (op.ok ? '#9dff7a' : '#ff4d3a') : '#ffd34d';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0 + 1, y + 1, w - 2, 70);
    text(ctx, 'OPERATION: ' + op.title, cx, y + 14, 16, '#ffd34d', 'center');
    if (op.held && !op.ended && Math.floor(this.time * 2) % 2 === 0) text(ctx, 'HALTED', x1 - 8, y + 14, 8, '#ff9a4a', 'right');
    const col = op.ended ? (op.ok ? '#9dff7a' : '#ff6a4a') : '#ffffff';
    lines.forEach((l, i) => text(ctx, l, cx, y + (lines.length > 1 ? 36 : 44) + i * 18, 14, col, 'center'));
  }


  // ------------------------------------------------------------ avalanches

  openTile(t) { return t === 'grass' || (t === 'tree' && this.biome === 'jungle'); }

  // Jungle canopy: units under the trees stay hidden until you're close or they give themselves away by firing.
  hidden(g) {
    if (g.revealT > 0 || GROUND[g.kind].friendly || g.kind === 'bridge') return false;
    // Camouflage nets hide what's under them until you're close.
    if (g.net && !g.netGone) { const p = this.player; return !(p && Math.hypot(p.x - g.x, p.y - g.y) < 190); }
    if (this.biomeAtY(g.y) !== 'jungle' || this.terrainAt(g.x, g.y) !== 'tree') return false;
    const p = this.player;
    return !(p && Math.hypot(p.x - g.x, p.y - g.y) < 170);
  }

  biomeAtY(y) { const r = this.rows.find((q) => y >= q.y && y < q.y + ROW_PX); return r ? r.info.biome : this.biome; }

  startAvalanche(x, y) {
    if (this.avalanches.length || (this.avalancheCd || 0) > this.time) return;
    this.avalancheCd = this.time + 6;
    this.avalanches.push({ x, y0: y, front: y, t: 0, painted: new Set() });
    this.popups.push({ x, y: y - 50, text: 'AVALANCHE!', t: 0 });
    this.sfx.at(x, y).flood();
    this.shake = Math.max(this.shake, 8);
  }

  updateAvalanches(dt) {
    for (const a of this.avalanches) {
      a.t += dt;
      a.y0 += this.scroll * dt;
      a.front += (this.scroll + 280 - a.t * 60) * dt;
      const len = a.front - a.y0, w = 160 + len * 0.55;
      this.src = 'avalanche';
      for (const g of this.ground) {
        if (g.dead || GROUND[g.kind].friendly || ['bridge', 'dam', 'pylon', 'powerplant', 'tower', 'hangar'].includes(g.kind)) continue;
        if (Math.abs(g.x - a.x) < w / 2 && g.y > a.y0 - 10 && g.y < a.front) {
          if (GROUND[g.kind].hp > 4) this.damageGround(g, 2); else this.killGround(g);
        }
      }
      for (let k = 0; k < 6; k++) this.parts.push({ type: 'smoke', x: a.x + rand(-w / 2, w / 2), y: a.front + rand(-10, 10), vx: rand(-20, 20), vy: rand(-30, 10), life: rand(0.6, 1.2), t: 0, size: rand(10, 20), col: '238,244,250' });
      for (const row of this.rows) {
        if (row.y + ROW_PX / 2 > a.front || row.y + ROW_PX / 2 < a.y0 || a.painted.has(row.info.i)) continue;
        a.painted.add(row.info.i);
        const j = hash01(row.info.i, 7) * 60 - 30, j2 = hash01(row.info.i, 9) * 60 - 30;
        this.paintSnow(row, a.x - w / 2 + j, a.x + w / 2 + j2);
      }
      if (len > 520 || a.front > H + 60 || a.t > 4) a.done = true;
    }
    this.avalanches = this.avalanches.filter((a) => !a.done);
  }

  // Bury a strip of a terrain row under fresh snow.
  paintSnow(row, x0, x1) {
    const ctx = row.canvas.getContext('2d');
    const a0 = Math.max(0, Math.floor(x0 / S)), a1 = Math.min(ART_W - 1, Math.ceil(x1 / S));
    if (a1 <= a0) return;
    const img = ctx.getImageData(a0, 0, a1 - a0 + 1, TILE), d = img.data, w = a1 - a0 + 1;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < w; x++) {
      const edge = Math.min(x, w - 1 - x);
      const n = hash01(a0 + x, row.info.i * 16 + y);
      if (edge < 14 && n * 14 > edge) continue;
      const k = (y * w + x) * 4, c = n < 0.15 ? [214, 224, 238] : n > 0.9 ? [250, 252, 255] : [236, 242, 250];
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2];
    }
    ctx.putImageData(img, a0, 0);
  }

  // ------------------------------------------------------------ guidance

  // Where the player should go next: a pad when carrying soldiers, our soldiers when carrying a crate, or the operation's goal.
  guideTarget() {
    const p = this.player;
    if (!p || !p.alive || this.state !== 'playing' || this.attract) return null;
    if (this.op && this.op.guide) { const g = this.op.guide(); if (g) return g; }
    const nearest = (f) => { let best = null, bd = Infinity; for (const g of this.ground) { if (!g.dead && f(g)) { const d = Math.hypot(g.x - p.x, g.y - p.y); if (d < bd) { bd = d; best = g; } } } return best; };
    if (p.passengers > 0) { const t = nearest((g) => g.kind === 'pad'); return t ? { x: t.x, y: t.y, label: 'LAND ON THE PAD' } : { x: p.x, y: -40, label: 'PAD AHEAD' }; }
    if (p.carry && p.carry.kind === 'crate') { const t = nearest((g) => g.kind === 'survivor'); return t ? { x: t.x, y: t.y, label: 'DROP THE CRATE HERE' } : { x: p.x, y: -40, label: 'OUTPOST AHEAD' }; }
    return null;
  }

  drawGuide(ctx) {
    const t = this.guideTarget(), p = this.player;
    if (!t) return;
    const pulse = 0.6 + 0.4 * Math.sin(this.time * 8);
    // Enemies to attack are marked red; places to go and friendlies stay green.
    const foe = t.foe || FOE_LABELS.has(t.label);
    const rgb = foe ? '255,90,70' : '157,255,122', solid = foe ? '#ff6a4a' : '#9dff7a';
    const onScreen = t.y > 50 && t.y < H - 50 && t.x > 0 && t.x < W;
    ctx.strokeStyle = 'rgba(' + rgb + ',' + pulse.toFixed(2) + ')';
    ctx.lineWidth = 3;
    if (onScreen) {
      const r = 30 + 6 * pulse;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(t.x + sx * r, t.y + sy * (r - 12));
        ctx.lineTo(t.x + sx * r, t.y + sy * r);
        ctx.lineTo(t.x + sx * (r - 12), t.y + sy * r);
        ctx.stroke();
      }
      text(ctx, t.label, t.x, t.y - 44, 14, solid, 'center');
    }
    // Arrow from the gunship towards the goal.
    const a = Math.atan2(clamp(t.y, 30, H - 30) - p.y, clamp(t.x, 30, W - 30) - p.x);
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d < 90) return;
    const ax = p.x + Math.cos(a) * 64, ay = p.y + Math.sin(a) * 64;
    ctx.fillStyle = 'rgba(' + rgb + ',' + pulse.toFixed(2) + ')';
    ctx.beginPath();
    ctx.moveTo(ax + Math.cos(a) * 14, ay + Math.sin(a) * 14);
    ctx.lineTo(ax + Math.cos(a + 2.4) * 12, ay + Math.sin(a + 2.4) * 12);
    ctx.lineTo(ax + Math.cos(a - 2.4) * 12, ay + Math.sin(a - 2.4) * 12);
    ctx.closePath();
    ctx.fill();
    if (!onScreen) text(ctx, t.label, clamp(t.x, 120, W - 120), 70, 14, solid, 'center');
  }

  // ------------------------------------------------------------ spreading fires

  igniteAt(x, y, gen = 0) {
    const row = this.rows.find((r) => y >= r.y && y < r.y + ROW_PX);
    if (!row) return;
    this.igniteTile(row, Math.floor(x / ROW_PX), gen);
  }

  igniteTile(row, col, gen) {
    if (!row || col < 0 || col >= row.info.tiles.length) return;
    const t = row.info.tiles[col];
    if (!FLAMMABLE[t] || (t === 'field' && row.info.biome === 'snow')) return;
    const key = row.info.i + ':' + col;
    if (this.burning.has(key) || this.burnt.has(key)) return;
    this.burning.set(key, { i: row.info.i, col, t: 0, life: FLAMMABLE[t] * rand(0.8, 1.3), gen, spreadT: rand(0.6, 1.2), tickT: 0 });
  }

  updateBurning(dt) {
    this.fireSpots.length = 0;
    this.src = 'fire';
    if (!this.burning.size) return;
    const rowsByI = new Map(this.rows.map((r) => [r.info.i, r]));
    const wind = (this.weather && this.weather.wind) || 0;
    const wet = this.weather && (this.weather.type === 'rain' || this.weather.type === 'storm') ? 0.5 : 1;
    for (const [key, b] of this.burning) {
      const row = rowsByI.get(b.i);
      if (!row) { this.burning.delete(key); continue; }
      b.t += dt;
      const cx = b.col * ROW_PX + ROW_PX / 2, cy = row.y + ROW_PX / 2;
      const k = Math.max(0, Math.min(1, b.t / 0.6, (b.life - b.t) / 1.2));
      if (k > 0.3) this.fireSpots.push({ x: cx, y: cy });
      if (Math.random() < dt * 30 * k) this.parts.push({ type: 'spark', x: cx + rand(-20, 20), y: cy + rand(-18, 18), vx: rand(-10, 10) + wind * 0.3, vy: rand(-70, -30), life: rand(0.25, 0.55), t: 0, size: S * (Math.random() < 0.4 ? 2 : 1), col: pick(FIRE), ground: true });
      if (Math.random() < dt * 4 * k) this.parts.push({ type: 'smoke', x: cx + rand(-14, 14), y: cy, vx: rand(5, 20) + wind * 0.5, vy: rand(-40, -20), life: rand(1.2, 2), t: 0, size: rand(10, 16) });
      if ((b.spreadT -= dt) <= 0) {
        b.spreadT = rand(0.7, 1.2);
        if (b.gen < 7 && b.t > 1.2 && Math.random() < 0.6 * wet) {
          let [dc, di] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
          if (Math.abs(wind) > 20 && Math.random() < 0.5) { dc = Math.sign(wind); di = 0; }
          this.igniteTile(rowsByI.get(b.i + di), b.col + dc, b.gen + 1);
        }
      }
      if ((b.tickT -= dt) <= 0) {
        b.tickT = 0.5;
        for (const g of this.ground) {
          if (g.dead || g.line) continue;
          const dx = g.x - cx, dy = g.y - cy, d = Math.hypot(dx, dy);
          if (g.kind === 'soldier' && d < 100 && d > 1 && !(g.fleeT > 0)) {
            g.baseVx = g.vx; g.baseVy = g.vy;
            g.vx = (dx / d) * 60; g.vy = (dy / d) * 45; g.fleeT = 1.6;
          }
          if (d < 34 && GROUND[g.kind].soft && g.kind !== 'boat' && !GROUND[g.kind].friendly) this.damageGround(g, 1);
          if (d < 30 && g.kind === 'drum') this.damageGround(g, 1);
        }
      }
      if (b.t >= b.life) {
        this.burning.delete(key);
        this.burnt.add(key);
        if (row.info.tiles[b.col] === 'house') this.hitBuildings(cx, cy, 4, true, 2);
        else row.info.tiles[b.col] = 'burnt';
        scorch(row, cx / S, (cy - row.y) / S, 9, ++this.blastSeed * 1.7);
      }
    }
  }

  fireAhead(g) {
    if (!this.fireSpots.length) return false;
    const q = this.linePos(g.line, g.s + g.dir * 55);
    return this.fireSpots.some((f) => Math.abs(f.x - q.x) < 70 && Math.abs(f.y - q.y) < 70);
  }

  // ------------------------------------------------------------ winch

  updateWinch(dt) {
    const p = this.player;
    if (!p || !p.alive) { if (p) p.carry = null; return; }
    const inp = this.input;
    const release = inp.pressed.has('KeyR') || inp.pressed.has('PadX');
    if (p.winchCd > 0) p.winchCd -= dt;
    if (p.carry) {
      const c = p.carry;
      // The load swings below the gunship on its cable.
      c.vx += ((p.x - c.x) * 16 - c.vx * 3.4) * dt;
      c.vy += ((p.y + 48 - c.y) * 16 - c.vy * 3.4) * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (release) {
        p.carry = null;
        p.winchCd = 1.8; // don't grab the drum next to the one just dropped
        this.drops.push({ kind: c.kind, x: c.x, y: c.y, vx: c.vx * 0.4, t: 0 });
        this.sfx.whoosh();
      }
      return;
    }
    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    for (const g of this.ground) {
      if (!GROUND[g.kind].lift || g.dead || g.gone) continue;
      if (p.winchCd > 0) { g.hookT = 0; continue; }
      if (!this.winchHint && g.y > 80 && g.y < H - 200) {
        this.winchHint = true;
        this.popups.push({ x: g.x, y: g.y - 40, text: 'HOVER OVER IT TO HOOK IT, R TO DROP', t: 0 });
      }
      if (near(g, p, 34) && speed < 170) {
        g.hookT = (g.hookT || 0) + dt;
        if (g.hookT > 0.5) {
          g.gone = true;
          p.carry = { kind: g.kind, x: g.x, y: g.y, vx: 0, vy: 0 };
          this.sfx.lock();
          this.popups.push({ x: p.x, y: p.y - 44, text: g.kind === 'crate' ? 'CRATE HOOKED: R DROPS IT BY OUR SOLDIERS' : 'DRUM HOOKED: R DROPS IT ON THE ENEMY', t: 0 });
          break;
        }
      } else g.hookT = 0;
    }
  }

  updateDrops(dt) {
    for (const d of this.drops) {
      d.t += dt;
      d.x += d.vx * dt;
      d.y += this.scroll * dt;
      if (d.t < 0.55) continue;
      d.dead = true;
      if (this.terrainAt(d.x, d.y + 10) === 'water') { this.splash(d.x, d.y + 10); continue; }
      if (d.kind === 'drum') { this.detonate(d.x, d.y + 10, 'drum'); continue; }
      const friends = this.ground.filter((g) => g.kind === 'survivor' && !g.dead && near(g, d, 120));
      if (friends.length) {
        this.addScore(1000, d.x, d.y - 30, 'SUPPLIES DELIVERED');
        this.sfx.bonus && this.sfx.bonus();
        for (const g of friends) g.supplied = 2;
      } else this.addGround('crate', d.x, d.y + 10);
    }
    this.drops = this.drops.filter((d) => !d.dead);
  }

  drawLoads(ctx) {
    const p = this.player;
    const draw = (kind, x, y, sc) => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(x - 9 * sc + 10, y - 9 * sc + 14, 18 * sc, 18 * sc);
      if (kind === 'drum') this.drawDrum(ctx, x, y, false, sc);
      else this.drawCrate(ctx, x, y, false, sc);
    };
    for (const d of this.drops) draw(d.kind, d.x, d.y + d.t * 18, 1.25 - d.t * 0.45);
    if (p && p.alive && p.carry) {
      const c = p.carry;
      ctx.strokeStyle = '#1e1e1a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + 4);
      ctx.lineTo(c.x, c.y - 8);
      ctx.stroke();
      draw(c.kind, c.x, c.y, 1.25);
      text(ctx, 'R: DROP', p.x, p.y + 78, 12, '#fff3b0', 'center');
    }
  }

  drawDrum(ctx, x, y, flash, sc = 1) {
    const u = 3 * sc;
    ctx.fillStyle = flash ? '#ffffff' : '#8e2a1c';
    ctx.fillRect(x - 2 * u, y - 3 * u, 4 * u, 6 * u);
    ctx.fillRect(x - 3 * u, y - 2 * u, 6 * u, 4 * u);
    ctx.fillStyle = '#c4473a';
    ctx.fillRect(x - 2 * u, y - 2 * u, 4 * u, u);
    ctx.fillStyle = '#e8c23a';
    ctx.fillRect(x - 3 * u, y, 6 * u, u);
    ctx.fillStyle = '#3a120c';
    ctx.fillRect(x + u * 0.5, y - u * 1.5, u, u);
  }

  drawCrate(ctx, x, y, flash, sc = 1) {
    const u = 3 * sc;
    ctx.fillStyle = flash ? '#ffffff' : '#94703f';
    ctx.fillRect(x - 3.5 * u, y - 3.5 * u, 7 * u, 7 * u);
    ctx.fillStyle = '#6a4c28';
    ctx.fillRect(x - 3.5 * u, y - 3.5 * u, 7 * u, u);
    ctx.fillRect(x - 3.5 * u, y + 2.5 * u, 7 * u, u);
    ctx.fillRect(x - 0.5 * u, y - 3.5 * u, u, 7 * u);
    ctx.fillStyle = '#e8e8e0';
    ctx.fillRect(x - 2.5 * u, y - 2.5 * u, 2 * u, 2 * u);
    ctx.fillStyle = '#c8372a';
    ctx.fillRect(x - 2 * u, y - 2 * u, u, u);
  }

  spawnFormation(x0, amp, speed, n) {
    const fid = ++this.fidSeq;
      this.formations.set(fid, { n, killed: 0 });
      for (let k = 0; k < n; k++) {
        this.air.push({ kind: 'jet', mode: 'sweep', fid, t: -k * 0.32, x0, amp, speed, x: -999, y: -999, hp: 1, active: false });
      }
  }

  // Where to start traffic on a line heading dir: somewhere along a straight road, or near the entry of a winding one.
  lineSpawnS(L, dir) {
    let s;
    if (L.segs.length === 1) s = L.len * (dir > 0 ? rand(0.1, 0.5) : rand(0.5, 0.9));
    else {
      // Start a little before the first bend so you see them take it.
      const first = dir > 0 ? L.segs[0] : L.segs[L.segs.length - 1];
      const back = Math.min(first.len * 0.8, rand(120, 420));
      s = dir > 0 ? first.len - back : L.len - first.len + back;
    }
    const cut = this.blockedCut(L, s);
    if (cut) s = dir > 0 ? cut.s1 + 40 : cut.s0 - 40;
    return s >= 0 && s <= L.len ? s : null;
  }

  // Plan a run of pylons from (x0, row i) to the far side, climbing a few rows; sometimes with a substation on it.
  planPowerLine(i, x0, toRight, origin = null) {
    const I1 = i + 2 + Math.floor(Math.random() * 8);
    const X1 = toRight ? W + 60 : -60;
    const dyPx = (I1 - i) * ROW_PX;
    const n = Math.max(2, Math.round(Math.hypot(X1 - x0, dyPx) / 175));
    const subAt = Math.random() < 0.55 ? 1 + Math.floor(Math.random() * (n - 1)) : -1;
    const pl = { id: ++this.fidSeq, ang: Math.atan2(-dyPx, X1 - x0), pylons: [], group: this.newGroup('POWER LINE DOWN', true) };
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const q = { x: x0 + (X1 - x0) * t, I: i + (I1 - i) * t, kind: k === subAt ? 'substation' : 'pylon', obj: null, placed: false };
      if (k === 0 && origin) { q.obj = origin; q.placed = true; }
      pl.pylons.push(q);
    }
    this.powerLines.push(pl);
  }

  spawnConvoy(L) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const n = 2 + Math.floor(Math.random() * (1 + Math.min(3, this.sector)));
    const speed = rand(40, 55);
    const lead = this.lineSpawnS(L, dir);
    if (lead == null) return;
    const group = this.newGroup('CONVOY WIPED OUT');
    for (let k = 0; k < n; k++) {
      const kind = k === n - 1 && this.unlocked('samtruck') && Math.random() < 0.35 ? 'samtruck' : k === n - 1 && Math.random() < 0.4 ? 'supply' : k === 0 && Math.random() < 0.5 ? 'jeep' : 'truck';
      this.addOnLine(kind, L, lead - dir * k * 64, dir, speed, { group, troops: kind === 'truck' && Math.random() < 0.6 });
    }
  }

  // A train: locomotive plus a mix of wagons, rolling in from one end of the line.
  spawnTrain(L) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const n = 4 + Math.floor(Math.random() * 4);
    const id = ++this.fidSeq;
    const s0 = dir > 0 ? 0 : L.len;
    const cars = this.unlocked('gunCars') ? [['boxcar', 4], ['tanker', 3], ['flatcar', 2], ['aacar', 2]] : [['boxcar', 4], ['tanker', 3]];
    const group = this.newGroup('WHOLE TRAIN DESTROYED');
    for (let k = 0; k < n; k++) {
      const kind = k === 0 ? 'loco' : weighted(cars);
      this.addOnLine(kind, L, s0 - dir * k * 72, dir, 75, { rail: true, trainId: id, group });
    }
  }

  spawnTroops(x, y, vx = rand(-12, 12), vy = rand(-6, 6)) {
    // A section of 6-9 moving as one loose group.
    const n = 6 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      this.addGround('soldier', x + rand(-38, 38), y + rand(-28, 28), { vx, vy, baseVx: vx, baseVy: vy, fireT: rand(1, 4) });
    }
  }

  // An infantry company: a big loose crowd of soldiers crossing open ground. Carpet-bomb it with cluster.
  spawnCompany(x, y) {
    x = clamp(x, 220, W - 220);
    const group = this.newGroup('COMPANY WIPED OUT');
    const n = 18 + Math.floor(Math.random() * 10), vx = rand(-10, 10), vy = rand(4, 12);
    for (let k = 0; k < n; k++) {
      this.addGround('soldier', x + rand(-140, 140), y + rand(-90, 40), { vx, vy, baseVx: vx, baseVy: vy, fireT: rand(2, 7), lazy: true, group });
    }
    if (!this.companyHint) {
      this.companyHint = true;
      this.popups.push({ x, y: 140, text: 'INFANTRY COMPANY: CARPET-BOMB IT WITH CLUSTER', t: 0 });
    }
  }

  // An armoured column: three tanks in a wedge behind a scout jeep, all advancing together.
  spawnArmor(x, y) {
    x = clamp(x, 140, W - 140);
    const vy = rand(14, 24);
    const group = this.newGroup('ARMOUR WIPED OUT');
    this.addGround('jeep', x, y + 80, { vy, body: Math.PI, group });
    this.addGround('tank', x, y, { vy, body: Math.PI, group });
    this.addGround('tank', x - 64, y - 50, { vy, body: Math.PI, group });
    this.addGround('tank', x + 64, y - 50, { vy, body: Math.PI, group });
  }

  // A fortified position: bunker flanked by AA guns, with radar or a SAM and a fuel store.
  spawnCompound(x, y) {
    x = clamp(x, 170, W - 170);
    const ok = (px, py) => { const t = this.terrainAt(px, py); return t !== 'water' && t !== 'shore' && t !== 'road' && t !== 'bridge'; };
    const parts = [['bunker', 0, 0], ['aa', -88, 12], ['aa', 88, 12], [Math.random() < 0.5 ? 'radar' : 'sam', 0, -72], ['fuel', Math.random() < 0.5 ? -150 : 150, -40]];
    const group = this.newGroup('COMPOUND DESTROYED');
    for (const [k, dx, dy] of parts) if (ok(x + dx, y + dy)) this.addGround(k, x + dx, y + dy, { group });
  }

  spawnJeep(x, y) {
    const a = rand(0, TAU);
    this.addGround('jeep', x, y, { vx: Math.cos(a) * 60, vy: Math.sin(a) * 40, roam: true });
  }

  // Screen x of the river centre at screen y, or null where there is no river.
  riverXAt(y) {
    const row = this.rows.find((r) => y >= r.y && y < r.y + ROW_PX);
    if (!row) return null;
    const py = (y - row.y) / S;
    // Rivers only exist where the terrain draws them: none on the coast or ocean, narrower in the desert and canyon.
    const b = row.info.biome;
    if (b === 'coast' || b === 'ocean') return null;
    const rv = this.terrain.riverAt((row.info.i * TILE + (TILE - 1 - py)) / TILE);
    const hw = rv.hw * (b === 'desert' ? 0.6 : b === 'canyon' ? 0.4 : 1);
    return hw > 6 ? rv.c * S : null;
  }

  addGround(kind, x, y, extra = {}) {
    const st = GROUND[kind];
    if (extra.group && this.groups.has(extra.group)) this.groups.get(extra.group).total++;
    const g = {
      kind, x, y, hp: st.hp, r: st.r, vx: 0, vy: 0, body: 0, turret: Math.PI / 2,
      fireT: rand(0.6, 1.8), burst: 0, burstT: 0, flash: 0, spin: rand(0, TAU), fxT: 0, ...extra,
    };
    // Every unit starts where it belongs: boats on water, everything else on dry land. Above the loaded
    // rows the ground isn't known yet, so the check waits until the unit's row has scrolled in.
    if (this.terrainAt(x, y) != null) this.placeFix(g);
    else if (x >= 0 && x <= W && this.placeDomain(g)) g.placeCheck = true;
    this.ground.push(g);
    return g;
  }

  // Vehicles stop at the water's edge; boats turn back before they run aground. Landing craft and
  // hovercraft are meant to come ashore, so they're left alone.
  keepDomain(g, ox, dt) {
    const dom = g.dom ?? (g.dom = (g.kind === 'lander' || g.kind === 'flander' ? null : this.placeDomain(g)) || 'none');
    if (dom === 'none') return;
    const t = this.terrainAt(g.x, g.y);
    if (t == null || this.fits(dom, t)) return;
    g.x = ox;
    g.y -= g.vy * dt;
    if (dom === 'water') { g.vx = -g.vx; g.vy = -g.vy; g.body = (g.body || 0) + Math.PI; }
    else { g.vx = 0; g.vy = 0; if (g.baseVx != null) { g.baseVx = 0; g.baseVy = 0; } }
  }

  // Water craft sit on open water, shallows or a ford; everything else on anything but open water.
  fits(dom, t) { return dom === 'water' ? t === 'water' || t === 'shore' || t === 'ford' : t !== 'water'; }

  // Where a kind of unit may stand: 'water', 'land', or null for anything placed on purpose
  // (bridges, dams, set pieces, amphibious craft, things in the air, things carried or dropped).
  placeDomain(g) {
    const k = g.kind, st = GROUND[k];
    if (WATER_KINDS.has(k)) return 'water';
    if (st.scenery || st.lift || FREE_PLACE.has(k) || (g.z || 0) > 0 || g.carried || g.line || g.routed) return null;
    return 'land';
  }

  // Move a unit sideways to the nearest spot that suits it, clear of the wrong terrain across its width.
  // A unit with nowhere suitable nearby (a boat far from water, a soldier out on the open ocean) is not placed at all.
  placeFix(g) {
    const dom = this.placeDomain(g);
    if (!dom) return;
    const r = Math.min(40, (g.r || 10) * 0.8);
    const ok = (x) => {
      if (x < 8 || x > W - 8) return false;
      for (const dx of r > 6 ? [-r, 0, r] : [0]) {
        const t = this.terrainAt(clamp(x + dx, 0, W - 1), g.y);
        if (t == null) continue;
        if (!this.fits(dom, t)) return false;
      }
      return true;
    };
    if (ok(g.x)) return;
    for (let k = 1; k <= 60; k++) {
      for (const s of [1, -1]) {
        const x = g.x + s * k * 12;
        if (ok(x)) { g.x = x; return; }
      }
    }
    g.gone = true;
  }

  // After the boss is beaten, the area is quiet until the next sector begins: no new enemies of any kind.
  calm() { return this.phase === 'clear' || !!(this.boss && this.boss.dying > 0); }

  // The moment the boss falls, whatever enemies are left go up with it (no points: the fight is over).
  clearEnemies() {
    for (const a of this.air) if (!a.dead) { if (a.y > -40 && a.y < H + 40) this.explode(a.x, a.y, 0.8); a.dead = true; }
    this.air = this.air.filter((a) => !a.dead);
    for (const g of this.ground) {
      if (g.dead || g.gone || GROUND[g.kind].friendly || g.kind === 'bridge') continue;
      const fights = GROUND[g.kind].cd < 99 || g.kind === 'samtruck' || g.kind === 'soldier' || VEHICLES.has(g.kind) || g.foe;
      if (!fights || g.line && (g.kind === 'boxcar' || g.kind === 'tanker' || g.kind === 'flatcar')) continue;
      if (g.y > -40 && g.y < H + 40) this.explode(g.x, g.y, g.kind === 'soldier' ? 0.4 : 0.9);
      g.gone = true;
    }
    this.scrambles = [];
    this.eShots = this.eShots.filter((s) => s.ally);
    this.rockets = [];
    this.bursts = [];
  }

  // ------------------------------------------------------------ intensity director
  // The fighting comes in waves: a build-up (more and more enemies), a peak (the screen is busy), then a short
  // breather before the next build-up. Each wave in a sector is a little hotter than the last, and later sectors
  // start hotter. The fairness cap on incoming fire (shotBudget) still applies, however busy it gets.
  surge() {
    const w = this.wave;
    if (!w || this.state !== 'playing' || this.attract) return 1;
    if (w.phase === 'build') return 1 + 1.3 * Math.min(1, w.t / w.dur);
    if (w.phase === 'peak') return 2.5;
    return 0.15;
  }

  // Enemies that can shoot at you, on screen or about to be (not ones scrolling away off the bottom).
  // A soldier counts a third, so a squad reads as about two threats; jets in a formation count half each.
  threatsNow() {
    let n = 0;
    for (const a of this.air) if (!a.dead && a.y > -120 && a.y < H * 0.85) n += a.kind === 'jet' && a.mode !== 'dive' ? 0.5 : 1;
    for (const g of this.ground) if (!g.dead && !g.gone && !GROUND[g.kind].friendly && (GROUND[g.kind].cd < 99 || g.kind === 'samtruck') && g.y > -60 && g.y < H * 0.75) n += g.kind === 'soldier' ? 0.34 : 1;
    return n;
  }

  // How many threats the director wants about right now: none in a breather, a few early in a sector,
  // rising wave by wave and sector by sector.
  wantThreats() {
    const w = this.wave;
    if (!w || w.phase === 'relief') return 0;
    const base = Math.min(9, 2 + 0.7 * (this.sector - 1) + 0.6 * Math.min(4, w.n)) * this.diff().spawn;
    const k = w.phase === 'peak' ? 1.6 : 0.6 + 0.7 * Math.min(1, w.t / w.dur);
    return Math.round(base * k * (this.op && !this.op.ended ? 0.5 : 1));
  }

  directWaves(dt) {
    if (this.attract || this.state !== 'playing' || this.boss || this.phase === 'boss' || this.phase === 'warning' || this.calm()) { this.wave = null; return; }
    let w = this.wave;
    if (!w || w.sector !== this.sector) w = this.wave = { sector: this.sector, n: 0, phase: 'build', t: 0, dur: 14, fillT: 2 };
    w.t += dt;
    if (w.phase === 'build' && w.t >= w.dur) Object.assign(w, { phase: 'peak', t: 0, dur: rand(9, 13) + Math.min(5, w.n) });
    else if (w.phase === 'peak' && w.t >= w.dur) Object.assign(w, { phase: 'relief', t: 0, dur: rand(5, 7) });
    else if (w.phase === 'relief' && w.t >= w.dur) Object.assign(w, { phase: 'build', t: 0, dur: rand(14, 20), n: w.n + 1 });
    // Keep enough on screen: if it's too quiet for this point in the wave, bring something in now.
    if ((w.fillT -= dt) > 0) return;
    if (this.threatsNow() >= this.wantThreats()) return;
    w.fillT = w.phase === 'peak' ? 0.7 : 1.4;
    const airShare = this.op && !this.op.ended ? 0.6 : 0.45;
    if (Math.random() < airShare && this.air.length < this.airCap()) {
      const r = Math.random();
      let type = r < 0.35 ? 'dive' : r < 0.6 ? 'heli' : r < 0.8 ? 'formation' : r < 0.9 ? 'pincer' : 'transport';
      if (!this.unlocked(type)) type = Math.random() < 0.5 ? 'dive' : 'heli';
      this.spawnAir(type);
    } else if (this.groundThreats() < this.groundCap()) {
      // Ground units arrive in the rows just above the screen, so they scroll in rather than pop up.
      const rows = this.rows.filter((r) => r.y < -ROW_PX * 0.5 && !r.info.road && !r.info.rail);
      let placed = false;
      for (const r of rows.sort(() => Math.random() - 0.5)) if ((placed = this.randomGround(r.info, r.y + ROW_PX / 2))) break;
      // Out at sea (or where there's no open ground), a boat comes in instead.
      if (!placed) {
        const r = this.rows.filter((q) => q.y < -ROW_PX * 0.5 && q.info.tiles.includes('water'))[0];
        if (r) {
          const cols = []; r.info.tiles.forEach((t, c) => { if (t === 'water' && c > 1 && c < 25) cols.push(c); });
          if (cols.length) this.addGround(this.sector > 1 && Math.random() < 0.35 ? 'gunboat' : 'boat', (pick(cols) * TILE + 8) * S, r.y + ROW_PX / 2, { vy: -20, body: 0, atSea: true, turret: -Math.PI / 2 });
        }
      }
    }
  }

  directAir(dt) {
    this.airT -= dt;
    if (this.airT > 0) return;
    if (this.calm()) { this.airT = 1; return; }
    const mul = this.diff().spawn * this.dev.airMul * (this.airDownSector === this.sector ? 0.55 : 1);
    if (mul <= 0) { this.airT = 1; return; }
    if (this.air.length >= this.airCap()) { this.airT = 1; return; }
    const r = Math.random();
    let type = r < 0.32 ? 'dive' : r < 0.58 ? 'formation' : r < 0.7 ? 'pincer' : r < 0.86 ? 'heli' : 'transport';
    if (!this.unlocked(type)) type = Math.random() < 0.5 ? 'dive' : 'heli';
    this.spawnAir(type);
    this.airT = rand(2.6, 4.4) / (this.heat() * mul);
  }

  spawnAir(type) {
    if (this.calm() && !this.attract) return;
    const s = this.sector;
    if (type === 'dive') {
      const n = 1 + (Math.random() < Math.min(0.6, 0.2 * (s - 1)) ? 1 : 0);
      for (let k = 0; k < n; k++) {
        this.air.push({ kind: 'jet', mode: 'dive', x: rand(80, W - 80), y: -40 - k * 90, vx: 0, vy: rand(250, 310), hp: 1, fired: false });
      }
    } else if (type === 'pincer') {
      // Two formations come in from opposite sides and cross in the middle.
      const amp = rand(200, 260);
      this.spawnFormation(W * 0.22, amp, 210, 4);
      this.spawnFormation(W * 0.78, -amp, 210, 4);
    } else if (type === 'transport') {
      this.air.push({ kind: 'transport', x: rand(200, W - 200), y: -90, ty: rand(200, 360), hp: 8, t: 0, phase: 'in', hover: 0, vx: 0, vy: 120, fireT: 1.5, rot: Math.PI });
    } else if (type === 'formation') {
      this.spawnFormation(rand(320, W - 320), rand(140, 260) * (Math.random() < 0.5 ? -1 : 1), rand(200, 240), Math.min(7, 2 + s));
    } else if (type === 'heli') {
      this.air.push({
        kind: 'heli', x: rand(150, W - 150), y: -50, ty: rand(120, 240), hp: 4, t: 0,
        fireT: 1.4, burst: 0, burstT: 0, life: rand(8, 11), phase: rand(0, TAU), vx: 0, vy: 0,
      });
    }
  }

  // ------------------------------------------------------------ update

  startPressed() {
    const inp = this.input;
    return inp.consumeClick() || inp.consumeKey('Enter') || inp.consumeKey('Space') || inp.consumeKey('PadA') || inp.consumeKey('PadStart');
  }

  update(dt) {
    this.time += dt;
    const inp = this.input;
    this.travel = (this.travel || 0) + this.scroll * dt;
    this.sfx.listener = this.player && this.player.alive ? this.player : { x: W / 2, y: H * 0.7 };
    if (this.music) this.music.play(this.state === 'title' || this.attract || this.state === 'gameover' ? 'title' : this.boss ? 'boss' : AREA_SONG[this.biome] || 'run');
    const pl = this.player;
    this.sfx.rotor(this.state === 'playing' && !this.attract && pl && pl.alive, (pl ? Math.min(1, Math.hypot(pl.vx, pl.vy) / 500) : 0) + 0.25 * this.level('engines'));
    if (inp.consumeKey('KeyM')) this.sfx.toggleMute();
    this.shake = Math.max(0, this.shake - 22 * dt);

    if (this.state === 'title') {
      this.scrollWorld(dt);
      this.idleT += dt;
      if (this.startPressed()) {
        this.sfx.unlock();
        this.start();
      } else if (this.idleT > ATTRACT_IDLE) {
        this.startAttract();
      }
      return;
    }
    if (this.state === 'paused') {
      if (inp.consumeKey('KeyP') || inp.consumeKey('Escape') || inp.consumeKey('PadStart') || inp.consumeClick()) this.state = 'playing';
      inp.lockLost = false;
      return;
    }
    if (this.state === 'gameover') {
      this.goT += dt;
      this.updateWorld(dt);
      if (this.goT > 1.5 && this.startPressed()) {
        this.sfx.unlock();
        this.start();
      }
      return;
    }
    if (this.attract) {
      this.attractT += dt;
      if (this.startPressed() || inp.pressed.size > 0) {
        this.sfx.unlock();
        this.start();
        return;
      }
      if (!this.demoForever && this.attractT > ATTRACT_LEN) { this.toTitle(); return; }
      this.updateWorld(dt);
      return;
    }
    // playing
    if (inp.consumeKey('KeyP') || inp.consumeKey('Escape') || inp.consumeKey('PadStart') || inp.blurred || inp.lockLost) {
      inp.blurred = inp.lockLost = false;
      this.state = 'paused';
      return;
    }
    this.updateWorld(dt);
  }

  updateWorld(dt) {
    const playing = this.state === 'playing';
    // The debrief is a breather: the battle holds still (no damage, no enemies moving) until it's over.
    if (playing && this.debrief) {
      this.updateMission(dt);
      const inp = this.input;
      this.runLater(dt);
      this.updateCoins(dt);
      if (this.offer) {
        // The debrief waits while there's an upgrade to choose.
        this.phaseT = Math.max(this.phaseT, 4);
        if (this.phaseT < 11) this.updateOffer(dt);
      } else if (this.phaseT < 10.5 && this.phaseT > 0.3 && (inp.consumeClick() || inp.consumeKey('Enter') || inp.consumeKey('PadStart'))) this.phaseT = 0.3;
      if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
      this.updateParticles(dt);
      for (const u of this.popups) u.t += dt;
      this.popups = this.popups.filter((u) => u.t < 1.2);
      return;
    }
    if (playing) {
      this.sectorClock += dt;
      this.updateMission(dt);
    if (!this.attract) this.updateOp(dt);
      if (this.chainT > 0 && (this.chainT -= dt) <= 0) this.chain = 0;
    }
    if (this.banner && (this.banner.t -= dt) <= 0) this.banner = null;
    if (this.weaponTip) this.weaponTip.t -= dt;
    if (this.weaponFlash > 0) this.weaponFlash -= dt;
    if (this.jamT > 0) this.jamT -= dt;
    if (this.blackoutT > 0) this.blackoutT -= dt;
    if (playing) {
      this.padT -= dt;
      if (this.player && (this.player.hp < (this.player.maxHp || 3) || this.player.passengers > 0) && !this.ground.some((g) => g.kind === 'pad' && g.y < H - 150)) this.padT = Math.min(this.padT, 2);
      if (this.player && this.player.carry && this.player.carry.kind === 'crate' && !this.ground.some((g) => g.kind === 'survivor' && g.y < H - 150)) this.wantOutpost = true;
    }
    this.updateWeather(dt);
    this.nightLevel = clamp(this.nightLevel + (this.isNight() && this.state !== 'title' ? 1 : -1) * dt * 0.4, 0, 1);
    if (this.flashT > 0) this.flashT -= dt;

    this.scrollWorld(dt);
    this.runLater(dt);
    this.updateJuice(dt);
    if (playing) {
      this.updatePlayer(dt);
      this.updateWing(dt);
      this.directAir(dt);
    this.directWaves(dt);
    }
    this.updateGround(dt);
    this.tickField(dt);
    this.updateAir(dt);
    this.updateShots(dt);
    this.updatePRockets(dt);
    this.updateAvalanches(dt);
    this.updateBoss(dt);
    this.updateBombs(dt);
    this.updateFires(dt);
    this.updateFloods(dt);
    this.updateBurning(dt);
    this.updateWinch(dt);
    this.updateDrops(dt);
    for (const sc of this.scrambles) if ((sc.t -= dt) <= 0 && !this.calm()) this.air.push({ kind: 'jet', mode: 'dive', x: sc.x, y: -40, vx: 0, vy: rand(250, 310), hp: 1, fired: false });
    this.scrambles = this.scrambles.filter((sc) => sc.t > 0);
    this.updatePickups(dt);
    if (playing) this.collide();
  }

  scrollWorld(dt) {
    const dy = this.scroll * dt;
    for (const r of this.rows) r.y += dy;
    this.rows = this.rows.filter((r) => r.y < H);
    while (this.rows[this.rows.length - 1].y > -ROW_PX * 1.5) {
      this.addRow(this.rows[this.rows.length - 1].y - ROW_PX, this.state === 'playing');
    }
    this.updateClouds(dt);
    for (const d of this.decals) {
      d.y += dy;
      if (d.fire > 0) {
        d.fire -= dt;
        d.fireT = (d.fireT || 0) - dt;
        if (d.fireT <= 0) {
          d.fireT = 0.05;
          this.parts.push({ type: 'spark', x: d.x + rand(-10, 10), y: d.y + rand(-8, 8), vx: rand(-10, 10), vy: rand(-60, -25), life: rand(0.25, 0.5), t: 0, size: S * (Math.random() < 0.3 ? 2 : 1), col: pick(FIRE), ground: true });
        }
      }
      if (d.smoke > 0) {
        d.smoke -= dt;
        d.smokeT = (d.smokeT || 0) - dt;
        if (d.smokeT <= 0) {
          d.smokeT = 0.12;
          this.parts.push({ type: 'smoke', x: d.x + rand(-6, 6), y: d.y + rand(-6, 6), vx: rand(5, 20), vy: rand(-35, -15), life: rand(1, 1.6), t: 0, size: rand(8, 14) });
        }
      }
    }
    this.decals = this.decals.filter((d) => d.y < H + 80);
    this.updateParticles(dt);
    this.updateFx(dt);
    if (this.muzzleT > 0) this.muzzleT -= dt;
  }

  updatePlayer(dt) {
    const p = this.player;
    const inp = this.input;
    if (!p.alive) {
      p.respawnT -= dt;
      if (p.respawnT <= 0) {
        if (this.lives > 0) {
          Object.assign(p, { alive: true, x: W / 2, y: H - 110, vx: 0, vy: 0, inv: 2.5, hp: p.maxHp || 3, head: -Math.PI / 2 });
          this.eShots = [];
          this.rockets = [];
        } else {
          this.gameOver();
        }
      }
      return;
    }
    if (this.stats) this.stats.time += dt;
    if (p.hp < p.maxHp && Math.random() < dt * (p.hp <= 1 ? 30 : 10)) {
      this.parts.push({ type: 'smoke', x: p.x + rand(-6, 6), y: p.y + 6, vx: rand(-10, 10), vy: rand(20, 50), life: rand(0.6, 1.1), t: 0, size: rand(6, 10) });
      if (p.hp <= 1 && Math.random() < 0.4) this.parts.push({ type: 'spark', x: p.x + rand(-8, 8), y: p.y, vx: rand(-30, 30), vy: rand(10, 60), life: 0.3, t: 0, size: S, col: pick(FIRE) });
    }
    p.inv = Math.max(0, p.inv - dt);

    let tx = inp.x, ty = inp.y, firing = inp.firing, striking = inp.striking;
    let steerToPoint = true; // flying to the cursor corrects for the wind by itself; keys and sticks don't
    if (this.attract) {
      const t = this.time;
      tx = W / 2 + Math.sin(t * 0.7) * 420;
      ty = H - 190 + Math.sin(t * 1.3) * 80;
      firing = true;
      striking = (t % 1.0) < 0.1;
    } else if (inp.padActive && inp.pad) {
      tx = p.x + inp.pad.x * 240;
      ty = p.y + inp.pad.y * 240;
      steerToPoint = false;
      inp.x = p.x;
      inp.y = p.y;
    } else if (this.twin()) {
      const k = (a, b) => (inp.down.has(a) || inp.down.has(b) ? 1 : 0);
      tx = p.x + (k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')) * 400;
      ty = p.y + (k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp')) * 400;
      steerToPoint = false;
    }
    tx = clamp(tx, 32, W - 32);
    ty = clamp(ty, 90, H - 36);

    // Steer towards the target; handling decides top speed and how hard it can accelerate.
    const hd0 = HANDLING[settings.handling] || HANDLING.standard, eng = this.level('engines');
    const hd = { gain: hd0.gain * (1 + 0.1 * eng), max: hd0.max * (1 + 0.1 * eng), accel: hd0.accel * (1 + 0.2 * eng) };
    let dvx = (tx - p.x) * hd.gain, dvy = (ty - p.y) * hd.gain;
    const m = Math.hypot(dvx, dvy);
    if (m > hd.max) { dvx *= hd.max / m; dvy *= hd.max / m; }
    let ax = dvx - p.vx, ay = dvy - p.vy;
    const am = Math.hypot(ax, ay), lim = hd.accel * dt;
    if (am > lim) { ax *= lim / am; ay *= lim / am; }
    p.vx += ax;
    p.vy += ay;
    // Wind only nudges the gunship when it steers to the cursor, which pulls it back again. With keys or a
    // stick, letting go means "stay put", so the wind would make it drift.
    p.x = clamp(p.x + (p.vx + (steerToPoint ? this.weather.wind * 0.6 : 0)) * dt, 24, W - 24);
    p.y = clamp(p.y + p.vy * dt, 70, H - 24);

    p.fireT -= dt;
    p.bombT -= dt;
    // Swap guns: middle click or gamepad RB.
    if (inp.consumeKey('Mouse1') || inp.consumeKey('PadRB')) this.swapGun();
    // The gunship turns to face where it's shooting (twin-stick aims with the mouse; otherwise it faces up).
    // Its guns fire along that heading, so rounds always leave the nose.
    const dx0 = inp.x - p.x, dy0 = inp.y - p.y;
    const want = this.twin() && dx0 * dx0 + dy0 * dy0 > 30 * 30 ? Math.atan2(dy0, dx0) : this.twin() ? (p.head ?? -Math.PI / 2) : -Math.PI / 2;
    p.head = turnTo(p.head ?? -Math.PI / 2, want, 14 * dt);
    if (firing && p.fireT <= 0) {
      p.revealT = 0.5;
      const dir = p.head;
      const feed = 1 + 0.12 * this.level('rapid');
      if (this.gun === 'pods') { this.fireRockets(dir); p.fireT = ([0.38, 0.32, 0.27][p.weapon - 1] ?? 0.27) / feed; }
      else { this.firePlayer(dir); p.fireT = (p.weapon >= 3 ? 0.075 : 0.09) / feed; this.muzzleT = 0.06; }
    }

    p.revealT -= dt;
    this.updateGunners(dt, p);
    // Field repair: an armour point comes back after 45 s without a hit.
    p.unhitT = (p.unhitT || 0) + dt;
    if (this.level('repair') && p.hp < p.maxHp && p.unhitT >= 45) {
      p.unhitT = 0;
      p.hp++;
      this.popups.push({ x: p.x, y: p.y - 44, text: 'FIELD REPAIR ' + p.hp + '/' + p.maxHp, t: 0 });
      this.sfx.refuel();
    }
    // Friendly pads and stranded soldiers: hover low and slow to repair, pick up or drop off.
    if (!this.attract) {
      const slow = Math.hypot(p.vx, p.vy) < 260;
      for (const g of this.ground) {
        if (g.kind === 'survivor' && !g.outpost && !g.dead && !g.gone && slow && near(g, p, 60) && (p.passengers || 0) < 6) {
          g.rescueT += dt;
          if (g.rescueT >= (g.pilot ? 2 : 0.5)) {
            g.gone = true;
            p.passengers = (p.passengers || 0) + 1;
            this.popups.push({ x: g.x, y: g.y - 24, text: 'ON BOARD ' + p.passengers + '/6', t: 0 });
            this.sfx.pickup();
          }
        }
        if (g.kind !== 'pad' || !near(g, p, 48)) continue;
        if (p.passengers > 0 && (this.unloadT = (this.unloadT || 0) - dt) <= 0) {
          this.unloadT = 0.3;
          p.passengers--;
          this.addScore(500, g.x, g.y - 30, 'RESCUED');
          if (this.op && (this.op.type === 'rescue' || this.op.ferry)) this.op.delivered++;
        }
        // Pads also patch up the armour, a point at a time.
        if (p.hp < p.maxHp && (p.repairT = (p.repairT || 0) + dt) >= 1.6) {
          p.repairT = 0;
          p.hp++;
          this.popups.push({ x: p.x, y: p.y - 44, text: 'REPAIRED ' + p.hp + '/' + p.maxHp, t: 0 });
          this.sfx.refuel();
        }
      }
    }
    // Strike: tap for a short throw, hold to slide the aim point further ahead, release to fire.
    // (Keyboard + mouse mode: it lands on the cursor instead.)
    if (this.twin()) {
      if (striking && !p.charging) { p.charging = true; p.pendingTarget = this.reticlePos(); }
      else if (!striking) p.charging = false;
    } else if (striking) {
      if (!p.charging) { p.charging = true; p.strikeD = this.aimD(); }
      else p.strikeD = Math.min(this.strikeMax(), p.strikeD + this.strikeRange().rate * (this.level('sight') ? 1.5 : 1) * dt);
    } else if (p.charging) {
      p.pendingTarget = this.reticlePos(); // measure before we stop charging
      p.charging = false;
      p.strikeD = this.aimD();
    }
    // W pulls the aim point back, E pushes it forward; it stays where you leave it (not in keyboard + mouse
    // mode, where W flies and strikes land on the cursor).
    if (!this.twin()) {
      const dir = (inp.down.has('KeyE') ? 1 : 0) - (inp.down.has('KeyW') ? 1 : 0);
      if (dir) p.aimD = clamp(this.aimD() + dir * this.strikeRange().rate * 1.2 * dt, 80, this.strikeMax());
    }
    if (p.pendingTarget && p.bombT <= 0 && this.bombs.filter((b) => b.type !== 'bomblet' && !b.twin).length < 2) {
      const tgt = p.pendingTarget;
      const d = Math.hypot(tgt.x - p.x, tgt.y - p.y);
      let type = this.slots[this.strikeSel].id;
      if (type !== 'missile') {
        if (this.ammo[type] > 0) {
          this.ammo[type]--;
          this.weaponFlash = 1.2;
        } else {
          type = 'missile';
          this.strikeSel = 0;
          this.weaponTip = { t: 1.5, text: 'OUT OF AMMO' };
        }
      }
      // Each weapon flies differently: busters fall slow and heavy, guided bombs take longer and steer.
      const dur = { missile: 0.25 + d / 700, cluster: 0.35 + d / 650, buster: 0.55 + d / 480, napalm: 0.3 + d / 620, guided: 0.9 + d / 420 }[type];
      const b = { sx: p.x, sy: p.y - 10, tx: tgt.x, ty: tgt.y, t: 0, dur, type, spin: 0 };
      if (type === 'guided') { b.guideD = Math.hypot(tgt.x - p.x, tgt.y - p.y); b.guideA = Math.atan2(tgt.y - p.y, tgt.x - p.x); p.guiding = b; }
      this.bombs.push(b);
      // Twin strike: missiles go out as a pair, side by side.
      if (type === 'missile' && this.level('twin')) {
        const a = Math.atan2(tgt.y - p.y, tgt.x - p.x), nx = -Math.sin(a) * 20, ny = Math.cos(a) * 20;
        b.sx -= nx; b.sy -= ny; b.tx -= nx; b.ty -= ny;
        this.bombs.push({ ...b, sx: b.sx + 2 * nx, sy: b.sy + 2 * ny, tx: b.tx + 2 * nx, ty: b.ty + 2 * ny, twin: true });
      }
      p.pendingTarget = null;
      p.bombT = (type === 'buster' || type === 'guided' ? 0.6 : 0.3) * (1 - 0.25 * this.level('reload'));
      this.sfx.at(p.x).launch(type);
      // Recoil: heavy weapons shove the gunship back.
      const ra = Math.atan2(tgt.y - p.y, tgt.x - p.x), kick = type === 'buster' ? 110 : 70;
      p.vx -= Math.cos(ra) * kick;
      p.vy -= Math.sin(ra) * kick;
      this.shake = Math.max(this.shake, 2);
    }

    // One key per weapon: 1 cannon and 2 rocket pods (left button), 3-7 the strikes (right button).
    // Q, the mouse wheel and gamepad LB cycle the strikes; middle click and gamepad RB swap the guns.
    if (inp.consumeKey('Digit1')) this.setGun('cannon');
    if (inp.consumeKey('Digit2')) this.setGun('pods');
    for (let i = 0; i < this.slots.length; i++) if (inp.consumeKey('Digit' + (i + 3))) this.selectStrike(i);
    if (inp.consumeKey('KeyQ') || inp.consumeKey('WheelDown') || inp.consumeKey('PadLB')) this.cycleStrike(1);
    if (inp.consumeKey('WheelUp')) this.cycleStrike(-1);

    if (this.smartBombs > 0 && (inp.consumeKey('KeyB') || inp.consumeKey('PadY'))) this.smartBomb();

    // Homing rockets power-up: pods fire seekers while the cannon is firing.
    if (p.homingT > 0) {
      p.homingT -= dt;
      p.homingCd -= dt;
      if (firing && p.homingCd <= 0) {
        p.homingCd = 0.4;
        p.podSide = -(p.podSide || 1);
        this.pMissiles.push({ x: p.x + p.podSide * 16, y: p.y, a: -Math.PI / 2, speed: 300, life: 2.4, smokeT: 0 });
      }
    }
    // Wingman drone follows off to one side.
    // It picks its own targets: incoming rockets first, then aircraft, then soft ground targets.
    if (p.droneT > 0) {
      p.droneT -= dt;
      p.dx += (p.x - 74 - p.dx) * Math.min(1, 6 * dt);
      p.dy += (p.y + 24 - p.dy) * Math.min(1, 6 * dt);
      const d = { x: p.dx, y: p.dy };
      let tgt = null, bd = Infinity;
      const consider = (o, range, bias) => {
        const dd = (o.x - d.x) ** 2 + (o.y - d.y) ** 2;
        if (dd < range * range && dd + bias < bd) { bd = dd + bias; tgt = o; }
      };
      for (const r of this.rockets) consider(r, 380, 0);
      for (const a of this.air) if (a.active !== false && a.y > 0) consider(a, 650, 1e6);
      for (const g of this.ground) if (GROUND[g.kind].soft && !GROUND[g.kind].friendly && !g.dead && g.y > 0 && g.y < d.y) consider(g, 520, 2e6);
      if (tgt) {
        const lead = Math.hypot(tgt.x - d.x, tgt.y - d.y) / 900;
        const ang = Math.atan2(tgt.y + (tgt.vy || 0) * lead - d.y, tgt.x + (tgt.vx || 0) * lead - d.x);
        p.droneAim = turnTo(p.droneAim ?? -Math.PI / 2, ang, 8 * dt);
        if ((p.droneCd = (p.droneCd || 0) - dt) <= 0 && Math.abs(angDiff(p.droneAim, ang)) < 0.2) {
          p.droneCd = 0.14;
          this.pShots.push({ x: d.x + Math.cos(p.droneAim) * 14, y: d.y + Math.sin(p.droneAim) * 14, vx: Math.cos(p.droneAim) * 900, vy: Math.sin(p.droneAim) * 900, drone: true });
        }
      }
    }
  }

  smartBomb() {
    this.smartBombs--;
    this.flashT = 0.35;
    this.shake = Math.max(this.shake, 10);
    this.sfx.boom(true);
    for (const a of this.air) if (!a.dead && a.active !== false) this.killAir(a);
    for (const r of this.rockets) this.explode(r.x, r.y, 0.6);
    this.rockets = [];
    this.eShots = [];
    this.bursts = [];
    for (const g of this.ground) {
      if (!g.dead && g.kind !== 'bridge' && !GROUND[g.kind].friendly && g.y > 0 && g.y < H) this.damageGround(g, 3);
    }
    if (this.boss) {
      for (const part of this.boss.parts) if (part.hp > 0) this.hitBossPart(part, 3, true);
    }
  }

  // Effectiveness of the selected weapon against whatever is under the reticle: >1 good, <1 weak, 0 nothing there.
  reticleEffect() {
    const rp = this.reticlePos();
    const sw = this.slots[this.strikeSel];
    const warhead = sw.id === 'cluster' ? 'bomblet' : sw.id;
    let best = 0;
    for (const g of this.ground) {
      if (g.dead || GROUND[g.kind].friendly || g.kind === 'bridge') continue;
      if (!near(g, rp, sw.r * this.blastMul() + g.r * 0.5)) continue;
      let e = EFFECT[warhead][classOf(g.kind)];
      if (sw.id === 'guided' && (g.line || g.vx || g.vy)) e = Math.max(e, 1.5);
      best = Math.max(best, e);
    }
    if (this.boss && !this.boss.air && near(this.boss, rp, 120)) best = Math.max(best, EFFECT[warhead].armour);
    return best;
  }

  selectStrike(i) {
    if (i === 0 || this.ammo[this.slots[i].id] > 0) { this.strikeSel = i; this.weaponFlash = 1.6; this.weaponTip = { t: 2, text: 'BEST VS ' + this.slots[i].good }; this.sfx.select && this.sfx.select(); }
    else this.weaponTip = { t: 1.5, text: this.slots[i].name + ' EMPTY' };
  }

  cycleStrike(dir) {
    const n = this.slots.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.strikeSel + dir * k + n * 2) % n;
      if (i === 0 || this.ammo[this.slots[i].id] > 0) { this.selectStrike(i); return; }
    }
  }

  // ------------------------------------------------------------ groups, buildings

  newGroup(label, open = false) {
    const id = ++this.fidSeq;
    this.groups.set(id, { label, total: 0, killed: 0, escaped: false, open });
    return id;
  }

  // Clean sweep: every member of a convoy, train, column or power line destroyed, none got away.
  groupKill(g) {
    const grp = this.groups.get(g.group);
    if (!grp) return;
    grp.killed++;
    if (!grp.escaped && !grp.open && grp.total >= 2 && grp.killed >= grp.total) {
      this.groups.delete(g.group);
      this.addScore(300 * grp.total, g.x, g.y - 56, grp.label);
      if (this.stats) this.stats.sweeps++;
      this.sfx.bonus && this.sfx.bonus();
    }
  }

  // Farmhouses and city blocks take damage in stages: cracked, then collapsed into rubble.
  hitBuildings(x, y, r, byPlayer, power = 1) {
    for (const row of this.rows) {
      if (row.y > y + r + 24 || row.y + ROW_PX < y - r - 24) continue;
      const tiles = row.info.tiles;
      for (let col = 0; col < tiles.length; col++) {
        const t = tiles[col];
        if (t !== 'house' && t !== 'building') continue;
        const cx = col * ROW_PX + ROW_PX / 2, cy = row.y + ROW_PX / 2;
        if (Math.hypot(cx - x, cy - y) > r + 20) continue;
        const key = row.info.i + ':' + col;
        const was = this.buildings.get(key) || 0;
        const now = Math.min(2, was + power);
        if (now === was) continue;
        this.buildings.set(key, now);
        wreckTile(row, col, now, this.blastSeed++);
        for (let k = 0; k < (now === 2 ? 10 : 4); k++) this.parts.push({ type: 'smoke', x: cx + rand(-20, 20), y: cy + rand(-20, 20), vx: rand(-20, 20), vy: rand(-30, -5), life: rand(0.8, 1.6), t: 0, size: rand(8, 16), light: true });
        if (now === 2) { tiles[col] = 'rubble'; this.sfx.at(cx).crumble && this.sfx.at(cx).crumble(); }
        if (byPlayer && !this.attract) {
          this.civHits++;
          const loss = 150 * (now - was);
          this.score = Math.max(0, this.score - loss);
          this.popups.push({ x: cx, y: cy - 30, text: 'CIVILIAN DAMAGE -' + loss, t: 0 });
        }
      }
    }
  }

  twin() { return settings.controls === 'twinstick' && !this.attract && !this.input.padActive; }

  // Where a strike would land right now.
  reticlePos() {
    const p = this.player;
    if (this.twin()) {
      const dx = this.input.x - p.x, dy = this.input.y - p.y, d = Math.hypot(dx, dy);
      const k = d > this.strikeMax() ? this.strikeMax() / d : 1;
      return { x: p.x + dx * k, y: p.y + dy * k };
    }
    return { x: p.x, y: p.y - this.strikeDist() };
  }

  strikeDist() {
    const p = this.player;
    return Math.max(40, Math.min(p.charging ? p.strikeD : this.aimD(), p.y - 50));
  }

  // Rocket pods: slow salvos of unguided rockets that burst on contact, hurting armour as well as soft targets.
  // Rockets lock on to the nearest enemies in front of the gunship (within a cone around the aim)
  // and steer onto them, which makes up for their slow rate of fire. W pickups add rockets per salvo.
  podTargets(dir) {
    const p = this.player, out = [];
    const consider = (t, air) => {
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d < 30 || d > 520 || t.y < 20) return;
      const off = Math.abs(angDiff(Math.atan2(dy, dx), dir));
      if (off > 0.55) return;
      out.push({ t, air, score: d * (1 + off * 1.5) });
    };
    for (const a of this.air) if (!a.dead && a.active !== false) consider(a, true);
    for (const g of this.ground) if (!g.dead && !g.gone && !GROUND[g.kind].friendly && g.kind !== 'bridge' && g.kind !== 'dam' && !this.hidden(g)) consider(g, false);
    if (this.boss && !this.boss.dying) for (const part of this.boss.parts) if (part.hp > 0) { const pp = this.bossPartPos(part); consider({ x: pp.x, y: pp.y, part }, false); }
    return out.sort((a, b) => a.score - b.score).slice(0, 3);
  }

  fireRockets(dir) {
    const p = this.player;
    const n = [2, 3, 4][p.weapon - 1] ?? 4;
    const targets = this.podTargets(dir);
    this.podLock = { list: targets.map((q) => q.t), t: 0.45 };
    for (let k = 0; k < n; k++) {
      p.podSide = -p.podSide;
      const a = dir + rand(-0.04, 0.04) + (k - (n - 1) / 2) * 0.06;
      const tg = targets.length ? targets[k % targets.length].t : null;
      this.pRockets.push({ x: p.x + p.podSide * 16, y: p.y - 6, vx: Math.cos(a) * 600, vy: Math.sin(a) * 600, a, t: 0, life: 1.0 + k * 0.03, tgt: tg, dmg: p.weapon >= 3 ? 2 : 1 });
    }
    if (this.stats) this.stats.shots += n;
    p.vx -= Math.cos(dir) * 40;
    p.vy -= Math.sin(dir) * 40;
    this.sfx.pod ? this.sfx.pod() : this.sfx.shoot();
  }

  updatePRockets(dt) {
    if (this.podLock && (this.podLock.t -= dt) <= 0) this.podLock = null;
    for (const r of this.pRockets) {
      r.t += dt;
      // Steer towards the locked target (boss parts move with the boss, so look them up again).
      const tg = r.tgt;
      if (tg && !tg.dead && !(tg.part && tg.part.hp <= 0)) {
        const pos = tg.part ? this.bossPartPos(tg.part) : tg;
        const want = Math.atan2(pos.y - r.y, pos.x - r.x);
        r.a = turnTo(r.a, want, 7 * dt);
        const sp = Math.min(760, Math.hypot(r.vx, r.vy) + 300 * dt);
        r.vx = Math.cos(r.a) * sp;
        r.vy = Math.sin(r.a) * sp;
      }
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (Math.random() < dt * 60) this.parts.push({ type: 'smoke', x: r.x, y: r.y, vx: 0, vy: 0, life: 0.3, t: 0, size: 4, light: true });
      let hit = r.t >= r.life || r.y < -20 || r.x < -20 || r.x > W + 20;
      if (!hit) for (const a of this.air) if (!a.dead && a.active !== false && near(r, a, 26)) { this.src = 'rockets'; a.hp -= 1 + (r.dmg || 1); a.flash = 0.08; if (a.hp <= 0) this.killAir(a); hit = true; break; }
      if (!hit) for (const e of this.rockets) if (!e.dead && near(r, e, 14)) { e.dead = true; hit = true; this.kill(50, e.x, e.y); break; }
      if (!hit && this.boss && !this.boss.dying) for (const part of this.boss.parts) { if (part.hp > 0 && near(r, this.bossPartPos(part), part.r)) { this.hitBossPart(part, r.dmg || 1, true); hit = true; break; } }
      if (!hit) for (const g of this.ground) if (!g.dead && g.kind !== 'bridge' && !GROUND[g.kind].friendly && near(r, g, g.r + 4)) { hit = true; break; }
      if (!hit) continue;
      r.dead = true;
      if (this.stats && r.t < r.life) this.stats.hits++;
      if (r.y < -20 || r.x < -20 || r.x > W + 20) continue;
      this.src = 'rockets';
      for (const g of this.ground) if (!g.dead && g.kind !== 'bridge' && near(g, r, 26 + g.r * 0.5)) this.damageGround(g, r.dmg || 1);
      this.explode(r.x, r.y, 0.5);
      this.paintBlast(r.x, r.y, 3);
    }
    this.pRockets = this.pRockets.filter((r) => !r.dead);
  }

  // Ammo and fuel cook off: popping blasts for a few seconds that can set off whatever is close.
  secondaries(x, y, n) {
    for (let i = 0; i < n; i++) {
      const t0 = this.travel;
      this.later(0.25 + i * rand(0.25, 0.5), () => {
        const px = x + rand(-34, 34), py = y + (this.travel - t0) + rand(-28, 28);
        this.explode(px, py, rand(0.5, 1.1), { debris: true });
        for (let k = 0; k < 6; k++) this.parts.push({ type: 'spark', x: px, y: py, vx: rand(-200, 200), vy: rand(-200, 200), life: rand(0.2, 0.4), t: 0, size: S, col: pick(FIRE) });
        this.sfx.at(px, py).boom(false);
        this.shake = Math.max(this.shake, 3);
        const keep = this.src;
        this.src = 'chain';
        for (const o of this.ground) if (!o.dead && o.kind !== 'bridge' && !GROUND[o.kind].friendly && near(o, { x: px, y: py }, 46 + o.r * 0.5)) this.damageGround(o, 1);
        this.src = keep;
      });
    }
  }

  // Kills set off by other explosions build a chain worth more each time.
  chainKill(g) {
    const c = this.chainRx && this.time - this.chainRx.t < 3 ? this.chainRx : (this.chainRx = { n: 0 });
    c.n++;
    c.t = this.time;
    if (c.n >= 2) {
      this.addScore(150 * c.n, g.x, g.y - 46, 'CHAIN X' + c.n);
      this.sfx.bonus && c.n % 2 === 0 && this.sfx.bonus();
    }
  }

  // A round hitting the ground: dirt, spray off water, sparks off roads and rails.
  shotImpact(x, y) {
    if ((this.impactN = (this.impactN || 0) + 1) % 2) return;
    const t = this.terrainAt(x, y);
    if (t === 'water') {
      for (let k = 0; k < 4; k++) this.parts.push({ type: 'foam', x: x + rand(-6, 6), y: y + rand(-4, 4), vx: rand(-40, 40), vy: rand(-60, -10), life: rand(0.3, 0.5), t: 0, col: '#e8f4ff', ground: true });
    } else if (t === 'road' || t === 'rail' || t === 'bridge') {
      for (let k = 0; k < 3; k++) this.parts.push({ type: 'spark', x, y, vx: rand(-120, 120), vy: rand(-120, 40), life: 0.15, t: 0, size: S, col: '#fff3b0' });
    } else {
      const b = this.biomeAtY(y);
      const col = b === 'snow' ? '240,244,250' : b === 'desert' ? '214,186,130' : b === 'canyon' ? '190,130,90' : '120,96,60';
      this.parts.push({ type: 'dust', x, y, vx: rand(-15, 15), vy: rand(-25, -5), life: 0.45, t: 0, size: 9, col, ground: true });
      this.parts.push({ type: 'debris', x, y, vx: rand(-50, 50), vy: rand(-50, 50), z: 0, vz: rand(80, 150), life: 0.4, t: 0, size: S, col: '#4a3a26' });
    }
  }

  swapGun() { this.setGun(this.gun === 'pods' ? 'cannon' : 'pods'); }

  setGun(g) {
    const p = this.player;
    if (g === 'pods' && !this.pods) {
      this.popups.push({ x: p.x, y: p.y - 50, text: 'NO ROCKET PODS YET: FIND AN RK PICKUP', t: 0 });
      return;
    }
    if (this.gun === g) return;
    this.gun = g;
    this.gunFlash = 1.2;
    this.popups.push({ x: p.x, y: p.y - 50, text: this.gun === 'pods' ? 'ROCKETS: SLOW, LOCK ON, HIT ARMOUR' : 'CANNON: FAST, FOR AIRCRAFT AND TROOPS', t: 0 });
    this.sfx.select && this.sfx.select();
  }

  firePlayer(dir = -Math.PI / 2) {
    const p = this.player;
    if (this.stats) this.stats.shots += (p.weapon >= 3 ? 7 : p.weapon >= 2 ? 4 : 2);
    const cx = Math.cos(dir), cy = Math.sin(dir), nx = -cy, ny = cx;
    const guns = [[-10, 0], [10, 0]];
    if (p.weapon >= 2) guns.push([-16, -0.12], [16, 0.12]);
    if (p.weapon >= 3) guns.push([0, 0], [-20, -0.26], [20, 0.26]);
    this.volley = (this.volley || 0) + 1;
    const tracer = this.volley % 3 === 0;
    // Rounds come down on the ground a little short of the top of the screen.
    const reach = Math.max(520, p.y - 30);
    for (const [ox, a] of guns) {
      // Rounds go exactly where the nose points, however the gunship is moving.
      this.pShots.push({ x: p.x + nx * ox + cx * 26, y: p.y + ny * ox + cy * 26, vx: Math.cos(dir + a) * 1000, vy: Math.sin(dir + a) * 1000, tracer, land: reach * rand(0.8, 1) / 1000 });
    }
    this.muzzleA = dir;
    // Spent casings tumble out of the side.
    const side = this.volley % 2 ? 1 : -1;
    this.parts.push({ type: 'debris', x: p.x + nx * side * 12, y: p.y + ny * side * 12 + 4, vx: nx * side * rand(80, 150) + p.vx, vy: ny * side * rand(80, 150) + rand(10, 60) + p.vy, z: 14, vz: rand(90, 160), life: 0.7, t: 0, size: S, col: '#e0b84a' });
    this.sfx.shoot();
  }

  updateGround(dt) {
    const p = this.player;
    const canTarget = this.state === 'playing' && p && p.alive;
    const pace = this.pace();
    for (const g of this.ground) {
      g.flash = Math.max(0, g.flash - dt);
      if (g.placeCheck && this.terrainAt(g.x, g.y) != null) { g.placeCheck = false; this.placeFix(g); }
      if (g.revealT > 0) g.revealT -= dt;
      if (g.line) {
        // Follow the road or railway, turning at the corners. Wagons without an engine roll to a stop.
        if (g.braking) g.speed = Math.max(0, g.speed - 20 * dt);
        this.lineTraffic(g);
        g.s += g.dir * g.v * dt;
        const lp = this.linePos(g.line, g.s);
        g.x = lp.x;
        g.y = lp.y;
        g.body = turnTo(g.body, lp.ang + (g.dir > 0 ? 0 : Math.PI) + Math.PI / 2, 5 * dt);
        if (g.y > H + 60 || (g.dir > 0 && g.s > g.line.len + 80) || (g.dir < 0 && g.s < -80)) { g.gone = true; this.escaped(g); continue; }
      } else {
        if (g.fleeT > 0 && (g.fleeT -= dt) <= 0) { g.vx = g.baseVx; g.vy = g.baseVy; }
        const ox = g.x;
        g.y += (this.scroll + g.vy) * dt;
        g.x += g.vx * dt;
        if (ON_FOOT.has(g.kind)) this.keepAshore(g, ox, dt);
        else if (g.vx || g.vy) this.keepDomain(g, ox, dt);
        if (g.y > H + 60 || g.x < -80 || g.x > W + 80) { g.gone = true; this.escaped(g); continue; }
        // Heavy vehicles off-road crush the buildings they drive through.
        if ((g.kind === 'tank' || g.kind === 'jeep') && (g.vx || g.vy) && (g.crushT = (g.crushT || 0) - dt) <= 0) {
          g.crushT = 0.3;
          const t = this.terrainAt(g.x, g.y);
          if (t === 'house' || t === 'building') this.hitBuildings(g.x, g.y, 2, false, 1);
        }
      }
      if (g.flare && (g.fxT -= dt) <= 0) {
        g.fxT = 0.09;
        this.parts.push({ type: 'smoke', x: g.x + 10, y: g.y - 6, vx: rand(5, 15), vy: rand(-40, -20), life: 1.2, t: 0, size: rand(5, 9), col: '120,230,120' });
      }
      if (g.roam) {
        if ((g.x < 40 && g.vx < 0) || (g.x > W - 40 && g.vx > 0)) g.vx *= -1;
        g.vy = clamp(g.vy + rand(-60, 60) * dt, -50, 50);
        g.body = Math.atan2(g.vy, g.vx) + Math.PI / 2;
      }
      if (g.kind === 'boat') {
        const rx = g.atSea ? null : this.riverXAt(g.y);
        if (rx != null) g.x += (rx - g.x) * Math.min(1, 2 * dt);
        if ((g.fxT -= dt) <= 0) {
          g.fxT = 0.06;
          const back = g.body === 0 ? 28 : -28;
          for (const side of [-1, 1]) {
            this.parts.push({ type: 'foam', x: g.x + side * rand(4, 10), y: g.y + back + rand(-4, 4), vx: side * rand(18, 34), vy: rand(-6, 6), life: rand(0.8, 1.3), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
          }
        }
      }
      if (g.ty != null && g.foe && !GROUND[g.kind].friendly) {
        if (g.y < g.ty) g.vy = g.kind === 'soldier' ? 40 : 60; else { g.vy = 0; g.vx = 0; }
        if (g.kind === 'soldier') g.spin += dt * 8;
      }
      if (g.kind === 'radar') g.spin += dt * 2.2;
      if (g.kind === 'powerplant' && (g.fxT -= dt) <= 0) {
        g.fxT = 0.12;
        this.parts.push({ type: 'smoke', x: g.x + 45, y: g.y - 60, vx: rand(5, 15), vy: rand(-30, -15), life: 2, t: 0, size: rand(6, 10), light: true });
        this.parts.push({ type: 'smoke', x: g.x - 42 + rand(-8, 8), y: g.y + (Math.random() < 0.5 ? -30 : 30), vx: rand(-5, 5), vy: rand(-20, -8), life: 1.4, t: 0, size: rand(8, 12), light: true });
      }
      if (g.kind === 'soldier') g.spin += dt * 8;
      if (g.kind === 'samtruck') this.updateSamTruck(g, dt, canTarget, p);
      else if (g.kind === 'lander') this.updateLander(g, dt);
      else if (g.kind === 'parkedjet') this.updateParkedJet(g, dt);
      else if (GROUND[g.kind].fx) this.updateField(g, dt, canTarget, p);
      if (GROUND[g.kind].cd >= 99) continue;

      if (canTarget) {
        // During an operation enemies also go for our troops and vehicles.
        let tgt = p;
        if (this.op && !this.op.ended && (g.tgtT = (g.tgtT || 0) - dt) <= 0) {
          g.tgtT = 1;
          let bd = Math.hypot(p.x - g.x, p.y - g.y) * 0.9;
          g.tgt = null;
          for (const a of this.ground) if (!a.dead && GROUND[a.kind].ally) { const d = Math.hypot(a.x - g.x, a.y - g.y); if (d < bd && d < 420) { bd = d; g.tgt = a; } }
        }
        if (g.tgt && !g.tgt.dead && !g.tgt.gone && this.op) tgt = g.tgt;
        // Shots aimed at the gunship fly over our troops; only shots aimed at them can hit them.
        this.shotAlly = tgt !== p;
        const aim = tgt === p ? this.leadAim(g.x, g.y, 300) : Math.atan2(tgt.y - g.y, tgt.x - g.x);
        if (g.kind === 'tank' || g.kind === 'aa' || g.kind === 'flak' || g.kind === 'boat' || g.kind === 'gunboat' || g.kind === 'flatcar' || g.kind === 'aacar') g.turret = turnTo(g.turret, aim, 2.4 * dt);
        const inRange = g.y > 30 && g.y < H - 130;
        if (g.burst > 0) {
          g.burstT -= dt;
          if (g.burstT <= 0) {
            g.burst--;
            g.burstT = 0.12;
            this.shot(g.x + Math.cos(g.turret) * 20, g.y + Math.sin(g.turret) * 20, g.turret + rand(-0.06, 0.06), 300);
          }
        }
        // At night they only see you in a searchlight, up close, or by your muzzle flash.
        let sees = true;
        if (this.nightLevel > 0.5) {
          const lit = this.inBeam(g, p);
          if (lit) g.spotT = 1.2;
          g.spotT = (g.spotT || 0) - dt;
          sees = g.spotT > 0 || near(g, p, 240) || p.revealT > 0;
        }
        g.fireT -= dt * (g.spotT > 0 ? 1.8 : 1);
        if (inRange && sees && g.fireT <= 0) {
          this.fireGround(g, aim);
          g.fireT = GROUND[g.kind].cd * rand(0.85, 1.2) / pace;
        }
      }
    }
    this.shotAlly = false;
    this.ground = this.ground.filter((g) => !g.gone && !g.dead);
  }

  hasBeam(g) { return this.blackoutT <= 0 && (g.kind === 'aa' || g.kind === 'flak' || g.kind === 'bunker' || g.kind === 'sam'); }

  beamAngle(g) { return Math.PI / 2 + Math.sin(this.time * 0.7 + g.spin * 3) * 1.2; }

  inBeam(g, p) {
    if (!this.hasBeam(g)) return false;
    const d = Math.hypot(p.x - g.x, p.y - g.y);
    return d < 400 && Math.abs(angDiff(this.beamAngle(g), Math.atan2(p.y - g.y, p.x - g.x))) < 0.17;
  }

  // Vehicles on a line keep their spacing and stop short of a broken bridge, a flooded ford or the sea
  // (and unload any troops when they're held up).
  escaped(g) {
    const grp = g.group && this.groups.get(g.group);
    if (grp) grp.escaped = true;
  }

  lineTraffic(g) {
    const L = g.line;
    let blocked = g.speed === 0 || this.fireAhead(g);
    for (const c of L.cuts) {
      const gap = ((g.dir > 0 ? c.s0 : c.s1) - g.s) * g.dir;
      if (gap > 0 && gap < 42 && c.blocked()) { blocked = true; break; }
    }
    if (!blocked) {
      for (const o of this.ground) {
        if (o === g || o.line !== L || o.dead || o.dir !== g.dir) continue;
        const gap = (o.s - g.s) * g.dir;
        if (gap > 0 && gap < 62) { blocked = true; break; }
      }
    }
    g.v = blocked ? 0 : g.speed;
    if (blocked && !g.halted && g.speed > 0) {
      g.halted = true;
      if (g.troops) this.unload(g);
    }
    if (!blocked) g.halted = false;
  }

  unload(g) {
    g.troops = false;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.spawnTroops(g.x, g.y + side * 30, rand(-15, 15), side * rand(15, 25));
  }

  fireGround(g, aim) {
    g.revealT = 2.5;
    switch (g.kind) {
      case 'tank':
        this.shot(g.x + Math.cos(g.turret) * 26, g.y + Math.sin(g.turret) * 26, g.turret, 230);
        this.sfx.at(g.x).thump();
        break;
      case 'aa': case 'aacar':
        g.burst = 3;
        g.burstT = 0;
        break;
      case 'flatcar':
        this.shot(g.x + Math.cos(g.turret) * 26, g.y + Math.sin(g.turret) * 26, g.turret, 230);
        this.sfx.at(g.x).thump();
        break;
      case 'sam':
        if (this.samBlind(g)) break;
        if (this.rockets.length < 2 + Math.min(3, this.sector)) {
          this.fireRocket({ x: g.x, y: g.y - 12, a: aim, speed: 120, life: 5.5, smokeT: 0 });
          this.sfx.at(g.x).rocket();
        }
        break;
      case 'bunker':
        for (let k = -2; k <= 2; k++) this.shot(g.x, g.y, aim + k * 0.28, 190);
        break;
      case 'jeep':
        this.shot(g.x, g.y, aim, 240);
        break;
      case 'soldier':
        if (Math.random() < (g.lazy ? 0.25 : 0.6)) this.shot(g.x, g.y, aim + rand(-0.1, 0.1), 170);
        break;
      case 'boat': case 'gunboat':
        g.burst = 3;
        g.burstT = 0;
        break;
      case 'flak': {
        // Shell flies to where the gunship is now and bursts there: keep moving!
        const p = this.player;
        const sx = g.x + Math.cos(g.turret) * 24, sy = g.y + Math.sin(g.turret) * 24;
        const d = Math.hypot(p.x - sx, p.y - sy);
        this.eShots.push({ flak: true, x: sx, y: sy, vx: (p.x - sx) / d * 380, vy: (p.y - sy) / d * 380, tx: p.x, ty: p.y, t: 0, dur: d / 380 });
        this.sfx.at(g.x).thump();
        break;
      }
      default: if (GROUND[g.kind].fx) this.fireField(g, aim);
    }
  }

  // Fairness: only so many shots may be closing on the gunship from nearby at once. Past that, enemies hold
  // their fire, so the screen never fills with bullets and there is always somewhere to fly.
  shotBudget() { return Math.min(10, 6 + Math.floor(this.sector / 2)) * (this.diff().pace > 1 ? 1.2 : 1); }
  incoming() {
    const p = this.player;
    if (!p || !p.alive) return 0;
    let n = 0;
    for (const s of this.eShots) {
      if (s.dead || s.ally) continue;
      const dx = p.x - s.x, dy = p.y - s.y;
      if (dx * dx + dy * dy < 560 * 560 && dx * s.vx + dy * s.vy > 0) n++;
    }
    return n;
  }

  shot(x, y, a, speed) {
    if (!this.shotAlly && this.incoming() >= this.shotBudget()) return;
    this.eShots.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, ally: !!this.shotAlly });
  }

  // Aim where the gunship is going rather than where it is (part of the way: weaving still beats it).
  leadAim(x, y, speed, k = 0.65) {
    const p = this.player;
    const t = Math.hypot(p.x - x, p.y - y) / speed;
    return Math.atan2(p.y + p.vy * t * k - y, p.x + p.vx * t * k - x);
  }

  aimShot(x, y, speed) {
    this.shot(x, y, this.leadAim(x, y, speed), speed);
  }

  // Homing rockets are capped too: dodging one at a time is fun, being boxed in by five is not.
  fireRocket(r) {
    if (this.rockets.filter((q) => !q.decoy).length >= (this.sector >= 4 ? 4 : 3)) return false;
    this.rockets.push(r);
    return true;
  }

  updateAir(dt) {
    const p = this.player;
    const alive = this.state === 'playing' && p && p.alive;
    for (const a of this.air) {
      a.flash = Math.max(0, (a.flash || 0) - dt);
      if (a.kind === 'jet') {
        if (a.mode === 'dive') {
          if (alive) a.vx = clamp(a.vx + Math.sign(p.x - a.x) * 150 * dt, -170, 170);
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          if (alive && !a.fired && a.y > 140 && a.y < H * 0.5) { a.fired = true; this.aimShot(a.x, a.y + 20, 300); }
        } else {
          a.t += dt;
          if (a.t < 0) continue;
          a.active = true;
          const w = 1.5;
          a.x = a.x0 + a.amp * Math.sin(a.t * w);
          a.y = -40 + a.speed * a.t;
          a.vx = a.amp * w * Math.cos(a.t * w);
          a.vy = a.speed;
          if (alive && a.y > 60 && a.y < H * 0.55 && Math.random() < 0.35 * dt * this.pace()) this.aimShot(a.x, a.y + 20, 280);
        }
        a.rot = Math.atan2(a.vy, a.vx) + Math.PI / 2;
        if (a.y > H + 60) a.dead = true;
      } else if (a.kind === 'transport') {
        // Flies in, hovers low to drop a squad, then climbs away.
        a.t += dt;
        if (a.phase === 'in') {
          a.vy = clamp((a.ty - a.y) * 1.2, 30, 140);
          if (a.ty - a.y < 6) { a.phase = 'drop'; a.vy = 0; }
        } else if (a.phase === 'drop') {
          a.hover += dt;
          a.vy = 0;
          if (a.hover > 1.1 && !a.dropped) {
            a.dropped = true;
            this.spawnTroops(a.x + SHADOW.x, a.y + SHADOW.y, rand(-15, 15), rand(-10, 15));
          }
          if (a.hover > 2) a.phase = 'out';
        } else {
          a.vy = Math.max(a.vy - 150 * dt, -200);
        }
        a.y += a.vy * dt;
        if (alive && (a.fireT -= dt) <= 0) { a.fireT = rand(1.5, 2.5) / this.pace(); this.aimShot(a.x, a.y + 30, 260); }
        if (a.phase === 'out' && a.y < -120) a.dead = true;
      } else {
        a.t += dt;
        if (a.t < a.life) {
          a.vy = (a.ty - a.y) * 1.6;
          a.vx = Math.cos(a.t * 0.9 + a.phase) * 150;
        } else {
          a.vy = Math.max(a.vy - 260 * dt, -260);
          a.vx *= 0.98;
        }
        a.x = clamp(a.x + a.vx * dt, 40, W - 40);
        a.y += a.vy * dt;
        a.rot = Math.PI - (a.vx / 150) * 0.15;
        if (alive && a.t < a.life) {
          a.fireT -= dt;
          if (a.fireT <= 0) { a.burst = 3; a.burstT = 0; a.fireT = rand(1.4, 2.2) / this.pace(); }
          if (a.burst > 0 && (a.burstT -= dt) <= 0) { a.burst--; a.burstT = 0.13; this.aimShot(a.x, a.y + 24, 320); }
        }
        if (a.t > a.life && a.y < -80) a.dead = true;
      }
    }
    this.air = this.air.filter((a) => !a.dead);
  }

  updateShots(dt) {
    for (const s of this.pShots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < -30 || s.y > H + 30 || s.x < -30 || s.x > W + 30) s.dead = true;
      else if (s.land !== undefined && (s.land -= dt) <= 0) { s.dead = true; this.shotImpact(s.x, s.y); }
    }
    for (const s of this.eShots) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.flak && (s.t += dt) >= s.dur) {
        s.dead = true;
        this.bursts.push({ x: s.x, y: s.y, t: 0, life: 0.75, r: 46 });
        this.sfx.at(s.x).boom(false);
        this.shake = Math.max(this.shake, 2);
      }
      if (s.y < -30 || s.y > H + 30 || s.x < -30 || s.x > W + 30) s.dead = true;
    }
    const p = this.player;
    const homing = this.state === 'playing' && p && p.alive;
    for (const r of this.rockets) {
      r.life -= dt;
      if (r.decoy) {
        // Fooled by a flare: it chases the flare and blows up on it.
        if (!r.decoy.dead) r.a = turnTo(r.a, Math.atan2(r.decoy.y - r.y, r.decoy.x - r.x), 3 * dt);
        if (r.decoy.dead || near(r, r.decoy, 18)) { r.dead = true; this.explode(r.x, r.y, 0.6); continue; }
      } else if (homing && this.jamT <= 0) r.a = turnTo(r.a, Math.atan2(p.y - r.y, p.x - r.x), (r.fast ? 2.6 : 1.7) * dt);
      r.speed = Math.min(r.fast ? 380 : 270, r.speed + (r.fast ? 200 : 120) * dt);
      r.x += Math.cos(r.a) * r.speed * dt;
      r.y += Math.sin(r.a) * r.speed * dt;
      if ((r.smokeT -= dt) <= 0) {
        r.smokeT = 0.03;
        this.parts.push({ type: 'smoke', x: r.x - Math.cos(r.a) * 10, y: r.y - Math.sin(r.a) * 10, vx: 0, vy: 0, life: 0.6, t: 0, size: 6, light: true });
      }
      if (r.life <= 0) { r.dead = true; this.explode(r.x, r.y, 0.6); }
      // A missile that only just misses: a loud whoosh.
      if (homing && !r.dead) {
        const d = Math.hypot(p.x - r.x, p.y - r.y);
        if (d < 70) r.close = true;
        else if (r.close && !r.missed && d > 90) {
          r.missed = true;
          this.sfx.at(r.x, r.y).nearMiss();
        }
      }
    }
    this.pShots = this.pShots.filter((s) => !s.dead);
    this.eShots = this.eShots.filter((s) => !s.dead);
    this.rockets = this.rockets.filter((r) => !r.dead);

    for (const b of this.bursts) if ((b.t += dt) >= b.life) b.dead = true;
    this.bursts = this.bursts.filter((b) => !b.dead);

    // Player seeker rockets.
    for (const m of this.pMissiles) {
      m.life -= dt;
      const tgt = this.seekTarget(m);
      if (tgt) m.a = turnTo(m.a, Math.atan2(tgt.y - m.y, tgt.x - m.x), 5 * dt);
      m.speed = Math.min(700, m.speed + 900 * dt);
      m.x += Math.cos(m.a) * m.speed * dt;
      m.y += Math.sin(m.a) * m.speed * dt;
      if ((m.smokeT -= dt) <= 0) {
        m.smokeT = 0.03;
        this.parts.push({ type: 'smoke', x: m.x, y: m.y, vx: 0, vy: 0, life: 0.4, t: 0, size: 5, light: true });
      }
      if (m.life <= 0 || m.y < -40 || m.x < -40 || m.x > W + 40) m.dead = true;
    }
    this.pMissiles = this.pMissiles.filter((m) => !m.dead);

    // MISSILE LOCK: a homing rocket close by and pointing at us.
    this.updateFlares(dt);
    this.lockWarn = homing && !this.attract && this.jamT <= 0 && this.rockets.some((r) => !r.decoy &&
      near(r, p, 460) && Math.abs(angDiff(r.a, Math.atan2(p.y - r.y, p.x - r.x))) < 0.6);
    if (this.lockWarn && (this.lockBeepT -= dt) <= 0) { this.lockBeepT = 0.32; this.sfx.lock(); }
    if (!this.lockWarn) this.lockBeepT = 0;
  }

  seekTarget(m) {
    let best = null, bd = 520 * 520;
    if (this.boss && !this.boss.dying) {
      for (const part of this.boss.parts) {
        if (part.hp <= 0 || (part.armored && !this.boss.air)) continue;
        const pp = this.bossPartPos(part);
        const d = (pp.x - m.x) ** 2 + (pp.y - m.y) ** 2;
        if (d < bd) { bd = d; best = pp; best.part = part; }
      }
      if (best) return best;
    }
    for (const a of this.air) {
      if (a.dead || a.active === false) continue;
      const d = (a.x - m.x) ** 2 + (a.y - m.y) ** 2;
      if (d < bd && a.y < m.y + 40) { bd = d; best = a; }
    }
    if (best) return best;
    for (const g of this.ground) {
      if (g.dead || g.kind === 'bridge' || GROUND[g.kind].friendly || g.y < 0) continue;
      const d = (g.x - m.x) ** 2 + (g.y - m.y) ** 2;
      if (d < bd && g.y < m.y + 40) { bd = d; best = g; }
    }
    return best;
  }

  updateBombs(dt) {
    const p = this.player;
    for (const b of this.bombs) {
      b.t += dt;
      b.spin += dt * 9;
      if (b.type === 'guided' && p && p.alive && p.guiding === b) {
        // The laser stays on the reticle, so the bomb follows wherever you point it.
        const tx = this.twin() ? this.input.x : p.x + Math.cos(b.guideA) * b.guideD;
        const ty = this.twin() ? this.input.y : p.y + Math.sin(b.guideA) * b.guideD;
        b.tx += (tx - b.tx) * Math.min(1, 5 * dt);
        b.ty += (ty - b.ty) * Math.min(1, 5 * dt);
      } else b.ty += this.scroll * dt;
      const f = b.t / b.dur, bx = b.sx + (b.tx - b.sx) * f, by = b.sy + (b.ty - b.sy) * f;
      if (Math.random() < dt * 40) {
        if (b.type === 'napalm') this.parts.push({ type: 'smoke', x: bx, y: by, vx: 0, vy: 0, life: 0.5, t: 0, size: 6, col: '200,110,40' });
        else if (b.type === 'buster') this.parts.push({ type: 'smoke', x: bx, y: by, vx: 0, vy: 0, life: 0.7, t: 0, size: 5, light: true });
        else if (b.type === 'missile' || b.type === 'guided') this.parts.push({ type: 'smoke', x: bx, y: by, vx: 0, vy: 0, life: 0.35, t: 0, size: 4, light: true });
      }
      if (b.t >= b.dur) {
        b.dead = true;
        if (p && p.guiding === b) p.guiding = null;
        this.detonate(b.tx, b.ty, b.type);
      }
    }
    this.bombs = this.bombs.filter((b) => !b.dead);
  }

  // Open water (sea, river, lake) at a point. Beaches and fords are dry.
  wet(x, y) { return this.terrainAt(x, y) === 'water'; }

  // The nearest dry ground sideways from a point: { dx } to get there, or null if there's none close.
  dryDir(x, y) {
    for (let k = 1; k <= 80; k++) {
      if (x + k * 16 < W - 20 && !this.wet(x + k * 16, y)) return { dx: k * 16 + 12 };
      if (x - k * 16 > 20 && !this.wet(x - k * 16, y)) return { dx: -k * 16 - 12 };
    }
    return null;
  }

  // Soldiers stop at the water's edge and turn back; any who end up in it wade out to the nearest shore.
  keepAshore(g, ox, dt) {
    if (!this.wet(g.x, g.y)) return;
    g.x = ox;
    if (!this.wet(g.x, g.y)) {
      g.vx = -g.vx;
      if (g.baseVx) g.baseVx = -g.baseVx;
      return;
    }
    const d = this.dryDir(g.x, g.y);
    if (d) g.x += Math.sign(d.dx) * 90 * dt;
  }

  terrainAt(x, y) {
    const row = this.rows.find((r) => y >= r.y && y < r.y + ROW_PX);
    if (!row) return null;
    return row.info.tiles[Math.floor(x / ROW_PX)] ?? null;
  }

  detonate(x, y, type = 'missile', now = false) {
    // The buster punches in first: a puff, a beat of quiet while the ground bulges, then it erupts.
    if (type === 'buster' && !now) {
      this.explode(x, y, 0.35);
      this.parts.push({ type: 'wash', x, y, life: 0.45, t: 0, r: 50, col: '110,84,56' });
      for (let k = 0; k < 10; k++) { const a = rand(0, TAU); this.parts.push({ type: 'dust', x, y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 45, life: 0.5, t: 0, size: 10, col: '120,96,64', ground: true }); }
      this.sfx.at(x, y).thump();
      this.shake = Math.max(this.shake, 3);
      const t0 = this.travel;
      this.later(0.45, () => this.detonate(x, y + (this.travel - t0), 'buster', true));
      return;
    }
    const tt = this.terrainAt(x, y);
    // missile: all-rounder. bomblet: cluster sub-munition. buster: small radius, wrecks anything.
    // guided: steerable, strong against armour. napalm: fire strip.
    this.src = { bomblet: 'cluster' }[type] || type;
    const spec = { drum: [92, 6, 2.4, 15], missile: [BOMB_R, 2, 1.2, 11], bomblet: [30, 2, 0.7, 6], buster: [28, 6, 2.1, 15], cluster: [0, 0, 0.5, 0], napalm: [0, 0, 0.8, 0], guided: [34, 3, 1.4, 12] }[type];
    const [radius0, dmg, size, crater] = spec;
    const radius = type === 'drum' ? radius0 : radius0 * this.blastMul();
    const eff = EFFECT[type] || EFFECT.missile;
    let hitBridge = false, told = type === 'bomblet';
    if (radius) this.fieldBlast(x, y, type, radius);
    for (const g of this.ground) {
      if (g.dead) continue;
      if (g.kind === 'bridge') {
        if (radius && !g.broken && x > g.x0 - 10 && x < g.x1 + 10 && Math.abs(y - g.y) < 34) { this.killGround(g); hitBridge = true; }
        continue;
      }
      if (radius && near(g, { x, y }, radius + g.r)) {
        const e = eff[classOf(g.kind)] ?? 1;
        if (!told && !GROUND[g.kind].friendly && e !== 1) { told = true; this.popups.push({ x: g.x, y: g.y - 40, text: e > 1 ? 'EFFECTIVE' : 'WEAK HIT', t: 0 }); }
        this.damageGround(g, Math.max(1, Math.round(dmg * e)));
      }
    }
    if (radius) this.hitBuildings(x, y, radius, true, type === 'buster' ? 2 : 1);
    if (radius && this.boss && this.boss.type === 'train' && !this.boss.dying) this.cutLoop(x, y);
    if (radius && this.biomeAtY(y) === 'snow' && Math.random() < ({ buster: 0.6, drum: 0.6 }[type] ?? (radius >= 34 ? 0.12 : 0))) this.startAvalanche(x, y);
    // Fuel drums burst into flame; other blasts sometimes set woods and crops alight.
    if (type === 'drum') {
      // A fuel bomb: big fireball, a burning pool and fire spreading into anything that will catch.
      for (const [dx, dy] of [[0, 0], [-48, 0], [48, 0], [0, -48], [0, 48]]) this.igniteAt(x + dx, y + dy);
      this.fires.push({ x, y, w: 180, h: 90, t: 0, life: 4.5, tick: 0, armTick: 0 });
      for (let i = 0; i < 18; i++) this.parts.push({ type: 'debris', x, y, vx: rand(-160, 160), vy: rand(-160, 160), z: 0, vz: rand(220, 420), life: rand(1, 1.6), t: 0, size: S * 2, col: '#3a2a20', burning: true });
      this.shake = Math.max(this.shake, 10);
    }
    else if (radius && Math.random() < (type === 'buster' ? 0.6 : 0.25)) this.igniteAt(x, y);
    if (radius) {
      // A ring of dust rolls out across the ground.
      if (tt !== 'water' && type !== 'napalm') {
        const b = this.biomeAtY(y), col = b === 'snow' ? '235,240,248' : b === 'desert' ? '214,186,130' : '150,126,90';
        if (type !== 'bomblet') this.parts.push({ type: 'wash', x, y, life: 0.55, t: 0, r: radius * 3.2, col });
        const n = type === 'bomblet' ? 3 : 12;
        for (let k = 0; k < n; k++) { const a = (k / n) * TAU; this.parts.push({ type: 'dust', x: x + Math.cos(a) * radius * 0.5, y: y + Math.sin(a) * radius * 0.4, vx: Math.cos(a) * radius * 4, vy: Math.sin(a) * radius * 3, life: 0.7, t: 0, size: 14, col, ground: true }); }
      }
    }
    if (radius) this.cutRail(x, y);
    if (this.boss && !this.boss.air && radius) {
      for (const part of this.boss.parts) {
        const pp = this.bossPartPos(part);
        if (near(pp, { x, y }, radius + part.r)) this.hitBossPart(part, dmg, true);
      }
    }
    if (tt === 'water' && !hitBridge && !(this.boss && !this.boss.air && near(this.boss, { x, y }, 140))) {
      this.splash(x, y);
      return;
    }
    if (type === 'cluster') {
      // The canister bursts open and bomblets blanket a wide area: ideal for convoys and troops.
      const nb = 16 + 4 * this.level('warheads');
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * TAU * 2 + rand(-0.3, 0.3), r = i === 0 ? 0 : rand(24, 118);
        this.bombs.push({ sx: x, sy: y - 20, tx: x + Math.cos(a) * r, ty: y + Math.sin(a) * r * 0.8, t: 0, dur: rand(0.4, 0.75), type: 'bomblet', arc: rand(30, 70), spin: 0 });
      }
      for (let i = 0; i < 12; i++) this.parts.push({ type: 'spark', x, y: y - 20, vx: rand(-120, 120), vy: rand(-120, 60), life: 0.25, t: 0, size: S, col: '#ffd34d' });
      this.sfx.at(x).pop && this.sfx.at(x).pop();
      return;
    } else if (type === 'napalm') {
      // A long burning strip that keeps hurting anything in or driving through it.
      // It rolls outwards from the impact as a wave of fire rather than appearing all at once.
      this.fires.push({ x, y, w: 40, wMax: 210 * this.blastMul(), grow: 0.6, h: 54, t: 0, life: 5, tick: 0, armTick: 0 });
      const t0 = this.travel;
      for (let k = -2; k <= 2; k++) this.later(Math.abs(k) * 0.14, () => {
        const yy = y + (this.travel - t0);
        this.paintBlast(x + k * 42, yy + rand(-6, 6), 6);
        this.igniteAt(x + k * 42, yy);
        this.explode(x + k * 42, yy, 0.6);
      });
      this.sfx.at(x).whoosh();
    }
    this.explode(x, y, size, { debris: type !== 'napalm' && type !== 'cluster', heavy: type === 'buster' || type === 'drum' });
    if (type === 'buster') {
      // A deep penetrating blast: dirt column and a heavy thump.
      for (let i = 0; i < 26; i++) this.parts.push({ type: 'debris', x, y, vx: rand(-60, 60), vy: rand(-60, 60), z: 0, vz: rand(300, 520), life: rand(1.2, 1.8), t: 0, size: S * (Math.random() < 0.5 ? 2 : 1), col: pick(['#5e4126', '#3d3a36', '#2b2723', '#7a5a3a']), burning: Math.random() < 0.3 });
      this.shake = Math.max(this.shake, 12);
    }
    this.sfx.at(x, y).blast(type);
    if (crater) this.paintBlast(x, y, crater);
  }

  // A strike on a railway tears up the track: trains stop short of the gap.
  cutRail(x, y) {
    for (const L of this.terrain.lines) {
      if (L.kind !== 'rail' || L.skip) continue;
      for (const sg of L.segs) {
        const ax = sg.a.x * S, ay = this.rowY(sg.a.i), bx = sg.b.x * S, by = this.rowY(sg.b.i);
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        if (!l2) continue;
        const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
        const px = ax + dx * t, py = ay + dy * t;
        if (px < 0 || px > W || Math.hypot(x - px, y - py) > 24) continue;
        const s = sg.s0 + t * sg.len;
        if (L.cuts.some((c) => (c.track || c.key[0] === 'b') && s > c.s0 - 70 && s < c.s1 + 70)) return;
        L.cuts.push({ key: 't' + Math.round(s), track: true, s0: s - 22, s1: s + 22, blocked: () => true });
        this.paintBlast(px, py, 13);
        this.kill(400, px, py - 24, 'TRACK CUT');
        return;
      }
    }
  }

  // Soldiers near a blast stop what they're doing and run.
  scatterTroops(x, y) {
    for (const g of this.ground) {
      if (g.dead || g.kind !== 'soldier') continue;
      const dx = g.x - x, dy = g.y - y, d = Math.hypot(dx, dy);
      if (d > 160 || d < 1) continue;
      if (!(g.fleeT > 0)) { g.baseVx = g.vx; g.baseVy = g.vy; }
      g.vx = (dx / d) * 75;
      g.vy = (dy / d) * 55;
      g.fleeT = 1.3;
    }
  }

  updateFires(dt) {
    for (const f of this.fires) {
      f.t += dt;
      if (f.grow) f.w = 40 + (f.wMax - 40) * Math.min(1, f.t / f.grow);
      f.y += this.scroll * dt;
      const fade = f.t > f.life - 1 ? f.life - f.t : 1;
      for (let i = 0; i < 4 * fade; i++) {
        this.parts.push({ type: 'spark', x: f.x + rand(-f.w / 2, f.w / 2), y: f.y + rand(-f.h / 2, f.h / 2), vx: rand(-10, 10), vy: rand(-70, -30), life: rand(0.25, 0.55), t: 0, size: S * (Math.random() < 0.4 ? 2 : 1), col: pick(FIRE), ground: true });
      }
      if (Math.random() < 0.3) this.parts.push({ type: 'smoke', x: f.x + rand(-f.w / 2, f.w / 2), y: f.y, vx: rand(5, 20), vy: rand(-40, -20), life: rand(1, 1.6), t: 0, size: rand(8, 14) });
      const inside = (g) => Math.abs(g.x - f.x) < f.w / 2 + g.r * 0.5 && Math.abs(g.y - f.y) < f.h / 2 + g.r * 0.5;
      if ((f.tick -= dt) <= 0) {
        f.tick = 0.4;
        for (const g of this.ground) if (!g.dead && GROUND[g.kind].soft && g.kind !== 'boat' && inside(g)) this.damageGround(g, 1);
      }
      if ((f.armTick -= dt) <= 0) {
        f.armTick = 1.2;
        for (const g of this.ground) if (!g.dead && g.kind !== 'bridge' && !GROUND[g.kind].soft && inside(g)) this.damageGround(g, 1);
      }
    }
    this.fires = this.fires.filter((f) => f.t < f.life);
  }

  // Lasting damage: burn a crater (and flatten trees or roofs) into the ground itself.
  paintBlast(x, y, r) {
    const seed = ++this.blastSeed * 1.7;
    for (const row of this.rows) {
      if (y + r * S * 1.3 > row.y && y - r * S * 1.3 < row.y + ROW_PX) scorch(row, x / S, (y - row.y) / S, r, seed);
    }
  }

  dropPickup(x, y, kind) {
    // Weapons that suit this area turn up more often.
    const rec = RECOMMEND[this.biome] || [];
    kind = kind || weighted(Object.entries(PICKUPS).map(([k, v]) => [k, v.strike && rec.includes(v.strike) ? v.weight * 2.5 : v.weight]));
    this.pickups.push({ x, y, t: 0, kind });
  }

  damageGround(g, dmg) {
    if (g.kind === 'bridge' || (GROUND[g.kind].friendly && g.kind !== 'survivor' && !GROUND[g.kind].civ)) return;
    this.fieldDamage(g);
    g.hp -= dmg;
    g.flash = 0.1;
    if (g.troops && g.hp > 0) this.unload(g);
    if (g.hp <= 0) this.killGround(g);
  }

  killGround(g) {
    if (g.dead || g.broken) return;
    const st = GROUND[g.kind];
    if (g.kind !== 'bridge') g.dead = true;
    if (g.group) this.groupKill(g);
    if (this.stats && !GROUND[g.kind].friendly) { const k = this.src || 'other'; this.stats.kills[k] = (this.stats.kills[k] || 0) + 1; }
    if (g.kind === 'drum') this.detonate(g.x, g.y, 'drum');
    if (g.kind === 'tower' && g.af) {
      g.af.towerDown = true;
      this.airDownSector = this.sector;
      this.popups.push({ x: g.x, y: g.y - 60, text: 'TOWER DOWN: ENEMY AIR SUPPORT CRIPPLED', t: 0 });
    }
    if (g.kind === 'bridge') {
      // The bridge stays as an obstacle: anything on it goes down with it, traffic stops at the gap.
      g.broken = true;
      for (const o of this.ground) {
        if (o !== g && !o.dead && Math.abs(o.y - g.y) < 30 && o.x > g.x0 - 12 && o.x < g.x1 + 12 && o.kind !== 'boat') this.killGround(o);
      }
      const w = Math.round((g.x1 - g.x0) / S);
      this.decals.push({ img: brokenBridgeImage(w), x: g.x, y: g.y, w: w * S, h: ROW_PX });
      for (let x = g.x0; x <= g.x1; x += 30) this.explode(x, g.y + rand(-8, 8), 1.1);
      this.sfx.at(g.x, g.y).boom(true);
      this.kill(st.score, g.x, g.y - 20, 'BRIDGE');
      this.objective('bridges');
      return;
    }
    const k = g.kind;
    if (st.fx && this.killField(g)) return;
    if (k === 'dam') { this.breachDam(g); return; }
    if (k === 'oiltank' || k === 'cracker') this.refineryBlast(g);
    if (k === 'survivor') {
      this.explode(g.x, g.y, 0.4);
      this.popups.push({ x: g.x, y: g.y - 30, text: 'FRIENDLY LOST', t: 0 });
      return;
    }
    const vehicle = k === 'truck' || k === 'jeep' || k === 'supply' || k === 'boxcar' || k === 'tanker' || k === 'flatcar' || k === 'aacar' || k === 'loco';
    const big = k === 'fuel' || k === 'powerplant' ? 2.4 : k === 'soldier' ? 0.45 : k === 'pylon' ? 1 : vehicle ? 1.2 : 1.6;
    if (this.src === 'chain' && !st.friendly) this.chainKill(g);
    this.explode(g.x, g.y, big, { debris: k !== 'soldier' });
    this.sfx.at(g.x, g.y).boom(big > 2);
    this.sfx.at(g.x, g.y).kill(k);
    this.kill(st.score, g.x, g.y - 20);
    if (SECONDARY[k]) this.secondaries(g.x, g.y, SECONDARY[k]);
    if (g.swept || g.noDecal) { /* washed away, or its own wreck is already down */ }
    else if (k === 'tank') {
      this.decals.push({ spr: SPR.wreck, x: g.x, y: g.y, rot: g.body, smoke: rand(3, 6), fire: rand(2, 4) });
      // The turret blows off, spins up into the air and crashes down nearby.
      const a = rand(0, TAU);
      this.flyers.push({ kind: 'turret', x: g.x, y: g.y, vx: Math.cos(a) * rand(40, 90), vy: Math.sin(a) * rand(40, 90), z: 0, vz: rand(320, 420), rot: g.turret + Math.PI / 2, spin: rand(-9, 9) });
    } else if ((k === 'truck' || k === 'supply' || k === 'jeep') && !g.rail) {
      // Trucks and jeeps flip and roll before coming to rest as a wreck.
      const a = rand(0, TAU);
      this.flyers.push({ kind: 'flip', spr: SPR[k] || SPR.truck, wreck: k === 'jeep' ? SPR.wreckJeep : SPR.wreckTruck, x: g.x, y: g.y, vx: Math.cos(a) * rand(30, 70), vy: Math.sin(a) * rand(30, 70), z: 0, vz: rand(220, 300), rot: g.body, spin: rand(-3, 3), roll: 0 });
    }
    else if (vehicle) this.decals.push({ spr: k === 'jeep' ? SPR.wreckJeep : g.rail ? SPR.wreckCar : SPR.wreckTruck, x: g.x, y: g.y, rot: g.body, smoke: rand(2, 4), fire: rand(1, 3) });
    else if (k === 'boat') this.splash(g.x, g.y);
    else if (k !== 'soldier') {
      const huge = k === 'powerplant';
      this.paintBlast(g.x, g.y, k === 'fuel' ? 17 : huge ? 26 : k === 'pylon' ? 7 : 12);
      this.decals.push({ x: g.x, y: g.y, smoke: huge ? 8 : rand(2, 4), fire: k === 'fuel' ? rand(4, 7) : k === 'pumpjack' ? rand(7, 10) : huge ? 8 : rand(1, 3) });
      if (huge) for (let n = 0; n < 5; n++) this.explode(g.x + rand(-60, 60), g.y + rand(-50, 50), 1.6, { debris: true });
    }
    if (VEHICLES.has(k)) this.objective('vehicles');
    if (k === 'boat') this.objective('boats');
    if (k === 'loco') {
      this.objective('train');
      for (const o of this.ground) if (o.trainId === g.trainId) o.braking = true;
      this.popups.push({ x: g.x, y: g.y - 46, text: 'TRAIN STOPPED', t: 0 });
    }
    if (k === 'tanker') { const keep = this.src; this.src = 'chain'; for (const o of this.ground) if (!o.dead && near(o, g, 110)) this.damageGround(o, 2); this.src = keep; }
    if (k === 'pylon' || k === 'substation' || k === 'powerplant') {
      this.objective('power', k === 'powerplant' ? 2 : 1);
      this.sfx.at(g.x, g.y).zap();
      for (let n = 0; n < 24; n++) this.parts.push({ type: 'spark', x: g.x, y: g.y, vx: rand(-160, 160), vy: rand(-160, 160), life: rand(0.2, 0.5), t: 0, size: S, col: Math.random() < 0.5 ? '#ffffff' : '#9fd8ff' });
      if (k !== 'pylon') {
        // No power: searchlights go out and the missile sites lose their guidance for a while.
        this.blackoutT = Math.max(this.blackoutT, k === 'powerplant' ? 20 : 10);
        if (k === 'powerplant') this.jamT = Math.max(this.jamT, 12);
        this.popups.push({ x: g.x, y: g.y - 50, text: 'BLACKOUT', t: 0 });
      }
    }
    if (k === 'radar') {
      this.objective('radar');
      this.jamT = JAM_TIME;
      this.popups.push({ x: g.x, y: g.y - 46, text: 'MISSILES BLINDED', t: 0 });
    }
    if (k === 'supply') this.dropPickup(g.x, g.y, Math.random() < 0.6 ? 'A' : undefined);
    if (k === 'flak' && Math.random() < 0.15) this.dropPickup(g.x, g.y);

    if (g.kind === 'fuel') {
      for (const o of this.ground) {
        if (!o.dead && o.kind !== 'bridge' && near(o, g, 120)) this.damageGround(o, 2);
      }
      if (Math.random() < 0.45) this.dropPickup(g.x, g.y);
    }
    if (g.kind === 'bunker' && Math.random() < 0.3) this.dropPickup(g.x, g.y);
  }

  // The wall gives way: water pours down the dry valley, sweeping away whatever is in it.
  breachDam(g) {
    const d = g.dam;
    d.breached = true;
    d.floodTo = d.i;
    this.floods.push({ d, front: d.i + 0.4 });
    for (let k = -3; k <= 3; k++) this.explode(g.x + k * 34, g.y + rand(-10, 10), 1.4, { debris: true });
    this.sfx.at(g.x, g.y).boom(true);
    this.shake = Math.max(this.shake, 14);
    this.kill(GROUND.dam.score, g.x, g.y - 30, 'DAM BREACHED');
    this.banner = { text: 'DAM BREACHED!', t: 2 };
    this.sfx.at(g.x, g.y).flood();
    this.reflood(d);
  }

  // Re-draw the on-screen rows of a dam's valley that the water has reached.
  reflood(d) {
    for (const row of this.rows) {
      const i = row.info.i;
      if (i < d.floodTo || i > d.i || (row.flooded && row.flooded >= d.id + 1)) continue;
      row.flooded = d.id + 1;
      row.info = this.terrain.rebuild(i);
      row.canvas = this.terrain.render(row.info);
        this.liveRow(row);
    }
  }

  updateFloods(dt) {
    for (const f of this.floods) {
      const d = f.d;
      f.front -= 6.5 * dt;
      const to = Math.ceil(f.front - 0.5);
      if (to < d.floodTo) { d.floodTo = Math.max(to, d.i - d.len); this.reflood(d); }
      if ((f.sfxT = (f.sfxT || 0) - dt) <= 0) { f.sfxT = 0.5; this.sfx.at(d.bedX(f.front) * S).splash(); }
      // Spray along the front.
      const fy = this.rowY(f.front), fx = d.bedX(Math.max(f.front, d.i - d.len)) * S, w = this.terrain.bedW(d, Math.max(f.front, d.i - d.len)) * S;
      if (f.front > d.i - d.len - 1) {
        for (let k = 0; k < 4; k++) this.parts.push({ type: 'foam', x: fx + rand(-w, w), y: fy + rand(-6, 6), vx: rand(-30, 30), vy: rand(20, 70), life: rand(0.4, 0.8), t: 0, ground: true, col: Math.random() < 0.6 ? '#f4f8ff' : '#b8d8f4' });
      }
      // Anything in the valley behind the front is swept away.
      for (const g of this.ground) {
        if (g.dead || g.gone || g.kind === 'dam' || g.kind === 'bridge') continue;
        const I = this.rowAt(g.y);
        if (I < f.front - 0.3 || I > d.i + 0.5 || I < d.i - d.len - 0.5) continue;
        const bi = Math.min(I, d.i - 0.01);
        if (Math.abs(g.x / S - d.bedX(bi)) > this.terrain.bedW(d, bi) + 5) continue;
        if (GROUND[g.kind].friendly) { this.killGround(g); continue; }
        g.swept = true;
        this.popups.push({ x: g.x, y: g.y - 26, text: 'SWEPT AWAY', t: 0 });
        this.splash(g.x, g.y);
        this.killGround(g);
      }
      if (f.front < d.i - d.len - 1.5) f.done = true;
    }
    this.floods = this.floods.filter((f) => !f.done);
  }

  killAir(a) {
    if (this.stats) { const k = this.src || 'other'; this.stats.kills[k] = (this.stats.kills[k] || 0) + 1; }
    a.dead = true;
    const heli = a.kind === 'heli' || a.kind === 'transport';
    this.explode(a.x, a.y, a.kind === 'transport' ? 2.2 : heli ? 1.8 : 1.2);
    this.sfx.at(a.x).boom(heli);
    this.kill(a.kind === 'transport' ? (a.dropped ? 400 : 800) : heli ? 400 : 150, a.x, a.y - 20);
    if (heli && Math.random() < (a.kind === 'transport' ? 0.5 : 0.35)) this.dropPickup(a.x, a.y);
    if (a.fid) {
      const f = this.formations.get(a.fid);
      if (f && ++f.killed === f.n) this.addScore(1000, a.x, a.y + 10, 'FORMATION');
    }
  }

  // A hit: the shield soaks it up if we have one.
  hurtPlayer() {
    const p = this.player;
    if (this.boss && this.boss.dying > 0) return; // safe while the boss blows up
    if (p.shield) {
      p.shield = false;
      p.inv = 1;
      this.sfx.hit();
      this.parts.push({ type: 'ring', x: p.x, y: p.y, life: 0.4, t: 0, r: 60, col: '120,190,255' });
      this.popups.push({ x: p.x, y: p.y - 40, text: 'SHIELD DOWN', t: 0 });
      return;
    }
    // Armour soaks up hits; the last one brings the gunship down.
    p.unhitT = 0;
    p.hp = (p.hp ?? 1) - 1;
    if (p.hp > 0) {
      p.inv = 1.1;
      this.sfx.hit();
      this.sfx.kill('tank');
      this.hurtFlash = 0.3;
      for (let k = 0; k < 16; k++) this.parts.push({ type: 'spark', x: p.x, y: p.y, vx: rand(-260, 260), vy: rand(-260, 260), life: rand(0.2, 0.45), t: 0, size: S, col: k % 2 ? '#ffffff' : '#ffd34d' });
      this.explode(p.x, p.y, 0.6);
      this.shake = Math.max(this.shake, 7);
      this.popups.push({ x: p.x, y: p.y - 44, text: p.hp === 1 ? 'ARMOUR CRITICAL!' : 'HIT  ARMOUR ' + p.hp + '/' + p.maxHp, t: 0 });
      return;
    }
    this.killPlayer();
  }

  killPlayer() {
    const p = this.player;
    p.alive = false;
    if (this.stats) this.stats.lost++;
    p.respawnT = 2.2;
    this.lives--;
    p.weapon = Math.max(1, p.weapon - 1);
    p.charging = false;
    p.pendingTarget = null;
    if (p.passengers > 0) this.popups.push({ x: p.x, y: p.y + 30, text: p.passengers + ' SOLDIERS LOST', t: 0 });
    p.passengers = 0;
    p.homingT = 0;
    p.droneT = 0;
    this.chain = 0;
    this.chainT = 0;
    this.explode(p.x, p.y, 2.6);
    this.sfx.die();
    // Say plainly what it cost, and flash the lives in the header.
    if (!this.attract) {
      this.banner = { text: this.lives > 1 ? 'GUNSHIP LOST: ' + this.lives + ' LEFT' : this.lives === 1 ? 'GUNSHIP LOST: LAST ONE' : 'GUNSHIP LOST', t: 2.4 };
      this.livesFlash = { t: 1.2, col: '#ff5a3a' };
    }
  }

  gameOver() {
    if (this.attract) {
      if (this.demoForever) this.startAttract(); else this.toTitle();
      return;
    }
    this.state = 'gameover';
    this.goT = 0;
    if (this.score > this.hi) {
      this.hi = this.score;
      this.newHi = true;
      try { localStorage.setItem(HI_KEY, String(this.hi)); } catch { /* private mode */ }
    }
  }

  // A kill: counts towards the multiplier chain and scores base x multiplier.
  kill(base, x, y, label) {
    this.chain++;
    this.chainT = CHAIN_TIME;
    const m = this.mult();
    this.addScore(base * m, x, y, label, m);
  }

  addScore(n, x, y, label, m = 1) {
    if (this.state !== 'playing') return;
    this.score += n;
    this.popups.push({ x, y, text: (label ? label + ' ' : '') + n + (m > 1 ? ' X' + m : ''), t: 0 });
    if (this.score >= this.nextLife) {
      this.lives++;
      this.nextLife += EXTRA_LIFE_EVERY;
      this.banner = { text: 'EXTRA LIFE: ' + this.lives + ' GUNSHIPS', t: 2.4 };
      this.livesFlash = { t: 1.2, col: '#9dff7a' };
      this.sfx.pickup();
    }
  }

  collect(k) {
    const p = this.player;
    const info = PICKUPS[k.kind];
    if (info.strike) { this.pickStrike(info.strike, k); return; }
    if (k.kind === 'gun') {
      if (this.pods) { this.addScore(1000, k.x, k.y - 20, 'ROCKET PODS'); return; }
      this.pods = true;
      this.gunFlash = 2;
      this.popups.push({ x: k.x, y: k.y - 20, text: 'ROCKET PODS FITTED: PRESS 2 (1 FOR THE CANNON)', t: 0 });
      return;
    }
    const label = info.label;
    let bonus = false;
    switch (k.kind) {
      case 'W':
        if (p.weapon < 3) { p.weapon++; this.popups.push({ x: p.x, y: p.y - 50, text: this.pods ? 'GUNS UP: CANNON AND ROCKETS' : 'GUNS UP: CANNON AND ROCKETS', t: 0 }); }
        else bonus = true;
        break;
      case 'S': if (p.shield) bonus = true; p.shield = true; p.shieldT = SHIELD_TIME; break;
      case 'B': if (this.smartBombs >= this.smartCap()) bonus = true; this.smartBombs = Math.min(this.smartCap(), this.smartBombs + 1); break;
      case 'H': p.homingT = HOMING_TIME; break;
      case 'D': if (p.droneT <= 0) { p.dx = p.x; p.dy = p.y + 30; } p.droneT = DRONE_TIME; break;
      case 'A':
        // Mostly tops up what you're low on.
        for (const id of this.loadout) this.ammo[id] = Math.min(this.ammoMax(), this.ammo[id] + (this.ammo[id] < 2 ? 2 : 1));
        this.weaponFlash = 1.6;
        break;
    }
    if (bonus) this.addScore(1000, k.x, k.y - 20, label);
    else this.popups.push({ x: k.x, y: k.y - 20, text: label, t: 0 });
  }

  updatePickups(dt) {
    const p = this.player;
    for (const k of this.pickups) {
      k.t += dt;
      k.y += this.scroll * 0.6 * dt;
      if (k.y > H + 30) k.dead = true;
      if (p && p.alive && this.state === 'playing') {
        // Drawn in when the gunship comes close.
        const d = Math.hypot(p.x - k.x, p.y - k.y);
        if (d < 160 && d > 1) { const sp = (160 - d) * 4 + 120; k.x += (p.x - k.x) / d * sp * dt; k.y += (p.y - k.y) / d * sp * dt; }
      }
      if (p && p.alive && this.state === 'playing' && near(k, p, 36)) {
        k.dead = true;
        this.collect(k);
        const col = (PICKUPS[k.kind] || {}).col || '#ffffff';
        for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; this.parts.push({ type: 'spark', x: p.x, y: p.y, vx: Math.cos(a) * rand(120, 240), vy: Math.sin(a) * rand(120, 240), life: rand(0.25, 0.45), t: 0, size: S, col: i % 3 ? col : '#ffffff' }); }
        this.parts.push({ type: 'ring', x: p.x, y: p.y, life: 0.35, t: 0, r: 70, col: '255,255,220' });
        this.hudFlash = 0.3;
        this.hudFlashCol = col;
        this.sfx.collect ? this.sfx.collect() : this.sfx.pickup();
      }
    }
    this.pickups = this.pickups.filter((k) => !k.dead);
    for (const u of this.popups) u.t += dt;
    this.popups = this.popups.filter((u) => u.t < 1.2);
  }

  collide() {
    const p = this.player;
    this.src = 'cannon';
    for (const s of this.pShots) {
      if (s.dead) continue;
      for (const a of this.air) {
        if (a.dead || a.active === false) continue;
        if (near(s, a, a.kind === 'transport' ? 34 : a.kind === 'heli' ? 26 : 22)) {
          s.dead = true;
          a.hp--;
          a.flash = 0.08;
          if (a.hp <= 0) this.killAir(a);
          else {
            this.sfx.at(a.x).hit();
            for (let k = 0; k < 5; k++) this.parts.push({ type: 'spark', x: s.x, y: s.y, vx: rand(-160, 160), vy: rand(-160, 60), life: rand(0.12, 0.25), t: 0, size: S, col: k % 2 ? '#ffffff' : '#ffd34d' });
          }
          break;
        }
      }
      if (this.boss && !this.boss.dying) {
        for (const part of this.boss.parts) {
          if (part.hp <= 0) continue;
          const pp = this.bossPartPos(part);
          if (near(s, pp, part.r)) {
            if (this.boss.air || !part.armored) { s.dead = true; this.hitBossPart(part, 1, false); }
            else if (!this.boss.air) { s.dead = true; this.parts.push({ type: 'spark', x: s.x, y: s.y, vx: rand(-60, 60), vy: rand(-60, 60), life: 0.12, t: 0, size: S, col: '#ffffff' }); }
            break;
          }
        }
      }
      if (s.dead) continue;
      for (const r of this.rockets) {
        if (!r.dead && near(s, r, 12)) {
          s.dead = r.dead = true;
          this.explode(r.x, r.y, 0.6);
          this.kill(50, r.x, r.y);
          break;
        }
      }
      if (s.dead) continue;
      // The cannon also chews up soft ground targets: trucks, jeeps, soldiers, boats.
      for (const g of this.ground) {
        if (!g.dead && GROUND[g.kind].soft && !GROUND[g.kind].friendly && near(s, g, g.r)) {
          s.dead = true;
          this.damageGround(g, 1);
          if (!g.dead) this.sfx.at(g.x).hit();
          this.parts.push({ type: 'spark', x: s.x, y: s.y, vx: rand(-40, 40), vy: rand(-40, 40), life: 0.15, t: 0, size: S, col: '#fff3b0' });
          break;
        }
      }
      // AP rounds: armour takes a point of damage for every fourth hit.
      if (!s.dead && !s.drone && this.level('ap')) {
        for (const g of this.ground) {
          if (g.dead || GROUND[g.kind].friendly || classOf(g.kind) !== 'armour' || !near(s, g, g.r)) continue;
          s.dead = true;
          g.apHits = (g.apHits || 0) + 1;
          this.parts.push({ type: 'spark', x: s.x, y: s.y, vx: rand(-60, 60), vy: rand(-60, 60), life: 0.18, t: 0, size: S, col: '#ff8a2a' });
          if (g.apHits % 4 === 0) this.damageGround(g, 1);
          break;
        }
      }
    }
    this.src = 'homing';
    for (const m of this.pMissiles) {
      if (this.boss && !this.boss.dying) {
        for (const part of this.boss.parts) {
          if (part.hp <= 0) continue;
          const pp = this.bossPartPos(part);
          if (near(m, pp, part.r + 6)) { m.dead = true; this.hitBossPart(part, 2, !this.boss.air); break; }
        }
        if (m.dead) { this.explode(m.x, m.y, 0.5); continue; }
      }
      for (const a of this.air) {
        if (!a.dead && a.active !== false && near(m, a, 24)) {
          m.dead = true;
          a.hp -= 2;
          a.flash = 0.08;
          if (a.hp <= 0) this.killAir(a);
          break;
        }
      }
      if (m.dead) continue;
      for (const g of this.ground) {
        if (!g.dead && g.kind !== 'bridge' && !GROUND[g.kind].friendly && near(m, g, g.r + 6)) {
          m.dead = true;
          this.damageGround(g, 1);
          break;
        }
      }
      if (m.dead) this.explode(m.x, m.y, 0.5);
    }
    const vulnerable = () => p.alive && p.inv <= 0 && !this.dev.god && !this.attract;
    if (vulnerable()) {
      for (const e of this.eShots) {
        if (!e.flak && near(e, p, 14)) { e.dead = true; this.hurtPlayer(); break; }
      }
    }
    if (vulnerable()) {
      for (const r of this.rockets) {
        if (!r.dead && near(r, p, 18)) { r.dead = true; this.explode(r.x, r.y, 0.6); this.hurtPlayer(); break; }
      }
    }
    if (vulnerable()) {
      for (const b of this.bursts) {
        if (b.t < 0.45 && near(b, p, b.r * 0.75)) { this.hurtPlayer(); break; }
      }
    }
    if (vulnerable() && this.boss && this.boss.air && !this.boss.dying && near(this.boss, p, 70)) this.hurtPlayer();
    if (vulnerable()) {
      for (const a of this.air) {
        if (!a.dead && a.active !== false && near(a, p, 30)) { this.killAir(a); if (this.level('armour') < 5) this.hurtPlayer(); break; }
      }
    }
    // The wingman can be shot down.
    const w = this.wing;
    if (w && !this.dev.god) {
      for (const e of this.eShots) if (this.wing && !e.dead && !e.flak && near(e, w, 16)) { e.dead = true; this.hurtWing(); }
      for (const r of this.rockets) if (this.wing && !r.dead && !r.decoy && near(r, w, 18)) { r.dead = true; this.explode(r.x, r.y, 0.6); this.hurtWing(); }
    }
    this.pMissiles = this.pMissiles.filter((m) => !m.dead);
    if (this.stats) for (const s of this.pShots) if (s.dead) this.stats.hits++;
    if (this.op) for (const s of this.eShots) {
      if (s.dead || s.flak || !s.ally) continue;
      for (const a of this.ground) if (!a.dead && GROUND[a.kind].ally && near(s, a, a.r)) { s.dead = true; this.allyHurt(a, 1); break; }
    }
    this.pShots = this.pShots.filter((s) => !s.dead);
    this.eShots = this.eShots.filter((s) => !s.dead);
    this.rockets = this.rockets.filter((r) => !r.dead);
    this.air = this.air.filter((a) => !a.dead);
  }

  // ------------------------------------------------------------ particles

  // Hot spots for the heat-haze shimmer in the gritty renderer: x, y, radius, strength.
  heatSources() {
    const out = [];
    for (const f of this.fires) out.push([f.x, f.y - 20, Math.max(f.w, f.h) * 0.7, Math.min(1, f.life - f.t)]);
    for (const f of this.fireSpots) out.push([f.x, f.y - 24, 70, 0.8]);
    for (const g of this.ground) if (g.kind === 'flarestack' && !g.dead) out.push([g.x, g.y - 30, 50, 0.9]);
    for (const d of this.decals) if (d.fire > 0) out.push([d.x, d.y - 20, 60, 0.7]);
    for (const g of this.ground) if (g.kind === 'oilwell' || (g.kind === 'pipeline' && g.fires.length)) out.push([g.x, g.y - 30, 70, 0.9]);
    for (const g of this.ground) if (out.length < 12 && this.shimmers(g)) out.push([g.x, g.y - 16, 26, 0.35]);
    for (const q of this.parts) if (q.type === 'boom' && q.t > 0) out.push([q.x, q.y - 10, 60 * q.scale, 1 - q.t / q.life]);
    return out.filter((h) => h[1] > -80 && h[1] < H + 80).slice(0, 8);
  }

  explode(x, y, size = 1, opts = {}) {
    const n = Math.round(7 + 10 * size);
    const sq = Math.sqrt(size);
    this.parts.push({ type: 'boom', x, y, life: 0.75 * Math.pow(size, 0.3), t: 0, scale: 0.6 + 0.55 * size, v: Math.floor(Math.random() * 3) });
    if (size > 1.4) {
      for (let i = 0; i < 2; i++) {
        this.parts.push({ type: 'boom', x: x + rand(-14, 14) * size, y: y + rand(-14, 14) * size, life: 0.5, t: -rand(0.05, 0.2), scale: 0.5 + 0.3 * size, v: Math.floor(Math.random() * 3) });
      }
    }
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(40, 220) * sq;
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.2, 0.5) * sq, t: 0, size: S * (Math.random() < 0.3 ? 2 : 1), col: pick(FIRE) });
    }
    for (let i = 0; i < n / 2; i++) {
      this.parts.push({ type: 'smoke', x: x + rand(-8, 8) * size, y: y + rand(-8, 8) * size, vx: rand(-15, 15), vy: rand(-30, -5), life: rand(0.8, 1.5) * sq, t: 0, size: rand(6, 12) * size });
    }
    if (opts.debris) {
      for (let i = 0; i < 4 + 4 * size; i++) {
        const a = rand(0, TAU), sp = rand(40, 160) * sq;
        this.parts.push({ type: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z: 0, vz: rand(120, 320) * sq, life: rand(0.9, 1.5), t: 0, size: S * (Math.random() < 0.4 ? 2 : 1), col: pick(['#2b2723', '#4a4f55', '#5e4126', '#1a1a1a']), burning: Math.random() < 0.45 });
      }
    }
    if (size >= 1.5) this.parts.push({ type: 'ring', x, y, life: 0.25, t: 0, r: 30 * size });
    // Shockwave: a fast expanding ripple (the gritty renderer also bends the picture with it).
    if (size >= 1.1 || opts.heavy) this.parts.push({ type: 'shock', x, y, life: 0.45 + 0.1 * size, t: 0, r: 70 * size * (opts.heavy ? 1.6 : 1) });
    this.shake = Math.max(this.shake, 2.5 * size);
  }

  splash(x, y) {
    for (let i = 0; i < 18; i++) {
      const a = rand(0, TAU), sp = rand(20, 120);
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), t: 0, size: S, col: pick(['#ffffff', '#cfe8ff', '#8ec5f0']) });
    }
    this.parts.push({ type: 'ring', x, y, life: 0.4, t: 0, r: 36, col: '200,230,255' });
    this.sfx.at(x).splash();
  }

  updateParticles(dt) {
    const drift = this.scroll * 0.5;
    const trail = [];
    for (const q of this.parts) {
      q.t += dt;
      if (q.t < 0) continue;
      if (q.type === 'debris') {
        q.vz -= 700 * dt;
        q.z += q.vz * dt;
        if (q.z <= 0) { q.z = 0; q.vz = -q.vz * 0.3; q.vx *= 0.5; q.vy *= 0.5; }
        // Burning chunks trail fire and smoke while airborne.
        if (q.burning && q.z > 4 && (q.trailT = (q.trailT || 0) - dt) <= 0) {
          q.trailT = 0.03;
          trail.push({ type: 'spark', x: q.x, y: q.y - q.z, vx: rand(-10, 10), vy: rand(-10, 10), life: rand(0.15, 0.3), t: 0, size: S, col: pick(FIRE) });
          if (Math.random() < 0.4) trail.push({ type: 'smoke', x: q.x, y: q.y - q.z, vx: 0, vy: -10, life: 0.6, t: 0, size: 6 });
        }
      }
      q.x += (q.vx || 0) * dt;
      q.y += ((q.vy || 0) + (q.ground || q.type === 'debris' ? this.scroll : drift)) * dt;
      if (q.type === 'spark') { q.vx *= 0.96; q.vy *= 0.96; }
      else if (q.type === 'smoke') q.x += this.weather.wind * 0.7 * dt;
    }
    this.parts = this.parts.filter((q) => q.t < q.life);
    for (const q of trail) this.parts.push(q);
  }

  updateWeather(dt) {
    const w = this.weather;
    if (this.state === 'playing' && !this.attract && (w.next -= dt) <= 0) {
      const s = this.sector;
      const pickW = weighted([['clear', 40], ['rain', 25], ['wind', 18], ['storm', s >= 2 ? 15 : 0], ['snow', this.biome === 'snow' ? 40 : 0]]);
      w.type = this.biome === 'desert' && (pickW === 'rain' || pickW === 'storm') ? 'wind' : pickW;
      w.next = rand(30, 55);
      w.windTarget = w.type === 'storm' || w.type === 'wind' ? rand(50, 90) * (Math.random() < 0.5 ? -1 : 1) : 0;
      this.popups.push({ x: W / 2, y: 70, text: WEATHERS[w.type], t: 0 });
    }
    w.wind += (w.windTarget - w.wind) * Math.min(1, dt * 0.5);
    const wet = w.type === 'rain' || w.type === 'storm' || w.type === 'snow';
    w.level = clamp(w.level + (wet ? 1 : -1) * dt * 0.3, 0, 1);
    const want = Math.floor(w.level * (w.type === 'storm' ? 320 : w.type === 'snow' ? 160 : 200));
    while (w.drops.length < want) w.drops.push({ x: rand(-100, W + 100), y: rand(-H, H), s: rand(0.7, 1.3) });
    if (w.drops.length > want) w.drops.length = want;
    const snow = w.type === 'snow';
    for (const d of w.drops) {
      d.y += (snow ? 90 : 900) * d.s * dt;
      d.x += (w.wind * (snow ? 1.2 : 1.6) + (snow ? Math.sin(this.time * 2 + d.s * 9) * 20 : 0)) * dt;
      if (d.y > H) { d.y = rand(-60, -10); d.x = rand(-100, W + 100); }
    }
    if (w.type === 'storm' && w.level > 0.6 && (w.lightT -= dt) <= 0) {
      w.lightT = rand(4, 10);
      w.flash = 0.18;
      w.thunderT = rand(0.3, 0.9);
    }
    if (w.thunderT > 0 && (w.thunderT -= dt) <= 0) this.sfx.thunder();
    if (w.flash > 0) w.flash -= dt;
  }

  updateClouds(dt) {
    this.clouds.length = 0; // clouds removed: they hid too much of the action
    if (dt >= 0) return;
    if ((this.cloudT -= dt) <= 0) {
      this.cloudT = rand(5, 13) * (this.weather.level > 0.5 ? 0.4 : 1);
      const n = Math.random() < 0.25 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const c = cloudImage();
        this.clouds.push({ ...c, x: rand(-100, W - 100) + i * 160, y: -c.h * S * 1.6 - i * 60, vx: rand(-8, 8), scale: rand(1.3, 1.8) });
      }
    }
    for (const c of this.clouds) {
      c.x += (c.vx + this.weather.wind * 0.8) * dt;
      c.y += this.scroll * 1.9 * dt;
    }
    this.clouds = this.clouds.filter((c) => c.y < H + 400);
  }

  // ------------------------------------------------------------ drawing

  get hudTop() { return HUD_TOP; }

  draw(ctx) {
    ctx.save();
    ctx.translate(0, HUD_TOP);
    this.drawPlay(ctx);
    ctx.restore();
    this.drawHeader(ctx);
  }

  // The play area, drawn in world coordinates (0..W, 0..H).
  drawPlay(ctx) {
    ctx.save();
    if (settings.shake && this.shake > 0.1) ctx.translate(rand(-1, 1) * this.shake, rand(-1, 1) * this.shake);

    for (const r of this.rows) ctx.drawImage(r.canvas, 0, Math.floor(r.y), ART_W * S, ROW_PX + 1);
    this.drawWater(ctx);

    for (const d of this.decals) {
      if (d.img) ctx.drawImage(d.img, d.x - d.w / 2, Math.floor(d.y - d.h / 2), d.w, d.h + 1);
      else if (d.spr && d.dark) drawSprite(ctx, d.spr, d.x, d.y, d.rot, { shadow: true, scale: d.scale ?? 1 });
      else if (d.spr) drawSprite(ctx, d.spr, d.x, d.y, d.rot, { scale: d.scale ?? 1 });
    }

    for (const f of this.fires) {
      const fade = Math.min(1, f.life - f.t);
      ctx.fillStyle = 'rgba(255,110,30,' + (0.22 * fade).toFixed(3) + ')';
      ctx.fillRect(f.x - f.w / 2, f.y - f.h / 2, f.w, f.h);
    }
    for (const f of this.fireSpots) {
      ctx.fillStyle = 'rgba(255,110,30,0.16)';
      ctx.fillRect(f.x - 30, f.y - 30, 60, 60);
    }
    this.drawFlyers(ctx);
    if (this.boss && this.boss.type === 'train') this.drawBoss(ctx);
    this.drawFieldUnder(ctx);
    // Flat set pieces (runways, lakes, bridges, roads) first, then everything standing on them.
    for (const flat of [true, false]) for (const g of this.ground) {
      if (!!GROUND[g.kind].flat !== flat) continue;
      const shimmer = this.shimmers(g);
      if (this.hidden(g)) {
        if (g.net) this.drawNet(ctx, g);
        // a glint of metal through the leaves
        else if (Math.sin(this.time * 3 + g.spin * 5) > 0.93) { ctx.fillStyle = 'rgba(220,230,200,0.7)'; ctx.fillRect(g.x - 2, g.y - 2, 4, 4); }
        if (shimmer) this.drawShimmer(ctx, g);
        continue;
      }
      this.drawGround(ctx, g);
      if (g.net && !g.netGone) this.drawNet(ctx, g, 0.45);
      if (shimmer) this.drawShimmer(ctx, g);
    }
    if (this.boss && !this.boss.air && this.boss.type !== 'train') this.drawBoss(ctx);
    this.drawPowerLines(ctx);

    // Cloud shadows fall on the ground far from the clouds themselves (they're high up).
    for (const c of this.clouds) {
      ctx.drawImage(c.shadow, c.x + 140, c.y + 260, c.w * S * c.scale, c.h * S * c.scale);
    }

    for (const k of this.pickups) this.drawPickup(ctx, k);

    const pl = this.player;
    if (pl && pl.guiding && !pl.guiding.dead) {
      // Laser designator from the gunship to the guided bomb's aim point.
      const b = pl.guiding;
      ctx.fillStyle = 'rgba(255,60,90,0.7)';
      const n = Math.floor(Math.hypot(b.tx - pl.x, b.ty - pl.y) / 9);
      for (let k = 2; k < n; k += 2) ctx.fillRect(pl.x + (b.tx - pl.x) * k / n - 2, pl.y + (b.ty - pl.y) * k / n - 2, 4, 4);
      ctx.strokeStyle = Math.floor(this.time * 8) % 2 ? '#ff3c5a' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.tx - 10, b.ty - 10, 20, 20);
    }
    for (const b of this.bombs) {
      const f = b.t / b.dur;
      const x = b.sx + (b.tx - b.sx) * f, y = b.sy + (b.ty - b.sy) * f;
      if (b.type === 'bomblet') {
        // Bomblets arc out of the canister, each with a shadow racing to meet it.
        const lift = Math.sin(f * Math.PI) * b.arc + (1 - f) * 20;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(x - 3 + lift * 0.3, y - 3 + lift * 0.4, 6, 6);
        ctx.fillStyle = '#3d3a36';
        ctx.fillRect(x - 4, y - 4 - lift, 8, 8);
        ctx.fillStyle = '#ffd34d';
        ctx.fillRect(x - 2, y - 2 - lift, 4, 4);
        continue;
      }
      const sc = 1 - 0.45 * f;
      const size = { buster: 1.6, bomblet: 0.55, cluster: 1.3, napalm: 1.2 }[b.type] ?? 1;
      const rot = b.type === 'napalm' ? b.spin : 0;
      drawSprite(ctx, SPR.missile, x + SHADOW.x * (1 - f), y + SHADOW.y * (1 - f), rot, { scale: sc * size, shadow: true });
      drawSprite(ctx, SPR.missile, x, y, rot, { scale: sc * size });
      const mark = { cluster: '#ffd34d', napalm: '#ff4d3a', guided: '#ff6fa8', buster: '#ff8a2a' }[b.type];
      if (mark && (b.type !== 'guided' || Math.floor(this.time * 10) % 2)) { ctx.fillStyle = mark; ctx.fillRect(x - 3, y - 3, 6, 6); }
    }

    // Shadows of everything airborne.
    for (const a of this.air) {
      if (a.active === false) continue;
      const spr = a.kind === 'transport' ? SPR.transport : a.kind === 'heli' ? SPR.enemyHeli : SPR.jet;
      const low = a.kind === 'transport' && a.phase === 'drop' ? 0.55 : 1;
      drawSprite(ctx, spr, a.x + SHADOW.x * low, a.y + SHADOW.y * low, a.rot, { shadow: true, scale: 0.9 });
    }
    const p = this.player;
    const showPlayer = this.state !== 'title' && p && p.alive;
    if (showPlayer) {
      if (this.terrainAt(p.x + SHADOW.x, p.y + SHADOW.y) === 'water') {
        // On water the shadow becomes a faint, rippling reflection.
        ctx.globalAlpha = 0.28;
        drawSprite(ctx, SPR.player, p.x + SHADOW.x + Math.sin(this.time * 7) * 3, p.y + SHADOW.y, this.heading(), { scale: 0.9 });
        ctx.globalAlpha = 1;
      } else drawSprite(ctx, SPR.player, p.x + SHADOW.x, p.y + SHADOW.y, this.heading(), { shadow: true, scale: 0.9 });
    }
    if (showPlayer && p.droneT > 0) drawSprite(ctx, SPR.drone, p.dx + SHADOW.x * 0.8, p.dy + SHADOW.y * 0.8, 0, { shadow: true });
    const wg = this.wing;
    if (wg && this.state !== 'title') {
      const bank = clamp(wg.vx / 900, -0.35, 0.35);
      drawSprite(ctx, SPR.player, wg.x + SHADOW.x * 0.9, wg.y + SHADOW.y * 0.9, bank, { shadow: true, scale: 0.75 });
      drawSprite(ctx, SPR.player, wg.x, wg.y, bank, { scale: 0.85, flash: wg.flash > 0 });
      this.drawRotor(ctx, wg.x, wg.y, bank, 34);
      this.allyMark(ctx, { x: wg.x, y: wg.y, r: 26 });
    }

    for (const a of this.air) {
      if (a.active === false) continue;
      if (a.kind === 'transport') {
        drawSprite(ctx, SPR.transport, a.x, a.y, a.rot, { flash: a.flash > 0 });
        this.drawBlades(ctx, a.x, a.y + 30, 44, this.time * 24);
        this.drawBlades(ctx, a.x, a.y - 26, 44, this.time * 24 + 0.8);
      } else if (a.kind === 'heli') {
        drawSprite(ctx, SPR.enemyHeli, a.x, a.y, a.rot, { flash: a.flash > 0 });
        this.drawRotor(ctx, a.x, a.y, a.rot, 38);
      } else {
        drawSprite(ctx, SPR.jet, a.x, a.y, a.rot, { flash: a.flash > 0 });
      }
    }

    if (this.boss && this.boss.air) this.drawBoss(ctx);
    for (const r of this.rockets) drawSprite(ctx, SPR.rocket, r.x, r.y, r.a + Math.PI / 2);
    for (const f of this.flares) {
      const k = 1 - f.t / f.life, s = Math.round(3 + 3 * k);
      ctx.fillStyle = 'rgba(255,240,190,' + (0.35 * k).toFixed(3) + ')';
      ctx.fillRect(f.x - s * 2, f.y - s * 2, s * 4, s * 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(f.x - s / 2, f.y - s / 2, s, s);
    }

    for (const b of this.bursts) {
      const f = b.t / b.life;
      if (f < 0.25) {
        ctx.fillStyle = 'rgba(255,190,90,' + (0.8 * (1 - f * 4)).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.6, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = 'rgba(40,38,36,' + (0.75 * (1 - f)).toFixed(3) + ')';
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + b.x;
        const rr = b.r * (0.35 + 0.45 * f);
        const s = b.r * (0.5 + 0.3 * f);
        ctx.fillRect(b.x + Math.cos(a) * rr - s / 2, b.y + Math.sin(a) * rr - s / 2, s, s);
      }
    }

    for (const c of this.clouds) {
      ctx.globalAlpha = 0.86;
      ctx.drawImage(c.img, c.x, c.y, c.w * S * c.scale, c.h * S * c.scale);
      ctx.globalAlpha = 1;
    }

    for (const m of this.pMissiles) drawSprite(ctx, SPR.missile, m.x, m.y, m.a + Math.PI / 2, { scale: 0.8 });

    // Rounds are drawn along their flight, so they streak the right way whichever way the gun points.
    // Every third volley is a tracer: longer, hotter and trailing.
    for (const s of this.pShots) {
      const a = Math.atan2(s.vx, -s.vy); // 0 = straight up
      const turned = Math.abs(a) > 0.06;
      if (turned) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(a); }
      const x = turned ? 0 : s.x, y = turned ? 0 : s.y;
      if (s.tracer) {
        ctx.fillStyle = '#ff9a3a';
        ctx.fillRect(x - 2, y - 4, 4, 30);
        ctx.fillStyle = '#fff3b0';
        ctx.fillRect(x - 2, y - 10, 4, 14);
      } else {
        ctx.fillStyle = '#fffbe0';
        ctx.fillRect(x - 2, y - 8, 4, 14);
      }
      if (turned) ctx.restore();
    }

    for (const s of this.eShots) {
      if (s.flak) {
        ctx.strokeStyle = 'rgba(255,80,60,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.tx - 8, s.ty - 8); ctx.lineTo(s.tx + 8, s.ty + 8);
        ctx.moveTo(s.tx + 8, s.ty - 8); ctx.lineTo(s.tx - 8, s.ty + 8);
        ctx.stroke();
        ctx.fillStyle = '#2b2723';
        ctx.fillRect(s.x - 5, s.y - 5, 10, 10);
        ctx.fillStyle = '#c5cad1';
        ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
        continue;
      }
      ctx.fillStyle = '#ff7a2a';
      ctx.fillRect(s.x - 5, s.y - 5, 10, 10);
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(s.x - 2, s.y - 2, 5, 5);
    }

    this.drawLoads(ctx);
    this.drawOpWorld(ctx);
    this.drawFieldTop(ctx);
    if (this.aShots) for (const s of this.aShots) { ctx.fillStyle = '#c8ff9a'; ctx.fillRect(s.x - 2, s.y - 2, s.big ? 5 : 3, s.big ? 5 : 3); }
    this.drawGuide(ctx);
    if (this.podLock) {
      // red lock-on corners over what the rockets are chasing
      ctx.strokeStyle = 'rgba(255,70,60,' + Math.min(1, this.podLock.t * 3).toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (const t of this.podLock.list) {
        const pos = t.part ? this.bossPartPos(t.part) : t;
        if (t.dead) continue;
        const r = 18;
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          ctx.beginPath();
          ctx.moveTo(pos.x + sx * r, pos.y + sy * (r - 7));
          ctx.lineTo(pos.x + sx * r, pos.y + sy * r);
          ctx.lineTo(pos.x + sx * (r - 7), pos.y + sy * r);
          ctx.stroke();
        }
      }
    }
    for (const r of this.pRockets) {
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(r.x - 2 - r.vx * 0.012, r.y - 2 - r.vy * 0.012, 4, 4);
      drawSprite(ctx, SPR.rocket, r.x, r.y, r.a + Math.PI / 2, { scale: 0.7 });
    }
    if (showPlayer) {
      const blink = p.inv > 0 && Math.floor(this.time * 14) % 2 === 0;
      ctx.globalAlpha = blink ? 0.35 : 1;
      // Nose dips when it surges forward and lifts when it brakes; it leans into turns.
      const pitch = clamp(-p.vy / 520, -1, 1), lean = Math.abs(clamp(p.vx / 600, -1, 1));
      drawSprite(ctx, SPR.player, p.x, p.y + pitch * 3, this.heading(), { sy: 1 - 0.08 * pitch, sx: 1 - 0.07 * lean });
      // Armour plating shows as plates on the stub wings, one per level.
      const plates = this.level('armour');
      if (plates) {
        ctx.save(); ctx.translate(p.x, p.y + pitch * 3); ctx.rotate(this.heading());
        for (let k = 0; k < plates; k++) {
          const side = k % 2 ? 1 : -1, row = Math.floor(k / 2);
          ctx.fillStyle = '#5c6670'; ctx.fillRect(side * 9 - 3, -2 + row * 7, 6, 5);
          ctx.fillStyle = '#9aa4ad'; ctx.fillRect(side * 9 - 3, -2 + row * 7, 6, 1);
        }
        ctx.restore();
      }
      this.drawRotor(ctx, p.x, p.y + pitch * 3, this.heading(), 40);
      // Muzzle flash at the nose, pointing the way the rounds go.
      if (this.muzzleT > 0 && this.gun !== 'pods') {
        const a = this.muzzleA ?? -Math.PI / 2, mx = p.x + Math.cos(a) * 30, my = p.y + pitch * 3 + Math.sin(a) * 30;
        ctx.fillStyle = '#ffd34d'; ctx.fillRect(Math.round(mx - 5), Math.round(my - 5), 10, 10);
        ctx.fillStyle = '#fff6d0'; ctx.fillRect(Math.round(mx + Math.cos(a) * 6 - 3), Math.round(my + Math.sin(a) * 6 - 3), 6, 6);
      }
      ctx.globalAlpha = 1;
      if (p.shield && (p.shieldT > 3 || Math.floor(this.time * 8) % 2 === 0)) {
        // The ring shrinks round like a clock as the shield runs down, and blinks for the last 3 seconds.
        const f = Math.max(0, Math.min(1, (p.shieldT ?? SHIELD_TIME) / SHIELD_TIME));
        ctx.strokeStyle = 'rgba(120,190,255,0.18)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, 44, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(120,190,255,' + (0.6 + 0.3 * Math.sin(this.time * 8)).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(p.x, p.y, 44, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
        text(ctx, String(Math.ceil(p.shieldT ?? SHIELD_TIME)), p.x + 50, p.y + 34, 14, '#9fd0ff', 'center');
      }
      if (p.droneT > 0 && (p.droneT > 3 || Math.floor(this.time * 8) % 2 === 0)) {
        drawSprite(ctx, SPR.drone, p.dx, p.dy, (p.droneAim ?? -Math.PI / 2) + Math.PI / 2);
      }
    }

    this.drawParticles(ctx);
    this.drawLights(ctx);
    if (this.nightLevel > 0.01) this.drawNight(ctx);
    this.drawWeather(ctx);
    if (this.flashT > 0) {
      ctx.fillStyle = 'rgba(255,255,240,' + Math.min(0.8, this.flashT * 2.5).toFixed(3) + ')';
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    if (showPlayer) this.drawReticle(ctx, p);
    ctx.restore();

    this.drawPopups(ctx);
    this.drawHud(ctx);
  }

  drawWeather(ctx) {
    const w = this.weather;
    if (w.level > 0.01 && w.type !== 'snow') {
      ctx.fillStyle = 'rgba(20,30,50,' + ((w.type === 'storm' ? 0.28 : 0.16) * w.level).toFixed(3) + ')';
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    if (w.drops.length) {
      if (w.type === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (const d of w.drops) ctx.fillRect(Math.round(d.x / S) * S, Math.round(d.y / S) * S, S * (d.s > 1.1 ? 2 : 1), S * (d.s > 1.1 ? 2 : 1));
      } else {
        ctx.strokeStyle = 'rgba(190,210,240,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const sx = w.wind * 0.025;
        for (const d of w.drops) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - sx * 18 * d.s, d.y - 18 * d.s); }
        ctx.stroke();
      }
    }
    if (w.flash > 0) {
      ctx.fillStyle = 'rgba(235,240,255,' + Math.min(0.7, w.flash * 4).toFixed(3) + ')';
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }
  }

  // Darkness with holes cut out for every light source, drawn at half resolution.
  drawNight(ctx) {
    if (!this.dark) {
      this.dark = document.createElement('canvas');
      this.dark.width = W / 2;
      this.dark.height = H / 2;
      this.dark.dynamic = true;
    }
    const d = this.dark.getContext('2d');
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W / 2, H / 2);
    d.fillStyle = 'rgba(4,8,24,' + (0.84 * this.nightLevel).toFixed(3) + ')';
    d.fillRect(0, 0, W / 2, H / 2);
    d.globalCompositeOperation = 'destination-out';
    const light = (x, y, r, a = 1) => {
      const g = d.createRadialGradient(x / 2, y / 2, 0, x / 2, y / 2, r / 2);
      g.addColorStop(0, 'rgba(0,0,0,' + a + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = g;
      d.fillRect((x - r) / 2, (y - r) / 2, r, r);
    };
    const beams = [];
    for (const g of this.ground) {
      if (g.kind === 'pad') light(g.x, g.y, 90, 0.8);
      if (this.state === 'playing' && this.hasBeam(g) && g.y > -100) {
        const a = this.beamAngle(g);
        beams.push([g.x, g.y, a]);
        d.fillStyle = 'rgba(0,0,0,0.55)';
        d.beginPath();
        d.moveTo(g.x / 2, g.y / 2);
        d.arc(g.x / 2, g.y / 2, 200, a - 0.17, a + 0.17);
        d.closePath();
        d.fill();
      }
    }
    const p = this.player;
    if (p && p.alive && this.state !== 'title') {
      light(p.x, p.y, 150, 0.9);
      const rp = this.reticlePos();
      light(rp.x, rp.y, 170, 0.75);
      light((p.x + rp.x) / 2, (p.y + rp.y) / 2, 120, 0.5);
    }
    for (const f of this.fires) light(f.x, f.y, 300, 0.9);
    for (const f of this.fireSpots) light(f.x, f.y, 160, 0.6);
    for (const dc of this.decals) if (dc.fire > 0) light(dc.x, dc.y, 130, 0.8);
    for (const q of this.parts) if (q.type === 'boom' && q.t >= 0) light(q.x, q.y, 220 * q.scale, 0.9 * (1 - q.t / q.life));
    for (const s of this.eShots) light(s.x, s.y, 40, 0.9);
    for (const r of this.rockets) light(r.x, r.y, 80, 0.9);
    for (const k of this.pickups) light(k.x, k.y, 70, 0.7);
    for (let i = 0; i < this.pShots.length; i += 3) light(this.pShots[i].x, this.pShots[i].y, 30, 0.6);
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.dark, 0, 0, W, H);
    ctx.imageSmoothingEnabled = smooth;
    // a faint visible glow in each searchlight beam
    ctx.fillStyle = 'rgba(255,240,180,' + (0.07 * this.nightLevel).toFixed(3) + ')';
    for (const [x, y, a] of beams) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, 400, a - 0.17, a + 0.17);
      ctx.closePath();
      ctx.fill();
    }
  }

  // The gunship's drawn rotation: the way it faces (0 = up), which is also the way the cannon fires.
  // Its lean into turns shows as a squash of the sprite, not a turn, so the nose never points off the line of fire.
  heading() {
    const p = this.player;
    return (p.head ?? -Math.PI / 2) + Math.PI / 2;
  }

  drawBlades(ctx, hx, hy, R, a) {
    ctx.fillStyle = 'rgba(230,235,230,0.10)';
    ctx.beginPath();
    ctx.arc(hx, hy, R, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,20,0.6)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const b = a + k * TAU / 3;
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + Math.cos(b) * R, hy + Math.sin(b) * R);
    }
    ctx.stroke();
  }

  drawRotor(ctx, x, y, rot, R) {
    const hx = x + Math.sin(rot) * 9, hy = y - Math.cos(rot) * 9;
    const a = this.time * 28;
    // Blades with a couple of fading after-images for motion blur.
    ctx.lineWidth = 4;
    for (const [lag, alpha] of [[0.22, 0.15], [0.11, 0.3], [0, 0.6]]) {
      ctx.strokeStyle = 'rgba(20,20,20,' + alpha + ')';
      ctx.beginPath();
      for (let k = 0; k < 2; k++) {
        const b = a - lag + k * Math.PI / 2;
        ctx.moveTo(hx - Math.cos(b) * R, hy - Math.sin(b) * R);
        ctx.lineTo(hx + Math.cos(b) * R, hy + Math.sin(b) * R);
      }
      ctx.stroke();
    }
    // tail rotor
    const tx = x - Math.sin(rot) * 28, ty = y + Math.cos(rot) * 28;
    const b = a * 1.7;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx - Math.cos(b) * 9, ty - Math.sin(b) * 9);
    ctx.lineTo(tx + Math.cos(b) * 9, ty + Math.sin(b) * 9);
    ctx.stroke();
  }

  drawGround(ctx, g) {
    const flash = g.flash > 0;
    switch (g.kind) {
      case 'tank':
        drawSprite(ctx, SPR.tankBody, g.x, g.y, g.body, { flash });
        drawSprite(ctx, SPR.tankTurret, g.x, g.y, g.turret + Math.PI / 2, { flash });
        break;
      case 'aa':
        drawSprite(ctx, SPR.aaBase, g.x, g.y, 0, { flash });
        drawSprite(ctx, SPR.aaGun, g.x, g.y, g.turret + Math.PI / 2, { flash });
        break;
      case 'sam': drawSprite(ctx, SPR.sam, g.x, g.y, 0, { flash }); break;
      case 'loco': case 'boxcar': case 'tanker':
        drawSprite(ctx, SPR[g.kind], g.x, g.y, g.body, { flash });
        break;
      case 'flatcar':
        drawSprite(ctx, SPR.flatcar, g.x, g.y, g.body, { flash });
        drawSprite(ctx, SPR.tankBody, g.x, g.y, g.body, { flash, scale: 0.85 });
        drawSprite(ctx, SPR.tankTurret, g.x, g.y, g.turret + Math.PI / 2, { flash, scale: 0.85 });
        break;
      case 'aacar':
        drawSprite(ctx, SPR.flatcar, g.x, g.y, g.body, { flash });
        drawSprite(ctx, SPR.aaBase, g.x, g.y, 0, { flash, scale: 0.8 });
        drawSprite(ctx, SPR.aaGun, g.x, g.y, g.turret + Math.PI / 2, { flash });
        break;
      case 'survivor': {
        const wave = Math.sin(this.time * 9 + g.x) > 0;
        drawSprite(ctx, SPR.survivor, g.x, g.y - (wave ? 2 : 0), 0, { flash });
        if (g.rescueT > 0) {
          ctx.strokeStyle = '#9dff7a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(g.x, g.y, 18, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, g.rescueT / 0.8));
          ctx.stroke();
        }
        break;
      }
      case 'pad': {
        drawSprite(ctx, SPR.pad, g.x, g.y);
        const on = Math.floor(this.time * 3) % 2 === 0;
        ctx.fillStyle = on ? '#9dff7a' : '#2c5424';
        for (const [dx, dy] of [[-24, -24], [24, -24], [-24, 24], [24, 24]]) ctx.fillRect(g.x + dx - 3, g.y + dy - 3, 6, 6);
        break;
      }
      case 'truck': case 'supply': case 'jeep': case 'boat':
        drawSprite(ctx, SPR[g.kind], g.x, g.y, g.body, { flash });
        break;
      case 'soldier': drawSprite(ctx, SPR.soldier, g.x, g.y + Math.sin(g.spin) * 1.5, 0, { flash }); break;
      case 'radar':
        drawSprite(ctx, SPR.radarBase, g.x, g.y, 0, { flash });
        drawSprite(ctx, SPR.radarDish, g.x, g.y, g.spin, { flash });
        break;
      case 'flak':
        drawSprite(ctx, SPR.flakBase, g.x, g.y, 0, { flash });
        drawSprite(ctx, SPR.flakGun, g.x, g.y, g.turret + Math.PI / 2, { flash });
        break;
      case 'fuel': drawSprite(ctx, SPR.fuel, g.x, g.y, 0, { flash }); break;
      case 'pylon': drawSprite(ctx, SPR.pylon, g.x, g.y, g.body, { flash, shadow: false }); break;
      case 'substation': drawSprite(ctx, SPR.substation, g.x, g.y, 0, { flash }); break;
      case 'powerplant': drawSprite(ctx, SPR.powerplant, g.x, g.y, 0, { flash }); break;
      case 'pumpjack': drawSprite(ctx, SPR.pumpjack, g.x, g.y, Math.sin(this.time * 2.2 + g.spin) * 0.07, { flash }); break;
      case 'dam': {
        // Cracks spread across the wall as it takes hits.
        const dmg = GROUND.dam.hp - g.hp;
        ctx.fillStyle = flash ? '#ffffff' : '#3a3632';
        for (let k = 0; k < dmg * 3; k++) {
          const cx = g.x + (hash01(k, 1) - 0.5) * 220, cy = g.y - 6 + hash01(k, 2) * 18;
          ctx.fillRect(Math.round(cx / S) * S, Math.round(cy / S) * S, S * (1 + (k % 3)), S);
        }
        if (dmg > 0 && Math.random() < 0.3) this.parts.push({ type: 'foam', x: g.x + rand(-30, 30), y: g.y + 14, vx: rand(-10, 10), vy: rand(30, 60), life: 0.5, t: 0, ground: true, col: '#b8d8f4' });
        break;
      }
      case 'bunker': drawSprite(ctx, SPR.bunker, g.x, g.y, 0, { flash }); break;
      case 'commando': {
        const bob = Math.sin(g.spin) * 1.5;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(g.x - 4, g.y + 2, 10, 6);
        ctx.fillStyle = '#16240f';
        ctx.fillRect(g.x - 8, g.y - 10 + bob, 16, 20);
        ctx.fillStyle = flash ? '#ffffff' : '#4f8a3a';
        ctx.fillRect(g.x - 6, g.y - 6 + bob, 12, 14);
        ctx.fillStyle = '#2f5424';
        ctx.fillRect(g.x - 5, g.y - 11 + bob, 10, 7);
        ctx.fillStyle = '#9dff7a';
        ctx.fillRect(g.x - 2, g.y - 2 + bob, 4, 4);
        this.allyMark(ctx, g);
        break;
      }
      case 'ftruck': drawSprite(ctx, SPR.truck, g.x, g.y, g.body, { flash }); this.allyMark(ctx, g); break;
      case 'ftank':
        drawSprite(ctx, SPR.tankBody, g.x, g.y, g.body, { flash });
        drawSprite(ctx, SPR.tankTurret, g.x, g.y, g.turret + Math.PI / 2, { flash });
        this.allyMark(ctx, g);
        break;
      case 'allyaa':
        drawSprite(ctx, SPR.aaBase, g.x, g.y, 0, { flash });
        drawSprite(ctx, SPR.aaGun, g.x, g.y, g.turret + Math.PI / 2, { flash });
        this.allyMark(ctx, g);
        break;
      case 'outpost': {
        // Sandbag ring with a flag: red while the enemy holds it, green once taken.
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * TAU, bx = Math.round(g.x + Math.cos(a) * 44 - 8), by = Math.round(g.y + Math.sin(a) * 34 - 5);
          ctx.fillStyle = '#3a3324';
          ctx.fillRect(bx + 2, by + 3, 16, 10);
          ctx.fillStyle = k % 2 ? '#d2be86' : '#bfa972';
          ctx.fillRect(bx, by, 16, 10);
        }
        ctx.fillStyle = '#5a4e36';
        ctx.fillRect(g.x - 1, g.y - 34, 3, 34);
        ctx.fillStyle = g.captured ? '#4fd04a' : '#d0402a';
        const wave = Math.sin(this.time * 6) * 2;
        ctx.fillRect(g.x + 2, g.y - 34 + wave * 0.3, 18, 11);
        break;
      }
      case 'gunboat':
        drawSprite(ctx, SPR.boat, g.x, g.y, g.body, { flash, scale: 1.35 });
        drawSprite(ctx, SPR.aaGun, g.x, g.y - 6, g.turret + Math.PI / 2, { flash, scale: 0.9 });
        break;
      case 'oiltank': {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath(); ctx.arc(g.x + 6, g.y + 6, 30, 0, TAU); ctx.fill();
        ctx.fillStyle = flash ? '#ffffff' : '#b9b8ae';
        ctx.beginPath(); ctx.arc(g.x, g.y, 30, 0, TAU); ctx.fill();
        ctx.fillStyle = '#9c9b92';
        ctx.beginPath(); ctx.arc(g.x, g.y, 22, 0, TAU); ctx.fill();
        ctx.fillStyle = '#7a7972';
        ctx.fillRect(g.x - 2, g.y - 22, 4, 44);
        ctx.fillStyle = '#d0402a';
        ctx.fillRect(g.x - 12, g.y - 3, 24, 6);
        break;
      }
      case 'cracker': {
        // A tall column drawn leaning away from the middle of the screen, like the city towers.
        const lean = 0.16, ox = (g.x - W / 2) * lean, oy = (g.y - H * 0.55) * lean;
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(g.x - 18, g.y - 18, 44, 44);
        ctx.fillStyle = '#4a4c50';
        ctx.fillRect(g.x - 22, g.y - 22, 44, 44);
        for (let k = 0; k <= 8; k++) {
          const f = k / 8;
          ctx.fillStyle = k % 2 ? '#8d8f94' : '#6f7176';
          ctx.fillRect(Math.round(g.x + ox * f - 11), Math.round(g.y + oy * f - 11), 22, 22);
        }
        ctx.fillStyle = flash ? '#ffffff' : '#a8aab0';
        ctx.fillRect(Math.round(g.x + ox - 13), Math.round(g.y + oy - 13), 26, 26);
        ctx.fillStyle = '#d0402a';
        ctx.fillRect(Math.round(g.x + ox - 3), Math.round(g.y + oy - 3), 6, 6);
        break;
      }
      case 'flarestack': {
        ctx.fillStyle = '#5c5e62';
        ctx.fillRect(g.x - 4, g.y - 4, 8, 8);
        const fl = 10 + Math.sin(this.time * 17 + g.spin) * 3 + Math.random() * 3;
        ctx.fillStyle = '#ff8a2a';
        ctx.fillRect(g.x - 5, g.y - 6 - fl, 10, fl);
        ctx.fillStyle = '#ffe07a';
        ctx.fillRect(g.x - 2, g.y - 4 - fl * 0.6, 4, fl * 0.6);
        break;
      }
      case 'samtruck': {
        drawSprite(ctx, SPR.truck, g.x, g.y, g.body, { flash });
        const len = 12 + 21 * (g.raise || 0);
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.body);
        ctx.fillStyle = flash ? '#ffffff' : '#4d5a3a';
        ctx.fillRect(-9, 12 - len, 7, len);
        ctx.fillRect(2, 12 - len, 7, len);
        ctx.fillStyle = '#2b3122';
        ctx.fillRect(-9, 12 - len, 7, 3);
        ctx.fillRect(2, 12 - len, 7, 3);
        if ((g.raise || 0) > 0.95) { ctx.fillStyle = '#ff5a3a'; ctx.fillRect(-7, 9 - len, 3, 3); ctx.fillRect(4, 9 - len, 3, 3); }
        ctx.restore();
        break;
      }
      case 'lander': {
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.body);
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillRect(-12, -24, 30, 54);
        ctx.fillStyle = flash ? '#ffffff' : '#5d6a58';
        ctx.fillRect(-15, -27, 30, 54);
        ctx.fillStyle = '#3f4a3c';
        ctx.fillRect(-12, -21, 24, 39);
        ctx.fillStyle = '#7d8a74';
        ctx.fillRect(-15, 21, 30, 6);
        ctx.fillStyle = '#2d342b';
        ctx.fillRect(-6, 21, 12, 6);
        if (!g.done) { ctx.fillStyle = '#4a5a34'; ctx.fillRect(-9, -18, 18, 15); ctx.fillRect(-9, 0, 18, 15); }
        ctx.fillStyle = '#6d7a66';
        if (g.done) ctx.fillRect(-12, -39, 24, 12); else ctx.fillRect(-15, -30, 30, 3);
        ctx.restore();
        break;
      }
      case 'tower': {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(g.x - 12, g.y - 12, 42, 42);
        ctx.fillStyle = flash ? '#ffffff' : '#7e7c74';
        ctx.fillRect(g.x - 21, g.y - 21, 42, 42);
        ctx.fillStyle = '#5e5c56';
        ctx.fillRect(g.x - 21, g.y + 15, 42, 6);
        ctx.fillStyle = '#2f5560';
        ctx.fillRect(g.x - 12, g.y - 12, 24, 24);
        ctx.fillStyle = '#7fb4c0';
        ctx.fillRect(g.x - 12, g.y - 12, 24, 3);
        ctx.fillRect(g.x - 12, g.y - 12, 3, 24);
        ctx.fillStyle = Math.floor(this.time * 2) % 2 ? '#ff3a2a' : '#5a1a14';
        ctx.fillRect(g.x - 3, g.y - 3, 6, 6);
        break;
      }
      case 'hangar': {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(g.x - 39, g.y - 24, 96, 66);
        for (let k = 0; k < 16; k++) {
          ctx.fillStyle = flash ? '#ffffff' : k % 2 ? '#6c7177' : '#80858b';
          ctx.fillRect(g.x - 48 + k * 6, g.y - 33, 6, 66);
        }
        ctx.fillStyle = '#4c5056';
        ctx.fillRect(g.x - 48, g.y - 33, 96, 4);
        ctx.fillRect(g.x - 48, g.y + 29, 96, 4);
        ctx.fillStyle = '#26282b';
        const door = g.af ? -g.af.side : -1;
        ctx.fillRect(door > 0 ? g.x + 42 : g.x - 48, g.y - 24, 6, 48);
        break;
      }
      case 'parkedjet': {
        const z = g.z || 0;
        drawSprite(ctx, SPR.jet, g.x + 6 + z * 0.6, g.y + 10 + z, g.body, { shadow: true });
        drawSprite(ctx, SPR.jet, g.x, g.y, g.body, { flash, scale: 1 + z / 200 });
        break;
      }
      case 'drum':
      case 'crate':
        if (g.kind === 'drum') this.drawDrum(ctx, g.x, g.y, flash); else this.drawCrate(ctx, g.x, g.y, flash);
        if (g.hookT > 0) {
          ctx.strokeStyle = '#fff3b0';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(g.x, g.y, 20, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, g.hookT / 0.5));
          ctx.stroke();
        }
        break;
      default: if (GROUND[g.kind] && GROUND[g.kind].fx) this.drawField(ctx, g, flash);
    }
  }

  // Cables strung between standing pylons (with a shadow on the ground); broken ends dangle and spark.
  drawPowerLines(ctx) {
    const pix = (x0, y0, x1, y1, col) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / S);
      ctx.fillStyle = col;
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const sag = Math.sin(t * Math.PI) * 10;
        ctx.fillRect(Math.round((x0 + (x1 - x0) * t) / S) * S, Math.round((y0 + (y1 - y0) * t + sag) / S) * S, S, S);
      }
    };
    for (const pl of this.powerLines) {
      const pts = [];
      for (const q of pl.pylons) {
        if (q.obj) { if (!q.obj.gone) pts.push({ x: q.obj.x, y: q.obj.y, up: !q.obj.dead, plant: q.obj.kind === 'powerplant' }); }
        else if (!q.placed || q.x < -40 || q.x > W + 40) pts.push({ x: q.x, y: this.rowY(q.I), up: true });
      }
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        if (Math.max(a.y, b.y) < -60 || Math.min(a.y, b.y) > H + 60) continue;
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / d * 30, ny = (b.x - a.x) / d * 30;
        for (const side of a.plant || b.plant ? [0] : [-1, 1]) {
          const ox = nx * side, oy = ny * side;
          if (a.up && b.up) {
            pix(a.x + ox + 14, a.y + oy + 22, b.x + ox + 14, b.y + oy + 22, 'rgba(0,0,0,0.22)');
            pix(a.x + ox, a.y + oy, b.x + ox, b.y + oy, '#26241f');
          } else {
            for (const [p, q] of [[a, b], [b, a]]) {
              if (!p.up) continue;
              const ex = p.x + ox + (q.x - p.x) / d * 40, ey = p.y + oy + (q.y - p.y) / d * 40 + 18;
              pix(p.x + ox, p.y + oy, ex, ey, '#26241f');
              if (Math.random() < 0.04) this.parts.push({ type: 'spark', x: ex, y: ey, vx: rand(-60, 60), vy: rand(-60, 20), life: 0.2, t: 0, size: S, col: Math.random() < 0.5 ? '#ffffff' : '#ffd34d', ground: true });
            }
          }
        }
      }
    }
  }

  drawPickup(ctx, k) {
    const bob = Math.sin(k.t * 5) * 4;
    const pulse = 0.75 + 0.25 * Math.sin(k.t * 10);
    const col = PICKUPS[k.kind].col;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(k.x - 12 + 14, k.y - 12 + 20, 24, 24);
    ctx.fillStyle = '#141414';
    ctx.fillRect(k.x - 15, k.y - 15 + bob, 30, 30);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = col;
    ctx.fillRect(k.x - 12, k.y - 12 + bob, 24, 24);
    ctx.globalAlpha = 1;
    const lt = PICKUPS[k.kind].letter || k.kind;
    text(ctx, lt, k.x + 1, k.y + bob + 1, lt.length > 1 ? 12 : 16, '#141414', 'center', null);
  }

  // ------------------------------------------------------------ ambient effects: dust, embers, crops, trees, water, light

  updateFx(dt) {
    const p = this.player;
    if (this.state !== 'playing' && this.state !== 'title') return;
    const busy = this.parts.length > 900;
    // Under the rotor, crops lie flat (there is no downwash spray: it read as white blobs under the gunship).
    if (p && p.alive && !busy && (p.dustT = (p.dustT || 0) - dt) <= 0) {
      p.dustT = 0.035;
      const gx = p.x + SHADOW.x * 0.5, gy = p.y + SHADOW.y * 0.5;
      const t = this.terrainAt(gx, gy);
      // Crops lie flat in a ring under the rotor, and stay flattened.
      if (t === 'field' && (!p.cropAt || Math.hypot(p.cropAt.x - gx, p.cropAt.y - (gy + this.travel)) > 18)) {
        p.cropAt = { x: gx, y: gy + this.travel };
        this.flattenCrops(gx, gy);
      }
    }
    // Embers rise from anything burning.
    if (!busy && (this.emberT = (this.emberT || 0) - dt) <= 0) {
      this.emberT = 0.05;
      const src = [];
      for (const f of this.fires) src.push(f);
      for (const f of this.fireSpots) src.push(f);
      for (const d of this.decals) if (d.fire > 0) src.push(d);
      if (src.length) {
        const f = pick(src);
        const w = f.w ? f.w / 2 : 24;
        this.parts.push({ type: 'ember', x: f.x + rand(-w, w), y: f.y + rand(-14, 14), vx: rand(-20, 20), vy: rand(-90, -40), life: rand(0.8, 1.6), t: 0, size: Math.random() < 0.2 ? 6 : 3, col: pick(FIRE), ground: true, ph: rand(0, TAU) });
      }
    }
    for (const q of this.parts) {
      if (q.type === 'ember') { q.x += (Math.sin(q.t * 6 + q.ph) * 30 + this.weather.wind * 0.8) * dt; q.vy *= 0.995; }
      else if (q.type === 'dust') { q.vx *= 0.94; q.vy *= 0.94; }
      else if (q.type === 'leaf') { q.vx *= 0.97; q.vy = q.vy * 0.97 + 10 * dt; q.x += Math.sin(q.t * 8 + q.ph) * 40 * dt + this.weather.wind * 0.5 * dt; }
    }
  }

  // Per-frame feel: things flying through the air, score flying home, alarms, rotor wash in the trees.
  updateJuice(dt) {
    const p = this.player;
    for (const f of this.flyers) {
      f.t = (f.t || 0) + dt;
      f.vz -= 700 * dt;
      f.z += f.vz * dt;
      f.x += f.vx * dt;
      f.y += (f.vy + this.scroll) * dt;
      f.rot += f.spin * dt;
      if (f.kind === 'flip') f.roll += dt * 9;
      if (f.z <= 0 && f.vz < 0) {
        if (f.kind === 'turret') {
          this.explode(f.x, f.y, 0.5);
          this.sfx.at(f.x, f.y).thump();
          this.paintBlast(f.x, f.y, 4);
          this.decals.push({ spr: SPR.tankTurret, x: f.x, y: f.y, rot: f.rot, scale: 1, smoke: rand(1, 2), dark: true });
          f.dead = true;
        } else if (f.kind === 'flip') {
          if (f.bounced) {
            this.decals.push({ spr: f.wreck, x: f.x, y: f.y, rot: f.rot, smoke: rand(2, 4), fire: rand(1, 3) });
            f.dead = true;
          } else {
            f.bounced = true; f.z = 0; f.vz = 120; f.vx *= 0.5; f.vy *= 0.5;
            this.parts.push({ type: 'dust', x: f.x, y: f.y, vx: 0, vy: 0, life: 0.5, t: 0, size: 20, col: '120,100,70', ground: true });
          }
        } else f.dead = true;
      }
    }
    this.flyers = this.flyers.filter((f) => !f.dead && f.y < H + 80);
    this.updateCoins(dt);
    if (this.hudFlash > 0) this.hudFlash -= dt;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.gunFlash > 0) this.gunFlash -= dt;
    // The shield runs down and then switches off.
    if (p && p.shield && this.state === 'playing' && (p.shieldT -= dt) <= 0) {
      p.shield = false;
      this.popups.push({ x: p.x, y: p.y - 44, text: 'SHIELD GONE', t: 0 });
      this.sfx.warn();
    }
    if (!p || !p.alive || this.state !== 'playing') return;
    this.juicePlayer(dt, p);
  }

  // The score counter rolls up to the new total.
  updateCoins(dt) {
    const shown = this.shownScore ?? this.score;
    this.shownScore = shown >= this.score ? this.score : Math.min(this.score, shown + Math.max(10, (this.score - shown) * dt * 5));
    if (this.scorePulse > 0) this.scorePulse -= dt;
    if (this.livesFlash && this.livesFlash.t > 0) this.livesFlash.t -= dt;
  }

  juicePlayer(dt, p) {
    // Low armour: an alarm.
    if (p.hp === 1 && p.maxHp > 1 && (this.alarmT = (this.alarmT || 0) - dt) <= 0) { this.alarmT = 1.1; this.sfx.warn(); }
    // Rotor wash shakes leaves out of the trees below.
    if ((this.washLeafT = (this.washLeafT || 0) - dt) <= 0) {
      this.washLeafT = 0.12;
      const gx = p.x + SHADOW.x * 0.5, gy = p.y + SHADOW.y * 0.5;
      if (this.terrainAt(gx, gy) === 'tree') {
        const b = this.biomeAtY(gy);
        const col = b === 'jungle' ? '#2f7a2a' : b === 'snow' ? '#dfe8f0' : '#4f9a3c';
        for (let k = 0; k < 2; k++) { const a = rand(0, TAU); this.parts.push({ type: 'leaf', x: gx + Math.cos(a) * 20, y: gy + Math.sin(a) * 16, vx: Math.cos(a) * rand(60, 120), vy: Math.sin(a) * rand(60, 120), life: rand(0.6, 1), t: 0, size: S, col, ground: true, ph: rand(0, TAU) }); }
      }
    }
  }
  drawFlyers(ctx) {
    for (const f of this.flyers) {
      const lift = f.z * 0.5, sc = 1 + f.z / 400;
      ctx.globalAlpha = 0.35;
      if (f.kind === 'turret') drawSprite(ctx, SPR.tankTurret, f.x + f.z * 0.2, f.y + f.z * 0.3, f.rot, { shadow: true });
      else drawSprite(ctx, f.spr, f.x + f.z * 0.2, f.y + f.z * 0.3, f.rot, { shadow: true });
      ctx.globalAlpha = 1;
      if (f.kind === 'turret') drawSprite(ctx, SPR.tankTurret, f.x, f.y - lift, f.rot, { scale: sc });
      else drawSprite(ctx, f.roll % TAU > Math.PI * 0.5 && f.roll % TAU < Math.PI * 1.5 ? f.wreck : f.spr, f.x, f.y - lift, f.rot, { scale: sc, sx: Math.cos(f.roll) || 0.05 });
    }
  }

  // Press a ring of flattened stalks into the field under the gunship.
  flattenCrops(x, y) {
    const row = this.rows.find((r) => y >= r.y && y < r.y + ROW_PX);
    if (!row) return;
    const cx = x / S, cy = (y - row.y) / S, R = 9;
    const c = row.canvas, ctx = c.getContext('2d');
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(c.width - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(c.height - 1, Math.ceil(cy + R));
    if (x1 < x0 || y1 < y0) return;
    const img = ctx.getImageData(x0, y0, x1 - x0 + 1, y1 - y0 + 1), d = img.data;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      if (row.info.tiles[px >> 4] !== 'field') continue;
      const dx = px - cx, dy = py - cy, r = Math.hypot(dx, dy);
      if (r > R || r < 3) continue;
      const k = ((py - y0) * img.width + (px - x0)) * 4;
      // Stalks laid flat in a swirl: alternate light and dark bands by angle.
      const band = Math.sin(Math.atan2(dy, dx) * 3 + r * 0.7) > 0 ? 1.12 : 0.86;
      d[k] = Math.min(255, d[k] * band + 6); d[k + 1] = Math.min(255, d[k + 1] * band + 4); d[k + 2] = d[k + 2] * band;
    }
    ctx.putImageData(img, x0, y0);
  }

  // Rivers and the sea move: streaks drift with the current and sunlight glints off the ripples.
  drawWater(ctx) {
    const tm = this.time;
    for (const r of this.rows) {
      if (r.y > H || r.y + ROW_PX < 0) continue;
      const tiles = r.info.tiles, wi = r.info.i;
      for (let c = 0; c < tiles.length; c++) {
        if (tiles[c] !== 'water') continue;
        const x0 = c * ROW_PX;
        for (let k = 0; k < 2; k++) {
          const h = hash(c * 7 + k, wi, 9);
          const yy = (h * ROW_PX + tm * (18 + 10 * h)) % ROW_PX;
          const xx = x0 + ((h * 97 + k * 23) % 36);
          ctx.fillStyle = 'rgba(210,235,255,' + (0.1 + 0.08 * Math.sin(tm * 2 + h * 9)).toFixed(3) + ')';
          ctx.fillRect(Math.round(xx / S) * S, Math.floor(r.y + yy), 12 + (h * 12 | 0), S);
        }
        const g = hash(c, wi, 31);
        if (Math.sin(tm * (2 + g * 3) + g * 40) > 0.9) {
          ctx.fillStyle = 'rgba(255,255,240,0.85)';
          ctx.fillRect(x0 + ((g * 131) % 40), Math.floor(r.y + ((g * 71) % 40)), S, S);
        }
      }
    }
  }

  // Warm light pooled on the ground around fire, explosions, muzzle flashes and tracers.
  drawLights(ctx) {
    if (!this.glowImg) {
      const mk = (rgb) => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(' + rgb + ',0.3)');
        gr.addColorStop(0.3, 'rgba(' + rgb + ',0.1)');
        gr.addColorStop(1, 'rgba(' + rgb + ',0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
        return c;
      };
      this.glowImg = mk('255,160,70');
      this.glowRed = mk('255,70,50');
      this.glowPale = mk('255,240,190');
    }
    const L = [];
    // Kept subtle: a hint of light on the ground, not a wash over the whole area.
    const fl = (s) => 0.85 + 0.15 * Math.sin(this.time * 15 + s);
    for (const q of this.parts) if (q.type === 'boom' && q.t > 0) L.push([this.glowImg, q.x, q.y, 100 * q.scale, 0.8 * (1 - q.t / q.life) ** 1.5]);
    for (const f of this.fires) L.push([this.glowImg, f.x, f.y, Math.max(f.w, f.h) * 0.8, 0.45 * Math.min(1, f.life - f.t) * fl(f.x)]);
    for (const f of this.fireSpots) L.push([this.glowImg, f.x, f.y, 80, 0.4 * fl(f.x)]);
    for (const d of this.decals) if (d.fire > 0 && d.y > -60 && d.y < H + 60) L.push([this.glowImg, d.x, d.y, 60, 0.3 * fl(d.x)]);
    for (const g of this.ground) if (g.kind === 'flarestack' && !g.dead) L.push([this.glowImg, g.x, g.y - 30, 90, 0.5]);
    for (const r of this.pRockets) L.push([this.glowImg, r.x, r.y, 44, 0.4]);
    for (const r of this.rockets) L.push([this.glowRed, r.x, r.y, 40, 0.4]);
    for (const s of this.eShots) if (!s.flak) L.push([this.glowRed, s.x, s.y, 30, 0.35]);
    const p = this.player;
    if (p && p.alive && this.muzzleT > 0) { const a = this.muzzleA ?? -Math.PI / 2; L.push([this.glowPale, p.x + Math.cos(a) * 30, p.y + Math.sin(a) * 30, 70, this.muzzleT * 5]); }
    ctx.globalCompositeOperation = 'lighter';
    let k = 0;
    for (const [img, x, y, r, a] of L) {
      if (a <= 0.02 || y < -r || y > H + r) continue;
      if (++k > 70) break;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawParticles(ctx) {
    for (const q of this.parts) {
      if (q.t < 0) continue;
      const f = q.t / q.life;
      if (q.type === 'wash') {
        // A ring of chunky pixels rather than a smooth line, to match the art.
        ctx.fillStyle = 'rgba(' + q.col + ',' + (0.45 * (1 - f)).toFixed(3) + ')';
        const rr = 10 + q.r * f;
        const n = 10 + Math.floor(rr / 4);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + q.x;
          ctx.fillRect(Math.round((q.x + Math.cos(a) * rr) / S) * S, Math.round((q.y + Math.sin(a) * rr * 0.8) / S) * S, S, S);
        }
      } else if (q.type === 'dust') {
        const s = q.size * (1 + f * 1.4);
        ctx.fillStyle = 'rgba(' + q.col + ',' + (0.42 * (1 - f)).toFixed(3) + ')';
        ctx.fillRect(Math.round((q.x - s / 2) / S) * S, Math.round((q.y - s / 2) / S) * S, s, s);
      } else if (q.type === 'leaf') {
        ctx.globalAlpha = Math.min(1, (1 - f) * 2.5);
        ctx.fillStyle = q.col;
        ctx.fillRect(Math.round(q.x / S) * S, Math.round(q.y / S) * S, S, S);
        ctx.globalAlpha = 1;
      } else if (q.type === 'foam') {
        ctx.globalAlpha = Math.min(1, (1 - f) * 2);
        ctx.fillStyle = q.col;
        ctx.fillRect(Math.round(q.x / S) * S, Math.round(q.y / S) * S, S, S);
        ctx.globalAlpha = 1;
      } else if (q.type === 'debris') {
        ctx.globalAlpha = Math.min(1, (1 - f) * 3);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(q.x - q.size / 2 + q.z * 0.15, q.y - q.size / 2 + q.z * 0.25, q.size, q.size);
        ctx.fillStyle = q.col;
        ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2 - q.z, q.size, q.size);
        ctx.globalAlpha = 1;
      }
    }
    const fb = fireballFrames();
    for (const q of this.parts) {
      if (q.type !== 'boom' || q.t < 0) continue;
      const frames = fb[q.v % fb.length];
      const fr = frames[Math.min(frames.length - 1, Math.floor((q.t / q.life) * frames.length))];
      const w = 40 * S * q.scale * 0.62;
      ctx.drawImage(fr, Math.round(q.x - w / 2), Math.round(q.y - w / 2), w, w);
    }
    for (const q of this.parts) {
      if (q.t < 0) continue;
      const f = q.t / q.life;
      if (q.type === 'smoke') {
        const s = q.size * (1 + f * 1.5);
        const c = q.col || (q.light ? '210,210,210' : '50,50,50');
        ctx.fillStyle = 'rgba(' + c + ',' + (0.5 * (1 - f)).toFixed(3) + ')';
        ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const q of this.parts) {
      if (q.t < 0) continue;
      const f = q.t / q.life;
      if (q.type === 'spark' || q.type === 'ember') {
        ctx.globalAlpha = q.type === 'ember' ? Math.min(1, (1 - f) * 1.5) * (0.6 + 0.4 * Math.sin(q.t * 20 + q.ph)) : 1 - f;
        ctx.fillStyle = q.col;
        ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
      } else if (q.type === 'shock') {
        if (settings.look !== 'clean') continue;
        ctx.globalAlpha = 0.5 * (1 - f);
        ctx.strokeStyle = 'rgba(255,250,235,1)';
        ctx.lineWidth = 2 + 6 * (1 - f);
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.r * (0.15 + f), 0, TAU);
        ctx.stroke();
      } else if (q.type === 'ring') {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(' + (q.col || '255,230,180') + ',' + (1 - f).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.r * (0.3 + f), 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  drawReticle(ctx, p) {
    const rp = this.reticlePos();
    const rx = rp.x, ry = rp.y;
    if (p.charging && !this.twin()) {
      ctx.fillStyle = 'rgba(160,255,120,0.5)';
      for (let y = p.y - 40; y > ry + 24; y -= 16) ctx.fillRect(rx - 2, y, 4, 8);
    }
    const locked = this.ground.some((g) =>
      GROUND[g.kind].friendly ? false : g.kind === 'bridge'
        ? !g.broken && rx > g.x0 && rx < g.x1 && Math.abs(ry - g.y) < 30
        : near(g, { x: rx, y: ry }, this.slots[this.strikeSel].r * this.blastMul() + g.r * 0.5));
    const sw = this.slots[this.strikeSel], bm = this.blastMul();
    if (sw.id === 'cluster' || sw.id === 'napalm') {
      ctx.strokeStyle = 'rgba(255,220,120,0.35)';
      ctx.lineWidth = 2;
      if (sw.id === 'cluster') { ctx.beginPath(); ctx.arc(rx, ry, sw.r * bm, 0, TAU); ctx.stroke(); }
      else ctx.strokeRect(rx - 105 * bm, ry - 27, 210 * bm, 54);
    }
    ctx.strokeStyle = locked ? 'rgba(255,80,60,0.95)' : sw.id === 'missile' ? 'rgba(160,255,120,0.7)' : sw.col;
    ctx.lineWidth = 3;
    const s = locked ? 16 : 20, c = 8;
    ctx.beginPath();
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(rx + dx * s, ry + dy * (s - c));
      ctx.lineTo(rx + dx * s, ry + dy * s);
      ctx.lineTo(rx + dx * (s - c), ry + dy * s);
    }
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillRect(rx - 2, ry - 2, 4, 4);

    // The selected weapon and its ammo sit right by the reticle, with a hint whether it suits the target.
    if (!this.attract) {
      if (this.weaponFlash > 0) {
        const ammo = sw.id === 'missile' ? '' : ' X' + this.ammo[sw.id];
        ctx.globalAlpha = Math.min(1, this.weaponFlash / 0.4);
        text(ctx, sw.name + ammo, rx + 28, ry - 14, 14, sw.col);
        ctx.globalAlpha = 1;
      }
      const e = this.reticleEffect();
      if (e > 1) text(ctx, 'GOOD', rx + 28, ry + 4, 14, '#9dff7a');
      else if (e > 0 && e < 1) text(ctx, 'WEAK', rx + 28, ry + 4, 14, '#ff6a4a');
      if (this.weaponTip && this.weaponTip.t > 0) text(ctx, this.weaponTip.text, rx, ry + 38, 14, '#fff3b0', 'center');
    }
    if (!this.attract && !this.input.padActive) {
      const mx = this.input.x, my = this.input.y;
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(mx - 7, my); ctx.lineTo(mx + 7, my);
      ctx.moveTo(mx, my - 7); ctx.lineTo(mx, my + 7);
      ctx.stroke();
    }
  }

  drawPopups(ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const u of this.popups) {
      const f = u.t / 1.2;
      ctx.globalAlpha = 1 - f;
      text(ctx, u.text, u.x, u.y - f * 40, 18, '#fff3b0', 'center');
    }
    ctx.globalAlpha = 1;
  }

  drawHud(ctx) {
    // Edges pulse red at low armour and flash on every hit.
    const p0 = this.player;
    const crit = p0 && p0.alive && p0.hp === 1 && p0.maxHp > 1 && this.state === 'playing' ? 0.25 + 0.2 * Math.sin(this.time * 7) : 0;
    const red = Math.max(crit, (this.hurtFlash || 0) * 1.6);
    if (red > 0.02) {
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = 'rgba(220,30,20,' + (red * (1 - k / 5) * 0.5).toFixed(3) + ')';
        const w = 12;
        ctx.fillRect(k * w, 0, w, H); ctx.fillRect(W - (k + 1) * w, 0, w, H);
        ctx.fillRect(0, k * w, W, w); ctx.fillRect(0, H - (k + 1) * w, W, w);
      }
    }
    if (this.phase === 'clear' && this.phaseT < 11) this.drawDebrief(ctx);
    const st = this.state;

    if ((st === 'playing' || st === 'paused') && this.player && !this.attract) {
      // Weapon bar: one box per weapon with its key, grouped by the mouse button that fires it.
      // Left button: 1 cannon, 2 rocket pods. Right button: 3-7 the strikes, with a pip per round of ammo.
      const box = (x, key, name, col, sel, dim, sub, pips) => {
        const w = Math.max(96, name.length * 12 + 14);
        ctx.fillStyle = sel ? 'rgba(0,0,0,0.7)' : 'rgba(0,0,0,0.38)';
        ctx.fillRect(x, H - 50, w, 42);
        if (sel) { ctx.fillStyle = col; ctx.fillRect(x, H - 10, w, 3); }
        text(ctx, key, x + 5, H - 43, 8, sel ? col : '#8a9a80');
        text(ctx, name, x + 7, H - 29, 14, sel ? col : dim ? '#5a5f55' : '#c8d0c0');
        if (sub) text(ctx, sub, x + 7, H - 15, 8, '#6f7a68');
        for (let k = 0; k < pips; k++) { ctx.fillStyle = sel ? col : '#a8b0a0'; ctx.fillRect(x + 7 + k * 6, H - 18, 4, 6); }
        return x + w + 4;
      };
      let x = 10;
      text(ctx, 'LEFT BUTTON: GUN', x, H - 58, 8, '#a9b79a');
      x = box(x, '1', 'CANNON', '#fff3b0', this.gun === 'cannon', false, 'GUN LEVEL ' + (this.player.weapon || 1), 0);
      x = box(x, '2', 'ROCKETS', '#c8ff9a', this.gun === 'pods', !this.pods, this.pods ? 'LOCK ON' : 'RK PICKUP', 0);
      x += 14;
      text(ctx, 'RIGHT BUTTON: STRIKE', x, H - 58, 8, '#a9b79a');
      this.slots.forEach((s, i) => {
        const ammo = i === 0 ? 0 : this.ammo[s.id] || 0;
        x = box(x, String(i + 3), s.name, s.col, i === this.strikeSel, i > 0 && ammo === 0, i === 0 ? 'UNLIMITED' : ammo ? '' : 'EMPTY', ammo);
      });
    }

    if ((st === 'playing' || st === 'paused') && this.player && !this.attract) {
      const p = this.player;
      const bx = W - 250, by = H + 2;
      // Armour gauge, bottom right.
      const crit = p.hp <= 1;
      if (!crit || Math.floor(this.time * 4) % 2 === 0) text(ctx, 'ARMOUR', bx - 10, by - 26, 16, crit ? '#ff4d3a' : '#c8d0c0', 'right');
      const step = Math.min(36, Math.floor(220 / (p.maxHp || 3)));
      for (let k = 0; k < (p.maxHp || 3); k++) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(bx + k * step, by - 34, step - 4, 16);
        ctx.fillStyle = k < p.hp ? (crit ? '#ff4d3a' : '#6fb8ff') : 'rgba(255,255,255,0.12)';
        ctx.fillRect(bx + 2 + k * step, by - 32, step - 8, 12);
      }
    }

    if (this.lockWarn && st === 'playing' && Math.floor(this.time * 6) % 2 === 0) {
      text(ctx, 'MISSILE LOCK', W / 2, H - 46, 32, '#ff4d3a', 'center');
    }
    if (this.attract) {
      text(ctx, 'DEMO', W / 2, 40, 32, '#9dff7a', 'center');
      if (Math.floor(this.time * 2) % 2 === 0) text(ctx, 'CLICK TO PLAY', W / 2, H - 50, 32, '#ffffff', 'center');
    }


    if (st === 'title') this.drawTitle(ctx);
    else if (st === 'paused') {
      dim(ctx, 0.45);
      text(ctx, 'PAUSED', W / 2, H / 2 - 20, 64, '#ffd34d', 'center');
      text(ctx, 'CLICK OR PRESS P TO RESUME', W / 2, H / 2 + 40, 24, '#ffffff', 'center');
      text(ctx, 'O  OPTIONS     F  FULLSCREEN', W / 2, H / 2 + 80, 16, '#a9b79a', 'center');
      text(ctx, '1-2 GUN  3-7 STRIKE  Q / WHEEL CYCLE     LAND ON GREEN PADS TO REPAIR', W / 2, H / 2 + 110, 16, '#a9b79a', 'center');
    } else if (st === 'gameover') {
      dim(ctx, Math.min(0.5, this.goT * 0.5));
      text(ctx, 'GAME OVER', W / 2, H / 2 - 60, 72, '#e0503a', 'center');
      text(ctx, 'SCORE ' + this.score, W / 2, H / 2 + 10, 32, '#fff3b0', 'center');
      if (this.newHi) text(ctx, 'NEW HIGH SCORE!', W / 2, H / 2 + 55, 28, '#ffd34d', 'center');
      if (this.goT > 1.5 && Math.floor(this.time * 2) % 2 === 0) {
        text(ctx, 'CLICK TO FLY AGAIN', W / 2, H / 2 + 120, 26, '#ffffff', 'center');
      }
    }
  }

  // How far through the sector: the objectives fill the first 85%, the boss the rest.
  sectorProgress() {
    if (this.phase === 'clear') return 1;
    if (this.phase === 'boss' || this.phase === 'warning') {
      const b = this.boss;
      if (!b || !b.maxHp) return 0.85;
      return 0.85 + 0.15 * (1 - b.parts.reduce((s, q) => s + Math.max(0, q.hp), 0) / b.maxHp);
    }
    const obs = this.objectives || [];
    if (!obs.length) return 0;
    return 0.85 * obs.reduce((s, o) => s + Math.min(1, o.have / o.n), 0) / obs.length;
  }

  // A thin line along the foot of the header: dim, and only brightening for a moment when it moves on.
  drawSectorProgress(ctx) {
    const want = this.sectorProgress();
    const prev = this.shownProg ?? want;
    if (want > prev + 0.001) this.progGlow = 1.2;
    this.shownProg = want < prev - 0.2 ? want : prev + (want - prev) * 0.06; // a new sector resets it
    this.progGlow = Math.max(0, (this.progGlow || 0) - 1 / 60);
    const x0 = 12, x1 = W - 12, y = HUD_TOP - 7, w = x1 - x0, k = this.shownProg;
    const bossX = x0 + w * 0.85;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(x0, y, w, 3);
    const a = 0.35 + 0.45 * Math.min(1, this.progGlow);
    ctx.fillStyle = this.phase === 'boss' ? 'rgba(255,138,42,' + a + ')' : 'rgba(157,255,122,' + a + ')';
    ctx.fillRect(x0, y, w * k, 3);
    // a notch where the boss begins, and the leading edge
    ctx.fillStyle = 'rgba(255,138,42,0.5)';
    ctx.fillRect(Math.round(bossX), y - 2, 2, 7);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.4 * Math.min(1, this.progGlow)) + ')';
    ctx.fillRect(Math.round(x0 + w * k) - 1, y - 1, 3, 5);
  }

  // The header strip above the play area. Row 1: score, multiplier, hi-score, sector, gun level, lives.
  // Row 2: status on the left, objectives on the right, and in the middle the operation panel, the boss bar or the latest banner.
  drawHeader(ctx) {
    const T = HUD_TOP, st = this.state;
    ctx.fillStyle = '#0c0f0b';
    ctx.fillRect(0, 0, W, T);
    ctx.fillStyle = '#2a3324';
    ctx.fillRect(0, T - 2, W, 2);
    if (st === 'title') { text(ctx, 'CHOPPER RAMPAGE', W / 2, T / 2, 32, '#ffd34d', 'center'); return; }
    if (this.hudFlash > 0) {
      ctx.globalAlpha = this.hudFlash / 0.3 * 0.35;
      ctx.fillStyle = this.hudFlashCol || '#ffffff';
      ctx.fillRect(0, 0, W, 40);
      ctx.globalAlpha = 1;
    }
    const sp = this.scorePulse > 0 ? this.scorePulse / 0.18 : 0;
    text(ctx, 'SCORE ' + String(Math.floor(this.shownScore ?? this.score)).padStart(7, '0'), 20, 20 - sp * 2, 24 + Math.round(sp * 3), sp > 0 ? '#ffffff' : '#fff3b0');
    text(ctx, 'HI ' + String(Math.max(this.hi, this.score)).padStart(7, '0'), W / 2, 20, 24, '#ffd34d', 'center');
    text(ctx, 'SECTOR ' + this.sector, W - 420, 20, 24, '#9dff7a');
    // Lives: an icon per gunship (including the one flying) and the count, flashing when it changes.
    const lf = this.livesFlash && this.livesFlash.t > 0 ? this.livesFlash : null;
    if (lf) { ctx.globalAlpha = Math.min(1, lf.t) * 0.35; ctx.fillStyle = lf.col; ctx.fillRect(W - 156, 2, 150, 36); ctx.globalAlpha = 1; }
    for (let i = 0; i < Math.min(this.lives, 4); i++) drawSprite(ctx, SPR.player, W - 140 + i * 24, 20, 0, { scale: 0.55 });
    text(ctx, 'X' + Math.max(0, this.lives), W - 40, 20, 20, lf ? lf.col : '#c8ffb0');
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < (this.player?.weapon ?? 1) ? '#ffd34d' : 'rgba(255,255,255,0.2)';
      ctx.fillRect(W - 200 + i * 14, 12, 10, 16);
    }
    if (this.chain >= 4 && this.chainT > 0) {
      text(ctx, 'X' + this.mult(), 290, 20, 30, '#ff8a2a');
      ctx.fillStyle = '#ff8a2a';
      ctx.fillRect(345, 16, 70 * (this.chainT / CHAIN_TIME), 8);
    }
    ctx.fillStyle = '#1c2219';
    ctx.fillRect(0, 40, W, 1);
    if (!this.player || this.attract) return;
    this.drawSectorProgress(ctx);
    const p = this.player;
    // Left: status, most important first (3 fit).
    const status = [];
    if (p.passengers > 0) status.push(['PASSENGERS ' + p.passengers + '/6', '#9dff7a']);
    if (this.nightLevel > 0.5 && this.ground.some((g) => g.spotT > 0)) status.push(['SPOTTED!', '#ffd34d']);
    if (this.smartBombs > 0) status.push(['ORBITAL STRIKE X' + this.smartBombs + ' (B)', '#ffa088']);
    if (p.shield) status.push(['SHIELD ' + Math.ceil(p.shieldT), p.shieldT < 3 && Math.floor(this.time * 6) % 2 ? '#ffffff' : '#8fcaff']);
    if (p.homingT > 0) status.push(['HOMING ' + Math.ceil(p.homingT), '#c98bff']);
    if (p.droneT > 0) status.push(['DRONE ' + Math.ceil(p.droneT), '#9dff7a']);
    if (this.jamT > 0) status.push(['SAMS BLIND ' + Math.ceil(this.jamT), '#ffd34d']);
    if (this.blackoutT > 0) status.push(['BLACKOUT ' + Math.ceil(this.blackoutT), '#9fd8ff']);
    status.slice(0, 3).forEach(([s, c], i) => {
      const y = 58 + i * 22;
      ctx.fillStyle = c;
      ctx.fillRect(12, y - 6, 8, 12);
      text(ctx, s, 28, y, 16, c === '#ffffff' ? c : '#f2f2ea');
    });
    // Right: objectives.
    if (this.objectives && this.phase === 'mission') {
      text(ctx, 'OBJECTIVES', W - 14, 54, 16, '#ffd34d', 'right');
      this.objectives.slice(0, 3).forEach((o, i) => text(ctx, o.label + ' ' + o.have + '/' + o.n, W - 14, 74 + i * 19, 16, o.have >= o.n ? '#9dff7a' : '#ffffff', 'right'));
    }
    // Middle: banner while it shows, else the operation panel, else the boss bar.
    const x0 = 262, x1 = W - 228, cx = (x0 + x1) / 2;
    const debrief = this.offer && this.phase === 'clear' && this.phaseT < 11;
    if (this.banner && !debrief) {
      const t = this.banner.text;
      const size = textWidth(t, 32) <= x1 - x0 ? 32 : textWidth(t, 24) <= x1 - x0 ? 24 : 16;
      ctx.globalAlpha = Math.min(1, this.banner.t * 2);
      text(ctx, t, cx, 80, size, '#ffd34d', 'center');
      ctx.globalAlpha = 1;
    } else if (this.op) this.drawOpPanel(ctx, x0, x1);
    else if (this.phase === 'boss' && this.boss) {
      const hp = this.boss.parts.reduce((s, q) => s + Math.max(0, q.hp), 0);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(cx - 202, 58, 404, 16);
      ctx.fillStyle = '#e0503a';
      ctx.fillRect(cx - 200, 60, 400 * hp / this.boss.maxHp, 12);
      text(ctx, { crawler: 'IRON CRAWLER', gunship: 'SKY HAMMER', dreadnought: 'DREADNOUGHT', train: 'IRON SERPENT', carrier: 'STORM CARRIER', fortress: 'CLIFF FORTRESS' }[this.boss.type], cx, 92, 16, '#ffd34d', 'center');
    }
  }

  drawTitle(ctx) {
    dim(ctx, 0.45);
    const y0 = 140;
    text(ctx, 'CHOPPER RAMPAGE', W / 2, y0, 84, '#ffd34d', 'center', '#7a1e18');
    text(ctx, 'A TOP-DOWN GUNSHIP STRIKE', W / 2, y0 + 70, 24, '#cfe8c0', 'center');

    const hx = W / 2, hy = y0 + 180;
    drawSprite(ctx, SPR.player, hx + SHADOW.x * 1.6, hy + SHADOW.y * 1.6, 0, { shadow: true, scale: 1.8 });
    drawSprite(ctx, SPR.player, hx, hy, 0, { scale: 2 });
    this.drawRotor(ctx, hx, hy - 9, 0, 80);

    const lines = [
      ['MOUSE', 'FLY'],
      ['HOLD LEFT', 'CANNON: AIRCRAFT & ROCKETS'],
      ['RIGHT / SPACE', 'STRIKE: HOLD TO AIM FURTHER'],
      ['P  O  F  M', 'PAUSE OPTIONS FULLSCREEN MUTE'],
      ['1 / 2  3-7', 'CANNON / ROCKETS   STRIKE WEAPONS'],
      ['W / E', 'STRIKE AIM NEARER / FURTHER'],
      ['B', 'ORBITAL STRIKE'],
      ['GAMEPAD', 'STICK  A=FIRE  B=STRIKE  Y=ORBITAL'],
    ];
    lines.forEach(([k, v], i) => {
      text(ctx, k, W / 2 - 20, y0 + 290 + i * 28, 16, '#ffd34d', 'right');
      text(ctx, v, W / 2 + 10, y0 + 290 + i * 28, 16, '#ffffff', 'left');
    });
    if (Math.floor(this.time * 2) % 2 === 0) text(ctx, 'CLICK TO START', W / 2, H - 56, 32, '#ffffff', 'center');
    text(ctx, 'HI ' + this.hi, W / 2, H - 20, 16, '#9dff7a', 'center');
  }
}

function dim(ctx, a) {
  ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
  ctx.fillRect(0, 0, W, H);
}

installField(Game, { W, H, GROUND, OP_NAMES, FOE_LABELS, CLASS, SECONDARY, VEHICLES, ON_FOOT });
