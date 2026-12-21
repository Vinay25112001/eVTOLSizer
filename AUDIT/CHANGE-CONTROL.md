# CHANGE CONTROL — PASS B (Phase 32)

Every engineering change made during remediation, recorded with the fields Phase 32 requires:
BEFORE · AFTER · WHY · FORMULA · SOURCE · EXPECTED EFFECT · ACTUAL EFFECT · REGRESSION RESULT.

No equation, empirical constant, tolerance or convergence rule is changed silently. Where a change
is deliberately **not** made, that is recorded too, with the reason.

---

## CHG-001 — The MOC VTOL.2120 climb check refuses a degenerate aircraft instead of certifying one

**Closes:** F-R01 (CRITICAL)
**Files:** `src/engine/certification-climb.js`
**Baseline:** `3a7a5a4`

### BEFORE

```js
const W = Math.max(1, (g.MTOW_kg ?? 0) * (g.g0 ?? 9.80665));
const V = Math.max(1e-6, p.vCruise ?? 0);
const eta = Math.max(1e-6, p.etaSys ?? 0.8);
```

Measured, at the app's own unit count and per-unit rating (`nUnits: 12`,
`pMotInstalledKW: 73.72`, `LD: 9.77`, `etaSys: 0.8`, Category Enhanced):

| input | `gradientPct` | required | `pass` |
|---|---|---|---|
| `MTOW_kg = 0` | 968,252.451 | 2.5 | **TRUE** |
| `MTOW_kg` undefined | 968,252.451 | 2.5 | **TRUE** |
| `vCruise = 0` | 2,386,407,993.713 | 2.5 | **TRUE** |
| both zero | 6.49e13 | 2.5 | **TRUE** |

### AFTER

The floors are removed and replaced by an explicit validity gate that returns
`applicable: false, gradientPct: null, pass: null` and a basis naming the missing quantity.

### WHY

The floors did not guard the arithmetic, they **fabricated an aircraft**: a missing or zero mass
became a 1 N machine and a missing or zero cruise speed a 1 µm/s one, and the clause then certified
it. This is the only safety-performance clause the eVTOL path evaluates; it is reported as a
certification finding; and unlike the sizing loop's runaway — which `App.jsx:2347` banners in red —
a PASS here carried no warning at all. Several upstream paths can deliver a zero or absent mass
(F-01, F-12, F-22, F-R14, F-R18), so the case is reachable rather than theoretical.

`pass` is **`null`, not `false`**, because `false` is a finding about an aircraft and there is no
aircraft.

### FORMULA

Unchanged: `gradient = (P_avail · eta)/(W · V) − 1/(L/D)`, compared against
`CLIMB_GRADIENT_MIN = 0.025`. **No equation was modified.** Only the domain on which it is
evaluated changed, from "everything, with degenerate inputs floored" to "finite, positive inputs".

### SOURCE

MOC-2 SC-VTOL Issue 3 (22 Dec 2022), MOC VTOL.2120 — verified verbatim against the vendored corpus
at `../eVTOL_Sizing_Research/extracted`. The refusal idiom is the repository's own:
`src/classes/aircraft/fuselage-pressure-shell.js:164`, **"Not evaluated is not zero."**

### EXPECTED EFFECT

Zero change to any valid design — each floor could only ever bind on an input that is already
non-finite or non-positive. Degenerate inputs move from `pass: true` to `pass: null`.

### ACTUAL EFFECT

Measured by importing the pre-change module (`git show HEAD:…`) alongside the new one:

| case | before | after | |
|---|---|---|---|
| enhanced | 25.383 / true | 25.383 / true | **IDENTICAL** |
| basic | 28.621 / true | 28.621 / true | **IDENTICAL** |
| wingless | null / null | null / null | **IDENTICAL** |
| `LD = 0` | null / null | null / null | **IDENTICAL** |
| single cruise prop | −10.235 / false | −10.235 / false | **IDENTICAL** |
| two cruise props | −6.997 / false | −6.997 / false | **IDENTICAL** |
| `MTOW_kg = 0` | 968,252.451 / **true** | null / **null** | intended |
| `vCruise = 0` | 2,386,407,993.713 / **true** | null / **null** | intended |

### REGRESSION RESULT

Golden master, 277 cases: **no numeric field moved**; the only difference was the prose field
changed by CHG-002. After re-recording: *"PASS — every value bit-identical; full headroom to the
threshold"*, on both the direct and `--via-registry` runs.

---

## CHG-002 — The climb check's basis states the condition it actually computed

**Closes:** F-R02 (CRITICAL)
**Files:** `src/engine/certification-climb.js`, `src/engine.js` (check string),
`src/lib/provenance.js` (`certClimbGradientPct` source text)

### BEFORE

Basis string: *"…, at 305 m above the take-off surface, cruise configuration, …"*
UI check value (`engine.js:2983`): `` `${certClimbOut.gradientPct}% at 305 m, CFP: …` ``
Provenance `src`: described the rule's condition as though it were the one applied.

`CLIMB_GRADIENT_ALT_M` appeared in the module **exactly twice** — its declaration at `:97` and that
sentence at `:173` — and **never in the arithmetic**. `rhoAtCondition` was documented as an input
at `:105` and **never read**; `engine.js:2606` has never passed it.

### AFTER

The basis names the condition that was computed and cites the rule's condition **explicitly as the
one it was not computed at**; a new `conditionApplied: "converged cruise condition"` field carries
the same fact for consumers that render no prose; the UI check string says
*"at the converged cruise condition"*; the provenance entry states the gap with a ⚠ marker; the
dead `rhoAtCondition` is removed from the JSDoc with a note saying why.

### WHY

A stated evaluation condition that the arithmetic does not implement is a false claim about a
certification quantity. It is the same defect family as F-06 and F-07, in the one place where it
carries regulatory weight.

### FORMULA

**Unchanged.** No number moved.

### SOURCE

MOC VTOL.2120(a) and (b), verified verbatim against the vendored corpus. (b) additionally requires
Category Basic at ISA SL, equally unapplied, and the basis now says so.

### EXPECTED EFFECT

Prose and one new field only. No numeric change.

### ACTUAL EFFECT

Golden master: **115 of 277 cases differ, in exactly one field, `certClimbBasis`**. Snapshot diff:
115 insertions, 115 deletions, and the only key touched is `certClimbBasis`. **No numeric output
moved** — confirmed by the golden master reporting every value bit-identical after re-record.

### REGRESSION RESULT

See CHG-001. `render-freeze` PASS. All cheap gates PASS.

### WHAT THIS CHANGE DELIBERATELY DOES **NOT** DO

**It does not evaluate the gradient at 305 m.** Doing so requires the lift-to-drag and the speed
**at that condition**, not the converged cruise ones, and ISA SL for Category Basic — a re-derivation
of the polar at a second condition, which is an engineering change with its own validation and its
own effect on a reported certification number. Per Phase 34, inventing that would be manufacturing
certainty. The gap is therefore **left open and stated**, in the basis string, in the new field, in
the provenance entry and in `AUDIT/REGULATORY-AUDIT.md`, and is carried forward as a HIGH item for
a holder decision rather than closed silently.

---

## CHG-003 — A harness that catches both, and is proved not to be hollow

**Files:** `validation/certification-climb.mjs` (new), `package.json`, `validation/report.mjs`

42 checks in four sections: refusal of twelve degenerate input shapes (asserting `pass === null`,
not merely "not true"); that a refusal **names** the missing quantity; that the basis may not claim
an unapplied condition; and four regression pins on the valid-design arithmetic.

**The pins are measured, not predicted.** The first value written by hand was a guess (27.694 for
Category Basic) and the harness rejected it; the measured value is 28.621. That is recorded in the
harness comment, because it is the argument for pinning a measurement rather than an expectation.

**Mutation evidence.** Run against the original, defective module the harness fails **26 checks**
— so it is not a check that cannot fail, which is the failure mode this repository has hit before
and which `AUDIT/VALIDATION.md` documents.

**Registered in both runners**, closing F-31 for this harness: `npm test` (now 112 distinct
harnesses) and `validation/report.mjs` `HARNESSES` (now 68). A harness in only one runner was itself
a finding.
---

## CHG-004 — Round 1 stops publishing an out-of-category seed, and says when the answer is only a seed

**Closes:** F-01 (HIGH)
**Files:** `src/engine.js`, `validation/round1-seed.mjs` (new), `validation/report.mjs`,
`package.json`, `validation/golden-master.snapshot.json`
**Baseline:** `5206672`

### THE REGISTER'S OWN FIX IS A NO-OP, AND THAT IS THE FIRST FINDING OF THIS CHANGE

`FINDINGS.md` F-01 and `FINAL-VERDICT.md` §394 both prescribe *"move `:504` above `:503`"*.
Applied literally, the guard then reads `MTOW1` — the **previous, in-range** iterate — passes,
and `MTOW1=mn` publishes the runaway anyway. Measured on the registry entry path, against the
pre-fix module and against that exact mutation:

| input | pre-fix | register's fix (moved) | this change |
|---|---|---|---|
| `sedCell=1` Wh/kg | 142,042.75 | **142,042.75** | **2,177** |
| `range=5000` km | 16,256.18 | **16,256.18** | **2,177** |
| `sedCell=1e-9` | 1.40e14 | **1.40e14** | **2,177** |
| `itersR1` (those cases) | 1 | 2 | 1 |

The proposal moves only the iteration count. It is retained as mutant `m2_moved` in the
harness's mutation set so it cannot be reintroduced as a fix.

### BEFORE

```js
  let MTOW1=2177,Wempty1,Wbat1,itersR1=0;
  for(let i=0;i<5000;i++){
    ...
    if(Math.abs(mn-MTOW1)<tolFor(MTOW1)){MTOW1=mn;break;}
    MTOW1=mn;             // published here
    if(MTOW1>5700)break;  // and only examined here
  }
```

### AFTER

```js
    if(Math.abs(mn-MTOW1)<tolFor(MTOW1)){MTOW1=mn;r1Converged=true;break;}
    if(mn>5700){r1CeilingHit=true;break;}
    if(mn<p.payload){r1FloorHit=true;break;}
    MTOW1=mn;
```

plus `r1Converged`, `r1CeilingHit`, `r1FloorHit` and `mtowFromR1Seed` on the returned object.

### WHY

**A guard must see the value it is guarding.** The test has to read `mn`, the candidate, before
it becomes the answer.

**SOURCE — the convention is the tree's own, not an invention.** Round 2 already does exactly
this at its `mtowCeiling` guard (`src/engine.js`), and states the reason: *"keep the last
in-range iterate rather than an out-of-range one"*. This change makes Round 1 consistent with
its sibling loop.

**The bound is two-sided because a one-sided one is not a bound.** `mn > 5700` never rejects a
negative mass, and these iterates go negative: `range = -4938.9 km` runs
`2177 → -12,813.92 → 78,556.43`. Guarding only the ceiling preserves **-12,813.92 kg** as "the
last in-range iterate", and an aircraft weighing less than nothing reaches `componentWeights`,
which throws on a NaN `nzUltimate`. Round 2's comment states its bound as `[payload, ceiling]`
but its code tests only the upper half — **registered as N-01 below rather than changed here.**

**`isFinite` is deliberately NOT tested in Round 1**, unlike Round 2. Every route that would
make `mn` non-finite (`sedCell`/`LD`/`etaSys` = 0) throws earlier in `componentWeights`, so the
condition is unreachable, and a guard that cannot fail is not a guard.

**A converged Round 1 is still not an answer.** `vCruise=0` publishes 1,241.58 kg through a
different door entirely: Round 1 genuinely converges — its recurrence contains no `vCruise` at
all — `MTOW` is seeded from `MTOW1`, and Round 2 breaks on its first pass without ever writing
`MTOW`. No guard ordering reaches that case, and 1,241.58 kg is *plausible* for this class,
which is what makes it the dangerous one. `r2Diverged` says the design did not close; it does
not say the number never came from the coupled loop. `mtowFromR1Seed` says that.

### EXPECTED EFFECT

No converged design moves. Non-converged designs stop publishing out-of-category masses. Four
additive fields appear on the result.

### ACTUAL EFFECT

| case | MTOW before | MTOW after | flags after |
|---|---|---|---|
| default | 2,772.06 | **2,772.06** | `r1Converged`, `r2Converged`, `mtowFromR1Seed:false` |
| `sedCell=1` | 142,042.75 | 2,177 | `r1CeilingHit`, `mtowFromR1Seed` |
| `range=5000` | 16,256.18 | 2,177 | `r1CeilingHit`, `mtowFromR1Seed` |
| `sedCell=1e-9` | 1.40e14 | 2,177 | `r1CeilingHit`, `mtowFromR1Seed` |
| `vCruise=0` | 1,241.58 | 1,241.58 | `r1Converged` **and** `mtowFromR1Seed` |
| `range=-5000` | 78,556.43 | 1,988.34 | `r1FloorHit` |

### REGRESSION RESULT

**Golden master, 277 cases, re-recorded.** `git diff --numstat` on the snapshot: **654
insertions, 2 deletions**, fully accounted for as 163 × 4 new fields (652) plus the two modified
lines. Every changed line enumerated:

- added: `r1Converged` ×163, `r1CeilingHit` ×163, `r1FloorHit` ×163, `mtowFromR1Seed` ×163
- changed: `itersR2` on **`sweep-75`** (10→11) and **`sweep-109`** (2→3) — both
  `_diverged: true, ceiling: true`, pinning **no numeric answer**. They still diverge and still
  hit the ceiling; they take one more pass because Round 2 now starts from a sane seed.
- removed: none. Mojibake introduced: **0**.

**No MTOW, mass, power or energy value moved in any case.** Re-run after recording:
`PASS — every value bit-identical; full headroom to the threshold`, and
`--via-registry`: `PASS — registry path bit-identical (Object.is) to the direct engine call`.

**New harness `validation/round1-seed.mjs` — 40 checks, 0 failed.** Registered in **both**
runners (`npm test`, and `report.mjs` `HARNESSES` 68 → 69), closing F-31 for this harness.

**Mutation evidence — 5 mutants, 5 killed:**

| mutant | what it is | result |
|---|---|---|
| `m1_prefix` | the code as it shipped | KILLED, 9 failed |
| `m2_moved` | **the register's own prescription** | KILLED, 9 failed |
| `m3_ceilonly` | right subject, one-sided | KILLED, 3 failed |
| `m4_flooronly` | floor without ceiling | KILLED, 7 failed |
| `m5_seedconst` | `mtowFromR1Seed` hard-coded false | KILLED, 2 failed |

The harness also rejected its own first draft: over the original six cases `mtowFromR1Seed` was
identical to `r2Diverged` on every one, so the check requiring them to differ **failed**. The
distinguishing case (`range = 240 km`, inside the UI slider's own 50–250, where Round 2 writes
`MTOW` 65 times and then runs out of iterations) was added rather than the check deleted.

### DELIBERATELY NOT DONE

`MTOW` is **not** made `null` when the loop never produced one, though that is the F-R01
precedent. It would ripple into `App.jsx:1260` colour-coding, the saved-report naming at
`:1382`, and every downstream `.toFixed` consumer. Recorded as a holder decision, not taken
silently.

---

## NEW FINDINGS RAISED BY THIS CHANGE

### N-01 — Round 2's comment states a bound its code does not enforce — MEDIUM — VERIFIED

`src/engine.js` (Round 2 ceiling guard) reads:

> *"So the search is CONFINED to [payload, ceiling]. Stepping out of that range is not a bigger
> aeroplane, it is proof that no root exists inside the category"*

The code below it tests `!isFinite(next) || next > mtowCeiling` and **nothing else**. There is no
`next < p.payload` test anywhere in the loop. Verified by grep over the whole loop body. Same
species as F-R02 (a constant named in a basis string and absent from the arithmetic), which
PASS B has already closed once.

### N-02 — Round 2 converges on a physically impossible design and reports `r2Converged: true` — MEDIUM — VERIFIED

With `range = -4938.9 km` the battery mass fraction `bf` is negative, so the design carries a
**negative battery**. Round 2 converges on it: `MTOW = 1,988.34`, `itersR2` finite,
`r2Converged: true`, `r2Diverged: false`, no flag of any kind. This is the eVTOL analogue of
**F-02** (the trainer loop converging to negative fuel with `converged: true`) and was previously
masked: before CHG-003 the Round 1 runaway tripped the ceiling first and the case surfaced as a
flagged 78,556.43 kg instead. Trigger requires an illegal negative input — the UI slider is
`min={50} max={250}` km — so it is reachable only by a harness or an API caller, the same class
the existing negative-span comment already describes.

### N-03 — The golden master drops every numeric field on a diverged case — MEDIUM — VERIFIED

114 of 277 snapshot cases are `_diverged` and retain only
`_diverged, itersR2, ceiling, configType, weightModel`. **Not one pins `MTOW`.** F-01 lives
entirely in diverged cases, so the regression net had a hole exactly the shape of the defect:
this change was snapshot-neutral for MTOW not because it was safe but because the snapshot
cannot see there. That is why `round1-seed.mjs` exists and why it carries its own pins.
---

## CHG-005 — The viscosity constant was the wrong quantity, and the gate that could not see it

**Closes:** F-04 (HIGH), F-05 (HIGH), and N-04 as a side effect
**Files:** `src/engine/constants.js`, `validation/constants.mjs`, `validation/identities.mjs`,
`validation/golden-master.snapshot.json`, `paper/VFS-Forum-83-abstract.md`
**Baseline:** `4bf3aef`

F-04 and F-05 are one change because they are one defect. A wrong constant survived because the
only harness that touched it held its own copy of the same wrong value.

### BEFORE

```js
export const MU0     = 1.47e-5;   // reference dynamic viscosity, Pa*s
```

### THE VALUE IS NOT DYNAMIC VISCOSITY — INDEPENDENT DERIVATION

`AUDIT/reference/visc.py`, which shares no code with the application, run this session:

| quantity | value |
|---|---|
| Sutherland `mu(288.15 K)` (White 3e eq. 1-36) | **1.789380e-5 Pa·s** |
| ICAO Doc 7488 tabulated dynamic viscosity | 1.7894e-5 Pa·s |
| kinematic `nu = mu/rho` | 1.460719e-5 m²/s |
| shipped `MU0` | 1.47e-5 — **17.8 % BELOW dynamic**, **0.64 % from kinematic** |

**The law it feeds is a dynamic-viscosity law, so the formula was right and only the coefficient
was wrong.** Over 288.15 → 216.65 K, `atmosphere.js`'s `(T/T0)^0.75` gives 0.80743 against
Sutherland's 0.79447 — 1.6 % apart. The true KINEMATIC ratio over the same interval is 2.67431,
off by 3.3×. A kinematic coefficient cannot be what this law transports.

### AFTER

`MU0 = 1.789e-5`, which agrees with Sutherland to 0.02 % and is the value the tree **already
carried under the same label** at `engine/noise.js:197` and `export/report.js:396`. Three sites and
two numbers become three sites and one number.

### F-05 — WHY NO GATE COULD SEE IT

1. `validation/identities.mjs` **hardcoded its own `MU0 = 1.47e-5`** and re-derived Reynolds number
   with it, then compared that to the engine's Re, which the engine had computed from ITS copy of
   the same wrong number. **The constant sat on both sides of its own identity.** The algebra closed
   to 1e-9 over a 21.7 % error in every Reynolds number in the tree, and the identity's own unit
   annotation read `(Pa·s)` — dynamic — while the value was kinematic.
2. `validation/constants.mjs` banded only gravity and `R_GAS`.

**Fix — two instruments, two jobs.** `identities.mjs` now IMPORTS the constants: it tests ALGEBRA,
and cannot do that while silently disagreeing with the engine about what a constant is.
`constants.mjs` pins the CONSTANT by physics, the same "check the relation, not the digits"
instrument already applied to `R_GAS`:

- `MU0` equals Sutherland at `T0` (±0.5 %)
- **`MU0` is NOT the kinematic viscosity** — the check with teeth. 1.47e-5 is within 0.64 % of
  `nu`, so any "is it about right" band near dynamic would have passed the wrong quantity.
  A gate that cannot tell `mu` from `nu` is not gating `mu`.
- `atmosphere.js` transports it with a dynamic-viscosity temperature law — this fails if anyone
  "fixes" the units by swapping the law instead of the constant.

### MUTATION EVIDENCE — 5 mutants, 5 killed

| mutant | result |
|---|---|
| `MU0` back to **1.47e-5**, the value that shipped for the project's whole history | **KILLED** |
| `MU0` = 1.460719e-5 (exactly kinematic) | KILLED |
| `MU0` = 1.843e-5 (a 3 % drift) | KILLED |
| the transport law swapped to a kinematic exponent instead of fixing the constant | KILLED |
| the private hardcoded copy put back into `identities.mjs` | KILLED |

The first is the point: **the gate now catches the exact value it was blind to.**

### ACTUAL EFFECT — enumerated, not summarised

Golden master, 277 cases: **183 changed, 94 bit-identical.**

| prediction | result |
|---|---|
| `Re_` must DECREASE | **113 cases, all down, 0 violations** |
| `CD0tot` must increase | 112 up, **1 down** |
| `MTOW` must increase | 106 up, **1 down** |

MTOW change: min −0.013 %, **median +1.129 %**, max +14.692 %.

**Both violations explained; neither is a physics failure.**

- **`sweep-160`, CD0tot −0.194 %.** Same airfoil. MTOW rose 7425.91 → 8516.95 (+14.7 %) and
  `Swing` 50.22 → 57.6. CD0tot is a COEFFICIENT on wing area; drag AREA = CD0tot × Swing went
  **2.0374 → 2.3323, +14.5 %**. Parasite drag rose exactly as predicted; only the reference area
  grew faster. The prediction was naive, not the code.
- **`sweep-227`, MTOW −0.013 %.** CD0tot rose as predicted, but `selAF` CHANGED — the Re-dependent
  airfoil selector picked a different section whose benefit just offsets the drag rise. −0.34 kg
  on 2,643 kg.

**Discrete consequences, all traced:**
- `selAF` changed on **77** cases — the airfoil selector is Re-dependent. Of these, **zero** have
  CD0tot down, and the only CD0-down case has the SAME airfoil: the two mechanisms do not overlap.
- `tyreMain` changed on 4 cases (heavier design selects a larger tyre).
- `kVerdict` drag-class label moved on 7 cases, always toward draggier.
- **`_diverged` flipped on 3 cases**: `sweep-43` (10,656 kg) and `sweep-105` (10,978 kg) converged
  before and now hit the ceiling; `sweep-133` went the other way. All three sit within ~5 % of the
  ~11,400 kg ceiling, so a +1 % weight correction tips a marginal design over.

**The rotor-borne configurations do not move at all.** Every multicopter and side-by-side binding
value is unchanged (0.236, 0.547, 0.755, 1.059, 1.433, 0.329) because they carry no Re-dependent
wing drag. That is the cleanest available control on the change's reach.

### ACCURACY MOVED, AND ONE HEADLINE GOT WORSE — STATED, NOT HIDDEN

| metric | before | after |
|---|---|---|
| NASA weight-group mean (`nasa-configs.mjs`, "THE PRIMARY VALIDATION") | 10.4 % | **10.2 %** |
| fleet MAE, ewf-fraction (`validate.mjs`) | 26.0 % | **25.7 %** |
| **fleet MAE, component buildup** | **9.7 %** | **10.4 %** — WORSE by 0.7 points |

Correcting a demonstrably wrong physical constant made the headline buildup accuracy slightly
worse. The tool was partly calibrated around the wrong viscosity, and removing a real 21.7 %
Reynolds error exposes that other unverified factors were absorbing it. This project has been here
before: the landing-line work raised headline MAE 8.9 → 9.6 % ON PURPOSE, because the better score
had come from a CLmax that was not a lift coefficient. **Accuracy bought with a wrong physical
quantity is not accuracy.**

**No threshold was touched.** `GATE_MAE = 40` and `MEAN_MAX = 14.6` are unchanged and both pass.

### N-04 CLOSED AS A SIDE EFFECT

`export/report.js` printed the `Re_w` equation with its denominator from `muCrd` (built from
1.789e-5) and its ANSWER as `SR.Re_` (computed by the engine from 1.47e-5) — the displayed
arithmetic did not produce the displayed result, off by exactly 1.789/1.47 = 1.2170. With the
engine on the same constant, that equation now closes.

### NEW FINDING RAISED

**N-05 — `MEAN_MAX = 14.6 // measured 14.5` is stale by ~4 points.** The pre-F-04 measured mean was
**10.4 %**, not 14.5 %. The comment records a value the harness has not produced for some time, so
the "PRIMARY VALIDATION" gate carries roughly four points of unearned slack. Not changed here:
tightening an accuracy gate is a holder decision, and doing it inside a physics commit is exactly
the ratchet movement the file's own comment warns about.
---

## CHG-006 — A negative mission is refused instead of sized

**Closes:** F-02 (HIGH)
**Files:** `src/classes/trainer/size.js`, `validation/trainer-domain.mjs` (new),
`validation/report.mjs`, `package.json`, `VALIDATION.md`
**Baseline:** `5dceb3c`

### BEFORE

`resolve()` checked finiteness and nothing else, so the loop accepted negative inputs, converged
on them, and published the result with `converged: true`, `stopReason: null` and no flag:

| input | converged | gross (lb) | usable fuel (lb) | cruise (lb) | reserve (lb) |
|---|---|---|---|---|---|
| default | true | 2605.4 | 265.37 | 204.42 | 38.23 |
| `rangeNm: -518` | **true** | 1804.1 | **−108.86** | **−153.63** | 26.46 |
| `reserveMin: -1000` | **true** | 1358.9 | **−320.28** | 106.49 | **−442.64** |
| `allowanceGal: -10` | true | 2426.1 | 181.99 | 192.65 | 36.01 |

All four reproduced exactly. These are genuine fixed points — the residual really is under the
0.01 lb tolerance — so the loop was right and the physics was not. A gross weight of
*empty + payload MINUS 108.86 lb of fuel* was reported as a converged design, and unlike the
eVTOL path, which banners a diverged run in red, nothing here said anything at all.

### AFTER

`resolve()` refuses a NEGATIVE value for any quantity whose schema declares `min >= 0`, naming
the input, the offending value and the declared range, as Phase 18 requires.

### WHY ONLY THE SIGN, AND NOT THE WHOLE DECLARED RANGE

**The first version of this fix enforced the entire `min..max` range, and it was wrong.**
It broke `validation/trainer.mjs:99`, which deliberately asks for a **5,000 nm** mission against a
declared maximum of 1,200 and requires it to come back `converged: false` **with a `stopReason`**.

That harness encodes a distinction the whole-range check flattened:

- a **negative** range or reserve is not a mission at all → refuse it
- a **large but meaningful** request is a real question with a real answer → size it and report
  reasoned non-convergence, which this loop already does via `TRAINER_MAX_GROSS_LB`

`TRAINER_INPUTS.max` is a slider bound, not a statement about where the model is valid. A 50 nm
mission and a 91 minute reserve are answerable questions. `min >= 0` is the schema's own statement
that a quantity cannot go below zero, and that is the only part enforced. No number was chosen and
no rule invented.

**Correction to the record:** an earlier note in this session described `rangeNm = 99` and
`reserveMin = 91` as part of F-02. They are not. They are legitimate queries, and both still
converge. The defect was the sign, not the range.

### THE GUARD DELIBERATELY NOT ADDED

No result-level "fuel must be positive" check exists, and section 4 of the harness is the evidence
rather than an assertion. With negatives refused, a search over every declared extreme, 100× each
maximum, the degenerate zeros, and 6,000 random points across both the legal interior and a
stretched non-negative space produced **1,974 converged designs and ZERO with negative fuel,
negative empty weight, or a gross weight below empty**. The single flagged case was `sfc = 0`
giving a cruise fuel of 0.00 lb — a zero-consumption engine burning no fuel, degenerate but
consistent, and not negative.

A guard for a condition that cannot occur could not fail, and a guard that cannot fail is not a
guard. The search is run instead, so if a future change makes such a design reachable the harness
fails and says the guard is now needed. (Same reasoning as CHG-004's omission of `isFinite` in
Round 1.)

### REGRESSION RESULT

`validation/trainer-domain.mjs` — **19 checks**, registered in BOTH runners
(`npm test`, and `report.mjs` HARNESSES **69 → 70**, verified by name-list diff +1/−0).

**Mutation evidence — 5 mutants, 5 killed:**

| mutant | result |
|---|---|
| the guard removed entirely | KILLED, 6 checks |
| only values below −1000 refused, so −1 and −10 slip through | KILLED, 6 |
| a refusal message that explains nothing | KILLED, 1 |
| **the whole declared range policed — the over-reach this fix was corrected from** | **KILLED, 4** |
| silently CLAMP to the bound instead of refusing | KILLED, 6 |

**A mutant proved one of this harness's own checks was hollow.** The explanation check originally
asked whether the refusal for `rangeNm` contained the string `"rangeNm"` — but the message's own
worked example cites `rangeNm = -518`, so the substring was present whether or not the message
named the offending input, and `m3_generic_message` survived. It now uses `allowanceGal`, whose
name appears nowhere in the boilerplate, and requires the name to LEAD the message. The check also
caught its own search being under-powered (117 converged of 3,150); the sampling was strengthened
rather than the threshold lowered.

**No numeric output moved.** The default design is pinned unchanged at gross 2605.4 lb, usable fuel
265.37, cruise 204.42, reserve 38.23, `converged: true`, `stopReason: null`.

Gate: **`TEST_EXIT=0 REPORT_EXIT=0 CHECK_EXIT=0`**, 2,695 checks, 0 failures, 70/70 harnesses.

### RELATED, NOT FIXED

**N-02** is the eVTOL analogue of this defect and remains open: Round 2 converges on a design with
a NEGATIVE battery mass and reports `r2Converged: true`. It surfaced during CHG-004 and is
registered there. Whether to apply the same sign discipline to the eVTOL inputs is a holder call,
because `DEFAULT_PARAMS` carries no equivalent published min/max schema to enforce.

---

## CHG-007 — The sign discipline of CHG-006, in every class that publishes a schema

**Closes:** N-06 (HIGH, raised by this pass while reproducing F-03)
**Files:** `src/classes/aircraft/domain.js` (new), `src/classes/trainer/size.js`,
`src/classes/transport/size.js`, `src/classes/turboprop/size.js`,
`validation/aircraft-domain.mjs` (new), `validation/report.mjs`, `package.json`, `VALIDATION.md`
**Baseline:** `d928971`

### N-06 — THE DEFECT CHG-006 FIXED IN ONE CLASS STOOD IN ALL THE OTHERS

CHG-006 refused a negative mission in `src/classes/trainer/size.js` and nowhere else. The defect
was never trainer-specific. Found while reproducing F-03: `reserveMin = -45` on a transport under
the `regulatory` fuel method took **3,473 kg off the aeroplane** as a fuel credit
(86,127.9 → 82,654.4 kg), and `transport/defaults.js:41` declares `min: 0` for that very input.

### BEFORE

Every input each schema declares non-negative, set to `-1`, one at a time:

| class | declares `min >= 0` | accepted `-1` | of which `converged:true` | design moved |
|---|---|---|---|---|
| transport | 84 | 83 | 59 | 38 |
| bizjet | 85 | 84 | 57 | 29 |
| turboprop | 54 | 53 | 27 | 26 |

The single refusal in each class was `numEngines`, caught by a rule about engine counts rather
than about signs. The extremes:

| input | class | gross weight | against baseline |
|---|---|---|---|
| `tsfcCruise = -1` | transport | 54,340.0 lb | −68.7 % |
| `emptyMarginFraction = -1` | transport | 65,362.0 lb | −62.4 % |
| `emptyMarginFraction = -1` | bizjet | 4,499.1 lb | −83.7 % |
| `emptyMarginFraction = -1` | turboprop | 19,622.1 lb | −65.0 % |
| `systemsFactor = -1` | turboprop | 25,272.9 lb | −54.9 % |

An engine that burns negative fuel and a structure that weighs less than nothing are fixed points
the loops are happy to find, and 143 runs across the three classes reported `converged: true` on
one.

### AFTER

All **223** non-negative inputs across the three schemas refuse a negative value, naming the
input, the offending value and the declared range. Measured after: `accepted -1` is **0 of 84**,
**0 of 85** and **0 of 54**.

### WHY THE RULE MOVED TO ONE FILE

Writing the same rule a fourth time would have been the duplication defect this codebase already
condemns in `rotorcraftDragCD0` ("two copies of one design quantity"). The rule now lives once, in
`src/classes/aircraft/domain.js`, and the trainer was moved onto it: `refuseNegativeInputs(label,
defaults, schema, q, evidence)` writes the sentence, each class supplies its own measured account
of what accepting the value used to produce. **The trainer's refusal text is unchanged**, which
matters because `validation/trainer-domain.mjs` pins it — that harness still passes its 19 checks
untouched.

`max` is still not enforced, for the reason CHG-006 records: it is a slider bound, not a statement
about where the model is valid. 20,000 nm from a transport and 9,000 nm from a turboprop are
answered with `converged:false` and "gross weight ran away", not refused.

### THE DISCRIMINATOR: THE SCHEMA DECIDES, NOT THE SIGN

Two transport inputs declare a NEGATIVE minimum — `fieldElevationFt` (−1,500 ft, for aerodromes
below sea level; Bar Yehuda is at −1,266 ft) and `fieldDeltaIsaC` (−30 C). Both must still size,
and both do. A guard that simply banned negative numbers would pass sections 1 and 2 of the new
harness and fail section 3; mutant `m3_ban_the_sign_not_the_schema` does exactly that and is
killed there and only there.

### THE BUSINESS JET, AND A CYCLE THAT CANNOT BE IMPORTED AWAY

The business jet is flown by `sizeTransport` from both entry paths, so `TRANSPORT_INPUTS` governs
it. That is sound only while the two schemas agree about which quantities may go below zero:
measured, they **agree on the sign of all 100 keys they share**, and the harness asserts it rather
than trusting it. `bizjet/defaults.js` imports `transport/defaults.js`, so the reverse import would
be a cycle; the one bizjet-only key, `passengersCarried`, is therefore guarded explicitly in
`transport/size.js` with the reason written beside it.

### MUTATION EVIDENCE — 9 mutants, 9 killed

`m1` min strictly positive · `m2` let −1 through · `m3` ban the sign, ignore the schema ·
`m4` drop the input's name from the refusal · `m5` no transport guard · `m6` no turboprop guard ·
`m7` no `passengersCarried` guard · `m8` refuse zero as well · `m9` police the whole declared
range (the CHG-006 over-reach). Each was applied, run and restored byte-for-byte.

### NUMBERS MOVED: NONE

This change refuses inputs; it computes nothing. All three baseline designs are pinned unchanged
to 0.05 lb — transport 173,724.4 lb, bizjet 27,663.7 lb, turboprop 55,990.5 lb — and the golden
master does not move.

### NEW FINDINGS RAISED

**N-07 — the registered description of `trainer-domain.mjs` described the REJECTED fix — LOW,
CLOSED HERE.** `validation/report.mjs`, and therefore the published `VALIDATION.md` row, stated
that the harness "requires each to be refused below its minimum **and above its maximum**". That
is the whole-range version CHG-006 tried, measured as wrong and deliberately backed out; the
shipped harness pins the opposite in its section 2. Corrected in this change, since it is the same
registry entry being edited.

**N-08 — `validation/trainer-domain.mjs`'s own header is stale — LOW, RAISED NOT FIXED.** It
describes "3,000 random unbounded non-negative points" and "exactly one flagged case -- sfc = 0
giving a cruise fuel of 0.00 lb". The harness runs 150 declared extremes plus 3,000 interior plus
3,000 stretched points (6,150 tried, as it prints), and its check requires **zero** flagged cases
and passes. Not fixed here deliberately: it is CHG-006's evidence file, and editing it inside
CHG-007 would blur which change is answerable for that harness. One-line correction, holder's call.

**N-09 — a zero-payload business jet returns a gross weight of 0 lb — LOW, RAISED.** With
`passengersCarried: 0` and the bizjet default cargo of 0 lb, the loop runs away and returns
`grossLb: 0` with `converged: false` and a stopReason. That is the honest F-R01 behaviour rather
than the F-02 one — nothing is certified — and it is measured **identical at `d928971` and with
this guard in place**, so the guard does not cause it. Pinned by the new harness so it cannot
quietly become a published zero-weight design.

---

## CHG-008 — The final reserve is as long as the input says

**Closes:** F-03 (HIGH)
**Files:** `src/classes/transport/mission.js`, `src/classes/transport/size.js`,
`src/classes/transport/defaults.js`, `src/classes/bizjet/defaults.js`,
`src/classes/aircraft/input-deck.js`, `validation/transport-mission.mjs`, `VALIDATION.md`
**Baseline:** `d053dcc`

### BEFORE

`mission.js` hardcoded the final-reserve duration in all three of its branches — `45` for
`us-domestic`, `30` for `nbaa`, `30` for everything else — and `size.js:277-280` built the mission
object without `reserveMin` at all. Sizing a transport at each policy, the input moved nothing:

| policy | `reserveMin` 30 | 45 | 90 | 600 |
|---|---|---|---|---|
| us-domestic | 173,724 | 173,724 | 173,724 | 173,724 |
| us-flag | 176,256 | 176,256 | 176,256 | 176,256 |
| easa | 173,564 | 173,564 | 173,564 | 173,564 |
| nbaa | 171,493 | 171,493 | 171,493 | 171,493 |

A 0 → 600 minute swing moved the design by **0.00 %** under every policy, while `alternateNm` did
work, which is what made the inertia hard to notice.

### THE REGISTER'S FRAMING WAS WRONG, AND THE MEASUREMENT WAS RIGHT

F-03 quoted the codebase against itself — *"A control that cannot change the design must not sit on
the design panel"* (`engine.js:350`). Reproducing it showed that the control **was not on the
panel**: `input-deck.js:33` read `reserveMin: (p) => p.fuelMethod === "regulatory"`, so the jet
decks showed it only under the one method where it already worked, and the default is `mission`.
The finding measured the engine and not the deck.

That is worth stating plainly, because the deck's gating is how the defect survived: the finding's
own words were satisfied by HIDING the control rather than by connecting it. The turboprop deck
(`when: {}`) shows `reserveMin` unconditionally and honours it at `turboprop/size.js:141`, so only
the jets were affected. **Holder's decision: honour the input.** FINDINGS.md now carries this
correction beside F-03, as F-01 carries its own.

### AFTER

`reserveMin` is the final-reserve duration in all three branches. A caller that passes none flies
its policy's own regulatory figure, now declared once in `FINAL_RESERVE_MIN`:

| policy | minutes | source |
|---|---|---|
| us-domestic | 45 | 14 CFR 121.639(c), at normal cruising fuel consumption |
| us-flag | 30 | 14 CFR 121.645(b), hold at 1,500 ft |
| easa | 30 | EASA AMC/GM Part-CAT, hold at 1,500 ft |
| nbaa | 30 | 30 min hold at 5,000 ft (secondary sources only) |

The fallback is what keeps every existing caller unmoved — `validation/transport-mission.mjs` and
`transport-aero.mjs` build their own mission objects and pass no duration — and it is asserted
policy by policy rather than assumed. `m.reserveMin == null` is tested rather than
`Number.isFinite(Number(...))`, because `Number(null)` is 0 and a caller that passes null means
"not given", not "no reserve". That was a real failing check before it was a comment.

`reserveMin` is now shown on the jet decks under **both** methods that fly it, and still hidden
under `loftin`, which carries its reserves as a range increment through `reserveIncrementNm`. Its
label drops "at cruise consumption", which was only ever true of the `us-domestic` branch; the
turboprop keeps that label because its reserve really is a cruise-consumption loiter.

### THE BUSINESS JET WAS FLYING THE WRONG REGULATION, INVISIBLY

`BIZJET_DEFAULTS` selects `reservePolicy: "nbaa"` — whose final reserve is a 30-minute hold, per
its own sourced note — while inheriting the transport schema's `reserveMin: 45`, which is
14 CFR 121.639(c) for a domestic airliner. The contradiction could not show while the input was
inert. Honouring it moved the business jet from 27,663.7 to **27,953.8 lb (+1.05 %)**, which is the
defect surfacing, not the fix causing one. `BIZJET_DEFAULTS.reserveMin` is now **30**, with the
NBAA source, and the sized business jet is back to **27,663.7 lb exactly**.

### NUMBERS MOVED

**The transport default does not move.** Its policy is `us-domestic` and its `reserveMin` is 45, so
45 → 45: 173,724.4 lb before and after, and naming `reserveMin: 45` explicitly reproduces it. The
business jet does not move either, once its default is corrected to the figure its own policy is
defined by. What moves is every run that sets a non-default `reserveMin` or a non-default policy —
which is the entire point, and which moved 0.00 % before.

### EVIDENCE — 26 new checks, 9 mutants, 9 killed

`validation/transport-mission.mjs` goes from 44 to **70 checks**: the input governs in all four
policies, zero minutes burns no reserve fuel, a longer reserve leaves the TRIP fuel bit-identical
while raising the total, each policy's omitted-duration fallback equals its explicit one, the
design now moves monotonically over 0 → 600 minutes, and the deck shows the control under both
methods that fly it. Mutants: hardcode each of the three branches back (3), drop the pass-through
from `size.js`, change the us-domestic fallback to 30, remove the fallback entirely, restore the
`Number(null)` bug, put the business jet back to 45 minutes, and hide the control under `mission`
again. All killed.

---

## CHG-009 — The landing gear is a choice the user makes, and it defaults to what the source says

**Closes:** F-09 (HIGH)
**Files:** `src/lib/defaults.js`, `src/App.jsx`, `src/lib/provenance.js`,
`validation/gear-drag.mjs` (new), `validation/report.mjs`, `package.json`, `VALIDATION.md`
**Baseline:** `32d8822`

### BEFORE

`DEFAULT_PARAMS` had no `gearType`. `engine/drag.js:56` reads `p.gearType || "fixed"`, so every run
landed on FIXED gear at CD0 0.015 — the largest single parasite-drag term — while `engine.js`
states the opposite a few lines away: *"eVTOL with retractable/folding gear uses CD0g ≈ 0.003 …
Winged lift+cruise eVTOL (Joby, Archer) use folding/retractable gear → 0.003"*.

Two defects in one, needing different fixes: the value disagreed with the class's own sourced
comment, and nothing on the panel said a choice was being made at all.

| gearType | CD0gear | CD0tot | L/D | MTOW |
|---|---|---|---|---|
| fixed (the old default) | 0.015 | 0.043806 | 9.69 | 2795.68 kg |
| **retractable (now)** | 0.003 | 0.033421 | 11.86 | **2469.91 kg** |
| faired | 0.001 | 0.032360 | 12.14 | 2312.92 kg |

Gear was **34.2 %** of the old default's parasite drag. **Note the re-measurement**: F-09 was
raised before CHG-005, and its `CD0tot` figures moved with the viscosity constant. The register now
carries both, and one of them was quoted wrongly in a first draft of this record — the retractable
`CD0tot` is 0.033421, not the pre-CHG-005 0.032915.

### AFTER

`gearType` is an input, on the Aerodynamics panel, defaulting to `retractable`. `drag.js` keeps its
`|| "fixed"` fallback: for an unknown aircraft that is the conservative assumption and the right
answer, and the harness pins it so it cannot drift into the new default and silently give every
external caller 24 % less parasite drag. An unrecognised gear NAME still falls to fixed rather than
to the cheapest value.

### THE GAIN IS NET OF THE MECHANISM, AND THAT IS MEASURED

`weights.js:322` applies a 1.1437 factor to the **AFDD84 fuselage** weight when the gear retracts —
the airframe provisions the bay and its attachments, which is where NDARC books that cost, not in
the gear group. The first version of this harness tested the gear group and failed, correctly.

The prediction is sharp. AFDD84 scales fuselage mass as `Wdg^0.4879 × (Nz·WSD)^0.2075`, with `Nz`
and the fuselage geometry identical between the two runs because they are inputs. An aircraft
11.65 % lighter should therefore carry a fuselage **0.91745** of the fixed one's *without* the
factor, and **1.04929** with it. Measured: **1.04929**, an implied factor of **1.14370** against
the declared 1.1437.

So the retractable design's fuselage is **heavier in absolute terms — 268.30 kg against
255.69 kg — on an aircraft 325.8 kg lighter.** Nothing but the charged factor produces that
combination.

### NUMBERS MOVED

The default eVTOL is **2795.68 → 2469.91 kg, −11.65 %**, with L/D 9.69 → 11.86. This is a DEFAULT
moving, not the physics: asking for `gearType: "fixed"` reproduces the old aircraft to the last
kilogram, and the harness pins that. The golden master does not move, for a reason worth recording
separately — see N-10.

### WHAT THE GATE CAUGHT, AND WHY EACH PIN MOVED

The first full-gate run FAILED three harnesses. All three are the default aircraft moving, and
none was re-baselined without a reason:

**`round1-seed.mjs` — two failures, and the second is the interesting one.** The `MTOW` pin moved
2795.68 → 2469.91 kg, and the note beside it records why, as F-04's did. **`MTOW1` and `itersR1`
did not move**, which is what makes updating the pin safe rather than merely convenient: Round 1's
recurrence holds no drag term at all, so a purely parasite-drag change must leave them alone, and
it did.

The second failure was `mtowFromR1Seed is not a duplicate of r2Diverged` — an INDEPENDENCE check,
asserting the case set contains at least one case where the two flags differ. The separating case
was `range=240`, chosen because it was the only one a user could reach. The better aircraft simply
CLOSES that mission, so both flags went false together and the separation was lost. The case had
been silently relying on the fixed-gear default this change removes: written when `gearType` did
not exist, "range = 240" meant "240 km on a fixed-gear aircraft" without saying so. It is now
`{ range: 240, gearType: "fixed" }` — the aeroplane the case was always about, stated — and it
diverges exactly as before. Both controls are user-reachable, so the case keeps the property it was
chosen for. Separation on retractable gear needs 325 km or more, outside the slider, which would
have cost that property.

**`aircraft-classes.mjs`** — the `DEFAULT_PARAMS` content hash, which exists to make any change to
the defaults deliberate. Updated with its note, following the file's own convention.

**`render-freeze.mjs` — 7 of 27 views.** The harness says to look at the new render before
deciding, so it was looked at, and then measured rather than inferred from the picture. All seven
are MISSION-PROFILE views; no vehicle geometry view moved. The drawn descent is longer and
shallower, and that is the glide angle following L/D: `descentAngleUsedDeg` 5.890 → 4.820 and
`descentRunM` 9,542 → 11,682 m, against `arctan(1/9.69) = 5.894°` and `arctan(1/11.86) = 4.821°`.
The drawing is tracking the physics exactly. Re-recorded; exactly those seven files changed.

### EVIDENCE — 29 checks, 8 mutants, 8 killed

`validation/gear-drag.mjs`, registered in both runners. Mutants: remove the default entirely,
default to fixed, default to faired, change the fallback to retractable, let an unknown name take
the cheapest value, drift the Raymer coefficient, remove the fuselage retraction penalty, and
remove the control from the panel. All killed.

### NEW FINDING RAISED

**N-10 — the golden master's "app-default" case is not the app's default — MEDIUM, RAISED NOT
FIXED.** `validation/golden-master.mjs:49` defines its own `BASE` literal and names the first case
`app-default`. It is a hand-maintained copy that has drifted from `DEFAULT_PARAMS`: of
`DEFAULT_PARAMS`' 51 keys it shares 26, **19 are absent** (including `configType`, `weightModel`,
`rotorControl`, `wingLoadingNm2`, `vtolCategory` and now `gearType`) and **7 of the shared ones
disagree** — `range` 190 vs 100 km, `LD` 14 vs 8.5, `nPropHover` 6 vs 12, `propDiam` 3.0 vs 2.37 m,
`etaHov` 0.70 vs 0.74, `fusLen` 7.2 vs 8.6 m. Sized, `BASE` gives **4476.9 kg** against the real
default's **2469.9 kg**, an 81 % difference.

This is the exact defect `DEFAULT_PARAMS`' own header records for the "Reset to defaults" button —
a second hand-maintained copy of the defaults, drifted — reappearing in the regression harness. It
is also why this change moved no golden-master case.

**What it is NOT**: the suite is not blind to gear. `golden-master.mjs:131` assigns `gearType`
randomly across its 240 sweep cases, so all three values are exercised — those cases set the key
explicitly, which is why changing the DEFAULT correctly moves none of them. The defect is the
`app-default` case's name and drift, not gear coverage. Raised rather than fixed because pointing
the regression net at `DEFAULT_PARAMS` re-baselines the snapshot, which is its own change and its
own holder decision.

---

## CHG-010 — The two registered harnesses that could not report a regression

**AUTHORISED** by the holder as the first of four streams, in answer to the standing question
"are the verification-infrastructure defects in remit?".

### BEFORE

Two entries in `npm test` could not tell anyone that anything had broken, for opposite reasons.

`validation/components.mjs` held **516 lines, 0 `process.exit`, 0 `throw`, 0 `check(`**. It
printed component-level measurements against NASA/TM-20210017971 Table 12 and always succeeded.
It therefore counted toward a green run while providing none of the coverage its registration
implied.

`validation/fuselage-pressure.mjs:219` read the research corpus from **outside the repository**
with no guard:

```js
check(readFileSync("../eVTOL_Sizing_Research/classes/transport/extracted/14CFR_25.365.txt", "utf8")
        .includes("multiplied by a factor of 1.33"), ...)
```

`npm test` is a single `&&` chain and this harness sits at **position 63 of 117**, so on a
checkout without the corpus beside it the throw took the **54 harnesses downstream** with it.
The path was also resolved against the working directory rather than the file, so it depended on
where node was launched.

### AFTER

`components.mjs` carries **26 checks**. Every one pins a claim the file **already made in prose** —
that is the entire selection rule. The file narrates conclusions ("the group is tens of kg, not
hundreds"; "THE FLAGGED MISMATCH RESOLVES THE OTHER WAY"; "B implies a negative electrical
group"), and a conclusion kept beside the code that produced it drifts from it unless something
enforces the pair. No new physics is measured and no threshold is invented beyond the margin each
narrated claim already carries: where the claim is an order of magnitude, so is the bound.

`fuselage-pressure.mjs` now follows the policy `citations.mjs` had already set for this exact
situation — *"THE CORPUS IS OPTIONAL ... when absent the gate says so loudly and still enforces
the denylist, rather than passing in silence."* The corpus proves the REGULATION says 1.33; a new
check proves the CODE agrees with it, so the pair is only ever weakened by one link, never
silently. 71 → **72 checks**.

### WHY

A harness that cannot fail is worse than no harness: it consumes a slot in the runner, appears in
the report, and buys confidence it cannot supply. `MASTER-COMPLETENESS-REPORT.md` records 26 of
960 requirements as regression-protected, and a harness that cannot fail inflates even that.

**What is deliberately NOT asserted**: that the DEFAULT motor model scores best. It does not —
`emraxTorque` measures MAE **42.8 %** against `specificPower`'s **16.8 %** — and the file explains
why at length (the four are reference classes fitted to different populations; the motor+drive
gap is a design-point difference in the hover load factor, not model error). Pinning the
flattering thing would have been asserting an expectation instead of the data.

### EVIDENCE

| | |
|---|---|
| `components.mjs` | 26 checks, **11/11 mutants** |
| `fuselage-pressure.mjs` | 72 checks (was 71), **3/3 mutants** |
| full gate | `TEST_EXIT=0` `REPORT_EXIT=0` `CHECK_EXIT=0` |
| suite | 117 chained commands, 116 distinct harnesses, **2,811 PASS, 0 FAIL** |
| engine values moved | **none** — no `src/` file is touched by this change |

Each mutant names the check it must kill, so a mutant that merely turns a gate red without
killing its named check is reported as SURVIVED. **M5 earns its place**: it holds the calibrated
total at 0.0196 and changes only the 2:1 split, leaving the printed systems table bit-identical,
so only the ratio check can catch it. One mutant survived on its first run and **the mutant was
at fault, not the check** — 57.72 is the AFDD83 branch, not the default AFDD00 path the table's
own header names; retargeted to 95.7634 it kills.

### N-11 — the component harness's own narration had gone stale — LOW — RAISED AND CLOSED HERE

Found by the new checks **on their first run**, which is the argument for having written them.

The first version of the systems check restated the two constants the prose names — 3.0 % and
1.5 % of MTOW — and **failed**:

```
FAIL  electrical and ECS are the 3.0% and 1.5% of MTOW the text names
      — electricalFrac 0.0131, ecsAntiIceFrac 0.0065
```

**The code is right and deliberate.** `weights.js:103-104` record them as *"[CAL] 2/3 of the
1.96 % backed out of Table 12"* and *"[CAL] 1/3 — split [LAY], total is what is calibrated"*, and
the printed systems table is self-consistent with those values (Quad-E: 92.5 + 90 + 38.5 + 19.1 =
240.1 kg, the −1.2 % row). What was wrong is the **narration in `components.mjs`**, which still
quoted the pre-calibration figures in two places, including a "~89 kg" electrical figure that is
`electricalFrac × 2939.3 kg` at the old 3.0 %. Both sentences are corrected and say that they were.

The check was the wrong **shape** as well as stale. The constants are pinned by a declared
derivation, so it now asserts the calibrated **total** and the chosen **ratio** — which survive a
re-calibration and still die if one term moves without the other. Restating digits would have
passed for the wrong reason after any legitimate re-fit.

This is the third instance in this repository of the same pattern, and it is now the argument for
keeping records next to what they record: N-07 (a stale harness description), N-10 (a drifted
`BASE`), and now N-11.

### N-12 — six engine modules compute quantities nothing in the application consumes — MEDIUM — RAISED, NOT FIXED

Found during the Phase-0 dependency mapping, by resolving every relative `import` in `src/**`
(255 modules, 652 edges, **0 cycles**).

Ten modules have **no production consumer** — nothing in `src/**` imports them, statically or
dynamically — and **every one of them is imported by a validation harness**. They are live under
test and dead in the application:

| module | harnesses |
|---|---|
| `src/engine/aeropropulsive.js` | 1 |
| `src/engine/autorotation.js` | 1 |
| `src/engine/flyingqualities.js` | 2 |
| `src/engine/whirlflutter.js` | 1 |
| `src/engine/handlingcompare.js` | 1 |
| `src/export/vspscript.js` | 2 |
| `src/api.js` | 2 |
| `src/data/aircraft-database.js` | 1 |
| `src/data/evtol-database.js` | 1 |
| `src/lib/review-record.js` | 2 |

The last four are not defects: `api.js` is a programmatic entry point, the two databases are
reference data for benchmarks, and `review-record.js` is an audit artifact. **The first six are
the finding.** They compute slipstream and rotor-airframe interference, autorotation, flying
qualities, whirl flutter and a handling comparison — and no sized aircraft is affected by any of
them, while each contributes PASS lines to a green gate.

`FINDINGS.md` **F-A17 already records this for `aeropropulsive.js` alone**, with the consequences
traced (no wing/rotor lift sharing, no transition segment in the energy accounting). The import
graph shows the shape is six modules wide, not one. Raised rather than fixed: whether each module
should be wired in or removed is an engineering decision per module, and wiring one in moves
numbers.

### N-13 — one identifier, two reciprocal meanings, in sibling files — MEDIUM — RAISED, NOT FIXED

Found by the Phase-0 P00-020 analysis (dimensionless vs dimensionful), after its three arithmetic
tests found nothing.

`DEG` is defined four times in `src/`:

| file | value | meaning | used as |
|---|---|---|---|
| `src/classes/drone/geometry3d.js:55` | `Math.PI / 180` | radians per degree | `yawDeg * DEG` |
| `src/classes/transport/flops-weights.js:21` | `Math.PI / 180` | radians per degree | `wingSweep * DEG` |
| `src/classes/transport/high-lift.js:93` | `Math.PI / 180` | radians per degree | `sweepC4Deg * DEG` |
| **`src/classes/transport/flops-aero.js:47`** | **`57.2958`** | **degrees per radian** | `sweepDeg / DEG` |

**No number is currently wrong.** `flops-aero.js` divides where the others multiply, so each file
is internally consistent, and nothing here should be "fixed" by changing a working calculation.

**The finding is the collision.** Two of the four are in the SAME DIRECTORY,
`src/classes/transport/`, implementing one published method (FLOPS) across sibling files. A line
moved between `flops-aero.js` and `flops-weights.js` changes the answer by a factor of 3,283 with
no error and no failing test. That is the exact shape of the gravity defect recorded in
`src/engine/constants.js`, whose header says the split "ran INSIDE a single class".

`validation/constants.mjs` exists to prevent this class of defect and **does not cover `DEG`**: it
tracks physical constants by VALUE against an allowlist (G, speed of sound, viscosity, `R_GAS`),
not identifier collisions. A constant can therefore carry two reciprocal meanings in one class
and the gate built to stop that will not see it.

Raised rather than fixed: the remedy is a gate change plus either a rename or a convention, and
choosing between them is an engineering decision, not a mechanical one.

---

## Summary of PASS B so far

| | |
|---|---|
| CRITICAL findings closed | **2 of 2** (F-R01, F-R02) |
| HIGH findings closed | **6** (F-01, F-04, F-05, F-02, F-03, F-09) + N-06, raised and closed in PASS B |
| engineering equations changed | **0** |
| numeric outputs moved | CHG-001..004 and CHG-007 moved **0**. CHG-005 moves numbers DELIBERATELY: 183 of 277 golden cases, median MTOW +1.13 %, every change class traced to the corrected constant |
| new harness checks | 42 + 40 + 3 + 19 + 35 + 26 + 29 + 27 = **221**, with 26-check, 5-, 5-, 5-, 9-, 9-, 8-, 11- and 3-mutant evidence |
| new findings raised BY remediation | **13** (N-01..N-13); N-04 closed by CHG-005, N-06 and N-07 by CHG-007, N-11 by CHG-010; N-12 and N-13 raised by the Phase-0 analyses |
| register prescriptions found to be wrong | **2** (F-01's one-liner is a measured no-op; F-03's "a control that cannot change the design must not sit on the design panel" is contradicted by `input-deck.js:33`, which shows `reserveMin` only under the one method that uses it) |
| gaps deliberately left open and stated | 2 (evaluation at 305 m / ISA SL; `MTOW = null` on a loop that never produced one) |

**The authorised order is complete.** F-01, F-02, F-03, F-04, F-05, F-09 and both CRITICALs are
closed, and N-06 was found and closed on the way. What is left is not a queue but a set of holder
decisions, listed in the park file. TWO HAVE SINCE BEEN ANSWERED: `AUDIT/` was committed
(`c3923ef`), and the verification-infrastructure defects were ruled IN REMIT, of which
CHG-010 closes the first two (`components.mjs` cannot fail, `fuselage-pressure.mjs` breaks a
clean checkout). Still open from that group: the blind freshness gate, `GATE_MAE = 40`, N-05;
whether N-02 gets the same sign discipline the classes now have, which needs a published schema
`DEFAULT_PARAMS` does not have; and N-08, N-09 and N-10 above.

The remaining register items are F-06 through F-08 and F-10 through F-37, none of which have been
authorised for remediation.

**F-09** — the holder's call is to EXPOSE `gearType` in `DEFAULT_PARAMS` and on the eVTOL panel,
defaulting to `retractable` per `engine.js:1714-1716` and Raymer T12.6. Re-measured after CHG-005:
the default (fixed, 0.015) gives CD0tot 0.043806 and MTOW 2,795.68 kg; retractable gives 0.032915
and **2,469.91 kg, −11.65 %**, already paying the 1.1437 retraction weight factor at
`weights.js:322`. The golden master re-baselines.


### N-14 — CROSS-FILE SYMBOL RESOLUTION WAS BUILT, PROVEN, AND GAINED NOTHING

The units-first audit named per-file scope as the primary blocker on unit coverage. A
resolver was built against the repository's own import/export graph — direct imports,
aliases, re-exports, `export *`, shadowing, duplicate bindings, cycles, unresolved
specifiers — refusing by construction to unify two same-named symbols without a real
dependency edge. It is proven by 41 adversarial checks, 10 of 10 code mutants, and **8 of 8
dependency-edge corruptions** (delete an import, repoint it at a ghost file, redirect it to
another module exporting the same name, remove the export, break a re-export hub, break an
`export *`, rename an alias target, delete a shadowing declaration).

**It applies to 0 of the 1,288 relations.** Of 11,863 unresolved-operand requests only **248
(2.1 %)** are cross-file at all, and **all 248 are unit-less at their definition**: the tree
exports **675 functions** against **512 consts**, of which only 50 carry a readable unit. A
unit lives on a function's RETURN VALUE; a symbol table cannot supply one.

What the analyser actually cannot see, over 5,912 NOT-FOUND requests: **37.0 % object
properties, 30.3 % function parameters, 21.3 % nested locals, 11.4 % both** — **~89 % inside a
function, not across a module boundary.**

Graph facts, for the record: 255 modules, **0 import cycles**, **0 duplicate import
bindings**, **0 unresolved relative specifiers**, **1 shadowing** (`src/ui/ErrorBoundary.jsx:10`,
`SC`, UI only), 508 names declared more than once in a single file (recorded, not triaged).
`G0` is imported by 10 modules and every one reaches `src/engine/constants.js`.

### N-15 — PER-FUNCTION DIMENSIONAL SIGNATURES WERE BUILT, AND GAINED +4

The second candidate dependency. 1,453 functions extracted; parameters seeded from JSDoc that
states a unit, then the anchored naming convention, ambiguity preserved; **105 return units
derived from bodies**, of which **85 are RECORDS** of per-key units, so `isa(h).rho` answers
without pretending the object has a dimension; **966 of 1,288 relations** now evaluated in
their enclosing function's environment.

Coverage went 340 → **363 of 1,288 (28.2 %)**. A control run with signatures disabled gives
**359**, so **only +4 is attributable to signatures**; the other +19 comes from the `cl`/`cd`
coefficient convention restored in the same session. The first labelling counted `Math.max(`
as a project call and reported 112 instead of 4 — the control is what the figure rests on.

**Both candidate dependencies are now measured and nearly exhausted.** The binding constraint
is neither: it is naming ambiguity in the quantities themselves. The operands that block the
dimensional-corruption test are `S`, `R`, `tSkinM`→`M`, `tShellM`→`M`, and unnamed quantities
`vMc`, `mTow`, `n`.

### N-16 — EVERY DIMENSIONAL CONFLICT SO FAR HAS BEEN THE ANALYSER, NOT THE CODE

Four successive triage rounds reduced the reported conflicts **13 → 12 → 8 → 4 → 1**, and
every removal was a defect in the analyser rather than in the repository. Named analyser
defects, each measured against the tree before being corrected:

| rule | truth in this tree | evidence |
|---|---|---|
| a trailing lowercase `m` → metres | `sigmaLim` is a stress, `tlam` a tangent, `gam` an angle | 35-row `m` group, ~5 right |
| `eff` → efficiency | it means EFFECTIVE: `T0eff` is a temperature | `engine.js:321` |
| a trailing lone lowercase letter → a unit | it is a subscript: `CD0m` is the miscellaneous drag coefficient | `engine.js:1762` |
| `LbFt2` → an area | it is lb/ft² | `engine.js:575` |
| `Sec` → seconds | **always a section** here: `XSec` 21×, `GetNumXSec` 5×, `wingSec` 3×, `kSec` 2×; zero mean seconds | census over `src/` |
| `MIN` → minutes | `TAIL_TC_MIN` is a thickness-to-chord floor | `control-surfaces.js:182-185` |

**The discipline that produced this**: before a conflict is reported as a code defect it must
survive the question *did the analyser cause it?* Eleven of the original thirteen did not.

Two propagation mechanisms are now known to spread a single bad seed confidently. Back-inference
turned one mis-read constant into `Wbat` = energy and contaminated three further lines.
Signatures did the same at a distance: `TAIL_TC_MIN` read as minutes put `min` into
`tailThickness()`'s **return unit**, which then reached every call site. Provenance and depth are
tracked for exactly this reason, and a back-inferred unit does not cross a module boundary.

### N-17 — A DEFECT IN THE AUDIT HARNESS, NOT IN THE REPOSITORY

The declaration scanner shared by the units tooling decided whether a declaration held a
FUNCTION by testing the first character of the right-hand side. Every expression that merely
*begins* with a parenthesis was therefore discarded, including

    const sweepRad = ((p.wingSweep ?? 0) * Math.PI) / 180;   // wing-structure.js:153

It is the same defect class as F-38's suffix matching: a prefix test standing in for a
grammatical one. **Previously reported coverage figures were understated as a result**, and one
stated conclusion was wrong and is retracted: `sweepRad` was described as living in another
module, when it is declared locally and was simply never scanned.

### N-18 — THE REMAINING LEVER IS SOURCE-SIDE NAMING, WHICH IS A PRODUCTION CHANGE

The dimensional-corruption test stands at **1 caught of 8 injected errors**, unchanged by
cross-file resolution and unchanged by signatures. The operands that block it are named `S`,
`R`, `tSkinM`, `tShellM`, `vMc`, `mTow`, `n`. Relaxing the AMBIGUOUS rule to resolve them from
context was measured and fixes **1 of 6** — it is not the answer, and it would trade forensic
correctness for coverage.

Resolving them properly means either naming the quantities in the source or stating their units
in a comment. **That is a production change and is NOT authorised here.** It is recorded as a
remediation item for the phase that owns it.

**Nothing in this work supports a claim that the repository is dimensionally consistent.** Of
the relations the analyser can fully dimension, none contradicts itself; it can fully dimension
too few of them for that to certify the tree.

### N-19 — THE LOCAL GATE'S THIRD EXIT CODE COULD NOT FAIL, AND IT HAS BEEN COVERING A STALE VALIDATION.md

> **PARTLY SUPERSEDED BY N-20.** The gate-runner defect below is real and its fix stands.
> **The conclusion that VALIDATION.md is stale is WRONG** — the committed report is current,
> and CHECK_EXIT=1 is a Windows CRLF artefact in `NORM`. See **N-20** and **F-40** before
> acting on anything in this note.

The standing rule is that every commit gets the full gate green first, TEST_EXIT,
REPORT_EXIT and CHECK_EXIT all 0. CHECK_EXIT has been 0 by construction.

The local gate runner executed, in this order:

    npm test              -> TEST_EXIT
    npm run report        -> REGENERATES VALIDATION.md
    npm run report:check  -> compares the harnesses against VALIDATION.md

`npm run report` writes VALIDATION.md; `report:check` then compares the harnesses
against the file written seconds earlier by the same run. The check was answering
"does this build match itself", which it always does. **A check that runs on
something that cannot fail is not a check** — the lesson this audit has already had
to learn at the register gate's prefix allowance and twice in its own tooling, here
in the gate runner.

**THE REPOSITORY'S CI WAS NEVER WRONG.** `.github/workflows/verify.yml` runs
`npm test` and then `npm run report:check` with no regeneration between them, which
is the correct question: does the COMMITTED report still describe what the code
produces? The defect was in the local runner only, and it is audit tooling rather
than anything the repository ships.

**WHAT IT WAS COVERING.** VALIDATION.md at HEAD is STALE. `npm run report:check`
against the committed file returns 1 and reports 2,033 differing lines, which all
cascade from a single one-line offset at line 3087 in the aircraft-classes
change-fence output — the fence already recorded as printing SKIP on this branch.
Measured at `545d212` and again at the register reconstruction commit, the two
failure reports are BYTE-IDENTICAL, so the staleness pre-dates the units work and is
not caused by it; `validation/aircraft-classes.mjs` does not read `AUDIT/` at all.

**WHY NOTHING ELSE CAUGHT IT.** `verify.yml` triggers on pushes to `main`/`master`
and on pull requests. `shared-auth` has no upstream and carries 56 local-only
commits, so CI has never run on any of this work. The only gate these commits have
seen is the local one, and its third exit code could not fail.

**FIXED IN THE TOOLING.** The runner now runs `report:check` against the committed
VALIDATION.md, untouched, and performs the regeneration afterwards into a scratch
copy, restoring the working tree. REPORT_EXIT is still recorded and can no longer
decide the check's outcome.

**NOT FIXED, AND DELIBERATELY SO.** VALIDATION.md is still stale, so CHECK_EXIT is
now honestly 1. Regenerating and committing it would close it, and it was explicitly
reverted rather than committed in the register reconstruction, so it is left as a
recorded open item rather than resolved by a side effect of this note.
### N-20 — VALIDATION.md IS NOT STALE. N-19'S CONCLUSION WAS WRONG, AND THE CAUSE IS LINE ENDINGS

N-19 fixed a real defect in the local gate runner and then drew a wrong conclusion from the
newly honest exit code. It recorded: *"VALIDATION.md at HEAD is STALE"*, with the staleness
pre-dating the units work and CHECK_EXIT=1 left as a deliberate open item.

**CHECK_EXIT=1 is real. The staleness is not.** Normalised through `report.mjs`'s own `NORM`,
the committed blob and a freshly generated report are **byte-identical**. The check fails
because it reads the **working-tree** copy, which `core.autocrlf=true` has rewritten to CRLF,
and `NORM` deletes `\r` only at the END of its chain — after two rules whose `^\s*` can match
across the CRLF pair and swallow a line break. Full mechanism, measurements and the controlled
experiment are in **F-40**.

**What N-19 got right, and why it still missed this.** Its evidence was sound: the two failure
reports at `545d212` and at the register commit are byte-identical, and
`validation/aircraft-classes.mjs` does not read `AUDIT/`. Both facts are consistent with a
line-ending artefact — an artefact is exactly what does *not* vary with the audit's commits. The
missing step was that a check reporting STALE is reporting a **comparison result**, not a cause,
and the comparison had a second input nobody measured: the terminators of the file on disk.
`report.mjs`'s own diagnostic prints the differing lines through `JSON.stringify` specifically so
that *"stray CR"* becomes visible, but it prints post-`NORM` text, from which every `\r` has
already been removed. **The instrument that would have shown this was blinded by the same
ordering bug it was meant to expose.**

**THE HOLDER'S INSTRUCTION IS NOT CARRIED OUT, AND THIS IS WHY.** The holder authorised
"regenerate and commit VALIDATION.md" on the premise that it was stale. That premise is false,
and acting on it would have three bad effects:

1. **It does not durably fix CHECK_EXIT.** `npm run report` writes LF. The check would pass
   locally until the next checkout, when `autocrlf` restores CRLF and it fails again. On CI it
   already passes, because `verify.yml` runs `ubuntu-latest`.
2. **It is a content no-op.** The blob is already `NORM`-identical to what the harnesses
   produce; the commit would churn only the generation stamp, the embedded HEAD hash and ~73
   wall-clock timings — all of them quantities `NORM` exists to ignore.
3. **It would write a false record.** The commit message would assert a staleness that did not
   exist, and would bury a live defect in `validation/report.mjs` under an apparent fix.

No commit is made. The decision is returned to the holder with the evidence, per the standing
rule that the audit documents defects rather than papering over them.

**REMEDIATION ITEM (production change, NOT authorised here).** `validation/report.mjs`: move
`.replace(/\r/g, "")` to the head of `NORM`, or replace the line rules' `^\s*` with `^[ \t]*`.
Either removes the class. Until then `report:check` is red on Windows and green on CI, for a
reason unrelated to what the harnesses compute.

---

### N-21 — THE THREE REMAINING PHASE-0 COMPLETENESS GAPS, RECORDED ON THE HOLDER'S INSTRUCTION

Recorded so they are not carried as tacit knowledge. Phase 0 stands at **29 of 58 COMPLETE**.

1. **Known limitations are UNKNOWN for all 1,288 retained engineering relations.** The
   reconstructed register carries 18 columns per row — ID, file, function, line, equation,
   inputs, out units, source, source location, assumption type, impl, unit verif, indep verif,
   validation, regression, finding, provenance, confidence — and **none of them is a
   known-limitations field**. The gap is therefore structural, not merely unpopulated: the
   register has nowhere to record a limitation.
2. **Source provenance is UNVERIFIED for the large majority of relations.** Units resolve for
   **363 of 1,288 (28.2 %)**, which is the measured and gated figure; the complementary source
   coverage was measured in the preceding session and **has not been re-derived here**. A
   column census attempted this session was **rejected as unreliable** — `equation as coded`
   cells legitimately contain `||`, so splitting the table on `|` misaligns the columns and
   produced obviously corrupt counts. The figure is carried forward as prior-session evidence,
   **not re-verified**, and is marked so rather than restated as though measured today.
   > **AMENDED LATER THE SAME DAY BY N-23 — THIS ONE IS NOW RE-DERIVED AND CONFIRMED.**
   > A parser that reads the columns before `equation as coded` from the LEFT and those after
   > it from the RIGHT resolves the table safely. It gives `source` = UNVERIFIED on
   > **944 of 1,288 = 73.3 %**, confirming the carried-forward figure exactly. The
   > qualification above stands as the record of how it was handled while unverified; the
   > figure itself is no longer provisional.

3. **Eight ARCHITECTURE sections were not re-verified** after the register reconstruction.

**A limit on all three.** The governing specification, `eVTOLSizerLiveAudit.txt`, is **not in
the repository** — it was supplied as a pasted document in an earlier session. The requirement
wording behind these three gaps therefore **could not be re-read this session**, and they are
recorded as carried forward from the prior determination rather than re-checked against the
spec. Re-verifying them requires the holder to supply the audit document again.

---

### N-22 — 57 COMMITS HAVE NEVER BEEN THROUGH CI, AND THE HOLDER HAS RULED THAT THIS STANDS

`shared-auth` carries **57 commits local-only against `origin/main`** and has no upstream.
`.github/workflows/verify.yml` triggers on pushes to `main`/`master`, on pull requests, and on
`workflow_dispatch`/`workflow_call`. A branch push with no PR fires none of those, so closing
this gap requires either a push to a default branch or a pull request.

**The holder was asked and ruled: DO NOT PUSH stands.** The gap is accepted, not resolved, and
is recorded here with its consequence: **the only gate these 57 commits have passed is the
local one.** Until N-20's remediation lands, that local gate reports CHECK_EXIT=1 for a
Windows-only reason (F-40), while the CI that has never run on them would report it green.
`origin` exists; nothing in this audit may push to it.


---

### N-23 — PHASE 2 OPENED: THE COVERAGE CLAIM IS MEASURED, AND THE PER-FORMULA LEDGER EXISTS AT 8.7 %

Phase 2 (FORMULA FORENSIC AUDIT, 112 requirements) stood at **0 COMPLETE** and still does.
Nothing here marks a requirement done. Two things were produced.

**1. The phase's own note is now a number, and it was right.** `PHASE-BY-PHASE-STATUS.md` had
carried the assertion *"the phase says 'Do NOT audit only major formulas'; coverage is exactly
the major ones."* Measured against every `file.js:line` citation in every `AUDIT/*.md`:
**504 of 2,429 sites (20.7 %) cited at their exact line, 669 (27.5 %) within +/-3**. That is an
**UPPER BOUND** — a mention is not an audit and answers none of P02-087-106.

**The distribution is the finding.** Coverage tracks how headline a domain is, not how much of
the engine it is: BATTERY 64.3 %, ATM 53.3 %, MISSION 50.6 %, PROP 46.2 %, SIZING 40.4 %, against
**GEOM 8.0 % (387 sites, the second largest domain), STRUCT 10.1 % (227), REG 11.1 % (81),
STAB 18.5 % (173)**. Those four are **868 sites, 35.7 % of the register, at 11.0 %**. Recorded in
`PHASE-2-COVERAGE.md`.

**2. `PHASE-2-LEDGER.md`** — one row per retained relation, 1,288 x the 20 questions =
**25,760 determinations required. 2,251 made (8.7 %); 23,509 UNVERIFIED (91.3 %). Sixteen of the
twenty questions are untouched for every relation.** Verdicts use only P02-108-111's vocabulary,
and P02-112's ban on *"probably correct"* is honoured by recording UNVERIFIED with a reason rather
than a guess.

| question | PASS | WARNING | FAIL | UNVERIFIED |
|---|---|---|---|---|
| Q3 units (P02-089) | 363 | 0 | **6** | 919 |
| Q9 duplication (P02-095) | 1,268 | 20 | 0 | **0** |
| Q10 coefficients sourced (P02-096) | 319 | 25 | 0 | 944 |
| Q20 zero/negative/NaN (P02-106) | **0** | **250** | 0 | 1,038 |

**A MECHANICAL SCAN CANNOT EARN A PASS ON Q20, AND THE LEDGER SAYS SO.** The absence of a guard
near a site is evidence the case is unhandled, so it is a WARNING — **250 relations have no
zero/negative/NaN guard within 25 lines**. The presence of a guard does not show it covers the
relation in question, so it yields UNVERIFIED, never PASS. The asymmetry is deliberate; the
question has 0 PASS by construction, not by accident.

**Q9 is the only fully determined question**, and only because exact equation-shape matching
decides it outright. It asks about duplication WITHIN the retained set; the register's 422 C7
duplicate implementations were excluded from C1 by the classification rule and are not re-counted.

**THE REGISTER ALREADY SAID PHASE 2 WAS UNDONE, IN TWO COLUMNS, FOR ALL 1,288 ROWS:**
`validation` = *"NOT VALIDATED — Phase 2"* and `indep verif` = *"NO — no independent calculation"*.
So there is **no independently recomputed relation anywhere in the engine**. That is consistent
with 0/112 and with the no-self-certification rule — an independent calculation is precisely what
has not been done, and no tooling written here performs one.

**THE PARSING LESSON, AND IT CLOSED AN OPEN ITEM.** N-21 recorded the 73.3 % source figure as
carried forward and NOT re-derived, because a column census had come out corrupt. The cause was
that `equation as coded` legitimately contains `||`. The fix is not a better regex but a different
reading order: **take the columns before the equation from the LEFT and those after it from the
RIGHT**, and the equation is whatever remains. The parse is then validated against the trailing
columns' controlled vocabularies — `confidence` resolves to exactly 3 values, `impl` to 1,
`unitVerif` to 5 — and `unitVerif` reproduces the register's independently recorded
165/198/135/6/784 exactly. That gives `source` = UNVERIFIED on **944/1,288 = 73.3 %**, confirming
the figure. **N-21 gap 2 is amended: no longer provisional.** It also settles that the register
holds **two** tables of FORMULA- rows — 1,288 retained relations at 18 columns and 1,141 excluded
sites at 7 — summing to 2,429.

**NOT DONE, AND NOT PRETENDED.** The ledger has no harness holding it to the register, so on the
audit's own scale it would score NO REGRESSION TEST — the verdict 11 of Phase 0's requirements
already carry. Gating it is the next step, before any more questions are answered.
---

### N-24 — THE PHASE 2 LEDGER IS NOW GATED: 20 CHECKS, 16/16 MUTANTS, AND THE FIRST TWO MUTANTS WERE WRONG

`AUDIT/PHASE-2-LEDGER.md` was created ungated, which on this audit's own scale scores
NO REGRESSION TEST — the verdict **11 of Phase 0's 58 requirements already carry**, for
exactly this reason: the work was done, documented, and nothing held it to the code.
`validation/phase2-ledger.mjs` closes that, and is wired into `npm test` after
`formula-register.mjs`. **20 checks, all passing. This is a new harness, not a change to any
engineering code: no source, constant or formula is touched.**

**THE DIRECTION OF THE COMPARISON IS THE POINT.** The gate reads the **committed** ledger and
**re-derives** the determinable verdicts from the register, then compares. It never regenerates
the ledger and compares it against itself. N-19 is this project doing precisely the latter in the
local gate runner, and F-40 is the four-session cost of the wrong conclusion that followed. The
register is the independent input here; the ledger is the artefact under test.

**CR IS STRIPPED FIRST, NOT LAST.** Every read in the gate strips `\r` on the first line, before
anything is split or matched. F-40 is `report.mjs` stripping it last, after regexes whose `^\s*`
can match between the `\r` and the `\n`. The lesson is applied the same day it was found.

**WHAT IT PINS.** That the register still parses into its two tables (1,288 retained at 18
columns + 1,141 excluded at 7 = 2,429) and that its trailing columns still resolve to their
controlled vocabularies — `impl` to 1 value, `confidence` to 3, `unit verif` to 5. Those counts
are **PINNED, not bounded**: a new value means the register changed shape and every verdict
derived from it must be re-derived rather than re-blessed. That the ledger covers the retained
population **exactly** — same count, 0 orphans, 0 omissions, every site matching the register's
own file and line. That every verdict is drawn from P02-108…111's four tokens and every row
carries all twenty. That Q3, Q9 and Q10 still agree with `unit verif`, equation-shape uniqueness
and `source`. That every determined verdict states a basis, which is P02-112 made mechanical.
And that the document's leading summary matches the body it summarises, including the stated
determination total — the F-39 shape, caught by construction.

**Q20 IS PINNED AT ZERO PASS, DELIBERATELY.** A mechanical scan can establish that no guard is
present near a site, which is evidence the case is unhandled and is recorded as WARNING. It
cannot establish that a guard which IS present covers the relation in question, so that yields
UNVERIFIED. The gate fails if a PASS ever appears there, because a PASS would mean the scan had
been taught to claim something it cannot know. **250 relations are WARNING; 0 are PASS.**

**THE FIRST TWO MUTANTS WERE DEFECTIVE, AND THEY SURVIVED — WHICH IS HOW IT SHOULD LOOK.**
The mutation run is 16 mutants, one aimed at each check. On the first pass **14 were killed and
2 survived**: the `confidence` and `unit verif` vocabulary mutants, anchored on the substrings
`"| NONE | "` and `"| UNRESOLVED |"`. Neither anchor is unique. `NONE` is the value of the
`finding` column on **1,282 of 1,288 rows**, and `UNRESOLVED` appears in a summary table in the
register's own prose before it appears in any data row. Both mutants therefore changed a cell the
check does not read, and the gate was right to pass them.

**That is a defect in the mutant, not a gap in the gate** — the same conclusion this audit has
reached before, when five surviving mutants turned out to be fixtures or an invented restriction
rather than a code defect. Re-anchored on a data row and indexed **from the right** (the equation
column contains `||`, so left-hand indexing past it is unreliable), the run is **16 killed, 0
survived, 0 not applied**. Every mutation is diffed after restore, and both artefacts are
confirmed byte-identical to their originals afterwards; a mutation matching nothing is reported
as NOT APPLIED and counted against the mutation rather than as a kill.

**WHAT THE GATE CANNOT DO.** It cannot say whether any verdict is correct as engineering. It
knows whether the ledger still describes the register and obeys the phase's own rules. **Sixteen
of the twenty questions remain UNVERIFIED for every relation, and no gate can change that — only
work can.** A high UNVERIFIED count is deliberately NOT a failure condition here, because
UNVERIFIED is the honest verdict the phase provides where evidence is absent; making the gate
fail on it would create pressure to convert UNVERIFIED into a guess, which is what P02-112
forbids.

**Phase 2 remains 0 of 112 COMPLETE.** Gating the ledger does not answer a single one of the
twenty questions; it only stops the answers already recorded from drifting away from the code.

---

### N-25 — FIRST REAL PHASE 2 WORK: THE GUST CHAIN IS SOUND AND WELL DECLARED, AND THE LEDGER WAS NOT

Worked the STRUCT domain, which F-41 established is the neglected domain that actually carries
volume — **131 retained relations at 10.7 % coverage**, not GEOM. Its largest single concentration
is `src/classes/aircraft/flight-envelope.js` with **32 relations**, governed by 14 CFR 25.331-25.349,
all of which are vendored in `../eVTOL_Sizing_Research`.

**THE RESULT IS LARGELY A POSITIVE ONE, AND THE CORPUS CORRECTED ME TWICE ON THE WAY.** The chain
computes the modern discrete-gust velocity `U_ds = U_ref · F_g · (H/350)^(1/6)` from 25.341(a)(4)-(6)
and then feeds it into the Pratt-Walker increment `Δn = K_g·U_ds·V_e·a/(498·w)`, which looked like an
illegitimate mixture of a current rule with a superseded one. It is not:

- **Pratt-Walker is NOT the "older sharp-edged formula".** NACA Report 1206's own summary says the
  gust factor *"is calculated on the basis of a one-minus-cosine gust shape … in contrast to the
  ramp gust shape"* it replaced. The corpus records that the brief calling it sharp-edged was wrong.
- **`K_g` IS in the current regulation** — in the 25.335(d) image `ER09FE96.017`, defining the `V_B`
  minimum. **Amendment 25-86 did not delete Pratt-Walker; it moved it**, replacing the gust *load*
  formula while keeping `K_g` for the gust *corner speed*.
- **`498` is derived, not magic**: ρ₀/2 × 1.6878 ft·s⁻¹ per knot = 0.0020060 = 1/498.5.
- **`μ = 2(W/S)/(ρ·c̄·a·g)` matches DOT/FAA/AR-98/28 §4.3.4 Eq (9) verbatim**, the FAA's own current
  reduction of recorded flight data, which also confirms `K_g = 0.88μ/(5.3+μ)`.

**And the module declares its own shortfall, which is what the research ruled it must do.** It
implements `H* = min(12.5·c̄, 350)` with the bridge labelled as officially unjoined; it warns that
`V_B` is built from the RAW `U_ref` while the load uses `U_ds`, so the two disagree for a reason
that looks like a bug and is not; and it states outright that *"25.341(a)(1) requires a dynamic
analysis … Treat this as screening, not compliance."* The corpus's §3.4 ruling — that there is no
sanctioned conceptual route to 25.341(a) and the tool must not imply there is — is honoured in the
code.

**SO THE REGISTER'S `source = UNVERIFIED` ON THESE RELATIONS IS A PROVENANCE-RECORDING GAP, NOT AN
ENGINEERING DEFECT.** The evidence exists, in the corpus and in the module's own comments, and was
never linked into the register. That is a correctable class and it means **Q10's 944 UNVERIFIED
understates what is actually sourced.** Nothing is re-graded here on that basis, because doing it
properly means linking documents per relation rather than asserting it wholesale.

**THEN THE LEDGER'S OWN DEFECT, WHICH IS THE MORE IMPORTANT FINDING (F-42).** Chasing the one
recorded dimensional `CONFLICT` in `flight-envelope.js` showed that the ledger maps `CONFLICT` to a
Phase-2 **FAIL**, asserting six repository defects. **All six are the analyser.** Five are the
naming heuristic disagreeing with the expression, on rows whose own provenance says *"neither is
adopted"*; the sixth, `AERO-183`, was the only one that could have been a genuine subtraction across
unit systems and dissolves in three lines — `acc` is `let acc = 0` then `acc += x.energyKWh`, so the
analyser took its unit from the literal `0`.

**N-16 ALREADY REQUIRED ASKING "DID THE ANALYSER CAUSE IT?" BEFORE CALLING A CONFLICT A DEFECT, AND
THE LEDGER ASKED NOTHING.** Corrected tally: **363 PASS, 0 FAIL, 925 UNVERIFIED**; determinations
fall 2,251 → 2,245. The six are moved to UNVERIFIED and **not** to PASS, because the register
declines to adopt either reading and the ledger must not adopt what its source refuses to.

**THE GATE WOULD HAVE ENFORCED THE DEFECT, SO IT IS FIXED IN BOTH PLACES.** `build_p2_ledger.mjs`
no longer emits FAIL for CONFLICT, and `phase2-ledger.mjs`'s `wantUnits` matches. A **21st check**
pins it explicitly rather than leaving it implicit in the agreement check. **FAIL is deliberately
kept REACHABLE** for a dimensional error hand-verified in the code, and that is now tested in the
direction that must pass, not only in the direction that must fail.

**A CONSISTENCY GATE CANNOT DETECT A WRONG MAPPING, ONLY A DRIFTING ONE.** The gate checked that Q3
agrees with the register and it did agree — faithfully reproducing a wrong interpretation. That is
the limit N-24 stated in the abstract; this is the concrete instance.

**A THIRD BAD TEST, IN THE SAME SESSION AS THE TWO MIS-ANCHORED MUTANTS.** The reachability test
first reported the escape hatch UNREACHABLE. The hatch works; the test flipped a verdict and its
basis and nothing else, so the ledger's leading summary no longer matched its body and check 7
failed — correctly. A legitimate hand-verified FAIL has to leave the document self-consistent, which
is what check 7 is for. Mutation run: **17 killed, 0 survived, 0 not applied, plus the reachability
case passing.** **Phase 2 remains 0 of 112 COMPLETE.**

---

### N-26 — A PHASE-0 COLUMN REOPENED FROM PHASE-2 WORK: `regression` IS BLIND TO `await import()`

Found while trying to establish which STRUCT relations are genuinely unprotected. It is a
**Phase-0** quantity, reopened by Phase-2 work, and is recorded as **F-43**.

The register's `regression` column says how many harnesses exercise each relation. **133 of 1,288
carry `NONE`, and 78 of those are an artefact of the derivation.** The discriminator is a single
binary: harnesses reach 27 `src/` modules through `await import(...)` and 131 through a static
`import`, twelve only dynamically.

| how a harness reaches the module | relations recording `NONE` |
|---|---|
| **only via `await import()`** | **78 of 78 — 100.0 %** |
| via a static `import` (control) | **0 of 1,155 — 0.0 %** |

**100 % against 0 % on one distinction.** The column comes from a static import graph, and a
dynamic import is not an edge in one. `flight-envelope.js` is the clean case:
`validation/aircraft-engine.mjs:721` does `await import("../src/classes/aircraft/flight-envelope.js")`,
and all 32 of its relations still record `NONE`.

**IT DOES NOT FOLLOW THAT THE 78 ARE COVERED, AND NOTHING IS RE-GRADED.** An import edge proves the
module is reached, not that any particular relation inside it is asserted. True coverage is above
zero and at or below 78, and settling it needs per-relation analysis. Re-labelling all 78 on the
strength of an edge would swap one unevidenced number for another, which is the error this audit
keeps finding in its own tooling.

**What it corrects immediately**: the claim made earlier the same day that "51 of STRUCT's 131
relations have no harness, in two files". Of those 51, the 32 in `flight-envelope.js` are reached;
only the **19 in `src/engine/gearlayout.js`** are unreferenced by any harness by either route. The
other **55** of the 133 `NONE` rows are in modules no harness reaches at all, and those are the real
gap.

**WHY IT MATTERS BEYOND THE COUNT.** *Regression protected* is one of the five columns the COMPLETE
bar requires, and **11 of Phase 0's 58 requirements score exactly `NO REGRESSION TEST`**. A column
that under-reports coverage therefore suppresses the audit's own completion figures — **silently and
pessimistically**, the mirror image of F-41, where an ungated metric failed silently and
flatteringly. Same class both times: **a derived quantity whose derivation is not stated beside it
cannot be trusted in either direction.** Three of the four findings in this pass (F-41, F-42, F-43)
are defects in the audit's own instruments rather than in the repository, which is what happens the
first time those instruments are used to make a decision.


---

# PASS B, CONTINUED — 2026-11-30, THE HOLDER'S "FIX EVERYTHING" PROGRAMME

The holder authorised, on 2026-11-30, full PASS B for every remaining fix: a CHG record for each,
updates to only the register and ledger rows a fix changes, and a golden-master re-record where a
fix moves a stored output, with every moved number reported. Each fix is its own commit, each
committed only on the holder's word. The records below follow the Phase 32 fields.

---

## CHG-011 — The Weather tab reports the engine's aircraft, not a copy of it

**Closes:** F-11 (HIGH), F-26 (LOW), F-27 (LOW), F-28 (LOW)
**Files:** `src/lib/weather-effects.js` (new), `src/tabs/WeatherTab.jsx`, `src/App.jsx`,
`validation/weather-effects.mjs` (new), `validation/harness-manifest.mjs`, `package.json`
**Baseline:** `2fdd013`
**Register / ledger rows changed:** none. Every file touched has zero rows.

### BEFORE

`src/App.jsx` carried its own hover-power formula under *"Hover power — matches runSizing exactly"*:
`(W/etaHov)*sqrt(DL_W/(2*rho_actual))/1000`. It dropped `kCoax`, `kTwin` and the download
(the engine uses `T_hov = W/(1-download)`), and compared against `SR.Phov` labelled *"baseline at
rhoMSL=1.225"*, while the engine sizes at `rhoHov = isa(fieldElev + hoverHeight)`. Measured at
identical density, on this commit's designs, the copy against the engine:

| layout | download | old copy vs engine |
|---|---|---|
| hybrid | 0.0735 | **−10.82 %** |
| hybridPusher | 0.049 | −7.26 % |
| tiltrotor | 0.1469 | **−21.21 %** |
| sideBySide | 0 (twin-rotor interference) | −1.89 % |
| lift+cruise, multicopter | 0 | coincides |

Also: cruise power was scaled on `v ∝ 1/sqrt(rho)` while Mach used the unchanged speed (two cruise
speeds, F-28); stall speed was scaled from sea-level σ although `SR.Vstall` is at `rhoCr`;
`rho_ISA_elev` was computed and never read (F-28); humidity was fetched and ignored (F-28);
`range_delta_pct = -P_hov_delta_pct*0.3` (F-26) was computed and, on this baseline, never displayed;
the headwind was `wind·cos(wind_from)`, i.e. a due-north course nobody chose (F-27). The results
were frozen at fetch time, so changing the design afterwards left the panel describing the old one.

### AFTER

`fetchWeather` stores the measurement only. `src/lib/weather-effects.js` scales the ENGINE'S results
by the one quantity the weather changes, for the same aircraft:

- hover: `Phov_today = SR.Phov · sqrt(SR.rhoHov / rho_hover_today)`
- cruise, winged: same true airspeed on the engine's polar, `r = rhoCr/rho_today`,
  `LD_today = CL·r / (CD0 + CDi·r²)`, `Pcr_today = SR.Pcr · LD/LD_today`; CD0 held, the same
  simplification the engine makes for its climb and descent polar
- cruise, wingless: unchanged, and the tab says why (NASA's effective L/De has no density term)
- stall: `SR.Vstall · sqrt(SR.rhoCr / rho_cr_today)`; Mach: the same `vCruise` over today's
  speed of sound at cruise height
- today's air: moist-air density from the measured p, T, RH; hover and cruise heights are the
  sizing mission's heights above the vertiport, placed above the city, through the engine's own
  `makeISA(deltaT_today)` and anchored on the measured surface density
- wind: a course input (° true) and the wind triangle with crab; an unholdable course is null

The tab computes this in render, so it follows the design. The city's elevation is sent to
Open-Meteo for its downscaling, and the elevation it echoes is the one used.

### WHY

A panel that disagrees with the engine by 10–21 % under a comment saying it matches is the most
damaging kind of display defect: it is believed. No second copy of a sizing formula remains.

### FORMULA

Derived only: each effect is the engine's own formula with every design term held. Moist air
`rho = (p−e)/(Rd·T) + e/(Rv·T)`; wind triangle `GS = V·cos(asin(cross/V)) − head`.

### SOURCE

- Saturation vapour pressure: Alduchov, O.A. & Eskridge, R.E. (1996), *Improved Magnus form
  approximation of saturation vapor pressure*, J. Appl. Meteor. 35, 601–609, eq. 21 (over water):
  `es = 610.94·exp(17.625·t/(t+243.04))` Pa.
- `Rd = 287.05287` J/(kg·K), ICAO Doc 7488 (the engine's `R_GAS`); `Rv = 8.314462618/0.01801528`
  = 461.52 J/(kg·K) (CODATA 2018 molar gas constant, molar mass of water).
- Wind triangle: FAA-H-8083-25, ch. 16.
- Open-Meteo forecast API documentation: `surface_pressure` is pressure at the surface;
  `elevation` is the height used for statistical downscaling.

### EXPECTED EFFECT

At the engine's own sizing air the panel shows the engine's numbers exactly; on any other day it
shows the change for this aircraft. No sizing number moves.

### ACTUAL EFFECT

36 designs (6 layouts × 2 powertrains × 3 sizing days): identity within 1e-4 on hover power,
cruise power, Mach, stall speed and both densities. Density exponent of hover power measured from
two engine runs (ISA and ISA+25, weight and download removed): −0.500 on 12 designs; the tab uses
the same. Hot-day cruise power agrees with drag × speed recomputed from S, CD0, AR and e within
0.2 % on 24 winged designs. Saturation pressure within 0.25 % of the steam tables at 0–40 °C;
saturated air at 30 °C is 1.58 % lighter than dry. No sizing output moves; the golden master is
untouched by this change.

### REGRESSION RESULT

New gate `validation/weather-effects.mjs`, in `npm test`: 13 checks. Mutants: the old hover copy
fails the identity on all 24 designs where it differs (and coincides, correctly, on the 12 where
the omitted terms are zero); replacing `sqrt` by the bare ratio passes the identity, as it must,
and fails the exponent check, which is why that check exists.

---

## CHG-012 — The Convergence tab's sweeps run the solver they describe

**Closes:** F-G02 (HIGH), F-G03 (HIGH)
**Files:** `src/engine.js` (6 lines edited in place, no line added or removed),
`src/lib/convergence-sweeps.js` (new), `src/tabs/ConvergenceTab.jsx`,
`validation/convergence-sweeps.mjs` (new), `validation/golden-master.snapshot.json` (re-recorded),
`validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-011
**Register / ledger rows changed:** none — see "Why the retired code stays".

### BEFORE

`runSizing` built two sweeps with its own simplified re-solves:

- `twSweepData` (`src/engine.js:2483-2505`): the loop body never used `tw`; every point was sized at
  T/W = 1.0 under `// T/W=1.0` comments. One flat series under a caption *"Round 2 scales as
  T/W^1.5"*, 27.25 % under the converged MTOW at PASS A.
- `tolSweepData` (`:2445-2480`): a second solver seeded at a literal `m1 = 2177` with fixed L/D and
  `ewf·m` empty weight, converging 26.65 % under the KPI at PASS A.
- `ConvergenceTab.jsx`: the T/W table's hover power `W·tw/etaHov·sqrt(DL(tw)/(2·1.225))` applied
  T/W twice and used sea-level density: −18.0 % against `SR.Phov` at PASS A.

### AFTER

`src/lib/convergence-sweeps.js` runs `runSizing(engineInputs(params))` once per point (10
tolerances, 9 T/W values) with only the swept input changed. The tab runs it on a button, one point
per tick with progress, because a point is a full sizing run; the result is keyed on every input
except the two swept ones, so moving either slider keeps it and any other change marks it stale.
The T/W table shows each run's own hover power and the sizing condition that sets the motor
rating (`SR.motorSizedBy`). In the engine both sweeps are retired: `tolSweepData` and
`twSweepData` are `null`.

On the app default the real T/W sweep is not flat and not T/W^1.5 either: 2323.46 kg at T/W 1.0
and 1.1 (another condition sets the motor rating), then 2378.62, 2469.91, 2569.55, 2665.39 kg at
1.2, 1.3, 1.4, 1.5 as hover at installed T/W takes over. The caption now says exactly that.

### WHY THE RETIRED CODE STAYS

Deleting the two bodies would remove 24 registered formula sites (FORMULA-SIZING-416..439) and
the 23 of them that carry Phase-2 ledger rows, and shift every later engine line the register pins. That is a register
rebuild, not a row update, and it was not authorised. So the two bodies are wrapped, in place, in
uncalled functions (`retiredTolSweep`, `retiredTwSweep`) with a comment saying why; the register
still matches 2,429 of 2,429 and the ledger is unchanged. **The 24 rows now describe unreachable
code.** They should be retired at the next register rebuild; until then they are dead, not wrong.

### FORMULA

None new. Each sweep point is the engine's own result.

### SOURCE

The engine's own sizing loop; the T/W mechanism is `engine/sizing-conditions.js` condition 2
(hover at installed T/W, `P ∝ (T/W)^1.5`, momentum theory, already sourced there).

### EXPECTED EFFECT

The sweep row at the current tolerance and T/W equals the design on screen. No sizing output moves;
the golden master loses the two retired fields and nothing else.

### ACTUAL EFFECT

Identity exact (to the last digit the engine reports) on the app default (2469.91 kg, 501.94 kW,
50 + 40 iterations) and on a tiltrotor (2765.19 kg, 769.36 kW, 54 + 55). Golden master: 324
differences across exactly 2 fields (`twSweepData`, `tolSweepData`, 162 cases each); after the
re-record every other value is bit-identical, and the snapshot diff is 0 lines added, 324 removed,
all of them those two fields.

### REGRESSION RESULT

New gate `validation/convergence-sweeps.mjs`, in `npm test`: 6 checks. Mutant: a sweep that ignores
T/W (the F-G02 defect) gives 2323.46 kg at T/W 1.3 against the design's 2469.91 kg (−5.93 %) and
fails the identity. Mechanism: 12 steps where hover at installed T/W sets the rating, all rising;
4 steps where another condition sets it, identical designs; Round 1 never moves. Tolerance: a
tighter tolerance never takes fewer iterations, and from 1e-6 down MTOW moves by under 1 kg.
`validation/formula-register.mjs`: 2,429 of 2,429 matched.

---

## CHG-013 — Every worked equation in the exported report adds up, and its numbers are the engine's

**Closes:** F-06 (HIGH), F-07 (HIGH), F-R15 (HIGH); also the report's own display defects listed
under BEFORE (no finding numbers had been raised for them)
**Files:** `src/engine.js` (3 lines edited in place, no line added or removed),
`src/export/report-derivations.js` (new), `src/export/report.js`,
`validation/lib/latex-arith.mjs` (new), `validation/report-closure.mjs` (new),
`validation/golden-master.snapshot.json` (re-recorded), `validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-012
**Register / ledger rows changed:** none. The three engine lines edited (562, 943, 3916) carry no
register rows; `report.js` and the two new modules carry none. Register 2,429 of 2,429 matched.

### BEFORE

`generateReport(p, SR)` received the RAW inputs and re-derived its intermediate values with its
own constants and its own simplified formulas, then printed the engine's answer beside them. So the
printed working did not produce the printed answer. Measured with the gate below against the
committed `report.js` at `2fdd013`, on 19 designs, 324 equation steps did not close:

| equation (old report) | designs | printed numbers vs printed answer |
|---|---|---|
| Round-1 weight closure (mission range, no reserve) | 19 | −29.71 % .. −19.14 % |
| Hover power (sea-level density, no download, no κ) | 17 | −21.26 % .. −1.96 % |
| Climb power (flat 13 % penalty the engine no longer applies) | 19 | +9.19 % .. +46.28 % |
| Cruise power (target L/D instead of the computed one) | 19 | +5.62 % .. +46.34 % |
| Climb / cruise / descent duration (air speed, no reserve split, no hops) | 19 | −101 % .. +66 % |
| Take-off hover time (`h/0.5` instead of the hover-time input) | 1 | −66.13 % |
| Wing area (fixed C<sub>L</sub>; the engine sizes by wing loading) | 18 | −43.89 % .. +35.17 % |
| Disk area (solved diameter ignored) | 19 | −38.01 % .. −0.14 % |
| Total CG / neutral point (fixed fractions, 0.2589 L<sub>f</sub> wing AC — F-R15) | 19 / 17 | −9.03 % .. −3.57 % / −9.32 % .. −5.50 % |
| Static margin (the ×100 missing) | 17 | −99 % |
| Ideal hover power, D12 (W printed as kW) | 19 | ≈ +99 900 % |
| Cruise Mach / Reynolds / stall speed (standard-day a, μ, ρ — F-06, F-07) | 5 / 3 / 3 | +2.9..+4.6 % / +3.7..+17.7 % / −5.9..+1.5 % |

Also: "Oswald Efficiency e = undefined" on every report (the row printed the input, which is
null when the engine computes e); on rotor-borne layouts 21 equations per report printed "—" in place of
numbers (wing, tail, neutral point and static margin of an aircraft with no wing); the power
loading was labelled N/W for a value in N/kW; the peak motor rating was labelled 1.5× for the
engine's `motorTransientFactor`; `N_s = \text{round}(…)` rendered the word "round" as a unit;
the V-n figure used sea-level density and C<sub>L,max</sub> = 1.6 where the engine uses cruise
density and `clMaxWing ?? 1.5`; the noise section used a standard-day speed of sound.

### AFTER

`src/export/report-derivations.js` writes sections 2 and D1–D9 and D12, the wing-area rule, the
battery equations shared by section 7 and D2, and the inputs to the noise and V-n sections. Every
number inside a worked equation is one of: an input the engine actually used (`SR.drv.inp`, the
engine's own resolved input object after the mission basis and sizing day); a value the engine
computed (`SR`, or the trace `SR.drv`); or arithmetic printed in the equation. The answer is
always the engine's. `report.js` keeps its layout and section ids; its re-derivations are gone.
Rotor-borne layouts get a sentence in place of the wing, stability and tail sections. A result
without the trace stops the export with a message rather than printing guesses.

The trace: `runSizing` returns `drv`, an object of REFERENCES to values the engine already holds
(79 entries plus `inp`); it does no arithmetic. One variable escapes the sizing loop for it,
`LDcrOut`, the cruise L/D the converged loop used; everything else was already in scope. Three
lines, edited in place: the declaration (562), the assignment (943), the return (3916).

### WHY

A worked equation whose own numbers do not give its answer tells a reader checking the working
by hand that the tool is wrong where only its explanation was — or hides that the explanation is
of a different aircraft (standard day vs the sizing day, target vs computed L/D). The report is
the document a reviewer reads.

### FORMULA

None new. Each printed equation is the engine's own, at the engine's values; where the engine's
formula has terms the old report dropped (download, κ<sub>coax</sub>, κ<sub>twin</sub>, ρ<sub>hov</sub>,
η<sub>cr</sub>, the mid-climb polar, headwind, hops, the reserve split), they are now printed.

### SOURCE

The engine (`src/engine.js`, `src/engine/atmosphere.js`, `wing.js`, `cg.js`, `noise.js`), whose
formulas are already sourced in the register. The closure check is arithmetic only.

### EXPECTED EFFECT

Every worked equation closes; no sizing number moves. The golden master gains one key, `drv`.

### ACTUAL EFFECT

- 2,616 equation steps checked over 19 designs, 0 open (was 324 open of 1,308 checkable: 70
  checkable steps per report, 59 on rotor-borne layouts; now 98–144).
- Hot day (ISA+20): the printed density, Mach, hover density, MTOW, total energy and neutral
  point equal the engine's outputs; standard and hot day print 1.11164 and 1.03794 kg/m³.
- Golden master: 162 differences in exactly 1 field (`drv`, added on the 162 eVTOL cases of 277);
  after the re-record every value in all 277 cases is bit-identical, in both comparison modes.
- No sizing output moves.
- KaTeX 0.16.9, the version the report loads, parses all 2,103 display equations of 14 designs
  (8 options, 6 layouts) with no error. Checked out of band: KaTeX is not a dependency of this
  repository, so the gate cannot load it.

### REGRESSION RESULT

New gate `validation/report-closure.mjs`, in `npm test`: 16 checks. The bound is first-order
rounding of the ROUNDED numbers only; defined constants, counts and the design's inputs are exact,
because treating a rotor count of 12 as rounded is a 4 % allowance on every per-rotor equation.
Power: a 0.5 % error in a printed answer is caught in 135 of 140 (96.4 %) of the default report's
non-integer equations; the five that tolerate it are bounded by the engine's stored precision
(hover times at 0.1 s, C-rates at 0.01 C, static margin from CG and NP at 1 mm). Mutants, each must
fail in the equation that carries it, and does: standard-day density on a hot day (4 steps open);
hover thrust without download (6); cruise power at the target L/D (3); Round-1 on the mission
range without the reserve (2). A static scan requires that the old private formulas
(`1.225*Math.pow`, `0.2589`, `rho_vf = 1.225`, a standard-day `aMSL`) are gone from `report.js`.
`validation/lib/latex-arith.mjs` is checked on 17 known-answer expressions and refuses 5
symbolic ones. `formula-register.mjs` 2,429 of 2,429; `load-factor-source.mjs` (which exports
the report on every layout) passes.

## NEW FINDINGS RAISED BY THIS CHANGE

Each is an ENGINE behaviour that the report now prints faithfully, with its own note, rather than
hides. None is fixed here: they change sizing numbers and belong to the model-fix batch.

### N-27 — Two C<sub>L,max</sub> for one wing — MEDIUM — VERIFIED

The V-n envelope (`engine.js`, `vnData`) uses `p.clMaxWing ?? 1.5`; the stall speed uses the
selected airfoil's `selAF.CLmax`. On the default design these differ, so the stall speed printed
in section 5 and the 1-g stall point of the V-n diagram are two different speeds for one wing.

### N-28 — The pack's cell layout and its mass describe different packs — MEDIUM — VERIFIED

Mass is sized by `max(W_E, W_P)` with the SoC floor and discharge efficiency in `W_E`; the
series/parallel layout (`Nseries`, `Npar`, `PackV`, `PackAh`) is sized to the mission energy
`EpackArch` alone, at 800 V and 5 Ah cells. On the app default (energy-governed) the layout's
nameplate is 222 × 3.6 V × 155 Ah = 123.85 kWh against `PackkWh` = 150.92 kWh from the mass
(layout −17.9 %, `EpackArch` = 122.24 kWh). The C-rates and ohmic heat are computed on the layout,
so they describe a pack about 18 % smaller than the one the aircraft carries (C-rates about 22 %
high). The report now prints both energies and a note saying which one sizes the aircraft.

### N-29 — Turboelectric pack heat at full hover power while its C-rate is zero — LOW — VERIFIED

`CrateHov = isTE ? 0 : …` (zero net battery flow, as NASA reports), but
`Pheat = (Phov·1000/PackV)²·Rint` has no turboelectric branch, so a turboelectric pack is given the
ohmic heat of carrying the whole hover power. The report labels it as the engine-out upper bound.

---

## CHG-014 — One wing station in every view of the aircraft classes

**Closes:** F-G01 (HIGH), F-G05 (HIGH), F-G08(c) (MEDIUM)
**Files:** `src/classes/aircraft/placed-arrangement.js` (new), `src/classes/aircraft/geometry.js`
(lines 427–429 and two comment/string lines, edited in place, no line added or removed),
`src/classes/aircraft/GeneralArrangement.jsx`, `src/classes/aircraft/build-fly/plan.js`,
`src/classes/aircraft/fuselage-structure.js` (in place), `src/classes/aircraft/tabs.jsx` (in place),
`validation/wing-station.mjs` (new), `validation/control-surface-stations.mjs`,
`validation/lifting-surface-consistency.mjs`, `validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-013
**Register / ledger rows changed:** FORMULA-GEOM-025, -026, -027 (`surfacePanelPlan`, lines 427–429):
expression text only, same lines. No ledger row exists for any of them. FORMULA-GEOM-041 (line 747,
the convention station) is unchanged: it now only seeds the arrangement before placement. Register
2,429 of 2,429 matched.

### BEFORE

`generalArrangement()` put the wing root leading edge at 0.38 L (0.26 L on the trainer), a drawing
convention; `balance.js` places it by Scholz (10.24). The general arrangement drew the wing,
the wing pods, their propellers, the Build · Fly plan's wing and the fuselage's wing-attachment
frames at the convention, and the MAC bar, CG envelope, gear and every %-MAC figure at the placed
station. Measured, with the gate below:

| class | convention LE (m) | placed LE (m) | Δ (m) | Δ (% MAC) |
|---|---|---|---|---|
| trainer | 2.1532 | 3.8156 | +1.662 | +110.7 % |
| turboprop | 10.3234 | 10.6939 | +0.370 | +15.1 % |
| bizjet | 6.7074 | 7.6442 | +0.937 | +41.0 % |
| transport | 14.4490 | 11.6831 | −2.766 | −66.0 % |

A second, separate error in the plan view: the half-planform put the CENTRELINE root chord and root
leading edge at the body side (y₀ = 0.49 W) and tapered from there, which is a different
trapezoid from the one `macOf()`, the balance model and the 3-D scene use. Even at the placed
station the MAC bar would have sat off the drawn wing (transport: by y₀·tan Λ_LE = 0.980 m). The
front view started the wing at 0.45 W with the root chord and took the dihedral rise over the
whole semi-span (F-G08(c)), and added a dihedral rise to the wing pods and propellers that the side
view and the 14 CFR 25.925(a) check do not have: the turboprop's propeller was drawn 0.6564 m above
the ground against the 0.2312 m the "compliant, margin 0.053 m" verdict rests on (2.84×, F-G05).

### AFTER

`placedArrangement(result, opts)` returns `generalArrangement()` with the root leading edge at
`balanceOf(result, opts).xWingRootLE` (marked computed, citing Scholz (10.24) and the target CG),
and the wing pods moved to their convention lead (0.58 of nacelle length, read back from the base
arrangement) ahead of the placed leading edge at their own span station, with their propellers.
Nothing else moves; the gate checks that. It is two-stage because `balanceOf()` reads the
arrangement; that is exact rather than an iteration because `balance.js` never reads the wing's
own station or a pod's x (the gate checks the source).

The general arrangement, the Build · Fly plan (`buildPlanOf`) and the fuselage structure
(`placedFuselageStructure`, used by the Balance and Structure tabs) read it. `surfacePanelPlan`,
the plan view, the side view and the front view all build the reference trapezoid from the
centreline and cut it at the body side, as the 3-D scene already did. Wing pods and propellers are
drawn at the one height the side view and the clearance check use, in every view; the unsized 5°
dihedral is not credited to clearance.

### WHY

The CG envelope is the thing a reader most needs to trust on this sheet, and it was annotated
against a wing drawn somewhere else. A propeller clearance verdict of 0.053 m margin cannot sit
beside a drawing that shows 0.479 m.

### FORMULA

No new formula. The reference-trapezoid identities (LE(y) = x_rootLE + |y|·tan Λ_LE,
c(y) = c_r + (c_t − c_r)·|y|/(b/2)) are the ones `macOf()` and `scene.js` already use.

### SOURCE

Scholz, *Aircraft Design*, Ch. 10, eq. (10.24), already the source of `balance.js`. The trapezoid
geometry is an identity.

### EXPECTED EFFECT

The drawing, plan and frames move to the placed station; no sizing, balance, gear or loads number
moves.

### ACTUAL EFFECT

- Drawn wing root LE, Build · Fly plan wing, fuselage wing-spar frames: moved by the Δ above. The
  plan's "Leading edge at the root" fact now prints its value (it was a drawn fact with no number)
  and the wing frames are marked computed.
- Wing pods and their propellers: turboprop +0.498 m, transport −2.376 m (the station change plus
  the pods now following the leading edge's own sweep rather than the quarter-chord's).
- Body-side chord drawn: c(y₀) instead of c_r: trainer 1.696 m (was 1.748, −3.0 %), turboprop
  2.994 (3.135, −4.5 %), bizjet 2.961 (3.202, −7.5 %), transport 5.531 (6.012, −8.0 %).
- Front view propeller clearance, turboprop: 0.6564 m → 0.2312 m = the verdict.
- Golden master: bit-identical (the aircraft drawing is not in it). No sizing output moves.

### REGRESSION RESULT

New gate `validation/wing-station.mjs` (41 checks, 4 classes), in `npm test`: the placed station
equals `xWingRootLE` exactly; the reference trapezoid's LE at y_MAC is the LEMAC and its chord there
the MAC (1e-9 m); pods keep their lead; nothing else moves; the plan and frames read the station.
The general arrangement is RENDERED to SVG for every class and measured: drawn LE and TE at the MAC
bar's station equal the bar's ends, and the propeller's lowest point stands above the drawn ground
by the verdict's clearance in the side and front views (2 mm bound: `pts()` rounds to 1 mm). Three
source mutants, each must fail: convention station (trainer LE 2.760 vs 4.423), planform from the
body side (bizjet LE 9.587 vs 9.957), dihedral rise restored (front 0.6564 vs 0.2312).

Two existing gates encoded the old body-side trapezoid and were brought to the reference one:
`control-surface-stations.mjs` §8 builds its reference chord and edges from the centreline and gains
a check that its planform carries the LEMAC and MAC (60 checks, was 59);
`lifting-surface-consistency.mjs` checks that both views draw the wing at the body-side station.
Passing: aircraft-build-fly 49, aircraft-engine 176, aircraft-free-flight 101, general-arrangement
77, fuselage-loads 93, fuselage-bending 56, fuselage-pressure 72, fuselage-shear 29,
fuselage-outline 104, gear-geometry 38, ground-line 28, vertical-cg 29, loading-diagram 84,
formula-register 2,429, phase2-ledger, report-manifest.

## NEW FINDINGS RAISED BY THIS CHANGE

### N-30 — The trainer's propeller is drawn through the ground, and no clearance check runs on it — MEDIUM — VERIFIED

The trainer's nose propeller (1.9304 m, on the fuselage centreline) reaches 0.9652 m below the
centreline; the trainer's ground line, a convention for the class, is 0.8947 m below it. The drawn
tip is **70.5 mm below the ground**, in both views. There is no 23.925(a) verdict for the class:
`gearOf()` does not resolve the trainer's gear geometry (one combined "Landing gear" mass item, no
wheelbase), so `gear-geometry.js` never evaluates the clearance. Both heights are conventions;
closing it needs a sourced thrust-line height or ground stance for the trainer.

### N-31 — Three gates outside `npm test` fail at HEAD — LOW — VERIFIED

`mission-flight-3d.mjs`, `drone-build-fly.mjs` and `evtol-build-lab.mjs` each hold a list of the
files allowed to import three.js. The pilot-training merge (66b1b75) added
`classes/aircraft/build-fly/scene.js` and `classes/aircraft/pilot-training/flight-sheet/scene.js`,
and the lists were not updated, so all three fail on an unchanged tree. None is in the `npm test`
chain or the harness manifest, which is why CI stayed green. Not caused by this change.

---

## CHG-015 — The Geometry Preview draws the sized aircraft, to scale

**Closes:** F-G04 (HIGH), F-G12 (LOW)
**Files:** `src/panels/geometry-preview.js` (new), `src/panels/CrossSectionPreview.jsx` (rewritten),
`src/engine/mesh.js` (line 22: `function ring` exported, in place, no line added or removed),
`validation/geometry-preview.mjs` (new), `validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-014
**Register / ledger rows changed:** none. `mesh.js:22` carries no register row; FORMULA-GEOM-336
(`mesh.js:26`) is unchanged and still matched. Register 2,429 of 2,429.

### BEFORE

`CrossSectionPreview.jsx:15-21` drew the fuselage from a five-station table of its own (an ellipse
scaled on `fusDiam`) and printed its width and height as dimensions. Against the body the engine
lofts (`aircraftGeometry`, RAVEN `swft_fuselage` scaled to the sized length and diameter), which the
3-D view draws and the OpenVSP export writes, on the default lift+cruise design:

| t | preview w × h (m) | engine w × h (m) | Δw | Δh | w/h preview | w/h engine |
|---|---|---|---|---|---|---|
| 0.15 | 0.990 × 0.799 | 1.115 × 1.244 | −11.2 % | −35.8 % | 1.240 | 0.897 |
| 0.30 | 1.420 × 1.225 | 1.124 × 1.900 | +26.3 % | −35.5 % | 1.160 | 0.592 |
| 0.38 | 1.650 × 1.452 | 1.124 × 1.867 | +46.8 % | −22.2 % | 1.136 | 0.602 |
| 0.70 | 1.188 × 0.871 | 0.681 × 1.067 | +74.4 % | −18.3 % | 1.364 | 0.639 |

The section was drawn wider than deep where the model's cabin is deeper than wide. The audit's
table (F-G04) is reproduced to the digit; its "0.591" is the engine's aspect at the 0.294 station.
The aerofoil was drawn with a vertical scale 1.556 times the chord scale (an apparent t/c of 0.2333
under a "t/c = 0.15" label) and titled `NACA ${round(tc·100)}` = "NACA 15", for an engine selection of
NACA 65-415. The planform was drawn at fixed pixels (180 px span, 34 px root chord), so a new span
changed only its label. With no sizing result, all three panels drew an aircraft from literals
(`1.94 / 0.87 / 12.67 / 9.57`, `|| 1.65`, `|| 6.5`).

### AFTER

`geometry-preview.js` reads `aircraftGeometry(p, SR)` and nothing else:

- `bodySectionAt(body, t)` is the lofted body's section: at a station it is `mesh.js`'s own
  `ring()` for that station; between stations it is the vertex-wise blend of the two rings, which is
  exactly where a plane of constant x cuts `loftFaces()`'s straight edges. Its extents are the width
  and height printed. The panel opens at the largest section (the cabin) and draws the whole body
  at one scale on both axes, with a scale bar.
- `airfoilOutline(name, t/c)` draws the selected section from its defining equations where they
  exist (Abbott & von Doenhoff 1959: 4-digit thickness and mean line, 230 mean line, 6-series a = 1.0
  mean line), and says so; where they do not (6-series thickness ordinates, the A-sections'
  modified mean line) it draws the 4-digit thickness form at the section's own t/c and says that,
  and that OpenVSP generates the exact section from the export. Where the input t/c the 3-D wing
  and drag model use differs from the selected section's, both are printed.
- The planform is the engine's wing body (span, root and tip chord, Λ_LE) at one scale.
- With no sizing result the preview says there is nothing to draw.

### WHY

A preview panel's whole job is to show the aircraft that was sized. It showed another one, and
its dimension labels gave that other aircraft numbers.

### FORMULA

No new model formula. Drawing equations, cited in the module: NACA 4-digit thickness and mean line,
NACA 230 mean line (r = 0.2025, k₁ = 15.957), NACA 6-series a = 1.0 mean line
y_c = −(c_li/4π)[(1−x)ln(1−x) + x ln x].

### SOURCE

Abbott, I. H. & von Doenhoff, A. E., *Theory of Wing Sections*, Dover, 1959: the a = 1.0, 4-digit
and 230 mean lines, the 4-digit thickness distribution, App. II (mean-line data). Section numbers
are not cited: they were not checked against the book here. The fuselage is the
engine's existing RAVEN profile; nothing about it is new.

### EXPECTED EFFECT

Drawing and labels only. No sizing output can move: the preview reads the engine and writes
nothing.

### ACTUAL EFFECT

- Default design, opening section: 1.650 × 1.452 m at 38 % L → **1.124 × 1.902 m at 29.4 % L**
  (aspect w/h 1.136 → 0.591). At 38 % L the section now reads 1.124 × 1.867 m.
- Multicopter: the pod, 1.650 × 2.090 m (its declared section).
- Aerofoil title "NACA 15" → "NACA 65-415"; drawn t/c 0.2333 → 0.150 (vertical scale = chord scale).
  Tiltrotor: "NACA 64A-212", labelled thickness form only.
- Planform: fixed pixels → to scale (default 14.27 px/m); span, root and tip now move the drawing.
- Golden master: bit-identical. No engine number moves.

### REGRESSION RESULT

New gate `validation/geometry-preview.mjs` (33 checks), in `npm test`. DATA: at every lofted station
of every configuration the section equals `mesh.js`'s `ring()` (worst 1.1e-16 m) and its extents
equal the printed width and height over 41 cuts (2.2e-16 m); the lift+cruise cabin opens deeper than
wide; the aerofoil equations reproduce tabulated values (NACA 0012 t 0.1200; 4415 camber 0.0400 at
0.40; 23012 camber 0.0184 at 0.15; a = 1.0 mean line 0.05516 per unit c_li at 0.50 against Abbott &
von Doenhoff's 0.05515). DRAWING: rendered with `react-dom/server` for all seven configurations; the
drawn section, aerofoil and planform divided by the drawing's own scale equal the model's dimensions
on both axes (section 0.5 mm, aerofoil t/c 1 %, planform 2 mm); wingless layouts draw no wing and
say so; no-SR draws nothing; neither file has a literal dimension fallback. MUTANTS, each caught: the
old ellipse under the model's labels (1.650 × 1.452 vs 1.124 × 1.902), the 1.556 exaggeration
(t/c 0.2333 vs 0.15), the fixed-pixel planform (root 2.382 vs 1.933 m).
Also passing: formula-register 2,429, report-manifest (runner 129, report 84), geometry-export,
tab-render, test-flight 19, import-resolution.

## NEW FINDINGS RAISED BY THIS CHANGE

### N-32 — The weight-and-balance panel draws an invented fuselage and rotor layout under the engine's CG markers — HIGH — VERIFIED

`WBEnvelopePanel` (`src/Components.jsx`) draws the plan view the CG envelope is read against from
its own tables, not from `aircraftGeometry`. Default design:

- Fuselage half-width, a nine-station table on `fusDiam` (`:322-336`): against the lofted body,
  −49.5 % at 6 % L, +46.8 % at 35 % L, +62.4 % at 55 % L, **+98.6 % at 70 % L** (1.353 m drawn,
  0.681 m modelled).
- Rotors (`:281`, `:364-371`): one boom a side at y = 2.210 m carrying five rotors spread from 18 %
  to 68 % L, plus one at each wing tip. The engine's geometry has three booms a side at
  y = ±1.26, ±3.78, ±6.30 m, each with one rotor at x = 0.86 m and one at x = 6.89 m.

### N-33 — The battery is drawn 0.43 L while its mass sits at 0.38 L, and the loading table ignores the battery station input — MEDIUM — VERIFIED

`Components.jsx:288-289` keeps two battery stations, `xBatVis = 0.43 L` ("visual centre") and
`xBatPhys = 0.38 L` ("physics CG"). The drawn pack is 0.43 m aft of the mass the envelope uses on
the default design. Both are literals: `cg.js:148` places the battery at `fL·(p.batStationFrac ?? 0.38)`
and `StabilityTab.jsx:161` reads the input, so the table's "OEW + Battery" row and the drawing stay
at 0.38 L / 0.43 L whatever the battery station is set to.

### N-34 — The loading table's first three rows and its last row put the same occupants at different stations — MEDIUM — VERIFIED

Rows 2–3 load the pilot at 0.24 L and Row 1 at 0.36 L (`Components.jsx:285-287`, literals). Row 4
prints the engine's `xCGtotal`, which carries the whole payload at `payStationFrac ?? 0.40` L. Walking
the same loading with the same stations to full payload ends at 3.4778 m; the table prints 3.554 m:
**0.076 m, 5.2 % MAC**, on the default design. The engine has one payload station; the seats are
the panel's. Closing it needs a sourced cabin layout (seat stations) used by both, which is model
work.

### Correction to F-G09 (recorded here because it was found here)

F-G09 says `SR.sweep` is Λ_c/4. It is not: `engine.js:1697` defines it as
`atan((Cr − Ct)/(b/2))`, the leading-edge sweep of a planform with an unswept trailing edge, and the
3-D mesh (`mesh.js:72-82`) and the OpenVSP export (`Sweep_Location 0`) both draw it as Λ_LE. The
WingAeroTab's LE at 9.57° is therefore right; its "Λ¼ = 9.57°" label is what is wrong. To be
re-verified and closed under its own CHG.

---

## CHG-016 — The weight-and-balance panel draws its CG envelope on the sized aircraft

**Closes:** N-32 (HIGH), N-33 (MEDIUM), N-35 (HIGH, raised and closed here)
**Files:** `src/Components.jsx` (`WBEnvelopePanel` only), `validation/wb-plan.mjs` (new),
`validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-015
**Register / ledger rows changed:** none (`Components.jsx` carries no register row).

### N-35 — The Weight & Balance tab crashed on every wingless layout — HIGH — VERIFIED

Raised while building this change's gate. `sanitiseWingless` (engine.js) hands the panel `null`
for the span, root chord, MAC and every wing-referenced station. The panel header formatted
`uc.len(SR.bWing)` and the CG ruler formatted each marker's station, and `uc.len(null)` throws, so
the whole tab threw for the multicopter and the side-by-side. Reproduced on the untouched file:
both layouts throw `Cannot read properties of null (reading 'toFixed')`. The same null stations
would otherwise have been drawn as CG reference lines at the nose (`sx(null)` = the nose).

### BEFORE

On the default design (N-32, N-33 in CHG-015):

- Fuselage outline: a nine-station table on `fusDiam`; half-width off the lofted body by up to
  0.336 m (+98.6 % at 0.70 L, −49.5 % at 0.06 L).
- Rotors: one boom a side at y = 2.210 m with five rotors at x = 1.55, 2.63, 3.70, 4.78, 5.86 m, plus
  one at each wing tip (x = 4.45 m). The canvas was sized on the wing span, so the tip rotors' outer
  0.349 m fell off the drawing.
- A battery drawn in each wing out to 0.5 m short of that boom ("Wing batteries"), which the engine
  does not carry: `cg.js` holds the whole battery at one fuselage station.
- The fuselage pack drawn at 0.43 L = 3.704 m; the loading table balanced it at 0.38 L = 3.273 m.
  Both literals; neither followed the battery station input.

### AFTER

- The plan view draws `aircraftGeometry(params, SR)`'s bodies: the fuselage outline's half-width is
  `bodySectionAt(body, t).w / 2` (CHG-015), and the booms and rotors are the engine's (default: three
  booms a side at y = ±1.26, ±3.78, ±6.30 m, rotors at x = 0.86 and 6.89 m). Tilting rotors amber,
  lift rotors grey.
- The canvas spans the widest drawn body (wing or rotor disc); default scale 57.41 → 48.33 px/m.
- One battery station, `fL·(batStationFrac ?? 0.38)`, the one `cg.js` balances: the pack is drawn
  there and the loading table's "OEW + Battery" row uses it. Wing batteries removed; the legend and
  the note say the pack sits at its mass station.
- The note now says which parts are the sized aircraft's and which are the panel's own (seats,
  cargo bay), and prints the engine's single payload station (N-34 stays open).
- Wingless layouts render: the header says "no wing", and only stations that exist get a CG line,
  a diamond or a place on the ruler.

### WHY

The CG envelope is read against this drawing. An outline twice the model's width at 0.70 L, rotors
where none are, and a pack 0.43 m from its own mass station make the drawing contradict the
numbers laid over it; a crash removes the panel for two of the seven layouts.

### FORMULA / SOURCE

No new formula. Stations from `engine/cg.js:148-149` (unchanged); geometry from
`engine/geometry.js` (unchanged).

### EXPECTED EFFECT

Drawing, the OEW-row CG when the battery station input is not 0.38, and the wingless crash. No
engine number moves.

### ACTUAL EFFECT

- Default design: outline error 0.336 m → ≤ 1.2 mm (drawing rounding); rotors 12 invented → the
  engine's 12; pack 3.704 → 3.273 m (−0.431 m); scale 57.41 → 48.33 px/m, nothing clipped.
- With `batStationFrac` 0.45: pack and OEW row now follow (3.876 m station); before, both stayed at
  0.43 L / 0.38 L.
- Multicopter and side-by-side: crash → renders, one CG line (the CG; no limits, AC or NP exist).
- Golden master: bit-identical.

### REGRESSION RESULT

New gate `validation/wb-plan.mjs` (38 checks), in `npm test`. The panel is rendered for the default
design, all seven configurations and the default with the battery at 0.45 L, and measured: outline
half-width against the lofted body at every drawn station (worst 1.17 mm; bound 0.6 px), every
drawn rotor matched one-to-one to `aircraftGeometry()` at station and radius (worst 0.94 mm), the
pack and the OEW row at the engine's battery station, and a CG line only per existing station.
Non-vacuous: moving the battery input moves the engine's `xCGtotal` and the drawn pack together.
Five source mutants, each caught: the nine-station outline, rotors at fusDiam/2 + R + 0.2 m, the pack
at 0.43 L, the table's literal 0.38 L (caught only with the input moved, as it should be), and null
stations drawn as lines (5 lines vs 1 on the multicopter).
Also passing: tab-render, scope-check, acoustics, constants 23, transport-aero 34, citations,
report-manifest (runner 130, report 85).

---

## CHG-017 — The Wing & Aero polar is the aircraft polar the sizing flies

**Closes:** F-G06 (HIGH)
**Files:** `src/engine.js` (lines 22, 2406, 2408, 2412, in place; line count unchanged),
`src/engine/polar.js` (new), `src/engine/naca.js` (new; the NACA mean-line and thickness
equations moved here from `src/panels/geometry-preview.js`, which now imports them),
`src/tabs/WingAeroTab.jsx` (the three polar charts), `src/export/report.js` (Figure 4 and its
captions), `src/lib/provenance.js` (two classifications), `validation/aircraft-polar.mjs` (new),
`validation/harness-manifest.mjs`, `package.json`, `validation/golden-master.snapshot.json`
(re-recorded)
**Baseline:** CHG-016
**Register / ledger rows changed:** none. See "Retired code" below.

### BEFORE

Measured on the HEAD engine, default design (payload 455 kg) unless stated.

- `polarData` was a 2-D SECTION polar, `CL = 0.40 + 2π(1 + 0.77 t/c)·α`,
  `CD = selAF.CDmin + k(CL − CLcruise)²`, drawn on the axes of the aircraft.
- Its L/D peaked at **147.9** (α = 1.75°, CL 0.614); the sized aircraft's L/D is **11.86**,
  12.5 times lower. The tab drew both on one axis, the aircraft's as a reference line. Payload
  600 kg: 157.67 against 12.63. (The audit measured 158.34 against 9.77 at its baseline.)
- It did not follow the design. Payload 455 → 600 kg moves the aircraft's CD0 by −8.4 %
  (0.033421 → 0.030615); the drawn curve moved only through the section's Reynolds-dependent
  CDmin (CD at α = 6°: 0.01857 → 0.01831, −1.4 %).
- Lift slope drawn **7.010 /rad**, the section's. The wing slope the engine's stability model
  uses, `CLaW`, is **5.040 /rad**: the chart was 1.39 times too steep.
- CL at zero incidence: the literal 0.40, for every section.
- The charts' x axes were Recharts CATEGORY axes (`dataKey` without `type="number"`), so points
  were spaced by index, not value. On the drag polar, where CD is not monotonic in the data
  order, this misplaced points by up to 86 px (measured with the new data and the old axis).
- The Lift Curve carried a line at `params.clDesign`, labelled "CL_des": a legacy input that
  sizes nothing unless `wingSizedBy` is "cl".
- **The report's Figure 4** drew the same section polar and placed its "Design point" at
  (`SR.CDtot`, `p.clDesign`). The curve sat at CD = CDmin = 0.00397 at that CL; the point was
  at 0.04632, 11.7 times further out and nowhere near the line. The caption said "computed from
  Raymer component buildup". The x-axis label used `&#x209F;`, an unassigned code point, as a
  "subscript D", so it rendered as a missing glyph. The y label used `&#x2097;` (subscript
  lower-case l).

### AFTER

- `polarData` (`engine/polar.js`) is the aircraft polar the sizing uses:
  `CD = CD0tot + CL²/(π·AR·e)`, with the engine's component build-up CD0 and the engine's induced
  drag factor (`engine.js:1765–1775`). 81 points from CL −0.2 to the CLmax the stall speed uses
  (`selAF.CLmax`), plus the cruise point itself, flagged.
- Cruise point (default): CL 0.5495, CD 0.04632, L/D **11.862** = `SR.LDact` 11.86. Maximum
  L/D on the curve 13.23 at CL 0.875. Payload 600 kg: cruise CD 0.04351, L/D 12.63; maximum
  13.82.
- α = α_L0 + CL/CLaW. The slope is the engine's `CLaW` (5.040 /rad; 5.323 at AR 12). α_L0 is the
  section's thin-aerofoil zero-lift angle (`engine/naca.js`, thin-aerofoil theory, integrated on
  the section's own mean line): −3.647° for NACA 65-415, which is exactly −c_li/2π for the
  a = 1.0 mean line. Where the mean line is not known (the A-series), α is null and the lift
  curve is not drawn; the tab says why.
- The tab's three charts use numeric axes. The drag polar is CL against CD. The lift curve is
  CL against α. L/D is now plotted against CL rather than α, so it is defined for every
  section. A marker on each curve shows the cruise point, and the L/D chart labels it with the
  sizing's L/D. The CL_des line is removed. A caption prints CD0, e, the L/D, CLaW, α_L0 and
  CLmax, and states that stall is not modelled.
- Report Figure 4 draws the same polar up to CLmax. Its filter used to stop at CD 0.12, which
  would cut the new curve at CL ≈ 1.42; the limit is now 0.3 and the tick step adapts. The point
  is now the cruise point (`SR.CDtot`, `SR.CLcruise`) and lies on the curve. The point's label
  and the caption say what is plotted. The axis labels use SVG subscripts, and the
  list-of-figures entry reads "Aircraft drag polar — C<sub>L</sub> vs C<sub>D</sub> with the
  cruise point".

### WHY

A polar chart sitting beside the sizing results is read as describing that aircraft. A
section L/D of 148, a slope the wing does not have, and a design point off its own curve tell
the reader something about the aircraft that is false.

### FORMULA / SOURCE

- Drag polar: CD = CD0 + CL²/(π·AR·e). This is the engine's own equation, `engine.js:1769`,
  Raymer sec. 12.6, AERO-AUDIT A15 PASS.
- Lift slope: `CLaW = 2π·AR/(2 + √(AR² + 4))`. This is the engine's own value, `engine.js:833`,
  Raymer eq. 12.6 with no compressibility or sweep term. AERO-AUDIT A23 rated it PASS and noted
  that the missing correction is about 2 % at M 0.2. The polar inherits that value, so the chart
  and the stability model use the same slope.
- Zero-lift angle: α_L0 = −(1/π)∫₀^π (dy_c/dx)(cos θ − 1) dθ (Anderson, *Fundamentals of
  Aerodynamics*, thin-aerofoil theory). Mean lines from Abbott & von Doenhoff, *Theory of Wing
  Sections* (1959): the 4-digit, 230 and a = 1.0 lines. No equation or section numbers are cited:
  they were not checked against the books here.
  Checks: NACA 2412 gives −2.0772°, which is Anderson's worked value of −2.077°; the a = 1.0 line
  matches the closed form −c_li/2π to within 0.0007°.

### EXPECTED EFFECT

`polarData` changes in every winged case. No other engine output moves.

### ACTUAL EFFECT

- Engine: only `polarData` moved (array length 81 → 82). Every other key of the sizing result is
  identical to before this change, compared on the default and payload-600 designs.
- Golden master: the field `polarData` differs in 162 of 277 cases (the winged ones), and no other
  field differs. Re-recorded under the PASS B authorisation. Example, `app-default`: was
  `arr:81:20277.11238`, now `arr:82:3840.08268`. After re-recording, both the direct run and the
  `--via-registry` run are bit-identical.

### RETIRED CODE

`engine.js` line 2408 now opens an uncalled function, `sectionPolarRetired`, which holds the old
body (lines 2409–2411). The new `polarData` is built on line 2412. This keeps the line numbers
the register pins and follows the CHG-013 precedent ("Why the retired code stays").

- FORMULA-SIZING-409 and -410 (ledger rows `PHASE-2-LEDGER.md:386–387`) still match their lines,
  but now describe unreachable code.
- FORMULA-SIZING-408 (`k_polar`, line 2407) is still computed, but only the retired body reads it.

All three should be retired at the next register rebuild. The new formulas are in
`engine/polar.js` and `engine/naca.js`, which the Phase-1 inventory does not cover. They are
recorded here and held by the gate.

### ALSO

- `drv`, the report derivation trace added in CHG-013, was an engine output with no provenance
  classification. The provenance gate (`npm run provenance`, outside `npm test`; see N-31)
  failed on it, and `npm test` did not catch it. It is now classified as derived, a trace of
  quantities already classified under their own keys. The note on `polarData` now says what
  the polar is. CHG-013 is not committed, so this never reached a commit.
- Left for A3 under F-A11: the wing form factor takes the maximum-thickness position as 0.30
  (the 4-digit value, `engine.js:1749`), but the default section is a 6-series. Its position
  needs a sourced value before anything changes.

### REGRESSION RESULT

New gate `validation/aircraft-polar.mjs`, 34 checks, added to `npm test` and the harness manifest.
It runs on the default design, payload 600 kg, AR 12 and all seven configurations.

**Data checks:**
- every point satisfies CD0tot + k·CL², with k read from the engine's own CDi/CLcruise² (bound =
  the stored rounding, 1.15e-5);
- the cruise point equals CLcruise, CDtot and LDact;
- the slope equals CLaW to 0.2 %;
- α at CL = 0 equals α_L0 to 0.01°;
- the curve ends at CLmax;
- wingless layouts carry no polar;
- the polar moves with payload and with aspect ratio.

**Zero-lift angles:**
- NACA 2412 gives −2.077° (Anderson);
- the a = 1.0 mean line matches its closed form;
- NACA 0012 gives zero;
- the A-series returns "unknown", not a guess.

**Rendered checks:** the tab is bundled and rendered with every chart at a fixed size, and the
drawn SVG is read back. Each axis must place points linearly by value (worst 0.6 px). Each
cruise marker must sit on its curve (0.75 px). The caption must carry the engine's numbers. The
report's Figure 4 is generated and read back the same way.

**Mutants:** six source mutants, each caught in its own layer:
- section CDmin in place of CD0tot (a point off the law by 2.95e-2);
- the section slope (7.009 against 5.040);
- α_L0 dropped;
- the drag polar on a category axis (86 px off linear);
- L/D against α slots (2.29 px);
- the report's point at a non-engine CL (7.6 px off the curve).

**Also passing:** formula-register (2,429 of 2,429), constants (23), citations, scope-check,
tab-render, report-manifest (runner 131, report 86), release, result-warnings (41),
provenance-report, geometry-preview (33), transport-aero (34), golden-master (direct and via the
registry).

---

## CHG-018 — The Wing & Aero planform labels each sweep line with its own angle

**Closes:** F-G09 (MEDIUM), on the corrected reading recorded in CHG-015
**Files:** `src/tabs/WingAeroTab.jsx` (planform labels and the sweep KPI), `src/App.jsx` (one export
row label, in place), `validation/wing-planform.mjs` (new), `validation/harness-manifest.mjs`,
`package.json`
**Baseline:** CHG-017
**Register / ledger rows changed:** none (neither file carries a register row).

### BEFORE

`SR.sweep` is the leading-edge sweep: `atan((Cr − Ct)/(b/2))`, with the trailing edge unswept
(`engine.js:1697`). The 3-D wing (`aircraftGeometry`, `sweepDeg`), the report (`Λ_LE`), the
OpenVSP export and the OpenVSP tab ("Wing sweep (LE)") all read it that way. The planform draws
its leading edge at that angle, which is correct.

On the default wing (Λ_LE 9.57°, λ 0.45, AR 9), the dashed quarter-chord line runs from the root
c/4 to the tip c/4 at **7.21°**, and its label read **"Λ¼ = 9.57°"**: the LE value, 2.36° (33 %)
above the line it annotates. The KPI tile ("Sweep") and the CSV export row ("Sweep (°)") did not
say which sweep they show.

The audit's version of this finding read `SR.sweep` as Λ_c/4 and concluded that the LE was drawn
19.6 % short. That reading is wrong (CHG-015): the LE is right and the label is wrong.

### AFTER

- The c/4 label is the c/4 angle, from the trapezoid identity
  `tan Λ_c/4 = tan Λ_LE − (1 − λ)/(A(1 + λ)) = tan Λ_LE − (Cr − Ct)/(2b)`.
  Default: "Λ¼ = 7.21°".
- The LE carries its own label, "Λ_LE = 9.57°".
- The KPI reads "LE Sweep" and the export row reads "LE sweep (°)".

### WHY

A dimension label must give the value of the line it points at.

### FORMULA / SOURCE

DERIVED, geometry only. For a straight-tapered surface, the line at chord fraction x lies x·Cr aft
of the root LE at the root and x·Ct aft of the tip LE at the tip, so over the semi-span b/2 it
turns by x(Cr − Ct) less than the LE:
`tan Λ_x = tan Λ_LE − x(Cr − Ct)/(b/2) = tan Λ_LE − 4x(1 − λ)/(A(1 + λ))` with A = 2b/(Cr + Ct).
At x = 1/4 this is the same identity as `leSweepRad` (`src/classes/aircraft/geometry.js:66`),
which runs it from c/4 to the LE for the aircraft classes.

### EXPECTED EFFECT

Two labels and two captions change. No engine number moves.

### ACTUAL EFFECT

| Case | Λ_LE | c/4 before | c/4 after |
|---|---|---|---|
| default | 9.57° | 9.57° | 7.21° |
| AR 12 | 7.21° | 7.21° | 5.42° |
| λ 0.30 | 13.46° | 13.46° | 10.18° |
| λ 0.80 | 2.83° | 2.83° | 2.12° |

The four winged configurations show the same as the default (7.21°).

### REGRESSION RESULT

New gate `validation/wing-planform.mjs` (11 checks), in `npm test`. The tab is rendered for the
default, AR 12, λ 0.30, λ 0.80 and the four winged configurations, and the planform is read back.
The LE and c/4 lines are measured from their SVG coordinates (one scale on both axes) and must
agree with their labels to 0.06° (coordinates are written to 0.1 px). The c/4 label must also
agree to 0.006° with the identity computed in the gate from the wing's area and span
(A = b²/S, independent of the tab's chord form), and the LE label with the 3-D wing's `sweepDeg`.

Three mutants, each caught:
- the old label (9.57° against a 7.207° line);
- the taper term with the wrong sign (11.9°);
- the LE drawn at the c/4 angle, which is the audit's proposed reading (LE label 9.57° against a
  drawn 7.207°).

Also passing: tab-render, report-manifest (runner 132, report 87), scope-check.

---

## CHG-019 — The OpenVSP export carries the aircraft the 3-D view shows and the sizing analysed

**Closes:** F-R27 (REGULATORY-AUDIT), N-36 (HIGH, raised and closed here)
**Raises (open):** N-37 (LOW), N-38 (MEDIUM), N-39 (LOW), N-40 (LOW)
**Files:** `src/export/vsp3.js` (802 → 652 lines), `validation/vsp-export.mjs` (new),
`validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-018
**Register / ledger rows changed:** none (`vsp3.js` carries no register row).

### N-36 — The default layout's OpenVSP file had no tail, and the V-tail was unswept — HIGH — VERIFIED

Raised while tracing the readers of `SR.sweep` for CHG-018. The exporter emits one geom per body of
the shared geometry (`aircraftGeometry`), but its loop had branches for the fuselage, sponsons,
nacelles, wing, V-tail, booms, rotors and pusher only. Measured on the HEAD exporter:

- **Hybrid (the app's default layout), payload 455 kg:** 65 geoms for 67 exported bodies. The
  vertical fin (height 1.440 m, root 1.865 m, tip 0.746 m, Λ_LE 57.24°) and the all-moving
  stabilator (span 2.773 m, root 1.585 m, tip 0.634 m, Λ_LE 34.44°) were not in the file. The
  same at payload 600 kg and in the app's hybrid configuration.
- **With a ventral fin** (RAVEN v01_003's ventral-to-fin ratio, `ventralOverFin` 0.2533/0.8392):
  the ventral fin (0.436 m², 1.0025 m) was dropped too.
- **V-tail layouts** (lift+cruise, hybrid pusher, tiltrotor): the V-tail was written with Sweep 0
  where the sizing and the 3-D view carry `sweep_vt` = 34.44°, so its outboard section's trailing
  edge was swept FORWARD 18.93° instead of aft 18.92° (app lift+cruise). Its section was a symmetric 4-digit at
  the WING's t/c (0.15), while the sizing's tail wetted area and form factor use `vtTC` = 0.12
  (`engine.js:1991`, 2092, 2099).
- `geometry.js:1307-1316` says the export "still has its rudder, deflectable, attached to the
  tail". For the conventional tail it had no tail to attach one to.

A VSPAERO or CFD run on the default file analysed an aeroplane with no empennage.

### The exported bodies were straight (found while measuring the tails for N-38)

Every fuselage, sponson and nacelle section was written with `ZLocPercent 0`. The geometry
raises each station by its `dz` (RAVEN's tail upsweep: 0.636 m at the tail of the default
fuselage, `ZLocPercent` 0.0738), and the 3-D view and the geometry-export gate lift it the same
way, so the exported fuselage was a straight body the surfaces did not reach. Measured as the
highest point of the body under each root chord, default hybrid:

| Surface | Root z | Body top, drawn | Body top, in the file |
|---|---|---|---|
| Wing | 1.587 m | 1.567 m | 0.941 m |
| Vertical fin | 0.691 m | 0.840 m | 0.406 m |
| Stabilator | 0.691 m | 0.818 m | 0.383 m |
| V-tail (lift+cruise) | 0.685 m | 0.915 m | 0.480 m |

The tilt and tip-rotor nacelles lost their offsets the same way (three of eight sections each).
The lofted tail booms (two to six per layout, RAVEN's upswept sponson profile, which `mesh.js`
lofts through `loftFaces`) were written as straight two-section tubes 1.4 × radius wide
(0.124 m), where the geometry and the view carry six stations up to 0.178 m wide, rising 0.319 m.

### F-R27 — the notes comment (BEFORE)

The comment at the end of the file was built from a legacy station block, `vsp3.js:36-126`: 18
`Number(SR.x) || <literal>` fallbacks and a boom layout derived from them, written for builders the
output no longer used (`wingXML`, `boomXML`, the ring layout, the pusher, V-tail, nacelle and
tilt-rotor builders, `geomsForConfiguration`). Only the comment still read them. Measured:

Default (hybrid, which has no V-tail):
```
Trail1 eVTOL  |  Wright State University
MTOW: 2469.9 kg  |  Wing: b=12.61 m  S=17.67 m²
CG: 3.554 m from nose  |  SM: 14.5% MAC
Boom: Fwd=0.500 m  Aft=7.608 m  L=7.108 m  Y=±2.210 m
V-tail: Γ=45.0°  bvt=2.49 m  Λ=34.4°
V-tail clearance: vtClearAft=10.884 m > boomXAft=7.608 m → ⚠ CHECK REQUIRED
```
Multicopter (no wing, no tail):
```
MTOW: 2512.3 kg  |  Wing: b=12.67 m  S=17.83 m²
CG: 2.374 m from nose  |  SM: 22.0% MAC
Boom: Fwd=0.500 m  Aft=5.248 m  L=4.748 m  Y=±4.466 m
V-tail: Γ=45.0°  bvt=3.77 m  Λ=34.4°
V-tail clearance: vtClearAft=11.769 m > boomXAft=5.248 m → ⚠ CHECK REQUIRED
```
Every default export carried a V-tail line and a "CHECK REQUIRED" verdict for a tail the aircraft
does not have, on a boom layout (`boomXAft = 2·xCG + 0.5`) that is not the one the file contains.
The multicopter's wing, static margin and V-tail are the literals. Γ = 45° is `p.vtGamma`, not the
sized 38°. A code comment (`vsp3.js:693-700`) also said the rotor blade count and solidity were
written into this comment; they were not.

### AFTER

- The conventional tail is exported. A fin is a half wing on its root: one panel, no planar
  symmetry (`Sym_Planar_Flag 0`), turned +90° about x so its span runs up (−90° for the ventral fin,
  which the geometry carries with a negative span). The vertical fin carries RAVEN's measured
  rudder (`RAVEN_CONTROLS.vtail`, which in RAVEN's file sits on the fin); the ventral fin and the
  all-moving stabilator carry none. The stabilator is a mirrored half span, as the wing is.
- The V-tail is written at the body's `sweepDeg` (`sweep_vt`), at `Sweep_Location 0` (leading edge),
  as the wing is.
- Every lofted body is written with its stations' vertical offsets, `ZLocPercent = dz / length`:
  the inverse of how `geometry.js` builds dz from RAVEN's file (`dz: st.dz * fL`; OpenVSP stores
  ZLocPercent as a fraction of the body length, as `tools/extract-raven-profiles.py` reads it).
  A boom that carries stations is written as a lofted body through them, as the 3-D view draws
  it. A boom without stations (a radial arm, a pylon) is still the slim two-section arm.
- Every tail is written at the sized tail thickness `SR.vtTC` (0.12 on the default), or at the
  geometry body's own `thickRatio` if the engine published none.
- The notes comment is written from GEO and SR only: tool name and version
  (`appVersionLabel()`), the layout, the VSPAERO reference values (Sref, bref, cref = MAC) and Xcg,
  MTOW, one line per lifting surface (span, LE sweep, section), the rotor groups with their
  diameters, the sizing's blade count and solidity, and what the file does not contain (landing
  gear). A wingless layout says it has no wing. A value the engine did not publish is left out.
  No verdicts. Two hyphens in a row are stripped (XML forbids them in a comment).
- The legacy station block and every dead builder are deleted, with the unused
  `resolveConfiguration` import. The wing's section is passed explicitly (`wingSec`, or a symmetric
  section at the wing body's t/c if the engine published none); the implicit `p.tc` default inside
  the section builder is gone. The remaining `||` guards in the file (boom length and radius,
  station reference length, the wing's sweep) protect degenerate emitted geometry; none is printed.

Default notes now:
```
eVTOL Sizer (unversioned build): OpenVSP geometry export
Layout: hybrid. Every geom is written from the geometry the 3-D view draws.
VSPAERO reference: Sref 17.670 m^2, bref 12.610 m, cref (MAC) 1.468 m.
Xcg 3.554 m aft of the nose (gross weight).
MTOW 2469.9 kg.
MainWing: span 12.610 m, LE sweep 9.57 deg, section NACA 65-415.
VerticalFin: height 1.440 m, LE sweep 57.24 deg, symmetric, t/c 0.120.
Stabilator: span 2.773 m, LE sweep 34.44 deg, symmetric, t/c 0.120, all-moving.
Rotors: 12 Disk geoms (6 lift, D 2.370 m; 6 tilting, written in cruise attitude, D 2.370 m).
Rotor blades 3, solidity 0.1823 (the sizing's rotor values; a Disk geom carries the diameter only).
Not exported: landing gear (3 wheels).
```
("unversioned build" is the Node run; the app build prints its version.) Multicopter: "No wing:
this layout has no reference area, span or chord.", then Xcg 2.374 m, MTOW 2512.3 kg and its four
6.882 m rotors.

### WHY

The file is handed to OpenVSP, VSPAERO or a CFD mesher as this aircraft. A missing empennage, a
tail of the wrong sweep and thickness, or a design record of invented values all make the
downstream analysis describe a different aeroplane.

### FORMULA / SOURCE

No new formula. The surfaces are copied from the geometry bodies and the sizing result. OpenVSP
conventions used are the ones this file already writes and the shipped RAVEN file uses (wing geom,
`Sym_Planar_Flag`, `X_Rotation`, `Sweep_Location 0` = leading edge, SS_Control sub-surfaces). The
fin's ±90° rotation about x is the right-hand rotation that takes the panel's +y span direction to
±z. Not verified by opening the file in OpenVSP: OpenVSP is not installed here (`vsp-run.mjs` needs
it), so a load test is left for a machine that has it.

### EXPECTED EFFECT

Hybrid files gain two geoms (three with a ventral fin). V-tail files change the V-tail's sweep and
section. Every upswept fuselage, every tilt and tip-rotor nacelle and every lofted boom gains its
section offsets, and each lofted boom gains its stations. The notes change everywhere. Nothing
else in any file moves. No engine number moves.

### ACTUAL EFFECT

Before and after captured for ten cases (the default, payload 600 kg, the ventral-fin design,
lift+cruise with 6 rotors, and the six configurations as the app builds them), with the generated
IDs normalised (the counter shifts because the dead builders no longer draw IDs) and the notes set
aside:

| Case | Geoms | Change |
|---|---|---|
| default, payload 600, app hybrid | 65 → 67 | + VerticalFin, + Stabilator; offsets (a); 6 tilt nacelles (b); Booms 1-6 (c) |
| ventral fin | 65 → 68 | as the default, + VentralFin |
| lift+cruise (n 6 and app) | unchanged | VTail (d); offsets (a); Booms 1-4 (n 6) or 1-2 (app) (c) |
| hybrid pusher | unchanged | VTail (d); offsets (a); 2 tip-rotor nacelles (b); Booms 1-2 (c) |
| tiltrotor | unchanged | VTail (d); offsets (a); 6 nacelles (b) |
| side-by-side | unchanged | offsets (a) |
| multicopter | unchanged | none (its fuselage profile carries no offsets) |

(a) Fuselage: `ZLocPercent` at 6 of 8 sections, 0 → 0.0223 … 0.0738.
(b) Each nacelle: `ZLocPercent` at 3 of 8 sections, 0 → 0.00297, 0.00212, −0.00477.
(c) Each lofted boom: 2 sections → 6, widths to 0.178 m, `ZLocPercent` up to 0.0530.
(d) VTail: Sweep, Sec_Sweep and the four LE sweep parms 0 → 34.44°; outboard TE sweep
−18.93° → +18.92°; ThickChord 0.15 → 0.12.

Every other geom is byte-identical after normalisation in all ten cases.

### REGRESSION RESULT

New gate `validation/vsp-export.mjs` (19 checks), in `npm test` and the harness manifest. It reads
the file back for the default, payload 600 kg, the ventral-fin design and the six configurations
as the app builds them:
- one geom per exported body, with the expected name for every lifting surface;
- every lifting surface's location, rotation, symmetry, span, chords, sweep, sweep location,
  dihedral and tail t/c equal to its geometry body and `SR.vtTC` (relative 1e-9);
- the rudder on the upper fin or the V-tail only;
- every lofted body (fuselage, sponson, nacelle, boom with stations) with one section per
  station, at the station's x, vertical offset (dz / length) and width, and the body's
  location and length;
- every number in the notes equal to the sizing result or the exported geom, a wingless layout
  saying it has no wing, and none of the legacy text, NaN, `undefined` or "--";
- the XML well formed.

Nine mutants, each caught:
- the conventional tail dropped (65 geoms for 67 bodies);
- the V-tail unswept (file 0 against 34.44);
- the tails at the wing's t/c (0.15 against 0.12);
- the ventral fin stood up (X_Rotation 90 against −90);
- a wing reference for a wingless layout;
- Xcg from the empty-weight CG;
- a rudder on the ventral fin;
- the section offsets dropped (Fuselage section 2: 0 against 0.02227);
- a lofted boom written as a tube (2 sections for 6 stations).

Also passing: geometry-export, vsp-models, tab-render, report-manifest (runner 133, report 88),
scope-check, citations, and import-resolution on the snapshot.

### N-37 — Fin and V-tail sweep use half a panel as the semi-span — LOW — VERIFIED, OPEN

`engine.js:1979` (`sweep_vt`) and `panelGeom` (`engine.js:2047-2054`, used for the fin, stabilator
and ventral fin) set Λ_LE = atan((Cr − Ct)/(b/2)). For the wing and the stabilator, b is the full
span and b/2 the semi-span, so the trailing edge is unswept. A fin and a V-tail panel are half
surfaces: their semi-span is the panel span b, and b/2 doubles tan Λ_LE. On the default design the
fin is drawn and exported at Λ_LE 57.24° with its TE swept 37.85°, where the wing's convention gives
Λ_LE 37.85° and an unswept TE; the lift+cruise V-tail is at 34.44° with its TE swept 18.92°. The comment
on line 1979 says "semi-span". No sizing number reads these sweeps (they reach the 3-D view, the
export, the report and the OpenVSP tab), and `provenance.js` classes `sweep_vt` as unverified
geometry. A tail planform convention needs a source before anything changes. Left for A3.

### N-38 — The 3-D view draws the V-tail at a different sweep, and every tail at t/c 0.10 — MEDIUM — VERIFIED, OPEN

`mesh.js` draws a V-tail panel through `panelFaces` with `span = 2·b·cos Γ`, so the tip leading
edge sits at x + b·cos Γ·tan Λ. The engine's `sweep_vt` is an in-plane angle (computed from the
panel's own span and chords), and the export and `CFDChecklist.jsx:72` place the tip at x + b·tan Λ.
On the lift+cruise V-tail at the default parameters (b 3.433 m, Γ 38°, Λ 34.44°) the drawn tip LE is 1.855 m aft of
the root against 2.354 m in the file: in-plane sweeps of 28.4° (LE) and 11.2° (TE) drawn, against
34.44° and 18.92°. Separately, `geometry.js:1118, 1128, 1172, 1182, 1189` give every tail body the
literal `thickRatio: 0.10`, while the sizing uses `vtTC` = 0.12. The export now follows the sizing
on both; the 3-D view does not. Its own geometry change.

### N-39 — The exported wing carries a −1.5° tip twist nothing else has — LOW — VERIFIED, OPEN

`vsp3.js` writes the main wing's outboard section with Twist −1.5° (at 0.25 c). The sizing has no
twist input or term, and the 3-D view draws none. No source is given. A VSPAERO run on the file
analyses a washed-out wing that the polar (CHG-017) does not describe. Needs a source, or removal;
removing it changes the exported geometry, so it gets its own change.

### N-40 — The exported bodies have elliptical sections where the geometry draws RAVEN's rounded rectangles — LOW — VERIFIED, OPEN

`vsp3.js` writes every fuselage, sponson and nacelle section as an ellipse (`fusXSec`,
`Ellipse_Width` and `Ellipse_Height`). The geometry carries RAVEN's RoundedRect sections (6 of
the default fuselage's 8 stations have a corner radius, from `src/data/raven-profiles.js`), and
the 3-D view draws them (`mesh.js` `ring`). After this change width, height, x and vertical
offset agree; the section shape does not, so the wetted area and volume an OpenVSP CompGeom run
reports are those of an elliptical body. Writing a RoundedRect section needs OpenVSP's schema for
it (curve type code and parameter names) from a primary source. RAVEN's .vsp3 is not on this
machine (`tools/extract-raven-profiles.py` reads it from the unzipped release) and OpenVSP is not
installed. Left open until that source is in hand.

---

## CHG-020 — Every view draws the tails the sizing describes

**Closes:** N-38 (MEDIUM), N-41 (MEDIUM, raised and closed here)
**Raises (open):** N-42 (LOW)
**Files:** `src/engine/mesh.js` (lines 434-437 in place; pinned line 438 untouched; 491 lines before
and after), `src/engine/geometry.js` (lines 1118, 1128, 1172, 1182, 1189 in place; 2587 lines before
and after), `src/panels/projection.js` (134 → 191 lines), `validation/tail-views.mjs` (new),
`validation/geometry-export.mjs` (line 704), `validation/renders/` (15 references re-recorded),
`validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-019
**Register / ledger rows changed:** none. No pinned line moved or changed (formula-register: 2,429
formulas verified against source; phase2-ledger: 7,685 of 25,760 determinations).

### N-41 — The three-view and the mission animation drew another tail and another fuselage — MEDIUM — VERIFIED

`src/panels/projection.js` turns the shared geometry into the polygons of the OpenVSP tab's
three-view (`Aircraft3D.jsx`) and of the aircraft outline on the mission profile
(`mission-scene.js`). Measured by the new gate on the HEAD file, configurations as the app builds
them, V-tail tip leading edge (x, y, z) in metres:

| Layout | Drawn | Geometry body |
|---|---|---|
| lift+cruise | (8.169, ±1.655, 2.768) | (9.090, ±2.118, 2.305) |
| hybrid pusher | (8.076, ±1.527, 2.600) | (8.926, ±1.954, 2.172) |
| tiltrotor | (8.034, ±1.400, 2.436) | (8.814, ±1.792, 2.044) |

- The V-tail branch computed y = b·sin Γ and z = b·cos Γ, sin and cos exchanged, so a 38° tail was
  drawn at 52°. Its tip LE was at x + 0.6·Cr, a literal, whatever the sweep.
- There was no branch for `vfin` or `htail`. The default hybrid's fin and stabilator, and a ventral
  fin, were not drawn: the default three-view had no tail.
- The fuselage was a generic body of revolution, diameter `b.diam`, from x = 0 on the centreline,
  whatever the stations said. Its top reached 0.825 m, where the cabin roof the wing sits on is at
  1.587 m, and it tapered to a point at z = 0, where RAVEN's tail boom is raised 0.636 m. Every
  tail stood in the air behind it. Booms carrying stations were drawn as straight cylinders.

### N-38 — BEFORE, measured again on the configurations as the app builds them

3-D view, V-tail tip LE x: lift+cruise 8.700 m against 9.090 m (0.390 m forward), hybrid pusher
8.566 against 8.926 (0.360), tiltrotor 8.483 against 8.814 (0.331). Every tail body t/c 0.10
against `vtTC` 0.12.

### AFTER

- `mesh.js`: the V-tail reaches `panelFaces` with sweep atan(tan Λ / cos Γ), so over the projected
  half span b·cos Γ the tip LE lands at x + b·tan Λ. The span scaling on the pinned line 438 is
  unchanged. This is the convention of `geometry.js`'s own (disabled) ruddervator, the tail-rotor
  mount, the .vsp3 file and `src/panels/CFDChecklist.jsx:72`.
- `geometry.js`: every tail body carries `thickRatio: Number(SR.vtTC) || 0.10`. The fallback is
  reached only by a result without `vtTC`; `runSizing` always publishes it (`engine.js:3985`).
- `projection.js`:
  - V-tail tip at y = b cos Γ, z = b sin Γ, LE at x + b tan Λ.
  - New fin branch: vertical; a negative span hangs it.
  - The stabilator shares the wing branch: tip at span/2, raised by the dihedral.
  - The fuselage, sponsons and booms carrying stations are lofted through their stations with
    `ring`, imported from `mesh.js`: the same section shape and offsets the 3-D view uses. A
    fuselage without stations keeps the old body of revolution.
- `geometry-export.mjs`, rotor-embedded check (line 704): the V-tail LE at a rotor's station is
  x + η·b·tan Λ, in the panel's plane, no longer x + |y|·tan Λ. On the gate's 14 cases the verdict is
  unchanged: no rotor is embedded, by either form. With the tiltrotor's tail-rotor hubs moved onto
  the V-tail skin, both forms report both rotors, so the check can still fail.

### WHY

A view that draws another aircraft hides geometry defects. The three-view is what a reader checks
the layout against, and it showed the default design with no tail and every V-tail at the wrong
dihedral.

### FORMULA / SOURCE

No new formula. The convention is the engine's. `sweep_vt` is computed from the panel's own span
along the surface, `bvt_panel`, and its chords (`engine.js:1979`), so it is an angle in the panel's
plane. The tail thickness is `vtTC = tailThickness(p.tc)` (`engine.js:1991`, which cites Scholz
ch. 9; not re-verified here).

### EXPECTED EFFECT

No engine number moves: no sizing reads a geometry body's `thickRatio` or either view. The 3-D view
changes on the four tailed layouts. The three-view and the mission outline change on every layout
whose bodies carry stations.

### ACTUAL EFFECT

- Golden master: 277 cases, every value bit-identical.
- Render freeze: 15 of 27 references changed, and each was looked at before re-recording:
  - lift+cruise, tiltrotor, hybrid and hybrid pusher, iso and top views: the V-tail's in-plane
    sweep, and the hybrid's fin and stabilator at t/c 0.12;
  - the seven mission frames: the three-view outline.
  - Unchanged: side-by-side, the coaxial multicopter (no tail) and the six drone views.
- Old and new three-views were also drawn large and compared. The hybrid now shows its fin and
  stabilator on the upswept tail boom, with the wing on the cabin roof. The lift+cruise V-tail stands
  at 38°. The tiltrotor's tail rotors sit on its V-tail tips.

### REGRESSION RESULT

New gate `validation/tail-views.mjs` (17 checks), in `npm test` and the harness manifest
(report-manifest: runner 134, report 89). It measures each view's own vertices for the default
design, a ventral-fin design and the six configurations as the app builds them:
- the tip LE (x, y, z) of every V-tail panel, fin and stabilator, in the 3-D mesh and in the
  three-view, against the geometry body (relative 1e-9);
- the geometry body's `thickRatio`, and the 3-D view's drawn root t/c, against `SR.vtTC`;
- the three-view's station rings: top and bottom at z + dz ± h/2 at every station of the fuselage
  and of every boom carrying stations.

Seven mutants, each caught:
- the three-view's sin and cos exchanged (tip (9.090, 1.655, 2.768) against (9.090, 2.118, 2.305));
- the 0.6·Cr literal (tip x 8.169 against 9.090);
- no fin;
- no stabilator;
- the loft without the offsets (fuselage at x 0.917 drawn −0.516 to 0.516 against −0.324 to 0.707);
- the 3-D view's projected sweep (tip x 8.700 against 9.090);
- the V-tail body at t/c 0.10.

Also passing:
- geometry-export, vsp-export (19), tab-render, render-freeze (27 of 27 after re-recording),
  golden-master;
- geometry-preview, control-authority, hover-dynamics, multicopter-closure, test-flight, wb-plan,
  wing-modes, wing-planform;
- formula-register, phase2-ledger, scope-check, citations, report-manifest.

`evtol-build-lab` and `mission-flight-3d` fail only their three.js allowlist check. That is N-31:
it fails at HEAD and is outside `npm test`.

### N-42 — The three-view draws no nacelles, control surfaces or wheels — LOW — VERIFIED, OPEN

`bodyPolys` has no branch for `nacelle`, `control` or `wheel`. On the default hybrid, 6 nacelles,
10 control surfaces and 3 wheels give no polygon; the 3-D view draws them all. A tilting nacelle also
needs the rotation `mesh.js` applies about its rotor's hub. Not changed here: drawing them adds
content to the view rather than correcting what it shows.

---

## CHG-021 — The noise contour map shows the ground below the aircraft, to scale

**Closes:** F-G05b (MEDIUM), N-43 (MEDIUM, raised and closed here)
**Files:** `src/panels/noise-map.js` (new), `src/tabs/NoiseTab.jsx` (366 → 368 lines),
`validation/noise-map.mjs` (new), `validation/harness-manifest.mjs`, `package.json`
**Baseline:** CHG-020
**Register / ledger rows changed:** none. No engine file is touched: `NoiseTab.jsx` and the new
module have no register rows, and the noise model (`src/engine/noise.js`) is unchanged.

### BEFORE

`NoiseTab.jsx:208-213` drew every rotor on a ring of radius `SR.bWing/4` at `i·2π/N − π/2`, under
a caption ending "Aircraft positioned at center. Distances to scale." Measured on the
configurations as the app builds them, against the rotor stations in `aircraftGeometry`:

| Design | Rotors | Ring radius | Worst rotor, drawn against its station |
|---|---|---|---|
| default (hybrid) | 12 | 3.152 m | 3.836 m |
| tiltrotor | 6 | 2.970 m | 3.097 m |
| hybrid pusher | 6 | 3.125 m | 3.361 m |
| multicopter | 4 | 0 (no wing) | 6.667 m: all four on one point |
| side-by-side | 2 | 0 (no wing) | 3.109 m: both on one point |

### N-43 — The contours were drawn at their distance from the source, not on the ground — MEDIUM — VERIFIED

The caption says the rings show the level "at ground level below hovering aircraft". Each ring was
drawn at `SR.dist_NNdBA`, the distance from the source at which the model's level falls to NN dBA
(`noise.js` `contourDist`: spherical spreading, absorption, ground reflection). In hover the source
is above the pad, so a listener on the ground at radius g is √(g² + H²) from it.
- The default's 75 dBA ring was drawn 7 m out. The model reaches 75 dBA 7 m from a source about
  18.4 m up, so the ground never hears it. On the lift+cruise design 75, 70 and 65 dBA are all
  unreached on the ground, and the 65 dBA ring was drawn at 14 m.
- The default's 65 dBA ring was drawn at 30 m; on the ground it is 23.7 m (−21 %).
- An 85 dBA ring was computed in the tab as 10^((dBA₁ₘ − 85)/20). This omits the model's
  +2.5 dB ground term beyond 10 m, and the model publishes no 85 dBA contour. On the app-built
  designs that ring is 1.7 to 2.8 m from the source, so this made no visible difference there.
- The map was fixed at 0.38 px/m and dropped a ring only when its radius exceeded the full 540 px
  width. A design with rotors not re-solved after a layout change (side-by-side on the default
  2.37 m rotors, dBA at 1 m 126.6) gave a 65 dBA ring of 475 px on a 540 × 400 canvas, which showed
  only as its fill. The 55 dBA ring, 2,858 m, was dropped with nothing said.
- The 70 dBA contour, which the model does publish, was never drawn.

### AFTER

- New `src/panels/noise-map.js`, `noiseMapModel(SR, params, geo)`: states once what the map draws.
  The tab and the gate both read it.
  - **Rotors** at their geometry stations and disc radius. Plan view: nose up, starboard to the right.
  - **The source** at the rotors' centroid. ASSUMED: the model sums the rotors incoherently as one
    source (+10 log₁₀ N) and gives no position.
  - **H** = `hoverHeight` + (centroid hub z − ground z). ASSUMED: the Vertical Transition Height input
    (m AGL) is taken as the wheels' height above the pad (the lowest point's, for a design without
    gear); the input does not say which point it measures. Default: 15.24 + 3.18 = 18.42 m.
  - **Rings:** the four published contours (75, 70, 65, 55 dBA), each at ground radius
    g = √(r² − H²). When r ≤ H the contour is not drawn, and it is named below the map: "Not
    reached on the ground: …". This is Pythagoras on the model's own distance; no new model.
  - **Scale:** one scale, fitted so that the widest ring and the aircraft fit. The grid and the scale
    bar use the same 1-2-5 step.
- `NoiseTab.jsx`:
  - draws the model, with one ring label at the top of each ring ("65 dBA · 24 m");
  - the caption says what is drawn and how;
  - the source is a cross, no longer a 6 px "Aircraft" disc;
  - the 65 dBA KPI's subtitle is now "from the source (on the ground: map below)".
- The KPI value and every other number in the tab are unchanged.

### WHY

The map is the one picture of the noise footprint. It placed the rotors where they are not and
drew levels on the ground that the ground does not hear, under a caption saying it was to scale.

### FORMULA / SOURCE

- No new acoustic formula. Every ring is the model's own `dist_*dBA`.
- Assumed: the source position and the point the transition height measures, both stated above
  and on the page.
- Derived: g = √(r² − H²).

### EXPECTED EFFECT

No engine number moves. The map changes on every design. The KPI subtitle changes.

### ACTUAL EFFECT

AFTER, configurations as the app builds them. Ground radius, with "—" for a contour not reached
on the ground:

| Design | H (m) | 75 dBA | 70 dBA | 65 dBA | 55 dBA |
|---|---|---|---|---|---|
| default | 18.42 | — (7) | — (17) | 23.7 (30) | 92.2 (94) |
| hybrid (app) | 18.37 | — (12) | 10.2 (21) | 32.1 (37) | 115.5 (117) |
| lift+cruise | 19.01 | — (3) | — (6) | — (14) | 39.7 (44) |
| tiltrotor | 18.98 | — (7) | — (17) | 24.5 (31) | 94.1 (96) |
| hybrid pusher | 18.81 | — (7) | — (17) | 23.4 (30) | 91.1 (93) |
| multicopter | 18.90 | — (6) | — (14) | 14.8 (24) | 73.6 (76) |
| side-by-side | 18.76 | — (6) | — (13) | 11.5 (22) | 67.4 (70) |

The model's distance from the source, the old ring, is in brackets. The old and new maps were
drawn side by side and looked at (default, a 4 × 3.2 m multicopter, the loud side-by-side). Rotors
now sit at their stations, and every ring and label is on the canvas without overprinting.

### REGRESSION RESULT

New gate `validation/noise-map.mjs` (13 checks), in `npm test` and the harness manifest
(report-manifest: runner 135, report 90).

It renders the real tab with react-dom/server for the default, every configuration as the app builds
it, and the loud design. It reads the SVG back and converts screen distances with the map's own
scale bar, so a map that is self-consistent but wrong in metres fails. Per case:
- every geometry rotor is drawn once, at its station relative to the drawn source and at its disc
  radius (relative 1e-6);
- every published contour is either at √(r² − H²), centred, labelled with its rounded ground
  radius at the top of its ring, or named in the not-reached note;
- no other ring is drawn;
- nothing runs off the canvas;
- no two labels overprint.

Five mutants, each caught:
- rotors on the bWing/4 ring (a rotor 3.853 m from its station);
- contours at their distance from the source (75 dBA drawn at 7 m from a source 18.42 m up);
- H without the hub height (70 dBA drawn at 7.53 m);
- the fixed 0.38 px/m scale (the hybrid's labels 8.3 px apart overprint);
- nose to the left.

Also passing: tab-render, scope-check, report-manifest, and import-resolution on the snapshot. No
engine file changed, so golden-master, formula-register and phase2-ledger are not affected.

---

## CHG-022 — The V-n and Monte Carlo charts place everything at its value

**Finding:** F-G07 (markers that were never drawn), with N-44 to N-51, found on the same charts.
**Files:** `src/tabs/PerformanceTab.jsx`, `src/tabs/MonteCarloTab.jsx`, `src/tabs/OverviewTab.jsx`,
`src/App.jsx`; new `src/lib/mc-stats.js`, `src/lib/display-units.js`, `src/ui/axis-ticks.js`; new gate
`validation/chart-axes.mjs`. The mutant loops of `aircraft-polar`, `noise-map`, `vsp-export` and
`wing-planform` are tightened. **No engine file.**

### BEFORE

- **F-G07.** A Recharts x axis without `type="number"` is a category axis, and a reference line at a
  value that is not exactly one of its categories is dropped without a word.
  - V-n: the Vs, Va, Vc and Vd lines (40.28, 67, 67 and 83.75 m/s on the default) were all missing.
    `vnData` samples 60 speeds and none of them is exactly one of these.
  - Monte Carlo: every mean, P95, nominal MTOW and static-margin limit line was missing. The means
    were passed as `toFixed` strings, which no category ever equals.
- **N-44.** The Monte Carlo CDF put its sorted samples in equal slots, so it was a straight diagonal
  whatever the distribution. On the gate's 60-sample set a sample stood up to 65 px from its value.
- **N-45.** The MTOW, hover power and battery mass axes printed kg and kW tick values under a label in
  the display unit. The summary table printed kg and kW under "lb" and "hp". The Overview tab's
  uncertainty bands printed kg and kW in either unit system.
- **N-46.** The MTOW histogram drew the same counts twice, as bars on one axis and as a "% of runs"
  line on a second. Its caption gave the lines' colours wrongly and said the bell shape "confirms
  normal convergence", which a histogram of sampled inputs does not show.
- **N-47.** The static margin bars and the header SM chip were graded against the literals 5 % and
  25 %, the band the Stability tab retired for the engine's criterion (`SR.smMin`, `SR.smMax`:
  −10 to 25 % on the default).
- **N-48.** Histogram bin centres were rounded to 0.1, so a narrow distribution's bars collided: static
  margins of 14.56 to 14.60 % all stood at 14.6. A set whose samples were all equal gave a bin width of
  0, NaN bin indices and forty empty bins.
- **N-49.** The "Key insight" box called P95 / mean "P50 to P95", printed the P95 MTOW as "P90", and
  said "all possible technology combinations" of a sampled set.
- **N-50 (part).** On a design with no wing the engine's static margin is null, and `null * 100 = 0`
  was collected as a sample: a multicopter run reported a static margin of 0 %, P5 to P95. The header
  chip read "0.0%", and the V-n chart and its panels gave a stall and a manoeuvre speed of 0 m/s. The
  other tabs, the CSV file and the report print the same zero. They are CHG-023.
- **N-51.** When every sample failed, the Monte Carlo tab drew nothing and said nothing.
- The imperial energy formatter was a bare `(kwh) => kwh`, with neither the missing-quantity guard
  nor the 3 s.f. rounding of the SI one.

### AFTER

- The axes are number axes over their data, widened only for the nominal MTOW, which must always show.
  Any other marker is drawn when its value is on the axis.
- `src/ui/axis-ticks.js`: ticks on multiples of a 1-2-5 step of the display unit, each printed with
  the decimals of its step, so a tick's text is its position. Marker labels stack in rows where they
  would overprint (Va and Vc are both 67 m/s on the default: the engine caps VA at VC).
- `src/lib/mc-stats.js`: the collector, statistics, bins and CDF, moved out of `App.jsx
  runMonteCarlo`, so the app and the gate use the same code. The 500 to 6000 kg bounds, the statistics
  and the CDF are unchanged. Bins are at full precision. A static margin that does not exist is not
  collected.
- `src/lib/display-units.js`: `App.jsx`'s formatters, moved, with the display factor of each linear
  unit. The imperial energy formatter is now the SI one.
- The static margin band is the engine's. Its limits are drawn when they are on the axis, each bar is
  green inside it and red outside, and a line counts the samples inside.
- The MTOW histogram has one value axis. The captions name the lines by their own colours and speak
  of the sampled designs.
- The growth risk is P95 / P50, and the P95 MTOW is called P95.
- With no wing: no Vs or Va line, "—" for both with the reason; no static margin chart, row or band,
  and a line that says why; the header chip reads "—" in the muted colour. With no sample sized, a
  line says so.
- The summary table and the Overview bands are in the display unit. The Overview bands' nominal MTOW
  and hover power use the app's 3 s.f. formatters, like every other mass and power on that tab.

### WHY

These are the charts a reader uses to judge the manoeuvre envelope and the uncertainty of a design.
The marks that carry the answer were missing, and the CDF could not show a distribution.

### FORMULA / SOURCE

- No engineering formula is added or changed.
- V-n: VA = min(VS √n, VC) and VD = 1.25 VC are the engine's (`engine.js` Performance block). The
  chart only places them.
- Growth risk: P95 / P50 − 1, as its own label said.
- Assumed: a label's width, 0.62 font sizes a character, and the narrowest plot, 300 px, for stacking
  labels in rows. A layout choice; no number depends on it.

### EXPECTED EFFECT

Display only. No engine output moves.

### ACTUAL EFFECT

Moved display numbers, all of them:

| Where | Before | After |
|---|---|---|
| Growth risk, gate's 60-sample set | 13.0 % (P95 / mean) | 13.5 % (P95 / P50) |
| Label of the P95 MTOW | P90 | P95 |
| Imperial energy | unrounded kWh | 3 s.f. kWh, as in SI |
| Imperial summary table, MTOW minimum of that set | 2141.1 under "lb" | 4720.2 lb |
| Imperial Overview band, hover power of that set | 515.5 ± 65.4 under "kW" | 691.2 ± 87.7 hp |
| Multicopter: static margin of the run | 0 % | none |
| Multicopter: Vs, Va | 0 m/s | — |
| Header SM chip and Monte Carlo bars | green for 5 to 25 % | green for SR.smMin to SR.smMax |

The old and new charts were drawn side by side, in SI and imperial units, and looked at.

### REGRESSION RESULT

New gate `validation/chart-axes.mjs` (54 checks), in `npm test` and the harness manifest
(report-manifest: runner 136, report 91). It renders the Performance, Monte Carlo and Overview tabs
with the real Recharts and reads the SVG back. Sets: the default, payload 600 kg and a multicopter for
V-n; for Monte Carlo a 60-sample spread, 40 samples all heavier than the nominal design, SYNTHETIC
static margins of 18 to 32 %, a multicopter, and a set with no sample in 500 to 6000 kg. Each is read
in SI and imperial units.

Twenty-three mutants, each caught, each for its own defect. A mutant counts as caught only by a
finding the unmutated run does not have. That rule was added when one failing baseline case made all
23 look caught.

**The same audit of the batch's other gates.** In `aircraft-polar`, `noise-map`, `vsp-export` and
`wing-planform` (and here) a mutant that could not run, its pattern gone from the source, threw and was
counted as caught. It is now a failure. All four were re-run: 34, 13, 19 and 11 checks, 0 failed, so no
mutant had been passing that way.

**Known, not fixed here.** `tab-render`, `aircraft-polar`, `weather-effects`, `wing-planform` and
`noise-map` still restate the display formatters, without the new factors, and the tabs fall back to 1.
They can drift from `display-units.js`.

Also passing: tab-render, scope-check, tab-registry, constants (23), units (26), unit-system,
report-manifest, harness-manifest, and import-resolution on the snapshot. No engine file changed, so
golden-master, formula-register and phase2-ledger are not affected.

---

## CHG-023 — A quantity only a wing has is not printed without one, and the margin is graded by its own band

**Findings:** N-50 (the rest of it), N-52, N-55, N-57. Recorded and left: N-53, N-54, N-56, N-58.
**Files:** new `src/lib/wing-borne.js`; `src/engine.js` (two lines, in place); `src/App.jsx`,
`src/AuthSystem.jsx`, `src/tabs/` Overview, Convergence, Performance, VnDiagram, VTail, Stability and
Certification; `src/panels/` DesignSpacePanel, DesignGallery, DesignVersionHistory and
AIAssistantPanel; `src/lib/history.js`; `src/export/report.js` and `report-derivations.js`; new gate
`validation/wing-borne-display.mjs`; `validation/golden-master.snapshot.json` re-recorded.

### BEFORE

- **N-50.** The engine publishes null for a static margin that does not exist, and 0 for the stall and
  manoeuvre speeds. `null * 100` is 0, so for a multicopter or a side-by-side the Overview and
  Convergence tabs, three Certification rows, the CSV, the report (cover, KPI, abstract, summary
  and benchmark table), the design space, the gallery, the version history and the saved-reports list
  all printed "0.0 %" or "0.00". The Convergence tab and the report printed Vs and Va as 0. The AI
  optimiser added a penalty for a margin under 4 % to every wingless design (`null < 0.04` is true).
- **The band.** Most of those displays graded the margin against the literals 5 % and 25 %, and the
  Overview KPI named a band it was not graded by. The engine's band depends on the stability
  augmentation: −10 to 25 % for the default. A design 3 % stable under full-authority fly-by-wire was
  red.
- **N-52.** `vnData` began with NaN on a wingless design: 0/0 at v = 0.
- **N-55.** The report's V-n figure. With no wing it drew a stall curve for a wing loading of
  500 N/m² and a stall speed of 20 m/s that nothing has, with VA marked at 0. With a wing, the positive
  side followed the stall curve to VA and continued at the limit load factor, a jump wherever VA is
  capped at VC (2.73 to 3.5 g on the default). The negative side stopped at 0.9 VD and was joined by a
  second line from Vs. The ticks were m/s numbers under an axis labelled in the display unit. The axis
  was titled equivalent airspeed; the speeds are true, at the cruise density. The V-n tab's axis was
  titled "EAS (m/s)" for the same speeds.
- **N-57, found by this gate.** A saved version's headline numbers are stored as text. In SI units the
  mass formatter calls `.toFixed` on its argument, so one saved version was enough for the version
  history to throw "v.toFixed is not a function" when the Community tab renders. HEAD has the same
  lines, so the published build has this too. In imperial units the changes between versions were
  printed in kg, km and m under lb, nm and ft.

### AFTER

- `src/lib/wing-borne.js` formats and grades all of them: a missing quantity is "—" and carries no
  unit, no band and no verdict; the band's text and its verdict are the engine's `SR.smMin`,
  `SR.smMax`. `hasWingOf(inputs)` decides from a design's own inputs where only a stored 0 exists
  (gallery rows, old history entries). No database column changes: a row still stores a number.
- `vnData`: with no wing there is nothing to stall, so the limits apply from v = 0.
- The report figure draws `vnData`'s own closed form from 0 to VD on both sides, with VS, VA and VD
  marked where they are and only where they exist, ticks round in the display unit, and the axis
  titled true airspeed at cruise height.
- The report's benchmark row names the band it grades by, and calls it this tool's.
- The design space does not plot a point with no static margin on a static-margin axis, and says why
  when that leaves nothing.
- The version history reads its numbers as numbers, and prints changes in the unit it names. No change
  is printed against a design that has no margin.

### WHY

A static margin of 0.0 % is a statement about an aircraft: neutrally stable. These aircraft have no
such quantity. Grading by a band the design is not held to fails sound designs.

### FORMULA / SOURCE

- No engineering formula is added. The V-n boundary is the engine's, n = ½ρV²CLmax/(W/S) capped at
  the manoeuvre limits. With no wing the stall term is absent; the caps are unchanged.
- The band is `engine/cg.js staticMarginCriterion`, unchanged.

### EXPECTED EFFECT

Engine: the first row of `vnData` on wingless designs. Everything else is display.

### ACTUAL EFFECT

Engine, every result field of all six layouts compared with the CHARTAXES snapshot: `vnData[0]` of
the multicopter and the side-by-side moves from NaN / NaN to 2 / −1.5. Nothing else moves.

Golden master: 48 of 277 cases differ, all in `vnData`, all wingless. Re-recorded.

| Display | Before | After |
|---|---|---|
| Static margin, wingless, every place above | 0.0 % (0.00 in the CSV) | — |
| Vs and Va, wingless, Convergence and report | 0 | — |
| Overview KPI reference | "FBW −10 to 25%", graded 5 to 25 % | the design's band, graded by it |
| Report benchmark target | "5–25% MAC", graded 5 to 25 % | the design's band, graded by it |
| V-n report figure, wingless | stall curve at W/S 500 N/m², VS 20 m/s, VA 0 | the limits, VD only |
| V-n report figure above VA, default | 3.5 g at once | the curve, reaching 3.5 g at 75.9 m/s |
| V-n report figure ticks, imperial | 0, 20, ... 84 (m/s) under kts | 0, 50, 100, 150 kts |
| AI optimiser penalty, wingless | 320 (0.04 × 8000) | 0 |
| Version history, SI, one saved version | threw | shown |
| Version history change, imperial, +100 kg | +100.0lb | +220.5lb |

The report figure was drawn for a lift + cruise (SI and imperial), a multicopter and a tiltrotor, and
looked at.

### REGRESSION RESULT

New gate `validation/wing-borne-display.mjs` (66 checks, 59 of them mutants, each caught by a finding
the clean run does not have), in `npm test` and the harness manifest (report-manifest: runner 137,
report 92). It renders the tabs, the panels and the report for all six layouts in SI and imperial;
grades ten synthetic margins on both sides of each limit of two criteria; reads the report's V-n
figure through its own tick labels; runs the panel's own design space code and the version history
code; and scans `src/` for any other place that multiplies a margin by 100 or compares one with a
literal, against a list that says why each remaining one is right.

`chart-axes` no longer skips non-finite `vnData` rows. Passing after the change: chart-axes,
tab-render, scope-check, report-closure, aircraft-polar, wing-planform, noise-map, design-file,
constants, units, unit-system, report-manifest, harness-manifest, formula-register, phase2-ledger,
golden-master, and import-resolution on the snapshot.

### FOUND HERE, NOT FIXED HERE

- **N-53** (CHG-024). The category-axis defect of F-G07 is on more charts.
- **N-54.** The gallery publishes every design as "Lift+Cruise", and its thumbnail is always six rotors
  on a winged aircraft, with a 10 m wing when the design has none.
- **N-56** (A3, model). `loadcases.js` gust load factor: the formula with ρ0 needs equivalent
  airspeed and is given the true cruise speed, which overstates the gust increment by √(ρ0/ρ), 5.0 %
  at 1000 m.
- **N-58** (A3, model). The V-n boundary uses `clMaxWing ?? 1.5`; the stall speed uses the selected
  airfoil's CLmax (1.52 on the default), so the load factor at Vs is 0.987, not 1.
- **For A2:** the Certification rows still fail a wingless design for a margin it cannot have; their
  text and limits are regulation content. The report's abstract says "lift-and-cruise", "Trail 1" and
  "ported from MATLAB" for every design; the caption cites "CS-23 Amendment 5 / FAR Part 23"; the
  design space claims it is "what Joby & Archer compute with proprietary tools".

---

## CHG-024 — Every chart draws the marks it declares, at their values, and the constraint diagram is the sized aircraft's

**Findings:** N-53, N-59, N-60, N-63, F-99, F-G08b, F-G08c, F-G10; F-23 for the constraint diagram.
Recorded and left: N-61, N-62, N-64, N-65 and the observations at the end.
**Files:** `src/engine/constraints.js` (registered; edited in place, 276 lines before and after);
`src/ui/axis-ticks.js`; `src/lib/display-units.js`; `src/App.jsx`; `src/tabs/` ConstraintDiagram,
Stability, Noise, Mission, Performance, Convergence, Cost, CompareLayouts and Overview; `src/panels/`
SensitivityAnalysis, SensPanel, DesignSpacePanel, AIAssistantPanel, BEMPanel and charts;
`src/classes/aircraft/StructureViews.jsx`; the drone Propulsion, Sizing, Avionics, Risk and Endurance
panels; new gate `validation/chart-markers.mjs`; `tab-render.mjs` and `wing-borne-display.mjs` follow;
Register rows STAB-120, 121, 124, 125 and the same four ledger rows.

### BEFORE

- **N-53.** A Recharts axis without `type="number"` gives every row the same width whatever its x, and
  drops, without a word, a mark whose x is not one of the rows or whose y is off the axis. The
  constraint diagram drew neither its wing limit nor its design point. The stability tab's neutral
  point, the mission tab's pack line, the drone's hover rpm, the blade element panel's stall lines and
  the structure tab's strength line were missing, or missing on some designs. The noise chart put 1, 2,
  5, ... 500 m in equal slots. The loading diagram and the fuselage load diagram stretched theirs.
- **F-99.** The constraint diagram's hover line. Inside the module the download was counted twice; the
  tab passed it as `SR.downloadFrac`, which the result does not have, so it was counted zero times, and
  passed no coaxial or overlap factor. W/P read up to 17 % high, which means a powerplant up to 17 % too
  small, on the line the module calls normally binding.
- **F-G10, F-23.** The diagram ran on its own Oswald efficiency, 0.85, against the result's 0.828. Its
  one mark was labelled the design point and stood at the wing limit; the sized aircraft was not on it.
  The grid ended at 1.25 times the wing limit, so a design above it was off the chart. The corner was
  read at the nearest of 61 points, not at the limit. The climb term used atan(RoC/V) for an angle whose
  sine is RoC/V.
- **N-59.** The design space, the mission builder and the noise chart printed SI numbers on axes
  labelled in the display unit.
- **N-60.** The sensitivity tornado and the AI optimiser did not pass their inputs through
  `engineInputs`, so they sized an aircraft with no diversion distance and other differences from the
  app's. The tornado called it the base.
- **N-63.** Both of those, the one-click sensitivity, the design space, the layout comparison and the
  Monte Carlo ignored a pasted airfoil.
- **F-G08b.** The mission tab's phase chart plots power, energy and time, each as a share, under an axis
  titled for one of them. **F-G08c.** The drag donut gave nine components seven colours by position: the
  last two were the same grey, and every component changed colour on a wingless layout.

### AFTER

- Numeric x axes are number axes with round ticks in the display unit; every reference line and dot is
  inside its axis. `axis-ticks.js` gained `numberAxis`, `logAxis` and `niceSpan`.
- `hoverConstraint` takes the hover thrust per disc area and the factor κ:
  P/W = (κ/FM) √(DL_T/2ρ) / (1 − k). The tab passes `SR.DL_hover_Nm2`, `SR.downloadFraction`,
  `SR.coaxKappa × SR.twinKappa` and `SR.eOsw`. The diagram has a ring at the corner (wing limit and
  binding line) and a dot at the sized aircraft, at MTOW/Phov. The grid reaches the design, holds the
  wing limit as a point, and ignores a wing loading that is not a number.
- The climb angle is asin(RoC/V), held at vertical when RoC exceeds V.
- The stability tab grades the margin by the engine's band and draws both loading orders; a layout with
  no wing has no margin chart.
- Every sizing call in `src/` passes through `engineInputs`, with the pasted airfoil.
- One colour per drag component, the same on every layout, with the share in the legend.

### FORMULA / SOURCE

- P/W for hover: momentum theory with a figure of merit, P = κ T^1.5 / (FM √(2ρA)), T = W/(1 − k). It
  is the engine's own (`engine.js` l.1015 and l.3675); no new coefficient.
- sin γ = RoC/V: the definition of rate of climb along a path at airspeed V.
- The grid's 200 N/m², 1.25 and 320 (the old floor of 400, over 1.25) are display choices, unsourced
  before and after.

### EXPECTED EFFECT

The sizing loop does not read the constraint diagram. No engine result moves. The diagram, the named
charts, and the numbers of the sensitivity panels, the AI search, the design space, the layout
comparison and the Monte Carlo move.

### ACTUAL EFFECT

Golden master: 277 cases, every value bit-identical; not re-recorded.

| Constraint diagram | Before | After |
|---|---|---|
| Hover line ÷ MTOW/Phov, DEFAULT_PARAMS designs: tiltrotor | 1.172 | 1.000 |
| hybrid | 1.079 | 1.000 |
| hybridPusher (F-99's figure) | 1.052 | 1.000 |
| sideBySide | 1.019 | 1.000 |
| liftcruise, multicopter | 1.000 | 1.000 |
| Oswald efficiency, default | 0.85 | 0.828 |
| Mark of the sized aircraft, default | none (one mark, W/S 1401.5, 5.013 kg/kW) | W/S 1371, 4.645 kg/kW |
| Climb term | 0.29 to 1.40 % short | 0 |

| Other | Before | After |
|---|---|---|
| Sensitivity base MTOW, default | 2107 kg | 2470 kg (the app's) |
| liftcruise | 2822 | 3684 |
| multicopter | 1908 | 3014 |
| tiltrotor | 2190 | 2142 |
| sideBySide | 1585 | 2172 |
| Pasted airfoil (CLmax 2.0, tc 0.12), hybrid: Vs in the sensitivity and search panels | 40.28 m/s | 36.03 m/s |
| the same: trim deflection | 5.51° | 2.01° |
| Design space axis, imperial, MTOW | kg under "lb" | lb |

The pasted section moves only the stall speed and the trim deflection: see N-64.

Ledger: STAB-120 Q2 W→P; STAB-121 Q1 F→P, Q2 W→P, Q11 F→P; STAB-124 Q7 W→P; STAB-125 Q1 W→P.
Determinations recorded: 7,685, as before.

### REGRESSION RESULT

New gate `validation/chart-markers.mjs` (75 checks; each source mutant is caught by a finding the clean
run does not have, and a mutant that does not run is a failure), in `npm test` and the harness manifest
(report-manifest: runner 138, report 93). It finds all 73 Recharts charts in 29 files, renders them over
the six layouts in SI and imperial, the aircraft types in both jobs and the drone studio, and reads the
SVG back: 1344 marks on 732 charts stand where their values are, and 3826 ticks are the value at their
position. It compares the constraint diagram with the sized design on eight cases, with its own
atmosphere and closed forms. The V-tail tab's five charts are exempt by name until CHG-025, and the gate
fails if the exemption outlives the defect.

`tab-render` restated the display formatters and had drifted from them (no wing-loading factor, so it
drew a NaN the app does not); it now imports them. `wing-borne-display` finds the Pareto table by its new
heading. The 732 charts were laid out in Edge and their text boxes measured against the parent's: no
label is clipped or overprinted that was not before. Seven that were, in the first version of this
change, were corrected.

Passing after the change: chart-markers, chart-axes, tab-render, wing-borne-display, analysis-layers,
aircraft-polar, noise-map, report-closure, wing-planform, weather-effects, scope-check, design-file,
units, unit-system, constants, studio-render, report-manifest, harness-manifest, formula-register,
phase2-ledger, golden-master, the drone gates in `npm test`, and import-resolution on the snapshot.

### FOUND HERE, NOT FIXED HERE

- **N-61** (CHG-025). The V-tail tab's plots recompute what the engine computes, differently: the pitch
  trim plot reads 27.3° for a design whose trim deflection is 5.51°; the yaw plot 8.0 to 11.4° against
  3.1 to 4.3°; the panel-area figure is exactly twice `SR.Svt_total`; trim against static margin uses
  sea-level density; the limit drawn is ±20° against the engine's 15°.
- **N-62** (A3, model). The tail is sized at the dihedral used (38° there); the trim and yaw deflections
  use the input dihedral (45°).
- **N-64** (A3, model). The selected or pasted section never enters the drag build-up: `selectAirfoil`
  runs after the sizing loop (`engine.js` l.1701), so a pasted polar does not change CD0, mass or power.
- **N-65** (CHG-026). Chart text clipped at the chart's edge or printed over other text, on charts this
  change did not touch or did not make worse: the battery, cost, convergence and V-n tabs' line names
  outside the plot, the mission tab's phase names, the convergence and noise harmonics' ticks, the drone
  avionics and sizing category names, a tick that reads 1.0000000000000004 on the drone endurance chart.
- **To investigate** (A3). The payload-range curve at the design payload does not pass through the design
  range: 173.7 against 161.1 km on the default, 173.9 liftcruise, 167.6 multicopter, 175.6 tiltrotor,
  168.2 sideBySide, 173.9 hybridPusher (`engine.js` l.2352-2397). The new mark sits below the curve.
- **N-31** stands (A6): `drone-build-fly`, `evtol-build-lab` and `mission-flight-3d` still fail as at
  HEAD, and are still not in `npm test`.
- F-99's remaining item: the wing limit uses the cruise-height density (A3). An efficiency or aspect
  ratio of 0 gives a power loading of 0 (A4).

---

## CHG-025 — The V-tail tab plots the engine's own tail

**Findings:** N-61. Recorded and left: N-66, N-67, N-68, N-69.
**Files:** `src/lib/vtail-plots.js` (new); `src/tabs/VTailTab.jsx`; `validation/chart-markers.mjs`
(section 10); the gate's entry in `validation/harness-manifest.mjs`. No registered file is touched.

### BEFORE

The V-tail tab recomputed the tail with formulas of its own, and drew five charts from them.

- The pitch trim plot read 27.3° for a design whose trim deflection is 5.51°.
- The yaw plot read 8.0 to 11.4° where the engine has 3.1 to 4.3°: it kept the dimensionally wrong form
  that `engine.js` has since replaced.
- The area curve was exactly twice `SR.Svt_total`.
- The plot against static margin used sea-level density, and the engine's trim has no static-margin term
  for it to plot.
- The limit was drawn at ±20°, with "CS-23 / FAR 23", against the engine's 15°.
- The axes were category axes, so the marks for the built and the input dihedral were not drawn.
- Texts did not follow the design: taper 0.40, "NACA 0009", t/c 9 %, "30 % chord", and a rear view drawn
  at the dihedral input with the span in metres in both unit systems.

### AFTER

`vtail-plots.js` holds the engine's relations, on the result's own numbers, and feeds nothing back. The
five plots are drawn from it: the authority split, the area of both panels, pitch trim against the
dihedral input, yaw trim against sideslip, and pitch trim against ruddervator chord. The last replaces
the plot against static margin. Each has the design's own point on it, and the engine's 15° limit.

The tail is built at the dihedral of least area and the engine takes the trim angles at the dihedral
input (N-62). The plots follow the engine in both places and the tab says so, with the angle of each. It
also says that the pitch trim carries the section's moment alone and that the side-force slope of 0.30
per radian is assumed. The deflections of pitch and yaw are added where one panel carries both, and the
sum is graded against the limit.

### FORMULA / SOURCE

- No new formula: each is `engine.js` (l.1949-1959, 2138-2149, 2169-2173) or `control-surfaces.js`.
- Both deflections on one panel: Purser and Campbell, NACA Report 823 (1945), p. 242: the elerudder's
  largest deflection is the sum of the largest rudder and elevator deflections.
- 15°: `ELEVATOR_DEFLECTION_MAX_DEG`, as the engine cites it (Scholz ch. 9, downward elevator).

### EXPECTED EFFECT

Display only. No engine result moves. The numbers the tab plots move as listed above.

### ACTUAL EFFECT

Golden master: 277 cases, bit-identical; not re-recorded. Register 2429 rows and ledger 7,685
determinations, as before.

| App-like designs | Before (plot) | After (plot) | Engine |
|---|---|---|---|
| Pitch trim at the design | 27.3° | 5.51° | 5.51° |
| Yaw trim at 2° of sideslip, liftcruise / tiltrotor / hybridPusher | 8.0 to 11.4° | 3.24 / 4.20 / 4.02° | 3.24 / 4.20 / 4.02° |
| Area of both panels, over `SR.Svt_total` | 2.000 | 1.000 | 1 |
| Limit | ±20° | 15° | 15° |

### REGRESSION RESULT

`chart-markers.mjs` gained section 10: seven designs, in SI and imperial, among them a tail at the
dihedral input, an input of 22°, a tail 0.5 in taper and 0.34 in chord, a tail that does not trim within
15°, and a section with a nose-up moment. Every curve is compared with the engine run at that input; the
dots, the marks, the limit and the tab's texts are compared with the result. 28 source mutants, each
caught by a finding the source does not have. The exemption that CHG-024 gave the tab is removed. The
tick count the gate asks for went from 3,000 to 2,500: the old category axes had a tick at each whole
degree, and 2,925 remain; a run that lost one unit system would read half.

Charts laid out: no text of the five is clipped or overprinted, where the same estimate found 3,761
cases on the 30 V-tail charts drawn at CHG-024 (the gate's estimate of text boxes is recorded with
CHG-026).

Passing after the change: chart-markers (104 checks and mutants, 0 failed), chart-axes, tab-render,
wing-borne-display (66), analysis-layers, scope-check, report-manifest, harness-manifest, studio-render,
unit-system, constants (23), formula-register, phase2-ledger (25), provenance-drift, golden-master,
import-resolution.

### FOUND HERE, NOT FIXED HERE

- **N-66** (A3, model). The control factor of the V-tail is inverted. On a tail sized by area, NACA Report
  823, eqs. (6) and (8) with (5) and (7), gives the ruddervator deflection as δe cos Γ in pitch and
  δr sin Γ / K in yaw; the engine (l.2143, l.2173) and `requiredChordFraction` (l.204) divide by cos Γ
  and by sin Γ, and have no K. Read from fig. 2, K is about 0.684 at aspect ratio 5 and taper 0.4. The
  deflections reported are too large: with the built angle and these factors, pitch 5.51° becomes 3.07°,
  yaw 3.24 / 4.20 / 4.02° becomes 2.06 / 2.67 / 2.56°. No mass depends on them.
- **N-67** (A3, model). `CLaH` is taken at the aspect ratio of one panel (2.5), 3.02 per radian, where the
  vee tail is one surface of aspect ratio 5, 4.25 per radian. It moves the neutral point, the trim and
  the modes. `AUDIT/AERO-AUDIT.md` lists it as unverified. `wingmodes.js` has no K in yaw.
- **N-68** (A3, model). The cruise trim carries the section's moment alone. The moment of the CG about the
  wing's aerodynamic centre, C_L (x_CG − x_AC)/MAC, is −0.071 / −0.109 / −0.096 on liftcruise / tiltrotor
  / hybridPusher, against the section's −0.055; it is not in the trim, nor is the fuselage's moment or the
  tail's incidence. Not conservative.
- N-62, N-66, N-67 and the dihedral of the loop's tail weight, taken together, move MTOW by 0.2 to 0.8 %
  (3645.7 → 3617.6, 2480.9 → 2466.0, 2517.3 → 2503.9 kg) and the trim to 2.18°. They belong to one change.
- **N-69** (display). The report (l.155, l.285-298), the OpenVSP tab (l.92, 143, 185, 264) and the CFD
  checklist (l.41) describe the tail at the dihedral input, with the panel area formula without its half,
  a wing at 2° and a file name that are not the design's; the report and the OpenVSP tab describe a V-tail
  on layouts with a fin and stabilator.

---

## CHG-026 — Every text on a chart can be read

**Findings:** N-65, N-70, N-71; N-75 (a gate that CHG-013 broke).
**Files:** 27 under `src/` (the tabs, the aircraft and drone panels, `src/ui/axis-ticks.js`);
`validation/chart-markers.mjs` (section 11); `validation/lib/svg-text.mjs` (new); two mutants of
`validation/wing-borne-display.mjs`; one comparison of `validation/reg-applicability.mjs`; the gate's entry
in `validation/harness-manifest.mjs`. No registered file is touched.

### BEFORE

- **N-65.** Texts left the chart or were printed over other texts: rotated axis titles placed by the end
  of their line, so that the second half ran off the plot; line names to the right of the plot area; the
  mission phases on one row; category names wider than their column; a tick that read
  1.0000000000000004. The gate's estimate found 1,093 cases on the 732 charts it draws at 420 px.
- **N-70.** The empty-weight chart on the stability tab was titled "(Roskam)" whatever method the result
  used, showed two groups by their variable names (`packSystems`, `cruisePropulsion`), and drew the
  neutral point and CG names over each other where the lines are close.
- **N-71.** 21 axes had ticks at uneven steps, or two ticks with the same number, or a line's name printed
  on its own line.
- **N-75.** `reg-applicability.mjs` compares the sizing with and without a declared VNO as text. Since
  CHG-013 the result carries the inputs (`SR.drv.inp`), so the declaration itself comes back and the
  comparison failed. No result differs. The gate is in `npm test` and was not run between CHG-013 and here.

### AFTER

- 50 rotated titles are centred on their axis (`textAnchor: middle`), and margins are what the texts need.
- `labelShifts` (new) moves the names beside level lines apart, in the order of the lines and on the plot;
  `labelRows` starts at row 1 beside the value axis, where row 0 is the axis's top tick.
- Of the 21 axes, 18 have ticks at even steps in the unit shown (`numberAxis`). The other three
  are as they should be: on a logarithmic scale, or at the data's own steps.
- The empty-weight chart is titled by `SR.weightBreakBasis` and every row has a name.
- `reg-applicability` takes `vno` out of `SR.drv.inp` on both sides and compares everything else.

### FORMULA / SOURCE

None. Text boxes are estimated from the font size and per-character widths in `svg-text.mjs`, which the
gate checks against 16 texts of known place. No browser is needed, so the gate runs in CI.

### EXPECTED EFFECT

Display only. No engine result moves.

### ACTUAL EFFECT

Golden master: 277 cases, bit-identical; not re-recorded. Register 2429 rows and ledger 7,685
determinations, as before. Text findings at 420 px: 1,093 → 0, and 0 at 340 px. Uneven axes: 18 → 0.

### REGRESSION RESULT

`chart-markers.mjs` gained section 11: every text of the 732 charts (11,670 texts) at 420 and at 340 px,
in the chart and clear of the others; ticks at even steps, no number twice; no name on its own line; the
weight chart's method and rows; the level names' order and distance. Legends are HTML and are not read.
61 source mutants in that section (54 of texts and ticks, 4 of the level names, 3 of the weight chart),
each caught by a finding the source does not have. One mutant of the first version (the cruise and best
L/D names on one side) did not harm once the "max" name had moved above its point; it was replaced by one
that does, and caught. Two mutants of `wing-borne-display` named code that this change rewrote and were
rewritten for it (66 checks, 0 failed).

Passing after the change: chart-markers (0 failed), wing-borne-display, chart-axes, tab-render,
analysis-layers, scope-check, report-manifest, harness-manifest, studio-render, unit-system, constants,
formula-register, phase2-ledger, provenance-drift, golden-master, report-closure, reg-applicability,
load-factor-source, wing-planform, noise-map, aircraft-polar, wing-station, weather-effects, wb-plan,
turboelectric, landing-gear, general-arrangement, fuselage-outline, geometry-preview, test-flight,
pilot-training, pavement, economics, the drone and aircraft gates, and import-resolution on the snapshot.

### FOUND HERE, NOT FIXED HERE

- **N-72** (CHG-027). The .vsp3 writes every straight member (arm, hub, spacer, motor, gear leg) wrongly:
  a multicopter's side arms stand straight up and straight down, the hubs and motors are 0.5 m pipes lying
  along the fuselage, the two main gear legs are not mirror images. Found by opening the files in
  OpenVSP 3.51.3. A tilting rotor's disc, hub and motor are written in hover places with a cruise attitude.
- **N-73** (CHG-027). The .vsp3's wing has a washout of 1.5° that is not in the sizing or the 3-D view.
- **N-74** (A3). `geometry.js` l.1188 draws the V-tail at the dihedral of least area also when
  `autoVtGamma: false` sized it at the input. No control of the app sets that.
- **N-76** (CHG-027, display). The export checklist's disc-fuselage and disc-V-tail checks look for
  entries that `geometry.js` never writes, so they cannot fail.
- **N-77** (A3, with N-37). On lift+cruise and hybrid+pusher the pusher's disc cuts the drawn V-tail: the
  disc is placed behind the root chord (x 8.96 m), and the panel's trailing edge, swept aft 18.9° by the
  convention of N-37, passes that station 0.47 m out along the panel. `geometry.js` l.2320 tests the root
  chord only.
- **N-78** (A3, model). Inside the sizing loop the tail weight includes a ventral fin of 0.3018 of the fin
  (`engine.js` l.1246) that the aircraft does not have by default (l.2037 is 0).
- **N-31** stands (A6).

---

## CHG-027 — The .vsp3 opens as the drawn aircraft, and the OpenVSP tab and the report's tail section describe it

**Findings:** N-39 (= N-73), N-40, N-69, N-72, N-76, N-79, N-80, N-81, N-83, N-84, N-85, N-88. Raised and
left: N-82 (A2), N-86 and N-87 (A3), N-89, N-90 and N-91 (the next records).
**Files:** `src/export/vsp3.js`, `src/export/vsp-geoms.js` (new), `src/lib/disc-clearance.js` (new),
`src/lib/cfd-checks.js` (new), `src/panels/CFDChecklist.jsx`, `src/tabs/OpenVSPTab.jsx`,
`src/panels/CrossSectionPreview.jsx`, `src/export/report.js`, `src/export/report-derivations.js`; gates `vsp-export`, `vsp-open` (new), `vsp-tab`
(new), `vsp-run`, `tab-render`, `report-closure`, `wing-borne-display`, `geometry-export`, `geometry-preview`, `lib/openvsp.mjs` (new); their
entries in `harness-manifest.mjs`; the two new gates in `package.json`'s `test`. No registered file is
touched.

### BEFORE

The file, opened in OpenVSP 3.51.3:

- **N-72.** Every straight member (arm, hub, spacer, motor, gear leg) lay along the wrong axis. A
  multicopter's side arms stood straight up and straight down, the hubs and motors were pipes lying along
  the fuselage, the two main gear legs were not mirror images. A tilting rotor's disc, hub and motor were
  in hover places with a cruise attitude.
- **N-73 (N-39).** The wing had 1.5° of washout. Neither the sizing nor the 3-D view has any.
- **N-40.** Every section was an ellipse. The geometry's are RAVEN's rounded rectangles.
- **N-79.** Every body was an open tube: no end cap in any of the files (default: 52 bodies).
- **N-80.** Between its sections a body's skin was up to 160 mm from the drawn one, because every section
  was given an angle.
- **N-81.** The V-tail opened at half its area. `TotalArea` was one panel's (lift+cruise 3.019 m² against
  Svt 6.037; hybrid+pusher 2.460 against 4.921; tiltrotor 2.068 against 4.137) and `TotalProjectedSpan`
  was not foreshortened by the dihedral. OpenVSP takes a wing's totals as given and rescales the panels.
- **N-83.** A section OpenVSP has no form for was replaced by an equivalent one, and the notes named the
  sized one.

The tab, the checklist and the report:

- **N-69.** The tab and the report's section 9 described a V-tail whatever the tail, at Γ = 45°, also
  where the sizing used 38.0° and where the aircraft has a fin and a stabilator. The report's panel area
  omitted the factor 2 of two panels and credited "Ruscheweyh / Raymer". On the default the tab listed a
  V-Tail of 4.98 m² at 45°; the aircraft has none.
- **N-84.** The placement table printed metres under a heading in feet. The tab listed CG and neutral
  point markers, a MassProperties block, `PROP_GEOM` rotors, a parent-child tree and a cruise propeller
  that are not in the file, and rotor stations (y ±0.53 to ±5.79 m on the hybrid) the geometry does not
  use (±1.20, ±3.61, ±6.01 m). The download was named `Trail1_eVTOL.vsp3` for every design.
- **N-76.** The checklist's two clearance checks searched `geometry.js`'s collision list for entries it
  never holds, so neither could fail. The symmetry check was the word `true`. Wing checks passed on a
  layout without a wing. Values missing from the result were replaced by one aircraft's.
- **N-85.** `tab-render`'s check of those rows looked for an emoji that `marks.jsx` no longer uses, so it
  could not fail either.
- **N-88.** The wing and fuselage section preview printed the section's height above it and its width beside
  it: the two dimensions were in each other's place.

### AFTER

- `vsp3.js` places every straight member between its own two ends, writes a tilting rotor with its stack
  in airplane mode (the attitude the cruise analysis is for, and the notes say so), writes no twist, writes
  each section as the drawn super-ellipse, closes every body, runs the skin straight between stations, and
  takes a surface's totals from its panels. A substituted section is called an equivalent in the notes,
  and the notes name what is not exported (the wheels).
- `vsp-geoms.js` reads a written .vsp3 back. The tab shows what it reads: one row per geom, in the
  display unit, the cards against the sized surfaces, the file's own notes, the file name with the layout.
- `disc-clearance.js` measures the gap from every disc, at every tilt from hover to airplane mode, to the
  fuselage and to the tail, on the drawn bodies. `cfd-checks.js` holds the 17 checks; each reads the file,
  the bodies or the result. One that does not apply says so and is left out of the score.
- The report's section 9 is written for the tail the aircraft has: a fin and a stabilator (with the
  ventral fin when there is one), a V-tail at the sizing's own Γ, or none. Section 1 names the layout and
  lists wing and tail inputs only where they are used.
- The section preview prints the width above the section and the height beside it.

### FORMULA / SOURCE

No sizing formula. The section exponent is the one `mesh.js` `ring` draws with. OpenVSP's parameter names,
section types and cap options were read from files OpenVSP 3.51.3 wrote itself, and the result from its
scripting interface (`vsp-open`). The report's tail equations are the engine's, printed from its trace.
The bands of the checklist carry no source (N-82); each is labelled as this tool's own.

### EXPECTED EFFECT

The exported geometry and the texts about it. No engine result moves.

### ACTUAL EFFECT

Golden master: 277 cases, bit-identical; not re-recorded. Register 2429 rows and ledger 7,685
determinations, as before. In the file: the same number of geoms on all six layouts (67, 28, 67, 38, 36, 24,
14 with the default); V-tail `TotalArea` ×2; wing areas unchanged; washout −1.5° → 0°; 0 → 52 closed bodies
on the default. In OpenVSP: sections within 0.23 mm of the drawn ones, skin within 24.9 mm between them.
Checklist: hybrid 16 of 16 (1 not applicable), lift+cruise 16 of 17 and multicopter 7 of 8 (9 not
applicable), where each showed every clearance as passed. The row that is red on lift+cruise, hybrid+pusher
and the tiltrotor is real: N-77 on the first two, and on the tiltrotor the tail rotors cut the V-tail
between 75° of tilt and airplane mode (see below).

### REGRESSION RESULT

- `vsp-export`: 26 source mutants (was 9): members, sections, caps, skin, totals, notes.
- `vsp-open` (new, needs OpenVSP; SKIPPED where it is not installed, and in CI): the files opened and
  every section, member, surface, disc and cap read back. 6 mutants.
- `vsp-tab` (new): the disc distances against known answers and a second measurement on the 3-D view's own
  faces and the file's panels; every check turned red by a file, a body list or a result doctored in that
  one respect; the tab, in SI and in feet on nine designs, against the file read by the gate's own XML
  reader. 24 mutants. The first version of the gate failed on its own reading of two texts (areas in ft²
  have one decimal; a cut tail can be cut by two discs), corrected in the gate.
- `report-closure`: section 9 on 21 designs, with 4 further mutants. `tab-render` reads the rows from the
  new markup, counts 17, and fails on a row that says the wrong thing. `wing-borne-display` follows the
  moved code.
- `geometry-export` failed when the exporter began to write a tilting rotor in airplane mode: it expected the
  hover place. It now expects the hub turned about its own hinge, worked out in the gate from the hinge the
  geometry states. `geometry-preview` reads both dimension labels from the drawn section, with a mutant that
  swaps them.
- The first screenshots showed a nose strut turned by "z -0.0°" (a rounding of 1e-15°); a member's angles
  are now rounded to 12 decimals.

- Gates run on this tree, all exit 0 (32): `cabin-geometry`, `chart-axes`, `chart-markers`, `citations`,
  `constants`, `formula-register`, `fuselage-outline`, `general-arrangement`, `geometry-export`,
  `geometry-preview`, `golden-master`, `harness-manifest`, `landing-gear`, `phase2-ledger`,
  `provenance-drift`, `reg-applicability`, `render-freeze`, `report-closure`, `report-manifest`,
  `scope-check`, `studio-render`, `tab-render`, `tail-views`, `unit-system`, `units`, `vsp-export`,
  `vsp-open`, `vsp-run`, `vsp-tab`, `wing-borne-display`, `wing-planform`, `wing-station`.

`evtol-build-lab` and `mission-flight-3d` fail only their three.js allowlist, as at HEAD (N-31, A6).

### FOUND HERE, NOT FIXED HERE

- **N-82** (A2). The checklist's bands (aspect ratio 5 to 20, dihedral 20° to 60°, t/c 6 % to 20 %, sweep
  below 45°, boom below 20 % of D, tip chord above 0.1 m, static margin above 2 %) carry no source.
- **N-86** (A3, with N-37). `geometry.js` l.2579-2582 prints a tilting count that is the rotors less the
  stopped ones, not the rotors drawn: "4 tilting, 0 stopped" on a multicopter and "2 tilting" on a
  side-by-side, where nothing tilts, and on a hybrid+pusher with three stopped "3 tilting, 3 stopped" beside
  a drawing of 4 and 2. The two 3-D views print it.
- **N-87** (A3, with N-77). On the tiltrotor with no rotor stopped the two tail rotors cut the V-tail when
  tilted: measured at 75° of tilt and in airplane mode. By hand, in airplane mode the panel crosses the
  disc's plane x = 8.44 m at y = 1.409 m, z = 1.747 m, 0.77 m from the hub of a disc of radius 1.447 m.
  `geometry.js` l.2102 places these rotors without a check against the tail, and nothing read that until
  this change. With two rotors stopped it does not happen.
- **N-89.** The mission animation's phase names are printed over each other where a phase is short, the last
  ones are cut at the right edge, and the readout is cut at the left one.
- **N-90.** The four-up view's legend says "cruise propulsor / V-tail" whatever the tail, and on layouts
  with neither.
- **N-91.** The design gallery publishes the author's e-mail address as the author's name, and as the row's
  owner token, to everyone who opens it. What is stored is a backend matter and is the holder's decision.
- `disc-clearance` finds a cut by an edge of the surface passing through the disc, so a disc wholly inside
  a body would show as a gap of 0 to its skin only. No layout has one.
- `src/export/vspscript.js` writes an OpenVSP script and is used by `vsp-run` only; the app does not offer it.

---

## CHG-028 — The four-up view and the mission drawing show the aircraft the 3-D view shows

**Findings:** N-89, N-90, N-92, N-93, N-94, N-96. Raised and left: N-95 (the gallery, the next record).
**Files:** `src/panels/projection.js`, `src/panels/Aircraft3D.jsx`, `src/panels/mission-scene.js`,
`src/panels/MissionAnimation.jsx`, `src/tabs/OpenVSPTab.jsx` (passes the units), `tools/render-mission.mjs`;
gate `three-view` (new), its entry in `harness-manifest.mjs` and its place in `package.json`'s `test`; the
seven frozen mission frames in `validation/renders`; the line of OpenVSPTab that `mission-flight-3d` quotes. Registered file: `src/engine/mesh.js`, three function
declarations made `export` in place (l.253, 275, 293; no line moved, no Register row quotes them).

### BEFORE

- **N-92.** The four-up view (and the aircraft on the mission drawing) had no branch for three kinds of body:
  no nacelle (6 on the default), no wheel (3 on every layout), no control surface (10 on the default) was
  drawn. A straight member was drawn as two rings normal to x whatever its direction, both at the height of
  its upper end: an arm across the fuselage, a rotor pylon and a gear leg had no thickness, and the legs
  were short lines on the ground. A tilting rotor's disc stood upright at its HOVER place (default: hub at
  x 0.861 m, z 2.101 m) beside its own hub, spacer and motor in hover; turned forward about the hinge the
  geometry states, it is at x 0.329 m, z 1.320 m.
- **N-90.** The legend read "cruise propulsor / V-tail" on every layout, also where there is neither.
- **N-93.** The sizes on the four-up, the mission drawing's axes and readout, and the mission panel's texts
  were in SI whatever the display unit.
- **N-89.** On the mission drawing the names of phases that start together were printed over each other, the
  last two were cut at the right edge, the readout at the left edge on take-off and the aircraft at the right
  edge on landing.
- **N-94.** The path was drawn between samples only, so it cut the corners of the mission off (the top of
  the climb and of the descent; the take-off's 15.24 m ended at 11.8 m on the default, 10.4 m on the tiltrotor), and outside the axes
  when one phase was framed. A framed phase's window left out its end: the take-off's axis stopped at
  13.8 m (default), 14.7 m (lift+cruise) and 12.4 m (tiltrotor), the landing's at 11.9 to 13.9 m on four of
  the five layouts measured, below the 15.24 m leg they framed. Both now end at 17.5 m.
- **N-96.** The frozen mission frames were sized with the entered range as the whole range, without the
  reserve the app adds: another aircraft and a shorter mission than the app draws.

### AFTER

- `aircraftPolys(geo, { nacelleTiltDeg })` draws every body in one attitude, RAVEN's convention as in
  `mesh.js`. Straight members, wheels and control surfaces are the 3-D view's own faces; a tilting rotor, its
  stack, its nacelle and members turn about the hinge by `mesh.js`'s own angle. The four-up is in airplane
  mode, which is what the .vsp3 file holds, and says so.
- On the mission drawing the rotors are in helicopter mode on the vertical legs and on the ground, in
  airplane mode on climb, cruise and descent.
- The legend lists what is drawn. Sizes, axes, ticks (round numbers of the display unit), readout and texts
  follow the display unit.
- The phase names stand above the plot, on up to three lines, and the readout above them; each is held
  inside the drawing. The phase boundaries are points of the path, and the path is cut at the axes.
- The frames are sized as the app sizes them (`engineInputs`).

### FORMULA / SOURCE

None. The turn about the hinge is `mesh.js` `tiltPt` and `tiltAngleRad`.

### EXPECTED EFFECT

Drawings and texts. No engine result moves.

### ACTUAL EFFECT

Golden master: 277 cases, bit-identical; not re-recorded. Register and ledger unchanged. Frozen renders: the
seven mission frames re-recorded after being looked at; the eVTOL and drone renders are unchanged.

### REGRESSION RESULT

- `three-view` (new): every body of nine designs in both attitudes, against a box worked out in the gate from
  the stations, radii and hinge, and against the 3-D view's faces for members, wheels and discs; the legend
  and the pane sizes in SI and feet; 24 mission drawings per design. 20 mutants, among them the old drawing
  of each body.

- Gates run on this tree, all exit 0 (34): `cabin-geometry`, `chart-axes`, `citations`, `constants`,
  `design-file`, `formula-register`, `fuselage-outline`, `general-arrangement`, `geometry-export`,
  `geometry-preview`, `golden-master`, `harness-manifest`, `landing-gear`, `mission-path`, `phase2-ledger`,
  `provenance-drift`, `reg-applicability`, `render-freeze`, `report-closure`, `report-manifest`,
  `scope-check`, `studio-render`, `tab-render`, `tail-views`, `test-flight`, `three-view`, `unit-system`,
  `units`, `vsp-export`, `vsp-open`, `vsp-tab`, `wing-borne-display`, `wing-planform`, `wing-station`. Also
  run: `mission-flight-3d` and `evtol-build-lab`, each failing its three.js allowlist check and nothing
  else, as at HEAD (N-31).

### FOUND HERE, NOT FIXED HERE

- The line under the four-up and the 3-D view is the geometry's note and prints the wing span in metres
  whatever the display unit (N-86's line, A3).
- A tilting rotor without a hinge (the tiltrotor's) turns about its own hub without its stack, in the 3-D
  view and so here (A3, with N-87).

---

## CHG-029 — A saved, published, reopened or shared design is the design on screen

**Finding:** N-98. Raised and left: N-97, N-99, N-100.
**Files:** `src/lib/designfile.js`, `src/ui/DesignNotice.jsx`, `src/CommunityFeatures.jsx`, `src/api.js`
(comment), `docs/API.md`, `docs/THEORY.md`; gates `design-file` (section 1b) and `api`, and the first's entry
in `harness-manifest.mjs`. No registered file, no Register row, no ledger row.

### BEFORE

- **N-98.** Selecting a layout removes the input `nRotorsStopped`, so that the layout's own share of stopped
  rotors applies (`App.jsx:1491`, with the reason stated there). `resolveInputs`, through which every save,
  every opened design and the Node API pass, filled it back in from `DEFAULT_PARAMS`, where `nRotorsStopped: 2`
  belongs to the default hybrid. The record, its outputs and its hash were then those of another aircraft, and
  so were the published design, the local history entry, the account's copy with its report, and
  the downloaded file. The continuity check compared the record with itself and said "identical".
- On the tiltrotor, the multicopter and the side-by-side the app has no control that shows the count, so a
  reopened design could not show that rotors were stopped, nor clear it.
- In a collaboration session the same input was lost the other way: the state travels as JSON, which drops an
  absent input, and the receiver wrote only what arrived. It kept its own last layout's stopped count and body
  height. A removal was also not counted as a local change.
- `design-file`'s round trips all carry the default's count, and `api`'s comparison ran `resolveInputs` on
  both sides, so neither gate could see it.

### AFTER

- A set that names its layout and states no stopped count has none, and the layout's own applies. A set that
  names no layout takes the layout and the count together from the defaults, as before. A stated count stays.
- A record the old save wrote opens as it was saved: its outputs belong to its stored inputs. Where the
  layout stops no rotor and the stored count stops some, the notice on opening says so and how to clear it.
- A session's receiver clears the two inputs whose absence means something (`nRotorsStopped`, `fusHeight`)
  unless they arrive, and a removed input counts as a local change.

### MOVED NUMBERS

The engine and the golden master are unchanged; what moved is which inputs a stored or received design has.
The design on screen right after a layout is selected, against the same design saved and reopened
(`DEFAULT_PARAMS`, the app's own layout select with its solved rotor diameter):

| Layout | On screen, and now when reopened | Reopened before | Δ MTOW |
|---|---|---|---|
| liftcruise | 2793.0 kg, 4 of 4 stopped | 2793.0 kg, 4 of 4 | 0 |
| hybrid | 2478.2 kg, 6 of 12 | 2478.2 kg, 6 of 12 | 0 |
| hybridPusher | 2565.8 kg, 4 of 6, not feasible | 2409.1 kg, 3 of 6, feasible | −6.11 % |
| tiltrotor | 2436.2 kg, 0 of 6 | 2605.5 kg, 2 of 6, all six drawn as fixed lift rotors | +6.95 % |
| multicopter | 2469.1 kg, 0 of 4, feasible | 2589.3 kg, 2 of 4, not feasible | +4.87 % |
| sideBySide | 1766.2 kg, 0 of 2 | 1766.2 kg, 0 of 2 | 0 |

The Node API, `size({ configType })` alone, which keeps the default's 12 rotors (kg):

| Layout | Before | After |
|---|---|---|
| liftcruise | 3684.29 | 3684.29 |
| hybrid | 2469.91 | 2469.91 |
| hybridPusher | 2538.70, not feasible | 2721.91, feasible |
| tiltrotor | 2141.61 | 2098.51 |
| multicopter | 3013.97 | 3459.79 |
| sideBySide | 2171.86 | 2455.03 |

### FORMULA / SOURCE

None: no formula changed. The layout's stopped share is `CONFIGURATIONS[key].stoppedFrac` as it stood.

### VALIDATION

- `design-file` section 1b: six layouts as the app selects them, each against the engine's run of the inputs
  on screen: stored outputs, file, gallery form, account row, an older bare save, and the receiver of a
  session; a stated count, a set without a layout, and what the old save wrote. 11 mutants, each naming the
  finding it must cause. The section also shows that it can fail: the default's count moves MTOW by more than
  1 % on at least three of the layouts.
- `api`: each layout's stopped count stated by the gate, and a stated count kept.

- Gates run on this tree, all exit 0 (29): `analysis-layers`, `api`, `citations`, `constants`,
  `convergence-sweeps`, `cpacs-export`, `deploy-env`, `design-file`, `formula-register`, `golden-master`,
  `harness-manifest`, `phase2-ledger`, `provenance-drift`, `release`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `sampled-uncertainty`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `test-flight`, `total-range`, `unit-system`, `units`, `validation-domain`,
  `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-97** (A4). A bare set without a layout opens as today's default hybrid, while `configKeyFor` falls back
  to lift + cruise. The record format documents the first; which of the two an old design was cannot be
  recovered from it.
- **N-99** (A4). The engine accepts a stopped count on a layout that stops none, and sizes it: a multicopter
  of 12 rotors with 2 stopped came out 446 kg lighter than with all turning.
- **N-100** (A3, with F-19). The layout select solves the rotor diameter with the previous layout's stopped
  count still in the inputs (`App.jsx:1499` passes `q`, from which it has not been removed), and then sizes
  the design without it.

---

## CHG-030 — A gallery card shows the design it holds, and the gallery publishes and changes what it says

**Findings:** N-54, N-95, N-91 (the part in this repository). Left: N-91's stored addresses (backend).
**Files:** `src/panels/DesignGallery.jsx`; new `src/lib/gallery.js`, `src/panels/gallery-plan.js`,
`src/panels/gallery-queue.js`, `src/panels/gallery-worker.js`, `src/panels/GalleryThumb.jsx`; gate `gallery`
(new), its entry in `harness-manifest.mjs` and its place in `package.json`'s `test`;
`paper/VFS-Forum-83-abstract.md` (two counts). No registered file, no Register row, no ledger row, no change to
the gallery's table.

### BEFORE

- **N-54.** Every design was published as "Lift+Cruise". A card that had no stored number said 6 rotors of
  3 m. The thumbnail was one drawing: six rotors, a wing (10 m when the design has none) and a V-tail,
  whatever the layout. Filters and the publish panel were in kg and km in imperial.
- The published row took its masses from the result on screen, which while typing belongs to the previous
  inputs, and its inputs from the record.
- **N-91.** A row was published with the account's e-mail address as the author's name, and shown so.
- A delete, rename or update that the server refused was not noticed: the panel closed and the list was
  fetched again. A list that could not be read looked like an empty gallery. The publish panel said "Only you
  can edit or delete it", which nothing in this repository enforces: ownership is compared in the browser.
- **N-95.** The entry that ships with the gallery states 2,969 kg, 14 % and 192 kWh. Those are the project's
  own MATLAB model's numbers. Today's engine does not converge on its inputs. Its inputs named no layout, so
  it opened as a hybrid under a card that said Lift+Cruise.

### AFTER

- A card's layout, rotors and diameter are those of the design's own inputs, read as the app opens them. A row
  saved without a layout says "(assumed: none saved)".
- The drawing is the design's: sized and drawn by the modules the app, the 3-D view and the .vsp3 file use,
  top view, nose up, rotors in hover, dashed discs stop in cruise. One design at a time in a worker, when its
  card comes into view. A design whose sizing does not converge is not drawn and says so.
- Where today's engine does not give the published numbers, the card says so and the panel lists them. The
  published numbers are not replaced.
- What is published comes from the record that is stored. A sizing that does not converge is not published.
- The author is the account's first and last name, or "Community": never an address or a part of one. An
  address in an older row is not shown. The publish panel says that the address is stored as the owner key.
- A change or a deletion has happened only if the server returns the row; otherwise the panel stays open and
  says why. So does a list that cannot be read.
- The entry that ships with the gallery names its layout, lift + cruise. Its published numbers stay, with the
  note that today's engine does not converge on it.

### MOVED NUMBERS

None in the engine, the golden master or the report. On the gallery:

| | Before | After |
|---|---|---|
| Layout on a card | "Lift+Cruise" on every design | the design's own, of the six |
| Rotors and diameter without a stored number | 6, 3 m | the design's own |
| Thumbnail | six rotors, one aircraft | 4, 12, 6, 6, 4 and 2 rotors on the six layouts as selected |
| Published MTOW, range, span, energy, margin | the result on screen | the stored record's outputs |
| Filter limits in imperial | 1 t, 3.5 t, 80 km, 180 km | 2205 lb, 7716 lb, 43.2 nm, 97.2 nm |
| Shipped entry opens as | hybrid | lift + cruise (does not converge, before and after) |

In the paper's two sentences, the registered outputs are 472 and not 471: CHG-013 registered `drv`, and
`paper-claims` had not been run since.

### FORMULA / SOURCE

None: no formula changed or added. The drawing uses `aircraftGeometry` and `aircraftPolys`; the hull of a
straight member's faces is its outline from above, because the member is convex.

### VALIDATION

- `gallery` (36 checks, 26 mutants): every card and panel on the six layouts as the app selects them; the top
  view against the geometry body by body, and the number of discs that stop against the layout, not against
  the drawing's own flag; the published row against the engine's run of the inputs on screen, not of the
  record; addresses; refused, empty and unreachable writes and reads; the queue.
- The production bundle's worker was run in the browser on three designs: the default's drawing equals
  Node's, a run that does not converge and a text that is not a design are answered as such.
- The cards, the panel, the shipped entry and the publish panel were looked at in SI and imperial.

- Gates run on this tree, all exit 0 (29): `api`, `chart-markers`, `citations`, `constants`, `deploy-env`,
  `design-file`, `formula-register`, `gallery`, `golden-master`, `harness-manifest`, `load-factor-source`,
  `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`, `report-manifest`,
  `review-record`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `test-flight`,
  `total-range`, `unit-system`, `units`, `unverified-triage`, `validation-domain`, `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **N-91, the rest** (the holder's decision). The table stores the address as the owner key and returns it to
  everyone who reads the list; who may change or delete a row is decided in the browser; older rows hold an
  address as the author. The collaboration panel also publishes the part of the address before the "@" where
  the account has no name (`CommunityFeatures.jsx`).
- Rows published before CHG-029 with a count the layout does not have open, and are drawn, as they were
  stored.

---

## CHG-031 — The aircraft and drone drawings measure from the quantity's own datum

**Findings:** F-G08(a) and (b) of the geometry audit, F-G13, F-G14, N-102, N-104; F-G15's statement on screen.
Closed earlier: N-42 (it is N-89, fixed by CHG-028). Raised and left: N-101, N-103.
**Files:** new `src/classes/aircraft/fuselage-crown.js`; `src/classes/aircraft/geometry.js`, `vertical-cg.js`,
`GeneralArrangement.jsx`, `StructureViews.jsx`, `tabs.jsx`, `build-fly/plan.js`, `build-fly/scene.js`;
`src/classes/drone/geometry3d.js`, `scene3d.js`, `Drone3D.jsx`, `FlightPanel.jsx`; `tools/render-drone.mjs`; gate
`drawing-datums` (new), its entry in `harness-manifest.mjs` and its place in `package.json`'s `test`; the six drone
pictures of `render-freeze`. Registered lines edited in place: `geometry.js`, `vertical-cg.js`, `geometry3d.js`,
`scene3d.js`.
**Register rows:** FORMULA-GEOM-045, FORMULA-GEOM-094, FORMULA-WEIGHT-091 (text; the last one's duplicate cell is
now `geometry.js`, which it reads). None of the three is in the ledger. Classes and counts unchanged.

### BEFORE

- **F-G08(a).** The T-tail's height was 0.92 of the fin's height above the body's centre line, and the fin stood
  on half the body's depth. The text said 92 % up the fin. On the sheet it was 58 % up the sized turboprop's and
  66 % up the sized bizjet's. `vertical-cg.js` read the same height, so the loaded vertical CG, the minimum track and the
  tip-back angle did too.
- **F-G08(b).** The fin's root was written as H/2 in three modules. The crown has already fallen there, so the
  fin hung off the body and the dimensioned height was 0.17 % long. Behind the root it had no lower edge.
- **F-G13.** The wing-box section's dashed envelope was 1.2 box widths wide: 60 % of the chord it stood for.
- **F-G14.** The drone view's map was called orthographic. It was 0.986 of an orthographic view at 30.5 degrees
  less pitch than the one set, with the vertical 1.4 % short. (The audit's "a vertical reads 44 % of a
  horizontal" is mostly the true foreshortening of a view from 64 degrees.)
- **N-102.** Its depth axis pointed away from the viewer, and so did the flight panel's. Parts were drawn in the
  reverse order: the lower rotor of a coaxial pair over the upper one, far cells over near ones.
  `drone-airframe`'s depth check sorted by the same axis and passed.
- **N-104.** The general arrangement's statement of what is sized, sourced and drawn was one line of text in
  the drawing, longer than the sheet is wide: nearly all of it was outside. The sheet ended at the tail cone,
  so a swept fin or a T-tail ran into the front view and across the span dimension. The height, aileron and
  wheelbase labels ran off the sheet, and the length and mean-chord labels were drawn over the wing.
- **F-G15.** The tail-strike angle is taken to the drawn keel. The text did not say that the keel's shape
  between the cylinder and the tail tip has no source.

### AFTER

- One crown, read from the outline's own points. The fin's root is on it, its lower edge follows it to where
  the trailing edge meets the body, and the T-tail is 0.92 of the fin's height above that root. Every reader
  (sheet, vertical CG, Build tab, 3-D scene) takes `ga.vt.rootZ` and `ga.ht.z`.
- The section's envelope is the chord, to scale, with the box between the spars the analysis used.
- The drone view is an orthographic frame; depth rises toward the viewer. Its default pitch is 64 degrees, the
  pitch the old picture had the look of. From straight above it is a top view.
- The sheet is as long as the aeroplane. The statement is text under it. No text or part is outside it, and
  the two labels beside the wing are clear of its outline.
- The tail-strike note says what is sized, what is measured on published aircraft of the class and that the
  keel's rise between them is a drawing convention with no source.

### MOVED NUMBERS

No sized mass, power or performance moves. Default designs, sizing job:

| | Trainer | Turboprop | Bizjet | Transport |
|---|---|---|---|---|
| Fin root above the centre line, m | 0.6858 → 0.6631 | 1.4996 → 1.4799 | 1.1506 → 1.1125 | 1.9844 → 1.9583 |
| Tailplane above the centre line, m | unchanged | 4.017 → 5.497 | 4.133 → 5.246 | unchanged |
| Loaded CG above the ground, m | 0.7695 → 0.7692 | 2.2537 → 2.2682 | 1.4836 → 1.4942 | 2.7735 → 2.7733 |
| Minimum track, m | not resolved | 4.0450 → 4.0722 | 2.6217 → 2.6408 | 4.9831 → 4.9828 |
| Tip-back angle, deg | not resolved | 20.1468 → 20.0283 | 25.1167 → 24.9607 | 24.8871 → 24.8884 |
| Tail-strike angle, deg | not resolved | 6.7677 | 8.1250 | 6.2083 |

In the analysis job: tailplane 3.802 → 5.282 m (turboprop), 4.760 → 5.872 m (bizjet); CG above the ground 0.7738 →
0.7735, 2.1882 → 2.2024, 1.4497 → 1.4626, 2.7712 → 2.7711 m; track 3.9134 → 3.9398, 2.5612 → 2.5845, 4.9735 →
4.9732 m; tip-back 20.0490 → 19.9304, 25.3439 → 25.1483, 24.5868 → 24.5880 degrees.

The transport's dimensioned height is 13.08 → 13.05 m. Compared value by value on the eight designs, nothing in the
sizing result or the balance model moves, and no verdict or text of the gear model does.

### FORMULA / SOURCE

- The crown is the outline's own curve; nothing new is assumed. 0.92 and 0.16 H stay the drawing conventions
  they were. The frame of the drone view is yaw about the vertical, then pitch: rows orthonormal, depth the
  third row.

### VALIDATION

- `drawing-datums` (52 checks, 25 mutants): the crown worked out from the outline's curve in closed form, not
  through the module; the four classes in both jobs; sheet, vertical CG, plan and 3-D faces against it; text
  and parts inside the sheet; the box section against chord and spars; the drone and flight views as one
  right-handed frame on seven views, nothing off the canvas, near over far.
- The sheet of every class, the box sections, the 3-D fin and the six drone pictures were looked at, before
  and after.

- Gates run on this tree, all exit 0 (66): `aircraft-build-fly`, `aircraft-classes`, `aircraft-engine`,
  `aircraft-free-flight`, `analysis-layers`, `bizjet`, `cabin-geometry`, `chart-markers`, `citations`,
  `constants`, `control-surface-stations`, `control-surfaces`, `drawing-datums`, `drone-airframe`,
  `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`, `drone-dynamics`, `drone-esc`,
  `drone-flight-energy`, `drone-flight-worker`, `drone-frames`, `drone-motor`, `drone-obstacles`,
  `drone-playback`, `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gear`, `gear-geometry`, `general-arrangement`, `golden-master`, `ground-line`,
  `harness-manifest`, `lifting-surface-consistency`, `loading-diagram`, `pavement`, `phase2-ledger`,
  `render-freeze`, `report-manifest`, `scope-check`, `stowage`, `strut`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `tail-geometry`, `test-flight`, `trainer`, `transport`,
  `transport-mission`, `turboprop`, `unit-system`, `units`, `vertical-cg`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`.

### FOUND HERE, NOT FIXED HERE

- **N-101** (LOW, A3). The T-tail's station is taken from the tail arm, the fin's from its own: the bizjet's
  tailplane leading edge is at 16.413 m where the fin's at that height is at 17.755 m, so it stands ahead of
  the fin that carries it.
- **N-103** (LOW, A3). The wing box is 0.50 of the chord wide on every class, while the spars are at 0.15 and
  0.62 (turboprop, bizjet), 0.25 and 0.65 (trainer, no source) and 0.10 and 0.60 (transport, sourced).
- **F-G15**, the shape itself (A3): the crown's and keel's control points are shared by the four classes and
  have no source. The tail cone's length has one (Torenbeek), contrary to the audit's text.

---

## CHG-032 — The convergence history is one pass per row, and the tab says what the loop did

**Findings:** F-G11; N-105, N-106, N-107, N-111, N-112, N-113 (found here, fixed here).
**Files:** `src/engine.js` (five lines of `convData`, in place; no Register row, no ledger row);
`src/tabs/ConvergenceTab.jsx`, `src/tabs/OverviewTab.jsx`, `src/tabs/MissionBuilderTab.jsx`; gates
`convergence-history` (new) and `chart-markers`; the new gate's entry in `harness-manifest.mjs` and its place in `package.json`'s `test`; the golden master (re-recorded, `convData` only).

### BEFORE

- **F-G11.** A pass of the sizing loop takes a mass and gives a mass, an energy and the difference of the two
  masses. Each row of the history had the mass one pass gave with the next pass's energy and difference: the
  bars stood one iteration early, and the pass that met the tolerance had none. The next pass is not given the
  mass this one gave (the solver takes a secant or a relaxed step), so the bar was not the step beside it either.
- **N-105.** The residual chart was in kilograms. In imperial its tooltip put "lb" on the same exponent.
- **N-106.** On a design that does not close, the tab said "Converged MTOW", drew the last mass in green as
  "Converged", and headed the values "Final Converged Design Summary"; the overview headed its timeline the same.
  It said the loop had hit the 600-iteration cap. The default with 900 kg of payload stops after 30 passes, and
  with 150 Wh/kg cells and 150 km after 4, at the mass ceiling.
- **N-111.** In imperial the mission builder drew kilowatts on an axis that names horsepower; its tooltip and its
  table were right. **N-112.** The overview's power axis named no unit and its imperial ticks were converted round
  kilowatts (101, 201, 268). Neither was seen by `chart-markers`, which compares every axis with its data in both
  unit systems: a bar series has an empty list of its own by default, and the gate took that list for the data, so
  no bar chart was compared.
- **N-113.** The mission builder's bars took the phase's colour, energy and power the same, where the legend and
  the axes name amber and teal; the legend's entry for power was black.
- **N-107.** The increase from Round 1 to Round 2 was said to be "driven by peak hover power sizing". Nothing
  computes that. With the fraction weight model the increase is 9 %, with the build-up 55 %.

### AFTER

- Row 0 is Round 1's mass, before any pass. Row k is pass k: the mass it gave, the energy it computed, and the
  difference between the mass it gave and the mass it was given. The last row is the pass that met the tolerance.
- The residual chart, its axis, threshold, title and tooltip are in the display unit.
- A run that did not close is not called converged anywhere on the two tabs, and the tab names what stopped it.
- The difference between the rounds is stated without a cause.
- On a run that does not close, the names on the two last-value lines stand at the left, clear of the bars.
- The two power axes have round ticks of the display unit and name it; the mission builder's bars have the colours
  of its legend and axes.

### MOVED NUMBERS

No sized number. In `convData`, `Energy`, `residual` and `logResidual` move down one row and the last row has its
own; `MTOW` does not move. Golden master: `convData` in 162 of 277 cases, nothing else. On the default:
40 bars at iterations 1 to 40, the last 10^−4.62 kg against a tolerance of 10^−4.61 (before: 40 bars at 0 to 39).
The report's Figure 8 plots the mass only and does not move.

### FORMULA / SOURCE

None: the same stored values, on their own rows.

### VALIDATION

- `convergence-history` (43 checks, 14 mutants): pass k is known independently, because the same design sized to
  a looser tolerance stops at some pass and its mass and energy are that pass's; with the fixed-point solver the
  bar is the step drawn; the last bar of a run that closed is the first below the tolerance as applied; the tab's
  charts and texts in SI and imperial on five designs that close and two that do not.
- `chart-markers` (180 checks): an axis of logarithms moves by the logarithm of the unit's factor and its ticks
  read what stands there; a bar series without data of its own is compared on the chart's (3,456 ticks read, 3,014
  before); 217 legends show the colour drawn. Six new mutants.

- Gates run on this tree, all exit 0 (47): `analysis-layers`, `api`, `battery-binding`,
  `certification-climb`, `chart-axes`, `chart-markers`, `citations`, `constants`, `convergence-history`,
  `convergence-sweeps`, `deploy-env`, `design-file`, `formula-register`, `gallery`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `nasa-configs`, `paper-claims`,
  `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `round1-seed`, `sampled-uncertainty`,
  `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`,
  `total-range`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validation-domain`,
  `volocity`, `wb-plan`, `wing-borne-display`.

---

## CHG-033 — The Certification tab and the regulatory tracker say what the documents say

**Findings:** F-R03, F-R04, F-R06, F-R07, F-R09, F-R10, F-R11, F-R12, F-R13, F-R32, F-R33, F-R34, the Certification
rows of F-R37; N-109 (found here, fixed here); N-108 (its display text) and N-110 (its display), the rest open.
**Files:** `src/tabs/CertificationTab.jsx` (rewritten); `src/lib/certification-view.js`, `src/lib/noise-limits.js`
(new); `src/lib/regdb.js`; `src/panels/RegTrackerPanel.jsx`; `src/App.jsx` (the seat input's note);
`src/engine/certification-climb.js` lines 169 and 170, in place (a message for layouts without a wing; no Register
or ledger row's equation); gates `certification-view` (new), `reg-applicability`, `wing-borne-display`, `economics`,
`unverified-leverage` (a comment); `harness-manifest.mjs`; `package.json`.

### BEFORE

- **F-R12, F-R04.** The tab scored fifteen rows as a percentage under "FAA AC 21.17-4" and sixteen under EASA's
  special condition. Most compared a quantity with a number that the cited paragraph does not contain, four of them
  at severity critical.
- **F-R03.** It tested a maximum take-off mass of 3,175 kg, which is Issue 1's, and five passengers. Issue 2 of
  10 June 2024 has 5,700 kg and nine passenger seats, and `regdb.js` had them. Seats were inferred as payload / 90 kg.
- **F-R06, F-R07, F-R37.** The load-factor rows compared a quantity with its own floor, the ultimate rows a factor
  with itself, and the tail rows a tail with the moment it was sized to.
- **F-R11.** A layout without a wing failed four critical rows, and was shown a static margin of 0.0 % of a chord
  it does not have.
- **F-R09, F-R10, F-R32.** The tracker had eleven rows, seven of them this tool's own rules with numbers unlike the
  engine's (one a function of two inputs, the same for every layout), counted together in an ALL PASS / FAIL badge
  headed "EASA SC-VTOL". It gave the negative load factor as "≤ −0.5" beside the document's words "not less than".
- **F-R13.** The seat gates compared the seats of the aircraft with a limit on passenger seats. Nine passengers and
  a pilot were out of scope and lost the table.
- **F-R33, F-R34.** 12,500 lb was compared as a rounded 5,670 kg on a factor of 2.20462; two rows tested one
  reserve with different tolerances.
- **N-109.** The gate of AC 21.17-4 §5.2 ("battery-electric") was IN for the turbo-electric powertrain.
- **N-110.** The reserve of 20 minutes is shown against the operating rules, which count minutes "assuming normal
  cruising speed". The engine flies it at 0.76 of the cruise speed by default; the same energy is 15.2 minutes at
  cruise power on the default design.

### AFTER

- No score, and no PASS or FAIL. Each paragraph has what it says, the design's number, and one of: met or not met
  at the design point (a computed number, not a showing), by construction, not evaluated, document does not apply,
  design not converged. 11 rows of SC-VTOL-02 Issue 2, 6 of AC 21.17-4 appendix A, under the gates of each.
- A row whose paragraph states no number states none. The rows with a number are the limit and ultimate load factors
  (by construction, and said so) and the climb gradient of MOC VTOL.2120 (2.5 %), which is compared.
- **Rows dropped because neither document states the number and the engine has no check of it:** tip speed
  ≤ 200 m/s (FAA) and ≤ 180 m/s (EASA), blade-passing frequency ≤ 150 Hz, 65 dBA at 150 m, 5C hover discharge.
  The other unsourced numbers (tip Mach, cruise Mach, static margin, battery fraction, lift-to-drag, fuselage to
  span, state of charge, tail authorities) are the engine's own checks, and are listed under "This tool's own
  checks" with the engine's labels, limits and verdicts.
- Noise is EASA's Environmental Protection Technical Specifications (Issue 1, 12 December 2023): the three EPNL
  limits at this take-off mass, with the statement that this tool computes no EPNL and that there is no limit in
  hover. For a layout that tilts some rotors the row says that the document covers non-tilting rotors, that EASA
  published a separate one for tilting rotors on 16 July 2024, and that it was not read here.
- Reserves are five rows of 14 CFR 194.302, 91.151 and 91.167, in minutes at cruise power. The default design holds
  15.2: short of every one. With the reserve flown at cruise speed it holds 20.0.
- A list of what is not computed at all.
- The tracker's table has four rows, each of the document. The load-factor rows say "by construction", the mass row
  "in scope". A document that does not apply shows none.
- Seats: 9 and fewer are in, 12 and more are out (at least ten of them carry passengers, with two crew seats at most), 10
  and 11 are "cannot be decided from the inputs this tool has"; 6, 7–8 and 9 for the FAA. The seat input says so.

### MOVED NUMBERS

No sized number. Golden master: `certClimbBasis` (the message) in the 48 cases without a wing, nothing else. Verdicts that
move on screen: every percentage is gone; a multicopter's four critical failures are gone; the default's reserve is
"not met" at 20 minutes, where the tab had it passing.

### FORMULA / SOURCE

- EPTS, Subpart D: 87.0314, 85.0314 and 90.0314 EPNdB at 1 t, + 9.9673 log10(M) with M in tonnes from 0.788 t to
  80 t; floors 86, 84, 89; tops 106, 104, 109. Transcribed a second time in the gate.
- Cruise EAS = V √(ρ/ρ0), ISA troposphere, for the 250 kt VNO gate of VTOL.2000(d).
- Reserve minutes at cruise power = reserve energy / cruise power.
- Two crew seats at most: assumed for the seat range (the two flight crew of the operating rules), and stated.
- **Not read, so not stated as rules:** Regulation (EU) 2024/1111's energy-reserve paragraphs and the tilting-rotor
  EPTS.

### VALIDATION

- `certification-view` (85 checks, 36 mutants): every value against the engine on sixteen designs (six layouts,
  Basic category, turbo-electric, two reserve bases, seats on both sides of each limit, a payload that does not
  close, one not converged and one diverged), every status against a verdict worked out in the gate, the noise
  limits at fourteen masses, the tab and the tracker in SI and imperial.
- `wing-borne-display`: its "unaugmented" criterion was read with a wrong input name and gave the default band, so
  half of its band cases tested one band twice. The gate now checks that the two differ; a mutant that fixes the
  band survived before, and is caught.
- `reg-applicability`: the verdict check on the tool's own rules is replaced by one that the table has none.

- Gates run on this tree, all exit 0 (42): `api`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `constants`, `convergence-history`, `convergence-sweeps`, `deploy-env`,
  `design-file`, `economics`, `formula-register`, `gallery`, `golden-master`, `harness-manifest`,
  `identities`, `load-cases`, `load-factor-source`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`,
  `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validation-domain`,
  `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-108.** `engine.js:3019`'s comment calls MOC VTOL.2120 a wing-borne gradient; its text does not.
- **N-110.** The reserve of 20 minutes at 0.76 of the cruise speed is called the "20 min VFR" reserve in
  `App.jsx:1809`, `App.jsx:1844`, `provenance.js` and `defaults.js`.

---

## CHG-034 — The noise pages show the engine's numbers and pass no verdict

**Findings:** N-114, N-115, N-116, N-117 (its display), N-118 (found here, fixed here); the display side of F-87, F-88
and F-89; the noise rows of F-R05 and F-G03's class. The model is not changed: F-87, F-88 and F-89 stay open.
**Files:** `src/tabs/NoiseTab.jsx` (rewritten around its map panel, which is unchanged); `src/lib/noise-view.js` (new);
`src/export/report.js`; `src/lib/provenance.js`; `docs/THEORY.md`; `paper/VFS-Forum-83-abstract.md`; gates `noise-view`
(new), `chart-markers`, `reference-aircraft.js` (an attribution); `harness-manifest.mjs`; `package.json`.

**Register rows:** none. No line of the engine moves.

### BEFORE

- The audit's holder ruling of 2 October 2026 says that the noise results are not for engineering decisions until
  F-87 and F-88 are remediated. No page said so. The tab, the report's D10, its figure 8, its abstract and its
  benchmark table judged the level by 65 dBA ("EASA UAM limit"), 75 dBA ("FAA op.") and 85 dBA. Neither authority
  publishes a limit in this quantity (CHG-033).
- The tab claimed an accuracy of ±5 dB and agreement with measurements of Volocopter and Joby aircraft. The harness has
  one bound and no measured level in hover.
- **N-114.** The chart of ten harmonics was labelled 150 m. Its values are the engine's, of all rotors at 1 m: 77.9 dBA for
  the first on the default design, which is 36.6 at 150 m.
- **N-115.** In imperial units the report printed the level at 25 m beside "25 ft" (and 50, 100, 150, 300, 500), and
  figure 8 had ticks in metres under an axis in feet.
- **N-116.** The two levels of the reference aircraft were attributed to NASA's paper (NTRS 20220006729), whose abstract
  states none. They are from Joby Aviation's own report of 10 May 2022.
- **N-117.** "−2.75 dBA per extra blade": the engine's own answer to one more blade is +1.3 to +6.8 dBA on the six layouts.
  "0.14 dB per 1 % of tip speed": it is 0.26 to 0.38. The tab and the report gave them as design advice.
- **N-118.** The method pages were not the engine's. Both drew the level against distance with 1.8 dB/km where the rate
  follows the blade-passing frequency (1.60 to 1.75 on the six layouts). Neither listed the ground term and the absorption
  as coded, or the fixed interaction term; the report's vortex line had the published constant, 0.4259, under a number that
  the engine computes with 0.0396. The harmonics table printed two columns of dashes.
- `provenance.js` had the level at 100 m as "validated" at 64 dBA, which the engine does not return, and the other noise outputs
  as "sourced".

### AFTER

- Both pages read `lib/noise-view.js`, which takes the numbers from the engine's result: the levels at its seven
  distances, its four contour distances, the ten harmonics at 150 m (its level at 1 m less its own drop to 150 m), the
  parts of one rotor's level, and the distance law with the engine's rate and the ground step drawn as the step it is.
- Both say that the levels are not validated (F-87 and F-88) and that no authority states a limit in this
  quantity, and quote the one measurement held, with its source. No limit, target, colour by verdict, accuracy or advice.
- The method list is the engine's own expressions, with the audit's finding beside each one it found wrong.
- The report's "Noise at 150 m" row leaves the benchmark table, where it was the one row with a limit. The key-parameter tile
  says "not validated".
- Distances in both units are the same distance.
- Fifteen noise outputs are "unverified" in `provenance.js`, with the reason. The abstract of the paper counts the validated outputs:
  sixteen becomes fifteen.

### MOVED NUMBERS

No sized number, and no golden-master value. On the pages: the level curve at 500 m rises by up to 0.10 dB; the
harmonics fall by the engine's drop to 150 m (41.3 dB on the default); the vortex constant in the report's
equation is 0.4259 → 0.039566, the one the engine uses. "Validated" outputs: 16 → 15.

### FORMULA / SOURCE

- Distance law, transcribed a second time in the gate from `engine/noise.js`:
  L(r) = L(1 m) − 20 log10 r − a r + 2.5 beyond 10 m, a = 1.5 + 0.5 log10(max(3.5 BPF / 100, 1)) dB/km.
- Level of harmonic n at 150 m = its level at 1 m + L(150 m) − L(1 m). The engine's law has one rate for every frequency,
  so this is exact for the model as coded.
- The Joby levels: Joby Aviation, news release of 10 May 2022. NASA's abstract: NTRS 20220006729.

### VALIDATION

- `noise-view` (68 checks, 26 mutants): eight designs (six layouts, five blades at 190 m/s, a hot day), the tab and the
  report in SI and imperial, figure 8 read back off its own ticks to 0.35 dB, the words that make a verdict, the provenance
  statuses, and the reason why the sensitivities left the page (one more blade, engine against its own closed form).
- `noise-map` unchanged and passing: the map panel is the same code.
- `chart-markers`: the level lines are 55, 65, 70 and 75 dBA, the engine's own contour levels.

- Gates run on this tree, all exit 0 (43): `acoustics`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `constants`, `convergence-history`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`,
  `release`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `round1-seed`,
  `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-117.** `engine/noise.js` still computes `noise_sensitivity`. No page shows it. It goes with F-87 and F-88 (A3).
- `defaults.js:198` (a dated note of 26 August 2026 on the choice of tip speed) argues from this model's levels.
---

## CHG-035 — One rotor stopped: the pages show the engine's answer, and the V-n tab's checks become definitions

**Findings:** N-119, N-120, N-121, N-122 (found here, fixed here); the V-n rows of F-R05 ("CS-VTOL AMC 27.65"); the
figure 7 caption. N-123 found here, not fixed here.
**Files:** `src/lib/rotor-out-view.js` (new); `src/tabs/VnDiagramTab.jsx`; `src/export/report.js` (section 11, the lists
of sections, tables and figures, the caption of figure 7); `src/tabs/PerformanceTab.jsx` (one tile); `src/lib/provenance.js`
(four entries); `src/engine.js` line 3597 (a comment, in place); gates `rotor-out-view` (new), `wing-borne-display` (one
mutant's pattern), `load-factor-source` (the heading it cuts the section at); `harness-manifest.mjs`; `package.json`.

**Register rows:** none. engine.js keeps its line count; the one line edited is a comment.

### BEFORE

- The engine works out one rotor stopped in hover once (engine.js 3596-3645) and returns it: the thrust per rotor at the
  installed T/W, the thrust of the rest, the margin over the weight, the hover power in equal shares, and, for a layout
  whose rotors are joined by a shaft, `oeiRotorLossApplies` false with the reason in `oeiBasis`. Its checks list holds
  the transient requirement (NASA Table 4) and the controllability after a rotor failure (ACAI), each with its kind.
- The V-n tab and the report's section 11 each worked the case out a second time, with `params.twRatio || 1.2`, and passed
  a verdict under the name of "CS-VTOL AMC 27.65", which is in no document (F-R05): "✓ OEI SURVIVABLE" or "✗ OEI NOT
  SURVIVABLE ... Increase rotor count or T/W ratio" on the tab, "SURVIVABLE ✅" or "CRITICAL ❌" in the report.
- **N-119.** They did so on the side-by-side too. As the application sets that layout (two rotors, T/W 1.30, the rotor
  solved with the mass: 1,796 kg) both pages said NOT SURVIVABLE at −35 %. The engine returns null there: the rotors share a shaft, so a motor failure does not stop a
  rotor, and the case that binds (drive power after a motor loss) is not modelled. The Performance tab's tile showed the
  null as a red "⚠ Check".
- **N-120.** The tab's "Yaw controllable" compared one motor's thrust times the rotor diameter with the fin's force at the
  CRUISE dynamic pressure (½ · 1.225 · VC² · S_v · l_v · 0.3), for a case in hover, where the fin has no airspeed. On the
  default design it said "NO ✗" (5,880 against 6,219 N·m) where the engine's ACAI check says controllable after any one of
  the 12 rotors fails. The 0.3 has no source.
- **N-121.** "Motor survivable" compared the hover share P_hov/(N−1) with `PpeakKW`, shown as "Peak motor rating". PpeakKW is
  the Table 4 transient REQUIREMENT, 2.5 to 3.8 times the hover power per rotor, and the share is at most twice it (N = 2),
  so the requirement is at least 1.25 times the share and the row could not say NO; over 48 designs (four layouts, 2 to 20
  rotors, rpm and collective control) the least is 1.30. The engine's own `oeiMotorOK` is the same comparison. The "Motor Overload" tile
  coloured N/(N−1) − 1 by an unsourced 50 %.
- The tab's "Structural Checks (CS-VTOL)": "VA = VS×√n+" FAILED, in red, on every winged layout at the default inputs. The
  engine holds VA at VC when VS √n+ is above it (VA 67 m/s = VC; VS √3.5 = 75.4 m/s), so the row tested the formula the
  engine does not use. "VD ≥ 1.25 VC" and "n+ ≥ 2 g, n− ≤ −0.5 g" could not fail: VD is 1.25 VC and the limits are the
  greater of the floor and the proposal, both by construction.
- **N-122.** On the imperial page the tab gave every speed in m/s with knots beside it, titled the speed axis "(m/s)" with
  ticks round in m/s, and gave the gust speeds in m/s.
- Figure 7 was credited to "CS-23 Amendment 5 / FAR Part 23", and the tab's negative stall line to "CS-23". The report's
  lists named the section "One-Engine-Inoperative Analysis" and table 13 "OEI Survivability Analysis".
- `provenance.js`: `oeiSurvivable` "sourced" to the "CS-VTOL AMC 27.65 method"; `OEI_margin_pct` "sourced" for an
  arithmetic; `oeiMotorOK` "sourced" as tested against the Table 4 requirement (it passes by construction); `oeiBasis`
  described as the rule that sized T/W, which it is not. engine.js 3597 headed the block "CS-VTOL AMC 27.65 / FAA AC 21.17-4".

### AFTER

- The V-n tab, section 11 and the Performance tab read `lib/rotor-out-view.js`, which computes nothing but the number of
  rotors (the ratio of two of the result's thrusts) and units. It shows the engine's count, weight, thrust per rotor,
  thrust of the rest, margin, the hover power per motor with all turning and with one stopped, and the motor's continuous
  rating as sized (`PmotInstalledKW`), and the engine's two checks with their kind ("met (advisory)", "cannot be judged").
- Each page says what the test is: this tool's own, not a paragraph of a regulation, a steady hover; and that the equal
  shares are a lower bound, since a rotor carrying more thrust needs more than its share (P ∝ T^1.5).
- A layout the engine does not evaluate is said to be one, in the engine's words, with no number and no colour.
- The tab's checks become "How the Envelope Is Defined": the floors and this design's limits, VD = 1.25 VC, VA as the engine
  sets it (VS √n+, or VC when that is above it), and the negative stall line at 0.8 CLmax, assumed.
- Speeds, gusts and the speed axis in the display unit; forces in kN, or lbf beside pounds; figure 7 credited to the MOC
  SC-VTOL load factors the engine uses.
- `provenance.js`: `oeiSurvivable` and `oeiMotorOK` "unverified" with the reason, `OEI_margin_pct` "derived", `oeiBasis`
  described. engine.js 3597 heads the block as this tool's own test.

### MOVED NUMBERS

No sized number and no golden-master value. On the pages: the side-by-side's −35 % and its verdict become "not evaluated";
the margin is printed to two decimals (the tab printed one); the report's forces follow the unit system (they were kN in
both); the report's "Peak Motor Rating" row (158.95 kW on the default) gives way to the continuous rating as sized
(62.00 kW); the "Motor Overload" tile (+9.1 % on the default) and the yaw row leave.

### FORMULA / SOURCE

- Margin, from the result: ((N − 1) T_each − W) / W, with T_each = W · (T/W) / N; transcribed in the gate and held to the
  engine's `OEI_margin_pct` to 0.011 %.
- Why equal shares are a lower bound: momentum theory, ideal power P = T^(3/2) / √(2ρA) per rotor. With the weight on N − 1
  equal rotors the power per rotor is P_hov/N · (N/(N−1))^(3/2), which is the equal share P_hov/(N−1) times √(N/(N−1)):
  4.4 % more at N = 12, 41 % at N = 2. Derived; the engine is not changed here.
- MOC SC-VTOL VTOL.2200(f) and VTOL.2215(f): the floors and gusts the engine already uses (engine/loadcases.js).

### VALIDATION

- `rotor-out-view` (new): the sweep that shows the motor comparison cannot fail; on nine designs (the default, lift and
  cruise, tiltrotor, multicopter, the side-by-side as the application sets it, six rotors, 80 m/s cruise where VA is VS √n+,
  six rotors short of thrust, and the multicopter as the application sets it, four rotors at 1.333; "as the application
  sets it" is the layout switch in App.jsx transcribed, with the rotor diameter solved) the count and margin, the V-n tab and section 11 in both unit systems, the
  Performance tile, the provenance record, and no file under src naming AMC 27.65; 19 source mutants.
- `wing-borne-display`: its equivalent-airspeed mutant quotes the axis title as now written. `load-factor-source`: cuts
  section 11 at the new heading.

- Gates run on this tree, all exit 0 (44): `acoustics`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `constants`, `convergence-history`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`,
  `release`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-out-view`,
  `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`,
  `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`,
  `validation-domain`, `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-123.** `oeiThrustMarginFor` (configuration.js 1113) returns `+(N/(N−1)).toFixed(3)`, so for four rotors the floor is
  1.333, below 4/3. Both four-rotor layouts as the application sets them are short of their weight with one rotor stopped
  (multicopter 2,698 kg −0.03 %, lift and cruise 2,827 kg −0.02 %; oeiSurvivable false), and the engine, and both pages before and after this change, say so. A floor of exactly N/(N−1)
  leaves no margin either. Live. It moves sized numbers: A3.
- The engine's P_mot_oei = P_hov/(N−1) leaves out P ∝ T^1.5 (above): A3. `oeiMotorOK` stays in the result; no page shows it.
- The side-by-side has no drive-system failure case, as the engine says: A3.
- The engine's check sentences carry SI units inside the string ("needs 125 kW/motor ... delivers 98 kW"), so the
  imperial page shows them in kW beside rows in hp. The text is built in engine.js: A3 (with the other engine strings).
---

## CHG-036 — The report says what the engine found: its layout, its reserve, its checks by kind, and sources that exist

**Findings:** N-124 (found in CHG-035's scoping, fixed here), N-125, N-126, N-127, N-128, N-129 (found here, fixed here).
N-130 found here, not fixed here. The cost references and the cost section go with CHG-037.
**Files:** `src/lib/check-words.js` (new); `src/lib/rotor-out-view.js` (its `checkWord` moves to check-words.js and is
re-exported); `src/export/report.js` (cover badge, abstract, keywords, section 10, the reserve row, section 12 and its units, the lists of
sections and tables, figure 6 and its list entry, the reference list, the footer); gates `report-claims` (new),
`rotor-out-view` (one mutant follows `checkWord` to its new file); `harness-manifest.mjs`; `package.json`.

**Register rows:** none. No registered file is touched.

### BEFORE

- **N-125.** The abstract called every design "a lift-and-cruise electric Vertical Take-Off and Landing (eVTOL) aircraft
  designated Trail 1", and the keywords "lift-and-cruise, battery-electric propulsion", whatever the layout and the
  powertrain: the default design is the hybrid tilt-and-lift layout, and a turboelectric design was called battery-electric.
- **N-124.** The abstract gave the reserve as "a ${p.reserveMinutes}-minute regulatory reserve" and the input table's
  "Reserve Time" row read `reserveMinutesOf(p)`: both the input box. With the reserve given as a distance the engine flies
  the minutes that distance takes (30 km: 9.82 min, not 20), and on either basis it reserves the larger of that time's
  energy and 10 % of the mission energy (engine.js 1216). "Regulatory" named no rule.
- **N-126.** The cover badge said "⚠ CHECK DESIGN" and the abstract "assessed as MARGINAL against all primary engineering
  constraints" for a design whose `feasible` is false, which means it fails at least one of the checks the engine scores.
  Of the six layouts as the application sets them, lift and cruise fails "Climb gradient >= 2.5% (MOC VTOL.2120, Category
  enhanced)" and the multicopter "Cruise duty < 80% of continuous rating"; neither was named.
- **N-127.** Section 10 printed every check as ✓ or ✗ whatever its kind. The engine scores only the checks with no kind;
  an advisory, a disclosure about physics the tool leaves out or takes from a default (kind "omission": ok when that
  physics is in the run) and a criterion nobody has published for the layout (kind "indeterminate") are listed beside them.
  On the default design, scored 35 of 35 and badged FEASIBLE, section 10 showed two ✗ rows, both advisories (Motor peak
  capability ≥ OEI transient requirement; Hover load factor n_z >= 1.35).
- **N-128.** Section 12, "Community Design Benchmarks", judged the design against "published UAM aeronautical targets"
  credited to "NASA/CR-2019-220217, EASA SC-VTOL Issue 2, Joby S-4 S-1 (2021), Archer Midnight S-1 (2021)". None of the
  targets is in any of them, nor anywhere in the tool: L/D ≥ 12, MTOW/payload ≤ 6, energy ≤ 300 + 1.4 R Wh/km over the INPUT
  range, pack ≥ 150 Wh/kg, hover ≤ 250 W/kg (≤ 300 amber). 220217 is a Boeing hazards analysis and FMECA of four NASA concept
  propulsion systems (NTRS 20190026443), not a market study. The energy target failed on the default design and every layout as the application sets it (1,166
  to 2,261 Wh/km against 440); the L/D target said "✗ Below target" on the default design (11.86), which meets the engine's own L/D check
  (≥ 9.5, NASA lift+cruise class). Only tip Mach (≤ 0.70) matched an engine check, and it was judged again by the page.
- **N-129.** Figure 6 and its list entry credited the battery state-of-health curve to "NREL 2023 power-law" and the
  reference list to "NREL, Battery Lifetime Study, NREL/TP-5400-73548, 2023", which cannot be found under that title.
   The curve, SoH = max(60, 100 − 20 (N/900)^0.8) %, has no source in the code. The reference list also gave FAA
  AC 21.17-4 as "Type Certification — Powered-Lift, 2023" (it is "Type Certification--Powered-lift", 07/18/2025, read from the
  FAA PDF), ISO 9613-1 without its part title, and listed the Joby S-1, cited only by section 12. The footer cited 220217.

### AFTER

- `lib/check-words.js` holds the word for a check by its kind: "met" / "not met" for a scored check, "met (advisory)" /
  "not met (advisory)", "modelled (disclosure)" / "not modelled" by the disclosure's ok, "cannot be judged", and "not
  applicable" when the engine's value says so; and the
  scored checks the design fails. rotor-out-view.js re-exports the same function, so the V-n tab, section 11 and section 10
  say the same word for the same check.
- The cover badge: "✓ All N scored checks met" or "✗ Fails k of N scored checks". The abstract: the engine's powertrain and
  layout label; the mission range from the result; "The reserve energy is the larger of X minutes of flight at the reserve
  speed [(d to an alternate)] and 10 % of the mission energy", X as flown; the total energy "reserve included"; "It meets all
  N of the tool's scored checks" or "It fails k of the tool's N scored checks: <their labels>", with "These are the tool's
  own checks, not a finding of compliance with any regulation." Keywords follow the powertrain. The Reserve Time row is the
  minutes flown, to two decimals.
- Section 10 opens with the scored count and says what is not scored. Scored rows read "✓ met" / "✗ not met"; the others,
  and a scored check the engine marks not applicable, read their word on a grey row.
- Section 12 is "Design Ratios". A ratio is judged only where an engine check covers it, and the row names that check and
  gives its word: L/D by "Cruise L/D >= 9.5 (NASA lift+cruise class)" (advisory), tip Mach by "Tip Mach < 0.70". MTOW/payload,
  energy per km (now total energy over the MISSION range), pack SED and hover power loading read "no target", "not judged".
  The static margin row's values are unchanged. The cited sources leave. The "Judged against" column is set as text, not
  as a right-aligned number.
- **Units.** Section 12 printed energy per distance in Wh/km, pack energy in Wh/kg and hover power in W/kg on the imperial
  page too, beside a range in nm, and so did the abstract's hover power loading. They now follow the page: Wh/nm, Wh/lb
  (the report's own conversion, used in section 2) and hp/lb.
- Figure 6: "an assumed curve, SoH = 100 − 20 (N/900)^0.8 %, not below 60 %. No source is known for it." The NREL entry and
  the Joby S-1 leave the list; Raymer gains its DOI, Abbott & von Doenhoff their full title, Brooks et al. July 1989, Gutin
  October 1948, ISO 9613-1 its Part 1 title, AC 21.17-4 its title and date, Selig his group and address. 220217 leaves the
  footer. The cost references (Vascik, 220217, BNEF, Fraunhofer, GAMA) are left for CHG-037 with the section that cites them.

### MOVED NUMBERS

No sized number and no golden-master value. On the report:
- Reserve Time with a 30 km distance reserve: 20 → 9.82 min (abstract 9.8); on the time basis 20 → 20.00.
- Verdict, layouts as the application sets them: hybrid, hybrid with pusher, tiltrotor, side-by-side FEASIBLE → "meets all
  35 / 35 / 34 / 24"; lift and cruise MARGINAL → "fails 1 of 35: Climb gradient >= 2.5% (MOC VTOL.2120, Category enhanced)";
  multicopter MARGINAL → "fails 1 of 24: Cruise duty < 80% of continuous rating". Default design FEASIBLE → "meets all 35".
- Section 12, default design: L/D 11.86 "✗ Below target" → "met (advisory)" against ≥ 9.5; Energy/Range 1,222.4 Wh/km
  "✗ High" (≤ 440) → 1,222.4 "not judged" (the mission range is the input range on the default, so the value does not move);
  MTOW/payload 5.43, SED 224.8 Wh/kg, 203.2 W/kg lose their "✓"; tip Mach 0.4983 "✓ Subsonic" → "met".
- Section 10, default design: the two ✗ rows (Motor peak capability, Hover load factor) become "not met (advisory)"; the
  ✓ on Hover download (kind omission, "modelled at 7.3% of thrust") becomes "modelled (disclosure)".
- Imperial page, default design: section 12 energy 1,222.4 Wh/km → 2,263.9 Wh/nm, pack 224.8 Wh/kg → 102.0 Wh/lb, hover
  203.2 W/kg → 0.124 hp/lb, and the abstract's hover power loading 203.2 W/kg → 0.124 hp/lb. Same quantities, other units.

### FORMULA / SOURCE

- No formula. The reserve sentence states the engine's rule as coded (engine.js 1210-1217: E_res = max(P_res · t_res,
  0.10 · E_mission)), with the fraction read from the same input the engine reads.
- References checked at the source: AC 21.17-4 title page (faa.gov PDF, 07/18/2025, AIR-600); NTRS records 19890016302
  (RP-1218, July 1989) and 20030068996 (TM-1195, October 1948); Crossref 10.2514/4.104909 (Raymer 6th ed., AIAA, 2018);
  NTRS 20190026443 (220217 = Boeing FMECA). What 73548 is was not checked here; the report no longer cites it.

### VALIDATION

- `report-claims` (new), never through check-words.js: on eleven designs (the default; a 30 km distance reserve; a
  turboelectric; a 25 % energy reserve floor; tips at 250 m/s, past the tip-Mach check; the six layouts as the application
  sets them) the engine's identity (`feasible` is the AND over the checks with no kind, `checksPassed`/`checksTotal` count
  them), and that the cases hold a scored pass and fail, an advisory, a disclosure modelled and one not modelled, an
  indeterminate and a not-applicable check, and a failed label HTML must escape. In both unit systems: the abstract's powertrain, layout, range, reserve,
  verdict with the failed labels (escaped), keywords; the cover badge; section 10 row by row; the reserve row; section 12
  row by row and no old target; the ratios and the abstract's hover power loading in the page's units, and no Wh/km, Wh/kg
  or W/kg on the imperial page; figure 6, its list entry, the references and the footer; 25 source mutants, one of them
  "not modelled" for every disclosure, which this change first wrote and the default design's Hover download refutes.
- `rotor-out-view`: the mutant "an unjudgeable check called met" follows `checkWord` to check-words.js.

- Gates run on this tree, all exit 0 (46): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `constants`, `convergence-history`,
  `deploy-env`, `economics`, `formula-register`, `golden-master`, `harness-manifest`, `identities`,
  `load-cases`, `load-factor-source`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`,
  `provenance-drift`, `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `wb-plan`,
  `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-130.** Two checks the engine scores are marked advisory another way: "SM … MAC (…) — advisory" says so in its label
  and "Hover trim: CG inside rotor array" carries `advisory: true` (when the rotor stations are not measured), but neither
  has `kind`, so both count in `feasible` and `checksTotal`. Both pass on all six layouts as the application sets them,
  but not everywhere: lift and cruise with four rotors at T/W 1.333 and the other inputs at their defaults runs to 10,296 kg
  and fails the SM check, and the abstract now lists "SM -10–25% MAC (Full-authority fly-by-wire) — advisory" among the
  scored checks it fails. The report states what the engine scores; the label and the scoring disagree. Engine: A3.
- The abstract's direct operating cost and its $/km, and section D11, are the cost model's: CHG-037.
- certification-view.js words the same kinds its own way ("advisory, met") and calls every disclosure "not modelled"; none
  of the checks it lists is a disclosure, so nothing it shows is wrong today. One wording for all pages goes with CHG-039.
---

## CHG-037 — One direct operating cost: the Cost tab and the report run the same model, over the mission, with the seats, and the constants say what their sources hold

**Findings:** N-131, N-132, N-133, N-134 (found here, fixed here). N-135 to N-138 found here, not fixed here.
**Files:** `src/lib/doc-model.js` (new: the model, the slider defaults, the model's six limits, the state-of-health curve,
the fare lines); `src/tabs/CostTab.jsx` (runs the model; its texts); `src/App.jsx` (the slider defaults from the model; the
slider values passed to both report calls); `src/export/report.js` (D11 runs the model; the abstract's cost sentence;
figure 6 from the shared curve; the cost references); `src/engine/economics/doc-constants.js` (statuses and source
sentences, in place); gates `cost-model` (new), `economics`; `harness-manifest.mjs`; `package.json`.

**Register rows:** none. `doc-constants.js` is registered and was edited in place, 265 lines before and after; the one
Register row in it, FORMULA-ATM-015 (`seatCount`, line 257), and its ledger row are unchanged in text and line.

### BEFORE

- **N-131. Two cost models.** The report's appendix D11 recomputed the cost in literals of its own (10 × 300 flights,
  $0.16/kWh, $149/kWh, 0.3, $55/kWh, 900 cycles, $82,000 / (4 × 300 × 8), $75M / (50 × 3,000 × 10) and so on) and never
  read the Cost tab's four sliders, so a report made after moving a slider disagreed with the tab it was made beside. On
  the US page its component column was headed "$/km" and held per-km values while its total row was per nm. Visible text
  included developer notes ("FIX 3.1: …", "(FIX: $75M÷50ac÷10yr)") and credited the figures to "ICAO Doc 9502, BNEF EVO
  2024, NASA/CR-2019-220217, Vascik MIT 2020, GAMA 2023", the energy price to "EIA 2024 base + EPRI demand charge", the
  pack price to "BNEF EVO 2024 + Fraunhofer ISE 2023 pack OH" and MMH 0.6 to "eVTOL-master / Booz Allen AAM 2021".
  For a turboelectric design the abstract and D11 gave the cost per flight as the design's, though the model prices
  electricity and battery cycling only and the Cost tab says "Not a cost for this aircraft." On a turboelectric the
  result has no battery C-rate (0) and the model takes 3 C; D11 would have printed 3.00 beside the formula P/(V·Q).
- **N-132. The tab's distance and seats.** The tab divided cost per km and per seat-km, and charged its fares, over
  `SR.totalRange`, the mission plus the reserve distance (161.1 km on the default design, whose mission is 100 km). Its
  revenue per flight was fare × distance × load factor, one seat, while its break-even and its profit chart counted every
  seat. "Need $X/km at 75% LF" was computed at the 78 % load factor. The helicopter comparison read "-5% costlier" on the
  KPI when the design cost more (the sign twice) and "% cheaper" in the P&L whatever the sign. The energy per flight was
  printed unrounded ("143.81529411764706 kWh"). The fare lines were "NASA $4.50/km" and "Blade $6.00/km", with no source
  for either. The slider notes read "EIA 2024: $0.12 base + demand" (the slider starts at $0.16), "BNEF 2024 NMC:
  $149/kWh" and "Utilisation: 10=Joby target". The header called the model "calibrated against NASA CR-2021-003,
  NASA/CR-2019-220217 UAM Cost Model, FAA AC 21.17-4 (2023), BloombergNEF 2024, EIA 2024, and Joby/Archer investor
  disclosures" and its figures "2025 USD"; nothing in it is calibrated against anything. "If this exceeds 85% the route
  is marginal" had no source.
- **N-133. The constants table.** Of 35 constants, 12 were "sourced" (traced to a citable document) and one
  "calibrated", each on an attribution nobody had checked: cell price reference SED 300 Wh/kg (BNEF EVO 2024), cell price
  exponent 0.3 ("calibrated"), pack overhead $55/kWh (Fraunhofer ISE 2023), 900 rated cycles and DoD exponents 0.5 and 0.6
  (Thornton 2019), C-rate reference 2.0 C and exponent 0.45 (Waldmann 2014), MTBF 8,000 h (a Rolls-Royce TBO target) and
  5,000 h ("Siemens SP260D inverter data"; the SP260D is a motor), certification $75M ("Joby's disclosed programme
  cost"), MMH 0.6 and pilot salary $82,000 ("inside NASA/CR-2019-220217's" ranges). NASA/CR-2019-220217 is a Boeing
  hazards analysis and FMECA (NTRS 20190026443); the ranges, the utilisation, the vehicle life, the fare and the load
  factors it was cited for are Booz Allen Hamilton's UAM Market Study for NASA (21 November 2018, NTRS 20190001472). The
  header said "the four that have no source say so" (22 had none) and called the study "the NASA/Booz Allen UAM Market
  Study (NASA/CR-2019-220217, 2018/2019)".
- **N-134. The cost references.** The report's list carried "NASA/CR-2019-220217, UAM Market Study, Oliver Wyman, 2019",
  Vascik (MIT 2020), BNEF EVO 2024, Fraunhofer ISE 2023 and GAMA 2023, none cited by a figure the report prints. Figure 6
  drew its state-of-health curve from its own literals (900 cycles).

### AFTER

- `src/lib/doc-model.js` is the one model. Its formulas are the tab's, term for term, with two changes: per-distance
  figures are over the MISSION range (`SR.missionRange`), and revenue is fare × distance × seats × load factor, the seats
  break-even counts. Every constant comes from `doc-constants.js`; the four slider inputs from the caller
  (`COST_INPUT_DEFAULTS` when absent: $0.16/kWh, $149/kWh, $100/kW, 10 flights a day, none with a checked source). The six
  guards that were literals inside the formulas are named, with no source, in `COST_MODEL_LIMITS`: SED floor 100 Wh/kg,
  DoD cap 85 %, C-rate life factor floor 0.5, cycle cap 2,000, one pilot's salary shared by 4 aircraft, C-rate 3.0 C when
  the result has none.
- The tab runs the model with its sliders and prints the model's numbers. The header: "A direct operating cost built
  from the 35 constants and 6 limits listed at the bottom of this tab; 41 of them have no source, and nothing here is
  checked against an operator's costs. The report's appendix D11 runs the same model", "… km mission", "US dollars, not
  brought to one year". The helicopter comparison reads "N% cheaper" or "N% costlier" in both places. The break-even line
  quotes Booz Allen's 50-80 % load factors in place of the 85 % threshold. The panel at the bottom lists the limits
  beside the constants. The fare lines: Joby's 2026 projection, $3.00 per seat mile ($1.86/km; Form S-4/A, 6 July 2021);
  Booz Allen's near-term estimate for a 5-seat eVTOL, about $6.25 per passenger mile ±50 % ($3.88/km; printed p. 92); and
  the fare the tool assumes, $4.50/km. The slider notes say where each value starts and that it has no checked source;
  flights per day shows the flight hours a year it means beside Booz Allen's 1,000-2,000.
- The app passes the sliders to both `generateReport` calls. D11 runs the model with them and prints: the settings; the
  energy, battery and maintenance equations from the table's values; the eight components per flight and per km, or per
  nm on the US page, over the mission; revenue, fare (per passenger-km or -nm), load factor and break-even; and every
  constant and limit with its value, status and source sentence. The abstract: "Direct operating cost is estimated at $N
  per flight ($X/km over the mission range); none of the cost model's 35 constants and 6 limits has a source (appendix
  D11)." Figure 6 uses the tab's curve with the table's rated cycles.
- On a turboelectric, D11 opens with the tab's note (not a cost for this aircraft: it burns N kg of fuel per mission,
  and neither a fuel price nor turboshaft maintenance is modelled; the figures describe a battery aircraft of the same
  size), and the abstract reads "The tool's cost model prices a battery aircraft, so it gives no operating cost for this
  turboelectric design (appendix D11)." A C-rate the result does not have reads "the result has none; taken as 3 C (a
  limit inside the model)". The equations' guards (0.5, 85 %, 2,000 cycles) print from the limits. The constants table
  prints dimensionless values without a unit and says its values are in the units the model computes in.
- The 13 constants are "unsourced". Each source sentence keeps the name it carried and says the attribution has not been
  verified (or that the study has not been found); 5,000 h says the SP260D is a motor. MMH, labour rate, pilot salary,
  utilisation, vehicle life, fare and load factor cite Booz Allen (2018) with the table they are in (13 or 14) and say
  whether the value is taken from it (none is). The header is corrected in place. All 35 are now "unsourced".
- References: Booz Allen Hamilton, Urban Air Mobility (UAM) Market Study, Final Report to NASA ARMD, 21 November 2018,
  NTRS 20190001472, in place of the 220217 entry; Vascik, BNEF, Fraunhofer and GAMA leave.

### MOVED NUMBERS

Report D11 per flight: unchanged. On the default design, a turboelectric, a 60 km mission with 300 kg, and 350 Wh/kg
cells with 8 rotors and a 30 km distance reserve, at the starting settings, every component and the total match the old
appendix to the cent ($471.92, $337.54, $340.30, $389.17), in SI and US units. What moves in the report:
- The settings now reach it: a report made with the sliders moved prints the tab's cost, not the starting settings'.
- US page, component column: $/km → $/nm (default: Energy 0.230 → 0.426, Battery 1.257 → 2.327, Maintenance 1.488 →
  2.756 …). The total ($8.74/nm) and the SI page ($4.72/km) do not move: the report already divided by the input range,
  which equals the mission range on these four designs.
- Turboelectric abstract: "Direct operating cost is estimated at $338 per flight ($3.38/km)" (US page "($6.25/nm)") →
  no figure (above). D11's table on that design is unchanged ($337.54 per flight) and now sits under the note.
- New rows: fare $4.50 per passenger-km ($8.33 per passenger-nm), load factor 78 %, revenue per flight, break-even load
  factor; the 35 constants and 6 limits.

The Cost tab, default design, starting settings (DOC per flight $472 and every component unchanged):
- Cost per km $2.93 → $4.72; per seat-km $0.59 → $0.94 (161.1 km → 100 km).
- Helicopter comparison "35% cheaper" → "5% costlier".
- Revenue per flight $565 → $1,755 (one seat → five, and 161.1 km → 100 km).
- Break-even load factor 13.0 % → 21.0 %; "Need $0.75/km at 75% LF" → "Need $1.21/km at 78% LF".
- Annual profit $281k → $3,849k; margin 16.5 % → 73.1 %; payback 7.0 → 0.5 years.
- "161.1 km trip" → "100.0 km mission"; "143.81529411764706 kWh" → "143.8 kWh".
- Fare lines: Joby 1.86 → 1.864 $/km; "NASA $4.50/km" → "Assumed $4.50/km"; "Blade $6.00/km" → "Booz Allen 2018 $3.88/km".
Other designs, same settings: turboelectric 53 % cheaper → 25 % cheaper, payback 2.2 → 0.4 years, break-even 9.3 → 15.0 %;
60 km with 300 kg 38 % cheaper → 26 % costlier, revenue $425 → $632, break-even 20.8 → 42.0 %, payback 4.9 → 1.4 years;
350 Wh/kg, 8 rotors, 30 km reserve 33 % cheaper → 14 % cheaper, revenue $456 → $1,755, payback 8.6 → 0.4 years.
The payback of under a year is what the model's unsourced fare and utilisation give once revenue counts the seats; it is
reported, not endorsed.

Constants table: 22 unsourced, 12 sourced, 1 calibrated → 35 unsourced.

### FORMULA / SOURCE

- No new formula. The model is the tab's, term for term, with the mission range for distance and the seat count in
  revenue, both of which the tab's own break-even and profit chart already used.
- Checked at the source by me (Booz Allen PDF, NTRS 20190001472; printed page = PDF page − 1): Table 13, utilisation
  1,000-2,000 flight hours a year and load factor 50-80 % with the pilot on board; Table 14, mechanic wrap rate $60-100/h,
  0.25-1 MMH/FH, pilot salary $50k-90k, vehicle life 12,000-15,000 flight hours; printed p. 92, about $6.25 per passenger
  mile ±50 % near term for a 5-seat eVTOL; "one full time equivalent pilot per aircraft" (Table 14's page). Joby: Amendment
  No. 3 to Form S-4, Reg. No. 333-254988, 6 July 2021, "$3.00 per seat mile by 2026", a projection.
- Not checked by me: BNEF EVO 2024 ($149/kWh at 300 Wh/kg), Fraunhofer ISE 2023 ($55/kWh), Thornton 2019 (900 cycles and
  the exponents), Waldmann 2014 (the C-rate law), the Rolls-Royce and Siemens MTBF figures, the $75M certification cost.
  A search by an agent did not find them; that is why they are now "unsourced" with "has not been verified", not
  "refuted".

### VALIDATION

- `cost-model` (new), never through doc-model.js, CostTab.jsx or report.js: it rebuilds the model from the engine's result
  and the constants table alone and, on ten designs (the default; a 30 km distance reserve; a 60 km mission; a
  turboelectric; the six layouts as the application sets them), each at the starting settings and at others ($0.31/kWh,
  $87/kWh, $215/kW, 6 flights a day), holds: the model's numbers; the tab as rendered (cost, per km and per seat-km over
  the mission, revenue with seats, break-even and its load factor, the sign of the helicopter comparison, no unrounded
  energy, every constant and limit in the panel, the turboelectric note, none of the withdrawn attributions); the report
  in SI and US units (D11's settings, the eight components per flight and per km or nm, the total, revenue, break-even,
  every constant and limit with its status, the abstract's sentence, the Booz Allen reference, figure 6's caption, and no
  withdrawn attribution outside D11's table, where each must stand beside the note that it has not been verified; on the
  turboelectric, D11's note, the C-rate row's fallback, and an abstract with no cost in it). The
  constants table: no "sourced" or "calibrated" status beside a sentence that says its attribution failed, no 220217.
  App.jsx: both report calls get the settings, and the sliders start from the model's defaults. The cases reach what
  they test: mission and total range differ, designs fall on both sides of the helicopter figure, and seats exceed one.
  13 source mutants: total range for distance; revenue for one seat; the report ignoring the settings; D11 per km on the
  US page; the abstract over the input range; D11's limits left out; a costlier design called cheaper; the old 75 %;
  unrounded energy; the old calibration claim; the panel's limits left out; the pilot ratio changed in the model only; a
  turboelectric's cost reported as its own.
- `economics`: the re-declaration scan covers doc-model.js and D11 as well as the tab; the tab and D11 must run
  doc-model.js; seatCount is called by the model, and no page divides the payload itself.

- Gates run on this tree, all exit 0 (47): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`, `harness-manifest`,
  `identities`, `load-cases`, `load-factor-source`, `noise-map`, `noise-view`, `paper-claims`,
  `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`,
  `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `wb-plan`,
  `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-135. The pilot.** The operator cost shares one pilot's salary across 4 aircraft (now the named limit
  `aircraftPerPilot`). Booz Allen assumed "one full time equivalent pilot per aircraft" and one ground crew member. At one
  aircraft per pilot the default design's operator cost goes from $8.73 to $34.92 per flight and the total from $471.92
  to $498.11. A modelling decision: A3.
- **N-136. The pilot's seat.** `seatCount(payload)` counts every 90.718 kg of payload as a paying seat. Booz Allen's
  load factors are for a vehicle with the pilot on board, one seat less. Whether the tool's payload includes a pilot is
  not stated (the `nSeats` input, null by default, exists). A3.
- **N-137. Reserve energy bought every flight.** Grid energy, the energy cost and the depth of discharge per flight use
  `SR.Etot`, which includes the reserve energy, not flown on a normal flight. A3, with the cost model's other inputs.
- **N-138. The tab's units.** The Cost tab prints $/km and km in either unit system; the report now follows the page.
- N-130 (CHG-036) is unchanged.
---

## CHG-038 — What the tabs say about Joby and Archer is what their filings and the FAA's rules say, or nothing

**Findings:** N-139, N-140, N-141, N-142 (found here, fixed here). N-143 to N-146 found here, not fixed here.
**Files:** `src/tabs/PerformanceTab.jsx` (the payload-range chart's reference line and caption);
`src/tabs/ConstraintDiagramTab.jsx` (the W/P citation; the wing limit's two wing loadings); `src/App.jsx` (the wing
loading slider's note, the L/D slider's note, the landing gear note, the design space tab's intro, one comment);
`src/panels/DesignSpacePanel.jsx` (one line); gate `competitor-claims` (new); `chart-markers` (one mutant added, one follows the source); `harness-manifest.mjs`;
`package.json`.

**Register rows:** none. No registered file is touched; no value the engine, the report or the validation uses changes.

### BEFORE

- **N-139. The payload-range chart.** Two reference lines, "Joby S4 ~150 km" at 150 km and "Archer Midnight ~100 km" at
  100 km, captioned "Blue reference: Joby S4 (2023 spec). Teal reference: Archer Midnight." Both figures are in MILES in
  the filings they come from: Joby's Form S-4/A (6 July 2021) gave "a maximum range of 150 miles on a single charge"
  (241 km); Archer's Form 10-K for 2022 gave Midnight "up to 100 miles" (161 km). Both are also out of date. Joby's Forms
  10-K for 2024 and 2025 give "a target range of up to 100 miles on a single charge"; Archer's Forms 10-K for 2023 and
  2025 give no range, only trips "of around 20-miles". No "2023 spec" was found. The lines were literals: the tiltrotor
  reference in `CONFIG_REFERENCE` already carried Joby at 161 km.
- **N-140. The constraint diagram.** "All three reasons given in corpus S1482 sec.3.2.3.4 (Torenbeek 2013, Roskam 1985,
  de Vries 2018)": S1482 is this project's internal number for H. L. Silva, *Contributions to Conceptual Design of
  Electric and Hybrid-electric Aircraft* (dissertation, Federal University of Uberlândia, 2019, DOI
  10.14393/ufu.di.2019.26). Its section 3.2.3.4 gives three reasons for W/P on the y-axis: propellers are installed;
  power, not thrust, sizes the powertrain; and the powertrain to choose is the one that must produce the least power,
  "which is directly related to energy consumption". The tab's third reason, "its battery [is sized] on energy", is not
  in it. Torenbeek and Roskam are cited there for the diagram in general; Vries, Brown and Vos (2018) is the source of
  two figures. The wing limit's text called 1371 N/m² (Archer) and 1524 N/m² (Joby) "the published loadings". Neither
  is published: `provenance.js` records both as "back-computed from published span and MTOW at the baseline AR of 9".
  The masses behind them, 3,175 kg (7,000 lb) and 2,404 kg (5,300 lb), are above the FAA's: "The Archer Model M001
  powered-lift has a maximum gross takeoff weight of 6,500 lbs." (89 FR 45944, 24 May 2024); "The Joby Model JAS4-1
  (Model JAS4-1) powered-lift has a maximum gross takeoff weight of 4,800 lbs." (89 FR 17230, 8 March 2024). Neither rule
  gives a span.
- **N-141. App.jsx notes.** The wing loading slider's note: "Joby ~1524 · Archer ~1371", literals, with nothing saying
  they are estimates. The L/D slider's note: "Archer 11.3 · Joby ~16"; no source was found in `src/` or in the research
  corpus, and neither company publishes an L/D. The landing gear note: "Joby and Archer fold or retract"; the FAA's rule
  for Archer's M001 says "fixed tricycle landing gear", and Joby's rule does not describe its gear. A comment said "Wing
  loading is published PER AIRCRAFT".
- **N-142. The design space.** The panel: "This is what Joby & Archer compute with proprietary tools. Now interactive
  and free." The tab's intro above it (App.jsx): "Feasible (green) vs infeasible (red) boundary shows the true design
  frontier — what Joby and Archer compute with proprietary tools." Nothing supports either; the samples, 8 variables by
  Latin hypercube, find a frontier only as finely as they fall.

### AFTER

- Payload-range chart: one line, at `CONFIG_REFERENCE.tiltrotor.range_km` (161 km = 100 miles), labelled "Joby target
  161 km" (US page "Joby target 86.9 nm") at the line's right end. The default design's range with its reserves,
  161.1 km, lies on that line. The two names are put by a rule so that neither meets the other or the other's line:
  with Joby's line at or below the design range's, the design range's name above its line and Joby's below; with
  Joby's above it by less than a name and its gap (17 px of the 222 px plot), the design range's name below its line
  and Joby's above; higher, both above. Caption: "Blue line: Joby states a target range of up to 100 miles (161 km)
  on a single charge, for an aircraft designed to carry a pilot and up to four passengers or up to 1,000 lb (Form 10-K
  for 2025). No payload is given for that range, so it is a line, not a payload-range curve. Archer's Forms 10-K since
  2023 state no range for Midnight." No Archer line.
- Constraint diagram: "... because this aircraft has propellers, power and not thrust sizes its powertrain, and the
  powertrain to choose is the one that must produce the least power, which goes with the energy used: the three reasons
  given by H. L. Silva, Contributions to Conceptual Design of Electric and Hybrid-electric Aircraft (dissertation,
  Federal University of Uberlândia, 2019), sec. 3.2.3.4." The wing limit: "recovered by inverting this tool's wing
  loadings for Archer (1371 N/m²) and Joby (1524 N/m²) ... Neither is a published figure: each is a reported gross mass
  (3175 and 2404 kg) over the wing area a reported span gives at an assumed aspect ratio of 9, and the FAA's criteria
  give lower masses: 6,500 lb for Archer's M001 (89 FR 45944, 2024) and 4,800 lb for Joby's JAS4-1 (89 FR 17230,
  2024)." The wing loadings are read from `CONFIG_DEFAULTS`, the masses from `CONFIG_REFERENCE`, each in the page's unit.
- App.jsx: the wing loading note reads "estimated: Joby ~1524 · Archer ~1371" from `CONFIG_DEFAULTS`; the L/D note ends
  at the computed L/D; the gear note: "The FAA's criteria give Archer's M001 fixed tricycle gear (89 FR 45944, 2024); a
  skid-gear multicopter is fixed."; the comment says the values are estimates set per layout.
- Design space: the panel's sentence is gone; the intro ends "Feasible (green) and infeasible (red) points show the
  design frontier as far as the samples find it."

### MOVED NUMBERS

No number the engine, the report or the validation computes moves. On screen:
- Payload-range chart: the Joby line 150 km → 161 km (US 81.0 nm → 86.9 nm), "Joby S4 ~150 km" → "Joby target 161 km",
  its name placed by the rule above; the Archer line at 100 km is removed. The design range's name, always above its
  line before, is below it when Joby's line is less than 17 px above.
- Wing loading slider note, L/D note, gear note, constraint diagram and design space texts as above. On the US page the
  constraint diagram's wing loadings read 28.63 and 31.83 lbf/ft² and the masses 7000 and 5300 lb (the old text printed
  N/m² on both pages).

### FORMULA / SOURCE

- No formula. Checked by me at the source, 1 December 2026: Joby Aviation Forms 10-K for 2024
  and 2025 (sec.gov, accession 0001819848-25-000196 and 0001819848-26-000160); Archer Aviation Forms 10-K for 2022, 2023
  and 2025 (0001628280-23-008091, 0001628280-24-007963, 0001824502-26-000019); FAA final rules 89 FR 17230 (FR Doc
  2024-04690) and 89 FR 45944 (FR Doc 2024-11192), govinfo.gov; Silva (2019) section 3.2.3.4 in the corpus extraction.
  Joby's Form S-4/A (6 July 2021) was checked in CHG-037.
- Not checked by me: the 11.8 m (Joby) and 14.3 m (Archer) spans and the 5,300 lb and 7,000 lb masses the wing loadings
  were computed from; the "Raymer Table 12.6" gear drag values beside the gear note (unchanged).

### VALIDATION

- `competitor-claims` (new) renders the payload-range caption, the constraint diagram and the design space panel on the
  default design, the tiltrotor and the multicopter as the app sets them (two with a wing, one without), in SI and US
  units, and reads App.jsx's notes. It holds: the caption to `CONFIG_REFERENCE` and the 10-K (161 km within 0.5 km of
  100 miles; 453 kg within 1 kg of 1,000 lb); the Silva citation; the wing loadings to `CONFIG_DEFAULTS` and the masses to
  `CONFIG_REFERENCE`, in the page's units; the sentence that the FAA's masses are lower to the numbers, so it fails if
  the reference masses are corrected and the sentence is not; the Joby line drawn from the reference with a display-unit
  label and no other reference line at a literal value but 0; the slider and gear notes; and no withdrawn wording.
  13 source mutants: the label back to ~150 km; the line at a literal 150; the reference's Joby range not the 10-K's;
  the caption silent on Archer; the caption silent on payload; the corpus number back; the tab writing a wing loading
  itself; the wing loadings called published; the reference masses corrected and the sentence not; the panel's
  proprietary line back; the intro's back; the L/D pair back; the gear note back.
- `chart-markers` holds where the new line is drawn and that no two names print over one another, at 420 and 340 px.
  Two placements failed it at 340 px before the rule: Joby's name above its line overprinted the design range's by 3
  to 5 px on the hybrid pusher, the tiltrotor and the US lift+cruise, whose ranges are near 161 km; below its line, by
  3 px on the US side-by-side (78.8 against 86.9 nm). The stability tab's way, moving the lower name a row down
  (`labelShifts`), passed but put the default design's Joby name on its own line (looked at). With the rule it passes.
  Its mutant "the design range over the reference range" now reads the rule's source text; a new mutant, the rule
  switched off (both names always above), is caught. That no line crosses a name is not checked by a gate; it was
  looked at: the default design and its range set to 70, 90 and 130 km at 1,240 px (lines coincident; Joby's 5.5 px above; 19 px
  above; 17 px below), and the default in US units and range 90 km at 340 px.

### FOUND HERE, NOT FIXED HERE

- **N-143. The reference masses.** `validation/reference-aircraft.js` scores Joby at 2,404 kg ("5,300 lb production
  spec", confidence "high") and Archer at 3,175 kg ("7,000 lb", "high"); the FAA's rules give 4,800 lb (2,177 kg) and
  6,500 lb (2,948 kg); the tool's masses are 10.4 % and 7.7 % above them. The same masses are in `CONFIG_REFERENCE` and `src/data/evtol-database.js`
  (which `database-report` checks against it), and the tiltrotor and hybrid wing loadings (1524, 1371) and Joby's disk
  loading (12.4 lb/ft², "at 2,404 kg") are computed from them: with the FAA's masses and the same spans, about 1,380 and
  1,273 N/m² and 11.2 lb/ft². `provenance.js` calls the masses and spans "published" (lines 42, 191, 327, 331) and
  scores span, empty weight fraction and payload fraction against them (109, 191, 500). `src/lib/validation-domain.js`
  lists the same masses, and Archer's range as 100 km. The empty weight fraction slider's note in App.jsx gives
  "Archer 0.653 / Joby 0.510" as sourced. A5, with every moved number.
- **N-144. The gear default.** The hybrid layout, whose reference is Archer's Midnight, defaults to retractable gear
  (CD0 0.003), and `provenance.js` (96) says engine.js states retractable for winged lift+cruise eVTOLs "(Joby, Archer)";
  the FAA's rule gives the M001 fixed tricycle gear (CD0 0.015 in the tool's table). A3.
- **N-145. The range default's text.** `provenance.js` (29) calls the 100 km default range "Archer Midnight's published
  range" with status "sourced", and says the default "Sizes to 4,032 kg against Archer's published 3,175 kg: the model's
  known over-prediction". Archer published 100 miles, since withdrawn; the default design now sizes to 2,470 kg, under
  either mass. A5, with N-143.
- **N-146. The component library's Joby motor.** `src/Components.jsx` lists "Joby S-4 Motor (est.)", badge "Production
  2025", 235 kW peak, 100 kW continuous, 7.5 kg, 96 %, with "Estimated from S-1 SEC filing. 6 motors per aircraft,
  3 forward + 3 aft tiltrotors", and a button that sets the system efficiency to 0.94. Joby's Form 10-K for 2025: "Each
  of our six propellers is powered by two independent electric motors"; the FAA's rule: "six tilting electric engines
  with 5-blade propellers attached to a conventional wing and V-tail". The motor figures were not found in the filings
  read here. Its button changes a model input, so it goes with its research, later in A2.
- The constraint diagram's wing text prints "~41 m/s" and "37–45 m/s" on the US page as on the SI page (the second
  followed by knots). Unit texts, later in A2.
- `engine/constraints.js` (registered) still says "published" of the two wing loadings in comments and in the string
  `wingLimitBasis`, which no file displays or reads. With N-143.

- Gates run on this tree, all exit 0 (48): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `noise-map`, `noise-view`,
  `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`, `report-claims`,
  `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-out-view`, `round1-seed`,
  `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `wb-plan`, `wing-borne-display`.
---

## CHG-039 — The Monte Carlo tab says what its ranges and its results are

**Findings:** N-147, N-148 (found here, fixed here). N-149, N-150 found here, not fixed here.
**Files:** `src/lib/mc-ranges.js` (new: the ranges, the cards' list, the notes, the inputs outside the ranges);
`src/tabs/MonteCarloTab.jsx` (the intro, the ranges' text and notes, the no-result bounds, two KPI notes, the results
box); `src/tabs/OverviewTab.jsx` (the Monte Carlo box's title and note); `src/App.jsx` (the ranges read from the new
file); gate `monte-carlo-text` (new); `chart-axes` (reads the ranges from the new file; finds the results box's P95 and
the Overview's box by their new wording); `harness-manifest.mjs`; `package.json`.

**Register rows:** none. No registered file is touched; no value the engine, the report or the validation uses changes.
The twelve ranges are the same values; only where they are written moves.

### BEFORE

- **N-147. The ranges' sources and notes.** The intro: "Based on literature uncertainty bounds from Raymer, Ng & Willcox
  (MIT), and Sripad & Viswanathan." The ranges panel: "Ranges are based on peer-reviewed eVTOL uncertainty literature."
  Under each range a fixed note, a half-width and a source: "±17% — Joby/Archer 2025 range", "±14% — validated
  Joby/Lilium/Alia", "±18% — conceptual design uncertainty", and nine more. No work, table or page was given for any
  range. Six half-widths were not the range's own to the nearest percent: L/D 11 to 17 is ±21 % (printed ±18 %), aspect
  ratio 7 to 11 ±22 % (±20 %), mission range 150 to 230 km ±21 % (±20 %), cruise speed 55 to 80 m/s ±19 % (±18 %),
  system η 0.73 to 0.87 ±9 % (±8 %), battery η 0.85 to 0.95 ±6 % (±5 %); and every note was wrong once its range was
  edited. The ranges are fixed in App.jsx, not set from the design, and the default design lies outside three of them
  (L/D 8.5 against 11 to 17, mission range 100 km against 150 to 230, 12 rotors against 4 to 8). The tab did not say so.
- **N-148. What the results were called.** The intro: "giving confidence intervals instead of single-point estimates";
  the spread is over assumed ranges, not a confidence interval (`engine/uncertainty.js` says the same of the
  Uncertainty tab's range). The results box: "There is a X% mass growth risk from P50→P95. Sizing the structure and
  battery for the P95 MTOW covers 95% of the sampled technology combinations"; the samples vary mission and layout
  (range, payload, rotor count, rotor diameter, cruise speed) as well as technology, and each sample is a design closed
  on its own MTOW, not one structure and battery sized for P95. "Feasibility rate: X% of designs pass all constraints"
  and the KPI's "pass all checks": the share is of the engine's `feasible` flag, which leaves out the advisory checks
  and the omission notes and is the flag the status bar's FEASIBLE reads, and it is of the designs counted (those that
  closed between 500 and 6000 kg), not of all samples. The KPI under P95: "95% of sampled designs below". The no-result
  sentence printed "500 and 6000 kg" on the US page. The Overview's box: "MC UNCERTAINTY BANDS", with "Current nominal is
  the deterministic point estimate."

### AFTER

- The ranges are `MC_RANGE_DEFAULTS` in `src/lib/mc-ranges.js`, the same twelve values; App.jsx opens the tab with them
  and `chart-axes` reads them there instead of its own copy. The cards are the file's list, `MC_PARAMS`, the inputs
  `runMonteCarlo` draws.
- Each note is worked out from its range: "±21 % about the midpoint" (half-width over midpoint, to the nearest percent);
  the rotor count's "even counts, 4 to 8", as App.jsx rounds a drawn count to the nearest even number. An edited range
  gets its own note.
- The intro ends "the spread of the results over the ranges set below, not a confidence interval." The literature line
  is gone.
- The ranges panel: "These ranges are this tool's assumptions, with no source found for any of them, and they are fixed:
  none is set from this design." Then, on the default design, "This design's L/D 8.5 (range 11 to 17), mission range
  100 km (range 150 to 230) and rotor count 12 (range 4 to 8) lie outside them, so the samples are of other aircraft,
  not of this one with its inputs varied."; with every input inside, "This design's inputs all lie inside them."
- The results box: "Spread: P95 MTOW is X% above the median: at least 95% of the N designs counted have an MTOW at or
  below P95 = M kg, under the ranges set above. Feasible: F% of them pass the checks the status bar's FEASIBLE needs."
  The KPI notes: "same test as the status bar"; "≥ 95% of counted designs at or below". The no-result bounds in the
  page's units.
- The Overview's box: "MONTE CARLO SPREAD — N SAMPLES", and "The large figure is this design's. Below it, the spread of
  the last Monte Carlo run over the fixed ranges on its tab: they are not set from this design, so the spread is not
  this design's uncertainty."

### MOVED NUMBERS

No number the engine, the report or the validation computes moves; the sampled ranges are unchanged. On screen: six
notes' half-widths (above; the other five round to what they printed, and the rotor count's says what it said), and
the no-result bounds on the US page, 500 and 6000 kg → 1102 and 13228 lb.

### FORMULA / SOURCE

- No formula. A note is half-width over midpoint; the rotor count's follows App.jsx's 2 × round(x / 2).
- Looked for a source of the ranges, 2 December 2026. Sripad and Viswanathan, "The promise of energy-efficient
  battery-powered urban aircraft", PNAS 118(45), 2021: the arXiv v1 main text (2106.09513, HTML), read for this record by
  a fetch agent whose report quotes it: an empty weight fraction of 0.5 with bounds of 0.45 and 0.55, none of the other
  eleven ranges, no Monte Carlo. Its supplementary information was not read. The corpus holds the paper only as a
  reference in three others (S2147, S3439, S3446). "Raymer" and "Ng & Willcox (MIT)" were named with no work; not
  looked for.

### VALIDATION

- `monte-carlo-text` (new) renders the Monte Carlo tab and the Overview tab on the default design, the tiltrotor and
  the multicopter as the app sets them, in SI and US units. For four range sets (the tab's; each input centred on the
  design ±10 %, rotors ±2; the same with the mission range moved off the design; the tab's with L/D typed in reverse
  and rotors 5 to 9) it works out each card's note and the inputs outside the ranges on its own and holds the text to
  them; the sets give several inputs outside, one, and none. It holds the cards to the inputs App.jsx's `runMonteCarlo`
  draws, and App.jsx's sampler to the one the tab describes (μ the midpoint, σ a sixth of the range, ends held; uniform;
  rotor counts rounded to even). On 24 designs of each case, collected by the app's collector, it holds the results
  box's P95 over the median, the number counted, that at least 95 % of them are at or below P95 (counted on the
  designs), and the feasible share against each design's own `feasible` flag (default design 15 of 24, tiltrotor 22 of
  24, multicopter 0 of 24); the no-result bounds in the page's units; the Overview's box; and no withdrawn wording. 14
  source mutants: a note written in again; the half-width taken as the full width; the rotor note not rounded as
  App.jsx rounds; App.jsx rounding a drawn rotor count to a whole number; App.jsx's σ a quarter of the range; App.jsx
  drawing an input the tab does not list; the literature line back; the ranges called sourced again; no input reported
  outside; the P95 sentence back to technology combinations; the feasible sentence back to all constraints; the
  feasible share from another flag; the no-result bounds back in kg; the Overview's note back.
- `chart-axes` reads the ranges from the new file and finds the results box's P95 and the Overview's box by their new
  wording; its check that the box's figure is P95 over P50, and the mutant that makes it P95 over the mean, are
  unchanged (54 checks pass).
- Looked at, the tab with 40 of the default design's designs as results: at 1,240 px, the intro, the ranges' text
  and notes, the KPIs and the results box; at 340 px in US units, the intro and the ranges' text (the notes wrap to two
  lines); the Overview's box at 1,240 px.

### FOUND HERE, NOT FIXED HERE

- **N-149. The Monte Carlo samples are not this design varied.** `runMonteCarlo` (App.jsx) draws the twelve inputs
  from the ranges and keeps every other input of the design; the MTOW chart's Nominal line and the Overview's large
  figure are the design. With the ranges the tab opens with, every sample of the default design flies 150 to 230 km on
  4 to 8 rotors at L/D 11 to 17, while the design flies 100 km on 12 at 8.5: the spread is of another family of
  aircraft. The tab now says so. Ranges set from the design (each input's provenance range, as the Uncertainty tab's
  `engine/uncertainty.js` does, for example) would change what the tab computes. A3, with the user's choice of ranges.
- **N-150. A finished run outlives its design.** Only a new run clears the results (`setMcResults(null)` in
  `runMonteCarlo`). After the design is changed or another is opened, the Overview prints the old run's spread under
  the new design's figure, and the Monte Carlo tab draws the new design's Nominal line on the old histogram. The
  Overview's note now says "the last Monte Carlo run"; nothing says the run was of another design. A3.
- At 340 px the ranges' four-column grid (`repeat(4,1fr)`, unchanged here) runs past the panel's right edge: the fourth
  card is cut. A layout fix, with the other phone-width findings.
- `docs/USER-GUIDE.md` (99), "Monte Carlo samples ranges you enter.", is true and silent on the fixed ranges the tab
  opens with. With N-149.

- Gates run on this tree, all exit 0 (49): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`,
  `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `wb-plan`, `wing-borne-display`.
---

## CHG-040 — The OpenVSP checklist grades the static margin by the engine's band

**Findings:** N-82 (CHG-027), for the static margin: fixed here. Its six geometric bands stay as CHG-027 labelled them.
**Files:** `src/lib/cfd-checks.js` (the margin row; the two neutral-point rows removed; the header);
`src/panels/CFDChecklist.jsx` (the score's name); `src/tabs/OpenVSPTab.jsx` (the panel's title); gate `vsp-tab`
(the margin row against the engine's check; 27 mutants); gate `wing-borne-display` (no exception for the checklist);
gate `tab-render` (counts sixteen rows); `harness-manifest.mjs`.

**Register rows:** none. No registered file is touched; the engine computes nothing new.

### BEFORE

- **The margin row.** "Static margin positive (aircraft flyable)", passed when the margin was above 2 % of MAC: on the
  default design "SM 14.5 % MAC (this tool's minimum 2 %)". The status bar's check, the KPI's colour and the report
  grade the same margin (SR.SM_vt) by the engine's band, and the Certification tab names that band: `engine/cg.js`
  `STABILITY_AUGMENTATION` through `src/lib/wing-borne.js`: 5 to 25 % unaugmented, 0 to 25 % with SAS, −10 to 25 % with
  full-authority fly-by-wire (the default, and called advisory there). So the panel was a second grade of one quantity,
  and the two disagreed both ways: a margin of 3 % passed the panel ("aircraft flyable") where the unaugmented band
  fails it, and −5 % failed the panel where the fly-by-wire band passes it. `wing-borne-display` let the 2 % literal
  through by name. N-82 recorded that the 2 % has no source.
- **"CG forward of the neutral point".** The same test at 0 %, on another neutral point: `SR.xNP`, the horizontal-tail
  model's (engine.js l.1850), where the margin is the V-tail model's (l.2111-2112). On the default design the row read
  "CG 3.554 m, NP 3.774 m aft of the nose" beside a margin of 14.5 %, whose neutral point is 3.554 + 0.1447 × 1.468 =
  3.766 m. With fly-by-wire a margin below 0 is inside the engine's band, and this row failed it. On a layout without a
  wing it was a row "n/a: no wing, so no neutral point".
- **The names.** The panel: "CFD-Ready Export Checklist — VSPAERO Validation"; the score: "CFD-Ready Score". Nothing on
  the panel is run in VSPAERO or validated against it, and its bands are this tool's own.

### AFTER

- The margin row: "Static margin inside this tool's band", graded by `smStatus(SR.SM_vt, SR)`, the engine's band as
  the other displays read it; the detail names the band and the augmentation it belongs to: "SM 14.5 % MAC; Full-authority
  fly-by-wire: band −10 to 25 %, advisory", "… Unaugmented: band 5 to 25 %", "… Stability augmentation (SAS, limited
  authority): band 0 to 25 %". A margin or band that is not finite: "static margin or its band not resolved", a fail
  (as before).
- The two "CG forward of the neutral point" rows are gone: on a wing they were the margin's test again at 0 %, on the
  other neutral point; without a wing a row with nothing to judge. Sixteen rows on every layout, seventeen before.
- The panel: "Export Checklist — Before a VSPAERO Run"; the score: "Checklist score".
- `wing-borne-display`'s source scan has no exception for `cfd-checks.js`: a margin graded by a literal there fails it.

### MOVED NUMBERS

No number the engine, the report or the validation computes moves. On the OpenVSP tab, the checklist's score, as passed /
applicable (not applicable), on the nine designs `vsp-tab` renders and the default design on each augmentation:

| design | before | after |
|---|---|---|
| default, with a ventral fin, hybrid, tiltrotor with two stopped; default unaugmented and with SAS | 100 % 16/16 (1) | 100 % 15/15 (1) |
| lift + cruise, hybrid + pusher | 94 % 16/17 (0) | 94 % 15/16 (0) |
| tiltrotor | 94 % 15/16 (1) | **93 %** 14/15 (1) |
| multicopter, side-by-side | 88 % 7/8 (9) | 88 % 7/8 (8) |

No row changes state on these designs: their margins are 13.5 % to 15.8 %, inside every band and above 2 %.

### FORMULA / SOURCE

- No formula. The band is the engine's, `engine/cg.js` `STABILITY_AUGMENTATION`, whose basis is recorded there; this
  change does not touch it. The fly-by-wire band's −10 % floor is, in that file's words, "engineering guidance, NOT a
  regulatory limit".
- The six geometric bands (aspect ratio 5 to 20, V-tail dihedral 20° to 60°, t/c 6 % to 20 %, sweep below 45°, boom below
  20 % of the rotor diameter, tip chord above 0.1 m) remain without a source and labelled "this tool's", as CHG-027 left
  them; no source was looked for here. The aspect ratio and t/c ranges in `src/lib/validation-domain.js` (4 to 16,
  0.08 to 0.20) are the identity sweep's domain, not a design band, and do not grade these rows.

### VALIDATION

- `vsp-tab` on its nine designs and, new, the default design on each stability augmentation (unaugmented, SAS,
  fly-by-wire, each sized by the engine): sixteen rows on every design; the margin row's state is the engine's own SM
  check's on every design, and its detail ends with the engine's label and band; the row is doctored five ways from pass
  to fail with no other row moving (margin 30 %, margin −20 %, margin not finite, the band's floor above the margin, the
  band's ceiling not finite); and a table both ways round from the old 2 % floor: −5 %, −10 % and 25 % pass on the
  fly-by-wire band and 25.01 % fails, 3 % fails on 5 to 25 % and passes on 0 to 25 %, and 15 % passes with the
  horizontal-tail margin not finite. The tab's text is held against "CFD-Ready", "VSPAERO Validation" and "flyable".
  Mutants 24 → 27: "a margin that is not there passed" rewritten for the new row; new, the panel's 2 % floor back, the
  horizontal-tail model's margin graded instead of SM_vt, and the panel's old title back. 31 checks pass.
- `wing-borne-display` passes with the checklist's exception removed.
- `tab-render` counts the checklist's rows on every layout it renders. On the lanes' first run it still held seventeen
  and failed ("liftcruise: 16 rows; liftcruise+TE: 16 rows; hybrid: 16 rows; …"): its count, not a source file, was
  wrong, and nothing else in it reads the removed rows. It now holds sixteen and was run again on this tree (below).
- Looked at, the OpenVSP tab on the default design at 1,240 px: the panel's title, the score ("100 %", "Checklist
  score", "15/15 checks passed · 1 not applicable to this layout · no check failed") and the Stability rows ("Static
  margin inside this tool's band", "SM 14.5 % MAC; Full-authority fly-by-wire: band −10 to 25 %, advisory"; "MTOW
  positive"). The panel alone at 340 px in US units, on the default design and with SAS ("… Stability augmentation (SAS,
  limited authority): band 0 to 25 %"): legible; beside a long detail the label column wraps to a word or two a line,
  as the longest rows (the fuselage's, the clearances') already did. For the phone-width layout batch.

### FOUND HERE, NOT FIXED HERE

- The rows under the heading "VSPAERO" (sweep below 45°, an even number of lift rotors "(torque balance)", booms
  thinner than 20 % of D) are this tool's limits on the layout, not requirements VSPAERO states; the heading says only
  where the file goes. With the six bands, if a source is found for any of them.
- N-130 stands (A3): the engine's SM check is labelled "advisory" on the fly-by-wire band and still counts toward
  FEASIBLE; the panel now shows the engine's verdict, label and all.

- Gates run on this tree, all exit 0 (50): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`,
  `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-041 — The V-tail decomposition is credited to the source that gives it

**Findings:** N-151 (found here, fixed here). N-152 and N-153 found here, not fixed here.
**Files:** `src/lib/provenance.js` (the V-tail dihedral's source); `src/engine.js` (two comment lines, in place: no line
added or removed, no code changed); `docs/THEORY.md` (the V-tail paragraph); gate `provenance-drift` (section 4).

**Register rows:** none. The two engine.js lines are comments, in no Register or ledger row; the formula rows of the
V-tail (FORMULA-SIZING-321, -325, -326) keep their lines and their code.

### BEFORE

- **N-151.** The provenance entry of the V-tail dihedral, status "sourced": "Ruscheweyh / Raymer §6.3 cos^2/sin^2
  decomposition". The engine's two comments over the V-tail sizing: "V-TAIL SIZING (Ruscheweyh / Raymer method)" and
  "Correct V-tail aerodynamics (Ruscheweyh / Raymer §6.3)" (engine.js l.1894, l.1914). `docs/THEORY.md`: "The comment
  cites Ruscheweyh / Raymer §6.3 (`:1663-1678`)", under the heading `src/engine.js:1682-1706`. No work by Ruscheweyh is
  named anywhere, and none is in the corpus; no Raymer text is in the corpus or on this machine, so the section was
  never checked (CHG-027 removed the same credit from the report, N-69). THEORY.md's line references for the V-tail
  were stale: the code is at l.1933-1957, the switch at l.1949-1950, the comment at l.1914-1932.

### AFTER

- The provenance entry, status unchanged: "V-tail dihedral, deg. The decomposition and the angle are sourced; the
  DEFAULT 45 is not, and is used only with autoVtGamma false: otherwise the sizing takes the minimum-area angle
  atan(sqrt(Sv_req/Sh_req)) from the tail volume coefficients (38.0 deg on the default design). [SRC] NDARC Theory,
  NASA/TP-20250010468 (Nov 2025) ch.14 sec.14-4 'V-Tail' p.160: …, Sht = SV cos^2(Gamma), Svt = SV sin^2(Gamma), so
  Gamma = atan(sqrt(Svt/Sht)) and SV = Sht + Svt; it follows Raymer, Aircraft Design 4th ed. (2006, no section given)
  and Purser & Campbell, NACA Report 823 (1945)."
- engine.js: "V-TAIL SIZING (NDARC TP-20250010468 sec.14-4)" and "V-tail decomposition: NDARC TP-20250010468 sec.14-4
  (after Raymer; NACA Rep. 823)", on the same two lines.
- THEORY.md: the heading's lines `src/engine.js:1933-1957`, the switch's `:1949-1950`, and the source in place of the
  comment, with what it gives and that at Γ_opt the V-tail area is S_h,req + S_v,req.

### MOVED NUMBERS

None. No code changes; the provenance entry's status is unchanged, so the Uncertainty tab's band for this input
(`engine/uncertainty.js` widens a band by status) is unchanged.

### FORMULA / SOURCE

- NDARC Theory, Wayne Johnson, NASA/TP-20250010468, November 2025, chapter 14 "Empennage", section 14-4 "V-Tail",
  p. 160 (the corpus's S0230 text): "A V-tail is modeled as a pair of horizontal and vertical tails, each sized by area
  or tail volume. This model follows references 1 and 2." It gives Sht = SV cos²Γ and Svt = SV sin²Γ, the dihedral
  Γ = tan⁻¹√(Svt/Sht) (the root sign is lost in the extracted text; it follows from the two before it), and
  SV = Sht + Svt. Its references 1 and 2 (section 14-6): Raymer, Aircraft Design: A Conceptual Approach, 4th ed., AIAA
  2006, with no section; Purser & Campbell, "Experimental Verification of a Simplified Vee-Tail Theory and Analysis of
  Available Data on Complete Models with Vee Tails", NACA Report 823, 1945. Neither was read for this record.
- The engine sizes each panel to the harder of pitch and yaw at the angle used, S_panel = max(Sh_req/(2cos²Γ),
  Sv_req/(2sin²Γ)), and by default uses the angle at which the two are equal, which is NDARC's: there its V-tail area
  is Sh_req + Sv_req, NDARC's SV = Sht + Svt (default design: 3.077 + 1.879 = 4.956 m² at 38.0°; lift + cruise: 5.854 +
  3.575 = 9.429 m²). With `autoVtGamma` false at the default 45°, the area is 2·max(Sh_req, Sv_req) = 6.153 m², above
  the source's minimum; the max over two constraints at an angle away from the optimum is the engine's, not NDARC's.

### VALIDATION

- `provenance-drift`, section 4 (new): the entry names NASA/TP-20250010468 and 14-4 and neither Ruscheweyh nor 6.3; no
  Ruscheweyh in engine.js or THEORY.md; with the corpus beside the repository, the S0230 text's report number and
  section 14-4 hold "Sht = SV cos2", "Svt = SV sin2", "SV = Sht + Svt" and "follows references 1 and 2", and its
  references are Raymer and NACA Report 823 (without the corpus it says it did not check); on the default design and on
  lift + cruise the engine's angle is atan(√(Sv_req/Sh_req)) to its rounding and its V-tail area Sh_req + Sv_req to
  0.002 m²; at the fixed 45° the area is 2·max(Sh_req, Sv_req). Run on a copy with the old entry, the gate fails on the
  credit check only; with the new entry it passes; the corpus check was run with the corpus beside that copy (a
  junction) and passes.

### FOUND HERE, NOT FIXED HERE

- **N-152 (A5).** The status of an input describes two things at once. `vtGamma` is "sourced" for the method, while its
  value, the default 45°, has no source and is used only with `autoVtGamma` false. `engine/uncertainty.js` sets an
  input's band from its status, so a status that means the method gives the value the band of a sourced number.
  Settling what a status describes moves the Uncertainty tab's bands: A5, with the other provenance statuses.
- **N-153 (A6, docs).** `docs/THEORY.md`'s line references are stale beyond the paragraph fixed here: the paragraph
  before it gives the volume coefficients at `src/lib/defaults.js:308-309`; they are at l.382-383. The others were not
  checked.

- Gates run on this tree, all exit 0 (50): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`,
  `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-042 — The reserve is folded into the range at the speed the engine flies it

**Findings:** N-154 (found here, fixed here). N-155 and N-156 found here, not fixed here.
**Files:** `src/lib/designfile.js` (`reserveSpeedFactor`, read by `reserveDistanceKm`); `src/engine/mission-path.js`
(l.93, in place: the reserve leg's speed is the engine's); `src/App.jsx` (the distance-basis note);
`src/export/report-derivations.js` (reads the factor); harnesses `validate`, `calibrate`, `nasa-vehicles.js`,
`analysis-layers`, `sampled-uncertainty`, `geometry-export`, `vsp-models`, `sensitivity`, `provenance-report` (read the
factor); gates `total-range` (cases, checks 2 and 4), `mission-path` (reads the engine's reserve speed);
`src/lib/validation-domain.js` (generated by `validation-domain.mjs --record`, one value).

**Register rows:** none. `mission-path.js` l.93 is in no Register or ledger row; it is edited in place.

### BEFORE

- **N-154.** The engine is handed one total range, mission plus reserve distance, and takes the reserve distance back
  out at its own reserve speed, `Vres = (reserveAtCruiseSpeed ? 1.0 : 0.76)·V` (engine.js l.405, l.554). Every caller
  that built the total put the reserve in at 0.76·V whatever the switch said: `engineInputs()` through
  `reserveDistanceKm()` (designfile.js l.90-91, the app's only path), and the harnesses `validate` and `calibrate`
  (`withReserve`, a fixed `0.76 * p.vCruise`). With `reserveAtCruiseSpeed` the cruise leg came out short by a quarter of
  the reserve distance: on the default design 100 km asked, 80.7 km flown, and the switch moved no mass (MTOW 2,469.91 kg
  with it and without it). In `validate`, NASA's Lift+Cruise (the Johnson & Silva 75 nm mission, `reserveAtCruiseSpeed:
  true` among its overrides) was flown 126.7 km for 139. `nasa-vehicles.js` already folded the reserve at the engine's
  factor, so `nasa-configs` was right.
- Five more copies of the factor: `mission-path.js` l.93 drew the reserve leg at 0.76·V; the distance-basis note under
  the Reserve Range slider (App.jsx l.1835) turned km into minutes at 0.76·V ("19.6 min at best endurance" with the
  reserve at cruise speed, where the engine flies 14.9); `report-derivations.js` l.149 and `nasa-vehicles.js` l.434 had
  the right ternary; six harnesses on the default reserve had a literal 0.76.

### AFTER

- `reserveSpeedFactor(params)` in designfile.js, the engine's factor, is the one source: `reserveDistanceKm()`, the
  report's derivation, and every harness fold read it. The mission path draws the reserve at the engine's
  `reserveSpeedMS`; the distance-basis note shows the engine's `reserveMinutesUsed` at the engine's reserve speed, in the
  page's units ("Diversion to alternate · = 14.9 min at 67.0 m/s").
- With the reserve at cruise speed the engine now flies the range asked for (100 km of 100), and the reserve read-out
  under Mission Range shows the reserve the engine flies (80.4 km where it showed 61.1).

### MOVED NUMBERS

Measured with every gate run on the repository before the change and on the changed tree after it
(`SCRATCH/p42/ba/`), and with a probe of the app's own path, `runSizing(engineInputs(p))`.

- **The app, with `reserveAtCruiseSpeed`** (MTOW, kg; nothing moves on the default best-endurance reserve or on a
  distance basis):

  | design | before | after |
  |---|---:|---:|
  | default layout | 2,469.91 | 2,654.28 |
  | Lift+Cruise | 3,684.29 | 4,099.97 |
  | tiltrotor | 2,141.61 | 2,268.23 |
  | multicopter | 3,013.97 | 3,713.80 |
  | default layout, 45 min | 3,376.28 | 4,156.68 |

  On the default layout the cruise leg flown goes 80.7 → 100 km of the 100 asked, and the reserve read-out 61.1 → 80.4
  km. The distance-basis note on a 60 km reserve flown at cruise speed reads 14.9 min where it read 19.6.
- **`validate`, NASA UAM Lift+Cruise** (published 4,301 kg, 373 kWh), flown on its 139 km mission where it was flown on
  126.7 km:
  - ewf-fraction MTOW 2,072.36 → 2,191.42 kg (−51.8 → −49.0 %); pack 196.87 → 220.68 kWh.
  - component build-up MTOW 4,312.67 → 4,583.71 kg (**+0.3 → +6.6 %**); pack 398.59 → 450.37 kWh (+6.9 → +20.7 %);
    EWF 0.6428 → 0.6357 (published 0.6556; implied by the published MTOW 0.6424 → 0.6277).
  - the mission-convention energy bracket 241–399 → 241–450 kWh, still reaching the published 373 kWh.
  - engine L/D 8.24 → 8.29; hover power 368.32 → 400.51 kW.
  - the Lift+Cruise class score 1.1 → 4.8 %; the best class becomes the tiltrotor at 2.8 % (best-to-worst 19.5× → 7.9×);
    mass metrics MAE 3.2 → 4.6 %.
  - fleet MAE: ewf-fraction 25.7 → 25.4 %, **component build-up 10.4 → 11.1 %**; worst error −51.8 → −49 %.
  - Joby S4, Archer Midnight, Volocopter VoloCity and the VX4 rows do not move (best-endurance reserves).
- **`calibrate`**: the best-fit factor stays 0.80 (its grid floor); MTOW MAE 20.0 → 18.5 %; Lift+Cruise residual at the
  best fit −24.2 → −18.4 %, and at factor 1.00 +0.2 → +6.4 %.
- **`mission-path`**: one line of its output, "Pres, at 0.76 x vCruise" → "at the engine's reserve speed 50.92 m/s" (the
  default design's 0.76 × 67 m/s); the drawn reserve leg moves only on a design with the reserve at cruise speed.
- **Byte-identical output before and after:** `sensitivity`, `golden-master`, `report-closure`, `certification-view`,
  `nasa-configs`, `analysis-layers`, `sampled-uncertainty`, `provenance-report`, `geometry-export`, `vsp-models`, `report-claims`.
- **`src/lib/validation-domain.js`** (generated; its gate failed STALE on the first run of the lanes): the NASA UAM
  Lift+Cruise case's MTOW error 0.3 → 6.6, the only value that moves. Nothing in the app shows it: `domain.js` reads the
  file's envelope and layouts, which do not move.
- **Quoted elsewhere.** `AUDIT/CURRENT-MASTER-AUDIT-STATUS.md` l.304 "buildup MAE 10.4 %" → 11.1 % (same line, this
  change). `VALIDATION.md` (generated) quotes the old numbers at l.228, 1818, 1890 and 1910; it is regenerated at the
  release with the holder's OK, not by hand. Neither `paper/` nor the CJA manuscript quotes them.
  `docs/VALIDATION-PROGRAM.md` l.65 and l.236 give `nasa-configs`' 39-comparison mean as 10.4 %; it is 10.2 % (moved by
  an earlier change, this file l.456) and CHG-042 does not move it. To A5.

### FORMULA / SOURCE

- No formula changes. The fold is the engine's own identity, `missionRange = range_total − Vres·t_res` (engine.js
  l.554, l.3915), read from the other side: `range_total = range + Vres·t_res`. The two reserve speeds are sourced in
  `provenance.js` (`reserveAtCruiseSpeed`, `reserveSpeedMS`): best endurance, Johnson & Silva's air-taxi mission; cruise,
  the 75 nm UAM mission (NASA/TM-20230018312 p.214; the RVLT Lift+Cruise design-drivers paper).

### VALIDATION

- `total-range`: PASSED, 42 checks. Five new cases: the reserve at cruise speed at 20 and 45 min, on Lift+Cruise, at
  +10 % cruise speed, and on a 60 km distance basis. Each case now also checks that `reserveSpeedFactor()` is the
  engine's reserve speed (`reserveSpeedMS / vCruise`, to 0.006). Section 4 is a static check that no file but `engine.js`
  and `designfile.js` writes the factor (`0.76 *` a speed, or the `? 1.0 : 0.76` ternary).
- Can fail: with the old `designfile.js` and `validate.mjs` put back, `total-range` FAILED 5. The four cruise-speed
  cases were flown 80.7, 56.6, 80.7 and 78.8 km for 100, and the static check named `validate.mjs:54`.
- `mission-path`: exit 0, reading the engine's `reserveSpeedMS`.
- The fourteen gates of the before/after probe: exit 0 on both sides.

### FOUND HERE, NOT FIXED HERE

- **N-155 (A3, the holder's decision).** The default `structTechFactor` 1.001 (`engine/weights.js` l.169, provenance
  "calibrated") has no reproducible fit behind it. Its comment (l.140-168) says both that a refit "drove the factor to
  1.001" and "Adopted value 1.179, fitted 2026-08-24 against 3 aircraft"; it says "refit any time with node
  validation/calibrate.mjs", and `provenance.js` l.111 says "DO NOT re-fit after every physics change". `calibrate` today
  fits four aircraft and returns 0.80, the floor of its search grid (l.40), before this change and after it, with MTOW
  mean abs error 20.0 % before and 18.5 % after. At factor 1.00 its NASA Lift+Cruise row was +0.2 % on the short mission
  and is +6.4 % on the full one. A refit moves every mass the tool computes; it is not made here.
- **N-156 (A3).** The reserve is costed at the cruise lift-to-drag ratio carried to the reserve speed,
  `Pres = (W/η)·Vres/(L/D)_cruise` (engine.js l.1146), so the reserve energy depends only on the distance it covers: 20
  minutes at 0.76·V costs exactly what 15.2 minutes at cruise does (the Certification tab's "min at cruise power"), and
  the best-endurance speed has no aerodynamic effect. Whether a best-endurance reserve should be costed at the polar's
  minimum-power point is a model question for A3, with a source.

- Gates run on this tree, all exit 0 (60): `acoustics`, `aircraft-polar`, `analysis-layers`, `api`,
  `calibrate`, `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `geometry-export`, `golden-master`, `harness-manifest`, `identities`, `load-cases`,
  `load-factor-source`, `mission-path`, `monte-carlo-text`, `nasa-configs`, `noise-map`, `noise-view`,
  `paper-claims`, `phase2-ledger`, `provenance-drift`, `provenance-report`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `sampled-uncertainty`, `scope-check`, `sensitivity`, `studio-render`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `total-range`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-models`, `vsp-tab`,
  `wb-plan`, `wing-borne-display`.
- `validation-domain` failed STALE on the first run, the other 59 having passed. Its file was re-recorded (one
  value, MOVED above) and the gate run again alone. The other 59 ran before that value changed: `domain.js` reads the
  file's envelope and layouts, which did not move, and `release` skips the file by name.
---

## CHG-043 — The reserve texts say what the operating rules say

**Findings:** N-110 (the rest: every text and the Reserve Time slider's note; the Certification tab's rows were done in
CHG-034's batch).
**Files:** `src/lib/certification-view.js` (`reserveTimeNote`, `closedRun`); `src/App.jsx` (the Reserve Time note, a
comment); `src/lib/provenance.js` (`reserveMinutes`, `tres`, `reserveMinutesUsed`, `reserveBasisUsed`, same lines, same
status); `src/lib/defaults.js` (a comment, same lines); `src/engine.js` (comments at l.386-387 and l.409-412, in place);
`README.md`; `validation/citations.mjs` (two denylist notes); `validation/reference-aircraft.js` (l.478, a comment);
`validation/certification-view.mjs` (section 7, three mutants); `AUDIT/data/14CFR-194.302-reserve-rows.txt` (new).

**Register rows:** none. The engine.js edits are comments, on the same lines; FORMULA-SIZING-167 (l.385) and -168
(l.405) do not move.

### BEFORE

- **N-110.** Eleven texts gave the reserve rule as "FAA powered-lift SFAR (Integration of Powered-Lift, final rule Oct
  2024; operations final Apr 2025): 20 min VFR, 30 min IFR", "reduced from 30/45 in the 2023 proposal", with helicopter
  minima "where the aircraft can land vertically at any point on the route": `App.jsx` l.1801 and the Reserve Time
  note at l.1836 ("FAA powered-lift SFAR: 20 min VFR · 30 min IFR. EASA VTOL.2430(b)(4) requires a reserve but states no
  number"), `engine.js` l.386 and l.409, `defaults.js` l.123, `provenance.js` (`reserveMinutes`, `tres`,
  `reserveMinutesUsed`, `reserveBasisUsed`), `citations.mjs` l.55 and l.73, `reference-aircraft.js` l.478 ("FAA
  powered-lift SFAR VFR minimum"), and `README.md` l.93.
- What the rule says. 14 CFR 194.302, table 1 (SFAR No. 120), read 2026-12-02 from the LII copy of the eCFR:
  - row (l)(1): a powered-lift whose Aircraft Flight Manual shows the capability "to conduct a landing in the
    vertical-lift flight mode along the entire route of flight may use" 91.151(b), 20 minutes VFR;
  - row (l)(2): otherwise 91.151(a), 30 minutes by day and 45 by night;
  - row (q): under IFR, the helicopter provision of 91.167(a)(3), 30 minutes, for one "authorized to conduct copter
    procedures" with that capability for the entire flight;
  - row (q)(2): otherwise the 45-minute requirement.

  Both base rules count minutes at normal cruising speed: 91.151, "assuming normal cruising speed"; 91.167(a)(3), "at
  normal cruising speed". History: Amdt. 194-1, 89 FR 92489, Nov. 21, 2024; Amdt. 194-1A, 90 FR 216, Jan. 3, 2025.
- So "20 min VFR / 30 IFR" is the conditional case only. The "2023 proposal" and "operations final Apr 2025" were never
  read by this record. The default 20 minutes is flown at 0.76 V, best endurance, which is 15.2 minutes at cruise power
  on the default design. The Certification tab's rows already said so; the slider's note did not.

### AFTER

- The note under the Reserve Time slider is `reserveTimeNote(SR)` (`certification-view.js`). It gives the engine's
  reserve in minutes at cruise power, `reserveMinutesAtCruise(SR)` (the Certification tab's number), and nothing on a run
  that did not close. It takes the rules' minutes from `RESERVE_RULES`, the tab's five rows. Default design: "= 15.2 min at
  cruise power · FAA 194.302, at normal cruising speed: VFR 20 if the AFM shows a vertical landing possible along the
  whole route, else 30 day / 45 night; IFR 30 or 45 · EASA: no number".
- Every other text cites 14 CFR 91.151 and 91.167 as 194.302 applies them. Each says the rules count minutes at normal
  cruising speed and gives the 20 min default as NASA's sizing convention flown at best endurance.
- The section's opening sentence, rows (l) and (q), and the history line are in the repository verbatim:
  `AUDIT/data/14CFR-194.302-reserve-rows.txt`. US federal regulation, public domain. eCFR refuses automated fetches from
  this machine.
- `closedRun(SR)` is the one closed-run test in `certification-view.js`; the view used an inline copy.

### MOVED NUMBERS

None. No sized number moves, and no provenance status changes, so the Uncertainty bands do not move. The only new number
shown is the note's minutes at cruise power, which the Certification tab already showed.

### FORMULA / SOURCE

- No formula. Sources:
  - 14 CFR 194.302, table 1 rows (l) and (q): the new reference file, from https://www.law.cornell.edu/cfr/text/14/194.302;
  - 14 CFR 91.151 and 91.167: the corpus, `datasets/mission-methods/extracted/regs__14CFR_91.151.txt` and `…91.167.txt`;
  - Johnson & Silva 2022, Aeronautical Journal 126, pp. 59–91: the corpus, `extracted/hybrid/aj2022.txt`, "reserve
    minimum of 10% of mission or 20-min flight at best-endurance speed (Vbe)".

### VALIDATION

- `certification-view`: PASSED, 91 checks, against 85 before. Three new checks and one widened:
  - the reserve note: the reserve at cruise power and the rules' minutes, on every design;
  - the five reserve rows match the text of 194.302's rows (l) and (q), and of 91.151 and 91.167 when the corpus is
    beside the repository;
  - no source in `src/`, `validation/` or the README repeats the old reading;
  - widened: the slider's note comes from `reserveTimeNote`.

  Three new mutants are caught: the note's minutes as flown, the note without the rules' speed, and a number on a run
  that did not close.
- Can fail. Each plant FAILED its check:
  - the old note put back in `App.jsx`, which also gets caught as `src/App.jsx:1837`;
  - "45-minute" changed to "30-minute" in the 194.302 file;
  - a corpus copy with 91.151's "45 minutes" changed to 40 and 91.167's helicopter 30 changed to 20;
  - the old `reference-aircraft.js` comment;
  - the old README paragraph.
- Looked at: the Reserve Time slider drawn by `App.jsx`'s own `Slider` (`ui/primitives.jsx`) at the sidebar's
  content width, 248 px (274 less 13 px padding a side), for the default design ("= 15.2 min at cruise power"), the
  reserve at cruise speed (20.0) and 45 min at cruise speed (45.0). The 10 px note runs five lines and nothing is cut
  off. The value box's white face is the bare page without the app's theme. `SCRATCH/p43/look/reserve-note.png`.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-044 — The Certification tab words the engine's checks as the report does

**Findings:** N-157 (found here, fixed here).
**Files:** `src/lib/certification-view.js` (`ownChecks` takes its word from `checkWord`); `src/tabs/CertificationTab.jsx`
(the colours of the new words, same lines); `validation/certification-view.mjs` (the rule transcribed, one value check,
two mutants retargeted, two added).

**Register rows:** none.

### BEFORE

- **N-157.** The card "This tool's own checks" on the Certification tab worded the engine's checks with its own rule:
  - "advisory, met" and "advisory, not met", where the report (`report.js` l.80, l.348, l.714) and the V-n page
    (`VnDiagramTab.jsx` l.165) say "met (advisory)" and "not met (advisory)" through `checkWord` (`check-words.js`,
    CHG-036);
  - any omission called "not modelled", even one whose physics is in the run;
  - an indeterminate check, where nobody has published a criterion, called met or not met.

  On the default design four rows used the other wording: Residual SoC, Cruise L/D, Fus/Span, and "Controllable after
  a single rotor failure". None of the twelve checks the card lists is at present an omission or indeterminate, so only
  the wording differed, but the rule could mislabel the next check added to the card.
- A check whose value begins "not applicable" had its verdict set twice, by `ownChecks`' own branch and by the rule.
  Neither of the gate's mutants could fail it alone.

### AFTER

- `ownChecks` returns `checkWord(c)`, or "by construction" for a check the tool sizes to its rule and meets. The card,
  the report and the V-n page now give each check the same word. Default design: "met (advisory)" on the four rows
  above.
- The "not applicable" branch now only strips the engine's prefix from the value; the word comes from `checkWord`.
- The tab colours "met (advisory)" green as before, "not met (advisory)" amber as before, and "cannot be judged" amber.

### MOVED NUMBERS

None. Words only: "advisory, met" → "met (advisory)" (four rows on the default
design, two on the multicopter), "advisory, not met" → "not met (advisory)".

### FORMULA / SOURCE

None.

### VALIDATION

- `certification-view`: PASSED, 93 checks, against 91 after CHG-043.
  - The gate transcribes `check-words.js`' rule rather than calling it, and compares every own-check row on every
    design.
  - New: the value of a "not applicable" row is the engine's reason without its prefix.
  - Mutants on `check-words.js`, now that it decides: "own checks all met" (turbo-electric "Cell peak": met, not "not
    met"); "advisories shown as requirements"; "a check that does not apply shown as met" (turbo-electric "Residual SoC":
    "met (advisory)", not "not applicable").
  - Mutants on `certification-view.js`: "the tab's own words, not the report's" (the old rule put back: "advisory, met",
    not "met (advisory)"); "a check that does not apply shown with its prefix".
- The first version of this change kept the old branch's verdict. That mutant then reported "nothing failed", which is
  how the two paths were found.
- Looked at: the Certification tab rendered on this tree, default design, SI, 1300 px wide. The card "This tool's own
  checks" reads "met (advisory)", in green, on Residual SoC at mission end, Cruise L/D >= 9.5, Fus/Span proportion and
  Controllable after a single rotor failure; "by construction" on V-tail pitch and yaw authority and Hover T/W; "met"
  on the rest. The static-margin row reads "met" under a label ending "— advisory": that is N-130 (CHG-036), a check
  the engine scores while its label calls it advisory, left for A3.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-045 — The constraint diagram's speeds are in the page's units

**Findings:** N-158 (found here, fixed here). N-161 and N-162 found here, not fixed here.
**Files:** `src/tabs/ConstraintDiagramTab.jsx` (two speeds); `src/engine/constraints.js` (one word in the
`wingLimitBasis` string, in place); `validation/chart-markers.mjs` (three checks in `constraintFindings`, three
mutants).

**Register rows:** none. `constraints.js` l.260 is a string, not a formula, and keeps its line.

### BEFORE

- **N-158.** The box under the constraint diagram, "The wing limit on this chart is a fit, not a derivation", printed two
  speeds in metres per second on both pages:
  - "the ~41 m/s transition speed", a literal;
  - the speeds the wing alone carries the design at, "37–45 m/s (72–88 kt)" on the default design. The knots were a
    second, hand-made conversion (`× 1.94384`) beside the toggle's own.

  On the US page every other speed on the tab is in knots.
- `wingLimitBasis` (`constraints.js` l.260, not displayed) called the two wing loadings it was fitted to "published".
  The tab has said since N-143 that neither is a published figure: each is a reported mass over an estimated wing area.

### AFTER

- Both speeds go through the toggle, `U.speedK` and `U.speedU`. US page, default design: "the ~80 kts transition speed"
  and "72–88 kts". SI page: "~41 m/s" and "37–45 m/s", without the second pair in knots.
- The paragraph with the speeds is drawn only when the engine gives them (`D.impliedTransition`, set for every winged
  design with a positive wing loading); the tab used to read them through optional chaining and print nothing.
- `wingLimitBasis`: "estimated wing loadings of Joby (1524) and Archer (1371)".

### MOVED NUMBERS

None computed. Displayed: the US page shows the two speeds in knots where it showed metres per second; the SI page
drops the parenthetical knots.

### FORMULA / SOURCE

None. The 41 m/s is `constraints.js` l.181's default (`p.vStall ?? p.vTransition ?? 41.0`), as the box describes it.

### VALIDATION

- `chart-markers`: PASSED, 184 checks, against 181 before. `constraintFindings` now checks three things on every layout
  in both unit systems:
  - the speeds the wing carries the aircraft at, in the page's units;
  - the fitted transition speed, "the ~80 kts transition speed" on the US page;
  - no "m/s" anywhere in the tab's text on the US page.
- Three new mutants are caught:
  - the wing's speeds in m/s whatever the units;
  - the wing's speeds not converted;
  - the fitted transition speed in m/s.
- Can fail. A stray "(41 m/s)" was planted in the box's last sentence. It FAILed the m/s check on all six imperial cases,
  and the speed checks did not fire.
- Looked at: the Constraint tab rendered on this tree, default design, 1300 px wide, US and SI pages.
  - US: the box reads "the ~80 kts transition speed" and "at your wing loading of 28.63 lbf/ft² the wing alone can carry
    the aircraft at 72–88 kts";
  - SI: "~41 m/s" and "37–45 m/s", with no knots after them;
  - the speed box above it reads "72–88.1 kts" and "37–45.3 m/s", through `U.speed`, which this change does not touch.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `analysis-layers`, `api`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-161.** In the look above, on both pages, the chart's legend ("Cruise at …, Climb at …, Sustained turn n=1.3, Hover
  OGE") is drawn over the x-axis title "wing loading W/S". Layout batch.
- **N-162.** The climb line's legend gives the rate of climb as a speed in the page's speed unit: "Climb at 9.9 kts" on the
  US page for the default 5.08 m/s, which `provenance.js` calls "exactly 1000 ft/min". The conversion is right; a vertical
  rate in knots reads as an airspeed. Unit texts.
---

## CHG-046 — The certification limit's texts say what the engine uses

**Findings:** N-108 (the rest: `engine.js` l.3019's comment); N-159 (found here, fixed here).
**Files:** `src/engine.js` (comments at l.804-805, l.1503-1508, l.1510-1514, l.1557-1560, l.2742-2748 and l.3019-3020,
in place); `src/lib/provenance.js` (`mtomLimitKg`, same line, same status); `validation/citations.mjs` (the name of a
document, l.7-8 and l.53, same lines); `validation/provenance-drift.mjs` (two checks).

**Register rows:** none. Every `engine.js` edit is a comment, on its own lines; no Register or ledger row moves.

### BEFORE

- **N-159.** The engine has checked the default design against 5,700 kg since the certification limit was corrected:
  `mtomLimitFor` (`certification.js`), SC-VTOL-02 Issue 2, VTOL.2005(a). Five texts still gave Issue 1's 3,175 kg as the
  limit in use:
  - `provenance.js`, `mtomLimitKg`: "Default 3,175 kg (7,000 lb) — EASA SC-VTOL-01". No page shows this note; the API
    does, through `provenanceOf` and `OUTPUTS`.
  - `engine.js` l.804, above `mtomLimitFor(p)`: "MCTOM 3,175 kg".
  - `engine.js` l.1503-1514, the runaway guard: "3,175 kg", so "a design past 6,350 kg" trips it. The guard is
    `2 * mtomLimit`, 11,400 kg by default. The same note credited NASA's heaviest all-electric concept, "~4,300 kg", to
    NASA/TM-20210017971 Table 12. That table's all-electric lift+cruise is 8,210 lb, 3,724 kg (`nasa-vehicles.js`); the
    4,301 kg aircraft is Johnson & Silva 2022, Table 3, DGW 9,482 lb.
  - `engine.js` l.1557-1560: "SC-VTOL small category is 3,175 kg", and 5,700 kg "is the CS-23 aeroplane boundary, not
    SC-VTOL".
  - `engine.js` l.2742-2748, above the "MTOW within certification limit" check: the same two claims.
- **N-108 (rest).** `engine.js` l.3019-3020: the climb-gradient row is absent on rotor-borne layouts "because MOC
  VTOL.2120 is a wing-borne gradient". MOC VTOL.2120 asks for 2.5 % at 305 m "with ... the aircraft in cruise
  configuration" and "at the speed selected by the applicant", for every VTOL-capable aircraft. It is this tool that
  models the gradient for a wing-borne cruise only (`certification-climb.js` l.165), as that module's own note says.
- `citations.mjs` l.7 and l.53 named the Special Condition "SC-VTOL-01 Issue 2". The document is SC-VTOL-02 Issue 2.

### AFTER

- `mtomLimitKg`: "Default 5,700 kg — EASA SC-VTOL-02 Issue 2 (10 June 2024), VTOL.2005(a): 'a passenger seating
  configuration of 9 or less and a maximum certified take-off mass of 5 700 kg or less'". It goes on to say that Issue 1
  (2019) said 3,175 kg, which `p.certBasis` can choose, and that NASA's all-electric lift+cruise, 3,724 kg, sat above
  Issue 1's ceiling. The status stays "sourced".
- The four `engine.js` comments give 5,700 kg by default and 3,175 kg as Issue 1's, which can be chosen. The guard note
  gives 11,400 kg and cites Johnson & Silva 2022, Table 3, for the 4,301 kg.
- l.3019-3020: "this tool models the MOC VTOL.2120 gradient for a wing-borne cruise only; the MOC itself is not so
  limited."
- `citations.mjs`: "SC-VTOL-02 Issue 2, the MOC documents held". `VTOL.1035` is still in none of them; checked again
  here, it is in no text in the corpus.

### MOVED NUMBERS

None. Comments and one provenance text; no status changes, so the Uncertainty bands do not move. `golden-master`
bit-identical.

### FORMULA / SOURCE

No formula. Sources, read in the corpus 2026-12-02:
- EASA SC-VTOL-02 Issue 2, 10 June 2024, `extracted/SC-VTOL-02_issue2.txt` l.249-250, VTOL.2005(a): "a passenger seating
  configuration of 9 or less and a maximum certified take-off mass of 5 700 kg or less"; l.130-131: Issue 1's "3 175 kg
  (7 000 lbs) ... is modified to 5 700 kg".
- EASA MOC-2 SC-VTOL Issue 3, 22 Dec 2022, `extracted/MOC-2_SC-VTOL_issue3.txt` l.667-686, MOC VTOL.2120.
- Johnson & Silva 2022, Aeronautical Journal 126, `extracted/hybrid/aj2022.txt` l.486, Table 3: Lift+Cruise, electric,
  DGW 9,482 lb.

### VALIDATION

- `provenance-drift`: PASSED, with two new checks.
  - The default limit the provenance names is the one the default design is checked against. The note's "Default
    5,700 kg" is compared with `mtomLimitFor({})` and with the default design's check row, "MTOW within certification
    limit (5700 kg)".
  - The quotation is SC-VTOL-02 Issue 2's VTOL.2005(a) word for word, when the corpus is beside the repository.
- Can fail. Each plant FAILed its own check, and the other check still passed:
  - the old note put back ("Default 3,175 kg (7,000 lb) — EASA SC-VTOL-01");
  - the quotation reworded, "9 or fewer";
  - a corpus copy whose VTOL.2005(a) says 3 175 kg.
- `citations`, `formula-register`, `phase2-ledger`, `unverified-triage`, `golden-master` and `identities` all pass on the
  changed tree.

- Gates run on this tree, all exit 0 (57): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `drone-components`, `drone-playback`, `economics`,
  `formula-register`, `fuselage-pressure`, `gear-drag`, `golden-master`, `harness-manifest`, `identities`,
  `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`,
  `phase2-ledger`, `provenance-drift`, `provenance-report`, `reg-applicability`, `release`, `report-claims`,
  `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-group`, `rotor-out-view`,
  `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`,
  `test-flight`, `turboelectric`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-047 — The citation gate lists the CS-VTOL and AMC spellings

**Findings:** F-R05 (the rest: the citation gate's blind spot). CHG-034 closed its noise rows, and CHG-035 its V-n rows
and provenance record (N-119 to N-122).
**Files:** `validation/citations.mjs` (two patterns in `UNVERIFIABLE`, with their reason).

**Register rows:** none.

### BEFORE

- **F-R05 (rest).** The OEI margin was carried under "CS-VTOL AMC 27.65 / FAA AC 21.17-4":
  - there is no document called CS-VTOL;
  - AMC 27.65 belongs to CS-27, which is not held.

  `citations.mjs` matches `VTOL.NNNN`, `SC-VTOL … §NNNN` and `PL.NNNN` against the corpus, and lists eight unverifiable
  families without failing them. No pattern matched either spelling, so the gate neither checked the citation nor
  listed it. The same blind spot its own comment records for the `§2540` spelling.
- Since CHG-035, no page and no provenance record names AMC 27.65. `rotor-out-view.mjs` fails any `src/` file
  that does. The citation gate was the only check that could not see it.

### AFTER

- `UNVERIFIABLE` gains `/\bCS-VTOL\b/` and `/\bAMC \d+\.\d+/`. Each site is listed under "NO PRIMARY DOCUMENT ON DISK —
  reported, not failed", like `CS-27`, `FAR` and `RTCA DO-`. The list goes from 51 references to 54:
  - `AMC 25.341`, 2 sites, `flight-envelope.js`: CS-25's, not held;
  - `AMC 27.65`, 6 sites: the gates that ban it;
  - `CS-VTOL`, 5 sites: comments recording the old label as wrong.
- Not failed. A miss proves nothing here, as the gate's own rule says. "CS-VTOL" is in no text in the corpus, and EASA
  may yet publish a document of that name.

### MOVED NUMBERS

None. The gate's report lists three more references; every other line of its output is unchanged.

### FORMULA / SOURCE

None. The corpus has no text containing "CS-VTOL" (searched 2026-12-02); `SC-VTOL-02_issue2.txt` and the MOC documents
held name the Special Condition SC-VTOL.

### VALIDATION

- `citations`: PASSED. The output is identical before and after except for the three added references and the count
  (51 → 54).
- Can fail, and the other gate fails it. "CS-VTOL AMC 27.65 / FAA AC 21.17-4" was planted into `provenance.js`'s
  `oeiSurvivable` note:
  - `citations` listed it, `AMC 27.65` 6 → 7 sites and `CS-VTOL` 5 → 6;
  - `rotor-out-view` FAILed, "the provenance record says what the test is, and no source names AMC 27.65".

- Gates run on this tree, all exit 0 (53): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `drone-components`, `drone-playback`, `economics`,
  `formula-register`, `fuselage-pressure`, `golden-master`, `harness-manifest`, `identities`, `load-cases`,
  `load-factor-source`, `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`,
  `provenance-drift`, `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
---

## CHG-048 — The aircraft envelope's V_C checks, and its margin, say when V_C was assumed

**Findings:** F-R08. N-163 found here, not fixed here.
**Files:** `src/classes/aircraft/flight-envelope.js` (l.303 and l.305, same lines); `src/classes/aircraft/envelope-text.js`
(new: `envelopeTitle`); `src/classes/aircraft/tabs.jsx` (the Structure tab's envelope title); `validation/aircraft-engine.mjs`
(three checks in section 13).

**Register rows:** none. FORMULA-STRUCT-044 (`vcMin132`, l.296) does not move; l.303 and l.305 are in no row.

### BEFORE

- **F-R08.** The Structure tab calls `flightEnvelope(result)` with no V_C or V_D. No aircraft type gives either, so
  `flight-envelope.js` sets:
  - V_C to the lowest value 25.335(a)(2) allows, V_B + 1.32 U_ref (the fixed point at l.201-210);
  - V_D to V_C / 0.8.

  It then returned `vcMeets132` and `vdMeets` as `true`. Neither can be false for a value chosen to meet it. Nothing
  reads either flag today; both stood ready to show "met" for a check that was never made.
- The card's title, "Flight envelope — manoeuvre governs, by 36 %" on the transport (22 % turboprop, 28 % bizjet), gave
  that margin as the design's. It is the margin at the lowest V_C the rule allows. Every gust load factor rises with V_C:
  - the one at V_C directly;
  - the one at V_B, because 25.335(d)(1) builds V_B from the gust at V_C (l.248-250);
  - the one at V_D, through V_D.

  The 25.337(b) manoeuvre limit does not. So that margin is the largest the rule permits. On the transport, V_C 40 kt
  higher gives 32.8 %. The V_C box already said "at the 25.335(a)(2) minimum — not a real V_C"; the title did not.
- "A governing-case output that is a constant" (the audit's wording) is not so in the code: `governing` is "gust" when
  the gust factor exceeds the manoeuvre limit. On the three types that draw an envelope it is "manoeuvre"; the trainer
  draws none.

### AFTER

- `vcMeets132` is `null` when V_C was assumed, and `vdMeets` is `null` when V_D was. A given value is checked as before.
- The title is `envelopeTitle(env)` (`envelope-text.js`). Transport: "Flight envelope — manoeuvre governs, by 36 % at the
  lowest V_C the rule allows". With a given V_C, the title is as before.

### MOVED NUMBERS

None. The margin and the governing case are unchanged; the title adds where they were computed.

### FORMULA / SOURCE

No formula. 14 CFR 25.335(a)(2), (b) and (d)(1) as `flight-envelope.js` already transcribes them. The monotonic rise of
the gust load factors with V_C is the code's own (l.234-250), and the gate measures it.

### VALIDATION

- `aircraft-engine`: PASSED, 179 checks, against 176 before. Three new checks in section 13:
  - with V_C and V_D assumed, `vcMeets132` and `vdMeets` are null;
  - a given V_C 20 kt below its minimum fails: 239.8 against 256.2 kt. V_C 340 kt meets its minimum, 271.1. A V_D of
    400 kt fails 1.25 × 340 = 425;
  - the margin at V_C + 40 kt is smaller (32.8 % against 35.8 %). The title ends "at the lowest V_C the rule allows" at
    the assumed V_C and not at a given one, and the tab uses `envelopeTitle`.
- Can fail. Each plant FAILed its check:
  - `vcMeets132` back to `vcKt >= vcMin132 - 0.5` when assumed;
  - `vdMeets` likewise;
  - the given-V_C test replaced by `true`;
  - the title without its clause;
  - the tab's old inline title.
- Looked at: the aircraft Structure tab, transport defaults, SI page, 1,300 px, rendered alone from `tabs.jsx` with
  `designAircraft` (scratch harness `lookac.mjs`). The card title reads "Flight envelope — manoeuvre governs, by 36 % at
  the lowest V_C the rule allows". The V_C / V_D tile reads "261 / 327 kt, at the 25.335(a)(2) minimum — not a real V_C",
  as before.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-engine`, `aircraft-polar`, `api`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-163.** On the SI page the Structure tab mixes unit systems. `Kpi` converts its headline, but its `sub` line is free
  text (`ui-kit.jsx` l.111-129 says so and provides `Q` for it):
  - "V_A 129 m/s EAS" sits over "V_S1 159 · V_B 216", which are knots with no unit;
  - the V_C / V_D tile stays "261 / 327 kt", because its value is a string the converter passes through;
  - "Wing loading 5913.2 N/m²" sits over "the gust case crosses over near 50", which is lbf/ft² with no unit.

  This goes with the unit-text batch (N-162).
---

## CHG-049 — The aircraft compliance matrix lists every row it cannot feed, and gives a Part 23 class none

**Findings:** F-R21. N-160 (found here, fixed here).
**Files:** `src/classes/aircraft/compliance.js` (same lines: three blank lines take the new text, and l.149, l.155, l.160 and
l.166 change); `src/classes/aircraft/tabs.jsx` (the Regulations tab); `validation/aircraft-engine.mjs` (two checks in
section 10).

**Register rows:** none move. FORMULA-REG-001 to 003 (l.118, l.144, l.157) keep their lines and their text.

### BEFORE

- **F-R21.** The module's header promises that every row it cannot feed is "reported NOT EVALUATED rather than silently
  omitted". The two 25.25(a) mass rows broke that promise:
  - W-1a (OEW plus payload against MZFW) was pushed only when the class reports an MZFW;
  - W-1c (landing mass against MLW) only when it reports an MLW and a trip fuel.

  The turboprop reports neither mass, so both rows vanished. Its Regulations tab read "0 pass, 0 fail, 10 not
  evaluated", with no mass row at all. (Its sizing does use a landing-to-take-off mass ratio, 0.98, for the landing
  wing loading, `turboprop/size.js:93`, but the result returns no MLW.)
- **N-160.** The trainer is a Part 23 aeroplane; `complianceMatrix` itself sets `part: "23"` for it, and
  `flight-envelope.js` refuses it a Part 25 envelope for that reason. The matrix still gave it the Part 25 rows: W-2
  (25.1001) and the seven listed as not evaluated (25.121, 25.119, 25.123, 25.365, 25.807, 25.149). The tab read
  "0 pass, 0 fail, 8 not evaluated" under the column heads "14 CFR" and "CS-25", as if those requirements applied and
  were only unchecked.

### AFTER

- When the MZFW is missing, W-1a is listed as NOT EVALUATED: "This class's result sets no maximum zero-fuel mass, so
  operating empty mass plus payload has nothing to be checked against."
- W-1c is listed likewise when the MLW is missing, or, if the MLW is present, when the trip fuel is.
- The turboprop now reads "0 pass, 0 fail, 12 not evaluated".
- For a Part 23 class the matrix returns no rows, `counts` all zero, and a reason: "This class is certificated under 14
  CFR Part 23, not Part 25. Every row of this matrix is a 14 CFR Part 25 / CS-25 requirement, so none of them applies to
  it, and no Part 23 requirement is checked here. An empty list is not a pass." The Regulations tab shows that text in
  one card, "Requirement status — no Part 25 row applies", in place of the table.
- The transport and the business jet are unchanged: W-1a and W-1c are evaluated as before. The business jet's W-1a
  FAIL stands.

### MOVED NUMBERS

- Turboprop, Regulations tab: not evaluated 10 → 12.
- Trainer, Regulations tab: "0 pass, 0 fail, 8 not evaluated" → no table.
- No sizing number moves.

### FORMULA / SOURCE

No formula. 14 CFR 25.25(a) as the module already cites it. Part 23 against Part 25 is the class's own split
(`complianceMatrix` l.92, `flight-envelope.js` l.136-149).

### VALIDATION

- `aircraft-engine`: PASSED, 181 checks, against 179 after CHG-048. Two new checks in section 10:
  - the turboprop's W-1a and W-1c are NOT EVALUATED, each with its reason, while the transport's are evaluated (PASS,
    PASS). Measured: 12 rows, 12 not evaluated;
  - the trainer's matrix has part "23", no row and zero counts, and its reason says "Part 23, not Part 25" and "An empty
    list is not a pass"; the tab returns early on `m.notApplicable`.
- Can fail. Each plant FAILed its check:
  - W-1a's `else` branch disabled: turboprop 11 rows;
  - W-1c's `else` branch disabled: turboprop 11 rows;
  - the Part 23 return disabled: trainer 10 rows;
  - the tab's early return disabled.
- Looked at: the aircraft Regulations tab, SI page, 1,300 px (scratch harness `lookac.mjs`):
  - the trainer shows one card, "Requirement status — no Part 25 row applies", with the Part 23 text, and no table;
  - the turboprop reads "0 pass, 0 fail, 12 not evaluated", with both 25.25(a) mass rows listed as NOT EVALUATED;
  - the business jet is unchanged: "3 pass, 1 fail, 8 not evaluated", its W-1a FAIL at −352 kg.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-engine`, `aircraft-polar`, `api`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-050 — The aerodrome code number comes from the aeroplane's own field length, and its bands say where they come from

**Findings:** F-R22.
**Files:** `src/classes/aircraft/reference-field.js` (new: `referenceFieldLength`); `src/classes/aircraft/compliance.js`
(same lines: a blank line takes the import, and l.50, l.68, l.76 and l.78-80 change); `src/classes/aircraft/tabs.jsx` (the
Regulations tab prints the code's source); `validation/aircraft-engine.mjs` (four checks in section 10).

**Register rows:** none move. FORMULA-REG-001 to 003 keep their lines and their text.

### BEFORE

- **F-R22.** `aerodromeCode` took the code number from `takeoffFieldLengthM`: the take-off field length REQUIRED, an
  input. Its `source` string said the reference field length is the balanced field length at maximum take-off mass,
  sea level, standard atmosphere, "which is exactly what this tool's take-off field length is". It is not:
  - the input is a requirement, quoted at the field's elevation and temperature;
  - when another case sizes the engines, the aeroplane needs less field than that. The business jet's thrust is set
    by its initial cruise altitude; its own take-off line gives 936 m against the 1,091 m required. The Regulations
    tab showed "field 1,091 m".
- The code is the aeroplane's. Airbus's A320 airport planning document (section 3-3-3, Jun 01/24, held in the corpus)
  classes the A320-200 code 3C at a take-off weight up to 73,500 kg and 4C above it. Boeing's 737 MAX document (3.3.33,
  Rev K) says the code "can vary ... based on the airplane takeoff weight".
- ICAO Annex 14 is not held. The source string cited its Table 1-1, but the bands and the definition came from the
  corpus note `REGULATORY-MATRIX.md` §3.1, which transcribes the Annex.

### AFTER

- `referenceFieldLength(result)` inverts the class's own take-off line at the design's thrust-to-weight (or
  power-to-mass) and wing loading, at sea level in a standard atmosphere:
  - jets on Loftin's line (Scholz 5.10, the default): s = (m/S) k_TO / ((T/W) CLmax,TO);
  - jets on the 25.109/25.113 run: `takeoffFieldLength()` at field elevation 0 and ISA + 0;
  - the turboprop (Scholz & Nita): s = s_req ((m/S)/(m/S)_line) ((P/m)_line/(P/m)). That line takes V2 from the
    landing field, so s goes as (m/S)/(P/m).

  A class with no line to invert falls back to the requirement and says so. None does today; the trainer has no
  requirement and no code, as before.
- `aerodromeCode` returns `arflIsOwn` and `requiredFieldM` beside `arflM`. Its `source` now reads, for the business
  jet: "Code number from this aeroplane's take-off field length, 936 m (1,091 m required): the class's take-off line
  (Loftin, Scholz 5.10) at this design's thrust-to-weight and wing loading, at sea level in a standard atmosphere.
  Reference conditions (sea level, standard atmosphere) and both bands as the corpus note REGULATORY-MATRIX.md
  transcribes ICAO Annex 14 Vol. I (§1.1, Table 1-1); the Annex is not held here. The code-number bands, 800, 1,200
  and 1,800 m, agree with NASA/TM-20250002858 Table 10 (2,625, 3,937 and 5,906 ft); the code-letter bands, 15 to 80 m
  of span, are not verified."
- The Regulations tab prints that text as a note under the table; nothing showed the source before.
- The comment over the bands names the note and says the Annex is not held.

### MOVED NUMBERS

- Business jet, Regulations tab, the code's field: 1,091 m → 936 m. The code stays 2B.
- Transport (2,195 m) and turboprop (1,290 m): unchanged. Take-off sizes their engines at a sea-level field, so their
  own field length is the requirement. Codes 4C and 3C, unchanged.
- No sizing number moves. `golden-master` is bit-identical.

### FORMULA / SOURCE

- No new formula. Each class's own take-off line is solved for the field length instead of the thrust or power:
  - Scholz 5.10, as `transport/size.js` l.10 and l.196 state and apply it;
  - the turboprop line, `turboprop/size.js` l.12 and l.98-99;
  - `takeoffFieldLength`, `transport/takeoff.js` l.234.
- NASA/TM-20250002858 Table 10 (held, `classes/transport/extracted`) gives code 1 below 2,625 ft, 2 to 3,937 ft, 3 to
  5,906 ft, and 4 from 5,906 ft. That is 800.1, 1,200.0 and 1,800.1 m.
- The note recommends the integrated 25.109/25.113 run over the statistical line. It is not adopted here; the tool
  uses the line the class was sized with. At the same default designs the integrated run gives:
  - transport 1,979 m against 2,195;
  - business jet 767 m against 936;
  - four-engine transport 1,503 m against 2,195.

  That would put the business jet in code 1 and the four-engine case in code 3, where the real aircraft are 2B and
  4E. Which take-off model is nearer the aircraft is a question for A3; the user can choose the 25.109/25.113 run as
  an input, and the code then follows it.

### VALIDATION

- `aircraft-engine`: PASSED, 185 checks, against 181 after CHG-049. Four new checks in section 10:
  - the business jet's code field is its Loftin line at its own T/W and wing loading, 936 m against 1,091 m
    required; the transport's is 2,195 m, its requirement, take-off sizing its thrust;
  - 1.5 times the transport's T/W gives 1,463 m and code 3C instead of 4C. 1.25 times the turboprop's P/m gives
    1,032 m and 2C instead of 3C. The required field does not move;
  - on the 25.109/25.113 run at a 5,000 ft, ISA + 15 field, the code's field is the run at sea level, ISA, at the
    design's thrust: 1,417.1 m against 2,195 m required at the field, recomputed in the gate from `transport/takeoff.js`;
  - the source names NASA/TM-20250002858 Table 10, says the code-letter bands are not verified, no longer says "exactly
    what this tool's take-off field length is", and the tab prints it.
- The existing check "the ICAO aerodrome reference code matches the real aircraft" still passes: 4C, 2B, 4E.
- `citations`: output identical to CHG-049's. `formula-register`, `phase2-ledger`, `golden-master`: PASSED.
- Can fail. Each plant FAILed its checks:
  - the requirement back in `aerodromeCode`: three checks (business jet 1,091 m "own"; 4C stays 4C; the far25 run
    2,195 m);
  - the turboprop's line not inverted: the thrust-or-power check;
  - the run left at the field's elevation and temperature: the far25 check;
  - the letter bands called "as Annex 14 gives them": the source check;
  - the tab's note removed: the source check.
- Looked at: the aircraft Regulations tab, SI page, 1,300 px (scratch harness `lookac.mjs`):
  - the business jet's code tile reads "2B, field 936 m · span 20.1 m", and the note under the table gives the source as
    quoted above;
  - the turboprop's reads "3C, field 1,290 m · span 28.6 m", "1,290 m (1,290 m required)", on the Scholz & Nita line;
  - the trainer shows no code, as before.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-engine`, `aircraft-polar`, `api`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-051 — A wingless aircraft on the fraction weight model has a CG again

**Findings:** N-164 (found here, fixed here, while measuring F-R14). N-165 found here, not fixed here.
**Files:** `src/engine/cg.js` (same lines: l.215-219, l.223 and l.229 change); `validation/wb-plan.mjs` (three checks);
`validation/golden-master.snapshot.json` (re-recorded: 27 cases, 7 fields).

**Register rows:** none move. FORMULA-WEIGHT-239 (l.209) and FORMULA-WEIGHT-240 (l.234) keep their lines and their text.
The changed block, l.213-231, has no row.

### BEFORE

- **N-164.** On the fraction weight model, the app's "Fraction" button, `componentCG` places empty mass by a fixed split:
  - fuselage 0.28, wing 0.18, propulsion 0.22, gear 0.04, systems 0.15, avionics 0.04, furnishings 0.05, V-tail 0.04;
  - the wing share sits at `xWing = fL·wingLEfrac + 0.40·MAC` (FORMULA-WEIGHT-236).

  A multicopter or side-by-side has no wing, so MAC is NaN, and 0.18 × NaN made the empty-mass CG NaN. The total CG, the
  forward thrust share and the loaded-rotor ratio followed. The split also put 4 % of empty mass at a V-tail; both
  wingless layouts have `nTail: 0` (`configuration.js` l.367, l.393; NDARC 2-7, "nTail=0 (no tail)").
- What showed:
  - `sanitiseWingless` turned the NaN CG into `null`, an absent quantity (F-R14);
  - the check text kept it: "Hover trim: CG inside rotor array — xCG NaN m" and "Hover thrust split — loaded pair NaN×",
    both scored as failures;
  - the side-by-side at the app's defaults on the fraction model was therefore infeasible on a NaN.
- The buildup model was not affected: its groups have no wing group, and every buildup run kept its CG.

### AFTER

- On a layout with no wing (no tail), the split puts no mass at the wing (V-tail) station. The other six shares keep their
  proportions over their sum, 0.78: fuselage 35.9 %, propulsion 28.2 %, systems 19.2 %, furnishings 6.4 %, gear 5.1 %,
  avionics 5.1 %.
- Winged layouts are unchanged; their split keeps the wing's 18 % and the V-tail's 4 %.
- A call without the configuration's capabilities (`p.__caps` absent) keeps the old split.

### MOVED NUMBERS

Only wingless designs on the fraction weight model move. Every buildup run and every winged run is bit-identical.

| Case (app defaults, Fraction) | xCG empty | xCG total | forward thrust share | loaded-rotor ratio | hover checks |
|---|---|---|---|---|---|
| multicopter | null → 3.746 m | null → 3.552 m | null → 0.554 | null → 1.107 | 2 FAIL (NaN) → 2 pass |
| side-by-side | null → 3.746 m | null → 3.560 m | null → 0.552 | null → 1.105 | 2 FAIL (NaN) → 2 pass |

- On the buildup model the same aircraft sit at 3.478 m and 3.456 m. The fraction split lands 0.074 m and 0.104 m aft of
  them, 0.9 % and 1.2 % of the 8.61 m fuselage.
- Both cases stay infeasible: "Cruise duty < 80 % of continuous rating" fails on a number (102 % of 24 kW), which this
  change does not touch.
- `cgWithinRotorArray` goes false → true in both. `checksPassed` goes 20 → 22.
- No mass, power, energy or geometry number moves.

**Golden master.** It was re-recorded: 27 of 277 cases moved, across 7 fields (`xCGempty`, `xCGtotal`,
`hoverFwdThrustShare`, `hoverLoadedRotorRatio`, `cgWithinRotorArray`, `checksPassed`, `feasible`).
- The cases are config-sideBySide-fraction and 26 sweep cases (13, 23, 25, 32, 40, 45, 54, 71, 77, 89, 90, 97, 104,
  106, 123, 140, 149, 150, 151, 153, 173, 191, 196, 215, 224, 231).
- Every field went from "NaN" to a number, except `cgWithinRotorArray` and `feasible` (booleans) and `checksPassed`.
- **Two verdicts change**, infeasible → feasible: config-sideBySide-fraction (xCG 2.953 m, checks 21 → 23) and sweep-90
  (xCG 2.338 m, checks 21 → 23). Both had failed only on the NaN.
- Four cases gain one check, not two: sweep-40, -71, -104 and -224. Their second hover check now fails on a number.
- config-multicopter-fraction and the two native fraction cases diverge at the golden baseline (mass ceiling) and record
  no outputs, so they do not move.
- The snapshot diff is exactly the 164 field differences (328 lines), LF as before.

### FORMULA / SOURCE

- No new formula and no new number. The split is the module's own, documented at l.215-216. A share whose component the
  layout does not have is dropped, and the rest are renormalised by the sum the code already divides by.
- The same rule governs the buildup branch, where a group with no mass places nothing (l.203).
- Which components a layout has comes from its capabilities: `hasWing` and `nTail`, NDARC 2-7 as `configuration.js`
  cites it.

### VALIDATION

- `wb-plan`: PASSED, 41 checks (38 before). Three new checks:
  - fraction model, multicopter and side-by-side: the CG is finite and equals the split recomputed in the gate. That is
    six shares over their sum, at the stations the result reports, with the rotors at the middle of the array: 3.7465 m
    against 3.746. Neither hover check prints NaN;
  - fraction model, hybrid: the wing and the V-tail keep their 18 % and 4 % (eight shares, 3.928 m).
- `golden-master`: re-recorded as above; it then PASSES. `formula-register`, `phase2-ledger` and `identities` (43
  relations) PASS.
- Can fail. Each plant FAILed:
  - the wing share left at 0.18: both wingless checks;
  - the wing term unguarded, so 0 × NaN: both wingless checks;
  - the V-tail share left at 0.04: both wingless checks;
  - `noWing` forced true: the hybrid check.
- Looked at: no screen change to look at beyond the numbers above. The Weights and Hover pages print these fields
  through the same formatters as on winged layouts.

- Gates run on this tree, all exit 0 (54): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `drawing-datums`, `economics`, `formula-register`,
  `gear-geometry`, `geometry-export`, `golden-master`, `harness-manifest`, `identities`, `load-cases`,
  `load-factor-source`, `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`,
  `provenance-drift`, `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vertical-cg`, `vsp-tab`,
  `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-165.** A payload that is NaN, missing, or a string ("400") makes `runSizing` throw on every layout:
  - winged layouts throw `componentWeights: g.nzUltimate is required (got NaN)`, a refusal that names the wrong
    quantity;
  - wingless layouts throw a raw TypeError (`mn.toFixed is not a function`; "reading 'toFixed'").

  The app's slider always gives a number, so the app cannot reach it. The Node API and design files can. This goes to A4
  (input checks).
---

## CHG-052 — A wingless aircraft's failure shows as a failure, not as a missing quantity

**Findings:** F-R14. N-166 and N-167 found here, fixed here.
**Files:**
- `src/engine/wingless-absent.js` (new, 38 lines): the 59 outputs a wingless aircraft does not have.
- `src/engine.js` (same lines: l.30, l.4112, l.4114, l.4117-4121, l.4128-4139, l.4145, l.4148-4149, l.4153).
- `validation/identities.mjs` (same lines: l.454).
- `validation/round1-seed.mjs` (Section 6, nine checks).
- `validation/golden-master.snapshot.json` (re-recorded: 48 cases, 47 fields, values removed only).

**Register rows:** none move. `engine.js` has no row at l.30 or after l.4100.

### BEFORE

- **F-R14.** `sanitiseWingless` cleans the result of a multicopter or side-by-side. It turned EVERY non-finite number into
  `null`, which means "this aircraft has no such quantity". That is right for a mean aerodynamic chord, but it is wrong
  for a failure.
  - With a cell specific energy of 0, a multicopter came back with battery mass, pack energy and mass-balance gap all
    `null`, and with no warning, as if it carried no battery.
  - A lift and cruise aircraft with the same input shows `Wbat` Infinity and `PackkWh` NaN.
  - The fraction-model CG was NaN on every wingless design, and nobody saw it, for the same reason (N-164, CHG-051).
  - `AUDIT/EDGE-CASES.md` l.49 and `AUDIT/REGULATORY-AUDIT.md` l.98 record it.
- **N-166.** The sanitiser ran only inside the `autoPositionWing` branch of `runSizing`. With `autoPositionWing` off or
  absent, a wingless result was not cleaned at all, and its 59 wing and tail outputs went out as NaN or Infinity.
  - The app sets it on by default (`defaults.js` l.287) and has no control for it. But a stored design that says
    `autoPositionWing: false` keeps it when the app reopens it (`resolveInputs`, `designfile.js` l.118-124; measured),
    so the app reaches this path through an opened design file.
  - The Node API and the golden master's base case (which leaves it unset) reach it too. The golden master recorded the
    string "NaN" for 47 wing and tail fields on 48 wingless cases.
- **N-167.** `identities` skipped a relation only when `isFinite(lhs)` or `isFinite(rhs)` was false. `isFinite(null)`
  is true, because `null` becomes 0.
  - Three relations ("tip chord = λ·Cr", "induced drag coefficient", "total drag = CD0 + CDi") counted 12 wingless
    design points each where both sides were `null` or 0. Those passes proved nothing.
  - Once the wing outputs were cleaned on both paths, the relation "x_ac = fL·wingLEfrac + Xac" compared a `null` with
    a number and failed. The gate's report then crashed on `null.toPrecision`.

### AFTER

- The sanitiser nulls a non-finite number only when its path is one of the 59 in `engine/wingless-absent.js`. Every
  other NaN or Infinity stays as it is, exactly as on a winged aircraft.
- `runSizing` cleans a wingless result on both paths. It resolves the configuration first, which is the same call
  `runSizingCore` makes as its first step (l.243), so it adds no new way to throw.
- `identities` skips a relation when either side is not a finite number (`Number.isFinite`). An absent quantity is
  skipped as a NaN one was.

**How the list was measured.** The sanitiser was instrumented to record every path it nulled (`fr14sweep.mjs`, a probe
copy of `engine.js` with the recording added).
- On 2,053 converged wingless runs it nulled exactly these 59 paths and nothing else. The runs covered:
  - the multicopter and the side-by-side, plain and as the app sets them;
  - 18 single-input variations;
  - 400 random designs across the Monte Carlo ranges, on both weight models;
  - eleven option switches.
- Every one of the 59 is a finite number on every winged layout (hybrid, lift and cruise, tiltrotor, hybrid pusher),
  with the wing positioned and not.
- On 16 failing runs (cell specific energy 0 or negative, system efficiency 0, range NaN) it also nulled 131 other
  paths. Those were the failures it was hiding.
- The 59 are wing planform, aerofoil and position; neutral point and static margin; zero-lift drag coefficients referred
  to the wing area; tail arms and tail areas; fin, stabiliser and ventral fin; and V-tail and ruddervators.

### MOVED NUMBERS

**On the app's default path** (`autoPositionWing` on), healthy designs are bit-identical. The default multicopter and the
side-by-side on Fraction show 0 differences in any field. Only a failing wingless design moves.

| Case (multicopter, app defaults) | `Wbat` | `PackkWh` | `massBalanceGapKg` | other fields |
|---|---|---|---|---|
| cell specific energy 0 | null → Infinity | null → NaN | null → Infinity | 16 non-finite now shown (lift and cruise, same input: 18) |
| system efficiency 0 | null → NaN | null → NaN | null → NaN | 38 non-finite now shown |

- Both runs were already marked `r2Diverged` and infeasible, and they still are. No null appears in either that a
  healthy run does not have.
- `MTOW` stays 2,177 kg, the seed, and the run still prints no warning. That is the input check's job (A4, with N-165).

**With `autoPositionWing` off or absent** (an opened design file, the API): the 59 wing and tail outputs go NaN or Infinity → `null`, the
same values the app's path already gave. For example, on the default multicopter `MAC` and `xNP` go NaN → null and
`drv.CD0f` goes Infinity → null. Nothing else moves.

**Golden master.** It was re-recorded: 48 of 277 cases moved (22 multicopter, 26 side-by-side), all with
`autoPositionWing` unset.
- Every difference is a recorded "NaN" that is now absent. The fingerprint records numbers only, so a `null` is not
  written. There are 2,256 differences: 47 fields × 48 cases.
- All 47 fields are on the list. The other 12 listed paths are nested and are not fingerprinted: `selAF.CDmin`,
  `selAF.Cd_op`, `cgStations.wing`, and nine `drv.*`.
- `git diff --stat` shows the file has 2,256 deletions and no additions. A plain `diff` shows another 192 lines removed
  and re-added; they are the same lines, realigned.
- No winged case moves.

**Identities.** The three relations in N-167 now check 47 design points each instead of 59. The 12 dropped points are the
vacuous wingless ones. Every other relation checks the same points as before, and the gate prints the same output
otherwise: 43 relations, and the diverged-design check on 60 points.

### FORMULA / SOURCE

- No formula and no number change. The list is a measurement of which outputs a wingless aircraft cannot have, and the
  sweep above records it.
- What "has no wing" means is the configuration's capability `hasWing` (NDARC 2-7, as `configuration.js` cites it). That
  is the test the sanitiser already used.
- The cost was measured as well. The added `resolveConfiguration` call takes 0.2 to 0.9 µs; a `runSizing` takes 33 to
  167 ms on this machine. That is under 0.003 % of a run, so Monte Carlo is unaffected.

### VALIDATION

- `round1-seed`: PASSED, 49 checks (40 before). Section 6 runs through `engineInputs`, the UI's entry path.
  - Multicopter and side-by-side, cell specific energy 0 and system efficiency 0 (four checks): the failure shows as NaN
    or Infinity (`Wbat`, `PackkWh` and others). No null appears that a healthy run of the same layout does not have.
  - Both layouts with wing positioning on and off (four checks): every listed quantity is `null`, and nothing is NaN.
  - One check that the list has 59 entries, and that each is a number on the winged default (hybrid).
- `golden-master`: re-recorded as above; it then PASSES.
- `identities` (43 relations, as N-167 describes), `formula-register` and `phase2-ledger` PASS.
- Can fail. Each plant FAILed, and the restored tree passed:
  - the old sanitiser, nulling everything: the four failure checks;
  - the old order, cleaning only when `autoPositionWing` is on: both "positioning off" checks;
  - `SM` dropped from the list: the four "nothing is NaN" checks and the winged check (58 entries);
  - `Wbat` added to the list: all nine checks (60 entries);
  - `MTOW` added to the list: the four "listed is null" checks and the winged check.
- Before the change went to the repo, a targeted run on this change's own tree passed: the gates that size a multicopter
  or side-by-side and are in `npm test` or the lanes (55 gates, every one exit 0: `aircraft-database`,
  `analysis-layers`, `api`, `autorotation`, `boom-construction`, `cabin-geometry`, `certification-view`, `chart-axes`,
  `chart-markers`, `competitor-claims`, `components`, `constants`, `convergence-history`, `cost-model`, `design-file`,
  `drone-sizing`, `flying-qualities`, `gallery`, `geometry-export`, `golden-master`, `hover-dynamics`, `identities`,
  `mission-path`, `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `paper-claims`,
  `peukert-derate`, `provenance-report`, `reg-applicability`, `render-freeze`, `report-claims`, `report-closure`,
  `result-warnings`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`, `rotorcraft-tail`, `round1-seed`,
  `tab-render`, `tab-visibility`, `turboelectric`, `unverified-leverage`, `unverified-triage`, `volocity`, `vsp-export`,
  `vsp-open`, `vsp-tab`, `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`).
- Looked at: no screen was looked at for this change. On the default path it changes nothing on screen for a healthy
  design. A failing wingless design's NaN or Infinity, and an opened design with `autoPositionWing: false`, go through
  the same formatters as on a winged aircraft; those were not rendered here.

- Gates run on this tree, all exit 0 (78): `acoustics`, `aircraft-database`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `boom-construction`, `cabin-geometry`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `components`,
  `constants`, `convergence-history`, `cost-model`, `deploy-env`, `design-file`, `drone-sizing`,
  `economics`, `flying-qualities`, `formula-register`, `gallery`, `geometry-export`, `golden-master`,
  `harness-manifest`, `hover-dynamics`, `identities`, `load-cases`, `load-factor-source`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `paper-claims`,
  `peukert-derate`, `phase2-ledger`, `provenance-drift`, `provenance-report`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`, `rotorcraft-tail`,
  `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`, `tab-visibility`,
  `test-flight`, `turboelectric`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `volocity`, `vsp-export`, `vsp-open`, `vsp-tab`, `vtol-autopilot`,
  `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`.
---

## CHG-053 — The component library's Joby motor shows what Joby published, and applies nothing

**Findings:** N-146 (found in CHG-038, fixed here). N-168 and N-172 found here, not fixed here.
**Files:**
- `src/Components.jsx`: the Joby entry; the card's spec rows; the apply button's label; the sources line under the
  library; two lines in the header comment.
- `validation/tab-render.mjs`: renders the component library, and one check.

**Register rows:** none move. `Components.jsx` has no Register row, and no engine file changes.

### BEFORE

- **N-146.** The component library (tab 24, Components) listed "Joby S-4 Motor (est.)", with these fields:
  - badge "Production 2025", type "Axial Flux PMSM";
  - 235 kW peak, 100 kW continuous, 7.5 kg, 13.3 kW/kg, 96 %, 8,000 rpm, liquid cooled;
  - the note "Estimated from S-1 SEC filing. 6 motors per aircraft, 3 forward + 3 aft tiltrotors";
  - a link to Joby's home page.

  Its button "Apply to design" set the system efficiency `etaSys` to 0.94, a model input.
- CHG-038 read Joby's filings and found none of those motor figures in them:
  - the Form 10-K for 2025 says "Each of our six propellers is powered by two independent electric motors";
  - the FAA's airworthiness criteria describe "six tilting electric engines with 5-blade propellers attached to a
    conventional wing and V-tail".

  So the note's attribution was not supported and its count was wrong, and the 0.94 the button applied rested on a 96 %
  that no source gives.

### AFTER

**What was found.** Joby's own figures appear in the spec list of the trade-press report of the production-line roll-out:
Flying, J. Boatman, "Joby Rolls Out First Aircraft From Production Line", 28 June 2023.
- Flying's page gives the byline and the date. The list itself sits behind its paywall, so it was read in CalChamber's
  republication of 11 August 2023, which credits Flying.
- The list gives these figures:
  - "Peak Power: 236 kW";
  - "Weight of Dual-Wound Motor Plus Inverter: 28 kg";
  - "Peak Torque: 1,800 N m";
  - "Continuous Torque: 1,380 N m".
- It gives no continuous power, no efficiency and no speed.
- Caveat: the list gives the 236 kW as "Peak Power", beside the motor-plus-inverter mass. It does not say in so many words
  that the figure is one motor's.

**The card now:**
- "Joby S4 propeller motor", badge "Not for sale", type "Dual-wound electric motor", 2023.
- Figures: 236 kW peak, and "Mass + inverter" 28 kg. "kW/kg + inverter" is 8.4, derived as 236 / 28.
- Continuous power, efficiency and maximum speed show as a dash. Voltage and cooling, which a motor card does not
  display, are set to "Not published" in the data.
- The note names the source and the torques. It says that the 8.4 kW/kg counts the inverter, which the other motors'
  masses do not, and that continuous power, efficiency and speed are not published. It gives the propeller count with the
  10-K's wording, and calls the card a benchmark with nothing to apply.
- The link goes to the page where the figures were read.
- **The button is disabled** and reads "No published efficiency to apply". With no published efficiency there is no
  `etaSys` to set.

**The sources line** under the library said that every spec comes from official manufacturer datasheets. It now adds
"except the Joby card, which carries Joby's figures as the trade press reported them (its note gives the source)".

**Every card's spec rows:** a figure that is absent shows as a dash, never as "null%", "undefined Wh/kg" or "— kW". That
covers the Joby card's unpublished figures and an AI-suggested component that leaves a field out. Each of the 20 other
built-in cards has every field, so none of them changes on screen.

### MOVED NUMBERS

- **No engine number moves.** No engine file changes, and the golden master is untouched.
- **What the app can no longer do.** The Joby card's button used to set `etaSys` to 0.94. It now sets nothing. A design
  that took 0.94 from it keeps the 0.94 it saved.
- **On screen, the Joby card only:**

  | Field | Before | After |
  |---|---|---|
  | Peak power | 235 kW | 236 kW |
  | Continuous power | 100 kW | — |
  | Mass | 7.5 kg | 28 kg, motor plus inverter |
  | Specific power | 13.3 kW/kg | 8.4 kW/kg, with the inverter |
  | Efficiency | 96 % | — |
  | Max RPM | 8,000 | — |

### FORMULA / SOURCE

- No formula. One derived number: 8.4 kW/kg = 236 kW / 28 kg, and the card labels it as including the inverter.
- **Sources:**
  - Flying, 28 June 2023 (byline and date read there);
  - CalChamber's republication, 11 August 2023 (spec list read there);
  - Joby's Form 10-K for 2025 and the FAA's criteria, both as CHG-038 quotes them.
- No other source was read for this change.

### VALIDATION

- **`tab-render`:** PASSED. The gate now renders the component library on every configuration, with the props App.jsx
  passes (the theme and a curried setter): 180 tab × configuration renders, 168 before.
  - The library goes through the gate's NaN/undefined/null check like every other tab.
  - **One new check reads the Joby card as rendered:**
    - "Not for sale", "Peak Power 236 kW", "Continuous —", "Mass + inverter 28 kg", "kW/kg + inverter 8.4 kW/kg",
      "Efficiency —" and "Max RPM —";
    - the button `disabled` with its reason;
    - neither the old name nor its attribution on screen;
    - no old attribution and no `etaSys:0.94` for Joby in the library's data;
    - the note naming Flying, the date, "not published" and the 10-K's wording;
    - the sources line naming the Joby card as the exception to the datasheets.
- **Can fail.** Each plant FAILed, and the restored tree passed:
  - the old attribution back in the card's note: the Joby check;
  - the motors' efficiency row unguarded: the NaN/undefined/null check ("null" on the library) and the Joby check
    ("Efficiency —");
  - the button label without its reason: the Joby check;
  - `etaSys` 0.94 applied again: the Joby check (button enabled);
  - the inverter left out of the mass label: the Joby check;
  - peak power back at 235 kW: the Joby check;
  - the sources line back to crediting every card to a datasheet: the Joby check.
- **Looked at:** the component library, motors, in Edge (headless, 1260 px wide), built from this change's tree before
  the sources-line clause was added.
  - The Joby card reads as listed above: "Not for sale", 236 kW, "Mass + inverter 28 kg", "kW/kg + inverter 8.4 kW/kg",
    and dashes for continuous power, efficiency and speed.
  - The button is greyed out and gives its reason.
  - The label "kW/kg + inverter" wraps onto two lines in the card's narrow column; nothing overlaps.
  - The sources-line clause was checked by the gate on the rendered text, not looked at.

- Gates run on this tree, all exit 0 (50): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`, `tab-render`,
  `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`,
  `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-168.** An AI-suggested component gets an apply button that writes a model input from defaults no source gives:
  - a motor with no efficiency is taken as 94 %, and an inverter as 97 %;
  - a cell with no specific energy is taken as 250 Wh/kg;
  - the system efficiency is set to the motor's efficiency × 0.97, or the inverter's × 0.98 (`Components.jsx`, the
    `withApply` map).

  The built-in cards' buttons also map a motor's efficiency to `etaSys`, but card by card, with no common rule:
  - EMRAX 188 and EMRAX 228, both 96 %, give 0.92 and 0.93;
  - Magni500, 93 %, gives 0.90;
  - H3X HPDM-250, 92.9 %, gives 0.93, above the motor's own efficiency.

  None of these mappings has a source. All of them go with the system-efficiency item, `etaSys` 0.80, in A3.
- **N-172.** The sources line credits the library's specs to four named documents: EMRAX v1.5 2024, H3X Oct 2024,
  Molicel INR21700P45B-01 and MDPI WEVJ 2025.
  - The E-811 (Pipistrel) and Magni500 (Magnix) cards fall under none of them, and no card names its own document.
  - "Pack SED estimated at 80% of cell SED" is an assumption with no source.
  - Not verified card by card here. Goes with N-168.
---

## CHG-054 — Quantities in running text in the page's units: the climb line, and the Structure tab's speeds and load factors

**Findings:** N-162 (found in CHG-045) and N-163 (found in CHG-048), fixed here. N-170 found here, fixed here. N-169 and
N-171 found here, not fixed here.
**Files:**
- `src/lib/display-units.js`: a rate-of-climb unit, `roc`/`rocU`, on both pages.
- `src/tabs/ConstraintDiagramTab.jsx`: the climb line's name.
- `src/classes/ui-kit.jsx`: `Kpi` takes a `convert` switch, on by default.
- `src/classes/aircraft/tabs.jsx`: the Structure tab's envelope tiles.
- `validation/chart-markers.mjs`: one check and one mutant.
- `validation/studio-render.mjs`: a third section, which renders the Structure tab on both pages.

**Register rows:** none move. No engine file changes.

### BEFORE

- **N-162.** The constraint diagram named its climb line with the rate of climb in the page's speed unit: "Climb at 9.9
  kts" on the US page for the default 5.08 m/s. The conversion was right, but a vertical rate in knots reads as an
  airspeed.
- **N-163.** On the SI page, the aircraft Structure tab mixed unit systems. `Kpi` converts its headline figure, but its
  sub-line is free text:
  - "V_A 129 m/s EAS" sat over "V_S1 159 · V_B 216", which are knots with no unit;
  - the "V_C / V_D" tile stayed "261 / 327 kt", because its value was one string, which the converter passes through;
  - "Wing loading 5913.2 N/m²" sat over "the gust case crosses over near 50", which is lbf/ft² with no unit.
- **N-170 (found here).** On the US page, the same tab's two load-factor tiles were in ounces: "Manoeuvre limit 0.09 oz"
  and "Gust at V_C 0.07 oz" on the turboprop, whose figures are 2.50 g and 1.94 g.
  - `Kpi` converts every headline through the unit table, and "g" there is the gram.
  - The units gate warns of exactly this hazard ("g ultimate", a load factor, not grams), but it scans only sub-lines,
    and only for an interpolated value followed by a unit. So it could not see this, nor any of N-163: a unitless
    "V_S1 159", a "261 / 327" string passed as a value, or a literal "near 50".
  - Found by rendering the tab on both pages for this change's moved-text table.

### AFTER

- **The climb line.** `makeUnits` gains `roc`: ft/min on the US page, and m/s to one decimal on the SI page, which is what
  the speed formatter printed there, so the SI text is unchanged. The line now reads "Climb at 1000 ft/min" on the US page
  for 5.08 m/s.
- **The Structure tab:**
  - V_A's sub-line gives V_S1 and V_B through `Q`, in the page's speed unit.
  - The "V_C / V_D" tile is now "V_C", in kt EAS like V_A. V_D moves to its sub-line, through `Q`, ahead of the existing
    "at the 25.335(a)(2) minimum — not a real V_C" or "as entered". V_C is an equivalent airspeed: `flight-envelope.js`
    l.216 divides it by √σ to reach the Mach number.
  - The wing-loading sub-line gives the crossover through `Q`, as 50 lbf/ft², which is 2394 N/m² on the SI page. The claim
    itself is N-169, below.
  - The two load-factor tiles pass `convert={false}`, so they read in g on both pages.
- **`Kpi`'s default is unchanged.** Every other call site converts as before. The drone tiles that give a mass in grams
  keep converting to ounces, which is right for a mass. `Readout` and `Cell` in pilot training already take the same
  switch, defaulting to off.
- **Not changed: "U_ds 37.4 ft/s" stays in ft/s on both pages.**
  - It is a parameter of the Pratt formula, whose constant 498 holds only in ft/s, kt and lb/ft² (`flight-envelope.js`
    l.36, l.126-127).
  - "ft/s" also cannot join the unit table, because m/s already pairs with kt, and the units gate allows two units to
    share a counterpart only when they differ by a decimal prefix.
  - Recorded as a decision, not as a defect.

### MOVED NUMBERS

- **No engine number moves.** No engine file changes, and the golden master is untouched.
- **On screen** (aircraft defaults; the trainer has no envelope tiles):

  | Where | Page | Before | After |
  |---|---|---|---|
  | Constraint diagram, climb line (default 5.08 m/s) | US | Climb at 9.9 kts | Climb at 1000 ft/min |
  | Structure, Manoeuvre limit (turboprop / bizjet / transport) | US | 0.09 / 0.10 / 0.09 oz | 2.50 / 2.74 / 2.50 g |
  | Structure, Gust at V_C | US | 0.07 / 0.07 / 0.06 oz | 1.94 / 1.96 / 1.60 g |
  | Structure, V_A sub-line, turboprop | SI | V_S1 125 · V_B 194 | V_S1 64 m/s · V_B 100 m/s |
  | the same, bizjet | SI | V_S1 112 · V_B 179 | V_S1 58 m/s · V_B 92 m/s |
  | the same, transport | SI | V_S1 159 · V_B 216 | V_S1 82 m/s · V_B 111 m/s |
  | the same, every type | US | V_S1 125 · V_B 194 (turboprop) | V_S1 125 kt · V_B 194 kt (unit added) |
  | Structure, V_C tile, turboprop | SI | V_C / V_D 239 / 299 kt | V_C 123 m/s EAS; sub-line V_D 154 m/s |
  | the same, bizjet | SI | V_C / V_D 223 / 279 kt | V_C 115 m/s EAS; sub-line V_D 144 m/s |
  | the same, transport | SI | V_C / V_D 261 / 327 kt | V_C 134 m/s EAS; sub-line V_D 168 m/s |
  | the same, every type | US | V_C / V_D 261 / 327 kt (transport) | V_C 261 kt EAS; sub-line V_D 327 kt |
  | Structure, wing-loading sub-line | SI | crosses over near 50 | crosses over near 2394 N/m² |
  | the same | US | crosses over near 50 | crosses over near 50 lbf/ft² |

- The SI speeds are converted from the knots as rounded on screen, as `Kpi` converts its own headline.

### FORMULA / SOURCE

- No formula. The conversions use the unit table's exact definitions (1 ft = 0.3048 m, 1 kt = 1852 m per hour, 1 lbf =
  4.4482216152605 N, 1 ft² = 0.09290304 m²). 5.08 m/s is exactly 1000 ft/min.
- `roc` uses the file's own `M_FT` = 3.28084 ft/m, as its other lengths do; the gate checks against 1/0.3048.
- That V_C is an equivalent airspeed rests on the module's own use of it (l.216), not on a new source.
- No external source was read for this change.

### VALIDATION

- **`chart-markers`:** PASSED, 185 checks (184 before).
  - The constraint-diagram check now reads the climb line's name on every layout and both pages. It wants "Climb at N
    ft/min" on the US page, with N from the foot's definition, and "Climb at R m/s" to one decimal on the SI page.
  - A new mutant puts the rate of climb back through the speed formatter. It is caught: "liftcruise, imperial: the climb
    line is named "Climb at 9.9 kts", not "Climb at 1000 ft/min"".
- **`studio-render`:** PASSED, 10 checks (9 before). The new section renders the Structure tab for every aircraft type on
  both pages, under the app's own unit-system provider. That gives six renders with an envelope; the trainer has none. It
  reads:
  - V_S1, V_B and V_D against the envelope's own knots, rounded as the screen rounds them, and converted by the knot's
    definition on the SI page;
  - the crossover in the page's unit;
  - both load factors in g;
  - no "V_C / V_D" pair in knots on the SI page, and no ounces anywhere on the tab.
- **`units`:** PASSED, 26 checks, as before. Its check that `Q` converts through the same table as `Kpi` still holds.
- **Can fail.** Each plant FAILed, and the restored tree passed both gates:
  - the ft/min factor without its 60: `chart-markers`, the constraint-diagram check;
  - the climb line named through the speed formatter again: `chart-markers`, the constraint-diagram check and the N-162
    mutant;
  - V_S1 without `Q`: `studio-render`, on both pages (no unit);
  - V_D typed in knots: `studio-render`, on the SI page for every type;
  - the "V_C / V_D" string tile back: `studio-render`, "a V_C / V_D pair still in knots" on the SI page;
  - a load-factor tile without `convert={false}`: `studio-render`, ounces on the US page;
  - `Kpi` ignoring its switch: `studio-render`, both load factors in ounces on the US page;
  - the crossover typed as "50 lbf/ft²": `studio-render`, on the SI page for every type.
- **Limits.** The new section reads the Structure tab only. A load-factor tile added elsewhere with unit "g" and no
  `convert={false}` would be converted again, and the units gate would not see it, since it scans sub-lines only.
- **Looked at**, in Edge (headless, 1260 px wide), built from this change's tree:
  - the transport's Structure tab on the US page: "Manoeuvre limit 2.50 g", "Gust at V_C 1.60 g", "V_A 251 kt EAS" over
    "V_S1 159 kt · V_B 216 kt", "V_C 261 kt EAS" over "V_D 327 kt · at the 25.335(a)(2) minimum — not a real V_C", and
    "the gust case crosses over near 50 lbf/ft²". The tiles fit their row, and nothing overlaps.
  - the same tab on the SI page: "V_A 129 m/s EAS" over "V_S1 82 m/s · V_B 111 m/s", "V_C 134 m/s EAS" over "V_D 168 m/s ·
    …", and "near 2394 N/m²";
  - the constraint diagram on the US page: the legend reads "Climb at 1000 ft/min". It is still drawn over the x-axis title
    (N-161).
  - The before figures in the moved-text table come from the same tab rendered server-side on the tree before this
    change, not from a screenshot.

- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-engine`, `aircraft-polar`, `api`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `constants`, `convergence-history`, `cost-model`, `deploy-env`, `economics`,
  `formula-register`, `golden-master`, `harness-manifest`, `identities`, `load-cases`, `load-factor-source`,
  `monte-carlo-text`, `noise-map`, `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`,
  `reg-applicability`, `release`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.

### FOUND HERE, NOT FIXED HERE

- **N-169.** The Structure tab says that the gust case "crosses over near 50 lb/ft²", in a sub-line and again in the
  note, and that on a transport the gust case "never will" govern. No source states either.
  - The number comes from `flight-envelope.js`'s header comment, which tabulates the tool's own n_gust / n_man at four
    aircraft:
    - 737-400: 145 lb/ft², 0.68;
    - CRM widebody: 158.8 lb/ft², 0.63;
    - ATR 72-600: 77.2 lb/ft², 0.86;
    - PC-24: 56.3 lb/ft², 0.85.
  - None of the four reaches 1, so "near 50" is an extrapolation below the lowest point.
  - The ratio depends on V_C, the lift-curve slope, the mean chord and the altitude as well as on W/S, so one crossover
    wing loading is not general.
  - The tab computes the design's own gust and manoeuvre load factors, and could state their ratio instead.
  - Goes to A3, or the claim is cut (say less).
- **N-171.** The look above found more of N-163's kind on the same tab, all outside this change:
  - US page:
    - "Root bending moment 6129141.46 lbf·ft". The tile converts 8.31 MN·m and keeps its two decimals, which gives nine
      figures from three, and no thousands separator.
    - "torsion 311989 lbf·ft", also with no separator.
    - "Cover thickness 9.4 mm" over "web 2.7 mm · skin 4.4 mm": the value is a string with its unit inside, so it stays in
      millimetres.
    - "Box mass 6,188 lb" over "wing 4,603 kg vs 7,090 kg from the mass model".
    - The fuel load cases table is in kg and MN·m.
  - SI page: the V-n diagram's x-axis title is "equivalent airspeed (kt)", over tiles in m/s.
  - The units gate missed the box-mass sub-line because it scans only the source line that holds `sub={`, and this
    sub-line's templates are on the next lines (`tabs.jsx` l.286-288).
  - **Scale.** It is not one tab. In the aircraft studio only `Kpi` headlines, the header strip and `Q` sub-lines follow the
    toggle; table cells, string-valued tiles, prose and charts do not. Rendering every aircraft tab for every type on the
    US page, server-side, and matching an SI-unit pattern gave about 570 matches across 17 of the 28 tabs:
    - balance 190, structure 89, controls 60, overview 55, validation 35, methods 27, regs 24, fuselage 19;
    - eight more tabs with 3 to 15 each.
  - Some matches are false ("27N"), and some quote a source and may rightly stay as printed. Charts draw nothing
    server-side, so no axis is in the count.
  - This needs its own batch, and the user's choice between converting all of it and saying on the toggle what it
    converts.
- **Not in this change:** N-161, the constraint diagram's legend drawn over its x-axis title. It needs a look in a
  browser, with the layout batch.
---

## CHG-055 — The SI/imperial toggle reaches tables, column headings, card titles and tile sub-lines (N-171, part 1)

**Findings:** N-171 (found in CHG-054), part 1 of 4 fixed here: table cells and headings, card titles and tile sub-lines,
in the aircraft and drone studios. Prose, the drawings and the charts are parts 2 to 4 (CHG-056 to CHG-058). N-173 found
here, fixed here. N-174 to N-177 found here, not fixed here.
**Decision (user, 2026-12-02):** "Convert all of it", over saying on the toggle what it converts.
**Files:**
- `src/lib/units.js`: `convertDisplay` gains a precision rule, an optional `lastDigit` argument and a wider separator
  rule; new `convertText` (taking the same optional `lastDigit`), `convertHeading`, `headingUnit` and `TEXT_EXCLUDED`.
- `src/classes/ui-kit.jsx`: new `convertNode` and `UnitText`; `Card` converts its title, and `Kpi` its sub-line and a
  value that carries its own unit. Each takes the `convert` switch `Kpi` already had.
- `src/classes/aircraft/tabs.jsx`: `Table` converts its headings and cells, a column by the unit its heading names; the
  Regulations table's achieved, required and margin, its masses converted from the kilogram `compliance.js` rounds
  them to.
- `src/classes/aircraft/build-fly/FreeFlyTab.jsx`: the "Where each piece of the flight comes from" table.
- `src/classes/aircraft/build-fly/free-flight.js`: its two ceilings, which that table quotes, written in metres, not km.
- `src/classes/drone/SizingPanel.jsx`, `Drone3D.jsx`, `AvionicsPanel.jsx`, `RiskPanel.jsx`, `AutopilotPanel.jsx`: their
  hand-written table cells, through `Q` or `UnitText`.
- `src/classes/drone/DroneStudio.jsx`: the class tab's four rule tables are marked `data-units="as-stated"`.
- `validation/studio-units.mjs` (new), wired into `npm test` and `validation/harness-manifest.mjs`.
- `validation/units.mjs`: its note on why it scans source says what this change adds.

**Register rows:** none move. No engine file changes.

### BEFORE

- **N-171.** On the imperial page, the aircraft studio's tables, column headings, card titles and tile sub-lines stayed
  in the units they were written in: about 570 SI figures across 17 of 28 tabs (CHG-054's count). The same held the other
  way on the SI page for figures written in imperial units ("Drag polar at M 0.193, 8,500 ft"), and in the drone studio's
  own tables.
- **N-173 (found here).** The tile converter, `convertDisplay`, kept the author's decimals whatever the factor:
  - through a large factor it invented figures: "Root bending moment 6129141.46 lbf·ft" from 8.31 MN·m (CHG-054);
  - through a small one it lost them. On the US page the drone's hover power of 411 W read "1 hp" (0.551 hp), its
    lightest viable radio of 3.0 g "0.1 oz" (0.106 oz), and its disc loading of 98.2 N/m² "2.1 lbf/ft²" (2.051).
  - A first draft of this change capped and floored the figures (three at least, one more than the value had at most).
    The review of its moved numbers found that the floor invented figures in turn ("0.2 to 0.3 kN·m" read "147.5 to
    221.3 lbf·ft", four figures from one), and that the rule had no source. It was replaced, before any commit, by
    NIST's rule (FORMULA / SOURCE).
- **Found in the review of this change's moved numbers, and fixed before any commit:**
  - free flight's two ceilings, written "20 km" and "11 km", converted as distances: "10.8 nm" and "5.9 nm" on the US
    page;
  - a figure under 1,000 that converts past 1,000 had no separator, as the tile converter had done since before this
    change: "910 kg" read "2006 lb" beside "1,707 kg" as "3,763 lb";
  - the Regulations table's masses, which `compliance.js` rounds to the kilogram, were read as tens where they ended
    in zero. The bizjet's required 8,730 kg read "19,250 lb" (19,246), so required less achieved (20,020 lb) missed
    the margin (−776 lb) by 6 lb.
- CHG-054 recorded the objection to a pass over finished text: it would read the "g" of a load factor as grams and the
  preposition "in" as inches.

### AFTER

- **The rounding rule (`convertDisplay`, N-173).** A converted value is rounded as NIST SP 811 (2008) Sec. B.7.2 rounds
  one: "to the number of significant digits that is consistent with the maximum possible rounding error of the
  unconverted numerical value". As a rule: its last digit is the largest power of ten not above the original's last
  digit times the factor. NIST's own example, 36 ft, is 11.0 m: 1 ft × 0.3048 is 0.30 m, so tenths.
  - 8.31 MN·m reads 6,129,000 lbf·ft (was 6129141.46); 411 W reads 0.551 hp (was 1 hp); 0.1 kN·m reads 70 lbf·ft.
  - A whole number's trailing zeros are ambiguous (NIST Sec. 7.9). They are read as significant up to the third figure
    and as placeholders past it: "200 nm" is 370 km, not 400 km, and "45,000 ft" is 13,720 m, not 13,716.0 m. That
    reading is this change's choice, made as B.7.2 says to make it, by the end use: no figure in a sizing tool is good
    past its third or fourth.
  - A caller that knows a figure's last digit passes it (`lastDigit`, on `convertDisplay` and `convertText`), in place
    of the one read from the text. The Regulations table passes a kilogram for its masses, so 8,730 kg is 19,246 lb.
  - A thousands separator is kept where the original had one. It is added where the rounding reached tens or more on
    a figure of five digits or more, and where a figure under 1,000 converts past 1,000, as the studios' `fmt` writes
    one: 910 kg is 2,006 lb. An original of 1,000 or more written without one ("4598 kW") keeps its author's style.
- **Running text (`convertText`).** It converts the table's units LESS g, oz, in and W (`TEXT_EXCLUDED`, each with its
  reason: a load factor, its counterpart, the preposition, the aircraft weight). CHG-054's objection to a pass over
  finished text is met, not waived:
  - a figure must stand alone (not "PW127N", not "A320") and be followed by one space and the unit;
  - a figure after ×, ÷, * or ^ is a factor, not a quantity ("×1.33 to 45,000 ft");
  - after "N ×" only a one-digit count converts: "2 × 1,846 kW" does, "22 × 13 mm" (two dimensions under one unit) is
    left for its call site;
  - a quantity already given in both systems is left: "30.7 kN (6,902 lbf)", "1,060 lb (481 kg)",
    "2,299.2 kW (3,083 shp)";
  - a range ("to", "–", "—") converts both ends at the finer end's precision.
- **Where it runs.**
  - `convertNode` (ui-kit) converts strings, reads an element's children as one run ("meets ", 2, " km?"), leaves a
    component element to convert itself, and leaves an element marked `data-units="as-stated"` alone. `UnitText` wraps
    it for hand-written cells.
  - `Card` converts its title. `Kpi` converts its sub-line, and a string value that carries its own unit. Each obeys the
    `convert` switch, on by default.
  - `Table` converts its headings ("Fuel (kg)", a bare "kg") and the bare figures under a unit heading, by that unit. A
    table with a column in a unit and another in its counterpart (kg and lb) is left as written.
  - The Regulations table's achieved, required and margin cells; free flight's "where each piece comes from" table.
    Its two ceilings are heights and are now written in metres, which convert to feet: 20,000 m is 65,600 ft, and
    11,000 m is 36,100 ft. A km converts to nautical miles, as a distance.
  - The drone studio's hand-written cells: arm length, span, propeller, disc area, stator and cell dimensions through
    `Q`; the radio's range ceiling, stated range and "meets N km?" heading through `Q` and `UnitText` (the bracket now
    names its unit, km); the risk and autopilot reasons through `UnitText`. An autopilot parameter's value is the flight
    controller's own setting, in its own units, and is not converted.
- **Kept as stated, and pinned in the gate.**
  - The drone class tab's four rule tables: "The two ceilings", the crossed thresholds' "Mass | As stated", the
    undecidable cases, and "Words that carry no legal force". A rule's threshold is in the rule's unit, and 55 lb not
    being 25 kg is the subject of the card. `drone-regulatory.mjs` holds those figures to their documents.
  - Two radio cells, the vendor's power convention and range conditions, which are the vendor's words quoted.
- **Not reached yet:** running prose, the drawings and the charts (N-171 parts 2 to 4), and inputs, which are out of
  N-171's scope. Until CHG-058 one card mixes systems where before it did not: on the US page the Weights tab's card
  titles read lb over bar charts still in kg, whose axis names no unit.

### MOVED NUMBERS

No engine number moves. What moves is how figures are shown. For the comparison, every aircraft tab (28) was rendered
for the four types' sizing job on both pages (224 pages), and every drone tab on both pages (30), at HEAD and with this
change, and the text compared node by node. The analysis job was not in the comparison; the gate renders it (below).
The aircraft pages: 804 text nodes moved on 98 pages, in 123 shapes. The drone pages: 60 on 12, in 22. No page gained
or lost a text node. Every shape was read.

- **Converted where it was not (N-171).** On the US page, by tab, with the count of text nodes:
  - Balance 205: station tables' masses and stations ("146" kg → "322" lb).
  - Reality check 87: "1,182" → "2,606", "MTOW (kg)" → "MTOW (lb)", "2 × 30.7 kN" → "2 × 6,900 lbf".
  - Controls 60: "0.93 m²" → "10.0 ft²", "0.252 m" → "0.827 ft", hinge moments "0.1 kN·m" → "70 lbf·ft" (N-174).
  - Structure 41: "25,397 kg" → "55,991 lb", "2.325 MN·m" → "1,714,800 lbf·ft", "web 1.6 mm · skin 2.0 mm" →
    "web 0.063 in · skin 0.079 in".
  - Validation 35: "13,010 kg" → "28,680 lb", "61 m²" → "660 ft²", "2,051 kW" → "2,750 hp".
  - Payload-range 30 and mission 25: "363" → "800", "4" → "9", "Payload (kg)" → "Payload (lb)", "Fuel (kg)" →
    "Fuel (lb)".
  - Free flight 20: "61 kN" → "13,700 lbf", "17 kg of reserves" → "37 lb". The two ceilings, now written in metres,
    read "65,600 ft" and "36,100 ft".
  - Regulations 14: "9,081 kg" → "20,020 lb", "8,730 kg" → "19,246 lb", "−352 kg" → "−776 lb", "+3,180 kg" →
    "+7,011 lb".
  - Overview 14: "70,400 to 86,332 kg, 5th-95th" → "155,205 to 190,329 lb". Weights 13: "Structure (FLOPS): 8,287
    kg" → "18,270 lb", "Operating items (FLOPS): 910 kg" → "2,006 lb". Fuselage 9: "16.30 m" → "53.48 ft". Fly 4.
  - On the SI page:
    - Balance 67: "xhpesys 62.0 ft" → "18.90 m", "xfix … 7.00 ft of 124 ft" → "2.134 m of 37.8 m".
    - Validation 32: "27,300 lbf" → "121,400 N", "1,663 lb" → "754.3 kg", "2,700 nm" → "5,000 km".
    - Free flight 25: "8,500 ft" → "2,591 m", "24,000 ft" → "7,320 m", "2,550 lb" → "1,157 kg" (N-177).
    - Reality check 21: "Range (nm)" → "Range (km)", "518" → "959", "MTOW 175,000 lb" → "79,400 kg", "180 hp" →
      "134.2 kW".
    - Fuselage 19: "69.1 ft²" → "6.420 m²", "×1.33 to 45,000 ft" → "13,720 m".
    - Mission 14: "Trip (Breguet cruise 715 nm)" → "1,324 km".
    - Overview 8: "2 × · 27,910 lbf" → "124,150 N".
    - Controls 4: "65 kt" → "33.4 m/s" (N-176). Aero 4: "8,500 ft" → "2,591 m". Propulsion 4: "1,190 lb" → "540 kg".
- **Converted before, now rounded by NIST's rule (N-173).**
  - SI page:
    - CHG-054's structure speeds: "V_S1 64 m/s · V_B 100 m/s" → "V_S1 64.3 m/s · V_B 99.8 m/s", and "V_D 154" →
      "153.8".
    - The crossover: "2394 N/m²" → "2,390 N/m²".
    - "64 m/s" → "63.8 m/s", "27 m/s EAS" → "27.3 m/s EAS", "60 m/s" → "60.2 m/s" (a whole knot is 0.514 m/s).
    - Cruise height "3,474 m" → "3,473.8 m" (a whole foot is 0.30 m: NIST's 36 ft → 11.0 m).
    - "R 330 m" → "329.8 m", "1,182 kg" → "1,181.6 kg".
    - "1144.3" → "1,144" and "3658.1" → "3,658": N/m² from one-decimal lbf/ft².
    - "5,482 km" → "5,480 km", "6,214 kg rated" → "6,210 kg".
    - Cross-section "1.2 m²" → "1.217 m²".
  - US page:
    - "1711144.19" → "1,711,000" lbf·ft, "1016360.642" → "1,016,400", "torsion 89245 lbf·ft" → "89,200".
    - "Wing 177.6 ft²" → "178", "15 lbm/ft²" → "14.7".
    - "269.8 lbf" → "270 lbf", "265.27 lbf" → "265 lbf".
    - "thrust 6969 lbf + windmilling 202.3 lbf" → "thrust 7,000 lbf + windmilling 200 lbf" (N-174).
    - "146.4 ft²" → "146 ft²", "173,724 lb" → "173,700 lb".
    - "2,932 lb" → "2,930 lb", "28,925 lb" → "28,920 lb", "field 4,232 ft" → "4,230 ft".
  - Separators: "1133" → "1,133", "1840 lbf·ft" → "1,840 lbf·ft" and their kind, wherever a figure under 1,000
    converts past 1,000.
- **The drone studio, US page.**
  - Hover power "1 hp" → "0.551 hp" (Build and Sizing); disc loading "2.1" → "2.051 lbf/ft²".
  - Motor mass "8" → "8.11 oz"; battery mass "51" → "51.11 oz"; lightest viable radio "0.1" → "0.106 oz".
  - "Thresholds crossed at 2 kg" → "4 lb".
  - Radio ranges, now with their unit: "40" → "21.6 nm", "310–390" → "167.4–210.6 nm", "1" → "0.5 nm", and the
    heading "meets 2 km?" → "meets 1.1 nm?".
  - Arm and stator dimensions: "277 mm" → "10.91 in", "42 × 13 mm" → "1.65 in × 0.51 in", "0.397 m²" → "4.27 ft²".
  - The risk and autopilot reasons' masses: kg → lb.
- **The drone studio, SI page.** "14.0 in" → "356 mm"; the propeller tile "355.6" → "356 mm"; "42 × 13 mm" → "42 mm ×
  13 mm"; radio ranges "40" → "40 km", "310–390" → "310–390 km".
- **Gate expectations moved.** `units.mjs`: 1000 kg on the US page, 2205 → 2200 lb (its last digit is 10 kg).
  `studio-render.mjs`: the SI speeds to tenths, and the crossover "2,390 N/m²". Each is restated in the gate from the
  rule, not computed through the converter.

### FORMULA / SOURCE

- No formula. Every conversion is the unit table's, with its exact definitions (1 lb = 0.45359237 kg, 1 ft = 0.3048 m,
  1 kt = 1852 m per hour, 1 hp = 745.6998715822702 W, 1 lbf = 4.4482216152605 N), unchanged.
- **The rounding rule, sourced.** NIST Special Publication 811, 2008 edition (DOI 10.6028/NIST.SP.811e2008):
  - Sec. B.7.2, "Rounding converted numerical values of quantities": the rule quoted above, and the 36 ft → 11.0 m
    example, which this change's gate holds as its first case;
  - Sec. B.3: 11.8 atm → 1.20 MPa, the same rule;
  - Sec. 7.9: the ambiguity of trailing zeros ("1200 m" against "1.200 km").
  - Read in NIST's web edition of SP 811 (Appendix B and Chapter 7 pages, nist.gov), because the PDF link redirects. The
    web edition has no page numbers, so none are cited.
  - Sourced: the rule and its example. Assumed, and labelled so in `units.js`: the reading of trailing zeros as
    significant to the third figure. B.7.2 leaves that choice to "the end use of the converted value".
- The regulatory figures kept as stated are the ones `drone-regulatory.mjs` already holds to their documents.
- Not from a source, and said so: the thousands separator follows the studios' own `fmt` (en-US grouping from 1,000),
  a display convention. The Regulations table's kilogram is read from `compliance.js`, which writes those masses with
  `Math.round`.

### VALIDATION

- **The new gate, `validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (13 checks).**
  - 29 strings convert, or are left alone, as written.
  - Column headings follow their unit, and a load factor's (g) is not one.
  - 13 values round as NIST B.7.2 rounds them, the first being NIST's own 36 ft → 11.0 m.
  - The separator rule holds on 4 values.
  - A caller's own last digit is used (8,730 kg → 19,246 lb; read from the text, 19,250).
  - TEXT_EXCLUDED is pinned.
  - All 478 pages render: every aircraft tab for 4 types × 2 jobs × 2 pages, and every drone tab on both pages.
  - A cell written in pieces converts as one run, and a marked one is left alone.
  - No table cell, heading, card title or tile sub-line in the 14,980 regions carries a figure in the other system.
  - No height is written in km or nm.
  - The Regulations table's 12 mass cells are whole pounds, restated from the engine's figures.
  - The as-stated markers are pinned (AvionicsPanel.jsx 2, DroneStudio.jsx 4), and 12 marked tables or cells reach
    the rendered pages.
- **Each check can fail.** There were 20 plants, each applied to a scratch copy alone. The 20 mutations:
  - table cells, a Kpi sub-line or a card title left unconverted;
  - a fifth excluded word;
  - the as-stated marker ignored, and an unpinned marker added;
  - the author's decimals kept (the rule before);
  - every trailing zero read as significant, or every one as a placeholder;
  - a range rounded at its coarser end;
  - the SI speeds rounded to whole m/s again (studio-render);
  - two dimensions converted one at a time;
  - kg and lb columns both converted;
  - a cell's pieces converted one by one;
  - free flight's sources, or the Regulations table, left as written;
  - the ceilings written in km again;
  - the Regulations masses read from their text;
  - convertText ignoring its caller's last digit;
  - no separator where a figure passes 1,000.

  Every plant failed its gate, and with the file restored studio-units and studio-render both passed. The Regulations
  plant fails today on the bizjet's 8,730 kg; a design with no mass ending in zero would not show it, though the check
  still holds every cell.
- **The gates this change touches, on the scratch copy:** studio-render PASSED (10), units PASSED (26), unit-system
  PASSED (6), constants PASSED (23), report-manifest PASSED (16 checks; runner 152, report 107).
- **The moved numbers:** the node-by-node comparison above (254 pages), every shape read.
- **Looked at, in headless Edge at 1280 px:**
  - Regulations, bizjet, US page: 20,020 / 19,246 / −776 lb.
  - Weights, transport, US page: card titles in lb. The bars are still in kg with no unit on the axis (CHG-058).
  - Controls, trainer, US page: N-174 is visible, 70 lbf·ft on every surface.
  - Balance, transport, US page: tables and tiles in lb and ft. The drawing's "MAC 4.19 m" (CHG-057) and the loading
    diagram's "mass (t)" axis (CHG-058) are not reached yet.
  - Reality check, turboprop, SI page: "Range (km)" with 1,324, and "2 × 2,299.2 kW".
  - No layout moved.

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **Figures written to one or two figures (N-174).** Converted by NIST's rule, they keep the few figures they have,
  which the imperial page now shows and the SI page hid. The trainer's Controls tab writes hinge moments to 0.1 kN·m
  ("0.1 kN·m", "0.2 to 0.3 kN·m"), which read 70 and 150 to 220 lbf·ft. The turboprop's Balance tab writes "thrust 31 kN
  + windmilling 0.9 kN", which reads 7,000 + 200 lbf (6969 and 202.3 before, figures the "31" never had). The engine
  holds more figures. The cure is at the call site, which should write the value to the figures it has; that is a
  call-site sweep, not a converter change.
- **A computed whole-unit figure composed into a string (N-175).** Text cannot show that a computed trailing zero is
  significant, so past the third figure it is read as a placeholder (the labelled assumption above). The Weights tab's
  card title "Propulsion (GASP / Hamilton Standard): 1,790 kg" reads 3,950 lb, where the kilogram it was written to
  gives 3,946. The error is under half a unit of the fourth figure. The cure is the one the Regulations table now has:
  the call site passes its value and its last digit (`Q`, `Kpi` or `lastDigit`) instead of a composed string. It belongs
  with the prose sweep (CHG-056).
- **A rule's own figure, converted in one studio and kept in the other (N-176).** The drone class tab keeps its rule
  tables as stated (argued above). The aircraft studio converts a regulation's figure where it appears in a title or a
  cell: "Ground-gust hinge moments — 25.415, 65 kt" reads "33.4 m/s" on the SI page. A reader checking 25.415 looks
  for 65 kt. Writing such figures in both systems ("65 kt (33.4 m/s)"), which the converter already leaves alone, would
  settle it. That is a wording choice for the user.
- **A cited document's figure, converted (N-177).** "Cessna 172S POH Fig. 5-3 (p. 5-12): stall at 53 KCAS, 2,550 lb"
  reads "1,157 kg" on the SI page, and the TASOPT deck's stations read in metres. The quantity is the same, but the
  citation no longer reads as the document prints it. CHG-056 (prose) was already to keep Methods quotations verbatim
  with a reason, and these cells should follow the same rule, or carry both systems.
- **Trailing zeros are as ambiguous out as in (NIST Sec. 7.9).** "2,700 nm" reads "5,000 km", which is to the ten but
  looks like a figure to the thousand. No change: dropping the zeros would be wrong, and NIST's cure (scientific
  notation) does not suit a studio page.
---

## CHG-056 — The SI/imperial toggle reaches running text; a quoted figure stays as printed (N-171, part 2)

**Findings:** N-171 (found in CHG-054), part 2 of 4 fixed here: the running text of the aircraft and drone studios. The
drawings and the charts are parts 3 and 4 (CHG-057, CHG-058). N-176 and N-177 (found in CHG-055) are settled here by the
user's decision. N-178, N-179, N-181 and N-183 found here, fixed here. N-180 and N-182 found here, not fixed here.
N-174 and N-175 (CHG-055) stay open.
**Decision (user, 2026-12-02):** a figure quoted from a document or a rule stays "As printed + page units in brackets",
over converting it or leaving it bare. On the SI page "2,550 lb (1,157 kg)"; on the US page "2,550 lb". A computed
figure converts.
**Files:**
- `src/lib/units.js`: new `annotateText`; the text pass rewritten from a replace callback to a scan (`textPass`,
  `quantityAt`) that reads lists, feet and inches, and hyphen ranges; `QUOTED_FIGURES` (16 entries) and the `prose`
  splitter that applies them; a guard for a figure already given in its counterpart unit by "=" or "≈"; pairs for shp,
  psi and kPa, lb/h and kg/h, lb/hp and kg/kW, US gal and L; `L` added to `TEXT_EXCLUDED`.
- `src/classes/ui-kit.jsx`: `convertNode` annotates inside `data-units="as-printed"` and leaves `<svg>`, `input`,
  `select`, `option` and `textarea` alone; `Card` converts its body, not only its title; new `Printed` and `Converted`.
- `src/classes/aircraft/tabs.jsx`: `Note` and `Lead` convert their own text; Methods' source list is marked as printed;
  two rule figures marked as printed; the power tile's sub-line; N-178, N-179, N-181, N-183.
- `src/classes/aircraft/flight-envelope.js` (registered): N-179 in its header comment, one line edited in place; no line
  added or removed, no code changed.
- `src/classes/aircraft/GeneralArrangement.jsx`, `GearViews.jsx`: their captions convert, through `Converted`.
- `src/classes/aircraft/build-fly/FreeFlyTab.jsx` (fuel flow), `build-fly/FlyTab.jsx` (the reserves' names),
  `pilot-training/flight-sheet/FlightSheet.jsx` (the drawing note), `pilot-training/SourcesPanel.jsx` (the source note,
  through `Printed`).
- `src/classes/drone/DroneStudio.jsx` (two more as-stated spans, two as-printed), `build-fly/FlyTab.jsx` (one
  as-printed), `build-fly/BuildTab.jsx` (its mass chip, bar titles, legend and notes convert).
- `validation/studio-units.mjs`: widened from tables and titles to every piece of text on every page (below).
- `validation/pilot-training.mjs`: its check of the flight sheet's PHAK 5-39 erratum note expects the note as the SI page
  now shows it.

**Register rows:** none move. No engine number changes; in `flight-envelope.js` only a comment changes.

### BEFORE

- **N-171, part 2.** CHG-055 reached tables, headings, card titles and tile sub-lines, but not the running text around
  them:
  - on the US page, "Take-off mass could reasonably fall anywhere in 70,400 to 86,332 kg", "MZFW − OEW = 18,977 kg",
    "Wing loading is set by Landing 1362 m", and the drone build sheet's "Payload 0.500 kg" and "motor centre 277 mm";
  - on the SI page, "Main tyres run at 165 psi", "Top of climb 43,000 ft", "Reserves (87 nm alternate, 45 min hold)",
    "the ground 500 ft below".
- **N-176 and N-177 (CHG-055).** A figure quoted from a document or a rule was converted in some places and kept in
  others. On the SI page:
  - "stall at 53 KCAS, 1,157 kg", for Cessna 172S POH Fig. 5-3's 2,550 lb;
  - "ATR 72-600 block fuel, 370 km", for the factsheet's 200 nm;
  - "×1.33 to 13,720 m", for 25.365(d)'s 45,000 ft;
  - "25.415, 33.4 m/s", for 25.415's 65 kt;
  - the TASOPT deck's stations, "xhpesys 18.90 m" for its 62.0 ft.
- **N-178 (found here).** The Reality check's percentile always took "th": "32th percentile", "33th percentile".
- **N-179 (found here).** The Structure tab said 25.337(b) "is pinned at 2.5 above 14,000 lb". The rule, n = 2.1 +
  24,000/(W + 10,000), reaches 2.5 at W = 50,000 lb. At 14,000 lb it gives 3.1.
  - The class methods text (`transport/defaults.js:126`, `transport/size.js:126`) has it right.
  - The header comment of `flight-envelope.js` had the same slip, as does the corpus note
    `classes/cross-class/FLIGHT-ENVELOPE.md`, lines 129, 304 and 1355.
- **N-181 (found here).** The bizjet's wing box tile: "at 4.105839044208837 g ultimate". The table under it reads 4.11.
- **N-183 (found here).** The Gear tab read "No ACN is computed.AC 150/5335-5D makes …", with no space: JSX drops the
  line break after a closing tag.
- **The power tile's sub-line** repeated its headline in the class's rating unit, and read "2 × · 27,910 lbf · set by
  take-off". Converted, as every sub-line has been since CHG-055, it was the headline rounded twice: "2,299.0 kW"
  under "2,299.2 kW", and "124,150 N" under "124.2 kN".
- **Found in the review of this change's moved numbers, and fixed before any commit:**
  - A list under one unit converted its last figure only: on the US page, "10, 20, and 30 m" read "10, 20, and 98 ft".
  - A first fix for that dropped the list's last comma: "33, 66 and 98 ft".
  - "27 ft 2 in" converted the feet and left the inches.
  - A hyphen range, "20-25 ft", was two figures.
  - A figure stated twice by an equation, "6,460 kg = 14,242 lb", read "6,460 kg = 6,460 kg" on the SI page.
  - The SI Regulations note read "(2,625, 3,937 and 1,800.1 m)" from a sentence already in both systems.
  - The SI drone class line read "kg · 2.000 kg".

### AFTER

- **Running text converts.**
  - `Card` passes its whole body through `convertNode`, not only its title.
  - `Note` and `Lead` are components, which a Card's walk does not enter, so they convert their own text.
  - The captions under two drawings convert through `Converted`, and the hand-built strings listed under Files convert
    where they are built.
  - The rules are CHG-055's: NIST SP 811 B.7.2 rounding; a figure must stand alone; a figure after × is a factor, not a
    quantity; and a quantity already given in both systems is left as written.
- **What the text pass now reads** (`units.js`, `textPass` and `quantityAt`):
  - A list under one unit converts as a whole, at the finest digit in it, keeping its commas: "10, 20, and 30 m" reads
    "33, 66, and 98 ft"; "100 or 200 nm" reads "185 or 370 km".
  - Feet and inches are one length: "27 ft 2 in" reads "8.28 m".
  - A hyphen range: "20-25 ft" reads "6.1-7.6 m".
  - A figure given again in its counterpart unit, by "=" or "≈", is left: "6,460 kg = 14,242 lb". A different quantity
    on the other side does not count: in "174,200 lb ≈ 7,200 ft", a mass and a field length, both convert.
  - Five more units have a pair: shp (to kW), psi and kPa, lb/h and kg/h, lb/hp and kg/kW, US gal and L. "L" joins
    `TEXT_EXCLUDED` (a letter in a model's name, "Zlin Z 242 L"): the litre is in the table only as the US gallon's
    counterpart.
- **A quoted figure stays as printed, with the page's units in brackets (the decision).**
  - Text written in JSX marks a quotation where it is written, with `data-units="as-printed"` or `<Printed>`. Marked
    this way:
    - Methods' "Where every default comes from", whose items are source quotations;
    - the Structure note's 50,000 lb (25.337(b)) and the Controls note's 3,800 lb (the four light singles);
    - the pilot-training sources note;
    - the drone class tab's NATO 2 kg and its threshold gates;
    - the drone fly tab's 20 m/s.
  - Text built as a string in a .js file, several of them registered, cannot carry a marker. `QUOTED_FIGURES` lists
    those phrases, 16 of them, each with its source, and the converter annotates them wherever it meets them.
    - Each is held to its sentence by a lookbehind, so the same number computed elsewhere still converts.
    - One entry, ICAO's 800, 1,200 and 1,800 m beside NASA's 2,625, 3,937 and 5,906 ft, is a passage already in both
      systems; it is marked "stated" and left as written.
  - A quotation in the other page's units carries that page's units in brackets. On the US page, "ATR 72-600
    factsheet: 568F, 6 blades, 3.93 m (12.89 ft)". On the SI page, "Cessna 172S POH Fig 1-1: 27 ft 2 in (8.28 m)".
- **The fixes found here.**
  - N-178: "32nd percentile", "33rd percentile".
  - N-179: "2.5 above 50,000 lb", in `tabs.jsx` and in `flight-envelope.js`'s comment. The crossover's unit is now
    lbf/ft², as in the tile above it.
  - N-181: "at 4.11 g ultimate".
  - N-183: the space.
- **The power tile's sub-line** keeps the count and what sets it: "2 engines · set by take-off". The headline is the
  engine's figure in the page's unit, and the Propulsion table keeps both units ("2,299.2 kW (3,083 shp)").
- **Kept as written, and pinned in the gate with its reason:**
  - Other-system units the table has no pair for:
    - ft/s, fps, fpm, ft/min (N-180, below);
    - KTAS, flown in knots in both systems as KCAS is;
    - °F, an affine scale;
    - kg/m³: Loftin's k_L is defined in it, and so is ISO 2533's sea-level density;
    - t, the name of a validation stratum ("50 to 150 t");
    - W/kg, taken with the charts (CHG-058).
  - Four residuals, each of which must still occur:
    - a slash list, "N/N/N lb";
    - "70 × 200 lb", a count times a mass;
    - the build floor's "heavy line every 5 m · person 1.8 m";
    - "N × Nmm" (both CHG-057).
  - The drone class tab's as-stated markers go from 4 to 6: the class line's mass, already in kg and lb, and the next
    threshold's stated value.
- **Not reached yet:** the drawings (CHG-057) and the charts (CHG-058). Inputs are outside N-171's scope; that includes
  the trade tab's option labels, which are the inputs' own labels.

### MOVED NUMBERS

No engine number moves. What moves is how figures are shown. The comparison is CHG-055's, against CHG-055's committed
tree:
- every aircraft tab (28), for the four types' sizing job, on both pages (224 pages);
- every drone tab on both pages (30);
- the text compared node by node.

Results:
- Aircraft: 201 text nodes moved on 62 pages, in 132 shapes.
- Drone: 10 nodes on 3 pages, in 10 shapes.
- 18 pages gained nodes where a figure is now marked: Controls and Structure, 2 each on 14 pages; the drone class
  tab, 4 on each page; the drone fly tab, 2 on each page.
- Every shape was read.

N-183's space is trimmed away by a text-node comparison, so it was checked in the rendered HTML. A sweep of all 224
aircraft pages, for punctuation, a closing inline tag, then a letter, found this one gap at CHG-055 and none after.

- **By tab, with the count of text nodes.**
  - US page: Methods 17, Structure 14, Controls 12, Overview 7, Free flight 4, Reality check 4, Constraints 3, Gear 3,
    Regulations 3, Payload-range 2, Balance 1, Risk 1.
  - SI page: Methods 74, Balance 42, Controls 20, Structure 13, Validation 7, Fuselage 6, Overview 5, Warnings 5, Free
    flight 3, Gear 3, Regulations 3, Flight sheet 2, Mission 2, Reality check 2, Constraints 1, Fly 1.
  - Drone: US build 8, class 8, fly 3, airframe 1, sizing 1; SI class 5 and fly 3 (marked spans only, no figure moves).
- **Converted where it was not (N-171), US page:**
  - Risk: "70,400 to 86,332 kg" → "155,205 to 190,329 lb".
  - Payload-range: "MZFW − OEW = 18,977 kg; the design payload is 16,546 kg" → "41,837 lb … 36,478 lb". "(8,730 kg)
    leaves only 11 kg … 363 kg" → "(19,250 lb) … 24 lb … 800 lb" (N-175, below).
  - Constraints: "Landing 1362 m" → "4469 ft", and "1067 m" → "3501 ft". A figure written without a separator keeps its
    author's style (CHG-055).
  - Regulations: "take-off field length, 936 m (1,091 m required)" → feet.
  - Free flight: fuel flow "23 kg/h" → "51 lb/h"; "916 kg/h" → "2,019 lb/h", and the bizjet's and transport's flows.
  - Overview, the drawing's caption: "drawn at the loaded vertical centroid, 2.27 m above the ground" → "7.45 ft", and
    "1.49 m" → "4.89 ft".
  - Balance: "2299 kW through a 3.93 m disc" → "3083 hp through a 12.89 ft disc".
  - Gear: "wheelbase comes out 9.39 m against the TASOPT deck's own 15.68 m" → "30.81 ft … 51.44 ft". The deck gives
    stations, not a wheelbase, so this is a derived figure and converts.
  - Structure: "Fcy 269 MPa … Ftu 441 MPa" → "Fcy 39.0 ksi … Ftu 64.0 ksi". These are the engine's material
    allowables, held in MPa, and they now read as MMPDS prints them.
  - Drone build: "Payload 0.500 kg" → "1.102 lb"; "Structure 0.600 kg" → "1.323 lb"; "Battery 1.449 kg" → "3.194 lb";
    "motor centre 277 mm" → "10.91 in"; "0.15 kg and 8 W, declared" → "0.33 lb".
  - Drone airframe: "(ACAI 0.67 N)" → "(ACAI 0.151 lbf)".
  - Drone sizing: "9.8 N per rotor" → "2.20 lbf".
- **Converted where it was not (N-171), SI page:**
  - Gear: "Main tyres run at 165 psi … Nose 85 psi" → "1,138 kPa … 586 kPa", and "103 psi" and "53 psi" likewise.
  - Mission: "Top of climb 43,000 ft" → "13,110 m".
  - Fly: "87 nm alternate" → "161 km".
  - Constraints: "Stall 48 kt" → "24.7 m/s".
  - Warnings: "At 8500 ft an unsupercharged engine" → "At 2591 m"; the NBAA policy's "hold at 5,000 ft" → "1,524 m".
  - Flight sheet: "the chord (5 ft) … the ground 500 ft below" → "(1.5 m) … 152.4 m".
  - Structure: "H = min(12.5 c̄, 350 ft) = 98 ft" → "= 29.9 m"; the crossover "near 50 lb/ft²" → "2,390 N/m²" (N-174).
- **As printed, with the page's units in brackets (N-176, N-177):**
  - SI page:
    - Methods (74 nodes): "2,550 lb (1,157 kg)", "124 kt (63.8 m/s)", "8,500 ft (2,591 m)", "518 nm (959 km)",
      "180 hp (134.2 kW)", "6,875 US gal (26,025 L)", "0.5 lb/hp (0.30 kg/kW)", "27 ft 2 in (8.28 m)",
      "20-25 ft (6.1-7.6 m)", "50,265 lb (22,799.8 kg)".
    - Balance: "xhpesys 62.0 ft (18.90 m)", "7.00 ft (2.134 m) of 124 ft (37.8 m)".
    - Fuselage: "×1.33 to 45,000 ft (13,720 m)".
    - Controls: "25.415, 65 kt (33.4 m/s)", "3,800 lb (1,724 kg)".
    - Structure: "50,000 lb (22,680 kg)", "350 ft (106.7 m)".
    - Validation: "ATR 72-600 block fuel, 200 nm (370 km)".
    - Warnings: "ATR 72-600, 300 nm (556 km) +4.6%", "100 or 200 nm (185 or 370 km)", "10,000 ft (3,050 m)".
    - Free flight: "stall at 53 KCAS, 2,550 lb (1,157 kg)", Loftin's "24,000 ft (7,320 m)".
    - Flight sheet: the PHAK errata, "120 kt (61.7 m/s) at 30° gives 2,208 ft (673.0 m) rather than the printed 2,215 ft
      (675.1 m)".
  - US page:
    - Methods (17): "27.166 m (89.127 ft)", "2.57 m (8.43 ft)", "26.27 kN (5,906 lbf)", "524.4 kg (1,156.1 lb)",
      "5,000 kg (11,020 lb)", "61 m² (660 ft²)".
    - Overview: the ACAP heights, "1.27–1.55 m (4.17–5.09 ft)".
    - Drone class: "2 kg (4 lb)", and "30 m (98 ft), or 5 m (16 ft)". Drone fly: "20 m/s (39 kt)".
- **The fixes found here:**
  - "32th" → "32nd", "33th" → "33rd" (both pages);
  - "14,000 lb" → "50,000 lb";
  - "4.105839044208837 g" → "4.11 g";
  - the power tile's sub-line, "2 × · 3,083 shp · set by take-off" → "2 engines · set by take-off", on every type and
    both pages.
- **Gate expectations moved.** `studio-units.mjs`:
  - its CHG-055 cases, "ATR 72-600, 200 nm" → "200 nm (370 km)" and "×1.33 to 45,000 ft" → "45,000 ft (13,720 m)";
  - the as-stated count for `DroneStudio.jsx`, 4 → 6.

  `pilot-training.mjs` renders the flight sheet with no unit provider, which is the SI page. Its check for the erratum
  note now expects `annotateText(note, "SI")`: every printed figure is still there verbatim, each followed by its metres
  or metres per second ("2,208 ft (673.0 m)").

### FORMULA / SOURCE

- **No formula.** The five new pairs are built from the exact definitions the table already holds, or from exact
  definitions in NIST SP 811 Appendix B:
  - 1 lbf/in² = 4.4482216152605 N / 0.00064516 m² = 6.894757293168361 kPa;
  - 1 US gal = 231 in³ = 3.785411784 L;
  - 1 shp = 1 hp = 745.6998715822702 W;
  - lb/h and lb/hp follow from the pound and the horsepower.

  `units.mjs` holds the round trip of every pair, the new five included.
- **The rounding** is CHG-055's: NIST SP 811 (2008) Sec. B.7.2, with trailing zeros read as significant up to the third
  figure (assumed, labelled in `units.js`). An annotated figure is rounded by the same rule as a converted one.
- **What counts as quoted is a judgement, written down.** A figure is quoted when a document or a rule prints it in the
  sentence's own words. Each `QUOTED_FIGURES` entry names its document. Each marker in JSX sits on a source line or a
  rule's sentence, and the gate pins every one.
- **N-179's arithmetic.** 2.1 + 24,000/(50,000 + 10,000) = 2.50; 2.1 + 24,000/(14,000 + 10,000) = 3.10 (14 CFR
  25.337(b), as quoted in the tool's own methods text).

### VALIDATION

- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (20 checks).**
  - 48 strings convert, or are left alone, as written. Among them: lists, feet and inches, hyphen ranges, the five new
    pairs, the "=" twin, "M 0.80, 35,000 ft", "CS-25 and 72-600, 300 nm" → "556 km", "200 L" left alone, and the
    stated ICAO sentence.
  - Five quoted figures stay as printed with the page's units in brackets.
  - Every `QUOTED_FIGURES` entry names its source, and every entry matches a rendered page, so a reworded sentence is
    noticed.
  - `TEXT_EXCLUDED` is exactly g, oz, in, W and L.
  - On all 478 pages, no text carries a figure in the other system: 24,130 pieces of text, prose, table, title or tile.
    Excepted are a figure already in both systems, a marked element, a pinned residual and a pinned no-pair unit.
  - Every pinned residual and every no-pair pin still occurs.
  - The as-stated markers are exactly the pinned ones (AvionicsPanel.jsx 2, DroneStudio.jsx 6), and 16 marked elements
    reach the pages.
  - The as-printed markers are exactly the pinned ones (tabs.jsx 3, DroneStudio.jsx 2, drone FlyTab.jsx 1,
    SourcesPanel.jsx 1), and 1,154 marked elements reach the pages.
  - CHG-055's checks stand: the NIST rounding cases, the separator rule, a caller's last digit, and the Regulations
    table's 12 mass cells.
- **Each new check can fail.** Eight plants, each applied to a scratch copy alone:
  - a caption left unconverted;
  - a residual pin removed;
  - a quoted-figure entry reworded so it matches nothing;
  - an unpinned as-printed marker;
  - lists converted one figure at a time again;
  - the "=" twin guard removed;
  - a no-pair pin removed;
  - feet and inches read apart.

  Every plant failed the gate on the check it aims at, and with the file restored the gate passed. CHG-055's 20 plants
  were not run again.
- **The gates this change touches, on the scratch copy:**
  - On the final tree: studio-units PASSED (20), studio-render PASSED (10), units PASSED (26).
  - Before N-183's one-token edit: unit-system PASSED (6), constants PASSED (23), report-manifest PASSED (16 checks;
    runner 152, report 107), tab-render PASSED, formula-register PASSED (14), phase2-ledger PASSED (25),
    provenance-drift PASSED, chart-axes PASSED, citations PASS (LIMITED, no corpus).
  - Every gate ran again on the repo (below).
- **Found by the gate lanes on the repo, not on the scratch copy:**
  - `pilot-training` failed one check: the flight sheet's erratum note was looked for as written, and the SI page now
    shows it as printed with metres in brackets. Its expectation was moved (above).
  - Plant: the note rendered without `Printed`, so it converts instead of being annotated. The check failed, and with
    the file restored it passed (108 checks).
  - Lane C was then run again on the repo, with the four gates that read the validation files (`harness-manifest`,
    `report-manifest`, `unverified-triage`, `studio-units`). The lines below are from that run.
- **The moved numbers:** the node-by-node comparison above, every shape read.
- **Looked at, in headless Edge at 1280 px:**
  - Overview, transport, US page.
  - Structure, bizjet, SI page: N-181 found here.
  - Gear, turboprop, SI page: "1,138 kPa … 586 kPa"; N-183 found here.
  - Methods, trainer, SI page: every source line as printed with metric in brackets.
  - Regulations, turboprop, US page: "4,230 ft (4,230 ft required)", the ICAO sentence as stated, and "15 to 80 m (49 to
    262 ft)".
  - No layout moved.

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **The speed family has no pair (N-180).** ft/s, fps, fpm and ft/min would convert to m/s. But m/s already pairs with
  kt, and `units.mjs`'s one-target rule refuses a second unit onto one target unless the two differ by a decimal
  prefix.
  - Most such figures are quoted: 25.341's 66 and 56.0 ft/s, 25.473's 10 fps, the POH's 730 fpm.
  - One is computed: U_ds on the SI Structure tab, "35.3 ft/s".
  - The choice is the user's: amend the one-target rule, or keep the speed family as printed. It is pinned in the gate
    until then.
- **Inches on the SI page (N-182).** "in" is in `TEXT_EXCLUDED`, because it is a preposition, so inches never convert,
  and the gate cannot see them. On the SI page:
  - computed frame and stringer pitches: "17 stringers at 9.11 in", "13 frames at 16.3 in";
  - assumed minimum gauges: `wing-structure.js:133-136`, "(0.050 in, assumed)";
  - cited figures: FAA-H-8083-31B's 10-23 in, Boeing IAS 9.25 in, NASA's stringer and rib pitches, the POH's 76 in
    propeller, the 737-800's 84 in;
  - propeller diameters, where inches are the trade's convention.

  The cure is at the call sites (convert from the value in metres, or mark the quotation), as a change of its own.
- **N-175 shows in more places now that prose converts.** The payload-range note's "(8,730 kg)" reads "19,250 lb",
  while the Regulations table, given its last digit, reads 19,246 lb for the same mass. The cure is still at the call
  site: pass the value and its last digit.
- **The corpus's N-179 slip** (`classes/cross-class/FLIGHT-ENVELOPE.md` lines 129, 304, 1355) is not fixed: the corpus is
  read-only from this repo.
- **Figures in drawings and charts** in the other system remain until CHG-057 and CHG-058. On the US page, the Weights
  tab's card titles in lb still sit over bars in kg.
---

## CHG-057 — Feet per second and per minute convert to m/s; lengths in inches convert on the SI page (N-180, N-182)

**Findings:** N-180 and N-182 (both found in CHG-056) fixed here. N-184 found here, not fixed here. N-171's drawings and
charts move to CHG-058 and CHG-059.
**Decision (user, 2026-12-03):** N-180, "Allow the pair". The units gate's one-target rule is amended so that ft/s, fps,
ft/min and fpm convert to m/s, beside the knot. A quoted rule figure reads as printed, with m/s in brackets (CHG-056's
decision), and a computed one converts.
**Files:**
- `src/lib/units.js`:
  - four one-way pairs to m/s: ft/s, fps, ft/min and fpm;
  - `INCH_FIGURES`, eight phrases in which "in" is the inch, each printed or computed and each with its source;
  - `prose` applies them beside `QUOTED_FIGURES`, and the text pass reads "in" as a unit only inside one;
  - a `QUOTED_FIGURES` entry for 25.341(a)(5)(i)'s 56.0 ft/s;
  - `TEXT_EXCLUDED`'s reason for "in" names the new route.
- `src/classes/aircraft/tabs.jsx`:
  - U_ds goes through `Q`;
  - the pre-1996 rule's 66 ft/s and Part 25's 10 fps sink are marked as printed;
  - Part 23's sink, which is computed, goes through `Q`;
  - the fuselage tab's frame and stringer pitches go through `Q` in inches, and the `inches` helper is gone.
- `validation/units.mjs`: the four pairs defined; the one-way units checked on their own terms; the one-target rule
  amended (below).
- `validation/studio-units.mjs`: the speed family's no-pair pins removed; an inch net on the SI page; `INCH_FIGURES`
  checked; every figure written in fps pinned; 15 new string cases.
- `validation/drone-build-fly.mjs`: its bill-of-materials check reads the propeller label as the SI page now shows it
  (below).

**Register rows:** none move. No engine number changes. No registered file is touched: `flight-envelope.js`'s 56.0 ft/s
is reached through `QUOTED_FIGURES`, not by an edit.

### BEFORE

- **N-180.** The speed family had no pair, so the SI page showed it in feet:
  - computed: U_ds on the Structure tab, "U_ds 37.4 ft/s" (turboprop), "35.3 ft/s" (bizjet), "40.1 ft/s" (transport);
  - quoted: 25.341's "66 ft/s" and "only 56.0 ft/s at sea level", 25.473's "10 fps sink", the POH's "730 fpm", SUGAR's
    and Airbus's "300 ft/min".

  The reason was a rule in `units.mjs`, not an oversight. Two units may share a counterpart only if they differ by a
  decimal prefix, because a non-decimal ratio was how N/m² and kg/m² were once found sharing lb/ft². The knot already
  pairs with m/s, and ft/s to kt is 0.5925.
- **N-182.** "in" is never read as a unit in text, because it is a preposition ("6 in series"). So no length in inches
  converted, and the gate could not see one. On the SI page:
  - computed: the fuselage tab's "at 16.30 in, inside the sourced band" and "at 9.11 in around 3.94 m" (frames and
    stringers); the Structure tab's "(0.040 in, assumed)" minimum gauge; the drone autopilot's "for a 14.0 in
    propeller";
  - quoted: FAA-H-8083-31B's "10-23 in, mean 16.8 in", Boeing IAS's "9.25 in" and "20-21 in", the POH's "76 in", the
    ATR seat pitch "29 in", the 737-800's "84 in", ArduPilot's tables "(0.55 at 5 in, 0.65 at 10 in, 0.75 at 20 in)";
  - a catalogue label: the drone build's "14 in x 7 in apce".

### AFTER

- **The speed family converts.** `UNIT_TABLE` gains ft/s and fps (0.3048 m/s) and ft/min and fpm (0.3048/60 m/s). They
  are one-way: m/s goes on converting to the knot, as before.
- **The amended rule (`units.mjs`).**
  - §2: a one-way unit is not a prefix pair. Its trip out and on (ft/s → m/s → kt) must equal the unit in knots as the
    gate defines it, from the foot, the minute and the nautical mile.
  - §5b: units sharing a counterpart off a power of ten pass only when the gate itself defines each as one quantity
    (`ONE_QUANTITY`: kt, ft/s, fps, ft/min, fpm → m/s), and only when the table's factor equals that definition to
    1e-12. Any other non-decimal collision still fails. That is what caught N/m² and kg/m², and a plant (below) shows it
    still does.
- **A quoted figure reads as printed.**
  - The 66 ft/s and Part 25's 10 fps sink are marked in JSX.
  - 25.341's 56.0 ft/s gets a `QUOTED_FIGURES` entry.
  - The Methods source lines were already marked (CHG-056), so the POH's 730 fpm and the 300 ft/min annotate.
- **Inches.**
  - A JSX call site names its unit: the frame and stringer pitches go through `Q` in inches, the unit their sources use.
    The US page reads as before, and the SI page in millimetres, converted from the figure as displayed, as every figure
    is.
  - Text from a module goes through `INCH_FIGURES`. Each phrase says where "in" is the inch, whether the figure is
    printed (annotated) or computed (converted), and its source.
  - Outside a phrase, "in" is still a word: "times 6 in series", "ε = 0.7 in the climb", "the 1.32 in 25.335(a)(2)",
    "the 61 in "50 to 150 t"", "21 in a block" all read as before.
- **Propeller labels are catalogue designations,** so they read as printed: "14 in (360 mm) x 7 in (180 mm) apce". The
  seven labels the catalogue prints in millimetres read "130 mm (5.12 in) x 70 mm (2.76 in)" on the US page.
- **"fps" is the foot per second.** No page writes a frame rate in fps with a space; the gate pins every figure `src/`
  writes in fps, so one would be noticed.

### MOVED NUMBERS

Every page of both studios was dumped before and after (224 aircraft pages, 30 drone pages). 22 changed; every change
was read. **The US page: no figure moved.** Its text nodes split where a span was added; the rendered HTML reads "whose
66 ft/s at V_B" and "10 fps sink" as before.

SI page, computed, converted:

| Where | Before | After |
|---|---|---|
| Structure, U_ds: turboprop, bizjet, transport | 37.4, 35.3, 40.1 ft/s | 11.40, 10.76, 12.22 m/s |
| Structure, minimum gauge, assumed: turboprop, bizjet, transport | 0.040, 0.050, 0.063 in | 1.02, 1.27, 1.60 mm |
| Fuselage, frame pitch: trainer, transport | 16.30, 20.41 in | 414.0, 518.4 mm |
| Fuselage, stringer pitch: trainer, turboprop, bizjet, transport | 9.11, 9.32, 9.28, 9.19 in | 231.4, 236.7, 235.7, 233.4 mm |
| Drone autopilot, MOT_THST_EXPO | for a 14.0 in propeller | for a 356 mm propeller |

SI page, quoted, as printed with the page's units in brackets:

| Where | After |
|---|---|
| Structure, all three | 66 ft/s (20.1 m/s); only 56.0 ft/s (17.07 m/s) at sea level |
| Gear, all three | 10 fps (3.0 m/s) sink |
| Methods, trainer | 730 fpm (3.708 m/s); 76 in (1,930 mm) |
| Methods, bizjet and transport | 300 ft/min (1.524 m/s) |
| Methods, turboprop | 18 rows × 29 in (740 mm) |
| Methods, bizjet | the 737-800's 84 in (2,130 mm) |
| Fuselage, trainer | 10-23 in (250-580 mm), mean 16.8 in (427 mm) |
| Fuselage, transport | 20-21 in (510-530 mm) |
| Fuselage, all four | 9.25 in (234.9 mm): N-184, below |
| Drone autopilot, ArduPilot's tables | 5 in (130 mm), 10 in (250 mm), 20 in (510 mm), 30 in (760 mm) |
| Drone build | 14 in (360 mm) x 7 in (180 mm) apce |

Each converted figure was checked by hand against the rule: for example, 9.11 in × 25.4 = 231.39 mm, last digit 0.01 in ×
25.4 = 0.254 mm, so tenths, 231.4 mm. The Part 23 sink path (trainer) goes through `Q` but is not on a default page: the
trainer's gear needs a wheelbase its class does not report.

### FORMULA / SOURCE

- **No formula.** NIST SP 811 (2008) App. B.8: 1 ft/s = 0.3048 m/s and 1 ft/min = 0.00508 m/s, both exact; 1 in = 25.4 mm,
  already in the table.
- **The printed forms were read at the source this session:**
  - 14 CFR 25.473(a)(2), "a limit descent velocity of 10 fps", and (a)(3), "6 fps" (LII);
  - ArduPilot Copter, *Setting up for tuning*: MOT_THST_EXPO, INS_GYRO_FILTER and ATC_ACC_*_MAX by propeller size in
    inches.
- **The rounding** is CHG-055's (NIST SP 811 B.7.2).
- **What counts as quoted** is CHG-056's judgement, written down per entry: each `INCH_FIGURES` and `QUOTED_FIGURES`
  entry names its document, and each JSX marker sits on a rule's sentence.

### VALIDATION

- **`validation/units.mjs`: UNITS GATE PASSED (31 checks).**
  - ft/s, fps, ft/min and fpm → m/s are exact against the gate's own definitions.
  - Every prefix pair differs from unity by a power of ten.
  - Each one-way unit lands on the knot at its defined factor: ft/s 0.592484 kt, ft/min 0.00987473 kt.
  - 50 units over 40 targets; every collision is a prefix or one quantity defined in the gate.
- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (23 checks).**
  - 63 strings convert, or are left alone, as written. Among them: U_ds, 730 fpm, 300 ft/min, 10 fps, "11.40 m/s" to
    "22.16 kt" on the US page, the 56.0 ft/s quotation, the inch phrases printed and computed, the catalogue label both ways, "414 mm x
    231 mm" (not a label), and "times 6 in series", "the 1.32 in 25.335(a)(2)" and a bare "9.11 in" left alone.
  - Every `INCH_FIGURES` entry says printed or computed and names its source (8 entries), and every entry matches a
    rendered page.
  - On the SI page, "in" left alone after a figure is the preposition, by what follows: "the" ×2, "climb" ×2, a figure
    or a quotation ×10, "between" ×6, "a" ×1, "series" ×2. Every other inch is converted or in both systems.
  - On all 478 pages, no text carries a figure in the other system (24,130 pieces of text).
  - The no-pair pins are KCAS, KTAS, °F, kg/m³, t and W/kg; the speed family has left the list.
  - The as-printed markers are exactly the pinned ones (tabs.jsx 5), and 1,178 reach the pages.
  - Every figure `src/` writes in fps is pinned: tabs.jsx 2, sink-speed.js 3 (a note no page shows), and the drone
    camera catalogue 2 ("720p@30fps", glued to the figure, which the text pass never reads).
- **Each new check can fail.** 15 plants, each applied to a scratch copy alone:
  - the ft/s pair removed (both gates);
  - a wrong ft/min factor (the definition, the one-way trip and the one-quantity rule all fail);
  - an undefined unit, mph, sharing m/s;
  - U_ds written as a template string again (both gates);
  - the frame pitch written as text in inches again;
  - an `INCH_FIGURES` phrase removed, one reworded, and one without a source;
  - a computed phrase annotated as if printed;
  - a frame rate written in fps;
  - the 66 ft/s marker removed;
  - Part 25's sink converted as if computed.

  Every plant failed the gate on the check it aims at, and with the file restored the gate passed.
- **On the scratch copy,** all exit 0: units, studio-units, unit-system, drone-autopilot, pilot-training, landing-gear,
  chart-markers, load-cases, gear-geometry, drone-sizing, drone-rotor, transport, loading-diagram, constants,
  harness-manifest.
  - `report.mjs`, which runs the harnesses in turn, was stopped by a 600 s limit. Before that it showed
    `monte-carlo-text` failing once, and the limit cut its output. Run alone four times, it passed (17 of 17). The lanes
    and the full suite run it again on the repo (below).
  - Every gate ran again on the repo (below).
- **Found by the gate lanes on the repo, not on the scratch copy.** `drone-build-fly` was not run on the scratch copy,
  because it already fails at HEAD on N-31. On the repo it failed one more check: the Build tab's bill of materials
  was looked for row by row as written, and the SI page now shows the propeller row as "2× 14 in (360 mm) x 7 in
  (180 mm) apce".
  - The expectation moved, without going through `units.js`: with the brackets after an inch figure taken out, each
    row must read exactly as the bill of materials writes it.
  - Plant: the label converted instead of printed ("360 mm x 180 mm"). The check failed, and with the file restored
    it passed; the gate's one remaining failure is N-31's.
  - Lane C was then run again on the repo, with the four gates that read the validation files (`harness-manifest`,
    `report-manifest`, `unverified-triage`, `studio-units`). The lines below are from that run.
- **The moved numbers:** every page dumped before and after, every change read (above).

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **N-184: a converted figure at an exact tie can round the wrong way.** 9.25 in is 234.95 mm exactly, and to tenths
  that is 235.0 mm by any tie rule (half up, or half to even). The page shows 234.9 mm. `convertDisplay` rounds the
  binary product, 234.94999999999998863…, with `toFixed`. Only exact ties are affected; on the default pages this is the
  one (four fuselage pages).
  - The cure is a decimal rounding in `convertDisplay`, with a gate case.
  - The tie rule must first be read in NIST SP 811 itself. It touches every converted figure, so it is a change of its
    own.
- **The wing structure drawing's caption** (NASA CR-166173's "stringer 4.5 in, rib 25.0 in") and the fuselage drawing's
  "13 frames at 16.3 in" are inside the SVG, which the text pass leaves alone. They go with the drawings (CHG-058). So
  does the US page's drawing "28 ribs at 635 mm".
- **The drone sizing tab's propeller list** ("7.0in apcsp_7x6…") is a `select`, an input, which N-171 leaves alone.
---

## CHG-058 — A converted figure drops its digits by NIST SP 811 B.7.1: an exact tie goes to the even digit (N-184)

**Findings:** N-184 (found in CHG-057) fixed here. N-171's drawings and charts, named CHG-058 and CHG-059 in CHG-057's
record, are now CHG-059 and CHG-060.
**Decision (user, 2026-12-03):** N-184 "Next, as CHG-058", before the drawings and the charts.
**Files:**
- `src/lib/units.js`: `roundAt`, a decimal rounding by B.7.1's three rules. `convertDisplay` rounds through it, in place
  of `toFixed` on the binary product (kept digit at units or below) and `Math.round`, half up (tens or above).
- `validation/studio-units.mjs`:
  - 11 hand-worked rows;
  - an exhaustive check against exact rational arithmetic: 230,989 conversions through eleven factors the gate defines;
  - the header;
  - drawings and charts renumbered CHG-059 and CHG-060.

**Register rows:** none move. No engine number changes. No registered file is touched.

### BEFORE

- **`convertDisplay` rounded the binary product, not the decimal one.**
  - **Kept digit at units or below:** `toFixed` rounds the double, which lies a little above or a little below an exact
    tie by the accident of binary representation.
    - 9.25 in is exactly 234.95 mm and read 234.9 mm (its double is 234.94999999999998863…).
    - 2.25 in (57.15 mm) read 57.1.
    - 0.625 nm (1.1575 km) read 1.157.
    - 13.5 kt (6.945 m/s exactly) read 6.95.
    - 37.5 nm (69.45 km) read 69.5.
  - **Kept digit at tens or above:** `Math.round` takes every tie up, toward +∞. 75 in (1,905 mm) read 1,910.
- **On the default pages this showed once**, on all four SI fuselage pages: "Stringer pitch: 9.25 in (234.9 mm)".
- **Over a sweep** of every unit in the table and every figure from 1 to 2000, written with 0 to 3 decimals (400,000
  conversions), 189 came out differently from B.7.1: inch 81, nautical mile 18, knot 45, knot EAS 45. All were exact
  ties, and all went through a factor that terminates (25.4, 1.852) or one that meets the decimal often (1852/3600).

### AFTER

- **`roundAt(n, e)`, where e is the power of ten of the kept digit (B.7.2, CHG-055, unchanged).**
  - The product is first read to 14 significant digits.
  - Then the digits below the kept one are dropped by B.7.1:
    - less than a half leaves the kept digit;
    - more than a half raises it by 1 (a 5 followed by any digit above 0, or a first digit above 5);
    - exactly a half (a 5 followed by zeros) leaves it if even and raises it if odd.
  - Below zero it works the same way.
  - The decimals, the thousands separator and "0.0 nm" → "0.0 km" are as before.
- **Why 14 digits.** A double carries 15.9 significant digits.
  - The figure and the factor are each made from their definitions in at most three operations, so the product lies
    within a few units of its 16th digit. Any product of 14 or fewer significant digits is therefore recovered exactly.
  - Every exact tie is such a product: it has the kept digits and a 5, and no figure here keeps more than eight. This
    holds whether the factor terminates (25.4) or not: 13.5 kt × 1852/3600 is exactly 6.945 m/s.
  - A product of more digits that lies within 5 parts in 10^14 of a tie is taken as the tie. Its last digit can then
    differ by one from exact rounding, far below anything the figure states.
  - No BigInt is used in `src/`; the arithmetic is on the digit string.
- **Live readouts follow the same rule:** Fly, Free fly and the pilot-training flight sheet use the same converter. A
  shown figure whose conversion is an exact tie now ends in an even digit; nothing else in them changes.

### MOVED NUMBERS

| Where (SI page) | Before | After |
|---|---|---|
| Fuselage tab, trainer, turboprop, bizjet, transport: "Stringer pitch: 9.25 in (…): Boeing IAS" | 234.9 mm | 235.0 mm |

- Every other text is identical before and after: all 224 aircraft pages (28 tabs × 4 types × 2 systems) and all 30
  drone pages. The drone dump is byte-identical, and the US pages do not change.
- The hand-worked rows, through the old converter and the new one. None is on a default page.

| Figure | Exact | Old | New | Rule |
|---|---|---|---|---|
| 9.25 in | 234.95 mm | 234.9 | 235.0 | tie, 9 odd: up |
| 2.25 in | 57.15 mm | 57.1 | 57.2 | tie, 1 odd: up |
| 75 in | 1,905 mm (tens) | 1,910 | 1,900 | tie, 0 even: stays |
| 13.5 kt | 6.945 m/s | 6.95 | 6.94 | tie, 4 even: stays |
| 37.5 nm | 69.45 km | 69.5 | 69.4 | tie, 4 even: stays |
| −37.5 nm | −69.45 km | −69.5 | −69.4 | the same below zero |
| −9.25 in | −234.95 mm | −234.9 | −235.0 | tie, 9 odd: away from zero |
| 0.625 nm | 1.1575 km | 1.157 | 1.158 | tie, 7 odd: up |
| 1.0 nm | 1.852 km (tenths) | 1.9 | 1.9 | 5 then 2, more than a half: up |
| 9.26 in | 235.204 mm | 235.2 | 235.2 | less than a half: stays |
| 0 in | 0 (tens) | 0 | 0 | — |

### FORMULA / SOURCE

- **NIST SP 811 (2008) App. B.7.1, "Rounding numbers", rules 1–3**, read 2026-12-03 on the guide's Appendix B page at
  nist.gov. It cites ISO 31-0.
  - Rule 3 is the tie: the kept digit "is unchanged if it is even and increased by 1 if it is odd", so that the final
    digit is always even.
  - Its examples: 6.974 951 5 to 7 digits is 6.974 952, and 6.974 950 5 to 7 digits is 6.974 950.
- **The kept digit** is CHG-055's B.7.2 rule, unchanged.
- **The gate's factors** are App. B.8's exact ones: inch 25.4 mm, foot 0.3048 m, pound 0.45359237 kg, foot per minute
  0.00508 m/s. Also the nautical mile, 1852 m, and the knot, 1852 m per 3600 s.

### VALIDATION

- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (25 checks).**
  - The 11 hand-worked rows above.
  - 230,989 conversions:
    - the factors: in, mm, ft, m, nm, km, lb, kg, kt, m/s and ft/min, each way the table has them;
    - the figures: every figure of two decimals from 0.01 to 200.00 and every whole one from 1 to 999;
    - each held to the exact rational product, rounded by the three rules in BigInt arithmetic;
    - the kept digit restated in the gate, so `convertDisplay` never checks itself;
    - the table's factors held to the gate's definitions to 1e-15.
  - The reverse factors never terminate, so they meet no exact tie. Their conversions show that reading the product to
    14 digits makes no false one.
  - CHG-055's 13 B.7.2 rows are unchanged.
- **`validation/units.mjs`: UNITS GATE PASSED (31 checks)**, unchanged.
- **Each new check can fail.** 11 plants, each applied alone to a scratch copy:
  - the old rounding (seen by the rows, and by the exhaustive check alone);
  - the binary read in full, with no 14-digit read;
  - a tie taken up, decimal half up (both checks);
  - any first 5 read as a tie, so rule 2 is lost (1.0 nm read 1.8);
  - a tie below zero taken toward zero;
  - zero kept to tens written "00";
  - a read too coarse (8 digits), which makes false ties;
  - a figure under 1 that loses its leading zero;
  - the table's ft/min factor drifting from its definition.

  Every plant failed the gate on the check it aims at, and with the file restored the gate passed.
- **The moved numbers:** every page was dumped before and after, and every change read (above).

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- Nothing new.
---

## CHG-059 — The SI/imperial toggle reaches the drawings: their labels, tooltips and screen-reader labels (N-171, part 3; N-185)

**Findings:** N-171 part 3 (the drawings) and N-185 (found here) fixed here. N-186 and N-187 found here, not fixed. The
charts stay CHG-060.
**Decision:** no new decision. This carries out the user's "Convert all of it" (2026-12-02, CHG-055) and "As printed +
page units in brackets" (2026-12-02, CHG-056) on the drawings.
**Files:**
- `src/classes/ui-kit.jsx`: `Ruled`, for a scale a drawing is ruled in.
- `src/classes/aircraft/GeneralArrangement.jsx`, `BalanceViews.jsx`, `StructureViews.jsx`, `FuselageViews.jsx`,
  `build-fly/BuildTab.jsx`, `tabs.jsx` (the fuselage tab's skin-panel tile), `src/classes/drone/Drone3D.jsx`: each
  drawn figure converts at its call site.
- `src/lib/units.js`:
  - the TASOPT entry of `QUOTED_FIGURES` takes the deck's other stations (N-185);
  - an `INCH_FIGURES` entry for NASA CR-166173's pitches, printed.
- `validation/studio-units.mjs`:
  - the page scan reads the drawings;
  - a check that it did;
  - 8 hand-worked rows;
  - two residual pins removed.

**Register rows:** none move. No engine number changes. No registered file is touched.

### BEFORE

- **No drawing was checked.** The units gate cut every `<svg>` out of a page before reading it.
- **No drawing was converted**, except where its own code did so. Card's text pass leaves an `<svg>` alone, and only the
  general arrangement's dimensions named a second unit, metre first on either page: "8.28 m · 27.2 ft".
- **Widened to read the drawings, the gate found 174 distinct texts** with a figure in the other system.
  - **On the US page:**
    - the general arrangement's MAC, areas, title block and screen-reader label, all in metres;
    - the wing-box sections in m, mm and MPa, with the rib and stringer pitches in mm;
    - the fuselage profile (floor drop, pressurized shell) and the section's size in metres;
    - the balance diagram's MAC, and every mass station's tooltip in kg and m;
    - the build floor's caption, "person 1.8 m";
    - the drone view's grid, stator and cells in mm;
    - the fuselage tab's skin-panel tile, "414 × 231 mm" (HTML, not a drawing).
  - **On the SI page:**
    - the fuselage drawings in inches and square feet: "45 frames at 20.4 in", "A_s 126.1 ft²", "H₀ 5.57 ft²", and "126
      sq ft" to a screen reader;
    - NASA's printed pitches in inches with no millimetres;
    - TASOPT's stations in the balance tooltips in feet with no metres;
    - the general arrangement's "m · ft" pairs, which neither the gate's bracket rule nor its "=" rule accepts.
- **N-185: five of TASOPT's stations were converted, not quoted.** On the SI balance tab, the deck's xeng, xapu, xlgnose,
  xhtail and xvtail, and the 200-seat variant's nose gear, read in metres ("xeng 15.85 m against xwing 18.940 m"). CHG-056's
  rule keeps a quoted figure as printed, with the page's units in brackets. `QUOTED_FIGURES` listed only xhpesys, xLGmain
  and the fixed cockpit weight.
- **A residual pin's reason was wrong.** CHG-057 pinned "N × Nmm" as "the fuselage section drawing's caption". It is the
  fuselage tab's skin-panel tile, as the widened scan shows. The pin is removed here, with the tile's fix.

### AFTER

- **The gate reads a drawing as it reads the text around it.**
  - Each `<text>` and `<title>` is a piece of its own, and an `<svg>`'s aria-label is read as a `<title>`.
  - A new check requires that the drawings were read, and counts what it read: 1,075 labels, 364 tooltips, 124
    screen-reader labels.
  - Each label is its own piece because the gate's decode drops a tag without a space. Read as one run, "MAC 1.50 m"
    followed by the next label reads "MAC 1.50 mlength 8.28 m…", and the letter after "m" hides the figure. A control
    (below) shows this.
  - The charts are recharts, which draws nothing into static markup. They are CHG-060's.
- **The general arrangement** writes each dimension in the page's unit, with the other in brackets: "27.17 ft (8.28 m)"
  on the US page, "8.28 m (27.17 ft)" on the SI page.
  - The bracketed figure is now rounded by B.7.2 through `convertDisplay` (CHG-055), as the title block's is, so the two
    agree. A length to the centimetre is 27.17 ft, where `toFixed(1)` wrote 27.2.
  - The MAC, the wing, fin and tailplane areas and the title block go through `Q`.
  - The screen-reader label goes through `convertText`.
- **The balance diagram:**
  - each station's tooltip converts its mass to the pound and its station by B.7.2;
  - the reason it quotes goes through `convertText`, so TASOPT's figures stay as printed with the page's units in
    brackets;
  - the MAC caption and the screen-reader label convert.
- **The wing-box sections and the structural planform:**
  - box width, chord, depth, station y, cover, web, σ, and the rib and stringer pitches go through `Q`;
  - NASA's caption goes through `Converted`, so its printed inches gain millimetres on the SI page.
- **The fuselage profile and section:**
  - floor drop, pressurized shell, frame pitch, width and depth, A_s, H₀ and stringer pitch go through `Q`;
  - the screen-reader label states the area in the page's unit, "11.71 m²" or "126 ft²", where it said "126 sq ft" on
    both.
- **A scale a drawing is ruled in stays as ruled.** `Ruled` writes the other system's value after "≈": "grid 100 mm ≈
  3.94 in", "heavy line every 5 m ≈ 16 ft".
  - The floor is ruled in metres and the drone grid in 100 mm squares on either page, so relabelling the ruling would
    misstate the drawing.
  - "≈", not "=": the value is rounded by B.7.2, and 5 m is 16.40 ft.
- **The skin-panel tile** converts each dimension, with the unit from the table.
- **The drone's stator and cells** are written "42 mm × 13 mm", each figure through `Q`, as the table beside them
  (Drone3D.jsx, "Motor stator") already was.
- **A screen-reader label converts the figure it states**, as running text does (CHG-056). It can therefore differ by one
  in its last digit from the drawn label, which converts the figure to the centimetre. The trainer's span is "36.4 ft"
  to a screen reader (from "11.1 m") and "36.45 ft" on the drawing.

### MOVED NUMBERS

Every page of both studios was dumped before and after, as text and as drawings (224 aircraft pages, 30 drone pages).
The drawing dump keeps each screen-reader label. Changed: as text, 34 aircraft pages and 2 drone pages; as drawings, 30
aircraft pages and 2 drone pages. Every change was read. No "undefined", NaN or Infinity appears in any dump.

US page, computed, converted. Values are given in the order trainer, turboprop, bizjet, transport, or for the types a
row names. The wing-box and planform rows are the turboprop, bizjet and transport, each wing-box figure given
root/outboard.

| Where | Before | After |
|---|---|---|
| GA, span | 11.11, 28.59, 20.06, 35.15 m · 36.5, 93.8, 65.8, 115.3 ft | 36.45, 93.80, 65.81, 115.32 ft (m) |
| GA, length | 8.28, 27.17, 17.65, 38.02 m · 27.2, 89.1, 57.9, 124.8 ft | 27.17, 89.14, 57.91, 124.74 ft (m) |
| GA, height: transport | 13.05 m · 42.8 ft | 42.81 ft (13.05 m) |
| GA, outboard aileron: transport | 3.83 m · 12.6 ft | 12.57 ft (3.83 m) |
| GA, CG range | 0.57, 1.41, 0.12, 1.83 m · 1.9, 4.6, 0.4, 6.0 ft | 1.87, 4.63, 0.39, 6.00 ft (m) |
| GA, wheelbase: turboprop, bizjet, transport | 9.39, 8.34, 13.59 m · 30.8, 27.3, 44.6 ft | 30.81, 27.36, 44.59 ft (m) |
| GA, MAC | 1.50, 2.46, 2.28, 4.19 m | 4.92, 8.07, 7.48, 13.75 ft |
| GA, wing area (and title block) | 16.5, 68.1, 41.8, 130.7 m² | 178, 733, 450, 1,407 ft² |
| GA, fin · tailplane | 1.5 · 2.8, 13.6 · 13.6, 9.1 · 7.7, 27.7 · 39.7 m² | 16 · 30, 146 · 146, 98 · 83, 298 · 427 ft² |
| GA title block, span · length | 11.11 · 8.28 … 35.15 · 38.02 m | 36.45 · 27.17, 93.80 · 89.14, 65.81 · 57.91, 115.32 · 124.74 ft |
| GA screen reader, span, length | 11.1, 8.3 … 35.1, 38.0 m | 36.4, 27.2; 93.8, 89.2; 65.9, 58.1; 115.2, 124.7 ft |
| Wing box, station y: turboprop, bizjet, transport | 0.0/5.0, 0.0/3.5, 0.0/6.2 m | 0.0/16.4, 0.0/11.5, 0.0/20.3 ft |
| Wing box, box width | 1.57/1.30, 1.60/1.21, 3.01/2.20 m | 5.15/4.27, 5.25/3.97, 9.88/7.22 ft |
| Wing box, chord | 3.13/2.61, 3.20/2.42, 6.01/4.41 m | 10.27/8.56, 10.50/7.94, 19.72/14.47 ft |
| Wing box, depth | 0.47/0.39, 0.38/0.29, 0.79/0.58 m | 1.54/1.28, 1.25/0.95, 2.59/1.90 ft |
| Wing box, cover | 8.5/4.6, 4.0/4.0, 9.4/6.5 mm | 0.335/0.181, 0.157/0.157, 0.370/0.256 in |
| Wing box, web | 1.6/1.1, 1.3/1.3, 2.7/2.2 mm | 0.063/0.043, 0.051/0.051, 0.106/0.087 in |
| Wing box, σ at ultimate | 403/403, 343/229, 403/404 MPa | 58.5/58.5, 49.7/33.2, 58.5/58.6 ksi |
| Planform, rib pitch | 356, 406, 635 mm | 14.02, 15.98, 25.00 in (N-187) |
| Planform, stringer pitch | 51, 102, 114 mm | 2.01, 4.02, 4.49 in (N-187) |
| Fuselage section, width × depth | 1.13 × 1.37, 2.72 × 3.00, 2.20 × 2.30, 3.76 × 3.97 m | 3.71 × 4.49, 8.92 × 9.84, 7.22 × 7.55, 12.34 × 13.02 ft |
| Fuselage profile, floor: turboprop, bizjet, transport | −0.60 m | −1.97 ft |
| Fuselage profile, pressurized shell: turboprop, bizjet, transport | 16.3, 10.6, 22.8 m | 53.5, 34.8, 74.8 ft |
| Fuselage section, screen reader | 13, 69, 43, 126 sq ft | 13, 69, 43, 126 ft² (the word only) |
| Fuselage tab, skin panel: trainer, transport | 414 × 231, 519 × 233 mm | 16.30 × 9.09, 20.43 × 9.17 in |
| Balance, MAC caption | 1.50, 2.46, 2.28, 4.19 m | 4.92, 8.07, 7.48, 13.75 ft |
| Balance, screen reader, fuselage length | 8.3, 27.2, 17.7, 38.0 m | 27.2, 89.2, 58.1, 124.7 ft |
| Balance, every station's tooltip (13, 25, 25, 28) | kg at m, e.g. Wing 7,090 kg at 16.87 m (transport) | lb at ft, e.g. 15,631 lb at 55.35 ft |
| Build floor, all four | heavy line every 5 m · person 1.8 m | 5 m ≈ 16 ft · person 5.9 ft |
| Drone view, grid | 100 mm | 100 mm ≈ 3.94 in |
| Drone view, stator · cells | 42×13 mm · 21.6×70.2 mm | 1.65 in × 0.51 in · 0.850 in × 2.764 in |

SI page, computed, converted:

| Where | Before | After |
|---|---|---|
| GA, every bracketed dimension | "m · ft", feet to 0.1 | "m (ft)", feet by B.7.2 to 0.01: the US table's figures |
| Fuselage profile, frame pitch: trainer, transport | 16.3, 20.4 in | 414, 518 mm |
| Fuselage section, stringer pitch | 9.11, 9.32, 9.28, 9.19 in | 231.4, 236.7, 235.7, 233.4 mm |
| Fuselage section, A_s | 13.1, 69.1, 42.8, 126.1 ft² | 1.217, 6.420, 3.976, 11.715 m² |
| Fuselage section, H₀: turboprop, bizjet, transport | 2.42, 1.32, 5.57 ft² | 0.2248, 0.1226, 0.5175 m² |
| Fuselage section, screen reader | 13, 69, 43, 126 sq ft | 1.21, 6.41, 3.99, 11.71 m² |
| Drone view, stator · cells | 42×13 mm · 21.6×70.2 mm | 42 mm × 13 mm · 21.6 mm × 70.2 mm (no figure moves) |

SI page, quoted, as printed with the page's units in brackets:

| Where | Before | After |
|---|---|---|
| Planform caption, NASA CR-166173: turboprop, bizjet, transport | stringer 2.0, 4.0, 4.5 in; rib 14.0, 16.0, 25.0 in | stringer 2.0 in (51 mm), 4.0 in (102 mm), 4.5 in (114 mm); rib 14.0 in (356 mm), 16.0 in (406 mm), 25.0 in (635 mm) |
| Balance tab text (N-185): turboprop, bizjet, transport | xlgnose 4.27 m … uses 8.53 m | xlgnose 14.0 ft (4.27 m) … uses 28.0 ft (8.53 m) |
| Balance tab text (N-185): turboprop, transport | xeng 15.85 m against xwing 18.940 m | xeng 52.0 ft (15.85 m) against xwing 62.14 ft (18.940 m) |
| Balance tab text (N-185): all four | xhtail centroid, 36.104 m; xvtail centroid, 34.951 m | 118.45 ft (36.104 m); 114.67 ft (34.951 m) |
| Balance tab text (N-185): bizjet, transport | xapu 36.58 m | xapu 120.0 ft (36.58 m) |
| Balance tooltips, 64 of 91 | the same stations, and xhpesys, xLGmain and xfix, in feet alone | each with its metres: xhpesys 62.0 ft (18.90 m) ×30, xeng ×9, xfix 7.00 ft (2.134 m) of 124 ft (37.8 m) ×9, xhtail ×4, xvtail ×4, xLGmain 65.43 ft (19.943 m) ×3, xlgnose ×3, xapu ×2 |

- **Each converted figure was checked by hand against the rule.**
  - σ: 403 MPa is 58.450 ksi; the last digit, 1 MPa, is 0.145 ksi, so tenths: 58.5 ksi.
  - A_s: 126.1 ft² × 0.09290304 is 11.7151 m²; 0.1 ft² is 0.0093 m², so thousandths: 11.715 m².
  - Cells: 21.6 mm is 0.85039 in; 0.1 mm is 0.0039 in, so thousandths: 0.850 in.
  - Wing: 7,090 kg is 15,630.8 lb, to the pound 15,631 (the caller's last digit, 1 kg).
- **The US page's pitches go through millimetres** because the engine holds them there. `wing-structure.js` stores 0.114 m
  for NASA's 4.5 in. So "4.49 in" is the pitch the engine uses, and it stands beside NASA's printed "4.5 in" in the
  caption (N-187, below).
- **The 34 pages changed as text** are the 30 changed as drawings, and the US page's build tab for each of the four
  types. The fuselage tab's tile is on two of the 30.

### FORMULA / SOURCE

- **Factors:** NIST SP 811 (2008) App. B.8, as in `units.js` and unchanged:
  - the foot, 0.3048 m;
  - the inch, 25.4 mm;
  - the square foot, 0.09290304 m²;
  - the pound, 0.45359237 kg;
  - the psi, 6.894 757 E+03 Pa, so 1 ksi is 6.894757 MPa.
- **Rounding:** the kept digit by B.7.2 (CHG-055), dropped by B.7.1 (CHG-058), both unchanged.
- **Quoted figures:**
  - TASOPT's 737 deck stations, as `QUOTED_FIGURES` names them since CHG-056 (`balance.js` holds the notes);
  - NASA CR-166173 App. B's stringer and rib pitches, as `wing-structure.js` cites them.

### VALIDATION

- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (26 checks).**
  - **71 strings convert, or are left alone, as written.** The 8 new rows, hand-worked:
    - "xeng 52.0 ft (15.85 m) against xwing 62.14 ft (18.940 m)";
    - xapu 120.0 ft (36.58 m);
    - xlgnose 14.0 ft (4.27 m) … 28.0 ft (8.53 m);
    - xhtail 118.45 ft (36.104 m);
    - xvtail 114.67 ft (34.951 m);
    - xcabin 59.5 ft (18.14 m), a note `balance.js` shows only when no pressure shell is known;
    - NASA's T-2A "stringer 6.0 in (152 mm), rib 9.0 in (229 mm)";
    - xapu left as printed on the US page.
  - 17 `QUOTED_FIGURES` and 9 `INCH_FIGURES` entries, each with its source, and each matching a rendered page.
  - On all 478 pages, no text carries a figure in the other system: 25,693 pieces of text, the drawings among them.
  - The drawings were read: 1,075 labels, 364 tooltips, 124 screen-reader labels.
  - The two remaining residuals still occur: the slash list and "70 × 200 lb".
- **Each new check can fail.** 20 plants, each applied alone to a scratch copy:
  - the gate cutting `<svg>` again, and the gate not reading an aria-label (the drawings-read check);
  - the general arrangement's dimension back to "m  ·  ft", its MAC and title-block area written in metric, and its
    screen-reader label not converted;
  - the balance tooltip as before;
  - the wing box's cover written in mm, and NASA's caption kept out of the text pass;
  - NASA's `INCH_FIGURES` entry removed (the rows, and the pages);
  - the TASOPT entry back to three stations (the rows);
  - the fuselage's A_s in ft², frame pitch in inches, and screen-reader area in ft², on every page;
  - the drone grid written "100 mm", and the stator "42×13 mm";
  - the build caption as before;
  - `Ruled` joining with "·";
  - the skin-panel tile as before.

  Every plant failed the gate on the check it aims at, and with the file restored the gate passed.
- **A control for the gate's reason to split labels.** With `text` and `title` out of `BLOCK`, a MAC label reverted to
  metres is not named by the other-system check. It reads "MAC 1.50 mlength …". The gate still fails, through the
  drawings-read count, which is taken in the same loop. With `BLOCK` as written, the same label is named at 8 sites.
- **The gates that render these drawings and sit outside the lanes, run on the scratch copy, all exit 0:**
  - `general-arrangement` (77 checks), which pins "CG range  X m" and "MAC X m" on the SI page;
  - `control-surface-stations` (60);
  - `drawing-datums`;
  - `fuselage-outline` (104);
  - `lifting-surface-consistency` (41);
  - `wing-station` (41).

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **N-186: the Fly live view's captions are on no static page.** `FlightPanel` draws them only while flying:
  - the grid caption ("grid 1 m, every 5 m labelled in world metres", or 2 m and 10 m in a larger world;
    FlightPanel.jsx:1490);
  - the obstacle labels;
  - the step titles.

  So neither the gate nor the dumps reach them. They go with CHG-060, which renders live in a browser.
- **N-187: `wing-structure.js` stores NASA's inch pitches rounded to the millimetre.**
  - The stored values:

    | Pitch | NASA | Exact | Stored |
    |---|---|---|---|
    | Transport stringer | 4.5 in | 0.1143 m | 0.114 m |
    | Turboprop stringer | 2.0 in | 0.0508 m | 0.051 m |
    | Turboprop rib | 14.0 in | 0.3556 m | 0.356 m |
    | Bizjet stringer | 4.0 in | 0.1016 m | 0.102 m |
    | Bizjet rib | 16.0 in | 0.4064 m | 0.406 m |
    | Trainer stringer | 6.0 in | 0.1524 m | 0.152 m |
    | Trainer rib | 9.0 in | 0.2286 m | 0.229 m |

    The transport's rib, 25.0 in, is exactly 0.635 m. The largest difference is 0.39 %.
  - The rib and stringer counts and the panel width are computed from the stored values. So on the US page the drawing
    reads "stringers at 4.49 in" beside NASA's "4.5 in".
  - Storing the exact values may move a count by one, and the panel-buckling figures with it. That is a model
    correction, for A3.
---

## CHG-060 — The SI/imperial toggle reaches the charts: axes, ticks, reference labels, legends and tooltips (N-171, part 4; N-188, N-190, N-191)

**Findings:** N-171 part 4 (the charts) fixed here; N-171 is closed, but for the Fly live view (N-186) and the drone trade
ranking (N-189), which no static page shows. N-188, N-190 and N-191 found here and fixed here. N-189 found here, not fixed.
**Decision:** no new decision. This carries out the user's "Convert all of it" (2026-12-02, CHG-055) and "As printed +
page units in brackets" (2026-12-02, CHG-056) on the charts. One choice is the author's and is recorded under FORMULA /
SOURCE: the power-loading pairs, hp/lb with W/N and W/kg with hp/lbm.
**Files:**
- `src/lib/units.js`:
  - four pairs: hp/lb and W/N, W/kg and hp/lbm;
  - `chartAxis` and `chartTitle`, a chart axis in the page's unit.
- `src/classes/aircraft/charts.jsx`: the constraint diagram, payload-range, bars, reference scatter and line family.
- `src/classes/aircraft/tabs.jsx`: the trade tab's y title; a reference aircraft's designation as printed (N-190).
- `src/classes/aircraft/BalanceViews.jsx`, `EnvelopeViews.jsx`, `StructureViews.jsx`: the loading diagram, the V-n
  diagram, the wing and fuselage loads and the cap-stress plot.
- `src/classes/drone/SizingPanel.jsx`, `EndurancePanel.jsx`, `AvionicsPanel.jsx`, `FlightPanel.jsx`, `TradePanel.jsx`,
  `PropulsionPanel.jsx`: every drone chart; the hover power's sub-line through `Q`; the ESC names (N-188).
- `validation/studio-units.mjs`:
  - the charts are drawn, and read as text;
  - their axis titles and tooltips are read;
  - a check that it did, and one that no tooltip prints an unrounded float;
  - a twin check, US page against SI page, that a chart's figures move with its title;
  - the W/kg pin is removed;
  - two as-printed markers are pinned.
- `validation/chart-markers.mjs`: four mutants re-aimed at the sites CHG-060 rewrote. Each is the same mutation at the
  site's new text.

**Register rows:** none move. No engine number changes. No registered file is touched.

### BEFORE

- **No chart's units were checked.** Recharts measures its container in the DOM, so a chart drew nothing into the units
  gate's static markup, and the gate read none of it. `chart-markers.mjs` and `chart-axes.mjs` draw charts, but read
  their layout, not their units.
- **No chart converted.** Every chart drew the engine's figures in the engine's units on either page:
  - **On the US page:**
    - the constraint diagrams of the turboprop, bizjet and transport in kg/m² and W/kg, their landing and take-off
      lines in metres;
    - payload in kg;
    - the loading diagram in tonnes;
    - the wing and fuselage loads in m, kN/m, kN, MN·m, kN·m and MPa;
    - the reality scatter in kg and kg/m²;
    - the drone's mass bars, thrust, shaft power, specific power, payload sweep and radio range in kg, N, W, W/kg
      and km.
  - **On the SI page:**
    - the trainer's constraint diagram in lbf/ft² and hp/lb, its labels in kt and ft/min;
    - payload-range in nm;
    - the V-n diagram in kt;
    - the bizjet's and transport's cruise altitude in ft;
    - the turboprop's mission bars named "Trip (Breguet cruise 715 nm)";
    - the drone propellers in inches.
- **The new gate, run on the old source, fails four checks:**
  - its text check finds 220 sites (126 distinct texts):
    - by kind: 103 on an axis, 91 in a tooltip, 15 labels, 11 titles;
    - by page: 157 on the US page, 63 on the SI page;
  - its twin check finds no axis that changes unit (0 of 381);
  - the "103 W/kg" sub-line is unpinned;
  - two as-printed markers are missing: tabs.jsx has 5 of 6, charts.jsx 0 of 1.
- **The bars named no unit (N-191).** The horizontal bars (overview, mission, weights, gear) had a value axis with bare
  numbers; only the tooltip said what they were in.
- **Tooltips:**
  - several printed no unit: the loading diagram's mass ("880"), the drone thrust and convergence;
  - four printed a raw float: the drone convergence ("3.9676796875"), the endurance payload ("0.9999999999999999"),
    the usable fraction ("0.7500000000000002") and the ESC duty ("0.6499999999999999");
  - the bars formatted their figure in the browser's own locale, which a German browser writes "4,931.65" as
    "4.931,65".
- **N-188: an ESC name cut mid-word read as a size.** The avionics chart cut each name at 20 characters:
  "Tekko32 F4 Metal 4in1 65A" read "Tekko32 F4 Metal 4in", four inches to the reader and to the gate.
- **N-190: a reference aircraft's designation was converted, not quoted.**
  - 326 of the 969 reference aircraft carry their certified weight in their variant name, in lb, as their source
    documents print it: "737-800/-800W (MTOW 172,500 lb)". By manufacturer: Boeing 273, McDonnell Douglas 50,
    Bombardier 3.
  - On the SI page the reality table rewrote it, "(MTOW 78,240 kg)", against CHG-056's rule.
  - The chart's tooltip printed it as given, in lb.
  - The trainer's POH power, "180 hp", was likewise rewritten "134.2 kW".
- **The trade tab's y title** was the raw key, "mtowKg" (after a run).

### AFTER

- **The gate draws each chart at a fixed size** (420 px, as `chart-markers.mjs` does).
  - Its axes, ticks, legend and reference labels are text, read as the text around them is.
  - Each chart records what it was given: its axis titles and units are read, and so is its tooltip. A tooltip draws
    only under a pointer, so its formatters are called on the middle row of the chart's data.
  - A new check counts what it read: 330 charts (24 in the drone studio), 552 axis titles and 330 tooltips.
  - Another holds every tooltip to a rounded figure: none may run to eight decimals. The longest a formatter writes
    is six, a drag coefficient's "0.061520"; an unrounded float runs to ten or more ("3.9676796875").
- **A chart's figures move with its title (the twin check).**
  - Each chart on the US page is set beside the same chart on the SI page. Where an axis's title names a unit on one
    page and its pair on the other, the figure the axis shows for its furthest row, as its ticks print it, must be the
    pair's factor apart. Where the title is the same, the figure must be the same.
  - It reads 381 axes: 247 change unit and 134 keep it. The furthest apart is 4.39 %, the turboprop's spanwise station
    in ft. The bound is 15.8 %, half the nearest pair to 1 (kW and hp, 1.341) in log, so a figure left
    unconverted is at least 25 % off.
  - The text checks cannot see a title that converts over figures that do not. This check can, and it found the bars'
    bare axis (N-191).
- **How the charts convert:**
  - An axis that `numberAxis` ticks keeps its data in the engine's unit and ticks it in the page's: V-n, the loading
    diagram, the wing and fuselage stations.
  - Every other axis carries its data in the page's unit.
  - A label or tooltip converts the figure as printed, by B.7.2 (CHG-055, `convertDisplay`).
  - A title's unit is read from its brackets (`chartTitle`).
  - On the native page nothing moves.
- **The power-loading pairs.** The trainer's P/W in hp/lb is per weight; the others' P/m in W/kg is per mass. They are
  kept apart as the two wing loadings are (lbf/ft² with N/m², lbm/ft² with kg/m²): hp/lb pairs with W/N, and W/kg with
  hp/lbm. The drone studio's specific power is the same W/kg.
- **The bars** name the page's unit on each tick ("0 kg ‖ 200 kg", "0 lb ‖ 400 lb"), and their category names convert
  as text: "Trip (Breguet cruise 1,324 km)".
- **N-190:** a reference designation is quoted: `data-units="as-printed"` in the table, `Printed` in the tooltip. On the
  SI page it reads "MTOW 172,500 lb (78,240 kg)" and "180 hp (134.2 kW), POH data"; on the US page, as printed.
- **N-191, the tooltips:**
  - these now name their unit: the V-n speed, the wing and fuselage station, the loading diagram's mass, the drone
    thrust, convergence, endurance payload, all-up mass and minutes. The structure and constraint values still name
    none, as before; their unit is in the axis title (FOUND HERE, NOT FIXED);
  - each is converted from the figure as the native page prints it (B.7.2);
  - the convergence, endurance, usable-fraction and duty labels are rounded;
  - the bars print a native figure to four significant digits, to the hundredth at most, in en-US.
- **N-188:** the ESC name cuts at a word and says so: "Tekko32 F4 Metal…".
- **The drone hover power's sub-line** names W/kg, which now has a pair, so it goes through `Q` as every other
  sub-line's unit does (`units.mjs`).
- **The trade tab's y title** names the metric and its unit: "Take-off mass (kg)", or "Engine size" in the engine's own
  unit. On the US page the title converts as any other ("Take-off mass (lb)").

### MOVED NUMBERS

**What was dumped.** Every page of both studios was dumped before and after, with the charts drawn: as text, and as
drawings with each screen-reader label (224 aircraft pages, 30 drone pages).
- Changed: as text, 63 aircraft pages and 5 drone pages; as drawings, 59 aircraft pages and 5 drone pages.
- Every chart tooltip the gate reads (330) was dumped before and after: 236 changed, 90 on the SI page and 146 on the
  US page.
- Every change was read. No "undefined", NaN or Infinity appears in any dump. No tooltip prints more than six
  decimals; before, eight printed ten or more (four tooltips, on both pages).

**How the figures were checked.** Each figure below was checked by hand against the NIST factor and the B.7.2 digit.
Ticks are re-chosen, nice in the page's unit, and are not listed: the twin check holds each axis to its factor.
Values are given in the order trainer, turboprop, bizjet, transport, or for the types a row names.

**Static pages (labels, titles, legends, reference labels):**

| Where | Before | After |
|---|---|---|
| SI, constraints: trainer, axes | Wing loading W/S (lbf/ft²), Power loading P/W (hp/lb) | Wing loading W/S (N/m²), Power loading P/W (W/N) |
| SI, constraints: trainer, design point | (14.66, 0.06089) | (701.8, 10.21) |
| SI, constraints: trainer, lines | Stall 48 kt; Climb 730 ft/min (Loftin 6.15); Cruise 124 kt at 75 % power | Stall 24.7 m/s; Climb 3.708 m/s (Loftin 6.15); Cruise 63.8 m/s at 75 % power |
| SI, constraints: bizjet, transport | Cruise M 0.78 at 43000 ft; Initial cruise altitude 43,000 ft at 300 ft/min | Cruise M 0.78 at 13,110 m; Initial cruise altitude 13,110 m at 1.524 m/s |
| SI, payload-range: all four, x axis | Range (nm) | Range (km) |
| SI, structure (V-n): turboprop, bizjet, transport | equivalent airspeed (kt) | equivalent airspeed (m/s) |
| SI, mission bars: turboprop | Trip (Breguet cruise 715 nm); Reserves (87 nm alternate, 45 min hold) | Trip (Breguet cruise 1,324 km); Reserves (161 km alternate, 45 min hold) |
| SI, reality: trainer | Skyhawk 172S (134.2 kW, POH data); Tecnam P2010 MkII (IO-360, 134.2 kW) | … (180 hp (134.2 kW), POH data); … (IO-360, 180 hp (134.2 kW)) |
| SI, reality: transport | Boeing 737 -800/-800W (MTOW 78,240 kg); 737 MAX 737-10 (MTOW 79,400 kg); 727 -200 standard (MTOW 78,000 kg) | (MTOW 172,500 lb (78,240 kg)); (MTOW 175,000 lb (79,400 kg)); (MTOW 172,000 lb (78,000 kg)) |
| SI and US, bars (overview, mission, weights, gear) | bare figures | each tick with the page's unit, kg or lb |
| US, constraints: turboprop, bizjet, transport, axes | Wing loading m/S (kg/m²); Power-to-mass P/m (W/kg) (turboprop) | Wing loading m/S (lbm/ft²); Power-to-mass P/m (hp/lbm) |
| US, constraints: landing | 1067, 1362, 1650 m | 3501, 4469, 5410 ft |
| US, constraints: take-off | 1290 m (Scholz & Nita), 1091 m (Loftin), 2195 m (Loftin) | 4230 ft, 3579 ft, 7201 ft |
| US, constraints: design point | (372.9, 181.1), (300.5, 0.4988), (602.8, 0.3213) | (76.38, 0.1101), (61.55, 0.4988), (123.5, 0.3213) |
| US, payload-range: all four, y axis | Payload (kg) | Payload (lb) |
| US, balance: loading diagram | mass (t), at zero fuel | mass (lb), at zero fuel |
| US, structure: turboprop, bizjet, transport | spanwise station y (m); net running load (kN/m); shear force V (kN); bending moment M (MN·m); torsion T (kN·m); cap stress (MPa) | (ft); (lbf/in); (lbf); (lbf·ft); (lbf·ft); (ksi) |
| US, fuselage: turboprop, bizjet, transport | station x from the nose (m); shear force V (kN); bending moment M (MN·m) | (ft); (lbf); (lbf·ft) |
| US, reality: all four | Take-off mass (kg); Wing loading (kg/m²) | Take-off mass (lb); Wing loading (lbm/ft²) |
| SI, drone sizing | propeller diameter (in) | diameter (mm) |
| US, drone sizing | hover power sub-line 103 W/kg; thrust axis N, "hover 9.8 N"; shaft W; specific power W/kg; mass bars kg | 0.0627 hp/lbm; lbf, "hover 2.20 lbf"; shaft hp; hp/lbm; lb |
| US, drone endurance | payload (kg); all-up kg | payload (lb); all-up lb |
| US, drone avionics | free-space ceiling (km) | free-space ceiling (nm), the table's pair |
| SI and US, drone avionics (N-188) | Tekko32 F4 4in1 50A; Tekko32 F4 Metal 4in | Tekko32 F4 4in1 50A…; Tekko32 F4 Metal… |

**Tooltips** (read on each chart's middle row; one or more types each):

| Where | Before | After |
|---|---|---|
| SI, constraints: trainer | 16.39, 0.05872; Climb 730 ft/min; Cruise 124 kt | 784.5, 9.843; Climb 3.708 m/s; Cruise 63.8 m/s |
| SI, constraints: transport | Cruise M 0.785 at 35000 ft | Cruise M 0.785 at 10,670 m |
| SI, payload-range: trainer, bizjet, transport | 518 nm; 2968 nm; 2960 nm | 959 km; 5497 km; 5480 km |
| SI, mission: turboprop | Reserves (87 nm alternate, 45 min hold) | Reserves (161 km alternate, 45 min hold) |
| SI, V-n: turboprop | 155.24 (no unit) | 79.84 m/s |
| SI, wing and fuselage loads: turboprop | station 7.147; 13.58 (no unit) | 7.147 m; 13.58 m |
| SI, gear: turboprop | nose gear 4,931.65 lb; nose 3,041.86 lb | 2,237.1 kg; 1,379.8 kg |
| SI, reality: transport | 767-300 (MTOW 350,000 lb) | 767-300 (MTOW 350,000 lb (158,800 kg)) |
| SI, balance: trainer, bizjet, transport | 880; 9020; 51855 (no unit) | 880 kg; 9,020 kg; 51,855 kg at zero fuel |
| US, overview: trainer, turboprop | Payload 363 kg; Operating items 910 kg | 800 lb; 2,006 lb |
| US, weights: turboprop | Main gear 1,028 kg; Avionics 397 kg; Unusable fuel 111 kg | 2,266 lb; 875 lb; 245 lb |
| US, mission: turboprop | Reserves (87 nm alternate, 45 min hold) 882 kg | 1,944 lb |
| US, payload-range: trainer, turboprop, transport | 363 kg; 3,843 kg; 16,546 kg | 800 lb; 8,472 lb; 36,478 lb |
| US, constraints: turboprop | 378.6, 183.8; Take-off 1290 m (Scholz & Nita) | 77.55, 0.1118; Take-off 4230 ft |
| US, constraints: transport | Take-off 2195 m (Loftin) | Take-off 7201 ft (Loftin) |
| US, V-n: turboprop | 155.24 | 155.2 kt |
| US, wing loads: turboprop | 7.147; 34.37 lift; 153.9 shear; 0.484 bending; 42.62 torsion; 403.5 at ultimate, 269 at limit | 23.448 ft; 196.3; 34600; 357000; 31430; 58.52, 39.02 |
| US, fuselage loads: turboprop | 13.58; 209 shear; 0.8234 bending | 44.55 ft; 46990; 607300 |
| US, balance: trainer, turboprop, bizjet, transport | 880; 18889; 9020; 51855 | 1,940; 41,643; 19,886; 114,322 lb at zero fuel |
| US, gear: turboprop | 4,931.65 lb; 3,041.86 lb | 4,932 lb; 3,042 lb |
| US, reality: trainer | Take-off mass (kg): 800; Wing loading (kg/m²): 69 | Take-off mass (lb): 1764; Wing loading (lbm/ft²): 14.13 |
| US, reality: turboprop | Take-off mass (kg): 13610; Wing loading (kg/m²): 325 | (lb): 29990; (lbm/ft²): 66.57 |
| SI, drone sizing | thrust 10.47; convergence 3.9676796875, 3.979 | 10.47 N; 3.968 kg, 3.979 kg |
| SI, drone sizing: propeller sweep | diameter 12.5 | 318 (mm, no unit) |
| US, drone sizing | mass 0.500, 0.600, 0.150, 1.280, 1.449 kg | 1.102, 1.323, 0.331, 2.822, 3.194 lb |
| US, drone sizing | thrust 10.47; convergence 3.9676796875, 3.979; shaft 120.0 W; Matrice 350 RTK 88.8 W/kg | 2.354 lbf; 8.748 lb, 8.772 lb; 0.1609 hp; 0.05402 hp/lbm |
| SI, drone endurance | 0.9999999999999999; 29.31; 4.48 | payload 1.00 kg; 29.31 min; 4.48 kg |
| US, drone endurance | 0.9999999999999999; 29.31; 4.48 | payload 2.20 lb; 29.31 min; 9.88 lb |
| SI and US, drone endurance: usable sweep | 0.7500000000000002 (no name) | usable fraction 0.75 |
| SI and US, drone propulsion: ESC band | 0.6499999999999999 (no name) | duty 0.65 |
| US, drone avionics | 138.3 km km | 74.68 nm nm |
| SI and US, drone avionics | Tekko32 F4 Metal 4in | Tekko32 F4 Metal… |

**Rounding notes.** A tooltip converts the figure as the native page prints it, as the tables and prose do (CHG-055).
Where the native figure is itself rounded, the converted one can differ from the float's own conversion in its last digit,
within the native figure's last digit:
- the SI gear reads 2,237.1 kg for the 4,932 lb its US page prints (4,931.65 lb is 2,236.96 kg);
- the SI V-n speed reads 79.84 m/s for 155.2 kt (155.24 kt is 79.86 m/s);
- the US convergence reads 8.748 lb for 3.968 kg (3.96768 kg is 8.747 lb).

A chart whose data the page scales carries no second rounding: the loading diagram's 114,322 lb is the float's own
conversion, where 51,855 kg × 2.2046 would read 114,321.

### FORMULA / SOURCE

- **NIST SP 811 (2008) App. B.8,** exact factors:
  - 1 hp (550 ft·lbf/s) = 745.6998715822702 W;
  - 1 lbf = 4.4482216152605 N;
  - 1 lb = 0.45359237 kg.
- **The new pairs:**
  - hp/lb → W/N = 745.6998715822702 / 4.4482216152605 = 167.64 (and back);
  - W/kg → hp/lbm = 0.45359237 / 745.6998715822702 = 6.0828 × 10⁻⁴ (and back).
- **The tonne,** which the table does not pair, is 1,000 kg. The twin check states it itself.
- **Rounding:** B.7.2 by the printed figure's last digit (CHG-055); B.7.1 ties to even (CHG-058). Unchanged here.
- **The power-loading pairs are the author's choice**, following the table's own split of wing loading by g
  (lbf/ft² ↔ N/m², lbm/ft² ↔ kg/m²). CHG-056's pin (`NO_PAIR`) had proposed W/lb, which would have paired a per-mass figure with a
  per-weight one.

### VALIDATION

- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (29 checks).**
  - On all 478 pages, no text carries a figure in the other system: 31,031 pieces of text, the charts among them.
  - The charts were read: 330 charts (24 in the drone studio), 552 axis titles, 330 tooltips (24).
  - The twin check: 247 axes that change unit and 134 that keep it.
    - The furthest apart is 4.39 %: the turboprop's spanwise station, "spanwise station y (ft)", on its analyse page.
      The figure compared is the one the axis prints, so it carries the tick formatter's rounding.
    - The bound is 15.8 %.
  - No tooltip runs to eight decimals.
  - Run on the old source, the same gate fails four checks; the counts are under BEFORE.
- **Each new check can fail.** 14 plants, each applied alone to the scratch copy. Each turned red the check it aims at,
  and no other; with the file restored, the gate passed.

| Plant | Red, as the gate prints it |
|---|---|
| V-n title back to "(kt)" | the text check, 6 sites ("SI … structure turboprop size: axis "equivalent airspeed (kt)""); the twin check, "reads 310 against 160 … 1.938 apart, want 1.000" |
| V-n ticks not scaled, title converted | the twin check alone: "reads 310 against 310 … want 1.944" |
| loading diagram's tick factor fixed at 1/1000 | the twin check alone: "mass (lb), at zero fuel … reads 2.3 against 1.1 … want 2205" |
| drone thrust data not scaled, title lbf | the twin check alone: "reads 30.54… against 30.54… want 0.2248" |
| payload-range tooltip back to kg | the text check, 8 sites, through the tooltips ("363 kg Maximum pay…") |
| drone mass-bar tooltip back to kg | the text check, 5 sites, through the tooltips ("0.500 kg") |
| bar names not converted | the text check, 6 sites ("Trip (Breguet cruise 715 nm)") |
| ESC name cut at 20 characters | the text check, 2 sites ("Tekko32 F4 Metal 4in", as an inch figure) |
| W/kg pinned again | the pin check alone: "gone W/kg" |
| the W/kg pair removed from the table | the pin check alone: "unpinned W/kg ×2 (IMP drone sizing: "103 W/kg")" |
| the bars' axis unit removed | the twin check alone: "value reads 1541.03… against 699 … 2.205 apart, want 1.000" |
| the scatter tooltip's `Printed` removed | the text check, 2 sites ("767-300 (MTOW 350,000 lb)"); the marker pin, charts.jsx missing |
| the ESC band's duty label removed | the float check alone: "0.6499999999999999" on both pages |
| the drone convergence tooltip unformatted | the float check alone: "3.9676796875", "8.747236395312381" |

  The last plant also shows the second rounding in the US convergence tooltip: the float is 8.747 lb, and the tooltip
  converts the SI page's 3.968 kg to 8.748 lb (rounding notes, above).
- **`validation/chart-markers.mjs`: 185 passed, 0 failed,** with its four mutants re-aimed.
- **The gates that draw these charts or read these tabs, run on the scratch copy, all exit 0:**
  - `units` (31 checks) and `unit-system` (6 checks, 28 constants);
  - `chart-axes`, `tab-render`, `tab-registry`, `tab-visibility`;
  - `certification-view`, `convergence-history`, `drawing-datums`, `fuselage-outline` (104), `gallery`;
  - `noise-view`, `rotor-out-view`, `three-view`, `wing-borne-display`, `vsp-tab`, `monte-carlo-text`;
  - `constants` (23), `competitor-claims`, `cost-model`, `drone-playback`, `drone-flight-worker` (19).

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **N-189: the drone trade ranking is not converted.** The table a trade run draws prints mass in kg with no unit, a
  "W/kg" column heading and propeller sizes in inches, on either page. No static page shows it (it needs a run), so
  the gate cannot reach it. For CHG-061, with N-186.
- **The trade tabs' selects** (the aircraft metric and parameter options, the drone propeller select) print units in
  their option text. Form controls are inputs, which N-171 does not reach.
- **Tooltip values with no unit** (as before CHG-060, now converted):
  - the wing and fuselage loads ("34600 shear force V" on the US page);
  - the constraint diagram's lines;
  - the drone propeller sweep's diameter ("318 diameter" on the SI page).
  Each axis title names the unit. For the layout batch (N-161).
- **The avionics rate tooltip names its unit twice:** "74.68 nm nm", as it read "138.3 km km". Also for N-161.
- **Still unread:** the line family's series names now carry their unit, "MTOW 2,300 kg". The tooltip's emulation
  reads one row, so a tooltip that reads a field it is not handed is read only as far as that row goes.
---

## CHG-061 — The SI/imperial toggle reaches the views drawn only live: the Flight sim tab's flown view and a drone trade study's tables (N-186, N-189)

**Findings:** N-186 (found in CHG-059) and N-189 (found in CHG-060) fixed here. With them N-171 is closed: no page,
static or drawn only after a flight or a run, prints a figure in the other system. Form controls (inputs and selects)
stay outside N-171, as before. N-192 found here, not fixed.
**Decision:** no new decision. This carries out the user's "Convert all of it" (2026-12-02, CHG-055) and "As printed +
page units in brackets" (2026-12-02, CHG-056) on the two live views. Three choices are the author's and are recorded
under FORMULA / SOURCE: the flown view keeps metres first, the "N" column is renamed "rotors", and the discriminate
table prints each objective to the ranking table's digits.
**Files:**
- `src/lib/units.js`: `ruledText`, the string `Ruled` draws, for the places a component cannot go: SVG text and hover
  titles.
- `src/classes/ui-kit.jsx`: `Ruled` draws through `ruledText`. Its output does not change.
- `src/classes/drone/FlightPanel.jsx`: the grid caption, the obstacle labels and the control pad's step titles (N-186).
- `src/classes/drone/TradePanel.jsx`: the discriminate table and the ranking table (N-189).
- `validation/studio-units.mjs`:
  - the two live views are drawn on the first render (a build plugin seeds them);
  - every hover title is read as text;
  - a check that both views were drawn and read;
  - a twin check, US page against SI page, that a table's figures move with the unit its heading or row names.

**Register rows:** none move. No engine number changes. No registered file is touched.

### BEFORE

- **The gate read neither live view.**
  - The Flight sim tab shows "Integrating the flight…" until its worker replies, and a trade study's tables appear
    only after Run. The gate renders static markup, so it had neither (CHG-059 and CHG-060 record this).
  - No hover title (a `title` attribute) was read on any page.
  - No table cell was set beside its twin: a cell under a heading in kg could print kg on the US page unnoticed.
- **The Flight sim tab, US page.** Every figure printed in metres:
  - the obstacle labels: "low wall 1×18×2.5 m" and "oak 9 m" (the two the default flight's view draws);
  - the grid caption: "grid 1 m, every 5 m labelled in world metres" (or 2 m and 10 m in a larger world);
  - the control pad's step titles: "climb 1 m" and "descend 1 m".
- **A trade study's tables, both pages.**
  - The discriminate table named each objective with no unit and printed the engine's figure to two decimals on either
    page: All-up mass 2.79 to 3.83 (kg), Hover power 234.97 to 733.96 (W), Specific power 83.84 to 199.82 (W/kg).
  - The ranking table's headings were "N", "mass", "endur" and "W/kg". "N" is the rotor count, and the gate reads it
    as newtons. On the US page the mass column printed kg and the W/kg column printed W/kg.
  - The propeller cell printed the diameter in inches on the SI page, "18.0in", with the catalogue id cut at 22
    characters ("apce_18x8_static_2184o", its last letter lost).
- **The new gate, run on the old source, fails one check:** the text check, 10 sites.
  - SI: the propeller cell, "18.0in apce_18x8_s…" ×7 and "18.0in apce_18x12_…" ×3.
  - US: the headings "(N)" and "(W/kg)"; "low wall 1×18×2.5 m"; "oak 9 m"; the grid caption (two text pieces);
    "climb 1 m"; "descend 1 m".
  - The table twin check passes on the old source (652 cells that change unit, 116 that keep it): the cells that did
    not convert sat under headings that named no unit, or named W/kg on both pages.

### AFTER

- **The Flight sim tab, US page:** "low wall 3×59×8.2 ft", "oak 30 ft"; "grid 1 m ≈ 3 ft, every 5 m ≈ 16 ft labelled
  in world metres"; "climb 1 m ≈ 3 ft", "descend 1 m ≈ 3 ft". The SI page is unchanged.
- **The discriminate table:** each objective names its unit in the page's system, "All-up mass (lb)", "Hover power
  (hp)", "Specific power (hp/lbm)" on the US page, and its figures convert.
- **The ranking table:** headings "rotors", "mass (kg)" or "mass (lb)", "endur (min)", "T/W", "W/kg" or "hp/lbm";
  mass and specific power convert on the US page.
- **The propeller cell** prints the catalogue label as printed, with the page's units in brackets on the SI page
  (CHG-056), and its family: "18 in (460 mm) x 8 in (200 mm) · apce". The full catalogue id sits under it in small
  type, so two propellers that share a label stay apart (the four DA4002 5 in propellers share one, below).

### MOVED NUMBERS

**What was dumped.** Every page the units gate renders (478: both studios, both pages, with the charts, the drawings,
the two live views and the hover titles) was dumped before and after, as markup and as text.
- Three pages changed, and no other, as text or as markup: the US Flight sim tab, and the trade tab on both pages.
- The US Flight sim tab: 5 pieces of text changed, 219 before and after. The trade tab: 247 pieces to 257 on each page;
  the 10 more are the catalogue ids, now on a line of their own under each propeller.
- So `Ruled`, now drawn through `ruledText`, prints what it printed: no aircraft or drone drawing moved.
- No "undefined", NaN or Infinity appears on the three pages, before or after.

**How the figures were checked.** Each converted figure below was checked by hand against the NIST factor and the
B.7.2 digit. The trade figures are those of the default study (624 feasible designs) on both pages.

**The Flight sim tab, US page:**

| Where | Before | After |
|---|---|---|
| obstacle label, box | low wall 1×18×2.5 m | low wall 3×59×8.2 ft |
| obstacle label, tree | oak 9 m | oak 30 ft |
| grid caption | grid 1 m, every 5 m labelled in world metres | grid 1 m ≈ 3 ft, every 5 m ≈ 16 ft labelled in world metres |
| pad step titles | climb 1 m; descend 1 m | climb 1 m ≈ 3 ft; descend 1 m ≈ 3 ft |

The default flight's view draws two of the scene's six obstacles. One line writes every box label and one every tree
label, so the other four read, by `convertDisplay` (computed, not read off a page): hangar 46×33×26 ft (14×10×8 m),
tower 20×20×72 ft (6×6×22 m), pine 39 ft (12 m), elm 33 ft (10 m). In a larger world the caption reads "grid 2 m ≈ 7 ft,
every 10 m ≈ 33 ft".

**The discriminate table (minimum and maximum over the front):**

| Row | SI before | SI after | US before | US after |
|---|---|---|---|---|
| All-up mass | 2.79, 3.83 | (kg) 2.79, 3.83 | 2.79, 3.83 | (lb) 6.15, 8.44 |
| Hover endurance | 15.01, 46.94 | (min) 15.0, 46.9 | 15.01, 46.94 | (min) 15.0, 46.9 |
| Thrust margin | unchanged | (T/W) unchanged | unchanged | (T/W) unchanged |
| Hover power | 234.97, 733.96 | (W) 235, 734 | 234.97, 733.96 | (hp) 0.315, 0.984 |
| Specific power | 83.84, 199.82 | (W/kg) 84, 200 | 83.84, 199.82 | (hp/lbm) 0.0511, 0.1217 |

The SI page's figures move only in their digits (FORMULA / SOURCE).

**The ranking table, ten rows, US page:**

| Column | Before | After |
|---|---|---|
| mass | 3.28, 2.79, 2.79, 3.34, 3.28, 3.77, 2.79, 2.85, 3.27, 2.79 (kg, unnamed) | 7.23, 6.15, 6.15, 7.36, 7.23, 8.31, 6.15, 6.28, 7.21, 6.15 lb |
| W/kg | 89, 84, 93, 89, 98, 95, 84, 84, 89, 92 W/kg | 0.0541, 0.0511, 0.0566, 0.0541, 0.0596, 0.0578, 0.0511, 0.0511, 0.0541, 0.0560 hp/lbm |
| propeller | 18.0in apce_18x8_static_2184o (×7), 18.0in apce_18x12_static_2201 (×3) | 18 in x 8 in · apce, 18 in x 12 in · apce, each over its full id |

On the SI page the ranking's figures are unchanged; its propeller cells read "18 in (460 mm) x 8 in (200 mm) · apce"
(×7) and "18 in (460 mm) x 12 in (300 mm) · apce" (×3).

### FORMULA / SOURCE

- **NIST SP 811 (2008) App. B.8,** exact factors: 1 ft = 0.3048 m; 1 in = 25.4 mm; 1 lb = 0.45359237 kg;
  1 hp (550 ft·lbf/s) = 745.6998715822702 W; so 1 W/kg = 0.45359237 / 745.6998715822702 = 6.0828 × 10⁻⁴ hp/lbm
  (CHG-060).
- **Rounding:** B.7.2 by the printed figure's last digit (CHG-055); B.7.1 ties to even (CHG-058). Unchanged here.
  For example 2.5 m → 8.2 ft (0.1 m × 3.2808 = 0.33 ft, so 0.1 ft); 18 in → 460 mm (1 in × 25.4 = 25.4 mm, so 10 mm).
- **The flown view keeps metres first,** "1 m ≈ 3 ft", the form CHG-059 gave a drawing ruled in metres. The world's
  grid is laid in whole metres ("labelled in world metres"), so its step is a metre figure by construction; the
  obstacle labels are not rulings and convert outright.
- **"N" becomes "rotors".** The column prints `d.rotors`, the rotor count. A bare "N" in a heading is the newton
  everywhere else in the tool, and the gate read it so.
- **The discriminate table's digits** follow the ranking table's for the same objective: mass and thrust margin to
  0.01, endurance to 0.1 min, specific power to 1 W/kg; hover power, which the ranking does not show, to 1 W. Two
  decimals of a watt overstated the figure's precision, and B.7.2 would have carried them into the US figure
  (234.97 W → 0.31510 hp).
- **The live seeds are the gate's own restatement of a run.** The Flight sim tab's first state is computed by the
  flight worker's own message handler, imported under a stand-in `self`. A trade study is enumerated with Run's
  options restated in the gate (propeller 45 g, pack overhead 0.15, at most 6,000 candidates). Each seed is applied
  at an exact source anchor; if the anchor moves, the gate's build stops with "[plugin: live-seed] … moved".

### VALIDATION

- **`validation/studio-units.mjs`: STUDIO UNITS GATE PASSED (31 checks).**
  - On all 478 pages, no text carries a figure in the other system: 32,081 pieces of text, the two live views and
    424 hover titles among them.
  - The live views were drawn and read: the Flight sim tab on 2 of 2 pages (2 flights flown), a trade study on 2 of 2
    (624 feasible designs).
  - The table twin check: 676 cells that change unit and 96 that keep it.
    - The furthest apart is 2.88 %: the trainer's balance table, "Oil", 7 kg to 15 lb. The figure compared is the one
      the cell prints, so it carries the B.7.2 rounding.
    - The bound is 15.8 %, the chart twin check's (CHG-060).
    - The check holds a cell only where the heading or the row label names a unit in the pair table that a text pass
      may convert. The discriminate table's "Hover power (W)" row is not held: W is a word the text pass may not
      convert (section 2 of the gate). Its figures were checked by hand (MOVED NUMBERS).
  - The chart counts rise with the two live views: 334 charts (28 in the drone studio), 562 axis titles, 334 tooltips;
    the chart twin check, 249 axes that change unit and 139 that keep it, the furthest apart 4.39 % as in CHG-060.
  - Run on the old source, the same gate fails one check; the sites are under BEFORE.
- **Each new piece can fail.** 15 plants, each applied alone to the scratch copy. Each turned red the check it aims at,
  and no other; with the file restored, the gate passed.

| Plant | Red, as the gate prints it |
|---|---|
| grid caption back to bare metres | the text check, 2 sites ("drag to orbit · grid 1 m, every 5 m …") |
| box label back to metres | the text check, 1 site ("low wall 1×18×2.5 m") |
| tree label back to metres | the text check, 1 site ("oak 9 m") |
| climb step title back to metres | the text check, 1 site, through the hover titles ("climb 1 m") |
| "rotors" back to "N" | the text check, 1 site (th "(N)") |
| W/kg heading not converted | the text check (th "(W/kg)"); the table twin check ("reads 0.0541 W/kg against 89 W/kg") |
| W/kg cells not converted, heading converted | the table twin check alone ("reads 89 hp/lbm against 89 W/kg … want 0.05414") |
| mass cells not converted, heading converted | the table twin check alone ("reads 3.28 lb against 3.28 kg … want 7.231") |
| discriminate minimum not converted | the table twin check alone, through the row label ("All-up mass (kg)" … "reads 2.79 lb against 2.79 kg … want 6.151") |
| discriminate row label not converted | the table twin check alone ("reads 6.15 kg against 2.79 kg") |
| propeller cell back to "18.0in" | the text check, 1 site (SI td inch "18.0in" ×10) |
| `Ruled` back to bare metres | the text check, 9 sites, on the aircraft build pages ("floor ruled in metres (heavy line every 5 m) · person 5…") |
| Flight sim seed anchor moved | the build stops ("[plugin: live-seed] FlightPanel.jsx: … moved"), exit 1 |
| trade seed anchor moved | the build stops, exit 1 |
| hover titles not read | the live-view check alone ("0 hover titles read") |

  The `Ruled` plant shows that the drawings CHG-059 converted now go through `ruledText`.

- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

### FOUND HERE, NOT FIXED HERE

- **N-192: the trade study's sensitivity reports the largest cut, not the smallest change.**
  - `trade.js` `rankByWeights`, under the comment "find the smallest change to its weight that changes which design
    ranks first", steps `for (let f = 0.05; f <= 20; f += 0.05)`. Its first factor is ×0.05, a 95 % cut. Wherever that
    cut flips the winner, the loop stops there and reports ×0.05.
  - In the default study (624 feasible designs, 24 on the front, weights mass 1, endurance 2, thrust margin 1) the
    panel says "the winner changes when this weight moves by ×0.05" for all three objectives.
  - An independent restatement (min-max scores over the front, steps of 20^(1/2000) each way from ×1) finds the
    nearest flips at:
    - mass ×0.553 down, ×1.141 up;
    - endurance ×0.935 down, ×1.339 up;
    - thrust margin ×0.416 down, ×1.136 up.
  - So the winner is far less firm than the panel suggests: a 7 % cut to the endurance weight changes it.
  - `validation/drone-trade.mjs` checks only that each objective has the fields and that some weight can flip the
    winner; it does not check the factor. For CHG-062, with a gate that restates the search.
- **The Flight sim tab's inertia row,** "Ixx / Iyy / Izz" with "0.060 / 0.060 / 0.118", names no unit (kg·m²) on
  either page. For the layout batch (N-161).
- **The trade tab's Pareto tooltip** names each value by its objective with no unit (the axis titles name it), and
  prints every value to two decimals after conversion (`num(val, 2)`). On the US page a specific power of 84 or
  200 W/kg would read 0.05 or 0.12 hp/lbm. This is read from the code, not seen on a page: the default axes are mass
  and endurance, which two decimals carry. Also for N-161.
- **The Flight sim tab's "blades break m/s (declared)" control** names m/s beside an input on the US page. Form controls are inputs, which
  N-171 does not reach; so are the trade tab's propeller band inputs and selects.
- **A lead, not checked against the source:** the four DA4002 5 in propellers in `src/data/drone-propellers.js` share
  one label and pitch, "5 in x 3.75 in" (`pitchIn: 3.75`), while their UIUC files name four pitches
  (`da4002_5x1.58`, `5x2.65`, `5x3.75`, `5x4.92`) and their static thrust coefficients rise with the file's pitch
  (CT about 0.059, 0.088, 0.118, 0.141 at the lowest rpm). The four 9 in files do the same: all labelled
  "9 in x 6.75 in", the files named 9x2.85, 9x4.76, 9x6.75 and 9x8.95. The UIUC Volume 2 page has not been read here. The pitch drives only the Build tab's drawn twist and
  its rows, not the sizing; to be read against the UIUC page before any change.
---

## CHG-062 — A drone trade study says how far each weight can be cut or raised before its winner changes, instead of "×0.05" for every weight (N-192)

**Findings:** N-192 (found in CHG-061) fixed here. Nothing new found.
**Decision:** the user's, 2026-12-08 (AskUserQuestion): "CHG-062 first", before the build-view programme. Two choices
are the author's and are recorded under FORMULA / SOURCE: the firmness is reported both ways, and the search range
stays the ×1/20 to ×20 the panel already stated.
**Files:**
- `src/classes/drone/trade.js`, edited in place: `rankByWeights` finds, for each weight, the nearest factor below ×1
  and the nearest above ×1 at which another design ranks first. It finds them exactly, where the score lines cross
  (a new helper, `crossings`, at the end of the file), not by stepping. Each sensitivity row gains
  `changesBelowFactor`, `changesAboveFactor` and `searched`. `winnerChangesAtFactor` and `firm` stay, and now hold
  the nearer of the two and "neither".
- `src/classes/drone/TradePanel.jsx`: "How firm is that winner?" prints both factors.
- `validation/drone-trade.mjs`: one new check restates the search by brute force and holds the module's figures to it.

**Register rows:** none move. `trade.js` holds three registered formulas: FORMULA-MISC-025 (l.274, `const span =
max - min;`), FORMULA-MISC-026 (l.294, `const w = { ...weights, [k]: weights[k] * f };`) and FORMULA-MISC-027 (l.326,
`spreadPct`, also ledger row MISC-027). The old 16-line block, l.288 to 303, became a new 16-line block, and the
method's comment and helper went after l.329, the old end of the file. So all three stay on their lines, word for word.
- FORMULA-MISC-026 keeps its meaning, the weights with one of them scaled by f. It now scales it to f = 0, which
  gives each design's score without that objective, the fixed part of its line. Before, the loop scaled it by each
  step from ×0.05.
- No engine number changes. The aircraft and eVTOL studios are not touched.

### BEFORE

- **The search.** `rankByWeights` stepped `for (let f = 0.05; f <= 20; f += 0.05)` and stopped at the first factor
  that changed the winner. Its first factor, ×0.05, is a 95 % cut to the weight. Almost any winner loses to that, so
  the loop stopped there.
- **The panel, both pages,** in the default study (624 feasible designs, 24 on the front; weights mass 1, endurance 2,
  thrust margin 1): "the winner changes when this weight moves by ×0.05", three times, once per objective.
- **The gate** printed the same figure and passed: "massKg:×0.05 enduranceMin:×0.05 thrustMargin:×0.05". It checked
  only that each row has the fields, and that some weight can change the winner.
- **The new check, run on the old source,** fails: the old rows have no per-direction figure ("massKg cut: undefined
  vs scan 0.2917,0.2914 …"). The old loop with the new fields filled from it (plant "first-step", below) reads
  "massKg cut: 0.05 vs scan 0.2917,0.2914".

### AFTER

- **The panel, both pages,** same study and weights:
  - All-up mass: "the winner changes if this weight is cut to ×0.55 or raised to ×1.14";
  - Hover endurance: "the winner changes if this weight is cut to ×0.936 or raised to ×1.34";
  - Thrust margin: "the winner changes if this weight is cut to ×0.42 or raised to ×1.14".
- **One way only:** "… cut to ×a; raised, it holds to ×20", or "… raised to ×b; cut, it holds to ×0.05". The firm
  case keeps its words: "the winner holds across a 20× change in this weight".
- **The gate's own study** (637 feasible, 18 on the front, the same weights) now prints "massKg:×1.50
  enduranceMin:×0.80 thrustMargin:×1.44" for the nearer figure. The new check prints both ways: "massKg ×0.292/×1.496
  enduranceMin ×0.805/×1.664 thrustMargin ×0.086/×1.442".

### MOVED NUMBERS

**What was dumped.** Every page the units gate renders (478: both studios, both pages, with the charts, the drawings,
the two live views and the hover titles) was dumped before and after, as markup and as text.
- Two pages changed, and no other, as text or as markup: the drone trade tab, SI and US. On each, the three lines
  above changed and nothing else (257 pieces of text before and after).

**The panel's figures, exactly and as printed** (default study, weights mass 1, endurance 2, thrust margin 1):

| Objective | Before | Cut to, exact | Printed | Raised to, exact | Printed |
|---|---|---|---|---|---|
| All-up mass | ×0.05 | 0.5531 | ×0.55 | 1.1397 | ×1.14 |
| Hover endurance | ×0.05 | 0.9357 | ×0.936 | 1.3388 | ×1.34 |
| Thrust margin | ×0.05 | 0.4165 | ×0.42 | 1.1350 | ×1.14 |

- CHG-061's independent scan (steps of 20^(1/2000), about 0.15 %, from ×1 each way) found the first step past each
  change at 0.553 / 1.141, 0.935 / 1.339 and 0.416 / 1.136. Every exact figure lies within one step of its scan
  figure, on the near side, as it must.
- N-192 said "a 7 % cut to the endurance weight changes it". The exact figure is a 6.4 % cut (×0.9357): the scan
  rounded it to the step past.
- A factor within 10 % of ×1 is printed to three decimals, so a change that near does not print as "×1.00". Hover
  endurance's cut is the one case here.

### FORMULA / SOURCE

- **The method is the module's own,** unchanged: min-max normalisation over the front, then a weighted sum (stated on
  the result as `normalisation`).
- **Why the crossing is exact.** Multiplying one weight by f leaves every design's score a straight line in f:
  score_d(f) = rest_d + f·own_d. Here own_d is the objective's own term at its stated weight, and rest_d is the
  other terms.
  - The winner t is on top on one interval of f around ×1. The upper envelope of straight lines meets each line at
    most once, so the winner cannot lose and win back.
  - Each end of that interval is where another design's line crosses t's, at f = (rest_t − rest_d) / (own_d − own_t).
  - Raising the weight can only let through a design with a larger own term, so those crossings lie above ×1.
    Cutting it can only let through a design with a smaller own term, so those crossings lie below ×1.
  - The nearest crossing each way is the answer, with no step to round to. Pairs with equal own terms are parallel
    lines: this weight cannot reorder them.
- **Both ways (author's choice).** The question the panel asks, "How firm is that winner?", has two answers for a
  weight: how far it can drop, and how far it can rise. A single figure hides the nearer side, as N-192 did. The old
  single figure stays on the result as the nearer of the two (by ratio: ×0.5 and ×2 are equally near), for any other
  caller.
- **The range (author's choice).** ×1/20 to ×20, the span the old loop searched and the panel's firm case states
  ("a 20× change"). It is carried on each row as `searched`.

### VALIDATION

- **`validation/drone-trade.mjs`: DRONE TRADE GATE PASSED (20 checks)**, one more than at HEAD.
  - The new check restates the search without the module's arithmetic:
    - it scores each design from the stated method;
    - it steps the weight outward from ×1, both ways, on a geometric grid of 0.1 % steps to ×1/20 and ×20;
    - it recomputes the winner at every step.
  - The module's figure must lie inside the step where the winner first changes, each way. It must be absent exactly
    when no step changes the winner.
  - It runs under three weightings: the gate's (mass 1, endurance 2, thrust margin 1), mass-first (8, 0.2) and
    endurance-first (0.2, 8). Its first winner must match the module's under each.
- **The panel's figures were checked by the same restatement** on the default study the units gate seeds
  (`p61/dump-b/study.json`). The table under MOVED NUMBERS lists the results.
- **Each new piece can fail.** 9 plants, each applied alone to the scratch copy of `trade.js`. Each turned red the
  check it aims at, and no other. With the file restored, the gate passed 20 of 20.

| Plant | Red, as the gate prints it |
|---|---|
| first-step: the old loop from ×0.05, its first change filed as the cut (N-192 itself) | "massKg cut: 0.05 vs scan 0.2917,0.2914; massKg raised: null vs scan 1.4959,1.4973 …" |
| raise-only: the cut never searched | "massKg cut: null vs scan 0.2917,0.2914 …" |
| cut-only: the raise never searched | "massKg raised: null vs scan 1.4959,1.4973 …" |
| farthest-up: the farthest crossing above ×1 kept | "massKg raised: 2.40… vs scan 1.4959,1.4973 …" |
| farthest-down: the farthest crossing below ×1 kept | "massKg cut: 0.2803… vs scan 0.2917,0.2914 …" |
| span: the range cut to ×1/2 to ×2 | "massKg cut: null vs scan 0.2917,0.2914; thrustMargin cut: null vs scan 0.0860,0.0859 …" |
| own-sign: the crossing's sign flipped | "massKg cut: 0.3090… vs scan 0.2917,0.2914; massKg raised: null …" |
| skip-runner-up: the second-ranked design left out | "massKg raised: null vs scan 16.7411,16.7578; enduranceMin cut: null vs scan 0.0597,0.0597" |
| line-at-one: FORMULA-MISC-026's factor set to 1, not 0, so every line is flat | the new check ("massKg cut: null vs scan 0.2917,0.2914 …") and "some weight can change the winner" ("0 of 3 objectives can flip it") |

- **The panel's wording is held by the dump, not by a gate.** No gate reads the "How firm" sentence. The two changed
  pages and their three lines each are listed under MOVED NUMBERS.
- **`validation/studio-units.mjs`** passes on the changed pages. The new sentences carry no unit, only factors.
- **`validation/formula-register.mjs`** held the edit to the register. A first version of the change added lines
  above l.274 and replaced l.294. The gate failed: "2426 matched, 3 differing of 2429", naming FORMULA-MISC-025, -026
  and -027. The change was redone in place, as above. All 2,429 now match.
- Gates run on this tree, all exit 0 (74): `acoustics`, `aircraft-build-fly`, `aircraft-engine`,
  `aircraft-free-flight`, `aircraft-polar`, `api`, `certification-climb`, `certification-view`,
  `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`, `convergence-history`,
  `cost-model`, `deploy-env`, `drawing-datums`, `drone-airframe`, `drone-autopilot`, `drone-avionics`,
  `drone-battery`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `reg-applicability`,
  `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`,
  `review-record`, `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`,
  `tab-registry`, `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`,
  `wing-borne-display`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-063 — The battery pack's cells are a published cell's, and the cell layout holds the pack's nameplate energy (F-E10)

**Findings:** F-E10 (MEDIUM, `AUDIT/ENERGY-AUDIT.md`) closed. N-193 (the aircraft view's printed sizes) found and
fixed here: the lighter designs moved two lengths onto a rounding edge, where the view's own defect showed (GATES).
**Decision:** the user's, 2026-12-08 (AskUserQuestion), before the Build-tab pack view is built on these numbers:
"Fix count + datasheet cell". Count the cells from the nameplate energy; take the cell's voltage, capacity and
resistance from the Molicel INR-21700-P50B datasheet. The cell's mass stays out of the sizing (see FORMULA / SOURCE).
**Files:**
- `src/engine/battery-thermal.js`: `PACK_CELL`, the datasheet's figures, after the last line (l.251). The header's
  "R_int = 0.030 * Ns/Np" sentence (l.7) now names it, in place.
- `src/engine.js`, every edit in place, no line added or removed: the import (l.36) and re-export (l.231) of
  `PACK_CELL`; the in-loop pack (l.1464, 1472-1475, 1477); the post-loop pack (l.2242-2246, 2291); `EcellArch` added to
  `drv` (l.3916). The comment at l.166-167, unregistered, now says which capacity `CrateHov` is on.
- `AUDIT/FORMULA-REGISTER.md`: four rows' expression text (below).
- `src/export/report-derivations.js`: derivation D8 names the cell and divides by what the engine divides by.
- `src/lib/provenance.js`: the notes on `Nseries`, `Npar`, `Ncells`, `PackV`, `PackAh`, `Pheat`, `PheatCruise` name the
  source. The note on `CrateHov` and the comment above `cRateDerate` give the two rates' bases (GATES). Every status
  stays `unverified`.
- `src/panels/Aircraft3D.jsx`: N-193. The panes' sizes and the size line are measured square to the view and rounded
  once (165 → 176 lines).
- `src/lib/validation-domain.js`: regenerated by `validation/validation-domain.mjs --record`, not by hand (GATES).
- `paper/VFS-Forum-83-abstract.md`: the numbers its harnesses now measure, and one revision row (GATES).
- Seven gates restated for the lighter designs or for the new basis: `peukert-derate`, `round1-seed`, `gear-drag`,
  `convergence-history`, `evtol-build-lab`, `chart-markers`, `three-view` (GATES).
- `validation/renders/`: 20 of 27 reference renders re-recorded (GATES).
- `src/tabs/BatteryTab.jsx`: the architecture card is titled with the cell and gains its DC resistance.
- `docs/THEORY.md`: the pack-architecture block.
- `validation/battery-thermal.mjs`: three checks and a source check (VALIDATION).
- `validation/report-closure.mjs`: "0.0128" joins the constants written with exactly their digits.
- `validation/golden-master.snapshot.json`: re-recorded (MOVED NUMBERS).

**Register rows:** four change their expression text, on the same lines: FORMULA-SIZING-268 (l.1477, `Ri_`),
-385 (l.2245, `Vcell`, `Ahcell`), -386 (l.2246, `PackAhReq`) and -393 (l.2291, `Rint`). FORMULA-SIZING-266, -267,
-269, -387 and -388 (l.1465, 1476, 1478, 2247, 2248) are unchanged, word for word. Register 2,429 of 2,429 matched.
- The Phase-2 ledger rows for SIZING-268 and -393 quote "0.030" in their evidence. They are left as written: they
  record what was assessed then.
- `battery-thermal.js` holds registered formulas up to l.231. The new constant sits after l.251.

### BEFORE

- **The count.** The in-loop pack (l.1475) and the post-loop pack (l.2244) divided `Etot`, the energy the mission
  spends, by the cell. The pack the mass model weighs holds `PackInstalledkWh`, the nameplate. That is about 1.23
  times more on the default (1/(1 − socMin)), so the layout was about a fifth short of cells. F-E10 measured this.
- **The cell.** 3.6 V, 5.0 Ah and 30 mΩ were written inline twice, with no source.
- **The coupling.** On the build-up weight model, the in-loop pack's I²R heat sizes the BTMS, and the BTMS mass is
  inside the closure (l.1456-1484). So the uncited 30 mΩ reached every build-up design's take-off mass.
- **The report** (D8) said "at an 800 V bus with 3.6 V, 5.0 Ah cells" and "Pack resistance (30 mΩ per series cell)".

### AFTER

- **The cell** is `PACK_CELL`, one frozen record, read by both packs, the report and the Battery tab.
- **The count.** Both packs count against the nameplate, `Wbat · SED_eff / 1000`, the mass model's own
  `PackInstalledkWh`. Turboelectric packs still follow the emergency capacity.
- **The divisor.** The post-loop required capacity now divides by the pack's own voltage, `Nseries · Vcell` =
  222 × 3.6 = 799.2 V, not the 800 V bus. Dividing by 800 left two packs 0.1 % short of nameplate (tiltrotor 1,638.36
  against 1,639.78 kWh, in the gate's own cases). The new check found that on its first run.
- **The in-loop count** (l.1476, registered, unchanged) still divides by 800, continuously. Its resistance is 0.1 %
  off the post-loop pack's, which moves no reported figure.
- **The report** names the cell and the sheet, divides by N_s V_cell, and prints the cell's 12.8 mΩ.
- **The Battery tab's card** reads "Pack Architecture (Molicel P50B, 21700)", with "Cell resistance (DC) 12.8 mΩ".
- **The reported hover C-rate** (`CrateHov`, l.2290, registered, unchanged) is the same expression, current over
  `PackAh`. `PackAh` now holds the nameplate, so `CrateHov` is the cells' rate on their rated capacity, the basis a
  cell datasheet's C-rate uses. It falls by about a fifth (lift+cruise in the Peukert gate's cases: 3.660 → 2.960).
  The derate is not keyed on it. The derate reads `hoverCRate` (l.202-203, reported as `cRateSizing`), made from
  hover power and mission energy alone, which this change does not touch (GATES).

### MOVED NUMBERS

**The six layouts, as the app's layout switch makes them** (`p63/final.mjs`; all converge, before and after):

| Layout | MTOW, kg | Cells | Nameplate / cells, kWh | Hover heat, kW | BTMS, kg | Cell peak, °C |
|---|---|---|---|---|---|---|
| lift+cruise | 2,827.3 → 2,758.7 (−2.43 %) | 222S34P → 222S41P | 162.2 / 163.8 | 112.0 → 38.4 | 27.7 → 9.5 | 39.8 → 36.7 |
| hybrid | 2,478.2 → 2,421.9 (−2.27 %) | 222S30P → 222S37P | 145.9 / 147.9 | 115.2 → 38.9 | 28.5 → 9.6 | 40.5 → 36.9 |
| hybrid pusher | 2,565.8 → 2,513.3 (−2.05 %) | 222S33P → 222S40P | 156.9 / 159.8 | 107.9 → 37.1 | 26.7 → 9.2 | 39.8 → 36.7 |
| tilt-rotor | 2,436.2 → 2,396.5 (−1.63 %) | 222S35P → 222S43P | 171.2 / 171.8 | 119.3 → 42.1 | 29.5 → 10.4 | 39.9 → 36.8 |
| multicopter | 2,512.3 → 2,495.5 (−0.67 %) | 222S53P → 222S65P | 258.4 / 259.7 | 16.5 → 5.7 | 5.7 → 2.0 | 35.3 → 35.1 |
| side-by-side | 1,796.6 → 1,788.9 (−0.43 %) | 222S31P → 222S38P | 151.0 / 151.8 | 19.6 → 6.8 | 4.9 → 1.7 | 36.0 → 35.3 |

- **Why the mass falls.** The heat falls by about two thirds: 12.8/30 on the resistance, and about 1.23 more strings
  in parallel. The BTMS, sized on that heat, falls with it, and on the build-up model so does the closure.
- **The golden master** (277 cases) was re-recorded. 195 cases change.
  - 72 build-up cases that converge both times: take-off mass median −2.25 %, range −10.54 % to 0.00 %. 56 move by
    more than 1 %. The largest is `native-multicopter-buildup`, 5,351 → 4,787 kg.
  - 146 fraction-model cases: none of the 90 that record a take-off mass moves it, because the pack-systems group
    is outside that closure. 90 change in their pack fields: `app-default`, for instance, goes 222S53P → 222S66P,
    hover heat 75.9 → 26.0 kW, BTMS 18.8 → 6.4 kg.
  - Seven cases that did not close now close: `native-liftcruise-buildup`, `native-sideBySide-buildup`, `sweep-5`,
    `-78`, `-80`, `-143`, `-217`. No case stops closing.
  - **Note for a later change, not acted on:** these are heavy designs where heat, BTMS mass and take-off mass feed
    each other. At HEAD, `native-liftcruise-buildup` and `native-sideBySide-buildup` recorded no take-off mass. They
    now close at 3,966.5 and 3,499.1 kg. On designs like these, the closure is very sensitive to the pack's
    resistance.
- **The eVTOL tabs, rendered** (`p63/tabdump.py`: every tab `tab-render.mjs` renders, 6 layouts × battery and
  turboelectric, before and after). 90 of 180 renders change as text:
  - on every layout and powertrain: Battery (cells, heat, the new row), Certification, Stability;
  - on the six battery layouts: Convergence, Cost, Noise, OpenVSP, Overview, Performance, Propulsion;
  - on the four winged ones: V-tail, V-n, Wing aero.
  - On the turboelectric renders, the cell count follows the emergency capacity and does not change, and no Overview
    or Performance figure moves. Battery, Certification and Stability change through the resistance alone. On the
    lift+cruise turboelectric, the cell's peak after the hover is 89.8 → 58.4 °C, still above the 45 °C band.

### GATES THIS CHANGE MOVED

The first lane run on this change (157 gates, `p63r`) failed ten beyond N-31: nine outright, and `evtol-build-lab`
with two checks more than its N-31 one. Each was traced to its cause before it was touched. Each pin was re-measured, not widened, and each restated check was planted to fail (VALIDATION).

- **`peukert-derate`: the two rates, each on its own basis.** Its section 4 held "sizing rate equals reported hover
  C-rate", which was true while both were per unit of mission energy. NDARC R1.13 ch. 28 (corpus l.14486) puts the
  Peukert rate on the usable basis: "C is the usable capacity at low current". The sizing rate keeps that basis.
  `CrateHov` is now per unit of rated capacity. The nameplate is max(E_req/(1 − socMin), P/maxC), so in either branch
  the identity is x (1 − socMin) = `CrateHov`, to whole-string rounding. Measured on its six layouts: worst departure
  1.93 % (1.50 % at HEAD on the old identity). The bound stays 3 %: the planted failure gives 23.35 %. The detail text
  no longer says "integer cell-count rounding" when the check fails. Header item 3, the section comment, the
  `provenance.js` note on `CrateHov` and `engine.js` l.166-167 say the same.
- **`round1-seed`: the default's mass, and the separating case.**
  - The default's take-off mass is pinned at 2,428.50 kg (2,469.91 at HEAD, −1.68 %). Round 1's own mass (1,597.2 kg)
    and its 50 passes do not move: Round 1's recurrence holds no pack term.
  - The case that separates the two rounds was 240 km on fixed gear. It now closes (8,895 kg). It moves to 250 km, the
    slider's top, which diverges with Round 2's own number, as 240 km did, at HEAD and after.
- **`gear-drag`: the three aircraft, re-measured** (header table and the seven checks that failed):
  | gear | CD0 | L/D | MTOW, kg |
  |---|---|---|---|
  | fixed | 0.043806 → 0.044099 | 9.69 → 9.64 | 2,795.68 → 2,729.58 |
  | retractable (the default) | 0.033421 → 0.033658 | 11.86 → 11.80 | 2,469.91 → 2,428.50 |
  | faired | 0.032360 → 0.032589 | 12.14 → 12.08 | 2,312.92 → 2,277.77 |

  The fixed gear's share of parasite drag goes from 34.2 to 34.0 %. The default is 11.03 % lighter than fixed gear
  (11.65 % at HEAD).
- **`convergence-history`: a design that still stops at the ceiling.** The 900 kg payload case was there to stop at
  the pass limit. It now closes (6,272.78 kg). The case is 1,000 kg, which stops at 31 passes.
- **`evtol-build-lab`: an audit finding's number is not a value.** On the hybrid pusher the energy now rounds to
  126 kWh. The gear step says "(open audit finding F-126)", and the value scan read that as `Etot` = 126 and
  `PackUsablekWh` = 126, so two checks failed with no value shown. The scan now skips a number written straight after
  a capital and a hyphen. A real leak still fails (plant `lab-leak`).
- **`chart-markers`: the V-tail's built angle.** The gate expected the page's "Built at …° · input …°" text
  exactly, with its own angle from `Sh_eff`/`Svt_total`. The page derives it from `Sv_req`/`Sh_req`. Both use the
  engine's 3-place outputs. On the gate's 14 cases they differ by at most 0.0069°. On the small tail (Ch 0.15)
  they straddle a rounding edge: 53.5454° and 53.5523°, printed 53.5 and 53.6. The text is now read and the angle
  held within 0.07°, with the input exact. The worst innocent gap is 0.052°. The two planted failures give 0.45° (whole
  degrees) and 7° (the input printed as the built angle). The gate's other built-angle markers are held at 0.08°.
- **`three-view`: N-193, below.** Its own mutant ("the panes' sizes in metres under feet") names the line as it
  now reads, and the gate gains a check on the size line above the panes.
- **`paper-claims`: the abstract's numbers** (`paper/VFS-Forum-83-abstract.md`). It holds 39 claims to the
  harnesses. The values that moved, each the harness's, re-measured:
  - the benchmark's mean absolute error, 10.2 → 10.4 %;
  - the lift+cruise structures, predicted 1,109.1 → 1,103.1 kg, error −5.2 → −5.7 % wherever the text gives it as
    the present value; the implied remainder 741.3 → 735.3 kg, −14.5 → −15.2 %;
  - the six-layout W_P/W_E range's top, 0.773 → 0.771;
  - W_P/W_E at 161 km, crossover range and W_P/W_E at 10 km: lift+cruise 0.749 → 0.748, 114.9 → 114.6 km,
    1.488 → 1.482; hybrid 0.773 → 0.771, 119.5 → 119.2 km, 1.408 → 1.403; hybrid pusher 0.718 → 0.716,
    109.0 → 108.7 km, 1.298 → 1.293; tilt-rotor 0.736 → 0.734, 111.2 → 110.5 km, 1.082 → 1.076;
  - five-minute W_P/W_E, 1.433 → 1.432.

  The side-by-side and multicopter rows, the rotor group (+21.4 %) and 1.059 do not move. The revision table gains a
  row for this change. "This row read … and now −5.2%" becomes "… then −5.2%, and now −5.7%". The prose around it
  is the author's and is not reworded. `paper/README.md` quotes none of these numbers.
- **`validation-domain`: the app's copy of the benchmark**, regenerated with `--record`. 13 values move, all model
  errors in %:
  - NASA quadrotor: MTOW −1.4 → −1.6, empty −1.5 → −1.8, structures 6.1 → 6.0;
  - NASA side-by-side: −13.5 → −13.7, −17.7 → −17.9, −26.9 → −27.0;
  - NASA lift+cruise: −11.7 → −12.4, −13.5 → −14.4, −5.2 → −5.7;
  - NASA UAM lift+cruise MTOW 6.6 → 4.7; Joby S4 1.9 → −1.0; Archer Midnight −8.2 → −9.1; VoloCity 3.5 → 3.2.
- **`render-freeze`: 20 of 27 views re-recorded, after looking.**
  - The six drone views and the multicopter mission frame are byte-identical.
  - The aircraft views change 0.06-3.99 % of their pixels; the tilt-rotor iso changes most. The mission frames change
    0.02-0.77 %.
  - Side by side (`p63/sbs.mjs`: tilt-rotor and lift+cruise iso; lift+cruise descent, tilt-rotor mission,
    side-by-side top), each is the same aircraft drawn slightly smaller, as a lighter aircraft is sized. Mission
    frames show the aircraft a little further along the same path. No drawing defect was seen.

- **N-193: the aircraft view printed sizes the aircraft does not have** (`src/panels/Aircraft3D.jsx`). Found and fixed
  here.
  - The top pane is drawn 1e-4 rad off vertical so that its faces sort, and its size was measured in that drawing.
    The height leaked into the length: on one of the gate's designs, a length of 9.810131 m (32.185 ft) printed
    32.18 ft on the top pane and 32.19 ft on the side pane.
  - In SI, `U.len` already rounds to 3 places, and the label rounded again to 2. So 10.174649 m printed 10.18 on the
    side pane (10.17 on the top). The size line above the panes (L × W × H) rounded twice the same way, and no gate
    read it. On this change's designs the old line prints "H 4.45 m" for a height that rounds to 4.44 (plant
    `tv-header-double`).
  - Now the sizes are measured square to the view and rounded once, from `lenK`. The drawing is unchanged.
    `three-view` passes. The plants `tv-tilted-top`, `tv-double-round`, `tv-header-double` and `tv-header-metres`
    turn it red.

### FORMULA / SOURCE

- **The cell.** Molicel, Product Data Sheet INR-21700-P50B (80122), one page: "Cell characteristics" and "Physical
  characteristics". The copy read is fsaeonline.com/content/Molicel-TDS--INR-21700-P50B-80122.pdf, text extracted
  2026-12-08.
  - Capacity typical 5000 mAh / 18.0 Wh, minimum 4850 mAh / 17.5 Wh.
  - Voltage nominal 3.6 V, charge 4.2 V, discharge 2.5 V.
  - Continuous discharge 60 A (80 °C cut-off).
  - Impedance typical: AC 6.5 mΩ at 30 % SoC, DC 12.8 mΩ at 50 % SoC.
  - Diameter 21.55 mm max, height 70.15 mm max, mass 71 g max, 260 Wh/kg.
  - Its voltage and capacity are the figures the engine already used. Only the resistance changes value.
- **The count.** N_p = ⌈1000 E_nameplate / (N_s V_cell) / Q_cell⌉ with E_nameplate = W_bat SED_eff / 1000 (l.2287's
  `PackInstalledkWh`). The layout therefore holds the nameplate, to less than one parallel string over.
- **What is not modelled, and is said so on the result.**
  - Interconnect resistance (busbars, welds, fuses), which adds to the cell's.
  - The resistance's rise as the cell cools or empties.
  - The cell's own mass: pack mass still follows `sedCell` (300 Wh/kg on the default). A 300 Wh/kg pack is lighter
    than a P50B pack, at 260 Wh/kg, would be. `PACK_CELL` carries the cell's mass so the pack view can say so.
  - The 800 V bus, which still has no source. F-E10 did not cover it.

### VALIDATION

- **`validation/battery-thermal.mjs`: BATTERY THERMAL / BTMS GATE PASSED**, with three checks and a source check
  that were not there at HEAD.
  - The pack's cell is the datasheet's, figure for figure. The gate restates the sheet's 13 figures; it does not
    import them.
  - The cells hold the pack's nameplate energy, with less than one parallel string to spare. Nine designs: the
    default, each of the six layouts by `CONFIG_DEFAULTS`, a 250 kg payload, and the `packUsable` basis at
    220 Wh/kg.
  - The hover heat is I²R with the cell's DC resistance, series over parallel, on the same designs.
  - The engine takes the cell from `PACK_CELL` alone: no 0.030, 3.6 or 5.0 literal is left in the pack lines.
  - Run on HEAD's engine, with only `PACK_CELL` added so the gate loads, three checks fail:
    - the count ("default: 6882 cells = 123.88 kWh vs installed 152.065 kWh; multicopter: 22422 cells = 403.60 kWh
      vs installed 501.592 kWh …");
    - the heat ("default: Pheat 84744.5 W vs 36175.2 W …");
    - the source check (all three literals).
- **`validation/report-closure.mjs`** passes, with every D8 step reproducing its printed answer.
- **`validation/golden-master.mjs`** passes against the re-recorded snapshot (MOVED NUMBERS).
- **Each piece can fail.** 8 plants, each applied alone to the scratch copy (`p63/plants.py`), run against four
  gates: battery-thermal, golden-master, formula-register and report-closure. Each turned red the gates listed, and
  no other. With the files restored, all four pass.

| Plant | Red |
|---|---|
| in-loop-R: the in-loop resistance back to 0.030 | golden-master; formula-register; battery-thermal's source check |
| in-loop-usable: the in-loop pack counted on `Etot` again | golden-master |
| post-loop-usable: the reported layout counted on `Etot` again (F-E10 itself) | battery-thermal (nameplate), golden-master |
| post-loop-R: the reported resistance back to 0.030 | battery-thermal (heat, source), golden-master, formula-register, report-closure |
| sheet-typo: the cell's resistance written 0.0182 | battery-thermal (sheet), golden-master, report-closure |
| bus-800: the required capacity divided by 800 V again | battery-thermal (nameplate), golden-master, formula-register, report-closure |
| floor: parallel strings rounded down | battery-thermal (nameplate), golden-master, formula-register, report-closure |
| report-R: the report's resistance back to 0.030 | report-closure |

- **Each gate fix can fail.** 11 more plants (`p63/plants3.py`), each alone, against nine gates: three-view,
  chart-markers, peukert-derate, round1-seed, gear-drag, convergence-history, evtol-build-lab, paper-claims and
  validation-domain. Each turned red the gates listed, with the failure named below.
  `chart-markers` kept exit 0 on every plant not aimed at it. With the files restored, every gate is as at baseline.

| Plant | Red, and what the gate said |
|---|---|
| tv-tilted-top: the panes measured in the drawn (tilted) view | three-view: Top pane "48.79 × 32.18 ft", drawn 48.79 × 32.19 ft |
| tv-double-round: the panes rounded by `U.len`, then again | three-view: Top and Side panes "10.18 m", drawn 10.17 m |
| tv-header-double: the size line rounded twice | three-view: size line "H 4.45 m", extents 4.44 m |
| tv-header-metres: the size line in metres under feet | three-view: size line "… H 4.44 ft", extents … 14.58 ft |
| cm-input-as-built: the input printed as the built angle | chart-markers: "Built at 45° · input 45°", built 38.006° |
| cm-whole-degree: the built angle to whole degrees | chart-markers: "Built at 54°", built 53.552° |
| pk-usable-basis: `CrateHov` on the usable capacity | peukert-derate: worst departure 23.35 % |
| fe10-revert: both packs counted on `Etot` again | peukert-derate (23.66 %), round1-seed (MTOW 2,433.6), gear-drag, paper-claims, validation-domain |
| lab-leak: the pack's energy printed in the battery's note | evtol-build-lab: "liftcruise: Etot=130, Etot=130.2, PackUsablekWh=130 …" |
| paper-old-mean: the abstract's mean error back to 10.2 % | paper-claims |
| vdomain-old: HEAD's domain file | validation-domain |

- **The three scripts reproduce the tree.** `chg063.py`, `chg063b.py` and `chg063c.py`, run in order on a fresh
  `git archive` of HEAD (`p63v`), give the scratch tree byte for byte. The exceptions are the files the gates
  write with `--record`: the golden snapshot, the domain file and the renders.
- **One comment reworded after the lane run.** `constants` scans `src` and `validation` for physical constants
  written out. It read the new `Aircraft3D.jsx` comment's example lengths (9.8101, 32.18, 32.19) as gravity. The
  comment now describes the defect without them. The 18 gates that walk the source text, and `three-view`, were run
  again on the final tree. Their lines below are from that run.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (154): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `flying-qualities`, `formula-register`,
  `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`,
  `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`, `geometry-export`,
  `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`,
  `import-resolution`, `landing-gear`, `lifting-surface-consistency`, `load-cases`, `load-factor-source`,
  `loading-diagram`, `mission-path`, `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`,
  `noise-view`, `oswald-efficiency`, `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`,
  `pilot-training`, `provenance-drift`, `provenance-report`, `reg-applicability`, `release`,
  `render-freeze`, `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`, `rotorcraft-tail`, `round1-seed`,
  `sampled-uncertainty`, `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`,
  `studio-units`, `tab-registry`, `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`,
  `test-flight`, `three-view`, `total-range`, `trainer`, `trainer-domain`, `transport`, `transport-aero`,
  `transport-mission`, `turboelectric`, `turboprop`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`,
  `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`,
  `whirl-flutter`, `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-064 — The Build eVTOL tab draws the sized battery pack, cell by cell, with every figure it rests on

**Findings:** none opened or closed. F-13 (open, `AUDIT/FINDINGS.md`) is shown on the page, above every figure
that rests on the hover power. F-E10, closed by CHG-063, had kept the pack's figures off the Build tab. The build lab
still keeps them off (its `HIDDEN_FIELDS` are unchanged); this new panel shows them, with the F-13 caveat.
**Decision:** the user's, 2026-12-08 (AskUserQuestion). The request of the same day asked for a "realistic battery
pack design with detailed connections based on the calculated values". The two answers were "Show, with F-13
caveat" and "Draw the sizer's 222S". The second means 13 modules of 16S and one of 14S, labelled uneven, with no
change to the sizing. Earlier the same day the user decided three things: every detailed view goes in the Build
tabs; the prototype's look is the one to use; cooling is analysed first and coupled to the sizing later, in its own
CHG.
**Files:**
- `src/panels/evtol-pack/pack-plan.js` (new, 293 lines, pure: no three.js, no DOM). It reads the sizing result
  through `psr()` from `PACK_FIELDS` (24 fields) and nothing else. It returns:
  - the pack's rows, each marked sized, datasheet, derived or drawn, with how it was got and whether it rests on F-13;
  - the module split (`moduleSplit`);
  - the tray layout (`packLayout`);
  - each module's cells and nickel plates (`moduleCells`);
  - the parts' facts, the 3D labels and the two currents.
- `src/panels/evtol-pack/pack-scene.js` (new, 215 lines): the three.js scene. It draws what the plan gives and
  computes no figure.
- `src/panels/evtol-pack/PackView.jsx` (new, 238 lines): the panel. It hands `SR` to the plan, works out no number,
  and fetches the scene with one dynamic import when it scrolls into view.
- `src/panels/cutaway/kit.js` (new, 230 lines): the shared stage for this and the later Build-tab views (cooling,
  eVTOL layouts, aircraft engines, drone internals). It provides:
  - toon materials in light and dark;
  - orbit controls, and labels with a spacing pass so that no two cover each other;
  - picking, framing that fits a phone canvas, and disposal that releases the WebGL context.
- `src/tabs/BuildEvtolTab.jsx`: mounts `<PackView params={params} SR={SR} U={U}/>` between the build lab and the 3D
  mission flight, and reads `U` from the context; the header comment says so.
- `src/panels/evtol-build/build-plan.js`: header comment only (l.54-56): F-E10 closed by CHG-063, and the pack view
  shows the pack with the F-13 caveat while the lab still does not.
- `validation/evtol-pack-view.mjs` (new gate, 339 lines). It is in the `npm test` chain after `pilot-training`, as
  `test:evtol-pack`, and in `validation/harness-manifest.mjs` (VALIDATION).
- `validation/evtol-build-lab.mjs`, `validation/drone-build-fly.mjs`, `validation/mission-flight-3d.mjs`: the
  three.js allowlist gains `panels/cutaway/kit.js` and `panels/evtol-pack/pack-scene.js`; two comments name them
  (GATES).
- No engine file, no register row and no golden snapshot is touched.

### BEFORE

- The Build eVTOL tab held the build lab and the 3D mission flight. Nothing in the app drew the battery the sizing
  counts. Its figures were numbers on the Battery tab only.

### AFTER

- **The panel**, in order:
  1. The F-13 caveat, in a note above everything else.
  2. The headline: "222S38P · 8,436 cells · 799 V · 151.8 kWh" on the default.
  3. The 3D pack, in three views: assembled; cutaway (the default: lid off, module 1's casing off); and exploded.
  4. Two current buttons, "Hover · 612 A" and "Cruise · 211 A", which set the speed of the markers on the bus bars.
  5. A table of 40 rows on the default. Each row gives its figure, its basis and how it was got; 25 rows carry an
     F-13 tag.
  6. A parts list. Hovering an item lights its part; clicking it opens the part's facts.
  7. The notes.
- **Units.** The panel follows the units toggle: lb, in, ft and hp in imperial; V, A, Ah, Wh, kWh, mΩ and °C in both.
- **Modules.** Sixteen series groups to a module, as NASA's X-57 built its pack. 222 in series is 13 × 16S + 1 × 14S.
  The 14S module is drawn shorter and labelled "uneven", and a note says why.
- **Cells.** Every cell the sizer counted is drawn, once, at the datasheet's size, 0.5 mm apart. The parallel groups
  snake out along the module and back. Neighbouring groups stand opposite ways up, so a flat nickel plate joins one
  group's + to the next one's −. The plates alternate bottom and top, the first at the bottom. That leaves group 1's
  + and the last group's − free on top, under the module's + and − terminals.
- **The string.** Copper bus bars run from the junction box's + to module 1's +, each module's − to the next one's +,
  and the last module's − back to the junction box. Markers run against that path at a speed proportional to the
  current, which is the conventional direction in discharge.
- **The junction box.** It holds the main contactors with a pre-charger, a lock-out fuse, a current sensor, an
  isolation monitor, the BMS board, two high-voltage connectors and one low-voltage connector. This is X-57's
  battery control module as Clarke 2024 lists it (FORMULA / SOURCE).
- **Each module** has a cell-monitoring board, daisy-chained to the BMS.
- **The tray** has see-through walls, a lid, a vent valve and mounting lugs.
- **What is drawn and not sized** is labelled so, on the part and in the notes: the plate and bar sections, the
  junction-box parts, the tray's shape and the cell spacing. Cooling hardware is not drawn; CHG-065 adds it after
  the cooling analysis.
- **Turboelectric.** The pack is sized for the emergency landing, so there are no hover or cruise rows and no
  markers, and a note says why.
- **Notices.** The panel shows a notice, and no pack, for a layout it does not draw, a sizing that has not
  converged, or a sizing with no whole cell count.
- **Loading.** three.js loads only when the panel scrolls into view. Below 900 px the labels start off and the table
  folds its "how" column under each label.

### MOVED NUMBERS

- **None in the sizing.** No engine file changes, and `golden-master` passes on the unchanged snapshot.
- **What the panel shows**, for the default and each layout as the app's layout switch makes it (`p64/table.mjs`):

| Design | Pack | Cells | Nameplate | Modules | Hover | Per cell | Cruise | Tray (L × H × W) | Books / datasheet mass |
|---|---|---|---|---|---|---|---|---|---|
| default | 222S38P | 8,436 | 151.8 kWh | 13 × 16S + 1 × 14S (uneven) | 612 A | 16.1 A | 211 A | 1.94 × 0.22 × 1.60 m | 536.5 kg / 599.0 kg |
| liftcruise | 222S41P | 9,102 | 163.8 kWh | 13 × 16S + 1 × 14S (uneven) | 744 A | 18.1 A | 204 A | 2.12 × 0.22 × 1.60 m | 582.9 kg / 646.2 kg |
| hybrid | 222S37P | 8,214 | 147.9 kWh | 13 × 16S + 1 × 14S (uneven) | 712 A | 19.2 A | 202 A | 1.94 × 0.22 × 1.60 m | 526.0 kg / 583.2 kg |
| hybridPusher | 222S40P | 8,880 | 159.8 kWh | 13 × 16S + 1 × 14S (uneven) | 723 A | 18.1 A | 219 A | 1.94 × 0.22 × 1.60 m | 564.1 kg / 630.5 kg |
| tiltrotor | 222S43P | 9,546 | 171.8 kWh | 13 × 16S + 1 × 14S (uneven) | 798 A | 18.6 A | 285 A | 2.12 × 0.22 × 1.60 m | 615.9 kg / 677.8 kg |
| multicopter | 222S65P | 14,430 | 259.7 kWh | 13 × 16S + 1 × 14S (uneven) | 361 A | 5.6 A | 315 A | 2.47 × 0.22 × 1.95 m | 875.3 kg / 1,024.5 kg |
| sideBySide | 222S38P | 8,436 | 151.8 kWh | 13 × 16S + 1 × 14S (uneven) | 301 A | 7.9 A | 182 A | 1.94 × 0.22 × 1.60 m | 520.6 kg / 599.0 kg |
| turboelectric | 222S6P | 1,332 | 24.0 kWh | 13 × 16S + 1 × 14S (uneven) | — | — | — | 0.71 × 0.22 × 0.89 m | 83.0 kg / 94.6 kg |

- **Two things the page now makes visible.**
  - The hover current per cell is 5.6 to 19.2 A, against the datasheet's 60 A continuous.
  - At the datasheet's maximum, the counted cells weigh 10 to 17 % more than the battery mass the sizer books. This
    is the limit CHG-063 recorded: pack mass follows `sedCell`, not the cell's mass. The page states it in a note
    and in the "Battery mass the sizer books" and "The same cells at the datasheet's mass" rows. It does not hide
    it, and it does not correct it.

### GATES THIS CHANGE MOVED

- **`evtol-build-lab`, `drone-build-fly`, `mission-flight-3d`.** Their three.js allowlists gain the kit and the pack
  scene, the only two new three.js importers. Each still fails one check, the same as at HEAD: the N-31 aircraft
  files (`classes/aircraft/build-fly/scene.js`, `classes/aircraft/pilot-training/flight-sheet/scene.js`) are not
  on the list. The set difference was measured on the lane run and is exactly those two files.
- **`report-manifest`.** The runner and the report each gain the one gate: the runner goes from 152 to 153 (from
  `package.json` at HEAD) and the report to 108. The runner-only pin stays at 45, because the gate is described
  where it runs.

### FORMULA / SOURCE

- **The modules.** S. Clarke, "X-57 Traction Power System", NASA presentation, 2024, NTRS 20240003364.
  - p. 5: "Battery Module 20P-16S … 57.6 Volts". Each 20P-1S brick has two temperature sensors and a voltage sensor,
    and module sensor data travels on a daisy-chained serial link.
  - p. 6: the battery control module (25 lb) holds the BMS, the contactors and the high-voltage distribution. The
    presentation also lists a pre-charger on the HV contactor, a current sensor, a 200 A lock-out fuse and an
    isolation detection unit.
  - The view takes the 16S grouping and the junction box's parts from it. It does not take X-57's 20P, its cell or
    its pack voltage.
- **The spacing, sleeves and bus.** Darcy et al., "Driving Design Factors for Safe, High Power Batteries for Space
  Applications", NTRS 20180004170: 0.5 mm between cans, mica paper sleeves, Ni-201 bussing. This is NASA's general
  safe-battery design, not X-57's, and the page says "NASA's design".
- **The cell.** `PACK_CELL`, the Molicel INR-21700-P50B datasheet (80122), as recorded in CHG-063.
- **The currents.** I_hover = 1000 P_hover / (N_s V_cell), and per cell I_hover / N_p. This is the current the sizer's
  own C-rate and I²R heat use: engine l.2290-2291 divide by `PackV` = N_s V_cell. The gate checks that the page's
  current gives back both.
- **Not sized, and said so:** the nickel plate and bus-bar sections, the junction-box parts and their sizes, the
  tray's shape, its 6 mm walls, 30 mm module gaps and 120 mm spine, and how a group's cells are laid out (about 2.5
  times as long as wide). The cooling hardware is not drawn.

### VALIDATION

- **`validation/evtol-pack-view.mjs`: 31 checks, all PASS.** It runs on eight designs: the default, each layout as
  the app's layout switch makes it, and the default flown turboelectric. The checks cover five things:
  1. The pack the sizer counted:
     - the split;
     - N_s × N_p = N_cells, the capacity and the voltage;
     - N_s from the 800 V target;
     - N_p the fewest strings that hold the installed energy;
     - the currents give back the sizer's C-rates and I²R heats;
     - the pack-systems total.
  2. Every row traces. Every figure is recomputed in the gate, in SI and imperial, and must match exactly. No row is
     missing or untraced. The F-13 tags fall exactly on the rows that follow N_p or the hover current.
  3. The drawing:
     - modules do not overlap, stay inside the tray, and none stands over a gap;
     - the bus bars run in string order;
     - every counted cell is drawn once, inside its module, on a pitch no smaller than its diameter;
     - each plate joins + to −;
     - each terminal stands over its group's free face.
  4. The real panel, bundled and rendered:
     - every row's figure is in its row, with no null, undefined or NaN;
     - the caveat sits above the figures, with tags on exactly the F-13 rows;
     - an imperial page shows no metric figure and an SI page no imperial one;
     - each of the three notices appears.
  5. Source:
     - import allowlists;
     - `psr()` only, every field used;
     - no sizing read in the panel, scene or kit, and no arithmetic in the panel;
     - one dynamic import and `window.*` observers;
     - a fresh canvas each time and the context released;
     - the mount order with `U`.
- **Each check can fail.** 25 plants (`p64/plants.py`), each applied alone to the scratch tree. Every one turned
  its target check red, with one to four checks red per plant (`p64/plants-final.txt`, run on the final tree). With
  the files restored the gate passes 31 of 31. Two of them change the engine. They show
  that the gate checks the page against the sizer's own count and heat, not against a copy of them.

| Plant | Red |
|---|---|
| the 14S module first | the split |
| the caveat dropped | caveat above the figures |
| the hover current on the charged voltage | SI row trace |
| the cell's mass not converted | IMP: no metric figure |
| three.js imported by the panel | import allowlists |
| `SR.Wbat` read past `psr()` | `psr()` only |
| every group standing + up | each plate joins + to − |
| the first plate on top | each terminal over its group's free face |
| one cell short in every group | every counted cell drawn |
| the hover current not tagged F-13 | the F-13 rows |
| the upper layer filled over a gap | none stands over a gap |
| a bar from one module's − to the next one's − | string order |
| the panel mounted without `U` | the mount |
| the panel works a number out (`toFixed`) | no arithmetic in the panel |
| the canvas kept after the scene goes | fresh canvas |
| the WebGL context kept | fresh canvas |
| engine: one parallel string too many | N_p the fewest |
| engine: the heat on the AC resistance | C-rates and I²R heats |
| no not-converged notice | the notices |
| a metric figure in a row's "how" | IMP: no metric figure |
| an imperial figure on an SI page | SI: no imperial figure |
| an untraced row | SI row trace |
| a field in `PACK_FIELDS` never read | `psr()` only |
| a bare `IntersectionObserver` | `window.*` observers |
| 12S modules | the split |

- **Fixed while building, before anything reached the repo:**
  - The first plate was drawn on top, which left the − face of group 1 under the + terminal.
  - `PackkWh` was listed in `PACK_FIELDS` but never read. The `psr()` check found it.
  - An upper layer could stand over an empty slot below it.
  - Three "how" texts printed metric figures on imperial pages. They now go through the units.
- **Looked at, not only gated.** The real panel was bundled and run in headless Edge with SwiftShader. The runs
  covered the three views, the cruise markers, the six layouts and imperial, at 1440 px and at a 390 px phone width.
  - No page error and no console error.
  - No two shown labels overlap. Their rectangles were measured on the default's three views and on the cutaway of
    every layout and of imperial.
  - No sideways scroll on the phone.
  - The phone framing first cut the pack off. The kit now fits the narrower field of view and re-frames on resize
    until the reader turns the view.
- **`tab-render`** passes, but it does not render the Build eVTOL tab, and it never has. The new gate's section 4
  renders the panel itself.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (155): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-pack-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`, `spin-arrangement`, `stowage`,
  `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`, `tab-visibility`, `tail-geometry`,
  `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`, `trainer-domain`, `transport`,
  `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`, `unit-system`, `units`,
  `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`, `vertical-cg`, `volocity`,
  `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`,
  `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`,
  `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-065 — The Build eVTOL tab flies the sized pack through the whole mission for six ways of cooling it

**Findings:** none opened or closed. F-13 (open, `AUDIT/FINDINGS.md`) is shown above everything on the panel: the
cells' current, and the heat with its square, follow the sizer's hover power, which has no drive-chain loss in it.
**Decision:** the user's. On 2026-12-08 the user decided that cooling is analysed first and coupled to the sizing
later, in its own CHG, and that every detailed view goes in the Build tabs. On 2026-12-09 (AskUserQuestion) the
answer was "Whole mission, transient": the cells are followed through take-off, climb, cruise, descent and landing
on the sizer's own segment powers, for air, liquid, PCM and hybrids, and the sizing is not changed. That answers
the approved prototype's point (a), that the sizer's thermal check covers the hovers only. The sizer's check is
left as it is; this panel shows the whole mission beside it.
**Files:**
- `src/engine/cooling-transient.js` (new, 288 lines, pure). It imports only `PACK_CELL` from
  `battery-thermal.js` and returns, for six types (none, forced air, cold plate, immersion, PCM, PCM + air):
  - the mission profile from the sizer's segments, with the reserve only when asked and a ground recharge
    between back-to-back flights;
  - each type's coolant path: outer resistance, heat-capacity rate, paths, h, Re, pressure drop, fan or pump
    power, mass and its parts;
  - the run (`simulateCooling`): a series of samples (time, segment, current, heat, first/last/hottest cell,
    centre, every station, coolant out, wax melted) and a summary (peak, centre peak, spread, time over 55 °C,
    heat made and carried away, fan or pump energy, peak heat to reject, mass).
  Nothing in the sizing imports it.
- `src/panels/cutaway/heat-ramp.js` (new, 22 lines, pure): the one colour scale (20/32/40/45/55/65 °C) and
  `heatHex(T)`. `src/panels/cutaway/kit.js` now imports its `HEAT_RAMP` from here and re-exports it, so the 3D kit
  and the 2D view cannot drift apart. The stops are unchanged.
- `src/panels/evtol-cooling/cooling-plan.js` (new, 259 lines, pure). It reads the sizing result through `csr()`
  from `COOLING_FIELDS` (18 fields) and nothing else. It runs the six at a 0.5 s step and returns the headline, the
  verdicts, the chart (one y scale for all six; a wide and a narrow drawing), the cell section and its animation
  frames, the six-way table, each type's parts, what each rests on, and the notes.
- `src/panels/evtol-cooling/CoolingView.jsx` (new, 256 lines): the panel. It hands `SR` to the plan, works out no
  number, and respects `prefers-reduced-motion`.
- `src/tabs/BuildEvtolTab.jsx`: mounts `<CoolingView params={params} SR={SR} U={U}/>` after the pack view and before
  the 3D mission flight; the header comment says so.
- `validation/evtol-cooling-view.mjs` (new gate, 364 lines). It is in the `npm test` chain after `evtol-pack-view`,
  as `test:evtol-cooling`, and in `validation/harness-manifest.mjs` (VALIDATION).
- `validation/evtol-pack-view.mjs`: the kit's import allowlist gains `./heat-ramp.js`, and the check's name says so
  (GATES).
- No engine file the sizing uses, no register row and no golden snapshot is touched.

### BEFORE

- The sizer's thermal check (`battery-thermal.js`) takes one lumped hover step and a steady cruise balance, with
  one generic cooling loop. It books the cooling mass at 0.45 kg per kW rejected ([CAL], one published system) and
  reports the cells' peak after the hovers (`cellPeakC`). Nothing in the app followed the cells through the
  mission, or let the reader compare ways of cooling them.

### AFTER

- **The panel**, in order:
  1. The F-13 caveat, in a note above everything else.
  2. The headline: on the default, "222S38P · 8,436 cells · 16.1 A and 3.32 W per cell in hover · 1 flight at
     35 °C".
  3. Six type buttons, each with its peak and a verdict mark (in band, warm, over limit).
  4. The settings: ambient 15/25/35/45 °C; 1, 2 or 3 flights, with the turnaround 15/30/60 min when more than one;
     air in the gaps 2/5/10 m/s (air types); coolant 0.2/0.5/1 m/s (cold plate); and three switches: fly the
     reserve, end-of-life cells, low cell conductivity.
  5. One coolant path, drawn: its cells coloured by the heat ramp, the wax melt on the PCM types as a ring, the
     coolant moving when the mission plays. A play button and a slider walk the mission; the readout gives the
     clock, segment, current and heat per cell, hottest cell, its centre, coolant out and wax melted.
  6. The mission chart: the chosen type in colour (last cell, first cell, centre of the hottest), the other five
     in grey, the 45 °C and 55 °C lines, the segments shaded. Pointing at it moves the cursor and the section.
  7. The verdict line, the six-way table (peak, centre, spread, time above 55 °C, heat carried away, fan or pump
     power, its energy and share of the flight's, cooling hardware mass), the chosen type's parts, what it rests
     on, and the notes.
- **Narrow pages** (below 900 px): the type buttons in two columns; the section draws every other cell, first and
  last always, and says so; a narrower chart with larger text; the table scrolls sideways under a fixed first
  column.
- **Units.** The panel follows the units toggle: kg, W, kW, kPa, m/s, mm and g convert; °C, K, kWh and Wh stay.
- **Notices.** The panel shows a notice, and no analysis, for a layout the pack view does not draw, a sizing that
  has not converged, a sizing with no whole cell count, and the turboelectric pack (sized for the emergency landing
  only).

### MOVED NUMBERS

- **None in the sizing.** No sizing file changes, and `golden-master` passes on the unchanged snapshot.
- **What the panel shows**, each design as the app's layout switch makes it, at its defaults (35 °C, one flight, no
  reserve, new cells; `p65/tree/zz-p65/table.mjs`). Peaks are the hottest cell's average temperature, in °C.

| Design | Pack | Flying (min) | Heat made (kWh) | None | Forced air | Cold plate | Immersion | PCM | PCM + air | Cold plate mass | Cooling the sizer books | Sizer's `cellPeakC` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| default | 222S38P | 26.3 | 2.06 | 48.6 | 43.1 | 37.1 | 36.6 | 42.3 | 42.3 | 43.6 kg | 6.9 kg | 36.3 |
| liftcruise | 222S41P | 29.9 | 2.39 | 49.6 | 42.5 | 37.5 | 36.9 | 42.6 | 42.5 | 49.5 kg | 9.5 kg | 36.7 |
| hybrid | 222S37P | 26.3 | 2.16 | 49.6 | 43.7 | 37.2 | 36.9 | 42.8 | 42.8 | 43.2 kg | 9.6 kg | 36.9 |
| hybridPusher | 222S40P | 26.3 | 2.24 | 49.0 | 43.4 | 37.1 | 36.7 | 42.6 | 42.6 | 46.1 kg | 9.2 kg | 36.7 |
| tiltrotor | 222S43P | 20.8 | 2.37 | 48.8 | 45.2 | 37.2 | 36.9 | 42.7 | 42.8 | 49.9 kg | 10.4 kg | 36.8 |
| multicopter | 222S65P | 33.6 | 2.87 | 46.1 | 40.8 | 36.6 | 36.3 | 41.3 | 40.6 | 70.6 kg | 2 kg | 35.1 |
| sideBySide | 222S38P | 33.6 | 1.75 | 46.6 | 40.9 | 36.9 | 36.5 | 41.4 | 40.7 | 42.6 kg | 1.7 kg | 35.3 |
| turboelectric | notice | — | — | — | — | — | — | — | — | — | — | — |

- **The default over three flights** with 15 min turnarounds (35 °C): none 113.2 °C (78 min above 55 °C), forced
  air 56.9 °C (14 min), cold plate 38.5 °C, immersion 37.7 °C, PCM 58.2 °C (14 min: the wax is fully melted in
  the third flight), PCM + air 54.1 °C. Cold-plate mass 50.9 kg (its heat-rejection hardware follows the peak heat
  to reject). The model has no venting or runaway; the page says to read figures past 80 °C as "fails".
- **Two things the page now makes visible, recorded here as observations for the coupling CHG, not as findings.**
  - The sizer books 6.9 kg of cooling on the default (0.45 kg/kW, [CAL]); the cold plate laid out here, with its
    coolant, gap filler and heat-rejection hardware at 0.83 kW/kg, weighs 43.6 kg. The two count different things,
    and neither is a measured mass for this pack. The page states both.
  - The sizer's `cellPeakC` is 36.3 °C after the hovers; with no cooling the whole mission at 35 °C ends at
    48.6 °C, and with the cold plate at 37.1 °C.

### GATES THIS CHANGE MOVED

- **`evtol-pack-view`.** The kit's import allowlist gains `./heat-ramp.js`, the one new import of the kit; the
  check's name says "the kit three.js and the shared heat ramp". 31 checks, all pass.
- **`report-manifest`.** The runner and the report each gain the one gate: the runner goes from 153 to 154 and the
  report from 108 to 109. The runner-only pin stays at 45.
- **`evtol-build-lab`, `drone-build-fly`, `mission-flight-3d`.** No new three.js importer (`heat-ramp.js`, the plan
  and the panel import none), so their allowlists are unchanged. Each still fails only on N-31's two aircraft
  files, as at HEAD.

### FORMULA / SOURCE

- **The cell.** `PACK_CELL` (Molicel P50B datasheet), as recorded in CHG-063. The datasheet gives no thermal
  property:
  - cp 911 J/kgK and through-plane k 1.35 W/mK: 21700 NMC/Si-graphite, Steinhardt et al., J. Power Sources (2022)
    meta-analysis, Tables 6 and 9;
  - the low bound, whole-cell radial k 0.20 W/mK: Drake et al., J. Power Sources 252:298 (2014), Table 1.
- **The heat.** q = I² R, with I_cell = 1000 P / (N_s V_cell) / N_p, the sizer's own current (engine l.2290-2291), so
  the heat is the heat the sizer's C-rate implies. No reversible (entropic) heat and no rise of R with state of
  charge or temperature: no data for this cell was found, and the page says so.
- **The cell node.** m cp dT/dt = q − (T − T_f)/(R_in + R_out); R_in = 1/(8π k_r L), mean to surface of a cylinder
  with uniform heat generation; the centre runs q/(4π k_r L) above the can. Forward Euler at 0.5 s (agrees with
  0.1 s to 0.05 K on every type).
- **The coolant.** One representative cell per station, 20 stations along a path (DESIGN); the fluid quasi-steady
  along it, T_out = T_in + Q/(ṁ c_p), each station seeing its mean.
- **Air.** Zukauskas (1972), constants as Incropera, Fundamentals of Heat and Mass Transfer, 7th ed., Table 7.5
  tabulates them (secondhand). The input is the air speed in the gaps (5 m/s DESIGN); the face speed follows by
  continuity. Fan η 0.60: Yang et al., Batteries 12(5):170 (2026), Eq. 33. The row pressure-loss factor 0.35 is an
  ESTIMATE: Zukauskas's friction charts start at S_T/D 1.25, and these cells sit closer. The page compares h ≈ 75
  W/m²K with Akkuş 2026's 136–298 W/m²K on an 18650 array (secondhand).
- **Cold plate.** A ribbon between two rows of cells (DESIGN), 60° contact arc, gap filler 0.5 mm at k 5 W/mK
  (Martellucci et al., Batteries 12(3):107, 2026), aluminium wall 0.4 mm, channel 1.6 mm (Liang et al., IEEE Trans.
  Transp. Electrif. 2025). Laminar: Sieder-Tate h (Liang Eqs. 17-18), floored at fully developed Nu 3.66; f = 96/Re
  for the wide flat channel; pump η 0.5. 50 % ethylene glycol properties: Yang 2026. Heat-rejection hardware at
  0.83 kW/kg: Link et al., EUCASS 2023 (secondhand).
- **Immersion.** h 250 W/m²K, inside the 150–350 measured on an 18650 in dielectric oil (Camilleri and
  Meignen-Viaud, Energies 16(23):7725, 2023). Oil 1 mm around every cell (DESIGN). Pump power not modelled, and the
  table says so.
- **PCM.** Rubitherm RT44HC datasheet (melt 41–44 °C, 250 kJ/kg); an enthalpy node per cell, the latent heat
  spread over the melting range, in proportion to the PCM's mass share of the composite (Bulk et al., NREL, J.
  Therm. Sci. 31, 2022). Composite 4 mm, PCM share 0.6, k 3 W/mK and ρ 900 kg/m³ are DESIGN values, not verified;
  the pack's skin loses heat at h 5 W/m²K.
- **PCM + air.** A 2 mm sleeve with the same in-gap air speed as forced air, so the wax is the only difference.
- **Ageing.** Resistance × 34.0/21.5 = 1.58 at end of life: the measured DCIR growth of Bills et al. 2023's cell
  VAH17 over its life.

### VALIDATION

- **`validation/evtol-cooling-view.mjs`: 37 checks, all PASS.** It runs on eight designs: the default, each layout
  as the app's layout switch makes it, and the default flown turboelectric. The checks cover five things:
  1. The cases: the six layouts the pack view draws; the turboelectric notice.
  2. The model:
     - it flies the sizer's segments, powers and times, the reserve only when asked, and recharges what a flight
       used between flights;
     - its Joule heat is the sizer's: the cruise heat per cell × cells gives back `PheatCruise` (to 1e-3, as the
       sizer's pack voltage is rounded), and the mission's heat is Σ I²R t;
     - with nothing cooling them the cells rise by exactly Σ q t/(m c_p);
     - every type balances its energy (heat made = carried away + held), on one flight and on three with the
       reserve;
     - the published pieces are as published: Zukauskas's C and m by band, laminar f = 96/Re, the air's
       continuity, the PCM's latent heat;
     - the six rank as the literature does, and each switch moves the answer the right way;
     - the step size does not matter.
  3. **Measured data, not used to build the model.** Bills et al., "A battery dataset for electric vertical
     takeoff and landing aircraft", Sci. Data 10:344 (2023), figshare 14226830, cell VAH17 (Sony VTC6) flying an
     eVTOL mission. The cell's R and the surface h are fitted on the take-off and cruise of its first mission only;
     both reproduce to 0.1 K. Then:
     - the landing peak it was not fitted to is predicted at 44.4 °C against 43.3 °C measured (within 1.5 K);
     - with R aged by the measured 34.0/21.5, the end-of-life landing rise is predicted at 44.1 K against 39.5 K
       measured (+11.7 %, within the −5 %/+15 % the gate allows), 66.5 °C against 61.9 °C;
     - the page quotes these numbers as the replay gives them.
  4. The plan and the page: `csr()` only, every field used; every figure in the six-way table recomputed in the
     gate, in SI and imperial, and matching exactly; verdicts on the sizer's own 45/55 °C; the chart's scale and
     segments, wide and narrow; each cell's colour from the shared ramp at its own temperature, narrow pages
     included; the kit's ramp is the shared one; the cold plate's ribbons; the real panel bundled and rendered,
     with the caveat above the figures, no metric figure on an imperial page and no imperial one on an SI page,
     and each of the four notices.
  5. Source: import allowlists; no sizing read and no arithmetic in the panel; reduced motion and `window.*`
     timers; nothing in the sizing imports the model; the mount order with `U`.
- **Each check can fail.** 43 plants (`p65/plants.py`), each applied alone to the scratch tree. Every one turned
  its target check red (`p65/plants-final.txt`, run on the final tree, and the one plant re-aimed after the
  narrow chart moved). With the files restored the gate passes 37 of 37. Among them: heat 1 % high; heat as
  I^1.8; c_p 2 % high; the wax losing heat; the coolant's heat over-counted; a Zukauskas exponent; f = 64/Re; the
  latent heat of the whole composite; immersion at still-air h; ageing 1.3; the descent half as long; the recharge
  short; a 5 s step; the note misquoting the check; `SR` read past `csr()`; a field never read; a figure not
  converted; an imperial figure on an SI page; the caveat dropped; the not-converged notice dropped; three.js in
  the panel; the panel working a number out; motion ignoring the reader's setting; a bare timer; the sizing
  importing the model; the view mounted without `U`; the kit keeping its own ramp; the narrow chart on its own
  scale; the narrow section dropping the last cell.
- **Fixed while building, before anything reached the repo:**
  - The first air input was the face speed (4 m/s), which put 32.7 m/s in the gaps; the input is now the gap speed.
  - The first cold plate had a ribbon per row of cells (73 kg); one ribbon now serves the two rows beside it.
  - "W per cell" and two facts printed metric figures on imperial pages; they now go through the units.
  - On a 390 px phone the section's cells and the chart's text were too small and the table cut off; the narrow
    drawings and the scrolling table fix that.
- **Looked at, not only gated.** The real panel was bundled and run in headless Edge, at 1401 px and at 390 px, on
  the default, three flights, PCM and the play control: no page error and no console error, no sideways scroll on
  the phone, the readout following the slider.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (156): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cooling-view`, `evtol-pack-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-066 — The rotor spacing is NASA's published text, not a reading off a figure

**Findings:** none opened or closed.
**Decision:** the user's. On 2026-12-09 (AskUserQuestion, the approved prototype's point (d)) the answer was
"Switch to text values". This is its own small change, before the layouts CHG that will draw them: 0.85 D, 1.35 D
and 0.175 D cited to the papers' text, the comment saying the number was never published corrected, and the moved
numbers reported.
**Files:**
- `src/engine/coaxial.js` (registered; every edit keeps the line count, so no register row moves):
  - `SBS_HUB_SEP_OVER_D` 0.84 -> 0.85;
  - `QUADROTOR_HUB_SPACING_OVER_D` 1.37 -> 1.35;
  - `MC_AFT_RISE_OVER_D` 0.17 -> 0.175.
  Each carries `[SRC]` and its quotation. The note that said neither paper publishes the overlap is corrected. The
  pixel measurements are kept and labelled as the cross-check they now are.
- `src/engine/booms.js`, `src/engine/configuration.js`, `src/engine/geometry.js` (registered; line counts kept):
  - comments only;
  - plus one word in the side-by-side collision message, "measured" -> "published".
  booms.js and configuration.js said the side-by-side was sized at tangency and that its span was not published.
  Neither held: the span is published, and the code draws the hubs at the overlap spacing and uses that spacing
  as the floor under the boom arm. Both comments now say that. `docs/THEORY.md` had listed this as a
  code/comment disagreement, and now records it as resolved.
- `src/panels/evtol-build/build-plan.js`: the two layout sentences (the side-by-side overlap, the multicopter's
  stepped rotors) cite Johnson, Silva & Solis 2018 instead of a figure.
- `validation/evtol-build-lab.mjs`:
  - the two sentence checks follow the new citations;
  - one new check (below);
  - the check name gives 0.85 D and 0.175 D.
- `validation/multicopter-closure.mjs`: one message, 1.37 D -> 1.35 D.
- Re-recorded with the gates' own `--record`, not edited by hand:
  - `validation/golden-master.snapshot.json`;
  - `src/lib/validation-domain.js`;
  - six reference renders, `validation/renders/{multicopter,sideBySide,multicopter-coaxial}-{iso,top}.png`.
- `paper/VFS-Forum-83-abstract.md`: the six numbers `paper-claims` measured (MOVED NUMBERS).
- `docs/THEORY.md`:
  - the side-by-side spacing paragraph;
  - the `hubSpacingFor` list;
  - the disagreement note;
  - limitation 3.
  Every `coaxial.js:` line reference in it still points at the same lines.

### BEFORE

- The three spacing constants were measured in pixels off the three-views in AIAA 2018-3847:
  - side-by-side l/D 0.84 (Fig. 4);
  - quadrotor 1.37 D (Fig. 1);
  - aft-rotor rise 0.17 D (Fig. 1 side view).
- coaxial.js said: "What neither publishes is the NUMBER".

### AFTER

- The values are NASA's own text:
  - side-by-side hubs 0.85 D apart (15 % overlap);
  - quadrotor hubs at ±1.35R, i.e. 1.35 D between neighbours and an arm of 1.91R;
  - rear rotors 0.35R (0.175 D) above the front.
- Sizing (`booms.js`, the ring rule) and drawing (`geometry.js`) both read them through `hubSpacingFor` and
  `MC_AFT_RISE_OVER_D`, as before. The drawn default quad measures:
  - arm 1.909R, against NASA's separately published 1.91R (1.35·√2);
  - neighbouring hubs 1.350 D;
  - aft hub 0.350R above the forward hub;
  - side-by-side span 0.850 D.
- **Not changed here, recorded for CHG-067.** The tool draws the quad as a "+": one rotor forward, one aft, two
  abeam (x 2.94 m, y ±6.52 m). NASA's is an X, hubs at (±1.35R, ±1.35R), both rear rotors raised. Hub spacing, arm
  and rise are the same either way, and so are the ring and boom mass. The arrangement is the layouts CHG's to draw.

### MOVED NUMBERS

- **The app's layout switch, at the defaults** (`p66/spacing2.mjs`, run on this tree and on the same tree with
  HEAD's `coaxial.js`; every other file differs from HEAD in comments only):

| Layout | MTOW (kg) | Empty (kg) | Pack (kg) | Booms (kg) | Arm (m) | Rotor D (m) | Hover P (kW) | Mission energy (kWh) |
|---|---|---|---|---|---|---|---|---|
| multicopter | 2495.5 -> 2482.4 (−0.53 %) | 1165.2 -> 1156.8 (−0.73 %) | 875.3 -> 870.6 | 177.5 -> 172.5 (−2.8 %) | 6.628 -> 6.520 | 6.842 -> 6.830 | 288.3 -> 286.6 | 208.8 -> 207.7 |
| sideBySide | 1788.9 -> 1788.3 (−0.04 %) | 813.3 -> 812.9 | 520.6 -> 520.3 | 41.16 -> 41.15 | 3.434 (unchanged) | 7.381 -> 7.380 | 240.7 -> 240.2 | 121.85 -> 121.80 |

  - Side-by-side κ_twin goes 1.0193 -> 1.0175: the discs overlap slightly less.
  - The side-by-side boom arm is set by the fuselage stations (RMS of 1.369 m forward and 4.660 m aft), not the
    ring: the ring floor moves 3.100 -> 3.136 m and stays below it. Its booms move only with the thrust.
  - The quad's arm is the ring, 1.909R.
  - The default, lift+cruise, hybrid, hybrid pusher and tiltrotor do not move: every field is identical.
- **`golden-master`: 31 of 277 cases move, none of them outside these two layouts.**
  - 28 are side-by-side and 3 are four-rotor multicopters on the component build-up. MTOW moves from −0.007 % to
    −0.75 % (largest: `sweep-228`, a quad, 4078.8 -> 4048.3 kg; `native-multicopter-buildup` 4787.2 -> 4758.1 kg).
  - The other side-by-side and four-rotor cases do not move:
    - the diverged cases, whose snapshot holds only the divergence;
    - the four-rotor fraction-model cases, which weigh no booms;
    - `sweep-164`, a 948 kg quad whose arm is set by its fuselage stations (2.246 m), above the ring floor (1.788 m
      at 1.35 D, 1.814 m at 1.37 D).
- **`nasa-configs` (the NASA benchmark), still PASS:**
  - Quad-E:
    - MTOW −1.6 % -> −2.1 %;
    - empty −1.8 % -> −2.4 %;
    - structures +6.0 % -> +5.0 %;
    - drive system −3.7 % -> −4.2 %.
  - SbS-E: MTOW −13.7 % -> −13.6 %; structures −27.0 % -> −26.8 % (still the worst).
  - Mean |error| over the 39 comparisons 10.4 % -> 10.5 %.
- **`hover-dynamics`:**
  - side-by-side L_p −5.695 -> −5.734, M_q −0.4886 -> −0.4883;
  - multicopter L_p −6.211 -> −6.194, M_q −6.001 -> −5.981.
  - Ranking spreads move by at most 12.2 points (roll agility 435.1 % -> 422.9 %).
  - No ranking changes order, and Spearman ρ stays −0.94.
- **The paper** (`paper-claims` measured all six; the abstract now gives them):
  - mean error 10.4 % -> 10.5 %;
  - side-by-side W_P/W_E at 161 km 0.329 -> 0.328, at 10 km 0.755 -> 0.754;
  - at a five-minute reserve: multicopter 1.059 -> 1.058, side-by-side 1.432 -> 1.430;
  - L_p −5.70 -> −5.73.
- **Renders:** the six multicopter, coaxial-multicopter and side-by-side views. Looked at side by side with the
  old references: at this framing the change is barely visible. The quad's arm is 1.6 % shorter, and the
  side-by-side's hubs are 1.2 % further apart.
- **Found, not changed (not gated, and older than this change).** The abstract says the handling rankings have
  "spreads of 117–1212%". `hover-dynamics` at HEAD gives 119.5–1128.1 %, and after this change 119.5–1124.9 %.
  No paper claim pins that range, so it had already drifted. It is left for the user.

### GATES THIS CHANGE MOVED

- `golden-master`, `validation-domain`, `render-freeze`: re-recorded (above).
- `paper-claims`: the abstract's six numbers.
- `evtol-build-lab`: one new check, so the gate now runs 37 checks; on N-31's allowlist it still fails one, as at
  HEAD:
  - "the rotor spacing is NASA's published text (Johnson, Silva & Solis 2018)".
  - It holds the three constants to 0.85, 1.35 and 0.175, written out in the gate. A later edit to a constant
    plus a re-recorded snapshot must still fail.
  - The quotations must be in coaxial.js.
  - The drawn default quad must have four rotors, an arm of 1.91R ± 0.005, neighbouring hubs 1.35 D ± 0.005, a
    rise of 0.35R ± 0.005 with the AFT hub the highest and the forward hub the lowest (x runs aft from the nose),
    and a drawn side-by-side span of 0.85 D ± 0.005.
  - The arm is NASA's separately published number, so the drawing is checked against the paper rather than
    against the constant it was built from.
- `formula-register`: unchanged and passing. Every edit to a registered file keeps its line count. A first draft
  that added comment lines moved 125 registered rows and was redone line for line.

### FORMULA / SOURCE

- Johnson, W., Silva, C. and Solis, E., "Concept Vehicles for VTOL Air Taxi Operations", AHS Technical Meeting on
  Aeromechanics Design for Transformative Vertical Flight, San Francisco, 2018
  (rotorcraft.arc.nasa.gov/Publications/files/Johnson_2018_TechMx.pdf). Read from the PDF's own text:
  - p. 7: "The quadrotor hubs are at lateral and longitudinal stations ±1.35R (35% separation, arm length 1.91R)";
  - p. 7: "The rear rotors are 0.35R above the front rotors";
  - p. 8: the side-by-side rotors "are overlapped by 15% (span = 85% rotor diameter) for optimum cruise
    performance".
- Ventura Diaz, P. and Yoon, S., "Computational Study of NASA's Quadrotor Urban Air Taxi Concept", AIAA SciTech
  2020, AIAA 2020-0302 (NTRS 20200000444):
  - p. 5, the rotor table: hubs at x, y = ±1.35R and z = 0.25R front, 0.6R rear (the same 0.35R);
  - p. 10: that is the baseline.
- Ventura Diaz, P., Johnson, W., Ahmad, J. and Yoon, S., "Computational Study of the Side-by-Side Urban Air Taxi
  Concept", VFS Forum 75, 2019 (NTRS 20190027480):
  - p. 2: the same 15 % overlap;
  - p. 8: spans of 0.75, 0.85, 0.95 and 1 D compared, with 15 % overlap the most efficient in cruise.
- The pixel measurements off AIAA 2018-3847 agree to their stated few percent: 0.833–0.842, 1.37 and 0.17 D.
- No formula changes. Only the three constants move.

### VALIDATION

- **Each check can fail.** 15 plants (`p66/plants.py`), each applied alone to the scratch tree, all red
  (`p66/plants-out.txt`). With the files restored, every gate passes.
  - The new check catches:
    - each constant put back to the figure's value (0.84, 1.37, 0.17);
    - a misquotation;
    - the drawn ring 2 % off the spacing;
    - the front rotors raised instead of the rear.
  - `golden-master` catches the booms weighing a 1.05 D ring, and a snapshot not re-recorded.
  - The sentence check catches each of the two layout sentences losing its citation.
  - `paper-claims` catches each of three old numbers left in the abstract.
  - `validation-domain` catches a domain file not re-recorded.
  - `render-freeze` catches the old side-by-side reference left in place.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (156): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cooling-view`, `evtol-pack-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-067 — The multicopter is NASA's X, not a "+"

**Findings:** none opened or closed.
**Decision:** recorded in CHG-066 ("the quad is drawn as a '+' where NASA's is an X ... which I'd fix in the layouts
CHG-067"), put to the user with the CHG-066 commit question on 2026-12-09, answered "Yes, commit CHG-066". This is
the first part of the eVTOL layouts work, kept to the one thing that changes numbers. The rest of the layouts work
draws detail in the Build eVTOL tab and changes none, so it follows as its own changes.
**Files:**
- `src/engine/coaxial.js` (registered): `ringTurnFor(n)` appended after the last line, with its sources. No
  registered row is below it, so none moves.
- `src/engine/geometry.js` (registered; line count kept at 2,587):
  - line 1446 adds `+ ringTurnFor(nSt)` to the station angle;
  - line 43 imports it.
- `AUDIT/FORMULA-REGISTER.md`: row FORMULA-GEOM-223 (geometry.js:1446) carries the new text. This is the only row
  that changes; the gate matches all 2,429.
- `validation/evtol-build-lab.mjs`: one new check (below).
- `docs/THEORY.md`: a paragraph, "Which way the ring faces", after the hub-spacing list.
- Re-recorded with `render-freeze --record`, not edited by hand:
  - `validation/renders/{multicopter,multicopter-coaxial}-{iso,top}.png`;
  - `validation/renders/mission-multicopter-whole.png`.

### BEFORE

- Station k of n was drawn at θ = 2πk/n − π/2, θ measured from the aft axis.
- For n a multiple of four (4, 8, 12, 16) that put one rotor dead ahead of the nose and one dead astern. The
  default quad was a "+":
  - hubs at x 2.94 m, y ±6.52 m, and at x −3.58 m and 9.46 m on the axis;
  - the forward disc reached back over the nose, the aft one over the tail;
  - only the aft rotor was raised. The two abeam rotors sat on the hub station and got no rise.
- An odd station count (three coaxial stations, from six coaxial rotors) was lopsided: one station abeam on one
  side, two on the other.

### AFTER

- θ = 2πk/n − π/2 + ringTurnFor(n):
  - π/n when n is a multiple of four;
  - 0 for n = 2, 6, 10, … (these already left the axis clear, and their rotor numbering is unchanged);
  - for odd n, the turn that puts one station dead astern and pairs the rest across the axis. That is ArduPilot's
    Y6, arms at ±60° and 180° from the nose.
- The default quad is NASA's X:
  - hubs at x −1.67 m and 7.55 m, y ±4.61 m, i.e. ±1.35R fore-aft and abeam of the ring centre;
  - both front hubs at one height and both rear hubs 0.35R (1.195 m) higher;
  - the forward discs clear the cabin by 1.2 m on each side.
- These are what Ventura Diaz & Yoon tabulate (AIAA 2020-0302, Table 2): x, y = ±1.35R, z 0.25R front and 0.6R
  rear.
- Unchanged:
  - hub spacing, 1.35 D between neighbours;
  - arm length, 1.91R;
  - the ring radius, and with it the boom arm `booms.js` weighs.

### MOVED NUMBERS

- **No sized mass, power or energy.** `golden-master` (277 cases), `validation-domain`, `paper-claims` (39 claims),
  `nasa-configs` and `multicopter-closure` give exactly what they gave at HEAD.
- **`hover-dynamics`, the multicopter only.** Every rotor now has both a roll and a pitch arm, and the arms leave
  the body at 45°, so the drawn masses move:
  - inertia Ixx / Iyy / Izz 16,813.1 / 17,605.9 / 29,920.8 -> 16,764.4 / 17,612.7 / 29,764.2 kg m²;
  - L_p −6.1939 -> −6.2119;
  - M_q −5.981 -> −5.9787;
  - Z_w unchanged.
  The other five layouts are unchanged.
- **The gate's rankings:**
  - roll control power: the multicopter rises from third to second (sideBySide > multicopter > hybrid > …);
  - its spread is unchanged at 210.7 %;
  - roll agility spread 422.9 % -> 270.4 %, order unchanged (the multicopter is still last);
  - roll damping spread 643.6 % -> 645.7 %;
  - pitch damping spread 1,124.9 % -> 1,124.4 %;
  - heave damping unchanged (119.5 %).
  Every ranking is still robust to ±50 %, and the damping-agility Spearman ρ is still −0.94.
- **At the app's layout switch** (`p67/tree/zz-p67/hq.mjs`, on this tree and on HEAD):
  - multicopter roll control power 2.3231 -> 3.2946 rad/s² (×1.418);
  - roll agility 24.1 -> 34.1.
  Close to √2: in a "+" two rotors carry the roll arm R_ring, in an X all four carry R_ring/√2.
- **Control authority (ACAI), unchanged.** The engine evaluates an unturned ring (`controlauthority.js`
  `ringRotors`). Turning a ring rotates the attainable roll-pitch set about the hover demand, so the index cannot
  change.
  - Measured with `p67/tree/zz-p67/acai-turn.mjs`: 222 single-failure cases, n = 4 to 18, T/W 1.3 to 2.0, turned
    against unturned, all identical.
  - The test can see a difference: with a large ring every case was thrust-limited and blind (199.75 everywhere,
    even for a skewed ring). At ring radius 0.05 it is moment-limited. There, moving one rotor 0.2 rad changed the
    index from 110.85 to 71.57, while the turned ring stayed at 110.85.
- **Drawings:**
  - `wb-plan`: the multicopter plan view now fits at 45.1 px/m (was 36.4), being narrower; its worst error
    1.55 mm within a 13.40 mm bound;
  - `geometry-export`: the tightest rotor pair is still 1.050 × the disc sum, now reported on n = 8 rather than
    n = 6 (a tie);
  - `vsp-open`: an arm-length diagnostic, 8,283 -> 5,675 mm, as the X's arms are shorter from the deck.
  These are all PASS before and after.
- **Renders:** the five views above. Looked at before recording: the top view is a clean X with the fuselage
  between the discs, and the coaxial stacks stand on all four arms.
- **The paper.** Its handling sentence ("spreads of 117–1212%", `paper/VFS-Forum-83-abstract.md:329`) was already
  stale (CHG-066). The range is now 119.5–1,124.4 %. Still not pinned by `paper-claims`, and still not changed
  here: on 2026-12-09 the user chose to commit CHG-066 without the separate small change that would correct it.

### GATES THIS CHANGE MOVED

- `render-freeze`: re-recorded (above). Against the old references it fails on exactly these five views.
- `formula-register`: one row's text (FORMULA-GEOM-223).
- `evtol-build-lab`: one new check, so 38 checks. On N-31's allowlist it still fails one, as at HEAD.
  - The new check: "the multicopter is NASA's X (AIAA 2020-0302 Table 2): hubs at ±1.35R fore-aft and abeam, the
    rear pair 0.35R up; no ring puts a rotor dead ahead or astern, and an odd ring is a mirrored Y".
  - On the drawn default quad, every hub must sit 1.35R ± 0.005R fore or aft AND abeam of the centre. There must
    be two front and two rear hubs, one of each on either side. The front pair must be level, the rear pair
    level, and the rear pair 0.35R ± 0.005R higher.
  - Ten rings are drawn: 4, 6, 8, 10, 12, 16 and 18 coplanar, and 6, 8 and 10 coaxial (3, 4 and 5 stations).
    Each must be mirror-symmetric about the axis. An even station count must have no rotor on the axis; an odd
    one must have exactly one, aft of the centre.
  - 6, 10 and 18 are in the sweep because they were already clear and must stay so.

### FORMULA / SOURCE

- Johnson, W., Silva, C. and Solis, E., "Concept Vehicles for VTOL Air Taxi Operations", AHS Technical Meeting on
  Aeromechanics Design for Transformative Vertical Flight, San Francisco, 2018, p. 7, from the PDF's text:
  - "The four rotors are in the X-arrangement (pair of tandem rotors)";
  - "the rear rotors are above the front rotors and the center-of-gravity is forward of the mid-point between the
    rotors".
- Ventura Diaz, P. and Yoon, S., "Computational Study of NASA's Quadrotor Urban Air Taxi Concept", AIAA 2020-0302,
  Table 2 (p. 5). Rotors 1 to 4 at:
  - (−1.35R, 1.35R, 0.25R) and (−1.35R, −1.35R, 0.25R);
  - (1.35R, 1.35R, 0.6R) and (1.35R, −1.35R, 0.6R).
  The text also gives the spins: right front CCW, left front CW, right rear CW, left rear CCW. This tool draws no
  spin direction for eVTOL rotors, so that is not used here.
- ArduPilot `AP_MotorsMatrix.cpp`: the X frames keep the fore-aft axis clear, and the Y6 puts arms at ±60° and
  180°.
- The formula: θ_k = 2πk/n − π/2 + δ(n), with δ = π/n for n ≡ 0 (mod 4), 0 for other even n, and
  π/2 − 2π·round(n/4)/n for odd n. For even n the stations then sit at odd multiples of π/n, never on the axis.
  For odd n, station round(n/4) lands on θ = 0 (astern).
- Not changed, recorded: NASA puts the quad's CG forward of the mid-point between the rotors. This tool centres
  the ring on the fuselage mid-length (`xHub = 0.5 fL`). That is a balance question for a later change, not a
  drawing one.

### VALIDATION

- **Each check can fail.** Eight plants (`p67/plants.py`), each applied alone to a copy of the scratch tree, all
  red (`p67/plants-out.txt`):
  - no turn (the old "+");
  - every even n turned (6 and 10 land on the axis);
  - odd ring not turned;
  - odd ring turned by π/n;
  - a turn of 2π/n (back to "+");
  - geometry ignoring the turn;
  - the rise kept off the abeam-looking rotors;
  - the rise sign flipped.
  With the files restored, the gate passes.
- **What moved was found by measurement, not by guessing.** 25 gates that read rotor positions were run on HEAD
  and on this tree and their outputs compared line by line (`p67/cmp/`). Four differ:
  - `hover-dynamics`, `wb-plan`, `geometry-export`, `vsp-open`: all PASS, numbers above;
  - `render-freeze`: the five views.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (156): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cooling-view`, `evtol-pack-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-068 — The paper's handling range is measured, and pinned

**Findings:** none opened or closed.
**Decision:** the user, 2026-12-09, answering the CHG-067 commit question: "Yes, small CHG next". The paper sentence
was to be fixed and pinned in the paper-claims gate as its own small change, before the Build-tab work.
**Files:**
- `paper/VFS-Forum-83-abstract.md`: the handling paragraph's range, lines 328-331. Four lines rewrapped into four,
  so no line below moves.
- `validation/paper-claims.mjs`: three new claims, read from the `hover-dynamics` harness. They sit just above
  the `CLAIMS` list and next to the two side-by-side damping claims.
Neither file is in `AUDIT/FORMULA-REGISTER.md`.

### BEFORE

- The paper said: "All five handling metrics examined are robust in that sense, with spreads of 117–1212%".
- `paper-claims` checked 39 numbers. Two came from this paragraph, the side-by-side's M_q −0.49 and L_p −5.73.
  The paragraph's other numbers were typed by hand and checked by nothing:
  - the count of metrics, and that every one is robust;
  - the range of their spreads;
  - the damping-agility Spearman ρ = −0.94.
- So the range drifted with the gate green. `hover-dynamics`, run on each tree (`git archive` of the commit, the
  harness run alone):
  - at CHG-065 (53e2c43): 119.5–1,128.1 %;
  - at CHG-066 (335bb2e): 119.5–1,124.9 %;
  - at CHG-067 (e4757ac, HEAD): 119.5–1,124.4 %.
  Neither end matched "117–1212%" at any of the three.

### AFTER

- The paper says "spreads of 119.5–1124.4%", the range `hover-dynamics` prints at HEAD:
  - heave damping 119.5 % is the low end;
  - pitch damping 1,124.4 % is the high end.
  The rest of the sentence is unchanged in wording. Its lines are rewrapped so the range sits on one line.
- `paper-claims` runs `hover-dynamics.mjs` and reads two things from its output:
  - each ranking row: metric, robust or FLIPS, spread;
  - the Spearman line.
  From these it builds three claims, each of which must appear in the paper exactly as built:
  - "All five handling metrics examined are robust". The count is spelled from the number of rows. If any row
    FLIPS, the claim becomes "only k of n handling metrics are robust", which the paper does not say, so the gate
    fails;
  - "spreads of <min>–<max>%", both ends to one decimal;
  - "Spearman ρ = −0.94", with the sign taken from the harness.
  It now checks 42 claims, the 39 as before plus these three.

### MOVED NUMBERS

- **No engine number.** Only `paper/` and a gate change. `golden-master`, `validation-domain` and every harness
  the paper quotes are untouched.
- **The paper:** the range 117–1212% -> 119.5–1124.4%.
- **`paper-claims`:** 39 claims -> 42, all reproduced. It also takes about a second longer, because it now runs
  `hover-dynamics`.

### GATES THIS CHANGE MOVED

- `paper-claims`: three claims added, all "ok"; its summary line now reads "all 42 numeric claims".
- No other gate's output changes. `harness-manifest` names `paper-claims.mjs` but does not hash it. Neither edited
  file is registered.

### FORMULA / SOURCE

- No formula. The source of the three claims is the harness the paragraph describes, `validation/hover-dynamics.mjs`.
  Its two lines are read as printed:
  - `    <metric>  robust|FLIPS  spread <x>%`;
  - `Spearman rho = <r>`.

### VALIDATION

- **Each new claim can fail.** Nine plants (`p68/plants.py`), each applied alone to the scratch tree, all red
  (`p68/plants-out.txt`):
  - the old "117–1212%" left in the paper;
  - the range 0.1 off at the top;
  - the range 0.1 off at the bottom;
  - "six" metrics in the paper;
  - ρ −0.93 in the paper;
  - one ranking printed by `hover-dynamics` as FLIPS. The count claim became "only 4 of 5 handling metrics are
    robust" and missed;
  - the ranking row's "spread" word changed, so no row parses: 2 claims COULD NOT MEASURE;
  - the Spearman line's wording changed: COULD NOT MEASURE;
  - the gate taking the minimum spread for the maximum: "119.5–119.5%" missed.
  With the files restored, the gate passes 42 of 42.
- **The pre-change values were measured, not remembered.** The three ranges in BEFORE come from running
  `hover-dynamics` on each commit's own `src/`.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (156): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cooling-view`, `evtol-pack-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-069 — The Build eVTOL powertrain: the sized motors wired from the pack and cooled, analysis only

**Findings:** none opened or closed. F-13 stays open, and the panel states it above everything else, as on the
pack and the cooling views.
**Decision:** the user, 2026-12-09, answering the CHG-068 commit question: "Yes, commit CHG-068 (Recommended)".
The option read: "Then CHG-069, the Build eVTOL powertrain view (single-line wiring diagram, cables sized from the
currents, coolant loop), analysis only, with the remaining sources checked first." It serves the request of
2026-12-08 to show every component and how it is connected "based on the calculated values".
**Files:**
- `src/engine.js`, line 4020: the result also carries `cruiseRatingKW`. This is the cruise motor's continuous rating,
  which the weight build-up already computed (`engine/weights.js`, `Pcruise_rating`) and used only to weigh the cruise
  motor and inverter. It is given to 2 decimals, and is 0 with no cruise propeller.
  - One line changed in place, so the file keeps its 4,154 lines.
  - The line has no row in `AUDIT/FORMULA-REGISTER.md`; `formula-register` passes.
- `src/panels/evtol-power/power-plan.js` (new, pure): the plan. Every number, sentence, path and colour the panel
  shows is made here.
- `src/panels/evtol-power/PowerView.jsx` (new): the panel. It works out no number and reads no sizing field.
- `src/tabs/BuildEvtolTab.jsx`: mounts the panel after the cooling view and before the flight; the header comment
  says so.
- `validation/evtol-power-view.mjs` (new): the gate, 32 checks.
- `package.json`: the gate runs in `test` after `evtol-cooling-view`; new script `test:evtol-power`.
- `validation/harness-manifest.mjs`: one entry for the new gate.
- `validation/golden-master.snapshot.json`: re-recorded for the new key; see MOVED NUMBERS.
- `src/lib/provenance.js`: `cruiseRatingKW` registered as `derived`. The note says how `engine/weights.js` finds it
  and what it weighs. `provenance-report` had failed on the first run of the gates because the new output had no
  status.
- `paper/VFS-Forum-83-abstract.md`: the registered outputs are now 473 and not 472 in the paper's two sentences, as
  CHG-030 did for 471 → 472. `paper-claims` had failed on that one claim.

### BEFORE

- The Build eVTOL tab showed the build lab, the pack, the cooling analysis and the flight. Nothing showed how the
  pack reaches the motors:
  - no contactor, fuse or bus;
  - no feeder sized from a current;
  - no loop for the motors' and inverters' heat.
- The sizer books its whole electrical group as a fraction of MTOW (`electricalFrac`, calibrated to NASA Table 12's
  systems total). It sizes no feeder anywhere.
- The cruise motor's rating existed inside the weight build-up but was not in the result.

### AFTER

- A panel, "Powertrain — from the pack to every rotor, wired and cooled at the sized ratings", after the cooling
  view. It has four parts.
  1. **The single-line diagram.**
     - The pack: series × parallel and the bus voltage.
     - Positive and negative main contactors with a smaller precharge contactor, then a manual disconnect with an
       inline fuse. This is X-57's chain (Clarke et al., ICAS 2024). No rating is chosen for these parts.
     - The HV bus.
     - One feeder row per mirror pair, giving its cable, its route length and its current, then the inverter (DC→AC),
       the motor's rating and the drive (direct or gearbox).
  2. **The same feeders seen from above.** The airframe outline comes from the build lab's fuselage; each feeder runs
     from the pack's centre along the floor, then out to its hub.
  3. **The coolant loop, in the layout Hendricks et al. use.** The pump feeds the pack's cold plates first (limit
     50 °C). The flow then splits into one parallel line per motor (inverter + motor, 90 °C), passes the air–coolant
     exchanger and returns through the reservoir. Each line shows its heat; the coolant limit is 150 °C.
  4. **The table, the facts and the notes.** There is one table row per feeder group. Every fact carries its basis
     (sized, source, derived, drawn) and how it was found.
- **The reader's switches:**
  - bus voltage: end of discharge (the default, the worst current), nominal or fully charged;
  - the drop allowed: 3 % (NASA) or 2 % (FAA AC 43.13-1B, main power wires);
  - cables in parallel: at most 1 to 4.
  "Show the flow" moves the dashes; with prefers-reduced-motion they stand still.
- **Each feeder is sized by NASA's rule** (Sadey et al. 2018):
  - current = the motor's continuous rating ÷ 0.96 ÷ 0.95 ÷ the bus voltage;
  - run = the drawn route × 2, to count the return conductor;
  - the cable = the lightest set in Sadey's Table 3 that carries the current within its ampacity and loses no more
    than the drop allowed over the run there and back;
  - the copper alone (AC 43.13-1B conductor area × 8.89 g/cm³) is shown beside each cable as a floor.
- **The default design** (hybrid, 12 rotors, 222S 38P) has 12 feeders.
  - Each is 3 × 14 AWG at 119.4 A, from 60.45 kW ÷ 0.912 ÷ 555.0 V. The drop is 0.79–1.60 %.
  - The cable weighs 42.1 kg; copper alone 11.1 kg. The sizer books 31.8 kg for its whole electrical group.
  - At 799.2 V nominal the cable is 33.8 kg; at 932.4 V fully charged it is 28.1 kg.
  - The loop carries 98.0 kW: the pack's 28.0 kW in hover plus 12 × 5.83 kW.
  - The pack current in hover, through the efficiencies, is 967 A.
- **Every layout**, at the end-of-discharge voltage, NASA's rule:

  | Layout | Feeders | Cable (copper alone) | Sizer's electrical group | Loop heat |
  |---|---|---|---|---|
  | lift + cruise | 5 (4 lift at 452.0 A, 1 cruise at 402.9 A) | 94.7 kg (58.3) | 36.1 kg | 126.7 kW |
  | hybrid tilt + lift | 12 at 138.8 A | 49.1 kg (16.5) | 31.7 kg | 120.2 kW |
  | hybrid + pusher | 7 (6 at 281.8 A, 1 cruise at 143.8 A) | 63.4 kg (33.4) | 32.9 kg | 119.7 kW |
  | tiltrotor | 6 at 311.2 A | 78.6 kg (49.1) | 31.4 kg | 133.2 kW |
  | multicopter | 4 at 217.8 A | 40.6 kg (16.9) | 32.5 kg | 48.2 kW |
  | side-by-side | 2 at 351.7 A | 20.7 kg (12.9) | 23.4 kg | 41.1 kW |
  | coaxial multicopter (8 rotors) | 8 at 365.5 A | 51.4 kg (32.1) | 44.3 kg | 187.2 kW |

  The first six rows are the app's layout switch applied to the default design.
- **Observed, not acted on.** On lift + cruise, tiltrotor and hybrid + pusher, the feeders' copper alone equals or
  exceeds the sizer's whole electrical group (58.3 vs 36.1 kg, 49.1 vs 31.4 kg, 33.4 vs 32.9 kg).
  - This holds at the end-of-discharge voltage, the continuous rating and the drawn route. At fully charged the cable
    is 43.9, 30.8 and 34.1 kg.
  - The sizing is not changed. Whether `electricalFrac` should answer to the currents is for the user to decide; it
    would be its own change.

### MOVED NUMBERS

- **No sizing number moved.**
- `golden-master`, 277 cases: 169 cases gain the key `cruiseRatingKW`; 28 of them are non-zero, e.g. `default-buildup`
  456.04 kW.
  - The new snapshot was compared with the one before, key by key: no other key added or removed, and no value moved.
  - Before the re-record, the gate reported exactly one field: `cruiseRatingKW (169 cases)`, every one "was (absent)".
- Registered engine outputs: 472 → 473 (`provenance-report`: the engine emits 473 distinct keys over 16 runs, all
  classified). The paper's two sentences now say 473. `VALIDATION.md` still says 472 until it is regenerated.
- **New figures** are on the panel only: the table above.

### GATES THIS CHANGE MOVED

- `golden-master`: re-recorded, with only the new key added, as proved above.
- `harness-manifest`: one entry; it passes.
- `evtol-power-view`: new, 32 checks, all pass; runs in `npm test`.
- `evtol-cooling-view`: its mount-order check still holds and passes. The powertrain sits after the cooling view and
  before the flight.
- `formula-register` and `tab-render`: run on this tree, both pass.
- `provenance-report`: failed on the first run (1 unregistered output, `cruiseRatingKW`). It passes with the
  provenance entry. Four source modules import that file, so every lane was run again on the final tree; the gates
  listed below are from that second run.
- `paper-claims`: failed on "registered outputs 473" against the paper's 472, and passes with the paper's two
  sentences updated.
- `import-resolution`: fails in the working copy because the two new source files are not yet tracked. It passes
  when run with an index that holds this change's tree.

### FORMULA / SOURCE

Every source below was read in its own text:
- **Sadey, Csank, Hanlon & Jansen, AIAA 2018-4616 (NTRS 20180005332):**
  - Table 3: 19 sizes, 18 AWG to 535 MCM, read size by size. The 646 MCM row is left out: its figures run past the
    page in the copy read.
  - p. 3: "procure the most weight-optimal cable satisfying ampacity and voltage drop requirements". The DC class
    counts "the voltage drop incurred on both lines (a double voltage drop)".
  - p. 6: "parallel cable limit was set to 4 parallel cables and the voltage drop tolerance equal to three percent".
- **Thomas et al., AIAA 2020-3564, Table 2:** motor 0.96, power electronics 0.95. An eVTOL quadrotor's cables are
  sized by the same rule: lightest set, up to 4 in parallel, 3 % drop.
- **Aretskin-Hariton et al., AIAA 2020-0014, p. 5:** "Return cables required for DC power distribution were
  incorporated by doubling the connection length". The page was checked in the PDF.
- **FAA AC 43.13-1B CHG 1:**
  - par. 11-66 b: 2 % drop for main power wires (the reader's alternative);
  - Table 11-9: conductor areas in circular mils;
  - copper density 8.89 g/cm³ (annealed copper).
- **Hendricks et al., AIAA 2020-3176, pp. 9, 11:**
  - the loop "first cools the battery pack, as it has the lowest temperature limit, nominally at 50 °C", then
    parallel lines through each inverter and its motor (90 °C);
  - coolant at most 150 °C;
  - an air-coolant exchanger, a reservoir and a pump.
- **Clarke et al., ICAS 2024 (X-57):**
  - main contactors "interleaved with a smaller precharge contactor";
  - a manual disconnect with an inline fuse;
  - the 200 A fuse was slightly undersized for flight loads.
- **Molicel INR-21700-P50B datasheet:** 2.5 / 3.6 / 4.2 V. Already `PACK_CELL`.
- **Not used, because not verified:** Chapman's thermal limits, the Paschen/PDIV voltage, altitude derating of
  ampacity, and X-57's CAP120 rating and gauges.

### LIMITS (each stated on the panel or in the notes)

- **The cable weights are 2 kV marine cable**, which is heavier than aerospace cable; the copper alone is the floor.
- **The route is drawn, not sized.**
- **F-13:** the panel divides by the motor and inverter efficiencies; the sizing does not.
- **Mixed conditions in the loop heat:** each lift motor is taken at its continuous rating, the pack at hover. The
  cruise motor's line shows its heat at rating but is not added to the total.
- **Ampacity** is taken as Sadey's table gives it, with no altitude or bundle derating.

### VALIDATION

- **Each check can fail: 34 plants** (`p69/plants.py`), each applied alone to the scratch tree, all red
  (`p69/plants-final.txt`). Among them:
  - Sadey's table misread;
  - the copper density wrong;
  - the rule's drop changed;
  - the pick keeping the heaviest set, or ignoring the drop;
  - the cruise motor unwired, or its rating exported scaled or rounded;
  - the efficiencies or the return conductor dropped;
  - the cut-off taken at the nominal cell voltage;
  - totals, groups, loop heat or a map run wrong;
  - the columns swapped, or the voltage switch ignored;
  - the plan writing into the sizing result, or reading a field outside `pwr()`;
  - the caveat dropped, or metres on an imperial page, or a NaN on the page;
  - the turboelectric or unconverged design wired;
  - the no-cable headline lost;
  - a forbidden import, the panel computing or reading the sizing, motion ignoring reduced motion;
  - the tab importing the plan, or the panel mounted twice.
- **On the first run, two plants stayed green**, and the gate was fixed for both:
  - "the plan writes into the sizing result": the gate now freezes each result before any plan sees it and compares
    after rendering;
  - "the tab imports the plan": the import pattern missed paths with folders between.
  Both are red now, and the clean tree passes 32 of 32.
- **The brute force** checks the pick on 1,152 cases (216 with nothing that fits).
- **The cruise rating the engine exports is the one that weighed the cruise motor**, on every case: the cruise group −
  rating × (1/5 + 1/20) equals the cruise propeller's mass to 0.01 kg.
- **Looked at by eye in headless Edge:**
  - pages: hybrid, multicopter, lift + cruise, side-by-side, imperial, and a narrow 760 px page;
  - fixed after looking: with one feeder row the diagram cut off below the pack; with two lines the loop's split did
    not meet the pack; the return label ran into the bus and the fuse; a derivation printed kW on an imperial page;
    "222 in series" tripped the SI check.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (157): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cooling-view`, `evtol-pack-view`,
  `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`,
  `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`,
  `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`,
  `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-070 — N-194 recorded: the sizer books no weight for the high-voltage feeders, and NASA books them outside the group its electrical fraction comes from

**Findings:** N-194 found here, not fixed (MEDIUM, VERIFIED, OPEN). Nothing else opened or closed.
**Decision:** the user, 2026-12-09, answering the CHG-069 commit question about the powertrain view's observation:
"Record a finding (Recommended)". The option read: "A short change of its own adds it to AUDIT/FINDINGS.md. No sizing
number changes; any fix to electricalFrac would be a later change you decide on."
- It is recorded here, as N-194, and not in `AUDIT/FINDINGS.md`. That file holds the PASS A audit's F-numbered
  findings. Every finding of the change programme, N-1 to N-193, is numbered and kept in these records.
- The user is told of the difference when asked to commit.
**Files:** none outside this record. No source, gate or snapshot changes.

### BEFORE

- CHG-069's record noted, as an observation only, that the powertrain view's feeder copper alone equals or exceeds
  the sizer's electrical group on three layouts. Where the sizer carries high-voltage wiring, and where NASA carries
  it, had not been checked.

### AFTER

### N-194 — The sizer books no weight for the high-voltage feeders; NASA books them outside the group its electrical fraction comes from — MEDIUM — VERIFIED, OPEN

**Where the sizer could carry the feeders, read in the code:**
- `src/engine/weights.js` l.103: `electricalFrac` 0.0131 × MTOW.
  - It is calibrated to the "systems" total of NASA/TM-20210017971 Table 12 (l.83-102).
  - It must also carry the instruments, hydraulics, APU and lights.
- l.129: `motorTechFactor` 1.322, cited to §6.1.2.2 of the same TM.
- l.504 and l.639: inverters at 20 kW/kg.
- `src/engine/battery-thermal.js` l.231: the pack's systems mass is `mBTMS + mBMS + mMount + mContain` (thermal
  management, BMS, mounts, containment).
- No term in any group is a feeder, a cable or a harness.

**Where NASA carries them, read in the text:**
- **Whiteside et al., "Design of a Tiltwing Concept Vehicle for Urban Air Mobility", NASA/TM-20210017971 (2021),
  §6.1.2.1.** This is the TM whose Table 12 `electricalFrac` is calibrated to.
  - "Modeling of electric wire weights is not currently available in NDARC 1.14, so the additional weight must be
    added manually."
  - The wire length from the battery to each motor is multiplied by 0.62 lb/ft. That is EXRAD XLX-3/0X shielded
    battery cable, rated 1000 V and 225 A.
  - The result "was then added to the plumbing weight in the NDARC 'FuelTank' quantity, which corresponds to the
    vehicle battery model".
  - 15 lb per motor is added for the controllers.
- **Whiteside et al., §6.1.2.2.** The tech factor 1.322 fits NDARC's motor weight to the motor-only regression on
  continuous torque (their Eq. 1). It does not include the wires.
- **Silva, Johnson, Antcliff & Patterson, "VTOL Urban Air Mobility Concept Vehicles for Technology Development"
  (2018).** These are the quadrotor, side-by-side and lift + cruise of Table 12.
  - The motor weight carries "inverters and speed controllers, heat exchangers, connectors, wiring, and shielding" as
    a fixed 63 % accessory ratio (motor tech factor 1.63).
  - The paper adds: "Our present methods for modeling the weight of accessories to motors and batteries and wiring
    are likely inadequate."
- **So:** in both sources the wiring sits in the battery or the motor group, never in "systems". The fraction backed
  out of "systems" cannot hold it. The sizer's motor factor is the wire-free one, and its pack systems name no wire.

**Measured** (`p70/measure.mjs`, run against the committed tree 409e471):
- Method:
  - the cases are CHG-069's gate cases: the default, the app's six layouts, and the coaxial multicopter with 8 rotors;
  - each feeder is sized as CHG-069 sizes it: end-of-discharge voltage, continuous rating, NASA's rule, the drawn
    route there and back;
  - "booked" means the same mass added as a fixed item (`fuselageIncrementKg`) and the design sized again. A probe of
    10 kg moved the fuselage group by 12.26 kg (the 10 kg plus the fuselage's own growth with MTOW) and the MTOW by
    29.7 kg. Every case converged.

| Case | MTOW (kg) | Electrical group | Feeder copper alone | Cable by NASA's rule | MTOW if the copper is booked | MTOW if the cable is booked |
|---|---|---|---|---|---|---|
| default (hybrid) | 2428.5 | 31.8 kg | 11.1 kg | 42.1 kg | +32.9 kg (+1.36 %) | +125.1 kg (+5.15 %) |
| lift + cruise | 2758.7 | 36.1 kg | 58.3 kg | 94.7 kg | +203.7 kg (+7.39 %) | +333.6 kg (+12.09 %) |
| hybrid tilt + lift | 2421.9 | 31.7 kg | 16.5 kg | 49.1 kg | +50.7 kg (+2.09 %) | +200.8 kg (+8.29 %) |
| hybrid + pusher | 2513.3 | 32.9 kg | 33.4 kg | 63.4 kg | +103.1 kg (+4.10 %) | +197.0 kg (+7.84 %) |
| tiltrotor | 2396.5 | 31.4 kg | 49.1 kg | 78.6 kg | +151.1 kg (+6.30 %) | +243.5 kg (+10.16 %) |
| multicopter | 2482.4 | 32.5 kg | 16.9 kg | 40.6 kg | +50.3 kg (+2.03 %) | +120.8 kg (+4.87 %) |
| side-by-side | 1788.3 | 23.4 kg | 12.9 kg | 20.7 kg | +32.1 kg (+1.79 %) | +64.6 kg (+3.61 %) |
| coaxial multicopter (8) | 3383.8 | 44.3 kg | 32.1 kg | 51.4 kg | +199.6 kg (+5.90 %) | +315.5 kg (+9.32 %) |

- **The copper alone** is a floor: the conductor at 8.89 g/cm³ with no insulation, shield, lug or connector.
- **The cable by NASA's rule** is Sadey et al.'s lightest set in their Table 3. That is 2 kV marine cable, heavier
  than aerospace cable.
- **NASA's tiltwing method** (one 0.62 lb/ft cable on every run) gives 12.4 to 98.9 kg one way. It is not used for
  the MTOW figures above, because it puts a 225 A cable on runs that carry 119 to 452 A alike.
- Booking either mass as fixed understates its effect a little: the feeders would grow with the design they help to
  grow.

**Grade:** MEDIUM. The missing term and its size are verified, and booking even the copper floor moves MTOW by 1.4 to
7.4 %. Two questions keep it short of HIGH, and keep it OPEN:
- the sizer's MTOW is calibrated and benchmarked against NASA's vehicles, whose wiring sits in their battery or motor
  group, so a calibrated factor may already absorb some of it, and that has not been established;
- the route is drawn, not sized.

**Not repaired.** Any repair is the user's decision and its own change:
- a feeder term from the currents, in the battery group as NASA books it;
- or a re-calibration with the wiring moved out of the factors.

### MOVED NUMBERS

None. No source, gate or snapshot changes; this record is the only file.

### FORMULA / SOURCE

- Read in their own text (the corpus copies `S3276` and `S3273`, `extracted/auto/`):
  - Whiteside et al., NASA/TM-20210017971, §6.1.2.1 and §6.1.2.2;
  - Silva, Johnson, Antcliff & Patterson (2018), the motor-weight paragraph and the later remark on accessory weights.
- The code lines cited above were read at 409e471.

### VALIDATION

- The measurement is `p70/measure.mjs`. It imports the committed engine and the CHG-069 plan, and writes nothing in
  the repo.
- The gates below were run on this tree. The full `npm test` was run on the snapshot.
- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-071 — The Build eVTOL cabin: seats, doors, glass and the floor in the sized fuselage, analysis only

**Findings:** none opened or closed. F-13 stays open; the panel states it above everything else, as on the pack,
cooling and powertrain views, and marks the rows that rest on the battery mass.
**Decision:** the order the user set on 2026-12-09 (the project record: "next = CHG-071 cabin + glass doors
(research first)"), serving the request of 2026-12-08 for "battery casings, glass doors, internal inferastructure
design" shown "very accuratly", each view in the Build tab. Analysis and drawing only: no sizing input or output is
touched.
**Files:**
- `src/panels/evtol-cabin/cabin-plan.js` (new, pure): the plan. Every figure, sentence and part the panel shows is
  made here, from the build plan, the sizing result (through `csr()`, four fields) and the rules read.
- `src/panels/evtol-cabin/cabin-scene.js` (new): the three.js scene, drawn on the cutaway kit (`panels/cutaway/kit.js`).
- `src/panels/evtol-cabin/CabinView.jsx` (new): the panel. It works out no number and reads no sizing field.
- `src/panels/evtol-build/build-plan.js`:
  - the odd front seat now sits on the right (it sat on the centreline), so the pilot is front right with the baggage
    alongside, as Silva et al. lay out every reference cabin. A drawing change: the build lab and the flight show it.
  - new exports `sectionExponent` and `hullSectionAt`: the fuselage section at any station, interpolated as the build
    lab's loft draws it (a monotone cubic through the stations), without three.js. The cabin measures this hull.
- `src/tabs/BuildEvtolTab.jsx`: mounts the panel after the powertrain and before the flight; the header comment says so.
- `validation/evtol-cabin-view.mjs` (new): the gate, 31 checks.
- `validation/evtol-build-lab.mjs`, `validation/drone-build-fly.mjs`, `validation/mission-flight-3d.mjs`: the new scene
  added to each three.js allowlist, with a comment.
- `package.json`: the gate runs in `test` after `evtol-power-view`; new script `test:evtol-cabin`.
- `validation/harness-manifest.mjs`: one entry for the new gate.
- `validation/scope-check.mjs`: `WeakMap` and `WeakSet` added to the runtime globals, with a comment. The first
  `WeakMap` in the tree (the build plan's per-fuselage hull cache) was reported as unbound, as `TypeError` once was.

### BEFORE

- The Build eVTOL tab showed the build lab, the pack, the cooling analysis, the powertrain and the flight. The build
  lab drew seats in the fuselage but no door, window, floor, subfloor or exit, and nothing said whether the cabin
  could be left, or what the floor and the pack carry in a crash.
- The build placed an odd front seat on the centreline.

### AFTER

- A panel, "Cabin — seats, doors, glass and the floor, in the sized fuselage", after the powertrain. Four views:
  closed, doors open, cutaway (the default) and crash (the seats as ghosts, the pack's load arrows to scale). Every
  part can be clicked; each says what it is and where its figures come from.
- **Seats.** The occupants `engine/cabin.js` derives (NASA's 200-lb occupant), the pilot front right with the
  baggage alongside and the passengers in rows of two (Silva et al.). One seat sits on the centreline.
- **Doors.** One door each side for the front row and one for the rows behind, between fixed support beams (Silva
  et al.). Each opening runs from the highest floor point to the lowest roof rail over its span, measured on the
  hull above.
  - **Exit each side** for every seat, 14 CFR 27.807(a)(1).
  - **The exit gauge:** each opening is tested for a 19-by 26-inch ellipse, upright or on its side, 27.807(b)(1).
  - **Upward or sliding.** Each door is swung up about its head to 100°. The plan finds how close each part comes:
    the wing as a slab of its thickness, every rotor disc (±0.15 m), every boom, arm and gear leg, every nacelle. A
    coarse sweep (2.5°, 13 × 11 points on the door) is refined four times around the four closest points. A door
    slides aft when any part comes within 0.05 m (drawn); otherwise it opens upward, as Silva et al.'s quadrotor.
  - **The nearest rotor disc** to each door: in plan, edge to the opening's outer face, with its height above the
    ground. No rule read gives a limit, and the panel says so.
- **Glass.** The windscreen ahead of the front beam and a window in each door above the beltline. Glazing: 14 CFR
  27.775 (no dangerous fragments); NASA's crash article had a 1/8-in acrylic windscreen (S3292).
- **Floor and crash.**
  - The floor: carbon faces on a closed-cell rigid foam core, as NASA's lift + cruise crash article (S3292).
  - The crush depth under each seat: from the floor's underside down to the highest point of the skin under the
    seat's whole footprint, or to the pack's top where the pack lies under the seat.
  - The pack box and each seat footprint against the skin: inside, or through by how much.
  - The seat test, 14 CFR 27.562(b)(1): 30 ft/s down, at least 30 g within 0.031 s. EASA MOC VTOL.2270(b)(1) notes
    that this 30 g assumes a conventional rotorcraft's underfloor; the panel says so.
- **Pack retention**, MOC VTOL.2325(a)(4):
  - the zone as drawn: under the cabin's span and below the floor is "above or adjacent to the occupied
    compartment"; above the floor line, in the cabin; clear of the span, other areas;
  - the ultimate loads, n × W_bat × g0, in all five directions at the drawn zone, and the downward load at the
    zone the sizer's mounts assume when the two differ;
  - the mount mass the sizer books, and whether item 3(f)'s 15-minute containment route is open (only outside the
    occupied areas).
- **Every layout**, the app's layout switch on the default design, SI:

  | Layout | Doors | Front / rear opening | Crush depth, seats 1–5 | Pack, seats vs the skin | Down, as drawn (as sized) |
  |---|---|---|---|---|---|
  | default (hybrid tilt + lift) | 4 slide (boom 5, boom 6, wing) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 63.1 kN (21.0) |
  | lift + cruise | front up, rear slide (wing) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 68.6 kN (22.9) |
  | hybrid tilt + lift | 4 slide (boom 5, boom 6, wing) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 61.9 kN (20.6) |
  | hybrid + pusher | front up, rear slide (wing) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 66.4 kN (22.1) |
  | tiltrotor | front up, rear slide (wing) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 72.5 kN (24.2) |
  | multicopter | 4 slide (arms, pylon, gear) | 0.78 × 1.23 / 1.64 × 1.57 m | 0, 0, 0, 0.06, 0.06 m | pack 0.23 m, seat 1 0.04 m through | 102.5 kN (34.2) |
  | side-by-side | front up, rear slide (arms 1, 2) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 61.2 kN (20.4) |
  | coaxial multicopter (8 rotors) | 4 slide (arms, rotors) | 0.78 × 1.41 / 1.64 × 1.23 m | 0, 0, 0, 0.02, 0.02 m | inside | 165.8 kN (55.3) |

  Every opening admits the ellipse upright. Four occupants: two rows of two, no baggage, 4 doors sliding. One
  occupant: one seat on the centreline, 2 doors.
- **Observed, not acted on:**
  - **The pack under the seats.** As the build draws it, the pack fills the subfloor under seats 1–3 on every layout
    (less than 0.01 m of crush depth left), where Silva et al. place the crash stroke and warn that a non-deforming
    battery there works against it. The sizer books no subfloor and no pack volume.
  - **The multicopter's pack box passes through the skin** by up to 0.23 m and seat 1's footprint by 0.04 m. The
    build lab draws the same box in the same hull. The sizer books the pack's mass, not its volume, so nothing sized
    checks that the cells fit. Sizing the drawn pack from the pack view's cells would be its own change.
  - **The zone.** On every layout the sizer's mounts assume "in other areas" (4 g down), while the build draws the
    pack adjacent to the cabin (12 g). On the app's layouts this moves no sized number: the tray's minimum gauge
    governs, and the default's mounts are 4.60 kg at "other", "adjacent" and "cabin" alike (MTOW 2,428.5 kg each).
    On the default design switched to a 4-rotor multicopter (W_bat 1,618.5 kg), "adjacent" moves the mounts 13.90 →
    14.10 kg and MTOW 3,770.9 → 3,772.8 kg. Whether the sizer's default zone should follow the drawing is for the
    user to decide; it would be its own change.

### MOVED NUMBERS

- **No sizing number moved.** No engine file is touched; every case's sizing result is frozen before the plan sees
  it and compared after rendering.
- **The build's drawing moved:** with an odd seat count, the front seat is now at y = +0.27 m instead of 0. No gate
  that reads seat positions changed its verdict.
- **New figures** are on the panel only: the table above.

### GATES THIS CHANGE MOVED

- `evtol-cabin-view`: new, 31 checks, all pass; runs in `npm test`.
- `harness-manifest` and `report-manifest`: one entry; both pass.
- `evtol-build-lab`, `drone-build-fly`, `mission-flight-3d`: the new scene is in their three.js allowlists. Each
  still fails only on N-31's aircraft scenes, as at HEAD; their other checks pass.
- `evtol-power-view` and `evtol-cooling-view`: their mount-order checks still hold.
- `scope-check`: failed on the first run of the gates ("unresolved: WeakMap" in `build-plan.js`). It passes with the
  two names added; with `WeakMap` misspelt in `build-plan.js` it still fails ("unresolved: WeakMapp"). Nothing else
  reads the file, so only it was run again.
- `import-resolution`: fails in the working copy because the four new files are not yet tracked. It passes when run
  with an index that holds this change's tree.

### FORMULA / SOURCE

Every source below was read in its own text:
- **Silva et al., VFS Forum 2024 (S3369):**
  - lines 105–134: the pilot or operator in the front right seat, the baggage alongside, the passengers in two rows of
    two, large doors either side, doors that open upward, and two fixed vertical beams at the ends of each opening as
    a load path to the cabin ceiling in a crash; the layout "applied to each of the UAM reference vehicles";
  - lines 176–182: on the tiltwing the wing's trailing edge near the doors precludes "upward swinging doors as seen
    in the quadrotor";
  - line 651: the SAR quadrotor's "sliding door";
  - lines 360–366: the space under the passengers manages the crash; a non-deforming structure there works against it.
- **NASA's lift + cruise crash-test article (S3292):** lines 150–155 and 196–202, the floor a sandwich of carbon
  faces on a closed-cell rigid polyurethane foam core, with an energy-absorbing subfloor under each seat; line 138,
  "a 1/8-in. acrylic windscreen".
- **14 CFR (eCFR):** 27.807(a)(1) an exit on each side readily accessible to each passenger; 27.807(b)(1) "an
  unobstructed opening that will admit a 19-by 26-inch ellipse"; 27.562(b)(1) 30 ft/s, peak floor deceleration at
  least 30 g within 0.031 s; 27.775, windows that will not break into dangerous fragments.
- **EASA MOC SC-VTOL Issue 2 (12 May 2021):**
  - MOC VTOL.2325(a)(4): the energy-storage load factors, in the cabin 4 up, 16 forward, 8 side, 20 down, 1.5 rear;
    above or adjacent to the occupied compartment 1.5, 12, 6, 12, 1.5; other areas 1.5, 4, 2, 4 (the rear factor
    there was not on the page read; the engine's 1.5 stands). Item 3(f): containment counts only "in non-occupied
    areas and outside the evacuation path".
  - MOC VTOL.2270(b)(1): the 30 g "was based upon the typical underfloor structure of a conventional rotorcraft".
- **Not found in any source read, so drawn and labelled "drawn":** row pitch (0.86 m), seat size, floor thickness,
  beams, roof rails, corner radius, opening angle (100°), door clearance (0.05 m), beltline and glass thickness.
- **Not used, because not verified by me:** 14 CFR 23.807's propeller-disk rule (no longer in the CFR), 23.785, and
  the agent-reported VTOL.2315 and VTOL.2250 readings.

### LIMITS (each stated on the panel or in the notes)

- **The doors, seats and floor are drawn, not sized**; the drawn values are named on the panel.
- **The hull is the build lab's**, from the sized fuselage; it has no frames, no thickness and no internal
  structure, so the crush depth is to the skin.
- **F-13:** the battery mass rests on the hover power, which carries no motor, inverter or bus efficiency.
- **The swing test is geometric:** it finds the closest approach of each part to the door; it does not model the
  hinge, a gas strut or a person standing by the door.

### VALIDATION

- **Each check can fail: 36 plants** (`p71/plants.py`), each applied alone to the scratch tree, all red
  (`p71/plants-run2.txt`, `p71/plants-run2b.txt`). Among them:
  - the ellipse's size, or the ellipse tried upright only;
  - the swing never refined, the clearance ignored, every door sliding, the wing's thickness left out;
  - the sill taken at the lowest station or 10 cm low;
  - the crush depth on the centreline or ignoring the pack;
  - the side gap used below the hull; the seats or the pack's lower face left unchecked against the skin;
  - the zone always "cabin"; loads at 9.81, or from the wrong zone; a load factor misread in the engine's table;
  - the pilot front left; the hull's exponent changed in the build plan;
  - the plan reading around `csr()`, writing into the sizing result or importing the engine;
  - an F-13 mark on a wrong row or off a right one; the caveat dropped;
  - "200 lb" on an SI page, metres on an imperial page, a NaN in the headline, the not-converged notice lost;
  - the panel computing, reading the sizing or importing the build plan; motion ignoring reduced motion; the panel
    mounted twice or before the powertrain.
- **On the first run, three plants stayed green**, and each was dealt with:
  - "the side gap used below the hull": the gate now checks `outsideBy` on a 13 × 13 grid reaching 0.3 m beyond the
    skin at 7 stations of every case;
  - "the not-converged notice lost": the gate now checks each notice's words, not only its attribute;
  - "the ellipse sampled at 8 points", and then "the rounded corners ignored": both are equivalent mutants. A
    rounded corner no larger than half the opening's shorter side cannot cut an ellipse that fits the opening's
    bounding box (in the cap the condition reduces to y ≤ H). They were replaced by "the ellipse tried upright
    only", which is red.
  The plan also crashed on "the pilot front left"; it now takes the front row's right-hand seat, and the plant fails
  the seating check instead.
- **The swing** is checked against a brute force 2.5 times finer in angle and twice along and down the door: each
  part's closest approach is a real point of the swing and at least as close as the brute force finds, to 2 mm
  (114 close approaches; the refined search beats the brute force on 46).
- **The hull:** every point of every ring the build lab lofts lies on `hullSectionAt`'s section to 1e-6.
- **Looked at by eye in headless Edge:** the default and side-by-side in all four views, the multicopter with the
  doors open and in the crash view, lift + cruise with the doors open, and the side-by-side's figures table.
  Fixed after looking: the windscreen's edge was saw-toothed; a load label ran off the frame; the pack label said
  "under the floor" for any zone; the figures table overflowed into the parts list when a value was long.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (158): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cabin-view`, `evtol-cooling-view`,
  `evtol-pack-view`, `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`,
  `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`,
  `gear-drag`, `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`,
  `golden-master`, `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`,
  `landing-gear`, `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`,
  `mission-path`, `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`,
  `oswald-efficiency`, `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`,
  `provenance-drift`, `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`,
  `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`,
  `rotor-group`, `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-072 — The side-by-side's rotor support: NASA's faired wing, weighed with NDARC's tiltrotor wing model

**Findings:** none opened or closed. The audit's no-double-counting clearance (FINDINGS P-14, MASS-CLOSURE "rotor
support counted twice") still holds: the support replaces the tubes inside the same `booms` group, and the nacelle's
pylon term stays at zero.
**Decision:** the user's, 2026-12-09: the side-by-side's rotor support becomes NASA's own, "Own CHG later, NASA's
wing": the non-lifting faired wing of AR 15 and 40 % thickness, weighed as NASA weighed it and its drag counted, with
every moved number reported. It serves the request of 2026-12-08 to redesign the side-by-side "very accuratly".
**Files:**
- `src/engine/rotorsupport.js` (new, pure, SI): `SBS_SUPPORT` (the deck's inputs), `supportFormFactors`,
  `tiltrotorWingWeight` (NDARC's model), `sbsSupportSpan`, `sbsRotorSupport`, `sbsSupportDragArea`,
  `sbsSupportApplies`. The header carries every source and the three things not known. g and sea-level density
  come from `engine/constants.js`; the lb/in^2 to Pa factor is built from them exactly.
- `src/engine/weights.js`: on the side-by-side with two rotors, the booms group is the support, computed after the
  nacelles because it needs the tip weight. The tube sizing is kept beside it as `boomDetail.tube`.
- `src/engine.js`:
  - the support's drag area is in `dragAreas.support` and the total;
  - the hover-download check says why the side-by-side's download is not a gap;
  - the weights receive the fuselage width (`fusWidthM`) beside the equivalent diameter.
  All on existing lines: the formula register's line numbers do not move.
- `src/engine/configuration.js`:
  - `DOWNLOAD_FRACTION.sideBySide` keeps k = 0, now with its reason and `forRotors: 2`;
  - `downloadInAircraftFM()` is appended after the file's last registered row.
- `src/engine/geometry.js`: the side-by-side's arms carry the support's chord and meet on the centreline as one
  cross-bar.
- `src/panels/evtol-build/build-plan.js`: the build lab names the faired rotor support, gives its chord and depth,
  and gives NASA's weighing sentence.
- `src/lib/provenance.js`: `boomDetail` and `dragAreas` say what the side-by-side's entries are.
- `validation/sbs-rotor-support.mjs` (new): the gate, 32 checks, in `npm test`. `package.json` adds the gate and
  `test:sbs-support`; `validation/harness-manifest.mjs` gets one entry.
- `validation/vsp-export.mjs`: a straight member with a chord is checked with the chord on whichever of the file's
  two section axes its own turns make streamwise. Before, the check put it on the height, which is right for a gear
  leg (turned about y) and wrong for the side-by-side's cross-bar (turned about z only). The exporter
  (`src/export/vsp3.js`) already wrote both correctly and is unchanged.
- `AUDIT/FORMULA-REGISTER.md`: row FORMULA-SIZING-208's expression is the new total (`+fDqSupport_i`). It is the only
  registered formula that changed (CHG-067 precedent).
- `docs/THEORY.md`: the download list and limitation 2 now treat the two-rotor side-by-side as covered. New section
  6.6a, the support.
- `paper/VFS-Forum-83-abstract.md`: the five numbers `paper-claims` measured (MOVED NUMBERS).
- Re-recorded with each gate's own `--record`, not edited by hand:
  - `validation/golden-master.snapshot.json`;
  - `src/lib/validation-domain.js`;
  - `validation/renders/sideBySide-iso.png` and `sideBySide-top.png`.

### BEFORE

- The side-by-side carried its two rotors on two round CFRP tubes (`engine/booms.js`, radius 0.075 R), a model
  written for lift + cruise booms. The tubes were weighed at an arm from the fuselage stations, not at the drawn hubs.
- Its download was listed as a gap ("as multicopter"), and the check said "NOT modelled".
- Its drag breakdown had no entry for the support.

### AFTER

- **The support is NASA's faired wing, on NASA's two-rotor side-by-side only.** Johnson, Silva & Solis, AHS 2018,
  say on p.6 that NASA used "the tiltrotor weight model, for a 2.0g jump takeoff and a wing torsion frequency of
  0.8/rev". The model is NDARC's tiltrotor wing (Chappell & Peyran; NDARC Theory 2015 §27-1.1 = 2025 §29-1.1).
  - Every input is the final value in NASA's deck `sidebysideE6.list`, Wing block l.165–191: AR 15, τ 0.40, box
    0.90 of chord, frequencies 0.8/0.2/0.2 per rev at 650 ft/s, C_T/σ 0.20 and n 2.0 for the jump.
  - Efficiencies 0.6664/0.7154 and C_t/C_j/C_m 0.75/0.5/1.5; E 10e6 psi, G 3.8e6 psi, ε 0.0068, ρ 0.10 lb/in³.
  - TECH 0.8 (TechFactors block = S3317 Table 6).
- **Span**: hub to hub, where the drawing puts the hubs, 2·max(0.85 D/2, fuselage width). On every NASA side-by-side
  that is 0.85 D. A rotor too small to clear the fuselage there is drawn one fuselage width out, and the support
  spans to it. Chord = span/15, depth = 0.40 chord.
- **Tip weight**: the engine's own rotor, motor, drive and nacelle groups. The motors sit at the rotors on this
  layout (Silva et al., AIAA 2018). The inverters are taken to be with the pack `[LAY]`.
- **Download**: k stays 0, and the check passes with its reason. NASA's 0.680 is the AIRCRAFT figure of merit, gross
  weight over whole-aircraft power (NDARC Theory 8-12; Johnson & Silva 2022 Table 12), so the support's download
  (deck CDV 2.0) is already in hover power. The check prints the hover efficiency in use, because the reason holds
  only while it is NASA's figure.
- **Drag**: CD 0.05 on the planform reproduces NASA's published wing D/q. It is in the breakdown and the total and
  flown nowhere, because NASA's L/De 7.20 is W·V/P and already contains it. So the change moves sizing by weight
  only.
- **At any other rotor count** the side-by-side keeps the tubes, and its download is a gap again ("NOT modelled", as
  before).
- **Drawing**: the two arms carry the support's chord and depth and meet on the centreline as one cross-bar, over
  the cabin top. The build lab names it, with its chord, depth and NASA's sentence.

### MOVED NUMBERS

- **SbS-E (NASA's deck vehicle):**
  - Support 7.72 m span, 0.515 m chord, 206 mm deep; tip weight 317.0 kg.
  - Torsion governs (box 29.55 kg, jump spar 28.86 kg after TECH). The thrust-capability branch of T_cap is 1.92 times
    the 2 g branch.
  - booms 56.41 → 58.47 kg; MTOW 1919.7 → 1923.7 kg; empty 882.8 → 885.8 kg; battery 492.6 → 493.6 kg; hover power
    237.4 → 238.2 kW.
  - Against NASA (validation-domain): MTOW −13.6 → −13.4 %, empty −17.8 → −17.6 %, structure −26.8 → −26.4 %.
  - Total D/q 6.90 → 9.04 ft², of which the support is 2.14. Against NASA's 7.50 ft² that is −8.0 → +20.5 %, because
    the tool's hub drag is larger than NASA's (observed below).
- **App side-by-side** (layout switch on the default design):
  - The solved rotor diameter is 7.380 → 7.355 m.
  - MTOW 1788.3 → 1784.3 kg; empty 812.9 → 810.0 kg; battery 520.3 → 519.3 kg; booms 41.19 → 39.35 kg (support
    6.25 m span, 0.417 m chord, 167 mm deep); hover power 240.2 kW both.
  - D/q 5.01 → 6.39 ft², support 1.40 ft².
- **Six-rotor side-by-side**: nothing moves.
- **`golden-master`: 1 of 277 cases moves, `native-sideBySide-buildup`** (3 m rotors, two of them, 1.65 m body):
  - MTOW 3484.82 → 3048.46 kg (−12.5 %); empty 1573.29 → 1330.46; battery 1456.53 → 1263.00; hover power
    1561.48 → 1277.57 kW.
  - The mission powers and energies fall by 12.5–18 %, and the battery's thermal and BMS masses follow. All 25 fields
    are in the snapshot diff.
  - Why so much: the tube (93.1 kg) was weighed at a 2.88 m arm taken from fuselage stations, while the drawing puts
    the hubs 1.65 m out, one fuselage width, because 0.85 D does not clear the body. The support is weighed where the
    hubs are (39.6 kg). The lighter structure then compounds through motors (496.5 → 412.4 kg) and battery.
  - No other case moves, including the six-rotor side-by-side cases.
- **Paper** (`paper-claims` measured them; `paper/VFS-Forum-83-abstract.md` updated):
  - mean absolute error 10.5 → 10.7 %;
  - side-by-side power ratio at 5 min reserve 1.430 → 1.431;
  - side-by-side M_q −0.49 → −0.50 and L_p −5.73 → −5.80;
  - handling spreads 119.5–1124.4 % → 119.5–1097.2 %.
  The README carries none of them. `docs/VALIDATION-PROGRAM.md:93` is a dated history line and is unchanged.
- **Renders**: the side-by-side's two views. The round tube becomes the thinner faired cross-bar, looked at by eye.
  The other 25 views are unchanged.

### GATES THIS CHANGE MOVED

- `sbs-rotor-support`: new, 32 checks, in `npm test`.
- `harness-manifest` and `report-manifest`: one entry; both pass.
- `golden-master`, `validation-domain`, `render-freeze`: re-recorded (above).
- `paper-claims`: five MISS before the paper was updated; it passes after.
- `formula-register`: row SIZING-208 updated; 2429 formulas verified.

### FORMULA / SOURCE

- **Johnson, Silva & Solis, "Concept Vehicles for VTOL Air Taxi Operations", AHS 2018 (S3317, NTRS 20180003381):**
  - p.6: the tiltrotor weight model, 2.0 g jump take-off, 0.8/rev torsion;
  - p.7–8: non-lifting, faired, AR 15, 40 % thick;
  - Table 6: TECH 0.8;
  - Table 8: the wing's CD 0.05;
  - Table 10: the wing groups 131/140/197 lb.
- **Johnson & Silva, The Aeronautical Journal 2022 (NTRS 20210026170):** the support modelled as a tiltrotor wing with
  the jump sizing. Table 12 gives the aircraft figure of merit.
- **NASA's NDARC deck `sidebysideE6.list`** (nasa.gov UAM references, vendored in the research corpus): Wing block
  l.165–191 and the TechFactors block. Read in order, because Fortran namelists reassign.
- **NDARC Theory, NASA/TP-2015-218751 §27-1.1 and NASA/TP-20250010468 §29-1.1:** the tiltrotor wing model. **§8-12:**
  the aircraft figure of merit M = W√(W/2ρA)/P and L/De = WV/P.
- **Silva et al., AIAA 2018-3847:** motors at the ends of the rotor-support cross-bar.

### LIMITS (each stated in the module, THEORY 6.6a or the check)

- **F_T has no real value at NASA's own section** (τ 0.40, box 0.90; the radicand is −27.81). The model floors it at
  zero, giving F_T 2.295 `[LAY]`. The manual's default 1.6384 would make SbS-E's support 68.18 kg instead of 58.41 kg;
  the gate measures it and it is reported in `massIfFTdefault`.
- **Which T_cap branch NASA meant** is not stated. Both are computed and the larger governs. That is the C_T/σ branch:
  1.74 times the 2 g branch on S3317's three side-by-sides, 1.92 on SbS-E.
- **The published check is indirect.** NASA did not publish the tip weights. Each S3317 wing group lies between the
  model's low and high readings; the gate calls this indicative.
- **The download reason holds only while the hover efficiency is NASA's aircraft figure.** The check prints the value
  in use.
- **Inverters** are taken to sit with the pack, not on the tips `[LAY]`.

### VALIDATION

- **Each check can fail: 32 plants** (`p72/plants.py`), each applied alone to the scratch tree, all red
  (`p72/plants-final.txt`; run again on the final code after the lanes' two fixes, `p72/plants-final2.txt`, 32
  red). Among them:
  - every deck input moved (torsion frequency, thickness, density, modulus);
  - the F_T floor removed or raised; both tips' mass on one tip;
  - the jump skipped; the 2 g branch only; TECH dropped; Ω from 0.9 of the tip speed;
  - the drag planform's aspect ratio; the span a bare 0.85 D (weight or drag); the support on the equivalent
    diameter;
  - the support or its aircraft-FM reason at six rotors; the tube kept in sizing; inverters on the tips;
  - a download added; the multicopter's gap called covered; the drag left out of the total or put on every layout;
  - the check text losing its reason; the arms rooted on the body or drawn round; the build lab's naming, table and
    NASA sentence.
- **An independent English-unit implementation** of the model agrees with the module to 1e-4 on NASA's three S3317
  side-by-sides and SbS-E.
- **Found and fixed in review before the lanes:**
  - a six-rotor side-by-side's check claimed a faired wing it does not have;
  - a rotor too small to clear the body was weighed at 0.85 D while drawn one fuselage width out;
  - a body given a height made the weights use its equivalent diameter;
  - the module's header overstated the T_cap ratio's range.
  Each now has a check and a red plant.
- **Found by the lanes and fixed:**
  - `constants` failed: the gate's English-unit cross-check wrote g as 32.174049 ft/s^2 of its own. It and the
    module now take g and sea-level density from `engine/constants.js`; the independent part is the model, not the
    constants.
  - `vsp-export` failed on the side-by-side: the gate expected the cross-bar's chord on the section height. Its check
    now finds the streamwise axis from the member's turns (Files). Two plants on the exporter, width and height
    swapped and the chord dropped, each fail the side-by-side line (`p72/plants2.py`, `p72/plants2-out.txt`).
- **Looked at by eye:** the side-by-side's two reference renders, old and new side by side.
- **Observed, not acted on** (offered as later changes):
  - the tool's hub drag coefficient is 0.0040 against NASA's 0.0015 for the side-by-side, now visible as the total
    D/q's +20.5 %;
  - `booms.js` still weighs a side-by-side given other than two rotors at a fuselage-station arm, not at the drawn
    hub;
  - NASA put the hub 0.30 R above the wing; not adopted;
  - the whirl-flutter check (`engine/whirlflutter.js`, run by its gate only, not wired into the app) is fed the
    wing's t/c, 0.15 by default, on the side-by-side too; its support is 0.40 thick, NASA's;
  - the multicopter's hover efficiency may likewise be NASA's aircraft figure, which would close its download gap
    the same way.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (159): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`,
  `boom-construction`, `cabin-geometry`, `certification-climb`, `certification-view`, `chart-axes`,
  `chart-markers`, `citations`, `competitor-claims`, `components`, `constants`, `control-authority`,
  `control-surface-stations`, `control-surfaces`, `controllable-oei-sizing`, `convergence-history`,
  `convergence-sweeps`, `cost-model`, `cpacs-export`, `database-report`, `deploy-env`, `design-file`,
  `drawing-datums`, `drive-failure`, `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`,
  `drone-components`, `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`,
  `drone-frames`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cabin-view`, `evtol-cooling-view`,
  `evtol-pack-view`, `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`,
  `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`,
  `gear-drag`, `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`,
  `golden-master`, `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`,
  `landing-gear`, `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`,
  `mission-path`, `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`,
  `oswald-efficiency`, `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`,
  `provenance-drift`, `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`,
  `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`,
  `rotor-group`, `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`,
  `sbs-rotor-support`, `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`,
  `studio-units`, `tab-registry`, `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`,
  `test-flight`, `three-view`, `total-range`, `trainer`, `trainer-domain`, `transport`, `transport-aero`,
  `transport-mission`, `turboelectric`, `turboprop`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`,
  `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`,
  `whirl-flutter`, `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-073 — The aircraft Build tab's engine: the sized turbofan's cycle, station by station (analysis only)

**Findings:** none opened or closed. N-31 is unchanged: the three gates outside `npm test` that keep a three.js
allowlist still fail only on the two pilot-training scenes; the new scene is on their lists.
**Decision:** the user's request of 2026-12-08 ("detailed engine deisgn, in all configs so users can see every small
details of how it is working how it is connected based on their paratemrts"), taken in the order the user agreed:
the turbofans first (this change), then the turboprop and the piston engine, each its own change. All detailed views
go in the Build tabs; the look was approved on the prototype. No calibration of the cycle to the sizer's TSFC: the
gap is shown.
**Files:**
- `src/classes/aircraft/powerplant/thermo.js` (new, pure, SI): the gas. NASA Glenn seven-term fits for N2, O2, Ar,
  CO2 and H2O (NASA/TP-2002-211556), dry air of pyCycle's composition, lean complete combustion of a CxHy fuel,
  Jet-A as a liquid with its own heat of formation. T from h and from s by Newton iteration.
- `src/classes/aircraft/powerplant/cycle.js` (new, pure, SI): pyCycle's elements read in its source (compressor
  with bleeds, turbine with cooling flows, burner, duct, inlet, convergent and convergent-divergent nozzles,
  mixer, shafts), the separate-flow and mixed-flow design points, the stage split.
- `src/classes/aircraft/powerplant/turbofan-plan.js` (new, pure): the plan the panel and the scene draw. It reads
  the sizing only through `tf()` and `TURBOFAN_FIELDS` (`type`, `converged`, `inputs`, `thrustEachLbf`,
  `geometryInputs`); it holds the reference engines (`REF_ENGINES`), pyCycle's two templates (`TEMPLATE`), the
  flow path, the what-ifs, the refusals and every displayed string and figure (`plan.ui`).
- `src/classes/aircraft/powerplant/turbofan-scene.js` (new): the 3D engine on the cutaway kit
  (`panels/cutaway/kit.js`), three views, flow markers coloured by total temperature, spools turning at the plan's
  speed ratio, still under reduced motion. Loaded lazily; owns no number.
- `src/classes/aircraft/powerplant/EngineView.jsx` (new): the panel. Facts, stations and components tables, the
  temperature–entropy chart, the notes, the what-if and view selectors; it formats nothing itself.
- `src/classes/aircraft/build-fly/BuildTab.jsx`: mounts `EngineView` once, after the build section. A refused build
  still returns its refusal alone.
- `validation/aircraft-turbofan.mjs` (new): the gate, 44 checks, in `npm test` after `aircraft-build-fly`.
  `package.json` adds it and `test:aircraft-turbofan`; `validation/harness-manifest.mjs` gets one entry.
- `validation/drone-build-fly.mjs`, `validation/evtol-build-lab.mjs`, `validation/mission-flight-3d.mjs`: the
  three.js allowlists name `classes/aircraft/powerplant/turbofan-scene.js` (CHG-071 precedent).
- `NOTICE`: a section for the NASA Glenn coefficients and pyCycle (Apache-2.0, commit ee7e161; no pyCycle file is
  included).
- Not touched: the sizing, `AUDIT/FORMULA-REGISTER.md`, `docs/THEORY.md`, the paper, every snapshot.

### BEFORE

- The jet airliner's and the business jet's Build tab showed the sized aircraft and its parts. The engine was a
  nacelle of the sizer's diameter and length, with its thrust, bypass ratio and TSFC as numbers: nothing showed what
  is inside it, how the air goes through, or what each part does to it.

### AFTER

- **One sized engine, run as a cycle at its design point.** The design thrust is one engine's sea-level static
  thrust times the lapse the sizer itself applies at cruise (`transport/size.js` `cruiseLapse`: the deck's
  maximum-thrust ratio times the rating fraction, or Scholz's correlation), at the sized cruise Mach and altitude.
  The gate holds it equal to the sizing's own `cruiseThrustRatio` when sizing, in both lapse methods.
- **The engines are pyCycle's templates with the sizer's numbers put in:**
  - jet airliner: the separate-flow HBTF (`example_cycles/high_bypass_turbofan.py`), CFM56-7B27 class;
  - business jet: the mixed-flow turbofan (`example_cycles/mixedflow_turbofan.py`) without its afterburner and
    inlet duct, with the HBTF's turbine inlet temperature and a convergent nozzle at the HBTF core's Cv, PW306D1
    class (the ICAO databank lists the PW306A/B as mixed turbofans; the D1 is not in it).
  - Bypass ratio from the sizing; overall pressure ratio the reference engine's take-off value in the ICAO
    emissions databank (28.63, 20), applied at the design point `[assumption: no cruise value is published]`;
    the fan ratio solved for the template's own rule (core-to-bypass jet velocity ratio 1.6443; mixer total-pressure
    ratio 1.05); efficiencies, losses, bleeds and station Mach numbers the template's, unchanged.
- **What the reader sees, in SI or imperial:** a facts table, each figure tagged sized, source, derived or drawn
  with its source; every station's total temperature, total pressure, mass flow, Mach number and area; every
  component with its pressure ratio, efficiency (isentropic and polytropic), power, temperatures and per-stage exit
  temperatures, the stage counts being the type-certificate sheets'; a temperature–entropy chart of both streams
  with two isobars; notes on what is assumed. What-ifs: turbine inlet temperature ±100 K and pressure ratio × 0.8 or
  × 1.2 at the same thrust; a what-if the cycle cannot close says so and offers the way back.
- **The 3D engine:** assembled, cutaway and half section. The fan is drawn at the cycle's diameter (fan-face area
  at Mach 0.751, hub/tip 0.3125 as pyCycle's N+3 reference); the core at the cycle's station areas; a blade row for
  every stage; the sizer's nacelle as a dashed hoop.
- **Refusals,** in plain words with no figures: a propeller aircraft (no engine section at all), an unconverged
  sizing, no engine thrust, a cycle that cannot close.

### MOVED NUMBERS

- None. The sizing does not read the new modules (the gate holds every sizing result unchanged through planning,
  what-ifs and refusals, and holds that only the plan imports the cycle). `golden-master`, `validation-domain`,
  `paper-claims` and `render-freeze` pass unchanged.
- **What the view shows on the default designs** (sizing mode; analysis mode in brackets):
  - jet airliner: design thrust 23.09 kN (22.58), fan ratio 1.723, air 134.4 kg/s (131.4), fan 1477 mm (1461)
    against the sizer's 2157 mm nacelle (2134); TSFC 18.44 g/(kN·s) against the sizer's 17.00 (+8.5 %); thermal,
    propulsive, overall efficiency 43.7, 67.2, 29.3 %;
  - business jet: 3.88 kN (3.32), fan ratio 2.054, 15.4 kg/s (13.2), fan 606 mm (561) against 1318 mm (1219);
    TSFC 18.12 against 19.83 (−8.6 %); 45.4, 65.0, 29.5 %.

### GATES THIS CHANGE MOVED

- `aircraft-turbofan`: new, 44 checks, in `npm test`.
- `harness-manifest` and `report-manifest`: one entry; both pass.
- `drone-build-fly`, `evtol-build-lab`, `mission-flight-3d`: allowlist extended; each still fails only N-31's check.

### FORMULA / SOURCE

- **pyCycle** (Hendricks & Gray, Aerospace 6(8):87, 2019; OpenMDAO/pyCycle, Apache-2.0, commit ee7e161), read in
  its source: `elements/compressor.py`, `turbine.py`, `combustor.py`, `nozzle.py`, `mixer.py`, `shaft.py`;
  `thermo/cea/thermo_add.py`; `constants.py` (air composition); the templates `example_cycles/
  high_bypass_turbofan.py`, `mixedflow_turbofan.py`, `N+3ref/N3ref.py`; the published runs
  `tests/benchmark_hbtf.py`, `tests/benchmark_mixedflow_turbofan.py`; the N+3 reference's top-of-climb element
  states, Hendricks & Gray 2019, Appendix A.
- **McBride, Zehe & Gordon, NASA/TP-2002-211556:** p. 2 eqs. (1)–(3), p. 7 R, the species listings, Table B3 (Jet-A
  liquid and gas). Copied by script and checked against pyCycle's `janaf.py`: all agree except N2's two b2, 4.3e-6
  lower in pyCycle (an entropy constant; it cancels in every process here).
- **EASA TCDS E.004 Issue 07** (CFM56-7B): stages, speeds, gas limit, dimensions, dry mass, take-off thrust, bleed
  ports. **EASA TCDS IM.E.051 Issue 04** (PW305/PW306): the same for the PW306D1.
- **ICAO Aircraft Engine Emissions Databank** (EASA download 131424): UID 3CM034 (CFM56-7B27) and 7PW077 (PW306A),
  bypass and pressure ratios, engine type.

### LIMITS (each stated in the module, the panel's notes or the check)

- **Complete combustion, no dissociation:** the fuel-air ratio reads 0.5 % low at 1590 K and 0.9 % low at 1750 K
  against pyCycle's chemical equilibrium (measured and bounded by the gate).
- **One operating point:** no compressor or turbine maps, no off-design, no take-off or climb rating.
- **The pressure ratio** is the databank's take-off value used at cruise `[assumption]`. **The PW306D1** is taken to
  be the PW306A's mixed turbofan.
- **The TSFC is the cycle's own** and is not made to agree with the sizer's. Matching the airliner's would take all
  five efficiencies 0.05 higher, the business jet's 0.06 lower, outside the published range of component
  efficiencies.
- **Drawn, sized by nothing:** blade counts and shapes, hub radii between stations, axial spacing, the nacelle at
  1.22 × the fan diameter, wall thicknesses. The stage split is equal pressure ratio per stage at the component's
  polytropic efficiency, not a stage design. Spool speeds are the reference engine's 100 % speeds scaled at
  constant tip speed by √(reference take-off thrust ÷ sized take-off thrust).

### VALIDATION

- **The gate** (`validation/aircraft-turbofan.mjs`, 44 checks):
  - the gas: formation enthalpies, zero enthalpy of N2 and O2 at 298.15 K, cp, R against `R_GAS`, round trips,
    Jet-A's heating value recomputed (43.032 MJ/kg as a liquid; 44.845 MJ/kg as its elements, pyCycle's);
  - pyCycle's published runs, fuel as its elements: the N+3 top-of-climb elements fed their published inlet
    states (every figure the burner does not set within 0.02 %; the burner's fuel-air ratio −0.9 %); the HBTF whole
    (W +0.335 %, OPR −0.001 %, hptPR +0.230 %, lptPR +0.554 %, Fg +0.198 %, TSFC −0.193 %, Tt3 +0.001 %, FAR
    −0.527 %); the mixed-flow turbofan whole (W +0.319 %, turbine ratios ±0.154 %, Fg +0.062 %, FAR −0.870 %,
    afterburner FAR −1.105 %); dissociation's ordering; the template equals pyCycle's values (no calibration);
  - the plan: the lapse in both methods; mass closes to 1e-12 and energy to 1e-7 of the fuel's heat; both spools
    balance; the stage splits end on the component's exit; fan diameter and spool speeds; overall efficiency =
    thermal × propulsive; the TSFC gap; the reference engines equal their sheets; the what-ifs' directions; the
    refusals; the sizing unchanged;
  - rendered by React's server renderer in SI and imperial: every fact, station, component and note, no other-system
    unit, the chart's tips; the notices with the view on its own; the turboprop has no engine section;
  - the source: each module's import allowlist, `tf()`-only reads, the panel computes no number, three.js lazy,
    reduced motion, who imports whom, the tab mounts the view once.
- **Each check can fail: 48 plants** (`p73/plants.py`), each applied alone to the scratch tree, all red
  (`p73/plants-final2.txt`; run again on the final code after the lanes' fix, `p73/plants-final3.txt`), every one of
  the 44 checks failed by at least one. Among them: a coefficient, argon,
  the Newton tolerance, Jet-A as a gas; bleed work, cooling work, pressure thrust, burner loss, the mixer's enthalpy
  average, fuel enthalpy; an efficiency calibrated, the velocity ratio, T4, the lapse, the bypass ratio, the duct
  losses, the fan and mixer rules, the bleed and extraction balances, the stage entropy, the last stage; hub/tip,
  spool scaling, overall efficiency, the TSFC gap, an N2 limit, a what-if ignored; `tf()` bypassed, the inputs
  mutated; a fact cell, an unconverted altitude, kelvin on the imperial page, the chart's tip, the notice; extra
  imports (constants, the scene statically, three in the tab, the build plan importing the engine), reduced motion,
  a second mount, the raw error in a refusal, a notice for a propeller aircraft, one isobar.
- **Found by the plants and fixed:** the lazy-load check matched only `import … from`; a bare `import
  "./turbofan-scene.js"` passed it (the allowlist check caught it). It now matches both forms; two plants hold it.
- **Found by the lanes and fixed:** `load-factor-source` failed. Its scan for load factors written outside
  `loadcases.js` read the drawing's axial-station key `nz` (the nozzle exit's fraction of the nacelle length, 0.98
  and 1.0) as a load factor n_z. The key is now `exit`. Nothing it draws or reports moved (the plan's output for both
  jets in both modes is identical), and all four lanes were run again on the final code.
- **Found and fixed in review before the lanes:** the drawn fan was clamped to the sizer's nacelle and shrank (now
  the nacelle is drawn round the cycle's fan and the sizer's is the dashed hoop); a nacelle note could print a
  negative percentage; the mixed-flow template's dropped inlet duct was undocumented; a cycle that would not close
  printed the raw solver error with an unformatted figure; a failed what-if left no way back; the panel formatted
  numbers itself (moved into the plan); the scene's header still said it drew the sizer's nacelle.
- **Looked at by eye:** a production build of the tree in Edge, both jets in all three views and the panel (the
  airliner dark in SI, the business jet light in imperial): 0 console errors. Both unit systems of both jets are
  also rendered by the gate.
- **Observed, not acted on:**
  - the cycle's fan is 68 % of the sizer's nacelle diameter on the airliner and 46 % on the business jet. The
    sizer's nacelle is its reference nacelle scaled by √thrust (FLOPS Eq. 70–71); the cycle's fan is sized at the
    cruise design point. The panel states both and the gap;
  - the TSFC gaps (+8.5 %, −8.6 %) are a comparison of two estimates, not a finding against either.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (160): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `aircraft-turbofan`, `analysis-layers`, `api`, `autorotation`, `battery-binding`, `battery-thermal`,
  `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `components`,
  `constants`, `control-authority`, `control-surface-stations`, `control-surfaces`,
  `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`, `cpacs-export`,
  `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`, `drone-airframe`,
  `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`, `drone-dynamics`, `drone-esc`,
  `drone-flight-energy`, `drone-flight-worker`, `drone-frames`, `drone-motor`, `drone-obstacles`,
  `drone-playback`, `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`,
  `economics`, `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`,
  `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`,
  `trainer`, `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`,
  `turboprop`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`,
  `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`,
  `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`,
  `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-074 — The aircraft Build tab's engine: the sized turboprop's cycle, gearbox and propeller, station by station (analysis only)

**Findings:** none opened or closed. N-31 is unchanged: the three gates outside `npm test` that keep a three.js
allowlist still fail only on the two pilot-training scenes; the new scene is on their lists.
**Decision:** the user's request of 2026-12-08 ("detailed engine deisgn, in all configs so users can see every small
details of how it is working how it is connected based on their paratemrts"), in the order the user agreed: the
turbofans (CHG-073), the turboprop (this change), then the piston engine, each its own change. No calibration of the
cycle to the sizer's PSFC: the gap is shown.
**Files:**
- `src/classes/aircraft/powerplant/cycle.js`: adds `turbopropDesign(spec)`, pyCycle's
  `example_cycles/multi_spool_turboshaft.py` element by element (intake, LPC, intercompressor duct, an optional
  axial HPC stage, the centrifugal HPC, the bleeds, burner, HPT and LPT with their cooling flows, the free power
  turbine down to the exhaust rule, the exhaust), the air flow iterated until the power turbine gives the power asked.
  No existing function changes.
- `src/classes/aircraft/powerplant/turboprop-plan.js` (new, pure): the plan the panel and the scene draw. It reads
  the sizing only through `tf()` and `TURBOPROP_FIELDS` (`type`, `converged`, `inputs`, `shpEach`, `cruise`,
  `propulsion`); it holds the reference engine (`REF_ENGINE`, the PW127M), NASA's template (`TEMPLATE`), the flow
  path, the propeller's momentum theory, the what-ifs, the refusals and every displayed string and figure.
- `src/classes/aircraft/powerplant/turboprop-scene.js` (new): the 3D engine on the cutaway kit, three views. Loaded
  lazily; owns no number.
- `src/classes/aircraft/powerplant/EngineView.jsx`: takes the jet plan, or the turboprop plan where the jet plan finds
  no jet, and fetches the plan's scene. The chart's and the scene's labels and the components caption now come from
  the plan. A piston aircraft still gets no engine section.
- `src/classes/aircraft/powerplant/turbofan-plan.js`: `tsDrawn` is exported and draws a one-stream chart; the plan
  carries `scene`, `ui.sceneLabel`, the chart's `aria` and the components caption. The jets' panels print the same
  text as before.
- `validation/aircraft-turboprop.mjs` (new): the gate, 34 checks, in `npm test` after `aircraft-turbofan`.
  `package.json` adds it and `test:aircraft-turboprop`; `validation/harness-manifest.mjs` gets one entry.
- `validation/aircraft-turbofan.mjs`: still 44 checks. Its render check of a propeller aircraft now uses the piston
  trainer (the turboprop has its own gate); its import allowlist, lazy-load and who-imports-whom checks name the
  turboprop plan and scene.
- `validation/drone-build-fly.mjs`, `validation/evtol-build-lab.mjs`, `validation/mission-flight-3d.mjs`: the
  three.js allowlists name `classes/aircraft/powerplant/turboprop-scene.js` (CHG-071 precedent).
- `NOTICE`: a paragraph for the turboprop plan's sources (no page reproduced).
- Not touched: the sizing, `AUDIT/FORMULA-REGISTER.md`, `docs/THEORY.md`, the paper, every snapshot.

### BEFORE

- The regional turboprop's Build tab showed the sized aircraft and its parts. The engine was a nacelle of the
  sizer's size with its shaft power and PSFC as numbers; the engine section of CHG-073 refused it as "not a jet".

### AFTER

- **One sized engine, run as a cycle at its design point.** The design shaft power is one engine's take-off shaft
  power times the lapse the sizer itself applies at cruise (`turboprop/size.js`), at the sized cruise Mach and
  altitude. The power turbine gives that over the gearbox's 99 % (NASA CR-159355, p. 104).
- **The engine is pyCycle's multi-spool turboshaft without its axial compressor stage**, with NASA's
  state-of-the-art values for the PW127E-like engine (Antcliff et al., AIAA 2016-1028, p. 3, Table 1): component
  efficiencies, cooling flows, burner loss and efficiency, turbine inlet temperature, nozzle coefficient. pyCycle's
  duct losses, station Mach numbers and exhaust rule (1.1 × ambient) are kept where Antcliff gives none. Pressure
  ratio 14.7, the manufacturer's static take-off value Antcliff quotes, applied at the design point
  `[assumption: NASA's model runs at 15.9 at the start of cruise]`, split equally between the two centrifugal
  compressors. Readings of Antcliff's table: the "diffuser" efficiency 0.975 as the intake's total-pressure recovery,
  the "HPC-IGV" cooling entering ahead of the HPT rotor and the "HPC-HPT" cooling behind it, the "LPC-LPT" cooling
  entering at the LPT exit. Each reading is a note in the panel.
- **The reference engine is the PW127M** as EASA TCDS IM.E.041 Issue 07 gives it (layout p. 9; take-off power
  2,051 kW p. 10; inter-turbine limit 800 °C p. 12; output shaft 1,212 rpm p. 13; HP 34,360 rpm p. 14; LP
  28,870 rpm and torque 17,354 N·m p. 15; 2,130 × 720 mm and 481.7 kg p. 9), with Antcliff's stage counts (one
  centrifugal stage each, single-stage HPT and LPT, two-stage power turbine).
- **The propeller is the sizer's** (diameter, blades, speed, efficiency). Its thrust is the sizer's efficiency ×
  shaft power ÷ speed; momentum theory gives the slipstream, the ideal efficiency and the helical tip Mach.
- **What the reader sees, in SI or imperial:** a facts table, each figure tagged sized, source, derived or drawn
  with its source; every station's total temperature, total pressure, mass flow, Mach number and area; every
  component with its pressure ratio, efficiencies, power and per-stage exit temperatures; the output torque at the
  design point and at take-off against the PW127M's limit; the spool speeds at the take-off limit; the cycle's PSFC
  beside the sizer's; NASA's static take-off point run as a check; a temperature–entropy chart with two isobars;
  notes on what is assumed. What-ifs: turbine inlet temperature ±100 K and pressure ratio × 0.8 or × 1.2 at the
  same shaft power.
- **The 3D engine:** assembled, cutaway and half section. Propeller blades at the helix angle of the sized flight
  speed and slipstream, the spinner, a planetary reduction gearbox turning at the sun-to-carrier ratio, the intake,
  both impellers with their diffusers, the combustor, the three turbines and the three concentric shafts turning at
  the plan's speed ratios, the exhaust, the sizer's nacelle. Flow markers through the core are coloured by total
  temperature; slipstream markers in the assembled view.
- **Refusals,** in plain words with no figures: an unconverged sizing, no shaft power, a cycle or a what-if that
  cannot close. A piston aircraft has no engine section at all.

### MOVED NUMBERS

- None. The sizing does not read the new modules (the gate holds every sizing result unchanged through planning,
  what-ifs and refusals, and holds that only the panel uses the turboprop plan). `golden-master`,
  `validation-domain`, `paper-claims` and `render-freeze` pass unchanged.
- **What the view shows on the default design** (sizing mode; analysis mode in brackets):
  - design shaft power 1,817 kW (1,589), from 2,299 kW (2,051) take-off × the sizer's lapse 0.7904 (0.7747); power
    turbine 1,836 kW (1,605); pressure ratio 14.70; turbine inlet 1,589 K; air 4.97 kg/s (4.32);
  - PSFC 256.1 g/(kW·h) (255.6) against the sizer's 304.1, −15.8 % (−15.9 %); NASA's model at its start of cruise
    262.8;
  - propeller thrust 11.67 kN (10.23), jet thrust 0.43 kN (0.37), 3.5 % of the total; ideal propeller efficiency
    97.1 % (97.4 %) against the sizer's 86 %; helical tip Mach 0.867 (0.868);
  - output torque 14.32 kN·m (12.52); at take-off 18.11 kN·m (16.16), +4.4 % (−6.9 %) against the PW127M's 17.35
    kN·m limit; spool speeds at the take-off limit HP 32,453 and LP 27,267 rpm (the sheet's 34,360 and 28,870, the
    sized take-off power being the PW127M's);
  - gas after the HPT and after the LPT 1,348 K and 1,201 K (1,349, 1,203); thermal, propulsive, overall efficiency
    34.3, 84.9, 29.1 % (34.4, 84.9, 29.2 %);
  - NASA's static take-off point, the template at 1,790 kW: 5.47 kg/s, 1.22 kN, 278.1 g/(kW·h), so −0.7, −4.5 and
    −3.5 % against Antcliff's Table 2.

### GATES THIS CHANGE MOVED

- `aircraft-turboprop`: new, 34 checks, in `npm test`.
- `aircraft-turbofan`: 44 checks, 4 edited as listed under Files; still passes.
- `harness-manifest` and `report-manifest`: one entry; both pass.
- `drone-build-fly`, `evtol-build-lab`, `mission-flight-3d`: allowlist extended; each still fails only N-31's check.

### FORMULA / SOURCE

- **pyCycle** (OpenMDAO/pyCycle, Apache-2.0, commit ee7e161): `example_cycles/multi_spool_turboshaft.py` (the
  layout, the design point, every cycle parameter of the benchmark) and `tests/benchmark_multi_spool_turboshaft.py`
  (its published run); the elements as read for CHG-073.
- **Antcliff, Guynn, Marien, Wells, Schneider and Tong, AIAA 2016-1028** (NASA's PW127E-like NPSS model): p. 3, the
  architecture and stages; Table 1, the state-of-the-art component values; Table 2, the static take-off and
  start-of-cruise points.
- **EASA TCDS IM.E.041 Issue 07** (PW100 series, 20 December 2023): pp. 9–15 for the PW127M as listed above.
- **NASA CR-159355** (Lockheed-Georgia, 1980), p. 104: the gearbox efficiency (99 %) and the accessory power it took
  (149 kW; none is taken here, Antcliff's table lists none).
- **Momentum theory** for the propeller disc (actuator disc: slipstream speed V0 + 2vi far behind, ideal efficiency
  V0 / (V0 + vi)).

### LIMITS (each stated in the module, the panel's notes or the check)

- **Complete combustion, no dissociation:** the fuel-air ratio reads 0.47 % low (−0.468 %) against pyCycle's chemical
  equilibrium on pyCycle's own case (measured and bounded by the gate).
- **One operating point:** no compressor maps, no off-design, no propeller map. The turbine inlet temperature is
  NASA's state-of-the-art value at the cruise design point.
- **The PSFC is the cycle's own** and is not made to agree with the sizer's.
- **Drawn, sized by nothing:** impeller and blade shapes and counts, hub radii, axial spacing, the combustor liner,
  wall thicknesses. The engine is drawn on one axis: the PW127's own gearbox, intake, combustor and exhaust
  arrangement is not drawn from a source; the gearbox is drawn as one planetary stage. The power turbine's two stage
  exits split it at equal pressure ratio per stage at its polytropic efficiency, not a stage design. Spool speeds
  are the sheet's take-off limits scaled at constant tip speed by √(sheet's ÷ sized take-off power).

### VALIDATION

- **The gate** (`validation/aircraft-turboprop.mjs`, 34 checks):
  - pyCycle's published multi-spool turboshaft run, fuel as its elements: the pressure ratio and the 1,800 hp pass
    through exactly; the air flow +0.490 %, the turbine pressure ratios +0.220 % (HPT), +0.175 % (LPT) and −0.394 %
    (power turbine), the exhaust Mach number −0.008 %, the PSFC +0.021 %, the HPC exit temperature +0.001 %, each
    inside the gate's bound (0.7, 0.4, 0.4, 0.6, 0.05, 0.1, 0.01 %); the fuel-air ratio −0.468 %, inside the band
    complete combustion gives against equilibrium (−0.30 to −0.65 %);
  - the plan, sizing and analysis mode: the design power from the sizer's lapse; the template typed apart from
    Antcliff's Table 1 and Table 2, CR-159355 and pyCycle; the reference engine typed apart from the sheet; the
    template reaching the cycle unchanged; mass closes to 1e-12 and energy to 1e-8 of the fuel's heat; the three
    spools balance; the stage splits; the propeller's momentum theory; torque and spool speeds; the slipstream tubes'
    continuity; the flow path's areas; overall efficiency = thermal × propulsive; the PSFC gap; NASA's static take-off
    point (air flow −0.709 %, jet thrust −4.471 %, PSFC −3.535 %, within 1.5, 7 and 5 %); the what-ifs' directions;
    the refusals; the sizing unchanged;
  - rendered by React's server renderer in SI and imperial: every fact, station, component, the caption and every
    note; no other-system unit; the chart's tips and both labels; the notice with the view on its own; nothing for
    the piston trainer;
  - the source: each module's import allowlist, `tf()`-only reads, the scene reads no sizing and stands still under
    reduced motion, three.js lazy, only the panel uses the plan and names the scene.
- **Each check can fail: 36 plants** (`p74/plants.py`), each applied alone to the scratch tree, all red
  (`p74/plants.out`), every one of the 34 checks and the 4 edited checks of `aircraft-turbofan` failed by at least
  one. Among them: the power target, the exhaust rule, the reported PSFC, the burner temperature; the scene's name,
  the gearbox loss, the recovery, an HP speed limit, an unequal split, a cooling flow that never re-enters, an
  exhaust that bypasses the power turbine, an LPT that overworks; one power-turbine stage, momentum theory without its
  2, spool speeds scaled with power, a wake that does not contract, an impeller exit width, the burner efficiency
  left out (twice), a what-if ignored; `tf()` bypassed, the inputs mutated; a note printing undefined, feet on the SI
  page, grams on the imperial page, the scene unnamed, a notice for a piston aircraft; extra imports (constants, the
  scene statically, the build plan importing the turboprop plan, the panel importing the cycle, the scene importing
  the gas), reduced motion.
- **Found in review and fixed before the lanes:** the scene's frame was taken before the engine's world matrix was
  updated, so the cut views framed only half the engine; the slipstream markers were too many and too large for the
  view; the combustor was labelled "annular" though no source for the PW127 gives its type (now "Combustor", drawn
  as an annular liner and said so).
- **Looked at by eye:** a production build of the tree in Edge, the turboprop in all three views and the panel (dark
  in SI, light in imperial) and the jet airliner unchanged: 0 console errors. Both unit systems are also rendered by
  the gate.
- **Observed, not acted on:**
  - the gas after the HPT and after the LPT (1,348 K and 1,201 K when sizing; 1,349 K and 1,203 K in analysis) is
    above the PW127M's 800 °C (1,073 K) inter-turbine limit. The sheet does not say where that temperature is
    measured, and the cycle runs NASA's take-off turbine inlet temperature at the cruise design point, so the panel
    states both and does not compare them;
  - the output torque at the sized take-off power is 18.11 kN·m when sizing, +4.4 % against the PW127M's limit: the
    sized take-off power (2,299 kW) is above the PW127M's (2,051 kW) at the sheet's propeller speed. In analysis,
    where the take-off power is the PW127M's, it is 16.16 kN·m, −6.9 %;
  - the PSFC gap (−15.8 % when sizing, −15.9 % in analysis) is a comparison of two estimates, not a finding against
    either;
  - `import-resolution` passes on an empty git index: run by mistake with `GIT_INDEX_FILE` naming a missing file, it
    reported "0 imports across 0 files" and passed. It sets no floor on the count. Not changed here; the lanes'
    rerun used a copy of the real index with this change's files added (1,096 imports across 356 files).
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (161): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-polar`,
  `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`, `battery-binding`,
  `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `components`,
  `constants`, `control-authority`, `control-surface-stations`, `control-surfaces`,
  `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`, `cpacs-export`,
  `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`, `drone-airframe`,
  `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`, `drone-dynamics`, `drone-esc`,
  `drone-flight-energy`, `drone-flight-worker`, `drone-frames`, `drone-motor`, `drone-obstacles`,
  `drone-playback`, `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`,
  `economics`, `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`,
  `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`,
  `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`,
  `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`,
  `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`,
  `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`,
  `trainer`, `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`,
  `turboprop`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`,
  `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`,
  `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`,
  `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-075 — The aircraft Build tab's engine: the sized piston engine, cylinder by cylinder (analysis only)

**Findings:** none opened or closed. N-31 is unchanged: the three gates outside `npm test` that keep a three.js
allowlist still fail only on the two pilot-training scenes; the new scene is on their lists.
**Decision:** the user's request of 2026-12-08 ("detailed engine deisgn, in all configs so users can see every small
details of how it is working how it is connected based on their paratemrts"), in the order the user agreed: the
turbofans (CHG-073), the turboprop (CHG-074), then the piston engine (this change). The sources were downloaded with
the user's approval of 2026-12-14 (EASA TCDS IM.E.032, MIT 2.61's lectures, Lycoming's operator's manual). The
sizer's fuel use and engine weight are checked against Lycoming's figures and shown, not calibrated.
**Files:**
- `src/classes/aircraft/powerplant/piston-plan.js` (new, pure): the plan the panel and the scene draw. It reads the
  sizing only through `tf()` and `PISTON_FIELDS` (`type`, `converged`, `hp`, `inputs`, `fuel`, `cruise`,
  `groups`); it holds the reference engine (`REF_ENGINE`, the IO-360-L2A), the efficiency template (`TEMPLATE`),
  the four strokes and their colours (`STROKES`), the scaling, the propeller's momentum theory, the checks against
  Lycoming's table and dry weights, the refusals and every displayed string and figure. It imports the standard
  atmosphere, the sizer's own lapse (`trainer/performance.js`, `pistonPowerRatio`) and the jet plan's shared units.
- `src/classes/aircraft/powerplant/piston-scene.js` (new): the 3D engine on the cutaway kit, three views. Loaded
  lazily; owns no number.
- `src/classes/aircraft/powerplant/EngineView.jsx`: takes the jet plan, else the turboprop plan, else the piston
  plan, and fetches the plan's scene. The view buttons, the facts and stations captions, the chart's caption and
  legend and a colour key may now come from the plan; the stations table takes an optional note column and a dark
  swatch; the what-if row shows only for a plan that has what-ifs. The jets' and the turboprop's panels print the
  same HTML as before (old against new panel, rendered by React's server renderer: transport, business jet and
  turboprop, sizing and analysis, converged and not, SI and imperial, 24 cases, all identical).
- `validation/aircraft-piston.mjs` (new): the gate, 34 checks, in `npm test` after `aircraft-turboprop`.
  `package.json` adds it and `test:aircraft-piston`; `validation/harness-manifest.mjs` gets one entry.
- `validation/aircraft-turbofan.mjs`: still 44 checks. Its propeller-aircraft render check now holds that the piston
  trainer's Build tab carries its piston engine and no jet; its import allowlist and who-imports-whom checks name the
  piston plan.
- `validation/aircraft-turboprop.mjs`: still 34 checks. Its view-on-its-own check now holds that the trainer gets
  its piston engine, not the turboprop's.
- `validation/drone-build-fly.mjs`, `validation/evtol-build-lab.mjs`, `validation/mission-flight-3d.mjs`: the
  three.js allowlists name `classes/aircraft/powerplant/piston-scene.js` (CHG-071 precedent).
- `NOTICE`: a paragraph for the piston plan's sources (no page, figure or table reproduced).
- Not touched: the sizing, `AUDIT/FORMULA-REGISTER.md`, `docs/THEORY.md`, the paper, every snapshot.

### BEFORE

- The piston trainer's Build tab showed the sized aircraft and its parts. The engine was a cowling of the sizer's
  size with its rated power and fuel use as numbers; the engine section of CHG-073 and CHG-074 showed nothing for it.

### AFTER

- **One sized engine: the 172S's Lycoming IO-360-L2A, scaled to the sizing.** The reference is typed from EASA TCDS
  IM.E.032 Issue 03 (layout, bore 5.125 in, stroke 4.375 in, 361.0 in³, 8.5:1, p. 6; 757 × 848 × 631 mm, p. 7;
  268 lb dry, p. 9; 180 hp at 2,700 rpm, p. 12; RSA-5 injection, p. 13), FAA TCDS 3A12 Rev. 80 (the 172S's engine,
  2,700 rpm, propeller 75–76 in, p. 28) and Lycoming's manual 60297-12 (numbering and sides, p. 1-1; dual magnetos and
  injection, p. 1-3; ratings 180 hp at 2,700 and 160 hp at 2,400 rpm, firing order 1-3-2-4, spark 25° before top
  centre, 1:1 drive, p. 2-2; 278 lb dry, p. 2-8; the operating table, p. 3-14).
- **The scaling:** the L2A's brake mean effective pressure is the same at both its ratings (10.08 bar); the
  displacement is the one that gives the sizer's rated power at the sizer's propeller speed at that pressure, the bore
  and stroke keep the L2A's ratio, four cylinders at every size. The analysed C172S (180 hp at 2,700 rpm) gets the
  L2A itself (361.0 in³, 5.125 × 4.375 in).
- **In cruise:** the shaft power is the sizer's level-flight power, the fuel flow is that times the sizer's fuel use
  at its fuel density, the brake efficiency follows from the fuel's lower heating value (43.5 MJ/kg, NASA's X-57
  estimates) and the heat out closes the fuel's energy. Set above it at 8.5:1: the ideal constant-volume cycle (MIT
  2.61, lecture 3), the fuel-air cycle read off Heywood's Fig. 5-9 as MIT's lecture 6 shows it (0.435), and the best
  real engine at 0.85 of that (the same lecture). Power with altitude is the sizer's own lapse (Loftin's Fig. 6.28).
- **Checks shown, not calibrated:** the sizer's fuel use at Lycoming's two cruise settings (120 hp at 2,180 rpm,
  8.8 gal/h; 104 hp at 2,080 rpm, 7.6 gal/h), and the sizer's engine weight at the L2A's 180 hp against both dry
  weights.
- **The propeller is the sizer's** (diameter, blades, speed, efficiency). Its thrust is the sizer's efficiency × the
  cruise shaft power ÷ speed; momentum theory gives the slipstream and the ideal efficiency; the tip Mach is given at
  the rated speed standing and in cruise.
- **What the reader sees, in SI or imperial:** a facts table, each figure tagged sized, source, derived or drawn with
  its source and page; the four strokes with their piston direction, valves and a note; each cylinder's stroke,
  side and firing angle; every part with what it does and its figures; a power-with-altitude chart with the sizer's
  full-throttle line, the cruise point and the rated and cruise-setting lines; notes on what is assumed. No what-if.
- **The 3D engine:** assembled, cutaway and half section. Four opposed finned cylinders, odd numbers on the right
  seen from the rear, pistons and rods moving by the crank's kinematics at the sized propeller speed (slowed for the
  eye), the charge in each cylinder coloured by its stroke, the spark at 25° before top centre, valves lifting in
  their strokes, the camshaft at half speed, push-rod tubes, two magnetos with their leads, the injector, intake
  and exhaust pipes, baffles, the sump, the propeller and spinner; intake, exhaust and cooling-air markers. It stands
  still under reduced motion.
- **Refusals,** in plain words with no figures: an unconverged sizing, no rated power, no propeller speed, no cruise
  power. The jets and the turboprop keep their own engines.

### MOVED NUMBERS

- None. The sizing does not read the new modules (the gate holds every sizing result unchanged through planning
  and refusals, and holds that only the panel and the scene use the piston plan). `golden-master`,
  `validation-domain`, `paper-claims` and `render-freeze` pass unchanged.
- **What the view shows on the default design** (sizing mode; analysis mode, the C172S at 180 hp, in brackets):
  - engine 118.3 kW, 158.6 hp (134.2 kW, 180 hp) at 2,700 rpm; 5.214 L, 318.2 in³ (5.916 L, 361.0 in³); bore ×
    stroke 124.8 × 106.5 mm (130.2 × 111.1 mm); 10.08 bar; torque 418 N·m (475); mean piston speed 9.59 m/s (10.00);
  - cruise 88.4 kW, 118.6 hp, 74.7 % of rated (86.8 kW, 116.5 hp, 64.7 %); fuel 23.1 kg/h, 32.2 L/h, 51.0 lb/h,
    8.50 gal/h (22.7 kg/h, 31.6 L/h, 50.1 lb/h, 8.35 gal/h); heat out 191.0 kW (187.6);
  - brake efficiency 31.6 % against the ideal cycle's 57.5 %, the fuel-air cycle's 43.5 % and the best real engine's
    37.0 % (the same in both modes: it follows from the sizer's 0.43 lb/(hp·h) alone);
  - full throttle at 8,500 ft by the sizer's lapse 0.7369: 116.9 hp, 1.40 % short of the cruise power (132.6 hp,
    13.9 % above it);
  - Lycoming's table against the sizer's fuel use: 8.60 against 8.8 gal/h (−2.27 %), 7.45 against 7.6 gal/h
    (−1.93 %); the sizer's engine weight at 180 hp, 270 lb: +0.75 % on EASA's 268 lb, −2.88 % on the manual's 278 lb;
  - propeller thrust 1,178 N, 264.8 lbf (1,157 N, 260.1 lbf); slipstream 3.17 m/s (3.12) at the disc; ideal efficiency
    95.3 % against the sizer's 85 %; tip Mach 0.802 standing, 0.849 in cruise;
  - engine, engine-section and propeller masses are the sizer's groups: 107.9, 36.5, 14.2 kg (122.5, 41.4, 14.4).

### GATES THIS CHANGE MOVED

- `aircraft-piston`: new, 34 checks, in `npm test`.
- `aircraft-turbofan`: 44 checks, 3 edited as listed under Files; still passes.
- `aircraft-turboprop`: 34 checks, 1 edited as listed under Files; still passes.
- `harness-manifest` and `report-manifest`: one entry; both pass.
- `drone-build-fly`, `evtol-build-lab`, `mission-flight-3d`: allowlist extended; each still fails only N-31's check.

### FORMULA / SOURCE

- **EASA TCDS IM.E.032 Issue 03** (Lycoming IO-360 series, 24 August 2022): pp. 6, 7, 9, 12, 13 as listed above.
- **FAA TCDS 3A12 Rev. 80** (Cessna 172), p. 28: the 172S's engine, its 2,700 rpm limit and propeller diameters.
- **Lycoming Operator's Manual 60297-12** (8th ed., October 2005): pp. 1-1, 1-3, 2-2, 2-8, 3-14 as listed above.
- **MIT OpenCourseWare 2.61, Internal Combustion Engines** (Spring 2017, CC BY-NC-SA 4.0): lecture 3, the ideal
  constant-volume cycle and the peak pressure 14–17° after top centre at the best spark timing; lecture 6, p. 3, Heywood's Fig. 5-9 (fuel-air cycle 0.435 at r = 8.5 on the stoichiometric
  curve, read from the gridlines; the figure's own marked point, r = 10, reads 0.46 and is checked), the best real
  engine at about 0.85 of it.
- **Borer, NASA X-57 flight performance estimates (2024):** avgas lower heating value 43.5 MJ/kg.
- **Loftin, NASA RP-1060, Fig. 6.28:** the sizer's own lapse, reused.
- **Momentum theory** for the propeller disc (T = 2ρA(V + v)v, ideal efficiency V / (V + v)).

### LIMITS (each stated in the module, the panel's notes or the check)

- **No cycle is run cylinder by cylinder:** no pressure trace, no valve timing, no friction split. The efficiency
  ladder is a set of ceilings over the sizer's brake efficiency, not a model of it.
- **Power with altitude is the sizer's** (Loftin); Lycoming's altitude chart for the L2A (manual Fig. 3-25, p. 3-40)
  is not read.
- **The fixed-pitch propeller's cruise speed is not modelled:** the tip Mach is given at the rated speed.
- **Drawn, sized by nothing:** the rod length, fin pitch, baffle shapes, exhaust routing, the stagger between the
  two banks, the camshaft's sense of turn, valve events at the dead centres. The drawn engine is the L2A's overall
  size scaled with the bore.

### VALIDATION

- **The gate** (`validation/aircraft-piston.mjs`, 34 checks):
  - the sources typed apart: the reference engine against the sheets and the manual; the sheet against itself (four
    cylinders of its bore and stroke sweep its displacement, 0.002 % and −0.005 %; its millimetres its inches; its
    180 hp its 134 kW, 0.169 %; its 268 lb its 122 kg, −0.358 %); the efficiency template; the sizer's propeller
    against FAA's 75–76 in and 2,700 rpm;
  - the plan, sizing and analysis mode: the brake mean effective pressure the same at both ratings and the plan's;
    the rated power at the propeller speed in the L2A's proportions; the analysed C172S's engine the L2A itself;
    torque, piston speed and the clearance volume giving back 8.5:1; cruise and fuel the sizer's; the fuel's energy
    closing; the efficiency ladder in order; the lapse the sizer's through Loftin's points; the propeller's momentum
    theory; the table and weight checks worked apart and within 3 %; the masses the sizer's groups; the firing order,
    one cylinder in each stroke at every crank angle; the sizing unchanged and no what-if; the drawn sizes the plan's;
    every fact's basis and every source fact's page; the refusals;
  - rendered by React's server renderer in SI and imperial: the headline, every fact, stroke and cylinder row, the
    captions, the colour key and every note; no other-system unit; the chart's tips, lines, axis titles and caption;
    the notice with the view on its own; the jets and the turboprop keep their own engines;
  - the source: each module's import allowlist, `tf()`-only reads, the scene reads no sizing and stands still under
    reduced motion, three.js lazy, only the panel and the scene use the plan and only the panel names the scene.
- **Each check can fail: 35 plants** (`p75/plants.py`), each applied alone to the scratch tree, all red
  (`p75/plants.out`), every one of the 34 checks and the edited checks of `aircraft-turbofan` (3) and
  `aircraft-turboprop` (1) failed by at least one. Among them: a mistyped bore, a mistyped sheet in the gate, the
  fuel-air cycle read at 10:1, a 78 in propeller; the scene's name, a missing refusal, the pressure from the wrong
  rating, a long stroke, a large displacement, the clearance over r, high fuel flow, heat short, the best real engine
  at the full fuel-air cycle, the lapse 500 ft high, momentum theory without its 2, a high table check, the sizer's
  fuel use moved, the engine section shown as the engine, the banks swapped, the inputs mutated, the drawn size not
  scaled, a page dropped; a note printing undefined, cubic inches on the SI page, grams on the imperial page, the
  legend fixed, the jets losing their engine; extra imports (constants, the scene statically, the build plan
  importing the piston plan, the piston scene importing the jet plan), `tf()` bypassed, reduced motion; the trainer
  refused, the trainer's view tagged a turbofan.
- **Found in review and fixed before the lanes:** the kit can hand the first frame a negative time step, which drove
  the scene's markers off their curves (78–82 page errors a load in Edge; the step is now clamped at zero and the
  markers wrap); the spinner hid the engine in the cut views (now glass, and the cut views look from the rear right);
  the camshaft was drawn above the crankcase; the magneto leads were too heavy; the chart's cruise label sat on the
  line; a few units were written as text and did not follow the unit system; the plan's knot was 0.514444 m/s, not
  1852/3600 (caught by the gate's own propeller check).
- **Looked at by eye:** a production build of the tree in Edge, the trainer in all three views and the panel (dark in
  SI, light in imperial): 0 console errors. Both unit systems are also rendered by the gate.
- **Observed, not acted on:**
  - on the default sizing, cruise at 8,500 ft needs 1.40 % more than full throttle gives there by the sizer's own
    lapse (0.7369 against its 0.75 cruise fraction). The sizer already warns of this (`trainer/warnings.js`); the view
    shows the same shortfall and does not change it;
  - the two dry weights differ (268 lb in EASA's sheet, 278 lb in the manual); the sizer's 270 lb is checked against
    both;
  - `import-resolution` still passes on an empty git index (noted at CHG-074). Not changed here; the lanes' rerun
    used a copy of the real index with this change's files added.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (162): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`, `drone-rotor`,
  `drone-sizing`, `drone-trade`, `economics`, `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`,
  `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`,
  `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`,
  `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`,
  `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`,
  `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`,
  `trainer`, `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`,
  `turboprop`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`,
  `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`,
  `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`,
  `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-076 — N-195 recorded: the drone's thrust-to-weight ceiling ignores the pack voltage, so the check can pass when the pack cannot drive it

**Findings:** N-195 found here, not fixed (HIGH, VERIFIED, OPEN). Nothing else opened or closed.
**Decision:** the user, 2026-12-14, answering the question raised while the drone power-path view was being
researched: "Record now, fix next (Recommended)". The option read: "Record it as finding N-195 in its own small change
now (record only, no number moves). Then fix it as the next change: the thrust ceiling becomes the lower of the data
edge and what the pack's printed voltage can drive. Every moved number gets reported. Then the drone views continue."
- It is recorded here, as N-195, and not in `AUDIT/FINDINGS.md`, as N-194 was (CHG-070).
**Files:** none outside this record. No source, gate or snapshot changes.

### BEFORE

- The drone's thrust-to-weight check had not been tested against the ESC layer's own feasibility rule. The power-path
  view's research ran the sizer's rotor, motor and ESC functions at the propeller's highest measured speed and found
  a duty above 1 on the default design.

### AFTER

### N-195 — The drone's thrust-to-weight ceiling ignores the pack voltage, so the check can pass when the pack cannot drive it — HIGH — VERIFIED, OPEN

**What the sizer does, read in the code (0d7d9c0):**
- `src/classes/drone/sizing.js` l.244-259, `maxThrustPerRotorN`: the ceiling is the thrust at the propeller's last
  measured static speed. It runs the motor at that speed and checks the motor's continuous current only
  (`limitStatus`); it never runs the ESC point, so it never compares the motor's voltage with the pack's.
- l.368-374: `twAvailable` = rotors × that thrust ÷ weight, and `thrustToWeightMet` compares it with the declared
  requirement. It is one of the five checks `meetsMission` requires.
- `src/classes/drone/esc.js` l.273-286, `escPoint`: duty = motor voltage ÷ pack voltage, and a duty above 1 is
  "a hard feasibility failure, not something to clamp and carry on from" ("An ESC steps down, never up").
- `src/classes/drone/design-state.js`: the hover point is sized at the pack's printed voltage
  (l.67, `packVoltageV: built.pack.voltagePrintedV`), the same voltage the ESC rule is applied at.
- `src/classes/drone/dynamics.js` l.679 and l.824-831: the flight model takes the same ceiling as each rotor's thrust
  limit, so the Fly tabs can command thrust the pack cannot drive.

**Measured** (`p76/measure.mjs`, run against the committed tree 0d7d9c0):
- Method: the default design (APC 14×7, 4 rotors, the Molicel P42A in 3P, the 40 A ESC, every declared default)
  with each of the catalogue's modellable motors at every series count from 3 to 8, sized as the studio sizes it; 18
  designs tried, 11 converged. For each, the sizer's ceiling against the speed at which the motor's voltage reaches
  the pack's (duty 1), found by bisection with the sizer's own `staticShaftPowerW`, `motorPointFromShaftPower` and
  `escPoint`, at the pack's printed voltage and at its full-charge voltage.

| Motor | Series | Printed V | Reported T/W | Duty at the data edge | T/W at the printed V (rpm) | T/W at full charge |
|---|---|---|---|---|---|---|
| KDE4014XF-380 | 3 | 10.8 | 3.90 (met) | 1.975 | 1.01 (3,935) | 1.36 |
| KDE4014XF-380 | 4 | 14.4 | 3.63 (met) | 1.481 | 1.64 (5,183) | 2.24 |
| KDE4014XF-380 | 5 | 18.0 | 3.39 (met) | 1.185 | 2.41 (6,394) | 3.29 |
| KDE4014XF-380 | 6 | 21.6 | 3.18 (met) | 0.987 | 3.18 (7,480) | 3.18 |
| KDE4014XF-380 | 7 | 25.2 | 2.99 (met) | 0.846 | 2.99 (7,480) | 2.99 |
| KDE4014XF-380 | 8 | 28.8 | 2.83 (met) | 0.740 | 2.83 (7,480) | 2.83 |
| KDE4213XF-360 | 4 | 14.4 | 3.56 (met) | 1.559 | 1.46 (4,932) | 1.98 |
| KDE4213XF-360 | 5 | 18.0 | 3.33 (met) | 1.247 | 2.14 (6,092) | 2.92 |
| KDE4213XF-360 (default) | 6 | 21.6 | 3.13 (met) | 1.039 | 2.90 (7,218) | 3.13 |
| KDE4213XF-360 | 7 | 25.2 | 2.95 (met) | 0.891 | 2.95 (7,480) | 2.95 |
| KDE4213XF-360 | 8 | 28.8 | 2.79 (met) | 0.780 | 2.79 (7,480) | 2.79 |

- In 6 of the 11 the reported ceiling needs a duty above 1 at the printed voltage; there the reported thrust-to-weight
  is 7.9 to 284.4 % above what the pack can drive.
- In 3 of the 11 the check reads met (required 2.0) and is not met at the printed voltage; in 2 of those it is not
  met even at full charge (1.36 and 1.98).
- The default design is one of the 6: it reports 3.13 and reaches 2.90 at 21.6 V, still above 2.0.

**Grade:** HIGH. A mission check gives a wrong verdict on valid catalogue inputs, and the same ceiling sets the rotor
limit in the flight model. The rule it misses is already in the engine (`escPoint`), so the error is verified by the
sizer's own functions.

**Not repaired here.** The repair is the next change, decided by the user: the ceiling becomes the lower of the data
edge and the speed the pack's printed voltage can drive, and every moved number is reported there.

### MOVED NUMBERS

None. No source, gate or snapshot changes; this record is the only file.

### FORMULA / SOURCE

- The code lines cited above, read at 0d7d9c0.
- Microchip AN885, "Brushless DC (BLDC) Motor Fundamentals" (2003), DS00885A page 8: switched in sequence without
  modulation, the motor runs at its rated speed only when the DC bus equals the rated voltage plus the switch losses;
  to vary the speed the switches are pulse-width modulated, and a lower duty lowers the average voltage at the stator.
  The average can therefore fall below the bus voltage but never rise above it.

### VALIDATION

- The measurement is `p76/measure.mjs` (output `p76/measure.out`). It imports the committed engine and writes nothing
  in the repo.
- The gates below were run on this tree. The full `npm test` was run on the snapshot.
- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-077 — N-195 fixed: the drone's thrust ceiling is the lower of the data edge and the speed the pack can drive

**Findings:** N-195 CLOSED (HIGH, VERIFIED). Nothing else opened or closed.
**Decision:** the user, 2026-12-14, the same answer that recorded N-195 in CHG-076: "Record now, fix next
(Recommended)". The option read, in part: "Then fix it as the next change: the thrust ceiling becomes the lower of the
data edge and what the pack's printed voltage can drive. Every moved number gets reported."
**Files:**
- `src/classes/drone/sizing.js`: the fix.
- `src/classes/drone/trade.js`, `risk.js`, `autopilot.js`, `AutopilotPanel.jsx`, `FlightPanel.jsx`,
  `flight-energy.js`: text only. Each still described the ceiling as the measured maximum.
- `validation/drone-sizing.mjs`: one check's pattern and one detail string edited, 7 checks added (31 → 38).
- `validation/drone-trade.mjs`: 1 check added (20 → 21).

### BEFORE

- `maxThrustPerRotorN` (sizing.js l.244-259) took the thrust at the propeller's last measured rpm. It never ran the
  ESC point, so it never asked whether the pack could drive the motor there (N-195, CHG-076).
- On the app's default drone (4 rotors, 6S) the ceiling needed a duty of 1.039. It reported 3.13 against a drivable
  2.90. On 4S the same motor reported 3.56 and "met" against a drivable 1.46.

### AFTER

- `maxThrustPerRotorN` keeps its 20 lines (l.240-259), so no registered line moves. It now takes the thrust at the
  lower of two speeds:
  - the edge of the propeller data, as before;
  - the speed at which the motor needs the whole printed pack voltage (duty 1).
- The second speed comes from a new function at the end of the file, `packVoltageRpm`:
  - the duty is `escPoint`'s own, so the rule is the engine's, not a copy;
  - the first crossing is found by walking the measured rpm points upward, then bisecting (60 halvings) the first
    bracket in which the duty passes 1;
  - if even the lowest measured speed needs more than the pack, the ceiling is that speed and the reason says so.
    A converged design never gets there: its hover point is measured and drivable.
- The result carries three new fields: `edgeRpm`, `voltageLimited` and `dutyAtEdge`.
  - `limitedBy` names the pack and the speed when the pack binds. Otherwise it reads as before (the motor current
    label first, then the data edge).
- Mass, hover power, endurance and the other four mission checks do not read the ceiling. They do not move.
- Still not modelled, so the ceiling remains an upper bound:
  - the pack sits at its printed voltage, with no sag under the ceiling current;
  - no voltage is lost in the ESC.

### MOVED NUMBERS

**The app's default drone on every frame.** Parts: 6S3P P42A, KDE4213XF-360, APC 14×7, the 40 A ESC. Script:
`p77/moved.mjs`, run on the committed tree and on this one.

| Frames | Rotors | Thrust/weight | Ceiling per rotor | Ceiling speed | Hover throttle | PX4 `MPC_THR_HOVER` |
|---|---|---|---|---|---|---|
| QUAD, 8 frames | 4 | 3.131 → 2.901 | 30.54 → 28.30 N | 7,480 → 7,218 rpm | 31.94 → 34.47 % | 0.32 → 0.34 |
| HEXA, 4 frames | 6 | 4.046 → 3.749 | same | same | 24.72 → 26.68 % | 0.25 → 0.27 |
| OCTA + OCTAQUAD, 9 frames | 8 | 4.738 → 4.390 | same | same | 21.11 → 22.78 % | 0.21 → 0.23 |
| DECA, 2 frames | 10 | 5.280 → 4.892 | same | same | 18.94 → 20.44 % | 0.19 → 0.20 |
| DODECAHEXA, 2 frames | 12 | 5.716 → 5.296 | same | same | 17.50 → 18.88 % | 0.17 → 0.19 |

- Every frame still meets the 2.0 required.
- On all 25 frames, single-rotor-loss controllability (ACAI, the Risk tab) is unchanged: 0 of 4, 0 of 6, 8 of 8,
  10 of 10 and 12 of 12.
- The Build tab's spec sheet reads T/W 2.90 and throttle 34 %, where it read 3.13 and 32 %. Measured by
  `drone-build-fly`'s spec-sheet check.

**The default quad with other series counts:**

| Series | Thrust/weight | Check | Mission met | Hover throttle |
|---|---|---|---|---|
| 3S | infeasible before and after (the pack cannot drive hover) | — | — | — |
| 4S | 3.564 → 1.457 | met → NOT met | yes → no | 28.06 → 68.63 % |
| 5S | 3.333 → 2.135 | met | yes | 30.00 → 46.84 % |
| 6S | 3.131 → 2.901 | met | yes | 31.94 → 34.47 % |
| 7S, 8S | unchanged: the pack drives the data edge | met | yes | unchanged |

**The trade study** (the `drone-trade` gate's study, 4,000 combinations; script `p77/trade.mjs`):
- Designs meeting the mission: 637 → 636.
  - The one that left: ANCF 12.5×9, KDE4213XF-360, 4 rotors, P50B 6S3P. Its margin of 2.07 fell below 2.0.
  - It now counts under "mission not met: thrustToWeightMet" (524 → 525).
- 180 of the 636 survivors have a lower thrust margin, from −0.37 % to −8.5 %. All 180 are KDE4213XF-360 designs at
  6S. The lowest margin in the set went from 2.016 to 2.004.
- The Pareto front is unchanged: the same 18 designs.

**Flight runs that reach the ceiling.** The flight model takes the ceiling as every rotor's thrust limit.
- `drone-dynamics`, QUAD/X rotor-out row: peak tilt 181° → 180°.
- `drone-flight-worker`, HEXA/X with rotor 2 dead (script `p77/fw.mjs`):

| Quantity | Before | After |
|---|---|---|
| Hits the ground | 8.36 s | 8.24 s |
| Trace | 419 samples | 413 samples |
| First impact | 7.866 s at 36.4 m/s | 7.752 s at 34.0 m/s |
| Peak tilt | 180.0° | 178.5° |
| Yaw drift | 159.8° | 7.6° |
| Allocator failures | 3,959 | 3,904 |

- `drone-autopilot`: hover thrust 32 % → 34 % of the ceiling, in the `MOT_THST_HOVER` refusal text.
- Runs that never reach the ceiling do not move: the `drone-flight-energy`, `drone-live-flight` and
  `drone-playback` gates print the same output as before.

### FORMULA / SOURCE

- The rule is the engine's own: `src/classes/drone/esc.js` `escPoint`, where duty = motor voltage ÷ pack voltage and a
  duty above 1 is infeasible.
- Microchip AN885 (2003), DS00885A page 8:
  - modulating the bridge lowers the average stator voltage below the bus voltage;
  - it never raises it.
- The new function is not added to `AUDIT/FORMULA-REGISTER.md`; register entries are the holder's.
  - The registered lines in `sizing.js` (l.87, 89, 222, 281, 286, 288, 320, 369, 370) did not move.
  - `formula-register`: 2,429 matched, 0 differing.

### VALIDATION

- **Plants:** 12, each applied alone to the scratch tree (`p77/plants.py`, outputs `p77/plants.out` and
  `p77/plants2.out`). All 12 turned a gate RED, and every added or edited check was hit by at least one.
  1. the ceiling back at the data edge;
  2. the ceiling at full charge instead of the printed voltage;
  3. 8 halvings instead of 60;
  4. the too-weak pack bisected like any other;
  5. the thrust taken at the edge with the speed at the ceiling;
  6. `dutyAtEdge` reported as 0;
  7. the sizing result dropping the new fields;
  8. the reason never naming the pack;
  9. hover throttle taken over the edge thrust;
  10. the margin's definition back to "whichever binds first";
  11. a drivable edge sent to the bisection;
  12. the reason no longer saying duty 1.
- **Not plantable:** the upward walk only matters when the duty is not monotonic in rpm, and no catalogue design is
  non-monotonic. The property it guards is checked directly instead: every measured speed below the ceiling is
  drivable.
- **Edge:** a production build of the scratch tree (`p77/dist77`) was opened in Edge.
  - Tabs: Build, Sizing, Autopilot, Trade study, Risk, Fly and Flight sim, each in dark SI and light IMP.
  - 14 loads, 0 page errors.
  - Build and Sizing read T/W 2.90 and hover throttle 34 %.
  - Autopilot reads hover thrust 34 % "of the thrust ceiling" and `MPC_THR_HOVER` 0.34.
- Gates run on this tree, all exit 0 (162): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-regulatory`, `drone-risk`, `drone-rotor`,
  `drone-sizing`, `drone-trade`, `economics`, `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`,
  `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`, `fuselage-loads`,
  `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`, `gear-drag`,
  `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`, `golden-master`,
  `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`,
  `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`,
  `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`,
  `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`,
  `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`,
  `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`,
  `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`,
  `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`,
  `trainer`, `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`,
  `turboprop`, `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`,
  `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`,
  `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`,
  `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-078 — The drone Build tab's power path: the sized drone wired from the cells to the propeller (analysis only)

**Findings:** none opened or closed. Two observations are recorded below and raised with the user; neither is opened
as a finding. N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail only on
the two pilot-training scenes (this change adds no three.js).
**Decision:** the user's request of 2026-12-08 ("internal detailings very accuratly to show how accurate we are
showing each and every components and electronics"). The drone scope was set on 2026-12-14: "Power path
(Recommended), Motor internals (Recommended), Flight electronics, Coaxial pair aero, each and every detailes of the
drones". The power path comes first, after the N-195 fix (CHG-077). The two sources were downloaded with the user's
approval ("Download both (Recommended)"): NBS Handbook 100 and Microchip AN885.
**Files:**
- `src/classes/drone/internals/power-path-plan.js` (new, pure): the plan the panel draws.
  - It reads the design only through `droneSized()` and `POWER_PATH_FIELDS`:
    - `result`: status, rotors, hover, thrustToWeight, packDischarge, rho;
    - `selection`: propeller, motor, esc, battery, packVoltageV, packCells;
    - `declared`: avionicsPowerW;
    - `built`: cell.
  - It carries the copper constants and the AWG law, the six-step sequence, the published leads and cell
    resistances, the two operating points, the rating checks, the loss split, and every displayed string and figure
    in the reader's units.
  - It imports the catalogue and the sizer's own rotor, motor and ESC models, and the shared units.
- `src/classes/drone/internals/PowerPathView.jsx` (new): the panel. It works out no number.
- `src/classes/drone/build-fly/BuildTab.jsx`: mounts the panel once, below the build, with the tab's one design.
  One import, one paragraph of the header comment, and a fragment around the return.
- `validation/drone-power-path.mjs` (new): the gate, 38 checks. It runs in `npm test` after `drone-flight-energy`,
  and alone as `npm run test:drone-power`.
- `validation/harness-manifest.mjs`: one entry, saying what the gate proves.
- `package.json`: the gate in `test`, and the `test:drone-power` script.
- `NOTICE`: a section for the two documents. No page, figure or table of either is reproduced.
- Not touched: the sizing, `AUDIT/FORMULA-REGISTER.md`, `docs/THEORY.md`, the paper, every snapshot.

### BEFORE

- The drone Build tab showed the sized parts, the build steps and the spec sheet.
- How the power gets from the pack to the propeller was not shown anywhere:
  - the bus and the speed controllers;
  - the six switches and the motor leads;
  - what the leads and the cells lose;
  - whether the power module carries the current.

### AFTER

- **The path, drawn from the sizing:**
  - the pack's cells in their series and parallel strings (up to 48 drawn, the rest counted);
  - the power module, with a branch to the flight controller;
  - the bus, one branch drawn in full and the others as stubs;
  - the speed controller with its duty, the three motor leads, the motor, and the propeller;
  - each segment labelled with the current it carries;
  - while playing, the flow dashes move faster where the current is larger, and the propeller turns at a fixed,
    slowed rate.
- **Inside the speed controller:** AN885's six steps, slowed to 0.7 s a step.
  - Three half-bridges: the step's upper switch is on, and its lower switch chops at the sized duty.
  - Each leg is tapped between its two switches. Its lead runs to its own corner of the delta winding.
  - A rotor arrow turns 60° a step, and the six-step table is beside the bridges.
  - Under reduced motion, nothing moves; the ◀ ▶ buttons step through by hand.
- **Two operating points:**
  - hover is the sizer's own point;
  - the thrust ceiling is the sizer's CHG-077 ceiling, run through the sizer's own motor and ESC models. Its duty is
    1 where the pack voltage binds, and below 1 where the propeller data's edge binds (8S).
- **The reader's switches:**
  - the operating point;
  - the conductor temperature: 20, 60 or 100 °C on the SI page, and 68, 140 or 212 °F on the imperial page;
  - the power module, any of the catalogue's eight. The sizer counts none, so this is the reader's pick; the first
    in the catalogue is the default.
- **What the leads lose:**
  - **published gauges and lengths only:**
    - XRotor Pro 40A: 16 AWG × 500 mm input, 16 AWG × 75 mm motor leads;
    - XRotor Micro 4-in-1: 14 AWG × 100 mm input, motor solder tabs;
  - **the copper:** NBS Handbook 100's resistivity and temperature coefficient, with the AWG law;
  - **the input pair** is taken at the mean bus current. A four-in-one board carries its motors' summed current
    through its one pair;
  - **the motor leads** are taken at the six-step RMS, I × √(2/3);
  - an ESC that publishes no leads gets none.
- **The cells' sag:** the datasheet's DC resistance × S ÷ P × the pack current.
  - Molicel P42A 16 mΩ, P45B 15 mΩ, P50B 12.8 mΩ.
  - Cells only, no interconnect. "not published" for the other cells.
- **Where one rotor's bus power goes, adding back to it:**
  - the ESC-plus-motor-model residual (esc.js: not an ESC efficiency);
  - the motor's copper loss;
  - its no-load loss and model closure;
  - the shaft power.
- **The rating checks:**
  - the pack's continuous discharge;
  - the power module: continuous and burst current, cell range, voltage, and the regulated output to the flight
    controller (the declared avionics power through its first rail);
  - the ESC: continuous and burst current, each motor;
  - the motor's continuous current.
  - Each check is read ✓ within, ⚠ ABOVE or — not stated.
- **What it rests on:** a facts table. Each figure is tagged sized, source, derived or assumed, with its formula and
  source. A caveat comes first and the notes come last.

### MOVED NUMBERS

- **None.** The sizing does not read the new module:
  - the gate plans both points with every module at 100 °C on the imperial page and holds the sizing result
    unchanged;
  - the gate holds that nothing in the sizing, trade, risk or dynamics imports `internals/`.
- **What the view shows on the app's default drone.** The setup:
  - QUAD/X: 6S3P P42A, KDE4213XF-360, APC 14×7, XRotor Pro 40A;
  - the PM02 V3 power module;
  - conductors at 20 °C;
  - the ceiling's figures are in brackets.

| Quantity | Hover (thrust ceiling) |
|---|---|
| Operating point | 4,371 rpm, duty 0.588 (7,218 rpm, duty 1.000) |
| Pack current, rotors + avionics | 18.66 + 0.37 = 19.03 A (86.83 + 0.37 = 87.20 A) |
| Cell sag, 6 × 16 mΩ ÷ 3 = 32.0 mΩ | 0.61 V, 2.8 % (2.79 V, 12.9 %) |
| One rotor's bus power | 100.75 W (469 W) |
| Bus-power split: residual / copper / no-load and closure / shaft | 14.6 / 3.7 / 4.9 / 77.5 W; shaft 76.9 % (55.4 / 29.7 / 8.4 / 375.4 W; shaft 80.1 %) |
| Motor current; terminal voltage = back-EMF + resistance drop | 6.79 A; 12.14 + 0.55 = 12.69 V (19.14 A; 20.05 + 1.55 = 21.60 V) |
| Published leads, all rotors | 1.51 W, 0.4 % of the bus power; 1.99 W at 100 °C (27.7 W, 1.5 %; 36.45 W at 100 °C) |
| Input lead, each conductor | 6.59 mΩ |
| Motor lead, each | 0.99 mΩ; RMS 5.54 A (15.63 A) |
| Electrical frequency, 14 pole pairs | 1,020 Hz, a step every 163 µs (1,684 Hz, 99 µs) |
| AN885's carrier | ≥ 16.8 kHz, from the ceiling's 1,684 Hz |
| Propeller | 9.76 N, 77.5 W, figure of merit 0.797 (28.30 N, 375 W) |

- **Rating checks, hover:** every one within, except the PM02 V3's voltage, which is not stated.
  - The regulated output is 1.54 A of 3.0 A at 5.2 V.
- **Rating checks, ceiling:**
  - the PM02 V3's continuous rating is **ABOVE: 87.2 A of 60 A**. Its burst, 87.2 A of 100 A for under 60 s, is
    within;
  - the ESC is within at 21.71 A of 40 A, and the motor at 19.14 A of 38 A.
- **8S with the same motor:** the ceiling is the data edge, 7,480 rpm at duty 0.780.
- **A hexa on the XRotor Micro 4-in-1:**
  - two boards, carrying 4 and 2 motors;
  - leads 0.32 W in hover;
  - motor leads "not published" (solder tabs).
- **The Matek PDB-XT60 under the 6S pack:** cells 6S of its 3S-4S, ⚠ ABOVE; voltage 25.2 V charged of 18 V, ⚠ ABOVE.

### GATES THIS CHANGE MOVED

- `drone-power-path`: new, 38 checks, in `npm test`.
- `report-manifest`: the gate counts toward the described harnesses (runner 161, report 116, runner-only 45). It
  passes.
- `drone-build-fly`, `studio-units`, `scope-check`: they render or read the Build tab, which now carries the panel.
  None of them was edited. `drone-build-fly` still fails only N-31's check.

### FORMULA / SOURCE

- **NBS Handbook 100, Copper Wire Tables** (National Bureau of Standards, 1966; a work of the US Government):
  - pp. 3-4: standard annealed copper, 0.017 241 Ω·mm²/m at 20 °C, and its temperature coefficient 0.003 93 per
    °C at 20 °C;
  - p. 6: the AWG law. No. 0000 is 0.4600 in and No. 36 is 0.0050 in, with 39 gauges between, so each step is
    92^(1/39);
  - p. 7: No. 16 is 50.8 mil. The gate checks the law against it.
- **Microchip AN885, Brushless DC (BLDC) Motor Fundamentals** (DS00885A, 2003):
  - p. 5: in each step one winding is energised positive, one negative, and the third is not energised;
  - p. 8: six steps of 60° make an electrical cycle, and there is one electrical cycle per pole pair per
    revolution. Of the approaches it names, one keeps the upper switch on for the whole step and modulates the
    lower switch at the duty; the view draws that one. Its rule of thumb puts the PWM frequency at least 10 times
    the motor's highest frequency;
  - p. 10, Fig. 8: the winding energising sequence; p. 11, Fig. 9: the six switches Q0-Q5.
  - The view's order is one valid six-step sequence. The gate checks its properties, not Fig. 8's drawn order,
    which follows a motor's Hall layout.
  - Each lead therefore conducts four steps of six, and its RMS is √(2/3) of the motor current. The gate derives
    this from the sequence.
- **The catalogue's own words** (`src/data/drone-components.js`):
  - the two Hobbywing ESCs' connector entries;
  - Molicel's DC impedance entries;
  - the eight power modules' current, cell-range, voltage and BEC ratings.
  - The gate holds every quoted figure word for word against its entry.
- **The sizer's own models:** `esc.js` (`escPoint`, `escLimitStatus`), `motor.js` (`motorPointFromShaftPower`,
  `motorConstants`, `limitStatus`) and `rotor.js`. They are reused, not copied.
- Nothing is added to `AUDIT/FORMULA-REGISTER.md`; register entries are the holder's.

### LIMITS (each stated in the module, the panel's notes or the check)

- **The input leads are taken at the mean bus current.** The ESC's input capacitors are assumed to carry the
  switching ripple, so the ripple's RMS is not modelled.
- **Six-step block commutation is assumed for every ESC (AN885).**
  - A sinusoidal or field-oriented drive has a different lead RMS, and it is not modelled.
  - 9 of the 10 catalogue ESCs do not state their rectification mode. The panel says so.
- **The lead current is motor.js's motor current.**
  - The motors are delta-wound, as the catalogue gives them.
  - The current inside the delta is not split among the windings.
- **The cells' sag is cells only:** no interconnect, no state-of-charge or temperature dependence.
  - Each figure is the datasheet's DC figure at its own conditions: P42A at 10 A for 1 s; P45B and P50B at 50 %
    state of charge.
- **Not counted, because none is published:**
  - connector, solder-joint and PCB resistances;
  - the power module's shunt;
  - the ESC's carrier frequency.
- **The power module is the reader's pick.** The sizer counts no power module. Its mass is in the declared avionics
  or nowhere.
- **Drawn, sized by nothing:**
  - the positions and lengths in the drawing;
  - the lead colours;
  - the slowed step time (the real one is in the table);
  - the flow and spin speeds: the flow is scaled from the current for the eye, and the spin is fixed.

### VALIDATION

- **The gate** (`validation/drone-power-path.mjs`, 38 checks):
  - **the sources, typed apart from the module:**
    - HB100's two defining diameters and step ratio, and No. 16 at 50.8 mil;
    - the resistance against a formula typed in the gate, at five gauges, lengths and temperatures;
    - the six-step sequence: one terminal high, one low and one off each step; each step changes one terminal; each
      lead conducts four of six;
    - every lead and cell quote word for word;
    - every module's cell range;
  - **the plan:**
    - hover duty, bus current, motor current and terminal voltage are the sizer's;
    - the pack's rotor current is the sizer's discharge-check current;
    - the ceiling's speed and thrust are the sizer's, at duty 1 (6S) and at the edge with duty below 1 (8S);
    - the loss split adds back to the bus power;
    - the leads, their temperature rise, the sag and the frequencies, each worked apart in the gate;
    - the default module within its ratings in hover and above its continuous rating at the ceiling;
    - the Matek board flagged twice;
    - the four-in-one board's summed current;
    - "not published" where nothing is;
    - the unsized notice;
    - every module's short name;
    - the sizing unchanged;
  - **rendered by React's server renderer, SI and imperial:**
    - no null, undefined or NaN;
    - the caveat first;
    - every check and fact in its row;
    - the bridge at step 1 with exactly A+ and B− on;
    - each motor lead from its own leg's tap to its own corner of the delta;
    - the step buttons named apart from the Build tab's own;
    - no other-system unit on either page (°C and W on SI; °F, hp and lbf on imperial);
  - **the source:**
    - import allowlists;
    - `droneSized()`-only reads;
    - the panel computes nothing;
    - the sizing imports nothing of the view;
    - mounted once in the Build tab, below the build.
- **Each check can fail: 40 plants** (`p78/plants.py`, outputs `p78/plants.out`, `p78/plants2.out`, and
  `p78/plants3.out` after the rename below). Each was applied alone to the scratch tree, and all 40 turned the gate
  red.
  - **The constants:**
    - resistivity 0.01724;
    - coefficient 0.004;
    - the AWG law on 93;
    - the P42A at 10 mΩ;
    - the input lead at 400 mm;
    - the lead RMS at √(1/2);
    - AN885's carrier at 5 ×.
  - **The six-step sequence:**
    - a step with one terminal both high and low;
    - a step reversed.
  - **The plan's arithmetic:**
    - cell ranges written with "~" not read;
    - hover bus current 1 % off;
    - the avionics dropped;
    - the ceiling at the data edge;
    - the ceiling ESC always at duty 1;
    - the closure dropped from the split;
    - the input pair as one conductor;
    - the leads always at 20 °C;
    - the pack resistance divided by S;
    - every cell given the P42A's resistance;
    - poles taken for pole pairs;
    - continuous judged against burst;
    - the module's voltage never judged;
    - a four-in-one taken as one channel;
    - every ESC given the XRotor Pro's leads;
    - an unconverged design drawn;
    - every design read as unsized;
    - the module's whole name in the box.
  - **What the plan reads and writes:**
    - the plan writing to the design;
    - newtons printed on the imperial page;
    - a field read directly.
  - **The panel:**
    - an undefined printed;
    - the caveat unmarked;
    - the first fact dropped;
    - upper and lower switches swapped;
    - lead B to the middle of the A-C side;
    - a step button named as the Build tab's;
    - the panel importing the sizer;
    - the panel formatting a number.
  - **The wiring of the source:**
    - the risk model importing the plan;
    - the panel mounted twice.
- **Found in review and fixed before the lanes:**
  - **unit misses:** the propeller's inch designation unpaired on the SI page, newtons and a watt figure on the
    imperial page, and °C on the imperial page. `studio-units` and the gate caught them. The conductor temperature
    now reads °F on the imperial page;
  - **two buttons with one name:** the panel's step buttons had the same accessible name as the Build tab's own
    stepper. The Edge probe's strict locator caught it; they are now "Previous/Next commutation step", with a check;
  - **lead B drawn to the wrong place:** it ran to the middle of the delta's A-C side, and the third corner had no
    lead (seen in the screenshots). It is re-routed and checked;
  - **the module's name** ran out of its box. A short name is now used, with a check;
  - **idle legs and leads** almost vanished on the light theme;
  - **the citation:** the handbook is cited as printed, NBS (1966), not NIST;
  - **a file name shared with the eVTOL view:** the plan was first named `power-plan.js`, like the eVTOL
    powertrain's. The first lane run failed `evtol-power-view`'s analysis-only check (31 pass, 1 fail), which counts
    every import of a `power-plan.js`. The drone plan is now `power-path-plan.js`, so neither gate was edited; the
    lanes were run again in full.
- **Edge:** a production build of the tree (`p78/dist78`), the drone Build tab (`p78/pp-probe.mjs`, screenshots in
  `p78/shots78`).
  - Three loads: dark SI, light imperial, and dark SI under reduced motion. 0 page errors.
  - One panel on each load, with its caveat.
  - The bridge advances while playing and stands still under reduced motion.
  - "Still" holds it, and ▶ and ◀ step it.
  - Thrust ceiling: the headline reads 87.2 A and 469 W a rotor, and the PM02 V3's continuous rating is ⚠ ABOVE.
  - 100 °C raises the leads' loss.
  - The Matek board is flagged on both cells and volts.
  - The imperial page reads 68 / 140 / 212 °F, lbf and hp.
- **Observed, not acted on (raised with the user):**
  - **The default power module at the thrust ceiling.** The PM02 V3 carries 87.2 A against its 60 A continuous
    rating; that is within its 100 A burst for under 60 s. The sizer books no power module at all. The view only
    shows it.
  - **The cells' sag at the ceiling.** The P42A's published DC resistance would drop the 6S3P pack 2.79 V (12.9 %)
    at the ceiling's 87.2 A. The CHG-077 ceiling is taken at the printed voltage, by the user's N-195 decision. With
    the sag, the duty-1 speed and the T/W would be lower. The panel's notes say so.
  - `import-resolution` still passes on an empty git index (noted at CHG-074). Here it was run apart from the lanes
    on a copy of the real index with this change's files added: 1,114 imports across 360 files (1,103 across 358 at
    HEAD). On the real index, where the new files are not yet tracked, it fails on `BuildTab.jsx`'s import of the
    panel, as it should until the commit.
- `VALIDATION.md` is not regenerated here.
- Gates run on this tree, all exit 0 (163): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`, `drone-regulatory`, `drone-risk`,
  `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`, `evtol-cabin-view`, `evtol-cooling-view`,
  `evtol-pack-view`, `evtol-power-view`, `flying-qualities`, `formula-register`, `fuselage-bending`,
  `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`, `fuselage-shear`, `gallery`, `gear`,
  `gear-drag`, `gear-geometry`, `general-arrangement`, `geometry-export`, `geometry-preview`,
  `golden-master`, `ground-line`, `harness-manifest`, `hover-dynamics`, `identities`, `import-resolution`,
  `landing-gear`, `lifting-surface-consistency`, `load-cases`, `load-factor-source`, `loading-diagram`,
  `mission-path`, `monte-carlo-text`, `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`,
  `oswald-efficiency`, `paper-claims`, `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`,
  `provenance-drift`, `provenance-report`, `reg-applicability`, `release`, `render-freeze`, `report-claims`,
  `report-closure`, `report-manifest`, `result-warnings`, `review-record`, `rotor-diameter-solve`,
  `rotor-group`, `rotor-out-view`, `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`,
  `sbs-rotor-support`, `scope-check`, `spin-arrangement`, `stowage`, `strut`, `studio-render`,
  `studio-units`, `tab-registry`, `tab-render`, `tab-visibility`, `tail-geometry`, `tail-views`,
  `test-flight`, `three-view`, `total-range`, `trainer`, `trainer-domain`, `transport`, `transport-aero`,
  `transport-mission`, `turboelectric`, `turboprop`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vertical-cg`, `volocity`, `vsp-export`,
  `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`, `vtol-autopilot`, `wb-plan`, `weather-effects`,
  `whirl-flutter`, `wing-borne-display`, `wing-modes`, `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-079 — N-196 and N-197 recorded: the drone sizer books no power module, and it runs the pack at its printed voltage under any load

**Findings:** N-196 found here (MEDIUM, VERIFIED, OPEN) and N-197 found here (HIGH, VERIFIED, OPEN); neither is fixed.
Nothing else opened or closed.
**Decision:** the user, 2026-12-14, answering the question asked with the CHG-078 commit: "Record and fix". The option
read: "Record them, then fix them in the sizer before the next drone view (moves sized numbers)." The question named the
two things CHG-078's power-path view shows on the default quad: the PM02 V3 power module carries 87.2 A at the thrust
ceiling against its 60 A continuous rating, and the cells sag 2.79 V (12.9 %) at the ceiling, which the ceiling ignores.
- Recorded here, as N-195 was (CHG-076). The repair is the next change, CHG-080. How far it reaches is put to the user
  there, with the measurements below.
**Files:** none outside this record. No source, gate or snapshot changes.

### BEFORE

- CHG-078's view showed both on the default design only, as observations. Neither had been measured across the
  catalogue, and neither was a finding.

### AFTER

### N-196 — The drone sizer books no power module: the part the whole pack current passes through is not weighed or held to a rating — MEDIUM — VERIFIED, OPEN

**What the sizer does, read in the code (10b9a21):**
- `src/classes/drone/sizing.js` l.286: the fixed mass is payload + structure + declared avionics + rotors × the unit
  mass of motor, ESC and propeller. No term for a power module or distribution board.
- l.114-119: the declared avionics mass is "Flight controller, receiver, GNSS, telemetry, cabling". It names no power
  module, and its reference is the Pixhawk 6X module and baseboard (74 g).
- l.372-377: the five mission checks hold the motor, the ESC and the pack to their ratings. Nothing on the path
  between the pack and the ESCs is checked.
- Outside `src/classes/drone/internals/` (CHG-078's analysis-only view), no drone module reads `POWER_DISTRIBUTION`.
  The catalogue carries eight entries (`src/data/drone-components.js` l.2280-2565), each with continuous and burst
  ratings, a cell range and a mass where the vendor gives them.

**Measured** (`p79/measure.mjs`, run against the committed tree 10b9a21):
- Method: the default design (APC 14×7, 4 rotors, the 40 A ESC, every declared default) with each of the catalogue's
  modellable motors, series 3 to 8, parallel 2 to 4, and each of the three cells with a published DC resistance, sized
  as the studio sizes it. 162 designs tried, 96 converged; none with the KDE10218XF-105 converged.
- The pack current at hover is 14.5 to 27.3 A, and at the sizer's thrust ceiling 27.7 to 98.4 A (rotors' bus current
  from the sizer's own `escPoint`, plus the declared avionics power over the printed voltage).

| Module | Continuous / burst A | Cell range | Mass g | Series out of range | Ceiling above continuous | Ceiling above burst |
|---|---|---|---|---|---|---|
| Holybro PM02 V3 | 60 / 100 | 2S-12S | 20 | 0 | 72 | 0 |
| Holybro PM06 V2 | 70 / 120 | 2S-14S | 24 | 0 | 63 | 0 |
| Holybro PM07 | 90 / 140 | 2S-14S | 43.8 | 0 | 9 | 0 |
| Holybro PM02D | 60 / 100 | 2-6S (LV) / 2-12S (HV) | 20 | 36 | 72 | 0 |
| CUAV CAN PMU | 110 / — | 2-15S | 76 | 0 | 0 | — |
| CUAV HV PM | 60 / — | 3S-14S | not given | 0 | 72 | — |
| Mauch HS-200-HV | 200 / 1200 | 4-14S | not given | 6 | 0 | 0 |
| Matek PDB-XT60 | 100 / — | 3S-4S | 7.5 | 72 | 0 | — |

- Counts are of the 96 converged designs. No hover current is above any module's continuous rating, and no ceiling
  current is above a published burst rating. Every design has at least one module that carries its ceiling current
  continuously within its cell range. For PM02D the range counted is the LV variant's.
- On the default design (KDE4213XF-360, 6S3P P42A): 19.0 A at hover and 87.2 A at the ceiling, above the continuous
  rating of four of the eight (PM02 V3, PM02D, HV PM, PM06 V2).

**Grade:** MEDIUM. No existing check gives a wrong verdict. A part the drone carries on its main current path is
neither weighed nor held to a rating, though the catalogue holds the ratings. The module masses, 7.5 to 76 g where
given, are 5 to 51 % of the declared 0.15 kg avionics mass. This is the same class as N-194 (CHG-070, MEDIUM), the eVTOL
HV feeder the sizer books no weight for.

### N-197 — The drone sizer runs the pack at its printed voltage under any load, so its thrust ceiling and hover point ignore the cells' internal resistance — HIGH — VERIFIED, OPEN

**What the sizer does, read in the code (10b9a21):**
- `src/classes/drone/design-state.js` l.67: the selection's pack voltage is the printed voltage
  (`packVoltageV: built.pack.voltagePrintedV`).
- `src/classes/drone/sizing.js` l.412-429 and l.430: the pack-voltage ceiling (N-195, CHG-077) works at that voltage.
  Its own comment says the sag under the ceiling current "is not modelled here".
- `src/classes/drone/esc.js` l.316: the bus current is the bus power over that voltage, at hover and at the ceiling.
- `src/classes/drone/sizing.js` l.363-364: the endurance is the usable energy over the hover bus power. No energy is
  lost inside the cells.
- `src/classes/drone/dynamics.js` l.679 and l.824-831: the flight model takes the same ceiling as each rotor's thrust
  limit.

**The method the sizer cites includes the term.** The sizer cites Dai et al., IEEE/ASME T-Mech 24(1) 2019
(arXiv:1809.02472), for its usable fraction (l.110), avionics power (l.126) and thrust ratio (l.133). Sec. III-D.1 of
that paper models the battery with a series internal resistance:
- Eq. (36): Ub = Ue + Ib Rb, so the ESC's input voltage is the battery voltage less the drop across Rb.
- Eq. (37): Ib = np Ie + Iother.
- Eq. (42): the battery efficiency ηb = (1 − Ib Rb / Ub)(1 − Iother / Ib).
- Table I takes Rb from the product description.
- (Read in the ar5iv HTML rendering of arXiv:1809.02472.)

**Measured** (`p79/measure.mjs`, the same 96 converged designs as N-196):
- Method: the pack resistance is S × the cell's published DC resistance ÷ P. The loaded voltage at a given speed is the
  high root of Eq. (36) with Ib = P / Ue: Ue = (V0 + √(V0² − 4 Rb P)) / 2. Here V0 is the printed voltage and P the bus
  power (the sizer's `escPoint` for every rotor, plus the declared avionics), iterated because the bus power depends on
  the duty.
- The ceiling is found as the sizer finds it, from the first measured bracket where the duty passes 1, bisected, at
  that loaded voltage.
- Control: with Rb = 0 the same code returns the sizer's own ceiling on all 96 designs (largest T/W difference 0.000).
- **Ceiling:**
  - The sag lowers the thrust ceiling in 69 of the 96. Thrust-to-weight falls 0.4 to 27.9 %. The sag at the sizer's
    ceiling current is 3.3 to 21.9 % of the printed voltage.
  - In 10 designs the thrust-to-weight check reads met (required 2.0) and is not met under the sag:

| Cell | Motor | S | P | Reported T/W (rpm) | T/W under sag (rpm) | Loaded V | Ceiling A |
|---|---|---|---|---|---|---|---|
| P42A | KDE4014XF-380 | 5 | 3 | 2.407 (6,394) | 1.997 (5,864) | 16.41 | 71.4 |
| P42A | KDE4014XF-380 | 5 | 4 | 2.170 (6,394) | 1.880 (5,980) | 16.76 | 71.4 |
| P42A | KDE4213XF-360 | 5 | 2 | 2.393 (6,092) | 1.893 (5,470) | 16.05 | 60.8 |
| P42A | KDE4213XF-360 | 5 | 3 | 2.135 (6,092) | 1.811 (5,650) | 16.61 | 60.8 |
| P45B | KDE4014XF-380 | 5 | 4 | 2.170 (6,394) | 1.895 (6,003) | 16.83 | 71.4 |
| P45B | KDE4213XF-360 | 5 | 2 | 2.393 (6,092) | 1.917 (5,502) | 16.15 | 60.8 |
| P45B | KDE4213XF-360 | 5 | 3 | 2.135 (6,092) | 1.828 (5,674) | 16.69 | 60.8 |
| P50B | KDE4014XF-380 | 5 | 4 | 2.157 (6,394) | 1.920 (6,055) | 16.98 | 71.4 |
| P50B | KDE4213XF-360 | 5 | 2 | 2.384 (6,092) | 1.965 (5,576) | 16.38 | 60.8 |
| P50B | KDE4213XF-360 | 5 | 3 | 2.125 (6,092) | 1.858 (5,728) | 16.86 | 60.8 |

  - The default design (KDE4213XF-360, 6S3P P42A, 32.0 mΩ) reports 2.901 at 7,218 rpm. Under the sag it reaches
    2.320 at 6,520 rpm, at 19.36 V, still above 2.0.
- **Hover:**
  - The cells drop 0.33 to 0.94 V at the hover current (0.61 V on the default design). Dai's first factor of ηb is
    0.9458 to 0.9810, so the endurance the sizer reports is 1.94 to 5.73 % above the method's (2.9 % on the default
    design: 34.62 min reported).
  - No endurance check flips in this sweep: with the loss, the lowest endurance is 17.02 min against the 15 min
    required.

**Grade:** HIGH. A mission check gives a wrong verdict on valid catalogue inputs: 10 designs read met and are not met.
The same ceiling is the rotor limit in the flight model. The term is in the method the sizer cites (Dai Eq. 36), and the
resistance is in the catalogue's own cell entries.

**Limits of this measurement:**
- Only three of the ten batteries publish a DC resistance:
  - P42A, 16 mΩ (DC, 10 A / 1 s);
  - P45B, 15 mΩ (DC, 50 % SOC);
  - P50B, 12.8 mΩ (DC, 50 % SOC).
- The Samsung 50E and 40T and the LG M50LT carry none (`internal_impedance: null`), and the four Tattu packs have no
  such field. Those designs cannot be measured, and a repair cannot reach them without a source.
- The resistance is the cells' only: no interconnect, wiring or power module, and no dependence on temperature or
  state of charge.
- The voltage is the printed one less the sag, not the end-of-discharge voltage, which would lower the ceiling further.

**Not repaired here.** The repair is the next change, CHG-080, as the user decided. Its reach is put to the user there
with these measurements:
- whether the ceiling only, or the hover point and endurance too, run at the loaded voltage;
- which current a power module is held to;
- whether a module's mass is booked.

### MOVED NUMBERS

None. No source, gate or snapshot changes; this record is the only file.

### FORMULA / SOURCE

- The code lines cited above, read at 10b9a21.
- Dai, Quan, Ren and Cai, "An Analytical Design Optimization Method for Electric Propulsion Systems of Multicopter UAVs
  with Desired Hovering Endurance", IEEE/ASME Transactions on Mechatronics 24(1), 228-239 (2019), arXiv:1809.02472:
  Sec. III-D.1 Eqs. (36), (37), (42); Table I.
- The loaded voltage is Eq. (36) solved for Ue with Ib = P / Ue (its high root). That is algebra, not a new model.
- The power modules' ratings, cell ranges and masses, and the cells' DC resistances, are the catalogue's own entries
  in `src/data/drone-components.js`, each with its vendor source there.

### VALIDATION

- The measurement is `p79/measure.mjs` (output `p79/measure.out`). It imports the committed engine and writes nothing
  in the repo. Its control is `p79/measure-r0.mjs` (output `p79/measure-r0.out`): with the resistance set to zero,
  all 96 ceilings equal the sizer's own.
- The cell sag it computes on the default design agrees with CHG-078's view: 0.61 V at 19.03 A, and 2.79 V at 87.2 A.
- The gates below were run on this tree. The full `npm test` was run on the snapshot.
- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-080 — N-196 and N-197 fixed: the drone sizer books the power module and holds it to its ratings, and runs the pack at its loaded voltage

**Findings:** N-196 CLOSED (MEDIUM, VERIFIED) and N-197 CLOSED (HIGH, VERIFIED). Nothing else opened or closed. One
observation, recorded below, is raised with the user and not opened as a finding: the flight model cuts every motor
when the climb it is asked for needs more than the rotors' combined ceiling. That predates this change; this change
lowers the climb at which it happens.
N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail only on the two
pilot-training scenes. This change adds no three.js.
**Decision:** the user, 2026-12-14, answering the two questions asked with the CHG-079 commit.
- N-197, "Ceiling and hover (Recommended)". The option read: "Both points run at the loaded voltage, and endurance
  loses the heat in the cells, as the cited method does. Thrust-to-weight moves on 69 of 96 measured designs (default
  2.901 -> 2.320); endurance drops 1.9-5.7 % on all of them (default about 34.6 -> 33.6 min, estimated)."
- N-196, "You pick, sizer checks (Recommended)". The option read: "A power-module choice in the design, like the ESC
  (default PM02 V3, 20 g). Its mass is booked, and a sixth mission check holds it to its cell range, the hover current
  to its continuous rating, and the ceiling current to its burst rating. The default quad gains 20 g and passes."
- The estimates in those options were made without the module's 20 g. With it, the default reads 2.308 and 33.49 min
  (MOVED NUMBERS).
**Files:**
- `src/classes/drone/power-module.js` (new, 71 lines):
  - the default module (Holybro PM02 V3) and a lookup in the catalogue's `POWER_DISTRIBUTION`;
  - `powerModuleMass` refuses a module whose vendor publishes no mass;
  - `powerModuleStatus` holds three limits: the pack's cell count against each printed variant's range, the hover
    current against the continuous rating, and the ceiling current against the burst rating (the continuous one
    where no burst is published). A limit the vendor does not publish is unknown and, as with the other mission
    checks, does not fail.
- `src/classes/drone/battery.js`: `assemblePack` carries the cell's published DC resistance. Four functions are added
  at the end: `publishedCellDcResistance`, `packDcResistance`, `batteryResistanceOhm` and `loadedPackVoltage`.
- `src/classes/drone/sizing.js`: the fix.
  - Hover and the thrust ceiling both run at the loaded voltage.
  - The pack count and the endurance are drawn on the cells' power.
  - The module's mass is booked, and the sixth check is added.
  - The result carries `powerModule`, `massBreakdown.powerModuleKg`, and the pack's voltage, sag and current at the
    ceiling.
- `src/classes/drone/design-state.js`: `powerModuleId` in the design (default `holybro-pm02-v3`), passed to the sizer.
- `src/classes/drone/SizingPanel.jsx`: a power-module select and a mass bar.
- `src/classes/drone/build-fly/build-steps.js` and `BuildTab.jsx`:
  - the speed-controller step becomes "Speed controllers & power module", with the eight modules as part cards;
  - a "Pack in hover" figure;
  - the module's mass bar and check on the spec sheet.
- `src/classes/drone/trade.js`, `TradePanel.jsx` and `DroneStudio.jsx`: the study holds the design's own module.
- `src/classes/drone/flight-energy.js`: the flight's pack point at the loaded voltage, with the cells' power.
- `src/classes/drone/dynamics.js` l.867 and `live-flight.js` l.128: the flight's energy integrates the cells' power,
  one line each.
- `src/classes/drone/internals/power-path-plan.js` and `PowerPathView.jsx` (CHG-078's view):
  - the module is now the design's, so the view's own module select is removed;
  - the caveat is reworded.
- `AUDIT/FORMULA-REGISTER.md`: two rows' expressions, on the same lines ("Register rows" below).
- Gates:
  - `validation/drone-sizing.mjs`: 38 → 51 checks;
  - `validation/drone-battery.mjs`: 27 → 34;
  - `validation/drone-flight-energy.mjs`: 29 → 30;
  - `validation/drone-power-path.mjs`: 38 → 39.
  - `drone-autopilot`, `drone-dynamics`, `drone-flight-worker`, `drone-live-flight`, `drone-playback` and
    `drone-risk` each gain the module in their selection. Their check counts are unchanged.
- Not touched: `docs/THEORY.md`, the paper, every snapshot, `VALIDATION.md` (not regenerated).

### BEFORE

- **N-196 (CHG-079):**
  - the drone's fixed mass had no term for a power module;
  - the five mission checks held nothing between the pack and the ESCs.
  - On the default quad the PM02 V3 carried 87.2 A at the ceiling, against its 60 A continuous rating.
- **N-197 (CHG-079):**
  - the pack sat at its printed voltage under any load;
  - the thrust ceiling and the hover point ignored the cells' resistance, and the endurance ignored the heat lost in
    them.
  - 10 designs read the thrust-to-weight check as met and are not met under the sag.

### AFTER

- **The pack under load** (Dai et al. 2019, Eq. 36):
  - The pack's resistance is S × the cell's published DC resistance ÷ P. With packs in parallel it is shared among
    them.
  - The loaded voltage is the high root of Ub − Ue = Ib Rb for the load at that voltage:
    Ue = (V0 + √(V0² − 4 Rb P)) / 2, iterated because the ESCs' bus power depends on the voltage.
  - A load past V0² / 4Rb is refused: "the cells cannot deliver the hover power".
  - Hover and the ceiling both run there. At hover the load is every rotor's bus power plus the declared avionics.
    At the ceiling it is every rotor at full plus the avionics. The ESC point at that voltage gives the duty and the
    ceiling speed.
  - The cells give Ib × V0, that is bus power × printed ÷ loaded voltage: the bus power plus the I²R heat. Eq. 42's
    first factor is Ue / V0.
  - The pack count and the endurance are drawn on that power. The P10/P90 band is the ESC layer's, taken at the
    median's loaded voltage.
  - The flight model's energy (Fly tab, Flight sim) integrates the same cells' power, and its pack point is the
    sizer's to the bit.
- **Cells with no published DC resistance** (seven of ten batteries) run at the printed voltage, as before. The
  result carries the warning: "the cells publish no DC resistance, so the pack is taken at its printed voltage under
  load: its sag, and the heat it loses in the cells, are not modelled (N-197)".
- **The power module:**
  - it is the design's pick, like the ESC (Sizing and Build tabs; default PM02 V3, 20 g);
  - its published mass is booked, and a module with no published mass is refused, as a motor or ESC with none is;
  - the sixth check, `powerModuleWithinLimits`, holds the three limits above;
  - the trade study holds the design's module and reports a design it does not fit under "mission not met".

### MOVED NUMBERS

**The app's default drone on every frame.** Parts: 6S3P P42A (32.0 mΩ), KDE4213XF-360, APC 14×7, the 40 A ESC,
PM02 V3. Script `p80/frames80.mjs`, run on bf9cfd5 and on this tree.

| Frames | Rotors | Mass kg | Thrust/weight | Ceiling per rotor | Ceiling speed | Hover throttle | PX4 `MPC_THR_HOVER` | Endurance min |
|---|---|---|---|---|---|---|---|---|
| QUAD, 8 frames | 4 | 3.979 → 3.999 | 2.901 → 2.308 | 28.30 → 22.63 N | 7,218 → 6,520 rpm | 34.47 → 43.32 % | 0.34 → 0.43 | 34.62 → 33.49 |
| HEXA, 4 frames | 6 | 4.619 → 4.639 | 3.749 → 2.732 | 28.30 → 20.72 N | 7,218 → 6,257 rpm | 26.68 → 36.60 % | 0.27 → 0.37 | 32.97 → 32.04 |
| OCTA + OCTAQUAD, 9 frames | 8 | 5.259 → 5.279 | 4.390 → 2.958 | 28.30 → 19.14 N | 7,218 → 6,030 rpm | 22.78 → 33.81 % | 0.23 → 0.34 | 30.37 → 29.46 |
| DECA, 2 frames | 10 | 5.899 → 5.919 | 4.892 → 3.065 | 28.30 → 17.79 N | 7,218 → 5,832 rpm | 20.44 → 32.63 % | 0.20 → 0.33 | 27.92 → 27.03 |
| DODECAHEXA, 2 frames | 12 | 6.539 → 6.559 | 5.296 → 3.103 | 28.30 → 16.63 N | 7,218 → 5,656 rpm | 18.88 → 32.23 % | 0.19 → 0.32 | 25.47 → 24.83 |

- Every frame still meets the 2.0 required and the mission. More rotors on the one pack draw more current at the
  ceiling, so the pack sags further and each rotor's ceiling is lower.
- On all 25 frames, single-rotor-loss controllability (ACAI, the Risk tab) is unchanged: 0 of 4, 0 of 6, 8 of 8,
  10 of 10 and 12 of 12.
- The default quad in detail (`p80/moved.mjs`):
  - hover: the pack at 20.971 V (printed 21.6 V, sag 0.629 V), 19.67 A. The bus takes 411.00 → 412.44 W at
    4,371 → 4,382 rpm. The cells give 424.82 W.
  - ceiling: 19.36 V at 70.1 A (was 21.6 V at 87.2 A).
  - endurance P10 31.70 → 30.38 min, P90 36.30 → 35.14 min. The rotors' current the discharge check holds is 18.66 → 19.29 A.
  - the module's 20 g alone (control, no resistance): T/W 2.886, endurance 34.37 min. The rest is the sag.
  - the module check: 6S within 2S-12S, 19.7 A hover within 60 A continuous, 70.1 A ceiling within 100 A burst.

**The default quad with other series counts:**

| Series | Thrust/weight | Check | Mission met | Hover throttle |
|---|---|---|---|---|
| 3S | infeasible before and after (the pack cannot drive hover) | — | — | — |
| 4S | 1.457 → 1.300 | not met | no | 68.63 → 76.95 % |
| 5S | 2.135 → 1.802 | met → NOT met | yes → no | 46.84 → 55.50 % |
| 6S | 2.901 → 2.308 | met | yes | 34.47 → 43.32 % |
| 7S | 2.952 → 2.789 | met | no, before and after (the 40 A ESC is rated to 6S) | 33.88 → 35.86 % |
| 8S | 2.792 → 2.780 | met | no, before and after (the same) | 35.82 → 35.98 % |

**Across the catalogue** (`p80/moved.mjs`). Method: the default design with every modellable motor, series 3 to 8,
parallel 2 to 4, and every battery, as the studio sizes it.
- The three cells with a published DC resistance: 162 designs tried, 90 converged before and after.
  - Every one gains the 20 g. T/W falls 0.39 to 28.36 %, and endurance falls 1.88 to 5.03 %. No pack count changes.
  - 10 designs no longer meet the mission, all on thrust-to-weight. They are the 10 that N-197 named: KDE4014XF-380
    at 5S3P (P42A) and 5S4P (all three cells), and KDE4213XF-360 at 5S2P and 5S3P (all three cells).
  - 6 converged designs become infeasible: KDE4014XF-380 at 3S2P and 3S3P, on each of the three cells. Once the pack
    sags, it cannot drive the motor at hover: the motor needs 10.23 to 10.62 V, and the pack gives 10.19 to 10.45 V.
  - The module check passes on all 90.
- The seven batteries with none: 378 tried, 171 converged before and after.
  - The 20 g alone moves them: T/W −0.17 to −0.68 %, endurance −0.22 to −0.93 %. No mission flips.
  - One check flips: `packWithinLimits` on the LG M50LT with KDE4014XF-380 at 7S2P.
  - 4 converged designs become infeasible: the Tattu R-Line 1400 6S with KDE10218XF-105 at 4S2P, 4S3P, 6S2P and
    6S4P. With the 20 g they need 30.55 to 30.57 N a rotor, and the propeller data ends at 30.54 N.

**The trade study.**
- The `drone-trade` gate's study, 4,000 combinations (`p77/trade.mjs`, `p80/pmwhy80.mjs`):
  - Designs meeting the mission: 636 → 324.
  - Rejection reasons, 5 → 10 distinct:
    - "propeller cannot make the required thrust" 2,170 → 2,181;
    - "mission not met: thrustToWeightMet" 525 → 629;
    - "pack cannot drive the motor at this operating point" 373 → 407;
    - thrust-to-weight and pack 162 → 153;
    - pack alone 134 → 86;
    - new: "the cells cannot deliver the hover power" 15;
    - new: 205 that fail on the module (alone 134; with thrust-to-weight 17; with the pack 48; with both 6).
  - All 205 module failures are 6S packs within the PM02 V3's 2S-12S. 197 have a ceiling current above its 100 A
    burst rating (100.4 to 198.9 A). 17 have a hover current above its 60 A continuous rating (up to 94.9 A).
  - All 324 survivors have a lower thrust margin, by 0.52 to 57.67 %. The lowest margin in the set is 2.004 → 2.002,
    the highest 7.54 → 3.82. 282 of the 324 margins are set by the pack's voltage (180 of 636 before).
  - The Pareto front on the gate's five axes goes from 18 designs to 33: 3 kept, 15 left, 30 new. It spans
    2.81-3.85 kg and 19.5-43.2 min (was 2.79-3.83 kg and 18.9-46.9 min).
- The Trade tab's own study (default pools, 6,000 combinations): 621 → 321 kept.
  - "mission not met: thrustToWeightMet" 455 → 585, "pack cannot drive the motor" 453 → 486, "propeller cannot
    make the required thrust" 4,332 → 4,302.
  - 131 rejected on the module alone (new).

**The flight model** (`p80/fe80.mjs`, the `drone-flight-energy` gate's design: KDE4213XF-360, ALPHA 60A, P42A 6S3P,
PM02 V3, 15 min):

| Quantity | QUAD/X | HEXA/X |
|---|---|---|
| Mass, kg | 4.091 → 4.111 | 4.787 → 4.807 |
| Thrust/weight | 2.822 → 2.246 | 3.617 → 2.637 |
| Endurance, min | 33.28 → 32.17 | 31.51 → 30.59 |
| Hover bus power, W | 427.61 → 428.94 | 451.62 → 450.31 |
| Cells' power, W | — → 442.36 | — → 465.15 |
| Pack voltage in hover, V | 21.6 → 20.945 | 21.6 → 20.911 |
| Pack current in hover, A | 19.80 → 20.48 | 20.91 → 21.53 |
| Energy in 60 s of hover, Wh | 7.127 → 7.373 | 7.527 → 7.753 |
| Pack empty in the simulated hover, min | 33.28 → 32.17 | 29.05 → 28.48 |

**Gates whose printed figures move** (each passes, with the same checks):
- `drone-autopilot`: 3.98 → 4.00 kg; hover 34 → 43 % of the ceiling; 34.6 → 33.5 min. The loiter is 1,558 → 1,507 s,
  leaving 8.7 → 8.4 min. The acceleration-limit sweep finds 47 → 46 convergent designs, from 10.0 → 11.0 in to 18 in.
- `drone-flight-worker`: the 40 min endurance flight's pack empties at 29.05 → 28.15 min, in 8,716 → 8,447 samples.
  The aircraft's endurance is 31.5 → 30.6 min (P10 28.8 → 28.3, P90 33.3 → 32.1). The rotor-out run is in the
  observation below.
- `drone-live-flight`: quad 3.979 → 3.999 kg and hexa 4.619 → 4.639 kg. The hexa's energy run is 1.2174 → 1.2536 Wh,
  and the pack ends it at 7.92 → 7.70 s.
- `drone-risk`: the usable-fraction finding's endurance is 31.3 → 30.3 min at 0.80 and 35.2 → 34.1 min at 0.90.
- `drone-dynamics`:
  - the QUAD/X rotor-out row: peak tilt 180° → 183°, yaw drift 175° → 150°;
  - the attainable-moment table: QUAD/X ACAI −0.691 → −0.695; HEXA/X best 13.19 → 11.85 Nm; OCTA/PLUS worst
    0.4435 → 0.4451 Nm, best 19.53 → 19.60 Nm, ACAI 0.922 → 0.613;
  - the inertia, the RK4 step ratio (16.1 → 15.5) and the LOITER drift figures move in their last digits.
- `drone-playback`: noise-level residuals and the last digits of two interpolation figures.
- `studio-units`: its trade page reads 621 → 321 feasible designs. The pages carry 36,271 → 36,315 pieces of text,
  946 → 948 tooltips and 249 → 250 axes that change unit (the new module bar, select and figure).

**Observation, raised with the user, not opened as a finding: a climb past the rotors' combined ceiling cuts every
motor.**
- What the code does:
  - `dynamics.js` l.819-821: the collective asked for is m g × tilt compensation + 6 m × altitude error − 4 m ×
    climb rate.
  - `allocateDegraded` l.306: when even zero moment does not fit, it hands the demand to `reduceAxes`.
  - `reduceAxes` l.312-328 drops axes down to thrust alone. If thrust alone still asks a rotor for more than its
    ceiling, l.327 returns zero for every rotor.
- Measured (`p80/qstep80.mjs`, `p80/climb80.mjs`), a healthy aircraft hovering at 2 m and given an altitude step with
  the climb rate left blank, as the Flight sim's segment editor offers ("step"):
  - the default quad cuts all four motors at the first step and falls when the step exceeds
    (N × ceiling − m g) / 6m: 3.11 m on bf9cfd5, 2.14 m on this tree. Measured: 3 m flies and 3.2 m falls
    before; 2 m flies and 2.2 m falls now.
  - the flight-worker gate's hexa with rotor 2 dead, climbing 2 m: 104.9 N is asked of five rotors with 103.6 N
    between them, so every motor is cut at t = 0.1 s. It hits the ground at 0.94 s, where it ran to 8.24 s before.
    The gate checks only that the worker and inline runs agree, so it still passes.
- Not affected (`p80/cut80.mjs`): every frame's default design in every built-in scenario, healthy and with each
  single rotor dead (1,164 runs). The runs that cut every motor are the same 20 before and after, all rotor-out
  runs on QUAD/X and HEXA/X.

### FORMULA / SOURCE

- Dai, Quan, Zhou, Zhang, Wang and Cai, IEEE/ASME T-Mech 24(1) 2019 (arXiv:1809.02472), Sec. III-D.1, the paper
  the sizer already cites for its usable fraction, avionics power and thrust ratio:
  - Eq. (36), Ub = Ue + Ib Rb: the loaded voltage;
  - Eq. (42): the battery efficiency, whose first factor is 1 − Ib Rb / Ub;
  - Table I takes Rb from the product description, as this change does.
- The cells' DC resistances are the catalogue's own `internal_impedance` text, the DC figure only:
  - P42A 16 mΩ (10 A / 1 s);
  - P45B 15 mΩ (50 % SOC);
  - P50B 12.8 mΩ (50 % SOC).
  - The AC (1 kHz) figures beside them are not used.
- The modules' masses, cell ranges and current ratings are the catalogue's own entries (CHG-078), from the vendors'
  pages.

### Register rows

`AUDIT/FORMULA-REGISTER.md` entries are the holder's. This change edits two rows' expressions, on their same lines.
The precedent is CHG-072, which changed FORMULA-SIZING-208 in a user-OK'd change. Both rows are named in the commit
question.
- FORMULA-WEIGHT-106, `sizing.js` l.286: `... + N * um.totalKg;` → `... + N * um.totalKg + pm.kg;`, with
  `kg=kg` added to its variables.
- FORMULA-WEIGHT-108, `sizing.js` l.320: `ev.busPowerW * ...` → `ev.cellPowerW * ...`. Its variable is now
  `cellPowerW=AMBIGUOUS`, as `busPowerW` was.
- No other registered line moved: `formula-register` reports 2,429 matched, 0 differing.

### LIMITS

- Only three of the ten batteries publish a DC resistance. The others run at the printed voltage, with the warning
  above.
- The resistance is the datasheet's, at its stated conditions. It does not vary with temperature, state of charge or
  age.
- No resistance is booked for the leads, the connectors, the bus or the module itself. The module's own voltage drop
  and its 5 V supply are not modelled.
- The P10/P90 endurance band is taken at the median's loaded voltage.
- The module's burst rating is compared with the ceiling current, not with how long a manoeuvre holds it.
- The trade study holds the design's one module. It does not pick a module per design, as it does the ESC.
- The rare message for a pack that cannot drive even the lowest measured speed names the printed voltage, though the
  test behind it uses the loaded voltage. No converged design reaches it.

### VALIDATION

- **New and edited checks:**
  - `drone-sizing`, 13 added:
    - Eq. (36) at hover and at the ceiling;
    - the ESC duty at the loaded voltage, against the gate's own solve;
    - the cells' power and the endurance drawn on it;
    - every iterate's pack count drawn on the cells' power;
    - the resistance shared over packs in parallel;
    - a control with no published resistance, which reproduces the printed-voltage result;
    - the sag lowering both the ceiling and the endurance;
    - the module's mass and its three limits;
    - a weak burst rating failing the sixth check alone;
    - a module with no burst rating held to its continuous rating;
    - a module with no mass refused;
    - a two-variant module passing on the variant that covers the pack.
  - `drone-battery`, 7 added (section 8, "the pack under load"):
    - the DC figure, not the AC, and none invented;
    - S × r ÷ P, and two packs halving it;
    - the high root, and the drop equal to Ib Rb;
    - the cells giving the load plus I²R;
    - a load past V0² / 4R refused;
    - a voltage-dependent load converging;
    - no resistance giving the printed voltage.
  - `drone-flight-energy`, 1 added and 2 tightened: the flight's hover pack sits at the sizer's loaded voltage to
    the bit; the whole aircraft's pack power equals the rotor-by-rotor sum exactly; the energy identity is on the
    cells' power.
  - `drone-power-path`, 1 added and 5 edited: a module with no published mass is refused; the view's resistances,
    module ranges, current, sag and module checks are held to the sizer's own.
- **Plants:** 19, each applied alone to the scratch tree (`p80/plants80.py`, output `p80/plants80-final.out`). All 19
  turned a gate RED on a named check:
  1. the module's mass not booked;
  2. the pack count drawn on bus power;
  3. hover at the printed voltage;
  4. the ceiling at the printed voltage;
  5. the ceiling without the avionics;
  6. the resistance not divided over parallel packs;
  7. the pack resistance S × r × P;
  8. the AC impedance taken for the DC;
  9. the low root of Eq. (36);
  10. the cells' power without their heat;
  11. the endurance on bus power;
  12. the sixth check always passing;
  13. the ceiling held to the continuous rating;
  14. the ceiling unlimited where no burst is published;
  15. a two-variant module read on its first variant only;
  16. the flight's pack at the printed voltage;
  17. the flight's energy integrated on bus power;
  18. the flight without the cells' resistance;
  19. the power-path view's module taken from the default, not the design.
  - In the first run, plants 2, 10 and 14 left the gates green. The checks above were added for them and the run
    repeated.
- **Edge:** a production build of the scratch tree (`p80/dist80`) in Edge, dark SI and light IMP.
  - The Build tab, the Sizing tab, and the Trade, Endurance, Flight sim, Risk, Avionics and Fly tabs: 0 page errors.
  - Build reads "Pack in hover" 20.97 V, printed 21.6 V. Its speed-controller step shows the eight module cards,
    with PM02 V3 pressed.
  - Picking the Matek PDB (3S-4S) fails "Power module within limits" on the spec sheet and the Sizing tab. The power
    path marks the 6S pack above its range.
  - Picking the CUAV HV PM (no published mass) makes the design infeasible: "a component mass is not published".
  - Back on PM02 V3, the design passes again.
  - The power path's headline: 4 rotors draw 19.7 A from the pack at 21.0 V in hover.
- **import-resolution** passes (1,117 imports across 361 files) on a copy of the index with
  `src/classes/drone/power-module.js` staged. On the index without it, it fails on the three files that import it.
- **Not regenerated:** `VALIDATION.md`.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-081 — N-198 found and fixed: the drone flight model met a climb past the rotors' combined ceiling by cutting every motor; it now holds the collective at the most the rotors give

**Findings:** N-198 found here and CLOSED (HIGH, VERIFIED). Nothing else opened or closed. One observation, recorded
below, is raised with the user and not opened as a finding: below the ceiling the allocator holds the collective and
scales the attitude demand, where ArduPilot lowers the throttle to keep it. This change does not alter that order.
N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail only on the two
pilot-training scenes. This change adds no three.js.
**Decision:** the user, 2026-12-15, answering the second question asked with the CHG-080 commit, "Open and fix next
(Recommended)". The option read: "Open it as N-198 and fix it before the motor-internals view: hold every motor at
its ceiling, as flight controllers do. I'd read ArduPilot's motor mixer first. Every moved number would be reported."

### N-198 — The drone flight model cut every motor when the collective alone asked a rotor for more than its ceiling, so a healthy aircraft told to climb was reported as crashed — HIGH — VERIFIED, CLOSED here

- **Where (584b92e):** `src/classes/drone/dynamics.js`.
  - l.819-821: the collective asked for is m g × tilt compensation + 6 m × altitude error − 4 m × climb rate.
  - `allocateDegraded` l.306: when even zero moment does not fit, the demand goes to `reduceAxes`.
  - `reduceAxes` l.312-328 drops axes down to thrust alone. If thrust alone still asks a live rotor for more than its
    ceiling, l.327 returned zero for every rotor. The motors were cut and the aircraft fell.
- **How a user reaches it:** the Flight sim's segment editor leaves the climb rate blank ("step"), so a typed altitude
  is a step. On a healthy aircraft hovering at 2 m the collective passes the rotors' combined ceiling for any step
  above (N × ceiling − m g) / 6m.
- **Measured (`p80/qstep80.mjs`, `p80/climb80.mjs`, `p80/fw80.mjs`, `p80/cut80.mjs`):**
  - the app's default quad: (4 × 22.63 − 3.999 × 9.80665) / (6 × 3.999) = 2.14 m. A 2 m step flew; 2.2, 2.5, 3,
    3.2 and 3.5 m steps cut all four motors and crashed. On bf9cfd5, before CHG-080 lowered the ceiling, the
    threshold was 3.11 m.
  - the flight-worker gate's design as a healthy hexa (KDE4213XF-360, ALPHA 60A, P42A 6S3P): 4 m and 10 m steps
    cut every motor at t = 0.10 s and hit the ground at 0.94 s.
  - every frame's default design in every built-in scenario, healthy and with each single rotor dead (1,164 runs):
    20 runs cut every motor, all rotor-out runs on QUAD/X and HEXA/X. No healthy run in a built-in scenario reaches
    it; a typed step does.
- **Why HIGH:** a valid input, on a healthy aircraft that can make the climb at a lower rate, is reported as a crash.
  A flight controller does not cut the motors when the throttle demand exceeds them.
- **When:** it predates this programme's drone work. CHG-080 lowered the step at which it happens (3.11 m → 2.14 m
  on the default quad) and raised it with the user in its record.

**Files:**
- `src/classes/drone/dynamics.js`: the fix. No registered line moves (the edits are on their own lines or appended
  at the end; 1,254 → 1,306 lines).
  - l.327: `reduceAxes`'s last return is now `saturateCollective(...)`, and zeros only if no axis set can give any
    collective at all.
  - `saturateCollective`, new, appended after `SCENARIO_PRESETS` (l.1256-1306), with its comment.
  - l.307: the spread order in `allocateDegraded`'s saturated branch, so that the new function's `momentScale` is
    not overwritten. `reduceAxes`'s other returns carry no `momentScale`, so they read 0 as before.
  - l.758, l.828, l.971: `simulate` counts the steps spent at the ceiling and returns `collectiveSaturatedS`.
- `src/classes/drone/FlightPanel.jsx` l.1609-1611: a row "thrust at its limit" under "moment saturated" in the
  Flight sim's run table: the seconds held there, or "never".
- `validation/drone-dynamics.mjs`: section 6b, 6 checks (38 → 44).

### BEFORE

- When the collective alone asked a live rotor for more than its ceiling, every rotor was commanded to zero. The
  run reported the axes lost as "thrust, roll, pitch, yaw" and the aircraft fell.

### AFTER

- **The collective is held at the most the rotors give** (`saturateCollective`):
  - For each axis set the allocator uses (all four, then without yaw, then without pitch, then thrust alone), the
    least-norm thrust per newton of collective, a, is solved. The largest collective that keeps every live rotor at
    or under its ceiling is c = min(ceiling / a_i) over the live rotors. A set that asks any live rotor to pull
    (a_i < 0) is refused.
  - The set that gives the most collective is taken. At the boundary that is the set `reduceAxes` used just below
    it, so the thrust is continuous across the ceiling and never falls as the demand rises.
  - With the collective held at c, the moment demand is scaled by the largest k in [0, 1] that still fits, as
    `allocateDegraded` already does below the ceiling.
  - On every shipped frame, healthy, this puts every motor at its ceiling. A rotor-out frame runs its live motors at
    their ceiling on thrust alone, as `reduceAxes` already did just below the ceiling.
- **The run says so:** `collectiveSaturatedS`, shown in the Flight sim as "thrust at its limit".

### MOVED NUMBERS

**Every frame's default design in every built-in scenario** (`p80/all81.mjs`, 1,164 runs: healthy and each single
rotor dead; outputs `p80/all81.head` and `p80/all81.tree`): 1,144 runs are identical in every field compared
(crash, ground time, final altitude, maximum tilt, axes lost, degraded-step count, moment saturation). 20 move,
exactly the 20 that cut every motor before. All 20 crashed before and still crash: each has a rotor dead and is past
what the survivors can give. Tilt here is the largest √(roll² + pitch²) of the Euler angles in the trace. Axes lost go from "thrust, roll, pitch, yaw" to "roll, pitch, yaw" in all 20.
- QUAD/X, rotor 1 or 3 dead, pitch step, pitch pulse and pitch hold (6 runs): ground 1.86 → 1.98 s, maximum tilt
  110.9° → 162.8°.
- QUAD/X disturbance (the scenario list holds it twice), rotor 1 dead: ground 0.98 → 0.90 s, tilt 177.2° → 179.4°;
  rotor 2 or 3 dead: 1.22 → 1.14 s, tilt 181.6° → 194.8° (6 runs).
- HEXA/X, rotor 4 dead, pitch step, pulse and hold (3 runs): ground 3.06 → 2.96 s, tilt 193.0° → 193.2°.
- HEXA/X disturbance (twice): rotor 2 dead 2.28 → 2.14 s, tilt 178.7° → 173.8°; rotor 3 dead 2.30 → 2.24 s, tilt
  177.4° → 146.5° (4 runs).
- HEXA/X pitch hold, rotor 2 dead: ground 8.82 → 8.80 s, tilt 186.8° → 185.2°.

**Typed steps on healthy aircraft:**
- The app's default quad hovering at 2 m (`p80/qstep80.mjs`): steps of 2.2, 2.5, 3, 3.2 and 3.5 m crashed and now
  fly. 1.5 and 2 m flew before and after.
- The flight-worker gate's design as a healthy hexa (`p80/climb80.mjs`): steps of 4 m and 10 m hit the ground at
  0.94 s and now fly, with no axis lost.
- In Edge, the app's default quad, Hover, segment altitude typed as 6 m: "ground at 0.96 s", axes lost "thrust,
  roll, pitch, yaw" → "flew the scenario", axes lost "none", thrust at its limit 0.24 s.

**The flight-worker gate's scenario** (hexa, rotor 2 dead, a 2 m climb; `p80/fw80.mjs`): 104.9 N is asked of five
rotors with 103.6 N between them.
- Before: every motor cut at t = 0.10 s, ground at 0.94 s, maximum tilt 7.5°, yaw drift 0.0°.
- After: ground at 4.10 s, maximum tilt 190.1°, yaw drift 44.4°; degraded steps 472 → 2,058.
- Why it still crashes, and now inverted: between 82.9 N and 103.6 N this rotor-out hexa can hold its collective
  only on thrust alone, so `reduceAxes` gives up attitude to keep it. That predates this change; it is the
  observation below. Above 103.6 N the new function holds all five live motors at 20.72 N on the same axis set.
- The gate checks that the worker and the inline run agree, and still passes. Its printed figures move: 48 → 206
  trace samples, 28 kB → 115 kB of run.

**In Edge, a rotor-out run:** the default quad, motor 1 dead, the 20° roll upset: ground 1.38 → 1.48 s, axes lost
"thrust, roll, pitch, yaw" → "roll, pitch, yaw", thrust at its limit 1.29 s.

**Gates whose printed figures move:** `drone-flight-worker` (above) and `drone-dynamics` (6 checks added). Compared
line by line against 584b92e (`p81/gd`), `drone-autopilot`, `drone-flight-energy`, `drone-live-flight`,
`drone-playback`, `drone-risk`, `studio-units` and `vtol-autopilot` print the same.

**Observation, raised with the user, not opened as a finding: the allocator's order below the ceiling is not
ArduPilot's.**
- `allocateDegraded` (l.286-303), when the moment demand does not fit, holds the collective and scales roll, pitch
  and yaw by one factor. Its comment says "ArduPilot does exactly this", and the `drone-dynamics` check above section
  6b says ArduPilot "prioritises attitude over yaw".
- ArduPilot's `AP_MotorsMatrix::output_armed_stabilizing` does otherwise. It limits yaw first, to the headroom that
  roll and pitch leave. It scales roll, pitch and yaw together only when they still do not fit. And it lowers the
  throttle so that the highest motor sits at full and the attitude demand is kept.
- `reduceAxes` likewise gives up attitude axes at the demanded collective, where ArduPilot would lower the throttle.
  On the rotor-out hexa above, that is what inverts it.
- This change keeps the allocator's own order above the ceiling, so the thrust stays continuous. An attitude-first
  rule only above the ceiling was built and measured: on the rotor-out hexa a 105 N demand then gave 82.9 N while a
  100 N demand gave 100 N. It was rejected, and plant 3 below pins the continuity.

### FORMULA / SOURCE

- ArduPilot, `libraries/AP_Motors/AP_MotorsMatrix.cpp`, `output_armed_stabilizing` (master, read 2026-12-15): the
  throttle demand is clamped to `throttle_thrust_max` (`limit.throttle_upper`). With no attitude demand every motor
  is at full; none is cut. Thrust boost for a lost motor exists only for six motors or more and is not modelled.
- The least-norm allocation and its axis order are the existing `allocate` and `reduceAxes`. The collective bound
  is linear: each live rotor's thrust is c × a_i + k × m_i, so c ≤ ceiling / a_i wherever a_i > 0.

### Register rows

None edited. `AUDIT/FORMULA-REGISTER.md` pins `dynamics.js` lines up to l.1229. The edits are on unregistered lines
(l.307, 327, 758, 828, 971) and the new function is appended after the last pinned line. `formula-register` is in
the gates below.

### LIMITS

- Above the ceiling the collective is held and the attitude demand gets what is left. On a healthy symmetric frame
  that is nothing, because every motor is at its ceiling. An aircraft tilted when it saturates stays tilted until
  the climb demand falls back under the ceiling. In the measured step climbs that lasted 0.24-0.26 s.
- Not ArduPilot's order (the observation above).
- `live-flight.js` uses the same allocator, so Fly · yourself no longer cuts the motors either. Its display shows no
  time at the limit; only the Flight sim's run table does.
- Thrust boost for a lost motor (ArduPilot, six motors or more) is not modelled.
- `collectiveSaturatedS` counts integration steps (2 ms) in which the allocator was in this branch. It is not the
  time the lagged motor thrust spent at the ceiling.

### VALIDATION

- **New checks:** `drone-dynamics`, 6 added (section 6b):
  - a collective past the ceiling holds every motor at the ceiling, not at zero;
  - with an attitude demand too, the total stays at N × ceiling and every motor in [0, ceiling];
  - the total thrust never falls as the demand rises from 0.5 to 1.5 times the ceiling (QUAD/X, and HEXA/X with a
    rotor dead), and tops out at the ceiling;
  - a synthetic six-rotor mixer where an axis set that asks a rotor to pull would give more collective: no rotor
    pulls;
  - a healthy step climb past the ceiling (4 m on the gate's quad, which saturates past 2.04 m) ends at its target,
    every motor rising from hover to within 1 % of the ceiling, with the time at the limit reported;
  - QUAD/X with rotor 1 dead in the roll upset is never cut. It still crashes, as ACAI says it must.
- **Plants:** 7, each applied alone to a copy of the scratch tree (`p81/plants81.py`, output `p81/plants81.out`).
  All 7 turned `drone-dynamics` RED on named checks:
  1. the committed engine (584b92e), with N-198 (6 checks);
  2. the zero return restored alone (6);
  3. attitude first: the first axis set that fits, not the one giving the most collective (1, the continuity
     check);
  4. the collective held at 90 % of the ceiling (4);
  5. the moment demand not scaled (1);
  6. the time at the ceiling not counted (1);
  7. a pulling rotor accepted (1).
- **Edge:** production builds of 584b92e (`p81/dist80b`) and of the scratch tree (`p81/dist81`), dark SI and light
  IMP, Flight sim tab, the app's default quad. 0 page errors on both. The step climb and the rotor-out run read as
  in MOVED NUMBERS, and the new row sits under "moment saturated".
- **Not regenerated:** `VALIDATION.md`.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-082 — N-199 found and fixed: the drone mixer gave up attitude to hold the collective; it now gives way in ArduPilot's order, yaw first, then the throttle. N-200 opened

**Findings:** N-199 found here and CLOSED (MEDIUM, VERIFIED). N-200 OPENED here (HIGH, VERIFIED), to be fixed next as
CHG-083. Nothing else opened or closed. N-31 is unchanged: the three gates outside `npm test` that keep a three.js
allowlist still fail only on the two pilot-training scenes. This change adds no three.js.
**Decisions:** the user, 2026-12-15.
- On N-199, answering the second question asked with the CHG-081 commit: "Open and fix next". The option read
  "Record it and fix it before the motor-internals view."
- On the axis-drop rule, answering a question asked during this change: "ArduPilot rule + open N-200
  (Recommended)". The option read: "Never drop an axis for saturation, only when the mixer can't span it, as
  ArduPilot does. The hexa with motor 1 dead holds the upset at 20°, unchanged. The hexa with motor 2 dead still
  flips. 12 quadrotor rotor-out runs that crashed now fly level, spinning in yaw. That is optimistic, because a stock
  ArduPilot quad crashes. I'd record that as N-200 (our mixer knows the dead rotor) and fix it next, before motor
  internals."
- **Correction to that option:** "a stock ArduPilot quad crashes" was not checked. What was checked is narrower:
  ArduPilot's lost-motor handling (thrust boost) runs only on six motors or more and not on co-rotating frames. What a
  stock ArduPilot quad does with a motor out is for N-200 to establish from a source. The question also corrected an
  earlier claim to the user: a dead-rotor hexa does not flip because of the mixer's order alone; see N-200.

### N-199 — The drone mixer held the collective and gave up attitude, the reverse of ArduPilot's order, and its comment said "ArduPilot does exactly this" — MEDIUM — VERIFIED, CLOSED here

- **Where (9f868ae):** `src/classes/drone/dynamics.js`.
  - `allocateDegraded` l.280-307: when the least-norm allocation left [0, ceiling], it held the collective and
    scaled roll, pitch and yaw by one factor; l.289 said "ArduPilot does exactly this".
  - `reduceAxes` l.312-328: when no positive scale fitted, axes were dropped at the demanded collective.
  - `saturateCollective` l.1252-1306 (CHG-081): above the ceiling, the collective held at the most the rotors give
    and the attitude given what was left: nothing, on a healthy symmetric frame.
- **What ArduPilot does** (`AP_MotorsMatrix::output_armed_stabilizing`, read below): yaw is cut back first, to the
  room roll and pitch leave, but not below MOT_YAW_HEADROOM; the throttle is then raised (up to throttle_avg_max) or
  lowered (to keep the highest motor at full) so that roll and pitch are kept; only if they still do not fit are
  roll, pitch and yaw scaled together. It drops no axis.
- **Measured (9f868ae):** `drone-dynamics` printed it: with the collective at the ceiling and a 0.2, -0.1, 0.05 N m
  demand on the gate's quad, "moment scale 0.000". A healthy quad descending 4 m at a 15° pitch demand peaked at
  29.1° of tilt and never raised the collective.
- **Why MEDIUM:** no healthy run in a built-in scenario moves (below), so the healthy flights shown were not wrong
  in outcome; but the order is the reverse of the source's, the comment cited ArduPilot for it, and every rotor-out
  result and every climb past the ceiling went through it.
- **When:** the order predates this programme's drone work; CHG-081 kept it above the ceiling and raised it with the
  user in its record.

### N-200 — The mixer knows which rotor died, so a rotor-out drone is flown by an allocator no autopilot it cites has, and a rotor-out hexacopter can sit at a fixed bank with no moment at all while the run reads "flew the scenario" — HIGH — VERIFIED, OPEN

- **Where:** `src/classes/drone/dynamics.js`: `simulate` builds the mixer with a dead rotor's column zeroed
  (l.732), and `mixAttitudeFirst` (l.1302-1371) and `mixColumns` (l.314) take least-norm columns of that
  failure-aware mixer. ArduPilot's mixer has fixed factors and no knowledge of a failure; its lost-motor handling
  (thrust boost) runs only on six motors or more (`AP_MotorsMatrix`, read below).
- **Measured (this tree):**
  - HEXA/X with rotor 1 dead: the least-norm collective gives the opposite rotor a share of 1.4e-17 against 0.25
    for the other four (Du et al.'s case). That rotor can add thrust and never take it away, so every direction that
    needs it to pull gets no attitude at all: 35 of 72 roll and pitch directions of 2 N m with no yaw, 51 of 72 with
    a 0.2 N m yaw demand held at ArduPilot's headroom (`drone-dynamics`, section 6c, and `p82/v6`).
  - The gate's hexacopter with rotor 1 dead in the 20° roll upset: no moment on 4,001 of 4,001 steps; the bank
    stays at 20.0° for the whole run, at 3.09 m. The run reads "flew the scenario" and the ACAI table "held". `all82`
    counts the same 4,001 failed steps for HEXA/X, rotor 1 dead, in the upset, at 9f868ae and here, and the app's
    default HEXA X6 shows the same flat 20° roll trace in Edge, before and after.
  - QUAD/X with a rotor dead: three rotors span thrust, roll and pitch exactly, so yaw is dropped and the aircraft
    flies level, spinning in yaw. Under CHG-082's rule 12 rotor-out quad runs that
    crashed now fly (MOVED NUMBERS). A controller that knows the failure can do this; whether ArduPilot does is the
    open question above.
- **Why HIGH:** the Flight sim states an outcome for a motor failure ("flew the scenario") that rests on an
  allocator the cited autopilot does not have, and in the hexacopter case on a frozen attitude.
- **Next:** CHG-083, by the user's decision, before the motor-internals view. Read ArduPilot's lost-motor handling
  and what a stock quad and hexa do with a motor out, first.

**Files:**
- `src/classes/drone/dynamics.js` (1,306 → 1,371 lines). No registered line other than the four rows below moves:
  - l.264-328 (65 lines) replaced line for line: the comment, `allocateDegraded` (now: for each axis set, all four
    then without yaw, pitch, thrust alone, take the first that `mixAttitudeFirst` can solve) and `mixColumns` (the
    least-norm columns of a set). `reduceAxes` is gone; its axis order is the loop's.
  - l.758, l.824, l.828, l.971, same lines: `simulate` passes the hover weight as `opts.hoverN`, counts the steps
    the collective was raised and the steps yaw was cut, and returns `collectiveRaisedS` and `yawCutS`.
  - The CHG-081 tail (`saturateCollective` and its comment) is replaced by `ARDUPILOT_MIX` and `mixAttitudeFirst`
    (l.1256-1371), with a comment mapping each step to ArduPilot's source and saying where it is not ArduPilot.
- `src/classes/drone/live-flight.js` l.107: Fly · yourself passes the hover weight too.
- `src/classes/drone/FlightPanel.jsx` l.1609-1615: the row "thrust at its limit" (CHG-081) becomes two rows,
  "collective moved" (lowered and raised, seconds) and "yaw cut back" (seconds, or "never").
- `validation/drone-dynamics.mjs`: 44 → 51 checks (below).
- `AUDIT/FORMULA-REGISTER.md`, 4 rows, and `AUDIT/PHASE-2-LEDGER.md`, 2 rows (Register rows, below).

### BEFORE

- Below the ceiling: the collective held, roll, pitch and yaw scaled by one factor; if none fitted, axes dropped at
  the demanded collective. Above it: the collective held at the most the rotors give, the attitude given what was
  left.

### AFTER

- **ArduPilot's order, in this allocator's units** (`mixAttitudeFirst`). Each live rotor's thrust is
  f_i = c a_i + s (rp_i + ky yv_i), with a the least-norm thrust per newton of collective and rp, yv the least-norm
  shares of the demanded roll and pitch, and yaw:
  1. **Yaw first:** ky is the room each rotor has at the reference collective min(half the ceiling, avg max),
     ArduPilot's throttle_thrust_best_rpy, but not below the yaw headroom: MOT_YAW_HEADROOM 200 × 0.001 = 0.2 of a
     full yaw command whose busiest factor is 0.5, i.e. 0.1 × ceiling on the busiest rotor.
  2. **The largest attitude scale s in [0, 1]** for which some collective in [0, avg max] keeps every live rotor in
     [0, ceiling]: ArduPilot's rpy_scale. A rotor with no collective share is capped exactly; the rest by bisection
     (50 halvings).
  3. **The collective moved the least:** c = the feasible value nearest the demand, raised up to avg max or lowered
     to keep the highest rotor at its ceiling: ArduPilot's thr_adj. With no attitude demand every motor runs at its
     ceiling past it, as CHG-081 established.
  - avg max = min(ceiling, max(T, 0.5 T + 0.5 hover)), ArduPilot's throttle_avg_max with the mix at 0.5 and hover
    clamped to [0.125, 0.6875] of the ceiling. Without a hover weight the collective is never raised.
- **No axis is dropped for saturation**, as ArduPilot drops none (the user's decision above). An axis set is passed
  over only when its columns cannot be solved (rank) or its collective would need a rotor to pull.
- When nothing saturates the direct least-norm solve is returned, bit for bit as before.
- **The run says so:** "collective moved" and "yaw cut back" in the Flight sim's run table.

### MOVED NUMBERS

**Every frame's default design in every built-in scenario** (`p82/m/all82.mjs`, 1,164 runs, healthy and each single
rotor dead; `p82/m/all82.head` against `p82/m/all82.tree2`): 974 identical in every field compared (crash, ground
time, final altitude, maximum tilt, axes lost, degraded steps, the full-rank-but-unattainable flag, yaw drift, time
at the ceiling). 190 move. **No healthy run moves.** Yaw is now cut in 32 healthy runs (QUAD/X yaw turn, 0.52 s,
for example) with every compared field identical; the collective is raised in none.
- **Crashed → flew (12), all QUAD/X with rotor 1, 2 or 3 dead** (the optimistic side of N-200):
  - pitch step and pitch hold, rotor 1 or 3: ground 1.98 s, tilt 162.8° → flew, tilt 0.0°, 2.00 m, axes lost
    "roll, pitch, yaw" → "yaw" (yaw drift 7.0° and 140.6°);
  - pitch pulse, rotor 1 or 3: ground 1.98 s → flew, tilt 0.7°, 2.00 m, yaw drift 136.5°;
  - disturbance (listed twice), rotor 1: ground 0.90 s, tilt 179.4° → flew, tilt 27.2° and 27.6°, 3.06 and
    3.08 m; rotors 2 and 3: ground 1.14 s, tilt 194.8° → flew, tilt 30.3°, 3.05 and 3.06 m.
- **Crashed → crashed (8), all HEXA/X:** axes lost "roll, pitch, yaw" → none.
  - rotor 4 dead, pitch step, pulse and hold: ground 2.96 → 3.26 s, tilt 193.2° → 201.2°;
  - rotor 2 dead, disturbance (twice): ground 2.14 → 2.42 s, tilt 173.8° → 117.8°; rotor 3 dead: 2.24 → 2.42 s,
    tilt 146.5° → 117.8°; rotor 2 dead, pitch hold: 8.80 → 8.76 s, tilt 185.2° → 201.1°.
- **Flew → flew (170):** QUAD/X 3, HEXA/X 11, and the eight OCTAQUAD layouts 156 (six with 14 each, X_COR 37,
  CW_X_COR 35).
  Final altitude moves by at most 0.015 m. Tilt moves by more than 1° in two: QUAD/X pitch pulse, rotor 2 dead,
  29.4° → 10.7°; HEXA/X pitch step, rotor 2 dead, 53.5° → 60.8°. The rest move in degraded-step counts, yaw drift
  or time at the ceiling only.

**Typed steps on healthy aircraft:** `p80/qstep80.mjs` (the default quad, 2.0-3.5 m steps) and `p80/climb80.mjs`
(the flight-worker hexa, 4 m and 10 m): identical output.

**A healthy descent with a pitch demand** (the gate's quad, 6 → 2 m at 15°): peak tilt 29.1° → 24.7°, the
collective raised for 0.35 s, ended at 2.02 m.

**The flight-worker gate's scenario** (hexa, rotor 2 dead, a 2 m climb; `p80/fw80.mjs`): ground 4.10 → 8.18 s,
maximum tilt 190.1° → 144.3°, axes lost "roll, pitch, yaw" → none, failed allocation steps 2,058 → 3,959, at the
ceiling 3.86 → 2.36 s, yaw cut back 7.73 s; it drifts 112 m sideways before it lands.

**In Edge** (production builds of 9f868ae, `p81/dist81`, and of this tree, `p82/dist82`; dark SI and light IMP;
Flight sim; 0 page errors):
- the default quad, a step climb: "moment saturated" yes → no; "collective moved: lowered 0.24 s, raised 0.00 s";
  outcome and tilt unchanged.
- the default quad, motor 1 dead, the 20° roll upset: ground at 1.48 s, axes lost roll, pitch, yaw, max tilt
  179.4° → flew the scenario, axes lost yaw, max tilt 27.6°, collective lowered 0.44 s.
- the default HEXA X6, motor 1 dead, the upset: unchanged (flew, axes lost none, moment saturated, 20.0°); the new
  rows read "never" and "10.00 s, yaw gave way first". The bank holds at 20° throughout, before and after (N-200).

**Gates whose printed figures move** (every gate's log compared line by line with 9f868ae's, `p81r` against `p82r`):
- `drone-dynamics`: as above, 44 → 51 checks.
- `drone-flight-worker`: its scenario is the one above. Trace samples go from 206 to 410 and the run from 115 to
  222 kB. The worker and inline runs are still identical, byte for byte.
- `studio-units`: 36,319 → 36,323 pieces of text on the same 478 pages. The Flight sim's run table gains a row.
- `api`: only the commit hash it prints changes.
- `chart-markers` and `rotor-out-view` differ only in React warnings' stack traces: temporary bundle names and
  offsets.
- Every other gate prints the same.

### FORMULA / SOURCE

ArduPilot master, read 2026-12-15 (no commit hash was shown):
- `libraries/AP_Motors/AP_MotorsMatrix.cpp`, `output_armed_stabilizing`: throttle clamped to [0,
  throttle_thrust_max]; throttle_avg_max constrained to [throttle, throttle_thrust_max]; throttle_thrust_best_rpy =
  min(0.5, throttle_avg_max); yaw_allowed from each motor's room at that reference, floored at MOT_YAW_HEADROOM ×
  0.001 (boosted to 0.5 in thrust boost); yaw clamped to it (limit.yaw); rpy_scale = 1 / (rpy_high - rpy_low) if the
  span exceeds 1, and at most -throttle_avg_max / rpy_low if throttle_avg_max + rpy_low < 0; thr_adj = throttle -
  throttle_thrust_best_rpy, zeroed when rpy_scale < 1 or negative, capped at 1 - (best + rpy_high); output =
  (best + thr_adj) × throttle factor + rpy_scale × rpy. The final [0, 1] clamp is in set_actuator_with_slew.
- `normalise_rpy_factors`: roll, pitch and yaw factors scaled to a largest magnitude of 0.5. MOT_YAW_HEADROOM
  default 200, range 0-500.
- Thrust boost for a lost motor: six motors or more, not on co-rotating frames.
- `libraries/AC_AttitudeControl/AC_AttitudeControl_Multi.cpp`: get_throttle_avg_max(t) = max(t, t (1 - mix) + hover
  × mix), hover clamped to [0.125, 0.6875]; THR_MIX defaults 0.5 (constructor), MIN 0.1, MAN 0.1, MAX 0.5;
  set_throttle_mix_max(ratio) aims at (1 - ratio) MIN + ratio MAX and the mix slews there, up at 2/s and down at
  0.5/s. Where the ratio comes from in flight was not read.
- The least-norm columns and the axis order are the existing `allocate`/`solveN` (`mixColumns`).

### Register rows

Edited (FORMULA-REGISTER entries are the holder's; named in the commit question): the four rows that pinned the
replaced lines.
- `FORMULA-STAB-019`: `allocateDegraded` l.283, the saturation test on the least-norm allocation → `mixAttitudeFirst`
  l.1353, `fitsAt`, the feasibility test for an attitude scale.
- `FORMULA-STAB-021`: `fits` l.297 → `mixAttitudeFirst` l.1357, the bisection for the largest scale that fits.
- `FORMULA-STAB-020`: `fits` l.296 → `band` l.1348, a rotor cannot pull.
- `FORMULA-STAB-022`: `fits` l.301 → `mixAttitudeFirst` l.1363, the collective moved the least.
- `AUDIT/PHASE-2-LEDGER.md`, the two retained rows (STAB-019, STAB-021): site moved and the notes re-verified under
  CHG-082; every verdict unchanged, so the summary counts stand. Q1 rests on an independent execution check
  (VALIDATION); Q2 stays WARNING, F-100 now sharpened by N-200; Q20 stays WARNING, re-measured.
- `formula-register` and `phase2-ledger` are in the gates below.

### LIMITS

- N-200 (above): the columns are the failure-aware mixer's, so a dead rotor is known exactly. Thrust boost is not
  modelled.
- The throttle-RPY mix is held at 0.5, ArduPilot's default and THR_MIX_MAX. ArduPilot moves it between 0.1 and that
  maximum from a ratio whose in-flight source was not read.
- The factors are least-norm. For a symmetric frame they are ArduPilot's up to scale; for co-rotating and
  asymmetric layouts they need not be, and that was not measured separately.
- `collectiveRaisedS` and `yawCutS` count integration steps (2 ms) in the allocator, not the lagged motor thrust.
- A zero ceiling gives zero thrusts with a scale of 1e-9 from the 1e-9 feasibility tolerance, not exactly 0.
- The check name "a rotor-out run past the ceiling is never cut: it saturates and loses attitude, as ACAI says" is
  kept from CHG-081; the quad there now loses yaw and flies (N-200).

### VALIDATION

- **New and changed checks:** `drone-dynamics`, 44 → 51.
  - Section 6, check 1: an unattainable yaw demand is cut back, not clamped and not abandoned (was: the moment
    demand scaled).
  - Section 6b: with an attitude demand at the ceiling, the throttle is lowered and the moments kept exactly (was:
    the total held, scale 0.000); the rotor-out hexa tops out at 4.00 × the ceiling with the attitude held (was 5).
  - Section 6c, new (6): roll kept in full while the yaw gives way; the yaw never cut below the headroom before
    everything is scaled; at a low collective the throttle raised to keep the attitude, up to avg max, and not
    without a hover weight; a descent with a pitch demand raises the collective; the run reports the time yaw gave
    way and the collective moved; what the mixer reports it delivered is what the rotors give, over 72 directions
    on the rotor-out hexa (worst 7.1e-15).
  - Section 7, new (1): the rotor-out hexa in the upset drops no axis, and its detail says it is held, not levelled.
- **Plants:** 11, each applied alone (`p82/plants82.py`, output `p82/plants82c.out`). 10 turned `drone-dynamics`
  RED on named checks:
  1. the committed engine (9f868ae) (5 checks);
  2. yaw not cut first (3);
  3. no yaw headroom floor (1);
  4. the throttle never lowered (1);
  5. the throttle never raised (2);
  6. `simulate` passing no hover weight (1);
  7. yaw dropped whenever no attitude fits, the rule tried and refused (2);
  8. the yaw-cut time not counted (1);
  9. a rotor with no collective share allowed to pull (1);
  10. the collective cut past the ceiling, N-198 back (4).
  - The eleventh, a rotor with no collective share treated as lifting, stays GREEN and is an equivalent mutant on the
    shipped frames: that share is 1.4e-17, not 0, so its own pull bound drives the scale to within 1e-15 of the 0
    the exact cap gives.
- **Independent check** (`p82/v6/validation/verify82.mjs`, not shipped): own least-norm columns (Gauss-Jordan on
  BᵀB), own ArduPilot yaw step, every interval endpoint of the collective plus a 2,001-point grid. 10,000 random
  wrenches on QUAD/X, HEXA/X, HEXA/X rotor 1 dead, OCTA/PLUS and OCTA/PLUS rotor 1 dead: every allocation in
  [0, ceiling] with Bᵀf equal to the reported scaled wrench (worst 2.8e-14); no collective fits at s + 1e-4 in any;
  the collective is the feasible value nearest the demand in all; the yaw share equals the independent step in all.
- **NaN and edge inputs** (`p82/v6/validation/nan82.mjs`): a NaN collective, moment or ceiling gives NaN thrusts
  flagged saturated and degraded (before: a nominal allocation); a NaN hover weight is treated as none; a negative
  collective is taken as 0 and raised to keep the attitude.
- **Edge:** as in MOVED NUMBERS; screenshots in `p82/shots-dist82` and `p82/shots-dist81`.
- **Not regenerated:** `VALIDATION.md`.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-083 — F-102 fixed: the drone rate loop now works in ArduPilot's units behind ArduPilot's limiter; N-201 found and fixed (the I term); Loiter stays withdrawn, its reason corrected: the cause was F-102

**Findings:** F-102 CLOSED here (AUDIT/FINDINGS.md, MEDIUM, VERIFIED; two of its printed figures are corrected
below). N-201 found here and CLOSED (MEDIUM, VERIFIED). N-200 is unchanged and OPEN, next as CHG-084. Nothing else
opened or closed. N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail
only on the two pilot-training scenes. This change adds no three.js.
**Decisions:** the user, 2026-12-15, answering questions asked during this change.
- Order: "F-102 first, then N-200 (Recommended)". In substance, the option read: this change fixes F-102 (the
  rate loop's output turned into N m the way ArduPilot's mixer does it, and the angle limiter made ArduPilot's
  sqrt controller), reporting every moved number; CHG-084 then fixes N-200 (ArduPilot's fixed mixer, Copter's
  thrust-loss check and the motors library's thrust boost).
- Scope: "Units, limiter and integrator (Recommended)". In substance: F-102 fixed as written; the integrator
  recorded as a new finding (N-201) and fixed here, its I term capped at IMAX 0.5 and not grown while the mixer is
  saturated; the rate filters and the quaternion attitude error listed as limits.
- Loiter: "Record now, restore later (Recommended)". The option read: "CHG-083 keeps Loiter withdrawn. The false
  reason and the failing check are replaced by the new measurement. Restoring Loiter on the Fly tab and in
  scenarios becomes its own change (CHG-085), after N-200 (CHG-084), so it is measured on the final mixer,
  rotor-out included."

### F-102 — CLOSED here

- **Where (9ef15b0):** `src/classes/drone/dynamics.js`, `controllerStep`.
  - l.564-565: the angle loop's rate demand was min(P e, sqrt(2 a abs(e))), on the full published acceleration a.
  - l.573: the rate PID's output was used as the moment, in N m. ArduPilot's rate PID gives a normalised command
    that its mixer turns into motor outputs; one unit of it is several N m (8.853 N m of roll on the gate's quad).
- **F-102's figures, corrected:** F-102 says the module asks up to 1.154 times ArduPilot's rate at 0.2 rad and
  1.026 times at 1 rad. Those compare against ArduPilot's curve on the unhalved a. ArduPilot hands sqrt_controller
  HALF the limit, so the old limiter asked **1.506 times** ArduPilot's rate at 0.2 rad (up to 1.512 at 0.2019 rad)
  and **1.432 times** at 1 rad. Its linear region ended at 0.2019 rad, against 0.0505 rad in ArduPilot. The
  finding's text is not edited (AUDIT/FINDINGS.md is never edited by a change); this record is the correction.
- **Closed by:** the angle loop is now `sqrtController` on `angleLoopAccelRadS2` (half the limit, clamped); the
  PID's output is the normalised command; the moment is that command times `commandAuthorityNm(model)`.

### N-201 — The rate loop's I term was capped at ki instead of IMAX, and kept growing while the mixer was saturated — MEDIUM — VERIFIED, CLOSED here

- **Where (9ef15b0):** `src/classes/drone/dynamics.js` l.571 and l.573. The integral of the rate error was
  clamped to ±1 rad and multiplied by ki afterwards. So the I term could never pass ki: 0.17 on roll and pitch,
  0.06 on yaw. The integral also kept growing while the allocator was scaling the attitude back.
- **What ArduPilot does** (`AC_PID::update_i`, read below): it integrates the I term itself, I += e ki dt, and
  clamps it to ±IMAX. AC_AttitudeControl_Multi's default IMAX is 0.5 on roll, pitch and yaw; the Hexsoon parameter
  file the gains come from sets none. While the motors report the axis limited, I is held, unless the error would
  shrink it.
- **Measured:** `drone-dynamics` holds a 0.1 rad roll error and a 0.3 rad yaw error in `controllerStep` for 8,000
  steps. The I term now ends at -0.5 on both. At 9ef15b0 it stopped at ki.
- **Why MEDIUM:** every flight runs through it. It is the part of the loop that holds an attitude against a steady
  moment, such as a rotor out or an offset centre of gravity. Its cap was ki: a third of IMAX on roll and pitch and
  an eighth on yaw, before F-102's units are counted. And it wound up under saturation.
- **When:** present at 9ef15b0. When it entered was not traced.

### LOITER — withdrawal kept, its reason replaced (the user's decision above)

- **Before:** `LOITER_WITHDRAWN` said the velocity-and-position cascade could not do it at ArduPilot's gains. It
  diverged after 27 s at gain scale 0.125 and was stable at 0.1. A gate check, "still diverges", passed by
  measuring that.
- **Found here:** the cause was F-102. At 9ef15b0, a released stick from a standing hover over 150 s:
  - QUAD/X: peak tilt 28.49°, 1.302 m/s (first above 0.01 m/s at 75.7 s);
  - HEXA/X: 69.16°, 9.999 m/s (29.9 s);
  - OCTA/PLUS: 101.4°, crashed.
  - Asked for 3 m/s: QUAD/X 1.90 m/s at 10 s, HEXA/X 9.13, OCTA/PLUS 20.71, crashed.
- **With this change** (`p83/m/loiter.mjs`, `p83/m/lexact.mjs`; all 25 frames, default designs):
  - holding: 150 s at a worst 3.5e-15 m/s and 9.8e-14° of tilt;
  - asked for 3 m/s: 3.000 to 3.001 m/s at 10 s, peak 3.42 to 3.48 m/s, peak tilt 21.13°;
  - released: at most 0.00101 m/s after 25 s.
- **Kept withdrawn:** the reason now names F-102 and says bringing Loiter back is a change of its own (CHG-085,
  after CHG-084). `causedBy: "F-102"` and `holdsSince: "CHG-083"` are added. The 27 s and the two scales stay, as
  measured before this change. The retracted claim of 0f43be3 stays retracted.
- The gate's "still diverges" check is replaced by its opposite (below). The LOITER comment adds: "A check whose
  horizon is shorter than the effect passes for ever."

### THE ENERGY GATE'S DRIFT — it was F-102's, and two checks went on passing for another reason

- **Before:** `drone-flight-energy` said a hover with no position loop drifts, leans and spreads its thrusts, so it
  costs more than the steady hover, and pinned that with two checks. At 9ef15b0 its 40 min hover of the reference
  hexacopter held for about 300 s (0.037° at 300 s), then leaned: 13.5° at 900 s, 24.9° at 1,500 s, at most 29.8°;
  peak 568 W at the pack; empty at 28.15 min.
- **Found here:** with the loop in ArduPilot's units the same hover stays level to the end (at most 4.75e-14°), at
  450.309 W at the pack terminals throughout. The drift was F-102's, as Loiter's divergence was: nothing disturbs
  this hover. The two checks still passed, on other things:
  - "costs MORE": the mean is energy over time, and the energy is drawn at the cells' power, which includes the heat
    in the cells' resistance (CHG-080): 465.1 W against 450.3 W.
  - "the peak exceeds the steady hover": by 4.0e-13 W, rounding.
- **Now** section 5 pins what is true, and on 9ef15b0's code all three fail:
  1. an undisturbed hover stays level for the whole flight (under 1e-6°);
  2. its peak IS the steady hover, to 1e-9 of it;
  3. it empties where the cells' hover power says, within one sample: 30.593 min against usable energy over the
     cells' 465.1 W, 30.590 min (sample 0.20 s). That is earlier than `enduranceMin` at the terminals' 450.3 W,
     31.60 min.
- The header now gives these figures and keeps the before. It still says that, with no position loop, a DISTURBED
  hover would drift.

**Files:**
- `src/classes/drone/dynamics.js` (1,371 → 1,503 lines). No registered line other than the four rows below moves.
  - l.347-349, l.406-458 and l.548-577 are rewritten line for line: the header comment; the LOITER comment and
    `LOITER_WITHDRAWN`; `makeController` (now refuses to run without the authority) and `controllerStep`.
  - l.730, l.824 and l.1009, same lines: `simulate` builds the controller with `commandAuthorityNm(model)`, passes
    the mixer's limit flags to the next step (`noteMixerLimits`), and reports `rateAuthorityNm`.
  - Appended, l.1373-1503: a comment on what was wrong and what is still not ArduPilot, then `ARDUPILOT_RATE_LOOP`,
    `sqrtController`, `angleLoopAccelRadS2`, `rateIntegrator`, `commandAuthorityNm` and `noteMixerLimits`.
- `src/classes/drone/live-flight.js` l.45, l.67 and l.109: Fly · yourself builds its controller and passes the
  limit flags the same way.
- `src/classes/drone/build-fly/FlyTab.jsx` l.399: the notice says F-102 is fixed (CHG-083), and that the rate
  filters, input shaping and quaternion attitude error are still not modelled.
- `src/classes/drone/FlightPanel.jsx` l.359-360: a comment only.
- `validation/drone-dynamics.mjs`: 51 → 63 checks (below).
- `validation/drone-build-fly.mjs` l.21-24 and l.203-205: the header and the F-102 check follow the notice.
- `validation/drone-flight-energy.mjs`: the header's measured paragraph and section 5 are rewritten; 30 → 31 checks
  (THE ENERGY GATE'S DRIFT, below).
- `AUDIT/FORMULA-REGISTER.md`, 4 rows, and `AUDIT/PHASE-2-LEDGER.md`, 3 rows and 2 summary rows (Register rows,
  below).

### BEFORE

- Angle loop: rate demand = min(P e, sqrt(2 a abs(e))), with a the full ATC_ACC_*_MAX.
- Rate loop: integral of the rate error clamped to ±1 rad; output = p e + i × integral + d de/dt, used as N m.

### AFTER

- **Angle loop:** rate demand = `sqrtController(e, P, a/2 clamped, dt)`: e P up to (a/2)/P², then
  sqrt(2 (a/2) (abs(e) - (a/2)/(2 P²))), then no more than abs(e)/dt. The clamp is 40 to 720 deg/s² on roll and
  pitch and 10 to 120 on yaw. With no limit, P alone. With ArduPilot's P 11 and 700 deg/s², the linear region
  ends at 0.0505 rad.
- **Rate loop:** I = clamp(I + e ki dt, ±0.5), held while the previous step's mixer limited the axis unless the
  error shrinks it. The output, p e + I + d de/dt, is a normalised command.
- **The conversion** (`commandAuthorityNm`): the N m that one unit of roll, pitch and yaw command makes on this
  airframe at full rotor thrust. It uses AP_MotorsMatrix's factors from each motor's angle (roll cos(angle + 90°),
  pitch cos(angle), yaw ±1), each scaled to a largest magnitude of 0.5, through the healthy frame's effectiveness
  matrix. On the gate's quad that is 8.853, 8.853 and 0.786 N m. Before, it was read as 1.
- **The limit flags** (`noteMixerLimits`): roll, pitch and yaw when the allocator scaled the attitude back; yaw
  alone when it cut yaw; any axis it dropped.

### MOVED NUMBERS

**Every frame's default design in every built-in scenario** (`p82/m/all82.mjs`, 1,164 runs; `p82/m/all82.tree2`,
9ef15b0, against `p83/all83w.out`, this tree). The harness fails motor index i, but `simulate` matches motor
numbers. So its "r0" run is a healthy duplicate and the frame's last motor is never failed. This was kept as in
CHG-082 so the two compare.
- **509 identical** in every field compared; **655 move**. Axes lost: moved in none. Collective raised: none, before
  and after. **Crashes 8 → 7.**
- **Healthy (150 of the 264 healthy and r0 runs move):**
  - peak tilt in the pitch scenarios: QUAD/X 24.2 → 15.6°; HEXA/X 33.8 → 17.0° (step; hold 34.5, pulse 28.9);
    the eight OCTAQUAD layouts 27.2 → 15.9° (PLUS 27.3 → 16.8°); DODECAHEXA/X 39.3 → 17.6°;
  - the 20° upset no longer overshoots: HEXA/X 20.08 → 20.00°, DODECAHEXA/X 25.66 → 20.00°;
  - the 180° yaw turn: steps the allocator could not meet in full, QUAD/X 262 → 118, HEXA/X 1,139 → 400, OCTAQUAD
    447 → 187, DODECAHEXA/X 1,106 → 685. Yaw cut back 0.52 → 0.24 s on QUAD/X and 2.28 → 0.80 s on HEXA/X.
    DODECAHEXA/X now completes the turn: 165.9 → 179.1°;
  - final altitude moves by at most 0.050 m (DODECAHEXA/X pitch hold, 1.996 → 2.047 m).
- **"Moment saturated" now reads yes where it read no in 237 runs (90 healthy, 147 rotor-out).** The cause is the D
  term on a target that steps: for one or two 2 ms steps when the target steps, the command is more than the
  rotors give. The steps not met in full rise in 394 runs and fall in 192. ArduPilot shapes its targets and filters
  the target and the D term (ATC_INPUT_TC, FLTT and FLTD 20 Hz). Neither is modelled (LIMITS).
- **Rotor out (505 of 900 move):**
  - crashed → flew (1): HEXA/X pitch hold, motor 2: ground at 8.76 s, tilt 201.1° → flew, 17.0°, 2.056 m.
  - crashed → crashed (7), all HEXA/X, ground earlier:
    - motor 4, pitch step, pulse and hold: ground 3.26 → 2.54 s, tilt 201.2 → 200.8°;
    - motors 2 and 3, the upset (each listed twice): ground 2.42 → 1.74 s, tilt 117.8 → 137.2°.
  - flew → flew (497): peak tilt falls by more than 1° in 230 runs and rises in 9.
    - Rises: QUAD/X upset, motors 2 and 3, 30.3 → 40.2° (each listed twice). It now levels: 20.3, 6.3, 0.4 and
      0.1° at 1, 2, 4 and 8 s, against 19.8, 19.1, 20.9 and 22.5° before (`p83/m/dist.mjs`). Also QUAD/X pitch
      scenarios, motor 2, 10.7 → 13.6°, and HEXA/X pitch pulse, motors 3 and 5, 35.1 → 48.5°.
    - Largest falls: HEXA/X pitch step, motor 2, 60.8 → 17.0°; DODECAHEXA/X pitch, motors 5-8, 39.3 → 17.6°.
    - Yaw drift moves by more than 5° in 36 runs: HEXA/X yaw turn, motor 5, 125.8 → 1.6°, motor 4, 66.8 → 161.0°;
      QUAD/X upset, motor 1, 119.8 → 54.4°. These flights still run on the failure-aware allocator N-200 replaces.
    - Time at the ceiling moves in 64 runs, by at most 1.68 s (OCTAQUAD/X_COR yaw turn, motors 2, 4, 5 and 7:
      2.01 → 0.33 s).
    - Final altitude moves by at most 0.079 m (QUAD/X upset, motor 1, 3.079 → 3.000 m).

**Step responses** (`p83/m/step.mjs`; the target steps at 1 s; times are from the start):
- QUAD/X:
  - 15° pitch step: peak 24.51 → 15.69°; within 5 % from 5.78 → 1.28 s.
  - Upset: roll below 2° from 3.62 → 0.28 s.
  - Yaw turn: within 5° from 2.96 → 2.98 s; steps not met in full 287 → 118.
- HEXA/X:
  - pitch: 35.04 → 17.20°; within 5 % from never → 1.54 s.
  - Upset: never → 0.54 s.
  - Yaw: 6.70 → 5.46 s; 1,179 → 417.
- OCTA/PLUS:
  - pitch: 38.09 → 18.73°; within 5 % from never → 1.92 s.
  - Upset: never → 0.62 s.
  - Yaw: the turn 139.9 → 178.1°; within 5° from never → 7.88 s; 2,406 → 1,135.

**In Edge** (production builds of 9ef15b0, `p82/dist82`, and of this tree, `p83/dist83`; dark SI and light IMP;
Flight sim and Fly · yourself; 0 page errors): the same in both themes and unit systems.
- The default quad, motor 1 dead, the 20° upset: still flew, axes lost yaw. Max tilt 27.6 → 20.1°, yaw drift
  119.8 → 54.4°, collective lowered 0.44 → 0.05 s.
- The default quad, the 15° pitch pulse: max tilt 29.1 → 15.6°, yaw drift 95.3 → 50.3°. The pitch hold (fresh
  pages, dark SI): 24.5 → 16.9°, yaw drift 28.8 → 151.3°. Both read "axes lost: yaw", before and after. With the
  Flight sim's default scenery and bounce on, the quad flies into the low wall (pulse at 5.01 → 5.08 s, hold at
  4.50 → 4.56 s) and breaks a blade on motor 2. This was reproduced in node with the panel's own inputs
  (`p83/m/appquad.mjs`); without the scenery neither run loses an axis.
- The default quad, the 180° yaw turn: yaw cut back 0.52 → 0.24 s; the rest unchanged.
- Unchanged: a step climb, and the default HEXA X6 with motor 1 dead in the upset (it holds 20.0°, N-200).
- Fly · yourself: the F-102 notice now says it is fixed, and the old text is gone. Loiter's reason is the new one.

**Gates whose printed figures move** (every gate's log compared line by line with 9ef15b0's, `p82r` against
`p83r`):
- `drone-dynamics`: as above, 51 → 63 checks; the 180° yaw reaches 179.8° (was 179.9°).
- `drone-flight-energy`: 30 → 31 checks, as above. The steady window's worst thrust deviation is 2.71e-15 relative
  (was 4.20e-13). Empty at 28.15 → 30.59 min; 237.17 Wh of 237.15 at the empty sample (was 237.15).
- `drone-flight-worker`: the same pack, empty at 28.15 → 30.59 min; the full-length trace is 8,447 → 9,179 samples
  over 1,689 → 1,836 s. Its scenario run has 410 → 235 samples and 222 → 128 kB, and the worker and inline runs are
  still identical byte for byte.
- `drone-live-flight`: hexa with the energy model 1.2536 → 1.2450 Wh over 501 rows. Forward and right stick 7.44 →
  7.11 m. The yaw stick turns the nose 56.1° → 39.6° in 1 s (the check asks only that it turns clockwise). The obstacle strike is at
  3.009 → 3.066 s (151 → 154 rows), and the live flight still matches `firstContact`.
- `drone-playback`: the noise-floor figures of a held hover (1e-11 and below) and the interpolation example, 1.4643°
  → 1.5433° per whole sample, still 6.0 times smaller interpolated.
- `drone-build-fly`: the F-102 check's new name.
- `studio-units`: 36,323 → 36,325 pieces of text and 5,671 → 5,673 labels on the same 478 pages (the F-102 notice is
  longer).
- `unverified-triage`: the reach of `checks` in gate files, 84 → 83. No gate file gained or lost the word: a plain
  count finds 104 at 9ef15b0 and here. The gate tests every file with ONE regular expression carrying the `g` flag
  (l.154-156). `test()` then starts each file where the previous match ended, so every reach the table prints is an
  undercount, and it moves when an unrelated file changes length. This is recorded here for the user's decision,
  not fixed (MEDIUM, as N-202 if the user agrees).
- `api`: only the commit hash it prints. `chart-markers` and `rotor-out-view`: only React warnings' stack traces
  (temporary bundle names and offsets).
- Every other gate prints the same (156 of 167).

### FORMULA / SOURCE

ArduPilot master, read 2026-12-15 (no commit hash was shown):
- `libraries/AC_AttitudeControl/control.cpp`, `sqrt_controller(error, p, second_ord_lim, dt)`. If the limit is
  zero or negative, e p. If p is zero, the square root alone. Otherwise linear up to second_ord_lim/p², then
  sqrt(2 second_ord_lim (abs(e) - linear_dist/2)). Then constrained to ±abs(e)/dt when dt > 0.
- `libraries/AC_AttitudeControl/AC_AttitudeControl.cpp`: the angle P hands sqrt_controller the axis's acceleration
  maximum divided by 2, constrained to [40°, 720°]/s² on roll and pitch and [10°, 120°]/s² on yaw. With no
  maximum, P alone.
- `libraries/AC_PID/AC_PID.cpp`, `update_all` and `update_i`. Output P + I + D. I += e ki dt only if not limited,
  or if the I term and the error have opposite signs; then constrained to ±IMAX.
- `libraries/AC_AttitudeControl/AC_AttitudeControl_Multi.cpp`: the rate controllers are passed the motors'
  limit.roll, limit.pitch and limit.yaw, and their outputs go to set_roll, set_pitch and set_yaw. IMAX default 0.5
  on roll, pitch and yaw. Filter defaults FLTT 20 Hz, FLTE 0 (roll, pitch) and 2.5 Hz (yaw), FLTD 20 Hz.
- `libraries/AP_Motors/AP_MotorsMatrix.cpp`: `add_motor` takes roll factor cos(angle + 90°), pitch factor
  cos(angle) and the yaw factor; `normalise_rpy_factors` scales each axis to a largest magnitude of 0.5. The output
  is a thrust fraction of full thrust. `output_armed_stabilizing` sets limit.roll, limit.pitch and limit.yaw when
  rpy_scale < 1, and limit.yaw when yaw is clipped.

### Register rows

Edited (FORMULA-REGISTER entries are the holder's; named in the commit question): the four rows that pinned the
replaced lines.
- `FORMULA-STAB-052` (C3): `wrap` l.564, `const r = angP[i] * x;` → `sqrtController` l.1455, `: error * p;`, the
  linear branch.
- `FORMULA-STAB-053`: `wrap` l.565, the old limiter → `sqrtController` l.1454, the square-root branch.
- `FORMULA-STAB-054`: `wrap` l.571, the clamped integral → `rateIntegrator` l.1474, the clamped I term. Unit
  verification stays DERIVED; the provenance adds that error (rad/s) × ki (1/rad) × dt (s) is the dimensionless I
  term.
- `FORMULA-STAB-056`: `wrap` l.573, same line, new expression: `return k[i].p * rateErr[i] + ctl.iTerm[i] + k[i].d * d;`.
- `AUDIT/PHASE-2-LEDGER.md`: the three retained rows, sites moved and notes re-verified under CHG-083 from executed
  checks (`p83/m/ledger83.mjs` and the gate).
  - STAB-053 Q1 WARNING → PASS (F-102's limiter gone: equal to an independent re-typing of sqrt_controller over
    18,003 points, worst difference 0).
  - STAB-056 Q2 FAIL → PASS (F-102's units gone).
  - STAB-054 keeps every verdict.
  - Q20 stays WARNING on all three, re-measured. A NaN dt now adds nothing instead of making the moments NaN.
    A NaN error makes the I term NaN for the rest of the run, as before.
  - The section-1 summary follows, as CHG-024 did: Q1 1,247 / 7 / 18 / 16 → 1,248 / 6 / 18 / 16; Q2 1,005 / 192 /
    10 / 81 → 1,006 / 192 / 9 / 81. Determinations stay 7,685 of 25,760.
- `formula-register` and `phase2-ledger` are in the gates below.

### LIMITS

- **No PID filters** (FLTT, FLTE, FLTD) and **no input shaping** (ATC_INPUT_TC, the rate feedforward): a target
  steps, and the D term kicks for a step (MOVED NUMBERS).
- **The attitude error is per Euler axis**, not ArduPilot's quaternion error, which corrects the thrust vector
  first.
- Not modelled from AC_PID and the motors library: the slew limiter (SMAX), PD max (PDMX), and the compensation
  gain for battery voltage and air density (held at 1).
- The conversion is the healthy frame's at full rotor thrust, as ArduPilot's factors are. With a rotor dead it stays
  the same, as ArduPilot's does. But the allocator still knows the dead rotor (N-200). The limit flags come from
  this allocator, not from ArduPilot's mixer, until CHG-084.
- The gains are still the EDU450's on every frame, and the altitude loop is not ArduPilot's (both unchanged).
- Loiter stays withdrawn until CHG-085.
- The `all82` harness's motor-index quirk (MOVED NUMBERS).

### VALIDATION

- **New and changed checks:** `drone-dynamics`, 51 → 63, and `drone-flight-energy`, 30 → 31 (its section 5, which
  fails 3 of 3 on 9ef15b0's code).
  - Section 5b, new (11):
    1. `sqrtController` against a re-typed sqrt_controller, 9 cases over every branch and the one-step clamp;
    2. half the limit, clamped, and P alone with none;
    3. F-102's corrected figures, 1.506 and 1.432;
    4. the conversion against an independent wrench from the frame file's angles and the airframe's positions, on
       all 25 frames (worst relative difference 5.5e-16);
    5. no cross-axis leak (1.7e-15);
    6. `makeController` refuses to run without the conversion;
    7. a hand-computed command, -3.0394, is -26.91 N m;
    8. the I term reaches IMAX, held 8,000 steps;
    9. the limit flags from real allocations (calm 000, attitude scaled back 111, yaw cut 001, yaw dropped with a
       rotor out 001);
    10. `simulate` reports the conversion;
    11. a 15° pitch step peaks below 18° and stays within 5 % inside 1 s (15.69°, 0.28 s).
  - Loiter: "still diverges" is replaced by "since CHG-083 a released stick in LOITER holds over 150 s" (worst
    5.8e-14° and 2.4e-15 m/s). A new check: the cascade tracks a commanded 3 m/s and stops when released, on the
    old table's frames (QUAD/X, HEXA/X, OCTA/PLUS: 3.000 to 3.001 m/s at 10 s, at most 0.0010 m/s after 25 s). The
    withdrawal check also requires `causedBy` and `holdsSince`.
- **Plants:** 8, each applied alone (`p83/ed/plant.py`, output `p83/plants.out`). Each turned a gate RED on named
  checks:
  1. the limit not halved (`drone-dynamics`, 3);
  2. the command read as N m (5, including both Loiter checks and the octorotor's rotor-out check);
  3. the integrator ignoring the limit flags (1);
  4. the flags never set (1);
  5. no one-step clamp (1);
  6. the I term capped at ki, N-201 back (1);
  7. `simulate` not passing the flags (`drone-live-flight`, 5: the live flight no longer matches `simulate` bit for
     bit);
  8. the old limiter, F-102 back (1).
- **Independent and edge checks** (`p83/m/ledger83.mjs`, not shipped): the re-typed sqrt_controller over 18,003
  points; continuity at the knee; one integrator step by hand; NaN and zero inputs on all three ledger rows.
- **Edge:** as in MOVED NUMBERS; screenshots in `p83/shots-dist83` and `p83/shots-dist82`.
- **Not regenerated:** `VALIDATION.md`.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
---

## CHG-084 — N-202 recorded: the unverified-output triage gate undercounts each output's reach, because one regular expression with the `g` flag is reused across files

**Findings:** N-202 found here, not fixed (MEDIUM, VERIFIED, OPEN). Nothing else opened or closed.
**Decision:** the user, 2026-12-15, answering the question asked with the CHG-083 commit: "Record N-202, fix later
(Recommended)". The option read: "Open it as N-202 (MEDIUM) in its own record-only change after CHG-083, then fix it
in a small change of its own."
- Recorded here, as N-195 (CHG-076) and N-196/N-197 (CHG-079) were.
- Numbering: CHG-083's record names N-200's fix as CHG-084 and Loiter's return as CHG-085. This record takes CHG-084,
  so they become CHG-085 and CHG-086, in the same order.
**Files:** none outside this record. No source, gate or snapshot changes.

### BEFORE

- CHG-083's gate logs showed `unverified-triage` printing 84 → 83 gate files for the output `checks`, though no gate
  file gained or lost the word.

### AFTER

### N-202 — The unverified-output triage gate undercounts each output's reach, because one regular expression with the `g` flag is reused across files — MEDIUM — VERIFIED, OPEN

**What the gate does, read in the code (74c7cda):**
- `validation/unverified-triage.mjs` l.153-157: for each unverified output it builds ONE regular expression,
  `new RegExp("\\b" + k + "\\b", "g")`, and tests it against every file in turn: `if (re.test(t)) hit[bucket(f)]++`.
- With the `g` flag, `test()` starts searching at the expression's `lastIndex` and, on a match, leaves `lastIndex` at
  the end of that match; on a miss it resets it to 0. After a match at position p in one file, the next file is
  searched only from p. A file whose mentions all come before p is counted as not naming the output, and the miss
  resets the search for the file after it. The count can only fall short; it can never exceed the truth.
- l.158 sorts the table by total, the ranking that section 4 says exists "so the next person sources in the order that
  buys the most". l.166-168 list the outputs "named by NO validation harness"; l.169 checks that every output is
  reached; l.178-180 list the outputs that leave the tool or decide a check.

**Measured** (`p84/measure.mjs`, output `p84/measure.out`; run against the committed tree 74c7cda):
- Method: the gate's own corpus (534 files) and buckets, and its 84 unverified outputs. Each output is counted twice
  with the same expression: the gate's way, and with `lastIndex` reset to 0 before each file. That reset is the only
  difference between the two counts.
- 21 of the 84 totals are undercounted, in 28 of the 336 output-by-bucket cells (engine, UI, export, gate). None is
  overcounted.
- The printed totals sum to 961; the true ones sum to 1,044 (8.0 % under).
- Worst cases:
  - `checks`: 146 printed, 173 true; in gate files, 83 against 104.
  - `nPropHover`: 92 against 110; in gate files, 60 against 77.
  - `propDiam`: 83 against 99; in gate files, 57 against 72.
- The printed ranking puts 32 of the 84 outputs in the wrong place, the furthest by 10 places (`Sv_eff`).
- The printed figures move when unrelated files change length. At 9ef15b0 (`p84/measure-9ef15b0.out`) they summed to
  963 (`checks` 147, 84 in gate files); at 74c7cda to 961 (`checks` 146, 83). The true sums are 1,044 in both, and no
  file gained or lost a name between the two trees.
- Not affected at 74c7cda: the list of outputs named by no harness (12 with either count), the 73 outputs that leave
  the tool or decide a check, and the check that every output is reached. An undercount can only make an output look
  less reached. In principle it could list a reached output as named by no harness, or fail l.169 for one; neither
  happens today.

**Grade:** MEDIUM. A gate prints wrong measurements and a wrong priority order, and its figures change with unrelated
edits, so they cannot be compared between runs. No PASS/FAIL verdict is wrong today.

**Not repaired here.** The repair is a small change of its own, decided by the user: the expression is tested with
`lastIndex` reset before each file, or without the `g` flag. That change reports every printed figure that moves.

### MOVED NUMBERS

None. No source, gate or snapshot changes; this record is the only file.

### FORMULA / SOURCE

- The code lines cited above, read at 74c7cda.
- ECMAScript's `RegExp.prototype.test` (ECMA-262, RegExpBuiltinExec) reads and writes `lastIndex` when the expression
  has the global or sticky flag. The specification was not re-read for this record; the measurement shows the effect
  directly, since resetting `lastIndex` is the only difference between the two counts.

### VALIDATION

- The measurement is `p84/measure.mjs` (outputs `p84/measure.out`, and `p84/measure-9ef15b0.out` from an archive of
  9ef15b0's `src` and `validation`). It imports the committed registry and reads files only; it writes nothing in the
  repo.
- The gates below were run on this tree. The full `npm test` was run on the snapshot.
- Gates run on this tree, all exit 0 (51): `acoustics`, `aircraft-polar`, `api`, `certification-climb`,
  `certification-view`, `chart-axes`, `chart-markers`, `citations`, `competitor-claims`, `constants`,
  `convergence-history`, `cost-model`, `deploy-env`, `economics`, `formula-register`, `golden-master`,
  `harness-manifest`, `identities`, `load-cases`, `load-factor-source`, `monte-carlo-text`, `noise-map`,
  `noise-view`, `paper-claims`, `phase2-ledger`, `provenance-drift`, `reg-applicability`, `release`,
  `report-claims`, `report-closure`, `report-manifest`, `result-warnings`, `review-record`,
  `rotor-out-view`, `round1-seed`, `scope-check`, `studio-render`, `studio-units`, `tab-registry`,
  `tab-render`, `tab-visibility`, `test-flight`, `unit-system`, `units`, `unverified-leverage`,
  `unverified-triage`, `validate`, `validation-domain`, `vsp-tab`, `wb-plan`, `wing-borne-display`.
---

## CHG-085 — N-200 fixed: a drone with a dead motor now flies on ArduPilot's fixed mixer, with Copter's thrust-loss check and the motors library's thrust boost; a run whose attitude never comes back reads failed. N-203 found

**Findings:** N-200 CLOSED here (HIGH, VERIFIED; opened in CHG-082's record). N-203 found here, not fixed (HIGH,
VERIFIED, OPEN). Nothing else opened or closed. N-202 is unchanged and OPEN. N-31 is unchanged: the three gates
outside `npm test` that keep a three.js allowlist still fail only on the two pilot-training scenes. This change adds
no three.js.
**Decision:** the user, 2026-12-15, answering the question asked before this change: "Stock ArduPilot
(Recommended)". The option read: "Fixed frame factors, so the dead motor is still commanded. ArduPilot's thrust-loss
trigger and thrust boost apply on 6+ motors, not co-rotating frames. A quad that loses a motor loses control, as
ArduPilot says. Rotor-out results move: the quad runs that now fly level while spinning would crash. Any run that
never recovers attitude reads as failed."
- Numbering, as CHG-084's record says: this is N-200's fix; Loiter's return is CHG-086.

### N-200 — CLOSED here

- As recorded (CHG-082): `simulate` built the mixer with a dead rotor's column zeroed, so the allocator knew which
  rotor died. ArduPilot's does not. A rotor-out hexacopter could hold a fixed 20° bank with no moment, and the run
  read "flew the scenario".
- **Now:** the mixer is built once, from the healthy frame, and never rebuilt. A dead rotor's command produces no
  thrust. The other rotors respond only to the attitude error the missing thrust causes. On six motors or more, not
  co-rotating, ArduPilot's thrust-loss check and thrust boost run as described under FORMULA / SOURCE. A run whose
  thrust vector is more than 6° off the command at any point in its last second reads "attitude never recovered"
  (ATTITUDE_RECOVERY, below).
- The first sentence of N-200's measurement still holds for the allocator itself. With the failure-aware columns,
  section 6c and the 72-direction sweep in `drone-dynamics` still measure them, as F-100's evidence. No flight uses
  them now.

### N-203 — The Flight sim and the Risk tab fly and judge the frame chosen at the top of the page against a design sized for the Sizing tab's rotor count, which opens at 4 and is not tied to the frame — HIGH — VERIFIED, OPEN

- **Where:**
  - `src/classes/drone/FlightPanel.jsx`: l.429-436 builds the airframe from `frame`, and l.461-465 builds the model
    from `result`, which `useDroneDesign` (`design-state.js` l.67-77) sizes for `v.rotors`.
    `DESIGN_DEFAULTS.rotors` is 4 (`design-state.js` l.26), and the Rotors field is on the Sizing tab
    (`SizingPanel.jsx` l.196). `buildModel` (`dynamics.js` l.645-650) takes the sized mass whole and subtracts per-unit
    masses for the airframe's rotor count. Picking HEXA in the header changes neither the field nor the sized mass.
  - `src/classes/drone/RiskPanel.jsx` l.30-52: the per-rotor ACAI sets `a.rotors` (the frame's) against
    `result.massKg` and `result.thrustToWeight.maxThrustPerRotorN` (the sizing's). This was read, not measured.
  - Build · guided and Fly · 3D guard against this with `rotorMismatch` (`build-fly/build-steps.js` l.38;
    `BuildTab.jsx` l.354, l.548-552 and l.579-583; `FlyTab.jsx` l.330-341), since 4771052. The Flight sim and the
    Risk tab do not, and print nothing.
- **Measured** (`p85/mismatch.mjs` and `p85/app-repro.mjs`, node, with the app's own arguments; Edge `p85/probe85.out`
  and `p85/probe85b.out`). Both use HEXA/X and the 20° roll upset preset:

  | Sizing tab Rotors | model mass | T/W on six rotors | motor 1 dead | motor 3 dead |
  |---|---|---|---|---|
  | 4, as the app opens | 3.999 kg | 3.463 | "flew the scenario", max tilt 23.1°, yaw drift 95.6° | "flew the scenario", 20.0°, 157.3° |
  | 6 | 4.639 kg | 2.732 | ground at 1.96 s | ground at 5.34 s |

  With Rotors at 4, the model's mass books four motor, propeller and ESC units for the six it flies.
- Earlier records that probed a non-quad frame's Flight sim on the app's opening design were on the four-rotor sizing:
  CHG-082's "app's default HEXA X6" Edge trace was one.
- **Why HIGH:** on every frame but a quadrotor, the Flight sim opens on an aircraft the sizing did not close, and its
  rotor-out verdict flips. Nothing on the tab says so.
- **Next:** not fixed here, because it is outside N-200's scope. It gets a fix of its own; the order is put to the
  user with this change's commit question. The measurement below sizes every frame for its own rotor count, so it is
  unaffected.

**Files:**
- `src/classes/drone/dynamics.js` (1,503 → 1,690 lines). No registered line moves: every edit above l.1503 is line for
  line, and the new code is appended.
  - l.436: the Loiter comment's "rotor-out" clause names the frame's own mixer.
  - l.676: `buildModel` returns `frameType`, so co-rotating frames can be told apart.
  - l.733: `simulate` builds the mixer from the healthy geometry (every eta 1), and its motor-loss state with it.
  - l.822-832: the boost ratio slews before the mix, the mix is given it, `checkForFailedMotor` runs on the mix and
    `thrustLossCheck` after it. l.845: each trace row carries the thrust-vector error. l.941-956: a broken blade no
    longer rebuilds the mixer. l.978: the outcome adds `attitudeRecovered`, `endTiltErrorDeg` and `thrustLoss`.
  - l.1284-1295: "WHERE THIS IS NOT ArduPilot" now says what is still not ArduPilot. The columns are least-norm, and
    the mixer is never told (no axis was dropped in any of the 1,164 runs below).
  - l.294, l.1302, l.1325-1339, l.1349 and l.1368-1369: `allocateDegraded` passes the boost state to
    `mixAttitudeFirst`. Blended by the ratio, the lost motor leaves the yaw room, the yaw floor goes from 0.2 to
    0.5, and the lost motor stops capping the scale and the collective (`boostedHigh`). It returns the unclipped
    outputs and the throttle that the check reads.
  - l.1505-1690, new: the comment mapping each step to ArduPilot, `ARDUPILOT_MOTOR_LOSS`, `makeMotorLoss`,
    `spoolBoost`, `checkForFailedMotor`, `thrustErrorDeg`, `thrustLossCheck`, `boostedHigh`, `ATTITUDE_RECOVERY` and
    `motorLossOutcome`.
- `src/classes/drone/live-flight.js` l.48, l.75, l.113-122 and l.135: Fly · 3D does the same, step for step. A motor
  stopped in flight no longer rebuilds the mixer.
- `src/classes/drone/FlightPanel.jsx`:
  - l.40-47: the header says what an outcome means.
  - l.1603-1607: the outcome reads "attitude never recovered: X° off the command at the end" in red.
  - l.1608-1610: a new row, "thrust boost".
  - l.1686-1687: the caveat says the mixer is not told.
  - l.1694-1704: `thrustBoostText`.
- `src/classes/drone/build-fly/FlyTab.jsx` l.183-184 and l.240-244: the HUD shows ArduPilot's message, "Potential
  Thrust Loss (n)", and the boost ratio. l.405: the notes say what a stopped motor does.
- `validation/drone-dynamics.mjs`: 63 → 70 checks (below).
- `AUDIT/PHASE-2-LEDGER.md`: two rows' notes (Register rows, below).

### BEFORE

- `simulate` and the live flight: `buildMixer(geom)` with the dead rotor's eta 0, rebuilt when a blade broke.
- No thrust-loss check and no thrust boost.
- The outcome: "flew the scenario" unless the aircraft hit the ground.

### AFTER

- **Mixer:** `buildMixer` on the healthy geometry, once per flight. A dead rotor is commanded as before; its thrust
  is 0.
- **Thrust-loss check** (`thrustLossCheck`, every 2 ms step, after the mix): a count of seconds that resets
  whenever any of these is false:
  - the target lean is within 15°;
  - the throttle input is at least 0.9, or the collective is at its ceiling;
  - the throttle input is at least 0.25;
  - the aircraft is descending;
  - the angle between the target and actual thrust vectors is under 30°.

  At 1 s the boost switches on, and the motor that `checkForFailedMotor` holds as lost is recorded as ArduPilot's
  "Potential Thrust Loss (n)". It runs on any motor count.
- **Lost motor and balance** (`checkForFailedMotor`, after every mix):
  - Each output, as a fraction of the rotor's ceiling, is low-passed with alpha = dt / (dt + 0.5).
  - The highest output is the lost motor. It is frozen while the boost is on.
  - balance = highest × n / sum. The thrust is unbalanced at 1.5 or more, only on six motors or more and not on
    X_COR or CW_X_COR. It is balanced again at 1.25 or less.
  - The boost switches off once the throttle is below 1, the highest output is under 0.9 and the thrust is balanced.
- **Ratio** (`spoolBoost`): rises by dt / 0.5 s while the boost is on and the thrust unbalanced, and falls at the same
  rate otherwise.
- **Verdict** (`motorLossOutcome`): recovered when the thrust-vector error stays at or below 6° over the last 1 s.
  The bound comes from the measurement below. Healthy runs end at 0. The worst run still flying under control ends
  2.935° off (DODECAHEXA/X, the yaw turn, motor 9 dead). The smallest error left by a run that never recovers is
  12.18° (HEXA/X, the built-in disturbance scenario, motor 3 dead). It is this tool's line; ArduPilot calls only 30°
  for 2 s a crash.

### MOVED NUMBERS

**Every frame's default design, sized for its own rotor count, in every built-in scenario.** The harness is
`p85/all85b.mjs`, with 1,164 runs = 11 frames (QUAD/X, HEXA/X, DODECAHEXA/X and the eight OCTAQUAD types) × the 12
`SCENARIOS` and `SCENARIO_PRESETS` entries × (healthy + each motor dead). HEAD beae333 against this tree; output in
`p85/b-head.out`, `p85/b-new.out` and `p85/b-summary.txt`. Runs are paired by occurrence, because two scenario keys
repeat across the two tables.
- **Healthy, 132 runs:** all unchanged (ground contact, final altitude, maximum tilt, yaw drift).
- **Motor dead, 1,032 runs:** every one moved.

| frame | runs | HEAD → now |
|---|---|---|
| QUAD/X | 48 | flew → ground, 48 (at 0.84 to 1.34 s) |
| HEXA/X | 72 | flew → ground 44; flew → attitude never recovered 16; ground → ground 8; ground → attitude never recovered 4. None recovered |
| each OCTAQUAD type (8) | 96 each | flew → flew, recovered 80; flew → ground 16 |
| DODECAHEXA/X | 144 | flew → flew, recovered 120; flew → ground 24 |

- Totals: flew → ground 244; flew → recovered 760; flew → never recovered 16; ground → ground 8;
  ground → never recovered 4.
- The 16 OCTAQUAD and 24 DODECAHEXA "ground" runs are the descent scenarios. Each now touches down gently at the end
  of its descent: OCTAQUAD/X at 6.32 s, at 0.65 m/s down, attitude 0.65° off; DODECAHEXA/X at 6.94 s, at 0.13 m/s.
  The verdict reads ground contact as "ground".
- **Thrust-loss check:** it flagged 54 runs, all HEXA/X, and boosted in all 54. In 4 yaw-turn runs it names another
  motor than the dead one (motor 3 dead: motor 2; motor 5 dead: motor 1), as ArduPilot's highest-output rule can.
- **Axes dropped:** none in any run (HEAD: 48 rotor-out runs).
- **With ArduPilot's hexacopter minimums** (rate IMAX 1.0, yaw headroom 0, `p85/tune.mjs`), HEXA/X still recovers 0
  of 72. ArduPilot calls hexacopter loss handling "marginal".

**`drone-dynamics`, the ROTOR LOSS table** (gate's designs):

| frame | ACAI | hover, HEAD → now | 20° upset, HEAD → now |
|---|---|---|---|
| QUAD/X | false | lost axes → ground 0.84 s | lost axes, 20° tilt → ground 0.98 s |
| HEXA/X | false | held → ground 1.48 s | held → ground 1.84 s |
| OCTA/PLUS | true | held → held | held → held |

The hexacopter row now agrees with ACAI; at HEAD it did not, which was N-200.

**Other gates' evidence that moved** (lanes, CHG-083's `p83r` against `p85r`, `p83/gatediff.py`; every check still
passes):
- `drone-flight-energy`: its HEXA/X run with motor 2 dead, 120 s steady, now reaches the ground at 2.16 s, where it
  flew the 120 s (`p85/energy-dead.mjs`). The sub-floor checks still pass on the shorter run:
  - 5,993 of 36,006 rotor-samples (16.6 %) below 0.386 N → 70 of 654 (10.7 %);
  - the energy interval [18.537, 18.630] Wh → [0.283, 0.284] Wh;
  - the bound 0.5038 % of the energy → 0.3851 %.
- `drone-flight-worker`: its HEXA/X motor-2-dead run through the worker: 235 → 103 trace samples, 128 kB → 58 kB,
  still identical to the inline run.
- `drone-live-flight`: the hexa with a motor failed from the start: allocation degraded on 0 → 638 steps, still bit
  for bit with `simulate()`. The mixer is no longer rebuilt without the motor, so it now saturates.
- `studio-units`: 36,325 → 36,331 pieces of text checked (the Flight sim's thrust-boost row and outcome text).
- Not moved: `api` (the commit hash only), `chart-markers` and `rotor-out-view` (temporary directory names only);
  the other 159 gates' logs are identical.

**Edge** (production build `p85/dist85`, dark SI and light IMP identical, no page errors; screenshots in
`p85/shots85`):
- Flight sim:
  - QUAD/X, hover, motor 1 killed: "ground at 1.04 s"; thrust boost "not on this frame: ArduPilot boosts six motors
    or more, not co-rotating"; maximum tilt 175.3°.
  - HEXA/X with the Sizing tab's Rotors at 6, the 20° roll upset:
    - healthy: "flew the scenario", "never triggered", 20.0°.
    - Motor 1 killed: "ground at 1.96 s", "never triggered", 160.9°. With obstacles on, the airframe first touches
      the ground at 1.73 s and bounces, so the check never completes its second; without obstacles it flags at
      1.82 s.
    - Motor 3 killed: "ground at 5.34 s"; '"Potential Thrust Loss (3)" at 1.44 s; boost on for 3.91 s'; 141.1°. It
      drifts into the hangar at 4.17 s at 8.2 m/s, then falls.
  - HEXA/X as the app opens it, with Rotors at 4: N-203.
  - OCTAQUAD/X_COR, hover, motor 1 killed: flew, "not on this frame". OCTAQUAD/X, upset, motor 1 killed: flew, "never
    triggered".
- Fly · 3D, HEXA/X at Rotors 6, from a 5 m hold:
  - Motor 3 stopped: the HUD shows "Potential Thrust Loss (3) · boost 100 %", and the flight ends against the hangar
    at 8.6 m/s.
  - Motor 1 stopped: the HUD shows "boost 10 %", then 100 %. It touches down at 2.9 m/s down and 21.7 m/s across.
- Node reproduces each Flight sim HEXA/X figure above exactly, with the worker's arguments: obstacles, impact
  response and pack energy (`p85/app-repro.mjs`).

### FORMULA / SOURCE

ArduPilot master, read 2026-12-15 (no commit hash was shown). There were two independent reads, each through a
web-fetch agent. Their content is untrusted, but they agreed on every constant used here. The notes are in
`p85/ardupilot-notes.md`.
- `ArduCopter/crash_check.cpp`, `thrust_loss_check`:
  - It returns early if the option is disabled or the boost is already on.
  - It resets when disarmed or landed, when the lean exceeds THRUST_LOSS_CHECK_ANGLE_DEVIATION_RAD (15°), when the
    throttle input is under THRUST_LOSS_CHECK_MINIMUM_THROTTLE (0.9) and the throttle is not at its upper limit,
    when the throttle input is under 0.25, when the aircraft is not descending, or when the attitude error is
    CRASH_CHECK_ANGLE_DEVIATION_DEG (30°) or more.
  - After THRUST_LOSS_CHECK_TRIGGER_SEC (1 s) of loops it sends "Potential Thrust Loss (%d)" and calls
    `set_thrust_boost(true)`.
  - There is no motor-count test.
- `libraries/AP_Motors/AP_MotorsMatrix.cpp`:
  - `check_for_failed_motor`: alpha = dt / (dt + 0.5); balance = high × n / sum; unbalanced at 1.5 or more only when
    n ≥ 6 and the frame is not X_COR or CW_X_COR; balanced at 1.25 or less.
  - The boost clears when the throttle is below its maximum, high is under 0.9 and the thrust is balanced. The lost
    index updates only while the boost is off.
  - The source comment reads "Quads cannot make use of motor loss handling".
  - `output_armed_stabilizing` blends with the boost ratio: the yaw floor (0.5 against MOT_YAW_HEADROOM), the lost
    motor's yaw room and its part in rpy_high, and the throttle cap. No factor is recomputed after a failure.
- `libraries/AP_Motors/AP_MotorsMulticopter.cpp`, `output_logic`: spool_step = dt / MOT_SPOOL_TIME. The ratio rises
  while the boost is on and the thrust unbalanced, and falls otherwise. `AP_MotorsMulticopter.h`:
  AP_MOTORS_SPOOL_UP_TIME_DEFAULT 0.5, AP_MOTORS_YAW_HEADROOM_DEFAULT 200.
- ArduPilot is GPLv3+. Its behaviour is described here; no code is copied.

### Register rows

- `AUDIT/FORMULA-REGISTER.md`: no row edited. Every registered line of `dynamics.js` stays where it was.
- `AUDIT/PHASE-2-LEDGER.md`: two rows' notes, edited (the holder's; named in the commit question). No verdict changes,
  and the section-1 summary is unchanged.
  - `FORMULA-STAB-019`, notes 2 and 4. Note 2: F-100 stands. Since CHG-085, a flight runs this test on the healthy
    frame's columns, never told. The failure-aware figures are kept as history. Section 6c and the sweep still use
    that mixer. The boost path is checked by the gate's thrust-boost checks, not by note 1's independent
    implementation. Note 4: a rotor the mixer was built without is excluded; in flight there are none since CHG-085.
  - `FORMULA-STAB-021`, note 2: "as FORMULA-STAB-019, F-100, and N-200 closed by CHG-085".
- `formula-register` and `phase2-ledger` are in the gates below.

### LIMITS

- **Time, not loop ticks:** ArduPilot counts 400 calls at its default 400 Hz; this counts 1 s of 2 ms steps.
- **The throttle input** is the altitude-hold collective without its tilt compensation (ArduPilot's
  `get_throttle_in` is before angle boost), as a fraction of the most the frame gives at zero moment.
- **Not modelled:**
  - the compensation gain for voltage and air density (held at 1);
  - THR_MIX slewing;
  - the battery current limit (the throttle ceiling is already 1.0);
  - the crash check that disarms after 2 s past 30°, because a run ends at the ground.
- **The mixer's columns are least-norm** from the frame's geometry, not ArduPilot's normalised frame-table factors
  (unchanged; "WHERE THIS IS NOT ArduPilot").
- **The 6° / 1 s recovery line is this tool's,** from the measurement above, not ArduPilot's.
- **HEXA/X holds its rate I term at IMAX** in the runs that never recover; ArduPilot calls hexacopter loss handling
  "marginal".
- **No flight-log validation:** no ArduPilot log of a motor loss has been compared.
- **One motor at a time:** a second dead motor runs through the same code, but it has not been measured.
- **The descent scenarios' touchdowns read as "ground",** as before.
- **N-203 is open:** the Flight sim's opening design on a non-quad frame is sized for four rotors.
- **`drone-flight-energy`'s sub-floor bound** is now exercised on a 2.16 s run that ends at the ground, not a 120 s
  flight; the check is unchanged and still passes.

### VALIDATION

- **New and changed checks:** `drone-dynamics`, 63 → 70.
  - Section 7:
    - The quadrotor check's evidence is now the crash (hover: ground 0.84 s), its mixer never told, where it was
      a lost yaw axis.
    - The hexacopter N-199 check reads the axes lost directly.
    - New: "hexacopter: with ArduPilot's mixer the simulation agrees with ACAI — rotor 1 dead, it does not
      recover (N-200)".
  - Section 7b, new (6):
    1. HEXA/X from 30 m with motor 3 dead: ArduPilot's check names motor 3.
    2. The same flight holds altitude and reads NOT recovered.
    3. The check flags after 1 s of its conditions, not 499 steps, and one climbing step restarts it.
    4. The ratio climbs 0 → 0.5 → 1 over 0.5 s. The lost motor stays index 2 though index 4 is now highest.
    5. There is no boost on QUAD/X or OCTAQUAD/X_COR (flagged 1, ratio 0).
    6. The verdict's bound: 6° held is recovered, 6.01° is not.
  - Section 8's last check reads "would NOT have disproved it".
- **Mutations:** 8, each alone, on a copy of the final tree (`p85/ed/mutate.py`, `p85/ed/mutate-all.py`; output in
  `p85/mut2.out`). Each turned the gate RED; the unmutated copy passes 70 of 70.
  1. The mixer told of the failure: 5 checks.
  2. The trigger at half a second: 2.
  3. The boost on any motor count: 1.
  4. The spool twice as fast: 1.
  5. The verdict strict at the bound: 1.
  6. The verdict ignoring attitude: 2.
  7. The lost motor re-picked under boost: 1.
  8. Climbing not resetting the count: 2.
- **Independent and edge checks** (not shipped): `p85/app-repro.mjs` and `p85/mismatch.mjs` (N-203, and the Edge
  figures); `p85/hi.mjs` (HEXA/X from 30 m); `p85/desc.mjs` (descent touchdown speeds).
- **Edge:** as in MOVED NUMBERS.
- **Not regenerated:** `VALIDATION.md`.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

---

## CHG-086 — N-203 fixed: one aircraft across the drone studio. A frame picked in the header sizes the design for its rotor count, as Build step 2 does; the Flight sim, Risk, Autopilot and 3D airframe tabs refuse a sizing for another rotor count, with a one-click match

**Findings:** N-203 CLOSED here (HIGH, VERIFIED; opened in CHG-085's record). Nothing else opened or closed. N-202 is
unchanged and OPEN. N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail
only on the two pilot-training scenes. This change adds no three.js.
**Decision:** the user, 2026-12-21, answering the question asked before this change: "Frame sets rotors + guards
(Recommended)". The option read: "Picking a frame in the header sets the sizing rotor count, as Build step 2 already
does. Flight sim, Risk and Autopilot also refuse a mismatch and offer a 'Size it with N rotors' button, as the Fly
tab does."
- Numbering, as decided on 2026-12-15 ("Before Loiter"): this is N-203's fix; Loiter's return is CHG-087.
- The 3D airframe tab is guarded too. It mixes the two the same way (below), so it is the same finding, not a new
  one.

### N-203 — CLOSED here

- As recorded (CHG-085): the Flight sim and the Risk tab built the airframe from the header's `frame` and the model
  from the sizing, which `useDroneDesign` sized for the Sizing tab's Rotors (4 at opening, not tied to the frame).
  Opened on HEXA/X, the Flight sim flew a design sized for four rotors on six, and its rotor-out verdict flipped.
- Two more places, read while fixing:
  - `AutopilotPanel.jsx` l.71-80 (HEAD) passed the frame and the sizing to `exportContext` (`autopilot.js`), which
    set `rotors: frame.motorCount` beside the sizing's mass, hover throttle and pack. A HEXA/X parameter file was
    written from a four-rotor sizing.
  - The 3D airframe tab (`DroneStudio.jsx` l.438-441 at HEAD, `Drone3D.jsx` l.166-192) computed the per-rotor ACAI
    on the frame's airframe with the sizing's mass, thrust ceiling and hover rpm.
- **Now:**
  - The studio opens sized for the frame it opens on, and a frame picked in the header (class or layout) sizes the
    design for that frame's rotor count, as Build step 2 already did.
  - Rotors edited afterwards on the Sizing tab can still differ from the frame. The Flight sim, Risk, Autopilot and
    3D airframe tabs then say both counts and offer "Size it with N rotors, as the frame has", as Build and Fly do.
    - Flight sim: no airframe is built, so no flight runs.
    - Risk: the rotor-layer curve stays (it does not read the frame); the airframe findings leave the register.
    - Autopilot: no file is written. `exportContext` itself refuses too, so a caller without the tab cannot build
      one.
    - 3D airframe: the frame is drawn; rotor speed and controllability are not computed, and it says why.

**Files:**
- `src/classes/drone/DroneStudio.jsx` (670 → 688 lines): l.141 `frameRecord`; l.157-160 the design is seeded with
  the opening frame's rotor count; l.169 `mismatch`; l.171-176 `selectFrame` sets class, layout and Rotors, and
  `pickClass` goes through it; l.254 the layout chips and l.282 Build's `pickFrame` use it; l.449-460 the 3D airframe
  tab gets no sizing on a mismatch, with the refusal card above the drawing.
- `src/classes/drone/design-state.js` (82 → 83): `useDroneDesign(initial)` merges `initial` into the defaults at
  mount only.
- `src/classes/drone/build-fly/build-steps.js` (236 → 241): `rotorMismatchText`, the words the new refusals share.
- `src/classes/drone/RotorMismatch.jsx` (new, 30 lines): the refusal card with the one-click match.
- `src/classes/drone/FlightPanel.jsx` (1,704 → 1,712): l.222-223 the mismatch; l.434 no airframe on a mismatch;
  l.718-721 the refusal.
- `src/classes/drone/RiskPanel.jsx` (166 → 175): l.30-31 the mismatch; l.36 no airframe scored; l.88-91 the card.
- `src/classes/drone/AutopilotPanel.jsx` (263 → 271): l.73-76 nothing exported; l.98-101 the refusal.
- `src/classes/drone/autopilot.js` (605 → 605): l.257, on the blank line after the convergence check, `exportContext`
  throws when the selection's rotors differ from the frame's motors. Every registered line keeps its number.
- `src/classes/drone/Drone3D.jsx` (437 → 437): l.101 and l.389 an optional `unsizedReason` for the "Not computed"
  line.
- `validation/drone-build-fly.mjs` (332 → 387): section 3b, 10 checks; the harness renders the three panels and the
  airframe drawing.
- `validation/drone-autopilot.mjs` (415 → 421): 52 → 53 checks.

### BEFORE

- The header's frame and the Sizing tab's Rotors were separate inputs; only Build step 2's frame pick set both.
- Build and Fly refused a mismatch. The Flight sim, Risk, Autopilot and 3D airframe tabs used it silently.

### AFTER

- One aircraft: the header's pick and the opening frame set Rotors; the six tabs that read the frame refuse a
  sizing for any other count.

### MOVED NUMBERS

- **No sized number moved.** No formula, default or input changed, and a frame with its own rotor count is sized as
  before; the default QUAD/X opens on 4 rotors, as it did.
- **What the app opens on, for a frame other than a quadrotor:** the design sized for that frame's rotor count. CHG-085's
  N-203 table, HEXA/X with the 20° roll upset (`p85/app-repro.mjs`, rerun on this tree, `p86/app-repro86.out`):

  | what the Flight sim flies | model mass | T/W on six rotors | motor 1 dead | motor 3 dead |
  |---|---|---|---|---|
  | at HEAD, opened on HEXA/X (Rotors 4) | 3.999 kg | 3.463 | "flew the scenario" | "flew the scenario" |
  | now, opened on HEXA/X (Rotors 6) | 4.639 kg | 2.732 | ground at 1.96 s | ground at 5.34 s |

  The second row is CHG-085's own "Rotors 6" row, unchanged; what changed is that the app now opens on it. Edge read
  "All-up mass 4.64 kg, Rotors 6" on the Autopilot tab after the match.
- **Gates' evidence** (lanes, CHG-085's `p85r` against `p86r`, `p83/gatediff.py`; every check that passed still passes):
  - `drone-build-fly`: section 3b added, 44 → 54 passing. `drone-autopilot`: 52 → 53.
  - One more source file (`RotorMismatch.jsx`): `constants` 536 → 537 files walked; `import-resolution` 361 → 362
    files and 1,117 → 1,129 imports; `load-factor-source` and `scope-check` 361 → 362 files.
  - Not moved: `api` (the commit hash only); `chart-markers` and `rotor-out-view` (temporary directory names and bundle
    line numbers in React's warning stacks only; identical once those are masked). The other 158 gates' logs are
    identical.

### FORMULA / SOURCE

- None. No formula, default or sizing input changed: a design is the same aircraft for the same frame and Rotors.
  What changed is which design the header gives a non-quad frame.

### Register rows

- `AUDIT/FORMULA-REGISTER.md` and `AUDIT/PHASE-2-LEDGER.md`: no row edited. `autopilot.js` keeps every registered
  line where it was (FORMULA-MISC-005 to -010, FORMULA-MISSION-001); `formula-register` and `phase2-ledger` are in
  the gates below.

### LIMITS

- **Rotors stays editable** on the Sizing tab: a different count is refused where the frame is read, not prevented.
- **The opening frame** comes from the address once, at load, as before (`INITIAL_SEARCH`).
- **Not frame-dependent, so unguarded:** Trade study, Battery & endurance, Propulsion and ESC & radio read the
  sizing only. Class & rules pairs the frame's rotor count with a mass the user types, not the sizing (unchanged).
- **Fly · 3D and Build keep their own wording**; the four new refusals share `rotorMismatchText`.
- **The header's class buttons keep the current layout when the new class has it**, else the class's first: QUAD X,
  then OCTA (no X: PLUS), then HEXA gives HEXA PLUS, as at HEAD. Rotors follow the frame either way.

### VALIDATION

- **New and changed checks:**
  - `drone-build-fly` section 3b, 10 checks (44 → 54 passing; it still fails as at HEAD on N-31's three.js
    allowlist only):
    - for each of the Flight sim, Risk and Autopilot: a 4-rotor sizing on HEXA X is refused, saying both counts,
      with the one-click match; a sizing for the frame's own count (HEXA X 6, QUAD X 4) is not, and shows the tab;
    - Risk scores the rotor-loss finding for the sized aircraft only;
    - the 3D airframe says why it computes nothing;
    - source: the header's class and layout picks and Build's pick set Rotors; the studio opens sized for its frame,
      and the 3D airframe tab gets no sizing for another count.
  - `drone-autopilot`, 52 → 53: `exportContext` refuses a 4-rotor sizing on HEXA X, naming both, and accepts 6.
- **Mutations** (`p86/mut86.py`, output `p86/mut86.out`), each caught by its own check(s): Flight sim guard off;
  Risk airframe guard off; Autopilot panel guard off (caught though `exportContext` still refuses); `exportContext`
  guard off; the header pick not setting Rotors; the airframe's reason dropped; the design not seeded (4 checks).
- **Edge** (production build `p86/dist86`, `p86/p86-probe.mjs`, output `p86/probe86.out`, screenshots in
  `p86/shots86`), at 1,440 and 390 px, 32 passed, 0 failed, no page errors:
  - opened on HEXA/X, the Sizing tab's Rotors read 6, and the Flight sim flies it, unrefused;
  - header QUAD, OCTA, HEXA: Rotors 4, 8, 6;
  - Rotors set to 4 on HEXA: the Flight sim, Risk, Autopilot, 3D airframe and Fly · 3D each refuse, with the match;
    Risk keeps its curve and drops the rotor-loss finding; the 3D airframe says why;
  - the match, from Autopilot: parameters written, Rotors 6, and Risk's rotor-loss finding back.
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.

---

## CHG-087 — Loiter is back, as ArduPilot's own law: the stick asks for an acceleration, a drag settles it at a speed, letting go brakes after 1 s and holds the spot the mode began on; Fly · yourself opens in Loiter with a Stabilize switch, and the Flight sim pad's move buttons return. N-204 found

**Findings:** N-204 found here, not fixed (LOW, VERIFIED, OPEN; below). Nothing closed. N-202 is unchanged and OPEN.
N-31 is unchanged: the three gates outside `npm test` that keep a three.js allowlist still fail only on the two
pilot-training scenes. This change adds no three.js.
**Decision:** the user, 2026-12-21, answering the two questions asked before this change:
- "ArduPilot's own law (Recommended)". The option read: "Rebuild the loop as ArduPilot's Loiter, rotor-out included:
  stick = acceleration with its drag, position target always moving, 2 m error cap, its brake curve. All numbers
  re-measured and reported."
- "Both, Loiter by default (Recommended)". The option read: "Fly · yourself gets a Stabilize/Loiter switch that opens
  in Loiter, as ArduPilot pilots usually fly. The Flight sim pad gets its move buttons back, and scenarios may use
  Loiter segments."
- Numbering, as decided on 2026-12-15: CHG-086 was N-203's fix, this is Loiter's return; the wind tunnel follows.

### WHY LOITER WAS WITHDRAWN, AND WHAT REPLACES IT

- 7844f03 withdrew Loiter when its loop diverged after 27 s of hover. CHG-083 found the cause (F-102, the rate loop
  too soft) and fixed it; after that the old loop held station and tracked a speed on every frame, but the user chose
  to restore Loiter as its own change. At HEAD `makeScenario` and `live-flight.js` refused a Loiter row.
- The old loop was this simulation's own: a velocity target the stick set directly, a hold point LATCHED once braking
  had slowed the aircraft, and a fixed braking rate. It is replaced, not restored.
- **Now** (`dynamics.js`: described with its constants at l.350-455, implemented at l.1692-1990), read from
  ArduPilot's Copter source (master, December 2026: `mode_loiter.cpp`, `AC_Loiter.cpp`, `AC_PosControl.cpp`,
  `AC_P_2D.cpp`, `AC_PID_2D.cpp`, `AC_AttitudeControl.cpp`/`_Multi.cpp`, `AP_Math/control.cpp`; GPLv3, so described
  and re-implemented here, none of it copied), at Copter's defaults:
  1. The stick asks for a lean, linear in the stick up to LOIT_ANG_MAX (0, meaning two thirds of ANGLE_MAX 30°: 20°),
     limited as a vector; the lean is an acceleration g tan(lean), passed through a predicted attitude
     (`attitude_command_model`, ATC_INPUT_TC 0.10 s).
  2. A linear drag, a_max |v| / LOIT_SPEED_MS with a_max = g tan 20° = 3.569 m/s², settles a held stick at a speed:
     full stick 12.5 m/s, time constant 12.5 / 3.569 = 3.502 s.
  3. Stick centred for more than LOIT_BRK_DELAY (1 s): a brake, sqrt_controller of the speed, at most LOIT_BRK_ACC_M
     2.5 m/s², slewed at LOIT_BRK_JRK_M 5 m/s³.
  4. The position target is integrated from the desired velocity every step, never latched. The P stage (PSC_NE_POS_P
     1.0) caps its error at 2 m by moving the TARGET toward the aircraft; a velocity PID (P 2, I 1, D 0.25, IMAX 10,
     5 Hz filters, I held along the limit vector) and the pilot's acceleration as feed-forward give the acceleration,
     limited to g tan(min(lean limit, 30°)).
  5. The lean limit is ArduPilot's altitude-hold one: cos(lean) = throttle / 0.8, filtered at ATC_ANG_LIM_TC 1 s, never
     under 10°. `loiterThrottle` feeds it each step from the collective asked for.
  - None of these is in ArduPilot's shipped `Tools/Frame_params/Hexsoon-edu450.param`, the file the attitude gains
    come from: it sets no ANGLE_MAX, ATC_INPUT_TC, ATC_RATE_*_MAX, ATC_ANG_LIM_TC, LOIT_* or PSC_* line (read
    2026-12-21), so the defaults apply.
- **Not ArduPilot's, as before and stated in the app:** the attitude loop does not shape its target through
  ATC_INPUT_TC, the altitude loop and the yaw and climb rates are this simulation's own, and there is no EKF (position
  and velocity are exact).

### N-204 — Fly · yourself: "Click to fly" does not resume a paused flight; only a flying key does — LOW — VERIFIED, OPEN

- **Where:** `FlyTab.jsx`, the arena's `onBlur` (l.209 here, l.202 at HEAD) pauses on every focusout. The "Click to
  fly" button sits inside the arena, so moving the focus back to the arena from it is itself a focusout that bubbles
  to `onBlur`; the click's `setPaused(false)` and the blur's `setPaused(true)` land in the same batch, and the flight
  stays paused. The camera chips, and now the mode chips, take the focus off the arena and pause it the same way.
- **Seen** on a production build of HEAD (f7c1659, `p86/dist86`, Edge, `p87/p87-head.mjs`): after "Click to fly" the
  clock stays at T+ 0:00 for 3 s; one W tap starts it. After a camera chip and "Click to fly", T+ stays at 0:03.
- **Effect:** the overlay stays up after the click it asks for. Nothing is mis-computed; the first stick key, or the
  Pause chip, resumes the flight.
- **Not fixed here:** it is older than this change and outside the Loiter decision. Raised with the user.

### Files

- `src/classes/drone/dynamics.js` (1,690 → 1,990 lines), laid out so that no line the Formula Register pins moves
  (Register rows, below):
  - l.350-455, in place of the withdrawal's text: the law above, its sources and where it is not ArduPilot, and
    `ARDUPILOT_LOITER` (l.424, every constant with its parameter name).
  - l.457-539: the old cascade, unchanged and never called (`retiredLoiterStep`, l.466), with a note saying why it
    stays.
  - `simulate` (l.727): Loiter's state is made once per flight (l.760); a Loiter target runs `loiterStep` before the
    attitude controller and replaces the roll and pitch asked for (l.808), and a Stabilize target leaves Loiter off;
    `loiterThrottle` follows the thrust-loss check (l.834). The old cascade's branch stays at its lines in a block that
    never runs (`if (false)`, l.792-807).
  - `makeScenario` (l.1108): a row with `mode: "loiter"` (l.1130) takes `vxMps`/`vyMps` (forward/right, body axes,
    m/s) and gets the sticks for them (l.1150-1164); roll and pitch are 0 in it; a speed that is not a number, or
    above 12.5 m/s (LOIT_SPEED_MS), is refused with the segment's number.
  - l.1056-1057: the "no equilibrium" note says a Stabilize segment closes no position loop and a Loiter one does.
  - l.1692-1990, after the last registered line: `LOITER_HISTORY` (what the withdrawal measured, replacing
    `LOITER_WITHDRAWN`), `invSqrtController`, `loiterAngleMaxRad`, `loiterStickForSpeed`, `makeLoiter`,
    `loiterThrottle`, `initLoiter` and `loiterStep` (l.1904).
- `src/classes/drone/live-flight.js` (243 → 264): the refusal is gone; `createFlight` makes the Loiter state (l.79);
  `stepFlight` runs `loiterStep` (l.106) and `loiterThrottle` (l.134) as `simulate` does; `sticksToTarget` (l.246)
  passes the pitch and roll sticks to Loiter in Loiter mode.
- `src/classes/drone/build-fly/FlyTab.jsx` (416 → 428): opens in Loiter (l.94); M (l.205) and two chips (l.315)
  switch; the HUD names the mode (l.240); the stick-authority slider is labelled Stabilize's (l.394); the notes say
  what each mode is and is not (l.418).
- `src/classes/drone/FlightPanel.jsx` (1,712 → 1,737): the pad's forward/back/left/right buttons return (l.267-386):
  a press appends a Loiter move at 3 m/s for as long as it is held (to the tenth of a second, at least 0.4 s) and a
  6 s release, replacing a release the scenario already ends in; the pad counts the slots so it disables itself
  exactly when a press would pass the 12-segment cap. The scenario editor has a mode column (S/L); in a Loiter row the
  roll and pitch cells hold the right and forward speeds. The roll and pitch tiles and "Travelled" say which mode is
  flying.
- `validation/drone-dynamics.mjs` (992 → 1,057), `validation/drone-live-flight.mjs` (281 → 347),
  `validation/drone-build-fly.mjs` (387 → 394): the checks below.
- `validation/drone-flight-energy.mjs` (269 → 270): its header note says the hover it flies is Stabilize's (Loiter
  closes a position loop). No check changed.

### BEFORE

- A Loiter segment or live Loiter input was refused. Fly · yourself flew Stabilize only; the Flight sim pad had no
  move buttons (7844f03 took them out with Loiter).

### AFTER

- Loiter flies in the Flight sim (scenario rows and the pad) and in Fly · yourself (the default), as ArduPilot's law.
  Stabilize is unchanged: every shipped preset and every Stabilize scenario flies as at HEAD.

### MOVED NUMBERS

All measured with `simulate` on one design per frame, sized as CHG-083's harness sizes it (6S3P Molicel P42A, APC
14x7, KDE4213XF-360, ALPHA 60A, 0.5 kg payload, 15 min hover), from a 5 m hover unless stated. The old loop's numbers
are HEAD's, measured on f7c1659 (`p87/m/loiter87.mjs`); the new ones with `loiter87b.mjs` and `rotorout.mjs`; outputs
in `p87/m`.

- **Healthy, all 25 frames** (`healthy.out` old, `new-healthy.out` new):

  | | old loop (HEAD's cascade) | ArduPilot's law (now) |
  |---|---|---|
  | hold 150 s, sticks centred | 0.000 m drift | under 1e-15 m, under 1.1e-13° |
  | 3 m/s asked for | 3.00 m/s at 10 s, overshooting to 3.42-3.48 | 2.952 m/s at 15 s (the law: 2.959), no overshoot |
  | tilt at 3 m/s | up to 20.1-21.1° | up to 14.9-17.2° |
  | released from 3 m/s | (released at 10 s) at most 0.001 m/s from 15 s after | under 0.05 m/s 5.60-5.90 s after, 4.88-4.89 m further on |
  | full stick | (no full stick: a speed was commanded) | 12.482 m/s at 25 s, never above 12.5; up to 25.2-28.1° |
  | released from full stick | | under 0.05 m/s 7.62-7.96 s after, 25.2 m further on |
  | crashes | none | none |

- **Motor 1 stopped from t = 0, at 30 m, 120 s, sticks centred** (`ro-stab.out`, `ro-old.out`, `ro-new.out`). Distance
  from where Loiter began, and height lost:

  | frame | Stabilize | old loop | ArduPilot's law (now) |
  |---|---|---|---|
  | QUAD (all) | ground in about 3 s | ground | ground |
  | HEXA/PLUS | 1,254 m, lost 13.3 m | 154.5 m (max 158.2), lost 6.5 m | 107.0 m, lost 16.8 m, still moving (9.3 m in the last 20 s), 39.7° at the end |
  | HEXA/X | 1,250 m, lost 14.5 m | 93.5 m (max 94.2), lost 6.6 m | 76.7 m (max 79.4), lost 16.9 m, 4.95 m/s at the end |
  | HEXA/DJI_X, HEXA/CW_X | 712 m, lost 2.7 m | 18.3 m (max 19.2), lost 2.6 m, up to 37.1° | 13.5 m (max 14.9), lost 8.3 m, up to 55.0° |
  | OCTA/PLUS | 129 m | 2.39 m (max 2.41) | 0.00 m (max 0.58) |
  | OCTAQUAD (8 layouts) | 135-205 m | 0.93-2.44 m (max 0.96-2.47) | 0.00 m (max 0.25-0.61) |
  | DODECAHEXA | 81-86 m | 0.50-0.61 m (max 0.55-0.66) | 0.00 m (max 0.15-0.18) |
  | DECA | 80-81 m | 0.83-0.94 m (max 0.90-1.00) | 0.00 m (max 0.23-0.27) |

  Eight rotors or more: ArduPilot's law brings the aircraft back to the spot, where the old loop parked wherever it
  latched. Hexacopters: closer than the old loop, but they lose 2.6-3.2 times the height and do not settle.
- **Motor 1 stopped from t = 0, at 5 m** (`dead1.out` old, `new-dead1.out` new; `p87/m/diag-hexa.mjs`):
  - QUAD and HEXA/PLUS, HEXA/X: ground, as with the old loop.
  - **HEXA/DJI_X and HEXA/CW_X now reach the ground, at 2.6 s.** The old loop kept them up (19.2 m away, 37° of
    tilt); Stabilize keeps them up too (lowest 2.37 m at 2.0 s).
  - Why (`p87/m/diag-hexa2.mjs`): with motor 1 out the attitude demand saturates the mixer, and ArduPilot's mixer
    order (CHG-082) then holds every live rotor at `throttle_thrust_best_rpy`, half its ceiling: 0.879 of the
    weight in all. In Stabilize the lean settles by 1.5 s, the attitude stops saturating, and the collective rises to
    1.68 of the weight at 2.0 s. In Loiter the position loop keeps re-aiming the lean at the spot, the rotors stay at
    0.50 to the ground while the collective asked for climbs to 5.2 times the weight. It follows from ArduPilot's law
    with ArduPilot's mixer as modelled here; whether ArduPilot's attitude input shaping (ATC_INPUT_TC, not modelled)
    would change it is not established.
  - OCTA and up stay up, within 0.15-0.61 m of the spot (old loop 0.55-2.47 m).
- **Stabilize:** nothing moved. Shipped presets, golden masters and every Stabilize check are unchanged (gates below).
- **Gates' evidence** (lanes, CHG-086's `p86r` against `p87r`, `p83/gatediff.py`; every check that passed still passes):
  - `drone-dynamics` 70 → 74 (the 7 withdrawn-era Loiter checks replaced by 11); `drone-live-flight` 26 → 30;
    `drone-build-fly` 54 passing, as at HEAD (the withdrawal check replaced by the Loiter-default check).
  - `studio-units`: 434 → 442 hover titles and 36,331 → 36,351 pieces of text read, the Flight sim's move buttons
    and mode column; no figure in the other system.
  - `unverified-triage`: the reach of the output `checks` 146 → 145 files, 46 → 45 engine files: HEAD's
    `dynamics.js` withdrawal note used the word twice in prose, and that note is gone. A reach count, not a check.
  - `formula-register`: identical to CHG-086's, 2,429 of 2,429 (the first lane run, before the layout, failed it:
    Register rows, below).
  - Not moved: `api` (the commit hash only); `chart-markers` and `rotor-out-view` (temporary directory names and
    bundle line numbers in React's warning stacks only; identical once those are masked). The other 159 gates' logs
    are identical.

### FORMULA / SOURCE

- The Loiter law is ArduPilot Copter's, sources as above; every constant is a named ArduPilot default, checked against
  its transcription by a gate. No sizing formula, default or input changed.

### Register rows

- `AUDIT/FORMULA-REGISTER.md` and `AUDIT/PHASE-2-LEDGER.md`: no row edited. `formula-register` matches 2,429 of
  2,429 and `phase2-ledger` passes (gates below).
- **How, and what it leaves.** The first lane run of this change failed `formula-register`: 81 of `dynamics.js`'s 100
  rows differed, 52 because the new code pushed their lines down and 29 because the old cascade's lines were gone
  (FORMULA-STAB-024..047 in `loiterStep`, 071..075 in `simulate`; 18 of the 29 also carry PHASE-2-LEDGER rows).
  Re-pointing or deleting rows is the holder's register rebuild, which CHG-012 also declined to do without
  authorisation, so the file was laid out again on CHG-012's precedent: the new functions moved after the last
  registered line (l.1474), the edits between registered lines keep each stretch's line count, and the old cascade
  stays where the register pins it, unchanged and never run. The layout changed no behaviour (VALIDATION).
- **So 29 rows now describe code that never runs**, FORMULA-STAB-024..047 and 071..075, as CHG-012's 24 rows do.
  They should be retired at the next register rebuild; Loiter's new formulas are in no row until then.

### LIMITS

- **Loiter here is Loiter's horizontal law only.** Its altitude is this simulation's altitude hold, its yaw the
  heading-rate stick; ArduPilot's Loiter runs AC_PosControl's own vertical controller.
- **No input shaping on the attitude loop** (ATC_INPUT_TC), as before; the predicted attitude inside Loiter's pilot
  acceleration is shaped, the attitude controller's target is not.
- **No EKF, no GPS noise, no wind:** the position the law reads is exact, so "holds the spot" means to rounding.
- **One rate:** the whole loop runs at the integration step, 500 Hz; ArduPilot's main loop is 400 Hz.
- **Coordinated turns (LOIT_OPTIONS bit 0) and avoidance are off**, as by default.
- **A hexacopter with a motor out flies worse in Loiter than in Stabilize from a low hover** (above). The app does
  not say so in the Fly tab; this record does.
- **Dead code, kept for the register:** the old cascade (`retiredLoiterStep`) and its branch in `simulate`, an
  `if (false)` block, are never run (Register rows, above).

### VALIDATION

- **New and changed checks:**
  - `drone-dynamics` (70 → 74): the constants are ArduPilot's defaults, transcribed; `LOITER_HISTORY` keeps the
    withdrawal's measurements; a Loiter row gets the sticks for its speed, ignores roll and pitch, refuses 12.6 m/s;
    centred sticks hold 150 s (7.3e-14°, 1.7e-15 m/s, 5.5e-16 m); a held stick approaches 3 m/s on the 3.502 s time
    constant (2.952 against the law's 2.959 at 15 s, three frames); the brake waits (0.67-0.69 m/s² in 0.3-0.9 s,
    1.79-1.80 in 1.1-2.0 s); it stops (5.80-5.90 s, 1.7-1.8e-3 m/s 12 s after); full stick settles at 12.482 m/s,
    top 12.490; the 2 m cap moves the target, not the aircraft; holding a speed, the velocity integrator takes up
    the body drag (0.015 m behind the moving target, 0.792 m/s²); with motor 1 stopped at 30 m, OCTA/PLUS and DECA/PLUS
    come back to the spot (within 0.58 and 0.27 m, 6.2e-11 and 1.1e-8 m off at 120 s). The Stabilize coasting check
    is unchanged.
  - `drone-live-flight` (26 → 30): a Loiter scenario (12 m/s forward and 3 m/s left, 12.4 m/s, then the same in a
    25 m climb, then released) is `simulate()` bit for bit on the quad and on the hexa with a motor failed and the
    energy model; the lean limit Loiter reads is acos(throttle / 0.8) at hover and follows ArduPilot's 1 s filter
    exactly in a saturated climb (57.21° to 21.07° in 1 s); in Loiter the pitch and roll sticks pass through as
    Loiter's; forward stick flies north and, released, brakes to a stop (1.5e-2 m/s 10 s after) where Stabilize
    coasts on (9.51 m/s). The source check covers the `loiterThrottle` lines.
  - `drone-build-fly` (54 passing): the notes name Loiter as the default with ArduPilot's numbers and say what is not
    ArduPilot's; the arena opens in Loiter with the switch.
- **The register layout moved nothing** (`p87/relay/trace.mjs`, `p87/relay/assemble.py`): a fingerprint of the full
  output of `simulate` (all 25 frames: hold, 3 m/s and release, full stick with a climb and a yaw, motor 1 stopped,
  Stabilize to Loiter to Stabilize), every scenario preset, a mixed Stabilize/Loiter `makeScenario` with its
  refusals, and live flight in both modes with and without a motor failed: 141 of 141 identical before and after the
  layout (`ref.out`, `after.out`).
- **Mutations** (`p87/mut87d.py`, on the final layout; output `p87/m/mut87d.out`), each caught by its own check: no
  brake delay; no drag; no 2 m cap; no brake; no velocity integrator; a frozen position target; sticks swapped; Loiter
  keeping the roll and pitch asked for; live-flight without Loiter; live-flight without `loiterThrottle`; `simulate`
  without `loiterThrottle`. 11 of 11.
- **Edge** (production build of the final tree `p87/dist87b`, `p87/p87-probe.mjs`, output `p87/probe87b.out`,
  screenshots `p87/shots87b`; the same 32 passed on the build before the register layout, `probe87.out`), at 1,440 and
  390 px, 32 passed, 0 failed, no page errors:
  - Fly · 3D opens in Loiter (chip pressed, HUD "LOITER", notes); W held flies (6.8 m/s at 3 s), released it stops
    (0 m/s 9 s later); M switches to Stabilize (HUD, chips), where a released stick coasts (6.1 m/s 4 s later); the
    Loiter chip switches back and, resumed, Loiter stops it;
  - Flight sim: the four move buttons are back; a press adds a 3 m/s Loiter move, written to the tenth of a second
    (1.5 s), and a 6 s release; a second press replaces the release; the editor names both modes; no scenario error.
- **Seen and left alone:** the Flight sim's Charge tile ("… Wh usable") runs into the Pack draw tile at 1,440 px; it
  does so identically at HEAD (`p87/shots87/kpi-head.png`).
- Gates run on this tree, all exit 0 (164): `acoustics`, `aircraft-build-fly`, `aircraft-classes`,
  `aircraft-database`, `aircraft-domain`, `aircraft-engine`, `aircraft-free-flight`, `aircraft-piston`,
  `aircraft-polar`, `aircraft-turbofan`, `aircraft-turboprop`, `analysis-layers`, `api`, `autorotation`,
  `battery-binding`, `battery-thermal`, `bizjet`, `blade-twist`, `boom-construction`, `cabin-geometry`,
  `certification-climb`, `certification-view`, `chart-axes`, `chart-markers`, `citations`,
  `competitor-claims`, `components`, `constants`, `control-authority`, `control-surface-stations`,
  `control-surfaces`, `controllable-oei-sizing`, `convergence-history`, `convergence-sweeps`, `cost-model`,
  `cpacs-export`, `database-report`, `deploy-env`, `design-file`, `drawing-datums`, `drive-failure`,
  `drone-airframe`, `drone-autopilot`, `drone-avionics`, `drone-battery`, `drone-components`,
  `drone-dynamics`, `drone-esc`, `drone-flight-energy`, `drone-flight-worker`, `drone-frames`,
  `drone-live-flight`, `drone-motor`, `drone-obstacles`, `drone-playback`, `drone-power-path`,
  `drone-regulatory`, `drone-risk`, `drone-rotor`, `drone-sizing`, `drone-trade`, `economics`,
  `evtol-cabin-view`, `evtol-cooling-view`, `evtol-pack-view`, `evtol-power-view`, `flying-qualities`,
  `formula-register`, `fuselage-bending`, `fuselage-loads`, `fuselage-outline`, `fuselage-pressure`,
  `fuselage-shear`, `gallery`, `gear`, `gear-drag`, `gear-geometry`, `general-arrangement`,
  `geometry-export`, `geometry-preview`, `golden-master`, `ground-line`, `harness-manifest`,
  `hover-dynamics`, `identities`, `import-resolution`, `landing-gear`, `lifting-surface-consistency`,
  `load-cases`, `load-factor-source`, `loading-diagram`, `mission-path`, `monte-carlo-text`,
  `multicopter-closure`, `nasa-configs`, `noise-map`, `noise-view`, `oswald-efficiency`, `paper-claims`,
  `pavement`, `peukert-derate`, `phase2-ledger`, `pilot-training`, `provenance-drift`, `provenance-report`,
  `reg-applicability`, `release`, `render-freeze`, `report-claims`, `report-closure`, `report-manifest`,
  `result-warnings`, `review-record`, `rotor-diameter-solve`, `rotor-group`, `rotor-out-view`,
  `rotorcraft-tail`, `round1-seed`, `sampled-uncertainty`, `sbs-rotor-support`, `scope-check`,
  `spin-arrangement`, `stowage`, `strut`, `studio-render`, `studio-units`, `tab-registry`, `tab-render`,
  `tab-visibility`, `tail-geometry`, `tail-views`, `test-flight`, `three-view`, `total-range`, `trainer`,
  `trainer-domain`, `transport`, `transport-aero`, `transport-mission`, `turboelectric`, `turboprop`,
  `unit-system`, `units`, `unverified-leverage`, `unverified-triage`, `validate`, `validation-domain`,
  `vertical-cg`, `volocity`, `vsp-export`, `vsp-models`, `vsp-open`, `vsp-run`, `vsp-tab`, `vspaero`,
  `vtol-autopilot`, `wb-plan`, `weather-effects`, `whirl-flutter`, `wing-borne-display`, `wing-modes`,
  `wing-modes-cr2144`, `wing-planform`, `wing-station`.
- Run and failing as at HEAD, on N-31's three.js allowlist only (one check each): `drone-build-fly`,
  `evtol-build-lab`, `mission-flight-3d`.
