# SOL ROJO — Puerto Palmera

Juego original de mundo abierto en 3D (crimen y conducción) que funciona en el navegador. Es un proyecto propio inspirado en el género de los sandbox en tercera persona: la ciudad, los personajes, las marcas, la historia y la música son originales.

Juegas como **Nico Varela**, un conductor de fugas que vuelve a Puerto Palmera: una ciudad costera con playa, puerto, rascacielos, barrio art déco con neones y un ciclo de día y noche.

## Tráiler

[![Tráiler de SOL ROJO: Puerto Palmera](media/trailer-poster.jpg)](https://ferx-tech.github.io/Ciudad-Sol-Rojo/media/trailer.mp4)

**[▶ Ver el tráiler (91 s, 1080p)](https://ferx-tech.github.io/Ciudad-Sol-Rojo/media/trailer.mp4)**: todo lo que se ve son imágenes reales del juego, con música original. Cómo se hizo: [`trailer/`](trailer/STORYBOARD.md).

## Qué incluye
- Ciudad generada por procedimientos: carreteras, semáforos, distritos, playa, océano animado y cielo con atardeceres.
- Personaje animado: andar, correr, saltar, puñetazos, apuntar y disparar.
- 13 modelos de vehículo con física arcade, derrapes, daños, explosiones y tráfico con IA.
- Peatones que reaccionan, banda rival (Los Tiburones) y policía con nivel de búsqueda de 0 a 5 estrellas.
- 7 misiones de historia, conchas doradas coleccionables, saltos, carrera, repartos, armería, taller de pintura y punto de guardado.
- Radar, mapa completo, menú de pausa y ajustes.
- Todo el sonido se sintetiza con WebAudio, incluidas 3 emisoras de radio originales (Neón FM, Calle 305 y Brisa Lo-Fi).

## Cómo jugar
No necesita compilación. Sirve la carpeta con cualquier servidor estático y abre `index.html`:

```bash
npx serve .
```

Three.js 0.160 se carga desde jsDelivr mediante un import map.

## Instalar como app
El juego es una aplicación web instalable (PWA). Ábrelo desde un servidor https, por ejemplo GitHub Pages:
- **Ordenador (Chrome o Edge):** pulsa el botón **Instalar juego** de la pantalla de título, o el icono de instalar de la barra de direcciones.
- **Android (Chrome):** menú ⋮ → **Instalar aplicación** (o **Añadir a pantalla de inicio**).
- **iPhone / iPad (Safari):** botón Compartir → **Añadir a pantalla de inicio**.

Tras la primera carga, el juego también funciona sin conexión, porque el service worker (`sw.js`) guarda en caché sus archivos y three.js. Si cambias la lista de archivos, sube `CACHE_VERSION` en `sw.js`.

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
- `manifest.webmanifest`, `sw.js`, `icons/` — instalación como app y modo sin conexión
- `js/main.js` — arranque, bucle de juego y guardado
- `js/world.js`, `camera.js`, `player.js`, `vehicles.js`, `npcs.js`, `police.js`, `combat.js`, `missions.js`, `hud.js`, `audio.js` — sistemas del juego
- `DESIGN.md` — contrato de diseño entre módulos
- `test/smoke.mjs` — prueba automática con Playwright (`npm i three@0.160.0` y luego `node test/smoke.mjs --scenario all --steps 6`)
