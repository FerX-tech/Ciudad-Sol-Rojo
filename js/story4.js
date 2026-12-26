// SOL ROJO, Puerto Palmera. G.story4: Cayo Faro. The lighthouse (its turning beam) and the last chapter of Telmo's story, three jobs
// after Act 3. Same toolbox as story3.js. Story order is a save format: append only.
// The first shots of the opening (intro.js, 'puente') are a glimpse of job 24: the night run across the bridge.
import * as THREE from 'three';
import { clamp, damp } from './util.js';
import { CAYO } from './layout.js';

const hyp = Math.hypot, HP = Math.PI / 2, L = CAYO.light;
const HOME = { x: L.x - 10, z: L.z + 12 };              // the keeper waits here, by the door of the tower

// ------------------------------------------------------------------------------------------------ 23 · El faro apagado
function apagado(M, run) {
  const G = M.G, S = G.story4, W = G.world; let stage = '', t = 0, car = null, lamp = 1, hp = 0, foes = [], fix = 0, n = 0; const go = (s) => { stage = run.stage = s; t = 0; };
  const wave = () => { for (const [x, z, w] of [[-24, 26, 'pistol'], [-30, 14, 'pistol'], [-10, 34, 'smg'], [-34, 30, null], [-20, 38, 'pistol']]) { const p = M._spawnPed(L.x + x, L.z + z, { kind: 'gang', weapon: w, health: 85 }); if (p) { p.arrowY = 2.5; M._hostile(p); foes.push(p); } } };
  return {
    intro: [['Celso', 'Cuarenta y un años encendiendo esto, y se me funde hoy.'], ['Telmo', '¿Hoy qué pasa?'], ['Celso', 'Que a las once entra el ferry con doscientas personas y una niebla que no se ve ni la culpa.'], ['Telmo', '¿Dónde venden bombillas de dos metros?'], ['Celso', 'Tito guarda una. Se la cambié por una moto en el noventa y ocho. Tráela con cariño: es de cristal, como yo.']],
    start() { S.dark = true; const s = run.from?.data.s || 0; M._fadeTo(() => { G.interiors?.forceExit?.(); const g = W.places.garage; if (s) { G.player.teleport(L.x - 14, 0, L.z + 20, 0); } car = s === 2 ? null : M._spawnVeh('caracola', s ? L.x - 16 : HOME.x - 14, s ? L.z + 24 : HOME.z + 12, -HP, { color: '#2ea39a' }); if (car) { car.fuel = 100; M._board(car); hp = car.health; } void g; go(s === 2 ? 'arregla' : s ? 'subir' : 'tito'); }, { hour: 21.4, title: 'EL FARO APAGADO', sub: 'Una bombilla, un puente y muy poca luz' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin' || stage === 'habla') return; S.dark = stage !== 'luz';
      if (stage === 'tito' || stage === 'vuelve') {
        if (!M._vehOk(car)) { M._failStory('La Caracola de Celso ya no es ni caracola'); return; }
        if (!M._playerIn(car)) { M.objective = 'Vuelve a la {Caracola}'; M.target = car.position; return; }
        if (stage === 'tito') { const g = W.places.garage; M.objective = 'Cruza el puente y recoge la lámpara en el {taller de Tito}'; if (M._goal({ x: g.x, z: g.z }, { r: 9 }) && Math.abs(car.speed) < 2.5) { go('habla'); M._scene([['Tito', 'La bombilla del faro. La usaba para asar pollos.'], ['Telmo', '¿Funciona?'], ['Tito', 'El pollo salía moreno. Va en el asiento de atrás con el cinturón puesto. Ni un bache, ¿eh?']], () => { hp = car.health; lamp = 1; M._timerStart(330, 'FERRY', () => M._failStory('El ferry ha entrado a ciegas')); go('vuelve'); }); } return; }
        if (car.health < hp - 1) { lamp -= (hp - car.health) / 260; M._sayOnce('golpe', [['Telmo', 'Tranquila, bonita. Ha sido un beso.']]); } hp = car.health; if (lamp <= 0) { M._failStory('La lámpara es ahora mil lámparas pequeñas'); return; }
        M.objective = `Lleva la lámpara al {faro} sin golpes · Cristal ${M._bar(lamp, 6)}`; if (t > 24) M._sayOnce('cayo', [['Celso', 'Muchacho, hay gente rara en la playa. Traen linternas y ninguna vergüenza.'], ['Telmo', 'Esos quieren el faro apagado, Celso. Cierra la puerta.']]);
        if (M._goal({ x: L.x - 14, z: L.z + 22 }, { r: 9 }) && Math.abs(car.speed) < 3) { M._timerStop(); M._checkpoint('En el faro', { s: 1 }); go('subir'); }
        return;
      }
      if (stage === 'subir') { if (!n) { n = 1; wave(); M._say([['Tiburón', 'El faro se queda a oscuras. Tenemos un barco que no quiere fotos.'], ['Telmo', 'Pues va a salir guapísimo.']]); } const left = foes.filter((p) => p && p.alive && !p.removed).length; M.objective = `Echa a {Los Tiburones} del faro · Quedan ${left}`; M.target = foes.find((p) => p.alive && !p.removed)?.position || L; if (!left) { M._checkpoint('La lámpara', { s: 2 }); go('arregla'); } return; }
      if (stage === 'arregla') {
        const d = hyp(G.player.position.x - HOME.x, G.player.position.z - HOME.z), near = d < 5 && !G.player.vehicle; M.target = HOME; if (!near) { M.objective = 'Ve a la puerta del {faro}'; M._goal(HOME, { r: 3 }); return; }
        const on = G.input?.held?.('interact'); fix = clamp(fix + (on ? dt / 4 : -dt / 6), 0, 1); M.objective = `Mantén {G} para montar la lámpara · ${M._bar(fix)}`; if (on && (S._tick = (S._tick || 0) - dt) < 0) { S._tick = 0.45; G.audio?.play?.('ui', { pitch: 0.6 + fix * 0.7, volume: 0.4 }); }
        if (fix >= 1) { go('luz'); S.dark = false; S.flash = 1; G.audio?.play?.('clunk', { volume: 1, pitch: 0.6 }); G.cameraRig?.shake?.(0.25, 0.4); M._say([['Celso', '¡Mírala! ¡Mírala cómo barre!']]); }
        return;
      }
      if (stage === 'luz') { M.objective = 'Mira cómo entra el {ferry}'; if (t > 5) { go('fin'); if (G.vida?.flags) G.vida.flags.faro = 1; M._passStory(9000, [['Celso', 'Doscientas personas acaban de llegar a casa y ninguna sabrá por qué.'], ['Telmo', 'Usted lo sabe.'], ['Celso', 'Y tú. Con dos basta. Quédate la Caracola: a mí ya no me lleva a ningún sitio que no vea desde aquí.']]); } }
    },
    cleanup() { S.dark = false; M._timerStop?.(); },
  };
}

// ------------------------------------------------------------------------------------------------ 24 · El último puente
function puente(M, run) {
  const G = M.G, S = G.story4, W = G.world; let stage = '', t = 0, car = null, calm = 0; const go = (s) => { stage = run.stage = s; t = 0; }, spot = { x: 846, z: 408 };
  return {
    intro: [['Tito', 'El Centella de tu padre no era de tu padre.'], ['Telmo', 'Mi padre tenía una bicicleta, Tito.'], ['Tito', 'Me explico fatal. El motor. El motor que tu padre y yo diseñamos en una servilleta. Alguien lo ha construido y lo tiene aparcado en Cayo Faro.'], ['Telmo', '¿Alguien?'], ['Tito', 'El abogado de Los Tiburones. Lo vende mañana. Tráemelo entero y sin ruido… o tráemelo.']],
    start() { const s = run.from?.data.s || 0; M._fadeTo(() => { G.interiors?.forceExit?.(); car = M._spawnVeh('centella', spot.x, spot.z, HP, { color: '#e9ecef' }); if (car) { car.fuel = 100; if (s) { M._board(car); G.police.setWanted(3); } else { car.playerUsed = false; car.driver = null; car.missionLock = true; } } go(s ? 'huye' : 'busca'); }, { hour: 0.5, title: 'EL ÚLTIMO PUENTE', sub: 'Cayo Faro, 0:30. El coche está cerrado. Tú no' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin') return; if (!M._vehOk(car)) { M._failStory('El motor de la servilleta ha acabado como la servilleta'); return; }
      if (stage === 'busca') { M.target = car.position; M.objective = hyp(G.player.position.x - car.position.x, G.player.position.z - car.position.z) < 14 ? 'Ábrelo: {F} rompe el cristal, {G} fuerza la cerradura' : 'Ve a Cayo Faro y encuentra el {Centella}'; if (M._playerIn(car)) { const loud = !!car.glassBroken; M._checkpoint('El Centella', { s: 1 }); M._say(loud ? [['Telmo', 'Vale. Discreto, lo que se dice discreto, no.'], ['Central', 'Alarma en Cayo Faro. A todas las unidades: cierren el puente.']] : [['Telmo', 'Ni un arañazo. Mi madre estaría orgullosa y preocupada.'], ['Central', 'Aviso de localizador en Cayo Faro. A todas las unidades: cierren el puente.']]); G.police.setWanted(loud ? 3 : 2); go('huye'); } return; }
      if (!M._playerIn(car)) { M.objective = 'Vuelve al {Centella}'; M.target = car.position; return; }
      if (stage === 'huye') { const p = car.position; if (p.x > 480) { M.objective = 'Cruza el {puente} antes de que lo cierren'; M.target = { x: 385, z: CAYO.bridgeZ }; if (p.x < 640) M._sayOnce('aqui', [['Telmo', 'Y aquí estoy. En mitad del puente, con media ciudad detrás. Marisol dijo que no llamara la atención.']]); if (G.police.wanted === 0 && t < 40) G.police.setWanted(2); } else { M.objective = G.police.wanted ? 'Despista a la {policía}' : 'Lleva el Centella al {taller}'; calm = G.police.wanted ? 0 : calm + dt; if (!G.police.wanted && calm > 1) go('entrega'); } return; }
      if (stage === 'entrega') { if (G.police.wanted) { go('huye'); calm = 0; return; } const g = W.places.garage; M.objective = 'Lleva el Centella al {taller de Tito}'; if (M._goal({ x: g.x, z: g.z }, { r: 8 }) && Math.abs(car.speed) < 3) { const k = car.health / 1000; go('fin'); M._passStory(k > 0.85 ? 14000 : 9000, [['Tito', 'Escucha. No, no digas nada. Escucha.'], ['Telmo', 'No se oye nada.'], ['Tito', '¡Exacto! ¡Funciona! Treinta años y no se oye nada.'], ['Tito', 'Mañana lo registro a nombre de los dos. Varela y Brava. Por orden de quién dibujaba peor.']]); } }
    },
    cleanup() { void S; },
  };
}

// ------------------------------------------------------------------------------------------------ 25 · El otro lado
function solrojo(M, run) {
  const G = M.G, S = G.story4; let stage = '', t = 0, asked = false, mari = null; const go = (s) => { stage = run.stage = s; t = 0; }, F = G.vida?.flags || {};
  return {
    intro: [['Marisol', 'Llevo toda la vida en esta ciudad y nunca he visto amanecer desde el otro lado.'], ['Telmo', 'Yo tampoco. Siempre me pillaba corriendo.'], ['Marisol', 'Celso nos deja subir la nevera. Te espero en el faro. Y Telmo: esta vez, sin sirenas.']],
    start() { M._fadeTo(() => { G.interiors?.forceExit?.(); mari = M._spawnPed(HOME.x + 1, HOME.z + 3, { arch: 'business', look: M.contactLook('marisol'), health: 400, idle: 'stand', heading: 1.2 }); go('ve'); }, { hour: 5.1, title: 'EL OTRO LADO', sub: 'Cayo Faro, antes de que salga' }); },
    update(dt) {
      t += dt; if (!stage || stage === 'fin' || stage === 'habla') return;
      if (stage === 've') { G.time.hour = Math.min(G.time.hour, 5.85); M.objective = 'Reúnete con {Marisol} en el faro'; if (M._goal({ x: HOME.x, z: HOME.z + 1 }, { r: 5 })) { if (G.player.vehicle) { M.objective = 'Baja del coche'; return; } go('habla'); M._scene([['Marisol', 'Has venido. Y despacio.'], ['Telmo', 'He parado en todos los semáforos. Es agotador.'], ['Marisol', F.lonja === 'quiroga' ? 'Quiroga me ha escrito. «Dígale a Varela que el puerto está limpio». Y una coma mal puesta.' : 'Gordo Ruiz te ha mandado un atún. Entero. Está en mi bañera.'], ['Telmo', F.faro ? 'Celso dice que anoche entraron tres barcos sin rozar una piedra.' : 'Esto está muy tranquilo.'], ['Marisol', 'Cuando volviste te dije que no llamaras la atención.'], ['Telmo', 'Se me olvidó el primer día.'], ['Marisol', 'Menos mal.']], () => go('sol')); } }
      else if (stage === 'sol') { G.time.hour = damp(G.time.hour, 6.75, 0.5, dt); M.objective = 'Mira salir el {sol}'; if (t > 7 && !asked) { asked = true; M._ask({ who: 'Marisol', text: '«¿Y ahora qué, Varela?»', options: [{ id: 'taller', label: 'Un taller. Varela y Brava. Coches que no hacen ruido.' }, { id: 'mar', label: 'Un barco pequeño. Merluzas, pero de una en una.' }, { id: 'nada', label: 'Ahora, desayunar.' }], onPick: (o) => { const id = o?.id || o; F.epilogo = id; go('fin'); M._passStory(20000, [...({ taller: [['Marisol', 'Le tendrás que poner un motor a Tito para que descanse.']], mar: [['Marisol', 'Veinte meses quejándote del pescado…'], ['Telmo', 'Me quejaba del frío.']], nada: [['Marisol', 'Por fin una idea sensata en esta ciudad.']] })[id], ['Telmo', 'Mira. Ya sale.'], ['Marisol', 'Rojo. Como siempre.'], ['Telmo', 'No. Como siempre, no.']]); } }); } }
    },
    cleanup() { M._askClose?.(); if (mari && !mari.removed) M._drop?.(mari); void S; },
  };
}

export class Story4 {
  constructor(G) { this.G = G; this.dark = false; this.a = 0; this.k = 0; this.flash = 0; }
  init() {
    const G = this.G, M = G.missions, N = G.npcs;
    try { this._beam(); } catch (e) { console.warn('[story4 beam]', e); }
    G.events.on('missions:spray', (e) => { if (e?.v) e.v.hot = 0; }); // new paint, new life
    if (!M?.addStory || !G.world.lightTop) return;
    M.addGiver('celso', { x: HOME.x, z: HOME.z, heading: 0.3 }, { name: 'Celso, el farero', speaker: 'Celso', idle: 'stand', look: () => N.makeLook('elder', { female: false, skin: '#b9825c', hair: '#efece4', beard: true, hat: 'cap', hatCol: '#1f3552', shirt: '#e8443a', longSleeve: true, pants: '#2f3a4a', bag: false }) });
    M.addStory({ id: 'apagado', title: 'El faro apagado', giver: 'celso', reward: 9000 }, apagado);
    M.addStory({ id: 'puente', title: 'El último puente', giver: 'tito', reward: 14000 }, puente);
    M.addStory({ id: 'solrojo', title: 'El otro lado', giver: 'marisol', reward: 20000 }, solrojo);
  }
  // two cones of light that turn over the bay, and the disc that dazzles when one points at the lens
  _beam() {
    const G = this.G, T = G.world.lightTop; if (!T) return; const g = this.beam = new THREE.Group(); g.position.set(T.x, T.y, T.z); g.rotation.order = 'YXZ';
    const geo = new THREE.CylinderGeometry(9, 0.7, 210, 18, 1, true); geo.translate(0, 105, 0); geo.rotateX(HP);
    this.bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 0 } },
      vertexShader: 'varying float vZ; varying vec3 vN, vV; void main(){ vZ = position.z / 210.0; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float vZ; varying vec3 vN, vV; uniform float uK; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(vec3(1.0, 0.93, 0.72) * uK * e * pow(1.0 - vZ, 1.7) * 0.75, 1.0); }' });
    for (const r of [0, Math.PI]) { const m = new THREE.Mesh(geo, this.bm); m.rotation.y = r; m.frustumCulled = false; m.renderOrder = 5; g.add(m); }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#fff0c0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,240,200,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() }));
    g.add(this.glow); G.scene.add(g); g.visible = false;
  }
  update(dt) {
    const G = this.G, g = this.beam; if (!g) return; const night = G.world.nightFactor || 0, want = this.dark || G.world.space ? 0 : night; this.k = damp(this.k, want, this.flash ? 1.2 : 4, dt); this.flash = Math.max(0, this.flash - dt * 0.2); g.visible = this.k > 0.02; if (!g.visible) return;
    this.a += dt * 0.55; g.rotation.y = this.a; this.bm.uniforms.uK.value = this.k * (1 + 1.6 * this.flash); const c = G.camera.position, h = Math.atan2(c.x - g.position.x, c.z - g.position.z), f = Math.pow(Math.abs(Math.cos(h - this.a)), 60); this.glow.scale.setScalar(5 + 26 * f + 10 * this.flash); this.glow.material.opacity = this.k * (0.5 + 0.5 * f);
  }
  serialize() { return {}; }
  deserialize() { this.dark = false; }
}
