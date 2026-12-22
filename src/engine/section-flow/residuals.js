// Boundary-layer residuals at a station, at the transition interval, at the stagnation point and at
// the start of the wake, with their derivatives.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). A state is U = [theta, delta*, sa, ue]. Derivatives with respect to two states are
// 8-vectors [d/dU1, d/dU2]; R_U is three such rows, R_x three rows of [d/dx1, d/dx2].

import { comb, upwind, getUpw, getUk, getH, getHw, getHs, getHss, getHk, getDe, getUs, getRet, getCf, getCfxt, getCDixt, getCteq, getCttr, getUq, getDamp, getMach2 } from "./closures.js";
import { teInfo } from "./inviscid.js";

const Z8 = () => [0, 0, 0, 0, 0, 0, 0, 0];
const dot = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; };

// mfoil residual_station: momentum, shape-parameter and amplification (laminar) or shear-lag (turbulent)
// residuals between two stations. x = [x1, x2] (xi values), aux = [wgap1, wgap2].
export function residualStation(p, x, U1in, U2in, aux) {
  const U1 = [U1in[0], U1in[1] - aux[0], U1in[2], U1in[3]], U2 = [U2in[0], U2in[1] - aux[1], U2in[2], U2in[3]];
  const Um = [0.5 * (U1[0] + U2[0]), 0.5 * (U1[1] + U2[1]), 0.5 * (U1[2] + U2[2]), 0.5 * (U1[3] + U2[3])];
  const [uk1, uk1u] = getUk(U1[3], p), [uk2, uk2u] = getUk(U2[3], p);
  let thlog = Math.log(U2[0] / U1[0]), thlogU = [-1 / U1[0], 0, 0, 0, 1 / U2[0], 0, 0, 0];
  let uelog = Math.log(uk2 / uk1), uelogU = [0, 0, 0, -uk1u / uk1, 0, 0, 0, uk2u / uk2];
  let xlog = Math.log(x[1] / x[0]), xlogx = [-1 / x[0], 1 / x[1]];
  let dx = x[1] - x[0], dxx = [-1, 1];
  const [upw, upwU] = getUpw(U1, U2, p);
  const [H1, H1U] = getH(U1), [H2, H2U] = getH(U2), H = 0.5 * (H1 + H2), HU = [...comb(0.5, H1U), ...comb(0.5, H2U)];
  const [Hs1, Hs1U] = getHs(U1, p), [Hs2, Hs2U] = getHs(U2, p), [Hs, HsU] = upwind(0.5, 0, Hs1, Hs1U, Hs2, Hs2U);
  let Hslog = Math.log(Hs2 / Hs1), HslogU = [...comb(-1 / Hs1, Hs1U), ...comb(1 / Hs2, Hs2U)];
  if (p.simi) {
    thlog = 0; thlogU = Z8(); Hslog = 0; HslogU = Z8(); uelog = 1; uelogU = Z8(); xlog = 1; xlogx = [0, 0];
    dx = 0.5 * (x[0] + x[1]); dxx = [0.5, 0.5];
  }
  const [Hw1, Hw1U] = getHw(U1, aux[0]), [Hw2, Hw2U] = getHw(U2, aux[1]), Hw = 0.5 * (Hw1 + Hw2), HwU = [...comb(0.5, Hw1U), ...comb(0.5, Hw2U)];
  let Rlag, RlagU, Rlagx;
  if (p.turb) {
    const salog = Math.log(U2[2] / U1[2]), salogU = [0, 0, -1 / U1[2], 0, 0, 0, 1 / U2[2], 0];
    const [de1, de1U] = getDe(U1, p), [de2, de2U] = getDe(U2, p), [de, deU] = upwind(0.5, 0, de1, de1U, de2, de2U);
    const [Us1, Us1U] = getUs(U1, p), [Us2, Us2U] = getUs(U2, p), [Us, UsU] = upwind(0.5, 0, Us1, Us1U, Us2, Us2U);
    const [Hk1, Hk1U] = getHk(U1, p), [Hk2, Hk2U] = getHk(U2, p), [Hk, HkU] = upwind(upw, upwU, Hk1, Hk1U, Hk2, Hk2U);
    const [Ret1, Ret1U] = getRet(U1, p), [Ret2, Ret2U] = getRet(U2, p), [Ret, RetU] = upwind(0.5, 0, Ret1, Ret1U, Ret2, Ret2U);
    const [cf1, cf1U] = getCf(U1, p), [cf2, cf2U] = getCf(U2, p), [cf, cfU] = upwind(upw, upwU, cf1, cf1U, cf2, cf2U);
    const dsa = 0.5 * (U1[1] + U2[1]), dsaU = [0, 0.5, 0, 0, 0, 0.5, 0, 0];
    const [uq, uqU] = getUq(dsa, dsaU, cf, cfU, Hk, HkU, Ret, RetU, p);
    const [ce1, ce1U] = getCteq(U1, p), [ce2, ce2U] = getCteq(U2, p), [cteq, cteqU] = upwind(upw, upwU, ce1, ce1U, ce2, ce2U);
    const [saa, saaU] = upwind(upw, upwU, U1[2], [0, 0, 1, 0], U2[2], [0, 0, 1, 0]);
    const Clag = p.SlagK / p.GB / (1 + Us), ClagU = comb(-Clag / (1 + Us), UsU), ald = p.wake ? p.Dlr : 1.0;
    Rlag = Clag * (cteq - ald * saa) * dx - 2 * de * salog + 2 * de * (uq * dx - uelog) * p.Cuq;
    RlagU = comb((cteq - ald * saa) * dx, ClagU, Clag * dx, cteqU, -Clag * ald * dx, saaU, -2 * salog, deU, -2 * de, salogU,
      2 * (uq * dx - uelog) * p.Cuq, deU, 2 * de * dx * p.Cuq, uqU, -2 * de * p.Cuq, uelogU);
    Rlagx = comb(Clag * (cteq - ald * saa) + 2 * de * uq * p.Cuq, dxx);
  } else if (p.simi) {
    Rlag = U1[2] + U2[2]; RlagU = [0, 0, 1, 0, 0, 0, 1, 0]; Rlagx = [0, 0];
  } else {
    const [d1, d1U] = getDamp(U1, p), [d2, d2U] = getDamp(U2, p), [damp, dampU] = upwind(0.5, 0, d1, d1U, d2, d2U);
    Rlag = U2[2] - U1[2] - damp * dx;
    RlagU = comb(1, [0, 0, -1, 0, 0, 0, 1, 0], -dx, dampU);
    Rlagx = comb(-damp, dxx);
  }
  const [Ms1, Ms1U] = getMach2(U1, p), [Ms2, Ms2U] = getMach2(U2, p), [Ms, MsU] = upwind(0.5, 0, Ms1, Ms1U, Ms2, Ms2U);
  const xm = 0.5 * (x[0] + x[1]);
  const [cfxt1, cfxt1U, cfxt1x] = getCfxt(U1, x[0], p), [cfxt2, cfxt2U, cfxt2x] = getCfxt(U2, x[1], p), [cfxtm, cfxtmU, cfxtmx] = getCfxt(Um, xm, p);
  const cfxt = 0.25 * cfxt1 + 0.5 * cfxtm + 0.25 * cfxt2;
  const cfxtU = [...comb(0.25, cfxt1U, 0.25, cfxtmU), ...comb(0.25, cfxtmU, 0.25, cfxt2U)];
  const cfxtx = [0.25 * (cfxt1x + cfxtmx), 0.25 * (cfxtmx + cfxt2x)];
  const Rmom = thlog + (2 + H + Hw - Ms) * uelog - 0.5 * xlog * cfxt;
  const RmomU = comb(1, thlogU, uelog, HU, uelog, HwU, -uelog, MsU, 2 + H + Hw - Ms, uelogU, -0.5 * xlog, cfxtU);
  const Rmomx = comb(-0.5 * cfxt, xlogx, -0.5 * xlog, cfxtx);
  const [cD1, cD1U, cD1x] = getCDixt(U1, x[0], p), [cD2, cD2U, cD2x] = getCDixt(U2, x[1], p);
  const [cDixt, cDixtU] = upwind(upw, upwU, cD1, cD1U, cD2, cD2U), cDixtx = [(1 - upw) * cD1x, upw * cD2x];
  const [cfxtu, cfxtuU] = upwind(upw, upwU, cfxt1, cfxt1U, cfxt2, cfxt2U), cfxtux = [(1 - upw) * cfxt1x, upw * cfxt2x];
  const [Hss1, Hss1U] = getHss(U1, p), [Hss2, Hss2U] = getHss(U2, p), [Hss, HssU] = upwind(0.5, 0, Hss1, Hss1U, Hss2, Hss2U);
  const fac = 2 * Hss / Hs + 1 - H - Hw;
  const Rshape = Hslog + fac * uelog + xlog * (0.5 * cfxtu - cDixt);
  const RshapeU = comb(1, HslogU, 2 * uelog / Hs, HssU, -2 * Hss / (Hs * Hs) * uelog, HsU, -uelog, HU, -uelog, HwU, fac, uelogU, 0.5 * xlog, cfxtuU, -xlog, cDixtU);
  const Rshapex = comb(0.5 * cfxtu - cDixt, xlogx, 0.5 * xlog, cfxtux, -xlog, cDixtx);
  return { R: [Rmom, Rshape, Rlag], R_U: [RmomU, RshapeU, RlagU], R_x: [Rmomx, Rshapex, Rlagx] };
}

// mfoil residual_transition: the combined laminar + turbulent residual over the interval holding
// transition. `tr` gives { forcet, xift, ncrit side parameters come from p }; returns xt as well.
export function residualTransition(p0, x, U1, U2, aux, tr) {
  const x1 = x[0], x2 = x[1], dx = x2 - x1, dU = [U2[0] - U1[0], U2[1] - U1[1], U2[2] - U1[2], U2[3] - U1[3]];
  const forcet = !!tr.forcet, ncrit = p0.ncrit;
  let xt, w1, w2, Ut, Utxt, RxtU, Utx1, Utx2, xtx1, xtx2, xtU;
  if (!forcet) {
    // The transition location xt solves Rxt(xt) = ncrit - sa1 - 0.5 (xt - x1)(damp1 + damp(xt)) = 0.
    // DEVIATION FROM mfoil: mfoil runs Newton from the middle of the interval. Rxt is not monotonic
    // when the amplification rate switches off inside the interval (the shape parameter falling toward
    // its turbulent value), so it can have three crossings; Newton from the middle then lands on any of
    // them, or cycles between two, and the residual of the coupled system jumps from one Newton step
    // to the next. Here the FIRST crossing after x1 is bracketed by sampling and then refined, which is
    // the same root as mfoil's whenever there is only one. With no crossing inside the interval, mfoil's
    // iteration is used unchanged.
    let damp1, damp1U, dampt, damptU, Rxtxt;
    [damp1, damp1U] = getDamp(U1, p0);
    const evalAt = (xq) => {
      w2 = (xq - x1) / dx; w1 = 1 - w2;
      Ut = [w1 * U1[0] + w2 * U2[0], w1 * U1[1] + w2 * U2[1], ncrit, w1 * U1[3] + w2 * U2[3]];
      Utxt = [dU[0] / dx, dU[1] / dx, 0, dU[3] / dx];
      [dampt, damptU] = getDamp(Ut, p0); damptU[2] = 0;
      Rxtxt = -0.5 * (damp1 + dampt) - 0.5 * (xq - x1) * dot(damptU, Utxt);
      return ncrit - U1[2] - 0.5 * (xq - x1) * (damp1 + dampt);
    };
    let lo = x1, hi = NaN;
    if (ncrit - U1[2] > 0) {
      const nScan = 32;
      for (let k = 1; k <= nScan; k++) { const xq = x1 + dx * k / nScan; if (evalAt(xq) <= 0) { hi = xq; break; } lo = xq; }
    }
    if (Number.isFinite(hi)) {
      xt = 0.5 * (lo + hi);
      for (let it = 0; it < 100; it++) {
        const Rxt = evalAt(xt);
        if (Math.abs(Rxt) < 1e-13 || hi - lo < 1e-15 * dx) break;
        if (Rxt > 0) lo = xt; else hi = xt;
        const xn = xt - Rxt / Rxtxt;
        xt = xn > lo && xn < hi ? xn : 0.5 * (lo + hi);
      }
      evalAt(xt);
    } else {
      const nNewton = 20;
      xt = x1 + 0.5 * dx;
      for (let it = 1; it <= nNewton; it++) {
        const Rxt = evalAt(xt);
        let dxt = -Rxt / Rxtxt;
        const dmax = 0.2 * dx * (1.1 - it / nNewton);
        if (Math.abs(dxt) > dmax) dxt = dxt * dmax / Math.abs(dxt);
        if (Math.abs(Rxt) < 1e-10) break;
        if (it < nNewton) xt += dxt;
      }
      evalAt(xt);
    }
    const c = -0.5 * (xt - x1);
    RxtU = [...comb(c, damp1U, c * w1, damptU), ...comb(c * w2, damptU)]; RxtU[2] -= 1;
    Utx1 = comb((w2 - 1) / dx, dU); Utx2 = comb(-w2 / dx, dU); Utx1[2] = 0; Utx2[2] = 0;
    const Rxtx1 = 0.5 * (damp1 + dampt) + c * dot(damptU, Utx1), Rxtx2 = c * dot(damptU, Utx2);
    xtU = comb(-1 / Rxtxt, RxtU); xtx1 = -Rxtx1 / Rxtxt; xtx2 = -Rxtx2 / Rxtxt;
  } else {
    xt = tr.xift; w2 = (xt - x1) / dx; w1 = 1 - w2;
    Ut = [w1 * U1[0] + w2 * U2[0], w1 * U1[1] + w2 * U2[1], w1 * U1[2] + w2 * U2[2], w1 * U1[3] + w2 * U2[3]];
    Utxt = comb(1 / dx, dU);
    Utx1 = comb((w2 - 1) / dx, dU); Utx2 = comb(-w2 / dx, dU);
    xtU = Z8(); xtx1 = w1; xtx2 = w2;
  }
  Utx1 = comb(1, Utx1, xtx1, Utxt); Utx2 = comb(1, Utx2, xtx2, Utxt);
  // Ut_U1 = w1 I + (U2 - U1) xt_U1 / dx, Ut_U2 = w2 I + (U2 - U1) xt_U2 / dx  (4 x 4, by rows)
  const UtU1 = [], UtU2 = [];
  for (let r = 0; r < 4; r++) {
    const a = [0, 0, 0, 0], b = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) { a[c] = (r === c ? w1 : 0) + dU[r] * xtU[c] / dx; b[c] = (r === c ? w2 : 0) + dU[r] * xtU[4 + c] / dx; }
    UtU1.push(a); UtU2.push(b);
  }
  const Utl = [...Ut], UtlU1 = UtU1.map((r) => [...r]), UtlU2 = UtU2.map((r) => [...r]), Utlx1 = [...Utx1], Utlx2 = [...Utx2];
  if (!forcet) { Utl[2] = ncrit; UtlU1[2] = [0, 0, 0, 0]; UtlU2[2] = [0, 0, 0, 0]; Utlx1[2] = 0; Utlx2[2] = 0; }
  const Utt = [...Ut], UttU1 = UtU1.map((r) => [...r]), UttU2 = UtU2.map((r) => [...r]), Uttx1 = [...Utx1], Uttx2 = [...Utx2];
  const pt = { ...p0, wake: false, simi: false, turb: true }, pl = { ...p0, wake: false, simi: false, turb: false };
  const [cttr, cttrU] = getCttr(Ut, pt);
  Utt[2] = cttr;
  const rowTimes = (row, Mx) => [0, 1, 2, 3].map((c) => row[0] * Mx[0][c] + row[1] * Mx[1][c] + row[2] * Mx[2][c] + row[3] * Mx[3][c]);
  UttU1[2] = rowTimes(cttrU, UtU1); UttU2[2] = rowTimes(cttrU, UtU2);
  Uttx1[2] = dot(cttrU, Utx1); Uttx2[2] = dot(cttrU, Utx2);
  const L = residualStation(pl, [x1, xt], U1, Utl, aux), T = residualStation(pt, [xt, x2], Utt, U2, aux);
  if (forcet) { L.R[2] = 0; L.R_U[2] = Z8(); }
  const R = [0, 1, 2].map((k) => L.R[k] + T.R[k]), R_U = [], R_x = [];
  for (let k = 0; k < 3; k++) {
    const lU1 = L.R_U[k].slice(0, 4), lUt = L.R_U[k].slice(4), tUt = T.R_U[k].slice(0, 4), tU2 = T.R_U[k].slice(4);
    const sx = L.R_x[k][1] + T.R_x[k][0];
    const a = comb(1, lU1, 1, rowTimes(lUt, UtlU1), sx, xtU.slice(0, 4), 1, rowTimes(tUt, UttU1));
    const b = comb(1, rowTimes(lUt, UtlU2), sx, xtU.slice(4), 1, rowTimes(tUt, UttU2), 1, tU2);
    R_U.push([...a, ...b]);
    R_x.push([L.R_x[k][0] + sx * xtx1 + dot(lUt, Utlx1) + dot(tUt, Uttx1), T.R_x[k][1] + sx * xtx2 + dot(lUt, Utlx2) + dot(tUt, Uttx2)]);
  }
  for (const v of R) if (!Number.isFinite(v)) throw new Error("Transition residual is not finite");
  return { R, R_U, R_x, xt };
}

// mfoil stagnation_state: the first two states extrapolated to the stagnation point (ue = K x there).
// Returns Ust, Ust_U (4 rows of 8), Ust_x (4 rows of 2) and xst.
export function stagnationState(U1, U2, x) {
  const x1 = x[0], x2 = x[1], dx = x2 - x1, dxx = [-1, 1], rx = x2 / x1, rxx = [-rx / x1, 1 / x1];
  const w1 = x2 / dx, w1x = [-w1 / dx * dxx[0], -w1 / dx * dxx[1] + 1 / dx];
  const w2 = -x1 / dx, w2x = [-w2 / dx * dxx[0] - 1 / dx, -w2 / dx * dxx[1]];
  const Ust = [0, 1, 2, 3].map((k) => U1[k] * w1 + U2[k] * w2);
  const wk1 = rx / dx, wk1x = [rxx[0] / dx - wk1 / dx * dxx[0], rxx[1] / dx - wk1 / dx * dxx[1]];
  const wk2 = -1 / (rx * dx), wk2x = [-wk2 * (rxx[0] / rx + dxx[0] / dx), -wk2 * (rxx[1] / rx + dxx[1] / dx)];
  const K = wk1 * U1[3] + wk2 * U2[3], Kx = [U1[3] * wk1x[0] + U2[3] * wk2x[0], U1[3] * wk1x[1] + U2[3] * wk2x[1]];
  const xst = 1e-6;
  Ust[3] = K * xst;
  const Ust_U = [], Ust_x = [];
  for (let k = 0; k < 3; k++) {
    const row = Z8(); row[k] = w1; row[4 + k] = w2; Ust_U.push(row);
    Ust_x.push([U1[k] * w1x[0] + U2[k] * w2x[0], U1[k] * w1x[1] + U2[k] * w2x[1]]);
  }
  Ust_U.push([0, 0, 0, wk1 * xst, 0, 0, 0, wk2 * xst]);
  Ust_x.push([Kx[0] * xst, Kx[1] * xst]);
  return { Ust, Ust_U, Ust_x, xst };
}

// mfoil thwaites_init: Thwaites' momentum thickness for stagnation-point flow ue = K x; H = 2.2.
export function thwaitesInit(K, nu) { const th = Math.sqrt(0.45 * nu / (6 * K)); return [th, 2.2 * th]; }

// mfoil wake_sys: the first wake station from the two trailing-edge states. Ul, Uu, Uw are the lower,
// upper and first-wake states; turbl, turbu say whether the trailing-edge stations are turbulent.
// R_U is three rows of 12: [d/dUl, d/dUu, d/dUw].
export function wakeSys(p0, Ul, Uu, Uw, turbl, turbu, hTE) {
  const p = { ...p0, turb: true, wake: false };
  let ctl, ctlU, ctu, ctuU;
  if (turbl) { ctl = Ul[2]; ctlU = [0, 0, 1, 0]; } else [ctl, ctlU] = getCttr(Ul, p);
  if (turbu) { ctu = Uu[2]; ctuU = [0, 0, 1, 0]; } else [ctu, ctuU] = getCttr(Uu, p);
  const thsum = Ul[0] + Uu[0], ctw = (ctl * Ul[0] + ctu * Uu[0]) / thsum;
  const ctwUl = comb(Ul[0] / thsum, ctlU), ctwUu = comb(Uu[0] / thsum, ctuU);
  ctwUl[0] += (ctl - ctw) / thsum; ctwUu[0] += (ctu - ctw) / thsum;
  const R = [Uw[0] - (Ul[0] + Uu[0]), Uw[1] - (Ul[1] + Uu[1] + hTE), Uw[2] - ctw];
  const R_U = [
    [-1, 0, 0, 0, -1, 0, 0, 0, 1, 0, 0, 0],
    [0, -1, 0, 0, 0, -1, 0, 0, 0, 1, 0, 0],
    [...comb(-1, ctwUl), ...comb(-1, ctwUu), 0, 0, 1, 0],
  ];
  return { R, R_U };
}

export { teInfo };
