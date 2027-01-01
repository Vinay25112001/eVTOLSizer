/* =====================================================================
   ROTOR POLARS GATE (CHG-104, WT-3 part 2)
   =====================================================================
   The BEM Rotor tab can use section polars computed at six stations along
   the blade (src/lib/station-polars.js) instead of its empirical polar.
   This gate checks that route from the station plan to the page:

   1. THE STATIONS: where they sit and the Reynolds and Mach numbers each
      is computed at, by hand from the sized rotor and its hover air.
   2. THE AIR: the hover air the tab rebuilds is the sizing's, exactly,
      on every sizing day and mission basis; air that is not refuses.
   3. THE INTERPOLATION, on made-up polars with known answers: rows used,
      exact at the computed points, linear in angle and in ln Re, held
      (not extrapolated) outside, the usable angles of an annulus.
   4. THE DEFAULT DESIGN with computed NACA 0012 polars: trimmed, every
      annulus inside the computed angles, its power pinned; the held
      values shown not to change it; refusals named.
   5. AGAINST THE TUNNEL: NACA TN-626 (Knight & Hefner, 1937) with computed
      NACA 0015 polars at that rotor's Reynolds numbers. The torque and
      thrust bands the tab prints come from here.
   6. THE TAB, rendered: the polar switch, the compute button and its
      workers (a stand-in Worker that answers with the polars of section
      4), the cache, a stale set refused, and a run with the computed
      polars giving exactly what lib/bem-panel.js gives.

   Twelve section polars are computed (about two minutes).
   ===================================================================== */
import { build } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rotorBEM, trimCollective } from "../src/engine/rotor-bem.js";
import { computePolar } from "../src/engine/section-flow/polar.js";
import { makeISA, viscosity, SIZING_DAYS } from "../src/engine/atmosphere.js";
import { GAMMA, R_GAS } from "../src/engine/constants.js";
import { MISSION_BASES } from "../src/engine/mission.js";
import { STATION_FRACTIONS, POLAR_ALPHAS, MIN_STATION_ROWS, stationJobs, jobKey, usableRun, stationSet, pastUsable } from "../src/lib/station-polars.js";
import { sizedRotorOf, runTabBEM, tabRotorOf, hoverAirOf, airMatchesOf, pastSentence, refusalOf, MOMENTUM_TOL,
         TN626_COMPUTED_TORQUE_BAND, TN626_COMPUTED_THRUST_BAND } from "../src/lib/bem-panel.js";
import { engineInputs } from "../src/lib/designfile.js";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { makeUnits } from "../src/lib/display-units.js";
import { SC } from "../src/lib/theme.js";
import { runSizing } from "../src/engine.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (label, ok, detail = "") => {
  if (ok === true) passes++; else fails.push(label);
  console.log(`  ${ok === true ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const D = Math.PI / 180;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
/* Wall-clock, in ms: the report masks run times in ms, and in seconds it would mask flight times (CHG-149). */
const secs = (t0) => `${Date.now() - t0} ms`;

const P = { ...DEFAULT_PARAMS }, PI_ = engineInputs(P, null), SR = runSizing(PI_), Z = sizedRotorOf(SR, PI_);
const CHORD_R = +Z.chordR.toFixed(4);                     // the tab's starting chord (BEMPanel: sizedChordR)
const INPUTS = { twist: -8, chord_r: CHORD_R, Nbld: Z.B, theta0: 12, Clalpha: 5.73, Cd0: 0.011, hubR: 0.10, trim: true };

/* ── 1. The stations ────────────────────────────────────────────────── */
console.log("\n1. THE STATIONS — six along the blade, each at its own Reynolds and Mach number");
const ROT = tabRotorOf(SR, PI_, INPUTS), JOBS = stationJobs(ROT, Z.air, { naca: "0012" }, 9);
{
  const xs = JOBS.map((j) => j.x), want = [0.10, 0.325, 0.55, 0.775, 0.8875, 1.0];
  check("stations at x = xh + (1 - xh) f, f = 0, 1/4, 1/2, 3/4, 7/8, 1: 0.100, 0.325, 0.550, 0.775, 0.8875, 1.000",
    JOBS.length === 6 && STATION_FRACTIONS.join() === "0,0.25,0.5,0.75,0.875,1" && xs.every((x, i) => Math.abs(x - want[i]) < 1e-12), xs.map((x) => x.toFixed(4)).join(" "));
  const Om = Z.RPM * Math.PI / 30, c = CHORD_R * Z.R;
  let worst = 0;
  for (const j of JOBS) {
    const V = Om * j.x * Z.R;
    worst = Math.max(worst, rel(j.job.Re, Z.rho * V * c / Z.air.mu), rel(j.job.Ma, V / Z.air.a));
  }
  check("each at the blade speed of its radius: Re = rho Omega r c / mu and Ma = Omega r / a in the hover air, to 1e-14",
    worst < 1e-14, `tip Re ${(JOBS[5].job.Re / 1e6).toFixed(3)} million, tip Mach ${JOBS[5].job.Ma.toFixed(3)}; worst ${worst.toExponential(1)}`);
  check("each job is computePolar's: NACA 0012, Ncrit 9, the angles -2 to 12 deg by 1",
    JOBS.every((j) => j.job.naca === "0012" && j.job.ncrit === 9 && j.job.alphas.join() === POLAR_ALPHAS.join())
    && POLAR_ALPHAS.length === 15 && POLAR_ALPHAS[0] === -2 && POLAR_ALPHAS[14] === 12
    && JOBS.every((j) => Object.keys(j.job).sort().join() === "Ma,Re,alphas,naca,ncrit"));
  const keys = JOBS.map((j) => jobKey(j.job));
  check("the cache key tells the six apart and is the same for the same job",
    new Set(keys).size === 6 && jobKey({ ...JOBS[2].job }) === keys[2] && jobKey({ ...JOBS[2].job, ncrit: 6 }) !== keys[2]
    && jobKey({ ...JOBS[2].job, naca: "0015" }) !== keys[2]);
}

/* ── 2. The air ─────────────────────────────────────────────────────── */
console.log("\n2. THE AIR — rebuilt from the inputs, it must be the sizing's");
{
  const cases = [["default", {}], ...Object.keys(SIZING_DAYS).map((k) => [`sizing day ${k}`, { sizingDay: k }]),
                 ...Object.keys(MISSION_BASES).map((k) => [`mission basis ${k}`, { missionBasis: k }]),
                 ["ISA +20 K, field 1500 m", { deltaISA: 20, fieldElev: 1500 }]];
  const bad = [];
  for (const [name, o] of cases) {
    const p = { ...DEFAULT_PARAMS, ...o }, sr = runSizing(engineInputs(p, null)), a = hoverAirOf(p);
    if (!(a.rho === sr.drv.rhoHov && airMatchesOf(a, sr) && sizedRotorOf(sr, p).airMatches)) bad.push(name);
  }
  check(`the hover density rebuilt equals the sizing's exactly, in all ${cases.length} cases (sizing days, mission bases, hot and high)`, bad.length === 0, bad.join(", "));
  const a0 = hoverAirOf(P);
  check("viscosity and speed of sound are the tree's: viscosity(T) and sqrt(GAMMA R_GAS T) at the hover point",
    a0.mu === viscosity(a0.T) && rel(a0.a, Math.sqrt(GAMMA * R_GAS * a0.T)) < 1e-12, `T ${a0.T.toFixed(2)} K, mu ${a0.mu.toExponential(4)}, a ${a0.a.toFixed(2)} m/s`);
  const hot = { ...P, deltaISA: 15 }, set = { ok: true, polar: () => ({ cl: 0, cd: 0 }), usableAt: () => null };
  const r = runTabBEM(SR, hot, { ...INPUTS, stations: set });
  check("inputs that are not the sized design's air (ISA +15 K against a sizing at ISA): the computed route refuses",
    r.ok === false && /not the air the sizing used/.test(r.fatal) && sizedRotorOf(SR, hot).airMatches === false, r.fatal);
  const ex = SR.drv.rhoHov;
  check("the match is exact: a density one part in a billion off is not the sizing's",
    airMatchesOf({ rho: ex * (1 + 1e-9) }, SR) === false && airMatchesOf({ rho: ex * (1 - 1e-9) }, SR) === false && airMatchesOf({ rho: ex }, SR) === true);
  check("without the derivation trace the printed density (5 decimals) is matched to half its last digit",
    airMatchesOf(a0, { rhoHov: SR.rhoHov }) === true && airMatchesOf(a0, { rhoHov: SR.rhoHov + 1e-5 }) === false);
}

/* ── 3. The interpolation, on made-up polars ────────────────────────── */
console.log("\n3. THE INTERPOLATION — made-up polars with known answers");
{
  const row = (alpha, extra = {}) => ({ alpha, converged: true, cl: 0.1 * alpha, cd: 0.01 + 0.001 * alpha * alpha, machMax: 0.5, ...extra });
  const fake = (k, opts = {}) => ({ rows: POLAR_ALPHAS.map((a) => {
    if (opts.lost?.includes(a)) return { alpha: a, converged: false, tries: 1 };
    const r = row(a, opts.sonicFrom != null && a >= opts.sonicFrom ? { machMax: 1.1 } : {});
    return { ...r, cl: r.cl * k, cd: r.cd * k };
  }) });
  const u1 = usableRun(fake(1, { lost: [9] })), u2 = usableRun(fake(1, { sonicFrom: 5 })), u3 = usableRun(fake(1, { lost: [-2, -1, 0, 1] })), u4 = usableRun(fake(1, { lost: [0] }));
  check("rows used: the unbroken run around 0 deg (the positive side if 0 deg itself has no solution); an angle without a solution ends it, and so does the first angle with supersonic flow",
    u1.rows.map((r) => r.alpha).join() === "-2,-1,0,1,2,3,4,5,6,7,8" && u2.rows.map((r) => r.alpha).join() === "-2,-1,0,1,2,3,4"
    && u3.rows[0].alpha === 2 && u3.rows.at(-1).alpha === 12 && u4.rows[0].alpha === 1 && u4.rows.at(-1).alpha === 12,
    `${u1.rows[0].alpha}..${u1.rows.at(-1).alpha}; ${u2.rows[0].alpha}..${u2.rows.at(-1).alpha}; ${u3.rows[0].alpha}..${u3.rows.at(-1).alpha}`);
  const mk = (Re, k, opts) => ({ x: 0, job: { naca: "0012", Re, Ma: 0.1, ncrit: 9, alphas: POLAR_ALPHAS }, polar: fake(k, opts) });
  const S = stationSet([mk(1e6, 1), mk(4e6, 2, { sonicFrom: 7 })]);
  const at = (aDeg, Re) => S.polar(aDeg * D, Re);
  check("exact at a station's own Reynolds number and a computed angle",
    S.ok && Math.abs(at(3, 1e6).cl - 0.3) < 1e-15 && Math.abs(at(3, 4e6).cl - 0.6) < 1e-15 && Math.abs(at(3, 4e6).cd - 2 * 0.019) < 1e-15);
  check("linear in angle between computed rows: 2.25 deg is a quarter of the way from 2 to 3",
    Math.abs(at(2.25, 1e6).cl - 0.225) < 1e-15 && Math.abs(at(2.25, 1e6).cd - (0.014 + 0.25 * 0.005)) < 1e-15);
  const geo = Math.sqrt(1e6 * 4e6);
  check("linear in ln Re between stations: at the geometric mean, 2 million, the plain average of the two (not at the arithmetic mean)",
    Math.abs(at(3, geo).cl - 0.45) < 1e-14 && Math.abs(at(3, 2.5e6).cl - 0.45) > 0.01, `cl ${at(3, geo).cl} at 2e6, ${at(3, 2.5e6).cl.toFixed(4)} at 2.5e6`);
  check("held, not extrapolated: past the last usable angle cl and cd stay at the end row's, below the first likewise, and outside the Reynolds numbers at the end station's",
    at(9, 4e6).cl === at(6, 4e6).cl && at(30, 1e6).cl === at(12, 1e6).cl && at(-10, 1e6).cl === at(-2, 1e6).cl && at(3, 1e7).cl === at(3, 4e6).cl && at(3, 1e5).cl === at(3, 1e6).cl);
  const Srev = stationSet([mk(4e6, 2, { sonicFrom: 7 }), mk(1e6, 1)]);
  check("the order the stations come in does not matter: given high Reynolds number first, the same polar and usable angles",
    Srev.ok && [[3, 1e6], [3, geo], [2.25, 3e6], [9, geo]].every(([a, Re]) => Srev.polar(a * D, Re).cl === at(a, Re).cl && Srev.polar(a * D, Re).cd === at(a, Re).cd)
    && Srev.usableAt(geo)?.hi === 6 && Srev.ReMin === 1e6 && Srev.ReMax === 4e6);
  const u = S.usableAt(geo);
  check("an annulus's usable angles are the ones both stations around it have; none outside the stations' Reynolds numbers",
    u.lo === -2 && u.hi === 6 && S.usableAt(5e6) === null && S.usableAt(5e5) === null && S.usableAt(1e6).hi === 6);
  const fakeRes = { stations: [{ ok: true, x: 0.5, alpha: 5 * D, Re: geo }, { ok: true, x: 0.6, alpha: 6.5 * D, Re: geo }, { ok: true, x: 0.9, alpha: 2 * D, Re: 5e6 }, { ok: false, x: 0.95 }] };
  const past = pastUsable(fakeRes, S);
  check("pastUsable names the annulus past its angles and the one outside the Reynolds numbers, and nothing else",
    past.length === 2 && past[0].x === 0.6 && past[0].why === "angle" && past[0].hi === 6 && past[1].x === 0.9 && past[1].why === "Re");
  const words = pastSentence(past.slice(0, 1)), wordsRe = pastSentence(past.slice(1));
  check("the page's words name the r/R, the angle and the last usable angle, or the Reynolds number",
    words.includes("At r/R 0.60") && words.includes("6.5–6.5°") && words.includes("(6°)") && words.includes("use the empirical polar")
    && wordsRe.includes("At r/R 0.90") && wordsRe.includes("Reynolds number lies outside"), words);
  const two = pastSentence([{ x: 0.8, alphaDeg: 6.2, why: "angle", hi: 6 }, { x: 0.95, alphaDeg: 4.4, why: "angle", hi: 4 }]);
  check("annuli with different last usable angles: the sentence gives both limits and the range of the angles met",
    two.startsWith("At r/R 0.80, 0.95 the blade meets the air at 4.4–6.2°") && two.includes("(4–6°)"), two.slice(0, 200));
  const both = pastSentence(past);
  check("both kinds in one run: each named in its own sentence, the angle sentence only for the annulus past its angles",
    both.startsWith("At r/R 0.60 the blade meets the air at 6.5–6.5°") && both.includes("(6°). At r/R 0.90 the Reynolds number lies outside the computed stations'.")
    && both.endsWith("or use the empirical polar."), both.slice(0, 220));
  const short = stationSet([mk(1e6, 1), mk(4e6, 2, { sonicFrom: 2 })]);
  check(`a station with fewer than ${MIN_STATION_ROWS} usable angles in a row: the set is refused`,
    short.ok === false && /fewer than 5 usable angles/.test(short.reason) && MIN_STATION_ROWS === 5, short.reason);
}

/* ── 4. The default design with computed NACA 0012 polars ───────────── */
console.log("\n4. THE DEFAULT DESIGN — computed NACA 0012 polars at the six stations");
const t4 = Date.now();
const POLARS = new Map();
const STATIONS = JOBS.map((j) => { const polar = computePolar(j.job); POLARS.set(jobKey(j.job), polar); return { ...j, polar }; });
const SET = stationSet(STATIONS);
const RUN = runTabBEM(SR, PI_, { ...INPUTS, stations: SET });
{
  check(`the six polars computed (${secs(t4)}); the set is usable`, SET.ok === true, SET.reason ?? "");
  const ranges = SET.stations.map((s) => `${s.lo}..${s.hi}`).join(" ");
  check("usable angles narrow toward the tip as the Mach number rises: -2..12 at the inner three stations, then -2..7, -2..6, -2..4",
    ranges === "-2..12 -2..12 -2..12 -2..7 -2..6 -2..4", ranges);
  check("the run is trimmed to the required thrust, inside the computed angles at every annulus, and passes its own checks",
    RUN.ok === true && RUN.trimmed === true && rel(RUN.T_total, Z.Treq) < 1e-3 && RUN.computed === true && RUN.worstMomentum <= MOMENTUM_TOL,
    RUN.fatal ?? `T ${RUN.T_total} N, theta75 ${RUN.theta75_deg} deg, momentum ${RUN.worstMomentum?.toExponential(1)}`);
  check("pinned: 37.90 kW a rotor (454.7 kW for the twelve), figure of merit 0.797, 7.1 % below the sizing's hover power",
    RUN.ok && Math.abs(RUN.P_rotor - 37.895) < 0.02 && Math.abs(RUN.FM - 0.7968) < 0.0005 && RUN.delta_pct === -7.1,
    `${RUN.P_rotor} kW a rotor, ${RUN.P_BEM_kW} kW, FM ${RUN.FM}, ${RUN.delta_pct} %`);
  const E = runTabBEM(SR, PI_, INPUTS);
  check("the empirical polar on the same blade is unchanged by the switch: 500.3 kW, figure of merit 0.7243 (CHG-103)",
    E.ok && E.P_BEM_kW === 500.3 && E.FM === 0.7243 && E.computed === false);
  /* The held values only keep the bracket search continuous: change them and nothing accepted moves. */
  const z = sizedRotorOf(SR, PI_), Om = z.RPM * Math.PI / 30, twistAt = (x) => -8 * D * (x - 0.75);
  const base = (polar) => ({ R: z.R, rHub: 0.10, B: z.B, Omega: Om, rho: z.rho, polar, chordAt: () => CHORD_R * z.R, nStations: 40, mu: z.air.mu, aSound: z.air.a });
  const odd = (alpha, Re) => { const u = SET.usableAt(Re), p = SET.polar(alpha, Re), a = alpha / D;
    return u && (a < u.lo || a > u.hi) ? { cl: p.cl * 0.6, cd: p.cd * 3 } : p; };
  const t1 = trimCollective(base(SET.polar), z.Treq, { twistAt }), t2 = trimCollective(base(odd), z.Treq, { twistAt });
  check("the held values do not enter the answer: change them (cl x 0.6, cd x 3) and the trimmed collective and power agree to 1e-9",
    t1.ok && t2.ok && rel(t2.theta75, t1.theta75) < 1e-9 && rel(t2.result.P, t1.result.P) < 1e-9 && pastUsable(t2.result, SET).length === 0,
    `power ${rel(t2.result?.P, t1.result?.P).toExponential(1)} apart`);
  const heavy = runTabBEM({ ...SR, MTOW: SR.MTOW * 1.5 }, PI_, { ...INPUTS, stations: SET });
  check("one and a half times the weight: the tip annuli need angles past the computed ones; the run is refused and they are named",
    heavy.ok === false && heavy.past?.length > 0 && heavy.past.every((p) => p.why === "angle" && p.alphaDeg > p.hi) && /^At r\/R 0\.\d\d/.test(heavy.fatal),
    (heavy.fatal ?? "").slice(0, 170));
  const noTip = stationSet(STATIONS.slice(0, 5));
  const inner = runTabBEM(SR, PI_, { ...INPUTS, stations: noTip });
  check("a set without the tip station: the outer annuli lie past its Reynolds numbers and are refused, not extrapolated",
    inner.ok === false && inner.past?.length > 0 && inner.past.every((p) => p.why === "Re" && p.x > 0.8875), (inner.fatal ?? "").slice(0, 150));
  let none; try { none = runTabBEM(SR, PI_, { ...INPUTS, stations: { ok: false, reason: "a reason" } }); } catch (e) { none = { ok: "threw", fatal: e.message }; }
  check("a set that is not usable is refused with its reason", none.ok === false && none.fatal === "The computed polars cannot be used: a reason.");
}

/* ── 5. Against the tunnel ──────────────────────────────────────────── */
console.log("\n5. AGAINST THE TUNNEL — NACA TN-626 with computed NACA 0015 polars");
let KHband = null;
{
  /* The same rotors and rows as validation/rotor-bem.mjs section 9 (TN-626 Tables I-IV): R = 30 in,
     NACA 0015, untwisted, chord 2 in out to r = 5 in and faired to 0.25 in at r = 1.5 in, 960 rpm;
     coefficients twice the ones used here. Air: ISA sea level. Columns: theta (deg), CT, CQ. */
  const KH = {
    2: [[4, .00248, .000191], [6, .00442, .000316], [8, .00650, .000494], [10, .00847, .000691], [12, .00990, .000878]],
    3: [[4, .00298, .000300], [6, .00548, .000474], [8, .00833, .000735], [10, .01125, .001048], [12, .01370, .001357]],
    4: [[4, .00338, .000410], [6, .00645, .000620], [8, .00981, .000920], [10, .01382, .001395], [12, .01745, .00191]],
    5: [[4, .00362, .000396], [6, .00694, .000680], [8, .01103, .001086], [10, .01548, .001635], [12, .0200, .00228]],
  };
  const t5 = Date.now(), IN = 0.0254, R = 30 * IN, sl = makeISA(0)(0), air = { rho: sl.rho, mu: viscosity(sl.T), a: sl.a };
  const Omega = 960 * Math.PI / 30, A = Math.PI * R * R, Vt = Omega * R, rHub = 0.05;
  const chordAt = (x) => { const r = x * R; return r >= 5 * IN ? 2 * IN : (0.25 + 1.75 * (r / IN - 1.5) / 3.5) * IN; };
  const jobs = stationJobs({ R, hubR: rHub, chordAt, Omega }, air, { naca: "0015" }, 9);
  const set = stationSet(jobs.map((j) => ({ ...j, polar: computePolar(j.job) })));
  check(`six NACA 0015 polars at the report's Reynolds numbers, ${(jobs[0].job.Re / 1e3).toFixed(1)} thousand to ${(jobs[5].job.Re / 1e3).toFixed(0)} thousand (${secs(t5)}): usable`,
    set.ok === true && jobs[5].job.Re < 2.7e5, set.reason ?? "");
  const eQ = [], eT = [];
  let past = 0, bad = 0;
  for (const B of [2, 3, 4, 5]) {
    const base = { R, rHub, B, Omega, rho: air.rho, polar: set.polar, chordAt, nStations: 80, mu: air.mu, aSound: air.a };
    for (const [th, ctKH, cqKH] of KH[B]) {
      const ct = ctKH / 2, cq = cqKH / 2, t = trimCollective(base, ct * air.rho * A * Vt * Vt), o = rotorBEM({ ...base, thetaAt: () => th * D });
      if (!t.ok || !o.ok || refusalOf(t.result) || refusalOf(o)) { bad++; continue; }
      past += pastUsable(t.result, set).length + pastUsable(o, set).length;
      eQ.push((t.result.CP - cq) / cq); eT.push((o.CT - ct) / ct);
    }
  }
  check("all 20 tunnel points solve, with every annulus inside the computed angles", bad === 0 && past === 0 && eQ.length === 20, `unsolved ${bad}, annuli outside ${past}`);
  const qlo = Math.min(...eQ), qhi = Math.max(...eQ), tlo = Math.min(...eT), thi = Math.max(...eT);
  KHband = { qlo, qhi, tlo, thi };
  check(`torque at the measured thrust: ${(100 * qlo).toFixed(1)} to +${(100 * qhi).toFixed(1)} % of measured; the tab prints ${TN626_COMPUTED_TORQUE_BAND[0]} to +${TN626_COMPUTED_TORQUE_BAND[1]} %`,
    Math.round(100 * qlo) === TN626_COMPUTED_TORQUE_BAND[0] && Math.round(100 * qhi) === TN626_COMPUTED_TORQUE_BAND[1]);
  check(`thrust at the measured collective: ${(100 * tlo).toFixed(1)} to ${(100 * thi).toFixed(1)} % above measured; the tab prints ${TN626_COMPUTED_THRUST_BAND[0]}–${TN626_COMPUTED_THRUST_BAND[1]} %`,
    tlo > 0 && Math.round(100 * tlo) === TN626_COMPUTED_THRUST_BAND[0] && Math.round(100 * thi) === TN626_COMPUTED_THRUST_BAND[1]);
  check("measured bands pinned: torque from -16.9 to -16.3 % up to +5.7 to +6.3 %, thrust +14.7 to +15.3 % up to +27.6 to +28.2 %",
    qlo > -0.169 && qlo < -0.163 && qhi > 0.057 && qhi < 0.063 && tlo > 0.147 && tlo < 0.153 && thi > 0.276 && thi < 0.282);
}

/* ── 6. The tab ─────────────────────────────────────────────────────── */
console.log("\n6. THE TAB — the switch, the compute button and its workers, a run with the computed polars");
{
  const src = readFileSync(join(ROOT, "src/panels/BEMPanel.jsx"), "utf8"), wsrc = readFileSync(join(ROOT, "src/panels/section-flow-worker.js"), "utf8");
  check("the tab runs each station in panels/section-flow-worker.js, posting the job stationJobs made, and the worker hands it to computePolar unchanged",
    src.includes('new Worker(new URL("./section-flow-worker.js", import.meta.url), { type: "module" })') && src.includes("w.postMessage({ job });")
    && src.includes("stationJobs(tabRotorOf(SR, params, { chord_r, hubR }), sized.air, { naca: digits.digits }, ncrit)")
    && /computePolar\(\{ \.\.\.job, onPoint/.test(wsrc));

  const TMP = mkdtempSync(join(ROOT, "node_modules", ".rotor-polars-"));
  try {
    const entry = join(TMP, "e.jsx"), outfile = join(TMP, "o.mjs");
    writeFileSync(entry, `export { BEMPanel } from ${JSON.stringify(join(ROOT, "src/panels/BEMPanel.jsx").replace(/\\/g, "/"))};`);
    const FROM = [["const [results, setResults] = useState(null);", "const [results, setResults] = useState(globalThis.__rpShow ?? null);"],
                  ["const runBEM = () => {", "const runBEM = globalThis.__rpRun = () => {"],
                  ["setResults({", "setResults(globalThis.__rpOut = {"],
                  ["setWarning('⚠ ' + out.fatal);", "setWarning(globalThis.__rpWarn = '⚠ ' + out.fatal);"],
                  ["setWarning('⚠ Compute the station polars", "setWarning(globalThis.__rpWarn = '⚠ Compute the station polars"],
                  ["const [polarKind, setPolarKind] = useState('empirical');", "const [polarKind, setPolarKind] = useState(globalThis.__rpKind ?? 'empirical');"],
                  ["const [stRun,   setStRun]   = useState({ state: 'idle' });",
                   "const [stRun, setStRunReal] = useState(globalThis.__rpSt ?? { state: 'idle' }); const setStRun = (v) => { globalThis.__rpStates.push(v); setStRunReal(v); };"],
                  ["const computeStations = () => {", "const computeStations = globalThis.__rpCompute = () => {"],
                  ["useState('0012');", "useState(globalThis.__rpNaca ?? '0012');"],
                  ["useState(DEFAULT_AIR);", "useState(globalThis.__rpAir ?? DEFAULT_AIR);"],
                  ["useState(sizedChordR);", "useState(globalThis.__rpChord ?? sizedChordR);"],
                  ["const [warning, setWarning] = useState('');",
                   "const [warning, setWarningReal] = useState(''); const setWarning = (v) => { globalThis.__rpWarnLog?.push(v); setWarningReal(v); };"],
                  ["setWarning('⚠ ' + warns.join(' | '));", "setWarning(globalThis.__rpWarn = '⚠ ' + warns.join(' | '));"]];
    await build({ entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
      jsx: "automatic", nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
      external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
      plugins: [{ name: "run-in-place", setup(b) {
        b.onLoad({ filter: /BEMPanel\.jsx$/ }, (a) => {
          let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
          for (const [f, t] of FROM) { if (s.split(f).length !== 2) throw new Error(`the tab does not hold "${f}" once`); s = s.replace(f, t); }
          return { contents: s, loader: "jsx" };
        });
      } }] });
    const { BEMPanel } = await import(pathToFileURL(outfile).href);
    const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const U = makeUnits(false), page = () => text(renderToStaticMarkup(React.createElement(BEMPanel, { params: PI_, SR, SC, U })));
    const quiet = (f) => { const e = console.error; console.error = () => {}; try { return f(); } finally { console.error = e; } };
    const reset = () => { globalThis.__rpShow = null; globalThis.__rpOut = null; globalThis.__rpWarn = null; globalThis.__rpKind = undefined; globalThis.__rpSt = undefined; globalThis.__rpStates = []; globalThis.__rpNaca = undefined; globalThis.__rpAir = undefined; globalThis.__rpChord = undefined; };
    reset();
    const p0 = page();
    check("the switch: empirical by default, the computed choice offered, no compute button until it is chosen",
      p0.includes("Empirical (instant; the Clα and Cd₀ sliders)") && p0.includes("Computed at 6 stations along the blade") && !p0.includes("Compute the 6 station polars"));
    globalThis.__rpKind = "computed";
    const p1 = page();
    check("computed chosen: the section, the air, the compute button, and 'not computed yet'",
      p1.includes("Compute the 6 station polars") && p1.includes("Average wind tunnel (Ncrit 9)") && p1.includes("Not computed yet")
      && p1.includes("Nothing is extrapolated"));
    quiet(() => globalThis.__rpRun());
    check("Run before the polars are computed: no numbers, and the page says what to do",
      globalThis.__rpOut === null && /^⚠ Compute the station polars for this blade first/.test(globalThis.__rpWarn ?? ""), globalThis.__rpWarn ?? "");

    /* The compute button, with a stand-in Worker that answers each job with section 4's polar for it. */
    const SIG = JOBS.map((j) => jobKey(j.job)).join(";"), posted = [];
    let alive = 0, most = 0, made = 0, mode = "done";
    globalThis.Worker = class {
      constructor(url) { this.url = String(url); made++; alive++; most = Math.max(most, alive); }
      postMessage({ job }) {
        posted.push(job);
        setTimeout(() => {
          if (!this.onmessage) return;
          this.onmessage({ data: { type: "point", row: null, done: 1, total: 15, again: false } });
          if (mode === "error" && posted.length === 3) this.onmessage({ data: { type: "error", message: "stand-in failure" } });
          else this.onmessage({ data: { type: "done", polar: POLARS.get(jobKey(job)) } });
        }, 1);
      }
      terminate() { if (!this.dead) { this.dead = true; alive--; } this.onmessage = null; }
    };
    const settle = () => new Promise((res) => { const t = setInterval(() => { const s = globalThis.__rpStates.at(-1); if (s && s.state !== "running") { clearInterval(t); res(s); } }, 2); });
    reset(); globalThis.__rpKind = "computed"; quiet(() => page());
    quiet(() => globalThis.__rpCompute());
    const fin = await settle(), states = globalThis.__rpStates;
    check("compute: six workers, two at a time, each sent its station's job, progress counted up, the set ready for these jobs",
      made === 6 && most === 2 && posted.length === 6 && posted.every((j, i) => jobKey(j) === jobKey(JOBS[i].job))
      && states[0].state === "running" && states.filter((s) => s.state === "running").map((s) => s.done).join() === "0,1,2,3,4,5"
      && fin.state === "done" && fin.sig === SIG && fin.set.ok === true && fin.label === "NACA 0012" && fin.ncrit === 9 && alive === 0,
      `made ${made}, most at once ${most}, states ${states.map((s) => s.state + (s.done ?? "")).join(" ")}`);
    /* Pressing compute answers the page's request for the polars: that warning goes, and any other stays. */
    globalThis.__rpWarnLog = []; quiet(() => globalThis.__rpCompute()); await settle();
    const ups = globalThis.__rpWarnLog.filter((v) => typeof v === "function"), ask = "⚠ Compute the station polars for this blade first (under Section polar): x";
    check("compute clears the warning that asked for the polars, and no other warning",
      ups.length === 1 && ups[0](ask) === "" && ups[0]("⚠ The required 9999 N is more than this blade gives") === "⚠ The required 9999 N is more than this blade gives",
      `${ups.length} updates`);
    globalThis.__rpWarnLog = undefined;
    const before = made;
    globalThis.__rpStates = []; quiet(() => globalThis.__rpCompute());
    const again = globalThis.__rpStates.at(-1);
    check("compute again with the same blade: answered from the cache, no worker started", made === before && again?.state === "done" && again.sig === SIG);
    reset(); mode = "error"; posted.length = 0; globalThis.__rpKind = "computed"; quiet(() => page());
    quiet(() => globalThis.__rpCompute());
    const failed = await settle();
    check("a station the solver cannot finish: the run stops, names the station, and every worker is ended",
      failed.state === "failed" && /^The section solver stopped at r\/R 0\.\d{3}: stand-in failure$/.test(failed.message) && alive === 0, failed.message);
    mode = "done";

    /* A run with the polars computed. */
    reset(); globalThis.__rpKind = "computed"; globalThis.__rpSt = { state: "done", sig: SIG, label: "NACA 0012", ncrit: 9, set: SET };
    const p2 = page();
    check("the set ready: the page says so and lists the six stations with their Reynolds and Mach numbers and usable angles",
      p2.includes("Ready: 6 stations of NACA 0012, Ncrit 9.") && p2.includes("0.100 0.255") && /1\.000 2\.55\d 0\.493 -2° to 4° 8 supersonic somewhere/.test(p2)
      && /0\.88[78] 2\.26\d 0\.437 -2° to 6° 6 supersonic somewhere/.test(p2), p2.slice(p2.indexOf("r/R Re"), p2.indexOf("r/R Re") + 260));
    quiet(() => globalThis.__rpRun());
    const ran = globalThis.__rpOut, { stations: s1, polarLabel, polarNcrit, ...r1 } = ran ?? {}, { stations: s2, ...r2 } = RUN;
    check("pressing Run gives exactly what lib/bem-panel.js gives with the computed polars, and keeps the section and air it was run with",
      ran != null && JSON.stringify(r1) === JSON.stringify(r2) && JSON.stringify(s1) === JSON.stringify(s2) && polarLabel === "NACA 0012" && polarNcrit === 9 && globalThis.__rpWarn == null);
    globalThis.__rpShow = ran; globalThis.__rpSt = { state: "done", sig: "a later set", label: "NACA 4412", ncrit: 6, set: SET };
    const p3 = page();
    check("the results name the computed polars and print the TN-626 bands measured in section 5, and drop the empirical polar's wording",
      p3.includes("Section polars computed at 6 stations (NACA 0012, Ncrit 9), interpolated in ln Re, nothing extrapolated")
      && p3.includes("Compressibility as the section solver has it (Kármán–Tsien, subsonic flow only)")
      && p3.includes(`this solver gives ${TN626_COMPUTED_TORQUE_BAND[0]} to +${TN626_COMPUTED_TORQUE_BAND[1]} % of the measured torque at the measured thrust, and ${TN626_COMPUTED_THRUST_BAND[0]}–${TN626_COMPUTED_THRUST_BAND[1]} % more thrust than measured at the measured collective`)
      && p3.includes("No rotor test at the sized rotor's Reynolds numbers has been run")
      && !p3.includes("Incompressible (M_tip") && !p3.includes("Cl straight to 10°") && p3.includes(`FM=${RUN.FM}`));
    reset(); globalThis.__rpKind = "computed"; globalThis.__rpSt = { state: "done", sig: "another blade", label: "NACA 0012", ncrit: 9, set: SET };
    const p4 = page();
    quiet(() => globalThis.__rpRun());
    check("a set computed for another blade is not used: the page says so, and Run asks for the polars again",
      p4.includes("has changed since these were computed") && globalThis.__rpOut === null && /^⚠ Compute the station polars/.test(globalThis.__rpWarn ?? ""));
    /* The empirical polar's warnings (angles past its straight line, tip Mach) are not the computed polars' to give. */
    const steep = { ...SET, polar: (alpha) => ({ cl: 2 * alpha, cd: 0.012 }), usableAt: () => ({ lo: -20, hi: 30 }) };
    reset(); globalThis.__rpKind = "computed"; globalThis.__rpSt = { state: "done", sig: SIG, label: "NACA 0012", ncrit: 9, set: steep };
    quiet(() => page()); quiet(() => globalThis.__rpRun());
    const st2 = globalThis.__rpOut;
    check("a computed run with angles past 10 deg: solved, and none of the empirical polar's warnings is printed",
      st2?.ok === true && st2.computed === true && st2.pastLinear > 0 && globalThis.__rpWarn == null, `past 10 deg: ${st2?.pastLinear}, warning: ${globalThis.__rpWarn}`);
    const staleFor = (o) => { reset(); globalThis.__rpKind = "computed"; globalThis.__rpSt = { state: "done", sig: SIG, label: "NACA 0012", ncrit: 9, set: SET };
      Object.assign(globalThis, o); return page().includes("has changed since these were computed"); };
    check("another section (NACA 0015), air (dirty wind tunnel, Ncrit 6) or chord makes the NACA 0012, Ncrit 9 set stale; the same ones do not",
      staleFor({ __rpNaca: "0015" }) && staleFor({ __rpAir: "dirty-tunnel" }) && staleFor({ __rpChord: CHORD_R + 0.01 })
      && !staleFor({ __rpNaca: "NACA 0012" }) && !staleFor({ __rpAir: "average-tunnel" }) && !staleFor({ __rpChord: CHORD_R }));
    reset(); globalThis.__rpKind = "computed"; globalThis.__rpSt = { state: "done", sig: SIG, label: "NACA 0012", ncrit: 9, set: SET };
    quiet(() => page());
    quiet(() => globalThis.__rpRun());
    check("a run with the polars ready is marked computed, and the same blade on the empirical polar is not (validation/rotor-bem.mjs section 13 holds the empirical page)",
      globalThis.__rpOut?.computed === true && runTabBEM(SR, PI_, INPUTS).computed === false);
  } finally {
    rmSync(TMP, { recursive: true, force: true });
    for (const k of ["__rpShow", "__rpOut", "__rpRun", "__rpWarn", "__rpKind", "__rpSt", "__rpStates", "__rpCompute", "__rpNaca", "__rpAir", "__rpChord", "__rpWarnLog", "Worker"]) delete globalThis[k];
  }
}

console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) { console.log("ROTOR POLARS GATE FAILED"); process.exit(1); }
console.log("ROTOR POLARS GATE PASSED");
