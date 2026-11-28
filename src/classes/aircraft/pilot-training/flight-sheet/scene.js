/* =====================================================================
   FLIGHT SHEET — the three.js scene (lazy-loaded; never server-rendered)
   =====================================================================
   Draws what model.js computes and nothing else: the airplane flies the
   model's heading, position, bank and α; the lift arrow is the model's
   L/W; the turn circle has the model's radius. The scene owns no
   physics. Effects that are DRAWN rather than computed (buffet shake,
   the separated wake, the nose drop past the stall, the propeller at a
   nominal rpm, the 5 ft chord of the drawing) are listed in model.js and
   on the sheet.

   Geometry is in feet, body axes x forward, y up, z right. The planform
   area is the Sizer's wing area exactly; the chord is a drawing choice
   and the span follows from it (span = S / chord).

   mountFlightScene() is called by FlightSheet.jsx after a dynamic
   import(), so three.js is fetched only when a student opens the sheet.
   ===================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { KT_TO_FPS } from "../physics.js";
import { createMotion, stepMotion, procedureAt } from "./model.js";

const D2R = Math.PI / 180;

/* Two sheets: drafting paper (light) and blueprint (dark). The airplane
   itself keeps its own paint in both, as a model on a drawing would. */
export const SHEETS = {
  light: { paper: "#ebe4d2", paper2: "#e4dcc8", ink: "#26251f", accent: "#df5f28", olive: "#5d6d31", field: ["#d9cfae", "#e8c3a8"], streak: [0.27, 0.42, 0.5], sep: [0.87, 0.37, 0.16] },
  dark:  { paper: "#0f2238", paper2: "#132a45", ink: "#cfe0f2", accent: "#ff8a4c", olive: "#a6c26b", field: ["#173250", "#1d3858"], streak: [0.6, 0.8, 0.95], sep: [1.0, 0.55, 0.3] },
};
const MODEL_INK = new THREE.Color("#26251f");
const PAINT = new THREE.Color("#f2ede1"), PAINT2 = new THREE.Color("#e4dcc8"), TRIM = new THREE.Color("#df5f28");
const DARKP = new THREE.Color("#33322c"), GLASS = new THREE.Color("#55656b"), STRUT = new THREE.Color("#d9d2c1"), GEAR = new THREE.Color("#5d6d31");
const SURF = new THREE.Color("#ece6d8");

export const VIEWS = Object.freeze({ iso: [46, 21, -62], front: [104, 4, 0], side: [0, 4, -104], top: [0.01, 125, 0], chase: [-82, 17, 0] });
const CHORD = 5;                     // drawing only
const AGL = 500;                     // drawing only: the ground is drawn 500 ft below

export function mountFlightScene({ canvas, cells, labelLayer, leaderSvg, ac, ctrl, onTick }) {
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let sheet = SHEETS[ctrl.dark ? "dark" : "light"];
  const col = (k) => new THREE.Color(sheet[k]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(col("paper"), 700, 3800);
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0xa0957e, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-40, 80, -30); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 9000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.minDistance = 18; controls.maxDistance = 260;

  /* ── geometry helpers ── */
  const MODES = [];
  const outlineMat = new THREE.MeshBasicMaterial({ color: MODEL_INK, side: THREE.BackSide });
  outlineMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normal * 0.06;"); };
  const edgeMat = new THREE.LineBasicMaterial({ color: MODEL_INK, transparent: true, opacity: 0.3 });
  const flatMat = new THREE.MeshBasicMaterial({ color: PAINT, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const xrayMat = new THREE.MeshBasicMaterial({ color: MODEL_INK, transparent: true, opacity: 0.06, depthWrite: false });

  function loft(rings, { color = () => PAINT, closed = true, caps = true } = {}) {
    const m = rings[0].length, pos = [], cols = [], idx = [];
    const push = (v) => { pos.push(v[0], v[1], v[2]); const c = color(v); cols.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
    rings.forEach((r) => r.forEach(push));
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < (closed ? m : m - 1); j++) {
      const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
      idx.push(a, c, b, b, c, d);
    }
    const centroids = rings.map((r) => r.reduce((s, v) => s.add(new THREE.Vector3(...v)), new THREE.Vector3()).divideScalar(r.length));
    const capIdx = [];
    if (caps) for (const end of [0, rings.length - 1]) {
      const ctr = centroids[end], ci = push([ctr.x, ctr.y, ctr.z]);
      const base = pos.length / 3; rings[end].forEach(push);
      for (let j = 0; j < m; j++) capIdx.push([ci, base + j, base + (j + 1) % m, end]);
    }
    /* winding: each skin quad's normal points away from the loft axis */
    let vote = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), nrm = new THREE.Vector3(), d = new THREE.Vector3(), off = new THREE.Vector3();
    for (let i = 0; i < rings.length - 1; i++) {
      d.subVectors(centroids[i + 1], centroids[i]); if (d.lengthSq() < 1e-12) continue; d.normalize();
      for (let j = 0; j < (closed ? m : m - 1); j++) {
        A.fromArray(pos, (i * m + j) * 3); C.fromArray(pos, ((i + 1) * m + j) * 3); B.fromArray(pos, (i * m + (j + 1) % m) * 3);
        nrm.subVectors(C, A).cross(off.subVectors(B, A));
        off.subVectors(A, centroids[i]); off.addScaledVector(d, -off.dot(d));
        vote += Math.sign(nrm.dot(off));
      }
    }
    if (vote < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    for (const [ci, j0, j1, end] of capIdx) {
      const other = centroids[end === 0 ? rings.length - 1 : 0], here = centroids[end];
      const a = new THREE.Vector3().fromArray(pos, ci * 3), b = new THREE.Vector3().fromArray(pos, j0 * 3), c = new THREE.Vector3().fromArray(pos, j1 * 3);
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      idx.push(...(n.dot(here.clone().sub(other)) >= 0 ? [ci, j0, j1] : [ci, j1, j0]));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  function part(geo, { outline = true, edges = 28 } = {}) {
    const g = new THREE.Group();
    const shaded = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(geo, shaded); g.add(mesh);
    let ol = null; if (outline) { ol = new THREE.Mesh(geo, outlineMat); g.add(ol); }
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, edges), edgeMat));
    MODES.push({ mesh, ol, shaded });
    return g;
  }
  function naca(m, p, t, N = 28, xMax = 1) {       // closed loop, upper TE -> LE -> lower TE, chord units
    const up = [], lo = [];
    for (let i = 0; i <= N; i++) {
      const x = xMax * (1 - Math.cos(Math.PI * i / N)) / 2;
      const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
      let yc = 0, dy = 0;
      if (m > 0) { if (x < p) { yc = m / p ** 2 * (2 * p * x - x * x); dy = 2 * m / p ** 2 * (p - x); } else { yc = m / (1 - p) ** 2 * (1 - 2 * p + 2 * p * x - x * x); dy = 2 * m / (1 - p) ** 2 * (p - x); } }
      const th = Math.atan(dy);
      up.push([x - yt * Math.sin(th), yc + yt * Math.cos(th)]); lo.push([x + yt * Math.sin(th), yc - yt * Math.cos(th)]);
    }
    return [...up.reverse(), ...lo.slice(1)];
  }
  const superRing = (x, hw, hh, yc, N = 36, e = 2.6, th0 = 0, th1 = Math.PI * 2, closed = true) => {
    const out = [], M = closed ? N : N + 1;
    for (let i = 0; i < M; i++) {
      const t = th0 + (th1 - th0) * i / N, c = Math.cos(t), s = Math.sin(t);
      out.push([x, yc + hh * Math.sign(s) * Math.abs(s) ** (2 / e), hw * Math.sign(c) * Math.abs(c) ** (2 / e)]);
    }
    return out;
  };
  const tint = (geo, c) => { const cs = []; for (let i = 0; i < geo.attributes.position.count; i++) cs.push(c.r, c.g, c.b); geo.setAttribute("color", new THREE.Float32BufferAttribute(cs, 3)); return geo; };
  function rod(a, b, r, color) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const g = part(tint(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), color), { edges: 40 });
    g.position.copy(A).add(B).multiplyScalar(0.5);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    return g;
  }

  /* ── the trainer ── */
  const SPAN = ac.wingAreaFt2 / CHORD;
  const WING_Y = 3.15, LE_X = 1.25, DIH = 1.5 * D2R, HINGE = 0.75;
  const plane = new THREE.Group(), body = new THREE.Group(); plane.add(body);
  body.position.set(0.3, -1.0, 0);                    // the CG (about the quarter chord, below the wing) at the group origin
  const stations = [[9.0, .55, .5, .25], [8.6, 1.05, .95, .15], [7.62, 1.47, 1.35, .12], [7.58, 1.48, 1.36, .12], [6.0, 1.75, 1.9, .3], [4.0, 1.9, 2.2, .6], [1.5, 1.95, 2.35, .75],
    [-1.0, 1.9, 2.25, .72], [-4.0, 1.45, 1.65, .85], [-8.0, .95, 1.12, 1.05], [-12.0, .58, .72, 1.28], [-16.0, .3, .46, 1.46], [-17.3, .07, .18, 1.52]];
  const nearest = (x) => stations.reduce((b, s) => (Math.abs(s[0] - x) < Math.abs(b[0] - x) ? s : b));
  const fusColor = (v) => { const st = nearest(v[0]); return v[0] > 7.6 ? DARKP : (v[1] - st[3]) / st[2] < -0.86 ? PAINT2 : PAINT; };
  body.add(part(loft(stations.map(([x, hw, hh, yc]) => superRing(x, hw, hh, yc)), { color: fusColor }), { edges: 50 }));
  body.add(part(loft([[5.3, 1.79], [4.0, 1.92], [1.5, 1.97], [-0.6, 1.93]].map(([x, s]) => {
    const st = nearest(x), k = (x - 4) / 2.0, yc = st[3] + (x > 4 ? -0.15 * k : 0);
    return superRing(x, s * 1.012, (x > 4 ? 2.2 - 0.3 * k : x > 1.5 ? 2.32 : 2.28) * 1.012, yc, 18, 2.6, 0.32, Math.PI - 0.32, false);
  }), { color: () => GLASS, closed: false, caps: false }), { outline: false, edges: 60 }));
  const foilMain = naca(0.02, 0.4, 0.12, 26, HINGE);
  const wingY = (z) => WING_Y + Math.abs(z) * Math.tan(DIH);
  const wingRing = (z) => foilMain.map(([x, y]) => [LE_X - x * CHORD, wingY(z) + y * CHORD, z]);
  const TIPZ = SPAN / 2 - 1.3;
  body.add(part(loft([-SPAN / 2, -TIPZ - 0.001, -TIPZ + 0.001, 0, TIPZ - 0.001, TIPZ + 0.001, SPAN / 2].map(wingRing), { color: (v) => (Math.abs(v[2]) > TIPZ ? TRIM : PAINT) }), { edges: 35 }));
  const plateFoil = (() => { const t0 = 0.063 * CHORD / 2, c = (1 - HINGE) * CHORD; return [[0, t0], [c * 0.5, t0 * 0.55], [c, 0.015], [c, -0.015], [c * 0.5, -t0 * 0.55], [0, -t0]]; })();
  const tePlate = (z0, z1, c) => part(loft([z0, z1].map((z) => plateFoil.map(([x, y]) => [-x, y, z])), { color: () => c }), { edges: 30 });
  const hingeX = LE_X - HINGE * CHORD, hingeYoff = 0.0132 * CHORD;
  const flaps = [], ailerons = [];
  /* spanwise stations of the trailing-edge surfaces, as fractions of the half-span */
  const hs = SPAN / 2, cuts = [0, 0.1097, 0.4275, 0.5006, 1].map((f) => f * hs);
  for (const sgn of [-1, 1]) {
    [[cuts[0], cuts[1], "fixed"], [cuts[1], cuts[2], "flap"], [cuts[2], cuts[3], "fixed"], [cuts[3], cuts[4], "aileron"]].forEach(([z0, z1, kind]) => {
      const piv = new THREE.Group();
      piv.position.set(hingeX, wingY((z0 + z1) / 2 * sgn) + hingeYoff, 0);
      piv.add(tePlate(sgn * z0, sgn * z1, kind === "aileron" ? TRIM : SURF));
      body.add(piv);
      if (kind === "flap") flaps.push(piv);
      if (kind === "aileron") ailerons.push({ piv, sgn });
    });
  }
  const foilSym = naca(0, 0, 0.10, 18, 1);
  body.add(part(loft([-5.8, -4.9, -4.898, 0, 4.898, 4.9, 5.8].map((z) => foilSym.map(([x, y]) => [-14.5 - x * 2.2, 1.55 + y * 2.2, z])), { color: (v) => (Math.abs(v[2]) > 4.899 ? TRIM : PAINT) })));
  const elev = new THREE.Group(); elev.position.set(-16.7, 1.55, 0);
  elev.add(part(loft([-5.8, 5.8].map((z) => [[0, .1], [-.65, .06], [-1.3, .012], [-1.3, -.012], [-.65, -.06], [0, -.1]].map(([x, y]) => [x, y, z])), { color: () => SURF })));
  body.add(elev);
  const finAt = (y) => { const f = (y - 1.5) / 4.4, le = -12.4 - 2.5 * f, c = 4.3 - 2.5 * f; return foilSym.map(([x, t]) => [le - x * c, y, t * c]); };
  body.add(part(loft([1.5, 5.099, 5.101, 5.9].map(finAt), { color: (v) => (v[1] > 5.1 ? TRIM : PAINT) })));
  const rud = new THREE.Group(); rud.position.set(-16.7, 0, 0);
  rud.add(part(loft([1.5, 5.9].map((y) => [[0, .1], [-.7, .055], [-1.3, .012], [-1.3, -.012], [-.7, -.055], [0, -.1]].map(([x, t]) => [x, y, t])), { color: () => SURF })));
  body.add(rud);
  const strutZ = hs * 0.5625;
  for (const s of [-1, 1]) {
    body.add(rod([-0.1, -0.35, 1.85 * s], [-0.7, wingY(strutZ) - 0.05, strutZ * s], 0.11, STRUT));
    body.add(rod([-0.6, -1.45, 1.35 * s], [-0.9, -3.55, 3.95 * s], 0.12, GEAR));
    const wh = new THREE.Group(); wh.position.set(-0.9, -3.6, 4.15 * s);
    wh.add(part(tint(new THREE.TorusGeometry(0.52, 0.22, 10, 22), DARKP), { edges: 40 }));
    const hub = tint(new THREE.CylinderGeometry(0.32, 0.32, 0.36, 16), TRIM); hub.rotateX(Math.PI / 2); wh.add(part(hub, { edges: 40 }));
    body.add(wh);
  }
  body.add(rod([7.0, -1.0, 0], [7.25, -3.6, 0], 0.1, GEAR));
  { const wh = new THREE.Group(); wh.position.set(7.25, -3.65, 0);
    wh.add(part(tint(new THREE.TorusGeometry(0.45, 0.19, 10, 22), DARKP), { edges: 40 }));
    const hub = tint(new THREE.CylinderGeometry(0.27, 0.27, 0.3, 16), TRIM); hub.rotateX(Math.PI / 2); wh.add(part(hub, { edges: 40 })); body.add(wh); }
  const prop = new THREE.Group(); prop.position.set(9.15, 0.25, 0); body.add(prop);
  { const sp = tint(new THREE.ConeGeometry(0.52, 1.2, 24), TRIM); sp.rotateZ(-Math.PI / 2); sp.translate(0.55, 0, 0); prop.add(part(sp, { edges: 40 }));
    for (const s of [-1, 1]) { const bl = tint(new THREE.BoxGeometry(0.1, 2.9, 0.42), DARKP); bl.translate(0, 1.6 * s, 0); const g = part(bl, { edges: 30 }); g.rotation.y = 0.32 * s; prop.add(g); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(3.05, 48), new THREE.MeshBasicMaterial({ color: MODEL_INK, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.y = Math.PI / 2; disc.position.x = 0.05; prop.add(disc); }
  scene.add(plane);

  /* ── airflow: streaks in wind axes around a bound vortex Γ = ½ V c CL ── */
  const windGroup = new THREE.Group(); scene.add(windGroup);
  const NP = 760, BOX = { x0: 34, x1: -56, y: 8, z: SPAN / 2 + 3 };
  const P = new Float32Array(NP * 3), seg = new Float32Array(NP * 6), segC = new Float32Array(NP * 6), sepT = new Float32Array(NP);
  let seed = 11; const rnd = (a, b) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a);
  function spawn(i, anywhere) {
    P[i * 3] = anywhere ? rnd(BOX.x1, BOX.x0) : BOX.x0 - rnd(0, 6);
    P[i * 3 + 1] = rnd(-BOX.y, BOX.y) * (rnd(0, 1) < 0.55 ? 0.35 : 1);
    P[i * 3 + 2] = rnd(-BOX.z, BOX.z); sepT[i] = 0;
  }
  for (let i = 0; i < NP; i++) spawn(i, true);
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute("position", new THREE.BufferAttribute(seg, 3));
  windGeo.setAttribute("color", new THREE.BufferAttribute(segC, 3));
  const windMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75 });
  const windLines = new THREE.LineSegments(windGeo, windMat); windLines.frustumCulled = false; windGroup.add(windLines);

  /* ── ground at true scale, track, turn circle ── */
  const ground = new THREE.Group(); scene.add(ground);
  const gridFine = new THREE.GridHelper(9000, 180), gridMajor = new THREE.GridHelper(9000, 18);
  for (const [g, o] of [[gridFine, 0.09], [gridMajor, 0.22]]) { g.material.transparent = true; g.material.opacity = o; ground.add(g); }
  const TILE = 1500, fields = new THREE.Group(); ground.add(fields);
  const fieldLineMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
  const fieldFillMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const fieldFill = new THREE.BufferGeometry(), fieldPick = [];
  { let fs = 7; const r = () => (fs = (fs * 16807) % 2147483647) / 2147483647;
    const lp = [], fillPos = [];
    for (let k = 0; k < 34; k++) {
      const x = (r() - .5) * TILE, z = (r() - .5) * TILE, w = 90 + r() * 260, d = 80 + r() * 220, a = (r() - .5) * 0.3;
      const cs = Math.cos(a), sn = Math.sin(a), pts = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [x + u / 2 * cs - v / 2 * sn, z + u / 2 * sn + v / 2 * cs]);
      for (let i = 0; i < 4; i++) { const p = pts[i], q = pts[(i + 1) % 4]; lp.push(p[0], 0, p[1], q[0], 0, q[1]); }
      if (r() < 0.45) { const pick = r() < 0.5 ? 0 : 1; for (const t of [[0, 1, 2], [0, 2, 3]]) for (const i of t) { fillPos.push(pts[i][0], -0.5, pts[i][1]); fieldPick.push(pick); } }
    }
    for (let k = 0; k < 2; k++) { let x = -TILE / 2, z = (r() - .5) * TILE; while (x < TILE / 2) { const xNext = x + 60, zNext = z + (r() - .5) * 50; lp.push(x, 0, z, xNext, 0, zNext); x = xNext; z = zNext; } }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    fieldFill.setAttribute("position", new THREE.Float32BufferAttribute(fillPos, 3));
    fieldFill.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(fillPos.length), 3));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const t = new THREE.Group(); t.position.set(i * TILE, 0, j * TILE);
      t.add(new THREE.LineSegments(lg, fieldLineMat)); t.add(new THREE.Mesh(fieldFill, fieldFillMat)); fields.add(t);
    }
  }
  const circlePts = []; for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2; circlePts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); }
  const unitCircle = new THREE.BufferGeometry().setFromPoints(circlePts);
  const turnAirMat = new THREE.LineDashedMaterial({ dashSize: 0.012, gapSize: 0.01, transparent: true, opacity: 0.9 });
  const turnAir = new THREE.Line(unitCircle, turnAirMat); turnAir.computeLineDistances(); scene.add(turnAir);
  const turnGroundMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  const turnGround = new THREE.Line(unitCircle, turnGroundMat); scene.add(turnGround);
  const radiusMat = new THREE.LineDashedMaterial({ dashSize: 6, gapSize: 4 });
  const radiusLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), radiusMat); scene.add(radiusLine);
  const centreMat = new THREE.LineBasicMaterial();
  const centreMark = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-8, 0, 0), new THREE.Vector3(8, 0, 0), new THREE.Vector3(0, 0, -8), new THREE.Vector3(0, 0, 8)]), centreMat); scene.add(centreMark);
  const TRAIL = 600, trailBuf = new Float32Array(TRAIL * 3); let trailN = 0, trailHead = 0, trailClock = 0;
  const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  const trailMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  const trail = new THREE.Line(trailGeo, trailMat); trail.frustumCulled = false; scene.add(trail);

  /* ── forces and dimensions ── */
  const dims = new THREE.Group(), forces = new THREE.Group(); scene.add(dims, forces);
  const arrowL = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 10, 0xffffff, 1.6, 0.9);
  const arrowW = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 10, 0xffffff, 1.6, 0.9);
  const arrowC = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 5, 0xffffff, 1.2, 0.7);
  forces.add(arrowL, arrowW, arrowC);
  const mkLine = (dashed, count = 33) => {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: count }, () => new THREE.Vector3())),
      dashed ? new THREE.LineDashedMaterial({ dashSize: 0.55, gapSize: 0.38 }) : new THREE.LineBasicMaterial());
    l.frustumCulled = false; return l;
  };
  const compV = mkLine(true, 2), compH = mkLine(true, 2);
  forces.add(compV, compH);
  const aChord = mkLine(false), aWind = mkLine(true), aArc = mkLine(false), bArc = mkLine(false), bRef = mkLine(true);
  const windArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 6, 0xffffff, 1.3, 0.7);
  dims.add(aChord, aWind, aArc, bArc, bRef, windArrow);
  const setPts = (line, pts) => {
    const a = line.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) { const p = pts[Math.min(i, pts.length - 1)]; a.setXYZ(i, p.x, p.y, p.z); }
    a.needsUpdate = true; line.geometry.computeBoundingSphere(); if (line.material.isLineDashedMaterial) line.computeLineDistances();
  };

  /* ── theme ── */
  function applySheet(dark) {
    sheet = SHEETS[dark ? "dark" : "light"];
    const ink = col("ink"), acc = col("accent"), olive = col("olive");
    scene.fog.color.copy(col("paper"));
    gridFine.material.color.copy(ink); gridMajor.material.color.copy(ink);
    for (const g of [gridFine, gridMajor]) if (g.material.vertexColors) { g.material.vertexColors = false; g.material.needsUpdate = true; }
    fieldLineMat.color.copy(ink);
    const fc = sheet.field.map((h) => new THREE.Color(h)), ca = fieldFill.attributes.color;
    fieldPick.forEach((k, i) => ca.setXYZ(i, fc[k].r, fc[k].g, fc[k].b)); ca.needsUpdate = true;
    turnAirMat.color.copy(acc); turnGroundMat.color.copy(acc); centreMat.color.copy(acc);
    radiusMat.color.copy(ink); trailMat.color.copy(ink);
    arrowL.setColor(acc); arrowW.setColor(ink); arrowC.setColor(olive); windArrow.setColor(acc);
    compV.material.color.copy(acc); compH.material.color.copy(olive);
    aChord.material.color.copy(ink); aWind.material.color.copy(acc); aArc.material.color.copy(acc); bArc.material.color.copy(ink); bRef.material.color.copy(ink);
    leaderSvg?.querySelectorAll("line").forEach((l) => l.setAttribute("stroke", sheet.ink));
  }

  /* ── labels with leader lines (HTML over the canvas) ── */
  const LABELS = {};
  const NS = "http://www.w3.org/2000/svg";
  for (const k of ["L", "W", "C", "alpha", "wind", "phi", "R", "S"]) {
    const el = document.createElement("div");
    el.className = `fs-lbl${k === "L" || k === "alpha" || k === "wind" ? " acc" : k === "C" ? " olive" : ""}`;
    el.dataset.k = k;
    labelLayer.appendChild(el);
    const ln = document.createElementNS(NS, "line"); ln.setAttribute("stroke-width", "0.8"); leaderSvg.appendChild(ln);
    LABELS[k] = { el, ln, h: null };
  }
  applySheet(!!ctrl.dark);
  const tmpV = new THREE.Vector3();
  let W = 1, H = 1;
  function place(key, world, html, dx, dy, show) {
    const L = LABELS[key];
    tmpV.copy(world).project(camera);
    const vis = show && tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05;
    L.el.style.display = vis ? "block" : "none"; L.ln.style.display = vis && (dx || dy) ? "block" : "none";
    if (!vis) return;
    const x = (tmpV.x + 1) / 2 * W, y = (1 - tmpV.y) / 2 * H;
    if (L.h !== html) { L.el.innerHTML = html; L.h = html; }
    L.el.style.left = `${x + dx}px`; L.el.style.top = `${y + dy}px`;
    L.ln.setAttribute("x1", x); L.ln.setAttribute("y1", y); L.ln.setAttribute("x2", x + dx * 0.82); L.ln.setAttribute("y2", y + dy * 0.82);
  }
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const conv = (v, u) => { const r = ctrl.convert ? ctrl.convert(v, u) : { value: v, unit: u }; return `${esc(r.value)} ${esc(r.unit)}`; };

  /* ── ortho cameras rendered into the panel cells ── */
  const ortho = { front: new THREE.OrthographicCamera(), side: new THREE.OrthographicCamera(), top: new THREE.OrthographicCamera() };
  let rects = {};
  function measure() {
    const cv = canvas.getBoundingClientRect();
    W = Math.max(1, cv.width); H = Math.max(1, cv.height);
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    rects = {};
    for (const k of Object.keys(ortho)) {
      const el = cells[k]; if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) rects[k] = { left: r.left - cv.left, top: r.top - cv.top, width: r.width, height: r.height, bottom: r.bottom - cv.top };
    }
  }
  function fitOrtho(cam, rect, halfH, far = 4000) { const a = rect.width / rect.height; cam.left = -halfH * a; cam.right = halfH * a; cam.top = halfH; cam.bottom = -halfH; cam.near = 1; cam.far = far; cam.updateProjectionMatrix(); }

  function setRender(r) {
    for (const md of MODES) {
      md.mesh.material = r === "shaded" ? md.shaded : r === "line" ? flatMat : xrayMat;
      if (md.ol) md.ol.visible = r !== "xray";
    }
    edgeMat.opacity = r === "shaded" ? 0.28 : r === "line" ? 0.9 : 0.55;
    windMat.opacity = r === "xray" ? 0.9 : 0.75;
  }
  setRender(ctrl.render || "shaded");
  let camLocal = new THREE.Vector3(...VIEWS[ctrl.view] ?? VIEWS.iso), camTween = null;
  function setView(v) { if (!VIEWS[v]) return; camTween = { from: camLocal.clone(), to: new THREE.Vector3(...VIEWS[v]), t: 0 }; }

  /* ── motion ── */
  const motion = createMotion(ctrl);
  let sink = 0, ailDeg = 0, wasStalled = false, stallEvent = null, procDone = false;
  const vnTrail = [];
  const qY = new THREE.Quaternion(), qG = new THREE.Quaternion(), qR = new THREE.Quaternion(), qA = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
  const qWind = new THREE.Quaternion(), qPlane = new THREE.Quaternion(), qHead = new THREE.Quaternion();
  const pos = new THREE.Vector3();

  function airflow(s, dt) {
    windLines.visible = ctrl.show.wind;
    if (!ctrl.show.wind) return;
    const V = s.speedKt * KT_TO_FPS;
    const a = motion.alpha.x * D2R;
    const xq = -(WING_Y - 1.0) * Math.sin(a) + 0.3, yq = (WING_Y - 1.0) * Math.cos(a);   // quarter chord in wind axes
    const G = 0.5 * V * CHORD * s.clReq * s.liftShare;                                     // Γ = ½ V c CL (Kutta-Joukowski)
    const sep = s.stalled ? 1 : Math.max(0, (s.ratio - 0.93) / 0.07) * 0.35;               // drawn
    const [sr, sg, sb] = sheet.streak, [er, eg, eb] = sheet.sep, bg = col("paper");
    for (let i = 0; i < NP; i++) {
      let x = P[i * 3], y = P[i * 3 + 1]; const z = P[i * 3 + 2];
      const e = Math.abs(z) < SPAN / 2 ? Math.sqrt(1 - (2 * z / SPAN) ** 2) : 0;             // elliptic spanwise loading
      const dx = x - xq, dy = y - yq, r2 = dx * dx + dy * dy + 1.6;
      let u = -V + (-G * e / (2 * Math.PI)) * dy / r2, v = (G * e / (2 * Math.PI)) * dx / r2;
      const inWake = e > 0.15 && dx < 1 && dx > -24 && dy > -0.3 && dy < 1.2 + (-dx) * 0.28 * sep;
      sepT[i] = sep > 0 && inWake ? Math.min(1, sepT[i] + dt * 6 * sep) : Math.max(0, sepT[i] - dt * 1.5);
      if (sepT[i] > 0) { const k = sepT[i] * sep; u *= 1 - 0.65 * k; v += (Math.sin(i * 12.9 + x * 0.7) * 0.25 + 0.15) * V * k; y += (rnd(0, 1) - 0.5) * 0.6 * k; }
      x += u * dt; y += v * dt;
      if (x < BOX.x1 || Math.abs(y) > BOX.y * 1.6) { spawn(i, false); x = P[i * 3]; y = P[i * 3 + 1]; u = -V; v = 0; }
      P[i * 3] = x; P[i * 3 + 1] = y;
      const sl = 0.032, zz = P[i * 3 + 2];
      seg[i * 6] = x; seg[i * 6 + 1] = y; seg[i * 6 + 2] = zz; seg[i * 6 + 3] = x - u * sl; seg[i * 6 + 4] = y - v * sl; seg[i * 6 + 5] = zz;
      const near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 16) * (0.25 + 0.75 * e);
      const k = sepT[i] * sep, fade = 0.1 + 0.8 * Math.min(1, near * 1.4);
      const mix = (base, c) => base + (c - base) * fade;
      segC[i * 6] = segC[i * 6 + 3] = mix(bg.r, k > 0.05 ? er : sr);
      segC[i * 6 + 1] = segC[i * 6 + 4] = mix(bg.g, k > 0.05 ? eg : sg);
      segC[i * 6 + 2] = segC[i * 6 + 5] = mix(bg.b, k > 0.05 ? eb : sb);
    }
    windGeo.attributes.position.needsUpdate = true; windGeo.attributes.color.needsUpdate = true;
  }

  let last = performance.now(), simTime = 0, wall = 0, lastTick = 0, raf = 0, alive = true;
  const camOff = new THREE.Vector3(), headInv = new THREE.Quaternion();
  measure();
  camera.position.copy(camLocal); controls.target.set(0, 0, 0); controls.update();

  function frame(now) {
    if (!alive) return;
    /* real time down to 10 fps (the motion substeps at 0.01 s); a longer gap,
       a hidden tab, is clamped rather than replayed */
    const rdt = Math.min(0.1, (now - last) / 1000); last = now;
    const dt = rdt * (ctrl.timeScale ?? 1); simTime += dt; wall += rdt;
    /* a running procedure writes the controls; the sliders follow at the next tick */
    if (ctrl.proc && dt > 0) {
      ctrl.procT += dt;
      const c = procedureAt(ac, ctrl.proc, ctrl.procT);
      ctrl.speedKt = c.speedKt; ctrl.bankDeg = c.bankDeg; ctrl.weightPct = c.weightPct;
      if (c.done) { ctrl.proc = null; procDone = true; }
    }
    controls.update();
    headInv.copy(qHead).invert();
    if (camTween) {
      camTween.t = Math.min(1, camTween.t + rdt / 0.9);
      const e = camTween.t < .5 ? 4 * camTween.t ** 3 : 1 - (-2 * camTween.t + 2) ** 3 / 2;
      camLocal.lerpVectors(camTween.from, camTween.to, e); if (camTween.t >= 1) camTween = null;
    } else camLocal.copy(camOff.subVectors(camera.position, controls.target).applyQuaternion(headInv));

    const steps = Math.max(1, Math.ceil(dt / 0.01));
    for (let i = 0; i < steps; i++) stepMotion(motion, ac, ctrl, dt / steps);
    if (!motion.state) stepMotion(motion, ac, ctrl, 0);
    const s = motion.state;
    if (!s) { raf = requestAnimationFrame(frame); return; }
    const gamma = s.gammaDeg * D2R, V = s.speedKt * KT_TO_FPS;
    sink = Math.max(0, Math.min(AGL - 120, sink + (s.stalled ? -V * Math.sin(gamma) : -14) * dt));
    ailDeg = (motion.B.v / 30) * 18;

    /* pose: heading (the model's, right turn positive), path angle, bank, then α */
    const psi = -motion.headingDeg * D2R;
    pos.set(motion.x, 0, motion.z);
    const shake = reduced ? 0 : motion.buffet * 0.9;
    const jr = (Math.sin(simTime * 37.1) + Math.sin(simTime * 23.3)) * 0.5 * shake * D2R, jp = Math.sin(simTime * 29.7) * shake * 0.6 * D2R;
    qY.setFromAxisAngle(AY, psi); qG.setFromAxisAngle(AZ, gamma); qR.setFromAxisAngle(AX, motion.B.x * D2R + jr); qA.setFromAxisAngle(AZ, motion.alpha.x * D2R + jp);
    qHead.copy(qY);
    qWind.copy(qY).multiply(qG).multiply(qR);
    qPlane.copy(qWind).multiply(qA);
    plane.quaternion.copy(qPlane); plane.position.copy(pos);
    windGroup.quaternion.copy(qWind); windGroup.position.copy(pos);
    prop.rotation.x = motion.propRev * Math.PI * 2;
    flaps.forEach((p) => (p.rotation.z = 30 * D2R));                     // landing flaps: the configuration with a Sizer CLmax
    ailerons.forEach(({ piv, sgn }) => (piv.rotation.z = -sgn * ailDeg * D2R));
    elev.rotation.z = -(Math.min(1, s.ratio) * 14 - 2) * D2R;
    rud.rotation.y = -motion.B.v * 0.12 * D2R;

    ground.position.set(0, -AGL + sink, 0);
    gridFine.position.set(Math.round(pos.x / 50) * 50, 0, Math.round(pos.z / 50) * 50);
    gridMajor.position.set(Math.round(pos.x / 500) * 500, 0, Math.round(pos.z / 500) * 500);
    fields.position.set(Math.round(pos.x / TILE) * TILE, 0, Math.round(pos.z / TILE) * TILE);
    airflow(s, dt);
    trailClock += dt;
    if (trailClock > 0.08) { trailClock = 0; trailBuf.set([pos.x, pos.y - 0.2, pos.z], trailHead * 3); trailHead = (trailHead + 1) % TRAIL; trailN = Math.min(TRAIL, trailN + 1); }
    { const arr = trailGeo.attributes.position.array;
      for (let i = 0; i < trailN; i++) { const j = (trailHead - trailN + i + TRAIL) % TRAIL; arr[i * 3] = trailBuf[j * 3]; arr[i * 3 + 1] = trailBuf[j * 3 + 1]; arr[i * 3 + 2] = trailBuf[j * 3 + 2]; }
      trailGeo.setDrawRange(0, trailN); trailGeo.attributes.position.needsUpdate = true; }

    /* forces: lift ⟂ relative wind scaled by L/W, weight, and the horizontal part */
    const up = AY, liftDir = AY.clone().applyQuaternion(qWind).normalize(), k = 9;
    const Lmag = k * s.liftOverW;
    forces.visible = ctrl.show.forces;
    arrowL.position.copy(pos); arrowL.setDirection(liftDir); arrowL.setLength(Lmag, 1.6, 0.9);
    arrowW.position.copy(pos); arrowW.setLength(k, 1.6, 0.9);
    const vert = up.clone().multiplyScalar(Lmag * liftDir.dot(up)), horiz = liftDir.clone().multiplyScalar(Lmag).sub(vert);
    setPts(compV, [pos, pos.clone().add(vert)]); setPts(compH, [pos.clone().add(vert), pos.clone().add(vert).add(horiz)]);
    arrowC.visible = horiz.length() > 0.4;
    if (arrowC.visible) { arrowC.position.copy(pos); arrowC.setDirection(horiz.clone().normalize()); arrowC.setLength(horiz.length(), 1.0, 0.6); }
    /* α at the left wing, mid semi-span: chord line against the relative wind */
    dims.visible = ctrl.show.dims;
    const zS = -SPAN * 0.27;
    const le = new THREE.Vector3(LE_X + 0.3, WING_Y + Math.abs(zS) * Math.tan(DIH) - 1.0, zS).applyQuaternion(qPlane).add(pos);
    const chordDir = AX.clone().applyQuaternion(qPlane), windDir = AX.clone().applyQuaternion(qWind);
    setPts(aChord, [le.clone().addScaledVector(chordDir, -6.5), le.clone().addScaledVector(chordDir, 11)]);
    setPts(aWind, [le, le.clone().addScaledVector(windDir, 11)]);
    windArrow.position.copy(le.clone().addScaledVector(windDir, 18)); windArrow.setDirection(windDir.clone().negate()); windArrow.setLength(6.2, 1.3, 0.7);
    { const arc = [], nrm = new THREE.Vector3().crossVectors(windDir, chordDir), ang = windDir.angleTo(chordDir);
      const axis = nrm.lengthSq() > 1e-8 ? nrm.normalize() : AZ.clone().applyQuaternion(qWind);
      for (let i = 0; i <= 32; i++) arc.push(le.clone().addScaledVector(windDir.clone().applyAxisAngle(axis, ang * i / 32), 8.5));
      setPts(aArc, arc); }
    /* φ between the vertical and the lift line, seen along the path */
    const vert0 = up.clone().sub(windDir.clone().multiplyScalar(up.dot(windDir))).normalize();
    { const bAng = vert0.angleTo(liftDir), bAx = new THREE.Vector3().crossVectors(vert0, liftDir), pts = [];
      for (let i = 0; i <= 32; i++) pts.push(pos.clone().addScaledVector(bAx.lengthSq() > 1e-8 ? vert0.clone().applyAxisAngle(bAx.clone().normalize(), bAng * i / 32) : vert0, 13));
      setPts(bArc, pts); setPts(bRef, [pos, pos.clone().addScaledVector(vert0, 15)]); }
    /* the turn circle, true radius, at flight level and on the ground */
    const turning = s.radiusFt !== null && s.radiusFt < 6000 && !s.stalled;
    const right = AZ.clone().applyQuaternion(qHead), ctr = pos.clone().addScaledVector(right, turning ? s.radiusFt : 0);
    turnAir.visible = turnGround.visible = radiusLine.visible = centreMark.visible = ctrl.show.track && turning;
    if (turning) {
      turnAir.position.copy(ctr); turnAir.scale.setScalar(s.radiusFt);
      turnGround.position.set(ctr.x, ground.position.y + 0.5, ctr.z); turnGround.scale.setScalar(s.radiusFt);
      centreMark.position.copy(ctr); setPts(radiusLine, [pos, ctr]);
    }
    trail.visible = ctrl.show.track;

    /* camera at the same offset in the new heading axes */
    qHead.setFromAxisAngle(AY, psi);
    controls.target.copy(pos);
    camera.position.copy(pos).add(camLocal.clone().applyQuaternion(qHead));
    const camShake = reduced ? 0 : motion.buffet * 0.12, cp = camera.position.clone();
    camera.position.x += Math.sin(wall * 41) * camShake; camera.position.y += Math.sin(wall * 33) * camShake;
    camera.lookAt(controls.target);

    renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(scene, camera);
    camera.position.copy(cp);
    const fwd = AX.clone().applyQuaternion(qHead), rgt = AZ.clone().applyQuaternion(qHead);
    const tgt = pos.clone().addScaledVector(up, 1);
    if (rects.front) { ortho.front.position.copy(pos).addScaledVector(fwd, 300).addScaledVector(up, 1); ortho.front.up.set(0, 1, 0); ortho.front.lookAt(tgt); fitOrtho(ortho.front, rects.front, 21); }
    if (rects.side) { ortho.side.position.copy(pos).addScaledVector(rgt, -300).addScaledVector(up, 1); ortho.side.up.set(0, 1, 0); ortho.side.lookAt(tgt); fitOrtho(ortho.side, rects.side, 17); }
    if (rects.top) { const tc = turning && ctrl.show.track ? pos.clone().lerp(ctr, 0.5) : pos.clone().addScaledVector(fwd, 30);
      ortho.top.position.copy(tc).addScaledVector(up, 900); ortho.top.up.copy(fwd); ortho.top.lookAt(tc); fitOrtho(ortho.top, rects.top, turning && ctrl.show.track ? Math.max(40, s.radiusFt * 0.62) : 42, 2000); }
    renderer.setScissorTest(true); renderer.setClearColor(col("paper2"), 1);
    const fog = scene.fog; scene.fog = null;
    for (const key of ["front", "side", "top"]) {
      const r = rects[key]; if (!r) continue;
      const y = H - r.bottom;
      renderer.setViewport(r.left, y, r.width, r.height); renderer.setScissor(r.left, y, r.width, r.height); renderer.clear();
      ground.visible = key === "top"; renderer.render(scene, ortho[key]);
    }
    scene.fog = fog; ground.visible = true;

    /* labels: every number is the model's */
    const fOn = ctrl.show.forces, dOn = ctrl.show.dims;
    const wTxt = conv(Math.round(s.W).toLocaleString("en-US"), "lb");
    place("L", liftDir.clone().multiplyScalar(Lmag + 1.5).add(pos), `L = ${s.liftOverW.toFixed(2)} W<small>lift ⟂ relative wind</small>`, 40, -18, fOn);
    place("W", pos.clone().add(new THREE.Vector3(0, -10.5, 0)), `W = ${wTxt}`, -46, 12, fOn);
    place("C", pos.clone().add(vert).add(horiz.clone().multiplyScalar(0.5)), `towards the centre<small>${(s.centripetalOverW * s.liftShare).toFixed(2)} W turns the airplane</small>`, 50, 22, fOn && horiz.length() > 0.4);
    place("alpha", le.clone().addScaledVector(windDir.clone().add(chordDir).normalize(), 9.5), `α ${motion.alpha.x.toFixed(1)}°<small>${s.stalled ? "past critical · drawn" : "illustrative curve"}</small>`, -58, -26, dOn);
    place("wind", le.clone().addScaledVector(windDir, 21), "relative wind", 0, -14, dOn);
    place("phi", pos.clone().addScaledVector(AY, 15), `φ ${motion.B.x.toFixed(1)}° · n ${s.n.toFixed(2)}`, -64, -16, dOn && motion.B.x > 3);
    place("R", ctr, turning ? `turn centre · R ${conv(Math.round(s.radiusFt).toLocaleString("en-US"), "ft")}` : "", 0, -16, ctrl.show.track && turning);
    place("S", pos.clone().add(AZ.clone().applyQuaternion(qPlane).multiplyScalar(SPAN * 0.42)).addScaledVector(AY, 2.5), `S ${conv(ac.wingAreaFt2.toFixed(1), "ft²")}<small>wing area · Aircraft Sizer</small>`, 46, -34, dOn);

    if (s.stalled && !wasStalled) {
      const r2 = (s.vsW / s.speedKt) ** 2;
      stallEvent = { bankDeg: motion.B.x, n: s.n, speedKt: s.speedKt, weightPct: motion.Wp.x, predictedBankDeg: r2 < 1 ? Math.acos(r2) / D2R : 0, at: wall };
    }
    wasStalled = s.stalled;
    if (now - lastTick > 100) {
      lastTick = now;
      vnTrail.push([s.speedKt, s.n]); if (vnTrail.length > 40) vnTrail.shift();
      onTick({ state: s, controls: { speedKt: ctrl.speedKt, bankDeg: ctrl.bankDeg, weightPct: ctrl.weightPct }, procId: ctrl.proc?.id ?? null,
        procT: ctrl.procT, procDone, headingDeg: ((motion.headingDeg % 360) + 360) % 360, alphaDeg: motion.alpha.x, bankShownDeg: motion.B.x,
        vnTrail: vnTrail.slice(), stallEvent, sinkFt: sink });
      procDone = false;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame((t) => { last = t; frame(t); });

  return {
    setView, setRender, setTheme: applySheet, measure,
    debug: { scene, camera, motion, MODES, ac },
    dispose() {
      alive = false; cancelAnimationFrame(raf); controls.dispose();
      scene.traverse((o) => { o.geometry?.dispose?.(); const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => x.dispose?.()); });
      for (const md of MODES) md.shaded.dispose();
      flatMat.dispose(); xrayMat.dispose(); outlineMat.dispose(); edgeMat.dispose();
      renderer.dispose(); renderer.forceContextLoss?.();
      for (const k in LABELS) { LABELS[k].el.remove(); LABELS[k].ln.remove(); }
    },
  };
}
