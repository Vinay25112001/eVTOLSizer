/* =====================================================================
   EVTOL PACK VIEW — the 3D pack (three.js, lazy-loaded; never server-rendered)
   =====================================================================
   mountPack draws the plan (pack-plan.js) on the cutaway kit's stage:
   every cell the sizer counted, in its parallel groups, joined group to
   group by nickel plates that alternate top and bottom, wrapped into
   modules, the modules strung by bus bars through the junction box, all
   in a tray. Three views: assembled (lid on), cutaway (lid off, module 1
   opened) and exploded (layers lifted apart). Markers run along the bus
   bars at a speed in proportion to the pack current, hover or cruise.

   THE SCENE OWNS NO NUMBERS. Positions, counts and label text are the
   plan's; the scene adds only the look, the explode offsets and the
   marker speed scale, none of which is a figure of the aircraft.
   ===================================================================== */
import * as THREE from "three";
import { createStage, box, cyl, tube, along, ease } from "../cutaway/kit.js";
import { moduleCells } from "./pack-plan.js";

export const PACK_VIEWS = Object.freeze(["assembled", "cutaway", "exploded"]);
const MARKER_SPEED = 0.25;   // m/s along the bars at the hover current: a drawing speed, not a drift velocity
const MARKERS_PER_BAR = 4;

export function mountPack({ canvas, labelLayer, plan, dark = false, onPick, onHover }) {
  const st = createStage({ canvas, labelLayer, dark, onPick, onHover, ariaLabel: "Battery pack: the sized cells, module by module" });
  let P = plan, view = "cutaway", phase = "hover", hl = null, hlBox = null;
  let S = null;                  // the built parts
  let tMove = 1;                 // 0..1 through a view change
  let fromPose = null, toPose = null;

  function build() {
    st.clear();
    const M = st.mats, L = P.layout3d, ink = M.ink, soft = M.inkSoft;
    const pitch = L.pitch, r = L.cellD / 2, h = L.cellH;
    const pack = new THREE.Group(); pack.position.set(-(L.box.x0 + L.box.x1) / 2, 0, 0); st.root.add(pack);
    st.floor(Math.max(...L.dims) * 2.4, -0.03);
    const targets = {};
    const tgt = (k, o) => ((targets[k] ||= []).push(o), o);

    /* the tray: floor, see-through walls, lid, vent valve, mounting lugs */
    const B = L.box, TW = B.x1 - B.x0, TD = B.z1 - B.z0, TH = B.y1 - B.y0, cx = (B.x0 + B.x1) / 2;
    const tray = new THREE.Group(); pack.add(tray);
    const flo = box(TW, 0.01, TD, M.al, ink); flo.position.set(cx, B.y0 - 0.005, 0);
    const walls = box(TW, TH, TD, M.alGlass, soft); walls.position.set(cx, B.y0 + TH / 2, 0);
    const vent = cyl(0.025, 0.012, M.dark, 18, ink); vent.rotation.z = Math.PI / 2; vent.position.set(B.x1 + 0.006, B.y0 + TH * 0.6, TD * 0.3);
    tray.add(flo, walls, vent);
    for (const fx of [0.12, 0.5, 0.88]) for (const sz of [-1, 1]) {
      const lug = box(0.07, 0.02, 0.05, M.al, ink); lug.position.set(B.x0 + fx * TW, B.y0 + 0.01, sz * (TD / 2 + 0.025)); tray.add(lug);
    }
    st.pickable(tray, "tray"); tgt("tray", tray);
    const lid = box(TW, 0.006, TD, M.lid, soft); lid.position.set(cx, B.y1 + 0.003, 0); pack.add(lid); st.pickable(lid, "tray");

    /* modules */
    const cellGeo = new THREE.CylinderGeometry(r, r, h, 14), capGeo = new THREE.CylinderGeometry(r * 0.34, r * 0.34, 0.002, 10);
    const mods = L.modules.map((m) => {
      const s = m.series, perRow = Math.ceil(s / 2), side = m.side, [mx, my] = m.center;
      const grp = new THREE.Group(); pack.add(grp);
      const yb = my - m.size[1] / 2 + 0.004;
      /* where each cell stands and which way up, and the plates: the plan's (moduleCells), drawn as given */
      const MC = moduleCells(m, L), foot = MC.groups, N = MC.cells.length;
      const cells = new THREE.InstancedMesh(cellGeo, M.cell, N), caps = new THREE.InstancedMesh(capGeo, M.cellCap, N);
      const mtx = new THREE.Matrix4();
      MC.cells.forEach((c, n) => {
        mtx.makeTranslation(c.x, yb + h / 2, c.z); cells.setMatrixAt(n, mtx);
        mtx.makeTranslation(c.x, c.plusUp ? yb + h + 0.001 : yb - 0.001, c.z); caps.setMatrixAt(n, mtx);   // the + cap
      });
      grp.add(cells, caps);
      st.pickable(cells, "cell");
      for (const { a, b, top } of MC.plates) {
        const x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1), z0 = Math.min(a.za, a.zb, b.za, b.zb), z1 = Math.max(a.za, a.zb, b.za, b.zb);
        const pl = box(x1 - x0 - 0.003, 0.0015, z1 - z0 - 0.003, M.nickel, soft);
        pl.position.set((x0 + x1) / 2, top ? yb + h + 0.003 : yb - 0.003, (z0 + z1) / 2);
        grp.add(st.pickable(pl, "plate"));
      }
      /* the casing, its length its own: a 14S module is shorter than a 16S slot */
      const { zIn, zOut } = MC, len = Math.abs(zOut - zIn);
      const key = s === L.split[0] ? "module" : "oddModule";
      const cas = box(m.size[0], m.size[1], len, M.mica, ink); cas.position.set(mx, my, (zIn + zOut) / 2);
      const endPlate = box(m.size[0], m.size[1], 0.006, M.dark, ink); endPlate.position.set(mx, my, zIn + side * 0.003);
      grp.add(st.pickable(cas, key), endPlate);
      /* terminals at the spine end, + capped orange */
      for (const [p, isPlus] of [[m.plus, true], [m.minus, false]]) {
        const post = cyl(0.008, 0.024, M.copper, 14, ink); post.position.set(p[0], p[1] + 0.01, p[2] - side * 0.02);
        const capT = cyl(0.011, 0.006, isPlus ? M.hv : M.dark, 14); capT.position.set(p[0], p[1] + 0.024, p[2] - side * 0.02);
        grp.add(post, capT);
      }
      /* the cell-monitoring board on top, by the terminals */
      const sense = box(m.size[0] * 0.5, 0.004, 0.05, M.pcb, ink); sense.position.set(mx, my + m.size[1] / 2 + 0.004, zIn + side * 0.06);
      grp.add(st.pickable(sense, "sense"));
      if (m.index === 0) {
        tgt("module", cas); tgt("sense", sense); tgt("plate", grp.children.find((o) => o.userData.pickKey === "plate"));
        const proxy = new THREE.Mesh(new THREE.BoxGeometry(pitch, h, pitch), M.pick); proxy.visible = false;
        proxy.position.set(foot[0].x0 + pitch / 2, yb + h / 2, foot[0].za + side * pitch / 2); grp.add(proxy); tgt("cell", proxy);
        /* labels spread over the module: its name above the middle, the cell at the far end; the monitoring
           board, by the junction box, is named by a click and the parts list rather than a fourth label there */
        grp.add(st.label(P.labels.module, [mx, my + m.size[1] / 2 + 0.12, (zIn + zOut) / 2], "module"));
        const far = foot[perRow];   // the outer group of the far half: clear of the module name
        grp.add(st.label(P.labels.cell, [far.x0 + pitch / 2, yb + h + 0.02, far.zb - side * pitch / 2], "cell"));
      }
      if (key === "oddModule") { tgt("oddModule", cas); grp.add(st.label(P.labels.oddModule, [mx, my + m.size[1] / 2 + 0.05, (zIn + zOut) / 2], "oddModule")); }
      return { m, grp, cas, sense };
    });

    /* the junction box: contactors, pre-charger, fuse, current sensor, isolation monitor, BMS, connectors */
    const J = L.jb, jb = new THREE.Group(); jb.position.set(...J.center); pack.add(jb);
    const [jw, jh, jd] = J.size;
    jb.add(box(jw, jh, jd, M.alGlass, ink));
    const cA = cyl(0.028, 0.07, M.dark, 18, ink), cB = cyl(0.028, 0.07, M.dark, 18, ink);
    cA.position.set(0.03, -jh / 2 + 0.035, -jd * 0.25); cB.position.set(0.03, -jh / 2 + 0.035, jd * 0.25);
    const pre = cyl(0.014, 0.04, M.dark, 14, ink); pre.position.set(-0.05, -jh / 2 + 0.02, -jd * 0.08);
    const res = box(0.028, 0.018, 0.05, M.white, ink); res.position.set(-0.05, -jh / 2 + 0.009, jd * 0.02);
    const fuse = cyl(0.016, 0.08, M.white, 14, ink); fuse.rotation.x = Math.PI / 2; fuse.position.set(-0.03, -jh / 2 + 0.03, jd * 0.14);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 8, 20), M.dark); ring.rotation.y = Math.PI / 2; ring.position.set(0.07, -jh / 2 + 0.035, -jd * 0.25);
    const idu = box(0.05, 0.03, 0.05, M.al, ink); idu.position.set(-0.07, -jh / 2 + 0.015, -jd * 0.32);
    const bms = box(0.01, jh * 0.6, jd * 0.3, M.pcb, ink); bms.position.set(-jw / 2 + 0.012, 0, jd * 0.3);
    jb.add(cA, cB, pre, res, fuse, ring, idu, bms);
    for (const dz of [-0.06, 0.06]) { const c = cyl(0.026, 0.05, M.hv, 18, ink); c.rotation.z = Math.PI / 2; c.position.set(-jw / 2 - 0.025, 0, dz); jb.add(c); }
    const lv = cyl(0.01, 0.035, M.dark, 12, ink); lv.rotation.z = Math.PI / 2; lv.position.set(-jw / 2 - 0.018, 0, jd * 0.32); jb.add(lv);
    st.pickable(jb, "junction"); tgt("junction", jb);
    jb.add(st.label(P.labels.junction, [-jw / 2, -jh / 2 - 0.04, 0], "junction"));

    /* bus bars, and the current markers on them */
    const bars = new THREE.Group(); pack.add(bars);
    const barMeshes = L.bars.map((b) => { const t = tube(b.path, 0.007, M.copper); bars.add(st.pickable(t, "busbar")); return t; });
    tgt("busbar", barMeshes[0]);
    const mid = L.bars[Math.floor(L.bars.length / 2)].path;
    bars.add(st.label(P.labels.busbar, along(mid, 0.5).toArray(), "busbar"));
    const harness = new THREE.Line(new THREE.BufferGeometry().setFromPoints(
      [new THREE.Vector3(...J.center), ...mods.map((q) => q.sense.position.clone())]), M.harness);
    bars.add(harness);
    let dots = null;
    if (P.flow) {
      dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 10, 8), M.flow, L.bars.length * MARKERS_PER_BAR);
      bars.add(dots);
    }
    tray.add(st.label(P.labels.tray, [B.x1, B.y0 + 0.02, B.z1], "tray"));

    S = { pack, tray, lid, walls, mods, jb, bars, dots, targets };
    fromPose = toPose = null; tMove = 1;
    const bb = new THREE.Box3().setFromObject(pack);
    st.frame(bb, [-1.0, 0.85, 1.2]);
    apply(1);
    highlight(hl);
  }

  /* where every moving part sits in each view */
  function poseFor(v) {
    const L = P.layout3d, out = { lid: 0, jbx: 0, mods: [] };
    if (v === "exploded") {
      out.lid = 0.45; out.jbx = -0.3;
      for (const q of S.mods) out.mods.push([q.m.row * 0.08, q.m.layer * 0.22 + 0.06, q.m.side * (L.modules.length > 2 ? 0.14 : 0)]);
    } else for (const q of S.mods) out.mods.push([0, 0, 0]);
    return out;
  }
  function apply(t) {
    if (!S) return;
    const k = ease(Math.min(1, t)), a = fromPose ?? toPose ?? poseFor(view), b = toPose ?? a;
    const lerp = (x, y) => x + (y - x) * k;
    S.lid.position.y = P.layout3d.box.y1 + 0.003 + lerp(a.lid, b.lid);
    S.lid.visible = view !== "cutaway";
    S.jb.position.x = P.layout3d.jb.center[0] + lerp(a.jbx, b.jbx);
    S.mods.forEach((q, i) => {
      q.grp.position.set(lerp(a.mods[i][0], b.mods[i][0]), lerp(a.mods[i][1], b.mods[i][1]), lerp(a.mods[i][2], b.mods[i][2]));
      q.cas.visible = !(view === "cutaway" && i === 0);
    });
    S.bars.visible = view !== "exploded";
  }
  function setView(v) {
    if (!PACK_VIEWS.includes(v) || !S) { view = v; return; }
    fromPose = poseFor(view); view = v; toPose = poseFor(v); tMove = st.reduced ? 1 : 0;
    apply(tMove); highlight(hl);
  }

  /* markers: conventional current in discharge runs from the junction box's − back to its +, so along each
     bar from its end to its start, the last bar first */
  let phaseT = 0;
  st.onFrame((dt) => {
    if (S && tMove < 1) { tMove = Math.min(1, tMove + dt / 0.8); apply(tMove); if (tMove >= 1) { fromPose = toPose; highlight(hl); } }
    if (!S?.dots || !P.flow) return;
    const L = P.layout3d, I = phase === "hover" ? P.flow.hover : P.flow.cruise;
    if (!st.reduced) phaseT += dt * MARKER_SPEED * (I / P.flow.hover);
    const mtx = new THREE.Matrix4(), v = new THREE.Vector3();
    let n = 0;
    L.bars.forEach((b, i) => {
      const len = b.path.slice(1).reduce((s, p, j) => s + Math.hypot(...p.map((x, c) => x - b.path[j][c])), 0);
      for (let q = 0; q < MARKERS_PER_BAR; q++) {
        along(b.path, 1 - (((phaseT / Math.max(len, 0.05)) + q / MARKERS_PER_BAR) % 1), v);
        mtx.makeTranslation(v.x, v.y, v.z); S.dots.setMatrixAt(n++, mtx);
      }
    });
    S.dots.instanceMatrix.needsUpdate = true;
  });

  function highlight(key) {
    hl = key;
    if (hlBox) { st.root.remove(hlBox); hlBox.geometry.dispose(); hlBox = null; }
    const objs = (key && S?.targets[key]) || [];
    if (!objs.length) return;
    const bb = new THREE.Box3();
    for (const o of objs) { o.updateWorldMatrix(true, true); bb.expandByObject(o); }   // a hidden proxy counts: expandByObject ignores visibility
    if (bb.isEmpty()) return;
    bb.expandByScalar(0.008);
    hlBox = new THREE.Box3Helper(bb, new THREE.Color(st.palette.pick));
    st.root.add(hlBox);
  }

  build();
  return {
    setPlan(p) { P = p; build(); },
    setView, setPhase(p) { phase = p === "cruise" ? "cruise" : "hover"; },
    setLabels: st.setLabels, highlight, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { st.setDark(d); build(); },
    dispose() { st.dispose(); S = null; },
  };
}
