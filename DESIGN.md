# SOL ROJO — Puerto Palmera  (design contract)

An ORIGINAL open-world crime/driving game for the browser, in the genre of
third-person sandbox crime games. It must NOT copy any existing game: no names,
characters, logos, missions, music, map layouts, HUD art, or catch-phrases from
any existing franchise (e.g. never use words like "Wasted", "Busted",
"Ammu-Nation", "Pay 'n' Spray", "Vice City", "Los Santos", "Leonida", etc.).
Everything here is our own: city, story, brands, radio stations, music.

All player-facing text is in **Spanish**.

## Setting & art direction
- Fictional sunny coastal city **Puerto Palmera** (subtropical, palm trees,
  pastel art-deco low-rises, a glass downtown, a beach and a teal ocean on the
  east, a port with containers to the south, a hillside/villa district north-west,
  a highway loop). Day/night cycle: golden sunsets (orange/pink/purple sky),
  nights with neon (hot pink #ff3d8b, cyan #2de2e6, amber street lights).
- Stylised low-poly but dense & detailed: procedural canvas textures for
  facades (lit windows at night), awnings, rooftops (AC units, water tanks,
  antennas), billboards with our fake brands, street lights, traffic lights,
  palm trees, benches, hydrants, parked cars.
- Protagonist: **Nico Varela**, a getaway driver back in town. Contacts:
  **Marisol "La Jefa" Duarte** (fixer), **Tito Brava** (mechanic),
  **Inspector Ramos** (corrupt cop). Rival gang: **Los Tiburones**.
- Fake brands: "Cerveza Faro", "Pollo Loco Loco", "Banco Palmera", "Mango Cola",
  "Motel Flamenco", "Radio Ola", "Seguros Tortuga", "Cine Coral".

## Tech
- Plain ES modules, no build step. `three@0.160.0` via import map
  (`three` and `three/addons/` from cdn.jsdelivr.net/npm). Nothing else external
  except Google Fonts.
- Everything procedural: geometry, canvas textures, WebAudio synthesis.
  No image/audio files.
- Units: metres, Y up, ground at y = 0 (city is flat; ocean surface at y = -0.6).
- Target 60 fps on a mid laptop. Use InstancedMesh / merged geometry for repeated
  things, few draw calls (<400), shadows only from one directional light with a
  frustum that follows the player. Provide `G.settings.quality` ('low'|'high').

## Files
```
index.html        page, CSS, HUD DOM roots, import map, title screen
js/main.js        bootstrap, game loop, state machine, save/load  (core, owned by lead)
js/util.js        helpers (core)                                   (core)
js/input.js       keyboard / mouse (pointer lock) / gamepad / touch (core)
js/world.js       city generation, roads graph, colliders, sky, day-night, water, lights, post FX
js/camera.js      third-person camera rig (foot / aim / car), collision with buildings
js/player.js      Nico: procedural character mesh + animation, on-foot movement, health
js/vehicles.js    car models, arcade physics, damage/explosions, traffic AI, parked cars
js/npcs.js        pedestrians (walk, flee, die, get run over, drop cash)
js/police.js      wanted level 0-5, cops on foot + police cars, chase AI, arrest
js/combat.js      weapons, hitscan, melee, effects, pickups, explosions helper
js/missions.js    story missions, side activities, markers, shops, money, save data
js/hud.js         radar/minimap, full map, wanted stars, money, health, weapon,
                  notifications, subtitles, big messages, pause menu, title screen
js/audio.js       WebAudio: engines, sirens, guns, explosions, ambience, 3 radio stations
```

## Shared context `G` (created in main.js, passed to every constructor)
```js
G = {
  THREE, scene, camera, renderer,
  settings: { quality: 'high', mouseSens: 1, volume: 0.8, invertY: false },
  time:   { t: 0 /*s since start*/, dt: 0 /*scaled sim dt*/, realDt: 0 /*unscaled frame dt*/, hour: 17.5 /*0-24*/,
            daySpeed: 1/30 /*game hours per real second*/, scale: 1 /*gameplay time scale 0..2 (slow motion)*/ },
  state:  { phase: 'title' /*'title'|'playing'|'paused'|'dead'|'busted'|'cutscene'|'map'*/,
            money: 500, mode: 'foot' /*'foot'|'car'*/ },
  events, // Events instance from util.js: on(name, fn) / off / emit(name, payload)
  input, world, cameraRig, player, vehicles, npcs, police, combat, missions, hud, audio,
  post: null,   // world may set {render(), setSize(w,h)} for post-processing (bloom)
  rng,          // seeded random from util.js
  // core helpers set by main.js:
  save(), load(data), hasSave(), loadSaved(), newGame() /*deletes the save*/,
  resetGame(),  // fresh story: $500, 17:30, pistol 12, no wanted, story 0, player at world.spawn ('game:new' event)
  setPhase(p),  // pausing from 'cutscene' remembers it: setPhase('playing') from paused/map returns to the
                // cutscene while missions.cut / missions._seq is still running
  fade(to, sec),// full-screen black fade layer (z-index 4, under the HUD)
  renderScale, setRenderScale(pr), dynamicResolution, // adaptive pixel ratio (0.75..1.5, auto by fps)
  autoPause,    // true: losing pointer lock / window blur / hidden tab pauses 'playing' and 'cutscene'
  deathFlow,    // {kind:'died'|'busted'|null, t, slow} state of the death/arrest sequence
  fps, simSteps,
}
```
`G.time.scale` multiplies the simulation dt (the weapon wheel sets 0.3); the death/arrest flow adds its own
slow-motion beat on top. Modules that animate UI in real time should use `G.time.realDt`.
Every system module exports ONE class: `export class X { constructor(G) {...}
async init() {...} update(dt) {...} }` plus optionally `serialize()` → plain JSON
and `deserialize(obj)`. `init()` is called in this order:
input, world, cameraRig, player, vehicles, npcs, police, combat, missions, hud, audio.
`update(dt)` order each frame (only while phase is 'playing', 'cutscene', 'dead' or 'busted' — dt is the
scaled sim dt — except hud/audio/cameraRig which always update with the unscaled frame dt):
input, world, player, vehicles, npcs, police, combat, missions, cameraRig, hud, audio.
`dt` is clamped to ≤ 0.05 s. Modules must never throw if another module is
a stub or missing a feature: guard optional calls (`G.audio?.play?.(...)`).
Modules communicate only through `G` and `G.events` — never import each other
(only `three`, `three/addons/...`, and `./util.js`).

## Module APIs (what others may rely on)

### input (core, already written)
`input.down(code)` key held (KeyboardEvent.code, e.g. 'KeyW', 'ShiftLeft', 'Space'),
`input.pressed(code)` true only on the frame it went down, `input.released(code)`,
`input.mouse = { dx, dy, wheel, left, right, leftPressed, rightPressed, locked }`
(dx/dy accumulated this frame, wheel = steps this frame),
`input.axis()` → `{x, y}` movement in [-1,1] (WASD / arrows / left stick / touch stick;
y = +1 forward), `input.look()` → `{x, y}` look delta this frame (mouse+right stick),
`input.action(name)` pressed this frame, `input.held(name)` for named actions:
`'enter'(F/Y-btn) 'jump'(Space) 'sprint'(Shift) 'fire'(LMB/RT) 'aim'(RMB/LT)
'handbrake'(Space) 'horn'(H) 'radio'(R) 'map'(M) 'pause'(Escape/P) 'camera'(C)
'weaponNext'(wheel/E… ) 'weaponPrev' 'reload'(… ) 'interact'(E) 'lookBack'(V)
'accelerate'(W/up/RT) 'brake'(S/down/LT) 'mission'(Enter / D-pad left; A also counts during a cutscene)'`.
`input.weaponSlot()` → 1..5 if a digit was pressed this frame else 0.
Input is sampled once per rendered frame; with `?steps=N` the extra sim sub-steps run with `input.mute(true)`
(no presses / mouse deltas), so a press reaches the sim exactly once and camera/hud/audio still see it.
A click that only (re)acquires pointer lock does not fire. If the browser refuses pointer lock twice
(`input.lockUnavailable`), mouse-look falls back to unlocked mouse movement. Emits `'input:lock' {locked}`.

### world
- `world.size = 1200` (city spans x,z ∈ [-600, 600]); ocean for x > 470 (beach 400..470).
- `world.roads`: `[{ax, az, bx, bz, width}]` axis-aligned road segments.
- `world.nodes`: road graph for traffic `[{id, x, z, links:[nodeId...]}]` at intersections;
  traffic drives on the right, lane centre offset `world.laneOffset` (≈ 3 m) from road centre.
- `world.colliders`: `[{minX, maxX, minZ, maxZ, h}]` solid boxes (buildings, walls, big props).
- `world.collideCircle(x, z, r)` → `{x, z, hit:boolean, nx, nz}` corrected position + normal.
- `world.raycast(origin:Vector3, dir:Vector3(normalised), maxDist)` → `{dist, point:Vector3, normal:Vector3} | null` against colliders + ground.
- `world.groundHeight(x, z)` → 0 on land, -0.6 in the ocean; `world.isWater(x, z)`.
- `world.isRoad(x, z)`, `world.isSidewalk(x, z)`.
- `world.randomSidewalkPoint(near?:{x,z}, radius?)`, `world.randomRoadPoint(near?, radius?)`
  → `{x, z, heading}` (heading along the road).
- `world.nearestNode(x, z)` → node.
- `world.spawn` = `{x, z, heading}` player start (near Nico's safehouse).
- `world.places`: named locations `{ safehouse, hospital, policeStation, garage, sprayShop,
  gunShop, beach, port, downtown, villas, airport? }` each `{x, z, name}` placed on sidewalks
  next to buildings (used by missions/hud/police).
- `world.isNight()` → bool, `world.sunDir` Vector3. World owns sky, fog, lights, water,
  street lights, day/night, optional bloom (`G.post`).
- headings everywhere: radians, 0 = facing +Z, increasing counter-clockwise seen from above,
  i.e. forward vector = `(sin h, 0, cos h)`.

### cameraRig
- `cameraRig.mode` 'foot' | 'aim' | 'car'. Owns `G.camera` transform each frame.
- `cameraRig.yaw`, `cameraRig.pitch` (camera orbit; player movement is relative to `yaw`).
- `cameraRig.getAimRay()` → `{origin:Vector3, dir:Vector3}` from screen centre (crosshair).
- `cameraRig.shake(intensity, duration)`.

### player
- `player.object` THREE.Group (added to scene), `player.position` (=== object.position),
  `player.heading`, `player.velocity` Vector3, `player.radius = 0.4`, `player.height = 1.8`.
- `player.health` (0..100), `player.armor` (0..100), `player.alive`.
- `player.vehicle` → current vehicle or null. `player.enterVehicle(v)` (animates/teleports in,
  sets `G.state.mode='car'`, `v.driver='player'`; if v had an AI driver, that NPC is ejected
  and it's a crime 'carjack'), `player.exitVehicle()`.
- `player.damage(amount, source)`; emits `'player:died'` once at 0.
- `player.respawn(x, z)` full health, on foot.
- `player.setAiming(bool)`, `player.isAiming`, `player.weaponHand` Object3D (right hand) for
  combat to attach gun meshes. `player.playAnim(name)` optional ('punch','shoot','hit').
- Pressing 'enter' near a vehicle (≤ 3.5 m) calls `G.vehicles.nearest(...)` and enters.

### vehicles
- `vehicles.list` array of Vehicle objects:
  `{ id, type, object:Group, position(=object.position), heading, speed (m/s, signed),
     velocity:Vector3, radius≈2.2, length, width, health (0..1000), driver: 'player'|'ai'|'police'|null,
     isPolice, sirenOn, lightsOn, wrecked, color, model }`
- `vehicles.spawn(type, x, z, heading, opts={driver, color, isPolice})` → Vehicle.
  Types: 'compact','sedan','sports','muscle','taxi','van','police','truck','bike'(optional).
- `vehicles.nearest(pos, maxDist, filterFn?)`, `vehicles.damage(v, amount, source)`,
  `vehicles.explode(v)` (uses `G.combat?.explosion?.(pos, radius)` if present + own effect).
- Player driving: arcade physics with drift/handbrake, collisions with world colliders, other
  cars (bump/push), NPCs (`G.npcs?.hitByVehicle?.(npc, v)`), police.
- Traffic AI: ~25-40 cars around player (spawn/despawn ring 60-220 m), follow `world.nodes`,
  stop at red lights (world may expose `world.trafficLightState(nodeId, axis)`), brake for
  obstacles, honk, flee from gunfire. Parked cars along curbs.
- Emits `'vehicle:exploded' {v}`, `'crime' {type:'carjack'|'hitPed'|...}`.

### npcs
- `npcs.list` peds `{ object, position, heading, health, alive, state:'walk'|'flee'|'dead'|... ,
  radius, height, kind:'ped'|'gang'|'cop' }`.
- Pedestrians on sidewalks (density ~40 around player), varied procedural looks
  (shirts, shorts, dresses, skin tones, hats). React: flee from gunshots / explosions,
  argue/shove back if punched, gang members (Los Tiburones, teal bandanas) fight back.
- `npcs.damage(ped, amount, source, hitPoint, dir)`, `npcs.hitByVehicle(ped, vehicle)`,
  `npcs.spawnPed(x, z, opts)`, `npcs.nearest(pos, maxDist, filter)`,
  `npcs.makeDriver()` returns a ped mesh for car drivers (optional), `npcs.eject(x,z)`.
- Dead peds may drop cash pickups (`G.combat?.spawnPickup?.('cash', pos, amount)`), fade after 20 s.
- Emits `'crime'` on kills `{type:'murder', position, severity}`.

### police
- `police.wanted` 0..5 (int), `police.setWanted(n)`, `police.addHeat(amount)`, `police.clear()`.
- Listens to `'crime'` events: severity → wanted. Line-of-sight/radius checks; evade by leaving
  the search radius (shown on radar) for N seconds; stars flash while evading.
- Cops on foot (dark navy uniforms) and police cars (via `G.vehicles.spawn('police', ...)`)
  that chase/ram; at 3+ stars cops shoot (`G.combat.hitscan`), at 4+ roadblocks, 5 "special unit" SUVs.
- Arrest: wanted ≥1, player on foot & slow near a cop for 2 s → emits `'player:busted'`.
- `police.units` list (for radar blips).

### combat
- Weapons: `'fist'`, `'pistol'`, `'smg'`, `'shotgun'`, `'rifle'` (+ `'grenade'` optional) with
  damage, fire rate, spread, range, mag/ammo, procedural gun meshes attached to `player.weaponHand`.
- `combat.weapons` owned `{id: {ammo, clip}}`, `combat.current` id, `combat.give(id, ammo)`.
- `combat.hitscan(origin, dir, range, damage, shooter)` → hit info; tests peds (`G.npcs.list`),
  police (in npcs list with kind 'cop'), vehicles, player (if shooter ≠ player), world (`world.raycast`).
  Effects: muzzle flash, tracer, impact sparks/dust, blood puffs (stylised, not gory).
- `combat.explosion(position, radius, damage, source)` (fireball + smoke + shake + damage all).
- `combat.spawnPickup(kind, position, amount)` kinds 'cash','health','armor','pistol','smg',...
  Player auto-collects on touch. A few weapon/health pickups placed around the map.
- Free aim with crosshair while 'aim' held (camera over-shoulder), soft lock-on optional.
  Drive-by: while in a car, 'fire' shoots pistol/smg sideways toward camera direction.
- Emits `'shot' {position, shooter}` (peds flee, police hear), `'crime'` for shooting.

### missions
- Story (5–7 missions, original). Mission start markers (glowing yellow cylinders with an
  icon letter) at contacts. Mission types to cover: drive somewhere in time, steal a specific car
  & deliver, chase & eliminate a target vehicle, defend/shootout with Los Tiburones, lose a wanted
  level, getaway heist finale. Each has intro subtitles (dialogue lines with speaker), objectives,
  fail conditions (die, busted, vehicle destroyed, timer), money reward.
- Side content: hidden collectible "Conchas Doradas" (20 golden shells), 5 stunt jumps (ramps),
  a street race (checkpoints), taxi or delivery job, rampage optional.
- Shops/places: "Armería Plomo" (gun shop: buy weapons/ammo with money via HUD menu),
  "Pintura Exprés" (drive in to clear wanted for $250, outside police sight),
  hospital (respawn on death, lose $100) & police station (respawn on arrest, lose weapons…).
  Safehouse save point (walk in marker to save — writes localStorage).
- `missions.serialize()` / `deserialize()` hold progress, money, collectibles, weapons.
- `missions.markers` for radar: `[{x, z, color, icon, label}]`.
- `missions.objective` current text, `missions.target` `{x,z}` for the radar route/arrow.

### hud
- Pure DOM/CSS + one canvas for the radar (bottom-left, rotating with camera, roads drawn,
  blips: player arrow, mission markers, objective, police units with search radius,
  shops, safehouse). Health (green) & armor (blue) bars around/under radar.
- Top-right: money, weapon icon + ammo, wanted stars (6 slots show 5 stars; flashing when
  evading), clock.
- Subtitles bottom-centre ("<Nombre>: línea"), objective text, help box top-left
  (context hints: "Pulsa F para entrar al vehículo"), notifications, big centred messages
  (`hud.bigMessage(title, subtitle, ms)` e.g. "HAS CAÍDO", "ARRESTADO", "MISIÓN SUPERADA").
- Full-screen map on 'map' (pan/zoom, legend icons), pause menu with settings (quality,
  sensitivity, volume, invert Y), controls help, resume/save.
- Title screen (shown at phase 'title'): game logo "SOL ROJO", subtitle "Puerto Palmera",
  "Pulsa para empezar" — clicking starts audio + pointer lock and sets phase 'playing'.
- Vehicle: speedometer (km/h) + radio station name toast when changed / on entering a car.
- `hud.help(text, ms)`, `hud.notify(text, ms)`, `hud.subtitle(speaker, text, ms)`,
  `hud.objective(text)`, `hud.bigMessage(title, sub, ms)`, `hud.openShop(items, onBuy)`,
  `hud.showTimer(seconds|null)`, `hud.flash(color)` (damage flash), `hud.hitMarker()`.

### audio
- `audio.unlock()` (called on first user gesture), `audio.play(name, opts={position, volume, pitch})`
  one-shots: 'pistol','smg','shotgun','rifle','punch','explosion','crash','horn','pickup',
  'cash','door','mission','fail','step','glass','reload','empty','ui','splash'.
- Continuous: engine sound for player car (pitch from speed/throttle), tyre screech when
  drifting, sirens for police cars near the player (doppler-ish), city ambience by day,
  crickets at night, waves near the beach, wind at speed.
- Radio (only in cars): 3 original procedurally-generated stations, e.g. "Neón FM"
  (synthwave), "Calle 305" (reggaeton/dembow-style beat), "Brisa Lo-Fi". 'radio' cycles
  stations incl. "Radio apagada". Short procedural DJ jingles optional. Master volume from settings.

## Gameplay feel targets
- On foot: walk 2 m/s, run 6 m/s, sprint 8 m/s, jump, punch. Smooth turning toward movement.
- Car: 0-100 km/h in ~4 s for sports, top 180-220 km/h; grippy-arcade steering with
  speed-sensitive steering, handbrake drift, reverse, camera lags behind and pulls back at speed.
- Damage model: visible smoke at low health, fire then explosion at 0, deformation optional.
- Wanted: punching a ped = 1★ if seen by a cop; killing = 1-2★; killing cops = 3★+.
- Death/arrest (main.js): any live phase (playing / cutscene / paused / map) → 'dead' | 'busted', running
  cutscene is ended, big message + desaturated death cam with a slow-motion beat (≈0.28× for ~2 s), fade to
  black at ~3.5 s, respawn at hospital (−$100) / police station (−$250) under black with a location card,
  then phase 'playing', `'player:respawned' {reason}` and a fade back in. Timed in sim time (never while paused).
  Failsafe: a dead player in 'playing'/'cutscene' with no flow running re-triggers it.
