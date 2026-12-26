// SOL ROJO — Puerto Palmera. G.interiors: enterable buildings. Contract: DESIGN-V2.md, section 5 ("sky pockets").
// One room exists at a time, built straight above its door (same x, z) with the floor at y = SPACE_Y.
// Layout of this file: texts, textures (surfaces, windows, pictures), materials + Kit (geometry writer), F (furniture),
// rooms (homes, public buildings, shops, hand-made places), television, class Interiors (transitions, people, uses, menus).
// A room is built from its door's own seed: same door, same room. A whole room is two draw calls plus its moving parts.
//
// Because x, z are the real ones, a room with several doors (terminal, club) is as big as its building and every door sits
// where it is outside. Doors with `space: id` share the room of door `id`, which is the anchor of the local frame.
//
// Floors: an anchor door may list lift stops, floors: [{ id, label, kind }]. Each stop is its own room in the same pocket,
// so its space id is `anchorId@floorId`. The street level is floor null and its space id is the anchor id.
// Outdoor doors above the street (roof huts) carry y, floor, at and street: see world.addDoor.
//
// Local frame of a room: origin = the anchor door, on the floor. +Z goes into the building, +X is to the LEFT of someone who
// walks in (same convention as vehicles). Rooms only turn in multiples of 90 degrees.
import * as THREE from 'three';
import { SPACE_Y } from './layout.js';
import { buildModel } from './carmodels.js';
import { makeRng, canvasTexture, clamp, smoothstep, wrapAngle, formatMoney, TAU } from './util.js';

const FADE = 0.28;
const _q = new THREE.Vector3();
const round90 = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);

// ================================================================================================ texts
const TXT = {
  cook: ['Huele a sofrito y a paciencia.', 'Tres croquetas en la sartén. No he visto nada. Nada.', 'El reloj del horno marca las 12. Siempre marca las 12.'],
  water: ['Agua del grifo. Con matices.', 'Fresca. Sabe a tubería con historia.'], cooler: ['Glu, glu. El rumor de la oficina, en vaso.', 'Agua gratis. Lo único honrado del edificio.'],
  toilet: ['Adiós, viejo amigo.', 'Funciona. Es más de lo que esperaba.', 'Hay un crucigrama a medias. "Rodaje, nueve letras". No.'], mirror: ['Veinte meses fuera y el pelo sigue igual de rebelde.', 'Guapo no sé. Convincente, seguro.', 'Tengo una croqueta en la barba. Desde cuándo.'],
  duck: ['Cuac. Este sabe cosas.', 'El pato me ha visto. El pato no hablará.'], fish: ['Me miran como si debiera dinero. También ellos.', 'Uno lleva mi andar.', 'Hay un castillo. Hasta los peces tienen mejor piso que yo.'],
  mail: ['Facturas, facturas y una postal: "No vuelvas. Besos".', 'El 3.º B recibe catálogos de paracaídas. Vive en un tercero.', 'Una carta para "el de la camisa". Me la quedo.'], cork: ['"Quien robe mi yogur lo pagará. — Paqui". Paqui da miedo.', '"Curso de castañuelas, cancelado por los vecinos".', '"Se vende sofá. Tiene personalidad y un muelle".'],
  stairs: ['Nueve pisos a pie. Para eso inventaron el ascensor y la dignidad.', 'La escalera cruje en do menor. Mejor el ascensor.'], liftOut: ['"Ascensor en revisión. Técnico en el mismo sitio desde junio".'],
  pc: ['Tiene 47 ventanas abiertas y ninguna da a la calle.', 'Un solitario a medio perder.', 'La contraseña está en un papelito. En el monitor.', '"¿Desea guardar los cambios?" Ojalá.'], copPc: ['Buscan a un varón con un sol pintado en la espalda. Qué mala suerte, ese hombre.', 'Informe: "El sospechoso huyó a velocidad de persona inocente".'],
  wareh: ['Inventario: 400 cajas. Contenido: "cosas".', 'Alguien ha pedido 12.000 pajitas. Con urgencia.'], copier: ['He fotocopiado mi mano. Ya tengo coartada.', 'Atasco de papel en la bandeja 2. Y en mi vida.'], forklift: ['La llave está puesta. La prudencia también, por hoy.', 'Pone "solo personal autorizado". Yo me autorizo a mirar.'],
  tv: { news: 'Noticias Palmera: "La policía sigue una pista de croqueta".', novela: '"¡Esa bechamel no es tuya, Rodolfo Alberto!"', tienda: '¡Compre ya la Medusa 3000! Corta, pica y se queja.', futbol: 'Palmera C. F., 0. Los otros, también 0. Minuto 93 desde hace una hora.', tiempo: 'Mañana, sol. Pasado, sol. El jueves, sol con ganas.', carta: 'Carta de ajuste. Lo mejor de la noche.' },
  vinyl: ['"Grandes éxitos del silencio, vol. 2". Tentador.', 'Los Farolillos, primera edición. Con mancha original.', 'Un disco de sirenas de barco. Tres horas.'], darts: ['Diana. En la diana de al lado.', 'He clavado el dardo en la pared. Decorativo.', 'Triple veinte. No lo ha visto nadie. Nunca lo ve nadie.'], pool: ['La blanca ha entrado. Las demás, mirando.', 'Bola ocho a la tronera. Era la primera. Vaya.', 'Carambola a cuatro bandas. Cinco si cuentas la lámpara.'],
  scale: ['La báscula ha dicho "de uno en uno".', 'Peso lo mismo, más las croquetas.'], atm: ['Saldo: 37 céntimos. Y una palmadita en la espalda.', '"¿Se encuentra bien?" Hasta el cajero lo pregunta.', 'Comisión por consultar la comisión. Artistas.'], under: ['Aquí falta media transmisión. O sobra media.', 'Tito ha escrito "bonito" en el cárter. Con cariño.'], titoPc: ['Tito va perdiendo al solitario. Contra sí mismo.', 'Una hoja de cálculo que se llama "MULTAS (de otros)".'],
  radar: ['Un punto verde. Si se mueve, es un avión. Si no, es mermelada.', 'Aquí pone "gaviota". Han abierto expediente a una gaviota.'], radio: ['"Torre, aquí Garza Dos. He perdido las gafas. ¿Por dónde quedaba el suelo?"', '"Torre, repetimos: el loro NO está autorizado a pedir pista."'], board: ['"Puerto Palmera: ya ha llegado". Pues sí.', '"Cualquier sitio, 23:59". Me lo apunto.', 'Villa Nieve, retrasado por mucho frío. Aquí lo compran.'], belt: ['Esa maleta roja lleva dando vueltas desde que me fui.', 'Dicen que quien la abra tendrá que quedarse con ella.'], trophies: ['"Segundo premio de aterrizajes. Participantes: uno."', '"Al mejor susto, 1989". Hay foto del susto.', '"Concurso de paellas". En un aeroclub. Bien.'],
  wait: ['Me siento. Mis rodillas aplauden.', 'Aquí el tiempo pasa y no saluda.', 'Un minuto. Dos. Ya soy mueble.'], snack: ['Bolsa de Churrito. Aire premium con cuatro patatas.', 'Una Mango Cola. Fría como mi expediente.', 'Barrita energética. Sabe a caja, pero anima.'], cold: ['Frío, dulce y sin mango.', 'Burbujas hasta en las ideas.', 'Se me ha congelado una muela. Vale la pena.'], stuck: ['Se ha quedado enganchado. Clásico.', 'La máquina ha tragado y ha sonreído.'],
  sofa: ['Cinco minutos. Bueno, seis.', 'Este sofá tiene más horas que un taxista.', 'Se está bien. Sospechosamente bien.'], bedNo: 'Con la policía en la puerta no hay quien pegue ojo.', shower: ['Agua caliente. Por fin alguien paga las facturas.', 'He cantado. Pido perdón al edificio.'],
  mine: ['Croqueta de ayer. Sigue siendo mejor que mucha gente.', 'Medio limón y esperanza. Me quedo la tortilla.', 'Un táper sin nombre. En mi propia nevera. Me lo como.'], theirs: ['Un yogur que pone "NO TOCAR". Tocado.', 'Tortilla de patatas. Con cebolla: gente de bien.', 'Un táper de croquetas. Me llevo dos. Vale, cuatro.', 'Gelatina de color inexplicable. Pasa sola.'], fridgeNo: ['Ya no queda nada. Ni la luz tiene ganas.', 'Hielo y remordimientos. Suficiente por hoy.'],
  nothing: ['Calcetines desparejados. Una vida entera de calcetines.', 'Un cajón lleno de otros cajones más pequeños.', 'Pilas gastadas, un mechero y un menú de 1998.', 'Cables. Nadie sabe de qué. Nadie los tira.', 'Nada. Bueno, polvo con antigüedad.'], done: ['Aquí ya he mirado. Dos veces sería feo.', 'Vacío. Y sé de quién es la culpa.'], intruder: ['¿Y usted quién es? Bueno, límpiese los pies.', 'Si es por la gotera, llega dos inviernos tarde.', '¡Anda! Un señor en mi salón. Con flores.', 'La puerta estaba abierta. Eso no es una invitación, ¿eh?', 'Si viene a vender algo, ya no compramos nada desde el piano.'], owned: ['¡Oiga! ¡Que eso es mío!', '¡Eh! ¿Le ayudo a llevarse también el sofá?', '¡Suelte eso o llamo a mi hermana, que es peor que la policía!'], callCops: '¡Policía! ¡Un señor con flores en la camisa, en mi casa!',
  arcade: ['Fin de la partida. Récord: "TITO". Cómo no.', '¡Récord! Pongo mis iniciales: NV. Nadie vino.', 'Me ha ganado una gamba. Con un solo botón.'], claw: ['La pinza tiene miedo al compromiso.', 'Casi. Lo ha rozado con cariño y se ha ido.'], clawWin: '¡Un peluche! Se llama Expediente.', juke: ['Suena algo de Los Farolillos. O una avería. Bonito igual.', 'Un bolero. Los de la barra lloran con disimulo.'],
  rich: ['¿Es usted el de la piscina o el de los cuadros?', 'No pise la alfombra. Tiene más años que su familia.', 'Mi abogado vive arriba. Bueno, en el armario.'], portera: ['Al del cuarto le llegan paquetes a las tres. DE LA MAÑANA.', 'Yo no soy cotilla. Me lo cuentan todo porque pregunto.', 'Usted es el hijo de la Varela. Qué camisa. Qué barbaridad.', 'Límpiese los pies, que acabo de fregar en 1997.'],
  hotel: ['Bienvenido. El desayuno es hasta las diez y la discusión, hasta las once.', 'Tenemos vistas al mar. Desde el tejado, de puntillas.'], motel: ['La siete está libre. Siempre está libre. No pregunte.', 'Aquí nadie se llama como dice. Ni el flamenco.', 'Toallas, dos dólares. Silencio, cinco.'], guest: ['He pedido vistas al mar y me han dado un cuadro.', '¿Usted también oye el flamenco por las noches?', 'Venía dos días. En abril.'],
  officeRec: ['¿Tiene cita? No la tiene nadie. Es un concepto.', 'Séptima planta, tercera puerta, segunda oportunidad.'], valcRec: ['El señor Valcárcel no recibe. Ni devuelve.', 'La playa abre en 2031. Bueno, lo que era la playa.', 'Le tomo nota y la pierdo. Es el procedimiento.'], valcSec: ['El señor Valcárcel está volando. Literalmente.', 'Esos planos no los ha visto usted. Yo tampoco.'], exec: ['Comprar. Vender. Comer. En ese orden, si da tiempo.', 'Mi asesor me ha recomendado otro asesor.'], guard: ['Circule. Con elegancia, que esto es mármol.', 'Llevo doce años de pie. Mis zapatos piden la jubilación.'], worker: ['Estoy en una reunión. Con el café.', 'Si pasa el jefe, usted es de Informática.', 'El informe está casi. Casi empezado.', 'Tenemos una sinergia en la impresora.'], ware: ['¿Dónde quieres esto? ¿Y esto otro? ¿Y a mí?', 'Lo frágil va abajo. Así ya no es frágil.', 'Si se cae una caja, no la hemos visto caer.'], janitor: ['Aquí guardo lo que nadie quiere. Tengo de todo.', 'No toque la bici. Es de mi otro yo, el deportista.'],
  client: ['Solo estoy mirando. Desde las diez.', '¿Trabaja usted aquí? Tiene cara de saber precios.', 'Lo quería en azul. No sé el qué.', 'Mi mujer me ha dicho "ahora salgo". Era martes.'], diner: ['La croqueta, bien. La vida, regular.', 'No me mire el plato, que se enfría de vergüenza.', 'Aquí se come de miedo. El miedo es la cuenta.'], barfly: ['Yo antes tenía un barco. Antes de tener un bar.', 'La próxima la paga usted. Es tradición desde hoy.', 'Mi psicólogo se llama Paco y tira cañas.', 'Tres hielos. Cuatro es un iglú.'], laundry: ['Entran doce calcetines y salen once. Aquí hay mafia.', 'Vengo por el ruido. En casa hay demasiado silencio.'], salon: ['Rosi me peina desde que el muelle era de madera.', 'Dicen que Valcárcel lleva peluquín. Lo dice Rosi. Lo sabe todo el mundo.'],
  gunGranny: ['Mi nieto vende hierros. Yo calceta. Lo mío abriga.', '¿Un chaleco? Te hago uno de punto. Las balas se lían.', 'Límpiate los pies, que el suelo es más viejo que tu delito.'], cops: ['Circule, que aquí ya hay bastante gente que no hace nada.', 'Si viene a confesar, coja número.', '¿Esa camisa es legal? Bueno. Hoy sí.'], sergeant: ['Denuncias, a la izquierda. Croquetas, a la derecha.', 'Ramos está reunido. Con su almohada.'], report: ['¿Le han robado el coche? Aquí pone que el que roba es usted.', 'Rellene el impreso A. Luego lo rompemos juntos.', 'El ordenador solo tiene solitario. Pero le escucho.'], robbed: ['Me han robado la cámara, la cartera y la ilusión.', 'Un señor muy amable me llevó las maletas. Muy lejos.'], prisoner: ['Yo no fui. Y si fui, no lo recuerdo. Y si lo recuerdo, fue bonito.', 'La cama es dura, pero la compañía es peor: soy yo.', 'Dile a Marisol que no he dicho nada. Bueno, casi.'],
  doctor: ['Tiene usted el colesterol de un cine entero.', 'Respire. Muy bien. Eso son treinta dólares.', 'Reposo, sopa y menos persecuciones.'], nurse: ['No corra por el pasillo. Aquí ya tenemos bastante.', 'La gelatina se mueve sola. Está en estudio.'], patient: ['Me caí de un sitio que no puedo decir. Era un tejado.', '¿Trae croquetas? Entonces no moleste.'], admission: ['Coja número. El 912. Vamos por el 47.', '¿Le duele aquí o le duele la factura?'], waiting: ['Entré por un esguince. Ya se me ha curado solo.', 'Llevo aquí desde la gripe anterior.'],
  cineClerk: ['Hoy ponen "Croquetas de pasión". Traiga pañuelos y hambre.', 'Palomitas saladas, dulces o emocionales.'], cinephile: ['El plano de la freidora dura nueve minutos. Nueve.', 'El libro era mejor. El libro era un recetario.'], audience: ['¡Chis!', 'Baje la cabeza, que tapa a Rodolfo Alberto.', 'No me cuente el final. Yo lo escribí.'], apprentice: ['Tito dice que aprenda mirando. Llevo dos años mirando.', 'Le he puesto las ruedas. Las cuatro. Al mismo coche.', 'Si suena "clonc", es normal. Si deja de sonar, corra.'],
  teller: ['¿Ingresar o retirar? Lo segundo, por favor, con papeles.', 'Su cara me suena. De un cartel, creo.', 'La cámara es nueva. La anterior… bueno, ya sabe.'], queue: ['Delante de mí había una señora. Se jubiló.', 'Yo solo venía a cambiar un billete. En primavera.'], checkin: ['¿Equipaje? ¿Remordimientos? Eso va en cabina.', 'Ventanilla o pasillo. El ala se reserva aparte.'], info: ['La salida está donde la entrada, pero al revés.', 'Pista a la derecha, café a la izquierda, paciencia en todas partes.', 'El Aeroclub está siguiendo la valla. Si oye un loro, ha llegado.'], security: ['Quítese el cinturón, los zapatos y esa actitud.', 'Líquidos no. Croquetas, depende.'], passenger: ['Mi vuelo sale en dos horas. Llevo aquí seis.', 'He facturado a mi marido por error.', 'Dicen que el piloto tiene miedo a las alturas. Risas, ¿no?'], towerGuard: ['Arriba mandan los del radar. Abajo mando yo. El ascensor es neutral.', 'Si sube, no toque el botón rojo. Ni el amarillo. Ni nada.'], atc: ['Garza Dos, pista libre. Garza Dos, eso es la playa. Garza Dos…', 'Silencio. Estoy aparcando un avión.', 'Vemos toda la ciudad. También su azotea.'],
  parrot: ['¡Altitud! ¡Altitud! ¡Galleta!', '¡Baldo no despega! ¡Baldo no despega!', '¡Viento de cola, cobarde!'], pilot: ['En mis tiempos volábamos con mapa y con bigote.', 'Baldo es el mejor instructor. Desde el suelo no hay otro igual.'], heli: ['Aerotaxi Palmera: del atasco al cielo en tres sustos.', 'El Tábano pequeño, el Cachalote grande. No los alimente.'],
  clerk: { any: ['¿Le ayudo o va a mirar mucho rato?', 'Si lo rompe, lo cuenta usted.'], cafe: ['¿Lo de siempre? No sé qué es, pero suena bien.', 'El café, solo. Como mi agenda.'], pizza: ['La cuatro quesos lleva tres. El cuarto es la actitud.', 'Con piña cobramos la mirada.'], pollo: ['¡Sin frenos y sin plumas! Perdón, me obligan a decirlo.'], tacos: ['La salsa de la casa viene con abogado.'], helados: ['El de croqueta gusta. Nadie lo admite.'], panaderia: ['Recién hecho. Hace un rato.'], fruteria: ['Esos mangos sí son mangos. No como otros.', 'La sandía se elige con el oído. Y con fe.'], market: ['Abrimos 24 horas. Yo también, y se nota.'], kiosk: ['Hoy sale usted en la página cuatro. De espaldas.'], hardware: ['¿Tornillo del ocho? Del ocho y medio. Hay que saber pedir.'], books: ['Silencio. Los libros están leyendo.'], fashion: ['Esa camisa que lleva… valiente. Muy valiente.', 'El espejo adelgaza. El precio también.'], shoes: ['Eso que lleva ya no son zapatos: son un recuerdo.'], surf: ['La ola perfecta fue ayer. Siempre es ayer.'], optics: ['¿Cuántos dedos ve? ¿Y dólares?'], laundry: ['Las manchas salen. Las de la conciencia, otro programa.'], tattoo: ['Sin dolor. Para mí.', 'Hoy croquetas y anclas a mitad de precio.'], bar: ['Aquí no se fía. Aquí se confía. Y se cobra.', '¿Qué va a ser? Y no diga "lo de siempre", que es su primer día.'], cocktail: ['La Medusa Picante se toma con gafas.', 'Lleva sombrilla porque dentro hace mucho sol.'], music: ['Si toca "esa" canción, le cobro la guitarra.'], electro: ['Seis televisores, un solo canal bueno. Ninguno.'], pharmacy: ['Eso con agua. Y sin conducir. Usted, sobre todo.'], salon: ['Siéntate, cariño, y cuéntamelo. O te lo cuento yo.'], flowers: ['Las rosas para pedir perdón, los cactus para no pedirlo.'], arcade: ['No sacuda las máquinas. Las máquinas le sacuden a usted.'], insure: ['Cubrimos todo menos lo que pasa.'], miniBank: ['¿Tiene un momento para hablar de su saldo? Será breve.'], lottery: ['Toca siempre. A otro.'] },
};

// ================================================================================================ textures
// Surfaces: one texture array (256 px layers, neutral greys: the vertex colour gives the tint), so that every wall, floor and
// piece of furniture of a room is a single draw call. Pictures, labels and signs: one atlas. Windows: one atlas of panoramas.
const LAYERS = ['plain', 'planks', 'herring', 'tile', 'hex', 'checker', 'terrazzo', 'concrete', 'carpet', 'fabric', 'wood', 'plaster', 'stripes', 'leaves', 'fans',
  'brick', 'brushed', 'panels', 'marble', 'leather', 'knit', 'quilt', 'pegs', 'card', 'rugA', 'rugB', 'slats', 'subway', 'corrug', 'dots', 'crate', 'persian'];
const LAY = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
// repeats per metre
const LSCALE = { plain: 0.5, planks: 0.5, herring: 0.62, tile: 0.62, hex: 0.8, checker: 0.5, terrazzo: 1.15, concrete: 0.3, carpet: 1, fabric: 2, wood: 0.8, plaster: 0.4, stripes: 1, leaves: 0.8, fans: 1.1,
  brick: 0.8, brushed: 0.8, panels: 0.55, marble: 0.35, leather: 1.4, knit: 1.2, quilt: 1.6, pegs: 1.2, card: 0.9, rugA: 1, rugB: 1, slats: 1.1, subway: 0.9, corrug: 1, dots: 1.2, crate: 0.8, persian: 1 };

function drawLayer(x, name, r) {
  const S = 256, g = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  const fill = (v) => { x.fillStyle = g(v); x.fillRect(0, 0, S, S); };
  const grain = (n, lo, hi, a, w = 2, h = 2) => { for (let i = 0; i < n; i++) { x.fillStyle = g(r() < 0.5 ? lo : hi, a * r()); x.fillRect(r() * S, r() * S, w * (0.5 + r()), h * (0.5 + r())); } };
  const rect = (a, b, c, d, v, al = 1) => { x.fillStyle = g(v, al); x.fillRect(a, b, c, d); };
  const board = (x0, y0, w, h, v, vert) => { // one plank with grain
    rect(x0, y0, w, h, v);
    x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip();
    for (let i = 0; i < 9; i++) {
      const k = r(), d = 14 + r() * 26; x.strokeStyle = g(v - d, 0.35); x.lineWidth = 0.7 + r() * 1.2; x.beginPath();
      if (vert) { const px = x0 + k * w; x.moveTo(px, y0); x.bezierCurveTo(px + 4 * (r() - 0.5), y0 + h * 0.3, px + 6 * (r() - 0.5), y0 + h * 0.6, px + 3 * (r() - 0.5), y0 + h); }
      else { const py = y0 + k * h; x.moveTo(x0, py); x.bezierCurveTo(x0 + w * 0.3, py + 5 * (r() - 0.5), x0 + w * 0.6, py + 6 * (r() - 0.5), x0 + w, py + 3 * (r() - 0.5)); }
      x.stroke();
    }
    if (r() < 0.3) { x.fillStyle = g(v - 60, 0.4); x.beginPath(); x.ellipse(x0 + r() * w, y0 + r() * h, vert ? 1.5 : 4, vert ? 4 : 1.5, 0, 0, 7); x.fill(); }
    x.restore();
    rect(x0, y0, w, 1.2, 90, 0.8); rect(x0, y0, 1.2, h, 90, 0.8); rect(x0 + 1.2, y0 + 1.2, w - 2, 1, 255, 0.18);
  };
  switch (name) {
    case 'plain': fill(248); grain(500, 220, 255, 0.12, 3, 3); break;
    case 'planks': for (let j = 0; j < 8; j++) { const o = [0, 128, 60, 190, 30, 150, 90, 210][j]; for (const k of [-1, 0, 1]) board(o + k * 256, j * 32, 256, 32, 196 + ((j * 37 + 11) % 50)); } break;
    case 'herring': {
      const L = 64, W = 32; fill(200);
      for (let j = -2; j < 6; j++) for (let i = -2; i < 6; i++) {
        const sx = i * L + (j % 2 ? W : 0), sy = j * W; // basket / block parquet, tiles at 256
        if ((i + j) & 1) { board(sx, sy, L, W / 2, 205 + ((i * 5 + j * 3 + 40) % 7) * 6); board(sx, sy + W / 2, L, W / 2, 196 + ((i * 3 + j * 5 + 40) % 6) * 8); }
        else for (let q = 0; q < 4; q++) board(sx + q * 16, sy, 16, W, 190 + ((q * 13 + i + j + 40) % 6) * 9, true);
      } break; }
    case 'tile': fill(150); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = 232 + r() * 20; rect(i * 64 + 1.5, j * 64 + 1.5, 61, 61, v); rect(i * 64 + 2, j * 64 + 2, 60, 2, 255, 0.6); rect(i * 64 + 2, j * 64 + 60, 60, 2, 120, 0.25); } grain(250, 190, 255, 0.1); break;
    case 'hex': fill(170); { const R = 18.5; for (let j = -1; j < 9; j++) for (let i = -1; i < 8; i++) { const cx = i * 36.57 + (j & 1 ? 18.28 : 0), cy = j * 32; x.fillStyle = g(((i * 7 + j * 5) % 11 + 11) % 11 === 0 ? 96 : 236 + r() * 14); x.beginPath(); for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + Math.PI / 6; x[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * R, cy + Math.sin(a) * R); } x.fill(); } } break;
    case 'checker': for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { rect(i * 64, j * 64, 64, 64, (i + j) & 1 ? 74 : 245); rect(i * 64, j * 64, 64, 1.2, 130, 0.8); rect(i * 64, j * 64, 1.2, 64, 130, 0.8); } grain(300, 160, 255, 0.07, 4, 2); break;
    case 'terrazzo': fill(232); for (let i = 0; i < 420; i++) { const c = ['214,170,150', '120,110,104', '236,206,160', '150,176,170', '255,255,255'][(r() * 5) | 0]; x.fillStyle = `rgba(${c},.75)`; x.save(); x.translate(r() * S, r() * S); x.rotate(r() * 6); x.beginPath(); const a = 1.5 + r() * 5; x.moveTo(-a, -a * 0.6); x.lineTo(a * 0.8, -a * 0.8); x.lineTo(a, a * 0.5); x.lineTo(-a * 0.4, a * 0.9); x.fill(); x.restore(); } break;
    case 'concrete': fill(205); for (let i = 0; i < 40; i++) { const cx = r() * S, cy = r() * S, R = 14 + r() * 40, v = r() < 0.5 ? 180 : 226; const q = x.createRadialGradient(cx, cy, 0, cx, cy, R); q.addColorStop(0, g(v, 0.22)); q.addColorStop(1, g(v, 0)); x.fillStyle = q; x.fillRect(0, 0, S, S); } grain(900, 140, 240, 0.25); x.strokeStyle = g(120, 0.35); x.lineWidth = 1; x.beginPath(); x.moveTo(40, 60); x.lineTo(70, 96); x.lineTo(66, 130); x.lineTo(98, 170); x.stroke(); break;
    case 'carpet': fill(214); grain(5200, 150, 255, 0.4, 1.6, 1.6); break;
    case 'fabric': fill(222); for (let i = 0; i < 256; i += 4) { rect(i, 0, 1.6, S, 170, 0.32); rect(0, i, S, 1.6, 170, 0.32); rect(i + 2, 0, 1, S, 255, 0.25); } grain(800, 160, 255, 0.2); break;
    case 'wood': fill(214); for (let i = 0; i < 46; i++) { const y = r() * S, v = 150 + r() * 60; x.strokeStyle = g(v, 0.4); x.lineWidth = 0.6 + r() * 2; for (const o of [-S, 0, S]) { x.beginPath(); x.moveTo(0, y + o); x.bezierCurveTo(80, y + o + 9 * (r() - 0.5), 170, y + o + 9 * (r() - 0.5), S, y + o); x.stroke(); } } grain(300, 150, 250, 0.16, 12, 1); break;
    case 'plaster': fill(240); for (let i = 0; i < 60; i++) { const cx = r() * S, cy = r() * S, R = 10 + r() * 30, v = r() < 0.5 ? 222 : 252; const q = x.createRadialGradient(cx, cy, 0, cx, cy, R); q.addColorStop(0, g(v, 0.25)); q.addColorStop(1, g(v, 0)); x.fillStyle = q; x.fillRect(cx - R, cy - R, 2 * R, 2 * R); } grain(1100, 214, 255, 0.2); break;
    case 'stripes': fill(246); for (let i = 0; i < 8; i++) { rect(i * 32, 0, 16, S, 214); rect(i * 32 + 18, 0, 1.5, S, 190, 0.8); rect(i * 32 + 28, 0, 1.5, S, 190, 0.8); } grain(500, 200, 255, 0.12); break;
    case 'leaves': fill(246); for (let i = 0; i < 26; i++) { const cx = r() * S, cy = r() * S, a = r() * TAU, L = 26 + r() * 26, v = 178 + r() * 46; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { x.save(); x.translate(cx + ox, cy + oy); x.rotate(a); x.fillStyle = g(v, 0.85); x.beginPath(); x.moveTo(-L, 0); x.quadraticCurveTo(0, -L * 0.42, L, 0); x.quadraticCurveTo(0, L * 0.42, -L, 0); x.fill(); x.strokeStyle = g(244, 0.9); x.lineWidth = 1.4; x.beginPath(); x.moveTo(-L, 0); x.lineTo(L, 0); for (let k = -3; k < 4; k++) { x.moveTo(k * L / 4, 0); x.lineTo(k * L / 4 + 6, -L * 0.17); x.moveTo(k * L / 4, 0); x.lineTo(k * L / 4 + 6, L * 0.17); } x.stroke(); x.restore(); } } break;
    case 'fans': fill(236); x.lineWidth = 2.4; for (let j = 5; j >= -1; j--) for (let i = -1; i < 5; i++) { const cx = i * 64 + (j & 1 ? 32 : 0), cy = j * 64 + 64; x.fillStyle = g(236); x.beginPath(); x.arc(cx, cy, 46, 0, TAU); x.fill(); for (const R of [44, 32, 20, 8]) { x.strokeStyle = g(178, 0.9); x.beginPath(); x.arc(cx, cy, R, Math.PI, TAU); x.stroke(); } } break;
    case 'brick': fill(150); for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const v = 198 + r() * 48, X = i * 64 + (j & 1 ? 32 : 0); rect(X + 2, j * 32 + 2, 60, 28, v); if (i === -1) continue; } for (let j = 1; j < 8; j += 2) { rect(226, j * 32 + 2, 30, 28, 220); rect(0, j * 32 + 2, 30, 28, 220); } grain(1500, 130, 255, 0.2); break;
    case 'brushed': fill(214); for (let i = 0; i < 700; i++) { rect(r() * S, r() * S, 40 + r() * 90, 1, r() < 0.5 ? 170 : 250, 0.16); } break;
    case 'panels': fill(236); grain(1500, 170, 220, 0.5, 1.5, 1.5); rect(0, 0, S, 5, 255); rect(0, 0, 5, S, 255); rect(0, 5, S, 2, 120, 0.7); rect(5, 0, 2, S, 120, 0.7); rect(0, 254, S, 2, 150, 0.8); rect(254, 0, 2, S, 150, 0.8); break;
    case 'marble': fill(240); for (let i = 0; i < 7; i++) { let px = r() * S, py = r() * S, a = 0.7 + r() * 0.5; x.strokeStyle = g(170 + r() * 40, 0.45); x.lineWidth = 0.6 + r() * 3; const pts = []; for (let k = 0; k < 9; k++) { pts.push([px, py]); px += Math.cos(a) * 26; py += Math.sin(a) * 26; a += (r() - 0.5) * 0.9; } for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { x.beginPath(); pts.forEach((p, k) => x[k ? 'lineTo' : 'moveTo'](p[0] + ox, p[1] + oy)); x.stroke(); } } rect(0, 0, S, 1.4, 170, 0.6); rect(0, 0, 1.4, S, 170, 0.6); break;
    case 'leather': fill(214); for (let i = 0; i < 900; i++) { x.strokeStyle = g(r() < 0.6 ? 170 : 245, 0.3); x.lineWidth = 0.8; const a = r() * S, b = r() * S; x.beginPath(); x.arc(a, b, 2 + r() * 4, r() * 6, r() * 6 + 1.6); x.stroke(); } break;
    case 'knit': fill(235); for (let j = 0; j < 8; j++) { rect(0, j * 32, S, 16, [235, 180, 250, 205][j & 3]); for (let i = 0; i < 32; i++) { x.strokeStyle = g(120, 0.28); x.lineWidth = 1.2; x.beginPath(); x.moveTo(i * 8, j * 32); x.lineTo(i * 8 + 4, j * 32 + 8); x.lineTo(i * 8 + 8, j * 32); x.moveTo(i * 8, j * 32 + 16); x.lineTo(i * 8 + 4, j * 32 + 24); x.lineTo(i * 8 + 8, j * 32 + 16); x.stroke(); } } break;
    case 'quilt': fill(238); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const q = x.createRadialGradient(i * 64 + 32, j * 64 + 32, 4, i * 64 + 32, j * 64 + 32, 44); q.addColorStop(0, g(255)); q.addColorStop(1, g(192)); x.fillStyle = q; x.fillRect(i * 64, j * 64, 64, 64); x.fillStyle = g(150); x.beginPath(); x.arc(i * 64, j * 64, 3, 0, 7); x.fill(); } break;
    case 'pegs': fill(228); for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) { x.fillStyle = g(70); x.beginPath(); x.arc(i * 21.33 + 10, j * 21.33 + 10, 2.6, 0, 7); x.fill(); } break;
    case 'card': fill(226); for (let i = 0; i < 256; i += 6) rect(0, i, S, 2, 205, 0.4); grain(300, 180, 250, 0.2); rect(104, 0, 48, S, 250, 0.3); break;
    case 'rugA': fill(250); { const b = (m, v) => rect(m, m, S - 2 * m, S - 2 * m, v); b(6, 120); b(14, 240); b(22, 165); b(40, 235); x.save(); x.translate(128, 128); for (let k = 3; k > 0; k--) { x.fillStyle = g(k & 1 ? 130 : 246); x.save(); x.rotate(Math.PI / 4); const q = k * 20; x.fillRect(-q, -q, 2 * q, 2 * q); x.restore(); } x.restore(); for (let i = 0; i < 10; i++) for (const y of [31, 225]) { x.fillStyle = g(245); x.beginPath(); x.moveTo(34 + i * 21, y - 6); x.lineTo(42 + i * 21, y + 6); x.lineTo(26 + i * 21, y + 6); x.fill(); } for (let i = 0; i < 256; i += 3) rect(0, i, S, 1, 90, 0.12); } break;
    case 'rugB': fill(236); for (let R = 180; R > 0; R -= 22) { x.fillStyle = g((R / 22 | 0) & 1 ? 170 : 244); x.beginPath(); x.arc(70, 256, R, 0, 7); x.fill(); } for (let R = 90; R > 0; R -= 18) { x.fillStyle = g((R / 18 | 0) & 1 ? 200 : 120); x.beginPath(); x.arc(210, 40, R, 0, 7); x.fill(); } grain(3000, 130, 255, 0.2, 1.6, 1.6); break;
    case 'slats': for (let i = 0; i < 8; i++) board(i * 32, 0, 32, 256, 205 + ((i * 29) % 40), true); for (let i = 0; i < 8; i++) rect(i * 32, 0, 3, S, 80, 0.7); break;
    case 'subway': fill(168); for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const v = 236 + r() * 16, X = i * 64 + (j & 1 ? 32 : 0); rect(X + 1.2, j * 32 + 1.2, 61.6, 29.6, v); rect(X + 2, j * 32 + 2, 60, 2, 255, 0.8); rect(X + 2, j * 32 + 28, 60, 2, 130, 0.22); } break;
    case 'corrug': for (let i = 0; i < 256; i++) rect(i, 0, 1, S, 190 + Math.sin(i / 256 * TAU * 8) * 48); grain(300, 120, 255, 0.12, 2, 8); break;
    case 'dots': fill(246); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = g(176); x.beginPath(); x.arc(i * 32 + (j & 1 ? 24 : 8), j * 32 + 16, 5, 0, 7); x.fill(); } break;
    case 'crate': for (let j = 0; j < 5; j++) board(0, j * 51.2, 256, 51.2, 190 + ((j * 31) % 50)); board(0, 0, 26, 256, 224, true); board(230, 0, 26, 256, 224, true); for (const px of [8, 18, 238, 248]) for (const py of [12, 62, 114, 165, 216, 244]) rect(px, py, 3, 3, 70); break;
    case 'persian': fill(140); { const b = (m, v) => rect(m, m, S - 2 * m, S - 2 * m, v); b(4, 245); b(9, 110); b(30, 240); b(34, 165); for (let i = 0; i < 9; i++) for (const [a, c] of [[20, 20 + i * 27], [236, 20 + i * 27], [20 + i * 27, 20], [20 + i * 27, 236]]) { x.fillStyle = g(232); x.beginPath(); x.arc(a, c, 6, 0, 7); x.fill(); x.fillStyle = g(90); x.beginPath(); x.arc(a, c, 2.6, 0, 7); x.fill(); } x.save(); x.translate(128, 128); for (let k = 0; k < 16; k++) { x.rotate(TAU / 16); x.fillStyle = g(k & 1 ? 240 : 95); x.beginPath(); x.ellipse(0, 38, 9, 26, 0, 0, 7); x.fill(); } x.fillStyle = g(245); x.beginPath(); x.arc(0, 0, 16, 0, 7); x.fill(); x.restore(); for (let k = 0; k < 90; k++) { const a = 44 + r() * 168, c = 44 + r() * 168; if (Math.hypot(a - 128, c - 128) < 72) continue; x.fillStyle = g(r() < 0.5 ? 235 : 100, 0.9); x.beginPath(); x.arc(a, c, 2 + r() * 3, 0, 7); x.fill(); } for (let i = 0; i < 256; i += 3) rect(0, i, S, 1, 80, 0.12); } break;
    default: fill(240);
  }
}

function makeArrayTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(S * S * 4 * LAYERS.length);
  LAYERS.forEach((n, i) => {
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, S, S);
    try { drawLayer(x, n, makeRng(900 + i * 17)); } catch (e) { console.warn('[interiors layer]', n, e); }
    data.set(x.getImageData(0, 0, S, S).data, i * S * S * 4);
  });
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS.length);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; // the GPU has it: 8 MB back
  return t;
}

// ---- panoramas behind the windows: 120 degrees of horizon each, day (left column) and night (right)
const VIEWS = { street: 0, city: 1, sea: 2, garden: 3, field: 4, street2: 5, street3: 6, street4: 7, tower: 8 }, N_VIEWS = 9;
// The other side of a street in true perspective: facades, parked cars and trees are painted flat, in metres, and then projected
// column by column onto the panorama for somebody standing behind the glass. s: 0 deco promenade, 1 centre, 2 villas, 3 workshops.
function streetView(x, W, H, n, s, r) {
  const PM = 20, FW = 74, FH = 16, eye = 1.6, K = 6.4 * 57.3, Y = H * 0.6, dim = (d, k) => (n ? k : d), pick = (a) => a[(r() * a.length) | 0];
  const flat = (h, fn) => { const c = document.createElement('canvas'); c.width = FW * PM; c.height = h * PM; const q = c.getContext('2d'); q.setTransform(PM, 0, 0, -PM, 0, h * PM); fn(q); return c; }; // units: metres, y up
  const box = (q, a, b, w, h, c) => { q.fillStyle = c; q.fillRect(a, b, w, h); };
  const lit = () => pick(['#ffd592', '#ffc070', '#bfe3f2', '#f7a9c4']);
  const glass = (q, a, b, w, h, on = 0.4) => { box(q, a, b, w, h, n ? (r() < on ? lit() : '#1a2140') : pick(['#7f9fb4', '#8fb0c2', '#6d8ca3'])); if (!n) { q.fillStyle = 'rgba(255,255,255,.22)'; q.beginPath(); q.moveTo(a, b + h * 0.35); q.lineTo(a + w * 0.7, b + h); q.lineTo(a, b + h); q.fill(); } };
  const facades = flat(FH, (q) => {
    for (let a = 0; a < FW;) {
      if (s === 2) { // gardens, hedges and low houses
        const w = 11 + r() * 5, hx = a + 2, hw = w - 4, col = dim(pick(['#f2dcc0', '#e6cfc0', '#dbe3d2', '#efe6d4']), pick(['#33304c', '#3a3350']));
        box(q, hx, 0, hw, 3.1, col); q.fillStyle = dim(pick(['#b5674a', '#a8583f', '#8c6a58']), '#241d34'); q.beginPath(); q.moveTo(hx - 0.6, 3.0); q.lineTo(hx + hw * 0.28, 4.8); q.lineTo(hx + hw * 0.72, 4.8); q.lineTo(hx + hw + 0.6, 3.0); q.fill();
        glass(q, hx + 1, 1, 1.7, 1.3, 0.6); glass(q, hx + hw - 2.8, 1, 1.7, 1.3, 0.6); box(q, hx + hw * 0.45, 0, 1, 2.1, dim('#7a4c30', '#1b1524')); box(q, hx + hw * 0.45 - 0.2, 2.15, 1.4, 0.12, dim('#fff6e6', '#5a4f74'));
        for (let k = 0; k < 26; k++) { q.fillStyle = dim(pick(['#5f8f55', '#6fa062', '#4f7f4c']), pick(['#14241f', '#192b25'])); q.beginPath(); q.ellipse(a + r() * w, 0.35 + r() * 0.5, 0.7, 0.5, 0, 0, 7); q.fill(); }
        a += w; continue;
      }
      const bay = s === 1 ? 3.4 : 2.9, bays = 2 + ((r() * 3) | 0), w = bays * bay + 0.8, h = s === 1 ? 16 : s === 3 ? 4.6 + r() * 1.6 : 7 + r() * 5;
      const col = s === 0 ? dim(pick(['#efc7b4', '#c3ddd4', '#f1dfb8', '#e9c0c8', '#d6d2e4']), pick(['#3b2f4e', '#2b3550', '#3c3452'])) : s === 1 ? dim(pick(['#cfd3d4', '#b9c3c9', '#ddd4c6']), pick(['#262f4a', '#2f3550'])) : dim(pick(['#d9cbb0', '#c9b9a8', '#b9c4bd', '#dccfc4']), pick(['#352f44', '#2c3146']));
      box(q, a, 0, w, h, col); box(q, a, h - 0.35, w, 0.35, dim('rgba(255,255,255,.5)', 'rgba(150,130,190,.25)')); box(q, a, 0, 0.18, h, 'rgba(20,20,40,.18)');
      if (s === 0) for (const e of [3.45, 3.75, 4.05]) box(q, a, e, w, 0.09, dim('#ffffff', pick(['#ff4d95', '#35d9de'])));
      for (let b = 0; b < bays; b++) {
        const c = a + 0.4 + b * bay;
        if (s === 3) { if (b % 2) { glass(q, c + 0.4, 1.6, bay - 0.9, 1.4, 0.25); } else { box(q, c + 0.15, 0, bay - 0.3, 3.2, dim(pick(['#7f9aa2', '#a8705a', '#8f9a78']), '#1d2030')); for (let e = 0.3; e < 3.1; e += 0.32) box(q, c + 0.15, e, bay - 0.3, 0.05, 'rgba(0,0,0,.2)'); } continue; }
        // shop front: window, plinth, door or display, awning
        box(q, c + 0.1, 0, bay - 0.2, 3.1, dim('#4b5560', '#15182a')); box(q, c + 0.22, 0.45, bay - 0.44, 2.45, n ? (r() < 0.7 ? '#f2bf78' : '#232c4a') : '#8ea6b0');
        for (let k = 0; k < 6; k++) box(q, c + 0.35 + r() * (bay - 1), 0.45, 0.25 + r() * 0.3, 0.4 + r() * 1.2, n ? 'rgba(90,40,30,.55)' : pick(['rgba(70,60,66,.45)', 'rgba(210,120,90,.5)', 'rgba(240,230,210,.6)', 'rgba(70,110,120,.5)']));
        if (!n) { q.fillStyle = 'rgba(255,255,255,.2)'; q.beginPath(); q.moveTo(c + 0.3, 1); q.lineTo(c + bay * 0.6, 2.9); q.lineTo(c + 0.3, 2.9); q.fill(); }
        if (r() < 0.55) { const A = pick(dim(['#b9574c', '#3f8a80', '#c9954a', '#54708f'], ['#5a2a3c', '#1f4a50', '#5a4530'])); for (let k = 0; k < 8; k++) box(q, c + k * bay / 8, 2.75, bay / 8, 0.65, k % 2 ? dim('#f4ecdc', '#7a6a80') : A); } else box(q, c + 0.3, 3.0, bay - 0.6, 0.42, dim(pick(['#54606a', '#a8584a', '#3f7a78']), pick(['#ff5a9a', '#3fd6da', '#ffb85a'])));
        for (let f = s === 1 ? 4.2 : 4.7; f < h - 1.6; f += s === 1 ? 1.9 : 2.7) { if (s === 1) glass(q, c, f, bay - 0.12, 1.5, 0.3); else { box(q, c + 0.5, f - 0.08, bay - 1, 0.08, dim('#fffaf0', '#6a5f88')); glass(q, c + 0.6, f, bay - 1.2, 1.5, 0.45); } }
      }
      a += w + (s === 3 ? 0.6 : 0);
    }
  });
  const car = (q, a, w, c, van) => { // small, muted, with rounded cabin, wheels and shadow
    box(q, a - 0.1, 0.05, w + 0.2, 0.18, 'rgba(0,0,0,.35)'); q.fillStyle = c; q.beginPath(); q.moveTo(a, 0.35); q.lineTo(a + 0.05, 0.85); q.quadraticCurveTo(a + 0.1, 0.98, a + 0.7, 1.0); if (van) { q.lineTo(a + 0.75, 1.85); q.lineTo(a + w - 0.05, 1.9); q.lineTo(a + w, 0.35); } else { q.quadraticCurveTo(a + w * 0.3, 1.46, a + w * 0.48, 1.46); q.quadraticCurveTo(a + w * 0.7, 1.46, a + w * 0.82, 1.02); q.lineTo(a + w - 0.08, 0.95); q.lineTo(a + w, 0.35); } q.closePath(); q.fill();
    q.fillStyle = dim('#51626e', '#11152a'); q.beginPath(); q.moveTo(a + w * 0.24, 1.02); q.quadraticCurveTo(a + w * 0.34, 1.38, a + w * 0.48, 1.38); if (!van) q.quadraticCurveTo(a + w * 0.66, 1.38, a + w * 0.75, 1.02); else q.lineTo(a + w * 0.48, 1.02); q.closePath(); q.fill(); box(q, a, 0.3, w, 0.14, 'rgba(0,0,0,.35)'); box(q, a + 0.02, 0.72, 0.12, 0.14, dim('#fff4d8', '#c9b48a')); box(q, a + w - 0.12, 0.72, 0.1, 0.14, '#a83a34');
    for (const k of [0.19, 0.8]) { q.fillStyle = '#1b1c20'; q.beginPath(); q.arc(a + w * k, 0.33, 0.33, 0, 7); q.fill(); q.fillStyle = dim('#9aa1a6', '#43465a'); q.beginPath(); q.arc(a + w * k, 0.33, 0.17, 0, 7); q.fill(); }
  };
  const near = flat(7, (q) => { // kerbside: a few parked cars, trees or lamp posts
    for (let a = 1 + r() * 8; a < FW - 6;) { car(q, a, 4.1, dim(pick(['#a55a50', '#5f7f98', '#cfcabb', '#7d8a72', '#c2a062', '#8d8f98']), pick(['#3a2a3c', '#25304a', '#4a4658'])), r() < 0.15); a += 5 + r() * (s === 2 ? 22 : 13); }
    for (let a = 3 + r() * 4; a < FW; a += 9 + r() * 5) {
      if (s === 1 || r() < 0.3) { box(q, a, 0, 0.12, 5.6, dim('#5b646a', '#20243a')); box(q, a - 0.1, 5.5, 1.3, 0.1, dim('#5b646a', '#20243a')); if (n) { q.fillStyle = 'rgba(255,214,150,.9)'; q.beginPath(); q.arc(a + 1, 5.4, 0.2, 0, 7); q.fill(); } continue; }
      const h = 3.6 + r() * 1.8; q.strokeStyle = dim('#8a715a', '#1a1424'); q.lineWidth = 0.2; q.beginPath(); q.moveTo(a, 0); q.quadraticCurveTo(a + 0.25, h * 0.5, a + 0.1, h); q.stroke();
      if (s === 0) for (let k = 0; k < 13; k++) { const t = Math.PI * k / 12, L = 1.7 + r() * 0.5; q.strokeStyle = dim(pick(['#5f8a52', '#6f9a5c', '#4f7a49']), '#14241f'); q.lineWidth = 0.13; q.beginPath(); q.moveTo(a + 0.1, h); q.quadraticCurveTo(a + 0.1 + Math.cos(t) * L * 0.65, h + 0.45 + Math.sin(t) * 0.6, a + 0.1 + Math.cos(t) * L, h - 0.7 + Math.sin(t) * 1.1); q.stroke(); }
      else for (let k = 0; k < 22; k++) { q.fillStyle = dim(pick(['#5f8a52', '#719a60', '#4f7a49', '#86a86c']), pick(['#14241f', '#1b2c26'])); q.beginPath(); q.ellipse(a + (r() - 0.5) * 2.6, h + (r() - 0.3) * 1.9, 0.6, 0.45, 0, 0, 7); q.fill(); }
    }
  });
  const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d');
  const DF = s === 2 ? 19 : 16, DN = 11.4, elev = (y, D, az) => Y - Math.atan((y - eye) * Math.cos(az) / D) * K;
  for (let i = 0; i < W; i++) {
    const az = (i + 0.5 - W / 2) / K, tn = Math.tan(az), band = (D0, D1, col) => { q.fillStyle = col; const a = elev(0, D1, az), b = D0 ? elev(0, D0, az) : H; q.fillRect(i, a, 1, b - a + 1); };
    const put = (img, D, h) => { const u = (FW / 2 + tn * D) * PM; if (u < 0 || u > img.width - 1) return; const a = elev(h, D, az), b = elev(0, D, az); q.drawImage(img, u, 0, Math.max(1, PM * D / Math.cos(az) / Math.cos(az) / K), h * PM, i, a, 1, b - a); };
    put(facades, DF, FH); band(13, DF, dim('#c4bcae', '#2b2839')); band(12.7, 13, dim('#a9a398', '#3a3650')); band(3.6, 12.7, dim('#77767a', '#1c1a27'));
    const w = tn * 8.2; if ((((w / 3) % 2) + 2) % 2 < 1) band(8.1, 8.25, dim('#d9cfae', '#575064')); band(3.3, 3.6, dim('#a9a398', '#3a3650')); band(0, 3.3, dim('#bcb4a6', '#282536')); put(near, DN, 7);
  }
  // far things are softer and paler: half resolution, then a veil of light
  const m = document.createElement('canvas'); m.width = W / 2; m.height = H / 2; const mq = m.getContext('2d'); mq.drawImage(c, 0, 0, W / 2, H / 2); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, W, H);
  const v = x.createLinearGradient(0, Y - 150, 0, H); v.addColorStop(0, dim('rgba(236,236,228,.34)', 'rgba(60,40,90,.24)')); v.addColorStop(0.75, dim('rgba(236,236,228,.24)', 'rgba(60,40,90,.12)')); v.addColorStop(1, dim('rgba(236,236,228,.12)', 'rgba(20,16,40,.1)')); x.fillStyle = v; x.fillRect(0, 0, W, H);
}
// from the control cabin, 40 m up: apron, taxiway and runway across the salt flats, with the sea behind
function towerView(x, W, H, n, r) {
  const Y = H * 0.44, dim = (d, k) => (n ? k : d), at = (D) => Y + 9000 / D;
  x.fillStyle = dim('#5fb2c4', '#1a2350'); x.fillRect(0, Y - 7, W, 9); for (let p = 0; p < W * 0.62; p += 34) { x.fillStyle = dim('#a9b9b4', '#1a1f3a'); x.beginPath(); x.ellipse(p, Y + 2, 52, 9 + r() * 15, 0, 0, 7); x.fill(); }
  const g = x.createLinearGradient(0, Y, 0, H); g.addColorStop(0, dim('#c9d0b8', '#1a2236')); g.addColorStop(1, dim('#a9b487', '#141c26')); x.fillStyle = g; x.fillRect(0, Y, W, H);
  for (let i = 0; i < 26; i++) { x.fillStyle = dim(['#e9e4dc', '#e6cfcf', '#d3dfe0'][i % 3], ['#2a2f4c', '#3a2f50', '#263650'][i % 3]); const yy = Y + 4 + r() * 12; x.fillRect(r() * W, yy, 30 + r() * 60, 2 + (yy - Y) * 0.2); }
  const strip = (a, b, c) => { x.fillStyle = c; x.fillRect(0, at(a), W, at(b) - at(a)); }; strip(270, 205, dim('#85888c', '#23232f')); strip(150, 128, dim('#93969a', '#262633')); strip(84, 20, dim('#b3b2ac', '#2c2c3a'));
  x.fillStyle = dim('#f4f4f0', '#a9a9c0'); for (let i = 0; i < W; i += 40) x.fillRect(i, at(234), 22, 2); strip(268, 265, dim('#f4f4f0', '#8f8fa8')); strip(208, 206, dim('#f4f4f0', '#8f8fa8')); x.fillStyle = dim('#e3b93a', '#8a7a3a'); x.fillRect(0, at(138), W, 2); for (const p of [130, 430, 680]) { x.beginPath(); x.moveTo(p, at(205)); x.lineTo(p + 26, at(205)); x.lineTo(p + 44, at(150)); x.lineTo(p + 6, at(150)); x.fillStyle = dim('#93969a', '#262633'); x.fill(); }
  if (n) for (let i = 0; i < W; i += 15) { x.fillStyle = '#ffe9a8'; x.fillRect(i, at(272), 2.2, 2.2); x.fillRect(i, at(203), 2.6, 2.6); x.fillStyle = '#5a94ff'; x.fillRect(i + 5, at(152), 2.4, 2.4); x.fillRect(i + 5, at(126), 2.4, 2.4); }
  // parked aircraft seen from above and behind, with their shadows
  const plane = (px, py, k, c) => { const P = (col, pts) => { x.fillStyle = col; x.beginPath(); pts.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](px + a * k, py + b * k)); x.fill(); }; x.fillStyle = 'rgba(0,0,0,.25)'; x.beginPath(); x.ellipse(px + 3 * k, py + 5 * k, 30 * k, 5 * k, 0, 0, 7); x.fill(); P(dim('#eae5da', '#77738f'), [[-3, -14], [3, -14], [4, 12], [0, 17], [-4, 12]]); P(dim('#f6f3ea', '#8d88a6'), [[-30, -1], [30, -1], [29, 3], [-29, 3]]); P(c, [[-30, -1], [-23, -1], [-23, 3], [-29, 3]]); P(c, [[23, -1], [30, -1], [29, 3], [23, 3]]); P(dim('#f6f3ea', '#8d88a6'), [[-10, -14], [10, -14], [9, -11], [-9, -11]]); P(c, [[-1, -21], [1, -21], [1.4, -11], [-1.4, -11]]); };
  plane(210, at(72), 0.8, dim('#14a3a8', '#1c5a60')); plane(330, at(74), 0.8, dim('#e58a2a', '#6a4430')); plane(560, at(68), 1.15, dim('#e2604f', '#6a3040')); plane(470, at(238), 0.42, dim('#e2604f', '#8a3040'));
  x.strokeStyle = dim('#8a8f92', '#3a3a50'); x.lineWidth = 2; x.beginPath(); x.moveTo(690, at(120)); x.lineTo(690, at(120) - 26); x.stroke(); x.fillStyle = dim('#e8743a', '#7a4030'); x.beginPath(); x.moveTo(690, at(120) - 27); x.lineTo(712, at(120) - 23); x.lineTo(712, at(120) - 19); x.lineTo(690, at(120) - 18); x.fill();
}
function makeViews() {
  const W = 768, H = 288, N = N_VIEWS;
  return canvasTexture(W * 2, H * N, (x) => {
    for (let v = 0; v < N; v++) for (let n = 0; n < 2; n++) {
      const r = makeRng(70 + v * 9), Y = H * 0.6; // horizon
      x.save(); x.translate(n * W, v * H); x.beginPath(); x.rect(0, 0, W, H); x.clip();
      const sky = x.createLinearGradient(0, 0, 0, Y);
      if (n) { sky.addColorStop(0, '#0a0f2c'); sky.addColorStop(0.7, '#2a1f52'); sky.addColorStop(1, '#6b3570'); } else { sky.addColorStop(0, '#5aa8e8'); sky.addColorStop(0.75, '#bfe2f5'); sky.addColorStop(1, '#f2ead6'); }
      x.fillStyle = sky; x.fillRect(0, 0, W, H);
      if (n) for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`; x.fillRect(r() * W, r() * Y * 0.7, 1.2, 1.2); }
      else for (let i = 0; i < 7; i++) { const cx = r() * W, cy = 20 + r() * Y * 0.5; for (let k = 0; k < 9; k++) { x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.ellipse(cx + (r() - 0.5) * 80, cy + (r() - 0.5) * 12, 18 + r() * 24, 5 + r() * 8, 0, 0, 7); x.fill(); } }
      const palm = (px, py, h) => {
        x.strokeStyle = n ? '#120c18' : '#7a5d42'; x.lineWidth = h * 0.05; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + h * 0.06, py - h * 0.5, px + h * 0.02, py - h); x.stroke();
        for (let k = 0; k < 11; k++) { const a = Math.PI * (0.02 + k / 10 * 0.96), L = h * (0.42 + r() * 0.12); x.strokeStyle = n ? '#0d1a1a' : ['#2f7d3c', '#3f9a48', '#256b36'][k % 3]; x.lineWidth = h * 0.045; x.beginPath(); x.moveTo(px + h * 0.02, py - h); x.quadraticCurveTo(px + Math.cos(a) * L * 0.7, py - h - Math.sin(a) * L * 0.55, px + Math.cos(a) * L, py - h + L * 0.36 - Math.sin(a) * L * 0.2); x.stroke(); }
      };
      const bld = (x0, w, h, col, winW = 7, winH = 9, lit = 0.35) => {
        x.fillStyle = col; x.fillRect(x0, Y - h, w, h + 4);
        const q = x.createLinearGradient(x0, 0, x0 + w, 0); q.addColorStop(0, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(0,0,30,.22)'); x.fillStyle = q; x.fillRect(x0, Y - h, w, h);
        for (let yy = Y - h + 7; yy < Y - 6; yy += winH + 5) for (let xx = x0 + 5; xx < x0 + w - winW; xx += winW + 5) { x.fillStyle = n ? (r() < lit ? ['#ffd98a', '#ffc46b', '#bfe9ff', '#ff9ec8'][(r() * 4) | 0] : '#141a34') : (r() < 0.5 ? '#6f93b0' : '#9cc0d6'); x.fillRect(xx, yy, winW, winH); }
      };
      const dim = (d, k) => (n ? k : d);
      if (v === 0 || v > 4 && v < 8) streetView(x, W, H, n, v ? v - 4 : 0, r); else if (v === 8) towerView(x, W, H, n, r);
      else if (v === 1) { // city from a height
        for (let k = 0; k < 3; k++) for (let px = -20; px < W;) { const w = 24 + r() * 44, h = (20 + r() * r() * 130) * (1.1 - k * 0.22) + (k === 0 ? 24 : 0); bld(px, w, h, n ? ['#1d2348', '#232a50', '#1a1f3e'][k] : ['#a9c4d8', '#8fb0c8', '#d8c8bc'][k], 3, 4, 0.5); px += w + r() * 8; }
        x.fillStyle = dim('#93a79c', '#171a30'); x.fillRect(0, Y, W, H); for (let i = 0; i < 520; i++) { const yy = Y + r() * (H - Y), k = (yy - Y) / (H - Y); x.fillStyle = n ? ['#ffcf7a', '#ff8a5c', '#7fe8ff', '#241f3c'][(r() * 4) | 0] : ['#e8dccb', '#d99f86', '#f4efe4', '#6d8f6a', '#b7c9cf'][(r() * 5) | 0]; const s = 2 + k * 14; x.fillRect(r() * W, yy, n ? 1.5 + k * 2 : s * 1.6, n ? 1.5 + k * 2 : s); }
      } else if (v === 2) { // sea
        const s = x.createLinearGradient(0, Y, 0, H); s.addColorStop(0, dim('#2f9fb8', '#1a2350')); s.addColorStop(0.5, dim('#3fc1c4', '#141a3c')); s.addColorStop(1, dim('#f1dfb4', '#2c2440')); x.fillStyle = s; x.fillRect(0, Y, W, H);
        for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.12 + r() * 0.3})`; const yy = Y + 2 + r() * (H - Y) * 0.6; x.fillRect(r() * W, yy, 8 + r() * 30, 1.2); }
        if (n) { const m = x.createRadialGradient(520, 60, 6, 520, 60, 60); m.addColorStop(0, '#fff6dc'); m.addColorStop(0.2, '#fff6dc'); m.addColorStop(0.25, 'rgba(255,240,210,.25)'); m.addColorStop(1, 'rgba(255,240,210,0)'); x.fillStyle = m; x.fillRect(440, 0, 160, 140); x.fillStyle = 'rgba(255,240,210,.35)'; for (let i = 0; i < 26; i++) x.fillRect(500 + (r() - 0.5) * (14 + i * 3), Y + i * 3, 20 + r() * 20, 1.4); }
        x.fillStyle = dim('#ffffff', '#c9b6e0'); x.beginPath(); x.moveTo(200, Y + 6); x.lineTo(200, Y - 36); x.lineTo(226, Y + 2); x.fill(); x.fillStyle = dim('#8a3b2a', '#30203a'); x.fillRect(184, Y + 4, 46, 6);
        palm(80, H, 190); palm(650, H + 10, 210);
      } else if (v === 3) { // garden with pool
        for (let i = 0; i < 80; i++) { x.fillStyle = n ? ['#10201f', '#152a26', '#0e1a20'][i % 3] : ['#3f8f45', '#58a84c', '#2f7a40'][i % 3]; x.beginPath(); x.arc(r() * W, Y - 6 - r() * 24, 14 + r() * 22, 0, 7); x.fill(); }
        x.fillStyle = dim('#79bd5a', '#16302a'); x.fillRect(0, Y + 4, W, H); x.fillStyle = dim('#e9e0cf', '#3a3350'); x.fillRect(150, Y + 30, 380, 60); x.fillStyle = dim('#38c6dc', '#1fd0e8'); x.fillRect(166, Y + 38, 348, 40); for (let i = 0; i < 30; i++) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(170 + r() * 320, Y + 40 + r() * 34, 18, 1.5); }
        palm(90, Y + 40, 150); palm(610, Y + 30, 130); for (let i = 0; i < 40; i++) { x.fillStyle = ['#ff5d8f', '#ffd23f', '#ffffff', '#ff7b54'][i % 4]; if (n) x.globalAlpha = 0.4; x.beginPath(); x.arc(r() * W, Y + 6 + r() * 16, 3, 0, 7); x.fill(); x.globalAlpha = 1; }
        x.fillStyle = dim('#ffffff', '#6d6590'); x.fillRect(560, Y + 44, 60, 8); x.fillRect(560, Y + 26, 6, 26);
      } else { // airfield
        for (let px = 0; px < W; px += 60 + r() * 50) { x.fillStyle = dim('#8aa38a', '#161b33'); x.beginPath(); x.ellipse(px, Y + 4, 70, 14 + r() * 22, 0, 0, 7); x.fill(); }
        x.fillStyle = dim('#9db67a', '#152126'); x.fillRect(0, Y, W, H); x.fillStyle = dim('#8f9296', '#22222e'); x.fillRect(0, Y + 14, W, 26); x.fillRect(0, Y + 62, W, H); x.fillStyle = dim('#ffffff', '#c9c9d8'); for (let i = 0; i < W; i += 44) x.fillRect(i, Y + 26, 24, 2); x.fillStyle = dim('#f2c230', '#8a7a3a'); x.fillRect(0, Y + 84, W, 3);
        if (n) for (let i = 0; i < W; i += 16) { x.fillStyle = '#ffe9a8'; x.fillRect(i, Y + 13, 2.4, 2.4); x.fillRect(i, Y + 40, 2.4, 2.4); x.fillStyle = '#4d8cff'; x.fillRect(i + 6, Y + 61, 2.4, 2.4); }
        const plane = (px, py, s, c) => { x.fillStyle = dim('#f6f4ee', '#8f8ba8'); x.beginPath(); x.ellipse(px, py, 60 * s, 8 * s, 0, 0, 7); x.fill(); x.fillStyle = c; x.beginPath(); x.moveTo(px - 56 * s, py - 4 * s); x.lineTo(px - 66 * s, py - 28 * s); x.lineTo(px - 50 * s, py - 28 * s); x.lineTo(px - 34 * s, py - 6 * s); x.fill(); x.fillRect(px - 20 * s, py + 1 * s, 50 * s, 4 * s); };
        plane(180, Y + 74, 1.1, '#ff5e6c'); plane(520, Y + 24, 0.5, '#20a9a3'); plane(640, Y + 80, 1.3, '#f2b134');
      }
      x.restore();
    }
  });
}

// ---- pictures: posters, signs, labels, screens. pic name -> rect in the atlas
const PICS = {};
const F1 = (px) => `${px}px Anton, Impact, "Arial Black", sans-serif`;
const F2 = (px, w = '700') => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
const F3 = (px) => `italic 700 ${px}px Georgia, "Times New Roman", serif`;
const F4 = (px) => `${px}px "Segoe Print", "Comic Sans MS", "Bradley Hand", cursive`;
function makePics(defs, W = 2048, H = 2304) {
  let cx = 0, cy = 0, row = 0;
  const list = defs.slice().sort((a, b) => b[2] - a[2]);
  return canvasTexture(W, H, (x) => {
    x.fillStyle = '#888'; x.fillRect(0, 0, W, H);
    for (const [name, w, h, draw] of list) {
      if (cx + w + 4 > W) { cx = 0; cy += row + 4; row = 0; }
      if (cy + h > H) { console.warn('[interiors] picture atlas full', name); break; }
      x.save(); x.translate(cx, cy); x.beginPath(); x.rect(0, 0, w, h); x.clip();
      const A = artist(x, w, h, makeRng(name.length * 131 + w * 7 + h));
      try { draw(A, w, h); } catch (e) { console.warn('[interiors pic]', name, e); }
      x.restore();
      PICS[name] = { u0: (cx + 1) / W, u1: (cx + w - 1) / W, v1: 1 - (cy + 1) / H, v0: 1 - (cy + h - 1) / H, a: w / h };
      cx += w + 4; row = Math.max(row, h);
    }
    makePics.used = (cy + row) / H;
  });
}
// tiny drawing helper shared by the picture list and the TV programmes
function artist(x, w, h, r) {
  const A = {
    x, w, h, r,
    bg(a, b) { if (b) { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; } else x.fillStyle = a; x.fillRect(0, 0, w, h); return A; },
    box(a, b, c, d, col) { x.fillStyle = col; x.fillRect(a, b, c, d); return A; },
    disc(a, b, R, col, sy = 1) { x.fillStyle = col; x.beginPath(); x.ellipse(a, b, R, R * sy, 0, 0, TAU); x.fill(); return A; },
    poly(col, ...p) { x.fillStyle = col; x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); x.closePath(); x.fill(); return A; },
    line(col, lw, ...p) { x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i < p.length; i += 2) x[i ? 'lineTo' : 'moveTo'](p[i], p[i + 1]); x.stroke(); return A; },
    text(t, a, b, px, col, font = F1, max = w * 0.92, align = 'center') { x.font = font(px); const m = x.measureText(t).width; if (m > max) x.font = font(Math.max(5, px * max / m)); x.textAlign = align; x.textBaseline = 'middle'; x.fillStyle = col; x.fillText(t, a, b); return A; },
    frame(col, t = 4) { x.strokeStyle = col; x.lineWidth = t; x.strokeRect(t / 2, t / 2, w - t, h - t); return A; },
    lines(a, b, c, n, dy, col, hh = 2) { for (let i = 0; i < n; i++) { x.fillStyle = col; x.fillRect(a, b + i * dy, c * (0.65 + 0.35 * r()), hh); } return A; },
    sun(a, b, R) { const g = x.createLinearGradient(0, b - R, 0, b + R); g.addColorStop(0, '#ffd23f'); g.addColorStop(1, '#ff3d5e'); x.fillStyle = g; x.beginPath(); x.arc(a, b, R, 0, TAU); x.fill(); return A; },
    palm(a, b, H, col) { x.strokeStyle = col; x.lineWidth = H * 0.06; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + H * 0.1, b - H * 0.5, a + H * 0.05, b - H); x.stroke(); x.lineWidth = H * 0.05; for (let k = 0; k < 7; k++) { const q = Math.PI * k / 6, L = H * 0.4; x.beginPath(); x.moveTo(a + H * 0.05, b - H); x.quadraticCurveTo(a + Math.cos(q) * L * 0.7, b - H - Math.sin(q) * L * 0.6, a + Math.cos(q) * L, b - H + L * 0.3 - Math.sin(q) * L * 0.2); x.stroke(); } return A; },
    face(a, b, R, skin, hair, o = {}) { A.disc(a, b, R, hair, 1.15).disc(a, b + R * 0.14, R * 0.8, skin, 1.12); if (!o.bald) A.poly(hair, a - R * 0.8, b - R * 0.1, a - R * 0.5, b - R, a + R * 0.6, b - R, a + R * 0.8, b - R * 0.1, a, b - R * 0.42); A.disc(a - R * 0.3, b + R * 0.1, R * 0.1, '#1b1420').disc(a + R * 0.3, b + R * 0.1, R * 0.1, '#1b1420'); A.line(o.lip || '#8a3b3b', R * 0.09, a - R * 0.26, b + R * 0.56, a, b + R * (o.sad ? 0.5 : 0.64), a + R * 0.26, b + R * 0.56); if (o.glasses) { x.strokeStyle = '#111'; x.lineWidth = R * 0.07; x.strokeRect(a - R * 0.55, b - R * 0.08, R * 0.45, R * 0.34); x.strokeRect(a + R * 0.1, b - R * 0.08, R * 0.45, R * 0.34); } if (o.stache) A.line(hair, R * 0.16, a - R * 0.3, b + R * 0.42, a, b + R * 0.34, a + R * 0.3, b + R * 0.42); return A; },
  };
  return A;
}

// name, width, height (atlas pixels), draw(A, w, h). Everything here is invented for Puerto Palmera.
const clearBg = (A, w, h) => A.x.clearRect(0, 0, w, h);
const rowOf = (fn, gap = 2) => (A, w, h) => { clearBg(A, w, h); for (let q = 3, i = 0; q < w - 12; i++) q += fn(A, q, h, i) + gap; };
const C_POP = ['#e63946', '#ffb703', '#2a9d8f', '#3a86ff', '#f15bb5', '#fb8500', '#8ac926', '#6a4c93', '#f8f4e3', '#00a6a6'];
const PIC_DEFS = [
  // ---- posters
  ['p_sol', 192, 272, (A, w, h) => { A.bg('#2b1055', '#ff7a3d').sun(w / 2, h * 0.5, 58); for (let i = 0; i < 6; i++) A.box(0, h * 0.5 + i * 10, w, 3, '#5a1a63'); A.box(0, h * 0.72, w, h, '#1a0b33').palm(38, h * 0.76, 100, '#1a0b33').palm(156, h * 0.78, 76, '#1a0b33'); A.text('PUERTO PALMERA', w / 2, h * 0.83, 32, '#ffd9a8').text('el sol también ficha tarde', w / 2, h * 0.93, 17, '#ff9ec4', F2); }],
  ['p_film1', 192, 272, (A, w, h) => { A.bg('#5b0f1f', '#1c0610').face(62, 104, 40, '#e8b48c', '#2b1510', { sad: 1 }).face(134, 116, 38, '#f0c8a4', '#7a2c18', { lip: '#d2234a' }); A.disc(97, 178, 20, '#c98532', 0.66).disc(92, 174, 7, '#e0a552', 0.6); A.text('CROQUETAS', w / 2, 216, 38, '#ffcf5c').text('de pasión', w / 2, 242, 25, '#ff8fb0', F3).text('crujiente por fuera, sincera por dentro', w / 2, 262, 12, '#ffffff', F2); }],
  ['p_film2', 192, 272, (A, w, h) => { A.bg('#0e2a3a', '#06131c'); for (const [i, c] of [[0, '#ff4136'], [1, '#ffd23f'], [2, '#3ddc84']]) A.disc(w / 2, 56 + i * 46, i === 1 ? 24 : 18, i === 1 ? c : '#22343f'); A.box(w / 2 - 28, 22, 5, 160, '#111').text('EL ÚLTIMO', w / 2, 200, 34, '#ffffff').text('SEMÁFORO', w / 2, 232, 40, '#ffd23f').text('nadie se atrevió a pasar en ámbar', w / 2, 260, 13, '#9fd3e6', F2); }],
  ['p_film3', 192, 272, (A, w, h) => { A.bg('#ff9ecb', '#ffd8a8'); A.disc(96, 120, 62, '#ff5d8f').disc(70, 96, 34, '#ff5d8f').disc(122, 96, 34, '#ff5d8f'); A.box(54, 116, 84, 26, '#2f6fb0').box(68, 98, 52, 22, '#7fc4e8').disc(72, 144, 10, '#222').disc(120, 144, 10, '#222'); A.text('AMOR EN LA', w / 2, 208, 30, '#5a1a4a').text('INSPECCIÓN TÉCNICA', w / 2, 236, 30, '#5a1a4a').text('ella tenía los faros desalineados', w / 2, 260, 13, '#7a2a5a', F2); }],
  ['p_faro', 192, 272, (A, w, h) => { A.bg('#0f3b57', '#1c6a86'); A.poly('#ffe9a8', 96, 62, 0, 20, 0, 110).poly('#ffe9a8', 96, 62, 192, 20, 192, 110); A.poly('#f4efe2', 80, 70, 112, 70, 122, 190, 70, 190).box(76, 100, 40, 16, '#d8433b').box(73, 144, 46, 16, '#d8433b').box(80, 50, 32, 20, '#ffd23f').poly('#d8433b', 76, 50, 116, 50, 96, 30); A.text('CERVEZA', w / 2, 212, 26, '#ffffff').text('FARO', w / 2, 240, 40, '#ffd23f').text('te guía a la siguiente', w / 2, 263, 15, '#cfe9f2', F2); }],
  ['p_mango', 192, 272, (A, w, h) => { A.bg('#ffb11f', '#ff7a1f'); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; A.poly('rgba(255,255,255,.18)', 96, 120, 96 + Math.cos(a) * 220, 120 + Math.sin(a) * 220, 96 + Math.cos(a + 0.26) * 220, 120 + Math.sin(a + 0.26) * 220); } A.box(68, 62, 56, 124, '#d62839').box(68, 62, 56, 9, '#c9ced2').box(68, 178, 56, 8, '#c9ced2').disc(96, 122, 22, '#ffcf3f', 1.1).poly('#3f9a48', 96, 100, 116, 86, 112, 104); A.text('MANGO COLA', w / 2, 214, 38, '#ffffff').text('0 % mango · 100 % cola', w / 2, 246, 19, '#7a1a10', F2); }],
  ['p_banda', 192, 272, (A, w, h) => { A.bg('#1b0b3a', '#ff3d8b'); for (let i = 0; i < 4; i++) { const c = 36 + i * 40; A.disc(c, 110, 17, ['#ffd23f', '#2de2e6', '#ff7a3d', '#b7ff5a'][i], 1.25).box(c - 1, 60, 2, 30, '#fff').box(c - 7, 88, 14, 4, '#222').box(c - 7, 130, 14, 4, '#222'); A.box(c - 11, 138, 22, 48, '#0c0618'); } A.text('LOS FAROLILLOS', w / 2, 212, 32, '#ffffff').text('gira "Fundidos pero juntos"', w / 2, 238, 17, '#ffe3a8', F2).text('Muelle del Sol · 21:00', w / 2, 258, 15, '#fff', F2); }],
  ['p_domino', 192, 272, (A, w, h) => { A.bg('#e8d9b8'); A.box(0, 0, w, 60, '#8a1c1c').text('GRAN VELADA', w / 2, 32, 36, '#ffe9a8'); for (const [q, a, b] of [[50, 6, 6], [142, 1, 0]]) { A.box(q - 26, 84, 52, 98, '#fdfaf0').box(q - 22, 132, 44, 2, '#333'); const pips = [[], [[0, 0]], 0, 0, 0, 0, [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]]; for (const [n, y] of [[a, 108], [b, 158]]) for (const [i, j] of pips[n] || []) A.disc(q + i * 13, y + j * 13, 5, '#111'); } A.text('"EL SEIS DOBLE" contra', w / 2, 204, 18, '#222', F2).text('DOÑA PURI, 81 AÑOS', w / 2, 226, 26, '#8a1c1c').text('dominó a doce asaltos', w / 2, 254, 15, '#444', F2); }],
  ['p_medusa', 192, 272, (A, w, h) => { A.bg('#07061a', '#1d0b3d'); A.disc(96, 92, 48, '#ff3d9b', 0.8).box(40, 96, 112, 40, '#0e0826'); A.disc(96, 82, 12, '#ffb347', 0.8); for (let i = 0; i < 8; i++) { const q = 54 + i * 12; A.line('#2de2e6', 3, q, 98, q + 8, 122, q - 6, 146, q + 5, 172, q, 188); } A.text('LA MEDUSA ELÉCTRICA', w / 2, 220, 27, '#ffffff').text('baila o escuece', w / 2, 246, 20, '#ff8fc8', F3); }],
  ['p_vuelo', 192, 272, (A, w, h) => { A.bg('#8fd3ea', '#fbe9c4').sun(150, 54, 26); A.poly('#d8433b', 30, 128, 160, 92, 168, 100, 40, 142).poly('#f4efe2', 70, 88, 86, 84, 116, 142, 100, 148).poly('#d8433b', 28, 108, 38, 104, 48, 132, 34, 138); A.text('AEROCLUB GARZA', w / 2, 196, 32, '#7a1a1a').text('Aprenda a volar.', w / 2, 224, 21, '#333', F2).text('Aterrizar se cobra aparte.', w / 2, 246, 17, '#555', F2); }],
  ['p_manos', 192, 256, (A, w, h) => { A.bg('#eaf6f4'); A.box(0, 0, w, 46, '#178a7a').text('LÁVESE LAS MANOS', w / 2, 24, 28, '#fff'); for (const s of [-1, 1]) { const c = 96 + s * 38; A.disc(c, 146, 24, '#e6b08c', 1.15); for (let i = 0; i < 4; i++) A.line('#e6b08c', 10, c - 15 + i * 10, 124, c - 17 + i * 11, 92); A.line('#e6b08c', 10, c - s * 22, 146, c - s * 34, 124); } for (let i = 0; i < 9; i++) A.disc(30 + i * 16, 176 + (i % 3) * 8, 5 + (i % 3) * 2, 'rgba(120,200,230,.8)'); A.text('Las dos.', w / 2, 220, 30, '#178a7a', F3).text('Hospital San Rafael', w / 2, 244, 14, '#567', F2); }],
  ['p_gato', 128, 176, (A, w, h) => { A.bg('#fbf7ea').text('SE BUSCA', w / 2, 20, 28, '#c0161b'); A.box(18, 38, 92, 78, '#cfe0e6').disc(64, 84, 26, '#e08a3a').poly('#e08a3a', 42, 68, 46, 44, 60, 62).poly('#e08a3a', 86, 68, 82, 44, 68, 62).disc(55, 80, 4, '#1a1a1a').disc(73, 80, 4, '#1a1a1a').line('#1a1a1a', 2, 58, 92, 64, 96, 70, 92); A.text('"COMISARIO"', w / 2, 130, 17, '#222').text('Debe el alquiler.', w / 2, 148, 14, '#333', F2).text('Responde a: atún', w / 2, 163, 13, '#333', F2); }],
  ['p_surf', 192, 256, (A, w, h) => { A.bg('#ffe3a3', '#ff9a76'); A.poly('#1f8fa6', 0, 200, 40, 120, 110, 90, 170, 120, 150, 128, 120, 122, 110, 160, 192, 200, 192, 256, 0, 256).line('#fff', 4, 40, 122, 110, 92, 170, 121); A.poly('#ff3d8b', 92, 168, 142, 150, 150, 156, 100, 176).line('#4a2a1a', 9, 118, 158, 114, 132, 126, 112).line('#4a2a1a', 6, 118, 130, 146, 124).disc(128, 104, 8, '#4a2a1a'); A.text('OLA ALTA', w / 2, 36, 44, '#1b5a6a').text('la marea no espera, tu jefe sí', w / 2, 240, 15, '#ffffff', F2); }],
  ['p_car', 192, 256, (A, w, h) => { A.bg('#1d2733', '#3c5063'); A.poly('#ff5e3a', 14, 128, 40, 110, 66, 88, 126, 88, 150, 108, 180, 114, 182, 132, 14, 134).poly('#9fd3e6', 72, 94, 98, 94, 98, 108, 58, 108).poly('#9fd3e6', 103, 94, 122, 94, 138, 108, 103, 108).disc(48, 134, 15, '#111').disc(148, 134, 15, '#111').disc(48, 134, 7, '#c9ced2').disc(148, 134, 7, '#c9ced2'); A.text('TALLER BRAVA', w / 2, 34, 38, '#ffd23f').box(20, 166, 152, 76, '#fff').text('DICIEMBRE', w / 2, 177, 14, '#c0161b', F2); for (let i = 0; i < 31; i++) A.text(String(i + 1), 32 + (i % 7) * 21, 190 + (i / 7 | 0) * 11, 10, i === 22 ? '#c0161b' : '#333', F2); }],
  ['p_anat', 192, 256, (A, w, h) => { A.bg('#f1e4c6'); A.text('FLASH DEL DÍA', w / 2, 20, 24, '#5a1a1a'); A.line('#1a2a44', 5, 50, 52, 50, 108).line('#1a2a44', 5, 32, 90, 50, 110, 68, 90).line('#1a2a44', 4, 38, 62, 62, 62).disc(50, 48, 6, '#1a2a44'); A.disc(140, 66, 14, '#d2234a').disc(154, 66, 14, '#d2234a').poly('#d2234a', 127, 72, 167, 72, 147, 100).box(118, 76, 58, 12, '#f8efd6').text('MAMÁ', 147, 82, 11, '#222'); A.sun(48, 160, 22).line('#d8433b', 3, 14, 168, 82, 168).palm(48, 184, 44, '#1f5a3a'); A.poly('#2a7a9a', 116, 170, 150, 140, 178, 166, 170, 172, 180, 184, 160, 178, 130, 184).disc(162, 160, 3, '#fff').text('sin dolor*', w / 2, 222, 24, '#5a1a1a', F3).text('*para el tatuador', w / 2, 242, 12, '#555', F2); }],
  ['p_letras', 144, 256, (A, w, h) => { A.bg('#ffffff'); let y = 34; for (const [t, s] of [['O', 56], ['L A', 40], ['S O L', 30], ['R O J O', 23], ['S I L E E S', 17], ['E S T O P A G A S', 12], ['D O B L E Y S I N I V A', 8]]) { A.text(t, w / 2, y, s, '#111', F2); y += s * 0.72 + 14; } A.box(10, 226, w - 20, 3, '#c0161b').text('Óptica Lince', w / 2, 243, 14, '#22252b', F2); }],
  ['p_obra', 192, 256, (A, w, h) => { A.bg('#ffd23f'); for (let i = -2; i < 9; i++) A.poly('#222', i * 34, 0, i * 34 + 17, 0, i * 34 - 3, 20, i * 34 - 20, 20); A.text('DÍAS SIN', w / 2, 52, 34, '#222').text('ACCIDENTES', w / 2, 86, 38, '#222').box(48, 112, 96, 84, '#fff').text('0', w / 2 - 4, 156, 74, '#c0161b').line('#c0161b', 5, 58, 188, 134, 120).text('(el contador se cayó)', w / 2, 222, 18, '#222', F4, 170); }],
  ['p_vip', 192, 256, (A, w, h) => { A.bg('#111318', '#2a2f3a'); A.text('TRABAJO EN EQUIPO', w / 2, 212, 25, '#fff').text('Hágalo usted.', w / 2, 236, 17, '#aab', F2); A.box(10, 10, w - 20, 180, '#27506a'); A.poly('#dfe9ef', 10, 190, 70, 70, 100, 120, 130, 84, 182, 190); for (let i = 0; i < 4; i++) A.disc(84 + i * 9, 88 + i * 12, 3, '#d2234a'); }],
  // ---- paintings and photos
  ['a_mar', 256, 176, (A, w, h) => { A.bg('#ffb27a', '#ff7f6b').sun(178, 74, 30).box(0, 92, w, 84, '#2a6f8a'); for (let i = 0; i < 60; i++) A.box(A.r() * w, 94 + A.r() * 78, 14 + A.r() * 40, 2.4, ['#f7c59f', '#1b4f6a', '#ff9e80', '#5fb0bf'][i & 3]); A.poly('#f4efe2', 70, 100, 70, 46, 104, 98).poly('#e8dcc4', 66, 100, 66, 58, 44, 98).poly('#4a2a24', 36, 102, 112, 102, 98, 116, 48, 116); }],
  ['a_abs1', 256, 176, (A, w, h) => { A.bg('#f2e6d0'); A.disc(80, 88, 52, '#e4572e').disc(128, 70, 36, '#17bebb').box(150, 30, 70, 110, '#2e282a').disc(186, 122, 30, '#ffc914').line('#2e282a', 5, 20, 150, 90, 120, 150, 156, 240, 140); }],
  ['a_abs2', 176, 256, (A, w, h) => { A.bg('#20323f'); for (let i = 0; i < 9; i++) A.poly(['#f26430', '#f7b267', '#6a8d92', '#e8d7c3', '#a83f39'][i % 5], A.r() * w, A.r() * h, A.r() * w, A.r() * h, A.r() * w, A.r() * h); A.frame('#e8d7c3', 8); }],
  ['a_croqueta', 256, 192, (A, w, h) => { A.bg('#2a1c18', '#5a3a28'); A.disc(128, 146, 104, '#dfe6ea', 0.3).disc(128, 142, 84, '#f5f8fa', 0.26); for (const [a, b, q] of [[84, 128, 1], [128, 122, 1.1], [172, 130, 1], [108, 102, 1], [150, 100, 1]]) A.disc(a, b, 27 * q, '#a8662a', 0.62).disc(a - 5, b - 5, 18 * q, '#d9973f', 0.5); A.text('Bodegón con croquetas', w / 2, 180, 12, '#d9c7a8', F3); }],
  ['a_abuela', 160, 208, (A, w, h) => { A.bg('#4a5a4a', '#2a342c'); A.poly('#6a3f6a', 14, h, 34, 150, 126, 150, 146, h).face(80, 92, 44, '#e8bfa0', '#d9d5cf', { glasses: 1, lip: '#b0405a' }).disc(80, 34, 18, '#d9d5cf'); for (let i = 0; i < 7; i++) A.disc(50 + i * 10, 152 + Math.sin(i / 6 * 3.14) * 12, 4, '#f4efe2'); }],
  ['a_valcarcel', 192, 256, (A, w, h) => { A.bg('#16242c', '#3a5560'); A.poly('#1a1c24', 8, h, 36, 176, 156, 176, 184, h).poly('#f4f4f4', 78, 172, 114, 172, 96, 226).poly('#a8842c', 91, 182, 101, 182, 104, 230, 96, 240, 88, 230).face(96, 108, 48, '#e0b08c', '#8f8a84', { stache: 1 }); A.box(0, 236, w, 20, '#a8842c').text('OCTAVIO VALCÁRCEL · fundador, visionario, alto', w / 2, 246, 12, '#111', F2); }],
  ['a_flam', 256, 176, (A, w, h) => { A.bg('#9fe0d8', '#e8f6d8').box(0, 120, w, 60, '#5fc0c4'); for (const [q, s] of [[60, 1], [130, 1.25], [204, 0.9]]) { A.line('#ff7aa2', 4, q, 130, q, 150 + 6 * s).line('#ff7aa2', 4, q + 9, 130, q + 9, 158).disc(q + 4, 112, 22 * s, '#ff8fb5', 0.62).line('#ff8fb5', 7 * s, q - 12 * s, 106, q - 24 * s, 80, q - 8 * s, 66, q - 12 * s, 52).disc(q - 14 * s, 50, 7 * s, '#ff8fb5').line('#2a2a2a', 4, q - 20 * s, 52, q - 26 * s, 60); } }],
  ['a_gato', 176, 176, (A, w, h) => { A.bg('#e9c46a', '#f4a261'); A.disc(88, 140, 52, '#3a3340', 0.9).disc(88, 82, 36, '#3a3340').poly('#3a3340', 56, 66, 58, 32, 82, 52).poly('#3a3340', 120, 66, 118, 32, 94, 52).disc(74, 80, 7, '#c9f26a').disc(102, 80, 7, '#c9f26a').disc(74, 80, 2.4, '#111', 2.4).disc(102, 80, 2.4, '#111', 2.4).poly('#ff8fab', 84, 92, 92, 92, 88, 98); A.poly('#d8433b', 64, 112, 112, 112, 100, 126, 88, 118, 76, 126); }],
  ['ph1', 96, 96, (A) => { A.bg('#8fd3ea', '#f1dfb4'); A.face(34, 46, 15, '#d29a74', '#2b1c14').face(62, 50, 14, '#e8b996', '#6b4429', { lip: '#c2304a' }).poly('#d8433b', 16, 96, 22, 64, 46, 64, 50, 96).poly('#f4efe2', 48, 96, 52, 68, 74, 68, 80, 96); }],
  ['ph2', 96, 96, (A) => { A.bg('#c9e4b4', '#7fb069'); A.face(48, 40, 17, '#f0c8a4', '#c49a58').poly('#3a86ff', 22, 96, 30, 62, 66, 62, 74, 96).disc(76, 78, 10, '#fff'); }],
  ['ph3', 96, 96, (A) => { A.bg('#3a2a4a', '#8a4a6a'); A.box(18, 50, 60, 18, '#ffd23f').box(28, 38, 38, 14, '#8fd3ea').disc(32, 70, 7, '#111').disc(66, 70, 7, '#111').text('mi 1.er coche', 48, 87, 13, '#fff', F4); }],
  // ---- things on walls
  ['n_map', 256, 256, (A, w, h) => { A.bg('#e9dcc0'); A.box(204, 0, 52, h, '#6fc3cf').box(192, 0, 12, h, '#f3e2b0'); for (let i = 0; i < 12; i++) { A.box(12, 14 + i * 21, 180, i % 4 ? 2 : 4, '#fff').box(14 + i * 16, 10, i % 4 ? 2 : 4, 236, '#fff'); } for (let i = 0; i < 70; i++) A.box(18 + (A.r() * 11 | 0) * 16, 18 + (A.r() * 11 | 0) * 21, 11, 15, ['#d9a78a', '#c9b79c', '#b7c9a0', '#cfa0b0'][i & 3]); A.box(70, 160, 40, 34, '#8fbf6a').disc(90, 176, 9, '#6fc3cf').text('PUERTO PALMERA', 100, 246, 16, '#6a4a34').disc(150, 86, 5, '#d8231f').text('usted está aquí', 150, 76, 12, '#d8231f', F2); }],
  ['n_board', 512, 176, (A, w, h) => { A.bg('#0b0d12'); A.box(0, 0, w, 28, '#f2c230').text('SALIDAS · DEPARTURES', 14, 15, 20, '#111', F1, 300, 'left').text('PUNTA GARZA', w - 14, 15, 18, '#111', F1, 180, 'right'); const L = [['07:40', 'ISLA TORTUGA', 'GZ 101', 'A1', 'EN HORA'], ['09:15', 'SAN CELEDONIO', 'GZ 204', 'A2', 'EMBARCANDO'], ['11:05', 'CAYO PELÍCANO', 'BR 77', 'A1', 'RETRASADO'], ['12:30', 'VILLA NIEVE', 'BR 12', '--', 'MUCHO FRÍO'], ['16:20', 'PUERTO PALMERA', 'GZ 000', 'A3', 'YA HA LLEGADO'], ['19:50', 'MONTERREAL DEL MAR', 'GZ 318', 'A2', 'EN HORA'], ['23:59', 'CUALQUIER SITIO', 'NV 1', '?', 'PREGUNTE A MARISOL']]; L.forEach((q, i) => { const y = 42 + i * 19, c = /RETR|FRÍO/.test(q[4]) ? '#ff6a4d' : /EMB|MARI/.test(q[4]) ? '#5dff9b' : '#ffd23f'; [12, 78, 262, 330, 366].forEach((a, k) => A.text(q[k], a, y, 16, k === 4 ? c : '#ffd98a', F2, k === 4 ? 138 : 180, 'left')); }); }],
  ['n_cork', 320, 200, (A, w, h) => { A.bg('#b98a5a'); for (let i = 0; i < 500; i++) A.box(A.r() * w, A.r() * h, 2, 2, A.r() < 0.5 ? '#a37444' : '#cda070'); const note = (a, b, c, d, col, t, f = 13) => { A.box(a + 2, b + 2, c, d, 'rgba(0,0,0,.3)').box(a, b, c, d, col).disc(a + c / 2, b + 5, 4, '#d8231f'); t.forEach((s, i) => A.text(s, a + c / 2, b + 18 + i * (f + 3), f, '#222', F4, c - 8)); }; note(14, 14, 78, 74, '#fff6a8', ['Quien robe', 'mi yogur', 'lo pagará.', '— Paqui']); note(106, 10, 70, 60, '#ffffff', ['CENA', 'viernes', '(cada uno', 'lo suyo)'], 11); note(190, 18, 110, 78, '#cfe8ff', ['Se vende sofá.', 'Tiene personalidad', 'y un muelle.', 'Tel. 555-0147']); note(20, 104, 92, 80, '#ffd0de', ['Curso de', 'castañuelas', 'CANCELADO', 'por los vecinos']); note(128, 88, 60, 96, '#ffffff', ['TURNOS', 'L: Ana', 'M: Ana', 'X: Ana', 'J: ¿Ana?'], 12); note(204, 112, 96, 74, '#d8ffc9', ['Yo no fui.', '— Todos']); }],
  ['n_pizarra', 320, 192, (A, w, h) => { A.bg('#f8fafa').frame('#b8bec4', 6); A.text('PLAN TRIMESTRAL', 100, 22, 20, '#1d4fa8', F4, 180); A.line('#c0161b', 4, 24, 160, 70, 130, 110, 142, 150, 90, 196, 104, 230, 40).line('#222', 3, 24, 40, 24, 166, 250, 166); A.text('ventas', 230, 28, 15, '#c0161b', F4).text('(ilustración optimista)', 160, 180, 12, '#555', F4); A.text('1. Café', 280, 70, 15, '#222', F4, 70).text('2. Vender', 280, 92, 15, '#222', F4, 70).text('3. Café', 280, 114, 15, '#222', F4, 70); }],
  ['n_caso', 360, 208, (A, w, h) => { A.bg('#b98a5a'); for (let i = 0; i < 500; i++) A.box(A.r() * w, A.r() * h, 2, 2, A.r() < 0.5 ? '#a37444' : '#cda070'); const P = [[56, 52], [180, 40], [306, 58], [96, 150], [236, 150]]; for (const [i, j] of [[0, 1], [1, 2], [0, 3], [1, 4], [3, 4], [2, 4]]) A.line('#d8231f', 2, ...P[i], ...P[j]); P.forEach(([a, b], i) => { A.box(a - 28, b - 30, 56, 62, '#fff').box(a - 24, b - 26, 48, 42, '#9fb0b8'); if (i < 3) A.face(a, b - 6, 14, '#d9a883', ['#222', '#7a2c18', '#8f8a84'][i], { stache: i === 2 }); else if (i === 3) A.disc(a, b - 4, 15, '#c98532', 0.62); else A.box(a - 16, b - 8, 32, 11, '#14b8a6').disc(a - 9, b + 4, 4, '#111').disc(a + 9, b + 4, 4, '#111'); A.text(['¿ÉL?', '¿ELLA?', 'mi cuñado', '¿¿RECETA??', 'el coche'][i], a, b + 24, 11, '#222', F4, 52).disc(a, b - 28, 4, '#d8231f'); }); A.text('OPERACIÓN BECHAMEL', 180, 196, 17, '#fff'); }],
  ['n_reloj', 96, 96, (A) => { clearBg(A, 96, 96); A.disc(48, 48, 46, '#22252b').disc(48, 48, 40, '#fbf8f0'); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; A.line('#222', i % 3 ? 2 : 4, 48 + Math.cos(a) * 32, 48 + Math.sin(a) * 32, 48 + Math.cos(a) * 37, 48 + Math.sin(a) * 37); } A.disc(48, 48, 4, '#c0161b'); }],
  ['n_radio', 144, 176, (A, w, h) => { A.bg('#0a1420'); for (let i = 0; i < 7; i++) A.line('#a8d4e8', 5, 72, 34 + i * 16, 34, 44 + i * 16, 26, 60 + i * 14).line('#a8d4e8', 5, 72, 34 + i * 16, 110, 44 + i * 16, 118, 60 + i * 14); A.line('#dff2fa', 9, 72, 18, 72, 164).disc(94, 120, 12, '#ffffff', 0.6).text('¿croqueta?', 98, 142, 13, '#7fd0ff', F4); }],
  ['n_dieta', 128, 176, (A, w, h) => { A.bg('#fff').box(0, 0, w, 26, '#178a4a').text('MENÚ DEL DÍA', w / 2, 14, 20, '#fff'); ['Sopa clara', 'Pollo discreto', 'Gelatina verde', '(mover para', 'comprobar)'].forEach((t, i) => A.text(t, w / 2, 48 + i * 24, 16, '#333', F2)); }],
  ['n_normas', 192, 224, (A, w, h) => { A.bg('#fffdf4').frame('#1d5fa8', 5).text('NORMAS', w / 2, 26, 30, '#1d5fa8'); ['1. No correr', '2. No gritar', '3. No discutir', '   con la máquina', '4. El que rompe,', '   paga y barre', '5. Se fía mañana'].forEach((t, i) => A.text(t, 20, 60 + i * 22, 18, '#222', F2, 160, 'left')); }],
  ['n_precios', 256, 192, (A, w, h) => { A.bg('#22302c').frame('#7a5432', 8).text('HOY', w / 2, 28, 28, '#ffe9a8'); [['Café con leche', '2'], ['Tostada entera', '3'], ['Tostada con drama', '4'], ['Croqueta (1)', '2'], ['Croqueta (la otra)', '2'], ['Consejo', 'gratis']].forEach(([a, b], i) => { A.text(a, 24, 56 + i * 21, 18, '#f4f1e0', F4, 150, 'left').text(b === 'gratis' ? b : '$' + b, 232, 56 + i * 21, 18, '#ffcf5c', F4, 60, 'right'); }); }],
  ['n_pizza', 256, 192, (A, w, h) => { A.bg('#3a0f0a').frame('#e9a13b', 6).text('VOLCÁN', w / 2, 28, 34, '#ff7a3d'); [['Margarita', '9'], ['Cuatro quesos', '11'], ['Cinco quesos', '14'], ['Erupción (pica)', '12'], ['Con piña (sin preguntas)', '13']].forEach(([a, b], i) => A.text(a, 24, 62 + i * 24, 19, '#ffe9c8', F2, 160, 'left').text('$' + b, 232, 62 + i * 24, 20, '#ffcf5c', F1, 60, 'right')); }],
  ['n_tacos', 256, 192, (A, w, h) => { A.bg('#0f4a3c').frame('#ffe066', 6).text('LA CEIBA', w / 2, 28, 34, '#ffe066'); [['3 al pastor', '4'], ['3 de pescado', '5'], ['Salsa suave', 'llora'], ['Salsa media', 'reza'], ['Salsa de la casa', 'firme aquí']].forEach(([a, b], i) => A.text(a, 24, 62 + i * 24, 19, '#eafff4', F2, 130, 'left').text(/\d/.test(b) ? '$' + b : b, 232, 62 + i * 24, 19, '#ffcf5c', F2, 90, 'right')); }],
  ['n_helado', 256, 192, (A, w, h) => { A.bg('#fff0f6').frame('#ff6ad5', 6).text('SABORES', w / 2, 28, 32, '#c2307a'); ['mango', 'coco', 'maracuyá', 'vainilla valiente', 'chocolate serio', 'fresa sospechosa', 'croqueta (prueba)'].forEach((t, i) => A.disc(28, 58 + i * 18, 6, ['#ffb11f', '#ffffff', '#ffd23f', '#f7e6b0', '#5a3320', '#ff7aa2', '#c98532'][i]).text(t, 44, 58 + i * 18, 17, '#5a2340', F4, 190, 'left')); }],
  ['n_bar', 256, 192, (A, w, h) => { A.bg('#1c1210').frame('#8a5a2b', 8).text('EL ANCLA', w / 2, 30, 32, '#ffb347'); [['Caña Faro', '3'], ['Mango Cola', '2'], ['Zumo del día (ayer)', '2'], ['Tapa', 'viene sola'], ['Se fía', 'los 30 de febrero']].forEach(([a, b], i) => A.text(a, 22, 62 + i * 24, 18, '#f4e6c8', F4, 130, 'left').text(/\d$/.test(b) ? '$' + b : b, 236, 62 + i * 24, 17, '#ffcf5c', F4, 96, 'right')); }],
  ['n_pollo', 256, 192, (A, w, h) => { A.bg('#ffcf1f').frame('#c0161b', 8).text('POLLO SIN FRENOS', w / 2, 30, 30, '#c0161b'); [['Cubo prudente (6)', '7'], ['Cubo con prisa (12)', '12'], ['Cubo sin frenos (24)', '20'], ['Ensalada (decorativa)', '3']].forEach(([a, b], i) => A.text(a, 22, 68 + i * 28, 20, '#5a1010', F2, 170, 'left').text('$' + b, 234, 68 + i * 28, 22, '#c0161b', F1, 50, 'right')); }],
  ['n_vip2', 256, 128, (A, w, h) => { A.bg('#12202a').text('EN ESPERA', 64, 22, 18, '#8fd3ea', F2, 110).text('A 047', 64, 62, 44, '#ffd23f', F1, 110).text('Usted: C 912', 64, 102, 16, '#fff', F2, 110); A.box(130, 14, 2, 100, '#345'); A.text('MESA 3', 194, 40, 28, '#5dff9b').text('ausente', 194, 72, 18, '#ff8a6a', F2).text('por favor sonría', 194, 100, 14, '#cde', F2, 110); }],
  // ---- signs
  ['s_salida', 192, 64, (A, w, h) => { A.bg('#0f7a4a').text('SALIDA', 116, 33, 34, '#fff', F1, 130).poly('#fff', 14, 32, 34, 14, 34, 25, 50, 25, 50, 39, 34, 39, 34, 50); }],
  ['s_caja', 192, 64, (A, w, h) => { A.bg('#e63946').text('CAJA', w / 2, 34, 42, '#fff'); }],
  ['s_aseos', 192, 64, (A, w, h) => { A.bg('#1d5fa8').text('ASEOS', w / 2, 34, 38, '#fff'); }],
  ['s_privado', 192, 64, (A, w, h) => { A.bg('#22252b').text('PRIVADO', w / 2, 26, 30, '#fff').text('(en serio)', w / 2, 51, 14, '#ffcf5c', F2); }],
  ['s_fuera', 160, 200, (A, w, h) => { A.bg('#fff8d8').text('NO', w / 2, 56, 60, '#c0161b').text('FUNCIONA', w / 2, 106, 36, '#c0161b').text('(desde 1994)', w / 2, 150, 22, '#333', F4); }],
  ['s_reserva', 128, 64, (A, w, h) => { A.bg('#fffdf4').frame('#8a6a3a', 3).text('Reservado', w / 2, 32, 24, '#5a3a1a', F3); }],
  ['s_info', 192, 64, (A, w, h) => { A.bg('#f2c230').text('INFORMACIÓN', w / 2, 34, 30, '#111'); }],
  ['s_a1', 96, 96, (A, w, h) => { A.bg('#f2c230').text('A1', 48, 50, 60, '#111'); }], ['s_a2', 96, 96, (A, w, h) => { A.bg('#f2c230').text('A2', 48, 50, 60, '#111'); }], ['s_a3', 96, 96, (A, w, h) => { A.bg('#f2c230').text('A3', 48, 50, 60, '#111'); }],
  ['s_control', 256, 64, (A, w, h) => { A.bg('#22252b').text('CONTROL DE SEGURIDAD', w / 2, 24, 25, '#fff').text('líquidos no · croquetas depende', w / 2, 49, 15, '#ffcf5c', F2); }],
  ['s_policia', 384, 80, (A, w, h) => { A.bg('#14234a').text('COMISARÍA CENTRAL', w / 2, 42, 46, '#fff'); }],
  ['s_hospital', 384, 80, (A, w, h) => { A.bg('#e9f5f2').box(18, 32, 44, 16, '#1aa37a').box(32, 18, 16, 44, '#1aa37a').text('HOSPITAL SAN RAFAEL', 220, 42, 38, '#17685a', F1, 300); }],
  ['s_banco', 384, 80, (A, w, h) => { A.bg('#0b3d5c').palm(48, 68, 46, '#ffd166').text('BANCO PALMERA', 220, 42, 44, '#ffd166', F1, 290); }],
  ['s_plomo', 384, 80, (A, w, h) => { A.bg('#2b1d15').text('ARMERÍA PLOMO', w / 2, 34, 42, '#e8c07a').text('género de calidad · sin preguntas', w / 2, 67, 16, '#c9a878', F2); }],
  ['s_valc', 384, 80, (A, w, h) => { A.bg('#0d1218').text('VALCÁRCEL', w / 2, 34, 42, '#d8b25a').text('construimos lo que antes era playa', w / 2, 67, 16, '#aebac2', F2); }],
  ['s_rueda', 384, 80, (A, w, h) => { A.bg('#ffb347').disc(48, 42, 26, '#5a2a08').disc(48, 42, 15, '#ffd23f'); for (let i = 0; i < 8; i++) A.line('#5a2a08', 4, 48, 42, 48 + Math.cos(i * 0.785) * 15, 42 + Math.sin(i * 0.785) * 15); A.text('SOL Y RUEDA', 224, 34, 44, '#5a2a08', F1, 270).text('Alquiler de coches', 224, 66, 17, '#5a2a08', F2, 270); }],
  ['s_garza', 384, 80, (A, w, h) => { A.bg('#0f4c81').line('#fff', 5, 24, 56, 44, 26, 60, 38, 84, 20).text('PUNTA GARZA', 230, 42, 46, '#fff', F1, 270); }],
  ['s_coral', 384, 80, (A, w, h) => { A.bg('#7a0f1c').text('CINE CORAL', w / 2, 42, 50, '#ffd166'); for (let i = 0; i < 24; i++) for (const y of [6, 74]) A.disc(10 + i * 16, y, 4, i & 1 ? '#fff2b0' : '#ffb347'); }],
  ['s_flamenco', 384, 80, (A, w, h) => { A.bg('#0f6a6a').text('Motel Flamenco', w / 2, 40, 46, '#ff9ec4', F3); }],
  ['s_tito', 384, 80, (A, w, h) => { A.bg('#ffd23f').text('TALLER BRAVA', w / 2, 32, 44, '#b3261a').text('si no lo arreglo yo, estaba bien', w / 2, 66, 17, '#333', F2); }],
  ['s_lift', 64, 96, (A, w, h) => { A.bg('#d8dde2'); for (let i = 0; i < 4; i++) A.disc(32, 16 + i * 21, 8, i === 0 ? '#ffb347' : '#fbfbf5').text(['A', '2', '1', 'B'][i], 32, 17 + i * 21, 11, '#222', F2); }],
  ['s_neonab', 192, 80, (A, w, h) => { A.bg('#0c0618').frame('#2de2e6', 5).text('ABIERTO', w / 2, 41, 46, '#ff5fae'); }],
  ['s_neoncafe', 192, 80, (A, w, h) => { A.bg('#0c0618').text('café', 78, 38, 54, '#ffb347', F3).line('#ff5fae', 5, 140, 30, 140, 56, 168, 56, 168, 30).line('#ff5fae', 4, 168, 36, 180, 40, 168, 48).line('#fff', 3, 148, 22, 152, 14, 147, 8); }],
  ['s_neonsol', 256, 128, (A, w, h) => { A.bg('#0c0618'); A.x.strokeStyle = '#ff8a3d'; A.x.lineWidth = 6; A.x.beginPath(); A.x.arc(128, 70, 40, Math.PI, TAU); A.x.stroke(); for (let i = 0; i < 4; i++) A.line('#ff3d8b', 5, 78 + i * 8, 76 + i * 11, 178 - i * 8, 76 + i * 11); }],
  ['s_farma', 96, 96, (A) => { A.bg('#04140c').box(36, 10, 24, 76, '#39ff8a').box(10, 36, 76, 24, '#39ff8a'); }],
  ['s_medusa', 160, 192, (A, w, h) => { A.bg('#0c0618').disc(80, 62, 50, '#ff3d9b', 0.8).box(20, 66, 120, 40, '#0c0618').disc(80, 50, 10, '#ffb347'); for (let i = 0; i < 8; i++) { const q = 38 + i * 12; A.line('#2de2e6', 4, q, 72, q + 8, 98, q - 6, 124, q + 5, 152, q, 176); } }],
  // ---- screens
  ['x_pc1', 160, 100, (A, w, h) => { A.bg('#2f6fb0', '#8fd3ea').box(10, 12, 96, 62, '#fff').box(10, 12, 96, 10, '#22405e').lines(16, 30, 80, 6, 7, '#9ab').box(66, 40, 82, 46, '#fffbe8').box(66, 40, 82, 9, '#c0392b').text('¿Guardar?', 107, 66, 14, '#222', F2); }],
  ['x_pc2', 160, 100, (A, w, h) => { A.bg('#0b1410'); for (let i = 0; i < 9; i++) A.text(['> croquetas.xls', '> error 404', '> ¿seguro?', '> sí', '> demasiado tarde', '> reiniciando...', '> café', '> café', '> _'][i], 8, 11 + i * 10, 10, '#5dff9b', F2, 140, 'left'); }],
  ['x_solit', 160, 100, (A, w, h) => { A.bg('#1b7a43'); for (let i = 0; i < 7; i++) for (let k = 0; k <= i % 4; k++) A.box(8 + i * 21, 14 + k * 9, 17, 25, k === i % 4 ? '#fff' : '#d2234a').box(10 + i * 21, 16 + k * 9, 4, 5, i & 1 ? '#c0161b' : '#111'); A.text('horario laboral', 80, 90, 12, '#cfe', F2); }],
  ['x_arc1', 128, 112, (A, w, h) => { A.bg('#8fe0ea', '#d8f4ec').sun(100, 34, 11); A.poly('#1f8fa8', 0, 112, 0, 70, 24, 60, 52, 74, 84, 58, 128, 72, 128, 112).poly('#0f5f7a', 0, 112, 0, 90, 34, 82, 70, 94, 104, 84, 128, 92, 128, 112); for (let i = 0; i < 5; i++) A.disc(46 - i * 6, 62 + i * i * 1.5, 7 - i, '#ff8a6a', 0.8); A.disc(49, 60, 1.6, '#111').line('#ff8a6a', 1.2, 52, 58, 66, 48).line('#ff8a6a', 1.2, 52, 60, 68, 55); A.disc(92, 70, 8, '#d8231f').disc(92, 70, 4, '#1f8fa8').text('GAMBA CONTRA MAREA', 64, 10, 12, '#0f4c61', F2, 122); }],
  ['x_arc2', 128, 112, (A, w, h) => { A.bg('#ff7ac0', '#5a2a9a').poly('#333', 40, 112, 60, 44, 68, 44, 88, 112).poly('#ffd23f', 62, 112, 64, 50, 65, 50, 67, 112).poly('#ffffff', 58, 92, 30, 80, 44, 78, 60, 86, 76, 78, 90, 80, 62, 92).disc(60, 91, 7, '#ffffff', 0.8).poly('#ff9f1c', 66, 89, 75, 91, 66, 93).text('TURBO GAVIOTA', 64, 14, 15, '#fff'); }],
  ['x_arc3', 128, 112, (A, w, h) => { A.bg('#f2d9a0', '#d9a95a'); for (let i = 0; i < 90; i++) A.box(A.r() * w, 20 + A.r() * 92, 2, 2, i & 1 ? '#b8792c' : '#fff2cc'); A.disc(64, 68, 38, '#2a2a30').disc(64, 68, 33, '#e0a030'); for (let i = 0; i < 5; i++) A.disc(64 + Math.cos(i * 1.257) * 19, 68 + Math.sin(i * 1.257) * 19, 8, i ? '#a5622a' : '#fff2cc', 0.7); A.line('#2a2a30', 7, 100, 74, 128, 84).text('REBOZADO FINAL', 64, 10, 15, '#8a1c1c', F1, 122); }],
  ['x_cajero', 128, 112, (A, w, h) => { A.bg('#0b3d5c').text('SALDO', 64, 26, 20, '#fff').text('$ 0,37', 64, 58, 34, '#ffd166').text('¿Se encuentra bien?', 64, 92, 13, '#cfe9f2', F2); }],
  ['x_radar', 128, 128, (A, w, h) => { A.bg('#03150c'); for (const R of [58, 40, 22]) { A.x.strokeStyle = '#1f8a4a'; A.x.lineWidth = 2; A.x.beginPath(); A.x.arc(64, 64, R, 0, 7); A.x.stroke(); } A.poly('rgba(80,255,140,.35)', 64, 64, 120, 40, 122, 66).line('#5dff9b', 2, 64, 64, 122, 66); for (const [a, b] of [[44, 38], [86, 90], [96, 52], [30, 84]]) A.disc(a, b, 3, '#b7ffd0'); }],
  ['x_ecg', 128, 96, (A, w, h) => { A.bg('#04110f').line('#4dffb8', 3, 0, 50, 26, 50, 32, 40, 38, 50, 46, 50, 52, 16, 58, 78, 64, 50, 90, 50, 96, 42, 102, 50, 128, 50).text('72', 104, 80, 24, '#ffd23f').text('aún vivo', 34, 82, 13, '#8fffd8', F2, 60); }],
  ['x_term', 192, 112, (A, w, h) => { A.bg('#0f4c81').text('AUTOFACTURACIÓN', 96, 20, 20, '#fff').box(20, 38, 152, 26, '#fff').text('nombre y apellidos y madre', 96, 51, 13, '#345', F2).box(20, 74, 70, 24, '#5dc98a').box(102, 74, 70, 24, '#e2574c').text('SÍ', 55, 86, 18, '#fff').text('TAMBIÉN', 137, 86, 16, '#fff'); }],
  ['x_eq', 128, 48, (A, w, h) => { A.bg('#0a0d12'); for (let i = 0; i < 14; i++) { const q = 3 + A.r() * 7 | 0; for (let k = 0; k < q; k++) A.box(6 + i * 8.6, 40 - k * 4, 6.5, 3, k > 6 ? '#ff5a4a' : k > 4 ? '#ffd23f' : '#5dff9b'); } }],
  // ---- goods: cut-out rows (transparent background), three deep on every shelf
  ['r_cans', 512, 88, rowOf((A, q, h, i) => { const c = C_POP[(i * 7 + 3) % 10], H = 46 + (i % 3) * 4; A.box(q, h - H, 30, H, c).box(q, h - H, 30, 4, '#c9ced2').box(q, h - 4, 30, 4, '#aab0b5').box(q, h - H + 14, 30, 16, '#fff').disc(q + 15, h - H + 22, 6, c).box(q + 2, h - H, 4, H, 'rgba(255,255,255,.35)').box(q + 24, h - H, 6, H, 'rgba(0,0,0,.2)'); return 30; })],
  ['r_boxes', 512, 88, rowOf((A, q, h, i) => { const c = C_POP[(i * 3 + 1) % 10], W = 34 + (i * 13) % 14, H = 58 + (i * 17) % 26; A.box(q, h - H, W, H, c).box(q + 3, h - H + 8, W - 6, 14, 'rgba(255,255,255,.9)').text(['CRUNCH', 'ARROZ', 'SÉMOLA', 'GALLETA', 'SAL', 'PASTA', 'TÉ'][i % 7], q + W / 2, h - H + 15, 11, '#222', F1, W - 8).disc(q + W / 2, h - 20, 11, C_POP[(i * 5 + 4) % 10]).box(q + W - 3, h - H, 3, H, 'rgba(0,0,0,.25)'); return W; })],
  ['r_bottles', 512, 104, rowOf((A, q, h, i) => { const c = ['#2f7d4a', '#b5432e', '#e9a13b', '#3a6fb0', '#e8e4da', '#6a2f4a'][(i * 5) % 6]; A.box(q, h - 62, 24, 62, c).poly(c, q, h - 62, q + 8, h - 78, q + 16, h - 78, q + 24, h - 62).box(q + 8, h - 92, 8, 16, c).box(q + 7, h - 97, 10, 7, '#ddd').box(q, h - 46, 24, 26, '#fbf6e6').box(q + 3, h - 38, 18, 4, '#c0392b').box(q + 3, h - 30, 18, 3, '#777').box(q + 2, h - 62, 3, 62, 'rgba(255,255,255,.45)'); return 24; }, 3)],
  ['r_liquor', 512, 112, rowOf((A, q, h, i) => { const k = i % 5, c = ['#c97a2b', '#7a3418', '#d9e6e0', '#3f7a4a', '#d8b25a'][(i * 3) % 5], W = [26, 32, 22, 28, 24][k], H = [70, 58, 80, 64, 74][k]; A.box(q, h - H, W, H, c).box(q + W / 2 - 4, h - H - 18, 8, 18, c).box(q + W / 2 - 5, h - H - 24, 10, 8, ['#111', '#d8b25a', '#8a1c1c'][i % 3]).box(q + 2, h - H + 18, W - 4, 28, ['#f7ecd0', '#111', '#fff'][i % 3]).box(q + 5, h - H + 26, W - 10, 5, '#a8842c').box(q + 2, h - H + 2, 3, H - 4, 'rgba(255,255,255,.5)'); return W; }, 5)],
  ['r_jars', 512, 72, rowOf((A, q, h, i) => { const c = ['#d8433b', '#f0b030', '#7a9a3a', '#8a3a5a', '#e8c890'][(i * 3) % 5]; A.box(q, h - 40, 32, 40, c).box(q + 1, h - 50, 30, 10, ['#d8d8d8', '#c0392b', '#d8b25a'][i % 3]).box(q + 3, h - 30, 26, 16, '#fffaf0').box(q + 7, h - 24, 18, 3, '#555').box(q + 2, h - 40, 4, 40, 'rgba(255,255,255,.4)'); return 32; })],
  ['r_snacks', 512, 88, rowOf((A, q, h, i) => { const c = C_POP[(i * 9 + 2) % 10]; A.poly(c, q, h, q + 3, h - 66, q + 41, h - 66, q + 44, h).box(q + 2, h - 70, 40, 6, '#eee').disc(q + 22, h - 36, 14, '#fff').text(['¡CRAS!', 'ÑAM', 'PAPAS', 'CHURRITO', 'BOLÍN'][i % 5], q + 22, h - 36, 12, '#c0161b', F1, 28).disc(q + 14, h - 13, 5, '#ffd98a', 0.6).disc(q + 28, h - 10, 5, '#ffd98a', 0.6); return 44; })],
  ['r_meds', 512, 72, rowOf((A, q, h, i) => { const W = 30 + (i * 11) % 20, H = 26 + (i * 7) % 26, c = ['#1aa37a', '#2f6fb0', '#e2574c', '#8a5ac0', '#f0a030'][(i * 3) % 5]; A.box(q, h - H, W, H, '#fdfdfd').box(q, h - H, W, 7, c).box(q + 4, h - H + 12, W - 8, 4, '#445').box(q + 4, h - 7, W * 0.4, 3, c).box(q + W - 2, h - H, 2, H, 'rgba(0,0,0,.18)'); return W; })],
  ['r_books', 512, 96, rowOf((A, q, h, i) => { const W = 9 + (i * 7) % 13, H = 62 + (i * 13) % 28, c = ['#8a2f2a', '#22405e', '#3f6a4a', '#c9973a', '#5a3a5a', '#e4dcc8', '#1f1f28', '#b5562e'][(i * 5 + (i >> 2)) % 8]; A.box(q, h - H, W, H, c).box(q, h - H + 8, W, 3, '#d8b25a').box(q, h - 14, W, 3, '#d8b25a').box(q + W * 0.35, h - H + 18, W * 0.3, H * 0.4, 'rgba(255,255,255,.55)').box(q + W - 1.5, h - H, 1.5, H, 'rgba(0,0,0,.35)'); return W; }, 0)],
  ['r_vinyl', 512, 80, rowOf((A, q, h, i) => { const c = C_POP[(i * 7) % 10], W = 60; A.box(q, h - 62, W, 62, c); const k = i % 4; if (k === 0) A.sun(q + 30, h - 30, 18); else if (k === 1) A.disc(q + 30, h - 30, 20, '#111').disc(q + 30, h - 30, 7, '#ffd23f'); else if (k === 2) A.poly('#fff', q + 8, h - 8, q + 30, h - 54, q + 52, h - 8); else A.face(q + 30, h - 30, 15, '#e0ad8a', '#222', { glasses: 1 }); A.box(q + W - 2, h - 62, 2, 62, 'rgba(0,0,0,.3)'); return W; })],
  ['r_shoes', 512, 64, rowOf((A, q, h, i) => { const c = ['#e63946', '#f8f4e3', '#22252b', '#3a86ff', '#c98532', '#f15bb5'][(i * 5) % 6]; A.poly(c, q, h - 8, q + 2, h - 36, q + 20, h - 38, q + 34, h - 22, q + 52, h - 18, q + 54, h - 8).box(q, h - 9, 55, 7, i & 1 ? '#fff' : '#3b2416').line('#fff', 2, q + 20, h - 32, q + 28, h - 28); return 55; }, 8)],
  ['r_elec', 512, 88, rowOf((A, q, h, i) => { const k = i % 4; if (k === 0) { A.box(q, h - 50, 66, 50, '#2a2d33').disc(q + 16, h - 22, 13, '#111').disc(q + 50, h - 22, 13, '#111').box(q + 22, h - 44, 22, 10, '#5dff9b').line('#888', 3, q + 8, h - 50, q + 8, h - 60, q + 58, h - 60, q + 58, h - 50); return 66; } if (k === 1) { A.box(q, h - 54, 72, 46, '#15171c').box(q + 4, h - 50, 64, 38, ['#2de2e6', '#ff3d8b', '#ffd23f'][i % 3]).box(q + 28, h - 8, 16, 8, '#333'); return 72; } if (k === 2) { A.box(q, h - 66, 34, 66, '#e8e4da').disc(q + 17, h - 46, 10, '#333').disc(q + 17, h - 20, 13, '#333'); return 34; } A.box(q, h - 34, 44, 34, '#d8433b').disc(q + 22, h - 17, 12, '#fff').disc(q + 22, h - 17, 6, '#333'); return 44; }, 7)],
  ['r_tools', 512, 88, rowOf((A, q, h, i) => { const k = i % 5; if (k === 0) { A.box(q + 6, h - 60, 8, 60, '#b5763a').box(q, h - 74, 26, 16, '#6a7078'); return 28; } if (k === 1) { A.box(q + 6, h - 50, 10, 50, '#c0c6cc').disc(q + 11, h - 56, 13, '#c0c6cc').disc(q + 11, h - 62, 6, '#5a4a3e'); return 26; } if (k === 2) { A.box(q + 4, h - 36, 12, 36, '#e63946').box(q + 8, h - 74, 4, 38, '#d0d4d8'); return 22; } if (k === 3) { A.poly('#c0c6cc', q, h - 40, q + 70, h - 58, q + 70, h - 40).box(q, h - 48, 20, 28, '#c98532'); return 70; } A.box(q, h - 40, 34, 40, '#ffb703').box(q + 4, h - 32, 26, 14, '#fff'); return 36; }, 6)],
  ['r_paint', 512, 88, rowOf((A, q, h, i) => { const c = ['#c8553d', '#2a9d8f', '#e9b44c', '#5b7d9a', '#8a9a5b', '#ece6da'][(i * 5 + 1) % 6]; if (i % 4 === 3) { A.box(q, h - 34, 58, 34, '#a8794a').box(q, h - 34, 58, 5, '#c79a66').box(q + 8, h - 24, 42, 14, '#f4ecd8').text(['TACOS', 'TUERCAS', 'PUNTAS'][i % 3], q + 29, h - 16, 11, '#3a2a1c', F1, 38); return 58; } A.box(q, h - 50, 40, 50, '#c3c8cc').box(q, h - 38, 40, 26, c).box(q, h - 52, 40, 5, '#9aa1a6').disc(q + 20, h - 25, 7, 'rgba(255,255,255,.85)').box(q + 32, h - 50, 8, 50, 'rgba(0,0,0,.16)'); return 40; })],
  ['r_ammo', 512, 88, rowOf((A, q, h, i) => { const c = ['#4a5a3a', '#6b4128', '#3a3f46', '#7a3a2c'][i % 4], W = i % 3 === 1 ? 56 : 40, H = i % 3 === 1 ? 32 : 24; for (let k = 0; k < (i % 3 === 1 ? 1 : 2); k++) A.box(q, h - H * (k + 1) - k, W, H, c).box(q + 4, h - H * (k + 1) - k + 6, W - 8, 9, '#e8d9b0'); if (i % 3 === 1) A.box(q + 18, h - H - 4, 20, 4, '#22252b'); return W; })],
  ['r_plush', 512, 88, rowOf((A, q, h, i) => { const c = ['#ff8fb5', '#8fd3ea', '#ffd23f', '#b7e07a', '#c9a0ff'][(i * 3) % 5]; A.disc(q + 24, h - 22, 21, c).disc(q + 24, h - 54, 17, c).disc(q + 11, h - 70, 7, c).disc(q + 37, h - 70, 7, c).disc(q + 18, h - 56, 2.6, '#111').disc(q + 30, h - 56, 2.6, '#111').disc(q + 24, h - 48, 4, '#fff', 0.7); return 48; }, 2)],
  // ---- small labels
  ['l_faro', 96, 96, (A) => { A.bg('#0f3b57').poly('#f4efe2', 40, 30, 56, 30, 62, 74, 34, 74).box(38, 44, 20, 8, '#d8433b').box(40, 20, 16, 10, '#ffd23f').text('FARO', 48, 84, 18, '#ffd23f'); }],
  ['l_mango', 96, 192, (A, w, h) => { A.bg('#e2341f', '#ff8a1f').disc(48, 70, 34, '#ffcf3f', 1.1).poly('#3f9a48', 48, 34, 78, 16, 72, 40).text('MANGO', 48, 128, 32, '#fff').text('COLA', 48, 160, 32, '#fff'); }],
  ['l_vend', 160, 224, (A, w, h) => { A.bg('#0d1020'); for (let j = 0; j < 5; j++) { A.box(6, 40 + j * 38, 148, 3, '#8f98a8'); for (let i = 0; i < 6; i++) { const c = C_POP[(i * 3 + j * 7) % 10]; A.box(10 + i * 24, 12 + j * 38, 19, 28, c).box(10 + i * 24, 20 + j * 38, 19, 9, '#fff'); } } A.box(6, 200, 148, 20, '#1a1f30').text('empuje sin fe', 80, 211, 13, '#8fd3ea', F2); }],
  ['l_caja', 128, 96, (A, w, h) => { A.bg('#b98a5a').box(54, 0, 20, h, '#d9b98a').text('FRÁGIL', 64, 34, 28, '#7a1a10').text('(creo)', 64, 64, 18, '#7a1a10', F4); }],
  ['l_caja2', 128, 96, (A, w, h) => { A.bg('#b08050').box(54, 0, 20, h, '#d9b98a').text('COSAS', 64, 32, 28, '#222', F4).text('DE CABLES', 64, 64, 22, '#222', F4); }],
  ['l_iman', 128, 160, (A, w, h) => { clearBg(A, w, h); A.box(10, 8, 48, 40, '#fff6a8').text('leche', 34, 20, 14, '#222', F4).text('pan', 34, 36, 14, '#222', F4).disc(34, 9, 5, '#e63946'); A.box(68, 14, 50, 60, '#fff').sun(92, 40, 14).line('#3f9a48', 4, 72, 68, 114, 68).disc(92, 15, 5, '#3a86ff'); A.poly('#ff8a1f', 20, 80, 44, 72, 52, 92, 26, 96).disc(92, 104, 13, '#8ac926').box(16, 112, 56, 34, '#cfe8ff').text('¡PAGAR LUZ!', 44, 129, 13, '#c0161b', F4, 50); }],
  ['l_mat', 128, 80, (A, w, h) => { A.bg('#8a5a34').frame('#3a2214', 6).text('NO ES', 64, 28, 24, '#3a2214').text('BUEN DÍA', 64, 54, 26, '#3a2214'); }],
  ['l_mat2', 128, 80, (A, w, h) => { A.bg('#7a6a4a').frame('#2a2a1a', 6).text('BIENVENIDO', 64, 30, 24, '#2a2a1a').text('(límpiate)', 64, 56, 18, '#2a2a1a', F4); }],
  ['l_oil', 96, 96, (A) => { A.bg('#d8433b').disc(48, 44, 24, '#ffd23f').poly('#222', 48, 24, 60, 50, 36, 50).disc(48, 50, 12, '#222').text('OIL', 48, 82, 22, '#fff'); }],
  ['l_no', 96, 96, (A) => { clearBg(A, 96, 96); A.disc(48, 48, 46, '#d8231f').disc(48, 48, 34, '#fff').line('#222', 6, 30, 60, 66, 60).line('#222', 6, 30, 60, 62, 40).x.strokeStyle = '#d8231f'; A.line('#d8231f', 9, 24, 24, 72, 72); }],
  ['l_diana', 160, 160, (A) => { clearBg(A, 160, 160); A.disc(80, 80, 78, '#1a1a1a'); for (let i = 0; i < 20; i++) { const a = i * TAU / 20; A.poly(i & 1 ? '#e9dcc0' : '#222', 80, 80, 80 + Math.cos(a) * 66, 80 + Math.sin(a) * 66, 80 + Math.cos(a + 0.314) * 66, 80 + Math.sin(a + 0.314) * 66); } A.x.strokeStyle = '#2f9a4a'; A.x.lineWidth = 5; for (const R of [64, 38]) { A.x.beginPath(); A.x.arc(80, 80, R, 0, 7); A.x.stroke(); } A.disc(80, 80, 9, '#2f9a4a').disc(80, 80, 4, '#d8231f'); }],
  ['l_silueta', 128, 192, (A, w, h) => { A.bg('#f1e9d6'); A.disc(64, 46, 20, '#222', 1.2).poly('#222', 18, 180, 26, 84, 50, 72, 78, 72, 102, 84, 110, 180); for (const R of [40, 26, 12]) { A.x.strokeStyle = '#f1e9d6'; A.x.lineWidth = 2; A.x.beginPath(); A.x.arc(64, 118, R, 0, 7); A.x.stroke(); } for (let i = 0; i < 8; i++) A.disc(16 + A.r() * 96, 20 + A.r() * 160, 3, '#fff'); A.text('casi', 64, 186, 12, '#c0161b', F4); }],
  ['l_piano', 256, 32, (A, w, h) => { A.bg('#faf7ee'); for (let i = 0; i < 36; i++) A.box(i * 7.1, 0, 1, h, '#777'); for (let i = 0; i < 36; i++) if (![2, 6].includes(i % 7)) A.box(i * 7.1 + 4.6, 0, 4.4, 20, '#111'); }],
  ['l_tarta', 96, 96, (A) => { clearBg(A, 96, 96); A.disc(48, 48, 46, '#e0a552').disc(48, 48, 40, '#d8433b'); for (let i = 0; i < 9; i++) { const a = i * 2.4; A.disc(48 + Math.cos(a) * (10 + i * 2.6), 48 + Math.sin(a) * (10 + i * 2.6), 7, i & 1 ? '#ffe9a8' : '#a5231c'); } for (let i = 0; i < 4; i++) { const a = i * TAU / 8; A.line('#c98532', 1.5, 48 - Math.cos(a) * 46, 48 - Math.sin(a) * 46, 48 + Math.cos(a) * 46, 48 + Math.sin(a) * 46); } }],
];

// ================================================================================================ materials
// One opaque material and one blended material draw a whole room. Per vertex: colour, uv, aMat = (surface, roughness, glow, metal).
// surface >= 0: layer of the texture array · -1: picture atlas · -2: live screen · -10 - v: window with panorama v.
const U = { uArr: { value: null }, uPic: { value: null }, uView: { value: null }, uScr: { value: null }, uScrOn: { value: 1 }, uNight: { value: 0 },
  uSky: { value: new THREE.Color(1, 1, 1) }, uSun: { value: new THREE.Color(0, 0, 0) }, uUp: { value: new THREE.Color(0.5, 0.45, 0.4) }, uDn: { value: new THREE.Color(0.2, 0.15, 0.1) }, uT: { value: 0 }, uReal: { value: null }, uRealN: { value: new THREE.Vector4() } };
let ROOM_MAT = null, BLEND_MAT = null;
function makeMaterials(low) {
  const M = low ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  M.name = 'interior';
  M.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMat; attribute vec2 aUv; varying vec4 vM; varying vec2 vU; varying vec3 vWP; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vM = aMat; vU = aUv; vWP = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vWN = normalize( mat3( modelMatrix ) * normal );`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray;
      uniform sampler2DArray uArr; uniform sampler2D uPic, uView, uScr, uReal; uniform vec4 uRealN; uniform float uNight, uScrOn, uT; uniform vec3 uSky, uUp, uDn;
      varying vec4 vM; varying vec2 vU; varying vec3 vWP; varying vec3 vWN; float gGlow; float gBump = 0.0; vec3 gEm = vec3( 0.0 );`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 dx = dFdx( vU ), dy = dFdy( vU ); gGlow = vM.z;
        vec3 V = normalize( vWP - cameraPosition ), N = normalize( vWN ), T = normalize( vec3( N.z, 0.0, -N.x ) + vec3( 1e-5, 0.0, 0.0 ) );
        float f = max( 0.02, -dot( V, N ) ), az = atan( dot( V, T ), f );
        vec2 vuv = vec2( fract( 0.5 + az / 2.0944 ), clamp( 0.4 + atan( V.y, length( V.xz ) ) / 0.7854, 0.02, 0.98 ) );
        vec2 vdx = clamp( dFdx( vuv ), -0.02, 0.02 ), vdy = clamp( dFdy( vuv ), -0.02, 0.02 );
        if ( vM.x > -0.5 ) { vec3 t = textureGrad( uArr, vec3( vU, floor( vM.x + 0.5 ) ), dx, dy ).rgb; diffuseColor.rgb *= t; gBump = t.g * ( 1.0 - smoothstep( 0.004, 0.02, max( length( dx ), length( dy ) ) ) ); diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.55, 0.15 ) ) ), diffuseColor.rgb, 0.86 ); }
        else if ( vM.x > -1.5 ) { vec4 t = textureGrad( uPic, vU, dx, dy ); if ( t.a < 0.5 ) discard; diffuseColor.rgb *= t.rgb; }
        else if ( vM.x > -2.5 ) { diffuseColor.rgb *= mix( vec3( 0.012, 0.014, 0.02 ), textureGrad( uScr, vU, dx, dy ).rgb, uScrOn ); gGlow *= uScrOn; }
        else { float v = floor( -vM.x - 10.0 + 0.5 ); vec2 q = vec2( vuv.x * 0.5, 1.0 - ( v + 1.0 - vuv.y ) / ${N_VIEWS}.0 ); vec2 k = vec2( 0.5, 1.0 / ${N_VIEWS}.0 );
          vec3 d = textureGrad( uView, q, vdx * k, vdy * k ).rgb * uSky, n = textureGrad( uView, q + vec2( 0.5, 0.0 ), vdx * k, vdy * k ).rgb;
          vec3 rl = mix( d, n * 0.8, uNight );
          if ( uRealN.w > 0.5 && dot( N, uRealN.xyz ) > 0.9 ) { vec2 rq = vec2( dot( V, T ), V.y ) / f; rl = textureLod( uReal, clamp( 0.5 + rq * vec2( 0.2887, 0.5774 ), 0.002, 0.998 ), 0.0 ).rgb * 1.15; }
          gEm = rl * diffuseColor.rgb + pow( 1.0 - f, 3.0 ) * uUp * 0.35; diffuseColor.rgb *= 0.02; gGlow = 0.0; }
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.w * 0.35;')
      .replace('#include <normal_fragment_maps>', low ? '' : `
      { vec2 h = vec2( dFdx( gBump ), dFdy( gBump ) ) * 0.005; h = clamp( h, -0.0015, 0.0015 ); vec3 sx = dFdx( -vViewPosition ), sy = dFdy( -vViewPosition );
        vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx ); float det = dot( sx, r1 );
        normal = normalize( abs( det ) * normal - sign( det ) * ( h.x * r1 + h.y * r2 ) ); }`)
      .replace('#include <emissivemap_fragment>', `
      totalEmissiveRadiance += gEm + diffuseColor.rgb * gGlow; diffuseColor.rgb *= 1.0 - 0.85 * min( gGlow, 1.0 );`)
      // polished floors, tiles and metal pick up the room: a two-colour environment, sharper with less roughness
      .replace('#include <opaque_fragment>', low ? '#include <opaque_fragment>' : `
      { vec3 I = normalize( vWP - cameraPosition ), N = normalize( vWN ), R = reflect( I, N ); float s = 1.0 - vM.y; s *= s;
        float fr = mix( 0.05 + 0.75 * pow( 1.0 - max( 0.0, -dot( I, N ) ), 4.0 ), 0.75, vM.w );
        vec3 e = mix( uDn, uUp, smoothstep( -0.35, 0.6, R.y ) ) * ( 0.75 + 0.5 * smoothstep( 0.7, 1.0, abs( fract( ( R.x + R.z * 0.6 ) * 1.4 + 0.2 ) - 0.5 ) * 2.0 ) );
        outgoingLight += e * fr * s * mix( vec3( 1.0 ), diffuseColor.rgb * 1.6, vM.w ); }
      #include <opaque_fragment>`);
  };
  M.customProgramCacheKey = () => 'interior' + low;
  // blended: aMat.x = shape (0 soft shade, 1 round glow, 2 window sun patch, 3 wall wash upwards, 4 glass, 5 flat tint, 6 light shaft), aMat.y = alpha of the shade
  const B = new THREE.ShaderMaterial({ name: 'interior-blend', uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: `attribute vec4 aMat; attribute vec2 aUv; varying vec4 vM; varying vec2 vU; varying vec3 vC, vWP, vWN;
      void main() { vM = aMat; vU = aUv; vC = color; vec4 w = modelMatrix * vec4( position, 1.0 ); vWP = w.xyz; vWN = mat3( modelMatrix ) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uSun, uUp; uniform float uT; varying vec4 vM; varying vec2 vU; varying vec3 vC, vWP, vWN;
      void main() { vec3 c = vec3( 0.0 ); float a = 0.0, k = floor( vM.x + 0.5 );
        if ( k < 0.5 ) { vec2 q = max( abs( vU ) - vM.zw, 0.0 ) / max( 1.0 - vM.zw, 0.001 ); float d = clamp( 1.0 - length( q ), 0.0, 1.0 ); a = vM.y * d * d * ( 3.0 - 2.0 * d ); }
        else if ( k < 1.5 ) { float d = clamp( 1.0 - length( vU ), 0.0, 1.0 ); c = vC * d * d * vM.y; }
        else if ( k < 2.5 ) { vec2 g = abs( fract( vU * vM.zw ) - 0.5 ); float bar = smoothstep( 0.49, 0.43, max( g.x, g.y ) ); vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.05 ), vU ) * smoothstep( vec2( 0.0 ), vec2( 0.05 ), 1.0 - vU ); c = uSun * vC * vM.y * bar * e.x * e.y; }
        else if ( k < 3.5 ) { float d = 1.0 - vU.y; c = vC * vM.y * d * d * smoothstep( 1.0, 0.1, abs( vU.x ) / ( 0.45 + 0.55 * vU.y ) ); }
        else if ( k < 4.5 ) { vec3 V = normalize( cameraPosition - vWP ); float f = pow( 1.0 - abs( dot( V, normalize( vWN ) ) ), 3.0 ); float s = smoothstep( 0.03, 0.0, abs( fract( ( vU.x + vU.y * 0.6 ) * 0.35 + 0.15 ) - 0.5 ) - 0.06 ); c = uUp * ( f * 0.7 + s * 0.05 ) + vC * 0.02; a = vM.y + f * 0.25; c += vC * a * 0.25; }
        else if ( k < 5.5 ) { a = vM.y; c = vC * a; }
        else { float d = ( 1.0 - vU.y ) * smoothstep( 1.0, 0.2, abs( vU.x ) ); c = vC * vM.y * d; }
        gl_FragColor = vec4( c, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  ROOM_MAT = M; BLEND_MAT = B;
}

// ================================================================================================ kit
const _colCache = new Map(), _tc = new THREE.Color();
const lin = (hex) => { let c = _colCache.get(hex); if (!c) { _tc.set(hex); _colCache.set(hex, c = [_tc.r, _tc.g, _tc.b].map((v) => 0.012 + 0.95 * Math.pow(v, 0.9))); } return c; };
const shadeHex = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0'); return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255); };
const STRIDE = 15;
class Buf {
  constructor(n) { this.v = new Float32Array(n * STRIDE); this.i = new Uint32Array(n * 3); this.nv = 0; this.ni = 0; }
  reset() { this.nv = this.ni = 0; }
  room() { if ((this.nv + 64) * STRIDE > this.v.length) { const a = new Float32Array(this.v.length * 2); a.set(this.v); this.v = a; } if (this.ni + 256 > this.i.length) { const a = new Uint32Array(this.i.length * 2); a.set(this.i); this.i = a; } }
  geometry() {
    const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(this.v.slice(0, this.nv * STRIDE), STRIDE);
    const at = (n, k, o) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, k, o));
    at('position', 3, 0); at('normal', 3, 3); at('color', 3, 6); at('aUv', 2, 9); at('aMat', 4, 11);
    g.setIndex(new THREE.BufferAttribute(this.nv < 65536 ? new Uint16Array(this.i.subarray(0, this.ni)) : this.i.slice(0, this.ni), 1));
    g.computeBoundingSphere();
    return g;
  }
}
const POOL = [];
const takeBufs = () => POOL.pop() || [new Buf(16384), new Buf(1024)];

// style: '#hex' or { c: colour, t: surface, s: repeats per metre factor, r: roughness, e: glow, m: metal }
const ST = {}; const st = (c, t = 'plain', r = 0.85, x = {}) => ({ c, t, r, ...x });
const CHROME = st('#c4cbd2', 'brushed', 0.25, { m: 1 }), STEEL = st('#9aa3ac', 'brushed', 0.38, { m: 1 }), BLACK = st('#1c1d22', 'plain', 0.5), GOLD = st('#d8a840', 'brushed', 0.28, { m: 1 }), WHITE = st('#f3f0ea', 'plain', 0.55), PORC = st('#f7f7f5', 'plain', 0.16);

/** Geometry writer of one room (or of one moving part). Units: metres. Pieces have their back at z = 0 and face +z. */
class Kit {
  constructor(rng) {
    [this.o, this.b] = takeBufs(); this.o.reset(); this.b.reset();
    this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; this.stack = [];   // rows of a 3x3, then the translation
    this.rng = rng; this.cols = []; this.uses = []; this.people = []; this.lamps = []; this.plan = []; this.parts = []; this.ticks = []; this.faces = []; this.hung = [];
    this.S(WHITE); this.gAO = true;
  }
  // ---- transform
  at(x, y, z, ry = 0, fn, rx = 0, rz = 0) {
    const M = this.m, a = [...M]; this.stack.push(a);
    M[9] = a[0] * x + a[1] * y + a[2] * z + a[9]; M[10] = a[3] * x + a[4] * y + a[5] * z + a[10]; M[11] = a[6] * x + a[7] * y + a[8] * z + a[11];
    const mul = (r) => { const q = [...M]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i * 3 + j] = q[i * 3] * r[j] + q[i * 3 + 1] * r[3 + j] + q[i * 3 + 2] * r[6 + j]; };
    if (ry) { const c = Math.cos(ry), s = Math.sin(ry); mul([c, 0, s, 0, 1, 0, -s, 0, c]); }
    if (rx) { const c = Math.cos(rx), s = Math.sin(rx); mul([1, 0, 0, 0, c, -s, 0, s, c]); }
    if (rz) { const c = Math.cos(rz), s = Math.sin(rz); mul([c, -s, 0, s, c, 0, 0, 0, 1]); }
    fn(this); this.m = this.stack.pop(); return this;
  }
  P(x, y, z) { const M = this.m; return [M[0] * x + M[1] * y + M[2] * z + M[9], M[3] * x + M[4] * y + M[5] * z + M[10], M[6] * x + M[7] * y + M[8] * z + M[11]]; }
  get yaw() { return Math.atan2(this.m[2], this.m[8]); }
  S(s) {
    if (typeof s === 'string') s = ST[s] || (ST[s] = st(s));
    const c = lin(s.c); this.r = c[0]; this.g = c[1]; this.bl = c[2];
    this.lay = s.view !== undefined ? -10 - VIEWS[s.view] : s.scr ? -2 : LAY[s.t || 'plain'] ?? 0; this.ro = s.r ?? 0.85; this.em = s.e || 0; this.me = s.m || 0; this.us = (LSCALE[s.t || 'plain'] || 1) * (s.s || 1);
    return this;
  }
  V(B, x, y, z, nx, ny, nz, u, v, k = 1) {
    const M = this.m, a = B.v; let p = B.nv * STRIDE;
    a[p++] = M[0] * x + M[1] * y + M[2] * z + M[9]; a[p++] = M[3] * x + M[4] * y + M[5] * z + M[10]; a[p++] = M[6] * x + M[7] * y + M[8] * z + M[11];
    a[p++] = M[0] * nx + M[1] * ny + M[2] * nz; a[p++] = M[3] * nx + M[4] * ny + M[5] * nz; a[p++] = M[6] * nx + M[7] * ny + M[8] * nz;
    a[p++] = this.r * k; a[p++] = this.g * k; a[p++] = this.bl * k; a[p++] = u; a[p++] = v; a[p++] = this.lay; a[p++] = this.ro; a[p++] = this.em; a[p++] = this.me;
    return B.nv++;
  }
  T(B, a, b, c) { B.i[B.ni++] = a; B.i[B.ni++] = b; B.i[B.ni++] = c; }
  // quad a b c d counter-clockwise seen from the front; k = brightness of the four corners
  quad(a, b, c, d, s, uv = null, k = null, B = this.o) {
    if (s) this.S(s); B.room();
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const W = Math.hypot(ux, uy, uz) * this.us, H = Math.hypot(vx, vy, vz) * this.us; uv = uv || [0, 0, W, 0, W, H, 0, H];
    const q = [a, b, c, d].map((p, i) => this.V(B, p[0], p[1], p[2], nx, ny, nz, uv[i * 2], uv[i * 2 + 1], k ? k[i] : 1));
    this.T(B, q[0], q[1], q[2]); this.T(B, q[0], q[2], q[3]); return this;
  }
  // box centred on x, z with its base at y; bev = rounded edges. Bases on the floor get darker (cheap contact shade)
  box(x, y, z, w, h, d, s, bev = 0) {
    if (s) this.S(s); const B = this.o; B.room();
    const hw = w / 2, hd = d / 2, U0 = this.rng() * 3, V0 = this.rng() * 3, us = this.us, M = this.m;
    const y0 = M[3] * x + M[4] * y + M[5] * z + M[10], lo = this.gAO && y0 < 0.12 && y0 > -0.05 ? 0.62 : 1, e = Math.min(bev, hw * 0.98, h * 0.49, hd * 0.98);
    const vertical = h > w && h > d; // wood grain along the longest side
    const face = (ax, sg) => {
      // u, v axes for each face
      const n = [0, 0, 0]; n[ax] = sg;
      const c = [x, y + h / 2, z], H = [hw, h / 2, hd]; const a1 = ax === 0 ? 2 : 0, a2 = ax === 1 ? 2 : 1;
      const flip = (ax === 0 ? -sg : ax === 1 ? -sg : sg);
      const id = [];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0]; p[ax] = c[ax] + sg * H[ax]; p[a1] = c[a1] + i * flip * (H[a1] - e); p[a2] = c[a2] + j * (H[a2] - e);
        let u = (i * flip * H[a1] + H[a1]) * us + U0, v = (j * H[a2] + H[a2]) * us + V0; if (vertical && ax !== 1) { const q = u; u = v; v = q; }
        const k = p[1] < y + h / 2 ? lo : 1;
        id.push(this.V(B, p[0], p[1], p[2], n[0], n[1], n[2], u, v, ax === 1 && sg < 0 ? 0.5 : k));
      }
      this.T(B, id[0], id[1], id[2]); this.T(B, id[0], id[2], id[3]); return id;
    };
    if (!e) { for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]]) face(ax, sg); if (y0 > 0.02) face(1, -1); return this; }
    B.room();
    const F = {}; for (const ax of [0, 1, 2]) for (const sg of [1, -1]) F[ax + '' + sg] = face(ax, sg);
    // edge strips + corners share the face vertices: smooth shading rounds the edge
    const pos = (id) => { const p = id * STRIDE, a = B.v; return [a[p], a[p + 1], a[p + 2]]; };
    const cen = this.P(x, y + h / 2, z);
    const tri = (a, b, c) => { const p = pos(a), q = pos(b), r = pos(c), nx = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), ny = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), nz = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); (nx * (p[0] - cen[0]) + ny * (p[1] - cen[1]) + nz * (p[2] - cen[2]) >= 0) ? this.T(B, a, b, c) : this.T(B, a, c, b); };
    const corner = (ax, sg, s0, s1, s2) => { // vertex of face (ax, sg) towards corner (s0, s1, s2)
      const flip = (ax === 0 ? -sg : ax === 1 ? -sg : sg), S3 = [s0, s1, s2], a1 = ax === 0 ? 2 : 0, a2 = ax === 1 ? 2 : 1, i = S3[a1] * flip, j = S3[a2];
      return F[ax + '' + sg][j < 0 ? (i < 0 ? 0 : 1) : (i > 0 ? 2 : 3)];
    };
    for (const a of [1, -1]) for (const b of [1, -1]) {
      for (const [p, q, r] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) { // edges along r between faces p and q
        const S = (t) => { const v = [0, 0, 0]; v[p] = a; v[q] = b; v[r] = t; return v; }, A = S(-1), C = S(1);
        const v1 = corner(p, a, ...A), v2 = corner(p, a, ...C), v3 = corner(q, b, ...C), v4 = corner(q, b, ...A);
        tri(v1, v2, v3); tri(v1, v3, v4);
      }
      for (const c of [1, -1]) tri(corner(0, a, a, b, c), corner(1, b, a, b, c), corner(2, c, a, b, c));
    }
    return this;
  }
  // upright cylinder / cone: radius r at the base, r2 at the top
  cyl(x, y, z, r, h, s, r2 = r, seg = 12, caps = 3) {
    if (s) this.S(s); const B = this.o; B.room(); const n0 = B.nv, sl = (r - r2) / (h || 1), us = this.us, M = this.m;
    const y0 = M[3] * x + M[4] * y + M[5] * z + M[10], lo = this.gAO && y0 < 0.12 && y0 > -0.05 ? 0.62 : 1;
    for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), q = Math.sin(a), l = Math.hypot(1, sl); this.V(B, x + c * r, y, z + q * r, c / l, sl / l, q / l, a * r * us * 1.2, 0, lo); this.V(B, x + c * r2, y + h, z + q * r2, c / l, sl / l, q / l, a * r * us * 1.2, h * us); }
    for (let i = 0; i < seg; i++) { const a = n0 + i * 2; this.T(B, a, a + 1, a + 3); this.T(B, a, a + 3, a + 2); }
    const cap = (yy, R, up) => { if (R < 0.004) return; B.room(); const c0 = this.V(B, x, yy, z, 0, up, 0, 0, 0); for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; this.V(B, x + Math.cos(a) * R, yy, z + Math.sin(a) * R, 0, up, 0, Math.cos(a) * R * us, Math.sin(a) * R * us); } for (let i = 0; i < seg; i++) up > 0 ? this.T(B, c0, c0 + i + 2, c0 + i + 1) : this.T(B, c0, c0 + i + 1, c0 + i + 2); };
    if (caps & 1) cap(y + h, r2, 1); if (caps & 2 && y0 > 0.02) cap(y, r, -1);
    return this;
  }
  // tube between two points
  rod(a, b, r, s, seg = 6, r2 = r) {
    if (s) this.S(s); const B = this.o; B.room(); let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const L = Math.hypot(...d) || 1; d = d.map((q) => q / L);
    const ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let p = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const l = Math.hypot(...p); p = p.map((q) => q / l);
    const q = [d[1] * p[2] - d[2] * p[1], d[2] * p[0] - d[0] * p[2], d[0] * p[1] - d[1] * p[0]], n0 = B.nv;
    for (let i = 0; i <= seg; i++) { const t = i / seg * TAU, c = Math.cos(t), e = Math.sin(t), n = [0, 1, 2].map((k) => p[k] * c + q[k] * e); this.V(B, a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r, ...n, i / seg, 0); this.V(B, b[0] + n[0] * r2, b[1] + n[1] * r2, b[2] + n[2] * r2, ...n, i / seg, L * this.us); }
    for (let i = 0; i < seg; i++) { const k = n0 + i * 2; this.T(B, k, k + 3, k + 1); this.T(B, k, k + 2, k + 3); }
    return this;
  }
  ball(x, y, z, r, s, sy = 1, seg = 10, sz = 1) {
    if (s) this.S(s); const B = this.o, n0 = B.nv, rg = Math.max(4, seg * 0.6 | 0);
    for (let j = 0; j <= rg; j++) { B.room(); const p = j / rg * Math.PI, sp = Math.sin(p), cp = Math.cos(p); for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, nx = Math.cos(a) * sp, nz = Math.sin(a) * sp; this.V(B, x + nx * r, y + cp * r * sy, z + nz * r * sz, nx, cp, nz, i / seg * 2, j / rg, 0.8 + 0.2 * cp); } }
    for (let j = 0; j < rg; j++) for (let i = 0; i < seg; i++) { B.room(); const a = n0 + j * (seg + 1) + i, b = a + seg + 1; this.T(B, a, a + 1, b + 1); this.T(B, a, b + 1, b); }
    return this;
  }
  // turned profile [[radius, y], ...] from bottom to top
  lathe(x, y, z, pts, s, seg = 12) { for (let i = 1; i < pts.length; i++) { const [r0, a] = pts[i - 1], [r1, b] = pts[i]; if (Math.abs(b - a) < 1e-4) { this.ring(x, y + a, z, r0, r1, s, seg); continue; } this.cyl(x, y + a, z, r0, b - a, s, r1, seg, i === pts.length - 1 ? 1 : 0); } return this; }
  ring(x, y, z, r0, r1, s, seg = 12) { if (s) this.S(s); const B = this.o; B.room(); const n0 = B.nv, up = r1 < r0 ? 1 : -1; for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), q = Math.sin(a); this.V(B, x + c * r0, y, z + q * r0, 0, up, 0, c * r0, q * r0); this.V(B, x + c * r1, y, z + q * r1, 0, up, 0, c * r1, q * r1); } for (let i = 0; i < seg; i++) { const a = n0 + i * 2; if (up > 0) { this.T(B, a, a + 1, a + 3); this.T(B, a, a + 3, a + 2); } else { this.T(B, a, a + 3, a + 1); this.T(B, a, a + 2, a + 3); } } return this; }
  // picture from the atlas on a plane facing +z, centred at x, y (centre, not base)
  pic(name, x, y, z, w, h = null, o = {}) {
    const p = PICS[name]; if (!p) return this; h = h ?? w / p.a; this.S({ c: o.c || '#ffffff', r: o.r ?? 0.6, e: o.e || 0 }); this.lay = -1;
    const [u0, u1] = o.u ? [p.u0 + (p.u1 - p.u0) * o.u[0], p.u0 + (p.u1 - p.u0) * o.u[1]] : [p.u0, p.u1];
    return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], null, [u0, p.v0, u1, p.v0, u1, p.v1, u0, p.v1]);
  }
  flat(name, x, y, z, w, d, ry = 0, o = {}) { return this.at(x, y, z, ry, () => this.pic(name, 0, 0, 0, w, d, o), -Math.PI / 2); }
  screen(x, y, z, w, h, e = 1.5) { this.S({ c: '#ffffff', r: 0.2, scr: 1, e }); this.hasScreen = true; return this.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], null, [0, 0, 1, 0, 1, 1, 0, 1]); }
  // ---- blended layer
  B4(a, b, c, d, col, shape, y, z = 0, w = 0, uv = [-1, -1, 1, -1, 1, 1, -1, 1]) { this.S({ c: col }); this.lay = shape; this.ro = y; this.em = z; this.me = w; return this.quad(a, b, c, d, null, uv, null, this.b); }
  shade(x, z, w, d, a = 0.55, y = 0.012, soft = 0.22) { const hw = w / 2 + soft, hd = d / 2 + soft; return this.B4([x - hw, y, z + hd], [x + hw, y, z + hd], [x + hw, y, z - hd], [x - hw, y, z - hd], '#000000', 0, a, Math.max(0, (w / 2 - soft * 0.7) / hw), Math.max(0, (d / 2 - soft * 0.7) / hd)); }
  shadeWall(x, y, w, h, a = 0.4, z = 0.012, soft = 0.18) { const hw = w / 2 + soft, hh = h / 2 + soft; return this.B4([x - hw, y - hh, z], [x + hw, y - hh, z], [x + hw, y + hh, z], [x - hw, y + hh, z], '#000000', 0, a, Math.max(0, (w / 2 - soft * 0.7) / hw), Math.max(0, (h / 2 - soft * 0.7) / hh)); }
  glow(x, y, z, r, col, k = 0.5) { return this.B4([x - r, y, z + r], [x + r, y, z + r], [x + r, y, z - r], [x - r, y, z - r], col, 1, k); }      // on the floor or the ceiling
  glowWall(x, y, z, r, col, k = 0.5, sy = 1) { return this.B4([x - r, y - r * sy, z], [x + r, y - r * sy, z], [x + r, y + r * sy, z], [x - r, y + r * sy, z], col, 1, k); }
  wash(x, y, z, w, h, col, k = 0.6) { return this.B4([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], col, 3, k, 0, 0, [-1, 0, 1, 0, 1, 1, -1, 1]); }
  glass(a, b, c, d, col = '#bfe0ea', al = 0.1) { return this.B4(a, b, c, d, col, 4, al, 0, 0, [0, 0, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 0, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), 0, Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2])]); }
  pane(x, y, z, w, h, col, al) { return this.glass([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], col, al); }
  // ---- logic: colliders, uses, people, lamps in the current frame
  col(x, z, w, d, h, y0 = 0, o = {}) {
    let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = this.P(x + i * w / 2, 0, z + j * d / 2); a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[2]); e = Math.max(e, p[2]); }
    const yy = this.P(x, 0, z)[1]; this.cols.push({ x0: a, x1: b, z0: c, z1: e, y0: y0 + yy, h: h + yy, walk: o.walk ?? false, tag: o.tag });
    if ((h > 1.9 && (b - a > 0.7 || e - c > 0.7)) || o.plan) this.plan.push([a, b, c, e]);
    return this;
  }
  use(x, z, label, fn, o = {}) { const p = this.P(x, 0, z); this.uses.push({ x: p[0], z: p[2], r: o.r || 1.15, label, fn, ...o }); return this.uses[this.uses.length - 1]; }
  ped(x, z, h, o = {}) { const p = this.P(x, 0, z); this.people.push({ x: p[0], y: p[1], z: p[2], h: h + this.yaw, ...o, route: o.route?.map((q) => { const w = this.P(q[0], 0, q[1]); return [w[0], w[2], (q[2] || 0) + this.yaw, q[3], q[4]]; }) }); return this; }
  lamp(x, y, z, color = '#ffd9a8', intensity = 8, dist = 9) { const p = this.P(x, y, z); this.lamps.push({ x: p[0], y: p[1], z: p[2], color, intensity, dist }); return this; }
  // moving part with its own mesh: build(kit) draws around the pivot, tick(object, t, dt) animates it
  part(x, y, z, ry, build, tick) {
    const K = new Kit(this.rng); K.gAO = false; build(K); const mesh = K.mesh(), p = this.P(x, y, z); mesh.position.set(p[0], p[1], p[2]); mesh.rotation.y = this.yaw + ry; mesh.userData.ry = mesh.rotation.y;
    this.parts.push(mesh); if (tick) this.ticks.push((t, dt) => tick(mesh, t, dt)); return mesh;
  }
  mesh() {
    const g = new THREE.Group();
    if (this.o.ni) { const m = new THREE.Mesh(this.o.geometry(), ROOM_MAT); m.receiveShadow = m.castShadow = false; g.add(m); }
    if (this.b.ni) { const m = new THREE.Mesh(this.b.geometry(), BLEND_MAT); m.renderOrder = 2; m.castShadow = false; g.add(m); }
    if (POOL.length < 4) POOL.push([this.o, this.b]); this.o = this.b = null;
    for (const p of this.parts) g.add(p);
    return g;
  }

  // ================================================================================================ room shell
  // panel on a plane: origin o, direction u (along), up +y, front towards n = u x up. holes: [{ a, b, y0, y1 }]. Shaded towards edges.
  panel(o, u, w, h, s, holes = [], ends = [1, 1]) {
    this.S(s); const B = this.o, us = this.us, xs = [0, w], ys = [0, h];
    for (const q of [0.12, 0.4, 0.95]) { if (q < w / 2) xs.push(q, w - q); if (q < h / 2) ys.push(q, h - q); }
    for (const q of holes) { xs.push(q.a, q.b); ys.push(q.y0, q.y1); }
    const uniq = (a, m) => [...new Set(a.map((q) => Math.round(Math.max(0, Math.min(m, q)) * 1000) / 1000))].sort((p, q) => p - q);
    const X = uniq(xs, w), Y = uniq(ys, h), n = [-u[2], 0, u[0]];
    const ao = (a, y) => { const f = (d, k) => 1 - k * Math.pow(Math.max(0, 1 - d / 0.95), 2); return f(y, 0.5) * f(h - y, 0.34) * (ends[0] ? f(a, 0.42) : 1) * (ends[1] ? f(w - a, 0.42) : 1); };
    const id = X.map(() => []);
    X.forEach((a, i) => { Y.forEach((y, j) => { B.room(); id[i][j] = this.V(B, o[0] + u[0] * a, o[1] + y, o[2] + u[2] * a, n[0], 0, n[2], a * us, y * us, ao(a, y)); }); });
    for (let i = 1; i < X.length; i++) for (let j = 1; j < Y.length; j++) {
      const cx = (X[i] + X[i - 1]) / 2, cy = (Y[j] + Y[j - 1]) / 2; if (holes.some((q) => cx > q.a && cx < q.b && cy > q.y0 && cy < q.y1)) continue;
      B.room(); this.T(B, id[i - 1][j - 1], id[i][j - 1], id[i][j]); this.T(B, id[i - 1][j - 1], id[i][j], id[i - 1][j]);
    }
    return this;
  }
  // horizontal surface with darker borders. up = 1 floor, -1 ceiling
  slab(x0, x1, z0, z1, y, s, up = 1, dark = 0.4) {
    this.S(s); const B = this.o, us = this.us, w = x1 - x0, d = z1 - z0, g = (m) => { const a = [0, m]; for (const q of [0.15, 0.5, 1.1]) if (q < m / 2) a.push(q, m - q); return a.sort((p, q) => p - q); };
    const X = g(w), Z = g(d), f = (q) => 1 - dark * Math.pow(Math.max(0, 1 - q / 1.1), 2), id = [];
    X.forEach((a, i) => { id[i] = []; Z.forEach((c, j) => { B.room(); id[i][j] = this.V(B, x0 + a, y, z0 + c, 0, up, 0, (x0 + a) * us, (z0 + c) * us, f(a) * f(w - a) * f(c) * f(d - c)); }); });
    for (let i = 1; i < X.length; i++) for (let j = 1; j < Z.length; j++) { B.room(); const a = id[i - 1][j - 1], b = id[i][j - 1], c = id[i][j], e = id[i - 1][j]; if (up > 0) { this.T(B, a, c, b); this.T(B, a, e, c); } else { this.T(B, a, b, c); this.T(B, a, c, e); } }
    return this;
  }
  // frame whose +z points into the room, x along the wall. side: F front (door wall), B back, L (+x), R (-x)
  wall(side, along, y, fn, off = 0) {
    const R = this.R, p = side === 'F' ? [along, y, (R.z0 || 0) + off, 0] : side === 'B' ? [along, y, R.d - off, Math.PI] : side === 'L' ? [R.x1 - off, y, along, -Math.PI / 2] : [R.x0 + off, y, along, Math.PI / 2];
    return this.at(p[0], p[1], p[2], p[3], fn);
  }
  // R: { x0, x1, d, h, floor, wall, ceil, skirt, crown, dado?, win: [{ side, at, w, h, y, view, kind }], door: style, doorX }
  shell(R) {
    this.R = R; R.w = R.x1 - R.x0; R.crown = R.crown === undefined ? '#efe8dc' : R.crown; R.skirt = R.skirt === undefined ? '#e8dfd0' : R.skirt;
    const Z0 = R.z0 || 0; this.slab(R.x0, R.x1, Z0, R.d, 0, R.floor); if (R.ceil) this.slab(R.x0, R.x1, Z0, R.d, R.h, R.ceil, -1, 0.3);
    const wins = R.win || [], dW = R.doorW || 1.04, dH = R.doorH || 2.12, noDoor = R.door === null;
    for (const side of ['F', 'B', 'L', 'R']) {
      const L = side === 'F' || side === 'B' ? R.w : R.d - Z0; if (R.open?.includes(side)) continue;
      // wall-local x runs along +x of the wall frame; the panel starts at its low end
      const c = side === 'F' ? (R.x0 + R.x1) / 2 : side === 'B' ? (R.x0 + R.x1) / 2 : (R.d + Z0) / 2;
      this.wall(side, c, 0, () => {
        const conv = (q) => (side === 'F' ? q - c : side === 'B' ? c - q : side === 'L' ? q - c : c - q); // along -> local x
        const holes = [], ws = wins.filter((q) => q.side === side);
        for (const q of ws) { const m = conv(q.at); holes.push({ a: m - q.w / 2 + L / 2, b: m + q.w / 2 + L / 2, y0: q.y, y1: q.y + q.h }); }
        if (side === 'F' && !noDoor) { const m = conv(0); holes.push({ a: m - dW / 2 + L / 2, b: m + dW / 2 + L / 2, y0: 0, y1: dH }); }
        const wst = R['wall' + side] || R.wall;
        if (R.dado) { this.panel([-L / 2, 0, 0], [1, 0, 0], L, R.h, wst, holes); const dh = R.dado.h || 1; const hs = holes.filter((q) => q.y0 < dh); this.panel([-L / 2, 0, 0.012], [1, 0, 0], L, dh, R.dado, hs.map((q) => ({ ...q, y1: Math.max(q.y1, dh) }))); this.runs(L, hs, (a, b) => this.box((a + b) / 2, dh, 0.02, b - a, 0.05, 0.05, R.dado.cap || R.skirt || '#e8dfd0', 0.01)); }
        else this.panel([-L / 2, 0, 0], [1, 0, 0], L, R.h, wst, holes);
        this.faces.push({ m: [...this.m], a: -L / 2, b: L / 2, z: 0.012, h: R.h, holes: holes.map((q) => [q.a - L / 2, q.b - L / 2]) });
        if (R.skirt) this.runs(L, holes.filter((q) => q.y0 < 0.1), (a, b) => this.box((a + b) / 2, 0, 0.02, b - a, R.skirtH || 0.12, 0.04, R.skirt, 0.008));
        if (R.crown) { this.box(0, R.h - 0.09, 0.04, L, 0.09, 0.08, R.crown); this.box(0, R.h - 0.14, 0.02, L, 0.05, 0.04, R.crown); }
        for (const q of ws) this.at(conv(q.at), q.y, 0, 0, () => this.window(q));
        if (side === 'F' && !noDoor) this.at(conv(0), 0, 0, 0, () => this.door(R.door || {}, dW, dH));
      });
    }
    return this;
  }
  runs(L, holes, fn) { let a = -L / 2; for (const q of holes.slice().sort((p, r) => p.a - r.a)) { if (q.a - L / 2 > a + 0.02) fn(a, q.a - L / 2); a = q.b - L / 2; } if (a < L / 2 - 0.02) fn(a, L / 2); }
  // 'street' is the street of this door's district (see kit below)
  viewOf(v = 'street') { return v === 'street' ? this.streetV || 'street' : v; }
  // window with depth, frame, sill, curtains and a sun patch on the floor
  window(q) {
    const { w, h } = q, D = q.depth || 0.16, fr = q.frame || '#f3efe6', H = h; this.S({ c: q.tint || '#ffffff', view: this.viewOf(q.view), r: 0.1 });
    this.quad([-w / 2, 0, -D], [w / 2, 0, -D], [w / 2, H, -D], [-w / 2, H, -D], null);
    const rv = (a, b, c, d, k) => this.quad(a, b, c, d, fr, null, k);
    rv([-w / 2, 0, 0], [-w / 2, 0, -D], [-w / 2, H, -D], [-w / 2, H, 0], [0.9, 0.6, 0.6, 0.9]); rv([w / 2, 0, -D], [w / 2, 0, 0], [w / 2, H, 0], [w / 2, H, -D], [0.6, 0.9, 0.9, 0.6]);
    rv([-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, 0, -D], [-w / 2, 0, -D]); rv([-w / 2, H, -D], [w / 2, H, -D], [w / 2, H, 0], [-w / 2, H, 0], [0.5, 0.5, 0.8, 0.8]);
    const nx = q.nx ?? Math.max(1, Math.round(w / 0.9)), ny = q.ny ?? (h > 1.6 ? 2 : 1), t = q.bar || 0.05;
    for (let i = 0; i <= nx; i++) this.box(-w / 2 + (i / nx) * w + (i === 0 ? t / 2 : i === nx ? -t / 2 : 0), 0, -D + 0.03, t, H, 0.06, fr);
    for (let j = 0; j <= ny; j++) this.box(0, (j / ny) * (H - t), -D + 0.03, w, t, 0.06, fr);
    if (q.sill !== 0) { this.box(0, -0.05, 0.04, w + 0.24, 0.05, 0.2, fr, 0.01); for (const s of [-1, 1]) this.box(s * (w / 2 + 0.05), 0, 0.015, 0.1, H + 0.1, 0.03, fr); this.box(0, H, 0.015, w + 0.2, 0.1, 0.03, fr); }
    // the outside light spills on the reveal and the floor
    this.wash(0, 0, 0.018, 0.01, 0.01, '#000', 0);
    const Y = q.y, fall = 0.55, z0 = Math.max(0.05, Y * fall), z1 = (Y + H) * fall + 0.1, sk = (Y * 0.28), sk2 = (Y + H) * 0.28;
    if (q.sun !== 0) this.B4([-w / 2 + sk, -Y + 0.016, z0], [w / 2 + sk, -Y + 0.016, z0], [w / 2 + sk2, -Y + 0.016, z1], [-w / 2 + sk2, -Y + 0.016, z1], '#ffffff', 2, q.sun ?? 0.55, nx, ny, [0, 0, 1, 0, 1, 1, 0, 1]);
    if (q.curtain) {
      const c = st(q.curtain, q.curtainT || 'fabric', 0.95), top = H + 0.16, bot = q.long ? -Y + 0.03 : -0.22, cw = q.cw || Math.min(0.5, w * 0.24);
      this.rod([-w / 2 - 0.35, top + 0.04, 0.11], [w / 2 + 0.35, top + 0.04, 0.11], 0.016, GOLD); for (const s of [-1, 1]) this.ball(s * (w / 2 + 0.36), top + 0.04, 0.11, 0.035, GOLD, 1, 8);
      for (const s of [-1, 1]) this.drape(s * (w / 2 + 0.3 - cw / 2), bot, 0.11, cw, top - bot, c);
    } else if (q.blind) { const n = Math.round(H * (q.blind === true ? 0.45 : q.blind) / 0.06); for (let i = 0; i < n; i++) this.at(0, H - 0.05 - i * 0.06, 0.0, 0, () => this.box(0, 0, 0, w - 0.06, 0.006, 0.055, '#f0ead8'), 0.5); }
    return this;
  }
  drape(x, y, z, w, h, s, folds = 0) {
    this.S(s); const B = this.o, n = (folds || Math.max(3, Math.round(w / 0.1))) * 4, n0 = B.nv;
    for (let i = 0; i <= n; i++) { B.room(); const a = i / 4 * TAU, u = i / n, f = Math.sin(a) * 0.035, dz = Math.cos(a) * 0.8; const l = Math.hypot(1, dz); for (const [yy, m] of [[0, 1.15], [h, 0.85]]) this.V(B, x + (u - 0.5) * w * m, y + yy, z + f * m, -dz / l * 0.8, 0, 1 / l, u * w * this.us * 1.6, yy * this.us, 0.72 + 0.28 * (Math.sin(a) * 0.5 + 0.5)); }
    for (let i = 0; i < n; i++) { B.room(); const a = n0 + i * 2; this.T(B, a, a + 2, a + 3); this.T(B, a, a + 3, a + 1); }
    return this;
  }
  // street door seen from inside. o: { c, glass, kind: 'wood' | 'shop' | 'double' | 'metal', mat }
  door(o, w, h) {
    const c = o.c || '#7a4a2c', kind = o.kind || 'wood', fr = o.frame || (kind === 'wood' ? '#efe6d6' : '#4a4f57'), D = 0.1;
    this.box(-w / 2 - 0.05, 0, 0, 0.1, h + 0.1, 0.12, fr, 0.01); this.box(w / 2 + 0.05, 0, 0, 0.1, h + 0.1, 0.12, fr, 0.01); this.box(0, h, 0, w + 0.2, 0.1, 0.12, fr, 0.01);
    if (kind === 'wood') {
      this.box(0, 0, -D + 0.03, w, h, 0.05, st(c, 'wood', 0.5, { s: 0.7 })); for (const [y, q] of [[0.18, 0.62], [0.98, 0.98]]) for (const s of [-1, 1]) this.box(s * w * 0.23, y, -D + 0.06, w * 0.34, q, 0.025, st(shadeHex(c, 1.12), 'wood', 0.45), 0.012);
      this.ball(w / 2 - 0.1, 1.02, -D + 0.1, 0.032, GOLD, 1, 8); this.box(w / 2 - 0.1, 0.94, -D + 0.058, 0.05, 0.2, 0.01, GOLD); this.box(w / 2 - 0.12, 1.36, -D + 0.07, 0.08, 0.05, 0.03, GOLD); this.rod([w / 2 - 0.14, 1.39, -D + 0.09], [w / 2 - 0.3, 1.33, -D + 0.07], 0.006, GOLD);
      this.cyl(0, 1.5, -D + 0.05, 0.012, 0.012, GOLD);
    } else if (kind === 'metal') { this.box(0, 0, -D + 0.03, w, h, 0.05, st(c, 'brushed', 0.45, { m: 0.4 })); this.box(0, 0.98, -D + 0.09, w * 0.8, 0.05, 0.04, STEEL); this.pic('s_salida', 0, h + 0.28, 0.03, 0.42, 0.14, { e: 1.2 }); }
    else { // glazed: the street behind
      const n = w > 1.4 ? 2 : 1, lw = w / n; this.S({ c: '#ffffff', view: this.viewOf(o.view), r: 0.1 }); this.quad([-w / 2, 0, -D], [w / 2, 0, -D], [w / 2, h, -D], [-w / 2, h, -D], null);
      for (let i = 0; i < n; i++) { const x = -w / 2 + lw * (i + 0.5); for (const s of [-1, 1]) this.box(x + s * (lw / 2 - 0.035), 0, -D + 0.05, 0.07, h, 0.05, fr); this.box(x, h - 0.08, -D + 0.05, lw, 0.08, 0.05, fr); this.box(x, 0, -D + 0.05, lw, 0.22, 0.05, fr); const s = n === 2 ? (i ? -1 : 1) : 1; this.rod([x + s * (lw / 2 - 0.1), 0.8, -D + 0.12], [x + s * (lw / 2 - 0.1), 1.4, -D + 0.12], 0.016, CHROME); }
      if (o.sign !== 0) this.pic('s_neonab', 0, 1.62, -D + 0.08, 0.5, 0.21, { e: 1.3 });
    }
    this.S(o.mat === 0 ? '#444' : '#8a6a4a'); if (o.mat !== 0) this.flat(o.mat || (this.rng.chance(0.4) ? 'l_mat' : 'l_mat2'), 0, 0.014, 0.62, Math.min(0.95, w), 0.55, Math.PI);
    return this;
  }
  // pictures and small fittings on the stretches of wall that nothing else uses. o: { pics, max, gap }
  dress(o = {}) {
    const r = this.rng, pics = (o.pics || DRESS.home).slice(), was = this.m; let left = o.max ?? 9;
    const faces = this.faces.slice(); for (let i = faces.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [faces[i], faces[j]] = [faces[j], faces[i]]; }
    for (const f of faces) {
      this.m = [...f.m];
      const free = (x, w, top) => { if (x - w / 2 < f.a + 0.12 || x + w / 2 > f.b - 0.12 || f.holes.some(([a, b]) => x + w / 2 > a - 0.28 && x - w / 2 < b + 0.28)) return false;
        for (const q of [x - w / 2, x, x + w / 2]) { const p = this.P(q, 0, f.z + 0.12); if (this.cols.some((c) => c.h > top && c.y0 < 2 && p[0] > c.x0 - 0.06 && p[0] < c.x1 + 0.06 && p[2] > c.z0 - 0.06 && p[2] < c.z1 + 0.06)) return false; }
        const p = this.P(x, 0, f.z); return !this.hung.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < (w + q[1]) / 2 + 0.22); };
      for (let x = f.a + 0.5; x < f.b - 0.4 && left > 0; x += 0.35) {
        if (!pics.length) pics.push(...(o.pics || DRESS.home));
        const i = (r() * pics.length) | 0, n = pics[i], A = PICS[n]?.a || 1, big = f.h > 3.4 ? 1.5 : 1, w = (A > 1.2 ? 0.95 + r() * 0.4 : A < 0.9 ? 0.5 + r() * 0.2 : 0.42 + r() * 0.15) * big;
        if (!free(x, w + 0.2, 1.3)) continue;
        this.at(x, 0, f.z, 0, () => F.picture(this, n, 1.62 + (big - 1) * 0.35, w)); pics.splice(i, 1); left--; x += w / 2 + (o.gap ?? 0.7) + r() * 0.9;
      }
      // sockets, a radiator or an extinguisher low down
      for (let x = f.a + 0.8 + r(); x < f.b - 0.6; x += 2.2 + r() * 2) if (free(x, 0.2, 0.1)) this.at(x, 0, f.z, 0, () => { this.box(0, 0.32, 0.006, 0.09, 0.09, 0.012, '#f7f4ec', 0.004); for (const q of [-0.015, 0.015]) this.box(q, 0.36, 0.013, 0.008, 0.008, 0.002, '#333'); });
      if (o.ext && r.chance(0.5)) { const x = f.a + 0.7; if (free(x, 0.4, 0.1)) this.at(x, 0, f.z, 0, () => { this.cyl(0, 0.75, 0.1, 0.07, 0.4, '#d62828', 0.07, 12); this.cyl(0, 1.15, 0.1, 0.03, 0.06, BLACK, 0.02, 8); this.rod([0.02, 1.18, 0.1], [0.09, 0.9, 0.12], 0.012, BLACK, 5); }); }
    }
    this.m = was; return this;
  }
  // free-standing wall from (ax, az) to (bx, bz) with openings [{ a, w, y0?, h, kind: 'open' | 'door' | 'glass' }], a = centre along it
  partition(ax, az, bx, bz, R, open = [], T = 0.14, sB = null, h = R.h) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(-dz, dx), s = R.wall, skirt = R.skirt;
    const hs = open.map((o) => ({ a: o.a - o.w / 2, b: o.a + o.w / 2, y0: o.y0 || 0, y1: (o.y0 || 0) + (o.h || 2.2), o }));
    return this.at(ax, 0, az, ry, () => {
      this.panel([0, 0, T / 2], [1, 0, 0], L, h, s, hs, [1, 1]); this.panel([L, 0, -T / 2], [-1, 0, 0], L, h, sB || s, hs.map((q) => ({ a: L - q.b, b: L - q.a, y0: q.y0, y1: q.y1 })), [1, 1]);
      if (h >= R.h - 0.05) { this.faces.push({ m: [...this.m], a: 0, b: L, z: T / 2, h, holes: hs.map((q) => [q.a, q.b]) }); this.at(L, 0, 0, Math.PI, () => this.faces.push({ m: [...this.m], a: 0, b: L, z: T / 2, h, holes: hs.map((q) => [L - q.b, L - q.a]) })); }
      if (R.dado && !sB && h >= R.h - 0.05) for (const [o0, dir, z, m] of [[0, 1, T / 2 + 0.012, (q) => [q.a, q.b]], [L, -1, -T / 2 - 0.012, (q) => [L - q.b, L - q.a]]]) {
        const dh = R.dado.h || 1, hh = hs.filter((q) => q.y0 < dh).map((q) => { const [a, b] = m(q); return { a, b, y0: q.y0, y1: Math.max(q.y1, dh) }; });
        this.panel([o0, 0, z], [dir, 0, 0], L, dh, R.dado, hh); this.at(o0 + dir * L / 2, 0, z, dir < 0 ? Math.PI : 0, () => this.runs(L, hh, (a, b) => this.box((a + b) / 2, dh, 0.01, b - a, 0.05, 0.05, R.dado.cap || R.skirt || '#e8dfd0', 0.01)));
      }
      for (const e of [0, L]) this.box(e, 0, 0, 0.012, h, T, s); if (h < R.h - 0.05) this.box(L / 2, h, 0, L, 0.05, T + 0.05, R.crown || '#efe8dc', 0.01);
      if (skirt) this.at(L / 2, 0, 0, 0, () => this.runs(L, hs.filter((q) => q.y0 < 0.1), (a, b) => { this.box((a + b) / 2, 0, T / 2 + 0.015, b - a, 0.12, 0.03, skirt); this.box((a + b) / 2, 0, -T / 2 - 0.015, b - a, 0.12, 0.03, skirt); }));
      for (const q of hs) {
        const c = (q.a + q.b) / 2, w = q.b - q.a, H = q.y1 - q.y0, tr = q.o.trim || R.trim || '#f3ecdf';
        for (const e of [-1, 1]) this.box(c + e * (w / 2 + 0.03), q.y0, 0, 0.1, H + 0.08, T + 0.06, tr, 0.01); this.box(c, q.y1, 0, w + 0.16, 0.1, T + 0.06, tr, 0.01); if (q.y0) this.box(c, q.y0 - 0.05, 0, w + 0.2, 0.05, T + 0.12, tr, 0.01);
        if (q.o.kind === 'glass') this.pane(c, q.y0 + H / 2, 0, w, H, '#cfe8ee', 0.08);
        if (q.o.kind === 'door') { this.box(c, 0, 0, w, H, 0.05, st(q.o.c || '#e6dccb', 'wood', 0.55, { s: 0.7 })); for (const e of [-1, 1]) { for (const [y, hh] of [[0.2, 0.7], [1.05, 0.9]]) this.box(c, y, e * 0.03, w * 0.7, hh, 0.02, st(shadeHex(q.o.c || '#e6dccb', 0.93), 'wood', 0.5), 0.01); this.ball(c + w / 2 - 0.1, 1.0, e * 0.075, 0.03, CHROME, 1, 8); } }
      }
      // colliders: solid runs, plus windows and closed doors
      let a = 0; for (const q of hs.slice().sort((p, r) => p.a - r.a)) { if (q.a > a) this.col((a + q.a) / 2, 0, q.a - a, T, h, 0, { plan: 1 }); if (q.y0 > 0.4 || q.o.kind === 'door' || q.o.kind === 'glass') this.col(c2(q), 0, q.b - q.a, T, h, 0, { plan: 1 }); else this.col(c2(q), 0, q.b - q.a, T, h, q.y1, {}); a = q.b; }
      if (a < L) this.col((a + L) / 2, 0, L - a, T, h, 0, { plan: 1 });
    });
  }
}
const c2 = (q) => (q.a + q.b) / 2;

const DRESS = {
  home: ['a_mar', 'a_abs1', 'a_abs2', 'a_croqueta', 'a_flam', 'ph1', 'ph2', 'ph3', 'a_gato', 'p_sol', 'a_abuela'],
  shop: ['p_sol', 'p_faro', 'p_mango', 'p_banda', 'p_medusa', 'p_domino', 'p_film1', 'p_film2', 'p_film3', 'n_normas', 'p_gato', 'p_vuelo'],
  office: ['p_vip', 'a_abs1', 'a_abs2', 'n_cork', 'a_mar', 'n_normas', 'p_sol', 'n_pizarra'],
  works: ['p_obra', 'p_car', 'n_normas', 'p_domino', 'p_faro', 'p_gato'],
  clinic: ['p_manos', 'n_dieta', 'n_radio', 'p_letras', 'a_mar', 'a_flam', 'n_normas'],
};

// ================================================================================================ furniture
// F.piece(kit, options): back at z = 0, facing +z, centred on x. Colliders and uses are included.
const WOODS = ['#8a5a34', '#6b4128', '#b98a58', '#c9a070', '#54362a', '#a2683c'];
const wood = (c, r = 0.5) => st(c, 'wood', r), cloth = (c, t = 'fabric') => st(c, t, 0.95), lac = (c) => st(c, 'plain', 0.3);
const SOFAS = ['#2a9d8f', '#c8553d', '#5b6b8a', '#d9a441', '#8a4f6d', '#6b8f71', '#b9a48c', '#34506b'];
const F = {
  legs(K, w, d, h, t, s, inset = 0.05) { for (const i of [-1, 1]) for (const z of [inset + t / 2, d - inset - t / 2]) K.box(i * (w / 2 - inset - t / 2), 0, z, t, h, t, s); },
  sofa(K, o = {}) {
    const w = o.w || 2.1, d = 0.92, c = cloth(o.c || K.rng.pick(SOFAS), o.t || 'fabric'), dk = cloth(shadeHex(c.c, 0.82), c.t), n = Math.round((w - 0.4) / 0.72);
    K.shade(0, d / 2, w, d, 0.62); F.legs(K, w, d, 0.1, 0.06, wood('#3b2618'));
    K.box(0, 0.1, d / 2, w, 0.2, d - 0.02, dk, 0.04); K.box(0, 0.24, 0.13, w - 0.1, 0.62, 0.24, dk, 0.09);
    for (const s of [-1, 1]) K.box(s * (w / 2 - 0.1), 0.14, d / 2, 0.2, 0.46, d, c, 0.08);
    const cw = (w - 0.4) / n; for (let i = 0; i < n; i++) { const x = -w / 2 + 0.2 + cw * (i + 0.5); K.box(x, 0.28, d / 2 + 0.06, cw - 0.015, 0.17, d - 0.2, c, 0.05); K.at(x, 0.42, 0.3, 0, () => K.box(0, 0, 0, cw - 0.02, 0.42, 0.17, c, 0.07), -0.16); }
    if (o.cushions !== 0) { const q = ['#f2c14e', '#e76f51', '#f4efe2', '#2a9d8f', '#ff8fab']; for (const s of [-1, 1]) if (K.rng.chance(0.8)) K.at(s * (w / 2 - 0.42), 0.46, 0.46, s * -0.35, () => K.box(0, 0, 0, 0.42, 0.4, 0.14, cloth(K.rng.pick(q), K.rng.pick(['stripes', 'dots', 'knit', 'leaves'])), 0.06), -0.35, s * 0.1); }
    if (o.throw ?? K.rng.chance(0.4)) K.box(-w / 2 + 0.1, 0.5, d / 2, 0.24, 0.115, 0.6, cloth(K.rng.pick(['#e9c46a', '#d9d2c4', '#c8553d']), 'knit'), 0.03);
    K.col(0, d / 2, w, d, 0.85); if (o.use !== 0) K.use(0, d + 0.2, 'sentarte un rato', (I) => I.sit(o.line), { r: 1.75, pri: -1 }); return K;
  },
  armchair(K, o = {}) {
    const c = cloth(o.c || K.rng.pick(SOFAS), o.t || 'fabric'), dk = cloth(shadeHex(c.c, 0.8), c.t); K.shade(0, 0.42, 0.9, 0.85, 0.6); F.legs(K, 0.86, 0.84, 0.12, 0.05, wood('#3b2618'));
    K.box(0, 0.12, 0.44, 0.86, 0.2, 0.8, dk, 0.05); K.box(0, 0.26, 0.12, 0.8, 0.72, 0.22, c, 0.1); for (const s of [-1, 1]) K.box(s * 0.36, 0.2, 0.46, 0.16, 0.42, 0.78, c, 0.07); K.box(0, 0.3, 0.5, 0.56, 0.17, 0.64, c, 0.06); K.col(0, 0.42, 0.86, 0.84, 0.9); return K;
  },
  coffee(K, o = {}) {
    const w = o.w || 1.15, d = o.d || 0.6, c = wood(o.c || K.rng.pick(WOODS)); K.shade(0, 0, w * 0.9, d * 0.9, 0.5);
    if (o.round) { K.cyl(0, 0.36, 0, w * 0.42, 0.045, c, w * 0.42, 20); K.cyl(0, 0.03, 0, 0.05, 0.34, BLACK, 0.05, 8); K.cyl(0, 0, 0, 0.26, 0.03, BLACK, 0.22, 14); } else { K.box(0, 0.36, 0, w, 0.05, d, c, 0.012); K.at(0, 0, -d / 2, 0, () => F.legs(K, w, d, 0.36, 0.05, c)); K.box(0, 0.14, 0, w - 0.14, 0.025, d - 0.14, c); }
    if (o.stuff !== 0) K.at(0, o.round ? 0.405 : 0.41, 0, 0, () => F.clutter(K, w * 0.75, d * 0.7, o.stuff || 3)); K.col(0, 0, w, d, 0.5); return K;
  },
  // small things on a surface, from the seed
  clutter(K, w, d, n = 3) {
    const r = K.rng, used = [];
    for (let i = 0; i < n; i++) {
      let x = 0, z = 0; for (let k = 0; k < 6; k++) { x = (r() - 0.5) * w; z = (r() - 0.5) * d; if (used.every((u) => Math.abs(u - x) > w / (n + 1))) break; } used.push(x);
      K.at(x, 0, z, r() * TAU, () => F.item(K, r.pick(['mug', 'mags', 'plate', 'bowl', 'remote', 'glass', 'book', 'candle', 'keys', 'can', 'ashtray'])));
    } return K;
  },
  item(K, k) {
    const r = K.rng;
    if (k === 'mug') { const c = lac(r.pick(['#e63946', '#f4f1ea', '#2a9d8f', '#ffd166'])); K.cyl(0, 0, 0, 0.038, 0.09, c, 0.042, 10, 2); K.cyl(0, 0.075, 0, 0.036, 0.002, '#3a2014', 0.036, 10, 1); K.box(0.052, 0.025, 0, 0.02, 0.045, 0.012, c); }
    else if (k === 'mags') for (let i = 0; i < 3; i++) K.at(0, i * 0.007, 0, i * 0.28, () => { K.box(0, 0, 0, 0.21, 0.006, 0.28, st('#f4f1ea', 'plain', 0.4)); K.flat(r.pick(['p_mango', 'p_medusa', 'p_surf', 'p_film2', 'p_vuelo']), 0, 0.008, 0, 0.21, 0.28); });
    else if (k === 'plate') { K.cyl(0, 0, 0, 0.07, 0.014, PORC, 0.12, 14); for (let i = 0; i < 1 + r() * 3; i++) F.croqueta(K, (r() - 0.5) * 0.1, 0.014, (r() - 0.5) * 0.1); }
    else if (k === 'bowl') { K.lathe(0, 0, 0, [[0.05, 0], [0.1, 0.04], [0.14, 0.09]], lac(r.pick(['#2a9d8f', '#e9c46a', '#f4f1ea']))); for (let i = 0; i < 6; i++) { const a = i * 1.05; K.ball(Math.cos(a) * 0.065, 0.085 + (i & 1) * 0.02, Math.sin(a) * 0.065, 0.042, lac(['#e63946', '#ff9f1c', '#8ac926', '#ffd23f'][i & 3]), 1, 8); } }
    else if (k === 'remote') { K.box(0, 0, 0, 0.05, 0.018, 0.18, BLACK, 0.005); for (let i = 0; i < 4; i++) K.box(0, 0.018, -0.06 + i * 0.03, 0.03, 0.003, 0.012, i ? '#777' : '#e63946'); }
    else if (k === 'glass') { K.cyl(0, 0, 0, 0.03, 0.07, st('#ffb347', 'plain', 0.1), 0.034, 10); K.at(0, 0, 0, 0, () => { for (let i = 0; i < 6; i++) { const a = i * TAU / 6, b = a + TAU / 6, R = 0.038; K.glass([Math.cos(b) * R, 0, Math.sin(b) * R], [Math.cos(a) * R, 0, Math.sin(a) * R], [Math.cos(a) * R, 0.13, Math.sin(a) * R], [Math.cos(b) * R, 0.13, Math.sin(b) * R], '#dff4ff', 0.12); } }); }
    else if (k === 'book') { const c = r.pick(['#8a2f2a', '#22405e', '#3f6a4a']); for (let i = 0; i < 2; i++) K.at(0, i * 0.035, 0, i * 0.4, () => { K.box(0, 0, 0, 0.16, 0.034, 0.23, shadeHex(c, 1 + i * 0.5)); K.box(0.005, 0.005, 0, 0.158, 0.024, 0.222, '#f0e8d4'); }); }
    else if (k === 'candle') { K.cyl(0, 0, 0, 0.04, 0.1, '#f4ead0', 0.04, 10); K.ball(0, 0.125, 0, 0.012, st('#ffd27a', 'plain', 1, { e: 4 }), 1.8, 6); }
    else if (k === 'keys') { K.box(0, 0, 0, 0.03, 0.006, 0.06, GOLD); K.at(0.02, 0, 0.02, 0.7, () => K.box(0, 0, 0, 0.025, 0.006, 0.06, STEEL)); K.ball(-0.03, 0.015, -0.02, 0.018, '#e63946', 1, 6); }
    else if (k === 'can') K.cyl(0, 0, 0, 0.033, 0.12, lac(r.pick(['#d62839', '#ff8a1f'])), 0.033, 10);
    else if (k === 'ashtray') { K.cyl(0, 0, 0, 0.05, 0.03, st('#7fb7c4', 'plain', 0.15), 0.065, 10); K.box(0.02, 0.028, 0, 0.05, 0.008, 0.008, '#f4efe2'); }
    return K;
  },
  croqueta(K, x, y, z) { return K.at(x, y, z, K.rng() * 6, () => { K.ball(0, 0.017, 0, 0.018, st('#b8722c', 'carpet', 0.9), 1, 8, 1.7); }); },
  tv(K, o = {}) { // screen on a low unit
    const w = o.w || 1.3, h = w * 0.56, u = o.unit ?? 1.7, c = wood(o.c || K.rng.pick(WOODS)), y = o.y ?? 0.5;
    if (u) { K.shade(0, 0.21, u, 0.42); K.box(0, 0.08, 0.21, u, 0.4, 0.42, c, 0.012); K.box(0, 0, 0.21, u - 0.12, 0.08, 0.34, BLACK); const n = 3; for (let i = 0; i < n; i++) { K.box(-u / 2 + u / n * (i + 0.5), 0.12, 0.425, u / n - 0.04, 0.32, 0.015, i === 1 ? BLACK : st(shadeHex(c.c, 1.15), 'wood', 0.5)); if (i !== 1) K.ball(-u / 2 + u / n * (i + 0.5) + (i ? -1 : 1) * 0.2, 0.28, 0.44, 0.014, GOLD, 1, 6); } K.box(0, 0.18, 0.435, 0.36, 0.07, 0.01, '#2c2f36'); K.box(0.12, 0.2, 0.445, 0.02, 0.02, 0.004, st('#ff3d3d', 'plain', 1, { e: 3 })); K.col(0, 0.22, u, 0.44, 1); }
    K.box(0, y + 0.06, 0.2, w, h, 0.05, BLACK, 0.01); K.box(0, y, 0.2, w * 0.4, 0.03, 0.22, BLACK); K.box(0, y, 0.2, 0.08, 0.1, 0.04, BLACK); K.screen(0, y + 0.06 + h / 2, 0.228, w - 0.05, h - 0.05);
    K.use(0, 1.5, 'cambiar de canal', (I) => I.channel(), { r: 1.5, tv: 1 }); return K;
  },
  shelf(K, o = {}) { // bookshelf with rows of things
    const w = o.w || 1, h = o.h || 2.05, d = o.d || 0.32, c = o.metal ? STEEL : wood(o.c || K.rng.pick(WOODS)), n = o.n || Math.round(h / 0.4), rows = o.rows || ['r_books'], sh = (h - 0.12) / n;
    K.shade(0, d / 2, w, d, 0.6); K.shadeWall(0, h / 2, w, h, 0.35); for (const s of [-1, 1]) K.box(s * (w / 2 - 0.015), 0, d / 2, 0.03, h, d, c); if (o.back !== 0) K.box(0, 0.02, 0.012, w - 0.02, h - 0.03, 0.02, st(shadeHex(c.c, 0.7), c.t, 0.8));
    for (let i = 0; i <= n; i++) K.box(0, 0.06 + i * sh, d / 2, w - 0.04, 0.025, d - 0.01, c);
    for (let i = 0; i < n; i++) { const y = 0.085 + i * sh; if (o.gap && K.rng.chance(o.gap)) { K.at((K.rng() - 0.5) * w * 0.5, y, d / 2, K.rng() * 0.6, () => F.trinket(K)); continue; } F.goods(K, K.rng.pick(rows), 0, y, 0.05, w - 0.08, Math.min(sh - 0.06, o.gh || 0.3), d - 0.08, o.deep ?? 2); }
    K.col(0, d / 2, w, d, h, 0, { plan: h > 1.3 }); return K;
  },
  // row of cut-out goods: several layers in depth over a dark block
  goods(K, row, x, y, z, w, h, d, layers = 3) {
    const p = PICS[row]; if (!p) return K; const span = Math.min(1, w / (h * p.a)), o0 = K.rng() * (1 - span);
    if (layers > 1) K.box(x, y, z + d * 0.18, w, h * 0.55, d * 0.3, '#2a2420');
    for (let i = 0; i < layers; i++) { const t = (o0 + i * 0.13) % Math.max(0.0001, 1 - span + 0.0001), k = layers === 1 ? 1 : i / (layers - 1); K.pic(row, x, y + h / 2, z + d * (0.45 + 0.55 * k), w, h, { u: [t, t + span], c: ['#8a8a8a', '#c4c4c4', '#ffffff'][Math.max(0, 3 - layers + i)], r: 0.45 }); }
    return K;
  },
  trinket(K) { const r = K.rng, k = r.int(0, 5); if (k === 0) F.vase(K, r.pick(['#2a9d8f', '#e76f51', '#f4efe2'])); else if (k === 1) K.box(0, 0, 0, 0.22, 0.02, 0.05, BLACK), K.at(0, 0.02, 0, 0, () => { K.box(0, 0, 0, 0.2, 0.2, 0.015, wood('#6b4128')); K.pic(r.pick(['ph1', 'ph2', 'ph3']), 0, 0.1, 0.009, 0.16, 0.16); }, -0.15); else if (k === 2) { K.cyl(0, 0, 0, 0.05, 0.03, wood('#54362a'), 0.05, 10); K.lathe(0, 0.03, 0, [[0.015, 0], [0.012, 0.08], [0.055, 0.12], [0.06, 0.2]], GOLD, 10); } else if (k === 3) K.at(0, 0.09, 0, 0, () => { K.ball(0, 0.03, 0, 0.1, st('#3fa7c4', 'dots', 0.3), 1, 12); K.cyl(0, -0.09, 0, 0.06, 0.03, GOLD, 0.02, 10); }); else if (k === 4) { K.at(0, 0, 0, 0.3, () => { K.ball(0, 0.07, 0, 0.07, '#e9c46a', 0.9, 8); K.ball(0, 0.16, 0.02, 0.045, '#e9c46a', 1, 8); K.ball(0, 0.155, 0.065, 0.014, '#e76f51', 1, 6); }); } else F.item(K, 'book'); return K; },
  vase(K, c = '#2a9d8f', h = 0.24, fl = 1) { K.lathe(0, 0, 0, [[0.04, 0], [0.075, h * 0.35], [0.03, h * 0.8], [0.042, h]], lac(c), 12); if (fl) for (let i = 0; i < 6; i++) { const a = i * 1.05, q = 0.05 + (i % 3) * 0.03, y = h + 0.12 + (i % 2) * 0.07; K.rod([0, h, 0], [Math.cos(a) * q, y, Math.sin(a) * q], 0.004, '#3f7a3a', 4); K.ball(Math.cos(a) * q, y, Math.sin(a) * q, 0.03, ['#ff5d8f', '#ffd23f', '#ffffff', '#ff7b54'][i & 3], 0.7, 7); } return K; },
  // plants: k = monstera, palm, cactus, fern, snake
  plant(K, o = {}) {
    const r = K.rng, k = o.k || r.pick(['monstera', 'palm', 'cactus', 'fern', 'snake']), s = o.s || 1, pot = lac(o.pot || r.pick(['#d98a5b', '#f4efe2', '#2a9d8f', '#e9c46a', '#5b6b8a']));
    if (!o.noShade) K.shade(0, 0, 0.34 * s, 0.34 * s, 0.55); K.lathe(0, 0, 0, [[0.13 * s, 0], [0.18 * s, 0.26 * s], [0.195 * s, 0.26 * s], [0.195 * s, 0.31 * s], [0.165 * s, 0.31 * s]], pot, 14); K.cyl(0, 0.28 * s, 0, 0.165 * s, 0.01, st('#3a2618', 'carpet'), 0.165 * s, 12, 1);
    const g = [st('#2f7d3c', 'plain', 0.45), st('#4a9a48', 'plain', 0.45), st('#256b36', 'plain', 0.45), st('#6bb04a', 'plain', 0.45)], y0 = 0.29 * s;
    const leaf = (a, tilt, L, W, st0, base = y0, bend = 0.5) => K.at(0, base, 0, a, () => { K.S(st0); const n = 4; let p = null; for (let i = 0; i <= n; i++) { const t = i / n, w = Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * W * 0.5, th = tilt - bend * t * 1.4, z = Math.cos(th) * L * t, y = Math.sin(th) * L * t; const q = [[-w, y + w * 0.25, z], [0, y, z], [w, y + w * 0.25, z]]; if (p) { const k2 = [0.55 + t * 0.5, 0.55 + t * 0.5, 0.6 + t * 0.5, 0.6 + t * 0.5]; K.quad(p[1], p[0], q[0], q[1], null, [0, 0, 1, 0, 1, 1, 0, 1], k2); K.quad(p[2], p[1], q[1], q[2], null, [0, 0, 1, 0, 1, 1, 0, 1], k2); K.quad(p[0], p[1], q[1], q[0], null, [0, 0, 1, 0, 1, 1, 0, 1], k2); K.quad(p[1], p[2], q[2], q[1], null, [0, 0, 1, 0, 1, 1, 0, 1], k2); } p = q; } });
    if (k === 'monstera') for (let i = 0; i < 9; i++) { const a = i * 2.4, h = (0.35 + (i % 4) * 0.16) * s; K.rod([0, y0, 0], [Math.sin(a) * 0.16 * s, y0 + h, Math.cos(a) * 0.16 * s], 0.008, g[2], 4); K.at(Math.sin(a) * 0.16 * s, y0 + h, Math.cos(a) * 0.16 * s, 0, () => leaf(a, 0.35, 0.34 * s, 0.3 * s, g[i & 3], 0, 0.55)); }
    else if (k === 'palm') { K.cyl(0, y0, 0, 0.035 * s, 0.6 * s, st('#7a5d42', 'carpet'), 0.028 * s, 7); for (let i = 0; i < 13; i++) leaf(i * 2.4, 1.05 - (i % 3) * 0.3, 0.72 * s, 0.1 * s, g[i & 3], y0 + 0.58 * s, 0.75); }
    else if (k === 'fern') for (let i = 0; i < 18; i++) leaf(i * 2.4, 1.15 - (i % 4) * 0.22, 0.5 * s, 0.075 * s, g[1 + (i & 1) * 2], y0, 0.85);
    else if (k === 'snake') for (let i = 0; i < 9; i++) K.at(Math.sin(i * 2.4) * 0.07 * s, 0, Math.cos(i * 2.4) * 0.07 * s, 0, () => leaf(i * 2.4, 1.45, (0.5 + (i % 3) * 0.13) * s, 0.09 * s, g[i % 3 ? 0 : 3], y0, 0.05));
    else { const c = st('#4a8a4a', 'corrug', 0.7, { s: 4 }); K.cyl(0, y0, 0, 0.075 * s, 0.5 * s, c, 0.07 * s, 10, 0); K.ball(0, y0 + 0.5 * s, 0, 0.07 * s, c, 0.8, 10); K.rod([0, y0 + 0.22 * s, 0], [0.15 * s, y0 + 0.25 * s, 0], 0.035 * s, c, 8); K.rod([0.15 * s, y0 + 0.24 * s, 0], [0.15 * s, y0 + 0.42 * s, 0], 0.035 * s, c, 8); K.ball(0.15 * s, y0 + 0.42 * s, 0, 0.035 * s, c, 1, 8); K.ball(0, y0 + 0.57 * s, 0.02, 0.03 * s, '#ff5d8f', 0.8, 7); }
    if (o.col !== 0 && s > 0.6) K.col(0, 0, 0.36 * s, 0.36 * s, 0.9); return K;
  },
  rug(K, x, z, w, d, t = 'persian', c = '#b5493a', ry = 0) { return K.at(x, 0, z, ry, () => { K.shade(0, 0, w, d, 0.3, 0.006, 0.06); K.S(st(c, t, 0.98)); K.quad([-w / 2, 0.014, d / 2], [w / 2, 0.014, d / 2], [w / 2, 0.014, -d / 2], [-w / 2, 0.014, -d / 2], null, [0, 0, 1, 0, 1, 1, 0, 1]); K.S(shadeHex(c, 0.6)); for (const s of [-1, 1]) K.box(0, 0, s * d / 2, w, 0.013, 0.02); }); },
  picture(K, name, y = 1.6, w = 0.8, fr = null, o = {}) { const p = PICS[name]; if (!p) return K; const h = o.h || w / p.a, wp = K.P(0, 0, 0); K.hung.push([wp[0], w, wp[2]]); const f = fr || K.rng.pick(['#2b1d15', '#d8a840', '#f4efe2', '#6b4128']); K.shadeWall(0.02, y - 0.03, w + 0.06, h + 0.06, 0.45, 0.013, 0.1); if (fr !== 0) { K.box(0, y - h / 2 - 0.035, 0.018, w + 0.07, h + 0.07, 0.035, f === '#d8a840' ? GOLD : f, 0.008); } K.pic(name, 0, y, fr === 0 ? 0.016 : 0.038, w, h, o); return K; },
  floorLamp(K, o = {}) { K.shade(0, 0, 0.3, 0.3, 0.4); K.cyl(0, 0, 0, 0.15, 0.025, BLACK, 0.14, 14); K.cyl(0, 0.02, 0, 0.012, 1.45, o.gold ? GOLD : BLACK, 0.012, 6, 0); F.shadeCone(K, 0, 1.42, 0, 0.2, 0.13, 0.26, o.c || '#ffe2b0'); K.glow(0, 0.02, 0, 1.1, '#ffb86a', 0.16); if (o.lamp !== 0) K.lamp(0, 1.65, 0.1, '#ffbf78', o.lamp || 5, 7); K.col(0, 0, 0.26, 0.26, 1.6); return K; },
  shadeCone(K, x, y, z, r, r2, h, c, e = 1.7) { K.cyl(x, y, z, r, h, st(c, 'fabric', 1, { e }), r2, 14, 0); K.cyl(x, y + 0.02, z, r * 0.94, 0.004, st('#fff2d0', 'plain', 1, { e: 2.6 }), r * 0.94, 12, 2); K.cyl(x, y + h, z, r2, 0.004, st('#fff2d0', 'plain', 1, { e: 2 }), r2, 12, 1); return K; },
  tableLamp(K, x, y, z, c = '#ffe2b0', b = '#2a9d8f') { return K.at(x, y, z, 0, () => { K.lathe(0, 0, 0, [[0.06, 0], [0.075, 0.08], [0.02, 0.2], [0.012, 0.24]], lac(b), 12); F.shadeCone(K, 0, 0.21, 0, 0.13, 0.08, 0.17, c); }); },
  pendant(K, x, z, o = {}) {
    const H = K.R.h, y = o.y || H - 0.75, k = o.k || 'cone', c = o.c || '#f4b266';
    K.cyl(x, H - 0.03, z, 0.05, 0.03, BLACK); K.rod([x, y + 0.2, z], [x, H, z], 0.006, BLACK, 4);
    if (k === 'cone') { K.cyl(x, y, z, 0.2, 0.2, lac(c), 0.04, 16, 0); K.ring(x, y + 0.012, z, 0.02, 0.19, st('#ffe6b8', 'plain', 1, { e: 2.6 }), 14); K.ball(x, y + 0.03, z, 0.045, st('#fff0cc', 'plain', 1, { e: 4 }), 1, 8); }
    else if (k === 'globe') K.ball(x, y + 0.06, z, 0.15, st('#ffeccc', 'plain', 1, { e: 2 }), 1, 14);
    else if (k === 'drum') F.shadeCone(K, x, y - 0.02, z, 0.27, 0.27, 0.22, c);
    else if (k === 'paper') { K.ball(x, y, z, 0.24, st('#fff1d6', 'corrug', 1, { e: 1.5, s: 2 }), 0.85, 14); }
    K.glow(x, H - 0.008, z, 0.9, '#ffb86a', 0.22); if (o.floor !== 0) K.glow(x, 0.02, z, 1.4, '#ffb05c', 0.12); if (o.lamp !== 0) K.lamp(x, y - 0.12, z, o.lc || '#ffd09a', o.lamp || 9, o.dist || 10); return K;
  },
  strip(K, x, z, w, d = 0.16, o = {}) { const H = K.R.h; K.box(x, H - 0.05, z, w, 0.05, d, WHITE); K.S(st(o.c || '#eef6ff', 'plain', 1, { e: o.e || 2.4 })); K.quad([x - w / 2 + 0.03, H - 0.054, z - d / 2 + 0.02], [x + w / 2 - 0.03, H - 0.054, z - d / 2 + 0.02], [x + w / 2 - 0.03, H - 0.054, z + d / 2 - 0.02], [x - w / 2 + 0.03, H - 0.054, z + d / 2 - 0.02], null); K.B4([x - w / 2 - 0.5, H - 0.006, z + 0.6], [x + w / 2 + 0.5, H - 0.006, z + 0.6], [x + w / 2 + 0.5, H - 0.006, z - 0.6], [x - w / 2 - 0.5, H - 0.006, z - 0.6], o.c || '#dcebff', 1, 0.2); if (o.lamp) K.lamp(x, H - 0.4, z, o.c || '#f2f6ff', o.lamp, o.dist || 12); return K; },
  spot(K, x, z, col = '#ffe2b8', k = 0.4) { const H = K.R.h; K.cyl(x, H - 0.012, z, 0.07, 0.012, WHITE, 0.07, 12); K.cyl(x, H - 0.015, z, 0.05, 0.004, st(col, 'plain', 1, { e: 4 }), 0.05, 10, 2); K.glow(x, 0.02, z, 0.85, col, k * 0.4); return K; },
  fan(K, x, z, y = null) { const H = K.R.h, h = y || H - 0.42; K.rod([x, h, z], [x, H, z], 0.015, GOLD, 6); K.cyl(x, H - 0.05, z, 0.07, 0.05, GOLD, 0.04, 10); K.part(x, h, z, 0, (Q) => { Q.cyl(0, -0.05, 0, 0.09, 0.1, GOLD, 0.07, 12); for (let i = 0; i < 4; i++) Q.at(0, 0, 0, i * Math.PI / 2, () => Q.box(0, -0.01, 0.42, 0.14, 0.012, 0.62, wood('#8a5a34')), 0, 0.12); Q.ball(0, -0.09, 0, 0.07, st('#ffe9c4', 'plain', 1, { e: 1.6 }), 0.8, 10); }, (m, t) => { m.rotation.y = t * 3.2; }); return K; },
  bed(K, o = {}) {
    const w = o.w || 1.55, d = 2.08, fr = wood(o.f || K.rng.pick(WOODS)), c = o.c || K.rng.pick(['#e76f51', '#2a9d8f', '#e9c46a', '#5b6b8a', '#d98aa0', '#6b8f71']), t = o.t || K.rng.pick(['quilt', 'stripes', 'leaves', 'knit', 'dots']);
    K.shade(0, d / 2, w, d, 0.7); K.box(0, 0.12, d / 2, w, 0.2, d, fr, 0.02); K.at(0, 0, 0, 0, () => F.legs(K, w, d, 0.13, 0.07, fr)); if (o.head !== 0) K.box(0, 0.1, 0.04, w + 0.08, o.hh || 1.0, 0.08, o.pad ? cloth(o.pad, 'quilt') : fr, 0.03);
    K.box(0, 0.3, d / 2 + 0.02, w - 0.05, 0.2, d - 0.1, cloth('#f4f0e6'), 0.06); K.box(0, 0.34, d * 0.63, w + 0.03, 0.2, d * 0.7, cloth(c, t), 0.07); K.box(0, 0.5, d * 0.31, w + 0.02, 0.055, 0.3, cloth('#fbf7ee'), 0.025);
    const n = w > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) K.at((i - (n - 1) / 2) * (w / 2), 0.5, 0.3, 0, () => K.box(0, 0, 0, n > 1 ? w / 2 - 0.1 : w - 0.2, 0.15, 0.4, cloth(i && o.p2 ? o.p2 : '#fdfaf2'), 0.07), 0.12);
    if (o.messy ?? K.rng.chance(0.3)) K.at(w * 0.18, 0.5, d * 0.72, 0.5, () => K.box(0, 0, 0, 0.6, 0.09, 0.5, cloth(shadeHex(c, 0.85), t), 0.045));
    K.col(0, d / 2, w, d, 0.62); if (o.use !== 0) for (const s of o.sides || [-1, 1]) K.use(s * (w / 2 + 0.42), d * 0.5, o.label || 'dormir', (I) => I.sleep(o.own), { r: 0.95, pri: 1 }); return K;
  },
  night(K, o = {}) { const c = wood(o.c || '#8a5a34'); K.shade(0, 0.2, 0.46, 0.4); K.box(0, 0.1, 0.2, 0.46, 0.42, 0.4, c, 0.012); F.legs(K, 0.46, 0.4, 0.1, 0.04, c); for (const y of [0.14, 0.33]) { K.box(0, y, 0.405, 0.42, 0.16, 0.012, st(shadeHex(c.c, 1.12), 'wood', 0.5)); K.ball(0, y + 0.08, 0.42, 0.014, GOLD, 1, 6); } if (o.lamp !== 0) { F.tableLamp(K, 0, 0.52, 0.18, o.lc, o.b); K.glowWall(0, 0.95, 0.013, 0.8, '#ffae5e', 0.3); if (o.lamp) K.lamp(0, 0.95, 0.4, '#ffb870', o.lamp, 6); } if (o.stuff !== 0) K.at(0.14, 0.52, 0.32, 0.4, () => F.item(K, K.rng.pick(['book', 'glass', 'mug']))); K.col(0, 0.2, 0.46, 0.4, 0.55); return K; },
  wardrobe(K, o = {}) {
    const w = o.w || 1.5, h = o.h || 2.15, c = wood(o.c || K.rng.pick(WOODS)), n = Math.round(w / 0.5), d = 0.58; K.shade(0, d / 2, w, d, 0.65); K.shadeWall(0, h / 2, w, h, 0.4); K.box(0, 0, d / 2, w, h, d, c, 0.012); K.box(0, h, d / 2, w + 0.06, 0.05, d + 0.04, c, 0.012);
    for (let i = 0; i < n; i++) { const x = -w / 2 + w / n * (i + 0.5); if (i === 1 && o.mirror !== 0) { K.box(x, 0.12, d + 0.004, w / n - 0.05, h - 0.2, 0.02, c); K.box(x, 0.2, d + 0.012, w / n - 0.14, h - 0.36, 0.012, st('#b8cdd6', 'plain', 0.04, { m: 1 })); } else { K.box(x, 0.12, d + 0.004, w / n - 0.03, h - 0.2, 0.02, st(shadeHex(c.c, 1.12), o.slats ? 'slats' : 'wood', 0.5), 0.006); } K.rod([x + (i % 2 ? -1 : 1) * (w / n / 2 - 0.06), 0.95, d + 0.03], [x + (i % 2 ? -1 : 1) * (w / n / 2 - 0.06), 1.15, d + 0.03], 0.009, GOLD); }
    if (K.rng.chance(0.6)) { K.at(-0.2, h + 0.05, 0.3, 0.1, () => { K.box(0, 0, 0, 0.6, 0.22, 0.4, st('#a5603a', 'leather', 0.6), 0.03); K.box(0, 0.09, 0.2, 0.12, 0.03, 0.03, GOLD); }); } K.col(0, d / 2, w, d, h, 0, { plan: 1 }); K.use(0, d + 0.45, o.label || 'abrir el armario', o.fn || ((I) => I.wardrobe(o.own)), { r: 1 }); return K;
  },
  dresser(K, o = {}) { const w = o.w || 1.1, c = wood(o.c || K.rng.pick(WOODS)), h = 0.82; K.shade(0, 0.23, w, 0.46); K.box(0, 0.06, 0.23, w, h - 0.06, 0.46, c, 0.012); K.box(0, 0, 0.21, w - 0.1, 0.06, 0.38, BLACK); for (let j = 0; j < 3; j++) for (const s of [-1, 1]) { K.box(s * w / 4, 0.1 + j * 0.24, 0.465, w / 2 - 0.04, 0.22, 0.014, st(shadeHex(c.c, 1.13), 'wood', 0.5)); K.ball(s * w / 4, 0.21 + j * 0.24, 0.482, 0.015, GOLD, 1, 6); } K.at(0, h, 0.2, 0, () => F.clutter(K, w * 0.7, 0.2, 2)); K.col(0, 0.23, w, 0.46, h); if (o.loot !== 0) K.use(0, 0.85, 'registrar los cajones', (I, u) => I.search(u, o.what), { r: 0.95, loot: 1 }); return K; },
  table(K, o = {}) { const w = o.w || 1.5, d = o.d || 0.85, h = 0.76, c = wood(o.c || K.rng.pick(WOODS)); K.shade(0, 0, w * 0.9, d * 0.85, 0.45); if (o.round) { K.cyl(0, h - 0.045, 0, w / 2, 0.045, c, w / 2, 22); K.lathe(0, 0, 0, [[0.28, 0], [0.24, 0.04], [0.06, 0.1], [0.05, h - 0.05]], o.leg || c, 12); } else { K.box(0, h - 0.045, 0, w, 0.045, d, c, 0.012); K.box(0, h - 0.13, 0, w - 0.16, 0.085, d - 0.16, c); K.at(0, 0, -d / 2, 0, () => F.legs(K, w, d, h - 0.045, 0.065, c)); } if (o.cloth) { K.box(0, h, 0, o.round ? w * 0.7 : w * 0.96, 0.006, o.round ? w * 0.7 : d * 0.96, cloth(o.cloth, o.clothT || 'checker')); } K.col(0, 0, w, d, h); return K; },
  chair(K, o = {}) {
    const c = o.st || wood(o.c || '#8a5a34'), s = cloth(o.seat || '#c8553d'), k = o.k || 'wood'; K.shade(0, 0, 0.36, 0.36, 0.42);
    if (k === 'cafe') { K.cyl(0, 0.44, 0, 0.2, 0.035, s, 0.2, 14); for (const a of [0.8, 2.35, 3.93, 5.5]) K.rod([Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.15, 0.45, Math.sin(a) * 0.15], 0.011, c, 5); for (const q of [-0.16, 0.16]) K.rod([q, 0.44, -0.14], [q * 0.8, 0.88, -0.22], 0.011, c, 5); K.rod([-0.13, 0.88, -0.22], [0.13, 0.88, -0.22], 0.013, c, 5); K.box(0, 0.62, -0.19, 0.26, 0.1, 0.014, c); }
    else if (k === 'office') { for (let i = 0; i < 5; i++) { const a = i * TAU / 5; K.rod([0, 0.09, 0], [Math.cos(a) * 0.27, 0.06, Math.sin(a) * 0.27], 0.018, BLACK, 5); K.ball(Math.cos(a) * 0.27, 0.03, Math.sin(a) * 0.27, 0.03, BLACK, 1, 6); } K.cyl(0, 0.08, 0, 0.025, 0.36, STEEL, 0.025, 8); K.box(0, 0.44, 0, 0.48, 0.09, 0.46, s, 0.04); K.at(0, 0.52, -0.22, 0, () => K.box(0, 0.06, 0, 0.44, 0.52, 0.07, s, 0.035), -0.12); for (const q of [-0.27, 0.27]) { K.box(q, 0.62, 0, 0.05, 0.03, 0.28, BLACK, 0.01); K.box(q, 0.46, -0.05, 0.03, 0.17, 0.04, BLACK); } }
    else if (k === 'plastic') { for (const q of [-1, 1]) for (const z of [-1, 1]) K.rod([q * 0.2, 0, z * 0.19], [q * 0.17, 0.43, z * 0.15], 0.012, CHROME, 5); K.box(0, 0.42, 0, 0.44, 0.03, 0.42, lac(o.seat || '#ff8a3d'), 0.014); K.at(0, 0.5, -0.2, 0, () => K.box(0, 0, 0, 0.42, 0.34, 0.025, lac(o.seat || '#ff8a3d'), 0.012), -0.15); }
    else { K.at(0, 0, -0.21, 0, () => F.legs(K, 0.42, 0.42, 0.45, 0.035, c, 0.01)); K.box(0, 0.44, 0, 0.43, 0.03, 0.42, c, 0.01); K.box(0, 0.465, 0, 0.38, 0.035, 0.37, s, 0.015); for (const q of [-0.18, 0.18]) K.at(q, 0.46, -0.19, 0, () => K.box(0, 0, 0, 0.035, 0.5, 0.03, c), -0.1); for (const y of [0.62, 0.76, 0.89]) K.box(0, y, -0.2 - (y - 0.46) * 0.1, 0.36, 0.06, 0.018, c, 0.006); }
    if (o.col !== 0) K.col(0, 0, 0.4, 0.4, 0.8); return K;
  },
  dining(K, o = {}) { const n = o.n || 4, w = o.round ? 1.15 : n > 4 ? 1.9 : 1.4, wc = o.c || K.rng.pick(WOODS), cc = o.seat || K.rng.pick(SOFAS); F.table(K, { w, d: o.d || 0.85, c: wc, round: o.round, cloth: o.cloth, clothT: o.clothT }); const pos = o.round ? [0, 1, 2, 3].slice(0, n).map((i) => [Math.sin(i * TAU / n) * 0.78, Math.cos(i * TAU / n) * 0.78, i * TAU / n + Math.PI]) : [...Array(n)].map((_, i) => { const k = Math.ceil(n / 2), q = i % k, s = i < k ? 1 : -1; return [(q - (k - 1) / 2) * (w / k), s * 0.62, s > 0 ? Math.PI : 0]; }); for (const [x, z, a] of pos) K.at(x, 0, z, a + (K.rng() - 0.5) * 0.4, () => F.chair(K, { c: wc, seat: cc, k: o.k })); K.at(0, 0.76 + (o.cloth ? 0.006 : 0), 0, 0, () => { if (o.stuff !== 0) F.item(K, 'bowl'); if (o.set) for (const [x, z] of pos) K.at(x * 0.5, 0, z * 0.45, 0, () => { K.cyl(0, 0, 0, 0.08, 0.012, PORC, 0.12, 14); K.at(0.17, 0, 0, 0, () => F.item(K, 'glass')); }); }); return K; },
  // kitchen along a wall. units: list of 'sink', 'hob', 'drawers', 'door', 'dish', 'gap'
  kitchen(K, o = {}) {
    const u = o.u || ['door', 'sink', 'drawers', 'hob', 'door'], W = 0.6, w = u.length * W, c = st(o.c || K.rng.pick(['#7fa99b', '#f0e6d2', '#d98a5b', '#5b7d9a', '#e8c468', '#c9d6c0']), o.ct || 'plain', 0.42), top = st(o.top || '#e6ded0', o.topT || 'terrazzo', 0.25), H = 0.9;
    K.shade(0, 0.31, w, 0.62, 0.5); K.box(0, 0, 0.27, w, 0.1, 0.5, BLACK); K.box(0, 0.1, 0.29, w, H - 0.14, 0.58, c); K.box(0, H - 0.04, 0.31, w + 0.02, 0.04, 0.64, top, 0.008);
    if (o.splash !== 0) { K.S(st(o.splash || '#f4f4ef', 'subway', 0.18)); K.quad([-w / 2, H, 0.013], [w / 2, H, 0.013], [w / 2, o.sh || 1.5, 0.013], [-w / 2, o.sh || 1.5, 0.013], null); }
    u.forEach((k, i) => { const x = -w / 2 + W * (i + 0.5), f = st(shadeHex(c.c, 1.08), c.t, 0.4), hd = (y, L = 0.2) => K.box(x, y, 0.605, L, 0.014, 0.02, CHROME);
      if (k === 'drawers') for (let j = 0; j < 3; j++) { K.box(x, 0.13 + j * 0.24, 0.582, W - 0.03, 0.225, 0.02, f, 0.005); hd(0.31 + j * 0.24); }
      else if (k === 'hob') { K.box(x, 0.13, 0.582, W - 0.03, 0.6, 0.02, st('#2a2c31', 'plain', 0.2)); K.box(x, 0.24, 0.594, W - 0.14, 0.34, 0.01, st('#4a2a18', 'plain', 0.1, { e: 0.5 })); hd(0.66, 0.42); for (let j = 0; j < 4; j++) K.cyl(x - 0.18 + j * 0.12, 0.78, 0.59, 0.018, 0.02, CHROME, 0.018, 8); K.box(x, H, 0.32, 0.56, 0.012, 0.5, st('#17181c', 'plain', 0.08)); for (const a of [-0.13, 0.13]) for (const b of [0.2, 0.44]) K.ring(x + a, H + 0.015, b, 0.075, 0.09, '#5a2c22', 12); K.at(x - 0.13, H + 0.015, 0.2, 0, () => F.pot(K, '#e63946')); if (K.rng.chance(0.7)) K.at(x + 0.13, H + 0.015, 0.44, 0.6, () => F.pan(K)); if (o.hood !== 0) { K.box(x, 1.62, 0.25, W, 0.12, 0.46, STEEL, 0.01); K.box(x, 1.74, 0.16, 0.26, (K.R?.h || 3) - 1.74, 0.26, STEEL); } K.use(x, 1.0, 'mirar qué se cuece', (I) => I.say(null, I.pick(TXT.cook))); }
      else { K.box(x - (k === 'sink' ? W / 4 : 0), 0.13, 0.582, k === 'sink' ? W / 2 - 0.02 : W - 0.03, 0.7, 0.02, f, 0.005); if (k === 'sink') { K.box(x + W / 4, 0.13, 0.582, W / 2 - 0.02, 0.7, 0.02, f, 0.005); K.box(x, H, 0.32, 0.5, 0.008, 0.4, STEEL); K.box(x, H + 0.001, 0.32, 0.42, 0.009, 0.32, '#5b6168'); K.rod([x, H, 0.1], [x, H + 0.26, 0.1], 0.014, CHROME); K.rod([x, H + 0.26, 0.1], [x, H + 0.24, 0.27], 0.012, CHROME); if (K.rng.chance(0.6)) for (let j = 0; j < 3; j++) K.cyl(x - 0.06, H + 0.01 + j * 0.018, 0.34, 0.1, 0.014, PORC, 0.11, 12); K.box(x + 0.24, H, 0.12, 0.06, 0.16, 0.06, lac('#8ac926'), 0.015); K.use(x, 1.0, 'beber agua', (I) => { I.sfx('splash'); I.heal(3); I.say(null, I.pick(TXT.water)); }); } hd(0.76, k === 'sink' ? 0.42 : 0.2); }
      if (k === 'door' || k === 'drawers') K.at(x, H, 0.3, 0, () => { const q = K.rng.int(0, 5); if (q === 0) F.toaster(K); else if (q === 1) F.coffeeMaker(K); else if (q === 2) { K.box(0, 0, -0.12, 0.3, 0.02, 0.2, wood('#b98a58')); F.bread(K, 0, 0.02, -0.1); } else if (q === 3) K.at(0, 0, 0, 0.4, () => F.item(K, 'bowl')); else if (q === 4) for (let j = 0; j < 3; j++) K.cyl(-0.16 + j * 0.15, 0, -0.14, 0.05, 0.2 - j * 0.04, lac(['#d98a5b', '#e9c46a', '#f4efe2'][j]), 0.05, 12); else F.microwave(K); }); });
    if (o.upper !== 0) { const hob = u.indexOf('hob'); u.forEach((k, i) => { if (i === hob) return; const x = -w / 2 + W * (i + 0.5); K.box(x, 1.5, 0.17, W, 0.68, 0.33, c); K.box(x, 1.515, 0.342, W - 0.03, 0.65, 0.018, st(shadeHex(c.c, 1.08), c.t, 0.4), 0.005); K.box(x + (i & 1 ? -0.2 : 0.2), 1.56, 0.36, 0.014, 0.14, 0.016, CHROME); }); K.wash(0, 0.92, 0.02, w, 0.58, '#ffcf96', 0.18); K.shadeWall(0, 1.84, w, 0.7, 0.3); }
    K.col(0, 0.31, w, 0.62, H); if (o.upper !== 0) K.col(0, 0.17, w, 0.34, 2.18, 1.5); return K;
  },
  pot(K, c = '#e63946') { K.cyl(0, 0, 0, 0.1, 0.11, lac(c), 0.105, 14); K.cyl(0, 0.11, 0, 0.108, 0.015, lac(c), 0.05, 14); K.ball(0, 0.14, 0, 0.018, BLACK, 1, 6); for (const s of [-1, 1]) K.box(s * 0.12, 0.08, 0, 0.05, 0.014, 0.05, BLACK); return K; },
  pan(K) { K.cyl(0, 0, 0, 0.09, 0.035, BLACK, 0.11, 14, 2); K.cyl(0, 0.022, 0, 0.098, 0.002, '#c98532', 0.098, 12, 1); K.box(0, 0.025, 0.21, 0.025, 0.014, 0.2, BLACK); for (let i = 0; i < 4; i++) F.croqueta(K, Math.cos(i * 1.6) * 0.05, 0.022, Math.sin(i * 1.6) * 0.05); return K; },
  toaster(K) { K.box(0, 0.01, -0.12, 0.26, 0.17, 0.15, CHROME, 0.03); K.box(-0.05, 0.17, -0.12, 0.18, 0.05, 0.02, st('#c98a4a', 'carpet')); K.box(0.135, 0.09, -0.12, 0.015, 0.02, 0.03, BLACK); return K; },
  coffeeMaker(K) { K.box(0, 0, -0.14, 0.18, 0.3, 0.2, lac('#c0392b'), 0.02); K.box(0, 0.21, -0.02, 0.18, 0.09, 0.1, lac('#c0392b'), 0.02); K.cyl(0, 0.015, 0, 0.05, 0.09, st('#3a2014', 'plain', 0.1), 0.055, 10); K.box(0, 0, 0, 0.16, 0.015, 0.14, BLACK); return K; },
  microwave(K) { K.box(0, 0, -0.1, 0.48, 0.28, 0.34, STEEL, 0.012); K.box(-0.06, 0.035, 0.074, 0.32, 0.21, 0.008, st('#15161a', 'plain', 0.08)); K.box(0.18, 0.2, 0.074, 0.08, 0.035, 0.008, st('#5dff9b', 'plain', 1, { e: 1.6 })); return K; },
  bread(K, x, y, z) { return K.at(x, y, z, K.rng() * 0.6 - 0.3, () => K.ball(0, 0.045, 0, 0.055, st('#c98a4a', 'carpet'), 0.85, 9, 2)); },
  fridge(K, o = {}) {
    const c = st(o.c || K.rng.pick(['#f0ece0', '#e07a5f', '#81b29a', '#c9d2d8', '#f2cc8f']), 'plain', 0.22), h = 1.82, w = 0.72; K.shade(0, 0.34, w, 0.68, 0.65); K.shadeWall(0, h / 2, w, h, 0.4); K.box(0, 0.05, 0.33, w, h - 0.05, 0.64, c, 0.035); K.box(0, 0, 0.32, w - 0.1, 0.06, 0.56, BLACK);
    K.box(0, 1.28, 0.655, w - 0.02, 0.5, 0.05, c, 0.025); K.box(-0.28, 1.36, 0.69, 0.025, 0.26, 0.03, CHROME, 0.01);
    // lower door swings open
    K.box(0, 0.09, 0.6, w - 0.08, 1.12, 0.05, st('#eaf4f8', 'plain', 0.5, { e: 0.55 })); for (let i = 0; i < 3; i++) F.goods(K, ['r_jars', 'r_bottles', 'r_cans'][i], 0, 0.14 + i * 0.37, 0.52, w - 0.14, 0.28, 0.11, 1);
    let op = 0; const pv = K.part(w / 2 - 0.01, 0, 0.63, 0, (Q) => { Q.box(-w / 2 + 0.01, 0.07, 0.035, w - 0.02, 1.19, 0.06, c, 0.025); Q.box(-w + 0.09, 0.86, 0.075, 0.025, 0.3, 0.03, CHROME, 0.01); Q.pic('l_iman', -w * 0.42, 0.9, 0.068, 0.4, 0.5); }, (m, t, dt) => { op = Math.max(0, op - dt); const a = Math.min(1, op, 1) * 1.7; m.rotation.y += (m.userData.ry + a - m.rotation.y) * Math.min(1, dt * 7); });
    K.col(0, 0.34, w, 0.7, h, 0, { plan: 1 }); K.use(0, 1.2, 'abrir la nevera', (I, q) => { op = 3; I.fridge(q, o.own); }, { r: 1.05 }); return pv && K;
  },
  toilet(K) { K.shade(0, 0.32, 0.4, 0.6); K.box(0, 0.36, 0.1, 0.4, 0.4, 0.18, PORC, 0.04); K.lathe(0, 0, 0.42, [[0.13, 0], [0.11, 0.14], [0.2, 0.36], [0.2, 0.4]], PORC, 14); K.box(0, 0.2, 0.25, 0.24, 0.2, 0.2, PORC, 0.03); K.at(0, 0.4, 0.42, 0, () => K.cyl(0, 0, 0, 0.21, 0.03, lac('#f1eee6'), 0.2, 16)); K.box(0, 0.76, 0.1, 0.05, 0.015, 0.05, CHROME); K.col(0, 0.32, 0.42, 0.62, 0.55); K.cyl(0.36, 0.62, 0.08, 0.055, 0.1, '#ffffff', 0.055, 10); K.use(0, 0.95, 'tirar de la cadena', (I) => { I.sfx('splash'); I.say(null, I.pick(TXT.toilet)); }, { r: 0.85 }); return K; },
  basin(K, o = {}) { K.shade(0, 0.23, 0.6, 0.46, 0.45); K.box(0, 0.12, 0.22, 0.62, 0.62, 0.42, st(o.c || '#a8c5bd', 'plain', 0.4), 0.015); K.box(0, 0.74, 0.24, 0.7, 0.1, 0.5, PORC, 0.035); K.ring(0, 0.842, 0.27, 0.2, 0.02, st('#cfd6d8', 'plain', 0.2), 16); K.rod([0, 0.84, 0.07], [0, 1.0, 0.07], 0.013, CHROME); K.rod([0, 1.0, 0.07], [0, 0.98, 0.2], 0.011, CHROME); F.mirror(K, 1.5, 0.62, 0.8); K.box(0, 1.98, 0.05, 0.5, 0.06, 0.08, st('#fff4dc', 'plain', 1, { e: 2.2 }), 0.02); K.glowWall(0, 1.95, 0.014, 0.8, '#ffe2b8', 0.25); K.cyl(0.26, 0.84, 0.16, 0.03, 0.1, lac('#ff8fab'), 0.03, 8); K.rod([0.26, 0.93, 0.16], [0.29, 1.02, 0.17], 0.005, '#3a86ff', 4); K.col(0, 0.24, 0.7, 0.48, 0.85); K.use(0, 0.85, 'mirarte al espejo', (I) => I.say(null, I.pick(TXT.mirror)), { r: 0.85 }); return K; },
  mirror(K, y, w, h, fr = GOLD) { K.box(0, y - h / 2 - 0.03, 0.02, w + 0.06, h + 0.06, 0.03, fr, 0.01); K.box(0, y - h / 2, 0.034, w, h, 0.012, st('#c2d6de', 'plain', 0.03, { m: 1 })); return K; },
  tub(K) { K.shade(0, 0.4, 1.6, 0.78, 0.6); K.box(0, 0, 0.4, 1.65, 0.56, 0.78, PORC, 0.06); K.box(0, 0.5, 0.4, 1.4, 0.065, 0.54, st('#7fcfe0', 'plain', 0.05)); for (let i = 0; i < 12; i++) K.ball(-0.5 + K.rng(), 0.56, 0.25 + K.rng() * 0.3, 0.05 + K.rng() * 0.05, st('#ffffff', 'plain', 0.3), 0.6, 7); K.at(0.5, 0.59, 0.4, 2.4, () => { K.ball(0, 0.03, 0, 0.05, '#ffd23f', 0.8, 8); K.ball(0, 0.085, 0.03, 0.032, '#ffd23f', 1, 8); K.box(0, 0.075, 0.065, 0.02, 0.01, 0.02, '#ff7a1f'); }); K.rod([-0.7, 0.56, 0.4], [-0.7, 0.75, 0.4], 0.016, CHROME); K.rod([-0.7, 0.75, 0.4], [-0.56, 0.72, 0.4], 0.014, CHROME); K.col(0, 0.4, 1.65, 0.8, 0.6); K.use(0, 1.05, 'saludar al pato', (I) => I.say(null, I.pick(TXT.duck))); return K; },
  shower(K) { K.shade(0, 0.45, 0.9, 0.9, 0.4); K.box(0, 0, 0.45, 0.94, 0.08, 0.94, PORC, 0.02); K.rod([0, 1.0, 0.04], [0, 2.1, 0.04], 0.012, CHROME); K.rod([0, 2.1, 0.04], [0, 2.12, 0.3], 0.012, CHROME); K.cyl(0, 2.08, 0.32, 0.1, 0.03, CHROME, 0.03, 14); K.pane(0, 1.08, 0.93, 0.94, 2, '#cfe8ee', 0.16); K.box(0, 2.08, 0.93, 0.96, 0.03, 0.03, CHROME); for (const s of [-1, 1]) K.box(s * 0.47, 0.06, 0.93, 0.03, 2.05, 0.03, CHROME); K.col(0, 0.45, 0.94, 0.94, 2.1); K.use(0, 1.35, 'ducharte', (I) => I.shower()); return K; },
  washer(K, o = {}) { const w = 0.66, h = o.h || 0.92, c = lac(o.c || '#f1f1ee'); K.shade(0, 0.33, w, 0.64); K.box(0, 0, 0.32, w, h, 0.62, c, 0.02); K.box(0, h - 0.17, 0.635, w - 0.04, 0.13, 0.015, st('#d4dbe0', 'plain', 0.3)); K.cyl(0.2, h - 0.13, 0.64, 0.001, 0.001, c); K.at(0, h * 0.42, 0.63, 0, () => { K.cyl(0, 0, 0, 0.21, 0.04, CHROME, 0.19, 20, 0); K.cyl(0, 0.002, 0, 0.19, 0.02, st('#1a2a33', 'plain', 0.1), 0.19, 18, 1); }, Math.PI / 2); K.box(-0.16, h - 0.125, 0.645, 0.16, 0.05, 0.006, st('#5dff9b', 'plain', 1, { e: 1.2 })); K.at(0.2, h - 0.1, 0.645, 0, () => K.cyl(0, 0, 0, 0.035, 0.02, CHROME, 0.03, 12), Math.PI / 2); if (o.spin) { K.part(0, h * 0.42, 0.665, 0, (Q) => { for (let i = 0; i < 5; i++) { const a = i * 1.25; Q.ball(Math.cos(a) * 0.09, Math.sin(a) * 0.09, -0.01, 0.055, cloth(['#e63946', '#ffd23f', '#3a86ff', '#ffffff', '#ff8fab'][i]), 1, 7, 0.4); } }, (m, t) => { m.rotation.z = Math.sin(t * 0.4) > -0.3 ? t * 5 : Math.sin(t * 9) * 0.1; }); } K.col(0, 0.33, w, 0.66, h); return K; },
  hangers(K, w, n, o = {}) { // clothes on a rail at height y
    const y = o.y || 1.55, cs = o.cs || ['#ff6f61', '#ffd166', '#118ab2', '#f8f4e3', '#06d6a0', '#ef476f', '#2b2d42', '#f4a261'], z = o.z || 0.3; if (o.stand !== 0) for (const s of [-1, 1]) { K.rod([s * w / 2, 0, z], [s * w / 2, y, z], 0.016, CHROME); K.rod([s * w / 2, 0.03, z - 0.24], [s * w / 2, 0.03, z + 0.24], 0.018, CHROME); }
    K.rod([-w / 2, y, z], [w / 2, y, z], 0.014, CHROME); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.08 + (w - 0.16) * (i / (n - 1)), c = K.rng.pick(cs), L = 0.5 + K.rng() * 0.42, tx = K.rng.pick(['fabric', 'stripes', 'leaves', 'dots', 'fabric']); K.at(x, y - 0.07, z, Math.PI / 2 + (K.rng() - 0.5) * 0.3, () => { K.rod([-0.19, -0.05, 0], [0, 0.02, 0], 0.006, '#c98a4a', 4); K.rod([0.19, -0.05, 0], [0, 0.02, 0], 0.006, '#c98a4a', 4); K.box(0, -L - 0.04, 0, 0.4, L, 0.05, cloth(c, tx), 0.02); for (const s of [-1, 1]) K.at(s * 0.2, -0.05, 0, 0, () => K.box(s * 0.03, -0.26, 0, 0.1, 0.24, 0.045, cloth(shadeHex(c, 0.92), tx), 0.018), 0, s * 0.18); }); } if (o.col !== 0) { K.shade(0, z, w, 0.45, 0.4); K.col(0, z, w, 0.5, y); } return K;
  },
  mannequin(K, c = '#ff6f61', p = '#2b2d42', t = 'leaves') { const s = st('#e9dccb', 'plain', 0.35); K.shade(0, 0, 0.4, 0.4, 0.5); K.cyl(0, 0, 0, 0.2, 0.03, CHROME, 0.19, 16); K.box(-0.09, 0.03, 0, 0.13, 0.78, 0.15, cloth(p), 0.05); K.box(0.09, 0.03, 0, 0.13, 0.78, 0.15, cloth(p), 0.05); K.box(0, 0.78, 0, 0.36, 0.6, 0.2, cloth(c, t), 0.08); for (const q of [-1, 1]) K.at(q * 0.21, 1.33, 0, 0, () => { K.box(0, -0.3, 0, 0.11, 0.3, 0.12, cloth(c, t), 0.045); K.box(0, -0.58, 0.02, 0.07, 0.3, 0.08, s, 0.03); }, 0, q * 0.16); K.cyl(0, 1.36, 0, 0.05, 0.1, s, 0.045, 10); K.ball(0, 1.57, 0, 0.1, s, 1.25, 12); K.col(0, 0, 0.45, 0.4, 1.7); return K; },
  counter(K, o = {}) { // shop counter, front towards +z (customers); clerk stands behind at z < 0
    const w = o.w || 2.2, h = o.h || 1.0, d = o.d || 0.6, c = o.st || wood(o.c || K.rng.pick(WOODS)), top = o.top || st('#efe8dc', 'marble', 0.2); K.shade(0, 0, w, d, 0.6); K.box(0, 0.08, 0, w, h - 0.12, d, c, 0.01); K.box(0, 0, 0, w - 0.08, 0.08, d - 0.1, BLACK); const n = Math.max(2, Math.round(w / 0.7)); if (o.panels !== 0) for (let i = 0; i < n; i++) K.box(-w / 2 + w / n * (i + 0.5), 0.18, d / 2 + 0.006, w / n - 0.1, h - 0.34, 0.02, st(shadeHex(c.c, 1.14), c.t, c.r), 0.008); K.box(0, h - 0.04, 0.02, w + 0.06, 0.05, d + 0.1, top, 0.014);
    if (o.till !== 0) K.at(o.tillX ?? w * 0.28, h + 0.01, -0.05, 0, () => F.till(K)); K.col(0, 0, w + 0.04, d + 0.06, h); if (o.clerk !== 0) K.ped(o.cx || 0, -0.75, 0, { arch: 'casual', idle: 'stand', role: 'clerk', ...(o.clerk || {}) }); if (o.use) K.use(o.cx || 0, d / 2 + 0.55, o.label || 'comprar', o.use, { r: 1.35, pri: 1 }); return K;
  },
  till(K) { K.box(0, 0, 0, 0.36, 0.1, 0.36, BLACK, 0.012); K.at(0, 0.1, -0.02, Math.PI, () => { K.at(0, 0.06, 0.02, 0, () => { K.box(0, 0, 0, 0.32, 0.22, 0.03, st('#d8d8d2', 'plain', 0.4), 0.01); K.pic('x_pc2', 0, 0.11, 0.017, 0.28, 0.17, { e: 1 }); }, -0.35); }); K.box(0.06, 0.12, 0.13, 0.16, 0.07, 0.02, st('#5dff9b', 'plain', 1, { e: 1 })); return K; },
  stool(K, c = '#c8553d', h = 0.76, m = CHROME) { K.shade(0, 0, 0.3, 0.3, 0.4); K.cyl(0, 0, 0, 0.19, 0.025, m, 0.17, 16); K.cyl(0, 0.02, 0, 0.022, h - 0.08, m, 0.022, 8, 0); K.ring(0, h * 0.35, 0, 0.14, 0.155, m, 14); K.cyl(0, h - 0.07, 0, 0.175, 0.07, st(c, 'leather', 0.4), 0.185, 16); K.col(0, 0, 0.32, 0.32, h); return K; },
  gondola(K, w, rows, o = {}) { // double-sided shop shelf, along x
    const h = o.h || 1.55, d = 0.7, c = lac(o.c || '#e9ecef'), n = o.n || 4; K.shade(0, 0, w, d, 0.6); K.box(0, 0, 0, w, 0.14, d, st(shadeHex(o.band || '#e63946', 0.9), 'plain', 0.4)); K.box(0, 0.14, 0, w, h - 0.14, 0.05, st('#cfd4d8', 'pegs', 0.6)); for (const s of [-1, 1]) K.box(s * (w / 2), 0, 0, 0.04, h, d * 0.62, c);
    for (const s of [0, Math.PI]) K.at(0, 0, 0, s, () => { for (let i = 0; i < n; i++) { const y = 0.14 + i * (h - 0.16) / n, dd = d / 2 - i * 0.035; K.box(0, y, dd / 2 + 0.02, w - 0.04, 0.025, dd, c); K.box(0, y - 0.005, dd + 0.025, w - 0.04, 0.04, 0.012, o.band || '#e63946'); for (let j = 0; j < w / 0.42 - 0.5; j++) K.box(-w / 2 + 0.3 + j * 0.42, y - 0.001, dd + 0.032, 0.08, 0.032, 0.003, '#fffbe0'); F.goods(K, K.rng.pick(rows), 0, y + 0.025, 0.03, w - 0.1, Math.min(0.29, (h - 0.16) / n - 0.05), dd - 0.03, 3); } }); K.box(0, h, 0, w + 0.03, 0.03, 0.1, o.band || '#e63946'); K.col(0, 0, w, d, h, 0, { plan: 1 }); return K;
  },
  coldCase(K, w, o = {}) { // wall fridge with drinks
    const h = 2.05, c = lac(o.c || '#22262d'), n = Math.round(w / 0.8); K.shade(0, 0.35, w, 0.7, 0.6); K.box(0, 0, 0.05, w, h, 0.1, st('#dfeaf0', 'plain', 0.6, { e: 0.8 })); for (const s of [-1, 1]) K.box(s * (w / 2 - 0.03), 0, 0.35, 0.06, h, 0.7, c); K.box(0, h - 0.24, 0.35, w, 0.24, 0.72, c); K.box(0, 0, 0.35, w, 0.2, 0.7, c); K.box(0, 0.2, 0.3, w - 0.1, 0.01, 0.6, st('#eef6fa', 'plain', 0.5, { e: 0.5 }));
    for (let i = 0; i < 4; i++) { const y = 0.21 + i * 0.4; if (i) K.box(0, y - 0.02, 0.33, w - 0.1, 0.015, 0.55, st('#dfeaf0', 'plain', 0.4, { e: 0.35 })); K.at(0, 0, 0, 0, () => { const p = K.o.nv; F.goods(K, ['r_bottles', 'r_cans', 'r_bottles', 'r_jars'][i], 0, y, 0.1, w - 0.12, 0.3, 0.5, 3); for (let q = p; q < K.o.nv; q++) K.o.v[q * STRIDE + 13] = 0.45; }); }
    for (let i = 0; i < n; i++) { const x = -w / 2 + w / n * (i + 0.5); K.pane(x, 1.0, 0.7, w / n - 0.04, 1.6, '#cfe8ee', 0.08); for (const s of [-1, 1]) K.box(x + s * (w / n / 2 - 0.02), 0.2, 0.69, 0.035, 1.62, 0.03, CHROME); K.box(x + w / n / 2 - 0.09, 0.85, 0.73, 0.02, 0.36, 0.025, BLACK); } K.pic(o.sign || 'p_mango', 0, h - 0.12, 0.712, 0.2, 0.2, { e: 0.9 }); K.glow(0, 0.02, 1.0, 1.2, '#bfe4ff', 0.2); K.col(0, 0.36, w, 0.72, h, 0, { plan: 1 }); K.use(0, 1.2, 'coger algo frío · $2', (I) => I.buySnack(2, TXT.cold, 8), { r: 1.2 }); return K;
  },
  vending(K, o = {}) { const w = 0.95, h = 1.86, c = lac(o.c || '#d62839'); K.shade(0, 0.4, w, 0.8, 0.65); K.shadeWall(0, h / 2, w, h, 0.4); K.box(0, 0.05, 0.4, w, h - 0.05, 0.78, c, 0.03); K.box(0, 0, 0.4, w - 0.08, 0.06, 0.7, BLACK); K.box(-0.12, 0.44, 0.785, 0.64, 1.28, 0.02, BLACK); K.pic('l_vend', -0.12, 1.08, 0.8, 0.6, 1.24, { e: 0.9, r: 0.2 }); K.box(-0.12, 0.16, 0.785, 0.6, 0.18, 0.02, BLACK); K.box(0.34, 1.3, 0.79, 0.16, 0.1, 0.015, st('#5dff9b', 'plain', 1, { e: 1.1 })); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) K.box(0.29 + i * 0.05, 1.0 + j * 0.06, 0.79, 0.034, 0.042, 0.015, '#e8e4da'); K.pic('p_mango', 0.34, 1.6, 0.792, 0.17, 0.24); K.glow(-0.1, 0.02, 1.15, 0.9, '#bfe4ff', 0.28); K.col(0, 0.4, w, 0.8, h, 0, { plan: 1 }); K.use(0, 1.3, 'máquina · $3', (I) => I.vending(), { r: 1.1 }); return K; },
  cooler(K) { K.shade(0, 0.18, 0.34, 0.34); K.box(0, 0, 0.18, 0.34, 0.95, 0.34, WHITE, 0.03); K.cyl(0, 0.97, 0.18, 0.13, 0.34, st('#8fd0ea', 'plain', 0.08), 0.13, 14); K.cyl(0, 0.94, 0.18, 0.05, 0.05, WHITE, 0.08, 10); K.box(0, 0.68, 0.36, 0.2, 0.14, 0.02, BLACK); K.box(-0.05, 0.76, 0.38, 0.03, 0.04, 0.03, '#3a86ff'); K.box(0.05, 0.76, 0.38, 0.03, 0.04, 0.03, '#e63946'); K.col(0, 0.18, 0.36, 0.36, 1.3); K.use(0, 0.8, 'beber agua', (I) => { I.heal(3); I.sfx('splash'); I.say(null, I.pick(TXT.cooler)); }, { r: 0.9 }); return K; },
  desk(K, o = {}) { const w = o.w || 1.4, d = 0.7, c = o.st || wood(o.c || '#b98a58'), h = 0.74; K.shade(0, d / 2, w, d, 0.5); K.box(0, h - 0.035, d / 2, w, 0.035, d, c, 0.008); if (o.metal) K.at(0, 0, 0, 0, () => F.legs(K, w, d, h - 0.03, 0.045, STEEL)); else for (const s of [-1, 1]) K.box(s * (w / 2 - 0.03), 0, d / 2, 0.04, h - 0.03, d - 0.06, c); K.box(w / 2 - 0.26, 0.08, d / 2, 0.4, 0.58, d - 0.1, st(shadeHex(c.c, 0.92), c.t, c.r), 0.006); for (let i = 0; i < 3; i++) { K.box(w / 2 - 0.26, 0.11 + i * 0.185, d - 0.045, 0.37, 0.17, 0.014, st(shadeHex(c.c, 1.1), c.t, c.r)); K.box(w / 2 - 0.26, 0.2 + i * 0.185, d - 0.032, 0.1, 0.012, 0.014, CHROME); }
    if (o.pc !== 0) { const X = o.pcx ?? -0.1; K.box(X, h, 0.2, 0.24, 0.015, 0.18, BLACK); K.box(X, h, 0.17, 0.05, 0.16, 0.03, BLACK); K.box(X, h + 0.1, 0.2, 0.56, 0.36, 0.035, BLACK, 0.008); K.pic(o.scr || K.rng.pick(['x_pc1', 'x_pc2', 'x_solit']), X, h + 0.28, 0.219, 0.52, 0.32, { e: 1.1, r: 0.2 }); K.box(X, h, 0.46, 0.42, 0.018, 0.14, st('#2c2f36', 'dots', 0.6)); K.box(X + 0.3, h, 0.46, 0.055, 0.022, 0.09, BLACK, 0.01); K.use(X, 1.35, 'mirar el ordenador', (I) => I.say(null, I.pick(o.lines || TXT.pc)), { r: 1.05 }); }
    K.at(-w * 0.34, h, 0.42, 0, () => { for (let i = 0; i < 4; i++) K.at(0, i * 0.006, 0, (K.rng() - 0.5) * 0.5, () => K.box(0, 0, 0, 0.2, 0.004, 0.28, '#fbf9f2')); }); K.at(w * 0.33, h, 0.3, 0.5, () => F.item(K, K.rng.pick(['mug', 'mug', 'can', 'plate']))); K.at(w * 0.4, h, 0.14, 0, () => { K.cyl(0, 0, 0, 0.035, 0.1, BLACK, 0.035, 8, 2); for (let i = 0; i < 4; i++) K.rod([0, 0.05, 0], [Math.cos(i * 1.6) * 0.03, 0.17, Math.sin(i * 1.6) * 0.03], 0.005, ['#e63946', '#3a86ff', '#ffd23f', '#222'][i], 4); }); K.col(0, d / 2, w, d, h); if (o.chair !== 0) K.at(0.0, 0, d + 0.3, Math.PI + (K.rng() - 0.5) * 0.7, () => F.chair(K, { k: 'office', seat: o.seat || '#3d5a80' })); return K; },
  cabinet(K, n = 1, c = '#8f9aa3') { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.5; K.box(x, 0, 0.3, 0.48, 1.32, 0.6, st(c, 'brushed', 0.5), 0.01); for (let j = 0; j < 4; j++) { K.box(x, 0.05 + j * 0.31, 0.604, 0.44, 0.29, 0.014, st(shadeHex(c, 1.1), 'brushed', 0.5), 0.004); K.box(x, 0.23 + j * 0.31, 0.62, 0.14, 0.02, 0.02, CHROME); K.box(x, 0.28 + j * 0.31, 0.614, 0.08, 0.035, 0.004, '#fff'); } } K.shade(0, 0.3, n * 0.5, 0.6); K.col(0, 0.3, n * 0.5, 0.6, 1.32); K.use(0, 1.0, 'registrar el archivador', (I, u) => I.search(u, 'office'), { r: 0.95, loot: 1 }); return K; },
  bench(K, w = 1.8, c = '#3d7f8a', o = {}) { K.shade(0, 0.3, w, 0.55, 0.55); const n = Math.round(w / 0.58); for (const s of [-1, 1]) { K.box(s * (w / 2 - 0.2), 0, 0.3, 0.05, 0.38, 0.5, CHROME); } K.box(0, 0.34, 0.28, w, 0.05, 0.08, CHROME); for (let i = 0; i < n; i++) { const x = -w / 2 + w / n * (i + 0.5); K.box(x, 0.38, 0.32, w / n - 0.04, 0.07, 0.48, st(c, o.t || 'leather', 0.45), 0.03); K.at(x, 0.5, 0.09, 0, () => K.box(0, 0, 0, w / n - 0.04, 0.42, 0.07, st(c, o.t || 'leather', 0.45), 0.03), -0.12); } K.col(0, 0.3, w, 0.56, 0.8); if (o.use !== 0) K.use(0, 0.6, 'sentarte a esperar', (I) => I.sit(I.pick(TXT.wait)), { r: 1.35, pri: -1 }); return K; },
  crate(K, s = 0.7, o = {}) { K.shade(0, 0, s, s, 0.6); K.box(0, 0, 0, s, s * (o.h || 1), s, st(o.c || '#c49a62', 'crate', 0.85, { s: 1.25 / s }), 0.012); if (o.col !== 0) K.col(0, 0, s, s, s * (o.h || 1), 0, { walk: true }); return K; },
  carton(K, w = 0.5, h = 0.36, d = 0.4, l = null) { K.shade(0, 0, w, d, 0.5); K.box(0, 0, 0, w, h, d, st('#b98a5a', 'card', 0.9), 0.008); K.box(0, h, 0, 0.06, 0.003, d, '#d8b98a'); if (l) K.pic(l, 0, h * 0.5, d / 2 + 0.006, w * 0.8, h * 0.75, { r: 0.9 }); return K; },
  pallet(K, o = {}) { K.shade(0, 0, 1.2, 1.0, 0.6); for (let i = 0; i < 5; i++) K.box(-0.48 + i * 0.24, 0.1, 0, 0.16, 0.025, 1, st('#b08a5a', 'wood', 0.9)); for (const z of [-0.42, 0, 0.42]) K.box(0, 0, z, 1.2, 0.1, 0.1, st('#a07a4a', 'wood', 0.9)); if (o.load) { for (let j = 0; j < (o.load || 3); j++) for (const a of [-0.29, 0.29]) for (const b of [-0.24, 0.24]) if (j < o.load - 1 || K.rng.chance(0.7)) K.at(a, 0.125 + j * 0.4, b, (K.rng() - 0.5) * 0.1, () => { K.box(0, 0, 0, 0.55, 0.39, 0.45, st('#b98a5a', 'card', 0.9), 0.008); K.pic(K.rng.pick(['l_caja', 'l_caja2']), 0, 0.2, 0.232, 0.36, 0.27, { r: 0.9 }); K.at(0, 0, 0, Math.PI, () => K.pic('l_caja', 0, 0.2, 0.232, 0.36, 0.27, { r: 0.9 })); }); } K.col(0, 0, 1.2, 1, 0.13 + (o.load || 0) * 0.4, 0, { plan: o.load > 2 }); return K; },
  drum(K, c = '#2f6fb0') { K.shade(0, 0, 0.5, 0.5, 0.55); K.cyl(0, 0, 0, 0.29, 0.88, st(c, 'brushed', 0.45), 0.29, 18); for (const y of [0.28, 0.58]) K.cyl(0, y, 0, 0.3, 0.025, st(shadeHex(c, 0.8), 'brushed', 0.45), 0.3, 18, 0); K.at(0, 0, 0.292, 0, () => K.pic('l_oil', 0, 0.44, 0.004, 0.24, 0.24)); K.col(0, 0, 0.56, 0.56, 0.9); return K; },
  tyres(K, n = 4) { K.shade(0, 0, 0.6, 0.6, 0.6); for (let i = 0; i < n; i++) { const x = (K.rng() - 0.5) * 0.05; K.lathe(x, i * 0.21, 0, [[0.2, 0.02], [0.31, 0], [0.33, 0.05], [0.33, 0.16], [0.31, 0.21], [0.2, 0.19]], st('#1d1e21', 'carpet', 0.9), 18); K.ring(x, i * 0.21 + 0.17, 0, 0.21, 0.1, '#0c0c0e', 14); } K.col(0, 0, 0.64, 0.64, n * 0.21); return K; },
  toolwall(K, w = 2.4, h = 1.1, y = 1.15) { K.box(0, y, 0.02, w, h, 0.03, st('#d9b27a', 'pegs', 0.85)); F.goods(K, 'r_tools', 0, y + 0.58, 0.02, w - 0.15, 0.46, 0.06, 1); F.goods(K, 'r_tools', 0, y + 0.06, 0.02, w - 0.15, 0.46, 0.06, 1); return K; },
  workbench(K, w = 2.2) { K.shade(0, 0.35, w, 0.7, 0.6); K.box(0, 0.84, 0.35, w, 0.07, 0.72, st('#b98a58', 'wood', 0.8), 0.01); F.legs(K, w, 0.7, 0.84, 0.09, st('#8a6238', 'wood', 0.85)); K.box(0, 0.25, 0.35, w - 0.1, 0.04, 0.6, st('#8a6238', 'wood', 0.85)); K.at(-w * 0.32, 0.91, 0.5, 0, () => { K.box(0, 0, 0, 0.16, 0.1, 0.2, lac('#2f6fb0'), 0.01); K.box(0, 0.1, 0.03, 0.18, 0.08, 0.06, STEEL); K.rod([-0.12, 0.05, 0.12], [0.12, 0.05, 0.12], 0.01, CHROME); }); K.at(0.1, 0.91, 0.4, 0.4, () => { K.box(0, 0, 0, 0.44, 0.2, 0.22, lac('#d62839'), 0.02); K.rod([-0.12, 0.24, 0], [0.12, 0.24, 0], 0.012, BLACK); }); K.at(w * 0.33, 0.91, 0.36, 0, () => F.item(K, 'can')); F.goods(K, 'r_cans', 0, 0.29, 0.1, w - 0.3, 0.28, 0.4, 2); K.col(0, 0.36, w, 0.74, 0.92); return K; },
  arcade(K, s = 'x_arc1', c = '#7a2dff', c2h = '#ff3d8b', label = null) {
    K.shade(0, 0.38, 0.68, 0.74, 0.6); const S = st(c, 'plain', 0.35); K.box(0, 0, 0.36, 0.66, 0.92, 0.66, S, 0.01); for (const q of [-1, 1]) { K.box(q * 0.335, 0, 0.36, 0.03, 1.86, 0.66, st(c2h, 'plain', 0.35), 0.01); } K.box(0, 0.9, 0.18, 0.64, 0.96, 0.32, S); K.at(0, 0.92, 0.62, 0, () => { K.box(0, 0, -0.06, 0.64, 0.05, 0.3, BLACK, 0.01); K.rod([-0.16, 0.05, -0.05], [-0.16, 0.13, -0.05], 0.008, CHROME); K.ball(-0.16, 0.15, -0.05, 0.025, st('#ff3030', 'plain', 0.2), 1, 8); for (let i = 0; i < 4; i++) K.cyl(0.02 + (i % 2) * 0.08, 0.05, -0.1 + (i >> 1) * 0.07, 0.022, 0.014, st(['#ffd23f', '#2de2e6', '#ff3d8b', '#b7ff5a'][i], 'plain', 0.3, { e: 0.7 }), 0.02, 10); }, 0.16);
    K.at(0, 1.02, 0.5, 0, () => { K.pic(s, 0, 0.26, 0.012, 0.56, 0.47, { e: 2.2, r: 0.1 }); K.box(0, -0.02, 0, 0.62, 0.54, 0.02, BLACK); K.glowWall(0, 0.26, 0.016, 0.5, '#9fb0ff', 0.12); }, -0.2); K.box(0, 1.6, 0.4, 0.64, 0.24, 0.34, BLACK); K.pic(s, 0, 1.72, 0.574, 0.6, 0.2, { e: 2 }); K.glow(0, 0.02, 1.0, 0.8, c2h, 0.3); K.col(0, 0.37, 0.7, 0.72, 1.86, 0, { plan: 1 }); K.use(0, 1.15, label || 'jugar · $1', (I, u) => I.arcade(u, s), { r: 0.95 }); return K;
  },
  jukebox(K) { K.shade(0, 0.3, 0.8, 0.6, 0.6); K.box(0, 0, 0.3, 0.84, 1.1, 0.56, st('#7a2318', 'wood', 0.25), 0.03); K.at(0, 1.1, 0.3, 0, () => K.cyl(0, 0, 0, 0.42, 0.56, st('#7a2318', 'wood', 0.25), 0.42, 20), Math.PI / 2, 0); K.at(0, 1.08, 0.59, 0, () => { for (const [R, c] of [[0.38, '#ff3d8b'], [0.32, '#ffb347'], [0.26, '#2de2e6']]) for (let i = 0; i < 12; i++) { const a = Math.PI * i / 12, b = Math.PI * (i + 1) / 12; K.rod([Math.cos(a) * R, Math.sin(a) * R, 0], [Math.cos(b) * R, Math.sin(b) * R, 0], 0.018, st(c, 'plain', 1, { e: 2.4 }), 5); } for (const [q, c] of [[0.38, '#ff3d8b'], [0.32, '#ffb347']]) for (const s of [-1, 1]) K.rod([s * q, -0.9, 0], [s * q, 0, 0], 0.018, st(c, 'plain', 1, { e: 2.4 }), 5); }); K.box(0, 0.75, 0.585, 0.46, 0.3, 0.02, st('#ffe9b8', 'plain', 1, { e: 0.9 })); F.goods(K, 'r_vinyl', 0, 0.78, 0.5, 0.44, 0.22, 0.1, 1); K.box(0, 0.15, 0.585, 0.5, 0.42, 0.02, st('#d8b25a', 'pegs', 0.4)); K.glowWall(0, 1.1, 0.013, 1.3, '#ff7a5c', 0.35); K.glow(0, 0.02, 0.9, 1.1, '#ff6a8a', 0.4); K.col(0, 0.3, 0.86, 0.6, 1.5); K.use(0, 1.05, 'poner un disco · $1', (I) => I.jukebox()); return K; },
  billiard(K) { const w = 2.3, d = 1.3; K.shade(0, 0, w, d, 0.65); for (const a of [-1, 1]) for (const b of [-1, 1]) K.cyl(a * (w / 2 - 0.16), 0, b * (d / 2 - 0.16), 0.055, 0.62, wood('#54281a'), 0.09, 10); K.box(0, 0.6, 0, w, 0.18, d, wood('#6b2f1c', 0.3), 0.03); K.box(0, 0.785, 0, w - 0.18, 0.012, d - 0.18, st('#1f8a5a', 'carpet', 0.98)); for (const s of [-1, 1]) { K.box(0, 0.78, s * (d / 2 - 0.05), w, 0.05, 0.1, wood('#7a3a22', 0.3), 0.02); K.box(s * (w / 2 - 0.05), 0.78, 0, 0.1, 0.05, d, wood('#7a3a22', 0.3), 0.02); } for (const a of [-1, 0, 1]) for (const b of [-1, 1]) K.cyl(a * (w / 2 - 0.11), 0.795, b * (d / 2 - 0.11), 0.05, 0.004, '#0a0a0a', 0.05, 12, 1); const cs = ['#ffd23f', '#1d4fa8', '#d62839', '#6a2f8a', '#ff8a1f', '#1a7a3f', '#111111', '#f4f4f4', '#8a1c1c']; for (let i = 0; i < 9; i++) K.ball(-0.7 + K.rng() * 1.4, 0.826, -0.4 + K.rng() * 0.8, 0.029, st(cs[i], 'plain', 0.08), 1, 9); K.rod([-0.5, 0.86, 0.2], [0.75, 0.88, 0.75], 0.009, wood('#d9b27a'), 6, 0.014); K.col(0, 0, w, d, 0.85); K.use(0, d / 2 + 0.5, 'tirar una bola', (I) => { I.sfx('empty'); I.say(null, I.pick(TXT.pool)); }, { r: 1.2 }); return K; },
  piano(K) { K.shade(0, 0.32, 1.5, 0.62); K.box(0, 0, 0.24, 1.5, 1.22, 0.42, st('#1c1416', 'plain', 0.1), 0.02); K.box(0, 0.66, 0.5, 1.5, 0.1, 0.3, st('#1c1416', 'plain', 0.1), 0.015); K.flat('l_piano', 0, 0.767, 0.54, 1.34, 0.16); K.box(0, 1.22, 0.24, 1.56, 0.03, 0.48, st('#1c1416', 'plain', 0.1), 0.01); for (const s of [-1, 1]) K.box(s * 0.68, 0, 0.58, 0.08, 0.66, 0.08, BLACK); K.box(0, 0.98, 0.47, 0.4, 0.28, 0.01, '#fbf7ea'); K.at(0, 0, 1.0, 0, () => { K.box(0, 0.42, 0, 0.7, 0.07, 0.32, st('#7a1f2a', 'leather', 0.4), 0.03); K.at(0, 0, -0.16, 0, () => F.legs(K, 0.7, 0.32, 0.42, 0.045, BLACK)); K.col(0, 0, 0.7, 0.32, 0.5); }); K.col(0, 0.34, 1.5, 0.68, 1.2); K.use(1.0, 0.95, 'tocar el piano', (I) => I.piano(), { r: 1.0 }); return K; },
  guitar(K, c = '#d62839') { K.box(0, 0.02, 0.03, 0.26, 0.2, 0.045, lac(c), 0.022); K.box(0, 0.17, 0.03, 0.2, 0.17, 0.045, lac(c), 0.022); K.box(0, 0.12, 0.057, 0.1, 0.14, 0.006, '#f4efe2'); K.box(0, 0.32, 0.045, 0.05, 0.5, 0.022, wood('#8a5a34')); K.box(0, 0.8, 0.045, 0.075, 0.14, 0.018, lac(c)); return K; },
  drums(K) { K.shade(0, 0, 1.4, 1.1, 0.5); const c = st('#d62839', 'brushed', 0.2, { m: 0.4 }); K.at(0, 0.28, 0.25, 0, () => { K.cyl(0, -0.2, 0, 0.28, 0.4, c, 0.28, 20, 0); K.cyl(0, 0.19, 0, 0.275, 0.01, '#f4efe2', 0.275, 20, 1); }, Math.PI / 2); for (const [x, y, z, r, h] of [[-0.25, 0.62, 0.15, 0.17, 0.2], [0.25, 0.62, 0.15, 0.18, 0.22], [0.6, 0.35, -0.15, 0.22, 0.32], [-0.55, 0.5, -0.15, 0.18, 0.14]]) { K.cyl(x, y, z, r, h, c, r, 16); K.cyl(x, y + h, z, r * 0.96, 0.006, '#f7f3e8', r * 0.96, 16); for (let i = 0; i < 3; i++) K.rod([x, y, z], [x + Math.cos(i * 2.1) * 0.14, 0, z + Math.sin(i * 2.1) * 0.14], 0.008, CHROME, 4); } for (const [x, z] of [[-0.62, 0.35], [0.66, 0.35]]) { K.rod([x, 0, z], [x, 1.12, z], 0.01, CHROME); K.cyl(x, 1.12, z, 0.24, 0.02, GOLD, 0.03, 18); } K.col(0, 0, 1.4, 0.9, 0.9); return K; },
  amp(K) { K.shade(0, 0.18, 0.6, 0.34); K.box(0, 0, 0.18, 0.62, 0.62, 0.34, st('#1a1a1c', 'leather', 0.7), 0.02); K.box(0, 0.05, 0.355, 0.54, 0.4, 0.01, st('#5a4a3a', 'fabric', 0.9)); K.box(0, 0.48, 0.355, 0.54, 0.08, 0.01, GOLD); K.col(0, 0.18, 0.62, 0.36, 0.62); return K; },
  surfboard(K, c = '#2de2e6', c2h = '#ff3d8b') { K.at(0, 0, 0.12, 0, () => { K.ball(0, 1.05, 0.04, 0.27, st(c, 'plain', 0.15), 3.85, 14, 0.13); K.box(0, 0.2, 0.085, 0.03, 1.7, 0.012, c2h); }, -0.08); return K; },
  bike(K, c = '#e63946') { const T0 = st('#1d1e21', 'plain', 0.8), M = lac(c); for (const z of [-0.5, 0.5]) { for (let i = 0; i < 18; i++) { const a = i * TAU / 18, b = (i + 1) * TAU / 18; K.rod([0, 0.33 + Math.sin(a) * 0.32, z + Math.cos(a) * 0.32], [0, 0.33 + Math.sin(b) * 0.32, z + Math.cos(b) * 0.32], 0.017, T0, 5); if (i % 2) K.rod([0, 0.33, z], [0, 0.33 + Math.sin(a) * 0.31, z + Math.cos(a) * 0.31], 0.002, CHROME, 3); } } const P = { a: [0, 0.33, -0.5], b: [0, 0.3, -0.04], c: [0, 0.8, -0.2], d: [0, 0.82, 0.34], e: [0, 0.33, 0.5] }; for (const [p, q] of ['ab', 'bc', 'ca', 'bd', 'cd', 'de']) K.rod(P[p], P[q], 0.016, M, 6); K.box(0, 0.86, -0.22, 0.13, 0.05, 0.26, BLACK, 0.02); K.rod([0, 0.82, 0.34], [0, 0.98, 0.3], 0.012, CHROME); K.rod([-0.26, 1.0, 0.28], [0.26, 1.0, 0.28], 0.012, CHROME); K.box(0, 0.8, 0.52, 0.34, 0.22, 0.24, st('#b98a58', 'knit', 0.9), 0.02); K.shade(0, 0, 0.3, 1.5, 0.35); K.col(0, 0, 0.4, 1.5, 0.9); return K; },
  cat(K, c = '#e08a3a') { // sleeping cat whose side rises and falls
    K.part(0, 0, 0, 0, (Q) => { const f = st(c, 'carpet', 0.95), d = st(shadeHex(c, 0.75), 'carpet', 0.95); Q.ball(0, 0.085, 0, 0.17, f, 0.55, 12, 0.8); Q.ball(0.12, 0.09, 0.09, 0.075, f, 0.85, 10); for (const [a, b] of [[0.095, 0.11], [0.155, 0.075]]) Q.cyl(a, 0.13, b, 0.024, 0.045, d, 0.002, 5); for (let i = 0; i < 8; i++) { const a = 2.4 + i * 0.3, b = a + 0.3; Q.rod([Math.cos(a) * 0.17, 0.035, Math.sin(a) * 0.15], [Math.cos(b) * 0.17, 0.035, Math.sin(b) * 0.15], 0.022, i & 1 ? d : f, 6); } }, (m, t) => { m.scale.y = 1 + Math.sin(t * 1.6) * 0.045; }); return K; },
  aquarium(K, w = 1.1, y = 0.75) { K.shade(0, 0.22, w, 0.42); K.box(0, 0, 0.22, w, y, 0.42, wood('#3b2618'), 0.01); K.box(0, y, 0.22, w, 0.05, 0.42, BLACK); K.box(0, y + 0.55, 0.22, w, 0.06, 0.42, BLACK, 0.01); K.box(0, y + 0.05, 0.03, w - 0.02, 0.5, 0.02, st('#1b7fb0', 'plain', 1, { e: 1.0 })); K.box(0, y + 0.05, 0.22, w - 0.04, 0.05, 0.38, st('#e9d3a0', 'carpet', 1, { e: 0.5 })); for (let i = 0; i < 6; i++) { const x = (K.rng() - 0.5) * (w - 0.2); for (let j = 0; j < 4; j++) K.rod([x + j * 0.02 - 0.03, y + 0.08, 0.16], [x + j * 0.03 - 0.05, y + 0.24 + K.rng() * 0.22, 0.16], 0.007, st('#3fa757', 'plain', 1, { e: 0.6 }), 4, 0.002); } K.at(0.2, y + 0.1, 0.2, 0.4, () => { K.box(0, 0, 0, 0.16, 0.12, 0.1, st('#c98a6a', 'brick', 1, { e: 0.3, s: 4 })); K.cyl(0, 0.12, 0, 0.05, 0.08, st('#e63946', 'plain', 1, { e: 0.4 }), 0.004, 8); });
    for (let i = 0; i < 4; i++) { const ph = i * 1.7, sp = 0.35 + i * 0.09, yy = y + 0.2 + i * 0.08; K.part(0, yy, 0.24, 0, (Q) => { const c = st(['#ff8a1f', '#ffd23f', '#ff3d8b', '#f4f4ff'][i], 'plain', 0.4, { e: 0.9 }); Q.ball(0, 0, 0, 0.045, c, 0.62, 9, 0.36); Q.quad([-0.035, 0, 0], [-0.085, -0.035, 0], [-0.085, 0.035, 0], [-0.035, 0, 0], c); Q.quad([-0.035, 0, 0], [-0.085, 0.035, 0], [-0.085, -0.035, 0], [-0.035, 0, 0], c); }, (m, t) => { const a = t * sp + ph, k = Math.sin(a) * (w / 2 - 0.14); const h = m.userData.ry; m.position.x = m.userData.x0 + Math.cos(h) * k; m.position.z = m.userData.z0 - Math.sin(h) * k; m.rotation.y = h + (Math.cos(a) > 0 ? 0 : Math.PI) + Math.sin(t * 7 + ph) * 0.15; }); const m = K.parts[K.parts.length - 1]; m.userData.x0 = m.position.x; m.userData.z0 = m.position.z; }
    K.pane(0, y + 0.3, 0.43, w, 0.5, '#9fe0f0', 0.1); K.glow(0, 0.02, 0.9, 0.9, '#4db8e8', 0.3); K.glowWall(0, y + 0.4, 0.014, 1.1, '#3fa9d8', 0.25); K.col(0, 0.22, w, 0.44, y + 0.6); K.use(0, 0.95, 'mirar los peces', (I) => I.say(null, I.pick(TXT.fish))); return K; },
  bar(K, w = 3.6, o = {}) { // bar counter: customers on +z, shelves on the wall behind come apart
    const c = wood(o.c || '#5a2f1c', 0.3), h = 1.1; K.shade(0, 0, w, 0.6, 0.6); K.box(0, 0.1, 0, w, h - 0.14, 0.5, c, 0.01); K.box(0, 0, 0.02, w, 0.1, 0.44, BLACK); K.box(0, h - 0.04, 0.04, w + 0.08, 0.06, 0.68, st(o.top || '#3a1c10', 'wood', 0.12), 0.02); const n = Math.round(w / 0.6); for (let i = 0; i < n; i++) K.box(-w / 2 + w / n * (i + 0.5), 0.2, 0.256, w / n - 0.08, 0.72, 0.02, st(shadeHex(c.c, 1.2), 'wood', 0.3), 0.01); K.rod([-w / 2, 0.2, 0.36], [w / 2, 0.2, 0.36], 0.022, GOLD); for (let i = 0; i <= 4; i++) K.rod([-w / 2 + w * i / 4, 0.2, 0.26], [-w / 2 + w * i / 4, 0.2, 0.36], 0.012, GOLD, 5);
    K.at(o.taps ?? 0.5, h + 0.02, -0.02, 0, () => { K.box(0, 0, 0, 0.36, 0.05, 0.18, STEEL); K.cyl(0, 0.05, 0, 0.035, 0.3, GOLD, 0.03, 10); K.box(0, 0.32, 0, 0.32, 0.06, 0.07, GOLD, 0.02); for (let i = 0; i < 3; i++) { K.rod([-0.11 + i * 0.11, 0.33, 0], [-0.11 + i * 0.11, 0.27, 0.07], 0.01, GOLD); K.box(-0.11 + i * 0.11, 0.37, 0, 0.03, 0.14, 0.03, lac(['#0f3b57', '#d62839', '#ff8a1f'][i]), 0.008); } K.pic('l_faro', 0, 0.2, 0.045, 0.12, 0.12); });
    for (const x of [-w * 0.36, -w * 0.1, w * 0.36]) K.at(x, h + 0.02, 0.18, K.rng() * 6, () => F.item(K, K.rng.pick(['glass', 'plate', 'glass', 'ashtray']))); if (o.till !== 0) K.at(-w * 0.27, h + 0.02, -0.12, 0, () => F.till(K)); if (o.stools !== 0) for (let i = 0; i < Math.floor(w / 0.75); i++) K.at(-w / 2 + 0.45 + i * 0.75, 0, 0.78, 0, () => F.stool(K, o.sc || '#a8322a', 0.8)); K.col(0, 0.03, w + 0.06, 0.66, h); return K;
  },
  backbar(K, w = 3.6, o = {}) { const c = wood(o.c || '#5a2f1c', 0.35); K.shadeWall(0, 1.3, w, 2.2, 0.4); K.box(0, 0, 0.24, w, 0.92, 0.46, c, 0.01); K.box(0, 0.92, 0.25, w + 0.04, 0.04, 0.5, st('#2b1a12', 'wood', 0.2), 0.01); K.box(0, 0.98, 0.02, w - 0.1, 1.2, 0.02, st('#8fa8b4', 'plain', 0.05, { m: 0.9 })); for (let i = 0; i < 3; i++) { const y = 0.96 + i * 0.42; if (i) { K.box(0, y - 0.025, 0.14, w - 0.06, 0.025, 0.24, c); } K.box(0, y, 0.05, w - 0.12, 0.012, 0.02, st(o.neon || '#ff9a4a', 'plain', 1, { e: 3 })); F.goods(K, 'r_liquor', 0, y, 0.03, w - 0.16, 0.34, 0.2, 2); } K.wash(0, 0.96, 0.032, w, 1.3, o.neon || '#ff9a4a', 0.28); K.box(0, 2.2, 0.16, w + 0.06, 0.1, 0.34, c, 0.02); for (const s of [-1, 1]) K.box(s * (w / 2 - 0.03), 0.92, 0.14, 0.06, 1.3, 0.28, c); K.col(0, 0.25, w, 0.5, 2.3, 0, { plan: 1 }); return K; },
  bottle(K, x, y, z, c = '#2f7d4a') { return K.lathe(x, y, z, [[0.035, 0], [0.037, 0.17], [0.013, 0.23], [0.013, 0.3]], st(c, 'plain', 0.1), 9); },
  neon(K, name, x, y, z, w, col = '#ff5fae', k = 0.5) { const wp = K.P(x, 0, 0); K.hung.push([wp[0], w, wp[2]]); K.box(x, y - w / PICS[name].a / 2 - 0.01, z + 0.012, w + 0.02, w / PICS[name].a + 0.02, 0.02, BLACK); K.pic(name, x, y, z + 0.026, w, null, { e: 2.2 }); K.glowWall(x, y, z + 0.012, w * 1.1, col, k, 0.8); return K; },
  sign(K, name, y, w, e = 0.7, z = 0.04) { const wp = K.P(0, 0, 0); if (y < 2.6) K.hung.push([wp[0], w, wp[2]]); const h = w / PICS[name].a; K.box(0, y - h / 2 - 0.03, z / 2, w + 0.06, h + 0.06, z, BLACK, 0.01); K.pic(name, 0, y, z + 0.006, w, h, { e }); return K; },
  clock(K, y = 2.2, r = 0.18) { K.pic('n_reloj', 0, y, 0.03, r * 2, r * 2); K.part(0, y, 0.036, 0, (Q) => { Q.box(0, 0, 0, 0.012, r * 0.72, 0.003, BLACK); }, (m, t) => { m.rotation.z = -(HOUR.v % 1) * TAU; }); K.part(0, y, 0.04, 0, (Q) => { Q.box(0, 0, 0, 0.016, r * 0.48, 0.003, BLACK); }, (m) => { m.rotation.z = -(HOUR.v % 12) / 12 * TAU; }); return K; },
  // metal or wooden lift: fixture on a wall, front towards +z
  lift(K, o = {}) {
    const w = 1.3, h = 2.25, c = o.gold ? GOLD : STEEL; K.box(-w / 2 - 0.08, 0, 0.05, 0.16, h + 0.16, 0.14, c, 0.01); K.box(w / 2 + 0.08, 0, 0.05, 0.16, h + 0.16, 0.14, c, 0.01); K.box(0, h, 0.05, w, 0.16, 0.14, c, 0.01); K.box(0, 0, 0.0, w, h, 0.03, '#0e0f12'); for (const s of [-1, 1]) { K.box(s * w / 4, 0, 0.03, w / 2 - 0.008, h, 0.03, st(o.gold ? '#c79a45' : '#b4bcc4', 'brushed', 0.3, { m: 0.9 })); K.box(s * 0.07, 0.95, 0.052, 0.012, 0.5, 0.012, BLACK); }
    K.box(0, h + 0.2, 0.05, 0.5, 0.15, 0.06, BLACK, 0.01); K.box(0, h + 0.235, 0.083, 0.1, 0.08, 0.004, st('#ffb347', 'plain', 1, { e: 2.4 })); K.box(w / 2 + 0.36, 0.95, 0.02, 0.13, 0.34, 0.03, c, 0.01); K.pic('s_lift', w / 2 + 0.36, 1.12, 0.038, 0.1, 0.28); K.glow(0, 0.02, 0.8, 0.9, '#ffe2b8', 0.2);
    const p = K.P(0, 0, o.out || 1.6); K.arrive = [p[0], p[2], K.yaw]; K.hasLift = true; K.use(0, 0.85, 'llamar al ascensor', (I) => I.liftMenu(), { r: 1.2, pri: 2, lift: 1 }); return K;
  },
  computerDesk(K, o) { return F.desk(K, o); },
};

// ================================================================================================ homes
const HOUR = { v: 12 };
const FLOORS = { parquet: st('#c08a55', 'planks', 0.32), dark: st('#7a4c30', 'planks', 0.3), pale: st('#dcc29a', 'planks', 0.38), herring: st('#b57a48', 'herring', 0.3), terra: st('#c8704a', 'tile', 0.5), hexa: st('#d9e0dc', 'hex', 0.28), check: st('#e6e0d4', 'checker', 0.42), terrazzo: st('#ece2d2', 'terrazzo', 0.22), concrete: st('#9a958c', 'concrete', 0.6), marble: st('#efe9df', 'marble', 0.12), carpet: st('#7a3b46', 'carpet', 1) };
const CEIL = st('#f6f1e6', 'plaster', 0.95), TILES = st('#e4f0ee', 'subway', 0.2);
const PALETTES = [ // wall colour, pattern, accent wall, floor, sofa, kitchen, rug
  { w: '#f0dcc0', t: 'plaster', a: '#c9604a', at: 'fans', f: 'parquet', s: '#2a9d8f', k: '#7fa99b', r: ['persian', '#b5493a'] },
  { w: '#cfe0d6', t: 'plaster', a: '#4f8a80', at: 'leaves', f: 'terra', s: '#e07a4a', k: '#f0e6d2', r: ['rugA', '#d98a4a'] },
  { w: '#f3e3b8', t: 'stripes', a: '#e0a83a', at: 'dots', f: 'herring', s: '#8a4f6d', k: '#e8c468', r: ['persian', '#7a4a6a'] },
  { w: '#e6d3d8', t: 'leaves', a: '#b56a80', at: 'plaster', f: 'pale', s: '#5b6b8a', k: '#d98aa0', r: ['rugB', '#e88aa0'] },
  { w: '#d4dbe8', t: 'plaster', a: '#4a6a94', at: 'stripes', f: 'dark', s: '#d9a441', k: '#5b7d9a', r: ['rugA', '#4a6a94'] },
  { w: '#e9dcc8', t: 'fans', a: '#7a5a48', at: 'slats', f: 'check', s: '#c8553d', k: '#d98a5b', r: ['rugB', '#d9a05a'] },
];
// Who lives there: every home tells one small story. pics: walls, prop(K, spot): the thing you remember, lines: what they say
const STORIES = [
  { id: 'marino', who: { arch: 'elder', female: false, hat: 'cap', hatCol: '#1d3557', shirt: '#f4f4f4' }, name: 'Don Eulogio', pics: ['a_mar', 'p_faro', 'n_map'], loot: 'sea',
    lines: ['Cuarenta años en la mar y me mareo en el ascensor.', '¿Ha llamado usted? No. ¿Ha entrado? Sí. Bueno, siéntese.', 'Ese barco de ahí lo hice con palillos. Y con rabia.'],
    prop(K) { K.shade(0, 0.2, 1.1, 0.4); K.box(0, 0, 0.2, 1.1, 0.8, 0.36, wood('#6b4128'), 0.01); K.at(0, 0.8, 0.2, 0, () => { K.box(0, 0, 0, 0.7, 0.03, 0.2, wood('#3b2618')); K.at(0, 0.1, 0, 0, () => { K.box(0, 0, 0, 0.5, 0.08, 0.12, wood('#8a3b2a'), 0.035); for (const x of [-0.14, 0.04, 0.18]) { K.rod([x, 0.08, 0], [x, 0.5, 0], 0.005, wood('#d9b27a'), 4); K.box(x, 0.18, 0.012, 0.13, 0.13, 0.004, '#fbf6e6'); K.box(x, 0.33, 0.012, 0.1, 0.11, 0.004, '#fbf6e6'); } }); }); K.col(0, 0.2, 1.1, 0.4, 1.1); K.use(0, 0.9, 'admirar el barco', (I) => I.say(null, 'Pone "La Paciencia II". No pregunto por la primera.')); } },
  { id: 'gatos', who: { arch: 'elder', female: true, dress: true, dressCol: '#cdb4db' }, name: 'Doña Puri', pics: ['a_gato', 'p_gato', 'ph2'], loot: 'cat',
    lines: ['Son nueve. Bueno, los que se dejan contar.', 'No se siente ahí: es de Comisario.', '¿Viene por el alquiler o por el atún?'],
    prop(K) { K.shade(0, 0.3, 0.5, 0.5); K.box(0, 0, 0.3, 0.56, 0.05, 0.5, cloth('#d9b27a', 'carpet')); K.cyl(0, 0.05, 0.3, 0.06, 1.3, cloth('#c9a070', 'knit'), 0.06, 10); K.box(0.12, 0.6, 0.3, 0.4, 0.05, 0.4, cloth('#d9b27a', 'carpet'), 0.02); K.box(-0.05, 1.3, 0.3, 0.44, 0.06, 0.42, cloth('#d9b27a', 'carpet'), 0.02); K.at(-0.05, 1.36, 0.3, 0.5, () => F.cat(K, '#3a3340')); K.at(0.14, 0.65, 0.3, 2, () => F.cat(K, '#e8dcc8')); K.at(0.7, 0, 0.5, 1, () => F.cat(K, '#e08a3a')); K.at(0.75, 0, 0.1, 0, () => { K.cyl(0, 0, 0, 0.09, 0.04, lac('#e63946'), 0.1, 12); }); K.col(0, 0.3, 0.5, 0.5, 1.4); K.use(0, 1.0, 'acariciar al gato', (I) => I.say(null, I.pick(['Ronronea. O es el motor del frigorífico.', 'Me ha mirado. Creo que me ha tasado.', 'Este gato debe dinero. Se le nota.']))); } },
  { id: 'croqueta', who: { arch: 'worker', female: false, hat: null, shirt: '#e8c468' }, name: 'Germán', pics: ['a_croqueta', 'n_caso', 'p_film1'], loot: 'note',
    lines: ['Hay una receta. LA receta. Y alguien la tiene.', 'La bechamel habla, si uno sabe escuchar.', 'No toque el corcho. El corcho piensa.'],
    prop(K) { K.shadeWall(0, 1.6, 1.8, 1.05); K.box(0, 1.05, 0.02, 1.86, 1.12, 0.04, wood('#6b4128')); K.pic('n_caso', 0, 1.61, 0.045, 1.8, 1.04); K.box(0, 0, 0.3, 1.5, 0.74, 0.56, wood('#8a5a34'), 0.01); K.shade(0, 0.3, 1.5, 0.56); K.at(-0.4, 0.74, 0.3, 0, () => F.item(K, 'plate')); K.at(0.1, 0.74, 0.3, 0.4, () => F.item(K, 'mags')); F.tableLamp(K, 0.55, 0.74, 0.25, '#ffe2b0', '#e76f51'); K.col(0, 0.3, 1.5, 0.6, 0.8); K.use(0, 1.05, 'estudiar el corcho', (I) => I.say(null, I.pick(['Tres hilos rojos llevan a una freidora. Tiene sentido.', 'Aquí salgo yo. De espaldas. Me queda bien la camisa.', '"El cuñado lo sabe todo". Como siempre.']))); } },
  { id: 'musculos', who: { arch: 'jogger', female: false, shirt: '#111111', sleeve: false }, name: 'Rubén', pics: ['p_vip', 'p_boxeo', 'p_surf', 'p_domino'], loot: 'gym',
    lines: ['Hoy toca pierna. Ayer también. Me lío.', '¿Tú cuánto levantas? Digo de sueldo.', 'Eso no es polvo, es proteína.'],
    prop(K) { K.shade(0, 0.7, 1.5, 1.3); K.box(0, 0, 0.7, 1.8, 0.03, 1.4, st('#2a2c31', 'carpet', 0.9)); K.box(0, 0.4, 0.8, 0.32, 0.08, 1.15, st('#c0161b', 'leather', 0.4), 0.03); for (const z of [0.35, 1.2]) K.box(0, 0, z, 0.3, 0.4, 0.06, BLACK); for (const s of [-1, 1]) { K.box(s * 0.5, 0, 0.3, 0.06, 1.0, 0.06, STEEL); K.box(s * 0.5, 0.9, 0.34, 0.06, 0.04, 0.12, STEEL); K.at(s * 0.72, 0.97, 0.34, 0, () => { K.cyl(0, 0, 0, 0.2, 0.05, BLACK, 0.2, 18); K.cyl(0, 0.05, 0, 0.15, 0.04, lac('#d62839'), 0.15, 16); }, 0, Math.PI / 2); } K.rod([-0.9, 0.97, 0.34], [0.9, 0.97, 0.34], 0.014, CHROME); K.col(0, 0.7, 1.0, 1.3, 1.0); K.use(0, 1.75, 'levantar la barra', (I) => { I.heal(4); I.say(null, I.pick(['Una. Con una basta, que luego se acostumbra uno.', 'Me ha sonado algo. Espero que haya sido la barra.'])); }); } },
  { id: 'musica', who: { arch: 'party', female: true, shirt: '#ff3d8b', dress: false }, name: 'Lola', pics: ['p_banda', 'p_medusa', 'a_abs1'], loot: 'music',
    lines: ['Ensayamos bajito. Lo juro por los vecinos que quedan.', 'Somos un trío, pero no nos hablamos: es muy moderno.', 'Si oyes un golpe, es el estribillo.'],
    prop(K) { K.at(0, 0, 0.8, 0, () => { F.rug(K, 0, 0, 1.9, 1.5, 'persian', '#7a2f3a'); F.drums(K); }); K.at(1.25, 0, 0, 0, () => F.amp(K)); K.at(-1.15, 0, 0.12, 0.3, () => K.at(0, 0, 0, 0, () => F.guitar(K, '#2de2e6'), -0.1)); K.use(0, 1.85, 'probar la batería', (I) => { I.drum(); I.say(null, I.pick(['El ritmo es una sugerencia.', 'Vecino del tercero: de nada.'])); }); } },
  { id: 'ninos', who: { arch: 'casual', female: true }, name: 'Carmen', pics: ['ph1', 'a_flam', 'ph3'], loot: 'toy',
    lines: ['Cuidado con las piezas del suelo. Son la alarma.', 'Si ve a un niño disfrazado de pulpo, es mío.', '¿Es usted el payaso? Llega tres años tarde.'],
    prop(K) { F.rug(K, 0, 0.8, 1.9, 1.4, 'rugB', '#5fb0c9'); const cs = C_POP; for (let i = 0; i < 16; i++) K.at((K.rng() - 0.5) * 1.6, 0.014, 0.3 + K.rng() * 1.1, K.rng() * 6, () => K.box(0, 0, 0, 0.09, 0.09, 0.09, lac(cs[i % 10]), 0.01)); for (let i = 0; i < 5; i++) K.box(0.5, 0.014 + i * 0.12, 0.6, 0.12, 0.12, 0.12, lac(cs[(i * 3) % 10]), 0.012); K.at(-0.5, 0.014, 0.8, 0.8, () => { K.box(0, 0.05, 0, 0.16, 0.1, 0.36, lac('#e63946'), 0.03); K.box(0, 0.13, -0.03, 0.13, 0.07, 0.16, lac('#8fd3ea'), 0.02); for (const a of [-1, 1]) for (const b of [-0.11, 0.11]) K.ball(a * 0.08, 0.04, b, 0.04, BLACK, 1, 8, 1); }); F.goods(K, 'r_plush', 0, 0, 0.02, 1.7, 0.4, 0.3, 2); K.at(-0.95, 0, 0.35, 0.4, () => { K.box(0, 0, 0, 0.5, 0.34, 0.36, st('#ffd23f', 'plain', 0.4), 0.02); K.pic('a_flam', 0, 0.17, 0.182, 0.4, 0.24); }); K.col(0, 0.12, 1.8, 0.3, 0.55); K.use(0, 1.3, 'pisar una pieza', (I) => { I.hurt(1); I.say(null, I.pick(['¡AY! Peor que un disparo. Y sé de lo que hablo.', 'He visto el mar. He visto a mi abuela. He visto la luz.'])); }); } },
  { id: 'inventor', who: { arch: 'worker', female: true, hat: null, glasses: true, longSleeve: true, shirt: '#8ecae6' }, name: 'Remedios', pics: ['n_pizarra', 'a_abs2', 'n_radio'], loot: 'tool',
    lines: ['Es una tostadora que canta. Todavía desafina.', 'El humo es normal. El verde es normal. Los dos a la vez, corra.', 'Patentes: cero. Bomberos: siete.'],
    prop(K) { F.workbench(K, 1.8); K.at(0, 1.12, 0, 0, () => F.toolwall(K, 1.7, 0.9, 0.1)); K.at(-0.35, 0.91, 0.36, 0, () => { K.box(0, 0, 0, 0.3, 0.2, 0.22, CHROME, 0.03); K.rod([0, 0.2, 0], [0.05, 0.5, 0], 0.01, GOLD); K.ball(0.05, 0.52, 0, 0.04, st('#5dff9b', 'plain', 1, { e: 2.4 }), 1, 8); for (let i = 0; i < 3; i++) K.rod([0.14, 0.05 + i * 0.05, 0.05], [0.4, 0.02, 0.1 + i * 0.05], 0.006, ['#e63946', '#3a86ff', '#ffd23f'][i], 4); }); K.use(0, 1.1, 'pulsar el botón rojo', (I) => { I.sfx('glass'); I.say(null, I.pick(['Ha hecho "ping". Me voy antes del "pong".', 'La tostadora ha cantado. Era un bolero.'])); }); } },
  { id: 'viajera', who: { arch: 'tourist', female: true, hat: 'sunhat' }, name: 'Amparo', pics: ['p_vuelo', 'p_sol', 'n_map'], loot: 'travel',
    lines: ['He estado en 31 países. En 30 me perdí.', 'La maleta la deshago en enero. Del año que sea.', 'Si va a Villa Nieve, llévese a otro.'],
    prop(K) { K.shadeWall(0, 1.75, 1.5, 0.8); K.pic('n_map', 0, 1.7, 0.02, 1.0, 1.0); K.at(-0.35, 0, 0.32, 0.2, () => { K.shade(0, 0, 0.7, 0.4); K.box(0, 0, 0, 0.72, 0.24, 0.46, st('#a5603a', 'leather', 0.5), 0.03); K.box(0.02, 0.24, 0, 0.62, 0.2, 0.4, st('#3a6a7a', 'leather', 0.5), 0.03); K.box(-0.03, 0.44, 0.02, 0.5, 0.17, 0.34, st('#d9b27a', 'leather', 0.5), 0.03); for (const y of [0.1, 0.32, 0.51]) K.box(0, y, 0.22, 0.12, 0.04, 0.03, GOLD); }); K.at(0.5, 0, 0.25, 0, () => F.plant(K, { k: 'palm', s: 0.9 })); K.col(-0.35, 0.32, 0.75, 0.5, 0.65); K.use(0, 1.0, 'mirar el mapa', (I) => I.say(null, I.pick(['Hay una chincheta en cada sitio. En nuestra calle hay dos.', 'Ha marcado "nunca más" en media Europa.']))); } },
];

// Helper that places things mirrored left-right when m = -1
class Plan {
  constructor(K, m) { this.K = K; this.m = m; }
  s(side) { return this.m < 0 ? { L: 'R', R: 'L' }[side] || side : side; }
  at(x, z, ry, fn, y = 0) { return this.K.at(x * this.m, y, z, ry * this.m, fn); }
  wall(side, along, fn, y = 0, off = 0) { return this.K.wall(this.s(side), side === 'F' || side === 'B' ? along * this.m : along, y, fn, off); }
  win(list) { return list.map((q) => ({ ...q, side: this.s(q.side), at: q.side === 'F' || q.side === 'B' ? q.at * this.m : q.at })); }
  ext(a, b) { return this.m < 0 ? { x0: -b, x1: -a } : { x0: a, x1: b }; }
  part(ax, az, bx, bz, R, open, ...r) { // openings are measured from the first point
    return this.K.partition(ax * this.m, az, bx * this.m, bz, R, open, ...r);
  }
}
const pickStory = (K) => K.rng.pick(STORIES);
function resident(K, S, x, z, h, o = {}) { if (o.p !== undefined && !K.rng.chance(o.p)) return; const { arch, ...look } = S.who; K.ped(x, z, h, { arch, look, name: S.name, lines: S.lines, idle: 'stand', role: 'resident', ...o }); }
function hang(K, P, side, along, name, w, y = 1.62) { P.wall(side, along, () => F.picture(K, name, y, w)); }

function houseA(K, ctx) { // living room in front, kitchen behind, bedroom and bathroom on one side
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), p = r.pick(PALETTES), S = pickStory(K), wl = st(p.w, p.t, 0.95), view = r.pick(['garden', 'street']);
  const R = { ...P.ext(-4.9, 5.2), d: 10.2, h: 3, floor: FLOORS[p.f], wall: wl, ceil: CEIL, dado: r.chance(0.4) ? { ...st(shadeHex(p.w, 0.9), 'slats', 0.7), h: 0.95 } : null, door: { c: r.pick(['#8a3f2a', '#2a6f6a', '#6b4128', '#3d5a80']) }, trim: '#f6efe2' };
  R['wall' + P.s('L')] = st(p.a, p.at, 0.95);
  R.win = P.win([{ side: 'F', at: 2.7, w: 1.9, h: 1.35, y: 0.9, view: 'street', curtain: p.s, curtainT: 'stripes' }, { side: 'F', at: -2.9, w: 1.2, h: 1.3, y: 0.95, view: 'street', curtain: '#f4efe2' }, { side: 'B', at: 2.4, w: 1.7, h: 1.1, y: 1.12, view, blind: true }, { side: 'B', at: -2.4, w: 1.5, h: 1.25, y: 0.95, view, curtain: p.s, curtainT: 'leaves' }]);
  K.shell(R);
  // sleeping side: x < -1.1, z > 3.6, with a bathroom carved out of it
  P.part(-4.9, 3.7, -1.1, 3.7, R, []); P.part(-1.1, 3.7, -1.1, 10.2, R, [{ a: 1.2, w: 1.1, h: 2.2 }, { a: 4.0, w: 1.0, h: 2.2 }]); P.part(-4.9, 6.35, -1.1, 6.35, R, [], 0.14, null);
  // the bedroom keeps the garden window; the bathroom is the inner one
  F.rug(K, 2.9 * m, 2.6, 2.6, 1.9, ...p.r);
  P.at(1.55, 2.6, Math.PI / 2, () => F.sofa(K, { c: p.s })); P.wall('L', 2.6, () => F.tv(K)); P.at(3.0, 2.6, Math.PI / 2, () => F.coffee(K, { round: r.chance(0.5) })); P.at(3.0, 0.75, 0, () => F.armchair(K, { c: shadeHex(p.s, 1.2) }));
  P.wall('L', 4.6, () => F.shelf(K, { w: 1.1, gap: 0.3 })); P.wall('L', 0.55, () => F.plant(K, { s: 1.1 }), 0, 0.4); P.at(0.85, 4.15, 0, () => F.floorLamp(K, { lamp: 4 }));
  // corner by the door: coats, shoes, the story of the house
  P.wall('F', -1.15, () => { K.box(0, 1.6, 0.02, 0.7, 0.08, 0.03, wood('#6b4128')); for (const q of [-0.25, 0, 0.25]) { K.rod([q, 1.62, 0.03], [q, 1.66, 0.12], 0.01, GOLD); } K.box(-0.24, 0.95, 0.09, 0.3, 0.68, 0.1, cloth(r.pick(SOFAS)), 0.05); K.box(0.22, 1.1, 0.09, 0.26, 0.54, 0.09, cloth('#d9b27a', 'knit'), 0.04); F.goods(K, 'r_shoes', 0, 0, 0.05, 0.8, 0.16, 0.2, 2); });
  P.wall('R', 2.0, () => S.prop(K));
  if (S.id !== 'croqueta') { hang(K, P, 'R', 3.2, S.pics[2], 0.5); }
  P.at(-2.9, 3.62, Math.PI, () => { F.picture(K, S.pics[0], 1.65, 0.95); }); P.at(-4.3, 3.35, 0, () => F.plant(K, {}));
  // kitchen and table
  P.wall('B', 2.75, () => F.kitchen(K, { c: p.k, u: ['door', 'drawers', 'sink', 'hob', 'door', 'drawers'].slice(0, 6), upper: 0, sh: 1.06, splash: r.pick(['#f4f4ef', '#cfe6e0', '#f2d9b8']), hood: 0 })); P.wall('L', 9.35, () => F.fridge(K)); P.at(2.4, 6.5, 0, () => F.dining(K, { n: 4, round: r.chance(0.4), seat: p.s, cloth: r.chance(0.5) ? shadeHex(p.a, 1.15) : null, set: r.chance(0.5) }));
  F.pendant(K, 2.4 * m, 6.5, { k: r.pick(['cone', 'drum', 'paper']), c: shadeHex(p.a, 1.1), lamp: 8, y: 1.95 }); F.fan(K, 2.6 * m, 2.6); K.lamp(2.6 * m, 2.35, 2.6, '#ffd6a0', 7, 9);
  P.wall('L', 7.0, () => { F.dresser(K, { c: '#a2683c', what: S.loot }); F.picture(K, S.pics[1], 1.65, 0.6); });
  // bedroom
  P.at(-3.05, 10.2, Math.PI, () => F.bed(K, { c: shadeHex(p.s, 1.1), label: 'echar la siesta', sides: [-m], hh: 0.9 })); P.at(-4.5, 10.2, Math.PI, () => F.night(K, { lamp: 0 })); P.wall('R', 7.6, () => F.wardrobe(K, { w: 1.6 })); F.rug(K, -2.6 * m, 7.3, 1.6, 0.9, 'rugA', shadeHex(p.a, 1.1)); P.at(-1.17, 9.3, -Math.PI / 2, () => F.picture(K, 'ph1', 1.6, 0.35)); F.pendant(K, -2.7 * m, 8.1, { k: 'paper', lamp: 6, dist: 7 });
  // bathroom
  K.S(st('#e2ebe8', 'tile', 0.2)); K.quad([Math.min(-4.9 * m, -1.17 * m), 0.008, 6.28], [Math.max(-4.9 * m, -1.17 * m), 0.008, 6.28], [Math.max(-4.9 * m, -1.17 * m), 0.008, 3.77], [Math.min(-4.9 * m, -1.17 * m), 0.008, 3.77], null);
  P.wall('R', 5.3, () => F.tub(K)); P.at(-2.75, 3.77, 0, () => F.toilet(K)); P.at(-2.6, 6.28, Math.PI, () => F.basin(K)); K.ball(-2.9 * m, 2.93, 5.0, 0.12, st('#ffeccc', 'plain', 1, { e: 1.8 }), 0.5, 12); K.glow(-2.9 * m, 2.99, 5, 1.2, '#ffd9a0', 0.4);
  P.at(-3.9, 3.78, 0, () => { K.rod([-0.3, 1.2, 0.05], [0.3, 1.2, 0.05], 0.012, CHROME); K.box(0, 0.7, 0.06, 0.45, 0.52, 0.03, cloth(p.a, 'stripes'), 0.012); });
  resident(K, S, 1.0 * m, 7.8, Math.PI * 0.8, { p: 0.6, idle: r.pick(['look', 'stand', 'phone']), route: [[1.0 * m, 7.8, 2.5, 'phone'], [3.3 * m, 8.9, 0, 'cook', 14], [-0.4 * m, 5.2, 3.0, 'look'], [0.9 * m, 1.3, 1.2 * m, 'look']] });
  return K.finish({ light: { sky: '#fff0dc', ground: '#8a6a50', intensity: 1.0 }, day: 0.6 });
}
function houseB(K, ctx) { // wide open plan with a bedroom behind an arch
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), p = r.pick(PALETTES), S = pickStory(K);
  const R = { ...P.ext(-6.4, 5.2), d: 7.6, h: 3.05, floor: FLOORS[p.f], wall: st(p.w, p.t, 0.95), wallB: st(p.a, p.at, 0.95), ceil: r.chance(0.5) ? st('#e9d6b6', 'slats', 0.8) : CEIL, door: { c: r.pick(['#8a3f2a', '#2a6f6a', '#c98532', '#3d5a80']) } };
  R.win = P.win([{ side: 'F', at: 2.6, w: 2.0, h: 1.4, y: 0.85, view: 'street', curtain: shadeHex(p.a, 1.1), curtainT: 'dots' }, { side: 'B', at: 0.2, w: 1.7, h: 2.1, y: 0.06, view: 'garden', curtain: '#f4efe2', long: true, ny: 1 }, { side: 'R', at: 3.4, w: 1.5, h: 1.2, y: 1.0, view: 'garden', curtain: p.s }, { side: 'F', at: -2.0, w: 1.0, h: 1.2, y: 1.0, view: 'street', blind: 0.5 }]);
  K.shell(R); P.part(-3.1, 0, -3.1, 7.6, R, [{ a: 2.3, w: 1.6, h: 2.35 }]); P.part(-6.4, 5.0, -3.1, 5.0, R, [{ a: 1.95, w: 1.05, h: 2.2 }]);
  // living: sofa with its back to the kitchen
  F.rug(K, 3.1 * m, 2.5, 2.7, 1.9, ...p.r); P.at(3.1, 3.95, Math.PI, () => F.sofa(K, { c: p.s, w: 2.3 })); P.at(3.1, 2.35, 0, () => F.coffee(K, {}));
  P.wall('L', 1.6, () => F.tv(K, { w: 1.2, unit: 1.5 })); P.at(1.55, 2.2, Math.PI / 2, () => F.armchair(K, { c: p.a })); P.at(4.75, 3.2, 0, () => F.plant(K, { s: 1.1 }));
  P.at(2.35, 4.45, 0, () => { K.shade(0, 0, 1.3, 0.35); K.box(0, 0, 0, 1.3, 0.7, 0.34, wood('#8a5a34'), 0.01); K.at(-0.3, 0.7, 0, 0, () => F.vase(K, p.a)); K.at(0.3, 0.7, 0, 0.3, () => F.trinket(K)); K.col(0, 0, 1.3, 0.34, 0.72); });
  P.wall('B', 3.3, () => F.kitchen(K, { c: p.k, u: ['door', 'hob', 'drawers', 'sink', 'door'] })); P.wall('B', 1.35, () => F.fridge(K)); P.at(-1.4, 5.7, Math.PI / 2, () => F.dining(K, { n: 4, seat: p.s, cloth: r.chance(0.5) ? '#e9b8a0' : null, set: 1 }));
  F.pendant(K, -1.4 * m, 5.7, { k: r.pick(['globe', 'cone', 'paper']), c: p.s, y: 1.95, lamp: 7 }); F.fan(K, 3.0 * m, 2.4); K.lamp(3.0 * m, 2.4, 2.4, '#ffd6a0', 8, 9);
  P.at(-3.03, 4.6, Math.PI / 2, () => F.shelf(K, { w: 1.1, gap: 0.35 })); P.wall('F', 1.05, () => { F.picture(K, S.pics[1], 1.6, 0.42); });
  P.at(-3.03, 0.75, Math.PI / 2, () => F.picture(K, S.pics[2], 1.6, 0.6)); P.at(-2.4, 0.5, 0, () => F.plant(K, {}));
  // bedroom and study corner
  P.wall('R', 1.35, () => F.bed(K, { c: shadeHex(p.a, 1.15), label: 'echar la siesta', w: 1.5, sides: [-m] })); P.wall('F', -5.9, () => F.night(K, { lamp: 5 }), 0, 0); P.at(-3.17, 4.15, -Math.PI / 2, () => F.dresser(K, { what: S.loot })); F.rug(K, -4.2 * m, 2.6, 1.1, 1.8, 'rugB', p.a);
  P.at(-5.1, 4.93, Math.PI, () => F.picture(K, S.pics[0], 1.65, 0.9)); P.at(-5.6, 4.6, 0, () => F.plant(K, { k: 'snake' }));
  // bathroom
  K.S(st('#d8e6e2', 'hex', 0.2)); K.quad([Math.min(-6.4 * m, -3.17 * m), 0.008, 7.6], [Math.max(-6.4 * m, -3.17 * m), 0.008, 7.6], [Math.max(-6.4 * m, -3.17 * m), 0.008, 5.07], [Math.min(-6.4 * m, -3.17 * m), 0.008, 5.07], null);
  P.wall('B', -5.75, () => F.shower(K)); P.wall('B', -4.85, () => F.toilet(K)); P.wall('B', -3.8, () => F.basin(K)); K.glow(-4.7 * m, 3.04, 6.3, 1.2, '#ffe2b8', 0.45);
  P.wall('L', 5.3, () => S.prop(K));
  resident(K, S, -0.2 * m, 4.3, 0.6, { p: 0.6, idle: r.pick(['chat', 'look', 'phone']), route: [[-0.2 * m, 4.3, 0.6, 'phone'], [3.9 * m, 6.3, 0, 'cook', 14], [0.2 * m, 6.7, 0, 'look', 10], [-2.0 * m, 2.3, -1.5 * m, 'look']] });
  return K.finish({ light: { sky: '#fff0dc', ground: '#8a6a50', intensity: 1.0 }, day: 0.65 });
}

// A flat behind the landing: z 0..2 is the corridor with the lift, the home starts at z = 2.1
function flatHome(K, ctx) {
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), p = r.pick(PALETTES), S = pickStory(K);
  const R = { ...P.ext(-4.6, 4.8), d: 9.4, z0: -1.3, h: 2.95, floor: FLOORS[p.f], wall: st(p.w, p.t, 0.95), wallF: st('#d9cdb8', 'plaster', 0.9), ceil: CEIL, door: null };
  R['wall' + P.s('L')] = st(p.a, p.at, 0.95);
  R.win = P.win([{ side: 'B', at: 2.2, w: 2.6, h: 2.05, y: 0.1, view: 'city', curtain: p.s, long: true, ny: 1 }, { side: 'B', at: -2.9, w: 1.4, h: 1.25, y: 0.95, view: 'city', curtain: '#f4efe2' }, { side: 'L', at: 7.6, w: 1.4, h: 1.3, y: 0.95, view: 'city', blind: 0.35 }]);
  K.shell(R); const RC = { ...R, wall: R.wall, skirt: R.skirt };
  P.part(-4.6, 2.1, 4.8, 2.1, RC, [{ a: 5.0, w: 1.15, h: 2.2 }], 0.16, m > 0 ? st('#d9cdb8', 'plaster', 0.9) : null);
  // landing
  K.at(0, 0, -1.3, 0, () => F.lift(K)); K.S(st('#cfc4ae', 'terrazzo', 0.42)); K.quad([-4.8, 0.008, 2.02], [4.8, 0.008, 2.02], [4.8, 0.008, -1.3], [-4.8, 0.008, -1.3], null); for (const x of [-3.2, 3.4]) P.at(x, 2.02, Math.PI, () => { K.box(0, 0, 0.02, 0.96, 2.1, 0.05, wood('#6b4128', 0.4)); K.ball(0.38, 1.0, 0.07, 0.03, GOLD, 1, 8); K.flat('l_mat2', 0, 0.02, 0.5, 0.8, 0.48); }); P.at(-1.5, -0.9, 0, () => F.plant(K, { k: 'fern' })); P.at(1.75, 2.02, Math.PI, () => F.picture(K, 'a_mar', 1.7, 0.7)); P.wall('F', -3.2, () => { F.picture(K, 'n_cork', 1.7, 1.0, '#6b4128'); }); P.wall('F', 3.2, () => { K.at(0, 0, 0.35, Math.PI / 2, () => F.bike(K, K.rng.pick(C_POP))); }); K.lamp(0, 2.6, 0.4, '#ffdcae', 7, 7); K.glow(0, 2.94, 0.4, 1.4, '#ffe2b8', 0.4); K.ball(0, 2.92, 0.4, 0.13, st('#ffeccc', 'plain', 1, { e: 1.8 }), 0.4, 12);
  // living room by the big window
  F.rug(K, 2.7 * m, 6.3, 2.4, 1.9, ...p.r); P.at(1.25, 6.3, Math.PI / 2, () => F.sofa(K, { c: p.s, w: 2.0 })); P.at(2.75, 6.3, Math.PI / 2, () => F.coffee(K, { round: 1 })); P.wall('L', 5.6, () => F.tv(K, { w: 1.2, unit: 1.4 })); P.at(4.35, 8.9, 0, () => F.plant(K, { k: 'palm', s: 1.15 })); P.at(0.85, 8.6, 0, () => F.floorLamp(K, { lamp: 0 }));
  // kitchen on the partition wall
  P.at(2.95, 2.18, 0, () => F.kitchen(K, { c: p.k, u: ['door', 'sink', 'drawers', 'hob'] })); P.at(1.35, 2.18, 0, () => F.fridge(K)); P.at(2.6, 4.35, 0, () => { K.shade(0, 0, 1.5, 0.6); K.box(0, 0, 0, 1.4, 0.9, 0.36, st(shadeHex(p.k, 0.9), 'slats', 0.6), 0.01); K.box(0, 0.9, 0.08, 1.6, 0.05, 0.62, st('#e6ded0', 'terrazzo', 0.2), 0.012); K.at(0.3, 0.95, 0, 0, () => F.item(K, 'bowl')); K.at(-0.4, 0.95, 0.1, 1, () => F.item(K, 'mug')); K.col(0, 0.05, 1.5, 0.55, 0.95); for (const x of [-0.4, 0.4]) K.at(x, 0, 0.62, 0, () => F.stool(K, p.s, 0.68)); });
  F.pendant(K, 2.6 * m, 4.35, { k: 'cone', c: p.s, y: 1.95, lamp: 7 }); K.lamp(2.4 * m, 2.5, 7.0, '#ffd6a0', 8, 9); F.pendant(K, 2.6 * m, 6.6, { k: 'paper', lamp: 0, floor: 0 });
  // sleeping side
  P.part(-1.1, 5.3, -1.1, 9.4, R, [{ a: 1.0, w: 1.3, h: 2.25 }]); P.at(-2.9, 9.4, Math.PI, () => F.bed(K, { c: shadeHex(p.a, 1.15), label: 'echar la siesta', sides: [-m] })); P.at(-4.2, 9.4, Math.PI, () => F.night(K, { lamp: 5 })); P.wall('R', 6.6, () => F.wardrobe(K, { w: 1.5 })); P.at(-1.17, 8.3, -Math.PI / 2, () => F.picture(K, S.pics[1], 1.6, 0.5));
  P.wall('R', 3.6, () => S.prop(K)); P.at(-0.9, 2.18, 0, () => { K.box(0, 1.55, 0.02, 0.5, 0.06, 0.03, wood('#6b4128')); K.box(0, 0.9, 0.08, 0.32, 0.66, 0.1, cloth(p.a), 0.05); }); P.wall('L', 3.9, () => F.picture(K, S.pics[0], 1.65, 0.8)); P.at(-1.03, 6.9, Math.PI / 2, () => F.picture(K, S.pics[2], 1.6, 0.42));
  P.at(-1.9, 4.7, 0, () => F.dresser(K, { what: S.loot, w: 0.9, c: '#a2683c' }));
  resident(K, S, 0.3 * m, 4.9, 2.4, { p: 0.55, idle: r.pick(['look', 'chat', 'phone']), route: [[0.3 * m, 4.9, 2.4, 'phone'], [3.8 * m, 3.35, 3.1, 'cook', 14], [0.2 * m, 7.6, 0, 'look']] });
  return K.finish({ light: { sky: '#fff0dc', ground: '#80624c', intensity: 1.0 }, day: 0.7 });
}

function mailboxes(K, n = 5, rows = 3, c = '#c9a24a') { K.shadeWall(0, 1.35, n * 0.3, rows * 0.24); K.box(0, 1.35 - rows * 0.13, 0.08, n * 0.3 + 0.06, rows * 0.26, 0.16, wood('#4a2a1a'), 0.01); for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.3, y = 1.36 - rows * 0.13 + j * 0.25; K.box(x, y, 0.165, 0.27, 0.22, 0.02, st(c, 'brushed', 0.35, { m: 0.8 }), 0.005); K.box(x, y + 0.15, 0.178, 0.18, 0.016, 0.004, BLACK); K.box(x, y + 0.05, 0.178, 0.1, 0.045, 0.004, '#fff'); if (K.rng.chance(0.25)) K.at(x, y + 0.14, 0.2, 0, () => K.box(0, 0, 0, 0.16, 0.004, 0.1, '#fdf8ea'), 0.4); } K.use(0, 0.8, 'cotillear el correo', (I) => I.say(null, I.pick(TXT.mail))); }
function flatLobby(K, ctx) {
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), c = r.pick(['#dfe9e2', '#f0dcc8', '#e3dcea', '#f3e6bf']), ac = r.pick(['#4f8a80', '#b5583f', '#5b5f8a', '#c9973a']);
  const R = { ...P.ext(-3.4, 3.8), d: 7.4, h: 3.2, floor: r.pick([FLOORS.check, FLOORS.hexa, FLOORS.terrazzo]), wall: st(c, 'plaster', 0.9), ceil: CEIL, dado: { ...st(ac, 'subway', 0.18), h: 1.3, cap: shadeHex(ac, 0.7) }, door: { kind: 'double', c: ac, frame: '#5a3a24' }, doorW: 1.6 };
  K.shell(R); P.wall('B', 1.6, () => F.lift(K, { gold: r.chance(0.5) }));
  // stairs that go up (decor)
  P.at(-2.3, 7.4, Math.PI, () => { for (let i = 0; i < 9; i++) K.box(0, 0, 0.12 + (8 - i) * 0.29, 1.7, 0.18 * (i + 1), 0.3, st('#efe6d6', 'marble', 0.25)); K.rod([-0.86 * m, 0.95, 2.7], [-0.86 * m, 2.5, 0.2], 0.03, wood('#6b4128', 0.3), 8); for (let i = 0; i < 9; i++) K.rod([-0.86 * m, 0.18 * (i + 1), 0.12 + (8 - i) * 0.29], [-0.86 * m, 0.18 * (i + 1) + 0.8, 0.12 + (8 - i) * 0.29], 0.01, BLACK, 5); K.col(0, 1.35, 1.75, 2.75, 2.2); K.use(0, 3.2, 'subir por la escalera', (I) => I.say(null, I.pick(TXT.stairs))); });
  P.wall('L', 5.0, () => mailboxes(K)); P.wall('L', 6.7, () => F.plant(K, { k: 'monstera', s: 1.2 }), 0, 0.4); P.wall('R', 2.7, () => { K.at(0, 0, 0, 0, () => { F.picture(K, 'n_cork', 1.7, 1.25, '#6b4128'); }); K.use(0, 0.8, 'leer el tablón', (I) => I.say(null, I.pick(TXT.cork))); });
  P.wall('L', 2.2, () => { K.at(0, 0, 1.15, 0, () => { K.shade(0, 0, 1.5, 0.5); K.box(0, 0, 0, 1.5, 1.02, 0.45, wood('#7a4a2c'), 0.012); K.box(0, 1.02, 0.03, 1.6, 0.05, 0.56, wood('#5a321c', 0.25), 0.015); K.at(0.45, 1.07, 0, 0, () => F.vase(K, '#e9c46a')); K.at(-0.4, 1.07, 0.05, 0.3, () => F.item(K, 'mags')); K.col(0, 0, 1.55, 0.5, 1.05); }); K.ped(0, 0.55, 0, { arch: 'elder', look: { female: true, shirt: '#8ecae6', dress: true, dressCol: '#a8b5a2' }, name: 'Encarna, la portera', lines: TXT.portera, idle: 'look', role: 'clerk', talkR: 2.2 }); F.picture(K, 'p_gato', 1.75, 0.4); });
  P.wall('F', -2.4, () => K.at(0, 0, 0.35, Math.PI / 2, () => F.bike(K, r.pick(C_POP)))); F.pendant(K, 0.2, 2.4, { k: 'globe', lamp: 9 }); F.pendant(K, 0.6 * m, 5.4, { k: 'globe', lamp: 8 }); F.rug(K, 0, 2.6, 1.3, 3.2, 'rugA', shadeHex(ac, 0.9));
  P.wall('R', 0.75, () => F.sign(K, 's_neonsol', 2.45, 0.6, 1.5)); return K.finish({ light: { sky: '#fff0dc', ground: '#7a6654', intensity: 0.95 }, day: 0.3 });
}

// ---- Telmo's own place
const DECOR = { pecera: 'Pecera con inquilinos', surf: 'Tabla Ola Alta', disco: 'Tocadiscos Electro Ola', planta: 'Palmera de salón', neon: 'Neón de medio sol', arcade: 'Recreativa "Rebozado Final"', cuadro: 'Bodegón con croquetas', gato: 'Un gato (venía con el atún)', guitarra: 'Guitarra turquesa' };
function safehouse(K, ctx) {
  const own = ctx.I.data.decor, has = (k) => own.includes(k);
  const R = { x0: -3.6, x1: 5.6, d: 9, h: 3.05, floor: FLOORS.parquet, wall: st('#e8d2b0', 'plaster', 0.95), wallL: st('#b0705a', 'brick', 0.9), wallB: st('#3f7f7a', 'plaster', 0.95), ceil: st('#efe4d0', 'slats', 0.85), door: { c: '#2a6f6a' }, trim: '#f6efe2',
    win: [{ side: 'B', at: 1.0, w: 2.2, h: 2.2, y: 0.08, view: 'sea', curtain: '#f2b880', long: true, ny: 1, sun: 0.8 }, { side: 'F', at: 3.4, w: 1.9, h: 1.3, y: 0.95, view: 'street', blind: 0.4 }, { side: 'L', at: 7.6, w: 1.2, h: 1.3, y: 1.0, view: 'city', curtain: '#f2b880' }] };
  K.shell(R);
  K.partition(-3.6, 6.2, -0.9, 6.2, R, []); K.partition(-0.9, 6.2, -0.9, 9, R, [{ a: 1.1, w: 1.05, h: 2.2 }]);
  // living
  F.rug(K, 3.5, 2.6, 2.6, 2.0, 'persian', '#a8432f'); K.at(1.75, 0, 2.6, Math.PI / 2, () => F.sofa(K, { c: '#2a7f86', t: 'leather', w: 2.2, line: 'Veinte meses soñando con un sofá que no se incline con las olas.' })); K.at(3.4, 0, 2.6, Math.PI / 2, () => F.coffee(K, { stuff: 4 })); K.wall('L', 2.6, 0, () => F.tv(K, { w: 1.45, unit: 1.9 })); K.at(3.5, 0, 0.55, 0.15, () => F.armchair(K, { c: '#d9a441' }));
  K.wall('L', 4.55, 0, () => F.shelf(K, { w: 1.0, rows: ['r_books', 'r_vinyl', 'r_books'], gap: 0.35 })); F.fan(K, 3.0, 2.7); K.lamp(3.1, 2.3, 2.7, '#ffcf94', 9, 9);
  K.wall('F', 1.55, 0, () => { F.picture(K, 'p_sol', 1.65, 0.62); }); K.wall('L', 1.1, 0, () => F.picture(K, 'p_film2', 1.75, 0.5)); K.wall('F', -1.2, 0, () => { K.box(0, 1.62, 0.02, 0.7, 0.07, 0.03, wood('#6b4128')); K.box(-0.18, 0.98, 0.09, 0.32, 0.66, 0.1, st('#7a4a2c', 'leather', 0.5), 0.05); K.rod([0.2, 1.6, 0.03], [0.2, 1.5, 0.06], 0.006, GOLD); K.at(0.2, 1.42, 0.05, 0, () => F.item(K, 'keys')); K.box(0.2, 0, 0.2, 0.3, 0.1, 0.24, lac('#f4efe2'), 0.03); });
  // kitchen along the right wall
  K.wall('R', 3.6, 0, () => F.kitchen(K, { c: '#e0b04a', u: ['door', 'hob', 'drawers', 'sink', 'door'], splash: '#d9ece6' })); K.wall('R', 1.55, 0, () => F.fridge(K, { c: '#e07a5f', own: 1 })); K.at(-0.8, 0, 4.0, 0, () => F.dining(K, { n: 2, round: 1, c: '#b98a58', seat: '#2a7f86' })); F.pendant(K, -0.8, 4.0, { c: '#2a7f86', y: 1.95, lamp: 7 }); K.wall('F', -2.6, 0, () => F.picture(K, 'ph3', 1.6, 0.36));
  // bed by the brick wall
  K.at(4.45, 0, 9, Math.PI, () => F.bed(K, { c: '#d98a4a', t: 'stripes', own: 1, label: 'dormir y guardar', sides: [1], messy: 1, f: '#6b4128' })); K.at(3.35, 0, 9, Math.PI, () => F.night(K, { lamp: 6, b: '#e76f51' })); K.wall('L', 5.95, 0, () => F.wardrobe(K, { w: 1.4, own: 1, c: '#8a5a34' })); F.rug(K, 2.9, 7.2, 1.0, 1.7, 'rugA', '#3f7f7a');
  K.at(2.5, 0, 8.55, 2.7, () => { K.shade(0, 0, 0.6, 0.35); K.box(0, 0, 0, 0.62, 0.2, 0.42, st('#7a3f2a', 'leather', 0.5), 0.03); K.at(0, 0.2, -0.2, 0, () => K.box(0, 0, 0, 0.62, 0.4, 0.05, st('#7a3f2a', 'leather', 0.5), 0.02), -0.25); K.box(0.05, 0.16, 0.02, 0.46, 0.08, 0.3, cloth('#c22a22', 'leaves'), 0.03); K.col(0, 0, 0.6, 0.45, 0.5); K.use(0, 0.55, 'mirar la maleta', (I) => I.say(null, 'Dos jerséis que huelen a merluza y la carta que no abrí. Ya si eso, mañana.'), { r: 0.8 }); });
  // bathroom
  K.S(st('#cfe0dc', 'hex', 0.2)); K.quad([-3.6, 0.008, 9], [-0.97, 0.008, 9], [-0.97, 0.008, 6.27], [-3.6, 0.008, 6.27], null); K.wall('R', 8.35, 0, () => F.shower(K)); K.wall('B', -1.75, 0, () => F.toilet(K)); K.at(-2.3, 0, 6.27, 0, () => F.basin(K)); K.glow(-2.2, 3.04, 7.6, 1.2, '#ffe2b8', 0.5); K.ball(-2.2, 3.0, 7.6, 0.13, st('#ffeccc', 'plain', 1, { e: 1.8 }), 0.4, 12);
  // wall of memories, and a corkboard with the next steps
  K.at(-2.3, 0, 6.13, Math.PI, () => { K.at(0.35, 0, 0, 0, () => { F.picture(K, 'n_map', 1.65, 0.9, '#6b4128'); K.use(0, 0.85, 'mirar el mapa', (I) => I.say(null, 'Puerto Palmera. La mitad me busca y la otra mitad me debe dinero.')); }); });
  K.wall('R', 5.65, 0, () => F.plant(K, { k: 'cactus', s: 0.8 }), 0.3);
  // things bought in the shops of the city
  if (has('planta')) K.at(5.1, 0, 0.5, 0, () => F.plant(K, { k: 'palm', s: 1.25 })); else K.at(5.15, 0, 0.45, 0, () => F.plant(K, { k: 'fern', s: 0.8 }));
  if (has('surf')) K.at(-0.15, 0, 8.98, Math.PI, () => F.surfboard(K)); if (has('neon')) K.wall('L', 2.6, 0, () => F.neon(K, 's_neonsol', 0, 2.3, 0, 1.0, '#ff7a4a', 0.6));
  if (has('pecera')) K.at(1.68, 0, 2.6, -Math.PI / 2, () => F.aquarium(K, 1.2)); if (has('cuadro')) K.wall('R', 5.35, 0, () => F.picture(K, 'a_croqueta', 1.75, 0.8, '#d8a840'));
  if (has('gato')) K.at(2.25, 0.46, 3.3, 0.7, () => { F.cat(K); K.use(0, 0.1, 'saludar a Comisario', (I) => I.say(null, I.pick(['Vive aquí gratis. Como todos los comisarios.', 'Paga el alquiler en desprecio.'])), { r: 1.0 }); });
  if (has('guitarra')) K.wall('L', 5.15, 0, () => K.at(0, 0.02, 0.02, 0, () => F.guitar(K, '#2de2e6'))); if (has('arcade')) K.wall('F', -3.05, 0, () => F.arcade(K, 'x_arc3', '#ff8a1f', '#7a1a8a', 'jugar'));
  if (has('disco')) K.at(1.35, 0, 8.6, Math.PI, () => { K.box(0, 0, 0, 0.6, 0.5, 0.42, wood('#6b4128'), 0.01); F.goods(K, 'r_vinyl', 0, 0.06, 0.08, 0.52, 0.32, 0.12, 1); K.box(0, 0.5, 0, 0.5, 0.1, 0.38, lac('#e63946'), 0.015); K.cyl(-0.05, 0.6, 0, 0.15, 0.012, BLACK, 0.15, 20); K.part(-0.05, 0.613, 0, 0, (Q) => { Q.cyl(0, 0, 0, 0.055, 0.003, lac('#ffd23f'), 0.055, 14); Q.box(0.03, 0.003, 0, 0.03, 0.002, 0.01, '#222'); }, (o, t) => { o.rotation.y = t * 3.4; }); K.rod([0.18, 0.64, -0.12], [0.04, 0.625, 0.06], 0.006, CHROME, 5); K.col(0, 0, 0.6, 0.44, 0.75); K.use(0, 0.75, 'poner un disco', (I) => I.jukebox(0)); });
  return K.finish({ light: { sky: '#ffeed6', ground: '#8a6248', intensity: 0.95 }, day: 0.7, spots: { save: [1.1, 6.4, 0], bed: [3.0, 7.9, 0] } });
}

// ================================================================================================ villas, hotels, offices, warehouses
function villa(K, ctx) {
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), ac = r.pick(['#2f6f73', '#8a4a3a', '#4a4f7a']), R = { ...P.ext(-7, 7), d: 13, h: 3.9, floor: st('#e6d3b4', 'marble', 0.14), wall: st('#ead9bd', 'plaster', 0.85), wallF: st('#d9c3a0', 'fans', 0.8), wallB: st(ac, 'fans', 0.8), ceil: CEIL, door: { kind: 'wood', c: '#2b1d15' }, doorW: 1.2, doorH: 2.3 };
  R.win = P.win([{ side: 'B', at: 2.6, w: 6.2, h: 2.9, y: 0.06, view: 'garden', nx: 4, ny: 1, curtain: '#f4ead8', long: true, cw: 0.6, sun: 0.8, frame: '#2b2f36' }, { side: 'R', at: 9.6, w: 2.2, h: 2.2, y: 0.6, view: 'sea', curtain: ac, long: true }, { side: 'F', at: 4.2, w: 1.4, h: 2.2, y: 0.7, view: 'garden' }, { side: 'F', at: -4.2, w: 1.4, h: 2.2, y: 0.7, view: 'garden' }]);
  K.shell(R); P.part(-2.2, 7.2, -2.2, 13, R, [{ a: 2.6, w: 1.8, h: 2.6 }], 0.2); P.part(-7, 7.2, -2.2, 7.2, R, [], 0.2);
  const sofa = r.pick(['#e9e0d0', '#c9b49a', '#d8c2c8']);
  F.rug(K, 2.6 * m, 8.6, 4.4, 3.2, 'persian', r.pick(['#8a3f4a', '#3f5a7a'])); P.at(0.5, 8.6, Math.PI / 2, () => F.sofa(K, { c: sofa, w: 3.0 })); P.at(2.7, 6.45, 0, () => F.sofa(K, { c: sofa, w: 2.4 })); P.at(2.75, 8.95, 0, () => F.coffee(K, { w: 1.6, d: 1.0, c: '#2b1d15', stuff: 5 })); P.at(5.7, 8.2, -Math.PI / 2 - 0.3, () => F.armchair(K, { c: ac })); P.at(5.7, 9.5, -Math.PI / 2 + 0.3, () => F.armchair(K, { c: ac }));
  P.at(0.7, 11.2, 0.6, () => F.plant(K, { k: 'palm', s: 1.5 })); P.at(6.4, 11.9, 0, () => F.plant(K, { k: 'monstera', s: 1.5 }));
  P.wall('L', 2.8, () => F.piano(K)); P.wall('L', 5.4, () => { K.shade(0, 0.26, 1.7, 0.5); K.box(0, 0, 0.25, 1.7, 0.82, 0.46, wood('#2b1d15', 0.2), 0.012); K.at(-0.5, 0.82, 0.25, 0, () => F.vase(K, '#d8a840', 0.4)); K.at(0.45, 0.82, 0.25, 0, () => { K.box(0, 0, 0, 0.3, 0.05, 0.3, BLACK); K.lathe(0, 0.05, 0, [[0.12, 0], [0.06, 0.1], [0.1, 0.25], [0.13, 0.36], [0.05, 0.5]], st('#e9e4da', 'marble', 0.2)); K.ball(0, 0.62, 0, 0.11, st('#e9e4da', 'marble', 0.2), 1.2, 12); }); K.col(0, 0.25, 1.7, 0.5, 1.4); F.picture(K, 'a_abs1', 2.05, 1.5, '#2b1d15'); K.use(0.45, 0.85, 'saludar al busto', (I) => I.say(null, I.pick(['Se parece al dueño. Más hablador.', 'Mármol de verdad. La nariz es de repuesto.']))); }); P.wall('L', 8.8, () => F.picture(K, 'a_abs2', 1.95, 1.0, '#2b1d15'));
  P.wall('R', 3.4, () => F.backbar(K, 3.0, { c: '#2b1d15', neon: '#ffd9a0' })); P.at(-5.0, 3.4, Math.PI / 2, () => F.bar(K, 3.0, { c: '#2b1d15', till: 0, sc: ac }));
  P.at(-2.12, 11.8, Math.PI / 2, () => F.aquarium(K, 1.5)); P.at(-2.12, 8.3, Math.PI / 2, () => F.picture(K, 'a_abuela', 1.9, 0.9, '#d8a840')); P.at(-4.6, 7.1, Math.PI, () => { K.shade(0, 0.22, 2.2, 0.42); K.box(0, 0, 0.22, 2.2, 0.8, 0.42, wood('#6b4128', 0.25), 0.012); F.picture(K, 'a_flam', 2.0, 1.7, '#d8a840'); F.tableLamp(K, -0.85, 0.8, 0.22, '#ffe2b0', '#d8a840'); K.at(0.7, 0.8, 0.2, 0, () => F.vase(K, ac, 0.34)); K.col(0, 0.22, 2.2, 0.44, 0.9); }); P.at(3.4, 3.4, 0, () => { F.rug(K, 0, 0, 3.0, 2.6, 'persian', '#7a4a3a'); F.dining(K, { n: 6, c: '#6b4128', seat: ac, set: 1 }); }); F.pendant(K, 3.4 * m, 3.4, { k: 'drum', c: '#ffe2b0', y: 2.3, lamp: 9 }); for (const x of [-1.2, 1.2]) P.at(x, 0.5, 0, () => F.plant(K, { k: 'snake', s: 1.1, pot: '#2b2f36' }));
  F.rug(K, 0, 3.4, 2.0, 3.6, 'rugA', ac); K.at(0, 0, 4.4, 0, () => { K.cyl(0, 3.2, 0, 0.5, 0.06, GOLD, 0.5, 20); K.rod([0, 3.2, 0], [0, 3.9, 0], 0.015, GOLD); for (let i = 0; i < 10; i++) { const a = i * TAU / 10; K.ball(Math.cos(a) * 0.5, 3.16, Math.sin(a) * 0.5, 0.055, st('#fff0cc', 'plain', 1, { e: 3 }), 1.4, 8); } K.glow(0, 3.89, 0, 2, '#ffcf90', 0.5); K.lamp(0, 2.9, 0, '#ffd6a0', 14, 13); });
  // bedroom
  F.rug(K, -4.6 * m, 9.7, 3.0, 2.2, 'rugB', ac); P.wall('B', -4.7, () => F.bed(K, { w: 2.0, pad: ac, hh: 1.35, c: '#f0e2c8', t: 'quilt', label: 'echar la siesta en sábanas caras' })); for (const x of [-6.15, -3.25]) P.wall('B', x, () => F.night(K, { lamp: x < -5 ? 5 : 0, c: '#2b1d15' })); P.at(-4.8, 7.3, 0, () => F.wardrobe(K, { w: 2.4, c: '#e9dcc4', slats: 1 })); P.at(-2.32, 11.0, -Math.PI / 2, () => F.dresser(K, { what: 'rich', c: '#2b1d15' }));
  K.lamp(2.8 * m, 2.9, 8.8, '#ffdcae', 12, 12); P.at(5.9, 7.0, 0, () => F.floorLamp(K, { gold: 1, lamp: 0 })); for (const [x, z] of [[1.5, 7.6], [4, 7.6], [1.5, 10], [4, 10], [-4.6, 8.6]]) F.spot(K, x * m, z);
  resident(K, { who: { arch: 'business', female: r.chance(0.5), hair: '#d9d5cf' }, name: r.pick(['Señor de Altamira', 'La señora']), lines: TXT.rich }, 1.6 * m, 5.6, 0.4, { p: 0.55, idle: 'hang', route: [[1.6 * m, 5.6, 0.4, 'hang'], [-3.5 * m, 5.6, -1.2, 'look'], [2.0 * m, 11.6, 0, 'phone', 12]] });
  return K.finish({ light: { sky: '#fff3e2', ground: '#9a8468', intensity: 1.05 }, day: 0.75 });
}

function hotel(K, ctx) {
  const r = K.rng, ac = r.pick(['#0f6a6a', '#8a2f4a', '#2f4a7a']);
  if (ctx.floor != null && ctx.floor !== 'azotea') { // a corridor and the room somebody left open
    const R = { x0: -5.2, x1: 5.2, d: 8.6, z0: -1.2, h: 2.95, floor: st(shadeHex(ac, 0.8), 'carpet', 1), wall: st('#eadcc4', 'stripes', 0.9), wallB: st(ac, 'leaves', 0.9), ceil: CEIL, door: null, trim: '#d8b880', win: [{ side: 'B', at: 1.8, w: 2.8, h: 2.1, y: 0.08, view: 'sea', curtain: ac, long: true, ny: 1 }, { side: 'B', at: -3.4, w: 1.2, h: 1.2, y: 1, view: 'sea', blind: 0.4 }] };
    K.shell(R); K.partition(-5.2, 2.2, 5.2, 2.2, R, [{ a: 6.6, w: 1.1, h: 2.2 }], 0.16); K.partition(-1.6, 2.2, -1.6, 8.6, R, [{ a: 1.4, w: 1.05, h: 2.2 }]); K.at(0, 0, -1.2, 0, () => F.lift(K, { gold: 1 })); for (const x of [-3.4, 3.4]) K.wall('F', x, 0, () => { F.picture(K, x < 0 ? 'a_mar' : 'a_flam', 1.7, 1.1, '#d8a840'); K.at(0, 0, 0, 0, () => F.bench(K, 1.7, ac, { t: 'fabric' })); }); F.rug(K, 0, 0.5, 9.6, 1.5, 'rugA', '#c9a86a'); K.lamp(1.2, 2.5, 0.6, '#ffdcae', 8, 8);
    for (const x of [-3.6, -1.2, 4.2]) K.at(x, 0, 2.12, Math.PI, () => { K.box(0, 0, 0.02, 0.96, 2.12, 0.05, wood('#a2683c', 0.35)); K.ball(0.38, 1.0, 0.07, 0.03, GOLD, 1, 8); K.box(0, 1.62, 0.05, 0.16, 0.09, 0.01, GOLD); }); K.at(-2.4, 0, 1.95, 0, () => { K.shade(0, 0, 0.5, 0.8); K.box(0, 0, -0.1, 0.34, 0.12, 0.3, PORC, 0.02); F.croqueta(K, 0.05, 0.12, -0.1); F.croqueta(K, -0.05, 0.12, -0.05); K.use(0, -0.45, 'terminar lo del pasillo', (I) => { I.heal(6); I.say(null, 'Servicio de habitaciones ajeno. El mejor servicio.'); }, { r: 0.7 }); });
    for (const x of [-3, 0, 3]) { K.ball(x, 2.92, 0.5, 0.12, st('#ffeccc', 'plain', 1, { e: 1.8 }), 0.4, 10); K.glow(x, 2.94, 0.5, 1.0, '#ffd9a0', 0.4); }
    F.rug(K, 1.6, 6.0, 2.6, 2.2, 'persian', '#c9a86a'); K.wall('L', 5.0, 0, () => F.bed(K, { w: 1.9, pad: ac, hh: 1.2, c: '#f4efe2', p2: ac, label: 'dormir', messy: 0 })); for (const z of [3.75, 6.25]) K.wall('L', z, 0, () => F.night(K, { lamp: z < 4 ? 6 : 0 })); K.at(-1.53, 0, 6.6, Math.PI / 2, () => F.tv(K, { unit: 1.4, w: 1.15 })); K.wall('B', 4.4, 0, () => F.armchair(K, { c: ac })); K.at(2.6, 0, 2.28, 0, () => { F.dresser(K, { w: 1.2, what: 'hotel' }); F.mirror(K, 1.6, 0.9, 0.9); }); K.wall('L', 5.0, 0, () => F.picture(K, 'a_flam', 1.95, 1.0));
    K.at(-1.67, 0, 7.6, -Math.PI / 2, () => F.basin(K)); K.wall('R', 7.4, 0, () => F.tub(K)); K.wall('R', 5.4, 0, () => F.toilet(K)); K.S(st('#dfe9e6', 'tile', 0.2)); K.quad([-5.2, 0.008, 8.6], [-1.67, 0.008, 8.6], [-1.67, 0.008, 2.27], [-5.2, 0.008, 2.27], null); K.glow(-3.4, 2.94, 5.5, 1.4, '#fff0d8', 0.6); K.lamp(-3.4, 2.5, 5.5, '#ffe9cc', 6, 7); F.pendant(K, 1.8, 6.4, { k: 'drum', c: '#ffe2b0', lamp: 8 });
    return K.finish({ light: { sky: '#fff0dc', ground: '#80624c', intensity: 1.0 }, day: 0.6 });
  }
  const R = { x0: -6.5, x1: 6.5, d: 11, h: 4.2, floor: FLOORS.check, wall: st('#efe2cc', 'plaster', 0.85), wallB: st(ac, 'fans', 0.75), ceil: CEIL, dado: { ...st('#5a321c', 'slats', 0.4), h: 1.1 }, door: { kind: 'double' }, doorW: 1.9, doorH: 2.4, win: [{ side: 'F', at: 4.2, w: 2.4, h: 2.4, y: 0.7, view: 'street', curtain: ac, long: true }, { side: 'F', at: -4.2, w: 2.4, h: 2.4, y: 0.7, view: 'street', curtain: ac, long: true }] };
  K.shell(R); K.wall('B', 3.6, 0, () => F.lift(K, { gold: 1 }));
  K.at(-1.6, 0, 9.2, Math.PI, () => F.counter(K, { w: 4.0, c: '#5a321c', h: 1.12, tillX: 1.2, cx: -0.3, label: 'pedir habitación · $40', use: (I) => I.rent(40), clerk: { arch: 'business', look: { female: r.chance(0.5), shirt: '#f4f4f4' }, name: 'Recepción', lines: TXT.hotel, idle: 'look' } })); K.at(-2.6, 1.13, 9.05, 2.8, () => { K.lathe(0, 0, 0, [[0.05, 0], [0.05, 0.015], [0.045, 0.04], [0.015, 0.06]], GOLD, 12); });
  K.wall('B', -1.6, 0, () => { K.box(0, 1.35, 0.06, 2.8, 1.25, 0.12, wood('#5a321c'), 0.01); for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const x = -1.24 + i * 0.31, y = 1.42 + j * 0.29; K.box(x, y, 0.115, 0.27, 0.24, 0.02, '#2b1710'); if (r.chance(0.65)) { K.box(x, y + 0.04, 0.135, 0.035, 0.14, 0.02, lac(ac)); K.ball(x, y + 0.19, 0.14, 0.02, GOLD, 1, 6); } } F.clock(K, 3.0, 0.2); });
  F.rug(K, 0, 4.2, 2.6, 6.2, 'persian', shadeHex(ac, 1.1)); K.at(4.6, 0, 4.4, 0, () => { F.rug(K, 0, 0, 2.6, 2.4, 'rugA', '#c9a86a'); F.coffee(K, { round: 1, stuff: 4 }); K.at(1.35, 0, 0, -Math.PI / 2, () => F.sofa(K, { c: ac, w: 1.9 })); K.at(0, 0, -1.4, 0, () => F.armchair(K, { c: '#c9a86a' })); K.at(0, 0, 1.4, Math.PI, () => F.armchair(K, { c: '#c9a86a' })); });
  for (const [x, z] of [[-5.9, 0.7], [5.9, 0.7], [-5.9, 10.2], [5.7, 10.3]]) K.at(x, 0, z, 0, () => F.plant(K, { k: 'palm', s: 1.5 })); K.wall('R', 4.2, 0, () => { F.picture(K, 'a_flam', 2.2, 1.8, '#d8a840'); F.bench(K, 2.4, ac, { t: 'fabric' }); }); K.wall('R', 7.4, 0, () => F.vending(K)); K.wall('L', 7.6, 0, () => F.picture(K, 'a_mar', 2.1, 1.3, '#d8a840'));
  K.at(-4.9, 0, 6.2, 0.5, () => { K.shade(0, 0, 0.9, 0.5); K.box(0, 0.15, 0, 1.0, 0.06, 0.55, GOLD, 0.02); for (const s of [-1, 1]) { K.rod([s * 0.46, 0.2, 0], [s * 0.4, 1.7, 0], 0.018, GOLD); for (const q of [-0.2, 0.2]) K.ball(s * 0.4, 0.07, q, 0.07, BLACK, 1, 8); } K.rod([-0.4, 1.7, 0], [0.4, 1.7, 0], 0.018, GOLD); K.box(-0.1, 0.21, 0, 0.6, 0.24, 0.42, st('#a5603a', 'leather', 0.5), 0.03); K.box(0, 0.45, 0, 0.5, 0.2, 0.36, st('#3a6a7a', 'leather', 0.5), 0.03); K.col(0, 0, 1.0, 0.6, 1.6); });
  for (const x of [-3, 3]) F.pendant(K, x, 4.5, { k: 'globe', lamp: 12, dist: 12, y: 3.1 }); K.lamp(-1.6, 3.2, 8.6, '#ffd9a0', 10, 9);
  if (!r.chance(0.3)) K.ped(4.6, 5.75, Math.PI, { arch: 'tourist', idle: 'sit', name: 'Huésped', lines: TXT.guest }); K.ped(-3.4, 4.6, 0.8, { arch: 'tourist', idle: 'phone', name: 'Turista', lines: TXT.guest, route: [[-3.4, 4.6, 0.8, 'phone'], [-0.6, 7.9, 0, 'queue', 9], [2.6, 7.6, 1.2, 'look']] });
  return K.finish({ light: { sky: '#fff0dc', ground: '#8a6a50', intensity: 0.95 }, day: 0.35, spots: { desk: [-1.6, 8.0, 0] } });
}

function officeLobby(K, ctx) {
  const r = K.rng, V = ctx.door.id === 'valcarcel', ac = V ? '#1c2a33' : r.pick(['#2f4a6a', '#5a3f6a', '#2f6a5a', '#8a4a2f']);
  const R = { x0: -7, x1: 7, d: V ? 14 : 11, h: V ? 5.6 : 4.2, floor: V ? st('#2a2d33', 'marble', 0.08) : FLOORS.marble, wall: st(V ? '#d9d2c4' : '#e6e2da', 'marble', 0.35), wallB: V ? st('#1c2a33', 'slats', 0.3) : st(ac, 'slats', 0.45), ceil: st('#f2efe8', V ? 'plaster' : 'panels', 0.9), skirt: '#3a3f46', crown: V ? '#b8923a' : '#dcd6ca', door: { kind: 'double', sign: 0 }, doorW: 2.2, doorH: 2.5, win: [{ side: 'F', at: 4.4, w: 3.4, h: V ? 4.4 : 3.2, y: 0.12, view: 'street', nx: 3, ny: 2, frame: '#3a3f46', sill: 0, sun: 0.9 }, { side: 'F', at: -4.4, w: 3.4, h: V ? 4.4 : 3.2, y: 0.12, view: 'street', nx: 3, ny: 2, frame: '#3a3f46', sill: 0, sun: 0.9 }] };
  K.shell(R); const D = R.d; for (const x of [-4.6, 4.6]) K.wall('B', x, 0, () => F.lift(K, { gold: V }));
  if (!ctx.door.floors?.length) K.uses.filter((u) => u.lift).forEach((u) => { u.fn = (I) => I.say(null, I.pick(TXT.liftOut)); });
  K.at(0, 0, D - 2.3, Math.PI, () => { F.counter(K, { w: 4.2, h: 1.08, d: 0.7, st: st(V ? '#b8923a' : '#cfc6b6', V ? 'brushed' : 'marble', 0.25, V ? { m: 0.8 } : {}), panels: 0, till: 0, label: 'preguntar en recepción', use: (I) => I.say('Recepción', I.pick(V ? TXT.valcRec : TXT.officeRec)), clerk: { arch: 'business', look: { female: true, shirt: '#f4f4f4' }, name: 'Recepción', lines: V ? TXT.valcRec : TXT.officeRec, idle: 'look' } }); K.at(0.9, 1.1, 0, Math.PI, () => { K.box(0, 0.08, 0, 0.5, 0.32, 0.03, BLACK, 0.01); K.pic('x_pc1', 0, 0.24, 0.017, 0.46, 0.28, { e: 1 }); }); K.at(-1.5, 1.1, 0, 0, () => F.vase(K, '#1c2a33', 0.3)); });
  K.wall('B', 0, 0, () => { if (V) { F.sign(K, 's_valc', 3.7, 3.6, 0.8); F.picture(K, 'a_valcarcel', 2.35, 1.1, '#d8a840'); K.use(0, 0.9, 'mirar el retrato', (I) => I.say(null, I.pick(['Los ojos te siguen. La cartera también.', 'Lo han pintado más alto. Se nota la escalera.']))); } else { F.picture(K, r.pick(['a_abs1', 'a_mar', 'a_flam']), 2.3, 2.0, '#3a3f46'); } });
  if (V) K.at(0, 0, 6.2, 0, () => { // model of the coast that Valcárcel wants to build
    K.shade(0, 0, 2.8, 1.7); K.box(0, 0, 0, 2.8, 0.7, 1.7, st('#1c2a33', 'plain', 0.2), 0.02); K.box(0, 0.7, 0, 2.7, 0.03, 1.6, st('#e9d3a0', 'carpet')); K.box(0.95, 0.72, 0, 0.8, 0.015, 1.6, st('#2fa3bb', 'plain', 0.06)); for (let i = 0; i < 34; i++) { const x = -1.25 + r() * 1.7, z = -0.7 + r() * 1.4; K.box(x, 0.73, z, 0.1 + r() * 0.08, 0.1 + r() * r() * 0.55, 0.1 + r() * 0.08, st(r.chance(0.25) ? '#d8b25a' : '#f4f1ea', 'plain', 0.4)); } K.box(0.45, 0.73, 0, 0.18, 0.75, 0.18, GOLD); for (let i = 0; i < 9; i++) K.ball(0.62, 0.77, -0.7 + i * 0.17, 0.035, '#3f9a48', 1, 6);
    for (const s of [-1, 1]) { K.pane(0, 0.98, s * 0.84, 2.7, 0.55, '#dff0f4', 0.05); } K.col(0, 0, 2.8, 1.7, 1.2); K.use(0, -1.25, 'mirar la maqueta', (I) => I.say(null, 'La playa es un aparcamiento. El faro es un aparcamiento con luz.'), { r: 1.2 }); K.use(0, 1.25, 'mirar la maqueta', (I) => I.say(null, 'Han puesto arbolitos donde vive gente. Qué detalle.'), { r: 1.2 }); });
  for (const s of [-1, 1]) K.at(s * 5.0, 0, V ? 6 : 4.8, 0, () => { F.rug(K, 0, 0, 2.6, 2.2, 'rugB', ac); K.at(0, 0, -1.2, 0, () => F.bench(K, 1.9, s > 0 ? ac : '#8a6a4a')); F.coffee(K, { stuff: 2, c: '#2b1d15' }); });
  for (const [x, z] of [[-6.3, 0.8], [6.3, 0.8], [-6.3, D - 0.9], [6.3, D - 0.9]]) K.at(x, 0, z, 0, () => F.plant(K, { k: 'palm', s: 1.6, pot: '#2b2f36' })); K.wall('L', D - 3.4, 0, () => { F.vending(K, { c: '#2f6fb0' }); K.at(1.1, 0, 0, 0, () => F.cooler(K)); }); K.wall('R', D - 3.4, 0, () => { F.picture(K, 'p_vip', 1.9, 0.9); });
  const H = R.h; if (V) K.at(0, 0, 6.2, 0, () => { for (let i = 0; i < 22; i++) { const a = i * 0.9, q = 0.2 + (i % 5) * 0.2, y = 3.4 + (i % 7) * 0.24; K.rod([Math.cos(a) * q, y, Math.sin(a) * q], [Math.cos(a) * q, H, Math.sin(a) * q], 0.003, GOLD, 3); K.ball(Math.cos(a) * q, y, Math.sin(a) * q, 0.06, st('#ffe6b8', 'plain', 1, { e: 2.6 }), 1, 8); } K.lamp(0, 3.6, 0, '#ffdcae', 20, 14); }); else for (const x of [-3.5, 0, 3.5]) F.strip(K, x, 5, 1.6, 0.2, { lamp: x ? 0 : 14, dist: 13 });
  for (const x of [-4.6, -1.5, 1.5, 4.6]) for (const z of [2.4, D - 1.4]) F.spot(K, x, z); K.lamp(0, H - 1, D - 2.2, '#ffe2b8', 12, 9); K.lamp(-5, H - 1.2, 4.5, '#ffe2b8', 9, 9); K.lamp(5, H - 1.2, 4.5, '#ffe2b8', 9, 9);
  K.ped(-3.0, 3.6, 0.5, { arch: 'business', idle: 'phone', name: 'Ejecutivo', lines: TXT.exec, route: [[-3.0, 3.6, 0.5, 'phone'], [3.0, 4.2, -1, 'phone'], [-1.8, 8.2, 0.4, 'phone']] }); if (V) K.ped(2.6, 2.0, -0.4, { arch: 'cop', look: { shirt: '#22252b', pants: '#15161a', hat: null, glasses: true }, idle: 'hang', name: 'Seguridad', lines: TXT.guard });
  return K.finish({ dress: { pics: DRESS.office, max: 6, ext: 1 }, light: { sky: '#f4f2ee', ground: V ? '#5a5048' : '#8a7c6c', intensity: V ? 0.85 : 1.05 }, day: 0.6, spots: { desk: [0, D - 3.6, 0], model: [0, 4.7, 0] } });
}
function officeFloor(K, ctx) {
  const r = K.rng, V = ctx.door.id === 'valcarcel', ac = V ? '#b8923a' : r.pick(['#6d8aa6', '#c28a6a', '#6f9a90', '#8d82a6']);
  const R = { x0: -8, x1: 8, d: 12, h: 3, floor: V ? FLOORS.dark : st('#5a6470', 'carpet', 1), wall: st('#eeebe4', 'plaster', 0.9), wallR: st(ac, 'plaster', 0.85), ceil: st('#f4f4f0', 'panels', 0.95), skirt: '#4a5058', crown: null, door: null, win: [{ side: 'B', at: -3.9, w: 7.2, h: 2.2, y: 0.35, view: 'city', nx: 5, ny: 1, frame: '#3a3f46', sill: 0, blind: 0.14, sun: 0.7 }, { side: 'B', at: 4.0, w: 7.2, h: 2.2, y: 0.35, view: 'city', nx: 5, ny: 1, frame: '#3a3f46', sill: 0, blind: 0.14, sun: 0.7 }, { side: 'L', at: 8.2, w: 5.5, h: 2.2, y: 0.35, view: 'sea', nx: 4, ny: 1, frame: '#3a3f46', sill: 0 }] };
  K.shell(R); K.at(0, 0, 0, 0, () => F.lift(K, { gold: V }));
  if (V) { // the top floor: Valcárcel's office
    F.rug(K, 2.6, 7.6, 5.4, 4.4, 'persian', '#6a2f35'); K.at(2.6, 0, 9.6, Math.PI, () => { F.desk(K, { w: 2.4, c: '#3b2114', seat: '#2b1710', scr: 'x_solit', lines: ['"Playa_borrador_FINAL_final2". Y es un aparcamiento.', 'Tiene 4.012 correos sin leer y uno marcado: "RAMOS, cena".'] }); }); for (const x of [1.7, 3.5]) K.at(x, 0, 7.4, 0, () => F.armchair(K, { c: '#5a2a22', t: 'leather' })); K.at(-4.8, 0, 7.0, 0, () => { K.shade(0, 0, 3.4, 1.4); K.box(0, 0.7, 0, 3.6, 0.06, 1.4, wood('#3b2114', 0.12), 0.02); for (const s of [-1, 1]) K.box(s * 1.2, 0, 0, 0.12, 0.7, 0.9, BLACK); K.col(0, 0, 3.6, 1.4, 0.78); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) K.at(-1.1 + i * 1.1, 0, s * 1.1, s > 0 ? Math.PI : 0, () => F.chair(K, { k: 'office', seat: '#2b1710' })); K.at(0.2, 0.765, 0, 0.1, () => K.flat('n_map', 0, 0, 0, 0.9, 0.9)); K.use(0, 1.9, 'mirar los planos', (I) => I.say(null, 'Toda la costa. Con una chincheta en el club de Perla.')); });
    K.wall('R', 7.0, 0, () => { F.picture(K, 'a_valcarcel', 1.75, 1.0, '#d8a840'); }); K.wall('R', 3.4, 0, () => F.shelf(K, { w: 1.6, c: '#3b2114', gap: 0.4 })); K.wall('R', 10.0, 0, () => F.backbar(K, 1.8, { c: '#3b2114', neon: '#ffcf80' })); K.wall('F', 4.6, 0, () => { F.sign(K, 's_valc', 2.2, 2.4, 0.7); F.cabinet(K, 3, '#5a4a3a'); }); K.wall('F', -4.4, 0, () => { F.bench(K, 2.4, '#5a2a22'); F.picture(K, 'a_mar', 1.8, 1.3); });
    for (const [x, z] of [[7.4, 0.8], [7.3, 11.3], [-7.4, 11.4]]) K.at(x, 0, z, 0, () => F.plant(K, { k: 'monstera', s: 1.4 })); K.at(5.6, 0, 10.7, 0, () => { K.cyl(0, 0, 0, 0.05, 0.9, GOLD, 0.05, 10); K.rod([0, 0.95, 0], [0.3, 1.2, 0.5], 0.06, GOLD, 12, 0.045); K.col(0, 0, 0.3, 0.3, 1.2); K.use(0, -0.7, 'mirar por el telescopio', (I) => I.say(null, 'Se ve mi piso. Se ve mi ropa tendida. Se me ha ido una camisa.')); });
    K.lamp(2.6, 2.6, 7.8, '#ffd6a0', 12, 11); K.lamp(-4.8, 2.5, 7, '#ffd6a0', 10, 10); K.lamp(0, 2.6, 1.8, '#ffe2b8', 7, 8); for (const [x, z] of [[2.6, 7.6], [-4.8, 7], [0, 1.6], [-6, 2], [5, 2.4]]) F.spot(K, x, z);
    K.ped(-1.4, 9.8, 2.6, { arch: 'business', idle: 'phone', name: 'Secretario', lines: TXT.valcSec });
    return K.finish({ dress: { pics: DRESS.office, max: 6, ext: 1 }, light: { sky: '#fff0dc', ground: '#6a5040', intensity: 0.9 }, day: 0.7, spots: { desk: [2.6, 8.2, 0], table: [-4.8, 5.4, 0] } });
  }
  // open plan
  for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const x = -5.8 + i * 2.7, z = 4.6 + j * 3.6; K.at(x, 0, z, 0, () => { K.box(0, 0, 0, 2.2, 1.25, 0.05, st(ac, 'fabric', 0.95), 0.012); K.col(0, 0, 2.2, 0.08, 1.25); for (const s of [-1, 1]) { K.box(s * 1.1, 0, 0, 0.05, 1.25, 1.7, st(shadeHex(ac, 0.9), 'fabric', 0.95), 0.012); K.box(s * 1.1, 1.25, 0, 0.07, 0.03, 1.74, '#e9e4da'); } K.box(0, 1.25, 0, 2.24, 0.03, 0.07, '#e9e4da'); K.at(0, 0, -0.03, Math.PI, () => { for (let q = 0; q < 3; q++) if (r.chance(0.7)) K.pic(r.pick(['p_vip', 'n_dieta', 'p_gato', 'ph3', 'n_pizarra', 'p_sol', 'a_gato']), -0.65 + q * 0.65, 0.82 + r() * 0.1, 0.004, 0.24 + r() * 0.1); }); K.col(-1.1, 0, 0.07, 1.7, 1.25); K.col(1.1, 0, 0.07, 1.7, 1.25); K.at(0, 0, 0.03, 0, () => { F.desk(K, { w: 1.9, metal: 1, c: '#d9c9a8' }); K.pic(r.pick(['ph1', 'ph2', 'ph3', 'n_dieta', 'p_gato']), -0.6, 1.05, 0.004, 0.17, 0.2); }); if (r.chance(0.6)) K.ped(0, 0.98, Math.PI, { arch: 'business', idle: 'sit', pose: 'sitDesk', seat: 0, name: r.pick(['Contable', 'Becario', 'Alguien de Compras']), lines: TXT.worker }); }); }
  K.partition(3.0, 5.4, 3.0, 12, { ...R, trim: '#4a5058' }, [{ a: 1.2, w: 1.2, h: 2.3 }, { a: 4.2, w: 3.6, y0: 0.35, h: 2.1, kind: 'glass' }], 0.1); K.partition(3.0, 5.4, 8, 5.4, { ...R, trim: '#4a5058' }, [{ a: 2.6, w: 3.6, y0: 0.35, h: 2.1, kind: 'glass' }], 0.1);
  K.at(5.7, 0, 9.0, Math.PI / 2, () => { K.shade(0, 0, 2.8, 1.2); K.box(0, 0.72, 0, 3.0, 0.05, 1.2, st('#e9e2d4', 'plain', 0.2), 0.02); for (const s of [-1, 1]) K.box(s * 1.0, 0, 0, 0.1, 0.72, 0.7, STEEL); K.col(0, 0, 3, 1.2, 0.77); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) K.at(-1 + i, 0, s * 0.95, s > 0 ? Math.PI : 0, () => F.chair(K, { k: 'office', seat: ac })); for (let i = 0; i < 3; i++) K.at(-0.9 + i * 0.9, 0.77, 0.2, i, () => F.item(K, i === 1 ? 'plate' : 'mug')); }); 
  K.at(7.2, 0, 5.46, 0, () => { K.box(0, 0.9, 0.05, 1.3, 1.0, 0.03, STEEL); K.pic('n_pizarra', 0, 1.4, 0.07, 1.24, 0.92); });
  K.wall('F', 3.4, 0, () => { F.cabinet(K, 3); K.at(0, 1.32, 0.3, 0, () => F.plant(K, { s: 0.6, noShade: 1, col: 0 })); }); K.wall('F', 5.4, 0, () => F.cooler(K)); K.wall('F', 6.7, 0, () => F.vending(K, { c: ac })); K.wall('F', -4.4, 0, () => { F.kitchen(K, { u: ['door', 'sink', 'drawers'], c: '#e9e2d4', hood: 0 }); }); K.wall('F', -2.2, 0, () => F.fridge(K, { c: '#c9d2d8' })); K.wall('R', 5.6, 0, () => { F.picture(K, 'n_cork', 1.7, 1.4, '#6b4128'); K.use(0, 0.8, 'leer el corcho', (I) => I.say(null, I.pick(TXT.cork))); }); K.wall('R', 8.8, 0, () => F.picture(K, 'p_vip', 1.65, 0.7)); K.wall('R', 2.4, 0, () => { K.shade(0, 0.35, 0.9, 0.7); K.box(0, 0, 0.35, 0.9, 1.0, 0.66, st('#d8dcdf', 'plain', 0.4), 0.02); K.box(0, 1.0, 0.35, 0.86, 0.16, 0.62, st('#3a3f46', 'plain', 0.4), 0.02); K.box(0.2, 1.17, 0.5, 0.2, 0.03, 0.12, st('#5dff9b', 'plain', 1, { e: 1 })); K.col(0, 0.35, 0.9, 0.7, 1.2); K.use(0, 1.05, 'usar la fotocopiadora', (I) => I.say(null, I.pick(TXT.copier))); });
  for (const [x, z] of [[7.4, 11.4], [-7.4, 11.4], [1.6, 11.3]]) K.at(x, 0, z, 0, () => F.plant(K, { s: 1.1 })); let n = 0; for (const x of [-5.8, -3.1, -0.4, 5.6]) for (const z of [2.4, 5.6, 9.2]) F.strip(K, x, z, 1.4, 0.3, { lamp: [x === -3.1 && z !== 5.6, x === 5.6 && z === 9.2, x === -0.4 && z === 2.4].some(Boolean) ? 10 : 0, dist: 11 });
  K.ped(4.6, 1.6, Math.PI * 0.9, { arch: 'business', idle: 'chat', name: 'Uno de Marketing', lines: TXT.worker, route: [[4.6, 1.6, 2.8, 'chat', 16], [1.9, 7.4, 0, 'look'], [-4.0, 2.2, 3.1, 'coffee']] }); K.ped(5.6, 2.0, -2.2, { arch: 'business', idle: 'chat', name: 'Otro de Marketing', lines: TXT.worker });
  return K.finish({ dress: { pics: DRESS.office, max: 6, ext: 1 }, light: { sky: '#f2f4f8', ground: '#7a746c', intensity: 1.05 }, day: 0.6 });
}
function office(K, ctx) { if (ctx.door.id === 'heliport') return heliport(K, ctx); if (/rueda|alquiler/i.test(ctx.door.name || '')) return rental(K, ctx); if (/bomber/i.test(ctx.door.name || '')) return firehouse(K, ctx); return ctx.floor != null ? officeFloor(K, ctx) : officeLobby(K, ctx); }

function forklift(K, c = '#ffb703') { K.shade(0, 0, 1.3, 2.4, 0.6); K.box(0, 0.25, -0.3, 1.1, 0.7, 1.5, lac(c), 0.06); K.box(0, 0.95, -0.85, 1.1, 0.35, 0.4, lac('#2b2f36'), 0.05); K.box(0, 0.9, -0.2, 0.5, 0.12, 0.5, st('#22252b', 'leather'), 0.04); K.at(0, 1.0, -0.45, 0, () => K.box(0, 0, 0, 0.48, 0.5, 0.1, st('#22252b', 'leather'), 0.04), -0.15); for (const a of [-1, 1]) { K.box(a * 0.5, 0.9, -0.95, 0.06, 1.25, 0.06, BLACK); K.box(a * 0.5, 0.9, 0.4, 0.06, 1.25, 0.06, BLACK); K.box(a * 0.28, 0, 0.62, 0.1, 2.3, 0.1, STEEL); K.box(a * 0.28, 0.12, 1.15, 0.12, 0.05, 1.05, STEEL); for (const z of [-0.8, 0.3]) K.at(a * 0.5, 0.27, z, 0, () => K.cyl(0, -0.1, 0, 0.27, 0.2, BLACK, 0.27, 16), 0, Math.PI / 2); } K.box(0, 2.12, -0.28, 1.08, 0.06, 1.42, BLACK, 0.01); K.rod([0.0, 0.95, 0.32], [0.0, 1.2, 0.12], 0.02, BLACK); K.box(0.4, 2.18, -0.8, 0.12, 0.12, 0.12, st('#ff8a1f', 'plain', 1, { e: 1.4 })); K.col(0, 0, 1.2, 2.3, 2.1); K.use(-1.2, 0, 'subirte a la carretilla', (I) => I.say(null, I.pick(TXT.forklift))); return K; }
function warehouse(K, ctx) {
  const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), R = { ...P.ext(-8, 8), d: 17, h: 6, floor: st('#8d887e', 'concrete', 0.55), wall: st('#9fa8a6', 'corrug', 0.6), ceil: st('#5f676c', 'corrug', 0.7), crown: null, skirt: '#f2c12e', skirtH: 0.18, door: { kind: 'metal', c: '#7a4a2c' } };
  R.win = P.win([{ side: 'B', at: 4, w: 2.6, h: 0.9, y: 4.2, view: 'street', sill: 0, frame: '#4a5058', sun: 0.6 }, { side: 'B', at: -4, w: 2.6, h: 0.9, y: 4.2, view: 'street', sill: 0, frame: '#4a5058', sun: 0.6 }, { side: 'R', at: 8, w: 2.6, h: 0.9, y: 4.2, view: 'street', sill: 0, frame: '#4a5058', sun: 0.6 }]); K.shell(R);
  // yellow floor lanes
  K.S(st('#e8b820', 'concrete', 0.6)); for (const x of [-1.9, 1.9]) K.quad([x - 0.06, 0.008, 16], [x + 0.06, 0.008, 16], [x + 0.06, 0.008, 1.5], [x - 0.06, 0.008, 1.5], null);
  const rack = (n) => { const w = 2.7; for (let i = 0; i <= n; i++) for (const z of [-0.5, 0.5]) K.box(-n * w / 2 + i * w, 0, z, 0.1, 4.4, 0.1, lac('#2f5fa8')); for (let j = 0; j < 3; j++) { for (const z of [-0.5, 0.5]) K.box(0, 1.35 * j + 0.1, z, n * w, 0.12, 0.06, lac('#ff7a1f')); K.box(0, 1.35 * j + 0.2, 0, n * w, 0.03, 1.0, st('#a07a4a', 'wood', 0.9)); for (let i = 0; i < n; i++) for (const q of [-0.62, 0.62]) { if (r.chance(0.18)) continue; const x = -n * w / 2 + (i + 0.5) * w + q; K.at(x, 1.35 * j + 0.23, 0, (r() - 0.5) * 0.12, () => { if (r.chance(0.3)) { K.box(0, 0, 0, 0.95, 0.75, 0.85, st('#c49a62', 'crate', 0.85), 0.01); } else { const h = 0.4; for (let k = 0; k < 2; k++) if (!k || r.chance(0.7)) for (const e of [-0.26, 0.26]) { K.box(e, k * h, 0, 0.5, h - 0.01, 0.8, st(r.pick(['#b98a5a', '#c79a68', '#a87c4e']), 'card', 0.9), 0.008); K.pic(r.pick(['l_caja', 'l_caja2', 'l_mango']), e, k * h + 0.2, 0.405, 0.3, 0.24, { r: 0.9 }); } } }); } } K.shade(0, 0, n * w, 1.1, 0.6); K.col(0, 0, n * w + 0.1, 1.1, 4.4, 0, { plan: 1 }); };
  P.at(-4.9, 7.4, Math.PI / 2, () => rack(3)); P.at(4.0, 10.6, Math.PI / 2, () => rack(3)); P.wall('L', 11, () => { for (const z of [-2.6, -1.1]) K.at(z, 0, 0.7, 0, () => F.pallet(K, { load: 3 })); });
  P.at(-3.0, 13.8, 0, () => F.pallet(K, { load: 2 })); P.at(-1.0, 15.6, 0.1, () => F.pallet(K, { load: 4 })); P.at(-6.9, 14.6, 0, () => { F.crate(K, 1.1); K.at(0.05, 1.1, 0, 0.3, () => F.crate(K, 0.8)); K.at(1.2, 0, 0.2, 0.2, () => F.crate(K, 0.9)); }); for (let i = 0; i < 4; i++) P.at(6.9 - (i % 2) * 0.68, 15.6 - (i >> 1) * 0.68, 0, () => F.drum(K, r.pick(['#2f6fb0', '#d62839', '#3f8a5a'])));
  P.at(0.7, 5.8, 0.4, () => forklift(K)); P.wall('L', 3.0, () => F.workbench(K, 2.4)); P.wall('L', 3.0, () => F.toolwall(K, 2.4)); P.wall('F', 5.4, () => { F.picture(K, 'p_obra', 1.7, 0.7, '#22252b'); }); P.wall('F', 6.9, () => F.tyres(K, 4));
  P.wall('F', -3.0, () => F.cabinet(K, 2)); P.at(-4.9, 2.0, 0, () => { F.desk(K, { c: '#8a7a5a', lines: TXT.wareh, scr: 'x_pc2' }); }); P.wall('F', -4.9, () => { F.picture(K, 'p_car', 1.7, 0.55); }); P.wall('R', 2.0, () => F.fridge(K, { c: '#e8c468' }));
  for (const z of [4, 9, 14]) { K.at(0, 0, z, 0, () => { K.rod([0, 5.0, 0], [0, 6, 0], 0.01, BLACK); K.cyl(0, 4.75, 0, 0.34, 0.28, lac('#2f5a4a'), 0.07, 18, 0); K.ring(0, 4.77, 0, 0.03, 0.33, st('#fff0cc', 'plain', 1, { e: 3 }), 16); K.lamp(0, 4.3, 0, '#ffdca8', 26, 17); K.glow(0, 0.02, 0, 3.4, '#ffcf8a', 0.14); }); }
  if (r.chance(0.7)) K.ped(-1.2 * m, 9.6, 1.6, { arch: 'worker', idle: 'hang', name: 'Mozo de almacén', lines: TXT.ware, route: [[-1.2 * m, 9.6, -1.6 * m, 'inspect'], [1.7 * m, 13.6, 1.6 * m, 'inspect'], [-1.6 * m, 3.8, 3, 'phone']] }); if (r.chance(0.5)) K.ped(2.4 * m, 3.4, 2.6, { arch: 'worker', idle: 'phone', name: 'Capataz', lines: TXT.ware });
  return K.finish({ dress: { pics: DRESS.works, max: 7, ext: 1 }, light: { sky: '#e9eef0', ground: '#6a6258', intensity: 0.85 }, day: 0.35 });
}

// ================================================================================================ shops
// theme: found by the shop's name first, then by its kind. deco = something for Telmo's flat.
const THEMES = {
  fruteria: { re: /fruter|huerta|flor(?!is).*mercad/i, c: '#2e8b57', w: '#f3ead2', f: 'terra', menu: 'fruit' }, panaderia: { re: /panader|trigal|pan\b/i, c: '#8a5a2b', w: '#f6dfb8', f: 'terra' }, cafe: { re: /caf[eé]/i, c: '#1f6f78', w: '#e9d6bc', f: 'parquet' },
  helados: { re: /helad/i, c: '#ff9ec4', w: '#fff0f4', f: 'check' }, pizza: { re: /pizz/i, c: '#b8321f', w: '#f1d6b0', f: 'terra' }, pollo: { re: /pollo/i, c: '#e0a010', w: '#fff1cc', f: 'check' }, tacos: { re: /taco|taquer/i, c: '#1f8a70', w: '#ffe2c2', f: 'terra' },
  market: { re: /bodega|minimarket|super|24 ?h/i, c: '#c0392b', w: '#eef0ee', f: 'terrazzo' }, kiosk: { re: /kiosco|prensa/i, c: '#ff8a1f', w: '#fff0dc', f: 'terrazzo' }, hardware: { re: /ferreter|tornillo/i, c: '#d35400', w: '#eee6da', f: 'concrete' }, books: { re: /libr/i, c: '#5a3b2a', w: '#efe2cc', f: 'dark' },
  fashion: { re: /moda|ropa|clothes/i, c: '#ff6f7d', w: '#fbeee8', f: 'pale' }, shoes: { re: /zapat/i, c: '#3b3f8f', w: '#efe8f4', f: 'herring' }, surf: { re: /surf|ola alta/i, c: '#00a6a6', w: '#e6f6f4', f: 'pale' }, optics: { re: /[oó]ptic/i, c: '#22252b', w: '#f4f6f8', f: 'terrazzo' },
  laundry: { re: /lavander|laundry/i, c: '#4db8ff', w: '#eaf6ff', f: 'check' }, tattoo: { re: /tat/i, c: '#c0161b', w: '#5a4a58', f: 'check' }, bar: { re: /\bbar\b|ancla|cerve/i, c: '#8a3a1c', w: '#a5673e', f: 'parquet' }, cocktail: { re: /c[oó]ctel|medusa/i, c: '#7a2a9a', w: '#3a1a4a', f: 'check' },
  music: { re: /m[uú]sic|disco|guitar/i, c: '#6a2f8a', w: '#e8d8c0', f: 'dark' }, electro: { re: /electr/i, c: '#0d4f9e', w: '#dfe6ee', f: 'terrazzo' }, pharmacy: { re: /farmac|pharm/i, c: '#178a4a', w: '#f2f6f4', f: 'terrazzo' }, salon: { re: /peluq|rosi|salon/i, c: '#c2408f', w: '#fbe4ef', f: 'check' },
  flowers: { re: /florist|jazm/i, c: '#6a3f8f', w: '#eef4e4', f: 'terra' }, arcade: { re: /recreat|arcade/i, c: '#2de2e6', w: '#1c1030', f: 'carpet' }, insure: { re: /seguro|tortuga/i, c: '#2f6b3a', w: '#eef0ea', f: 'terrazzo' }, miniBank: { re: /banco/i, c: '#0b3d5c', w: '#e8eef2', f: 'marble' }, lottery: { re: /loter/i, c: '#c0161b', w: '#f4efe2', f: 'terrazzo' },
};
const KIND_THEMES = { shop_food: ['market', 'fruteria', 'panaderia', 'cafe', 'pizza', 'tacos', 'pollo', 'helados'], shop_clothes: ['fashion', 'shoes', 'surf'], shop_laundry: ['laundry'], shop_tattoo: ['tattoo'], shop_bar: ['bar', 'cocktail'], shop_music: ['music'], shop_electronics: ['electro'], shop_pharmacy: ['pharmacy'], shop_books: ['books'], shop_salon: ['salon'], shop_flowers: ['flowers'], shop_hardware: ['hardware'], shop_arcade: ['arcade'], shop_optics: ['optics'], shop_office: ['insure'], shop_bank: ['miniBank'], shop_cafe: ['cafe'] };
function themeOf(door, rng) {
  const n = door.name || ''; if (THEMES[door.theme]) return door.theme;
  for (const k in THEMES) if (THEMES[k].re.test(n)) return k;
  const l = KIND_THEMES[door.kind]; if (l) return rng.pick(l);
  const s = (door.kind || '').replace('shop_', ''); if (THEMES[s]) return s; for (const k in THEMES) if (THEMES[k].re.test(s)) return k;
  return rng.pick(['market', 'cafe', 'books', 'hardware', 'fashion']);
}
const eat = (label, price, heal, desc, line) => ({ label, price, desc, act: (I) => { I.heal(heal); if (!/venda|botiqu|pastill|jarabe/i.test(label)) I.G.vida?.eat(heal); I.sfx('pickup'); if (line) I.say(null, line); } });
const GOODS = {
  market: [eat('Bocadillo de tortilla', 5, 25, 'Lleva cebolla. No se discute.'), eat('Mango Cola', 2, 10, 'Con burbujas y sin mango.'), eat('Botiquín de gasolinera', 25, 60, 'Dos tiritas y mucha actitud.')], kiosk: [eat('Bolsa de Churrito', 2, 8, 'Crujen antes de abrirla.'), eat('Mango Cola', 2, 10, 'Fría del todo por un lado.'), { label: 'Diario "El Faro"', price: 1, desc: 'Hoy: "La policía sigue una pista de croqueta".', act: (I) => I.say(null, '"El sospechoso viste camisa de flores". Medio país, vamos.') }],
  fruteria: [eat('Mango de verdad', 2, 15, 'El único de la ciudad. Los refrescos no saben de él.'), eat('Bolsa de naranjas', 4, 25, 'Vienen riñéndote por no comer fruta.'), eat('Sandía entera', 6, 40, 'Se come a dos manos y con babero.')], panaderia: [eat('Croissant', 2, 12, 'Más capas que un expediente judicial.'), eat('Barra recién hecha', 1, 8, 'Llega a casa sin la punta. Siempre.'), eat('Empanada', 5, 30, 'De atún, según la señora.')],
  cafe: [eat('Café con leche', 2, 8, 'Despierta a los muertos y a algún vivo.'), eat('Tostada entera', 3, 18, 'Tomate, aceite y paz interior.'), eat('Croqueta de la casa', 2, 15, 'No es la receta. Pero se acerca.', 'Cerca. Pero a esta le falta un secreto.')], pizza: [eat('Porción Margarita', 3, 20, 'Quema el paladar con cariño.'), eat('Erupción entera', 12, 60, 'Pica al entrar y al recordarla.')], pollo: [eat('Cubo prudente', 7, 40, 'Seis piezas. Cinco son alas.'), eat('Cubo sin frenos', 20, 100, 'Veinticuatro piezas y una servilleta.')],
  tacos: [eat('Tres al pastor', 4, 30, 'Con piña. Aquí la piña sí.'), eat('Salsa de la casa', 1, 5, 'Hay que firmar un papel.', 'Veo colores que no existen.')], helados: [eat('Cucurucho de mango', 3, 15, 'Se derrite a la velocidad de la luz.'), eat('Tarrina de croqueta', 4, 18, 'Es una prueba. Llevan cuatro años probando.', 'Me ha gustado. No se lo diré a nadie.')],
  fashion: [], shoes: [{ label: 'Betún exprés', price: 5, desc: 'Brillan más que tu futuro.', act: (I) => I.say(null, 'Me veo la cara en el zapato. No es buena noticia.') }], surf: [{ label: DECOR.surf, price: 180, deco: 'surf', desc: 'Para tu piso. Mojarla es opcional.' }], optics: [{ label: 'Graduarse la vista', price: 15, desc: 'Diez letras y una factura.', act: (I) => I.say(null, 'Veo perfectamente el precio. Era mejor antes.') }],
  hardware: [{ label: 'Chapuza de emergencia', price: 60, desc: 'Refuerzo casero para el chaleco (+35).', act: (I) => I.armor(35) }, { label: 'Un tornillo', price: 1, desc: 'El que te falta.', act: (I) => I.say(null, 'Todos dicen lo mismo cuando lo compro.') }], books: [{ label: '"Croquetas: una biografía"', price: 12, desc: '900 páginas. La bechamel no sale hasta la 400.', act: (I) => I.say(null, 'El asesino es el cuñado. Lo pone en la solapa.') }, { label: DECOR.cuadro, price: 220, deco: 'cuadro', desc: 'Para tu piso. Óleo, aceite y pan rallado.' }],
  laundry: [{ label: 'Lavado y plancha', price: 8, desc: 'La camisa sale igual. Tú, más digno.', act: (I) => { I.sfx('splash'); I.say(null, 'Huele a jabón y a decisiones nuevas.'); } }], tattoo: [{ label: 'Ancla en el hombro', price: 120, desc: 'Para que no te lleve la corriente.', act: (I) => I.tattoo('ancla') }, { label: '"Mamá" con corazón', price: 90, desc: 'Clásico. Mamá pedirá explicaciones.', act: (I) => I.tattoo('mamá') }, { label: 'Una croqueta', price: 60, desc: 'El tatuador llora de emoción.', act: (I) => I.tattoo('croqueta') }],
  bar: [eat('Caña Faro', 3, 6, 'Te guía a la siguiente.', 'Bien tirada. Como yo aquel martes.'), eat('Ración de bravas', 6, 30, 'Bravas de verdad: te miran mal.'), eat('Tapa del día', 2, 14, 'Es del día. No dicen de cuál.')], cocktail: [eat('Medusa Picante', 9, 10, 'Azul, con tentáculos de naranja.', 'Escuece y brilla. Justo lo que prometía.'), eat('Sol Rojo', 11, 15, 'Granadina, ron y arrepentimiento.')],
  music: [{ label: DECOR.guitarra, price: 260, deco: 'guitarra', desc: 'Para tu piso. Tres acordes incluidos.' }, { label: DECOR.disco, price: 190, deco: 'disco', desc: 'Para tu piso. Cara A y cara de pocos amigos.' }], electro: [{ label: DECOR.neon, price: 150, deco: 'neon', desc: 'Para tu piso. Zumba en la bemol.' }, { label: DECOR.arcade, price: 900, deco: 'arcade', desc: 'Para tu piso. Sube tú la máquina: no hay porte.' }, { label: 'Pilas', price: 3, desc: 'Siempre faltan. Ahora también.', act: (I) => I.say(null, 'Eran de las otras.') }],
  pharmacy: [eat('Vendas', 15, 35, 'Aprietan pero no ahogan.'), eat('Botiquín serio', 40, 100, 'Todo lo que un médico te daría gratis y con charla.'), eat('Jarabe "Ánimo"', 5, 10, 'Sabe a cereza y a infancia.', 'Diecinueve grados. El jarabe, digo.')], salon: [{ label: 'Corte clásico', price: 18, desc: 'Lo mismo, pero con conversación.', act: (I) => { I.heal(8); I.say(null, 'Me ha contado la vida de seis personas. Conozco a cuatro.'); } }],
  flowers: [{ label: DECOR.planta, price: 70, deco: 'planta', desc: 'Para tu piso. Bebe menos que tú.' }, { label: 'Ramo de disculpa', price: 20, desc: 'Sirve para casi todo.', act: (I) => I.say(null, 'Lo guardo. Seguro que hoy meto la pata.') }], arcade: [eat('Combo de recreativos', 4, 12, 'Palomitas y una Mango Cola tibia.')], insure: [{ label: 'Seguro a todo riesgo', price: 50, desc: 'Cubre tortugas, plagas y poco más. Chaleco de regalo (+25).', act: (I) => I.armor(25) }], miniBank: [{ label: 'Bolígrafo con cadena', price: 1, desc: 'La cadena no se vende.', act: (I) => I.say(null, 'Lo he robado y lo he pagado. Me hago mayor.') }], lottery: [],
};
const OUTFITS = [
  { id: 'flores', name: 'Camisa del sol rojo', desc: 'La de siempre. Ha cruzado más mares que tú.', price: 0 },
  { id: 'noche', name: 'Noche en el paseo', desc: 'Azul oscuro con palmeras de plata.', price: 90, shirt: ['#1a2447', 'palm', '#aab8d8'], jeans: '#6a7088', shoe: '#33343c' },
  { id: 'coral', name: 'Lino coral', desc: 'Se arruga con solo mirarla.', price: 70, shirt: ['#f08a6c', 'lines', '#ffd9c4'], jeans: '#fff0d8', shoe: '#e8c9a0' },
  { id: 'menta', name: 'Polo de menta', desc: 'Pareces de los que madrugan.', price: 60, shirt: ['#8fd6bd', 'plain', '#eafff6'], jeans: '#c9b48a', shoe: '#ffffff' },
  { id: 'negra', name: 'De negro riguroso', desc: 'Para atracos, bodas y las dos cosas.', price: 120, shirt: ['#1b1b20', 'plain', '#3a3a44'], jeans: '#4a4a56', shoe: '#2a2a2a' },
  { id: 'mango', name: 'Edición Mango Cola', desc: 'Regalo por 200 chapas. O por dinero.', price: 45, shirt: ['#ff9a1f', 'dots', '#d62839'], jeans: '#8fa8d8', shoe: '#ffd0a0' },
  { id: 'domingo', name: 'Domingo de regatas', desc: 'Rayas marineras y cero barcos.', price: 85, shirt: ['#f4f1ea', 'hstripes', '#23407a'], jeans: '#f0ece0', shoe: '#8a5a34' },
];

function shop(K, ctx) {
  const r = K.rng, th = themeOf(ctx.door, r), T = THEMES[th], m0 = r.chance(0.5) ? 1 : -1, m = ctx.door.bay === 'l' ? -1 : ctx.door.bay === 'r' ? 1 : m0, P = new Plan(K, m), dark = ['tattoo', 'bar', 'cocktail', 'arcade'].includes(th), bay = ctx.door.bay, big = ['market', 'bar', 'cocktail', 'arcade', 'fashion', 'laundry', 'cafe'].includes(th), name = ctx.door.name || 'Tienda';
  const R = { ...P.ext(-3.9, big ? 5.4 : 4.6), d: big ? 9.6 : 8.2, h: 3.3, floor: th === 'arcade' ? st('#3a2468', 'dots', 1) : th === 'tattoo' ? st('#d8d4cc', 'checker', 0.2) : FLOORS[T.f], wall: st(T.w, th === 'bar' ? 'slats' : th === 'cocktail' ? 'fans' : 'plaster', 0.9), wallB: st(dark ? T.w : T.c, th === 'bar' ? 'brick' : ['pharmacy', 'laundry', 'pollo', 'tacos', 'pizza'].includes(th) ? 'subway' : 'plaster', 0.6), ceil: dark ? st('#2a2026', 'plaster', 0.9) : st('#f6f3ec', th === 'market' || th === 'electro' || th === 'pharmacy' ? 'panels' : 'plaster', 0.9), crown: dark ? '#2a1a16' : '#f4efe4', skirt: shadeHex(T.c, 0.8), door: { kind: 'shop', frame: '#3a3f46' }, doorW: 1.05, doorH: 2.2 };
  R.win = P.win([{ side: 'F', at: big ? 3.1 : 2.7, w: big ? 3.6 : 3.0, h: 2.0, y: 0.5, view: 'street', frame: '#3a3f46', nx: 2, ny: 1, sill: 0 }, { side: 'F', at: -2.3, w: 2.2, h: 2.0, y: 0.5, view: 'street', frame: '#3a3f46', nx: 1, ny: 1, sill: 0 }]);
  if (bay === 'l' || bay === 'r') R.win = P.win([{ side: 'F', at: 1.95, w: 2.6, h: 2.6, y: 0.4, view: 'street', frame: '#3a3f46', nx: 2, ny: 1, sill: 0 }]);
  K.shell(R); const D = R.d, X = big ? 5.4 : 4.6, H = R.h;
  const sell = () => (I) => I.shop(name.toUpperCase(), th, th === 'fashion' ? 'outfits' : null);
  const clerk = (o = {}) => ({ arch: 'casual', look: { shirt: T.c, longSleeve: false, sleeve: true, hat: null, bag: false, dress: false }, name: o.name || 'Dependiente', lines: TXT.clerk[th] || TXT.clerk.any, idle: 'look', role: 'clerk', ...o });
  const client = (x, z, h, o = {}) => { if (r.chance(o.p ?? 0.6)) K.ped(x * m, z, h * m, { arch: r.pick(['casual', 'tourist', 'business', 'elder']), idle: r.pick(['look', 'stand', 'phone']), name: 'Cliente', lines: TXT.client, ...o }); };
  const lights = (n = 2, c = '#ffe9cc') => { for (let i = 0; i < n; i++) K.lamp((i & 1 ? 1.9 : -1.2) * m, H - 0.6, D * (i + 0.6) / n, c, 13, 11); };
  // display behind the shop window
  const display = (fn) => { for (const [x, w] of bay === 'l' || bay === 'r' ? [[1.95, 2.5]] : [[big ? 3.1 : 2.7, big ? 3.6 : 3], [-2.3, 2.2]]) P.at(x, 0.45, 0, () => { K.box(0, 0, 0, w, 0.45, 0.6, st(shadeHex(T.c, 0.9), 'plain', 0.4), 0.01); K.col(0, 0, w, 0.6, 0.6); K.at(0, 0.45, 0, 0, () => fn(w)); }); };
  const counterBack = (o = {}) => P.at(o.x ?? 0.4, D - 1.75, Math.PI, () => F.counter(K, { w: o.w || 2.8, c: o.c || '#a2683c', st: o.st, use: sell(), clerk: clerk(o.clerk), label: o.label || 'comprar', h: o.h, tillX: o.tillX, cx: o.cx }));

  if (['market', 'fruteria', 'kiosk', 'hardware', 'books'].includes(th)) {
    const rows = { market: ['r_cans', 'r_boxes', 'r_jars', 'r_snacks', 'r_bottles'], fruteria: ['r_jars', 'r_bottles', 'r_snacks'], kiosk: ['r_snacks', 'r_books', 'r_boxes'], hardware: ['r_tools', 'r_paint', 'r_tools', 'r_paint'], books: ['r_books'] }[th];
    if (th === 'books') { for (const z of [2.4, 4.0]) P.at(2.6, z, 0, () => { F.shelf(K, { w: 2.2, h: 1.5, gap: 0.12, deep: 2 }); K.at(0, 0, 0, Math.PI, () => F.shelf(K, { w: 2.2, h: 1.5, gap: 0.12 })); }); P.wall('R', 2.4, () => F.shelf(K, { w: 2.0, h: 2.6, gap: 0.05 })); P.wall('R', 4.5, () => F.shelf(K, { w: 2.0, h: 2.6, gap: 0.05 })); P.wall('L', 6.2, () => F.shelf(K, { w: 2.0, h: 2.6, gap: 0.1 })); P.at(-1.9, 1.7, 0.6, () => F.armchair(K, { c: '#7a4a3a', t: 'leather' })); P.at(-2.9, 1.0, 0, () => F.floorLamp(K, { lamp: 6 })); F.rug(K, -1.7 * m, 2.4, 1.8, 2.2, 'persian', '#7a2f35'); P.wall('L', 3.2, () => F.picture(K, 'a_gato', 1.7, 0.8)); P.at(-1.75, 2.2, 0.8, () => K.at(0, 0.02, 0, 0, () => F.cat(K, '#3a3340'))); }
    else { for (let i = 0; i < (big ? 3 : 2); i++) P.at(big ? 2.7 : 2.3, 2.3 + i * 1.75, 0, () => F.gondola(K, big ? 3.0 : 2.4, rows, { band: T.c })); if (th === 'hardware') { P.wall('R', 3.0, () => { F.toolwall(K, 3.4, 1.5, 0.95); F.goods(K, 'r_paint', 0, 0.05, 0.05, 3.2, 0.32, 0.4, 3); K.col(0, 0.2, 3.4, 0.4, 0.6); }); P.wall('B', 3.2, () => F.shelf(K, { w: 1.6, rows, metal: 1 })); } else { P.wall('R', 3.6, () => F.coldCase(K, 3.2, { sign: 'p_mango' })); P.wall('L', D - 1.4, () => F.shelf(K, { w: 1.8, rows, metal: 1, h: 2.2 })); } }
    if (th === 'fruteria') { for (const [x, z] of [[-1.7, 4.9], [-1.7, 3.6]]) P.at(x, z, 0, () => { K.shade(0, 0, 1.3, 0.9); K.box(0, 0, 0, 1.3, 0.55, 0.9, st('#a07a4a', 'crate', 0.9), 0.01); K.col(0, 0, 1.3, 0.9, 0.8); for (let i = 0; i < 2; i++) { const c = r.pick([['#ff9f1c', 1], ['#e63946', 1], ['#8ac926', 1], ['#ffd23f', 1.7], ['#6a4c93', 0.7]]); K.at(-0.32 + i * 0.64, 0.55, 0, 0, () => { K.box(0, 0, 0, 0.6, 0.08, 0.82, wood('#c9a070')); for (let q = 0; q < 24; q++) K.ball(-0.22 + (q % 4) * 0.147 + r() * 0.02, 0.11 + (q >= 20 ? 0.08 : 0), -0.32 + (q >> 2) * 0.13, 0.066, st(shadeHex(c[0], 0.9 + r() * 0.2), 'plain', 0.35), 0.95, 7); }); } }); P.at(3.9, 1.4, 0, () => { for (let i = 0; i < 4; i++) K.ball((i % 2) * 0.42 - 0.2, 0.2 + (i >> 1) * 0.32, (i & 1) * 0.12, 0.2, st('#2f7a3c', 'stripes', 0.3, { s: 4 }), 0.92, 12, 1.15); K.shade(0, 0, 0.9, 0.5); K.col(0, 0, 0.9, 0.5, 0.7); }); }
    if (th === 'kiosk') P.wall('L', 2.2, () => { K.box(0, 0.6, 0.02, 1.8, 1.5, 0.03, wood('#c9a070')); for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) K.at(-0.75 + i * 0.3, 0.8 + j * 0.48, 0.05, 0, () => K.pic(r.pick(['p_film1', 'p_surf', 'p_medusa', 'p_vuelo', 'p_mango', 'p_banda', 'p_domino', 'a_flam']), 0, 0, 0, 0.26, 0.36), -0.14); }); else if (th === 'market') { P.wall('L', 2.6, () => F.vending(K)); P.wall('L', 4.4, () => { F.picture(K, 'n_normas', 1.8, 0.6, '#fff'); K.shade(0, 0.3, 0.7, 0.6); K.box(0, 0, 0.3, 0.5, 1.3, 0.4, lac('#0b3d5c'), 0.03); K.pic('x_cajero', 0, 1.05, 0.505, 0.36, 0.3, { e: 1.3 }); K.col(0, 0.3, 0.5, 0.5, 1.3); K.use(0, 0.95, 'consultar el saldo', (I) => I.say(null, I.pick(TXT.atm))); }); }
    counterBack({ x: big ? -1.0 : -1.2, w: 2.4 }); P.wall('B', -1.2, () => { F.shelf(K, { w: 2.2, h: 2.2, rows: th === 'hardware' ? ['r_paint'] : th === 'books' ? ['r_books'] : ['r_liquor', 'r_meds', 'r_snacks'], n: 5, deep: 2 }); }); for (const z of [2.6, 5.4]) for (const x of [-1.6, 2.6]) F.strip(K, x * m, z, 1.6, 0.18, { lamp: (x > 0) === (z > 4) ? 13 : 0 }); client(0.6, 3.6, 1.4, { route: [[0.4, 3.2, 1.5, 'browse'], [0.4, 5.0, 1.5, 'browse'], [-0.4, D - 3.0, 0, 'queue', 9]].map(([x, z, h, i, s]) => [x * m, z, h * m, i, s]) }); client(1.0, 5.8, 1.2, { p: 0.4 }); K.lamp(-1.2 * m, 2.5, D - 1.2, '#ffe2b8', 8, 7);
  } else if (['cafe', 'pizza', 'pollo', 'tacos', 'helados', 'panaderia'].includes(th)) {
    const cx = big ? 1.4 : 0.9, W0 = 3.6; P.at(cx, D - 1.9, Math.PI, () => { // glass display counter
      K.shade(0, 0, W0, 0.7, 0.6); K.box(0, 0, 0, W0, 0.62, 0.66, st(T.c, th === 'cafe' ? 'slats' : 'subway', 0.4), 0.01); K.box(0, 0.62, 0, W0, 0.03, 0.66, WHITE); K.box(0, 1.12, -0.1, W0, 0.04, 0.46, st('#f1ece2', 'marble', 0.2)); for (const e of [-1, 0, 1]) K.box(e * (W0 / 2 - 0.02), 0.65, 0, 0.03, 0.47, 0.6, CHROME);
      for (let i = 0; i < 7; i++) K.at(-W0 / 2 + 0.3 + i * 0.5, 0.65, 0.02, 0, () => { if (th === 'helados') { K.box(0, 0, 0, 0.4, 0.1, 0.42, CHROME, 0.02); K.ball(0, 0.09, 0, 0.18, st(['#ffb11f', '#ffffff', '#ffd23f', '#f7e6b0', '#5a3320', '#ff7aa2', '#c98532'][i], 'leather', 0.8), 0.5, 12, 1.05); } else if (th === 'pizza') { K.cyl(0, 0, 0, 0.2, 0.02, STEEL, 0.2, 18); K.flat('l_tarta', 0, 0.026, 0, 0.36, 0.36, i); } else if (th === 'panaderia') { if (i % 3 === 0) for (let q = 0; q < 4; q++) K.at(-0.14 + q * 0.09, 0.05, 0, 0.1, () => K.ball(0, 0, 0, 0.045, st('#d9a05a', 'carpet'), 1, 8, 4.4)); else if (i % 3 === 1) for (let q = 0; q < 6; q++) K.at(-0.12 + (q % 3) * 0.13, 0.03, -0.1 + (q >> 1 & 1) * 0.18, q, () => K.ball(0, 0, 0, 0.04, st('#c9803a', 'carpet'), 0.8, 7, 1.7)); else { K.cyl(0, 0, 0, 0.16, 0.02, PORC, 0.18, 16); K.cyl(0, 0.02, 0, 0.13, 0.1, st('#f7d9e0', 'plain', 0.5), 0.13, 16); for (let q = 0; q < 6; q++) K.ball(Math.cos(q) * 0.09, 0.14, Math.sin(q) * 0.09, 0.022, '#d62839', 1, 6); } } else { K.cyl(0, 0, 0, 0.15, 0.015, PORC, 0.19, 16); for (let q = 0; q < 8; q++) F.croqueta(K, Math.cos(q * 0.9) * 0.1, 0.015 + (q > 5 ? 0.03 : 0), Math.sin(q * 0.9) * 0.1); } });
      K.box(0, 1.09, 0.1, W0 - 0.1, 0.015, 0.03, st('#ffe6b8', 'plain', 1, { e: 2.6 })); K.glass([-W0 / 2, 0.65, 0.33], [W0 / 2, 0.65, 0.33], [W0 / 2, 1.13, 0.14], [-W0 / 2, 1.13, 0.14], '#dff0f4', 0.05); K.at(W0 * 0.36, 1.16, -0.12, 0, () => F.till(K)); K.col(0, 0, W0, 0.72, 1.15); K.ped(-0.5, -0.8, 0, clerk({ look: { shirt: '#f4f1ea', hat: 'cap', hatCol: T.c, sleeve: true, dress: false }, name: { cafe: 'Barista', pizza: 'Pizzero', pollo: 'Encargada', tacos: 'Taquero', helados: 'Heladera', panaderia: 'Panadera' }[th] })); K.use(-0.4, 0.95, 'pedir algo', sell(), { r: 1.4, pri: 1 }); });
    P.wall('B', cx, () => { F.kitchen(K, { u: th === 'cafe' || th === 'panaderia' || th === 'helados' ? ['door', 'drawers', 'sink', 'door', 'drawers'] : ['hob', 'drawers', 'sink', 'hob', 'door'], c: '#b8c0c6', ct: 'brushed', top: '#c9ced2', topT: 'brushed', upper: 0, splash: '#ffffff', hood: 0 }); const mn = { cafe: 'n_precios', pizza: 'n_pizza', pollo: 'n_pollo', tacos: 'n_tacos', helados: 'n_helado', panaderia: 'n_precios' }[th]; for (const [x, n] of [[-0.95, mn], [0.95, th === 'cafe' ? 'n_precios' : mn]]) if (x < 0 || th !== 'cafe') F.sign(K, n, 2.25, 1.5, 0.75); if (th === 'cafe') { K.at(0.9, 0, 0, 0, () => { F.neon(K, 's_neoncafe', 0.5, 2.3, 0, 1.2, '#ffb347', 0.5); K.box(0, 0.9, 0.3, 0.8, 0.44, 0.44, lac('#c0392b'), 0.04); K.box(0, 1.34, 0.3, 0.76, 0.03, 0.4, CHROME); for (let i = 0; i < 5; i++) K.at(-0.3 + i * 0.15, 1.37, 0.3, 0, () => K.cyl(0, 0, 0, 0.035, 0.05, PORC, 0.045, 10)); for (const q of [-0.2, 0.2]) K.rod([q, 1.12, 0.52], [q, 1.1, 0.64], 0.018, BLACK); }); } });
    if (th === 'pizza') P.wall('B', -2.4, () => { K.shade(0, 0.7, 1.8, 1.4); K.box(0, 0, 0.7, 1.9, 0.95, 1.4, st('#b5583f', 'brick', 0.9), 0.01); K.at(0, 0.95, 0.7, 0, () => K.ball(0, 0, 0, 0.92, st('#d9c2a0', 'plaster', 0.9), 0.8, 18, 0.78)); K.at(0, 0.98, 1.37, 0, () => { K.box(0, 0, 0, 0.8, 0.45, 0.12, st('#2a1410', 'plain', 1)); K.box(0, 0.02, 0.055, 0.66, 0.32, 0.02, st('#ff7a2a', 'concrete', 1, { e: 2.4 })); K.box(0, 0.45, 0.02, 0.95, 0.12, 0.14, st('#b5583f', 'brick', 0.9), 0.01); }); K.cyl(0, 1.6, 0.5, 0.18, 1.7, st('#b5583f', 'brick', 0.9), 0.18, 12); K.glow(0, 0.02, 2.0, 1.4, '#ff8a3a', 0.5); K.col(0, 0.7, 1.9, 1.4, 1.7); K.lamp(0, 1.3, 1.9, '#ff8a3a', 5, 5); });
    if (th === 'tacos') P.wall('B', -2.4, () => { K.shade(0, 0.4, 0.9, 0.7); K.box(0, 0, 0.4, 0.9, 0.9, 0.7, STEEL, 0.02); K.box(0, 0.9, 0.12, 0.6, 0.9, 0.1, st('#ff6a2a', 'corrug', 1, { e: 1.6 })); K.part(0, 0.95, 0.42, 0, (Q) => { Q.lathe(0, 0, 0, [[0.1, 0], [0.2, 0.2], [0.23, 0.5], [0.16, 0.75], [0.02, 0.8]], st('#a5562a', 'leather', 0.5), 12); Q.cyl(0, 0.76, 0, 0.07, 0.12, lac('#ffd23f'), 0.06, 8); }, (o, t) => { o.rotation.y = t * 1.2; }); K.col(0, 0.4, 0.9, 0.75, 1.7); });
    const seats = big ? [[-2.3, 2.4], [-2.3, 4.6], [2.0, 2.3], [3.9, 2.6], [1.8, 4.7], [3.9, 4.9]] : [[-2.4, 2.2], [-2.4, 4.3], [2.0, 2.3], [3.4, 4.1]]; seats.forEach(([x, z], i) => P.at(x, z, r() * 0.5, () => { F.table(K, { w: 0.78, d: 0.78, round: 1, c: r.pick(['#e9dcc4', '#b98a58']), leg: BLACK }); const n = 2 + (i % 2); for (let q = 0; q < n; q++) K.at(Math.sin(q * TAU / n) * 0.68, 0, Math.cos(q * TAU / n) * 0.68, q * TAU / n + Math.PI, () => F.chair(K, { k: th === 'pollo' || th === 'helados' ? 'plastic' : 'cafe', seat: T.c, st: BLACK })); K.at(0, 0.76, 0, 0, () => { F.item(K, 'mug'); K.at(0.18, 0, 0.1, 0, () => F.item(K, r.pick(['plate', 'glass', 'can']))); }); if (r.chance(0.5)) K.ped(Math.sin(TAU / n) * 0.68, Math.cos(TAU / n) * 0.68, TAU / n + Math.PI, { arch: r.pick(['casual', 'tourist', 'elder']), idle: 'sit', pose: 'sitDine', seat: 0, name: 'Cliente', lines: TXT.diner }); }));
    P.wall('L', 3.4, () => { F.picture(K, { cafe: 'a_mar', pizza: 'p_film1', pollo: 'p_mango', tacos: 'a_flam', helados: 'p_surf', panaderia: 'a_croqueta' }[th], 1.8, 1.2); }); P.wall('R', 3.3, () => F.picture(K, { cafe: 'p_banda', pizza: 'p_faro', pollo: 'n_normas', tacos: 'p_sol', helados: 'a_flam', panaderia: 'a_abuela' }[th], 1.75, 0.8)); P.wall('L', D - 1.0, () => F.coldCase(K, 1.6)); P.wall('R', 0.7, () => F.plant(K, { k: 'monstera', s: 1.1 }), 0, 0.4);
    for (const [x, z] of [[-2.3, 3.4], [2.8, 3.4]]) F.pendant(K, x * m, z, { k: 'cone', c: T.c, y: 2.35, lamp: 10 }); for (const e of [-1, 0, 1]) F.pendant(K, (cx + e * 1.1) * m, D - 1.9, { k: 'cone', c: shadeHex(T.c, 1.1), y: 2.15, lamp: e ? 0 : 9 }); K.lamp(cx * m, 2.7, D - 0.9, '#fff0d8', 7, 7);
  } else if (['fashion', 'shoes', 'surf', 'optics'].includes(th)) {
    display((w) => { if (th === 'fashion') for (const q of [-0.8, 0.2, 1.0]) { if (Math.abs(q) < w / 2 - 0.2) K.at(q, 0, 0, Math.PI + 0.2, () => F.mannequin(K, r.pick(HAWAII_C), r.pick(['#2b2d42', '#f4efe2', '#c9b48a']), r.pick(['leaves', 'stripes', 'dots']))); } else F.goods(K, th === 'shoes' ? 'r_shoes' : 'r_books', 0, 0, -0.15, w - 0.3, 0.2, 0.3, 2); });
    if (th === 'shoes') { for (const z of [2.3, 4.4]) P.wall('R', z, () => F.shelf(K, { w: 2.0, h: 2.3, n: 7, rows: ['r_shoes'], gh: 0.2, c: '#e9dcc4', deep: 2 })); P.wall('L', 3.4, () => F.shelf(K, { w: 3.2, h: 2.3, n: 7, rows: ['r_shoes'], gh: 0.2, c: '#e9dcc4' })); P.at(1.6, 3.4, 0, () => { F.bench(K, 1.8, T.c); K.at(0, 0, 0, Math.PI, () => F.bench(K, 1.8, T.c, { use: 0 })); }); }
    else if (th === 'surf') { for (let i = 0; i < 6; i++) P.wall('R', 1.4 + i * 0.75, () => F.surfboard(K, C_POP[i], C_POP[(i + 4) % 10])); P.wall('R', 3.3, () => K.col(0, 0.2, 4.6, 0.4, 1)); P.wall('L', 2.8, () => F.hangers(K, 2.6, 14, { stand: 1, cs: HAWAII_C })); P.at(1.9, 3.6, 0, () => { K.shade(0, 0, 1.6, 1.0); K.box(0, 0, 0, 1.6, 0.7, 1.0, wood('#c9a070'), 0.02); for (let i = 0; i < 6; i++) K.box(-0.5 + (i % 3) * 0.5, 0.7, -0.22 + (i > 2 ? 0.44 : 0), 0.36, 0.07 + (i % 3) * 0.03, 0.3, cloth(C_POP[i], 'leaves'), 0.02); K.col(0, 0, 1.6, 1, 0.8); }); P.wall('L', 5.4, () => F.picture(K, 'p_surf', 1.8, 0.9)); }
    else if (th === 'optics') { for (const s of ['L', 'R']) P.wall(s, 3.2, () => { K.box(0, 0.5, 0.05, 3.2, 2.0, 0.1, st('#ffffff', 'plain', 0.4), 0.01); for (let j = 0; j < 5; j++) { K.box(0, 0.72 + j * 0.34, 0.13, 3.0, 0.015, 0.1, st('#dff2ff', 'plain', 0.3, { e: 0.8 })); for (let i = 0; i < 10; i++) K.at(-1.35 + i * 0.3, 0.75 + j * 0.34, 0.14, 0, () => { const c = lac(C_POP[(i * 3 + j) % 10]); for (const q of [-0.035, 0.035]) K.box(q, 0, 0, 0.055, 0.04, 0.012, c, 0.004); K.box(0, 0.022, 0, 0.02, 0.008, 0.01, c); }); } }); P.wall('B', 3.0, () => F.picture(K, 'p_letras', 1.7, 0.8, '#fff', { e: 0.5 })); P.at(1.8, 3.6, 0, () => { F.table(K, { w: 1.0, d: 0.6, c: '#e9e4da' }); for (const s of [-1, 1]) K.at(0, 0, s * 0.6, s > 0 ? Math.PI : 0, () => F.chair(K, { k: 'plastic', seat: '#22252b' })); K.at(0, 0.76, 0, 0, () => { F.mirror(K, 0.24, 0.3, 0.34, BLACK); }); }); P.at(-1.7, 3.0, 0, () => { K.shade(0, 0, 1.2, 0.8); K.box(0, 0, 0, 1.2, 0.95, 0.7, st('#e9e4da', 'plain', 0.3), 0.02); K.box(0, 0.95, 0, 1.1, 0.02, 0.6, st('#dff2ff', 'plain', 0.4, { e: 0.6 })); for (let i = 0; i < 8; i++) K.at(-0.42 + (i % 4) * 0.28, 0.98, i > 3 ? 0.14 : -0.14, 0.3, () => { const c = lac(C_POP[i]); for (const q of [-0.035, 0.035]) K.box(q, 0, 0, 0.055, 0.04, 0.012, c, 0.004); K.box(0, 0.022, 0, 0.02, 0.008, 0.01, c); }); K.col(0, 0, 1.2, 0.7, 1.0); }); F.rug(K, 1.8 * m, 3.6, 2.0, 2.4, 'rugA', '#4a6a7a'); }
    else { P.wall('L', 3.2, () => F.hangers(K, 3.4, 20)); P.wall('R', 3.0, () => F.hangers(K, 2.6, 15, { cs: ['#f4efe2', '#2b2d42', '#c9b48a', '#8ecae6', '#e76f51'] })); P.at(1.6, 3.9, 0, () => { K.shade(0, 0, 1.9, 1.1); K.box(0, 0, 0, 1.9, 0.72, 1.1, wood('#e0c8a0'), 0.02); for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) K.box(-0.68 + (i % 4) * 0.45, 0.72 + j * 0.05, -0.25 + (i > 3 ? 0.5 : 0), 0.34, 0.045, 0.36, cloth(C_POP[(i + j * 3) % 10], r.pick(['fabric', 'stripes', 'leaves'])), 0.018); K.col(0, 0, 1.9, 1.1, 0.8); }); for (const x of [3.6, 4.6]) P.wall('B', x, () => { K.rod([-0.45, 2.15, 0.9], [0.45, 2.15, 0.9], 0.014, GOLD); K.drape(-0.05, 0.1, 0.9, 0.85, 2.05, cloth(T.c)); K.box(0.47, 0, 0.45, 0.05, 2.2, 0.9, WHITE); K.col(0, 0.45, 0.95, 0.9, 2.2); }); P.wall('R', 5.6, () => { K.shadeWall(0, 1.1, 0.9, 2.0); F.mirror(K, 1.15, 0.95, 2.0); K.use(0, 0.9, 'probarte ropa', (I) => I.wardrobe(1)); }); F.rug(K, 1.6 * m, 3.9, 3.2, 2.4, 'rugB', T.c); }
    counterBack({ x: -1.1, w: 2.2, c: '#e0c8a0' }); P.wall('B', -1.1, () => { F.sign(K, 's_neonab', 2.45, 1.1, 1.3); K.glowWall(0, 2.4, 0.013, 1.3, '#ff5fae', 0.4); F.picture(K, 'p_sol', 1.55, 0.6); }); lights(3); for (const [x, z] of [[-2, 2], [0, 3], [2, 2.2], [2.4, 4.6], [-2, 4.4], [0, 5.2]]) F.spot(K, x * m, z); client(0.4, 3.4, 1.2);
  } else if (th === 'laundry') {
    for (let i = 0; i < 6; i++) P.wall('L', 1.7 + i * 0.7, () => { F.washer(K, { spin: i % 2 === 0, h: 0.92 }); K.at(0, 0.92, 0, 0, () => { K.box(0, 0, 0.32, 0.66, 0.92, 0.62, lac('#dfe8ee'), 0.02); K.at(0, 0.46, 0.63, 0, () => K.cyl(0, 0, 0, 0.23, 0.02, st('#22323c', 'plain', 0.08), 0.23, 18), Math.PI / 2); K.box(0, 0.8, 0.636, 0.4, 0.05, 0.004, st('#ffb347', 'plain', 1, { e: 1 })); }); K.col(0, 0.33, 0.7, 0.66, 1.84, 0, { plan: 1 }); }); P.wall('L', 3.4, () => K.use(0, 1.2, 'poner una lavadora', (I) => I.shop(name.toUpperCase(), 'laundry')));
    P.at(0.9, 4.4, 0, () => { F.bench(K, 2.4, '#ff8a3d', { t: 'plain' }); K.at(0, 0, 0, Math.PI, () => F.bench(K, 2.4, '#ff8a3d', { t: 'plain' })); }); P.at(1.4, 6.8, 0, () => { F.table(K, { w: 2.2, d: 0.9, c: '#dfe8ee' }); for (let i = 0; i < 4; i++) K.box(-0.7 + i * 0.45, 0.76, 0, 0.34, 0.08 + i * 0.05, 0.3, cloth(C_POP[i * 2], 'fabric'), 0.02); }); P.wall('R', 2.4, () => F.vending(K, { c: '#2f6fb0' })); P.wall('R', 4.2, () => { F.picture(K, 'n_normas', 1.7, 0.8, '#1d5fa8'); }); P.at(-2.9, 5.6, 0.3, () => { K.box(0, 0.3, 0, 0.7, 0.45, 0.5, st('#c9d2d8', 'pegs', 0.6), 0.02); K.box(0, 0.7, 0, 0.6, 0.16, 0.42, cloth('#f15bb5', 'dots'), 0.06); for (const a of [-1, 1]) for (const b of [-1, 1]) { K.rod([a * 0.3, 0.05, b * 0.2], [a * 0.3, 0.3, b * 0.2], 0.012, CHROME); K.ball(a * 0.3, 0.04, b * 0.2, 0.04, BLACK, 1, 6); } K.shade(0, 0, 0.7, 0.5); K.col(0, 0, 0.7, 0.5, 0.8); }); counterBack({ x: -1.6, w: 1.8 }); P.wall('B', 2.6, () => { F.shelf(K, { w: 2.4, rows: ['r_bottles', 'r_boxes'], metal: 1 }); }); for (const z of [2.6, 5.4]) for (const x of [-1.4, 2.4]) F.strip(K, x * m, z, 1.6, 0.18, { lamp: (x > 0) === (z > 4) ? 14 : 8 }); P.at(0.5, 4.75, 0, () => K.ped(0, 0, 0, { arch: 'elder', idle: 'sit', seat: 0, name: 'Señora de los calcetines', lines: TXT.laundry }));
  } else if (th === 'tattoo') {
    P.at(1.7, 4.6, Math.PI / 2, () => { K.shade(0, 0, 0.8, 1.9, 0.6); K.cyl(0, 0, 0, 0.32, 0.05, CHROME, 0.3, 16); K.cyl(0, 0.05, 0, 0.08, 0.4, CHROME, 0.08, 10); K.box(0, 0.45, 0.25, 0.66, 0.14, 1.2, st('#8a1c1c', 'leather', 0.35), 0.05); K.at(0, 0.56, -0.38, 0, () => K.box(0, 0, 0, 0.62, 0.75, 0.13, st('#8a1c1c', 'leather', 0.35), 0.05), -0.75); K.col(0, 0, 0.75, 1.7, 0.7); K.use(-0.9, 0.2, 'hacerte un tatuaje', (I) => I.shop(name.toUpperCase(), 'tattoo'), { r: 1.2 }); K.ped(0.75, 0.3, -Math.PI / 2, { arch: 'party', look: { shirt: '#111111', sleeve: false, dress: false, hairStyle: 'N', pants: '#25262b' }, name: 'El Tinta', lines: TXT.clerk.tattoo, idle: 'look' }); }); K.lamp(1.7 * m, 2.5, 4.4, '#fff0dc', 14, 8); K.glow(1.7 * m, 0.02, 4.6, 1.8, '#ffe9cc', 0.2);
    P.wall('L', 3.4, () => { for (let i = 0; i < 4; i++) K.at(-1.5 + i * 1.0, 0, 0, 0, () => F.picture(K, 'p_anat', 1.75, 0.8, '#111')); }); P.wall('R', 2.4, () => { F.bench(K, 2.0, '#1c1c22'); F.neon(K, 's_medusa', 0, 2.1, 0, 0.9, '#ff3d9b', 0.7); }); P.at(-2.3, 3.1, 0.4, () => { F.rug(K, 0, 0, 2.2, 2.0, 'persian', '#6a1f2a'); F.coffee(K, { stuff: 4, c: '#54362a' }); }); P.wall('R', 5.0, () => { F.shelf(K, { w: 1.6, rows: ['r_bottles', 'r_books', 'r_jars'], gap: 0.3, c: '#1c1c22' }); }); P.wall('B', 2.4, () => { F.kitchen(K, { u: ['door', 'sink', 'drawers'], c: '#8a1c1c', upper: 0, splash: '#2a2a30' }); F.goods(K, 'r_bottles', 0, 0.94, 0.05, 1.6, 0.26, 0.2, 2); F.mirror(K, 1.9, 1.6, 0.9, BLACK); }); counterBack({ x: -1.8, w: 1.8, c: '#3b2114' }); P.wall('B', -1.8, () => F.picture(K, 'p_banda', 1.9, 0.7)); K.lamp(-1.8 * m, 2.4, 5.6, '#ff7aa8', 8, 7); K.lamp(-2.2 * m, 2.5, 2.4, '#ffd0a0', 7, 7); for (const [x, z] of [[-1.8, 5.6], [-2, 2.4], [1.7, 4.6]]) F.spot(K, x * m, z);
  } else if (th === 'bar' || th === 'cocktail') {
    const ck = th === 'cocktail', ne = ck ? '#ff4fd0' : '#ffa24a'; P.at(1.2, D - 1.95, Math.PI, () => { F.bar(K, 4.6, { c: ck ? '#2a0f3a' : '#5a2f1c', top: ck ? '#1a0a26' : '#3a1c10', sc: T.c }); K.ped(-0.4, -0.72, 0, clerk({ look: { shirt: ck ? '#1c1c22' : '#f4f1ea', longSleeve: true, dress: false }, name: ck ? 'Barman' : 'Paco del Ancla' })); K.use(0.3, 1.2, 'pedir en la barra', sell(), { r: 1.6, pri: 1 }); for (let i = 0; i < 2; i++) if (r.chance(0.75)) K.ped(-1.85 + i * 3, 0.78, Math.PI, { arch: r.pick(['casual', 'elder', 'party']), idle: 'sit', seat: 0.36, name: 'Parroquiano', lines: TXT.barfly }); if (ck) K.B4([-2.3, 0.1, 0.33], [2.3, 0.1, 0.33], [2.3, 0.9, 0.33], [-2.3, 0.9, 0.33], '#ff4fd0', 3, 0.7, 0, 0, [-0.2, 0, 0.2, 0, 0.2, 1, -0.2, 1]); }); P.wall('B', 1.2, () => F.backbar(K, 4.4, { c: ck ? '#2a0f3a' : '#5a2f1c', neon: ne }));
    if (!ck) { P.at(3.2, 3.0, 0.0, () => F.billiard(K)); F.pendant(K, 3.2 * m, 3.0, { k: 'cone', c: '#1f6a4a', y: 1.95, lamp: 10, dist: 7 }); P.wall('L', 5.4, () => { K.pic('l_diana', 0, 1.73, 0.05, 0.5, 0.5); K.box(0, 1.35, 0.015, 0.8, 0.8, 0.02, wood('#3b2114')); K.rod([0.05, 1.8, 0.05], [0.07, 1.84, 0.2], 0.008, '#d62839', 5); K.use(0, 1.6, 'lanzar un dardo', (I) => { I.sfx('empty'); I.say(null, I.pick(TXT.darts)); }); }); P.wall('R', 5.0, () => F.jukebox(K)); P.wall('R', 2.6, () => { F.picture(K, 'n_bar', 1.9, 1.2); }); P.wall('L', 1.3, () => F.picture(K, 'p_domino', 1.75, 0.65)); P.wall('L', 3.4, () => F.neon(K, 's_neonsol', 0, 2.1, 0, 1.2, '#ff7a3d', 0.6)); }
    else { P.wall('L', 3.2, () => { K.shade(0, 0.4, 3.6, 0.8); K.box(0, 0.05, 0.35, 3.6, 0.4, 0.7, st('#7a2a9a', 'quilt', 0.8), 0.05); K.box(0, 0.4, 0.1, 3.6, 0.7, 0.2, st('#7a2a9a', 'quilt', 0.8), 0.06); K.col(0, 0.36, 3.6, 0.72, 1); F.neon(K, 's_medusa', 0, 2.05, 0, 1.0, '#ff3d9b', 0.9); }); for (const z of [2.2, 4.2]) P.at(3.8, z, 0, () => { F.table(K, { w: 0.65, d: 0.65, round: 1, c: '#1a0a26', leg: GOLD }); K.at(0, 0.76, 0, 0, () => { F.item(K, 'candle'); K.at(0.15, 0, 0.1, 0, () => F.item(K, 'glass')); }); }); P.wall('R', 4.6, () => F.aquarium(K, 1.8)); P.wall('R', 2.2, () => F.jukebox(K)); K.lamp(3.6 * m, 2.0, 3.2, '#ff5fc8', 9, 8); }
    for (const [x, z] of [[-2.4, 2.4], [-2.3, 4.6]]) P.at(x, z, 0.3, () => { F.table(K, { w: 0.8, d: 0.8, round: 1, c: ck ? '#1a0a26' : '#5a2f1c' }); for (const q of [0.4, 2.6]) K.at(Math.sin(q) * 0.62, 0, Math.cos(q) * 0.62, 0, () => F.stool(K, T.c, 0.5)); K.at(0, 0.76, 0, 0, () => F.item(K, 'glass')); }); K.lamp(1.2 * m, 2.5, D - 2.4, ne, 11, 9); K.lamp(-2.3 * m, 2.4, 3.4, ck ? '#4fd8ff' : '#ffb870', 8, 8); for (const x of [-0.4, 1.2, 2.8]) F.pendant(K, x * m, D - 1.95, { k: 'globe', y: 2.3, lamp: 0 }); F.fan(K, -0.6 * m, 4.0); client(-1.3, 3.4, 1, { arch: 'party', p: 0.7, idle: 'chat', lines: TXT.barfly });
  } else if (th === 'music') {
    P.wall('L', 3.2, () => { K.box(0, 0.6, 0.02, 3.6, 2.0, 0.03, st('#3b2618', 'slats', 0.6)); for (let i = 0; i < 6; i++) K.at(-1.5 + i * 0.6, 1.2 + (i & 1) * 0.35, 0.04, 0, () => F.guitar(K, ['#d62839', '#2de2e6', '#ffd23f', '#f4efe2', '#7a2dff', '#1c1c22'][i])); for (const x of [-1.2, 0, 1.2]) K.at(x, 0, 0, 0, () => F.amp(K)); }); P.at(2.0, 3.0, 0, () => { for (const s of [0, Math.PI]) K.at(0, 0, 0, s, () => { K.box(0, 0, 0.28, 2.4, 0.7, 0.55, wood('#8a5a34'), 0.01); for (let i = 0; i < 3; i++) K.at(0, 0.66 + 0, 0.12 + i * 0.15, 0, () => F.goods(K, 'r_vinyl', 0, 0, 0, 2.2, 0.32, 0.1, 1), -0.2); }); K.shade(0, 0, 2.4, 1.1); K.col(0, 0, 2.4, 1.1, 0.95); K.use(0, -1.0, 'rebuscar vinilos', (I) => I.say(null, I.pick(TXT.vinyl))); K.use(0, 1.0, 'rebuscar vinilos', (I) => I.say(null, I.pick(TXT.vinyl))); }); P.wall('R', 2.4, () => F.piano(K)); P.at(-2.2, 5.2, 0.4 * m, () => { F.rug(K, 0, 0, 1.9, 1.6, 'persian', '#7a2f3a'); F.drums(K); K.use(0, 1.1, 'probar la batería', (I) => { I.drum(); I.say(null, 'Ya está. Ya me han pedido que me vaya.'); }); }); P.wall('R', 5.6, () => F.picture(K, 'p_banda', 1.8, 0.9)); counterBack({ x: 1.6, w: 2.2 }); P.wall('B', 1.6, () => F.shelf(K, { w: 2.4, rows: ['r_vinyl', 'r_elec'], n: 5, gh: 0.32 })); P.wall('B', -2.4, () => F.neon(K, 's_neonsol', 0, 2.2, 0, 1.3, '#ff5fae', 0.7)); lights(3, '#ffdcb0'); client(2.0, 1.85, 0);
  } else if (th === 'electro') {
    P.wall('L', 3.4, () => { K.box(0, 0.4, 0.06, 4.0, 2.4, 0.1, st('#15202c', 'plain', 0.4), 0.02); for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { K.box(-1.28 + i * 1.28, 0.75 + j * 0.95, 0.14, 1.16, 0.7, 0.05, BLACK, 0.01); K.screen(-1.28 + i * 1.28, 1.1 + j * 0.95, 0.17, 1.1, 0.64, 1.4); } K.glowWall(0, 1.6, 0.012, 2.8, '#6ab8ff', 0.25); K.glow(0, 0.02, 1.2, 2.2, '#6ab8ff', 0.3); K.col(0, 0.1, 4, 0.2, 2.5); K.use(0, 1.2, 'cambiar de canal en las seis', (I) => I.channel(), { r: 1.8, tv: 1 }); }); for (const z of [2.6, 4.6]) P.at(1.5, z, 0, () => F.gondola(K, 2.6, ['r_elec'], { h: 1.3, n: 3, band: T.c })); P.wall('R', 3.0, () => F.shelf(K, { w: 3.0, rows: ['r_elec'], metal: 1, gh: 0.34, n: 5 })); P.wall('R', 5.4, () => { for (const x of [-0.4, 0.4]) K.at(x, 0, 0, 0, () => F.washer(K, { spin: x > 0 })); }); P.wall('B', 3.4, () => F.arcade(K, 'x_arc2', '#1d4fa8', '#ffd23f')); counterBack({ x: 0, w: 2.2, c: '#22405e' }); P.wall('B', 0, () => { F.shelf(K, { w: 2.4, rows: ['r_elec', 'r_boxes'], metal: 1, n: 5 }); }); for (const z of [2.4, 5]) for (const x of [-1.6, 2.4]) F.strip(K, x * m, z, 1.5, 0.18, { lamp: (x > 0) === (z > 4) ? 13 : 8 }); client(3.2, 3.7, -1.2);
  } else if (th === 'pharmacy') {
    P.at(0.6, D - 2.0, Math.PI, () => F.counter(K, { w: 3.6, st: st('#ffffff', 'plain', 0.3), top: st('#dff0e6', 'plain', 0.15), use: sell(), clerk: clerk({ look: { shirt: '#ffffff', longSleeve: true, glasses: true, dress: false }, name: 'Farmacéutica' }) })); P.wall('B', 0.6, () => { F.shelf(K, { w: 4.6, h: 2.5, n: 7, rows: ['r_meds'], c: '#f4f7f5', gh: 0.24 }); }); P.wall('L', 3.2, () => F.shelf(K, { w: 3.0, h: 2.2, n: 6, rows: ['r_meds', 'r_bottles', 'r_jars'], c: '#f4f7f5' })); P.wall('R', 2.8, () => F.shelf(K, { w: 2.4, h: 2.2, n: 6, rows: ['r_meds', 'r_bottles'], c: '#f4f7f5' })); P.at(1.6, 3.2, 0, () => F.gondola(K, 1.8, ['r_meds', 'r_bottles'], { band: T.c, h: 1.35 })); P.wall('R', 5.2, () => { F.sign(K, 's_farma', 2.2, 0.7, 2.2); K.glowWall(0, 2.2, 0.013, 1.3, '#39ff8a', 0.5); }); P.at(-2.9, 1.7, 0, () => { K.shade(0, 0, 0.5, 0.5); K.box(0, 0, 0, 0.5, 0.12, 0.5, STEEL, 0.02); K.box(0, 0.12, -0.16, 0.1, 1.25, 0.08, lac('#178a4a'), 0.02); K.box(0, 1.35, -0.14, 0.34, 0.3, 0.1, lac('#178a4a'), 0.04); K.pic('n_reloj', 0, 1.5, -0.08, 0.24, 0.24); K.col(0, 0, 0.5, 0.5, 1.6); K.use(0, 0.7, 'pesarte', (I) => I.say(null, I.pick(TXT.scale))); }); for (const z of [2.2, 4.4]) for (const x of [-1.4, 2.0]) F.strip(K, x * m, z, 1.5, 0.18, { lamp: (x > 0) === (z > 4) ? 14 : 8 }); client(-0.3, 3.0, 1.2, { arch: 'elder' });
  } else if (th === 'salon') {
    for (let i = 0; i < 3; i++) P.wall('L', 1.9 + i * 1.5, () => { K.shadeWall(0, 1.5, 1.0, 1.2); F.mirror(K, 1.55, 1.0, 1.15, st('#c2408f', 'plain', 0.3)); for (const s of [-1, 1]) for (let j = 0; j < 4; j++) K.ball(s * 0.58, 1.1 + j * 0.3, 0.06, 0.04, st('#fff0d0', 'plain', 1, { e: 3 }), 1, 8); K.box(0, 0.82, 0.16, 1.1, 0.05, 0.32, WHITE, 0.015); F.goods(K, 'r_bottles', 0, 0.87, 0.02, 0.9, 0.2, 0.18, 1); K.col(0, 0.15, 1.1, 0.32, 0.9); K.at(0, 0, 1.0, Math.PI, () => { K.shade(0, 0, 0.6, 0.6); K.cyl(0, 0, 0, 0.28, 0.04, CHROME, 0.26, 18); K.cyl(0, 0.04, 0, 0.05, 0.4, CHROME, 0.05, 10); K.box(0, 0.44, 0, 0.56, 0.12, 0.52, st('#c2408f', 'leather', 0.35), 0.05); K.at(0, 0.54, -0.24, 0, () => K.box(0, 0, 0, 0.52, 0.55, 0.1, st('#c2408f', 'leather', 0.35), 0.045), -0.12); for (const s of [-1, 1]) K.box(s * 0.3, 0.6, 0.02, 0.06, 0.05, 0.42, CHROME, 0.02); K.col(0, 0, 0.62, 0.6, 0.9); if (i === 1) K.ped(0, 0.02, 0, { arch: 'elder', look: { female: true }, idle: 'sit', seat: 0.05, name: 'Clienta fija', lines: TXT.salon }); }); }); P.wall('L', 3.4, () => K.ped(0.55, 1.75, Math.PI, clerk({ name: 'Rosi', look: { female: true, shirt: '#ff8fd0', dress: false, hair: '#e0558f', hairStyle: 'C' } }))); P.wall('R', 2.4, () => { F.bench(K, 2.0, '#ff9ec4'); F.picture(K, 'a_flam', 1.9, 1.2); }); P.wall('R', 5.0, () => { F.shelf(K, { w: 1.6, rows: ['r_bottles', 'r_jars'], c: '#fbe4ef' }); }); P.at(-1.0, 3.3, 0, () => { F.rug(K, 0, 0, 2.6, 2.4, 'rugB', '#ff9ec4'); F.coffee(K, { round: 1, stuff: 3 }); K.at(-0.2, 0, -1.25, 0.1, () => F.armchair(K, { c: '#c2408f' })); }); P.at(-2.9, 5.2, 0, () => F.plant(K, { k: 'palm', s: 1.3 })); counterBack({ x: -1.2, w: 2.0, c: '#c2408f' }); P.wall('B', -1.2, () => { F.neon(K, 's_neonsol', 0, 2.3, 0, 1.3, '#ff5fae', 0.7); }); K.wall('B', 2.8 * m, 0, () => F.basin(K, { c: '#fbe4ef' })); lights(3, '#fff0e6');
  } else if (th === 'flowers') {
    const bucket = (x, z, c, y = 0) => K.at(x, y, z, r() * 6, () => { K.cyl(0, 0, 0, 0.13, 0.28, st('#9fb0b4', 'brushed', 0.4, { m: 0.6 }), 0.16, 12); for (let i = 0; i < 11; i++) { const a = i * 2.4, q = 0.03 + (i % 4) * 0.045, h = 0.48 + r() * 0.16; K.rod([Math.cos(a) * q * 0.4, 0.2, Math.sin(a) * q * 0.4], [Math.cos(a) * q, h, Math.sin(a) * q], 0.005, '#3f8a45', 4); K.ball(Math.cos(a) * q, h, Math.sin(a) * q, 0.036, st(shadeHex(c, 0.85 + r() * 0.3), 'plain', 0.7), 0.75, 7); } for (let i = 0; i < 6; i++) K.ball(Math.cos(i) * 0.13, 0.32, Math.sin(i) * 0.13, 0.05, '#3f8a45', 0.6, 6); }); const FC = ['#ff5d8f', '#ffd23f', '#ffffff', '#ff7b54', '#b14aed', '#ff3d5e', '#8fd3ea'];
    for (const [side, z] of [['L', 2.6], ['R', 2.6], ['R', 4.7]]) P.wall(side, z, () => { for (let j = 0; j < 3; j++) { K.box(0, 0, 0.75 - j * 0.3, 1.9, 0.08 + j * 0.28, 0.32, st('#b98a58', 'planks', 0.8)); for (let i = 0; i < 4; i++) bucket(-0.7 + i * 0.47, 0.75 - j * 0.3, FC[(i + j * 2 + (z | 0)) % 7], 0.08 + j * 0.28); } K.shade(0, 0.5, 1.9, 0.9); K.col(0, 0.45, 1.9, 0.9, 1.0); }); for (const [x, z, k, s] of [[1.4, 1.5, 'palm', 1.2], [-1.4, 6.4, 'monstera', 1.3], [3.8, 6.8, 'palm', 1.5], [1.7, 3.2, 'fern', 0.9], [-1.3, 3.4, 'cactus', 1.0], [-2.0, 2.7, 'snake', 1.1]]) P.at(x, z, 0, () => F.plant(K, { k, s })); for (let i = 0; i < 6; i++) P.at(-2.6 + i * 1.1, 4.4 - (i % 2) * 0.8, 0, () => { K.rod([0, 3.3, 0], [0, 2.75, 0], 0.005, GOLD, 3); K.at(0, 2.45, 0, 0, () => F.plant(K, { k: 'fern', s: 0.6, noShade: 1, col: 0 })); }); counterBack({ x: 1.0, w: 2.2 }); P.wall('B', 1.0, () => F.picture(K, 'a_flam', 1.9, 1.2)); lights(3, '#fff4e0'); client(0.2, 3.6, 1.4);
  } else if (th === 'arcade') {
    const S = ['x_arc1', 'x_arc2', 'x_arc3'], C = [['#7a2dff', '#ff3d8b'], ['#1d4fa8', '#ffd23f'], ['#c0161b', '#2de2e6'], ['#0f7a5a', '#ff8a1f']]; for (let i = 0; i < 5; i++) P.wall('L', 1.6 + i * 1.05, () => F.arcade(K, S[i % 3], ...C[i % 4])); for (let i = 0; i < 4; i++) P.wall('R', 2.6 + i * 1.05, () => F.arcade(K, S[(i + 1) % 3], ...C[(i + 2) % 4])); P.at(0.8, 4.6, 0, () => { K.at(0, 0, 0.02, 0, () => F.arcade(K, 'x_arc1', '#ff3d8b', '#2de2e6')); K.at(0, 0, -0.02, Math.PI, () => F.arcade(K, 'x_arc2', '#ff8a1f', '#7a2dff')); }); P.wall('B', 3.4, () => { K.shade(0, 0.5, 1.2, 1.0); K.box(0, 0, 0.5, 1.2, 0.8, 1.0, lac('#ff3d8b'), 0.03); K.box(0, 1.95, 0.5, 1.2, 0.2, 1.0, lac('#ff3d8b'), 0.03); for (const a of [-1, 1]) for (const b of [0.03, 0.97]) K.box(a * 0.57, 0.8, b, 0.05, 1.15, 0.05, CHROME); F.goods(K, 'r_plush', 0, 0.8, 0.1, 1.1, 0.42, 0.7, 3); K.pane(0, 1.37, 1.0, 1.1, 1.15, '#cfe8ee', 0.08); K.box(0, 1.93, 0.5, 1.0, 0.02, 0.8, st('#fff0f8', 'plain', 1, { e: 2 })); K.rod([0.1, 1.93, 0.5], [0.1, 1.55, 0.5], 0.01, CHROME); K.col(0, 0.5, 1.2, 1, 2.1); K.use(0, 1.35, 'pescar un peluche · $2', (I) => I.claw(), { r: 1 }); }); P.at(0.8, 7.6, Math.PI, () => F.counter(K, { w: 2.2, c: '#2a1650', use: sell(), clerk: clerk({ arch: 'party', name: 'Encargado' }), label: 'pedir algo' })); P.wall('B', 0.8, () => { F.neon(K, 's_neonsol', 0, 2.4, 0, 1.8, '#ff3d8b', 0.9); F.goods(K, 'r_plush', 0, 1.4, 0.03, 2.2, 0.42, 0.2, 2); K.box(0, 1.37, 0.12, 2.3, 0.03, 0.24, BLACK); }); K.lamp(-1.0 * m, 2.3, 3.2, '#ff4fa8', 12, 9); K.lamp(3.0 * m, 2.3, 4.2, '#3fd8ff', 12, 9); K.lamp(0.8 * m, 2.6, 7.2, '#ffb0e0', 8, 8); K.lamp(-2.4 * m, 2.4, 6.6, '#7a6aff', 9, 8); for (let i = 0; i < 10; i++) K.glow((-3 + r() * 7) * m, 0.02, 1.5 + r() * 6, 0.7, r.pick(['#ff3d8b', '#2de2e6', '#ffd23f']), 0.25); client(-2.2, 2.65, 1.57, { arch: 'party', p: 0.9 }); client(3.5, 3.6, -1.57, { arch: 'casual', p: 0.7 });
  } else { // insurance desk, little bank branch, lottery
    const bk = th === 'miniBank'; for (const x of [-1.9, 1.9]) P.at(x, D - 2.4, Math.PI, () => { F.desk(K, { w: 1.7, c: bk ? '#5a321c' : '#d9c9a8', chair: 0, lines: TXT.pc }); K.at(0, 0, -0.55, 0, () => { F.chair(K, { k: 'office', seat: T.c }); K.ped(0, 0.05, 0, { arch: 'business', idle: 'sit', seat: 0.03, name: bk ? 'Gestor' : 'Agente Tortuga', lines: TXT.clerk[th] || TXT.clerk.any }); }); K.at(0.0, 0, 1.15, Math.PI, () => F.chair(K, { k: 'plastic', seat: T.c })); }); F.rug(K, 0, 2.7, 2.2, 3.0, 'rugA', T.c); for (const [x, z] of [[-1.4, 3.2], [1.4, 3.2], [-1.4, 4.6], [1.4, 4.6]]) K.at(x, 0, z, 0, () => { K.cyl(0, 0, 0, 0.15, 0.03, GOLD, 0.14, 14); K.cyl(0, 0.03, 0, 0.022, 0.92, GOLD, 0.022, 8); K.ball(0, 0.98, 0, 0.045, GOLD, 1, 8); K.col(0, 0, 0.2, 0.2, 0.95); }); for (const x of [-1.4, 1.4]) K.rod([x, 0.86, 3.2], [x, 0.86, 4.6], 0.02, cloth(T.c), 6); P.at(0, 4.4, 0, () => K.use(0, 0, 'preguntar por las ofertas', sell(), { r: 1.2 })); P.wall('B', 0, () => { F.sign(K, bk ? 's_banco' : 'n_vip2', 2.4, bk ? 2.4 : 1.6, 0.8); }); P.wall('L', 3, () => { F.bench(K, 2.4, T.c); F.picture(K, 'p_vip', 1.8, 0.8); }); P.wall('R', 2.6, () => { F.cabinet(K, 3); F.picture(K, 'a_abs1', 2.0, 1.2); }); P.wall('R', 5.2, () => F.cooler(K)); P.at(3.9, 0.9, 0, () => F.plant(K, { s: 1.2 })); if (!bk) P.wall('L', 5.4, () => { F.shelf(K, { w: 1.0, h: 1.5, rows: ['r_books'], n: 4 }); K.at(0, 1.5, 0.16, 0, () => F.item(K, 'plate')); K.use(0, 1.0, 'coger un folleto', (I) => I.say(null, I.pick(['"Tortugas: ¿está usted cubierto?" No. Y ahora tengo miedo.', '"Seguro de croquetas. Letra pequeña en el reverso." En el reverso hay más letra pequeña.', '"Incendio, robo y sobrino." Muy completo.']))); }); else P.wall('L', 5.4, () => { K.box(0, 0, 0.3, 0.7, 1.7, 0.5, lac(T.c), 0.04); K.pic('x_cajero', 0, 1.2, 0.555, 0.44, 0.38, { e: 1.3 }); K.shade(0, 0.3, 0.7, 0.5); K.col(0, 0.3, 0.7, 0.55, 1.7); K.use(0, 1.0, 'consultar el saldo', (I) => I.say(null, I.pick(TXT.atm))); }); for (const z of [2.2, 5]) for (const x of [-1.6, 1.8]) F.strip(K, x * m, z, 1.5, 0.2, { lamp: (x > 0) === (z > 4) ? 13 : 8 });
  }
  if (!dark) { P.wall('F', big ? 5.0 : 4.25, () => F.plant(K, { k: r.pick(['palm', 'fern', 'monstera']), s: 0.9 }), 0, 0.35); } if (!['bar', 'cocktail', 'cafe', 'electro', 'books'].includes(th)) K.wall('F', 0, 0, () => F.sign(K, 's_salida', 2.72, 0.5, 1.2));
  return K.finish({ dress: { pics: th === 'pharmacy' || th === 'optics' ? DRESS.clinic : th === 'hardware' ? DRESS.works : DRESS.shop, max: 7, ext: 1 }, light: dark ? { sky: '#e0b8d8', ground: '#3a2430', intensity: th === 'bar' ? 1.0 : th === 'tattoo' ? 0.95 : 0.8 } : { sky: '#fff4e6', ground: '#8a7660', intensity: 1.05 }, day: dark ? 0.2 : 0.55, theme: th });
}
const HAWAII_C = ['#ff7b54', '#ffb26b', '#2ec4b6', '#ff5d8f', '#4cc9f0', '#f9c74f', '#90be6d'];

// ================================================================================================ hand-made places
function gunshop(K, ctx) {
  const R = { x0: -4.6, x1: 5, d: 11, h: 3.3, floor: FLOORS.dark, wall: st('#6f5a48', 'slats', 0.7), wallB: st('#3f4a44', 'plaster', 0.9), ceil: st('#cbbfae', 'panels', 0.9), crown: '#3b2618', skirt: '#2b1d15', door: { kind: 'shop', frame: '#2b1d15' }, doorH: 2.2, win: [{ side: 'F', at: 3.0, w: 2.6, h: 1.5, y: 0.9, view: 'street', frame: '#2b1d15', blind: 0.6 }] };
  K.shell(R); K.partition(-4.6, 7.4, 5, 7.4, R, [{ a: 8.2, w: 1.3, h: 2.2 }, { a: 3.4, w: 3.6, y0: 1.1, h: 1.2, kind: 'glass' }], 0.18);
  const gun = (x, y, L, k) => K.at(x, y, 0.08, 0, () => { const g = st('#23262b', 'brushed', 0.35, { m: 0.8 }); K.box(0.05 * L, 0, 0, L * 0.62, 0.045, 0.04, g); K.box(-L * 0.28, -0.03, 0, L * 0.28, 0.09, 0.045, g, 0.01); if (k === 'long') { K.at(-L * 0.45, -0.06, 0, 0, () => K.box(0, 0, 0, L * 0.22, 0.12, 0.04, wood('#7a4a2c', 0.35), 0.015), 0, 0.12); K.box(L * 0.1, -0.035, 0, L * 0.28, 0.045, 0.05, wood('#7a4a2c', 0.35), 0.015); } K.at(-L * 0.24, -0.13, 0, 0, () => K.box(0, 0, 0, 0.045, 0.13, 0.035, k === 'long' ? wood('#7a4a2c', 0.35) : BLACK, 0.01), 0, -0.25); });
  K.at(-4.6, 0, 3.9, Math.PI / 2, () => { K.box(0, 0.9, 0.03, 4.6, 1.85, 0.05, st('#8a6a4a', 'pegs', 0.8)); for (let j = 0; j < 4; j++) for (let i = 0; i < (j < 2 ? 4 : 7); i++) gun(-1.75 + i * (j < 2 ? 1.15 : 0.58), 1.12 + (3 - j) * 0.42, j < 2 ? 0.95 : 0.32, j < 2 ? 'long' : 'short'); K.wash(0, 0.95, 0.06, 4.6, 1.6, '#ffd9a0', 0.35); F.goods(K, 'r_boxes', 0, 0.03, 0.05, 4.4, 0.3, 0.35, 2); K.box(0, 0.35, 0.2, 4.6, 0.03, 0.4, wood('#5a3a24')); F.goods(K, 'r_cans', 0, 0.38, 0.05, 4.4, 0.28, 0.3, 2); K.col(0, 0.2, 4.6, 0.42, 1); });
  // the counter runs along the left wall display, clerk between counter and wall
  K.at(-2.6, 0, 3.9, Math.PI / 2, () => { K.shade(0, 0, 3.8, 0.7, 0.6); K.box(0, 0, 0, 3.8, 0.55, 0.65, wood('#5a3a24'), 0.01); K.box(0, 0.55, 0, 3.7, 0.02, 0.6, cloth('#7a1f2a', 'carpet')); for (let i = 0; i < 6; i++) K.at(-1.5 + i * 0.6, 0.6, 0, Math.PI / 2 * (i & 1), () => gun(0, 0, 0.3, 'short')); for (const s of [-1, 0, 1]) K.box(s * 1.87, 0.55, 0, 0.04, 0.44, 0.65, wood('#5a3a24')); K.box(0, 0.98, 0, 3.86, 0.04, 0.7, wood('#3b2114', 0.2), 0.01); K.pane(0, 0.77, 0.325, 3.7, 0.4, '#dff0f4', 0.06); K.box(0, 0.94, 0.26, 3.6, 0.012, 0.02, st('#ffe6b8', 'plain', 1, { e: 2.4 })); K.at(-1.3, 1.02, 0, 0, () => F.till(K)); K.at(0.9, 1.02, 0.1, 0, () => { K.cyl(0, 0, 0, 0.055, 0.02, BLACK, 0.055, 12); K.ball(0, 0.03, 0, 0.045, GOLD, 0.7, 10); }); K.col(0, 0, 3.86, 0.7, 1.02); K.use(0.2, 0.95, 'hablar de negocios', (I) => I.gunshop(), { r: 1.6, pri: 1 }); });
  K.wall('L', 1.6, 0, () => { K.at(-0.4, 0, 0.3, 0.3, () => { F.armchair(K, { c: '#6a4a3a', t: 'leather' }); }); K.ped(-0.28, 0.82, 0.3, { arch: 'elder', look: { female: true, dress: true, dressCol: '#8a4f6d', hair: '#eeeae4', hairStyle: 'B' }, idle: 'sit', seat: 0.02, name: 'Abuela de Plomo', lines: TXT.gunGranny }); }); K.wall('L', 3.6, 0, () => { K.box(0, 0.4, 0.03, 1.9, 2.1, 0.05, wood('#3b2618')); for (let i = 0; i < 3; i++) { K.at(-0.6 + i * 0.6, 1.1, 0.12, 0, () => { K.box(0, 0, 0, 0.44, 0.56, 0.12, cloth(['#22252b', '#4a5a3a', '#5a4a3a'][i], 'quilt'), 0.05); for (const s of [-1, 1]) K.box(s * 0.14, 0.52, 0, 0.09, 0.14, 0.1, cloth(['#22252b', '#4a5a3a', '#5a4a3a'][i]), 0.03); }); } K.box(0, 2.0, 0.1, 1.5, 0.03, 0.03, CHROME); K.use(0, 0.9, 'mirar los chalecos', (I) => I.gunshop()); }); 
  K.at(1.9, 0, 3.4, 0, () => { F.gondola(K, 2.0, ['r_ammo'], { h: 1.2, n: 3, band: '#8a5a2b' }); }); K.at(1.3, 0, 6.0, 0, () => { K.shade(0, 0, 0.7, 0.7); F.crate(K, 0.7); K.at(0, 0.7, 0, 0.3, () => { K.pic('l_no', 0, 0.2, 0.0, 0.34, 0.34); }); });
  K.wall('F', -2.6, 0, () => { F.picture(K, 'n_normas', 1.8, 0.7, '#2b1d15'); }); K.wall('F', 1.15, 0, () => F.picture(K, 'p_gato', 1.7, 0.42, '#2b1d15')); K.at(0, 0, 7.31, Math.PI, () => { F.sign(K, 's_plomo', 2.75, 3.0, 0.8); K.at(-3.6, 0, 0, 0, () => { K.box(0, 1.5, 0.05, 0.7, 0.5, 0.08, wood('#5a3a24'), 0.02); K.ball(0, 1.75, 0.2, 0.17, st('#c98532', 'carpet'), 0.62, 12, 1.0); K.use(0, 0.8, 'mirar el trofeo', (I) => I.say(null, 'Una croqueta disecada. "Cazada en 1987".')); }); });
  // range behind the glass
  for (let i = 0; i < 4; i++) { const x = -3.4 + i * 2.2; K.at(x, 0, 10.6, Math.PI, () => { K.rod([0, 3.3, 0], [0, 2.3, 0], 0.008, STEEL, 4); K.part(0, 1.6, 0, 0, (Q) => { Q.box(0, -0.6, 0, 0.9, 1.35, 0.03, '#d8cdb4'); Q.pic('l_silueta', 0, 0.075, 0.018, 0.86, 1.29); }, (m, t) => { m.rotation.x = Math.sin(t * 1.1 + i) * 0.04; }); K.glowWall(0, 1.6, -0.2, 1.4, '#fff0d0', 0.2); }); } for (let i = 0; i < 5; i++) { K.at(-4.5 + i * 2.2, 0, 9.0, 0, () => { K.box(0, 0, 0, 0.06, 2.1, 0.9, st('#5f676c', 'pegs', 0.8)); K.col(0, 0, 0.08, 0.9, 2.1); }); } K.at(0, 0, 9.6, 0, () => { for (let i = 0; i < 4; i++) { K.box(-3.4 + i * 2.2, 1.0, -0.95, 1.9, 0.05, 0.4, wood('#5a3a24')); K.col(-3.4 + i * 2.2, -0.95, 1.9, 0.4, 1.05); K.use(-3.4 + i * 2.2, -1.6, 'practicar puntería · $5', (I, u) => I.range(u), { r: 0.95 }); } });
  for (const x of [-2.4, 2.4]) F.strip(K, x, 9.4, 2.0, 0.2, { c: '#eaf2ff', lamp: x < 0 ? 9 : 0 }); K.lamp(-2.4, 2.7, 3.9, '#ffd9a0', 14, 9); K.lamp(2.2, 2.7, 3.4, '#ffd9a0', 11, 9); K.lamp(2, 2.6, 6.2, '#ffd9a0', 6, 6); for (const [x, z] of [[-2.6, 2.4], [-2.6, 4], [-2.6, 5.6], [2, 2], [2, 5], [0, 3.6]]) F.spot(K, x, z);
  return K.finish({ dress: { pics: ['n_normas', 'p_faro', 'p_domino', 'p_car', 'ph2'], max: 4, ext: 1 }, light: { sky: '#ffeed8', ground: '#6a523e', intensity: 0.85 }, day: 0.3, spots: { counter: [-1.5, 3.9, -Math.PI / 2], clerk: [-3.5, 3.9, Math.PI / 2] } });
}

// small pieces shared by the public halls
// rope lane: posts from (0,0) along +z, n posts every 1.25 m, with a sagging rope between them
function ropes(K, x, z, ry, n, c = '#0f4c81', metal = CHROME) { return K.at(x, 0, z, ry, () => { for (let i = 0; i < n; i++) { const q = i * 1.25; K.cyl(0, 0, q, 0.15, 0.03, metal, 0.13, 9); K.cyl(0, 0.03, q, 0.022, 0.9, metal, 0.022, 7); K.ball(0, 0.95, q, 0.036, metal, 0.8, 8); if (i) { const f = (e) => 0.88 - Math.sin(e * Math.PI) * 0.2; for (let k = 0; k < 6; k++) K.rod([0, f(k / 6), q - 1.25 + k * 0.208], [0, f((k + 1) / 6), q - 1.25 + (k + 1) * 0.208], 0.017, cloth(c), 5); } } K.col(0, (n - 1) * 0.625, 0.2, (n - 1) * 1.25 + 0.25, 0.95, 0, { walk: false }); }); }
function planter(K, x, z, w, d, c, leafy = 'monstera') { return K.at(x, 0, z, 0, () => { K.shade(0, 0, w, d, 0.6); K.box(0, 0, 0, w, 0.42, d, lac(c), 0.04); K.box(0, 0.42, 0, w - 0.14, 0.02, d - 0.14, st('#3a2a1e', 'carpet', 1)); const n = Math.max(2, Math.round(w / 1.2)); for (let i = 0; i < n; i++) K.at(-w / 2 + w / n * (i + 0.5), 0.36, (i & 1 ? 1 : -1) * d * 0.12, K.rng() * 6, () => F.plant(K, { k: i & 1 ? 'snake' : leafy, s: 0.85 + K.rng() * 0.35, pot: '#3a2a1e', col: 0 })); K.col(0, 0, w, d, 0.42); }); }
function trolley(K, x, z, ry, bags = []) { return K.at(x, 0, z, ry, () => { K.shade(0, 0, 0.6, 1.0, 0.5); for (const s of [-1, 1]) { K.at(s * 0.24, 0.07, -0.34, 0, () => K.cyl(0, -0.02, 0, 0.07, 0.04, BLACK, 0.07, 10), 0, Math.PI / 2); K.rod([s * 0.26, 0.16, -0.42], [s * 0.26, 1.0, -0.52], 0.016, CHROME, 6); } K.at(0, 0.07, 0.4, 0, () => K.cyl(0, -0.02, 0, 0.07, 0.04, BLACK, 0.07, 10), 0, Math.PI / 2); K.box(0, 0.14, 0, 0.56, 0.03, 0.95, STEEL, 0.01); K.rod([-0.26, 1.0, -0.52], [0.26, 1.0, -0.52], 0.022, st('#f2b134', 'plain', 0.5), 7); K.box(0, 0.5, -0.46, 0.46, 0.24, 0.02, st('#f2b134', 'plain', 0.5)); let y = 0.17; for (const [c, h] of bags) { K.box(0, y, 0.05, 0.5, h, 0.72, st(c, 'leather', 0.5), 0.04); K.box(0, y + h / 2 - 0.02, 0.42, 0.16, 0.04, 0.03, BLACK, 0.01); y += h; } K.col(0, 0, 0.58, 1.0, 1.0); }); }

function police(K, ctx) {
  const up = ctx.floor != null, R = { x0: -8, x1: 8, d: 13, h: 3.6, floor: up ? FLOORS.parquet : FLOORS.terrazzo, wall: st('#d9e0e6', 'plaster', 0.9), dado: { ...st('#2f4a6a', 'plaster', 0.6), h: 1.1, cap: '#1c2b4d' }, ceil: st('#f0f0ec', 'panels', 0.95), skirt: '#1c2b4d', door: up ? null : { kind: 'double', c: '#1c2b4d', frame: '#2b3a55', sign: 0 }, doorW: 2.0, doorH: 2.4 };
  const cop = (x, z, h, o = {}) => K.ped(x, z, h, { arch: 'cop', idle: 'hang', name: 'Agente', lines: TXT.cops, ...o });
  if (up) { // detectives' floor
    R.win = [{ side: 'B', at: -3.6, w: 4, h: 1.6, y: 0.95, view: 'city', nx: 4, blind: 0.5 }, { side: 'B', at: 3.6, w: 4, h: 1.6, y: 0.95, view: 'city', nx: 4, blind: 0.3 }]; K.shell(R); K.at(0, 0, 0, 0, () => F.lift(K));
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) K.at(-5.6 + i * 3.4, 0, 4.6 + j * 3.6, 0, () => { F.desk(K, { c: '#8a6a4a', lines: TXT.copPc }); }); cop(-3.4, 2.7, 1.6, { idle: 'chat' }); cop(-2.3, 2.9, -1.8, { idle: 'chat' }); cop(4.4, 9.9, Math.PI, { idle: 'phone' });
    K.wall('R', 6.5, 0, () => { K.box(0, 0.95, 0.02, 3.0, 1.85, 0.05, wood('#6b4128')); K.pic('n_caso', 0, 1.88, 0.05, 2.9, 1.7); K.use(0, 0.95, 'estudiar el caso', (I) => I.say(null, 'Operación Bechamel. Me han puesto de testigo, de sospechoso y de cocinero.')); }); K.wall('F', 4.5, 0, () => { F.cabinet(K, 4); F.picture(K, 'n_normas', 2.0, 0.7); }); K.wall('F', -4.6, 0, () => { F.kitchen(K, { u: ['door', 'sink', 'drawers'], c: '#cdd6de', hood: 0, upper: 0 }); }); K.wall('L', 5, 0, () => F.shelf(K, { w: 2.2, rows: ['r_books', 'r_boxes'], metal: 1 })); K.wall('L', 9, 0, () => F.bench(K, 2.2, '#1c2b4d')); K.wall('L', 11, 0, () => F.vending(K, { c: '#1c2b4d' })); for (const x of [-4, 0, 4]) for (const z of [3.4, 8.4]) F.strip(K, x, z, 1.6, 0.24, { lamp: (x === 0) !== (z < 5) ? 13 : 0 });
    return K.finish({ dress: { pics: ['p_gato', 'n_normas', 'n_cork', 'p_vip', 'n_map', 'p_manos'], max: 12, ext: 1 }, light: { sky: '#f0f2f6', ground: '#70685e', intensity: 1 }, day: 0.6 });
  }
  R.win = [{ side: 'F', at: 4.4, w: 3, h: 2, y: 0.9, view: 'street', nx: 3, blind: 0.3 }, { side: 'F', at: -4.4, w: 3, h: 2, y: 0.9, view: 'street', nx: 3, blind: 0.3 }]; K.shell(R); K.partition(-8, 8.4, 8, 8.4, R, [{ a: 8.6, w: 1.3, h: 2.3 }, { a: 5.2, w: 4.0, y0: 1.0, h: 1.5, kind: 'glass' }], 0.18); if (ctx.door.floors?.length) K.wall('L', 6.9, 0, () => F.lift(K));
  K.at(0, 0, 6.4, Math.PI, () => { F.counter(K, { w: 5.4, h: 1.15, d: 0.75, st: st('#1c2b4d', 'slats', 0.4), top: st('#c9b48a', 'wood', 0.25), till: 0, clerk: 0 }); cop(0.8, -0.8, 0, { idle: 'look', name: 'Sargento Pardo', lines: TXT.sergeant, role: 'clerk' }); K.at(-1.4, 1.17, 0, Math.PI, () => { K.box(0, 0.06, 0, 0.5, 0.32, 0.03, BLACK, 0.01); K.pic('x_solit', 0, 0.22, 0.017, 0.46, 0.28, { e: 1 }); }); K.at(1.6, 1.17, 0, 0, () => F.item(K, 'plate')); K.use(0.3, 1.0, 'poner una denuncia', (I) => I.say('Sargento Pardo', I.pick(TXT.report)), { r: 1.4 }); }); K.at(0, 0, 8.3, Math.PI, () => { F.sign(K, 's_policia', 3.1, 3.4, 0.7); });
  for (const s of [-1, 1]) K.wall(s > 0 ? 'L' : 'R', 3.0, 0, () => F.bench(K, 2.9, '#3a5a8a')); K.ped(-7.2, 3.6, Math.PI / 2, { arch: 'tourist', idle: 'sit', seat: 0.03, name: 'Turista robado', lines: TXT.robbed }); K.wall('R', 5.8, 0, () => { F.picture(K, 'n_cork', 1.85, 1.7, '#6b4128'); K.use(0, 0.8, 'leer el tablón', (I) => I.say(null, I.pick(TXT.cork))); }); K.wall('L', 5.0, 0, () => { F.picture(K, 'p_gato', 1.8, 0.6); }); K.wall('F', 7.2, 0, () => F.vending(K, { c: '#1c2b4d' })); K.wall('F', -7.2, 0, () => F.cooler(K)); K.at(2.4, 0, 1.0, 0, () => F.plant(K, { k: 'snake', s: 1.1 })); K.at(-2.4, 0, 1.0, 0, () => F.plant(K, { k: 'cactus' }));
  K.S(st('#1c2b4d', 'plain', 0.3)); K.ring(0, 0.008, 3.2, 1.75, 1.6, null, 40); K.ring(0, 0.008, 3.2, 1.45, 0.9, null, 40); K.S(st('#d8a840', 'plain', 0.3)); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, b = TAU / 32, p = (r, q) => [Math.sin(q) * r, 0.01, 3.2 + Math.cos(q) * r]; K.quad([0, 0.01, 3.2], p(0.42, a - b * 1.6), p(i & 1 ? 1.0 : 1.4, a), p(0.42, a + b * 1.6), null); }
  for (const s of [-1, 1]) ropes(K, s * 1.35, 3.95, 0, 2, '#1c2b4d');
  // cells and Ramos's office at the back
  const bars = (w) => { for (let i = 0; i <= w / 0.13; i++) K.rod([-w / 2 + i * 0.13, 0, 0], [-w / 2 + i * 0.13, 2.7, 0], 0.014, STEEL, 5); for (const y of [0.05, 1.2, 2.68]) K.box(0, y, 0, w, 0.05, 0.05, STEEL); K.box(0, 2.72, 0, w, 0.88, 0.1, st('#d9e0e6', 'plaster')); K.col(0, 0, w, 0.1, 3.6, 0, { plan: 1 }); }; const cell = (x, w) => { K.at(x, 0, 10.6, Math.PI, () => bars(w)); K.at(x, 0, 12.95, Math.PI, () => { K.box(0, 0.4, 0.35, w - 0.3, 0.06, 0.7, STEEL); K.box(0, 0.46, 0.35, w - 0.35, 0.1, 0.66, cloth('#8a93a0', 'stripes'), 0.03); K.col(0, 0.35, w - 0.3, 0.7, 0.56); for (let i = 0; i < 12; i++) K.box(-0.5 + (i % 6) * 0.05 + (i > 5 ? 0.4 : 0), 1.6, 0.01, 0.012, 0.2, 0.004, '#5a6068'); }); }; K.partition(-5.2, 10.6, -5.2, 13, R, []); K.partition(-2.4, 10.6, -2.4, 13, R, []); cell(-6.6, 2.7); cell(-3.8, 2.7); K.ped(-6.6, 12.5, Math.PI, { arch: 'worker', idle: 'sit', seat: 0.09, name: 'Preso reflexivo', lines: TXT.prisoner }); K.use(-6.6, 10.0, 'hablar con el preso', (I) => I.say('Preso', I.pick(TXT.prisoner)), { r: 1.0 });
  K.partition(1.6, 8.4, 1.6, 13, R, [{ a: 1.1, w: 1.15, h: 2.2 }]); K.at(5.0, 0, 12.2, Math.PI, () => { F.desk(K, { w: 1.9, c: '#5a3a24', lines: ['Carpeta "Donaciones". Carpeta "Más donaciones". Carpeta "Recetas".', 'Contraseña: "ramos1". Seguridad de Estado.'] }); }); K.wall('B', 5, 0, () => { F.picture(K, 'a_valcarcel', 2.15, 0.7, '#d8a840'); }); K.wall('L', 10.6, 0, () => { F.shelf(K, { w: 1.6, c: '#5a3a24', gap: 0.4 }); }); K.at(1.7, 0, 11.4, Math.PI / 2, () => { F.sofa(K, { c: '#5a3a2a', t: 'leather', w: 1.8, line: 'El sofá de Ramos. Huele a siesta y a conducto reglamentario.' }); }); F.rug(K, 5, 10.8, 2.6, 1.8, 'persian', '#2f3f6a');
  cop(-4.6, 9.4, 1.4, { idle: 'look', route: [[-4.6, 9.4, 0, 'look'], [0.4, 9.4, 0, 'look'], [-6.8, 9.5, 0, 'armsCrossed']] }); for (const x of [-4.5, 0, 4.5]) F.strip(K, x, 3.2, 1.8, 0.24, { lamp: x ? 0 : 15 }); for (const x of [-5, -1.6]) F.strip(K, x, 9.5, 1.6, 0.2); K.lamp(-4, 3.0, 9.6, '#e8f0ff', 11, 9); K.lamp(5, 2.6, 10.8, '#ffcf94', 9, 8); F.pendant(K, 5, 10.8, { k: 'cone', c: '#2f5a4a', lamp: 0, y: 2.4 }); K.lamp(0, 3, 6.8, '#fff0dc', 9, 8);
  return K.finish({ dress: { pics: ['p_gato', 'n_normas', 'n_cork', 'p_vip', 'n_map', 'p_manos'], max: 12, ext: 1 }, light: { sky: '#eef2f8', ground: '#7a746c', intensity: 1 }, day: 0.45, spots: { desk: [0, 5.2, 0], ramos: [5, 10.6, 0], hall: [0, 2.2, 0] } });
}

function hospBed(K, o = {}) { K.shade(0, 1.05, 0.95, 2.1, 0.55); for (const s of [-1, 1]) for (const z of [0.2, 1.9]) { K.rod([s * 0.38, 0.06, z], [s * 0.38, 0.5, z], 0.018, CHROME); K.ball(s * 0.38, 0.05, z, 0.05, BLACK, 1, 7); } K.box(0, 0.48, 1.05, 0.9, 0.06, 2.0, CHROME); K.box(0, 0.54, 1.05, 0.88, 0.14, 1.96, cloth('#f8f8f4'), 0.05); K.box(0, 0.6, 1.35, 0.92, 0.12, 1.3, cloth(o.c || '#9fd0c8', 'fabric'), 0.05); K.at(0, 0.66, 0.3, 0, () => K.box(0, 0, 0, 0.66, 0.12, 0.38, cloth('#ffffff'), 0.055), 0.2); K.box(0, 0.4, 0.04, 0.92, 0.62, 0.05, st('#e9e4d8', 'plain', 0.4), 0.03); K.box(0, 0.4, 2.06, 0.92, 0.4, 0.05, st('#e9e4d8', 'plain', 0.4), 0.03); K.box(0, 0.58, 2.09, 0.24, 0.3, 0.012, '#fff'); K.rod([0.62, 0, 0.3], [0.62, 1.9, 0.3], 0.012, CHROME); K.box(0.62, 1.6, 0.3, 0.12, 0.2, 0.05, st('#d8ecf4', 'plain', 0.15), 0.02); K.rod([0.62, 1.6, 0.3], [0.4, 0.7, 0.6], 0.004, '#dfe8ee', 4); K.at(-0.7, 0, 0.1, 0, () => { K.box(0, 0, 0.2, 0.44, 0.75, 0.4, WHITE, 0.02); K.box(0, 0.75, 0.2, 0.36, 0.28, 0.24, st('#d4dbe0', 'plain', 0.4), 0.02); K.pic('x_ecg', 0, 0.9, 0.325, 0.3, 0.22, { e: 1.5 }); K.col(0, 0.2, 0.44, 0.4, 1); }); K.col(0, 1.05, 0.95, 2.1, 0.75); if (o.sleep) K.use(0.95, 1.3, 'tumbarte un rato', (I) => I.sleep(0)); if (o.pat) { K.at(0, 0, 0, 0, () => { K.box(0, 0.68, 1.25, 0.46, 0.17, 1.35, cloth(o.c || '#9fd0c8', 'fabric'), 0.08); K.ball(0, 0.86, 0.36, 0.105, st(o.pat, 'plain', 0.7), 1.0, 12, 1.15); K.ball(0, 0.88, 0.31, 0.11, st('#2e1c12', 'carpet'), 0.95, 12, 1.0); }); K.use(0.95, 1.3, 'hablar con el paciente', (I) => I.say('Paciente', I.pick(TXT.patient)), { r: 1 }); } return K; }
function hospital(K, ctx) {
  const up = ctx.floor != null, R = { x0: -8, x1: 8, d: 12.5, h: 3.4, floor: st('#dfe9e4', 'terrazzo', 0.16), wall: st('#f1f4f0', 'plaster', 0.85), dado: { ...st('#8fc9bd', 'plaster', 0.5), h: 1.15, cap: '#5fa89a' }, ceil: st('#f8f8f4', 'panels', 0.95), skirt: '#5fa89a', crown: null, door: up ? null : { kind: 'double', frame: '#dfe6e6', sign: 0 }, doorW: 2.2, doorH: 2.4 };
  const doc = { arch: 'business', look: { shirt: '#ffffff', longSleeve: true, pants: '#9fd0c8', dress: false, bag: false } };
  if (up) { R.win = [{ side: 'B', at: -4.4, w: 5, h: 1.7, y: 0.95, view: 'sea', nx: 4, curtain: '#8fc9bd' }, { side: 'B', at: 4.4, w: 5, h: 1.7, y: 0.95, view: 'sea', nx: 4, curtain: '#8fc9bd' }]; K.shell(R); K.at(0, 0, 0, 0, () => F.lift(K));
    [[-6.2, 0], [-3.6, '#d29a74'], [3.0, 0], [5.8, '#ecc4a8']].forEach(([x, p], i) => { K.wall('B', x, 0, () => { hospBed(K, { pat: p, sleep: !p, c: i & 1 ? '#b8d4ea' : '#9fd0c8' }); }); K.at(x + 1.3, 0, 11.2, Math.PI / 2, () => { if (i !== 3) { K.rod([-1.2, 2.3, 0], [1.4, 2.3, 0], 0.012, CHROME); K.drape(-0.5, 0.2, 0, 1.4, 2.1, cloth('#a8dcd0', 'stripes')); } }); }); K.at(5.0, 0, 5.0, 0.25, () => hospBed(K, { c: '#b8d4ea' })); K.at(-4.4, 0, 3.4, 0.2, () => { K.shade(0, 0, 0.9, 0.5, 0.5); for (const s of [-1, 1]) for (const z of [-0.18, 0.18]) { K.rod([s * 0.38, 0.05, z], [s * 0.38, 0.95, z], 0.014, CHROME, 6); K.ball(s * 0.38, 0.05, z, 0.04, BLACK, 1, 6); } for (const y of [0.3, 0.62, 0.92]) K.box(0, y, 0, 0.84, 0.025, 0.46, STEEL, 0.01); F.goods(K, 'r_meds', 0, 0.33, -0.05, 0.76, 0.22, 0.2, 1); K.at(-0.2, 0.945, 0, 0.2, () => F.item(K, 'plate')); K.at(0.22, 0.945, 0, 0, () => F.item(K, 'mug')); K.col(0, 0, 0.9, 0.5, 1); }); K.at(-0.5, 0, 7.5, Math.PI, () => { F.counter(K, { w: 2.6, h: 1.05, d: 0.7, st: st('#8fc9bd', 'plain', 0.35), top: WHITE, till: 0, clerk: 0 }); K.at(0.75, 1.07, 0, 0, () => { K.box(0, 0.06, 0, 0.5, 0.32, 0.03, WHITE, 0.01); K.pic('x_ecg', 0, 0.22, -0.017, 0.46, 0.28, { e: 1 }); }); K.at(-0.8, 1.07, 0, 0, () => F.vase(K, '#ffffff')); K.at(0.05, 1.07, 0.05, 0.3, () => F.item(K, 'mags')); }); K.wall('R', 5, 0, () => { K.box(0, 1.1, 0.05, 1.8, 1.0, 0.1, st('#ffffff', 'plain', 1, { e: 1.4 })); for (const x of [-0.45, 0.45]) K.pic('n_radio', x, 1.6, 0.105, 0.72, 0.88, { e: 1.3 }); K.use(0, 0.9, 'mirar las radiografías', (I) => I.say(null, 'O es una croqueta o es que lo han operado con la cena puesta.')); }); K.wall('L', 5, 0, () => { F.shelf(K, { w: 2.6, rows: ['r_meds', 'r_bottles'], c: '#ffffff', h: 1.9 }); K.use(0, 0.85, 'registrar el botiquín', (I, u) => I.search(u, 'med'), { loot: 1 }); }); K.wall('F', 4, 0, () => { F.desk(K, { c: '#dfe9e4', chair: 1 }); }); K.wall('F', 6.4, 0, () => F.vending(K, { c: '#1aa37a' })); K.wall('F', -4.2, 0, () => F.bench(K, 2.8, '#5fa89a')); K.ped(-1.2, 9.0, 2.6, { ...doc, idle: 'look', name: 'Doctora Rey', lines: TXT.doctor }); K.ped(1.6, 6.2, 1, { arch: 'business', look: { shirt: '#9fd0c8', pants: '#9fd0c8', dress: false, bag: false }, idle: 'phone', name: 'Enfermero', lines: TXT.nurse, route: [[1.6, 6.2, 1, 'phone'], [1.9, 11.0, 1.2, 'inspect'], [-2.4, 11.4, -1.2, 'inspect'], [-5.6, 5.0, -1, 'look']] }); for (const x of [-5, 0, 5]) for (const z of [4, 9]) F.strip(K, x, z, 1.8, 0.24, { lamp: (x === 0) === (z < 5) ? 14 : 0 }); return K.finish({ dress: { pics: DRESS.clinic, max: 13, ext: 1 }, light: { sky: '#f4faff', ground: '#8a9490', intensity: 1.1 }, day: 0.7 }); }
  R.win = [{ side: 'F', at: 4.6, w: 3.4, h: 2.3, y: 0.5, view: 'street', nx: 3 }, { side: 'F', at: -4.6, w: 3.4, h: 2.3, y: 0.5, view: 'street', nx: 3 }]; K.shell(R); K.partition(-8, 8.8, 8, 8.8, R, [{ a: 3.2, w: 1.8, h: 2.4 }, { a: 12.6, w: 1.8, h: 2.4 }], 0.18); if (ctx.door.floors?.length) K.wall('R', 7.4, 0, () => F.lift(K));
  K.at(0, 0, 7.4, Math.PI, () => { F.counter(K, { w: 4.4, h: 1.1, d: 0.7, st: st('#8fc9bd', 'plain', 0.35), top: st('#ffffff', 'plain', 0.2), till: 0, clerk: { ...doc, look: { ...doc.look, female: true }, name: 'Admisión', lines: TXT.admission, idle: 'look' }, label: 'pedir una cura · $30', use: (I) => I.cure(30) }); K.at(0.9, 1.12, 0, Math.PI, () => { K.box(0, 0.06, 0, 0.5, 0.32, 0.03, WHITE, 0.01); K.pic('x_pc1', 0, 0.22, 0.017, 0.46, 0.28, { e: 1 }); }); K.at(-1.7, 1.12, 0, 0, () => F.vase(K, '#ffffff')); }); K.at(0, 0, 8.7, Math.PI, () => { F.sign(K, 's_hospital', 2.75, 3.4, 0.8); F.picture(K, 'n_vip2', 1.9, 1.0, '#22252b', { e: 0.9 }); });
  for (const [x, z, ry] of [[5.2, 3.2, 0], [5.2, 5.0, Math.PI], [-5.2, 3.2, 0], [-5.2, 5.0, Math.PI]]) K.at(x, 0, z, ry, () => { F.bench(K, 2.9, '#5fa89a'); if (K.rng.chance(0.75)) K.ped((K.rng() - 0.5) * 1.6, 0.4, 0, { arch: K.rng.pick(['elder', 'casual', 'tourist']), idle: 'sit', seat: 0.03, name: 'Paciente', lines: TXT.waiting }); }); K.wall('L', 6.8, 0, () => F.vending(K, { c: '#1aa37a' })); K.wall('L', 5.6, 0, () => F.cooler(K)); K.wall('R', 5.4, 0, () => F.picture(K, 'p_manos', 1.8, 0.8, '#fff')); K.wall('L', 2.2, 0, () => F.picture(K, 'n_dieta', 1.8, 0.6, '#fff')); for (const [x, z] of [[7.3, 0.8], [-7.3, 0.8], [2.9, 8.2], [-2.9, 8.2]]) K.at(x, 0, z, 0, () => F.plant(K, { s: 1.1, pot: '#ffffff' }));
  // emergency bays seen through the openings
  for (const [x, p] of [[-6.4, '#d29a74'], [6.4, 0]]) K.wall('B', x, 0, () => hospBed(K, { pat: p, sleep: !p })); K.wall('B', 0, 0, () => { F.shelf(K, { w: 3.0, rows: ['r_meds', 'r_bottles', 'r_jars'], c: '#ffffff', h: 2.0 }); K.use(0, 0.85, 'registrar el botiquín', (I, u) => I.search(u, 'med'), { loot: 1 }); }); K.at(-2.6, 0, 11.4, 0.6, () => { K.shade(0, 0, 0.6, 0.8); K.box(0, 0.42, 0, 0.48, 0.06, 0.46, st('#2f4a6a', 'leather'), 0.02); K.box(0, 0.5, -0.22, 0.46, 0.48, 0.05, st('#2f4a6a', 'leather'), 0.02); for (const s of [-1, 1]) { K.at(s * 0.3, 0.3, -0.08, 0, () => { K.cyl(0, -0.015, 0, 0.3, 0.03, BLACK, 0.3, 20, 0); K.ring(0, 0.015, 0, 0.3, 0.27, CHROME, 20); K.cyl(0, -0.02, 0, 0.04, 0.04, CHROME, 0.04, 8); }, 0, Math.PI / 2); K.box(s * 0.25, 0.68, 0, 0.05, 0.04, 0.36, BLACK); } K.col(0, 0, 0.65, 0.7, 0.9); K.use(0, 0.85, 'probar la silla', (I) => I.say(null, 'Dos vueltas al pasillo y sin carné.')); }); K.ped(2.0, 11.0, -1.4, { ...doc, idle: 'phone', name: 'Doctor Sanz', lines: TXT.doctor });
  for (const x of [-5, 0, 5]) for (const z of [3.6, 10.6]) F.strip(K, x, z, 1.9, 0.26, { lamp: z < 5 ? (x ? 12 : 0) : x ? 0 : 13 }); K.lamp(0, 2.9, 6.4, '#f4f8ff', 11, 9);
  return K.finish({ dress: { pics: DRESS.clinic, max: 13, ext: 1 }, light: { sky: '#f4faff', ground: '#8a9490', intensity: 1.1 }, day: 0.6, spots: { desk: [0, 6.2, 0], ward: [0, 10.4, 0] } });
}

function cinema(K, ctx) {
  const R = { x0: -7, x1: 7, d: 22, h: 6.4, floor: st('#6a1a24', 'carpet', 1), wall: st('#6a1420', 'fans', 0.85), ceil: st('#2a1018', 'plaster', 0.9), crown: '#b8923a', skirt: '#b8923a', door: { kind: 'double', frame: '#b8923a', sign: 0 }, doorW: 2.2, doorH: 2.5 };
  K.shell(R); K.partition(-7, 6.6, 7, 6.6, R, [{ a: 2.0, w: 1.9, h: 2.5 }, { a: 12.0, w: 1.9, h: 2.5 }], 0.3); K.slab(-7, 7, 0, 6.45, 3.7, st('#e9d6b0', 'plaster', 0.8), -1); K.S(st('#e9dcc4', 'checker', 0.2)); K.quad([-7, 0.008, 6.45], [7, 0.008, 6.45], [7, 0.008, 0], [-7, 0.008, 0], null);
  // foyer
  K.at(0.3, 0, 5.0, Math.PI, () => { F.counter(K, { w: 4.2, h: 1.08, d: 0.75, st: st('#8a1c2a', 'quilt', 0.4), top: GOLD, label: 'palomitas y refrescos', use: (I) => I.shop('CINE CORAL', 'arcade'), clerk: { arch: 'casual', look: { shirt: '#c0161b', hat: 'cap', hatCol: '#d8a840', sleeve: true, dress: false }, name: 'Taquillera', lines: TXT.cineClerk, idle: 'look' }, tillX: -1.4 }); K.at(1.3, 1.09, -0.05, 0, () => { K.box(0, 0, 0, 0.7, 0.12, 0.5, lac('#c0161b'), 0.02); K.box(0, 0.72, 0, 0.74, 0.16, 0.54, lac('#c0161b'), 0.03); for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(a * 0.33, 0.12, b * 0.23, 0.03, 0.6, 0.03, GOLD); for (let i = 0; i < 40; i++) K.ball(-0.28 + K.rng() * 0.56, 0.14 + K.rng() * 0.2, -0.18 + K.rng() * 0.36, 0.045, st('#fff2c8', 'leather', 0.9, { e: 0.25 }), 0.9, 6); K.box(0, 0.7, 0, 0.6, 0.015, 0.4, st('#ffe6b0', 'plain', 1, { e: 3 })); K.pane(0, 0.42, 0.25, 0.66, 0.6, '#ffe9c0', 0.08); }); }); K.at(0.3, 0, 6.4, Math.PI, () => { F.sign(K, 's_coral', 2.75, 3.2, 1.2); K.glowWall(0, 2.7, 0.02, 2.4, '#ff8a5a', 0.4, 0.5); F.goods(K, 'r_snacks', 0, 1.5, 0.05, 2.8, 0.34, 0.2, 2); K.box(0, 1.47, 0.15, 3.0, 0.03, 0.3, GOLD); }); for (const [s, z, p] of [['L', 1.9, 'p_film1'], ['L', 4.4, 'p_film2'], ['R', 1.9, 'p_film3'], ['R', 4.4, 'p_domino']]) K.wall(s, z, 0, () => { K.box(0, 0.9, 0.05, 1.35, 1.85, 0.09, GOLD, 0.02); K.pic(p, 0, 1.83, 0.1, 1.2, 1.7, { e: 0.75 }); for (let i = 0; i < 6; i++) for (const e of [-1, 1]) K.ball(e * 0.64, 1.05 + i * 0.31, 0.1, 0.025, st('#ffe6a8', 'plain', 1, { e: 3 }), 1, 6); K.glow(0, 0.02, 0.8, 1.2, '#ffb870', 0.25); }); for (const x of [-2.2, 2.2]) for (const z of [1.0, 2.8]) { K.at(x * 1.15, 0, z, 0, () => { K.cyl(0, 0, 0, 0.16, 0.03, GOLD, 0.15, 14); K.cyl(0, 0.03, 0, 0.025, 0.9, GOLD, 0.025, 8); K.ball(0, 0.96, 0, 0.05, GOLD, 1, 10); K.col(0, 0, 0.2, 0.2, 0.95); }); } for (const x of [-2.53, 2.53]) for (let i = 0; i < 8; i++) { const f = (q) => 0.86 - Math.sin(q * Math.PI) * 0.28; K.rod([x, f(i / 8), 1 + i * 0.225], [x, f((i + 1) / 8), 1 + (i + 1) * 0.225], 0.022, st('#8a1c2a', 'carpet'), 6); }
  K.ped(3.6, 2.9, -2.0, { arch: 'casual', idle: 'chat', name: 'Cinéfilo', lines: TXT.cinephile }); K.ped(4.5, 2.4, 1.2, { arch: 'casual', idle: 'chat', name: 'Cinéfila', lines: TXT.cinephile });
  // auditorium: stepped rows facing the screen on the back wall
  K.at(0, 0, 21.9, Math.PI, () => { K.box(0, 0, 0.6, 11.4, 0.6, 1.3, st('#2a1018', 'planks', 0.4)); K.col(0, 0.6, 11.4, 1.3, 0.6, 0, { walk: true }); K.box(0, 1.0, 0.1, 10.2, 5.0, 0.1, BLACK); K.screen(0, 3.55, 0.16, 9.8, 4.7, 1.25); for (const s of [-1, 1]) K.drape(s * 5.8, 0.6, 0.35, 1.7, 5.6, cloth('#8a1420')); K.box(0, 5.8, 0.4, 13, 0.6, 0.3, cloth('#8a1420', 'quilt'), 0.05); K.glow(0, 0.03, 3.5, 5.5, '#a8c4ff', 0.25); }); K.lamp(0, 3.6, 19.6, '#b8d0ff', 26, 16);
  const seat = (x, z, y) => K.at(x, y, z, 0, () => { K.box(0, 0.36, 0.0, 0.54, 0.13, 0.5, cloth('#b01c2e'), 0.05); K.at(0, 0.44, -0.25, 0, () => K.box(0, 0, 0, 0.54, 0.62, 0.13, cloth('#b01c2e', 'quilt'), 0.05), -0.12); K.box(0.31, 0, -0.04, 0.05, 0.62, 0.5, st('#1a1014', 'plain', 0.5), 0.02); K.box(0, 0, 0, 0.3, 0.36, 0.3, BLACK); }); for (let j = 0; j < 5; j++) { const z = 9.4 + j * 1.55, y = 0.64 - j * 0.16; K.box(0, 0, z, 9.4, Math.max(0.02, y), 1.55, st('#5a1620', 'carpet', 1)); K.box(0, y, z + 0.77, 9.4, 0.012, 0.03, st('#ffcf80', 'plain', 1, { e: 1.5 })); if (y > 0.02) K.col(0, z, 9.4, 1.55, y, 0, { walk: true }); for (let i = 0; i < 12; i++) { if (i === 5 || i === 6) continue; seat(-3.6 + i * 0.655, z - 0.2, y); } K.at(0, y, 0, 0, () => { K.col(-2.3, z - 0.24, 3.3, 0.62, 0.95); K.col(2.3, z - 0.24, 3.3, 0.62, 0.95); }); }
  for (const [i, j] of [[2, 2], [3, 2], [9, 3]]) K.at(0, 0.64 - j * 0.16, 0, 0, () => K.ped(-3.6 + i * 0.655, 9.4 + j * 1.55 - 0.15, 0, { arch: K.rng.pick(['casual', 'elder', 'party']), idle: 'sit', pose: 'cinema', seat: -0.03, name: 'Espectador', lines: TXT.audience, nosnd: 1 })); K.use(0, 12.4, 'sentarte a ver la película', (I) => I.movie(), { r: 2.2, tv: 1 }); for (const s of ['L', 'R']) for (let i = 0; i < 4; i++) K.wall(s, 8.6 + i * 3.4, 0, () => { K.box(0, 2.3, 0.08, 0.22, 0.34, 0.14, GOLD, 0.03); K.wash(0, 2.6, 0.02, 1.2, 1.8, '#ff9a5a', 0.7); K.glowWall(0, 2.3, 0.018, 0.9, '#ff7a4a', 0.4); });
  K.lamp(0, 3.0, 1.6, '#ffeedd', 17, 11); K.lamp(0, 2.8, 5.8, '#ffdcb0', 9, 7); K.lamp(0, 4.6, 11, '#ff9a6a', 9, 12); for (const x of [-4.5, -1.5, 1.5, 4.5]) { K.cyl(x, 3.66, 2.6, 0.16, 0.03, st('#ffe6b0', 'plain', 1, { e: 2.6 }), 0.16, 14, 2); K.glow(x, 0.02, 2.6, 1.2, '#ffcf90', 0.15); }
  return K.finish({ dress: 0, light: { sky: '#e8b8a8', ground: '#6a3038', intensity: 0.95 }, day: 0, tv: 'film', spots: { foyer: [0, 2.4, 0], seat: [0, 12.4, 0] } });
}

function motel(K, ctx) {
  const R = { x0: -6.4, x1: 6.2, d: 8.6, h: 2.95, floor: st('#0f7a7a', 'carpet', 1), wall: st('#f6cfd8', 'leaves', 0.9), wallB: st('#0f6a6a', 'plaster', 0.8), ceil: CEIL, door: { kind: 'shop', frame: '#f4efe2' }, win: [{ side: 'F', at: 3.6, w: 3, h: 1.6, y: 0.7, view: 'street', curtain: '#ff8fb5', curtainT: 'leaves' }, { side: 'B', at: -3.6, w: 2.2, h: 1.4, y: 0.9, view: 'garden', curtain: '#0f7a7a' }] };
  K.shell(R); K.partition(-1.3, 0, -1.3, 8.6, { ...R, wall: R.wall }, [{ a: 2.6, w: 1.1, h: 2.2 }], 0.16);
  // reception
  K.at(2.8, 0, 6.4, Math.PI, () => { F.counter(K, { w: 3.2, c: '#c98a5a', label: 'pedir habitación · $25', use: (I) => I.rent(25), clerk: { arch: 'elder', look: { female: false, shirt: '#ff8fb5', hairStyle: 'N' }, name: 'Benito, noche y día', lines: TXT.motel, idle: 'look' } }); K.at(-1.1, 1.02, 0, 0, () => { K.box(0, 0, 0, 0.26, 0.06, 0.1, GOLD); }); }); K.wall('B', 2.8, 0, () => { F.sign(K, 's_flamenco', 2.4, 2.4, 1.1); K.glowWall(0, 2.4, 0.02, 1.8, '#ff7ab0', 0.5, 0.6); K.box(0, 1.0, 0.03, 2.2, 0.9, 0.05, wood('#8a5a34')); for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { K.ball(-0.9 + i * 0.257, 1.75 - j * 0.28, 0.07, 0.012, GOLD, 1, 5); if (K.rng.chance(0.7)) K.box(-0.9 + i * 0.257, 1.56 - j * 0.28, 0.075, 0.05, 0.17, 0.012, lac('#ff5d8f')); } });
  K.at(4.9, 0, 1.0, -0.6, () => { K.shade(0, 0, 0.5, 0.5); const p = st('#ff7aa2', 'plain', 0.35); for (const s of [-0.07, 0.07]) K.rod([s, 0, 0], [s, 0.8, 0], 0.014, st('#f2a03a'), 6); K.ball(0, 0.98, 0, 0.25, p, 0.75, 14, 1.25); const n = [[0, 1.02, 0.26], [0, 1.25, 0.38], [0, 1.45, 0.28], [0, 1.62, 0.3], [0, 1.7, 0.4]]; for (let i = 1; i < n.length; i++) K.rod(n[i - 1], n[i], 0.05, p, 9); K.ball(0, 1.7, 0.41, 0.08, p, 0.9, 10); K.rod([0, 1.69, 0.46], [0, 1.6, 0.56], 0.03, BLACK, 7, 0.008); K.col(0, 0, 0.5, 0.6, 1.6); K.use(0, 0.95, 'saludar al flamenco', (I) => I.say(null, I.pick(['Plástico de primera. Mirada de segunda.', 'Se llama Julio. Lo pone en la pata.']))); }); K.wall('L', 3.4, 0, () => { F.sofa(K, { c: '#ff8a6a', t: 'leaves' }); F.picture(K, 'a_flam', 1.85, 1.3); }); K.at(3.9, 0, 3.4, 0, () => F.coffee(K, { round: 1 })); K.wall('L', 7.4, 0, () => F.vending(K, { c: '#0f6a6a' })); K.at(-0.85, 0, 7.9, 0, () => F.plant(K, { k: 'palm', s: 1.1 })); F.rug(K, 2.6, 3.4, 2.4, 2.0, 'rugB', '#ff8fb5'); F.pendant(K, 2.6, 3.6, { k: 'globe', lamp: 9 }); K.lamp(2.8, 2.5, 7.2, '#ffb8c8', 7, 7);
  // room 7, always vacant and always slept in
  K.wall('R', 5.4, 0, () => F.bed(K, { w: 1.8, c: '#ff8a6a', t: 'leaves', hh: 1.1, pad: '#0f7a7a', messy: 1, label: 'dormir' })); for (const z of [4.1, 6.7]) K.wall('R', z, 0, () => F.night(K, { lamp: z < 5 ? 6 : 0, b: '#ff8fb5' })); K.at(-1.38, 0, 5.4, -Math.PI / 2, () => F.tv(K, { unit: 1.3, w: 1.0 })); K.wall('R', 5.4, 0, () => F.picture(K, 'a_mar', 1.95, 1.1)); K.wall('F', -4.0, 0, () => { F.dresser(K, { what: 'hotel', c: '#c98a5a' }); F.mirror(K, 1.6, 0.9, 0.8); }); K.wall('F', -5.7, 0, () => F.wardrobe(K, { w: 1.0, mirror: 0, own: 0 })); K.at(-1.38, 0, 1.4, -Math.PI / 2, () => F.picture(K, 'n_normas', 1.6, 0.4)); K.wall('B', -2.0, 0, () => F.armchair(K, { c: '#0f7a7a' })); F.fan(K, -3.8, 4.2); K.lamp(-3.6, 2.3, 4.0, '#ffd0a0', 7, 8);
  return K.finish({ dress: { max: 5 }, light: { sky: '#ffe8e0', ground: '#6a6a60', intensity: 1.0 }, day: 0.6, spots: { room: [-3.6, 2.4, 0] } });
}

// one motel room, straight from the walkway outside: no lobby and no lift
function motelRoom(K, ctx) {
  const r = K.rng, [ac, wc, bed] = r.pick([['#0f7a7a', '#f6cfd8', '#ff8a6a'], ['#8a3b5a', '#f2e2b8', '#35b3aa'], ['#2f5a8a', '#dff0e6', '#f2b134']]);
  const R = { x0: -3.1, x1: 3.1, d: 7.0, h: 2.85, floor: st(ac, 'carpet', 1), wall: st(wc, 'leaves', 0.9), wallB: st(shadeHex(ac, 0.9), 'plaster', 0.8), ceil: CEIL, door: { kind: 'shop', frame: '#f4efe2' }, win: [{ side: 'F', at: 1.95, w: 1.7, h: 1.4, y: 0.85, view: 'street', curtain: bed, curtainT: 'leaves' }] };
  K.shell(R); K.partition(-3.1, 4.9, 3.1, 4.9, { ...R, wall: R.wall }, [{ a: 1.2, w: 1.0, h: 2.15 }], 0.14);
  K.wall('L', 2.9, 0, () => { F.bed(K, { w: 1.7, c: bed, t: 'leaves', hh: 1.1, pad: ac, messy: r.chance(0.6) ? 1 : 0, label: 'dormir' }); F.picture(K, r.pick(['a_mar', 'a_flam']), 1.95, 1.0); });
  for (const z of [1.65, 4.15]) K.wall('L', z, 0, () => F.night(K, { lamp: z < 3 ? 6 : 0 }));
  K.wall('R', 2.9, 0, () => F.tv(K, { unit: 1.3, w: 1.0 })); K.wall('R', 1.2, 0, () => F.armchair(K, { c: ac })); K.wall('R', 4.2, 0, () => F.wardrobe(K, { w: 0.9, mirror: 0, own: 0 })); K.at(1.0, 0, 4.8, Math.PI, () => F.picture(K, 'n_normas', 1.6, 0.4));
  F.rug(K, 0.1, 2.9, 1.5, 1.9, 'rugA', shadeHex(bed, 0.9)); F.fan(K, 0, 2.7); K.lamp(0.2, 2.3, 2.6, '#ffd0a0', 7, 8);
  // bathroom behind the partition
  K.S(st('#dfe9e6', 'tile', 0.35)); K.quad([-3.1, 0.008, 7.0], [3.1, 0.008, 7.0], [3.1, 0.008, 4.97], [-3.1, 0.008, 4.97], null);
  K.wall('B', 1.9, 0, () => F.tub(K)); K.wall('B', 0.1, 0, () => F.toilet(K)); K.wall('B', -1.5, 0, () => F.basin(K)); K.glow(0, 2.84, 6.0, 1.2, '#fff0d8', 0.6); K.lamp(-0.4, 2.4, 6.0, '#ffe9cc', 5, 5);
  if (r.chance(0.45)) K.ped(-0.6, 3.9, 0.9, { arch: 'tourist', idle: 'phone', name: 'Huésped', lines: TXT.guest });
  return K.finish({ dress: { max: 4 }, light: { sky: '#ffe8e0', ground: '#6a6a60', intensity: 1.0 }, day: 0.55, spots: { room: [0.4, 2.6, 0] } });
}

const CARS = {};
function carMesh(K, key, x, y, z, ry, color) { // a real car of the game, one mesh, drawn with its own parts
  try {
    const C = CARS[key + color] || (CARS[key + color] = { m: buildModel(key), geos: [] }), m = C.m, geos = C.geos, paint = new THREE.Color(color); if (!geos.length) { const names = Object.keys(m.parts).filter((n) => !['decal', 'glass', 'rev'].includes(n) && m.parts[n]);
    for (const n of names) for (let g of [].concat(m.parts[n])) { if (!g?.attributes?.position) continue; g = g.index ? g.toNonIndexed() : g; const nn = g.attributes.position.count, c = new Float32Array(nn * 3), old = g.attributes.color; for (let i = 0; i < nn; i++) { const q = old ? [old.getX(i), old.getY(i), old.getZ(i)] : [0.5, 0.5, 0.5]; const b = n === 'body'; c[i * 3] = b ? paint.r * q[0] : q[0]; c[i * 3 + 1] = b ? paint.g * q[1] : q[1]; c[i * 3 + 2] = b ? paint.b * q[2] : q[2]; } geos.push([g.attributes.position.array, g.attributes.normal?.array, c, n === 'body' ? 0.25 : 0.5]); } }
    const B = K.o; K.at(x, y, z, ry, () => { K.S({ c: '#ffffff', r: 0.3 }); for (const [p, nr, c, ro] of geos) { K.ro = ro; const n0 = p.length / 3; for (let i = 0; i < n0; i += 3) { B.room(); const id = []; for (let k = 0; k < 3; k++) { const q = (i + k) * 3; K.r = c[q]; K.g = c[q + 1]; K.bl = c[q + 2]; id.push(K.V(B, p[q], p[q + 1], p[q + 2], nr ? nr[q] : 0, nr ? nr[q + 1] : 1, nr ? nr[q + 2] : 0, p[q] * 0.3, p[q + 2] * 0.3)); } K.T(B, id[0], id[1], id[2]); } } for (const w of m.wheels || []) K.at(w.x, w.r, w.z, 0, () => { K.cyl(0, -w.w / 2, 0, w.r, w.w, st('#1b1c1f', 'plain', 0.8), w.r, 18); K.cyl(0, -w.w / 2 - 0.006, 0, w.r * 0.62, w.w + 0.012, CHROME, w.r * 0.62, 12); }, 0, Math.PI / 2); });
    return m;
  } catch (e) { console.warn('[interiors car]', e); return null; }
}
function workshop(K, ctx) {
  const R = { x0: -7, x1: 7, d: 14, h: 4.8, floor: st('#8a857c', 'concrete', 0.45), wall: st('#e6dcc8', 'plaster', 0.9), dado: { ...st('#c0392b', 'plaster', 0.6), h: 1.3, cap: '#ffd23f' }, ceil: st('#8a9298', 'corrug', 0.7), crown: null, skirt: '#2b2f36', door: { kind: 'metal', c: '#b3261a' }, win: [{ side: 'F', at: 4.2, w: 3.6, h: 3.3, y: 0.0, view: 'street', nx: 4, ny: 4, frame: '#8f98a0', sill: 0, bar: 0.07, sun: 0.9 }, { side: 'B', at: -3, w: 3, h: 0.9, y: 3.2, view: 'street', sill: 0, frame: '#4a5058', sun: 0.4 }] };
  K.shell(R); K.S(st('#ffd23f', 'concrete', 0.6)); for (const x of [1.6, 6.4]) K.quad([x - 0.06, 0.008, 12], [x + 0.06, 0.008, 12], [x + 0.06, 0.008, 0.6], [x - 0.06, 0.008, 0.6], null); for (const [x, z, s] of [[3.6, 5.5, 1.1], [-1.2, 8.6, 0.7], [4.4, 9.6, 0.8]]) K.shade(x, z, s, s * 0.7, 0.5, 0.012, 0.5);
  // the patient on the two-post lift
  K.at(4.0, 0, 7.4, 0, () => { for (const s of [-1, 1]) { K.box(s * 1.45, 0, 0, 0.26, 3.4, 0.34, lac('#2f6fb0'), 0.02); K.box(s * 1.45, 0, 0, 0.5, 0.06, 0.8, lac('#2f6fb0')); K.box(s * 1.05, 1.55, 0.35, 0.7, 0.09, 0.12, STEEL); K.box(s * 1.05, 1.55, -0.35, 0.7, 0.09, 0.12, STEEL); K.col(s * 1.45, 0, 0.3, 0.4, 3.4, 0, { plan: 1 }); } K.box(0, 3.4, 0, 3.2, 0.16, 0.34, lac('#2f6fb0'), 0.02); K.shade(0, 0, 1.6, 3.6, 0.45, 0.013, 0.6); carMesh(K, 'muscle', 0, 1.42, 0, Math.PI, '#ffb703'); K.col(0, 0, 1.9, 4.6, 3.0, 1.55); K.use(-2.0, 0.4, 'mirar los bajos', (I) => I.say(null, I.pick(TXT.under)), { r: 1.4 }); });
  K.at(-2.4, 0, 9.4, 0.5, () => { carMesh(K, 'compact', 0, 0, 0, 0, '#2a9d8f'); K.shade(0, 0, 1.6, 3.6, 0.6, 0.013, 0.3); K.col(0, 0, 1.9, 4.0, 1.35, 0, { plan: 1 }); });
  K.wall('R', 4.4, 0, () => { F.workbench(K, 3.2); F.toolwall(K, 3.2, 1.3, 1.25); }); K.wall('R', 7.6, 0, () => { K.shade(0, 0.3, 0.9, 0.5); K.box(0, 0.1, 0.3, 0.9, 1.0, 0.5, lac('#d62839'), 0.02); for (let i = 0; i < 6; i++) { K.box(0, 0.14 + i * 0.155, 0.555, 0.82, 0.13, 0.012, lac('#e84a55')); K.box(0, 0.22 + i * 0.155, 0.57, 0.6, 0.015, 0.015, CHROME); } K.at(0.1, 1.1, 0.3, 0.3, () => F.item(K, 'mug')); K.col(0, 0.3, 0.9, 0.55, 1.1); K.use(0, 1.0, 'registrar las herramientas', (I, u) => I.search(u, 'tool'), { loot: 1 }); }); K.wall('R', 9.4, 0, () => F.shelf(K, { w: 2.0, rows: ['r_cans', 'r_boxes', 'r_tools'], metal: 1, h: 2.4 })); K.wall('R', 12, 0, () => { K.at(0, 0, 0.4, 0, () => F.tyres(K, 5)); K.at(0.75, 0, 0.45, 0, () => F.tyres(K, 3)); K.at(-0.75, 0, 0.45, 0, () => F.tyres(K, 4)); });
  K.wall('B', 5.4, 0, () => { K.at(-0.8, 0, 0.4, 0, () => F.drum(K, '#2f6fb0')); K.at(0, 0, 0.4, 0, () => F.drum(K, '#d62839')); }); K.wall('B', 1.0, 0, () => { F.sign(K, 's_tito', 2.9, 3.2, 0.8); K.at(0, 0, 0, 0, () => { K.shade(0, 0.6, 1.0, 1.1); for (const s of [-1, 1]) K.rod([s * 0.5, 0, 0.2], [0, 2.0, 0.6], 0.03, lac('#ff8a1f')); K.rod([0, 2.0, 0.6], [0, 1.9, 1.5], 0.035, lac('#ff8a1f')); K.rod([0, 1.9, 1.45], [0, 1.25, 1.45], 0.01, STEEL); K.box(0, 0.75, 1.45, 0.55, 0.42, 0.62, st('#5a5f66', 'brushed', 0.4, { m: 0.8 }), 0.03); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) K.cyl(s * 0.18, 1.1, 1.25 + i * 0.13, 0.05, 0.1, CHROME, 0.05, 8); K.box(0, 1.17, 1.45, 0.24, 0.1, 0.5, lac('#d62839'), 0.03); K.col(0, 1.45, 0.6, 0.7, 1.2); K.col(0, 0.4, 1.0, 0.5, 1.9); }); });
  K.wall('L', 11.6, 0, () => { F.sofa(K, { c: '#6b8f71', w: 1.9, cushions: 1, line: 'Se hunde por el lado de Tito.' }); F.picture(K, 'p_car', 1.75, 0.8, '#22252b'); }); K.wall('L', 9.4, 0, () => F.fridge(K, { c: '#ffd23f' })); K.wall('F', -3.0, 0, () => { F.picture(K, 'p_obra', 1.9, 0.8, '#22252b'); }); K.wall('F', -5.4, 0, () => { F.desk(K, { w: 1.6, c: '#8a6a4a', scr: 'x_solit', lines: TXT.titoPc }); F.picture(K, 'p_domino', 1.9, 0.6); }); K.at(-4.9, 0, 6.6, 0.4, () => { K.shade(0, 0, 0.9, 0.5); K.box(0, 0.1, 0, 0.5, 0.05, 1.2, lac('#d62839'), 0.02); K.box(0, 0.15, -0.45, 0.4, 0.06, 0.26, BLACK, 0.02); for (const a of [-1, 1]) for (const b of [-0.5, 0.5]) K.ball(a * 0.2, 0.05, b, 0.05, BLACK, 1, 6); K.at(0.0, 0.16, 0.2, 0, () => { for (const s of [-0.12, 0.12]) K.box(s, 0, 0, 0.16, 0.16, 0.8, cloth('#2f4a7a'), 0.06); }); }); K.at(0.8, 0, 4.2, 0, () => { K.at(0, 0, 0, 0.3, () => F.cat(K, '#6a6a70')); K.use(0, 0, 'saludar al gato del taller', (I) => I.say(null, 'Se llama Bujía. Tito dice que lleva las cuentas.'), { r: 1 }); });
  K.ped(-1.0, 5.2, 0.6, { arch: 'worker', idle: 'hang', name: 'Aprendiz', lines: TXT.apprentice, route: [[-1.0, 5.2, 0.6, 'hang'], [1.9, 7.8, 1.4, 'inspect', 12], [-4.8, 4.4, -1.6, 'look', 9]] }); for (const [x, z] of [[-3.5, 4.2], [3.8, 4.6], [-3, 9.8], [3.8, 10.4]]) { K.at(x, 0, z, 0, () => { K.rod([0, 4.2, 0], [0, 4.8, 0], 0.008, BLACK); K.cyl(0, 3.95, 0, 0.32, 0.26, lac('#ffd23f'), 0.07, 16, 0); K.ring(0, 3.97, 0, 0.03, 0.31, st('#fff0cc', 'plain', 1, { e: 3 }), 14); K.lamp(0, 3.5, 0, '#ffe0b0', 20, 13); K.glow(0, 0.02, 0, 2.6, '#ffcf8a', 0.14); }); }
  return K.finish({ dress: { pics: DRESS.works, max: 6, ext: 1 }, light: { sky: '#fff2e0', ground: '#6a6258', intensity: 0.9 }, day: 0.6, spots: { tito: [-1.0, 3.4, 0] } });
}

function bank(K, ctx) {
  const R = { x0: -8, x1: 8, d: 15, h: 5.6, floor: FLOORS.marble, wall: st('#efe6d2', 'marble', 0.3), wallB: st('#0b3d5c', 'slats', 0.4), ceil: st('#f4efe2', 'plaster', 0.8), crown: '#d8a840', skirt: '#0b3d5c', door: { kind: 'double', frame: '#d8a840', sign: 0 }, doorW: 2.2, doorH: 2.6, win: [{ side: 'F', at: 4.6, w: 2.4, h: 3.4, y: 0.9, view: 'street', nx: 2, ny: 3, frame: '#d8a840' }, { side: 'F', at: -4.6, w: 2.4, h: 3.4, y: 0.9, view: 'street', nx: 2, ny: 3, frame: '#d8a840' }] };
  K.shell(R); for (const x of [-5.4, 5.4]) for (const z of [3.4, 7.2]) K.at(x, 0, z, 0, () => { K.shade(0, 0, 0.9, 0.9); K.box(0, 0, 0, 0.95, 0.25, 0.95, st('#0b3d5c', 'marble', 0.2), 0.02); K.cyl(0, 0.25, 0, 0.36, 4.75, st('#f7f0e0', 'marble', 0.2), 0.3, 20, 0); K.box(0, 5.0, 0, 0.9, 0.3, 0.9, GOLD, 0.05); K.col(0, 0, 0.8, 0.8, 5.6, 0, { plan: 1 }); });
  K.at(0, 0, 9.6, Math.PI, () => { K.shade(0, 0, 9, 0.8, 0.6); K.box(0, 0, 0, 9.4, 1.05, 0.7, st('#5a321c', 'wood', 0.2), 0.01); for (let i = 0; i < 9; i++) K.box(-4.16 + i * 1.04, 0.15, 0.356, 0.86, 0.75, 0.02, st('#7a4a2c', 'wood', 0.25), 0.012); K.box(0, 1.05, 0.02, 9.5, 0.06, 0.85, st('#f4efe2', 'marble', 0.12), 0.015); for (let i = 0; i < 5; i++) K.box(-4.6 + i * 2.3, 1.11, 0, 0.08, 1.3, 0.3, GOLD); K.box(0, 2.41, 0, 9.4, 0.12, 0.34, GOLD, 0.02); K.pane(0, 1.82, 0, 9.2, 1.1, '#cfe8ee', 0.1); for (let i = 0; i < 4; i++) { K.pic(['s_caja', 's_info', 's_caja', 's_reserva'][i], -3.45 + i * 2.3, 2.7, 0.0, 0.9, 0.3, { e: 0.9 }); if (i !== 3) K.ped(-3.45 + i * 2.3, -0.75, 0, { arch: 'business', idle: 'look', name: 'Cajera', lines: TXT.teller, role: 'clerk', look: { bag: false } }); K.use(-3.45 + i * 2.3, 0.95, i === 3 ? 'llamar a la ventanilla' : 'hablar con caja', (I) => I.say(i === 3 ? null : 'Cajera', I.pick(i === 3 ? ['"Reservado". Está vacía desde 1994.'] : TXT.teller)), { r: 1.05 }); } K.col(0, 0, 9.5, 0.8, 2.5, 0, { plan: 1 }); K.box(-6.4, 0, 0, 3.2, 1.05, 0.12, st('#5a321c', 'wood', 0.2)); K.col(-6.4, 0, 3.2, 0.14, 1.05); K.box(5.0, 0, 0, 0.6, 1.05, 0.12, st('#5a321c', 'wood', 0.2)); K.col(5.0, 0, 0.6, 0.14, 1.05); K.box(7.4, 0, 0, 1.2, 1.05, 0.12, st('#5a321c', 'wood', 0.2)); K.col(7.4, 0, 1.2, 0.14, 1.05); K.at(6.72, 0, -0.5, 0.35, () => K.box(0, 0.2, 0, 0.06, 0.8, 1.0, st('#7a4a2c', 'wood', 0.25), 0.01)); });
  // the vault everybody talks about
  K.wall('B', 0, 0, () => { K.box(0, 0, 0.1, 4.2, 4.2, 0.2, st('#6a737c', 'brushed', 0.35, { m: 0.7 }), 0.02); K.at(0, 2.05, 0.2, 0, () => { K.cyl(0, 0, 0, 1.6, 0.35, st('#aeb6be', 'brushed', 0.25, { m: 0.9 }), 1.5, 36); K.cyl(0, 0.35, 0, 1.15, 0.08, st('#8f98a0', 'brushed', 0.25, { m: 0.9 }), 1.1, 32); for (let i = 0; i < 16; i++) { const a = i * TAU / 16; K.cyl(Math.cos(a) * 1.36, 0.34, Math.sin(a) * 1.36, 0.07, 0.06, GOLD, 0.06, 10); } K.cyl(0, 0.43, 0, 0.16, 0.22, GOLD, 0.12, 16); }, Math.PI / 2); K.part(0, 2.05, 0.86, 0, (Q) => { for (let i = 0; i < 5; i++) { const a = i * TAU / 5; Q.rod([0, 0, 0], [Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0], 0.03, GOLD, 8); Q.ball(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0, 0.06, GOLD, 1, 9); } }, (m, t) => { m.rotation.z = Math.sin(t * 0.15) * 0.5; }); K.wash(0, 4.2, 0.02, 4.4, 1.2, '#ffd9a0', 0.5); K.col(0, 0.4, 4.2, 0.9, 4.2); K.use(0, 1.5, 'mirar la cámara acorazada', (I) => I.say(null, I.pick(['Tres toneladas de acero. Y la llave, bajo el felpudo.', 'Hola otra vez, preciosa.'])), { r: 1.6 }); }); K.at(0, 0, 9.4, Math.PI, () => { K.at(0, 0, 0, 0, () => F.sign(K, 's_banco', 3.6, 4.2, 0.9)); });
  F.rug(K, 0, 4.6, 3.0, 6.0, 'persian', '#0b3d5c'); for (const s of [-1, 1]) K.at(s * 3.1, 0, 5.4, s * -Math.PI / 2, () => { F.bench(K, 2.4, '#0b3d5c'); }); for (const x of [-1.4, 1.4]) for (const z of [6.6, 8.0]) K.at(x, 0, z, 0, () => { K.cyl(0, 0, 0, 0.15, 0.03, GOLD, 0.14, 14); K.cyl(0, 0.03, 0, 0.022, 0.92, GOLD, 0.022, 8); K.ball(0, 0.98, 0, 0.045, GOLD, 1, 8); K.col(0, 0, 0.2, 0.2, 0.95); }); for (const x of [-1.4, 1.4]) K.rod([x, 0.88, 6.6], [x, 0.88, 8.0], 0.02, cloth('#8a1c2a'), 6);
  for (const s of ['L', 'R']) { K.wall(s, 1.6, 0, () => { K.shade(0, 0.3, 0.8, 0.5); K.box(0, 0, 0.3, 0.8, 1.9, 0.55, lac('#0b3d5c'), 0.04); K.pic('x_cajero', 0, 1.3, 0.58, 0.5, 0.42, { e: 1.4 }); K.box(0, 0.95, 0.62, 0.5, 0.05, 0.16, STEEL); K.col(0, 0.3, 0.8, 0.6, 1.9); K.use(0, 1.05, 'usar el cajero', (I) => I.say(null, I.pick(TXT.atm))); }); } K.at(5.6, 0, 11.2, 0, () => { F.desk(K, { c: '#5a321c', lines: ['"Director: fuera hasta que se aclare lo del otro día".'] }); }); K.wall('L', 13, 0, () => F.cabinet(K, 3, '#0b3d5c')); K.at(-5.8, 0, 11.0, 0, () => { K.box(0, 0, 0, 1.6, 0.8, 0.9, STEEL, 0.02); for (let i = 0; i < 18; i++) K.box(-0.6 + (i % 6) * 0.24, 0.8 + ((i / 6) | 0) * 0.055, 0, 0.2, 0.05, 0.4, st('#7aa86a', 'plain', 0.8)); K.shade(0, 0, 1.6, 0.9); K.col(0, 0, 1.6, 0.9, 1.0); K.use(0, 0.95, 'contar billetes ajenos', (I, u) => I.search(u, 'bank'), { loot: 1 }); });
  K.ped(3.0, 1.6, -0.3, { arch: 'cop', look: { shirt: '#5a6a4a', pants: '#2b2f26', hat: 'cap', hatCol: '#2b2f26' }, idle: 'hang', name: 'Guardia', lines: TXT.guard, route: [[3.0, 1.6, -0.3, 'guard', 14], [-3.6, 1.8, 0.4, 'guard', 10]] }); K.ped(0.4, 7.4, 0, { arch: 'elder', idle: 'look', name: 'Señor de la cola', lines: TXT.queue }); K.ped(-3.1, 5.9, Math.PI / 2, { arch: 'casual', idle: 'sit', seat: 0.03, name: 'Cliente', lines: TXT.queue }); for (const x of [-3.2, 3.2]) K.at(x, 0, 5.4, 0, () => { K.rod([0, 4.4, 0], [0, 5.6, 0], 0.015, GOLD); K.cyl(0, 4.25, 0, 0.55, 0.05, GOLD, 0.55, 20); for (let i = 0; i < 8; i++) K.ball(Math.cos(i * 0.785) * 0.52, 4.38, Math.sin(i * 0.785) * 0.52, 0.07, st('#fff0cc', 'plain', 1, { e: 2.8 }), 1.3, 8); K.glow(0, 5.59, 0, 2, '#ffcf90', 0.4); K.lamp(0, 3.9, 0, '#ffe0b0', 22, 14); }); K.lamp(0, 4.0, 12.6, '#dfeaff', 13, 9); K.lamp(0, 4.2, 9, '#ffe0b0', 12, 10);
  return K.finish({ dress: { pics: DRESS.office, max: 5, ext: 1 }, light: { sky: '#fff4e2', ground: '#8a7a64', intensity: 0.95 }, day: 0.45, spots: { hall: [0, 4.0, 0], vault: [0, 12.6, 0] } });
}

function terminal(K, ctx) {
  const X = 66, D = 45, H = 9, R = { x0: -X / 2, x1: X / 2, d: 46, h: H, floor: st('#dfe3e4', 'terrazzo', 0.14), wall: st('#eef1f2', 'plaster', 0.8), ceil: st('#f4f6f6', 'slats', 0.8, { s: 0.4 }), crown: null, skirt: '#0f4c81', door: { kind: 'double', frame: '#0f4c81', sign: 0 }, doorW: 3.2, doorH: 2.6 };
  R.win = []; for (let i = 0; i < 6; i++) { const x = -27.5 + i * 11; R.win.push({ side: 'B', at: x, w: Math.abs(x) < 6 ? 8 : 9.6, h: Math.abs(x) < 6 ? 4.4 : 6.6, y: Math.abs(x) < 6 ? 3.0 : 0.7, view: 'field', nx: 5, ny: 2, frame: '#4a5a68', sill: 0, bar: 0.09, sun: 0.6 }); if (Math.abs(x) > 6) R.win.push({ side: 'F', at: x, w: 9.6, h: 5.6, y: 0.7, view: 'street', nx: 5, ny: 2, frame: '#4a5a68', sill: 0, bar: 0.09, sun: 0.6 }); } K.shell(R);
  // airside door straight opposite
  K.wall('B', 0, 0, () => { K.box(0, 0, 0.0, 3.6, 2.8, 0.1, '#0f4c81'); K.S({ c: '#ffffff', view: 'field', r: 0.1 }); K.quad([-1.6, 0, 0.055], [1.6, 0, 0.055], [1.6, 2.6, 0.055], [-1.6, 2.6, 0.055], null); K.box(0, 0, 0.08, 0.08, 2.6, 0.05, '#0f4c81'); K.pic('s_salida', 0, 3.1, 0.06, 1.8, 0.6, { e: 1.4 }); K.glow(0, 0.02, 1.4, 1.8, '#ffffff', 0.2); });
  // check-in hall
  for (let i = 0; i < 6; i++) { const x = 9 + (i % 6) * 3.4; K.at(x, 0, 11, Math.PI, () => { K.shade(0, 0, 2.2, 0.8); K.box(0, 0, 0, 2.0, 1.05, 0.6, lac(i & 1 ? '#0f4c81' : '#f2b134'), 0.03); K.box(0, 1.05, 0, 2.1, 0.05, 0.7, WHITE, 0.01); K.box(0.4, 1.1, 0, 0.45, 0.32, 0.03, BLACK); K.box(1.5, 0, -0.6, 0.7, 0.35, 2.2, STEEL, 0.02); K.box(1.5, 0.35, -0.6, 0.6, 0.02, 2.1, st('#1c1d20', 'corrug', 0.7)); K.col(0, 0, 2.0, 0.7, 1.05); K.col(1.5, -0.6, 0.7, 2.2, 0.55); K.box(0, 2.6, -0.3, 2.0, 0.5, 0.08, BLACK); K.pic(['s_a1', 's_a2', 's_a3'][i % 3], 0, 2.85, -0.25, 0.42, 0.42, { e: 1.2 }); K.use(0, 0.95, 'facturar', (I) => I.say('Facturación', I.pick(TXT.checkin)), { r: 1.1 }); }); if (i < 3) K.ped(x, 11.9, Math.PI, { arch: 'business', look: { shirt: '#0f4c81', bag: false }, idle: 'look', name: 'Facturación', lines: TXT.checkin }); } K.at(17.5, 0, 14.5, Math.PI, () => { K.box(0, 0, 0, 24, 3.3, 0.3, st('#0f4c81', 'plaster', 0.6)); F.sign(K, 's_garza', 2.6, 5, 0.7, 0.2); K.pic('a_mar', -7, 1.9, 0.17, 3.6, 2.4); K.pic('p_sol', 7, 1.75, 0.17, 2.0, 2.9); K.col(0, 0, 24, 0.3, 3.3, 0, { plan: 1 }); });
  // big board over the middle
  K.at(0, 0, 15.5, Math.PI, () => { for (const s of [-1, 1]) K.box(s * 4.6, 0, 0, 0.35, 6.6, 0.35, st('#0f4c81', 'plain', 0.4), 0.03); for (const s of [-1, 1]) K.col(s * 4.6, 0, 0.4, 0.4, 6.6, 0, { plan: 1 }); K.box(0, 3.4, 0, 9.0, 3.2, 0.3, BLACK, 0.03); K.pic('n_board', 0, 5.0, 0.16, 8.7, 2.99, { e: 1.5 }); K.at(0, 0, 0, Math.PI, () => K.pic('n_board', 0, 5.0, 0.16, 8.7, 2.99, { e: 1.5 })); K.use(0, 2.5, 'leer las salidas', (I) => I.say(null, I.pick(TXT.board)), { r: 2.4 }); });
  K.at(0, 0, 9.5, Math.PI, () => { K.shade(0, 0, 2.6, 1.6); K.cyl(0, 0, 0, 1.25, 1.05, lac('#f2b134'), 1.25, 28); K.cyl(0, 1.05, 0, 1.4, 0.06, WHITE, 1.4, 28); K.cyl(0, 1.1, 0, 0.12, 1.1, STEEL, 0.12, 10); K.at(0, 2.45, 0, 0, () => { K.pic('s_info', 0, 0, 0.13, 1.9, 0.63, { e: 1.3 }); K.box(0, -0.32, 0, 2, 0.64, 0.24, BLACK, 0.03); }); K.col(0, 0, 2.5, 2.5, 1.1); K.use(0, 1.85, 'pedir información', (I) => I.say('Información', I.pick(TXT.info)), { r: 1.4 }); K.ped(0.5, -1.62, 0, { arch: 'business', look: { female: true, shirt: '#f2b134', dress: false, bag: false }, idle: 'look', name: 'Información', lines: TXT.info }); });
  // café and shop on the right
  K.at(-21, 0, 12, Math.PI, () => { K.box(0, 0, -2.4, 12, 3.4, 0.2, st('#1f6f78', 'slats', 0.5)); K.col(0, -2.4, 12, 0.2, 3.4, 0, { plan: 1 }); F.bar(K, 6, { c: '#1f6f78', top: '#e9dcc4', sc: '#f2b134' }); K.at(0, 0, -2.3, 0, () => { F.goods(K, 'r_liquor', 0, 1.2, 0.05, 6, 0.36, 0.2, 2); K.box(0, 1.17, 0.14, 6.2, 0.03, 0.26, WHITE); F.sign(K, 'n_precios', 2.4, 1.8, 0.8); F.neon(K, 's_neoncafe', -3.4, 2.4, 0, 1.6, '#ffb347', 0.5); }); K.ped(0.5, -0.9, 0, { arch: 'casual', look: { shirt: '#1f6f78' }, idle: 'look', name: 'Barista', lines: TXT.clerk.cafe, role: 'clerk' }); K.use(0.5, 1.3, 'pedir algo', (I) => I.shop('CAFÉ PUNTA GARZA', 'cafe'), { r: 1.8, pri: 1 }); }); for (const [x, z] of [[-24, 7], [-20.5, 8], [-17, 7]]) K.at(x, 0, z, 0.4, () => { F.table(K, { w: 0.85, d: 0.85, round: 1, c: '#e9dcc4', leg: BLACK }); for (const q of [0.3, 2.4, 4.5]) K.at(Math.sin(q) * 0.7, 0, Math.cos(q) * 0.7, q + Math.PI, () => F.chair(K, { k: 'cafe', seat: '#1f6f78', st: BLACK })); K.at(0, 0.76, 0, 0, () => F.item(K, 'mug')); }); K.at(-29.5, 0, 9, Math.PI / 2, () => { F.vending(K, { c: '#0f4c81' }); K.at(1.2, 0, 0, 0, () => F.vending(K)); });
  // security: arch and belts
  K.at(0, 0, 24, 0, () => { K.partition(-33, 0, -4.4, 0, { ...R, trim: '#4a5a68', skirt: null }, [{ a: 14, w: 22, y0: 1.0, h: 1.6, kind: 'glass' }], 0.2, null, 3.1); K.partition(4.4, 0, 33, 0, { ...R, trim: '#4a5a68', skirt: null }, [{ a: 14, w: 22, y0: 1.0, h: 1.6, kind: 'glass' }], 0.2, null, 3.1); for (const x of [-1.5, 1.5]) { for (const s of [-0.55, 0.55]) { K.box(x + s, 0, 0, 0.14, 2.25, 0.5, st('#d8dde2', 'plain', 0.4), 0.02); K.col(x + s, 0, 0.14, 0.5, 2.25); } K.box(x, 2.2, 0, 1.24, 0.25, 0.5, st('#d8dde2', 'plain', 0.4), 0.02); K.box(x, 2.28, -0.255, 0.5, 0.08, 0.01, st('#5dff9b', 'plain', 1, { e: 2 })); } K.at(3.3, 0, 0, 0, () => { K.box(0, 0, 0, 0.9, 0.7, 4.4, STEEL, 0.02); K.box(0, 0.7, 0, 0.8, 0.02, 4.3, st('#1c1d20', 'corrug', 0.7)); K.box(0, 0.7, 0.2, 1.05, 0.9, 1.6, st('#0f4c81', 'plain', 0.4), 0.04); for (const [z, c] of [[-1.4, '#d9b27a'], [1.6, '#3a6a7a']]) K.box(0, 0.72, z, 0.5, 0.3, 0.6, st(c, 'leather', 0.5), 0.03); K.col(0, 0, 0.95, 4.4, 1.6); }); K.at(0, 0, -0.2, Math.PI, () => K.at(0, 0, 0, 0, () => { K.box(0, 2.7, 0, 5, 1.1, 0.12, '#22252b', 0.02); K.pic('s_control', 0, 3.25, 0.07, 4.2, 1.05, { e: 1.1 }); })); K.ped(-2.9, 1.2, Math.PI, { arch: 'cop', look: { shirt: '#22252b', pants: '#15161a', hat: null }, idle: 'hang', name: 'Seguridad', lines: TXT.security }); });
  // gates
  for (let j = 0; j < 2; j++) for (const x of [-22, -13, 13, 22]) for (const s of [0, Math.PI]) K.at(x, 0, 31 + j * 6, s, () => { F.bench(K, 5.2, j ? '#0f4c81' : '#f2b134', { use: s === 0 }); }); for (const [i, x] of [[0, -22], [1, -13], [2, 13]]) K.at(x, 0, 43.4, Math.PI, () => { K.shade(0, 0, 1.6, 0.6); K.box(0, 0, 0, 1.5, 1.08, 0.55, lac('#0f4c81'), 0.03); K.box(0, 2.9, 0, 2.4, 0.9, 0.1, BLACK, 0.02); K.pic(['s_a1', 's_a2', 's_a3'][i], -0.8, 3.35, 0.06, 0.7, 0.7, { e: 1.3 }); K.rod([0, 3.8, 0], [0, 9, 0], 0.02, STEEL); K.pic('x_term', 0.35, 3.35, 0.06, 1.3, 0.76, { e: 1.2 }); K.col(0, 0, 1.5, 0.6, 1.1); }); for (const [x, z] of [[-17.5, 34], [17.5, 34], [-30, 28], [30, 28], [-6, 28], [6, 28], [-6, 40], [6, 40], [-5.4, 2], [5.4, 2]]) K.at(x, 0, z, 0, () => F.plant(K, { k: 'palm', s: 2, pot: '#ffffff' })); K.wall('R', 34, 0, () => F.vending(K)); K.wall('L', 34, 0, () => { F.picture(K, 'n_map', 2.4, 3.4, '#0f4c81'); K.use(0, 1.0, 'mirar el mapa', (I) => I.say(null, 'Puerto Palmera. Desde el aire se ve mejor y huele menos.'), { r: 1.6 }); });
  // baggage belt with one eternal suitcase
  K.at(-20, 0, 19, 0, () => { K.shade(0, 0, 9, 2.6); for (const s of [-1, 1]) K.box(0, 0, s * 0.95, 9, 0.42, 0.75, STEEL, 0.03); for (const s of [-1, 1]) K.box(s * 4.2, 0, 0, 0.75, 0.42, 2.6, STEEL, 0.03); for (const s of [-1, 1]) K.box(0, 0.42, s * 0.95, 8.8, 0.015, 0.65, st('#17181b', 'corrug', 0.6)); for (const s of [-1, 1]) K.box(s * 4.2, 0.42, 0, 0.65, 0.015, 1.4, st('#17181b', 'corrug', 0.6)); K.box(0, 0, 0, 7.4, 1.2, 0.9, lac('#0f4c81'), 0.03); K.at(0, 0, 0.46, 0, () => K.pic('p_vuelo', -2, 0.62, 0.01, 0.75, 1.05)); K.col(0, 0, 9.2, 2.7, 0.55, 0, { plan: 1 }); for (const [i, c] of [[0, '#c22a22'], [1, '#d9b27a']]) K.part(0, 0.44, 0, 0, (Q) => { Q.box(0, 0, 0, 0.62, 0.42, 0.3, st(c, 'leather', 0.5), 0.04); Q.box(0, 0.42, 0, 0.18, 0.05, 0.04, BLACK, 0.01); }, (m, t) => { const L = 21.0, q = ((t * 0.55 + i * 3.1) % L + L) % L; let x, z, a; if (q < 8.4) { x = -4.2 + q; z = 0.95; a = 0; } else if (q < 10.3) { x = 4.2; z = 0.95 - (q - 8.4); a = Math.PI / 2; } else if (q < 18.7) { x = 4.2 - (q - 10.3); z = -0.95; a = 0; } else { x = -4.2; z = -0.95 + (q - 18.7) * 0.83; a = Math.PI / 2; } m.position.x = -20 + x; m.position.z = 19 + z; m.rotation.y = a; }); K.use(0, 1.9, 'esperar tu maleta', (I) => I.say(null, I.pick(TXT.belt)), { r: 2.4 }); });
  for (const [x, z, h, o] of [[12.5, 9.2, 0, { idle: 'look' }], [15.4, 8.4, 0.4, { idle: 'phone' }], [-22, 31.4, 0, { idle: 'sit', seat: 0.03 }], [13.6, 31.4, 0, { idle: 'sit', seat: 0.03 }], [-25.6, 5.4, 1.2, { idle: 'look' }], [4, 12.5, 2.8, { idle: 'look' }], [-16, 21.5, Math.PI, { idle: 'look' }]]) K.ped(x, z, h, { arch: K.rng.pick(['tourist', 'business', 'tourist']), name: 'Pasajero', lines: TXT.passenger, ...o }); K.ped(-6, 6, 1, { arch: 'tourist', idle: 'phone', name: 'Pasajera con prisa', lines: TXT.passenger, route: [[-6, 6, 1, 'phone', 4], [6.4, 13.4, 2, 'look', 6], [1.5, 21.0, 0, 'queue', 5], [1.5, 29, 0, 'phone', 5], [-9, 40, 0, 'look', 8]] });
  // the floor tells the way: a big half sun at the door and a blue and yellow band to the gates
  { const flat = (x0, x1, z0, z1, c, y) => { K.S(st(c, 'terrazzo', 0.16)); K.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], null); }; flat(-2.1, 2.1, 0.02, 45.9, '#0f4c81', 0.006); flat(-1.75, -1.6, 0.02, 45.9, '#f2b134', 0.009); flat(1.6, 1.75, 0.02, 45.9, '#f2b134', 0.009); flat(-32.9, 32.9, 27.0, 28.4, '#0f4c81', 0.0065); flat(-32.9, 32.9, 27.2, 27.3, '#f2b134', 0.0095);
    const p = (r, a, y = 0.013) => [Math.cos(a) * r, y, 3.6 + Math.sin(a) * r]; for (let i = 0; i < 9; i++) { const a = Math.PI * (i + 0.5) / 9; K.S(st(i & 1 ? '#f2b134' : '#e8623a', 'terrazzo', 0.16)); K.quad(p(2.9, a + 0.09), p(4.6, a + 0.11), p(4.6, a - 0.11), p(2.9, a - 0.09), null); } K.S(st('#d8433b', 'terrazzo', 0.16)); for (let i = 0; i < 12; i++) { const a = Math.PI * i / 12, b = Math.PI * (i + 1) / 12, m = (a + b) / 2; K.quad([0, 0.013, 3.6], p(2.6, b), p(2.6, m), p(2.6, a), null); } }
  // round columns with a coloured collar carry the roof
  for (const [x, z] of [[-10, 5], [10, 5], [30, 5], [-10, 21.5], [-9.5, 31.5], [9.5, 31.5], [-27, 38], [27, 38]]) K.at(x, 0, z, 0, () => { K.shade(0, 0, 1, 1, 0.6); K.cyl(0, 0, 0, 0.5, 0.35, st('#0f4c81', 'plain', 0.4), 0.46, 20); K.cyl(0, 0.35, 0, 0.42, 5.4, st('#f7f8f8', 'plaster', 0.6), 0.42, 20); K.cyl(0, 2.35, 0, 0.435, 0.22, st('#f2b134', 'plain', 0.4), 0.435, 20); K.lathe(0, 5.75, 0, [[0.42, 0], [0.5, 1.0], [0.85, 2.2], [1.7, 3.2]], st('#f7f8f8', 'plaster', 0.6), 20); K.col(0, 0, 0.92, 0.92, 9, 0, { plan: 1 }); });
  // queue lanes, planters with seats, forgotten trolleys, hanging posters
  for (let i = 0; i < 4; i++) ropes(K, 7.35 + i * 3.4, 6.6, 0, 3); for (const [x, z] of [[15.5, 3.2], [23.5, 3.2]]) { planter(K, x, z, 4.6, 1.0, '#0f4c81'); } for (const x of [-22, -13, 13, 22]) planter(K, x, 34, 5.0, 0.9, '#ffffff', 'monstera');
  K.at(24.5, 0, 6.2, 0, () => { trolley(K, 0, 0, 0.4, [['#c98a4a', 0.3], ['#3a6a7a', 0.24]]); trolley(K, 1.4, 0.7, 1.9, [['#8a3b5a', 0.34]]); }); for (let i = 0; i < 3; i++) trolley(K, -7.4, 1.4 + i * 0.36, Math.PI, []); trolley(K, -13.4, 17.6, 2.2, [['#2f6f73', 0.32], ['#d9b27a', 0.26], ['#c22a22', 0.18]]); trolley(K, 8, 37.5, 0.8, [['#e9c46a', 0.3]]);
  for (const [x, z, a, b] of [[-5.6, 7.5, 'p_vuelo', 'p_sol'], [5.6, 7.5, 'p_sol', 'p_vuelo'], [-15, 29.6, 'p_sol', 'p_vuelo'], [15, 29.6, 'p_vuelo', 'p_sol']]) K.at(x, 0, z, 0, () => { K.box(0, 4.3, 0, 2.14, 3.1, 0.05, WHITE); K.pic(a, 0, 5.85, 0.03, 2.0, 2.9, { e: 0.35 }); K.at(0, 0, 0, Math.PI, () => K.pic(b, 0, 5.85, 0.03, 2.0, 2.9, { e: 0.35 })); for (const s of [-1, 1]) K.rod([s * 0.95, 7.4, 0], [s * 0.95, 9, 0], 0.012, STEEL, 4); });
  // hanging plane from the old days and roof lights
  K.at(-12, 6.6, 12, 0.6, () => { const c = lac('#d8433b'), w = lac('#f4efe2'); K.at(0, 0, 0, 0, () => { K.ball(0, 0, 0, 0.55, c, 0.9, 14, 4.2); for (const y of [-0.35, 0.95]) K.box(0, y, 0.5, 8, 0.09, 1.2, w, 0.03); for (const s of [-1, 1]) for (const z of [0.1, 0.9]) K.rod([s * 2.8, -0.3, z], [s * 2.8, 0.95, z], 0.03, GOLD); K.box(0, 0.1, -2.1, 2.6, 0.06, 0.7, w, 0.02); K.box(0, 0.1, -2.15, 0.06, 0.95, 0.7, c, 0.02); K.box(0, -0.06, 2.35, 0.14, 0.12, 0.1, BLACK); K.box(0, -0.8, 2.4, 0.12, 1.6, 0.04, wood('#8a5a34')); for (const s of [-1, 1]) { K.rod([s * 0.3, -0.4, 0.8], [s * 0.7, -1.0, 0.9], 0.03, GOLD); K.at(s * 0.7, -1.0, 0.9, 0, () => K.cyl(0, -0.06, 0, 0.3, 0.12, BLACK, 0.3, 16), 0, Math.PI / 2); } for (const s of [-1, 1]) K.rod([s * 2, 1.0, 0.5], [s * 2, 2.4, 0.5], 0.01, STEEL, 3); }, 0.08, 0.1); });
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const x = -24 + i * 12, z = 6 + j * 11; K.S(st('#f4faff', 'plain', 1, { e: 1.8 })); K.quad([x - 2.6, H - 0.03, z - 0.3], [x + 2.6, H - 0.03, z - 0.3], [x + 2.6, H - 0.03, z + 0.3], [x - 2.6, H - 0.03, z + 0.3], null); K.glow(x, 0.02, z, 3.6, '#e8f2ff', 0.1); } K.lamp(0, 6.5, 9, '#fff4e0', 60, 30); K.lamp(-20, 6.0, 12, '#ffe6c0', 55, 28); K.lamp(18, 6.0, 12, '#fff4e0', 55, 28); K.lamp(0, 6.5, 34, '#eef4ff', 70, 36);
  return K.finish({ dress: 0, light: { sky: '#f6f8fc', ground: '#8f8c86', intensity: 1.35 }, day: 0.7, far: 1, spots: { hall: [0, 4, 0], gate: [0, 40, 0], taxi: [2.5, 2, 0] } });
}

function tower(K, ctx) {
  if (ctx.floor == null) {
    const R = { x0: -3.6, x1: 3.6, d: 6.8, h: 3.4, floor: FLOORS.terrazzo, wall: st('#d8e0e4', 'plaster', 0.9), dado: { ...st('#0f4c81', 'plaster', 0.6), h: 1.2, cap: '#f2b134' }, ceil: st('#f2f2ee', 'panels', 0.95), skirt: '#22252b', door: { kind: 'metal', c: '#0f4c81' } }; K.shell(R); K.wall('B', 1.4, 0, () => F.lift(K)); K.wall('B', -1.9, 0, () => { F.sign(K, 's_garza', 2.7, 2.4, 0.7); F.cabinet(K, 3, '#0f4c81'); }); K.wall('L', 3.2, 0, () => { F.bench(K, 2.0, '#0f4c81'); F.picture(K, 'p_vuelo', 1.85, 0.8); }); K.wall('R', 2.2, 0, () => F.vending(K, { c: '#0f4c81' })); K.wall('R', 4.2, 0, () => { F.picture(K, 'n_normas', 1.8, 0.7); }); K.at(3.0, 0, 5.9, 0, () => F.plant(K, { k: 'snake', s: 1.1 })); K.ped(-1.0, 4.2, 0.7, { arch: 'cop', look: { shirt: '#22252b', pants: '#15161a', hat: null }, idle: 'hang', name: 'Vigilante', lines: TXT.towerGuard }); F.strip(K, 0, 2.2, 1.6, 0.24, { lamp: 13 }); F.strip(K, 0, 5, 1.6, 0.24, { lamp: 9 }); return K.finish({ dress: { pics: DRESS.office, max: 4, ext: 1 }, light: { sky: '#eef2f8', ground: '#7a746c', intensity: 1 }, day: 0.2 }); }
  const R = { x0: -5, x1: 5, d: 9, h: 3.1, floor: st('#3a4450', 'carpet', 1), wall: st('#4a5864', 'plaster', 0.85), ceil: st('#2b3138', 'panels', 0.95), crown: null, skirt: '#22252b', door: null }; R.win = [{ side: 'B', at: 0, w: 9.6, h: 1.75, y: 1.0, view: 'tower', nx: 6, ny: 1, frame: '#22252b', sill: 0, sun: 0.5 }, { side: 'L', at: 5.6, w: 6.2, h: 1.75, y: 1.0, view: 'tower', nx: 4, ny: 1, frame: '#22252b', sill: 0, sun: 0.5 }, { side: 'R', at: 5.6, w: 6.2, h: 1.75, y: 1.0, view: 'sea', nx: 4, ny: 1, frame: '#22252b', sill: 0, sun: 0.5 }]; K.shell(R); K.at(0, 0, 0, 0, () => F.lift(K));
  K.wall('B', 0, 0, () => { K.shade(0, 0.5, 8.6, 0.9); K.box(0, 0, 0.35, 8.8, 0.72, 0.6, st('#22282f', 'plain', 0.5), 0.02); K.at(0, 0.72, 0.5, 0, () => K.box(0, 0, 0, 8.8, 0.05, 0.75, st('#e0d8c8', 'plain', 0.4), 0.015), 0.12); for (let i = 0; i < 4; i++) K.at(-3.3 + i * 2.2, 0, 0, 0, () => { K.at(0, 0.8, 0.42, 0, () => { K.box(0, 0, 0, 0.62, 0.42, 0.05, BLACK, 0.01); K.pic(i % 2 ? 'x_radar' : 'x_pc2', 0, 0.21, 0.028, i % 2 ? 0.4 : 0.56, 0.38, { e: 1.6 }); }, -0.35); for (let q = 0; q < 10; q++) K.box(-0.5 + (q % 5) * 0.09 + 0.75, 0.79, 0.62 + (q > 4 ? 0.09 : 0), 0.05, 0.02, 0.05, st(['#5dff9b', '#ffb347', '#ff5a4a', '#8fd3ea'][q % 4], 'plain', 1, { e: 1.4 })); }); K.col(0, 0.42, 8.8, 0.9, 0.9); K.use(0.9, 1.35, 'mirar el radar', (I) => I.say(null, I.pick(TXT.radar)), { r: 1.5 }); K.use(-2.6, 1.35, 'hablar por radio', (I) => I.say('Radio', I.pick(TXT.radio)), { r: 1.2 }); }); for (const x of [-2.2, 2.2]) K.at(x, 0, 7.3, 0, () => { F.chair(K, { k: 'office', seat: '#0f4c81' }); }); K.ped(-2.2, 7.35, 0, { arch: 'business', look: { shirt: '#f4f4f4', glasses: true }, idle: 'sit', pose: 'sitDesk', seat: 0.03, name: 'Controladora', lines: TXT.atc }); K.ped(1.0, 5.2, 0.5, { arch: 'business', idle: 'look', name: 'Jefe de torre', lines: TXT.atc });
  K.wall('F', 2.8, 0, () => { F.kitchen(K, { u: ['door', 'sink', 'drawers'], c: '#4a6a80', upper: 0, hood: 0 }); K.at(0.6, 0.9, 0.3, 0, () => F.coffeeMaker(K)); }); K.wall('F', -3.0, 0, () => { F.sofa(K, { c: '#0f4c81', w: 1.9 }); F.picture(K, 'n_map', 1.9, 0.9); }); K.at(-0.0, 0, 3.6, 0, () => { K.shade(0, 0, 1.4, 1); K.box(0, 0.7, 0, 1.5, 0.05, 1.0, wood('#6b4128'), 0.01); K.box(0, 0, 0, 0.7, 0.7, 0.5, BLACK); K.at(0, 0.755, 0, 0.1, () => K.flat('n_map', 0, 0, 0, 0.9, 0.9)); K.at(0.6, 0.75, 0.3, 0.4, () => F.item(K, 'plate')); K.col(0, 0, 1.5, 1.0, 0.76); }); K.lamp(0, 2.4, 3, '#ffcf94', 8, 8); K.lamp(1.2, 1.6, 7.6, '#7affc0', 6, 6); K.lamp(-3, 1.9, 7.4, '#ffb870', 5, 6); K.lamp(3, 2.4, 5.4, '#bfe0ff', 5, 7); for (const [x, z] of [[-2, 3], [2, 3], [0, 6]]) F.spot(K, x, z, '#ffcf94');
  return K.finish({ dress: { pics: DRESS.office, max: 4, ext: 1 }, light: { sky: '#dfe8f4', ground: '#4a4a4a', intensity: 0.75 }, day: 0.9 });
}

function aeroclub(K, ctx) {
  const R = { x0: -8, x1: 8, d: 12, h: 4.2, floor: FLOORS.parquet, wall: st('#f0e2c4', 'plaster', 0.9), dado: { ...st('#8a5a34', 'slats', 0.6), h: 1.1, cap: '#6b4128' }, wallB: st('#c8553d', 'plaster', 0.85), ceil: st('#d9b88a', 'slats', 0.8), door: { c: '#c8553d' }, win: [{ side: 'B', at: 3.4, w: 7, h: 2.3, y: 0.7, view: 'field', nx: 5, ny: 1, frame: '#6b4128' }, { side: 'F', at: 4.6, w: 3, h: 1.6, y: 1, view: 'street', curtain: '#c8553d' }, { side: 'L', at: 6, w: 3, h: 1.8, y: 0.9, view: 'field', nx: 3 }] };
  K.shell(R); K.at(-4.6, 0, 9.4, Math.PI, () => { F.bar(K, 4.6, { c: '#8a5a34', sc: '#c8553d' }); K.ped(0.3, -0.75, 0, { arch: 'casual', look: { shirt: '#c8553d' }, idle: 'look', name: 'Cantinera', lines: TXT.clerk.bar, role: 'clerk' }); K.use(0.3, 1.2, 'pedir en la barra', (I) => I.shop('CANTINA DEL AEROCLUB', 'bar'), { r: 1.7, pri: 1 }); }); K.wall('B', -4.6, 0, () => F.backbar(K, 4.4, { c: '#8a5a34' }));
  // Baldo's corner: armchairs, teapot, parrot
  F.rug(K, 3.6, 5.6, 4.2, 3.2, 'persian', '#a8432f'); K.at(2.0, 0, 5.4, Math.PI / 2 - 0.3, () => F.armchair(K, { c: '#7a4a2c', t: 'leather' })); K.at(5.4, 0, 5.8, -Math.PI / 2, () => F.armchair(K, { c: '#7a4a2c', t: 'leather' })); K.at(3.7, 0, 5.6, 0, () => { F.coffee(K, { round: 1, stuff: 0 }); K.at(0, 0.405, 0, 0.6, () => { const p = lac('#f4efe2'); K.ball(0, 0.09, 0, 0.1, p, 0.85, 12); K.cyl(0, 0.165, 0, 0.05, 0.02, p, 0.03, 10); K.ball(0, 0.2, 0, 0.018, GOLD, 1, 6); K.rod([0.08, 0.08, 0], [0.2, 0.16, 0], 0.022, p, 7, 0.012); for (const z of [-0.18, 0.18]) K.box(0.0, 0.09, z, 0.08, 0.01, 0.22, lac('#c8553d')); }); K.use(0, 0.95, 'mirar la tetera', (I) => I.say(null, 'Una tetera con alas de cartón. Aquí se enseña a volar así.')); });
  K.at(6.6, 0, 3.6, -0.8, () => { K.shade(0, 0, 0.4, 0.4); K.cyl(0, 0, 0, 0.2, 0.03, BLACK, 0.18, 14); K.cyl(0, 0.03, 0, 0.02, 1.5, GOLD, 0.02, 8); K.rod([-0.3, 1.53, 0], [0.3, 1.53, 0], 0.018, wood('#8a5a34'), 7); K.col(0, 0, 0.35, 0.35, 1.5); K.part(0.05, 1.55, 0, 0, (Q) => { const g = st('#2f9a4a', 'plain', 0.6); Q.ball(0, 0.13, 0, 0.085, g, 1.5, 10, 0.95); Q.ball(0, 0.29, 0.02, 0.062, st('#e63946', 'plain', 0.6), 1, 10); Q.rod([0, 0.29, 0.07], [0, 0.25, 0.1], 0.026, st('#ffd23f'), 7, 0.004); for (const s of [-1, 1]) { Q.ball(s * 0.05, 0.305, 0.045, 0.011, '#111', 1, 5); Q.ball(s * 0.08, 0.14, -0.02, 0.05, st('#1d5fa8', 'plain', 0.6), 2.0, 8, 1.2); } Q.rod([0, 0.06, -0.05], [0, -0.22, -0.12], 0.03, st('#1d5fa8'), 6, 0.01); }, (m, t) => { m.rotation.y = m.userData.ry + Math.sin(t * 0.9) * 0.4 + (Math.sin(t * 0.31) > 0.8 ? 1.5 : 0); m.rotation.z = Math.sin(t * 2.3) * 0.06; }); K.use(0, 0.75, 'hablar con el loro', (I) => I.say('Capitán Loro', I.pick(TXT.parrot)), { r: 1.2 }); });
  K.wall('R', 3.2, 0, () => { K.box(0, 1.3, 0.14, 3.2, 0.05, 0.28, wood('#6b4128')); K.box(0, 1.85, 0.14, 3.2, 0.05, 0.28, wood('#6b4128')); for (let i = 0; i < 9; i++) K.at(-1.4 + i * 0.35, i % 2 ? 1.35 : 1.9, 0.14, 0, () => { K.cyl(0, 0, 0, 0.05, 0.04, wood('#3b2114'), 0.05, 10); K.lathe(0, 0.04, 0, [[0.015, 0], [0.012, 0.09], [0.06, 0.13], [0.07, 0.24]], GOLD, 10); }); K.use(0, 0.85, 'leer los trofeos', (I) => I.say(null, I.pick(TXT.trophies))); F.picture(K, 'p_vuelo', 0.75, 0.5); }); K.wall('R', 6.4, 0, () => { F.picture(K, 'n_map', 2.0, 1.5, '#6b4128'); }); K.wall('F', -4.6, 0, () => { F.desk(K, { w: 1.7, c: '#6b4128', scr: 'x_radar', lines: ['Simulador de vuelo. Baldo tiene el récord en "no despegar".'] }); F.picture(K, 'a_flam', 2.0, 1.1); }); K.wall('L', 9.6, 0, () => F.shelf(K, { w: 1.6, gap: 0.4 })); K.wall('F', 2.0, 0, () => { F.picture(K, 'ph3', 1.8, 0.4); F.picture(K, 'ph1', 1.35, 0.3); }); for (let i = 0; i < 2; i++) K.at(-4.6 + i * 3.0, 0, 5.0, 0.3, () => F.dining(K, { n: 3, round: 1, seat: '#c8553d' }));
  K.at(-0.4, 3.35, 6.2, 0.5, () => { const c = lac('#d8433b'), w = lac('#f4efe2'); K.ball(0, 0, 0, 0.16, c, 0.95, 10, 4); K.box(0, 0.2, 0.15, 2.6, 0.03, 0.36, w, 0.01); K.box(0, 0.05, -0.58, 0.8, 0.02, 0.2, w); K.box(0, 0.05, -0.6, 0.02, 0.28, 0.2, c); K.part(0, 0, 0.67, 0, (Q) => { Q.box(0, -0.32, 0, 0.05, 0.64, 0.015, wood('#8a5a34')); Q.ball(0, 0, 0, 0.04, GOLD, 1, 8); }, (m, t) => { m.rotation.z = t * 2; }); for (const s of [-1, 1]) K.rod([s * 0.8, 0.22, 0.15], [s * 0.8, 0.85, 0.15], 0.005, STEEL, 3); }, 0.06, 0.12); for (const [x, z] of [[-4.6, 7.6], [3.6, 5.6], [-3, 3.6]]) F.pendant(K, x, z, { k: 'cone', c: '#c8553d', y: 2.7, lamp: 13, dist: 11 }); K.lamp(4, 3.0, 9.6, '#ffd6a0', 8, 9); K.ped(-3.2, 5.7, 2.2, { arch: 'elder', idle: 'sit', seat: 0.03, name: 'Socio fundador', lines: TXT.pilot });
  F.rug(K, 4.2, 9.8, 4.4, 2.4, 'rugA', '#1f6f78'); K.at(4.2, 0, 8.9, 0, () => F.sofa(K, { c: '#c8553d', w: 2.2, line: 'Desde aquí se ve la pista entera. Y a Baldo, mirándola de reojo.' })); K.at(4.2, 0, 10.5, 0, () => F.coffee(K, { round: 1 }));
  // the old engine: nine fat cylinders around a drum, on a stand
  K.at(0.3, 0, 9.6, -0.35, () => { K.shade(0, 0, 1.5, 1.1, 0.6); for (const s of [-1, 1]) { K.box(s * 0.5, 0, 0, 0.1, 0.1, 1.1, st('#c8553d', 'plain', 0.5)); K.rod([s * 0.5, 0.1, -0.45], [s * 0.16, 1.15, -0.2], 0.035, st('#c8553d', 'plain', 0.5), 7); K.rod([s * 0.5, 0.1, 0.45], [s * 0.16, 1.15, -0.1], 0.035, st('#c8553d', 'plain', 0.5), 7); } K.at(0, 1.2, 0, 0, () => { K.cyl(0, -0.2, 0, 0.26, 0.4, STEEL, 0.26, 18); K.cyl(0, 0.2, 0, 0.17, 0.12, GOLD, 0.1, 14); K.cyl(0, 0.32, 0, 0.04, 0.16, CHROME, 0.04, 8); for (let i = 0; i < 9; i++) K.at(0, 0, 0, i * TAU / 9, () => { K.at(0, 0, 0.24, 0, () => { for (let q = 0; q < 6; q++) K.cyl(0, 0.03 + q * 0.05, 0, 0.115 - q * 0.004, 0.022, q & 1 ? '#6a7076' : '#444a50', 0.115 - q * 0.004, 10); K.cyl(0, 0.02, 0, 0.085, 0.36, '#3a3f44', 0.075, 10); K.box(0, 0.36, 0, 0.12, 0.06, 0.12, GOLD, 0.02); }, Math.PI / 2); }); }, Math.PI / 2); K.col(0, 0, 1.3, 1.1, 1.75); K.use(0, 1.2, 'mirar el motor', (I) => I.say(null, I.pick(['Nueve cilindros. Baldo dice que funciona. Desde lejos.', 'Dentro del cuarto cilindro hay un nido. Lo tienen inscrito como socio.'])), { r: 1.3 }); K.pic('n_normas', 0, 0.62, 0.56, 0.3, 0.4); });
  return K.finish({ dress: { pics: ['p_vuelo', 'ph1', 'ph3', 'a_mar', 'n_map', 'p_sol'], max: 6 }, light: { sky: '#fff0d8', ground: '#8a6246', intensity: 0.95 }, day: 0.65, spots: { baldo: [3.7, 7.2, Math.PI] } });
}
function rental(K, ctx) { // the car hire office by the airport
  const O = '#ffb347', R = { x0: -6, x1: 6.5, d: 9, h: 3.3, floor: FLOORS.terrazzo, wall: st('#fff3df', 'plaster', 0.9), wallB: st('#f2933a', 'plaster', 0.75), dado: { ...st('#35b3aa', 'plaster', 0.6), h: 0.9, cap: '#2a8f88' }, ceil: st('#f8f4ec', 'panels', 0.95), skirt: '#2a8f88', door: { kind: 'double', frame: '#5a2a08' }, doorW: 1.9, win: [{ side: 'F', at: 4.2, w: 3.4, h: 2, y: 0.6, view: 'street', nx: 3, frame: '#5a2a08' }, { side: 'F', at: -3.8, w: 3, h: 2, y: 0.6, view: 'street', nx: 3, frame: '#5a2a08' }] };
  const say = ['¿Compacto, sedán o lo que quede? Queda lo que quede.', 'El seguro cubre todo lo que no pase.', 'Se devuelve con el depósito lleno y las mismas ruedas. Cuatro, a ser posible.', 'El último cliente lo devolvió por partes. Muy ordenado.'];
  K.shell(R); K.at(-2.6, 0, 6.8, Math.PI, () => F.counter(K, { w: 4.2, st: st('#35b3aa', 'plain', 0.4), top: WHITE, label: 'preguntar por un coche', use: (I) => I.say('Mostrador', I.pick(say)), clerk: { arch: 'business', look: { female: true, shirt: O, bag: false }, name: 'Mostrador', lines: say, idle: 'look' } }));
  K.wall('B', -2.6, 0, () => { F.sign(K, 's_rueda', 2.95, 3.4, 0.8); K.box(0, 1.15, 0.03, 3.4, 0.95, 0.05, wood('#8a5a34')); for (let j = 0; j < 3; j++) for (let i = 0; i < 12; i++) { const x = -1.54 + i * 0.28, y = 2.0 - j * 0.3; K.ball(x, y, 0.07, 0.012, GOLD, 1, 5); if (K.rng.chance(0.75)) { K.box(x, y - 0.13, 0.075, 0.016, 0.12, 0.008, CHROME); K.box(x, y - 0.21, 0.075, 0.055, 0.08, 0.012, lac(K.rng.pick(['#35b3aa', '#ff5f6d', '#ffd23f']))); } } });
  // the pride of the house, on a low turntable
  K.at(3.7, 0, 5.4, 0.9, () => { K.cyl(0, 0, 0, 2.25, 0.12, st('#5a2a08', 'plain', 0.4), 2.25, 40); K.cyl(0, 0.12, 0, 2.18, 0.02, st('#fff3df', 'terrazzo', 0.2), 2.18, 40); carMesh(K, 'compact', 0, 0.14, 0, 0, '#ff5f6d'); K.at(0, 0.145, 0, 0, () => K.shade(0, 0, 1.6, 3.5, 0.6, 0.005, 0.3)); K.col(0, 0, 1.9, 3.7, 1.5, 0, { plan: 1 }); });
  K.use(1.7, 3.6, 'admirar el coche', (I) => I.say(null, 'Asientos con plástico, olor a pino y 90 kilómetros incluidos. A la semana.'), { r: 1.3 }); ropes(K, -4.9, 3.6, 0, 3, '#35b3aa'); ropes(K, -0.4, 4.0, 0, 2, '#35b3aa');
  K.wall('R', 2.4, 0, () => F.bench(K, 2.4, '#35b3aa')); K.wall('R', 5.0, 0, () => F.picture(K, 'n_map', 1.9, 1.3, '#5a2a08')); K.wall('L', 1.6, 0, () => F.vending(K, { c: '#35b3aa' })); K.wall('B', 1.0, 0, () => F.cabinet(K, 3)); K.at(6.0, 0, 8.4, 0, () => F.plant(K, { k: 'monstera', s: 1.1 })); K.at(-5.4, 0, 0.7, 0, () => F.plant(K, { k: 'palm', s: 1.3 }));
  K.ped(-2.4, 3.9, 0, { arch: 'tourist', idle: 'phone', name: 'Turista con prisa', lines: ['Pedí un descapotable y me han dado una llave sin coche.', 'Busco la playa. Llevo tres rotondas buscándola.'] }); for (const x of [-3, 3.6]) for (const z of [2.6, 6]) F.strip(K, x, z, 1.8, 0.22, { lamp: 12 });
  return K.finish({ dress: { pics: ['p_sol', 'p_vuelo', 'ph1', 'p_gato'], max: 5, ext: 1 }, light: { sky: '#fff2e0', ground: '#8a7a66', intensity: 1.05 }, day: 0.6 });
}
function firehouse(K, ctx) { // the airport fire crew: lockers, a long table, a pole and very little to do
  const R = { x0: -6.5, x1: 6.5, d: 10, h: 3.6, floor: FLOORS.concrete, wall: st('#efe6d8', 'brick', 0.9), wallB: st('#efe6d8', 'brick', 0.9), dado: { ...st('#c8323a', 'plaster', 0.6), h: 1.0, cap: '#8a1c22' }, ceil: st('#f2efe8', 'panels', 0.95), skirt: '#8a1c22', door: { c: '#c8323a', frame: '#8a1c22' }, win: [{ side: 'F', at: 3.8, w: 3, h: 1.8, y: 0.9, view: 'field', nx: 3, frame: '#8a1c22' }, { side: 'R', at: 6.5, w: 3, h: 1.6, y: 1.0, view: 'field', nx: 3, frame: '#8a1c22' }] };
  const say = ['Aquí no arde nada desde la barbacoa de abril.', 'La manguera mide sesenta metros. El incendio, setenta. Practicamos.', 'Si suena la alarma, usted corra. Nosotros primero buscamos las botas.', 'Hemos bajado un gato. Era del piloto. Estaba en la torre, pidiendo pista.'];
  K.shell(R);
  // lockers with coat, helmet and boots
  K.wall('L', 4.4, 0, () => { K.shade(0, 0.3, 4.4, 0.6); K.box(0, 0, 0.02, 4.4, 2.3, 0.04, wood('#8a5a34')); for (let i = 0; i < 6; i++) K.at(-1.83 + i * 0.732, 0, 0, 0, () => { K.box(-0.35, 0, 0.28, 0.03, 2.3, 0.54, wood('#8a5a34')); K.box(0, 1.75, 0.28, 0.7, 0.03, 0.54, wood('#8a5a34')); K.box(0, 0.42, 0.28, 0.7, 0.03, 0.54, wood('#8a5a34')); if (i !== 4) { K.box(0, 0.82, 0.2, 0.46, 0.8, 0.16, cloth('#2b2f36'), 0.06); for (const y of [0.98, 1.3]) K.box(0, y, 0.283, 0.45, 0.05, 0.01, st('#e8f06a', 'plain', 0.6, { e: 0.35 })); for (const s of [-1, 1]) K.box(s * 0.26, 0.92, 0.2, 0.1, 0.62, 0.12, cloth('#2b2f36'), 0.04); } K.ball(0, 1.8, 0.28, 0.15, lac(i === 2 ? '#ffffff' : '#c8323a'), 0.9, 12); K.cyl(0, 1.79, 0.28, 0.2, 0.02, lac(i === 2 ? '#ffffff' : '#c8323a'), 0.2, 14); for (const s of [-1, 1]) { K.box(s * 0.1, 0.45, 0.24, 0.12, 0.3, 0.12, BLACK, 0.03); K.box(s * 0.1, 0.45, 0.33, 0.12, 0.1, 0.2, BLACK, 0.03); } }); K.box(2.2, 0, 0.28, 0.03, 2.3, 0.54, wood('#8a5a34')); K.col(0, 0.28, 4.4, 0.56, 2.3); K.use(0, 0.95, 'probarte un casco', (I) => I.say(null, 'Me queda bien. Ahora solo me falta el valor.')); });
  // long table with stools, pole through the ceiling, hose reels
  K.at(1.2, 0, 5.0, 0, () => { K.shade(0, 0, 2.8, 1.0); K.box(0, 0.72, 0, 2.8, 0.06, 0.95, wood('#b9814c', 0.35), 0.015); for (const s of [-1, 1]) K.box(s * 1.15, 0, 0, 0.1, 0.72, 0.75, st('#c8323a', 'plain', 0.5)); K.at(-0.7, 0.78, 0.1, 0.4, () => F.item(K, 'mug')); K.at(0.8, 0.78, -0.15, 0, () => F.item(K, 'plate')); K.at(0.1, 0.78, 0, 0.5, () => F.item(K, 'mags')); K.col(0, 0, 2.8, 0.95, 0.78); for (const s of [-1, 1]) K.at(0, 0, s * 0.8, 0, () => { K.box(0, 0.42, 0, 2.6, 0.05, 0.3, wood('#b9814c', 0.35), 0.01); for (const q of [-1, 1]) K.box(q * 1.1, 0, 0, 0.08, 0.42, 0.26, st('#c8323a', 'plain', 0.5)); K.col(0, 0, 2.6, 0.3, 0.47); }); K.use(0, -1.35, 'sentarte a la mesa', (I) => I.sit('Cartas marcadas con mermelada. Aquí juegan fuerte.')); });
  K.at(-2.4, 0, 7.8, 0, () => { K.cyl(0, 0, 0, 0.75, 0.1, cloth('#c8323a', 'leather'), 0.72, 24); K.cyl(0, 0.1, 0, 0.045, 3.5, CHROME, 0.045, 12); K.ring(0, 3.594, 0, 0.001, 0.55, BLACK, 24); K.ring(0, 3.592, 0, 0.55, 0.64, GOLD, 24); K.col(0, 0, 0.12, 0.12, 3.6); K.use(0, 0.8, 'tocar la barra', (I) => I.say(null, 'Es una sola planta. La barra baja del tejado a la vergüenza.'), { r: 1.2 }); });
  for (const x of [1.0, 2.6]) K.wall('B', x, 0, () => { K.at(0, 1.5, 0.14, 0, () => { K.cyl(0, 0, 0, 0.36, 0.05, lac('#c8323a'), 0.36, 22); for (let r = 0; r < 4; r++) K.ring(0, 0.052, 0, 0.34 - r * 0.06, 0.3 - r * 0.06, r & 1 ? '#e9dcc4' : '#d9c8a4', 22); K.cyl(0, 0.05, 0, 0.09, 0.04, GOLD, 0.08, 12); }, Math.PI / 2); K.rod([0.3, 1.4, 0.18], [0.34, 0.5, 0.14], 0.025, '#e9dcc4', 7); K.cyl(0.34, 0.4, 0.14, 0.03, 0.14, GOLD, 0.02, 8); });
  K.wall('B', 5.0, 0, () => F.kitchen(K, { u: ['door', 'sink', 'drawers'], c: '#c8323a', hood: 0, upper: 0 })); K.wall('B', -5.2, 0, () => F.shelf(K, { w: 1.8, rows: ['r_cans', 'r_tools', 'r_boxes'], metal: 1 })); K.wall('F', -3.6, 0, () => F.vending(K, { c: '#c8323a' })); K.wall('R', 2.6, 0, () => { F.sofa(K, { c: '#8a1c22', t: 'leather', w: 2.0 }); }); F.rug(K, 4.6, 2.6, 2.0, 2.6, 'rugA', '#8a1c22');
  K.ped(2.0, 6.45, Math.PI, { arch: 'worker', look: { shirt: '#c8323a', pants: '#2b2f36', hat: null, bag: false }, idle: 'chat', name: 'Bombera Luz', lines: say }); K.ped(-3.3, 2.6, 1.2, { arch: 'worker', look: { shirt: '#c8323a', pants: '#2b2f36', hat: null, bag: false }, idle: 'phone', name: 'Bombero Paco', lines: say });
  for (const [x, z] of [[-3, 3], [1.2, 5], [3.6, 8]]) F.pendant(K, x, z, { k: 'cone', c: '#c8323a', y: 2.7, lamp: 17, dist: 13 }); for (const x of [-5.9, 5.9]) { K.S(st('#f2b134', 'plain', 0.5)); K.quad([x - 0.05, 0.008, 9.4], [x + 0.05, 0.008, 9.4], [x + 0.05, 0.008, 0.6], [x - 0.05, 0.008, 0.6], null); } return K.finish({ dress: { pics: ['n_normas', 'p_gato', 'ph2', 'p_vuelo', 'n_map'], max: 6, ext: 1 }, light: { sky: '#fff4e8', ground: '#8f8072', intensity: 1.3 }, day: 0.65 });
}
function heliport(K, ctx) {
  const R = { x0: -8, x1: 8, d: 10, h: 3.3, floor: FLOORS.terrazzo, wall: st('#e4ecf0', 'plaster', 0.9), wallB: st('#0f4c81', 'plaster', 0.7), ceil: st('#f4f4f0', 'panels', 0.95), skirt: '#0f4c81', door: { kind: 'double', frame: '#4a5a68' }, doorW: 1.9, win: [{ side: 'F', at: 5, w: 3.6, h: 2, y: 0.6, view: 'street', nx: 3, frame: '#4a5a68' }, { side: 'L', at: 5, w: 6, h: 2, y: 0.6, view: 'field', nx: 4, frame: '#4a5a68' }] }; K.shell(R); K.at(-1, 0, 7.8, Math.PI, () => F.counter(K, { w: 4, st: st('#f2b134', 'plain', 0.4), top: st('#ffffff', 'plain', 0.2), label: 'preguntar por los vuelos', use: (I) => I.say('Mostrador', I.pick(TXT.heli)), clerk: { arch: 'business', look: { shirt: '#0f4c81', bag: false }, name: 'Mostrador', lines: TXT.heli, idle: 'look' } })); K.wall('B', -1, 0, () => { F.sign(K, 's_garza', 2.6, 3, 0.8); }); K.wall('B', 5, 0, () => F.picture(K, 'p_sol', 1.8, 1.2)); K.wall('B', -5.8, 0, () => { F.shelf(K, { w: 1.8, rows: ['r_books', 'r_boxes'], metal: 1 }); }); for (const z of [3.2, 5.6]) K.at(4.2, 0, z, 0, () => F.bench(K, 3, '#0f4c81')); K.wall('R', 3, 0, () => { for (let i = 0; i < 4; i++) K.at(-1.0 + i * 0.65, 0, 0, 0, () => { K.box(0, 1.6, 0.05, 0.1, 0.05, 0.08, GOLD); K.ball(0, 1.62, 0.2, 0.15, lac(['#ffffff', '#d8433b', '#f2b134', '#0f4c81'][i]), 0.95, 12); K.box(0, 1.5, 0.32, 0.2, 0.09, 0.04, BLACK, 0.015); K.box(0, 0.85, 0.12, 0.42, 0.62, 0.12, cloth(['#ff8a1f', '#d8433b', '#ff8a1f', '#2f6f73'][i]), 0.05); }); K.use(0.2, 0.9, 'probarte un casco', (I) => I.say(null, 'Me hace cabeza de champiñón. De champiñón peligroso.')); }); K.wall('R', 6, 0, () => F.picture(K, 'n_map', 1.8, 1.4, '#0f4c81')); K.wall('F', -4.4, 0, () => { F.vending(K, { c: '#0f4c81' }); K.at(1.4, 0, 0, 0, () => F.cooler(K)); }); K.at(7.3, 0, 0.8, 0, () => F.plant(K, { k: 'palm', s: 1.4 })); for (const x of [-4, 4]) for (const z of [3, 7]) F.strip(K, x, z, 1.8, 0.24, { lamp: 12 }); K.ped(4.2, 3.6, 0, { arch: 'business', idle: 'sit', seat: 0.03, name: 'Pasajero', lines: TXT.passenger }); return K.finish({ dress: { pics: DRESS.office, max: 5, ext: 1 }, light: { sky: '#f2f6fa', ground: '#7a7a76', intensity: 1.05 }, day: 0.6 });
}
// anything without a room of its own: a caretaker's store, or a home when it is upstairs
function emptyUnit(K, ctx) {
  const r = K.rng, R = { x0: -1.95, x1: 1.95, d: 7.4, h: 3.25, floor: FLOORS.concrete, wall: st(r.pick(['#d8cdb8', '#c9d3cf', '#d9c4b4']), 'plaster', 0.95), wallB: st('#b98a70', 'brick', 0.9), ceil: st('#d9d4c8', 'plaster', 0.95), skirt: '#8a8478', crown: null, door: { kind: 'metal', c: '#7d8791' }, doorW: 2.6, doorH: 2.35 }; K.shell(R);
  for (let i = 0; i < 3; i++) K.at((r() - 0.5) * 2.6, 0, 4.6 + r() * 2, r() * 3, () => r.pick([() => F.carton(K, 0.5, 0.36, 0.4), () => F.crate(K, 0.6), () => F.pallet(K), () => F.drum(K, '#7a6a5a'), () => F.tyres(K, 2)])());
  K.wall('L', 2.6, 0, () => { K.box(0, 0.92, 0.18, 2.2, 0.05, 0.36, wood('#a07a52')); for (const s of [-1, 1]) K.box(s * 0.95, 0, 0.18, 0.05, 0.92, 0.34, wood('#8a6440')); }); K.rod([0, 3.2, 3.4], [0, 2.5, 3.4], 0.01, BLACK, 5); K.S(st('#ffe2b0', 'plain', 1, { e: 2.4 })); K.ball(0, 2.44, 3.4, 0.05); K.lamp(0, 2.4, 3.4, '#ffd9a0', 12, 9);
  K.use(0, 5.4, 'mirar el local', (I) => (I.G.vida?.viewUnit ? I.G.vida.viewUnit(ctx.door) : I.say(null, 'Cuatro paredes y una bombilla. Mi antiguo camarote era peor.')));
  return K.finish({ dress: { pics: DRESS.works, max: 1 }, day: 0.7, light: { sky: '#fff0d8', ground: '#7a6a58', intensity: 1.2 } });
}
function storeRoom(K, ctx) {
  if (ctx.floor != null) return flatHome(K, ctx); const r = K.rng, m = r.chance(0.5) ? 1 : -1, P = new Plan(K, m), R = { ...P.ext(-3.4, 3.6), d: 6.6, h: 3, floor: FLOORS.concrete, wall: st('#d8cdb8', 'brick', 0.9), ceil: CEIL, skirt: '#6a5a4a', door: { kind: 'metal', c: '#4a6a5a' } }; K.shell(R); P.wall('L', 2.2, () => F.shelf(K, { w: 2, rows: ['r_cans', 'r_tools', 'r_boxes'], metal: 1 })); P.wall('L', 4.6, () => F.shelf(K, { w: 2, rows: ['r_jars', 'r_bottles', 'r_boxes'], metal: 1 })); P.wall('R', 2.6, () => { F.workbench(K, 2); F.toolwall(K, 2, 1, 1.2); }); P.wall('B', 1.4, () => { K.at(0, 0, 0.5, 0.1, () => F.crate(K, 0.8)); K.at(0.05, 0.8, 0.45, 0.4, () => K.box(0, 0, 0, 0.5, 0.36, 0.4, st('#b98a5a', 'card', 0.9), 0.01)); }); P.wall('B', -0.6, () => { K.at(0, 0, 0.35, 0, () => F.carton(K, 0.6, 0.45, 0.5, 'l_caja2')); K.at(0, 0.45, 0.32, 0.3, () => F.carton(K, 0.5, 0.36, 0.4, 'l_caja')); K.col(0, 0.35, 0.65, 0.6, 0.85); }); P.wall('B', -2.2, () => K.at(0, 0, 0.4, Math.PI / 2, () => F.bike(K))); P.at(0.2, 3.6, 0.4, () => F.armchair(K, { c: '#6b8f71' })); P.wall('F', 1.6, () => F.picture(K, 'p_obra', 1.7, 0.6)); P.wall('F', -1.6, () => F.picture(K, 'n_cork', 1.7, 0.9)); F.pendant(K, 0, 2.8, { k: 'cone', c: '#4a6a5a', lamp: 12 }); K.lamp(0, 2.4, 5.2, '#ffd0a0', 6, 7); if (r.chance(0.5)) P.at(-1.3, 3.0, -2.6, () => K.ped(0, 0, 0, { arch: 'worker', idle: 'phone', name: 'Conserje', lines: TXT.janitor })); return K.finish({ dress: { pics: DRESS.works, max: 4 }, light: { sky: '#fff0dc', ground: '#7a6a58', intensity: 0.95 }, day: 0.2 });
}

// ================================================================================================ television
// One small canvas for every screen of the city: six programmes and, at the Coral, the feature film.
class Telly {
  constructor() { this.c = document.createElement('canvas'); this.c.width = 256; this.c.height = 144; this.x = this.c.getContext('2d'); this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter; this.list = ['news', 'novela', 'tienda', 'futbol', 'tiempo', 'carta']; this.i = 0; this.film = false; this.t = 0; this.n = 0; this.r = makeRng(5); this.A = artist(this.x, 256, 144, this.r); }
  get now() { return this.film ? 'film' : this.list[this.i]; }
  draw(dt) {
    this.t += dt; if ((this.n -= dt) > 0) return; this.n = 0.14; const A = this.A, t = this.t, w = 256, h = 144, x = this.x; x.setTransform(1, 0, 0, 1, 0, 0);
    const k = this.now;
    if (k === 'news') { A.bg('#0f3b6a', '#081c38'); for (let i = 0; i < 6; i++) A.box(i * 50 - (t * 12) % 50, 0, 2, 110, 'rgba(120,200,255,.2)'); A.box(150, 16, 92, 60, '#f1dfb4'); const f = (t / 5 | 0) % 3; if (f === 0) A.disc(196, 48, 22, '#c98532', 0.62).disc(190, 43, 10, '#e0a552', 0.5); else if (f === 1) A.poly('#ff5e3a', 160, 60, 178, 46, 214, 46, 234, 60).disc(176, 61, 6, '#111').disc(218, 61, 6, '#111'); else A.box(150, 50, 92, 26, '#2f9fb8').sun(196, 48, 13); A.poly('#1f2a44', 40, 120, 56, 78, 104, 78, 120, 120).poly('#fff', 72, 78, 88, 78, 80, 98).face(80, 50 + Math.sin(t * 3) * 1.2, 21, '#e0ad8a', '#3a2418', { lip: Math.sin(t * 11) > 0 ? '#8a3b3b' : '#5a1a1a' }); A.box(0, 104, w, 18, '#d8231f').text('NOTICIAS PALMERA', 6, 114, 15, '#fff', F1, 130, 'left').box(0, 122, w, 22, '#f2c230'); x.save(); x.beginPath(); x.rect(0, 122, w, 22); x.clip(); A.text('Detenida una croqueta como cómplice  ·  Ramos niega haber cenado  ·  El alcalde inaugura otra rotonda sobre la anterior  ·  Se busca gato, debe alquiler', 256 - (t * 46) % 1100, 134, 14, '#222', F2, 2000, 'left'); x.restore(); }
    else if (k === 'novela') { const s = (t / 4 | 0) % 3; A.bg(['#5a1a2a', '#2a1a4a', '#4a2a1a'][s], '#1a0a14'); if (s === 2) { A.disc(128, 74, 46, '#f4efe2', 0.4).disc(128, 68, 32 + Math.sin(t * 2) * 2, '#c98532', 0.6).disc(120, 62, 16, '#e6ac5a', 0.5); } else { const q = Math.min(1, (t % 4) / 3) * 10; A.face(78 + q, 70, 36, '#e8b48c', '#2b1510', { sad: 1, stache: s === 0 }).face(184 - q, 72, 33, '#f0c8a4', s ? '#c49a58' : '#7a2c18', { lip: '#d2234a', sad: Math.sin(t * 7) > 0 }); } A.box(0, 120, w, 24, 'rgba(0,0,0,.6)').text(['¡Rodolfo Alberto! ¿Y la nata?', 'La vendí. Por amor.', '(música de freidora)'][s], 128, 132, 15, '#fff', F2); }
    else if (k === 'tienda') { A.bg('#ff3d8b', '#ffb347'); for (let i = 0; i < 14; i++) { const a = i * TAU / 14 + t * 0.4; A.poly('rgba(255,255,255,.22)', 90, 70, 90 + Math.cos(a) * 240, 70 + Math.sin(a) * 240, 90 + Math.cos(a + 0.2) * 240, 70 + Math.sin(a + 0.2) * 240); } const q = Math.sin(t * 2); A.disc(90, 60, 32, '#2de2e6', 0.8); for (let i = 0; i < 6; i++) A.line('#7a2dff', 5, 66 + i * 10, 72, 62 + i * 11 + q * 6, 92, 68 + i * 9 - q * 6, 110); A.disc(80, 56, 5, '#111').disc(100, 56, 5, '#111'); const p = 99 - ((t * 3 | 0) % 60); A.poly('#ffd23f', 160, 26, 246, 20, 250, 74, 164, 80).text('$' + p, 205, 50, 38, '#c0161b').text('MEDUSA 3000', 205, 98, 18, '#fff').box(0, 120, w, 24, '#1b0b3a').text(Math.sin(t * 5) > 0 ? '¡LLAME YA! 555-0199' : '¡LLAME ANTES!', 128, 132, 17, '#ffd23f'); }
    else if (k === 'futbol') { A.bg('#2f9a4a'); for (let i = 0; i < 8; i += 2) A.box(i * 32, 0, 32, h, '#37a854'); A.line('#fff', 2, 128, 0, 128, h); x.strokeStyle = '#fff'; x.beginPath(); x.arc(128, 72, 24, 0, 7); x.stroke(); A.box(0, 44, 26, 2, '#fff').box(0, 98, 26, 2, '#fff').box(26, 44, 2, 56, '#fff'); for (let i = 0; i < 12; i++) { const a = t * (0.4 + i * 0.05) + i * 2.3; const px = 128 + Math.sin(a) * (30 + i * 7), py = 74 + Math.cos(a * 1.3) * (20 + i * 3); A.box(px - 2, py - 7, 5, 8, i & 1 ? '#ff5e3a' : '#fff').disc(px, py - 9, 2.4, '#7a4a2c'); } A.disc(128 + Math.sin(t * 1.4) * 80, 74 + Math.cos(t * 1.9) * 40, 3, '#fff').box(6, 6, 104, 15, '#111').text('PAL 0 - 0 VIS', 40, 14, 13, '#fff', F1, 64).box(80, 6, 30, 15, '#d8231f').text("93'", 95, 14, 13, '#fff'); }
    else if (k === 'tiempo') { A.bg('#8fd3ea', '#cfeef4'); A.poly('#f1dfb4', 90, 10, 180, 6, 196, 60, 170, 140, 80, 138, 70, 60).poly('#8fbf6a', 96, 18, 160, 14, 166, 70, 140, 120, 90, 118, 82, 60); for (let i = 0; i < 4; i++) { const px = [100, 146, 112, 150][i], py = [40, 46, 88, 100][i], R = 10 + Math.sin(t * 3 + i) * 1.5; for (let q = 0; q < 8; q++) A.line('#ff9f1c', 2, px + Math.cos(q * 0.785 + t) * R * 1.2, py + Math.sin(q * 0.785 + t) * R * 1.2, px + Math.cos(q * 0.785 + t) * R * 1.6, py + Math.sin(q * 0.785 + t) * R * 1.6); A.disc(px, py, R, '#ffd23f'); } A.poly('#5a3a7a', 208, 140, 214, 84, 238, 84, 246, 140).face(226, 64, 13, '#c08660', '#16110d').line('#c08660', 6, 214, 92, 190, 78 + Math.sin(t * 4) * 8).box(0, 122, 70, 22, '#1d5fa8').text('SOL. MÁS SOL.', 35, 133, 12, '#fff', F2, 64); }
    else if (k === 'carta') { ['#f4f4f4', '#f2c230', '#2de2e6', '#3f9a48', '#ff3d8b', '#d8231f', '#2f4fd0'].forEach((c, i) => A.box(i * 36.6, 0, 37, 100, c)); A.box(0, 100, w, 44, '#111').disc(128, 72, 40, '#111').sun(128, 72, 34).text('VOLVEMOS EN UN RATO', 128, 122, 17, '#fff'); if (Math.sin(t * 9) > 0.93) A.box(0, (t * 60) % 144, w, 6, 'rgba(255,255,255,.6)'); }
    else { // the feature film, in six shots
      const s = (t / 6 | 0) % 6, q = (t % 6) / 6; if (s === 0) { A.bg('#ff9a5a', '#c0405a').sun(128, 84 + q * 14, 30).box(0, 96, w, 48, '#4a1f4a').palm(30, 120, 80, '#1a0b22').palm(226, 124, 66, '#1a0b22').text('Cine Coral presenta', 128, 34, 17, '#fff2d0', F3); } else if (s === 1) { A.bg('#6fb7d0', '#f1dfb4').box(0, 98, w, 46, '#6a5a5a'); for (let i = 0; i < 6; i++) A.box(((i * 60 - t * 160) % 360 + 360) % 360 - 60, 118, 34, 4, '#ffe9a8'); A.poly('#d8231f', 80, 104, 100, 88, 148, 88, 176, 102, 180, 114, 78, 114).disc(100, 114, 9, '#111').disc(158, 114, 9, '#111').line('#ff8fb0', 5, 122, 84, 104 - Math.sin(t * 12) * 3, 78, 92, 82); } else if (s === 2) { A.bg('#2a1420', '#0a0508').face(128, 70, 50 + q * 8, '#f0c8a4', '#7a2c18', { lip: '#d2234a', sad: 1 }).disc(152, 92 + q * 30, 4, '#8fd3ea', 1.5); } else if (s === 3) { A.bg('#3a1c10', '#120806').disc(128, 92, 70, '#2a2a30', 0.4).disc(128, 88, 60, '#b8842c', 0.34); for (let i = 0; i < 6; i++) A.disc(92 + (i % 3) * 36, 78 + (i > 2 ? 20 : 0), 15, '#c98532', 0.6); for (let i = 0; i < 18; i++) A.disc(70 + this.r() * 116, 70 + this.r() * 36, 2, '#ffe9a8'); } else if (s === 4) { A.bg('#1a2a5a', '#5a3a7a').disc(200, 34, 14, '#fff6dc').box(0, 110, w, 34, '#120c20').box(118 - q * 30, 74, 10, 36, '#120c20').disc(123 - q * 30, 68, 6, '#120c20').box(134 + q * 30, 78, 9, 32, '#120c20').disc(138 + q * 30, 72, 6, '#120c20').poly('#120c20', 130 + q * 30, 110, 138 + q * 30, 84, 148 + q * 30, 110); } else A.bg('#0a0508').text('FIN', 128, 60, 54, '#ffd9a0', F3).text('(empieza otra vez)', 128, 104, 14, '#c9a0a0', F2);
      if (s > 0 && s < 5) A.text(['', 'Rodolfo Alberto… conduces como fríes.', 'Me dijiste que era pan rallado de verdad.', 'Vuelta y vuelta. Como nosotros.', 'Guárdame la última. La fría.'][s], 128, 134, 13, '#ffffff', F2); if (this.r() < 0.2) A.line('rgba(255,255,255,.25)', 1, this.r() * w, 0, this.r() * w, h); A.box(0, 0, w, 6, '#000').box(0, 138, w, 6, 'rgba(0,0,0,.0)');
    }
    for (let y = 0; y < h; y += 3) A.box(0, y, w, 1, 'rgba(0,0,0,.12)'); this.tex.needsUpdate = true;
  }
}

// ================================================================================================ the module
export class Interiors {
  constructor(G) {
    this.G = G;
    this.kinds = {};               // kind -> builder(ctx) -> room
    this.room = null;              // the active room (see _open)
    this.busy = null;              // running transition
    this.lights = [];
    this.unlocked = new Set();     // door ids that open at any hour (missions: add in start, delete in cleanup)
    this.data = { loot: [], decor: [], outfits: [], wear: 'flores', tattoos: [] };
    this.root = new THREE.Group(); this.root.name = 'interiors'; this.root.visible = false;
    G.scene.add(this.root);
    for (const [k, fn] of Object.entries(BUILDERS)) this.registerKind(k, fn);
    this.registerKind('default', kit(storeRoom));
  }

  init() {
    const G = this.G, low = G.settings?.quality === 'low';
    this.low = low;
    G.events.on('phase', (e) => { if (e?.phase === 'title') this.forceExit(); });
    // fixed pool: rooms borrow these, nobody creates lights at runtime (the number of visible lights is part of every shader)
    const n = G.gfx?.caps?.interiorLights ?? 4;
    for (let i = 0; i < n; i++) {
      const l = new THREE.PointLight('#ffd9a8', 0, 14, 1.8);
      l.castShadow = false; this.root.add(l); this.lights.push(l);
    }
    U.uArr.value = makeArrayTexture(); U.uView.value = makeViews(); U.uPic.value = makePics(PIC_DEFS); this.telly = new Telly(); U.uScr.value = this.telly.tex;
    U.uView.value.wrapS = THREE.RepeatWrapping; makeMaterials(low);
    // soft contact shadows under Telmo and the people of the room (one draw call)
    const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
    const bm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: '#000000', opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3, alphaMap: canvasTexture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#999'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }, { srgb: false }) });
    this.blobs = new THREE.InstancedMesh(bg, bm, 16); this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; this.root.add(this.blobs);
    G.events.on('ready', () => { try { this._warm(); } catch (e) { console.warn('[interiors warm]', e); } });
    this._poses();
  }
  // compile the indoor shader variants (four more lights) while the loading screen is still up
  _warm() {
    // one house and one shop built and thrown away: the first real door opens with the geometry writer already optimised
    for (const [kind, name] of [['house', ''], ['shop', 'Café'], ['workshop', '']]) try { this.kinds[kind]({ G: this.G, THREE, I: this, door: { id: 'warm', kind, name }, floor: null, rng: makeRng(5) })?.dispose(); } catch (e) { console.warn('[interiors warm]', kind, e); }
    const G = this.G, r = G.renderer, was = this.root.visible, g = new THREE.Group(), geo = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['aUv', 2], ['aMat', 4]]) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n));
    g.add(new THREE.Mesh(geo, ROOM_MAT), new THREE.Mesh(geo, BLEND_MAT)); this.root.add(g); this.root.visible = true;
    const rt = G.post ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }) : null, prev = r.getRenderTarget();
    try { r.setRenderTarget(rt); r.compile(this.root, G.camera, G.scene); if (G.player?.object) r.compile(G.player.object, G.camera, G.scene); const peds = new THREE.Group(); peds.children = (G.npcs?.parts || []).map((p) => p.mesh).filter(Boolean); r.compile(peds, G.camera, G.scene); peds.children = []; }
    finally { r.setRenderTarget(prev); rt?.dispose(); this.root.visible = was; this.root.remove(g); geo.dispose(); }
  }
  _poses() {
    const N = this.G.npcs; if (!N?.registerPose) return;
    N.registerPose('int_counter', (p, t, T, J) => { const b = Math.sin(t * 1.5 + p.rnd[1] * 6) * 0.02, k = Math.sin(t * 0.4 + p.rnd[2] * 9); T[J.SPINE] = 0.16 + b; T[J.SHL] = T[J.SHR] = -0.55; T[J.SHL + 2] = 0.22; T[J.SHR + 2] = -0.22; T[J.ELL] = T[J.ELR] = -0.55; T[J.HEAD] = -0.1; T[J.HEAD + 1] = k * 0.45; return { lam: 6 }; });
    N.registerPose('int_cook', (p, t, T, J) => { T[J.SPINE] = 0.12; T[J.HEAD] = 0.35; T[J.SHR] = -0.75 + Math.sin(t * 5) * 0.12; T[J.SHR + 1] = Math.cos(t * 5) * 0.2; T[J.ELR] = -1.1; T[J.SHL] = -0.5; T[J.ELL] = -1.0; T[J.SHL + 2] = 0.15; return { lam: 9 }; });
  }

  get inside() { return !!this.room; }

  /**
   * builder(ctx) -> {
   *   group: THREE.Object3D (local frame), size: [width, depth, height], x0?: left edge (default -width / 2),
   *   colliders?: [{ x0, x1, z0, z1, y0?, h, walk?, tag? }] in local metres, y relative to the floor (outer walls, floor
   *     and ceiling are added here),
   *   plan?: [[x0, x1, z0, z1]] walls for the radar, light?: see world.setSpace, lamps?: [{ x, y, z, color, intensity, dist }],
   *   exits?: [{ id, x, z, label, to: 'door' | doorId | 'roof' }] (the door at the origin is implicit),
   *   arrive?: [lx, lz, localHeading] where people coming by lift or from a roof hut appear (rooms with floor need it),
   *   uses?: [{ x, z, r, label, fn(I, use), pri? }] things to use with G ("Pulsa [G] para <label>"),
   *   people?: [{ x, y?, z, h, arch, look?, idle, seat?, name, lines, role?, controller?, route?: [[x, z, h, idle, seconds]] }] spawned while Telmo is inside,
   *   spots?: { name: [lx, lz, h] } free places for missions, day?: 0..1 how much daylight comes in,
   *   update?(dt), onEnter?(), onExit?(), dispose?() }
   * ctx = { G, THREE, I (this), door, floor (lift stop id or null), rng, toWorld(lx, ly, lz) -> Vector3, heading(localHeading) -> world heading, y: SPACE_Y }
   */
  registerKind(kind, builder) { this.kinds[kind] = builder; }
  /** Things to use may also be added to the open room at runtime (missions); returns the record, take it out with removeUse. */
  addUse(u) { if (!this.room) return null; (this.room.uses || (this.room.uses = [])).push(u); return u; }
  removeUse(u) { const L = this.room?.uses, i = L ? L.indexOf(u) : -1; if (i >= 0) L.splice(i, 1); }

  anchor(door) { return door.space ? this.G.world.doorById(door.space) || door : door; }
  spaceId(anchor, floor) { return floor == null ? anchor.id : `${anchor.id}@${floor}`; }
  /** The door at street level that stands for this one: saves, forced exits, maps and markers. */
  streetDoor(d) { return d.street ? this.G.world.doorById(d.street) || this.anchor(d) : (d.y || 0) > 1 ? this.anchor(d) : d; }
  /** Business hours. Doors without hours, and those in `unlocked`, always open. Leaving is always possible. */
  // the club has no room until club.js registers it: its two doors stay shut
  _unbuilt(d) { return !d.floors && this.anchor(d).kind === 'club' && !this.kinds.club; }
  isOpen(d) {
    if (this._unbuilt(d)) return false;
    if (!d.hours || this.unlocked.has(d.id)) return true;
    const h = this.G.time.hour, [a, b] = d.hours;
    return a < b ? h >= a && h < b : h >= a || h < b;
  }
  // ---- frame helpers. They do not need the room to exist: missions can place markers and people in advance.
  frame(door) { const a = round90(door.heading + Math.PI); return { x: door.x, z: door.z, a, s: Math.round(Math.sin(a)), c: Math.round(Math.cos(a)) }; }
  toWorld(door, lx, ly, lz, out = new THREE.Vector3()) {
    const f = this.frame(door);
    return out.set(f.x + lx * f.c + lz * f.s, SPACE_Y + ly, f.z - lx * f.s + lz * f.c);
  }
  /** Mission marker / contact position inside a building: { x, y, z, heading, space, door }. heading is local (0 = inwards). */
  // opts: { floor: lift stop, via: door id that shows the marker while Telmo is outside (default: the street door) }
  spot(doorId, lx, lz, heading = 0, ly = 0, opts = {}) {
    const d0 = typeof doorId === 'string' ? this.G.world.doorById(doorId) : doorId;
    if (!d0) return null;
    const door = this.anchor(d0);
    const p = this.toWorld(door, lx, ly, lz);
    const via = this.G.world.doorById(opts.via) || this.streetDoor(d0);
    return { x: p.x, y: p.y, z: p.z, heading: this.frame(door).a + heading, space: this.spaceId(door, opts.floor), door: via };
  }

  // ---- transitions
  _ready() { const P = this.G.player; return !!P && P.alive !== false && !P.vehicle && !P._enter; }
  /**
   * Goes in through a door (id or record), or to a lift stop while already inside.
   * opts: { instant, floor: stop id (default: the door's own), at: [lx, lz, localHeading] }. Ignores hours (scripts may
   * open anything; the G prompt checks isOpen). Returns false if refused.
   */
  enter(door, opts = {}) {
    if (typeof door === 'string') door = this.G.world.doorById(door);
    if (!door || this.busy || !this._ready()) return false;
    const floor = 'floor' in opts ? opts.floor : door.floor ?? null;
    return this._transition(() => {
      const r = this.room, byLift = !!r && r.door === this.anchor(door);
      const entered = byLift ? r.entered : door;       // the lift does not change the door he came in by
      if (r) this._close();
      this._open(entered, floor, opts.at || (byLift ? null : door.at), byLift);
    }, opts.instant);
  }
  /** Leaves to a door (default: the one he used), or to any outdoor point { x, y, z, heading } such as a roof. */
  exit(opts = {}) {
    if (!this.room || this.busy || !this._ready()) return false;
    const to = opts.to ? opts.to : this._doorPoint(typeof opts.door === 'string' ? this.G.world.doorById(opts.door) : opts.door || this.room.entered);
    return this._transition(() => { this._close(); this.G.player.teleport(to.x, to.y || 0, to.z, to.heading ?? 0); }, opts.instant);
  }
  /** Immediate and silent: death, arrest, loading a save, mission retry. Safe to call at any time. */
  forceExit() {
    if (this.busy) { this.busy = null; if (!this.G.deathFlow?.kind) this.G.fade(0, 0.3); }
    if (!this.room) return;
    if (this._menu) { this._menu = false; this.G.hud?.closeShop?.(); }
    const to = this._doorPoint(this.streetDoor(this.room.entered)); // never a roof
    this._close();
    this.G.player?.teleport?.(to.x, 0, to.z, to.heading);
  }
  _doorPoint(d) { return { x: d.ox, y: d.y || 0, z: d.oz, heading: d.heading }; }
  _transition(swap, instant, hold = 0) {
    if (instant === true) { swap(); return true; }
    this.fadeT = instant === 'walk' ? 0.09 : FADE;
    this.busy = { t: 0, swap, hold };
    this.G.hud?.help?.('', 1); this._hint = null;      // the hint of the door he has just used
    this.G.fade(1, this.fadeT);
    return true;
  }

  _open(entered, floor = null, at = null, byLift = false) {
    const G = this.G, W = G.world, door = this.anchor(entered), f = this.frame(door), t0 = performance.now();
    const id = this.spaceId(door, floor), stop = door.floors?.find((q) => q.id === floor), kind = stop?.kind || door.kind;
    let seed = 7; for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const ctx = { G, THREE, I: this, door, floor, rng: makeRng(seed), y: SPACE_Y, toWorld: (x, y, z) => this.toWorld(door, x, y, z), heading: (h) => f.a + h };
    const build = this.kinds[kind] || (/^shop|store|local|tienda/.test(kind || '') ? shopKind : this.kinds.default);
    let r = null;
    this.telly.film = false;
    const tb = performance.now();
    try { r = build(ctx); } catch (e) { console.error('[interiors build]', kind, e); }
    if (!r) r = this.kinds.default(ctx);
    this.buildMs = performance.now() - tb;            // geometry only; openMs = everything up to Telmo standing inside
    const [w, d, h] = r.size, x0 = r.x0 ?? -w / 2, x1 = x0 + w;
    r.group.position.set(f.x, SPACE_Y, f.z); r.group.rotation.y = f.a;
    this.root.add(r.group); this.root.visible = true;
    const rect = (a0, a1, b0, b1) => {
      const p = this.toWorld(door, a0, 0, b0), q = this.toWorld(door, a1, 0, b1);
      return [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.z, q.z), Math.max(p.z, q.z)];
    };
    const T = 0.4, list = [
      { x0: x0 - T, x1: x1 + T, z0: -T, z1: d + T, y0: -0.5, h: 0, tag: 'floor' },
      { x0: x0 - T, x1: x1 + T, z0: -T, z1: d + T, y0: h, h: h + 0.5, tag: 'ceiling', walk: false },
      { x0: x0 - T, x1: x0, z0: -T, z1: d + T, h, walk: false }, { x0: x1, x1: x1 + T, z0: -T, z1: d + T, h, walk: false },
      { x0: x0 - T, x1: x1 + T, z0: -T, z1: 0, h, walk: false }, { x0: x0 - T, x1: x1 + T, z0: d, z1: d + T, h, walk: false },
      ...(r.colliders || []),
    ].map((c) => {
      const b = rect(c.x0, c.x1, c.z0, c.z1);
      return { minX: b[0], maxX: b[1], minZ: b[2], maxZ: b[3], y0: SPACE_Y + (c.y0 || 0), h: SPACE_Y + c.h, walk: c.walk, tag: c.tag || 'interior' };
    });
    r.ids = W.addColliders(list);
    r.lamps = r.lamps || [];
    this._lightAt = -1;
    for (const l of this.lights) { l.userData.lamp = null; l.userData.k = 0; l.intensity = 0; }
    // space.door is always at street level: saves, police searches and the map use it
    const space = { id, kind, floor, name: door.name || '', y: SPACE_Y, door: this.streetDoor(entered), bounds: rect(x0, x1, 0, d), plan: (r.plan || []).map((p) => rect(...p)), light: r.light || (r.light = {}) };
    r.base = { ground: r.light.ground || '#6b5a4c', sky: r.light.sky || '#fff1dc', intensity: r.light.intensity ?? 1.6 };
    this.room = Object.assign(r, { door, entered, stop, space, doors: W.doors.filter((q) => (q === door || q.space === door.id) && (q.floor ?? null) === floor && !((q.y || 0) > 1 && !q.at)), uses: r.uses || [], peds: [] });
    if (door.floors?.length && !this.room.hasLift) this._spareLift();
    this._light(true);
    this._snapStreet(entered, floor);
    W.setSpace(space);
    // a second door of a room that turned out smaller than its building: he comes in by the main one, never outside the walls
    if (!at) { const q = [(entered.x - f.x) * f.c - (entered.z - f.z) * f.s, (entered.x - f.x) * f.s + (entered.z - f.z) * f.c]; if (q[0] < x0 - 0.5 || q[0] > x1 + 0.5 || q[1] < -0.5 || q[1] > d + 0.5) at = r.arrive || [0, Math.min(1.2, d / 2), 0]; }
    if (!at && (byLift || floor != null || (entered.y || 0) > 1)) at = r.arrive || [0, Math.min(1.2, d / 2), 0];
    if (at) { const p = this.toWorld(door, at[0], 0, at[1]), c = W.collideAt(p.x, p.z, 0.4, SPACE_Y); G.player.teleport(c.hit ? c.x : p.x, SPACE_Y, c.hit ? c.z : p.z, f.a + (at[2] || 0)); }
    else { // a couple of steps in, so that the camera fits behind him
      let q = 0.9; for (let s = 1.2; s <= 2.3; s += 0.2) { const x = entered.x - Math.sin(entered.heading) * s, z = entered.z - Math.cos(entered.heading) * s; if (W.collideAt(x, z, 0.45, SPACE_Y).hit) break; q = s; }
      G.player.teleport(entered.x - Math.sin(entered.heading) * q, SPACE_Y, entered.z - Math.cos(entered.heading) * q, entered.heading + Math.PI);
    }
    this._lamps(0, true); this._people(); r.greet = Math.random() < 0.65 ? 1.4 : 0;
    r.onEnter?.();
    this.openMs = performance.now() - t0;
    G.events.emit('interior:enter', { id, kind, floor, door: entered });
  }
  // photograph of the street taken from the door just before the city is put away: what the front windows show
  _snapStreet(d, floor) {
    const G = this.G; U.uRealN.value.w = 0; if (floor != null || (d.y || 0) > 1 || G.world.space) return;
    try {
      const rt = this._snap || (this._snap = new THREE.WebGLRenderTarget(this.low ? 640 : 1024, this.low ? 320 : 512, { type: THREE.HalfFloatType })), cam = this._snapCam || (this._snapCam = new THREE.PerspectiveCamera(81.8, 2, 0.3, 900));
      const nx = Math.sin(d.heading), nz = Math.cos(d.heading), R = G.renderer, m = G.player.model, vis = m?.visible, sh = R.shadowMap.autoUpdate; cam.position.set(d.x + nx * 0.5, 1.7, d.z + nz * 0.5); cam.lookAt(d.x + nx * 9, 1.7, d.z + nz * 9);
      if (m) m.visible = false; if (G.fronts) G.fronts.root.visible = false; this.root.visible = false; R.shadowMap.autoUpdate = false; const old = R.getRenderTarget(); R.setRenderTarget(rt); R.clear(); R.render(G.scene, cam); R.setRenderTarget(old);
      R.shadowMap.autoUpdate = sh; if (m) m.visible = vis; if (G.fronts) G.fronts.root.visible = true; this.root.visible = true; U.uReal.value = rt.texture; U.uRealN.value.set(-nx, 0, -nz, 1);
    } catch (e) { console.warn('[interiors view]', e); }
  }
  _roomName(door, stop) { return stop ? `${door.name || 'Edificio'} · ${stop.label || stop.id}` : door.name || ''; }
  _close() {
    const r = this.room; if (!r) return;
    if (this._menu) { this._menu = false; this.G.hud?.closeShop?.(); }
    try { r.onExit?.(); } catch (e) { console.error('[interiors onExit]', e); }
    for (const p of r.peds || []) if (!p.removed) this.G.npcs?.remove?.(p);
    this.blobs.count = 0;
    this.G.world.removeColliders(r.ids);
    this.root.remove(r.group); this.root.visible = false;
    if (r.dispose) r.dispose();
    this.room = null; this._hint = null;
    this.G.world.setSpace(null);
    this.G.events.emit('interior:exit', { id: r.space.id, kind: r.space.kind, door: r.entered });
  }
  // rooms without a drawn lift still reach their other floors
  _spareLift() { const r = this.room, a = r.arrive || [0, 1.2, 0]; r.uses.push({ x: a[0] + (r.space.floor == null ? 1.1 : 0), z: a[1], r: 1.0, label: 'ir a otra planta', fn: (I) => I.liftMenu(), lift: 1 }); }

  _people() {
    const G = this.G, N = G.npcs, r = this.room; if (!N?.spawnPed || !r.people?.length) return;
    const max = this.low ? 7 : 12;
    const poses = N._poses || {}, has = (n) => !!poses[n], staff = has('counter');  // uniforms and staff poses come with npcs.js
    for (const q of r.people.slice().sort((a, b) => (a.role ? 0 : 1) - (b.role ? 0 : 1)).slice(0, max)) {
      const p = this.toWorld(r.door, q.x, q.y || 0, q.z), job = staff ? JOBS.find((j) => j[0].test(q.name || '')) : null, arch = job ? job[1] : q.arch || 'casual', sits = q.idle === 'sit', H = 0.46 + (q.seat || 0);
      let over = q.look || null; if (job && over) { over = {}; for (const k of ['female', 'hair', 'hairStyle', 'glasses']) if (q.look[k] !== undefined) over[k] = q.look[k]; }
      let look = null; try { look = N.makeLook ? N.makeLook(arch, over) : null; } catch (e) { /* default look */ }
      if (look && sits) look.bag = false;
      let idle = q.idle || 'stand';
      if (sits) idle = [H > 0.65 ? 'sitBar' : q.pose || 'sitChair', 'sit'].find((n) => n === 'sit' || has(n));
      else if (job && job[2] && (idle === 'look' || idle === 'stand') && has(job[2])) idle = job[2];
      else if (q.role === 'clerk' && idle === 'look') idle = ['counter', 'int_counter', 'look'].find((n) => n === 'look' || has(n));
      const h = this.frame(r.door).a + q.h, ped = N.spawnPed(p.x, p.z, { y: SPACE_Y + (q.y || 0), kind: 'ped', arch, look: look || undefined, heading: h, persistent: true, idle, controller: q.controller, seatH: sits ? H : undefined, deskH: q.role === 'clerk' ? 1.05 : undefined });
      if (!ped) continue;
      ped.heading = h; if (ped.object) ped.object.rotation.y = h;
      ped.room = q; ped.homeH = h; ped.position.x = p.x; ped.position.z = p.z;
      if (idle === 'sit' && ped.ai) ped.ai.seatY = SPACE_Y + (q.y || 0) + (q.seat || 0);
      if (q.route && N.setRoute) { ped.route = true; N.setRoute(ped, q.route.map((s) => { const w = this.toWorld(r.door, s[0], 0, s[1]); return { x: w.x, z: w.z, heading: this.frame(r.door).a + s[2], idle: s[3] && has(s[3]) ? s[3] : ['phone', 'look', 'chat', 'stand'].includes(s[3]) ? s[3] : 'look', dur: s[4] || 6 + (p.x * 7 % 5 + 5) % 5 }; }), { speed: arch === 'elder' ? 0.8 : 1.1 }); }
      r.peds.push(ped);
    }
  }
  _blobs() {
    const r = this.room, P = this.G.player, B = this.blobs; let n = 0; const m = _m;
    const put = (x, y, z, s) => { if (n < 16) { m.makeScale(s, 1, s); m.setPosition(x, y + 0.02, z); B.setMatrixAt(n++, m); } };
    put(P.position.x, P.supportY ?? P.position.y, P.position.z, 0.95);
    for (const p of r.peds) if (!p.removed && p.room.idle !== 'sit') put(p.position.x, p.position.y, p.position.z, 0.9);
    B.count = n; B.instanceMatrix.needsUpdate = true;
  }

  // daylight through the windows follows the clock; lamps stay on
  _light(force) {
    const r = this.room, h = this.G.time.hour; HOUR.v = h; if (!force && Math.abs(h - this._lightAt) < 0.02) return; this._lightAt = h;
    const day = smoothstep(5.8, 7.6, h) * (1 - smoothstep(18.6, 20.4, h)), low = Math.max(smoothstep(16.6, 18.6, h) * (1 - smoothstep(19.4, 20.6, h)), (1 - smoothstep(7, 9, h)) * smoothstep(5.6, 6.6, h));
    U.uNight.value = 1 - smoothstep(5.4, 6.8, h) * (1 - smoothstep(19.2, 20.6, h));
    _c1.setRGB(1.25, 1.25, 1.25).lerp(_c2.setRGB(1.5, 0.78, 0.5), low); U.uSky.value.copy(_c1);
    U.uSun.value.setRGB(0.95, 0.86, 0.66).lerp(_c2.setRGB(1.1, 0.46, 0.2), low).multiplyScalar(day * (1 - low * 0.35));
    const k = (r.day ?? 0) * day, L = r.light, b = r.base;
    _c1.set(b.sky); _c2.set(low > 0.4 ? '#ffc79a' : '#eaf2ff'); _c1.lerp(_c2, k * 0.55); L.sky = '#' + _c1.getHexString();
    L.intensity = (b.intensity * 0.95 + k * 1.0) * HEMI_K * (this.low ? 1.2 : 1); L.bloom = L.bloom ?? 0.3; L.exposure = 1;
    U.uUp.value.copy(_c1).multiplyScalar(0.25 + 0.3 * k + 0.12 * b.intensity); _c2.set(b.ground).lerp(_c1, 0.3); L.ground = '#' + _c2.getHexString(); U.uDn.value.set(b.ground).multiplyScalar(0.3 + 0.2 * k);
    this._lampK = LAMP_K * (1 - 0.35 * k);
  }

  // the pool serves the lamps nearest to Telmo; a light that changes lamp fades out and in again
  _lamps(dt, now = false) {
    const r = this.room, L = this.lights, P = this.G.player.position, n = L.length; if (!r.lamps.length) return;
    for (const s of r.lamps) { if (!s.w) s.w = this.toWorld(r.door, s.x, s.y, s.z); s.d = Math.hypot(s.w.x - P.x, s.w.z - P.z) - (s.intensity || 12) * 0.06 - (L.some((l) => l.userData.lamp === s) ? 1.2 : 0); }
    const best = r.lamps.length <= n ? r.lamps : r.lamps.slice().sort((a, b) => a.d - b.d).slice(0, n);
    for (const l of L) {
      const u = l.userData; let s = u.lamp;
      if (!s || !best.includes(s)) { u.k = now || !s ? 0 : Math.max(0, u.k - dt * 4); if (u.k <= 0) { s = u.lamp = best.find((q) => !L.some((o) => o.userData.lamp === q)) || null; if (s) { l.position.copy(s.w); l.color.set(s.color || '#ffd9a8'); l.distance = (s.dist || 14) * (n < 4 ? 1.3 : 1); if (now) u.k = 1; } } }
      else u.k = Math.min(1, u.k + dt * 4);
      l.intensity = s ? (s.intensity ?? 12) * this._lampK * (n < 4 ? 1.35 : 1) * u.k : 0;
    }
  }

  // where a door stands inside the room: straight below / above its outdoor place unless it says otherwise (at)
  _insidePos(d) { return d.at ? this.toWorld(this.anchor(d), d.at[0], 0, d.at[1], _q) : d; }

  update(dt) {
    const G = this.G, P = G.player, b = this.busy;
    if (b) {
      b.t += dt;
      const FT = this.fadeT ?? FADE, IN = FT < 0.15 ? 0.16 : 0.35;
      if (b.swap && b.t > FT + (FT < 0.15 ? 0.02 : 0.06)) {
        const f = b.swap; b.swap = null; b.t = FT + 0.06 - (b.hold || 0);
        // something else took him during the fade (car, death): call it off
        if (!this._ready()) { this.busy = null; if (!G.deathFlow?.kind) G.fade(0, 0.2); return; }
        try { f(); } catch (e) { console.error('[interiors]', e); this.busy = null; this.forceExit(); }
        if (!b.hold) G.fade(0, IN);
      } else if (!b.swap && b.hold && b.t > FT + 0.06) { b.hold = 0; G.fade(0, IN); } else if (!b.swap && b.t > FT + (FT < 0.15 ? 0.12 : 0.35)) this.busy = null;
      if (this.room) this._live(dt);
      return;
    }
    if (!P || P.alive === false) return;
    const r = this.room;
    if (r) this._live(dt);
    if (G.state.phase !== 'playing' || P.vehicle || P.motion || G.state.uiOpen) { this.near = null; this.nearUse = null; return; }
    // nearest way through: the door at the origin while inside, a street door outside
    const px = P.position.x, pz = P.position.z;
    let near = r ? r.doors.find((d) => { const q = this._insidePos(d); return Math.hypot(px - q.x, pz - q.z) < 1.7; }) || null
      : G.world.nearestDoor(px, pz, 1.6, P.position.y);
    this.near = near;
    if (near && this._walkThrough(near, r, dt)) return;
    // things to use: nearest wins, what he looks at wins over what is behind him
    let use = null, bs = 1e9;
    if (r) {
      const sh = Math.sin(P.heading), ch = Math.cos(P.heading);
      const rate = (x, z, rad, pri = 0) => { const dx = x - px, dz = z - pz, q = Math.hypot(dx, dz); return q > rad ? 1e9 : q - 0.35 * (dx * sh + dz * ch) / (q + 0.2) - pri * 0.25; };
      for (const u of r.uses) { if (u.hidden) continue; this.toWorld(r.door, u.x, 0, u.z, _q); const s = rate(_q.x, _q.z, u.r, u.lift ? 3 : 0); if (s < bs) { bs = s; use = u; } }
      for (const p of r.peds) { if (!p.alive || p.removed || !p.room.lines || p.state === 'flee' || p.state === 'cower') continue; const s = rate(p.position.x, p.position.z, p.room.talkR || 1.5) + 0.15; if (s < bs) { bs = s; use = p.useRec || (p.useRec = { ped: p, label: `hablar con ${p.room.name || 'esta persona'}`, fn: (I) => I.talk(p) }); } }
      if (near) { const q = this._insidePos(near), s = Math.hypot(px - q.x, pz - q.z) - 0.2; if (s < bs) use = null; else near = null; }
    }
    this.nearUse = use;
    if (!near && !use) { this._hint = null; return; }
    const open = !!r || this.isOpen(near), key = use ? use.label + (use.ped ? use.ped.id ?? '' : use.x + ',' + use.z) : near.id + !!r;
    if (this._hint !== key) { this._hint = key; G.hud?.help?.(use ? `Pulsa [G] para {${use.label}}` : r ? 'Pulsa [G] para salir' : near.kind === 'azotea' ? `Pulsa [G] para bajar a {${this.anchor(near).name || 'el edificio'}}` : open ? `Pulsa [G] para entrar en {${near.name || 'el edificio'}}` : this._unbuilt(near) ? `{${near.name}}: cerrado por ensayo general` : `{${near.name}}: cerrado. Abre de ${clockText(near.hours[0])} a ${clockText(near.hours[1])}`, 2600); }
    if (!G.input.action('interact')) return;
    G.input.consume('interact');
    if (use) { this._face(use); try { use.fn(this, use); } catch (e) { console.error('[interiors use]', use.label, e); } G.events.emit('interior:use', { space: r.space.id, label: use.label, use }); }
    else if (r) this.exit({ door: near }); else if (open) this.enter(near); else this._pickLock(near);
  }
  // walking into a door goes through it: no key. Outside he must head for the wall behind it, inside for the way out
  _walkThrough(d, r, dt) {
    const P = this.G.player; if ((d.y || 0) > 1 && !r || d.kind === 'azotea' || P.isAiming || P.state !== 'foot') { this._push = 0; return false; }
    const q = r ? this._insidePos(d) : d, nx = Math.sin(d.heading), nz = Math.cos(d.heading), dx = P.position.x - q.x, dz = P.position.z - q.z, off = r ? -(dx * nx + dz * nz) : dx * nx + dz * nz, side = Math.abs(dx * nz - dz * nx);
    const s = r ? 1 : -1, v = P.velocity, into = (v.x * nx + v.z * nz) * s, face = (Math.sin(P.heading) * nx + Math.cos(P.heading) * nz) * s, want = this.G.input?.axis?.() || { x: 0, y: 0 }, push = Math.hypot(want.x || 0, want.y || 0) > 0.3;
    if (r && d.at) { this._push = 0; return false; }
    if (off > (d.bay ? 0.75 : 0.95) || off < -0.3 || side > (d.w || 1) / 2 + 0.12 || face < 0.72 || !(into > 0.4 || push)) { this._push = 0; return false; }
    if (!r && !this.isOpen(d)) return false;
    this._push = (this._push || 0) + dt; if (this._push < (d.bay ? 0.05 : 0.16)) return false;
    this._push = 0; if (r) this.exit({ door: d, instant: 'walk' }); else this.enter(d, { instant: 'walk' });
    return true;
  }
  roomMaterials() { return [ROOM_MAT, BLEND_MAT]; }
  /** Mesh of the front part of a room, to be seen from the street through its shop window (shopfronts.js). */
  preview(door, mat, blend) {
    const T = this.telly, film = T.film, on = U.uScrOn.value; let seed = 7; for (const ch of this.spaceId(door, null)) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const f = this.frame(door), ctx = { G: this.G, THREE, I: this, door, floor: null, rng: makeRng(seed), y: 0, preview: true, toWorld: (x, y, z) => this.toWorld(door, x, y, z), heading: (h) => f.a + h };
    let r = null; try { r = (this.kinds[door.kind] || shopKind)(ctx); } catch (e) { console.warn('[interiors preview]', door.kind, e); } finally { T.film = film; U.uScrOn.value = on; } if (!r) return null;
    const cx = door.bay === 'l' ? -1.36 : door.bay === 'r' ? 1.36 : 0;
    r.group.traverse((m) => {
      if (!m.isMesh) return; const base = m.material === ROOM_MAT, own = m.parent === r.group && !m.userData.ry; m.material = base ? mat : blend; m.castShadow = m.receiveShadow = false;
      if (!own) { m.updateMatrix(); return; }
      const g = m.geometry, I = g.index.array, A = g.attributes.position, out = []; // only what can be seen through the opening
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i], b = I[i + 1], c = I[i + 2], za = A.getZ(a), zb = A.getZ(b), zc = A.getZ(c), z1 = Math.max(za, zb, zc), z0 = Math.min(za, zb, zc); if (z1 < 0.16 || z0 > 7.6) continue;
        const xa = A.getX(a) - cx, xb = A.getX(b) - cx, xc = A.getX(c) - cx, lim = 2.4 + z1 * 0.8; if (Math.min(xa, xb, xc) > lim || Math.max(xa, xb, xc) < -lim) continue; out.push(a, b, c);
      }
      g.setIndex(out);
    });
    return { group: r.group, a: f.a, people: r.people || [] };
  }
  _live(dt) {
    const r = this.room; this.t = (this.t || 0) + dt; U.uT.value = this.t;
    r.update?.(dt); for (const f of r.ticks || []) f(this.t, dt);
    this._light(); this._lamps(dt); this._blobs();
    if (r.hasScreen && U.uScrOn.value > 0) this.telly.draw(dt);
    // whoever runs the place says hello (or asks what he is doing in the living room)
    if (r.greet > 0 && this.G.state.phase === 'playing' && !this.busy && (r.greet -= dt) <= 0 && !this.G.missions?.run && !this.G.missions?._seq) {
      const w = r.peds.find((p) => p.alive && !p.removed && p.room.lines && ['clerk', 'resident'].includes(p.room.role));
      if (w) this.G.hud?.subtitle?.(w.room.name, this.pick(w.room.role === 'resident' ? TXT.intruder : w.room.lines), 3200, { priority: -1 });
    }
    // people greet Telmo with a look
    const P = this.G.player; for (const p of r.peds) { if (!p.alive || p.controller || p.state !== 'idle' || p.room.idle === 'sit' || p.room.fixed || p.route) continue; const dx = P.position.x - p.position.x, dz = P.position.z - p.position.z, near = dx * dx + dz * dz < 7; const want = near && this.G.state.phase === 'playing' ? Math.atan2(dx, dz) : p.homeH; if (p.room.role === 'clerk' && Math.abs(wrapAngle(want - p.homeH)) > 1.2) continue; p.heading += wrapAngle(want - p.heading) * Math.min(1, dt * 4); }
  }
  _face(u) { const P = this.G.player; if (!u.ped) return; P.heading = Math.atan2(u.ped.position.x - P.position.x, u.ped.position.z - P.position.z); }

  // ================================================================ what Telmo can do inside. Uses call these: fn(I, use)
  pick(a) { let q = a[(Math.random() * a.length) | 0]; if (a.length > 1 && q === this._lastPick) q = a[(a.indexOf(q) + 1) % a.length]; return (this._lastPick = q); }
  say(who, text, ms) { this.G.hud?.subtitle?.(who || 'Telmo', text, ms || clamp(1500 + text.length * 52, 2200, 6500)); }
  sfx(name, o) { this.G.audio?.play?.(name, o); }
  note(t) { this.G.hud?.notify?.(t, 2200); }
  heal(n) { const P = this.G.player; if (P.heal) P.heal(n); else P.health = Math.min(100, P.health + n); }
  armor(n) { const P = this.G.player; P.addArmor?.(n); this.note(`Chaleco: ${Math.round(P.armor)}`); }
  hurt(n) { const P = this.G.player; P.health = Math.max(5, P.health - n); P.playAnim?.('hit'); this.G.hud?.flash?.('#ff3030'); }
  pay(n) { if ((this.G.state.money || 0) < n) { this.sfx('empty'); this.note('No tienes suficiente dinero'); return false; } this.G.state.money -= n; return true; }
  get wanted() { return this.G.police?.wanted || 0; }
  talk(p) { p.heading = p.room.idle === 'sit' ? p.heading : Math.atan2(this.G.player.position.x - p.position.x, this.G.player.position.z - p.position.z); const L = p.room.lines; p.said = ((p.said ?? (Math.random() * L.length | 0) - 1) + 1) % L.length; this.say(p.room.name, L[p.said]); }
  sit(line) { const P = this.G.player; if (P.health < 60) this.heal(5); this.say(null, line || this.pick(TXT.sofa)); }
  // black screen with something happening behind it
  _pause(fn, hold = 0.9) { if (this.busy || !this._ready()) return false; return this._transition(fn, false, hold); }
  _pass(hours) { this.G.time.hour = (this.G.time.hour + hours) % 24; }
  sleep(own) {
    const G = this.G; if (this.wanted > 0) { this.say(null, TXT.bedNo); return; }
    const M = G.missions, busy = !!(M?.run || M?.side), h = G.time.hour, till = (t) => (t - h + 24) % 24 || 24;
    if (!own) { this._pause(() => { this._pass(busy ? 0 : 2); this.heal(45); this.G.vida?.slept(3); this.say(null, this.pick(['Dos horas. He soñado con una freidora enorme.', 'Colchón ajeno, sueño propio. Como nuevo.'])); }, 1.1); return; }
    const go = (n) => { this.closeMenu(); this._pause(() => { if (!busy) this._pass(n); this.heal(100); G.vida?.slept(Math.max(6, n)); if (!busy) { try { G.save?.(); this.note('Partida guardada'); } catch (e) { console.error(e); } } this.say(null, this.pick(['He dormido como un tronco. Uno con antecedentes.', 'Buenos días, Puerto Palmera. O lo que sea.'])); }, 1.4); };
    if (busy) { this.say(null, 'Ahora no. Tengo un encargo a medias y un café a enteras.'); return; }
    this.menu('A DORMIR', 'Descansas y guardas la partida', [{ label: 'Hasta la mañana · 8:00', desc: 'El mundo, con luz, da menos miedo.', act: () => go(till(8)) }, { label: 'Hasta la noche · 21:00', desc: 'Los neones no se miran solos.', act: () => go(till(21)) }, { label: 'Una cabezada · 6 horas', desc: 'Lo justo para arrepentirse.', act: () => go(6) }]);
  }
  rent(n) { if (this.wanted > 0) { this.say('Recepción', 'Con ese ruido de sirenas no alquilo ni la papelera.'); return; } if (!this.pay(n)) return; this.sfx('cash'); this._pause(() => { this._pass(8); this.heal(100); this.G.vida?.slept(8); this.say(null, this.pick(['Ocho horas y un bombón en la almohada. Me lo he comido dormido.', 'La cama vibraba. No era la cama.'])); }, 1.4); }
  cure(n) { if (this.G.player.health >= 100) { this.say('Admisión', 'Está usted sano. Qué raro. Váyase antes de que se le pase.'); return; } if (!this.pay(n)) return; this._pause(() => { this._pass(0.5); this.heal(100); this.say('Doctora Rey', 'Ya está. Y deje de caerse encima de los coches.'); }, 0.9); }
  shower() { this.sfx('splash'); this._pause(() => { this._pass(0.25); this.heal(20); this.say(null, this.pick(TXT.shower)); }, 0.8); }
  movie() { this._pause(() => { this._pass(1.5); this.heal(15); this.say(null, this.pick(['He llorado en la escena de la bechamel. Alergia, supongo.', 'El final no lo he entendido. El principio tampoco. Un diez.'])); }, 1.2); }
  fridge(u, own) {
    this.sfx('door'); const now = this.G.time.t; if (u.last !== undefined && now - u.last < 150) { this.say(null, this.pick(TXT.fridgeNo)); return; }
    u.last = now; this.heal(own ? 25 : 18); this.G.vida?.eat(own ? 30 : 22); this.say(null, this.pick(own ? TXT.mine : TXT.theirs)); if (!own) this._caught(0.35);
  }
  buySnack(n, lines, heal) { if (!this.pay(n)) return; this.sfx('cash'); this.heal(heal); this.G.vida?.eat(heal); this.say(null, this.pick(lines)); }
  vending() { if (this._stuck) { this._stuck = false; this.sfx('punch'); this.G.player.playAnim?.('punch'); this.heal(24); this.say(null, 'Con educación y una patada caen dos.'); return; } if (!this.pay(3)) return; if (Math.random() < 0.22) { this._stuck = true; this.sfx('empty'); this.say(null, this.pick(TXT.stuck)); this._hint = null; this.G.hud?.help?.('Pulsa [G] otra vez para {convencer a la máquina}', 3000); return; } this.sfx('pickup'); this.heal(12); this.say(null, this.pick(TXT.snack)); }
  channel() { const T = this.telly; if (T.film) return; if (U.uScrOn.value < 0.5) { U.uScrOn.value = 1; } else T.i = (T.i + 1) % T.list.length; T.n = 0; T.t = 0; this.sfx('ui'); this.say('La tele', TXT.tv[T.now]); }
  drum() { ['punch', 'step', 'punch'].forEach((s, i) => setTimeout(() => this.sfx(s, { pitch: 0.8 + i * 0.3 }), i * 130)); }
  piano() { [1, 1.26, 1.5, 2, 1.5].forEach((p, i) => setTimeout(() => this.sfx('ui', { pitch: p, volume: 0.9 }), i * 170)); this.say(null, this.pick(['Mi madre pagó cuatro clases. Esta era la tercera.', 'Es lo único que sé tocar. Bueno, y las narices.'])); }
  jukebox(n = 1) { if (n && !this.pay(n)) return; this.sfx('ui'); this.G.events.emit('interior:music', { space: this.room?.space.id }); this.say(null, this.pick(TXT.juke)); }
  tattoo(id) { const L = this.data.tattoos; if (L.includes(id)) { this.say('El Tinta', 'Ese ya lo llevas. Dos veces es obsesión.'); return false; } L.push(id); this.say(null, { ancla: 'Un ancla. Ahora solo me falta el barco. Y saber nadar.', 'mamá': 'Mamá va a llamar. Lo noto en el brazo.', croqueta: 'El Tinta ha firmado con una lágrima. Ha quedado crujiente.' }[id]); this.hurt(2); }
  claw() { if (!this.pay(2)) return; this.sfx('ui'); if (Math.random() < 0.25) { this.sfx('pickup'); this.say(null, TXT.clawWin); } else this.say(null, this.pick(TXT.claw)); }
  arcade(u, s) { // one-button game: stop the needle in the middle
    if (this.room?.space.kind !== 'safehouse' && !this.pay(1)) return; this._needle(({ x_arc1: 'GAMBA CONTRA MAREA', x_arc2: 'TURBO GAVIOTA', x_arc3: 'REBOZADO FINAL' })[s] || 'RECREATIVA', 3, 1, (pts) => { if (pts >= 260) { this.G.state.money += 10; this.sfx('mission'); this.say(null, `${pts} puntos. ¡Récord! La máquina me devuelve $10 y un respeto.`); } else this.say(null, `${pts} puntos. ` + this.pick(TXT.arcade)); });
  }
  // a closed shop at night: the lock is a matter of patience, the alarm is a matter of luck
  _pickLock(d) {
    if (this._unbuilt(d) || !/^shop|local|office|bank|cinema/.test(d.kind) || this.G.missions?.run) { this.sfx('empty'); this._hint = null; return; }
    this.sfx('empty'); this._outGame = true; this._needle('FORZAR LA CERRADURA', 3, 1.5, (pts) => {
      this._outGame = false;
      if (pts < 150) { this.say(null, this.pick(['La cerradura gana. Uno a cero.', 'Esto en las películas dura menos.'])); this.G.events.emit('crime', { type: 'vandalism', position: this.G.player.position.clone(), severity: 1 }); return; }
      if (pts < 240 || d.kind === 'bank') { this.note('¡Ha saltado la alarma!'); this.G.events.emit('crime', { type: 'robbery', position: this.G.player.position.clone(), severity: 2 }); }
      this.unlocked.add(d.id); this.night = d.id; this.enter(d); setTimeout(() => this.unlocked.delete(d.id), 60000);
    });
  }
  range() { if (!this.pay(5)) return; this._needle('PRÁCTICA DE TIRO', 5, 1.35, (pts) => { const g = pts >= 400 ? 24 : pts >= 250 ? 12 : 0; if (g) this.G.combat?.give?.('pistol', g); this.say(null, g ? `${pts} de 500. Plomo regala ${g} balas a quien no rompe la lámpara.` : `${pts} de 500. La silueta me ha saludado.`); }, 'pistol'); }
  _needle(title, tries, speed, done, snd = 'ui') {
    if (this._game) return; const G = this.G, el = document.createElement('div'); el.id = 'sr-needle';
    el.style.cssText = 'position:fixed;left:50%;top:62%;transform:translate(-50%,-50%);z-index:40;width:min(440px,84vw);padding:12px 16px 14px;background:rgba(14,7,26,.92);border:2px solid #ff3d8b;border-radius:10px;color:#fff;font:600 17px "Barlow Condensed","Arial Narrow",Arial,sans-serif;text-align:center;box-shadow:0 8px 30px #0009';
    el.innerHTML = `<div style="font:400 24px Anton,Impact,sans-serif;letter-spacing:.05em;color:#ffd23f">${title}</div><div class="b" style="position:relative;height:26px;margin:9px 0;border-radius:6px;background:linear-gradient(90deg,#3a1030,#c0405a 32%,#ffb347 44%,#5dff9b 48%,#5dff9b 52%,#ffb347 56%,#c0405a 68%,#3a1030)"><i style="position:absolute;top:-5px;width:5px;height:36px;margin-left:-2px;border-radius:3px;background:#fff;box-shadow:0 0 8px #fff"></i></div><div class="s">Pulsa <b>G</b> o toca cuando la aguja esté en el verde</div>`;
    document.body.appendChild(el); const needle = el.querySelector('i'), txt = el.querySelector('.s'); G.state.uiOpen = true; let t = 0, left = tries, pts = 0, last = performance.now(), wait = 0.25;
    const end = () => { if (!this._game) return; this._game = null; removeEventListener('keydown', key, true); el.remove(); G.state.uiOpen = false; cancelAnimationFrame(raf); };
    const hit = () => { if (wait > 0) return; const q = 0.5 + 0.5 * Math.sin(t * speed * (2.6 + (tries - left) * 0.5)), p = Math.round(100 * Math.max(0, 1 - Math.abs(q - 0.5) * 2.2)); pts += p; left--; wait = 0.45; this.sfx(snd); txt.textContent = `${p > 92 ? '¡Clavado!' : p > 60 ? 'Bien' : p > 30 ? 'Uy' : 'Ay'} +${p} · quedan ${left}`; if (!left) setTimeout(() => { const g = this._game; end(); if (g) done(pts); }, 500); };
    const key = (e) => { if (['KeyG', 'Space', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat && left) hit(); } else if (e.code === 'Escape' || e.code === 'KeyF') { e.preventDefault(); e.stopImmediatePropagation(); end(); } };
    let raf = 0; const loop = () => { raf = requestAnimationFrame(loop); const n = performance.now(), dt = Math.min(0.1, (n - last) / 1000); last = n; if (!this.room && !this._outGame || !['playing', 'paused'].includes(G.state.phase)) { end(); return; } if (G.state.phase === 'paused') return; if (wait > 0) wait -= dt; else if (left) t += dt; needle.style.left = (50 + 50 * Math.sin(t * speed * (2.6 + (tries - left) * 0.5))) + '%'; if (left && G.input?.padPressed?.has?.(0) || left && G.input?.padPressed?.has?.(1)) hit(); };
    this._game = { end }; el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (left) hit(); }); addEventListener('keydown', key, true); loop();
  }
  // ---- loot: every drawer once, for ever ('i:' ids in the save)
  search(u, what) {
    const r = this.room, id = `i:${r.space.id}:${Math.round(u.x * 10)}_${Math.round(u.z * 10)}`, L = this.data.loot;
    if (L.includes(id)) { this.say(null, this.pick(TXT.done)); return; }
    let s = 11; for (const c of id) s = (s * 33 + c.charCodeAt(0)) >>> 0; const g = makeRng(s), q = g(); L.push(id); if (L.length > 600) L.shift(); this.sfx('door');
    const cash = (a, b, t) => { const n = g.int(a, b); this.G.state.money += n; this.sfx('cash'); this.say(null, t.replace('#', formatMoney(n))); };
    if (what === 'med') { this.sfx('pickup'); this.heal(50); this.say(null, 'Vendas, alcohol y un caramelo. Me pongo las tres cosas.'); }
    else if (what === 'rich') cash(120, 420, 'Un joyero dentro de un calcetín dentro de un joyero. #.'); else if (what === 'bank') { cash(150, 300, '# que alguien iba a contar mañana. Le ahorro trabajo.'); this.G.events.emit('crime', { type: 'robbery', position: this.G.player.position.clone(), severity: 1 }); this.G.police?.setWanted?.(Math.max(1, this.wanted)); }
    else if (what === 'tool') { if (q < 0.5) { this.G.combat?.give?.('pistol', 12); this.say(null, 'Una llave del doce, un bocadillo y una caja de balas. Este Tito.'); } else cash(10, 60, '# en una lata de tornillos. El banco de Tito.'); }
    else if (q < 0.5) cash(8, 70, this.pick(['# en un sobre que pone "vacaciones".', '# dentro de una enciclopedia. Tomo "D", de dinero.', '# bajo los calcetines. El escondite universal.'])); else if (q < 0.62) { this.G.combat?.give?.('pistol', 12); this.sfx('pickup'); this.say(null, 'Una caja de balas entre manteles. Qué cenas.'); }
    else if (q < 0.74) { this.heal(15); this.say(null, 'Bombones caducados. El tiempo es un concepto. Ñam.'); } else this.say(null, this.pick(TXT.nothing));
    if (r.space.kind !== 'safehouse') this._caught(0.8);
  }
  // the owner is at home: first a complaint, then a phone call
  _caught(p) {
    const w = this.room.peds.find((q) => q.alive && !q.removed && (q.room.role === 'resident' || q.room.role === 'clerk')); if (!w || Math.random() > p) return; const n = (this.room.scolds = (this.room.scolds || 0) + 1);
    w.heading = Math.atan2(this.G.player.position.x - w.position.x, this.G.player.position.z - w.position.z); setTimeout(() => { if (this.room?.peds.includes(w)) this.say(w.room.name, n < 2 ? this.pick(TXT.owned) : TXT.callCops); }, 2300);
    if (n >= 2) this.G.police?.setWanted?.(Math.max(1, this.wanted));
  }
  // ---- menus and shops use the HUD shop window (keyboard, gamepad and touch come with it)
  menu(title, subtitle, items) { const H = this.G.hud; if (!H?.openShop) { items[0]?.act?.(); return; } this._menu = true; H.openShop(items.map((q) => ({ ...q })), (it) => { it.act?.(this); return true; }, { title, subtitle, menu: true, onClose: () => { this._menu = false; } }); }
  closeMenu() { this.G.hud?.closeShop?.(); }
  liftMenu() {
    const r = this.room, d = r.door, here = r.space.floor, W = this.G.world, items = [];
    const go = (fn) => () => { this.closeMenu(); this.sfx('door'); fn(); };
    if (here != null) items.push({ label: 'Planta baja', desc: 'De vuelta al portal y a la realidad.', act: go(() => this.enter(d, { floor: null })) });
    for (const f of d.floors || []) if (f.id !== here && (f.kind || !/azotea|roof/i.test(f.id))) items.push({ label: f.label || f.id, desc: f.desc || 'Suena un hilo musical. Es un bolero. Siempre es un bolero.', act: go(() => this.enter(d, { floor: f.id })) });
    for (const h of W.doors) if (h.space === d.id && (h.y || 0) > 1) items.push({ label: h.label || 'Azotea', desc: `Aire, antenas y ${Math.round(h.y)} metros de vistas.`, act: go(() => this.exit({ door: h })) });
    if (!items.length) { this.say(null, this.pick(TXT.liftOut)); return; }
    this.menu('ASCENSOR', this._roomName(d, r.stop), items);
  }
  gunshop() { const M = this.G.missions; if (M?._openGunShop) M._openGunShop(); else this.say('Plomo', 'Hoy no hay género.'); }
  shop(title, theme, mode) {
    const D = this.data, items = (GOODS[theme] || []).filter((q) => !q.deco || !D.decor.includes(q.deco)).map((q) => ({ ...q }));
    if (mode === 'outfits') for (const o of OUTFITS) if (o.price && !D.outfits.includes(o.id)) items.push({ label: o.name, price: o.price, desc: o.desc, outfit: o.id });
    if (theme === 'laundry' || !items.length) { if (!items.length) { this.say('Dependiente', 'Se lo ha llevado usted todo. Vuelva cuando me dé tiempo a echarlo de menos.'); return; } }
    this.menu(title, TXT.clerk[theme]?.[0] || 'Pase, pase', items.map((it) => ({ ...it, act: null, it })));
    const H = this.G.hud, S = H?._shop; if (!S) return; S.opts.menu = false;
    S.onBuy = (row) => {
      const it = row.it || row; if (row.owned) return false; if ((this.G.state.money || 0) < it.price) return false; this.G.state.money -= it.price;
      if (it.deco) { D.decor.push(it.deco); row.owned = true; this.note(`Enviado al piso: {${it.label}}`); }
      else if (it.outfit) { D.outfits.push(it.outfit); row.owned = true; this.wear(it.outfit); this.note(`Llevas puesto: {${it.label}}`); }
      else if (it.act?.(this) === false) { this.G.state.money += it.price; return false; }
      return true;
    };
  }
  // ---- clothes
  wardrobe(own) {
    if (!own) { this.say(null, this.pick(['Ropa de otra talla y de otra década.', 'Tres trajes iguales y un disfraz de pulpo. Respeto.', 'Huele a naftalina y a boda.'])); return; }
    const D = this.data, L = OUTFITS.filter((o) => o.id === 'flores' || D.outfits.includes(o.id));
    this.menu('ARMARIO', L.length > 1 ? '¿Quién quieres ser hoy?' : 'En las tiendas de ropa hay más', L.map((o) => ({ label: o.name + (D.wear === o.id ? ' (puesto)' : ''), desc: o.desc, act: () => { this.closeMenu(); this._pause(() => { this.wear(o.id); this.say(null, o.id === 'flores' ? 'Vuelve el clásico.' : 'No está mal. Nada mal.'); }, 0.3); } })));
  }
  wear(id) {
    const P = this.G.player, m = P?.mats, o = OUTFITS.find((q) => q.id === id) || OUTFITS[0]; this.data.wear = o.id; if (!m?.shirt) return;
    const K0 = this._skin0 || (this._skin0 = { shirt: m.shirt.map, sleeve: m.sleeve?.map, jeans: m.jeans?.color?.getHex(), shoe: m.shoe?.color?.getHex() });
    for (const t of this._skinTex || []) t.dispose(); this._skinTex = [];
    if (!o.shirt) { m.shirt.map = K0.shirt; if (m.sleeve) m.sleeve.map = K0.sleeve; } else { const a = shirtTexture(o.shirt, true), b = shirtTexture(o.shirt, false); this._skinTex = [a, b]; m.shirt.map = a; if (m.sleeve) m.sleeve.map = b; }
    m.jeans?.color?.set(o.jeans ?? K0.jeans ?? '#ffffff'); m.shoe?.color?.set(o.shoe ?? K0.shoe ?? '#ffffff');
  }

  serialize() { const D = this.data; return { loot: D.loot.slice(), decor: D.decor.slice(), outfits: D.outfits.slice(), wear: D.wear, tattoos: D.tattoos.slice() }; }
  deserialize(o = {}) {
    const arr = (a) => (Array.isArray(a) ? a.filter((q) => typeof q === 'string') : []);
    this.data = { loot: arr(o?.loot), decor: arr(o?.decor), outfits: arr(o?.outfits), wear: typeof o?.wear === 'string' ? o.wear : 'flores', tattoos: arr(o?.tattoos) };
    try { this.wear(this.data.wear); } catch (e) { console.warn('[interiors wear]', e); }
  }
}
// who is who: name -> archetype and pose of npcs.js
const JOBS = [[/barista|paco|barman|cantinera/i, 'bartender', 'bartend'], [/doctor/i, 'doctor'], [/farmac/i, 'doctor', 'counter'], [/enfermer/i, 'nurse'], [/pizzero|taquero|panadera/i, 'cook', 'counter'], [/recepci|mostrador|informaci|facturaci|admisi/i, 'receptionist', 'reception'],
  [/cajera|gestor|agente tortuga|benito/i, 'clerk', 'counter'], [/dependiente|heladera|encargad|taquillera/i, 'shopkeeper', 'counter'], [/aprendiz/i, 'mechanic'], [/seguridad|guardia|vigilante/i, 'guard', 'guard']];
const _m = new THREE.Matrix4(), _c1 = new THREE.Color(), _c2 = new THREE.Color();
const LAMP_K = 1, HEMI_K = 1;
const clockText = (h) => { const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
function shirtTexture([c, k, c2h], tee) {
  return canvasTexture(256, 128, (x, w, h) => {
    const A = artist(x, w, h, makeRng(31)); A.bg(c, shadeHex(c, 0.82));
    if (k === 'palm') for (let i = 0; i < 16; i++) A.palm(A.r() * w, 20 + A.r() * h, 34, c2h); else if (k === 'dots') for (let i = 0; i < 60; i++) A.disc((i % 12) * 22 + ((i / 12 | 0) & 1) * 11, (i / 12 | 0) * 26 + 12, 4.5, c2h); else if (k === 'hstripes') for (let y = 6; y < h; y += 18) A.box(0, y, w, 8, c2h); else if (k === 'lines') for (let i = 0; i < w; i += 9) A.box(i, 0, 1.6, h, c2h);
    x.globalAlpha = 0.07; for (let y = 0; y < h; y += 2) A.box(0, y, w, 1, '#000'); x.globalAlpha = 1;
    if (tee) { const t = Math.round(w * 0.058); A.box(0, 0, t, h, '#efece4').box(w - t, 0, t, h, '#efece4').box(t, 0, 2, h, shadeHex(c, 0.6)).box(w - t - 2, 0, 2, h, shadeHex(c, 0.6)); for (let y = 15; y < h; y += 26) A.disc(w - t - 5, y, 1.7, '#efe6cf'); }
  });
}

// shop theme -> room tone of audio.js
const TONES = { fashion: 'shop_clothes', shoes: 'shop_clothes', surf: 'shop_clothes', laundry: 'shop_laundry', tattoo: 'shop_tattoo', bar: 'shop_bar', cocktail: 'shop_bar', music: 'shop_music', electro: 'shop_electronics', pharmacy: 'shop_pharmacy', market: 'shop_food', fruteria: 'shop_food', panaderia: 'shop_food', cafe: 'shop_food', pizza: 'shop_food', pollo: 'shop_food', tacos: 'shop_food', helados: 'shop_food', kiosk: 'shop_food' };
// closes a Kit into the record that _open expects
Kit.prototype.finish = function (o = {}) {
  const R = this.R; if (o.dress !== 0) this.dress(o.dress || {}); const info = { cols: this.cols, uses: this.uses, people: this.people, lamps: this.lamps, plan: this.plan, ticks: this.ticks, arrive: this.arrive, hasLift: this.hasLift, hasScreen: this.hasScreen };
  let group = this.mesh(); const dz = -(R.z0 || 0);
  if (dz) { // rooms drawn with a landing in front (negative z): move everything so that the front wall is z = 0
    const g = new THREE.Group(); group.position.z = dz; g.add(group); group = g; const mv = (q) => { if (q) q[1] += dz; };
    for (const c of info.cols) { c.z0 += dz; c.z1 += dz; } for (const u of [...info.uses, ...info.lamps]) u.z += dz; for (const p of info.people) { p.z += dz; p.route?.forEach(mv); } for (const p of info.plan) { p[2] += dz; p[3] += dz; } mv(info.arrive); for (const k in o.spots || {}) mv(o.spots[k]);
  }
  return { group, size: [R.x1 - R.x0, R.d + dz, R.h], x0: R.x0, colliders: info.cols, uses: info.uses, people: info.people, lamps: info.lamps, plan: info.plan, ticks: info.ticks, arrive: info.arrive, hasLift: info.hasLift, hasScreen: info.hasScreen, light: o.light, day: o.day, spots: o.spots || {}, tone: o.tone || (o.theme ? TONES[o.theme] || 'shop' : undefined), film: o.tv === 'film',
    dispose() { group.traverse((m) => { m.geometry?.dispose?.(); }); } };
};
const STREETS = [[/art d|playa/i, 'street'], [/financiero/i, 'street2'], [/hibisco|altamira|parque/i, 'street3'], [/industrial|salinas|carga|aeropuerto/i, 'street4']];
const streetOf = (ctx) => { const d = ctx.door, n = ctx.G?.world?.districtName?.(d.x, d.z) || '', k = Math.abs(Math.round(d.x * 3 + d.z * 7)); return STREETS.find((q) => q[0].test(n))?.[1] || ['street', 'street2', 'street4'][k % 3]; };
const kit = (fn) => (ctx) => { const K = new Kit(ctx.rng); K.streetV = streetOf(ctx); const r = fn(K, ctx); if (r) { ctx.I.telly.film = !!r.film; if (r.film) U.uScrOn.value = 1; } return r; };
const house = (K, ctx) => (K.rng.chance(0.5) ? houseA : houseB)(K, ctx);
const flat = (K, ctx) => (ctx.floor != null ? flatHome : ctx.door.floors?.length || ctx.door.kind === 'flat' ? flatLobby : house)(K, ctx);
const shopKind = kit((K, ctx) => shop(K, ctx));
const BUILDERS = {
  house: kit(house), flat: kit(flat), piso: kit((K, ctx) => (ctx.floor == null ? motelRoom : flatHome)(K, ctx)), villa: kit(villa), hotel: kit(hotel), office: kit(office), warehouse: kit(warehouse), safehouse: kit(safehouse), gunshop: kit(gunshop), police: kit(police), hospital: kit(hospital), cinema: kit(cinema),
  motel: kit(motel), workshop: kit(workshop), bank: kit(bank), terminal: kit(terminal), tower: kit(tower), aeroclub: kit(aeroclub), store: kit(storeRoom), local: kit(emptyUnit), shop: shopKind,
  ...Object.fromEntries(['food', 'clothes', 'laundry', 'tattoo', 'bar', 'music', 'electronics', 'pharmacy', 'cafe', 'books', 'salon', 'flowers', 'hardware', 'arcade', 'optics', 'bank', 'office'].map((k) => ['shop_' + k, shopKind])),
};

