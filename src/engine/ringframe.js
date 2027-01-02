/* =====================================================================
   THE MULTICOPTER'S RING FRAME: ARMS AND A RING, SOLVED AS ONE FRAME
   =====================================================================
   WHY THIS FILE EXISTS
   The user's reference picture of the multicopter (MC-VTOL-3V-05, shared
   2026-12-29 and again 2026-12-31 with "see this and follow this") carries
   its rotors on a RING of tubes joining the hubs, each hub also on a radial
   arm to the cabin. engine/booms.js sized the arms only, each a cantilever
   carrying its rotor alone. A ring changes that: it joins the hubs, so a
   rotor's load is shared with its neighbours, and the ring is itself
   structure that has to be weighed.

   NO PUBLISHED SIZING METHOD FOR THE RING WAS FOUND (searched 2026-12-31:
   multicopter ring frame, Volocopter rim). The multicopter sizing literature
   models each arm as a cantilever tube (arXiv 2607.22768: "Arms are hollow
   circular CFRP cantilever tubes"), which is booms.js's model, and MDPI
   Aerospace 11:200 says only that a coplanar layout "has more booms for rotor
   support" and so more structural weight. So the ring is sized the way
   booms.js sizes an arm: from statics, with no correlation in it.

   THE MODEL: A PLANE GRID
   Every member is a straight thin-walled circular tube that carries the
   out-of-plane rotor load by bending and by torsion, rigidly joined at the
   hubs; each arm is built in at its root. That is the plane grid of the
   stiffness method (Logan, A First Course in the Finite Element Method,
   ch. 5, "Development of the plane grid equations"). The unknowns at each
   hub are its vertical deflection w and the two slopes dw/dx, dw/dy. For a
   member along the unit vector (c, s) the slope along it is c w_x + s w_y
   (bending, the Hermite beam) and the slope across it is -s w_x + c w_y
   (its twist; torque = GJ (eta_j - eta_i) / L).

   The roots are at the ring's centre, as booms.js measures the arm (its
   bending arm is the full ring radius), so the frame and the arm-only model
   are compared on the same arm.

   LOAD CASES, ULTIMATE
     A  hover at booms.js's own thrust-borne ultimate factor, every rotor at
        nz T / N. By symmetry the ring cannot take this load to the root, but
        it does restrain the hubs' rotation, which is what relieves the arms:
        an infinitely stiff ring would make every arm a clamped-guided beam,
        root moment T a / 2 instead of T a.
     B  ONE ROTOR INOPERATIVE, each in turn. The rest are re-trimmed by the
        smallest change that restores lift and both moments about the ring
        centre (sum T = W, sum T x = 0, sum T y = 0, T_k = 0; a least-squares
        trim, solved in closed form below), at 1.5 times the 1-g hover thrust:
        ultimate = 1.5 x limit (AC 21.17-4 PL.2230(b); SC-VTOL VTOL.2230(a)(2),
        as engine/loadcases.js quotes them). This is the case that loads the
        ring, because neighbouring hubs then carry different thrust. booms.js
        records the rotor-out surge as bounded for an arm alone; with a ring it
        is not, so it is solved.

   THE SHEAR STIFFNESS IS BOUNDED, NOT ASSUMED
   The share of load the ring takes depends on GJ / EI. The repo holds the
   tube's axial modulus (E = 135 GPa, engine/wingbox.js, the arm's) but no
   shear modulus for the tube laminate, and a value for G12 could not be
   confirmed from a primary source here. So the frame is solved twice: at
   GJ -> 0 (no torsional coupling) and at the isotropic bound G = E / 2(1+nu),
   which no laminate with this axial modulus can exceed. Every member is then
   sized for the worse of the two.

   SIZING
   The arms keep booms.js's cantilever walls (why: see ringFrame below). The
   ring members are one tube, its wall the worst of:
     (a) bending with torsion: (sigma/sigma_a)^2 + (tau/tau_a)^2 <= 1, with
         sigma = M / (pi r^2 t), tau = Q / (2 pi r^2 t); sigma_a booms.js's
         350 MPa, tau_a the UD shear allowable of wingbox.js, 90 MPa;
     (b) shell buckling in bending, booms.js's rule and knockdown;
     (c) minimum gauge, booms.js's 1 mm.
   The frame is indeterminate, so the ring's wall changes its stiffness and
   the stiffness changes its load: it is iterated to a fixed point. The ring
   tube's radius is a design choice, so it is taken as the lightest ring over
   radii from booms.js's minimum to the arm's own.

   LEFT OUT, and said here so no one assumes otherwise: transverse shear stress
   (small for members this slender); torsional buckling of the tube; the
   interleaved rings' height stagger (the grid is planar); joint and fitting
   mass beyond booms.js's attachment fraction on the arm roots; the frame's
   natural frequencies, which a real rim is very likely designed for and this
   tool cannot size; the rotor torque reaction (in-plane).
   ===================================================================== */

/* SPEED WITHOUT A CHANGED BIT (CHG-139, found by its own wing-borne-display
   gate): a multicopter heavy enough that its ring needs more than the minimum
   gauge (about 3,500 kg and up) spent 18-60 s in ringFrame per sizing, against
   milliseconds before the ring: 84 calls (one per sizing iteration) x 25 radii
   x ~33 fixed-point steps x 2 torsion bounds = 137,586 frame solves, three
   quarters of the time in array-of-array map/reduce and in rebuilding the
   arms' stiffness, which does not change, for every solve. The kernels below
   do the same arithmetic in the same order on typed arrays (every sum starts
   at 0 and adds its terms in the old order; a Float64Array holds a double
   exactly), build the arms once per torsion bound, and recover only the
   forces the sizing reads. The result is the same to the last bit (shown on
   the 646 ring frames fourteen sizings ask for, and on 400 random frames,
   against the code before); validation/ring-frame.mjs rebuilds the sized
   ring's worst moment, torque and wall through the exported solveFrameMany,
   and three of its mutants break this fast path alone. */

/* Gauss-Jordan with partial pivoting on augmented rows (typed arrays, n + m
   long), in place; false if singular. Rows are swapped by reference. */
function gaussJordan(rows, n, m) {
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(rows[r][c]) > Math.abs(rows[piv][c])) piv = r;
    if (!(Math.abs(rows[piv][c]) > 0)) return false;
    const tmp = rows[c]; rows[c] = rows[piv]; rows[piv] = tmp;
    const P = rows[c], d = P[c];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const R = rows[r], f = R[c] / d;
      if (f !== 0) for (let k = c; k < n + m; k++) R[k] -= f * P[k];
    }
  }
  return true;
}
/* Dense solve with partial pivoting, for one or several right-hand sides at
   once (the load cases share one stiffness); the systems here are 3N <= 60. */
function solveMany(A, B) {
  const n = A.length, m = B.length;
  const rows = A.map((r, i) => {
    const x = new Float64Array(n + m);
    for (let k = 0; k < n; k++) x[k] = r[k];
    for (let j = 0; j < m; j++) x[n + j] = B[j][i];
    return x;
  });
  if (!gaussJordan(rows, n, m)) return null;
  return B.map((_, j) => rows.map((r, i) => r[n + j] / r[i]));
}
const solveLinear = (A, b) => { const x = solveMany(A, [b]); return x ? x[0] : null; };

/* Member stiffness in node DOFs (w, w_x, w_y) at each end, 6 x 6, row-major:
   K = T' k T with T the rotation to the member's axis. */
function memberK(EI, GJ, L, c, s) {
  const k = new Float64Array(36), T = new Float64Array(36), KT = new Float64Array(36), K = new Float64Array(36);
  const b = EI / (L * L * L);
  const kb = [12, 6 * L, -12, 6 * L, 6 * L, 4 * L * L, -6 * L, 2 * L * L,
              -12, -6 * L, 12, -6 * L, 6 * L, 2 * L * L, -6 * L, 4 * L * L];
  const ib = [0, 1, 3, 4];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) k[6 * ib[i] + ib[j]] = b * kb[4 * i + j];
  const t = GJ / L;
  k[14] = t; k[35] = t; k[17] = -t; k[32] = -t;
  for (const o of [0, 3]) {
    T[7 * o] = 1;
    T[6 * (o + 1) + o + 1] = c; T[6 * (o + 1) + o + 2] = s;
    T[6 * (o + 2) + o + 1] = -s; T[6 * (o + 2) + o + 2] = c;
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    let a = 0;
    for (let m = 0; m < 6; m++) a += k[6 * i + m] * T[6 * m + j];
    KT[6 * i + j] = a;
  }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    let a = 0;
    for (let m = 0; m < 6; m++) a += T[6 * m + i] * KT[6 * m + j];
    K[6 * i + j] = a;
  }
  return { K, k, T };
}
/* The arms, root (clamped, node -1) to hub, and the ring, hub h to hub h+1. */
function armMembers(st, arm) {
  return st.map((p, h) => {
    const rx = p.rx ?? 0, ry = p.ry ?? 0;   // the arm's root: the centre, or its shoulder node (CHG-143)
    const L = Math.hypot(p.x - rx, p.y - ry), c = (p.x - rx) / L, s = (p.y - ry) / L;
    return { kind: "arm", i: -1, j: h, L, ...memberK(arm.EI, arm.GJ, L, c, s) };
  });
}
function ringMembers(st, ring) {
  const n = st.length, out = [];
  for (let h = 0; h < n; h++) {
    const j = (h + 1) % n, dx = st[j].x - st[h].x, dy = st[j].y - st[h].y, L = Math.hypot(dx, dy);
    out.push({ kind: "ring", i: h, j, L, ...memberK(ring.EI, ring.GJ, L, dx / L, dy / L) });
  }
  return out;
}
/* Add members into the flat N x N stiffness, member by member in order (so
   every entry sums the same terms in the same order as before). */
function addMembers(Kf, N, members) {
  for (const m of members) {
    for (let a = 0; a < 2; a++) {
      const ea = a ? m.j : m.i;
      if (ea < 0) continue;
      for (let b = 0; b < 2; b++) {
        const eb = b ? m.j : m.i;
        if (eb < 0) continue;
        for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++)
          Kf[(3 * ea + p) * N + 3 * eb + q] += m.K[6 * (3 * a + p) + 3 * b + q];
      }
    }
  }
}
/* Solve Kf u = f for every thrust set at once; U[j] is the j-th displacement
   vector, or null if singular. */
function solveSets(Kf, N, thrustSets) {
  const m = thrustSets.length, rows = new Array(N);
  for (let i = 0; i < N; i++) {
    const x = new Float64Array(N + m);
    for (let k = 0; k < N; k++) x[k] = Kf[i * N + k];
    if (i % 3 === 0) for (let j = 0; j < m; j++) x[N + j] = thrustSets[j][i / 3];
    rows[i] = x;
  }
  if (!gaussJordan(rows, N, m)) return null;
  const U = new Array(m);
  for (let j = 0; j < m; j++) {
    const u = new Float64Array(N);
    for (let i = 0; i < N; i++) u[i] = rows[i][N + j] / rows[i][i];
    U[j] = u;
  }
  return U;
}
/* A member's end forces in its own axes from the displacements: q = T ue,
   F = k q. F[0] shear, F[1] and F[4] the end moments, F[5] the torque. */
const UE = new Float64Array(6), QV = new Float64Array(6), FV = new Float64Array(6);
function memberForces(m, u) {
  for (let p = 0; p < 3; p++) { UE[p] = m.i < 0 ? 0 : u[3 * m.i + p]; UE[3 + p] = u[3 * m.j + p]; }
  for (let r = 0; r < 6; r++) { let a = 0; for (let i = 0; i < 6; i++) a += m.T[6 * r + i] * UE[i]; QV[r] = a; }
  for (let r = 0; r < 6; r++) { let a = 0; for (let i = 0; i < 6; i++) a += m.k[6 * r + i] * QV[i]; FV[r] = a; }
  return FV;
}

/** Hub positions of an N-station ring of radius a (the drawing's own azimuths). */
export function ringStations(n, a, turn = 0) {
  return Array.from({ length: n }, (_, k) => {
    const th = (2 * Math.PI * k) / n - Math.PI / 2 + turn;
    return { x: a * Math.cos(th), y: a * Math.sin(th) };
  });
}

/** One-rotor-out trim: the least-squares thrust change restoring lift and both
 *  moments about the centre with rotor k at zero. Returns the N thrusts. */
export function oeiTrim(st, k, W) {
  const n = st.length, Tbar = W / n;
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let h = 0; h < n; h++) {
    if (h === k) continue;
    const v = [1, st[h].x, st[h].y];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += v[i] * v[j];
  }
  const lam = solveLinear(M, [Tbar, Tbar * st[k].x, Tbar * st[k].y]);
  if (!lam) return null;
  return st.map((p, h) => (h === k ? 0 : Tbar + lam[0] + lam[1] * p.x + lam[2] * p.y));
}

/** Solve the grid for a set of hub thrusts. Members: arms root->hub (root
 *  clamped), ring hub k -> hub k+1. Returns per-member end moment and torque. */
export function solveFrame(st, thrusts, arm, ring) {
  const R = solveFrameMany(st, [thrusts], arm, ring);
  return R ? R[0] : null;
}

/** The same for several thrust patterns on one frame (one factorisation). */
export function solveFrameMany(st, thrustSets, arm, ring) {
  const n = st.length, N = 3 * n;
  const members = [...armMembers(st, arm), ...(ring && n >= 3 ? ringMembers(st, ring) : [])];
  const Kf = new Float64Array(N * N);
  addMembers(Kf, N, members);
  const U = solveSets(Kf, N, thrustSets);
  if (!U) return null;
  return U.map((uf) => {
    const u = Array.from(uf);
    const out = members.map((m) => {
      const F = memberForces(m, uf);
      return { kind: m.kind, i: m.i, j: m.j, L: m.L,
        M: Math.max(Math.abs(F[1]), Math.abs(F[4])), Q: Math.abs(F[5]), V: F[0] };
    });
    return { u, members: out, wHub: st.map((_, h) => u[3 * h]) };
  });
}

/* The wall a member needs for moment M and torque Q at tube radius r. */
function wallFor(M, Q, r, K, tauA) {
  const tS = Math.hypot(M / (Math.PI * r * r * K.sigmaAllowPa), Q / (2 * Math.PI * r * r * tauA));
  const classical = 1 / Math.sqrt(3 * (1 - K.poisson * K.poisson));
  const tB = Math.sqrt(Math.max(0, M / (Math.PI * r * K.bucklingKnockdown * classical * K.E_laminate)));
  const t = Math.max(tS, tB, K.minWallM);
  return { t, driver: t === K.minWallM ? "minimum gauge" : t === tB ? "shell buckling" : "bending with torsion" };
}
/** The ring tube's wall rule on its own, for the gate (validation/ring-frame.mjs). */
export const ringTubeWall = wallFor;

/**
 * Size the RING of an N-station multicopter frame, the arms as booms.js built
 * them. The arms keep their cantilever walls: measured on the default eight-
 * rotor layout, the lightest frame that lets a stiffer ring relieve the arms
 * is HEAVIER than this (the arm wall is buckling-sized, so it goes as the
 * square root of its moment, and 22 % less moment saves 12 % of the arm while
 * the ring that buys it weighs twice the saving). The solve is still run with
 * the ring in, to size the ring and to confirm the ring never asks an arm for
 * more than its cantilever moment (armRatio <= 1).
 * @param {object} o  n stations, a ring radius (m), Tsym ultimate thrust per
 *   rotor in hover (N), W1g 1-g hover thrust in total (N), rArm, tArm arm tube
 *   radius and effective wall (m), Marm the arm's cantilever moment (N m),
 *   K booms.js's constants, tauA shear allowable (Pa), turn.
 */
export function ringFrame(o) {
  const { n, a, Tsym, W1g, rArm, tArm, Marm, K, tauA } = o;
  if (!(n >= 3) || !(a > 0) || !(rArm > 0) || !(tArm > 0)) return null;
  const st = ringStations(n, a, o.turn ?? 0);
  /* Arms rooted off the centre (CHG-143): o.roots[h] is arm h's root node, clamped. */
  if (Array.isArray(o.roots) && o.roots.length === n) st.forEach((q, h) => { q.rx = o.roots[h].x; q.ry = o.roots[h].y; });
  const E = K.E_laminate, Ghi = E / (2 * (1 + K.poisson));
  const cases = [{ key: "A", label: "hover at the ultimate thrust-borne factor", T: st.map(() => Tsym) }];
  for (let k = 0; k < n; k++) {
    const T = oeiTrim(st, k, W1g);
    if (T) cases.push({ key: `B${k + 1}`, label: `rotor ${k + 1} inoperative, trimmed, x1.5`, T: T.map((v) => 1.5 * v) });
  }
  const chord = 2 * a * Math.sin(Math.PI / n);
  /* The arms do not change with the ring: their members and their share of
     the stiffness are built once per torsion bound (the fixed point below runs
     ~33 steps at each of 25 radii, two solves a step). */
  const N = 3 * n, thrustSets = cases.map((c) => c.T);
  const bounds = [Ghi * 1e-6, Ghi].map((G) => {
    const arm = { EI: E * Math.PI * rArm ** 3 * tArm, GJ: G * 2 * Math.PI * rArm ** 3 * tArm };
    const arms = armMembers(st, arm), Karm = new Float64Array(N * N);
    addMembers(Karm, N, arms);
    return { G, arms, Karm };
  });
  const sizeAt = (rRing) => {
    let tR = K.minWallM, gov = null, armMax = 0, it = 0, ringM = 0, ringQ = 0;
    for (; it < 60; it++) {
      let need = { t: 0 }; armMax = 0; ringM = 0; ringQ = 0;
      for (const { G, arms, Karm } of bounds) {
        const ring = { EI: E * Math.PI * rRing ** 3 * tR, GJ: G * 2 * Math.PI * rRing ** 3 * tR };
        const rings = ringMembers(st, ring), Kf = Karm.slice();
        addMembers(Kf, N, rings);
        const SS = solveSets(Kf, N, thrustSets);
        if (!SS) return null;
        for (let ci = 0; ci < cases.length; ci++) {
          const c = cases[ci], u = SS[ci];
          for (const m of arms) { const F = memberForces(m, u); armMax = Math.max(armMax, Math.max(Math.abs(F[1]), Math.abs(F[4]))); }
          for (const m of rings) {
            const F = memberForces(m, u), mM = Math.max(Math.abs(F[1]), Math.abs(F[4])), mQ = Math.abs(F[5]);
            ringM = Math.max(ringM, mM); ringQ = Math.max(ringQ, mQ);
            const w = wallFor(mM, mQ, rRing, K, tauA);
            if (w.t > need.t) need = { ...w, M: mM, Q: mQ, caseKey: c.key, caseLabel: c.label,
              torsionBound: G === Ghi ? "isotropic bound" : "no torsion" };
          }
        }
      }
      const d = Math.abs(need.t - tR) / tR;
      tR = need.t; gov = need;
      if (d < 1e-9) break;
    }
    return { rRing, tR, gov, armMax, ringM, ringQ, ringTube: K.rhoCFRP * 2 * Math.PI * rRing * tR * chord * n, iterations: it + 1 };
  };
  /* The lightest ring over the radii a designer could pick. If the thinnest
     tube already needs only the minimum gauge, it is the lightest outright:
     any larger tube weighs at least rho 2 pi r t_min L, which is more. */
  let best = null;
  const r0 = Math.min(K.minRadiusM, rArm), steps = 24;
  for (let i = 0; i <= steps; i++) {
    const s = sizeAt(r0 * Math.pow(rArm / r0, i / steps));
    if (s && (!best || s.ringTube < best.ringTube)) best = s;
    if (i === 0 && s && s.tR <= K.minWallM) break;
  }
  if (!best) return null;
  return {
    frame: "ring", nStations: n, stations: st, armM: a, chordM: chord, nCases: cases.length,
    radiusM: best.rRing, wallM: best.tR, driver: best.gov.driver, M: best.gov.M, Q: best.gov.Q,
    governingCase: best.gov.caseLabel, torsionBound: best.gov.torsionBound, iterations: best.iterations,
    mass: best.ringTube, armMomentMax: best.armMax, armRatio: Marm > 0 ? best.armMax / Marm : null,
    /* the ring's own worst moment and torque over every case and both torsion
       bounds, and the loads it was given: a minimum-gauge ring's wall says
       nothing about its load, so these are what a check can rebuild */
    ringMomentMax: best.ringM, ringTorqueMax: best.ringQ,
    loads: { Tsym, W1g, rArm, tArm, Marm, tauA, oeiFactor: 1.5 },
  };
}
