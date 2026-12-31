/* =====================================================================
   THE DETAILED MODEL — the sized aircraft as parts (three.js)
   =====================================================================
   buildDetailModel(geo, design) shapes every body engine/geometry.js
   sizes, and every part engine/detail-design.js sizes, at their own
   dimensions. It computes nothing about the aircraft: every length is
   read from those two, and each part keeps the name of the body it came
   from so a drawing can point at it.

   FROM engine/geometry.js   the fuselage through every sized station, the
                             wing and tail planforms and thickness, booms,
                             nacelles, motor stacks, rotor radius and blade
                             count, the pusher, the gear legs and tyres
   FROM engine/detail-design.js   windscreen, doors, cabin windows (cast
                             from the pilot's required vision and the exit
                             rules), each blade's chord, taper, root cutout
                             and twist, each spinner's radius and length
   DRAWN                     the sections of lifting surfaces and blades
                             (symmetric NACA four-digit at the sized
                             thickness; 12% for blades), the blade shank
                             between spinner and root cutout, the motor
                             fins, tyre and hub profiles, the parked blade
                             azimuths, the pusher's pitch

   Every mesh carries userData { tone, partId, part }: the blueprint
   renderer draws its lines where the part, the tone or the surface
   changes, so a window is outlined because it is a part of its own.

   Axes: geometry +x aft, +y right, +z up -> three.js (-(x - cx), z - zG, y),
   a proper rotation: the nose along +X, the right wing along +Z, ground y 0.
   Pose: tiltDeg 0 is hover (every disc flat), 90 is cruise (a tilting rotor
   and its nacelle turned about the hinge engine/mesh.js poses them on).
   ===================================================================== */
import * as THREE from "three";
import { loftRings, surfaceSections, ringsGeometry, surfaceRings, memberRings, loopXi, nacaHalf } from "../evtol-build/evtol-parts.js";
import { tiltAngleRad, tiltPt, SKID_MEMBER } from "../../engine/mesh.js";

export const TONES = Object.freeze(["skin", "glass", "dark", "metal", "blade", "control", "frame"]);
export const toneIndex = (t) => Math.max(0, TONES.indexOf(t));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const L = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / L, v[1] / L, v[2] / L]; };

export function defaultMaterials() {
  const std = (color, roughness = 0.5, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...extra });
  return {
    skin: new THREE.MeshPhysicalMaterial({ color: 0xf3f5f8, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x2b4058, roughness: 0.08, metalness: 0.1, clearcoat: 1, side: THREE.DoubleSide }),
    dark: std(0x1b1e22, 0.9), metal: std(0xb9c1ca, 0.32, 0.9), blade: std(0x2c3138, 0.42, 0.15),
    control: new THREE.MeshPhysicalMaterial({ color: 0xdfe4ea, roughness: 0.34, clearcoat: 0.6, side: THREE.DoubleSide }),
    frame: std(0x4a515b, 0.4, 0.6),
  };
}

/* Rings of a lathe about the axis p0 -> p1: profile [[radius, s 0..1]]. */
function latheRings(p0, p1, profile, n = 40) {
  const ax = sub(p1, p0), L = Math.hypot(...ax), u = unit(ax);
  let e1 = Math.abs(u[2]) < 0.9 ? cross(u, [0, 0, 1]) : cross(u, [1, 0, 0]);
  e1 = unit(e1); const e2 = unit(cross(u, e1));
  return profile.map(([r, s]) => {
    const c = add(p0, u, s * L), ring = [];
    for (let k = 0; k <= n; k++) { const a = (2 * Math.PI * k) / n; ring.push(add(add(c, e1, Math.max(1e-4, r) * Math.cos(a)), e2, Math.max(1e-4, r) * Math.sin(a))); }
    return ring;
  });
}

export function buildDetailModel(geo, design, { tiltDeg = 0, materials = null, around = 96 } = {}) {
  const M = materials ?? defaultMaterials();
  const bodies = geo?.bodies ?? [];
  const fus = bodies.find((b) => b.kind === "fuselage");
  const cx = fus ? (fus.x0 + fus.x1) / 2 : 0;
  const zG = geo?.gear?.zGround ?? geo?.extents?.zMin ?? 0;
  const W = (x, y, z) => new THREE.Vector3(-(x - cx), z - zG, y);
  const group = new THREE.Group(); group.name = "detail-model";
  const parts = [];
  let nextId = 1;
  const newPart = (name, kind, extra = {}) => { const P = { name, kind, id: nextId++, meshes: [], ...extra }; parts.push(P); return P; };
  const addMesh = (P, g, tone) => {
    const m = new THREE.Mesh(g, M[tone] ?? M.skin);
    m.userData = { tone, partId: P.id, part: P.name, kind: P.kind };
    m.castShadow = true; m.receiveShadow = true;
    group.add(m); P.meshes.push(m); return m;
  };
  const geom = (rings, xf, opts) => ringsGeometry(rings, xf ? (x, y, z) => W(...xf([x, y, z])) : W, opts);

  /* The pose of a tilting part: a turn about its rotor's hinge. */
  const rotorByLabel = new Map(bodies.filter((b) => b.kind === "rotor").map((b) => [String(b.label), b]));
  const poseOf = (b) => {
    if (!b?.tilting) return null;
    let h = b.hinge;
    if (!h && b.kind === "nacelle") { const mate = rotorByLabel.get(String(b.label ?? "").replace(/ nacelle$/, "")); h = mate?.hinge ?? mate; }
    if (!h) return null;
    const a = tiltAngleRad(b, tiltDeg);
    if (!a) return null;
    return (p) => tiltPt(p[0] - h.x, p[1] - h.y, p[2] - h.z, h.x, h.y, h.z, a);
  };

  /* ── Fuselage and the cabin openings ── */
  if (fus) {
    const P = newPart("Fuselage", "fuselage");
    addMesh(P, geom(loftRings(fus, { around, maxStep: 0.04 }).map((r) => r.pts)), "skin");
  }
  const cab = design?.cabin;
  if (cab?.ok) {
    cab.windscreen?.panes.forEach((rows, i) => addMesh(newPart(`Windscreen ${i ? "left" : "right"}`, "windscreen"), geom(rows, null, { caps: false }), "glass"));
    for (const d of cab.doors) addMesh(newPart(`Door ${d.side > 0 ? "right" : "left"}`, "door"), geom(d.rows, null, { caps: false }), "control");
    for (const w of cab.windows) addMesh(newPart(`${w.kind[0].toUpperCase()}${w.kind.slice(1)} ${w.side > 0 ? "R" : "L"} ${w.x0.toFixed(2)}`, w.kind.replace(/ /g, "-")), geom(w.rows, null, { caps: false }), "glass");
  }

  /* ── Lifting surfaces and their controls ── */
  const wing = bodies.find((b) => b.kind === "wing");
  for (const b of bodies.filter((q) => ["wing", "htail", "vtail", "vfin", "winglet"].includes(q.kind))) {
    const P = newPart(b.label ?? b.kind, b.kind);
    for (const secs of surfaceSections(b)) addMesh(P, geom(surfaceRings(secs, { np: 36 })), "skin");
  }
  for (const b of bodies.filter((q) => q.kind === "control")) {
    const q = b.quad; if (!q || q.length !== 4) continue;
    const P = newPart(b.label ?? "Control", "control");
    if (b.surface === "wing" && wing) {
      const sec = (h, t) => { const c = (t[0] - h[0]) / b.chordFrac; return { le: [t[0] - c, h[1], h[2]], c, tc: wing.thickRatio ?? 0.12, n: [0, 0, 1] }; };
      addMesh(P, geom(surfaceRings([sec(q[0], q[1]), sec(q[3], q[2])], { np: 10, xi0: 1 - b.chordFrac, inflate: 1.03, proud: 0.003 })), "control");
    } else {
      const n = unit(cross(sub(q[1], q[0]), sub(q[3], q[0])));
      const slab = [q, q.map((p) => add(p, n, 0.015))].map((s) => [...s, s[0]]);
      addMesh(P, geom(slab), "control");
    }
  }

  /* ── Booms, nacelles, members, motor stacks ── */
  for (const b of bodies.filter((q) => q.kind === "nacelle" || q.kind === "sponson")) {
    const P = newPart(b.label ?? b.kind, b.kind);
    addMesh(P, geom(loftRings(b, { around: 48, maxStep: 0.05 }).map((r) => r.pts), poseOf(b)), "skin");
  }
  for (const b of bodies.filter((q) => q.kind === "boom")) {
    const label = String(b.label ?? ""), xf = poseOf(b);
    if (b.stations) { addMesh(newPart(label, "boom"), geom(loftRings(b, { around: 40, maxStep: 0.06 }).map((r) => r.pts), xf), "skin"); continue; }
    const p0 = [b.x0 ?? b.x, b.y0 ?? b.y ?? 0, b.z0 ?? b.z], p1 = [b.x1 ?? b.x, b.y ?? 0, b.z];
    if (b.motorPart) {
      const R = b.radius, P = newPart(label, "motor");
      if (/ motor$/.test(label)) {
        const prof = [[R * 0.62, 0], [R * 0.96, 0.03], [R, 0.08]];
        for (let i = 0; i <= 10; i++) { const s = 0.12 + (0.74 * i) / 10; prof.push([R, s], [R * 0.94, s + 0.035]); }
        prof.push([R, 0.92], [R * 0.9, 1]);
        addMesh(P, geom(latheRings(p0, p1, prof, 48), xf), "metal");
      } else if (/ hub$/.test(label)) {
        addMesh(P, geom(latheRings(p0, p1, [[R * 0.97, 0], [R, 0.1], [R, 0.9], [R * 0.95, 1]], 48), xf), "frame");
      } else addMesh(P, geom(latheRings(p0, p1, [[R, 0], [R, 1]], 32), xf), "metal");
      continue;
    }
    const strut = / strut$| linkage$/.test(label) || SKID_MEMBER.test(label);
    addMesh(newPart(label, strut ? "strut" : "member"), geom(memberRings(p0, p1, b.radius, Number(b.chord) || 0, 32), xf), strut ? "metal" : "skin");
  }

  /* ── Rotors and the pusher: blades, shank, spinner ── */
  for (const b of bodies.filter((q) => q.kind === "rotor" || q.kind === "pusher")) {
    const D = design?.blades?.get(b.label), S = design?.spinners?.get(b.label);
    if (!D) continue;
    const xf = poseOf(b), c = [b.x, b.y ?? 0, b.z];
    const pusher = b.kind === "pusher";
    const n = pusher ? [1, 0, 0] : [0, 0, 1], e1 = pusher ? [0, 1, 0] : [1, 0, 0], e2 = unit(cross(n, e1));
    const B = D.B, phase = B === 4 ? Math.PI / 4 : Math.PI / (2 * B);
    const spin = (b.y ?? 0) >= 0 ? 1 : -1;
    const rS = S ? S.radius : 0.1 * D.R;
    /* stations: shank (round) from inside the spinner to the root cutout, then the aerofoil */
    const st = [];
    for (const f of [0.6, 0.85, 1.0]) st.push({ r: rS * f, round: 1 });
    const x0 = D.r0 / D.R;
    st.push({ r: Math.max(D.r0, rS * 1.05), round: 0.6 });
    for (let x = Math.max(x0 + 0.04, rS * 1.05 / D.R + 0.03); x < 0.955; x += 0.05) st.push({ r: x * D.R, round: 0 });
    for (const x of [0.96, 0.975, 0.988, 0.996, 1.0]) st.push({ r: x * D.R, round: 0 });
    const chordAt = (r) => { const t = Math.max(0, Math.min(1, (r - D.r0) / (D.R - D.r0))); let ch = D.cRoot + (D.cTip - D.cRoot) * t; const x = r / D.R; if (x > 0.95) ch *= Math.sqrt(Math.max(0.02, 1 - ((x - 0.95) / 0.05) ** 2)); return ch; };
    const thetaAt = (r) => {
      const x = r / D.R;
      if (pusher || D.beta34Deg == null) return (20 - 12 * (x - 0.75)) * (Math.PI / 180);     // drawn: 20 deg at 0.75 R, NASA's -12 deg linear twist
      const s = D.stations.reduce((a, q) => (Math.abs(q.r - r) < Math.abs(a.r - r) ? q : a));
      return (s.thetaDeg ?? 10) * (Math.PI / 180);
    };
    const loop = loopXi(14);
    const P = newPart(b.label ?? b.kind, pusher ? "pusher" : "rotor", { radius: D.R, blades: B });
    for (let k = 0; k < B; k++) {
      const psi = phase + (2 * Math.PI * k) / B;
      const er = add([0, 0, 0].map((_, i) => e1[i] * Math.cos(psi)), e2, Math.sin(psi));
      const et = unit(cross(n, er).map((v) => v * spin));
      const rings = st.map(({ r, round }) => {
        const ch = chordAt(Math.max(r, D.r0)), th = r < D.r0 ? thetaAt(D.r0) : thetaAt(r);
        const tH = add(et.map((v) => v * Math.cos(th)), n, Math.sin(th)), wH = add(et.map((v) => -v * Math.sin(th)), n, Math.cos(th));
        const rc = 0.16 * D.cRoot;
        return loop.map(([xi, side], j) => {
          const fa = [(0.25 - xi) * ch, side * nacaHalf(xi, 0.12) * ch];
          const ang = (Math.PI * j) / (loop.length - 1) * 2, fc = [rc * Math.cos(ang), rc * Math.sin(ang)];
          const q = [fa[0] * (1 - round) + fc[0] * round, fa[1] * (1 - round) + fc[1] * round];
          return add(add(add(c, er, r), tH, q[0]), wH, q[1]);
        });
      });
      addMesh(P, geom(rings, xf), "blade");
    }
    if (S) {
      const SP = newPart(`${b.label} spinner`, "spinner");
      const base = add(c, n, -0.35 * S.length), tip = add(base, n, S.length);
      const prof = S.profile.map(([u, rho]) => [rho, 1 - u / S.length]).reverse();
      addMesh(SP, geom(latheRings(base, tip, [[S.radius * 0.98, -0.02], ...prof], 40), xf), "skin");
    }
  }

  /* ── Wheels ── */
  for (const b of bodies.filter((q) => q.kind === "wheel")) {
    const R = b.radius || 0.25, w = b.width || 0.15, rr = 0.58 * R, c = [b.x, b.y ?? 0, b.z];
    const a0 = add(c, [0, 1, 0], -w / 2), a1 = add(c, [0, 1, 0], w / 2);
    const P = newPart(b.label ?? "Wheel", "wheel");
    const tyre = [[rr, 0], [R * 0.86, 0.02], [R * 0.97, 0.12], [R, 0.3], [R, 0.7], [R * 0.97, 0.88], [R * 0.86, 0.98], [rr, 1]];
    addMesh(P, geom(latheRings(a0, a1, tyre, 48), null, { caps: false }), "dark");
    addMesh(P, geom(latheRings(add(c, [0, 1, 0], -w * 0.42), add(c, [0, 1, 0], w * 0.42), [[rr, 0], [rr, 1]], 40)), "metal");
    addMesh(P, geom(latheRings(add(c, [0, 1, 0], -w * 0.48), add(c, [0, 1, 0], w * 0.48), [[rr * 0.45, 0], [rr * 0.5, 0.5], [rr * 0.45, 1]], 24)), "frame");
  }

  /* Rotor discs in the current pose, for the drawing's dashed circles. */
  const discs = bodies.filter((b) => b.kind === "rotor" || b.kind === "pusher").map((b) => {
    const xf = poseOf(b), c0 = [b.x, b.y ?? 0, b.z];
    const n0 = b.kind === "pusher" ? [1, 0, 0] : [0, 0, 1];
    const centre = xf ? xf(c0) : c0, tipN = xf ? xf(add(c0, n0)) : add(c0, n0);
    return { label: b.label, kind: b.kind, radius: b.radius, centre, normal: unit(sub(tipN, centre)), tilting: !!b.tilting, stopped: !!b.stopped };
  });
  return { group, parts, discs, toWorld: W, cx, zG, materials: M };
}
