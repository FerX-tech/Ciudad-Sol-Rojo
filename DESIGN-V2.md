# SOL ROJO v2: design contract

Extends `DESIGN.md`. Where they disagree, this file wins. Code comments in the stub modules repeat the parts each builder
needs. Numbers marked (start) are untested tuning values: change them when play says so. Everything else is decided.

Status words used below: **works** = implemented and checked in the browser by the foundation; **hook** = the call site
exists, the feature does not; **to do** = a package owns it.

## 1. Ground rules

- **Originality is a hard rule.** No names, characters, logos, places, layouts, missions, music, HUD art or phrases from any
  existing game, and no real vehicle, aircraft or weapon brands. The nightclub the user asked for by name belongs to another
  game, so ours is a different place: **La Medusa Eléctrica**, with its own name, owner, logo, architecture, interior and
  music. Never write the other name in the project.
- Club tone: neon dance club with choreographed stage shows. Clothed adult performers, no nudity, no sexual content.
- All player-facing text is in Spanish. Keyboard, gamepad and touch all work for every new feature.
- 60 fps on a mid laptop. Outdoor frame under 400 draw calls, shadow and post passes included. Low quality is respected.
- Old saves load. The PWA installs offline: a new js file goes into `sw.js` `APP_SHELL` in the same change.
- Generation is deterministic. Never take numbers from `G.rng` in the middle of the existing world sequence; new content
  uses `makeRng(ownSeed)`.

**Imports.** Systems still talk only through `G` and `G.events`. Any module may import `three`, its addons, and these pure
modules: `util.js`, `layout.js` (frozen data), `carmodels.js` (geometry builders). Nothing else. A system never imports a
system (`main.js` excepted).

**Axes.** Metres. North = −Z, south = +Z, ocean = +X. Heading 0 = +Z, forward = (sin h, 0, cos h). Local +X of vehicles and
rooms is the LEFT side. Vehicle groups rotate in order YXZ: +rotation.x = nose down, +rotation.z = banks right.

## 2. Modules

| File | `G.` key | Role | Foundation status |
|---|---|---|---|
| `js/layout.js` | (data) | bounds, airport, club, district, special doors, flight envelope | complete |
| `js/carmodels.js` | (builders) | car geometry, wheels, occupants, `buildCabin` | v1 geometry moved here; `buildCabin` returns null |
| `js/gfx.js` | `gfx` | quality tiers, budgets, env materials, post chain | tiers and registry work |
| `js/aircraft.js` | `aircraft` | planes, helicopters, parachute, flight cameras, air traffic | API only |
| `js/interiors.js` | `interiors` | doors, rooms, lifts, loot | transition, frame, collision, light pool, save exit work |
| `js/club.js` | `club` | La Medusa Eléctrica | hours and beat clock work |
| `js/story2.js` | `story2` | Act 2 and extra jobs | empty; the registry in missions.js works |
| `js/intro.js` | `intro` | opening and first minutes | hook in hud `_startGame` works; `ready = false` |

Construct / init order: input, world, gfx, cameraRig, player, vehicles, aircraft, npcs, police, combat, interiors, club,
missions, story2, intro, hud, audio. Sim order: world, player, vehicles, aircraft, npcs, police, combat, interiors, club,
missions, story2, intro. Every frame, in any phase: cameraRig, gfx, hud, audio.

New events: `game:load {data}`, `space {space, prev}`, `interior:enter {id, kind, door}`, `interior:exit {id, kind, door}`,
`player:bailed {v, height}`. Aircraft must emit `aircraft:takeoff {v}`, `aircraft:landed {v, vy, place}`,
`aircraft:crashed {v}`. Club must emit `club:show {id, name}`.

## 3. Map

Rects are always `[x0, x1, z0, z1]`, in `layout.js`, in building records and here.

`world.bounds = {x0, x1, z0, z1}` plus `rasterW, rasterH, rasterOX, rasterOZ` replace every baked extent. HUD map, radar,
clamps, collider grid, lamp grid, far shadow and chunk grids derive from them. Raster index:
`raster[(z + rasterOZ | 0) * rasterW + (x + rasterOX | 0)]`. Classes: 0 lot, 1 road, 2 sidewalk, 3 sand, 4 water, 5 park,
7 pier, **8 tarmac** (new; palette ready in the HUD), 255 outside.

`layout.BOUNDS` is `BOUNDS_V1` today. Package MUNDO-A changes that one line to `BOUNDS_V2` (z1 = 1100) in the same change that
generates the south. Booting with V2 already works: the map, radar and collision cover z 600..1100 (empty ground).

**The map grows south only.** Existing coordinates, shells, ramps, missions and saves do not move.

### Las Salinas (new district, z 560..720)
- `ZL` gains 640 *Calle Salinera* (width 12) and 720 *Avenida del Aeropuerto* (width 18, main). Every existing X street
  continues from z = 560 to z = 720, so 13 columns get two more nodes each and z = 560 nodes become 4-way.
  z = 560 remains *Autopista Sur*. The outer ring now closes on z = 720.
- About 24 cells of 80 m, z 570..711, appended to the block list AFTER the old ones so that shop order and random placement
  of the old city do not shift. Character: salt works turned into workshops, motels, low flats and airport hotels; pale
  concrete, turquoise trims, faded murals, sodium lamps. Reuse generators; add 2 or 3 facade palettes.
- New stunt ramps go after ALL the old ones, the two in `_genCoast` included: `world.ramps` positions are saved jump ids.
- Cell (320, 640) is the club's (`layout.CLUB`). `districtName` already knows the airport and Las Salinas when the V2 bounds are
  on; `_districtOf` (generation) must test z > 560 first.
- Remove the lookout at x 376..402, z 570..600. The *Bulevar del Mar* (x 376..394) ends at the junction with z = 720: south
  of it is airfield. Only the promenade (x 394..402), beach props and lamps continue, to z = 945; the beach continues under
  the runway platform. The south edge wall, trees and breakwater move to z = 1090..1100 with a gap at
  the runway ends.
- Hills: stadium shape. The southern half circle shifts by +500 in z with a straight side in the west; inner radius goes
  from 760 to at least 880, which also fixes today's bug (hills bury the ring highway at both west corners: ground 3.0 m at
  (−560, −560), 3.8 m at (−560, 560)). Cut a valley west of the runway inside
  `AIRPORT.clearZone`: `world.terrainHeight` is 67.8 m at (−620, 1000) today and must be under 12 m in the whole zone.
- Hills are solid (works): `world.terrainHeight(x, z)` samples the triangles of the hill bucket through `_rasterTerrain(b)`, and
  `groundHeight`, `supportAt` and `raycast` use it outside the map bounds. Inside the bounds it is always 0, so no hill triangle
  may rise above 0 there. Any new land outside goes into the same bucket before that call.
- The grass base plane is 0.5 m deep under the city (`_genOutskirts`, constant `Z1`) to avoid flicker. MUNDO-A moves `Z1` to `BZ1`
  and covers all the new land with its own ground at about y 0: a gap would show as a pit.

### Aeropuerto Punta Garza (z 729..1075, all numbers in `layout.AIRPORT`)
- Runway 09-27 along X: x −440..440, z 1000, width 40; the last 50 m stand on a concrete platform over the beach
  (`seaPlatform`), so take-off 09 climbs over open sea. Parallel taxiway z 946, five connectors, apron, three open hangars,
  terminal (14 m), tower (42 m, lift and roof), aeroclub, fuel, windsock, heliport with pads H1..H3.
- Access: vehicle gate at (265, 729) with a breakable barrier, and *Camino de los Hangares*, a real road loop
  (−400,720) → (−400,880) → (−240,880) → (−240,720). Its two inner corners are new nodes linked to each other and to the
  existing grid nodes, so traffic, GPS and police reach the airfield. The terminal kerb gets walk strips so people appear.
- Runway, taxiway and apron are raster class 8, never `world.roads`. Paint is ground geometry (`gq`, M_GROUND) at
  least 0.06 m above the tarmac, not `pbox`:
  props vanish at 140-235 m and the markings must be seen from the air. Edge lights go through the lamp grid or `sbox`.
- Vehicles have no off-road drag on class 8 (vehicles.js: treat 8 like 1).
- Nothing taller than 12 m inside `clearZone`.

New `world.places` (MUNDO-A): `airport`, `terminal`, `tower`, `heliport`, `aeroclub`, `hangarA`, `hangarB`, `hangarC`,
`runway09`, `runway27`, `club`, `clubBack`, `salinas`. Each `{x, z, heading, name}`, x,z on walkable ground.

## 4. Vertical support API (works)

```js
world.collider(x0, z0, x1, z1, h, { y0 = 0, walk = true, tag })   // during generation
world.addColliders([{ minX, maxX, minZ, maxZ, y0, h, walk, tag }]) // at runtime, returns the list (marks dyn: true)
world.removeColliders(list)
world.supportAt(x, z, feetY = 0, r = 0.28, step = 0.45, out)  // -> { y, kind: 'ground'|'water'|'solid'|'space', c, water }
world.floorAt(x, z, y, step)                                       // -> y only
world.collideCircle(x, z, r, maxH, headY, air = false)             // 2D push; boxes outside [headY, maxH] are ignored
world.collideAt(x, z, r, feetY, air = false)                       // the right call for anything that can leave the street
world.terrainHeight(x, z)                                          // hills outside the map bounds, 0 inside
world.inBounds(x, z, m) · clampX(x, m) · clampZ(z, m)
world.addBuilding(rec) · addDoor(rec) · doorById(id) · nearestDoor(x, z, max, y) · addHelipad({ id, x, y, z, r, name })
player.teleport(x, y, z, heading) · player.supportY
vehicles.spawn(type, x, z, heading, { y })
player.rideAs(v, { seat, canLeave })                               // Telmo as a passenger, see below
```

Rules:
- `c.h` IS the walkable top. MUNDO-B makes it equal to the visible roof: art deco and flats are 1 m too high today, houses
  2 m, industrial 1.6 m, hospital and police about 0.8 m. Towers get one box per tier instead of a full podium box.
  Parapets are separate thin boxes 0.9 m high. Poles, trees, cranes and hedges get `walk: false`.
- `raycast` respects `y0` and hits the hills outside the city.
- **Map limits.** Four invisible boxes 30 m high, tag `limit`, keep walkers and cars inside. Rays never hit them. Bodies in the
  air must pass `air = true` to `collideCircle` (aircraft.js always, also when low over the sea); the player does it alone.
- **Open shells** (hangars, canopies, the fuel roof): three thin wall boxes plus a roof box with `y0` at its underside. One full
  box would be solid.
- Outside the map: Telmo is not clamped while in the air. If he lands on the hills, a short fade takes him to the nearest
  street; in the sea, the current returns him to the beach (works). VUELO also turns the parachute gently back inside.
- **Passenger** (works): `rideAs` seats him at once in `meta.seats[seat]`, or `meta.pass` in cars. The driver goes on: an AI,
  `aircraft.autopilot`, or `v.driver = 'script'` with `v.autopilot(v, dt)` writing `v.ctrl`. `player.passenger` is set,
  `input.context()` is `ride` and every control but the camera is off. `canLeave: 'jump'` lets F jump out above 6 m. A car with
  driver `script` cannot be entered: set `v.driver = null` when the ride is over.
- Blasts and noises use 3D distance (`levelGap` in util.js): nothing in the air or indoors reaches the street (works).
- Records: building `{ id, kind, rect: [x0,x1,z0,z1], h, roofY, front, heading, doors: [] }`; door
  `{ id, x, z, heading (outwards), kind, name, building, hours: [open, close] | null, space?, floors?, y?, floor?, at?, street? }`
  (last five: section 5, Lifts). `addDoor` computes `ox, oz`, the free spot in front. `_provisionalDoors()` places six test doors on today's markers;
  MUNDO-B deletes it when it registers the real ones with the same ids.
- Player: roofs work, falls are capped at 55 m/s, damage as in v1. Vehicles drive on roofs.

## 5. Interiors

**One technique: the sky pocket.** A single room exists at a time. It is built straight above its door (same x, z) with the
floor at `SPACE_Y` = 1000 m, behind a 0.28 s fade (controls are off meanwhile, and it is called off if he gets into a car or dies). Everything that works in x, z (radar, district, GPS, streaming, clamps,
police search, saves) keeps working because the player never leaves the map. Works today with a placeholder room.

Local frame: origin at the anchor door, +Z into the building, +X to the left of who walks in, multiples of 90° only.
Buildings with several doors (terminal, club) share one full-size room: secondary doors carry `space: 'anchorId'`.

```js
interiors.registerKind(kind, builder)               // builder(ctx) -> room, documented in js/interiors.js
interiors.enter(doorOrId, { instant, floor, at: [lx, lz, h] })  · exit({ door, to: {x,y,z,heading}, instant }) · forceExit()
interiors.spot(doorId, lx, lz, heading, ly, { floor, via }) -> { x, y, z, heading, space, door }   // needs no built room
interiors.isOpen(door) · unlocked (Set of door ids that ignore hours) · streetDoor(door) · spaceId(anchor, floor)
interiors.toWorld(door, lx, ly, lz) · frame(door) · inside · room · near
```

How each system behaves inside (`world.space` is the only switch; `world.isIndoors(p)`, `world.outdoorPos(p)` help):

| System | Behaviour | Status |
|---|---|---|
| World | city, sky and water hidden, sun and fog off, hemisphere from `space.light`, camera far 160 | works |
| Lights | pool of 4 PointLights (2 in low), lent through `room.lamps`; nobody creates lights at runtime | works |
| Camera | same boom, collides with room boxes; street height rules off. Rooms at least 2.8 m high and 3.5 m wide | works |
| Vehicles | hidden, streaming paused | works |
| NPCs | street crowd paused. Room people: `spawnPed` with `y`, `persistent: true`, `idle` or `controller`; removed in `onExit` | hook |
| Police | nobody spawns or sees through walls; the search stays at the door and cools down. At 3+ stars up to 3 officers come in after 8 s if they saw him enter | first part works, entry to do |
| Combat | hits, grenades, debris, casings and decals use the room floor | works |
| Radar | dims the city and draws `space.plan` with the room name; the big map shows the door | to do (HUD) |
| Audio | outdoor buses down to 10 % and low-passed at 500 Hz, short room reverb, room tone by kind | to do (AUDIO) |
| Missions | markers with a `space` show at the door until the player is in that room | works |
| Saves | store the outside of the door; nothing is ever loaded indoors | works |
| Death, arrest, load, retry, back to the title | `forceExit()` first, always to the street door | works |
| Door prompt | G at a door goes in and out; closed doors say their hours | works (the six provisional doors stay silent) |

**Kinds and generator.** `kind` comes from the building: `house` (2 plans), `flat` (lobby, lift, one flat by floor), `shop_*`
by shop type (food, clothes, laundry, tattoo, bar, music, electronics, pharmacy), `office` (lobby, lift, floor), `hotel`,
`villa`, `warehouse`. Generic rooms are built from a kit (walls with openings, skirting, windows with a painted view,
furniture as merged boxes with vertex colours, one shared 1024 atlas) from the door's own seed, so a door always opens the same
room. Closed shops say their hours. Hand-made: every id in `layout.SPECIAL_DOORS` (safehouse, gun shop, police, hospital,
cinema, motel, workshop, bank, Torre Valcárcel, terminal, tower, aeroclub, heliport); the club belongs to `club.js`.

**Which doors open:** every building in `world.buildings` has at least one door that opens. Houses, villas and flats without
a shop have no door today: MUNDO-B adds real door geometry (recess, frame, step, lamp). Shop doors take the exact position of
the painted door (0.65, 2.00 or 3.36 m along the 4 m bay, width 0.93).

**Lifts and roofs** (data model works, menu and rooms to do). A building with a lift has one anchor door with
`floors: [{ id, label, kind }]`. The street level is floor `null`; each stop is a separate room in the same pocket, with space id
`anchorId@floorId`, its own seed and `ctx.floor`. Its builder returns `arrive: [lx, lz, h]`, in front of the lift.
- `enter(anchor, { floor })` while inside is the lift; `enter(anchor, { floor: null })` returns to the lobby. INTERIORES shows it
  as a menu (`hud.openShop`-style list: Planta baja, Piso, Azotea).
- Roof: `exit({ door: hutId })`. MUNDO-B places roof huts on flats, hospital, police, hotel, Torre Valcárcel, tower and at least 10
  other towers. A hut is a door record with `space: anchorId`, `y: roofY`, `floor` (the stop it opens on), optional `at` (its
  place in that room) and optional `street` (default: the anchor).
- Doors are only found from their own level. Saves, death and the map always use the street door, never the roof.
- Mission markers on a floor: `spot('valcarcel', x, z, h, 0, { floor: 'piso' })`; `via` picks the door that shows the marker
  outside.

Budgets per room: 120 draw calls, 60k triangles, 12 people, built in under 60 ms.

## 6. Aircraft

```js
aircraft.autopilot(v, path, { onDone })   // path: [{ x, y, z, speed, land? }]; sets v.driver = 'script'; null path stops it (to do, VUELO)
npcs.seatPed(ped, v, seat) · npcs.unseatPed(ped, x, y, z)   // people in meta.seats of any vehicle, also Telmo's (to do, GENTE)
```
Every aircraft lists `meta.seats` (all seats except the pilot's): avioneta 1, acrobata 1, reactor 4, heli 3, heliPesado 6.

Vehicles in `vehicles.list` through `vehicles.registerType` (works; tested with a dummy type: enter, climb, bail out). `v.air`
is the state object defined in `js/aircraft.js` (`makeAirState`). `v.y`, `v.velocity` (3D) and `v.airborne` must be kept true.

| Type | Name | Role | Speeds (start) |
|---|---|---|---|
| `avioneta` | Garza 2 | trainer, high wing | stall 22, rotate 28, approach 32, top 75 m/s |
| `acrobata` | Libélula | stunt plane, smoke | stall 24, rotate 30, top 95 |
| `reactor` | Marabú R | small business jet | stall 38, rotate 50, top 130 |
| `heli` | Tábano | light helicopter | top 62, climb 9, descent −7 |
| `heliPesado` | Cachalote | cargo helicopter | top 50, climb 7 |

- Arcade physics with assists on by default (auto level, auto trim; option `flyAssist` in settings). Plane: thrust 7 m/s²,
  bank ±1.05 rad, coordinated turn 9.81·tan(bank)/v, stall drops the nose. Landing is safe at vy > −4 m/s and |bank| < 0.3;
  damage to −8; beyond that it explodes. Helicopter: 3 s spool-up, tilt 0.42 rad, touchdown under −4 damages, under −9
  explodes, engine out = autorotation at −8.
- Ground is always `world.supportAt` (roofs and pads work). Obstacles use `collideCircle(x, z, r, v.y + 0.2, v.y + H, true)`. No
  physics sub-step may move further than the collision radius (a jet does 6.5 m in one 0.05 s step).
- Envelope `layout.FLIGHT`: soft ceiling 380 m; `warn` shows LÍMITE DE VUELO; `hard` steers back.
- Bailing out above 6 m gives a parachute. It opens with Space when falling faster than 6 m/s and more than 12 m up:
  vy −5 (brake −2.8, dive −9), forward 9 m/s, turn 1.1 rad/s. Implemented as `player.motion = { kind: 'chute', ... }`.
- Parked aircraft come from `AIRPORT.stands` and `pads`; destroyed ones return after 3 minutes when the player is 150 m away.
  Helicopters on 3 city helipads (`world.helipads`). Ambient traffic: at most one airliner on approach and one light plane.
- Meshes: merged groups, 6 draws at most each, one-draw LOD beyond 250 m, visible to 900 m (500 in low).
- Police: no ground spawns, arrests, spikes or roadblocks against an airborne player (works). To do: the helicopter matches
  his altitude and speed at 3+ stars, and entering the runway with a car is a one-star crime `trespass`.

## 7. La Medusa Eléctrica

Owner: **Doña Perla Montiel**, ex variety star, sequinned suits, runs the club like a ship. Fronts the Bulevar del Mar in Las
Salinas. Name ties in with the city's fake drink brand *Cócteles Medusa*. Logo: a neon jellyfish whose eight tentacles spell
nothing and light in sequence to the beat (pink bell, cyan tentacles, amber heart).

- Exterior: white salt-warehouse shell with a rippling glass-block facade, 9 m jellyfish over the door, tentacles as canopy,
  palm forecourt, queue with rope, two door staff. Main door open 20:00-06:00
  (`club.open`, `hours: [20, 6]`); the artists' door `clubBack` has no hours, so Perla can be reached all day.
- Interior (29 × 44 m, 9 m high, one room): entrance tunnel, sunken dance floor with light tiles, thrust stage, DJ booth in a
  diving bell, long aquarium bar, mezzanine booths, Perla's office, dressing rooms. 16 real people near the player, the rest
  baked background figures behind rails.
- Shows of 60-90 s every 5 minutes: *Marea alta* (group dance with light ribbons), *Los Farolillos* (LED suits),
  *Perla canta* (Perla sings). Poses through `npcs.registerPose(name, fn)`, timed from `club.beat`.
- To do there: dance (4-direction rhythm game, pays tips), drinks at the bar (blurred camera, health), ask the DJ for a track,
  door job as a mission. Music: 122 bpm original house loop in `audio.js`, muffled outside and full inside.
- CLUB owns no shared UI file: the dance game creates its own DOM and styles inside `club.js`, and its extra songs go through
  `audio.registerTrack(def)` (AUDIO, stage 1; same shape as the station definitions).

## 8. Controls

`input.fly()` returns `{ pitch: +1 nose up, roll: +1 right, yaw: +1 right, power: +1 more }` (works). `input.context()` is
`foot | car | plane | heli | chute | ride` and is mirrored in `body[data-ctl]`, which selects the touch buttons.

| Plane and helicopter | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Pitch and roll | W/S and A/D, or arrows (W nose down) | left stick | joystick |
| Pedals (yaw) | Q / E | LB / RB | ↶ / ↷ |
| More power / climb | Space | RT | SUBIR |
| Less power / descend / ground brake | Shift or Z (tapping Shift opens Sticky Keys on Windows) | LT | BAJAR |
| Enter, leave, bail out | F | Y | COCHE |
| Camera (near, far, cockpit) | C | d-pad down | CÁMARA |
| Look back | V | existing | (none) |
| Radio | R | existing | RADIO |
| Stunt smoke / searchlight | H | R3 | CLAXON |

| Parachute | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Open | Space | A | SALTO |
| Flare / dive | S / W | left stick | joystick |
| Turn | A / D | left stick | joystick |
| Cut | F | Y | COCHE |

Doors, lifts, people, objects: `interact` = **G**, gamepad B, touch USAR. (`DESIGN.md` said E; the code has always used G.)
Weapon keys, drive-by and the weapon wheel are off in aircraft (works). Never bind Ctrl: Ctrl+W closes the tab.
Settings menu (INTERFAZ): `invertFly` (off) and `flyAssist` (on) join the existing options.

**Cars.** C cycles near, far, bonnet and the new **interior** view (`CAR_VIEWS` gets a `kind: 'chase' | 'hood' | 'cockpit'`).
Eye = `v.bodyMatrix * meta.eye` (matrix works), FOV 72, near 0.1, free look ±2.4 rad, look back = 180°. Only Telmo's head is
hidden; his hands follow the wheel with `_solveArm`. The view needs hollow bodies: see COCHES. Aircraft and parachute cameras
use `cameraRig.registerMode(id, { when, update })` and `cameraRig.airView` (0 near, 1 far, 2 cockpit).
Outside flight cameras use near 0.5 on the ground, rising to 1 above 60 m: with less, distant paint and roads flicker.

## 9. Graphics

`G.gfx.caps` is what other modules ask. Tiers live in `TIERS` (js/gfx.js); changing quality still reloads the page.

| | low | high |
|---|---|---|
| Whole-frame budget outdoors | 260 calls, 350k tris | 400 calls, 700k tris |
| Post | none | bloom, half-res AO from the depth texture, sun shafts at low sun, grading by hour |
| Facades | vertex AO | vertex AO, relief, ray-box fake rooms behind windows |
| Cars | far LOD only; the player's own car uses the near model and cabin while the interior view is on | 8 nearest cars at 7-9k tris, rest about 1.4k |
| Cabin mirror | reflection map | reflection map |
| Room lights | 2 | 4 |

Order of value: facade relief and baked AO in `M_BUILD` (no extra calls), leaf-cluster vegetation at equal triangle count,
interior mapping, wet and cracked ground detail, sky with lit clouds and height haze, reflections for people and props
(`gfx.registerEnvMaterial(mat, k)`, works), grading. Far tree tier stays visible to 1200 m from the air.
AO, shafts and mapping switch off first when `G.renderScale` reaches its minimum.
Rejected: screen-space reflections, planar water mirrors, the stock GTAO pass (it draws the scene again), more dynamic
lights, a second shadow cascade.
Weather: clear, haze and a short tropical shower, never during scripted scenes. GFX writes `gfx.weather = { kind, rain, wet,
haze }` (0..1) and draws the rain; `world.update` copies it to `world.U.uRain`, `world.U.uWet` and the fog (works); FACHADAS makes
the ground and facades react.
Grading: `world.update` writes `gfx.grade = { bloom, threshold, radius, sat, vig, night, sunset, indoors }` each frame. A post
chain made by GFX reads it; world's fallback chain gets it from `_applyGrade` (works).

## 10. Story

`missions.addStory(def, impl)`, `addExtra(def, impl)`, `addGiver(key, spot, opts)` work (documented above their code).
Story ids are appended after `golpe` and never reordered. `golpe` becomes the end of Act 1: its credits become a short title
card, the full credits move to the new finale. Extras are open from the start unless noted, saved in `missions.extra`.
Air rings are 3D: 14 m radius for planes, 8 m for helicopters; use `M._dist3`.

New cast: **Doña Perla Montiel** (club), **Capitán Baldomero "Baldo" Rey** (retired crop-duster pilot, runs the aeroclub,
afraid of heights since a parrot incident), **Octavio Valcárcel** (developer, owner of Torre Valcárcel, silent partner of Los
Tiburones), **Teniente Inés Quiroga** (honest, takes Ramos's chair for a while).

### Act 2: "El precio del sol"
Perla's marker is `spot('club', x, z, h, 0, { via: 'clubBack' })`: in her dressing room, shown at the artists' door, reachable at any
hour. `medusa` and `puerta` need the night: if the club is closed, their intro cuts under a fade to 21:00. No mission waits for
an opening hour; those that go through a door with hours add it to `interiors.unlocked` and remove it in `cleanup`.
The gun shop marker and Plomo are indoors already (`gunMarker = interiors.spot('gunShop', ...)`, stage 1 fixes). HISTORIA moves the save
point (`tSafe`) the same way; the street sign stays at the door. Saving stays available on foot at the flat only.

1. **`medusa` La luz del fondo** (Perla, 3500). With the bank money cooling off, Marisol sends Telmo to Perla, who can launder
   it through her till. Someone cuts the club's power on opening night. Telmo follows the cable through the dressing rooms
   and out of the back door, catches the saboteur on foot and brings back the fuse before the crowd leaves. The
   saboteur's phone has one contact: a surveyor from Valcárcel.
2. **`puerta` Noche en la puerta** (Perla, 4000). Perla needs a doorman. Telmo works the queue, letting in guests that match the
   list and turning away the rest by reading what they wear. Three Tiburones refuse to leave and it becomes a fist fight in
   the forecourt, no guns, because Perla has just painted.
3. **`altavoz` Bajo continuo** (Tito, 4500, needs car). Los Tiburones steal the club's sound truck and drive it round the city at
   full volume. The bass is the tracker: no blip, only louder music and shaking windows. Telmo must stop it without
   destroying the speakers and drive it back while Tito gives musical criticism.
4. **`alas` Alas prestadas** (Baldo, 4500). The money must leave the city by air, and nobody can fly. Baldo teaches Telmo from the
   ground by radio, with a teapot as a model plane: take-off, six rings over the salt pans, one full stop landing. He covers
   his eyes for the landing.
5. **`tejados` Azotea con vistas** (Chispa, 5500). Chispa is trapped on the roof of Torre Valcárcel with the plans of the whole
   coast. Telmo goes through the lobby as a lift inspector, rides up, and leaves with her in a Tábano from the helipad
   while security arrives by the stairs, then lands on the hospital roof because she has left her bag there.
6. **`sobrevuelo` Fotos de familia** (Marisol, 6000). The plans need proof. Chispa photographs five villas from the air: Telmo holds
   height and speed inside a box while the shutter runs. The last garden shows Ramos having dinner with Valcárcel.
   The police helicopter was not invited either.
7. **`quiroga` La silla de Ramos** (Teniente Quiroga, 6500). Quiroga wants the photos on her desk without the station
   knowing. Telmo enters the police station in plain sight, hides the envelope while officers walk their rounds, and leaves
   calmly. If he is seen, he has to leave less calmly.
8. **`carga` Correo nocturno** (Baldo and Tito, 7500). At night Telmo flies the cash low along the coast and drops three crates by
   flares beside the boathouse, under the radar height shown on the altimeter. Gordo Ruiz collects them by boat, one
   sandwich late.
9. **`pista` Salida internacional** (Marisol, 9000). Valcárcel runs for his Marabú. Telmo chases his convoy across the terminal
   access, the gate and the apron and blocks the jet before it reaches the runway. Valcárcel offers him the city; Telmo asks
   for the croquette recipe that began all this.
10. **`sol` Sol rojo** (all, 40000). Los Tiburones besiege the club to burn the books. Telmo defends the dance floor in the dark with
    only the show lights, breaks out with Perla's ledger, and flies off the short stretch of runway they still hold,
    into the sunset. He can keep his share or leave it on the club's stage; one line of the credits changes. Credits.

### Extras (`addExtra`)
- **`vuelo_anillos`** Escuela de vuelo: 5 lessons with medals, planes then helicopters (Aeroclub). Best times saved.
- **`aterrizaje`** Donde caiga: land on seven marked roofs with a helicopter.
- **`paracaidas`** Puntería: jump from Baldo's plane onto targets on the beach, the salt pans and the pier.
- **`taxi_aereo`** Aerotaxi Palmera: passengers with odd hurries between helipads (repeatable).
- **`mudanza`** Mudanza exprés: empty the right house in Villa Hibisco before the owner returns, choosing what fits in the van;
  two houses look alike (repeatable, new house each time).
- **`ronda`** Baile de la Medusa: beat the resident dancers over three songs (club open, repeatable).
- **`rescate`** Socorro en el agua: a tourist drifts on an inflatable flamingo; lift her with the Cachalote before the ferry.
- **`acrobacia`** Tinta en el cielo: draw three shapes with the stunt plane's smoke.

## 11. The start

- **Title**. Stage 1, INTERFAZ: new logo treatment, menu usable with gamepad (`input.padPressed` into `MenuList`) and touch, save
  date (`savedAt` in the save, works; absent in old saves) and mission, music after the first gesture. Stage 2, INICIO: camera
  shots of the runway at sunset, the club sign and the bay, through `cameraRig.titleShots = [(t, pos, look, G) => {}]` set from
  `hud.js` (works; 18 s each with a blend; null = the built-in shots). Nobody needs to edit `camera.js` for it.
- **Opening** (`intro.js`, 35-45 s): dusk; Baldo's old plane descends over the red bay with Telmo as only passenger, credits
  as neon signs in the city below; touchdown; he crosses the terminal with one bag; Marisol's phone call (reuse
  `INTRO_LINES`) in the back of a taxi (both rides use `player.rideAs`) along the boulevard, past the Medusa's sign being switched on; it stops at the
  safehouse. Skippable from 0.6 s with Enter, Space, A or a tap; skipping gives the normal v1 starting state.
- **First minutes**, one hint at a time, only when the player has not already done it: move and look; go up to the flat (first
  interior: bed, wardrobe, save point); take the parked car (hint for the interior view); radio; map; mission 1.
- `intro.active` blocks story markers and extras (works). `finish` must always restore the state listed in `js/intro.js`.
  Emit `intro:start` and `intro:done`.

## 12. Saves

Key `solrojo.save.v1`, `v: 1`. Only additions: `missions.extra { done[], best{} }`, optional blocks for new systems,
`audio.stationId` (string or null; without it, legacy station 3 means off). The six v2 systems always get `deserialize({})` when
their block is missing, and on a new game. Shell ids are array positions: append only. Jump ids are frozen to
`JUMP_RAMPS = [4, 6, 0, 2, 5]`; new ramps opt in with `jumpId: 'jS1'`. Interior loot uses string ids with prefix `i:`.
Checked by the foundation: v1 saves at storyIndex 0, 3 and 7 load, keep progress and accept new missions.

## 13. sw.js

Cache `sol-rojo-v5`. `APP_SHELL` now has `js/layout.js`, `carmodels.js`, `gfx.js`, `aircraft.js`, `interiors.js`, `club.js`,
`story2.js`, `intro.js`. New three.js addons go into `CDN_FILES`. The stage 3 owner bumps the version once more at the end.

## 14. Build plan

A file has exactly one owner per stage. If a package needs a change in someone else's file, it writes the request in its report;
it does not edit. `layout.js` numbers are frozen; MUNDO-A may only switch the `BOUNDS` line. Nobody edits `main.js` before stage 3.

**Isolation.** The project folder is not a git repository and nobody works in it directly:
```
node test/copy.mjs new PACKAGE                      # prints a private working copy; edit and test there
node test/copy.mjs merge PACKAGE owned files...     # refuses files not owned, or changed in the project meanwhile
node test/copy.mjs undo PACKAGE                     # puts back what that merge replaced
```
Merge one package at a time, run the smoke test in the project after each, undo it if it fails.

### Stage 1 (parallel, except MUNDO-B after MUNDO-A)

| Package | Owns | Needs | Delivers | Accepted when |
|---|---|---|---|---|
| **MUNDO-A** | world.js, `BOUNDS` line | none | Section 3: south, airport, club shell, hills, valley, new `places` | hills: `terrainHeight` under 12 m in `clearZone`, no hill mesh above 0 inside the bounds; no ground pit in the new land (ray grid); old roads, node order, shells and ramps unchanged; under 400 calls at 5 street points and from 120 m up |
| **MUNDO-B** | world.js | MUNDO-A | Section 4: building and door records, door geometry, true roofs, roof huts, helipads; removes `_provisionalDoors` | each door has `collideCircle(ox, oz, 0.4).hit === false`; every building has a door; every hut returns to its roof; standing on 5 roof types floats under 0.1 m; collider footprints below roofs unchanged |
| **INTERIORES** | interiors.js | none (test on provisional doors) | kit, generic kinds, special rooms except the club, lift menu, loot | a real G key press goes in and out of every kind; 20 round trips leave the collider count unchanged; lift, roof and death from a roof hut end where section 5 says; room budgets met |
| **VUELO** | aircraft.js | none | Section 6, `autopilot`, parachute, flight cameras | take off, circuit and landing with each type by scripted `fly()`; both runway approaches at 20 m without a hit; no aircraft inside a hill or through a 1 m wall at top speed; heli lands on a roof; bail out at 200 m survives, also outside the map; autopilot flies the opening route; dying in the air restores normal play |
| **COCHES-M** | carmodels.js | none | hollow bodies, near and far LOD, lights merged into one part, `buildCabin` for compact/sedan, sports/muscle, suv, van, truck, bike | same `MODEL_KEYS`, meta fields and part names as today; near 7-9k tris; cabin 4-6k tris, 6 draws |
| **COCHES-V** | vehicles.js, camera.js, player.js | COCHES-M for the final cabins | cockpit view, LOD switching, hand IK (none as a passenger), class 8 grip, falling and parachute poses | all 4 views on every type, also in low; no camera inside the roof; driving feel unchanged; `rideAs`, stray return and blast height still pass |
| **GENTE** | npcs.js, police.js, combat.js | none | room behaviour of people, dance, staff and DJ poses, `seatPed`, officers entering rooms, police helicopter that follows aircraft, `trespass` | shooting indoors does not panic the street; hovering over an officer is not an arrest; a seated ped follows a car and an aircraft |
| **GFX** | gfx.js | none | post chain reading `gfx.grade`, weather, caps | low has no post; high within budget; no scene redraw; falls back to world's chain on error |
| **INTERFAZ** | hud.js, input.js, index.html | none | flight HUD, room radar, title menu, gamepad menus, controls tables, new icons and settings | title to play with gamepad only; touch sets of the 6 contexts at 800×360 without overlap (USAR covers the district name today) |
| **AUDIO** | audio.js | none | interior ambience, aircraft sound, club music, `registerTrack`, `stationId`, music volume (reads `settings.musicVolume`, slider by INTERFAZ) | old saves keep their station; every bus returns to normal after leaving a room |

COCHES-V must accept `buildCabin` returning null, INTERFAZ must accept a null `v.air` and an absent club. MUNDO-B publishes
its door kinds in its report; INTERIORES maps unknown kinds to `default`.

### Stage 2 (after stage 1 is merged and smoke-tested)

| Package | Owns | Needs | Delivers | Accepted when |
|---|---|---|---|---|
| **CLUB** | club.js | MUNDO, INTERIORES, GENTE, AUDIO | Section 7, dance game with its own DOM | show in time with the beat; 16 people; under 160 calls inside; dance playable with keys, gamepad and touch |
| **HISTORIA** | story2.js, missions.js | MUNDO, VUELO, INTERIORES, GENTE | Section 10; gun shop, Plomo and save point moved indoors | each mission: start, fail, retry, complete by script; `medusa` starts at 12:00; saves 0, 3 and 7 reach the new ones; buying and saving work inside |
| **INICIO** | intro.js, hud.js | VUELO, MUNDO, COCHES-V | Section 11, title shots | full, skipped at 5 different seconds, and paused openings end in the same state |
| **FACHADAS** | world.js | MUNDO, GFX | relief, AO, interior mapping, vegetation, wet ground, sky | within budget; collision untouched; no flicker of roads and paint between 100 and 380 m up |

### Stage 3 (one agent at a time)
**INTEGRACIÓN** owns everything: full playthrough by script, old saves, low quality, touch, offline install check, budgets,
memory after 30 minutes, `DESIGN.md` refresh, `sw.js` version.

### Testing
`NODE_PATH=$(npm root -g) node test/smoke.mjs --scenario all --steps 6`. New options: `--low`, `--save file.json`,
`--scenario none --eval "..."`. At most two browsers run at once per machine (`SR_SLOTS`), all working copies included; others wait in line. The test browser
gives 1-3 fps: it can judge errors, draw calls and logic, never smoothness. Every package ends with 0 console errors on
`--scenario all`, in high and in `--low`, plus its own checks.

## 14b. Decisions taken after the stage 1 playtests

- The hero is **Telmo Varela** (was another name, too close to an existing game). He comes back after twenty months on a freezer ship.
  His own look: petrol-blue linen shirt with a red sun and three waves printed on the back, sand trousers. Never a floral shirt.
- Losing the police is our own idea: **Túnel La Espuma** (place `sprayShop`, trigger `tSpray`). $80, standing still in the foam, one
  star cools down every 4 s. It is refused while a unit is watching. Without police it washes, repairs and waxes in another colour ($100).
- HUD: money and clock over the radar; the wanted level is five groups of red rays around the radar (`#sr-stars`). Top right is only the
  weapon, police radio and, in a cockpit (`#hud.cabin`, `#hud.panel`), the objective.
- The two club doors stay shut (`interiors._unbuilt`) until `registerKind('club', ...)` runs.
- `CLEAR_FRONTS` in world.js keeps lamps, palms and small props off the axis of the main entrances.

## 15. Known gaps

- Real GPU frame time, depth precision from the air and gamepad feel cannot be measured here; stage 3 must say so to the user.
- Flight, parachute and cabin numbers are start values.
- Roofs can be stood on today but float up to 2 m until MUNDO-B corrects the collider heights.
- Shaders recompile the first time room lights appear; INTERIORES should warm them up during loading.

## 16. Boats, dents and suspension

- `js/boats.js` (`G.boats`): `lancha`, `motoagua`, `pesquero`, registered with `vehicles.registerType`; `v.boat` marks them. Moorings
  at the pier (`places.marina`), off the beach and off Las Salinas. A boat left behind goes back to its mooring when nobody is near.
- Dents: `vehicles._dent(v, x, z, depth, height)` packs up to 8 marks per car in `v.dents` (read by `DEFORM_GLSL`); `repair` clears them.
- Suspension: `SUSP` holds the springs per type, `_wheelGround` the height under each wheel, `v.sus` the travel, `v.bent` the camber
  of a wheel after a hard crash.
- Breakable props also include umbrellas, tables, drums and carts (`PROP_KINDS`).

## 17. Version 3

- `js/shopfronts.js` (`G.fronts`): the nearest shop bays are holes in the facade shader (`U.uHole`) with real frames, glass, a swinging
  door and the room of that door behind (`interiors.preview`). Doors carry `bay` ('l', 'r', 'm' = empty unit) and `band`.
- `interiors`: `_walkThrough` (doors open by walking into them), `_snapStreet` (real view through the front windows), `_pickLock`.
- `js/physics.js` (`G.physics`): rigid bodies, street clutter, carrying and throwing, cargo on the pickup (`body.on`), loose bodywork.
- Tyres in `vehicles._physics`: `_mu` (surface and rain), load transfer, `puncture`, `_align`; `settings.driving` = 'sim' | 'arcade'.
- `js/vida.js` (`G.vida`): hunger, sleep, petrol (`v.fuel`, `v.dry`), calendar and rent, phone (N), premises, moving job. Saved as `vida`.
- `js/story3.js`: the first morning (`Morning`, not a mission) and Act 3: traspaso, lonja, curva, temporal, inventario.
- Cars: `pickup` (Dromedario 4x4, `spec.bed`) and `spider` (Levante Spider, `spec.open`).

## 18. Version 3, second edition

- `js/quality.js`: `settings.gfx` = low | medium | high | max, plus separate switches; `G.level` and `G.q` hold what the modules may use.
  `settings.quality` stays the internal 'low' | 'high'. `OLD_PC` is the preset for old computers.
- `js/gps.js` (`G.gps`): street route (A*), arrows on the road, next turn; the map and the radar draw `G.gps.route`.
- Theft: `vehicles.shut(v)` (locked), `smashWindow`, `v.hot`; crimes `loud`, `quiet`, `phone` in police.js. `v.missionLock` locks a job's car.
- Map: `CAYO` and `BOUNDS_V3` in layout.js, `_genCayo` in world.js. Petrol stations: places `gas1` to `gas6`.
- `js/story4.js`: the lighthouse beam and jobs 23 to 25 (apagado, puente, solrojo). The first intro shot is a glimpse of job 24.
- `js/clubfx.js`: stage machinery of the show `carnaval` (wings, sparks, confetti, moon). `ped.airY` holds a performer in the air.
- gfx.js composite: cloud shadows, lens flare, damp streets at night; `_makeCones` lights the air under the lamps. Tune in `gfx.look`.
- Camera indoors: `_indoor` shortens the boom, `_eyes` turns to first person where there is no room.
