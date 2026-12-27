// SOL ROJO: what the "Versión" page of the settings shows. Data only. Owner: package TABLERO.
//   changes: [icon, title, text] · icon is a key of ICONS (24 x 24, one path) · figures: [number, what] · tech: [name, what for]
export const ICONS = {
  motor: 'M4 10h2V8h3V6H7V4h8v2h-2v2h3l2 2h1V8.5h2.5V18H19v-1.5h-1L16 19H9l-2.5-2.5H4V19H1.5V9H4zM9 11v4h2v-4zm4 0v4h2v-4z',
  taller: 'M14.5 3a5.5 5.5 0 0 1 2.2.5l-2.9 2.9.4 2.9 2.9.4 2.9-2.9a5.5 5.5 0 0 1-7.3 6.5l-7 7a2.1 2.1 0 0 1-3-3l7-7A5.5 5.5 0 0 1 14.5 3',
  marcha: 'M4 3h3v8h3.5V3h3v8H17V3h3v11h-6.5v7h-3v-7H4z',
  isla: 'M13 9c3-3 6-2 7.5.5-2.5-.6-4 0-5.5 1.5 2 .5 3 2 2.8 4-1.3-1.8-2.8-2.6-4.3-2.5L13 17c3.5 0 6.5 1 8.5 3h-19c1.8-2 4.5-3 8-3l1-4.8c-1.6-.6-3.3 0-4.9 1.6 0-2 1.2-3.4 3-3.7C8 8.7 6.3 8.5 4 9.5 5.5 6.8 9 6 11.5 8.5c0-2.5 1.5-4 4-4-1.5 1-2.3 2.5-2.5 4.5z',
  historia: 'M4 3h7a2 2 0 0 1 1 .3A2 2 0 0 1 13 3h7v16h-7l-1 1.5-1-1.5H4zm2 2.5v11h5v-11zm7 0v11h5v-11zM7 8h3v1.5H7zm0 3h3v1.5H7zm7-3h3v1.5h-3zm0 3h3v1.5h-3z',
  caravana: 'M2 6a2 2 0 0 1 2-2h14l4 7v6h-2.3a2.7 2.7 0 0 1-5.4 0H9.7a2.7 2.7 0 0 1-5.4 0H2zm3 1.5V11h4V7.5zm6 0V11h4V7.5zm6 0V11h2.6l-2-3.5zM7 15.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3m10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3',
  cuadro: 'M2 17V13C9 12.5 16 10 22 4v13zM2 19h20v2H2z',
  gente: 'M9 4a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7m7.5 1.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6M2 20c0-5 3-7.5 7-7.5s7 2.5 7 7.5zm15.5 0c0-3-.9-5-2.2-6.5 4-.7 6.7 1.8 6.7 6.5z',
  luz: 'M11 1.5h2v4h-2zm0 17h2v4h-2zM1.5 11h4v2h-4zm17 0h4v2h-4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10M4 5.4 5.4 4l2.8 2.8-1.4 1.4zM15.8 17.2l1.4-1.4L20 18.6 18.6 20z',
};
export const VERSION = {
  num: '4.0', name: 'Línea Roja', date: '27 de diciembre de 2026',
  about: 'Un mecánico vuelve a casa con un pistón que no debería existir. Esta versión va de motores: se oyen, se abren, se mejoran y se rompen.',
  changes: [
    ['historia', 'Una historia nueva', 'Treinta y un encargos en tres actos y un epílogo, con reparto nuevo, un taller quemado y una culpa que cambia de dueño.'],
    ['motor', 'Capós que se abren', 'Debajo hay un motor de verdad: bloque, correa, colectores, bujías. Gira, tiembla y humea cuando lo tratas mal.'],
    ['taller', 'Talleres que mejoran', 'Admisión, escape, turbo, centralita, frenos o un motor entero con más cilindros. Los CV se miden en el banco.'],
    ['marcha', 'Autovía del Sol y La Comarca', 'Más de tres kilómetros de autovía rodean la ciudad: túnel, viaducto sobre el embalse, peaje, área de servicio, una masía, molinos y una pista de pruebas con cronómetro.'],
    ['marcha', 'Tres carriles y siete salidas', 'La Autovía del Sol, más ancha, con siete salidas numeradas y límites por tramos. En dos de ellos no hay límite: se aconsejan 130, y cada cual verá.'],
    ['isla', 'Peñaluz y Trigalejo', 'Dos pueblos en las afueras: uno de cal y pizarra en la ladera, otro de teja entre viñas, con molino, mercado y horno. Se puede entrar en sus casas.'],
    ['gente', 'Conductores con carné', 'Guardan la distancia, adelantan por la izquierda, vuelven a su carril y frenan con tiempo antes de una curva o de su salida.'],
    ['motor', 'Física de carretera', 'Rebufo detrás de otro coche, viento lateral en el viaducto, cargas que se sueltan si conduces a tirones. El capó, desde dentro: primero se abre el coche.'],
    ['motor', 'Balas y surtidores', 'Los motores se rompen a tiros y arden. En las gasolineras se reposta de verdad, con manguera, litros y factura.'],
    ['isla', 'Señales en todo el mapa', 'Stop, límites, curvas, direcciones y nombres de calle, de la autopista al faro. Y un Puente de las Sirenas rehecho de punta a punta.'],
    ['cuadro', 'Dos coches nuevos', 'Nómada Familiar, una ranchera con madera y baca, y Lince Rally, un cupé con tracción total y muchas ganas de barro.'],
    ['marcha', 'Conducción más seria', 'Curvas de par, cambio manual, ABS, pesos, temperatura y consumo. Y un modo sencillo para quien solo quiere pasear.'],
    ['isla', 'Isla Candela', 'La isla, rehecha entera: colinas, calas, un pueblo blanco, un camping y un faro con inquilino.'],
    ['caravana', 'Casas con ruedas', 'Dos autocaravanas y una caravana que se engancha y culea si corres. Avisado quedas.'],
    ['cuadro', 'Cuadro y menús nuevos', 'Banda de revoluciones con forma de casco, depósito de cristal con la gasolina en movimiento y teclas a tu gusto.'],
    ['gente', 'Otra cara', 'Personajes, gestos y ropa rehechos, también los de quien solo pasa por la calle.'],
    ['luz', 'Mejor vista', 'Materiales, agua, cielo y noche nuevos en los cuatro niveles de calidad. Sombras de contacto, niebla de la mañana y la carretera borrosa al correr. Los ordenadores viejos siguen invitados.'],
  ],
  figures: [['50.000', 'líneas de código, como poco'], ['31', 'encargos de la historia'], ['0', 'imágenes, modelos y sonidos descargados'], ['1', 'piloto con un ojo bueno']],
  tech: [['three.js 0.160', 'dibujo en 3D'], ['WebGL 2 y GLSL', 'luz, agua y materiales'], ['Web Audio', 'motores, radio y ciudad, en directo'], ['JavaScript, módulos ES', 'todo lo demás, sin motor de terceros'], ['Service Worker', 'se instala y funciona sin conexión']],
  credits: [['Idea y dirección', 'Quien lo pidió, versión a versión'], ['Diseño, código, historia, música y dibujo', 'Hecho con Claude'], ['Ciudad, motores y personas', 'Inventados. Cualquier parecido es puntería']],
};
