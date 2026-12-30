import { aiFetch, aiConfigured } from "./lib/ai-client.js";
import { useState, useRef } from "react";

import { GROQ_MODEL_LARGE, describeModelError } from "./lib/ai-model.js";
import { staticMarginCriterion } from "./engine/cg.js";
import { OCCUPANT_MASS_KG } from "./engine/cabin.js";
import { aircraftGeometry } from "./engine/geometry.js";
import { bodySectionAt } from "./panels/geometry-preview.js";
/* ═══════════════════════════════════════════════════════════════════════
   VERIFIED COMPONENT DATABASE — specs from official datasheets
   Sources: EMRAX datasheets (2024), H3X Technologies (Oct 2024),
   Pipistrel/Textron, Molicel datasheet INR21700P45B-01,
   Samsung SDI, LG Energy Solution, CATL, Amprius, QuantumScape,
   Cascadia Motion, Unitek, Parker Hannifin
   Joby publishes no datasheet: its card carries Joby's figures as the trade
   press reported them, and applies nothing (N-146, CHG-053).
   ═══════════════════════════════════════════════════════════════════════ */
const DB = {
  motors: [
    {
      id:"emrax-188", name:"EMRAX 188", mfr:"EMRAX", badge:"Certified-class",
      type:"Axial Flux PMSM", peakKW:60, contKW:36, massKg:8.7,
      spKWkg:6.9, effPct:96, maxRPM:6500, voltage:"50–710 V",
      cooling:"Air / Liquid", year:2024,
      notes:"Compact 188 mm axial flux. Lightest in EMRAX range. Common on smaller eVTOL and UAVs. Stacking option for higher power.",
      url:"https://emrax.com/e-motors/emrax-188/",
      apply:{ etaSys:0.92, label:"EMRAX 188 — η_sys=0.92" }
    },
    {
      id:"emrax-228", name:"EMRAX 228", mfr:"EMRAX", badge:"Most Used",
      type:"Axial Flux PMSM", peakKW:124, contKW:75, massKg:13.2,
      spKWkg:9.4, effPct:96, maxRPM:6500, voltage:"50–710 V",
      cooling:"Air / Liquid / Combined", year:2024,
      notes:"Industry workhorse for 4–6-seat eVTOL. 228 mm diameter, 86 mm axial length. Stackable. 96% peak efficiency. Used in dozens of demonstrators.",
      url:"https://emrax.com/e-motors/emrax-228/",
      apply:{ etaSys:0.93, label:"EMRAX 228 — η_sys=0.93" }
    },
    {
      id:"emrax-268", name:"EMRAX 268", mfr:"EMRAX", badge:"High Efficiency",
      type:"Axial Flux PMSM", peakKW:210, contKW:120, massKg:20.5,
      spKWkg:10.2, effPct:98, maxRPM:4500, voltage:"50–710 V",
      cooling:"Air / Liquid / Combined", year:2024,
      notes:"Best-in-range efficiency at 98%. 268 mm diameter. Preferred for high-power hover rotors where thermal margin matters.",
      url:"https://emrax.com/e-motors/emrax-268/",
      apply:{ etaSys:0.94, label:"EMRAX 268 — η_sys=0.94" }
    },
    {
      id:"emrax-348", name:"EMRAX 348", mfr:"EMRAX", badge:"Max Power",
      type:"Axial Flux PMSM", peakKW:340, contKW:200, massKg:29.0,
      spKWkg:11.7, effPct:98, maxRPM:3500, voltage:"50–710 V",
      cooling:"Air / Liquid / Combined", year:2024,
      notes:"Largest EMRAX production motor. 340 kW peak, suitable for tilt-rotor class eVTOL. Stacking option to 680 kW.",
      url:"https://emrax.com/e-motors/emrax-348/",
      apply:{ etaSys:0.94, label:"EMRAX 348 — η_sys=0.94" }
    },
    {
      id:"h3x-hpdm-250", name:"H3X HPDM-250", mfr:"H3X Technologies", badge:"Highest Density",
      type:"Integrated Motor Drive", peakKW:250, contKW:200, massKg:15.0,
      spKWkg:13.3, effPct:92.9, maxRPM:20000, voltage:"400–800 V",
      cooling:"Liquid", year:2024,
      notes:"Integrated motor + inverter + optional 4:1 gearbox (+3 kg). 13.3 kW/kg continuous — 3× state-of-art. AM copper stator coils. Tested 180 kW Oct 2024. Lockheed Martin backed.",
      url:"https://www.h3x.tech",
      apply:{ etaSys:0.93, label:"H3X HPDM-250 — η_sys=0.93" }
    },
    {
      id:"pipistrel-e811", name:"E-811", mfr:"Pipistrel (Textron)", badge:"EASA Certified",
      type:"Radial Flux PMSM", peakKW:95, contKW:57.6, massKg:22.7,
      spKWkg:2.5, effPct:95.8, maxRPM:2400, voltage:"400 V DC",
      cooling:"Air", year:2021,
      notes:"First EASA-certified electric aircraft motor. Direct-drive propeller. Lower power density than axial-flux but airworthy certification removes regulatory risk.",
      url:"https://www.pipistrel-aircraft.com",
      apply:{ etaSys:0.91, label:"Pipistrel E-811 — η_sys=0.91" }
    },
    {
      id:"magnix-magni500", name:"Magni500", mfr:"Magnix", badge:"Proven Flight",
      type:"Radial Flux PMSM", peakKW:560, contKW:375, massKg:130,
      spKWkg:2.9, effPct:93, maxRPM:1900, voltage:"540 V",
      cooling:"Liquid", year:2023,
      notes:"Flew world's first commercial electric aircraft (Harbour Air, 2019). Heavy for eVTOL hover — better for regional fixed-wing conversion. Benchmark reference.",
      url:"https://magnix.aero",
      apply:{ etaSys:0.90, label:"Magnix Magni500 — η_sys=0.90" }
    },
    {
      /* N-146 (CHG-053). This card said "Estimated from S-1 SEC filing": 235 kW peak, 100 kW continuous, 7.5 kg, 96 %,
         8,000 rpm, six motors three forward and three aft, and its button set η_sys to 0.94. None of those motor figures
         was found in Joby's filings. It now carries Joby's own figures as Flying reported them, shows the ones Joby has
         not published as a dash, and applies nothing: with no published efficiency there is no η_sys to set. */
      id:"joby-s4", name:"Joby S4 propeller motor", mfr:"Joby Aviation", badge:"Not for sale",
      type:"Dual-wound electric motor", peakKW:236, contKW:null, massKg:28, massWithInverter:true,
      spKWkg:8.4, effPct:null, maxRPM:null, voltage:"Not published",
      cooling:"Not published", year:2023,
      notes:"Joby's figures as Flying reported them at the production-line roll-out (J. Boatman, 28 June 2023; republished by CalChamber, 11 Aug 2023): peak power 236 kW; 28 kg for the dual-wound motor plus its inverter, so the 8.4 kW/kg here counts the inverter, which the other motors' masses do not; peak torque 1,800 N·m, continuous 1,380 N·m. Continuous power, efficiency and speed are not published. Six propellers; Joby's Form 10-K for 2025: each is powered by two independent electric motors. Not sold: a benchmark, with nothing to apply to a design.",
      url:"https://advocacy.calchamber.com/alert/2023/08/joby-rolls-out-first-aircraft-from-production-line",
      noApply:"No published efficiency to apply",
    },
  ],

  /* SELECTING A CELL NO LONGER SETS A C-RATE DERATE, and that is a fix rather
     than an omission. Each entry used to carry its own hardcoded derate, and a
     third rule (a ladder on maxCRate) was applied to AI-suggested cells - three
     mutually inconsistent unsourced rules for one quantity, disagreeing for
     five of the eight cells here. All three keyed on the cell's RATED MAXIMUM
     C-rate, a capability, never on the rate the MISSION demands. The derate is
     now computed from demand by Peukert [SRC] NDARC ch.26, so a per-cell value
     would OVERRIDE the sourced model every time someone picked a battery.
     `maxCRate` below still matters: it is a delivery limit, and it caps the
     rate the derate is evaluated at through the power-sized branch. */
  batteries: [
    {
      id:"molicel-p45b", name:"INR21700-P45B", mfr:"Molicel", badge:"Best eVTOL Cell",
      type:"NMC 21700", sedCellWhkg:242, sedPackWhkg:194,
      capAh:4.5, voltV:3.6, maxCRate:10, cycleLife:800, massG:70, year:2024,
      notes:"Ranked #1 for eVTOL by 2025 MDPI feasibility study (300 cells compared). 242 Wh/kg cell / 10C max discharge. Ideal balance of power and energy. Production cell — available now.",
      url:"https://www.molicel.com/inr-21700-p45b/",
      apply:{ sedCell:242, label:"Molicel P45B — 242 Wh/kg, 10C" }
    },
    {
      id:"samsung-50e", name:"INR21700-50E", mfr:"Samsung SDI", badge:"High Energy",
      type:"NMC 21700", sedCellWhkg:265, sedPackWhkg:212,
      capAh:5.0, voltV:3.6, maxCRate:2, cycleLife:500, massG:68, year:2023,
      notes:"Highest energy density production 21700 cell. 265 Wh/kg but only 2C max — limits hover power. Best for range-optimised cruise-dominant designs.",
      url:"https://www.samsungsdi.com",
      apply:{ sedCell:265, label:"Samsung 50E — 265 Wh/kg, 2C" }
    },
    {
      id:"lg-m50lt", name:"INR21700-M50LT", mfr:"LG Energy Solution", badge:"Cold Ops",
      type:"NMC 21700", sedCellWhkg:263, sedPackWhkg:210,
      capAh:5.0, voltV:3.6, maxCRate:3.5, cycleLife:600, massG:68, year:2023,
      notes:"Low-temperature variant: rated to −30°C. 263 Wh/kg at 3.5C. Best for cold-climate operations (mountain airports, Nordic routes).",
      url:"https://www.lgensol.com",
      apply:{ sedCell:263, label:"LG M50LT — 263 Wh/kg, 3.5C" }
    },
    {
      id:"panasonic-21700t", name:"NCR21700T", mfr:"Panasonic / Tesla", badge:"Long Life",
      type:"NCA 21700", sedCellWhkg:260, sedPackWhkg:208,
      capAh:4.8, voltV:3.6, maxCRate:4, cycleLife:1000, massG:68, year:2023,
      notes:"NCA chemistry gives best calendar aging (~5%/yr). 260 Wh/kg at 4C. Proven in Tesla Model 3/Y production — excellent supply chain.",
      url:"https://www.panasonic.com",
      apply:{ sedCell:260, label:"Panasonic NCR21700T — 260 Wh/kg" }
    },
    {
      id:"catl-qilin", name:"Qilin CTP 3.0", mfr:"CATL", badge:"Best Pack Density",
      type:"NMC Pack-level", sedCellWhkg:315, sedPackWhkg:255,
      capAh:null, voltV:3.7, maxCRate:6, cycleLife:1000, massG:null, year:2024,
      notes:"CATL's 3rd-gen cell-to-pack. 255 Wh/kg at pack level — highest production pack density (2024). 6C ultra-fast charge. 72% volume utilisation. Li Auto Mega EV uses this.",
      url:"https://www.catl.com",
      apply:{ sedCell:315, label:"CATL Qilin — 315 Wh/kg cell, 255 pack" }
    },
    {
      id:"amprius-simax", name:"SiMaxx™ Ultra", mfr:"Amprius Technologies", badge:"Silicon Anode",
      type:"Si-Anode NMC", sedCellWhkg:450, sedPackWhkg:360,
      capAh:null, voltV:3.8, maxCRate:5, cycleLife:400, massG:null, year:2024,
      notes:"Silicon anode cells at 450 Wh/kg cell. In production for Airbus Zephyr HAPS / stratospheric UAV. Limited cycle life (400 cycles to 80%). Game-changer for range but expensive.",
      url:"https://amprius.com",
      apply:{ sedCell:450, label:"Amprius SiMaxx — 450 Wh/kg" }
    },
    {
      id:"quantumscape-qse5", name:"QSE-5 Solid State", mfr:"QuantumScape", badge:"Near-Future",
      type:"Solid-State Li-Metal", sedCellWhkg:400, sedPackWhkg:320,
      capAh:null, voltV:4.0, maxCRate:4, cycleLife:1000, massG:null, year:2025,
      notes:"Solid ceramic separator, no flammable electrolyte. 15-min 0→80% charge. VW pilot sampling 2025. Aviation variant in development. No liquid — aviation safety advantage.",
      url:"https://www.quantumscape.com",
      apply:{ sedCell:400, label:"QuantumScape QSE-5 — 400 Wh/kg" }
    },
    {
      id:"solid-power-assb", name:"All-Solid-State EV", mfr:"Solid Power (BMW/Ford)", badge:"Near-Future",
      type:"All-Solid-State", sedCellWhkg:380, sedPackWhkg:304,
      capAh:null, voltV:3.9, maxCRate:3, cycleLife:800, massG:null, year:2025,
      notes:"BMW i7 pilot testing 2024. Bipolar stacking architecture. Combined 380 Wh/kg with improved safety. BMW targets volume production 2027.",
      url:"https://www.solidpowerbattery.com",
      apply:{ sedCell:380, label:"Solid Power ASSB — 380 Wh/kg" }
    },
  ],

  inverters: [
    {
      id:"cascadia-cm200", name:"CM200DZ", mfr:"Cascadia Motion", badge:"Ultra-Efficient",
      peakKW:200, contKW:150, massKg:3.5, effPct:98, voltage:"250–800 V",
      cooling:"Liquid", year:2023,
      notes:"98% peak efficiency. Ultra-light 3.5 kg. Commonly paired with EMRAX motors. SiC MOSFET topology. Aviation/motorsport grade.",
      url:"https://www.cascadiamotion.com",
      apply:{ etaSys:0.95, label:"Cascadia CM200DZ — 98% eff" }
    },
    {
      id:"unitek-bamocar", name:"BAMOCAR-PG-D3", mfr:"Unitek", badge:"EMRAX Matched",
      peakKW:120, contKW:80, massKg:4.2, effPct:97, voltage:"50–700 V",
      cooling:"Liquid", year:2023,
      notes:"Official EMRAX partner controller. Resolver + encoder interface. Field-oriented control. Widely used in eVTOL demonstrators with EMRAX 228/268.",
      url:"https://www.unitek-online.de",
      apply:{ etaSys:0.92, label:"Unitek BAMOCAR — 97% eff" }
    },
    {
      id:"rinehart-pm100", name:"PM100DX", mfr:"Rinehart Motion", badge:"Racing-Proven",
      peakKW:100, contKW:60, massKg:2.5, effPct:97.5, voltage:"200–750 V",
      cooling:"Liquid", year:2023,
      notes:"Formula SAE / Formula E proven. 2.5 kg, robust CAN integration. Popular in university eVTOL programs and small eVTOL demonstrators.",
      url:"https://www.rmsmotion.com",
      apply:{ etaSys:0.93, label:"Rinehart PM100DX — 97.5% eff" }
    },
    {
      id:"parker-gem23", name:"GEM23 Motor Drive", mfr:"Parker Hannifin", badge:"DO-160 Qualified",
      peakKW:23, contKW:15, massKg:2.1, effPct:97, voltage:"270 V DC",
      cooling:"Conduction", year:2023,
      notes:"DO-160G environmental qualified. FAA / EASA airworthy. Used in hybrid-electric regional aircraft programs. Only commercially available aviation-certified option.",
      url:"https://www.parker.com",
      apply:{ etaSys:0.91, label:"Parker GEM23 — DO-160 certified" }
    },
  ]
};

/* ═══════════════════════════════════════════════════════════
   WEIGHT & BALANCE ENVELOPE PANEL
   ═══════════════════════════════════════════════════════════ */
export function WBEnvelopePanel({ params, SR, SC, U }) {
  const uc = U || {len:v=>+v.toFixed(3),lenU:"m",mass:v=>+v.toFixed(1),massU:"kg"};
  /* THE ENGINE'S FUSELAGE LENGTH, NOT THE SLIDER'S. Every station the engine
     computes -- xCGempty, xCGtotal, xACwing, xNP, xNP_vt -- is measured on
     fusLenEff (engine.js), which is params.fusLen scaled by the cube root of
     the payload ratio. Reading params.fusLen here put the drawing, the seat
     and battery stations and the loading table on a DIFFERENT length from the
     CG markers laid over them: the loading table's own OEW row summed
     SR.xCGempty (an arm on fusLenEff) with a battery arm on params.fusLen,
     which is two datums in one moment. At the shipped 455 kg payload the two
     lengths differ by 0.15 %, so it hid; move the payload slider and they
     diverge, and in the sweep cases the marker can leave the drawn body
     altogether. geometry.js:686 already reads it the right way round. */
  const fL  = Number(SR?.fusLen) || Number(params.fusLen);
  const fD  = params.fusDiam;
  const MAC = SR.MAC;
  /* THE PLAN VIEW IS THE SIZED AIRCRAFT (CHG-016, audit N-32). The fuselage,
     booms and rotors below are aircraftGeometry()'s bodies: the ones the 3-D
     view lofts and the OpenVSP export writes. */
  const geo     = (() => { try { return aircraftGeometry(params, SR); } catch { return null; } })();
  const fusBody = geo?.bodies?.find(b => b.kind === "fuselage") || null;
  const rotorsG = (geo?.bodies || []).filter(b => b.kind === "rotor");
  const boomsG  = (geo?.bodies || []).filter(b => b.kind === "boom" && Math.abs(b.x1 - b.x0) > 0.01);

  /* ── STABILITY ─────────────────────────────────────────────────────────
     WINGLESS LAYOUTS HAVE NO MARGIN TO REPORT, AND THIS USED TO SAY PASS.
     With no wing, Swing and bWing are 0, so MAC and SM_vt are computed 0/0
     = NaN, and sanitiseWingless (engine.js) rewrites every non-finite number
     to null before the UI sees it. In JavaScript `null * null` is 0 and
     `0.25 * null` is 0, so the whole envelope collapsed onto the CG:
         xNP_vt = xCGtotal + 0,  xCG_fwd = xCG_aft = xCGtotal
         inEnv  = (x >= x && x <= x)  ->  TRUE, unconditionally
     and a multicopter got a green "CG within safe limits" banner, a
     zero-width safe zone and margins of 0.0 cm. A verdict that cannot come
     out any other way is not a check. Now the panel says it has nothing to
     report, which is the truth. */
  const hasMargin = Number.isFinite(MAC) && MAC > 0 && Number.isFinite(SR.SM_vt);

  /* THE BAND COMES FROM THE ENGINE, NOT FROM A HARDCODED PAIR. This panel
     graded every design against 5-25 % MAC and cited "EASA SC-VTOL
     2540-2541" for it. regdb.js records what those paragraphs actually are:
     VTOL.2540 is marked "(reserved)" -- an empty paragraph -- and VTOL.2541
     does not exist at all. The regulatory tracker was corrected; this panel
     was missed. staticMarginCriterion() is the engine's own answer and it
     resolves to the full-authority fly-by-wire band, whose floor is -10 %
     and which is ADVISORY: SC-VTOL compliance is by MHQRM handling
     qualities, not by static stability. Against the old band every winged
     configuration in this tool failed. */
  const crit     = staticMarginCriterion(params);
  /* Metres in, a CG margin out, in the unit the reader is already using for
     lengths. Inches below a foot, because that is how a W&B margin is read. */
  const cgMargin = (m) => {
    if (!Number.isFinite(m)) return "—";
    if (uc.lenU === "ft") {
      const inches = m * 39.3701;
      return Math.abs(inches) < 12 ? inches.toFixed(1) + " in"
                                   : (inches / 12).toFixed(2) + " ft";
    }
    return (m * 100).toFixed(1) + " cm";
  };
  const xNP_vt   = hasMargin ? SR.xCGtotal + SR.SM_vt * MAC : null;
  const xCG_fwd  = hasMargin ? xNP_vt - crit.smMax * MAC : null;
  const xCG_aft  = hasMargin ? xNP_vt - crit.smMin * MAC : null;
  const xACwing  = SR.xACwing;
  const xCGtotal = SR.xCGtotal;
  const inEnv    = hasMargin ? (xCGtotal >= xCG_fwd && xCGtotal <= xCG_aft) : null;

  // Wing geometry — same values as Wing & Aero tab
  const bHalf     = SR.bWing / 2;
  const Cr        = SR.Cr_;
  const Ct        = SR.Ct_;
  const sweep_rad = SR.sweep * Math.PI / 180;
  /* THE WING WAS DRAWN AT A FIXED STATION WHILE THE ENGINE SOLVED FOR IT.
     wingLEfrac is a live parameter -- wingPosition.js re-solves it between
     0.06 and 0.65 when auto-positioning is on -- so a hardcoded 0.2589 put
     the drawn wing, and the wing batteries and tip rotors hung off it, in a
     different place from the stations the CG markers use. geometry.js reads
     it the right way round in both of its call sites. */
  const xWingLE   = fL * (Number(SR.wingLEfrac) || 0.2589);
  const xTipLE    = xWingLE + bHalf * Math.tan(sweep_rad);

  /* BOOMS AND ROTORS ARE THE ENGINE'S (N-32). This drew one boom a side at
     fusDiam/2 + R + 0.2 m carrying rotors spread from 0.18 L to 0.68 L, one
     rotor at each wing tip, and a battery in each wing out to 0.5 m short of
     that boom. The sized aircraft has none of that: on the default design
     aircraftGeometry() has three booms a side at 1.26, 3.78 and 6.30 m with
     a rotor at each end, and the engine carries the whole battery at one
     fuselage station (cg.js). */

  // Seat positions — shifted aft for spaciousness
  const xPilot   = fL * 0.24;
  const xRow1    = fL * 0.36;
  const xRow2    = fL * 0.50;
  /* ONE BATTERY STATION, THE ENGINE'S (N-33). The pack was drawn at 0.43 L
     ("visual centre") while the loading table balanced it at 0.38 L, and both
     were literals, so the battery station input moved neither. cg.js puts the
     battery mass at fL * (p.batStationFrac ?? 0.38) and the payload at
     fL * (p.payStationFrac ?? 0.40). */
  const xBat     = fL * (params.batStationFrac ?? 0.38);
  const xPay     = fL * (params.payStationFrac ?? 0.40);

  // ── SINGLE UNIFORM SCALE — VERTICAL LAYOUT (Nose UP, Tail DOWN) ─────────
  // Pick the tighter scale so aircraft fills the canvas without clipping
  const MARG   = 48;
  /* The canvas spans whatever is widest: the wing, or a rotor disc beyond it. */
  const yHalf  = Math.max(bHalf || 0, fD / 2,
    ...rotorsG.map(r => Math.abs(r.y) + r.radius), ...boomsG.map(b => Math.abs(b.y) + (b.radius || 0)));
  /* A WINGLESS LAYOUT HAS bHalf = 0, AND THIS DIVIDED BY IT. scaleW came out
     Infinity, Math.min picked it only if scaleH was larger, and the canvas
     collapsed to the margins. Falling back to the height constraint alone is
     what "no span to fit" means. */
  const scaleW = yHalf > 1e-9 ? (820 / 2 - MARG) / yHalf : Infinity;   // span-constrained
  const scaleH = (820   - MARG*2) / fL;       // fuselage-length-constrained
  const scale  = Math.min(scaleW, scaleH);

  // Canvas sized to exactly fit aircraft + margin
  const SVG_W  = Math.ceil(yHalf * 2 * scale + MARG * 2);
  const SVG_H  = Math.ceil(fL        * scale + MARG * 2);
  const CX     = SVG_W / 2;   // spanwise centre line

  // Centre fuselage vertically
  const fNY = (SVG_H - fL * scale) / 2;
  const fTY = fNY + fL * scale;

  // sx: longitudinal (0=nose → fL=tail) → SVG-y
  const sx = x => fNY + x * scale;
  // sy: spanwise (0=centre, +=right wing) → SVG-x
  const sy = y => CX  + y * scale;
  const xScale = scale;
  const yScale = scale;

  // CY alias used in a few label expressions
  const CY = CX;

  // ── Fuselage outline: the lofted body's own width (N-32) ──
  /* A nine-station table on fusDiam stood here; against the body the engine
     lofts it was 98.6 % too wide at 0.70 L and 49.5 % too narrow at 0.06 L. */
  const fuseHW = t => fusBody ? bodySectionAt(fusBody, t).w / 2 : 0;
  const N=64;
  // In vertical layout: sx=longitudinal(y-axis), sy=spanwise(x-axis)
  // fuselage left side (negative span) goes right-to-left on screen = negative sy
  const topPts = Array.from({length:N+1},(_,i)=>`${sy(-fuseHW(i/N)).toFixed(1)},${sx(i/N*fL).toFixed(1)}`);
  const botPts = Array.from({length:N+1},(_,i)=>`${sy(fuseHW(1-i/N)).toFixed(1)},${sx((1-i/N)*fL).toFixed(1)}`);
  const fusePoints = [...topPts,...botPts].join(' ');

  // ── Wing planform (exact same trapezoid as Wing & Aero tab) ──
  const wingPoly = sgn => [
    `${CX},${sx(xWingLE).toFixed(1)}`,
    `${sy(sgn*bHalf).toFixed(1)},${sx(xTipLE).toFixed(1)}`,
    `${sy(sgn*bHalf).toFixed(1)},${sx(xTipLE+Ct).toFixed(1)}`,
    `${CX},${sx(xWingLE+Cr).toFixed(1)}`,
  ].join(' ');


  // ── Cargo bay triangle (aft of Row2, tapers toward tail) ──
  const xCargoBase  = fL * 0.57;
  const xCargoTip   = fL * 0.84;
  const cargoHW     = fuseHW(0.57) * 0.78;
  const cargoPts    = [
    `${sy(-cargoHW).toFixed(1)},${sx(xCargoBase).toFixed(1)}`,
    `${sy( cargoHW).toFixed(1)},${sx(xCargoBase).toFixed(1)}`,
    `${CX},${sx(xCargoTip).toFixed(1)}`,
  ].join(' ');

  // ── Seat dimensions ──
  const sW = Math.max(fL*0.055*xScale, 16);
  const sH = Math.max(fD*0.27*yScale, 9);
  const mbW = fL*0.09*xScale;
  const mbH = fD*0.50*yScale;

  // ── CG markers ──
  const MARKERS = [
    {xm:xCG_fwd,  label:'FWD LIM', col:SC.red,   dash:'9,4'},
    {xm:xACwing,  label:'AC',       col:SC.green, dash:null },
    {xm:xCGtotal, label:'CG',       col:SC.amber, dash:null },
    {xm:xCG_aft,  label:'AFT LIM', col:SC.red,   dash:'9,4'},
    {xm:xNP_vt,   label:'NP',       col:SC.blue,  dash:null },
  ];
  // Sort by x for ruler display
  /* Only stations that exist (N-35): a wingless layout has no limits, AC or
     neutral point, and their null stations reached uc.len(null) and threw. */
  const sortedM = MARKERS.filter(m => Number.isFinite(m.xm)).sort((a,b)=>a.xm-b.xm);

  // ── CG ruler (zoomed scale bar) ──
  const rPad = hasMargin ? MAC*0.18 : fL*0.03;
  const rLo = sortedM[0].xm - rPad;
  const rHi = sortedM[sortedM.length-1].xm + rPad;
  const RW  = 560, RH = 72, RL = 120;
  const rsc = RW / (rHi-rLo);
  const rx  = x => RL + (x-rLo)*rsc;

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>

      {/* ── Info boxes ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:8}}>
        {[
          ['FWD CG Limit', hasMargin?uc.len(xCG_fwd)+' '+uc.lenU:'—', `SM = ${(crit.smMax*100).toFixed(0)}% MAC`,  SC.red,   '#ef444420'],
          ['Wing AC',      hasMargin?uc.len(xACwing)+' '+uc.lenU:'—',  'Aero centre',   SC.green, '#22c55e20'],
          ['CG at MTOW',  uc.len(xCGtotal)+' '+uc.lenU, hasMargin?`SM = ${(SR.SM_vt*100).toFixed(1)}%`:'no MAC', inEnv?SC.amber:SC.red, inEnv?'#f59e0b20':'#ef444420'],
          ['AFT CG Limit', hasMargin?uc.len(xCG_aft)+' '+uc.lenU:'—', `SM = ${(crit.smMin*100).toFixed(0)}% MAC`,   SC.red,   '#ef444420'],
          ['Neutral Point',hasMargin?uc.len(xNP_vt)+' '+uc.lenU:'—',   'V-tail corrected', SC.blue,'#3b82f620'],
        ].map(([lbl,val,sub,col,bg])=>(
          <div key={lbl} style={{background:bg,border:`1px solid ${col}44`,borderRadius:7,
            padding:'8px 10px',borderTop:`3px solid ${col}`}}>
            <div style={{fontSize:9,color:col,fontFamily:"'IBM Plex Mono',monospace",textTransform:'uppercase',
              letterSpacing:'0.07em',marginBottom:2,fontWeight:700}}>{lbl}</div>
            <div style={{fontSize:14,fontWeight:800,color:col,fontFamily:"'IBM Plex Mono',monospace"}}>{val}</div>
            <div style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",marginTop:1}}>{sub}</div>
          </div>
        ))}
      </div>

      {/* ── Status ── */}
      {!hasMargin ? (
        /* NO WING, NO MARGIN, NO VERDICT. Stated rather than passed. */
        <div style={{padding:'7px 14px',background:`${SC.muted}12`,
          border:`1px solid ${SC.border}`,borderRadius:6,
          display:'flex',alignItems:'center',gap:10,marginTop:8}}>
          <span style={{fontSize:18,color:SC.muted}}>—</span>
          <div style={{fontSize:11,fontWeight:700,color:SC.muted,fontFamily:"'IBM Plex Sans',system-ui,sans-serif"}}>
            No longitudinal envelope for this configuration
            <div style={{fontSize:9,fontWeight:400,color:SC.subtle,marginTop:2,fontFamily:"'IBM Plex Mono',monospace"}}>
              This layout has no wing, so there is no mean aerodynamic chord to measure a static
              margin against and no neutral point to place limits around. A rotor-borne aircraft is
              balanced by differential rotor thrust, which is reported as the hover thrust split —
              not by a CG band. Nothing here passed or failed; there was nothing to test.
            </div>
          </div>
        </div>
      ) : (
      <div style={{padding:'7px 14px',background:inEnv?`${SC.green}12`:`${SC.red}12`,
        border:`1px solid ${inEnv?SC.green:SC.red}44`,borderRadius:6,
        display:'flex',alignItems:'center',gap:10}}>
        <span style={{fontSize:18}}>{inEnv?'✓':'⚠'}</span>
        <div style={{fontSize:11,fontWeight:700,color:inEnv?SC.green:SC.red,fontFamily:"'IBM Plex Sans',system-ui,sans-serif"}}>
          {inEnv?'CG within safe limits at MTOW':'CG outside safe limits — adjust battery or seat positions'}
          {/* A LENGTH WAS FORMATTED BY THE MASS UNIT, AND THE IMPERIAL BRANCH
              INVENTED ONE. It read metres x 3.28084 x 100 and labelled the
              result "ft·%", which is not a unit: 0.53 ft printed as
              "53.0 ft·%". Feet and inches are what an imperial reader wants
              for a CG margin, and the LENGTH unit decides, not the mass. */}
          <span style={{fontSize:10,fontWeight:400,color:SC.muted,marginLeft:10,fontFamily:"'IBM Plex Mono',monospace"}}>
            Fwd margin: {cgMargin(xCGtotal-xCG_fwd)} · Aft margin: {cgMargin(xCG_aft-xCGtotal)}
          </span>
        </div>
      </div>
      )}

      {/* ── GA diagram ── */}
      <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'14px'}}>
        <div style={{fontSize:11,color:SC.muted,textTransform:'uppercase',letterSpacing:'0.08em',
          fontFamily:"'IBM Plex Sans',system-ui,sans-serif",marginBottom:8,borderBottom:`1px solid ${SC.border}`,
          paddingBottom:5,display:'flex',justifyContent:'space-between'}}>
          <span>General Arrangement — Plan View (Nose ▲ Top · Bottom ▼ Tail)</span>
          <span style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace"}}>
            {/* A WINGLESS LAYOUT HAS NO SPAN OR ROOT CHORD (N-35). sanitiseWingless
                hands this panel null for both, and uc.len(null) threw, so the whole
                Weight & Balance tab crashed for the multicopter and the side-by-side.
                N-223 (CHG-117): the four separators were the bytes of "·" read as Latin-1
                and saved again as UTF-8, so every separator showed a capital A with a circumflex
                before its dot, on every layout. */}
            fL={uc.len(fL)}{uc.lenU}{bHalf > 0 ? <> · b={uc.len(SR.bWing)}{uc.lenU} · Cr={uc.len(Cr)}{uc.lenU}</> : " · no wing"} · uniform scale
          </span>
        </div>

        <svg viewBox={`0 0 ${SVG_W} ${SVG_H}`} width="100%" style={{display:'block'}}
          data-wb="plan" data-scale={scale} data-cx={CX} data-fny={fNY}>

          {/* CG reference lines — thin, full width, colour only — labels on ruler below */}
          {sortedM.map(m=>(
            <line key={`cgl-${m.label}`}
              x1={0}        y1={sx(m.xm).toFixed(1)}
              x2={SVG_W}    y2={sx(m.xm).toFixed(1)}
              stroke={m.col} strokeWidth={m.dash?1.2:2.2}
              strokeDasharray={m.dash||'none'} opacity={0.6}/>
          ))}

          {/* Wings. N-222 (CHG-117): ONLY WHEN THERE IS ONE. A wingless layout has bWing 0 and no chords,
              and this drew two zero-area polygons, a MAC quarter-chord at y = 0/0 (the Ymac/bHalf below;
              the browser rejects the NaN attribute), the RIGHT WING and LEFT WING labels and a
              "b = 0 m" span on the multicopter and the side-by-side, under a header that says "no wing". */}
          {bHalf > 0 && <>
          <polygon points={wingPoly(-1)} fill={`${SC.blue}18`} stroke={SC.blue} strokeWidth={1.8} data-part="wing"/>
          <polygon points={wingPoly(+1)} fill={`${SC.blue}18`} stroke={SC.blue} strokeWidth={1.8} data-part="wing"/>

          {/* MAC quarter-chord */}
          {(()=>{
            const yM=SR.Ymac, cM=Cr+(Ct-Cr)*(yM/bHalf);
            const xQC=xWingLE+yM*Math.tan(sweep_rad)+cM*0.25;
            return(<>
              <line x1={sy(-yM).toFixed(1)} y1={sx(xQC).toFixed(1)}
                    x2={sy( yM).toFixed(1)} y2={sx(xQC).toFixed(1)}
                    stroke={SC.green} strokeWidth={1} strokeDasharray="5,3" opacity={0.5} data-part="mac"/>
              <text x={(sy(-yM)-6).toFixed(1)} y={(sx(xQC)-4).toFixed(1)}
                fontSize={7} fill={SC.green} fontFamily="IBM Plex Mono,monospace" opacity={0.8}>MAC c/4</text>
            </>);
          })()}
          </>}

          {/* Booms and rotors: aircraftGeometry()'s bodies (N-32) */}
          {boomsG.map((b,i)=>{
            const hw = Math.max((b.radius||0)*scale, 2.5);
            return (
              <rect key={`boom${i}`} data-part="boom"
                x={(sy(b.y)-hw).toFixed(1)} y={sx(Math.min(b.x0,b.x1)).toFixed(1)}
                width={(2*hw).toFixed(1)} height={(Math.abs(b.x1-b.x0)*scale).toFixed(1)}
                fill={`${SC.muted}44`} stroke={SC.muted} strokeWidth={1.2} rx={2.5}/>
            );
          })}
          {rotorsG.map((r,i)=>(
            <g key={`rot${i}`} data-rotor={`${r.x.toFixed(4)},${r.y.toFixed(4)},${r.radius.toFixed(4)}`}>
              <circle cx={sy(r.y).toFixed(1)} cy={sx(r.x).toFixed(1)} r={(r.radius*scale).toFixed(1)}
                fill={r.tilting?`${SC.amber}18`:"none"} stroke={r.tilting?SC.amber:SC.muted}
                strokeWidth={r.tilting?1.8:1.2} strokeDasharray="5,3" opacity={0.8}/>
              <circle cx={sy(r.y).toFixed(1)} cy={sx(r.x).toFixed(1)} r={3}
                fill={r.tilting?SC.amber:SC.muted} opacity={0.8}/>
            </g>
          ))}

          {/* Fuselage body */}
          <polygon points={fusePoints} data-part="fuselage"
            fill={SC.panel==='#161b22'?'#1d2636':SC.bg}
            stroke={SC.muted} strokeWidth={2.5}/>

          {/* Cargo bay triangle */}
          <polygon points={cargoPts}
            fill={`${SC.orange}44`} stroke={SC.orange} strokeWidth={1.8}/>
          <text x={(CX+3).toFixed(1)} y={(sx((xCargoBase+xCargoTip*2)/3)).toFixed(1)}
            textAnchor="middle" fontSize={8} fill={SC.orange}
            fontFamily="IBM Plex Mono,monospace" fontWeight={700}>CARGO</text>

          {/* Main battery */}
          <rect data-part="battery" x={(CX-mbH/2).toFixed(1)} y={(sx(xBat)-mbW/2).toFixed(1)}
            width={mbH.toFixed(1)} height={mbW.toFixed(1)}
            fill={`${SC.amber}44`} stroke={SC.amber} strokeWidth={2} rx={4}/>
          <text x={(CX+3).toFixed(1)} y={sx(xBat).toFixed(1)}
            textAnchor="middle" fontSize={7} fill={SC.amber}
            fontFamily="IBM Plex Mono,monospace" fontWeight={700}>BATTERY</text>

          {/* Pilot */}
          <rect x={(CX-sH/2).toFixed(1)} y={(sx(xPilot)-sW/2).toFixed(1)}
            width={sH.toFixed(1)} height={sW.toFixed(1)}
            fill={`${SC.purple}66`} stroke={SC.purple} strokeWidth={2} rx={3}/>
          <text x={(CX+3).toFixed(1)} y={sx(xPilot).toFixed(1)}
            textAnchor="middle" fontSize={7} fill={SC.purple}
            fontFamily="IBM Plex Mono,monospace" fontWeight={700}>PILOT</text>

          {/* Row 1 */}
          {[-0.27,+0.27].map((yOff,i)=>(
            <g key={`r1s${i}`}>
              <rect x={(sy(yOff*fD)-sH/2).toFixed(1)} y={(sx(xRow1)-sW/2).toFixed(1)}
                width={sH.toFixed(1)} height={sW.toFixed(1)}
                fill={`${SC.teal}55`} stroke={SC.teal} strokeWidth={2} rx={3}/>
              <text x={(sy(yOff*fD)+3).toFixed(1)} y={sx(xRow1).toFixed(1)}
                textAnchor="middle" fontSize={7} fill={SC.teal}
                fontFamily="IBM Plex Mono,monospace">P{i+1}</text>
            </g>
          ))}

          {/* Row 2 */}
          {[-0.27,+0.27].map((yOff,i)=>(
            <g key={`r2s${i}`}>
              <rect x={(sy(yOff*fD)-sH/2).toFixed(1)} y={(sx(xRow2)-sW/2).toFixed(1)}
                width={sH.toFixed(1)} height={sW.toFixed(1)}
                fill={`${SC.green}55`} stroke={SC.green} strokeWidth={2} rx={3}/>
              <text x={(sy(yOff*fD)+3).toFixed(1)} y={sx(xRow2).toFixed(1)}
                textAnchor="middle" fontSize={7} fill={SC.green}
                fontFamily="IBM Plex Mono,monospace">P{i+3}</text>
            </g>
          ))}

          {/* CG marker diamonds — left and right edge */}
          {sortedM.map(m=>{
            const my=sx(m.xm), d=7;
            return(
              <g key={`dm-${m.label}`}>
                <polygon points={`2,${my} ${d+2},${my+d} ${d*2+2},${my} ${d+2},${my-d}`}
                  fill={m.col} opacity={0.95}/>
                <polygon points={`${SVG_W-2},${my} ${SVG_W-d-2},${my+d} ${SVG_W-d*2-2},${my} ${SVG_W-d-2},${my-d}`}
                  fill={m.col} opacity={0.95}/>
              </g>
            );
          })}

          {/* Direction labels */}
          <text x={(CX+4).toFixed(1)} y={(fNY-5).toFixed(1)}
            textAnchor="middle" fontSize={9} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">▲ NOSE</text>
          <text x={(CX+4).toFixed(1)} y={(fTY+14).toFixed(1)}
            textAnchor="middle" fontSize={9} fill={SC.muted} fontFamily="IBM Plex Mono,monospace">TAIL ▼</text>
          {bHalf > 0 && <>
          <text x={(sy(-bHalf)-10).toFixed(1)} y={(sx(xTipLE+Ct*0.5)).toFixed(1)}
            textAnchor="middle" fontSize={9} fill={SC.blue} fontFamily="IBM Plex Mono,monospace"
            transform={`rotate(-90,${sy(-bHalf)-10},${sx(xTipLE+Ct*0.5)})`}>RIGHT WING</text>
          <text x={(sy(bHalf)+18).toFixed(1)} y={(sx(xTipLE+Ct*0.5)).toFixed(1)}
            textAnchor="middle" fontSize={9} fill={SC.blue} fontFamily="IBM Plex Mono,monospace"
            transform={`rotate(90,${sy(bHalf)+18},${sx(xTipLE+Ct*0.5)})`}>LEFT WING</text>
          </>}

          {/* Dimension annotations */}
          <line x1={(SVG_W-7).toFixed(1)} y1={fNY.toFixed(1)}
                x2={(SVG_W-7).toFixed(1)} y2={fTY.toFixed(1)}
                stroke={SC.dim} strokeWidth={0.5}/>
          <line x1={(SVG_W-11).toFixed(1)} y1={fNY.toFixed(1)} x2={(SVG_W-3).toFixed(1)} y2={fNY.toFixed(1)} stroke={SC.dim} strokeWidth={0.5}/>
          <line x1={(SVG_W-11).toFixed(1)} y1={fTY.toFixed(1)} x2={(SVG_W-3).toFixed(1)} y2={fTY.toFixed(1)} stroke={SC.dim} strokeWidth={0.5}/>
          <text x={(SVG_W-1).toFixed(1)} y={((fNY+fTY)/2).toFixed(1)}
            textAnchor="middle" fontSize={8} fill={SC.dim} fontFamily="IBM Plex Mono,monospace"
            transform={`rotate(90,${SVG_W-1},${(fNY+fTY)/2})`}>fL = {uc.len(fL)} {uc.lenU}</text>

          {bHalf > 0 && <>
          <line x1={sy(-bHalf).toFixed(1)} y1={(sx(xTipLE+Ct*0.9)).toFixed(1)}
                x2={sy( bHalf).toFixed(1)} y2={(sx(xTipLE+Ct*0.9)).toFixed(1)}
                stroke={SC.dim} strokeWidth={0.4} data-part="span"/>
          <text x={(CX+4).toFixed(1)} y={(sx(xTipLE+Ct*0.9)+13).toFixed(1)}
            fontSize={8} fill={SC.dim} fontFamily="IBM Plex Mono,monospace">b = {uc.len(SR.bWing)} {uc.lenU}</text>
          </>}

        </svg>

        {/* Legend */}
        <div style={{display:'flex',gap:12,flexWrap:'wrap',marginTop:10,paddingTop:8,
          borderTop:`1px solid ${SC.border}`,fontSize:10,fontFamily:"'IBM Plex Mono',monospace"}}>
          {[
            [SC.purple,'■','Pilot seat'],
            [SC.teal,  '■','PAX Row 1 (fwd)'],
            [SC.green, '■','PAX Row 2 (aft)'],
            [SC.amber, '■','Battery, at its mass station'],
            [SC.orange,'▲','Cargo bay'],
            [SC.blue,  '━','Wing planform'],
            [SC.muted, '○','Lift rotor'],
            [SC.amber, '○','Tilting rotor'],
          ].map(([col,sym,lbl])=>(
            <div key={lbl} style={{display:'flex',alignItems:'center',gap:4}}>
              <span style={{color:col,fontSize:14,fontWeight:700,lineHeight:1}}>{sym}</span>
              <span style={{color:SC.muted}}>{lbl}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── CG Ruler — zoomed view, no overlap ── */}
      <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
        <div style={{fontSize:11,color:SC.muted,textTransform:'uppercase',letterSpacing:'0.08em',
          fontFamily:"'IBM Plex Sans',system-ui,sans-serif",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
          CG Position Ruler — Zoomed View ({uc.lenU} from nose)
        </div>
        <svg viewBox={`0 0 700 ${RH}`} width="100%" style={{display:'block',overflow:'visible'}}>
          {/* Track line */}
          <line x1={RL} y1={RH/2} x2={RL+RW} y2={RH/2} stroke={SC.border} strokeWidth={1.5}/>
          {/* Safe zone shading */}
          <rect x={rx(xCG_fwd).toFixed(1)} y={(RH/2-10).toFixed(1)}
            width={(rx(xCG_aft)-rx(xCG_fwd)).toFixed(1)} height={20}
            fill={`${SC.green}22`} stroke="none"/>
          <text x={((rx(xCG_fwd)+rx(xCG_aft))/2).toFixed(1)} y={(RH/2+5).toFixed(1)}
            textAnchor="middle" fontSize={7} fill={SC.green}
            fontFamily="IBM Plex Mono,monospace" fontWeight={700}>SAFE ZONE</text>
          {/* Markers — alternating top/bottom to avoid overlap */}
          {sortedM.map((m,i)=>{
            const mx=rx(m.xm);
            const above = i%2===0;
            const labelY = above ? 4 : RH-20;
            const valY   = above ? RH/2-14 : RH/2+22;
            return(
              <g key={`rul-${m.label}`}>
                <line x1={mx.toFixed(1)} y1={(RH/2-12).toFixed(1)}
                      x2={mx.toFixed(1)} y2={(RH/2+12).toFixed(1)}
                      stroke={m.col} strokeWidth={m.dash?2:3}
                      strokeDasharray={m.dash||'none'}/>
                <rect x={(mx-26).toFixed(1)} y={labelY} width={52} height={14} rx={3}
                  fill={`${m.col}22`} stroke={`${m.col}55`} strokeWidth={1}/>
                <text x={mx.toFixed(1)} y={(labelY+10).toFixed(1)}
                  textAnchor="middle" fontSize={8} fill={m.col}
                  fontFamily="IBM Plex Mono,monospace" fontWeight={700}>{m.label}</text>
                <text x={mx.toFixed(1)} y={valY.toFixed(1)}
                  textAnchor="middle" fontSize={8} fill={m.col}
                  fontFamily="IBM Plex Mono,monospace">{uc.len(m.xm)}</text>
                {/* Connector line from label to tick */}
                <line x1={mx.toFixed(1)} y1={(above?labelY+14:labelY-2).toFixed(1)}
                      x2={mx.toFixed(1)} y2={(above?RH/2-12:RH/2+12).toFixed(1)}
                      stroke={m.col} strokeWidth={0.5} opacity={0.4}/>
              </g>
            );
          })}
          {/* End labels */}
          <text x={(RL-4).toFixed(1)} y={(RH/2+4).toFixed(1)} textAnchor="end"
            fontSize={8} fill={SC.dim} fontFamily="IBM Plex Mono,monospace">0 {uc.lenU} nose</text>
        </svg>
      </div>

      {/* ── Loading table ── */}
      <div style={{background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:8,padding:'12px 14px'}}>
        <div style={{fontSize:11,color:SC.muted,textTransform:'uppercase',letterSpacing:'0.08em',
          fontFamily:"'IBM Plex Sans',system-ui,sans-serif",marginBottom:8,borderBottom:`1px solid ${SC.border}`,paddingBottom:5}}>
          Loading Scenario Analysis
        </div>
        <table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead>
            <tr>{[`Condition`,`Weight (${uc.massU})`,`CG (${uc.lenU})`,`SM (% MAC)`,``].map(h=>(
              <th key={h} style={{fontSize:10,color:SC.muted,textAlign:'left',padding:'4px 8px',
                borderBottom:`1px solid ${SC.border}`,fontFamily:"'IBM Plex Mono',monospace"}}>{h}</th>
            ))}</tr>
          </thead>
          <tbody>
            {(()=>{
              /* FUEL RIDES WITH THE BATTERY, AND THIS ROW USED TO LOSE IT.
                 engine.js passes `Wbat: Wbat + WfuelOut` into componentCG, so
                 on a turboelectric or hybrid design the station the engine
                 balanced on carries the fuel too. Reading SR.Wbat alone left
                 that mass out of the sweep, so the curve did not close on the
                 xCGtotal printed beneath it. (CG travel as the fuel BURNS is
                 still not modelled here — the footnote now says so rather
                 than asserting it cannot happen.) */
              const We=SR.Wempty, Wb=SR.Wbat+(Number(SR.fuelMassKg)||0);
              const cgOEW=(We*SR.xCGempty+Wb*xBat)/(We+Wb);
              /* THE OCCUPANTS WERE 90 kg EACH AND THERE WERE ALWAYS THREE OF
                 THEM. Both were hardcoded: 90 is not the engine's occupant
                 mass (cabin.js OCCUPANT_MASS_KG = 90.718, i.e. 200 lb), and
                 the fixed 90/270 kg meant the two intermediate rows described
                 an aeroplane carrying 270 kg no matter what the payload
                 slider said, while the last row jumped to the real MTOW. At
                 900 kg of payload the table walked two thirds of the way up
                 and then teleported. The rows are now a real loading order
                 out of the actual payload, so all four sit on one curve, and
                 any remainder rides at the payload station the engine uses. */
              const pay=Math.max(0,Number(params.payload)||0);
              const mOcc=OCCUPANT_MASS_KG;
              const wPilot=Math.min(pay,mOcc);
              const wRow1=Math.min(Math.max(0,pay-wPilot),2*mOcc);
              const mom=(...pairs)=>pairs.reduce((a,[w,x])=>a+w*x,0);
              const r1=We+Wb+wPilot, r2=r1+wRow1;
              return [
                ['OEW + Battery',          We+Wb, cgOEW],
                ['+ Pilot',                r1,    ((We+Wb)*cgOEW+mom([wPilot,xPilot]))/r1],
                ['+ PAX 1&2 (fwd Row 1)',  r2,    ((We+Wb)*cgOEW+mom([wPilot,xPilot],[wRow1,xRow1]))/r2],
                ['MTOW (all pax)',          SR.MTOW,   xCGtotal],
              ].map(([lbl,W,xCG],i)=>{
                /* WITHOUT A MAC THERE IS NO PERCENTAGE. This divided by a
                   null MAC and printed Infinity% on the first three rows and
                   NaN% on the last. A dash is the honest cell. */
                const sm=hasMargin?(xNP_vt-xCG)/MAC*100:null;
                const ok=hasMargin&&sm>=crit.smMin*100&&sm<=crit.smMax*100;
                return(
                  <tr key={i} style={{background:i%2===0?SC.bg:'transparent',borderTop:`1px solid ${SC.border}22`}}>
                    <td style={{fontSize:10,color:SC.text,padding:'4px 8px',fontFamily:"'IBM Plex Mono',monospace"}}>{lbl}</td>
                    <td style={{fontSize:10,color:SC.amber,padding:'4px 8px',fontFamily:"'IBM Plex Mono',monospace"}}>{uc.mass(W)}</td>
                    <td style={{fontSize:10,color:SC.teal,padding:'4px 8px',fontFamily:"'IBM Plex Mono',monospace"}}>{uc.len(xCG)}</td>
                    <td style={{fontSize:10,color:hasMargin?(ok?SC.green:SC.red):SC.muted,padding:'4px 8px',fontFamily:"'IBM Plex Mono',monospace",fontWeight:700}}>{hasMargin?sm.toFixed(1)+'%':'—'}</td>
                    <td style={{fontSize:12,padding:'4px 8px'}}>{hasMargin?(ok?'✓':'⚠'):'—'}</td>
                  </tr>
                );
              });
            })()}
          </tbody>
        </table>
      </div>

      {/* Physics note */}
      <div style={{padding:'7px 12px',background:`${SC.blue}0d`,border:`1px solid ${SC.blue}22`,
        borderRadius:5,fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.6}}>
        <span style={{color:SC.blue,fontWeight:700}}>ⓘ </span>
        Battery mass is constant throughout flight on the all-electric paths; a turboelectric or
        hybrid design burns fuel and its CG moves, which this panel does not yet model.
        Fuselage, wing, booms and rotors are the sized aircraft's (the 3-D view's geometry), drawn to one scale;
        the battery sits at the station its mass is balanced at ({uc.len(xBat)} {uc.lenU}). The seats and cargo bay
        are this panel's layout, not the engine's: the engine carries the whole payload at {uc.len(xPay)} {uc.lenU}.
        {/* THE CITATION THAT USED TO SIT HERE NAMED A PARAGRAPH THAT DOES NOT
            EXIST. It read "EASA SC-VTOL 2540-2541 (SM 5-25% MAC)". VTOL.2540
            is marked "(reserved)" in the specification and has no content;
            VTOL.2541 is not in the numbering scheme at all. regdb.js carries
            the post-mortem and re-labelled both thresholds basis:"tool" --
            ours, not EASA's -- but only in the regulatory tracker. The band
            is the engine's, so it is attributed to the engine. */}
        CG limits: {crit.label} band, {(crit.smMin*100).toFixed(0)}–{(crit.smMax*100).toFixed(0)}% MAC — this tool&apos;s own
        engineering criterion, NOT a certification limit.{crit.advisory ? ` Advisory: ${crit.governingCriterion}.` : ''}
      </div>
    </div>
  );
}

export function ComponentDBPanel({ params, SC, onParamChange, U }) {
  const uc = U || {power:v=>+v.toFixed(1),powerU:"kW",mass:v=>+v.toFixed(1),massU:"kg"};
  const [cat, setCat]       = useState("motors");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiComponents, setAiComponents] = useState([]);
  const [aiError, setAiError] = useState("");
  const [expandedId, setExpandedId] = useState(null);


  // Merge static DB with AI-fetched components
  const allItems = [
    ...(DB[cat] || []),
    ...aiComponents.filter(c => c.category === cat),
  ];

  const filtered = allItems.filter(c => {
    const q = search.toLowerCase();
    return !q || c.name.toLowerCase().includes(q)
      || c.mfr.toLowerCase().includes(q)
      || (c.notes||"").toLowerCase().includes(q)
      || (c.type||"").toLowerCase().includes(q);
  });

  // Apply motor/battery to design
  const applyComponent = (comp) => {
    if (!comp.apply) return;
    const updates = {};
    if (comp.apply.etaSys)    updates.etaSys    = comp.apply.etaSys;
    if (comp.apply.sedCell)   updates.sedCell   = comp.apply.sedCell;
    Object.entries(updates).forEach(([k,v]) => onParamChange(k)(v));
    setApplied(comp.id);
    setTimeout(() => setApplied(null), 3000);
  };

  // Known manufacturers per category for "not manufacturing" check
  const MFR_CATS = {
    motors:    ["emrax","h3x","magnix","pipistrel","textron","joby","siemens","rolls-royce","safran","ge","pratt","honeywell","nidec","parker","continental","rotax","mt-propeller","yuneec","wisk","lilium","volocopter","archer","beta","overair","magni"],
    batteries: ["catl","samsung","lg","panasonic","molicel","murata","sony","amprius","quantumscape","solid power","sila","enovix","factorial","svolt","northvolt","saft","eaglepicher","byd","eve","gotion","ganfeng","sunwoda","tesla","a123","lishen","farasis","enpower","tianneng"],
    inverters: ["cascadia","unitek","rinehart","parker","sevcon","dana","infineon","danfoss","semikron","abb","siemens","ge","nidec","yaskawa","mitsubishi","hitachi","fuji","toshiba","rockwell","emerson","bosch","continental","delphi","valeo","mahle","borgwarner"],
  };
  const isKnownMfr = (q, category) => {
    if (!q) return true;
    const ql = q.toLowerCase();
    return MFR_CATS[category]?.some(m => ql.includes(m) || m.includes(ql));
  };

  // Fetch latest from Groq AI (company-aware, all form factors)
  const fetchLatest = async () => {
    if (!aiConfigured()) { setAiError("The AI lookup is off on this build: it has no Supabase project (VITE_SUPABASE_URL, VITE_SUPABASE_KEY)."); return; }
    if (search.trim() && !isKnownMfr(search, cat)) {
      setAiError(`"${search}" does not appear to manufacture ${CAT_LABELS[cat].toLowerCase()}. Try a different manufacturer or clear the search to browse all.`);
      return;
    }
    setAiLoading(true); setAiError("");
    const companyFilter = search.trim() ? `from the company "${search.trim()}" specifically` : "";
    const existingNames = allItems.map(c=>c.name).join(", ");
    const catDesc = cat === "motors"
      ? `electric motors (any type — axial flux, radial flux, PMSM, BLDC — any size) ${companyFilter}`
      : cat === "batteries"
      ? `battery cells or packs (any chemistry NMC/NCA/LFP/solid-state/sodium-ion, any form factor cylindrical/prismatic/pouch) ${companyFilter}`
      : `motor controllers, inverters, or ESCs ${companyFilter}`;
    try {
      const specFields = cat === "motors"
        ? `"peakKW": number, "contKW": number, "massKg": number, "spKWkg": number, "effPct": number, "maxRPM": number, "voltage": "string", "cooling": "string"`
        : cat === "batteries"
        ? `"sedCellWhkg": number, "sedPackWhkg": number, "capAh": "number or null", "voltV": number, "maxCRate": number, "cycleLife": "number or null"`
        : `"peakKW": number, "contKW": number, "massKg": number, "effPct": number, "voltage": "string", "cooling": "string"`;
      const prompt = `You are a database of eVTOL propulsion component specs. Return ONLY a valid JSON array (no markdown, no code fences, no explanation) of 4 real ${catDesc} from 2023-2025 NOT already in: [${existingNames}].

Each object must have exactly: {"category":"${cat}","id":"kebab-id","name":"Product","mfr":"Company","badge":"One short badge label","type":"Chemistry or topology",${specFields},"year":number,"notes":"2-3 sentence technical summary","url":"https://..."}

Return ONLY the raw JSON array starting with [ and ending with ].`;

      const res = await aiFetch({ model:GROQ_MODEL_LARGE, max_tokens:1800,
        messages:[{role:"user",content:prompt}] });
      /* A failed call used to fall through to an empty list, which reads as
         "nothing found". Say what failed instead. */
      if (!res.ok) throw new Error(await describeModelError(res.status, await res.text()));
      const data = await res.json();
      const raw  = data.choices?.[0]?.message?.content || "[]";
      const clean = raw.replace(/```json|```/g,"").trim();
      const parsed = JSON.parse(clean);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const withApply = parsed.map(c => {
          if (c.apply) return c;
          if (c.category === "batteries") {
            return { ...c, apply: {
              sedCell:     c.sedCellWhkg || 250,
              label: `${c.name} — ${c.sedCellWhkg} Wh/kg`,
            }};
          }
          if (c.category === "motors") {
            const eff = c.effPct || 94;
            return { ...c, apply: {
              etaSys: +((eff / 100) * 0.97).toFixed(2),
              label:  `${c.name} — η_sys=${+((eff/100)*0.97).toFixed(2)}`,
            }};
          }
          if (c.category === "inverters") {
            const eff = c.effPct || 97;
            return { ...c, apply: {
              etaSys: +((eff / 100) * 0.98).toFixed(2),
              label:  `${c.name} — η_sys=${+((eff/100)*0.98).toFixed(2)}`,
            }};
          }
          return c;
        });
        setAiComponents(prev => [...prev.filter(c=>c.category!==cat), ...withApply]);
      } else {
        setAiError(search.trim()
          ? `No ${CAT_LABELS[cat].toLowerCase()} found for "${search}". This manufacturer may not produce ${CAT_LABELS[cat].toLowerCase()}.`
          : "No new components found. All known components may already be in the database.");
      }
    } catch(e) {
      setAiError(`AI fetch failed: ${e.message}`);
    }
    setAiLoading(false);
  };

  // Spec key/value pairs per category. A figure the maker has not published (or an AI suggestion left out) shows as a
  // dash, never as "null%", "undefined Wh/kg" or "— kW" (N-146, CHG-053).
  const pub = (v, s) => (v == null || v === "" || !Number.isFinite(+v) ? "—" : s());
  const specPairs = (c) => {
    if (cat === "motors") return [
      ["Peak Power", pub(c.peakKW, () => `${uc.power(c.peakKW)} ${uc.powerU}`)],
      ["Continuous", pub(c.contKW, () => `${uc.power(c.contKW)} ${uc.powerU}`)],
      [c.massWithInverter ? "Mass + inverter" : "Mass", pub(c.massKg, () => `${uc.mass(c.massKg)} ${uc.massU}`)],
      [c.massWithInverter ? "kW/kg + inverter" : "Sp. Power", pub(c.spKWkg, () => `${c.spKWkg} kW/kg`)],
      ["Efficiency", pub(c.effPct, () => `${c.effPct}%`)],
      ["Max RPM", c.maxRPM ? c.maxRPM.toLocaleString() : "—"],
    ];
    if (cat === "batteries") return [
      ["Cell SED", pub(c.sedCellWhkg, () => `${c.sedCellWhkg} Wh/kg`)],
      ["Pack SED", pub(c.sedPackWhkg, () => `${c.sedPackWhkg} Wh/kg`)],
      ["Capacity", c.capAh ? `${c.capAh} Ah` : "—"],
      ["Max C-rate", pub(c.maxCRate, () => `${c.maxCRate}C`)],
      ["Cycle life", c.cycleLife ? `${c.cycleLife} cyc` : "—"],
      ["Voltage", pub(c.voltV, () => `${c.voltV} V`)],
    ];
    return [
      ["Peak Power", pub(c.peakKW, () => `${uc.power(c.peakKW)} ${uc.powerU}`)],
      ["Continuous", pub(c.contKW, () => `${uc.power(c.contKW)} ${uc.powerU}`)],
      ["Mass", pub(c.massKg, () => `${uc.mass(c.massKg)} ${uc.massU}`)],
      ["Efficiency", pub(c.effPct, () => `${c.effPct}%`)],
      ["Voltage", c.voltage || "—"],
      ["Cooling", c.cooling || "—"],
    ];
  };

  // Badge color
  const badgeColor = (b="") => {
    if (b.includes("Certified")) return SC.green;
    if (b.includes("Future") || b.includes("2025")) return SC.purple;
    if (b.includes("Highest") || b.includes("Best")) return SC.amber;
    if (b.includes("Proven") || b.includes("Used")) return SC.teal;
    return SC.blue;
  };

  const CATS = ["motors","batteries","inverters"];
  const CAT_LABELS = { motors:"Motors", batteries:"Batteries", inverters:"Inverters/ESC" };
  const CAT_ICONS  = { motors:"", batteries:"", inverters:"" };

  return (
    <div style={{display:"flex",flexDirection:"column",gap:12}}>

      {/* Header bar */}
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        {/* Category tabs */}
        <div style={{display:"flex",gap:2,background:SC.panel,border:`1px solid ${SC.border}`,borderRadius:6,padding:3}}>
          {CATS.map(c=>(
            <button key={c} type="button" onClick={()=>{setCat(c);setSearch("");}}
              style={{padding:"5px 14px",borderRadius:4,border:"none",cursor:"pointer",fontFamily:"'IBM Plex Sans',system-ui,sans-serif",
                fontSize:11,fontWeight:cat===c?700:400,
                background:cat===c?SC.amber:SC.bg,
                color:cat===c?SC.bg:SC.muted,
                transition:"all 0.15s"}}>
              {CAT_ICONS[c]} {CAT_LABELS[c]}
            </button>
          ))}
        </div>

        {/* Search */}
        <input
          value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="Search by name, manufacturer, type…"
          style={{flex:1,minWidth:200,padding:"6px 12px",background:SC.panel,border:`1px solid ${SC.border}`,
            borderRadius:5,color:SC.text,fontSize:11,fontFamily:"'IBM Plex Mono',monospace",outline:"none"}}
          onFocus={e=>e.target.style.borderColor=SC.amber}
          onBlur={e=>e.target.style.borderColor=SC.border}
        />

        {/* AI fetch button */}
        <button type="button" onClick={fetchLatest} disabled={aiLoading}
          style={{padding:"6px 14px",background:aiLoading?"transparent":`${SC.purple}22`,
            border:`1px solid ${SC.purple}66`,borderRadius:5,
            color:SC.purple,fontSize:11,cursor:aiLoading?"default":"pointer",
            fontFamily:"'IBM Plex Sans',system-ui,sans-serif",fontWeight:600,
            display:"flex",alignItems:"center",gap:5,whiteSpace:"nowrap"}}>
          {aiLoading ? "⏳ Fetching…" : "Fetch Latest via AI"}
        </button>
      </div>

      {aiError && (
        <div style={{padding:"8px 12px",background:`${SC.red}15`,border:`1px solid ${SC.red}44`,
          borderRadius:5,fontSize:10,color:SC.red,fontFamily:"'IBM Plex Mono',monospace"}}>
          {aiError}
        </div>
      )}

      {/* Component count */}
      <div style={{fontSize:10,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace"}}>
        {filtered.length} {CAT_LABELS[cat].toLowerCase()} — {DB[cat]?.length||0} curated
        {aiComponents.filter(c=>c.category===cat).length>0 && ` + ${aiComponents.filter(c=>c.category===cat).length} AI-fetched`}
        {search && ` (filtered)`}
      </div>

      {/* Cards grid */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:10}}>
        {filtered.map(comp=>{
          const isExpanded = expandedId === comp.id;
          const isApplied  = applied === comp.id;
          const isAI = !DB[cat]?.find(c=>c.id===comp.id);
          return (
            <div key={comp.id}
              style={{background:SC.panel,border:`1px solid ${isApplied?SC.green:SC.border}`,
                borderRadius:8,overflow:"hidden",
                boxShadow:isApplied?`0 0 12px ${SC.green}33`:"none",
                transition:"border-color 0.3s,box-shadow 0.3s"}}>

              {/* Card header */}
              <div style={{padding:"10px 12px",borderBottom:`1px solid ${SC.border}`,
                display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                    <span style={{fontSize:12,fontWeight:700,color:SC.text,fontFamily:"'IBM Plex Sans',system-ui,sans-serif"}}>{comp.name}</span>
                    {comp.badge && (
                      <span style={{fontSize:8,padding:"1px 6px",borderRadius:10,
                        background:`${badgeColor(comp.badge)}22`,
                        border:`1px solid ${badgeColor(comp.badge)}55`,
                        color:badgeColor(comp.badge),fontFamily:"'IBM Plex Mono',monospace",
                        fontWeight:700,letterSpacing:"0.04em",whiteSpace:"nowrap"}}>
                        {comp.badge}
                      </span>
                    )}
                    {isAI && (
                      <span style={{fontSize:8,padding:"1px 6px",borderRadius:10,
                        background:`${SC.purple}22`,border:`1px solid ${SC.purple}55`,
                        color:SC.purple,fontFamily:"'IBM Plex Mono',monospace",whiteSpace:"nowrap"}}>
                        AI
                      </span>
                    )}
                  </div>
                  <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",marginTop:2}}>
                    {comp.mfr} · {comp.type} · {comp.year}
                  </div>
                </div>
                <button type="button"
                  onClick={()=>setExpandedId(isExpanded?null:comp.id)}
                  style={{background:"transparent",border:"none",cursor:"pointer",
                    fontSize:12,color:SC.muted,flexShrink:0}}>
                  {isExpanded?"▾":"▸"}
                </button>
              </div>

              {/* Spec grid */}
              <div style={{padding:"8px 12px",
                display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:"4px 8px"}}>
                {specPairs(comp).map(([k,v])=>(
                  <div key={k} style={{minWidth:0}}>
                    <div style={{fontSize:9,color:SC.subtle,fontFamily:"'IBM Plex Mono',monospace",
                      textTransform:"uppercase",letterSpacing:"0.06em"}}>{k}</div>
                    <div style={{fontSize:11,fontWeight:700,color:SC.amber,
                      fontFamily:"'IBM Plex Mono',monospace",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{v}</div>
                  </div>
                ))}
              </div>

              {/* Expanded notes */}
              {isExpanded && (
                <div style={{padding:"0 12px 10px",borderTop:`1px solid ${SC.border}33`}}>
                  <div style={{fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",
                    lineHeight:1.7,marginTop:8,marginBottom:8}}>
                    {comp.notes}
                  </div>
                  <a href={comp.url} target="_blank" rel="noopener noreferrer"
                    style={{fontSize:9,color:SC.blue,fontFamily:"'IBM Plex Mono',monospace",textDecoration:"none"}}>
                    {comp.url}
                  </a>
                </div>
              )}

              {/* Action footer */}
              <div style={{padding:"6px 12px 10px",display:"flex",alignItems:"center",gap:6}}>
                <button type="button"
                  onClick={()=>applyComponent(comp)}
                  disabled={!comp.apply}
                  style={{flex:1,padding:"6px 0",
                    background:isApplied?`${SC.green}22`:"transparent",
                    border:`1px solid ${isApplied?SC.green:comp.apply?SC.amber:SC.border}`,
                    borderRadius:4,cursor:comp.apply?"pointer":"default",
                    fontSize:10,color:isApplied?SC.green:comp.apply?SC.amber:SC.dim,
                    fontFamily:"'IBM Plex Sans',system-ui,sans-serif",fontWeight:600,
                    transition:"all 0.2s"}}>
                  {isApplied ? "✓ Applied to design" : comp.apply ? "Apply to design" : (comp.noApply ?? "Apply to design")}
                </button>
                <button type="button"
                  onClick={()=>setExpandedId(isExpanded?null:comp.id)}
                  style={{padding:"6px 10px",background:"transparent",
                    border:`1px solid ${SC.border}`,borderRadius:4,cursor:"pointer",
                    fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Sans',system-ui,sans-serif"}}>
                  {isExpanded?"Less":"Details"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer note */}
      <div style={{padding:"10px 14px",background:`${SC.blue}0a`,border:`1px solid ${SC.blue}22`,
        borderRadius:6,fontSize:10,color:SC.muted,fontFamily:"'IBM Plex Mono',monospace",lineHeight:1.7}}>
        <span style={{color:SC.blue,fontWeight:700}}>ⓘ Sources: </span>
        Specs from official manufacturer datasheets (EMRAX v1.5 2024, H3X Oct 2024, Molicel INR21700P45B-01, MDPI WEVJ 2025),
        except the Joby card, which carries Joby's figures as the trade press reported them (its note gives the source).
        Pack SED estimated at 80% of cell SED (BMS + cooling + structure overhead).
        Click <span style={{color:SC.purple}}>Fetch Latest via AI</span> to query Groq for 2024–2025 additions not yet in the curated database.
        "Apply to design" updates efficiency and battery sliders; re-run sizing automatically.
      </div>
    </div>
  );
}
