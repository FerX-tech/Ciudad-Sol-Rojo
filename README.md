# SOL ROJO — Puerto Palmera

Juego original de mundo abierto en 3D (crimen y conducción) que funciona en el navegador. Es un proyecto propio inspirado en el género de los sandbox en tercera persona: la ciudad, los personajes, las marcas, la historia y la música son originales.

Juegas como **Telmo Varela**, un conductor de fugas que vuelve a Puerto Palmera tras veinte meses en un barco congelador: una ciudad costera con playa, puerto, rascacielos, barrio art déco con neones y un ciclo de día y noche.

## Tráiler

[![Tráiler de SOL ROJO: Puerto Palmera](media/trailer-poster.jpg)](https://ferx-tech.github.io/Ciudad-Sol-Rojo/media/trailer.mp4)

**[▶ Ver el tráiler (91 s, 1080p)](https://ferx-tech.github.io/Ciudad-Sol-Rojo/media/trailer.mp4)**: todo lo que se ve son imágenes reales del juego, con música original. Cómo se hizo: [`trailer/`](trailer/STORYBOARD.md). Es de la versión 1: el protagonista ha cambiado de nombre y de ropa desde entonces.

## Qué incluye (versión 3.0)
- **Locales de verdad:** los escaparates cercanos ya no son dibujos. Detrás del cristal está la tienda en 3D, y se entra andando, sin pulsar nada. Se abren unas 8.000 puertas, incluidos los locales vacíos.
- **Físicas:** agarre distinto en seco, mojado, hierba y arena, reparto de peso al frenar y acelerar, suspensión por rueda, pinchazos, abolladuras y piezas que se sueltan. Los objetos de la calle se empujan, se cogen, se lanzan y se cargan en la camioneta.
- **Simulación:** hambre, sueño, gasolina, calendario con alquiler, móvil, taxis, mudanzas y negocios propios en los locales que compres.
- **Historia:** un comienzo jugable, 22 misiones en tres actos con decisiones que se recuerdan, 8 encargos y un diario.
- **Vehículos por tierra, mar y aire:** 12 tipos de coche y moto con cabina completa, entre ellos la camioneta Dromedario 4x4 y el descapotable Levante Spider; aviones, helicópteros, paracaídas, lancha, moto de agua y pesquero.
- **La ciudad:** centro, barrio art déco, playa, puerto, Las Salinas y el Aeropuerto Punta Garza, con día, noche y lluvia, y el club La Medusa Eléctrica.
- Peatones que reaccionan, una banda rival (Los Tiburones) y policía con nivel de búsqueda de 0 a 5.
- Mando, controles táctiles y ajustes de calidad. Todo el sonido se sintetiza con WebAudio.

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
| Moverse / conducir | WASD |
| Correr | Shift |
| Saltar / freno de mano | Espacio |
| Entrar o salir de un vehículo, subir a un barco | F |
| Usar ascensores y objetos, hablar, coger cosas (clic para lanzarlas), repostar | G |
| Abrir puertas | Andar hacia ellas (o G) |
| Móvil: diario, coche, trabajos, negocios, llamadas | N |
| Cambiar de cámara (incluye la vista interior) | C |
| Apuntar / disparar | Botón derecho / botón izquierdo |
| Cambiar de arma | Rueda, Q/E o 1–6 |
| Radio / claxon | R / H |
| Mapa / pausa | M / Esc o P |

**Volar:** Espacio da potencia o sube, Shift o Z la quita o baja, W/S inclinan el morro, A/D inclinan a los lados y Q/E giran. En el aire, F salta y Espacio abre el paracaídas.

**Navegar:** se conduce como un coche; Espacio cierra el giro. Hay barcos en el Embarcadero del Sol y frente a la playa.

También funciona con mando y con controles táctiles.

## Estructura
- `index.html` — página, import map y pantalla de carga
- `manifest.webmanifest`, `sw.js`, `icons/` — instalación como app y modo sin conexión
- `js/main.js` — arranque, bucle de juego y guardado
- `js/world.js`, `camera.js`, `player.js`, `vehicles.js`, `npcs.js`, `police.js`, `combat.js`, `missions.js`, `hud.js`, `audio.js` — sistemas del juego
- `js/aircraft.js`, `boats.js`, `carmodels.js`, `interiors.js`, `club.js`, `story2.js`, `intro.js`, `gfx.js`, `layout.js` — novedades de la versión 2
- `js/physics.js`, `shopfronts.js`, `vida.js`, `story3.js` — novedades de la versión 3
- `DESIGN.md`, `DESIGN-V2.md` — contrato de diseño entre módulos
- `test/smoke.mjs` — prueba automática con Playwright (`npm i three@0.160.0` y luego `node test/smoke.mjs --scenario all --steps 6`)
