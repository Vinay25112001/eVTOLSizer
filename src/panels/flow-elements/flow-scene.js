/* =====================================================================
   FLOW ELEMENTS — the 3D scene (three.js, lazy-loaded; never server-rendered)
   =====================================================================
   Draws the plan src/lib/flow-elements.js works out: the wing's lattice of
   bound vortices and the trailing legs they shed, Munk's body with its
   cross-flow load, and each rotor's actuator disc with its slipstream. The
   scene computes no number about the flow; every length, strength and
   ratio is the plan's.

   Axes as the other 3D views: the geometry is +x aft, +y right, +z up;
   three.js is y up, so a point maps to (-(x - cx), z, y). There is no
   ground: the discs are out of ground effect, as CR-3082's cylinder is.

   Colour: one blue ramp, light to dark, for the vortices' strength (the
   strongest the darkest); the body's load arrows in ink, their direction
   the sign; the discs and tubes in glass, the working discs amber, the
   idle ones only outlined.
   ===================================================================== */
import * as THREE from "three";
import { createStage } from "../cutaway/kit.js";

export const FLOW_RAMP = Object.freeze(["#bcd7f2", "#7fb0e0", "#4a86c8", "#2a5f9e", "#163d6b"]);
const RAMP_C = FLOW_RAMP.map((h) => new THREE.Color(h));
function rampColor(t, out = new THREE.Color()) {
  const u = Math.min(1, Math.max(0, t)) * (RAMP_C.length - 1), i = Math.min(RAMP_C.length - 2, Math.floor(u));
  return out.copy(RAMP_C[i]).lerp(RAMP_C[i + 1], u - i);
}

export function mountFlow({ canvas, labelLayer, plan, dark = false }) {
  const st = createStage({ canvas, labelLayer, dark, ariaLabel: "Flow elements in 3D: vortex lattice, slender body and actuator discs" });
  let P = plan, own = [];
  const mat = (m) => (own.push(m), m);

  function build() {
    st.clear();
    for (const m of own) m.dispose();
    own = [];
    if (!P || P.status !== "ok") return;
    const M = st.mats, lo = P.box.lo, hi = P.box.hi, cx = (lo[0] + hi[0]) / 2;
    const W = (x, y, z) => [-(x - cx), z, y];
    const V = (p) => new THREE.Vector3(...W(...p));
    const root = new THREE.Group(); st.root.add(root);
    const line = (pts, m) => root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(V)), m));

    /* ── the wing: bound vortices at each panel's quarter chord, trailing legs from the trailing edge ── */
    if (P.wing) {
      const w = P.wing, gMax = Math.max(...w.bound.map((b) => Math.abs(b.G)));
      const tMax = Math.max(...w.trail.map((t) => Math.abs(t.G)));
      for (const b of w.bound) for (const s of [1, -1]) {
        const m = mat(new THREE.LineBasicMaterial({ color: rampColor(Math.abs(b.G) / gMax) }));
        line([[b.a[0], s * b.a[1], b.a[2]], [b.b[0], s * b.b[1], b.b[2]]], m);
      }
      for (const t of w.trail) for (const s of [1, -1]) {
        const k = Math.abs(t.G) / tMax;
        const m = mat(new THREE.LineBasicMaterial({ color: rampColor(k), transparent: true, opacity: 0.25 + 0.75 * k }));
        line([[t.x0, s * t.y, w.z], [t.x1, s * t.y, w.z]], m);
      }
      const o = w.outline;
      for (const s of [1, -1]) line([...o.map(([x, y]) => [x, s * y, w.z]), [o[0][0], 0, w.z]], M.inkSoft);
      root.add(st.label("Wing: vortex lattice", W(o[1][0], o[1][1], w.z), "wing"));
      root.add(st.label("Tip vortex", W(w.trail.at(-1).x1, w.trail.at(-1).y, w.z), "tip"));
    }

    /* ── the body: Munk's ellipsoid of the same length and volume, and his cross-flow load ── */
    if (P.body) {
      const b = P.body;
      const g = new THREE.SphereGeometry(1, 40, 20);
      const mesh = new THREE.Mesh(g, mat(M.glass(0xaeb7c0, 0.28)));
      mesh.scale.set(b.a, b.b, b.b);
      mesh.position.copy(V([b.xc, b.y, b.zc]));
      root.add(mesh);
      if (b.arrows.length) {
        /* each arrow stands on the body's surface and points the way the load acts; the longest is 1.6 body radii */
        const fMax = Math.max(...b.arrows.map((a) => Math.abs(a.f))), len = 1.6 * b.b;
        const head = mat(M.toon(new THREE.Color(st.palette.ink)));
        for (const a of b.arrows) {
          const s = a.f / fMax, rr = b.b * Math.sqrt(Math.max(0, 1 - a.xi * a.xi)), L = Math.abs(s) * len;
          if (L < 1e-3) continue;
          const z0 = b.zc + Math.sign(s) * rr, z1 = z0 + Math.sign(s) * L, h = Math.min(0.3 * L, 0.2);
          line([[a.x, b.y, z0], [a.x, b.y, z1 - Math.sign(s) * h]], M.ink);
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45 * h, h, 12), head);
          cone.position.copy(V([a.x, b.y, z1 - Math.sign(s) * h / 2]));
          if (s < 0) cone.rotation.x = Math.PI;
          root.add(cone);
        }
      }
      root.add(st.label(b.arrows.length ? "Body: Munk's cross-flow load" : "Body: Munk's slender body", W(b.xc - 0.6 * b.a, b.y, b.zc + b.b), "body"));
    }

    /* ── the rotors: actuator discs and their slipstreams ── */
    const amber = mat(M.glass(0xe8a020, 0.42)), idle = mat(new THREE.LineBasicMaterial({ color: new THREE.Color(st.palette.ink), transparent: true, opacity: 0.45 }));
    const tubeMat = mat(M.glass(0x5fb4d9, 0.16));
    let labelled = false;
    for (const d of P.discs) {
      const axis = V([d.c[0] + d.axis[0], d.c[1] + d.axis[1], d.c[2] + d.axis[2]]).sub(V(d.c)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), axis);
      const g = new THREE.Group(); g.position.copy(V(d.c)); g.quaternion.copy(q); root.add(g);
      if (d.working) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(d.R, 40), amber);
        disc.rotation.x = Math.PI / 2; g.add(disc);
        if (d.profile) {
          /* the lathe turns its profile about its own y axis: radius out, distance down */
          const prof = d.profile.map((p) => new THREE.Vector2(p.r * d.R, -p.s * d.R));
          g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 40), tubeMat));
          const end = d.profile.at(-1);
          if (!labelled) {
            g.add(st.label(`Slipstream: ${(d.ratio).toFixed(3)} R far downstream`, [end.r * d.R, -end.s * d.R, 0], "tube"));
            g.add(st.label("Actuator disc", [d.R, 0, 0], "disc"));
            labelled = true;
          }
        }
      } else {
        const ring = new THREE.EllipseCurve(0, 0, d.R, d.R).getPoints(40).map((p) => new THREE.Vector3(p.x, 0, p.y));
        g.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring), idle));
      }
    }

    /* framed with a margin, so the nearest tube's end is not cut off by the stage's edge */
    const box = new THREE.Box3().setFromPoints([V(lo), V(hi)]);
    box.expandByScalar(0.06 * box.getSize(new THREE.Vector3()).length());
    st.frame(box, P.condition === "hover" ? [1.05, 0.55, 1.2] : [1.1, 0.8, 1.25]);
  }

  build();
  return {
    setPlan(p) { P = p; build(); },
    setLabels: st.setLabels, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { st.setDark(d); build(); },
    dispose() { for (const m of own) m.dispose(); own = []; st.dispose(); },
  };
}
