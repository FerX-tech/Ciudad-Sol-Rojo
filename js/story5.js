// SOL ROJO, Puerto Palmera. The line of the test track (Pista de Pruebas Aldana): points every few metres, clockwise, and the finish.
import { ways } from './campo.js';

const hyp = Math.hypot;

export function trackLine(W) {
  const P = W.places.pistaMeta; if (!P) return null; const w = ways().find((q) => q.k === 'oval' && q.pts.length > 40); let k = 0, bd = 1e9; w.pts.forEach((p, i) => { const d = hyp(p[0] - P.x, p[1] - P.z); if (d < bd) { bd = d; k = i; } });
  const n = w.pts.length - 1, L = []; for (let i = 0; i <= 12; i++) { const p = w.pts[(k + Math.round(i / 12 * n)) % n]; L.push({ x: p[0], z: p[1], y: p[2] }); } const h = Math.atan2(L[1].x - L[0].x, L[1].z - L[0].z); return { gates: L, start: { ...L[0], heading: h } };
}
