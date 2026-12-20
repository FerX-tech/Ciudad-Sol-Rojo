# SOL ROJO — Puerto Palmera · Storyboard del tráiler (in-engine)

> **Resumen (ES).** Tráiler de 91,2 s a 100 BPM (38 compases), hecho solo con imágenes reales del motor del juego. Amanecer vacío y silencioso → la ciudad y sus personajes a la hora dorada → subida → *drop* con montaje al ritmo (playa al atardecer, neón, derrape, salto, persecución, helicóptero, explosión, tiroteo, lancha) → silencio con una última frase → logo SOL ROJO / PUERTO PALMERA → «Juega gratis en tu navegador» + ferx-tech.github.io/Ciudad-Sol-Rojo. Todo el texto en pantalla está en español y es original.

Machine-readable twin: `trailer/shots.json` (same data: shots, camera keys, text overlays, music cues, SFX, style). Reference frames: `trailer/ref/*.jpg` (real SwiftShader captures from the scouting runs, 640x360) and `trailer/ref/contact_sheet.jpg`.

## 1. Concept

**Logline on screen:** a getaway driver comes home after five years to a city that burns under a red sun — where everybody owes somebody, and tonight the debts get collected.

- **Arc of the light:** the trailer is a single day. Dawn (empty, quiet, hopeful) → golden hour (the city, the people) → blue hour/neon (the night belongs to the chase) → the city glowing after sunset (logo). The hour advances shot by shot through section 2 (18.85 → 20.2) so the city literally "lights up" as the music builds.
- **Two frames:** letterbox 2.39:1 = story; full 16:9 = play. The bars snap away on the drop hit.
- **Hero car:** the red *Relámpago GT* (the same car Tito asks for in mission 2) is the visual thread of the whole drop.
- **Characters:** Nico (walk, close-ups), Tito, Inspector Ramos, Marisol — each gets one bar and a lower third; Los Tiburones are the threat.
- **Originality:** no shots, wording, music or logo borrowed from any existing trailer. The logo is the game's own SVG. Music is an original synthwave/dembow piece.

## 2. Beat grid

Tempo **100 BPM**, 4/4, beat = 0.6 s (18 frames @30 fps), bar = 2.4 s (72 frames). **38 bars = 152 beats = 91.2 s** (2736 frames). Key: A minor (same family as the in-game Neón FM synthwave). Every cut lands on a beat.

| Section | Time (s) | Bars | Beats | Music | Picture |
|---|---|---|---|---|---|
| **cold_open** | 0.0 – 14.4 | 1-6 | 0–24 | ambient intro, no drums | dawn, empty city, 1 line, letterbox |
| **city** | 14.4 – 38.4 | 7-16 | 24–64 | half-time groove, arp enters at bar 11 (24.0) | golden hour → dusk, characters, story lines, letterbox |
| **riser** | 38.4 – 43.2 | 17-18 | 64–72 | snare roll + noise riser, cut at 42.6 | blue hour canyon, engine, cut to black 42.6 |
| **drop** | 43.2 – 76.8 | 19-32 | 72–128 | full beat, 3 x 4-bar phrases + 2-bar final build | full 16:9 montage cut on beats |
| **silence** | 76.8 – 79.2 | 33 | 128–132 | silence | black + last line |
| **logo** | 79.2 – 84.0 | 34-35 | 132–140 | logo sting + sustained chord | skyline after sunset + logo |
| **end_card** | 84.0 – 91.2 | 36-38 | 140–152 | outro pad, final bell 90.0, fade 90.4-91.2 | end card, fade out |

```
bar: 1    5    9    13   17   21   25   29   33   37  38
     |....|....|....|....|....|....|....|....|....|....|
     [COLD OPEN ][  CITY & CHARACTERS ][RS][        DROP         ][S][LOGO][END]
     0s        14.4s                 38.4 43.2                  76.8 79.2 84  91.2
                                        ^riser  ^DROP            ^silence ^logo sting
```

## 3. Shot list (32 shots)

| # | Shot | Time (s) | Beats | Dur | Hour | Place | Camera | Text | Risk |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `s01_amanecer_mar` | 0.0–4.8 | 0–8 | 4.8 | 6.68 | Mar frente a Playa Coral | spline | T1 | low |
| 2 | `s02_muelle_vacio` | 4.8–9.6 | 8–16 | 4.8 | 6.75 | Muelle del Sol | spline |  | low |
| 3 | `s03_bulevar_vacio` | 9.6–14.4 | 16–24 | 4.8 | 6.9 | Bulevar del Mar | spline |  | low |
| 4 | `s04_skyline_dorado` | 14.4–19.2 | 24–32 | 4.8 | 18.85 | Offshore aerial of the downtown skyline | spline | T2a, T2b | low |
| 5 | `s05_nico_paseo` | 19.2–22.8 | 32–38 | 3.6 | 19.0 | Promenade | tracking | L0 | low |
| 6 | `s06_tito_taller` | 22.8–25.2 | 38–42 | 2.4 | 18.9 | Taller de Tito Brava | push | L1 | low |
| 7 | `s07_ramos_comisaria` | 25.2–27.6 | 42–46 | 2.4 | 19.7 | Comisaría Central | push | L2 | low |
| 8 | `s08_marisol_cine` | 27.6–30.0 | 46–50 | 2.4 | 20.2 | Cine Coral | push | L3 | low |
| 9 | `s09_tiburones_puerto` | 30.0–34.8 | 50–58 | 4.8 | 19.3 | Puerto de Carga gate | push | T4 | medium |
| 10 | `s10_nico_sube_al_coche` | 34.8–38.4 | 58–64 | 3.6 | 19.8 | Apartamentos Miramar / piso franco | push | Q1 | low |
| 11 | `s11_cañon_centro` | 38.4–40.8 | 64–68 | 2.4 | 20.15 | Avenida Central | crane | T5 | low |
| 12 | `s12_escape_rugido` | 40.8–42.6 | 68–71 | 1.8 | 20.1 | Avenida Libertad eastbound lane | static_push |  | low |
| 13 | `s13_playa_atardecer` | 43.2–45.6 | 72–76 | 2.4 | 18.95 | Bulevar del Mar northbound outer lane x=378.6, z -60 -> +17 | side_tracking | P1 | low |
| 14 | `s14_por_encima` | 45.6–46.8 | 76–78 | 1.2 | 18.95 | Bulevar del Mar, low on the asphalt at z=+40 | static |  | low |
| 15 | `s15_neon_persecucion` | 46.8–49.2 | 78–82 | 2.4 | 20.1 | Avenida Libertad eastbound | chase |  | low |
| 16 | `s16_derrape_cruce` | 49.2–51.6 | 82–86 | 2.4 | 20.2 | Intersection Avenida Libertad x Bulevar del Mar | crane |  | medium |
| 17 | `s17_farola` | 51.6–52.8 | 86–88 | 1.2 | 20.2 | Promenade lamp post at (394.8,-52) on the east kerb of Bulevar del Mar | static |  | medium |
| 18 | `s18_rampa_salto` | 52.8–55.2 | 88–92 | 2.4 | 19.0 | Beach stunt ramp at (426,-110), heading 0 (rises toward +z), 12 m long, 2.4 m high | static_lowangle |  | medium |
| 19 | `s19_aterrizaje` | 55.2–56.4 | 92–94 | 1.2 | 19.0 | Playa Coral sand, landing zone z ~ -80 | pan |  | medium |
| 20 | `s20_policia_cañon` | 56.4–58.8 | 94–98 | 2.4 | 20.15 | Avenida Central northbound | reverse_tracking | P2 | medium |
| 21 | `s21_helicoptero` | 58.8–61.2 | 98–102 | 2.4 | 20.4 | Avenida Central, street-level look-up at (0,-40) | static_lowangle |  | high (opt) |
| 22 | `s22_hidrante` | 61.2–62.4 | 102–104 | 1.2 | 20.15 | Hydrant at (198.5,-9.6), south sidewalk of Avenida Libertad | static |  | medium |
| 23 | `s23_explosion` | 62.4–64.8 | 104–108 | 2.4 | 19.9 | Avenida Libertad near Calle Flamenco junction, target at (255,3) | static |  | low |
| 24 | `s24_tiroteo` | 64.8–67.2 | 108–112 | 2.4 | 19.3 | Puerto de Carga gate: Nico on the north sidewalk of Calle Ostra | over_shoulder |  | medium |
| 25 | `s25_contraplano` | 67.2–68.4 | 112–114 | 1.2 | 19.3 | Reverse angle from the port fence looking north at Nico | static |  | medium |
| 26 | `s26_lancha` | 68.4–70.8 | 114–118 | 2.4 | 19.4 | Sea off Playa Coral, east of the beach at z=140 | pan_tracking |  | low (opt) |
| 27 | `s27_costa_noche` | 70.8–73.2 | 118–122 | 2.4 | 20.3 | Bulevar del Mar northbound outer lane x=378.6, z -120 -> -48 | drone_descend | P3 | medium |
| 28 | `s28_faros` | 73.2–75.6 | 122–126 | 2.4 | 20.2 | Avenida Libertad westbound | static_telephoto |  | low |
| 29 | `s29_nico_primer_plano` | 75.6–76.8 | 126–128 | 1.2 | 20.2 | North sidewalk of Avenida Libertad at (262,11) | static_closeup |  | medium (opt) |
| 30 | `s30_negro_frase` | 76.8–79.2 | 128–132 | 2.4 | — | black card | none | T6 | low |
| 31 | `s31_logo` | 79.2–84.0 | 132–140 | 4.8 | 19.68 | Offshore view of the skyline after sunset | spline | LOGO, LOGO_SUB | low |
| 32 | `s32_cierre` | 84.0–91.2 | 140–152 | 7.2 | 19.78 | same offshore view, continuing | spline | END1, END2, END3 | low |
| – | GAP | 42.6–43.2 | 71–72 | 0.6 | – | – | black | – | – |

### Shot details

Camera keys are `t` (seconds from shot start) → `pos` / `lookAt` / `fov`. Interpolate with the given ease (Catmull-Rom for 3+ keys). Coordinates were checked against `G.world` data and, where a reference frame is listed, rendered in-engine.

#### 1. `s01_amanecer_mar` — 0.0–4.8 s (beats 0–8, bars 1-2, 4.8 s)

- **Section / hour:** cold_open · hour 6.68 · letterbox 2.39:1
- **Location:** Mar frente a Playa Coral (al este del Muelle del Sol) — Playa Coral · centre (490, -0.6, 148) · camera ~1.5 m over the ocean surface (y=-0.6); sun rises in +x, slightly -z
- **Camera (spline):** t=0: pos (476, 1.3, 154) → look (640, 4, 104) fov 46; t=4.8: pos (490, 1.7, 148) → look (640, 5, 100) fov 43 · ease sineInOut
- **Subject:** sunrise over the sea, sailboats at (505,75),(528,118),(600,140), pier silhouette on the left
  - player: hidden, parked at (430,150)
- **Scripted action / rig:** freeze time (daySpeed 0) · no vehicles or peds needed (offshore)
- **Look:** warm peach/pink sky, sun glitter path; grade: lift shadows slightly, gentle bloom
- **Transition:** in = fade from black 1.2-2.4 (after the cold-open flash-forward 0.0-1.2) · out = hard cut on wave crash (4.8)
- **Text T1** (2.0–4.6 s, story): **AQUÍ EL SOL NO SALE. SE ENCIENDE.**
- **Reference:** `trailer/ref/A_dawn_ocean.jpg`

#### 2. `s02_muelle_vacio` — 4.8–9.6 s (beats 8–16, bars 3-4, 4.8 s)

- **Section / hour:** cold_open · hour 6.75 · letterbox 2.39:1
- **Location:** Muelle del Sol (pier x 455-585, z 90-102) — Playa Coral · centre (520, 0.05, 96)
- **Camera (spline):** t=0: pos (462, 2, 96.5) → look (585, 2.4, 93) fov 44; t=4.8: pos (474, 2, 96.2) → look (585, 2.4, 93) fov 42 · ease linear. slow push along the deck, deck height y=0.05; lamps at x=469,489,...,569; ice-cream kiosk at x 571-579
- **Subject:** empty pier at sunrise, pier lamps still lit, two sailboats framing
  - player: hidden
- **Scripted action / rig:** remove all non-persistent peds within 80 m of (520,96) every frame (the pier has joggers)
- **Look:** symmetrical composition, horizon at lower third
- **Transition:** in = hard cut · out = cross-dissolve 0.6 s centred on 9.6
- **Reference:** `trailer/ref/C_dawn_pier.jpg`

#### 3. `s03_bulevar_vacio` — 9.6–14.4 s (beats 16–24, bars 5-6, 4.8 s)

- **Section / hour:** cold_open · hour 6.9 · letterbox 2.39:1
- **Location:** Bulevar del Mar (x=385, 18 m wide) looking north from z=-140 — Barrio Art Déco · centre (385, 0, -60)
- **Camera (spline):** t=0: pos (384.5, 0.9, -140) → look (386, 3, 60) fov 38; t=4.8: pos (384.5, 1.1, -118) → look (386, 3, 60) fov 36 · ease sineOut. camera on the centre line, ~1 m high, telephoto; palms of the promenade on the right, deco hotels + MANGO COLA/HOTEL signs on the left
- **Subject:** empty boulevard at dawn
  - player: hidden
  - vehicles: OPTIONAL: hero car appears far north at 12.6 s: spawn at (388,150) heading PI (southbound lane x=388), AI drive south at 22 m/s, headlights on; it is a small light in the distance by 14.4
- **Scripted action / rig:** remove all non-persistent vehicles & peds within 250 m of the camera every frame (empty city)
- **Look:** pink dawn, long shadows; the only movement is a bird and the traffic lights changing
- **Transition:** in = cross-dissolve · out = hard cut on first kick (14.4)
- **Reference:** `trailer/ref/B_dawn_boulevard.jpg`

#### 4. `s04_skyline_dorado` — 14.4–19.2 s (beats 24–32, bars 7-8, 4.8 s)

- **Section / hour:** city · hour 18.85 · letterbox 2.39:1
- **Location:** Offshore aerial of the downtown skyline (tallest tower at (41.5,-41.5) h=235) — Playa Coral / Centro Financiero · centre (60, 70, -20)
- **Camera (spline):** t=0: pos (560, 32, 70) → look (20, 70, -10) fov 42; t=4.8: pos (505, 46, 20) → look (20, 72, -20) fov 40 · ease sineInOut. drone push-in + crane up; beach, boulevard hotels and the glass towers backlit by the low sun
- **Subject:** Puerto Palmera at golden hour
  - player: hidden at (380,0) so streaming/shadows centre on the coast
- **Scripted action / rig:** ambient traffic ON (tiny cars on the boulevard add life)
- **Look:** golden backlight, warm haze; slight orange-teal grade
- **Transition:** in = hard cut on kick · out = hard cut
- **Text T2a** (15.0–16.9 s, story): **CINCO AÑOS FUERA.**
- **Text T2b** (17.1–19.0 s, story): **LA CIUDAD NO TE HA OLVIDADO.**
- **Reference:** `trailer/ref/D_golden_skyline.jpg`

#### 5. `s05_nico_paseo` — 19.2–22.8 s (beats 32–38, bars 9-10, 3.6 s)

- **Section / hour:** city · hour 19.0 · letterbox 2.39:1
- **Location:** Promenade (paseo) walking strip x=397.5, z 66 -> 59 — Barrio Art Déco · centre (397.5, 0, 62)
- **Camera (tracking):** t=0: pos (398.6, 1.65, 62.5) → look (397.6, 1.55, 66) fov 35; t=3.6: pos (398.6, 1.65, 55.3) → look (397.6, 1.55, 58.8) fov 35 · ease linear, handheld shake 0.05. reverse tracking shot in front of Nico, camera keeps 3.5 m ahead at chest height
- **Subject:** NICO VARELA (player model, floral shirt) walks toward camera, calm, looking around
  - player: walk south from (397.5,66) to (397.5,58.8) at ~2 m/s (walk, no sprint); heading PI
- **Scripted action / rig:** drive the walk with injected input (G.input.axis -> {x:0,y:1} with cameraRig.yaw so forward is -z) in phase playing; fallback: set player.position each frame + player.velocity=(0,0,-2) so the walk cycle plays · clear peds within 8 m of the path
- **Look:** backlit rim from the low sun on the left; red/white wave paving, palms and boulevard hotels behind
- **Transition:** in = hard cut · out = hard cut (stinger)
- **Text L0** (19.6–22.5 s, lower third): **NICO VARELA** / *Conductor de fugas*
- **Reference:** `trailer/ref/v_nico_close.jpg`

#### 6. `s06_tito_taller` — 22.8–25.2 s (beats 38–42, bars 10-11, 2.4 s)

- **Section / hour:** city · hour 18.9 · letterbox 2.39:1
- **Location:** Taller de Tito Brava (place garage (-200,-331.2), marker m_tito (-194,-331.2)) — Zona Industrial / Villa Hibisco edge · centre (-197, 0, -330)
- **Camera (push):** t=0: pos (-192, 0.95, -325.8) → look (-195.7, 2.25, -330.7) fov 40; t=2.4: pos (-192.6, 0.9, -326.4) → look (-195.7, 2.3, -330.7) fov 35 · ease sineOut
- **Subject:** TITO BRAVA (blue overalls, red cap) wiping his hands next to an orange "Toro Bravo V8"
  - vehicle: type=muscle, modelName=Toro Bravo V8, x=-203, z=-327, heading=0.3, color=#f08a24, persistent=True
  - npc: tito kind=ped at (-196, -330) heading 0.80 (look object in shots.json → looks)
- **Scripted action / rig:** spawn Tito with npcs.spawnPed(x,z,{kind:"ped",look,persistent:true,idle:"hang",state:"idle",heading}) · hide the yellow mission marker cylinder at m_tito
- **Look:** "TALLER BRAVA" sign top right, low sun, long shadows, hills behind
- **Transition:** in = hard cut · out = whip pan right 0.2 s (25.1-25.3) + whoosh
- **Text L1** (23.1–25.0 s, lower third): **TITO BRAVA** / *El mecánico*
- **Reference:** `trailer/ref/t_tito.jpg`, `trailer/ref/J_garage_tito.jpg`

#### 7. `s07_ramos_comisaria` — 25.2–27.6 s (beats 42–46, bars 11-12, 2.4 s)

- **Section / hour:** city · hour 19.7 · letterbox 2.39:1
- **Location:** Comisaría Central (place policeStation (-120,-88.2), facade faces +z) — Centro (west) · centre (-120, 0, -86)
- **Camera (push):** t=0: pos (-117.3, 1.5, -82.2) → look (-120, 1.65, -86) fov 38; t=2.4: pos (-117.8, 1.45, -82.9) → look (-120, 1.7, -86) fov 34 · ease sineOut
- **Subject:** INSPECTOR RAMOS (tan suit, hat, dark glasses) waits on the steps; a patrol car beside him with lights flashing
  - vehicle: type=police, x=-108, z=-80, heading=0, sirenOn=True, persistent=True, driver=None
  - npc: ramos kind=ped at (-120, -86) heading 0.50 (look object in shots.json → looks)
- **Scripted action / rig:** siren lights only (siren audio is the score's job here)
- **Look:** dusk: "Comisaría Central" sign with the star, red/blue wash on the facade
- **Transition:** in = whip pan in · out = whip pan right 0.2 s (27.5-27.7) + whoosh
- **Text L2** (25.5–27.4 s, lower third): **INSPECTOR RAMOS** / *La ley, a buen precio*
- **Reference:** `trailer/ref/s_ramos.jpg`

#### 8. `s08_marisol_cine` — 27.6–30.0 s (beats 46–50, bars 12-13, 2.4 s)

- **Section / hour:** city · hour 20.2 · letterbox 2.39:1
- **Location:** Cine Coral (place cinema (311.8,278.5), marker m_marisol (311.8,285.5)) — Barrio Art Déco · centre (311.8, 0, 285.5)
- **Camera (push):** t=0: pos (314.84, 1.5, 287.78) → look (311.59, 1.5, 285.78) fov 36; t=2.4: pos (313.96, 1.5, 287.12) → look (311.6, 1.52, 285.8) fov 31 · ease sineOut. camera stands on Calle Coral (x=320, 12 m wide); the lit CINE CORAL marquee lines up behind her
- **Subject:** MARISOL «LA JEFA» DUARTE (hot-pink suit, sunglasses, white handbag) under the neon
  - npc: marisol kind=ped at (311.8, 285.5) heading 1.57 (look object in shots.json → looks)
- **Scripted action / rig:** hide the mission marker at m_marisol · clear ambient peds within 15 m
- **Look:** blue hour + neon; she is half silhouette, pink suit glowing
- **Transition:** in = whip pan in · out = hard cut
- **Text L3** (27.9–29.8 s, lower third): **MARISOL «LA JEFA» DUARTE** / *La que manda*
- **Reference:** `trailer/ref/f_marisol_cine.jpg`, `trailer/ref/H_cinema_night.jpg`

#### 9. `s09_tiburones_puerto` — 30.0–34.8 s (beats 50–58, bars 13-15, 4.8 s)

- **Section / hour:** city · hour 19.3 · letterbox 2.39:1
- **Location:** Puerto de Carga gate (place port (151,-408.2)); camera on the north sidewalk of Calle Ostra (z=-400) — Puerto de Carga · centre (156, 0, -405)
- **Camera (push):** t=0: pos (148.5, 0.5, -396.5) → look (155.6, 1.6, -409.2) fov 32; t=4.8: pos (154.9, 0.5, -403.6) → look (155.1, 1.55, -409.2) fov 27 · ease sineInOut, handheld shake 0.05. lateral dolly; containers, crane silhouettes and pink sky behind the gang
- **Subject:** LOS TIBURONES (teal bandanas) line up at the port fence, arms crossed, one with a submachine gun
  - npc: gang kind=gang at (151, -409.5) heading -0.39 weapon=pistol
  - npc: gang kind=gang at (155, -409.5) heading -0.51 weapon=smg
  - npc: gang kind=gang at (159, -409.5) heading -0.60 weapon=pistol
  - npc: gang kind=gang at (163, -409.5) heading -0.68 weapon=pistol
- **Scripted action / rig:** spawn with kind:"gang", persistent, NOT hostile yet · verified: (151..163,-409.5) is sidewalk and peds render there · shot doctor (final pass): gang faces the dolly (heading toward the camera, 70 %), re-asserted every frame; moving traffic on Calle Ostra cleared (a car crossed the frame)
- **Look:** sunset, cool violet shade on the gang, warm sky
- **Transition:** in = hard cut · out = hard cut
- **Text T4** (30.6–34.4 s, story): **TAMPOCO TUS DEUDAS.**
- **Fallback:** use the verified empty port shot: camera [490,10,-380] -> look [440,20,-480], fov 48, hour 19.3 (cranes against the sunset, ref/b_port_sunset.jpg)
- **Reference:** `trailer/ref/w_port_gate_shootout.jpg`, `trailer/ref/b_port_sunset.jpg`

#### 10. `s10_nico_sube_al_coche` — 34.8–38.4 s (beats 58–64, bars 15-16, 3.6 s)

- **Section / hour:** city · hour 19.8 · letterbox 2.39:1
- **Location:** Apartamentos Miramar / piso franco (248.2,114), facade faces -x onto Calle Flamenco (x=240) — Barrio Art Déco · centre (244, 0, 110)
- **Camera (push):** t=0: pos (236.5, 0.7, 101) → look (243, 1, 108.5) fov 40; t=3.6: pos (237.2, 0.75, 102) → look (243, 1.1, 108.5) fov 37 · ease sineInOut
- **Subject:** Nico walks out of the building to the red Relámpago GT, opens the door and gets in; headlights snap on
  - player: start (247,114) -> walk to driver door; player.enterVehicle(hero) at 36.0 s; hero.lightsOn forced on at 37.4 s
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=243.0, z=108, heading=3.1416, persistent=True
- **Scripted action / rig:** hide BOTH mission markers here (piso franco + Marisol "Vuelta a casa") and the save marker · engine start SFX at 37.6
- **Look:** dusk, "APARTAMENTOS MIRAMAR" sign and CAFÉ BRISA neon; car paint catching the sky
- **Transition:** in = hard cut · out = hard cut (riser starts)
- **Text Q1** (35.1–38.1 s, subtitle): **Marisol:** «Demuéstrame que sigues siendo el mejor.»
- **Reference:** `trailer/ref/G_safehouse.jpg`

#### 11. `s11_cañon_centro` — 38.4–40.8 s (beats 64–68, bars 17, 2.4 s)

- **Section / hour:** riser · hour 20.15 · letterbox 2.39:1
- **Location:** Avenida Central (x=0, 18 m) looking north through the downtown canyon — Centro Financiero · centre (0, 0, -100)
- **Camera (crane):** t=0: pos (-3, 1.5, -150) → look (0, 10, 0) fov 50; t=2.4: pos (-3, 6, -130) → look (0, 60, 40) fov 46 · ease sineIn
- **Subject:** towers lighting up, blue-hour sky between them
  - player: hidden at (0,-60)
- **Scripted action / rig:** light traffic only
- **Look:** deep blue / violet sky, warm windows, neon shop strips at street level
- **Transition:** in = hard cut · out = hard cut
- **Text T5** (38.7–40.7 s, story): **ESTA NOCHE, SE COBRA.**
- **Reference:** `trailer/ref/M_downtown_canyon.jpg`

#### 12. `s12_escape_rugido` — 40.8–42.6 s (beats 68–71, bars 17-18, 1.8 s)

- **Section / hour:** riser · hour 20.1 · letterbox 2.39:1
- **Location:** Avenida Libertad eastbound lane (z=+3) near x=196 — Barrio Art Déco · centre (196, 0, 3)
- **Camera (static_push):** t=0: pos (192.6, 0.45, 4.3) → look (195, 0.5, 3.2) fov 34; t=1.8: pos (193, 0.45, 4.1) → look (195, 0.5, 3.2) fov 31 · ease sineIn, handheld shake 0.1. close on the rear quarter / exhaust of the hero car
- **Subject:** hero car revving on the spot; exhaust backfire pops
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=196, z=3, heading=1.5708, persistent=True, driver=player
- **Scripted action / rig:** trigger G.vehicles._backfire(hero) at 41.4 and 42.0 (beat-synced) · handbrake held, throttle pulses (or just shake the body 0.02 rad)
- **Look:** neon reflections in the red paint, purple sky
- **Transition:** in = hard cut · out = CUT TO BLACK at 42.6 (one beat of black until 43.2)
- **Reference:** `trailer/ref/q_chase_cam.jpg`

#### 13. `s13_playa_atardecer` — 43.2–45.6 s (beats 72–76, bars 19, 2.4 s)

- **Section / hour:** drop · hour 18.95 · full 16:9
- **Location:** Bulevar del Mar northbound outer lane x=378.6, z -60 -> +17 — Barrio Art Déco · centre (378.6, 0, -20)
- **Camera (side_tracking):** t=0: pos (390.6, 1.05, -54) → look (378.6, 1, -55.4) fov 36; t=2.4: pos (390.6, 1.05, 23) → look (378.6, 1, 21.6) fov 36 · ease linear, handheld shake 0.1. camera rides the southbound lane at hero speed, 12 m from the car (lamps behind the lens), car just right of centre with lead room; backlit open shopfronts behind
- **Subject:** hero Relámpago GT at 32 m/s (~115 km/h) along the beach at sunset
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=378.6, z=-75, heading=0, persistent=True, speed=32, path=[[378.6, -75], [378.6, 40]]
- **Scripted action / rig:** clear all traffic on x 370..394, z -120..80 · drive by AI driveToward(hero, 378.6, z+60,{maxSpeed:32}) every frame, or kinematic
- **Look:** hotels backlit by the sun (west), lens-flare-like bloom on chrome
- **Transition:** in = FLASH WHITE 3 frames at 43.2 + letterbox bars snap off · out = hard cut
- **Text P1** (43.2–44.4 s, punch): **PISA FONDO.**
- **Reference:** `trailer/ref/F_sunset_car.jpg`

#### 14. `s14_por_encima` — 45.6–46.8 s (beats 76–78, bars 20, 1.2 s)

- **Section / hour:** drop · hour 18.95 · full 16:9
- **Location:** Bulevar del Mar, low on the asphalt at z=+40 — Barrio Art Déco · centre (380, 0, 40)
- **Camera (static):** t=0: pos (381, 0.25, 40) → look (378.6, 1.2, 0) fov 62; t=1.2: pos (381, 0.25, 40) → look (378.6, 1.6, 60) fov 62 · ease none, handheld shake 0.35. camera pans to follow as the car blasts past 2.4 m to the side
- **Subject:** hero car arrives from the south at 32 m/s and passes the lens at t~0.7 s
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=378.6, z=18, heading=0, speed=32
- **Scripted action / rig:** shake 0.35 for 0.3 s at pass
- **Look:** wide-angle, sun flare between palms
- **Transition:** in = hard cut · out = whip pan left 0.2 s + whoosh
- **Reference:** `trailer/ref/B_dawn_boulevard.jpg`

#### 15. `s15_neon_persecucion` — 46.8–49.2 s (beats 78–82, bars 20-21, 2.4 s)

- **Section / hour:** drop · hour 20.1 · full 16:9
- **Location:** Avenida Libertad eastbound (z=+3), x 175 -> 238 (deco neon strip) — Barrio Art Déco · centre (205, 0, 3)
- **Camera (chase):** t=0: pos (167.5, 2, 3) → look (179, 1.1, 3) fov 55; t=2.4: pos (230.5, 2, 3) → look (242, 1.1, 3) fov 55 · ease spring, handheld shake 0.15, chase target hero offset back 7.5 up 2.0, look-ahead 4 m (keys show the expected path)
- **Subject:** hero car weaving through light traffic under CÓCTELES / CLUB / CASINO PERLA neon
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=175, z=3, heading=1.5708, speed=26
- **Scripted action / rig:** keep ambient traffic but remove cars in lane z=+3 ahead of the hero
- **Look:** blue hour neon, purple sky; this is the most "game-looking" shot — keep it
- **Transition:** in = whip pan in · out = hard cut
- **Reference:** `trailer/ref/q_chase_cam.jpg`, `trailer/ref/a_libertad_blue.jpg`

#### 16. `s16_derrape_cruce` — 49.2–51.6 s (beats 82–86, bars 21-22, 2.4 s)

- **Section / hour:** drop · hour 20.2 · full 16:9
- **Location:** Intersection Avenida Libertad x Bulevar del Mar (385,0) — T-junction (promenade to the east) — Barrio Art Déco · centre (385, 0, 0)
- **Camera (crane):** t=0: pos (391, 16, 24) → look (385, 0, 0) fov 50; t=2.4: pos (395, 14, 20) → look (383, 0, -2) fov 50 · ease sineInOut
- **Subject:** hero car comes eastbound at 22 m/s, handbrake-drifts LEFT (south) into the southbound lane x=388/391.4, tyre smoke + skid marks
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=340, z=3, heading=1.5708, speed=22, path=[[370, 3], [389, -8], [389, -80]]
- **Scripted action / rig:** option A: AI driveToward(hero, wp, dt,{aggressive:true}) — handbrake engages automatically when the turn is sharp (>1.1 rad) above 14 m/s · option B: player-driven with injected G.input.drive(): throttle 1, at x=364 steer full left + handbrake 0.7 s, then countersteer · clear traffic at the junction
- **Look:** top-down-ish angle shows the red/white wave paving and the beach behind
- **Transition:** in = hard cut · out = hard cut
- **Reference:** `trailer/ref/r_crane_intersection.jpg`, `trailer/ref/S_intersection_night.jpg`

#### 17. `s17_farola` — 51.6–52.8 s (beats 86–88, bars 22, 1.2 s)

- **Section / hour:** drop · hour 20.2 · full 16:9
- **Location:** Promenade lamp post at (394.8,-52) on the east kerb of Bulevar del Mar — Barrio Art Déco · centre (394.8, 0, -52)
- **Camera (static):** t=0: pos (397.5, 0.8, -64) → look (394.8, 3, -52) fov 45; t=1.2: pos (397.5, 0.8, -64) → look (394, 2.5, -50) fov 45 · ease none, handheld shake 0.25
- **Subject:** hero car (southbound) clips the kerb and knocks the street lamp over, sparks, continues
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=391.4, z=-20, heading=3.1416, speed=20, path=[[391.4, -30], [394.6, -52], [391.4, -80]]
- **Scripted action / rig:** breakable prop: lamp tips over when hit above 6 m/s (PROP_KINDS.lamp); verify the exact lamp position from G.world.props (kind lamp near 394.8,-52) · shot doctor (final pass): the lamp is a real breakable prop (G.world.breakProp via the vehicle hit): the car drives through it; action 0.2 s earlier so the hit lands on the 51.9 s clang; rig spark burst + camera kick
- **Look:** night, lamp light swinging down
- **Transition:** in = hard cut · out = hard cut
- **Fallback:** bench/bin smash on Libertad: the bins/benches props also break (bin minSpeed 3.5 m/s)

#### 18. `s18_rampa_salto` — 52.8–55.2 s (beats 88–92, bars 22-23, 2.4 s)

- **Section / hour:** drop · hour 19.0 · full 16:9
- **Location:** Beach stunt ramp at (426,-110), heading 0 (rises toward +z), 12 m long, 2.4 m high — Playa Coral · centre (426, 0, -104)
- **Camera (static_lowangle):** t=0: pos (431, 0.35, -101) → look (424, 4.5, -97) fov 55; t=2.4: pos (431, 0.35, -101) → look (424, 5.5, -92) fov 55 · ease none, handheld shake 0.2. camera on the sand just past the lip, looking up into the pink sky; the car flies through the frame
- **Subject:** hero car hits the ramp at ~30 m/s and flies (~25-30 m)
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=426, z=-175, heading=0, speed=30, path=[[426, -175], [426, -60]]
- **Scripted action / rig:** slow motion G.time.scale 0.35 from 53.5 to 54.7 (car in the air), then 1.0 · sand path x=426 is clear of colliders (lifeguard tower at x=452, net at x=432 z -64..-56)
- **Look:** sunset sky with towers in silhouette; best shot of the trailer if timed right
- **Transition:** in = hard cut · out = hard cut
- **Reference:** `trailer/ref/d_ramp_low.jpg`, `trailer/ref/z_ramp_side.jpg`

#### 19. `s19_aterrizaje` — 55.2–56.4 s (beats 92–94, bars 24, 1.2 s)

- **Section / hour:** drop · hour 19.0 · full 16:9
- **Location:** Playa Coral sand, landing zone z ~ -80 — Playa Coral · centre (426, 0, -80)
- **Camera (pan):** t=0: pos (431.5, 0.6, -40) → look (426, 1.6, -74) fov 22; t=1.2: pos (431.5, 0.6, -40) → look (426, 0.9, -44) fov 40 · ease none, handheld shake 0.4
- **Subject:** car slams down on the sand, suspension bounce, dust puff, keeps going
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, note=continuation of s18
- **Scripted action / rig:** camera shake 0.4 at touchdown
- **Look:** sunset backlight on the dust
- **Transition:** in = hard cut · out = FLASH red/blue strobe 2 frames

#### 20. `s20_policia_cañon` — 56.4–58.8 s (beats 94–98, bars 24-25, 2.4 s)

- **Section / hour:** drop · hour 20.15 · full 16:9
- **Location:** Avenida Central northbound (lane x=-3 / -6.4), z -200 -> -128 — Centro Financiero · centre (-4, 0, -165)
- **Camera (reverse_tracking):** t=0: pos (-6.6, 2.5, -184) → look (-3.6, 1, -212) fov 48; t=2.4: pos (-6.6, 2.5, -112) → look (-3.6, 1, -140) fov 48 · ease linear, handheld shake 0.15. camera flies 16 m ahead of the hero at its speed, high on the outer lane, looking back over it at the pack
- **Subject:** hero car pursued by three patrol cars (sirens, light bars) through the tower canyon
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=-4, z=-200, heading=0, speed=30
  - vehicle: type=police, x=-5.5, z=-211, heading=0, sirenOn=True, driver=police, aiMode=chase, target=hero
  - vehicle: type=police, x=-1.5, z=-218, heading=0, sirenOn=True, driver=police, aiMode=chase, target=hero
  - vehicle: type=police, x=-5.5, z=-226, heading=0, sirenOn=True, driver=police, aiMode=chase, target=hero
  - wanted level: 3
- **Scripted action / rig:** set wanted 3 but spawn/drive the three patrol cars yourself (driveToward the hero, aggressive) so they stay in frame · clear civilian traffic in the avenue · shot doctor (final pass): pack tightened to 11 / 18 / 26 m behind the hero so the three light bars read
- **Look:** red/blue light washing the glass towers
- **Transition:** in = red/blue strobe · out = hard cut
- **Text P2** (56.4–57.6 s, punch): **NO MIRES ATRÁS.**
- **Reference:** `trailer/ref/M_downtown_canyon.jpg`

#### 21. `s21_helicoptero` — 58.8–61.2 s (beats 98–102, bars 25-26, 2.4 s)  · OPTIONAL

- **Section / hour:** drop · hour 20.4 · full 16:9
- **Location:** Avenida Central, street-level look-up at (0,-40) — Centro Financiero · centre (2, 30, -40)
- **Camera (static_lowangle):** t=0: pos (-8, 2, -110) → look (1, 22, -42) fov 52; t=2.4: pos (-7.5, 2, -108) → look (0, 18, -40) fov 50 · ease sineInOut, handheld shake 0.1
- **Subject:** police helicopter (navy/white, "POLICÍA · PP-1") hovering between towers, searchlight cone sweeping down onto the hero car as it passes underneath
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=-3, z=-90, heading=0, speed=28
  - wanted level: 5
  - helicopter: pin (-4, 30, -60), spotlight on hero
- **Scripted action / rig:** spawn with G.police._spawnHeli(pos); its update steers it every frame, so override AFTER police.update: set heli.pos and heli.mesh.group.position, and aim the cone (my scout pin attempt did not frame the body — needs the rig to verify) · shot doctor (final pass): heli pinned at (-4,30,-60), side-on, in the sky gap over the avenue (body readable, POLICÍA livery); searchlight cone gets a rig-side runtime material (soft view-angle edges + length fade from the lamp) instead of the flat additive cone
- **Look:** night, volumetric-looking cone, rotor blur disc
- **Transition:** in = hard cut · out = hard cut
- **Fallback:** verified cone-only look-up: camera [-6,1.2,-40] look [4,30,-10] fov 55 hour 20.8 with wanted 5 (ref/g_heli_night.jpg) + rotor SFX
- **Reference:** `trailer/ref/g_heli_night.jpg`, `trailer/ref/x_heli_locked.jpg`

#### 22. `s22_hidrante` — 61.2–62.4 s (beats 102–104, bars 26, 1.2 s)

- **Section / hour:** drop · hour 20.15 · full 16:9
- **Location:** Hydrant at (198.5,-9.6), south sidewalk of Avenida Libertad — Barrio Art Déco · centre (198.5, 0, -9.6)
- **Camera (static):** t=0: pos (196, 0.9, -1) → look (199, 1.5, -9) fov 45; t=1.2: pos (196, 0.9, -1) → look (197, 2.5, -9) fov 45 · ease none, handheld shake 0.3
- **Subject:** hero car westbound (lane z=-3) swerves onto the sidewalk, smashes the hydrant (water jet) and bins
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=225, z=-3, heading=-1.5708, speed=20, path=[[212, -3], [199, -9.2], [180, -4]]
- **Scripted action / rig:** hydrant breakable has spray (water jet) — verify G.world.props hydrant at (198.5,-9.6) · shot doctor (final pass): the hydrant at (279.25,-9.6) breaks for real (G.world.breakProp -> game water jet); the rig adds a dense blue-white droplet column (own Points) since the game jet barely reads at night; action 0.2 s earlier so the hit lands on the 61.5 s SFX
- **Look:** neon-lit water spray
- **Transition:** in = hard cut · out = hard cut on the downbeat 62.4
- **Fallback:** bin/bench smash

#### 23. `s23_explosion` — 62.4–64.8 s (beats 104–108, bars 27, 2.4 s)

- **Section / hour:** drop · hour 19.9 · full 16:9
- **Location:** Avenida Libertad near Calle Flamenco junction, target at (255,3) — Barrio Art Déco · centre (255, 0, 3)
- **Camera (static):** t=0: pos (230, 2.5, -14) → look (255, 2, 0) fov 50; t=2.4: pos (230.5, 2.4, -13.5) → look (255, 3, 0) fov 48 · ease none, handheld shake 0.6
- **Subject:** a sedan explodes in a fireball; shockwave ring, smoke, wreck flips; hero car blasts through the frame in the foreground right after
  - vehicle: type=sedan, x=255, z=3, heading=1.5708, persistent=True, explodeAt=62.4
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=215, z=-3, heading=1.5708, speed=24, note=optional foreground pass at 63.6
- **Scripted action / rig:** call G.vehicles.explode(sedan) so the fireball peaks on the downbeat (pre-roll ~2 frames) · cameraRig.shake(0.6,0.6) at 62.4 · optional slow motion 0.5 from 62.6 to 63.4
- **Look:** dusk violet sky, moon, neon — verified
- **Transition:** in = hard cut · out = hard cut
- **Reference:** `trailer/ref/h_explosion.jpg`

#### 24. `s24_tiroteo` — 64.8–67.2 s (beats 108–112, bars 27-28, 2.4 s)

- **Section / hour:** drop · hour 19.3 · full 16:9
- **Location:** Puerto de Carga gate: Nico on the north sidewalk of Calle Ostra (150,-394), gang on the port sidewalk z=-409.5 — Puerto de Carga · centre (154, 0, -402)
- **Camera (over_shoulder):** t=0: pos (149, 1.75, -391.6) → look (155, 1.3, -409) fov 45; t=2.4: pos (149.3, 1.72, -391.8) → look (157, 1.3, -409) fov 44 · ease none, handheld shake 0.25
- **Subject:** Nico fires the submachine gun ("Avispa") in bursts; tracers, muzzle flashes, sparks on the fence; Tiburones return fire and dive
  - player: at (150,-394) heading PI, combat.give("smg",200), select("smg"), setAiming(true)
  - npc: gang kind=gang at (151, -409.5) heading 0.00 weapon=pistol hostile
  - npc: gang kind=gang at (155, -409.5) heading 0.00 weapon=smg hostile
  - npc: gang kind=gang at (159, -409.5) heading 0.00 weapon=pistol hostile
  - npc: gang kind=gang at (163, -409.5) heading 0.00 weapon=smg hostile
- **Scripted action / rig:** bursts on 8th notes: G.combat.fireWeapon("smg", handPos, dir, "player") every 0.3 s 64.8-66.6 · gang: npcs.setGangHostile(true) or combat.fireAt(origin, playerPos, "pistol", "npc") on off-beats · make Nico invulnerable during capture (player.invuln)
- **Look:** sunset, orange/teal
- **Transition:** in = hard cut · out = hard cut
- **Fallback:** drive-by: hero car on Libertad, Nico firing out of the window at a pursuing car (in-car fire supported)
- **Reference:** `trailer/ref/w_port_gate_shootout.jpg`

#### 25. `s25_contraplano` — 67.2–68.4 s (beats 112–114, bars 29, 1.2 s)

- **Section / hour:** drop · hour 19.3 · full 16:9
- **Location:** Reverse angle from the port fence looking north at Nico — Puerto de Carga · centre (150, 0, -394)
- **Camera (static):** t=0: pos (158, 1.2, -410.8) → look (150, 1.5, -394) fov 40; t=1.2: pos (157.6, 1.2, -410.8) → look (150, 1.5, -394) fov 38 · ease none, handheld shake 0.3
- **Subject:** Nico framed by muzzle flash, firing toward camera-left
  - player: same as s24
- **Scripted action / rig:** continuation of the s24 take, second camera
- **Look:** golden rim light on Nico
- **Transition:** in = hard cut · out = whip pan right 0.2 s + whoosh

#### 26. `s26_lancha` — 68.4–70.8 s (beats 114–118, bars 29-30, 2.4 s)  · OPTIONAL

- **Section / hour:** drop · hour 19.4 · full 16:9
- **Location:** Sea off Playa Coral, east of the beach at z=140 — Playa Coral · centre (510, -0.6, 140)
- **Camera (pan_tracking):** t=0: pos (492, 1, 148) → look (502, 0.6, 140) fov 40; t=2.4: pos (500, 1.1, 150) → look (530, 0.6, 140) fov 40 · ease sineIn, handheld shake 0.1
- **Subject:** the getaway speedboat (white/red "lancha" from the heist finale) roars out to sea, wake spray
  - boat: G.missions.boat from (502, -0.45, 140), x = 502 + 2*t + 1.6*t*t (same curve as the finale), pitch -0.1; wake G.missions.burst.emit(x-3.6,-0.2,140,4,"#e8fbff",2.2,1.6) every 0.08 s
- **Scripted action / rig:** boat.visible=true for the shot only
- **Look:** sunset on the water, pier + sailboat behind (verified)
- **Transition:** in = whip pan in · out = hard cut
- **Fallback:** s02-style pier at sunset hour 19.0 with a slow push
- **Reference:** `trailer/ref/y_boat_close.jpg`

#### 27. `s27_costa_noche` — 70.8–73.2 s (beats 118–122, bars 30-31, 2.4 s)

- **Section / hour:** drop · hour 20.3 · full 16:9
- **Location:** Bulevar del Mar northbound outer lane x=378.6, z -120 -> -48 — Barrio Art Déco · centre (379, 0, -85)
- **Camera (drone_descend):** t=0: pos (383, 22, -30) → look (380, 0, -90) fov 50; t=2.4: pos (381, 4, -45) → look (379, 1.2, -80) fov 55 · ease sineOut, handheld shake 0.05
- **Subject:** hero car with three patrol cars and a police SUV ("Unidad Especial") in pursuit along the beach, sirens
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=378.6, z=-120, heading=0, speed=30
  - vehicle: type=police, x=378.6, z=-138, heading=0, sirenOn=True, driver=police
  - vehicle: type=police, x=382, z=-149, heading=0, sirenOn=True, driver=police
  - vehicle: type=police, x=378.6, z=-160, heading=0, sirenOn=True, driver=police
  - vehicle: type=suv, isPolice=True, x=382, z=-180, heading=0, sirenOn=True, driver=police
  - wanted level: 4
- **Scripted action / rig:** clear civilian traffic; drive the pack yourself
- **Look:** blue hour, lamps on, ocean on the right
- **Transition:** in = hard cut · out = hard cut
- **Text P3** (70.8–72.0 s, punch): **QUE NO TE SIGAN.**
- **Reference:** `trailer/ref/K_night_boulevard.jpg`

#### 28. `s28_faros` — 73.2–75.6 s (beats 122–126, bars 31-32, 2.4 s)

- **Section / hour:** drop · hour 20.2 · full 16:9
- **Location:** Avenida Libertad westbound (z=-3), camera on the asphalt at x=255 looking east — Barrio Art Déco · centre (290, 0, -3)
- **Camera (static_telephoto):** t=0: pos (255, 0.6, -1.4) → look (300, 1.3, -2.8) fov 21; t=2.4: pos (255, 0.6, -1.4) → look (300, 1.3, -2.8) fov 25 · ease linear, handheld shake 0.2. locked-off telephoto down the westbound lane (fov 21 -> 25 creep); the car grows out of the neon and blasts past the left of the lens at ~75.3; parked cars on the south kerb cleared
- **Subject:** hero car comes straight at camera with headlights, police light bars behind, passes at ~75.3
  - vehicle: type=sports, modelName=Relámpago GT, color=#e01e37, x=306, z=-3, heading=-1.5708, speed=24
  - vehicle: type=police, x=322, z=-3, heading=-1.5708, sirenOn=True, driver=police, speed=24
  - vehicle: type=police, x=332, z=-3, heading=-1.5708, sirenOn=True, driver=police, speed=24
- **Scripted action / rig:** clear traffic in lane z=-3 · shot doctor (final pass): locked-off telephoto; hero starts 49 m out at 24 m/s (still passes at ~75.3); parked cars on the south kerb (x 244-345) cleared
- **Look:** headlight flare, neon both sides
- **Transition:** in = hard cut · out = hard cut into slow motion
- **Reference:** `trailer/ref/a_libertad_blue.jpg`

#### 29. `s29_nico_primer_plano` — 75.6–76.8 s (beats 126–128, bars 32, 1.2 s)  · OPTIONAL

- **Section / hour:** drop · hour 20.2 · full 16:9
- **Location:** North sidewalk of Avenida Libertad at (262,11) — Barrio Art Déco · centre (262, 0, 11)
- **Camera (static_closeup):** t=0: pos (262.2, 1.62, 8.6) → look (262, 1.6, 11) fov 32; t=1.2: pos (262.2, 1.62, 8.8) → look (262, 1.62, 11) fov 30 · ease none, handheld shake 0.05
- **Subject:** Nico turns his head toward camera; red/blue light from a patrol car behind the camera sweeps across his face; slow motion
  - player: at (262,11) heading PI, model visible
  - vehicle: type=police, x=262, z=4, heading=-1.5708, sirenOn=True, persistent=True, driver=None
- **Scripted action / rig:** G.time.scale 0.3 for this shot · rotate player.heading from PI-0.6 to PI over the shot
- **Look:** night, neon bokeh behind
- **Transition:** in = hard cut · out = HARD CUT TO BLACK + total silence (76.8)
- **Fallback:** freeze the last frame of s28 and push in 4 %

#### 30. `s30_negro_frase` — 76.8–79.2 s (beats 128–132, bars 33, 2.4 s)

- **Section / hour:** silence · n/a · full 16:9
- **Location:** black card
- **Subject:** black frame, one last line
- **Look:** pure black (#000), no letterbox needed
- **Transition:** in = hard cut to black · out = smash to logo with a 2-frame white flash at 79.2
- **Text T6** (77.1–79.0 s, story_final): **BAJO EL SOL ROJO, TODO SE PAGA.**

#### 31. `s31_logo` — 79.2–84.0 s (beats 132–140, bars 34-35, 4.8 s)

- **Section / hour:** logo · hour 19.68 · full 16:9
- **Location:** Offshore view of the skyline after sunset — Playa Coral / Centro · centre (40, 70, -20)
- **Camera (spline):** t=0: pos (575, 26, 38) → look (0, 70, -20) fov 40; t=4.8: pos (545, 30, 30) → look (0, 72, -20) fov 38 · ease sineOut. optional time-lapse: hour 19.62 -> 19.74 so windows flick on
- **Subject:** the city glowing under a pink-violet sky; logo reveal
  - player: hidden at (390,0)
- **Scripted action / rig:** darken picture 25 % + vignette under the logo
- **Look:** verified gorgeous: pink sky, warm windows, sun glow behind the towers
- **Transition:** in = white flash 2 frames · out = continuous (same camera continues in s32)
- **Text LOGO** (79.2–91.2 s, logo): **SOL ROJO**
- **Text LOGO_SUB** (80.2–91.2 s, logo_sub): **PUERTO PALMERA**
- **Reference:** `trailer/ref/u_logo_bg.jpg`

#### 32. `s32_cierre` — 84.0–91.2 s (beats 140–152, bars 36-38, 7.2 s)

- **Section / hour:** end_card · hour 19.78 · full 16:9
- **Location:** same offshore view, continuing — Playa Coral / Centro · centre (40, 70, -20)
- **Camera (spline):** t=0: pos (545, 30, 30) → look (0, 72, -20) fov 38; t=7.2: pos (530, 32, 26) → look (0, 73, -20) fov 37 · ease linear
- **Subject:** end card over the night-falling city
- **Look:** picture gently blurred/darkened 35 % behind the end card from 84.8
- **Transition:** in = continuous · out = fade to black 90.4-91.2
- **Text END1** (84.8–91.2 s, end_main): **JUEGA GRATIS EN TU NAVEGADOR**
- **Text END2** (85.4–91.2 s, end_url): **ferx-tech.github.io/Ciudad-Sol-Rojo**
- **Text END3** (86.0–91.2 s, end_small): **Teclado y ratón · mando · pantalla táctil**
- **Reference:** `trailer/ref/u_logo_bg.jpg`

## 4. On-screen text (all Spanish, all original)

| Id | Time (s) | Style | Text |
|---|---|---|---|
| T1 | 2.0–4.6 | story | AQUÍ EL SOL NO SALE. SE ENCIENDE. |
| T2a | 15.0–16.9 | story | CINCO AÑOS FUERA. |
| T2b | 17.1–19.0 | story | LA CIUDAD NO TE HA OLVIDADO. |
| L0 | 19.6–22.5 | lower_third | NICO VARELA — *Conductor de fugas* |
| L1 | 23.1–25.0 | lower_third | TITO BRAVA — *El mecánico* |
| L2 | 25.5–27.4 | lower_third | INSPECTOR RAMOS — *La ley, a buen precio* |
| L3 | 27.9–29.8 | lower_third | MARISOL «LA JEFA» DUARTE — *La que manda* |
| T4 | 30.6–34.4 | story | TAMPOCO TUS DEUDAS. |
| Q1 | 35.1–38.1 | subtitle | Marisol: «Demuéstrame que sigues siendo el mejor.» |
| T5 | 38.7–40.7 | story | ESTA NOCHE, SE COBRA. |
| P1 | 43.2–44.4 | punch | PISA FONDO. |
| P2 | 56.4–57.6 | punch | NO MIRES ATRÁS. |
| P3 | 70.8–72.0 | punch | QUE NO TE SIGAN. |
| T6 | 77.1–79.0 | story_final | BAJO EL SOL ROJO, TODO SE PAGA. |
| LOGO | 79.2–91.2 | logo | SOL ROJO |
| LOGO_SUB | 80.2–91.2 | logo_sub | PUERTO PALMERA |
| END1 | 84.8–91.2 | end_main | JUEGA GRATIS EN TU NAVEGADOR |
| END2 | 85.4–91.2 | end_url | ferx-tech.github.io/Ciudad-Sol-Rojo |
| END3 | 86.0–91.2 | end_small | Teclado y ratón · mando · pantalla táctil |

Reading of the story lines in order: *Aquí el sol no sale. Se enciende.* → *Cinco años fuera.* → *La ciudad no te ha olvidado.* → (Nico, Tito, Ramos, Marisol) → *Tampoco tus deudas.* → «Demuéstrame que sigues siendo el mejor.» → *Esta noche, se cobra.* → **PISA FONDO. / NO MIRES ATRÁS. / QUE NO TE SIGAN.** → *Bajo el sol rojo, todo se paga.* → **SOL ROJO · PUERTO PALMERA** → *Juega gratis en tu navegador*.

## 5. Music cue sheet

**Concept.** Original score composed for the trailer (not taken from any game or film): warm synthwave in A minor at 100 BPM, fused with a dembow-style syncopated percussion layer in the drop — the two in-game radio colours (Neón FM synthwave, Calle 305 urban) collide. All synthesised (WebAudio/offline), no samples from existing tracks.

**Harmony.** Intro: Am(add9) | Fmaj7 | Cmaj7/G | G6 (one chord per bar). City/drop loop: Am | F | C | G (one per bar). Logo: Am9 held. End: Fmaj7 -> Am(add9).  
**Hook.** lead motif in A minor pentatonic, 2 bars: E5 . G5 A5 | C6 . A5 G5 E5 (quarters/eighths), first heard as a soft pluck at 30.0, full saw lead at the drop, one slow statement on the logo  
**Key moments.** drop **43.2 s** · silence **76.8–79.2 s** · logo sting **79.2 s**  
**Mix.** -14 LUFS integrated, true peak -1 dBTP; pads wide, kick/bass mono, sirens panned with picture; keep the cold open quiet (around -24 LUFS short-term) so the drop hits.

| Time (s) | Beat | Section | Cue |
|---|---|---|---|
| 0.0 | 0 | cold_open | Ocean bed + warm pad fade in (0-2.0 s); no drums; sub-bass drone on A1 |
| 4.8 | 8 | cold_open | Pad moves to Fmaj7; a lone pluck plays the first 3 notes of the hook, long delay |
| 9.6 | 16 | cold_open | Pad to Cmaj7/G then G6 (12.0); filtered pulse bass starts ticking in 8ths, very low |
| 13.2 | 22 | cold_open | Pre-lap: distant V8 approach + reverse swell into 14.4 |
| 14.4 | 24 | city | Groove in: half-time kick (beat 1) + clap (beat 3), sidechained bass in 8ths, chords Am\|F\|C\|G |
| 24.0 | 40 | city | 16th-note arpeggio enters (delay 3/16, 30 % wet) |
| 30.0 | 50 | city | Hook teased by a soft pluck; hats open up |
| 33.6 | 56 | city | Tom pattern + low-pass filter opening on the whole mix |
| 38.4 | 64 | riser | Snare roll: 8ths (38.4) -> 16ths (39.6) -> 32nds (40.8-42.6); white-noise riser + pitch-rising saw; filter fully open |
| 42.6 | 71 | riser | EVERYTHING CUTS — one beat of silence except an engine rev + reversed crash into the drop |
| 43.2 | 72 | drop | DROP: four-on-the-floor kick, gated-reverb snare on 2 & 4, dembow 3+3+2 rim/clap layer, big saw bass, full lead hook. Phrase A 43.2-52.8 |
| 52.8 | 88 | drop | Phrase B: lead up an octave, extra 16th hats, bass slides |
| 62.4 | 104 | drop | Phrase C starts on the explosion: one-bar drum stop after the boom (62.4-63.0 only boom + sub), groove back at 63.0 |
| 72.0 | 120 | drop | Final build: 2 bars, toms + snare fill in the last bar (74.4-76.8), risers, slow-motion pitch-down at 75.6 |
| 76.8 | 128 | silence | HARD STOP: cymbal choke, total silence; only faint wind + a distant siren doppler (77.0-79.0, -30 dB) |
| 78.6 | 131 | silence | Reversed cymbal swell (0.6 s) into the logo |
| 79.2 | 132 | logo | LOGO STING: sub boom + gated snare + low brass-like synth stab; Am9 sustained; the hook played once, slow, by the lead |
| 84.0 | 140 | end_card | Outro: pad + low arp, waves return; Fmaj7 -> Am(add9) |
| 90.0 | 150 | end_card | Final soft synth bell (A5); master fade 90.4-91.2 |

### SFX spotting

| Time (s) | SFX |
|---|---|
| 0.0–14.4 | ocean waves bed (in-game "waves" ambience style), gulls at 1.8 and 6.2 |
| 4.8 | wave crash on the cut |
| 9.3 | soft breeze / palm rustle across the dissolve |
| 13.2 | distant V8 approach (pre-lap) |
| 22.8 | wrench clank (Tito) |
| 25.1 | whoosh (whip pan) |
| 25.4 | police radio chirp (Ramos) |
| 27.5 | whoosh (whip pan) |
| 27.8 | neon buzz (Marisol) |
| 36.0 | car door open/close |
| 37.6 | engine start + idle |
| 40.8 | engine rev |
| 41.4 | exhaust backfire pop |
| 42.0 | exhaust backfire pop x2 |
| 42.6 | big rev into the drop |
| 43.2 | tyre chirp + full-throttle engine |
| 45.6 | close pass-by whoosh with doppler |
| 46.8 | whoosh (whip pan) |
| 49.2–51.0 | long tyre screech (drift) |
| 51.9 | metal clang + glass + sparks (lamp post) |
| 53.0 | engine roar to the ramp; 53.5 slow-motion whoosh pitched down |
| 55.3 | heavy landing thud + suspension creak + sand spray |
| 55.8 | sirens pre-lap, doppler on the pass |
| 58.2 | helicopter rotor thump in, searchlight hum |
| 61.5 | hydrant burst (water jet) + bins clatter |
| 62.4 | EXPLOSION boom on the downbeat + debris rain |
| 64.8–66.6 | submachine-gun bursts on 8th notes, shell casings |
| 67.2 | ricochets / sparks |
| 68.3 | whoosh (whip pan) |
| 68.4 | speedboat engine + splash |
| 70.8 | sirens x4 doppler + wind |
| 73.2 | engine rev approaching, horn blast at 75.2, pass-by at 75.3 |
| 75.6 | slow-motion heartbeat thump, sirens pitched down |
| 76.8 | hard cut to silence |
| 78.6 | reversed cymbal |
| 79.2 | logo impact boom |
| 84.0–91.2 | waves return softly |

Whoosh on every whip pan (25.1, 27.5, 46.8, 68.3). The in-game WebAudio engine can supply the engine/siren/explosion/gun timbres (recorded from a capture pass) or they can be synthesised offline in the same style.

## 6. Text-card & look style guide

**Fonts** (the game's own Google Fonts): display: Anton (punch words, logo wordmark, end card headline); condensed: Barlow Condensed 600/700 (story lines, lower-third names, "PUERTO PALMERA"); text: Barlow 400/600 (roles, subtitle quote, small print).  Load: `https://fonts.googleapis.com/css2?family=Anton&family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;600&display=swap`

**Palette** (from the game's sunset/neon palette and logo): pink `#ff3d8b`, cyan `#2de2e6`, sun `#ffb347`, cream `#fff8e6`, gold `#ffd27a`, orange `#ff7a3d`, sunGradient `#ffe36e` → `#ff9a3d` → `#ff4f6e` → `#c8287a`, wordGradient `#fff8e6` → `#ffd27a` → `#ff7a3d` → `#ff3d8b`, deepPurple `#2a0b3d`, ink `#1c0a2a`, black `#000000`

**Letterbox.** 2.39:1 = 138 px black bars top and bottom at 1920x1080, on 0–43.2 s. letterbox = the story (cold open, city, riser); full 16:9 = play (the drop) and the invitation (logo, end card). Bars snap off on the drop hit (43.2) under a 3-frame white flash.

**Safe area.** all text inside the picture area (inside the bars when letterboxed) and 5 % title-safe margins.

| Style | Spec |
|---|---|
| **story** | font: Barlow Condensed 600; size_px: 62; case: upper; color: #fff8e6; tracking: 0.42em -> 0.18em over 0.9 s (easeOutCubic); glow: 0 0 22px rgba(255,61,139,.45); position: centred, vertical centre at 62 % of frame height; inOut: fade in 0.35 s + rise 12 px; fade out 0.3 s, out ends before the next cut |
| **story_final** | font: Barlow Condensed 700; size_px: 72; case: upper; color: #fff8e6; highlight: "SOL ROJO" filled with wordGradient; position: dead centre on black; inOut: tracking 0.5em -> 0.2em over 1.6 s, fade in 0.4 s, hard cut out at 79.2 |
| **punch** | font: Anton; size_px: 150; case: upper; color: #ffffff; shadow: 6px 6px 0 #ff3d8b, -3px 0 0 rgba(45,226,230,.8) (chromatic split); position: centred; inOut: slam: scale 1.12 -> 1.0 in 4 frames on the beat, hold, hard cut out on the next beat; no fades |
| **lower_third** | name: Barlow Condensed 700, 46 px, upper, #fff8e6, tracking 0.08em; role: Barlow 600 italic, 26 px, #2de2e6; accent: 6 x 70 px #ff3d8b bar left of the text; position: left x=150 px, name baseline 860 px (inside the bottom bar line 942); inOut: bar grows 0.2 s, text clip-reveal left->right 0.35 s easeOutCubic, out fade 0.25 s |
| **subtitle** | font: Barlow 600, 34 px; speakerColor: #ff3d8b; textColor: #ffffff; shadow: 0 2px 0 #000a, 0 0 8px #0008 (the game HUD subtitle look); position: bottom centre, baseline 900 px; inOut: fade 0.2 s |
| **logo** | source: the game logo SVG from hud.js logoSVG() — sunset disc sliced by bands, palm silhouettes, "SOL ROJO" Anton wordmark with gradient; size: 1100 px wide, centred, top at 150 px; build: 79.2: white flash 2 frames, sun disc scales 0.6 -> 1.0 with glow (0.5 s, easeOutBack) / 79.2-80.0: the 7 black bands slice in one by one on 8th notes / 79.5: palms slide in from the sides 40 px / 79.6: wordmark slams in, scale 1.25 -> 1.0, glow pulse; idle: slow sun glow pulse 2.4 s period (one bar) |
| **logo_sub** | font: Barlow Condensed 700; size_px: 54; text: PUERTO PALMERA; color: #fff8e6; tracking: 0.8em -> 0.42em over 1.2 s; glow: 0 0 16px #ff3d8b; position: under the logo |
| **end_main** | font: Anton; size_px: 76; color: #fff8e6; position: centre, 70 % height (logo shrinks to 62 % and moves up 120 px at 84.0-84.8); inOut: fade + rise 0.4 s |
| **end_url** | font: Barlow Condensed 600; size_px: 46; color: #2de2e6; tracking: 0.06em; position: under END1; inOut: type-on 0.6 s |
| **end_small** | font: Barlow 400; size_px: 26; color: rgba(255,255,255,.72); position: under the URL |

**Grade.** Keep the game look; add 3 % film grain, soft vignette (0.25), slight halation on highlights. Golden hour: warm highlights/teal shadows. Night: lift blacks a touch toward #2a0b3d so nothing crushes to pure black (the game nights are dark).

## 7. Capture-rig notes (what the rig must do, with the game hooks found)

- G.autoPause=false; G.setPhase("playing"); G.time.daySpeed=0
- hide HUD: #hud {display:none}
- hide mission markers (yellow cylinders) and shell collectibles but keep G.missions.boat (it lives in the same fx.root group)
- G.player.invuln large during action shots; police.clear(true) between shots
- camera: call G.cameraRig.setCinematic(pos, look, fov, true) EVERY frame (snap=true bypasses the rig smoothing) and set G.cameraRig.fov directly
- set G.settings.quality "high"; render at the final resolution or 1280x720 then upscale (SwiftShader ~0.5-3 s/frame)
- persistent:true on every scripted vehicle/ped; remove them after the shot
- Vehicles: `G.vehicles.spawn(type,x,z,heading,{color,persistent:true,driver,aiMode})`; steer with `G.vehicles.driveToward(v,x,z,dt,{aggressive,maxSpeed})` each frame (aggressive turns engage the handbrake → drift), or drive the player car with injected input; `v.sirenOn=true`; `G.vehicles.explode(v)`; `G.vehicles._backfire(v)` (exhaust pop); `G.vehicles.remove(v)`. Types: compact, sedan, sports, muscle, taxi, van, police, truck, suv (`isPolice` → *Unidad Especial*), bike.
- Peds: `G.npcs.spawnPed(x,z,{kind:"ped"|"gang",look,persistent:true,idle:"hang",state:"idle",heading,weapon,hostile})`, `G.npcs.remove(p)`, `G.npcs.setGangHostile(true)`. Contact looks (Marisol, Tito, Ramos) are copied from missions.js into `shots.json → looks` (missions.js does not export them).
- Combat: `G.combat.give("smg",200)`, `select("smg",true)`, `G.player.setAiming(true)`, `G.combat.fireWeapon(id,origin,dir,shooter)`, `G.combat.fireAt(origin,target,id,shooter)`, `G.combat.explosion(pos,r,dmg)`.
- Police: `G.police.setWanted(n)`; helicopter `G.police._spawnHeli(pos)` / `G.police.heli` (its own update steers it every frame — pin it after the police update).
- Boat: `G.missions.boat` (hidden Group, the finale *lancha*), wake with `G.missions.burst.emit(...)`.
- Slow motion: `G.time.scale` (0.3–0.5). Breakable props (lamp, palm, bench, bin, hydrant with water jet…) break when hit above their `minSpeed` (lamp 6 m/s, bin 3.5 m/s, hydrant 4.5 m/s).
- No weather system exists (always clear): all "weather" is time of day + grade.

## 8. Risk register & fallbacks

| Shot | Risk | Why | Fallback |
|---|---|---|---|
| `s09_tiburones_puerto` | medium | gang spawn verified at this spot, but they idle/turn on their own | use the verified empty port shot: camera [490,10,-380] -> look [440,20,-480], fov 48, hour 19.3 (cranes against the sunset, ref/b_port_sunset.jpg) |
| `s16_derrape_cruce` | medium | drift timing depends on physics | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s17_farola` | medium | needs a precise kerb hit | bench/bin smash on Libertad: the bins/benches props also break (bin minSpeed 3.5 m/s) |
| `s18_rampa_salto` | medium | speed/heading at the lip must be right; umbrellas have no colliders (car may pass through one) | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s19_aterrizaje` | medium | depends on s18 | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s20_policia_cañon` | medium | police AI may bunch up / ram | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s21_helicoptero` | high / optional | heli body not framed in scouting (cone renders fine) | verified cone-only look-up: camera [-6,1.2,-40] look [4,30,-10] fov 55 hour 20.8 with wanted 5 (ref/g_heli_night.jpg) + rotor SFX |
| `s22_hidrante` | medium | precise kerb hit | bin/bench smash |
| `s24_tiroteo` | medium | scripted firing + hostile AI | drive-by: hero car on Libertad, Nico firing out of the window at a pursuing car (in-car fire supported) |
| `s25_contraplano` | medium | same take as s24 | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s26_lancha` | low / optional | optional prop shot | s02-style pier at sunset hour 19.0 with a slow push |
| `s27_costa_noche` | medium | pack driving | cut it and extend the neighbour shot by its duration (keep the cut on the beat) |
| `s29_nico_primer_plano` | medium / optional | close-up face lighting untested at night | freeze the last frame of s28 and push in 4 % |

## 9. What was verified

- World data dumped from the running game (`G.world`): places, ramps, pier, lamp/hydrant positions, tallest towers, road widths, lanes, district names. All coordinates above come from that dump or from the code constants (BOULEVARD_X=385, promenade 394–402, shore 470, pier 455–585 × 90–102, cranes x=452, ship (512,−500)).
- 45 low-res in-engine reference frames rendered (SwiftShader, 640x360) for the locations, hours and characters; the best of them are in `trailer/ref/`. Verified visually: dawn sea and pier, empty boulevard, golden skyline, Nico on the promenade, Tito at TALLER BRAVA, Ramos at Comisaría Central, Marisol at Cine Coral, the gang at the port gate, safehouse, downtown canyon, neon Avenida Libertad at blue hour, chase-cam framing, crane view of the (385,0) junction, beach ramp sky frame, explosion at (255,3), port cranes at sunset, speedboat, offshore skyline after sunset (logo plate).
- Tools: `trailer/tools/scout.mjs` (one headless SwiftShader browser, read-only; `node trailer/tools/scout.mjs --dump world.json` or `--shots spots.json --out DIR` where each spot is `{id,hour,cam,look,fov,player,hidePlayer,car,js,wait}`) and `trailer/tools/storyboard_md.py` (regenerates this file from shots.json).
- Not verified in motion (needs the capture rig): drift, lamp/hydrant smash, ramp flight, police pack, helicopter body framing, scripted shootout.


## Polish pass (after the critic review, 6.5/10)

Not generated by `tools/storyboard_md.py` (re-append after regenerating).

- **Cold-open hook** (`shots.json` → `coldOpenFlash`): 0.0–1.2 is a flash-forward of the drop, made of four 0.3 s inserts that reuse captured frames: s18 jump f31–39, s16 drift f51–59, s20 chase f25–33 and s23 explosion f1–9. Each cut gets a 2-frame white flash. The soundtrack is `audio/trailer_mix_final.wav` (built by `tools/make_final_audio.sh`): it lays the first 1.2 s of the drop (43.2–44.4) at 0.0 at −1 dB, then cuts to the dawn ambience. s01 now fades from black over 1.2–2.4, and T1 moved from 10.2–13.8 to 2.0–4.6.
- **Rig** (`rig.js` `_hideClutter`): combat pickups (cubes, beams and rings) are hidden before every render.
- **`shot_scripts.js`**
  - New helpers `keyLight` (rig-side practical light), `tyreSmoke` and `hideGeomNear`. `hideGeomNear` drops the triangles of one prop from a merged world mesh, in page memory only.
  - s07: removes a 0.6 m blue sign box at (−128, 3.5, −93.9), the critic's "floating cube".
  - s21: removes the RADIO OLA ad panel at (−10, 1.5, −105.5).
- **s06**: lower camera tilted up, so the TALLER BRAVA sign sits inside the 2.39 frame. A warm key light and a cool fill light are on Tito.
- **s08**: waist-up push-in (fov 36 → 31), Marisol turned to the lens, pink-white key light plus a cyan rim.
- **s09**: low-angle push-in (fov 32 → 27) on a tight wedge of four Tiburones with all guns out. Warm backlight and violet fill.
- **s16**: the camera is now scripted: a crane from the promenade side (404,8,9) → (402.5,6.2,2.5) tracking the car, fov 32 → 27. The rig adds tyre smoke.
- **s20**: an overhead white light rides with the hero so the red reads, and each cruiser gets alternating red/blue strobe lights. P2 moved to the upper third.
- **Titles**: T1 and T5 have a soft dark scrim behind them. The Q1 speaker label now reads "Marisol:".
- **`edit.mjs`**: per-shot curves lift exposure on s06, s07, s08 and s09, and `--audio` defaults to `output.audioFile`.
