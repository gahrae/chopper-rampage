// Player options, saved in localStorage.

const KEY = 'chopperRampage.settings.v1';
const OLD_KEY = 'ironKestrel.settings.v1'; // the game's working title; still read so saved options carry over

export const DEFAULTS = {
  view: 'tall',           // classic 1280x720 | tall 1280x960 | tower 1280x1024
  look: 'gritty',         // gritty (WebGL film look) | clean (plain pixels)
  renderer: 'gpu',        // gpu (PixiJS / WebGL) | canvas (Canvas 2D); applies on reload
  controls: 'mouse',      // mouse (fly to the cursor) | twinstick (WASD flies, mouse aims)
  handling: 'standard',   // arcade | standard | heavy
  strikeRange: 'medium',  // short | medium | far: how far ahead strikes land
  mouseCapture: false,    // pointer lock: the mouse moves the gunship relatively
  sensitivity: 1,
  difficulty: 'normal',   // easy | normal | hard
  volume: 0.5,
  music: 0.5,
  shake: true,
};

function load() {
  try { return JSON.parse((localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY))) || {}; } catch { return {}; }
}

export const settings = Object.assign({}, DEFAULTS, load());

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

export function resetSettings() {
  Object.assign(settings, DEFAULTS);
  saveSettings();
}
