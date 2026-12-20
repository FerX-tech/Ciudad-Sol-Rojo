# Tráiler de SOL ROJO

Herramientas con las que se hizo el tráiler (`media/trailer.mp4`). Todos los planos se graban dentro del motor del juego, fotograma a fotograma, con un reloj virtual.

- `shots.json` / `STORYBOARD.md`: guion de planos, rótulos y tiempos (100 BPM, 91,2 s).
- `rig.js`, `shot_scripts.js`, `capture.mjs`: cámara, actores y captura con Playwright.
- `audio/make_music.mjs`: banda sonora original sintetizada y efectos.
- `titles/`: rótulos animados (HTML) y su render con canal alfa.
- `edit.mjs`, `grade/`: montaje con ffmpeg, corrección de color, transiciones y franjas.
- `tools/`: comprobaciones de ritmo y de fotogramas defectuosos.

Las carpetas generadas (`frames/`, `titles/frames/`, `out/` y los WAV) no se suben. Las fuentes Anton y Barlow tienen licencia SIL Open Font License.
