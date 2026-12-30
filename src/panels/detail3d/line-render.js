/* =====================================================================
   BLUEPRINT LINES — a technical-drawing render of the detailed model
   =====================================================================
   Two passes. The first draws every mesh into a buffer that holds its
   surface normal and a code (part id x 8 + tone), with the depth beside
   it. The second reads that buffer and inks a pixel where

     the part or tone changes          a window's outline, a hinge line,
                                       a door seam, a spinner's base
     the surface folds                 a crease sharper than ~38 degrees
     the depth steps                   a silhouette against what lies
                                       behind it (a second difference,
                                       so a surface seen edge-on is not
                                       mistaken for a step)
     the model meets the paper         the outline

   and fills the rest by tone: paper-white skin with a faint shade, the
   glass in the drawing's blue-grey, tyres dark. Nothing here sizes
   anything; it only draws what detail-model.js built.
   ===================================================================== */
import * as THREE from "three";
import { toneIndex } from "./detail-model.js";

const G_VERT = `
varying vec3 vN;
void main() {
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const G_FRAG = `
uniform float uCode;
varying vec3 vN;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  gl_FragColor = vec4(n * 0.5 + 0.5, uCode);
}`;
const Q_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const Q_FRAG = `
uniform sampler2D tG;
uniform sampler2D tD;
uniform vec2 px;
uniform float lineW;
uniform float near;
uniform float far;
uniform float persp;
uniform float lapTol;
uniform float creaseCos;
uniform vec3 paper;
uniform vec3 ink;
uniform vec3 tone0;
uniform vec3 tone1;
uniform vec3 tone2;
uniform vec3 tone3;
uniform vec3 tone4;
uniform vec3 tone5;
uniform vec3 tone6;
uniform vec3 lightDir;
uniform float transparentBg;
varying vec2 vUv;
float lin(float d) {
  if (persp > 0.5) { float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
  return near + d * (far - near);
}
bool isBg(float d) { return d >= 0.999999; }
void main() {
  vec4 g0 = texture2D(tG, vUv);
  float d0 = texture2D(tD, vUv).x;
  bool bg0 = isBg(d0);
  float z0 = lin(d0);
  vec3 n0 = normalize(g0.xyz * 2.0 - 1.0);
  float e = 0.0;
  vec2 dirs[4];
  dirs[0] = vec2(1.0, 0.0); dirs[1] = vec2(0.0, 1.0); dirs[2] = vec2(0.7071, 0.7071); dirs[3] = vec2(0.7071, -0.7071);
  for (int i = 0; i < 4; i++) {
    vec2 o = dirs[i] * px * lineW;
    vec4 ga = texture2D(tG, vUv + o), gb = texture2D(tG, vUv - o);
    float da = texture2D(tD, vUv + o).x, db = texture2D(tD, vUv - o).x;
    bool ba = isBg(da), bb = isBg(db);
    if (ba != bg0 || bb != bg0) { e = 1.0; continue; }
    if (bg0) continue;
    if (abs(ga.w - g0.w) > 0.5 || abs(gb.w - g0.w) > 0.5) { e = 1.0; continue; }
    float za = lin(da), zb = lin(db);
    float tol = lapTol * (persp > 0.5 ? max(1.0, z0 * 0.15) : 1.0);
    if (abs(za + zb - 2.0 * z0) > tol) { e = 1.0; continue; }
    vec3 na = normalize(ga.xyz * 2.0 - 1.0), nb = normalize(gb.xyz * 2.0 - 1.0);
    if (dot(na, n0) < creaseCos || dot(nb, n0) < creaseCos) e = 1.0;
  }
  if (bg0) {
    gl_FragColor = e > 0.5 ? vec4(ink, 1.0) : vec4(paper, transparentBg > 0.5 ? 0.0 : 1.0);
    return;
  }
  float code = floor(g0.w + 0.5);
  float t = mod(code, 8.0);
  vec3 base = t < 0.5 ? tone0 : t < 1.5 ? tone1 : t < 2.5 ? tone2 : t < 3.5 ? tone3 : t < 4.5 ? tone4 : t < 5.5 ? tone5 : tone6;
  float sh = clamp(dot(n0, normalize(lightDir)), 0.0, 1.0);
  vec3 fill = mix(base * 0.86, base, sh);
  gl_FragColor = vec4(mix(fill, ink, e), 1.0);
}`;

export const BLUEPRINT_COLORS = Object.freeze({
  paper: 0xfbfcfe, ink: 0x1d3763,
  tones: [0xfdfeff, 0xc9d6e4, 0x5d6878, 0xe6ebf1, 0xeef2f6, 0xf3f6fa, 0xd5dce5],
});

export function createLineRenderer(renderer, { lineW = 1.0, colors = BLUEPRINT_COLORS } = {}) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    depthBuffer: true, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  /* the shader writes these straight to the canvas, so they are passed as written (no sRGB-to-linear step) */
  const col = (h) => new THREE.Color().setHex(h, THREE.LinearSRGBColorSpace);
  const quadMat = new THREE.ShaderMaterial({
    vertexShader: Q_VERT, fragmentShader: Q_FRAG, depthTest: false, depthWrite: false, transparent: true,
    uniforms: {
      tG: { value: target.texture }, tD: { value: target.depthTexture }, px: { value: new THREE.Vector2(1, 1) },
      lineW: { value: lineW }, near: { value: 0.1 }, far: { value: 100 }, persp: { value: 0 },
      lapTol: { value: 0.06 }, creaseCos: { value: Math.cos((38 * Math.PI) / 180) },
      paper: { value: col(colors.paper) }, ink: { value: col(colors.ink) },
      ...Object.fromEntries(colors.tones.map((h, i) => [`tone${i}`, { value: col(h) }])),
      lightDir: { value: new THREE.Vector3(0.35, 0.6, 0.72) }, transparentBg: { value: 0 },
    },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
  const quadScene = new THREE.Scene(); quadScene.add(quad);
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const gMats = new Map();
  const gMatFor = (m) => {
    const code = (m.userData.partId ?? 0) * 8 + toneIndex(m.userData.tone);
    let g = gMats.get(code);
    if (!g) { g = new THREE.ShaderMaterial({ vertexShader: G_VERT, fragmentShader: G_FRAG, uniforms: { uCode: { value: code } }, side: THREE.DoubleSide }); gMats.set(code, g); }
    return g;
  };

  /* viewport: {x, y, w, h} in drawing-buffer pixels (y from the bottom);
     the buffer is drawn at that size, so each line is one pixel there. */
  function render(scene, camera, { lapTol, transparentBg = false, viewport = null } = {}) {
    const full = renderer.getDrawingBufferSize(new THREE.Vector2());
    const vp = viewport ?? { x: 0, y: 0, w: full.x, h: full.y };
    const size = new THREE.Vector2(Math.max(1, Math.round(vp.w)), Math.max(1, Math.round(vp.h)));
    if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
    const pr = renderer.getPixelRatio();
    const saved = [];
    scene.traverse((o) => { if (o.isMesh && o.visible) { saved.push([o, o.material]); o.material = gMatFor(o); } });
    const bg = scene.background; scene.background = null;
    const prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x808080, 0);
    renderer.setRenderTarget(target); renderer.clear(true, true, true); renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(prevClear, prevAlpha);
    for (const [o, m] of saved) o.material = m;
    scene.background = bg;
    const u = quadMat.uniforms;
    u.px.value.set(1 / size.x, 1 / size.y);
    u.near.value = camera.near; u.far.value = camera.far; u.persp.value = camera.isPerspectiveCamera ? 1 : 0;
    if (lapTol != null) u.lapTol.value = lapTol;
    u.transparentBg.value = transparentBg ? 1 : 0;
    renderer.setViewport(vp.x / pr, vp.y / pr, vp.w / pr, vp.h / pr);
    renderer.setScissor(vp.x / pr, vp.y / pr, vp.w / pr, vp.h / pr);
    renderer.setScissorTest(!!viewport);
    renderer.render(quadScene, quadCam);
    renderer.setScissorTest(false);
  }
  function dispose() { target.dispose(); quadMat.dispose(); quad.geometry.dispose(); for (const g of gMats.values()) g.dispose(); }
  return { render, dispose, uniforms: quadMat.uniforms };
}
