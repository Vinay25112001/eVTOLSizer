/* =====================================================================
   CUTAWAY KIT — the shared stage for the Build tabs' internal views
   (three.js, lazy-loaded with the scene that uses it; never server-rendered)
   =====================================================================
   One look for every cutaway: the battery pack now, the engines and the
   drone internals after it. Flat toon shading with an ink outline, glass
   for the parts a student looks through, a drafting-paper floor, labels
   that sit on the parts, and a camera that frames what it is asked to.

   THE KIT OWNS NO NUMBERS. A scene hands it shapes and label text, both
   from its plan; the kit lights, outlines, labels, picks and animates them.
   Motion follows the reader's setting: with prefers-reduced-motion the
   transitions jump and the flow markers stand still.
   ===================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

export const CUTAWAY_PALETTES = Object.freeze({
  light: { stage: "#eef1f4", grid: "#cdd3d9", ink: "#26303a", label: "#ffffff", labelInk: "#1c242c", accent: "#e8a020", pick: "#e8a020" },
  dark:  { stage: "#111922", grid: "#26313d", ink: "#d6e2ee", label: "#1b2531", labelInk: "#e6edf4", accent: "#e8a020", pick: "#f2b23a" },
});

/* The heat ramp every thermal view shares, in absolute °C: 45 °C is the top of the cells' optimal band and 55 °C
   their limit (engine/battery-thermal.js), so the colour turns where the sizer's limits do. */
export const HEAT_RAMP = Object.freeze([[20, "#3f6fb0"], [32, "#8fb4cf"], [40, "#e9d9a6"], [45, "#f2b134"], [55, "#e4572e"], [65, "#8e1b3b"]]);
const RAMP_C = HEAT_RAMP.map(([t, h]) => [t, new THREE.Color(h)]);
export function heatColor(T, out = new THREE.Color()) {
  if (!(T > RAMP_C[0][0])) return out.copy(RAMP_C[0][1]);
  for (let i = 1; i < RAMP_C.length; i++) {
    const [t1, c1] = RAMP_C[i], [t0, c0] = RAMP_C[i - 1];
    if (T <= t1) return out.copy(c0).lerp(c1, (T - t0) / (t1 - t0));
  }
  return out.copy(RAMP_C[RAMP_C.length - 1][1]);
}

export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* Toon shading: three bands, so a part reads as a drawing, not a photograph. */
function gradient() {
  const g = new THREE.DataTexture(new Uint8Array([110, 185, 255]), 3, 1, THREE.RedFormat);
  g.minFilter = g.magFilter = THREE.NearestFilter; g.needsUpdate = true;
  return g;
}
export function makeMaterials(pal) {
  const grad = gradient();
  const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...o });
  const glass = (color, opacity) => new THREE.MeshToonMaterial({ color, gradientMap: grad, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const ink = new THREE.Color(pal.ink);
  return {
    grad, toon, glass,
    ink: new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.85 }),
    inkSoft: new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: 0.3 }),
    cell: toon(0x4f86c6), cellCap: toon(0xd7dbe0), nickel: toon(0xb9c0c8), copper: toon(0xc8773a), al: toon(0xaeb7c0),
    alGlass: glass(0xaeb7c0, 0.16), lid: glass(0xbfd4e6, 0.12), mica: glass(0xd8c79a, 0.22), pcb: toon(0x2e7d4f),
    dark: toon(0x2b3440), white: toon(0xeeeeea), hv: toon(0xe8701a), flow: new THREE.MeshBasicMaterial({ color: 0xffc640 }),
    harness: new THREE.LineBasicMaterial({ color: 0x2e9d5f }),
    pick: new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.pick), transparent: true, opacity: 0.35, depthWrite: false }),
  };
}
function disposeMats(m) {
  for (const v of Object.values(m)) if (v && typeof v.dispose === "function") v.dispose();
}
export function outline(mesh, mat) {
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28), mat));
  return mesh;
}
export const box = (w, h, d, mat, line = null) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); return line ? outline(m, line) : m; };
export const cyl = (r, h, mat, seg = 20, line = null) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); return line ? outline(m, line) : m; };
export function tube(points, r, mat) {
  const path = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])));
  return new THREE.Mesh(new THREE.TubeGeometry(path, Math.max(8, points.length * 8), r, 8, false), mat);
}
/* A point a fraction t along a polyline, by length. */
export function along(points, t, out = new THREE.Vector3()) {
  const seg = []; let total = 0;
  for (let i = 1; i < points.length; i++) { const l = Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])); seg.push(l); total += l; }
  let d = ((t % 1) + 1) % 1 * total;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) { const f = seg[i] ? d / seg[i] : 0; const a = points[i], b = points[i + 1]; return out.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f); }
    d -= seg[i];
  }
  return out.set(...points[points.length - 1]);
}
export function disposeTree(obj) {
  obj?.traverse?.((o) => {
    o.geometry?.dispose?.();
    if (o.isCSS2DObject) o.element?.remove();
  });
}

/* The stage: renderer, camera, orbit, lights, floor, labels, picking and the frame loop. */
export function createStage({ canvas, labelLayer, dark = false, onPick, onHover, ariaLabel }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  if (ariaLabel) canvas.setAttribute("aria-label", ariaLabel);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(-2, 4, 3); scene.add(sun);
  const labels = new CSS2DRenderer({ element: labelLayer });
  const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  let pal = dark ? CUTAWAY_PALETTES.dark : CUTAWAY_PALETTES.light, mats = makeMaterials(pal);
  const root = new THREE.Group(); scene.add(root);
  let grid = null;
  const pickables = [];                      // { obj, key }
  const frameFns = new Set();
  let labelsOn = true, raf = 0, last = performance.now(), home = null, framed = null, moved = false;
  controls.addEventListener("start", () => { moved = true; });   // once the reader turns it, a resize keeps their view

  function paint() {
    renderer.setClearColor(new THREE.Color(pal.stage));
    for (const el of labelLayer.querySelectorAll("[data-cutaway-label]")) Object.assign(el.firstChild.style, { background: pal.label, color: pal.labelInk, borderColor: pal.accent });
  }
  function floor(size, y) {
    if (grid) { scene.remove(grid); grid.geometry.dispose(); }
    grid = new THREE.GridHelper(size, Math.round(size / 0.1), new THREE.Color(pal.grid), new THREE.Color(pal.grid));
    grid.position.y = y; scene.add(grid);
  }
  function label(text, pos, key) {
    /* an outer box the label renderer places, and the chip inside it, which the spacing pass below may
       slide down so that no two labels cover each other */
    const el = document.createElement("div"), chip = document.createElement("div");
    el.setAttribute("data-cutaway-label", key ?? "");
    el.style.pointerEvents = "none"; el.appendChild(chip);
    chip.textContent = text;
    Object.assign(chip.style, { font: "600 11px 'IBM Plex Sans', sans-serif", padding: "2px 7px", borderRadius: "4px", borderLeft: "3px solid",
      whiteSpace: "nowrap", boxShadow: "0 1px 3px rgba(0,0,0,0.25)", pointerEvents: "none", background: pal.label, color: pal.labelInk, borderColor: pal.accent });
    const o = new CSS2DObject(el); o.position.set(...pos); o.visible = labelsOn;
    o.userData.isLabel = true;
    return o;
  }
  function setLabels(on) { labelsOn = on; }
  /* label spacing: read every shown label's place first, then slide each one that would cover an
     earlier one down just below it (top to bottom, so the result is the same every frame) */
  function spaceLabels() {
    const shown = [];
    root.traverse((o) => { if (o.userData.isLabel && o.visible && o.element.style.display !== "none") shown.push(o.element); });
    const raw = shown.map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
    const placed = [];
    for (const { el, r } of raw) {
      let dy = 0;
      for (let moved = true; moved;) {
        moved = false;
        for (const q of placed) if (r.left < q.right && q.left < r.right && r.top + dy < q.bottom && q.top < r.bottom + dy) { dy = q.bottom - r.top + 2; moved = true; }
      }
      placed.push({ left: r.left, right: r.right, top: r.top + dy, bottom: r.bottom + dy });
      const t = dy ? `translateY(${Math.ceil(dy)}px)` : "";
      if (el.firstChild.style.transform !== t) el.firstChild.style.transform = t;
    }
  }
  function pickable(obj, key) { pickables.push({ obj, key }); obj.userData.pickKey = key; return obj; }
  function clear() {
    disposeTree(root);
    root.clear(); pickables.length = 0;
  }
  function frame(box3, dir = [1.1, 0.9, 1.25]) {
    const c = box3.getCenter(new THREE.Vector3()), s = box3.getSize(new THREE.Vector3());
    /* two fits, the farther wins: the height seen from three-quarters, and the width, which is the
       plan diagonal seen across; a wide canvas is limited by the first, a phone by the second */
    const rV = Math.max(s.x, s.y, s.z) * 0.42 + 0.05, rH = Math.hypot(s.x, s.z) * 0.45 + 0.05;
    const half = (camera.fov * Math.PI) / 360, halfW = Math.atan(Math.tan(half) * camera.aspect);
    const d = Math.max(rV / Math.sin(half), rH / Math.sin(halfW));
    const v = new THREE.Vector3(...dir).normalize().multiplyScalar(d);
    camera.position.copy(c).add(v); camera.near = d / 100; camera.far = d * 20; camera.updateProjectionMatrix();
    controls.target.copy(c); controls.update();
    home = { pos: camera.position.clone(), target: c.clone() };
    framed = [box3.clone(), dir]; moved = false;
  }
  function resetView() { if (framed) frame(...framed); }   // at today's canvas shape, not the one it was first framed in
  function zoom(k) { moved = true; const v = camera.position.clone().sub(controls.target).multiplyScalar(k > 0 ? 0.8 : 1.25); camera.position.copy(controls.target).add(v); controls.update(); }
  function resize() {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || 1, h = canvas.clientHeight || canvas.parentElement?.clientHeight || 1;
    renderer.setSize(w, h, false); labels.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (framed && !moved) frame(...framed);
  }
  /* picking: the nearest pickable under the pointer */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickAt(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables.map((p) => p.obj).filter((o) => o.visible), true);
    for (const h of hits) { let o = h.object; while (o && o.userData.pickKey === undefined) o = o.parent; if (o && isVisible(o)) return o.userData.pickKey; }
    return null;
  }
  const isVisible = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
  let downAt = null;
  const onDown = (e) => { downAt = [e.clientX, e.clientY]; };
  const onUp = (e) => { if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 5) onPick?.(pickAt(e)); downAt = null; };
  const onMove = (e) => { if (!downAt && onHover) { const k = pickAt(e); onHover(k, e.clientX, e.clientY); canvas.style.cursor = k ? "pointer" : "grab"; } };
  const onLeave = () => onHover?.(null);
  canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerleave", onLeave);

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (const f of frameFns) f(dt, now / 1000);
    controls.update();
    /* CSS2DRenderer reads a label's own visibility only: a label on a hidden part hides with it */
    root.traverse((o) => { if (o.userData.isLabel) o.visible = labelsOn && isVisible(o.parent); });
    renderer.render(scene, camera); labels.render(scene, camera); spaceLabels();
  }
  resize(); paint();
  raf = requestAnimationFrame(loop);

  return {
    THREE, scene, camera, controls, renderer, root, reduced,
    get mats() { return mats; }, get palette() { return pal; },
    label, setLabels, pickable, clear, floor, frame, resetView, zoom, resize,
    onFrame(f) { frameFns.add(f); return () => frameFns.delete(f); },
    /* A new palette is new materials: the scene rebuilds its parts with them after this. */
    setDark(d) { disposeMats(mats); pal = d ? CUTAWAY_PALETTES.dark : CUTAWAY_PALETTES.light; mats = makeMaterials(pal); paint(); },
    dispose() {
      disposeMats(mats);
      cancelAnimationFrame(raf); frameFns.clear();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave);
      clear(); if (grid) grid.geometry.dispose();
      controls.dispose(); labelLayer.replaceChildren();
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
}
