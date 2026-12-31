/* =====================================================================
   DESIGN GALLERY GATE (N-54, N-91's client part, N-95, CHG-030)
   =====================================================================
   Every card said "Lift+Cruise", drew the same six rotors and fell back to
   6 rotors of 3 m; a row was published under the account's e-mail address;
   a delete, rename or update that failed was not noticed; the list's failure
   looked like an empty gallery; sizes were in kg and km whatever the units;
   and the gallery's own entry gave a mass that today's engine does not reach.

   1. Every row's layout, rotors and diameter against the design's own inputs,
      on all six layouts, and on rows that state something else.
   2. The top view against the geometry: each body where the geometry has it,
      each disc with its own place, size and flag, nothing left out but wheels,
      control surfaces and motor parts.
   3. What is published: no address anywhere (since CHG-134 the owner is
      the account id, owner_id, and no owner_token is written), and the
      numbers of exactly the inputs that are stored.
   4. Writes and reads that fail are told; ones that work are not.
   5. One design in the worker at a time, and a failed one answered for.
   6. The entry that ships with the gallery.

   Twenty-six source mutants, each must be caught.

   Run:  node validation/gallery.mjs
   ===================================================================== */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_PARAMS } from "../src/lib/defaults.js";
import { engineInputs, readDesignRecord, makeDesignRecord, embedRecord } from "../src/lib/designfile.js";
import * as CFG from "../src/engine/configuration.js";
import { runSizing } from "../src/engine.js";
import { aircraftGeometry } from "../src/engine/geometry.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};

const TMP = mkdtempSync(join(ROOT, "node_modules", ".gallery-"));
/* react-dom/server runs no effect and no click: the states are given from
   outside, the plans the worker would return are put in, and the handlers are
   taken out so the gate can call them. */
const GAL = "src/panels/DesignGallery.jsx";
const OPEN = [
  { file: GAL, from: "const [expanded,       setExpanded]        = useState(null);", to: "const [expanded,       setExpanded]        = useState(globalThis.__gal?.open ?? null);" },
  { file: GAL, from: "const [dbDesigns,      setDbDesigns]       = useState([]);", to: "const [dbDesigns,      setDbDesigns]       = useState(globalThis.__gal?.rows ?? []);" },
  { file: GAL, from: "const [showShareModal, setShowShareModal]  = useState(false);", to: "const [showShareModal, setShowShareModal]  = useState(!!globalThis.__gal?.share);" },
  { file: GAL, from: "const [shareName,      setShareName]       = useState('');", to: "const [shareName,      setShareName]       = useState('Gate design');" },
  { file: GAL, from: "const [shareMsg,       setShareMsg]        = useState('');", to: "const [shareMsg,       setShareMsg]        = [globalThis.__gal?.shareMsg ?? '', (m) => { if (globalThis.__gal) globalThis.__gal.shareMsg = m; }];" },
  { file: GAL, from: "const [actMsg,         setActMsg]          = useState('');", to: "const [actMsg,         setActMsg]          = [globalThis.__gal?.actMsg ?? '', (m) => { if (globalThis.__gal) globalThis.__gal.actMsg = m; }];" },
  { file: GAL, from: "const [loadErr,        setLoadErr]         = useState('');", to: "const [loadErr,        setLoadErr]         = [globalThis.__gal?.loadErr ?? '', (m) => { if (globalThis.__gal) globalThis.__gal.loadErr = m; }];" },
  { file: GAL, from: "const [editName,       setEditName]        = useState('');", to: "const [editName,       setEditName]        = useState('New name');" },
  { file: GAL, from: "  const plans = useGalleryPlans();", to: "  const plans = { planOf: (k) => globalThis.__gal?.plans?.[k], ask() {} };" },
  { file: GAL, from: "onClick={handleShare}", to: "onClick={(globalThis.__h = { handleShare, handleDelete, handleSaveEdit, handleUpdateDesign, fetchDesigns }) && handleShare}" },
];
let nB = 0;
async function load(mutate = []) {
  const src = (f) => JSON.stringify(join(ROOT, f).replace(/\\/g, "/"));
  const entry = join(TMP, `e${nB}.jsx`), outfile = join(TMP, `o${nB++}.mjs`);
  writeFileSync(entry, [
    `export * from ${src("src/lib/gallery.js")};`,
    `export { planOfRecord, planShapes, boxOfShapes } from ${src("src/panels/gallery-plan.js")};`,
    `export { makePlanQueue, planOf } from ${src("src/panels/gallery-queue.js")};`,
    `export { PlanDrawing, GalleryThumb } from ${src("src/panels/GalleryThumb.jsx")};`,
    `export { DesignGallery } from ${src(GAL)};`,
    `export { makeUnits } from ${src("src/lib/display-units.js")};`,
    `export { SC } from ${src("src/lib/theme.js")};`,
  ].join("\n"));
  const used = new Set();
  const all = [...mutate, ...OPEN];
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error", jsx: "automatic",
    nodePaths: [join(ROOT, "node_modules")],
    define: { "import.meta.env": JSON.stringify({ MODE: "test", VITE_SUPABASE_URL: "https://gallery.test", VITE_SUPABASE_KEY: "k" }) },
    loader: { ".png": "dataurl", ".svg": "dataurl", ".css": "empty" },
    external: ["react", "react-dom", "react/jsx-runtime", "react-dom/server", "three", "recharts"],
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(jsx?|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/"), mine = all.filter((m) => p.endsWith(m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          if (s.split(m.from).length !== 2) throw new Error(`pattern found ${s.split(m.from).length - 1} times in ${m.file}: ${m.from.slice(0, 80)}`);
          s = s.split(m.from).join(m.to); used.add(m);
        }
        return { contents: s, loader: p.endsWith("x") ? "jsx" : "js" };
      });
    } }],
  });
  if (used.size !== all.length) throw new Error("a pattern's file was not bundled");
  return import(pathToFileURL(outfile).href);
}

let store = {};
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.window ??= { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };

/* ── designs: the configuration switch as App.jsx applies it ─────────── */
const SR0 = runSizing(engineInputs(DEFAULT_PARAMS));
function appSwitch(key) {
  const q = DEFAULT_PARAMS, d = CFG.CONFIG_DEFAULTS[key], n = { ...q, configType: key };
  delete n.nRotorsStopped;
  n.nPropHover = d.nRotors;
  const D = CFG.solveRotorDiameter(key, { ...q, configType: key, nPropHover: d.nRotors }, runSizing, { seedMTOW: SR0.MTOW })?.propDiam;
  if (D && isFinite(D)) n.propDiam = D;
  if (d.vCruise_ms) n.vCruise = d.vCruise_ms;
  if (d.LD_target) n.LD = d.LD_target;
  if (d.tipSpeed_ms) n.tipSpeed = d.tipSpeed_ms;
  const w = Number(n.fusDiam) || 1.65;
  if (d.fusFineness) n.fusLen = +(d.fusFineness * w).toFixed(2);
  if (d.ewf) n.ewf = d.ewf;
  n.fusHeight = d.fusHeightRatio ? +(d.fusHeightRatio * w).toFixed(2) : undefined;
  if (d.wingLoadingNm2) n.wingLoadingNm2 = d.wingLoadingNm2;
  return n;
}
const CASES = Object.keys(CFG.CONFIGURATIONS).map((key) => {
  const params = appSwitch(key), rec = embedRecord(makeDesignRecord({ params, name: key }));
  return { key, params, rec, inputs: readDesignRecord(rec).inputs, out: rec._design.outputs };
});
/* the design on screen: never through the record, whose job it is to keep it (N-98) */
const sized = (c) => (c.SR ??= runSizing(engineInputs(c.params)));
const geoOf = (c) => (c.geo ??= aircraftGeometry(c.params, sized(c)));
/* what the LAYOUT stops, not what the drawing's flag says: none of a tiltrotor's, all of a lift + cruise's */
const stopsOf = (c) => ({ liftcruise: c.params.nPropHover, hybrid: c.params.nPropHover / 2, hybridPusher: 4, tiltrotor: 0, multicopter: 0, sideBySide: 0 })[c.key];
const GOOD = CASES.filter((c) => !sized(c).r2Diverged && sized(c).r2Converged !== false);
const PUBLISHED = CASES.map((c, i) => ({ id: `row-${i}`, name: `The ${c.key}`, author: `Person ${i}`, config: "Lift+Cruise", mtow: 2000 + i, range_km: 60 + 40 * i,
  bwing: 9 + i, n_prop: 99, drotor: 9.99, payload: 300 + i, sm: 12.5, etot: 150.5, tags: JSON.stringify(["Community", "99-rotor"]), color: "#22c55e",
  owner_token: `someone${i}@mail.test`, params: JSON.stringify(c.rec) }));
const LABEL = { liftcruise: "Lift + cruise", hybrid: "Hybrid tilt + lift", hybridPusher: "Hybrid tilt + lift + pusher", tiltrotor: "Tiltrotor / tiltwing", multicopter: "Multicopter", sideBySide: "Side-by-side helicopter" };

/* ── reading the rendered panel ──────────────────────────────────────── */
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const visible = (h) => unesc(h.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "¦").replace(/(¦\s*)+/g, "¦"));
const noop = () => {};
const USER = { id: "u1", firstName: "Ada", lastName: "Byron", name: "private.name", email: "private.name@mail.test" };
function render(V, { rows = [], open = null, plans = {}, share = false, imp = false, user = null, params = DEFAULT_PARAMS, SR = SR0, ...more } = {}) {
  globalThis.__gal = { rows, open, plans, share, ...more };
  store = {};
  return visible(renderToStaticMarkup(React.createElement(V.DesignGallery, { SC: V.SC, SR, params, U: V.makeUnits(imp), user, onAuth: noop, onLoadDesign: noop, customAirfoil: null })));
}
const cardOf = (v, name) => { const i = v.indexOf(`¦${name}¦`); return i < 0 ? "" : v.slice(i, i + 420); };

/* 1. ─────────────────────────────────────────────────────────────────── */
function rowFindings(V) {
  const out = [], v = render(V, { rows: PUBLISHED });
  for (const [i, c] of CASES.entries()) {
    const card = cardOf(v, `The ${c.key}`);
    if (!card.includes(`¦Person ${i} · ${LABEL[c.key]}¦`)) out.push(`${c.key}: the card does not say "${LABEL[c.key]}" (${card.slice(0, 90)})`);
    const n = c.inputs.nPropHover;
    if (!card.includes(`¦${n}-rotor¦`) || card.slice(0, 200).includes("99-rotor")) out.push(`${c.key}: the card's tag is not ${n}-rotor`);
    const d = render(V, { rows: PUBLISHED, open: `row-${i}` }), U = V.makeUnits(false);
    const say = `¦Person ${i} · ${LABEL[c.key]} · ${n} hover rotors · D=${U.len(c.inputs.propDiam)}m¦`;
    if (!d.includes(say)) out.push(`${c.key}: the detail does not say "${say}"`);
    const tile = (l) => new RegExp(`¦${l}¦([^¦]*)¦`).exec(d.slice(d.indexOf(say)))?.[1].trim();
    if (tile("Rotors") !== String(n)) out.push(`${c.key}: the tile says ${tile("Rotors")} rotors, not ${n}`);
    if (tile("Rotor Ø") !== String(U.len(c.inputs.propDiam))) out.push(`${c.key}: the tile's diameter is ${tile("Rotor Ø")}`);
    const wing = CFG.capabilitiesFor(c.key, n).hasWing !== false;
    if (tile("Wingspan") !== (wing ? String(U.len(9 + i)) : "—")) out.push(`${c.key}: the tile's span is ${tile("Wingspan")}`);
  }
  const odd = (params, extra = {}) => render(V, { rows: [{ ...PUBLISHED[0], id: "odd", name: "Odd one", params: JSON.stringify(params), ...extra }] });
  const legacy = { payload: 300, range: 80, nPropHover: 8, propDiam: 2 };
  const own = cardOf(odd(legacy), "Odd one"), assumed = LABEL[DEFAULT_PARAMS.configType];
  if (!own.includes(`${assumed} (assumed: none saved)`) || !own.includes("¦8-rotor¦")) out.push(`a row without a layout: "${own.slice(0, 110)}"`);
  const broken = cardOf(odd("not a design"), "Odd one");
  if (!broken.includes("Person 0 · —¦") || /rotor¦/.test(broken.slice(0, 160))) out.push(`a row that holds no design: "${broken.slice(0, 110)}"`);
  if (V.factsOfInputs(JSON.stringify(legacy)).readable !== true || V.factsOfInputs("[]").readable !== false) out.push("readable rows");
  for (const imp of [false, true]) {
    const U = V.makeUnits(imp), t = render(V, { rows: PUBLISHED, imp });
    for (const w of [`Light (≤${U.mass(1000)} ${U.massU})`, `Heavy (>${U.mass(3500)} ${U.massU})`, `Short (≤${U.dist(80)} ${U.distU})`, `Long (>${U.dist(180)} ${U.distU})`])
      if (!t.includes(`¦${w}¦`)) out.push(`${imp ? "imperial" : "SI"}: no filter "${w}"`);
    if (imp && /[(–≤>]\d[\d.]* ?(kg|km|t)\)/.test(t)) out.push("imperial: a filter in SI");
  }
  return out;
}

/* 2. ─────────────────────────────────────────────────────────────────── */
function planFindings(V) {
  const out = [];
  for (const c of GOOD) {
    const geo = geoOf(c), P = V.planOfRecord(JSON.stringify(c.rec)), at = c.key;
    if (!P.ok) { out.push(`${at}: not drawn (${P.why})`); continue; }
    if (P.MTOW !== sized(c).MTOW || P.feasible !== (sized(c).feasible === true)) out.push(`${at}: ${P.MTOW} kg, feasible ${P.feasible}`);
    const discs = P.shapes.filter((s) => s.kind === "disc"), rotors = geo.bodies.filter((b) => b.kind === "rotor");
    if (discs.length !== rotors.length || rotors.some((b, i) => Math.abs(discs[i].x - b.x) > 6e-4 || Math.abs(discs[i].y - b.y) > 6e-4 || Math.abs(discs[i].r - b.radius) > 6e-4
      || discs[i].stopped !== !!b.stopped)) out.push(`${at}: the discs are not the geometry's ${rotors.length} rotors`);
    if (discs.filter((s) => s.stopped).length !== stopsOf(c)) out.push(`${at}: ${discs.filter((s) => s.stopped).length} discs stop in cruise, the layout stops ${stopsOf(c)}`);
    /* every other body: its own box, from its stations, spans and hinge */
    const want = [];
    for (const b of geo.bodies) {
      if (["rotor", "wheel", "control"].includes(b.kind) || b.motorPart) continue;
      const y = b.y ?? 0;
      if (b.kind === "pusher") want.push([b.label, b.x, b.x, y - b.radius, y + b.radius]);
      else if (b.stations && b.kind === "nacelle" && b.tilting) {
        /* stated in airplane mode: in helicopter mode its heights lie along x */
        const r = geo.bodies.find((o) => o.kind === "rotor" && o.label === b.label.replace(/ nacelle$/, "")), h = r.hinge || r;
        const xs = b.stations.flatMap((s) => [-1, 1].map((k) => h.x + (b.z + (s.dz || 0) + (k * s.h) / 2 - h.z))), w = Math.max(...b.stations.map((s) => s.w / 2));
        want.push([b.label, Math.min(...xs), Math.max(...xs), y - w, y + w]);
      } else if (b.stations) {
        const xs = b.stations.map((s) => b.x0 + s.t * (b.x1 - b.x0)), w = Math.max(...b.stations.map((s) => s.w / 2));
        want.push([b.label, Math.min(...xs), Math.max(...xs), y - w, y + w]);
      } else if (b.kind === "vfin") {
        const t = b.x + Math.abs(b.span) * Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);
        want.push([b.label, Math.min(b.x, t), Math.max(b.x + b.rootChord, t + b.tipChord), y, y]);
      } else if (b.kind === "winglet") {
        /* CHG-137: one panel on its tip, the tip h tan(sweep) aft and h tan(cant) outboard, chords streamwise */
        const xT = b.x + b.h * Math.tan((b.sweepDeg * Math.PI) / 180), yT = b.y + b.side * b.h * Math.tan((b.cantDeg * Math.PI) / 180);
        want.push([b.label, b.x, Math.max(b.x + b.rootChord, xT + b.tipChord), Math.min(b.y, yT), Math.max(b.y, yT)]);
      } else if (b.kind === "boom") {
        const r = Math.max(b.radius || 0.1, (Number(b.chord) || 0) / 2);
        want.push([b.label, Math.min(b.x0, b.x1), Math.max(b.x0, b.x1), Math.min(b.y0 ?? y, y), Math.max(b.y0 ?? y, y), r]);
      } else {
        const g = b.kind === "vtail" ? Math.cos((b.dihedralDeg * Math.PI) / 180) * b.span : b.span / 2;
        const l = (b.kind === "vtail" ? b.span : b.span / 2) * Math.tan(((b.sweepDeg ?? 0) * Math.PI) / 180);
        for (const s of [1, -1]) want.push([`${b.label ?? b.kind} ${s}`, Math.min(b.x, b.x + l), Math.max(b.x + b.rootChord, b.x + l + b.tipChord), Math.min(0, s * g), Math.max(0, s * g)]);
      }
    }
    const got = P.shapes.filter((s) => s.kind !== "disc");
    if (got.length !== want.length) { out.push(`${at}: ${got.length} shapes, ${want.length} bodies`); continue; }
    const discsEdgeOn = geo.bodies.filter((b) => b.kind === "pusher").map((b) => b.label);
    want.forEach(([label, x0, x1, y0, y1, r], i) => {
      if (discsEdgeOn.includes(label) && (got[i].kind !== "line" || got[i].pts.length !== 2)) out.push(`${at}: ${label}, a disc seen edge-on, is not one line`);
      const xs = got[i].pts.map((p) => p[0]), ys = got[i].pts.map((p) => p[1]), B = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const A = [x0, x1, y0, y1], tol = (r || 0) + 1.5e-3;
      if (B.some((v, k) => !(Math.abs(v - A[k]) <= tol))) out.push(`${at}: ${label} drawn [${B.map((v) => v.toFixed(2))}], stated [${A.map((v) => v.toFixed(2))}]`);
    });
    /* the picture: the whole aircraft inside it, nose up, one scale */
    const W = 160, H = 120, html = renderToStaticMarkup(React.createElement(V.PlanDrawing, { plan: P, color: "#22c55e", w: W, h: H, title: "t" }));
    const cs = [...html.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.-]+)"([^>]*)>/g)].map((m) => ({ x: +m[1], y: +m[2], r: +m[3], dash: /stroke-dasharray="3,2"/.test(m[4]) }));
    const ps = [...html.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1].split(" ").map((q) => q.split(",").map(Number)));
    const all = [...ps, ...cs.flatMap((k) => [[k.x - k.r, k.y - k.r], [k.x + k.r, k.y + k.r]])];
    if (all.some(([x, y]) => x < 5.9 || x > W - 5.9 || y < 5.9 || y > H - 5.9)) out.push(`${at}: the picture runs off its frame`);
    if (cs.length !== discs.length || cs.some((k, i) => k.dash !== discs[i].stopped)) out.push(`${at}: the dashed discs are not the stopped ones`);
    const k = cs[0].r / discs[0].r;
    if (cs.some((q, i) => Math.abs((q.x - cs[0].x) - k * (discs[i].y - discs[0].y)) > 0.1 || Math.abs((q.y - cs[0].y) - k * (discs[i].x - discs[0].x)) > 0.1)) out.push(`${at}: the discs are not to scale, nose up`);
  }
  const stops = (c) => stopsOf(c) > 0;
  for (const c of GOOD) {
    const h = renderToStaticMarkup(React.createElement(V.GalleryThumb, { plan: V.planOfRecord(c.rec), color: "#22c55e", name: "N", onVisible: noop }));
    if (/dashed discs stop in cruise/.test(h) !== stops(c)) out.push(`${c.key}: the drawing's description and its rotors disagree`);
  }
  for (const [plan, say] of [[undefined, "sizing this design…"], [{ ok: false, diverged: true, why: "x" }, "no drawing: the sizing does not converge"], [{ ok: false, why: "x" }, "no drawing: this design could not be sized"]]) {
    const h = visible(renderToStaticMarkup(React.createElement(V.GalleryThumb, { plan, color: "#22c55e", name: "N", onVisible: noop })));
    if (!h.includes(say)) out.push(`no "${say}"`);
  }
  return out;
}
/* a design whose mass loop runs away */
const RUNAWAY = { ...DEFAULT_PARAMS, range: 900 };
const RUN = runSizing(engineInputs(RUNAWAY));
function runawayFindings(V) {
  const out = [], rec = embedRecord(makeDesignRecord({ params: RUNAWAY, name: "far" }));
  const P = V.planOfRecord(rec);
  if (P.ok || !P.diverged || "MTOW" in P || P.shapes) out.push(`a sizing that does not converge is drawn or given a mass: ${JSON.stringify(P).slice(0, 80)}`);
  if (V.resultColumns(rec) !== null) out.push("a sizing that does not converge can be published");
  const row = { ...PUBLISHED[0], id: "far", name: "Far one", params: JSON.stringify(rec) }, k = V.planKey("far", row.params);
  const v = render(V, { rows: [row], open: "far", plans: { [k]: P } });
  if (!v.includes("as published; today's engine does not converge on it")) out.push("the card does not say that today's engine does not converge");
  if (!v.includes("Loaded today, the design does not converge on this engine.")) out.push("the detail does not say that today's engine does not converge");
  const s = render(V, { share: true, user: USER, params: RUNAWAY, SR: RUN });
  if (!s.includes("Current sizing: does not converge")) out.push("the publish panel gives a mass that did not converge");
  return out;
}
/* the published numbers against today's */
function movedFindings(V) {
  const out = [];
  for (const c of GOOD) {
    const cols = V.resultColumns(c.rec), row = { id: c.key, name: `The ${c.key}`, author: "P", ...cols }, P = V.planOfRecord(c.rec), k = V.planKey(c.key, row.params);
    for (const imp of [false, true]) {
      const same = render(V, { rows: [row], open: c.key, plans: { [k]: P }, imp });
      if (/today's engine/.test(same)) out.push(`${c.key}: numbers that did not move are called moved ("${/[^¦]*today's engine[^¦]*/.exec(same)[0]}")`);
      const U = V.makeUnits(imp), old = { ...row, mtow: row.mtow * 1.1 };
      const moved = render(V, { rows: [old], open: c.key, plans: { [k]: P }, imp });
      const say = `MTOW: published ${U.mass(old.mtow)} ${U.massU}, today's engine ${U.mass(P.MTOW)} ${U.massU}`;
      if (!moved.includes("as published; today's engine gives other numbers") || !moved.includes(say)) out.push(`${c.key}: a mass that moved is not told (${say})`);
    }
  }
  return out;
}

/* 3. ─────────────────────────────────────────────────────────────────── */
async function publishFindings(V) {
  const out = [];
  for (const [u, want] of [[USER, "Ada Byron"], [{ first_name: " Ada ", last_name: "" }, "Ada"], [{ name: "private.name", email: "private.name@mail.test" }, "Community"],
    [{ firstName: "private.name@mail.test" }, "Community"], [null, "Community"]])
    if (V.authorOf(u) !== want) out.push(`author "${V.authorOf(u)}", not "${want}"`);
  const v = render(V, { rows: PUBLISHED.map((r) => ({ ...r, author: "private.name@mail.test" })), open: "row-1", user: USER });
  if (/private\.name|mail\.test/.test(v)) out.push(`an address is shown: "${/[^¦]*(private\.name|mail\.test)[^¦]*/.exec(v)[0]}"`);
  for (const c of GOOD) {
    const sent = [];
    globalThis.fetch = async (url, init = {}) => { sent.push({ url, init }); return { ok: true, status: 201, json: async () => [], text: async () => "" }; };
    /* the screen still shows the previous design while the inputs have changed */
    render(V, { share: true, user: USER, params: c.params, SR: SR0 });
    await globalThis.__h.handleShare();
    const post = sent.find((s) => s.init.method === "POST"), row = post && JSON.parse(post.init.body);
    if (!row) { out.push(`${c.key}: nothing published`); continue; }
    if (/private\.name|mail\.test/.test(JSON.stringify(row))) out.push(`${c.key}: an address in the published row`);
    if ("owner_token" in row) out.push(`${c.key}: the old owner token is still written`);
    if (row.author !== "Ada Byron" || row.name !== "Gate design" || row.owner_id !== USER.id) out.push(`${c.key}: published by "${row.author}" as "${row.name}", owner ${row.owner_id}`);
    const R = sized(c), want = { config: LABEL[c.key], mtow: R.MTOW, range_km: c.inputs.range, bwing: +(R.bWing || 0).toFixed(1), n_prop: c.inputs.nPropHover, drotor: c.inputs.propDiam,
      payload: c.inputs.payload, sm: Number.isFinite(R.SM) ? +(R.SM * 100).toFixed(1) : 0, etot: +(R.Etot || 0).toFixed(1), tags: JSON.stringify(["Community", `${c.inputs.nPropHover}-rotor`]) };
    for (const [k, w] of Object.entries(want)) if (row[k] !== w) out.push(`${c.key}: published ${k} ${row[k]}, the design's is ${w}`);
    if (JSON.stringify(readDesignRecord(row.params).inputs) !== JSON.stringify(c.inputs)) out.push(`${c.key}: the stored inputs are not the design's`);
    if (post.init.headers.Prefer !== "return=minimal") out.push("publishing asks for more than it needs");
    /* the update writes the same columns and nothing of the owner's */
    sent.length = 0;
    render(V, { share: true, user: USER, params: c.params, SR: SR0 });
    await globalThis.__h.handleUpdateDesign("row-0");
    const patch = sent.find((s) => s.init.method === "PATCH"), u = patch && JSON.parse(patch.init.body);
    if (!u) { out.push(`${c.key}: nothing updated`); continue; }
    for (const [k, w] of Object.entries(want)) if (u[k] !== w) out.push(`${c.key}: updated ${k} ${u[k]}, the design's is ${w}`);
    if ("author" in u || "owner_id" in u || "owner_token" in u || "name" in u) out.push(`${c.key}: an update changes the owner's columns`);
  }
  const far = [];
  globalThis.fetch = async (url, init = {}) => { far.push(init); return { ok: true, status: 201, json: async () => [{}], text: async () => "" }; };
  render(V, { share: true, user: USER, params: RUNAWAY, SR: RUN });
  await globalThis.__h.handleShare(); await globalThis.__h.handleUpdateDesign("row-0");
  if (far.some((i) => i.method === "POST" || i.method === "PATCH")) out.push("a sizing that does not converge was sent");
  if (!String(globalThis.__gal.shareMsg).includes(V.NOT_CONVERGED) || globalThis.__gal.actMsg !== V.NOT_CONVERGED) out.push("nothing said about the sizing that does not converge");
  const s = render(V, { share: true, user: USER });
  if (!s.includes("under the author name “Ada Byron”") || !s.includes("e-mail address is stored")) out.push("the panel does not say what is published");
  if (/[Oo]nly you can/.test(s)) out.push("the panel promises what the browser cannot enforce");
  const U = V.makeUnits(true), si = render(V, { share: true, user: USER, imp: true });
  if (!si.includes(`MTOW = ${U.mass(SR0.MTOW)} lb`)) out.push("the publish panel's mass is not in the display unit");
  return out;
}

/* 4. ─────────────────────────────────────────────────────────────────── */
async function requestFindings(V) {
  const out = [];
  const ANSWERS = [
    ["refused", async () => ({ ok: false, status: 403, text: async () => "row policy", json: async () => ({}) }), /403 \(row policy\)/],
    ["nothing changed", async () => ({ ok: true, status: 200, text: async () => "[]", json: async () => [] }), /changed nothing/],
    ["no body", async () => ({ ok: true, status: 204, text: async () => "", json: async () => { throw new Error("no body"); } }), /changed nothing/],
    ["offline", async () => { throw new Error("offline"); }, /could not be reached \(offline\)/],
    ["done", async () => ({ ok: true, status: 200, text: async () => "", json: async () => [{ id: 1 }] }), null],
  ];
  for (const [name, answer, want] of ANSWERS) for (const [what, act] of [["Deleting", "handleDelete"], ["Renaming", "handleSaveEdit"], ["Updating", "handleUpdateDesign"]]) {
    const sent = [];
    globalThis.fetch = async (url, init = {}) => { sent.push({ url, init }); return (init.method ? answer : ANSWERS[4][1])(); };
    render(V, { share: true, user: USER, rows: PUBLISHED, open: "row-0" });
    globalThis.__gal.actMsg = "stale";
    try { await globalThis.__h[act]("row 1&x"); } catch (e) { out.push(`${what}, ${name}: threw ${e.message}`); continue; }
    const msg = globalThis.__gal.actMsg, w = sent.find((s) => s.init.method);
    if (want ? !(String(msg).startsWith(`${what} failed`) && want.test(msg)) : msg !== "") out.push(`${what}, ${name}: says "${msg}"`);
    if (w?.init.headers.Prefer !== "return=representation") out.push(`${what}: does not ask for the rows it changed`);
    if (!w?.url.endsWith("?id=eq.row%201%26x")) out.push(`${what}: ${w?.url}`);
    if (!sent.some((s) => !s.init.method)) out.push(`${what}, ${name}: the list is not read again`);
    if (want && !render(V, { rows: PUBLISHED, actMsg: msg }).includes(`⚠ ${msg}`)) out.push(`${what}, ${name}: not shown`);
  }
  globalThis.fetch = async (url, init = {}) => { if (init.method) return ANSWERS[0][1](); return ANSWERS[4][1](); };
  render(V, { share: true, user: USER });
  await globalThis.__h.handleShare();
  if (!/Publishing failed: the gallery answered 403/.test(globalThis.__gal.shareMsg)) out.push(`Publishing, refused: says "${globalThis.__gal.shareMsg}"`);
  for (const [name, answer, want] of [["refused", async () => ({ ok: false, status: 401, json: async () => ({ message: "no" }) }), /answered 401/], ["offline", async () => { throw new Error("offline"); }, /offline/],
    ["not a list", async () => ({ ok: true, status: 200, json: async () => ({ message: "no" }) }), /not a list/], ["a list", async () => ({ ok: true, status: 200, json: async () => [] }), null]]) {
    globalThis.fetch = answer;
    render(V, { share: true, user: USER });
    globalThis.__gal.loadErr = "stale";
    globalThis.__h.fetchDesigns();
    await new Promise((r) => setTimeout(r, 5));
    const msg = globalThis.__gal.loadErr;
    if (want ? !want.test(msg) : msg !== "") out.push(`the list, ${name}: says "${msg}"`);
    if (want && !render(V, { loadErr: msg }).includes(`⚠ ${msg}`)) out.push(`the list, ${name}: not shown`);
  }
  return out;
}

/* 5. ─────────────────────────────────────────────────────────────────── */
let nKey = 0;
function queueFindings(V) {
  const out = [], workers = [], id = nKey++;
  let told = 0;
  const make = () => { const w = { sent: [], dead: false, postMessage(m) { this.sent.push(m); }, terminate() { this.dead = true; } }; workers.push(w); return w; };
  const q = V.makePlanQueue(make, () => { told++; });
  const K = (n) => `k${id}-${n}`;
  q.ask(K(1), "a"); q.ask(K(2), "b"); q.ask(K(1), "a"); q.ask(K(2), "b"); q.ask(K(3), "c");
  if (workers.length !== 1 || workers[0].sent.length !== 1) out.push(`${workers[0]?.sent.length} designs in the worker at once`);
  workers[0].onmessage({ data: { key: K(1), out: { ok: true, n: 1 } } });
  if (V.planOf(K(1))?.n !== 1 || told !== 1 || workers[0].sent[1]?.key !== K(2)) out.push("the answer is not kept, or the next design is not sent");
  workers[0].onmessage({ data: { key: K(1), out: { ok: true, n: 9 } } });
  if (V.planOf(K(2)) || V.planOf(K(1))?.n !== 1) out.push("a late answer taken for another design's");
  workers[0].onerror?.({});
  if (V.planOf(K(2))?.ok !== false || !workers[0].dead) out.push("a failed worker does not answer for its design, or lives on");
  if (workers.length !== 2 || workers[1].sent[0]?.key !== K(3)) out.push("a failed worker is not replaced");
  q.ask(K(1), "a");
  if (workers.flatMap((w) => w.sent).filter((m) => m.key === K(1)).length !== 1) out.push("a design is sized twice");
  q.ask(K(4), "d"); q.close();
  if (!workers[1].dead) out.push("the worker outlives the panel");
  workers[1].onmessage({ data: { key: K(3), out: { ok: true } } });
  q.ask(K(5), "e");
  if (workers.length !== 2 || workers[1].sent.length !== 1 || V.planOf(K(4)) || V.planOf(K(5))) out.push("a closed queue goes on");
  const none = V.makePlanQueue(() => { throw new Error("no workers here"); }, noop);
  none.ask(K(6), "f"); none.ask(K(7), "g");
  if (V.planOf(K(6))?.ok !== false || V.planOf(K(7))?.ok !== false) out.push("without workers the cards wait for ever");
  if (V.planKey(1, "a") === V.planKey(1, "b") || V.planKey(1, "a") === V.planKey(2, "a")) out.push("one key for two designs");
  return out;
}

/* 6. ─────────────────────────────────────────────────────────────────── */
function seedFindings(V) {
  const out = [], v0 = render(V, {}), name = "My MATLAB-MBSE Project";
  const src = /params: JSON\.stringify\(\{([\s\S]*?)\}\),\n {2}\}\];/.exec(readFileSync(join(ROOT, GAL), "utf8").replace(/\r\n/g, "\n"));
  const seed = src ? new Function(`return ({${src[1]}});`)() : null;
  if (!seed) return ["the gallery's own entry was not found"];
  const R = runSizing(engineInputs(readDesignRecord(seed).inputs));
  if (!cardOf(v0, name).includes(`Wright State University · ${LABEL.liftcruise}¦`)) out.push(`the entry's layout: "${cardOf(v0, name).slice(0, 110)}"`);
  const P = V.planOfRecord(seed), conv = !(R.r2Diverged || R.r2Converged === false);
  if (P.ok !== conv) out.push("the entry's drawing and its sizing disagree");
  const k = V.planKey("seed_0", JSON.stringify(seed)), v = render(V, { open: "seed_0", plans: { [k]: P } });
  if (!conv && (!v.includes("as published; today's engine does not converge on it") || !v.includes("no drawing: the sizing does not converge"))) out.push("the card does not say that today's engine does not converge on it");
  if (v.includes(String(Math.round(R.MTOW)))) out.push("the mass of a run that did not converge is shown");
  return out;
}

const ALL = { rows: rowFindings, plan: planFindings, runaway: runawayFindings, moved: movedFindings, publish: publishFindings, request: requestFindings, queue: queueFindings, seed: seedFindings };
const V0 = await load();
console.log(`  ${GOOD.length} of ${CASES.length} layouts converge as the app switches to them: ${GOOD.map((c) => c.key).join(", ")}`);
check(RUN.r2Diverged === true || RUN.r2Converged === false, "the run-away design does not converge (the check would pass for the wrong reason)");
check(GOOD.length >= 4 && GOOD.some((c) => c.key === "multicopter" || c.key === "sideBySide"), "at least four layouts converge, one of them without a wing");
const NAMES = { rows: "every row says its own layout, rotors and diameter, in the display unit", plan: "the top view is the geometry's, on every layout that converges", runaway: "a sizing that does not converge is neither drawn, nor published, nor given a mass",
  moved: "numbers today's engine does not reproduce are told, others are not", publish: "what is published is the design's, its owner is the account id, and no address is in it", request: "a failed write or read is told, one that worked is not",
  queue: "one design in the worker at a time, and a failed one answered for", seed: "the gallery's own entry" };
for (const [k, f] of Object.entries(ALL)) { const r = await f(V0); check(!r.length, NAMES[k], r.slice(0, 4).join("; ")); }

console.log("\nMUTANTS — each must be caught");
const LIB = "src/lib/gallery.js", PLAN = "src/panels/gallery-plan.js", QUE = "src/panels/gallery-queue.js", THB = "src/panels/GalleryThumb.jsx";
const MUTANTS = [
  ["rows", "every card a lift + cruise (the old card)", GAL, "config:  own.layout + ", "config:  'Lift+Cruise' + "],
  ["rows", "the row's stated rotor count believed", GAL, "nProp:   own.nProp,", "nProp:   d.n_prop || 6,"],
  ["rows", "the row's stated diameter believed", GAL, "Drotor:  own.Drotor,", "Drotor:  d.drotor || 3,"],
  ["rows", "the stored rotor tag kept", LIB, "stored.filter((t) => !/^\\d+-rotor$/.test(t))", "stored"],
  ["rows", "an assumed layout not said", GAL, "own.readable && own.assumedLayout ?", "false ?"],
  ["rows", "the span of a wingless design", GAL, "sel.hasWing?uc.len(sel.bWing):NO_VALUE", "uc.len(sel.bWing)"],
  ["rows", "filters in kilograms", GAL, "`Heavy (>${uc.mass(3500)} ${uc.massU})`", "'Heavy (>3500 kg)'"],
  ["plan", "the pusher left out", PLAN, 'b.kind === "control" || b.motorPart', 'b.kind === "control" || b.kind === "pusher" || b.motorPart'],
  ["plan", "the pusher drawn as a solid member", PLAN, '} else if (b.kind === "pusher") {', "} else if (false) {"],
  ["plan", "every disc turning in cruise", PLAN, "stopped: !!b.stopped", "stopped: false"],
  ["plan", "tilting nacelles in airplane mode", PLAN, "const HELICOPTER = { nacelleTiltDeg: 90 };", "const HELICOPTER = { nacelleTiltDeg: 0 };"],
  ["plan", "the default's stopped count filled back into the record (N-98)", "src/lib/designfile.js", "if (clean.configType != null && clean.nRotorsStopped == null) delete inputs.nRotorsStopped;", ""],
  ["plan", "the drawing nose down", THB, "const Y = (x) => +(h / 2 + (x -", "const Y = (x) => +(h / 2 - (x -"],
  ["plan", "the drawing scaled to its width alone", THB, "const k = Math.min((w - 2 * PAD) / (b.y1 - b.y0), (h - 2 * PAD) / (b.x1 - b.x0));", "const k = (w - 2 * PAD) / (b.y1 - b.y0);"],
  ["runaway", "the last iterate of a run that ran away drawn", PLAN, "if (!R || R.r2Diverged || R.r2Converged === false || !(R.MTOW > 0)) {", "if (!R) {"],
  ["runaway", "a run that ran away published", LIB, "if (!out || out._diverged || out.r2Converged === false || !(out.MTOW > 0) || !q) return null;", "if (!out || !q) return null;"],
  ["moved", "a mass that moved not told", LIB, ".filter(([, was, is]) => was !== is);", ".filter(() => false);"],
  ["moved", "every number called moved", LIB, ".filter(([, was, is]) => was !== is);", ";"],
  ["publish", "the account's address as the author (the old row)", GAL, "author: authorOf(user), color", "author: user?.email, color"],
  ["publish", "the display name, part of the address, as the author", LIB, "const full = [user?.firstName ?? user?.first_name, user?.lastName ?? user?.last_name]", "const full = [user?.name]"],
  ["publish", "an address in an old row shown", GAL, "author:  shownAuthor(d.author),", "author:  d.author,"],
  ["publish", "the mass on screen instead of the stored design's", GAL, "owner_id: ownerId, ...result };", "owner_id: ownerId, ...result, mtow: SR.MTOW };"],
  ["publish", "the publisher's address as the owner (the old owner token)", GAL, "owner_id: ownerId, ...result };", "owner_id: ownerId, owner_token: user?.email, ...result };"],
  ["publish", "the owner left off the published row", GAL, "owner_id: ownerId, ...result };", "...result };"],
  ["request", "a refused write not noticed (the old handlers)", LIB, "if (!r.ok) {\n    let why", "if (false) {\n    let why"],
  ["request", "a write that changed nothing taken for done", LIB, "return Array.isArray(rows) && rows.length ? { ok: true } :", "return Array.isArray(rows) ? { ok: true } :"],
  ["request", "a list that could not be read shown as an empty one", LIB, "if (!r.ok) return { rows: [], error:", "if (!r.ok) return { rows: [], error: \"\" && "],
  ["queue", "every design in the worker at once", QUE, "if (closed || busy || !waiting.length) return;", "if (closed || !waiting.length) return;"],
];
for (const [sec, name, file, from, to] of MUTANTS) {
  let caught = false, why;
  try { const r = await ALL[sec](await load([{ file, from, to }])); caught = r.length > 0; why = r[0] || "nothing failed"; }
  catch (e) { why = `could not run: ${e.message}`; }
  check(caught, `mutant caught: ${name}`, why);
}

rmSync(TMP, { recursive: true, force: true });
console.log("\n" + "=".repeat(84));
console.log(`${passes} passed, ${fails.length} failed (${MUTANTS.length} mutants)`);
if (fails.length) { console.log("DESIGN GALLERY GATE FAILED"); process.exit(1); }
console.log("DESIGN GALLERY GATE PASSED");
