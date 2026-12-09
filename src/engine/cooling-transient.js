/* =====================================================================
   COOLING TRANSIENT: the pack's temperature through the whole mission,
   for each way of cooling it (CHG-065, analysis only)
   =====================================================================
   WHAT THIS IS
   The sizer's thermal check (battery-thermal.js) takes ONE lumped hover step
   and a steady cruise balance. It does not follow the cells through climb,
   cruise and descent, and it has one generic cooling loop. This module runs
   the mission second by second, on the sizer's own segment powers and times,
   for six ways of cooling the pack, and says what each one does: the cells'
   peak temperature, the spread from the first cell a coolant reaches to the
   last, the heat each takes out, what it weighs and what it costs to run.

   It is ANALYSIS ONLY. Nothing here feeds back into the sizing: MTOW, the
   pack and the BTMS mass the sizer books are unchanged. Coupling a chosen
   cooling system back into the sizing is a later change of its own (decided
   by the user, 2026-12-08).

   THE MODEL
   One representative cell per station along a coolant path. A path is a row
   of cells the same stream of air, coolant or oil passes in turn; the pack is
   Ncells / n of those paths in parallel, each carrying its share of the flow.
     cell:     m cp dT/dt = q - Q_out,   q = I_cell^2 R          (Joule heat)
     I_cell = 1000 P / (Ns V_cell) / Np   (the sizer's own current, engine
              l.2290-2291, so the heat is the heat the sizer's C-rate implies)
     Q_out = (T - T_f) / (R_in + R_out)
     R_in  = 1 / (8 pi k_r L): mean-to-surface of a cylinder with uniform heat
             generation (T_mean - T_s = q'''r^2/8k, with q''' = q/(pi r^2 L)).
             The centre runs q/(4 pi k_r L) above the can.
     fluid:    quasi-steady along the path, T_out = T_in + Q / (m_dot cp),
               with the station seeing its mean, T_in + Q/(2 m_dot cp).
     PCM:      an enthalpy node per cell (its share of composite), latent heat
               spread over the melting range.
   The reversible (entropic) heat is left out: no dU/dT for this chemistry was
   found (RESEARCH-cooling.md gap 5). So is the rise of R as the cell empties
   or cools, and every motor and inverter loss (F-13: the sizer's hover power
   is shaft power over figure of merit, so the current, and the heat with its
   square, are low by the drive chain's losses).

   SOURCES (all in AUDIT/CHANGE-CONTROL.md CHG-065; tags as in the panel)
   - Cell: PACK_CELL (Molicel P50B datasheet). cp 911 J/kgK and through-plane
     k 1.35 W/mK: 21700 NMC/Si-graphite, Steinhardt et al., J. Power Sources
     (2022) meta-analysis, Tables 6 and 9. Whole-cell radial k 0.20 W/mK:
     Drake et al., J. Power Sources 252:298 (2014), Table 1 (LFP 18650), the
     low bound.
   - Air across the cells: Zukauskas (1972) tube-bank correlation, constants
     as tabulated in Incropera, Fundamentals of Heat and Mass Transfer, 7th
     ed., Table 7.5 (secondhand: not read directly; see FORMULA / SOURCE).
   - Liquid side ribbon: per-cell path R = TIM + wall + 1/(hS), laminar
     Sieder-Tate h (Liang et al., IEEE Trans. Transp. Electrif. 2025, Eqs
     17-18). Gap filler k 5 W/mK (Martellucci et al., Batteries 12(3):107,
     2026). 50 % ethylene glycol: Yang et al., Batteries 12(5):170 (2026).
   - Immersion: measured h 150-350 W/m2K on an 18650 in dielectric oil
     (Camilleri & Meignen-Viaud, Energies 16(23):7725, 2023).
   - PCM: Rubitherm RT44HC datasheet (melt 41-44 C, 250 kJ/kg over 35-50 C).
     Composite latent heat in proportion to the PCM's mass fraction (Bulk et
     al., NREL, J. Therm. Sci. 31, 2022).
   ===================================================================== */
import { PACK_CELL } from "./battery-thermal.js";

/* The cell's thermal properties. The datasheet gives none of them. */
export const CELL_THERMAL = Object.freeze({
  cpJkgK: 911,        // 21700 NMC/Si-graphite, Steinhardt 2022 Table 6 No. 12 (911 +/- 28)
  krWmK: 1.35,        // same cell, through-plane, Steinhardt 2022 Table 9 No. 27 (1.352 +/- 0.21)
  krLowWmK: 0.20,     // whole-cell radial, LFP 18650, Drake 2014 Table 1 (0.20 +/- 0.01): the low bound
  rEolFactor: 34.0 / 21.5, // DCIR growth to end of life, Bills et al. 2023 data, cell VAH17 (cycle 1 -> 970)
});

/* Fluids, at about 35 C. Air: textbook values (Incropera Table A.4,
   interpolated, not re-read). Glycol: Yang 2026 Sec 3 (50 % EG); its
   viscosity is not in the sources read and is a textbook value. */
export const FLUIDS = Object.freeze({
  air:    { rho: 1.15, cp: 1007, k: 0.0268, mu: 1.88e-5, Pr: 0.707 },
  glycol: { rho: 1071, cp: 3281, k: 0.384,  mu: 2.6e-3 },
  oil:    { rho: 840,  cp: 1804, k: 0.144 },  // Martellucci 2026 Iona (Table 4 density; Sec 5.1.2 says 910)
});

export const PCM = Object.freeze({
  name: "Rubitherm RT44HC",
  tSolidC: 41, tLiquidC: 44,   // melting range, datasheet
  latentJkg: 250e3,            // over 35-50 C incl. sensible, datasheet (+/- 7.5 %)
  cpJkgK: 2000, rho: 800,      // datasheet (0.82 solid / 0.77 liquid)
});

export const COOLING_TYPES = Object.freeze([
  { key: "none",      label: "No active cooling" },
  { key: "air",       label: "Forced air across the cells" },
  { key: "coldplate", label: "Liquid side ribbon (cold plate)" },
  { key: "immersion", label: "Dielectric immersion" },
  { key: "pcm",       label: "PCM composite (passive)" },
  { key: "hybrid",    label: "PCM sleeves + forced air" },
]);

/* Defaults. Each is a source's value or a DESIGN CHOICE, and says which. */
export const COOLING_DEFAULTS = Object.freeze({
  ambientC: 35,              // hot day, Chin et al. AIAA 2017 (NTRS 20170007959)
  limitC: 55,                // the sizer's cell limit (battery-thermal.js tCellMaxC)
  stations: 20,              // DESIGN: cells a coolant stream passes in turn
  air:       { gapMm: 3, gapVelocity: 5, staggered: true, rowLossF: 0.35, fanEta: 0.60 }, // DESIGN; fan eta 0.60 Yang 2026 Eq 33; rowLossF ESTIMATE (see zukauskasNu note)
  coldplate: { arcDeg: 60, timMm: 0.5, timK: 5, timRho: 1100, wallMm: 0.4, chanMm: 1.6, velocity: 0.5, pumpEta: 0.5, sides: 2 }, // DESIGN; Liang 2025 walls 0.4, channel 1.6; TIM k, rho Martellucci 2026; one ribbon between two rows
  immersion: { h: 250, velocity: 0.05 },                              // h mid of Camilleri 2023's measured 150-350
  pcm:       { gapMm: 4, pcmMassFrac: 0.6, kEff: 3, rhoComposite: 900, hOuter: 5 }, // DESIGN (composite k and rho unverified)
  hybrid:    { sleeveMm: 2, gapVelocity: 5 },                         // DESIGN: same in-gap air speed as "air", so the PCM is the only difference
  missions: 1, turnaroundS: 900,   // DESIGN: back-to-back missions, recharged on the ground in between
  rejectKWPerKg: 0.83,             // heat-rejection hardware incl. plumbing, Link et al. EUCASS 2023 [secondhand]
});

const PI = Math.PI;

/* Zukauskas tube bank, Nu = C Re^m Pr^0.36, as Incropera Table 7.5 (N_L >= 20). */
export function zukauskasNu(Re, Pr, staggered, aspect = 1) {
  let C, m;
  if (Re < 100) { C = staggered ? 0.90 : 0.80; m = 0.40; }
  else if (Re < 1000) { C = 0.51; m = 0.50; }            // single cylinder band, as the table directs
  else if (Re < 2e5) { C = staggered ? (aspect < 2 ? 0.35 * aspect ** 0.2 : 0.40) : 0.27; m = staggered ? 0.60 : 0.63; }
  else { C = staggered ? 0.022 : 0.021; m = 0.84; }
  return C * Re ** m * Pr ** 0.36;
}

/* The mission the sizer flew, as segments of constant battery power. */
export function missionProfile(SR, { reserveFlown = false, missions = 1, turnaroundS = 900 } = {}) {
  const seg = (key, label, PkW, tS) => ({ key, label, PkW: +PkW || 0, tS: Math.max(0, +tS || 0) });
  const one = [
    seg("to", "Take-off hover", SR.Phov, SR.tto),
    seg("cl", "Climb", SR.Pcl, SR.tcl),
    seg("cr", "Cruise", SR.Pcr, SR.tcr),
    seg("dc", "Descent", SR.Pdc, SR.tdc),
  ];
  if (reserveFlown) one.push(seg("res", "Reserve (flown)", SR.Pres, SR.tres));
  one.push(seg("ld", "Landing hover", SR.Phov, SR.tld));
  /* On the ground between missions the pack is recharged with the energy the mission used, over the
     turnaround, so the charger's current heats the cells as the flight's did. */
  const usedKWh = one.reduce((a, x) => a + x.PkW * x.tS / 3600, 0);
  const out = [];
  for (let k = 0; k < Math.max(1, Math.round(missions)); k++) {
    if (k > 0) out.push(seg("gnd", "Ground: recharge", usedKWh * 3600 / turnaroundS, turnaroundS));
    out.push(...one.map((x) => ({ ...x, mission: k + 1 })));
  }
  return out;
}

/* Per-cell thermal paths for one cooling type: R_out (K/W) to the fluid,
   the fluid's heat capacity rate per path (W/K), and the PCM node if any. */
export function coolingPath(type, cfg, cell, pack) {
  const D = cell.diameterMm / 1000, L = cell.heightMm / 1000, can = PI * D * L;
  const n = cfg.stations, paths = pack.Ncells / n;
  if (type === "none") return { Rout: Infinity, Cdot: Infinity, paths, pcm: null, parasiticW: 0, massKg: 0 };
  if (type === "air" || type === "hybrid") {
    const a = cfg[type === "air" ? "air" : "hybrid"], f = FLUIDS.air;
    const Dout = type === "hybrid" ? D + 2 * cfg.hybrid.sleeveMm / 1000 : D;
    const gap = (type === "air" ? a.gapMm : cfg.air.gapMm) / 1000;
    const ST = Dout + gap, Vmax = a.gapVelocity, V = Vmax * (ST - Dout) / ST;
    const Re = f.rho * Vmax * Dout / f.mu, h = zukauskasNu(Re, f.Pr, cfg.air.staggered) * f.k / Dout;
    const Cdot = f.rho * V * ST * L * f.cp;               // one column of cells, face area S_T x L
    /* Pressure drop: n rows x f x rho Vmax^2 / 2. Zukauskas's f charts start at S_T/D = 1.25; packed cells sit
       below that, so f is a stated ESTIMATE (cfg.air.rowLossF), not a chart reading. */
    const dp = n * cfg.air.rowLossF * f.rho * Vmax * Vmax / 2, Vdot = V * ST * L * paths;
    const out = { Rout: 1 / (h * PI * Dout * L), Cdot, paths, h, Re, Vmax, Vface: V, dpPa: dp,
      parasiticW: dp * Vdot / cfg.air.fanEta, massKg: 0, pcm: null };
    if (type === "hybrid") { out.pcm = pcmNode(cfg, cell, D + 2 * cfg.hybrid.sleeveMm / 1000); out.massKg = out.pcm.m * pack.Ncells; }
    return out;
  }
  if (type === "coldplate") {
    const c = cfg.coldplate, g = FLUIDS.glycol, S = (c.arcDeg / 360) * can;
    const Dh = 2 * c.chanMm / 1000, Re = g.rho * c.velocity * Dh / g.mu, Pr = g.mu * g.cp / g.k;
    const pathL = n * (D + 0.5e-3);                        // the ribbon runs past n cells
    const Nu = Math.max(3.66, 1.86 * (Re * Pr * Dh / pathL) ** (1 / 3)); // Sieder-Tate, floored at fully developed
    const h = Nu * g.k / Dh;
    const Rout = (c.timMm / 1000) / (c.timK * S) + (c.wallMm / 1000) / (167 * S) + 1 / (h * S);
    const Achan = (c.chanMm / 1000) * (0.8 * L);              // channel gap x 0.8 L ribbon height
    const ribbons = paths / c.sides;                          // a ribbon runs between rows and cools the cells on each side
    const Cdot = g.rho * c.velocity * Achan * g.cp / c.sides; // each row gets its share of the ribbon's flow
    /* Laminar between parallel plates: f = 96/Re (Darcy), exact for fully developed flow. */
    const dp = (96 / Re) * (pathL / Dh) * g.rho * c.velocity ** 2 / 2, Vdot = c.velocity * Achan * ribbons;
    const ribbon = 2 * (c.wallMm / 1000) * 0.8 * L * pathL * 2700 * ribbons;      // two Al walls per ribbon
    const coolant = g.rho * Achan * pathL * ribbons * 2;                          // channels, x2 for manifolds and radiator (DESIGN)
    const tim = c.timRho * (c.timMm / 1000) * S * pack.Ncells;
    return { Rout, Cdot, paths, ribbons, h, Re, S, dpPa: dp, parasiticW: dp * Vdot / c.pumpEta,
      massKg: ribbon + coolant + tim, massParts: { ribbon, coolant, tim }, rejectHW: true, pcm: null };
  }
  if (type === "immersion") {
    const c = cfg.immersion, o = FLUIDS.oil;
    const Cdot = o.rho * c.velocity * (D + 2e-3) * L * o.cp;
    const fill = o.rho * (((D + 2e-3) ** 2) - PI * D * D / 4) * L * pack.Ncells;  // oil around every cell, 1 mm each side (DESIGN)
    return { Rout: 1 / (c.h * can), Cdot, paths, h: c.h, parasiticW: null, massKg: fill, rejectHW: true, pcm: null };
  }
  if (type === "pcm") {
    const node = pcmNode(cfg, cell, null);
    return { Rout: Infinity, Cdot: Infinity, paths, pcm: node, parasiticW: 0, massKg: node.m * pack.Ncells };
  }
  throw new Error(`unknown cooling type ${type}`);
}

/* The composite PCM around one cell: as a fill between cells on a square
   pitch (passive), or as a sleeve of given outer diameter (hybrid). */
function pcmNode(cfg, cell, sleeveD) {
  const D = cell.diameterMm / 1000, L = cell.heightMm / 1000, p = cfg.pcm;
  const area = sleeveD ? PI * sleeveD * sleeveD / 4 : (D + p.gapMm / 1000) ** 2;
  const vol = (area - PI * D * D / 4) * L, m = vol * p.rhoComposite;
  const rOut = sleeveD ? sleeveD / 2 : (D + p.gapMm / 1000) / Math.sqrt(PI);
  const Rcond = Math.log(rOut / (D / 2)) / (2 * PI * p.kEff * L);
  const latent = p.pcmMassFrac * PCM.latentJkg * m;        // J per cell share
  const cpm = (p.pcmMassFrac * PCM.cpJkgK + (1 - p.pcmMassFrac) * 710) * m; // graphite cp 710 J/kgK (textbook)
  return { m, Rcond, latent, cpm, rOut };
}

/* How much of a PCM node has melted, 0 to 1, from its enthalpy. */
function pcmMelt(H, n, T0) {
  const Hs = n.cpm * (PCM.tSolidC - T0);
  return Math.min(1, Math.max(0, (H - Hs) / n.latent));
}

/* Temperature of a PCM node from its enthalpy (J, zero at ambient, solid). */
function pcmT(H, n, T0) {
  const Ts = PCM.tSolidC, Tl = PCM.tLiquidC, Hs = n.cpm * (Ts - T0);
  if (H <= Hs) return T0 + H / n.cpm;
  if (H <= Hs + n.latent) return Ts + (Tl - Ts) * (H - Hs) / n.latent;
  return Tl + (H - Hs - n.latent) / n.cpm;
}

/* Run one cooling type over a profile. Returns the series and the summary. */
export function simulateCooling(type, SR, opts = {}) {
  const cfg = { ...COOLING_DEFAULTS, ...opts, air: { ...COOLING_DEFAULTS.air, ...opts.air },
    coldplate: { ...COOLING_DEFAULTS.coldplate, ...opts.coldplate }, immersion: { ...COOLING_DEFAULTS.immersion, ...opts.immersion },
    pcm: { ...COOLING_DEFAULTS.pcm, ...opts.pcm }, hybrid: { ...COOLING_DEFAULTS.hybrid, ...opts.hybrid } };
  const cell = opts.cell ?? PACK_CELL, th = CELL_THERMAL, kr = opts.kr ?? th.krWmK;
  const Ns = SR.Nseries, Np = SR.Npar, pack = { Ncells: Ns * Np }, vCell = opts.vCell ?? cell.vNom;
  const R = (opts.rOhm ?? cell.rDcOhm) * (opts.endOfLife ? th.rEolFactor : 1);
  const L = cell.heightMm / 1000, mcp = cell.massKg * (opts.cpJkgK ?? th.cpJkgK);
  const Rin = 1 / (8 * PI * kr * L), Rcentre = 1 / (4 * PI * kr * L);
  const path = coolingPath(type, cfg, cell, pack), n = cfg.stations, T0 = cfg.ambientC;
  const profile = opts.profile ?? missionProfile(SR, opts);
  const T = new Array(n).fill(T0), H = new Array(n).fill(0);
  const dt = opts.dt ?? 0.25, every = opts.sampleS ?? 5;
  const series = [];
  let QfPeak = 0, tick = 0, t = 0, Tmax = T0, TcoreMax = T0, spreadMax = 0, Qfluid = 0, Qgen = 0, overS = 0;
  let Tfo = T0;
  for (let si = 0; si < profile.length; si++) {
    const s = profile[si], I = s.IA ?? s.PkW * 1000 / (Ns * vCell) / Np, q = I * I * R;
    for (let k = 0, steps = Math.round(s.tS / dt); k < steps; k++) {
      let Tf = T0, QfStep = 0;
      for (let i = 0; i < n; i++) {
        let Qout = 0;
        if (path.pcm) {
          const Tp = pcmT(H[i], path.pcm, T0);
          const Qc = (T[i] - Tp) / (Rin + path.pcm.Rcond);
          let Qp = 0;
          if (type === "hybrid") {
            const Rh = path.Rout + 1 / (2 * path.Cdot);
            Qp = (Tp - Tf) / Rh; Tf += Qp / path.Cdot;
          } else {
            Qp = cfg.pcm.hOuter * (opts.skinAreaPerCell ?? 9e-4) * (Tp - T0); // the pack skin's share per cell
          }
          H[i] += (Qc - Qp) * dt; Qout = Qc; QfStep += Qp;
        } else if (Number.isFinite(path.Rout)) {
          const Rt = Rin + path.Rout + 1 / (2 * path.Cdot);
          Qout = (T[i] - Tf) / Rt; Tf += Qout / path.Cdot; QfStep += Qout;
        }
        T[i] += (q - Qout) * dt / mcp;
      }
      Tfo = Tf;
      t += dt; Qgen += q * n * dt; Qfluid += QfStep * dt; QfPeak = Math.max(QfPeak, QfStep);
      const hot = Math.max(...T), cold = Math.min(...T);
      Tmax = Math.max(Tmax, hot); TcoreMax = Math.max(TcoreMax, hot + q * (Rcentre - Rin));
      spreadMax = Math.max(spreadMax, hot - cold);
      if (hot > cfg.limitC) overS += dt;
      if (++tick % Math.round(every / dt) === 0)
        series.push({ t: +t.toFixed(1), seg: s.key, si, I, q, first: +T[0].toFixed(2), last: +T[n - 1].toFixed(2),
          hot: +hot.toFixed(2), core: +(hot + q * (Rcentre - Rin)).toFixed(2), st: T.map((x) => +x.toFixed(2)),
          fluidOut: Number.isFinite(path.Cdot) ? +Tfo.toFixed(2) : null,
          melt: path.pcm ? H.map((h) => +pcmMelt(h, path.pcm, T0).toFixed(3)) : null });
    }
  }
  return {
    type, series, path, profile, stations: n, RinKW: Rin, RcentreKW: Rcentre,
    final: { T: [...T], H: [...H] }, mcpJK: mcp,
    summary: {
      TmaxC: +Tmax.toFixed(2), TcoreMaxC: +TcoreMax.toFixed(2), spreadK: +spreadMax.toFixed(2),
      overLimitS: +overS.toFixed(0), heatGenMJ: +(Qgen * path.paths / 1e6).toFixed(2),
      heatToFluidMJ: +(Qfluid * path.paths / 1e6).toFixed(2), endC: +Math.max(...T).toFixed(2),
      timeS: +t.toFixed(0),
      parasiticW: path.parasiticW == null ? null : +path.parasiticW.toFixed(0),
      parasiticWh: path.parasiticW == null ? null : +(path.parasiticW * t / 3600).toFixed(1),
      rejectPeakKW: +(QfPeak * path.paths / 1000).toFixed(2),
      massKg: +((path.massKg ?? 0) + (path.rejectHW ? QfPeak * path.paths / 1000 / cfg.rejectKWPerKg : 0)).toFixed(1),
    },
  };
}
