/* =====================================================================
   DRONE IN DETAIL · SEE INSIDE — the 3D scene (three.js, lazy-loaded)
   =====================================================================
   The drone drone-parts.js builds (the same model the Build tab's
   workbench assembles and the Fly tab's arena flies), alone on a plain
   stage. The scene applies the plan's two rules (inside-plan.js): the
   shells the plan names go see-through, and every part moves by its
   pull-apart offset. A part tapped here, or picked in the panel's mass
   list, is lit, and each group's name can be shown beside it.

   ESTIMATE FLIGHT (CHG-098). The same drone, put together and solid,
   with the air through each rotor drawn as moving lines: wake.js says
   where each line starts, how fast it moves down the wake and where it
   ends; the scene only places the lines at each rotor and colours them by
   speed. When the browser asks for reduced motion, the lines stand still.

   THE SCENE OWNS NO NUMBER AND NO PHYSICS. Its own choices are drawing
   ones: the camera's opening direction, the lights, the floor, the lines'
   colours, and which names give way when two would overlap.

   Axes are three.js: y up, the arm plane at y = 0, the nose towards -z.
   ===================================================================== */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { buildDrone, disposeGroup } from "../build-fly/drone-parts.js";
import { isShell, seeThroughOpacity, pullApartOffset, PULL_APART_UNITS, groupsOf, INSIDE_DEFAULTS } from "./inside-plan.js";
import { spawnParticle, stepParticle, particleTrail, FLOW_PARTICLES } from "./wake.js";

const STAGE = Object.freeze({
  light: { bg: "#e8edf2", ink: "#1f2b36", chip: "rgba(255,255,255,0.88)", edge: "rgba(31,43,54,0.22)", accent: 0xe8a020, shadow: 0.2,
           flowLo: "#8fb3cc", flowHi: "#0b6e99" },
  dark:  { bg: "#0f1822", ink: "#d6e4f2", chip: "rgba(16,26,37,0.88)", edge: "rgba(214,228,242,0.24)", accent: 0xe8a020, shadow: 0.35,
           flowLo: "#35536b", flowHi: "#4fd1e8" },
});
/* The names, in the order they keep their place when two overlap. */
const NAME_ORDER = ["motors", "props", "cells", "pack", "escs", "arms", "plates", "avionics", "payload", "gear", "pdb", "standoffs"];
const VIEW_DIR = new THREE.Vector3(0.64, 0.46, -0.62).normalize();   // front right, from above: the nose is -z

export function mountInside({ canvas, labelLayer = null, airframe, kit, labels = {}, dark = true, onPick }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  let pal = STAGE[dark ? "dark" : "light"];
  scene.background = new THREE.Color(pal.bg);
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(renderer);
  const env = pmrem.fromScene(room, 0.04).texture; scene.environment = env; room.dispose?.(); pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 0.35));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.0015; scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xdfe9ff, 0.5); scene.add(fill);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: pal.shadow }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.005, 60);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.enablePan = false;
  let css = null;
  if (labelLayer) {
    css = new CSS2DRenderer({ element: labelLayer });
    Object.assign(labelLayer.style, { position: "absolute", inset: "0", pointerEvents: "none", zIndex: "0" });
  }

  let drone = null, names = {}, parts = [], shells = [], nameObjs = [], baseDist = 1;
  let seeThrough = INSIDE_DEFAULTS.seeThrough, pullApart = INSIDE_DEFAULTS.pullApart, namesOn = INSIDE_DEFAULTS.names, lit = [];
  /* Estimate flight: the plan's flow (null in See inside), the lines' particles, the rotors' centres. */
  let flow = null, flowTags = [], flowParts = [], flowCentres = [], flowLine = null, flowTagObjs = [], flowSteps = 0, lastNow = 0;
  const still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  /* In Estimate flight the drone is put together and solid, whatever the sliders say. */
  const apart = () => (flow ? 0 : pullApart), through = () => (flow ? 0 : seeThrough);

  function frameCamera() {
    const box = new THREE.Box3().setFromObject(drone.group), c = box.getCenter(new THREE.Vector3());
    const r = box.getBoundingSphere(new THREE.Sphere()).radius;
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * Math.max(camera.aspect, 0.3);
    baseDist = (1.08 * r) / Math.min(tv, th);
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(VIEW_DIR, baseDist * (1 + PULL_APART_UNITS.cameraBack * apart()));
    controls.minDistance = 0.25 * baseDist; controls.maxDistance = 4 * baseDist;
    const s = Math.max(r, 0.2);
    key.position.set(c.x + 2.2 * s, c.y + 4 * s, c.z + 1.4 * s); key.target.position.copy(c);
    Object.assign(key.shadow.camera, { left: -2 * s, right: 2 * s, top: 2 * s, bottom: -2 * s, near: 0.1, far: 12 * s });
    key.shadow.camera.updateProjectionMatrix();
    fill.position.set(c.x - 3 * s, c.y + 1.5 * s, c.z - 2 * s);
    camera.updateProjectionMatrix();
  }

  function setDesign(af, k, lab) {
    if (drone) { clearFlight(); scene.remove(drone.group); disposeGroup(drone.group); nameObjs.forEach((o) => o.element.remove()); }
    airframe = af; kit = k; if (lab) labels = lab;
    drone = buildDrone(af, k);
    scene.add(drone.group); drone.group.updateMatrixWorld(true);
    const ctx = { bodyRadiusM: af.bodyRadiusM, armLengthM: af.armLengthM, heightM: drone.topY + drone.gearDepthM };
    parts = drone.items.map((it) => {
      const box = new THREE.Box3().setFromObject(it), c = box.getCenter(new THREE.Vector3());
      const o = pullApartOffset(it.userData.groupKey, c, ctx);
      return { it, home: it.position.clone(), off: new THREE.Vector3(o.x, o.y, o.z), minY: box.min.y };
    });
    shells = [];
    for (const it of drone.items) it.traverse((m) => {
      if (!m.isMesh || !isShell(it.userData.groupKey, m.name)) return;
      m.material = m.material.clone();
      shells.push({ m, base: m.material.opacity, wasTransparent: m.material.transparent });
    });
    names = {};
    nameObjs = [];
    if (css) for (const g of drone.groups) {
      const it = g.items[0], box = new THREE.Box3().setFromObject(it);
      const el = document.createElement("div");
      el.textContent = labels[g.key] ?? g.label;
      el.dataset.ddName = g.key;
      Object.assign(el.style, { font: "600 11px/1.3 'IBM Plex Sans', system-ui, sans-serif", color: pal.ink, background: pal.chip,
        border: `1px solid ${pal.edge}`, borderRadius: "4px", padding: "1px 6px", whiteSpace: "nowrap", pointerEvents: "none" });
      const o = new CSS2DObject(el);
      o.position.copy(it.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.008, (box.min.z + box.max.z) / 2)));
      o.center.set(0.5, 1);
      it.add(o); nameObjs.push(o); names[g.key] = o;
    }
    frameCamera(); apply(); tint();
    if (flow) setFlight(flow, flowTags);
  }

  /* The lines: FLOW_PARTICLES per rotor, each a two-point segment, coloured by speed and faded at the ends. */
  function clearFlight() {
    if (flowLine) { scene.remove(flowLine); flowLine.geometry.dispose(); flowLine.material.dispose(); flowLine = null; }
    for (const o of flowTagObjs) { o.element.remove(); o.parent?.remove(o); }
    flowParts = []; flowCentres = []; flowTagObjs = []; flowSteps = 0;
  }
  function setFlight(f, tags = []) {
    flow = f ?? null; flowTags = flow ? tags : [];
    clearFlight();
    apply();
    if (!flow || !drone) return;
    drone.group.updateMatrixWorld(true);
    /* The plan's names beside the parts it reads, placed for the view as it stands: the pack's on the pack, the
       motor's on the rotor furthest right on the screen, standing out to the right, the downwash's on the rotor
       furthest left, standing out to the left. (A group's first part can sit behind the pack: from a quad's opening
       view it does, and the three names landed on one another.) */
    camera.updateMatrixWorld();
    const screenX = (it) => new THREE.Box3().setFromObject(it).getCenter(new THREE.Vector3()).project(camera).x;
    const SIDE = { motors: [1, 0], props: [-1, 1] };   /* [the largest (1) or smallest (-1) screen x, the name's centre.x] */
    if (css) for (const t of flowTags) {
      const its = drone.groups.find((g) => g.key === t.group)?.items ?? [], side = SIDE[t.group];
      const it = side ? its.reduce((a, b) => (side[0] * (screenX(b) - screenX(a)) > 0 ? b : a), its[0]) : its[0];
      if (!it) continue;
      const box = new THREE.Box3().setFromObject(it), el = document.createElement("div");
      el.dataset.ddFlowTag = t.group;
      const b = document.createElement("b"), small = document.createElement("div");
      b.textContent = t.title; small.textContent = t.sub;
      Object.assign(small.style, { fontWeight: "400", opacity: "0.8" });
      el.append(b, small);
      Object.assign(el.style, { font: "600 11px/1.3 'IBM Plex Sans', system-ui, sans-serif", color: pal.ink, background: pal.chip,
        border: `1px solid ${pal.edge}`, borderRadius: "4px", padding: "2px 7px", whiteSpace: "nowrap", pointerEvents: "none" });
      const o = new CSS2DObject(el);
      o.position.copy(it.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.01, (box.min.z + box.max.z) / 2)));
      o.center.set(side ? side[1] : 0.5, 1);
      it.add(o); flowTagObjs.push(o);
    }
    drone.group.updateMatrixWorld(true);
    flowCentres = (drone.groups.find((g) => g.key === "props")?.items ?? [])
      .map((it) => new THREE.Box3().setFromObject(it).getCenter(new THREE.Vector3()));
    for (let k = 0; k < flowCentres.length; k++)
      for (let i = 0; i < FLOW_PARTICLES; i++) flowParts.push({ k, p: spawnParticle(flow, Math.random, true) });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(flowParts.length * 6), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(flowParts.length * 6), 3));
    flowLine = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true }));
    flowLine.frustumCulled = false; flowLine.userData.flow = true;
    scene.add(flowLine);
    drawFlow();
  }
  const cLo = new THREE.Color(), cHi = new THREE.Color(), cBg = new THREE.Color(), cMix = new THREE.Color();
  function drawFlow() {
    if (!flowLine) return;
    const pos = flowLine.geometry.attributes.position.array, col = flowLine.geometry.attributes.color.array;
    cLo.set(pal.flowLo); cHi.set(pal.flowHi); cBg.set(pal.bg);
    flowParts.forEach(({ k, p }, n) => {
      const c = flowCentres[k], t = particleTrail(p, flow), o = n * 6;
      pos[o] = c.x + t.head.x; pos[o + 1] = c.y + t.head.y; pos[o + 2] = c.z + t.head.z;
      pos[o + 3] = c.x + t.tail.x; pos[o + 4] = c.y + t.tail.y; pos[o + 5] = c.z + t.tail.z;
      cMix.copy(cLo).lerp(cHi, Math.min(1, t.speed)).lerp(cBg, 1 - t.fade);
      col[o] = cMix.r; col[o + 1] = cMix.g; col[o + 2] = cMix.b;
      cMix.lerp(cBg, 0.6);
      col[o + 3] = cMix.r; col[o + 4] = cMix.g; col[o + 5] = cMix.b;
    });
    flowLine.geometry.attributes.position.needsUpdate = true; flowLine.geometry.attributes.color.needsUpdate = true;
  }

  function apply() {
    let low = Infinity;
    const f = apart();
    for (const p of parts) { p.it.position.copy(p.home).addScaledVector(p.off, f); low = Math.min(low, p.minY + p.off.y * f); }
    floor.position.y = (Number.isFinite(low) ? low : 0) - 0.002;
    const op = seeThroughOpacity(through());
    for (const s of shells) {
      const o = s.base * op, see = s.wasTransparent || o < 0.999;
      s.m.material.opacity = o; s.m.material.transparent = see; s.m.material.depthWrite = !see; s.m.castShadow = !see; s.m.material.needsUpdate = true;
    }
    for (const o of nameObjs) o.visible = namesOn && !flow;
    tidy = true;
  }

  function tint() {
    const on = new Set(lit);
    for (const g of drone?.groups ?? []) for (const it of g.items) it.traverse((m) => {
      if (m.isMesh && m.material?.emissive) { m.material.emissive.setHex(on.has(g.key) ? pal.accent : 0x000000); m.material.emissiveIntensity = on.has(g.key) ? 0.35 : 1; }
    });
    for (const [k, o] of Object.entries(names)) o.element.style.outline = on.has(k) ? "2px solid #F2B23A" : "none";
  }

  /* Names that would overlap give way, in NAME_ORDER, a lit one first; in Estimate flight its three names give way
     in the plan's order, so that turning the drone never prints one over another. */
  function declutter() {
    if (!css) return;
    if (flow) { giveWay(flowTagObjs); return; }
    if (!namesOn) return;
    giveWay([...nameObjs].sort((a, b) => {
      const ka = a.element.dataset.ddName, kb = b.element.dataset.ddName, la = lit.includes(ka) ? 0 : 1, lb = lit.includes(kb) ? 0 : 1;
      return la - lb || NAME_ORDER.indexOf(ka) - NAME_ORDER.indexOf(kb);
    }));
  }
  function giveWay(order) {
    const placed = [];
    for (const o of order) {
      o.element.style.visibility = "visible";
      const r = o.element.getBoundingClientRect();
      if (!r.width) continue;
      const hit = placed.some((q) => r.left < q.right + 2 && r.right > q.left - 2 && r.top < q.bottom + 1 && r.bottom > q.top - 1);
      if (hit) o.element.style.visibility = "hidden"; else placed.push(r);
    }
  }

  /* Tap a part: the nearest surface not see-through enough to look past. */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null;
  const onDown = (e) => { down = [e.clientX, e.clientY]; };
  const onUp = (e) => {
    if (flow || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; }
    down = null;
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(drone?.items ?? [], true).filter((h) => h.object.isMesh && h.object.visible
      && !(h.object.material.transparent && h.object.material.opacity < 0.5));
    const root = hits[0]?.object.userData.itemRoot;
    onPick?.(root ? root.userData.groupKey : null);
  };
  canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointerup", onUp);

  function resize() {
    const w = canvas.clientWidth || 640, h = canvas.clientHeight || 400;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); css?.setSize(w, h);
  }

  /* Render on demand, as the workbench does: only when something changed,
     and nothing while the canvas is off the screen. */
  let dirty = 2, onScreen = true, alive = true, raf = 0, tidy = false, lastTidy = 0;
  const wake = () => { dirty = Math.max(dirty, 2); };
  const io = typeof window.IntersectionObserver === "function"
    ? new window.IntersectionObserver((es) => { onScreen = es.some((x) => x.isIntersecting); if (onScreen) wake(); }) : null;
  io?.observe(canvas);
  controls.addEventListener("change", wake);
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!onScreen) return;
    const moving = controls.update();
    /* The air moves on its own: in Estimate flight every frame is drawn, unless the browser asks for reduced motion. */
    const dt = Math.min(0.05, Math.max(0, (now - (lastNow || now)) / 1000)); lastNow = now;
    if (flow && !still && dt > 0) { for (const q of flowParts) stepParticle(q.p, dt, flow); flowSteps++; drawFlow(); dirty = Math.max(dirty, 1); }
    if (moving || dirty > 0) { renderer.render(scene, camera); css?.render(scene, camera); tidy = true; if (dirty > 0) dirty--; }
    if (tidy && now - lastTidy > 150) { lastTidy = now; tidy = false; declutter(); }
  }

  resize(); setDesign(airframe, kit, labels);
  raf = requestAnimationFrame(frame);

  const api = {
    setDesign: (af, k, lab) => setDesign(af, k, lab),
    setSeeThrough: (f) => { seeThrough = f; apply(); },
    setPullApart: (f) => {
      const d = camera.position.distanceTo(controls.target), was = baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      pullApart = f; apply();
      const want = (d / was) * baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      camera.position.sub(controls.target).setLength(want).add(controls.target);
    },
    setNames: (on) => { namesOn = !!on; apply(); },
    /* The plan's flow (flight-plan.js) to show the air, or null for See inside. */
    setFlight: (f, tags) => {
      const d = camera.position.distanceTo(controls.target), was = baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      setFlight(f, tags);
      const want = (d / was) * baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      camera.position.sub(controls.target).setLength(want).add(controls.target);
    },
    select: (k) => { lit = groupsOf(k); tint(); tidy = true; },
    setDark(d) {
      pal = STAGE[d ? "dark" : "light"]; scene.background = new THREE.Color(pal.bg); floor.material.opacity = pal.shadow; drawFlow();
      for (const o of [...nameObjs, ...flowTagObjs]) Object.assign(o.element.style, { color: pal.ink, background: pal.chip, border: `1px solid ${pal.edge}` });
      tint();
    },
    resize: () => { resize(); },
    /* What the scene is showing, for the panel's own record (data-dd-scene). */
    state: () => ({
      groups: drone ? drone.groups.map((g) => g.key) : [],
      shells: shells.length, shellOpacity: shells.length ? +shells[0].m.material.opacity.toFixed(3) : null,
      moved: +Math.max(0, ...parts.map((p) => p.it.position.distanceTo(p.home))).toFixed(4),
      lit: [...lit], names: nameObjs.filter((o) => o.visible).length,
      mode: flow ? "flight" : "inside", flowRotors: flowCentres.length, flowLines: flowParts.length, flowSteps, still,
      flowTags: flowTagObjs.map((o) => o.element.dataset.ddFlowTag),
    }),
    dispose() {
      alive = false; cancelAnimationFrame(raf); io?.disconnect(); controls.removeEventListener("change", wake); controls.dispose();
      clearFlight();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp);
      nameObjs.forEach((o) => o.element.remove());
      disposeGroup(scene); env.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
    },
  };
  for (const k of Object.keys(api)) { const f = api[k]; api[k] = (...a) => { const r = f(...a); wake(); return r; }; }
  return api;
}
