// Graphics levels and what each part of the game may spend (G.q). Four levels, each built on one of the two families of shaders
// ('low' | 'high', which modules read as settings.quality), plus fine settings that win over the level when they are not 'auto'.
//   S.gfx: 'low' | 'medium' | 'high' | 'max' · S.res, S.shadows, S.view, S.traffic, S.crowd, S.shops, S.effects, S.fpsCap
// G.q is read live; `reload` lists what only changes when the page loads again.
export const LEVELS = {
  low: { base: 'low', pr: 0.85, prMin: 0.45, shadows: 0, view: 0.8, traffic: 0.7, crowd: 0.65, shops: 3, effects: false, msaa: 0, near: 4, aniso: 2, label: 'Baja' },
  medium: { base: 'high', pr: 1, prMin: 0.6, shadows: 1024, view: 0.75, traffic: 0.8, crowd: 0.75, shops: 5, effects: false, msaa: 0, near: 6, aniso: 4, label: 'Media' },
  high: { base: 'high', pr: 1.5, prMin: 0.75, shadows: 2048, view: 1, traffic: 1, crowd: 1, shops: 9, effects: true, msaa: 4, near: 9, aniso: 8, label: 'Alta' },
  max: { base: 'high', pr: 2, prMin: 1, shadows: 4096, view: 1.25, traffic: 1.25, crowd: 1.35, shops: 12, effects: true, msaa: 8, near: 14, aniso: 16, label: 'Máxima' },
};
export const RELOAD = ['gfx', 'shadows', 'effects', 'shops'];
const pick = (v, map, d) => (v === undefined || v === 'auto' ? d : map[v] ?? d);

/** What this machine should start with when the player has never chosen. */
export function guess(gl) {
  let gpu = ''; try { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { /* hidden by the browser */ }
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4, mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return navigator.webdriver ? 'high' : 'low';
  if (/Intel.*(GMA|HD Graphics( [2-5]\d{2,3})?\b)|Mali-[4T]|Adreno.* [1-5]\d\d|GeForce (GT )?[2-6]\d\d[M ]|Radeon HD/i.test(gpu) || mem <= 2 || cores <= 2) return 'low';
  if (/Intel|Iris|UHD|Mali|Adreno|PowerVR|Vega [3-8]\b/i.test(gpu) || mobile || mem <= 4) return 'medium';
  return 'high';
}
export function setup(G) {
  const S = G.settings; if (!LEVELS[S.gfx]) S.gfx = S.quality === 'low' ? 'low' : S.quality === 'high' && S._seen ? 'high' : guess(G.renderer.getContext());
  S._seen = 1; if (G.safeMode) S.gfx = 'low'; G.booted = { ...S }; const L = LEVELS[S.gfx]; S.quality = L.base; G.level = S.gfx;
  G.q = {
    get L() { return L; },
    get shadows() { return pick(S.shadows, { off: 0, low: 1024, high: 2048, max: 4096 }, L.shadows); }, get view() { return pick(S.view, { short: 0.5, medium: 0.8, long: 1.25 }, L.view); },
    get traffic() { return pick(S.traffic, { few: 0.35, normal: 0.85, many: 1.35 }, L.traffic); }, get crowd() { return pick(S.crowd, { few: 0.3, normal: 0.85, many: 1.4 }, L.crowd); },
    get shops() { return pick(S.shops, { none: 0, few: 4, many: 12 }, L.shops); }, get effects() { return pick(S.effects, { on: true, off: false }, L.effects); },
    get pr() { return Math.max(0.35, Math.min(2, Math.min(devicePixelRatio || 1, L.pr) * (S.res ?? 1))); }, get prMin() { return Math.min(this.pr, L.prMin * Math.min(1, S.res ?? 1)); }, msaa: L.msaa, near: L.near, aniso: L.aniso, get fps() { return S.fpsCap | 0; },
  };
}
/** Everything at its lowest, for machines of ten or more years ago. */
export const OLD_PC = { gfx: 'low', res: 0.6, shadows: 'off', view: 'short', traffic: 'few', crowd: 'few', shops: 'none', effects: 'off', fpsCap: 30, dynRes: true };
export const needsReload = (G) => RELOAD.some((k) => (G.settings[k] ?? 'auto') !== (G.booted[k] ?? 'auto'));
