/* boom-stations.mjs — eight lift rotors on four booms (CHG-142).

   [SRC] NASA's NDARC deck for the lift+cruise reference vehicle ("Lift+Cruise
   Battery Electric", 2018-Apr, lift-cruiseE6.list): nRotor = 9; rotors 1-8 are
   the lift rotors (config 'main+stop'), named Outer/Inner x Left/Right x
   Forward/Rear, i.e. four booms with a rotor at each end; rotor 9 the pusher.
   loc_rotor puts the inner pair at BL 8.45 ft and the outer at 18.75 ft, with
   R = 5 ft beside a fuselage 5.77 ft wide: the inner disc edge clears the side
   by 0.565 ft = 0.113 R. The design sheets LC-VTOL-3V-01 (eight lift rotors on
   four booms) and HTLP-VTOL-3V-03 (two tilting tip rotors and eight lift rotors
   on four booms) draw the same arrangement.

   Checked, on the engine as it is:
     1  the lift+cruise, as the layout switch gives it, flies and draws 8 lift
        rotors, all stopped in cruise, two to a boom on 4 booms;
     2  the tilt+lift+pusher: 10 rotors, the 2 tilting ones at the tips and 8
        lift rotors on 4 booms;
     3  on both, the inner booms sit where NASA's margin puts them: disc edge
        exactly 0.113 R outside the fuselage side, and no lift disc over the
        cabin in plan;
     4  the app default (12 rotors on a wing with no room for that margin) keeps
        its even row, unmoved;
     5  the tilt+lift+pusher tilts exactly its tip pair at 6, 8, 10 and 12 rotors;
     6  the tip pair the drawing carries, the one the boom count assumes
        (configuration.js) and the one the winglet rule reads (winglet.js) agree
        on every winged layout and count, and the booms drawn are the booms sized;
     (3 also: the outer pair one pitch out, between 1 D and RAVEN's 1.158 D);
     7  the deck margin and the default counts are the sourced numbers.
   Then mutants, each of which must be caught. */
import { build } from "esbuild";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(ROOT, "node_modules", ".boom-stations-"));
let nBuild = 0;
async function engineWith(mutants = []) {
  const entry = join(TMP, `entry${nBuild}.js`), outfile = join(TMP, `out${nBuild++}.mjs`);
  const at = (p) => JSON.stringify(join(ROOT, p).replace(/\\/g, "/"));
  writeFileSync(entry, [
    `export { runSizing } from ${at("src/engine.js")};`,
    `export { engineInputs } from ${at("src/lib/designfile.js")};`,
    `export { DEFAULT_PARAMS } from ${at("src/lib/defaults.js")};`,
    `export { switchLayout } from ${at("src/lib/layout-switch.js")};`,
    `export { aircraftGeometry, NASA_LAYOUT } from ${at("src/engine/geometry.js")};`,
    `export { resolveConfiguration, CONFIG_DEFAULTS } from ${at("src/engine/configuration.js")};`,
    `export { tipRotorPair } from ${at("src/engine/winglet.js")};`,
    `export { NASA_VEHICLES } from ${at("validation/nasa-vehicles.js")};`,
  ].join("\n"));
  const used = new Set();
  await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", outfile, logLevel: "error",
    nodePaths: [join(ROOT, "node_modules")], define: { "import.meta.env": JSON.stringify({ MODE: "test" }) },
    plugins: [{ name: "mutate", setup(b) {
      b.onLoad({ filter: /\.(js|mjs)$/ }, (a) => {
        const p = a.path.replace(/\\/g, "/");
        const mine = mutants.filter((m) => p.endsWith("/" + m.file));
        if (!mine.length) return undefined;
        let s = readFileSync(a.path, "utf8").replace(/\r\n/g, "\n");
        for (const m of mine) {
          const n = s.split(m.from).length - 1;
          if (n !== 1) throw new Error(`mutant "${m.name}": pattern found ${n} times in ${m.file}`);
          s = s.replace(m.from, () => m.to); used.add(m.name);
        }
        return { contents: s, loader: "js" };
      });
    } }],
  });
  for (const m of mutants) if (!used.has(m.name)) throw new Error(`mutant "${m.name}" never applied`);
  return await import(pathToFileURL(outfile).href);
}

const TOL = 1e-6;
const DECK = { blInner: 8.45, blOuter: 18.75, R: 5, fusWidth: 5.77 };   // ft, lift-cruiseE6.list
const DECK_MARGIN = (DECK.blInner - DECK.R - DECK.fusWidth / 2) / DECK.R;  // 0.113

function drawn(E, q) {
  const inp = E.engineInputs(q), SR = E.runSizing(inp), G = E.aircraftGeometry(inp, SR);
  const rot = G.bodies.filter((b) => b.kind === "rotor");
  const booms = G.bodies.filter((b) => b.kind === "boom" && /^Boom \d+$/.test(b.label ?? ""));
  return { inp, SR, G, rot, booms, cfg: E.resolveConfiguration(inp, inp.nPropHover) };
}

function findings(E) {
  const out = [], notes = [];
  const sw = (key) => E.switchLayout(E.DEFAULT_PARAMS, key, E.runSizing).next;

  /* 7 the sourced numbers */
  if (Math.abs(E.NASA_LAYOUT.innerDiscClearOverR - +DECK_MARGIN.toFixed(3)) > 1e-12)
    out.push(`cabin margin ${E.NASA_LAYOUT.innerDiscClearOverR}, the deck gives ${DECK_MARGIN.toFixed(4)}`);
  const lcE = E.NASA_VEHICLES.find((v) => v.key === "L+C-E");
  if (E.CONFIG_DEFAULTS.liftcruise.nRotors !== lcE.nRotors)
    out.push(`lift+cruise default ${E.CONFIG_DEFAULTS.liftcruise.nRotors} rotors, NASA L+C-E has ${lcE.nRotors}`);
  if (E.CONFIG_DEFAULTS.hybridPusher.nRotors !== 2 + lcE.nRotors)
    out.push(`tilt+lift+pusher default ${E.CONFIG_DEFAULTS.hybridPusher.nRotors} rotors, the sheet draws 2 + ${lcE.nRotors}`);

  const lay = {};
  for (const [key, nTip] of [["liftcruise", 0], ["hybridPusher", 2]]) {
    const d = lay[key] = drawn(E, sw(key));
    const lift = d.rot.filter((r) => !r.tilting), tilt = d.rot.filter((r) => r.tilting);
    const want = 8 + nTip;
    /* 1, 2 the counts and the boom arrangement */
    if (d.inp.nPropHover !== want || d.rot.length !== want)
      out.push(`${key}: ${d.inp.nPropHover} rotors sized, ${d.rot.length} drawn; want ${want}`);
    if (lift.length !== 8 || lift.some((r) => !r.stopped)) out.push(`${key}: ${lift.length} lift rotors (stopped: ${lift.filter((r) => r.stopped).length}); want 8, all stopped`);
    if (tilt.length !== nTip) out.push(`${key}: ${tilt.length} tilting rotors; want ${nTip}`);
    if (d.booms.length !== 4) out.push(`${key}: ${d.booms.length} booms drawn; want 4`);
    const ys = [...new Set(lift.map((r) => +r.y.toFixed(6)))].sort((a, b) => a - b);
    const perY = ys.map((y) => lift.filter((r) => Math.abs(r.y - y) < TOL).length);
    if (ys.length !== 4 || perY.some((n) => n !== 2)) out.push(`${key}: lift rotors at ${ys.length} lateral stations (${perY.join("/")}); want 4 booms of 2`);
    if (d.cfg.boomCount !== d.booms.length || d.G.boomCountMismatch)
      out.push(`${key}: ${d.booms.length} booms drawn, ${d.cfg.boomCount} sized`);
    if (nTip) {
      const yBoomMax = Math.max(...lift.map((r) => Math.abs(r.y)));
      if (tilt.some((r) => Math.abs(r.y) <= yBoomMax)) out.push(`${key}: a tilting rotor inboard of the outer boom`);
    }
    /* 3 NASA's cabin margin */
    const R = lift[0]?.radius ?? NaN, half = (Number(d.inp.fusDiam) || 1.65) / 2;
    const yIn = Math.min(...lift.map((r) => Math.abs(r.y)));
    const margin = (yIn - R - half) / R;
    if (d.G.innerBoomsClearCabin !== true || Math.abs(margin - E.NASA_LAYOUT.innerDiscClearOverR) > 1e-6)
      out.push(`${key}: inner disc edge ${margin.toFixed(4)} R outside the cabin side, flag ${d.G.innerBoomsClearCabin}; want ${E.NASA_LAYOUT.innerDiscClearOverR}`);
    if (lift.some((r) => Math.abs(r.y) - r.radius < half - 1e-9)) out.push(`${key}: a lift disc over the cabin in plan`);
    /* the outer pair one pitch out: no closer than a diameter (discs touch), no further than
       RAVEN's 1.158 D, the spacing the row uses wherever the span has room */
    const step = ys[3] - ys[2];
    if (!(step >= 2 * R - 1e-6 && step <= 1.158 * 2 * R + 1e-6))
      out.push(`${key}: inner-to-outer boom step ${(step / (2 * R)).toFixed(4)} D; want 1 to 1.158 D`);
    if (d.G.overlapped || (d.G.collisions ?? []).length) out.push(`${key}: rotors overlapped or colliding`);
    notes.push(`${key}: n ${d.inp.nPropHover}, D ${(2 * R).toFixed(3)} m, MTOW ${d.SR.MTOW.toFixed(1)} kg, lift booms at y = ${ys.filter((y) => y > 0).map((y) => y.toFixed(2)).join(", ")} m, margin ${margin.toFixed(4)} R`);
  }

  /* 4 the app default keeps its even row */
  {
    const d = drawn(E, E.DEFAULT_PARAMS);
    const ys = [...new Set(d.rot.map((r) => +r.y.toFixed(6)))].sort((a, b) => a - b);
    const steps = ys.slice(1).map((y, i) => y - ys[i]);
    if (d.G.innerBoomsClearCabin !== false || steps.some((s) => Math.abs(s - steps[0]) > 1e-6))
      out.push(`app default: lateral steps ${steps.map((s) => s.toFixed(3)).join("/")}, flag ${d.G.innerBoomsClearCabin}; want the even row`);
    notes.push(`app default ${d.inp.configType}: ${d.rot.length} rotors, even row, step ${steps[0]?.toFixed(3)} m`);
  }

  /* 5 the tilt+lift+pusher tilts its tip pair */
  for (const n of [6, 8, 10, 12]) {
    const c = E.resolveConfiguration({ configType: "hybridPusher", nPropHover: n }, n);
    if (c.nTilting !== 2 || c.nStopped !== n - 2) out.push(`hybridPusher at ${n}: ${c.nTilting} tilting, ${c.nStopped} stopped; want 2 and ${n - 2}`);
  }

  /* 6 the three copies of the tip-pair rule, and booms drawn vs sized */
  for (const key of ["liftcruise", "hybrid", "hybridPusher"]) for (const n of [4, 6, 8, 10, 12]) {
    const base = sw(key), q = { ...base, nPropHover: n };
    const d = drawn(E, q);
    const nTipDrawn = d.rot.filter((r) => /^Tip rotor/.test(r.label)).length;
    const nTipWinglet = E.tipRotorPair(d.cfg);
    const onBooms = d.cfg.nStopped + Math.max(0, d.cfg.nTilting - nTipDrawn);
    const boomsFromRule = onBooms > 0 ? Math.max(2, 2 * Math.ceil(onBooms / 4)) : 0;
    if (nTipDrawn !== nTipWinglet || d.cfg.boomCount !== boomsFromRule || (d.booms.length !== d.cfg.boomCount && !d.G.overlapped))
      out.push(`${key} at ${n}: tip pair drawn ${nTipDrawn}, winglet rule ${nTipWinglet}; booms sized ${d.cfg.boomCount}, drawn ${d.booms.length}, implied by the drawn tip pair ${boomsFromRule}`);
  }
  return { out, notes };
}

const MUTANTS = [
  { name: "the lift+cruise back to four rotors", file: "src/engine/configuration.js",
    from: "  liftcruise:   { nRotors: 8,", to: "  liftcruise:   { nRotors: 4," },
  { name: "the tilt+lift+pusher back to six", file: "src/engine/configuration.js",
    from: "  hybridPusher: { nRotors: 10,", to: "  hybridPusher: { nRotors: 6," },
  { name: "no fixed tilting pair", file: "src/engine/configuration.js",
    from: "    nTiltFixed: 2,\n", to: "" },
  { name: "the stopped count ignores the fixed pair", file: "src/engine/configuration.js",
    from: ": c.nTiltFixed != null ? Math.max(0, N - c.nTiltFixed)", to: ": false ? 0" },
  { name: "the drawing's tip rule without the lone pair", file: "src/engine/geometry.js",
    from: "((nStopped + nTilting - 2) <= 4 || nTilting === 2)) ? 2 : 0;  // @formula FORMULA-GEOM-233", to: "((nStopped + nTilting - 2) <= 4)) ? 2 : 0;  // @formula FORMULA-GEOM-233" },
  { name: "the boom count's tip rule without the lone pair", file: "src/engine/configuration.js",
    from: "((nStopped + nTilt - 2) <= 4 || nTilt === 2)) ? 2 : 0;", to: "((nStopped + nTilt - 2) <= 4)) ? 2 : 0;" },
  { name: "the winglet's tip rule without the lone pair", file: "src/engine/winglet.js",
    from: "return (!noBooms && nTilting >= 2 && ((nStopped + nTilting - 2) <= 4 || nTilting === 2)) ? 2 : 0;", to: "return (!noBooms && nTilting >= 2 && ((nStopped + nTilting - 2) <= 4)) ? 2 : 0;" },
  { name: "the inner booms left on the even row", file: "src/engine/geometry.js",
    from: "if (yIn > ys[nP] && pIn >= D) {", to: "if (false) {" },
  { name: "the cabin margin applied with no room", file: "src/engine/geometry.js",
    from: "if (yIn > ys[nP] && pIn >= D) {", to: "if (yIn > ys[nP]) {" },
  { name: "a margin not the deck's", file: "src/engine/geometry.js",
    from: "  innerDiscClearOverR:   0.113,", to: "  innerDiscClearOverR:   0.05," },
  { name: "the margin added to a diameter", file: "src/engine/geometry.js",
    from: "const yIn = fD / 2 + L.innerDiscClearOverR * R + R;", to: "const yIn = fD / 2 + L.innerDiscClearOverR * R + 2 * R;" },
  { name: "the outer booms stepped by the room, not the pitch", file: "src/engine/geometry.js",
    from: "const pIn = Math.min(CLEAR * D, (halfB - yIn) / (nP - 1));", to: "const pIn = (halfB - yIn) / (nP - 1);" },
];

let fail = false;
try {
  const E = await engineWith();
  const { out, notes } = findings(E);
  console.log("Eight lift rotors on four booms (NASA L+C-E NDARC deck; CHG-142): the engine as it is");
  if (out.length) { fail = true; for (const x of out) console.log("  FAIL  " + x); }
  else console.log("  PASS  every check");
  for (const n of notes) console.log("        " + n);
  if (!process.argv.includes("--no-mutants")) {
    console.log("\nMutants: each must be caught");
    for (const m of MUTANTS) {
      const Em = await engineWith([m]);   /* a mutant that does not apply is the harness's error, never a catch */
      let f;
      try { f = findings(Em).out; } catch (e) { f = [`threw: ${e.message}`]; }
      if (f.length) console.log(`  PASS  caught: ${m.name}   (${f[0].slice(0, 110)})`);
      else { fail = true; console.log(`  FAIL  NOT caught: ${m.name}`); }
    }
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
console.log(fail ? "\nBoom stations: FAILED" : "\nBoom stations: all checks pass, all mutants caught");
if (fail) process.exit(1);
