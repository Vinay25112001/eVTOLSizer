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

   BUILD IT (CHG-099). The same drone put together on the bench one step
   of the plan (build-plan.js) at a time: the parts of earlier steps
   stand in place, this step's parts come in from where See inside pulls
   them apart to (or from above, for a part that does not move there),
   and the camera moves to what the step works on. A soldering iron is
   drawn at the steps that solder; at the motor check the motors' bells
   turn the way ArduPilot says, and each motor carries its number and its
   way of turning. Reduced motion places everything at once and turns
   nothing.

   LOAD A PART (CHG-100). The same drone, together and solid, with the
   arm of motor 1 drawn as the plan's beam (load-plan.js): its tube bent
   by beamAt() and coloured by fibreShare(), the parts on it moved with
   it, an arrow for each load, and the weak point ringed on request. The
   bend is drawn as many times larger as the plan says.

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
import { stepOfItem, capSpinSign, SPIN_PART, BUILD_TIMING } from "./build-plan.js";
import { beamAt, fibreShare, rampColour, LOAD_PARTS } from "./load-plan.js";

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
  /* Build it: the plan (null outside it), its step, the parts coming in, the camera's move, the bells, the iron, the tags. */
  let build = null, buildStep = 0, bringIn = null, fly = null, caps = [], spinOn = false, iron = null, buildTags = [], liftM = 0.05;
  /* Load a part: the plan's beam (null outside it) and what the scene drew for it. */
  let load = null, beam = null;
  /* In Estimate flight, Build it and Load a part the drone is put together and solid, whatever the sliders say. */
  const apart = () => (flow || build || load ? 0 : pullApart), through = () => (flow || build || load ? 0 : seeThrough);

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
    if (drone) { clearFlight(); clearLoad(); scene.remove(drone.group); disposeGroup(drone.group); nameObjs.forEach((o) => o.element.remove()); }
    airframe = af; kit = k; if (lab) labels = lab;
    drone = buildDrone(af, k);
    scene.add(drone.group); drone.group.updateMatrixWorld(true);
    const ctx = { bodyRadiusM: af.bodyRadiusM, armLengthM: af.armLengthM, heightM: drone.topY + drone.gearDepthM };
    parts = drone.items.map((it) => {
      const box = new THREE.Box3().setFromObject(it), c = box.getCenter(new THREE.Vector3());
      const o = pullApartOffset(it.userData.groupKey, c, ctx);
      return { it, home: it.position.clone(), off: new THREE.Vector3(o.x, o.y, o.z), minY: box.min.y, box, step: -1 };
    });
    liftM = 0.5 * PULL_APART_UNITS.vertical * ctx.heightM;
    caps = [];
    for (const it of drone.groups.find((g) => g.key === "motors")?.items ?? []) {
      const cap = it.getObjectByName(SPIN_PART), r = af.rotors.find((q) => q.motor === it.userData.motorNumber);
      if (cap && r) caps.push({ cap, motor: r.motor, sign: capSpinSign(r.rotation, Math.abs(it.rotation.x) > 1) });
    }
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
    if (build) setBuild(build);
    if (load) { const l = load; load = null; setLoad(l); }
  }

  /* ── Build it ── */
  function clearBuild() {
    for (const o of buildTags) { o.element.remove(); o.parent?.remove(o); }
    buildTags = [];
    if (iron) { scene.remove(iron.group); disposeGroup(iron.group); iron = null; }
    bringIn = null; fly = null; spinOn = false;
    for (const c of caps) c.cap.rotation.y = 0;
    for (const p of parts) { p.it.visible = true; p.step = -1; }
  }
  function setBuild(b) {
    const was = !!build;
    clearBuild();
    build = b ?? null;
    if (build && flow) { flow = null; flowTags = []; clearFlight(); }
    if (build && load) { clearLoad(); load = null; }
    if (build) for (const p of parts) p.step = stepOfItem(build.steps, p.it.userData.groupKey, p.it.name);
    apply();
    if (build) goStep(buildStep, false); else if (was) frameCamera();
  }
  /* The box the camera moves to: the step's focus groups (or what it brings in), as far as they are fitted; for a
     step on one part, the first of the first group and the nearest of each other one. */
  function focusBox(st) {
    const box = new THREE.Box3(), keys = st.focus.length ? st.focus : st.adds.map((a) => a.group);
    const fitted = (k) => parts.filter((p) => p.it.userData.groupKey === k && p.it.visible);
    if (st.one && keys.length) {
      const first = fitted(keys[0])[0];
      if (first) {
        box.copy(first.box);
        const c = first.box.getCenter(new THREE.Vector3()), d = (p) => p.box.getCenter(new THREE.Vector3()).distanceTo(c);
        for (const k of keys.slice(1)) { const near = fitted(k).sort((a, b) => d(a) - d(b))[0]; if (near) box.union(near.box); }
      }
    } else for (const k of keys) for (const p of fitted(k)) box.union(p.box);
    if (box.isEmpty()) for (const p of parts) if (p.it.visible) box.union(p.box);
    return box;
  }
  function goStep(i, animate) {
    const steps = build.steps;
    buildStep = Math.max(0, Math.min(steps.length - 1, i | 0));
    const st = steps[buildStep], moving = animate && !still;
    for (const o of buildTags) { o.element.remove(); o.parent?.remove(o); }
    buildTags = [];
    if (iron) { scene.remove(iron.group); disposeGroup(iron.group); iron = null; }
    const coming = [];
    for (const p of parts) {
      p.it.visible = p.step >= 0 && p.step <= buildStep;
      p.it.position.copy(p.home);
      if (p.step === buildStep && moving) coming.push({ p, from: p.off.lengthSq() > 1e-8 ? p.off.clone() : new THREE.Vector3(0, liftM, 0) });
    }
    bringIn = coming.length ? { t0: null, parts: coming } : null;
    for (const p of coming) p.p.it.position.add(p.from);
    spinOn = !!st.spin;
    if (!spinOn) for (const c of caps) c.cap.rotation.y = 0;
    /* The camera keeps the direction the reader turned it to and moves to the step's parts. */
    const box = focusBox(st), c = box.getCenter(new THREE.Vector3()), r = Math.max(0.03, box.getBoundingSphere(new THREE.Sphere()).radius);
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * Math.max(camera.aspect, 0.3);
    const dist = Math.min(baseDist, Math.max(0.42 * baseDist, (1.3 * r) / Math.min(tv, th)));
    const dir = camera.position.clone().sub(controls.target).normalize(), pos = c.clone().addScaledVector(dir, dist);
    if (moving) fly = { t0: null, from: [controls.target.clone(), camera.position.clone()], to: [c, pos] };
    else { fly = null; controls.target.copy(c); camera.position.copy(pos); }
    if (st.solder) {
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
      if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
      iron = makeIron(new THREE.Vector3(c.x, box.max.y + 0.002, c.z), right.normalize().multiplyScalar(-0.6).add(new THREE.Vector3(0, 0.8, 0)).normalize());
      scene.add(iron.group);
    }
    if (st.tags && css) for (const t of build.motorTags ?? []) {
      const it = drone.groups.find((g) => g.key === "motors")?.items.find((m) => m.userData.motorNumber === t.motor);
      if (!it) continue;
      const bx = new THREE.Box3().setFromObject(it), el = document.createElement("div");
      el.textContent = t.text; el.dataset.ddBuildTag = String(t.motor);
      Object.assign(el.style, { font: "600 11px/1.3 'IBM Plex Sans', system-ui, sans-serif", color: pal.ink, background: pal.chip,
        border: `1px solid ${pal.edge}`, borderRadius: "4px", padding: "1px 6px", whiteSpace: "nowrap", pointerEvents: "none" });
      const o = new CSS2DObject(el);
      o.position.copy(it.worldToLocal(new THREE.Vector3((bx.min.x + bx.max.x) / 2, Math.max(bx.max.y, bx.min.y) + 0.012, (bx.min.z + bx.max.z) / 2)));
      o.center.set(0.5, 1);
      it.add(o); buildTags.push(o);
    }
    tidy = true;
  }
  /* A soldering iron, drawn to an ordinary size: its tip at the joint, its grip up and to the left of the view. */
  function makeIron(tip, axis) {
    const g = new THREE.Group(); g.name = "soldering-iron";
    const metal = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.9, roughness: 0.3 });
    const grip = new THREE.MeshStandardMaterial({ color: 0x2a323c, roughness: 0.7 });
    const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
    add(new THREE.ConeGeometry(0.0025, 0.012, 16), metal, 0.006).rotation.x = Math.PI;
    add(new THREE.CylinderGeometry(0.0025, 0.0025, 0.058, 16), metal, 0.041);
    add(new THREE.CylinderGeometry(0.010, 0.012, 0.10, 24), grip, 0.12);
    const hot = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 16, 12), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 2 }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.011, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.35, depthWrite: false }));
    g.add(hot, halo);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
    g.position.copy(tip);
    return { group: g, halo };
  }

  /* ── Load a part ── */
  const LOAD_INK = { up: 0x1f8a70, down: 0xc0392b, ring: 0xb01c1c, held: 0x9aa6b2 };
  const cLoad = new THREE.Color();
  const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const groupItems = (key) => drone?.groups.find((g) => g.key === key)?.items ?? [];
  function clearLoad() {
    if (!beam) return;
    for (const o of beam.tags) { o.element.remove(); o.parent?.remove(o); }
    beam.arm.remove(beam.group); disposeGroup(beam.group);
    beam.tube.visible = true;
    for (const m of beam.moved) m.obj.position.copy(m.home);
    for (const b of beam.bent) { b.mesh.geometry.dispose(); b.mesh.geometry = b.geo; }
    beam = null;
  }
  function setLoad(l) {
    const was = !!load;
    clearLoad();
    load = l ?? null;
    if (load && flow) { flow = null; flowTags = []; clearFlight(); }
    if (load && build) { clearBuild(); build = null; }
    apply();
    if (load && drone) { makeBeam(); if (!was) aimAtArm(); apply(); } else if (was) frameCamera();
  }
  function loadTag(parent, at, text, cy, key) {
    if (!css) return null;
    const el = document.createElement("div");
    el.textContent = text; el.dataset.ddLoadTag = key;
    Object.assign(el.style, { font: "600 11px/1.3 'IBM Plex Sans', system-ui, sans-serif", color: pal.ink, background: pal.chip,
      border: `1px solid ${pal.edge}`, borderRadius: "4px", padding: "1px 6px", whiteSpace: "nowrap", pointerEvents: "none" });
    const o = new CSS2DObject(el);
    o.position.copy(at); o.center.set(0.5, cy);
    parent.add(o); beam.tags.push(o);
    return o;
  }
  /* The arm whose line is motor 1's; its tube swapped for the beam, the parts out on it moved with the bend. */
  function makeBeam() {
    const want = Math.PI / 2 - load.phi, arms = groupItems("arms");
    const arm = arms.reduce((a, b) => (angleGap(b.rotation.y, want) < angleGap(a.rotation.y, want) ? b : a), arms[0]);
    const tube = arm?.getObjectByName(LOAD_PARTS.tube);
    if (!arm || !tube) return;
    const r = tube.geometry.parameters.radiusTop, len = tube.geometry.parameters.height;
    const x0 = tube.position.x - len / 2, x1 = tube.position.x + len / 2, edge = Math.min(Math.max(load.clampM, x0), x1);
    const NH = 6, NF = 90, NR = 28, xs = [];
    for (let i = 0; i <= NH; i++) xs.push(x0 + ((edge - x0) * i) / NH);
    for (let i = 1; i <= NF; i++) xs.push(edge + ((x1 - edge) * i) / NF);
    const pos = new Float32Array(xs.length * (NR + 1) * 3), col = new Float32Array(xs.length * (NR + 1) * 3), idx = [];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    let shareMax = 0;
    xs.forEach((x, i) => {
      const p = beamAt(load, x);
      for (let j = 0; j <= NR; j++) {
        const t = (j / NR) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t), k = (i * (NR + 1) + j) * 3;
        pos[k] = x; pos[k + 1] = p.y * load.ex + r * cs; pos[k + 2] = p.z * load.ex + r * sn;
        if (p.held) cLoad.setHex(LOAD_INK.held);
        else { const f = fibreShare(load.ref, p.top, p.side, cs, sn), c = rampColour(f); shareMax = Math.max(shareMax, f); cLoad.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); }
        col[k] = cLoad.r; col[k + 1] = cLoad.g; col[k + 2] = cLoad.b;
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setIndex(idx); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const group = new THREE.Group(); group.name = "load-beam";
    const bent = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }));
    bent.castShadow = true; group.add(bent);
    tube.visible = false; arm.add(group);
    beam = { arm, tube, group, tags: [], moved: [], bent: [], r, rings: xs.length, shareMax, ring: null, dot: null };
    const at = (x) => { const p = beamAt(load, x); return new THREE.Vector3(0, p.y * load.ex, p.z * load.ex); };
    const move = (obj, d) => { beam.moved.push({ obj, home: obj.position.clone(), d }); obj.position.add(d); };
    for (const ch of [...arm.children]) if (ch !== tube && ch !== group && ch.position.x > load.clampM) move(ch, at(ch.position.x));
    const toWorld = (v) => v.clone().applyQuaternion(arm.quaternion);
    const tip = toWorld(at(load.tipM));
    for (const key of ["motors", "props"]) for (const it of groupItems(key)) if (load.motors.includes(it.userData.motorNumber)) move(it, tip);
    /* The speed controller and the wires along this arm bend with it, so nothing comes loose from the motor: each vertex
       out past the plate edge moved as the tube is there. A speed controller on this arm bends whole; of the rest only
       what lies along the tube (a 4-in-1 board's leads). Put back as they were on leaving. */
    drone.group.updateMatrixWorld(true);
    const armInv = arm.matrixWorld.clone().invert(), v = new THREE.Vector3();
    for (const it of groupItems("escs")) {
      const band = load.escM != null && angleGap(it.rotation.y, arm.rotation.y) < 1e-3 ? Infinity : 3 * r;
      it.traverse((m) => {
        if (!m.isMesh) return;
        const toArm = new THREE.Matrix4().multiplyMatrices(armInv, m.matrixWorld), back = toArm.clone().invert();
        const geo = m.geometry.clone(), p = geo.attributes.position;
        let hit = false;
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(toArm);
          if (v.x <= load.clampM || Math.abs(v.z) > band) continue;
          v.add(at(v.x)).applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z); hit = true;
        }
        if (!hit) { geo.dispose(); return; }
        geo.computeBoundingBox(); geo.computeBoundingSphere();
        beam.bent.push({ mesh: m, geo: m.geometry }); m.geometry = geo;
      });
    }
    /* Arrows: drawn to the largest load; a lift from above the propeller, a weight from under the tube. */
    drone.group.updateMatrixWorld(true);
    const props = new THREE.Box3();
    for (const it of groupItems("props")) if (load.motors.includes(it.userData.motorNumber)) props.union(new THREE.Box3().setFromObject(it));
    const propTop = props.isEmpty() ? 4 * r : arm.worldToLocal(new THREE.Vector3(0, props.max.y, 0)).y;
    loadTag(group, new THREE.Vector3(load.clampM, r + 0.006, 0), load.clampText, 1, "clamp");
    for (const a of load.arrows) {
      const d = at(a.xM), len = load.spanM * (0.12 + 0.45 * a.rel);
      const o = a.up ? new THREE.Vector3(a.xM, propTop + 0.004, d.z) : new THREE.Vector3(a.xM, d.y - r - 0.003, d.z);
      group.add(new THREE.ArrowHelper(new THREE.Vector3(0, a.up ? 1 : -1, 0), o, len, a.up ? LOAD_INK.up : LOAD_INK.down, Math.min(0.022, 0.35 * len), Math.min(0.014, 0.22 * len)));
      loadTag(group, new THREE.Vector3(a.xM, o.y + (a.up ? len + 0.004 : -len - 0.004), d.z), a.text, a.up ? 1 : 0, `arrow-${a.key}`);
    }
    /* The turning reaction: an arc under the motor, its head the way the arm is turned. */
    if (load.couple) {
      const R0 = 2.6 * r, d = at(load.tipM), y0 = d.y - r - 0.012, ink = new THREE.MeshBasicMaterial({ color: LOAD_INK.up });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(R0, 0.0011, 8, 48, Math.PI * 1.5), ink);
      arc.rotation.x = Math.PI / 2; arc.position.set(load.tipM, y0, d.z); group.add(arc);
      /* The arc runs from +x towards +z, clockwise seen from above: its far end for a clockwise turn, its near end the other way. */
      const cw = load.couple.sign < 0, end = cw ? new THREE.Vector3(0, 0, -R0) : new THREE.Vector3(R0, 0, 0), dir = cw ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, -1);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.011, 14), ink.clone());
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); head.position.set(load.tipM, y0, d.z).add(end); group.add(head);
      loadTag(group, new THREE.Vector3(load.tipM + R0, y0, d.z), load.couple.text, 0.5, "couple")?.center.set(0, 0.5);
    }
    /* The weak point: a ring round the tube and a dot on its most squeezed fibre. */
    const w = load.weak, wd = at(w.xM);
    beam.ring = new THREE.Mesh(new THREE.TorusGeometry(1.9 * r, 0.0012, 8, 40), new THREE.MeshBasicMaterial({ color: LOAD_INK.ring, transparent: true, opacity: 0.9, depthWrite: false }));
    beam.ring.rotation.y = Math.PI / 2; beam.ring.position.set(w.xM + 0.002, wd.y, wd.z);
    beam.dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.0015, 0.25 * r), 16, 12), new THREE.MeshBasicMaterial({ color: LOAD_INK.ring }));
    beam.dot.position.set(w.xM + 0.002, wd.y + r * w.cos, wd.z + r * w.sin);
    beam.ring.visible = beam.dot.visible = !!w.on; group.add(beam.ring, beam.dot);
    if (w.on) loadTag(group, new THREE.Vector3(w.xM, wd.y + (w.cos >= 0 ? 1 : -1) * (1.9 * r + 0.006), wd.z), w.text, w.cos >= 0 ? 1 : 0, "weak");
    tidy = true;
  }
  /* The camera looks at the arm from its side, a little above, on the side the reader is already looking from. */
  function aimAtArm() {
    if (!beam) return;
    const box = new THREE.Box3().setFromObject(beam.arm);
    for (const key of ["motors", "props"]) for (const it of groupItems(key)) if (load.motors.includes(it.userData.motorNumber)) box.union(new THREE.Box3().setFromObject(it));
    const c = box.getCenter(new THREE.Vector3()), rad = Math.max(0.03, box.getBoundingSphere(new THREE.Sphere()).radius);
    const along = new THREE.Vector3(1, 0, 0).applyQuaternion(beam.arm.quaternion), side = new THREE.Vector3(0, 0, 1).applyQuaternion(beam.arm.quaternion);
    if (side.dot(camera.position.clone().sub(controls.target)) < 0) side.negate();
    const dir = side.multiplyScalar(0.9).addScaledVector(along, 0.25).add(new THREE.Vector3(0, 0.38, 0)).normalize();
    const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), th = tv * Math.max(camera.aspect, 0.3);
    controls.target.copy(c); camera.position.copy(c).addScaledVector(dir, (1.15 * rad) / Math.min(tv, th));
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
    if (flow && load) { clearLoad(); load = null; }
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
    for (const o of nameObjs) o.visible = namesOn && !flow && !build && !load;
    if (beam) for (const m of beam.moved) m.obj.position.copy(m.home).add(m.d);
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
    if (build) { giveWay(buildTags); return; }
    if (load) { giveWay([...(beam?.tags ?? [])].sort((a, b) => LOAD_TAG_ORDER(a) - LOAD_TAG_ORDER(b))); return; }
    if (!namesOn) return;
    giveWay([...nameObjs].sort((a, b) => {
      const ka = a.element.dataset.ddName, kb = b.element.dataset.ddName, la = lit.includes(ka) ? 0 : 1, lb = lit.includes(kb) ? 0 : 1;
      return la - lb || NAME_ORDER.indexOf(ka) - NAME_ORDER.indexOf(kb);
    }));
  }
  const LOAD_TAG_ORDER = (o) => ["weak", "clamp", "couple"].indexOf(o.element.dataset.ddLoadTag) + 1 || 9;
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
    if (flow || build || load || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; return; }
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
    if (build) buildFrame(now, dt);
    if (beam?.ring?.visible && !still) { beam.ring.material.opacity = 0.55 + 0.4 * Math.sin(now / 160); dirty = Math.max(dirty, 1); }
    if (moving || dirty > 0) { renderer.render(scene, camera); css?.render(scene, camera); tidy = true; if (dirty > 0) dirty--; }
    if (tidy && now - lastTidy > 150) { lastTidy = now; tidy = false; declutter(); }
  }

  /* Build it moves only while a step's parts come in, the camera moves, the motors turn or the iron glows. */
  const ease = (k) => 1 - (1 - k) ** 3;
  let spun = 0;
  function buildFrame(now, dt) {
    if (bringIn) {
      if (bringIn.t0 == null) bringIn.t0 = now;
      const k = Math.min(1, (now - bringIn.t0) / (1000 * BUILD_TIMING.bringInS)), e = ease(k);
      for (const q of bringIn.parts) q.p.it.position.copy(q.p.home).addScaledVector(q.from, 1 - e);
      if (k >= 1) bringIn = null;
      dirty = Math.max(dirty, 1);
    }
    if (fly) {
      if (fly.t0 == null) fly.t0 = now;
      const k = Math.min(1, (now - fly.t0) / (1000 * BUILD_TIMING.flyS)), e = ease(k);
      controls.target.lerpVectors(fly.from[0], fly.to[0], e); camera.position.lerpVectors(fly.from[1], fly.to[1], e);
      if (k >= 1) fly = null;
      dirty = Math.max(dirty, 1);
    }
    if (still || dt <= 0) return;
    if (spinOn) { for (const c of caps) c.cap.rotation.y += c.sign * 2 * Math.PI * BUILD_TIMING.spinRevS * dt; spun += dt; dirty = Math.max(dirty, 1); }
    if (iron) { iron.halo.material.opacity = 0.3 + 0.15 * Math.sin(now / 160); dirty = Math.max(dirty, 1); }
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
      if (f && build) { clearBuild(); build = null; frameCamera(); }
      if (f && load) { clearLoad(); load = null; frameCamera(); }
      const d = camera.position.distanceTo(controls.target), was = baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      setFlight(f, tags);
      const want = (d / was) * baseDist * (1 + PULL_APART_UNITS.cameraBack * apart());
      camera.position.sub(controls.target).setLength(want).add(controls.target);
    },
    /* The build plan (build-plan.js) to put the drone together step by step, or null; then the step to show. */
    setBuild: (b) => setBuild(b),
    setBuildStep: (i) => { if (build) goStep(i, true); },
    /* The load plan's beam (load-plan.js) for the arm of motor 1, or null. */
    setLoad: (l) => setLoad(l),
    select: (k) => { lit = groupsOf(k); tint(); tidy = true; },
    setDark(d) {
      pal = STAGE[d ? "dark" : "light"]; scene.background = new THREE.Color(pal.bg); floor.material.opacity = pal.shadow; drawFlow();
      for (const o of [...nameObjs, ...flowTagObjs, ...buildTags, ...(beam?.tags ?? [])]) Object.assign(o.element.style, { color: pal.ink, background: pal.chip, border: `1px solid ${pal.edge}` });
      tint();
    },
    resize: () => { resize(); },
    /* What the scene is showing, for the panel's own record (data-dd-scene). */
    state: () => ({
      groups: drone ? drone.groups.map((g) => g.key) : [],
      shells: shells.length, shellOpacity: shells.length ? +shells[0].m.material.opacity.toFixed(3) : null,
      moved: +Math.max(0, ...parts.map((p) => p.it.position.distanceTo(p.home))).toFixed(4),
      lit: [...lit], names: nameObjs.filter((o) => o.visible).length,
      mode: flow ? "flight" : build ? "build" : load ? "load" : "inside", flowRotors: flowCentres.length, flowLines: flowParts.length, flowSteps, still,
      flowTags: flowTagObjs.map((o) => o.element.dataset.ddFlowTag),
      buildStep: build ? buildStep : null, items: parts.length, shown: parts.filter((p) => p.it.visible).length,
      shownGroups: [...new Set(parts.filter((p) => p.it.visible).map((p) => p.it.userData.groupKey))],
      unplaced: build ? parts.filter((p) => p.step < 0).length : null, coming: bringIn ? bringIn.parts.length : 0,
      spinning: spinOn ? caps.length : 0, spinSigns: caps.map((c) => c.sign), spun: +spun.toFixed(2), iron: !!iron,
      buildTags: buildTags.map((o) => o.element.dataset.ddBuildTag),
      load: beam ? { ex: load.ex, rings: beam.rings, shareMax: +beam.shareMax.toFixed(3), moved: beam.moved.length, bent: beam.bent.length, tubeHidden: !beam.tube.visible,
        tipMoved: +Math.max(0, ...beam.moved.filter((m) => m.obj.userData.groupKey === "motors").map((m) => m.obj.position.distanceTo(m.home))).toFixed(5),
        arrows: load.arrows.length, couple: !!load.couple, weak: !!beam.ring?.visible, tags: beam.tags.map((o) => o.element.dataset.ddLoadTag) } : null,
    }),
    dispose() {
      alive = false; cancelAnimationFrame(raf); io?.disconnect(); controls.removeEventListener("change", wake); controls.dispose();
      clearFlight(); clearBuild(); clearLoad();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp);
      nameObjs.forEach((o) => o.element.remove());
      disposeGroup(scene); env.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
    },
  };
  for (const k of Object.keys(api)) { const f = api[k]; api[k] = (...a) => { const r = f(...a); wake(); return r; }; }
  return api;
}
