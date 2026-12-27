import { Game, W, H, HUD_TOP, CH } from './game.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { UI } from './ui.js';
import { Music } from './music.js';
import { Post } from './post.js';
import { createGpu } from './gpu.js';
import { settings } from './settings.js';

const params = new URLSearchParams(location.search);

// Renderer: PixiJS on the GPU by default (?canvas or Options -> Renderer picks the plain Canvas 2D path).
// Either way the game draws through the same Canvas 2D-style API.
const wantGpu = settings.renderer !== 'canvas' && !params.has('canvas');
const gpu = wantGpu ? await createGpu(W, CH) : null;
let canvas = document.getElementById('game');
let ctx, post = null;
if (gpu) {
  gpu.canvas.id = 'game';
  canvas.replaceWith(gpu.canvas);
  canvas = gpu.canvas;
  ctx = gpu.ctx;
} else {
  ctx = canvas.getContext('2d');
  post = new Post(canvas);
  post.setEnabled(settings.look !== 'clean');
}

function resize() {
  // The canvas is the header strip (HUD_TOP) plus the play area: W x CH in game units.
  const scale = Math.min(window.innerWidth / W, window.innerHeight / CH);
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.floor(W * scale), ch = Math.floor(CH * scale);
  if (gpu) {
    gpu.layout(cw, ch, dpr);
    return;
  }
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  canvas.width = Math.floor(cw * dpr);
  canvas.height = Math.floor(ch * dpr);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / CH, 0, 0);
  ctx.imageSmoothingEnabled = false;
  if (post) post.layout();
}
window.addEventListener('resize', resize);
resize();

const input = new Input(canvas, W, H, HUD_TOP);
const sfx = new Sfx();
const game = new Game(input, sfx, { demo: params.has('demo') });
game.music = new Music(sfx);
const ui = new UI(game, input, sfx);
window.__game = game; // handy for poking at things from the dev console
window.__ui = ui;
window.__post = post;
window.__gpu = gpu;

// The simulation always advances in fixed steps, so it behaves the same at any refresh rate.
const STEP = 1 / 120;

// ?sim=N fast-forwards N seconds of game time at load (used for automated screenshots).
for (let i = 0, n = Number(params.get('sim')) / STEP || 0; i < n; i++) { game.update(STEP); input.endFrame(); }

let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.pollPad();
  if (ui.blocking) {
    input.endFrame();
  } else {
    acc += dt * game.dev.timeScale;
    let steps = 0;
    while (acc >= STEP && steps < 24) { game.update(STEP); acc -= STEP; steps++; }
    if (steps === 24) acc = 0;
    if (steps > 0) input.endFrame();
  }
  if (gpu) {
    gpu.begin();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, CH);
    game.draw(ctx);
    gpu.setLook(settings.look !== 'clean');
    gpu.render(game);
  } else {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, CH);
    game.draw(ctx);
    if (post.on !== (settings.look !== 'clean')) { post.setEnabled(settings.look !== 'clean'); post.layout(); }
    post.render(game, W, CH);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
