import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GardenAudio } from './garden-audio.js';

/* ---------- helpers ---------- */
const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32(11), R = (a = 0, b = 1) => a + (b - a) * rnd();
const col = h => new THREE.Color(h);
const Q = innerWidth < 720 ? 0.6 : 1;                        // floating-particle density on mobile
const GS = innerWidth < 720 ? 0.075 : 0.06;                  // glyph size in world units
const DENS = 1 / (GS * GS);                                  // glyphs per unit area (about one glyph footprint)
const mk = (q, pos) => { const f = p => p.applyQuaternion(q).add(pos); f.q = q; return f; };   // local -> world

/* ---------- point buffers ---------- */
const B = { pos: [], nor: [], col: [], glyph: [], size: [], phase: [], rand: [], center: [], sway: [], breath: [], flt: [] };
const ctx = { phase: 0, sway: 1, center: new V3() };
function emit(p, n, c, size = GS, breath = 0, flt = 0, sway = ctx.sway) {
  B.pos.push(p.x, p.y, p.z); B.nor.push(n.x, n.y, n.z); B.col.push(c.r, c.g, c.b);
  B.glyph.push(rnd() < .5 ? 0 : 1); B.size.push(size * R(.92, 1.08)); B.phase.push(ctx.phase); B.rand.push(rnd());
  B.center.push(ctx.center.x, ctx.center.y, ctx.center.z); B.sway.push(sway); B.breath.push(breath); B.flt.push(flt);
}
const WHITE = col(0xffffff), LEAF = [col(0x0b5a3a), col(0x2fcf7c)];

/* ---------- petal: a curved sheet of glyphs with a brighter rim ---------- */
function petal(M, o) {
  const { a, tilt, L, W, flare = 0, cup = .4, baseR = 0, baseY = 0, c0, c1, ao = 1 } = o;
  const n = Math.max(14, Math.round(L * W * 1.5 * DENS));
  const rh = new V3(Math.cos(a), 0, Math.sin(a)), th = new V3(-Math.sin(a), 0, Math.cos(a));
  const cT = Math.cos(tilt), sT = Math.sin(tilt);
  const dir = UP.clone().multiplyScalar(cT).addScaledVector(rh, sT);
  const nrm0 = rh.clone().multiplyScalar(cT).addScaledVector(UP, -sT);          // convex side
  const ph = R(0, 6.28) + 1;
  for (let i = 0; i < n; i++) {
    let u = R(-1, 1), v = Math.pow(rnd(), .85); const edge = rnd() < .22;
    if (edge) { if (rnd() < .3) { u = R(-1, 1); v = 1; } else { u = rnd() < .5 ? -1 : 1; v = R(.04, 1); } }
    const f = flare * v ** 3 * L, w = W * Math.pow(Math.sin(Math.PI * (.1 + .8 * Math.pow(v, 1.15))), .6);
    const p = new V3(0, baseY, 0).addScaledVector(rh, baseR).addScaledVector(dir, v * L).addScaledVector(th, u * w)
      .addScaledVector(rh, -u * u * w * cup + f).addScaledVector(UP, -f * .5);
    const nr = nrm0.clone().addScaledVector(th, u * cup * .6).normalize().applyQuaternion(M.q);
    const c = c0.clone().lerp(c1, v ** .9).multiplyScalar(ao * (.68 + .32 * v));
    if (edge) c.lerp(WHITE, .28).multiplyScalar(1.15);
    emit(M(p), nr, c, GS, ph);
  }
}
function sepals(M, s) {
  for (let j = 0; j < 5; j++) petal(M, { a: j * 1.2566, tilt: 2.45, L: s * .6, W: s * .12, cup: 0, baseR: s * .1, baseY: -s * .03, c0: LEAF[0], c1: LEAF[1] });
}
function rose(M, s, th, a0) {
  const N = 19, [d, l] = th.map(col);
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1), L = s * (.28 + .66 * t ** .9), base = d.clone().lerp(l, t * .75);
    petal(M, { a: a0 + k * 2.39996, tilt: .04 + t ** 1.15 * 1.0, L, W: L * (.62 + .3 * t), flare: .05 + t * t * .55,
      cup: .9 - .55 * t, baseR: s * .2 * t ** 1.2, baseY: s * .06 * (1 - t) - s * .02, ao: .5 + .5 * t ** .7,
      c0: base, c1: base.clone().lerp(WHITE, .22) });
  }
  sepals(M, s);
}
function filler(M, s) {
  for (let i = 0; i < 70; i++) {
    const nr = new V3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize();
    emit(M(nr.clone().multiplyScalar(s * R(.5, 1))), nr, col(0xcdb4ff).lerp(WHITE, rnd() * .6).multiplyScalar(.8), GS * .8, ctx.phase);
  }
}

/* ---------- leaf: serrated blade with midrib, folded and drooping ---------- */
function leaf(base, dir, L, W, sway = .5) {
  const f = dir.clone().normalize(), s = new V3().crossVectors(f, UP).normalize(), nrm = new V3().crossVectors(s, f).normalize();
  ctx.phase = R(0, 6.28); ctx.center.copy(base);
  const n = Math.round(L * W * 1.5 * DENS);
  for (let i = 0; i < n; i++) {
    let u = R(-1, 1), v = rnd(); if (rnd() < .18) { u = rnd() < .5 ? -1 : 1; v = rnd(); }
    const w = W * Math.pow(Math.sin(Math.PI * (.03 + .94 * v)), .75) * (1 + .08 * Math.sin(v * 38));
    const p = base.clone().addScaledVector(f, v * L).addScaledVector(s, u * w)
      .addScaledVector(nrm, Math.abs(u * w) * .45).addScaledVector(UP, -v * v * L * .25);
    const c = LEAF[0].clone().lerp(LEAF[1], .25 + .5 * v + rnd() * .15);
    if (Math.abs(u) < .06 || Math.abs(Math.abs(u) - .5) < .04) c.lerp(WHITE, .3);       // midrib + veins
    emit(p, nrm.clone().addScaledVector(s, -u * .5).normalize(), c, GS, 0, 0, sway);
  }
}
function stem(curve, len, weight) {
  for (let i = 0, n = Math.round(len * 70); i < n; i++) {
    const t = rnd(), r = new V3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize();
    emit(curve.getPoint(t).addScaledVector(r, .035), r, LEAF[0].clone().lerp(LEAF[1], .35 + rnd() * .4), GS * .9, 0, 0, weight(t));
  }
}

/* ---------- compose a hand-tied bouquet ---------- */
const TIE = new V3(0, -1.9, 0);
const T = { hot: [0x8f0a4c, 0xff3d97], pink: [0xb8286b, 0xff8fc2], blush: [0xc98fb8, 0xffe3f1],
            purple: [0x5b21b6, 0xb77cff], magenta: [0x9d0f6e, 0xff49c1] };
const roses = [{ p: [0, 1.9, 0], s: .78, th: T.hot }];
['pink', 'blush', 'purple', 'magenta'].forEach((k, i) => { const a = Math.PI / 4 + i * Math.PI / 2;
  roses.push({ p: [Math.cos(a) * 1.4, 1.2 + R(-.1, .1), Math.sin(a) * 1.4], s: .68 + R(-.04, .04), th: T[k] }); });
['magenta', 'pink', 'hot', 'blush'].forEach((k, i) => { const a = i * Math.PI / 2 + .1;
  roses.push({ p: [Math.cos(a) * 2.05, .35 + R(-.1, .1), Math.sin(a) * 2.05], s: .62 + R(-.04, .04), th: T[k] }); });
['purple', 'pink', 'hot'].forEach((k, i) => { const a = .35 + i * 2.09;
  roses.push({ p: [Math.cos(a) * 1.35, -.35, Math.sin(a) * 1.35], s: .48, th: T[k] }); });

roses.forEach((f, i) => {
  const pos = new V3(...f.p), dir = pos.clone().sub(TIE).normalize().add(new V3(R(-.1, .1), R(-.05, .05), R(-.1, .1))).normalize();
  const ang = i * 2.4, jb = TIE.clone().add(new V3(Math.cos(ang), 0, Math.sin(ang)).multiplyScalar(R(.03, .09)));
  const up = new THREE.CubicBezierCurve3(jb, jb.clone().add(new V3(0, 1.2, 0)), pos.clone().addScaledVector(dir, -1.4), pos);
  const low = new THREE.LineCurve3(new V3(jb.x * 2.2, -3.3, jb.z * 2.2), jb);
  ctx.phase = R(0, 6.28); ctx.center.copy(pos); ctx.sway = 1;
  stem(up, up.getLength(), t => t * t); stem(low, 1.4, () => 0);
  rose(mk(new THREE.Quaternion().setFromUnitVectors(UP, dir), pos), f.s, f.th, R(0, 6.28));
  if (i > 0 && f.p[1] < 1.5) { const bp = up.getPoint(.62), out = new V3(bp.x, 0, bp.z).normalize();
    leaf(bp, out.multiplyScalar(.9).add(new V3(0, .45, 0)), .95, .32, .8); }
});
for (let i = 0; i < 14; i++) {                                            // collar of leaves around the dome
  const a = i / 14 * 6.283 + R(-.15, .15), y = R(-1.4, -.5);
  leaf(new V3(Math.cos(a) * .14, y, Math.sin(a) * .14), new V3(Math.cos(a), R(.3, .65), Math.sin(a)), R(1.3, 1.8), R(.4, .5), .35);
}
for (let i = 0; i < 4; i++) {                                             // baby's-breath accents in the gaps
  const a = i * Math.PI / 2 + .85 + .1, pos = new V3(Math.cos(a) * 2.3, R(.7, 1.4), Math.sin(a) * 2.3), dir = pos.clone().sub(TIE).normalize();
  const c = new THREE.CubicBezierCurve3(TIE, TIE.clone().add(new V3(0, 1.2, 0)), pos.clone().addScaledVector(dir, -1.4), pos);
  ctx.phase = R(0, 6.28); ctx.center.copy(pos); ctx.sway = 1; stem(c, c.getLength() * .8, t => t * t);
  filler(mk(new THREE.Quaternion(), pos), .17);
}

// ribbon wrapped around the stems, with bow and tails
ctx.sway = 0; ctx.phase = 0; ctx.center.copy(TIE);
const RIB = [col(0xc2105f), col(0xff4fa3)];
for (let i = 0; i < 900; i++) {
  const a = R(0, 6.283), y = TIE.y + R(-.13, .13) + Math.sin(a * 2) * .03;
  emit(new V3(Math.cos(a) * .21, y, Math.sin(a) * .21), new V3(Math.cos(a), 0, Math.sin(a)), RIB[0].clone().lerp(RIB[1], rnd()), GS);
}
const ID = mk(new THREE.Quaternion(), new V3());
[[.75, 1.3, .75], [-.75, 1.3, .75], [1.35, 1.05, .55], [-1.35, 1.05, .55]].forEach(([da, tilt, L]) =>
  petal(ID, { a: Math.PI / 2 + da, tilt, L, W: .22, cup: .25, baseR: .2, baseY: TIE.y + .02, c0: RIB[0], c1: RIB[1] }));
[-.22, .22].forEach(da => petal(ID, { a: Math.PI / 2 + da, tilt: 2.7, L: 1, W: .13, cup: .2, baseR: .22, baseY: TIE.y, c0: RIB[0], c1: RIB[1] }));
for (let i = 0; i < 60; i++) { const n = new V3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize();
  emit(TIE.clone().add(new V3(0, 0, .23)).addScaledVector(n, .08), n, RIB[1], GS); }

// floating glyph particles (unchanged look)
for (let i = 0; i < 800 * Q; i++) {
  const p = new V3(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(R(3.2, 5.8)); p.y *= .9;
  emit(p, UP, [col(0xff4fa3), col(0xc9a2ff), WHITE, col(0xa855f7)][i % 4].clone().multiplyScalar(.9), R(.04, .07), 0, R(.4, 1.2), 0);
}

/* ---------- renderer, material, post ---------- */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a040b);
const camera = new THREE.PerspectiveCamera(40, 1, .1, 100);

const atlas = document.createElement('canvas'); atlas.width = 128; atlas.height = 64;
const ac = atlas.getContext('2d'); ac.fillStyle = '#fff'; ac.font = 'bold 54px "Courier New", monospace';
ac.textAlign = 'center'; ac.textBaseline = 'middle'; ac.shadowColor = '#fff'; ac.shadowBlur = 3;
ac.fillText('0', 32, 35); ac.fillText('1', 96, 35);
const tex = new THREE.CanvasTexture(atlas);

const geo = new THREE.BufferGeometry();
const attr = (name, arr, n) => geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(arr), n));
attr('position', B.pos, 3); attr('aNormal', B.nor, 3); attr('aColor', B.col, 3); attr('aGlyph', B.glyph, 1); attr('aSize', B.size, 1);
attr('aPhase', B.phase, 1); attr('aRand', B.rand, 1); attr('aCenter', B.center, 3); attr('aSway', B.sway, 1);
attr('aBreath', B.breath, 1); attr('aFlt', B.flt, 1);

// Opaque, depth-tested glyphs (no additive blending): front petals occlude back petals, so shapes stay readable.
const mat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uScale: { value: 800 }, uIntro: { value: 0 }, uTex: { value: tex } },
  vertexShader: `
    uniform float uTime, uScale, uIntro;
    attribute vec3 aColor, aCenter, aNormal;
    attribute float aGlyph, aSize, aPhase, aRand, aSway, aBreath, aFlt;
    varying vec3 vColor; varying float vGlyph;
    void main() {
      vec3 p = position; float fade = 1.0;
      if (aFlt > 0.0) {
        p.y = mod(p.y + 5.5 + uTime * aFlt * 0.35, 11.0) - 5.5;
        p.x += sin(uTime * 0.6 + aRand * 30.0) * 0.15;
        fade = 1.0 - smoothstep(3.5, 5.5, abs(p.y));
      } else {
        p += vec3(sin(uTime * 0.9 + aPhase), 0.0, cos(uTime * 0.7 + aPhase * 1.3)) * 0.045 * aSway;
        if (aBreath > 0.5) p += normalize(p - aCenter + 1e-4) * sin(uTime * 1.6 + aBreath) * 0.022;
      }
      float e = clamp(uIntro * 1.7 - aRand * 0.7, 0.0, 1.0); e = e * e * (3.0 - 2.0 * e);
      vec3 sc = vec3(sin(aRand * 91.7), cos(aRand * 57.3), sin(aRand * 33.1 + 1.0)) * 7.0;
      p = mix(sc + p * 0.3, p, e);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      // soft studio lighting per glyph (key light + rim), two-sided
      vec3 N = normalize(normalMatrix * aNormal), V = normalize(-mv.xyz);
      if (dot(N, V) < 0.0) N = -N;
      float diff = max(dot(N, normalize(vec3(-0.45, 0.65, 0.6))), 0.0);
      float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
      float shade = aFlt > 0.0 ? 1.0 : 0.3 + 0.8 * diff + 0.3 * rim;
      shade *= clamp(1.25 - (-mv.z - 8.0) * 0.07, 0.6, 1.1);                 // far side slightly dimmer
      float sweep = smoothstep(0.6, 0.0, abs(p.y - (mod(uTime * 1.4, 9.0) - 3.5)));
      float flip = step(0.9, fract(aRand * 13.0 + floor(uTime * 1.5 + aRand * 5.0) * 0.37));
      vGlyph = abs(aGlyph - flip);
      vColor = (aColor * shade + sweep * 0.14) * fade * e;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * uScale / -mv.z * (0.4 + 0.6 * e);
    }`,
  fragmentShader: `
    uniform sampler2D uTex; varying vec3 vColor; varying float vGlyph;
    void main() {
      vec2 uv = gl_PointCoord;
      float a = texture2D(uTex, vec2((uv.x + vGlyph) * 0.5, 1.0 - uv.y)).r;
      if (a < 0.42) discard;
      gl_FragColor = vec4(vColor * (0.8 + 0.3 * smoothstep(0.42, 0.85, a)), 1.0);
    }`
});
const bouquet = new THREE.Points(geo, mat); bouquet.frustumCulled = false;
const group = new THREE.Group(); group.position.y = .45; group.add(bouquet); scene.add(group);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .4, .35, .3); composer.addPass(bloom);   // subtle neon halo only
composer.addPass(new OutputPass());

let baseZ = 10.5, zoom = 1, zoomT = 1;
function resize() {
  const w = innerWidth, h = innerHeight, pr = renderer.getPixelRatio();
  renderer.setSize(w, h, false); composer.setSize(w, h); camera.aspect = w / h;
  baseZ = w / h < 1 ? 10.5 + (1 - w / h) * 8 : 10.5; camera.updateProjectionMatrix();
  mat.uniforms.uScale.value = h * pr / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
addEventListener('resize', resize); resize();

/* ---------- interaction: drag, touch, wheel, pinch ---------- */
let vel = 0, tiltT = .1, autoMix = 1, dragging = false, lx = 0, ly = 0, pinch = 0;
const ptrs = new Map();
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, e);
  dragging = true; lx = e.clientX; ly = e.clientY; if (ptrs.size === 2) pinch = 0; });
canvas.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e);
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (pinch) zoomT = THREE.MathUtils.clamp(zoomT * pinch / d, .55, 1.6); pinch = d; return; }
  const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY;
  group.rotation.y += dx * .007; vel = dx * .007 * 60; tiltT = THREE.MathUtils.clamp(tiltT + dy * .004, -.5, .6);
});
const up = e => { ptrs.delete(e.pointerId); if (!ptrs.size) dragging = false; pinch = 0; };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomT = THREE.MathUtils.clamp(zoomT * (1 + e.deltaY * .001), .55, 1.6); }, { passive: false });

/* ---------- invitation: drifting petals ---------- */
const $ = id => document.getElementById(id);
const petalCv = $('petals'), pc = petalCv.getContext('2d');
const PETAL_COLORS = ['#f9c9d6', '#f4a9bd', '#fde4ea', '#ffffff', '#f6dcc6', '#eab5c6'];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let petals = [], PW = 0, PH = 0, petalBoost = 1, petalMood = 1, petalMoodT = 1, petalLast = performance.now();
const spawnPetal = anywhere => ({
  x: Math.random() * PW, y: anywhere ? Math.random() * PH : -30, s: 7 + Math.random() * 10, rot: Math.random() * 6.28,
  vr: (Math.random() - .5) * .02, vy: .3 + Math.random() * .5, ph: Math.random() * 6.28, sp: .4 + Math.random() * .6,
  flip: Math.random() * 6.28, c: PETAL_COLORS[Math.random() * PETAL_COLORS.length | 0], a: .55 + Math.random() * .4 });
function petalResize() {
  const pr = Math.min(devicePixelRatio, 2); PW = innerWidth; PH = innerHeight;
  petalCv.width = PW * pr; petalCv.height = PH * pr; pc.setTransform(pr, 0, 0, pr, 0, 0);
  petals = Array.from({ length: reduceMotion ? 8 : Math.round(Math.min(34, PW / 38)) }, () => spawnPetal(true));
}
function petalFrame(now) {
  requestAnimationFrame(petalFrame);
  const dt = Math.min((now - petalLast) / 16.7, 3); petalLast = now;
  petalBoost += (1 - petalBoost) * .02 * dt; petalMood += (petalMoodT - petalMood) * .02 * dt;
  pc.clearRect(0, 0, PW, PH);
  for (const p of petals) {
    p.ph += .012 * p.sp * dt; p.flip += .025 * p.sp * dt; p.rot += p.vr * dt * petalBoost;
    p.y += p.vy * petalBoost * dt; p.x += (Math.cos(p.ph) * .35 + .12 * petalBoost) * dt;
    if (p.y > PH + 30) Object.assign(p, spawnPetal(false)); if (p.x > PW + 30) p.x = -30;
    pc.save(); pc.translate(p.x, p.y); pc.rotate(p.rot); pc.scale(Math.abs(Math.cos(p.flip)) * .8 + .2, 1);
    pc.globalAlpha = p.a * petalMood; pc.fillStyle = p.c; pc.shadowColor = 'rgba(214,128,160,.35)'; pc.shadowBlur = 6;
    pc.beginPath(); pc.moveTo(0, -p.s);                                                 // a soft teardrop petal
    pc.bezierCurveTo(p.s * .9, -p.s * .6, p.s * .7, p.s * .7, 0, p.s);
    pc.bezierCurveTo(-p.s * .7, p.s * .7, -p.s * .9, -p.s * .6, 0, -p.s); pc.fill(); pc.restore();
  }
}
addEventListener('resize', petalResize); petalResize(); requestAnimationFrame(petalFrame);

/* ---------- invitation: card, YES and NO ---------- */
const portal = $('portal'), panel = $('panel'), input = $('recipient'), errorEl = $('error'), declined = $('declined');
let busy = false;
function showPanel() {
  busy = false; declined.hidden = true; panel.hidden = false; panel.className = 'panel'; void panel.offsetWidth;   // replays the gentle entrance
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => input.focus({ preventScroll: true }), 1300);
}
function fail(msg) {
  errorEl.textContent = msg; const f = input.closest('.field'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); input.focus();
}
input.addEventListener('input', () => errorEl.textContent = '');
input.addEventListener('keydown', e => { if (e.key === 'Enter') $('yes').click(); });

$('yes').addEventListener('click', () => {
  if (busy) return;
  const name = input.value.replace(/\s+/g, ' ').trim();                      // the name must not be empty
  if (!name) return fail('Please tell us your name so this gift can be made for you.');
  busy = true; input.blur();
  $('dedName').textContent = name;                                           // textContent: safe against HTML injection
  document.title = 'A Bouquet for ' + name;
  garden.muted = !soundPref(); garden.prepare(); paintSound();             // unlock audio inside this click (autoplay policy); it starts at the reveal
  panel.classList.add('out-yes'); petalBoost = 3.2;                          // a little flurry of petals as the card lifts away
  setTimeout(() => { portal.classList.add('gone'); revealBouquet(); }, 1200);
});
$('no').addEventListener('click', () => {
  if (busy) return; busy = true; input.blur(); panel.classList.add('out-no');
  setTimeout(() => { panel.hidden = true; declined.hidden = false; }, 1400);     // the bouquet is never shown
});
$('reopen').addEventListener('click', showPanel);

/* ---------- garden sound (only ever starts after YES) ---------- */
const garden = new GardenAudio(), soundCtl = $('soundCtl'), soundBtn = $('sound'), SOUND_KEY = 'bouquetSound';
const soundPref = () => { try { return sessionStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; } };   // remembered for this visit
function paintSound() {
  const on = !garden.muted; soundBtn.classList.toggle('on', on); soundCtl.classList.toggle('is-off', !on);
  soundBtn.setAttribute('aria-pressed', String(on)); $('soundState').textContent = on ? 'SOUND ON' : 'SOUND OFF';
}
soundBtn.addEventListener('click', () => {
  const muted = garden.toggle(); paintSound();
  try { sessionStorage.setItem(SOUND_KEY, muted ? 'off' : 'on'); } catch (e) {}
});
document.addEventListener('visibilitychange', () => garden.onVisibility(document.hidden));   // pause quietly when the tab is hidden
addEventListener('pagehide', () => garden.stop());                                              // leaving the presentation stops the audio
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });                     // back-forward cache: start again from the invitation

/* ---------- gentle reveal ---------- */
const S = { revealed: false, t: 0 };
function revealBouquet() {
  $('scene').classList.add('live'); document.querySelector('.vignette').classList.add('on');   // evening light opens from the centre
  S.revealed = true; S.t = 0; petalMoodT = .6;                                                 // petals keep drifting, a little softer
  garden.start();                                                                              // gentle fade-in of the garden ambience
  setTimeout(() => $('dedication').classList.add('show'), 1500);
  setTimeout(() => soundCtl.classList.add('show'), 3000);
}
showPanel();

/* ---------- loop ---------- */
const clock = new THREE.Clock(), ease = k => 1 - Math.pow(1 - k, 3);
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  if (!S.revealed) return;                                             // bouquet is not rendered until the gift is accepted
  S.t += dt; const k = ease(Math.min(1, S.t / 5));                     // 0 -> 1 over the opening shot
  mat.uniforms.uTime.value = t; mat.uniforms.uIntro.value = Math.min(1, mat.uniforms.uIntro.value + dt / 4);
  autoMix += ((dragging ? 0 : 1) - autoMix) * Math.min(1, dt * 1.5);
  vel *= Math.pow(.04, dt); if (dragging) vel = 0;
  group.rotation.y += (.35 * autoMix + vel + 2.6 * (1 - k) ** 2) * dt;  // fast spin that settles into the steady 360° rotation
  group.rotation.x += (tiltT - group.rotation.x) * Math.min(1, dt * 5);
  zoom += (zoomT - zoom) * Math.min(1, dt * 6);
  camera.position.set(0, 1.8 + 2.4 * (1 - k), baseZ * zoom * (1 + .8 * (1 - k))); camera.lookAt(0, .1, 0);   // crane-down dolly-in
  composer.render();
});