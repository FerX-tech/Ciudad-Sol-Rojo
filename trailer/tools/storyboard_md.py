# Regenerates trailer/STORYBOARD.md from trailer/shots.json (shots.json is the source of truth).
# Usage: python3 trailer/tools/storyboard_md.py [path/to/shots.json]
import json
d=json.load(open(__import__('sys').argv[1] if len(__import__('sys').argv)>1 else '/home/user/sol-rojo/trailer/shots.json'))
T={t['id']:t for t in d['text']}
def esc(x): return str(x).replace('|','\\|')
def short(n):
    h=n.split(' (')[0]
    return n if h.endswith(' at') else h
def fmt(v): return '—' if v is None else str(v)
def xyz(a): return '(' + ', '.join(f'{x:g}' for x in a) + ')'
L=[]
A=L.append
A('# SOL ROJO — Puerto Palmera · Storyboard del tráiler (in-engine)')
A('')
A('> **Resumen (ES).** Tráiler de 91,2 s a 100 BPM (38 compases), hecho solo con imágenes reales del motor del juego. '
  'Amanecer vacío y silencioso → la ciudad y sus personajes a la hora dorada → subida → *drop* con montaje al ritmo '
  '(playa al atardecer, neón, derrape, salto, persecución, helicóptero, explosión, tiroteo, lancha) → silencio con una última frase → '
  'logo SOL ROJO / PUERTO PALMERA → «Juega gratis en tu navegador» + ferx-tech.github.io/Ciudad-Sol-Rojo. Todo el texto en pantalla está en español y es original.')
A('')
A('Machine-readable twin: `trailer/shots.json` (same data: shots, camera keys, text overlays, music cues, SFX, style). '
  'Reference frames: `trailer/ref/*.jpg` (real SwiftShader captures from the scouting runs, 640x360) and `trailer/ref/contact_sheet.jpg`.')
A('')
A('## 1. Concept')
A('')
A('**Logline on screen:** a getaway driver comes home after five years to a city that burns under a red sun — where everybody owes somebody, and tonight the debts get collected.')
A('')
A('- **Arc of the light:** the trailer is a single day. Dawn (empty, quiet, hopeful) → golden hour (the city, the people) → blue hour/neon (the night belongs to the chase) → the city glowing after sunset (logo). The hour advances shot by shot through section 2 (18.85 → 20.2) so the city literally "lights up" as the music builds.')
A('- **Two frames:** letterbox 2.39:1 = story; full 16:9 = play. The bars snap away on the drop hit.')
A('- **Hero car:** the red *Relámpago GT* (the same car Tito asks for in mission 2) is the visual thread of the whole drop.')
A('- **Characters:** Nico (walk, close-ups), Tito, Inspector Ramos, Marisol — each gets one bar and a lower third; Los Tiburones are the threat.')
A('- **Originality:** no shots, wording, music or logo borrowed from any existing trailer. The logo is the game\'s own SVG. Music is an original synthwave/dembow piece.')
A('')
A('## 2. Beat grid')
A('')
tp=d['tempo']
A(f"Tempo **{tp['bpm']} BPM**, 4/4, beat = {tp['beatSec']} s (18 frames @30 fps), bar = {tp['barSec']} s (72 frames). **{tp['bars']} bars = {tp['beats']} beats = {tp['totalSec']} s** (2736 frames). Key: {tp['key']}. Every cut lands on a beat.")
A('')
A('| Section | Time (s) | Bars | Beats | Music | Picture |')
A('|---|---|---|---|---|---|')
pics={'cold_open':'dawn, empty city, 1 line, letterbox','city':'golden hour → dusk, characters, story lines, letterbox','riser':'blue hour canyon, engine, cut to black 42.6','drop':'full 16:9 montage cut on beats','silence':'black + last line','logo':'skyline after sunset + logo','end_card':'end card, fade out'}
for s in d['sections']:
    A(f"| **{s['id']}** | {s['start']:.1f} – {s['end']:.1f} | {s['bars']} | {s['beats'][0]}–{s['beats'][1]} | {s['music']} | {pics[s['id']]} |")
A('')
A('```')
A('bar: 1    5    9    13   17   21   25   29   33   37  38')
A('     |....|....|....|....|....|....|....|....|....|....|')
A('     [COLD OPEN ][  CITY & CHARACTERS ][RS][        DROP         ][S][LOGO][END]')
A('     0s        14.4s                 38.4 43.2                  76.8 79.2 84  91.2')
A('                                        ^riser  ^DROP            ^silence ^logo sting')
A('```')
A('')
A('## 3. Shot list (32 shots)')
A('')
A('| # | Shot | Time (s) | Beats | Dur | Hour | Place | Camera | Text | Risk |')
A('|---|---|---|---|---|---|---|---|---|---|')
for i,s in enumerate(d['shots'],1):
    txt=', '.join(s['text']) or ''
    A(f"| {i} | `{s['id']}` | {s['start']:.1f}–{s['end']:.1f} | {s['beatStart']:g}–{s['beatEnd']:g} | {s['duration']:.1f} | {fmt(s['hour'])} | {short(s['location']['name'])} | {s['camera']['type']} | {txt} | {s['risk']}{' (opt)' if s['optional'] else ''} |")
for g in d['gaps']:
    A(f"| – | GAP | {g['start']:.1f}–{g['end']:.1f} | {g['beats'][0]}–{g['beats'][1]} | 0.6 | – | – | black | – | – |")
A('')
A('### Shot details')
A('')
A('Camera keys are `t` (seconds from shot start) → `pos` / `lookAt` / `fov`. Interpolate with the given ease (Catmull-Rom for 3+ keys). Coordinates were checked against `G.world` data and, where a reference frame is listed, rendered in-engine.')
A('')
for i,s in enumerate(d['shots'],1):
    A(f"#### {i}. `{s['id']}` — {s['start']:.1f}–{s['end']:.1f} s (beats {s['beatStart']:g}–{s['beatEnd']:g}, bars {s['bars']}, {s['duration']:.1f} s){'  · OPTIONAL' if s['optional'] else ''}")
    A('')
    loc=s['location']
    A(f"- **Section / hour:** {s['section']} · {('hour ' + str(s['hour'])) if s['hour'] is not None else 'n/a'} · {'letterbox 2.39:1' if s['letterbox'] else 'full 16:9'}")
    A(f"- **Location:** {loc['name']}" + (f" — {loc['district']}" if loc.get('district') else '') + (f" · centre {xyz(loc['center'])}" if loc.get('center') else '') + (f" · {loc['note']}" if loc.get('note') else ''))
    c=s['camera']
    if c['keys']:
        ks='; '.join(f"t={k['t']:g}: pos {xyz(k['pos'])} → look {xyz(k['look'])} fov {k['fov']:g}" for k in c['keys'])
        extra=[]
        if c.get('ease'): extra.append('ease '+c['ease'])
        if c.get('shake'): extra.append(f"handheld shake {c['shake']}")
        if c.get('target'): extra.append(f"chase target {c['target']} offset back {c['offset']['back']} up {c['offset']['up']}, look-ahead {c['lookAhead']} m (keys show the expected path)")
        A(f"- **Camera ({c['type']}):** {ks}" + (f" · {', '.join(extra)}" if extra else '') + (f". {c['note']}" if c.get('note') else ''))
    sub=s['subject']
    A(f"- **Subject:** {sub['what']}")
    if sub.get('player'): A(f"  - player: {sub['player']}")
    for v in sub.get('vehicles',[]) if isinstance(sub.get('vehicles'),list) else []:
        desc=', '.join(f"{k}={(round(v[k],4) if isinstance(v[k],float) else v[k])}" for k in v if k not in ('id',))
        A(f"  - vehicle: {desc}")
    if isinstance(sub.get('vehicles'),str): A(f"  - vehicles: {sub['vehicles']}")
    for n in sub.get('npcs',[]):
        A(f"  - npc: {n.get('role')} kind={n['kind']} at ({n['x']:g}, {n['z']:g}) heading {n['heading']:.2f}" + (f" weapon={n['weapon']}" if n.get('weapon') else '') + (' hostile' if n.get('hostile') else '') + (" (look object in shots.json → looks)" if n.get('look') else ''))
    if sub.get('wanted') is not None: A(f"  - wanted level: {sub['wanted']}")
    if sub.get('heli'): A(f"  - helicopter: pin {xyz(sub['heli']['pin'])}, spotlight on {sub['heli']['spotTarget']}")
    if sub.get('boat'): A(f"  - boat: {sub['boat']['object']} from {xyz(sub['boat']['start'])}, {sub['boat']['motion']}; wake {sub['boat']['wake']}")
    if s['action']: A('- **Scripted action / rig:** ' + ' · '.join(s['action']))
    A(f"- **Look:** {s['look']}")
    A(f"- **Transition:** in = {s['transitionIn']} · out = {s['transitionOut']}")
    for tid in s['text']:
        t=T[tid]
        if t['style']=='lower_third': A(f"- **Text {tid}** ({t['start']}–{t['end']} s, lower third): **{t['name']}** / *{t['role']}*")
        elif t['style']=='subtitle': A(f"- **Text {tid}** ({t['start']}–{t['end']} s, subtitle): **{t['speaker']}:** «{t['text']}»")
        else: A(f"- **Text {tid}** ({t['start']}–{t['end']} s, {t['style']}): **{t['text']}**")
    if s['fallback']: A(f"- **Fallback:** {s['fallback']}")
    if s['ref']: A('- **Reference:** ' + ', '.join(f"`trailer/{r}`" for r in s['ref']))
    A('')
A('## 4. On-screen text (all Spanish, all original)')
A('')
A('| Id | Time (s) | Style | Text |')
A('|---|---|---|---|')
for t in d['text']:
    if t['style']=='lower_third': txt=f"{t['name']} — *{t['role']}*"
    elif t['style']=='subtitle': txt=f"{t['speaker']}: «{t['text']}»"
    else: txt=t['text']
    A(f"| {t['id']} | {t['start']}–{t['end']} | {t['style']} | {esc(txt)} |")
A('')
A('Reading of the story lines in order: *Aquí el sol no sale. Se enciende.* → *Cinco años fuera.* → *La ciudad no te ha olvidado.* → (Nico, Tito, Ramos, Marisol) → *Tampoco tus deudas.* → «Demuéstrame que sigues siendo el mejor.» → *Esta noche, se cobra.* → **PISA FONDO. / NO MIRES ATRÁS. / QUE NO TE SIGAN.** → *Bajo el sol rojo, todo se paga.* → **SOL ROJO · PUERTO PALMERA** → *Juega gratis en tu navegador*.')
A('')
A('## 5. Music cue sheet')
A('')
m=d['music']
A(f"**Concept.** {m['concept']}")
A('')
A(f"**Harmony.** {m['chords']}  ")
A(f"**Hook.** {m['hook']}  ")
A(f"**Key moments.** drop **{m['dropAt']} s** · silence **{m['silenceAt'][0]}–{m['silenceAt'][1]} s** · logo sting **{m['logoStingAt']} s**  ")
A(f"**Mix.** {m['mix']['loudness']}; {m['mix']['stereo']}; {m['mix']['dynamics']}.")
A('')
A('| Time (s) | Beat | Section | Cue |')
A('|---|---|---|---|')
for c in m['cues']:
    A(f"| {c['t']:.1f} | {c['t']/0.6:g} | {c['section']} | {esc(c['cue'])} |")
A('')
A('### SFX spotting')
A('')
A('| Time (s) | SFX |')
A('|---|---|')
for x in d['sfx']:
    A(f"| {x['t']:.1f}{('–'+format(x['until'],'.1f')) if x.get('until') else ''} | {esc(x['sfx'])} |")
A('')
A('Whoosh on every whip pan (25.1, 27.5, 46.8, 68.3). The in-game WebAudio engine can supply the engine/siren/explosion/gun timbres (recorded from a capture pass) or they can be synthesised offline in the same style.')
A('')
A('## 6. Text-card & look style guide')
A('')
st=d['style']
A('**Fonts** (the game\'s own Google Fonts): ' + '; '.join(f"{k}: {v}" for k,v in st['fonts'].items() if k!='load') + f".  Load: `{st['fonts']['load']}`")
A('')
A('**Palette** (from the game\'s sunset/neon palette and logo): ' + ', '.join(f"{k} `{v}`" if isinstance(v,str) else f"{k} " + ' → '.join(f'`{c}`' for c in v) for k,v in st['palette'].items()))
A('')
lb=st['letterbox']
A(f"**Letterbox.** {lb['ratio']} = {lb['bars_px']} px black bars top and bottom at 1920x1080, on 0–43.2 s. {lb['rule']}")
A('')
A(f"**Safe area.** {st['safeArea']}.")
A('')
A('| Style | Spec |')
A('|---|---|')
for k,v in st['styles'].items():
    spec='; '.join(f"{a}: {b if not isinstance(b,list) else ' / '.join(b)}" for a,b in v.items())
    A(f"| **{k}** | {esc(spec)} |")
A('')
A(f"**Grade.** {st['grade']}")
A('')
A('## 7. Capture-rig notes (what the rig must do, with the game hooks found)')
A('')
for g in d['globalSetup']: A(f"- {g}")
A('- Vehicles: `G.vehicles.spawn(type,x,z,heading,{color,persistent:true,driver,aiMode})`; steer with `G.vehicles.driveToward(v,x,z,dt,{aggressive,maxSpeed})` each frame (aggressive turns engage the handbrake → drift), or drive the player car with injected input; `v.sirenOn=true`; `G.vehicles.explode(v)`; `G.vehicles._backfire(v)` (exhaust pop); `G.vehicles.remove(v)`. Types: compact, sedan, sports, muscle, taxi, van, police, truck, suv (`isPolice` → *Unidad Especial*), bike.')
A('- Peds: `G.npcs.spawnPed(x,z,{kind:"ped"|"gang",look,persistent:true,idle:"hang",state:"idle",heading,weapon,hostile})`, `G.npcs.remove(p)`, `G.npcs.setGangHostile(true)`. Contact looks (Marisol, Tito, Ramos) are copied from missions.js into `shots.json → looks` (missions.js does not export them).')
A('- Combat: `G.combat.give("smg",200)`, `select("smg",true)`, `G.player.setAiming(true)`, `G.combat.fireWeapon(id,origin,dir,shooter)`, `G.combat.fireAt(origin,target,id,shooter)`, `G.combat.explosion(pos,r,dmg)`.')
A('- Police: `G.police.setWanted(n)`; helicopter `G.police._spawnHeli(pos)` / `G.police.heli` (its own update steers it every frame — pin it after the police update).')
A('- Boat: `G.missions.boat` (hidden Group, the finale *lancha*), wake with `G.missions.burst.emit(...)`.')
A('- Slow motion: `G.time.scale` (0.3–0.5). Breakable props (lamp, palm, bench, bin, hydrant with water jet…) break when hit above their `minSpeed` (lamp 6 m/s, bin 3.5 m/s, hydrant 4.5 m/s).')
A('- No weather system exists (always clear): all "weather" is time of day + grade.')
A('')
A('## 8. Risk register & fallbacks')
A('')
A('| Shot | Risk | Why | Fallback |')
A('|---|---|---|---|')
why={'s09_tiburones_puerto':'gang spawn verified at this spot, but they idle/turn on their own','s16_derrape_cruce':'drift timing depends on physics','s17_farola':'needs a precise kerb hit','s18_rampa_salto':'speed/heading at the lip must be right; umbrellas have no colliders (car may pass through one)','s19_aterrizaje':'depends on s18','s20_policia_cañon':'police AI may bunch up / ram','s21_helicoptero':'heli body not framed in scouting (cone renders fine)','s22_hidrante':'precise kerb hit','s24_tiroteo':'scripted firing + hostile AI','s25_contraplano':'same take as s24','s27_costa_noche':'pack driving','s29_nico_primer_plano':'close-up face lighting untested at night'}
for s in d['shots']:
    if s['risk']!='low' or s['optional']:
        A(f"| `{s['id']}` | {s['risk']}{' / optional' if s['optional'] else ''} | {why.get(s['id'],'optional prop shot')} | {s['fallback'] or 'cut it and extend the neighbour shot by its duration (keep the cut on the beat)'} |")
A('')
A('## 9. What was verified')
A('')
A('- World data dumped from the running game (`G.world`): places, ramps, pier, lamp/hydrant positions, tallest towers, road widths, lanes, district names. All coordinates above come from that dump or from the code constants (BOULEVARD_X=385, promenade 394–402, shore 470, pier 455–585 × 90–102, cranes x=452, ship (512,−500)).')
A('- 45 low-res in-engine reference frames rendered (SwiftShader, 640x360) for the locations, hours and characters; the best of them are in `trailer/ref/`. Verified visually: dawn sea and pier, empty boulevard, golden skyline, Nico on the promenade, Tito at TALLER BRAVA, Ramos at Comisaría Central, Marisol at Cine Coral, the gang at the port gate, safehouse, downtown canyon, neon Avenida Libertad at blue hour, chase-cam framing, crane view of the (385,0) junction, beach ramp sky frame, explosion at (255,3), port cranes at sunset, speedboat, offshore skyline after sunset (logo plate).')
A('- Tools: `trailer/tools/scout.mjs` (one headless SwiftShader browser, read-only; `node trailer/tools/scout.mjs --dump world.json` or `--shots spots.json --out DIR` where each spot is `{id,hour,cam,look,fov,player,hidePlayer,car,js,wait}`) and `trailer/tools/storyboard_md.py` (regenerates this file from shots.json).')
A('- Not verified in motion (needs the capture rig): drift, lamp/hydrant smash, ramp flight, police pack, helicopter body framing, scripted shootout.')
A('')
open('/home/user/sol-rojo/trailer/STORYBOARD.md','w').write('\n'.join(L)+'\n')
print(len(L))
