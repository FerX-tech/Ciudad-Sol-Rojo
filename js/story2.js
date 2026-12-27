// SOL ROJO — Puerto Palmera. G.story2: "De oído" for Act I, Act II "Par máximo" (up to the power bench), the first half of Act III and
// the optional jobs. The cast and what it is about: DESIGN-V4.md, 10 and 11. The island, the night of the fire and the end: story4.js.
// Holds no engine code: it registers missions with G.missions, which runs, pays, fails, retries and saves them. The toolbox they
// use (checkpoints, fades, scenes, questions, air rings, runners) is documented in missions.js, "toolbox for the missions".
//
// A mission is a function (M, run) -> { intro, start, update(dt), cleanup }:
//   start()    looks at run.from (null, or the checkpoint { name, data } a retry goes on from) and puts Gael in his place
//   update()   reads `stage`; every stage writes M.objective and calls M._goal(place) for the marker and the radar
//   cleanup()  undoes what the toolbox does not know: club.reset(), unlocked doors, venues. It runs on success, failure and abort
// The order of the campaign lives in missions.js (CAMPAIGN): here a job only gives its id. Never register anything after init().
import * as THREE from 'three';
import { AIRPORT, CAYO } from './layout.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, canvasTexture, formatMoney, TAU } from './util.js';
import { buildEngine, animateEngine } from './engines.js';

const hyp = Math.hypot, PI = Math.PI, HP = Math.PI / 2;
const CROMO = '#c3ccd6';                                                       // what the Cromados wear and drive
const pick = (a) => a[(Math.random() * a.length) | 0];

// ------------------------------------------------------------------------------------------------ cast
// The cast comes from npcs.castLook / missions.contactLook; these are the people nobody else needs, and a spare for each of the others
const LOOKS = {
  sabotaje: (N) => N.makeLook('worker', { female: false, scale: 0.97, gT: 0.94, gH: 0.98, skin: '#e0b48c', hair: '#2e1c12', hairStyle: 'S', shirt: '#f2c230', print: 'hivis', pants: '#3d3a35', shoe: '#5a3a22', hat: 'hardhat', hatCol: '#ffffff', glasses: true, bag: false, faceId: 'mTired' }),
  haddad: (N) => N.makeLook('business', { female: true, scale: 0.96, gT: 1.0, gH: 1.02, skin: '#b07a54', hair: '#1c1512', hairStyle: 'B', shirt: '#e9f3f2', pants: '#e9f3f2', print: 'plain', longSleeve: false, shoe: '#ffffff', hat: null, glasses: false, bag: false, dress: false }),
  marisol: (N) => N.makeLook('worker', { female: true, scale: 0.97, gT: 0.92, skin: '#b9825a', hair: '#14100e', hairStyle: 'B', shirt: '#c8322b', print: 'plain', pants: '#c8322b', shoe: '#2b2320', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  tito: (N) => N.makeLook('worker', { female: true, scale: 0.98, gT: 1.08, gH: 1.06, skin: '#c99a78', hair: '#b9b5ae', hairStyle: 'L', shirt: '#2f4a7a', print: 'plain', longSleeve: true, pants: '#2f4a7a', shoe: '#3b2416', hat: null, glasses: true, bag: false, dress: false, shorts: false }),
  perla: (N) => N.makeLook('business', { female: true, scale: 1.0, skin: '#e2b896', hair: '#d8d6d2', hairStyle: 'B', shirt: '#0f7a5a', print: 'suit', acc: '#e6d9a8', longSleeve: true, pants: '#0f7a5a', shoe: '#15110f', hat: null, glasses: false, bag: false, dress: false }),
  baldo: (N) => N.makeLook('elder', { female: false, scale: 1.0, gT: 1.08, gH: 1.06, skin: '#d2a07a', hair: '#efeae0', hairStyle: 'Q', beard: false, faceId: 'mStache', shirt: '#7a4a2c', sleeve: true, longSleeve: true, print: 'open', acc: '#f4efe2', pants: '#c2a878', shorts: false, dress: false, shoe: '#3b2416', hat: 'cap', hatCol: '#3a4252', glasses: false, bag: false }),
  chispa: (N) => N.makeLook('casual', { female: false, scale: 0.98, gT: 0.9, gH: 0.98, skin: '#b07a54', hair: '#16100c', hairStyle: 'C', shirt: '#f2c230', sleeve: true, longSleeve: true, print: 'plain', pants: '#2b3550', shorts: false, dress: false, shoe: '#f2f2f2', hat: null, glasses: false, bag: true }),
  ramos: (N) => N.makeLook('business', { female: false, scale: 1.03, gT: 1.16, gH: 1.04, skin: '#d6a77a', hair: '#5a5550', shirt: '#c9b79c', longSleeve: true, print: 'suit', pants: '#5b4a35', shoe: '#3b2416', hat: null, glasses: false, bag: false, dress: false, beard: false, faceId: 'mStache' }),
  valcarcel: (N) => N.makeLook('business', { female: false, scale: 1.05, gT: 0.98, gH: 0.98, skin: '#e2b896', hair: '#3a3430', hairStyle: 'S', shirt: '#24304a', pants: '#24304a', print: 'suit', acc: '#e9edf2', longSleeve: true, shoe: '#15110f', hat: null, glasses: false, bag: false, dress: false, beard: false }),
  quiroga: (N) => N.makeLook('business', { female: true, scale: 1.0, gT: 0.96, gH: 1.0, skin: '#a86e4b', hair: '#3a332e', hairStyle: 'B', shirt: '#27406e', pants: '#1b2233', print: 'suit', acc: '#dfe6ee', longSleeve: true, shoe: '#1c1c1c', hat: null, glasses: false, bag: false, dress: false }),
  norma: (N) => N.makeLook('casual', { female: true, scale: 1.01, skin: '#d9a882', hair: '#8a3a1c', hairStyle: 'L', shirt: '#f4f4f0', print: 'plain', longSleeve: true, pants: '#1f4e8c', shoe: '#f4f4f0', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  remedios: (N) => N.makeLook('elder', { female: true, scale: 0.92, skin: '#e0b896', hair: '#d8d2c8', hairStyle: 'B', shirt: '#7a5aa0', dress: true, dressCol: '#8a5fb0', hat: null, glasses: true, bag: true, shorts: false }),
  dalia: (N) => N.makeLook('casual', { female: true, scale: 1.0, skin: '#caa07e', hair: '#e8e8ec', hairStyle: 'S', shirt: '#c9ced6', print: 'open', acc: '#1a1c20', longSleeve: true, pants: '#1a1c20', shoe: '#1a1c20', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
  ruiz: (N) => N.makeLook('worker', { female: false, scale: 0.98, gT: 1.12, gH: 1.08, skin: '#d8a884', hair: '#3a2a20', hairStyle: 'S', shirt: '#e9efe9', print: 'plain', longSleeve: true, pants: '#2f5d73', shoe: '#e9e9e2', hat: null, glasses: false, bag: false }),
  plomo: (N) => N.makeLook('casual', { female: false, scale: 1.06, gT: 1.22, gH: 1.08, skin: '#e0b48c', hair: '#e0b48c', hairStyle: 'N', shirt: '#8a4a5c', print: 'plain', longSleeve: true, pants: '#4a4238', shoe: '#2b2320', hat: null, glasses: true, bag: false }),
  celso: (N) => N.makeLook('elder', { female: false, scale: 1.0, gT: 1.02, skin: '#b9825c', hair: '#efece4', beard: true, shirt: '#27405a', print: 'plain', longSleeve: true, pants: '#2f3a4a', shoe: '#2b2320', hat: 'cap', hatCol: '#1f3552', glasses: false, bag: false, shorts: false, dress: false }),
  jueza: (N) => N.makeLook('business', { female: true, scale: 0.95, gT: 1.02, skin: '#d9a882', hair: '#8f8a84', hairStyle: 'B', shirt: '#4a2f3e', print: 'suit', acc: '#efe6da', longSleeve: true, pants: '#2a2528', shoe: '#17191d', hat: null, glasses: true, glassCol: '#b9c6cc', bag: true, dress: false }),
  elena: (N) => N.makeLook('casual', { female: true, scale: 1.0, gT: 0.92, skin: '#e2b896', hair: '#2a2320', hairStyle: 'L', shirt: '#cfd6de', print: 'plain', longSleeve: true, pants: '#cfd6de', shoe: '#17191d', hat: null, glasses: false, bag: false, dress: false, shorts: false }),
};
/** Look of somebody of the cast by his key (DESIGN-V4.md, 10). undefined lets spawnPed choose. */
export const look = (G, id) => { const own = id === 'sabotaje' || id === 'haddad' || id === 'jueza' || id === 'elena'; let L; try { L = own ? null : G.npcs.castLook?.(id); L ||= LOOKS[id](G.npcs); } catch (e) { /* default look */ } return L; };
/** Rows of lines with a pause between two uses of the same list (radio chatter). */
export class Chatter {
  constructor(M, gap = 10) { this.M = M; this.gap = gap; this.t = 0; this.used = new Map(); }
  tick(dt) { this.t -= dt; }
  say(key, who, lines, gap = this.gap) {
    if (this.t > 0) return false;
    const i = this.used.get(key) || 0; if (i >= lines.length) return false;
    this.used.set(key, i + 1); this.t = gap; this.M._say([[who, lines[i]]]); return true;
  }
}

/** Names of the driving controls on the device in use, for texts between braces: 'gas', 'lados', 'izq', 'der'. */
export const mando = (G, k) => ({ gas: ['W', 'RT', 'el joystick arriba'], lados: ['A y D', 'el stick', 'el joystick'] })[k][G.input?.device === 'pad' ? 1 : G.input?.device === 'touch' ? 2 : 0];

// ================================================================================================ La luz del fondo
const SAB_PATH = [ // from the artists' door across the block and round its courts
  { x: 339, z: 651 }, { x: 329, z: 648 }, { x: 311, z: 650 }, { x: 310, z: 668, line: 0 }, { x: 306, z: 678.5 }, { x: 281, z: 678.5 }, { x: 254, z: 678.5 }, { x: 247.5, z: 670, pause: 1.3, line: 1 },
  { x: 247.5, z: 634 }, { x: 247.5, z: 601 }, { x: 262, z: 591.5 }, { x: 296, z: 591.5, pause: 1.6, line: 2 }, { x: 311, z: 602 }, { x: 330, z: 602.5 }, { x: 345, z: 602.5 }, { x: 371, z: 603, pause: 2.4, line: 3 }, { x: 371, z: 634 }, { x: 371, z: 648, pause: 99, line: 4 },
];
const SAB_CRIES = ['¡No corra, que esto es un contrato por obra!', '¡Pare! ¡Que tengo rodilla de autónomo!', '¡Yo pedí hacerlo por teléfono!', '¡Un minuto! ¡El casco pesa!', '¡Ya está! ¡Me siento! ¡Cobro lo mismo sentado!'];
const LEVERS = [['pecera', 'PECERA'], ['nevera', 'NEVERA (¡NO!)'], ['focos', 'FOCOS'], ['barra', 'BARRA']];
const LEVER_ORDER = ['pecera', 'barra', 'focos'];

function medusa(M, run) {
  const G = M.G, C = G.club, N = G.npcs, talk = new Chatter(M, 9);
  const fuse = C.spot('fuse', { via: 'clubBack' }), pit = C.spot('floorRight', { via: 'clubBack' }), alley = { x: 347, z: 653.6, y: 0, heading: PI };
  let stage = '', t = 0, sab = null, path = null, ci = 0, step = 0, seen = false, lost = 0;
  const cable = C.cable.map(([x, z]) => C.at(x, z, 0));
  const dark = () => { C.stopShow(); C.setLights('out'); C.setFuse(false); C.setCable(true); C.music(false); };
  const clock = (sec) => M._timerStart(sec, 'EL PÚBLICO SE VA', () => M._failStory('La sala se ha vaciado. Olvido no ha dicho nada, que es peor'));
  const go = (s) => { stage = run.stage = s; t = 0; };
  const hunt = () => {
    M._drop(sab); sab = M._spawnPed(SAB_PATH[0].x, SAB_PATH[0].z, { arch: 'worker', look: look(G, 'sabotaje'), health: 260, heading: -HP, idle: 'stand' });
    if (!sab) { M._failStory('El electricista se ha esfumado'); return; }
    sab.arrowY = 2.7;
    path = M._runPath(sab, SAB_PATH.slice(1), { speed: (d, i) => (d < 5 ? (i < 5 ? 7.9 : 7.2) : d < 12 ? 6.5 : d < 24 ? 5.4 : 4.3), onPoint: (i, q) => { if (q.line !== undefined) M._say([['Electricista', SAB_CRIES[q.line], 2400]]); } });
    go('caza'); M._checkpoint('La caza', { left: Math.max(150, M.timer?.left || 0) });
    if (!M.timer) clock(run.from?.data.left || 200);
    G.hud?.help?.(`Mantén [${M._k('sprint')}] para esprintar: es más rápido que él`, 5000);
  };
  const levers = () => M._ask({
    who: 'Cuadro de luces', text: step ? `Van ${step} de 3. ¿Y ahora qué subes?` : '¿Qué palanca subes primero?', options: LEVERS.map(([id, label]) => ({ id, label })),
    note: '<h4>Olvido, por teléfono</h4><p>«La pecera, lo primero. Los peces no han firmado nada.</p><p>Después, la barra.</p><p>Los focos, al final: que se note.</p><p>La nevera <b>no se toca</b>.»</p>',
    onPick: (id) => {
      if (id === LEVER_ORDER[step]) {
        step++; G.audio?.play?.('clunk', { volume: 1 }); G.cameraRig?.shake?.(0.12, 0.15);
        if (step < 3) { M._later2(0.25, () => { if (run === M.run && stage === 'cuadro') levers(); }); return; }
        win(); return;
      }
      if (M.timer) M.timer.left = Math.max(12, M.timer.left - 15);
      step = 0; G.audio?.play?.('fail', { volume: 0.4 }); G.combat?.flashLight?.(G.player.position, 0x9fd8ff, 14, 0.2);
      M._say([id === 'nevera' ? pick([['Olvido', 'La nevera no. Lo he dicho con mi voz de decir las cosas una vez.'], ['Olvido', 'Otra vez la nevera. Voy a pensar que tiene usted hambre.']]) : ['Olvido', 'Ese no tocaba. Ha dejado a oscuras a un dentista, y tenía paciente. Otra vez.']]);
      M._later2(1.4, () => { if (run === M.run && stage === 'cuadro') levers(); });
    },
  });
  const win = () => {
    M._timerStop(); C.setFuse(true); C.setCable(false); C.setLights(null); C.music(true); go('fin');
    G.audio?.play?.('cheer', { volume: 1 }); G.audio?.play?.('applause', { volume: 0.8 });
    M._passStory(run.def.reward, [
      ['Olvido', 'Siéntese. El libro no muerde. La gente que sale en él, alguna.'],
      ['Gael', 'Nave 9. Dieciocho meses de alquiler, puntuales. ¿Quién paga?'],
      ['Olvido', 'Aldana Motor. Por mi caja, para que no conste en la suya. Esta noche ha querido llevarse la hoja.'],
      ['Gael', 'Ahí dentro estaba el banco de trabajo de mi padre.'],
      ['Olvido', 'Entonces no busque a quien lo ha robado. Busque a quien lo ha cuidado seis años.'],
    ], `La luz del fondo · +${formatMoney(run.def.reward)}`);
    M._later2(9, () => { if (!M.run && C.inside && !C.show) C.startShow('perla', { now: true }); });
  };
  return {
    intro: [
      ['Olvido', 'Olvido Santacruz. Ríase ahora del nombre y así lo tenemos hecho.'],
      ['Gael', 'Un recibo. Alquiler de la Nave 9, con su medusa en el sello.'],
      ['Olvido', 'Montero. Su padre me debe un arranque de motor y un baile. El baile se lo perdono.'],
      ['Gael', 'Cóbreselo a él. Si me dice dónde está.'],
      ['Olvido', 'Sé quién paga, que no es lo mismo. Está en mi libro, y mi libro se abre después de la función.'],
    ],
    start() {
      C.forceOpen = null; const cp = run.from?.name, day = !C.open;
      const open = () => { C.forceOpen = true; C.autoShow = false; };
      if (cp === 'El apagón') { G.time.hour = day ? 21 : G.time.hour; open(); M._goto(C.spot('sideDoor')); dark(); clock(230); go('caja'); return; }
      if (cp === 'La caza') { G.time.hour = day ? 21 : G.time.hour; open(); dark(); M._goto(alley); hunt(); return; }
      if (cp === 'El fusible') { G.time.hour = day ? 21 : G.time.hour; open(); dark(); M._goto(alley); clock(run.from.data.left || 110); go('vuelta'); return; }
      if (day) M._fadeTo(open, { hour: 21, title: 'LAS NUEVE EN PUNTO', sub: 'Noche de estreno en La Medusa Eléctrica', then: () => go('sala') });
      else { open(); go('sala'); }
    },
    update(dt) {
      t += dt; talk.tick(dt);
      const P = G.player, pp = P.position;
      if (stage === 'sala') {
        M.objective = 'Baja a la {pista de baile}: la función está a punto de empezar';
        if (M._goal(pit, { r: 2.4 })) { C.startShow('marea', { now: true }); M._hideCps(); go('estreno'); M._sayNow([['Megafonía', 'Señoras, señores: ¡sube la marea!', 2600]]); }
      } else if (stage === 'estreno') {
        M.objective = 'Mira la función'; M.target = null;
        if (t > 4 && !seen) { seen = true; M._say([['Gael', 'Treinta y dos focos y no parpadea ninguno. Aquí alguien cuida las cosas.', 2800]]); }
        if (t > 11 || !C.inside) {
          dark(); G.cameraRig?.shake?.(0.25, 0.4); G.audio?.play?.('shout', { volume: 0.8 }); G.audio?.play?.('glass', { volume: 0.6 });
          clock(250); go('caja'); M._checkpoint('El apagón');
          M._sayNow([['Olvido', 'Montero. Esto no estaba en el programa.'], ['Gael', '¿Lo de quedarse a oscuras?'], ['Olvido', 'A oscuras cobro el doble. El cuadro de luces, al fondo de los camerinos. Corra usted, que yo llevo tacones.']]);
        }
      } else if (stage === 'caja') {
        M.objective = 'Mira el {cuadro de luces}, al fondo de los camerinos';
        if (M._goal(fuse, { r: 1.5 })) {
          M._hideCps(); G.audio?.play?.('empty'); go('cable'); ci = 1;
          M._sayNow([['Gael', 'Falta el fusible grande. Y este cable no es de la casa: está caliente y mal pelado.'], ['Olvido', 'Sígalo. Quien esté en la otra punta me debe una noche.']]);
        }
      } else if (stage === 'cable') {
        M.objective = 'Sigue el {cable que brilla} por los camerinos';
        const q = cable[Math.min(ci, cable.length - 1)];
        if (C.inside && !sab) { sab = C.spawn([-18.2, 26.3, PI, 0], { arch: 'worker', look: look(G, 'sabotaje'), idle: 'browse', health: 260 }); if (sab) { run.peds.push(sab); sab.persistent = true; } }
        M._goal(q, { r: 1.2, disc: false });
        if (C.inside && hyp(pp.x - q.x, pp.z - q.z) < 2 && ci < cable.length - 1) ci++;
        const L = C.inside && C.local(pp);
        if (L && L.x < -14.2 && L.z > 17.2) {
          go('camerino'); M._sayNow([['Nerea', 'Oye, ¿ese electricista viene contigo? Lleva diez minutos arreglando un zapato.', 3200]]);
        }
      } else if (stage === 'camerino') {
        M.objective = 'Uno de los del camerino {no es artista}. Acércate a él';
        M.target = sab?.position || null;
        if (!C.inside || !sab || sab.removed || !sab.alive) { M._drop(sab); go('fuera'); return; }
        if (hyp(pp.x - sab.position.x, pp.z - sab.position.z) < 3.1 || sab.health < 260) {
          M._sayNow([['Electricista', '¡Venía por el contador! ¡Y ya lo he contado!', 2600]]);
          M._runPath(sab, [C.spot('dressingDoor'), C.at(-17, 15.4), C.spot('backDoor')].map((s) => ({ x: s.x, z: s.z, r: 1.2 })), { speed: 7.4, onEnd: () => { G.audio?.play?.('door', { volume: 1 }); M._drop(sab); } });
          go('fuera');
        }
      } else if (stage === 'fuera') {
        M.objective = '¡Se va con el fusible! Sal por la {puerta de artistas}';
        const d = G.world.doorById('clubBack'); M.target = { x: d.x, z: d.z };
        if (t > 7 && sab && !sab.removed) M._drop(sab);
        if (!G.world.space && !G.interiors.busy) hunt();
      } else if (stage === 'caza') {
        if (!sab || sab.removed) { M._failStory('El electricista se ha ido con el fusible'); return; }
        const d = hyp(pp.x - sab.position.x, pp.z - sab.position.z);
        M.objective = 'Alcanza al {electricista} antes de que se pierda'; M.target = sab.position; M._goldTarget = sab;
        if (!sab.alive) { M._failStory('El electricista ya no puede decir quién le paga'); return; }
        lost = d > 70 || G.world.space ? lost + dt : 0;
        if (lost > 3) { M._failStory('El electricista se ha ido con el fusible'); return; }
        if (d > 34) talk.say('lejos', 'Gael', ['Seis años en salas de máquinas. Allí lo más lejos era la escalera.', '¡Que no te voy a pegar! ¡Dame el fusible!'], 12);
        const caught = !P.vehicle && (d < 1.55 || sab.bodyOn || sab.health < 235 || path.i >= SAB_PATH.length - 2 && path.done && d < 6);
        if (caught) {
          path.stop(); M._goldTarget = null; go('charla'); M._timerHold = M.timer?.left || 90; const left = M._timerHold; M._timerStop();
          const face = () => { M._pose(sab, 'handsUp', pp); };
          M._later2(sab.bodyOn ? 1.6 : 0.25, () => {
            if (run !== M.run || !sab.alive) return; face();
            M._scene([
              ['Electricista', 'Tenga, tenga. El fusible. Y esta hoja, que no sé ni lo que pone.'],
              ['Gael', 'Es del libro de Olvido. ¿Quién te la ha pedido?'],
              ['Electricista', '«Arranque la hoja de la Nave y apague al salir». Con esa educación. Por teléfono y bajito.'],
              ['Gael', '¿Bajito?'],
              ['Electricista', 'Le pedí que lo repitiera. Me dio las gracias por preguntar.'],
            ], () => {
              N._calm?.(sab); M._runPath(sab, [{ x: sab.position.x + 30, z: sab.position.z }], { speed: 3 }); clock(Math.max(75, left)); go('vuelta');
              G.audio?.play?.('pickup'); G.hud?.notify?.('Tienes el {fusible}', 2400); M._checkpoint('El fusible', { left: Math.max(100, left) });
            }, { Electricista: sab });
          });
        }
      } else if (stage === 'charla') {
        M.objective = ''; M.target = null;
        if (!sab?.alive) M._failStory('El electricista ya no puede decir quién le paga');
      } else if (stage === 'vuelta') {
        M.objective = 'Devuelve el {fusible} al cuadro de luces';
        if (sab && !sab.removed && hyp(pp.x - sab.position.x, pp.z - sab.position.z) > 45) M._drop(sab);
        if (t > 9) talk.say('prisa', 'Olvido', ['Me piden que cante. La última vez hubo que devolver las entradas.', 'La mesa seis ha encendido un mechero. Dígale a la mesa seis que mis cortinas arden.', 'He salido a contarles un chiste. Se han ido cuatro. Uno era mi contable.'], 17);
        if (M._goal(fuse, { r: 1.5 })) { M._hideCps(); M.objective = 'Sube las {palancas} en el orden de Olvido'; C.setFuse(true); G.audio?.play?.('clunk', { volume: 0.8 }); go('cuadro'); step = 0; levers(); }
      } else if (stage === 'cuadro' && !M.choice && t > 3 && !C.inside) { C.setFuse(false); go('vuelta'); }
    },
    cleanup() { if (sab && !sab.removed) sab.controller = null; C.reset(); },
  };
}

// ================================================================================================ Noche en la puerta
// Every guest: name, what he says, arch + look (what the rule reads), ok, and what he answers when he is let in / turned away.
const DOOR = [
  {
    say: [['Olvido', 'Mis dos porteros han enfermado a la vez. Del mismo sobre, sospecho. La puerta es suya.', 4200], ['Olvido', 'Regla de la casa: ni gorras ni pantalón corto. Usted mire la ropa. Las caras ya las miro yo.', 4600]],
    note: '<h4>NORMAS DE LA CASA</h4><p>✗ Ni <b>gorras</b></p><p>✗ Ni <b>pantalón corto</b></p><p>✓ Sombreros, si saben llevarlos</p>', time: 14,
    guests: [
      { n: 'Señora con lentejuelas', l: 'Vengo sola, salgo sola y lo de en medio lo pago yo.', ok: 1, arch: 'party', look: { female: true, dress: true, dressCol: '#ff3d8b', sequin: 0.9, hat: null, shorts: false, hairStyle: 'W', glasses: false }, y: 'Así me gusta. Un portero que lee.', x: '¿Qué norma? ¡Si brillo más que el letrero!' },
      { n: 'Chico con gorra', l: 'La gorra es ortopédica.', ok: 0, arch: 'casual', look: { female: false, hat: 'cap', hatCol: '#e63946', shorts: false, pants: '#25262b', shirt: '#f4f4f4', dress: false, hairStyle: 'S' }, y: '¡Ha colado! Perdón. Gracias.', x: 'Si me la quito se ve por qué la llevo.' },
      { n: 'Don Eusebio', l: 'Yo venía cuando esto era un almacén de sal. Se bailaba peor, pero se resbalaba mejor.', ok: 1, arch: 'elder', look: { female: false, hat: 'sunhat', hatCol: '#e6d3a3', shorts: false, dress: false, shirt: '#f8f4e3', pants: '#8a8478', longSleeve: true }, y: 'El sombrero se lo agradece. Él es más hablador que yo.', x: 'Este sombrero estuvo en la inauguración. Usted, no.' },
      { n: 'Turista', l: '¿Es aquí lo de las tortugas?', ok: 0, arch: 'tourist', look: { female: false, hat: null, shorts: true, pants: '#c2a878', shirt: '#ff7b54', print: 'hawaii', glasses: true, dress: false }, y: '¡Qué oscuras tienen las tortugas!', x: '¡Pero si he reservado con guía!' },
    ],
  },
  {
    say: [['Olvido', 'Ahora, los invitados del señor Aldana. Nombre y ropa. Fíjese bien, que le interesa más a usted que a mí.', 4600]],
    note: '<h4>MESA DE ALDANA</h4><p><b>Nuria Bastos</b>, concejala de Carreteras: vestido verde</p><p><b>Ginés Lopera</b>, de la aduana: camisa amarilla y gafas de sol</p><p><b>Olga Martí</b>, notaria: traje rojo</p><p><s>Primos de nadie</s></p>', time: 13,
    guests: [
      { n: 'Dice ser Ginés Lopera', l: 'Lopera, de la aduana. ¿Algo que declarar? Perdón, es que siempre lo digo yo.', ok: 0, arch: 'casual', look: { female: false, shirt: '#ffffff', print: 'plain', glasses: false, hat: null, shorts: false, dress: false, pants: '#2f4a7a' }, y: '¿Sí? Digo: naturalmente.', x: 'Vale, soy Paco. Pero a Ginés le llevo los cafés, que también es un cargo.' },
      { n: 'Dice ser Nuria Bastos', l: 'Bastos, Nuria. Esta tarde he firmado una carretera. No me pregunte adónde va.', ok: 1, arch: 'party', look: { female: true, dress: true, dressCol: '#12b368', sequin: 0, hat: null, shorts: false, hairStyle: 'L', glasses: false }, y: 'Qué rapidez. Así daría gusto licitar.', x: '¡Pero si soy yo! ¡Mi nombre sale en tres rotondas!' },
      { n: 'Primo de Ginés', l: 'Ginés está aparcando. Lleva desde las ocho. Yo voy pidiendo.', ok: 0, arch: 'casual', look: { female: false, shirt: '#ffd166', print: 'plain', glasses: false, hat: null, shorts: false, dress: false, pants: '#3e5f99', hairStyle: 'C' }, y: '¡Que he entrado, Ginés!', x: 'Pues dígale a Ginés que me vuelvo en autobús.' },
      { n: 'Dice ser Olga Martí', l: 'Martí. Doy fe.', ok: 1, arch: 'business', look: { female: true, shirt: '#c8203f', pants: '#c8203f', print: 'suit', longSleeve: true, dress: false, glasses: false, hat: null, hairStyle: 'B', bag: false }, y: 'Ni una pregunta de más. ¿Ha pensado en opositar?', x: 'De esto también doy fe.' },
    ],
  },
  {
    say: [['Olvido', 'El señor Aldana ha pedido discreción. Sus muchachos del cromo no entran: la discreción no brilla.', 4600], ['Olvido', 'Y el subinspector Cobos, hoy, paga como todo el mundo. O sea, que no entra.', 3000]],
    note: '<h4>ÚLTIMA HORA</h4><p>✗ Nada <b>plateado</b>: ni cinta ni corbata</p><p>✗ El subinspector <b>Cobos</b></p><p>✓ Los demás, adelante</p>', time: 11,
    guests: [
      { n: 'Irene Vidal', l: 'Vidal. Mañana ruedo a las siete. Entro, saludo y salgo: once minutos.', ok: 1, arch: 'casual', look: 'norma', y: 'Le ha sobrado un segundo. Trabájelo.', x: 'Bien. Once minutos más de sueño.' },
      { n: 'Contable muy serio', l: 'Buenas. Soy contable. Cuento cosas. Cosas que no son coches.', ok: 0, arch: 'business', look: { female: false, shirt: '#f4f4f4', pants: '#2f3440', print: 'shirt', acc: CROMO, longSleeve: true, bandana: true, bandCol: CROMO, hat: null, glasses: true, bag: false, dress: false, hairStyle: 'S' }, y: 'Qué local tan... amortizado.', x: '¡La cinta es por el sudor! ¡Los números sudan mucho!' },
      { n: 'Paco Normal', l: 'Buenas noches. Paco... Normal. Vengo a tomar algo y a que no conste.', ok: 0, arch: 'business', look: 'ramos', y: 'Así da gusto. A la próxima invito yo.', x: 'Tú y yo teníamos otro café pendiente, Gael. Lo retiro.' },
      { n: 'Señora Paquita', l: 'Vengo a ver dónde se mete usted por las noches. ¿Esto quién lo friega?', ok: 1, arch: 'elder', look: 'remedios', y: 'Con permiso. Y límpiese los pies usted también.', x: 'Muy bien. Luego no me pida que le suba el correo.' },
    ],
  },
];
const GONE = ['¡La chaqueta no, que es del equipo!', '¡Vale! ¡Que soy yo el que conduce!', '¡Me voy, pero porque tengo hora!'];

function puerta(M, run) {
  const G = M.G, C = G.club, N = G.npcs, D = C.outside;
  const post = { x: 364.3, z: 676.2, y: 0, heading: HP }, stop = { x: 367.5, z: 678 }, wall = { x: 363.1, z: 687.5 };
  let stage = '', t = 0, round = 0, list = [], line = [], strikes = 0, cur = null, gang = [], sprayer = null, paint = 0, gone = 0, spray = 0, perla = null, right = 0, puff = 0, dirty = !!run.from?.data.dirty;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const fill = () => {
    while (line.length < 4 && list.length) {
      const g = list.shift(), q = D.queue[Math.min(7, line.length + 1)];
      const L = typeof g.look === 'string' ? look(G, g.look) : N.makeLook(g.arch, { bag: false, towel: false, ...g.look });
      const p = M._spawnPed(q.x, q.z, { arch: g.arch, look: L, heading: PI, idle: 'queue', health: 200 });
      if (p) { p.guest = g; line.push(p); }
    }
  };
  // everybody in the queue goes to his place; the first one to the carpet
  const queue = () => {
    for (let i = 0; i < line.length; i++) {
      const p = line[i], q = i === 0 ? stop : D.queue[i - 1], d = hyp(p.position.x - q.x, p.position.z - q.z);
      if (d > 0.35) { if (!p.walks || p.walks !== i + 1) { p.walks = i + 1; p.controller = (e) => { const m = e.ai.move || (e.ai.move = {}); m.x = q.x; m.z = q.z; m.speed = 1.9; e.ai.aim = null; }; } }
      else if (p.walks) { p.walks = 0; if (!i) N.setIdle?.(p, 'chat'); p.ai.move = null; const f = i ? { x: q.x, z: q.z - 4 } : { x: post.x, z: post.z + 1.4 }; p.controller = (e) => { e.ai.move = null; e.ai.aim = f; }; }
    }
  };
  const shoot = () => { G.cameraRig?.setCinematic?.(new THREE.Vector3(362.85, 1.75, 679.4), new THREE.Vector3(stop.x, 0.52, stop.z + 0.12), 45, run.cam !== 1); run.cam = 1; };
  const deck = (r) => { const a = DOOR[r].guests.slice(); if (run.from) for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const begin = (r) => { round = r; list = deck(r); fill(); go('turno'); M._say(DOOR[r].say); };
  const decide = (id) => {
    const p = cur, g = p?.guest; cur = null; if (!p) return;
    line.shift(); const inn = id === 'pasa', good = id !== null && inn === !!g.ok;
    if (id === null) M._say([['Cola', pick(['¡Yo entré en esta cola con treinta años!', '¿Esto avanza o es un belén?', '¡El de la chaqueta mostaza, que se decida!']), 2000]]); else M._say([[g.n, inn ? g.y : g.x, 2500]]);
    if (good) { right++; G.audio?.play?.('checkpoint', { volume: 0.5 }); }
    else {
      strikes++; dirty = true; G.audio?.play?.('fail', { volume: 0.4 }); G.hud?.notify?.(`Fallo {${strikes}/3}`, 2200);
      if (strikes < 3) M._say([['Olvido', strikes === 1 ? 'Montero. Las normas están en el papel. El papel está en su mano.' : 'Uno más y mañana trabaja usted en el guardarropa. De percha.', 3000]]);
    }
    p.walks = 0;
    if (inn) M._runPath(p, [{ x: 364.4, z: 678.2 }, { x: 362.9, z: 678 }], { speed: 1.9, onEnd: () => M._drop(p) });
    else M._runPath(p, [{ x: 370.5, z: 681 }, { x: 374.5, z: 700 }, { x: 374.5, z: 712 }], { speed: 1.8, onEnd: () => M._drop(p) });
    if (strikes >= 3) { M._failStory('Olvido te ha quitado el pinganillo. Y ha apuntado la fecha'); return; }
    fill(); go('turno'); t = 0.4;
  };
  const fight = () => {
    M._askClose(); G.cameraRig?.clearCinematic?.(); run.cam = 0;
    for (const p of line.splice(0)) M._drop(p);
    run.quiet = true; M._fists();
    const from = [[370.6, 679.5], [371.6, 677.6], [370.8, 675.6]];
    gang = from.map(([x, z]) => M._spawnPed(x, z, { kind: 'gang', weapon: null, hostile: false, health: 120, heading: -HP, idle: 'argue' })).filter(Boolean);
    for (const p of gang) { p.weapon = null; p.controller = (e) => { e.ai.move = null; e.ai.aim = G.player.position; }; }
    M._goto({ x: 365.2, z: 677.6, y: 0, heading: HP }); go('charla');
    M._scene([
      ['Cromado', 'Tres más para la mesa de Aldana. Venimos de escoltas.'],
      ['Gael', 'La lista dice discreción. Vosotros reflejáis.'],
      ['Cromado', 'Pues igual le cambiamos el color a la fachada. Aquí el compañero pinta.'],
      ['Olvido', 'Montero: sin pistolas, que está recién encalada. A mano. Como se ha hecho siempre.'],
    ], () => {
      M._checkpoint('La pelea', { dirty }); go('pelea'); G.hud?.help?.(`Golpea con [${M._k('golpe')}]. Sin armas: la fachada está recién pintada`, 5000);
      sprayer = gang[2]; for (const p of gang) { if (p === sprayer) continue; p.controller = null; M._hostile(p); }
      if (sprayer) M._runPath(sprayer, [{ x: 369.5, z: 684 }, { x: wall.x + 0.6, z: wall.z }], { speed: 2.4, onEnd: () => { sprayer.controller = (e) => { e.ai.move = null; e.ai.aim = { x: 360, z: wall.z }; }; spray = 1; N.setIdle?.(sprayer, 'browse'); } });
    }, { 'Cromado': gang[0] });
  };
  const night = () => { if (!C.open) G.time.hour = 21; C.forceOpen = true; C.setQueue(false); C.setDoormen(false); };
  return {
    intro: [
      ['Olvido', 'Mi libro le dio un apellido. Mi puerta le puede dar los demás.'],
      ['Gael', '¿Y usted qué gana?'],
      ['Olvido', 'Saber a quién invita Aldana en mi casa. Esta noche celebra algo y no me dice qué.'],
      ['Gael', 'Pregúnteselo.'],
      ['Olvido', 'Se lo pregunté. Me mandó flores. Cuando ese hombre manda flores, alguien se queda sin jardín.'],
    ],
    start() {
      const place = () => { night(); M._goto(post); G.player.heading = HP; };
      if (run.from?.name === 'La pelea') { night(); fight(); return; }
      if (run.from?.name === 'La última tanda') { place(); begin(2); return; }
      M._fadeTo(place, { title: 'LA PUERTA', sub: 'Veintiséis grados y una cola que da la vuelta a la manzana', then: () => begin(0) });
    },
    update(dt) {
      t += dt; const P = G.player, pp = P.position;
      if (run.data.shots) { M._failStory('Has disparado contra la fachada. Olvido cobra por agujero'); return; }
      if (stage === 'turno' || stage === 'pregunta') {
        queue(); shoot(); M.target = null;
        M.objective = `Tú decides quién entra en {La Medusa} · Tanda ${round + 1}/3 · Errores ${strikes}/3`;
        const p = line[0];
        if (stage === 'turno') {
          G.state.uiOpen = !G.hud?.shopOpen || G.state.uiOpen;                     // he does not leave his post between two guests
          if (!p && !list.length) {
            if (round < 2) { if (t > 1.2) { begin(round + 1); if (round === 2) M._checkpoint('La última tanda', { dirty }); } } else if (t > 2) { G.state.uiOpen = false; fight(); }
          } else if (p && !p.walks && t > (round || right || strikes ? 0.5 : 3) && hyp(p.position.x - stop.x, p.position.z - stop.z) < 0.6) {
            cur = p; go('pregunta'); const g = p.guest, R = DOOR[round];
            M._ask({ who: g.n, text: `«${g.l}»`, note: R.note, time: R.time, options: [{ id: 'fuera', label: 'A LA CALLE' }, { id: 'pasa', label: 'ADELANTE' }], onPick: decide });
          }
        } else if (cur && (cur.removed || !cur.alive)) { M._askClose(); cur = null; line.shift(); go('turno'); }
      } else if (stage === 'pelea') {
        const left = gang.filter((p) => p.alive && !p.removed && !p.beaten);
        for (const p of gang) {
          if (p.beaten || p.removed) continue;
          if (!p.alive) { p.beaten = true; gone++; continue; }
          if (p === sprayer && p.health < 120) { sprayer = null; spray = 0; p.controller = null; M._hostile(p); M._say([['Cromado', '¡Eh! ¡Que a medias no se mira!', 1800]]); }
          if (p.health < 40 && !p.bodyOn) {
            p.beaten = true; M._say([['Cromado', GONE[gone % 3], 2000]]); gone++; N.calm?.(p); p.hostile = false;
            M._runPath(p, [{ x: 374.5, z: p.position.z + 4 }, { x: 375, z: 640 }], { speed: 5.5, onEnd: () => M._drop(p) });
          } else if (p !== sprayer && !p.hostile) M._hostile(p);
        }
        if (spray && sprayer) {
          paint += dt / 34; puff -= dt;
          if (puff <= 0) { puff = 0.09; const h = Math.random(), S = G.vehicles?.smoke; S?.spawn(wall.x - 0.6, 1.1 + h * 0.9, wall.z + (Math.random() - 0.5) * 1.6, 0, 0.1, 0, 1.4, 0.25, 0.7, 0.08, 0.72, 0.65, 0.8, 0.08, 0.72, 0.65, 0, 1); if (Math.random() < 0.12) G.audio?.play?.('splash', { position: sprayer.position, volume: 0.35, pitch: 2.8 }); }
          if (paint > 0.35) M._sayOnce('p1', [['Olvido', '¡Montero! ¡Me están pintando un coche en la pared! ¡Y está mal de proporciones!', 3200]]);
          if (paint >= 1) { M._failStory('La fachada de La Medusa parece ya una valla de Aldana Motor'); return; }
        }
        M.objective = `Echa a {los Cromados} a puñetazos (${gone}/3)` + (spray ? ` · Fachada ${M._bar(1 - paint)}` : '');
        M._arrowTargets = left; for (const p of left) p.arrowY = 2.5;
        M.target = (spray && sprayer ? sprayer : left[0])?.position || null; M._goldTarget = spray && sprayer ? sprayer : null;
        if (hyp(pp.x - 366, pp.z - 678) > 60) { M._failStory('Has abandonado la puerta'); return; }
        if (!left.length) { M._arrowTargets = null; go('final'); }
      } else if (stage === 'final') {
        M.objective = ''; if (t < 1.4) return; go('escena');
        perla = M._spawnPed(364.2, 678, { arch: 'business', look: look(G, 'perla'), heading: HP, idle: 'armsCrossed' });
        M._goto({ x: 366.6, z: 678.4, y: 0, heading: -HP }); if (perla) N.faceTo?.(perla, 366.6, 678.4);
        const clean = !dirty, extra = clean ? 500 : 0;
        M._scene([
          ['Olvido', clean ? 'Ni un error. Voy a tener que pagarle, qué disgusto.' : 'Ha entrado uno que no era y se ha ido otro que sí. En el ayuntamiento lo llaman concurso.'],
          ['Gael', 'Carreteras, aduana y notaría. ¿Qué celebraban?'],
          ['Olvido', paint > 0.3 ? 'Un kilómetro ocho. Han brindado por un kilómetro ocho. Y yo, con medio coche en la fachada.' : 'Un kilómetro ocho. Han brindado toda la noche por un kilómetro ocho. Nadie ha dicho de qué.'],
          ['Gael', 'De carretera. La concejala ha firmado una y no quiso decirme adónde va.'],
        ], () => M._passStory(run.def.reward + extra, [], `Noche en la puerta · +${formatMoney(run.def.reward + extra)}${clean ? ' · Ojo clínico' : ''}`), { Olvido: perla });
      }
    },
    cleanup() { G.state.uiOpen = !!G.hud?.shopOpen; for (const p of run.peds) if (p?.guest) M._drop(p); for (const p of gang) if (!p.removed && p.alive) { N.calm?.(p); p.hostile = false; } C.reset(); },
  };
}

// ================================================================================================ shared: roads and engines
/** The way by street from a to b, as points every `step` metres in the right-hand lane. p.v = m/s a good driver would do there. */
export const streets = (G, a, b, lane = 3.2, step = 22) => {
  const raw = G.gps?.find ? G.gps.find(a.x, a.z, b.x, b.z) : [a.x, a.z, b.x, b.z], P = [], L = [];
  for (let i = 0; i < raw.length; i += 2) { const q = P[P.length - 1]; if (!q || hyp(raw[i] - q.x, raw[i + 1] - q.z) > 2) P.push({ x: raw[i], z: raw[i + 1] }); }
  for (let i = 0; i < P.length - 1; i++) { const p = P[i], q = P[i + 1], d = hyp(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / d, dz = (q.z - p.z) / d, n = Math.max(1, Math.round(d / step)); for (let k = i ? 1 : 0; k <= n; k++) { const c = Math.min(k / n * d, d - Math.min(d * 0.3, 7)); L.push({ x: p.x + dx * Math.max(c, i ? Math.min(d * 0.3, 7) : 0) - dz * lane, z: p.z + dz * Math.max(c, i ? Math.min(d * 0.3, 7) : 0) + dx * lane }); } }
  for (let i = 0; i < L.length; i++) { const p = L[Math.max(0, i - 1)], q = L[i], r = L[Math.min(L.length - 1, i + 1)], t = Math.abs(wrapAngle(Math.atan2(r.x - q.x, r.z - q.z) - Math.atan2(q.x - p.x, q.z - p.z))); q.v = i && i < L.length - 1 ? lerp(40, 9, clamp(t / 1.1, 0, 1)) : 40; } return L;
};
/** v goes along the points of streets(). speed(v, i) = m/s wanted; v.k = the point it goes to, v.done = it has arrived and stands. */
export const rail = (G, v, R, speed, i0 = 1) => {
  v.k = i0; v.done = false; v.autopilot = (c, dt) => {
    const n = R.length - 1, q = R[Math.min(v.k, n)], d = hyp(c.position.x - q.x, c.position.z - q.z), w = speed(c, v.k); if (v.k < n && d < 7 + Math.abs(c.speed) * 0.35) v.k++;
    if (w <= 0 || v.k >= n && d < 9) { c.ctrl.accel = 0; c.ctrl.reverse = 0; c.ctrl.steer *= 0.9; c.ctrl.brake = 1; c.ctrl.handbrake = Math.abs(c.speed) < 2; if (w > 0) v.done = Math.abs(c.speed) < 1; return; }
    let m = w; for (let k = 0; k < 3; k++) { const a = R[Math.min(n, v.k + k)]; m = Math.min(m, a.v + (d + k * 20) * 0.32); } G.vehicles.driveToward(c, q.x, q.z, dt, { maxSpeed: m, aggressive: true });
  };
  return v;
};
/** Like rail(), but nothing on the way can stop it, push it or break it: it slides along the points at a steady speed (m/s). */
export const glide = (G, v, R, speed, i0 = 1) => {
  let k = Math.max(1, i0), d = 0; v.done = false; v.k = k; v.autopilot = (c, dt) => {
    c.ctrl.accel = c.ctrl.reverse = c.ctrl.steer = 0; c.ctrl.brake = v.done ? 1 : 0; c.ctrl.handbrake = v.done; c.health = Math.max(c.health, 900); c.flipped = false; if (!v.done) d += speed * dt;
    let a = R[k - 1], b = R[k], L = hyp(b.x - a.x, b.z - a.z) || 1; while (d >= L && !v.done) { if (k >= R.length - 1) { d = L; v.done = true; } else { d -= L; k++; a = R[k - 1]; b = R[k]; L = hyp(b.x - a.x, b.z - a.z) || 1; } } v.k = k;
    const q = d / L, n = R[Math.min(R.length - 1, k + 1)], h0 = Math.atan2(b.x - a.x, b.z - a.z), h1 = n === b ? h0 : Math.atan2(n.x - b.x, n.z - b.z), h = h0 + wrapAngle(h1 - h0) * Math.max(0, q - 0.5), s = v.done ? 0 : speed;
    c.position.x = a.x + (b.x - a.x) * q; c.position.z = a.z + (b.z - a.z) * q; c.heading = wrapAngle(h); c.velocity.set(Math.sin(h0) * s, 0, Math.cos(h0) * s); c.speed = s; c.yawRate = 0;
  };
  return v;
};
/** Takes the wheel away from an autopilot; `leave`: it goes on as traffic. */
export const letGo = (v, leave) => { if (!v || v.removed) return; v.autopilot = null; if (v.driver === 'script' || leave && v.driver === 'ai') { v.driver = leave ? 'ai' : null; v.ai.mode = leave ? 'traffic' : 'park'; v.ai.target = null; v.ai.path = null; v.ai.from = undefined; } };

// An engine to listen to. Two loops cut from the same cycles run locked together: `all` has every cylinder but one and `one` has
// only that one, so a job can let it fail little by little (weak: 0 it fires like the rest .. 1 it does not fire at all).
// kind 'diesel': a lorry with its clatter. 'candela': the engine of the Monteros, a breath with four folds and nothing else.
export class Oido {
  constructor(G) { this.G = G; this.buf = {}; this.on = null; }
  _make(kind, bad) {
    const key = kind + bad, N = kind === 'diesel' ? 6 : 4; if (this.buf[key]) return this.buf[key]; const c = this.G.audio.ctx, sr = c.sampleRate, D = kind === 'diesel', base = D ? 620 : 900, cyc = 120 / base, n = Math.round(cyc * 6 * sr), out = [c.createBuffer(1, n, sr), c.createBuffer(1, n, sr)], A = out.map((b) => b.getChannelData(0)); let lp = 0;
    for (let q = 0; q < 6; q++) for (let k = 0; k < N; k++) {
      const a = A[k === bad ? 1 : 0], i0 = Math.round((q + k / N) * cyc * sr), g = 0.92 + Math.random() * 0.16, len = Math.round((D ? 0.05 : 0.075) * sr), f = D ? 58 + k * 1.5 : 118; lp = 0;
      for (let i = 0; i < len; i++) { const t = i / sr, e = Math.exp(-t / (D ? 0.013 : 0.022)), w = Math.random() * 2 - 1; lp += (w - lp) * (D ? 0.3 : 0.12); const s = D ? Math.sin(TAU * f * t) * e * 0.8 + lp * e * 0.55 + Math.sin(TAU * 1150 * t) * Math.exp(-t / 0.0022) * 0.3 : lp * Math.min(1, t / 0.006) * e * 1.5 + Math.sin(TAU * f * t) * e * 0.16; a[(i0 + i) % n] += s * g * 0.7; }
    }
    return (this.buf[key] = { all: out[0], one: out[1], base });
  }
  start(kind = 'diesel', bad = 4) {
    const A = this.G.audio, c = A?.ctx; this.stop(); if (!c) return; const B = this._make(kind, bad), o = this.on = { base: B.base }; o.lp = c.createBiquadFilter(); o.lp.type = 'lowpass'; o.lp.frequency.value = 6000; o.g = c.createGain(); o.g.gain.value = 0; o.w = c.createGain(); o.w.gain.value = 1; o.pan = c.createStereoPanner ? c.createStereoPanner() : null;
    o.src = [B.all, B.one].map((b) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; return s; }); o.src[0].connect(o.lp); o.src[1].connect(o.w); o.w.connect(o.lp); o.lp.connect(o.g); if (o.pan) { o.g.connect(o.pan); o.pan.connect(A.outBus || A.engineBus); } else o.g.connect(A.outBus || A.engineBus); const t = c.currentTime + 0.02; for (const s of o.src) s.start(t);
  }
  /** Every frame. at = { x, y, z } in the world or null = in his hands; ref, max: metres at which it starts to fade / cannot be heard. */
  set(at, rpm, weak = 0, vol = 1, ref = 9, max = 260) {
    const o = this.on, A = this.G.audio; if (!o) return; const t = A.ctx.currentTime, S = at && A._spatial ? A._spatial(at.x, at.y ?? 1, at.z, ref, max) : null;
    for (const s of o.src) s.playbackRate.setTargetAtTime(Math.max(0.05, rpm / o.base), t, 0.06); o.w.gain.setTargetAtTime(1 - weak, t, 0.05); o.g.gain.setTargetAtTime(vol * (S ? S.gain : 1), t, 0.08); o.lp.frequency.setTargetAtTime(S && S.lp ? clamp(S.lp, 300, 9000) : 6500, t, 0.1); o.pan?.pan.setTargetAtTime(S ? S.pan : 0, t, 0.06);
  }
  stop() { const o = this.on; this.on = null; if (!o) return; const t = this.G.audio.ctx.currentTime; o.g.gain.setTargetAtTime(0, t, 0.06); for (const s of o.src) s.stop(t + 0.5); }
}

// ================================================================================================ De oído (Act I)
// Three lorries alike. Only one limps: five beats and a hole. No marker: ears, and the row of dots for whoever plays without sound.
const RONDA = [[-240, -160], [-80, -160], [-80, 0], [80, 0], [80, 160], [240, 160], [240, -80], [80, -80], [80, -240], [-160, -240]];

function altavoz(M, run) {
  const G = M.G, V = G.vehicles, W = G.world, S = G.story2, talk = new Chatter(M, 13), port = M.places.port || W.places.port, HOLE = 4;
  let stage = '', t = 0, L = [], bad = null, near = null, hold = 0, sus = 0, far = 0, trend = 0, lastD = 0, tip = 20, beat = 0, ear = null, bar = null, wrong = 0, quiet = 0, hp = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, dist = (v) => { const p = M._ppos(); return hyp(p.x - v.position.x, p.z - v.position.z); };
  const lorry = (R, i, h) => { const p = R[i], v = M._spawnVeh('truck', p.x, p.z, h, { color: '#dfe4ea', driver: 'script', locked: true }); if (v) { v.name = v.model = 'Camión de Aldana'; v.arrowY = 0; L.push(v); } return v; };
  const round = (off) => { const R = []; for (let k = 0; k < RONDA.length; k++) { const a = RONDA[(k + off) % RONDA.length], b = RONDA[(k + off + 1) % RONDA.length], n = W.nearestNode(a[0], a[1]), m = W.nearestNode(b[0], b[1]); R.push(...streets(G, n, m).slice(k ? 1 : 0)); } return R; };
  const wander = (v, R, i) => { let k = i; v.autopilot = (c, dt) => { const q = R[k % R.length], d = hyp(c.position.x - q.x, c.position.z - q.z); if (d < 9) k++; V.driveToward(c, q.x, q.z, dt, { maxSpeed: Math.min(11.5, q.v + 2) }); }; };
  // the lorry that sounds is the nearest one: two engines at once would be a riddle nobody can solve
  const listen = (dt) => {
    let b = null, bd = 1e9; for (const v of L) { if (!M._vehOk(v)) continue; const d = dist(v) * (v === near ? 0.85 : 1); if (d < bd) { bd = d; b = v; } } if (b !== near) { near = b; hold = 0; lastD = b ? dist(b) : 0; trend = 0; }
    if (!near) return 999; const d = dist(near), off = near === bad && stage === 'para', r = off ? 0 : 640 + Math.abs(near.speed) * 34 % 420; ear.set(near.position, Math.max(60, r), near === bad ? 0.94 : 0, off ? 0 : 1.25, 12, 330); trend = damp(trend, (lastD - d) / Math.max(dt, 1e-3), 1.6, dt); lastD = d; return d;
  };
  const dots = (sick, dt) => { beat = (beat + dt * 5.2) % 6; const k = beat | 0; let s = ''; for (let i = 0; i < 6; i++) { const c = sick && i === HOLE ? '○' : '●'; s += (i ? ' ' : '') + (i === k ? `{${c}}` : c); } return s; };
  const chase = (v) => { // to the port; from close by he goes the long way round, there is a coffee on it
    const p = v.position; let R = null; if (!bar && hyp(p.x - port.x, p.z - port.z) < 430) { const q = [[-240, -160], [40, 60], [-180, 120], [240, 60]].map(([x, z]) => W.nearestNode(x, z)).filter((n) => n && hyp(n.x - port.x, n.z - port.z) > 400).sort((m, n) => hyp(m.x - p.x, m.z - p.z) - hyp(n.x - p.x, n.z - p.z))[0]; if (q) R = [...streets(G, p, q), ...streets(G, q, port).slice(1)]; }
    R ||= streets(G, p, port); rail(G, v, R, (c) => (stage === 'para' ? 0 : dist(c) > 85 ? 9 : 15.5)); return R; };
  return {
    guests: { Berta: () => ({ arch: 'worker', look: look(G, 'tito'), idle: 'mechanic' }) },
    intro: [
      ['Berta', 'En mayo me trajeron un camión de Aldana. Cojeaba del quinto cilindro.'],
      ['Gael', '¿Lo arreglaste?'],
      ['Berta', 'Lo encontré. El dueño mandó un jamón y se lo llevó cojo.'],
      ['Gael', 'Un jamón por no arreglarlo.'],
      ['Berta', 'Quien paga por no arreglar algo no tiene prisa, niño: tiene miedo. Lleva piezas de fundición y no quiso decirme adónde.'],
      ['Gael', '¿Matrícula?'],
      ['Berta', 'Tiene veinte iguales. Cinco golpes y un hueco. Baja la ventanilla.'],
    ],
    start() {
      run.quiet = true; if (G.audio) G.audio.radioBlocked = true; ear = S.ear; const cp = run.from;
      if (cp) { const q = cp.data, R = streets(G, q, port), h = Math.atan2(R[1].x - R[0].x, R[1].z - R[0].z); bad = lorry(R, 1, h); M._fadeTo(() => { const c = M._spawnVeh('sedan', R[0].x - Math.sin(h) * 30, R[0].z - Math.cos(h) * 30, h, { locked: false }); if (c) M._board(c); }, { then: () => { chase(bad); near = bad; go('sigue'); } }); ear.start('diesel', HOLE); return; }
      const pp = M._ppos(), A = [round(0), round(3), round(6)], far0 = (R) => { let bi = 0, bd = 1e9; for (let i = 0; i < R.length; i++) { const e = Math.abs(hyp(R[i].x - pp.x, R[i].z - pp.z) - 270); if (e < bd) { bd = e; bi = i; } } return bi; };
      const at = [far0(A[0]), Math.floor(A[1].length * 0.35), Math.floor(A[2].length * 0.6)]; A.forEach((R, k) => { const i = at[k], q = R[(i + 1) % R.length], v = lorry(R, i, Math.atan2(q.x - R[i].x, q.z - R[i].z)); if (v) wander(v, R, i + 1); }); bad = L[1] || L[0]; ear.start('diesel', HOLE); go('busca');
    },
    update(dt) {
      if (!stage) return; t += dt; talk.tick(dt); const P = G.player, car = P.vehicle, d = listen(dt); M._goldTarget = null; M._arrowTargets = null;
      if (!M._vehOk(bad)) { M._failStory('El camión ya no cojea: ya no anda'); return; }
      if (stage === 'busca' || stage === 'otra') {
        M.target = null; const k = Math.pow(clamp(1 - (d - 14) / 320, 0, 1), 1.4), close = near && d < 26, sick = near === bad; hold = close ? hold + dt : Math.max(0, hold - dt * 2);
        M.objective = !car ? 'Consigue un {coche}: a pie no se alcanza un camión' : close ? (hold < 1 ? 'Pégate y {escucha}' : `Escucha · ${dots(sick, dt)}`) : `Busca un camión que cojee, {de oído} · ${M._bar(k, 9)} ${k > 0.9 ? 'aquí mismo' : trend > 1.5 ? 'más fuerte' : trend < -1.5 ? 'más flojo' : 'igual'}`;
        if (stage === 'busca' && t > 2) M._sayOnce('a', [['Gael', 'Mi padre me tapaba los ojos y pasaba un coche. «¿Qué le falta?» Y yo tenía ocho años.']]);
        if (stage === 'busca' && d > 80 && (tip -= dt) <= 0) { tip = 26; const p = bad.position, st = W.streetName?.(p.x, p.z), dn = W.districtName?.(p.x, p.z); talk.t = 0; talk.say('pista', 'Berta', [`Me llama un taxista. Uno blanco, echando humo por ${st || dn}. Dice que da pena oírlo.`, `Otro. Por ${dn || st}. Los taxistas llaman todos cuando no hace falta.`, `Levanta el pie, niño. Tu coche también habla, y no te deja oír.`]); }
        if (hold > 4 && !sick) { hold = -4; wrong++; M._say([['Gael', pick(['Éste tiene los seis. Está sano. Qué desperdicio.', 'Seis golpes, seis. Otro blanco con buena salud.'])]]); if (wrong === 1) M._say([['Berta', 'Ya te he dicho que tiene veinte.', 2200]]); }
        if (hold > 3.2 && sick) {
          if (stage === 'busca') { M._sayNow([['Gael', 'Cuatro, y luego un hueco. Es él.'], ['Berta', 'El quinto. Ahora síguelo de lejos. Si el que conduce tiene oído, el tuyo también lo oye.']]); M._checkpoint('El quinto cilindro', { x: bad.position.x, z: bad.position.z }); chase(bad); }
          else M._sayNow([['Gael', 'Ahí estás.']]);
          G.audio?.play?.('checkpoint', { volume: 0.5 }); go(stage === 'busca' ? 'sigue' : 'fin1');
        }
        if (stage === 'otra' && (dist(bad) > 330 || bad.done)) M._failStory('Has seguido al que estaba sano');
        if (stage === 'busca' && t > 420) M._failStory('El camión ha terminado el reparto. Tú, no');
      } else if (stage === 'sigue' || stage === 'fin1') {
        const last = stage === 'fin1', db = dist(bad); near = bad; M.target = bad.position; const h = bad.heading, pp = M._ppos(), ahead = (pp.x - bad.position.x) * Math.sin(h) + (pp.z - bad.position.z) * Math.cos(h) > 2 && db < 40; sus = clamp(sus + (db < 13 ? 0.22 : db < 22 ? 0.09 : ahead ? 0.12 : -0.05) * dt + (G.input?.held?.('horn') && db < 60 ? dt * 0.5 : 0), 0, 1); far = db > 120 ? far + dt : 0;
        M.objective = db > 95 ? 'Se te va: {acércate}' : db < 22 ? `Más {lejos}: te va a ver · Mosqueo ${M._bar(sus, 6)}` : `Síguelo {de lejos} · ${dots(true, dt)}` + (sus > 0.05 ? ` · Mosqueo ${M._bar(sus, 6)}` : '');
        if (sus > 0.5) M._sayOnce('sus', [['Camionero', '¿Y ese qué quiere? Llevo el intermitente puesto desde el martes, ya lo sé.', 2800]]); if (sus >= 1) { M._failStory('El camionero ha llamado a alguien. Por el retrovisor te ha saludado'); return; } if (far > 9) { M._failStory('Has perdido el camión. El ruido, también'); return; }
        const bump = bad.health < hp - 18 && db < 13; hp = bad.health; if (bump) { M._failStory('Seguir a alguien no es darle por detrás'); return; }
        if (!last && t > 24 && bad.k > 3) { // he stops for a coffee and turns the engine off. When it starts again there is another one like it
          const p = bad.position; if (hyp(p.x - port.x, p.z - port.z) < 190) { go('fin1'); return; } go('para'); quiet = 0; M._say([['Gael', 'Se para.']]);
        }
        if (bad.done || hyp(bad.position.x - port.x, bad.position.z - port.z) < 34) {
          go('fin'); M.objective = ''; M.target = null; ear.stop(); const clean = !wrong, pay = run.def.reward + (clean ? 500 : 0); if (P.vehicle) P.vehicle.ctrl.brake = 1;
          M._scene([
            ['Gael', 'Se ha parado. En el puerto. Una nave con un nueve más grande que la puerta.'],
            ['Berta', '¿Y el quinto?'],
            ['Gael', 'Sigue sin entrar.'],
            ['Berta', 'Pues entra tú. Pero de noche, y habiendo cenado.'],
          ], () => M._passStory(pay, [], `De oído · +${formatMoney(pay)}${clean ? ' · Oído fino' : ''}`));
        }
      } else if (stage === 'para') {
        M.target = null; const db = dist(bad); if (Math.abs(bad.speed) < 0.6) quiet += dt; M.objective = quiet < 1 ? 'Está parando: {no le adelantes}' : 'Motor apagado. {Espera} sin acercarte'; if (quiet > 0 && db < 11) { sus += dt * 0.25; if (sus >= 1) { M._failStory('Has aparcado detrás de un hombre que solo quería un café'); return; } } if (db > 170) { M._failStory('Te has ido a mitad del café'); return; }
        if (quiet > 3) M._sayOnce('cafe', [['Gael', 'Lo ha apagado. Un café.'], ['Berta', 'Entonces calla y espera. A ti nunca se te ha dado bien, pero alguna vez será la primera.']]);
        if (quiet > 9 && !bar) { // his twin comes round the corner and both leave together
          const p = bad.position, h = bad.heading, r = streets(G, { x: p.x + Math.sin(h) * 8, z: p.z + Math.cos(h) * 8 }, W.nearestNode(-240, -160)); bar = lorry([{ x: p.x - Math.sin(h) * 13, z: p.z - Math.cos(h) * 13 }], 0, h); for (const v of L) if (v !== bad && v !== bar) { M._later2(0, () => { if (!v.removed) V.remove(v); }); } L = [bad, bar].filter(Boolean); if (bar) rail(G, bar, r, () => (dist(bar) > 85 ? 9 : 14)); M._say([['Gael', 'Otro igual. Claro. Un café siempre se toma con alguien.']]);
        }
        if (quiet > 13) { go('otra'); hold = 0; near = null; chase(bad); G.hud?.help?.('Salen dos camiones iguales. Pégate a uno y {cuenta los golpes}', 6500); }
      }
    },
    cleanup() { ear?.stop(); if (G.audio) G.audio.radioBlocked = false; M._goldTarget = null; for (const v of L) letGo(v, true); },
  };
}

// ================================================================================================ Alas prestadas
// The classic left-hand circuit: take-off to the east, wide turn over the bay (radius 230 m), west along Las Salinas, turn behind
// the airfield and landing to the east again
const ALAS = [
  { x: 470, y: 42, z: 1000, h: HP }, { x: 816, y: 68, z: 918, h: 2.44 }, { x: 828, y: 82, z: 638, h: -2.53 }, { x: 500, y: 90, z: 540, h: -HP },
  { x: 120, y: 90, z: 540, h: -HP }, { x: -260, y: 84, z: 540, h: -HP },
];
const GLIDE = [{ x: -580, y: 70, z: 548, h: -HP - 0.1 }, { x: -815, y: 54, z: 770, h: 0 }, { x: -610, y: 32, z: 998, h: HP }];

function alas(M, run) {
  const G = M.G, A = G.aircraft, N = G.npcs, talk = new Chatter(M, 8), R = AIRPORT.runway;
  let stage = '', t = 0, plane = null, baldo = null, i = 0, hold = 0, off = 0, miss = 0;
  const go = (s) => { stage = run.stage = s; t = 0; if (s !== 'anillos' && s !== 'final') M._hideRings(); };
  const man = (x, z, h, idle) => { M._drop(baldo); baldo = M._spawnPed(x, z, { arch: 'elder', look: look(G, 'baldo'), heading: h, idle }); };
  const say = (k, L, gap) => talk.say(k, 'Prat', L, gap);
  const fly = (x, y, z, h, sp) => { const v = M._spawnVeh('avioneta', x, z, h, { y, heading: h, livery: 0 }); if (!v) return null; A.launch(v, { speed: sp }); M._board(v); G.cameraRig?.snapBehind?.(); return v; };
  return {
    intro: [
      ['Prat', 'Comandante Ulises Prat. Este ojo es de cristal. El otro ve por los dos.'],
      ['Gael', 'Un sobre que olía a queroseno me ha pagado el alquiler seis años. ¿Era usted?'],
      ['Prat', 'Yo no le pago el alquiler ni a mi casera. Queroseno gastan los aviones, las estufas y los faros.'],
      ['Gael', 'Entonces necesito ver desde arriba una carretera que no sale en el mapa.'],
      ['Prat', 'Y yo, unos ojos que me presten la licencia. Suba usted. Yo le hablo desde el suelo.'],
    ],
    places: true,
    start() {
      const cp = run.from?.name, d = G.time.hour; if (d > 19 || d < 7) G.time.hour = 10;
      if (cp === 'Los anillos') { plane = fly(300, 34, 1000, HP, 42); man(250, 966, 0, 'wave'); i = 0; go('anillos'); return; }
      if (cp === 'La final') { plane = fly(-330, 82, 540, -HP, 40); man(-150, 968, 0, 'coverEyes'); i = 0; go('final'); return; }
      const place = () => {
        plane = M._aircraftAt('P1', 'avioneta'); if (plane) plane.arrowY = 3.6;
        M._goto({ x: -186.6, z: 882.5, y: 0, heading: -HP }); man(-184.6, 884.2, -2.2, 'chat');
      };
      M._fadeTo(place, { title: 'PISTA 09', sub: 'La Garza 2, un mecánico de barcos y un comandante en tierra', then: () => { go('sube'); M._sayNow([['Prat', 'La Garza Dos. De usted, por favor. Despega ella: usted estorbe lo justo.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt);
      if (!stage) return;
      if (!M._vehOk(plane)) { M._failStory('De la Garza 2 queda lo que cabe en una carretilla'); return; }
      const v = plane, a = v.air, inn = M._playerIn(v), P = G.player, sp = a.airspeed;
      if (!inn) {
        M._hideCps(); M._hideRings();
        if (!a.onGround && stage !== 'sube') { off += dt; if (off > 0.4) M._failStory('Has saltado. La Garza 2 ha seguido un rato, por educación'); return; }
        M.objective = stage === 'sube' ? 'Sube a la {Garza 2}' : 'Vuelve a la {Garza 2}'; M.target = v.position; M._goldTarget = v;
        if (hyp(P.position.x - v.position.x, P.position.z - v.position.z) > 150) M._failStory('Has dejado la avioneta tirada'); return;
      }
      M._goldTarget = null; off = 0;
      if (stage === 'sube') { go('rodaje'); i = 0; M._say([['Prat', `Gas con {${M._k('gas')}}, poco a poco. Con {${M._k('pedales')}} mueve la cola. Se sale a la pista como se entra en misa: despacio y sin saludar.`]]); }
      else if (stage === 'rodaje') {
        const L = [{ x: -196, z: 946 }, { x: -200, z: 984 }], q = L[i]; M.objective = 'Rueda hasta la {pista}'; M.target = q; M._cp(0, q.x, q.z, undefined, 7);
        if (sp > 17) say('prisa', ['¡Eso es correr, no rodar! ¡Quite gas!', 'Señorita, disculpe usted al caballero. Viene de los barcos.']);
        if (hyp(v.position.x - q.x, v.position.z - q.z) < 9 && ++i >= L.length || v.y > 6) { i = 0; M._hideCps(); go('despega'); M._sayNow([['Prat', `Morro al mar y gas a fondo. Cuando la aguja pase de cien, tire con {${M._k('tirar')}}. A ella se le pide, no se le ordena.`]]); }
      } else if (stage === 'despega') {
        M.objective = sp > (a.rotate || 28) && a.onGround ? '¡Ya! Tira de la {palanca}' : 'Gas a fondo y despega hacia el {mar}'; M.target = { x: 440, z: 1000 }; M._ring(0, ALAS[0]);
        if (a.onGround && v.position.x > 300 && sp < 24) say('corta', ['¡Se acaba el asfalto y sigue siendo usted un coche! ¡Más gas o pare!']);
        if (!a.onGround && a.agl > 14) { i = v.position.x > ALAS[0].x - 20 ? 1 : 0; go('anillos'); M._checkpoint('Los anillos'); M._sayNow([['Gael', 'Comandante. No oigo nada roto.'], ['Prat', 'Eso que nota es el miedo. Es un instrumento más: se mira y se sigue. Seis anillos, hijo.']]); }
      } else if (stage === 'anillos') {
        const q = ALAS[i]; M.objective = `Pasa por los {anillos} (${i}/6)`; M.target = q; M._ring(0, q); M._ring(1, ALAS[i + 1], { color: '#ffffff', fill: false });
        const hit = M._through(q, 15, miss < 2 ? 55 : 0);
        if (hit === 2) { miss++; i++; if (i < 6) M._sayNow([['Prat', miss > 1 ? 'Ese también por fuera. Al próximo entra usted o vuelve andando.' : 'Por fuera. Con un ojo lo he visto dentro. Con el otro, no.']]); }
        if (hit === 1) {
          i++; G.audio?.play?.('checkpoint'); M.burst.emit(q.x, q.y, q.z, 30, '#2de2e6', 10, 4);
          if (i < 6) say('bien', ['¡Dentro! La señorita está hoy de un humor excelente.', 'Mire qué obediente. Y eso que es obstinada.', 'Lo azul, abajo. Mientras siga abajo, vamos bien.', 'Las Salinas. Ahí aterricé una vez en un bautizo. Me guardaron tarta.', 'Uno más. Desde aquí no se le nota que no sabe.'], 2);
        }
        if (hit) {
          if (i >= 6) { i = 0; go('final'); M._checkpoint('La final'); man(-150, 968, 0, 'coverEyes'); M._say([['Prat', 'Fin de los anillos. Subir es voluntario; bajar, no. Recto, a la izquierda y enfile la pista.'], ['Prat', 'Yo me tapo el ojo bueno. El otro ya ha visto bastante.']]); }
        }
        if (a.onGround && t > 6) say('suelo', ['¿Ya está en el suelo? Si no habíamos empezado.']);
      } else if (stage === 'final') {
        const land = i >= GLIDE.length || a.onGround;
        if (!land) { const q = GLIDE[i]; M.objective = `Da la vuelta y enfila la {pista} (${i}/3)`; M.target = q; M._ring(0, q, { r: 16, color: '#ffd23f' }); M._ring(1, GLIDE[i + 1], { r: 14, color: '#ffffff', fill: false }); if (M._through(q, 18, 70)) { i++; G.audio?.play?.('checkpoint'); if (i === 1) M._say([['Prat', `Quite gas con {${M._k('menos')}}. El morro, un dedo por debajo del horizonte. Un dedo suyo, no mío.`]]); if (i === 3) M._say([['Prat', 'Ahora ya no le hablo yo. Ahora le habla ella.']]); } }
        else {
          M._hideRings(); const on = v.position.x > R.x0 - 10 && v.position.x < R.x1 + 14 && Math.abs(v.position.z - R.z) < R.width / 2 + 6;
          M.objective = a.onGround ? (on ? '{Frena} hasta parar del todo' : 'Eso no es la {pista}. Vuelve al asfalto') : 'Aterriza en la {pista}, con mimo'; M.target = { x: on ? v.position.x + 60 : -340, z: R.z };
          if (!a.onGround && a.vy < -5 && a.agl < 40) say('caes', ['¡Eso no es bajar! ¡Eso es caerse con ruedas!', '¡Arriba el morro! ¡La pista no se va a apartar!'], 5);
          if (!a.onGround && v.position.x > 420 && i >= 3) { i = 0; M._say([['Prat', '¿De largo? Los buenos dan otra vuelta. Los otros rellenan un informe. Por la izquierda.']]); }
          hold = a.onGround && on && sp < 1.4 ? hold + dt : 0;
          if (hold > 0.8) {
            go('charla'); const k = Math.sin(v.heading), c = Math.cos(v.heading); M._fadeTo(() => { P.exitVehicle?.(true); M._goto({ x: v.position.x + c * 5.5, z: v.position.z - k * 5.5, y: 0, heading: v.heading + HP }); man(v.position.x + c * 7.6, v.position.z - k * 7.6, 0, 'coverEyes'); if (baldo) N.faceTo(baldo, P.position.x, P.position.z); }, {
              then: () => { M._later2(2.6, () => M._pose(baldo, 'chat')); M._scene([
                ['Prat', '¿Ya puedo mirar?'], ['Gael', 'Ya. El tercer cilindro va rico de mezcla.'],
                ['Prat', '¿Eso lo ha oído usted? ¿Desde dentro? El último que me lo dijo se llamaba como usted.'],
                ['Gael', '¿Cuándo?'],
                ['Prat', 'Ahí está lo malo, hijo. El invierno pasado. Compró queroseno y no quiso factura.'],
              ], () => M._passStory(run.def.reward, [], undefined), { Prat: baldo }); },
            });
          }
        }
      } else if (stage === 'charla') { M.objective = ''; M.target = null; return; }
      if (!a.onGround) {
        if (a.stalled) say('perdida', ['¡Se le cae la señorita! ¡Morro abajo y gas!', '¡Abajo el morro! ¡El aire se gana corriendo!'], 6);
        else if (Math.abs(a.bank) > 1.0) say('tumbo', ['¡Enderece, que no es un tiovivo!', 'Con esa inclinación perdí yo un sombrero.'], 9);
        else if (a.agl < 9 && stage === 'anillos') say('bajo', ['¡Que le está leyendo la matrícula a los taxis! ¡Suba!'], 9);
      }
    },
    cleanup() { M._goldTarget = null; if (plane && !plane.removed) { plane.missionCar = false; } },
  };
}

// ================================================================================================ Azotea con vistas
const BLUFF = [
  { q: '¿Inspector de ascensores? No me consta ninguna visita.', o: [['De eso se trata. Si avisamos, los arreglan.', 1], ['Es una sorpresa. ¿No es hoy el cumpleaños?', 0], ['¿Y le consta que el ascensor baja?', 1]], bad: 'Aquí nadie cumple años en horario de oficina.' },
  { q: '¿Con chaqueta de mecánico?', o: [['Es la moda en Róterdam.', 0], ['El que llevaba corbata se enganchó el lunes.', 1], ['Los ascensores no miran la ropa. Miran el peso.', 1]], bad: 'Esto no es Róterdam. Aquí llevamos corbata.' },
  { q: 'Una comprobación de rutina: ¿cuántas plantas tiene la torre?', o: [['Veinte.', 0], ['Sesenta y cuatro. Y ningún botón pone trece.', 1], ['Las que quepan en el botón.', 0]], bad: 'Un inspector lo sabría. Lo sabe hasta el de las pizzas.' },
];

function tejados(M, run) {
  const G = M.G, I = G.interiors, N = G.npcs, W = G.world, talk = new Chatter(M, 11);
  const pad = W.helipads.find((p) => p.id === 'valcarcel'), hosp = W.helipads.find((p) => p.id === 'hospital'), hut = W.doorById('valcarcel_azotea'), hHut = W.doorById('hospital_azotea');
  const desk = I.spot('valcarcel', 0, 10.2, 0), key = I.spot('valcarcel', 2.6, 8.35, 0, 0, { floor: 'piso' });
  let stage = '', t = 0, q = 0, doubt = 0, sec = null, look0 = 0, turn = 3, facing = false, seen = 0, take = 0, cool = 0, chispa = null, heli = null, guards = [], came = false, nurse = null, bag = 0, asked = 0;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const roof = { lift: true, x: hut.ox, z: hut.oz + 0.6, y: hut.y, heading: hut.heading };
  const girl = (x, z, y, idle) => { M._drop(chispa); chispa = M._spawnPed(x, z, { y, arch: 'casual', look: look(G, 'chispa'), idle, health: 200 }); if (chispa) chispa.arrowY = 2.5; return chispa; };
  const chopper = () => { heli = M._aircraftAt('valcarcel', 'heli'); if (heli) heli.arrowY = 4; };
  const ask = () => {
    const B = BLUFF[q], clerk = I.room?.peds.find((p) => p.room?.name === 'Recepción'), pp = G.player.position;
    if (clerk) { // over his shoulder, beside the panel
      const c = clerk.position, dx = c.x - pp.x, dz = c.z - pp.z, l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l; run.cam = 1; G.player.heading = Math.atan2(dx, dz); N.faceTo?.(clerk, pp.x, pp.z);
      G.cameraRig?.setCinematic?.(new THREE.Vector3(pp.x - ux * 1.5 + uz * 1.3, pp.y + 1.75, pp.z - uz * 1.5 - ux * 1.3), new THREE.Vector3(c.x - uz * 0.2, c.y + 0.75, c.z + ux * 0.2), 46, q === 0);
    }
    M._ask({ who: 'Recepción', text: `«${B.q}»`, options: B.o.map(([label], i) => ({ id: String(i), label })), onPick: (id) => {
      const ok = id !== null && B.o[+id][1];
      if (!ok) { doubt++; G.audio?.play?.('fail', { volume: 0.4 }); M._say([['Recepción', B.bad]]); if (doubt >= 2) { M._failStory('Seguridad te acompaña a la calle. Por la escalera'); return; } } else G.audio?.play?.('checkpoint', { volume: 0.5 });
      if (++q < BLUFF.length) M._later2(ok ? 0.5 : 2.8, () => { if (run === M.run && stage === 'cuento') ask(); });
      else { G.cameraRig?.clearCinematic?.(); run.cam = 0; go('planta'); M._sayNow([['Recepción', 'Está bien. La llave de la azotea la guarda Dirección, en la veinte. Y dígale al ascensor que deje los boleros.']]); }
    } });
  };
  // the "Azotea" button of the lift wants the key
  const lockRoof = () => { const m = Object.getPrototypeOf(I).menu; I.menu = function (title, sub, items) { return m.call(this, title, sub, stage === 'azotea' ? items : items.map((it) => (/azotea/i.test(it.label) && this.room?.door.id === 'valcarcel' ? { label: 'Azotea (con llave)', desc: 'La cerradura brilla: se usa más que el ascensor.', act: () => { this.closeMenu(); this.say(null, 'Pide llave. Cómo no.'); } } : it))); }; };
  const meet = () => {
    girl(roof.x + 4.5, roof.z + 3.5, hut.y, 'chat'); chopper(); go('charla');
    M._scene([
      ['Sami', 'Cuarenta y un minutos, Gael. No es un reproche, es un dato. Tengo frío y tengo los papeles.'],
      ['Gael', '¿Qué ponen?'],
      ['Sami', 'Luego. Suben tres de seguridad y vienen andando. Si corrieran, tendrían dudas.'],
      ['Gael', 'Pues nos vamos en eso.'],
      ['Sami', 'Vale. Vale, vale, vale. La otra vez me mareé en silencio. Quiero que conste.'],
      ['Gael', 'Consta en la alfombrilla.'],
    ], () => {
      M._checkpoint('La azotea'); go('heli'); run.quiet = true; if (chispa) M._follow(chispa, { near: 2.2 });
      M._timerStart(28, 'SUBE SEGURIDAD', () => {
        if (stage !== 'heli') return; G.audio?.play?.('door', { position: G.player.position });
        guards = [0, 1, 2].map((i) => M._spawnPed(hut.ox + (i - 1) * 0.9, hut.oz + 0.4 + i * 0.4, { y: hut.y, arch: 'guard', health: 90, idle: 'stand' })).filter(Boolean); for (const p of guards) { p.arrowY = 2.5; M._hostile(p); }
        M._say([['Seguridad', '¡Alto! ¡Esta azotea es solo para directivos!', 2600]]);
      });
    }, { Sami: chispa });
  };
  return {
    intro: [
      ['Sami', 'Gael, soy Sami. Hablo bajo porque estoy en la azotea de la Torre Aldana. Y porque no debería.'],
      ['Gael', '¿Qué haces ahí?'],
      ['Sami', 'Colgar una antena. Legalmente, una antena es una opinión. Y de paso he entrado en su red.'],
      ['Sami', 'Tengo las fichas de sus pilotos de pruebas. Lo que no tengo es salida: la puerta pide llave por los dos lados.'],
      ['Gael', 'Voy. ¿Quién soy?'],
      ['Sami', 'Inspector de ascensores. Sesenta y cuatro plantas. No improvises: se te da bien, y es peor.'],
    ],
    start() {
      I.unlocked.add('valcarcel'); lockRoof(); const cp = run.from?.name;
      if (cp === 'La azotea') { M._goto(roof); meet(); return; }
      if (cp === 'El vuelo') { M._goto(roof); chopper(); girl(pad.x + 3, pad.z, pad.y, 'stand'); if (heli) { M._board(heli); N.seatPed(chispa, heli, 0); } go('vuelo'); return; }
      go('entra');
    },
    update(dt) {
      t += dt; talk.tick(dt); const P = G.player, pp = P.position, sp = W.space?.id;
      if (stage === 'entra') {
        M.objective = 'Entra en la {Torre Aldana} y habla con recepción';
        if (M._goal(desk, { r: 1.5, foot: true })) { M._hideCps(); go('cuento'); M.objective = 'Eres el {inspector de ascensores}. Que se lo crean'; M._say([['Gael', 'Buenas. Ascensores. Me han dicho que uno se queja.', 2600]]); M._later2(2.2, () => { if (run === M.run && stage === 'cuento') ask(); }); }
      } else if (stage === 'cuento') { if (!M.choice && t > 9 && sp !== 'valcarcel') { go('entra'); q = 0; } }
      else if (stage === 'planta') {
        M.objective = 'Sube en el {ascensor} a la planta 20 y busca la llave de la azotea'; M._goal(key, { r: 1.0 });
        if (sp === 'valcarcel@piso' && I.room) { sec = I.room.peds.find((p) => p.room?.name === 'Secretario') || null; if (sec) { look0 = sec.homeH ?? sec.heading; sec.room.fixed = true; } go('llave'); M._sayNow([['Gael', 'La llave, en la mesa del jefe. Entre ella y yo, un secretario con teléfono.', 3600]]); G.hud?.help?.('Acércate a la mesa solo cuando el secretario mire {hacia la ventana}', 5500); }
      } else if (stage === 'llave') {
        if (sp !== 'valcarcel@piso') { go('planta'); return; }
        // the secretary turns from the window to the room and back
        cool = Math.max(0, cool - dt); if ((turn -= dt) <= 0) { facing = !facing; turn = facing ? 2.6 : 4.4; if (facing) G.audio?.play?.('step', { volume: 0.6 }); }
        if (sec && !sec.removed) { const h = facing ? Math.atan2(key.x - sec.position.x, key.z - sec.position.z) : look0 + 0; const w = facing ? h : Math.atan2(sec.position.x - key.x, sec.position.z - key.z); sec.heading += wrapAngle(w - sec.heading) * Math.min(1, dt * 7); }
        const d = hyp(pp.x - key.x, pp.z - key.z), warn = !facing && turn < 1.1; take = d < 1.5 && !facing ? take + dt : 0;
        M.objective = d < 1.5 && !facing ? `Cogiendo la {llave}... ${M._bar(take / 1.8, 6)}` : `Coge la {llave} · Secretario: ${facing ? '¡te mira!' : warn ? 'se gira...' : 'de espaldas'} · Avisos ${seen}/3`; M._goal(key, { r: 1.0, color: facing ? '#ff3048' : warn ? '#ffd23f' : '#3ddc84' });
        if (facing && d < 3.0 && cool <= 0 && sec && sec.alive) {
          cool = 3.4; seen++; take = 0; M._say([['Secretario', ['¿Busca algo? El ascensor queda al otro lado.', 'Otra vez usted. La mesa ni sube ni baja.', '¡Seguridad! ¡El de los ascensores está inspeccionando un cajón!'][Math.min(2, seen - 1)], 2600]]); G.audio?.play?.('fail', { volume: 0.3 });
          if (seen >= 3) { M._failStory('El secretario ha llamado a seguridad'); return; }
        }
        if (take > 1.8) { G.audio?.play?.('keys'); G.audio?.play?.('pickup'); G.hud?.notify?.('Tienes la {llave de la azotea}', 2400); M._hideCps(); go('azotea'); M._sayNow([['Gael', 'La tengo. Al lado, una bujía vieja en una peana. Quién le pone peana a una bujía.', 2600]]); }
      } else if (stage === 'azotea') {
        M.objective = 'Sube en el {ascensor} a la {azotea}'; M._goal(roof, { r: 1 });
        if (!sp && pp.y > hut.y - 3 && !I.busy) meet();
      } else if (stage === 'heli') {
        if (!M._vehOk(heli)) { M._failStory('El helicóptero está destrozado'); return; }
        if (!chispa?.alive) { M._failStory('Sami ha caído'); return; }
        M.objective = 'Sube al {Tábano} con Sami'; M.target = heli.position; M._goldTarget = heli; M._arrowTargets = guards.filter((p) => p.alive && !p.removed);
        if (pp.y < hut.y - 8 && !P.vehicle) { M._failStory('Has bajado sin Sami. Por el lado rápido'); return; }
        if (M._playerIn(heli)) {
          const d = hyp(chispa.position.x - heli.position.x, chispa.position.z - heli.position.z);
          if (heli.y > pad.y + 7 && !came) { M._failStory('Te has dejado a Sami en la azotea'); return; }
          M._goldTarget = chispa; M.objective = 'Espera a {Sami}'; if (chispa.controller) chispa.controller = (e) => { const m = e.ai.move || (e.ai.move = {}); m.x = heli.position.x + 1.9; m.z = heli.position.z; m.speed = 6; e.ai.aim = null; };
          if (d < 3.2 || t > 25 && d < 12) {
            chispa.controller = null; came = N.seatPed(chispa, heli, 0); G.audio?.play?.('door'); M._timerStop(); M._goldTarget = null; M._arrowTargets = null; go('vuelo'); M._checkpoint('El vuelo');
            M._say([['Sami', '¡No tengo miedo, tengo datos! ¡Y los datos son que ARRIBA!'], ['Gael', '¿Adónde?'], ['Sami', 'A la azotea del Hospital San Rafael. Mi emisora vive allí. Y mi madre trabaja debajo.']]);
          }
        }
      } else if (stage === 'vuelo') {
        if (!M._vehOk(heli)) { M._failStory('El helicóptero está destrozado'); return; }
        const d = hyp(heli.position.x - hosp.x, heli.position.z - hosp.z);
        if (!M._playerIn(heli)) { M.objective = 'Vuelve al {Tábano}'; M.target = heli.position; M._goldTarget = heli; if (!heli.air.onGround || hyp(pp.x - heli.position.x, pp.z - heli.position.z) > 60) M._failStory('Has dejado a Sami solo con los mandos'); return; }
        M._goldTarget = null; M._cp(0, hosp.x, hosp.z, undefined, 6, hosp.y); M.target = hosp;
        for (const p of guards) if (!p.removed && heli.y > pad.y + 30) M._drop(p);
        M.objective = 'Aterriza en el tejado del {hospital}' + (d < 90 ? ` · baja ${Math.max(0, Math.round(heli.y - hosp.y))} m` : '');
        if (t > 11) talk.say('chat', 'Sami', ['Desde aquí la ciudad parece ordenada. Mentira: yo la oigo de noche.', 'Mira, Altamira. Ni una luz en cinco villas. Eso es que hay alguien.', 'He contado los tornillos de este helicóptero. ¿Quieres saber cuántos o mejor no?', 'Despacio, que debajo hay gente enferma. Y mi madre, que está sana.'], 13);
        if (heli.air.onGround && d < 7.5 && Math.abs(heli.y - hosp.y) < 1.6) {
          M._hideCps(); go('bolsa'); N.unseatPed(chispa); M._say([['Sami', '¡Dos minutos! ¡Enciendo, copio y bajo! ¡Que conste la hora!', 2800]]);
          M._runPath(chispa, [{ x: hHut.ox, z: hHut.oz, r: 1.4 }], { speed: 5.5, onEnd: () => { G.audio?.play?.('door'); chispa.controller = (e) => { e.ai.move = null; }; bag = 1; chispa.hid = true; N._show?.(chispa, false); } });
        } else if (heli.air.onGround && d < 40 && heli.y < hosp.y - 5) talk.say('calle', 'Sami', ['¡En la calle no! ¡En la azotea! ¡En la calle multan!'], 8);
      } else if (stage === 'bolsa') {
        M.objective = 'Espera a que {Sami} copie las fichas'; M.target = null;
        if (!chispa || !chispa.alive) { M._failStory('Sami ha caído'); return; }
        if (hyp(pp.x - hosp.x, pp.z - hosp.z) > 45 || pp.y > hosp.y + 25) { M._failStory('Te has ido sin Sami. Y sin lo que sabía'); return; }
        if (t > 3.5 && !nurse) { nurse = M._spawnPed(hHut.ox + 1.2, hHut.oz, { y: hHut.y, arch: 'nurse', idle: 'argue' }); if (nurse) M._runPath(nurse, [{ x: hosp.x - 5.5, z: hosp.z + 2.4, r: 1 }], { speed: 3.2, onEnd: () => { nurse.controller = (e) => { e.ai.move = null; e.ai.aim = G.player.position; }; } }); }
        if (nurse && !asked && (t > 9 || hyp(nurse.position.x - (hosp.x - 5.5), nurse.position.z - (hosp.z + 2.4)) < 1.2)) {
          asked = 1; run.cam = 1; G.cameraRig?.setCinematic?.(new THREE.Vector3(hosp.x - 2.3, hosp.y + 1.75, hosp.z + 4.4), new THREE.Vector3(hosp.x - 5.5, hosp.y + 0.75, hosp.z + 2.3), 48, true);
          M._ask({ who: 'Enfermera Haddad', text: '«¿Tú eres el que sube a mi hijo a los tejados?»', options: [{ id: 'a', label: 'Yo soy el que lo baja.' }, { id: 'b', label: 'Señora, su hijo es muy prudente.' }, { id: 'c', label: '¿Es usted la oyente número doce?' }], onPick: (id) => {
            asked = 2; run.cam = 0; G.cameraRig?.clearCinematic?.(); M._sayNow([['Enfermera Haddad', { a: 'Pues bájelo más a menudo. Y que cene.', b: 'Mi hijo metió los dedos en el enchufe dos veces. La segunda, para comprobarlo.', c: 'La trece. La doce es mi hermana, que la pone por pena.' }[id] || 'No habla mucho. Mejor. Para eso ya está él.', 3400]]); t = Math.max(t, 11);
          } });
        }
        if (bag === 1 && asked === 2 && t > 14.5) {
          bag = 2; N._show?.(chispa, true); G.audio?.play?.('door'); go('salida');
        }
      } else if (stage === 'salida') {
        M.objective = ''; if (t < 0.3) return; go('fin');
        M._fadeTo(() => {
          P.exitVehicle?.(true); M._goto({ x: hosp.x - 4.2, z: hosp.z - 1, y: hosp.y, heading: PI }); girl(hosp.x - 4.2, hosp.z - 3.2, hosp.y, 'chat'); if (chispa) N.faceTo(chispa, P.position.x, P.position.z);
        }, { then: () => M._scene([
          ['Sami', 'Buscan piloto de pruebas. Este año han gastado dos.'],
          ['Gael', '¿Gastado?'],
          ['Sami', 'Uno no volvió a coger el teléfono. La otra tardó un muro en parar. En las dos fichas pone lo mismo: «8.200. Sin aviso».'],
          ['Gael', '¿Y eso de al lado?'],
          ['Sami', 'Un plano. Con la letra de tu padre, la que me enseñaste. Gael... Hacen una prueba el jueves. Contra Irene Vidal.'],
        ], () => M._passStory(run.def.reward, []), { Sami: chispa }) });
      }
    },
    cleanup() { delete I.menu; I.unlocked.delete('valcarcel'); if (sec?.room) sec.room.fixed = false; M._goldTarget = null; for (const p of guards) if (!p.removed && p.alive) { N.calm?.(p); p.hostile = false; } if (chispa && !chispa.removed) M._drop(chispa); },
  };
}

// ================================================================================================ shared by the second half
// PROPS: small things that only the missions need. Each one is a single mesh with vertex colours and they share one material, so
// a prop costs one draw while it is out and nothing otherwise. Built once in Story2.init, lent with S.put(name, x, y, z, heading).
export const tint = (list) => { // [[geometry, colour, [x, y, z], [rx, ry, rz], scale]] -> one geometry
  const G0 = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [geo, col, p = [0, 0, 0], r = [0, 0, 0], s = 1] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, a = new Float32Array(n * 3); c.set(col);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    m.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(r[0], r[1], r[2], 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)); G0.push(g.applyMatrix4(m));
  }
  const N = G0.reduce((k, g) => k + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(N * 3); let o = 0; for (const g of G0) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  out.computeBoundingSphere(); return out;
};
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b), tor = (r, t, a = 10, b = 28, arc = TAU) => new THREE.TorusGeometry(r, t, a, b, arc);
const PROPS = {
  // table for two under a parasol: the last garden of the five
  mesa() {
    const L = [[cyl(0.72, 0.8, 0.7, 22), '#f6f1e6', [0, 0.37, 0]], [cyl(0.74, 0.74, 0.03, 22), '#ffffff', [0, 0.735, 0]], [cyl(0.03, 0.03, 2.6, 8), '#c9b48a', [0, 1.3, 0]], [cyl(0.05, 1.75, 0.55, 8), '#14b8a6', [0, 2.5, 0]], [cyl(0.02, 0.9, 0.29, 8), '#f6f1e6', [0, 2.64, 0]]];
    for (const s of [-1, 1]) L.push([box(0.46, 0.06, 0.46), '#e8d9b8', [0, 0.45, s * 1.12]], [box(0.46, 0.55, 0.05), '#e8d9b8', [0, 0.76, s * 1.34]], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.04, 0.44, 0.04), '#8a6a45', [a * 0.2, 0.22, s * 1.12 + b * 0.2]]), [cyl(0.15, 0.11, 0.025, 18), '#ffffff', [0, 0.765, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [0.04, 0.795, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [-0.05, 0.795, s * 0.4]], [cyl(0.035, 0.02, 0.1, 10), '#b0174f', [0.24, 0.84, s * 0.3]]);
    return L;
  },
  // what the other four gardens hide: a barrier, a timing hut, braking marks, an engine on a crane. All looked at from above
  garita() {
    const L = [[box(1.5, 0.1, 1.5), '#8d8f92', [0, 0.05, 0]], [box(1.3, 1.0, 1.3), '#e9edf2', [0, 0.6, 0]], [box(1.26, 0.85, 1.26), '#23333d', [0, 1.52, 0]], [box(1.75, 0.12, 1.75), '#c3ccd6', [0, 2.0, 0]], [cyl(0.05, 0.05, 0.5, 6), '#33363c', [0.6, 2.3, 0.6]], [ball(0.12, 8, 6), '#ff9f1c', [0.6, 2.58, 0.6]], [box(0.34, 1.05, 0.34), '#33363c', [1.5, 0.52, 0.4]]];
    for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) L.push([box(0.09, 0.9, 0.09), '#e9edf2', [x, 1.52, z]]); for (let i = 0; i < 8; i++) L.push([box(0.62, 0.12, 0.09), i % 2 ? '#d8322b' : '#f7f7f4', [1.75 + i * 0.6, 1.02, 0.4]]);
    L.push([box(6.5, 0.03, 4.2), '#3c3f44', [4.4, 0.02, 2.6]], [box(6.5, 0.035, 0.14), '#f2f2ee', [4.4, 0.025, 4.4]], [box(1.1, 0.75, 0.05), '#f7f7f4', [-1.6, 1.5, 0.6]], [box(0.9, 0.12, 0.06), '#33363c', [-1.6, 1.62, 0.61]], [box(0.07, 1.2, 0.07), '#55595f', [-1.6, 0.6, 0.6]]); return L;
  },
  crono() {
    const L = [[box(2.6, 2.0, 1.7), '#e9edf2', [0, 1.35, 0]], [box(2.7, 0.1, 1.8), '#c3ccd6', [0, 2.4, 0]], [box(1.9, 0.75, 0.05), '#23333d', [-0.1, 1.65, 0.86]], [cyl(0.03, 0.045, 3.2, 6), '#55595f', [0.9, 4.0, -0.5]], [box(1.0, 0.04, 0.04), '#55595f', [0.9, 5.3, -0.5]], [box(0.7, 0.04, 0.04), '#55595f', [0.9, 4.9, -0.5]], [cyl(0.42, 0.1, 0.16, 16), '#f7f7f4', [-0.7, 2.75, 0], [0.7, 0, 0]], [box(1.6, 0.62, 0.14), '#15171b', [0, 2.85, 0.5]]];
    for (const x of [-0.9, 0.9]) L.push([tor(0.24, 0.1, 8, 16), '#1c1d20', [x, 0.3, 0.8]], [tor(0.24, 0.1, 8, 16), '#1c1d20', [x, 0.3, -0.8]]); for (let i = 0; i < 5; i++) L.push([box(0.2, 0.36, 0.03), '#ff4a3a', [-0.56 + i * 0.28, 2.85, 0.58]]);
    L.push([box(9, 0.03, 4.4), '#3c3f44', [0, 0.02, 4.2]], [box(0.5, 0.036, 4.4), '#f7f7f4', [0, 0.025, 4.2]], [cyl(0.03, 0.03, 1.0, 6), '#33363c', [0.6, 0.5, 1.8]], [box(0.22, 0.16, 0.3), '#d8322b', [0.6, 1.06, 1.8]], [box(0.46, 0.05, 0.46), '#d8322b', [-1.0, 0.46, 1.6]], [box(0.46, 0.5, 0.05), '#d8322b', [-1.0, 0.75, 1.38]], [box(0.05, 0.46, 0.4), '#55595f', [-1.2, 0.23, 1.6]], [box(0.05, 0.46, 0.4), '#55595f', [-0.8, 0.23, 1.6]]); return L;
  },
  frenada() {
    const L = [[box(12, 0.03, 7), '#3c3f44', [0, 0.02, 0]]]; for (const o of [0, 0.95]) for (let i = 0; i < 12; i++) { const a = i / 12 * 1.35; L.push([box(0.95, 0.036, 0.3), '#17181b', [-5.4 + Math.sin(a) * 8.6 + o * Math.sin(a), 0.026, -3.2 + (1 - Math.cos(a)) * 7 + o * Math.cos(a)], [0, -a * 0.86, 0]]); }
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) L.push([tor(0.36, 0.17, 8, 14), (i + k) % 2 ? '#f2f2ee' : '#d8322b', [-3.2 + i * 0.78, 0.18 + k * 0.33, 4.0], [HP, 0, 0]]);
    for (let i = 0; i < 6; i++) L.push([box(0.9, 0.05, 0.5), i % 2 ? '#d8322b' : '#f7f7f4', [-5.4 + i * 0.9, 0.04, 3.4]]); return L;
  },
  motor() {
    const L = [[box(0.14, 0.14, 2.6), '#d8322b', [-0.55, 0.16, 0.5]], [box(0.14, 0.14, 2.6), '#d8322b', [0.55, 0.16, 0.5]], [box(1.3, 0.16, 0.16), '#d8322b', [0, 0.18, -0.75]], [box(0.18, 2.3, 0.18), '#d8322b', [0, 1.3, -0.7]], [box(0.14, 0.16, 2.3), '#d8322b', [0, 2.5, 0.3], [-0.12, 0, 0]], [cyl(0.06, 0.06, 1.4, 8), '#55595f', [0, 1.75, -0.2], [0.75, 0, 0]], [cyl(0.02, 0.02, 0.7, 5), '#33363c', [0, 2.2, 1.25]]];
    L.push([box(0.62, 0.5, 1.0), '#8b9198', [0, 1.45, 1.25]], [box(0.5, 0.2, 0.96), '#c3ccd6', [0, 1.78, 1.25]], [box(0.4, 0.26, 0.8), '#3b3f45', [0, 1.1, 1.25]], [cyl(0.15, 0.15, 0.08, 16), '#55595f', [0, 1.35, 1.8], [HP, 0, 0]], [box(0.86, 0.06, 0.8), '#b4502f', [0.02, 1.92, 1.08]], [box(0.05, 0.62, 0.8), '#b4502f', [0.44, 1.62, 1.08], [0, 0, 0.09]], [box(0.05, 0.42, 0.8), '#a04527', [-0.42, 1.72, 1.08], [0, 0, -0.09]]);
    for (const x of [-0.55, 0.55]) for (const z of [-0.7, 1.7]) L.push([cyl(0.09, 0.09, 0.08, 10), '#1c1d20', [x, 0.09, z], [0, 0, HP]]); for (let i = 0; i < 6; i++) L.push([cyl(0.035, 0.035, 0.16, 8), '#c8743a', [0.36, 1.62, 0.88 + i * 0.15], [0, 0, HP]]);
    L.push([box(4.6, 0.05, 3.6), '#a9a59b', [0, 0.02, 0.6]], [box(1.5, 0.8, 0.6), '#4a5563', [-1.6, 0.42, -0.8]], [box(1.6, 0.05, 0.7), '#8a6a45', [-1.6, 0.85, -0.8]]); return L;
  },
  // two cactuses: a real one with a flower and a plastic one with a price tag. Local x: -0.0 each at its own prop
  cactus() { return [[cyl(0.09, 0.07, 0.13, 14), '#c8553d', [0, 0.065, 0]], [cyl(0.055, 0.06, 0.22, 10), '#3f8f4f', [0, 0.23, 0]], [ball(0.056, 10, 8), '#3f8f4f', [0, 0.34, 0]], [cyl(0.024, 0.024, 0.09, 8), '#3f8f4f', [0.07, 0.25, 0], [0, 0, -1.2]], [cyl(0.024, 0.026, 0.08, 8), '#3f8f4f', [0.105, 0.29, 0]], [ball(0.045, 8, 6), '#ff3d8b', [0, 0.4, 0]], [ball(0.02, 6, 5), '#ffd23f', [0, 0.44, 0]], [cyl(0.045, 0.04, 0.1, 14), '#f4efe2', [0.26, 0.05, 0.03]]]; },
  plastico() { return [[cyl(0.09, 0.07, 0.13, 14), '#f4f4f4', [0, 0.065, 0]], [cyl(0.05, 0.055, 0.26, 8), '#19d37a', [0, 0.25, 0]], [ball(0.05, 8, 6), '#19d37a', [0, 0.38, 0]], [cyl(0.022, 0.022, 0.1, 6), '#19d37a', [-0.07, 0.27, 0], [0, 0, 1.2]], [box(0.09, 0.06, 0.004), '#ffd23f', [0.07, 0.17, 0.07], [0, 0.3, 0.2]]]; },
  sobre() { return [[box(0.34, 0.025, 0.24), '#d9a95b', [0, 0.013, 0]], [cyl(0.03, 0.03, 0.012, 14), '#b0174f', [0, 0.03, 0.02]]]; },
  caja() { return [[box(1.1, 0.8, 0.8), '#a9743f', [0, 0.4, 0]], [box(1.14, 0.1, 0.84), '#5a3a22', [0, 0.18, 0]], [box(1.14, 0.1, 0.84), '#5a3a22', [0, 0.62, 0]], [box(0.5, 0.26, 0.02), '#ff3d8b', [0, 0.4, 0.41]]]; },
  tela() { const g = ball(1.7, 16, 6); const h = new THREE.SphereGeometry(1.7, 16, 6, 0, TAU, 0, 1.25); void g; const L = [[h, '#ff3d8b', [0, 1.9, 0]]]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; L.push([cyl(0.012, 0.012, 2.0, 4), '#f4f4f4', [Math.sin(a) * 0.95, 1.55, Math.cos(a) * 0.95], [Math.cos(a) * 0.62, 0, -Math.sin(a) * 0.62]]); } return L; },
  bengala() { return [[cyl(0.55, 0.62, 0.34, 14), '#e8243c', [0, 0.05, 0]], [cyl(0.09, 0.09, 0.9, 8), '#f4f1ea', [0, 0.6, 0]], [ball(0.17, 10, 8), '#ffd9a0', [0, 1.1, 0]]]; },
  cuerda() { const L = [[cyl(0.022, 0.022, 1, 6), '#e8d9b8', [0, 0.5, 0]]]; return L; },
  eslinga() { return [[tor(0.26, 0.035, 8, 20), '#ff8b3d', [0, 0, 0], [HP, 0, 0]], [cyl(0.012, 0.012, 0.75, 4), '#e8d9b8', [0.13, 0.36, 0], [0, 0, 0.35]], [cyl(0.012, 0.012, 0.75, 4), '#e8d9b8', [-0.13, 0.36, 0], [0, 0, -0.35]]]; },
  flamenco() {
    const p = '#ff6fa3', L = [[tor(1.15, 0.42, 12, 32), p, [0, 0.12, 0], [HP, 0, 0], [1, 1.25, 1]], [cyl(1.0, 1.0, 0.1, 22), '#ff94bd', [0, 0.02, 0], [0, 0, 0], [1, 1, 1.25]], [ball(0.34, 12, 9), p, [0, 0.45, -1.65], [0.5, 0, 0], [0.6, 0.8, 1.2]]];
    const n = [[0, 0.3, 1.35], [0, 0.95, 1.72], [0, 1.55, 1.62], [0, 2.0, 1.25], [0, 2.3, 1.3], [0, 2.42, 1.62]];
    for (let i = 1; i < n.length; i++) { const a = new THREE.Vector3(...n[i - 1]), b = new THREE.Vector3(...n[i]), d = b.clone().sub(a), l = d.length(); L.push([cyl(0.17, 0.19, l + 0.08, 10), p, a.add(b).multiplyScalar(0.5).toArray(), [Math.atan2(d.z, d.y), 0, 0]], [ball(0.18, 10, 8), p, n[i]]); }
    L.push([ball(0.27, 12, 9), p, [0, 2.42, 1.72], [0, 0, 0], [0.85, 0.9, 1.1]], [new THREE.ConeGeometry(0.13, 0.42, 10), '#2b2118', [0, 2.24, 2.02], [2.5, 0, 0]], [ball(0.05, 6, 5), '#17181c', [0.2, 2.5, 1.84]], [ball(0.05, 6, 5), '#17181c', [-0.2, 2.5, 1.84]]); return L;
  },
  ferry() {
    const L = [[box(9, 2.6, 34), '#f4f1ea', [0, 0.9, 0]], [new THREE.CylinderGeometry(4.5, 4.5, 2.6, 3, 1), '#f4f1ea', [0, 0.9, 18.9], [0, 0, 0], [1.15, 1, 1]], [box(9.1, 0.6, 34.1), '#e8243c', [0, 0.1, 0]], [box(7.8, 2.4, 25), '#fffaf0', [0, 3.4, -2]], [box(6.6, 2.0, 15), '#fffaf0', [0, 5.6, -1]], [box(5.0, 1.8, 4), '#fffaf0', [0, 7.5, 5]], [cyl(1.0, 1.2, 3.4, 14), '#14b8a6', [0, 8.0, -4]], [cyl(1.03, 1.03, 0.7, 14), '#22252c', [0, 9.6, -4]]];
    for (const s of [-1, 1]) { L.push([box(0.06, 0.8, 23), '#1b3a4a', [s * 3.92, 3.6, -2]], [box(0.06, 0.7, 13.5), '#1b3a4a', [s * 3.32, 5.8, -1]]); for (let i = 0; i < 4; i++) L.push([box(0.7, 0.5, 2.4), '#ff8b3d', [s * 3.8, 5.0, -10 + i * 4]]); }
    L.push([box(4.6, 0.9, 0.06), '#1b3a4a', [0, 7.7, 7.02]]); return L;
  },
  // a camp fire that has been lit before: stones, ash, logs. The flames are G.story2.fire
  hoguera() { const L = [[cyl(0.62, 0.68, 0.05, 18), '#2a2623', [0, 0.02, 0]]]; for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; L.push([ball(0.15, 7, 5), i % 3 ? '#8f8a82' : '#6f6b65', [Math.sin(a) * 0.66, 0.07, Math.cos(a) * 0.66], [a, i, 0], [1, 0.75, 1.1]]); } for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; L.push([cyl(0.055, 0.07, 0.72, 8), i % 2 ? '#3b2a1e' : '#1d1613', [Math.sin(a) * 0.17, 0.19, Math.cos(a) * 0.17], [Math.cos(a) * 0.95, 0, -Math.sin(a) * 0.95]]); }
    for (const [x, z, h] of [[-0.1, 1.65, 0.1], [1.62, 0.62, 1.25]]) L.push([cyl(0.2, 0.22, 1.15, 12), '#6b4c33', [x, 0.21, z], [0, h, HP]], [cyl(0.185, 0.185, 1.17, 12), '#c9a273', [x, 0.21, z], [0, h, HP]]); return L; },
  // the tilted bed of a tow truck: 11 m long, 2.5 m at the front edge (el último puente drives over it). Origin in the middle, front to +z
  plataforma() { const an = -Math.atan2(2.5, 11), L = [[box(4.2, 0.12, 11.3), '#3b434c', [0, 1.17, 0], [an, 0, 0]]]; for (const s of [-1, 1]) { L.push([box(0.14, 0.34, 11.3), '#c8322b', [s * 2.1, 1.26, 0], [an, 0, 0]], [box(0.3, 0.02, 10.6), '#ffd23f', [s * 1.25, 1.245, 0], [an, 0, 0]], [cyl(0.09, 0.09, 1.9, 10), '#c3ccd6', [s * 1.2, 1.25, 3.4], [0.5, 0, 0]], [box(0.22, 0.12, 0.08), '#ff8b3d', [s * 1.9, 0.18, -5.62]]); for (const z of [3.5, 4.7]) L.push([tor(0.36, 0.16, 8, 18), '#1b1c1f', [s * 1.75, 0.5, z], [0, HP, 0]], [cyl(0.2, 0.2, 0.2, 12), '#aab2b8', [s * 1.78, 0.5, z], [0, 0, HP]]); }
    for (let i = 0; i < 12; i++) L.push([box(3.9, 0.03, 0.06), '#565f68', [0, 1.245 + (i - 5.5) * 0.205, (i - 5.5) * 0.9], [an, 0, 0]]); L.push([box(2.9, 0.34, 3.4), '#8f1f1a', [0, 0.75, 4.1]], [box(3.9, 1.0, 0.1), '#c8322b', [0, 1.6, 5.5]], [box(2.6, 0.34, 0.03), '#f4f1ea', [0, 1.75, 5.57]]); return L; },
  // the wall of the last bend: a photograph, a number 9, white flowers in a tin, a candle
  recuerdo() { const L = [[box(1.9, 0.55, 0.36), '#d8cfbd', [0, 0.27, 0]], [box(2.0, 0.07, 0.44), '#efe7d6', [0, 0.58, 0]], [box(0.26, 0.34, 0.025), '#8a6a45', [-0.42, 0.79, 0.02], [-0.16, 0.15, 0]], [box(0.21, 0.28, 0.01), '#dfe9ee', [-0.42, 0.79, 0.04], [-0.16, 0.15, 0]], [ball(0.045, 10, 8), '#e2b896', [-0.42, 0.82, 0.05], [0, 0, 0], [1, 1.2, 0.3]], [box(0.13, 0.07, 0.012), '#cfd6de', [-0.42, 0.725, 0.056], [-0.16, 0.15, 0]], [cyl(0.075, 0.07, 0.17, 14), '#c3ccd6', [0.12, 0.7, 0]], [cyl(0.035, 0.035, 0.1, 10), '#f4efe2', [0.42, 0.67, 0.06]], [ball(0.016, 8, 6), '#ffb24a', [0.42, 0.745, 0.06], [0, 0, 0], [0.8, 1.7, 0.8]], [cyl(0.17, 0.17, 0.02, 22), '#e9ecef', [0.68, 0.79, -0.04], [HP - 0.2, 0, 0]], [tor(0.05, 0.014, 6, 16), '#b0174f', [0.68, 0.83, -0.02], [-0.2, 0, 0]], [box(0.024, 0.11, 0.014), '#b0174f', [0.72, 0.765, -0.015], [-0.2, 0, -0.25]]];
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.03 + (i % 3) * 0.035; L.push([cyl(0.006, 0.006, 0.24, 5), '#3f8f4f', [0.12 + Math.sin(a) * r, 0.86, Math.cos(a) * r], [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3]], [ball(0.036, 8, 6), '#fdfbf4', [0.12 + Math.sin(a) * r * 2, 0.98 + (i % 4) * 0.02, Math.cos(a) * r * 2]], [ball(0.013, 6, 5), '#ffd23f', [0.12 + Math.sin(a) * r * 2, 1.005 + (i % 4) * 0.02, Math.cos(a) * r * 2 + 0.024]]); } return L; },
  // six spark plugs on a rail: five with rust, one without
  bujias() { const L = [[box(0.62, 0.05, 0.12), '#8f8a82', [0, 0.025, 0]]]; for (let i = 0; i < 6; i++) { const x = -0.25 + i * 0.1, r = i < 5; L.push([cyl(0.011, 0.011, 0.045, 8), r ? '#7a4a2a' : '#c3ccd6', [x, 0.07, 0]], [cyl(0.02, 0.02, 0.022, 6), r ? '#8a5530' : '#dfe6ec', [x, 0.1, 0]], [cyl(0.011, 0.014, 0.05, 10), r ? '#d9cdb8' : '#ffffff', [x, 0.134, 0]], [cyl(0.007, 0.007, 0.02, 8), r ? '#7a4a2a' : '#c3ccd6', [x, 0.168, 0]]); } return L; },
};
export const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3();

// The things of the second half: props, view cones, the camera window, photographs. One object, G.story2.kit
export class Kit {
  constructor(G, M) {
    this.G = G; this.M = M; this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.02 }); this.parts = {}; this.out = [];
    const g = this.group = new THREE.Group(); g.name = 'atrezo'; G.scene.add(g);
    for (const k in PROPS) { const m = new THREE.Mesh(tint(PROPS[k]()), this.mat); m.name = k; m.visible = false; m.castShadow = true; m.receiveShadow = true; g.add(m); this.parts[k] = [m]; }
    // window in the air: an open tube of light with a rim above and below
    const fx = M.fx, w = this.win = new THREE.Group(), T = (o) => { o.renderOrder = 4; w.add(o); return o; }; w.visible = false; g.add(w);
    this.tubeMat = fx.mat('beam', '#ffd23f').clone(); this.tubeMat.opacity = 0.2; this.tube = T(new THREE.Mesh(fx.beamGeo, this.tubeMat)); this.rims = [T(new THREE.Mesh(fx.ringGeo, fx.mat('ring', '#ffd23f'))), T(new THREE.Mesh(fx.ringGeo, fx.mat('ring', '#ffd23f')))];
    // what a watchman sees, on the floor. +Z is ahead
    this.coneGeo = new THREE.CircleGeometry(1, 18, -HP - 0.62, 1.24); this.coneGeo.rotateX(-HP); this.cones = [];
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(this.coneGeo, fx.mat('disc', '#3ddc84')); c.renderOrder = 3; c.visible = false; g.add(c); this.cones.push(c); }
    this.css();
  }
  // compiled with the loading screen up, in the format the post chain draws in (as club.js does)
  warm() {
    const G = this.G, r = G.renderer, rt = G.post ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }) : null, prev = r.getRenderTarget(), m = this.parts.mesa[0], root = G.interiors?.root, on = root?.visible;
    try { m.visible = true; r.setRenderTarget(rt); r.compile(this.group, G.camera, G.scene); if (root) { root.visible = true; r.compile(this.group, G.camera, G.scene); } } finally { m.visible = false; if (root) root.visible = on; r.setRenderTarget(prev); rt?.dispose(); }
  }
  /** Lends a prop: returns its mesh (move it freely). A second one of the same kind is a clone that is kept for the next time. */
  put(name, x = 0, y = 0, z = 0, h = 0) {
    const L = this.parts[name]; let m = L.find((q) => !q.visible); if (!m) { m = L[0].clone(); this.group.add(m); L.push(m); }
    m.visible = true; m.position.set(x, y, z); m.rotation.set(0, h, 0); m.scale.setScalar(1); return m;
  }
  clear() { for (const k in this.parts) for (const m of this.parts[k]) m.visible = false; this.win.visible = false; for (const c of this.cones) c.visible = false; this.sheet(null); this.pol?.remove(); this.pol = null; }
  window(p, on) { // p = { x, z, lo, hi, r }
    const w = this.win; if (!p) { w.visible = false; return; }
    const c = on === 2 ? '#3ddc84' : on ? '#ffd23f' : '#2de2e6', fx = this.M.fx; w.visible = true; w.position.set(p.x, 0, p.z);
    if (this.wc !== c) { this.wc = c; this.tubeMat.color.set(c); for (const q of this.rims) q.material = fx.mat('ring', c); }
    this.tube.position.y = p.lo; this.tube.scale.set(p.r, p.hi - p.lo, p.r); this.rims[0].position.y = p.lo; this.rims[1].position.y = p.hi; for (const q of this.rims) q.scale.setScalar(p.r * 1.03);
  }
  cone(i, p, h, r, col) { const c = this.cones[i]; if (!c) return; if (!p) { c.visible = false; return; } c.visible = true; c.position.set(p.x, (p.y || 0) + 0.035 + i * 0.002, p.z); c.rotation.y = h; c.scale.set(r, 1, r); if (c.userData.c !== col) { c.userData.c = col; c.material = this.M.fx.mat('disc', col); } }

  // PHOTOGRAPHS. The scene is drawn once more from the lens of the photographer, in the same pass as the game (so nothing compiles),
  // and copied from the canvas before the browser shows it. hide: objects that must not appear.
  snap(from, look, fov, caption, hide = []) {
    const G = this.G, cam = G.camera, r = G.renderer, W = 300, H = 220, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, n = cam.near, vis = hide.filter((o) => o?.visible), out = [this.win, this.M.fx.root].filter((o) => o.visible); let ok = true;
    try {
      for (const o of [...vis, ...out]) o.visible = false; cam.position.copy(from); cam.lookAt(look); cam.fov = fov; cam.near = 0.5; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      if (G.post?.render) G.post.render(); else r.render(G.scene, cam);
      const s = r.domElement, k = Math.min(s.width / W, s.height / H), w = W * k, h = H * k; cv.getContext('2d').drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, W, H);
    } catch (e) { ok = false; console.warn('[foto]', e?.message || e); } finally { for (const o of [...vis, ...out]) o.visible = true; cam.position.copy(p); cam.quaternion.copy(q); cam.fov = f; cam.near = n; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
    G.audio?.play?.('shutter', { volume: 0.9 }); G.hud?.flash?.('#ffffff'); if (!ok) return null;
    return this.card(cv, caption, 2600);
  }
  css() {
    if (document.getElementById('sr-foto-css')) return; const s = document.createElement('style'); s.id = 'sr-foto-css';
    s.textContent = `.sr-foto{background:#fbf6ea;padding:9px 9px 8px;border-radius:3px;box-shadow:0 12px 34px #000a;color:#2b2118;font:600 16px/1.15 Barlow,"Barlow Condensed",Arial,sans-serif;text-align:center}.sr-foto canvas{display:block;width:100%;height:auto;margin-bottom:6px;background:#111}
body.sr-cielo #sr-game>*:not(#sr-sub):not(#sr-skip){visibility:hidden!important}body.sr-cielo #sr-fly{display:none!important}body.sr-cielo #touch{visibility:hidden}
#sr-pol{position:fixed;z-index:6;right:max(20px,env(safe-area-inset-right));top:max(15vh,66px);width:min(230px,26vw);transform:rotate(2.5deg);transition:transform .5s cubic-bezier(.2,1.4,.4,1),opacity .4s;pointer-events:none}#sr-pol.in{transform:translateX(120%) rotate(14deg);opacity:0}
#sr-album{position:fixed;z-index:6;left:50%;top:max(7vh,44px);transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:14px;width:min(1100px,92vw);pointer-events:none}#sr-album .sr-foto{width:min(190px,17vw);font-size:clamp(11px,1.25vw,15px)}
@media (max-height:430px){#sr-pol{width:min(170px,22vw);padding:6px;font-size:13px}}`; document.head.append(s);
  }
  card(cv, caption, ms = 0) {
    this.css(); this.pol?.remove(); const d = this.pol = document.createElement('div'); d.id = 'sr-pol'; d.className = 'sr-foto in'; const t = document.createElement('div'); t.textContent = caption; d.append(cv, t); document.body.append(d); void d.offsetWidth; d.classList.remove('in');
    if (ms) this.M._later2(ms / 1000, () => { if (this.pol === d) { d.classList.add('in'); this.pol = null; setTimeout(() => d.remove(), 500); } }); return { cv, caption };
  }
  sheet(list) { this.alb?.remove(); this.alb = null; if (!list?.length) return; this.css(); const a = this.alb = document.createElement('div'); a.id = 'sr-album'; list.forEach((q, i) => { if (!q) return; const d = document.createElement('div'); d.className = 'sr-foto'; d.style.transform = `rotate(${[-3, 2, -1.5, 3, -2][i % 5]}deg)`; const t = document.createElement('div'); t.textContent = q.caption; d.append(q.cv, t); a.append(d); }); document.body.append(a); }
}
const nearestVilla = (W, x, z) => { let b = null, bd = 1e9; for (const q of W.buildings) if (q.kind === 'villa') { const d = hyp((q.rect[0] + q.rect[1]) / 2 - x, (q.rect[2] + q.rect[3]) / 2 - z); if (d < bd) { bd = d; b = q; } } return b; };
const roofUnder = (W, x, z) => { const s = W.supportAt(x, z, 300, 1); return s ? s.y : 0; };
const daylight = (G, a = 6.8, b = 18.8, to = 10) => { const h = G.time.hour, r = G.missions.run; if (h > b || h < a) G.time.hour = to; if (r) r.clock = { rate: 0.3, to: Math.max(b, 18.8) }; };
const beside = (v, d = 3) => ({ x: v.position.x + Math.cos(v.heading) * d, z: v.position.z - Math.sin(v.heading) * d });

// ================================================================================================ shared: fire, smoke and what they sound like
const NOISE = 'float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); } float fb(vec2 p){ return n2(p) * 0.55 + n2(p * 2.1 + 3.7) * 0.3 + n2(p * 4.3 + 9.1) * 0.15; }';
/** Flames (one draw for all of them) and layers of smoke for one room. Lent by G.story2.fire: set() places, update() every frame, clear(). */
export class Fuego {
  constructor(G, n = 56) {
    this.G = G; this.n = n; this.t = 0; this.list = []; const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1.7); q.translate(0, 0.85, 0); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aK = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.aP); g.setAttribute('aK', this.aK); g.instanceCount = 0;
    this.fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
      vertexShader: 'attribute vec4 aP; attribute vec2 aK; varying vec2 vU; varying vec2 vK; void main(){ vU = uv; vK = aK; vec3 c = cameraPosition - aP.xyz; vec3 r = normalize(vec3(c.z, 0.0, -c.x) + 1e-5); vec3 p = aP.xyz + (r * position.x + vec3(0, position.y * (0.55 + 0.45 * aK.y), 0)) * aP.w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: `varying vec2 vU, vK; uniform float uT; ${NOISE} void main(){ float n = fb(vec2(vU.x * 3.2 + vK.x * 7.0, vU.y * 2.3 - uT * (1.7 + 0.5 * fract(vK.x * 3.0)))); float x = abs(vU.x - 0.5 + (n - 0.5) * 0.55 * vU.y); float w = 0.44 * pow(1.0 - vU.y, 0.75) + 0.02; float f = smoothstep(w, w * 0.2, x) * smoothstep(0.95, 0.2, vU.y + (n - 0.5) * 0.95) * smoothstep(0.0, 0.07, vU.y) * smoothstep(0.5, 0.36, abs(vU.x - 0.5)); vec3 c = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.66, 0.2), clamp(f * f * (1.25 - vU.y), 0.0, 1.0)); gl_FragColor = vec4(c * f * vK.y * 1.7, 1.0); }` });
    this.flames = new THREE.Mesh(g, this.fm); this.flames.frustumCulled = false; this.flames.renderOrder = 6; this.flames.visible = false; G.scene.add(this.flames);
    this.sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: this.fm.uniforms.uT, uK: { value: 0 }, uC: { value: new THREE.Color('#17120f') }, uG: { value: 0.35 } },
      vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vP; varying vec2 vU; uniform float uT, uK, uG; uniform vec3 uC; ${NOISE} void main(){ float n = fb(vP.xz * 0.55 + vec2(uT * 0.16, vP.y * 1.7 - uT * 0.09)); float a = uK * smoothstep(0.16, 0.74, n + 0.22 * uK) * smoothstep(0.35, 1.7, distance(vP, cameraPosition)); vec2 e = smoothstep(0.0, 0.05, vU) * smoothstep(1.0, 0.95, vU); gl_FragColor = vec4(uC + vec3(0.5, 0.16, 0.04) * uG * n * n, a * e.x * e.y * 0.62); }` });
    this.layers = []; this.kS = 0;
  }
  /** list: [{ x, y, z, s (metres), k (0..1) }]; the array is read every frame, so a job may move and feed the flames in place. */
  set(list) { this.list = list; const A = this.aK.array; for (let i = 0; i < this.n; i++) A[i * 2] = (i * 0.618) % 1; this.flames.visible = list.length > 0; }
  /** Smoke under a ceiling: rect in world metres, y0 lowest layer, y1 the highest. */
  smoke(x0, x1, z0, z1, y0, y1, n = 6) {
    this.noSmoke(); const g = this.sg = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-HP); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(g, this.sm); m.position.set((x0 + x1) / 2, lerp(y0, y1, n > 1 ? i / (n - 1) : 0), (z0 + z1) / 2); m.userData.y = m.position.y; m.renderOrder = 7; m.frustumCulled = false; this.G.scene.add(m); this.layers.push(m); }
  }
  noSmoke() { for (const m of this.layers) m.removeFromParent(); this.layers.length = 0; this.sg?.dispose(); this.sg = null; }
  level(k, down = 0) { this.sm.uniforms.uK.value = k; for (const m of this.layers) { m.position.y = m.userData.y - down; m.visible = k > 0.02; } }
  update(dt) {
    if (!this.flames.visible && !this.layers.length) return; this.t += dt; this.fm.uniforms.uT.value = this.t; const L = this.list, n = Math.min(this.n, L.length), P = this.aP.array, K = this.aK.array; let k = 0;
    for (let i = 0; i < n; i++) { const q = L[i]; if (q.k <= 0.02) continue; const a = k * 4; P[a] = q.x; P[a + 1] = q.y; P[a + 2] = q.z; P[a + 3] = q.s; K[k * 2 + 1] = q.k * (0.9 + 0.1 * Math.sin(this.t * 11 + i * 2.4)); k++; }
    this.flames.geometry.instanceCount = k; this.aP.needsUpdate = this.aK.needsUpdate = true;
  }
  clear() { this.list = []; this.flames.visible = false; this.flames.geometry.instanceCount = 0; this.noSmoke(); this.hush(); }
  // a bed of fire for the ears: a roar and its crackle. level 0..1, at = { x, y, z } or null = all round him
  roar(level, at = null, ref = 5, max = 90) {
    const A = this.G.audio, c = A?.ctx; if (!c || !A._loopNoise) return; let o = this.snd; if (!o) { if (level <= 0) return; o = this.snd = { g: c.createGain(), lp: c.createBiquadFilter() }; o.g.gain.value = 0; o.lp.type = 'lowpass'; o.lp.frequency.value = 900; const a = A._loopNoise('brown', 0.9), b = A._loopNoise('crackle', 0.7), cg = c.createGain(); cg.gain.value = 0.9; a.connect(o.lp); o.lp.connect(o.g); b.connect(cg); cg.connect(o.g); o.g.connect(A.outBus || A.engineBus); o.src = [a, b]; }
    const S = at && A._spatial ? A._spatial(at.x, at.y ?? 1, at.z, ref, max) : null, t = c.currentTime; o.g.gain.setTargetAtTime(level * (S ? S.gain : 1), t, 0.15); o.lp.frequency.setTargetAtTime(420 + 900 * level, t, 0.2);
  }
  hush() { const o = this.snd; this.snd = null; if (!o) return; const t = this.G.audio.ctx.currentTime; o.g.gain.setTargetAtTime(0, t, 0.15); for (const s of o.src) s.stop(t + 0.9); }
}

// ================================================================================================ shared: the island
/** Height of the ground (the island has hills). */
/** Whoever gives this job plays a part in it: the one who waits at the marker goes away until the function returned is called. */
export const aparte = (M, key) => { const s = M.places['m_' + key], was = s?.space; if (s) s.space = 'aparte'; return () => { if (s) s.space = was; }; };
export const ground = (G, x, z) => { const W = G.world, y = W.terrainHeight && !W.isWater?.(x, z) ? W.terrainHeight(x, z) : 0; return Number.isFinite(y) && y > 0 ? y : 0; };
/** Places of the island whichever way it is built: camp (site for motorhomes), faro, casa (the keeper's), bend (last one before the light), road. */
/** The way up to the last bend from a point of the city, by the road of the bends, on the right-hand lane. Same points as streets(). */
export const subida = (G, a, lane) => { const I = isla(G), n = I.bend.i, C = I.via ? I.road.slice(I.road.findIndex((p) => hyp(p.x - I.via.x, p.z - I.via.z) < 16) + 1, n + 1) : null; if (!C?.length) return streets(G, a, { x: I.bend.x, z: I.bend.z }, lane); const L = streets(G, a, I.via, lane); L.pop(); C.forEach((p, i) => { const q = C[Math.min(i + 1, C.length - 1)], o = C[Math.max(0, i - 1)], d = hyp(q.x - o.x, q.z - o.z) || 1; L.push({ x: p.x - (q.z - o.z) / d * lane, z: p.z + (q.x - o.x) / d * lane, v: p.v }); }); return L; };
const ISLAS = new WeakMap();
export const isla = (G) => {
  const W = G.world, P = W.places, L = W.lightTop || CAYO.light; let r = ISLAS.get(W); if (r) return r;
  const faro = P.faro || { x: L.x - 8, z: L.z + 9 }, plot = P.camping?.pitches?.[3], camp = plot ? { x: plot.x + 1.9, z: plot.z + 0.8 } : P.camping || M0(G, 748, 432), casa = P.casaJulian || { x: L.x - 10, z: L.z + 12 }, C = W.curva?.points, in0 = { x: C ? 704 : CAYO.rect[0] + 4, z: CAYO.bridgeZ }; let bend = null, best = 60, ox = 0, oz = 0;
  const road = C ? [...streets(G, in0, C[0], 0, 12), ...C.slice(1).map((p) => ({ x: p.x, z: p.z, v: 40 }))] : streets(G, in0, faro, 0, 12), turn = (i) => { const a = road[i - 1], b = road[i], c = road[i + 1]; return wrapAngle(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)); };
  if (C) for (let i = 1; i < road.length - 1; i++) road[i].v = lerp(40, 11, clamp(Math.abs(turn(i)) / 1.1, 0, 1));
  // the last bend: with a cliff, the one whose edge is nearest beyond it with nothing in between and the sea below; without, the last corner before the lighthouse
  if (C) for (let i = road.length - 2; i > road.length - 12 && i > 1; i--) { const b = road[i], t = turn(i); if (Math.abs(t) < 0.08 || hyp(b.x - faro.x, b.z - faro.z) < 22) continue; const h = Math.atan2(road[i + 1].x - road[i - 1].x, road[i + 1].z - road[i - 1].z), s = t > 0 ? -1 : 1, x = Math.cos(h) * s, z = -Math.sin(h) * s, d = filo(G, b, x, z), far = d + 15, sheer = d < 60 && (W.isWater(b.x + x * far, b.z + z * far) || ground(G, b.x + x * far, b.z + z * far) < ground(G, b.x, b.z) - 16); if (d + (sheer ? 0 : 30) < best) { best = d + (sheer ? 0 : 30); bend = i; ox = x; oz = z; } }
  if (!bend) { for (let i = road.length - 2; i > 1 && !bend; i--) if (road[i].v < 30 && hyp(road[i].x - faro.x, road[i].z - faro.z) > 22) bend = i; bend ||= Math.max(1, road.length - 4); const h = Math.atan2(road[bend].x - road[Math.max(0, bend - 2)].x, road[bend].z - road[Math.max(0, bend - 2)].z), s = turn(bend) > 0 ? -1 : 1; ox = Math.cos(h) * s; oz = -Math.sin(h) * s; }
  const b = road[bend], a = road[Math.max(0, bend - 2)]; r = { faro, camp, casa, light: L, road, via: C ? W.curva.start : null, bend: { x: b.x, z: b.z, h: Math.atan2(b.x - a.x, b.z - a.z), i: bend, ox, oz, d: filo(G, b, ox, oz) } }; ISLAS.set(W, r); return r; // ox, oz: the side of the road that looks outwards, d: metres to the edge
};
/** Metres from p, going (x, z), to where the ground falls away or the water begins. 99 = something stands in the way. */
const filo = (G, p, x, z) => { const W = G.world, y0 = ground(G, p.x, p.z); for (let d = 6; d < 46; d += 0.5) { const a = p.x + x * d, c = p.z + z * d, a1 = a + x * 2.4, c1 = c + z * 2.4; if (W.isWater(a1, c1) || ground(G, a1, c1) < ground(G, a, c) - 1.7 || ground(G, a1, c1) < y0 - 4) return d; if (!G.missions._free(a, c, 1.1)) return 99; } return 99; };
const M0 = (G, x, z) => G.missions._findSpot(x, z, (a, b) => !G.world.isRoad(a, b) && !G.world.isWater(a, b) && G.missions._free(a, b, 3.2), 40);

// ================================================================================================ shared: rooms built for one job
const TEX = {}, speck = (c, w, h, n, cols, r = 1.6) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; const q = Math.random() * r + 0.4; c.fillRect(Math.random() * w, Math.random() * h, q, q); } };
const stain = (c, x, y, r, col) => { for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 512, 512); } };
const PAINT = { // 4 x 4 metres each
  hormigon(c) { c.fillStyle = '#8b8a85'; c.fillRect(0, 0, 512, 512); speck(c, 512, 512, 5200, ['#7d7c77', '#989791', '#84837e', '#74736e']); for (let i = 0; i < 9; i++) stain(c, Math.random() * 512, Math.random() * 512, 40 + Math.random() * 90, `rgba(${i % 3 ? '30,26,22' : '170,166,158'},${0.1 + Math.random() * 0.14})`); c.strokeStyle = 'rgba(40,38,34,.55)'; c.lineWidth = 2; c.strokeRect(0, 0, 512, 512); },
  aceite(c) { PAINT.hormigon(c); c.fillStyle = 'rgba(92,70,48,.34)'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 7; i++) stain(c, Math.random() * 512, Math.random() * 512, 26 + Math.random() * 60, 'rgba(14,11,9,.62)'); c.strokeStyle = 'rgba(22,18,14,.35)'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 150); c.bezierCurveTo(170, 130, 330, 190, 512, 150); c.stroke(); },
  epoxi(c) { c.fillStyle = '#b9bfc5'; c.fillRect(0, 0, 512, 512); speck(c, 512, 512, 3600, ['#c6ccd1', '#adb3b9', '#a2a9b0', '#d3d8dc'], 2.2); c.strokeStyle = 'rgba(80,88,96,.35)'; c.lineWidth = 2; c.strokeRect(0, 0, 512, 512); },
  ladrillo(c) { c.fillStyle = '#9c8f80'; c.fillRect(0, 0, 512, 512); for (let j = 0; j < 32; j++) for (let i = -1; i < 9; i++) { const v = Math.random(); c.fillStyle = `hsl(${14 + v * 8},${34 + v * 12}%,${34 + v * 13}%)`; c.fillRect(i * 64 + (j & 1) * 32 + 1.5, j * 16 + 1.5, 61, 13); } c.fillStyle = 'rgba(236,226,206,.9)'; c.fillRect(0, 0, 512, 330); speck(c, 512, 330, 1500, ['#e2d8c2', '#f2ead9', '#d6cbb4'], 2.4); for (let i = 0; i < 6; i++) stain(c, Math.random() * 512, 330 * Math.random(), 60, 'rgba(120,96,66,.16)'); c.fillStyle = '#3f6a63'; c.fillRect(0, 330, 512, 9); },
  acustico(c) { c.fillStyle = '#3a4149'; c.fillRect(0, 0, 512, 512); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 64, y = j * 64; if ((i + j) & 1) for (let k = 0; k < 4; k++) { const g = c.createLinearGradient(x + k * 16, 0, x + k * 16 + 16, 0); g.addColorStop(0, '#2b3138'); g.addColorStop(0.5, '#59626c'); g.addColorStop(1, '#272c33'); c.fillStyle = g; c.fillRect(x + k * 16, y, 16, 62); } else for (let k = 0; k < 4; k++) { const g = c.createLinearGradient(0, y + k * 16, 0, y + k * 16 + 16); g.addColorStop(0, '#515a64'); g.addColorStop(0.5, '#363d45'); g.addColorStop(1, '#23282e'); c.fillStyle = g; c.fillRect(x, y + k * 16, 62, 16); } } },
  techo(c) { c.fillStyle = '#5d5a55'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 16; i++) { const g = c.createLinearGradient(i * 32, 0, i * 32 + 32, 0); g.addColorStop(0, '#4a4743'); g.addColorStop(0.5, '#77736c'); g.addColorStop(1, '#4a4743'); c.fillStyle = g; c.fillRect(i * 32, 0, 32, 512); } },
};
const skin = (k, rough = 0.85) => TEX[k] || (TEX[k] = new THREE.MeshStandardMaterial({ map: canvasTexture(512, 512, PAINT[k], { repeat: true }), roughness: rough, metalness: 0 }));
const quad = (mat, w, h, x, y, z, rx, ry) => { const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * h / 4); const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true; return m; };
/** A street door that leads to a room of ours: `base` lends the place, `id` names the room (its kind is registered with I.registerKind). */
export const portal = (G, id, base, name) => { const d = G.world.doorById(base) || G.world.doors[0]; return { ...d, id, kind: id, name, floors: undefined, floor: undefined, space: undefined, street: undefined, hours: null, at: undefined, bay: undefined }; };
/** Builder of a room: o = { w, d, h, floor, wall, ceil (names of PAINT), parts(add, col) with the furniture in the format of the props, glow: the same but
 *  shining, lamps, light, make?(group, room) for what moves. */
export const sala = (G, o) => () => {
  const g = new THREE.Group(), { w, d, h } = o, cols = [], L = [], B = [], K = G.story2.kit;
  g.add(quad(skin(o.floor, 0.55), w, d, 0, 0, d / 2, -HP, 0), quad(skin(o.ceil || 'techo'), w, d, 0, h, d / 2, HP, 0), quad(skin(o.wall), w, h, 0, h / 2, 0, 0, 0), quad(skin(o.wall), w, h, 0, h / 2, d, 0, PI), quad(skin(o.wall), d, h, -w / 2, h / 2, d / 2, 0, HP), quad(skin(o.wall), d, h, w / 2, h / 2, d / 2, 0, -HP));
  o.parts((...q) => L.push(q), (x0, x1, z0, z1, hh = 1, walk = false) => cols.push({ x0, x1, z0, z1, h: hh, walk })); o.glow?.((...q) => B.push(q));
  const m = new THREE.Mesh(tint(L), K.mat); m.castShadow = m.receiveShadow = true; g.add(m); let bm = null; if (B.length) { bm = new THREE.Mesh(tint(B), K.glowMat || (K.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true }))); g.add(bm); }
  const room = { group: g, size: [w, d, h], colliders: cols, uses: [], people: [], lamps: o.lamps, light: { ...o.light }, plan: [], arrive: o.arrive || [0, 1.4, 0], dispose: () => { for (const c of g.children) if (c.geometry && !c.userData.keep) c.geometry.dispose(); room.end?.(); } };
  o.make?.(g, room); return room;
};

// ================================================================================================ Casa con ruedas
// A motorhome with its caravan and a wedding dinner set on the shelf. Twelve plates: each one that falls has something to say.
const PLATOS = 12;
const CHARLA = [ // what comes up between two people who drive for ten minutes: when (share of the way), lines
  [0.05, [['Nadia', 'Los Olmedo la compraron ayer. Se casaron hace treinta años y todavía no han estrenado la vajilla.'], ['Gael', '¿Y la han subido a un estante?'], ['Nadia', 'Confían en la gente. Se les ve en las fotos.']]],
  [0.24, [['Nadia', 'Conduces mejor cuando llevas algo que se rompe.'], ['Gael', 'Es que se oye antes.']]],
  [0.42, [['Gael', 'Berta sabía que el ataúd iba vacío.'], ['Nadia', 'Berta sabe cuándo cambian el aceite los vecinos. No dormirá desde entonces.'], ['Gael', '¿La defiendes?'], ['Nadia', 'Te conduzco la conversación. Tú el coche.']]],
  [0.62, [['Nadia', 'El puente. Aquí mi madre me enseñó a remolcar marcha atrás.'], ['Gael', '¿En un puente?'], ['Nadia', 'Decía que con barandilla se aprende antes.']]],
  [0.86, [['Nadia', 'Ahí. Parcela siete. Los Olmedo llegan mañana. Hoy la casa es de quien la ha traído.']]],
];
const ROTO = ['Un plato. Ya no son doce, pero siguen casados.', 'Ése era de postre. Lo superarán.', 'He oído dos. ¿Eran dos? Dime que era el mismo.', 'Cuando quieras frenar, avisa. Y frenamos los dos.', 'La sopera no, ¿eh? A la sopera le he cogido cariño.'];

function ruedas(M, run) {
  const G = M.G, V = G.vehicles, W = G.world, N = G.npcs, K = G.story2.kit, F = G.story2.fire, I = isla(G), talk = new Chatter(M, 7), camp = I.camp;
  let stage = '', t = 0, casa = null, rem = null, nad = null, plates = run.from?.data.plates ?? PLATOS, load = 0, lastV = 0, total = 1, said = 0, off = 0, hide = null, vela = null, calm = 0, fuego = null, ghost = null, man = null, tyres = null, vuelve = null;
  const go = (s) => { stage = run.stage = s; t = 0; }, y = ground(G, camp.x, camp.z);
  const has = (k) => !!V.models?.[k], left = () => (V.models?.albatros && V.models?.grillo ? 'casa con ruedas' : 'furgoneta');
  const spawnHome = (x, z, h) => {
    casa = M._spawnVeh(has('albatros') ? 'albatros' : 'van', x, z, h, { color: '#f4efe2', locked: false }); if (!casa) return; casa.fuel = 100; if (!has('albatros')) casa.name = 'La casa de los Olmedo';
    if (has('grillo') && V.hitch) { const L = (casa.length || 6.4) / 2 + 3.4; rem = M._spawnVeh('grillo', x - Math.sin(h) * L, z - Math.cos(h) * L, h, { color: '#8fc7c0', parked: true }); if (rem) V.hitch(casa, rem); }
    M._board(casa); nad = M._spawnPed(x + 2, z, { arch: 'worker', look: look(G, 'marisol'), health: 400 }); if (nad) N.seatPed(nad, casa, 0);
  };
  const jolt = (dt) => { // what a shelf feels: sideways, forwards and the potholes
    const v = casa.speed, a = Math.abs(v * (casa.yawRate || 0)), b = Math.abs(v - lastV) / Math.max(dt, 1e-3); lastV = v; const hit = casa._crashT !== undefined && V.t - casa._crashT < 0.1 ? 9 : 0;
    load = clamp(load + (Math.max(0, a - 5.2) * 0.13 + Math.max(0, Math.min(b, 40) - 7.5) * 0.09 + hit) * dt - dt * 0.12, 0, 1.3);
    if (load >= 1 && t > 1.5) { load = 0.25; plates--; G.audio?.play?.('glass', { volume: 0.55, pitch: 1.25 + Math.random() * 0.4 }); G.hud?.notify?.(`Quedan {${plates}} platos`, 2000); talk.t = Math.min(talk.t, 0.4); talk.say('roto', 'Nadia', ROTO, 5); }
  };
  const night = () => {
    run.clock = null;
    if (casa) { if (G.player.vehicle) G.player.exitVehicle?.(true); if (nad?.seat) N.unseatPed(nad, camp.x + 2, y, camp.z); casa.position.set(camp.x - 4.7, y, camp.z - 1.2); casa.y = casa.position.y; casa.heading = 0; casa.velocity.set(0, 0, 0); casa.speed = 0; casa.lightsOn = false; if (casa.awning !== undefined) casa.awning = 1; V.toggleAwning?.(casa, true); }
    K.put('hoguera', camp.x, y, camp.z, 0.3); fuego = [[0, 0, 0.95], [0.18, 0.1, 0.7], [-0.16, 0.12, 0.75], [0.05, -0.18, 0.6]].map(([x, z, s]) => ({ x: camp.x + x, y: y + 0.12, z: camp.z + z, s, k: 1 })); F.set(fuego); F.roar(0.5, { x: camp.x, y: y + 0.5, z: camp.z }, 4, 60);
    M._drop(nad); nad = M._spawnPed(camp.x + 1.5, camp.z + 0.7, { y, arch: 'worker', look: look(G, 'marisol'), idle: 'sitChair', seatH: 0.42, health: 400, heading: -HP - 0.4 }); if (nad) { nad.position.set(camp.x + 1.5, y, camp.z + 0.7); nad.heading = -HP - 0.4; nad.ai.still = true; }
    M._goto({ x: camp.x - 0.1, z: camp.z + 1.62, y, heading: PI }); G.player.setPose?.('fireCup', { hold: true, seat: 0.42 });
  };
  const flicker = () => { G.combat?.glowLight?.(_p0.set(camp.x, y + 0.9, camp.z), 0xff9142, 26 + Math.random() * 8, 13); };
  const phantom = () => { // lights off, no engine: only tyres on the road
    const R = I.road, i0 = Math.max(1, I.bend.i - 9), a = R[i0 - 1], b = R[i0]; ghost = M._spawnVeh('centella', a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z), { color: '#aeb6bf', driver: 'script', locked: true }); if (!ghost) return; ghost.name = 'Sin matrícula'; ghost.lightsOn = false; ghost.engineOn = false; ghost.silent = true;
    glide(G, ghost, R.slice(0, I.bend.i + 1), 11, i0); const c = G.audio?.ctx; if (c && G.audio._loopNoise) { tyres = { s: G.audio._loopNoise('pink', 0.6), f: c.createBiquadFilter(), g: c.createGain() }; tyres.f.type = 'bandpass'; tyres.f.frequency.value = 620; tyres.f.Q.value = 0.8; tyres.g.gain.value = 0; tyres.s.connect(tyres.f); tyres.f.connect(tyres.g); tyres.g.connect(G.audio.outBus || G.audio.engineBus); }
  };
  const leave = () => { M._drop(man); man = null; G.audio?.play?.('door', { position: ghost.position, volume: 0.5, pitch: 0.8 }); ghost.driver = 'script'; const R = I.road.slice(I.bend.i); glide(G, ghost, R.length > 2 ? R : I.road, 13, 1); go('bujias'); };
  const clear = () => { const b = I.bend; for (const v of [...V.list]) if (v.driver === 'ai' && !v.missionCar && hyp(v.position.x - b.x, v.position.z - b.z) < 70) V.remove(v); }; // nobody else drives past tonight
  const roll = () => { if (!tyres || !ghost || ghost.removed) return; const S = G.audio._spatial(ghost.position.x, 0.3, ghost.position.z, 9, 150), tt = G.audio.ctx.currentTime; tyres.g.gain.setTargetAtTime(S.gain * clamp(Math.abs(ghost.speed) / 9, 0, 1) * 0.9, tt, 0.08); };
  const spy = () => { const b = I.bend, s = b.ox, c = b.oz; return M._findSpot(b.x - s * 17 - Math.sin(b.h) * 15, b.z - c * 17 - Math.cos(b.h) * 15, (x, z) => !W.isRoad(x, z) && !W.isWater(x, z) && M._free(x, z, 0.8), 26); };
  const junto = () => { // Nadia is where he is when they talk, whatever way she came up
    const p = G.player.position; if (nad && !nad.removed && hyp(nad.position.x - p.x, nad.position.z - p.z) < 6) return; if (nad) M._drop(nad); const h = G.player.heading + 2.2, q = M._findSpot(p.x + Math.sin(h) * 1.7, p.z + Math.cos(h) * 1.7, (x, z) => !W.isWater(x, z) && M._free(x, z, 0.5), 8); nad = M._spawnPed(q.x, q.z, { y: ground(G, q.x, q.z), arch: 'worker', look: look(G, 'marisol'), idle: 'stand', health: 400 });
  };
  const rail0 = () => { const b = I.bend; return M._findSpot(b.x + b.ox * 7.4, b.z + b.oz * 7.4, (x, z) => !W.isWater(x, z) && !W.isRoad(x, z) && M._free(x, z, 0.5), 14); };
  return {
    intro: [
      ['Nadia', 'Autocaravana con remolque. Entregar en el camping de Isla Candela. Vajilla incluida.'],
      ['Gael', 'Tengo una nave que vigilar.'],
      ['Nadia', 'Tienes una nave vacía y dos ojeras. Yo tengo dos grúas y un entierro de una tía que no conozco.'],
      ['Gael', '¿Vas al entierro?'],
      ['Nadia', 'Voy de copiloto. La vajilla es de porcelana, Montero. Y yo también, hoy.'],
    ],
    start() {
      vuelve = aparte(M, 'marisol'); run.quiet = true; if (G.audio) G.audio.radioBlocked = true; const cp = run.from?.name; G.hud?.setHint?.(null);
      if (cp === 'La hoguera' || cp === 'Ruido de ruedas') { M._fadeTo(() => { const s = camp; spawnHome(s.x - 6, s.z - 1, 0); night(); }, { hour: 22.6, then: () => (cp === 'La hoguera' ? sit() : hear()) }); return; }
      const g = M.places.m_marisol, r = M._roadNear(g.x, g.z, 45); M._fadeTo(() => { daylight(G, 15, 18.4, 17.4); run.clock = { rate: 0.35, to: 20.4 }; spawnHome(r.x, r.z, r.heading || 0); total = Math.max(120, hyp(r.x - camp.x, r.z - camp.z)); }, { title: 'CASA CON RUEDAS', sub: 'Doce platos, una sopera y seis años de retraso', then: () => { go('viaje'); G.hud?.help?.('Frena {antes} y gira {despacio}: en el estante va una vajilla', 6500); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (fuego) { flicker(); if ((calm -= dt) < 0) { calm = 1; clear(); } } roll(); if (!stage || stage === 'fin' || stage === 'habla') return; const P = G.player;
      if (stage === 'viaje') {
        if (!M._vehOk(casa)) { M._failStory('Los Olmedo se casaron para esto'); return; } if (rem && !M._vehOk(rem)) { M._failStory('La caravana se ha quedado en el camino'); return; }
        if (!M._playerIn(casa)) { off += dt; M.objective = `Vuelve a la {${left()}}`; M.target = casa.position; M._goldTarget = casa; if (off > 40) M._failStory('Nadia ha terminado el viaje sin ti. Otra vez'); return; } off = 0; M._goldTarget = null;
        jolt(dt); if (plates <= 0) { M._failStory('Ya no queda vajilla. Queda un puzle'); return; }
        const d = hyp(casa.position.x - camp.x, casa.position.z - camp.z), k = 1 - clamp(d / total, 0, 1); M.objective = `Lleva la casa al {camping} de la isla · ${plates} platos` + (load > 0.15 ? ` · Estante ${M._bar(1 - load, 6)}` : ''); const rn = I.stop || (I.stop = roadside(G, camp)); M.target = rn; M._cp(0, rn.x, rn.z, undefined, 5, ground(G, rn.x, rn.z));
        if (said < CHARLA.length && k >= CHARLA[said][0] && t > 3 && talk.t <= 0) { M._say(CHARLA[said][1]); talk.t = 4 + CHARLA[said][1].length * 3; said++; }
        if (hyp(casa.position.x - rn.x, casa.position.z - rn.z) < 9 && Math.abs(casa.speed) < 1.4) { M._hideCps(); go('habla'); M.objective = ''; M.target = null; M._checkpoint('La hoguera', { plates }); M._fadeTo(night, { hour: 22.6, title: 'PARCELA SIETE', sub: 'Las diez y media. Sin cobertura y sin prisa', then: sit }); }
      } else if (stage === 'oye') {
        M.target = hide; const pp = P.position, d = hyp(pp.x - hide.x, pp.z - hide.z), dm = man ? hyp(pp.x - man.position.x, pp.z - man.position.z) : 99; M.objective = ghost?.done ? 'Acércate a la curva {sin que te oiga}' : 'Sigue el {ruido de ruedas}, a pie'; M._cp(0, hide.x, hide.z, undefined, 1.6, ground(G, hide.x, hide.z));
        if (nad && !nad.controller) M._follow(nad, { near: 2.4 });
        if (ghost?.done && !man) { const b = I.bend, q = rail0(); vela = q; ghost.driver = null; G.audio?.play?.('door', { position: ghost.position, volume: 0.5, pitch: 0.8 }); man = M._spawnPed(ghost.position.x + b.ox * 2.2, ghost.position.z + b.oz * 2.2, { y: ground(G, q.x, q.z), arch: 'business', look: look(G, 'valcarcel'), idle: 'stand', health: 400 }); if (man) M._runPath(man, [{ x: q.x - b.ox * 1.1, z: q.z - b.oz * 1.1, r: 0.6 }], { speed: 1.15, onEnd: () => { man.controller = (e) => { e.ai.move = null; e.ai.aim = q; }; M._pose(man, 'look', q); } }); }
        if (dm < 8.5) { M._failStory('Os ha visto. Ha saludado, ha subido al coche y no ha hecho ni ruido'); return; }
        if (d < 2.6 && man && t > 6) { go('mira'); junto(); M._hideCps(); }
        if (d > 150) M._failStory('El ruido se ha ido por el otro lado');
      } else if (stage === 'mira') {
        run.cam = 1; const b = I.bend, q = vela, k = Math.min(1, t / 9), yq = ground(G, q.x, q.z); M.objective = ''; M.target = null; G.cameraRig?.setCinematic?.(_p2.set(q.x - b.ox * lerp(11, 6.5, k) - Math.sin(b.h) * 5.5, yq + lerp(2.1, 1.65, k), q.z - b.oz * lerp(11, 6.5, k) - Math.cos(b.h) * 5.5), _p3.set(q.x, yq + 1.15, q.z), lerp(40, 30, k), t < 0.1);
        if (t > 1) M._sayOnce('m1', [['Nadia', 'Es Víctor Aldana.', 2200], ['Gael', '¿Qué hace?', 1600], ['Nadia', 'Nada. Mira cuánto rato lleva haciéndolo.', 3000]]);
        if (t > 9.2 && man && !man.back) { man.back = 1; run.cam = 0; G.cameraRig?.clearCinematic?.(); G.cameraRig?.snapBehind?.(); M._runPath(man, [{ x: ghost.position.x + b.ox * 2.2, z: ghost.position.z + b.oz * 2.2, r: 1.4 }], { speed: 1.6, onEnd: leave }); }
        if (man?.back && t > 17) leave();
      } else if (stage === 'bujias') {
        if (nad && !nad.controller) M._follow(nad, { near: 2.2 }); if (ghost && hyp(ghost.position.x - vela.x, ghost.position.z - vela.z) > 90) { V.remove(ghost); ghost = null; tyres?.g.gain.setTargetAtTime(0, G.audio.ctx.currentTime, 0.2); }
        if (!vela.on) { vela.on = 1; K.put('bujias', vela.x, ground(G, vela.x, vela.z), vela.z, I.bend.h); } M.objective = 'Mira qué ha dejado en la {curva}';
        if (M._goal({ x: vela.x, z: vela.z, y: ground(G, vela.x, vela.z) }, { r: 1.7, foot: true })) {
          go('habla'); M._hideCps(); M.objective = ''; M.target = null; P.setPose?.('crouch'); junto(); const n = plates, pay = Math.round((run.def.reward * (0.55 + 0.45 * n / PLATOS)) / 50) * 50; G.vida && (G.vida.rel.marisol = (G.vida.rel.marisol || 0) + 1);
          M._scene([
            ['Gael', 'Bujías. Una al lado de otra.'],
            ['Nadia', 'Seis. La última no tiene óxido.'],
            ['Gael', 'Una por año.'],
            ['Nadia', 'La que se mató aquí era su hermana. Probando el coche de tu padre.'],
            ['Gael', 'Ya sé quién era.'],
            ['Nadia', 'Ya. Pero no sabías que él venía.'],
          ], () => { P.setPose?.(null); M._passStory(pay, [], `Casa con ruedas · ${n} de ${PLATOS} platos · +${formatMoney(pay)}`); }, { Nadia: nad });
        }
      }
    },
    cleanup() { vuelve?.(); G.player.setPose?.(null); if (run.cam) run.cam = 1; F.clear(); K.clear(); if (G.audio) G.audio.radioBlocked = false; if (tyres) { tyres.g.gain.setTargetAtTime(0, G.audio.ctx.currentTime, 0.1); tyres.s.stop(G.audio.ctx.currentTime + 0.5); } if (ghost && !ghost.removed) V.remove(ghost); if (rem && !rem.removed && casa && !casa.removed) V.unhitch?.(casa); for (const p of [man, nad]) if (p && !p.removed) M._drop(p); },
  };
  // the fire: three postcards, all of them of ships
  function sit() {
    go('habla'); M._scene([
      ['Nadia', 'Barco. Barco. Barco.'],
      ['Gael', '¿Las llevas en la guantera?'],
      ['Nadia', 'Debajo del seguro. Dicen «Todo bien». Las tres. Con la misma falta de ganas.'],
      ['Gael', 'La segunda la escribí cuatro veces.'],
      ['Nadia', '¿Y qué ponía en las otras tres?'],
    ], () => M._ask({ who: 'Nadia', text: '«Hace seis años que no hay prisa, Montero.»', options: [{ id: 'a', label: 'Que volvía.' }, { id: 'b', label: 'Que si seguías con la grúa.' }, { id: 'c', label: 'Que lo sentía.' }], onPick: (id) => {
      const R = G.vida?.rel; if (R) R.marisol = (R.marisol || 0) + (id === 'c' ? 2 : 1);
      M._scene([
        ...({ a: [['Nadia', '¿Y qué te lo impidió?'], ['Gael', 'El punto final.']], b: [['Nadia', 'Sigo.'], ['Gael', 'Ya lo veo.'], ['Nadia', 'Te estoy contestando. Se hace así.']], c: [['Nadia', 'Eso cabía en una postal.'], ['Gael', 'No me cabía a mí.']] })[id],
        ['Nadia', 'La grúa de mi madre huele a humo cuando llueve. Desde aquella noche.'],
        ['Gael', 'Me dijeron que me había sacado un vecino.'],
        ['Nadia', 'Vivía a dos calles. Vecina soy.'],
        ['Gael', 'Nadia...'],
        ['Nadia', 'Calla. No, no por eso. Calla y escucha.'],
      ], hear, { Nadia: nad });
    } }), { Nadia: nad });
  }
  function hear() {
    phantom(); hide = spy(); M._checkpoint('Ruido de ruedas', { plates }); M._scene([['Gael', 'No oigo nada.', 2000], ['Nadia', 'Pues ha pasado un coche.', 2600]], () => { G.player.setPose?.(null); if (nad) { nad.ai.still = false; nad.controller = null; N.setIdle?.(nad, 'stand'); } go('oye'); G.hud?.help?.('Va sin luces y sin motor: solo suenan {las ruedas}', 6000); }, { Nadia: nad });
  }
}
/** Where a big vehicle can stop next to a place: the nearest point of a street. */
export const roadside = (G, p) => { let b = null, bd = 1e9; for (const r of G.world.roads) { const dx = r.bx - r.ax, dz = r.bz - r.az, L = dx * dx + dz * dz || 1, k = clamp(((p.x - r.ax) * dx + (p.z - r.az) * dz) / L, 0, 1), x = r.ax + dx * k, z = r.az + dz * k, d = hyp(x - p.x, z - p.z); if (d < bd) { bd = d; b = { x, z }; } } return b || { x: p.x, z: p.z }; };

// ================================================================================================ Banco de potencia
// The engine of the Monteros on somebody else's bench. Ear and rev counter; the machines hear nothing and the owner walks behind.
const MARCAS = [{ rpm: 3000, cil: 3, n: 'el cuarto' }, { rpm: 5000, cil: 1, n: 'el segundo' }, { rpm: 7000, cil: 0, n: 'el primero' }];
const PASEO = [ // where Víctor goes while the engine runs: local x, z, heading, seconds, does he see the hands
  { x: -1.35, z: 2.2, h: 0.5, s: 6, ve: true }, { x: 4.6, z: 4.0, h: -0.5, s: 7 }, { x: 5.6, z: 1.5, h: HP, s: 7 }, { x: 2.35, z: 2.5, h: -0.9, s: 5, ve: true }, { x: -4.9, z: 4.0, h: 0.6, s: 7 },
];
const CHARLA_BANCO = [
  'Cuatro cilindros y un secreto. En el mostrador del concesionario les digo que es magia. Se lo creen. Tienen prisa.',
  'Tu padre afinaba con los ojos cerrados. Yo le sujetaba la linterna. Para qué, no lo pregunté nunca.',
  'Me gustaba dormir en el Tronador. El de atrás no, que olía a perro.',
  'Los ingenieros dicen que aquí no hay nada que oír. Cobran por eso.',
  'Una vez me hizo limpiar una bujía ocho veces. La novena la limpió él y dijo: «Ves».',
];
const bancoRoom = (G) => sala(G, {
  w: 13, d: 11, h: 4.4, floor: 'epoxi', wall: 'acustico', arrive: [0, 1.6, 0], light: { sky: '#dfeaf4', ground: '#59616a', intensity: 1.15 },
  lamps: [{ x: 0, y: 3.9, z: 8, color: '#eaf4ff', intensity: 26, dist: 12 }, { x: -4, y: 3.8, z: 2, color: '#ffe2bd', intensity: 12, dist: 9 }, { x: 4, y: 3.8, z: 2, color: '#ffe2bd', intensity: 12, dist: 9 }, { x: 0, y: 1.5, z: 3.3, color: '#9be8ff', intensity: 4, dist: 4 }],
  parts(a, col) {
    // the desk, and the glass between the desk and the engine
    a(box(4.2, 0.1, 0.95), '#2c323a', [0, 0.92, 3.35]); a(box(4.0, 0.85, 0.7), '#1f242b', [0, 0.45, 3.45]); a(box(4.2, 0.03, 0.95), '#c3ccd6', [0, 0.975, 3.35]); a(box(1.7, 0.09, 0.5), '#3b434c', [0, 1.02, 3.2], [-0.12, 0, 0]); col(-2.1, 2.1, 2.95, 3.95, 1);
    for (const x of [-0.6, -0.3, 0.3, 0.6]) a(cyl(0.05, 0.055, 0.05, 14), x < 0 ? '#ff9f1c' : '#e9edf2', [x, 1.09, 3.16]); a(cyl(0.018, 0.018, 0.2, 8), '#d8322b', [0, 1.15, 3.22], [0.35, 0, 0]); a(ball(0.045), '#d8322b', [0, 1.25, 3.26]); for (let i = 0; i < 12; i++) a(box(0.06, 0.02, 0.05), i % 5 ? '#8a939c' : '#3ddc84', [-1.75 + (i % 6) * 0.1, 1.0, 3.12 + (i > 5 ? 0.1 : 0)]);
    for (const x of [-1.4, 0, 1.4]) { a(box(1.06, 0.62, 0.05), '#14181d', [x, 1.36, 3.72], [0.24, 0, 0]); a(cyl(0.03, 0.03, 0.3, 8), '#5a636c', [x, 1.1, 3.8]); }
    for (const [x, w] of [[-4.4, 4.2], [4.4, 4.2]]) { a(box(w, 1.05, 0.16), '#4a525b', [x, 0.52, 4.5]); col(x - w / 2, x + w / 2, 4.35, 4.65, 4.4); } a(box(4.7, 1.05, 0.16), '#4a525b', [0, 0.52, 4.5]); col(-2.35, 2.35, 4.35, 4.65, 4.4); a(box(13, 0.5, 0.2), '#4a525b', [0, 4.15, 4.5]); for (let i = 0; i < 7; i++) a(box(0.08, 2.9, 0.14), '#6b747d', [-6.45 + i * 2.15, 2.5, 4.5]);
    // the bench: bed plate, brake, shaft, trunking, exhaust
    a(box(3.0, 0.22, 3.8), '#6d757e', [0, 0.11, 7.7]); for (let i = 0; i < 7; i++) a(box(2.9, 0.02, 0.07), '#3f464e', [0, 0.225, 6.1 + i * 0.52]); for (const x of [-0.55, 0.55]) for (const z of [7.4, 8.5]) { a(box(0.16, 0.62, 0.16), '#d8322b', [x, 0.52, z]); a(box(0.3, 0.05, 0.3), '#33363c', [x, 0.25, z]); }
    a(cyl(0.52, 0.52, 0.6, 28), '#2f5fa8', [0, 0.95, 6.35], [HP, 0, 0]); a(cyl(0.56, 0.56, 0.08, 28), '#c3ccd6', [0, 0.95, 6.04], [HP, 0, 0]); a(cyl(0.56, 0.56, 0.08, 28), '#c3ccd6', [0, 0.95, 6.66], [HP, 0, 0]); a(box(1.3, 0.55, 0.5), '#3b434c', [0, 0.45, 6.35]); a(cyl(0.05, 0.05, 0.75, 12), '#c3ccd6', [0, 0.95, 7.0], [HP, 0, 0]);
    a(cyl(0.09, 0.09, 2.3, 12), '#a9743f', [1.05, 2.15, 8.3]); a(tor(0.35, 0.09, 8, 14, HP), '#a9743f', [0.7, 1.0, 8.3], [0, 0, -HP]); a(cyl(0.22, 0.22, 3.4, 16), '#c3ccd6', [2.75, 3.5, 8.3], [0, 0, HP]); for (let i = 0; i < 8; i++) a(tor(0.225, 0.015, 6, 18), '#8b949d', [1.3 + i * 0.45, 3.5, 8.3], [0, HP, 0]);
    a(box(1.1, 1.9, 0.7), '#e9edf2', [-4.9, 0.95, 10.4]); a(box(1.1, 1.9, 0.7), '#e9edf2', [-3.7, 0.95, 10.4]); for (let i = 0; i < 10; i++) a(box(0.8, 0.025, 0.02), '#8b949d', [-4.9 + (i > 4 ? 1.2 : 0), 1.1 + (i % 5) * 0.12, 10.04]); a(cyl(0.35, 0.35, 1.5, 18), '#2fa36b', [4.7, 0.75, 9.9]); a(cyl(0.35, 0.35, 1.5, 18), '#2fa36b', [5.5, 0.75, 9.9]); a(cyl(0.12, 0.12, 0.2, 10), '#c3ccd6', [4.7, 1.6, 9.9]); col(-5.5, 5.9, 5.2, 11, 2);
    a(box(0.5, 0.3, 0.16), '#d8322b', [-6.35, 1.5, 6.6]); for (let i = 0; i < 9; i++) a(box(0.22, 0.03, 0.03), i % 2 ? '#ffd23f' : '#1c1d20', [-2 + i * 0.5, 0.26, 5.75]);
    // this side: a sideboard with coffee nobody has touched, two chairs, a photograph turned to the wall
    a(box(0.6, 0.9, 1.9), '#5a4632', [6.1, 0.45, 1.5]); a(box(0.66, 0.04, 1.96), '#efe9dd', [6.1, 0.92, 1.5]); a(box(0.32, 0.42, 0.3), '#26292e', [6.15, 1.15, 1.9]); for (let i = 0; i < 3; i++) a(cyl(0.045, 0.035, 0.08, 12), '#ffffff', [5.95, 0.98, 1.0 + i * 0.16]); a(box(0.03, 0.3, 0.4), '#8a6a45', [6.24, 1.1, 1.25], [0, 0, -0.18]); col(5.8, 6.5, 0.5, 2.5, 1.1);
    for (const x of [-3.5, -4.6]) { a(box(0.5, 0.08, 0.5), '#2c323a', [x, 0.48, 1.0]); a(box(0.5, 0.55, 0.07), '#2c323a', [x, 0.82, 0.75], [-0.1, 0, 0]); a(cyl(0.03, 0.03, 0.42, 8), '#8b949d', [x, 0.25, 1.0]); a(cyl(0.25, 0.27, 0.04, 14), '#8b949d', [x, 0.03, 1.0]); col(x - 0.25, x + 0.25, 0.7, 1.25, 0.9); }
  },
  glow(a) { for (const x of [-3.2, 0, 3.2]) a(box(1.9, 0.05, 0.22), '#f4fbff', [x, 4.36, 7.8]); for (const x of [-4, 4]) a(box(1.2, 0.05, 0.16), '#ffe9c8', [x, 4.36, 2]); a(box(0.12, 0.12, 0.05), '#ff4a3a', [2.05, 3.7, 4.38]); },
  make(g, room) {
    const e = new THREE.Group(); e.position.set(0, 0.95, 7.95); e.rotation.y = 0; let real = null; try { real = buildEngine('candela', { stage: 1 }); } catch (err) { console.warn('[banco]', err); } if (real?.children?.length) e.add(real); else { const m = new THREE.Mesh(tint(candelaParts()), G.story2.kit.mat); m.userData.keep = true; e.add(m); real = null; } g.add(e); room.engine = e; room.real = real;
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256; room.cx = cv.getContext('2d'); const tx = room.tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter; const mat = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false });
    [-1.4, 0, 1.4].forEach((x, i) => { const p = new THREE.PlaneGeometry(1.0, 0.56), uv = p.attributes.uv; for (let k = 0; k < 4; k++) uv.setX(k, (uv.getX(k) + i) / 3); const m = new THREE.Mesh(p, mat); m.position.set(x, 1.368, 3.69); m.rotation.set(0.24, PI, 0); g.add(m); });
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.9), new THREE.MeshStandardMaterial({ color: '#bfe6f2', transparent: true, opacity: 0.09, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false })); gl.position.set(0, 2.5, 4.5); g.add(gl); room.end = () => { tx.dispose(); mat.dispose(); gl.material.dispose(); };
  },
});
/** The engine that makes no noise, for whenever engines.js has nothing better. Crank along z, origin at the crank. */
export const candelaParts = () => { const L = [[box(0.36, 0.34, 0.84), '#8b9198', [0, 0.1, 0]], [box(0.3, 0.2, 0.82), '#c3ccd6', [0.02, 0.37, 0], [0, 0, 0.12]], [box(0.26, 0.09, 0.78), '#b0174f', [0.04, 0.5, 0], [0, 0, 0.12]], [box(0.3, 0.16, 0.7), '#3b3f45', [0, -0.15, 0]], [cyl(0.13, 0.13, 0.05, 20), '#55595f', [0, 0, 0.46], [HP, 0, 0]], [cyl(0.06, 0.06, 0.05, 14), '#c3ccd6', [0.17, 0.26, 0.46], [HP, 0, 0]], [cyl(0.17, 0.17, 0.05, 22), '#6d757e', [0, 0, -0.45], [HP, 0, 0]], [cyl(0.055, 0.055, 0.8, 10), '#c3ccd6', [-0.36, 0.36, 0], [HP, 0, 0]], [cyl(0.05, 0.05, 0.75, 10), '#a9743f', [0.36, 0.12, 0], [HP, 0, 0]]]; for (let i = 0; i < 4; i++) { const z = -0.3 + i * 0.2; L.push([cyl(0.026, 0.026, 0.24, 8), '#c3ccd6', [-0.24, 0.36, z], [0, 0, HP - 0.1]], [cyl(0.024, 0.024, 0.24, 8), '#b5763a', [0.27, 0.24, z], [0, 0, 0.9]], [cyl(0.02, 0.02, 0.06, 8), '#17181b', [0.05, 0.56, z]]); } return L; };
/** Gael stays where he is told, whatever keys he presses: s = { x, y, z, heading }. */
export const pin = (G, s, pose) => { const P = G.player; P.position.set(s.x, s.y, s.z); P.velocity.set(0, 0, 0); P.heading = s.heading; if (P.setPose && P.pose?.id !== pose) P.setPose(pose || null, { hold: true, prop: null }); };

function banco(M, run) {
  const G = M.G, I = G.interiors, S = G.story2, ear = S.ear, door = S.bancoDoor, talk = new Chatter(M, 11), at = (x, z, h = 0) => I.spot(door, x, z, h), seat = at(0, 2.45, 0);
  let stage = '', t = 0, vic = null, rpm = 0, mix = 0, sweet = 0, k = run.from?.data.k || 0, hold = 0, note = 0, sus = 0, stop = 0, wait = 0, heat = 0, draw = 0, top = 0, sees = false, vibe = 0; const hist = new Float32Array(64);
  const go = (s) => { stage = run.stage = s; t = 0; }, room = () => (I.room?.door === door ? I.room : null), newSweet = () => { sweet = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.5); };
  const open = (fn) => { G.player.vehicle && G.player.exitVehicle?.(true); I.forceExit(); I.enter(door, { instant: true, at: [0, 2.45, 0] }); const a = at(PASEO[0].x, PASEO[0].z, PASEO[0].h); vic = M._spawnPed(a.x, a.z, { y: a.y, heading: a.heading, arch: 'business', look: look(G, 'valcarcel'), idle: 'look', health: 500 }); if (vic) { vic.ai.still = true; vic.arrowY = 0; } fn?.(); };
  const walk = (dt) => { // Víctor and his rounds
    if (!vic || vic.removed) return; const q = PASEO[stop], p = at(q.x, q.z, q.h), d = hyp(vic.position.x - p.x, vic.position.z - p.z); if (d > 0.35) { const m = vic.ai.move || (vic.ai.move = {}); m.x = p.x; m.z = p.z; m.speed = 1.25; vic.ai.aim = null; sees = false; return; }
    vic.ai.move = null; vic.ai.aim = null; vic.heading = dampAngle(vic.heading, p.heading, 7, dt); sees = !!q.ve; if ((wait += dt) > q.s) { wait = 0; stop = (stop + 1) % PASEO.length; }
  };
  const screen = (dt) => { // three screens, one canvas: revs, the four cylinders as the machine sees them, power
    if ((draw -= dt) > 0) return; draw = 0.07; const R = room(), c = R?.cx; if (!c) return; hist.copyWithin(0, 1); hist[63] = rpm; const aim = stage === 'tira' ? 8000 : MARCAS[Math.min(k, 2)].rpm, ok = Math.abs(rpm - aim) < 220;
    c.fillStyle = '#07141a'; c.fillRect(0, 0, 768, 256); c.font = '700 30px Barlow, Arial, sans-serif'; c.textAlign = 'center'; const X = 640, Y = 158, r = 92, A = (v) => PI * 0.8 + v / 9000 * PI * 1.4; c.lineWidth = 15; c.strokeStyle = '#17323d'; c.beginPath(); c.arc(X, Y, r, A(0), A(9000)); c.stroke(); c.strokeStyle = '#ff4a3a'; c.beginPath(); c.arc(X, Y, r, A(8200), A(9000)); c.stroke(); c.strokeStyle = ok ? '#3ddc84' : '#ffd23f'; c.beginPath(); c.arc(X, Y, r, A(aim - 220), A(aim + 220)); c.stroke();
    c.strokeStyle = '#eef6fa'; c.lineWidth = 5; const an = A(rpm); c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(an) * (r - 4), Y + Math.sin(an) * (r - 4)); c.stroke(); c.fillStyle = '#eef6fa'; c.fillText(String(Math.round(rpm / 10) * 10), X, Y + 68); c.font = '600 20px Barlow, Arial, sans-serif'; c.fillStyle = '#7fb6c6'; c.fillText('VUELTAS', X, 28); c.fillText('CILINDROS', 384, 28); c.fillText('POTENCIA', 128, 28);
    for (let i = 0; i < 4; i++) { const w = stage === 'afina' && i === MARCAS[k].cil ? vibe : 0, hh = 150 * clamp(rpm / 8000, 0.08, 1) * (1 - w * 0.55 * (0.7 + 0.3 * Math.sin(t * 23))); c.fillStyle = '#17323d'; c.fillRect(294 + i * 48, 60, 30, 160); c.fillStyle = w > 0.2 ? '#ffd23f' : '#3ddc84'; c.fillRect(294 + i * 48, 220 - hh, 30, hh); c.fillStyle = '#7fb6c6'; c.fillText(String(i + 1), 309 + i * 48, 246); }
    c.strokeStyle = '#2de2e6'; c.lineWidth = 4; c.beginPath(); for (let i = 0; i < 64; i++) { const y = 226 - hist[i] / 9000 * 176; if (i) c.lineTo(18 + i * 3.5, y); else c.moveTo(18, y); } c.stroke(); c.fillStyle = '#3ddc84'; if (stage === 'tira') c.fillText('TODO CORRECTO', 128, 246); else { c.fillStyle = '#17323d'; c.fillRect(24, 232, 208, 12); c.fillStyle = '#ff9f1c'; c.fillRect(124 + mix * 100, 228, 8, 20); } R.tx.needsUpdate = true;
  };
  const frame = () => { const p = _p2, q = _p3, D = door, shake = clamp(rpm / 9000, 0, 1) * 0.0025 + vibe * 0.004; I.toWorld(D, stage === 'tira' ? 0.8 : 1.05, stage === 'tira' ? 2.35 : 2.55, stage === 'tira' ? 1.5 : 0.9, p); I.toWorld(D, 0.1, stage === 'tira' ? 1.2 : 1.1, 5.4, q); p.y += (Math.random() - 0.5) * shake; G.cameraRig?.setCinematic?.(p, q, stage === 'tira' ? 46 : 54, t < 0.05); };
  const cam = { on: () => { run.cam = 1; }, off: () => { run.cam = 0; G.cameraRig?.clearCinematic?.(); G.cameraRig?.snapBehind?.(); } };
  const throttle = (dt, max, near) => { const up = G.input?.held?.('accelerate'), dn = G.input?.held?.('brake'); rpm = clamp(rpm + (up ? 1500 * (1 - 0.35 * rpm / max) : dn ? -2600 : near ? -250 : -620) * dt + (Math.random() - 0.5) * 40 * dt, 850, max); };
  return {
    guests: { 'Víctor': () => ({ arch: 'business', look: look(G, 'valcarcel'), idle: 'look' }) },
    intro: [
      ['Víctor', 'Firma ahí. Pone que no has estado.'],
      ['Gael', '¿Y si me preguntan dónde he estado?'],
      ['Víctor', 'Conmigo no te van a preguntar. Es lo cómodo de tener abogados.'],
      ['Gael', '¿Qué quieres que haga?'],
      ['Víctor', 'Lo que hacía tu padre. Sentarte delante y callarte. Mis ingenieros solo saben hacer una de las dos.'],
    ],
    start() {
      run.quiet = true; if (G.audio) G.audio.radioBlocked = true; const cp = run.from?.name;
      M._fadeTo(() => { open(() => { newSweet(); ear.start('candela', MARCAS[Math.min(k, 2)].cil); rpm = 850; }); cam.on(); }, { hour: 22.2, title: 'BANCO DE POTENCIA', sub: 'Aldana Motor. Sótano dos. Esto no ha pasado', then: () => { if (cp === 'La tirada larga') { ear.start('candela', 2); go('tira'); return; } go('afina'); M._say([['Berta', 'Te oigo por el pinganillo. Dime números, niño. Adjetivos, no.'], ['Gael', '(Tres marcas. Tres notas.)']]); G.hud?.help?.(`Acelera con {${mando(G, 'gas')}} hasta la marca y busca con {${mando(G, 'lados')}} el punto en que los cuatro suenen iguales`, 9000); } });
    },
    update(dt) {
      if (!stage || stage === 'habla' || stage === 'fin') return; t += dt; talk.tick(dt); const R = room(); if (!R) return; pin(G, seat, 'engine'); walk(dt); screen(dt); frame();
      const eng = R.engine; if (R.real) animateEngine(R.real, { rpm, running: rpm > 100, load: 0.6, temp: 0.6 + heat * 0.5 }, dt); eng.position.x = Math.sin(t * 60) * 0.0012 * (1 + vibe * 6); eng.position.y = 0.95 + Math.sin(t * 47) * 0.0012 * (1 + vibe * 6);
      if (stage === 'afina') {
        const A = MARCAS[k], s = G.input?.drive?.().steer || 0; throttle(dt, 8000, Math.abs(rpm - A.rpm) < 220); mix = clamp(mix + s * dt * 0.55, -1, 1); const off = Math.abs(mix - sweet), inR = Math.abs(rpm - A.rpm) < 220; vibe = clamp((off - 0.05) / 0.5, 0, 1); ear.set(null, rpm, vibe * 0.95, 0.75 + rpm / 14000);
        let d = ''; const cur = (t * 5.2 | 0) % 4; for (let i = 0; i < 4; i++) { const c = i === A.cil && vibe > 0.08 ? (vibe > 0.5 ? '○' : '◐') : '●'; d += (i ? ' ' : '') + (i === cur ? `{${c}}` : c); }
        if (!note) { hold = inR && vibe < 0.09 ? hold + dt : Math.max(0, hold - dt * 1.5); M.objective = !inR ? `Lleva la aguja a {${A.rpm.toLocaleString('es-ES')}} · ${Math.round(rpm / 50) * 50}` : vibe < 0.09 ? `{Ahí}. Que no se mueva · ${M._bar(hold / 1.8, 6)}` : `Afina con {${mando(G, 'lados')}} · ${d}`; if (hold > 1.8) { note = 0.01; G.audio?.play?.('checkpoint', { volume: 0.4 }); M._say([['Gael', `(${A.rpm / 1000} mil. Era ${A.n}.)`.replace('(3 mil', '(Tres mil').replace('(5 mil', '(Cinco mil').replace('(7 mil', '(Siete mil'), 2000]]); } }
        else {
          const w = G.input?.held?.('interact'); if (w) { note += dt / 2.2; if (sees) { sus += dt * 0.6; if (sus > 0.15) M._sayOnce('ojo' + k, [['Víctor', ['¿Qué escribes?', 'Antes apuntaba yo. Tu padre no me dejaba enseñarlo.', '¿Otra vez el bolígrafo?'][k], 2200]]); } } else sus = Math.max(0, sus - dt * 0.05);
          M.objective = (sees ? '{Víctor te mira las manos}: espera' : `Mantén {${M._k('usar')}} y apúntalo ahora`) + ` · Nota ${M._bar(note, 6)}` + (sus > 0.05 ? ` · Sospecha ${M._bar(sus, 6)}` : ''); if (sus >= 1) { M._failStory('Víctor te ha pedido el bolígrafo. Y la nota. Muy bajito'); return; }
          if (note >= 1) { note = 0; hold = 0; k++; if (k < 3) { M._checkpoint(`${k} de 3`, { k }); newSweet(); ear.start('candela', MARCAS[k].cil); M._say([['Berta', ['Tres mil, apuntado. Tu padre ahí ponía un punto menos. Era de los que ahorran.', 'Cinco mil. Vas bien. No te lo digo dos veces.'][k - 1]]]); } else { M._checkpoint('La tirada larga', { k: 3 }); go('habla'); M.objective = ''; ear.start('candela', 2); M._scene([['Víctor', 'Ahora súbelo. Hasta donde se deje.'], ['Gael', '¿Hasta cuánto se deja?'], ['Víctor', 'Ocho mil doscientas. Ahí se nos cansa. Las máquinas no ven por qué.'], ['Gael', '¿Y tú?'], ['Víctor', 'Yo pago las máquinas.']], () => { run.cam = 1; stop = 0; wait = -30; rpm = 3000; go('tira'); G.hud?.help?.(`Sube con {${mando(G, 'gas')}}. Las pantallas no lo van a ver: {escucha el tercero} y suelta a tiempo`, 8000); }, { 'Víctor': vic }); } }
        }
        if (!note && t > 6 && stop && Math.random() < dt * 0.3) talk.say('charla', 'Víctor', CHARLA_BANCO, 13);
      } else if (stage === 'tira') {
        throttle(dt, 8400); const bad = clamp((rpm - 7500) / 650, 0, 1), beat = bad * (0.55 + 0.45 * Math.sin(t * (3 + bad * 5))); vibe = bad * 0.25; top = Math.max(top, rpm); heat = rpm > 7900 ? Math.min(1, heat + dt * (0.22 + (rpm - 7900) / 700)) : Math.max(0, heat - dt * 0.3); ear.set(null, rpm, clamp(bad * 0.5 + beat * 0.5, 0, 1), 0.75 + rpm / 14000);
        if (heat > 0.05) G.cameraRig?.shake?.(0.02 * heat, 0.1); let d = ''; for (let i = 0; i < 4; i++) d += (i ? ' ' : '') + (i === 2 && bad > 0.08 ? (beat > 0.5 ? '○' : '◐') : '●');
        M.objective = top < 7950 ? `Sube a {8.000} · ${Math.round(rpm / 50) * 50} · ${d}` : rpm > 7000 ? `{Suelta}. El tercero no respira · ${d}` : 'Déjalo caer'; if (rpm > 4500) M._sayOnce('s1', [['Víctor', 'Sigue.', 1400]]); if (rpm > 7300) M._sayOnce('s2', [['Víctor', 'Todo en verde. Sigue.', 1800]]); if (top >= 7950 && rpm > 7600) M._sayOnce('s3', [['Víctor', 'Un poco más, Gael.', 1600]]);
        if (heat >= 1 || rpm >= 8200) { ear.stop(); rpm = 0; G.audio?.play?.('clunk', { volume: 1, pitch: 0.5 }); M._failStory('A 8.200 se ha callado. Las pantallas siguen en verde'); return; }
        if (top >= 7950 && rpm < 5200) { go('habla'); M.objective = ''; fin(); }
        if (t > 90) M._failStory('Víctor ha mirado el reloj y luego la puerta');
      }
    },
    cleanup() { ear.stop(); G.player.setPose?.(null); if (G.audio) G.audio.radioBlocked = false; if (room()) I.forceExit(); },
  };
  function fin() {
    const calm = () => { rpm = 850; ear.set(null, 850, 0, 0.35); }; calm(); M._scene([['Víctor', 'Has levantado.', 1700]], () => M._ask({ who: 'Víctor', text: '«¿Por qué?»', options: [{ id: 'avisa', label: 'El tercero deja de respirar.' }, { id: 'calla', label: 'Se me ha ido el pie.' }], onPick: (id) => {
      const F = G.vida?.flags, L = G.vida?.rel; if (F) F.banco = id === 'avisa' ? 'avisa' : 'calla'; if (L) L.valcarcel = (L.valcarcel || 0) + (id === 'avisa' ? 1 : -1);
      M._scene(id === 'avisa' ? [['Víctor', 'Ninguna máquina ha dicho eso.'], ['Gael', 'Ninguna ha limpiado una bujía ocho veces.'], ['Víctor', '¿Y si te digo que ya lo sabía?'], ['Gael', 'Entonces te diría que no lo subas.'], ['Víctor', 'Qué curioso. A mí eso no me lo dijo nadie.']]
        : [['Víctor', 'El pie.'], ['Gael', 'He dormido poco.'], ['Víctor', 'Tu padre también cambiaba de tema. Se le ponía esa misma cara.'], ['Gael', '¿Cuál?'], ['Víctor', 'La de quien ha oído algo y ha decidido por ti.']], () => {
        ear.stop(); M._fadeTo(() => { cam.off(); G.player.setPose?.(null); I.forceExit(); const v = M.places.m_valcarcel; if (v) M._goto({ x: v.x + 1.5, z: v.z + 1.5, y: 0, heading: v.heading || 0 }); }, { hour: 23.8, then: () => { go('fin'); M._scene([['Gael', 'Berta. Es él.'], ['Berta', '¿Suena?'], ['Gael', 'No.'], ['Berta', 'Entonces es él.'], ['Gael', 'Se muere por arriba y ni la máquina se entera. Hay que sacarlo de ahí.'], ['Berta', 'Sacarlo, dice. Como si fuera una muela.']], () => M._passStory(run.def.reward, [], `Banco de potencia · +${formatMoney(run.def.reward)}`)); } });
      }, { 'Víctor': vic });
    } }), { 'Víctor': vic });
  }
}

// ================================================================================================ Fotos desde arriba
// off: middle of the window seen from the villa; lo..hi height, r radius, max km/h of the machine, sec exposure. orbit: rad/s round the house
const FOTOS = [
  { at: [-200, 448], cap: 'La entrada', off: [6, 36], r: 27, lo: 24, hi: 44, max: 11, sec: 3.2, tip: 'Entra en la {luz} y quieto', say: [['Sami', 'Cinco villas y la misma valla. Cinco vecinos no se ponen de acuerdo ni en una valla. Esta es la entrada.']] },
  { at: [-278, 370], cap: 'El cronómetro', off: [4, 32], r: 23, lo: 15, hi: 27, max: 9, sec: 3.4, tip: 'Esta, más {bajo}. Con cuidado', say: [['Sami', 'La segunda. Eso del jardín no es una barbacoa. Baja, que quiero verle la antena.']] },
  { at: [-361, 448], cap: 'La curva', off: [0, 40], r: 20, lo: 24, hi: 42, max: 16, sec: 6, orbit: 0.17, tip: 'La ventana {se mueve}: acompáñala', say: [['Sami', 'La tercera. Han asfaltado alrededor de la casa. Dale la vuelta conmigo, despacio.']] },
  { at: [-440, 448], cap: 'El motor', off: [-6, 34], r: 17, lo: 30, hi: 41, max: 7, sec: 4, tip: 'Pulso firme: {ventana estrecha}', say: [['Sami', 'La cuarta. Hay una grúa de taller en el porche. Y cuelga algo.']] },
  { at: [-518, 448], cap: 'La cena', off: [16, 50], r: 22, lo: 30, hi: 48, max: 7, sec: 4.6, tip: 'Despacio y {sin bajar}: que no te oigan', say: [['Sami', 'La quinta. Aquí sí vive alguien, y está cenando. Despacio y sin bajar.']] },
];

function sobrevuelo(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, K = G.story2.kit, talk = new Chatter(M, 9), album = run.data.album = run.from?.data.album?.slice() || [];
  let stage = '', t = 0, heli = null, chispa = null, i = 0, exp = 0, ang = 0, blur = 0, noise = 0, off = 0, table = null, ramos = null, boss = null, chop = null, think = 0, hid = 0, plate = 0, seen = false, lx = 0, lz = 0, marisol = null;
  const go = (s) => { stage = run.stage = s; t = 0; }, V = FOTOS.map((f) => { const b = nearestVilla(W, ...f.at), r = b.rect; return { x: (r[0] + r[1]) / 2, z: (r[2] + r[3]) / 2, d: b.doors[0] }; });
  const land = { x: 446, z: 150 }, win = { x: 0, z: 0, lo: 0, hi: 0, r: 0 };
  const garden = (k) => { const d = V[k].d; if (table) table.visible = false; table = K.put(['garita', 'crono', 'frenada', 'motor', 'mesa'][k], d.ox + 9.5, 0.02, d.oz + 4.5, k === 4 ? 0.5 : 0); };
  const fly = (x, y, z, h) => { heli = M._spawnVeh('heli', x, z, h, { y, heading: h, livery: 0 }); if (!heli) return; A.launch(heli, { speed: 0 }); M._board(heli); chispa = M._spawnPed(x + 3, z, { arch: 'casual', look: look(G, 'chispa'), idle: 'stand' }); if (chispa) N.seatPed(chispa, heli, 0); };
  const dinner = () => {
    garden(4); const p = table.position, c = Math.cos(0.5), s = Math.sin(0.5), put = (k, o) => { const q = M._spawnPed(p.x + s * k * 1.12, p.z + c * k * 1.12, { heading: 0.5 + (k > 0 ? PI : 0), idle: 'sitDine', seatH: 0.48, deskH: 0.75, ...o }); if (q) { q.position.x = p.x + s * k * 1.12; q.position.z = p.z + c * k * 1.12; q.heading = 0.5 + (k > 0 ? PI : 0); q.ai.still = true; } return q; };
    ramos = put(-1, { arch: 'business', look: look(G, 'ramos') }); boss = put(1, { arch: 'business', look: look(G, 'valcarcel') });
  };
  // Sami's telephoto lens: from the side he flies on, but as close to the garden as the picture deserves
  const lens = () => {
    const q = table.position, v = V[Math.min(i, 4)], ax = heli.position.x - q.x, az = heli.position.z - q.z, l = hyp(ax, az) || 1; if (i === 4) { _p0.set(q.x + 5.4, 1.7, q.z - 3.0); _p1.set(q.x, 1.0, q.z); return 38; }
    _p0.set(q.x + (ax / l) * 13 + 7, 9.5, q.z + Math.max(7, (az / l) * 13)); _p1.set(q.x * 0.72 + v.x * 0.28, 1.6, q.z * 0.72 + v.z * 0.28); return 50;
  };
  const guests = () => { M._sayOnce('cena', [['Gael', 'El de la servilleta al cuello.'], ['Sami', 'Acerco. Acerco... Ay. A ese señor le he pagado yo multas.']]); };
  const chaser = (x, z) => { // the police helicopter: it follows what it sees, and only what it sees
    const y = Math.max(heli.y + 30, roofUnder(W, x, z) + 30); chop = M._spawnVeh('heli', x, z, Math.atan2(heli.position.x - x, heli.position.z - z), { y, heading: Math.atan2(heli.position.x - x, heli.position.z - z), livery: 1, driver: 'script' });
    if (!chop) return; A.launch(chop, { speed: 10 }); chop.air.light = true; chop.name = 'Rotativo Uno'; lx = heli.position.x; lz = heli.position.z;
  };
  const pursue = (dt) => {
    if (!M._vehOk(chop)) { chop = null; return; }
    const p = heli.position, q = chop.position, d = hyp(p.x - q.x, p.z - q.z); _p0.set(q.x, chop.y + 1, q.z); _p1.set(p.x, heli.y + 1, p.z).sub(_p0); const L = _p1.length(); _p1.multiplyScalar(1 / (L || 1));
    if ((think -= dt) <= 0) {
      think = 0.45; const hit = W.raycast(_p0, _p1, L); seen = d < 340 && (!hit || hit.dist > L - 4); if (seen) { lx = p.x + heli.velocity.x * 1.6; lz = p.z + heli.velocity.z * 1.6; }
      const ux = (lx - q.x) / (hyp(lx - q.x, lz - q.z) || 1), uz = (lz - q.z) / (hyp(lx - q.x, lz - q.z) || 1); let y = seen ? heli.y + 12 : Math.max(45, heli.y); for (const k of [0, 22, 48, 80]) y = Math.max(y, roofUnder(W, q.x + ux * k, q.z + uz * k) + 16);
      A.autopilot(chop, [{ x: lx, y: Math.min(y, 330), z: lz, speed: seen ? (d > 150 ? 44 : 23) : 20 }]);
    }
    hid = clamp(hid + (seen ? -0.35 : 1) * dt, 0, 9); plate = clamp(plate + (seen && L < 60 && t > 7 ? dt / 13 : -dt / 40), 0, 1);
  };
  return {
    guests: { Sami: () => ({ arch: 'casual', look: look(G, 'chispa'), idle: 'chat' }) },
    intro: [
      ['Nadia', 'Un kilómetro ocho de carretera y ni un metro en el mapa. Ya sé dónde no está.'],
      ['Sami', 'Cinco villas en Altamira. Cinco dueños y una sola notaria. Desde la calle solo se ve seto.'],
      ['Gael', 'Prat nos presta el Tábano.'],
      ['Sami', 'Tú me dejas quieto donde yo diga. Yo hago la foto y me callo. Lo de callarme es orientativo.'],
      ['Nadia', 'Yo os espero en la playa.'],
      ['Gael', 'Creía que ibas a discutir.'],
      ['Nadia', 'Me mareo, Montero. No se lo cuentes a nadie.'],
    ],
    start() {
      run.quiet = true; daylight(G, 7, 17.2, 17); run.clock = { rate: 0.3, to: 18.45 }; const cp = run.from; if (cp) run.clock = { rate: 0.2, to: 19.15 };
      if (cp?.name === 'La cuarta villa') { G.time.hour = 18; i = 3; fly(-300, 46, 470, -HP); garden(3); go('fotos'); return; }
      if (cp?.name === 'Rotativo Uno') { G.time.hour = 18.9; i = 5; fly(-440, 48, 470, 2.4); chaser(-590, 480); go('huida'); return; }
      if (cp?.name === 'La playa') { G.time.hour = 19; i = 5; fly(250, 90, 100, HP); go('playa'); return; }
      M._fadeTo(() => { fly(-60, 60, 610, -2.3); garden(0); }, { hour: 17, title: 'FOTOS DESDE ARRIBA', sub: 'Cinco jardines, un carrete y mucho viento', then: () => { go('fotos'); M._say([['Sami', 'Las villas, ahí delante. Yo disparo: tú ponme en el sitio y no respires.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const P = G.player;
      if (stage === 'fin' || stage === 'cena') return;
      if (!M._vehOk(heli)) { M._failStory('Del Tábano ya solo queda la foto'); return; }
      if (stage !== 'sobre' && !M._playerIn(heli)) { off += dt; if (!heli.air.onGround || off > 14) { M._failStory('Has dejado a Sami en el aire. Y sin manos: lleva la cámara'); return; } M.objective = 'Vuelve al {Tábano}'; M.target = heli.position; M._goldTarget = heli; return; }
      M._goldTarget = null; off = 0; const p = heli.position, y = heli.y, sp = hyp(heli.velocity.x, heli.velocity.z);
      if (stage === 'fotos') {
        const f = FOTOS[i], v = V[i]; if (f.orbit) ang += f.orbit * dt; const c = Math.cos(ang), s = Math.sin(ang);
        win.x = v.x + (f.orbit ? f.off[0] * c + f.off[1] * s : f.off[0]); win.z = v.z + (f.orbit ? f.off[1] * c - f.off[0] * s : f.off[1]); win.lo = f.lo; win.hi = f.hi; win.r = f.r;
        const d = hyp(p.x - win.x, p.z - win.z), inR = d < f.r, inY = y > f.lo - 1 && y < f.hi, ok = inR && inY, quiet = sp < f.max; K.window(win, ok ? (quiet ? 2 : 1) : 0); M.target = win;
        if (d < 150) M._sayOnce('v' + i, f.say);
        if (d < 95) M._sayOnce('t' + i, [['Sami', { 0: 'En la luz, y quieto. Un trípode no opina.', 1: 'Ojo con la antena. Eso no es una opinión, es hierro.', 2: 'Acompaña la ventana. Como si bailaras con una caseta.', 3: 'Ventana pequeña. No respires. Yo llevo un rato.', 4: 'Si bajas, nos oyen. Y hoy traigo el micro de cañón: prefiero oírlos yo.' }[i]]]);
        if (ok && quiet) { exp += dt; blur = 0; } else { exp = Math.max(0, exp - dt * 0.35); if (ok && !quiet && (blur += dt) > 1.6) { blur = 0; talk.say('blur', 'Sami', ['Movida. Parece un cuadro.', '¡Frena! ¡Es una foto, no un estornudo!', 'Otra. Voy a tener que hacer una exposición.'], 6); } }
        if (i === 4) {
          const q = table.position, dq = hyp(p.x - q.x, p.z - q.z); noise = clamp(noise + (y < 27 && dq < 70 || dq < 17 && y < 50 ? dt * 0.24 : -dt * 0.12), 0, 1); if (d < 60) guests();
          if (noise > 0.45) talk.say('ruido', 'Sami', ['¡Sube, que se les vuela el mantel!', '¡Han mirado! ¡Arriba, arriba!'], 5);
          if (noise >= 1) { M._failStory('Han mirado arriba y han saludado. Por el nombre'); return; }
        }
        const need = !inR ? f.tip : y >= f.hi ? `{Baja} ${Math.ceil(y - f.hi)} m` : y < f.lo ? `{Sube} ${Math.ceil(f.lo - y)} m` : !quiet ? '{Frena}: sale movida' : '¡Quieto! {Disparando}';
        M.objective = i === 4 && noise > 0.05 ? `${need} · Ruido ${M._bar(noise, 5)}` : `Foto ${i + 1}/5 · ${need}` + (exp > 0.05 ? ` ${M._bar(exp / f.sec, 5)}` : '');
        if (exp >= f.sec) {
          exp = 0; const fov = lens(); album[i] = K.snap(_p0, _p1, fov, f.cap, [heli.object, P.object]);
          if (i === 4) {
            K.window(null); M._hideCps(); go('cena'); M.objective = ''; M.target = null;
            M._scene([
              ['Víctor', 'Un kilómetro ocho. Y en el registro, cinco jardines.'],
              ['Cobos', 'Yo jardines veo pocos. En casa estoy más en la cocina.'],
              ['Víctor', '¿Qué tal la campana? Bien. Me alegro. El chico de Montero ha vuelto: que nadie le moleste.'],
              ['Cobos', '¿Que no le moleste?'],
              ['Víctor', 'Que le dejen buscar. ¿Oye usted eso?'],
            ], () => {
              M._checkpoint('Rotativo Uno', { album: album.slice() }); i = 5; chaser(p.x - 130, p.z + 30); go('huida');
              M._sayNow([['Sami', 'Cobos. Con servilleta de tela.'], ['Megafonía', '¡Atención, helicóptero! ¡Aquí la policía! ¡Identifíquese!', 3400], ['Gael', 'No suena a que quieran copia.'], ['Sami', '¡Entre las torres del centro! ¡Lo que no ven no lo siguen! ¡Es un dato provisional!']]);
              G.hud?.help?.('Pon {edificios} entre su helicóptero y el tuyo hasta que te pierdan', 7000);
            }, { Víctor: boss, Cobos: ramos }, { pair: true });
            return;
          }
          M._say([['Sami', ['La tengo. Barrera, garita y un señor que no es jardinero.', 'Clavada. Cronómetro, antena y una silla. Nadie cronometra un césped.', '¡Mira la goma! Frenan en todas. En la última, no.', 'Un motor colgado, con una manta encima. Como si tuviera frío.'][i]]]);
          i++; garden(i); if (i === 3) M._checkpoint('La cuarta villa', { album: album.slice() }); if (i === 4) { dinner(); run.clock = { rate: G.time.hour < 18.4 ? 2.5 : 1, to: 18.95 }; }
        }
        if (heli.air.onGround && t > 5) talk.say('suelo', 'Sami', ['Desde aquí solo veo seto.'], 14);
      } else if (stage === 'huida') {
        pursue(dt); K.window(null); const d = chop ? hyp(p.x - chop.position.x, p.z - chop.position.z) : 999; if (!chop) { hid = 9; }
        for (const q of [ramos, boss]) if (q && !q.removed && t > 6) M._drop(q);
        const tower = { x: -120, z: 27 }; M.target = hyp(p.x - tower.x, p.z - tower.z) > 260 ? tower : chop?.position || null; M._arrowTargets = null;
        M.objective = seen ? `Escóndete entre las {torres}` + (plate > 0.03 ? ` · Matrícula ${M._bar(plate, 5)}` : ` · ${Math.round(d)} m`) : `Te {pierden de vista} ${M._bar(hid / 6.5, 6)}`;
        if (t > 9) talk.say(seen ? 'mega' : 'busca', seen ? 'Megafonía' : 'Sami', seen ? ['¡Deténgase en el arcén más próximo!', '¡Vaya más despacio, que mi compañero tiene mala letra!', '¡Última advertencia! ¡La anterior también!', '¡Reduzca! ¡Que nos mareamos todos!'] : ['Quieto detrás del edificio. En la quinta nos saludan. No saludes.', 'Nos buscan donde estábamos. Como todo el mundo.'], 9);
        if (plate >= 1) { M._failStory('Te han leído la matrícula. En voz alta'); return; }
        if (hid >= 6.5) { go('playa'); M._checkpoint('La playa', { album: album.slice() }); if (chop) { A.autopilot(chop, [{ x: chop.position.x + 200, y: 200, z: -560, speed: 45 }, { x: chop.position.x, y: 240, z: -1000, speed: 55 }]); } M._sayNow([['Megafonía', 'Central, perdido. Era del color del cielo. Del de las siete.', 3200], ['Sami', '¡Fuera! Nadia espera en la playa, junto al paseo. Suave, que llevo los carretes en la boca.']]); }
      } else if (stage === 'playa') {
        if (!marisol && hyp(p.x - land.x, p.z - land.z) < 230) { marisol = M._spawnPed(land.x - 11, land.z + 3, { arch: 'business', look: look(G, 'marisol'), heading: HP, idle: 'wave' }); }
        const d = hyp(p.x - land.x, p.z - land.z); M._cp(0, land.x, land.z, undefined, 6); M.target = land; M.objective = 'Aterriza en la {playa}, junto a Nadia' + (d < 90 ? ` · ${Math.round(heli.air.agl)} m` : '');
        if (heli.air.onGround && d < 34) {
          go('fin'); M.objective = ''; M.target = null; M._hideCps();
          M._fadeTo(() => { P.exitVehicle?.(true); if (!marisol || marisol.removed) marisol = M._spawnPed(land.x - 11, land.z + 3, { arch: 'business', look: look(G, 'marisol'), heading: HP, idle: 'chat' }); N.unseatPed(chispa, land.x - 9.4, 0, land.z + 5.4); M._goto({ x: land.x - 8.8, z: land.z + 3, y: 0, heading: -HP }); M._pose(marisol, 'chat', P.position); M._pose(chispa, 'phone', P.position); M._fists(); K.sheet(album); }, {
            then: () => M._scene([
              ['Nadia', 'Cinco jardines por fuera. Por dentro, un circuito.'],
              ['Sami', 'Un kilómetro ocho. Lo he medido en piscinas.'],
              ['Gael', 'Hay frenadas en todas las curvas menos en la última.'],
              ['Sami', '¿Y eso es bueno?'],
              ['Gael', 'Eso es que el coche llegó a la última sin motor. Si tiene a mi padre, lo tiene ahí.'],
              ['Nadia', '«Que le dejen buscar». Eso no lo dice alguien que ya ha encontrado, Gael.'],
            ], () => { const c = run.def.reward; M._passStory(c, [], `Fotos desde arriba · +${formatMoney(c)}`); }, { Nadia: marisol, Sami: chispa }),
          });
        }
      }
    },
    cleanup() { if (chop && !chop.removed) { chop.driver = null; G.vehicles.remove(chop); } for (const q of [ramos, boss, chispa]) if (q && !q.removed) M._drop(q); K.clear(); },
  };
}

// ================================================================================================ La silla de Cobos
const MESAS = [ // desks of the upper floor of the station, where one stands in front of them (local) and what is on them
  { x: -5.6, z: 5.0, t: 'Tres tazas, tres cafés y un expediente que se llama «Expediente». Aquí no es.' },
  { x: -2.2, z: 5.0, prop: 'plastico', t: 'Un cactus de plástico con el precio puesto. Agente Cifuentes: vende hasta las grapas.' },
  { x: 1.2, z: 5.0, t: 'Una foto de un barco y un cartel: «Vuelvo en cinco minutos». Tiene polvo.' },
  { x: -5.6, z: 8.6, t: 'Un catálogo de cocinas, abierto por las campanas. Debajo, doce cafés a deber.' },
  { x: -2.2, z: 8.6, t: 'Revistas de pesca. La papelera, más limpia que la mesa.' },
  { x: 1.2, z: 8.6, prop: 'cactus', ok: 1, t: 'Un cactus vivo. Una lata de galletas sin galletas: recibos, por años.' },
];
const RONDAS = [ // [arch look], stops local x, z, heading, seconds
  { stops: [[-3.9, 6.7, HP, 2.2], [3.4, 6.7, HP, 2.6], [3.4, 11.4, PI, 1.4], [-3.9, 11.2, PI, 2.4]], v: 1.35 },
  { stops: [[5.4, 3.2, PI, 2.4], [5.4, 7.2, -HP, 2.6]], v: 1.2 },
];

function quiroga(M, run) {
  const G = M.G, I = G.interiors, N = G.npcs, K = G.story2.kit, W = G.world, talk = new Chatter(M, 8), out = M.places.m_quiroga, FL = { floor: 'planta' };
  const S = (x, z, h = 0, o) => I.spot('police', x, z, h, 0, o), desk = S(-0.3, 4.9, 0), DESK_Y = 0.76;
  let stage = '', t = 0, sus = 0, guards = [], uses = [], placed = !!run.from?.data.placed, ramosP = null, alarm = false, said = 0, lady = null, wasWalk = G.player.walkMode, quit = 0, seenBy = null;
  const go = (s) => { stage = run.stage = s; t = 0; };
  // --- eyes
  const beat = (stops, v, ped) => { // walks the round and looks where each stop says
    const R = { i: 0, w: 0 }; ped.controller = (p, dt = 1 / 60) => { const s = stops[R.i]; if (R.w > 0) { R.w -= dt; p.ai.move = null; p.heading += wrapAngle(s.h - p.heading) * Math.min(1, dt * 5); p.ai.wantH = p.heading; if (R.w <= 0) R.i = (R.i + 1) % stops.length; return; } if (hyp(s.x - p.position.x, s.z - p.position.z) < 0.35) { R.w = s.w; return; } const m = p.ai.move || (p.ai.move = {}); m.x = s.x; m.z = s.z; m.speed = v; p.ai.aim = null; };
  };
  const cop = (stops, v, o = {}) => { const L = stops.map(([x, z, h, w]) => { const s = S(x, z, h, FL); return { x: s.x, z: s.z, h: s.heading, w }; }), a = L[0], p = M._spawnPed(a.x, a.z, { y: 1000, arch: 'cop', heading: a.h, idle: 'stand', health: 160, ...o }); if (p) { p.eye = 4.5; beat(L, v, p); guards.push(p); } return p; };
  const upstairs = () => {
    for (const p of guards) M._drop(p); guards = []; for (const r of RONDAS) cop(r.stops, r.v); if (placed) boss();
    for (const u of uses.splice(0)) I.removeUse(u); const base = I.room?.uses || []; for (const u of base) if (u.label === 'mirar el ordenador') u.hidden = true;
    for (const m of MESAS) { const s = S(m.x, m.z - 0.1, 0, FL); if (m.prop) { const w = S(m.x + 0.52, m.z - 0.52, 0, FL); K.put(m.prop, w.x, 1000 + DESK_Y, w.z, s.heading); } if (placed && m.ok) { const w = S(m.x - 0.1, m.z - 0.5, 0, FL); K.put('sobre', w.x, 1000 + DESK_Y, w.z, s.heading + 0.2); } if (!placed) uses.push(I.addUse({ x: m.x, z: m.z - 0.98, r: 1.15, y: 0, label: 'mirar la mesa', fn: () => peek(m) })); }
  };
  const peek = (m) => {
    if (placed || M.choice || stage !== 'mesas') return; M._ask({ who: 'La mesa', text: m.t, options: [{ id: 'no', label: 'Seguir buscando' }, { id: 'si', label: 'Dejar aquí la página' }], onPick: (id) => {
      if (id !== 'si') return; if (!m.ok) { M._failStory(m.prop ? 'Era el cactus de plástico. Cifuentes ya ha vendido la página 3' : 'Has dejado la página en la mesa equivocada. Ya es un posavasos'); return; }
      placed = true; for (const u of uses.splice(0)) I.removeUse(u); const w = S(m.x - 0.1, m.z - 0.5, 0, FL); K.put('sobre', w.x, 1000 + DESK_Y, w.z, w.heading + 0.2); G.audio?.play?.('pickup'); M._checkpoint('El sobre', { placed: true }); go('baja');
      M._sayNow([['Gael', 'La página, en la lata. Ahora, a salir como quien ha venido a por un certificado.'], ['Cobos', '¿Quién me ha tocado el catálogo?', 2600]]); boss();
    } });
  };
  const boss = () => { ramosP = cop([[2.9, 2.3, HP, 1.6], [-0.4, 6.7, PI, 2.6], [-6.9, 6.7, HP, 3.0], [-0.4, 6.7, 0, 1.8]], 1.45, { arch: 'business', look: look(G, 'ramos') }); if (ramosP) { ramosP.eye = 5.4; ramosP.ramos = true; ramosP.arrowY = 2.6; } };
  const busted = () => { // he has been seen
    if (alarm) return; if (!placed) { M._failStory('Te han visto husmeando. Esta noche duermes aquí'); return; }
    alarm = true; run.quiet = false; G.player.walkMode = false; K.cones.forEach((_, i) => K.cone(i, null)); go('corre'); G.audio?.play?.('bell', { volume: 1 }); G.police?.setWanted?.(2);
    M._sayNow([['Cobos', '¡ESE! ¡El de la chaqueta mostaza! ¡Cerrad las puertas! ¿Quién tiene las llaves de las puertas?', 3800], ['Gael', 'Ya salía. Ahora salgo más deprisa.']]);
  };
  const watch = (dt) => {
    const P = G.player, pp = P.position, run2 = P.isSprinting; let top = 0; seenBy = null; const L = stage === 'baja' && said === 9 ? [] : guards;
    for (let i = 0; i < K.cones.length; i++) {
      const p = L[i]; if (!p || p.removed || !p.alive || Math.abs(p.position.y - pp.y) > 2) { K.cone(i, null); continue; }
      const dx = pp.x - p.position.x, dz = pp.z - p.position.z, d = hyp(dx, dz), a = Math.abs(wrapAngle(Math.atan2(dx, dz) - p.heading)); let k = 0;
      if (d < p.eye && a < 0.66) k = (1.25 - d / p.eye) * (run2 ? 1.5 : 1) * (p.ramos ? 1.35 : 1); else if (d < 1.1) k = 0.45; else if (run2 && d < 7) k = 0.3;
      if (k && d > 1.2) { _p0.set(p.position.x, pp.y + 1.5, p.position.z); _p1.set(dx / d, 0, dz / d); const h = W.raycast(_p0, _p1, d); if (h && h.dist < d - 0.3) k = 0; }
      if (k > top) { top = k; seenBy = p; } K.cone(i, p.position, p.heading, p.eye, k > 0 ? '#ff3048' : p.ramos ? '#ff9f1c' : '#ffd23f');
    }
    sus = clamp(sus + (top ? top * dt * 0.46 : -dt * 0.22), 0, 1); if (sus >= 1) busted();
    if (top && sus > 0.35) talk.say(seenBy.ramos ? 'ra' : 'ag', seenBy.ramos ? 'Cobos' : 'Agente', seenBy.ramos ? ['A esa espalda la he invitado yo a café.', 'Eh. Siéntate, que de pie pareces sospechoso.'] : ['¿Usted es de mantenimiento o de arriba?', 'Oiga, el lavabo es abajo.', '¿Le conozco de algo? Tengo mucha memoria, pero mal archivada.'], 5);
  };
  const bar = () => (sus > 0.02 ? ` · Sospecha ${M._bar(sus, 6)}` : '');
  // Dalia has been behind him all week. She reads the receipt with the engine running, and then without it
  const cromo = (done) => {
    const F = G.vida?.flags || {}, R = G.vida?.rel || {}, r = M._roadNear(out.x, out.z, 45), h = r.heading || 0, c = Math.cos(h), s = Math.sin(h), side = (out.x - r.x) * c - (out.z - r.z) * s > 0 ? 1 : -1; let dal = null, her = null; const pp = G.player.position;
    M._fadeTo(() => {
      M._drop(lady); her = M._spawnVeh('muscle', r.x, r.z, h, { color: CROMO, parked: true, locked: true }); if (her) { her.engineOn = true; her.lightsOn = true; } const x = r.x + c * side * 4.4, z = r.z - s * side * 4.4;
      dal = M._spawnPed(x, z, { arch: 'casual', look: look(G, 'dalia'), idle: 'lean', health: 400 }); M._goto({ x: x + c * side * 1.9 + s * 0.6, z: z - s * side * 1.9 + c * 0.6, y: 0, heading: Math.atan2(-c * side, s * side) }); if (dal) { N.faceTo?.(dal, pp.x, pp.z); M._pose(dal, 'armsCrossed', pp); }
    }, { hold: 0.7, then: () => { const cast = { Cromo: dal }; M._scene([
      ['Cromo', 'Llevas una semana mirando por el retrovisor. Te ahorro el cuello.'],
      ['Gael', 'Lee la fecha.'],
      ['Cromo', '«Recibido. Después de la presentación.» Es su letra. Cierra las aes como quien cierra una puerta.'],
      ['Cromo', 'Ella salió el veintitrés. ¿Quién más lo sabía?'],
    ], () => { if (her) her.engineOn = false; G.audio?.play?.('clunk', { position: her?.position, volume: 0.5, pitch: 0.7 }); M._later2(0.9, () => { if (run !== M.run) return; M._ask({ who: 'Cromo', text: '«¿Quién más?» Ha apagado el coche.', options: [{ id: 'verdad', label: 'Mi padre. Le dijo que no pasara de ocho mil. No le dijo por qué.' }, { id: 'calla', label: 'El que firma.', sub: 'Es lo que pone en el papel' }], onPick: (id) => {
      const v = id !== 'calla', side2 = v || F.nave === 'chico'; F.elena = v ? 'verdad' : 'calla'; F.dalia = side2 ? 1 : 0; R.dalia = (R.dalia || 0) + (v ? 3 : side2 ? 1 : -1);
      M._scene(v ? [['Cromo', 'Preguntó. Elena siempre preguntaba.'], ['Gael', 'Preguntó.'], ['Cromo', 'Podías habértelo guardado.'], ['Gael', 'En mi casa ya nos hemos guardado bastante.'], ['Cromo', 'El coche se queda aquí. Es suyo. Yo vuelvo andando.']]
        : side2 ? [['Cromo', 'Eso no es lo que te he preguntado.'], ['Cromo', 'Nico conserva las manos. Por eso no te lo pregunto otra vez.'], ['Gael', '¿Qué vas a hacer?'], ['Cromo', 'Devolver un coche.']]
          : [['Cromo', 'Eso no es lo que te he preguntado.'], ['Gael', 'Es lo que hay firmado.'], ['Cromo', 'Los Montero contestáis con papeles. Él, por lo menos, contesta con trabajo.']], done, cast);
    } }); }); }, cast); } });
  };
  return {
    intro: [
      ['Arce', 'Llevo seis años con un parte de incendio de tres páginas. Numeradas uno, dos y cuatro.'],
      ['Gael', 'La tres la tiene Cobos.'],
      ['Arce', 'El que se vende barato siempre guarda el recibo. Si voy con una orden, él tarda tres minutos y yo tres semanas.'],
      ['Gael', '¿Quiere que robe en su comisaría?'],
      ['Arce', 'Quiero que la página aparezca en mi mesa. Sola. La mía es la del cactus vivo. El de plástico es de Cifuentes, y Cifuentes vende hasta las grapas.'],
      ['Arce', 'Ande despacio. En esta casa solo corre el que ha hecho algo.'],
    ],
    start() {
      run.quiet = true; wasWalk = G.player.walkMode; M._fists();
      if (run.from?.name === 'El sobre') { placed = true; M._goto(S(1.2, 7.3, PI, FL)); upstairs(); go('baja'); return; }
      if (run.from?.name === 'Segunda planta') { M._goto(S(0, 1.7, 0, FL)); upstairs(); go('mesas'); return; }
      go('entra');
    },
    update(dt) {
      t += dt; talk.tick(dt); const P = G.player, sp = W.space?.id, inside = !!sp && sp.startsWith('police');
      if (run.data.shots && !alarm) { M._failStory('Has disparado dentro de una comisaría. Se han quejado hasta los detenidos'); return; }
      if (!alarm && guards.some((p) => !p.alive || p.health < 160)) { if (placed) busted(); else { M._failStory('Pegar a un agente no es un trámite'); return; } }
      if (!alarm && inside !== !!P._calm) { P._calm = inside; P.walkMode = inside ? true : wasWalk; }
      if (stage === 'entra') {
        M.objective = 'Entra en la {Comisaría Central} y habla con el mostrador';
        if (M._goal(desk, { r: 1.5, foot: true })) {
          M._hideCps(); go('mostrador'); const c = I.room?.peds.find((p) => p.room?.name === 'Sargento Pardo'); run.cam = 1; if (c) { const x = P.position.x, z = P.position.z; P.heading = Math.atan2(c.position.x - x, c.position.z - z); const s = S(-2.6, 3.4), l = S(-0.6, 7.0); G.cameraRig?.setCinematic?.(new THREE.Vector3(s.x, 1001.9, s.z), new THREE.Vector3(l.x, 1001.25, l.z), 44, true); }
          M._ask({ who: 'Sargento Pardo', text: '«Buenas. Denuncias, a la izquierda. Quejas, al buzón, que no tiene fondo. ¿Usted?»', options: [{ id: 'a', label: 'Vengo a por un certificado de que no he hecho nada.' }, { id: 'b', label: 'Vengo a robar una página.' }, { id: 'c', label: 'Me han llamado de la segunda planta. No sé ni quién.' }], onPick: (id) => {
            run.cam = 0; G.cameraRig?.clearCinematic?.(); if (id === 'b') { M._say([['Sargento Pardo', 'Je. Suba, suba. Y si ve una grapadora, también falta.', 4200]]); sus = 0.25; } else M._say([['Sargento Pardo', id === 'a' ? 'De esos quedan pocos. Segunda planta. En ascensor, que la escalera está detenida.' : 'Aquí llaman a la gente y luego se van a comer. Segunda planta.', 4000]]);
            go('sube');
          } });
        }
      } else if (stage === 'sube') {
        M.objective = 'Coge el {ascensor} a la {planta 2}' + bar(); M._goal(S(1.2, 6.7, 0, FL), { r: 0.9 });
        if (sp === 'police@planta' && !I.busy) { M._hideCps(); upstairs(); go('mesas'); M._checkpoint('Segunda planta'); M._sayNow([['Gael', 'Seis mesas. Una es de un hombre que se vendió por una cocina.']]); G.hud?.help?.(`Evita los {conos}: es lo que ven. Andar no llama la atención; [${M._k('sprint')}], sí`, 7000); }
      } else if (stage === 'mesas') {
        if (sp !== 'police@planta') { if (!inside && !I.busy) { M._failStory('Has salido con el trabajo a medias'); return; } if (!I.busy) { K.clear(); go('sube'); } return; }
        M.objective = 'Busca la mesa del {cactus vivo}' + bar(); const g = S(0, 6.7, 0, FL); M.target = null; void g; M._hideCps(); if (!M.choice && t > 2) watch(dt);
      } else if (stage === 'baja') {
        if (sp === 'police@planta') {
          M.objective = `Vuelve al {ascensor} sin que te vea {Cobos}` + bar(); M._goal(S(0, 1.5, 0, FL), { r: 0.9, disc: true }); if (!M.choice && t > 3) watch(dt); if (ramosP) M._arrowTargets = [ramosP];
        } else if (sp === 'police') {
          if (said !== 9) { said = 9; M._arrowTargets = null; K.clear(); for (const p of guards) M._drop(p); guards = []; sus = Math.min(sus, 0.4); M._sayNow([['Sargento Pardo', '¿Ha encontrado lo que buscaba?', 2200], ['Gael', 'Y dónde dejarlo.', 2200]]); }
          M.objective = 'Sal por la {puerta}. Andando, como la gente decente'; M._goal(out, { r: 2 }); if (P.isSprinting) { quit += dt; if (quit > 0.7) { M._sayNow([['Sargento Pardo', '¡Eh! ¡Aquí no se corre desde lo del simulacro!']]); busted(); } }
        } else if (!inside && !I.busy) { go('fuera'); }
      } else if (stage === 'corre') {
        const w = G.police?.wanted || 0; M._arrowTargets = null; if (inside) { M.objective = '¡{Sal} de la comisaría!'; M._goal(sp === 'police' ? out : S(0, 1.5, 0, FL), { r: 0.9 }); return; }
        M.objective = w > 0 ? 'Pierde a la {policía} antes de ver a Arce' : 'Vuelve con {Arce}'; M.target = w > 0 ? null : out; M._hideCps(); if (w > 0 && t > 14) talk.say('fuga', 'Arce', ['Por la emisora dicen «varón, mostaza». No es muy útil. Siga corriendo.', 'La Espuma está abierta y nadie mira dentro. Es un dato, no un consejo.'], 20);
        if (!w) go('fuera');
      } else if (stage === 'fuera') {
        M.objective = 'Vuelve con {Arce}'; if ((G.police?.wanted || 0) > 0 && alarm) { go('corre'); return; }
        if (!lady && hyp(P.position.x - out.x, P.position.z - out.z) < 90) { const h = out.heading || 0; lady = M._spawnPed(out.x + Math.sin(h) * 1.9, out.z + Math.cos(h) * 1.9, { arch: 'business', look: look(G, 'quiroga'), heading: h + PI, idle: 'text' }); }
        if (M._goal(out, { r: 2.4 }) && lady) {
          go('fin'); M._hideCps(); M.objective = ''; M.target = null; const calm = !alarm, pay = run.def.reward + (calm ? 1000 : 0); if (P.vehicle) P.exitVehicle?.(true); M._goto({ x: out.x, z: out.z, y: 0, heading: out.heading }); M._pose(lady, 'chat', out);
          M._scene([
            ['Arce', calm ? 'Ha salido andando. En doce años no se lo he visto hacer a nadie.' : 'La alarma se ha oído desde la calle. Pero la página está en su lata.'],
            ['Arce', 'Un soplete, fotografiado a las ocho de la mañana. Con la llave cerrada.'],
            ['Gael', 'Ya lo sabía. No es lo mismo que verlo.'],
            ['Arce', 'Detrás venía grapado esto. Un recibí del 17 de junio. Ocho mil doscientas vueltas. Firma: Aldana.'],
            ['Gael', 'Cobos tenía los dos.'],
            ['Arce', 'Por si un día le fallaba la cocina. No le estoy dando las gracias, Montero. Le estoy no deteniendo.'],
          ], () => { go('cromo'); cromo(() => M._passStory(pay, [], `La silla de Cobos · +${formatMoney(pay)}${calm ? ' · Sin hacer ruido' : ''}`)); }, { Arce: lady });
        }
      }
    },
    cleanup() { G.player.walkMode = wasWalk; G.player._calm = false; for (const u of uses) I.removeUse(u); for (const u of I.room?.uses || []) if (u.label === 'mirar el ordenador') u.hidden = false; for (const p of guards) M._drop(p); if (run.cam) run.cam = 1; K.clear(); },
  };
}

// ================================================================================================ Correo nocturno
const RADAR = 40;                                                             // metres: above this the airport sees him
const FLARES = [{ x: 528, z: 250 }, { x: 540, z: 70 }, { x: 528, z: -110 }];  // the boathouse is at z 10
// a crate under its little parachute: same numbers for the fall and for the mark that shows where it would fall now
const drift = (c, dt) => { const k = Math.exp(-0.55 * dt); c.vx *= k; c.vz *= k; c.vy = Math.max(-8.5, c.vy - 9.8 * dt); c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; };

function carga(M, run) {
  const G = M.G, A = G.aircraft, N = G.npcs, K = G.story2.kit, W = G.world, talk = new Chatter(M, 9), R = AIRPORT.runway, boat = M.boat;
  let stage = '', t = 0, plane = null, baldo = null, tito = null, done = run.from?.data.done?.slice() || [false, false, false], left = run.from?.data.left ?? 5, radar = 0, off = 0, hold = 0, load = 0, bx = 470, bz = 10, bh = HP, wait = 0, spark = 0, queue = [], lit = [], gone = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, falls = [], sim = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const flares = () => { for (const m of lit) m.visible = false; lit = FLARES.map((f, i) => (done[i] ? null : K.put('bengala', f.x, -0.25, f.z))).filter(Boolean); };
  const crew = (x, z, h) => { for (const p of [baldo, tito]) M._drop(p); baldo = M._spawnPed(x, z, { arch: 'elder', look: look(G, 'baldo'), heading: h, idle: 'wave' }); tito = M._spawnPed(x + 1.6, z + 0.5, { arch: 'worker', look: look(G, 'tito'), heading: h, idle: 'armsCrossed' }); };
  const runway = () => { for (const m of lit) m.visible = false; lit = []; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) lit.push(K.put('bengala', 330 - i * 62, 0, R.z + s * 13)); };
  const drop = () => {
    if (load > 0 || left <= 0) return; load = 1.2; left--; const v = plane, c = { x: v.position.x, y: v.y - 0.6, z: v.position.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z, t: 0 }; c.box = K.put('caja', c.x, c.y, c.z, v.heading); c.top = K.put('tela', c.x, c.y + 0.6, c.z, 0); c.top.scale.setScalar(0.1); falls.push(c); G.audio?.play?.('chute', { volume: 0.8 });
  };
  const splash = (c) => {
    c.top.visible = false; c.box.position.y = -0.35; c.box.rotation.z = 0.12; G.combat?._splash?.(new THREE.Vector3(c.x, 0, c.z), 1.4); M.burst.emit(c.x, 0.3, c.z, 40, '#e8fbff', 6, 5); G.audio?.play?.('splash', { position: { x: c.x, y: 0, z: c.z }, volume: 1 });
    let b = -1, bd = 1e9; FLARES.forEach((f, i) => { const d = hyp(f.x - c.x, f.z - c.z); if (!done[i] && d < bd) { bd = d; b = i; } }); const need = done.filter((q) => !q).length;
    if (b >= 0 && bd < 32) {
      done[b] = true; const n = 3 - need + 1; flares(); queue.push(c); G.audio?.play?.('checkpoint'); M.burst.emit(c.x, 2, c.z, 40, '#ffd23f', 9, 6); G.hud?.notify?.(`${bd < 12 ? '¡En la bengala!' : 'Entregada'} {${n}/3} · a ${Math.round(bd)} m`, 2600);
      M._say([['Pons', bd < 12 ? ['¡Me ha salpicado la báscula! Treinta y dos kilos justos.', '¡Otra en su sitio! ¿Le pongo algo más?', 'La tercera. Fresca es. Legal, hasta el jueves.'][n - 1] : ['La veo. Voy. Despacito, que la barcaza se llama como se llama.', 'Esta pesa dos kilos de menos. No pregunto.', 'Tres de tres. Una venía mojada: se la cobro como marisco.'][n - 1]]]);
      if (n < 3) M._checkpoint(n === 1 ? 'Una entregada' : 'Dos entregadas', { done: done.slice(), left });
    } else { G.audio?.play?.('fail', { volume: 0.4 }); M._say([['Pons', pick(['Esa se la quedan los calamares. No dan recibo.', '¡Lejos! ¡Yo voy, pero cobro por metro!', 'Ha caído en el mar de al lado. ¿Era la frágil?'])]]); if (left < done.filter((q) => !q).length) gone = 1.6; }
  };
  // the high-wing plane has no use for the horn button on a touch screen: it is lent to the crates while there are any
  let lent = 0; const button = (on) => { const e = document.querySelector('#touch [data-act=horn]'); if (!e || !on && !lent) return; lent = on ? 1 : 0; e.style.display = on ? '' : 'none'; const w = e.querySelector('span'); if (w) w.textContent = on ? 'CAJA' : 'CLAXON'; };
  const boatStep = (dt) => { // Pons goes for each crate, one sandwich late
    if (hyp(bx - G.player.position.x, bz - G.player.position.z) > 900) return; const c = queue[0]; let tx = 486, tz = 10; if (c) { if (!c.w) { c.w = 1; wait = 3; } if ((wait -= dt) > 0) { tx = bx; tz = bz; } else { tx = c.x; tz = c.z; } }
    const dx = tx - bx, dz = tz - bz, d = hyp(dx, dz); if (d > 2.5) { bh += wrapAngle(Math.atan2(dx, dz) - bh) * Math.min(1, dt * 1.8); const s = Math.min(15, d * 0.6 + 2); bx += Math.sin(bh) * s * dt; bz += Math.cos(bh) * s * dt; } else if (c && wait <= 0) { c.box.visible = false; queue.shift(); G.audio?.play?.('pickup', { volume: 0.6 }); }
    boat.visible = true; boat.position.set(bx, -0.45 + Math.sin(run.t * 2) * 0.07, bz); boat.rotation.set(d > 6 ? -0.07 : 0, bh, Math.sin(run.t * 1.3) * 0.04);
  };
  const fly = (x, y, z, h, sp) => { const v = M._spawnVeh('avioneta', x, z, h, { y, heading: h, livery: 0 }); if (!v) return null; A.launch(v, { speed: sp }); M._board(v); G.cameraRig?.snapBehind?.(); return v; };
  return {
    guests: { Berta: () => ({ arch: 'worker', look: look(G, 'tito'), idle: 'armsCrossed' }) },
    intro: [
      ['Prat', 'Cinco cajas de recambios. En la aduana llevan un mes mirándolas. Ellas ya empiezan a mirarlos a ellos.'],
      ['Berta', 'Tres están vendidas. Las otras dos, por si tu puntería.'],
      ['Gael', '¿Cuáles son cuáles?'],
      ['Berta', 'Las marqué a lápiz. Con estas manos.'],
      ['Prat', 'Pegado a la costa y por debajo de cuarenta metros. Por encima, la torre le ve. Y la torre se aburre mucho.'],
      ['Prat', 'Pons espera en La Paciencia con tres bengalas. Una caja en cada una. Y no me moje usted a la señorita.'],
    ],
    start() {
      run.quiet = true; G.time.hour = 23.2; run.clock = { rate: 0.15 }; const cp = run.from?.name; run.data.shots = 0;
      if (cp === 'La vuelta') { plane = fly(560, 34, 330, 0.1, 42); runway(); crew(110, 978, 0); go('vuelta'); return; }
      if (cp) { const f = FLARES[0], n = done.findIndex((q) => !q); plane = fly(f.x + 10, 28, FLARES[n].z + 520, PI, 42); flares(); go('entrega'); return; }
      M._fadeTo(() => { plane = M._aircraftAt('P1', 'avioneta'); if (!plane) return; plane.position.set(-300, 0, R.z); plane.heading = HP; plane.fs.h = HP; A._quat?.(plane); plane.y = 0; M._goto({ x: -298, z: R.z - 5.5, y: 0, heading: 0 }); crew(-292, R.z - 8, PI); flares(); }, { hour: 23.2, title: 'CORREO NOCTURNO', sub: 'Luces apagadas y tripulación despierta. Más o menos', then: () => { go('sube'); M._say([['Berta', 'Cargada y sin luces. Si preguntan, es una cortacésped.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player, v = plane; load = Math.max(0, load - dt);
      if (!M._vehOk(v)) { M._failStory(v?.sinking || W.isWater(v?.position.x, v?.position.z) ? 'La Garza 2 ha aprendido a nadar. Mal' : 'El correo ha llegado todo junto y al mismo sitio'); return; }
      const a = v.air, inn = M._playerIn(v), p = v.position; boatStep(dt);
      for (let i = falls.length - 1; i >= 0; i--) { const c = falls[i]; c.t += dt; drift(c, dt); c.box.position.set(c.x, c.y, c.z); c.top.position.set(c.x, c.y + 0.6, c.z); c.top.scale.setScalar(clamp(c.t * 1.6, 0.1, 1)); const sea = W.isWater(c.x, c.z), g = sea ? 0 : roofUnder(W, c.x, c.z); if (c.y <= g) { falls.splice(i, 1); c.y = g; splash(c); } }
      if (gone > 0 && (gone -= dt) <= 0) { M._failStory('No quedan cajas para tantas bengalas. Pons ya ha guardado la báscula'); return; }
      if (!inn) {
        if (stage !== 'sube') { off += dt; if (!a.onGround || off > 25) { M._failStory('Has saltado del correo. El sello no cubre eso'); return; } }
        M.objective = 'Sube a la {Garza 2}'; M.target = p; M._goldTarget = v; M._hideCps(); return;
      }
      M._goldTarget = null; off = 0;
      const near = p.x > -480 && p.x < 480 && p.z > 760, y = v.y; // the tower
      if (!a.onGround && y > RADAR && stage !== 'sube') { radar = Math.min(1, radar + dt * clamp(0.07 + (y - RADAR) / 40 * 0.16, 0, 0.4)); if (y > RADAR + 3) talk.say('radar', 'Torre', ['Eh... veo un puntito. ¿Alguien ha pedido un puntito?', 'Puntito sin identificar, ¿es usted una gaviota?', 'Voy a despertar a mi jefe. Si sigue ahí, lo despierto.', 'Última oportunidad, gaviota.'], 7); } else radar = Math.max(0, radar - dt * 0.09);
      if (radar >= 1) { M._failStory('La torre ha visto una gaviota con matrícula y ha llamado a la policía'); return; }
      const alt = `${Math.round(y)}/${RADAR} m` + (radar > 0.02 ? ` · Radar ${M._bar(radar, 5)}` : '');
      if (stage === 'sube') {
        M.objective = 'Despega hacia el {mar} sin luces'; M.target = { x: 440, z: R.z };
        if (!a.onGround && a.agl > 6) { go('entrega'); M._checkpoint('En el aire', { done, left }); M._sayNow([['Prat', `Bien. A la izquierda sobre el agua, y no suba usted de ${RADAR}. Las cajas se sueltan con {${M._k('caja')}}.`], ['Pons', 'Aquí La Paciencia. Tres bengalas encendidas y hielo para dos horas. Cuando guste.']]); G.hud?.help?.(`[${M._k('caja')}] suelta una caja. El {círculo rosa} es donde caería ahora mismo`, 9000); }
      } else if (stage === 'entrega') {
        if (!lent || t % 1 < dt) button(true); if (G.input?.action?.('horn')) drop();
        let b = -1, bd = 1e9; const fx = Math.sin(v.heading), fz = Math.cos(v.heading); FLARES.forEach((f, i) => { if (done[i]) return; const dx = f.x - p.x, dz = f.z - p.z, d = hyp(dx, dz) + (dx * fx + dz * fz < -20 ? 400 : 0); if (d < bd) { bd = d; b = i; } });
        const f = FLARES[b]; if (f) {
          M.target = f; M._cp(0, f.x, f.z, '#ff3048', 12, 0.2);
          Object.assign(sim, { x: p.x, y: y - 0.6, z: p.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z }); for (let i = 0; i < 120 && sim.y > 0; i++) drift(sim, 0.066); const d = hyp(sim.x - f.x, sim.z - f.z), on = d < 14; M._cp(1, sim.x, sim.z, on ? '#3ddc84' : '#ff3d8b', 5, 0.3);
          M.objective = (on ? `¡AHORA! Suelta con {${M._k('caja')}}` : `{Bengala} ${done.filter(Boolean).length + 1}/3 · Cajas ${left}`) + ` · ${alt}`;
          if ((spark -= dt) <= 0) { spark = 0.12; for (const [i, q] of FLARES.entries()) if (!done[i]) M.burst.emit(q.x, 1.1, q.z, 3, '#ff6a3d', 2.2, 5); }
          if (bd < 240 && bd > 60) talk.say('cerca', 'Pons', ['¡Le oigo! ¡O es el compresor del hielo!', '¡A su derecha hay agua! ¡A la izquierda, también!'], 16);
        }
        if (y < 7 && !a.onGround && W.isWater(p.x, p.z)) talk.say('bajo', 'Prat', ['¡Que le moja usted los pies a la señorita!', '¡Eso que oye es espuma! ¡Arriba!'], 7);
        if (done.every(Boolean) && !falls.length) { M._hideCps(); button(false); go('vuelta'); M._checkpoint('La vuelta', { done, left }); runway(); crew(110, 978, 0); M._sayNow([['Pons', 'Las tres a bordo, y bien pesadas. Si un día quiere trabajar, yo pago en lubina.'], ['Prat', 'A casa, hijo. Berta ha marcado con bengalas el trozo de pista que la torre no mira. Entre por el mar.']]); }
      } else if (stage === 'vuelta') {
        const on = p.x > R.x0 - 10 && p.x < R.x1 + 14 && Math.abs(p.z - R.z) < R.width / 2 + 6, lined = p.x > 420 && Math.abs(p.z - R.z) < 60;
        const q = lined || on ? { x: 300, z: R.z, y: 0 } : { x: 760, z: R.z - 10, y: 32, h: -HP }; M.target = a.onGround && on ? { x: p.x - 60, z: R.z } : q; if (q.y) M._ring(0, q, { r: 20, color: '#ffd23f' }); else M._hideRings();
        M.objective = a.onGround ? (on ? '{Frena} hasta parar' : 'Eso no es la {pista}. Vuelve al asfalto') : lined ? `Aterriza: {bengalas} · ${alt}` : `Entra por el {mar} · ${alt}`;
        if (near && !a.onGround && y < 30) radar = Math.max(0, radar - dt * 0.2);
        hold = a.onGround && on && a.airspeed < 1.4 ? hold + dt : 0;
        if (hold > 0.7) {
          go('fin'); M.objective = ''; M.target = null; M._hideRings();
          M._fadeTo(() => { P.exitVehicle?.(true); const q2 = beside(v, 5), z = q2.z; M._goto({ x: q2.x, z, y: 0, heading: v.heading + HP }); const b2 = beside(v, 7.4); crew(b2.x, b2.z, 0); for (const c of [baldo, tito]) if (c) { N.faceTo(c, q2.x, q2.z); M._pose(c, 'chat'); } boat.visible = false; }, {
            then: () => M._scene([
              ['Berta', 'Pons ya está en alta mar. Dice que el peso, conforme.'],
              ['Gael', left ? `Me ha sobrado carga. ${left === 1 ? 'Una caja' : 'Dos cajas'}.` : 'No me ha sobrado ni una.'],
              ['Prat', left ? 'Quédesela. Lo que vuelve volando trae suerte. O trae multa.' : 'Mejor. Lo que sobra en un avión siempre es una pieza.'],
              ['Gael', 'Un mes en la aduana y diez minutos en el aire.'],
              ['Prat', 'Y ni una firma, hijo. Así era antes la aviación.'],
            ], () => { const bonus = left * 400; M._passStory(run.def.reward + bonus, [], `Correo nocturno · +${formatMoney(run.def.reward + bonus)}${left ? ' · Buena puntería' : ''}`); }, { Prat: baldo, Berta: tito }),
          });
        }
      }
    },
    cleanup() { button(false); if (G.player.vehicle !== plane || !plane) { const e = document.querySelector('#touch [data-act=horn]'); if (e) e.style.display = ''; } boat.visible = false; for (const c of falls) c.box.visible = c.top.visible = false; K.clear(); if (plane && !plane.removed) plane.missionCar = false; },
  };
}

// ================================================================================================ Salida internacional
const FUGA = [[240, 240], [240, 320], [240, 400], [240, 480], [240, 560], [240, 640], [240, 706], [264, 724], [265, 745], [265, 790], [250, 806], [205, 822], [120, 838], [66, 846]]; // from downtown through the gate to the jet
const TAXI = [{ x: 40, z: 912 }, { x: 22, z: 940 }, { x: -20, z: 946 }, { x: -200, z: 946 }, { x: -380, z: 946 }, { x: -409, z: 958 }, { x: -410, z: 984 }, { x: -392, z: 1000 }];

function pista(M, run) {
  const G = M.G, V = G.vehicles, A = G.aircraft, N = G.npcs, talk = new Chatter(M, 9);
  let stage = '', t = 0, limo = null, wi = 1, escort = [], jet = null, boss = null, far = 0, nerve = 0, guards = [], halted = false, off = 0, lady = null, car2 = null, said = 0, honk = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, car = () => G.player.vehicle;
  const lane = (i) => { const p = FUGA[i], q = FUGA[Math.min(FUGA.length - 1, i + 1)], o = FUGA[Math.max(0, i - 1)], a = Math.atan2(q[0] - o[0], q[1] - o[1]), k = i < 7 ? 3.2 : 0; return { x: p[0] - Math.cos(a) * k, z: p[1] + Math.sin(a) * k }; };
  const drive = (v, dt) => { // the armoured saloon: a fixed route, never late, never lost
    const q = lane(Math.min(wi, FUGA.length - 1)), d = hyp(v.position.x - q.x, v.position.z - q.z), me = M._ppos(), gap = hyp(me.x - v.position.x, me.z - v.position.z); if (d < (wi > 6 ? 8 : 15) && wi < FUGA.length - 1) wi++;
    const last = wi >= FUGA.length - 1; if (last && d < 9) { v.ctrl.accel = 0; v.ctrl.brake = 1; v.ctrl.handbrake = true; v.arrived = Math.abs(v.speed) < 2; return; }
    const cruise = wi > 6 ? (wi < 9 ? 12 : 17) : stage === 'convoy' ? clamp(27 - (gap - 60) * 0.12, 15, 25) : 17; V.driveToward(v, q.x, q.z, dt, { maxSpeed: cruise, aggressive: true });
  };
  const convoy = (i0) => {
    wi = i0 + 1; const p = lane(i0), q = lane(i0 + 1), h = Math.atan2(q.x - p.x, q.z - p.z); limo = M._spawnVeh('sedan', p.x, p.z, h, { color: '#f7f3e8', driver: 'script', locked: true }); if (!limo) return; limo.name = limo.model = 'Berlina de Aldana Motor'; limo.arrowY = 2.6; limo.autopilot = drive; limo.mass = 3600;
    for (const k of [1, 2]) { const c = M._spawnVeh('suv', p.x - Math.sin(h) * 9 * k, p.z - Math.cos(h) * 9 * k, h, { color: CROMO, driver: 'ai', aiMode: 'none' }); if (c) { c.follow = k; escort.push(c); } }
  };
  const guard = (dt) => { // the escorts hold their place behind the saloon until Gael gets near, then they ram
    const me = G.player.vehicle || G.player, mp = M._ppos(); for (const c of escort) { if (!M._vehOk(c) || c.driver !== 'ai') continue; const d = hyp(mp.x - c.position.x, mp.z - c.position.z); if (d < 34 && t > 2 || c.angry) { if (!c.angry) { c.angry = 1; if (escort.filter((q) => q.angry).length === 1) M._say([['Cromado', '¡Es Montero! ¡Apartadlo! ¡Con cuidado, que el jefe lo quiere entero!', 2600]]); } c.ai.mode = 'chase'; c.ai.target = me; } else { const h = limo.heading; V.driveToward(c, limo.position.x - Math.sin(h) * 9 * c.follow, limo.position.z - Math.cos(h) * 9 * c.follow, dt, { maxSpeed: Math.max(6, limo.speed + 5) }); } }
  };
  const theJet = () => { jet = M._aircraftAt('J1', 'reactor'); if (jet) { jet.name = 'Marabú R de Aldana Motor'; jet.arrowY = 5.5; jet.locked = true; jet.driver = 'script'; } };
  const taxi = (from = 0) => { if (!jet) return; const L = TAXI.slice(from).map((p) => ({ ...p, y: 0, speed: 9.5 })); L.push({ x: 60, y: 14, z: AIRPORT.runway.z, speed: 72 }, { x: 900, y: 150, z: AIRPORT.runway.z, speed: 95 }, { x: 2200, y: 300, z: 900, speed: 110 }); A.autopilot(jet, L); };
  const halt = (on) => { const a = jet?.ap; if (!a || on === halted) return; halted = on; for (const p of a.path) { if (p.s0 === undefined) p.s0 = p.speed; p.speed = on ? 0.01 : p.s0; } };
  // is Gael standing in the way? His car within 24 m of the nose, or himself (he does look small)
  const inWay = () => { const me = M._ppos(), h = jet.heading, dx = me.x - jet.position.x, dz = me.z - jet.position.z, f = dx * Math.sin(h) + dz * Math.cos(h), s = Math.abs(dx * Math.cos(h) - dz * Math.sin(h)), v = car(); return f > 4 && f < (v ? 30 : 20) && s < (v ? 6.5 : 4) && !(v?.air && !v.air.onGround); };
  const surrender = () => { // guards jump out, then Aldana
    halt(true); go('escolta'); M._checkpoint('Los guardaespaldas', { x: jet.position.x, z: jet.position.z, h: jet.heading }); bodyguards();
    M._sayNow([['Piloto', 'Oiga, yo cobro por volar. Esto es atropellar, y va aparte.'], ['Cobos', '¡Pues bajad vosotros! ¡Que para algo lleváis traje!']]);
  };
  const bodyguards = () => {
    const h = jet.heading, c = Math.cos(h), s = Math.sin(h), at = (l, f) => ({ x: jet.position.x + c * l + s * f, z: jet.position.z - s * l + c * f }); G.audio?.play?.('door', { position: jet.position, volume: 1 });
    guards = [[4.2, 4, 'pistol'], [5.4, 1, 'pistol'], [-4.6, 2, 'smg']].map(([l, f, w]) => { const p = at(l, f), g = M._spawnPed(p.x, p.z, { kind: 'gang', weapon: w, health: 95, heading: h }); if (g) { g.arrowY = 2.5; M._hostile(g); } return g; }).filter(Boolean);
    for (const e of escort) if (e && !e.removed) { e.ai.target = null; e.ai.mode = 'park'; }
    { const B = G.combat, w = B?.weapons, n = w ? Object.entries(w).reduce((k, [id, q]) => k + (id === 'fist' || id === 'grenade' ? 0 : (q.ammo || 0) + (q.clip || 0)), 0) : 99; if (n < 48) { const had = !!w.pistol; B.give('pistol', 60 - n); if (B.current === 'fist' || !had) B.select('pistol', true); G.hud?.notify?.(had ? 'En la guantera había {munición}' : 'En la guantera había una {Palmera 9}', 2600); } }
  };
  return {
    intro: [
      ['Nadia', 'Cobos se va. Ha vaciado la cocina: la ha desmontado y se la lleva.'],
      ['Gael', '¿Adónde?'],
      ['Nadia', 'Adonde aterrice el avión de Aldana. Con los moldes, los contratos y el punzón de tu padre en la bodega.'],
      ['Nadia', 'Arce va detrás con los papeles, y los papeles van en segunda. Ese avión no puede despegar.'],
      ['Gael', '¿Y cómo se para un avión?'],
      ['Nadia', 'Como una grúa sin frenos: poniéndote delante. Pero esta vez avisa.'],
    ],
    start() {
      run.quiet = true; daylight(G, 7, 18.4, 16.5); const cp = run.from; theJet();
      if (cp?.name === 'La pista') { const c = M._spawnVeh('muscle', 200, 822, -HP, { color: '#ff3d8b' }); M._goto({ x: 204, z: 818, y: 0, heading: -HP }); if (c) M._board(c); limo = M._spawnVeh('sedan', 66, 846, -HP, { color: '#f7f3e8', locked: true }); taxi(0); go('jet'); return; }
      if (cp?.name === 'Los guardaespaldas') { const q = cp.data; jet.position.set(q.x, 0, q.z); jet.heading = q.h; jet.fs.h = q.h; A._quat?.(jet); taxi(3); halt(true); const s = Math.sin(q.h), c = Math.cos(q.h); const w = M._spawnVeh('muscle', q.x + s * 21, q.z + c * 21, q.h + HP, { color: '#ff3d8b' }); void w; M._goto({ x: q.x + s * 24.5, z: q.z + c * 24.5, y: 0, heading: q.h + PI }); go('escolta'); bodyguards(); return; }
      const pp = M._ppos(); let i0 = 0; void pp; convoy(i0); go('sale'); M._say([['Nadia', 'Berlina color crema, matrícula «AM 1». Va baja de atrás: es la encimera.']]);
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player, me = M._ppos();
      if (jet && !M._vehOk(jet)) { M._failStory('Había que parar el avión, no desguazarlo'); return; }
      if (jet && jet.y > 2.5) { M._failStory('El avión ya es un punto en el cielo'); return; }
      if (stage === 'sale' || stage === 'convoy') {
        if (!limo || limo.removed) { M._failStory('Has perdido el convoy'); return; }
        limo.health = Math.max(limo.health, 700); guard(dt); const d = hyp(me.x - limo.position.x, me.z - limo.position.z); M.target = limo.position; M._goldTarget = limo; M._arrowTargets = escort.filter((c) => c.angry && M._vehOk(c));
        if (stage === 'sale') { M.objective = car() ? 'Alcanza la {berlina} de Aldana' : 'Coge un {coche}: el convoy va al aeropuerto'; if (d < 85 && car()) { go('convoy'); M._sayNow([['Gael', 'Los tengo. A la berlina le silba un manguito.'], ['Nadia', 'Va blindada: no la pares, pégate. Tienes que entrar con ella en el aeropuerto.']]); } }
        else { M.objective = `Sigue a la {berlina} hasta el aeropuerto`; far = d > 230 ? far + dt : Math.max(0, far - dt * 2); if (far > 1) M.objective = `¡Se te escapa! Alcanza la {berlina}`; if (far > 16 || d > 520) { M._failStory('La berlina se ha perdido entre las palmeras. El avión, después'); return; } if (t > 14) talk.say('chase', 'Cobos', ['¡Gael! ¡Hablemos! ¡Que invito yo!', '¿Tú sabes lo que cuesta una campana extractora?'], 15); }
        if (limo.position.z > 735) { if (stage === 'sale' && d > 400) { M._failStory('Cuando has llegado, el avión ya estaba en el aire'); return; } if (!said) { said = 1; M._sayNow([['Vigilante', '¡Eh! ¡La barrera! ¡Que la pinté el lunes!', 2200], ['Nadia', 'Ya está dentro. Va al avión blanco. ¡Que no llegue a la pista!']]); } }
        if (limo.arrived || limo.position.z > 800 && limo.position.x < 85) {
          if (d > 330) { M._failStory('Cuando has llegado, el avión ya estaba en el aire'); return; }
          M._goldTarget = null; limo.autopilot = null; limo.driver = null; limo.ai.mode = 'park'; const h = jet.heading, dr = { x: jet.position.x + Math.cos(h) * 2.4 + Math.sin(h) * 2.6, z: jet.position.z - Math.sin(h) * 2.4 + Math.cos(h) * 2.6 };
          boss = M._spawnPed(limo.position.x - 1.5, limo.position.z + 2.2, { arch: 'business', look: look(G, 'ramos'), health: 400 }); if (boss) M._runPath(boss, [{ x: dr.x + 1, z: dr.z, r: 1.6 }], { speed: 6.2, onEnd: () => { G.audio?.play?.('door', { position: jet.position, volume: 1 }); M._drop(boss); boss = null; } });
          go('sube'); M._say([['Cobos', '¡Arranque! ¡La encimera, en el pasillo!', 2600]]);
        }
      } else if (stage === 'sube') {
        guard(dt); M.objective = 'Llega al {avión} antes de que se mueva'; M.target = jet.position; M._goldTarget = jet; if (boss && !boss.alive) { M._failStory('A Cobos lo querían vivo. Arce, sobre todo'); return; }
        if (!boss || t > 9) { if (boss) { M._drop(boss); boss = null; } taxi(0); go('jet'); M._checkpoint('La pista'); G.hud?.help?.('Ponte {delante del morro} y no te quites hasta que el piloto se rinda', 7000); }
      } else if (stage === 'jet') {
        guard(dt); const d = hyp(me.x - jet.position.x, me.z - jet.position.z), way = inWay(); M.target = jet.position; M._goldTarget = jet; M._arrowTargets = escort.filter((c) => c.angry && M._vehOk(c));
        const onRwy = jet.position.z > 990; if (way && !(onRwy && jet.velocity.length() > 16)) { halt(true); nerve += Math.abs(car()?.speed || 0) < 5 ? dt / 5.5 : 0; if ((honk -= dt) <= 0) { honk = 2.4; G.audio?.play?.('horn', { position: jet.position, volume: 1, pitch: 0.6 }); } } else { if (halted) halt(false); nerve = Math.max(0, nerve - dt * 0.12); }
        M.objective = way ? `¡No te muevas! El piloto duda ${M._bar(nerve, 7)}` : d < 45 ? 'Ponte {delante del morro} del avión' : onRwy ? `¡Va a {despegar}! Córtale el paso` : `Bloquea el {avión} antes de la pista`;
        if (nerve > 0.3) M._sayOnce('n1', [['Piloto', 'Torre, tengo un mecánico delante. Repito: un mecánico.', 2800]]); if (nerve > 0.65) M._sayOnce('n2', [['Cobos', '¡Pase por encima!', 1500], ['Piloto', 'Es un avión, señor, no una apisonadora.', 2000]]);
        if (d > 160) talk.say('lejos', 'Nadia', ['¡Van hacia el oeste! ¡Córtales por la hierba!', 'Si pisa la pista, se acabó. ¡Corre!'], 12);
        if (nerve >= 1) surrender();
      } else if (stage === 'escolta') {
        halt(true); const live = guards.filter((g) => g.alive && !g.removed); M._goldTarget = null; M._arrowTargets = live; M.target = live[0]?.position || jet.position; M.objective = `Quítate de encima a los {escoltas} (${guards.length - live.length}/${guards.length})`;
        off = hyp(me.x - jet.position.x, me.z - jet.position.z) > 130 ? off + dt : 0; if (off > 4) { M._failStory('Te has ido. El avión, también'); return; }
        if (!live.length && t > 1.5) {
          go('fin'); M.objective = ''; M.target = null; M._arrowTargets = null; const h = jet.heading, s = Math.sin(h), c = Math.cos(h), o = { x: jet.position.x + c * 5.2 + s * 5, z: jet.position.z - s * 5.2 + c * 5 };
          M._fadeTo(() => {
            if (P.vehicle) P.exitVehicle?.(true); G.police?.clear?.(true); for (const g of guards) M._drop(g); M._fists(); M._goto({ x: o.x + s * 1.2, z: o.z + c * 1.2, y: 0, heading: h + PI }); boss = M._spawnPed(o.x - s * 1.1, o.z - c * 1.1, { arch: 'business', look: look(G, 'valcarcel'), heading: h, idle: 'handsUp', health: 500 }); if (boss) N.faceTo(boss, P.position.x, P.position.z);
            car2 = M._spawnVeh('police', o.x + c * 9 + s * 3, o.z - s * 9 + c * 3, h + PI, { isPolice: true, driver: null, locked: true }); if (car2) { car2.sirenOn = true; car2.ai.mode = 'park'; }
          }, { then: () => { const cast = { Víctor: boss }; M._scene([
            ['Víctor', '¿Has comido? No, en serio. ¿Has comido?'],
            ['Gael', 'Baja los moldes.'],
            ['Víctor', 'Los moldes son de tu padre y míos. Los papeles, de Cobos. La encimera ya no sé de quién es.'],
          ], () => { run.cam = 1; const f = boss?.position || o; G.cameraRig?.setCinematic?.(new THREE.Vector3(f.x + s * 3.0 + c * 0.9, 1.75, f.z + c * 3.0 - s * 0.9), new THREE.Vector3(f.x, 1.45, f.z), 38, true);
            M._ask({ who: 'Víctor', text: '«Dime qué quieres. No lo que has venido a impedir. Lo que quieres.»', options: [{ id: 'a', label: 'El punzón de mi padre.' }, { id: 'b', label: 'Que pares el motor.' }, { id: 'c', label: 'Saber por qué te llevaste el banco.' }], onPick: (id) => {
              run.cam = 0; G.cameraRig?.clearCinematic?.(); lady = M._spawnPed(o.x + c * 5.5, o.z - s * 5.5, { arch: 'business', look: look(G, 'quiroga'), idle: 'stand' }); if (lady) { M._runPath(lady, [{ x: o.x + c * 1.9 - s * 0.2, z: o.z - s * 1.9 - c * 0.2, r: 0.5 }], { speed: 3, onEnd: () => { lady.controller = (e) => { e.ai.move = null; e.ai.aim = boss?.position; }; } }); cast.Arce = lady; }
              M._scene([
                ...({ a: [['Víctor', 'Toma. Está mellado. Nunca he tenido valor para afilarlo.']], b: [['Víctor', 'Si lo paro, mi hermana se mató por un motor que no existe.'], ['Gael', 'Existe. Ése es el problema.']], c: [['Víctor', 'Ardía el techo y tu padre ya no estaba. Algo había que sacar.'], ['Gael', 'Estaba yo.'], ['Víctor', '... No lo sabía.']] })[id],
                ['Arce', 'Señor Aldana. Los moldes, las cajas y el subinspector se quedan aquí. En ese orden de importancia.'],
                ['Víctor', '¿Y yo, comisaria?'],
                ['Arce', 'Usted, mañana a las diez, con abogado. Le recomiendo que desayune.'],
                ['Víctor', 'A las diez, entonces. Gael. Al coche que me falta le va mal el salitre. Tápalo.'],
              ], () => M._passStory(run.def.reward, [['Nadia', '¿Le ha dejado irse?'], ['Gael', 'Hasta las diez. Le ha recomendado desayunar.'], ['Nadia', 'Ese hombre no ha desayunado en seis años.']], undefined), cast);
            } }); }, cast); } });
        }
      }
    },
    cleanup() { M._goldTarget = null; if (jet && !jet.removed) { A.autopilot(jet, null); jet.locked = false; jet.driver = null; } if (limo && !limo.removed) { limo.autopilot = null; if (limo.driver === 'script') limo.driver = null; limo.ai.mode = 'park'; limo.locked = false; } for (const c of escort) if (c && !c.removed) { c.ai.target = null; c.ai.mode = 'traffic'; c.ai.path = null; c.ai.from = undefined; } if (car2) car2.sirenOn = false; for (const p of [boss, lady]) if (p && !p.removed) M._drop(p); },
  };
}

// ================================================================================================ extra · Escuela de vuelo
// rings { x, y, z }; their heading comes from the path. gold / silver / bronze in seconds
const LESSONS = [
  { id: 'v1', name: 'Vuelta al gallinero', type: 'avioneta', r: 15, sp: 44, at: [100, 45, 1000, HP], sub: 'Garza 2 · un circuito tranquilo alrededor del aeropuerto', pts: [[470, 50, 1000], [816, 68, 918], [828, 82, 638], [500, 90, 540], [120, 90, 540], [-260, 84, 540], [-580, 74, 548], [-815, 62, 770], [-610, 52, 1000], [-200, 46, 1000]] },
  { id: 'v2', name: 'Peinar la playa', type: 'avioneta', r: 14, sp: 46, at: [478, 46, 930, PI], sub: 'Garza 2 · rasante por la orilla. Salude a los bañistas', pts: [[475, 34, 700], [482, 26, 530], [472, 22, 360], [486, 26, 200], [500, 38, 40], [490, 30, -120], [476, 22, -280], [486, 32, -440]] },
  { id: 'v3', name: 'Tetera batida', type: 'acrobata', r: 15, sp: 58, at: [440, 90, 1110, HP], sub: 'Libélula · subidas, bajadas y té por las paredes', pts: [[720, 70, 1110], [937, 130, 985], [937, 185, 735], [720, 110, 610], [503, 48, 735], [503, 120, 985], [720, 185, 1110], [937, 90, 985]] },
  { id: 'h1', name: 'Paseo con Tábano', type: 'heli', r: 9, sp: 14, at: [300, 14, 800, 0], sub: 'Tábano · suave como un ascensor con hambre', pts: [[300, 26, 870], [360, 30, 920], [440, 28, 870], [440, 26, 750], [372, 34, 676], [280, 38, 640], [180, 36, 700], [130, 34, 830], [230, 24, 890]] },
  { id: 'h2', name: 'Entre torres', type: 'heli', r: 9, sp: 12, at: [160, 70, 320, PI], sub: 'Tábano · el centro, sin despeinar a ningún abogado', pts: [[160, 60, 240], [160, 55, 160], [160, 52, 80], [80, 55, 80], [80, 60, 0], [0, 60, 0], [0, 60, -80], [-80, 64, -80], [-80, 72, -160]] },
];
for (const L of LESSONS) {
  let d = 0, a = [L.at[0], L.at[1], L.at[2]];
  L.rings = L.pts.map((p, i) => { const q = L.pts[i + 1], o = q || p, b = q ? p : L.pts[i - 1]; d += hyp(p[0] - a[0], p[1] - a[1], p[2] - a[2]); a = p; const prev = L.pts[i - 1] || L.at, h0 = Math.atan2(p[0] - prev[0], p[2] - prev[2]), h1 = Math.atan2(o[0] - b[0], o[2] - b[2]); return { x: p[0], y: p[1], z: p[2], h: h0 + wrapAngle(h1 - h0) / 2 }; });
  const v = { avioneta: 41, acrobata: 50, heli: 15 }[L.type]; L.gold = Math.round(d / v); L.silver = Math.round(L.gold * 1.3); L.bronze = Math.round(L.gold * 1.9);
}
const MEDAL = [null, ['BRONCE', 200, '#c98a4b'], ['PLATA', 350, '#d9e2ea'], ['ORO', 600, '#ffd23f']];
const medalOf = (L, s) => (s <= L.gold ? 3 : s <= L.silver ? 2 : s <= L.bronze ? 1 : 0);
const secs = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')},${Math.floor((s % 1) * 10)}`;

function vuelo(M, run) {
  const G = M.G, A = G.aircraft; let L = null, v = null, i = 0, clock = 0, count = 0, off = 0, menu = 0;
  const best = (id) => M.extraBest['vuelo_' + id];
  const begin = (l) => {
    L = l; M._fadeTo(() => {
      daylight(G, 6.5, 20, 10);
      v = M._spawnVeh(L.type, L.at[0], L.at[2], L.at[3], { y: L.at[1], heading: L.at[3] }); if (!v) return;
      A.launch(v, { speed: L.sp }); M._board(v); i = 0; clock = 0; count = 0;
    }, { title: L.name.toUpperCase(), sub: `Oro ${secs(L.gold)} · Plata ${secs(L.silver)} · Bronce ${secs(L.bronze)}`, hold: 1.6, then: () => { count = 1; M._checkpoint(L.name, { id: L.id }); M._say([['Prat', { v1: 'Sin prisa. Bueno, con un poco: lo estoy cronometrando.', v2: 'Bajito, pero sin mojarse. Las gaviotas tienen preferencia. Lo pone en algún sitio.', v3: 'Esta no la enseño: la confieso.', h1: 'El helicóptero no se conduce, se convence. Háblele de usted.', h2: 'Si ve a alguien dentro de una oficina, salude y suba.' }[L.id]]]); } });
  };
  const ask = () => {
    const ok = G.interiors.menu('ESCUELA DE VUELO', 'Comandante Ulises Prat, instructor desde el suelo', LESSONS.map((l, k) => { const b = best(l.id), m = b ? medalOf(l, b) : 0; return { label: `${k + 1}. ${l.name}` + (m ? ` · ${MEDAL[m][0]}` : ''), desc: `${l.sub}. ${b ? `Tu mejor tiempo: ${secs(b)}. ` : ''}Oro ${secs(l.gold)}, plata ${secs(l.silver)}, bronce ${secs(l.bronze)}.`, act: () => { menu = 2; G.interiors.closeMenu(); begin(l); } }; })); void ok; menu = 1;
  };
  return {
    intro: Object.keys(M.extraBest).some((k) => k.startsWith('vuelo_')) ? null : [['Prat', 'Cinco lecciones, tres medallas y un botiquín. El botiquín es nuevo.'], ['Gael', '¿Y usted viene conmigo?'], ['Prat', 'Yo le miro desde aquí con el ojo bueno. El otro lo reservo para los aterrizajes.']],
    places: true,
    start() { const id = run.from?.data.id; if (id) begin(LESSONS.find((l) => l.id === id)); else ask(); },
    update(dt) {
      if (!L) { M.objective = 'Elige una {lección}'; if (menu === 1 && !G.hud?.shopOpen) { M._cleanupRun(); M._placeStoryMarker(); } return; }
      if (!count) return;
      if (!M._vehOk(v)) { M._failStory('El aparato necesita reposo. Y piezas'); return; }
      if (!M._playerIn(v)) { off += dt; if (off > 0.5) M._failStory('La lección se da dentro del aparato'); return; }
      clock += dt; const q = L.rings[i], g = L.rings[i + 1];
      M._ring(0, q, { r: L.r }); M._ring(1, g, { r: L.r, color: '#ffffff', fill: false }); M.target = q;
      const m = medalOf(L, clock); M.objective = `{${L.name}} · Anillo ${i + 1}/${L.rings.length} · ${secs(clock)} · ${m ? 'vas de ' + MEDAL[m][0].toLowerCase() : 'sin medalla'}`;
      if (clock > L.bronze * 1.8) { M._failStory('Se ha hecho de noche en el cronómetro de Prat'); return; }
      const hit = M._through(q, L.r + 1, L.type === 'heli' ? 28 : 48);
      if (hit === 2) { clock += 5; G.audio?.play?.('fail', { volume: 0.35 }); G.hud?.notify?.('Por fuera: {+5 s}', 1600); }
      if (hit) {
        if (hit === 1) G.audio?.play?.('checkpoint'); if (hit === 1) M.burst.emit(q.x, q.y, q.z, 30, '#2de2e6', 10, 4);
        if (++i >= L.rings.length) {
          const b = best(L.id), was = b ? medalOf(L, b) : 0, rec = !b || clock < b; if (rec) M.extraBest['vuelo_' + L.id] = +clock.toFixed(2);
          const pay = m > was ? MEDAL[m][1] - (was ? MEDAL[was][1] : 0) : m ? 60 : 0, all = LESSONS.every((l) => best(l.id) && medalOf(l, best(l.id)) > 0);
          M._passStory(pay, [['Prat', m === 3 ? 'Oro. En mi época le habría invitado a un coñac. En la suya, a un zumo.' : m ? 'Medalla. Pequeña, pero pincha igual.' : 'Ha llegado. Tarde y entero, que es el orden correcto.']], `${L.name} · ${secs(clock)}${rec && b ? ' · Récord' : ''}${pay ? ' · +' + formatMoney(pay) : ''}`, { done: all, title: m ? 'MEDALLA DE ' + MEDAL[m][0] : 'SIN MEDALLA' });
        }
      }
    },
    cleanup() { if (menu === 1 && G.hud?.shopOpen) { menu = 0; G.hud.closeShop(); } },
  };
}

// ================================================================================================ extra · Donde caiga
const ROOFS = ['hospital', 'torre10', 'torre7', 'torre6', 'torre5', 'torre9', 'torre8'];
function aterrizaje(M, run) {
  const G = M.G, L = ROOFS.map((id) => G.world.helipads.find((p) => p.id === id)).filter(Boolean); let v = null, i = 0, pts = 0, hold = 0, on = false;
  return {
    intro: [['Prat', 'Siete azoteas y un depósito optimista. Tómelas todas. Dentro del círculo.'], ['Gael', '¿Y si caigo fuera?'], ['Prat', 'Entonces ya no se llama aterrizar. Hay otra palabra y se rellena otro papel.']],
    places: true,
    start() {
      M._fadeTo(() => { daylight(G, 6.5, 20, 10); v = M._aircraftAt('H1', 'heli'); if (v) M._board(v); }, { hour: undefined, title: 'DONDE CAIGA', sub: 'Siete azoteas. Cuanto más al centro, más puntos', then: () => { on = true; M._timerStart(75, 'COMBUSTIBLE', () => M._failStory('Se acabó el combustible. El optimismo no quema')); } });
    },
    update(dt) {
      if (!on) return;
      if (!M._vehOk(v)) { M._failStory('El Tábano ha dejado de zumbar'); return; }
      const p = L[i], d = hyp(v.position.x - p.x, v.position.z - p.z), dy = v.y - p.y; M.target = p; M._cp(0, p.x, p.z, undefined, 5.5, p.y); if (L[i + 1]) M._cp(1, L[i + 1].x, L[i + 1].z, '#ffffff', 3, L[i + 1].y);
      if (!M._playerIn(v)) { M.objective = 'Vuelve al {Tábano}'; M._goldTarget = v; if (hyp(G.player.position.x - v.position.x, G.player.position.z - v.position.z) > 80 || !v.air.onGround) M._failStory('Has dejado el Tábano solo'); return; }
      M._goldTarget = null; M.objective = `{${p.name}} · ${dy > 2 ? 'baja ' + Math.round(dy) + ' m' : dy < -2 ? 'sube ' + Math.round(-dy) + ' m' : 'a nivel'} · ${i + 1}/7`;
      hold = v.air.onGround && d < 7.5 && Math.abs(dy) < 1.6 ? hold + dt : 0;
      if (hold > 0.35) {
        const s = Math.round(clamp(100 - Math.max(0, d - 0.6) * 13, 20, 100)); pts += s; hold = 0; i++; G.audio?.play?.('checkpoint'); M.burst.emit(p.x, p.y + 1, p.z, 40, '#ffd23f', 6, 5); G.hud?.notify?.(`${s > 92 ? '¡En el centro!' : s > 60 ? 'Buen sitio' : 'Por los pelos'} {+${s}} · ${pts} puntos`, 2400);
        if (i >= L.length) { M._timerStop(); const b = M.extraBest.azoteas || 0, rec = pts > b; if (rec) M.extraBest.azoteas = pts; M._passStory(b ? 300 + (rec ? 200 : 0) : run.def.reward, [['Prat', pts > 600 ? 'Siete dianas. Con dos ojos yo no lo hacía mejor.' : 'Siete azoteas y ninguna denuncia. Me conformo.']], `Donde caiga · ${pts} de 700 puntos${rec && b ? ' · Récord' : ''}`); return; }
        if (M.timer) M.timer.left += 26; G.hud?.notify?.('Depósito {+26 s}', 1800);
      }
    },
    cleanup() { M._goldTarget = null; },
  };
}

// ================================================================================================ extra · Baile de la Medusa
const RIVALS = [
  { name: 'NEREA', track: 'club_siesta', level: 1, skill: 0.5, say: ['Nerea', 'Empiezo yo, que voy calentando. Es de siesta: no te duermas.'] },
  { name: 'IVÁN', track: 'club_salitre', level: 2, skill: 0.56, say: ['Iván', 'Yo bailo con la sal. La sal no perdona las rodillas.'] },
  { name: 'CELIA', track: 'club_grua', level: 3, skill: 0.6, say: ['Celia', 'La compuso una grúa y la bailo yo. Tú procura no estorbar.'] },
];
function ronda(M, run) {
  const G = M.G, C = G.club, at = C.spot('floor'); let k = 0, wins = 0, total = 0, wait = 1.5, busy = true, tries = 0; const crew = {};
  return {
    start() {
      C.forceOpen = true; C.autoShow = false; if (C.show) C.stopShow(); M._goto(C.spot('floor')); const P = G.player.position, L = C.local(P);
      for (const [n, x, z, fem, c, a] of [['Nerea', 1.5, 14.5, true, '#1fb6c9', '#ff3d8b'], ['Iván', -1.4, 14.6, false, '#ff3d8b', '#1fb6c9'], ['Celia', 3.0, 13.4, true, '#e9e2ea', '#1fb6c9']]) {
        const p = C.spawn([x, z, Math.atan2(L.x - x, L.z - z), 0], { arch: 'dancer', look: G.npcs.makeLook('dancer', { female: fem, shirt: c, pants: fem ? a : '#1b1630', acc: a }), idle: 'chat' }); if (p) { run.peds.push(p); p.missionPed = true; crew[n] = p; }
      }
      const go = () => { busy = false; for (const n in crew) G.npcs.setIdle?.(crew[n], 'dance'); };
      if (M.extraBest.baile || !crew.Nerea) { go(); return; }
      M._scene([['Nerea', '¿Tú eres el de la grúa? Dicen que conduces bien. A ver si también tienes pies.'], ['Gael', 'Tengo embrague. Es parecido.'], ['Nerea', 'Tres canciones, tres bailarines. Gana dos y te enseñamos la reverencia.']], go, crew);
    },
    update(dt) {
      if (!C.inside || !C.open) { M._failStory(C.open ? 'Has dejado la pista a medias' : 'Se ha hecho de día. Las medusas duermen'); return; }
      if (busy) return;
      M.objective = `Baila contra {${RIVALS[k].name}} · Canción ${k + 1}/3 · Ganadas ${wins}`; M.target = at;
      if ((wait -= dt) > 0) return;
      const R = RIVALS[k]; if (!R.said) { M._say([R.say]); R.said = 1; wait = 3.4; return; }
      busy = C.dance({ track: R.track, level: R.level, beats: 64, name: R.name, noTips: true, rival: { name: R.name, skill: R.skill }, onDone: (r) => {
        busy = false; if (M.run !== run) return;
        if (r.cancelled) { M._failStory('Te has ido de la pista a media canción'); return; }
        total += r.score; if (r.win) wins++; M._say([[R.say[0], r.win ? pick(['Vale. Eso no me lo esperaba. Ni mi espalda.', 'Has ganado. La medusa ha pestañeado.']) : pick(['Bonito intento. Sobre todo lo de los brazos.', 'Te he visto contar. Se cuenta por dentro.'])]]);
        k++; wait = 3.2; const lost = k - wins;
        if (wins >= 2 && k === 3 || k === 3 && wins >= 2) return done(); if (lost >= 2) { M._failStory(`Los bailarines ganan ${lost} a ${wins}`); return; }
      } }) === true;
      if (!busy) { wait = 1; if (++tries > 12) M._failStory('La pista no está para bailes'); }
      const done = () => { const b = M.extraBest.baile || 0, rec = total > b; if (rec) M.extraBest.baile = total; M._passStory(b ? 250 + (rec ? 250 : 0) : run.def.reward, [['Nerea', wins === 3 ? 'Tres de tres. Mañana ensayas con nosotros. Trae rodilleras.' : 'Dos de tres. Te has ganado la reverencia. Con cuidado, que cruje.']], `Baile de la Medusa · ${total} puntos${rec && b ? ' · Récord' : ''}`); };
    },
    cleanup() { for (const R of RIVALS) R.said = 0; for (const n in crew) M._drop(crew[n]); C.game?.stop?.(true); C.reset(); },
  };
}

// ================================================================================================ extra · Puntería
// Three jumps from the Garza (the parrot flies it). at: middle of the target; from: heading of the run-in, h: height of the jump
const SALTOS = [
  { n: 'La playa', at: [440, 240], y: 0, from: 0.15, h: 190, say: 'La playa. Blanda, ancha y llena de gente que opina.' },
  { n: 'Las salinas', at: [-535, 905], y: 0, from: -HP, h: 210, say: 'Las salinas. Si falla, al menos se conserva.' },
  { n: 'El muelle', at: [545, 96], y: 0, from: 2.6, h: 220, say: 'El muelle. Doce metros de ancho. El resto es Atlántico.' },
];
function paracaidas(M, run) {
  const G = M.G, A = G.aircraft; let k = run.from?.data.k || 0, pts = run.from?.data.pts || 0, v = null, stage = '', t = 0, air = 0, asked = 0;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const lift = () => {
    const J = SALTOS[k]; go('sube');
    M._fadeTo(() => {
      if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } daylight(G, 7, 18.6, 10.5);
      const s = Math.sin(J.from), c = Math.cos(J.from), x = J.at[0] - s * 430, z = J.at[1] - c * 430; v = M._spawnVeh('avioneta', x, z, J.from, { y: J.h, heading: J.from, driver: 'script', livery: 0 }); if (!v) return; v.name = 'Garza 2 (piloto automático)';
      A.launch(v, { speed: 36 }); A.autopilot(v, [{ x: J.at[0] + s * 260, y: J.h, z: J.at[1] + c * 260, speed: 34 }, { x: J.at[0] + s * 1500, y: J.h + 40, z: J.at[1] + c * 1500, speed: 50 }]); M._goto({ x, z, y: J.h, heading: J.from }); G.player.rideAs(v, { seat: 0, canLeave: 'jump' }); G.cameraRig?.snapBehind?.();
    }, { title: J.n.toUpperCase(), sub: `Salto ${k + 1} de 3 · Llevas ${pts} puntos`, hold: 1.5, then: () => { go('avion'); if (k) M._checkpoint(J.n, { k, pts }); M._say([['Prat', J.say]]); G.hud?.help?.(`[${M._k('saltar')}] salta · [${G.input?.device === 'touch' ? 'SALTO' : G.input?.device === 'pad' ? 'A' : 'Espacio'}] abre el paracaídas`, 7000); } });
  };
  return {
    intro: Object.keys(M.extraBest).includes('punteria') ? null : [['Prat', 'Tres dianas, tres saltos. Hoy la señorita va con el piloto automático, que está arreglado desde el martes.'], ['Gael', '¿Y antes del martes?'], ['Prat', 'Antes del martes yo no le ofrecía este trabajo.']],
    places: true,
    start() { lift(); },
    update(dt) {
      t += dt; const J = SALTOS[k], P = G.player, p = P.position; if (stage === 'sube' || !stage) return;
      const d = hyp(p.x - J.at[0], p.z - J.at[1]); M.target = { x: J.at[0], z: J.at[1] }; M._cp(0, J.at[0], J.at[1], '#ff3048', 14, J.y); M._cp(1, J.at[0], J.at[1], '#ffd23f', 3.4, J.y + 0.05);
      if (stage === 'avion') {
        M.objective = `Salta con {${M._k('saltar')}} cuando lo veas claro`; if (t > 5 && !asked) { asked = 1; M._say([['Piloto automático', 'La luz verde es que puede saltar. La roja es la cafetera.', 2400]]); }
        if (!P.vehicle) { go('cae'); air = 0; G.audio?.play?.('shout', { volume: 0.5 }); return; } if (t > 24) { M._failStory('La Garza ha dado la vuelta sola. Al piloto automático se le ha acabado la paciencia'); return; }
      } else if (stage === 'cae') {
        air += dt; const open = P.motion?.kind === 'chute'; M.objective = (open ? 'Planea hasta la {diana}' : 'Cae hacia la {diana} y abre a tiempo') + ` · Alto ${Math.max(0, Math.round(p.y - J.y))} m`;
        if (air > 1 && !open && (P.grounded || P.swimming)) {
          const s = P.swimming ? 0 : Math.max(0, Math.round(100 - Math.max(0, d - 1.5) * 2.6)); pts += s; go('suelo'); M._hideCps(); G.audio?.play?.(s ? 'checkpoint' : 'splash'); if (s > 60) M.burst.emit(p.x, p.y + 1, p.z, 50, '#ffd23f', 8, 6);
          G.hud?.notify?.(`${s > 90 ? '¡Diana!' : s > 50 ? 'Buen salto' : s ? 'Por el barrio' : P.swimming ? 'Al agua' : 'En otro código postal'} {+${s}} · a ${d.toFixed(1).replace('.', ',')} m`, 3000);
          M._say([['Prat', s > 90 ? '¡En todo el centro! Lo he visto con el ojo malo y aun así lo he visto.' : s > 50 ? 'Bien. La diana se ha asustado, y eso cuenta.' : P.swimming ? 'Eso es agua. La diana es lo rojo.' : 'Ha caído. Es lo importante. El sitio ya lo hablaremos.']]);
        }
      } else if (stage === 'suelo') {
        M.objective = `Puntos: {${pts}}`; M.target = null; if (t < 3) return; if (++k < SALTOS.length) { lift(); return; }
        const b = M.extraBest.punteria || 0, rec = pts > b; if (pts < 90) { k = 2; M._failStory(`${pts} puntos de 300. La cafetera lo haría mejor`); return; } if (rec) M.extraBest.punteria = pts;
        M._passStory(b ? 250 + (rec ? 250 : 0) : run.def.reward, [['Prat', pts > 250 ? 'Con esa puntería podría usted repartir el correo sin bajar.' : 'Aprobado. Las rodillas, a la basura, pero aprobado.']], `Puntería · ${pts} de 300 puntos${rec && b ? ' · Récord' : ''}`);
      }
    },
    cleanup() { if (v && !v.removed) { if (G.player.vehicle === v) G.player.exitVehicle?.(true); if (hyp(G.player.position.x - v.position.x, G.player.position.z - v.position.z) > 60) G.vehicles.remove(v); else { A.autopilot(v, null); } } },
  };
}

// ================================================================================================ extra · Aerotaxi Palmera
// rule: what spoils the ride. Returns how fast the tip melts (1/s) and the word for the bar
const CLIENTES = [
  { n: 'Novia', a: 'a la {novia}', arch: 'party', look: { female: true, dress: true, dressCol: '#ffffff', sequin: 0.4, hairStyle: 'L', hat: null }, from: 'hospital', to: 'torre8', w: 'Prisa', say: 'Me caso en ocho minutos. Bueno, me casaba. ¡Vuele, vuele!', hint: 'Tiene {prisa}: cada segundo cuesta propina', rule: () => 1 / 78, bad: '¡Han empezado sin mí! ¡Con el cuñado!', ok: '¡Llego! ¡Con el velo del revés, pero llego!', no: 'La novia se ha casado por teléfono. Con el operador' },
  { n: 'Pastelero', a: 'al {pastelero}', arch: 'worker', look: { female: false, print: 'plain', shirt: '#ffffff', hat: null, acc: '#ff94bd' }, from: 'policia', to: 'hospital', w: 'Tarta', say: 'Llevo una tarta de siete pisos. Si nos inclinamos, serán siete plantas bajas.', hint: 'La {tarta}: ni inclinarse mucho ni frenar de golpe', rule: (v) => (Math.abs(v.air.bank) > 0.28 || Math.abs(v.air.pitch) > 0.3 ? 0.05 : 0), bad: '¡Se mueve el quinto! ¡Se mueve el quinto!', ok: 'Entera. Con acento en la guinda. Es usted un artista.', no: 'La tarta es ahora una alfombra. De siete pisos' },
  { n: 'Contable con vértigo', a: 'al {contable}', arch: 'business', look: { female: false, glasses: true, hat: null }, from: 'torre8', to: 'policia', w: 'Calma', say: 'Tengo vértigo. Si pasamos de noventa metros, grito. En si bemol.', hint: 'Vértigo: no pases de {90 m}', rule: (v) => (v.y > 90 ? 0.12 : 0), bad: '¡AAAAAH! Perdone. ¡AAAAAH!', ok: 'He abierto un ojo. El izquierdo. Ha sido bonito.', no: 'El contable se ha desmayado y ha dejado de cuadrar' },
  { n: 'Soprano', a: 'a la {soprano}', arch: 'party', look: { female: true, dress: true, dressCol: '#8a1c2a', hairStyle: 'B', hat: null }, from: 'policia', to: 'heliport', w: 'Voz', say: 'Necesito ensayar donde nadie me oiga. Más arriba de ciento veinte metros, si es tan amable.', hint: 'Ensaya: vuela por {encima de 120 m}', rule: (v, t, d) => (t > 14 && v.y < 120 && d > 130 ? 0.09 : 0), bad: '¡Aquí me oyen! ¡Un señor ha cerrado la ventana!', ok: 'Un do limpio. Ha caído una gaviota, pero limpio.', no: 'La soprano se ha callado. Es lo peor que puede hacer una soprano' },
  { n: 'Turista', a: 'al {turista}', arch: 'tourist', look: { female: false, hat: 'sunhat', shorts: true }, from: 'heliport', to: 'torre1', w: 'Fotos', via: { x: 520, z: 96, r: 90, n: 'el muelle' }, say: 'Yo quiero foto del muelle. Cerca, cerca. Luego, hotel.', hint: 'Pasa primero junto al {muelle}', rule: () => 1 / 130, bad: '¡Muelle! ¡Muelle! ¡Eso es un aparcamiento!', ok: 'Very bonito. Salen mis dedos en todas, pero bonito.', no: 'El turista ha pedido el libro de reclamaciones. Y se lo ha quedado' },
  { n: 'Ladrón de guante blanco', a: 'al {ladrón}', arch: 'business', look: { female: false, shirt: '#111316', pants: '#111316', print: 'suit', hat: null, glasses: true }, from: 'torre1', to: 'heliport', w: 'Discreción', say: 'Buenas noches. Sí, ya sé que es de día. Vuele bajo y no pregunte por la bolsa.', hint: 'Discreción: no pases de {60 m} sobre el suelo', rule: (v) => (v.air.agl > 60 ? 0.11 : 0), bad: 'Nos ve todo el barrio. Y yo salgo mal de perfil.', ok: 'Perfecto. No me ha visto. Yo a usted, tampoco. Quédese el reloj.', no: 'Su pasajero ha saludado a tres testigos y ha preferido bajarse' },
];
function taxi_aereo(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, talk = new Chatter(M, 6); let v = null, list = [], i = 0, stage = '', t = 0, ped = null, mood = 1, total = run.from?.data.total || 0, off = 0, seen = false, last = 1;
  const go = (s) => { stage = run.stage = s; t = 0; }, pad = (id) => (id === 'heliport' ? { ...AIRPORT.pads[0], y: 0, name: 'Helipuerto Palmera' } : W.helipads.find((p) => p.id === id));
  const next = () => { if (ped && !ped.removed) { const q = ped; M._later2(6, () => { if (!q.removed) M._drop(q); }); } ped = null; mood = 1; last = 1; seen = false; go('busca'); };
  const wait = () => { const C = CLIENTES[list[i]], p = pad(C.from); ped = M._spawnPed(p.x + 4.6, p.z + 3.4, { y: p.y || 0, arch: C.arch, look: N.makeLook(C.arch, { bag: false, towel: false, ...C.look }), idle: 'wave' }); if (ped) { ped.arrowY = 2.6; N.faceTo(ped, p.x, p.z); } };
  return {
    intro: M.extraBest.taxi ? null : [['Berta', 'Un helicóptero de una herencia. El dueño murió debiéndome un embrague. Vuela, y alguien tiene que pagarlo.'], ['Gael', '¿Quieres que haga de taxi?'], ['Berta', 'Quiero cobrar un embrague.'], ['Berta', 'Tres carreras por turno. Cada cliente trae su manía. Si se la respetas, propina. Si no, conversación.']],
    places: true,
    start() {
      run.quiet = true; list = run.from?.data.list || CLIENTES.map((_, k) => k).sort(() => Math.random() - 0.5).slice(0, 3); i = run.from?.data.i || 0;
      M._fadeTo(() => { daylight(G, 7, 19.5, 11); v = i ? null : M._aircraftAt('H3', 'heli'); if (i) { const p = pad(CLIENTES[list[i - 1]].to); v = M._spawnVeh('heli', p.x, p.z, 0, { y: (p.y || 0) + 14, heading: 0, livery: 2 }); if (v) A.launch(v, { speed: 0 }); } if (v) M._board(v); }, { title: 'AEROTAXI PALMERA', sub: `Turno de tres carreras · ${i ? 'Carrera ' + (i + 1) : 'Bajada de bandera, veinte dólares y un suspiro'}`, then: () => next() });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const C = CLIENTES[list[i]]; if (!M._vehOk(v)) { M._failStory('El aerotaxi es ahora un taxi. Y no arranca'); return; }
      if (!M._playerIn(v)) { off += dt; M.objective = 'Vuelve al {Tábano}'; M.target = v.position; M._goldTarget = v; if (!v.air.onGround || off > 25) M._failStory('El piloto se ha bajado. El cliente, no'); return; } M._goldTarget = null; off = 0;
      const from = pad(C.from), to = pad(C.to), p = v.position;
      if (stage === 'busca') {
        if (!ped && hyp(p.x - from.x, p.z - from.z) < 330) wait(); const d = hyp(p.x - from.x, p.z - from.z); M._cp(0, from.x, from.z, undefined, 6, from.y || 0); M.target = from; M._arrowTargets = ped ? [ped] : null; M.objective = `${i + 1}/3 · {${from.name.replace('Hospital San Rafael', 'Hospital').replace('Comisaría Central', 'Comisaría').replace('Edificio ', '').replace('Helipuerto Palmera', 'Helipuerto')}}: recoge ${C.a}`;
        if (v.air.onGround && d < 7.5 && Math.abs(v.y - (from.y || 0)) < 1.8) { if (!ped) wait(); go('sube'); const c = beside(v, -1.9); if (ped) M._runPath(ped, [{ x: c.x, z: c.z, r: 1.2 }], { speed: 3.2 }); }
      } else if (stage === 'sube') {
        M.objective = `Espera ${C.a}`; if (!v.air.onGround && v.air.agl > 4) { M._failStory('Te has ido sin el cliente. Ha pedido un taxi de los de ruedas'); return; } if (!ped?.alive) { M._failStory('Tu cliente ha caído'); return; }
        if (hyp(ped.position.x - p.x, ped.position.z - p.z) < 2.9 || t > 7) { ped.controller = null; N.seatPed(ped, v, 0); G.audio?.play?.('door'); M._arrowTargets = null; go('vuelo'); M._sayNow([[C.n, C.say]]); G.hud?.help?.(C.hint, 6500); }
      } else if (stage === 'vuelo') {
        const goal = C.via && !seen ? C.via : to, d = hyp(p.x - goal.x, p.z - goal.z), dt2 = hyp(p.x - to.x, p.z - to.z); const r = v.air.onGround && t < 4 ? 0 : C.rule(v, t, dt2); mood = clamp(mood - r * dt + (r ? 0 : dt * 0.012), 0, 1); if (mood < last - 0.36) { last = mood; talk.t = 0; M._say([[C.n, C.bad, 2300]]); }
        if (C.via && !seen && d < C.via.r) { seen = true; G.audio?.play?.('shutter'); mood = Math.min(1, mood + 0.2); M._say([[C.n, '¡Click! ¡Click! Ahora, hotel.', 1800]]); }
        M.target = goal; if (goal === to) M._cp(0, to.x, to.z, undefined, 6, to.y || 0); else { M._cp(0, goal.x, goal.z, '#2de2e6', 8, 0); }
        M.objective = `{${C.w}} ${M._bar(mood, 6)} · ` + (goal === to ? `Aterriza en ${to.name.replace('Hospital San Rafael', 'el hospital').replace('Comisaría Central', 'la comisaría').replace('Helipuerto Palmera', 'el helipuerto')}` : `Pasa por ${C.via.n}`);
        if (mood <= 0) { M._failStory(C.no); return; }
        if (goal === to && v.air.onGround && dt2 < 7.5 && Math.abs(v.y - (to.y || 0)) < 1.8) {
          const pay = Math.round((180 + 220 * mood) / 5) * 5; total += pay; G.audio?.play?.('cash', { volume: 0.8 }); G.hud?.notify?.(`${C.n}: {+${formatMoney(pay)}}${mood > 0.8 ? ' · Cinco estrellas' : mood > 0.4 ? ' · Tres estrellas' : ' · Una estrella y un suspiro'}`, 3200); M._say([[C.n, C.ok]]); N.unseatPed(ped); const q = beside(v, -8); M._runPath(ped, [{ x: q.x, z: q.z, r: 1 }], { speed: 2 });
          if (++i >= 3) { const b = M.extraBest.taxi || 0, rec = total > b; if (rec) M.extraBest.taxi = total; M._hideCps(); M._passStory(total + (b ? 0 : run.def.reward), [['Berta', total > 1100 ? 'Tres propinas. El difunto ya solo me debe el disco.' : 'Nadie ha vomitado dentro. Buen turno.']], `Aerotaxi Palmera · Turno de ${formatMoney(total)}${rec && b ? ' · Récord' : ''}`); return; }
          M._checkpoint('Carrera ' + (i + 1), { i, total, list: list.slice() }); next();
        }
      }
    },
    cleanup() { M._goldTarget = null; if (ped && !ped.removed) { if (ped.seat) M._drop(ped); } },
  };
}

// ================================================================================================ extra · Mudanza exprés
const TRASTOS = [ // name, size in the van, value
  ['el sofá', 4, 460], ['la tele', 2, 260], ['los patos de porcelana', 1, 190], ['la lámpara de flecos', 1, 110], ['el busto de su madre', 3, 520], ['el acuario (sin pez)', 3, 330], ['la cafetera', 1, 170], ['el jamón', 1, 240], ['el piano de juguete', 2, 210], ['la bici estática', 2, 90], ['el cuadro del velero', 1, 150], ['la butaca', 2, 280],
];
function mudanza(M, run) {
  const G = M.G, W = G.world, I = G.interiors, N = G.npcs, K = G.story2.kit, CAP = 9, talk = new Chatter(M, 14);
  let stage = '', t = 0, van = null, good = null, bad = null, items = [], load = 0, value = 0, hand = null, wrong = 0, park = null, dest = null, was = G.player.walkMode, inside = false, granny = null, flam = [], done = 0, mid = null;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const houses = () => W.buildings.filter((b) => b.kind === 'house' && b.doors[0] && b.rect[0] > -545 && b.rect[0] < -300 && b.rect[2] > -390 && b.rect[2] < 70 && !W.isRoad(b.doors[0].ox, b.doors[0].oz));
  const setup = () => {
    // two houses that both have the van in front: at most 26 m from the kerb
    let a = null, b = null, bd = 1e9; const L = houses(), at = (h, s) => hyp(h.doors[0].ox - s.x, h.doors[0].oz - s.z); for (let n = 0; n < 40 && bd > 26; n++) { const h = pick(L); for (const q of L) { if (q === h || hyp(q.doors[0].ox - h.doors[0].ox, q.doors[0].oz - h.doors[0].oz) > 46) continue; const s = M._curbSpot((h.doors[0].ox + q.doors[0].ox) / 2, (h.doors[0].oz + q.doors[0].oz) / 2, 40), d = Math.max(at(h, s), at(q, s)); if (d < bd - (bd > 26 ? 0 : 99)) { bd = d; a = h; b = q; } if (bd <= 26) break; } }
    if (!a) a = pick(L); if (b && Math.random() < 0.5) [a, b] = [b, a];
    good = a.doors[0]; bad = (b || L.find((h) => h !== a)).doors[0]; items = TRASTOS.slice().sort(() => Math.random() - 0.5).slice(0, 7).map(([n, s, v]) => ({ n, s, v })); if (items.reduce((k, q) => k + q.s, 0) <= CAP) items[0] = { n: 'el sofá', s: 4, v: 460 };
    const mx = (good.ox + bad.ox) / 2, mz = (good.oz + bad.oz) / 2, s = M._curbSpot(mx, mz, 40); mid = { x: mx, z: mz }; park = s; van = M._spawnVeh('van', s.x, s.z, s.heading || 0, { color: '#ffd23f', locked: false, parked: true }); if (van) { van.name = 'Furgón de mudanzas'; van.arrowY = 3; }
    const far = L.map((h) => h.doors[0]).filter((d) => { const q = hyp(d.ox - s.x, d.oz - s.z); return q > 220 && q < 420; }), e = pick(far.length ? far : [good]), r = M._roadNear(e.ox, e.oz, 60); dest = { x: r.x, z: r.z };
    // the client's flamingo turns its back on the street; the neighbour's looks at whoever goes by
    for (const [d, back] of [[good, 1], [bad, 0]]) { const h = d.heading, c = Math.cos(h), k = Math.sin(h), m = K.put('flamenco', 0, 0.02, 0, h + (back ? PI : 0)); let ok = false;
      for (const f of [1.4, 2.4, 3.4]) for (const l of [1.9, -1.9, 2.9, -2.9]) { if (ok) continue; const x = d.ox + c * l + k * f, z = d.oz - k * l + c * f; if (W.collideAt(x, z, 0.75, 0).hit) continue; ok = true; m.position.set(x, 0.02, z); } if (!ok) m.position.set(d.ox + c * 1.9 + k, 0.02, d.oz - k * 1.9 + c); m.scale.setScalar(0.42); flam.push(m); }
  };
  const furnish = () => { // the things to carry stand in the room, each on a free piece of floor
    const R = I.room, d = good; for (const p of [...R.peds]) if (p.room?.role === 'resident') { R.peds.splice(R.peds.indexOf(p), 1); N.remove(p); } const [w, dp] = R.size, x0 = R.x0 ?? -w / 2; let n = 0;
    for (const it of items) { if (it.gone) continue; if (!it.at) { for (let k = 0; k < 240 && !it.at; k++) { const lx = x0 + 0.8 + Math.random() * (w - 1.6), lz = 1.6 + Math.random() * (dp - 2.4), q = I.spot(d.id, lx, lz); if (W.collideAt(q.x, q.z, 0.62, 1000).hit || items.some((o) => o.at && hyp(o.at[0] - lx, o.at[1] - lz) < 1.25) || W.supportAt(q.x, q.z, 1000.4).y > 1000.06) continue; if (!reach(d, lx, lz)) continue; it.at = [lx, lz]; } if (!it.at) { it.gone = true; continue; } }
      const q = I.spot(d.id, it.at[0], it.at[1]); const m = it.mesh = K.put('caja', q.x, 1000, q.z, n++ * 0.7); m.scale.setScalar(0.42 + it.s * 0.13);
      it.use = I.addUse({ x: it.at[0], z: it.at[1], r: 1.35, y: 0, label: `coger ${it.n} · ocupa ${it.s} · ${formatMoney(it.v)}`, fn: () => take(it) }); }
  };
  // walkable from the door? coarse flood over half-metre cells, built once
  let flood = null; const reach = (d, lx, lz) => { if (!flood) { flood = new Set(); const R = I.room, [w, dp] = R.size, x0 = R.x0 ?? -w / 2, key = (a, b) => a * 64 + b, open = [[Math.round(-x0 * 2), 2]]; while (open.length) { const [a, b] = open.pop(), kk = key(a, b); if (flood.has(kk) || a < 0 || b < 1 || a > w * 2 || b > dp * 2) continue; const q = I.spot(d.id, x0 + a / 2, b / 2); if (W.collideAt(q.x, q.z, 0.3, 1000).hit) continue; flood.add(kk); open.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]); } } const R = I.room, x0 = R.x0 ?? -R.size[0] / 2; return flood.has(Math.round((lx - x0) * 2) * 64 + Math.round(lz * 2)); };
  const take = (it) => { if (hand) { I.say(null, 'Dos manos, un trasto. Las matemáticas del mudancero.'); return; } if (load + it.s > CAP) { I.say(null, `No cabe: ${it.n} ocupa ${it.s} y quedan ${CAP - load}.`); I.sfx('empty'); return; } hand = it; it.gone = true; it.mesh.visible = false; I.removeUse(it.use); I.sfx('pickup'); G.player.walkMode = it.s >= 3; G.hud?.notify?.(`Llevas {${it.n}}${it.s >= 3 ? ' · pesa: vas despacio' : ''}`, 2200); };
  const tail = () => { const h = van.heading, l = (van.length || 5) / 2 + 0.9; return { x: van.position.x - Math.sin(h) * l, z: van.position.z - Math.cos(h) * l, y: 0 }; };
  return {
    intro: M.extraBest.mudanza ? null : [
      ['Berta', 'Un cliente se separa y quiere sacar lo suyo antes de que vuelva el cuñado. La casa está abierta, la furgoneta enfrente.'], ['Gael', '¿Qué casa?'],
      ['Berta', 'Hay dos con un flamenco en la puerta. La suya es la del tímido: el que le da la espalda a la calle.'], ['Berta', 'No cabe todo. Coge lo que valga, no lo que brille. Eso ya te lo enseñé.'],
    ],
    start() { run.quiet = true; daylight(G, 7, 19, 16); M._fadeTo(() => { setup(); const q = van ? beside(van, -3.4) : park, f = W.collideAt(q.x, q.z, 0.4, 0); M._goto({ x: f.x, z: f.z, y: 0, heading: Math.atan2(good.ox - q.x, good.oz - q.z) }); }, { title: 'MUDANZA EXPRÉS', sub: 'Dos casas, dos flamencos y un cuñado en camino', then: () => { go('casa'); M._timerStart(175, 'VUELVE EL CUÑADO', () => { if (stage === 'casa') M._failStory('El cuñado ha vuelto. Y ha pedido que le dejes el sofá donde estaba'); }); G.hud?.help?.('La casa buena es la del {flamenco que da la espalda} a la calle', 7000); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const P = G.player, sp = W.space?.id; if (!M._vehOk(van)) { M._failStory('La furgoneta ya no es una furgoneta. Es una mudanza en sí misma'); return; }
      if (stage === 'casa') {
        const bar = `Furgón ${load}/${CAP} · ${formatMoney(value)}`; M._goldTarget = null;
        if (sp && sp === good.id) { if (!inside && !I.busy) { inside = true; furnish(); M._hideCps(); M._sayOnce('dentro', [['Gael', 'Siete trastos y nueve huecos. Esto es como la vida, pero con jamón.']]); } M.target = null; M.objective = hand ? `Saca {${hand.n}} a la furgoneta · ${bar}` : `Elige qué te llevas · ${bar}`; }
        else if (sp && sp === bad.id) {
          if (!granny && !I.busy && I.room) { const q = I.spot(bad.id, 0.3, 2.6, PI); for (const p of [...I.room.peds]) { I.room.peds.splice(I.room.peds.indexOf(p), 1); N.remove(p); } granny = N.spawnPed(q.x, q.z, { y: q.y, arch: 'elder', look: N.makeLook('elder', { female: true, dress: true, dressCol: '#8a5fb0', hairStyle: 'B' }), heading: q.heading, idle: 'argue', persistent: true, keep: true }); if (granny) { granny.room = { name: 'Doña Encarna', lines: ['¡La del flamenco tímido es la otra! ¡El mío es muy sociable!'], idle: 'argue', fixed: true }; I.room.peds.push(granny); }
            wrong++; if (M.timer) M.timer.left = Math.max(15, M.timer.left - 20); G.hud?.notify?.('Casa equivocada {−20 s}', 2600); G.audio?.play?.('fail', { volume: 0.4 }); M._sayNow([['Doña Encarna', wrong > 1 ? '¿Otra vez usted? Siéntese y le hago un café, que así acabamos antes.' : '¡Mi flamenco mira a la calle porque es cotilla! ¡El tímido es el de al lado!']]); if (wrong >= 3) { M._failStory('Doña Encarna te ha adoptado. No puedes irte sin merendar'); return; } }
          M.objective = 'Aquí {no es}. Sal y busca el otro flamenco'; M.target = null;
        } else if (!sp) {
          if (inside || granny) { if (inside && !I.busy) for (const it of items) if (it.mesh) { it.mesh.visible = false; } if (!I.busy) { inside = false; granny = null; } }
          const q = tail(); if (hand) { M._cp(0, q.x, q.z, undefined, 1.4); M.target = q; M.objective = `Mete {${hand.n}} en la furgoneta · ${bar}`; if (M._playerIn(van) || !P.vehicle && hyp(P.position.x - q.x, P.position.z - q.z) < 2.5) { load += hand.s; value += hand.v; done++; G.audio?.play?.('door', { position: van.position }); G.hud?.notify?.(`Cargado: {${hand.n}} · ${CAP - load === 1 ? 'queda 1 hueco' : `quedan ${CAP - load} huecos`}`, 2400); hand = null; P.walkMode = was; if (load >= CAP - 0) M._say([['Gael', 'Llena. Si respiro dentro, no cierra.']]); } }
          else { M._hideCps(); M._goldTarget = done ? van : null; M.target = done ? van.position : mid; if (!done && !P.vehicle) for (const [k, f] of flam.entries()) if (hyp(P.position.x - f.position.x, P.position.z - f.position.z) < 9) M._sayOnce('fl' + k, [['Gael', k ? 'Este flamenco me está mirando. De arriba abajo.' : 'Este ni me mira. Le da la espalda a la calle entera.', 2600]]); M.objective = done ? `Vuelve a por más o {arranca} · ${bar}` : 'Entra en la casa del {flamenco tímido}'; if (M._playerIn(van) && done) { M._timerStop(); for (const f of flam) f.visible = false; go('lleva'); M._goldTarget = null; M._say([['Gael', 'Me llevo esto. El resto, que se lo repartan los cuñados.']]); return; } if (M._playerIn(van) && !done) talk.say('vacia', 'Berta', ['La furgoneta vacía ya sé que anda. Llena, por favor.']); }
        }
      } else if (stage === 'lleva') {
        if (!M._playerIn(van)) { M.objective = 'Vuelve a la {furgoneta}'; M.target = van.position; M._goldTarget = van; if (hyp(P.position.x - van.position.x, P.position.z - van.position.z) > 90) M._failStory('Has abandonado los muebles. Ellos nunca lo harían'); return; }
        M._goldTarget = null; M._cp(0, dest.x, dest.z, undefined, 3.6); M.target = dest; M.objective = `Lleva los trastos a la {casa nueva} · ${formatMoney(value)}`; if (t > 5) talk.say('carga', 'Gael', ['Algo ha hecho «cuac» ahí detrás. Espero que sea la porcelana.', 'Despacio en las curvas, que ahí detrás todo tiene dueño y opinión.']);
        if (hyp(van.position.x - dest.x, van.position.z - dest.z) < 6.5 && Math.abs(van.speed) < 3) { const k = clamp(van.health / 1000, 0.4, 1), pay = Math.round((250 + value * 0.6 * k) / 10) * 10, b = M.extraBest.mudanza || 0, rec = value > b; if (rec) M.extraBest.mudanza = value; M._passStory(pay + (b ? 0 : run.def.reward), [['Berta', value > 1300 ? 'Ni un trasto malo. Tienes ojo, niño. El busto da miedo.' : 'El cliente está contento. Se ha abrazado a la cafetera.']], `Mudanza exprés · Carga tasada en ${formatMoney(value)}${rec && b ? ' · Récord' : ''}`); }
      }
    },
    cleanup() { G.player.walkMode = was; for (const it of items) if (it.use) I.removeUse(it.use); K.clear(); M._goldTarget = null; },
  };
}

// ================================================================================================ extra · Socorro en el agua
function rescate(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, K = G.story2.kit, talk = new Chatter(M, 8), P0 = { x: 552, z: 330 }, home = W.helipads.find((p) => p.id === 'hospital');
  let stage = '', t = 0, v = null, fl = null, ferry = null, girl = null, x = 0, z = 0, vx = 0, vz = 0, hook = 0, fz = 0, rope = null, sling = null, held = false, off = 0, spin = 0, wave = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, FX = 564;
  const scene = () => { x = P0.x; z = P0.z; vx = 0; vz = 0; hook = 0; fl = K.put('flamenco', x, 0, z, 0.6); ferry = K.put('ferry', FX, 0.4, z - 560, 0); fz = z - 560; girl = M._spawnPed(x, z, { y: 0.3, arch: 'tourist', look: N.makeLook('tourist', { female: true, hat: 'sunhat', glasses: true, bag: false, shorts: true }), idle: 'wave', health: 300 }); if (girl) { girl.controller = () => { girl.ai.move = null; }; girl.arrowY = 3.2; } };
  return {
    intro: M.extraBest.rescate ? null : [['Socorrista', '¿Usted pilota el Cachalote? Hay una turista a la deriva en un flamenco hinchable. Lleva media hora saludando.'], ['Gael', '¿Pide ayuda?'], ['Socorrista', 'Pide un mojito. Pero el transbordador de las cinco pasa justo por ahí, y ese no frena ni por flamencos.'], ['Socorrista', 'Póngase encima, baje la cuerda y no se acerque demasiado: el aire de la hélice se los lleva.']],
    places: true,
    start() {
      run.quiet = true;
      if (run.from?.name === 'La turista') { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', P0.x, P0.z, -HP, { y: 40, heading: -HP }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); fz = P0.z + 60; if (girl) { girl.controller = null; N.seatPed(girl, v, 1); } go('vuelve'); return; }
      M._fadeTo(() => { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', 430, 470, 2.4, { y: 46, heading: 2.4 }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); }, { title: 'SOCORRO EN EL AGUA', sub: 'Un flamenco, una turista y un transbordador puntual', then: () => { go('busca'); M._timerStart(95, 'TRANSBORDADOR', () => { if (stage === 'busca') M._failStory('El transbordador ha llegado puntual. El flamenco ya no hace pie'); }); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; if (!M._vehOk(v)) { M._failStory('El Cachalote ha vuelto a su medio natural'); return; }
      if (!M._playerIn(v)) { off += dt; M.objective = 'Vuelve al {Cachalote}'; M.target = v.position; M._goldTarget = v; if (!v.air.onGround || off > 20) M._failStory('El Cachalote se ha quedado solo. Y la turista, más'); return; } M._goldTarget = null; off = 0;
      const p = v.position, y = v.y;
      if (stage === 'busca') {
        // wind of the rotor: pushes the float away when he comes low from one side
        const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), blow = y < 17 && d < 26 && d > 2.2 ? (1 - d / 26) * (1 - y / 22) * 2.6 : 0; vx += (dx / (d || 1)) * blow * dt; vz += (dz / (d || 1)) * blow * dt; vx = damp(vx, 0.1, 0.7, dt); vz = damp(vz, -0.12, 0.7, dt); x = clamp(x + vx * dt, 505, 590); z += vz * dt; spin += (blow * 0.35 + 0.05) * dt; wave += dt;
        const bob = Math.sin(wave * 1.7) * 0.12; fl.position.set(x, bob, z); fl.rotation.set(Math.sin(wave * 1.3) * 0.05, 0.6 + spin, Math.sin(wave * 1.9) * 0.05); if (girl) { girl.position.set(x, 0.22 + bob, z); girl.heading = Math.atan2(p.x - x, p.z - z); girl.groundY = 0.22 + bob; }
        fz += 560 / 95 * dt; ferry.position.set(FX, 0.4 + Math.sin(wave * 0.8) * 0.15, fz); if (M.timer && M.timer.left < 26) M._sayOnce('sirena', [['Transbordador', '¡TUUUUUT! Señores pasajeros, a babor pueden ver un flamenco. Por poco tiempo.', 3400]]); if (M.timer && M.timer.left < 25 && !fl.horn) { fl.horn = 1; G.audio?.play?.('horn', { position: { x: FX, y: 4, z: fz }, volume: 1, pitch: 0.35 }); }
        const lo = 8, hi = 15, inY = y > lo && y < hi, ok = d < 4.6 && inY && v.velocity.length() < 5; hook = clamp(hook + (ok ? dt / 4.2 : -dt / 5), 0, 1); K.window({ x, z, lo, hi, r: 5 }, ok ? 2 : d < 6 ? 1 : 0); M.target = { x, z }; M._arrowTargets = null;
        M.objective = ok ? `¡Quieto! Está {agarrándose} ${M._bar(hook, 6)}` : d > 40 ? 'Vuela hasta el {flamenco}' : y >= hi ? `Baja a {${lo}–${hi} m} · vas a ${Math.round(y)}` : y <= lo ? `Sube a {${lo}–${hi} m} · vas a ${Math.round(y)}` : 'Colócate justo {encima}';
        if (blow > 0.35) talk.say('aire', 'Turista', ['¡Uy! ¡Qué aire más bueno! ¡Me voy a Portugal!', '¡Más despacio, que se me vuela el sombrero! ¡Y yo detrás!', '¡Hola! ¡Adiós! ¡Hola!'], 7);
        // the rope: down to her hands in the first third of the time, then up with her
        if (hook > 0.01) {
          if (!rope) { rope = K.put('cuerda'); sling = K.put('eslinga'); } const u = clamp(hook / 0.34, 0, 1), up = clamp((hook - 0.34) / 0.66, 0, 1), top = y + 0.35, gy = lerp(0.24 + bob, top - 2.9, up * up * (3 - 2 * up)), end = up > 0 ? gy + 1.95 : lerp(top - 0.4, 2.2 + bob, u);
          const gx = lerp(x, p.x, up), gz = lerp(z, p.z, up), len = Math.max(0.1, top - end); _p0.set(gx - p.x, end - top, gz - p.z).normalize(); rope.visible = sling.visible = true; rope.position.set(p.x, top, p.z); rope.quaternion.setFromUnitVectors(_p1.set(0, 1, 0), _p0); rope.scale.set(1, len, 1); sling.position.set(lerp(p.x, gx, 1), end - 0.75, lerp(p.z, gz, 1));
          if (girl) { if (up > 0) { girl.position.set(gx, gy, gz); girl.groundY = gy; if (!held) { held = true; N.setIdle?.(girl, 'handsUp'); } } else if (held) { held = false; N.setIdle?.(girl, 'wave'); } }
        } else if (rope) rope.visible = sling.visible = false;
        if (hook >= 1) { M._timerStop(); K.window(null); if (rope) rope.visible = sling.visible = false; N.seatPed(girl, v, 1); G.audio?.play?.('pickup'); M.burst.emit(x, 1, z, 40, '#ff6fa3', 6, 5); go('vuelve'); M._checkpoint('La turista', {}); M._sayNow([['Turista', '¡Qué servicio! En mi hotel el ascensor tarda más. ¿Y el flamenco?'], ['Gael', 'El flamenco sabe nadar.'], ['Turista', 'Se llama Ernesto.']]); }
      } else if (stage === 'vuelve') {
        fz += 6 * dt; if (ferry) ferry.position.z = fz; const d = hyp(p.x - home.x, p.z - home.z); M.target = home; M._cp(0, home.x, home.z, undefined, 7, home.y); M.objective = 'Llévala al tejado del {hospital}' + (d < 90 ? ` · ${Math.round(y - home.y)} m` : ''); if (t > 9) talk.say('charla', 'Turista', ['Yo solo quería broncearme un poco más al este.', '¿Eso de ahí es Cuba? ¿No? ¿Y eso?', 'Voy a ponerle una reseña. ¿Con cuántas hélices?'], 11);
        if (v.air.onGround && d < 8.5 && Math.abs(y - home.y) < 1.8) { N.unseatPed(girl); const b = M.extraBest.rescate || 0, s = Math.round(run.t), rec = !run.from && (!b || s < b); if (rec) M.extraBest.rescate = s; go('fin'); M._hideCps(); M._passStory(b ? 350 + (rec ? 200 : 0) : run.def.reward, [['Turista', '¿Y el mojito?'], ['Gael', 'En urgencias se lo preparan. Con suero.']], `Socorro en el agua · ${s} s${rec && b ? ' · Récord' : ''}`); }
      }
    },
    cleanup() { if (girl && !girl.removed) { if (girl.seat || girl.position.y < 5) M._drop(girl); } K.clear(); },
  };
}

// ================================================================================================ extra · Tinta en el cielo
// Closed drawings on a level plane, in metres round the middle of the bay. The hand has to stay within reach of the line with the smoke on
const FIGURAS = [
  { id: 'sol', n: 'El sol', pts: () => ring(64, (a) => [Math.sin(a) * 230, Math.cos(a) * 230]), say: 'Un círculo. El sol. Lo dibuja hasta un niño. Bueno, un niño con licencia.' },
  { id: 'ocho', n: 'El infinito', pts: () => ring(96, (a) => [Math.sin(a) * 340, Math.sin(a * 2) * 185]), say: 'Un ocho tumbado. El infinito, o unas gafas. No me lo personalice.' },
  { id: 'gota', n: 'La medusa', pts: () => ring(110, (a) => { const r = 235 + 62 * Math.cos(a * 4); return [Math.sin(a) * r, Math.cos(a) * r]; }), say: 'Y la medusa de Doña Olvido. Cuatro jorobas. Redondeadas, que luego me llama.' },
];
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU));
function acrobacia(M, run) {
  const G = M.G, A = G.aircraft, K = G.story2.kit, C = { x: 760, z: 420, y: 130 }; let k = run.from?.data.k || 0, tot = run.from?.data.tot || 0, v = null, L = null, i = 0, stage = '', t = 0, sum = 0, n = 0, trace = [], lost = 0, sheet = run.data.album = run.from?.data.sheet?.slice() || [], tick = 0, smoke = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, at = (j) => { const q = L[(j + L.length) % L.length]; return { x: C.x + q[0], y: C.y, z: C.z + q[1] }; };
  const begin = () => {
    const F = FIGURAS[k]; L = F.pts(); i = 0; sum = 0; n = 0; trace = []; lost = 0; smoke = 0; go('espera');
    M._fadeTo(() => { daylight(G, 7, 18.3, 15); if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } const a = at(0), b = at(2), h = Math.atan2(b.x - a.x, b.z - a.z); v = M._spawnVeh('acrobata', a.x - Math.sin(h) * 190, a.z - Math.cos(h) * 190, h, { y: C.y, heading: h, livery: k % 2 }); if (v) { A.launch(v, { speed: 50 }); M._board(v); } }, { title: F.n.toUpperCase(), sub: `Dibujo ${k + 1} de 3 · con el humo encendido y sin salirte de la línea`, hold: 1.4, then: () => { go('vuela'); if (k) M._checkpoint(F.n, { k, tot, sheet: sheet.slice() }); M._say([['Prat', F.say]]); G.hud?.help?.(`[${M._k('humo')}] enciende el humo. Sigue los {anillos} a ${C.y} m`, 7000); } });
  };
  // the drawing as Prat sees it from the ground: the model in dots, what came out in ink
  const paint = (F, score) => { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 220; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 220), S = 0.27, X = (q) => 150 + q[0] * S, Y = (q) => 110 + q[1] * S; g.addColorStop(0, '#5aa9dc'); g.addColorStop(1, '#cfe7ef'); c.fillStyle = g; c.fillRect(0, 0, 300, 220); c.setLineDash([3, 6]); c.strokeStyle = '#ffffffaa'; c.lineWidth = 2; c.beginPath(); F.pts().forEach((q, j) => (j ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q)))); c.closePath(); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round'; for (const [w, col] of [[11, 'rgba(255,79,154,.35)'], [5, '#ff4f9a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); let on = false; for (const q of trace) { if (!q) { on = false; continue; } if (on) c.lineTo(X(q), Y(q)); else c.moveTo(X(q), Y(q)); on = true; } c.stroke(); } return { cv, caption: `${F.n} · ${score}/100` }; };
  return {
    intro: M.extraBest.tinta ? null : [['Prat', 'De joven escribía en el cielo el nombre de mi novia. Encarnación. Tres depósitos.'], ['Gael', '¿Y se casaron?'], ['Prat', 'Se casó con un tal Luis. Hoy, tres dibujos sobre la bahía. Yo los miro desde aquí.']],
    places: true,
    start() { begin(); },
    update(dt) {
      t += dt; if (stage === 'espera' || !stage) return; const F = FIGURAS[k]; if (!M._vehOk(v)) { M._failStory('El dibujo ha salido movido. Y la Libélula, también'); return; }
      if (stage === 'vuela') {
        if (!M._playerIn(v)) { M._failStory('Has soltado el lápiz en pleno dibujo'); return; } const p = v.position, a = v.air, step = 6; let q = at(i), q2 = at(i + step);
        // next point of the line: move on when it is behind him
        let best = i, bd = 1e9; for (let j = i; j <= Math.min(L.length, i + 5); j++) { const o = at(j), d = hyp(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = j; } } const e = hyp(bd, (v.y - C.y) * 0.8), began = i > 0 || bd < 40; if (best > i && bd < 95) { i = best; }
        if (began) { if ((tick += dt) > 0.12) { tick = 0; trace.push(a.smoke ? [p.x - C.x, p.z - C.z] : null); const s = a.smoke ? clamp(1 - Math.max(0, e - 7) / 48, 0, 1) : 0; sum += s; n++; } smoke = a.smoke ? 0 : smoke + dt; }
        const nx = Math.min(L.length, i + step), o = at(nx), o2 = at(nx + step), o3 = at(nx + 1); M._ring(0, { ...o, h: Math.atan2(o3.x - at(nx - 1).x, o3.z - at(nx - 1).z) }, { r: 13, color: a.smoke ? '#ff4f9a' : '#2de2e6' }); M._ring(1, nx + step <= L.length ? { ...o2, h: Math.atan2(at(nx + step + 1).x - at(nx + step - 1).x, at(nx + step + 1).z - at(nx + step - 1).z) } : null, { r: 13, color: '#ffffff', fill: false }); M.target = o; void q; void q2;
        lost = bd > 150 || Math.abs(v.y - C.y) > 90 ? lost + dt : 0; if (lost > 7) { M._failStory('Te has salido del papel. Y casi del país'); return; }
        const sc = n ? Math.round(sum / n * 100) : 100; M.objective = !a.smoke && !a.onGround ? `Enciende el {humo} con ${M._k('humo')}` : `{${F.n}} ${Math.round(Math.min(1, i / L.length) * 100)} % · Trazo ${sc}/100` + (Math.abs(v.y - C.y) > 14 ? ` · ${v.y > C.y ? 'baja' : 'sube'} ${Math.round(Math.abs(v.y - C.y))} m` : '');
        if (i >= L.length - 1) {
          const score = n ? Math.round(sum / n * 100) : 0; tot += score; sheet[k] = paint(F, score); K.card(sheet[k].cv, sheet[k].caption, 4200); G.audio?.play?.('checkpoint'); M._hideRings(); go('mira');
          M._say([['Prat', score > 80 ? ['Eso es un sol. Me he quitado la gorra.', 'Infinito perfecto. Se me ha hecho corto.', 'La medusa. A Doña Olvido le va a gustar y no lo va a decir.'][k] : score > 45 ? 'Se reconoce. Con cariño y guiñando el ojo que me queda.' : ['Bonita patata.', 'Eso es un tres con hipo.', 'Parece un huevo en una pelea.'][k]]]);
        }
      } else if (stage === 'mira') {
        M.objective = `Total: {${tot}} de ${(k + 1) * 100}`; M.target = null; if (t < 4.6) return; if (++k < 3) { begin(); return; }
        const b = M.extraBest.tinta || 0, rec = tot > b; if (tot < 120) { k = 2; M._failStory(`${tot} puntos de 300. La bahía ha pedido una goma de borrar`); return; } if (rec) M.extraBest.tinta = tot; go('fin'); K.sheet(sheet); M._later2(7, () => K.sheet(null)); const S = sheet; M._passStory(b ? 300 + (rec ? 250 : 0) : run.def.reward, [['Prat', tot > 240 ? 'Los cuelgo en el aeroclub. Al lado de Encarnación, que salió movida.' : 'Arte moderno. En el museo cobran por cosas peores.']], `Tinta en el cielo · ${tot} de 300 puntos${rec && b ? ' · Récord' : ''}`); K.sheet(S);
      }
    },
    cleanup() { if (v && !v.removed) v.air.smoke = false; K.clear(); },
  };
}

// ================================================================================================ the module
export class Story2 {
  constructor(G) { this.G = G; this._t = 0; this.lessons = LESSONS; this.roofs = ROOFS; }
  init() {
    const G = this.G, M = G.missions, I = G.interiors, C = G.club, W = G.world;
    if (!M?.addStory || !I || !C || !W?.doorById?.('club')) return;
    this.ear = new Oido(G); this.kit = new Kit(G, M); this.fire = new Fuego(G);
    G.events.on('ready', () => { try { this.kit.warm(); } catch (e) { console.warn('[story2 warm]', e); } });
    // shots fired by Gael, for the missions that forbid them
    G.events.on('shot', (e) => { if (M.run && (e?.shooter === 'player' || e?.shooter === G.player)) M.run.data.shots = (M.run.data.shots || 0) + 1; });
    // ---- people who give work
    const pd = C.at(-17.3, 10.9, 0, 0, { via: 'clubBack' }), pe = C.at(-19.1, 9.9); pd.ped = { x: pe.x, z: pe.z };
    M.addGiver('perla', pd, { name: 'Doña Olvido', speaker: 'Olvido', idle: 'armsCrossed', look: () => look(G, 'perla') });
    const bd = I.spot('aeroclub', 1.7, 7.6, 0), be = I.spot('aeroclub', 3.4, 7.5, 0); bd.ped = { x: be.x, z: be.z };
    M.addGiver('baldo', bd, { name: 'Comandante Prat', speaker: 'Prat', look: () => look(G, 'baldo') });
    const vd = W.doorById('valcarcel');
    M.addGiver('chispa', { x: vd.ox + Math.sin(vd.heading) * 5, z: vd.oz + Math.cos(vd.heading) * 5, heading: vd.heading }, { name: 'Sami', speaker: 'Sami', idle: 'phone', look: () => look(G, 'chispa') });
    M.addGiver('valcarcel', { x: vd.ox + Math.sin(vd.heading) * 4 + Math.cos(vd.heading) * 7, z: vd.oz + Math.cos(vd.heading) * 4 - Math.sin(vd.heading) * 7, heading: vd.heading }, { name: 'Víctor Aldana', speaker: 'Víctor', idle: 'phone', look: () => look(G, 'valcarcel') });
    const qz = M._findSpot(-72, -88, (x, z) => W.isSidewalk(x, z) && M._free(x, z, 1.6), 24);
    M.addGiver('quiroga', { x: qz.x, z: qz.z, heading: -HP }, { name: 'la comisaria Arce', speaker: 'Arce', idle: 'text', look: () => look(G, 'quiroga') });
    this.bancoDoor = portal(G, 'sala_banco', 'valcarcel', 'Sala de potencia'); I.registerKind('sala_banco', bancoRoom(G));
    // ---- jobs: the place of each one in the campaign is in missions.js
    M.addStory({ id: 'altavoz', title: 'De oído', giver: 'tito', reward: 4500, needCar: true }, altavoz); if (M.impls) M.impls.altavoz = altavoz;
    M.addStory({ id: 'medusa', title: 'La luz del fondo', giver: 'perla', reward: 3500 }, medusa);
    M.addStory({ id: 'puerta', title: 'Noche en la puerta', giver: 'perla', reward: 4000 }, puerta);
    M.addStory({ id: 'ruedas', title: 'Casa con ruedas', giver: 'marisol', reward: 4000 }, ruedas);
    M.addStory({ id: 'alas', title: 'Alas prestadas', giver: 'baldo', reward: 4500, places: true }, alas);
    M.addStory({ id: 'sobrevuelo', title: 'Fotos desde arriba', giver: 'marisol', reward: 6000, places: true }, sobrevuelo);
    M.addStory({ id: 'tejados', title: 'Azotea con vistas', giver: 'chispa', reward: 5500 }, tejados);
    M.addStory({ id: 'banco', title: 'Banco de potencia', giver: 'valcarcel', reward: 7000 }, banco);
    M.addStory({ id: 'quiroga', title: 'La silla de Cobos', giver: 'quiroga', reward: 6500 }, quiroga);
    M.addStory({ id: 'pista', title: 'Salida internacional', giver: 'marisol', reward: 9000, needCar: true }, pista);
    // ---- extras
    M.addExtra({ id: 'vuelo_anillos', title: 'Escuela de vuelo', giver: 'baldo', reward: 0, repeat: true, foot: true, places: true, spot: I.spot('aeroclub', -4.4, 2.0, PI), label: 'Escuela de vuelo' }, vuelo);
    const hp = W.places?.heliport || { x: 296, z: 742 };
    M.addExtra({ id: 'aterrizaje', title: 'Donde caiga', reward: 1500, repeat: true, foot: true, places: true, spot: { x: hp.x + 6, z: hp.z - 1.5 }, label: 'Donde caiga: siete azoteas' }, aterrizaje);
    M.addExtra({ id: 'ronda', title: 'Baile de la Medusa', reward: 1200, repeat: true, foot: true, places: true, spot: C.at(-7.9, 9.6, 0.6, HP), label: 'Baile de la Medusa', confirm: 'retar a los bailarines de la casa', when: () => C.open && !(C.inside && C.show) }, ronda);
    M.addExtra({ id: 'carga', title: 'Correo nocturno', giver: 'baldo', reward: 7500, repeat: true, foot: true, places: true, spot: I.spot('aeroclub', -2.2, 7.4, 0), label: 'Correo nocturno' }, carga);
    const free = (x, z, r = 30) => M._findSpot(x, z, (a, b) => M._free(a, b, 1.6) && !W.isRoad(a, b) && !W.isWater(a, b), r), rent = W.doorById('heliport');
    M.addExtra({ id: 'paracaidas', title: 'Puntería', reward: 1800, repeat: true, foot: true, places: true, spot: free(-190, 896), label: 'Puntería: saltos en paracaídas' }, paracaidas);
    M.addExtra({ id: 'taxi_aereo', title: 'Aerotaxi Palmera', reward: 600, repeat: true, foot: true, places: true, spot: free((rent?.ox ?? 296) - 9, (rent?.oz ?? 744) - 1), label: 'Aerotaxi Palmera' }, taxi_aereo);
    M.addExtra({ id: 'mudanza', title: 'Mudanza exprés', reward: 700, repeat: true, foot: true, places: true, spot: free(-404, -166), label: 'Mudanza exprés' }, mudanza);
    M.addExtra({ id: 'rescate', title: 'Socorro en el agua', reward: 2000, repeat: true, foot: true, places: true, spot: free(446, 400), label: 'Socorro en el agua' }, rescate);
    M.addExtra({ id: 'acrobacia', title: 'Tinta en el cielo', reward: 2200, repeat: true, foot: true, places: true, spot: free(-140, 896), label: 'Tinta en el cielo: humo de colores' }, acrobacia);
    for (const d of M.extras) if (d.trigger?.space) { const o = d.trigger.obj.userData; o.h = 1.8; o.beam.scale.y = 1.8; }
  }
  update(dt) {
    this.fire?.update(dt); if ((this._t -= dt) > 0) return; this._t = 0.4;
    // Olvido is in one place at a time: while she waits in her dressing room, the one of the office is away (but she still sings)
    const M = this.G.missions, C = this.G.club; if (!C?.inside || !M) return;
    const there = !!M.contacts.perla?.ped && !M.contacts.perla.ped.removed, on = !there || C.show?.id === 'perla';
    if (C._perlaOn !== on) C.setPerla(on);
  }
}
