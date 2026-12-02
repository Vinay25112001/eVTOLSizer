/* =====================================================================
   WING STATION GATE — one wing, one station, in every view (F-G01, F-G05)
   =====================================================================
   The aircraft classes had two wing stations. generalArrangement() put
   the wing at a fraction of fuselage length; balance.js placed it by
   Scholz (10.24). The general arrangement drew the wing at the first and
   the MAC bar, CG envelope and gear at the second, 2.766 m apart on the
   transport and with the MAC bar wholly aft of the drawn trailing edge on
   the trainer (audit F-G01). The front view added a dihedral rise to the
   nacelles and propellers that the side view and the 14 CFR 25.925(a)
   clearance check do not have, drawing the turboprop's propeller 2.84x
   the clearance the verdict assessed (F-G05).

   What this gate asks, in three kinds:

   DATA. placedArrangement() carries the balance model's root leading
   edge exactly; the reference trapezoid it draws has the balance model's
   LEMAC on its leading edge at y_MAC and the MAC as its chord there; wing
   pods sit at their convention lead ahead of THAT leading edge; the Build
   · Fly plan and the fuselage's wing frames read the same station.

   THE DRAWING ITSELF. The general arrangement is rendered to SVG for every
   class and measured: the drawn leading and trailing edges at the MAC
   bar's own spanwise station must be the MAC bar's ends, and the
   propeller's lowest point must stand above the drawn ground line by the
   clearance the 25.925(a) verdict reports, in the side view AND the front
   view. The rendered coordinates are rounded to 1 mm by the drawing's own
   pts(), so the bound is 2 mm.

   MUTANTS. The drawing is rebuilt from altered source, one defect at a
   time, and each measurement above must FAIL on the defect it exists for:
   the wing put back at the convention, the planform started at the body
   side, and the front view's dihedral rise restored.
   ===================================================================== */
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as E from "../src/classes/aircraft/engine.js";
import { balanceOf } from "../src/classes/aircraft/balance.js";
import { generalArrangement, macOf, val } from "../src/classes/aircraft/geometry.js";
import { gearOf } from "../src/classes/aircraft/gear.js";
import { fuselageStructure } from "../src/classes/aircraft/fuselage-structure.js";
import { placedArrangement, placedFuselageStructure, wingLeadingEdgeAt, wingChordAt } from "../src/classes/aircraft/placed-arrangement.js";
import { buildPlanOf } from "../src/classes/aircraft/build-fly/plan.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

const TYPES = Object.keys(E.AIRCRAFT_TYPES);
const RES = Object.fromEntries(TYPES.map((t) => [t, E.designAircraft({ type: t })]));

console.log("WING STATION GATE — one wing, one station, in every view\n");

/* ── 1. DATA ─────────────────────────────────────────────────────────── */
console.log("-- the placed arrangement carries the balance model's wing --");
const moved = [];
for (const t of TYPES) {
  const r = RES[t], bal = balanceOf(r), ga = generalArrangement(r), P = placedArrangement(r);
  check(P.wingPlacement?.placed === true && val(P.wing.rootLE) === bal.xWingRootLE
        && P.wing.rootLE.sized === true && /Scholz \(10\.24\)/.test(P.wing.rootLE.cite),
    `${t}: the root leading edge IS balance.js's xWingRootLE, marked computed and cited`,
    `${val(P.wing.rootLE).toFixed(4)} m (convention ${val(ga.wing.rootLE).toFixed(4)} m, moved ${(val(P.wing.rootLE) - val(ga.wing.rootLE) >= 0 ? "+" : "")}${(val(P.wing.rootLE) - val(ga.wing.rootLE)).toFixed(3)} m = ${(100 * (val(P.wing.rootLE) - val(ga.wing.rootLE)) / bal.mac).toFixed(1)} % MAC)`);
  moved.push(Math.abs(val(P.wing.rootLE) - val(ga.wing.rootLE)));
  const M = macOf({ area: P.wing.area, span: P.wing.span, taper: P.wing.taper, sweepC4Deg: P.wing.sweepDeg });
  check(near(wingLeadingEdgeAt(P.wing, val(P.wing.rootLE), M.yMac), bal.xLemac, 1e-9)
        && near(wingChordAt(P.wing, M.yMac), bal.mac, 1e-9) && near(M.yMac, bal.yMac, 1e-12),
    `${t}: the drawn trapezoid's leading edge at y_MAC is the LEMAC, and its chord there is the MAC`,
    `LE ${wingLeadingEdgeAt(P.wing, val(P.wing.rootLE), M.yMac).toFixed(4)} = LEMAC ${bal.xLemac.toFixed(4)} m; chord ${wingChordAt(P.wing, M.yMac).toFixed(4)} = MAC ${bal.mac.toFixed(4)} m`);
  const pods = P.nacelles.filter((n) => n.eta != null);
  const baseLead = ga.nacelles.filter((n) => n.eta != null)
    .map((n) => (val(ga.wing.rootLE) + Math.abs(n.y) * Math.tan((ga.wing.sweepDeg * Math.PI) / 180) - n.x) / n.l);
  check(pods.every((n, i) => near(wingLeadingEdgeAt(P.wing, val(P.wing.rootLE), n.y) - n.x, baseLead[i] * n.l, 1e-9))
        && P.props.every((p) => p.x === 0 || pods.some((n) => n.x === p.x && n.y === p.y) || ga.engineLocation !== "wing"),
    `${t}: wing pods keep their convention lead ahead of THIS leading edge, and their propellers move with them`,
    pods.length ? `${pods.length} pods, lead ${baseLead.map((v) => v.toFixed(2)).join(", ")} of nacelle length` : "no wing pods on this class");
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const { rootLE: _a, ...wingRestP } = P.wing, { rootLE: _b, ...wingRestG } = ga.wing;
  check(same(P.ht, ga.ht) && same(P.vt, ga.vt) && same(P.fuselage, ga.fuselage) && same(wingRestP, wingRestG)
        && P.groundZ === ga.groundZ && same(P.nacelles.filter((n) => n.eta == null), ga.nacelles.filter((n) => n.eta == null))
        && same(P.nacelles.map((n) => [n.y, n.z, n.d, n.l]), ga.nacelles.map((n) => [n.y, n.z, n.d, n.l])),
    `${t}: nothing but the wing station and what hangs off the wing moves`, "");

  const plan = buildPlanOf(r);
  const leFact = plan.ok !== false && plan.steps.flatMap((s) => s.facts).find((f) => f.label === "Leading edge at the root");
  check(plan.ok !== false && plan.wing.rootLE === bal.xWingRootLE && leFact?.value === bal.xWingRootLE && leFact.prov === "sized",
    `${t}: the Build · Fly plan builds and prints the same station`,
    `plan ${plan.wing?.rootLE?.toFixed(4)} m, fact "${leFact?.label}" ${leFact?.value?.toFixed?.(4)} (${leFact?.prov})`);

  const fsP = placedFuselageStructure(r), fsB = fuselageStructure(r);
  const spar = (fs) => fs.heavy.filter((h) => /wing (front|rear) spar/.test(h.label));
  const sp = spar(fsP);
  check(sp.length === 2 && sp.every((h) => h.sized === true)
        && near(sp[1].x - sp[0].x, (sp[1].x - val(P.wing.rootLE)) - (sp[0].x - val(P.wing.rootLE)), 1e-12)
        && sp.every((h) => h.x > bal.xWingRootLE && h.x < bal.xWingRootLE + P.wing.root),
    `${t}: the fuselage's wing-attachment frames sit on the placed wing's root chord, marked computed`,
    sp.map((h) => `${h.label} ${h.x.toFixed(3)} m`).join(", "));
  check(spar(fsB).every((h) => h.sized === false),
    `${t}: called without a placement, the frames still say they are a convention`, "");
}
check(Math.max(...moved) > 1.0,
  "the convention and the placement genuinely differ, so the checks above are not vacuous",
  `largest move ${Math.max(...moved).toFixed(3)} m`);

/* Two-stage exactness: placing the wing must not move anything the
   placement was computed from. balance.js reads the arrangement for its
   length, planform, pod spans and tails, never the wing's own station or
   a pod's x. */
const balSrc = readFileSync(join(ROOT, "src/classes/aircraft/balance.js"), "utf8");
check(!/ga\.wing\.rootLE/.test(balSrc) && !/\.nacelles[^;]*\.x\b/.test(balSrc) && !/ga\.props[^;]*\.x\b/.test(balSrc),
  "balance.js never reads the wing's station or a pod's x, so placing the wing cannot move its own input", "");

/* ── 2. THE DRAWING, RENDERED ────────────────────────────────────────── */
const { build } = await import("esbuild");
const dir = mkdtempSync(join(ROOT, "node_modules", ".wing-station-"));
const GA_PATH = join(ROOT, "src/classes/aircraft/GeneralArrangement.jsx").replace(/\\/g, "/");
writeFileSync(join(dir, "entry.jsx"), `import { renderToStaticMarkup } from "react-dom/server";
import { GeneralArrangement } from "${GA_PATH}";
export const render = (result) => renderToStaticMarkup(<GeneralArrangement result={result} />);`);
let nBuild = 0;
async function renderer(mutate) {
  const out = join(dir, `ga${nBuild++}.mjs`);
  await build({
    entryPoints: [join(dir, "entry.jsx")], outfile: out, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", logLevel: "error", define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "recharts", "three"],
    nodePaths: [join(ROOT, "node_modules")],
    plugins: mutate ? [{ name: "mutant", setup(b) {
      b.onLoad({ filter: /GeneralArrangement\.jsx$/ }, () => {
        const src = readFileSync(GA_PATH, "utf8").replace(/\r\n/g, "\n");
        const m = mutate(src);
        if (m === src) throw new Error("mutant did not apply");
        return { contents: m, loader: "jsx", resolveDir: dirname(GA_PATH) };
      });
    } }] : [],
  });
  return (await import(pathToFileURL(out).href)).render;
}

const num = (s) => Number(s);
const pointsOf = (s) => s.trim().split(/\s+/).map((p) => p.split(",").map(num));
/* Measure one rendered sheet. Views are cut at their own labels, which
   each view draws last. */
function measure(svg) {
  const iPlan = svg.indexOf(">PLAN<"), iSide = svg.indexOf(">SIDE<"), iFront = svg.indexOf(">FRONT<");
  const plan = svg.slice(0, iPlan), side = svg.slice(iPlan, iSide), front = svg.slice(iSide, iFront);
  const out = {};
  const mac = /<g><line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"[^>]*><\/line><line [^>]*><\/line><text[^>]*>MAC /.exec(plan);
  if (mac) {
    const [x1, y1, x2] = [mac[1], mac[2], mac[3]].map(num);
    const polys = [...plan.matchAll(/<polygon points="([^"]+)"/g)].slice(0, 2).map((m) => pointsOf(m[1]));
    const w = polys.find((p) => p.length === 4 && Math.min(p[0][1], p[1][1]) <= y1 && y1 <= Math.max(p[0][1], p[1][1]));
    if (w) {
      const at = (a, b) => a[0] + ((y1 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
      out.macLE = x1; out.macTE = x2; out.wingLE = at(w[0], w[1]); out.wingTE = at(w[3], w[2]);
    }
  }
  const groundOf = (seg) => {
    const ls = [...seg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)" stroke="[^"]+" stroke-width="([^"]+)"/g)]
      .filter((m) => m[2] === m[4]).map((m) => ({ y: num(m[2]), w: num(m[5]), len: num(m[3]) - num(m[1]) }));
    const wMax = Math.max(...ls.map((l) => l.w));
    return ls.filter((l) => l.w === wMax).sort((a, b) => b.len - a.len)[0]?.y;
  };
  const sProps = [...side.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="\1" y2="([^"]+)" stroke="[^"]+" stroke-width="[^"]+" opacity="0.85"/g)]
    .map((m) => Math.max(num(m[2]), num(m[3])));
  const fProps = [...front.matchAll(/<circle cx="[^"]+" cy="([^"]+)" r="([^"]+)" fill="none"[^>]*stroke-dasharray/g)]
    .map((m) => num(m[1]) + num(m[2]));
  const gS = groundOf(side), gF = groundOf(front);
  if (sProps.length) out.sideClear = Math.min(...sProps.map((y) => gS - y));
  if (fProps.length) out.frontClear = Math.min(...fProps.map((y) => gF - y));
  return out;
}

const TOL = 2e-3;
function drawingChecks(render, tag, quiet = false) {
  const bad = [];
  for (const t of TYPES) {
    const r = RES[t], m = measure(render(r));
    const okMac = near(m.wingLE, m.macLE, TOL) && near(m.wingTE, m.macTE, TOL);
    if (!okMac) bad.push(`${t} MAC: wing LE ${m.wingLE?.toFixed(3)} vs ${m.macLE?.toFixed(3)}, TE ${m.wingTE?.toFixed(3)} vs ${m.macTE?.toFixed(3)}`);
    if (!quiet) check(okMac, `${tag}${t}: at the MAC bar's station, the drawn leading and trailing edges ARE the MAC bar's ends`,
      `LE ${m.wingLE?.toFixed(3)} / ${m.macLE?.toFixed(3)}, TE ${m.wingTE?.toFixed(3)} / ${m.macTE?.toFixed(3)} (sheet metres)`);
    const prop = gearOf(r)?.geometry?.propeller;
    if (Number.isFinite(m.sideClear) || Number.isFinite(m.frontClear)) {
      const okSF = near(m.sideClear, m.frontClear, TOL);
      if (!okSF) bad.push(`${t} propeller: side ${m.sideClear?.toFixed(4)} vs front ${m.frontClear?.toFixed(4)}`);
      if (!quiet) check(okSF, `${tag}${t}: the side and front views draw the propeller at one height`,
        `lowest tip above the ground: side ${m.sideClear?.toFixed(4)} m, front ${m.frontClear?.toFixed(4)} m`);
    }
    if (prop) {
      const okP = near(m.sideClear, prop.clearanceM, TOL) && near(m.frontClear, prop.clearanceM, TOL);
      if (!okP) bad.push(`${t} propeller: side ${m.sideClear?.toFixed(4)}, front ${m.frontClear?.toFixed(4)} vs verdict ${prop.clearanceM.toFixed(4)}`);
      if (!quiet) check(okP, `${tag}${t}: the propeller stands above the drawn ground by the 25.925(a) verdict's clearance, in BOTH views`,
        `side ${m.sideClear?.toFixed(4)} m, front ${m.frontClear?.toFixed(4)} m, verdict ${prop.clearanceM.toFixed(4)} m (${prop.compliant ? "compliant" : "not compliant"}, margin ${prop.marginM.toFixed(3)} m)`);
    }
  }
  return bad;
}

console.log("\n-- the general arrangement, rendered and measured --");
const render = await renderer(null);
const withVerdict = TYPES.filter((t) => gearOf(RES[t])?.geometry?.propeller);
drawingChecks(render, "");
check(withVerdict.length >= 1, "the clearance check ran on a class the 25.925(a) verdict covers",
  `${withVerdict.join(", ")}; classes drawing a propeller with no verdict are held to side = front only`);

/* ── 3. MUTANTS ─────────────────────────────────────────────────────── */
console.log("\n-- each defect put back must be caught --");
const MUTANTS = [
  ["the wing drawn at the convention again (F-G01)", (s) => s.replace(
    "const g = placedArrangement(result);",
    "const g0 = placedArrangement(result); const g = { ...g0, wing: { ...g0.wing, rootLE: g0.wingPlacement.conventionX } };"), /MAC/],
  ["the planform started at the body side again (F-G01)", (s) => s.replace(
    "return [[leAt(y0), side * y0], [leAt(semi), side * semi], [leAt(semi) + tip, side * semi],\n          [leAt(y0) + cAt(y0), side * y0]];",
    "return [[rootLE, side * y0], [rootLE + (semi - y0) * Math.tan(sweepLE), side * semi], [rootLE + (semi - y0) * Math.tan(sweepLE) + tip, side * semi], [rootLE + root, side * y0]];"), /MAC/],
  ["the front view's dihedral rise restored (F-G05)", (s) => s.replace(
    "cx={fY(p.y)} cy={fZ(p.z)} r={p.d / 2}",
    "cx={fY(p.y)} cy={fZ(p.z + (p.y ? Math.abs(p.y) * Math.tan(dih) : 0))} r={p.d / 2}"), /propeller/],
];
for (const [name, mutate, expect] of MUTANTS) {
  const bad = drawingChecks(await renderer(mutate), "", true);
  check(bad.length > 0 && bad.every((b) => expect.test(b)),
    `mutant caught: ${name}`, bad.slice(0, 3).join(" ;; ") || "NOT CAUGHT");
}

rmSync(dir, { recursive: true, force: true });
console.log("");
if (fails.length) {
  console.log(`WING STATION GATE FAILED: ${fails.length} check(s), ${passes} passed`);
  process.exit(1);
}
console.log(`WING STATION GATE PASSED (${passes} checks, ${TYPES.length} classes)`);
