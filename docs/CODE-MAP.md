# Code map: where things live and what may import what

This page is for whoever changes the code next. It says where each kind of
code goes and which imports are allowed; `validation/dev-docs.mjs` checks that
it names every folder in `src/` and that every path and command it gives
exists. The measured picture (data flow, the sizing loop, the dependency
graph, units) is in `AUDIT/ARCHITECTURE.md`; this page does not repeat it.
Adding something? Read `docs/ADDING-A-FEATURE.md`. Shipping it? Read
`docs/STAGING.md` and `DEPLOY.md`.

## The three layers

| layer | what it is | where |
|---|---|---|
| engine | the eVTOL calculation: atmosphere, mission, power, mass, geometry, the sizing loop | `src/engine.js`, `src/engine/` |
| computation | every other calculation and data module: the vehicle classes' engines, exports, helpers | `.js` and `.mjs` files outside `src/panels/`, `src/tabs/` and `src/ui/` |
| view | what draws: React components, panels, tabs, charts, 3-D scenes | `.jsx` files, `src/panels/`, `src/tabs/`, `src/ui/` |

The rules, which `validation/layer-boundaries.mjs` enforces:

1. The engine imports no view, nothing from `src/classes/`, no three.js and no
   Node built-in. It runs in the browser, in Node (`src/api.js`) and in the
   gates, so it may depend on nothing that only one of those has.
2. Only `src/api.js` imports Node built-ins.
3. Nothing in `src/` imports a file outside `src/`.
4. Computation does not import the view. Some older edges do, and the gate
   lists each one; the list can only shrink. When you remove one, delete its
   row from `ALLOWED` in the gate.
5. `src/` has no import cycle.
6. Each Supabase function imports only files in its own folder.

## `src/`

| entry | what it holds |
|---|---|
| `src/main.jsx` | the start: mounts `src/classes/Root.jsx` and the stage badge |
| `src/App.jsx` | the eVTOL studio: its inputs, its tabs, and the call into `src/engine.js` |
| `src/AuthSystem.jsx` | the sign-in window and the profile; every decision is made by the function `auth` (`docs/AUTH.md`) |
| `src/CommunityFeatures.jsx` | sharing, the leaderboard, and working on one design together (live shared edits and voice) |
| `src/Components.jsx` | eVTOL panels used by several tabs, among them the weight-and-balance envelope and the component database with its AI lookup |
| `src/api.js` | the Node entry point (`docs/API.md`); `bin/evtol-size.mjs` is its command line |
| `src/engine.js` | the eVTOL sizing loop, `runSizing` |
| `src/engine/` | the engine's modules: atmosphere, constants, configuration, geometry, mesh, rotors, gear and the rest |
| `src/classes/` | the other design modes and vehicle classes: `aircraft/`, `bizjet/`, `drone/`, `trainer/`, `transport/`, `turboprop/`; `registry.js` lists the classes, `Root.jsx` switches between the eVTOL, aircraft and drone studios |
| `src/config/` | `env.js`, the only file that reads the build's settings (`import.meta.env`) |
| `src/data/` | reference data: aircraft and eVTOL databases, drone parts, materials, tyres, the UIUC airfoil index, OpenVSP models and the rest |
| `src/export/` | what the site writes out: the report, OpenVSP and CPACS files, autopilot formats, traceability |
| `src/lib/` | shared helpers: the design file (`designfile.js`, the boundary every sized run passes), theme, display preferences (day or night, held once for all three studios), Supabase sign-in, the AI client (`ai-client.js`) |
| `src/panels/` | the panels inside the tabs, and the 3-D scenes |
| `src/tabs/` | one file per eVTOL tab; `_manifest.json` lists them |
| `src/ui/` | shared view pieces: tokens, primitives, charts, marks, the stage badge |

Some work runs in Web Workers, started with `new Worker(...)` from the panel
that needs it, so a long calculation does not freeze the page.

## The rest of the repository

| folder | what it holds |
|---|---|
| `validation/` | the gates. `npm test` runs them in the order its `test` script lists; `validation/harness-manifest.mjs` says what each proves; `validation/report.mjs` writes `VALIDATION.md` (`npm run report`), on the one Node version `.github/workflows/verify.yml` names and on no other, and `npm run report:check` compares it with what the harnesses print now, line by line after `validation/lib/report-norm.mjs` (its `sameLine` allows a double's last digits and a long iteration count to differ, because Node computes `pow` with the operating system's C library and Windows and the Linux runner print different last bits) |
| `tools/` | scripts run by hand: data extraction, renders, and `formula-lines.mjs`, which brings the formula register's line numbers up to date |
| `bin/` | the command line, `evtol-size.mjs` |
| `supabase/` | `functions/ai-chat/`, the server side of the AI features (`docs/AI-PROXY.md`); `functions/auth/`, sign-in, with `auth-schema.sql`, `rls-policies.sql`, `rls-rollback.sql` and `rls-check.sql` (`docs/AUTH.md`) |
| `public/` | files served as they are: the UIUC airfoil set, the icon, and `_headers` (read by Cloudflare Pages only; see `docs/STAGING.md`) |
| `AUDIT/` | the audit: `ARCHITECTURE.md`, `FORMULA-REGISTER.md`, `PHASE-2-LEDGER.md`, `FINDINGS.md`, `CHANGE-CONTROL.md` |
| `docs/` | the user guide, the theory, the mode notes, and these pages |
| `.github/workflows/` | `verify.yml` (the gates, on every pull request and on pushes to `main` and `staging`) and `deploy.yml` (gates, then GitHub Pages) |

## Settings and stages

Every setting the build reads goes through `src/config/env.js`, which also
says which stage a build is for: production (`npm run build`), staging
(`npm run build:staging`) or development (`npm run dev`). Values come from
`.env.<mode>` files, which git ignores; `.env.example` lists every name. A
value in a `VITE_` variable is copied into the page, so it must never be a
secret: secrets live in Supabase function settings (`docs/AI-PROXY.md`).
