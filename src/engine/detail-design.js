/* =====================================================================
   DETAIL DESIGN — the parts the outline geometry does not size
   =====================================================================
   engine/geometry.js sizes the outline: the fuselage stations, the wing,
   the tail, the booms, the rotors, the gear. The detailed model and the
   blueprint sheet need more than an outline: a windscreen, doors, cabin
   windows, blades with a planform and a twist, spinners. This module
   sizes each of those from a written rule and says which rule, so no
   length in the detailed model is a proportion somebody liked.

   Pure and three.js-free, so a gate holds every number in Node.

   WHAT EACH PART COMES FROM (RULES below carries the text of each)
     windscreen      the pilot's minimum vision areas of FAA AC 29-2C,
                     AC 29.773, cast from the pilot's eye onto the drawn
                     skin: the glass is where the required sight lines
                     leave the fuselage, ahead of the door
     centre post     no wider than the 2.5 in AC 29.773 allows outside 20
                     degrees of the pilot's forward line of sight; the
                     post's angle from that line is computed and reported
     doors           one each side at the front row, the 14 CFR 29.807(a)(1)
                     Type I floor-level opening (24 x 48 in, corner radii
                     one third of the width), which also serves as the exit
                     14 CFR 27.807(a)(1) asks for on each side
     door windows    the same vision areas: the pilot's sight lines that
                     leave through the door, inside a 2.5 in frame
     cabin windows   one each side at every other seat row, each the
                     29.807(a)(4) Type IV opening (19 x 26 in), so each can
                     be the exit EASA MOC VTOL.2315(a) asks for, one each
                     side per unit of four passenger seats; the ones that
                     are required exits are marked
     blades          the sized radius, blade count and solidity (mean
                     chord = sigma pi R / B); planform taper 0.75 and root
                     cutout 0.10 R from NASA's lift+cruise NDARC deck; the
                     twist is the sizer's own hover-ideal twist through its
                     collective (engine/blade.js)
     spinners        radius 0.10 R and wetted area 1.5 pi R_spin^2, the
                     values of NASA's tiltwing NDARC deck for the spinner
                     model of NDARC (TP-2015-218751 §12-10)

   INTERIM, AND SAID SO. The pilot's eye height above the cabin floor is
   not yet from a source this project has read (FAA HFDS ch. 14 and the
   ANSUR II tables wait on a download). It is held in one named constant,
   EYE_ABOVE_FLOOR_M, flagged interim, and the drawing prints the flag.
   The cabin floor and the seat-row pitch are the Build Lab's own drawn
   values (panels/evtol-build/build-plan.js), so the two models agree.

   AXES are engine/geometry.js's: +x aft from the nose, +y right, +z up.
   ===================================================================== */
import { cabinAdequacy } from "./cabin.js";
import { beta34Deg, idealTwistDeg } from "./blade.js";

const DEG = Math.PI / 180;
const IN = 0.0254;

export const RULES = Object.freeze({
  doorTypeI: Object.freeze({
    w: 24 * IN, h: 48 * IN, rFrac: 1 / 3,
    src: "14 CFR 29.807(a)(1): Type I, a floor-level exit with a rectangular opening of not less than 24 inches wide by 48 inches high, with corner radii not greater than one-third the width of the exit",
  }),
  windowTypeIV: Object.freeze({
    w: 19 * IN, h: 26 * IN, rFrac: 1 / 3,
    src: "14 CFR 29.807(a)(4): Type IV, a rectangular opening of not less than 19 inches wide by 26 inches high, with corner radii not greater than one-third the width of the exit",
  }),
  exitsEachSide: Object.freeze({
    seatsPerUnit: 4,
    src: "EASA MOC-2 SC-VTOL Issue 3 (2022), MOC VTOL.2315(a): an exit each side for each unit (or part of a unit) of four passenger seats; 14 CFR 27.807(a)(1),(a)(2): at least one exit each side, and a door may serve as one",
  }),
  vision: Object.freeze({
    src: "FAA AC 29-2C, AC 29.773 pilot compartment view, minimum vision areas, as given in FAA 'Human Factors Considerations in the Design and Evaluation of Flight Deck Displays and Controls' (2013) §2.3; the AC's own text is not yet read",
  }),
  obstruction: Object.freeze({
    maxW: 2.5 * IN, clearDeg: 20,
    src: "FAA AC 29-2C, AC 29.773: no vertical obstruction within 20 degrees either side of the pilot's forward line of sight; elsewhere none wider than 2.5 inches; as given in the same FAA report, §2.3",
  }),
  spinner: Object.freeze({
    radiusFracR: 0.10, swetFrac: 1.5,
    src: "NASA tiltwing concept NDARC deck: fRadius_spin = 0.1, fSwet_spin = 1.5 (spinner wetted area 1.5 pi R_spin^2), the spinner model of NDARC, NASA/TP-2015-218751 §12-10",
  }),
  blade: Object.freeze({
    taper: 0.75, xroot: 0.10,
    src: "NASA lift+cruise concept NDARC deck: lift and cruise rotors, taper 0.75, root cutout xroot = 0.10",
  }),
});

/* Interim (see the header). Floor and pitch: the Build Lab's drawn values. */
export const EYE_ABOVE_FLOOR_M = Object.freeze({ value: 1.15, interim: true,
  note: "interim: seat height plus seated eye height, not yet from a source read here" });
export const FLOOR_ABOVE_BOTTOM_M = 0.30;
export const ROW_PITCH_M = 0.86;
export const SEAT_Y_M = 0.27;

/* ── The minimum vision areas, AC 29.773 (pilot in the right seat) ──────
   Azimuth psi positive to the right of straight ahead, elevation phi
   positive up, both in degrees.
     A  20 up, 0 to 100 left           B  20 down, 10 to 100 left
     C  20 down at 10 left, falling to 30 down at 10 right
     D  50 down, 10 to 135 right
     E  20 up at 0, rising to 40 up at 80, 40 up to 100, back to 20 at 135 right */
export const VISION_PSI = Object.freeze([-100, 135]);
export function visionUpDeg(psi) {
  if (psi <= 0) return 20;
  if (psi <= 80) return 20 + (20 * psi) / 80;
  if (psi <= 100) return 40;
  return 40 - (20 * (psi - 100)) / 35;
}
export function visionDownDeg(psi) {
  if (psi <= -10) return -20;
  if (psi <= 10) return -20 - (10 * (psi + 10)) / 20;
  return -50;
}

/* ── The fuselage skin as a function ─────────────────────────────────
   The same section the 3D loft passes through (evtol-parts.js loftRings,
   build-plan.js sectionAt): every station exactly, and between stations
   width, height, offset and corner exponent on a monotone cubic. */
export function sectionExponent(r) {
  if (!(r > 0.001)) return 2;
  const rr = Math.max(0.02, Math.min(0.5, r));
  return 2 + 6 * (1 - rr / 0.5);
}
function monotone(xs, ys) {
  const n = xs.length, d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (x, i) => {
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
export function loftEval(b) {
  const L = b.x1 - b.x0, st = b.stations, y0 = b.y ?? 0;
  /* the first chain only (a fuselage has one); steps end a chain */
  let end = st.length - 1;
  for (let k = 1; k < st.length; k++) if (!(st[k].t > st[k - 1].t)) { end = k - 1; break; }
  const idx = []; for (let k = 0; k <= end; k++) idx.push(k);
  const xs = idx.map((k) => b.x0 + st[k].t * L);
  const F = ["w", "h", "dz"].map((q) => monotone(xs, idx.map((k) => Number(st[k][q]) || 0)));
  const Fe = monotone(xs, idx.map((k) => sectionExponent(st[k].r || 0)));
  const seg = (x) => { let i = 0; while (i < xs.length - 2 && xs[i + 1] < x) i++; return i; };
  const at = (x) => {
    if (!(x >= xs[0] && x <= xs[xs.length - 1])) return null;
    const i = seg(x);
    const w = Math.max(0, F[0](x, i)), h = Math.max(0, F[1](x, i));
    const e = Math.min(8, Math.max(2, Fe(x, i)));
    return { x, yc: y0, zc: b.z + F[2](x, i), hw: w / 2, hh: h / 2, e };
  };
  const pow = (c, e) => (e === 2 ? c : Math.sign(c) * Math.pow(Math.abs(c), 2 / e));
  /* angle a: 0 is +y (right), pi/2 the top, pi the left, 3pi/2 the belly */
  const point = (x, a) => {
    const s = at(x); if (!s) return null;
    return [x, s.yc + s.hw * pow(Math.cos(a), s.e), s.zc + s.hh * pow(Math.sin(a), s.e)];
  };
  const inside = (x, y, z) => {
    const s = at(x); if (!s || s.hw <= 0 || s.hh <= 0) return false;
    return Math.pow(Math.abs((y - s.yc) / s.hw), s.e) + Math.pow(Math.abs((z - s.zc) / s.hh), s.e) <= 1;
  };
  /* The skin's angle at height z on one side (+1 right, -1 left). */
  const angleAtZ = (x, z, side) => {
    const s = at(x); if (!s) return null;
    const fz = Math.max(-1, Math.min(1, (z - s.zc) / s.hh));
    const sa = Math.sign(fz) * Math.pow(Math.abs(fz), s.e / 2);
    const a = Math.asin(Math.max(-1, Math.min(1, sa)));
    return side > 0 ? a : Math.PI - a;
  };
  /* Outward unit normal of the skin at (x, a), by finite differences. */
  const normal = (x, a) => {
    const hx = 1e-3, ha = 1e-3;
    const p = point(x, a), px = point(Math.min(x + hx, xs[xs.length - 1]), a) ?? p, pa = point(x, a + ha);
    const u = [px[0] - p[0], px[1] - p[1], px[2] - p[2]], v = [pa[0] - p[0], pa[1] - p[1], pa[2] - p[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const L2 = Math.hypot(...n) || 1, s = at(x);
    /* outward: the side away from the section's centre */
    const out = (p[1] - s.yc) * n[1] + (p[2] - s.zc) * n[2] >= 0 ? 1 : -1;
    return n.map((c) => (out * c) / L2);
  };
  /* Where a ray from inside first leaves the skin. */
  const exit = (E, d, sMax = 6) => {
    if (!inside(...E)) return null;
    let s0 = 0, s1 = 0;
    for (let s = 0.01; s <= sMax; s += 0.01) {
      if (!inside(E[0] + d[0] * s, E[1] + d[1] * s, E[2] + d[2] * s)) { s1 = s; break; }
      s0 = s;
    }
    if (!s1) return null;
    for (let k = 0; k < 40; k++) {
      const m = (s0 + s1) / 2;
      if (inside(E[0] + d[0] * m, E[1] + d[1] * m, E[2] + d[2] * m)) s0 = m; else s1 = m;
    }
    const s = (s0 + s1) / 2, P = [E[0] + d[0] * s, E[1] + d[1] * s, E[2] + d[2] * s];
    const sec = at(Math.min(xs[xs.length - 1], Math.max(xs[0], P[0])));
    if (!sec || !(sec.hw > 0) || !(sec.hh > 0)) return { P, a: P[2] >= b.z ? Math.PI / 2 : -Math.PI / 2, s, end: true };
    let a = Math.atan2(Math.sign(P[2] - sec.zc) * Math.pow(Math.abs((P[2] - sec.zc) / sec.hh), sec.e / 2),
                       Math.sign(P[1] - sec.yc) * Math.pow(Math.abs((P[1] - sec.yc) / sec.hw), sec.e / 2));
    if (a < -Math.PI / 2) a += 2 * Math.PI;
    return { P, a, s };
  };
  return { at, point, inside, angleAtZ, normal, exit, x0: xs[0], x1: xs[xs.length - 1] };
}

/* ── Patches on the skin ─────────────────────────────────────────────
   A patch is rows of skin points, each lifted `proud` metres off the skin
   along its normal, so a window is a surface of its own lying on the
   body. A rounded-rectangle patch is built in (x, z) on one side. */
function roundedPatch(F, side, x0, x1, z0, z1, r, proud, segsX = 18, segsZ = 14) {
  const rows = [];
  const zc = (z0 + z1) / 2, hz = (z1 - z0) / 2, xc = (x0 + x1) / 2, hx = (x1 - x0) / 2;
  r = Math.max(0, Math.min(r, hx, hz));
  for (let i = 0; i <= segsX; i++) {
    const x = x0 + ((x1 - x0) * i) / segsX, dx = Math.abs(x - xc) - (hx - r);
    const cut = dx > 0 ? r - Math.sqrt(Math.max(0, r * r - dx * dx)) : 0;
    const row = [];
    for (let k = 0; k <= segsZ; k++) {
      const z = zc - (hz - cut) + (2 * (hz - cut) * k) / segsZ;
      const a = F.angleAtZ(x, z, side); if (a == null) return null;
      const p = F.point(x, a), n = F.normal(x, a);
      row.push([p[0] + n[0] * proud, p[1] + n[1] * proud, p[2] + n[2] * proud]);
    }
    rows.push(row);
  }
  return rows;
}

/* The patch between angles a0(x) and a1(x) for x in [x0, x1]. */
function anglePatch(F, xs, a0, a1, proud, na = 20) {
  const rows = [];
  for (const x of xs) {
    const lo = a0(x), hi = a1(x);
    if (!(hi > lo)) continue;
    const row = [];
    for (let k = 0; k <= na; k++) {
      const a = lo + ((hi - lo) * k) / na, p = F.point(x, a), n = F.normal(x, a);
      row.push([p[0] + n[0] * proud, p[1] + n[1] * proud, p[2] + n[2] * proud]);
    }
    rows.push(row);
  }
  return rows.length >= 2 ? rows : null;
}

/* ── The cabin, its seats and the pilot's eye ────────────────────────── */
export function cabinLayout(p, SR, fus) {
  const F = loftEval(fus);
  const occ = cabinAdequacy({ fusLen: Number(SR?.fusLen) || (fus.x1 - fus.x0), fusDiam: p.fusDiam,
    payload: p.payload, nOccupants: p.nOccupants ?? p.nSeats }).occupants;
  const nSeats = Math.max(1, Math.round(occ));
  const rows = [];
  let left = nSeats;
  if (left % 2 === 1) { rows.push([left > 1 ? SEAT_Y_M : 0]); left--; }
  while (left > 0) { rows.push([-SEAT_Y_M, SEAT_Y_M]); left -= 2; }
  const xSeats = Number(SR?.cgStations?.furnishings);
  const xMid = Number.isFinite(xSeats) ? xSeats : fus.x0 + 0.4 * (fus.x1 - fus.x0);
  const x0 = xMid - ((rows.length - 1) * ROW_PITCH_M) / 2;
  const rowX = rows.map((_, i) => x0 + i * ROW_PITCH_M);
  const floorAt = (x) => { const s = F.at(x); return s ? s.zc - s.hh + FLOOR_ABOVE_BOTTOM_M : null; };
  const pilotY = rows[0].length === 1 ? rows[0][0] : SEAT_Y_M;
  const eye = [rowX[0], pilotY, floorAt(rowX[0]) + EYE_ABOVE_FLOOR_M.value];
  return { F, nSeats, rows, rowX, floorAt, eye, pilotY, nPassengers: nSeats - 1 };
}

/* ── Windscreen, doors, windows ──────────────────────────────────────── */
export function cabinOpenings(p, SR, fus, { proud = 0.004, stepDeg = 1 } = {}) {
  const C = cabinLayout(p, SR, fus), F = C.F, E = C.eye;
  if (!F.inside(...E)) return { ...C, ok: false, why: "the pilot's eye point is outside the skin" };
  const D = RULES.doorTypeI, Wn = RULES.windowTypeIV, post = RULES.obstruction.maxW;
  /* The doors: front row, from the floor up, both sides. */
  const xd0 = C.rowX[0] - D.w / 2, xd1 = C.rowX[0] + D.w / 2;
  const zd0 = C.floorAt(C.rowX[0]), zd1 = zd0 + D.h;
  const xA = xd0 - post;                                   // the A-pillar: one 2.5 in post ahead of the door
  /* Every required sight line, cast onto the skin. */
  const hits = [];
  for (let psi = VISION_PSI[0]; psi <= VISION_PSI[1] + 1e-9; psi += stepDeg) {
    const up = visionUpDeg(psi), dn = visionDownDeg(psi);
    for (let phi = dn; phi <= up + 1e-9; phi += stepDeg) {
      const cp = Math.cos(phi * DEG);
      const d = [-cp * Math.cos(psi * DEG), cp * Math.sin(psi * DEG), Math.sin(phi * DEG)];
      const h = F.exit(E, d);
      if (h) hits.push({ psi, phi, ...h });
    }
  }
  /* Windscreen: the sight lines that leave ahead of the A-pillar, made
     symmetric (a pilot may sit either side), between the lowest such hit
     at each angle round the skin and the pillar. */
  const front = hits.filter((h) => h.P[0] < xA);
  const bins = new Map(), BIN = 2 * DEG;
  for (const h of front) for (const a of [h.a, Math.PI - h.a]) {
    const k = Math.round(a / BIN);
    bins.set(k, Math.min(bins.get(k) ?? Infinity, Math.max(F.x0 + 0.01, h.P[0])));   // a sight line out through the nose tip counts at the tip
  }
  let windscreen = null, postDeg = null;
  if (bins.size) {
    const ks = [...bins.keys()].sort((a, b) => a - b), kMin = ks[0], kMax = ks[ks.length - 1];
    const xlo = [];
    for (let k = kMin; k <= kMax; k++) xlo.push(bins.get(k) ?? null);
    for (let i = 0; i < xlo.length; i++) if (xlo[i] == null) xlo[i] = xlo[i - 1] ?? xlo.find((v) => v != null);
    /* the edge is the envelope of the hits; smooth it without uncovering any */
    const sm = xlo.map((v, i) => Math.min(v, ...[xlo[i - 1], xlo[i + 1]].filter((q) => q != null)));
    const xLoAt = (a) => {
      const u = a / BIN - kMin, i = Math.max(0, Math.min(sm.length - 2, Math.floor(u))), f = Math.max(0, Math.min(1, u - i));
      return sm[i] * (1 - f) + sm[i + 1] * f;
    };
    const aMin = kMin * BIN, aMax = kMax * BIN, xFirst = Math.min(...sm);
    /* The centre post: the strip |y| < 1.25 in down the top of the nose. */
    const halfPostA = (x) => { const s = F.at(x); if (!s) return Math.PI / 2; return Math.asin(Math.min(1, (post / 2) / Math.max(1e-6, s.hw))); };
    const N = 24, xs = [];
    for (let i = 0; i <= N; i++) xs.push(xFirst + ((xA - xFirst) * i) / N);
    const lowEdge = (x, lo, hi) => {               // the angle range at x where the hit envelope is ahead of x
      let a0 = null, a1 = null;
      for (let j = 0; j <= 200; j++) { const a = lo + ((hi - lo) * j) / 200; if (xLoAt(a) <= x + 1e-9) { if (a0 == null) a0 = a; a1 = a; } }
      return [a0, a1];
    };
    const right = anglePatch(F, xs, (x) => lowEdge(x, aMin, Math.PI / 2)[0] ?? Math.PI / 2, (x) => Math.PI / 2 - halfPostA(x), proud);
    const leftP = anglePatch(F, xs, (x) => Math.PI / 2 + halfPostA(x), (x) => lowEdge(x, Math.PI / 2, aMax)[1] ?? Math.PI / 2, proud);
    windscreen = { panes: [right, leftP].filter(Boolean), xFirst, xA, aMin, aMax };
    /* The post's angle from the pilot's forward line, at eye height. */
    const xs2 = []; for (let x = xFirst; x < xA; x += 0.01) { const q = F.point(x, Math.PI / 2); if (q && Math.abs(q[2] - E[2]) < 0.6) xs2.push(q); }
    const target = xs2.length ? xs2.reduce((a, b) => (Math.abs(b[2] - E[2]) < Math.abs(a[2] - E[2]) ? b : a)) : null;
    if (target) postDeg = Math.atan2(Math.abs(E[1] - 0), E[0] - target[0]) / DEG;
  }
  /* Door windows: the sight lines that leave through the door, inside a
     2.5 in frame, made symmetric. */
  const fr = post, inDoor = (h) => h.P[0] > xd0 + fr && h.P[0] < xd1 - fr && h.P[2] > zd0 + fr && h.P[2] < zd1 - fr;
  const dh = hits.filter(inDoor);
  let doorWin = null;
  if (dh.length) {
    const zs = dh.map((h) => h.P[2]);
    doorWin = { x0: xd0 + fr, x1: xd1 - fr, z0: Math.min(...zs), z1: Math.min(zd1 - fr, Math.max(...zs)) };
  }
  const doors = [], windows = [];
  for (const side of [1, -1]) {
    const door = roundedPatch(F, side, xd0, xd1, zd0, zd1, D.rFrac * D.w, proud * 0.5);
    if (door) doors.push({ side, x0: xd0, x1: xd1, z0: zd0, z1: zd1, rows: door });
    if (doorWin) {
      const r = Math.min(D.rFrac * D.w - fr, (doorWin.x1 - doorWin.x0) / 2);
      const g = roundedPatch(F, side, doorWin.x0, doorWin.x1, doorWin.z0, doorWin.z1, Math.max(0, r), proud);
      if (g) windows.push({ side, kind: "door window", ...doorWin, rows: g });
    }
  }
  /* Cabin windows: rows after the first, the Type IV opening at the row's eye height. */
  const units = Math.ceil(Math.max(0, C.nPassengers) / RULES.exitsEachSide.seatsPerUnit);
  const extraExits = Math.max(0, units - 1);                 // the door is the first exit on each side
  const winRows = C.rowX.slice(1);
  winRows.forEach((x, i) => {
    const zc = C.floorAt(x) + EYE_ABOVE_FLOOR_M.value;
    const isExit = i >= winRows.length - extraExits;
    for (const side of [1, -1]) {
      const g = roundedPatch(F, side, x - Wn.w / 2, x + Wn.w / 2, zc - Wn.h / 2, zc + Wn.h / 2, Wn.rFrac * Wn.w, proud);
      if (g) windows.push({ side, kind: isExit ? "exit window" : "window", x0: x - Wn.w / 2, x1: x + Wn.w / 2, z0: zc - Wn.h / 2, z1: zc + Wn.h / 2, rows: g });
    }
  });
  return {
    ...C, ok: true, hits: hits.length, xA, windscreen, doors, windows,
    postDeg, postClear: postDeg == null ? null : postDeg >= RULES.obstruction.clearDeg,
    exitsEachSide: 1 + Math.min(extraExits, winRows.length), exitsRequiredEachSide: Math.max(1, units),
  };
}

/* ── Blades and spinners ─────────────────────────────────────────────── */
/* The spinner profile: a power-law nose, radius rho(u) = R (u/L)^0.6 at
   distance u from the tip. Its length is solved so the wetted area is
   the deck's 1.5 pi R^2. */
export const SPINNER_EXPONENT = 0.6;
export function spinnerLateralArea(R, L, n = 400) {
  let A = 0;
  for (let i = 0; i < n; i++) {
    const u0 = (L * i) / n, u1 = (L * (i + 1)) / n;
    const r0 = R * Math.pow(u0 / L, SPINNER_EXPONENT), r1 = R * Math.pow(u1 / L, SPINNER_EXPONENT);
    A += Math.PI * (r0 + r1) * Math.hypot(u1 - u0, r1 - r0);
  }
  return A;
}
export function spinnerFor(rotorRadius) {
  const R = RULES.spinner.radiusFracR * rotorRadius, target = RULES.spinner.swetFrac * Math.PI * R * R;
  let lo = 0.01 * R, hi = 5 * R;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (spinnerLateralArea(R, m) < target) lo = m; else hi = m; }
  const L = (lo + hi) / 2;
  const profile = [];
  for (let i = 0; i <= 16; i++) { const u = (L * i) / 16; profile.push([u, R * Math.pow(u / L, SPINNER_EXPONENT)]); }
  return { radius: R, length: L, wetted: spinnerLateralArea(R, L), target, profile };
}

/* A blade: chord and pitch at stations from the root cutout to the tip. */
export function bladeFor(rotor, SR = {}) {
  const R = rotor.radius, B = Math.max(2, rotor.blades || 3), sigma = rotor.solidity || Number(SR.solidityUsed) || 0.1;
  const cMean = (sigma * Math.PI * R) / B, lam = RULES.blade.taper, r0 = RULES.blade.xroot * R;
  const cRoot = (2 * cMean) / (1 + lam), cTip = lam * cRoot;
  const b34 = beta34Deg({ ctSigma: Number(SR.ctSigma), solidity: Number(SR.solidityUsed) || sigma });
  const stations = [];
  for (let i = 0; i <= 20; i++) {
    const r = r0 + ((R - r0) * i) / 20, x = r / R;
    const theta = b34 != null ? idealTwistDeg(b34, Math.max(0.2, x)) : null;
    stations.push({ r, c: cRoot + (cTip - cRoot) * ((r - r0) / (R - r0)), thetaDeg: theta });
  }
  return { R, B, sigma, cMean, cRoot, cTip, r0, beta34Deg: b34, stations };
}

/* ── Everything, for one design ──────────────────────────────────────── */
export function detailDesign(p, SR, geo) {
  const fus = geo?.bodies?.find((b) => b.kind === "fuselage");
  const cabin = fus && fus.stations ? cabinOpenings(p, SR, fus) : null;
  const rotors = (geo?.bodies ?? []).filter((b) => b.kind === "rotor" || b.kind === "pusher");
  const blades = new Map(), spinners = new Map();
  for (const r of rotors) { blades.set(r.label, bladeFor(r, SR)); spinners.set(r.label, spinnerFor(r.radius)); }
  return { cabin, blades, spinners, rules: RULES, interim: [EYE_ABOVE_FLOOR_M] };
}
