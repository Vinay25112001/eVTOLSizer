/* =====================================================================
   THE WIND TUNNEL'S SECTION IN FLIGHT (CHG-119): what is asked and said
   =====================================================================
   The picture in the Wind tunnel tab is at a Reynolds number of 500 to
   2,000 and gives no force (lib/wind-tunnel.js). Its section's lift, drag
   and moment at the sized wing's flight Reynolds number and Mach number
   come from the app's viscous panel method instead: engine/section-flow,
   a port of mfoil (the coupled boundary-layer solver the Wing & Aero
   tab's section polar uses), run in a worker. As in the approved
   prototype (the "Wind tunnel prototype" page, 2026-12-22): the
   coefficients at the tunnel's angle, the pressure coefficient along the
   chord with suction up as wind-tunnel reports draw it, and the lift
   against the angle, which shows where the section stalls.

   This file holds no physics. It builds the solver's two jobs (the
   tunnel's angle alone, with the pressure along the surface; and the
   sweep of angles for the lift curve), splits the surface into its upper
   and lower sides, reads the numbers the page shows from the solver's
   row, and words them. An angle the solver did not converge at is named
   and left out, never filled in.
   ===================================================================== */
import { ANGLES } from "./wind-tunnel.js";
import { AIR_CHOICES, DEFAULT_AIR } from "./section-polar.js";

/* The free-stream turbulence the boundary layer sees, as the e^N amplification at which it goes turbulent: the XFOIL
   primer's "average wind tunnel" value, which is the Wing & Aero tab's section polar's default (lib/section-polar.js). */
export const FORCE_NCRIT = AIR_CHOICES.find((a) => a.id === DEFAULT_AIR).ncrit;
/* The lift curve's angles: the tunnel's turntable range in steps of 2 degrees. */
export const SWEEP_STEP = 2;
export function sweepAngles() {
  const a = [];
  for (let v = ANGLES.min; v <= ANGLES.max + 1e-9; v += SWEEP_STEP) a.push(Math.round(v * 10) / 10);
  return a;
}
/* The wait after the angle or the section last changed before the solver is asked again. */
export const FORCE_DELAY_MS = 350;

/* The flight condition the section is computed at: the sized wing's cruise Reynolds number on its mean chord and its
   Mach number (engine.js: Re_ = rhoCr vCruise MAC / muCr), with the cruise dynamic pressure and air density (drv.qCr
   and drv.rhoCr, unrounded, as the report's derivations print them) and the mean chord MAC that turn coefficients
   into newtons and pascals. A design without a wing has no Reynolds number, and
   nothing is computed. */
const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
export function forceFlow(SR) {
  const Re = pos(SR?.Re_);
  if (!Re) return { ok: false, why: "This design has no wing, so there is no flight Reynolds number to compute the section at." };
  const Ma = Number.isFinite(SR?.Mach) && SR.Mach >= 0 && SR.Mach < 1 ? SR.Mach : 0;
  return { ok: true, Re, Ma, ncrit: FORCE_NCRIT, q: pos(SR?.drv?.qCr), rho: pos(SR?.drv?.rhoCr), chord: pos(SR?.MAC) };
}

/* The section as the solver takes it: the NACA digits when the tunnel holds a NACA section (so the solver makes it
   exactly as the Wing & Aero tab's polar does), its coordinates otherwise. */
export function sectionArgs(section) {
  return section.digits ? { naca: section.digits, name: section.label } : { x: Array.from(section.x), z: Array.from(section.z), name: section.label };
}
/* The angles the solver steps through to reach the tunnel's: from 0 in steps of SWEEP_STEP, then the angle itself. A
   boundary layer started fresh at the angle alone often finds no solution (NACA 2412 at 6 degrees, Reynolds number
   6.2 million, found none; stepped from 0 it converges), and the solver starts each angle from the one before it. */
export function anglePath(angle) {
  const s = Math.sign(angle), out = [0];
  for (let v = SWEEP_STEP; v < Math.abs(angle) - 1e-9; v += SWEEP_STEP) out.push(s * v);
  if (angle !== 0) out.push(angle);
  return out;
}
export function angleJob(section, angle, flow) {
  return { ...sectionArgs(section), Re: flow.Re, Ma: flow.Ma, ncrit: flow.ncrit, alphas: anglePath(angle), pressureAt: angle };
}
export function sweepJob(section, flow) {
  return { ...sectionArgs(section), Re: flow.Re, Ma: flow.Ma, ncrit: flow.ncrit, alphas: sweepAngles() };
}

/* The foremost node, and a node's distance behind it in chords. */
function foremost(x) {
  let k = 0;
  for (let i = 1; i < x.length; i++) if (x[i] < x[k]) k = i;
  return k;
}
const chords = (pressure, k) => (i) => (pressure.x[i] - pressure.x[k]) / (pressure.chord > 0 ? pressure.chord : 1);

/* The surface in two sides, split at its foremost node, each from the leading edge back: the side that stands higher
   on average is the upper one. Points are { x, cp }, x in chords behind the foremost node. */
export function splitSurface(pressure) {
  const { x, z, cp } = pressure, n = x.length, k = foremost(x), at = chords(pressure, k);
  const a = [], b = [];
  for (let i = k; i >= 0; i--) a.push(i);
  for (let i = k; i < n; i++) b.push(i);
  const mean = (s) => s.reduce((t, i) => t + z[i], 0) / s.length;
  const [up, lo] = mean(a) >= mean(b) ? [a, b] : [b, a];
  const pts = (s) => s.map((i) => ({ x: at(i), cp: cp[i] }));
  return { upper: pts(up), lower: pts(lo) };
}

/* The numbers the page shows at the tunnel's angle, read from the solver's row and its pressure; the lift per metre
   of span (N/m) is the lift coefficient times the cruise dynamic pressure times the mean chord. */
export function forceReadouts(row, pressure, flow) {
  if (!row?.converged) return null;
  let k = 0;
  if (pressure) for (let i = 1; i < pressure.cp.length; i++) if (pressure.cp[i] < pressure.cp[k]) k = i;
  return {
    alpha: row.alpha, cl: row.cl, cd: row.cd, cm: row.cm, ld: row.cd > 0 ? row.cl / row.cd : null,
    liftPerSpan: flow?.q && flow?.chord ? row.cl * flow.q * flow.chord : null,
    peak: pressure ? { cp: pressure.cp[k], x: chords(pressure, foremost(pressure.x))(k) } : null, xtrTop: row.xtrTop, xtrBot: row.xtrBot,
  };
}

/* Where the lift stops rising, over the angles that converged: the angle of the largest lift coefficient, and whether
   the lift falls after it within the sweep (a stall seen) or is still highest at the last angle reached (not seen). */
export function liftPeak(rows) {
  const ok = (rows ?? []).filter((r) => r.converged).sort((p, q) => p.alpha - q.alpha);
  if (!ok.length) return null;
  let k = 0;
  for (let i = 1; i < ok.length; i++) if (ok[i].cl > ok[k].cl) k = i;
  return { alpha: ok[k].alpha, cl: ok[k].cl, seen: k < ok.length - 1 };
}

const fix = (v, d) => (v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
const deg = (a) => `${fix(a, 1)}°`;
const million = (Re) => (Re >= 1e6 ? `${(Re / 1e6).toFixed(1)} million` : Math.round(Re).toLocaleString("en-US"));

/* The line under the heading: where the numbers come from, and that they are not the picture's. */
export function forceSource(flow) {
  return `At the sized wing's cruise: Reynolds number ${million(flow.Re)} on its mean chord, Mach ${flow.Ma.toFixed(2)}, free-stream turbulence N = ${flow.ncrit}. `
    + "From the app's viscous panel method (a port of mfoil, the solver of the Wing & Aero tab's section polar), not from the picture above.";
}
/* What the lift curve shows about the stall. */
export function peakSentence(peak, rows) {
  if (!peak) return "No angle of the sweep converged, so there is no lift curve to show.";
  const missed = (rows ?? []).filter((r) => !r.converged).map((r) => deg(r.alpha));
  const miss = missed.length ? ` The solver found no solution at ${missed.join(", ")}; ${missed.length === 1 ? "that angle is" : "those angles are"} left out.` : "";
  return (peak.seen
    ? `The lift is greatest at ${deg(peak.alpha)} (lift coefficient ${peak.cl.toFixed(2)}) and falls after it: the section stalls there, at this Reynolds number.`
    : `The lift is still rising at ${deg(peak.alpha)}, the last angle the solver reached: no stall is seen in this sweep.`) + miss;
}
/* The tunnel's angle did not converge. */
export const NO_ANGLE = (a) => `The solver found no solution at ${deg(a)}, so no numbers are shown for this angle. Try an angle near it.`;
