# SOL ROJO — Puerto Palmera

Juego original de mundo abierto en 3D (crimen y conducción) que funciona en el navegador. Es un proyecto propio inspirado en el género de los sandbox en tercera persona: la ciudad, los personajes, las marcas, la historia y la música son originales.

Juegas como **Daniel Vargas**, que vuelve a casa siete años después porque su padre ha muerto, y encuentra una fotografía que nadie quiere explicar. *Hay verdades que destruyen vidas. Y mentiras que las destruyen todavía más.* Puerto Palmera es una ciudad costera con playa, puerto, rascacielos, barrio art déco con neones y un ciclo de día y noche.

## Qué incluye
- Ciudad generada por procedimientos: carreteras, semáforos, distritos, playa, océano animado y cielo con atardeceres.
- Personaje animado: andar, correr, saltar, puñetazos, apuntar y disparar.
- Más de 20 modelos de vehículo con capó y motor, física arcade o simulada, remolques, daños, derrapes, vueltas de campana y tráfico con IA.
- Peatones que reaccionan, banda rival (Los Cromados) y policía con nivel de búsqueda de 0 a 5 estrellas.
- **La Comarca**: campo alrededor de la ciudad con la Autovía del Sol (más de 3 km, tres carriles por sentido, siete salidas, límites por tramos y dos sin límite, túnel, viaducto, peaje y área de servicio), los pueblos de **Peñaluz** y **Trigalejo**, masía, molinos y pista de pruebas con cronómetro.
- Una campaña de 30 misiones en cinco actos, con decisiones y tres finales, más actividades secundarias: carreras, regata, vuelo, fotografía, historias de vecinos y encuentros en la calle.
- Una isla con colinas y faro, conchas doradas coleccionables, saltos, carrera, repartos, armería, taller de pintura y punto de guardado.
- Radar, mapa completo, menú de pausa y ajustes.
- Todo el sonido se sintetiza con WebAudio, incluidas 3 emisoras de radio originales (Neón FM, Calle 305 y Brisa Lo-Fi).

## Cómo jugar
No necesita compilación. Sirve la carpeta con cualquier servidor estático y abre `index.html`:

```bash
npx serve .
```

Three.js 0.160 se carga desde jsDelivr mediante un import map.

### Multijugador

En el menú del título o en la pausa, **Multijugador**. Uno crea la sala y pasa el código (o el enlace) a los demás; caben seis.

- Os veis andar, conducir, volar, navegar y disparar. **F** junto al coche de un amigo para subir con él y **B** para las frases.
- Hora y tiempo son los del anfitrión, que también decide si podéis haceros daño.
- Si estáis cerca, compartís el mismo tráfico. Policía, misiones, dinero y partida guardada son de cada uno.
- Si se va quien creó la sala, otro jugador la mantiene con el mismo código.
- No hay servidor propio: los navegadores se conectan entre sí (WebRTC). El servicio público de [PeerJS](https://peerjs.com) solo los presenta con el código. Los jugadores de una sala pueden llegar a ver la dirección IP de los demás: juega con gente que conozcas.
- No hay chat de texto, solo frases ya escritas.

### Controles
| Acción | Teclado / ratón |
|---|---|
| Moverse | WASD |
| Correr | Shift |
| Saltar / freno de mano | Espacio |
| Entrar o salir del coche | F |
| Apuntar / disparar | Botón derecho / botón izquierdo |
| Cambiar de arma | Rueda, Q/E o 1–6 |
| Radio | R |
| Claxon | H |
| Mapa | M |
| Pausa | Esc / P |

También funciona con mando y con controles táctiles.

## Estructura
- `index.html` — página, import map y pantalla de carga
- `js/main.js` — arranque, bucle de juego y guardado
- `js/world.js`, `camera.js`, `player.js`, `vehicles.js`, `npcs.js`, `police.js`, `combat.js`, `missions.js`, `hud.js`, `audio.js` — sistemas del juego
- `js/campo.js`, `ruta.js`, `story5.js` — La Comarca, la vida en carretera y sus misiones
- `js/trama.js`, `campaign.js`, `vecinos.js`, `intro.js` — la campaña, las actividades y la apertura
- `js/net.js` — multijugador
- `DESIGN*.md` — contratos de diseño entre módulos
- `test/smoke.mjs` — prueba automática con Playwright (`npm i three@0.160.0` y luego `node test/smoke.mjs --scenario all --steps 6`)
