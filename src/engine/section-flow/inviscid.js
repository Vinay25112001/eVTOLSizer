// Inviscid solution: the streamfunction panel method, the wake path, the stagnation point, and the
// sensitivity of the edge velocity to the boundary layer's mass defect.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). Node order is mfoil's: lower trailing edge, leading edge, upper trailing edge. Indices
// are zero-based here (mfoil's are one-based).

import { Mat, luFactor, luSolve, linVortexStream, linVortexVelocity, constSourceStream, constSourceVelocity, linSourceStream, linSourceVelocity } from "./panels.js";
import { spaceGeom } from "./geometry.js";

const RAD = Math.PI / 180;
export const cosd = (a) => Math.cos(a * RAD);
export const sind = (a) => Math.sin(a * RAD);

// mfoil TE_info. t: bisector of the two surface tangents; hTE: gap; dtdx: thickness slope;
// tcp = |t x p|, tdp = t . p with p the unit vector along the trailing-edge panel (lower to upper).
export function teInfo(x, z) {
  const n = x.length;
  let t1x = x[0] - x[1], t1z = z[0] - z[1], l = Math.hypot(t1x, t1z); t1x /= l; t1z /= l;
  let t2x = x[n - 1] - x[n - 2], t2z = z[n - 1] - z[n - 2]; l = Math.hypot(t2x, t2z); t2x /= l; t2z /= l;
  let tx = 0.5 * (t1x + t2x), tz = 0.5 * (t1z + t2z); l = Math.hypot(tx, tz); tx /= l; tz /= l;
  const sx = x[n - 1] - x[0], sz = z[n - 1] - z[0], hTE = -sx * tz + sz * tx, dtdx = t1x * t2z - t2x * t1z;
  const sl = Math.hypot(sx, sz), px = sl > 0 ? sx / sl : 0, pz = sl > 0 ? sz / sl : 0;
  return { tx, tz, hTE, dtdx, tcp: Math.abs(tx * pz - tz * px), tdp: tx * px + tz * pz };
}

// mfoil build_gamma: the vortex strengths at the nodes for alpha = 0 and 90 deg, and for alpha.
export function buildGamma(M, alpha) {
  const N = M.foil.N, x = M.foil.x, z = M.foil.z, A = new Mat(N + 1, N + 1);
  const te = teInfo(x, z), nogap = Math.abs(te.hTE) < 1e-10 * M.geom.chord;
  const r0 = new Float64Array(N + 1), r90 = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N - 1; j++) {
      const [a, b] = linVortexStream(x[j], z[j], x[j + 1], z[j + 1], x[i], z[i]);
      A.add(i, j, a); A.add(i, j + 1, b);
    }
    A.set(i, N, -1);
    r0[i] = -z[i]; r90[i] = x[i];
    if (!nogap) {
      const a = constSourceStream(x[N - 1], z[N - 1], x[0], z[0], x[i], z[i]);
      A.add(i, 0, -a * (0.5 * te.tcp)); A.add(i, N - 1, a * (0.5 * te.tcp));
      const [va, vb] = linVortexStream(x[N - 1], z[N - 1], x[0], z[0], x[i], z[i]);
      A.add(i, 0, -(va + vb) * (-0.5 * te.tdp)); A.add(i, N - 1, (va + vb) * (-0.5 * te.tdp));
    }
  }
  if (nogap) {
    for (let j = 0; j <= N; j++) A.set(N - 1, j, 0);
    A.set(N - 1, 0, 1); A.set(N - 1, 1, -2); A.set(N - 1, 2, 1); A.set(N - 1, N - 3, -1); A.set(N - 1, N - 2, 2); A.set(N - 1, N - 1, -1);
    r0[N - 1] = 0; r90[N - 1] = 0;
  }
  A.set(N, 0, 1); A.set(N, N - 1, 1);
  const piv = luFactor(A);
  luSolve(A, piv, r0); luSolve(A, piv, r90);
  M.isol.AIC = A; M.isol.AICpiv = piv;
  M.isol.gamref = [r0.slice(0, N), r90.slice(0, N)];
  setGamma(M, alpha);
}

// gam = gamref . (cos alpha, sin alpha)
export function setGamma(M, alpha) {
  const N = M.foil.N, c = cosd(alpha), s = sind(alpha), g = new Float64Array(N), [g0, g90] = M.isol.gamref;
  for (let i = 0; i < N; i++) g[i] = g0[i] * c + g90[i] * s;
  M.isol.gam = g;
}

// mfoil inviscid_velocity: velocity at (px, pz) from the vortex strengths G on the airfoil's panels and
// the freestream. With `lin`, also fills VGx, VGz (length N) with d(velocity)/dG.
export function inviscidVelocity(x, z, G, Vinf, alpha, px, pz, VGx, VGz) {
  const N = x.length, lin = !!VGx;
  let vx = 0, vz = 0;
  if (lin) { VGx.fill(0); VGz.fill(0); }
  const te = teInfo(x, z);
  for (let j = 0; j < N - 1; j++) {
    const c = linVortexVelocity(x[j], z[j], x[j + 1], z[j + 1], px, pz, false);
    vx += c[0] * G[j] + c[2] * G[j + 1]; vz += c[1] * G[j] + c[3] * G[j + 1];
    if (lin) { VGx[j] += c[0]; VGz[j] += c[1]; VGx[j + 1] += c[2]; VGz[j + 1] += c[3]; }
  }
  const a = constSourceVelocity(x[N - 1], z[N - 1], x[0], z[0], px, pz);
  let f1 = -0.5 * te.tcp, f2 = 0.5 * te.tcp;
  vx += a[0] * (f1 * G[0] + f2 * G[N - 1]); vz += a[1] * (f1 * G[0] + f2 * G[N - 1]);
  if (lin) { VGx[0] += a[0] * f1; VGz[0] += a[1] * f1; VGx[N - 1] += a[0] * f2; VGz[N - 1] += a[1] * f2; }
  const c = linVortexVelocity(x[N - 1], z[N - 1], x[0], z[0], px, pz, false), sx = c[0] + c[2], sz = c[1] + c[3];
  f1 = 0.5 * te.tdp; f2 = -0.5 * te.tdp;
  vx += sx * (f1 * G[0] + f2 * G[N - 1]); vz += sz * (f1 * G[0] + f2 * G[N - 1]);
  if (lin) { VGx[0] += sx * f1; VGz[0] += sz * f1; VGx[N - 1] += sx * f2; VGz[N - 1] += sz * f2; }
  return [vx + Vinf * cosd(alpha), vz + Vinf * sind(alpha)];
}

// mfoil build_wake: the wake path, marched from the trailing edge along the inviscid velocity
// (predictor-corrector), and the inviscid edge velocity along it for alpha, 0 and 90 deg.
export function buildWake(M) {
  const N = M.foil.N, x = M.foil.x, z = M.foil.z, Vinf = M.oper.Vinf, S = M.foil.s, alpha = M.oper.alpha;
  const Nw = Math.ceil(N / 10 + 10 * M.geom.wakelen);
  const ds1 = 0.5 * (S[1] - S[0] + S[N - 1] - S[N - 2]);
  const sv = spaceGeom(ds1, M.geom.wakelen * M.geom.chord, Nw);
  const xw = new Float64Array(Nw), zw = new Float64Array(Nw), tx = new Float64Array(Nw), tz = new Float64Array(Nw), sw = new Float64Array(Nw);
  const nx = x[N - 1] - x[0], nz = z[N - 1] - z[0], ttx = nz, ttz = -nx;
  // mfoil asserts on the direction alone. A closed edge has no direction to give, and says so here.
  if (Math.abs(teInfo(x, z).hTE) < 1e-10 * M.geom.chord) throw new Error("The trailing edge is closed: the viscous solution needs a gap there (createFoil's minGap opens one)");
  if (!(ttx > 0)) throw new Error("Wrong wake direction: the airfoil points are not in the expected order");
  xw[0] = 0.5 * (x[0] + x[N - 1]) + 1e-5 * ttx * M.geom.chord; zw[0] = 0.5 * (z[0] + z[N - 1]) + 1e-5 * ttz * M.geom.chord;
  for (let i = 0; i < Nw; i++) sw[i] = S[N - 1] + sv[i];
  const G = M.isol.gam;
  for (let i = 0; i < Nw - 1; i++) {
    let v = inviscidVelocity(x, z, G, Vinf, alpha, xw[i], zw[i]), l = Math.hypot(v[0], v[1]);
    const v1x = v[0] / l, v1z = v[1] / l, h = sv[i + 1] - sv[i];
    tx[i] = v1x; tz[i] = v1z;
    xw[i + 1] = xw[i] + h * v1x; zw[i + 1] = zw[i] + h * v1z;
    v = inviscidVelocity(x, z, G, Vinf, alpha, xw[i + 1], zw[i + 1]); l = Math.hypot(v[0], v[1]);
    const v2x = v[0] / l, v2z = v[1] / l;
    tx[i + 1] = v2x; tz[i + 1] = v2z;
    xw[i + 1] = xw[i] + h * 0.5 * (v1x + v2x); zw[i + 1] = zw[i] + h * 0.5 * (v1z + v2z);
  }
  const uewi = new Float64Array(Nw), u0 = new Float64Array(Nw), u90 = new Float64Array(Nw), [g0, g90] = M.isol.gamref;
  for (let i = 0; i < Nw; i++) {
    let v = inviscidVelocity(x, z, G, Vinf, alpha, xw[i], zw[i]); uewi[i] = v[0] * tx[i] + v[1] * tz[i];
    v = inviscidVelocity(x, z, g0, Vinf, 0, xw[i], zw[i]); u0[i] = v[0] * tx[i] + v[1] * tz[i];
    v = inviscidVelocity(x, z, g90, Vinf, 90, xw[i], zw[i]); u90[i] = v[0] * tx[i] + v[1] * tz[i];
  }
  M.wake = { N: Nw, x: xw, z: zw, s: sw, tx, tz };
  M.isol.uewi = uewi; M.isol.uewiref = [u0, u90];
}

// mfoil stagpoint_find: the stagnation point from the sign change of gamma.
export function stagpointFind(M) {
  const N = M.foil.N, g = M.isol.gam, s = M.foil.s;
  let j = -1;
  for (let i = 0; i < N; i++) if (g[i] > 0) { j = i; break; }
  if (j < 1) throw new Error("No stagnation point found");
  const I = [j - 1, j], G0 = g[I[0]], G1 = g[I[1]], den = G1 - G0, w1 = G1 / den, w2 = -G0 / den;
  M.isol.Istag = I;
  M.isol.sstag = w1 * s[I[0]] + w2 * s[I[1]];
  M.isol.xstag = [w1 * M.foil.x[I[0]] + w2 * M.foil.x[I[1]], w1 * M.foil.z[I[0]] + w2 * M.foil.z[I[1]]];
  const st = G1 * (s[I[0]] - s[I[1]]) / (den * den);
  M.isol.sstag_g = [st, -st];
  const sgn = new Float64Array(N).fill(-1);
  for (let i = 0; i < N; i++) if (g[i] > 0) sgn[i] = 1;
  M.isol.sgnue = sgn;
  setXi(M);
}

// xi: distance from the stagnation point along each surface, and on into the wake.
export function setXi(M) {
  const N = M.foil.N, Nw = M.wake.N, xi = new Float64Array(N + Nw), ss = M.isol.sstag;
  for (let i = 0; i < N; i++) xi[i] = Math.abs(M.foil.s[i] - ss);
  for (let i = 0; i < Nw; i++) xi[N + i] = M.wake.s[i] - ss;
  M.isol.xi = xi;
}

// mfoil get_ueinv: inviscid tangential velocity at every node (airfoil, then wake if viscous).
export function getUeinv(M) {
  const N = M.foil.N, c = cosd(M.oper.alpha), s = sind(M.oper.alpha), [g0, g90] = M.isol.gamref, sg = M.isol.sgnue;
  const wake = M.oper.viscous && M.wake.N > 0, Nw = wake ? M.wake.N : 0, ue = new Float64Array(N + Nw);
  for (let i = 0; i < N; i++) ue[i] = sg[i] * (g0[i] * c + g90[i] * s);
  if (wake) {
    const [u0, u90] = M.isol.uewiref;
    for (let i = 0; i < Nw; i++) ue[N + i] = u0[i] * c + u90[i] * s;
    ue[N] = ue[N - 1];
  }
  return ue;
}

// mfoil get_ueinvref: the 0 and 90 deg inviscid tangential velocities at every node.
export function getUeinvref(M) {
  const N = M.foil.N, [g0, g90] = M.isol.gamref, sg = M.isol.sgnue;
  const wake = M.oper.viscous && M.wake.N > 0, Nw = wake ? M.wake.N : 0, a = new Float64Array(N + Nw), b = new Float64Array(N + Nw);
  for (let i = 0; i < N; i++) { a[i] = sg[i] * g0[i]; b[i] = sg[i] * g90[i]; }
  if (wake) {
    const [u0, u90] = M.isol.uewiref;
    for (let i = 0; i < Nw; i++) { a[N + i] = u0[i]; b[N + i] = u90[i]; }
    a[N] = a[N - 1]; b[N] = b[N - 1];
  }
  return [a, b];
}

// mfoil calc_ue_m: ue_sigma = d(unsigned edge velocity)/d(panel source), [(N+Nw) x (N+Nw-2)].
// Airfoil panels carry constant sources; wake panels two-piece linear ones.
export function calcUeM(M) {
  const N = M.foil.N, Nw = M.wake.N, x = M.foil.x, z = M.foil.z, xw = M.wake.x, zw = M.wake.z, np = N + Nw - 2;
  if (!(Nw > 0)) throw new Error("No wake");
  const Cgam = new Mat(Nw, N), VGx = new Float64Array(N), VGz = new Float64Array(N);
  for (let i = 0; i < Nw; i++) {
    inviscidVelocity(x, z, M.isol.gam, 0, 0, xw[i], zw[i], VGx, VGz);
    for (let j = 0; j < N; j++) Cgam.set(i, j, VGx[j] * M.wake.tx[i] + VGz[j] * M.wake.tz[i]);
  }
  // B = d(streamfunction at airfoil nodes)/d(source), [(N+1) x np]
  const B = new Mat(N + 1, np);
  for (let i = 0; i < N; i++) {
    const px = x[i], pz = z[i];
    for (let j = 0; j < N - 1; j++) B.set(i, j, constSourceStream(x[j], z[j], x[j + 1], z[j + 1], px, pz));
    for (let j = 0; j < Nw - 1; j++) {
      const x1 = xw[j], z1 = zw[j], xm = 0.5 * (xw[j] + xw[j + 1]), zm = 0.5 * (zw[j] + zw[j + 1]);
      let x3 = xw[j + 1], z3 = zw[j + 1];
      if (j === Nw - 2) { x3 = 2 * x3 - xm; z3 = 2 * z3 - zm; }
      let [a, b] = linSourceStream(x1, z1, xm, zm, px, pz);
      if (j > 0) { B.add(i, N - 1 + j, 0.5 * a + b); B.add(i, N - 1 + j - 1, 0.5 * a); }
      else B.add(i, N - 1 + j, b);
      [a, b] = linSourceStream(xm, zm, x3, z3, px, pz);
      B.add(i, N - 1 + j, a + 0.5 * b);
      if (j < Nw - 2) B.add(i, N - 1 + j + 1, 0.5 * b); else B.add(i, N - 1 + j, 0.5 * b);
    }
  }
  // Bp = -AIC \ B, d(airfoil gamma)/d(source), [N x np]
  const Bp = new Mat(N, np), col = new Float64Array(N + 1);
  for (let j = 0; j < np; j++) {
    for (let i = 0; i <= N; i++) col[i] = B.get(i, j);
    luSolve(M.isol.AIC, M.isol.AICpiv, col);
    for (let i = 0; i < N; i++) Bp.set(i, j, -col[i]);
  }
  // Csig = d(wake edge velocity)/d(source), [Nw x np]
  const Csig = new Mat(Nw, np);
  for (let i = 0; i < Nw; i++) {
    const px = xw[i], pz = zw[i], tx = M.wake.tx[i], tz = M.wake.tz[i];
    const j0 = i === 0 ? 1 : 0, j1 = i === 0 ? N - 3 : N - 2;
    for (let j = j0; j <= j1; j++) { const a = constSourceVelocity(x[j], z[j], x[j + 1], z[j + 1], px, pz); Csig.set(i, j, a[0] * tx + a[1] * tz); }
    for (let j = 0; j < Nw; j++) {
      const jl = Math.max(j - 1, 0), jr = Math.min(j + 1, Nw - 1), x2 = xw[j], z2 = zw[j];
      const x1 = 0.5 * (xw[jl] + x2), z1 = 0.5 * (zw[jl] + z2);
      let x3 = 0.5 * (x2 + xw[jr]), z3 = 0.5 * (z2 + zw[jr]);
      if (j === Nw - 1) { x3 = 2 * x2 - x1; z3 = 2 * z2 - z1; }
      const d1 = Math.hypot(x2 - x1, z2 - z1), d2 = Math.hypot(x3 - x2, z3 - z2);
      if (i === j) {
        if (j === 0) {
          const dl = Math.hypot(x[1] - x[0], z[1] - z[0]), du = Math.hypot(x[N - 1] - x[N - 2], z[N - 1] - z[N - 2]);
          Csig.add(i, 0, (0.5 / Math.PI) * (Math.log(dl / d2) + 1));
          Csig.add(i, N - 2, (0.5 / Math.PI) * (Math.log(du / d2) + 1));
          Csig.add(i, N - 1, -0.5 / Math.PI);
        } else if (j < Nw - 1) {
          const aa = (0.25 / Math.PI) * Math.log(d1 / d2);
          Csig.add(i, N - 1 + j - 1, aa + 0.5 / Math.PI);
          Csig.add(i, N - 1 + j, aa - 0.5 / Math.PI);
        }
      } else if (j === 0) {
        const c = linSourceVelocity(x2, z2, x3, z3, px, pz), a = c[0] * tx + c[1] * tz, b = c[2] * tx + c[3] * tz;
        Csig.add(i, N - 1, b); Csig.add(i, 0, a); Csig.add(i, N - 2, a);
      } else if (j === Nw - 1) {
        const a = constSourceVelocity(x1, z1, x3, z3, px, pz);
        Csig.add(i, np - 1, a[0] * tx + a[1] * tz);
      } else {
        const c1 = linSourceVelocity(x1, z1, x2, z2, px, pz), c2 = linSourceVelocity(x2, z2, x3, z3, px, pz);
        const a1 = c1[0] * tx + c1[1] * tz, b1 = c1[2] * tx + c1[3] * tz, a2 = c2[0] * tx + c2[1] * tz, b2 = c2[2] * tx + c2[3] * tz;
        Csig.add(i, N - 1 + j - 1, a1 + 0.5 * b1);
        Csig.add(i, N - 1 + j, 0.5 * a2 + b2);
      }
    }
  }
  // ue_sigma = [Bp; Cgam Bp + Csig], the first wake row set to the upper trailing-edge row
  const ues = new Mat(N + Nw, np);
  ues.a.set(Bp.a, 0);
  for (let i = 1; i < Nw; i++) {
    const row = (N + i) * np;
    for (let j = 0; j < np; j++) ues.a[row + j] = Csig.a[i * np + j];
    for (let k = 0; k < N; k++) {
      const c = Cgam.a[i * N + k];
      if (c === 0) continue;
      const rk = k * np;
      for (let j = 0; j < np; j++) ues.a[row + j] += c * Bp.a[rk + j];
    }
  }
  for (let j = 0; j < np; j++) ues.a[N * np + j] = Bp.a[(N - 1) * np + j];
  M.vsol.ue_sigma = ues;
  rebuildUeM(M);
}

// mfoil rebuild_ue_m: ue_m = diag(sign) ue_sigma sigma_m, [(N+Nw) x (N+Nw)]; sigma_m = d(source)/d(mass)
// has two entries a row (kept as index and value pairs).
export function rebuildUeM(M) {
  const N = M.foil.N, Nw = M.wake.N, np = N + Nw - 2, nn = N + Nw, sg = M.isol.sgnue, ues = M.vsol.ue_sigma;
  const col = new Int32Array(2 * np), val = new Float64Array(2 * np);
  for (let i = 0; i < N - 1; i++) {
    const ds = M.foil.s[i + 1] - M.foil.s[i];
    col[2 * i] = i; val[2 * i] = -sg[i] / ds; col[2 * i + 1] = i + 1; val[2 * i + 1] = sg[i + 1] / ds;
  }
  for (let i = 0; i < Nw - 1; i++) {
    const ds = M.wake.s[i + 1] - M.wake.s[i], p = N - 1 + i;
    col[2 * p] = N + i; val[2 * p] = -1 / ds; col[2 * p + 1] = N + i + 1; val[2 * p + 1] = 1 / ds;
  }
  M.vsol.sigma_m = { col, val, rows: np, cols: nn };
  const uem = new Mat(nn, nn);
  for (let r = 0; r < nn; r++) {
    const sr = r < N ? sg[r] : 1, ro = r * np, uo = r * nn;
    for (let p = 0; p < np; p++) {
      const u = sr * ues.a[ro + p];
      uem.a[uo + col[2 * p]] += u * val[2 * p];
      uem.a[uo + col[2 * p + 1]] += u * val[2 * p + 1];
    }
  }
  M.vsol.ue_m = uem;
}
