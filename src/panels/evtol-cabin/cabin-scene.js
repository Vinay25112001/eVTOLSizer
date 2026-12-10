/* =====================================================================
   EVTOL CABIN VIEW — the 3D cabin (three.js, lazy-loaded; never server-rendered)
   =====================================================================
   mountCabin draws the plan (cabin-plan.js) on the cutaway kit's stage:
   the sized fuselage's skin with its doors cut from it, so each door is
   exactly the skin it closes; the windscreen and door windows in glass;
   the support beams and rails round each opening; the seats, baggage,
   floor, the crush modules under the seats and the pack beneath; the
   wing, booms and rotor discs near the cabin, faint. Four views: closed,
   open (the doors swing up about their head rail or slide aft, as the
   plan decided, and the exit ellipse stands in each opening), cutaway
   (the skin turned to glass) and crash (the pack's retention load
   factors as arrows, and the seats with no crush depth left marked).

   THE SCENE OWNS NO NUMBERS. Positions, sizes, door kinds and label text
   are the plan's; the scene adds only the look, the mesh resolution, the
   arrow scale and the door motion's timing, none of them a figure of the
   aircraft.
   ===================================================================== */
import * as THREE from "three";
import { createStage, box, tube, ease } from "../cutaway/kit.js";
import { sectionFull, halfWidthAt } from "./cabin-plan.js";

export const CABIN_VIEWS = Object.freeze(["closed", "open", "cutaway", "crash"]);
const AROUND = 128, STEP = 0.05;      // the skin's mesh: points round a section, metres between sections
const ARROW_M_PER_G = 0.055;          // a load arrow's drawn length per g
const FRAME_EVERY = 0.5;              // a drawn frame ring every half metre
const SLIDE_OUT = 0.06;               // a sliding door stands off the skin as it runs aft (drawn)

export function mountCabin({ canvas, labelLayer, plan, dark = false, onPick, onHover }) {
  const st = createStage({ canvas, labelLayer, dark, onPick, onHover, ariaLabel: "Cabin: seats, doors, glass and floor in the sized fuselage" });
  let P = plan, view = "cutaway", hl = null, hlBox = null, S = null, tMove = 1, openFrom = 0, openTo = 0;
  let own = [];                         // materials made here, disposed here
  const mat = (m) => (own.push(m), m);

  function build() {
    st.clear();
    for (const m of own) m.dispose();
    own = [];
    const M = st.mats, L = P.layout3d, fus = L.fus, ink = M.ink, soft = M.inkSoft;
    const cx = (L.cab.x0 + L.cab.x1) / 2, zG = L.zGround;
    const W = (x, y, z) => [-(x - cx), z - zG, y];
    const V = (x, y, z) => new THREE.Vector3(...W(x, y, z));
    const targets = {};
    const tgt = (k, o) => ((targets[k] ||= []).push(o), o);
    const root = new THREE.Group(); st.root.add(root);

    const skinMat = mat(M.toon(0xeeeeea, { side: THREE.DoubleSide })), skinGlass = mat(M.glass(0xc9d3dc, 0.16));
    const ghost = mat(M.glass(0x9aa6b2, 0.14));
    const glassMat = mat(M.glass(0x7fb2df, 0.38)), glassSee = mat(M.glass(0x7fb2df, 0.16));
    const beamMat = mat(M.toon(0x46505c)), carbon = mat(M.toon(0x5b6270)), crush = mat(M.toon(0xd9a441));
    const pilotMat = mat(M.toon(0xe8a020)), paxMat = mat(M.toon(0x4f6f96)), packMat = mat(M.toon(0x4f86c6));
    const noCrush = mat(new THREE.MeshBasicMaterial({ color: 0xd2352b, transparent: true, opacity: 0.7, depthWrite: false }));
    const ctxMat = mat(M.glass(0xaeb7c0, 0.12)), discMat = mat(M.glass(0x8fa3b8, 0.06));
    const gaugeOk = mat(new THREE.LineBasicMaterial({ color: 0x1f9d55 })), gaugeBad = mat(new THREE.LineBasicMaterial({ color: 0xd2352b }));
    const arrowMat = mat(M.toon(0xd2352b));

    /* ── the skin, section by section, cut into skin, windscreen and doors ── */
    const xs = [];
    for (let x = fus.x0; x < fus.x1 - 1e-6; x += STEP) xs.push(x);
    xs.push(fus.x1, ...L.doors.flatMap((d) => [d.x0, d.x1]), ...L.posts, L.windX0);
    xs.sort((a, b) => a - b);
    const X = xs.filter((x, i) => i === 0 || x - xs[i - 1] > 1e-4);
    const pos = new Float32Array(X.length * AROUND * 3), pts = [];
    X.forEach((x, i) => {
      const s = sectionFull(fus, x), a = s.w / 2, b = s.h / 2, q = 2 / s.e;
      for (let k = 0; k < AROUND; k++) {
        const t = (2 * Math.PI * k) / AROUND, c = Math.cos(t), sn = Math.sin(t);
        const y = a * Math.sign(c) * Math.pow(Math.abs(c), q), z = s.zc + b * Math.sign(sn) * Math.pow(Math.abs(sn), q);
        pts.push([x, y, z]); pos.set(W(x, y, z), (i * AROUND + k) * 3);
      }
    });
    const idx = { skin: [], wind: [] };
    L.doors.forEach((d, j) => { idx[`p${j}`] = []; idx[`g${j}`] = []; });
    const front = L.doors.find((d) => d.which === "front");
    /* the windscreen's lower edge: the point round the section where the front door's belt meets the
       front post, held at that same point round every section forward, so the edge runs smooth down the nose */
    const sp = sectionFull(fus, L.posts[0]), rel = Math.max(-1, Math.min(1, (front.belt - sp.zc) / (sp.h / 2)));
    const tLow = Math.asin(Math.sign(rel) * Math.pow(Math.abs(rel), sp.e / 2));
    for (let i = 0; i < X.length - 1; i++) for (let k = 0; k < AROUND; k++) {
      const a = i * AROUND + k, b = i * AROUND + ((k + 1) % AROUND), c = (i + 1) * AROUND + k, e = (i + 1) * AROUND + ((k + 1) % AROUND);
      const m = [a, b, c, e].map((n) => pts[n]).reduce((s, p) => s.map((v, r) => v + p[r] / 4), [0, 0, 0]);
      const j = L.doors.findIndex((d) => Math.sign(m[1]) === d.side && m[0] > d.x0 && m[0] < d.x1 && m[2] > d.sill && m[2] < d.head);
      const key = j >= 0 ? (m[2] > L.doors[j].belt ? `g${j}` : `p${j}`)
        : m[0] > L.windX0 && m[0] < L.posts[0] && (2 * Math.PI * (k + 0.5)) / AROUND > tLow && (2 * Math.PI * (k + 0.5)) / AROUND < Math.PI - tLow ? "wind" : "skin";
      idx[key].push(a, b, c, b, e, c);   // outward: round the section, then aft
    }
    const full = new THREE.BufferGeometry();
    full.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    full.setIndex(Object.values(idx).flat()); full.computeVertexNormals();
    const part = (list) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", full.getAttribute("position")); g.setAttribute("normal", full.getAttribute("normal")); g.setIndex(list); return g; };
    const skin = new THREE.Mesh(part(idx.skin), skinMat); root.add(skin);
    const wind = new THREE.Mesh(part(idx.wind), glassMat); root.add(st.pickable(wind, "glass")); tgt("glass", wind);
    full.dispose();

    /* drawn frame rings and the keel and roof lines, so the glass shell reads in the cutaway */
    const frames = new THREE.Group(); root.add(frames);
    const ringAt = (x) => { const s = sectionFull(fus, x), a = s.w / 2, b = s.h / 2, q = 2 / s.e, out = [];
      for (let k = 0; k < 64; k++) { const t = (2 * Math.PI * k) / 64, c = Math.cos(t), sn = Math.sin(t);
        out.push(V(x, a * Math.sign(c) * Math.pow(Math.abs(c), q), s.zc + b * Math.sign(sn) * Math.pow(Math.abs(sn), q))); }
      return out; };
    for (let x = fus.x0 + FRAME_EVERY; x < fus.x1 - 0.2; x += FRAME_EVERY) frames.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ringAt(x)), soft));
    for (const k of [0, 16, 32, 48]) frames.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(X.filter((_, i) => i % 4 === 0).map((x) => ringAt(x)[k])), soft));
    /* ── doors: each a group about its hinge line ── */
    const doors = L.doors.map((d, j) => {
      const hinge = V((d.x0 + d.x1) / 2, d.side * d.hingeY, d.hingeZ);
      const g = new THREE.Group(); g.position.copy(hinge); root.add(g);
      const panel = new THREE.Mesh(part(idx[`p${j}`]), skinMat), pane = new THREE.Mesh(part(idx[`g${j}`]), glassMat);
      panel.position.copy(hinge).negate(); pane.position.copy(hinge).negate();
      g.add(st.pickable(panel, "door"), st.pickable(pane, "glass"));
      if (j === 0) { tgt("door", panel); tgt("door", pane); g.add(st.label(P.labels.door, [0, -(d.hingeZ - d.sill) * 0.55, d.side * 0.05], "door")); }
      return { d, g, hinge, panel, pane };
    });

    /* ── beams, head rails and sills round each opening ── */
    const beams = new THREE.Group(); root.add(beams);
    for (const side of [1, -1]) for (const x of L.posts) {
      const s = sectionFull(fus, x), z0 = s.bottom + 0.3 - L.floorT, z1 = s.top - 0.03, line = [];
      for (let n = 0; n <= 12; n++) { const z = z0 + ((z1 - z0) * n) / 12; line.push(W(x, side * (halfWidthAt(s, z) - L.postW / 2), z)); }
      const b = tube(line, L.postW / 2, beamMat); beams.add(st.pickable(b, "beam"));
      if (side === 1 && x === L.posts[1]) { tgt("beam", b); beams.add(st.label(P.labels.beam, line[8], "beam")); }
    }
    for (const d of L.doors) for (const [z, r] of [[d.hingeZ, 0.03], [d.sill, 0.022]]) {
      const yv = d.side * (halfWidthAt(sectionFull(fus, (d.x0 + d.x1) / 2), z) - 0.02);
      beams.add(tube([W(d.x0, yv, z), W(d.x1, yv, z)], r, beamMat));
    }

    /* ── the exit ellipse in each opening (open view) ── */
    const gauges = new THREE.Group(); root.add(gauges);
    for (const d of L.doors) {
      const [mn, mj] = L.ellipse, side = d.gauge === "on its side", rx = (side ? mj : mn) / 2, rz = (side ? mn : mj) / 2;
      const xc = (d.x0 + d.x1) / 2, zc = (d.sill + d.head) / 2, yv = d.side * (d.faceY + 0.03), ring = [];
      for (let n = 0; n < 72; n++) { const t = (n / 72) * 2 * Math.PI; ring.push(V(xc + rx * Math.cos(t), yv, zc + rz * Math.sin(t))); }
      const lo = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring), d.gauge ? gaugeOk : gaugeBad);
      gauges.add(st.pickable(lo, "gauge"));
      const hit = new THREE.Mesh(new THREE.PlaneGeometry(2 * rx, 2 * rz), M.pick); hit.visible = false;
      hit.position.copy(V(xc, yv, zc)); gauges.add(st.pickable(hit, "gauge"));
      if (d === L.doors[0]) { tgt("gauge", hit); gauges.add(st.label(P.labels.gauge, W(xc, yv, zc + rz + 0.06), "gauge")); }
    }

    /* ── inside: seats, baggage, floor, crush modules, the pack ── */
    const inside = new THREE.Group(); root.add(inside);
    const SW = L.seat.w, SD = L.seat.d, seatParts = [];
    for (const s of L.seats) {
      const g = new THREE.Group(); g.position.copy(V(s.x, s.y, s.floorZ)); inside.add(g);
      const m = s.role === "pilot" ? pilotMat : paxMat, key = s.role === "pilot" ? "pilot" : "passenger";
      const base = box(SD * 0.75, 0.32, SW * 0.8, carbon, soft); base.position.set(0, 0.16, 0);
      const pan = box(SD, 0.08, SW, m, ink); pan.position.set(0, 0.36, 0);
      const back = box(0.08, 0.66, SW, m, ink); back.position.set(-SD / 2 + 0.04, 0.7, 0); back.rotation.z = 0.2;
      const head = box(0.07, 0.17, SW * 0.6, m, ink); head.position.set(-SD / 2 - 0.02, 1.12, 0); head.rotation.z = 0.2;
      g.add(base, pan, back, head); st.pickable(g, key); tgt(key, g); seatParts.push(...[base, pan, back, head].map((o) => [o, o.material]));
      if (s.role === "pilot") g.add(st.label(P.labels.pilot, [0, 1.35, 0], "pilot"));
    }
    if (L.baggage) {
      const b = L.baggage, bag = box(b.l, b.h, b.w, mat(M.toon(0x8c6d4a)), ink); bag.position.copy(V(b.x, b.y, b.floorZ + b.h / 2));
      inside.add(st.pickable(bag, "baggage")); tgt("baggage", bag); inside.add(st.label(P.labels.baggage, W(b.x, b.y, b.floorZ + b.h + 0.08), "baggage"));
    }
    const rowX = [...new Set(L.seats.map((s) => s.x))].sort((a, b) => a - b);
    rowX.forEach((x, i) => {
      const xa = i === 0 ? L.cab.x0 : (rowX[i - 1] + x) / 2, xb = i === rowX.length - 1 ? L.cab.x1 : (x + rowX[i + 1]) / 2;
      const fz = L.seats.find((s) => s.x === x).floorZ, wid = 2 * halfWidthAt(sectionFull(fus, x), fz) - 0.02;
      const fl = box(xb - xa, L.floorT, wid, carbon, ink); fl.position.copy(V((xa + xb) / 2, 0, fz - L.floorT / 2));
      inside.add(st.pickable(fl, "floor")); if (i === 0) { tgt("floor", fl); inside.add(st.label(P.labels.floor, W(xa + 0.1, -wid / 2 + 0.1, fz + 0.02), "floor")); }
    });
    const marks = new THREE.Group(); root.add(marks);
    for (const s of L.seats) {
      const under = s.floorZ - L.floorT;
      if (s.depth > 0.004) { const c = box(SD * 0.9, s.depth, SW * 0.9, crush, soft); c.position.copy(V(s.x, s.y, under - s.depth / 2)); inside.add(st.pickable(c, "floor")); }
      if (s.overPack && s.depth < 0.01) { const r = box(SD, 0.006, SW, noCrush); r.position.copy(V(s.x, s.y, under - 0.004)); marks.add(st.pickable(r, "floor")); }
    }
    const pk = L.pack, pack = box(pk.l, pk.h, pk.w, packMat, ink); pack.position.copy(V(pk.x, pk.y, pk.z));
    inside.add(st.pickable(pack, "pack")); tgt("pack", pack);
    inside.add(st.label(P.labels.pack, W(pk.x + pk.l / 2, 0, pk.z - pk.h / 2 - 0.08), "pack"));

    /* ── the pack's retention load factors (crash view) ── */
    const arrows = new THREE.Group(); root.add(arrows);
    const DIR = { down: [0, -1, 0], fwd: [1, 0, 0], side: [0, 0, 1], up: [0, 1, 0], aft: [-1, 0, 0] };
    for (const { k, n } of L.loads) {
      const len = n * ARROW_M_PER_G, dv = new THREE.Vector3(...DIR[k]), o = V(pk.x, pk.y, pk.z);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 10), arrowMat), cone = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 14), arrowMat);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv);
      shaft.quaternion.copy(q); cone.quaternion.copy(q);
      shaft.position.copy(o).addScaledVector(dv, len / 2); cone.position.copy(o).addScaledVector(dv, len + 0.04);
      /* the label rides the arrow: at its tip for the short ones, part-way along the long ones, so all stay in frame */
      arrows.add(st.pickable(shaft, "pack"), cone, st.label(P.labels.loads[k], o.clone().addScaledVector(dv, Math.min(len + 0.14, 0.42)).toArray(), "pack"));
    }

    /* ── the airframe near the cabin, faint: wing, booms and arms, rotor discs ── */
    const near = new THREE.Group(); root.add(near);
    for (const c of L.ctx) {
      if (c.kind === "wing") {
        const lim = Math.min(c.half, 3), DEG = Math.PI / 180, pt = (y, chord, aft) => { const ay = Math.abs(y), le = c.x + ay * Math.tan(c.sweepDeg * DEG);
          const ch = c.root + (c.tip - c.root) * (ay / c.half); return [le + (aft ? ch : 0), y, c.z + ay * Math.tan(c.dihedralDeg * DEG)]; };
        const poly = [pt(-lim, 0, false), pt(0, 0, false), pt(lim, 0, false), pt(lim, 0, true), pt(0, 0, true), pt(-lim, 0, true)];
        const g = new THREE.BufferGeometry(), v = [];
        for (const dz of [c.t / 2, -c.t / 2]) for (const p of poly) v.push(...W(p[0], p[1], p[2] + dz));
        g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
        g.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4, 6, 10, 7, 6, 11, 10, 7, 9, 8, 7, 10, 9, 0, 6, 7, 0, 7, 1, 1, 7, 8, 1, 8, 2,
          3, 9, 10, 3, 10, 4, 4, 10, 11, 4, 11, 5, 2, 8, 9, 2, 9, 3, 5, 11, 6, 5, 6, 0]);
        g.computeVertexNormals(); near.add(new THREE.Mesh(g, ctxMat));
      } else if (c.kind === "boom") {
        near.add(tube([W(...c.a), W(...c.b)], c.r, ctxMat));
      } else if (c.kind === "rotor") {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(c.r, 48), discMat); disc.rotation.x = -Math.PI / 2; disc.position.copy(V(c.x, c.y, c.z));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(c.r, 0.012, 6, 64), ctxMat); rim.rotation.x = Math.PI / 2; rim.position.copy(disc.position);
        near.add(disc, rim);
      }
    }
    root.add(st.label(P.labels.glass, W(L.windX0 + 0.25, 0, sectionFull(fus, L.windX0 + 0.25).top + 0.05), "glass"));

    st.floor(14, 0);
    S = { root, skin, wind, doors, beams, gauges, inside, marks, arrows, near, frames, seatParts, targets, looks: { skinMat, skinGlass, glassMat, glassSee, ghost } };
    const sc = sectionFull(fus, cx);
    const bb = new THREE.Box3().setFromPoints([V(L.cab.x0 - 0.3, -sc.w / 2, sc.bottom - 0.1), V(L.cab.x1 + 0.3, sc.w / 2, sc.top + 0.1)]);
    st.frame(bb, [0.75, 0.5, 1.45]);
    openFrom = openTo = view === "open" ? 1 : 0; tMove = 1;
    apply();
    highlight(hl);
  }

  /* where the doors stand at k (0 shut, 1 open), and what each view shows */
  function apply() {
    if (!S) return;
    const k = openFrom + (openTo - openFrom) * ease(Math.min(1, tMove)), L = P.layout3d;
    for (const q of S.doors) {
      const d = q.d;
      if (d.kind === "upward") { q.g.rotation.x = -d.side * k * (L.openDeg * Math.PI) / 180; q.g.position.copy(q.hinge); }
      else { q.g.rotation.x = 0; q.g.position.set(q.hinge.x - k * (d.x1 - d.x0) * 0.95, q.hinge.y, q.hinge.z + d.side * SLIDE_OUT * Math.min(1, k * 4)); }
    }
    /* cutaway and crash turn the skin to glass, so the inside shows */
    const see = view === "cutaway" || view === "crash", lk = S.looks;
    for (const m of [S.skin, ...S.doors.map((q) => q.panel)]) m.material = see ? lk.skinGlass : lk.skinMat;
    for (const m of [S.wind, ...S.doors.map((q) => q.pane)]) m.material = see ? lk.glassSee : lk.glassMat;
    S.gauges.visible = view === "open";
    S.arrows.visible = view === "crash";
    S.marks.visible = view === "crash";
    S.frames.visible = see;
    S.near.visible = !see;                       // the wing, booms and discs explain the doors; inside views leave them out
    for (const [o, m0] of S.seatParts) o.material = view === "crash" ? lk.ghost : m0;
  }

  function setView(v) {
    if (!CABIN_VIEWS.includes(v)) return;
    const was = openFrom + (openTo - openFrom) * ease(Math.min(1, tMove));
    view = v; openFrom = was; openTo = v === "open" ? 1 : 0; tMove = st.reduced ? 1 : 0;
    apply(); highlight(hl);
  }
  st.onFrame((dt) => {
    if (S && tMove < 1) { tMove = Math.min(1, tMove + dt / 1.1); apply(); if (tMove >= 1) highlight(hl); }
  });

  function highlight(key) {
    hl = key;
    if (hlBox) { st.root.remove(hlBox); hlBox.geometry.dispose(); hlBox = null; }
    const objs = (key && S?.targets[key]) || [];
    if (!objs.length) return;
    const bb = new THREE.Box3();
    for (const o of objs) { o.updateWorldMatrix(true, true); bb.expandByObject(o); }
    if (bb.isEmpty()) return;
    bb.expandByScalar(0.02);
    hlBox = new THREE.Box3Helper(bb, new THREE.Color(st.palette.pick));
    st.root.add(hlBox);
  }

  build();
  return {
    setPlan(p) { P = p; build(); },
    setView, setLabels: st.setLabels, highlight, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { st.setDark(d); build(); },
    dispose() { for (const m of own) m.dispose(); own = []; st.dispose(); S = null; },
  };
}
