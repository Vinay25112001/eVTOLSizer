/* =====================================================================
   TURBOPROP SCENE — the sized turboprop in 3D (three.js, lazy-loaded;
   never server-rendered)
   =====================================================================
   mountTurboprop draws the plan (turboprop-plan.js) on the cutaway kit's
   stage: the sizer's propeller (its diameter and blade count, each blade
   set at the helix angle the plan's flight speed, slipstream and propeller
   speed give), the spinner, the reduction gearbox, the intake round it,
   two centrifugal compressors with their diffusers and the crossover duct
   between them, the combustor (drawn as an annular liner), the HP and LP turbines, the
   two-stage free power turbine, the three concentric shafts, the exhaust,
   and the sizer's nacelle round it all. Three views: assembled, cutaway (a
   quarter of every casing taken away) and half section (the near half
   taken away). In the two cut views the propeller is drawn see-through so
   the gearbox behind it shows.

   Flow markers run through the gas path at a speed in proportion to the
   gas velocity the cycle gives at each station, coloured by its total
   temperature on the plan's ramp; in the assembled view they run through
   the propeller's slipstream as momentum theory has it. The LP and HP
   spools turn at the ratio of the plan's spool speeds.

   THE SCENE OWNS NO NUMBERS. Radii, lengths, areas and angles are the
   plan's; what is added here is look only: wall thicknesses, blade and
   gear shapes and counts, the drawing speeds of the markers, the
   propeller and the spools, and the gearbox drawn as one planetary stage.
   None of them is a figure of the engine.
   ===================================================================== */
import * as THREE from "three";
import { createStage } from "../../../panels/cutaway/kit.js";
import { gasHex } from "./turbofan-plan.js";

export const TURBOPROP_VIEWS = Object.freeze(["assembled", "cutaway", "section"]);
const MARKER_SPEED = 0.006;      // drawn m/s per m/s of gas velocity
const PROP_REV_S = 0.16;         // drawn propeller speed, rev/s; the power turbine turns at the drawn gear ratio times this
const LP_REV_S = 0.45;           // drawn LP spool speed, rev/s; the HP spool turns at the plan's HP/LP ratio times this
const MARKERS = { core: 150, slip: 36 };
/* counts and shapes: drawn, not sized */
const BLADES = { imp: 15, diff: 23, hpt: 41, lpt: 47, pt: 53, vane: 0.8, sun: 14 };
const INCIDENCE = (3 * Math.PI) / 180;   // drawn: each propeller section set this far above its helix angle
const CUTS = {
  assembled: null,
  cutaway: { start: 0, length: 1.5 * Math.PI },     // the quarter facing the camera taken away
  section: { start: 0.5 * Math.PI, length: Math.PI },
};
const DIRS = { assembled: [1.25, 0.6, 1.35], cutaway: [0.95, 0.85, 1.35], section: [0.08, 0.12, 1.6] };

export function mountTurboprop({ canvas, labelLayer, plan, dark = false, onPick, onHover }) {
  const st = createStage({ canvas, labelLayer, dark, onPick, onHover, ariaLabel: "The sized turboprop, station by station" });
  let P = plan, view = "cutaway", hl = null, hlBox = null, S = null;
  const local = [];                   // materials and geometries made here, disposed on rebuild
  const keep = (x) => (local.push(x), x);

  function build() {
    st.clear();
    for (const x of local.splice(0)) x.dispose?.();
    if (!P?.ready) { S = null; return; }
    const M = st.mats, fp = P.fp, L = fp.L, Rw = fp.Rw, X = fp.X, a = fp.ann, cut = CUTS[view], see = view !== "assembled";
    const two = (m, o = {}) => { const c = keep(m.clone()); c.side = THREE.DoubleSide; Object.assign(c, o); return c; };
    const toon = (color, o = {}) => keep(new THREE.MeshToonMaterial({ color, ...o }));
    const mat = {
      shell: two(see ? M.alGlass : M.al, see ? { opacity: 0.18 } : {}), casing: two(see ? M.alGlass : M.nickel, see ? { opacity: 0.2 } : {}),
      cap: two(M.white), hub: two(M.nickel), dark: two(M.dark), hot: two(M.copper),
      comp: toon(0x8e9aa6), turb: toon(0xb07a4a), vane: toon(0xc3cbd3), gear: toon(0xa8925e),
      lp: toon(0x3f6fb0), hp: toon(0xc8773a), pt: toon(0x4f8f5a),
      blade: toon(0x39424b, see ? { transparent: true, opacity: 0.14, depthWrite: false } : {}),
    };
    const engine = new THREE.Group(); engine.position.x = -L / 2; st.root.add(engine);
    const body = new THREE.Group(); engine.add(body);                   // all but the propeller blades: what the cut views frame
    const Rn = fp.nac.D > 0 ? fp.nac.D / 2 : 1.3 * Rw, Ln = fp.nac.L > 0 ? fp.nac.L : L, R = fp.prop.D / 2;
    st.floor(Math.max(1.6 * L, 2.4 * R, 3), -R - 0.12);
    const targets = {};
    const tgt = (k, o) => ((targets[k] ||= []).push(o), o);
    const w = 0.022 * Rw;                                                 // drawn wall thickness

    /* a part revolved about the engine axis (x): profile [[x, r], ...], closed if it is a solid */
    function revolve(prof, m, { closed = false, cutIt = true, key = null, parent = body, segs = 72 } = {}) {
      const g = new THREE.Group(); g.rotation.z = -Math.PI / 2;
      const c = cutIt ? cut : null;
      const pts = prof.map(([x, r]) => new THREE.Vector2(Math.max(r, 1e-4), x));
      if (closed) pts.push(pts[0].clone());
      g.add(new THREE.Mesh(keep(new THREE.LatheGeometry(pts, segs, c?.start ?? 0, c?.length ?? 2 * Math.PI)), m));
      if (c && closed) {
        const shape = new THREE.Shape(prof.map(([x, r]) => new THREE.Vector2(r, x)));
        for (const phi of [c.start, c.start + c.length]) {
          const cap = new THREE.Mesh(keep(new THREE.ShapeGeometry(shape)), mat.cap);
          cap.rotation.y = phi - Math.PI / 2; g.add(cap);
        }
      }
      if (key) { st.pickable(g, key); tgt(key, g); }
      parent.add(g);
      return g;
    }
    /* a thin wall along a line of [x, r], thickened outward */
    const wallOf = (line, m, o) => revolve([...line, ...[...line].reverse().map(([x, r]) => [x, r + w])], m, { closed: true, ...o });
    /* n copies of a geometry round the axis, each turned about x */
    function ring(geo, n, m, parent, place) {
      const im = new THREE.InstancedMesh(geo, m, n), mtx = new THREE.Matrix4(), rot = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { rot.makeRotationX((2 * Math.PI * i) / n); mtx.multiplyMatrices(rot, place ?? new THREE.Matrix4()); im.setMatrixAt(i, mtx); }
      parent.add(im);
      return im;
    }
    const spools = { prop: new THREE.Group(), pt: new THREE.Group(), lp: new THREE.Group(), hp: new THREE.Group() };
    body.add(spools.pt, spools.lp, spools.hp); engine.add(spools.prop);

    /* ── the nacelle: the sizer's diameter and length, its lip round the intake ── */
    const ink = fp.intake, xn0 = ink.x0, xn1 = xn0 + Ln;
    revolve([[xn0, ink.ro + w], [xn0 + 0.06 * Ln, 0.96 * Rn], [xn0 + 0.2 * Ln, Rn], [xn0 + 0.72 * Ln, Rn], [xn1, 0.8 * Rn],
      [xn1, 0.8 * Rn - w], [xn0 + 0.72 * Ln, Rn - w], [xn0 + 0.2 * Ln, Rn - w], [xn0 + 0.06 * Ln, 0.96 * Rn - w], [xn0 + 0.012 * Ln, ink.ro]],
      mat.shell, { closed: true, key: "nacelle" });

    /* ── the propeller: spinner, shaft and blades, each section at the plan's helix angle ── */
    const pr = P.prop, sp = fp.spinner, omega = (2 * Math.PI * pr.rpm) / 60;
    const spin = revolve([[-sp.len, 0.0005], [-0.78 * sp.len, 0.42 * sp.r], [-0.45 * sp.r - 0.25 * sp.len, 0.82 * sp.r], [-0.04 * sp.len, sp.r],
      [0.9 * xn0, sp.r], [0.9 * xn0, 0.0005]], mat.dark, { closed: true, cutIt: false, key: "propeller", parent: spools.prop });
    {
      const r0 = 0.92 * sp.r, nS = 18, nC = 14, pos = [], idx = [];
      const chord = (f) => fp.prop.D * (0.055 + 0.03 * Math.sin(Math.PI * f)) * (1 - 0.45 * f ** 4);   // drawn planform
      for (let i = 0; i <= nS; i++) {
        const f = i / nS, r = r0 + f * (R - r0), c = chord(f), t = c * (0.14 - 0.09 * f);
        const b = Math.atan((pr.V0 + pr.vi) / (omega * r)) + INCIDENCE, cb = Math.cos(b), sb = Math.sin(b);
        for (let k = 0; k < nC; k++) {
          const th = (2 * Math.PI * k) / nC, u = 0.5 * c * Math.cos(th), v = 0.5 * t * Math.sin(th) * (1 + 0.3 * Math.cos(th));
          pos.push(u * sb + v * cb, r, u * cb - v * sb);
        }
      }
      for (let i = 0; i < nS; i++) for (let k = 0; k < nC; k++) {
        const p = i * nC + k, q = i * nC + ((k + 1) % nC);
        idx.push(p, p + nC, q, q, p + nC, q + nC);
      }
      const tip = pos.length / 3; pos.push(0, R, 0);
      for (let k = 0; k < nC; k++) idx.push(nS * nC + k, tip, nS * nC + ((k + 1) % nC));
      const geo = keep(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      const blades = ring(geo, pr.blades, mat.blade, spools.prop);
      st.pickable(blades, "propeller"); tgt("propeller", blades);
      const shaft = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.11 * Rw, 0.11 * Rw, fp.gearbox.x1 * 0.6, 20)), mat.hub);
      shaft.rotation.z = Math.PI / 2; shaft.position.x = 0.3 * fp.gearbox.x1; spools.prop.add(shaft);
    }

    /* ── the reduction gearbox: its case, and one planetary stage drawn inside it ── */
    const gb = fp.gearbox, gl = gb.x1 - gb.x0, xg = gb.x0 + 0.42 * gl, gw = 0.16 * gl;
    revolve([[gb.x0, 0.45 * Rw], [gb.x0 + 0.25 * gl, gb.r], [gb.x0 + 0.75 * gl, gb.r], [gb.x1, 0.62 * Rw], [gb.x1, 0.62 * Rw - w],
      [gb.x0 + 0.75 * gl, gb.r - w], [gb.x0 + 0.25 * gl, gb.r - w], [gb.x0, 0.45 * Rw - w]], mat.casing, { closed: true, key: "gearbox" });
    const rr = 0.78 * gb.r, rs = 0.22 * gb.r, rp = (rr - rs) / 2;
    function gear(r, n, inner = false) {
      const g = new THREE.Group();
      if (!inner) { const disc = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, gw, 40)), mat.gear); disc.rotation.z = Math.PI / 2; g.add(disc); }
      const tooth = keep(new THREE.BoxGeometry(gw, 0.16 * rs, (0.5 * (2 * Math.PI * r)) / n));
      ring(tooth, n, mat.gear, g, new THREE.Matrix4().makeTranslation(0, inner ? r - 0.04 * rs : r + 0.04 * rs, 0));
      return g;
    }
    const sun = gear(rs, BLADES.sun); sun.position.x = xg; spools.pt.add(sun);
    const carrier = new THREE.Group(); carrier.position.x = xg; spools.prop.add(carrier);
    const planets = [0, 1, 2].map((i) => {
      const pg = gear(rp, Math.round((BLADES.sun * rp) / rs)), th = (2 * Math.PI * i) / 3;
      pg.position.set(0, (rs + rp) * Math.cos(th), (rs + rp) * Math.sin(th)); carrier.add(pg); return pg;
    });
    revolve([[xg - gw / 2, rr], [xg + gw / 2, rr], [xg + gw / 2, rr + 0.12 * rs], [xg - gw / 2, rr + 0.12 * rs]], mat.gear, { closed: true, key: "gearbox" });
    const ringTeeth = gear(rr, Math.round((BLADES.sun * rr) / rs), true); ringTeeth.position.x = xg; body.add(ringTeeth);
    for (const o of [sun, carrier]) { st.pickable(o, "gearbox"); tgt("gearbox", o); }

    /* ── the intake: round the gearbox, turning in to the first impeller's eye ── */
    wallOf([[ink.x0, ink.ro], [X.gb1, ink.ro], [X.in0 + 0.3 * (X.in1 - X.in0), 1.0 * Rw], [X.in1, 0.72 * Rw], [X.lpcEye, a.lpcEye.rt]], mat.casing, { key: "intake" });
    revolve([[X.gb1, 0.62 * Rw], [X.in1, 0.42 * Rw], [X.lpcEye, a.lpcEye.rh], [X.lpcEye, a.lpcEye.rh - w], [X.in1, 0.42 * Rw - w], [X.gb1, 0.62 * Rw - w]],
      mat.hub, { closed: true, key: "intake" });

    /* ── a centrifugal stage: impeller (hub, blades), diffuser vanes, on its spool ── */
    function impeller(key, xe, eye, xt, rt, b2, spool, rMax, bore) {
      const dx = xt - xe, n = 24, hubC = [], shrC = [];
      for (let i = 0; i <= n; i++) {
        const f = (i / n) * (Math.PI / 2);
        hubC.push([xe + dx * Math.sin(f), eye.rh + (rt - eye.rh) * (1 - Math.cos(f))]);
        shrC.push([xe + (dx - b2) * Math.sin(f), eye.rt + (rt - eye.rt) * (1 - Math.cos(f))]);
      }
      const hub = revolve([[xe - 0.01 * L, 0.8 * eye.rh], ...hubC, [xt + 0.006 * L, rt], [xt + 0.018 * L, 0.45 * rt], [xt + 0.018 * L, bore],
        [xe - 0.01 * L, bore]], mat.comp, { closed: true, cutIt: false, key, parent: spool, segs: 48 });
      const shape = new THREE.Shape([...hubC, ...[...shrC].reverse()].map(([x, r]) => new THREE.Vector2(x, r)));
      const bg = keep(new THREE.ExtrudeGeometry(shape, { depth: 0.004 * Rw * 2, bevelEnabled: false })); bg.translate(0, 0, -0.004 * Rw);
      const blades = ring(bg, BLADES.imp, mat.comp, spool);
      const span = Math.max(0.02 * Rw, Math.min(rMax, 1.22 * rt) - 1.04 * rt);
      const vg = keep(new THREE.BoxGeometry(Math.max(b2, 0.004), span, 0.006 * Rw)); vg.translate(0, span / 2, 0);
      const vanes = ring(vg, BLADES.diff, mat.vane, body, new THREE.Matrix4().makeTranslation(xt - b2 / 2, 1.04 * rt, 0).multiply(new THREE.Matrix4().makeRotationX(1.05)));
      for (const o of [hub, blades, vanes]) { st.pickable(o, key); tgt(key, o); }
    }
    impeller("lpc", X.lpcEye, a.lpcEye, X.lpcTip, a.lpcTip, a.lpcB, spools.lp, 0.99 * Rw, fp.shafts.lp);
    impeller("hpc", X.hpcEye, a.hpcEye, X.hpcTip, a.hpcTip, a.hpcB, spools.hp, 0.95 * Rw, fp.shafts.hp);
    /* the casings: the LPC's shroud and the crossover's outer wall back in to the HPC's eye; the HPC's shroud, the combustor case, the turbines' case */
    wallOf([[X.lpcEye, a.lpcEye.rt + 0.004], [X.lpcTip - a.lpcB - 0.01 * L, 0.7 * a.lpcTip], [X.lpcTip - a.lpcB, 1.0 * Rw], [X.lpcTip + 0.035 * L, 1.0 * Rw],
      [X.xo1, 0.62 * Rw], [X.hpcEye, a.hpcEye.rt + 0.004], [X.hpcTip - a.hpcB - 0.01 * L, 0.7 * a.hpcTip], [X.hpcTip - a.hpcB, 0.96 * Rw],
      [X.comb0, 0.96 * Rw], [X.comb1, 0.84 * Rw], [X.hpt, a.hpt.rt + w], [X.lpt, a.lpt.rt + w], [X.pt1, a.pt1.rt + w], [X.pt2, a.pt2.rt + w],
      [X.exh0, a.pt2.rt + w], [X.exh1, a.exh]], mat.casing, {});
    revolve([[X.lpcTip + 0.012 * L, 0.86 * Rw], [X.lpcTip + 0.022 * L, 0.86 * Rw], [X.xo1 - 0.01 * L, 0.5 * Rw], [X.hpcEye - 0.004 * L, a.hpcEye.rh],
      [X.hpcEye - 0.014 * L, a.hpcEye.rh], [X.xo1 - 0.02 * L, 0.48 * Rw]], mat.hub, { closed: true, key: "lpc" });   // the crossover's inner wall, down to the HPC's hub

    /* ── the combustor: an annular liner, its fuel nozzles, the flame ── */
    {
      const x0 = X.comb0, x1 = X.comb1, rm = a.comb.rm, h = 0.22 * Rw;
      const liner = revolve([[x0, rm], [x0 + 0.15 * (x1 - x0), rm + h / 2], [x1, a.hpt.rt + 0.02 * Rw], [x1, a.hpt.rh - 0.02 * Rw], [x0 + 0.15 * (x1 - x0), rm - h / 2]],
        mat.vane, { closed: true, key: "combustor" });
      const flame = revolve([[x0 + 0.2 * (x1 - x0), rm], [x0 + 0.5 * (x1 - x0), rm + 0.3 * h], [x1 - 0.01 * L, a.hpt.rm], [x0 + 0.5 * (x1 - x0), rm - 0.3 * h]],
        keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(gasHex(P.perf.T4)), transparent: true, opacity: 0.75, side: THREE.DoubleSide })), { closed: true });
      S = { flame };
      const nN = 14;                                                     // drawn
      const noz = keep(new THREE.CylinderGeometry(0.02 * Rw, 0.02 * Rw, 0.04 * L, 8)); noz.rotateZ(Math.PI / 2);
      ring(noz, nN, mat.dark, body, new THREE.Matrix4().makeTranslation(x0 - 0.01 * L, rm, 0));
      tgt("combustor", liner);
      /* the inner casing under the combustor and the turbines */
      wallOf([[X.hpcTip + 0.02 * L, 0.42 * Rw], [x0, 0.42 * Rw], [x1, a.hpt.rh - w], [X.hpt, a.hpt.rh - w], [X.lpt, a.lpt.rh - w], [X.pt1, a.pt1.rh - w],
        [X.pt2, a.pt2.rh - w], [X.exh0, a.pt2.rh - w]].map(([x, r]) => [x, r - w]), mat.hub, {});
    }

    /* ── turbine stages: a vane row, then the rotor on its disc ── */
    const bladeGeo = (span, chord, twist, thick) => {
      const g = keep(new THREE.BoxGeometry(chord, span, thick, 1, 6, 1));
      const p = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const f = v.y / span + 0.5, t = twist[0] + (twist[1] - twist[0]) * f;
        p.setXYZ(i, v.x * Math.cos(t) - v.z * Math.sin(t), v.y + span / 2, v.x * Math.sin(t) + v.z * Math.cos(t));
      }
      g.computeVertexNormals();
      return g;
    };
    function stage(key, x, an, n, spool, shaftR) {
      const span = Math.max(an.rt - an.rh, 0.004), chord = Math.min(0.04 * L, 0.9 * span + 0.012), gap = 0.6 * chord;
      const vanes = ring(bladeGeo(span, chord, [0.8, 0.6], 0.15 * chord), Math.round(n * BLADES.vane), mat.vane, body, new THREE.Matrix4().makeTranslation(x - gap, an.rh, 0));
      const rotor = ring(bladeGeo(span, chord, [-0.9, -0.6], 0.15 * chord), n, mat.turb, spool, new THREE.Matrix4().makeTranslation(x + gap, an.rh, 0));
      const disc = revolve([[x + gap - 0.4 * chord, shaftR], [x + gap - 0.4 * chord, an.rh], [x + gap + 0.4 * chord, an.rh], [x + gap + 0.4 * chord, shaftR]],
        mat.hub, { closed: true, cutIt: false, key, parent: spool, segs: 40 });
      for (const o of [vanes, rotor, disc]) { st.pickable(o, key); tgt(key, o); }
    }
    stage("hpt", X.hpt, a.hpt, BLADES.hpt, spools.hp, fp.shafts.hp);
    stage("lpt", X.lpt, a.lpt, BLADES.lpt, spools.lp, fp.shafts.lp);
    stage("pt", X.pt1, a.pt1, BLADES.pt, spools.pt, fp.shafts.pt);
    stage("pt", X.pt2, a.pt2, BLADES.pt + 6, spools.pt, fp.shafts.pt);

    /* ── the shafts: the power turbine's innermost, forward to the gearbox's sun gear; LP round it; HP round that ── */
    {
      const sh = (r, x0, x1, m, spool, hollow) => {
        const c = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, x1 - x0, 24, 1, hollow)), hollow ? two(m) : m);
        c.rotation.z = Math.PI / 2; c.position.x = 0.5 * (x0 + x1); spool.add(c); st.pickable(c, "shafts"); tgt("shafts", c); return c;
      };
      sh(fp.shafts.pt, xg, X.pt2 + 0.01 * L, mat.pt, spools.pt, false);
      sh(fp.shafts.lp, X.lpcEye - 0.01 * L, X.lpt + 0.01 * L, mat.lp, spools.lp, true);
      sh(fp.shafts.hp, X.hpcEye - 0.01 * L, X.hpt + 0.01 * L, mat.hp, spools.hp, true);
    }

    /* ── the exhaust: from the last power-turbine stage out of the nacelle at the cycle's exit area ── */
    revolve([[X.exh0, a.pt2.rh - w], [X.exh0 + 0.6 * (X.exh1 - X.exh0), 0.02 * Rw], [X.exh0, 0.02 * Rw]], mat.hot, { closed: true, key: "exhaust" });
    revolve([[X.exh1 - 0.03 * L, a.exh + w], [X.exh1, a.exh], [X.exh1, a.exh + 2 * w], [X.exh1 - 0.03 * L, a.exh + 2 * w]], mat.hot, { closed: true, key: "exhaust" });

    /* ── the gas path itself, coloured by its total temperature ── */
    const cp = P.corePath;
    {
      const pts = [], col = [], c = new THREE.Color();
      const seg = cp.slice(1).map((p, i) => Math.hypot(p.x - cp[i].x, p.r - cp[i].r)), tot = seg.reduce((s, l) => s + l, 0);
      for (let k = 0, i = 0, acc = 0; k <= 160; k++) {
        const d = (k / 160) * tot;
        while (i < seg.length - 1 && d > acc + seg[i]) { acc += seg[i]; i++; }
        const f = Math.min(1, (d - acc) / Math.max(seg[i], 1e-9)), p0 = cp[i], p1 = cp[i + 1];
        pts.push(new THREE.Vector2(p0.r + f * (p1.r - p0.r), p0.x + f * (p1.x - p0.x)));
        c.set(gasHex(p0.Tt + f * (p1.Tt - p0.Tt))); col.push(c);
      }
      const geo = keep(new THREE.LatheGeometry(pts, 48, cut?.start ?? 0, cut?.length ?? 2 * Math.PI)), vc = [];
      for (let i = 0; i < geo.attributes.position.count; i++) { const q = col[i % pts.length]; vc.push(q.r, q.g, q.b); }
      geo.setAttribute("color", new THREE.Float32BufferAttribute(vc, 3));
      const g = new THREE.Group(); g.rotation.z = -Math.PI / 2;
      g.add(new THREE.Mesh(geo, keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }))));
      body.add(g);
    }

    /* ── labels, from the plan's parts ── */
    const name = Object.fromEntries(P.parts.map((p) => [p.id, p.name]));
    const outside = new Set(["propeller", "nacelle", "exhaust"]);
    const lab = (key, x, r) => { if (!cut && !outside.has(key)) return null; const o = st.label(name[key] ?? key, [x - L / 2, r, 0], key); st.root.add(o); return o; };
    lab("propeller", 0, 0.62 * R);
    lab("nacelle", xn0 + 0.45 * Ln, 1.08 * Rn);
    lab("gearbox", 0.5 * (gb.x0 + gb.x1), gb.r + 0.18 * Rw);
    lab("intake", X.gb1, ink.ro + 0.12 * Rw);
    lab("lpc", X.lpcTip, 1.12 * Rw);
    lab("hpc", X.hpcTip, 1.1 * Rw);
    lab("combustor", 0.5 * (X.comb0 + X.comb1), 1.05 * Rw);
    lab("hpt", X.hpt, a.hpt.rt + 0.55 * Rw);
    lab("lpt", X.lpt, a.lpt.rt + 0.42 * Rw);
    lab("pt", 0.5 * (X.pt1 + X.pt2), a.pt2.rt + 0.3 * Rw);
    lab("exhaust", X.exh1, a.exh + 0.15 * Rw);
    lab("shafts", 0.5 * (X.hpcEye + X.hpt), -0.3 * Rw);

    /* ── flow markers: the gas path; the slipstream when assembled ── */
    const path = (pts) => {
      const acc = [0];
      for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].r - pts[i - 1].r));
      return { pts, acc, len: acc[acc.length - 1] };
    };
    const dotGeo = keep(new THREE.SphereGeometry(0.02 * Rw + 0.003, 8, 6)), slipGeo = keep(new THREE.SphereGeometry(0.006 * R + 0.002, 8, 6));
    const dots = [];
    const addDots = (pa, n, parent, spread, geo = dotGeo) => {
      const im = new THREE.InstancedMesh(geo, keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), n);
      im.userData.s = Float32Array.from({ length: n }, (_, i) => (i * 0.6180339887) % 1);
      im.userData.phi = Float32Array.from({ length: n }, (_, i) => {
        const q = (i * 0.7548776662) % 1;
        if (!cut || !spread) return 2 * Math.PI * q;
        const d = 0.3 * ((i * 0.5698402910) % 1), phi = i % 2 ? cut.start + d : cut.start + cut.length - d;
        return phi + Math.PI / 2;
      });
      im.userData.path = pa;
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      parent.add(im); dots.push(im);
    };
    addDots(path(cp), MARKERS.core, body, true);
    if (!see) for (const sp2 of P.slipPaths) addDots(path(sp2), MARKERS.slip, engine, false, slipGeo);

    engine.updateMatrixWorld(true);        // the box in world space: the body's parent has moved since it was made
    S = { ...S, engine, spools, planets, dots, targets, ratio: 1 + rr / rs, rr, rp,
      box: new THREE.Box3().setFromObject(see ? body : engine) };
    placeDots(0);
    st.frame(S.box, DIRS[view]);
    highlight(hl);
  }

  const tmp = { x: 0, r: 0, T: 0, V: 0 }, mtx = new THREE.Matrix4(), col = new THREE.Color();
  function placeDots(dt) {
    for (const im of S?.dots ?? []) {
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
    /* one planetary stage, its ring fixed: the carrier turns with the propeller, the sun with the power turbine */
    const wc = 2 * Math.PI * PROP_REV_S, wl = 2 * Math.PI * LP_REV_S;
    S.spools.prop.rotation.x += wc * dt; S.spools.pt.rotation.x += wc * S.ratio * dt;
    for (const p of S.planets) p.rotation.x -= ((wc * S.rr) / S.rp) * dt;
    S.spools.lp.rotation.x += wl * dt; S.spools.hp.rotation.x += wl * (P.spools.hp / P.spools.lp) * dt;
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
    setView(v) { if (TURBOPROP_VIEWS.includes(v) && v !== view) { view = v; build(); } },
    setLabels: st.setLabels, highlight, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { st.setDark(d); build(); },
    dispose() { for (const x of local.splice(0)) x.dispose?.(); st.dispose(); S = null; },
  };
}
