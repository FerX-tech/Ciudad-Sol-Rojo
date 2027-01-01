// SOL ROJO: what the "Versión" page of the settings shows: the news and nothing else (the owner of the game wants it so).
//   changes entries: icon (a key of ICONS, 24 x 24, one path), title, text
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
  num: '5.0', name: 'La historia de Daniel',
  changes: [
    ['historia', 'La campaña de Daniel Vargas', 'Treinta misiones en cinco actos, con decisiones que se recuerdan y tres finales. Y una fotografía que solo aparece después.'],
    ['gente', 'Daniel y su gente', 'Protagonista nuevo de pies a cabeza, y Elena, Álex, Lucía, Roberto, Marcos y Javier con cara, ropa y gestos propios.'],
    ['luz', 'Otra luz', 'La vista se adapta al pasar de sol a sombra, las escenas enfocan como en el cine, y las fachadas y los muros tienen desgaste y textura.'],
    ['marcha', 'Multijugador: el mismo tráfico', 'Si estáis cerca, los coches que ves son los que ven tus amigos. Podéis chocar con ellos, dañarlos y robarlos, y los semáforos van a la vez.'],
    ['gente', 'Multijugador: una sala que aguanta', 'Si se va quien la creó, la sala sigue con el mismo código. Movimiento más suave, calidad de la conexión a la vista, aspecto a elegir, salud sobre el nombre y destino compartido en el mapa.'],
    ['isla', 'Vida en la ciudad', 'Carrera por el Centro, regata en el muelle, fotografía en el Mirador del Zorro, tardes con la familia en Peñaluz, vecinos de Las Salinas y encuentros por la calle.'],
  ],
};
