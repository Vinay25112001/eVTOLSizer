/* =====================================================================
   MATERIALS AND MATERIAL INDICES GATE
   =====================================================================
   src/data/structural-materials.js holds eight airframe materials as
   their sources print them (MIL-HDBK-5J, NCAMP, Wood Handbook ch. 5);
   src/lib/ashby.js ranks them by the index of a job; MaterialsCard.jsx
   draws the ranking on the drone Components tab. This gate holds:

     1. AS PRINTED: every value as read off the rendered source page.
     2. TO SI: the conversions, the strength rule (the lower of tension
        and compression), the wood's two handbook corrections, and the
        US page's figures, which must come back to the printed ones.
     3. THE INDICES, NOT TRANSCRIBED: each job's part is SIZED here by
        bisection for every material (a tie, a thin tube, a square beam,
        a panel; stiff enough or strong enough) and the masses must come
        out in the ratios the index gives. The tube is sized with its
        exact second moment, so the index is checked as the thin-wall
        limit it is.
     4. WHAT IT FINDS: the six rankings.
     5. THE CARD: its chart (the guide line through the lightest, the
        ticks in the shown unit, one colour per family), its table, both
        unit systems, every job, the notes; its place in the tab.
   ===================================================================== */
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PRINTED, STRUCTURAL_MATERIALS, MATERIAL_SOURCES, KSI_MPA, LB_IN3_KG_M3, WOOD_SHEAR_CORRECTION, WOOD_MOISTURE, materialById,
} from "../src/data/structural-materials.js";
import { DESIGN_CASES, LIMITS, materialIndex, rankMaterials, guideSlope } from "../src/lib/ashby.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const M = (id) => materialById(id);

console.log("MATERIALS AND MATERIAL INDICES GATE");

/* ── 1. AS PRINTED ──────────────────────────────────────────────────── */
console.log("\n1. As printed, read off the rendered pages");
const metal = (id, basis, Ftu, Fty, Fcy, E, G, mu, omega) => check(`${id}: ${basis}-basis Ftu ${Ftu}, Fty ${Fty}, Fcy ${Fcy} ksi; E ${E}, G ${G} Msi; μ ${mu}; ω ${omega} lb/in³`,
  (({ source, where, form, ...v }) => same(v, { basis, Ftu, Fty, Fcy, E, G, mu, omega }))(PRINTED[id]), JSON.stringify(PRINTED[id]));
metal("2024-T3", "A", 64, 47, 39, 10.5, 4.0, 0.33, 0.100);
metal("6061-T6", "A", 42, 36, 35, 9.9, 3.8, 0.33, 0.098);
metal("7075-T6", "A", 78, 70, 69, 10.3, 3.9, 0.33, 0.101);
metal("Ti-6Al-4V", "A", 134, 126, 133, 16.0, 6.2, 0.31, 0.160);
metal("AISI 4130", "S", 95, 75, 75, 29.0, 11.0, 0.32, 0.283);
const lam = (id, UNT, UNC, E, rho) => check(`${id}: 25/50/25 mean UNT ${UNT}, UNC ${UNC} ksi, E ${E} Msi, ${rho} g/cm³`,
  (({ source, where, form, ...v }) => same(v, { basis: "mean", UNT, UNC, E, rho_gcc: rho }))(PRINTED[id]), JSON.stringify(PRINTED[id]));
lam("IM7/8552", 104.69, 87.05, 8.39, 1.58);
lam("AS4 PW/8552S", 83.82, 90.57, 6.75, 1.57);
check("Sitka spruce, 12 % moisture: SG 0.40, MOE 10,800 MPa, MOR 70,000 kPa, compression parallel 38,700 kPa (Table 5-3a)",
  (({ source, where, form, ...v }) => same(v, { basis: "mean", SG: 0.40, MOE_MPa: 10800, MOR_kPa: 70000, Cpar_kPa: 38700 }))(PRINTED["Sitka spruce"]));
const dataText = readFileSync("src/data/structural-materials.js", "utf8");
check("Eight materials, frozen, from the three sources only (no MatWeb, no ASM)",
  STRUCTURAL_MATERIALS.length === 8 && Object.isFrozen(STRUCTURAL_MATERIALS) && STRUCTURAL_MATERIALS.every(Object.isFrozen) && Object.isFrozen(PRINTED)
  && same(Object.keys(MATERIAL_SOURCES), ["hdbk5j", "ncampIm7", "ncampAs4", "wood"])
  && Object.values(PRINTED).every((p) => p.source in MATERIAL_SOURCES && p.where.length > 8 && p.form.length > 8)
  && !/matweb/i.test(dataText.replace(/MatWeb and ASM are not used/, "")) && !/\bASM\b/.test(dataText.replace(/MatWeb and ASM are not used/, "")),
  STRUCTURAL_MATERIALS.map((m) => m.id).join(", "));

/* ── 2. TO SI ───────────────────────────────────────────────────────── */
console.log("\n2. To SI, and back");
check("1 ksi = 1000 lbf/in² = 6.894757 MPa; 1 lb/in³ = 27,679.9 kg/m³ (exact definitions of lbf, lb and in)",
  near(KSI_MPA, 1000 * 4.4482216152605 / 0.0254 ** 2 / 1e6, 1e-12) && near(LB_IN3_KG_M3, 0.45359237 / 0.0254 ** 3, 1e-12),
  `${KSI_MPA} MPa, ${LB_IN3_KG_M3.toFixed(1)} kg/m³`);
const metals = STRUCTURAL_MATERIALS.filter((m) => m.family === "metal");
check("Metals: E = E × ksi in GPa (10³ ksi), strength = min(Fty, Fcy), density = ω × 27,679.9; which one governs is named",
  metals.length === 5 && metals.every((m) => {
    const p = PRINTED[m.id];
    const gov = p.Fcy < p.Fty ? "compression yield" : p.Fty < p.Fcy ? "tension yield" : "tension and compression yield";
    return near(m.E_GPa, p.E * KSI_MPA) && near(m.strength_MPa, Math.min(p.Fty, p.Fcy) * KSI_MPA) && near(m.rho, p.omega * LB_IN3_KG_M3) && m.governs === gov;
  }) && near(M("2024-T3").E_GPa, 72.39, 1e-4) && M("2024-T3").governs === "compression yield" && M("Ti-6Al-4V").governs === "tension yield"
  && M("AISI 4130").governs === "tension and compression yield",
  metals.map((m) => `${m.id} ${m.E_GPa.toFixed(1)} GPa ${m.strength_MPa.toFixed(0)} MPa ${m.rho.toFixed(0)} kg/m³`).join("; "));
check("Laminates: strength = min(UNT, UNC) (IM7 compression 600 MPa, AS4 PW tension 578 MPa); density g/cm³ × 1000",
  near(M("IM7/8552").strength_MPa, 87.05 * KSI_MPA) && M("IM7/8552").governs === "unnotched compression"
  && near(M("AS4 PW/8552S").strength_MPa, 83.82 * KSI_MPA) && M("AS4 PW/8552S").governs === "unnotched tension"
  && M("IM7/8552").rho === 1580 && M("AS4 PW/8552S").rho === 1570 && near(M("IM7/8552").E_GPa, 8.39 * KSI_MPA));
check("Spruce: MOE raised 10 % for shear (footnote c) = 11.88 GPa; density SG × 1000 × 1.12 = 448 kg/m³ (footnote b); compression parallel 38.7 MPa",
  WOOD_SHEAR_CORRECTION === 1.1 && WOOD_MOISTURE === 0.12 && near(M("Sitka spruce").E_GPa, 11.88) && near(M("Sitka spruce").rho, 448)
  && near(M("Sitka spruce").strength_MPa, 38.7) && M("Sitka spruce").governs === "compression parallel to grain");

/* ── 3. THE INDICES, BY SIZING ──────────────────────────────────────── */
console.log("\n3. The index, checked by sizing each part");
/* Geometric bisection on an increasing f: the x where f(x) = target. */
const solve = (f, target) => { let lo = 1e-12, hi = 10; for (let i = 0; i < 300; i++) { const mid = Math.sqrt(lo * hi); f(mid) < target ? (lo = mid) : (hi = mid); } return Math.sqrt(lo * hi); };
const Lspan = 0.5, R0 = 0.02, Wp = 0.1, Kt = 2e5, Ft = 2e3, Kb = 50, Mb = 2, Mt = 0.01;   // N/m and N·m; the tube's small enough for a thin wall
const Pa = (m) => ({ E: m.E_GPa * 1e9, s: m.strength_MPa * 1e6, rho: m.rho });
const k3 = (E, I) => 48 * E * I / Lspan ** 3;                                   // centre load, simply supported
const tubeI = (t) => Math.PI / 4 * ((R0 + t / 2) ** 4 - (R0 - t / 2) ** 4);     // exact, not thin-wall
const PARTS = {
  "tie stiffness": [(m) => { const { E, rho } = Pa(m); return rho * solve((A) => E * A / Lspan, Kt) * Lspan; }, "tie", "stiffness"],
  "tie strength": [(m) => { const { s, rho } = Pa(m); return rho * solve((A) => s * A, Ft) * Lspan; }, "tie", "strength"],
  "thin tube, bending stiffness": [(m) => { const { E, rho } = Pa(m); return rho * 2 * Math.PI * R0 * solve((t) => k3(E, tubeI(t)), Kb) * Lspan; }, "tie", "stiffness"],
  "thin tube, bending strength": [(m) => { const { s, rho } = Pa(m); return rho * 2 * Math.PI * R0 * solve((t) => s * tubeI(t) / (R0 + t / 2), Mt) * Lspan; }, "tie", "strength"],
  "square beam, stiffness": [(m) => { const { E, rho } = Pa(m); return rho * solve((b) => k3(E, b ** 4 / 12), Kb) ** 2 * Lspan; }, "beam", "stiffness"],
  "square beam, strength": [(m) => { const { s, rho } = Pa(m); return rho * solve((b) => s * b ** 3 / 6, Mb) ** 2 * Lspan; }, "beam", "strength"],
  "panel, stiffness": [(m) => { const { E, rho } = Pa(m); return rho * Wp * solve((t) => k3(E, Wp * t ** 3 / 12), Kb) * Lspan; }, "panel", "stiffness"],
  "panel, strength": [(m) => { const { s, rho } = Pa(m); return rho * Wp * solve((t) => s * Wp * t ** 2 / 6, Mb) * Lspan; }, "panel", "strength"],
};
for (const [name, [mass, job, limit]] of Object.entries(PARTS)) {
  const ranked = rankMaterials(STRUCTURAL_MATERIALS, job, limit);
  const masses = new Map(STRUCTURAL_MATERIALS.map((m) => [m.id, mass(m)]));
  const lightest = Math.min(...masses.values());
  const worst = Math.max(...ranked.map((r) => Math.abs(masses.get(r.m.id) / lightest / r.relMass - 1)));
  const tol = name.startsWith("thin tube") ? 1e-5 : 1e-9;
  check(`${name}: sized masses in the ratios of ${job} ${limit}'s index, lightest first`, worst < tol
    && ranked.every((r, i) => i === 0 || masses.get(r.m.id) >= masses.get(ranked[i - 1].m.id)), `worst ratio error ${worst.toExponential(1)}`);
}
check("The exponents: tie 1 and 1, beam ½ and ⅔, panel ⅓ and ½; frozen; an unknown job or limit throws",
  same(Object.values(DESIGN_CASES).map((c) => [c.nE, c.nS]), [[1, 1], [1 / 2, 2 / 3], [1 / 3, 1 / 2]]) && Object.isFrozen(DESIGN_CASES)
  && same(LIMITS, ["stiffness", "strength"]) && (() => { try { materialIndex(M("2024-T3"), "shell", "stiffness"); return false; } catch { return true; } })()
  && (() => { try { materialIndex(M("2024-T3"), "tie", "cost"); return false; } catch { return true; } })());

/* ── 4. WHAT IT FINDS ───────────────────────────────────────────────── */
console.log("\n4. What it finds");
const order = (job, limit) => rankMaterials(STRUCTURAL_MATERIALS, job, limit).map((r) => `${r.m.id} ${r.relMass.toFixed(2)}`).join(", ");
const EXPECT = {
  "tie stiffness": "IM7/8552 1.00, AS4 PW/8552S 1.24, Sitka spruce 1.38, 2024-T3 1.40, AISI 4130 1.43, 7075-T6 1.44, 6061-T6 1.45, Ti-6Al-4V 1.47",
  "tie strength": "IM7/8552 1.00, AS4 PW/8552S 1.03, Ti-6Al-4V 1.94, 7075-T6 2.23, 2024-T3 3.91, 6061-T6 4.27, Sitka spruce 4.40, AISI 4130 5.75",
  "beam stiffness": "Sitka spruce 1.00, IM7/8552 1.60, AS4 PW/8552S 1.77, 2024-T3 2.50, 6061-T6 2.53, 7075-T6 2.55, Ti-6Al-4V 3.24, AISI 4130 4.26",
  "beam strength": "IM7/8552 1.00, AS4 PW/8552S 1.02, Sitka spruce 1.76, 7075-T6 2.07, Ti-6Al-4V 2.19, 2024-T3 2.99, 6061-T6 3.15, AISI 4130 5.48",
  "panel stiffness": "Sitka spruce 1.00, IM7/8552 2.08, AS4 PW/8552S 2.22, 6061-T6 3.38, 2024-T3 3.38, 7075-T6 3.44, Ti-6Al-4V 4.70, AISI 4130 6.82",
  "panel strength": "IM7/8552 1.00, AS4 PW/8552S 1.01, Sitka spruce 1.12, 7075-T6 1.99, Ti-6Al-4V 2.33, 2024-T3 2.62, 6061-T6 2.71, AISI 4130 5.34",
};
for (const [k, v] of Object.entries(EXPECT)) { const [job, limit] = k.split(" "); check(`${k}: ${v.split(", ").slice(0, 3).join(", ")} …`, order(job, limit) === v, order(job, limit)); }
check("Bases as the sources set them: metals A (4130 S), laminates and spruce means",
  STRUCTURAL_MATERIALS.map((m) => m.basis).join("") === "AAAASmeanmeanmean");

/* ── 5. THE CARD ────────────────────────────────────────────────────── */
console.log("\n5. The card");
check("The guide line's slope is 1/n: stiffness 1, 2, 3; strength 1, 1.5, 2; a material moved along it keeps the index",
  same(["tie", "beam", "panel"].map((j) => guideSlope(j, "stiffness")), [1, 2, 3]) && same(["tie", "beam", "panel"].map((j) => guideSlope(j, "strength")), [1, 1.5, 2])
  && ["tie", "beam", "panel"].every((j) => LIMITS.every((l) => { const b = M("7075-T6"); const f = 2.7 ** guideSlope(j, l);
    const moved = { ...b, rho: b.rho * 2.7, E_GPa: b.E_GPa * f, strength_MPa: b.strength_MPa * f };
    return near(materialIndex(moved, j, l), materialIndex(b, j, l), 1e-12); })));

const dir = mkdtempSync(join(process.cwd(), "node_modules", ".materials-"));
const src = (p) => JSON.stringify(join(process.cwd(), p).replace(/\\/g, "/"));
writeFileSync(join(dir, "entry.jsx"), [
  `export { default as MaterialsCard, display, logTicks, chartDomain, PLOT, labelBox, CHAR_W } from ${src("src/classes/drone/MaterialsCard.jsx")};`,
  `export { UnitSystemProvider } from ${src("src/lib/unit-system.jsx")};`,
  `export { SC } from ${src("src/lib/theme.js")};`,
].join("\n"));
let C;
try {
  await build({ entryPoints: [join(dir, "entry.jsx")], outfile: join(dir, "bundle.mjs"), bundle: true, format: "esm", platform: "node", jsx: "automatic",
    logLevel: "error", external: ["react", "react-dom", "react/jsx-runtime"] });
  C = await import(pathToFileURL(join(dir, "bundle.mjs")).href);
} finally { rmSync(dir, { recursive: true, force: true }); }

check("The US page's figures come back to the printed ones: metals' E (Msi), min(Fty, Fcy) (ksi), ω (lb/in³); laminates' E and strength",
  metals.every((m) => { const d = C.display(m, "IMP"), p = PRINTED[m.id];
    return near(d.E, p.E) && near(d.s, Math.min(p.Fty, p.Fcy)) && near(d.rho, p.omega) && d.Eu === "Msi" && d.su === "ksi" && d.rhou === "lb/in³"; })
  && near(C.display(M("IM7/8552"), "IMP").s, 87.05) && near(C.display(M("AS4 PW/8552S"), "IMP").E, 6.75)
  && same(Object.values(C.display(M("2024-T3"), "SI")).filter((v) => typeof v === "string"), ["GPa", "MPa", "kg/m³"]));
const labels = (t) => t.map(([, l]) => l).join(" ");
check("Ticks at 1 and 3 × each power of ten in the unit shown: SI 1 … 1,000 GPa, US 0.3 … 100 Msi; density SI 100 … 10,000, US 0.01 … 0.3",
  labels(C.logTicks(1, 1000, 1)) === "1 3 10 30 100 300 1,000" && labels(C.logTicks(1, 1000, KSI_MPA)) === "0.3 1 3 10 30 100"
  && labels(C.logTicks(100, 10000, 1)) === "100 300 1,000 3,000 10,000" && labels(C.logTicks(100, 10000, LB_IN3_KG_M3)) === "0.01 0.03 0.1 0.3"
  && near(C.logTicks(1, 1000, KSI_MPA)[1][0], KSI_MPA), `${labels(C.logTicks(1, 1000, KSI_MPA))} | ${labels(C.logTicks(100, 10000, LB_IN3_KG_M3))}`);

const render = (system, job, limit) => {
  globalThis.window = { location: { search: `?units=${system}` }, localStorage: { getItem: () => null, setItem() {} } };
  return renderToStaticMarkup(h(C.UnitSystemProvider, null, h(C.MaterialsCard, job ? { initialJob: job, initialLimit: limit } : {})));
};
const si = render("SI"), us = render("IMP");
const rowsOf = (html) => [...html.matchAll(/<tr data-row="([^"]+)"/g)].map((m) => m[1]);
const cells = (html, id) => [...html.match(new RegExp(`<tr data-row="${id.replace(/[/]/g, "\\/")}"[\\s\\S]*?</tr>`))[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").trim());
const idx = (html) => html.match(/data-materials="index-text"[^>]*>([\s\S]*?)<\/span>/)?.[1];
check("SI page, beam stiffness by default: eight rows lightest first, Sitka spruce named, E½ / ρ (a superscript), GPa, MPa and kg/m³",
  same(rowsOf(si), rankMaterials(STRUCTURAL_MATERIALS, "beam", "stiffness").map((r) => r.m.id)) && /lightest here: <b[^>]*>Sitka spruce<\/b>/.test(si)
  && idx(si) === "E<sup>½</sup> / ρ" && si.includes("E to the power ½ over ρ") && si.includes("E (GPa)") && si.includes("Strength (MPa)") && si.includes("Density (kg/m³)") && si.includes("density (kg/m³)"),
  rowsOf(si).join(", "));
check("US page: Msi, ksi and lb/in³ throughout; 2024-T3's row reads 10.5, 39, 0.100 as printed; no SI unit left",
  us.includes("E (Msi)") && us.includes("Strength (ksi)") && us.includes("Density (lb/in³)") && !/GPa|MPa|kg\/m³/.test(us)
  && same(cells(us, "2024-T3").slice(3, 6), ["10.5", "39", "0.100"]) && same(cells(si, "2024-T3").slice(3, 6), ["72.4", "269", "2,768"]),
  cells(us, "2024-T3").slice(3, 6).join(" / "));
const six = ["tie", "beam", "panel"].flatMap((j) => LIMITS.map((l) => [j, l]));
const IDX = { "tie stiffness": "E / ρ", "tie strength": "σ / ρ", "beam stiffness": "E<sup>½</sup> / ρ", "beam strength": "σ<sup>⅔</sup> / ρ",
  "panel stiffness": "E<sup>⅓</sup> / ρ", "panel strength": "σ<sup>½</sup> / ρ" };
check("Every job and limit: the table's order is the ranking's, the lightest named, its index, the chart titled by the property",
  six.every(([j, l]) => { const html = render("SI", j, l), r = rankMaterials(STRUCTURAL_MATERIALS, j, l);
    return same(rowsOf(html), r.map((x) => x.m.id)) && idx(html) === IDX[`${j} ${l}`] && html.includes(`lightest here: <b style="color:${C.SC.text}">${r[0].m.id}</b>`)
      && html.includes(l === "stiffness" ? "Young&#x27;s modulus E (GPa)" : "strength (MPa)")
      && html.includes(`aria-pressed="true" style`) && new RegExp(`data-job="${j}" aria-pressed="true"`).test(html) && new RegExp(`data-limit="${l}" aria-pressed="true"`).test(html); }));
const pt = (html, id) => { const g = html.match(new RegExp(`<g data-point="${id.replace(/[/]/g, "\\/")}">[\\s\\S]*?</g>`))[0];
  const c = [...g.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="5" fill="([^"]+)"/g)][0]; return { x: +c[1], y: +c[2], fill: c[3], title: g.match(/<title>([^<]*)<\/title>/)?.[1] ?? "" }; };
check("The dashed line of equal index passes through the lightest material's point, in every job",
  six.every(([j, l]) => { const html = render("SI", j, l), best = rankMaterials(STRUCTURAL_MATERIALS, j, l)[0].m.id;
    const g = html.match(/<line data-materials="guide"[^>]*x1="([-\d.e]+)" y1="([-\d.e]+)" x2="([-\d.e]+)" y2="([-\d.e]+)"/); const p = pt(html, best);
    if (!g) return false; const [x1, y1, x2, y2] = g.slice(1).map(Number);
    return Math.abs((x2 - x1) * (p.y - y1) - (y2 - y1) * (p.x - x1)) / Math.hypot(x2 - x1, y2 - y1) < 1e-6; }));
check("The line's slope on the log-log chart is 1/n in every job (E or σ against ρ), drawn across the whole density range",
  six.every(([j, l]) => { const html = render("SI", j, l), { W, H, L, R, TOP, B } = C.PLOT, d = C.chartDomain(l);
    const [x1, y1, x2, y2] = html.match(/<line data-materials="guide"[^>]*x1="([-\d.e]+)" y1="([-\d.e]+)" x2="([-\d.e]+)" y2="([-\d.e]+)"/).slice(1).map(Number);
    const decadesY = -(y2 - y1) / (H - TOP - B) * Math.log10(d.hi / d.lo), decadesX = (x2 - x1) / (W - L - R) * 2;
    return near(x1, L) && near(x2, W - R) && near(decadesY / decadesX, guideSlope(j, l), 1e-9); }));
const ticks = (html, axis) => [...html.matchAll(new RegExp(`data-tick-${axis}="([^"]+)"`, "g"))].map((m) => m[1]).join(" ");
check("The US page's chart reads round US figures: 0.3 … 100 Msi and 0.01 … 0.3 lb/in³; strength 3 … 1,000 ksi; the SI page 1 … 1,000 GPa",
  ticks(us, "y") === "0.3 1 3 10 30 100" && ticks(us, "x") === "0.01 0.03 0.1 0.3" && ticks(render("IMP", "tie", "strength"), "y") === "3 10 30 100 300 1,000"
  && ticks(si, "y") === "1 3 10 30 100 300 1,000" && ticks(si, "x") === "100 300 1,000 3,000 10,000", `${ticks(us, "y")} | ${ticks(us, "x")}`);
/* The labels as drawn: each one's box (the card's own width estimate; the Edge probe measures the real ones). */
const drawn = (html) => STRUCTURAL_MATERIALS.map((m) => {
  const g = html.match(new RegExp(`<g data-point="${m.id.replace(/[/]/g, "\\/")}">[\\s\\S]*?</g>`))[0];
  const tx = g.match(/<text x="([-\d.e]+)" y="([-\d.e]+)"[^>]*>([^<]*)<\/text>/), ld = g.match(/<line data-leader="true" x1="([-\d.e]+)" y1="([-\d.e]+)" x2="([-\d.e]+)" y2="([-\d.e]+)"/);
  return { id: m.id, dot: pt(html, m.id), box: C.labelBox(tx[3], +tx[1], +tx[2]), name: tx[3], leader: ld && ld.slice(1).map(Number) };
});
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
let leaders = 0;
const layoutBad = six.flatMap(([j, l]) => { const html = render("SI", j, l), d = drawn(html), { W, H, L, R, TOP, B } = C.PLOT, bad = [];
  for (const a of d) {
    if (a.name !== a.id) bad.push(`${j}/${l}: ${a.id} labelled ${a.name}`);
    if (a.box.x0 < L || a.box.x1 > W - R || a.box.y0 < TOP || a.box.y1 > H - B) bad.push(`${j}/${l}: ${a.id} outside`);
    for (const b of d) {
      if (b.id > a.id && overlap(a.box, b.box)) bad.push(`${j}/${l}: ${a.id} / ${b.id}`);
      if (b.id !== a.id && overlap(a.box, { x0: b.dot.x - 6, y0: b.dot.y - 6, x1: b.dot.x + 6, y1: b.dot.y + 6 })) bad.push(`${j}/${l}: ${a.id} on ${b.id}'s dot`);
    }
    if (a.leader) { leaders++;
      const [x1, y1, x2, y2] = a.leader, onEdge = Math.abs(x2 - (a.box.x0 > a.dot.x ? a.box.x0 : a.box.x1)) < 1e-9 && y2 > a.box.y0 && y2 < a.box.y1;
      if (!(near(x1, a.dot.x) && near(y1, a.dot.y) && onEdge)) bad.push(`${j}/${l}: ${a.id}'s leader`); }
    else if (Math.hypot((a.box.x0 + a.box.x1) / 2 - a.dot.x, (a.box.y0 + a.box.y1) / 2 - a.dot.y) > a.box.x1 - a.box.x0) bad.push(`${j}/${l}: ${a.id} far, no leader`);
  }
  return bad; });
check("Labels, every job: each names its point, inside the plot, on no other label or dot; a far one has a leader from its dot to its near edge",
  layoutBad.length === 0 && leaders > 0, `${layoutBad.slice(0, 4).join("; ")} (${leaders} leaders)`);
/* The density labels are centred on their ticks: half of each must fit inside the drawing (estimated width). */
const tickX = (html) => [...html.matchAll(/<g data-tick-x="([^"]+)"><line[^>]*>(?:<\/line>)?<text x="([-\d.e]+)"/g)].map(([, label, x]) => [label, +x]);
const tickOut = (html) => tickX(html).filter(([label, x]) => x - label.length * C.CHAR_W / 2 < 0 || x + label.length * C.CHAR_W / 2 > C.PLOT.W).map(([l]) => l);
const siT = render("SI", "beam", "stiffness"), usT = render("IMP", "beam", "stiffness");
check("The density labels fit inside the drawing on both pages (10,000 kg/m³ at the right edge included)",
  tickX(siT).length === 5 && tickX(usT).length === 4 && tickX(siT).at(-1)[0] === "10,000" && [...tickOut(siT), ...tickOut(usT)].length === 0,
  `${tickX(siT).map(([l, x]) => `${l}@${x.toFixed(0)}`).join(" ")} | out: ${[...tickOut(siT), ...tickOut(usT)].join(", ")}`);
const HUE = { metal: C.SC.blue, composite: C.SC.teal, wood: C.SC.amber };
check("One colour per family, three in all, never per rank; the legend names the three families",
  STRUCTURAL_MATERIALS.every((m) => pt(si, m.id).fill === HUE[m.family] && pt(render("SI", "tie", "strength"), m.id).fill === HUE[m.family])
  && new Set(Object.values(HUE)).size === 3 && ["metal", "carbon/epoxy laminate", "wood"].every((f) => si.match(/data-materials="legend"[\s\S]*?<\/div>/)[0].includes(f)));
check("Each point's hover names it, its family, E, strength, density and its part mass; a wider target under it",
  STRUCTURAL_MATERIALS.every((m) => { const t = pt(us, m.id).title; return t.startsWith(m.id) && /E [\d.]+ Msi, strength [\d,]+ ksi, density [\d.]+ lb\/in³; part mass [\d.]+ × the lightest/.test(t); })
  && (si.match(/r="11" fill="transparent"/g) || []).length === 8);
check("The notes: A/S-basis against means, laminates at a hole, spruce's 10 %, and what the index leaves out",
  ["design allowables (A-basis, 4130 S-basis)", "so the table favours them", "their strength falls\n        at a hole".replace(/\n\s+/, " "), "raised 10 % for shear",
   "buckling of a thin wall, joints, fatigue, damage and cost"].every((s) => si.replace(/\s+/g, " ").includes(s)));
check("The product form and the source cell keep the handbook's own words (data-units=\"as-stated\")",
  (si.match(/<div data-units="as-stated"/g) || []).length === 8 && (si.match(/<td data-units="as-stated"/g) || []).length === 8
  && us.includes("sheet, 0.010-0.128 in"));

const studio = readFileSync("src/classes/drone/DroneStudio.jsx", "utf8");
const comp = studio.slice(studio.indexOf('{tab === "components" && ('), studio.indexOf('{tab === "propulsion" && ('));
check("Placed at the end of the drone Components tab, after the motors card",
  /\nimport MaterialsCard from "\.\/MaterialsCard\.jsx";\r?\n/.test(studio) && (studio.match(/<MaterialsCard \/>/g) || []).length === 1
  && /<\/Card>\r?\n\s+<MaterialsCard \/>\r?\n\s+<\/div>\r?\n\s+\)\}\s*$/.test(comp));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p.replace(/\\/g, "/")]; });
const users = walk("src").filter((p) => /\.(jsx?|mjs)$/.test(p) && /structural-materials\.js|lib\/ashby\.js|\.\/ashby\.js/.test(readFileSync(p, "utf8")));
check("Only the card reads the materials and the index; the aircraft wing's MATERIALS are untouched",
  same(users, ["src/classes/drone/MaterialsCard.jsx"]) && !/structural-materials|ashby/.test(readFileSync("src/classes/aircraft/wing-structure.js", "utf8")), users.join(", "));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
