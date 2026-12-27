# Chopper Rampage

**Play it in your browser: https://gahrae.github.io/chopper-rampage/**

A top-down, vertically scrolling helicopter gunship shooter in the style of the 8-bit era, with mouse controls and a 1280-pixel-wide view.
It's written in plain JavaScript and draws on the GPU through [PixiJS](https://pixijs.com) (vendored in `vendor/`, MIT licence), with a Canvas 2D fallback. There's no build step and nothing to install. All art is drawn in code, and all sound and music is synthesised with Web Audio.

## Run locally

```sh
npm start          # or: node serve.mjs 8080
```

Then open http://localhost:8080. You need a local server because ES modules don't load from `file://`.

- `?demo`: autopilot plays by itself.
- `?sim=30`: fast-forwards 30 seconds of game time on load.

## Controls

| Input | Action |
|---|---|
| Mouse | Fly (the gunship follows the cursor) |
| Left button (hold) | Gun. The cannon hits aircraft, incoming rockets and soft ground targets. Rocket pods (from an RK pickup) are a second gun that fires slower salvos of rockets. The rockets lock on to the nearest enemies ahead (red corners) and also hurt armour. W pickups improve both guns |
| Right button / Space | Strike. Tap for a short throw; hold to slide the reticle further ahead, release to fire. How far is set by **Strike range** in Options: short (150 on a tap, up to 400 held), medium (250 to 600, the default) or far (350 to 800) |
| 1, 2 | Choose the gun for the left button: 1 cannon, 2 rocket pods (once fitted) |
| 3-7 | Choose the strike weapon for the right button: 3 missile, 4 cluster, 5 buster, 6 napalm, 7 guided |
| Q / wheel | Cycle through the strike weapons that have ammo |
| W / E | Move the strike aim point nearer / further. It stays where you leave it; holding the strike button still slides it out from there (not in keyboard + mouse mode, where W flies and strikes land on the cursor) |
| R | Winch: drop the load you're carrying (hover slowly over a drum or crate to hook it) |
| Middle button | Swap between the cannon and the rocket pods |
| B | Orbital strike |
| P / Esc | Pause |
| O | Options (view size, look, controls, handling, strike range, mouse capture, difficulty, volume, music, screen shake) |
| F | Fullscreen |
| M | Mute |
| ` (backtick) | Developer panel: god mode, spawn anything, jump sectors, game speed |
| Gamepad | Left stick flies, A fires, B strikes, X winch drop, Y orbital strike, LB next strike weapon, RB swaps guns, Start pauses |

**Keyboard + mouse mode** (Options → Controls): WASD or the arrow keys fly, the mouse aims the cannon, and strikes land on the cursor.

## Pickups and weapons

Destroyed enemies drop pickups. Strike weapons come from pickups (there's no shop):

| Pickup | Effect |
|---|---|
| W | Improves the cannon and rocket pods |
| S | Shield for 15 seconds (or until hit). The ring round the gunship runs down like a clock and blinks for the last 3 seconds |
| B | Orbital strike |
| H | Homing rockets for a while |
| D | Wingman drone for a while |
| A | Ammo for the strike weapons you carry |
| CL, BU, NA, GU | Cluster, buster, napalm, guided. Each goes into its own slot (keys 4-7), or tops it up if you have some already. Max 9 rounds each (more with Ammo Racks). Weapons that suit the area turn up more often |
| RK | Fits rocket pods as a second gun: press 2 (or middle click, gamepad RB) to use them. A second RK is worth 1,000 points |

You start with cluster and buster.

## Debrief and upgrades

After each boss a short debrief shows over the game (time, accuracy, operations, civilian damage, top kills and a medal). The battle holds still while it's up.

A medal earns an upgrade (gold earns two). Three upgrade cards appear under the debrief: pick one with a click, keys 1-3, or LB/RB and A on a gamepad. Gold gives a second pick from a fresh set of three. Without a medal, click or press Enter to carry on, or wait and the next sector starts by itself.

| Upgrade | Levels | Effect |
|---|---|---|
| Armour Plating | 5 | +1 armour point per level (plates show on the stub wings). At level 5, crashing into aircraft does no damage |
| Ammo Racks | 3 | +1 round per pickup, +3 max ammo, and at least 1 round of each strike weapon you've found at the start of every sector |
| Quick Reload | 2 | Strikes are ready 25 % sooner per level |
| Rapid Feed | 3 | Cannon and rocket pods fire 12 % faster per level |
| Door Gunners | 2 | Side guns fire at targets to your left and right; level 2 adds a tail gun |
| Wingman | 1 | A friendly gunship flies beside you and shoots. It can be shot down, and comes back next sector |
| Long-Range Sight | 1 | Strikes reach 30 % further, and the reticle slides out faster |
| Heavier Warheads | 2 | +15 % blast radius per level (more cluster bomblets, wider napalm) |
| Flares | 2 | Flares pop out when a homing missile closes in, and it chases them instead. Ready every 20 s (12 s at level 2) |
| Field Repair | 1 | +1 armour point after 45 s without a hit |
| Uprated Engines | 2 | +10 % speed and quicker response per level |
| AP Rounds | 1 | The cannon chips armour: every 4th hit on a tank, AA gun or SAM does damage |
| Twin Strike | 1 | Missile strikes fire as a pair |
| Priority Uplink | 1 | Carry 4 orbital strikes, and start each sector with at least 2 |


The reticle shows the selected weapon and its ammo, and says **GOOD** or **WEAK** when it's over a target that weapon is strong or weak against. Hits show **EFFECTIVE** or **WEAK HIT**.

The weapon bar at the bottom groups the weapons by the button that fires them: the guns (1-2) on the left button, the strikes (3-7) on the right. Weapons you don't have yet, or have run out of, are greyed out. A strike that runs out falls back to the missile.

| Pickup | Weapon | Best against | How it behaves |
|---|---|---|---|
| - | Missile | All-rounder | Fast, unlimited, always loaded |
| CL | Cluster | Infantry, trucks | Canister bursts into a wide carpet of bomblets; weak against armour. Ideal for infantry companies |
| BU | Buster | Bunkers, armour | Slow fall, deep blast, shockwave; flattens buildings |
| NA | Napalm | Troops, woods | Burning strip that sets trees, crops and houses alight; fire spreads |
| GU | Guided | Moving targets | A laser follows your reticle until it lands; strong against armour |

Houses crack, then collapse, under strikes; each one you damage costs 150 points (enemy vehicles that drive through them cost you nothing). Clear a sector with no civilian damage for a 3,000-point **clean run** bonus. Destroying a whole convoy, train, armoured column, compound, power line or airfield gives a **clean sweep** bonus.

## Layout

- `src/main.js`: canvas scaling (letterboxed, HiDPI aware) and the game loop
- `src/gpu.js`: the PixiJS renderer. A small Canvas 2D-style drawing layer turns the game's draw calls into pooled Pixi sprites and graphics, and the gritty look runs as a Pixi filter
- `src/post.js`: the gritty look for the Canvas 2D fallback
- `vendor/pixi.min.mjs`: PixiJS 8.24.0 (MIT, see `vendor/PIXI-LICENSE.txt`)
- `src/game.js`: game states, entities, spawning, collisions and rendering
- `src/fieldops.js`: the newer operations and their units, structures and effects, mixed into the game at start-up
- `src/terrain.js`: procedural ground in seven areas (rivers, roads, railways, bridges, dams, airfields, fields, forests, farmhouses, coastline, ocean islands, canyons, jungle), built one row at a time
- `src/sprites.js`: pixel-art sprites defined as character maps
- `src/audio.js`: synthesised sound effects (stereo positioned, muffled with distance, with reverb on big blasts) and the rotor loop
- `src/music.js`: chord-driven sequencer (lead with echo, arpeggios, bass, pads, drum fills) and six original tunes: one for the title, one for each kind of area, one for bosses
- `src/input.js`: mouse, keyboard and gamepad
- `src/font.js`: 5×7 pixel font
- `src/settings.js`: saved player options
- `src/ui.js`: Options menu and developer panel overlays
