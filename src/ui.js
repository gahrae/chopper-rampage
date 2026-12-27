// HTML overlays: the Options menu (O) and the developer panel (backtick).

import { settings, saveSettings, resetSettings } from './settings.js';

const el = (html) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
};

// Dev panel spawn buttons, grouped. Each entry is [id, label]; ids go to Game.devSpawn.
const DEV_GROUPS = [
  ['Operations', [
    ['op-rescue', 'Rescue'], ['op-commando', 'Commando raid'], ['op-escort', 'Convoy escort'], ['op-front', 'Front line'],
    ['op-gunboats', 'Gunboats'], ['op-refinery', 'Refinery'], ['op-firebase', 'Firebase'],
    ['op-battery', 'Counter-battery'], ['op-beach', 'Beachhead'], ['op-damtime', 'Dam on time'],
    ['op-medevac', 'Medevac escort'], ['op-prison', 'Free the prisoners'],
  ]],
  ['Bosses and set pieces', [
    ['boss', 'Area boss'], ['carrier', 'Carrier'], ['dreadnought', 'Battleship'], ['fortress', 'Fortress'], ['trainboss', 'Armoured train'],
    ['airfield', 'Airfield'], ['dam', 'Next dam'], ['avalanche', 'Avalanche'], ['powerline', 'Power line'], ['powerplant', 'Power plant'],
  ]],
  ['Enemy ground', [
    ['tank', 'Tank'], ['armor', 'Armour column'], ['quadaa', 'Quad AA'], ['aa', 'AA gun'], ['flak', 'Flak'], ['sam', 'SAM'], ['samtruck', 'SAM truck'],
    ['radar', 'Radar'], ['radarsite', 'Radar + SAMs'], ['bunker', 'Bunker'], ['pillbox', 'Pillbox'], ['mgnest', 'MG nest'], ['watchtower', 'Watchtower'],
    ['fuel', 'Fuel dump'], ['compound', 'Compound'], ['jeep', 'Jeep'], ['troops', 'Troops'], ['company', 'Company'],
    ['manpads', 'MANPADS team'], ['mortar', 'Mortar team'], ['howitzer', 'Howitzer'], ['mrl', 'Rocket truck'], ['launcher', 'Launcher + decoy'],
    ['netted', 'Under a net'], ['convoy', 'Convoy'], ['train', 'Train'], ['lander', 'Landing craft'], ['hovercraft', 'Hovercraft'], ['boat', 'Boat'],
  ]],
  ['Enemy air', [
    ['dive', 'Diving jet'], ['formation', 'Formation'], ['pincer', 'Pincer'], ['heli', 'Helicopter'], ['transport', 'Transport'], ['paradrop', 'Paratroopers'],
  ]],
  ['Terrain and structures', [
    ['tunnel', 'Tunnel mouth'], ['pipeline', 'Pipeline'],
    ['oilwell', 'Burning well'], ['ropebridge', 'Rope bridge'], ['ferry', 'River ferry'], ['beachdef', 'Beach defences'], ['prisoncamp', 'Prison camp'],
    ['hospital', 'Field hospital'], ['village', 'Village life'], ['farm', 'Silos, windmill'], ['pumpjack', 'Pumpjacks'],
  ]],
  ['Friendly and civilian', [
    ['survivors', 'Survivors'], ['bus', 'Bus'], ['medevac', 'Medevac'], ['engineers', 'Engineers'], ['drums', 'Drums + crate'], ['supplychute', 'Crates by chute'],
  ]],
  ['Effects', [
    ['shells', 'Shell trails'], ['smoke', 'Smoke markers'], ['shimmer', 'Heat shimmer'], ['fire', 'Fire'],
  ]],
  ['Pickups', [
    ['pickup', 'Random'], ['A', 'Ammo'], ['W', 'Weapon up'], ['S', 'Shield'], ['B', 'Orbital strike'], ['H', 'Homing'], ['D', 'Drone'],
    ['wcluster', 'Cluster'], ['wbuster', 'Buster'], ['wnapalm', 'Napalm'], ['wguided', 'Guided'], ['gun', 'Rocket pods'],
  ]],
];

export class UI {
  constructor(game, input, sfx) {
    this.game = game;
    this.input = input;
    this.sfx = sfx;
    this.settingsOpen = false;
    this.devOpen = false;
    this.buildSettings();
    this.buildDev();
    this.apply();

    // Handled straight in the key event so fullscreen gets the user gesture it needs.
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Backquote') { this.toggleDev(); e.preventDefault(); }
      else if (e.code === 'KeyO') this.toggleSettings();
      else if (e.code === 'KeyF') this.toggleFullscreen();
      else if (e.code === 'Escape' && this.settingsOpen) this.toggleSettings(false);
    });
  }

  get blocking() { return this.settingsOpen; }

  apply() {
    this.sfx.setVolume(settings.volume);
    if (this.game.music) this.game.music.setVolume(settings.music * 0.7);
    this.input.autoLock = settings.mouseCapture;
    this.input.sens = settings.sensitivity;
    if (!settings.mouseCapture) this.input.releaseLock();
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // ---------------------------------------------------------- options

  buildSettings() {
    const p = el(`
      <div class="panel settings hidden">
        <h2>OPTIONS</h2>
        <label>View (reloads the game)
          <select name="view">
            <option value="classic">Classic 16:9 (1280 x 720)</option>
            <option value="tall">Tall 4:3 (1280 x 960): see further ahead</option>
            <option value="tower">Tower 5:4 (1280 x 1024): see furthest ahead</option>
          </select></label>
        <label>Renderer (reloads the game)
          <select name="renderer">
            <option value="gpu">GPU: PixiJS / WebGL (fastest)</option>
            <option value="canvas">Canvas 2D: for older or unusual graphics drivers</option>
          </select></label>
        <label>Look
          <select name="look">
            <option value="gritty">Gritty: film grain, grime, glow and shockwaves</option>
            <option value="clean">Clean: sharp pixels, fastest</option>
          </select></label>
        <label>Controls
          <select name="controls">
            <option value="mouse">Mouse: the gunship flies to the cursor</option>
            <option value="twinstick">Keyboard + mouse: WASD/arrows fly, mouse aims gun and strikes</option>
          </select></label>
        <label>Handling
          <select name="handling">
            <option value="arcade">Arcade: sticks to the mouse</option>
            <option value="standard">Standard: a little momentum</option>
            <option value="heavy">Heavy: a real helicopter</option>
          </select></label>
        <label>Strike range
          <select name="strikeRange">
            <option value="short">Short: tap 150, hold up to 400</option>
            <option value="medium">Medium: tap 250, hold up to 600</option>
            <option value="far">Far: tap 350, hold up to 800</option>
          </select></label>
        <label class="row"><input type="checkbox" name="mouseCapture"> Mouse capture (the cursor is locked to the game; Esc releases it)</label>
        <label>Mouse capture sensitivity <span data-out="sensitivity"></span>
          <input type="range" name="sensitivity" min="0.4" max="2.5" step="0.1"></label>
        <label>Difficulty (applies to the next game)
          <select name="difficulty">
            <option value="easy">Easy: 5 lives, calmer enemies</option>
            <option value="normal">Normal</option>
            <option value="hard">Hard: angrier and busier</option>
          </select></label>
        <label>Volume <span data-out="volume"></span>
          <input type="range" name="volume" min="0" max="1" step="0.05"></label>
        <label>Music <span data-out="music"></span>
          <input type="range" name="music" min="0" max="1" step="0.05"></label>
        <label class="row"><input type="checkbox" name="shake"> Screen shake</label>
        <div class="buttons">
          <button data-act="reset">Reset to defaults</button>
          <button data-act="close" class="primary">Close (O)</button>
        </div>
      </div>`);
    document.body.appendChild(p);
    this.settingsEl = p;
    p.addEventListener('input', (e) => {
      const t = e.target;
      if (!t.name) return;
      settings[t.name] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value;
      saveSettings();
      if (t.name === 'view' || t.name === 'renderer') { location.reload(); return; }
      this.apply();
      this.syncSettings();
    });
    p.querySelector('[data-act=reset]').onclick = () => {
      const view = settings.view;
      resetSettings();
      if (settings.view !== view) { location.reload(); return; }
      this.apply();
      this.syncSettings();
    };
    p.querySelector('[data-act=close]').onclick = () => this.toggleSettings(false);
  }

  syncSettings() {
    for (const f of this.settingsEl.querySelectorAll('[name]')) {
      if (f.type === 'checkbox') f.checked = !!settings[f.name];
      else f.value = settings[f.name];
    }
    for (const o of this.settingsEl.querySelectorAll('[data-out]')) {
      const v = settings[o.dataset.out];
      o.textContent = o.dataset.out === 'sensitivity' ? v.toFixed(1) + 'x' : Math.round(v * 100) + '%';
    }
  }

  toggleSettings(force) {
    this.settingsOpen = force ?? !this.settingsOpen;
    this.settingsEl.classList.toggle('hidden', !this.settingsOpen);
    if (this.settingsOpen) {
      if (this.game.state === 'playing' && !this.game.attract) this.game.state = 'paused';
      this.input.releaseLock();
      this.syncSettings();
    }
  }

  // ---------------------------------------------------------- developer panel

  buildDev() {
    const p = el(`
      <div class="panel dev hidden">
        <h2>DEV PANEL <small>(&#96; to close)</small></h2>
        <label class="row"><input type="checkbox" data-dev="god"> God mode</label>
        <label>Game speed <span data-v="timeScale"></span><input type="range" data-dev="timeScale" min="0.1" max="2" step="0.05"></label>
        <label>Ground spawns <span data-v="groundMul"></span><input type="range" data-dev="groundMul" min="0" max="4" step="0.1"></label>
        <label>Air spawns <span data-v="airMul"></span><input type="range" data-dev="airMul" min="0" max="4" step="0.1"></label>
        <div class="buttons">Sector <input type="number" min="1" max="99" value="1" class="sector"> <button data-act="sector">Go</button></div>
        <div class="buttons">Weapon <button data-weapon="1">1</button><button data-weapon="2">2</button><button data-weapon="3">3</button>
          <button data-act="life">+1 life</button></div>
        ${DEV_GROUPS.map(([name, list], i) => '<details class="group"' + (i < 3 ? ' open' : '') + '><summary>' + name + ' <small>(' + list.length + ')</small></summary><div class="buttons">' + list.map(([id, label]) => '<button data-spawn="' + id + '" title="' + id + '">' + label + '</button>').join('') + '</div></details>').join('')}
        <div class="buttons"><button data-act="clear">Destroy all enemies</button><button data-act="obj">Complete objectives</button></div>
        <pre class="stats"></pre>
      </div>`);
    document.body.appendChild(p);
    this.devEl = p;
    const dev = this.game.dev;
    for (const f of p.querySelectorAll('[data-dev]')) {
      if (f.type === 'checkbox') f.checked = dev[f.dataset.dev];
      else f.value = dev[f.dataset.dev];
      f.addEventListener('input', () => {
        dev[f.dataset.dev] = f.type === 'checkbox' ? f.checked : Number(f.value);
        this.syncDev();
      });
    }
    p.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const g = this.game;
      if (b.dataset.spawn) g.devSpawn(b.dataset.spawn);
      else if (b.dataset.weapon && g.player) g.player.weapon = Number(b.dataset.weapon);
      else if (b.dataset.act === 'sector') g.setSector(Math.max(1, Number(p.querySelector('.sector').value) || 1));
      else if (b.dataset.act === 'life') g.lives = (g.lives || 0) + 1;
      else if (b.dataset.act === 'clear') g.devClear();
      else if (b.dataset.act === 'obj') g.devObjectives();
      b.blur();
    });
    this.syncDev();
    let frames = 0, t0 = performance.now();
    const tick = () => {
      frames++;
      const now = performance.now();
      if (now - t0 > 500) {
        if (this.devOpen) {
          const g = this.game;
          p.querySelector('.stats').textContent =
            'fps ' + Math.round(frames * 1000 / (now - t0)) +
            '   state ' + g.state + (g.attract ? ' (demo)' : '') +
            '\nsector ' + g.sector + '   pace ' + g.pace().toFixed(2) + '   scroll ' + g.scroll.toFixed(0) +
            '\nground ' + g.ground.length + '  air ' + g.air.length + '  shots ' + g.eShots.length +
            '  rockets ' + g.rockets.length + '  particles ' + g.parts.length;
        }
        frames = 0;
        t0 = now;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  syncDev() {
    for (const o of this.devEl.querySelectorAll('[data-v]')) o.textContent = Number(this.game.dev[o.dataset.v]).toFixed(2) + 'x';
  }

  toggleDev() {
    this.devOpen = !this.devOpen;
    this.devEl.classList.toggle('hidden', !this.devOpen);
    if (this.devOpen) this.input.releaseLock();
  }
}
