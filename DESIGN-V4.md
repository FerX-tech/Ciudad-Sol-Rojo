# SOL ROJO 4.0 "Línea Roja": design contract

Extends DESIGN.md and DESIGN-V2.md (sections 1 to 18 still hold: axes, budgets, imports, saves). Where they disagree, this file wins.
What the user asked for: a completely new speed and petrol display · settings: "borrar todo" and a handsome version page · better menu
design · much better graphics and physics · better car interiors, some cars improved · 3 motorhomes/caravans · fix bugs · a much better
story with a changed cast · the island remade completely · a totally new intro · a bonnet that opens on an engine as realistic as possible ·
workshops that improve the engine (speed, cylinders, CV and more) · more simulation · many more improvements.

## 1. Ground rules
- Original work only: no names, characters, places, logos, missions, music, phrases or interface art of any existing game, film or car
  maker. Real engineering words are fine (V6, árbol de levas); real brands and model names are not.
- All player text in Spanish (Spain), short, dry humour, no lines borrowed from anywhere. No nudity, nothing sexual.
- Keyboard, pad and touch for each new action. Old saves and settings must load. New js files go in `sw.js` APP_SHELL and `js/main.js`:
  only the lead edits those two; put what you need in your report.
- Budgets: high about 700k triangles / 400 calls outdoors, low 370k / 180. The first street in high is at 775k already: do not add there,
  and save where you can. Never one draw call per small part: merge geometry, instance.
- Nothing of the previous story may be left visible: names Telmo, Marisol, Tito, Ramos, Perla, Quiroga, Baldo, Chispa, Celso, Remedios,
  Valcárcel, Ruiz, Plomo, Norma. Internal ids may stay (club show 'perla', door 'valcarcel', giver keys): renaming ids is wasted risk.

## 2. Files and owners (stage 1). Touch only your own files
| Package | Files |
|---|---|
| COCHES | carmodels.js, engines.js |
| FISICA | vehicles.js, tuning.js, physics.js, boats.js, police.js |
| TABLERO | hud.js, version.js, input.js, index.html, quality.js, gps.js |
| ISLA | isla.js, layout.js |
| GRAFICOS | world.js, gfx.js, shopfronts.js |
| GENTE | player.js, npcs.js, camera.js, club.js, clubfx.js, combat.js |
| HISTORIA-A | missions.js, story3.js (acts: I, and the first morning) |
| HISTORIA-B | story2.js, story4.js (acts II, III, epilogue, extra jobs) |
Stage 2: VIDA (workshop.js, vida.js, interiors.js, audio.js, aircraft.js) and INTRO (intro.js). Lead: main.js, sw.js, docs, tests.
If you need a change in somebody else's file, work around it with a guard (`G.x?.y?.()`) and ask for it in your report.

## 3. Engines (COCHES builds, everybody uses)
`engines.js`: `ENGINES[id] = { name, layout, cyl, cc, cv, nm, idle, redline, turbo, fuel, mass }`, about ten of them: I3, I4, I4 turbo, I6,
V6, V8, B4 (boxer), diesel I4 turbo, truck I6 diesel, motorbike B2/V2, electric. Honest figures (110 CV and 150 Nm for a 1.6, and so on).
`buildEngine(id, { stage, dirt, color })` -> Group, crank along +z (front of the car), origin at the crank. As realistic as the budget
allows (8k to 25k triangles, few draw calls, PBR materials made in code): block with ribs and bolts, head(s), valve cover with our own
lettering, intake manifold with runners, throttle body, air box and corrugated hose, exhaust manifold with heat tint, alternator, water
pump, pulleys and belt, spark-plug leads or coils, dipstick, oil cap, hoses with clamps, battery, coolant and washer bottles, fuse box,
strut towers. `stage` 0..3 changes what is seen (bigger intake, polished manifold, turbo, coloured hoses). `group.userData.parts` =
named meshes ('plugs', 'filter', 'belt', 'battery', 'oil', 'radiator', 'turbo', 'injection', 'camshaft', 'exhaust', 'block') with a
position, so the workshop can point at them. `animateEngine(group, { rpm, running, load, temp }, dt)`: belt, pulleys and fan turn, the
block rocks and trembles with rpm, heat haze or steam when temp > 1.
`carmodels.js`: every car mesh has a separate bonnet: `meta.hood = { mesh, axis:'front'|'rear', pivot:[x,y,z], max: rad }` and an engine
bay `meta.bay = { pos:[x,y,z], scale, engine: id, rear: bool }` (inner wings, bulkhead, painted in body colour, no hole through the car).
The engine group is only built when a bonnet opens near the camera. Rear and mid engines open at the back; the electric one shows its own
power unit; the bike shows its engine always.
Cabins: better materials and shapes, dials that match the engine (redline, electric power dial), stitched seats, pedals, air vents, sun
visors, roof light, seat belts, a screen that can show the GPS, mirrors. Rework the three or four weakest exteriors.
New vehicles (MODEL_KEYS, CAR_SPECS, CABINS): `albatros` "Albatros 640" (coach-built motorhome, alcove over the cab), `tortuga`
"Gran Tortuga" (big integral motorhome), `grillo` "Grillo" (small round caravan, towed; no engine, `meta.hitch`). Awning that opens
(`meta.awning`), roof hatches, bicycle rack, curtains, lit windows at night. Every car that may tow gets `meta.towbar = [x,y,z]`.

## 4. Driving, tuning, bonnet, towing (FISICA)
`G.tuning` (tuning.js). `v.build = { engine, parts: { intake, exhaust, ecu, turbo, cams, block, gearbox, brakes, tyres, suspension, weight,
cooling }, wear: { oil, plugs, filter, belt, battery, tyres, brakes, coolant }, km, temp, dirt }`, levels 0..3, wear 0 new .. 1 dead.
`stats(v)` -> `{ engine, name, layout, cyl, cc, cv, nm, redline, idle, mass, top (km/h), zero100 (s), brake (m 100-0), grip, curve(rpm)
-> { nm, cv }, consumption (l/100), gears }`. `parts()` -> `[{ id, name, desc, levels: [{ name, price, desc, gain }] }]`; `price`,
`install(v, slot, level)`, `swapEngine(v, engineId)` (another block, more cylinders: only engines that fit `meta.bay`), `service(v, what)`,
`preview(v, change)` -> stats after a change, without applying it. Traffic keeps cheap defaults. Owned cars (home car, garage, jobs) are
saved with their build; `serialize` compact.
Physics for the player's car is driven by these numbers: torque curve through a real gearbox (5 to 7 gears, automatic by default,
`settings.gearbox` 'auto' | 'manual': X up, Z down when driving; clutch and stall only in 'sim'), rev limiter, engine braking, traction and slip
per axle, FWD/RWD/AWD per type, weight transfer, ABS and brake fade by heat, body roll, aquaplaning, slopes (the island has hills:
ask `world.terrainHeight`, pitch and roll of the car follow the ground), kerbs, soft ground. `settings.driving` 'arcade' stays easy.
A car must feel as good as before or better: that beats realism. Temperature, oil, battery and wear have mild, visible effects.
`vehicles.dash(v)` -> what the display draws, never null for a drivable: `{ kind:'car'|'bike'|'boat'|'air'|'electric', kmh, rpm, idle, redline, gear:'N'|'R'|'1'.., auto,
fuel (0..1), litres, tank, range (km), consumption, temp (0..1.2), oil (0..1), battery (0..1), odo, trip, lights, high, hand, belt,
blink: -1|0|1, abs, tcs, check, health (0..1), name, cv, turbo (bar), power (0..1) }`.
Bonnet: `vehicles.toggleHood(v)`, `v.hood` 0..1 animated, `vehicles.engineOf(v)` -> Group or null, `vehicles.nearHood(p)` -> v. On foot
in front of an unlocked car: G opens and closes it (help text), sound, prop rod, the engine runs if the engine is on. Emit `hood:open {v}`,
`hood:close {v}`. Smoke from a hurt engine comes out of the bay.
Towing: `vehicles.hitch(v, trailer)`, `unhitch(v)`, `v.trailer`; the trailer swings behind on a joint, wags if you go too fast, brakes later. G near the coupling.
Also fix real bugs you find while there (cars stuck, clipping, odd collisions), police that recognises stolen cars, `v.hot = 0` on respray.
Spawn: motorhomes and caravans in traffic (rare), parked at the island camp site (`places.camping`) and in Las Salinas.

## 5. Display, menus, settings (TABLERO)
Delete the round speedometer and the petrol block. New display, bottom right, our own idea and drawn well: read `vehicles.dash(v)` only; a wide
horizontal rev band that fills and burns red near the limit, huge digits for speed, gear in a gate, petrol as a glass tank with a surface that tilts with the car
and shows litres and range, temperature, small tell-tale lights (check, oil, battery, belt, ABS, handbrake, blinkers). Variants for
electric (power / regeneration), boat, aircraft and bike. Readable on a phone. `vida.js` draws `#sr-fuel` today: hide it; VIDA removes it.
Options: units, size, and style ("Completo" / "Mínimo").
Title and pause menus: a new design with character (animated, legible, pad and touch), with sections, save summary, and the title view.
Settings: tabs; "Borrar todo" (danger zone: two steps, second one is hold to confirm; removes every `solrojo.*` key, caches and
service worker, then reloads) and "Versión" (beautiful page: number, name "Línea Roja", date 27 Dec 2026, what is new with icons, figures of the
project, technologies, credits "Hecho con Claude", and a button that copies the technical data of the machine). `settings.gearbox`,
`settings.driving`, dashboard options. The settings of old computers must keep working.
Prompts: `hud.prompt(key, text)` if none fits. `hud.workshopHost()` -> a full-screen div for the workshop panel (VIDA fills it).
Story titles for "Continuar" come from `G.missions.titles()` with a fallback.

## 6. Workshops and life (VIDA, stage 2)
`G.workshop.open(v, place)`: the car goes up on the lift or stands with its bonnet open, camera moves from part to part, panel with tabs
(Motor, Admisión, Escape, Electrónica, Transmisión, Frenos, Ruedas, Peso, Mantenimiento, Pintura), live CV / Nm / 0-100 / top speed with the difference, engine
swap (more cylinders), power bench with the torque and power curves drawn while the engine really revs. Places: `world.places.garage` (Taller Quintana), `places.taller2`,
`places.taller3` (GRAFICOS adds two workshops in the city) and `places.tallerIsla` (ISLA). Home, saved garage of 6 cars.
More simulation: hygiene and washing, cooking, weather forecast, insurance, vehicle inspection (ITV), fines that arrive by post, licence points, jobs with
hours, bank; living in the motorhome (sleep, cook, shower, water, gas, waste, battery; save there) with a real room inside
(`interiors` kind 'autocaravana'), camp sites. Never a chore: everything can be ignored on `settings.sim` 'ligera'.

## 7. The island (ISLA): Isla Candela
Everything on it is new except the bridge's position (z 480) and `CAYO.rect` may grow to x 1000, z 300..560 (inside BOUNDS). `CAYO` stays the name of the
export; `CAYO.name = 'Isla Candela'`. A place worth the trip: real relief (`height(x, z)` for hills and cliffs up to 25 m, with the ground mesh that
matches it exactly, a winding road up to the lighthouse if the road graph allows it, else paths), rounded coast, coves with clear water, a white fishing
village with steep lanes and stairs, small harbour, camp site for motorhomes (`places.camping`, 10 pitches with hook-ups), beach bar, pine wood, vineyard or terraces, old
engine factory in ruins, `places.tallerIsla`, test track or hill climb, viewpoints, sea caves, lighthouse remade (`places.faro`, `W.lightTop` kept). Night lighting. Colliders exact.
`places.casaJulian`: the keeper's cottage.

## 8. Graphics (GRAFICOS)
Visible steps over 3.0: materials with real depth (asphalt with wear and patches, plaster, glass that reflects), sky and clouds, water with depth colour and
foam, vegetation with movement, interiors of windows, better night, wet streets, ambient light by probe, softer shadows with contact, colour. All four levels must differ
clearly and low must get faster, not slower. Reduce the triangles of the first street below 700k. Two workshops in the city (`places.taller2` east, `places.taller3` Las Salinas): a bay with lift you can drive into.

## 9. People (GENTE)
The hero is new: **Gael Montero**. Better bodies, faces with expression and speech movement, hands, hair, clothing with folds; walk and run with weight; poses for the
workshop (lean over an engine, spanner, lie under a car). Looks of the cast: `npcs.castLook(key)` for every key in section 10 (missions use it with a fallback).
Club: owner is Doña Olvido Santacruz. Rename people, posters and lines.

## 10. Cast
- **Gael Montero**, 31, mechanic. Six years mending ship engines abroad. Dry, stubborn, hears what is wrong with a motor before he sees it. Everybody
  thinks he started the fire that killed his father. So does he. Dark curly hair, short beard, burn scar on the left forearm, mustard work jacket over a white T-shirt, grey trousers.
- **Nadia Ferrer** (key `marisol`, `marisol_safe`), 32, runs Grúas Ferrer, tow trucks and recoveries. Friend since school. Fast tongue, hates being protected. Short black hair, red overalls tied at the waist.
- **Berta Quintana** (key `tito`), 61, master mechanic, partner of Gael's father. Workshop. She knows more than she says: she buried an empty coffin. Grey plait, blue boiler suit, glasses on a cord.
- **Sami Haddad** (key `chispa`), 24, electronics and pirate radio on the rooftops. Talks too much when afraid, does it anyway. Big headphones, yellow raincoat.
- **Doña Olvido Santacruz** (key `perla`), 58, owns La Medusa. Never forgets a debt; the name is a joke she makes first. Silver bob, emerald suit.
- **Comandante Ulises Prat** (key `baldo`), 67, pilot with one good eye. **Amadeo Pons** (key `ruiz`), fishmonger and smuggler of small things. **Irene Vidal** (key `norma`), racing driver, honest rival. **Señora Paquita** (key `remedios`), caretaker. **Tornillo** (key `plomo`), arms dealer who knits.
- **Comisaria Lidia Arce** (key `quiroga`): straight, tired, keeps every receipt. **Subinspector Cobos** (key `ramos`): bought long ago and cheaply.
- **Víctor Aldana** (key `valcarcel`), 45, Aldana Motor: factories, port, half the council. Charming, never raises his voice. He was the boy who slept in cars at the
  Montero workshop. His sister **Elena** died six years ago testing the Montero engine.
- **Dalia Rey "Cromo"**, leads **Los Cromados** (the gang; internal kind 'gang'): chrome jackets, silver cars. Loyal to Víctor until she learns what he hid.
- **Julián Montero** (key `celso`), 63, Gael's father, engineer. Alive. Keeper of the lighthouse under the name Celso Mar. White beard, sailor's jersey.
- **The engine "Candela"**: silent, burns almost nothing, and fails at the red line in a way only its makers know.

## 11. Story: what it is about
Whose fault is it, and what do you do once you know. Every act turns on something Gael believed and was wrong. Scenes are short, people want something in each of them, and jokes come
from character. Choices are remembered in `G.vida.flags` / `G.vida.rel`. Mechanics are the ones that exist and work, dressed anew; four jobs are new.
Hook: a parcel reaches Gael's ship: a piston with the family mark, cast three months ago. The workshop burned six years ago. Somebody is making his father's engine.

**Act I, "Ralentí"** (HISTORIA-A; missions.js, order 0..7)
0 `vuelta` La pieza (Nadia) · 1 `frio` NEW Arranque en frío (Berta: open the bonnet of the old Tronador, find the fault by ear and eye, mend it; teaches G, hood, workshop) · 2 `entrega` Recuperación (repossess a car for
Grúas Ferrer) · 3 `cobros` Tres facturas (three clients who bought a "ghost" engine, each lies his own way) · 4 `colas` Cromados (vans with cast parts) · 5 `calor` Café con Cobos · 6 `altavoz` De oído (follow the lorry by the sound of its engine: move it
here from story2.js; A leaves a call to `G.missions.impls.altavoz` that B registers) · 7 `puerto` Nave 9 (burning warehouse; father's bench, a drawing dated after his death).
**Act II, "Par máximo"** (HISTORIA-B, 8..17)
8 `medusa` La luz del fondo (Olvido's ledger) · 9 `puerta` Noche en la puerta (who are Aldana's guests) · 10 `ruedas` NEW Casa con ruedas (a motorhome and the caravan to the island with Nadia, crockery on the shelf, camp fire, what they never said) · 11 `alas` Alas
prestadas · 12 `sobrevuelo` Fotos desde arriba (Aldana's secret test track) · 13 `tejados` Azotea con vistas (Sami) · 14 `curva` La prueba (race against Irene to be hired as test driver; story3's code: B may move it) · 15 `banco` NEW Banco de potencia (at Aldana's bench: tune the Candela
without being caught, a game of ear and rev counter) · 16 `golpe` El prototipo (steal it; code lives in missions.js: A offers it as `impls.golpe`) · 17 `apagado` El faro apagado (defend the light; the keeper is Julián. And Víctor sent the piston: he needed
Gael to find him).
**Act III, "Línea roja"** (HISTORIA-B, 18..24)
18 `padre` NEW Lo que arde (playable night of the fire, as Julián tells it: Elena's test, the report he hid, the spark Gael did not make) · 19 `lonja` Libretas mojadas · 20 `temporal` Temporal · 21 `quiroga` La silla de Cobos · 22 `pista` Salida internacional · 23 `puente` El último puente (the
prototype, the bridge, the whole police) · 24 `sol` Línea roja (attack on the workshop or club, then the duel with Víctor on the island road at the red line; choice: pull him out or let the engine decide).
**Epilogue, "Punto muerto"** 25 `traspaso` Se abre · 26 `inventario` Inventario · 27 `solrojo` Al otro lado. The ending reflects: what was said about Elena, Víctor, the father, Dalia, the business.
`carga` becomes an optional job (`addExtra`). Existing extra jobs stay, with new names. Diary: `G.missions.diary()` -> `[title, text]` per job (VIDA reads it).

**Order and saves.** `missions.js` exports nothing new but holds `CAMPAIGN = ['vuelta', 'frio', ...]` with the 28 ids above; `addStory` stores by id and `STORY` is sorted by it after init. Save field
`missions.campaign: 4`. A save without it keeps money, weapons, cars, shells and jumps and starts this story at 0 (one friendly note). An id that nobody registered is skipped, never a crash.
First intro shot and first morning: section 12.

## 12. Intro (INTRO, stage 2; HISTORIA-A owns the morning in story3.js)
Totally new, about 60 s, skippable. A ship's engine room at night: Gael listens to an engine with a screwdriver against his ear; the parcel; the piston and its mark; six years ago, fire reflected in a boy's helmet visor... then dawn, the ferry comes in under the bridge to a
city that wakes up, Nadia waits on the quay with a tow truck; title. All in the engine of the game, own shots, own sound cues. No plane, no taxi, no bridge chase.

## 13. Stage 2 (after the integration; reports of stage 1 in DESIGN-V4-STAGE1.txt, voices and facts in DESIGN-V4-VOCES.md)
| Package | Files |
|---|---|
| TALLER | workshop.js, tuning.js |
| VIDA | vida.js, interiors.js |
| SONIDO | audio.js, aircraft.js, boats.js |
| INTRO | intro.js |
| LIGERO | vehicles.js, npcs.js, player.js, world.js, engines.js (speed only, plus the requests below) |
Requests for LIGERO: lighter shadow shapes for cars, people and Gael (first street in high must stay under 700k with dense traffic); engines prepared before the bonnet
opens so there is no hitch (build in slices or while near the car, cache by id and stage); a prompt with G for the awning; a moving platform for the workshop lifts:
`world.setLift(id, k)` with id 'taller2' | 'taller3' | 'tallerIsla' | 'garage' (k 0..1, up to 1.7 m; true if that lift exists).
Shared between TALLER and VIDA: `G.vida.pay(n, what)` -> bool; `G.vida.garage` = { cars: [{ key, type, name, color, build }], add(v), take(key), store(v) }; the workshop calls `tuning.own`.
A caravan or motorhome as a home: VIDA; its door is used with G; `vehicles` gives v.meta.
Sound events: hood:open, hood:close, trailer:hitch, trailer:unhitch, gear, engine:start, engine:stop, engine:stall, engine:crank; workshop:open, workshop:install {slot, level}, workshop:bench {on}, workshop:lift {on};
vida:shower, vida:cook, vida:wash. Fields v.rpm, v.gear, v.boost, v.load, v.build.
