// Boundary-layer closure relations with their derivatives.
//
// Ported from mfoil.m (version '2026-02-17'), Copyright (C) 2025 Krzysztof J. Fidkowski, MIT licence
// (see NOTICE). The state at a station is U = [theta, delta*, sa, ue]: momentum thickness, displacement
// thickness, amplification factor (laminar) or sqrt(ctau) (turbulent), edge velocity. Every function
// returns [value, d(value)/dU] with the derivative a 4-vector, unless it says otherwise. `param` carries
// the flags wake, turb, simi and the constants set in `defaultParam` and by `initThermo`.

// c1 v1 + c2 v2 + ... for vectors of one length (a missing vector counts as zero)
export function comb(...cv) {
  let n = 0;
  for (let i = 1; i < cv.length; i += 2) if (cv[i]) { n = cv[i].length; break; }
  const out = new Array(n).fill(0);
  for (let i = 0; i < cv.length; i += 2) { const c = cv[i], v = cv[i + 1]; if (!v || c === 0) continue; for (let k = 0; k < n; k++) out[k] += c * v[k]; }
  return out;
}
const Z = () => [0, 0, 0, 0];

export function defaultParam() {
  return {
    rtol: 1e-10, niglob: 50,
    ncrit: 9.0, Cuq: 1.0, Dlr: 0.9, SlagK: 5.6, CtauC: 1.8, CtauE: 3.3, GA: 6.7, GB: 0.75, GC: 18.0,
    Minf: 0, Vinf: 0, muinf: 0, mu0: 0, rho0: 1, H0: 0, Tsrat: 0.35, gam: 1.4, KTb: 1, KTl: 0, cps: 0,
    simi: false, turb: false, wake: false,
  };
}

// mfoil get_cp: pressure coefficient from speed (Karman-Tsien corrected). Returns [cp, dcp/du], scalars.
export function getCp(u, p) {
  let cp = 1 - (u / p.Vinf) ** 2, cpu = -2 * u / (p.Vinf * p.Vinf);
  if (p.Minf > 0) {
    const l = p.KTl, b = p.KTb, den = b + 0.5 * l * (1 + b) * cp, dc = 0.5 * l * (1 + b);
    cp = cp / den; cpu = cpu * (1 - cp * dc) / den;
  }
  return [cp, cpu];
}

// mfoil get_uk: Karman-Tsien corrected speed. Returns [uk, duk/du], scalars.
export function getUk(u, p) {
  if (p.Minf > 0) {
    const l = p.KTl, V = p.Vinf, den = 1 - l * (u / V) ** 2, denu = -2 * l * u / (V * V), uk = u * (1 - l) / den;
    return [uk, (1 - l) / den - (uk / den) * denu];
  }
  return [u, 1];
}

// mfoil get_Mach2: squared edge Mach number.
export function getMach2(U, p) {
  if (p.Minf > 0) {
    const [uk, uku] = getUk(U[3], p), c2 = (p.gam - 1) * (p.H0 - 0.5 * uk * uk), c2uk = (p.gam - 1) * (-uk);
    const M2 = uk * uk / c2, M2uk = 2 * uk / c2 - M2 / c2 * c2uk;
    return [M2, [0, 0, 0, M2uk * uku]];
  }
  return [0, Z()];
}

// mfoil get_H: shape parameter delta*/theta.
export function getH(U) { const H = U[1] / U[0]; return [H, [-H / U[0], 1 / U[0], 0, 0]]; }

// mfoil get_Hw: wake-gap shape parameter wgap/theta.
export function getHw(U, wgap) { const Hw = wgap / U[0]; return [Hw, [-Hw / U[0], 0, 0, 0]]; }

// mfoil get_Hk: kinematic shape parameter.
export function getHk(U, p) {
  const [H, HU] = getH(U);
  if (p.Minf > 0) {
    const [M2, M2U] = getMach2(U, p), den = 1 + 0.113 * M2, Hk = (H - 0.29 * M2) / den;
    return [Hk, comb(1 / den, HU, -0.29 / den, M2U, -Hk / den * 0.113, M2U)];
  }
  return [H, HU];
}

// the Hk floor used by several relations: 1.00005 in the wake, 1.05 elsewhere
function limitHk(Hk, HkU, p) {
  if (p.wake && Hk < 1.00005) return [1.00005, Z()];
  if (!p.wake && Hk < 1.05) return [1.05, Z()];
  return [Hk, HkU];
}

// mfoil get_rho: density.
export function getRho(U, p) {
  if (p.Minf > 0) {
    const [M2, M2U] = getMach2(U, p), gmi = p.gam - 1, den = 1 + 0.5 * gmi * M2, rho = p.rho0 / den ** (1 / gmi);
    return [rho, comb((-1 / gmi) * rho / den * 0.5 * gmi, M2U)];
  }
  return [p.rho0, Z()];
}

// mfoil get_Ret: Reynolds number on the momentum thickness.
export function getRet(U, p) {
  if (p.Minf > 0) {
    const [M2, M2U] = getMach2(U, p), [uk, uku] = getUk(U[3], p), gmi = p.gam - 1, Ts = p.Tsrat;
    const Tr = 1 - 0.5 * uk * uk / p.H0, Truk = -uk / p.H0;
    const f = Tr ** 1.5 * (1 + Ts) / (Tr + Ts), fTr = 1.5 * f / Tr - f / (Tr + Ts);
    const mu = p.mu0 * f, muuk = p.mu0 * fTr * Truk, den = 1 + 0.5 * gmi * M2;
    const rho = p.rho0 / den ** (1 / gmi), rhoU = comb((-1 / gmi) * rho / den * 0.5 * gmi, M2U);
    const Ret = rho * uk * U[0] / mu;
    const RetU = comb(uk * U[0] / mu, rhoU);
    RetU[3] += (rho * U[0] / mu - Ret / mu * muuk) * uku;
    RetU[0] += rho * uk / mu;
    return [Ret, RetU];
  }
  return [p.rho0 * U[0] * U[3] / p.mu0, [p.rho0 * U[3] / p.mu0, 0, 0, p.rho0 * U[0] / p.mu0]];
}

// mfoil get_Hs: kinetic-energy shape parameter H*.
export function getHs(U, p) {
  let [Hk, HkU] = getHk(U, p);
  [Hk, HkU] = limitHk(Hk, HkU, p);
  if (p.turb) {
    const Hsmin = 1.5, dHsinf = 0.015, [Ret, RetU] = getRet(U, p);
    let Ho = 4, HoU = Z();
    if (Ret > 400) { Ho = 3 + 400 / Ret; HoU = comb(-400 / (Ret * Ret), RetU); }
    let Reb = Ret, RebU = RetU;
    if (Ret < 200) { Reb = 200; RebU = Z(); }
    let Hs, HsU;
    if (Hk < Ho) {
      const Hr = (Ho - Hk) / (Ho - 1), HrU = comb(1 / (Ho - 1), HoU, -1 / (Ho - 1), HkU, -(Ho - Hk) / (Ho - 1) ** 2, HoU);
      const aa = (2 - Hsmin - 4 / Reb) * Hr * Hr, aaU = comb(4 / (Reb * Reb) * Hr * Hr, RebU, (2 - Hsmin - 4 / Reb) * 2 * Hr, HrU);
      Hs = Hsmin + 4 / Reb + aa * 1.5 / (Hk + 0.5);
      HsU = comb(-4 / (Reb * Reb), RebU, 1.5 / (Hk + 0.5), aaU, -aa * 1.5 / (Hk + 0.5) ** 2, HkU);
    } else {
      const lrb = Math.log(Reb), lrbU = comb(1 / Reb, RebU);
      const aa = Hk - Ho + 4 / lrb, aaU = comb(1, HkU, -1, HoU, -4 / (lrb * lrb), lrbU);
      const bb = 0.007 * lrb / (aa * aa) + dHsinf / Hk, bbU = comb(0.007 / (aa * aa), lrbU, -0.007 * 2 * lrb / aa ** 3, aaU, -dHsinf / (Hk * Hk), HkU);
      Hs = Hsmin + 4 / Reb + (Hk - Ho) ** 2 * bb;
      HsU = comb(-4 / (Reb * Reb), RebU, 2 * (Hk - Ho) * bb, HkU, -2 * (Hk - Ho) * bb, HoU, (Hk - Ho) ** 2, bbU);
    }
    const [M2, M2U] = getMach2(U, p), den = 1 + 0.014 * M2;
    Hs = (Hs + 0.028 * M2) / den;
    HsU = comb(1 / den, HsU, 0.028 / den, M2U, -Hs / den * 0.014, M2U);
    return [Hs, HsU];
  }
  const a = Hk - 4.35;
  let Hs, HsHk;
  if (Hk < 4.35) {
    const num = 0.0111 * a * a - 0.0278 * a ** 3;
    Hs = num / (Hk + 1) + 1.528 - 0.0002 * (a * Hk) ** 2;
    HsHk = (0.0111 * 2 * a - 0.0278 * 3 * a * a) / (Hk + 1) - num / (Hk + 1) ** 2 - 0.0002 * 2 * a * Hk * (Hk + a);
  } else {
    Hs = 0.015 * a * a / Hk + 1.528;
    HsHk = 0.015 * 2 * a / Hk - 0.015 * a * a / (Hk * Hk);
  }
  return [Hs, comb(HsHk, HkU)];
}

// mfoil get_Hss: density shape parameter.
export function getHss(U, p) {
  const [M2, M2U] = getMach2(U, p), [Hk, HkU] = getHk(U, p), num = 0.064 / (Hk - 0.8) + 0.251;
  return [M2 * num, comb(num, M2U, M2 * (-0.064 / (Hk - 0.8) ** 2), HkU)];
}

// mfoil get_de: boundary-layer thickness measure.
export function getDe(U, p) {
  const [Hk, HkU] = getHk(U, p), aa = 3.15 + 1.72 / (Hk - 1), aaU = comb(-1.72 / (Hk - 1) ** 2, HkU);
  let de = U[0] * aa + U[1], deU = comb(U[0], aaU);
  deU[0] += aa; deU[1] += 1;
  const dmx = 12.0;
  if (de > dmx * U[0]) { de = dmx * U[0]; deU = [dmx, 0, 0, 0]; }
  return [de, deU];
}

// mfoil get_Us: normalised wall slip velocity.
export function getUs(U, p) {
  const [Hs, HsU] = getHs(U, p), [H, HU] = getH(U);
  let [Hk, HkU] = getHk(U, p);
  [Hk, HkU] = limitHk(Hk, HkU, p);
  const bi = 1 / p.GB;
  let Us = 0.5 * Hs * (1 - bi * (Hk - 1) / H);
  let UsU = comb(0.5 * (1 - bi * (Hk - 1) / H), HsU, 0.5 * Hs * (-bi / H), HkU, 0.5 * Hs * bi * (Hk - 1) / (H * H), HU);
  if (!p.wake && Us > 0.95) { Us = 0.98; UsU = Z(); }
  if (p.wake && Us > 0.99995) { Us = 0.99995; UsU = Z(); }
  return [Us, UsU];
}

// mfoil get_cf: skin friction coefficient.
export function getCf(U, p) {
  if (p.wake) return [0, Z()];
  const [Hk, HkU] = getHk(U, p), [Ret, RetU] = getRet(U, p);
  if (p.turb) {
    const [M2, M2U] = getMach2(U, p), Fc = Math.sqrt(1 + 0.5 * (p.gam - 1) * M2), FcU = comb(0.5 / Fc * 0.5 * (p.gam - 1), M2U);
    let aa = -1.33 * Hk, aaU = comb(-1.33, HkU);
    if (aa < -17) { aa = -20 + 3 * Math.exp((aa + 17) / 3); aaU = comb((aa + 20) / 3, aaU); }
    let bb = Math.log(Ret / Fc), bbU = comb(1 / Ret, RetU, -1 / Fc, FcU);
    if (bb < 3) { bb = 3; bbU = Z(); }
    bb /= Math.LN10; bbU = comb(1 / Math.LN10, bbU);
    const cc = -1.74 - 0.31 * Hk, ccU = comb(-0.31, HkU);
    const dd = Math.tanh(4.0 - Hk / 0.875), ddU = comb((1 - dd * dd) * (-1 / 0.875), HkU);
    const cf0 = 0.3 * Math.exp(aa) * bb ** cc;
    const cf0U = comb(cf0, aaU, 0.3 * Math.exp(aa) * cc * bb ** (cc - 1), bbU, cf0 * Math.log(bb), ccU);
    const cf = (cf0 + 1.1e-4 * (dd - 1)) / Fc;
    return [cf, comb(1 / Fc, cf0U, 1.1e-4 / Fc, ddU, -cf / Fc, FcU)];
  }
  const [num, numHk] = lamCfNum(Hk);
  return [num / Ret, comb(numHk / Ret, HkU, -num / (Ret * Ret), RetU)];
}
function lamCfNum(Hk) {
  if (Hk < 5.5) return [0.0727 * (5.5 - Hk) ** 3 / (Hk + 1) - 0.07, 0.0727 * (3 * (5.5 - Hk) ** 2 / (Hk + 1) * (-1) - (5.5 - Hk) ** 3 / (Hk + 1) ** 2)];
  return [0.015 * (1 - 1 / (Hk - 4.5)) ** 2 - 0.07, 0.015 * 2 * (1 - 1 / (Hk - 4.5)) / (Hk - 4.5) ** 2];
}

// mfoil get_cfxt: cf x / theta. Returns [value, d/dU, d/dx].
export function getCfxt(U, x, p) {
  const [cf, cfU] = getCf(U, p), v = cf * x / U[0], vU = comb(x / U[0], cfU);
  vU[0] -= v / U[0];
  return [v, vU, cf / U[0]];
}

// laminar dissipation numerator and its Hk derivative (shared by get_cDi_lam)
function lamCdNum(Hk) {
  if (Hk < 4) return [0.00205 * (4 - Hk) ** 5.5 + 0.207, 0.00205 * 5.5 * (4 - Hk) ** 4.5 * (-1)];
  const h = Hk - 4, q = 1 + 0.02 * h * h;
  return [-0.0016 * h * h / q + 0.207, -0.0016 * (2 * h / q - h * h / (q * q) * 0.02 * 2 * h)];
}

// mfoil get_cDi_lam: laminar dissipation function.
export function getCDiLam(U, p) {
  const [Hk, HkU] = getHk(U, p), [Ret, RetU] = getRet(U, p), [num, numHk] = lamCdNum(Hk);
  return [num / Ret, comb(numHk / Ret, HkU, -num / (Ret * Ret), RetU)];
}

// mfoil get_cDi_lamwake: laminar wake dissipation function.
export function getCDiLamwake(U, p0) {
  const p = { ...p0, turb: false };
  const [Hk, HkU] = getHk(U, p), [Hs, HsU] = getHs(U, p), [Ret, RetU] = getRet(U, p);
  const HsRet = Hs * Ret, HsRetU = comb(Ret, HsU, Hs, RetU);
  const num = 2 * 1.1 * (1 - 1 / Hk) ** 2 * (1 / Hk);
  const numHk = 2 * 1.1 * (2 * (1 - 1 / Hk) * (1 / (Hk * Hk)) * (1 / Hk) + (1 - 1 / Hk) ** 2 * (-1 / (Hk * Hk)));
  return [num / HsRet, comb(numHk / HsRet, HkU, -num / (HsRet * HsRet), HsRetU)];
}

// mfoil get_cDi_turbwall: turbulent wall contribution to the dissipation function.
export function getCDiTurbwall(U, p) {
  if (p.wake) return [0, Z()];
  const [cf, cfU] = getCf(U, p), [Hk, HkU] = getHk(U, p), [Hs, HsU] = getHs(U, p), [Us, UsU] = getUs(U, p), [Ret, RetU] = getRet(U, p);
  const lr = Math.log(Ret), lrU = comb(1 / Ret, RetU), Hmin = 1 + 2.1 / lr, HminU = comb(-2.1 / (lr * lr), lrU);
  const aa = Math.tanh((Hk - 1) / (Hmin - 1)), fac = 0.5 + 0.5 * aa;
  const facU = comb(0.5 * (1 - aa * aa) / (Hmin - 1), HkU, -0.5 * (1 - aa * aa) * (Hk - 1) / (Hmin - 1) ** 2, HminU);
  const cDi = 0.5 * cf * Us * (2 / Hs) * fac;
  return [cDi, comb(Us / Hs * fac, cfU, cf / Hs * fac, UsU, -cDi / Hs, HsU, cf * Us / Hs, facU)];
}

// mfoil get_cDi_outer: turbulent outer-layer contribution.
export function getCDiOuter(U, p) {
  if (!p.turb) return [0, Z()];
  const [Hs, HsU] = getHs(U, p), [Us, UsU] = getUs(U, p), ct = U[2] * U[2];
  const cDi = ct * (0.995 - Us) * 2 / Hs, cDiU = comb(-ct * 2 / Hs, UsU, -ct * (0.995 - Us) * 2 / (Hs * Hs), HsU);
  cDiU[2] += 2 * U[2] * (0.995 - Us) * 2 / Hs;
  return [cDi, cDiU];
}

// mfoil get_cDi_lamstress: laminar stress contribution.
export function getCDiLamstress(U, p) {
  const [Hs, HsU] = getHs(U, p), [Us, UsU] = getUs(U, p), [Ret, RetU] = getRet(U, p);
  const HsRet = Hs * Ret, HsRetU = comb(Ret, HsU, Hs, RetU);
  const num = 0.15 * (0.995 - Us) ** 2 * 2, numUs = 0.15 * 2 * (0.995 - Us) * (-1) * 2;
  return [num / HsRet, comb(numUs / HsRet, UsU, -num / (HsRet * HsRet), HsRetU)];
}

// mfoil get_cDi: dissipation function 2 cD / H*.
export function getCDi(U, p) {
  if (!p.turb) return getCDiLam(U, p);
  let cDi = 0, cDiU = Z(), cDil, cDilU;
  if (!p.wake) {
    const [c0, c0U] = getCDiTurbwall(U, p);
    cDi += c0; cDiU = comb(1, cDiU, 1, c0U);
    [cDil, cDilU] = getCDiLam(U, p);
  } else [cDil, cDilU] = getCDiLamwake(U, p);
  let [c0, c0U] = getCDiOuter(U, p);
  cDi += c0; cDiU = comb(1, cDiU, 1, c0U);
  [c0, c0U] = getCDiLamstress(U, p);
  cDi += c0; cDiU = comb(1, cDiU, 1, c0U);
  if (cDil > cDi) { cDi = cDil; cDiU = cDilU; }
  if (p.wake) { cDi *= 2; cDiU = comb(2, cDiU); }
  return [cDi, cDiU];
}

// mfoil get_cDixt: cDi x / theta. Returns [value, d/dU, d/dx].
export function getCDixt(U, x, p) {
  const [cDi, cDiU] = getCDi(U, p), v = cDi * x / U[0], vU = comb(x / U[0], cDiU);
  vU[0] -= v / U[0];
  return [v, vU, cDi / U[0]];
}

// mfoil get_cteq: root of the equilibrium shear stress coefficient.
export function getCteq(U, p) {
  const CC = 0.5 / (p.GA * p.GA * p.GB), C = p.GC;
  let [Hk, HkU] = getHk(U, p);
  const [Hs, HsU] = getHs(U, p), [H, HU] = getH(U), [Ret, RetU] = getRet(U, p), [Us, UsU] = getUs(U, p);
  let Hkc, HkcU;
  if (p.wake) {
    if (Hk < 1.00005) { Hk = 1.00005; HkU = Z(); }
    Hkc = Hk - 1; HkcU = HkU;
  } else {
    if (Hk < 1.05) { Hk = 1.05; HkU = Z(); }
    Hkc = Hk - 1 - C / Ret; HkcU = comb(1, HkU, C / (Ret * Ret), RetU);
    if (Hkc < 0.01) { Hkc = 0.01; HkcU = Z(); }
  }
  const num = CC * Hs * (Hk - 1) * Hkc * Hkc;
  const numU = comb(CC * (Hk - 1) * Hkc * Hkc, HsU, CC * Hs * Hkc * Hkc, HkU, CC * Hs * (Hk - 1) * 2 * Hkc, HkcU);
  const den = (1 - Us) * H * Hk * Hk;
  const denU = comb(-H * Hk * Hk, UsU, (1 - Us) * Hk * Hk, HU, (1 - Us) * H * 2 * Hk, HkU);
  const cteq = Math.sqrt(num / den);
  return [cteq, comb(0.5 / cteq / den, numU, -0.5 / cteq * num / (den * den), denU)];
}

// mfoil get_cttr: root of the shear stress coefficient at transition.
export function getCttr(U, p0) {
  const p = { ...p0, wake: false };
  const [cteq, cteqU] = getCteq(U, p);
  let [Hk, HkU] = getHk(U, p);
  if (Hk < 1.05) { Hk = 1.05; HkU = Z(); }
  const c = p.CtauC * Math.exp(-p.CtauE / (Hk - 1)), cU = comb(c * p.CtauE / (Hk - 1) ** 2, HkU);
  return [c * cteq, comb(cteq, cU, c, cteqU)];
}

// mfoil get_uq: equilibrium (1/ue) due/dx. The arguments and the derivative are 8-vectors (two states).
export function getUq(ds, dsU, cf, cfU, Hk, HkU, Ret, RetU, p) {
  const beta = p.GB;
  let A = p.GA, C = p.GC;
  if (p.wake) { A *= p.Dlr; C = 0; }
  if (p.wake && Hk < 1.00005) { Hk = 1.00005; HkU = comb(0, HkU); }
  if (!p.wake && Hk < 1.05) { Hk = 1.05; HkU = comb(0, HkU); }
  let Hkc = Hk - 1 - C / Ret, HkcU = comb(1, HkU, C / (Ret * Ret), RetU);
  if (Hkc < 0.01) { Hkc = 0.01; HkcU = comb(0, HkcU); }
  const q = Hkc / (A * Hk), ut = 0.5 * cf - q * q;
  const utU = comb(0.5, cfU, -2 * q / (A * Hk), HkcU, 2 * q * Hkc / (A * Hk * Hk), HkU);
  const uq = ut / (beta * ds);
  return [uq, comb(1 / (beta * ds), utU, -uq / ds, dsU)];
}

// mfoil get_damp: amplification rate dn/dx.
export function getDamp(U, p) {
  let [Hk, HkU] = getHk(U, p);
  const [Ret, RetU] = getRet(U, p), th = U[0];
  if (Hk < 1.05) { Hk = 1.05; HkU = Z(); }
  const Hmi = 1 / (Hk - 1), HmiU = comb(-Hmi * Hmi, HkU);
  const aa = 2.492 * Hmi ** 0.43, aaU = comb(0.43 * aa / Hmi, HmiU);
  const bb = Math.tanh(14 * Hmi - 9.24), bbU = comb((1 - bb * bb) * 14, HmiU);
  const lrc = aa + 0.7 * (bb + 1), lrcU = comb(1, aaU, 0.7, bbU);
  const lr = Math.log(Ret) / Math.LN10, lrU = comb(1 / Ret / Math.LN10, RetU), dl = 0.1;
  let damp = 0, dampU = Z();
  if (lr >= lrc - dl) {
    const rn = (lr - (lrc - dl)) / (2 * dl), rnU = comb(1 / (2 * dl), lrU, -1 / (2 * dl), lrcU);
    let rf, rfU;
    if (rn >= 1) { rf = 1; rfU = Z(); } else { rf = 3 * rn * rn - 2 * rn ** 3; rfU = comb(6 * rn - 6 * rn * rn, rnU); }
    const ar = 3.87 * Hmi - 2.52, arU = comb(3.87, HmiU), ex = Math.exp(-ar * ar), exU = comb(ex * (-2 * ar), arU);
    const da = 0.028 * (Hk - 1) - 0.0345 * ex, daU = comb(0.028, HkU, -0.0345, exU);
    const af = -0.05 + 2.7 * Hmi - 5.5 * Hmi * Hmi + 3 * Hmi ** 3 + 0.1 * Math.exp(-20 * Hmi);
    // mfoil has -1 exp(-20 Hmi) here; the derivative of 0.1 exp(-20 Hmi) is -2 exp(-20 Hmi). Only the
    // Jacobian differs (found by the finite-difference check), so a converged solution is the same.
    const afU = comb(2.7 - 11 * Hmi + 9 * Hmi * Hmi - 2 * Math.exp(-20 * Hmi), HmiU);
    damp = rf * af * da / th;
    dampU = comb(af * da / th, rfU, rf * da / th, afU, rf * af / th, daU);
    dampU[0] -= damp / th;
  }
  // extra amplification so that dn/dx > 0 near ncrit
  const Cea = 5, nx = Cea * (U[2] - p.ncrit), tnh = Math.tanh(nx), eex = 1 + tnh, ed = eex * 0.001 / th;
  dampU[2] += (1 - tnh * tnh) * Cea * 0.001 / th;
  dampU[0] -= ed / th;
  return [damp + ed, dampU];
}

// mfoil get_upw: local upwinding factor from two states. The derivative is an 8-vector [d/dU1, d/dU2].
export function getUpw(U1, U2, p) {
  const [Hk1, Hk1U] = getHk(U1, p), [Hk2, Hk2U] = getHk(U2, p), Hut = 1.0, C = p.wake ? 1.0 : 5.0;
  const Huc = C * Hut / (Hk2 * Hk2), HucU = [0, 0, 0, 0, ...comb(-2 * Huc / Hk2, Hk2U)];
  const aa = (Hk2 - 1) / (Hk1 - 1), la = Math.log(Math.sign(aa) * aa);
  const laU = [...comb(-1 / (Hk1 - 1), Hk1U), ...comb(1 / (Hk2 - 1), Hk2U)];
  let Hls = la * la, HlsU = comb(2 * la, laU);
  if (Hls > 15) { Hls = 15; HlsU = comb(0, HlsU); }
  const e = Math.exp(-Hls * Huc);
  return [1 - 0.5 * e, comb(0.5 * e * Huc, HlsU, 0.5 * e * Hls, HucU)];
}

// mfoil upwind: (1 - upw) f1 + upw f2, with the 8-vector derivative. upwU may be 0 (a fixed factor).
export function upwind(upw, upwU, f1, f1U, f2, f2U) {
  const f = (1 - upw) * f1 + upw * f2, n = f1U.length, out = new Array(2 * n);
  for (let k = 0; k < n; k++) { out[k] = (1 - upw) * f1U[k]; out[n + k] = upw * f2U[k]; }
  if (upwU) for (let k = 0; k < 2 * n; k++) out[k] += (f2 - f1) * upwU[k];
  return [f, out];
}
