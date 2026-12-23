// The coupled viscous-inviscid solver: boundary-layer initialisation, transition, the global Newton
// system, the state update and the force coefficients.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). Surfaces are numbered 0 = lower, 1 = upper, 2 = wake (mfoil: 1, 2, 3); node and station
// indices are zero-based. The global state is U[4 j + k], k = theta, delta*, sa, ue at node j.
//
// WHERE THE PORT DEPARTS FROM mfoil. Each is commented again where it happens, and
// validation/section-flow.mjs checks that the paper's printed results are still reproduced.
//   1. closures.js, getDamp: one term of a derivative (the Jacobian only; the residual is mfoil's).
//   2. solveOrdered: the Newton system is reordered before it is factored. Same solution, less work.
//   3. residuals.js, residualTransition: the transition location is the first crossing of the
//      transition equation inside the interval, where mfoil takes whichever root Newton's method
//      reaches from the mid-point.
//   4. solveCoupled: convergence also requires the edge-velocity equation, which mfoil does not test.
//   5. continueViscous and maxEdgeMach are additions; mfoil has neither.
//   6. geometry.js, splineCurvature: when mfoil's placement of the panel nodes leaves them out of order
//      along the curve, they are placed again with a monotone inverse. An outline whose nodes come out
//      in order keeps mfoil's placement to the last bit.
//   7. createFoil's `minGap` and geometry.js, openTrailingEdge: an outline whose trailing edge is thinner
//      than the gap asked for (by TE_info's own measure) is opened to it by a thin wedge before anything
//      is solved, and one whose surfaces still cross after that is refused. mfoil has no viscous
//      solution for a closed edge. The flow equations are mfoil's, on the opened outline. Left at 0, as
//      createFoil has it, nothing is opened; polar.js asks for MIN_TE_GAP.
//   8. createFoil's `leaveBase` and geometry.js, leaveOutBase: points a coordinate file gives on the base of
//      a blunt trailing edge, past the corner where a surface ends, are left out before the edge is
//      measured, so that the outline starts and ends at the edge's two corners as mfoil's set_coords asks;
//      mfoil takes the base as the one panel between them. Left false, as createFoil has it, nothing is
//      left out; polar.js asks for it.

import { Mat, luFactor, luFactorPreferMarked, luSolve } from "./panels.js";
import { nacaPoints, orientCoords, leaveOutBase, openTrailingEdge, crossingText, splineCurvature } from "./geometry.js";
import { buildGamma, setGamma, buildWake, stagpointFind, setXi, getUeinv, getUeinvref, calcUeM, rebuildUeM, teInfo, cosd, sind } from "./inviscid.js";
import { defaultParam, getCp, getUk, getHk, getCf, getRho, getCttr, getDamp, getMach2, upwind } from "./closures.js";
import { residualStation, residualTransition, stagnationState, thwaitesInit, wakeSys } from "./residuals.js";

const norm = (v) => { let s = 0; for (const x of v) s += x * x; return Math.sqrt(s); };
const stateAt = (M, j) => { const U = M.glob.U, k = 4 * j; return [U[k], U[k + 1], U[k + 2], U[k + 3]]; };
const setState = (M, j, u) => { const U = M.glob.U, k = 4 * j; U[k] = u[0]; U[k + 1] = u[1]; U[k + 2] = u[2]; U[k + 3] = u[3]; };

// Gaussian elimination with partial pivoting for the 3 x 3 and 4 x 4 station systems.
function solveSmall(Ain, bin) {
  const n = bin.length, A = Ain.map((r) => [...r]), b = [...bin];
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
    if (!(Math.abs(A[p][k]) > 0)) throw new Error("singular station system");
    if (p !== k) { [A[k], A[p]] = [A[p], A[k]]; [b[k], b[p]] = [b[p], b[k]]; }
    for (let i = k + 1; i < n; i++) { const f = A[i][k] / A[k][k]; for (let j = k; j < n; j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; }
  }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * b[j]; b[i] = s / A[i][i]; }
  return b;
}

// One Newton step of the start-up march (initBoundaryLayer). mfoil.py takes it with numpy's linalg.solve, which
// hands back non-numbers for a system that holds one (checked on numpy 2.5.2 for CHG-092); mfoil.m takes it with
// the backslash. Neither stops there: the loop goes on, and a station that has not converged is switched to
// inverse mode after iNswitch steps and extrapolated from the station before after nNewton. solveSmall stops at
// such a system, which until CHG-092 ended the whole solution at one station. A system that is singular in
// finite numbers still stops, as numpy's does.
export const marchStep = (A, b) => (A.every((r) => r.every(Number.isFinite)) ? solveSmall(A, b) : b.map(() => NaN));

function clearSolution(M) {
  M.isol = {};
  M.vsol = { Is: [], Xt: [[0, 0], [0, 0]], xt: 0, turb: null };
  M.glob = { Nsys: 0, U: null, conv: true, dalpha: 0 };
  M.post = {};
  M.wake = { N: 0 };
}

// An airfoil ready to solve: { naca: "2412" } or { x, z } coordinates (trailing edge to trailing edge,
// either way round), with npanel panels (mfoil's default is 199). `minGap` (chords): a trailing edge
// thinner than it is opened to it first; M.geom.edge says what was found and what was done. `leaveBase`:
// points on the base of a blunt trailing edge are left out first (geometry.js, leaveOutBase), and
// M.geom.edge.base names them; without any, M.geom.edge has no `base`.
export function createFoil({ naca, x, z, npanel = 199, name, minGap = 0, leaveBase = false } = {}) {
  const M = {
    geom: { chord: 1, wakelen: 1.0, name: "noname", xref: [0.25, 0], x: null, z: null },
    foil: null, wake: { N: 0 },
    oper: { Vinf: 1, alpha: 0, rho: 1, cltgt: 0, givencl: false, initbl: true, viscous: false, redowake: false, Re: 1e5, Ma: 0, forcet: [false, false, false], xft: [1, 1, 1], xift: [0, 0, 0] },
    param: defaultParam(),
  };
  const given = !!(x && z), g = given ? orientCoords(x, z) : nacaPoints(naca ?? "0012");
  const b = leaveBase ? leaveOutBase(g.x, g.z) : { x: g.x, z: g.z, base: null }, o = openTrailingEdge(b.x, b.z, minGap);
  if (o.crossing) throw new Error(crossingText(o.crossing));
  M.geom.x = o.x; M.geom.z = o.z; M.geom.chord = b.base ? b.base.chord : g.chord;
  M.geom.edge = { was: o.was, opened: o.opened, gap: o.opened ? minGap : o.was, ...(b.base ? { base: b.base } : {}) };
  if (!given) M.geom.name = g.name; else if (name) M.geom.name = name;
  clearSolution(M);
  M.foil = splineCurvature(M.geom.x, M.geom.z, npanel + 1, 2, 0.1);
  return M;
}

// mfoil init_thermo
export function initThermo(M) {
  const p = M.param, g = p.gam, gmi = g - 1, rhoinf = M.oper.rho, Vinf = M.oper.Vinf, Minf = M.oper.Ma;
  p.Vinf = Vinf; p.muinf = rhoinf * Vinf * M.geom.chord / M.oper.Re; p.Minf = Minf;
  let finf = 1;
  if (Minf > 0) {
    p.KTb = Math.sqrt(1 - Minf * Minf); p.KTl = Minf * Minf / (1 + p.KTb) ** 2;
    p.H0 = (1 + 0.5 * gmi * Minf * Minf) * Vinf * Vinf / (gmi * Minf * Minf);
    const Tr = 1 - 0.5 * Vinf * Vinf / p.H0;
    finf = Tr ** 1.5 * (1 + p.Tsrat) / (Tr + p.Tsrat);
    p.cps = 2 / (g * Minf * Minf) * (((1 + 0.5 * gmi * Minf * Minf) / (1 + 0.5 * gmi)) ** (g / gmi) - 1);
  } else { p.KTb = 1; p.KTl = 0; p.H0 = 0; p.cps = 0; }
  p.mu0 = p.muinf / finf;
  p.rho0 = rhoinf * (1 + 0.5 * gmi * Minf * Minf) ** (1 / gmi);
}

// mfoil build_param, station_param
const buildParam = (M, is) => ({ ...M.param, wake: is === 2, turb: is === 2, simi: false });
function stationParam(M, p, j) { p.turb = !!M.vsol.turb[j]; p.simi = j === M.isol.Istag[0] || j === M.isol.Istag[1]; return p; }

// mfoil identify_surfaces
function identifySurfaces(M) {
  const N = M.foil.N, Nw = M.wake.N, [i0, i1] = M.isol.Istag, lo = [], up = [], wk = [];
  for (let j = i0; j >= 0; j--) lo.push(j);
  for (let j = i1; j < N; j++) up.push(j);
  for (let j = N; j < N + Nw; j++) wk.push(j);
  M.vsol.Is = [lo, up, wk];
}

// mfoil set_wake_gap: the dead-air height behind a blunt trailing edge (Drela 1989, AIAA 89-2166-CP).
function setWakeGap(M) {
  const N = M.foil.N, Nw = M.wake.N, te = teInfo(M.foil.x, M.foil.z), flen = 2.5;
  const dtdx = Math.min(Math.max(te.dtdx, -3 / flen), 3 / flen), Lw = flen * te.hTE, wgap = new Float64Array(Nw);
  for (let i = 0; i < Nw; i++) {
    const xib = (M.isol.xi[N + i] - M.isol.xi[N - 1]) / Lw;
    if (xib <= 1) wgap[i] = te.hTE * (1 + (2 + flen * dtdx) * xib) * (1 - xib) ** 2;
  }
  M.vsol.wgap = wgap;
}

// mfoil calc_force: cl, cm and the pressure drag by integrating cp; cd from Squire-Young at the end of
// the wake; the skin-friction drag by integrating cf.
export function calcForce(M) {
  const chord = M.geom.chord, xref = M.geom.xref, Vinf = M.param.Vinf, rho = M.oper.rho, alpha = M.oper.alpha, qinf = 0.5 * rho * Vinf * Vinf;
  const N = M.foil.N, X = M.foil.x, Zc = M.foil.z, ca = cosd(alpha), sa = sind(alpha), ueinv = getUeinv(M);
  const n = M.oper.viscous ? M.glob.Nsys : N, cp = new Float64Array(n), cpue = new Float64Array(n), cpi = new Float64Array(ueinv.length);
  for (let i = 0; i < n; i++) { const [c, cu] = getCp(M.oper.viscous ? M.glob.U[4 * i + 3] : ueinv[i], M.param); cp[i] = c; cpue[i] = cu; }
  for (let i = 0; i < ueinv.length; i++) cpi[i] = getCp(ueinv[i], M.param)[0];
  let cl = 0, cla = 0, cm = 0, cdpi = 0;
  const clue = new Float64Array(N);
  for (let i0 = 1; i0 <= N; i0++) {
    const i = i0 === N ? 0 : i0, ip = i0 === N ? N - 1 : i0 - 1;
    const dxx = X[i] - X[ip], dzz = Zc[i] - Zc[ip], d1x = X[ip] - xref[0], d1z = Zc[ip] - xref[1], d2x = X[i] - xref[0], d2z = Zc[i] - xref[1];
    const dx1nds = dxx * d1x + dzz * d1z, dx2nds = dxx * d2x + dzz * d2z;
    const dx = -dxx * ca - dzz * sa, dz = dzz * ca - dxx * sa, cp1 = cp[ip], cp2 = cp[i], cpbar = 0.5 * (cp1 + cp2);
    cl += dx * cpbar;
    clue[ip] += dx * 0.5 * cpue[ip]; clue[i] += dx * 0.5 * cpue[i];
    cla += cpbar * (sa * dxx - ca * dzz) * Math.PI / 180;
    cm += cp1 * dx1nds / 3 + cp1 * dx2nds / 6 + cp2 * dx1nds / 6 + cp2 * dx2nds / 3;
    cdpi += dz * cpbar;
  }
  cl /= chord; cm /= chord * chord; cdpi /= chord;
  let cd = 0, cdf = 0;
  if (M.oper.viscous) {
    const Is = M.vsol.Is, U = stateAt(M, Is[2][Is[2].length - 1]), H = U[1] / U[0], ue = getUk(U[3], M.param)[0];
    cd = 2.0 * (U[0] / chord) * (ue / Vinf) ** ((5 + H) / 2);
    let Df = 0;
    for (let is = 0; is < 2; is++) {
      const p = buildParam(M, is);
      let cf1 = 0, ue1 = 0, rho1 = rho, x1 = M.isol.xstag[0], z1 = M.isol.xstag[1];
      for (const j of Is[is]) {
        stationParam(M, p, j);
        const Uj = stateAt(M, j), cf2 = getCf(Uj, p)[0], ue2 = getUk(Uj[3], p)[0], rho2 = getRho(Uj, p)[0];
        const dx = (X[j] - x1) * ca + (Zc[j] - z1) * sa;
        Df += 0.25 * (rho1 * cf1 * ue1 * ue1 + rho2 * cf2 * ue2 * ue2) * dx;
        cf1 = cf2; ue1 = ue2; x1 = X[j]; z1 = Zc[j]; rho1 = rho2;
      }
    }
    cdf = Df / (qinf * chord);
  }
  Object.assign(M.post, { cp, cpi, cl, cl_ue: clue, cl_alpha: cla, cm, cdpi, cd, cdf, cdp: cd - cdf });
}

// mfoil solve_inviscid and cltrim_inviscid
export function solveInviscid(M) {
  if (!(M.foil && M.foil.N > 0)) throw new Error("No panels");
  M.oper.viscous = false;
  initThermo(M);
  M.isol.sgnue = new Float64Array(M.foil.N).fill(1);
  buildGamma(M, M.oper.alpha);
  if (M.oper.givencl) {
    for (let i = 0; i < 15; i++) {
      const alpha = M.oper.alpha;
      setGamma(M, alpha);
      calcForce(M);
      const R = M.post.cl - M.oper.cltgt;
      if (Math.abs(R) < 1e-10) break;
      const s = -sind(alpha) * Math.PI / 180, c = cosd(alpha) * Math.PI / 180, [g0, g90] = M.isol.gamref;
      let cla = M.post.cl_alpha;
      for (let k = 0; k < M.foil.N; k++) cla += M.post.cl_ue[k] * (g0[k] * s + g90[k] * c);
      M.oper.alpha = alpha + Math.min(Math.max(-R / cla, -2), 2);
    }
    setGamma(M, M.oper.alpha);
  }
  calcForce(M);
  M.glob.conv = true;
}

// mfoil stagpoint_move: the stagnation point from the viscous edge velocity; a new stagnation panel
// re-identifies the surfaces and rebuilds ue_m.
function stagpointMove(M) {
  const N = M.foil.N, Nsys = M.glob.Nsys, U = M.glob.U, s = M.foil.s;
  let I = [...M.isol.Istag], newpanel = true;
  const ue = new Float64Array(Nsys);
  for (let j = 0; j < Nsys; j++) ue[j] = U[4 * j + 3];
  if (ue[I[1]] < 0) {
    let I2 = -1;
    for (let j = I[1]; j < Nsys; j++) if (ue[j] > 0) { I2 = j; break; }
    if (I2 < 0) throw new Error("stagnation point: no positive velocity above");
    for (let j = I[1]; j < I2; j++) ue[j] = -ue[j];
    I = [I2 - 1, I2];
  } else if (ue[I[0]] < 0) {
    let I1 = -1;
    for (let j = I[0]; j >= 0; j--) if (ue[j] > 0) { I1 = j; break; }
    if (I1 < 0) throw new Error("stagnation point: no positive velocity below");
    for (let j = I1 + 1; j <= I[0]; j++) ue[j] = -ue[j];
    I = [I1, I1 + 1];
  } else newpanel = false;
  const u0 = ue[I[0]], u1 = ue[I[1]];
  if (!(u0 > 0 && u1 > 0)) throw new Error("stagnation point: velocity error");
  const den = u0 + u1, w1 = u1 / den, w2 = u0 / den;
  M.isol.sstag = w1 * s[I[0]] + w2 * s[I[1]];
  M.isol.xstag = [w1 * M.foil.x[I[0]] + w2 * M.foil.x[I[1]], w1 * M.foil.z[I[0]] + w2 * M.foil.z[I[1]]];
  const f = (s[I[1]] - s[I[0]]) / (den * den);
  M.isol.sstag_ue = [u1 * f, -u0 * f];
  setXi(M);
  if (newpanel) {
    M.isol.Istag = I;
    const sg = new Float64Array(N).fill(1);
    for (let j = 0; j <= I[0]; j++) sg[j] = -1;
    M.isol.sgnue = sg;
    identifySurfaces(M);
    for (let j = 0; j < Nsys; j++) U[4 * j + 3] = ue[j];
    rebuildUeM(M);
  }
}

// trailing-edge states and the first wake state, for the wake-start system
function wakeStart(M, p) {
  const Is = M.vsol.Is, il = Is[0][Is[0].length - 1], iu = Is[1][Is[1].length - 1], iw = Is[2][0];
  const hTE = teInfo(M.foil.x, M.foil.z).hTE;
  const o = wakeSys(p, stateAt(M, il), stateAt(M, iu), stateAt(M, iw), !!M.vsol.turb[il], !!M.vsol.turb[iu], hTE);
  return { ...o, J: [il, iu, iw] };
}

// mfoil store_transition
function storeTransition(M, is, i) {
  const Is = M.vsol.Is[is], i0 = Is[i - 1], i1 = Is[i], N = M.foil.N;
  if (!(i0 < N && i1 < N)) throw new Error("Transition can only be stored on the airfoil");
  const xft = M.oper.xft[is] * M.geom.chord, xi0 = M.isol.xi[i0], xi1 = M.isol.xi[i1], x0 = M.foil.x[i0], x1 = M.foil.x[i1];
  const xift = xi0 + (xi1 - xi0) * (xft - x0) / (x1 - x0);
  let xt;
  if (!M.oper.forcet[is] || (M.vsol.xt > 0 && M.vsol.xt < xift)) xt = M.vsol.xt;
  else { xt = xift; M.oper.xift[is] = xt; }
  M.vsol.Xt[is] = [xt, x0 + (xt - xi0) / (xi1 - xi0) * (x1 - x0)];
}

// forced-transition test for the interval [i - 1, i] of surface is; sets oper.forcet and oper.xift
function forcedHere(M, is, xg, xi, i, xft) {
  if ((xg[i - 1] - xft) * (xg[i] - xft) < 0) {
    M.oper.xift[is] = xi[i - 1] + (xi[i] - xi[i - 1]) * (xft - xg[i - 1]) / (xg[i] - xg[i - 1]);
    M.oper.forcet[is] = true;
    return true;
  }
  return false;
}

// mfoil init_boundary_layer: marches each surface with the inviscid edge velocity, switching to a
// prescribed shape parameter (inverse mode) where the direct march would separate.
function initBoundaryLayer(M) {
  const Hmaxl = 3.8, Hmaxt = 2.5, ueinv = getUeinv(M), Nsys = M.foil.N + M.wake.N;
  M.glob.Nsys = Nsys;
  if (!M.oper.initbl && M.glob.U && M.glob.U.length === 4 * Nsys) { for (let j = 0; j < Nsys; j++) M.glob.U[4 * j + 3] = ueinv[j]; return; }
  M.glob.U = new Float64Array(4 * Nsys);
  M.vsol.turb = new Uint8Array(Nsys);
  for (let is = 0; is < 3; is++) {
    const Is = M.vsol.Is[is], N = Is.length, xi = Is.map((j) => M.isol.xi[j]), xg = is < 2 ? Is.map((j) => M.foil.x[j]) : null;
    const xft = M.oper.xft[is] * M.geom.chord, aux = is === 2 ? Array.from(M.vsol.wgap) : new Array(N).fill(0);
    let uemax = 0;
    for (const j of Is) uemax = Math.max(uemax, Math.abs(ueinv[j]));
    const ue = Is.map((j) => Math.max(ueinv[j], 1e-8 * uemax)), U = new Array(N);
    const p = buildParam(M, is);
    let i0 = 0;
    if (is < 2) {
      const hitstag = xi[0] < 1e-8 * xi[N - 1], K = hitstag ? ue[1] / xi[1] : ue[0] / xi[0];
      const [th, ds] = thwaitesInit(K, p.mu0 / p.rho0), xst = 1e-6;
      let Ust = [th, ds, 0, K * xst];
      for (let it = 1; it <= 20; it++) {
        p.turb = false; p.simi = true;
        const { R, R_U } = residualStation(p, [xst, xst], Ust, Ust, [0, 0]);
        p.simi = false;
        if (norm(R) < 1e-10) break;
        const A = R_U.map((r) => [r[4] + r[0], r[5] + r[1], r[6] + r[2]]), dU = solveSmall(A, R.map((v) => -v));
        const dm = Math.max(Math.abs(dU[0] / Ust[0]), Math.abs(dU[1] / Ust[1])), om = dm > 0.2 ? 0.2 / dm : 1;
        Ust = [Ust[0] + om * dU[0], Ust[1] + om * dU[1], Ust[2] + om * dU[2], Ust[3]];
      }
      if (hitstag) { U[0] = [Ust[0], Ust[1], Ust[2], ue[0]]; i0 = 1; }
      U[i0] = [Ust[0], Ust[1], Ust[2], ue[i0]];
    } else {
      const w = wakeStart(M, M.param), Uw = stateAt(M, Is[0]);
      U[0] = [Uw[0] - w.R[0], Uw[1] - w.R[1], Uw[2] - w.R[2], ue[0]];
      p.turb = true;
      M.vsol.turb[Is[0]] = 1;
    }
    let tran = false, i = i0 + 1;
    while (i < N) {
      M.oper.forcet[is] = false;
      if (!tran && !p.turb && is < 2 && forcedHere(M, is, xg, xi, i, xft)) tran = true;
      U[i] = [U[i - 1][0], U[i - 1][1], U[i - 1][2], ue[i]];
      let ct = 0;
      if (tran) { ct = getCttr(U[i], p)[0]; U[i][2] = ct; }
      M.vsol.turb[Is[i]] = tran || p.turb ? 1 : 0;
      let direct = true, Hktgt = 0, it;
      const nNewton = 30, iNswitch = 12, X2 = [xi[i - 1], xi[i]], A2 = [aux[i - 1], aux[i]];
      for (it = 1; it <= nNewton; it++) {
        let R, R_U;
        if (tran) {
          try {
            const o = residualTransition(p, X2, U[i - 1], U[i], A2, { forcet: M.oper.forcet[is], xift: M.oper.xift[is] });
            R = o.R; R_U = o.R_U; M.vsol.xt = o.xt;
          } catch {
            M.vsol.xt = 0.5 * (X2[0] + X2[1]);
            U[i] = [U[i - 1][0], U[i - 1][1], ct, ue[i]];
            R = [0, 0, 0];
          }
        } else ({ R, R_U } = residualStation(p, X2, U[i - 1], U[i], A2));
        if (norm(R) < 1e-10) break;
        let dU;
        if (direct) dU = [...marchStep(R_U.map((r) => [r[4], r[5], r[6]]), R.map((v) => -v)), 0];
        else {
          const [Hk, HkU] = getHk(U[i], p);
          dU = marchStep([...R_U.map((r) => r.slice(4)), HkU], [...R.map((v) => -v), Hktgt - Hk]);
        }
        let dm = Math.max(Math.abs(dU[0] / U[i - 1][0]), Math.abs(dU[1] / U[i - 1][1]));
        if (!direct) dm = Math.max(dm, Math.abs(dU[3] / U[i - 1][3]));
        if (p.turb) dm = Math.max(dm, Math.abs(dU[2] / U[i - 1][2]));
        else if (direct) dm = Math.max(dm, Math.abs(dU[2] / 10));
        const om = dm > 0.3 ? 0.3 / dm : 1, Ui = U[i].map((v, k) => v + om * dU[k]);
        if (p.turb) Ui[2] = Math.max(Math.min(Ui[2], 0.3), 1e-7);
        const Hmax = p.turb ? Hmaxt : Hmaxl;
        if (direct && (getHk(Ui, p)[0] > Hmax || it > iNswitch)) {
          direct = false;
          const Hk = getHk(U[i - 1], p)[0], Hkr = (xi[i] - xi[i - 1]) / U[i - 1][0];
          if (p.wake) {
            let H2 = Hk;
            for (let k = 0; k < 6; k++) H2 -= (H2 + 0.03 * Hkr * (H2 - 1) ** 3 - Hk) / (1 + 0.09 * Hkr * (H2 - 1) ** 2);
            Hktgt = Math.max(H2, 1.01);
          } else if (p.turb) Hktgt = Hk - 0.15 * Hkr;
          else Hktgt = Hk + 0.03 * Hkr;
          if (!p.wake) Hktgt = Math.max(Hktgt, Hmax);
          if (it > iNswitch) U[i] = [U[i - 1][0], U[i - 1][1], U[i - 1][2], ue[i]];
        } else U[i] = Ui;
      }
      if (it >= nNewton) {
        // not converged: extrapolate
        U[i] = [U[i - 1][0], U[i - 1][1], U[i - 1][2], ue[i]];
        if (is < 2) { const f = Math.sqrt(xi[i] / xi[i - 1]); U[i][0] = U[i - 1][0] * f; U[i][1] = U[i - 1][1] * f; }
        else { const rlen = (xi[i] - xi[i - 1]) / (10 * U[i - 1][1]); U[i][1] = (U[i - 1][1] + U[i - 1][0] * rlen) / (1 + rlen); }
      }
      if (!p.turb && !tran && U[i][2] > p.ncrit) { tran = true; continue; }
      if (tran) { storeTransition(M, is, i); p.turb = true; tran = false; }
      i++;
    }
    for (let k = 0; k < N; k++) setState(M, Is[k], U[k]);
  }
}

// mfoil march_amplification: re-marches the amplification equation on a surface; returns the local
// index of the last laminar station.
function marchAmplification(M, is) {
  const Is = M.vsol.Is[is], N = Is.length, p = { ...buildParam(M, is), turb: false, wake: false };
  const U = Is.map((j) => stateAt(M, j)), xft = M.oper.xft[is] * M.geom.chord;
  U[0][2] = 0;
  let i = 1;
  while (i < N) {
    const U1 = U[i - 1], U2 = [...U[i]];
    if (M.vsol.turb[Is[i]]) U2[2] = U1[2] * 1.01;
    const dx = M.isol.xi[Is[i]] - M.isol.xi[Is[i - 1]], nNewton = 20;
    for (let it = 1; it <= nNewton; it++) {
      const [d1, d1U] = getDamp(U1, p), [d2, d2U] = getDamp(U2, p), [damp, dampU] = upwind(0.5, 0, d1, d1U, d2, d2U);
      const Ramp = U2[2] - U1[2] - damp * dx;
      if (Math.abs(Ramp) < 1e-12) break;
      const dU = -Ramp / (1 - dampU[6] * dx), dmax = 0.5 * (1.01 - it / nNewton), om = Math.abs(dU) > dmax ? dmax / Math.abs(dU) : 1;
      U2[2] += om * dU;
    }
    M.oper.forcet[is] = false;
    if ((M.foil.x[Is[i - 1]] - xft) * (M.foil.x[Is[i]] - xft) < 0) { M.oper.forcet[is] = true; break; }
    if (U2[2] > p.ncrit) break;
    M.glob.U[4 * Is[i] + 2] = U2[2];
    U[i][2] = U2[2];
    if (!Number.isFinite(U2[2])) throw new Error("amplification is not finite during the march");
    i++;
  }
  return i - 1;
}

// mfoil update_transition: moves the transition station to where the amplification now reaches ncrit.
function updateTransition(M) {
  for (let is = 0; is < 2; is++) {
    const Is = M.vsol.Is[is], N = Is.length, xft = M.oper.xft[is] * M.geom.chord, p = buildParam(M, is);
    let ilam0 = -1;
    for (let k = 0; k < N; k++) if (!M.vsol.turb[Is[k]]) ilam0 = k;
    const sa = Is.map((j) => M.glob.U[4 * j + 2]);
    const ilam = marchAmplification(M, is);
    if (M.oper.forcet[is]) {
      const i0 = Is[ilam], i1 = Is[ilam + 1];
      M.oper.xift[is] = M.isol.xi[i0] + (M.isol.xi[i1] - M.isol.xi[i0]) * (xft - M.foil.x[i0]) / (M.foil.x[i1] - M.foil.x[i0]);
    }
    if (ilam === ilam0) { for (let k = 0; k < N; k++) M.glob.U[4 * Is[k] + 2] = sa[k]; continue; }
    if (ilam < ilam0) {
      p.turb = true;
      const sa0 = getCttr(stateAt(M, Is[ilam + 1]), p)[0], sa1 = ilam0 < N - 1 ? M.glob.U[4 * Is[ilam0 + 1] + 2] : sa0;
      const xi = Is.map((j) => M.isol.xi[j]), dx = xi[Math.min(ilam0 + 1, N - 1)] - xi[ilam + 1];
      for (let i = ilam + 1; i <= ilam0; i++) {
        let f = dx === 0 || i === ilam + 1 ? 0 : (xi[i] - xi[ilam + 1]) / dx;
        if (ilam + 1 === ilam0) f = 1;
        const v = sa0 + f * (sa1 - sa0);
        if (!(v > 0)) throw new Error("negative ctau in the transition update");
        M.glob.U[4 * Is[i] + 2] = v;
        M.vsol.turb[Is[i]] = 1;
      }
    } else for (let i = ilam0; i <= ilam; i++) M.vsol.turb[Is[i]] = 0;
  }
}

// mfoil build_glob_sys: the boundary-layer residuals R (3 Nsys), their Jacobian (rows 0..3 Nsys - 1 of
// the global matrix RV) and R_x, the derivative with respect to the stations' xi.
function buildGlobSys(M) {
  const Nsys = M.glob.Nsys, docl = M.oper.givencl ? 1 : 0, nn = 4 * Nsys + docl;
  const R = new Float64Array(3 * Nsys), RV = new Mat(nn, nn), Rx = new Mat(3 * Nsys, Nsys);
  const addU = (row0, j, rows, off) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) RV.a[(row0 + r) * nn + 4 * j + c] += rows[r][off + c]; };
  for (let is = 0; is < 3; is++) {
    const Is = M.vsol.Is[is], N = Is.length, xi = Is.map((j) => M.isol.xi[j]), U = Is.map((j) => stateAt(M, j));
    const xg = is < 2 ? Is.map((j) => M.foil.x[j]) : null, xft = M.oper.xft[is] * M.geom.chord;
    const aux = is === 2 ? Array.from(M.vsol.wgap) : new Array(N).fill(0), p = buildParam(M, is);
    const i0 = is < 2 && xi[0] < 1e-8 * xi[N - 1] ? 1 : 0;
    if (is < 2) {
      const st = stagnationState(U[i0], U[i0 + 1], [xi[i0], xi[i0 + 1]]);
      p.turb = false; p.simi = true;
      const o = residualStation(p, [st.xst, st.xst], st.Ust, st.Ust, [aux[i0], aux[i0]]);
      p.simi = false;
      // R1_Ust = R_U1 + R_U2 (3 x 4); R1_U = R1_Ust Ust_U (3 x 8); R1_x = R1_Ust Ust_x (3 x 2)
      const R1U = [], R1x = [];
      for (let r = 0; r < 3; r++) {
        const s4 = [0, 1, 2, 3].map((c) => o.R_U[r][c] + o.R_U[r][4 + c]), ru = new Array(8).fill(0), rx = [0, 0];
        for (let k = 0; k < 4; k++) { for (let c = 0; c < 8; c++) ru[c] += s4[k] * st.Ust_U[k][c]; rx[0] += s4[k] * st.Ust_x[k][0]; rx[1] += s4[k] * st.Ust_x[k][1]; }
        R1U.push(ru); R1x.push(rx);
      }
      const J = [Is[i0], Is[i0 + 1]];
      if (i0 === 1) {
        // the first node is on the stagnation point: its state is set to the stagnation state
        const row0 = 3 * Is[0];
        for (let r = 0; r < 3; r++) {
          R[row0 + r] = U[0][r] - st.Ust[r];
          RV.a[(row0 + r) * nn + 4 * Is[0] + r] += 1;
          for (let b = 0; b < 2; b++) { for (let c = 0; c < 4; c++) RV.a[(row0 + r) * nn + 4 * J[b] + c] -= st.Ust_U[r][4 * b + c]; Rx.a[(row0 + r) * Nsys + J[b]] = -st.Ust_x[r][b]; }
        }
      }
      const row0 = 3 * Is[i0];
      for (let r = 0; r < 3; r++) R[row0 + r] = o.R[r];
      for (let b = 0; b < 2; b++) { addU(row0, J[b], R1U, 4 * b); for (let r = 0; r < 3; r++) Rx.a[(row0 + r) * Nsys + J[b]] += R1x[r][b]; }
    } else {
      const w = wakeStart(M, p), row0 = 3 * Is[0];
      for (let r = 0; r < 3; r++) R[row0 + r] = w.R[r];
      for (let b = 0; b < 3; b++) addU(row0, w.J[b], w.R_U, 4 * b);
      p.turb = true; p.wake = true;
    }
    for (let i = i0 + 1; i < N; i++) {
      M.oper.forcet[is] = false;
      if (!p.turb && is < 2) forcedHere(M, is, xg, xi, i, xft);
      const tran = !!M.vsol.turb[Is[i - 1]] !== !!M.vsol.turb[Is[i]], X2 = [xi[i - 1], xi[i]], A2 = [aux[i - 1], aux[i]];
      let o;
      if (tran) {
        o = residualTransition(p, X2, U[i - 1], U[i], A2, { forcet: M.oper.forcet[is], xift: M.oper.xift[is] });
        M.vsol.xt = o.xt;
        storeTransition(M, is, i);
      } else o = residualStation(p, X2, U[i - 1], U[i], A2);
      const row0 = 3 * Is[i];
      for (let r = 0; r < 3; r++) { R[row0 + r] += o.R[r]; Rx.a[(row0 + r) * Nsys + Is[i - 1]] += o.R_x[r][0]; Rx.a[(row0 + r) * Nsys + Is[i]] += o.R_x[r][1]; }
      addU(row0, Is[i - 1], o.R_U, 0); addU(row0, Is[i], o.R_U, 4);
      if (tran) p.turb = true;
    }
  }
  M.glob.R = R; M.glob.RV = RV; M.glob.R_x = Rx;
}

// The whole Newton system (mfoil solve_glob with jacobian_add_Rx and clalpha_residual, before the
// solve): the boundary-layer rows from buildGlobSys with the stagnation-point term added, the fourth
// equation at each node, ue = ue_inviscid + ue_m (ds ue), and the lift row when cl is prescribed.
function assembleGlob(M) {
  const Nsys = M.glob.Nsys, N = M.foil.N, docl = M.oper.givencl ? 1 : 0, nn = 4 * Nsys + docl, RV = M.glob.RV, U = M.glob.U;
  const ue = new Float64Array(Nsys), ds = new Float64Array(Nsys);
  let uemax = 0;
  for (let j = 0; j < Nsys; j++) uemax = Math.max(uemax, Math.abs(U[4 * j + 3]));
  for (let j = 0; j < Nsys; j++) { ue[j] = Math.max(U[4 * j + 3], 1e-10 * uemax); ds[j] = U[4 * j + 1]; }
  const ueinv = getUeinv(M);
  // R_ue += R_x x_st st_ue: the stations' xi move with the stagnation point, which moves with ue there
  const Ist = M.isol.Istag, stue = M.isol.sstag_ue, Rx = M.glob.R_x;
  for (let r = 0; r < 3 * Nsys; r++) {
    let rst = 0;
    const ro = r * Nsys;
    for (let j = 0; j < Nsys; j++) { const v = Rx.a[ro + j]; if (v !== 0) rst += v * (j < N ? -M.isol.sgnue[j] : -1); }
    if (rst !== 0) { RV.a[r * nn + 4 * Ist[0] + 3] += rst * stue[0]; RV.a[r * nn + 4 * Ist[1] + 3] += rst * stue[1]; }
  }
  const R = new Float64Array(nn), uem = M.vsol.ue_m;
  R.set(M.glob.R, 0);
  for (let i = 0; i < Nsys; i++) {
    let s = 0;
    const uo = i * Nsys, row = (3 * Nsys + i) * nn;
    for (let j = 0; j < Nsys; j++) {
      const m = uem.a[uo + j];
      s += m * ds[j] * ue[j];
      RV.a[row + 4 * j + 3] = (i === j ? 1 : 0) - m * ds[j];
      RV.a[row + 4 * j + 1] = -m * ue[j];
    }
    R[3 * Nsys + i] = ue[i] - (ueinv[i] + s);
  }
  if (docl) {
    const alpha = M.oper.alpha, [a0, a90] = getUeinvref(M), s = -sind(alpha) * Math.PI / 180, c = cosd(alpha) * Math.PI / 180;
    R[4 * Nsys] = M.post.cl - M.oper.cltgt;
    for (let i = 0; i < Nsys; i++) RV.a[(3 * Nsys + i) * nn + 4 * Nsys] = -(a0[i] * s + a90[i] * c);
    for (let j = 0; j < N; j++) RV.a[4 * Nsys * nn + 4 * j + 3] = M.post.cl_ue[j];
    RV.a[4 * Nsys * nn + 4 * Nsys] = M.post.cl_alpha;
  }
  return { RV, R, nn, docl };
}

// The residual of the fourth equation at every node, ue - (ueinv + ue_m (delta* ue)): the edge velocity
// against the inviscid velocity plus the boundary layer's displacement effect. mfoil forms it only
// inside the linear solve and tests convergence on the three boundary-layer equations alone.
function edgeResidualNorm(M) {
  const Nsys = M.glob.Nsys, U = M.glob.U, uem = M.vsol.ue_m, ueinv = getUeinv(M), m = new Float64Array(Nsys);
  let uemax = 0, sum = 0;
  for (let j = 0; j < Nsys; j++) uemax = Math.max(uemax, Math.abs(U[4 * j + 3]));
  for (let j = 0; j < Nsys; j++) m[j] = U[4 * j + 1] * Math.max(U[4 * j + 3], 1e-10 * uemax);
  for (let i = 0; i < Nsys; i++) {
    let s = 0;
    const uo = i * Nsys;
    for (let j = 0; j < Nsys; j++) s += uem.a[uo + j] * m[j];
    const r = Math.max(U[4 * i + 3], 1e-10 * uemax) - (ueinv[i] + s);
    sum += r * r;
  }
  return Math.sqrt(sum);
}

// mfoil solve_glob: the Newton update dU, and dalpha when the lift coefficient is prescribed.
// `M.param.plainLU` (off unless set) solves the same system with plain partial pivoting;
// validation/section-flow.mjs uses it to hold the ordered factorisation to the same answer.
function solveGlob(M) {
  const Nsys = M.glob.Nsys, { RV, R, nn, docl } = assembleGlob(M);
  const x = M.param.plainLU ? solvePlain(RV, R) : solveOrdered(M, RV, R, nn);
  const dU = new Float64Array(4 * Nsys);
  for (let k = 0; k < 4 * Nsys; k++) dU[k] = -x[k];
  M.glob.dU = dU;
  M.glob.dalpha = docl ? -x[4 * Nsys] : 0;
}

function solvePlain(RV, R) { const piv = luFactor(RV); return luSolve(RV, piv, R); }

// The same system reordered so the factorisation stays cheap: unknowns theta, sa, ue of each node first,
// along the march (lower surface, upper surface, wake), then every delta*, then alpha; equations the
// same way, the boundary-layer rows first and the edge-velocity rows last. The boundary-layer rows with
// delta* held are the inverse-mode march (well posed through separation), so they serve as pivots and
// only the last Nsys x Nsys block is dense.
function solveOrdered(M, RV, R, nn) {
  const Nsys = M.glob.Nsys, colOf = new Int32Array(nn), rowOf = new Int32Array(nn), marked = new Uint8Array(nn);
  let c = 0, r = 0;
  for (let is = 0; is < 3; is++) for (const j of M.vsol.Is[is]) {
    colOf[c++] = 4 * j; colOf[c++] = 4 * j + 2; colOf[c++] = 4 * j + 3;
    for (let k = 0; k < 3; k++) { marked[r] = 1; rowOf[r++] = 3 * j + k; }
  }
  for (let is = 0; is < 3; is++) for (const j of M.vsol.Is[is]) { colOf[c++] = 4 * j + 1; rowOf[r++] = 3 * Nsys + j; }
  if (nn > 4 * Nsys) { colOf[c++] = 4 * Nsys; rowOf[r++] = 4 * Nsys; }
  if (c !== nn || r !== nn) throw new Error("the surfaces do not cover every node");
  const P = new Mat(nn, nn), b = new Float64Array(nn);
  for (let i = 0; i < nn; i++) {
    const src = rowOf[i] * nn, dst = i * nn;
    for (let j = 0; j < nn; j++) P.a[dst + j] = RV.a[src + colOf[j]];
    b[i] = R[rowOf[i]];
  }
  const piv = luFactorPreferMarked(P, marked, 0.1);
  luSolve(P, piv, b);
  const x = new Float64Array(nn);
  for (let j = 0; j < nn; j++) x[colOf[j]] = b[j];
  return x;
}

// mfoil update_state: U += omega dU, omega chosen to prevent large or unphysical changes.
function updateState(M) {
  const Nsys = M.glob.Nsys, U = M.glob.U, dU = M.glob.dU, turb = M.vsol.turb;
  for (let k = 0; k < 4 * Nsys; k++) if (!Number.isFinite(dU[k])) throw new Error("the Newton update is not finite");
  let ctmax = -Infinity, omega = 1.0;
  for (let j = 0; j < Nsys; j++) if (turb[j]) ctmax = Math.max(ctmax, U[4 * j + 2]);
  for (let k = 0; k < 2; k++) {
    let fmin = Infinity;
    for (let j = 0; j < Nsys; j++) fmin = Math.min(fmin, dU[4 * j + k] / U[4 * j + k]);
    const om = fmin < -0.5 ? Math.abs(0.5 / fmin) : 1;
    if (om < omega) omega = om;
  }
  let dumaxLam = 0, dumaxTurb = 0, fmax = 0;
  for (let j = 0; j < Nsys; j++) {
    const u = U[4 * j + 2], d = dU[4 * j + 2];
    if (turb[j]) dumaxTurb = Math.max(dumaxTurb, Math.abs(d)); else dumaxLam = Math.max(dumaxLam, Math.abs(d));
    fmax = Math.max(fmax, Math.abs(dU[4 * j + 3]) / M.oper.Vinf);
    if (!turb[j] && u < 0.2) continue;
    if (turb[j] && u < 0.1 * ctmax) continue;
    if (u === 0 || d === 0) continue;
    if (u + d < 0) { const om = 0.8 * Math.abs(u / d); if (om < omega) omega = om; }
  }
  if (dumaxLam > 0) omega = Math.min(omega, Math.abs(2 / dumaxLam));
  if (dumaxTurb > 0) omega = Math.min(omega, Math.abs(0.05 / dumaxTurb));
  if (fmax > 0) omega = Math.min(omega, 0.2 / fmax);
  if (Math.abs(M.glob.dalpha) > 2) omega = Math.min(omega, Math.abs(2 / M.glob.dalpha));
  for (let k = 0; k < 4 * Nsys; k++) U[k] += omega * dU[k];
  M.oper.alpha += omega * M.glob.dalpha;
  for (let is = 0; is < 3; is++) {
    const Hkmin = is === 2 ? 1.00005 : 1.02, p = buildParam(M, is);
    for (const j of M.vsol.Is[is]) {
      stationParam(M, p, j);
      const Hk = getHk(stateAt(M, j), p)[0];
      if (Hk < Hkmin) U[4 * j + 1] += 2 * (Hkmin - Hk) * U[4 * j];
    }
  }
  for (let j = 0; j < Nsys; j++) if (turb[j] && U[4 * j + 2] < 0) U[4 * j + 2] = 0.1 * ctmax;
  if (Math.abs(omega * M.glob.dalpha) > 1e-10) setGamma(M, M.oper.alpha);
  M.glob.omega = omega;
}

// mfoil solve_coupled: Newton iterations on the coupled system.
function solveCoupled(M) {
  M.glob.conv = false; M.glob.iterations = 0;
  for (let it = 1; it <= M.param.niglob; it++) {
    buildGlobSys(M);
    calcForce(M);
    const Rnorm = norm(M.glob.R);
    M.glob.Rnorm = Rnorm; M.glob.iterations = it;
    if (!Number.isFinite(Rnorm)) throw new Error("the residual is not finite");
    // mfoil stops on the boundary-layer residual alone. The edge-velocity equation is tested too: a start
    // that already satisfies the boundary-layer equations (continueViscous) would otherwise stop at once.
    if (Rnorm < M.param.rtol && edgeResidualNorm(M) < M.param.rtol) { M.glob.conv = true; break; }
    solveGlob(M);
    updateState(M);
    stagpointMove(M);
    updateTransition(M);
  }
}

// mfoil solve_viscous
export function solveViscous(M) {
  solveInviscid(M);
  M.oper.viscous = true;
  initThermo(M);
  buildWake(M);
  stagpointFind(M);
  identifySurfaces(M);
  setWakeGap(M);
  calcUeM(M);
  initBoundaryLayer(M);
  stagpointMove(M);
  solveCoupled(M);
  calcForce(M);
}

// Continuation to another angle of attack from a converged viscous solution. This is the project's own
// and is not in mfoil, whose restart (solveViscous with oper.initbl false) puts the inviscid edge
// velocity and the inviscid stagnation point back before iterating. Here the boundary layer, its edge
// velocity and its stagnation panel are all kept, so the first Newton step sees only the change the new
// angle makes to the inviscid velocity. The converged answer satisfies the same equations to the same
// tolerance whichever start is used; only the path to it differs. Near stall the discrete equations can
// have more than one root, and the two starts can then land on different ones: over 12 polars (four
// NACA sections at three Reynolds numbers, 291 angles solved by both) that happened once, the roots
// 2.6e-5 apart in cl, differing by a ripple in the laminar layer beside the stagnation point.
export function continueViscous(M) {
  if (!(M.oper.viscous && M.glob.U && M.glob.U.length === 4 * (M.foil.N + M.wake.N))) throw new Error("continueViscous: no viscous solution to continue from");
  const I = M.isol, keep = { Istag: [...I.Istag], sgnue: I.sgnue, sstag: I.sstag, xstag: I.xstag, sstag_ue: I.sstag_ue };
  solveInviscid(M);
  M.oper.viscous = true;
  initThermo(M);
  buildWake(M);
  Object.assign(M.isol, keep);
  setXi(M);
  identifySurfaces(M);
  setWakeGap(M);
  calcUeM(M);
  M.glob.Nsys = M.foil.N + M.wake.N;
  stagpointMove(M);
  solveCoupled(M);
  calcForce(M);
}

// The highest edge Mach number on the section and along the wake (the project's own). The
// compressibility correction is Karman-Tsien's, which the mfoil paper applies to subcritical flow
// (Fidkowski, AIAA Journal 60(5), 2022, section VI): a value of 1 or more here means the flow is not.
export function maxEdgeMach(M) {
  let m2 = 0;
  for (let j = 0; j < M.glob.Nsys; j++) m2 = Math.max(m2, getMach2(stateAt(M, j), M.param)[0]);
  return Math.sqrt(m2);
}

export { buildGlobSys, solveGlob, stateAt };
// for the consistency checks only
export const internals = { edgeResidualNorm, assembleGlob, stagpointMove, updateTransition, updateState, identifySurfaces, initBoundaryLayer };
