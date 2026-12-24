// SOL ROJO — Puerto Palmera. G.story2: Act 2 ("El precio del sol") and the optional jobs. Contract and synopses: DESIGN-V2.md, 10.
// Holds no engine code: it registers missions with G.missions, which runs, pays, fails, retries and saves them. The toolbox they
// use (checkpoints, fades, scenes, questions, air rings, runners) is documented in missions.js, "toolbox for the missions".
//
// A mission is a function (M, run) -> { intro, start, update(dt), cleanup }:
//   start()    looks at run.from (null, or the checkpoint { name, data } a retry goes on from) and puts Telmo in his place
//   update()   reads `stage`; every stage writes M.objective and calls M._goal(place) for the marker and the radar
//   cleanup()  undoes what the toolbox does not know: club.reset(), unlocked doors, venues. It runs on success, failure and abort
// Story order is a save format: append only. Never register anything after init().
import * as THREE from 'three';
import { AIRPORT } from './layout.js';
import { clamp, lerp, damp, wrapAngle, formatMoney, TAU } from './util.js';

const hyp = Math.hypot, PI = Math.PI, HP = Math.PI / 2;
const TEAL = '#14b8a6';
const pick = (a) => a[(Math.random() * a.length) | 0];

// ------------------------------------------------------------------------------------------------ cast
const LOOKS = {
  baldo: (N) => N.makeLook('elder', { female: false, scale: 1.0, gT: 1.08, gH: 1.06, skin: '#d2a07a', hair: '#efeae0', hairStyle: 'Q', beard: false, faceId: 'mStache', shirt: '#7a4a2c', sleeve: true, longSleeve: true, print: 'open', acc: '#f4efe2', pants: '#c2a878', shorts: false, dress: false, shoe: '#3b2416', hat: 'cap', hatCol: '#c8553d', glasses: false, bag: false }),
  chispa: (N) => N.makeLook('casual', { female: true, scale: 0.94, gT: 0.88, gH: 1.0, skin: '#c98e62', hair: '#ff6a3d', hairStyle: 'C', faceId: 'fSmile', shirt: '#ffd23f', sleeve: true, longSleeve: false, print: 'plain', pants: '#2b3550', shorts: false, dress: false, shoe: '#f2f2f2', hat: null, glasses: false, bag: false }),
  sabotaje: (N) => N.makeLook('worker', { female: false, scale: 0.97, gT: 0.94, gH: 0.98, skin: '#e0b48c', hair: '#2e1c12', hairStyle: 'S', shirt: '#f2c230', print: 'hivis', pants: '#3d3a35', shoe: '#5a3a22', hat: 'hardhat', hatCol: '#ffffff', glasses: true, bag: false, faceId: 'mTired' }),
  ramos: (N) => N.makeLook('business', { female: false, scale: 1.04, gT: 1.1, gH: 1.0, skin: '#d6a77a', hair: '#5a5550', shirt: '#c9b79c', longSleeve: true, print: 'suit', pants: '#5b4a35', shoe: '#3b2416', hat: 'sunhat', hatCol: '#4a3b2a', glasses: true, bag: false, dress: false, beard: true }),
  valcarcel: (N) => N.makeLook('business', { female: false, scale: 1.05, gT: 0.98, gH: 0.98, skin: '#e8bb9b', hair: '#d9d5cf', hairStyle: 'S', shirt: '#f7f3e8', pants: '#f7f3e8', print: 'suit', acc: '#c9a24b', longSleeve: true, shoe: '#b08d63', hat: null, glasses: true, bag: false, dress: false, beard: false }),
  quiroga: (N) => N.makeLook('business', { female: true, scale: 1.0, gT: 0.94, gH: 1.0, skin: '#a86e4b', hair: '#16110d', hairStyle: 'B', shirt: '#27406e', pants: '#1b2233', print: 'suit', acc: '#ffd23f', longSleeve: true, shoe: '#1c1c1c', hat: null, glasses: false, bag: false, dress: false }),
};
const look = (G, id) => { let L; try { L = LOOKS[id](G.npcs); } catch (e) { /* default look */ } return L; };
/** Rows of lines with a pause between two uses of the same list (radio chatter). */
class Chatter {
  constructor(M, gap = 10) { this.M = M; this.gap = gap; this.t = 0; this.used = new Map(); }
  tick(dt) { this.t -= dt; }
  say(key, who, lines, gap = this.gap) {
    if (this.t > 0) return false;
    const i = this.used.get(key) || 0; if (i >= lines.length) return false;
    this.used.set(key, i + 1); this.t = gap; this.M._say([[who, lines[i]]]); return true;
  }
}

// ================================================================================================ 1 · La luz del fondo
const SAB_PATH = [ // from the artists' door across the block and round its courts
  { x: 339, z: 651 }, { x: 329, z: 648 }, { x: 311, z: 650 }, { x: 310, z: 668, line: 0 }, { x: 306, z: 678.5 }, { x: 281, z: 678.5 }, { x: 254, z: 678.5 }, { x: 247.5, z: 670, pause: 1.3, line: 1 },
  { x: 247.5, z: 634 }, { x: 247.5, z: 601 }, { x: 262, z: 591.5 }, { x: 296, z: 591.5, pause: 1.6, line: 2 }, { x: 311, z: 602 }, { x: 330, z: 602.5 }, { x: 345, z: 602.5 }, { x: 371, z: 603, pause: 2.4, line: 3 }, { x: 371, z: 634 }, { x: 371, z: 648, pause: 99, line: 4 },
];
const SAB_CRIES = ['¡No corras, que yo voy pagado por horas!', '¡Flato! ¡Tengo flato! ¡Es una lesión laboral!', '¡Que conste que yo voté por el sabotaje a distancia!', '¡Tiempo muerto! ¡El casco pesa!', '¡Me rindo! ¡Me rindo! ¡Pero siéntame, por favor!'];
const LEVERS = [['pecera', 'PECERA'], ['nevera', 'NEVERA (¡NO!)'], ['focos', 'FOCOS'], ['barra', 'BARRA']];
const LEVER_ORDER = ['pecera', 'barra', 'focos'];

function medusa(M, run) {
  const G = M.G, C = G.club, N = G.npcs, talk = new Chatter(M, 9);
  const fuse = C.spot('fuse', { via: 'clubBack' }), pit = C.spot('floorRight', { via: 'clubBack' }), alley = { x: 347, z: 653.6, y: 0, heading: PI };
  let stage = '', t = 0, sab = null, path = null, ci = 0, step = 0, seen = false, lost = 0;
  const cable = C.cable.map(([x, z]) => C.at(x, z, 0));
  const dark = () => { C.stopShow(); C.setLights('out'); C.setFuse(false); C.setCable(true); C.music(false); };
  const clock = (sec) => M._timerStart(sec, 'EL PÚBLICO SE VA', () => M._failStory('El público se ha ido a casa. Y se ha llevado los vasos'));
  const go = (s) => { stage = run.stage = s; t = 0; };
  const hunt = () => {
    M._drop(sab); sab = M._spawnPed(SAB_PATH[0].x, SAB_PATH[0].z, { arch: 'worker', look: look(G, 'sabotaje'), health: 260, heading: -HP, idle: 'stand' });
    if (!sab) { M._failStory('El saboteador se ha evaporado'); return; }
    sab.arrowY = 2.7;
    path = M._runPath(sab, SAB_PATH.slice(1), { speed: (d, i) => (d < 5 ? (i < 5 ? 7.9 : 7.2) : d < 12 ? 6.5 : d < 24 ? 5.4 : 4.3), onPoint: (i, q) => { if (q.line !== undefined) M._say([['Saboteador', SAB_CRIES[q.line], 2400]]); } });
    go('caza'); M._checkpoint('La caza', { left: Math.max(150, M.timer?.left || 0) });
    if (!M.timer) clock(run.from?.data.left || 200);
    G.hud?.help?.(`Mantén [${M._k('sprint')}] para esprintar: es más rápido que él`, 5000);
  };
  const levers = () => M._ask({
    who: 'Cuadro de luces', text: step ? `Van ${step} de 3. ¿Y ahora qué subes?` : '¿Qué palanca subes primero?', options: LEVERS.map(([id, label]) => ({ id, label })),
    note: '<h4>Perla, al teléfono</h4><p>«Primero los peces, que se me deprimen.</p><p>Luego la barra, que me deprimo yo.</p><p>Al final, los focos.</p><p>Y la nevera <b>ni rozarla</b>.»</p>',
    onPick: (id) => {
      if (id === LEVER_ORDER[step]) {
        step++; G.audio?.play?.('clunk', { volume: 1 }); G.cameraRig?.shake?.(0.12, 0.15);
        if (step < 3) { M._later2(0.25, () => { if (run === M.run && stage === 'cuadro') levers(); }); return; }
        win(); return;
      }
      if (M.timer) M.timer.left = Math.max(12, M.timer.left - 15);
      step = 0; G.audio?.play?.('fail', { volume: 0.4 }); G.combat?.flashLight?.(G.player.position, 0x9fd8ff, 14, 0.2);
      M._say([id === 'nevera' ? pick([['Perla', '¡LA NEVERA NO! Ahí duerme el pulpo del número tres.'], ['Perla', 'He dicho ni rozarla. La has rozado con las dos manos.']]) : ['Perla', 'Ese no era el orden, cariño. Has saltado los plomos de media calle. Otra vez.']]);
      M._later2(1.4, () => { if (run === M.run && stage === 'cuadro') levers(); });
    },
  });
  const win = () => {
    M._timerStop(); C.setFuse(true); C.setCable(false); C.setLights(null); C.music(true); go('fin');
    G.audio?.play?.('cheer', { volume: 1 }); G.audio?.play?.('applause', { volume: 0.8 });
    M._passStory(run.def.reward, [
      ['Perla', '¿Oyes eso? Trescientas personas contentas y ninguna sabe por qué. Eso es el espectáculo.'],
      ['Telmo', 'Eso, y un topógrafo de Valcárcel que quería tu club a oscuras.'],
      ['Perla', 'Valcárcel. Lleva un año queriendo comprarme el suelo con el techo puesto. Trae tu dinero: aquí entra sucio y sale cantando.'],
    ], `La luz del fondo · +${formatMoney(run.def.reward)}`);
    M._later2(9, () => { if (!M.run && C.inside && !C.show) C.startShow('perla', { now: true }); });
  };
  return {
    intro: [
      ['Perla', 'Así que tú eres el de la camisa. Marisol dice que traes un problema de veinticinco mil dólares.'],
      ['Telmo', 'Huele a banco. Me han dicho que aquí se le quita el olor.'],
      ['Perla', 'Mi caja registradora ha visto cosas peores. Billetes con arena, billetes con bigote. Los tuyos pasarán por entradas.'],
      ['Telmo', '¿Y a cambio?'],
      ['Perla', 'Esta noche estreno. Quédate a verlo, aplaude cuando aplaudan y, si algo se tuerce, corre tú, que yo llevo tacones.'],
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
        M.objective = 'Baja a la {pista de baile}: el estreno está a punto de empezar';
        if (M._goal(pit, { r: 2.4 })) { C.startShow('marea', { now: true }); M._hideCps(); go('estreno'); M._sayNow([['Megafonía', 'Señoras, señores y náufragos: ¡Marea alta!', 2600]]); }
      } else if (stage === 'estreno') {
        M.objective = 'Disfruta del estreno'; M.target = null;
        if (t > 4 && !seen) { seen = true; M._say([['Telmo', 'Pues es bonito. Y no huele a merluza. Dos de dos.', 2800]]); }
        if (t > 11 || !C.inside) {
          dark(); G.cameraRig?.shake?.(0.25, 0.4); G.audio?.play?.('shout', { volume: 0.8 }); G.audio?.play?.('glass', { volume: 0.6 });
          clock(250); go('caja'); M._checkpoint('El apagón');
          M._sayNow([['Perla', 'Telmo, cariño. Esto no estaba en el ensayo.'], ['Telmo', '¿La oscuridad?'], ['Perla', 'La oscuridad la cobro aparte. El cuarto de luces, al fondo de los camerinos. ¡Corre!']]);
        }
      } else if (stage === 'caja') {
        M.objective = 'Mira el {cuadro de luces}, al fondo de los camerinos';
        if (M._goal(fuse, { r: 1.5 })) {
          M._hideCps(); G.audio?.play?.('empty'); go('cable'); ci = 1;
          M._sayNow([['Telmo', 'Falta el fusible gordo. Y este cable no es de la casa: todavía está caliente.'], ['Perla', 'Pues síguelo. El que esté al otro lado me debe un estreno.']]);
        }
      } else if (stage === 'cable') {
        M.objective = 'Sigue el {cable que brilla} por los camerinos';
        const q = cable[Math.min(ci, cable.length - 1)];
        if (C.inside && !sab) { sab = C.spawn([-18.2, 26.3, PI, 0], { arch: 'worker', look: look(G, 'sabotaje'), idle: 'browse', health: 260 }); if (sab) { run.peds.push(sab); sab.persistent = true; } }
        M._goal(q, { r: 1.2, disc: false });
        if (C.inside && hyp(pp.x - q.x, pp.z - q.z) < 2 && ci < cable.length - 1) ci++;
        const L = C.inside && C.local(pp);
        if (L && L.x < -14.2 && L.z > 17.2) {
          go('camerino'); M._sayNow([['Nerea', 'Oye, ¿ese electricista es tuyo? Lleva diez minutos arreglando un zapato.', 3200]]);
        }
      } else if (stage === 'camerino') {
        M.objective = 'Uno de los del camerino {no es artista}. Acércate a él';
        M.target = sab?.position || null;
        if (!C.inside || !sab || sab.removed || !sab.alive) { M._drop(sab); go('fuera'); return; }
        if (hyp(pp.x - sab.position.x, pp.z - sab.position.z) < 3.1 || sab.health < 260) {
          M._sayNow([['Saboteador', '¡Yo solo venía a leer el contador! ¡Y ya está leído!', 2600]]);
          M._runPath(sab, [C.spot('dressingDoor'), C.at(-17, 15.4), C.spot('backDoor')].map((s) => ({ x: s.x, z: s.z, r: 1.2 })), { speed: 7.4, onEnd: () => { G.audio?.play?.('door', { volume: 1 }); M._drop(sab); } });
          go('fuera');
        }
      } else if (stage === 'fuera') {
        M.objective = '¡Se escapa con el fusible! Sal por la {puerta de artistas}';
        const d = G.world.doorById('clubBack'); M.target = { x: d.x, z: d.z };
        if (t > 7 && sab && !sab.removed) M._drop(sab);
        if (!G.world.space && !G.interiors.busy) hunt();
      } else if (stage === 'caza') {
        if (!sab || sab.removed) { M._failStory('El saboteador se ha escapado con el fusible'); return; }
        const d = hyp(pp.x - sab.position.x, pp.z - sab.position.z);
        M.objective = 'Atrapa al {saboteador} antes de que se escape'; M.target = sab.position; M._goldTarget = sab;
        if (!sab.alive) { M._failStory('El saboteador ya no puede contarte nada'); return; }
        lost = d > 70 || G.world.space ? lost + dt : 0;
        if (lost > 3) { M._failStory('El saboteador se ha escapado con el fusible'); return; }
        if (d > 34) talk.say('lejos', 'Telmo', ['Veinte meses en un barco. Allí lo más largo que corrí fue a cenar.', '¡Vuelve! ¡Solo quiero hablar! ¡Con gritos!'], 12);
        const caught = !P.vehicle && (d < 1.55 || sab.bodyOn || sab.health < 235 || path.i >= SAB_PATH.length - 2 && path.done && d < 6);
        if (caught) {
          path.stop(); M._goldTarget = null; go('charla'); M._timerHold = M.timer?.left || 90; const left = M._timerHold; M._timerStop();
          const face = () => { M._pose(sab, 'handsUp', pp); };
          M._later2(sab.bodyOn ? 1.6 : 0.25, () => {
            if (run !== M.run || !sab.alive) return; face();
            M._scene([
              ['Saboteador', '¡Vale, vale! ¡Toma el fusible! ¡Y el flato, si lo quieres, también!'],
              ['Telmo', '¿Quién paga por dejar un club a oscuras el día del estreno?'],
              ['Saboteador', 'No sé cómo se llama. Un señor con planos. Yo solo tengo un número.'],
              ['Telmo', 'Tu agenda tiene un contacto. Uno. "Topógrafo Valcárcel. No llamar desde el bar".'],
              ['Saboteador', 'Es que siempre estoy en el bar.'],
            ], () => {
              N._calm?.(sab); M._runPath(sab, [{ x: sab.position.x + 30, z: sab.position.z }], { speed: 3 }); clock(Math.max(75, left)); go('vuelta');
              G.audio?.play?.('pickup'); G.hud?.notify?.('Tienes el {fusible}', 2400); M._checkpoint('El fusible', { left: Math.max(100, left) });
            }, { Saboteador: sab });
          });
        }
      } else if (stage === 'charla') {
        M.objective = ''; M.target = null;
        if (!sab?.alive) M._failStory('El saboteador ya no puede contarte nada');
      } else if (stage === 'vuelta') {
        M.objective = 'Devuelve el {fusible} al cuadro de luces';
        if (sab && !sab.removed && hyp(pp.x - sab.position.x, pp.z - sab.position.z) > 45) M._drop(sab);
        if (t > 9) talk.say('prisa', 'Perla', ['Están pidiendo que cante a capela. Yo a capela solo canto en la ducha.', 'Un señor de la mesa seis ha encendido un mechero. Romántico, pero tengo cortinas.', 'He contado un chiste. Se han ido cuatro.'], 17);
        if (M._goal(fuse, { r: 1.5 })) { M._hideCps(); M.objective = 'Sube las {palancas} en el orden de Perla'; C.setFuse(true); G.audio?.play?.('clunk', { volume: 0.8 }); go('cuadro'); step = 0; levers(); }
      } else if (stage === 'cuadro' && !M.choice && t > 3 && !C.inside) { C.setFuse(false); go('vuelta'); }
    },
    cleanup() { if (sab && !sab.removed) sab.controller = null; C.reset(); },
  };
}

// ================================================================================================ 2 · Noche en la puerta
// Every guest: name, what he says, arch + look (what the rule reads), ok, and what he answers when he is let in / turned away.
const DOOR = [
  {
    say: [['Perla', 'Mis dos porteros tienen anginas. De la misma persona, sospecho. Esta noche la puerta eres tú.', 4200], ['Perla', 'Regla de la casa: ni gorras ni pantalón corto. Mira la ropa, no la cara. La cara la mira la madre.', 4600]],
    note: '<h4>NORMAS DE LA CASA</h4><p>✗ Ni <b>gorras</b></p><p>✗ Ni <b>pantalón corto</b></p><p>✓ Los sombreros con historia, sí</p>', time: 14,
    guests: [
      { n: 'Señorita con lentejuelas', l: 'Hola. Vengo a que la medusa me vea a mí.', ok: 1, arch: 'party', look: { female: true, dress: true, dressCol: '#ff3d8b', sequin: 0.9, hat: null, shorts: false, hairStyle: 'W', glasses: false }, y: 'Gracias, cielo. Aparta, que brillo.', x: '¿A mí? ¡Llevo cuatro kilos de lentejuelas!' },
      { n: 'Chaval con gorra', l: 'Tranqui, soy amigo del DJ. Del primo del DJ. Escucho música.', ok: 0, arch: 'casual', look: { female: false, hat: 'cap', hatCol: '#e63946', shorts: false, pants: '#25262b', shirt: '#f4f4f4', dress: false, hairStyle: 'S' }, y: '¡Qué fuerte, ha colado!', x: '¡Es una gorra de vestir!' },
      { n: 'Don Eusebio', l: 'Joven, yo ya bailaba aquí cuando esto era un almacén. Bailaba con la sal.', ok: 1, arch: 'elder', look: { female: false, hat: 'sunhat', hatCol: '#e6d3a3', shorts: false, dress: false, shirt: '#f8f4e3', pants: '#8a8478', longSleeve: true }, y: 'Buen criterio, joven. El sombrero le da las gracias.', x: '¡Este sombrero ha enterrado a tres porteros!' },
      { n: 'Turista', l: 'Hello! ¿Dónde está el buffet?', ok: 0, arch: 'tourist', look: { female: false, hat: null, shorts: true, pants: '#c2a878', shirt: '#ff7b54', print: 'hawaii', glasses: true, dress: false }, y: 'Wow! ¡Qué oscuro el buffet!', x: 'But... ¡tengo pulsera de todo incluido!' },
    ],
  },
  {
    say: [['Perla', 'Ahora entran los de la lista. Compara el nombre con la ropa, que en esta ciudad se roban hasta los apellidos.', 4600]],
    note: '<h4>LA LISTA</h4><p><b>Nuria Bastos</b>: vestido verde</p><p><b>Ginés Lopera</b>: camisa amarilla y gafas de sol</p><p><b>Olga Martí</b>: traje rojo</p><p><s>Primos de alguien</s></p>', time: 13,
    guests: [
      { n: 'Dice ser Ginés Lopera', l: 'Lopera. Ginés. Con ge de "gente importante".', ok: 0, arch: 'casual', look: { female: false, shirt: '#ffffff', print: 'plain', glasses: false, hat: null, shorts: false, dress: false, pants: '#2f4a7a' }, y: '¿En serio? Digo... por supuesto.', x: 'Vale, soy Paco. Pero Ginés me debe una entrada.' },
      { n: 'Dice ser Nuria Bastos', l: 'Bastos, Nuria. Lo tengo ensayado: Bastos, Nuria.', ok: 1, arch: 'party', look: { female: true, dress: true, dressCol: '#12b368', sequin: 0, hat: null, shorts: false, hairStyle: 'L', glasses: false }, y: 'Es que soy yo de verdad. ¡Qué nervios!', x: '¡Pero si soy yo! ¡Tengo el carné y a mi madre de testigo!' },
      { n: 'Primo de Ginés', l: 'Ginés viene ahora. Yo voy cogiendo sitio, que somos primos por parte de moto.', ok: 0, arch: 'casual', look: { female: false, shirt: '#ffd166', print: 'plain', glasses: false, hat: null, shorts: false, dress: false, pants: '#3e5f99', hairStyle: 'C' }, y: '¡Primo! ¡Ha colado!', x: 'En las bodas me dejan entrar siempre.' },
      { n: 'Dice ser Olga Martí', l: 'Martí. Y si pregunta otra vez, Martí con abogado.', ok: 1, arch: 'business', look: { female: true, shirt: '#c8203f', pants: '#c8203f', print: 'suit', longSleeve: true, dress: false, glasses: false, hat: null, hairStyle: 'B', bag: false }, y: 'Rápido y sin tocar. Le contrataría.', x: 'Mañana compro la acera y le echo yo a usted.' },
    ],
  },
  {
    say: [['Perla', 'Me dicen que Los Tiburones quieren colarse de paisano. Nada de color turquesa. Ni una cinta, ni un calcetín.', 4600], ['Perla', 'Ah, y si ves a Ramos, no lo has visto. Pero por fuera.', 3000]],
    note: '<h4>ÚLTIMA HORA</h4><p>✗ Nada <b style="color:#0b8f82">turquesa</b></p><p>✗ El inspector <b>Ramos</b>, ni gratis ni pagando</p><p>✓ Los demás, adentro</p>', time: 11,
    guests: [
      { n: 'Hombre de negocios', l: 'Vengo a invertir. En la barra.', ok: 1, arch: 'business', look: { female: false, shirt: '#22252c', pants: '#22252c', print: 'suit', acc: '#c9a13b', longSleeve: true, hat: null, glasses: false, bag: false, dress: false }, y: 'Un placer. La primera ronda la amortizo yo.', x: 'Me voy. Y conmigo, mis dividendos.' },
      { n: 'Contable muy serio', l: 'Buenas. Soy contable. Cuento cosas. Sin dientes de tiburón ni nada.', ok: 0, arch: 'business', look: { female: false, shirt: '#f4f4f4', pants: '#2f3440', print: 'shirt', acc: TEAL, longSleeve: true, bandana: true, bandCol: TEAL, hat: null, glasses: true, bag: false, dress: false, hairStyle: 'S' }, y: 'Je. Digo: qué local tan rentable.', x: '¡La cinta es de mi abuela! ¡También era del gremio!' },
      { n: 'Paco Normal', l: 'Buenas noches. Me llamo Paco... Normal. Vengo a no investigar nada.', ok: 0, arch: 'business', look: 'ramos', y: 'Ja. Ascenso.', x: 'Esto constará en mi diario, Varela. Digo: portero desconocido.' },
      { n: 'Doña Remedios', l: 'Hijo, limpio aquí por las mañanas. Hoy quiero ver quién lo ensucia.', ok: 1, arch: 'elder', look: { female: true, dress: true, dressCol: '#8a5fb0', hat: null, glasses: false, bag: true, hairStyle: 'B', shorts: false }, y: 'Dios te lo pague. Y si no, Perla.', x: '¿A mí? ¡Si tengo yo la llave!' },
    ],
  },
];
const GONE = ['¡Vale, vale! ¡Que mañana tengo dentista!', '¡La cara no! ¡Que vivo de ella!', '¡Me voy porque quiero!'];

function puerta(M, run) {
  const G = M.G, C = G.club, N = G.npcs, D = C.outside;
  const post = { x: 364.3, z: 676.2, y: 0, heading: HP }, stop = { x: 367.5, z: 678 }, wall = { x: 363.1, z: 687.5 };
  let stage = '', t = 0, round = 0, list = [], line = [], strikes = 0, cur = null, gang = [], sprayer = null, paint = 0, gone = 0, spray = 0, perla = null, right = 0, puff = 0, dirty = !!run.from?.data.dirty;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const fill = () => {
    while (line.length < 4 && list.length) {
      const g = list.shift(), q = D.queue[Math.min(7, line.length + 1)];
      const L = g.look === 'ramos' ? look(G, 'ramos') : N.makeLook(g.arch, { bag: false, towel: false, ...g.look });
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
    if (id === null) M._say([['Cola', pick(['¡Que me salen canas!', '¿Esto es una cola o un museo?', '¡Decídete, camisa!']), 2000]]); else M._say([[g.n, inn ? g.y : g.x, 2500]]);
    if (good) { right++; G.audio?.play?.('checkpoint', { volume: 0.5 }); }
    else {
      strikes++; dirty = true; G.audio?.play?.('fail', { volume: 0.4 }); G.hud?.notify?.(`Error de portero {${strikes}/3}`, 2200);
      if (strikes < 3) M._say([['Perla', strikes === 1 ? 'Telmo. Las normas están en el papel. El papel está en tu mano.' : 'Otra más y te pongo de percha en el guardarropa.', 3000]]);
    }
    p.walks = 0;
    if (inn) M._runPath(p, [{ x: 364.4, z: 678.2 }, { x: 362.9, z: 678 }], { speed: 1.9, onEnd: () => M._drop(p) });
    else M._runPath(p, [{ x: 370.5, z: 681 }, { x: 374.5, z: 700 }, { x: 374.5, z: 712 }], { speed: 1.8, onEnd: () => M._drop(p) });
    if (strikes >= 3) { M._failStory('Perla te ha quitado el pinganillo y la chaqueta que no te había dado'); return; }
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
      ['Tiburón', 'Hemos leído el cartel: "Reservado el derecho de admisión". Nos lo quedamos. El derecho.'],
      ['Telmo', 'Chicos, los tres con el mismo pañuelo turquesa. Hoy no.'],
      ['Tiburón', 'Pues hoy entramos o se queda sin fachada. Aquí el compañero ha traído pintura.'],
      ['Perla', 'Telmo: sin pistolas, que está recién pintada. Y que no me la toquen. A mano, como los artesanos.'],
    ], () => {
      M._checkpoint('La pelea', { dirty }); go('pelea'); G.hud?.help?.(`Golpea con [${M._k('golpe')}]. Nada de armas: la fachada está recién pintada`, 5000);
      sprayer = gang[2]; for (const p of gang) { if (p === sprayer) continue; p.controller = null; M._hostile(p); }
      if (sprayer) M._runPath(sprayer, [{ x: 369.5, z: 684 }, { x: wall.x + 0.6, z: wall.z }], { speed: 2.4, onEnd: () => { sprayer.controller = (e) => { e.ai.move = null; e.ai.aim = { x: 360, z: wall.z }; }; spray = 1; N.setIdle?.(sprayer, 'browse'); } });
    }, { 'Tiburón': gang[0] });
  };
  const night = () => { if (!C.open) G.time.hour = 21; C.forceOpen = true; C.setQueue(false); C.setDoormen(false); };
  return {
    intro: [
      ['Perla', '¿Tú sabes mirar a la gente de arriba abajo sin que te pidan matrimonio?'],
      ['Telmo', 'En el barco miraba merluzas. No se quejaba ninguna.'],
      ['Perla', 'Me sirve. Necesito un portero para esta noche. El que cumpla, entra. El que no, a tomar el aire, que es gratis.'],
      ['Telmo', '¿Y si no quieren tomar el aire?'],
      ['Perla', 'Con educación. Y si no tienen educación, con las manos. Pero sin tiros, que acabo de pintar la fachada.'],
    ],
    start() {
      const place = () => { night(); M._goto(post); G.player.heading = HP; };
      if (run.from?.name === 'La pelea') { night(); fight(); return; }
      if (run.from?.name === 'La última tanda') { place(); begin(2); return; }
      M._fadeTo(place, { title: 'LA PUERTA', sub: 'Veintiséis grados, brisa del mar y una cola que da la vuelta', then: () => begin(0) });
    },
    update(dt) {
      t += dt; const P = G.player, pp = P.position;
      if (run.data.shots) { M._failStory('Has disparado contra la fachada recién pintada. Perla cobra por agujero'); return; }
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
          if (p === sprayer && p.health < 120) { sprayer = null; spray = 0; p.controller = null; M._hostile(p); M._say([['Tiburón', '¡Eh! ¡Que estoy creando!', 1800]]); }
          if (p.health < 40 && !p.bodyOn) {
            p.beaten = true; M._say([['Tiburón', GONE[gone % 3], 2000]]); gone++; N.calm?.(p); p.hostile = false;
            M._runPath(p, [{ x: 374.5, z: p.position.z + 4 }, { x: 375, z: 640 }], { speed: 5.5, onEnd: () => M._drop(p) });
          } else if (p !== sprayer && !p.hostile) M._hostile(p);
        }
        if (spray && sprayer) {
          paint += dt / 34; puff -= dt;
          if (puff <= 0) { puff = 0.09; const h = Math.random(), S = G.vehicles?.smoke; S?.spawn(wall.x - 0.6, 1.1 + h * 0.9, wall.z + (Math.random() - 0.5) * 1.6, 0, 0.1, 0, 1.4, 0.25, 0.7, 0.08, 0.72, 0.65, 0.8, 0.08, 0.72, 0.65, 0, 1); if (Math.random() < 0.12) G.audio?.play?.('splash', { position: sprayer.position, volume: 0.35, pitch: 2.8 }); }
          if (paint > 0.35) M._sayOnce('p1', [['Perla', '¡Telmo! ¡Me están pintando un tiburón en la fachada! ¡Y tiene cara de besugo!', 3200]]);
          if (paint >= 1) { M._failStory('La fachada de la Medusa parece ahora el mostrador de una pescadería'); return; }
        }
        M.objective = `Echa a {Los Tiburones} a puñetazos (${gone}/3)` + (spray ? ` · Fachada ${M._bar(1 - paint)}` : '');
        M._arrowTargets = left; for (const p of left) p.arrowY = 2.5;
        M.target = (spray && sprayer ? sprayer : left[0])?.position || null; M._goldTarget = spray && sprayer ? sprayer : null;
        if (hyp(pp.x - 366, pp.z - 678) > 60) { M._failStory('Has abandonado la puerta'); return; }
        if (!left.length) { M._arrowTargets = null; go('final'); }
      } else if (stage === 'final') {
        M.objective = ''; if (t < 1.4) return; go('escena');
        perla = M._spawnPed(364.2, 678, { arch: 'perla', look: N.makeLook('perla', { bag: false }), heading: HP, idle: 'armsCrossed' });
        M._goto({ x: 366.6, z: 678.4, y: 0, heading: -HP }); if (perla) N.faceTo?.(perla, 366.6, 678.4);
        const clean = !dirty, extra = clean ? 500 : 0;
        M._scene([
          ['Perla', clean ? 'Ni un error en la lista. Mi portero de siempre dejó pasar una vez a un caballo.' : 'Has dejado entrar a uno que no era y fuera a otra que sí. Media ciudad funciona así.'],
          ['Telmo', 'Los de turquesa no volverán. Uno se ha dejado un diente y otro, la dignidad.'],
          ['Perla', paint > 0.3 ? 'Y yo tengo media merluza pintada en la pared. Diré que es vanguardia.' : 'Y la pared, impecable. Se nota que has trabajado con cosas frágiles.'],
          ['Telmo', 'Con cajas de pescado. Pero gritando menos.'],
        ], () => M._passStory(run.def.reward + extra, [], `Noche en la puerta · +${formatMoney(run.def.reward + extra)}${clean ? ' · Ojo clínico' : ''}`), { Perla: perla });
      }
    },
    cleanup() { G.state.uiOpen = !!G.hud?.shopOpen; for (const p of run.peds) if (p?.guest) M._drop(p); for (const p of gang) if (!p.removed && p.alive) { N.calm?.(p); p.hostile = false; } C.reset(); },
  };
}

// ================================================================================================ 3 · Bajo continuo
const ROUTE = [[-240, -160], [-80, -160], [-80, 0], [80, 0], [80, 160], [240, 160], [240, -80], [80, -80], [80, -240], [-160, -240], [-160, -160]];

function altavoz(M, run) {
  const G = M.G, V = G.vehicles, W = G.world, C = G.club, S = G.story2, talk = new Chatter(M, 12);
  const dest = { x: 374.5, z: 690, heading: PI };
  let stage = '', t = 0, truck = null, wp = [], wi = 0, nerves = 0, near = 0, trend = 0, lastD = 0, beat = 0, tip = 16, hits = 0, chasers = [], horn = 0, wave = 0, last = 1000, party = 0, driver = null, spawnT = 0, crit = 0, clue = (Math.random() * 4) | 0;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const lane = () => { // corners every 80 m on the grid, in the right lane
    const L = []; const R = ROUTE.map(([x, z]) => W.nearestNode(x, z));
    for (let i = 0; i < R.length; i++) {
      const a = R[i], b = R[(i + 1) % R.length], d = hyp(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 80)), dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
      for (let k = 0; k < n; k++) { const u = k / n; L.push({ x: a.x + (b.x - a.x) * u - dz * 3.2 + (k ? 0 : dx * 9), z: a.z + (b.z - a.z) * u + dx * 3.2 + (k ? 0 : dz * 9) }); }
    }
    return L;
  };
  const venue = () => { const q = truck.position; G.audio?.setVenue?.('camion', { x: q.x, y: 3, z: q.z, track: 'club_grua', level: 1.25, range: 430, ref: 16 }); };
  const spawnTruck = (x, z, h, script) => {
    truck = M._spawnVeh('truck', x, z, h, { color: '#7a1fa2', driver: script ? 'script' : null, locked: false });
    if (!truck) return; truck.name = truck.model = 'El Tembleque'; truck.arrowY = 5; S.speakers.attach(truck); last = truck.health;
  };
  const cruise = (v, dt) => {
    const q = wp[wi % wp.length], d = hyp(v.position.x - q.x, v.position.z - q.z);
    if (d < 9) wi++;
    if (stage === 'para') { v.ctrl.accel = 0; v.ctrl.reverse = 0; v.ctrl.steer *= 0.9; v.ctrl.brake = 1; v.ctrl.handbrake = true; return; }
    V.driveToward(v, q.x, q.z, dt, { maxSpeed: nerves > 0.6 ? 15 : 11.5 });
  };
  // the drop: every car close to the truck is thrown back. Horn key, 5 s to load
  const drop = () => {
    horn = 5; wave = 0.001; G.audio?.play?.('thunder', { volume: 0.9, pitch: 1.6 }); G.audio?.play?.('glass', { volume: 0.5, position: truck.position }); G.cameraRig?.shake?.(0.5, 0.5);
    M.burst.emit(truck.position.x, 2.4, truck.position.z, 60, '#ff3d8b', 16, 3);
    for (const c of V.list) {
      if (c === truck || c.air || c.removed) continue; const dx = c.position.x - truck.position.x, dz = c.position.z - truck.position.z, d = hyp(dx, dz); if (d > 17) continue;
      const k = 13 * (1 - d / 22) / Math.max(0.6, (c.mass || 1400) / 1500); c.sleep = false; c.velocity.x += dx / (d || 1) * k; c.velocity.z += dz / (d || 1) * k; c.yawRate = (c.yawRate || 0) + (Math.random() - 0.5) * 4;
      const H = chasers.find((q) => q.v === c); if (H && !H.out) { H.hp--; if (H.hp <= 0) { H.out = true; c.ai.mode = 'traffic'; c.ai.path = null; c.ai.from = undefined; c.ai.target = null; hits++; M._say([['Tiburón', pick(['¡Mis tímpanos! ¡Me voy al pueblo!', '¡Se me ha caído el empaste! ¡Retirada!', '¡Oigo colores!']), 2200]]); } }
    }
  };
  const ears = (d, dt) => { // the bass on the street: the camera trembles on the beat and people dance
    const M0 = G.audio?.musicClock?.(), b = M0 ? Math.floor(M0.beat) : Math.floor(run.t * 128 / 60);
    if (b !== beat) { beat = b; if (d < 75 && !G.world.space) G.cameraRig?.shake?.(0.03 + 0.13 * (1 - d / 75), 0.12); if (d < 40 && b % 16 === 0) G.audio?.play?.('glass', { position: truck.position, volume: 0.25, pitch: 1.5 }); }
    if ((party -= dt) <= 0) { party = 0.7; for (const p of G.npcs.list) if (p.kind === 'ped' && p.alive && !p.controller && !p.missionPed && !p.bodyOn && ['walk', 'idle', 'wait'].includes(p.state) && hyp(p.position.x - truck.position.x, p.position.z - truck.position.z) < 17) G.npcs._setIdle?.(p, 'dance', 3 + Math.random() * 3); }
    S.speakers.pulse(M0 ? M0.beat % 1 : (run.t * 128 / 60) % 1, Math.max(0, wave)); if (wave > 0) wave = wave > 1 ? 0 : wave + dt * 2.2;
  };
  return {
    intro: [
      ['Tito', 'Le he montado a Perla un camión de sonido precioso. Dieciocho altavoces y una conciencia.'],
      ['Telmo', '¿Y dónde está?'],
      ['Tito', 'Ese es el problema. Lo tienen Los Tiburones. Lo pasean por ahí a todo trapo para que la ciudad odie a la Medusa.'],
      ['Telmo', 'Pues ponle un localizador.'],
      ['Tito', 'Telmo. Son dieciocho altavoces. Baja la ventanilla y sigue el bajo. Y ni un bollo: esos conos los cosí yo a mano.'],
    ],
    start() {
      wp = lane(); if (G.audio) G.audio.radioBlocked = true;
      if (run.from?.name === 'El Tembleque') {
        const q = run.from.data; spawnTruck(q.x, q.z, q.h, false); if (truck) { truck.health = last = Math.max(700, q.health); M._board(truck); } go('vuelta'); return;
      }
      // far enough to have to listen for it
      const pp = M._ppos(); let bi = 0, bd = 1e9; for (let i = 0; i < wp.length; i++) { const e = Math.abs(hyp(wp[i].x - pp.x, wp[i].z - pp.z) - 300); if (e < bd) { bd = e; bi = i; } }
      wi = bi + 1; const a = wp[bi], b = wp[wi % wp.length];
      spawnTruck(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z), true); if (truck) truck.autopilot = cruise;
      go('busca'); lastD = 400;
    },
    update(dt) {
      t += dt; talk.tick(dt); horn = Math.max(0, horn - dt);
      if (!truck || truck.removed) { M._failStory('El camión de sonido se ha perdido'); return; }
      const pp = M._ppos(), d = hyp(pp.x - truck.position.x, pp.z - truck.position.z), hp = clamp(truck.health / 10, 0, 100);
      if (!M._vehOk(truck) || truck.health < 260) { M._failStory('Los altavoces ya solo suenan a lata'); return; }
      if (truck.health < last - 25) { last = truck.health; talk.t = Math.min(talk.t, 1); talk.say('golpe', 'Tito', ['¡Ay! Eso ha sido el altavoz siete. Le tenía cariño al siete.', '¡Con cuidado, que cada cono lleva tres horas de costura!', 'Lo he notado desde aquí. En el pecho.'], 7); } else last = Math.min(last, truck.health);
      venue(); ears(d, dt);
      trend = damp(trend, (lastD - d) / Math.max(dt, 1e-3), 1.5, dt); lastD = d;
      if (stage === 'busca') {
        const k = Math.pow(clamp(1 - (d - 14) / 400, 0, 1), 1.5);
        M.target = null;
        M.objective = (G.player.vehicle ? 'Sigue el {bajo} de oído: no sale en el mapa' : 'Consigue un {coche} y sigue el {bajo}') + ` · ${M._bar(k, 10)} ${k > 0.93 ? 'aquí mismo' : trend > 1.5 ? 'más fuerte' : trend < -1.5 ? 'más flojo' : 'igual'}`;
        if (d > 90 && (tip -= dt) <= 0) { tip = 24; const st0 = W.streetName?.(truck.position.x, truck.position.z), st = st0 && (/^(Calle|Avenida|Autopista|Ronda|Carretera|Travesía|Rambla|Vía|Plaza)/.test(st0) ? 'la ' + st0[0].toLowerCase() + st0.slice(1) : /^(Paseo|Bulevar|Camino|Callejón|Muelle)/.test(st0) ? 'el ' + st0[0].toLowerCase() + st0.slice(1) : st0), dn = W.districtName?.(truck.position.x, truck.position.z); const L = [`Me llama un cliente: se le ha caído la vajilla. Vive por ${st || dn}.`, `En ${dn} están bailando los semáforos. Tiene que ser el nuestro.`, `Mi prima dice que en ${st || dn} le vibra el gato.`, `En ${st || dn} ha saltado una alarma. Y luego la vecina del segundo.`]; M._say([['Tito', L[clue++ % L.length]]]); }
        if (d < 24) { go('frena'); M._sayNow([['Telmo', 'Lo tengo delante. Y dentro del pecho, y en los empastes.'], ['Tito', '¡Crúzate, hazle sudar! Ese chófer se marea en los semáforos. ¡Pero no me lo abolles!']]); }
      } else if (stage === 'frena') {
        const h = truck.heading, dx = pp.x - truck.position.x, dz = pp.z - truck.position.z, ahead = (dx * Math.sin(h) + dz * Math.cos(h)) / (d || 1), v = G.player.vehicle;
        const gain = v && !v.air && d < 15 ? (ahead > 0.55 ? 0.13 : ahead > -0.2 ? 0.075 : 0.035) : -0.02; nerves = clamp(nerves + gain * dt, 0, 1);
        if (v && Math.abs(truck.speed) < 2 && ahead > 0.4 && d < 12) nerves = Math.min(1, nerves + 0.12 * dt);
        M.objective = `Cierra el paso al {camión} · Chófer ${M._bar(nerves)} · Altavoces ${Math.round(hp)}%`; M.target = truck.position; M._goldTarget = truck;
        if (nerves > 0.45) M._sayOnce('n1', [['Chófer', '¡Aparta, chalado! ¡Que con esta música no oigo ni el miedo!', 2600]]);
        if (d > 130) { go('busca'); M._goldTarget = null; M._say([['Tito', 'Se te ha ido. Lo oigo por el teléfono: se aleja en si bemol.']]); }
        if (nerves >= 1) { go('para'); M._sayNow([['Chófer', '¡Me bajo! ¡Me bajo! ¡Llevo tres horas con la misma canción!', 2800]]); }
      } else if (stage === 'para') {
        M.objective = 'El chófer {se rinde}'; M.target = truck.position;
        if (Math.abs(truck.speed) < 0.8 || t > 5) {
          truck.driver = null; truck.autopilot = null; const w = { x: truck.position.x + Math.cos(truck.heading) * 2.2, z: truck.position.z - Math.sin(truck.heading) * 2.2 };
          driver = M._spawnPed(w.x, w.z, { kind: 'gang', weapon: null, health: 120 }); G.audio?.play?.('door', { position: truck.position });
          if (driver) { const a = truck.heading + HP; M._runPath(driver, [{ x: w.x + Math.sin(a) * 9, z: w.z + Math.cos(a) * 9 }, { x: w.x + Math.sin(a) * 9 - Math.sin(truck.heading) * 70, z: w.z + Math.cos(a) * 9 - Math.cos(truck.heading) * 70 }], { speed: 5.6, onEnd: () => M._drop(driver) }); }
          go('sube');
        }
      } else if (stage === 'sube') {
        M.objective = 'Sube al {Tembleque}'; M.target = truck.position; M._goldTarget = truck;
        if (d > 160) { M._failStory('Has dejado los altavoces tirados en la calle'); return; }
        if (M._playerIn(truck)) {
          M._goldTarget = null; go('vuelta'); M._checkpoint('El Tembleque', { x: truck.position.x, z: truck.position.z, h: truck.heading, health: truck.health });
          M._say([['Telmo', 'Tito, soy el conductor de una discoteca con ruedas.'], ['Tito', 'Trátala de usted. Y si te siguen, el botón del claxon suelta "la caída". No apuntes a nadie que te caiga bien.']]);
          G.hud?.help?.(`[${M._k('claxon')}] suelta {la caída}: un golpe de graves que aparta a los coches. Tarda 5 s en cargar`, 8000);
        }
      } else if (stage === 'vuelta') {
        if (!M._playerIn(truck)) {
          M.objective = 'Vuelve al {Tembleque}'; M.target = truck.position; M._goldTarget = truck; M._hideCps();
          if (d > 120) M._failStory('Has dejado los altavoces tirados en la calle'); return;
        }
        M._goldTarget = null; M._cp(0, dest.x, dest.z, undefined, 4); M.target = dest;
        const dd = hyp(truck.position.x - dest.x, truck.position.z - dest.z), alive = chasers.filter((q) => !q.out && M._vehOk(q.v));
        M.objective = `Lleva el {camión} al club · Altavoces ${Math.round(hp)}%` + (alive.length ? ` · Caída ${horn > 0 ? M._bar(1 - horn / 5, 5) : 'lista'}` : '');
        if (horn <= 0 && G.input?.held?.('horn')) drop();
        // two waves of Tiburones try to take it back
        if ((spawnT -= dt) <= 0 && chasers.length < 4 && t > 7 && dd > 130) {
          spawnT = 26; const h = truck.heading, rp = M._roadNear(truck.position.x - Math.sin(h) * 75, truck.position.z - Math.cos(h) * 75, 45);
          for (let i = 0; i < 2; i++) { const c = M._spawnVeh(i ? 'muscle' : 'suv', rp.x - Math.sin(h) * i * 8, rp.z - Math.cos(h) * i * 8, h, { driver: 'ai', aiMode: 'chase', color: TEAL }); if (c) { c.ai.mode = 'chase'; c.ai.target = truck; chasers.push({ v: c, hp: 2, out: false }); } }
          M._say([[chasers.length > 2 ? 'Telmo' : 'Tiburón', chasers.length > 2 ? 'Otros dos. Estos sí que son fans.' : '¡Devuelve la música, camisa!', 2400]]);
        }
        for (const q of chasers) if (!q.out && !M._vehOk(q.v)) { q.out = true; hits++; }
        if (t > 14 && !alive.length || t > 30) { crit += dt; if (crit > 13) { crit = 0; talk.t = 0; talk.say('critica', 'Tito', ['¿Oyes el bajo? Es una nota. Una. Pero qué nota.', 'Aquí el autor quiso decir algo. Luego se lo pensó.', 'Esta parte la compusieron con una grúa. Se nota en el estribillo: sube y no baja.', 'Mi madre dice que esto no es música. Mi madre también baila.']); } }
        if (dd < 9 && Math.abs(truck.speed) < 4) {
          const k = clamp(hp / 100, 0.4, 1), reward = Math.round(run.def.reward * (0.6 + 0.4 * k) / 10) * 10; G.player.exitVehicle?.(); truck.persistent = false; S.speakers.leave();
          M._passStory(reward, [
            ['Perla', 'Mi camión. Con sus altavoces y sin sus modales.'],
            ['Tito', hp > 85 ? 'Ni un cono roto. Telmo, si algún día tengo un hijo, no te lo dejo, pero lo pensaré.' : 'El siete tose, el doce silba... Les llamaré "jazz".'],
            ['Telmo', 'Decidle a la ciudad que ya puede dormir. Yo sigo oyendo el bajo.'],
          ], `Bajo continuo · Altavoces ${Math.round(hp)}% · +${formatMoney(reward)}`);
        }
      }
    },
    cleanup() {
      G.audio?.clearVenue?.('camion'); if (G.audio) G.audio.radioBlocked = false; if (!S.speakers.left) S.speakers.detach();
      if (truck) { truck.autopilot = null; if (truck.driver === 'script') { truck.driver = null; truck.ai.mode = 'park'; } }
      for (const q of chasers) if (q.v && !q.v.removed) { q.v.ai.target = null; q.v.ai.mode = 'traffic'; q.v.ai.path = null; q.v.ai.from = undefined; }
    },
  };
}

// Eighteen loudspeakers on the box of the truck: one merged mesh per part, built once, lent to the truck of the mission.
class Speakers {
  constructor(G) {
    this.G = G; this.truck = null; const g = this.group = new THREE.Group(); g.name = 'altavoces'; g.visible = false;
    const box = new THREE.BoxGeometry(0.92, 0.92, 0.5), cone = new THREE.CylinderGeometry(0.36, 0.14, 0.16, 18, 1, true), cap = new THREE.SphereGeometry(0.13, 10, 6), rim = new THREE.TorusGeometry(0.38, 0.035, 6, 20);
    const put = (geo, L, x, y, z, ry, rx = 0) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')); m.setPosition(x, y, z); L.push(geo.clone().applyMatrix4(m)); };
    const A = [], B = [], R = [];
    // a wall of nine on each side of the cargo box
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const x = s * 1.28, y = 1.72 + j * 0.95, z = -2.9 + i * 1.0, ry = s * HP;
      put(box, A, x, y, z, ry); put(cone, B, x + s * 0.27, y, z, ry, HP); put(cap, B, x + s * 0.2, y, z, ry); put(rim, R, x + s * 0.27, y, z, ry);
    }
    const mesh = (L, m) => { const M0 = new THREE.Mesh(merge(L), m); M0.castShadow = false; g.add(M0); return M0; };
    mesh(A, new THREE.MeshStandardMaterial({ color: 0x15121c, roughness: 0.8 }));
    this.cones = mesh(B, new THREE.MeshStandardMaterial({ color: 0x3a3444, roughness: 0.6, side: THREE.DoubleSide }));
    this.neon = new THREE.MeshBasicMaterial({ color: 0xff3d8b, fog: true }); this.rims = mesh(R, this.neon); this.k = 0;
    G.scene.add(g);
  }
  attach(v) { this.truck = v; v.object.add(this.group); this.group.visible = true; }
  // the job is done: they stay on the truck until nobody is looking
  leave() { this.left = this.truck; }
  watch() { const v = this.left; if (!v) return; if (this.truck !== v) { this.left = null; return; } const p = this.G.player.position; if (v.removed || hyp(v.position.x - p.x, v.position.z - p.z) > 110) { this.left = null; this.detach(); } }
  detach() { this.group.visible = false; if (this.group.parent !== this.G.scene) this.G.scene.add(this.group); this.truck = null; }
  pulse(b, wave) { const k = Math.pow(1 - b, 3); this.neon.color.setRGB(1.0 + 1.6 * k + wave * 3, 0.12 + 0.35 * k, 0.45 + 0.7 * k + wave * 2); this.cones.scale.x = 1 + 0.035 * k; }
}
function merge(L) {
  let n = 0, m = 0; for (const g of L) { n += g.attributes.position.count; m += g.index.count; }
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3), ix = new Uint16Array(m); let a = 0, b = 0;
  for (const g of L) { p.set(g.attributes.position.array, a * 3); q.set(g.attributes.normal.array, a * 3); for (let i = 0; i < g.index.count; i++) ix[b++] = g.index.array[i] + a; a += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}

// ================================================================================================ 4 · Alas prestadas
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
  const say = (k, L, gap) => talk.say(k, 'Baldo', L, gap);
  const fly = (x, y, z, h, sp) => { const v = M._spawnVeh('avioneta', x, z, h, { y, heading: h, livery: 0 }); if (!v) return null; A.launch(v, { speed: sp }); M._board(v); G.cameraRig?.snapBehind?.(); return v; };
  return {
    intro: [
      ['Baldo', 'Capitán Baldomero Rey. Cuarenta años fumigando naranjas y ni una queja de las naranjas.'],
      ['Telmo', 'Marisol dice que el dinero tiene que salir por el aire. Y que usted me enseña a volar.'],
      ['Baldo', 'Enseñar, sí. Subir, no. Desde lo del loro no paso de la segunda planta.'],
      ['Telmo', '¿Qué pasó con el loro?'],
      ['Baldo', 'Pidió pista antes que yo. Mira la tetera: esto es el morro, esto las alas y esto... esto es té. No derrames el té y todo irá bien.'],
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
      M._fadeTo(place, { title: 'PISTA 09', sub: 'La Garza 2, una tetera y un hombre que no piensa subir', then: () => { go('sube'); M._sayNow([['Baldo', 'Ahí la tienes: la Garza Dos. Vuela sola. Lo que no hace sola es aterrizar.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt);
      if (!stage) return;
      if (!M._vehOk(plane)) { M._failStory('La Garza de Baldo ya no es una Garza: es un puzle'); return; }
      const v = plane, a = v.air, inn = M._playerIn(v), P = G.player, sp = a.airspeed;
      if (!inn) {
        M._hideCps(); M._hideRings();
        if (!a.onGround && stage !== 'sube') { off += dt; if (off > 0.4) M._failStory('Has saltado de la avioneta. Baldo también, del susto'); return; }
        M.objective = stage === 'sube' ? 'Sube a la {Garza 2}' : 'Vuelve a la {Garza 2}'; M.target = v.position; M._goldTarget = v;
        if (hyp(P.position.x - v.position.x, P.position.z - v.position.z) > 150) M._failStory('Has dejado la avioneta tirada'); return;
      }
      M._goldTarget = null; off = 0;
      if (stage === 'sube') { go('rodaje'); i = 0; M._say([['Baldo', `Gas con {${M._k('gas')}}, poco a poco. Y con {${M._k('pedales')}} mueves la cola. Sal a la pista como quien sale de una boda: despacio y saludando.`]]); }
      else if (stage === 'rodaje') {
        const L = [{ x: -196, z: 946 }, { x: -200, z: 984 }], q = L[i]; M.objective = 'Rueda hasta la {pista}'; M.target = q; M._cp(0, q.x, q.z, undefined, 7);
        if (sp > 17) say('prisa', ['¡Que es un carrito, no un cohete! ¡Suelta gas!', 'En mis tiempos a eso lo llamábamos "accidente con ruedas".']);
        if (hyp(v.position.x - q.x, v.position.z - q.z) < 9 && ++i >= L.length || v.y > 6) { i = 0; M._hideCps(); go('despega'); M._sayNow([['Baldo', `Gira a la izquierda, morro al mar y gas a fondo. Cuando la aguja pase de cien, tira con {${M._k('tirar')}} como quien descorcha con cariño.`]]); }
      } else if (stage === 'despega') {
        M.objective = sp > (a.rotate || 28) && a.onGround ? '¡Ya! Tira de la {palanca}' : 'Gas a fondo y despega hacia el {mar}'; M.target = { x: 440, z: 1000 }; M._ring(0, ALAS[0]);
        if (a.onGround && v.position.x > 300 && sp < 24) say('corta', ['¡Se acaba la pista y todavía somos un coche! ¡Más gas o frena!']);
        if (!a.onGround && a.agl > 14) { i = v.position.x > ALAS[0].x - 20 ? 1 : 0; go('anillos'); M._checkpoint('Los anillos'); M._sayNow([['Telmo', '¡Estoy volando! ¡Baldo, estoy volando!'], ['Baldo', '¡Ya lo sé! ¡Yo estoy mirando la tetera! ¡Sigue los anillos, que son seis!']]); }
      } else if (stage === 'anillos') {
        const q = ALAS[i]; M.objective = `Pasa por los {anillos} (${i}/6)`; M.target = q; M._ring(0, q); M._ring(1, ALAS[i + 1], { color: '#ffffff', fill: false });
        const hit = M._through(q, 15, miss < 2 ? 55 : 0);
        if (hit === 2) { miss++; i++; if (i < 6) M._sayNow([['Baldo', miss > 1 ? 'Ese tampoco. El próximo, por dentro o te hago volver.' : 'Por fuera. Lo cuento como anillo filosófico. Uno. Sigue.']]); }
        if (hit === 1) {
          i++; G.audio?.play?.('checkpoint'); M.burst.emit(q.x, q.y, q.z, 30, '#2de2e6', 10, 4);
          if (i < 6) say('bien', ['¡Uno! El té, en su sitio.', 'Bonito. Ni una gota en el platillo.', 'Eso que ves abajo es el mar. Mejor que siga abajo.', 'Mira, Las Salinas. Ahí fumigué una boda sin querer.', 'Ya casi. Desde aquí te veo como un mosquito con ambición.'], 2);
        }
        if (hit) {
          if (i >= 6) { i = 0; go('final'); M._checkpoint('La final'); man(-150, 968, 0, 'coverEyes'); M._say([['Baldo', 'Se acabaron los anillos. Ahora viene la parte que no me gusta: bajar. Sigue recto, dobla a la izquierda y enfila la pista.'], ['Baldo', 'Yo me tapo los ojos. No es por ti, es por la tetera.']]); }
        }
        if (a.onGround && t > 6) say('suelo', ['¿Ya has bajado? Si no hemos empezado.']);
      } else if (stage === 'final') {
        const land = i >= GLIDE.length || a.onGround;
        if (!land) { const q = GLIDE[i]; M.objective = `Da la vuelta y enfila la {pista} (${i}/3)`; M.target = q; M._ring(0, q, { r: 16, color: '#ffd23f' }); M._ring(1, GLIDE[i + 1], { r: 14, color: '#ffffff', fill: false }); if (M._through(q, 18, 70)) { i++; G.audio?.play?.('checkpoint'); if (i === 1) M._say([['Baldo', `Gas abajo con {${M._k('menos')}}, el morro apenas por debajo del horizonte. ¿Vas recto? No me lo digas.`]]); if (i === 3) M._say([['Baldo', 'No miro. No miro. ¿Ya? ¡No me lo digas!']]); } }
        else {
          M._hideRings(); const on = v.position.x > R.x0 - 10 && v.position.x < R.x1 + 14 && Math.abs(v.position.z - R.z) < R.width / 2 + 6;
          M.objective = a.onGround ? (on ? '{Frena} hasta parar del todo' : 'Eso no es la {pista}. Vuelve al asfalto') : 'Aterriza en la {pista}, con mimo'; M.target = { x: on ? v.position.x + 60 : -340, z: R.z };
          if (!a.onGround && a.vy < -5 && a.agl < 40) say('caes', ['¡Eso no es bajar, es caerse! ¡Morro arriba!', '¡Levanta, que la pista no se aparta!'], 5);
          if (!a.onGround && v.position.x > 420 && i >= 3) { i = 0; M._say([['Baldo', '¿Has pasado de largo? Los buenos siempre dan otra vuelta. Por la izquierda, como antes.']]); }
          hold = a.onGround && on && sp < 1.4 ? hold + dt : 0;
          if (hold > 0.8) {
            go('charla'); const k = Math.sin(v.heading), c = Math.cos(v.heading); M._fadeTo(() => { P.exitVehicle?.(true); M._goto({ x: v.position.x + c * 5.5, z: v.position.z - k * 5.5, y: 0, heading: v.heading + HP }); man(v.position.x + c * 7.6, v.position.z - k * 7.6, 0, 'coverEyes'); if (baldo) N.faceTo(baldo, P.position.x, P.position.z); }, {
              then: () => { M._later2(2.6, () => M._pose(baldo, 'chat')); M._scene([
                ['Baldo', '¿Ya puedo mirar?'], ['Telmo', 'Ya puede. Tengo las dos alas y casi todos los dientes.'],
                ['Baldo', 'Hijo, has aterrizado mejor que yo. Yo nunca he aterrizado. Siempre me bajaba el loro.'],
                ['Telmo', 'Cuarenta años pilotando, ¿y aterrizaba el loro?'],
                ['Baldo', 'Un profesional. Bebía, pero un profesional. Vuelve cuando quieras: tengo lecciones, medallas y té.'],
              ], () => M._passStory(run.def.reward, [], undefined), { Baldo: baldo }); },
            });
          }
        }
      } else if (stage === 'charla') { M.objective = ''; M.target = null; return; }
      if (!a.onGround) {
        if (a.stalled) say('perdida', ['¡Entras en pérdida! ¡Morro abajo y gas, que se cala la tetera!', '¡Abajo el morro! ¡El aire hay que ganárselo!'], 6);
        else if (Math.abs(a.bank) > 1.0) say('tumbo', ['¡Así se sale el té!', 'Eso es una tetera tumbada. Aquí olemos a manzanilla.'], 9);
        else if (a.agl < 9 && stage === 'anillos') say('bajo', ['¡Que le estás leyendo la matrícula a los taxis! ¡Sube!'], 9);
      }
    },
    cleanup() { M._goldTarget = null; if (plane && !plane.removed) { plane.missionCar = false; } },
  };
}

// ================================================================================================ 5 · Azotea con vistas
const BLUFF = [
  { q: '¿Inspector de ascensores? No me consta ninguna visita.', o: [['Precisamente. Si avisáramos, los arreglarían.', 1], ['Vengo por lo del cumpleaños.', 0], ['¿Y a usted le consta que el ascensor baja?', 1]], bad: '¿Qué cumpleaños? Aquí no cumple años nadie sin permiso.' },
  { q: '¿Con esa camisa?', o: [['Es de camuflaje. Para amaneceres.', 0], ['Hoy es viernes. Los viernes el sindicato nos deja ser felices.', 1], ['Así, si me caigo por el hueco, se me ve.', 1]], bad: 'Aquí dentro no amanece. Lo prohibió el señor Valcárcel.' },
  { q: 'Una comprobación de rutina: ¿cuántas plantas tiene la torre?', o: [['Veinte.', 0], ['Sesenta y cuatro. Y ninguna sirve para nada.', 1], ['Las que quepan.', 0]], bad: 'Un inspector lo sabría. Hasta el repartidor de pizza lo sabe.' },
];

function tejados(M, run) {
  const G = M.G, I = G.interiors, N = G.npcs, W = G.world, A = G.aircraft, talk = new Chatter(M, 11);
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
      if (!ok) { doubt++; G.audio?.play?.('fail', { volume: 0.4 }); M._say([['Recepción', B.bad]]); if (doubt >= 2) { M._failStory('Seguridad te acompaña a la calle. Por las escaleras'); return; } } else G.audio?.play?.('checkpoint', { volume: 0.5 });
      if (++q < BLUFF.length) M._later2(ok ? 0.5 : 2.8, () => { if (run === M.run && stage === 'cuento') ask(); });
      else { G.cameraRig?.clearCinematic?.(); run.cam = 0; go('planta'); M._sayNow([['Recepción', 'Está bien. La llave de la azotea la guardan en la planta veinte. Y dígale al ascensor que deje de poner boleros.']]); }
    } });
  };
  // the "Azotea" button of the lift wants the key
  const lockRoof = () => { const m = Object.getPrototypeOf(I).menu; I.menu = function (title, sub, items) { return m.call(this, title, sub, stage === 'azotea' ? items : items.map((it) => (/azotea/i.test(it.label) && this.room?.door.id === 'valcarcel' ? { label: 'Azotea (con llave)', desc: 'La cerradura brilla. La han usado más que el ascensor.', act: () => { this.closeMenu(); this.say(null, 'Pide llave. Claro que pide llave.'); } } : it))); }; };
  const meet = () => {
    girl(roof.x + 4.5, roof.z + 3.5, hut.y, 'chat'); chopper(); go('charla');
    M._scene([
      ['Chispa', '¡Telmo! Has tardado. Llevo desde ayer aquí arriba, y solo he cenado las palomitas que tenía en el bolso.'],
      ['Telmo', '¿Qué hacías en la azotea de Valcárcel?'],
      ['Chispa', 'Copiar los planos de la costa entera. Los tengo. Lo que no tengo es escalera: suben tres de seguridad y vienen sin prisa. Eso da más miedo.'],
      ['Telmo', 'Pues nos vamos en eso.'],
      ['Chispa', '¿Sabes pilotar un helicóptero?'],
      ['Telmo', 'Sé pilotar una tetera. Es casi igual, pero la hélice va arriba.'],
    ], () => {
      M._checkpoint('La azotea'); go('heli'); run.quiet = true; if (chispa) M._follow(chispa, { near: 2.2 });
      M._timerStart(28, 'SUBE SEGURIDAD', () => {
        if (stage !== 'heli') return; G.audio?.play?.('door', { position: G.player.position });
        guards = [0, 1, 2].map((i) => M._spawnPed(hut.ox + (i - 1) * 0.9, hut.oz + 0.4 + i * 0.4, { y: hut.y, arch: 'guard', health: 90, idle: 'stand' })).filter(Boolean); for (const p of guards) { p.arrowY = 2.5; M._hostile(p); }
        M._say([['Seguridad', '¡Alto! ¡La azotea es solo para directivos y palomas!', 2600]]);
      });
    }, { Chispa: chispa });
  };
  return {
    intro: [
      ['Chispa', 'Telmo, soy Chispa. Hablo bajito porque estoy en la azotea de la Torre Valcárcel. Y porque no debería.'],
      ['Telmo', '¿Y cómo bajas?'],
      ['Chispa', 'Esa es la parte que no pensé. Tengo los planos de toda la costa y la puerta cerrada con llave.'],
      ['Chispa', 'Entra como inspector de ascensores. Si preguntan: sesenta y cuatro plantas y ninguna sirve para nada.'],
      ['Telmo', '¿Y si no cuela?'],
      ['Chispa', 'Entonces trae tú también palomitas.'],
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
        M.objective = 'Entra en la {Torre Valcárcel} y habla con recepción';
        if (M._goal(desk, { r: 1.5, foot: true })) { M._hideCps(); go('cuento'); M.objective = 'Eres el {inspector de ascensores}. Que se lo crean'; M._say([['Telmo', 'Buenas. Inspección de ascensores. Me ha enviado... la gravedad.', 2600]]); M._later2(2.2, () => { if (run === M.run && stage === 'cuento') ask(); }); }
      } else if (stage === 'cuento') { if (!M.choice && t > 9 && sp !== 'valcarcel') { go('entra'); q = 0; } }
      else if (stage === 'planta') {
        M.objective = 'Sube en el {ascensor} a la planta 20 y busca la llave de la azotea'; M._goal(key, { r: 1.0 });
        if (sp === 'valcarcel@piso' && I.room) { sec = I.room.peds.find((p) => p.room?.name === 'Secretario') || null; if (sec) { look0 = sec.homeH ?? sec.heading; sec.room.fixed = true; } go('llave'); M._sayNow([['Telmo', 'La llave está en la mesa del jefe. Y el secretario, entre los dos. Hablando por teléfono y dando vueltas.', 3600]]); G.hud?.help?.('Acércate a la mesa solo cuando el secretario mire {hacia la ventana}', 5500); }
      } else if (stage === 'llave') {
        if (sp !== 'valcarcel@piso') { go('planta'); return; }
        // the secretary turns from the window to the room and back
        cool = Math.max(0, cool - dt); if ((turn -= dt) <= 0) { facing = !facing; turn = facing ? 2.6 : 4.4; if (facing) G.audio?.play?.('step', { volume: 0.6 }); }
        if (sec && !sec.removed) { const h = facing ? Math.atan2(key.x - sec.position.x, key.z - sec.position.z) : look0 + 0; const w = facing ? h : Math.atan2(sec.position.x - key.x, sec.position.z - key.z); sec.heading += wrapAngle(w - sec.heading) * Math.min(1, dt * 7); }
        const d = hyp(pp.x - key.x, pp.z - key.z), warn = !facing && turn < 1.1; take = d < 1.5 && !facing ? take + dt : 0;
        M.objective = d < 1.5 && !facing ? `Cogiendo la {llave}... ${M._bar(take / 1.8, 6)}` : `Coge la {llave} · Secretario: ${facing ? '¡te mira!' : warn ? 'se gira...' : 'de espaldas'} · Avisos ${seen}/3`; M._goal(key, { r: 1.0, color: facing ? '#ff3048' : warn ? '#ffd23f' : '#3ddc84' });
        if (facing && d < 3.0 && cool <= 0 && sec && sec.alive) {
          cool = 3.4; seen++; take = 0; M._say([['Secretario', ['¿Busca algo? El ascensor está al otro lado.', 'Otra vez usted. Le recuerdo que la mesa no sube ni baja.', '¡Seguridad! ¡El de los ascensores está inspeccionando los cajones!'][Math.min(2, seen - 1)], 2600]]); G.audio?.play?.('fail', { volume: 0.3 });
          if (seen >= 3) { M._failStory('El secretario ha llamado a seguridad'); return; }
        }
        if (take > 1.8) { G.audio?.play?.('keys'); G.audio?.play?.('pickup'); G.hud?.notify?.('Tienes la {llave de la azotea}', 2400); M._hideCps(); go('azotea'); M._sayNow([['Telmo', 'La tengo. Y un caramelo de menta. Gastos de inspección.', 2600]]); }
      } else if (stage === 'azotea') {
        M.objective = 'Sube en el {ascensor} a la {azotea}'; M._goal(roof, { r: 1 });
        if (!sp && pp.y > hut.y - 3 && !I.busy) meet();
      } else if (stage === 'heli') {
        if (!M._vehOk(heli)) { M._failStory('El helicóptero está destrozado'); return; }
        if (!chispa?.alive) { M._failStory('Chispa ha caído'); return; }
        M.objective = 'Sube al {Tábano} con Chispa'; M.target = heli.position; M._goldTarget = heli; M._arrowTargets = guards.filter((p) => p.alive && !p.removed);
        if (pp.y < hut.y - 8 && !P.vehicle) { M._failStory('Has bajado sin Chispa. Por el lado rápido'); return; }
        if (M._playerIn(heli)) {
          const d = hyp(chispa.position.x - heli.position.x, chispa.position.z - heli.position.z);
          if (heli.y > pad.y + 7 && !came) { M._failStory('Te has dejado a Chispa en la azotea'); return; }
          M._goldTarget = chispa; M.objective = 'Espera a {Chispa}'; if (chispa.controller) chispa.controller = (e) => { const m = e.ai.move || (e.ai.move = {}); m.x = heli.position.x + 1.9; m.z = heli.position.z; m.speed = 6; e.ai.aim = null; };
          if (d < 3.2 || t > 25 && d < 12) {
            chispa.controller = null; came = N.seatPed(chispa, heli, 0); G.audio?.play?.('door'); M._timerStop(); M._goldTarget = null; M._arrowTargets = null; go('vuelo'); M._checkpoint('El vuelo');
            M._say([['Chispa', '¡Arriba, arriba, ARRIBA! ¡Que se han traído la porra buena!'], ['Telmo', '¿Adónde vamos?'], ['Chispa', 'Al Hospital San Rafael. No estoy mala: es que me dejé allí el bolso.']]);
          }
        }
      } else if (stage === 'vuelo') {
        if (!M._vehOk(heli)) { M._failStory('El helicóptero está destrozado'); return; }
        const d = hyp(heli.position.x - hosp.x, heli.position.z - hosp.z);
        if (!M._playerIn(heli)) { M.objective = 'Vuelve al {Tábano}'; M.target = heli.position; M._goldTarget = heli; if (!heli.air.onGround || hyp(pp.x - heli.position.x, pp.z - heli.position.z) > 60) M._failStory('Has dejado a Chispa sola con los mandos'); return; }
        M._goldTarget = null; M._cp(0, hosp.x, hosp.z, undefined, 6, hosp.y); M.target = hosp;
        for (const p of guards) if (!p.removed && heli.y > pad.y + 30) M._drop(p);
        M.objective = 'Aterriza en el tejado del {hospital}' + (d < 90 ? ` · baja ${Math.max(0, Math.round(heli.y - hosp.y))} m` : '');
        if (t > 11) talk.say('chat', 'Chispa', ['Desde aquí arriba la ciudad parece ordenada. Qué mentirosa.', '¿Ves aquella playa? En los planos pone "Aparcamiento, fase dos".', 'Una pregunta tonta: ¿el té ese de la tetera era con teína?', 'Baja despacito, que en el hospital ya tienen clientes.'], 13);
        if (heli.air.onGround && d < 7.5 && Math.abs(heli.y - hosp.y) < 1.6) {
          M._hideCps(); go('bolsa'); N.unseatPed(chispa); M._say([['Chispa', '¡Un minuto! ¡Dos! ¡Está en la sala de espera, debajo de un señor!', 2800]]);
          M._runPath(chispa, [{ x: hHut.ox, z: hHut.oz, r: 1.4 }], { speed: 5.5, onEnd: () => { G.audio?.play?.('door'); chispa.controller = (e) => { e.ai.move = null; }; bag = 1; chispa.hid = true; N._show?.(chispa, false); } });
        } else if (heli.air.onGround && d < 40 && heli.y < hosp.y - 5) talk.say('calle', 'Chispa', ['En la calle no, ¡en la azotea! ¡En la calle multan!'], 8);
      } else if (stage === 'bolsa') {
        M.objective = 'Espera a que {Chispa} encuentre el bolso'; M.target = null;
        if (!chispa || !chispa.alive) { M._failStory('Chispa ha caído'); return; }
        if (hyp(pp.x - hosp.x, pp.z - hosp.z) > 45 || pp.y > hosp.y + 25) { M._failStory('Te has ido sin Chispa. Y sin su bolso'); return; }
        if (t > 3.5 && !nurse) { nurse = M._spawnPed(hHut.ox + 1.2, hHut.oz, { y: hHut.y, arch: 'nurse', idle: 'argue' }); if (nurse) M._runPath(nurse, [{ x: hosp.x - 5.5, z: hosp.z + 2.4, r: 1 }], { speed: 3.2, onEnd: () => { nurse.controller = (e) => { e.ai.move = null; e.ai.aim = G.player.position; }; } }); }
        if (nurse && !asked && (t > 9 || hyp(nurse.position.x - (hosp.x - 5.5), nurse.position.z - (hosp.z + 2.4)) < 1.2)) {
          asked = 1; run.cam = 1; G.cameraRig?.setCinematic?.(new THREE.Vector3(hosp.x - 2.3, hosp.y + 1.75, hosp.z + 4.4), new THREE.Vector3(hosp.x - 5.5, hosp.y + 0.75, hosp.z + 2.3), 48, true);
          M._ask({ who: 'Enfermera', text: '«¿Ha aterrizado usted encima de mi rato de fumar?»', options: [{ id: 'a', label: 'Traigo un órgano. Eléctrico. Es para la fiesta.' }, { id: 'b', label: 'Me duele aquí. Y allí. En general.' }, { id: 'c', label: 'Solo es un minuto. Lo juro por esta camisa.' }], onPick: (id) => {
            asked = 2; run.cam = 0; G.cameraRig?.clearCinematic?.(); M._sayNow([['Enfermera', { a: 'Las fiestas, los jueves. Los órganos, por urgencias. Qué juventud.', b: 'Eso es la edad. Doscientos dólares. Es broma: trescientos.', c: 'Esa camisa la he visto en un cartel. No he dicho nada. Tengo turno doble.' }[id] || '¿Mudo también? Pobre.', 3400]]); t = Math.max(t, 11);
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
          ['Chispa', 'Bolso recuperado. Mira: planos, cámara, un bocadillo del Gordo de marzo...'],
          ['Telmo', '¿Qué dicen los planos?'],
          ['Chispa', 'Que en dos años esta costa será una fila de torres con nombre de pájaro. El club, la playa, el taller de Tito. Todo "zona de servicios".'],
          ['Telmo', 'Los planos los dibuja cualquiera. Hará falta algo más.'],
          ['Chispa', 'Fotos. Hacen falta fotos. Y tú acabas de aprender a volar. Fíjate qué casualidad.'],
        ], () => M._passStory(run.def.reward, []), { Chispa: chispa }) });
      }
    },
    cleanup() { delete I.menu; I.unlocked.delete('valcarcel'); if (sec?.room) sec.room.fixed = false; M._goldTarget = null; for (const p of guards) if (!p.removed && p.alive) { N.calm?.(p); p.hostile = false; } if (chispa && !chispa.removed) M._drop(chispa); },
  };
}

// ================================================================================================ shared by the second half
// PROPS: small things that only the missions need. Each one is a single mesh with vertex colours and they share one material, so
// a prop costs one draw while it is out and nothing otherwise. Built once in Story2.init, lent with S.put(name, x, y, z, heading).
const tint = (list) => { // [[geometry, colour, [x, y, z], [rx, ry, rz], scale]] -> one geometry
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
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b), tor = (r, t, a = 10, b = 28, arc = TAU) => new THREE.TorusGeometry(r, t, a, b, arc);
const PROPS = {
  // table for two under a turquoise parasol: the same one in five gardens
  mesa() {
    const L = [[cyl(0.72, 0.8, 0.7, 22), '#f6f1e6', [0, 0.37, 0]], [cyl(0.74, 0.74, 0.03, 22), '#ffffff', [0, 0.735, 0]], [cyl(0.03, 0.03, 2.6, 8), '#c9b48a', [0, 1.3, 0]], [cyl(0.05, 1.75, 0.55, 8), '#14b8a6', [0, 2.5, 0]], [cyl(0.02, 0.9, 0.29, 8), '#f6f1e6', [0, 2.64, 0]]];
    for (const s of [-1, 1]) L.push([box(0.46, 0.06, 0.46), '#e8d9b8', [0, 0.45, s * 1.12]], [box(0.46, 0.55, 0.05), '#e8d9b8', [0, 0.76, s * 1.34]], ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [box(0.04, 0.44, 0.04), '#8a6a45', [a * 0.2, 0.22, s * 1.12 + b * 0.2]]), [cyl(0.15, 0.11, 0.025, 18), '#ffffff', [0, 0.765, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [0.04, 0.795, s * 0.42]], [ball(0.045, 8, 6), '#c98532', [-0.05, 0.795, s * 0.4]], [cyl(0.035, 0.02, 0.1, 10), '#b0174f', [0.24, 0.84, s * 0.3]]);
    return L;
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
  libro() { return [[box(0.34, 0.09, 0.46), '#b0174f', [0, 0.05, 0]], [box(0.31, 0.07, 0.44), '#f8f1df', [0.02, 0.05, 0]], [box(0.02, 0.095, 0.4), '#d9b45a', [-0.165, 0.05, 0]]]; },
  // the last table: a long one on the sand
  banquete() {
    const L = [[box(1.1, 0.06, 4.6), '#f6f1e6', [0, 0.76, 0]], [box(1.14, 0.34, 4.64), '#ffe3ea', [0, 0.6, 0]]]; for (const z of [-1.9, 1.9]) for (const x of [-0.42, 0.42]) L.push([box(0.08, 0.5, 0.08), '#8a6a45', [x, 0.25, z]]);
    for (const s of [-1, 1]) { L.push([box(0.4, 0.07, 4.4), '#b98a55', [s * 1.0, 0.44, 0]]); for (const z of [-1.8, 0, 1.8]) L.push([box(0.3, 0.42, 0.08), '#8a6a45', [s * 1.0, 0.21, z]]); }
    L.push([cyl(0.42, 0.3, 0.05, 24), '#ffffff', [0, 0.82, 0]]); for (let i = 0; i < 19; i++) { const r = i < 11 ? 0.28 : i < 17 ? 0.16 : 0.05, a = i * 0.62; L.push([new THREE.CapsuleGeometry(0.045, 0.07, 3, 8), i % 3 ? '#c98532' : '#b5752a', [Math.sin(a) * r, 0.87 + (i < 11 ? 0 : i < 17 ? 0.075 : 0.15), Math.cos(a) * r], [HP, a, 0]]); }
    for (let i = 0; i < 6; i++) { const z = -1.8 + (i >> 1) * 1.8, x = i & 1 ? 0.33 : -0.33; if (!z) continue; L.push([cyl(0.14, 0.1, 0.02, 16), '#ffffff', [x, 0.8, z]], [cyl(0.035, 0.025, 0.12, 10), i % 3 ? '#ff8b3d' : '#14b8a6', [x * 0.7, 0.86, z + 0.25]]); } return L;
  },
};
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3();

// The things of the second half: props, view cones, the camera window, photographs. One object, G.story2.kit
class Kit {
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

// ================================================================================================ 6 · Fotos de familia
// off: middle of the window seen from the villa; lo..hi height, r radius, max km/h of the machine, sec exposure. orbit: rad/s round the house
const FOTOS = [
  { at: [-200, 448], cap: 'Concejal de Urbanismo', off: [6, 36], r: 27, lo: 24, hi: 44, max: 11, sec: 3.2, tip: 'Entra en la {luz} y quieto', say: [['Chispa', 'El concejal de Urbanismo. Cobra dos mil al mes y tiene una piscina con forma de tres mil.']] },
  { at: [-278, 370], cap: 'Capitán del puerto', off: [4, 32], r: 23, lo: 15, hi: 27, max: 9, sec: 3.4, tip: 'Esta, más {bajo}. Con cariño', say: [['Chispa', 'El capitán del puerto. Más bajo, que quiero que se vea la marca del yate de la bañera.']] },
  { at: [-361, 448], cap: 'Director del banco', off: [0, 40], r: 20, lo: 24, hi: 42, max: 16, sec: 6, orbit: 0.17, tip: 'La ventana {se mueve}: acompáñala', say: [['Chispa', 'El director del banco. No sale de debajo de la palmera: dale la vuelta a la casa, despacio, conmigo.']] },
  { at: [-440, 448], cap: 'El hombre del tiempo', off: [-6, 34], r: 17, lo: 30, hi: 41, max: 7, sec: 4, tip: 'Pulso firme: {ventana estrecha}', say: [['Chispa', 'El hombre del tiempo de la tele. Lleva dos años anunciando sol justo donde Valcárcel vende.']] },
  { at: [-518, 448], cap: 'La cena', off: [16, 50], r: 22, lo: 30, hi: 48, max: 7, sec: 4.6, tip: 'Despacio y {sin bajar}: que no te oigan', say: [['Chispa', 'Y la última. Ojo, que en esta hay gente cenando. Despacito y sin bajar, que el ruido les vuela la servilleta.']] },
];

function sobrevuelo(M, run) {
  const G = M.G, W = G.world, A = G.aircraft, N = G.npcs, K = G.story2.kit, talk = new Chatter(M, 9), album = run.data.album = run.from?.data.album?.slice() || [];
  let stage = '', t = 0, heli = null, chispa = null, i = 0, exp = 0, ang = 0, blur = 0, noise = 0, off = 0, table = null, ramos = null, boss = null, chop = null, think = 0, hid = 0, plate = 0, seen = false, lx = 0, lz = 0, marisol = null;
  const go = (s) => { stage = run.stage = s; t = 0; }, V = FOTOS.map((f) => { const b = nearestVilla(W, ...f.at), r = b.rect; return { x: (r[0] + r[1]) / 2, z: (r[2] + r[3]) / 2, d: b.doors[0] }; });
  const land = { x: 446, z: 150 }, win = { x: 0, z: 0, lo: 0, hi: 0, r: 0 };
  const garden = (k) => { const d = V[k].d; table?.position.set(d.ox + 9.5, 0, d.oz + 4.5); if (!table) table = K.put('mesa', d.ox + 9.5, 0, d.oz + 4.5, 0.5); };
  const fly = (x, y, z, h) => { heli = M._spawnVeh('heli', x, z, h, { y, heading: h, livery: 0 }); if (!heli) return; A.launch(heli, { speed: 0 }); M._board(heli); chispa = M._spawnPed(x + 3, z, { arch: 'casual', look: look(G, 'chispa'), idle: 'stand' }); if (chispa) N.seatPed(chispa, heli, 0); };
  const dinner = () => {
    garden(4); const p = table.position, c = Math.cos(0.5), s = Math.sin(0.5), put = (k, o) => { const q = M._spawnPed(p.x + s * k * 1.12, p.z + c * k * 1.12, { heading: 0.5 + (k > 0 ? PI : 0), idle: 'sitDine', seatH: 0.48, deskH: 0.75, ...o }); if (q) { q.position.x = p.x + s * k * 1.12; q.position.z = p.z + c * k * 1.12; q.heading = 0.5 + (k > 0 ? PI : 0); q.ai.still = true; } return q; };
    ramos = put(-1, { arch: 'business', look: look(G, 'ramos') }); boss = put(1, { arch: 'business', look: look(G, 'valcarcel') });
  };
  // Chispa's telephoto lens: from the side he flies on, but as close to the garden as the picture deserves
  const lens = () => {
    const q = table.position, v = V[Math.min(i, 4)], ax = heli.position.x - q.x, az = heli.position.z - q.z, l = hyp(ax, az) || 1; if (i === 4) { _p0.set(q.x + 5.4, 1.7, q.z - 3.0); _p1.set(q.x, 1.0, q.z); return 38; }
    _p0.set(q.x + (ax / l) * 13 + 7, 9.5, q.z + Math.max(7, (az / l) * 13)); _p1.set(q.x * 0.72 + v.x * 0.28, 1.6, q.z * 0.72 + v.z * 0.28); return 50;
  };
  const guests = () => { M._sayOnce('cena', [['Telmo', 'Espera. El de la izquierda...'], ['Chispa', 'Acerco. Acerco... ¡Ay, madre!']]); };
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
    guests: { Chispa: () => ({ arch: 'casual', look: look(G, 'chispa'), idle: 'chat' }) },
    intro: [
      ['Marisol', 'Los planos dicen lo que Valcárcel quiere. Me falta saber quién se lo firma.'],
      ['Chispa', 'Cinco villas nuevas en Altamira. Cinco sueldos de funcionario. Desde la calle solo se ve seto; desde arriba, la verdad y la piscina.'],
      ['Telmo', 'Y yo soy el que sujeta el helicóptero mientras tú haces fotos.'],
      ['Chispa', 'Quieto, a la altura que te diga y sin temblar. Como si fueras un trípode, pero con esa camisa.'],
      ['Marisol', 'Y discretos. Si alguien pregunta, sois de una inmobiliaria.'],
      ['Telmo', 'Eso no es ser discreto. Eso es peor.'],
    ],
    start() {
      run.quiet = true; daylight(G, 7, 17.2, 17); run.clock = { rate: 0.3, to: 18.45 }; const cp = run.from; if (cp) run.clock = { rate: 0.2, to: 19.15 };
      if (cp?.name === 'La cuarta villa') { G.time.hour = 18; i = 3; fly(-300, 46, 470, -HP); garden(3); go('fotos'); return; }
      if (cp?.name === 'Rotativo Uno') { G.time.hour = 18.9; i = 5; fly(-440, 48, 470, 2.4); chaser(-590, 480); go('huida'); return; }
      if (cp?.name === 'La playa') { G.time.hour = 19; i = 5; fly(250, 90, 100, HP); go('playa'); return; }
      M._fadeTo(() => { fly(-60, 60, 610, -2.3); garden(0); }, { hour: 17, title: 'FOTOS DE FAMILIA', sub: 'Cinco villas, un carrete y mucho viento', then: () => { go('fotos'); M._say([['Chispa', 'Las villas están ahí delante, en Altamira. Yo disparo sola: tú ponme en el sitio y no respires.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const P = G.player;
      if (stage === 'fin' || stage === 'cena') return;
      if (!M._vehOk(heli)) { M._failStory('El Tábano ha quedado para fotos de carné'); return; }
      if (stage !== 'sobre' && !M._playerIn(heli)) { off += dt; if (!heli.air.onGround || off > 14) { M._failStory('Has dejado a Chispa en el aire. Y sin manos: lleva la cámara'); return; } M.objective = 'Vuelve al {Tábano}'; M.target = heli.position; M._goldTarget = heli; return; }
      M._goldTarget = null; off = 0; const p = heli.position, y = heli.y, sp = hyp(heli.velocity.x, heli.velocity.z);
      if (stage === 'fotos') {
        const f = FOTOS[i], v = V[i]; if (f.orbit) ang += f.orbit * dt; const c = Math.cos(ang), s = Math.sin(ang);
        win.x = v.x + (f.orbit ? f.off[0] * c + f.off[1] * s : f.off[0]); win.z = v.z + (f.orbit ? f.off[1] * c - f.off[0] * s : f.off[1]); win.lo = f.lo; win.hi = f.hi; win.r = f.r;
        const d = hyp(p.x - win.x, p.z - win.z), inR = d < f.r, inY = y > f.lo - 1 && y < f.hi, ok = inR && inY, quiet = sp < f.max; K.window(win, ok ? (quiet ? 2 : 1) : 0); M.target = win;
        if (d < 150) M._sayOnce('v' + i, f.say);
        if (d < 95) M._sayOnce('t' + i, [['Chispa', { 0: 'Dentro de la luz, y quieto. La inmobiliaria no tiembla.', 1: 'Cuidado con la antena. Y con el señor de la antena.', 2: 'Sígueme la ventana, que la palmera nos hace la competencia.', 3: 'Ventana pequeña. Aguanta la respiración. La mía ya la aguanto yo.', 4: 'Si bajas mucho, nos oyen. Y si nos oyen, saludan. Con pistola.' }[i]]]);
        if (ok && quiet) { exp += dt; blur = 0; } else { exp = Math.max(0, exp - dt * 0.35); if (ok && !quiet && (blur += dt) > 1.6) { blur = 0; talk.say('blur', 'Chispa', ['Movida. Ha salido una mancha con piscina.', '¡Frena! Esto no es una foto, es un estornudo.', 'Otra borrosa. Podría venderla como arte.'], 6); } }
        if (i === 4) {
          const q = table.position, dq = hyp(p.x - q.x, p.z - q.z); noise = clamp(noise + (y < 27 && dq < 70 || dq < 17 && y < 50 ? dt * 0.24 : -dt * 0.12), 0, 1); if (d < 60) guests();
          if (noise > 0.45) talk.say('ruido', 'Chispa', ['¡Sube, que se le mueve el flequillo a Valcárcel!', '¡Le ha volado la servilleta! ¡Arriba!'], 5);
          if (noise >= 1) { M._failStory('Han mirado hacia arriba y han saludado. Con la mano mala'); return; }
        }
        const need = !inR ? f.tip : y >= f.hi ? `{Baja} ${Math.ceil(y - f.hi)} m` : y < f.lo ? `{Sube} ${Math.ceil(f.lo - y)} m` : !quiet ? '{Frena}: sale movida' : '¡Quieto! {Disparando}';
        M.objective = i === 4 && noise > 0.05 ? `${need} · Ruido ${M._bar(noise, 5)}` : `Foto ${i + 1}/5 · ${need}` + (exp > 0.05 ? ` ${M._bar(exp / f.sec, 5)}` : '');
        if (exp >= f.sec) {
          exp = 0; const fov = lens(); album[i] = K.snap(_p0, _p1, fov, f.cap, [heli.object, P.object]);
          if (i === 4) {
            K.window(null); M._hideCps(); go('cena'); M.objective = ''; M.target = null;
            M._scene([
              ['Valcárcel', 'Esta ciudad tiene demasiada orilla, inspector. Y muy pocas entradas de garaje.'],
              ['Ramos', 'Yo solo digo que mis hombres no verán nada. Es lo que mejor hacen.'],
              ['Valcárcel', 'Pruebe la croqueta. La receta me la trajeron unos amigos de turquesa. Falta la segunda hoja, pero todo llega.'],
              ['Ramos', 'Está de miedo. ¿Y ese ruido?'],
              ['Valcárcel', 'Será el progreso. Siempre suena a helicóptero.'],
            ], () => {
              M._checkpoint('Rotativo Uno', { album: album.slice() }); i = 5; chaser(p.x - 130, p.z + 30); go('huida');
              M._sayNow([['Chispa', 'Ramos. Cenando con Valcárcel. Con servilleta de tela.'], ['Megafonía', '¡Atención, helicóptero de color gamba! ¡Aquí la policía! ¡Identifíquese o sonría!', 3400], ['Telmo', 'No estaban invitados.'], ['Chispa', '¡Métete entre las torres del centro! ¡Lo que no ven, no lo siguen!']]);
              G.hud?.help?.('Pon {edificios} entre su helicóptero y el tuyo hasta que te pierdan', 7000);
            }, { Valcárcel: boss, Ramos: ramos }, { pair: true });
            return;
          }
          M._say([['Chispa', ['¡La tengo! Y la misma sombrilla turquesa que en el catálogo de Valcárcel.', 'Clavada. Otra sombrilla turquesa. Se las regalan con el soborno.', '¡Preciosa! Banquero, bañador y sombrilla turquesa. Trío de ases.', 'Cuatro sombrillas iguales en cuatro jardines. Esto ya no es gusto, es contabilidad.'][i]]]);
          i++; garden(i); if (i === 3) M._checkpoint('La cuarta villa', { album: album.slice() }); if (i === 4) { dinner(); run.clock = { rate: G.time.hour < 18.4 ? 2.5 : 1, to: 18.95 }; }
        }
        if (heli.air.onGround && t > 5) talk.say('suelo', 'Chispa', ['Desde aquí solo veo seto. Seto y un gnomo.'], 14);
      } else if (stage === 'huida') {
        pursue(dt); K.window(null); const d = chop ? hyp(p.x - chop.position.x, p.z - chop.position.z) : 999; if (!chop) { hid = 9; }
        for (const q of [ramos, boss]) if (q && !q.removed && t > 6) M._drop(q);
        const tower = { x: -120, z: 27 }; M.target = hyp(p.x - tower.x, p.z - tower.z) > 260 ? tower : chop?.position || null; M._arrowTargets = null;
        M.objective = seen ? `Escóndete entre las {torres}` + (plate > 0.03 ? ` · Matrícula ${M._bar(plate, 5)}` : ` · ${Math.round(d)} m`) : `Te {pierden de vista} ${M._bar(hid / 6.5, 6)}`;
        if (t > 9) talk.say(seen ? 'mega' : 'busca', seen ? 'Megafonía' : 'Chispa', seen ? ['¡Deténgase en el arcén más próximo!', '¡Le estamos apuntando la matrícula! ¡Vaya más despacio, que mi compañero tiene mala letra!', '¡Última advertencia! ¡La anterior también era la última!', '¡Reduzca! ¡Que nos estamos mareando los dos!'] : ['Quieto detrás del edificio. Saluda a los de contabilidad.', 'Dan vueltas donde estábamos. Como mi exnovio.'], 9);
        if (plate >= 1) { M._failStory('Te han leído la matrícula. Y la marca de la camisa'); return; }
        if (hid >= 6.5) { go('playa'); M._checkpoint('La playa', { album: album.slice() }); if (chop) { A.autopilot(chop, [{ x: chop.position.x + 200, y: 200, z: -560, speed: 45 }, { x: chop.position.x, y: 240, z: -1000, speed: 55 }]); } M._sayNow([['Megafonía', 'Central, lo hemos perdido. Era del color del cielo. Del cielo a las siete.', 3200], ['Chispa', '¡Fuera! Marisol nos espera en la playa, al lado del paseo. Aterriza suave, que llevo los carretes en la boca.']]); }
      } else if (stage === 'playa') {
        if (!marisol && hyp(p.x - land.x, p.z - land.z) < 230) { marisol = M._spawnPed(land.x - 11, land.z + 3, { arch: 'business', look: M._looks('marisol'), heading: HP, idle: 'wave' }); }
        const d = hyp(p.x - land.x, p.z - land.z); M._cp(0, land.x, land.z, undefined, 6); M.target = land; M.objective = 'Aterriza en la {playa}, junto a Marisol' + (d < 90 ? ` · ${Math.round(heli.air.agl)} m` : '');
        if (heli.air.onGround && d < 34) {
          go('fin'); M.objective = ''; M.target = null; M._hideCps();
          M._fadeTo(() => { P.exitVehicle?.(true); if (!marisol || marisol.removed) marisol = M._spawnPed(land.x - 11, land.z + 3, { arch: 'business', look: M._looks('marisol'), heading: HP, idle: 'chat' }); N.unseatPed(chispa, land.x - 9.4, 0, land.z + 5.4); M._goto({ x: land.x - 8.8, z: land.z + 3, y: 0, heading: -HP }); M._pose(marisol, 'chat', P.position); M._pose(chispa, 'phone', P.position); M._fists(); K.sheet(album); }, {
            then: () => M._scene([
              ['Marisol', 'Cinco villas, cinco sombrillas y un inspector con la boca llena.'],
              ['Chispa', 'La última la he llamado «Bodegón con sinvergüenzas».'],
              ['Telmo', 'Y ahora ¿a quién se las damos? La policía es el que mastica.'],
              ['Marisol', 'No toda. Hay una teniente que devuelve los bolígrafos. Inés Quiroga. En esa comisaría la tienen por peligrosa.'],
            ], () => { const c = run.def.reward; M._passStory(c, [], `Fotos de familia · +${formatMoney(c)}`); }, { Marisol: marisol, Chispa: chispa }),
          });
        }
      }
    },
    cleanup() { if (chop && !chop.removed) { chop.driver = null; G.vehicles.remove(chop); } for (const q of [ramos, boss, chispa]) if (q && !q.removed) M._drop(q); K.clear(); },
  };
}

// ================================================================================================ 7 · La silla de Ramos
const MESAS = [ // desks of the upper floor of the station, where one stands in front of them (local) and what is on them
  { x: -5.6, z: 5.0, t: 'Tres tazas, tres cafés y un expediente que pone «Expediente». Aquí no es.' },
  { x: -2.2, z: 5.0, prop: 'plastico', t: 'Un cactus de plástico. Con el precio puesto. Este es el de Cifuentes.' },
  { x: 1.2, z: 5.0, t: 'Una foto de un barco y un cartel: «Vuelvo en cinco minutos». Tiene polvo.' },
  { x: -5.6, z: 8.6, t: 'Un crucigrama. «Persona que cobra dos veces, cinco letras». Ha escrito «artista».' },
  { x: -2.2, z: 8.6, t: 'Revistas de pesca. La papelera, más limpia que la mesa.' },
  { x: 1.2, z: 8.6, prop: 'cactus', ok: 1, t: 'Un cactus con una flor. Bolígrafos ordenados por colores. Es la mesa de alguien honrado.' },
];
const RONDAS = [ // [arch look], stops local x, z, heading, seconds
  { stops: [[-3.9, 6.7, HP, 2.2], [3.4, 6.7, HP, 2.6], [3.4, 11.4, PI, 1.4], [-3.9, 11.2, PI, 2.4]], v: 1.35 },
  { stops: [[5.4, 3.2, PI, 2.4], [5.4, 7.2, -HP, 2.6]], v: 1.2 },
];

function quiroga(M, run) {
  const G = M.G, I = G.interiors, N = G.npcs, K = G.story2.kit, W = G.world, talk = new Chatter(M, 8), out = M.places.m_quiroga, FL = { floor: 'planta' };
  const S = (x, z, h = 0, o) => I.spot('police', x, z, h, 0, o), desk = S(-0.3, 4.9, 0), lift = S(6.2, 6.9, 0), good = MESAS.find((m) => m.ok), DESK_Y = 0.76;
  let stage = '', t = 0, sus = 0, guards = [], uses = [], placed = !!run.from?.data.placed, q = 0, ramosP = null, alarm = false, said = 0, lady = null, wasWalk = G.player.walkMode, quit = 0, seenBy = null, arrive = 0, hint = 0;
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
    if (placed || M.choice || stage !== 'mesas') return; M._ask({ who: 'La mesa', text: m.t, options: [{ id: 'no', label: 'Seguir buscando' }, { id: 'si', label: 'Dejar aquí el sobre' }], onPick: (id) => {
      if (id !== 'si') return; if (!m.ok) { M._failStory(m.prop ? 'Era el cactus de plástico. Cifuentes ha vendido las fotos a una revista' : 'Has dejado las fotos en la mesa equivocada. Ya las usan de posavasos'); return; }
      placed = true; for (const u of uses.splice(0)) I.removeUse(u); const w = S(m.x - 0.1, m.z - 0.5, 0, FL); K.put('sobre', w.x, 1000 + DESK_Y, w.z, w.heading + 0.2); G.audio?.play?.('pickup'); M._checkpoint('El sobre', { placed: true }); go('baja');
      M._sayNow([['Telmo', 'Entregado. Ahora, a salir como quien ha venido a por un certificado.'], ['Ramos', '¿Quién ha dejado mi silla mirando a la pared?', 2600]]); boss();
    } });
  };
  const boss = () => { ramosP = cop([[2.9, 2.3, HP, 1.6], [-0.4, 6.7, PI, 2.6], [-6.9, 6.7, HP, 3.0], [-0.4, 6.7, 0, 1.8]], 1.45, { arch: 'business', look: look(G, 'ramos') }); if (ramosP) { ramosP.eye = 5.4; ramosP.ramos = true; ramosP.arrowY = 2.6; } };
  const busted = () => { // he has been seen
    if (alarm) return; if (!placed) { M._failStory('Te han visto husmeando. El sobre sigue en tu bolsillo y tú, en el calabozo'); return; }
    alarm = true; run.quiet = false; G.player.walkMode = false; K.cones.forEach((_, i) => K.cone(i, null)); go('corre'); G.audio?.play?.('bell', { volume: 1 }); G.police?.setWanted?.(2);
    M._sayNow([['Ramos', '¡EL DE LA CAMISA! ¡El del sol en la espalda! ¡Cerrad las puertas! ¿Quién tiene las llaves de las puertas?', 3800], ['Telmo', 'Ya salía. Salgo más deprisa y listo.']]);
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
    if (top && sus > 0.35) talk.say(seenBy.ramos ? 'ra' : 'ag', seenBy.ramos ? 'Ramos' : 'Agente', seenBy.ramos ? ['Esa camisa... ¿Dónde he visto yo un amanecer?', 'Eh. Usted. El de verano.'] : ['¿Usted es de mantenimiento o de arriba?', 'Oiga, ¿el lavabo no era abajo?', '¿Le conozco de algo? Tengo mucha memoria, pero mal ordenada.'], 5);
  };
  const bar = () => (sus > 0.02 ? ` · Sospecha ${M._bar(sus, 6)}` : '');
  return {
    intro: [
      ['Quiroga', 'Teniente Quiroga. No me salude, no me mire y no me haga reír. Somos dos desconocidos leyendo el mismo periódico.'],
      ['Telmo', 'No hay periódico.'],
      ['Quiroga', 'Pues eso. Si esas fotos entran por el registro, Ramos las pierde antes del café. Tienen que aparecer en mi mesa. Solas.'],
      ['Telmo', '¿Quiere que entre en la comisaría con las pruebas en el bolsillo?'],
      ['Quiroga', 'Por la puerta y con cara de trámite. Segunda planta. Mi mesa es la del cactus vivo. El de plástico es de Cifuentes, y Cifuentes vende hasta las grapas.'],
      ['Quiroga', 'Ande despacio. En esa casa solo corre el que ha hecho algo.'],
    ],
    start() {
      run.quiet = true; wasWalk = G.player.walkMode; M._fists();
      if (run.from?.name === 'El sobre') { placed = true; M._goto(S(1.2, 7.3, PI, FL)); upstairs(); go('baja'); return; }
      if (run.from?.name === 'Segunda planta') { M._goto(S(0, 1.7, 0, FL)); upstairs(); go('mesas'); return; }
      go('entra');
    },
    update(dt) {
      t += dt; talk.tick(dt); const P = G.player, sp = W.space?.id, inside = !!sp && sp.startsWith('police');
      if (run.data.shots && !alarm) { M._failStory('Has disparado dentro de una comisaría. Hasta los presos te han abucheado'); return; }
      if (!alarm && guards.some((p) => !p.alive || p.health < 160)) { if (placed) busted(); else { M._failStory('Pegar a un agente no es un trámite'); return; } }
      if (!alarm && inside !== !!P._calm) { P._calm = inside; P.walkMode = inside ? true : wasWalk; }
      if (stage === 'entra') {
        M.objective = 'Entra en la {Comisaría Central} y habla con el mostrador';
        if (M._goal(desk, { r: 1.5, foot: true })) {
          M._hideCps(); go('mostrador'); const c = I.room?.peds.find((p) => p.room?.name === 'Sargento Pardo'); run.cam = 1; if (c) { const x = P.position.x, z = P.position.z; P.heading = Math.atan2(c.position.x - x, c.position.z - z); const s = S(-2.6, 3.4), l = S(-0.6, 7.0); G.cameraRig?.setCinematic?.(new THREE.Vector3(s.x, 1001.9, s.z), new THREE.Vector3(l.x, 1001.25, l.z), 44, true); }
          M._ask({ who: 'Sargento Pardo', text: '«Buenas. Denuncias a la izquierda, croquetas a la derecha. ¿Usted qué trae?»', options: [{ id: 'a', label: 'Vengo a por un certificado de no haber hecho nada.' }, { id: 'b', label: 'Traigo unas fotos muy comprometedoras.' }, { id: 'c', label: 'Me han llamado de la segunda planta. No sé ni quién.' }], onPick: (id) => {
            run.cam = 0; G.cameraRig?.clearCinematic?.(); if (id === 'b') { q++; M._say([['Sargento Pardo', '¿De boda? A mí en las de boda siempre me cortan la cabeza. Suba, suba, y enséñeselas a alguien con tiempo.', 4200]]); sus = 0.25; } else M._say([['Sargento Pardo', id === 'a' ? 'De esos quedan pocos. Segunda planta. Coja el ascensor, que la escalera está detenida.' : 'Aquí llaman a la gente y luego se van a comer. Segunda planta, donde los cactus.', 4000]]);
            go('sube');
          } });
        }
      } else if (stage === 'sube') {
        M.objective = 'Coge el {ascensor} a la {planta 2}' + bar(); M._goal(S(1.2, 6.7, 0, FL), { r: 0.9 });
        if (sp === 'police@planta' && !I.busy) { M._hideCps(); upstairs(); go('mesas'); M._checkpoint('Segunda planta'); M._sayNow([['Telmo', 'Seis mesas. Una con cactus vivo. Tranquilo, Telmo: eres un señor que busca una firma.']]); G.hud?.help?.(`Evita los {conos}: es lo que ven. Andar no llama la atención; [${M._k('sprint')}], sí`, 7000); }
      } else if (stage === 'mesas') {
        if (sp !== 'police@planta') { if (!inside && !I.busy) { M._failStory('Has salido con las pruebas en el bolsillo'); return; } if (!I.busy) { K.clear(); go('sube'); } return; }
        M.objective = 'Busca la mesa del {cactus vivo}' + bar(); const g = S(0, 6.7, 0, FL); M.target = null; void g; M._hideCps(); if (!M.choice && t > 2) watch(dt);
      } else if (stage === 'baja') {
        if (sp === 'police@planta') {
          M.objective = `Vuelve al {ascensor} sin que te vea {Ramos}` + bar(); M._goal(S(0, 1.5, 0, FL), { r: 0.9, disc: true }); if (!M.choice && t > 3) watch(dt); if (ramosP) M._arrowTargets = [ramosP];
        } else if (sp === 'police') {
          if (said !== 9) { said = 9; M._arrowTargets = null; K.clear(); for (const p of guards) M._drop(p); guards = []; sus = Math.min(sus, 0.4); M._sayNow([['Sargento Pardo', '¿Ha encontrado lo que buscaba?', 2200], ['Telmo', 'He encontrado dónde dejarlo.', 2200]]); }
          M.objective = 'Sal por la {puerta}. Andando, como la gente decente'; M._goal(out, { r: 2 }); if (P.isSprinting) { quit += dt; if (quit > 0.7) { M._sayNow([['Sargento Pardo', '¡Eh! ¡Aquí no se corre desde lo del simulacro!']]); busted(); } }
        } else if (!inside && !I.busy) { go('fuera'); }
      } else if (stage === 'corre') {
        const w = G.police?.wanted || 0; M._arrowTargets = null; if (inside) { M.objective = '¡{Sal} de la comisaría!'; M._goal(sp === 'police' ? out : S(0, 1.5, 0, FL), { r: 0.9 }); return; }
        M.objective = w > 0 ? 'Pierde a la {policía} antes de ver a Quiroga' : 'Vuelve con {Quiroga}'; M.target = w > 0 ? null : out; M._hideCps(); if (w > 0 && t > 14) talk.say('fuga', 'Quiroga', ['Por la emisora dicen «varón, veraniego». No es muy útil. Siga corriendo.', 'La Espuma está abierta y nadie mira dentro. Es un consejo, no una orden.'], 20);
        if (!w) go('fuera');
      } else if (stage === 'fuera') {
        M.objective = 'Vuelve con {Quiroga}'; if ((G.police?.wanted || 0) > 0 && alarm) { go('corre'); return; }
        if (!lady && hyp(P.position.x - out.x, P.position.z - out.z) < 90) { const h = out.heading || 0; lady = M._spawnPed(out.x + Math.sin(h) * 1.9, out.z + Math.cos(h) * 1.9, { arch: 'business', look: look(G, 'quiroga'), heading: h + PI, idle: 'text' }); }
        if (M._goal(out, { r: 2.4 }) && lady) {
          go('fin'); M._hideCps(); M.objective = ''; M.target = null; const calm = !alarm, pay = run.def.reward + (calm ? 1000 : 0); if (P.vehicle) P.exitVehicle?.(true); M._goto({ x: out.x, z: out.z, y: 0, heading: out.heading }); M._pose(lady, 'chat', out);
          M._scene([
            ['Quiroga', calm ? 'Ha salido andando. Llevo doce años aquí y no lo he visto hacer nunca.' : 'Se ha oído la alarma hasta en la emisora de boleros. Pero el sobre está en su sitio.'],
            ['Quiroga', 'Asuntos Internos acaba de subir. Han encontrado a Ramos en mi mesa, con la foto en una mano y una croqueta en la otra.'],
            ['Telmo', '¿Y qué ha dicho?'],
            ['Quiroga', 'Que era un montaje. La croqueta no la ha soltado. Desde mañana dirige el tráfico en el cruce del puerto. Y yo, su despacho.'],
            ['Telmo', '¿Y Valcárcel?'],
            ['Quiroga', 'Ese tiene abogados hasta en la sopa. Para ese necesito un poco más de prisa y un poco menos de papel. No me ha oído decirlo.'],
          ], () => M._passStory(pay, [], `La silla de Ramos · +${formatMoney(pay)}${calm ? ' · Sin hacer ruido' : ''}`), { Quiroga: lady });
        }
      }
    },
    cleanup() { G.player.walkMode = wasWalk; G.player._calm = false; for (const u of uses) I.removeUse(u); for (const u of I.room?.uses || []) if (u.label === 'mirar el ordenador') u.hidden = false; for (const p of guards) M._drop(p); if (run.cam) run.cam = 1; K.clear(); },
  };
}

// ================================================================================================ 8 · Correo nocturno
const RADAR = 40;                                                             // metres: above this the airport sees him
const FLARES = [{ x: 528, z: 250 }, { x: 540, z: 70 }, { x: 528, z: -110 }];  // the boathouse is at z 10
// a crate under its little parachute: same numbers for the fall and for the mark that shows where it would fall now
const drift = (c, dt) => { const k = Math.exp(-0.55 * dt); c.vx *= k; c.vz *= k; c.vy = Math.max(-8.5, c.vy - 9.8 * dt); c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; };

function carga(M, run) {
  const G = M.G, A = G.aircraft, N = G.npcs, K = G.story2.kit, W = G.world, talk = new Chatter(M, 9), R = AIRPORT.runway, boat = M.boat;
  let stage = '', t = 0, plane = null, baldo = null, tito = null, done = run.from?.data.done?.slice() || [false, false, false], left = run.from?.data.left ?? 5, radar = 0, off = 0, hold = 0, load = 0, bx = 470, bz = 10, bh = HP, wait = 0, spark = 0, queue = [], lit = [], gone = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, falls = [], sim = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const flares = () => { for (const m of lit) m.visible = false; lit = FLARES.map((f, i) => (done[i] ? null : K.put('bengala', f.x, -0.25, f.z))).filter(Boolean); };
  const crew = (x, z, h) => { for (const p of [baldo, tito]) M._drop(p); baldo = M._spawnPed(x, z, { arch: 'elder', look: look(G, 'baldo'), heading: h, idle: 'wave' }); tito = M._spawnPed(x + 1.6, z + 0.5, { arch: 'worker', look: M._looks('tito'), heading: h, idle: 'armsCrossed' }); };
  const runway = () => { for (const m of lit) m.visible = false; lit = []; for (let i = 0; i < 6; i++) for (const s of [-1, 1]) lit.push(K.put('bengala', 330 - i * 62, 0, R.z + s * 13)); };
  const drop = () => {
    if (load > 0 || left <= 0) return; load = 1.2; left--; const v = plane, c = { x: v.position.x, y: v.y - 0.6, z: v.position.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z, t: 0 }; c.box = K.put('caja', c.x, c.y, c.z, v.heading); c.top = K.put('tela', c.x, c.y + 0.6, c.z, 0); c.top.scale.setScalar(0.1); falls.push(c); G.audio?.play?.('chute', { volume: 0.8 });
  };
  const splash = (c) => {
    c.top.visible = false; c.box.position.y = -0.35; c.box.rotation.z = 0.12; G.combat?._splash?.(new THREE.Vector3(c.x, 0, c.z), 1.4); M.burst.emit(c.x, 0.3, c.z, 40, '#e8fbff', 6, 5); G.audio?.play?.('splash', { position: { x: c.x, y: 0, z: c.z }, volume: 1 });
    let b = -1, bd = 1e9; FLARES.forEach((f, i) => { const d = hyp(f.x - c.x, f.z - c.z); if (!done[i] && d < bd) { bd = d; b = i; } }); const need = done.filter((q) => !q).length;
    if (b >= 0 && bd < 32) {
      done[b] = true; const n = 3 - need + 1; flares(); queue.push(c); G.audio?.play?.('checkpoint'); M.burst.emit(c.x, 2, c.z, 40, '#ffd23f', 9, 6); G.hud?.notify?.(`${bd < 12 ? '¡En la bengala!' : 'Entregada'} {${n}/3} · a ${Math.round(bd)} m`, 2600);
      M._say([['Gordo Ruiz', bd < 12 ? ['¡Me ha salpicado el bocadillo! ¡Qué puntería, qué desgracia!', '¡Otra! ¡Esta casi me la pones en el regazo!', '¡Tercera! ¡Me acabo este de atún y voy!'][n - 1] : ['La veo, la veo. Voy en cuanto termine este bocadillo.', 'Esta pesa. Será la del dinero. O la de los bocadillos de repuesto.', 'Tres de tres. Bueno, tres de dos y media: una venía mojada.'][n - 1]]]);
      if (n < 3) M._checkpoint(n === 1 ? 'Una entregada' : 'Dos entregadas', { done: done.slice(), left });
    } else { G.audio?.play?.('fail', { volume: 0.4 }); M._say([['Gordo Ruiz', pick(['Esa se la han quedado los calamares. Pero venían apuntadas dos de más.', '¡Lejos! ¡Yo remo, pero no tanto!', 'Ha caído en el mar de al lado. ¿Era la de los bocadillos?'])]]); if (left < done.filter((q) => !q).length) gone = 1.6; }
  };
  // the high-wing plane has no use for the horn button on a touch screen: it is lent to the crates while there are any
  let lent = 0; const button = (on) => { const e = document.querySelector('#touch [data-act=horn]'); if (!e || !on && !lent) return; lent = on ? 1 : 0; e.style.display = on ? '' : 'none'; const w = e.querySelector('span'); if (w) w.textContent = on ? 'CAJA' : 'CLAXON'; };
  const boatStep = (dt) => { // Gordo Ruiz goes for each crate, one sandwich late
    if (hyp(bx - G.player.position.x, bz - G.player.position.z) > 900) return; const c = queue[0]; let tx = 486, tz = 10; if (c) { if (!c.w) { c.w = 1; wait = 3; } if ((wait -= dt) > 0) { tx = bx; tz = bz; } else { tx = c.x; tz = c.z; } }
    const dx = tx - bx, dz = tz - bz, d = hyp(dx, dz); if (d > 2.5) { bh += wrapAngle(Math.atan2(dx, dz) - bh) * Math.min(1, dt * 1.8); const s = Math.min(15, d * 0.6 + 2); bx += Math.sin(bh) * s * dt; bz += Math.cos(bh) * s * dt; } else if (c && wait <= 0) { c.box.visible = false; queue.shift(); G.audio?.play?.('pickup', { volume: 0.6 }); }
    boat.visible = true; boat.position.set(bx, -0.45 + Math.sin(run.t * 2) * 0.07, bz); boat.rotation.set(d > 6 ? -0.07 : 0, bh, Math.sin(run.t * 1.3) * 0.04);
  };
  const fly = (x, y, z, h, sp) => { const v = M._spawnVeh('avioneta', x, z, h, { y, heading: h, livery: 0 }); if (!v) return null; A.launch(v, { speed: sp }); M._board(v); G.cameraRig?.snapBehind?.(); return v; };
  return {
    guests: { Tito: () => ({ arch: 'worker', look: M._looks('tito'), idle: 'armsCrossed' }) },
    intro: [
      ['Baldo', 'Las fotos han puesto nerviosa a la ciudad. El dinero tiene que irse esta noche, y no puede irse por la puerta.'],
      ['Tito', 'Cinco cajas, paracaídas incluido. Tres llevan el dinero. Las otras dos son bocadillos, por si el Gordo se pone difícil.'],
      ['Telmo', '¿Y cuáles son cuáles?'],
      ['Tito', 'Las etiqueté yo. Con lápiz. Se ha borrado.'],
      ['Baldo', 'Vuela bajo, pegado a la costa. Por debajo de cuarenta metros la torre no ve nada. Por encima ve hasta gaviotas, y las multa.'],
      ['Baldo', 'El Gordo Ruiz te espera con la lancha y tres bengalas. Suelta una caja en cada una. Y no te comas el mar, que está muy salado.'],
    ],
    start() {
      run.quiet = true; G.time.hour = 23.2; run.clock = { rate: 0.15 }; const cp = run.from?.name; run.data.shots = 0;
      if (cp === 'La vuelta') { plane = fly(560, 34, 330, 0.1, 42); runway(); crew(110, 978, 0); go('vuelta'); return; }
      if (cp) { const f = FLARES[0], n = done.findIndex((q) => !q); plane = fly(f.x + 10, 28, FLARES[n].z + 520, PI, 42); flares(); go('entrega'); return; }
      M._fadeTo(() => { plane = M._aircraftAt('P1', 'avioneta'); if (!plane) return; plane.position.set(-300, 0, R.z); plane.heading = HP; plane.fs.h = HP; A._quat?.(plane); plane.y = 0; M._goto({ x: -298, z: R.z - 5.5, y: 0, heading: 0 }); crew(-292, R.z - 8, PI); flares(); }, { hour: 23.2, title: 'CORREO NOCTURNO', sub: 'Luces apagadas, tripulación despierta. Más o menos', then: () => { go('sube'); M._say([['Tito', 'Cargada y sin luces. Si alguien pregunta, es una cortacésped.']]); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player, v = plane; load = Math.max(0, load - dt);
      if (!M._vehOk(v)) { M._failStory(v?.sinking || W.isWater(v?.position.x, v?.position.z) ? 'La Garza ha aprendido a nadar. Mal' : 'El correo ha llegado, pero todo junto y al mismo sitio'); return; }
      const a = v.air, inn = M._playerIn(v), p = v.position; boatStep(dt);
      for (let i = falls.length - 1; i >= 0; i--) { const c = falls[i]; c.t += dt; drift(c, dt); c.box.position.set(c.x, c.y, c.z); c.top.position.set(c.x, c.y + 0.6, c.z); c.top.scale.setScalar(clamp(c.t * 1.6, 0.1, 1)); const sea = W.isWater(c.x, c.z), g = sea ? 0 : roofUnder(W, c.x, c.z); if (c.y <= g) { falls.splice(i, 1); c.y = g; splash(c); } }
      if (gone > 0 && (gone -= dt) <= 0) { M._failStory('No quedan cajas para tantas bengalas. El Gordo cena por todos'); return; }
      if (!inn) {
        if (stage !== 'sube') { off += dt; if (!a.onGround || off > 25) { M._failStory('Has saltado del correo. El sello no cubre eso'); return; } }
        M.objective = 'Sube a la {Garza 2}'; M.target = p; M._goldTarget = v; M._hideCps(); return;
      }
      M._goldTarget = null; off = 0;
      const near = p.x > -480 && p.x < 480 && p.z > 760, y = v.y; // the tower
      if (!a.onGround && y > RADAR && stage !== 'sube') { radar = Math.min(1, radar + dt * clamp(0.07 + (y - RADAR) / 40 * 0.16, 0, 0.4)); if (y > RADAR + 3) talk.say('radar', 'Torre', ['Eh... veo un puntito. ¿Alguien ha pedido un puntito?', 'Puntito sin identificar, ¿es usted una gaviota? Las gaviotas cotizan aparte.', 'Voy a despertar a mi jefe. Si sigue ahí arriba, lo despierto.', 'Última oportunidad, gaviota.'], 7); } else radar = Math.max(0, radar - dt * 0.09);
      if (radar >= 1) { M._failStory('La torre ha visto una gaviota con matrícula y ha llamado a la policía'); return; }
      const alt = `${Math.round(y)}/${RADAR} m` + (radar > 0.02 ? ` · Radar ${M._bar(radar, 5)}` : '');
      if (stage === 'sube') {
        M.objective = 'Despega hacia el {mar} sin luces'; M.target = { x: 440, z: R.z };
        if (!a.onGround && a.agl > 6) { go('entrega'); M._checkpoint('En el aire', { done, left }); M._sayNow([['Baldo', `Bien. Gira a la izquierda sobre el agua y no subas de ${RADAR}. Las cajas se sueltan con {${M._k('caja')}}.`], ['Gordo Ruiz', 'Aquí el Gordo. Tres bengalas encendidas y un bocadillo empezado. Cuando quieras.']]); G.hud?.help?.(`[${M._k('caja')}] suelta una caja. El {círculo rosa} es donde caería ahora mismo`, 9000); }
      } else if (stage === 'entrega') {
        if (!lent || t % 1 < dt) button(true); if (G.input?.action?.('horn')) drop();
        let b = -1, bd = 1e9; const fx = Math.sin(v.heading), fz = Math.cos(v.heading); FLARES.forEach((f, i) => { if (done[i]) return; const dx = f.x - p.x, dz = f.z - p.z, d = hyp(dx, dz) + (dx * fx + dz * fz < -20 ? 400 : 0); if (d < bd) { bd = d; b = i; } });
        const f = FLARES[b]; if (f) {
          M.target = f; M._cp(0, f.x, f.z, '#ff3048', 12, 0.2);
          Object.assign(sim, { x: p.x, y: y - 0.6, z: p.z, vx: v.velocity.x, vy: Math.min(0, v.vy) - 1, vz: v.velocity.z }); for (let i = 0; i < 120 && sim.y > 0; i++) drift(sim, 0.066); const d = hyp(sim.x - f.x, sim.z - f.z), on = d < 14; M._cp(1, sim.x, sim.z, on ? '#3ddc84' : '#ff3d8b', 5, 0.3);
          M.objective = (on ? `¡AHORA! Suelta con {${M._k('caja')}}` : `{Bengala} ${done.filter(Boolean).length + 1}/3 · Cajas ${left}`) + ` · ${alt}`;
          if ((spark -= dt) <= 0) { spark = 0.12; for (const [i, q] of FLARES.entries()) if (!done[i]) M.burst.emit(q.x, 1.1, q.z, 3, '#ff6a3d', 2.2, 5); }
          if (bd < 240 && bd > 60) talk.say('cerca', 'Gordo Ruiz', ['¡Te oigo! ¡O es mi estómago!', '¡A tu derecha hay agua! ¡A la izquierda también!'], 16);
        }
        if (y < 7 && !a.onGround && W.isWater(p.x, p.z)) talk.say('bajo', 'Baldo', ['¡Que mojas las ruedas! ¡Sube un palmo, que las sardinas también se asustan!', '¡Eso que oyes es espuma!'], 7);
        if (done.every(Boolean) && !falls.length) { M._hideCps(); button(false); go('vuelta'); M._checkpoint('La vuelta', { done, left }); runway(); crew(110, 978, 0); M._sayNow([['Gordo Ruiz', 'Las tres a bordo. Abro una... Dinero. Otra... Dinero. La tercera... más dinero. Qué disgusto: yo venía por el jamón.'], ['Baldo', 'A casa, hijo. Tito te ha marcado con bengalas el trozo de pista que la torre no mira. Entra por el mar y no mires a la torre a los ojos.']]); }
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
              ['Tito', 'El Gordo ya está en alta mar. Dice que el dinero flota y que echa de menos los bocadillos.'],
              ['Telmo', left ? `Me ha sobrado carga. ${left === 1 ? 'Una caja' : 'Dos cajas'}.` : 'No me ha sobrado ni una caja.'],
              ['Baldo', left ? 'Ábrela. ¿De atún? Ay, hijo. Entonces el Gordo tiene razón: le hemos mandado todo el dinero.' : 'Mejor. Lo que sobra en un avión siempre acaba siendo una pieza.'],
              ['Telmo', 'Veinticinco mil dólares por correo aéreo. Mi madre estaría orgullosa.'],
              ['Baldo', 'Y el loro también. Él siempre volvía con las cajas.'],
            ], () => { const bonus = left * 400; M._passStory(run.def.reward + bonus, [], `Correo nocturno · +${formatMoney(run.def.reward + bonus)}${left ? ' · Buena puntería' : ''}`); }, { Baldo: baldo, Tito: tito }),
          });
        }
      }
    },
    cleanup() { button(false); if (G.player.vehicle !== plane || !plane) { const e = document.querySelector('#touch [data-act=horn]'); if (e) e.style.display = ''; } boat.visible = false; for (const c of falls) c.box.visible = c.top.visible = false; K.clear(); if (plane && !plane.removed) plane.missionCar = false; },
  };
}

// ================================================================================================ 9 · Salida internacional
const FUGA = [[240, 240], [240, 320], [240, 400], [240, 480], [240, 560], [240, 640], [240, 706], [264, 724], [265, 745], [265, 790], [250, 806], [205, 822], [120, 838], [66, 846]]; // from downtown through the gate to the jet
const TAXI = [{ x: 40, z: 912 }, { x: 22, z: 940 }, { x: -20, z: 946 }, { x: -200, z: 946 }, { x: -380, z: 946 }, { x: -409, z: 958 }, { x: -410, z: 984 }, { x: -392, z: 1000 }];

function pista(M, run) {
  const G = M.G, V = G.vehicles, W = G.world, A = G.aircraft, N = G.npcs, talk = new Chatter(M, 9);
  let stage = '', t = 0, limo = null, wi = 1, escort = [], jet = null, boss = null, far = 0, nerve = 0, guards = [], halted = false, off = 0, sp0 = null, lady = null, car2 = null, said = 0, honk = 0, rolling = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, car = () => G.player.vehicle;
  const lane = (i) => { const p = FUGA[i], q = FUGA[Math.min(FUGA.length - 1, i + 1)], o = FUGA[Math.max(0, i - 1)], a = Math.atan2(q[0] - o[0], q[1] - o[1]), k = i < 7 ? 3.2 : 0; return { x: p[0] - Math.cos(a) * k, z: p[1] + Math.sin(a) * k }; };
  const drive = (v, dt) => { // the armoured saloon: a fixed route, never late, never lost
    const q = lane(Math.min(wi, FUGA.length - 1)), d = hyp(v.position.x - q.x, v.position.z - q.z), me = M._ppos(), gap = hyp(me.x - v.position.x, me.z - v.position.z); if (d < (wi > 6 ? 8 : 15) && wi < FUGA.length - 1) wi++;
    const last = wi >= FUGA.length - 1; if (last && d < 9) { v.ctrl.accel = 0; v.ctrl.brake = 1; v.ctrl.handbrake = true; v.arrived = Math.abs(v.speed) < 2; return; }
    const cruise = wi > 6 ? (wi < 9 ? 12 : 17) : stage === 'convoy' ? clamp(27 - (gap - 60) * 0.12, 15, 25) : 17; V.driveToward(v, q.x, q.z, dt, { maxSpeed: cruise, aggressive: true });
  };
  const convoy = (i0) => {
    wi = i0 + 1; const p = lane(i0), q = lane(i0 + 1), h = Math.atan2(q.x - p.x, q.z - p.z); limo = M._spawnVeh('sedan', p.x, p.z, h, { color: '#f7f3e8', driver: 'script', locked: true }); if (!limo) return; limo.name = limo.model = 'Berlina Valcárcel'; limo.arrowY = 2.6; limo.autopilot = drive; limo.mass = 3600;
    for (const k of [1, 2]) { const c = M._spawnVeh('suv', p.x - Math.sin(h) * 9 * k, p.z - Math.cos(h) * 9 * k, h, { color: TEAL, driver: 'ai', aiMode: 'none' }); if (c) { c.follow = k; escort.push(c); } }
  };
  const guard = (dt) => { // the escorts hold their place behind the saloon until Telmo gets near, then they ram
    const me = G.player.vehicle || G.player, mp = M._ppos(); for (const c of escort) { if (!M._vehOk(c) || c.driver !== 'ai') continue; const d = hyp(mp.x - c.position.x, mp.z - c.position.z); if (d < 34 && t > 2 || c.angry) { if (!c.angry) { c.angry = 1; if (escort.filter((q) => q.angry).length === 1) M._say([['Tiburón', '¡Es el de la camisa! ¡Apartadlo! ¡Con el coche, no con argumentos!', 2600]]); } c.ai.mode = 'chase'; c.ai.target = me; } else { const h = limo.heading; V.driveToward(c, limo.position.x - Math.sin(h) * 9 * c.follow, limo.position.z - Math.cos(h) * 9 * c.follow, dt, { maxSpeed: Math.max(6, limo.speed + 5) }); } }
  };
  const theJet = () => { jet = M._aircraftAt('J1', 'reactor'); if (jet) { jet.name = 'Marabú R de Valcárcel'; jet.arrowY = 5.5; jet.locked = true; jet.driver = 'script'; } };
  const taxi = (from = 0) => { if (!jet) return; const L = TAXI.slice(from).map((p) => ({ ...p, y: 0, speed: 9.5 })); L.push({ x: 60, y: 14, z: AIRPORT.runway.z, speed: 72 }, { x: 900, y: 150, z: AIRPORT.runway.z, speed: 95 }, { x: 2200, y: 300, z: 900, speed: 110 }); A.autopilot(jet, L); sp0 = null; };
  const halt = (on) => { const a = jet?.ap; if (!a || on === halted) return; halted = on; for (const p of a.path) { if (p.s0 === undefined) p.s0 = p.speed; p.speed = on ? 0.01 : p.s0; } };
  // is Telmo standing in the way? His car within 24 m of the nose, or himself (he does look small)
  const inWay = () => { const me = M._ppos(), h = jet.heading, dx = me.x - jet.position.x, dz = me.z - jet.position.z, f = dx * Math.sin(h) + dz * Math.cos(h), s = Math.abs(dx * Math.cos(h) - dz * Math.sin(h)), v = car(); return f > 4 && f < (v ? 30 : 20) && s < (v ? 6.5 : 4) && !(v?.air && !v.air.onGround); };
  const surrender = () => { // guards jump out, then Valcárcel
    halt(true); go('escolta'); M._checkpoint('Los guardaespaldas', { x: jet.position.x, z: jet.position.z, h: jet.heading }); bodyguards();
    M._sayNow([['Piloto', 'Señor, yo cobro por volar. Esto es atropellar, y no está en el convenio.'], ['Valcárcel', '¡Quitádmelo de delante! ¡Con dinero no: con lo otro!']]);
  };
  const bodyguards = () => {
    const h = jet.heading, c = Math.cos(h), s = Math.sin(h), at = (l, f) => ({ x: jet.position.x + c * l + s * f, z: jet.position.z - s * l + c * f }); G.audio?.play?.('door', { position: jet.position, volume: 1 });
    guards = [[4.2, 4, 'pistol'], [5.4, 1, 'pistol'], [-4.6, 2, 'smg']].map(([l, f, w]) => { const p = at(l, f), g = M._spawnPed(p.x, p.z, { kind: 'gang', weapon: w, health: 95, heading: h }); if (g) { g.arrowY = 2.5; M._hostile(g); } return g; }).filter(Boolean);
    for (const e of escort) if (e && !e.removed) { e.ai.target = null; e.ai.mode = 'park'; }
    { const B = G.combat, w = B?.weapons, n = w ? Object.entries(w).reduce((k, [id, q]) => k + (id === 'fist' || id === 'grenade' ? 0 : (q.ammo || 0) + (q.clip || 0)), 0) : 99; if (n < 48) { const had = !!w.pistol; B.give('pistol', 60 - n); if (B.current === 'fist' || !had) B.select('pistol', true); G.hud?.notify?.(had ? 'En la guantera había {munición}' : 'En la guantera había una {Palmera 9}', 2600); } }
  };
  return {
    intro: [
      ['Marisol', 'Valcárcel ha leído los periódicos. Ha pedido las maletas, el pasaporte y su jet, por ese orden.'],
      ['Telmo', '¿Cuánto tiempo tenemos?'],
      ['Marisol', 'Lo que tarde en cruzar la ciudad con dos coches de Tiburones. Baja por la avenida hacia el aeropuerto ahora mismo.'],
      ['Marisol', 'Quiroga viene de camino con los papeles, pero los papeles van en segunda. Tú solo tienes que evitar que despegue.'],
      ['Telmo', '¿Y cómo se para un avión?'],
      ['Marisol', 'Como todo en esta ciudad, Telmo. Poniéndose delante.'],
    ],
    start() {
      run.quiet = true; daylight(G, 7, 18.4, 16.5); const cp = run.from; theJet();
      if (cp?.name === 'La pista') { const c = M._spawnVeh('muscle', 200, 822, -HP, { color: '#ff3d8b' }); M._goto({ x: 204, z: 818, y: 0, heading: -HP }); if (c) M._board(c); limo = M._spawnVeh('sedan', 66, 846, -HP, { color: '#f7f3e8', locked: true }); taxi(0); go('jet'); return; }
      if (cp?.name === 'Los guardaespaldas') { const q = cp.data; jet.position.set(q.x, 0, q.z); jet.heading = q.h; jet.fs.h = q.h; A._quat?.(jet); taxi(3); halt(true); const s = Math.sin(q.h), c = Math.cos(q.h); const w = M._spawnVeh('muscle', q.x + s * 21, q.z + c * 21, q.h + HP, { color: '#ff3d8b' }); void w; M._goto({ x: q.x + s * 24.5, z: q.z + c * 24.5, y: 0, heading: q.h + PI }); go('escolta'); bodyguards(); return; }
      const pp = M._ppos(); let i0 = 0; void pp; convoy(i0); go('sale'); M._say([['Marisol', 'Berlina color crema, matrícula «OV 1». La modestia le viene de familia.']]);
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player, me = M._ppos();
      if (jet && !M._vehOk(jet)) { M._failStory('Había que parar el avión, no reciclarlo'); return; }
      if (jet && jet.y > 2.5) { M._failStory('Valcárcel ya es un punto en el cielo. Y saluda'); return; }
      if (stage === 'sale' || stage === 'convoy') {
        if (!limo || limo.removed) { M._failStory('Has perdido el convoy'); return; }
        limo.health = Math.max(limo.health, 700); guard(dt); const d = hyp(me.x - limo.position.x, me.z - limo.position.z); M.target = limo.position; M._goldTarget = limo; M._arrowTargets = escort.filter((c) => c.angry && M._vehOk(c));
        if (stage === 'sale') { M.objective = car() ? 'Alcanza la {berlina} de Valcárcel' : 'Coge un {coche}: Valcárcel huye'; if (d < 85 && car()) { go('convoy'); M._sayNow([['Telmo', 'Los tengo. Van con prisa y sin intermitente.'], ['Marisol', 'La berlina está blindada. No la vas a parar: tienes que llegar con ella al aeropuerto. Pégate.']]); } }
        else { M.objective = `Sigue a la {berlina} hasta el aeropuerto`; far = d > 230 ? far + dt : Math.max(0, far - dt * 2); if (far > 1) M.objective = `¡Se te escapa! Alcanza la {berlina}`; if (far > 16 || d > 520) { M._failStory('La berlina se ha perdido entre las palmeras. El jet, después'); return; } if (t > 14) talk.say('chase', 'Valcárcel', ['¿Quién es ese? ¿Le debo dinero? ¿Me lo debe él?', 'Le compro el coche. Le compro la calle. ¡Cómprenle algo!'], 15); }
        if (limo.position.z > 735) { if (stage === 'sale' && d > 400) { M._failStory('Cuando has llegado, el jet ya olía a despegue'); return; } if (!said) { said = 1; M._sayNow([['Vigilante', '¡Eh! ¡La barrera! ¡Que la pinté el lunes!', 2200], ['Marisol', 'Está en el aeropuerto. Va hacia el jet blanco. ¡Que no llegue a la pista!']]); } }
        if (limo.arrived || limo.position.z > 800 && limo.position.x < 85) {
          if (d > 330) { M._failStory('Cuando has llegado, el jet ya olía a despegue'); return; }
          M._goldTarget = null; limo.autopilot = null; limo.driver = null; limo.ai.mode = 'park'; const h = jet.heading, dr = { x: jet.position.x + Math.cos(h) * 2.4 + Math.sin(h) * 2.6, z: jet.position.z - Math.sin(h) * 2.4 + Math.cos(h) * 2.6 };
          boss = M._spawnPed(limo.position.x - 1.5, limo.position.z + 2.2, { arch: 'business', look: look(G, 'valcarcel'), health: 400 }); if (boss) M._runPath(boss, [{ x: dr.x + 1, z: dr.z, r: 1.6 }], { speed: 6.2, onEnd: () => { G.audio?.play?.('door', { position: jet.position, volume: 1 }); M._drop(boss); boss = null; } });
          go('sube'); M._say([['Valcárcel', '¡Arranque! ¡Las maletas que las traiga la conciencia!', 2600]]);
        }
      } else if (stage === 'sube') {
        guard(dt); M.objective = 'Llega al {jet} antes de que se mueva'; M.target = jet.position; M._goldTarget = jet; if (boss && !boss.alive) { M._failStory('A Valcárcel lo querían vivo. Los jueces, sobre todo'); return; }
        if (!boss || t > 9) { if (boss) { M._drop(boss); boss = null; } taxi(0); go('jet'); M._checkpoint('La pista'); G.hud?.help?.('Ponte {delante del morro} y no te quites hasta que el piloto se rinda', 7000); }
      } else if (stage === 'jet') {
        guard(dt); const d = hyp(me.x - jet.position.x, me.z - jet.position.z), way = inWay(); M.target = jet.position; M._goldTarget = jet; M._arrowTargets = escort.filter((c) => c.angry && M._vehOk(c)); rolling += dt;
        const onRwy = jet.position.z > 990; if (way && !(onRwy && jet.velocity.length() > 16)) { halt(true); nerve += Math.abs(car()?.speed || 0) < 5 ? dt / 5.5 : 0; if ((honk -= dt) <= 0) { honk = 2.4; G.audio?.play?.('horn', { position: jet.position, volume: 1, pitch: 0.6 }); } } else { if (halted) halt(false); nerve = Math.max(0, nerve - dt * 0.12); }
        M.objective = way ? `¡No te muevas! El piloto duda ${M._bar(nerve, 7)}` : d < 45 ? 'Ponte {delante del morro} del jet' : onRwy ? `¡Va a {despegar}! Córtale el paso` : `Bloquea el {jet} antes de la pista`;
        if (nerve > 0.3) M._sayOnce('n1', [['Piloto', 'Torre, tengo una camisa delante. Repito: una camisa con un sol.', 2800]]); if (nerve > 0.65) M._sayOnce('n2', [['Valcárcel', '¡Pase por encima!', 1500], ['Piloto', 'Es un avión, señor, no un tractor.', 2000]]);
        if (d > 160) talk.say('lejos', 'Marisol', ['¡Rueda hacia el oeste! ¡Córtale por la hierba!', 'Si llega a la pista, adiós ciudad. ¡Corre!'], 12);
        if (nerve >= 1) surrender();
      } else if (stage === 'escolta') {
        halt(true); const live = guards.filter((g) => g.alive && !g.removed); M._goldTarget = null; M._arrowTargets = live; M.target = live[0]?.position || jet.position; M.objective = `Quítate de encima a los {guardaespaldas} (${guards.length - live.length}/${guards.length})`;
        off = hyp(me.x - jet.position.x, me.z - jet.position.z) > 130 ? off + dt : 0; if (off > 4) { M._failStory('Te has ido y el jet, también'); return; }
        if (!live.length && t > 1.5) {
          go('fin'); M.objective = ''; M.target = null; M._arrowTargets = null; const h = jet.heading, s = Math.sin(h), c = Math.cos(h), o = { x: jet.position.x + c * 5.2 + s * 5, z: jet.position.z - s * 5.2 + c * 5 };
          M._fadeTo(() => {
            if (P.vehicle) P.exitVehicle?.(true); G.police?.clear?.(true); for (const g of guards) M._drop(g); M._fists(); M._goto({ x: o.x + s * 1.2, z: o.z + c * 1.2, y: 0, heading: h + PI }); boss = M._spawnPed(o.x - s * 1.1, o.z - c * 1.1, { arch: 'business', look: look(G, 'valcarcel'), heading: h, idle: 'handsUp', health: 500 }); if (boss) N.faceTo(boss, P.position.x, P.position.z);
            car2 = M._spawnVeh('police', o.x + c * 9 + s * 3, o.z - s * 9 + c * 3, h + PI, { isPolice: true, driver: null, locked: true }); if (car2) { car2.sirenOn = true; car2.ai.mode = 'park'; }
          }, { then: () => { const cast = { Valcárcel: boss }; M._scene([
            ['Valcárcel', 'Bravo. Un hombre, un coche y ninguna idea. Hablemos de cifras. ¿Qué quiere? ¿El club? ¿El puerto? Le doy la ciudad entera, con llaves.'],
          ], () => { run.cam = 1; const f = boss.position; G.cameraRig?.setCinematic?.(new THREE.Vector3(f.x + s * 3.0 + c * 0.9, 1.75, f.z + c * 3.0 - s * 0.9), new THREE.Vector3(f.x, 1.45, f.z), 38, true);
            M._ask({ who: 'Valcárcel', text: '«Pida. Todo el mundo tiene un precio, y yo tengo cambio.»', options: [{ id: 'a', label: 'La ciudad ya tiene dueños. Unos ochocientos mil.' }, { id: 'b', label: 'Quiero la receta. La de las croquetas. Las dos hojas.' }, { id: 'c', label: 'Un certificado de no haber hecho nada.' }], onPick: (id) => {
              run.cam = 0; G.cameraRig?.clearCinematic?.(); lady = M._spawnPed(o.x + c * 5.5, o.z - s * 5.5, { arch: 'business', look: look(G, 'quiroga'), idle: 'stand' }); if (lady) { M._runPath(lady, [{ x: o.x + c * 1.9 - s * 0.2, z: o.z - s * 1.9 - c * 0.2, r: 0.5 }], { speed: 3, onEnd: () => { lady.controller = (e) => { e.ai.move = null; e.ai.aim = boss?.position; }; } }); cast.Quiroga = lady; }
              M._scene([
                ...(id === 'b' ? [] : [['Valcárcel', id === 'a' ? 'Qué frase tan bonita. ¿La lleva en la camisa? Ahora en serio: ¿qué quiere?' : 'Eso no lo vendo. No me queda ni para mí. En serio: ¿qué quiere?'], ['Telmo', 'La receta de las croquetas. La de la abuela de Marisol. Con la segunda hoja.']]),
                ['Valcárcel', '¿La receta? ¿Dos coches, un jet y media ciudad patas arriba... por unas croquetas?'],
                ['Telmo', 'Usted se llevó la primera hoja y no le salían. Por eso ha comprado media costa: buscaba la segunda.'],
                ['Valcárcel', '... Nuez moscada. ¡Era nuez moscada! ¡Siempre lo sospeché!'],
                ['Quiroga', 'Octavio Valcárcel: soborno, fraude y tenencia ilícita de bechamel. Tiene derecho a guardar silencio. Se lo recomiendo.'],
                ['Quiroga', 'Varela, usted no ha estado aquí. Y su coche, que está en una pista de aterrizaje, tampoco.'],
              ], () => M._passStory(run.def.reward, [['Marisol', '¿La tienes?'], ['Telmo', 'Dos hojas. Con manchas originales.'], ['Marisol', 'Ay, Telmo. Ahora solo falta que Los Tiburones lo encajen con elegancia.']], undefined), cast);
            } }); }, cast); } });
        }
      }
    },
    cleanup() { M._goldTarget = null; if (jet && !jet.removed) { A.autopilot(jet, null); jet.locked = false; jet.driver = null; } if (limo && !limo.removed) { limo.autopilot = null; if (limo.driver === 'script') limo.driver = null; limo.ai.mode = 'park'; limo.locked = false; } for (const c of escort) if (c && !c.removed) { c.ai.target = null; c.ai.mode = 'traffic'; c.ai.path = null; c.ai.from = undefined; } if (car2) car2.sirenOn = false; for (const p of [boss, lady]) if (p && !p.removed) M._drop(p); },
  };
}

// ================================================================================================ 10 · Sol rojo
// Waves on the dance floor: where they come from (names of club.spots), weapon, health. torch: goes for the books in the office
const OLEADAS = [
  { light: 'only', floor: 'ripple', say: ['Perla', 'Damas y caballeros: esta noche, función privada. ¡Luces de espectáculo!'], who: [['tunnel', 'pistol', 70], ['cloak', null, 90], ['terrace', 'pistol', 70], ['stairs', null, 90]] },
  { light: 'red', floor: 'bars', say: ['Perla', '¡Segundo número! Uno de ellos lleva una antorcha y sube a por mis libros. ¡El fuego aquí lo pongo yo!'], who: [['tunnel', 'pistol', 70], ['sideDoor', 'torch', 100], ['mezz', 'pistol', 70], ['wing', null, 100], ['barLeft', 'pistol', 70]] },
  { light: 'only', floor: 'sun', say: ['Colmillo', '¡Dejadme a mí! ¡Yo a este local venía a los quince años! ¡Y no me dejaban entrar!'], who: [['tunnel', 'boss', 330], ['sideDoor', 'torch', 100], ['terrace', 'pistol', 80], ['stairs', 'smg', 70], ['cloak', 'torch', 100], ['wing', 'pistol', 80]] },
];
const HUIDA = { x: 88, z: 1000 };                                            // where the Libélula waits, nose to the west
const BARRERA = -72;                                                         // the lorries of Los Tiburones across the runway

function sol(M, run) {
  const G = M.G, C = G.club, N = G.npcs, A = G.aircraft, V = G.vehicles, K = G.story2.kit, W = G.world, talk = new Chatter(M, 10), H0 = -1.86;
  let stage = '', t = 0, wave = run.from?.data.wave || 0, foes = [], fire = 0, wait = 0, perla = null, car = null, plane = null, chase = [], baldo = null, tito = null, off = 0, cam = 0, sunset = 0, keep = null, spark = 0, cast = {};
  const go = (s) => { stage = run.stage = s; t = 0; }, desk = C.spot('desk'), alley = { x: 347, z: 652.6, y: 0, heading: PI };
  const dark = () => { C.forceOpen = true; C.autoShow = false; C.setCrowd(false); C.setStaff(false); C.setPerla(false); C.setQueue(false); C.setDoormen(false); };
  const foe = (at, w, hp) => {
    const s = C.spots[at], p = C.spawn([s[0] + (Math.random() - 0.5), s[1] + (Math.random() - 0.5) * 0.6, s[2], s[3] || 0], { kind: 'gang', weapon: w === 'boss' ? 'smg' : w === 'torch' ? null : w, health: hp }); if (!p) return null; run.peds.push(p); p.missionPed = true; p.arrowY = 2.5; p.torch = w === 'torch'; p.boss = w === 'boss';
    if (p.torch) { p.weapon = null; const L = [[-8.9, 15], [-11.8, 15.1], [-11.9, 10.4], [-11.4, 8.7]].map(([x, z]) => { const q = C.at(x, z); return { x: q.x, z: q.z, r: 0.9 }; }); M._runPath(p, L, { speed: 3.6, onEnd: () => { p.burning = true; N.setIdle?.(p, 'argue'); } }); } else M._hostile(p); return p;
  };
  const start = (k) => { wave = k; const o = OLEADAS[k]; C.setLights(o.light); C.setFloor(o.floor); M._sayNow([o.say]); foes = o.who.map((q) => foe(...q)).filter(Boolean); go('oleada'); };
  const arm = () => { const B = G.combat, P = G.player; if (!B) return; B.give('smg', B.weapons?.smg ? 90 : 150); if (B.weapons?.pistol) B.give('pistol', 24); if (B.current === 'fist') B.select('smg', true); P.addArmor?.(60); };
  const thugs = (L) => { for (const [x, z, w] of L) { const p = M._spawnPed(x, z, { kind: 'gang', weapon: w, health: 75 }); if (p) { p.arrowY = 2.5; M._hostile(p); foes.push(p); } } };
  const lady = (x, z, h) => { M._drop(perla); perla = M._spawnPed(x, z, { arch: 'perla', look: N.makeLook('perla', { bag: false }), heading: h, idle: 'armsCrossed', health: 400 }); if (perla) perla.arrowY = 2.6; return perla; };
  const alleyway = () => {
    G.time.hour = 18.55; foes = []; M._goto(alley); lady(348.6, 653.4, PI); car = M._spawnVeh('sports', 352, 645.2, -HP, { color: '#ff3d8b', locked: false }); if (car) { car.name = car.model = 'La Sirena'; car.arrowY = 2.4; }
    thugs([[334, 647.5, 'pistol'], [362, 646, 'pistol'], [341, 641.5, null]]); go('callejon');
  };
  const field = (withPlane) => { // our end of the runway and theirs
    plane = M._spawnVeh('acrobata', HUIDA.x, HUIDA.z, -HP, { y: 0, heading: -HP, livery: 0 }); if (plane) plane.arrowY = 3.6;
    baldo = M._spawnPed(HUIDA.x + 8, HUIDA.z - 9, { arch: 'elder', look: look(G, 'baldo'), heading: PI, idle: 'wave' }); tito = M._spawnPed(HUIDA.x + 9.6, HUIDA.z - 8, { arch: 'worker', look: M._looks('tito'), heading: PI, idle: 'armsCrossed' }); void withPlane;
    for (let i = 0; i < 4; i++) M._spawnVeh('truck', BARRERA + (i % 2) * 2.4, 985.5 + i * 9.6, i % 2 ? 0 : PI, { color: i % 2 ? '#0f8f82' : TEAL, locked: true, parked: true });
    for (let i = 0; i < 5; i++) M._spawnPed(BARRERA + 7, 984 + i * 8, { kind: 'gang', weapon: null, health: 80, heading: HP, idle: 'argue' });
  };
  const board = () => { if (perla?.removed || !perla) lady(HUIDA.x + 3, HUIDA.z - 4, 0); perla.controller = null; N.seatPed(perla, plane, 0); };
  const sun = () => { if (sunset) G.time.hour = sunset; };
  // ---- the pictures behind the credits
  const E0 = {}, hide = () => { const P = G.player; if (P.vehicle) P.exitVehicle?.(true); P.setModelVisible?.(false); };
  const clean = () => { for (const p of [...run.peds]) if (p && !p.removed) M._drop(p); run.peds.length = 0; K.clear(); if (E0.v) { for (const v of E0.v) if (v && !v.removed) V.remove(v); } E0.v = []; G.story2.speakers.detach(); };
  const at = (x, z, hour) => { clean(); hide(); G.player.teleport(x, 0, z, 0); G.player.velocity.set(0, 0, 0); G.time.hour = hour; };
  const man = (x, z, h, idle, o) => { const p = M._spawnPed(x, z, { heading: h, idle, ...o }); if (p) { p.heading = h; p.ai.still = true; } return p; };
  const move = (a, b, la, lb, fov, dur = 5) => (tt, dt, snap) => { const u = clamp(tt / dur, 0, 1), k = u * u * (3 - 2 * u) * 0.5 + u * 0.5; _p2.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)); _p3.set(lerp(la[0], lb[0], k), lerp(la[1], lb[1], k), lerp(la[2], lb[2], k)); G.cameraRig?.setCinematic?.(_p2, _p3, fov, true); };
  const cards = () => {
    const left = keep === false, g = M.places, b = M.boat;
    const qd = W.doorById('police'), D = C.outside, S = G.story2;
    return [
      { title: 'SOL ROJO', sub: 'Puerto Palmera', dur: 6, enter: () => { clean(); hide(); G.time.hour = 19.15; G.player.teleport(-60, 0, 1040, 0); G.player.velocity.set(0, 0, 0); const v = M._spawnVeh('acrobata', 60, 985, H0, { y: 74, heading: H0, driver: 'script', livery: 0 }); if (v) { E0.v = [v]; A.launch(v, { speed: 48 }); v.air.smoke = true; A.autopilot(v, [{ x: -700, y: 118, z: 760, speed: 48 }, { x: -2600, y: 190, z: 190, speed: 48 }]); } }, shot: move([130, 60, 1016], [95, 78, 1010], [-60, 78, 948], [-420, 104, 850], 46, 6) },
      { title: 'TELMO VARELA', sub: 'Conductor, piloto, portero, fotógrafo y cartero. En el contrato pone «varios»', enter: () => { at(505, 100, 19.05); const P = G.player; P.setModelVisible?.(true); P.teleport(505, 0, 96, -HP); P.heading = -HP; }, shot: move([510.2, 1.9, 97.8], [508.0, 1.75, 97.1], [494, 3.9, 95.4], [492, 4.0, 95.6], 44) },
      { title: 'DOÑA PERLA MONTIEL', sub: left ? 'Ha puesto una placa en el escenario: «A un caballero de camisa ruidosa, que pagó la ronda»' : 'Ha puesto una placa en la barra: «Telmo Varela debe tres copas»', enter: () => { at(378, 700, 22.4); C.setQueue(true); C.setDoormen(true); man(369.4, 678.2, HP, 'armsCrossed', { arch: 'perla', look: N.makeLook('perla', { bag: false }) }); for (const [i, z] of [674.2, 675.6, 681.2, 682.6].entries()) man(368.6 + (i % 2) * 1.3, z, HP, i % 2 ? 'dance' : 'cheer', { arch: i % 2 ? 'party' : 'dancer' }); }, shot: move([377.5, 1.6, 683.5], [375.4, 2.0, 681.5], [365, 4.4, 677.6], [365, 3.8, 677.8], 52) },
      { title: 'CAPITÁN BALDOMERO REY', sub: 'Ha subido a una azotea. Con los ojos cerrados, pero ha subido', enter: () => { const p = W.helipads.find((q) => q.id === 'hospital'); at(p.x, p.z + 20, 9.6); E0.p = p; const m = man(p.x - 2, p.z, 0.5, 'coverEyes', { arch: 'elder', look: look(G, 'baldo'), y: p.y }); E0.m = m; }, shot: (tt, dt, s) => { const p = E0.p; move([p.x + 3.2, p.y + 1.7, p.z + 5.2], [p.x + 1.4, p.y + 1.9, p.z + 5.6], [p.x - 2, p.y + 1.25, p.z], [p.x - 2, p.y + 1.3, p.z], 40)(tt, dt, s); if (tt > 2.9 && E0.m) { M._pose(E0.m, 'look'); E0.m = null; } } },
      { title: 'TITO BRAVA', sub: 'Dice que El Tembleque ya solo pone boleros. A ciento veinte decibelios', enter: () => { const q = g.garage; at(q.x + 6, q.z + 6, 17.6); const rp = M._roadNear(q.x, q.z, 40), h = rp.heading || 0, v = M._spawnVeh('truck', rp.x, rp.z, h, { color: '#7a1fa2', parked: true, locked: true }); E0.v = [v]; E0.h = h; if (v) { S.speakers.attach(v); } const c = Math.cos(h), s = Math.sin(h); E0.q = { x: rp.x + c * 3.4, z: rp.z - s * 3.4, c, s }; for (let i = 0; i < 4; i++) man(E0.q.x + s * (i * 1.5 - 3) + c * 0.6, E0.q.z + c * (i * 1.5 - 3) - s * 0.6, h + HP, i === 1 ? 'dance' : pick(['dance', 'cheer']), i === 1 ? { arch: 'worker', look: M._looks('tito') } : { arch: 'casual' }); }, shot: (tt, dt, sn) => { const q = E0.q; S.speakers.pulse((tt * 1.6) % 1, 0); move([q.x + q.c * 7 + q.s * 3, 1.9, q.z - q.s * 7 + q.c * 3], [q.x + q.c * 6 - q.s * 2, 1.7, q.z - q.s * 6 - q.c * 2], [q.x - q.c * 1.4 - q.s, 1.7, q.z + q.s * 1.4 - q.c], [q.x - q.c - q.s, 1.6, q.z + q.s - q.c], 50)(tt, dt, sn); } },
      { title: 'CHISPA', sub: 'Expone en el museo: «Cinco sombrillas y un sinvergüenza». Entrada libre', enter: () => { const d = nearestVilla(W, -200, 448).doors[0]; at(d.ox + 4, d.oz + 12, 16.8); E0.d = d; K.put('mesa', d.ox + 9.5, 0, d.oz + 4.5, 0.5); const c = man(d.ox + 6.2, d.oz + 6.6, 0, 'phone', { arch: 'casual', look: look(G, 'chispa') }); if (c) N.faceTo(c, d.ox + 9.5, d.oz + 4.5); }, shot: (tt, dt, s) => { const d = E0.d; move([d.ox + 3.4, 1.7, d.oz + 1.6], [d.ox + 4.6, 1.8, d.oz + 1.0], [d.ox + 7.6, 1.35, d.oz + 5.6], [d.ox + 7.8, 1.35, d.oz + 5.4], 50)(tt, dt, s); } },
      { title: 'EL EXINSPECTOR RAMOS', sub: 'Dirige el tráfico en el cruce del puerto. Lleva once atascos y una mención', enter: () => { const n = W.nearestNode(160, -320); at(n.x + 14, n.z + 12, 13.5); E0.n = n; man(n.x, n.z, 0.8, 'wave', { arch: 'business', look: look(G, 'ramos') }); E0.v = [[7, 3, -HP, 'taxi'], [-7, -3, HP, 'compact'], [3, -8, PI, 'van'], [-3, 8.5, 0, 'sedan'], [13, 3.4, -HP, 'sedan']].map(([x, z, h, ty]) => M._spawnVeh(ty, n.x + x, n.z + z, h + (x % 3) * 0.05, { parked: true, locked: true })); }, shot: (tt, dt, s) => { const n = E0.n; if ((spark -= dt) <= 0) { spark = 0.8; G.audio?.play?.('horn', { position: { x: n.x + 5, y: 1, z: n.z }, volume: 0.5, pitch: 0.8 + Math.random() * 0.5 }); } move([n.x + 6.5, 3.0, n.z + 9], [n.x + 4.5, 3.4, n.z + 10], [n.x, 1.2, n.z], [n.x, 1.1, n.z], 46)(tt, dt, s); } },
      { title: 'TENIENTE INÉS QUIROGA', sub: 'Tiene despacho nuevo. El cactus ha echado otra flor y Cifuentes, otro anuncio', enter: () => { at(qd.ox + 6, qd.oz + 8, 12.2); man(qd.ox + 1.2, qd.oz + 5.4, 0.3, 'armsCrossed', { arch: 'business', look: look(G, 'quiroga') }); for (const s of [-1, 1]) man(qd.ox + s * 3, qd.oz + 4.8, 0, 'guard', { arch: 'cop' }); K.put('cactus', qd.ox + 1.9, 0, qd.oz + 5.7, 0); }, shot: move([qd.ox - 0.9, 1.5, qd.oz + 10.6], [qd.ox + 0.4, 1.6, qd.oz + 9.6], [qd.ox + 0.6, 1.4, qd.oz + 4], [qd.ox + 1.0, 1.35, qd.oz + 4], 46) },
      { title: 'OCTAVIO VALCÁRCEL', sub: 'Trabajos para la comunidad: barre la playa que quería tapar. Va por el grano cuatro mil', enter: () => { at(452, 214, 8.4); man(446, 200, 0.5, 'sweep', { arch: 'worker', look: N.makeLook('worker', { female: false, skin: '#e8bb9b', hair: '#d9d5cf', hairStyle: 'S', shirt: '#ff8b3d', pants: '#ff8b3d', print: 'overall', acc: '#ff8b3d', hat: null, glasses: true, bag: false, shorts: false, dress: false }) }); man(441.5, 196.5, 0.7, 'armsCrossed', { arch: 'cop' }); }, shot: move([449.5, 1.4, 206.5], [448.4, 1.6, 205.2], [446, 1.1, 200], [445.6, 1.15, 199.6], 46) },
      { title: 'LOS TIBURONES', sub: 'Han abierto un puesto de croquetas. Dos estrellas. Una se la dibujaron ellos', enter: () => { at(438, 60, 12.4); K.put('banquete', 436, 0, 50, HP); for (const [i, x] of [434.4, 436, 437.6].entries()) man(x, 48.4, 0, ['cheer', 'serve', 'wave'][i], { kind: 'gang', weapon: null }); for (const [i, x] of [434.8, 437].entries()) man(x, 52.6, PI, ['look', 'chat'][i], { arch: 'tourist' }); }, shot: move([438.6, 1.8, 55.4], [437.0, 1.7, 54.6], [436, 1.15, 49], [436, 1.1, 49], 48) },
      { title: 'GORDO RUIZ', sub: 'Sigue contando las cajas. Siempre le falta una. Siempre es la de jamón', enter: () => { at(470, 24, 18.2); b.visible = true; b.position.set(492, -0.45, 12); b.rotation.set(0, 2.2, 0); for (const [x, z, h] of [[487, 17, 0.4], [489.5, 19.5, 1.1], [486, 7.5, 2]]) K.put('caja', x, -0.3, z, h).rotation.z = 0.1; man(470.2, 14, HP, 'drink', { arch: 'worker', look: N.makeLook('worker', { female: false, gT: 1.34, gH: 1.1, hat: null, hair: '#3a2418', hairStyle: 'S', skin: '#d29a74', glasses: false, shorts: false, beard: true, shirt: '#ffb52e', print: 'plain', pants: '#3d5a80' }) }); }, shot: (tt, dt, s) => { b.position.y = -0.45 + Math.sin(tt * 2) * 0.07; b.rotation.z = Math.sin(tt * 1.4) * 0.05; move([466.4, 1.7, 9.8], [467.2, 1.6, 9.2], [478, 0.9, 15], [478, 0.9, 15], 46)(tt, dt, s); } },
      { title: 'MARISOL «LA JEFA» DUARTE', sub: 'Las dos hojas de la receta ya están juntas. Era nuez moscada. Y una pizca de paciencia', dur: 6, enter: () => { b.visible = false; feast(); G.player.setModelVisible?.(true); }, shot: move([447.6, 2.3, 143.2], [443.4, 2.0, 144.0], [440, 1.0, 150.4], [440, 1.05, 150.2], 48, 6) },
    ];
  };
  const feast = () => { // everybody at the table, on the beach
    clean(); hide(); G.time.hour = 19.0; const P = G.player; G.player.teleport(438.7, 0, 146.2, HP); K.put('banquete', 440, 0, 150, 0); cast = {};
    const seat = (n, s, z, o) => { const p = man(440 + s * 1.0, 150 + z, -s * HP, 'sitDine', { seatH: 0.48, deskH: 0.8, ...o }); if (p) { p.position.x = 440 + s * 1.0; p.position.z = 150 + z; cast[n] = p; } return p; };
    seat('Marisol', 1, -1.5, { arch: 'business', look: M._looks('marisol') }); seat('Perla', 1, 0, { arch: 'perla', look: N.makeLook('perla', { bag: false }) }); seat('Baldo', 1, 1.5, { arch: 'elder', look: look(G, 'baldo') });
    seat('Tito', -1, 0.4, { arch: 'worker', look: M._looks('tito') }); seat('Chispa', -1, 1.7, { arch: 'casual', look: look(G, 'chispa') });
    const q = man(441.4, 153.4, PI + 0.3, 'drink', { arch: 'worker', look: N.makeLook('worker', { female: false, gT: 1.34, gH: 1.1, hat: null, hair: '#3a2418', hairStyle: 'S', skin: '#d29a74', glasses: false, shorts: false, beard: true, shirt: '#ffb52e', print: 'plain', pants: '#3d5a80' }) }); if (q) cast['Gordo Ruiz'] = q; const i = man(437.6, 153.2, 2.4, 'drink', { arch: 'business', look: look(G, 'quiroga') }); if (i) cast.Quiroga = i;
    P.setModelVisible?.(true); P.teleport(438.9, 0, 148.0, 1.1); P.heading = 1.1;
  };
  const finish = () => {
    const left = keep === false, pay = left ? 8000 : run.def.reward; document.body.classList.remove('sr-cielo'); M._fists(); M.extraBest.final = left ? 2 : 1;
    M._credits(cards(), () => {
      M._fadeTo(feast, { hold: 0.3, then: () => M._scene([
        ['Marisol', 'Croquetas de mi abuela. Con las dos hojas. Come antes de que lleguen los de Hacienda.'],
        ['Baldo', '¿Alguien ha dejado sitio para el loro?'],
        ['Tito', 'El loro ha aterrizado hace rato. Está en la cocina, corrigiendo la receta.'],
        ['Perla', left ? 'Y a los postres invita el escenario. Tiene un benefactor muy feo de camisa.' : 'Y a los postres invita el de los cuarenta mil dólares. El de la camisa.'],
        ['Telmo', 'Veinte meses contando merluzas para acabar contando croquetas. No me quejo. Diecinueve, por cierto.'],
        ['Gordo Ruiz', 'Dieciocho.'],
      ], () => M._fadeTo(() => { clean(); G.time.hour = 19.4; M._goto({ x: 436, z: 146, y: 0, heading: -HP }); }, { then: () => M._passStory(pay, [['Telmo', 'Mismo sol rojo sobre la bahía. Distintos dueños en cada esquina. Bueno: en casi todas.'], ['Marisol', 'La ciudad sigue ahí, Telmo. Y tú tienes las llaves de casi todo lo que vuela. Pórtate mal, pero con gracia.']], `Sol rojo · +${formatMoney(pay)}${left ? ' · El resto, para el escenario' : ''}`, { title: 'FIN DE LA HISTORIA' }) }), cast) });
    });
  };
  return {
    intro: [
      ['Perla', 'Telmo. Valcárcel en el calabozo y Los Tiburones sin jefe, sin sueldo y con gasolina. Vienen hacia aquí.'],
      ['Telmo', '¿A por ti?'],
      ['Perla', 'A por mis libros. Treinta años de cuentas: quién compró, quién vendió y quién lloró en la mesa seis. Si arden, mañana no ha pasado nada.'],
      ['Telmo', '¿Y tu público?'],
      ['Perla', 'En casa. Hoy la función es para nosotros. He bajado la luz general: solo quedan los focos. Ellos no conocen la pista. Tú la fregaste conmigo.'],
      ['Telmo', 'Yo no la fregué.'],
      ['Perla', 'Ya la fregarás.'],
    ],
    start() {
      run.quiet = true; run.clock = { rate: 0.06, to: 18.92 }; const cp = run.from?.name;
      if (cp === 'El segundo número' || cp === 'El último número') { G.time.hour = 18.2; dark(); C.setLights('only'); M._goto(C.spot('floorFront')); arm(); G.player.heal?.(100); wait = 2; go('pausa'); return; }
      if (cp === 'El libro') { G.time.hour = 18.5; dark(); arm(); alleyway(); return; }
      if (cp === 'La pista corta') { G.time.hour = 18.92; field(); M._goto({ x: HUIDA.x + 4, z: HUIDA.z - 6, y: 0, heading: PI }); lady(HUIDA.x + 5, HUIDA.z - 4, PI); go('avion'); return; }
      M._fadeTo(() => { dark(); C.setLights('only'); M._goto(C.spot('floorFront')); }, { hour: 18.1, title: 'LA ÚLTIMA FUNCIÓN', sub: 'La Medusa Eléctrica. Aforo: uno', then: () => { arm(); G.audio?.setClubTrack?.('club_grua'); wait = 5; go('pausa'); M._say([['Perla', 'Desde la cabina te veo. Te dejo una Avispa y un chaleco de lentejuelas: para, y además luce.']]); G.hud?.help?.('Usa la {barra} y las {cabinas} para cubrirte: los focos los ciegan a ellos', 6000); } });
    },
    update(dt) {
      t += dt; talk.tick(dt); sun(); if (!stage || stage === 'fin') return; const P = G.player, pp = P.position;
      if (stage === 'pausa' || stage === 'oleada' || stage === 'libro') {
        if (!C.inside && !G.interiors.busy) { off += dt; M.objective = '¡Vuelve a {La Medusa}!'; M.target = { x: C.outside.stop?.x ?? 367, z: C.outside.stop?.z ?? 678 }; if (off > 14) M._failStory('Has dejado a Perla sola con los libros. Y con las cerillas ajenas'); return; } off = 0;
      }
      if (stage === 'pausa') {
        M.objective = wave ? `Respira. Número {${wave + 1}} de 3 en camino` : 'Se oyen motores. Ponte a {cubierto}'; M.target = null; M._arrowTargets = null; if ((wait -= dt) <= 0 && C.inside) start(wave);
      } else if (stage === 'oleada') {
        const live = foes.filter((p) => p.alive && !p.removed), torch = live.filter((p) => p.torch); let burning = 0;
        for (const p of torch) { if ((spark -= dt) <= 0) { spark = 0.09; M.burst.emit(p.position.x + 0.3, p.position.y + 1.7, p.position.z, 2, '#ff8a3d', 0.8, 1.6); } if (p.burning) { burning++; } else if (p.health < 60 && !p.gave) { p.gave = 1; p.controller = null; p.torch = false; M._hostile(p); M._say([['Tiburón', '¡Vale, dejo la antorcha! ¡Pero ahora voy en serio!', 2200]]); } }
        fire = clamp(fire + (burning ? burning * dt / 22 : -dt / 45), 0, 1); if (burning) { if (Math.random() < dt * 12) { const q = C.at(-11.6 + Math.random(), 7.8); M.burst.emit(q.x, q.y + 0.5, q.z, 4, '#ff6a3d', 1.6, 3.5); } talk.say('fuego', 'Perla', ['¡Huele a chamusquina y no es el DJ! ¡Al pasillo de los camerinos!', '¡Los libros, Telmo! ¡El año ochenta y dos no tiene copia!'], 6); }
        if (fire >= 1) { M._failStory('Los libros de Perla ya son humo. Y el humo no declara'); return; }
        M._arrowTargets = live; const first = torch[0] || live[0]; M.target = first?.position || null; M._goldTarget = torch[0] || null;
        M.objective = (torch.length ? `¡Para al de la {antorcha}! ` : `Defiende la {pista} `) + `(${foes.length - live.length}/${foes.length})` + (fire > 0.02 ? ` · Libros ${M._bar(1 - fire, 5)}` : '');
        for (const p of live) if (p.boss && p.health < 150) M._sayOnce('boss', [['Colmillo', '¡Esto con mi primo no pasaba! ¡Mi primo tenía piscina!', 2600]]);
        if (!live.length && t > 1) {
          M._goldTarget = null; M._arrowTargets = null; if (wave >= 2) { go('libro'); C.setFloor('ripple'); G.audio?.play?.('applause', { volume: 0.8 }); M._sayNow([['Perla', 'Y... telón. Sube al despacho por la escalera de los camerinos. Coge el libro rojo. El azul es de recetas de cócteles: ese lo quemas tú si quieres.']]); }
          else { wave++; wait = 6.5; go('pausa'); M._checkpoint(wave === 1 ? 'El segundo número' : 'El último número', { wave }); P.heal?.(45); arm(); M._sayNow([['Perla', wave === 1 ? 'Aplauso tibio, pero aplauso. Toma, un botiquín del ochenta y tres. El alcohol ha mejorado.' : 'Ha venido Colmillo en persona. Lleva subfusil y muchos complejos. Bebe agua.']]); }
        }
      } else if (stage === 'libro') {
        M.objective = 'Sube al {despacho} de Perla y coge el {libro rojo}'; const low = C.inside && pp.y < 1002.6 && C.local(pp).x > -14.4; if (low) M._goal(C.at(-13.2, 7.7), { r: 0.9 }); else if (M._goal(desk, { r: 1.4 })) {
          M._hideCps(); G.audio?.play?.('page'); G.audio?.play?.('pickup'); go('fin'); M.objective = ''; G.hud?.notify?.('Tienes el {libro de cuentas}', 2600); P.heal?.(40); const q = C.at(-17.6, 17.4, 3.4); lady(q.x, q.z, 0); M._drop(perla); perla = C.spawn([-15.4, 17.6, 0, 3.4], { arch: 'perla', look: N.makeLook('perla', { bag: false }), idle: 'armsCrossed' }); if (perla) { run.peds.push(perla); perla.missionPed = true; N.faceTo(perla, pp.x, pp.z); }
          M._scene([
            ['Perla', 'Treinta años en un libro. Pesa menos de lo que costó.'], ['Telmo', '¿Adónde lo llevamos?'],
            ['Perla', 'A la capital, a una jueza que no baila. Baldo tiene el avión pequeño al principio de la pista. Los Tiburones han cruzado camiones a la mitad.'],
            ['Telmo', 'Media pista.'], ['Perla', 'He salido a escena con menos. Mi coche está en el callejón. Conduce tú, que yo saludo.'],
          ], () => { M._checkpoint('El libro', {}); M._fadeTo(() => { arm(); alleyway(); }, { title: 'SALIDA DE ARTISTAS', sub: 'Sin bises' }); }, { Perla: perla });
        }
      } else if (stage === 'callejon' || stage === 'coche') {
        if (!M._vehOk(car)) { M._failStory('La Sirena se ha hundido en tierra firme'); return; } if (!perla?.alive) { M._failStory('Perla ha caído. Esta vez el espectáculo no debía continuar'); return; }
        const live = foes.filter((p) => p.alive && !p.removed); M._arrowTargets = live.slice(0, 4);
        if (car.health < (car.h0 ?? 1000)) car.health += (car.h0 - car.health) * 0.55; car.h0 = car.health;  // Perla's car is built like Perla
        if (!M._playerIn(car)) {
          M.objective = perla.seat ? 'Vuelve a {La Sirena} con Perla' : 'Llega a {La Sirena} con Perla'; M.target = car.position; M._goldTarget = car; if (!perla.seat && !perla.controller) M._follow(perla, { near: 2 }); if (hyp(pp.x - car.position.x, pp.z - car.position.z) > 90) M._failStory('Has dejado a Perla en la salida de artistas'); return;
        }
        if (!perla.seat) { perla.controller = null; N.seatPed(perla, car, 0); G.audio?.play?.('door'); M._goldTarget = null; go('coche'); wait = 6; M._sayNow([['Perla', 'Al aeropuerto. Y no frenes en los pasos de cebra, que hoy las cebras están avisadas.']]); return; }
        const d = hyp(car.position.x - HUIDA.x, car.position.z - HUIDA.z); M.target = { x: HUIDA.x + 14, z: HUIDA.z - 4 }; M._cp(0, HUIDA.x + 14, HUIDA.z - 4, undefined, 6); M.objective = d > 260 ? 'Lleva a Perla al {aeropuerto}: entra por la verja' : 'Llega al principio de la {pista}';
        if (car.position.z > 690 && chase.length && !chase.out) { chase.out = 1; for (const c of chase) if (!c.removed) { c.ai.target = null; c.ai.mode = 'traffic'; c.ai.path = null; c.ai.from = undefined; } M._say([['Perla', 'Se han parado en la avenida. Estarán discutiendo quién paga la barrera.']]); }
        if ((wait -= dt) <= 0 && chase.length < 3 && car.position.z < 670) { wait = 13; const h = car.heading, rp = M._roadNear(car.position.x - Math.sin(h) * 65, car.position.z - Math.cos(h) * 65, 40), c = M._spawnVeh(chase.length % 2 ? 'muscle' : 'suv', rp.x, rp.z, h, { driver: 'ai', aiMode: 'chase', color: TEAL }); if (c) { c.ai.mode = 'chase'; c.ai.target = car; chase.push(c); M._say([pick([['Perla', 'Detrás tenemos público. No le des la espalda: dale el tubo de escape.'], ['Perla', 'Ese del coche turquesa pidió matrimonio a una de mis bailarinas. Dijo que no. Bien hecho.'], ['Telmo', 'Otro coche. Tienen más coches que ideas.']])]); } }
        if (!plane && d < 420) field();
        if (d < 42) M.objective = 'Para junto a la {Libélula}'; if (d < 42 && Math.abs(car.speed) < 0.7) { go('avion'); M._hideCps(); M._checkpoint('La pista corta', {}); for (const c of chase) if (!c.removed) { c.ai.target = null; c.ai.mode = 'park'; } { const q = beside(car, -2.3); N.unseatPed(perla, q.x, 0, q.z); } P.exitVehicle?.(); M._sayNow([['Baldo', '¡Aquí! ¡La Libélula! ¡Tenéis ciento cincuenta metros de pista y yo, cero de tranquilidad!'], ['Tito', 'Le he quitado peso. Los asientos cómodos, sobre todo.']]); }
      } else if (stage === 'avion') {
        if (!M._vehOk(plane)) { M._failStory('La Libélula ya no vuela ni con cariño'); return; } M.objective = 'Sube a la {Libélula} con Perla'; M.target = plane.position; M._goldTarget = plane; if (perla && !perla.seat && !perla.controller) M._follow(perla, { near: 2.2 });
        if (hyp(pp.x - plane.position.x, pp.z - plane.position.z) > 110) { M._failStory('Has dejado a Perla en la pista. Con tacones'); return; }
        if (M._playerIn(plane)) { board(); M._goldTarget = null; sunset = 18.98; go('despega'); if (baldo) { M._pose(baldo, 'coverEyes'); } M._sayNow([['Baldo', `¡Gas a fondo y tira antes de los camiones! ¡Yo no miro! ¡Tito, cuéntamelo!`], ['Perla', 'Si salimos de esta, le pongo tu nombre a un cóctel. Si no, a una avería.']]); }
      } else if (stage === 'despega') {
        const a = plane.air; if (!M._vehOk(plane)) { M._failStory('Contra los camiones no: por encima de los camiones'); return; } if (!M._playerIn(plane)) { M._failStory('Has saltado. Perla sigue saludando'); return; }
        const m = Math.round(plane.position.x - BARRERA - 4); M.target = { x: BARRERA, z: HUIDA.z }; M.objective = a.onGround ? (a.airspeed > (a.rotate || 30) ? '¡Ya! ¡{Tira}!' : `¡Gas a fondo! Quedan {${Math.max(0, m)} m} de pista`) : 'Pasa por encima de los {camiones}';
        if (!a.onGround && plane.position.x < BARRERA - 12) { go('vuelo'); M._sayNow([['Telmo', '¡Por encima! ¡Hemos pasado por encima!'], ['Tito', '¡Han pasado! ¡Baldo, ya puedes mirar!', 2200], ['Baldo', '¿Seguro? ... Ay, qué bonito. Qué bonito y qué alto.']]); }
        if (a.onGround && plane.position.x < BARRERA - 20) M._failStory('Has rodeado los camiones y se te ha acabado el aeropuerto');
      } else if (stage === 'vuelo') {
        if (!M._vehOk(plane) || !M._playerIn(plane)) { M._failStory('El sol rojo tendrá que esperar'); return; } const p = plane.position; sunset = Math.min(19.12, sunset + dt * 0.004); M.target = { x: p.x + Math.sin(H0) * 500, z: p.z + Math.cos(H0) * 500 }; M.objective = 'Sube y vuela hacia el {sol}';
        if (t > 9 && plane.y > 55 || t > 22) { go('fin'); M.objective = ''; M.target = null; M._fadeTo(() => { p.set(440, 128, 960); plane.y = 128; plane.heading = H0; A.launch(plane, { speed: 37 }); G.cameraRig?.snapBehind?.(); plane.air.smoke = false; sunset = 19.12; cam = 0; }, { then: () => { go('cielo'); document.body.classList.add('sr-cielo'); run.cam = 1; G.state.uiOpen = true; M._say([['Perla', 'Mira eso, Telmo. Treinta años cantándole al sol y nunca lo había visto tan de cerca.', 4400], ['Telmo', 'Es el mismo de siempre. El de la camisa.', 3000], ['Perla', 'En el maletero va tu parte: cuarenta mil. Ganados con sudor, con hélice y con bastante mala letra.', 4400], ['Perla', 'El escenario tiene goteras. No te estoy diciendo nada. Solo que gotea.', 3800]]); } }); }
      } else if (stage === 'cielo') { // no stick: the camera flies round them
        G.state.uiOpen = true; cam += dt; const p = plane.position, h = plane.heading, s = Math.sin(h), c = Math.cos(h), u = clamp(cam / 19, 0, 1), k = u * u * (3 - 2 * u), R = lerp(8.6, 10.5, k), an = lerp(0.55, 2.72, k); plane.fs.b *= 0.98;
        // from ahead of the wing round to behind the tail: first their faces, then the sun
        const f = Math.cos(an) * R, l = Math.sin(an) * R; _p2.set(p.x + s * f + c * l, plane.y + lerp(1.2, 3.0, k), p.z + c * f - s * l); _p3.set(p.x + s * 0.4, plane.y + 1.15, p.z + c * 0.4); G.cameraRig?.setCinematic?.(_p2, _p3, 48, true);
        if (cam > 16.5 && !M.choice && keep === null) { M._ask({ who: 'El último encargo', text: 'Cuarenta mil dólares. ¿Qué haces con tu parte?', options: [{ id: 'quedar', label: 'Me la quedo', sub: 'La merluza no se pagaba tan bien' }, { id: 'dejar', label: 'Para el escenario', sub: 'Me quedo ocho mil. Para camisas' }], onPick: (id) => { keep = id !== 'dejar'; G.state.uiOpen = true; cam = 40; M._say([keep ? ['Perla', 'Bien hecho. El que regala dinero acaba dando consejos.', 3400] : ['Perla', '... Cállate. No me mires. Es el viento. En cabina cerrada, pero es el viento.', 3800]]); M._later2(3.9, () => { if (run === M.run) { go('fin'); G.state.uiOpen = false; run.cam = 0; sunset = 0; finish(); } }); } }); }
      }
    },
    cleanup() {
      document.body.classList.remove('sr-cielo'); sunset = 0; G.state.uiOpen = !!G.hud?.shopOpen; M._goldTarget = null; G.player.setModelVisible?.(true); M.boat.visible = false; G.story2.speakers.detach(); if (E0.v) for (const v of E0.v) if (v && !v.removed) V.remove(v);
      for (const c of chase) if (c && !c.removed) { c.ai.target = null; c.ai.mode = 'traffic'; c.ai.path = null; c.ai.from = undefined; } for (const p of run.peds) if (p && !p.removed && (p.kind === 'gang' || p === perla)) M._drop(p); G.audio?.setClubTrack?.('medusa'); C.reset(); K.clear();
      for (const v of run.vehicles) if (v && !v.removed && v.type === 'truck') V.remove(v);
    },
  };
}

// ================================================================================================ extra · Escuela de vuelo
// rings { x, y, z }; their heading comes from the path. gold / silver / bronze in seconds
const LESSONS = [
  { id: 'v1', name: 'Vuelta al gallinero', type: 'avioneta', r: 15, sp: 44, at: [100, 45, 1000, HP], sub: 'Garza 2 · un circuito tranquilo alrededor del aeropuerto', pts: [[470, 50, 1000], [816, 68, 918], [828, 82, 638], [500, 90, 540], [120, 90, 540], [-260, 84, 540], [-580, 74, 548], [-815, 62, 770], [-610, 52, 1000], [-200, 46, 1000]] },
  { id: 'v2', name: 'Peinar la playa', type: 'avioneta', r: 14, sp: 46, at: [478, 46, 930, PI], sub: 'Garza 2 · rasante por la orilla. Salude a los bañistas', pts: [[475, 34, 700], [482, 26, 530], [472, 22, 360], [486, 26, 200], [500, 38, 40], [490, 30, -120], [476, 22, -280], [486, 32, -440]] },
  { id: 'v3', name: 'Tetera batida', type: 'acrobata', r: 15, sp: 58, at: [440, 90, 1110, HP], sub: 'Libélula · subidas, bajadas y té por las paredes', pts: [[720, 70, 1110], [937, 130, 985], [937, 185, 735], [720, 110, 610], [503, 48, 735], [503, 120, 985], [720, 185, 1110], [937, 90, 985]] },
  { id: 'h1', name: 'Paseo con Tábano', type: 'heli', r: 9, sp: 14, at: [300, 14, 800, 0], sub: 'Tábano · suave como un ascensor con hambre', pts: [[300, 26, 870], [360, 30, 920], [440, 28, 870], [440, 26, 750], [372, 34, 676], [280, 38, 640], [180, 36, 700], [130, 34, 830], [230, 24, 890]] },
  { id: 'h2', name: 'Entre torres', type: 'heli', r: 9, sp: 12, at: [160, 70, 320, PI], sub: 'Tábano · el centro, sin rozar a ningún abogado', pts: [[160, 60, 240], [160, 55, 160], [160, 52, 80], [80, 55, 80], [80, 60, 0], [0, 60, 0], [0, 60, -80], [-80, 64, -80], [-80, 72, -160]] },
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
    }, { title: L.name.toUpperCase(), sub: `Oro ${secs(L.gold)} · Plata ${secs(L.silver)} · Bronce ${secs(L.bronze)}`, hold: 1.6, then: () => { count = 1; M._checkpoint(L.name, { id: L.id }); M._say([['Baldo', { v1: 'Nada de prisas. Bueno, un poco sí, que lo cronometro.', v2: 'Bajito, pero sin mojarse. Las gaviotas tienen preferencia.', v3: 'Esta no la enseño: la confieso.', h1: 'Con el helicóptero, mimo. Es una lavadora con vocación.', h2: 'Si ves a alguien dentro de una oficina, saluda y sube.' }[L.id]]]); } });
  };
  const ask = () => {
    const ok = G.interiors.menu('ESCUELA DE VUELO', 'Capitán Baldomero Rey, instructor desde el suelo', LESSONS.map((l, k) => { const b = best(l.id), m = b ? medalOf(l, b) : 0; return { label: `${k + 1}. ${l.name}` + (m ? ` · ${MEDAL[m][0]}` : ''), desc: `${l.sub}. ${b ? `Tu mejor tiempo: ${secs(b)}. ` : ''}Oro ${secs(l.gold)}, plata ${secs(l.silver)}, bronce ${secs(l.bronze)}.`, act: () => { menu = 2; G.interiors.closeMenu(); begin(l); } }; })); void ok; menu = 1;
  };
  return {
    intro: Object.keys(M.extraBest).some((k) => k.startsWith('vuelo_')) ? null : [['Baldo', 'Bienvenido a mi escuela. Cinco lecciones, tres medallas y un botiquín.'], ['Telmo', '¿Y usted viene conmigo?'], ['Baldo', 'Yo voy contigo en espíritu. El espíritu pesa menos.']],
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
      if (clock > L.bronze * 1.8) { M._failStory('Se ha hecho de noche en el cronómetro de Baldo'); return; }
      const hit = M._through(q, L.r + 1, L.type === 'heli' ? 28 : 48);
      if (hit === 2) { clock += 5; G.audio?.play?.('fail', { volume: 0.35 }); G.hud?.notify?.('Por fuera: {+5 s}', 1600); }
      if (hit) {
        if (hit === 1) G.audio?.play?.('checkpoint'); if (hit === 1) M.burst.emit(q.x, q.y, q.z, 30, '#2de2e6', 10, 4);
        if (++i >= L.rings.length) {
          const b = best(L.id), was = b ? medalOf(L, b) : 0, rec = !b || clock < b; if (rec) M.extraBest['vuelo_' + L.id] = +clock.toFixed(2);
          const pay = m > was ? MEDAL[m][1] - (was ? MEDAL[was][1] : 0) : m ? 60 : 0, all = LESSONS.every((l) => best(l.id) && medalOf(l, best(l.id)) > 0);
          M._passStory(pay, [['Baldo', m === 3 ? '¡Oro! La tetera te saluda. Yo también, desde el suelo.' : m ? 'Medalla. Pequeña, pero pincha igual.' : 'Has llegado. Tarde, pero entero. Repite.']], `${L.name} · ${secs(clock)}${rec && b ? ' · Récord' : ''}${pay ? ' · +' + formatMoney(pay) : ''}`, { done: all, title: m ? 'MEDALLA DE ' + MEDAL[m][0] : 'SIN MEDALLA' });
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
    intro: [['Baldo', 'Siete azoteas, un Tábano y un depósito optimista. Aterriza en todas. Donde caiga, pero dentro del círculo.'], ['Telmo', '¿Y si caigo fuera?'], ['Baldo', 'Entonces ya no será "aterrizar". Será otra palabra.']],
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
        if (i >= L.length) { M._timerStop(); const b = M.extraBest.azoteas || 0, rec = pts > b; if (rec) M.extraBest.azoteas = pts; M._passStory(b ? 300 + (rec ? 200 : 0) : run.def.reward, [['Baldo', pts > 600 ? 'Siete dianas. Si fueras paloma, te temerían las estatuas.' : 'Siete azoteas y ninguna denuncia. Me conformo.']], `Donde caiga · ${pts} de 700 puntos${rec && b ? ' · Récord' : ''}`); return; }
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
      M._scene([['Nerea', '¿Tú eres el de la camisa? Dicen que corres bien. A ver si también bailas.'], ['Telmo', 'Yo bailo como hablo: poco y con segunda intención.'], ['Nerea', 'Tres canciones, tres bailarines. Gana dos y te enseñamos la reverencia.']], go, crew);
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
  { n: 'La playa', at: [440, 240], y: 0, from: 0.15, h: 190, say: 'Playa Coral. Blando, ancho y lleno de gente que aplaude.' },
  { n: 'Las salinas', at: [-535, 905], y: 0, from: -HP, h: 210, say: 'Las salinas. Si fallas, al menos sales conservado.' },
  { n: 'El muelle', at: [545, 96], y: 0, from: 2.6, h: 220, say: 'El muelle. Doce metros de ancho. El resto es Atlántico.' },
];
function paracaidas(M, run) {
  const G = M.G, A = G.aircraft, W = G.world; let k = run.from?.data.k || 0, pts = run.from?.data.pts || 0, v = null, stage = '', t = 0, air = 0, asked = 0;
  const go = (s) => { stage = run.stage = s; t = 0; };
  const lift = () => {
    const J = SALTOS[k]; go('sube');
    M._fadeTo(() => {
      if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } daylight(G, 7, 18.6, 10.5);
      const s = Math.sin(J.from), c = Math.cos(J.from), x = J.at[0] - s * 430, z = J.at[1] - c * 430; v = M._spawnVeh('avioneta', x, z, J.from, { y: J.h, heading: J.from, driver: 'script', livery: 0 }); if (!v) return; v.name = 'Garza 2 (pilota el loro)';
      A.launch(v, { speed: 36 }); A.autopilot(v, [{ x: J.at[0] + s * 260, y: J.h, z: J.at[1] + c * 260, speed: 34 }, { x: J.at[0] + s * 1500, y: J.h + 40, z: J.at[1] + c * 1500, speed: 50 }]); M._goto({ x, z, y: J.h, heading: J.from }); G.player.rideAs(v, { seat: 0, canLeave: 'jump' }); G.cameraRig?.snapBehind?.();
    }, { title: J.n.toUpperCase(), sub: `Salto ${k + 1} de 3 · Llevas ${pts} puntos`, hold: 1.5, then: () => { go('avion'); if (k) M._checkpoint(J.n, { k, pts }); M._say([['Baldo', J.say]]); G.hud?.help?.(`[${M._k('saltar')}] salta · [${G.input?.device === 'touch' ? 'SALTO' : G.input?.device === 'pad' ? 'A' : 'Espacio'}] abre el paracaídas`, 7000); } });
  };
  return {
    intro: Object.keys(M.extraBest).includes('punteria') ? null : [['Baldo', 'Tres dianas, tres saltos. Yo no subo, así que hoy pilota el loro.'], ['Telmo', '¿El loro sabe volar?'], ['Baldo', 'Es un loro, Telmo.']],
    places: true,
    start() { lift(); },
    update(dt) {
      t += dt; const J = SALTOS[k], P = G.player, p = P.position; if (stage === 'sube' || !stage) return;
      const d = hyp(p.x - J.at[0], p.z - J.at[1]); M.target = { x: J.at[0], z: J.at[1] }; M._cp(0, J.at[0], J.at[1], '#ff3048', 14, J.y); M._cp(1, J.at[0], J.at[1], '#ffd23f', 3.4, J.y + 0.05);
      if (stage === 'avion') {
        M.objective = `Salta con {${M._k('saltar')}} cuando lo veas claro`; if (t > 5 && !asked) { asked = 1; M._say([['Loro', '¡Altitud! ¡Galleta! ¡Salta tú, que yo tengo hijos!', 2400]]); }
        if (!P.vehicle) { go('cae'); air = 0; G.audio?.play?.('shout', { volume: 0.5 }); return; } if (t > 24) { M._failStory('El loro ha dado la vuelta. Se había dejado la galleta'); return; }
      } else if (stage === 'cae') {
        air += dt; const open = P.motion?.kind === 'chute'; M.objective = (open ? 'Planea hasta la {diana}' : 'Cae hacia la {diana} y abre a tiempo') + ` · Alto ${Math.max(0, Math.round(p.y - J.y))} m`;
        if (air > 1 && !open && (P.grounded || P.swimming)) {
          const s = P.swimming ? 0 : Math.max(0, Math.round(100 - Math.max(0, d - 1.5) * 2.6)); pts += s; go('suelo'); M._hideCps(); G.audio?.play?.(s ? 'checkpoint' : 'splash'); if (s > 60) M.burst.emit(p.x, p.y + 1, p.z, 50, '#ffd23f', 8, 6);
          G.hud?.notify?.(`${s > 90 ? '¡Diana!' : s > 50 ? 'Buen salto' : s ? 'Por el barrio' : P.swimming ? 'Al agua' : 'En otro código postal'} {+${s}} · a ${d.toFixed(1).replace('.', ',')} m`, 3000);
          M._say([['Baldo', s > 90 ? '¡En todo el centro! El loro está tomando notas.' : s > 50 ? 'Bien. La diana se ha asustado, y eso cuenta.' : P.swimming ? 'Eso es agua, hijo. La diana es lo rojo.' : 'Has caído. Es lo importante. El sitio ya lo hablaremos.']]);
        }
      } else if (stage === 'suelo') {
        M.objective = `Puntos: {${pts}}`; M.target = null; if (t < 3) return; if (++k < SALTOS.length) { lift(); return; }
        const b = M.extraBest.punteria || 0, rec = pts > b; if (pts < 90) { k = 2; M._failStory(`${pts} puntos de 300. El loro lo haría mejor. Y sin manos`); return; } if (rec) M.extraBest.punteria = pts;
        M._passStory(b ? 250 + (rec ? 250 : 0) : run.def.reward, [['Baldo', pts > 250 ? 'Con esa puntería podrías repartir pizzas desde arriba.' : 'Aprobado. Las rodillas, a la basura, pero aprobado.']], `Puntería · ${pts} de 300 puntos${rec && b ? ' · Récord' : ''}`);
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
    intro: M.extraBest.taxi ? null : [['Tito', 'Aerotaxi Palmera: del atasco al cielo en tres sustos. Me sobra un helicóptero y me faltan pilotos.'], ['Telmo', '¿Qué le pasó al anterior?'], ['Tito', 'Nada. Se casó con una clienta. En el aire. Sin querer.'], ['Tito', 'Tres carreras por turno. Cada cliente tiene su manía: si se la respetas, propina. Si no, opinión.']],
    places: true,
    start() {
      run.quiet = true; list = run.from?.data.list || CLIENTES.map((_, k) => k).sort(() => Math.random() - 0.5).slice(0, 3); i = run.from?.data.i || 0;
      M._fadeTo(() => { daylight(G, 7, 19.5, 11); v = i ? null : M._aircraftAt('H3', 'heli'); if (i) { const p = pad(CLIENTES[list[i - 1]].to); v = M._spawnVeh('heli', p.x, p.z, 0, { y: (p.y || 0) + 14, heading: 0, livery: 2 }); if (v) A.launch(v, { speed: 0 }); } if (v) M._board(v); }, { title: 'AEROTAXI PALMERA', sub: `Turno de tres carreras · ${i ? 'Carrera ' + (i + 1) : 'Bajada de bandera, veinte dólares y un suspiro'}`, then: () => next() });
    },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const C = CLIENTES[list[i]], P = G.player; if (!M._vehOk(v)) { M._failStory('El aerotaxi es ahora un taxi. Y no arranca'); return; }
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
          if (++i >= 3) { const b = M.extraBest.taxi || 0, rec = total > b; if (rec) M.extraBest.taxi = total; M._hideCps(); M._passStory(total + (b ? 0 : run.def.reward), [['Tito', total > 1100 ? 'Tres clientes y tres propinas. Voy a encargar las gorras.' : 'Nadie ha vomitado dentro. Es un buen turno.']], `Aerotaxi Palmera · Turno de ${formatMoney(total)}${rec && b ? ' · Récord' : ''}`); return; }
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
  const G = M.G, W = G.world, I = G.interiors, N = G.npcs, V = G.vehicles, K = G.story2.kit, CAP = 9, talk = new Chatter(M, 14);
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
      ['Tito', 'Un cliente se separa y quiere sacar sus trastos antes de que vuelva el cuñado. La casa está abierta y la furgoneta, enfrente.'], ['Telmo', '¿Qué casa?'],
      ['Tito', 'Hay dos casas con flamenco en la puerta. La suya es la del flamenco tímido: el que le da la espalda a la calle.'], ['Tito', 'Y no cabe todo. Elige lo que valga más, que cobramos a comisión.'],
    ],
    start() { run.quiet = true; daylight(G, 7, 19, 16); M._fadeTo(() => { setup(); const q = van ? beside(van, -3.4) : park, f = W.collideAt(q.x, q.z, 0.4, 0); M._goto({ x: f.x, z: f.z, y: 0, heading: Math.atan2(good.ox - q.x, good.oz - q.z) }); }, { title: 'MUDANZA EXPRÉS', sub: 'Dos casas, dos flamencos y un cuñado en camino', then: () => { go('casa'); M._timerStart(175, 'VUELVE EL CUÑADO', () => { if (stage === 'casa') M._failStory('El cuñado ha vuelto. Y ha pedido que le dejes el sofá donde estaba'); }); G.hud?.help?.('La casa buena es la del {flamenco que da la espalda} a la calle', 7000); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage) return; const P = G.player, sp = W.space?.id; if (!M._vehOk(van)) { M._failStory('La furgoneta ya no es una furgoneta. Es una mudanza en sí misma'); return; }
      if (stage === 'casa') {
        const bar = `Furgón ${load}/${CAP} · ${formatMoney(value)}`; M._goldTarget = null;
        if (sp && sp === good.id) { if (!inside && !I.busy) { inside = true; furnish(); M._hideCps(); M._sayOnce('dentro', [['Telmo', 'Siete trastos y nueve huecos. Esto es como la vida, pero con jamón.']]); } M.target = null; M.objective = hand ? `Saca {${hand.n}} a la furgoneta · ${bar}` : `Elige qué te llevas · ${bar}`; }
        else if (sp && sp === bad.id) {
          if (!granny && !I.busy && I.room) { const q = I.spot(bad.id, 0.3, 2.6, PI); for (const p of [...I.room.peds]) { I.room.peds.splice(I.room.peds.indexOf(p), 1); N.remove(p); } granny = N.spawnPed(q.x, q.z, { y: q.y, arch: 'elder', look: N.makeLook('elder', { female: true, dress: true, dressCol: '#8a5fb0', hairStyle: 'B' }), heading: q.heading, idle: 'argue', persistent: true, keep: true }); if (granny) { granny.room = { name: 'Doña Paquita', lines: ['¡La del flamenco tímido es la otra! ¡El mío es muy sociable!'], idle: 'argue', fixed: true }; I.room.peds.push(granny); }
            wrong++; if (M.timer) M.timer.left = Math.max(15, M.timer.left - 20); G.hud?.notify?.('Casa equivocada {−20 s}', 2600); G.audio?.play?.('fail', { volume: 0.4 }); M._sayNow([['Doña Paquita', wrong > 1 ? '¿Otra vez usted? Siéntese y le hago un café, que así acabamos antes.' : '¡Mi flamenco mira a la calle porque es cotilla! ¡El tímido es el de al lado!']]); if (wrong >= 3) { M._failStory('Doña Paquita te ha adoptado. No puedes irte sin merendar'); return; } }
          M.objective = 'Aquí {no es}. Sal y busca el otro flamenco'; M.target = null;
        } else if (!sp) {
          if (inside || granny) { if (inside && !I.busy) for (const it of items) if (it.mesh) { it.mesh.visible = false; } if (!I.busy) { inside = false; granny = null; } }
          const q = tail(); if (hand) { M._cp(0, q.x, q.z, undefined, 1.4); M.target = q; M.objective = `Mete {${hand.n}} en la furgoneta · ${bar}`; if (M._playerIn(van) || !P.vehicle && hyp(P.position.x - q.x, P.position.z - q.z) < 2.5) { load += hand.s; value += hand.v; done++; G.audio?.play?.('door', { position: van.position }); G.hud?.notify?.(`Cargado: {${hand.n}} · ${CAP - load === 1 ? 'queda 1 hueco' : `quedan ${CAP - load} huecos`}`, 2400); hand = null; P.walkMode = was; if (load >= CAP - 0) M._say([['Telmo', 'Llena. Si respiro dentro, no cierra.']]); } }
          else { M._hideCps(); M._goldTarget = done ? van : null; M.target = done ? van.position : mid; if (!done && !P.vehicle) for (const [k, f] of flam.entries()) if (hyp(P.position.x - f.position.x, P.position.z - f.position.z) < 9) M._sayOnce('fl' + k, [['Telmo', k ? 'Este flamenco me está mirando. De arriba abajo.' : 'Este ni me mira. Le da la espalda a la calle entera.', 2600]]); M.objective = done ? `Vuelve a por más o {arranca} · ${bar}` : 'Entra en la casa del {flamenco tímido}'; if (M._playerIn(van) && done) { M._timerStop(); for (const f of flam) f.visible = false; go('lleva'); M._goldTarget = null; M._say([['Telmo', 'Me llevo esto. El resto, que se lo repartan los cuñados.']]); return; } if (M._playerIn(van) && !done) talk.say('vacia', 'Tito', ['La furgoneta vacía ya sé que anda. Llena, por favor.']); }
        }
      } else if (stage === 'lleva') {
        if (!M._playerIn(van)) { M.objective = 'Vuelve a la {furgoneta}'; M.target = van.position; M._goldTarget = van; if (hyp(P.position.x - van.position.x, P.position.z - van.position.z) > 90) M._failStory('Has abandonado los muebles. Ellos nunca lo harían'); return; }
        M._goldTarget = null; M._cp(0, dest.x, dest.z, undefined, 3.6); M.target = dest; M.objective = `Lleva los trastos a la {casa nueva} · ${formatMoney(value)}`; if (t > 5) talk.say('carga', 'Telmo', ['Algo ha hecho «cuac» ahí detrás. Espero que sea la porcelana.', 'Despacio en las curvas, que ahí detrás todo tiene dueño y opinión.']);
        if (hyp(van.position.x - dest.x, van.position.z - dest.z) < 6.5 && Math.abs(van.speed) < 3) { const k = clamp(van.health / 1000, 0.4, 1), pay = Math.round((250 + value * 0.6 * k) / 10) * 10, b = M.extraBest.mudanza || 0, rec = value > b; if (rec) M.extraBest.mudanza = value; M._passStory(pay + (b ? 0 : run.def.reward), [['Tito', value > 1300 ? 'Qué ojo. Ni un trasto malo. Bueno, el busto da miedo.' : 'El cliente está contento. Ha abrazado la cafetera.']], `Mudanza exprés · Carga tasada en ${formatMoney(value)}${rec && b ? ' · Récord' : ''}`); }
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
    intro: M.extraBest.rescate ? null : [['Socorrista', '¿Usted pilota el Cachalote? Hay una turista a la deriva en un flamenco hinchable. Lleva media hora saludando.'], ['Telmo', '¿Pide ayuda?'], ['Socorrista', 'Pide un mojito. Pero el transbordador de las cinco pasa justo por ahí, y ese no frena ni por flamencos.'], ['Socorrista', 'Póngase encima, baje la cuerda y no se acerque demasiado: el aire de la hélice se los lleva.']],
    places: true,
    start() {
      run.quiet = true;
      if (run.from?.name === 'La turista') { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', P0.x, P0.z, -HP, { y: 40, heading: -HP }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); fz = P0.z + 60; if (girl) { girl.controller = null; N.seatPed(girl, v, 1); } go('vuelve'); return; }
      M._fadeTo(() => { daylight(G, 8, 18.5, 16.8); v = M._spawnVeh('heliPesado', 430, 470, 2.4, { y: 46, heading: 2.4 }); if (v) { A.launch(v, { speed: 0 }); M._board(v); } scene(); }, { title: 'SOCORRO EN EL AGUA', sub: 'Un flamenco, una turista y un transbordador puntual', then: () => { go('busca'); M._timerStart(95, 'TRANSBORDADOR', () => { if (stage === 'busca') M._failStory('El transbordador ha llegado puntual. El flamenco ya no hace pie'); }); } }); },
    update(dt) {
      t += dt; talk.tick(dt); if (!stage || stage === 'fin') return; const P = G.player; if (!M._vehOk(v)) { M._failStory('El Cachalote ha vuelto a su medio natural'); return; }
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
        if (hook >= 1) { M._timerStop(); K.window(null); if (rope) rope.visible = sling.visible = false; N.seatPed(girl, v, 1); G.audio?.play?.('pickup'); M.burst.emit(x, 1, z, 40, '#ff6fa3', 6, 5); go('vuelve'); M._checkpoint('La turista', {}); M._sayNow([['Turista', '¡Qué servicio! En mi hotel el ascensor tarda más. ¿Y el flamenco?'], ['Telmo', 'El flamenco sabe nadar.'], ['Turista', 'Se llama Ernesto.']]); }
      } else if (stage === 'vuelve') {
        fz += 6 * dt; if (ferry) ferry.position.z = fz; const d = hyp(p.x - home.x, p.z - home.z); M.target = home; M._cp(0, home.x, home.z, undefined, 7, home.y); M.objective = 'Llévala al tejado del {hospital}' + (d < 90 ? ` · ${Math.round(y - home.y)} m` : ''); if (t > 9) talk.say('charla', 'Turista', ['Yo solo quería broncearme un poco más al este.', '¿Eso de ahí es Cuba? ¿No? ¿Y eso?', 'Voy a ponerle una reseña. ¿Con cuántas hélices?'], 11);
        if (v.air.onGround && d < 8.5 && Math.abs(y - home.y) < 1.8) { N.unseatPed(girl); const b = M.extraBest.rescate || 0, s = Math.round(run.t), rec = !run.from && (!b || s < b); if (rec) M.extraBest.rescate = s; go('fin'); M._hideCps(); M._passStory(b ? 350 + (rec ? 200 : 0) : run.def.reward, [['Turista', '¿Y el mojito?'], ['Telmo', 'En urgencias se lo preparan. Con suero.']], `Socorro en el agua · ${s} s${rec && b ? ' · Récord' : ''}`); }
      }
    },
    cleanup() { if (girl && !girl.removed) { if (girl.seat || girl.position.y < 5) M._drop(girl); } K.clear(); },
  };
}

// ================================================================================================ extra · Tinta en el cielo
// Closed drawings on a level plane, in metres round the middle of the bay. The hand has to stay within reach of the line with the smoke on
const FIGURAS = [
  { id: 'sol', n: 'El sol', pts: () => ring(64, (a) => [Math.sin(a) * 230, Math.cos(a) * 230]), say: 'Un círculo. El sol. Lo dibuja hasta un niño. Bueno, un niño con licencia.' },
  { id: 'ocho', n: 'El infinito', pts: () => ring(96, (a) => [Math.sin(a) * 340, Math.sin(a * 2) * 185]), say: 'Un ocho tumbado. El infinito. O las gafas de mi abuela.' },
  { id: 'gota', n: 'La medusa', pts: () => ring(110, (a) => { const r = 235 + 62 * Math.cos(a * 4); return [Math.sin(a) * r, Math.cos(a) * r]; }), say: 'Y la medusa de Perla. Cuatro jorobas. Redondeadas, que es una señora.' },
];
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * TAU));
function acrobacia(M, run) {
  const G = M.G, A = G.aircraft, K = G.story2.kit, C = { x: 760, z: 420, y: 130 }; let k = run.from?.data.k || 0, tot = run.from?.data.tot || 0, v = null, L = null, i = 0, stage = '', t = 0, sum = 0, n = 0, trace = [], lost = 0, sheet = run.data.album = run.from?.data.sheet?.slice() || [], tick = 0, smoke = 0;
  const go = (s) => { stage = run.stage = s; t = 0; }, at = (j) => { const q = L[(j + L.length) % L.length]; return { x: C.x + q[0], y: C.y, z: C.z + q[1] }; };
  const begin = () => {
    const F = FIGURAS[k]; L = F.pts(); i = 0; sum = 0; n = 0; trace = []; lost = 0; smoke = 0; go('espera');
    M._fadeTo(() => { daylight(G, 7, 18.3, 15); if (v && !v.removed) { G.player.exitVehicle?.(true); G.vehicles.remove(v); } const a = at(0), b = at(2), h = Math.atan2(b.x - a.x, b.z - a.z); v = M._spawnVeh('acrobata', a.x - Math.sin(h) * 190, a.z - Math.cos(h) * 190, h, { y: C.y, heading: h, livery: k % 2 }); if (v) { A.launch(v, { speed: 50 }); M._board(v); } }, { title: F.n.toUpperCase(), sub: `Dibujo ${k + 1} de 3 · con el humo encendido y sin salirte de la línea`, hold: 1.4, then: () => { go('vuela'); if (k) M._checkpoint(F.n, { k, tot, sheet: sheet.slice() }); M._say([['Baldo', F.say]]); G.hud?.help?.(`[${M._k('humo')}] enciende el humo. Sigue los {anillos} a ${C.y} m`, 7000); } });
  };
  // the drawing as Baldo sees it from the ground: the model in dots, what came out in ink
  const paint = (F, score) => { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 220; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 220), S = 0.27, X = (q) => 150 + q[0] * S, Y = (q) => 110 + q[1] * S; g.addColorStop(0, '#5aa9dc'); g.addColorStop(1, '#cfe7ef'); c.fillStyle = g; c.fillRect(0, 0, 300, 220); c.setLineDash([3, 6]); c.strokeStyle = '#ffffffaa'; c.lineWidth = 2; c.beginPath(); F.pts().forEach((q, j) => (j ? c.lineTo(X(q), Y(q)) : c.moveTo(X(q), Y(q)))); c.closePath(); c.stroke(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round'; for (const [w, col] of [[11, 'rgba(255,79,154,.35)'], [5, '#ff4f9a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); let on = false; for (const q of trace) { if (!q) { on = false; continue; } if (on) c.lineTo(X(q), Y(q)); else c.moveTo(X(q), Y(q)); on = true; } c.stroke(); } return { cv, caption: `${F.n} · ${score}/100` }; };
  return {
    intro: M.extraBest.tinta ? null : [['Baldo', 'La Libélula escupe humo de colores. Yo de joven escribía el nombre de mi novia. Se llamaba Encarnación: gastaba tres depósitos.'], ['Telmo', '¿Y hoy qué escribimos?'], ['Baldo', 'Tres dibujos sobre la bahía. Yo los miro desde aquí, que se ve igual y no se cae uno.']],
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
          M._say([['Baldo', score > 80 ? ['Eso es un sol. Me he puesto crema.', 'Infinito perfecto. Se me ha hecho corto.', 'La medusa me ha guiñado un ojo. ¡Y no le has dibujado ojos!'][k] : score > 45 ? 'Se reconoce. Con cariño y entornando los ojos, se reconoce.' : ['Bonita patata.', 'Eso es un tres con hipo.', 'Parece un huevo en una pelea.'][k]]]);
        }
      } else if (stage === 'mira') {
        M.objective = `Total: {${tot}} de ${(k + 1) * 100}`; M.target = null; if (t < 4.6) return; if (++k < 3) { begin(); return; }
        const b = M.extraBest.tinta || 0, rec = tot > b; if (tot < 120) { k = 2; M._failStory(`${tot} puntos de 300. La bahía ha pedido una goma de borrar`); return; } if (rec) M.extraBest.tinta = tot; go('fin'); K.sheet(sheet); M._later2(7, () => K.sheet(null)); const S = sheet; M._passStory(b ? 300 + (rec ? 250 : 0) : run.def.reward, [['Baldo', tot > 240 ? 'Los cuelgo en el aeroclub. Entre la foto del loro y la otra foto del loro.' : 'Arte moderno. En el museo cobran por cosas peores.']], `Tinta en el cielo · ${tot} de 300 puntos${rec && b ? ' · Récord' : ''}`); K.sheet(S);
      }
    },
    cleanup() { if (v && !v.removed) v.air.smoke = false; K.clear(); },
  };
}

// ================================================================================================ the module
export class Story2 {
  constructor(G) { this.G = G; this._t = 0; this.lessons = LESSONS; this.roofs = ROOFS; }
  init() {
    const G = this.G, M = G.missions, I = G.interiors, C = G.club, W = G.world, N = G.npcs;
    if (!M?.addStory || !I || !C || !W?.doorById?.('club')) return;
    this.speakers = new Speakers(G); this.kit = new Kit(G, M);
    G.events.on('ready', () => { try { this.kit.warm(); } catch (e) { console.warn('[story2 warm]', e); } });
    // shots fired by Telmo, for the missions that forbid them
    G.events.on('shot', (e) => { if (M.run && (e?.shooter === 'player' || e?.shooter === G.player)) M.run.data.shots = (M.run.data.shots || 0) + 1; });
    // ---- people who give work
    const pd = C.at(-17.3, 10.9, 0, 0, { via: 'clubBack' }), pe = C.at(-19.1, 9.9); pd.ped = { x: pe.x, z: pe.z };
    M.addGiver('perla', pd, { name: 'Doña Perla', speaker: 'Perla', idle: 'armsCrossed', look: () => N.makeLook('perla', { bag: false }) });
    const bd = I.spot('aeroclub', 1.7, 7.6, 0), be = I.spot('aeroclub', 3.4, 7.5, 0); bd.ped = { x: be.x, z: be.z };
    M.addGiver('baldo', bd, { name: 'Capitán Baldo', speaker: 'Baldo', look: () => LOOKS.baldo(N) });
    const vd = W.doorById('valcarcel');
    M.addGiver('chispa', { x: vd.ox + Math.sin(vd.heading) * 5, z: vd.oz + Math.cos(vd.heading) * 5, heading: vd.heading }, { name: 'Chispa' });
    // ---- Act 2, first half. Order = save format
    M.addStory({ id: 'medusa', title: 'La luz del fondo', giver: 'perla', reward: 3500 }, medusa);
    M.addStory({ id: 'puerta', title: 'Noche en la puerta', giver: 'perla', reward: 4000 }, puerta);
    M.addStory({ id: 'altavoz', title: 'Bajo continuo', giver: 'tito', reward: 4500, needCar: true }, altavoz);
    M.addStory({ id: 'alas', title: 'Alas prestadas', giver: 'baldo', reward: 4500, places: true }, alas);
    M.addStory({ id: 'tejados', title: 'Azotea con vistas', giver: 'chispa', reward: 5500 }, tejados);
    // ---- Act 2, second half
    const qz = M._findSpot(-72, -88, (x, z) => W.isSidewalk(x, z) && M._free(x, z, 1.6), 24);
    M.addGiver('quiroga', { x: qz.x, z: qz.z, heading: -HP }, { name: 'la teniente Quiroga', speaker: 'Quiroga', idle: 'text', look: () => LOOKS.quiroga(N) });
    M.addStory({ id: 'sobrevuelo', title: 'Fotos de familia', giver: 'marisol', reward: 6000, places: true }, sobrevuelo);
    M.addStory({ id: 'quiroga', title: 'La silla de Ramos', giver: 'quiroga', reward: 6500 }, quiroga);
    M.addStory({ id: 'carga', title: 'Correo nocturno', giver: 'baldo', reward: 7500, places: true }, carga);
    M.addStory({ id: 'pista', title: 'Salida internacional', giver: 'marisol', reward: 9000, needCar: true }, pista);
    M.addStory({ id: 'sol', title: 'Sol rojo', giver: 'perla', reward: 40000 }, sol);
    // ---- extras
    M.addExtra({ id: 'vuelo_anillos', title: 'Escuela de vuelo', giver: 'baldo', reward: 0, repeat: true, foot: true, places: true, spot: I.spot('aeroclub', -4.4, 2.0, PI), label: 'Escuela de vuelo' }, vuelo);
    const hp = W.places?.heliport || { x: 296, z: 742 };
    M.addExtra({ id: 'aterrizaje', title: 'Donde caiga', reward: 1500, repeat: true, foot: true, places: true, spot: { x: hp.x + 6, z: hp.z - 1.5 }, label: 'Donde caiga: siete azoteas' }, aterrizaje);
    M.addExtra({ id: 'ronda', title: 'Baile de la Medusa', reward: 1200, repeat: true, foot: true, places: true, spot: C.at(-7.9, 9.6, 0.6, HP), label: 'Baile de la Medusa', confirm: 'retar a los bailarines de la casa', when: () => C.open && !(C.inside && C.show) }, ronda);
    const free = (x, z, r = 30) => M._findSpot(x, z, (a, b) => M._free(a, b, 1.6) && !W.isRoad(a, b) && !W.isWater(a, b), r), rent = W.doorById('heliport');
    M.addExtra({ id: 'paracaidas', title: 'Puntería', reward: 1800, repeat: true, foot: true, places: true, spot: free(-190, 896), label: 'Puntería: saltos en paracaídas' }, paracaidas);
    M.addExtra({ id: 'taxi_aereo', title: 'Aerotaxi Palmera', reward: 600, repeat: true, foot: true, places: true, spot: free((rent?.ox ?? 296) - 9, (rent?.oz ?? 744) - 1), label: 'Aerotaxi Palmera' }, taxi_aereo);
    M.addExtra({ id: 'mudanza', title: 'Mudanza exprés', reward: 700, repeat: true, foot: true, places: true, spot: free(-404, -166), label: 'Mudanza exprés' }, mudanza);
    M.addExtra({ id: 'rescate', title: 'Socorro en el agua', reward: 2000, repeat: true, foot: true, places: true, spot: free(446, 400), label: 'Socorro en el agua' }, rescate);
    M.addExtra({ id: 'acrobacia', title: 'Tinta en el cielo', reward: 2200, repeat: true, foot: true, places: true, spot: free(-140, 896), label: 'Tinta en el cielo: humo de colores' }, acrobacia);
    for (const d of M.extras) if (d.trigger?.space) { const o = d.trigger.obj.userData; o.h = 1.8; o.beam.scale.y = 1.8; }
  }
  update(dt) {
    if ((this._t -= dt) > 0) return; this._t = 0.4; this.speakers?.watch();
    // Perla is in one place at a time: while she waits in her dressing room, the one of the office is away (but she still sings)
    const M = this.G.missions, C = this.G.club; if (!C?.inside || !M) return;
    const there = !!M.contacts.perla?.ped && !M.contacts.perla.ped.removed, on = !there || C.show?.id === 'perla';
    if (C._perlaOn !== on) C.setPerla(on);
  }
}
void lerp; void TAU;
