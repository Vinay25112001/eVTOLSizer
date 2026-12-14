/* =====================================================================
   TURBOFAN SCENE — the sized engine in 3D (three.js, lazy-loaded; never
   server-rendered)
   =====================================================================
   mountTurbofan draws the plan (turbofan-plan.js) on the cutaway kit's
   stage: the fan at the cycle's diameter inside a nacelle drawn round it
   (the sizer's nacelle diameter is the dashed hoop), the core
   flow path at the cycle's station areas, a blade row for every stage the
   reference engine's type-certificate data sheet counts, the annular
   combustor, the two shafts, and the nozzles (or the mixer and its one
   nozzle). Three views: assembled, cutaway (a quarter of every casing
   taken away) and half section (the near half taken away).

   Flow markers run through the core and the bypass at a speed in
   proportion to the gas velocity the cycle gives at each station, coloured
   by its total temperature on the plan's ramp. The two spools turn at the
   ratio of the plan's shaft speeds.

   THE SCENE OWNS NO NUMBERS. Radii, lengths and areas are the plan's;
   what is added here is look only: wall thicknesses, blade shapes and
   counts, the lip and plug shapes, the drawing speed of the markers and
   spools. None of them is a figure of the engine.
   ===================================================================== */
import * as THREE from "three";
import { createStage } from "../../../panels/cutaway/kit.js";
import { gasHex } from "./turbofan-plan.js";

export const TURBOFAN_VIEWS = Object.freeze(["assembled", "cutaway", "section"]);
const MARKER_SPEED = 0.006;      // drawn m/s per m/s of gas velocity
const LP_REV_S = 0.3;            // drawn LP spool speed, rev/s; the HP spool turns at the plan's N2/N1 times this
const MARKERS = { core: 140, byp: 220 };
/* blade counts and shapes: drawn, not sized */
const BLADES = { fan: 24, lpc: 64, hpc: 48, hpt: 72, lpt: 96, vane: 1.2 };
const CUTS = {
  assembled: null,
  cutaway: { start: 0, length: 1.5 * Math.PI },     // the quarter facing the camera taken away
  section: { start: 0.5 * Math.PI, length: Math.PI },
};
const DIRS = { assembled: [1.2, 0.55, 1.3], cutaway: [0.95, 0.85, 1.35], section: [0.08, 0.12, 1.6] };

export function mountTurbofan({ canvas, labelLayer, plan, dark = false, onPick, onHover }) {
  const st = createStage({ canvas, labelLayer, dark, onPick, onHover, ariaLabel: "The sized turbofan, station by station" });
  let P = plan, view = "cutaway", hl = null, hlBox = null, S = null;
  const local = [];                   // materials and geometries made here, disposed on rebuild
  const keep = (x) => (local.push(x), x);

  function build() {
    st.clear();
    for (const x of local.splice(0)) x.dispose?.();
    if (!P?.ready) { S = null; return; }
    const M = st.mats, fp = P.fp, L = fp.Lnac, R = fp.R, Rn = fp.Rdraw, cut = CUTS[view];
    const two = (m, o = {}) => { const c = keep(m.clone()); c.side = THREE.DoubleSide; Object.assign(c, o); return c; };
    const mat = {
      shell: two(view === "assembled" ? M.al : M.alGlass, view === "assembled" ? {} : { opacity: 0.22 }),
      skin: two(M.al), cap: two(M.white), hub: two(M.nickel), dark: two(M.dark), hot: two(M.copper), glass: two(M.alGlass, { opacity: 0.14 }),
      fan: keep(new THREE.MeshToonMaterial({ color: 0x5d6b7a })), comp: keep(new THREE.MeshToonMaterial({ color: 0x8e9aa6 })),
      turb: keep(new THREE.MeshToonMaterial({ color: 0xb07a4a })), vane: keep(new THREE.MeshToonMaterial({ color: 0xc3cbd3 })),
      lp: keep(new THREE.MeshToonMaterial({ color: 0x3f6fb0 })), hp: keep(new THREE.MeshToonMaterial({ color: 0xc8773a })),
    };
    const engine = new THREE.Group(); engine.position.x = -L / 2; st.root.add(engine);
    st.floor(Math.max(L * 1.6, 3), -Math.max(Rn, fp.Rsizer) - 0.25);
    const targets = {};
    const tgt = (k, o) => ((targets[k] ||= []).push(o), o);

    /* a part revolved about the engine axis (x): profile [[x, r], ...], closed if it is a solid */
    function revolve(prof, m, { closed = false, cutIt = true, key = null } = {}) {
      const g = new THREE.Group(); g.rotation.z = -Math.PI / 2;
      const c = cutIt ? cut : null;
      const pts = prof.map(([x, r]) => new THREE.Vector2(Math.max(r, 1e-4), x));
      if (closed) pts.push(pts[0].clone());
      const lathe = new THREE.Mesh(keep(new THREE.LatheGeometry(pts, 72, c?.start ?? 0, c?.length ?? 2 * Math.PI)), m);
      g.add(lathe);
      if (c && closed) {
        const shape = new THREE.Shape(prof.map(([x, r]) => new THREE.Vector2(r, x)));
        for (const phi of [c.start, c.start + c.length]) {
          const cap = new THREE.Mesh(keep(new THREE.ShapeGeometry(shape)), mat.cap);
          cap.rotation.y = phi - Math.PI / 2; g.add(cap);
        }
      }
      if (key) { st.pickable(g, key); tgt(key, g); }
      engine.add(g);
      return g;
    }
    const X = fp.X, sep = P.kind === "separate";
    const rowsA = Object.fromEntries(P.rows.map((s) => [s.id, s.A]));
    const coreAt = (x) => {                         // the plan's flow path, hub and tip, at an axial place
      const c = fp.core;
      if (x <= c[0].x) return c[0];
      for (let i = 1; i < c.length; i++) if (x <= c[i].x) {
        const f = (x - c[i - 1].x) / (c[i].x - c[i - 1].x);
        return { x, rh: c[i - 1].rh + f * (c[i].rh - c[i - 1].rh), rt: c[i - 1].rt + f * (c[i].rt - c[i - 1].rt) };
      }
      return c[c.length - 1];
    };
    const wall = 0.035 * R;                         // drawn wall thickness
    const last = fp.core[fp.core.length - 1];

    /* ── the nacelle: lip, fan case, bypass duct wall, outer skin ── */
    const lipIn = 0.95 * R, fanX = X.fan;
    let nac;
    if (sep) {
      const rc = last.rt + 2 * wall;                       // the core cowl under the fan nozzle
      const rbo = Math.sqrt(rc * rc + (rowsA.bn ?? 0) / Math.PI);   // the fan nozzle's exit, from the cycle's throat area
      nac = [[0, lipIn], [0.04 * L, 0.93 * R], [fanX - 0.06 * L, R * 1.005], [fanX + 0.05 * L, R * 1.005], [X.split + 0.04 * L, 0.97 * R],
        [X.cowl, rbo], [X.cowl, rbo + 0.6 * wall], [0.5 * L, Rn * 0.94], [0.3 * L, Rn], [0.1 * L, Rn * 0.97], [0.02 * L, lipIn + 0.55 * (Rn - lipIn)],
        [-0.004 * L, lipIn + 0.25 * (Rn - lipIn)]];
      S = { rbo, rc };
    } else {
      const re = Math.sqrt((rowsA.nz ?? 0) / Math.PI);
      nac = [[0, lipIn], [0.04 * L, 0.93 * R], [fanX - 0.06 * L, R * 1.005], [fanX + 0.05 * L, R * 1.005], [X.split + 0.04 * L, 0.97 * R],
        [X.lpt1, 0.8 * R], [X.mix, 0.72 * R], [L, re], [L, re + 0.8 * wall], [0.75 * L, Rn * 0.9], [0.35 * L, Rn], [0.1 * L, Rn * 0.97],
        [0.02 * L, lipIn + 0.55 * (Rn - lipIn)], [-0.004 * L, lipIn + 0.25 * (Rn - lipIn)]];
      S = { re };
    }
    revolve(nac, mat.shell, { closed: true, key: "nacelle" });
    /* the sizer's nacelle diameter: a dashed hoop at the drawn nacelle's widest station */
    {
      const pts = Array.from({ length: 97 }, (_, i) => { const a = (2 * Math.PI * i) / 96; return new THREE.Vector3(0, fp.Rsizer * Math.cos(a), fp.Rsizer * Math.sin(a)); });
      const hoop = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(pts)), keep(new THREE.LineDashedMaterial({ color: new THREE.Color(st.palette.accent), dashSize: 0.04, gapSize: 0.03 })));
      hoop.computeLineDistances(); hoop.position.x = (sep ? 0.3 : 0.35) * L; engine.add(hoop); S.hoop = hoop;
    }

    /* ── the core: hub (inner wall) and casing (outer wall) from the plan's annuli ── */
    const xs = [];
    for (let x = X.split; x <= last.x + 1e-9; x += (last.x - X.split) / 40) xs.push(x);
    const hubProf = [[fanX, 0.3125 * R], ...xs.map((x) => [x, coreAt(x).rh])];
    const tipProf = xs.map((x) => [x, coreAt(x).rt]);
    if (sep) {
      const rp = 0.55 * last.rh, xe = fp.nozzle.coreExit, rco = Math.sqrt(rp * rp + (rowsA.cn ?? 0) / Math.PI);
      hubProf.push([xe, rp], [fp.nozzle.plug, 0.02 * R]);
      tipProf.push([xe, rco]);
      /* the core cowl: from the splitter lip over the casing to the core nozzle */
      const cowl = [[X.split, tipProf[0][1]], [X.split + 0.03 * L, tipProf[0][1] + 2 * wall], ...xs.slice(4).map((x) => [x, Math.max(coreAt(x).rt + 2.2 * wall, 0)]),
        [xe, rco + wall], [xe, rco], ...[...tipProf].reverse()];
      revolve(cowl, mat.skin, { closed: true, key: "coreNozzle" });
      S.rco = rco;
    } else {
      hubProf.push([X.mix, 0.6 * last.rh], [fp.nozzle.mixer + 0.1 * L, 0.03 * R]);
      /* the splitter and core casing up to the mixer */
      const cas = [[X.split, tipProf[0][1]], [X.split + 0.03 * L, tipProf[0][1] + 2 * wall], ...xs.slice(4).map((x) => [x, coreAt(x).rt + 2 * wall]),
        ...[...tipProf].reverse()];
      revolve(cas, mat.skin, { closed: true });
    }
    revolve([...hubProf, ...[...hubProf].reverse().map(([x, r]) => [x, Math.max(0, r - wall)])], mat.hub, { closed: true });

    /* ── the gas path itself, coloured by its total temperature (the plan's stations) ── */
    {
      const pts = P.corePath.filter((p) => p.x >= X.split);
      const geo = keep(new THREE.LatheGeometry(xs.map((x) => new THREE.Vector2(0.5 * (coreAt(x).rh + coreAt(x).rt), x)), 48, cut?.start ?? 0, cut?.length ?? 2 * Math.PI));
      const col = [], pos = geo.attributes.position, c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getY(i); let T = pts[0].Tt;
        for (let k = 1; k < pts.length; k++) if (x <= pts[k].x) { const f = (x - pts[k - 1].x) / Math.max(1e-9, pts[k].x - pts[k - 1].x); T = pts[k - 1].Tt + f * (pts[k].Tt - pts[k - 1].Tt); break; } else T = pts[k].Tt;
        c.set(gasHex(T)); col.push(c.r, c.g, c.b);
      }
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const g = new THREE.Group(); g.rotation.z = -Math.PI / 2;
      g.add(new THREE.Mesh(geo, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }))));
      engine.add(g); S.gas = g;
    }

    /* ── blade rows: a rotor for every stage the data sheet counts, a vane row behind each ── */
    const lp = new THREE.Group(), hp = new THREE.Group();
    engine.add(lp, hp);
    const bladeGeo = (span, chord, twist, thick) => {
      const g = keep(new THREE.BoxGeometry(chord, span, thick, 1, 6, 1));
      const p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const f = v.y / span + 0.5, a = twist[0] + (twist[1] - twist[0]) * f;
        p.setXYZ(i, v.x * Math.cos(a) - v.z * Math.sin(a), v.y + span / 2, v.x * Math.sin(a) + v.z * Math.cos(a));
      }
      g.computeVertexNormals();
      return g;
    };
    function row(x, rh, rt, n, m, spool, twist, chordK = 0.5) {
      const span = Math.max(rt - rh, 0.004), chord = Math.min(0.06 * L, chordK * span + 0.01);
      const im = new THREE.InstancedMesh(bladeGeo(span, chord, twist, Math.max(0.004, chord * 0.08)), m, n);
      const mtx = new THREE.Matrix4(), rot = new THREE.Matrix4(), tr = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { rot.makeRotationX((2 * Math.PI * i) / n); tr.makeTranslation(0, rh, 0); mtx.multiplyMatrices(rot, tr); im.setMatrixAt(i, mtx); }
      im.position.x = x;
      (spool ?? engine).add(im);
      return im;
    }
    const comps = Object.fromEntries(P.components.map((c) => [c.id, c]));
    const fanRow = row(fanX, 0.3125 * R, R * 0.995, BLADES.fan, mat.fan, lp, [0.25, 1.05], 0.35);
    st.pickable(fanRow, "fan"); tgt("fan", fanRow);
    /* the fan's outlet guide vanes in the bypass, and the spinner */
    row(X.split + 0.03 * L, tipProf[0][1] + 2 * wall, 0.96 * R, Math.round(BLADES.fan * 2.2), mat.vane, null, [-0.15, -0.05], 0.18);
    const spin = new THREE.Group(); spin.rotation.z = -Math.PI / 2;
    spin.add(new THREE.Mesh(keep(new THREE.LatheGeometry([new THREE.Vector2(0.0005, fanX - 0.1 * L), new THREE.Vector2(0.16 * R, fanX - 0.06 * L),
      new THREE.Vector2(0.3 * R, fanX - 0.005 * L), new THREE.Vector2(0.3125 * R, fanX + 0.02 * L)], 36)), mat.dark));
    lp.add(spin);
    for (const b of fp.blades) {
      if (b.part === "fan") continue;
      const id = b.part, xr = b.x, ann = coreAt(xr), hpSpool = id === "hpc" || id === "hpt";
      const spool = hpSpool ? hp : lp, turb = id === "hpt" || id === "lpt";
      const gap = Math.min(0.02 * L, 0.25 * (fp.core[fp.core.length - 1].x - fp.core[0].x) / 14);
      if (b.kind === "impeller") {
        /* the centrifugal stage: an impeller turning the flow outward, and its diffuser */
        const imp = new THREE.Group(); imp.rotation.z = -Math.PI / 2;
        imp.add(new THREE.Mesh(keep(new THREE.LatheGeometry([new THREE.Vector2(ann.rh * 0.6, xr - 0.04 * L), new THREE.Vector2(ann.rh, xr - 0.03 * L),
          new THREE.Vector2(ann.rt * 1.25, xr + 0.01 * L), new THREE.Vector2(ann.rt * 1.3, xr + 0.02 * L), new THREE.Vector2(ann.rh * 0.6, xr + 0.02 * L)], 48)), mat.comp));
        hp.add(imp);
        const vanes = row(xr - 0.01 * L, ann.rh, ann.rt * 1.25, 17, mat.comp, hp, [0, 0.9], 1.2);
        const diff = row(xr + 0.035 * L, ann.rt * 1.05, ann.rt * 1.35, 24, mat.vane, null, [1.2, 1.3], 0.6);
        for (const o of [imp, vanes, diff]) { st.pickable(o, id); tgt(id, o); }
        continue;
      }
      const n = Math.round(BLADES[id] * (1 + 0.04 * b.i));
      const rot = row(xr - gap * 0.6, ann.rh, ann.rt, n, turb ? mat.turb : mat.comp, spool, turb ? [-0.9, -0.6] : [0.7, 1.0]);
      const vane = row(xr + gap * 0.6, ann.rh, ann.rt, Math.round(n * BLADES.vane), mat.vane, null, turb ? [0.8, 0.6] : [-0.4, -0.3]);
      for (const o of [rot, vane]) { st.pickable(o, id); tgt(id, o); }
    }

    /* ── the combustor: an annular liner, its fuel nozzles, the flame ── */
    {
      const a = coreAt(X.comb0), b = coreAt(X.comb1), mid = 0.5 * (a.rh + a.rt), h = 0.36 * (a.rt - a.rh + b.rt - b.rh);
      const x0 = X.comb0, x1 = X.comb1;
      const liner = revolve([[x0, mid], [x0 + 0.15 * (x1 - x0), mid + h * 0.5], [x1, 0.5 * (b.rh + b.rt) + h * 0.45], [x1, 0.5 * (b.rh + b.rt) - h * 0.45],
        [x0 + 0.15 * (x1 - x0), mid - h * 0.5]], mat.vane, { closed: true, key: "combustor" });
      const flame = revolve([[x0 + 0.2 * (x1 - x0), mid], [x0 + 0.5 * (x1 - x0), mid + h * 0.3], [x1 - 0.02 * L, 0.5 * (b.rh + b.rt)],
        [x0 + 0.5 * (x1 - x0), mid - h * 0.3]], keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(gasHex(P.perf.T4)), transparent: true, opacity: 0.75, side: THREE.DoubleSide })), { closed: true });
      S.flame = flame;
      const nN = P.type === "transport" ? 20 : 14;       // drawn
      const noz = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.012 * R, 0.012 * R, 0.05 * L, 8)), mat.dark, nN);
      const mtx = new THREE.Matrix4(), rot = new THREE.Matrix4(), tr = new THREE.Matrix4(), ax = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
      for (let i = 0; i < nN; i++) { rot.makeRotationX((2 * Math.PI * i) / nN); tr.makeTranslation(x0 - 0.01 * L, mid, 0); mtx.multiplyMatrices(rot, tr).multiply(ax); noz.setMatrixAt(i, mtx); }
      engine.add(noz); tgt("combustor", liner);
    }

    /* ── the shafts: LP inside HP ── */
    {
      const lpS = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06 * R, 0.06 * R, X.lpt1 - fanX + 0.04 * L, 24)), mat.lp);
      lpS.rotation.z = Math.PI / 2; lpS.position.x = 0.5 * (fanX + X.lpt1); lp.add(lpS);
      const hpS = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.11 * R, 0.11 * R, X.hpt1 - X.hpc0, 24, 1, true)), two(mat.hp));
      hpS.rotation.z = Math.PI / 2; hpS.position.x = 0.5 * (X.hpc0 + X.hpt1); hp.add(hpS);
      for (const s of [lpS, hpS]) { st.pickable(s, "shafts"); tgt("shafts", s); }
    }

    /* ── the mixer (mixed flow): a lobed ring that interleaves the two streams ── */
    if (!sep) {
      const r0 = 0.5 * (last.rt + 0.8 * R), lobes = 12, x0 = X.lpt1 + 0.01 * L, x1 = X.mix;
      const geo = keep(new THREE.CylinderGeometry(1, 1, x1 - x0, 144, 10, true, cut?.start ?? 0, cut?.length ?? 2 * Math.PI));
      const p = geo.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const th = Math.atan2(v.x, v.z), f = 0.5 + v.y / (x1 - x0), r = r0 * (1 - 0.15 * f) + 0.16 * R * f * Math.sin(lobes * th);
        p.setXYZ(i, r * Math.sin(th), v.y, r * Math.cos(th));
      }
      geo.computeVertexNormals();
      const mx = new THREE.Group(); mx.rotation.z = -Math.PI / 2;
      mx.add(new THREE.Mesh(geo, mat.hot)); mx.position.x = 0.5 * (x0 + x1);
      engine.add(mx); st.pickable(mx, "mixer"); tgt("mixer", mx);
    }
    /* the nozzles, for picking: the plan names them */
    if (sep) {
      const ring = revolve([[X.cowl - 0.05 * L, S.rbo + 0.2 * wall], [X.cowl, S.rbo], [X.cowl, S.rbo + wall], [X.cowl - 0.05 * L, S.rbo + 1.2 * wall]], mat.skin, { closed: true, key: "bypassNozzle" });
      ring.visible = true;
    } else {
      const ring = revolve([[L - 0.06 * L, S.re + 0.25 * wall], [L, S.re], [L, S.re + wall], [L - 0.06 * L, S.re + 1.3 * wall]], mat.skin, { closed: true, key: "nozzle" });
      ring.visible = true;
    }

    /* ── labels, from the plan's parts ── */
    const name = Object.fromEntries(P.parts.map((p) => [p.id, p.name]));
    const outside = new Set(["fan", "nacelle", "bypassNozzle", "coreNozzle", "nozzle"]);
    const lab = (key, x, r) => { if (!cut && !outside.has(key)) return null; const o = st.label(name[key] ?? key, [x - L / 2, r, 0], key); st.root.add(o); return o; };
    lab("nacelle", (sep ? 0.3 : 0.35) * L, fp.Rsizer * 1.04);
    lab("fan", fanX, R * 1.1);
    if (comps.lpc) lab("lpc", 0.5 * (X.lpc0 + X.lpc1), coreAt(X.lpc0).rt + 0.15 * R);
    lab("hpc", 0.5 * (X.hpc0 + X.hpc1), coreAt(X.hpc0).rt + 0.12 * R);
    lab("combustor", 0.5 * (X.comb0 + X.comb1), coreAt(X.comb0).rt + 0.2 * R);
    lab("hpt", 0.5 * (X.hpt0 + X.hpt1), coreAt(X.hpt1).rt + 0.28 * R);
    lab("lpt", 0.5 * (X.lpt0 + X.lpt1), coreAt(X.lpt1).rt + 0.2 * R);
    if (sep) { lab("bypassNozzle", X.cowl, S.rbo + 0.1 * R); lab("coreNozzle", fp.nozzle.coreExit, S.rco + 0.08 * R); }
    else { lab("mixer", X.mix, 0.75 * R); lab("nozzle", L, S.re + 0.1 * R); }
    lab("shafts", 0.5 * (X.hpc0 + X.hpt1), -0.25 * R);

    /* ── flow markers ── */
    const path = (pts) => {
      const seg = [], acc = [0];
      for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].r - pts[i - 1].r); seg.push(l); acc.push(acc[i - 1] + l); }
      return { pts, acc, len: acc[acc.length - 1] };
    };
    const paths = { core: path(P.corePath), byp: path(P.bypPath) };
    const dotGeo = keep(new THREE.SphereGeometry(0.012 * R + 0.004, 8, 6));
    const dots = {};
    for (const k of ["core", "byp"]) {
      const n = MARKERS[k], im = new THREE.InstancedMesh(dotGeo, keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), n);
      im.userData.s = Float32Array.from({ length: n }, (_, i) => (i * 0.6180339887) % 1);
      /* round the whole annulus when assembled; with a cut, just inside each cut face, where the flow is seen */
      im.userData.phi = Float32Array.from({ length: n }, (_, i) => {
        const q = (i * 0.7548776662) % 1;
        if (!cut) return 2 * Math.PI * q;
        const d = 0.3 * ((i * 0.5698402910) % 1), phi = i % 2 ? cut.start + d : cut.start + cut.length - d;
        return phi + Math.PI / 2;
      });
      im.userData.path = paths[k];
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      engine.add(im); dots[k] = im;
    }
    S = { ...S, engine, lp, hp, dots, targets, box: new THREE.Box3().setFromObject(engine) };
    placeDots(0);
    st.frame(S.box, DIRS[view]);
    highlight(hl);
  }

  const tmp = { x: 0, r: 0, T: 0, V: 0 }, mtx = new THREE.Matrix4(), col = new THREE.Color();
  function placeDots(dt) {
    for (const im of Object.values(S?.dots ?? {})) {
      const { s, phi, path: pa } = im.userData;
      for (let i = 0; i < s.length; i++) {
        at(pa, s[i], tmp);
        if (dt) { s[i] += (dt * tmp.V * MARKER_SPEED) / Math.max(pa.len, 0.1); if (s[i] >= 1) s[i] -= 1; at(pa, s[i], tmp); }
        const ph = phi[i];
        mtx.makeTranslation(tmp.x, tmp.r * Math.cos(ph), tmp.r * Math.sin(ph));
        im.setMatrixAt(i, mtx); im.setColorAt(i, col.set(gasHex(tmp.T)));
      }
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    }
  }
  function at(pa, s, out) {
    const d = s * pa.len, a = pa.acc;
    let i = 1; while (i < a.length - 1 && d > a[i]) i++;
    const f = (d - a[i - 1]) / Math.max(1e-9, a[i] - a[i - 1]), p0 = pa.pts[i - 1], p1 = pa.pts[i];
    out.x = p0.x + f * (p1.x - p0.x); out.r = p0.r + f * (p1.r - p0.r); out.T = p0.Tt + f * (p1.Tt - p0.Tt); out.V = p0.V + f * (p1.V - p0.V);
    return out;
  }

  let t = 0;
  st.onFrame((dt) => {
    if (!S || st.reduced) return;
    t += dt;
    const w1 = 2 * Math.PI * LP_REV_S, w2 = w1 * (P.n2 / P.n1);
    S.lp.rotation.x += w1 * dt; S.hp.rotation.x += w2 * dt;
    if (S.flame) S.flame.children[0].material.opacity = 0.62 + 0.13 * Math.sin(t * 9) * Math.sin(t * 3.7);
    placeDots(dt);
  });

  function highlight(key) {
    hl = key;
    if (hlBox) { st.root.remove(hlBox); hlBox.geometry.dispose(); hlBox = null; }
    const objs = (key && S?.targets?.[key]) || [];
    if (!objs.length) return;
    const bb = new THREE.Box3();
    for (const o of objs) { o.updateWorldMatrix(true, true); bb.expandByObject(o); }
    if (bb.isEmpty()) return;
    bb.expandByScalar(0.01);
    hlBox = new THREE.Box3Helper(bb, new THREE.Color(st.palette.pick));
    st.root.add(hlBox);
  }

  build();
  return {
    setPlan(p) { P = p; build(); },
    setView(v) { if (TURBOFAN_VIEWS.includes(v) && v !== view) { view = v; build(); } },
    setLabels: st.setLabels, highlight, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { st.setDark(d); build(); },
    dispose() { for (const x of local.splice(0)) x.dispose?.(); st.dispose(); S = null; },
  };
}
