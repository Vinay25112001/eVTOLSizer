# Adding a feature

A checklist, in the order the work goes. Each step names the gate that will
fail if the step is skipped, so `npm test` tells you what you missed.
`docs/CODE-MAP.md` says where things live.

## 1. Put the code in its layer

- A calculation for the eVTOL goes in `src/engine/` (or `src/engine.js` if it
  belongs in the sizing loop); one for another vehicle goes in its folder
  under `src/classes/`.
- Drawing goes in a `.jsx` file, `src/panels/`, `src/tabs/` or `src/ui/`.
- Computation must not import the view, and the engine must not import a
  vehicle class, three.js or a Node built-in. `validation/layer-boundaries.mjs`
  fails on a new edge.
- A new eVTOL tab must be reachable, labelled and drawn:
  `validation/tab-registry.mjs`.

## 2. Settings and secrets

- Read a build setting only through `src/config/env.js`, add its name to
  `.env.example`, and supply it to the live build in
  `.github/workflows/deploy.yml`. `validation/env-config.mjs` and
  `validation/deploy-env.mjs` check all three.
- Never put a secret in a `VITE_` variable: Vite copies those into the page.
  A key the site needs goes in a Supabase function's settings, the way the
  AI key does (`docs/AI-PROXY.md`).

## 3. Formulas and constants

- A physical constant comes from `src/engine/constants.js`:
  `validation/constants.mjs` reads every file for stray literals.
- A formula the register lists carries `// @formula <ID>` at the end of its
  line. Code around it can move freely: `validation/formula-register.mjs`
  finds each formula by its marker and fails only if the formula itself
  changed. After lines have moved, `npm run formula-lines` lists the register
  line numbers that are behind, and `npm run formula-lines -- --write` updates
  them and the matching ledger sites. Rows in `AUDIT/FORMULA-REGISTER.md` and
  `AUDIT/PHASE-2-LEDGER.md` are the holder's: a new or changed formula is
  reported to them, not added by hand.

## 4. A gate for it

- Write `validation/<name>.mjs`: print one `PASS` or `FAIL` line per check
  and exit 1 if any failed.
- Add `node validation/<name>.mjs` to the `test` script in `package.json`,
  and a `test:<name>` script beside the others.
- Add a row to `validation/harness-manifest.mjs` saying what the gate proves.
  `validation/report-manifest.mjs` fails on a gate in one list and not the
  other.
- Prove each check can fail: put the defect it guards against back in, on a
  copy, and watch the check fail. A check that cannot fail proves nothing.

## 5. Record it

- One entry in `AUDIT/CHANGE-CONTROL.md` per change: what changed, what
  numbers moved, the sources, the checks and their results.
- A user-facing change gets a line under `## [Unreleased]` in `CHANGELOG.md`.

## 6. Ship it

- Work on a branch, open a pull request (`verify.yml` runs every gate), merge
  into `staging` and look at the staging site, then merge `staging` into
  `main`, which publishes. `docs/STAGING.md` and `DEPLOY.md` have the steps.
