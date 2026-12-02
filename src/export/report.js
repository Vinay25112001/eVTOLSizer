import {
  Area,
  Bar,
  Cell,
} from "recharts";
import { SC } from "../lib/theme.js";
import { Panel } from "../ui/primitives.jsx";
import { SCHLEGEL_K2_SI } from "../engine/noise.js";
import { absorptionPerKm, contourDistances, harmonicsAt150, propagationCurve, reportedLevels, NOISE_LIMIT_TEXT, NOISE_MEASURED_TEXT, NOISE_RANGE_TEXT, NOISE_STATUS } from "../lib/noise-view.js";
import { rotorOut, rowText } from "../lib/rotor-out-view.js";
import { checkWord, failedScored, isScored } from "../lib/check-words.js";
import { resultWarnings, uncertaintyStatement, CATEGORIES } from "../lib/warnings.js";
import { appVersionLabel } from "../lib/designfile.js";
import { reportDerivations } from "./report-derivations.js";
import { smText, smBandText, smStatus, wingSpeed, NO_VALUE } from "../lib/wing-borne.js";
import { niceTicks } from "../ui/axis-ticks.js";
import { docModel, sohAt, COST_MODEL_LIMITS } from "../lib/doc-model.js";
import { DOC_CONSTANTS, COST_STATUS, unsourcedConstants } from "../engine/economics/doc-constants.js";

export function generateReport(p, SR, branding={}, useImperial=false, costInputs={}) {
  const fmt = (v, d=3) => (typeof v==="number" && isFinite(v)) ? v.toFixed(d) : "—";
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const now = new Date().toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric"});

  // ── Unit conversion for report display ──────────────────────────────
  const R = useImperial ? {
    mass:  (kg)  => (kg  * 2.20462).toFixed(1), massU:  "lb",
    dist:  (km)  => (km  * 0.539957).toFixed(1),distU:  "nm",
    speed: (ms)  => (ms  * 1.94384).toFixed(1), speedU: "kts", speedK: 1.94384,
    power: (kw)  => (kw  * 1.34102).toFixed(1), powerU: "hp",
    area:  (m2)  => (m2  * 10.7639).toFixed(2), areaU:  "ft²",
    len:   (m)   => (m   * 3.28084).toFixed(2), lenU:   "ft",
    sed:   (v)   => (v   * 0.453592).toFixed(1),sedU:   "Wh/lb",
    wl:    (npm2)=> (npm2* 0.020885).toFixed(2),wlU:    "lb/ft²",
    note:  "(values shown in US customary units)"
  } : {
    mass:  (kg)  => fmt(kg,1),  massU:  "kg",
    dist:  (km)  => fmt(km,1),  distU:  "km",
    speed: (ms)  => fmt(ms,1),  speedU: "m/s", speedK: 1,
    power: (kw)  => fmt(kw,1),  powerU: "kW",
    area:  (m2)  => fmt(m2,2),  areaU:  "m²",
    len:   (m)   => fmt(m,3),   lenU:   "m",
    sed:   (v)   => fmt(v,1),   sedU:   "Wh/kg",
    wl:    (npm2)=> fmt(npm2,1),wlU:    "N/m²",
    note:  "(values shown in SI units)"
  };
  /* The engine scores only the checks with no kind; SR.feasible is the AND over
     them. The cover said "CHECK DESIGN" and the abstract "MARGINAL" for a design
     that fails one: it fails, and the report names what (CHG-036). */
  const failedChecks = failedScored(SR);
  /* Ratios that carry units, in the page's units: section 12 and the abstract printed them in SI on the
     imperial page (CHG-036). Energy per distance is over the MISSION range. */
  const missionKm = SR.missionRange??p.range;
  const ePerDist = useImperial ? fmt(SR.Etot*1000/(missionKm*0.539957),1)+" Wh/nm" : fmt(SR.Etot*1000/missionKm,1)+" Wh/km";
  const pLoad = useImperial ? fmt(SR.Phov*1.34102/(SR.MTOW*2.20462),3)+" hp/lb" : fmt(SR.Phov*1000/SR.MTOW,1)+" W/kg";
  const feasBadge = SR.feasible
    ? `<span class="badge green">✓ All ${SR.checksTotal} scored checks met</span>`
    : `<span class="badge red">✗ Fails ${failedChecks.length} of ${SR.checksTotal} scored checks</span>`;

  // ── Section builder helpers ──────────────────────────────────────────
  const sec = (id, title, content) =>
    `<section id="${id}"><h2>${title}</h2>${content}</section>`;

  const eq = (latex, note="") =>
    `<div class="eq-block"><span class="katex-eq" data-latex="${latex.replace(/"/g,'&quot;')}"></span>${note?`<div class="eq-note">${note}</div>`:""}</div>`;

  const sub = (latex, note="") =>
    `<span class="katex-inline" data-latex="${latex.replace(/"/g,'&quot;')}"></span>${note}`;

  const row = (label, formula, value, unit="") =>
    `<tr><td class="td-label">${label}</td><td class="td-formula">${formula}</td><td class="td-value">${value}</td><td class="td-unit">${unit}</td></tr>`;

  const table = (headers, rows) =>
    `<table class="data-table"><thead><tr>${headers.map(hdr=>`<th>${hdr}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;

  /* One row of section 10. Only a scored check is a pass or a fail; an advisory,
     an omission, a criterion nobody has published and a check that does not
     apply to the layout say so in words (lib/check-words.js, CHG-036). */
  const check = (c) => {
    const word = checkWord(c), info = !isScored(c) || word === "not applicable";
    return `<tr class="${info?"info":c.ok?"ok":"fail"}"><td>${info?word:(c.ok?"✓ ":"✗ ")+word}</td><td>${c.label}</td><td>${c.val}</td></tr>`;
  };

  /* Worked equations from the engine's own trace — see report-derivations.js (CHG-013). */
  const DV = reportDerivations(SR, { eq, sec, row, table, R });

  // ── COVER PAGE ───────────────────────────────────────────────────────
  const bAuthor = branding.authorName || "Vinay Kumar Reddy Sirigireddy";
  const bUniv   = branding.university || "Wright State University";
  const bTitle  = branding.projectTitle || "eVTOL Aircraft Sizing Report";
  const bDate   = branding.date || now;
  const bLogo   = branding.logoUrl || "";

  const cover = `
  <div class="cover-page">
    <div style="position:absolute;top:0;left:0;right:0;height:5px;background:linear-gradient(90deg,#f59e0b,#3b82f6,#14b8a6);"></div>

    ${bLogo ? `<div style="margin-bottom:24px;text-align:center;">
      <img src="${bLogo}" alt="${bUniv} Logo"
        style="height:70px;max-width:260px;object-fit:contain;border-radius:6px;"
        onerror="this.parentElement.style.display='none'">
    </div>` : ""}

    <div class="cover-badge">AEROSPACE DESIGN SUITE — eVTOL SIZER ${appVersionLabel()}</div>
    <div class="cover-title">${bTitle}</div>
    <div class="cover-sub">Parametric Sizing &amp; Performance Analysis — conceptual design (NPR 7150.2D Class E)</div>
    <div class="cover-line"></div>

    <div style="display:flex;gap:32px;width:100%;max-width:760px;margin-bottom:32px;align-items:flex-start;">
      <table class="cover-meta" style="flex:1;">
        <tr><td>Author / Engineer</td><td>${bAuthor}</td></tr>
        <tr><td>Institution</td><td>${bUniv}</td></tr>
        <tr><td>Advisor</td><td>Dr. Darryl K. Ahner</td></tr>
        <tr><td>Method</td><td>NDARC/AFDD-method conceptual sizing</td></tr>
        <tr><td>Algorithm</td><td>eVTOL_Full_Analysis_v2.m — JS Port</td></tr>
        <tr><td>Report Date</td><td>${bDate}</td></tr>
        <tr><td>Generated</td><td>${now}</td></tr>
        <tr><td>Design Status</td><td>${feasBadge}</td></tr>
      </table>
      <div style="min-width:190px;">
        <div style="font-size:7pt;color:#7fa3c8;letter-spacing:0.15em;text-transform:uppercase;margin-bottom:10px;font-family:monospace;border-bottom:1px solid #1e3a5c;padding-bottom:6px;">Key Results ${R.note}</div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">MTOW</span><span style="font-size:8.5pt;color:#f59e0b;font-weight:700;font-family:monospace;">${R.mass(SR.MTOW)} ${R.massU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Empty Weight</span><span style="font-size:8.5pt;color:#f59e0b;font-weight:700;font-family:monospace;">${R.mass(SR.Wempty)} ${R.massU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Battery Mass</span><span style="font-size:8.5pt;color:#f59e0b;font-weight:700;font-family:monospace;">${R.mass(SR.Wbat)} ${R.massU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Hover Power</span><span style="font-size:8.5pt;color:#14b8a6;font-weight:700;font-family:monospace;">${R.power(SR.Phov)} ${R.powerU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Cruise Power</span><span style="font-size:8.5pt;color:#14b8a6;font-weight:700;font-family:monospace;">${R.power(SR.Pcr)} ${R.powerU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Total Energy</span><span style="font-size:8.5pt;color:#3b82f6;font-weight:700;font-family:monospace;">${fmt(SR.Etot,2)} kWh</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Wing Span</span><span style="font-size:8.5pt;color:#22c55e;font-weight:700;font-family:monospace;">${R.len(SR.bWing)} ${R.lenU}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #131f30;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Actual L/D</span><span style="font-size:8.5pt;color:#22c55e;font-weight:700;font-family:monospace;">${fmt(SR.LDact,2)}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span style="font-size:8pt;color:#7fa3c8;font-family:monospace;">Static Margin</span><span style="font-size:8.5pt;color:#22c55e;font-weight:700;font-family:monospace;">${smText(SR.SM_vt)}</span></div>
      </div>
    </div>

    <div class="cover-kpi-grid">
      <div class="kpi"><div class="kpi-val">${R.mass(SR.MTOW)}</div><div class="kpi-lbl">MTOW (${R.massU})</div></div>
      <div class="kpi"><div class="kpi-val">${fmt(SR.Etot,2)}</div><div class="kpi-lbl">Energy (kWh)</div></div>
      <div class="kpi"><div class="kpi-val">${R.power(SR.Phov)}</div><div class="kpi-lbl">Hover Power (${R.powerU})</div></div>
      <div class="kpi"><div class="kpi-val">${R.len(SR.bWing)}</div><div class="kpi-lbl">Wing Span (${R.lenU})</div></div>
      <div class="kpi"><div class="kpi-val">${smText(SR.SM_vt)}</div><div class="kpi-lbl">Static Margin</div></div>
      <div class="kpi"><div class="kpi-val">${fmt(SR.LDact,2)}</div><div class="kpi-lbl">Actual L/D</div></div>
    </div>

    <div style="position:absolute;bottom:22px;left:0;right:0;text-align:center;font-size:7pt;color:#3a5a7a;font-family:monospace;letter-spacing:0.08em;">
      Wright State University &nbsp;·&nbsp; eVTOL Sizer &nbsp;·&nbsp; ${bDate}
    </div>
  </div>`;

  // ── 1. DESIGN INPUTS ─────────────────────────────────────────────────
  const s1 = sec("inputs","1. Design Inputs & Mission Requirements",`
  <p>The following input parameters define the design. Layout: ${SR.configLabel}. ${R.note}</p>
  ${table(["Parameter","Symbol","Value","Unit"],[
    row("Payload","m<sub>pay</sub>",R.mass(p.payload),R.massU),
    row("Design Range","SR",R.dist(p.range),R.distU),
    row("Cruise Speed","V<sub>cr</sub>",R.speed(p.vCruise),R.speedU),
    row("Cruise Altitude"+(DV.B.pe.cruiseAlt!==p.cruiseAlt?" (sizing day)":""),"h<sub>cr</sub>",R.len(DV.B.pe.cruiseAlt??p.cruiseAlt),R.lenU),
    row("Reserve Time","t<sub>res,min</sub>",fmt(SR.reserveMinutesUsed,2),"min"),
    row("Hover Height","h<sub>hov</sub>",R.len(p.hoverHeight),R.lenU),
    row("L/D (design)","(L/D)<sub>des</sub>",p.LD,""),
    ...(!DV.B.hasWing?[]:[row("Wing AR","AR",p.AR,""),
    row("Oswald Efficiency"+(p.eOsw==null?" (computed)":""),"e",p.eOsw??fmt(SR.eOsw,4),""),
    row("Design C<sub>L</sub>"+((p.wingSizedBy??"ws")!=="cl"?" (unused: wing sized by wing loading)":""),"C<sub>L,des</sub>",p.clDesign,""),
    row("Taper Ratio","λ",p.taper,""),
    row("t/c Ratio","(t/c)",p.tc,"")]),
    row("No. of Rotors","N<sub>rot</sub>",p.nPropHover,""),
    row("Rotor Diameter"+(Math.abs(SR.Drotor-p.propDiam)>5e-4?" (solved)":""),"D<sub>rot</sub>",R.len(SR.Drotor),R.lenU),
    row("Hover FOM","η<sub>hov</sub>",p.etaHov,""),
    row("System Efficiency","η<sub>sys</sub>",p.etaSys,""),
    row("Rate of Climb","RoC",R.speed(p.rateOfClimb),R.speedU),
    row("Climb Angle","γ<sub>cl</sub>",p.climbAngle,"°"),
    row("Cell Spec. Energy","SED<sub>cell</sub>",R.sed(p.sedCell),R.sedU),
    row("Battery Efficiency","η<sub>bat</sub>",p.etaBat,""),
    row("Min. SoC","SoC<sub>min</sub>",p.socMin,""),
    row("Empty Weight Frac.","EWF",p.ewf,""),
    row("Fuselage Length","L<sub>fus</sub>",R.len(p.fusLen),R.lenU),
    row("Fuselage Diameter","D<sub>fus</sub>",R.len(p.fusDiam),R.lenU),
    ...DV.tailInputs.map(t=>row(...t)),
  ])}
  `);

  // ── 2. ATMOSPHERE MODEL ──────────────────────────────────────────────
  const s2 = sec("atmo","2. Atmosphere Model (ISA, sizing day)",`${DV.atmo}`);

  // ── 3. WEIGHT SIZING ─────────────────────────────────────────────────
  const s3 = sec("weight","3. Weight & Energy Sizing (Iterative)",`
  <p>The MTOW is found by simultaneously converging the weight and energy fractions using a nested iterative scheme. The battery mass fraction is:</p>
  ${eq("f_{bat} = \\frac{g_0 \\cdot R_{total}}{(L/D)\\,\\eta_{sys}\\,\\text{SED}_{cell}\\times 3600}","Battery mass fraction (range-energy method)")}
  ${eq("W_E = \\frac{E_{total}\\times 1000}{(1-\\text{SoC}_{min})\\,\\text{SED}_{eff}\\,\\eta_{bat}},\\quad W_P = \\frac{P_{hov}}{SP_{bat}},\\quad W_{bat}=\\max(W_E,\\,W_P)","Dual-constraint battery: energy limit + power limit (actual sizing method)")}
  ${eq("\\text{MTOW} = m_{pay} + f_{EW}\\cdot\\text{MTOW} + W_{bat}","Weight closure equation (solved iteratively)")}
  ${table(["Quantity","Symbol","Value","Unit"],[
    row("MTOW (initial)","MTOW<sub>1</sub>",R.mass(SR.MTOW1),R.massU),
    row("MTOW (converged)","MTOW",R.mass(SR.MTOW),R.massU),
    row("Empty Weight","W<sub>e</sub>",R.mass(SR.Wempty),R.massU),
    row("Battery Mass","W<sub>bat</sub>",R.mass(SR.Wbat),R.massU),
    row("Payload","m<sub>pay</sub>",R.mass(p.payload),R.massU),
    row("Battery Mass Fraction","W<sub>bat</sub>/MTOW",fmt(SR.Wbat/SR.MTOW*100,1),"%"),
  ])}
  `);

  // ── 4. MISSION ENERGY ────────────────────────────────────────────────
  const s4 = sec("energy","4. Mission Energy Breakdown",`
  <p>The mission is divided into six phases: Takeoff (hover), Climb, Cruise, Descent, Landing (hover), and Reserve.</p>
  ${eq("E_{total} = E_{TO}+E_{cl}+E_{cr}+E_{dc}+E_{ld}+E_{res} = "+fmt(SR.Etot,3)+"\\text{ kWh}","Total mission energy")}
  ${eq("P_{hov} = \\kappa_{coax}\\,\\kappa_{twin}\\,\\frac{T_{hov}}{\\eta_{hov}}\\sqrt{\\frac{T_{hov}}{2\\,\\rho_{hov}\\,N_{rot}\\,A_{disk}}} = "+fmt(SR.Phov,2)+"\\text{ kW}","Hover power (actuator disk): T<sub>hov</sub> = W/(1−k<sub>DL</sub>) includes download; ρ<sub>hov</sub> at the hover condition — worked in D2")}
  ${eq("P_{cr} = \\frac{W\\,g_0\\,V_{cr}}{\\eta_{cr}\\,(L/D)_{cr}} = "+fmt(SR.Pcr,2)+"\\text{ kW}","Cruise power at the computed L/D (not the target input); η<sub>cr</sub> = η<sub>sys</sub> with a wing, the rotor-borne efficiency without")}
  ${table(["Phase",`Power (${R.powerU})`,"Time (s)","Energy (kWh)"],[
    row("Takeoff (Hover)","P<sub>hov</sub> = "+R.power(SR.Phov),fmt(SR.tto,0),fmt(SR.Eto,3)),
    row("Climb","P<sub>cl</sub> = "+R.power(SR.Pcl),fmt(SR.tcl,0),fmt(SR.Ecl,3)),
    row("Cruise","P<sub>cr</sub> = "+R.power(SR.Pcr),fmt(SR.tcr,0),fmt(SR.Ecr,3)),
    row("Descent","P<sub>dc</sub> = "+R.power(SR.Pdc),fmt(SR.tdc,0),fmt(SR.Edc,3)),
    row("Landing (Hover)","P<sub>hov</sub> = "+R.power(SR.Phov),fmt(SR.tld,0),fmt(SR.Eld,3)),
    row("Reserve","P<sub>res</sub> = "+R.power(SR.Pres),fmt(SR.tres,0),fmt(SR.Eres,3)),
    row("<strong>Total</strong>","","<strong>"+fmt(SR.Tend,0)+" s</strong>","<strong>"+fmt(SR.Etot,3)+"</strong>"),
  ])}
  `);

  // ── 5. WING AERODYNAMICS ─────────────────────────────────────────────
  const s5 = sec("wing","5. Wing Design & Aerodynamics",!DV.B.hasWing ? `<p>Rotor-borne layout: no wing is sized. Cruise uses the rotor-borne L/D = ${fmt(SR.LDact,2)} (engine/configuration.js).</p>` : `
  <p>Wing area follows the engine's sizing rule (below); planform from the aspect ratio and taper the engine used.</p>
  ${DV.wingArea}
  ${eq("b_w = \\sqrt{AR\\cdot S_w} = \\sqrt{"+DV.B.pe.AR+"\\times"+fmt(SR.Swing,2)+"} = "+fmt(SR.bWing,2)+"\\text{ m}","Wing span")}
  ${eq("C_r = \\frac{2S_w}{b_w(1+\\lambda)} = "+fmt(SR.Cr_,3)+"\\text{ m}, \\quad C_t = \\lambda\\,C_r = "+fmt(SR.Ct_,3)+"\\text{ m}","Root and tip chord (taper λ = "+DV.B.pe.taper+")")}
  ${eq("\\bar{c} = \\frac{2}{3}C_r\\frac{1+\\lambda+\\lambda^2}{1+\\lambda} = "+fmt(SR.MAC,3)+"\\text{ m}","Mean aerodynamic chord (MAC)")}
  ${eq("\\Lambda_{LE} = \\arctan\\!\\left(\\frac{C_r - C_t}{b_w/2}\\right) = \\arctan\\!\\left(\\frac{"+fmt(SR.Cr_,3)+"-"+fmt(SR.Ct_,3)+"}{"+fmt(SR.bWing/2,3)+"}\\right) = "+fmt(SR.sweep,2)+"^\\circ","Leading edge sweep (semi-span denominator)")}
  ${eq("C_{D_0,total} = "+fmt(SR.CD0tot,5)+", \\quad C_{D_i} = \\frac{C_{L,cr}^2}{\\pi\\,AR\\,e} = "+fmt(SR.CDi,5),"Parasitic and induced drag coefficients")}
  ${eq("(L/D)_{actual} = \\frac{C_{L,cr}}{C_{D_0}+C_{D_i}} = "+fmt(SR.LDact,2),"Actual cruise lift-to-drag ratio")}
  ${table(["Parameter","Symbol","Value","Unit"],[
    row("Wing Area","S<sub>w</sub>",R.area(SR.Swing),R.areaU),
    row("Wing Span","b<sub>w</sub>",R.len(SR.bWing),R.lenU),
    row("Root Chord","C<sub>r</sub>",R.len(SR.Cr_),R.lenU),
    row("Tip Chord","C<sub>t</sub>",R.len(SR.Ct_),R.lenU),
    row("MAC","c̄",R.len(SR.MAC),R.lenU),
    row("y<sub>MAC</sub>","ȳ<sub>MAC</sub>",R.len(SR.Ymac),R.lenU),
    row("LE Sweep","Λ<sub>LE</sub>",fmt(SR.sweep,2),"°"),
    row("Wing Loading","W/S",R.wl(SR.WL),R.wlU),
    row("Re (MAC)","Re",fmt(SR.Re_,0),""),
    row("Selected Airfoil","—",SR.selAF?.name||"—",""),
    row("Actual L/D","(L/D)<sub>act</sub>",fmt(SR.LDact,2),""),
    row("C<sub>D0</sub> total","C<sub>D0</sub>",fmt(SR.CD0tot,5),""),
    row("C<sub>Di</sub>","C<sub>Di</sub>",fmt(SR.CDi,5),""),
  ])}
  `);

  // ── 6. PROPULSION ────────────────────────────────────────────────────
  const s6 = sec("prop","6. Hover Propulsion Sizing",`
  <p>Rotor diameter and tip speed are design inputs (a solved diameter where the layout asks for one); hover power follows from actuator-disk theory with η<sub>hov</sub> = ${fmt(DV.B.pe.etaHov,3)}, the hover thrust including download, and the hover density (D2, D7).</p>
  ${eq("T_{hov,rotor} = \\frac{T_{hov}}{N_{rot}} = \\frac{"+fmt(DV.B.d.T_hov,1)+"}{"+DV.B.N+"} = "+fmt(DV.B.d.T_hov/DV.B.N,1)+"\\text{ N}","Hover thrust per rotor, including download")}
  ${eq("A_{disk} = \\pi\\left(\\frac{D}{2}\\right)^2 = \\pi\\left(\\frac{"+fmt(DV.B.d.Deff,4)+"}{2}\\right)^2 = "+fmt(Math.PI*(DV.B.d.Deff/2)**2,4)+"\\text{ m}^2","Disk area per rotor")}
  ${eq("n = \\frac{60\\,V_{tip}}{2\\pi R} = \\frac{60\\times "+fmt(DV.noise.Vt,2)+"}{2\\pi\\times "+fmt(DV.B.d.Deff/2,4)+"} = "+fmt(SR.RPM,0)+"\\text{ rpm}","Rotational speed from the tip speed")}
  ${table(["Parameter","Symbol","Value","Unit"],[
    row("Hover Power (total)","P<sub>hov</sub>",R.power(SR.Phov),R.powerU),
    row("Power per Rotor","P<sub>rotor</sub>",R.power(SR.Phov/p.nPropHover),R.powerU),
    row("Rotor Diameter","D<sub>rot</sub>",R.len(SR.Drotor),R.lenU),
    row("Disk Loading (installed T/W)","DL<sub>inst</sub>",R.wl(SR.DLrotor),R.wlU),
    row("Disk Loading (hover)","DL<sub>hov</sub>",R.wl(SR.DL_hover_Nm2),R.wlU),
    row("Power Loading","PL",fmt(SR.PLrotor,1),"N/kW"),
    row("Tip Speed","V<sub>tip</sub>",R.speed(SR.TipSpd),R.speedU),
    row("Tip Mach","M<sub>tip</sub>",fmt(SR.TipMach,4),""),
    row("RPM","n",fmt(SR.RPM,0),"rpm"),
    row("No. of Blades","N<sub>bl</sub>",SR.Nbld,""),
    row("Blade Chord","c<sub>bl</sub>",R.len(SR.ChordBl),R.lenU),
    row("Motor Power","P<sub>mot</sub>",R.power(SR.PmotKW),R.powerU),
    row("Peak Power","P<sub>peak</sub>",R.power(SR.PpeakKW),R.powerU),
  ])}
  `);

  // ── 7. BATTERY ───────────────────────────────────────────────────────
  const s7 = sec("battery","7. Battery System Sizing",`
  ${DV.battEqs}
  ${eq("\\text{SED}_{pack} = \\frac{1000\\,E_{arch}}{W_{bat}} = "+fmt(SR.SEDpack,1)+"\\text{ Wh/kg}","Pack-level specific energy density")}
  ${eq("N_{series} = \\operatorname{round}\\!\\left(\\frac{V_{pack}}{V_{cell}}\\right) = \\operatorname{round}\\!\\left(\\frac{800}{3.6}\\right) = "+SR.Nseries,"Series cell count for 800V pack")}
  ${table(["Parameter","Symbol","Value","Unit"],[
    row("Battery Mass","W<sub>bat</sub>",R.mass(SR.Wbat),R.massU),
    row("Total Energy","E<sub>total</sub>",fmt(SR.Etot,3),"kWh"),
    row("Pack SED","SED<sub>pack</sub>",R.sed(SR.SEDpack),R.sedU),
    row("Pack Voltage","V<sub>pack</sub>",fmt(SR.PackV,0),"V"),
    row("Pack Capacity","Q<sub>pack</sub>",fmt(SR.PackAh,1),"Ah"),
    row("Series Cells","N<sub>s</sub>",SR.Nseries,""),
    row("Parallel Strings","N<sub>p</sub>",SR.Npar,""),
    row("Total Cells","N<sub>cells</sub>",SR.Ncells,""),
    row("C-rate (Hover)","C<sub>hov</sub>",fmt(SR.CrateHov,2),"C"),
    row("C-rate (Cruise)","C<sub>cr</sub>",fmt(SR.CrateCr,2),"C"),
  ])}
  `);

  // ── 8. STABILITY ─────────────────────────────────────────────────────
  const xACwing = fmt(SR.xACwing,3);   // engine value: solved wing station on the effective fuselage (F-R15, CHG-013)
  const s8 = sec("stability","8. Longitudinal Stability",!DV.B.hasWing ? `<p>Rotor-borne layout: there is no wing neutral point or static margin. Hover trim needs the loaded CG (x<sub>CG</sub> = ${fmt(SR.xCGtotal,3)} m) inside the rotor array; that check ("Hover trim: CG inside rotor array") is in section 10.</p>` : `
  <p>The static margin (SM) measures stability: positive SM indicates the neutral point (NP) is aft of the centre of gravity (CG).</p>
  ${eq("x_{CG,total} = \\frac{W_e\\,x_{CG,e}+W_{bat}\\,x_{CG,bat}+m_{pay}\\,x_{CG,pay}}{\\text{MTOW}} = "+fmt(SR.xCGtotal,3)+"\\text{ m from nose}","Total centre of gravity")}
  ${eq("x_{NP} = x_{AC,w} + \\frac{S_h}{S_w}\\,\\frac{a_h}{a_w}\\,\\eta_h\\left(1-\\frac{d\\varepsilon}{d\\alpha}\\right)l_h + \\Delta x_{NP,f} = "+fmt(SR.xNP,3)+"\\text{ m from nose}","Neutral point (stick-fixed), with the tail lift-curve slope ratio and the fuselage shift — worked in D9")}
  ${eq("SM = 100\\,\\frac{x_{NP}-x_{CG}}{\\bar{c}} = 100\\times\\frac{"+fmt(SR.xNP,3)+"-"+fmt(SR.xCGtotal,3)+"}{"+fmt(SR.MAC,3)+"} = "+fmt(SR.SM*100,2)+"\\%\\;\\text{MAC}","Static margin")}
  ${table(["Quantity","Symbol","Value","Unit"],[
    row("Wing AC from nose","x<sub>AC,w</sub>",R.len(SR.xACwing),R.lenU),
    row("Total CG from nose","x<sub>CG</sub>",R.len(SR.xCGtotal),R.lenU),
    row("Neutral Point from nose","x<sub>NP</sub>",R.len(SR.xNP),R.lenU),
    row("Static Margin","SM",fmt(SR.SM*100,2),"%  MAC"),
    row("MAC","c̄",R.len(SR.MAC),R.lenU),
  ])}
  `);

  // ── 9. TAIL ──────────────────────────────────────────────────────────
  const s9 = sec("tail","9. Tail Sizing",DV.tail);

  // ── 10. FEASIBILITY ──────────────────────────────────────────────────
  const s10 = sec("feasibility","10. Feasibility Checks",`
  <p>The engine scores ${SR.checksTotal} of these checks and the design meets ${SR.checksPassed}. Advisories, disclosures about physics the tool leaves out or takes from a default, and criteria nobody has published for this layout are listed and not scored. These are this tool's own checks; meeting them is not a finding of compliance with any regulation.</p>
  <table class="check-table"><thead><tr><th>Result</th><th>Criterion</th><th>Value</th></tr></thead><tbody>
    ${(SR.checks||[]).map(chk=>check(chk)).join("")}
  </tbody></table>
  `);

  // ── V-n DIAGRAM + OEI section ─────────────────────────────────────
  const g0d_vn=9.80665;
  /* FROM THE ENGINE, NOT A LITERAL. This was `nPosLim=3.5`, one of five
     independent copies of the limit load factor in this codebase; the
     exported report therefore showed 3.5 g for every aircraft it ever
     produced, including wingless ones whose rotors cannot pull it.
     SR.nLimit is engine/loadcases.js's answer — worst of the SC-VTOL
     VTOL.2215(f) gust set and the VTOL.2200(f) manoeuvre case, or the
     thrust-borne factor where there is no wing.

     THE GUST ROWS WERE A PRIVATE MODEL TOO, and a wrong one: Kg was
     0.88*AR/(5.3+AR) - the ASPECT RATIO where the mass ratio belongs - with
     CS-23 aeroplane gusts of 15.2 / 7.6 m/s. The rows now list the SC-VTOL
     MOC VTOL.2215(f) cases the engine sizes the structure to, with its Kg. */
  const nPosLim=SR.nLimit,nNegLim=SR.nLimitNeg;
  const vnB=SR.vnBasis||{};
  const gustRows=(vnB.gustLines||[]).map(gl=>
    row(`Gust ${gl.label}`,"n<sub>g</sub>",`${gl.nPos.toFixed(3)} / ${gl.nNeg.toFixed(3)} at ${R.speed(gl.V)} ${R.speedU}`,"g"));
  const out=rotorOut(SR);
  const s_vn = sec("vn-oei","11. V-n Diagram & One Rotor Stopped",`
  <p>Manoeuvring envelope capped at this design's limit manoeuvring load factors, floored per EASA MOC SC-VTOL VTOL.2200(f). Gust load factors are the MOC VTOL.2215(f) set (sharp-edged gust with alleviation factor) that sizes the structure.</p>
  ${table(["Parameter","Symbol","Value","Unit"],[
    ...[["Stall Speed","V<sub>S</sub>",SR.Vstall],["Manoeuvre Speed","V<sub>A</sub>",SR.VA]].map(([n,s,v])=>wingSpeed(v)==null?row(n,s,`${NO_VALUE} (no wing)`,""):row(n,s,R.speed(v),R.speedU)),
    row("Cruise Speed","V<sub>C</sub>",R.speed(p.vCruise),R.speedU),
    row("Dive Speed","V<sub>D</sub>",R.speed(SR.VD),R.speedU),
    row("Manoeuvre Limit (pos.)","n<sub>+man</sub>",(vnB.capPos??nPosLim).toFixed(2),"g"),
    row("Governing Limit (pos.)","n<sub>+lim</sub>",nPosLim.toFixed(2),"g"),
    row("Neg. Limit Load","n<sub>−lim</sub>",nNegLim.toFixed(2),"g"),
    row("Ultimate Pos.","n<sub>+ult</sub>",SR.nUltimate.toFixed(2),"g"),
    row("Load factor basis","—",`${SR.loadFactorBasis} — ${SR.loadGoverningCase}`,""),
    row("Gust Alleviation","K<sub>g</sub>",SR.gustAlleviationKg==null?"—":SR.gustAlleviationKg.toFixed(3),""),
    ...gustRows,
  ])}
  <h3 style="font-size:11pt;font-weight:700;color:#1e3a5f;margin:16px 0 8px">One Rotor Stopped in Hover</h3>
  <p><strong>${out.head}.</strong> ${out.text}</p>
  ${table(["Parameter","Value"],out.rows.length?out.rows.map(r=>`<tr><td>${r.name}</td><td>${rowText(r,v=>R.power(v)+" "+R.powerU,useImperial)}</td></tr>`):["<tr><td>Evaluated</td><td>no, as stated above</td></tr>"])}
  ${out.checks.map(c=>`<p><strong>${c.label}: ${checkWord(c)}.</strong> ${String(c.val).replace(/&/g,"&amp;").replace(/</g,"&lt;")}</p>`).join("")}
  `);

  // ══════════════════════════════════════════════════════════════════════
  //  DETAILED CALCULATION SECTIONS  (D1–D9)
  // ══════════════════════════════════════════════════════════════════════

  // ── D1–D9: written by report-derivations.js from the engine's own trace (CHG-013) ──
  const {sd1,sd2,sd3,sd4,sd5,sd6,sd7,sd8,sd9} = DV;

  const at=(m)=>{const v=Number(R.len(m));return `${v<10?+v.toFixed(1):Math.round(v)} ${R.lenU}`;}, part=(v)=>v==null?"not reported":fmt(v,1)+" dBA";
  // ── D10. NOISE MODEL ─────────────────────────────────────────────────
  const g0d_n=9.80665,T0d_n=288.15,Rgas_n=287.05287,GAM_n=1.4,rhoMSL_n=1.225;
  const aMSL_n=DV.noise.c0;                 // engine/noise.js c0 = sqrt(gamma R (T0 + dISA)); was 288.15 (CHG-013)
  const Mtip_h_n=DV.noise.Mtip;             // engine/noise.js Mtip_h, from the exact tip-speed input
  const DL_hover_n=DV.noise.DL;             // engine/noise.js DL_hover = MTOW g0 / N / (pi R^2), effective radius
  const Kcal_n=((DV.B.pe.noiseKcalBase??12)+5*Math.log10(Math.max(DL_hover_n/500,0.1))+8*(Mtip_h_n/0.58-1)-1.5*(SR.Nbld-6)).toFixed(2);
  const Ccomp_n=(-5*Math.log10(Math.max(1-Mtip_h_n**2,0.01))).toFixed(3);
  const Kdecay_n=Math.max(2,Math.min(7,4-5*(Mtip_h_n-0.58)-1.5*Math.log10(Math.max(DL_hover_n/500,0.1)))).toFixed(2);
  const delta_int_n=(-1.0-0.15*Math.max(0,p.nPropHover-6)).toFixed(2);
  const sd10 = sec("noisecalc","D10. Hover Noise Model",`
  <p><strong>${NOISE_STATUS}</strong> ${NOISE_LIMIT_TEXT} ${NOISE_MEASURED_TEXT}</p>
  <p>${NOISE_RANGE_TEXT} All quantities are at hover equilibrium (T/W = 1.0). The equations are the ones the engine computes.</p>
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 1 — Directivity &amp; Compressibility</h3>
  ${eq("D(\\theta) = |\\sin\\theta| = 1.0 \\quad \\text{(in the rotor plane, }\\theta=90^\\circ\\text{)}","As coded: in the rotor plane, where the thrust term of the cited theory is zero (audit F-88)")}
  ${eq("M_{tip,h} = \\min\\left(\\frac{V_{tip}}{a_{SL}},\\,0.699\\right) = \\min\\left(\\frac{"+DV.noise.Vt.toFixed(2)+"}{"+aMSL_n.toFixed(3)+"},\\,0.699\\right) = "+Mtip_h_n.toFixed(4),"Hover tip Mach; a<sub>SL</sub> = √(γR(T<sub>0</sub>+ΔT<sub>ISA</sub>)) = "+aMSL_n.toFixed(2)+" m/s (noise model)")}
  ${eq("C_{comp} = -5\\log_{10}(1-M_{tip}^2) = "+Ccomp_n+"\\text{ dB}","Compressibility term as coded: half of the 1/√(1 − M²) it is derived from (audit F-88)")}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 2 — Multi-Parameter Calibration K<sub>cal</sub></h3>
  ${eq("K_{cal} = "+(DV.B.pe.noiseKcalBase??12)+" + 5\\log_{10}\\!\\left(\\frac{DL}{500}\\right) + 8\\!\\left(\\frac{M_{tip}}{0.58}-1\\right) - 1.5(B-6) = "+Kcal_n+"\\text{ dB}","This tool’s own constants; the data they were fitted to is not held")}
  ${table(["Parameter","Value","Unit","Note"],[
    row("Hover DL",R.wl(DL_hover_n),R.wlU,"T/W=1.0 equilibrium"),
    row("Tip speed",R.speed(SR.TipSpd),R.speedU,"input, or the layout’s default"),
    row("Blade count B",String(SR.Nbld),"—","input, or the layout’s default"),
    row("K<sub>cal</sub>",Kcal_n,"dB","Multi-param (DL,Mtip,B)"),
    row("C<sub>comp</sub>",Ccomp_n,"dB","Tip Mach"),
    row("K<sub>decay</sub> α",Kdecay_n,"dB/harm","Adaptive (Mtip,DL)"),
    row("ΔInt",delta_int_n,"dB","Fixed rotor-interaction term"),
  ])}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 3 — Tonal SPL Fundamental</h3>
  ${eq("p_{rms} = \\frac{D\\cdot B\\cdot\\Omega\\cdot T_r}{4\\pi r_0 \\rho c_0^2 \\sqrt{2}}\\cdot J_1\\!\\left(\\frac{B\\Omega R_{eff}}{c_0}\\right) \\quad\\Rightarrow\\quad SPL_1 = 20\\log_{10}\\!\\left(\\frac{p_{rms}}{20\\,\\mu\\text{Pa}}\\right)+K_{cal}+C_{comp}","As coded, with J₁ and R_eff = 0.8R. Not Gutin’s equation, and not a pressure in its units (audit F-88)")}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 4 — Harmonic Series (n=1…10, A-weighted)</h3>
  ${eq("SPL_n = SPL_1 - \\alpha(n-1) \\quad\\text{dBA}_n = SPL_n + A(f_n)","A fixed step of α per harmonic; each A-weighted at its own frequency (IEC 61672)")}
  ${table(["n","f_n (Hz)",`Level at ${at(1)}, all rotors (dBA)`,`Level at ${at(150)} (dBA)`],[
    ...harmonicsAt150(SR).map((h,i)=>`<tr><td>${h.harmonic}</td><td>${h.freq}</td><td>${SR.bpfHarmonics[i].SPL}</td><td>${h.dBA}</td></tr>`)
  ])}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 5 — Broadband</h3>
  ${eq("\\text{dBA}_{BB} = \\text{dBA}_{tonal} - 8 + 50\\log_{10}\\!\\left(\\frac{M_{tip}}{0.58}\\right) - 2\\log_{10}\\!\\left(\\frac{Re_{tip}}{1.5\\times10^6}\\right)","As coded: an offset from the tonal level (audit F-88); = "+part(SR.noiseComponents?.broadband)+", tonal "+part(SR.noiseComponents?.tonal)+", one rotor at "+at(1))}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 5b — Vortex-shedding noise</h3>
  ${eq("SPL_{vortex} = 20\\log_{10}\\!\\left(k_2\\,\\frac{0.7\\,V_{tip}}{152.4}\\sqrt{\\frac{T_r}{\\sigma}\\,DL}\\right)+20\\log_{10}152.4,\\quad k_2="+SCHLEGEL_K2_SI.toFixed(6),"As coded; the SI value of the published constant is 0.42589 and its expression has 1/ρ and the whole tip speed (audit F-87). A-weighted at the shedding frequency: "+part(SR.noiseComponents?.vortex))}
  ${eq("\\text{Total}_{single} = 10\\log_{10}\\!\\left(10^{\\text{dBA}_{tonal}/10}+10^{\\text{dBA}_{BB}/10}+10^{\\text{dBA}_{vortex}/10}\\right)","Energy sum, one rotor at "+at(1)+": "+part(SR.noiseComponents?.singleRotor))}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Step 6 — Multi-Rotor + Propagation</h3>
  ${eq("\\text{dBA}_{multi} = \\text{dBA}_{single}+10\\log_{10}(N_{rot})+\\Delta_{int} = "+fmt(SR.dBA_1m,1)+"\\text{ dBA at }1\\text{ m}","Incoherent sum and the interaction term; inside the rotor disc, a reference for the distance law")}
  ${eq("\\text{dBA}(r) = \\text{dBA}_{1m} - 20\\log_{10}(r) - \\alpha_{atm}\\cdot r + \\Delta_{Gr}","r in metres; α<sub>atm</sub> = 1.5 + 0.5 log₁₀(3.5 BPF/100) = "+absorptionPerKm(SR).toFixed(2)+" dB/km for every frequency, Δ<sub>Gr</sub> = 2.5 dB beyond 10 m. Not the formula of ISO 9613-1")}
  ${table(["Distance from the source","Level"],[
    ...reportedLevels(SR).map(q=>`<tr><td>${at(q.r)}</td><td>${fmt(q.dBA,1)} dBA</td></tr>`),
    ...contourDistances(SR).map(q=>`<tr><td>${at(q.r)}</td><td>${q.dBA} dBA contour</td></tr>`),
  ])}
  `);

  // ── D11. DIRECT OPERATING COST — the Cost tab's model (src/lib/doc-model.js) with the tab's settings (CHG-037) ──
  /* This appendix used to recompute the model from its own literals: it ignored the tab's four settings, and its
     "$/km" column divided by the input range while its total row divided by nm on the imperial page. */
  const DM = docModel(SR, p, costInputs);
  const dU = useImperial ? "nm" : "km", dK = useImperial ? 0.539957 : 1;
  const perD = (usd) => usd / (DM.distanceKm * dK);
  const KD = DOC_CONSTANTS, kN = Object.keys(KD).length, lN = Object.keys(COST_MODEL_LIMITS).length;
  const noSrcN = unsourcedConstants().length + lN;
  const docSourceText = noSrcN === kN + lN ? `none of the cost model's ${kN} constants and ${lN} limits has a source` : `${noSrcN} of the cost model's ${kN} constants and ${lN} limits have no source`;
  const usd = (v, d=2) => "$" + fmt(v, d);
  const LM = COST_MODEL_LIMITS, unitOf = (u) => (u === "-" ? "" : " " + esc(u));
  /* The Cost tab says a turboelectric's cost is not this aircraft's; the report says so too, and its abstract quotes no figure. */
  const notThisAircraft = SR.powertrain === "turboelectric";
  const sd11 = sec("costcalc","D11. Direct Operating Cost (DOC) Model",`
  <p>The Cost tab's model on this design, with the tab's settings when the report was made. It is an ordered set of assumptions: ${docSourceText} (listed at the end of this appendix), and nothing in it is checked against an operator's costs. Per-distance figures are over the mission range, ${R.dist(DM.distanceKm)} ${R.distU}.</p>
  ${notThisAircraft ? `<p><strong>Not a cost for this aircraft.</strong> The model prices electricity and battery cycling. The design is turboelectric: it burns ${fmt(SR.fuelBurnKg,1)} kg of fuel per mission, and neither a fuel price nor turboshaft maintenance is modelled. The figures below describe a battery aircraft of the same size, not this one.</p>` : ""}
  ${table(["Parameter","Formula / Source","Value","Unit"],[
    row("Flight duration T<sub>end</sub>","Mission sizing",fmt(SR.Tend/60,2),"min"),
    row("Flights per day","Cost tab setting",String(DM.inputs.flightsPerDay),""),
    row("Flights per year",`${DM.inputs.flightsPerDay}/day × ${DM.daysPerYear} days/yr (assumed)`,String(DM.flightsPerYear),""),
    row("Flight hours per year","Booz Allen Hamilton (2018) assumed 1,000–2,000",fmt(DM.flightHoursPerYear,0),"h"),
    row("Electricity price","Cost tab setting",fmt(DM.inputs.elecRate,2),"$/kWh"),
    row("Cell price",`Cost tab setting, at ${KD.cellCostRefSED.value} Wh/kg`,fmt(DM.inputs.cellKwh,0),"$/kWh"),
    row("Motor price","Cost tab setting",fmt(DM.inputs.motorPerKw,0),"$/kW"),
    row("Hover C-rate",SR.CrateHov ? "P<sub>hov</sub>/(V<sub>pack</sub>×Q<sub>pack</sub>)" : `the result has none; taken as ${LM.cRateFallback.value} C (a limit inside the model)`,fmt(DM.cRate,2),"C"),
    row("η<sub>charger</sub>",`${KD.chargerEtaBase.value} − ${KD.chargerEtaCrateSlope.value}×C, not below ${KD.chargerEtaFloor.value} (assumed)`,DM.etaCharger.toFixed(3),""),
    row("Seats",`payload ÷ occupant mass, floored`,String(DM.nSeats),""),
  ])}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Energy Cost</h3>
  ${eq("E_{grid} = \\frac{E_{tot}}{\\eta_{charger}} = \\frac{"+fmt(SR.Etot,2)+"}{"+DM.etaCharger.toFixed(3)+"} = "+DM.gridKwh.toFixed(2)+"\\text{ kWh}","E<sub>tot</sub> is the result's total energy, reserve included; only the charger's loss is added")}
  ${eq("C_{energy} = E_{grid}\\times\\$"+fmt(DM.inputs.elecRate,2)+"/\\text{kWh} = \\$"+DM.energy.toFixed(2)+"/\\text{flight}","")}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Battery Replacement</h3>
  ${eq("\\$/\\text{kWh}_{pack} = (\\$"+DM.cellCostPerKwh.toFixed(0)+"_{cell}+\\$"+KD.packOverheadPerKwh.value+"_{overhead})\\times "+KD.certFactor.value+"_{cert} = \\$"+DM.packCostPerKwh.toFixed(0)+"/\\text{kWh}","cell price × ("+KD.cellCostRefSED.value+"/SED)^"+KD.cellCostSEDExponent.value+"; all three terms assumed")}
  ${eq("N_{eff} = "+KD.batteryCyclesRated.value+"\\times(0.5/DoD)^{"+DM.dodExponent+"}\\times\\max("+LM.cRateFactorFloor.value+",("+KD.cRateRefForCycleLife.value+"/C)^{"+KD.cRatePenaltyExponent.value+"}) = "+DM.cycles+"\\text{ cycles}","DoD = "+fmt(100*DM.dod,1)+" %, capped at "+fmt(100*LM.dodCap.value,0)+" %; at most "+fmt(LM.cyclesCap.value,0)+" cycles; assumed")}
  ${eq("C_{battery} = \\frac{"+fmt(SR.PackkWh,2)+"\\times\\$"+DM.packCostPerKwh.toFixed(0)+"}{"+DM.cycles+"} = \\$"+DM.battery.toFixed(2)+"/\\text{flight}","")}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Maintenance</h3>
  ${eq("MMH/FH = "+KD.mmhBase.value+"+"+KD.mmhPerExtraMotor.value+"(N_{mot}-4)+"+KD.mmhHoverPenalty.value+" f_{hover} = "+DM.mmh.toFixed(2)+"\\text{ MMH/FH}","the base sits inside Booz Allen Hamilton's 0.25–1 MMH/FH range (2018) but is not taken from it")}
  ${eq("C_{maint} = \\$"+KD.scheduledMxAnnual.value+"/yr\\div N_{flights} + (MMH\\times\\$"+KD.labourRatePerHour.value+"+\\$"+KD.partsCostPerFH.value+")\\times t_{hr} + \\text{MTBF term} = \\$"+DM.maintenance.toFixed(2)+"/\\text{flight}","")}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">DOC Summary</h3>
  ${table(["Cost Component","$/flight",`$/${dU}`,"% of DOC"],[
    ...DM.parts.map(x=>`<tr><td>${x.name}</td><td class="td-value">${fmt(x.perFlight,2)}</td><td class="td-value">${fmt(perD(x.perFlight),3)}</td><td class="td-value">${fmt(x.perFlight/DM.total*100,1)}%</td></tr>`),
    `<tr style="font-weight:700;background:#dbeafe"><td><b>Total DOC</b></td><td class="td-value"><b>${usd(DM.total)}</b></td><td class="td-value"><b>${usd(perD(DM.total))}/${dU}</b></td><td class="td-value">100%</td></tr>`,
  ])}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">Revenue</h3>
  ${table(["Quantity","Formula / Source","Value","Unit"],[
    row("Fare","assumed",usd(DM.fare/dK),`per passenger-${dU}`),
    row("Load factor","assumed; Booz Allen Hamilton (2018) assumed 50–80 %",fmt(100*DM.loadFactor,0),"%"),
    row("Revenue per flight","fare × distance × seats × load factor",usd(DM.revenue,0),""),
    row("Break-even load factor","DOC ÷ (fare × distance × seats)",fmt(100*DM.breakEvenLF,1),"%"),
  ])}
  <h3 style="font-size:10.5pt;font-weight:700;margin:10px 0 4px">The constants and limits</h3>
  <table class="data-table"><thead><tr><th>Constant</th><th>Value</th><th>Status</th><th>Source or remark</th></tr></thead><tbody>${
    Object.entries(KD).map(([k,c])=>`<tr><td>${k}</td><td class="td-value">${c.value}${unitOf(c.unit)}</td><td>${c.status}</td><td>${esc(c.source)}</td></tr>`).join("")
  }${
    Object.entries(COST_MODEL_LIMITS).map(([k,c])=>`<tr><td>${k}</td><td class="td-value">${c.value}${unitOf(c.unit)}</td><td>unsourced</td><td>${esc(c.text)}; a limit inside the model</td></tr>`).join("")
  }</tbody></table>
  <p>Values are in the units the model computes in. Status "unsourced": ${esc(COST_STATUS.unsourced)}.</p>
  `);

  // ── D12. ROTOR MOMENTUM-THEORY CHECK — written by report-derivations.js (CHG-013) ──
  const sd12 = DV.sd12;

  // ── FULL HTML PAGE — A4 Professional Report ─────────────────────────

  // ── Figure helper ────────────────────────────────────────────────────
  const fig=(num,caption,svgContent)=>
    `<figure class="report-figure" id="fig${num}"><div class="fig-inner">${svgContent}</div><figcaption><strong>Figure ${num}.</strong> ${caption}</figcaption></figure>`;

  // ── SVG Figure 1: Mission Power Timeline ─────────────────────────────
  const phases_f=[
    {lbl:"Takeoff", P:SR.Phov, t:SR.tto,  col:"#f59e0b"},
    {lbl:"Climb",   P:SR.Pcl,  t:SR.tcl,  col:"#3b82f6"},
    {lbl:"Cruise",  P:SR.Pcr,  t:SR.tcr,  col:"#14b8a6"},
    {lbl:"Descent", P:SR.Pdc,  t:SR.tdc,  col:"#8b5cf6"},
    {lbl:"Landing", P:SR.Phov, t:SR.tld,  col:"#f97316"},
    {lbl:"Reserve", P:SR.Pres, t:SR.tres, col:"#ef4444"},
  ];
  const maxP_f=Math.max(...phases_f.map(ph=>ph.P),1);
  const totalT_f=phases_f.reduce((s,ph)=>s+(ph.t||0),0)||1;
  const cW_f=440,cH_f=120,pL_f=48,pT_f=18,pB_f=38;
  let xCur_f=0;
  const pBars_f=phases_f.map(ph=>{
    const w=cW_f*(ph.t/totalT_f), h=cH_f*(ph.P/maxP_f);
    const x=pL_f+xCur_f, y=pT_f+cH_f-h; xCur_f+=w;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1,w-1).toFixed(1)}" height="${h.toFixed(1)}" fill="${ph.col}" opacity="0.85"/>
            <text x="${(x+w/2).toFixed(1)}" y="${(pT_f+cH_f+13).toFixed(1)}" text-anchor="middle" font-size="7" fill="#374151" font-family="Arial,sans-serif">${ph.lbl}</text>
            ${h>14?`<text x="${(x+w/2).toFixed(1)}" y="${(y+h/2+3).toFixed(1)}" text-anchor="middle" font-size="7.5" fill="#fff" font-weight="bold" font-family="Arial,sans-serif">${ph.P.toFixed(0)}</text>`:''}`;
  });
  const yT_f=[0,0.25,0.5,0.75,1].map(t=>{const y=pT_f+cH_f*(1-t);const v=(maxP_f*t).toFixed(0);return `<line x1="${pL_f}" y1="${y.toFixed(1)}" x2="${(pL_f+cW_f).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${(pL_f-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${v}</text>`;});
  const svg_fig1=`<svg viewBox="0 0 500 176" width="500" height="176" xmlns="http://www.w3.org/2000/svg">${yT_f.join('')}${pBars_f.join('')}<line x1="${pL_f}" y1="${pT_f}" x2="${pL_f}" y2="${(pT_f+cH_f).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_f}" y1="${(pT_f+cH_f).toFixed(1)}" x2="${(pL_f+cW_f).toFixed(1)}" y2="${(pT_f+cH_f).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="12" y="${(pT_f+cH_f/2).toFixed(0)}" text-anchor="middle" font-size="7.5" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_f+cH_f/2).toFixed(0)})">Power (${R.powerU})</text></svg>`;

  // ── SVG Figure 2: Weight Breakdown ───────────────────────────────────
  const wSegs_f=[{lbl:"Payload",val:p.payload,col:"#16a34a"},{lbl:"Empty Weight",val:SR.Wempty,col:"#1e40af"},{lbl:"Battery",val:SR.Wbat,col:"#f59e0b"}];
  const Wtot_f=SR.MTOW||1; let xW_f=10;
  const wBars_f=wSegs_f.map(s=>{const w=460*(s.val/Wtot_f);const b=`<rect x="${xW_f.toFixed(1)}" y="14" width="${Math.max(1,w).toFixed(1)}" height="30" fill="${s.col}" opacity="0.9"/>${w>35?`<text x="${(xW_f+w/2).toFixed(1)}" y="32" text-anchor="middle" font-size="8" fill="#fff" font-weight="bold" font-family="Arial,sans-serif">${s.lbl}</text>`:''}${w>45?`<text x="${(xW_f+w/2).toFixed(1)}" y="55" text-anchor="middle" font-size="7.5" fill="#374151" font-family="Arial,sans-serif">${R.mass(s.val)} ${R.massU} (${(s.val/Wtot_f*100).toFixed(1)}%)</text>`:''}`;xW_f+=w;return b;});
  const svg_fig2=`<svg viewBox="0 0 480 68" width="480" height="68" xmlns="http://www.w3.org/2000/svg">${wBars_f.join('')}<rect x="10" y="14" width="460" height="30" fill="none" stroke="#374151" stroke-width="0.75"/></svg>`;

  // ── SVG Figure 3: Energy Breakdown ───────────────────────────────────
  const eSegs_f=[{lbl:"T/O",val:SR.Eto,col:"#f59e0b"},{lbl:"Climb",val:SR.Ecl,col:"#3b82f6"},{lbl:"Cruise",val:SR.Ecr,col:"#14b8a6"},{lbl:"Desc",val:SR.Edc,col:"#8b5cf6"},{lbl:"Land",val:SR.Eld,col:"#f97316"},{lbl:"Reserve",val:SR.Eres,col:"#ef4444"}];
  const Etot_f2=SR.Etot||1; let xE_f=10;
  const eBars_f=eSegs_f.map(s=>{const w=460*(s.val/Etot_f2);const b=`<rect x="${xE_f.toFixed(1)}" y="14" width="${Math.max(1,w).toFixed(1)}" height="30" fill="${s.col}" opacity="0.85"/>${w>28?`<text x="${(xE_f+w/2).toFixed(1)}" y="32" text-anchor="middle" font-size="7.5" fill="#fff" font-weight="bold" font-family="Arial,sans-serif">${s.lbl}</text>`:''}${w>38?`<text x="${(xE_f+w/2).toFixed(1)}" y="56" text-anchor="middle" font-size="7" fill="#374151" font-family="Arial,sans-serif">${s.val.toFixed(1)} kWh</text>`:''}`;xE_f+=Math.max(1,w);return b;});
  const svg_fig3=`<svg viewBox="0 0 480 66" width="480" height="66" xmlns="http://www.w3.org/2000/svg">${eBars_f.join('')}<rect x="10" y="14" width="460" height="30" fill="none" stroke="#374151" stroke-width="0.75"/></svg>`;

  // ── SVG Figure 4: Drag Polar ──────────────────────────────────────────
  const pPts_f=(SR.polarData||[]).filter(d=>d.CL>=0&&d.CL<=1.6&&d.CD>0&&d.CD<0.3);  // the aircraft polar (CHG-017): CD reaches ~0.13 at CLmax
  const maxCD_f=pPts_f.length?Math.max(...pPts_f.map(d=>d.CD)):0.08;
  const cW_p=400,cH_p=140,pL_p=45,pT_p=15,pB_p=32,pR_p=15;
  const px_f=(cd)=>pL_p+cW_p*(cd/Math.max(maxCD_f,0.001));
  const py_f=(cl)=>pT_p+cH_p*(1-cl/1.6);
  const polLine=pPts_f.map(d=>`${px_f(d.CD).toFixed(1)},${py_f(d.CL).toFixed(1)}`).join(' ');
  const hasDP_f=Number.isFinite(SR.CDtot)&&Number.isFinite(SR.CLcruise), dp_x_f=px_f(SR.CDtot||0), dp_y_f=py_f(SR.CLcruise||0);  // the sizing's cruise point, on the curve (was the legacy clDesign input)
  const xT_p=Array.from({length:16},(_,i)=>i*(maxCD_f>0.1?0.04:0.02)).filter(v=>v<=maxCD_f+1e-9).map(v=>{const x=px_f(v);return `<line x1="${x.toFixed(1)}" y1="${pT_p}" x2="${x.toFixed(1)}" y2="${(pT_p+cH_p).toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${x.toFixed(1)}" y="${(pT_p+cH_p+11).toFixed(1)}" text-anchor="middle" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${v.toFixed(2)}</text>`;});
  const yT_p=[0,0.4,0.8,1.2,1.6].map(v=>{const y=py_f(v);return `<line x1="${pL_p}" y1="${y.toFixed(1)}" x2="${(pL_p+cW_p).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${(pL_p-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${v.toFixed(1)}</text>`;});
  const svg_fig4=`<svg viewBox="0 0 460 187" width="460" height="187" xmlns="http://www.w3.org/2000/svg">${xT_p.join('')}${yT_p.join('')}${polLine?`<polyline points="${polLine}" fill="none" stroke="#1e40af" stroke-width="1.5"/>`:''}${hasDP_f?`<circle cx="${dp_x_f.toFixed(1)}" cy="${dp_y_f.toFixed(1)}" r="4" fill="#f59e0b" stroke="#0f172a" stroke-width="1"/><text x="${(dp_x_f+7).toFixed(1)}" y="${(dp_y_f+4).toFixed(1)}" font-size="7.5" fill="#0f172a" font-family="Arial,sans-serif" font-weight="bold">Cruise (CL=${fmt(SR.CLcruise,3)}, L/D=${fmt(SR.LDact,1)})</text>`:''}<line x1="${pL_p}" y1="${pT_p}" x2="${pL_p}" y2="${(pT_p+cH_p).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_p}" y1="${(pT_p+cH_p).toFixed(1)}" x2="${(pL_p+cW_p).toFixed(1)}" y2="${(pT_p+cH_p).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="${(pL_p+cW_p/2).toFixed(0)}" y="${(pT_p+cH_p+24).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif">Drag Coefficient C<tspan baseline-shift="sub" font-size="6">D</tspan></text><text x="12" y="${(pT_p+cH_p/2).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_p+cH_p/2).toFixed(0)})">Lift Coefficient C<tspan baseline-shift="sub" font-size="6">L</tspan></text></svg>`;

  // ── SVG Figure 5: V-n Envelope ────────────────────────────────────────
  const Vstall_f=wingSpeed(SR.Vstall), VA_f=wingSpeed(SR.VA), VD_f=SR.VD||(p.vCruise*1.25);   // no wing: no V_S, no V_A
  /* The DRAWN V-n envelope, second copy of the same constant — the table
     above said 3.5 g and so did the figure beside it, both independent of
     the engine. Both now read SR.nLimit, so the picture and the number
     cannot drift apart from each other or from the load cases. */
  /* The MANOEUVRE envelope is capped at the manoeuvre limits; the gust lines
     are drawn separately, and the axis spans both. */
  const vnF=SR.vnBasis||{}, gustF=vnF.gustLines||[];
  const nPos_f=vnF.capPos??SR.nLimit, nNeg_f=vnF.capNeg??SR.nLimitNeg, CLmax_f=DV.vn.CLmaxPos, CLmax_n2=0.8*DV.vn.CLmaxPos;   // engine.js vnData: clMaxWing ?? 1.5, negative 0.8x
  const nTop_f=Math.max(nPos_f,...gustF.map(g=>g.nPos)), nBot_f=Math.min(nNeg_f,...gustF.map(g=>g.nNeg));
  const Vmx_f=VD_f*1.08;
  const cW_v=420,cH_v=150,pL_v=45,pT_v=15,pB_v=32;
  const vx_f=(v)=>pL_v+cW_v*(v/Vmx_f);
  const ny_f=(n)=>pT_v+cH_v*(1-(n-nBot_f)/(nTop_f-nBot_f));
  const rho_vf=DV.vn.rho;   // engine.js vnData uses the cruise density (CHG-013)
  /* The boundary is engine.js vnData's, from 0 to VD. It used to stop at VA on the stall curve and
     continue at the limit, a jump wherever VA is capped at VC; the negative side was joined from VS.
     With no wing there is no stall curve (it used W/S = 500 N/m2 and VS = 20 m/s): the limits hold at any speed. */
  const nAero_f=(v,CL)=>SR.WL>0?0.5*rho_vf*v*v*CL/SR.WL:Infinity;
  const vGrid_f=Array.from({length:121},(_,i)=>i/120*VD_f);
  const mPts_f=vGrid_f.map(v=>`${vx_f(v).toFixed(1)},${ny_f(Math.min(nPos_f,nAero_f(v,CLmax_f))).toFixed(1)}`).join(' ');
  const mNeg_f=vGrid_f.map(v=>`${vx_f(v).toFixed(1)},${ny_f(Math.max(nNeg_f,-nAero_f(v,CLmax_n2))).toFixed(1)}`).join(' ');
  const nEndP_f=Math.min(nPos_f,nAero_f(VD_f,CLmax_f)), nEndN_f=Math.max(nNeg_f,-nAero_f(VD_f,CLmax_n2));
  const vMark_f=(v,name,dy)=>v==null?'':`<line x1="${vx_f(v).toFixed(1)}" y1="${pT_v}" x2="${vx_f(v).toFixed(1)}" y2="${(pT_v+cH_v).toFixed(1)}" stroke="#64748b" stroke-width="0.8" stroke-dasharray="2,2"/><text x="${(vx_f(v)-2).toFixed(1)}" y="${(pT_v+cH_v-4-dy*8).toFixed(1)}" text-anchor="end" font-size="7" fill="#1e40af" font-family="Arial,sans-serif">${name}=${R.speed(v)} ${R.speedU}</text>`;
  const vTax_f=niceTicks(0,Vmx_f,R.speedK,8);
  const vTck_f=vTax_f.ticks.map(v=>{const x=vx_f(v);return `<line x1="${x.toFixed(1)}" y1="${pT_v}" x2="${x.toFixed(1)}" y2="${(pT_v+cH_v).toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${x.toFixed(1)}" y="${(pT_v+cH_v+12).toFixed(1)}" text-anchor="middle" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${vTax_f.fmt(v)}</text>`;});
  const nTck_f=[...new Set([Math.round(nBot_f*10)/10,...Array.from({length:Math.floor(nTop_f)-Math.ceil(nBot_f)+1},(_,i)=>Math.ceil(nBot_f)+i),Math.round(nTop_f*10)/10])].map(n=>{const y=ny_f(n);return `<line x1="${pL_v}" y1="${y.toFixed(1)}" x2="${(pL_v+cW_v).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${n===0?'#374151':'#e5e7eb'}" stroke-width="${n===0?0.8:0.5}"/><text x="${(pL_v-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${n}</text>`;});
  const gLines_f=gustF.map(g=>`<line x1="${vx_f(0).toFixed(1)}" y1="${ny_f(1).toFixed(1)}" x2="${vx_f(g.V).toFixed(1)}" y2="${ny_f(g.nPos).toFixed(1)}" stroke="#d97706" stroke-width="0.9" stroke-dasharray="3,2"/><line x1="${vx_f(0).toFixed(1)}" y1="${ny_f(1).toFixed(1)}" x2="${vx_f(g.V).toFixed(1)}" y2="${ny_f(g.nNeg).toFixed(1)}" stroke="#d97706" stroke-width="0.9" stroke-dasharray="3,2"/>`).join('');
  const svg_fig5=`<svg viewBox="0 0 480 197" width="480" height="197" xmlns="http://www.w3.org/2000/svg">${vTck_f.join('')}${nTck_f.join('')}${gLines_f}<polyline points="${mPts_f}" fill="none" stroke="#1e40af" stroke-width="1.5"/><line x1="${vx_f(VD_f).toFixed(1)}" y1="${ny_f(nEndP_f).toFixed(1)}" x2="${vx_f(VD_f).toFixed(1)}" y2="${ny_f(nEndN_f).toFixed(1)}" stroke="#1e40af" stroke-width="1.5"/><polyline points="${mNeg_f}" fill="none" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="4,2"/>${vMark_f(Vstall_f,'VS',0)}${vMark_f(VA_f,'VA',0)}${vMark_f(VD_f,'VD',1)}<line x1="${pL_v}" y1="${pT_v}" x2="${pL_v}" y2="${(pT_v+cH_v).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_v}" y1="${(pT_v+cH_v).toFixed(1)}" x2="${(pL_v+cW_v).toFixed(1)}" y2="${(pT_v+cH_v).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="${(pL_v+cW_v/2).toFixed(0)}" y="${(pT_v+cH_v+24).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif">True airspeed at cruise height (${R.speedU})</text><text x="12" y="${(pT_v+cH_v/2).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_v+cH_v/2).toFixed(0)})">Load Factor n (g)</text></svg>`;

  // ── SVG Figure 6: Noise Propagation ──────────────────────────────────
  // The engine's own distance law (lib/noise-view.js). It was drawn again here with a fixed 1.8 dB/km (CHG-034).
  const nPts_f=propagationCurve(SR).map(q=>({r:q.r,dBA:Math.max(25,q.dBA)}));
  const cW_n=420,cH_n=140,pL_n=45,pT_n=15,pB_n=32;
  const logMax=Math.log10(500);
  const nx_f=(r)=>pL_n+cW_n*(Math.log10(Math.max(r,0.1))/logMax);
  const ny_n2=(d)=>pT_n+cH_n*(1-(d-25)/(Math.max(SR.dBA_1m||100,90)-25));
  const nLine_f=nPts_f.map(d=>`${nx_f(d.r).toFixed(1)},${ny_n2(d.dBA).toFixed(1)}`).join(' ');
  const rTck_f=[1,10,50,150,500].map(r=>{const x=nx_f(r);return `<line x1="${x.toFixed(1)}" y1="${pT_n}" x2="${x.toFixed(1)}" y2="${(pT_n+cH_n).toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${x.toFixed(1)}" y="${(pT_n+cH_n+12).toFixed(1)}" text-anchor="middle" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${at(r)}</text>`;});
  const dT_f=[40,50,60,70,80,90].filter(v=>v>=25&&v<=(SR.dBA_1m||100)).map(v=>{const y=ny_n2(v);return `<line x1="${pL_n}" y1="${y.toFixed(1)}" x2="${(pL_n+cW_n).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${(pL_n-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${v}</text>`;});
  const y65_f=ny_n2(65);
  const svg_fig6=`<svg viewBox="0 0 480 187" width="480" height="187" xmlns="http://www.w3.org/2000/svg">${rTck_f.join('')}${dT_f.join('')}<polyline points="${nLine_f}" fill="none" stroke="#1e40af" stroke-width="2"/>${nPts_f.map(d=>`<circle cx="${nx_f(d.r).toFixed(1)}" cy="${ny_n2(d.dBA).toFixed(1)}" r="2.5" fill="#1e40af"/>`).join('')}<line x1="${pL_n}" y1="${y65_f.toFixed(1)}" x2="${(pL_n+cW_n).toFixed(1)}" y2="${y65_f.toFixed(1)}" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5,3"/><text x="${(pL_n+cW_n-2).toFixed(1)}" y="${(y65_f-4).toFixed(1)}" text-anchor="end" font-size="7.5" fill="#dc2626" font-family="Arial,sans-serif">65 dBA contour</text><line x1="${pL_n}" y1="${pT_n}" x2="${pL_n}" y2="${(pT_n+cH_n).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_n}" y1="${(pT_n+cH_n).toFixed(1)}" x2="${(pL_n+cW_n).toFixed(1)}" y2="${(pT_n+cH_n).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="${(pL_n+cW_n/2).toFixed(0)}" y="${(pT_n+cH_n+24).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif">Distance from source — log scale</text><text x="12" y="${(pT_n+cH_n/2).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_n+cH_n/2).toFixed(0)})">A-weighted SPL (dBA)</text></svg>`;

  // ── SVG Figure 7: Battery SoH Degradation ────────────────────────────
  const nRated_f=DOC_CONSTANTS.batteryCyclesRated.value;   // the Cost tab's curve, src/lib/doc-model.js (CHG-037)
  const shPts_f=Array.from({length:21},(_,i)=>{const c=i*nRated_f/20;const s=100*sohAt(c,nRated_f);return{c,s};});
  const cW_sh=420,cH_sh=130,pL_sh=45,pT_sh=15,pB_sh=32;
  const sx_f=(c)=>pL_sh+cW_sh*(c/nRated_f);
  const sy_f=(s)=>pT_sh+cH_sh*(1-(s-60)/40);
  const shLine_f=shPts_f.map(d=>`${sx_f(d.c).toFixed(1)},${sy_f(d.s).toFixed(1)}`).join(' ');
  const y80_f=sy_f(80);
  const shXT=[...[0,200,400,600,800].filter(c=>c<nRated_f),nRated_f].map(c=>{const x=sx_f(c);return `<line x1="${x.toFixed(1)}" y1="${pT_sh}" x2="${x.toFixed(1)}" y2="${(pT_sh+cH_sh).toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${x.toFixed(1)}" y="${(pT_sh+cH_sh+12).toFixed(1)}" text-anchor="middle" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${c}</text>`;});
  const shYT=[60,70,80,90,100].map(s=>{const y=sy_f(s);return `<line x1="${pL_sh}" y1="${y.toFixed(1)}" x2="${(pL_sh+cW_sh).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${(pL_sh-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${s}%</text>`;});
  const svg_fig7=`<svg viewBox="0 0 480 177" width="480" height="177" xmlns="http://www.w3.org/2000/svg">${shXT.join('')}${shYT.join('')}<polyline points="${shLine_f}" fill="none" stroke="#1e40af" stroke-width="2"/><line x1="${pL_sh}" y1="${y80_f.toFixed(1)}" x2="${(pL_sh+cW_sh).toFixed(1)}" y2="${y80_f.toFixed(1)}" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5,3"/><text x="${(pL_sh+cW_sh-2).toFixed(1)}" y="${(y80_f-4).toFixed(1)}" text-anchor="end" font-size="7.5" fill="#dc2626" font-family="Arial,sans-serif">80% SoH → replacement threshold</text><line x1="${pL_sh}" y1="${pT_sh}" x2="${pL_sh}" y2="${(pT_sh+cH_sh).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_sh}" y1="${(pT_sh+cH_sh).toFixed(1)}" x2="${(pL_sh+cW_sh).toFixed(1)}" y2="${(pT_sh+cH_sh).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="${(pL_sh+cW_sh/2).toFixed(0)}" y="${(pT_sh+cH_sh+24).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif">Charge Cycle Count</text><text x="12" y="${(pT_sh+cH_sh/2).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_sh+cH_sh/2).toFixed(0)})">State of Health (%)</text></svg>`;

  // ── SVG Figure 8: MTOW Convergence History ────────────────────────────
  const cvD_f=(SR.convData||[]).slice(0,40).filter(d=>isFinite(d.MTOW));
  const cvMax_f=cvD_f.length?Math.max(...cvD_f.map(d=>d.MTOW)):SR.MTOW||2000;
  const cvMin_f=cvD_f.length?Math.min(...cvD_f.map(d=>d.MTOW)):SR.MTOW*0.8||1600;
  const cvRange_f=Math.max(cvMax_f-cvMin_f,50);
  const cW_cv=420,cH_cv=120,pL_cv=55,pT_cv=15,pB_cv=32;
  const cvx_f=(i)=>pL_cv+cW_cv*(i/Math.max(cvD_f.length-1,1));
  const cvy_f=(m)=>pT_cv+cH_cv*(1-(m-cvMin_f)/cvRange_f);
  const cvLine_f=cvD_f.map((d,i)=>`${cvx_f(i).toFixed(1)},${cvy_f(d.MTOW).toFixed(1)}`).join(' ');
  const cvYT=[0,0.25,0.5,0.75,1].map(t=>{const y=pT_cv+cH_cv*(1-t);const v=(cvMin_f+cvRange_f*t).toFixed(0);return `<line x1="${pL_cv}" y1="${y.toFixed(1)}" x2="${(pL_cv+cW_cv).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e5e7eb" stroke-width="0.5"/><text x="${(pL_cv-4).toFixed(1)}" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="7" fill="#64748b" font-family="Arial,sans-serif">${v}</text>`;});
  const svg_fig8=`<svg viewBox="0 0 490 167" width="490" height="167" xmlns="http://www.w3.org/2000/svg">${cvYT.join('')}${cvLine_f?`<polyline points="${cvLine_f}" fill="none" stroke="#1e40af" stroke-width="1.5"/>${cvD_f.map((d,i)=>`<circle cx="${cvx_f(i).toFixed(1)}" cy="${cvy_f(d.MTOW).toFixed(1)}" r="2" fill="#f59e0b"/>`).join('')}`:'<text x="245" y="70" text-anchor="middle" font-size="9" fill="#64748b" font-family="Arial,sans-serif">History not available</text>'}<line x1="${pL_cv}" y1="${pT_cv}" x2="${pL_cv}" y2="${(pT_cv+cH_cv).toFixed(1)}" stroke="#374151" stroke-width="1"/><line x1="${pL_cv}" y1="${(pT_cv+cH_cv).toFixed(1)}" x2="${(pL_cv+cW_cv).toFixed(1)}" y2="${(pT_cv+cH_cv).toFixed(1)}" stroke="#374151" stroke-width="1"/><text x="${(pL_cv+cW_cv/2).toFixed(0)}" y="${(pT_cv+cH_cv+24).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif">Iteration Number</text><text x="12" y="${(pT_cv+cH_cv/2).toFixed(0)}" text-anchor="middle" font-size="8" fill="#374151" font-family="Arial,sans-serif" transform="rotate(-90,12,${(pT_cv+cH_cv/2).toFixed(0)})">MTOW (${R.massU})</text></svg>`;

  // ── Front matter ──────────────────────────────────────────────────────
  const tocRows=[
    ["","Abstract","ii"],["","Table of Contents","iii"],["","List of Figures","iv"],["","List of Tables","iv"],
    ["1","Design Inputs & Mission Requirements","1"],["2","Atmosphere Model (ISA)","2"],
    ["3","Weight & Energy Sizing (Iterative)","3"],["4","Mission Energy Breakdown","4"],
    ["5","Wing Design & Aerodynamics","5"],["6","Hover Propulsion Sizing","7"],
    ["7","Battery System Sizing","8"],["8","Longitudinal Stability","9"],
    ["9","Tail Sizing","10"],["10","Feasibility Checks","11"],
    ["11","V-n Diagram & One Rotor Stopped","12"],["12","Design Ratios","14"],
    ["A","D1: Round 1 Initial MTOW Estimate","15"],["A","D2: Round 2 Coupled Convergence","16"],
    ["A","D3: Mission Phase Timing","17"],["A","D4: Phase Power & Energy","18"],
    ["A","D5: Wing Sizing Detail","19"],["A","D6: Drag Buildup (Raymer)","20"],
    ["A","D7: Rotor & Motor Sizing","22"],["A","D8: Battery Pack Architecture","23"],
    ["A","D9: CG, NP & Static Margin","24"],["A","D10: Noise Model","25"],
    ["A","D11: Direct Operating Cost Model","27"],["A","D12: BEM Rotor Analysis","29"],
  ];
  const lofRows=[
    ["1","MTOW convergence history — Round 2 iterative loop","D2"],
    ["2","Weight breakdown — Payload / Empty Weight / Battery","§3"],
    ["3","Mission power profile by phase — bar chart (kW)","§4"],
    ["4","Mission energy breakdown by phase (kWh)","§4"],
    ["5","Aircraft drag polar — C<sub>L</sub> vs C<sub>D</sub> with the cruise point","§5"],
    ["6","Battery state of health against cycles — an assumed curve","D8"],
    ["7","V-n envelope — MOC SC-VTOL VTOL.2200(f) and VTOL.2215(f)","§11"],
    ["8","Hover noise level against distance (not validated)","D10"],
  ];
  const lotRows=[
    ["1","Design Inputs & Mission Parameters","§1"],
    ["2","ISA Atmosphere Properties at Cruise & Hover","§2"],
    ["3","Iterative Weight & Energy Sizing Results","§3"],
    ["4","Mission Phase Energy Summary","§4"],
    ["5","Wing Geometry & Aerodynamic Parameters","§5"],
    ["6","Drag Component Buildup (Raymer)","§5"],
    ["7","Hover Propulsion Parameters","§6"],
    ["8","Battery Pack Architecture","§7"],
    ["9","Longitudinal Stability Summary","§8"],
    ["10","Tail Sizing Parameters","§9"],
    ["11","Feasibility Check Results","§10"],
    ["12","V-n Load Factor Envelope","§11"],
    ["13","One Rotor Stopped in Hover","§11"],
    ["14","Design Ratios","§12"],
    ["15","Hover Noise Level — dBA vs Distance","D10"],
    ["16","DOC Component Breakdown","D11"],
    ["17","BEM Rotor & Motor Sizing","D12"],
  ];

  const abstract_pg=`<div class="fm-page">
  <h1 class="fm-heading">Abstract</h1>
  <p style="text-align:justify;line-height:1.75;font-size:10pt;color:#1a1a2e">
  This report documents a parametric conceptual sizing study for a ${SR.powertrain==="turboelectric"?"turboelectric":"battery-electric"} Vertical Take-Off and Landing (eVTOL) aircraft. Layout: <em>${esc(SR.configLabel??"not reported")}</em>.
  The sizing methodology employs a dual-loop convergence algorithm ported from MATLAB (<code>eVTOL_Full_Analysis_v2.m</code>) to an interactive JavaScript implementation,
  integrating actuator disk theory, Raymer component drag buildup, International Standard Atmosphere (ISA) modelling, and iterative weight–energy coupling.
  </p>
  <p style="text-align:justify;line-height:1.75;font-size:10pt;color:#1a1a2e;margin-top:12px">
  The baseline mission specifies a range of <strong>${R.dist(SR.missionRange??p.range)} ${R.distU}</strong> carrying a payload of <strong>${R.mass(p.payload)} ${R.massU}</strong>
  at a cruise speed of <strong>${R.speed(p.vCruise)} ${R.speedU}</strong> at <strong>${R.len(DV.B.pe.cruiseAlt??p.cruiseAlt)} ${R.lenU}</strong> altitude. The reserve energy is the larger of <strong>${fmt(SR.reserveMinutesUsed,1)} minutes</strong> of flight at the reserve speed${SR.reserveBasisUsed==="distance"?` (${R.dist(SR.reserveDistanceKmUsed)} ${R.distU} to an alternate)`:""} and ${fmt(100*(p.reservePctMission??0.10),0)} % of the mission energy.
  The converged design yields a Maximum Take-Off Weight (MTOW) of <strong>${R.mass(SR.MTOW)} ${R.massU}</strong>,
  total energy, reserve included, of <strong>${fmt(SR.Etot,2)} kWh</strong>${Number.isFinite(SR.SM_vt)
    ? `, actual lift-to-drag ratio of <strong>${fmt(SR.LDact,2)}</strong>,
  and a static margin of <strong>${smText(SR.SM_vt,1,"% MAC")}</strong> with the sized tail.`
    : ` and an actual lift-to-drag ratio of <strong>${fmt(SR.LDact,2)}</strong>. With no wing it has no static margin.`}
  The hover power loading is <strong>${pLoad}</strong> and tip Mach number is <strong>${fmt(SR.TipMach,4)}</strong>.
  </p>
  <p style="text-align:justify;line-height:1.75;font-size:10pt;color:#1a1a2e;margin-top:12px">
  The hover noise model gives <strong>${fmt(SR.dBA_150m,1)} dBA</strong> at ${at(150)}. It is not validated (appendix D10), and no authority states a limit in this quantity.
  ${notThisAircraft ? `The tool's cost model prices a battery aircraft, so it gives no operating cost for this turboelectric design (appendix D11).` : `Direct operating cost is estimated at <strong>$${DM.total.toFixed(0)} per flight</strong> ($${perD(DM.total).toFixed(2)}/${dU} over the mission range); ${docSourceText} (appendix D11).`}
  ${SR.feasible?`It meets all <strong>${SR.checksTotal}</strong> of the tool's scored checks (section 10).`:`It fails <strong>${failedChecks.length}</strong> of the tool's ${SR.checksTotal} scored checks (section 10): ${failedChecks.map(c=>esc(c.label)).join("; ")}.`} These are the tool's own checks, not a finding of compliance with any regulation.
  All derivations, intermediate calculations, source equation references, and validation notes are reproduced in full in Appendices D1–D12.
  </p>
  <div style="margin-top:24px;padding:14px 18px;background:#f8faff;border:1px solid #dbeafe;border-radius:6px">
    <div style="font-size:8pt;color:#64748b;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px;font-weight:700">Key Design Parameters</div>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
    ${[["MTOW",R.mass(SR.MTOW)+" "+R.massU],["Empty Weight",R.mass(SR.Wempty)+" "+R.massU],["Battery Mass",R.mass(SR.Wbat)+" "+R.massU],
       ["Hover Power",R.power(SR.Phov)+" "+R.powerU],["Cruise Power",R.power(SR.Pcr)+" "+R.powerU],["Total Energy",fmt(SR.Etot,2)+" kWh"],
       ["Wing Span",R.len(SR.bWing)+" "+R.lenU],["Wing Area",R.area(SR.Swing)+" "+R.areaU],["Actual L/D",fmt(SR.LDact,2)],
       ["Static Margin",smText(SR.SM_vt,1,"% MAC")],["Tip Mach",fmt(SR.TipMach,4)],[`Noise @ ${at(150)}, not validated`,fmt(SR.dBA_150m,1)+" dBA"]
    ].map(([k,v])=>`<div style="background:#fff;padding:8px 10px;border-radius:4px;border:1px solid #e2e8f0"><div style="font-size:7.5pt;color:#64748b">${k}</div><div style="font-size:10pt;font-weight:700;color:#0f172a;font-family:monospace">${v}</div></div>`).join('')}
    </div>
  </div>
  <p style="margin-top:16px;font-size:8.5pt;color:#64748b;font-style:italic">
    <strong>Keywords:</strong> eVTOL, urban air mobility, parametric sizing, actuator disk theory, ${SR.powertrain==="turboelectric"?"turboelectric":"battery-electric"} propulsion, aeroacoustics, direct operating cost.
  </p>
</div>`;

  const toc_pg=`<div class="fm-page">
  <h1 class="fm-heading">Table of Contents</h1>
  <table style="width:100%;border-collapse:collapse;table-layout:fixed">
  ${tocRows.map(([num,title,pg])=>`
    <tr>
      <td style="padding:3px 0;font-size:9.5pt;white-space:nowrap;width:auto;padding-right:8px;
        color:${num===''?'#475569':'#0f172a'};${num==='A'?'padding-left:16px;font-size:9pt;color:#475569':''}">
        ${num&&num!=='A'?`<strong>${num}.</strong>&ensp;`:num==='A'?'App.&ensp;':'&ensp;&ensp;'}${title}
      </td>
      <td style="border-bottom:1px dotted #cbd5e1"></td>
      <td style="padding:3px 0 3px 10px;font-size:9.5pt;color:#374151;white-space:nowrap;text-align:right;width:32px">${pg}</td>
    </tr>`).join('')}
  </table>
</div>`;

  const lof_pg=`<div class="fm-page">
  <h1 class="fm-heading">List of Figures</h1>
  <table style="width:100%;border-collapse:collapse">
  ${lofRows.map(([num,cap,sec_])=>`<tr>
    <td style="padding:5px 0;font-size:9.5pt;color:#0f172a;white-space:nowrap"><strong>Figure ${num}.</strong></td>
    <td style="padding:5px 8px;font-size:9.5pt;color:#374151">${cap}</td>
    <td style="border-bottom:1px dotted #cbd5e1;width:100%"></td>
    <td style="padding:5px 0 5px 8px;font-size:9.5pt;color:#64748b;white-space:nowrap;font-family:monospace">${sec_}</td>
  </tr>`).join('')}
  </table>
  <h1 class="fm-heading" style="margin-top:32px">List of Tables</h1>
  <table style="width:100%;border-collapse:collapse">
  ${lotRows.map(([num,cap,sec_])=>`<tr>
    <td style="padding:5px 0;font-size:9.5pt;color:#0f172a;white-space:nowrap"><strong>Table ${num}.</strong></td>
    <td style="padding:5px 8px;font-size:9.5pt;color:#374151">${cap}</td>
    <td style="border-bottom:1px dotted #cbd5e1;width:100%"></td>
    <td style="padding:5px 0 5px 8px;font-size:9.5pt;color:#64748b;white-space:nowrap;font-family:monospace">${sec_}</td>
  </tr>`).join('')}
  </table>
</div>`;

  /* A ratio row: judged only by one of the engine's own checks, named, in that check's word. The targets
     this section printed before (L/D >= 12, MTOW/payload <= 6, 300 + 1.4 R Wh/km over the input range,
     150 Wh/kg, 250 W/kg) had no source and were credited to a NASA hazards analysis (CHG-036). */
  const ratioCheck=(start)=>(SR.checks||[]).find(c=>c.label.startsWith(start))??null;
  const ratioRow=(name,val,c)=>`<tr><td class="td-label">${name}</td><td class="td-value">${val}</td><td>${c?esc(c.label):"no target"}</td><td style="color:${!c?"#64748b":!isScored(c)?(c.ok?"#64748b":"#d97706"):c.ok?"#16a34a":"#dc2626"};font-weight:700">${c?checkWord(c):"not judged"}</td></tr>`;
  const benchmarks_sec=`<section id="benchmarks">
  <h2>12. Design Ratios</h2>
  <p>Ratios of the converged design that are often compared between designs. A ratio is judged only where one of the tool's own checks (section 10) covers it, and the row names that check; the others are shown without a target, because no target for them is sourced here. The static margin is judged against the band of section 8.</p>
  <table class="data-table">
    <thead><tr><th>Metric</th><th>This Design</th><th>Judged against</th><th>Status</th></tr></thead>
    <tbody>
      ${ratioRow("Actual L/D",fmt(SR.LDact,2),ratioCheck("Cruise L/D >="))}
      ${ratioRow("MTOW / Payload",fmt(SR.MTOW/p.payload,2),null)}
      ${ratioRow("Total energy, reserve included / mission range",ePerDist,null)}
      ${ratioRow("Pack SED",R.sed(SR.SEDpack)+" "+R.sedU,null)}
      <tr><td class="td-label">Static Margin</td><td class="td-value">${smText(SR.SM_vt,1,"% MAC")}</td><td>${smBandText(SR)} MAC (this tool's ${SR.smCriterionLabel} band${SR.smAdvisory?", advisory":""})</td><td style="color:${{none:"#64748b",ok:"#16a34a",low:"#dc2626",high:"#dc2626"}[smStatus(SR.SM_vt,SR)]};font-weight:700">${{none:"n/a, no wing",ok:"✓ Inside",low:"✗ Below",high:"✗ Above"}[smStatus(SR.SM_vt,SR)]}</td></tr>
      ${ratioRow("Hover P/MTOW",pLoad,null)}
      ${ratioRow("Tip Mach",fmt(SR.TipMach,4),ratioCheck("Tip Mach <"))}
    </tbody>
  </table>
</section>`;

  /* ── WARNINGS AND LIMITATIONS — NASA-STD-7009B §4.3.8 ───────────────
     A report is how results reach a decision maker, which is exactly where
     [M&S 32]-[M&S 34] apply. Built by lib/warnings.js, the same function the
     app's warning panel uses, so the two cannot say different things. */
  const warn = resultWarnings({ params: p, R: SR });
  const uMTOW = uncertaintyStatement("MTOW", { params: p });
  const warnings_sec = `<section id="warnings">
  <h2>Warnings and limitations</h2>
  <p>Reported under NASA-STD-7009B §4.3.8 ([M&amp;S 32]–[M&amp;S 34]): ${warn.counts.error} error(s), ${warn.counts.warning} warning(s), ${warn.counts.info} note(s). Each item states its impact.</p>
  ${CATEGORIES.map(([id, title]) => {
    const list = warn.items.filter((i) => i.cat === id);
    return `<h3>${id}. ${esc(title)}</h3>` + (list.length
      ? `<ul>${list.map((i) => `<li><strong>${esc(i.severity)}</strong> — ${esc(i.text)}<br><em>Impact:</em> ${esc(i.impact)}</li>`).join("")}</ul>`
      : `<p>None found.</p>`);
  }).join("")}
  <h3>Uncertainty of the results</h3>
  <p><strong>Take-off mass:</strong> ${esc(uMTOW.text)}<br><em>How obtained:</em> ${esc(uMTOW.method)}</p>
  <p><strong>Every other output:</strong> no quantitative uncertainty estimate is available unless the output has been compared with published aircraft. Those are marked validated in the tool and their errors are listed in VALIDATION.md; the tool's Uncertainty tab can compute an input-driven band on demand.</p>
</section>`;

  const references_sec=`<section id="references">
  <h2>References</h2>
  <ol class="ref-list">
    <li>Raymer, D.P., <em>Aircraft Design: A Conceptual Approach</em>, 6th ed., AIAA, Reston, VA, 2018. doi:10.2514/4.104909.</li>
    <li>Abbott, I.H. and von Doenhoff, A.E., <em>Theory of Wing Sections, Including a Summary of Airfoil Data</em>, Dover, New York, 1959.</li>
    <li>Booz Allen Hamilton, <em>Urban Air Mobility (UAM) Market Study</em>, Final Report to NASA ARMD, 21 November 2018. NTRS 20190001472.</li>
    <li>Brooks, T.F., Pope, D.S. and Marcolini, M.A., "Airfoil Self-Noise and Prediction," NASA RP-1218, July 1989.</li>
    <li>ISO 9613-1:1993, <em>Acoustics — Attenuation of sound during propagation outdoors — Part 1: Calculation of the absorption of sound by the atmosphere</em>.</li>
    <li>Gutin, L., "On the Sound Field of a Rotating Propeller," NACA TM-1195, October 1948.</li>
    <li>EASA, <em>Special Condition for small-category VTOL-capable aircraft, Issue 2</em>, Doc. No. SC-VTOL-02, 10 June 2024.</li>
    <li>FAA, <em>Advisory Circular 21.17-4, Type Certification—Powered-lift</em>, 18 July 2025.</li>
    <li>Selig, M.S., <em>UIUC Airfoil Data Site</em>, UIUC Applied Aerodynamics Group, University of Illinois at Urbana-Champaign, m-selig.ae.illinois.edu/ads.html.</li>
  </ol>
</section>`;

  // Pre-compute values used in figure captions (can't use ${} inside "..." caption strings)
  const _convExp  = String(p.convTolExp || -6);
  const _mtowFmt  = fmt(SR.MTOW, 1);
  const _resPct   = fmt(SR.Eres / SR.Etot * 100, 1);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${bTitle} — ${bUniv}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js" onload="renderKatex();"></script>
<style>
/* ── Reset & Base ─────────────────────────────────────────────── */
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff;color:#1a1a2e;font-family:'Segoe UI',Helvetica,Arial,sans-serif;font-size:10pt;line-height:1.6}
/* ── A4 Page Setup ────────────────────────────────────────────── */
@page{size:A4 portrait;margin:22mm 20mm 25mm 22mm}
@page:left{@top-left{content:"${bTitle}";font-size:7.5pt;color:#64748b;font-family:'Segoe UI',Arial,sans-serif}}
@page:right{@top-right{content:"${bUniv}";font-size:7.5pt;color:#64748b;font-family:'Segoe UI',Arial,sans-serif}}
@page{@bottom-right{content:"Page " counter(page);font-size:7.5pt;color:#64748b;font-family:'Segoe UI',Arial,sans-serif}
      @bottom-left{content:"Generated ${now}";font-size:7.5pt;color:#94a3b8;font-family:'Segoe UI',Arial,sans-serif}}
@page cover{margin:0;@bottom-right{content:none}@bottom-left{content:none}@top-left{content:none}@top-right{content:none}}
/* ── Running Header on print ─────────────────────────────────── */
.running-header{display:none}
@media print{
  .running-header{display:flex;justify-content:space-between;align-items:center;
    border-bottom:0.5px solid #e2e8f0;padding-bottom:4px;margin-bottom:14px;
    font-size:7.5pt;color:#64748b;font-family:'Segoe UI',Arial,sans-serif}
  .cover-page{page:cover;page-break-after:always;min-height:0}
  .fm-page{page-break-before:always;page-break-inside:avoid}
  section{page-break-before:auto}
  h2{page-break-after:avoid}
  .report-figure{page-break-inside:avoid}
  .data-table{page-break-inside:auto}
  .data-table tr{page-break-inside:avoid}
}
/* ── Cover Page ───────────────────────────────────────────────── */
.cover-page{min-height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:center;
  padding:50px 60px;position:relative;background:linear-gradient(160deg,#07111f 0%,#0d1b2e 45%,#111e35 75%,#0a1628 100%)}
.cover-rule{width:100%;height:4px;background:linear-gradient(90deg,#f59e0b,#3b82f6,#14b8a6);margin:24px 0;border-radius:2px}
.cover-badge{font-size:7pt;color:#4d90c4;letter-spacing:0.4em;font-family:monospace;margin-bottom:20px;text-transform:uppercase;
  background:#ffffff08;padding:5px 16px;border-radius:16px;border:1px solid #1e3a5c}
.cover-title{font-size:30pt;font-weight:900;color:#fff;text-align:center;line-height:1.1;margin-bottom:8px;letter-spacing:-0.02em}
.cover-sub{font-size:10.5pt;color:#7fa3c8;margin-bottom:20px;text-align:center;font-style:italic}
.cover-meta{border-collapse:collapse;color:#c8d6e5;font-size:9pt;width:100%;max-width:640px}
.cover-meta td{padding:5px 12px;border-bottom:1px solid #1a2d45}
.cover-meta td:first-child{color:#7fa3c8;font-size:7.5pt;text-transform:uppercase;letter-spacing:0.06em;width:140px;font-family:monospace}
.kpi-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;width:100%;max-width:640px;margin-top:14px}
.kpi-box{background:#ffffff0a;border:1px solid #1e3a5c;border-radius:8px;padding:12px 10px;text-align:center}
.kpi-val{font-size:17pt;font-weight:800;color:#f59e0b;font-family:monospace;line-height:1}
.kpi-lbl{font-size:6.5pt;color:#5a8ab0;text-transform:uppercase;letter-spacing:0.12em;margin-top:4px}
.badge{display:inline-block;padding:3px 9px;border-radius:4px;font-size:8pt;font-weight:700}
.badge.green{background:#16a34a22;color:#16a34a;border:1px solid #16a34a44}
.badge.amber{background:#d9770622;color:#d97706;border:1px solid #d9770644}
.badge.red{background:#dc262622;color:#dc2626;border:1px solid #dc262644}
/* ── Front Matter Pages ───────────────────────────────────────── */
.fm-page{padding:28px 0 24px;border-bottom:1px solid #e5e7eb}
.fm-heading{font-size:16pt;font-weight:800;color:#0f172a;border-bottom:2.5px solid #1e40af;
  padding-bottom:6px;margin-bottom:18px;letter-spacing:-0.01em}
/* ── Body Sections ────────────────────────────────────────────── */
section{padding:24px 0 20px;border-bottom:1px solid #e5e7eb}
h2{font-size:13pt;font-weight:800;color:#0f172a;border-bottom:2px solid #1e40af;
  padding-bottom:5px;margin-bottom:13px;letter-spacing:-0.01em}
h3{font-size:10.5pt;font-weight:700;color:#1e3a5f;margin:14px 0 5px}
p{color:#374151;margin-bottom:9px;font-size:9.5pt;text-align:justify}
/* ── Equations ────────────────────────────────────────────────── */
.eq-block{background:#f8faff;border-left:3px solid #1e40af;padding:9px 16px;margin:9px 0 5px;border-radius:0 5px 5px 0;overflow-x:auto}
.eq-note{font-size:7.5pt;color:#64748b;margin-top:3px;font-style:italic}
/* ── Tables ───────────────────────────────────────────────────── */
.data-table{width:100%;border-collapse:collapse;margin:9px 0 16px;font-size:8.5pt}
.data-table th{background:#1e3a5f;color:#f1f5f9;padding:6px 9px;text-align:left;font-size:8pt;letter-spacing:0.03em;font-weight:700}
.data-table td{padding:5px 9px;border-bottom:1px solid #e5e7eb}
.data-table tr:nth-child(even) td{background:#f8faff}
.td-label{color:#374151;font-weight:600;white-space:nowrap;font-size:8.5pt}
.td-formula{color:#1e3a5f;font-style:italic;min-width:110px;font-size:8.5pt}
.td-value{color:#0f172a;font-weight:700;font-family:monospace;text-align:right;white-space:nowrap;font-size:8.5pt}
.td-unit{color:#64748b;font-size:8pt;white-space:nowrap;padding-left:5px}
/* ── Feasibility check table ──────────────────────────────────── */
.check-table{width:100%;border-collapse:collapse;margin:9px 0;font-size:9pt}
.check-table th{background:#1e3a5f;color:#f1f5f9;padding:6px 11px;text-align:left;font-size:8pt;font-weight:700}
.check-table td{padding:6px 11px;border-bottom:1px solid #e5e7eb}
.check-table tr.ok td:first-child{color:#16a34a;font-weight:800;font-size:10pt}
.check-table tr.fail td:first-child{color:#dc2626;font-weight:800;font-size:10pt}
.check-table tr.ok{background:#f0fdf4}
.check-table tr.fail{background:#fef2f2}
.check-table tr.info td:first-child{color:#64748b;font-weight:700;font-size:8.5pt}
.check-table tr.info{background:#f8fafc}
/* ── Figures ──────────────────────────────────────────────────── */
.report-figure{margin:14px 0 18px;text-align:center;page-break-inside:avoid}
.fig-inner{display:block;width:100%;background:#fafbff;border:0.75px solid #dde3ef;border-radius:5px;padding:10px 14px;overflow:hidden}
.fig-inner svg{display:block;width:100%;height:auto;max-height:220px}
figcaption{font-size:8.5pt;color:#374151;margin-top:7px;font-style:italic;text-align:center}
figcaption strong{font-style:normal;color:#0f172a}
/* ── References ───────────────────────────────────────────────── */
.ref-list{margin:8px 0 0 18px;font-size:9pt;color:#374151}
.ref-list li{margin-bottom:6px;line-height:1.5}
/* ── TOC & Lists ──────────────────────────────────────────────── */
.toc-entry{display:flex;gap:6px;padding:3px 0;font-size:9.5pt}
</style>
</head>
<body>
${cover}
<div style="padding:28px 0 0">
${abstract_pg}
${toc_pg}
${lof_pg}
</div>
${warnings_sec}
${s1}${s2}${sd1}${sd2}${fig(1,`MTOW convergence history — Round 2 iterative loop. Each point is one full energy-weight evaluation. Convergence to \u03b5=10<sup>`+_convExp+`</sup> ${R.massU}.`,svg_fig8)}
${s3}${fig(2,`Weight breakdown showing Payload, Empty Weight and Battery mass fractions at converged MTOW = `+_mtowFmt+` ${R.massU}.`,svg_fig2)}
${sd3}${sd4}${s4}${fig(3,`Mission power profile for each flight phase. Bar width proportional to phase duration; label shows power in ${R.powerU}.`,svg_fig1)}${fig(4,`Mission energy breakdown by phase (kWh). Reserve constitutes `+_resPct+`% of total mission energy.`,svg_fig3)}
${sd5}${s5}${fig(5,"Aircraft drag polar the sizing flies, C<sub>D</sub> = C<sub>D0</sub> + C<sub>L</sub><sup>2</sup>/(&pi;&middot;AR&middot;e), with C<sub>D0</sub> from the Raymer component build-up. Amber circle = the cruise point, at the sizing's L/D.",svg_fig4)}
${sd6}${s6}${sd7}${s7}${sd8}${fig(6,"Battery state of health against full cycles: an assumed curve, SoH = 100 − 20 (N/"+nRated_f+")^0.8 %, not below 60 %. No source is known for it. Red dashed line = 80 % SoH.",svg_fig7)}
${s8}${sd9}${s9}${s10}${s_vn}${fig(7,"V-n envelope, with the load factors of MOC SC-VTOL VTOL.2200(f) and VTOL.2215(f). Blue = positive maneuver envelope; red dashed = negative load limit.",svg_fig5)}
${sd10}${fig(8,"Hover noise level against distance: spherical spreading, one absorption rate and the model’s ground term, which is the step at "+at(10)+". Red dashed = the 65 dBA contour level, which is no limit. Not validated.",svg_fig6)}
${sd11}${sd12}
${benchmarks_sec}
${references_sec}
<footer style="text-align:center;padding:18px 0 10px;font-size:7.5pt;color:#94a3b8;border-top:1px solid #e5e7eb;margin-top:8px">
  Generated by eVTOL Sizer ${appVersionLabel()} — Wright State University — ${now} &nbsp;|&nbsp; Advisor: Dr. Darryl K. Ahner &nbsp;|&nbsp;
  Raymer (2018), Abbott &amp; von Doenhoff (1959)
</footer>
<script>
export function renderKatex(){
  document.querySelectorAll('.katex-eq').forEach(el=>{try{katex.render(el.dataset.latex,el,{displayMode:true,throwOnError:false});}catch(e){}});
  document.querySelectorAll('.katex-inline').forEach(el=>{try{katex.render(el.dataset.latex,el,{displayMode:false,throwOnError:false});}catch(e){}});
}
window.addEventListener('load',()=>{setTimeout(()=>window.print(),1400);});
</script>
</body>
</html>`;
}

/* ═══════════════════════════════════
   THEME & CONSTANTS
   ═══════════════════════════════════ */
/* ═══════════════════════════════════
   THEME SYSTEM — dark / light
   ═══════════════════════════════════ */
/* ═══════════════════════════════════════════════════════════════
   INSTRUMENT PALETTE v1 — "Pilot's Mission Computer"
   Designed against MIL-STD-1472 / ARINC 661 cockpit display standards.
   Semantic keys are the authoritative names; backward-compat aliases
   (amber, teal, blue, red, green, text) keep all 700+ SC.* references
   intact — no downstream rename required in Phase 1.
   ═══════════════════════════════════════════════════════════════ */
