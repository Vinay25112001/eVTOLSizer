/* =====================================================================
   THE WIND TUNNEL (CHG-091): a smoke picture of the flow past a section
   =====================================================================
   A wing section stands on a turntable in a 2D tunnel; smoke from a rake
   of nozzles shows how the air goes round it, where it lets go of the
   surface and how the wake rolls up. The flow is computed in the browser
   by a lattice-Boltzmann solver (engine/flow-lbm) run in a worker; this
   file starts it, hands it the section as cells, moves the smoke through
   the fields it sends back and draws them.

   The picture is at a Reynolds number of 500 to 2,000 and the wing flies
   at millions, so no force is read from it and none is shown. The line
   saying so stays on the picture. Lift, drag and moment at the flight
   Reynolds number are computed under the controls (WindTunnelForces.jsx,
   CHG-119) by the solver of the Wing & Aero tab's section polar.

   This file adds no physics.
   The tab's guide (CHG-118, WindTunnelGuide.jsx) opens by itself the first
   time the tab is opened in a browser and again from the "?" button here.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { Panel } from "../ui/primitives.jsx";
import { SC } from "../lib/theme.js";
import { T, MONO, SANS } from "../ui/tokens.js";
import { nacaPoints } from "../engine/section-flow/geometry.js";
import { parseAirfoilFile } from "../lib/airfoil-file.js";
import { nacaDigits } from "../lib/section-polar.js";
import { createSmoke } from "../engine/flow-lbm/smoke.js";
import { paintField, FIELD_LEGEND, SPEED_RAMP, SIGNED_RAMP, SPEED_TOP, SUCTION_TOP, VORTICITY_TOP, rampCss } from "../engine/flow-lbm/picture.js";
import { GRIDS, PICTURE_REYNOLDS, ANGLES, NOZZLES, DEFAULTS, CHORDS_HIGH, CYLINDER_CHECK, tunnelPlan, bodyMask, clampAngle, pictureBanner, reynoldsGap } from "../lib/wind-tunnel.js";
import { stageGeometry, sectionPath, drawTunnel, drawTurntable, smokeLayer, drawSmoke, drawVectors, drawSection, STAGE_INSET, WALL } from "./wind-tunnel-draw.js";
import { WindTunnelGuide } from "./WindTunnelGuide.jsx";
import { WindTunnelForces } from "./WindTunnelForces.jsx";
import { GUIDE_DELAY_MS, guideSeen } from "../lib/wind-tunnel-guide.js";

const QUICK = ["0012", "2412", "4412", "4415", "23012"];
const FIELDS = [["none", "Smoke only"], ["speed", "Speed"], ["pressure", "Pressure"], ["vorticity", "Vorticity"]];
const FIELD_TITLE = { speed: "Speed", pressure: "Pressure", vorticity: "Vorticity (how fast the air turns)" };
const STAGE_INK = "#e8edf1", STAGE_MUTED = "#b9c3cc";
const whole = (v) => Math.round(v).toLocaleString("en-US");
/* 6 -> "6.0°", -4.5 -> "−4.5°" */
export const angleWords = (a) => `${a < 0 ? "−" : ""}${Math.abs(a).toFixed(1)}°`;
const signed = (v) => `${Math.abs(v).toFixed(1)} % ${v > 0 ? "high" : "low"}`;
/* Shown with the pressure picture. The seven chords are measured: started as the page starts it, the pressure ahead of
   the section moves by more than 0.03 of the stream's dynamic pressure for that long and by less after (gate flow-lbm,
   section 11); without the calm rule it still moved by more than 0.05 at twelve chords (gate flow-calm). */
export const PRESSURE_NOTE = "The pressure is counted from the stream's own, where it enters the tunnel. A start, or a large change of angle, sends pressure waves along the tunnel, and away from the section the air is made to damp them; for about seven chords of travel afterwards they pass through this picture as patches, and then it settles.";
const stillWanted = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

const box = () => ({ background: SC.bg, border: `1px solid ${SC.border}`, borderRadius: 6, padding: "10px 12px", minWidth: 0 });
const head = () => ({ fontSize: T.label, color: SC.text, fontFamily: SANS, fontWeight: 700, marginBottom: 8 });
const note = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, lineHeight: 1.6 });
const field = () => ({ background: SC.panel, border: `1px solid ${SC.border}`, borderRadius: 6, color: SC.text, fontSize: T.body, padding: "6px 8px", fontFamily: MONO, minWidth: 0, boxSizing: "border-box" });
const lab = () => ({ fontSize: T.label, color: SC.muted, fontFamily: SANS, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 });
const chip = (on) => ({ padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
  background: on ? SC.blue : "transparent", color: on ? "#06121c" : SC.text, border: `1px solid ${on ? SC.blue : SC.border}` });
const group = () => ({ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" });
const groupName = () => ({ fontSize: T.micro, color: SC.muted, fontFamily: SANS, marginRight: 2 });
const onStage = (extra) => ({ position: "absolute", fontFamily: SANS, pointerEvents: "none", ...extra });
/* The plates on the picture stand in the test section's two upper corners, 8 px in from its edges. */
const share = (v) => `calc(${+(v * 100).toFixed(2)}% + 8px)`;
const CORNER = { side: share(STAGE_INSET.side), top: share(STAGE_INSET.top) };
const PLATE = { padding: "6px 10px", borderRadius: 6, background: "rgba(11,14,17,.82)", border: "1px solid #3a444d" };

/* How the picture is made and how far the solver has been checked. It keeps no state, so the gate renders it. */
export function WindTunnelMethod({ plan, cells, flightRe }) {
  const C = CYLINDER_CHECK, gap = reynoldsGap(plan.reynolds, flightRe);
  return (
    <div style={{ ...box(), ...note(), marginTop: 10 }} data-wt="method">
      <div style={head()}>How this picture is made</div>
      <p style={{ margin: "0 0 8px" }}>
        The flow is computed here, in the browser, by a lattice-Boltzmann method. The tunnel is a grid of {plan.nx} × {plan.ny} square cells. At every step each cell
        hands the air it holds to its eight neighbours and then relaxes towards equilibrium; with small steps this gives the equations of an incompressible viscous
        fluid (the model of Zou and He, 1997). The section is every cell whose centre lies inside its outline, {whole(cells)} of them at this resolution, so its surface is a
        stair half a cell deep and the last cells of a sharp trailing edge are missing. The air meets that surface by bounce-back, half-way to the solid cell (Ladd, 1994).
      </p>
      <p style={{ margin: "0 0 8px" }}>
        The stream enters at the left at a fixed speed and leaves at the right at a fixed pressure, behind a stretch where the viscosity is raised so that eddies die
        out before they reach the outlet. The floor and the ceiling, {CHORDS_HIGH} chords apart, are smooth walls: they turn the air back without slowing it, and they
        hold the flow in more than open air would. A small extra viscosity is added where the air is sheared hardest (an eddy viscosity in proportion to the local rate
        of strain), to keep a grid this coarse stable. Away from the section, beyond half a chord from the box that holds it, the cells relax the part of their
        motion that carries sound at once: that gives the air a bulk viscosity (as Dellar proposed in 2001), so the pressure waves a start sends along the tunnel
        die out. Next to the section the plain rule is kept, and in a settled flow the section's lift and drag move by under 1 % with it.
      </p>
      <p style={{ margin: "0 0 8px" }} data-wt="benchmark">
        How far it has been checked: the same solver, with nothing added, is run on the DFG benchmark of the flow past a cylinder in a channel (reference values from
        the FeatFlow benchmark pages). With the cylinder only {C.cells} cells across, the steady drag at Reynolds number 20 comes out {signed(C.steadyDrag)} and the pressure
        difference across the cylinder {signed(C.steadyPressure)}. At Reynolds number 100 the eddies are shed at a frequency {signed(C.strouhal)}, the drag peaks {signed(C.dragPeak)} and
        the lift swings {Math.abs(C.liftSwing).toFixed(1)} % {C.liftSwing < 0 ? "less" : "more"} than the reference. The rule that damps the pressure waves, set round the
        cylinder as the tunnel sets it round the section, moves none of these by more than half a point. There is no such reference here for a wing section at
        Reynolds number {whole(plan.reynolds)}.
      </p>
      <p style={{ margin: "0 0 8px" }} data-wt="why-no-forces">
        Why no forces: the picture is at Reynolds number {whole(plan.reynolds)}{gap ? `, ${gap}` : ""}. At that Reynolds number the layer of air on the surface is thick and lets go
        early, so the lift is lower and the drag far higher than in flight. The shape of the flow is worth looking at; its numbers are not the wing's. The section's lift,
        drag and moment at the flight Reynolds number are under the controls, in The section in flight: computed by the solver of the Wing &amp; Aero tab's section polar, not read from this picture.
      </p>
      <p style={{ margin: 0 }}>
        The smoke: each line is drawn through particles let out one after another from one nozzle and carried by the computed velocity, as smoke from that nozzle
        would be. A line shows the smoke in it: fainter where the air has pulled it out long, stronger where it has bunched. The particles do not act on the
        flow. The colours: speed from rest to {SPEED_TOP} times the stream;
        pressure as the coefficient Cp, counted from the pressure of the stream where it enters, from −{SUCTION_TOP} (suction) to +1;
        vorticity up to {VORTICITY_TOP} stream speeds per chord either way, on a square-root scale so that a weak wake still shows.
      </p>
    </div>
  );
}

/* Three short cards on what to look for. */
export function WindTunnelNotes({ reynolds, flightRe }) {
  const gap = reynoldsGap(reynolds, flightRe);
  const card = (title, text) => (
    <div style={box()}>
      <div style={head()}>{title}</div>
      <div style={note()}>{text}</div>
    </div>
  );
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, marginTop: 10 }} data-wt="notes">
      {card("What the smoke shows", "Each white line is smoke from one nozzle of the rake at the left. Where the lines crowd together the air is moving faster; where they spread apart it has slowed. Behind the section the lines leave lower than they came in when it is lifting: the wing has turned the air downward.")}
      {card("Letting go", "Raise the angle and the smoke stops following the upper surface. It peels away and rolls up into eddies that are carried downstream, one after another. Pulsed smoke shows how fast each part of the wake is moving.")}
      {card("Not the wing's numbers", `This picture is at a Reynolds number ${gap ?? "far lower than flight"}. The air lets go of the surface at a lower angle here than on the wing in flight, so read the picture for the shape of the flow and take lift and drag from The section in flight under the controls, computed as the Wing & Aero tab's section polar is.`)}
    </div>
  );
}

export function WindTunnelPanel({ SR }) {
  const flightRe = SR?.Re_ > 0 ? SR.Re_ : null;
  const [kind, setKind] = useState("naca");
  /* The tunnel starts with the sized wing's own section when the design has a wing and the generator makes that
     section; with NACA 2412 otherwise. (The sizing names a section on a layout without a wing too: it is no wing of
     that aircraft, so it is not taken.) */
  const [digits, setDigits] = useState(() => { const m = /^NACA\s+(\d{4,5})$/i.exec(SR?.selAF?.name ?? ""); return flightRe && m && nacaDigits(m[1]).ok ? m[1] : "2412"; });
  const [file, setFile] = useState(null);
  const [angle, setAngle] = useState(DEFAULTS.angle);
  const [grid, setGrid] = useState(DEFAULTS.grid);
  const [reynolds, setReynolds] = useState(DEFAULTS.reynolds);
  const [nozzles, setNozzles] = useState(DEFAULTS.nozzles);
  const [fieldKind, setFieldKind] = useState(DEFAULTS.field);
  const [smokeOn, setSmokeOn] = useState(true), [pulse, setPulse] = useState(false), [vectors, setVectors] = useState(false);
  const [playing, setPlaying] = useState(() => !stillWanted());
  const [epoch, setEpoch] = useState(0);
  const [how, setHow] = useState(false);
  /* the guide: open by itself on the first visit in this browser, and from the "?" button */
  const [guide, setGuide] = useState(false);
  const guideButton = useRef(null);
  useEffect(() => {
    if (guideSeen()) return undefined;
    const t = setTimeout(() => setGuide(true), GUIDE_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  const [status, setStatus] = useState({ total: 0, restarts: 0, cells: 0, error: null });
  const canvas = useRef(null), wrap = useRef(null), sim = useRef({}), live = useRef({});

  /* the section asked for; the tunnel keeps the last one that could be made */
  const section = useMemo(() => {
    if (kind === "naca") {
      const d = nacaDigits(digits);
      if (!d.ok) return { ok: false, error: d.error };
      const g = nacaPoints(d.digits);
      return { ok: true, label: d.label, digits: d.digits, x: g.x, z: g.z };
    }
    if (!file) return { ok: false, error: "Choose a coordinate file." };
    if (!file.ok) return { ok: false, error: file.error };
    return { ok: true, label: file.name, x: file.x, z: file.z };
  }, [kind, digits, file]);
  const [shown, setShown] = useState(section);
  useEffect(() => { if (section.ok) setShown(section); }, [section]);
  const readFile = (f) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setFile(parseAirfoilFile(String(r.result ?? "")));
    r.onerror = () => setFile({ ok: false, error: "The file could not be read." });
    r.readAsText(f);
  };

  const plan = useMemo(() => tunnelPlan({ grid, reynolds }), [grid, reynolds]);
  live.current = { shown, angle, nozzles, pulse, playing };

  /* a lattice, its section and its smoke: made again when the grid or the Reynolds number changes, or on Reset */
  useEffect(() => {
    const s = sim.current, now = live.current, N = plan.nx * plan.ny;
    const body = now.shown.ok ? bodyMask(plan, now.shown, now.angle) : { solid: new Uint8Array(N), cells: 0 };
    s.plan = plan;
    s.F = { nx: plan.nx, ny: plan.ny, ux: new Float32Array(N).fill(plan.speed), uy: new Float32Array(N), rho: new Float32Array(N).fill(1), solid: body.solid, speed: plan.speed, chord: plan.chord };
    s.path = now.shown.ok ? sectionPath(plan, now.shown, now.angle) : [];
    s.maskFor = { plan, shown: now.shown, angle: now.angle };
    s.smoke = createSmoke({ nx: plan.nx, ny: plan.ny, speed: plan.speed, nozzles: now.nozzles, pulse: now.pulse, pulsePeriod: plan.pulsePeriod });
    s.smoke.reset(body.solid);
    s.fresh = null; s.got = false; s.total = 0; s.restarts = 0; s.image = null; s.dirty = true; s.G = null;
    setStatus({ total: 0, restarts: 0, cells: body.cells, error: null });
    if (typeof Worker === "undefined") { setStatus((q) => ({ ...q, error: "This browser cannot run the flow in the background, so the picture stays still." })); return undefined; }
    const w = new Worker(new URL("./flow-lbm-worker.js", import.meta.url), { type: "module" });
    s.worker = w;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { if (live.current.playing && !document.hidden) w.postMessage({ type: "run" }); }
      else if (m.type === "field") s.fresh = m;
    };
    w.onerror = (e) => setStatus((q) => ({ ...q, error: `The flow could not be computed: ${e.message || "the worker stopped"}.` }));
    w.postMessage({ type: "init", nx: plan.nx, ny: plan.ny, speed: plan.speed, chord: plan.chord, reynolds: plan.reynolds, eddy: plan.eddy, sponge: plan.sponge, calm: plan.calm, solid: body.solid });
    return () => { w.terminate(); if (s.worker === w) s.worker = null; };
  }, [plan, epoch]);

  /* the section or its angle changed: the outline turns at once, the cells follow a moment later */
  useEffect(() => {
    const s = sim.current;
    if (!s.plan || !shown.ok) return undefined;
    if (s.maskFor.plan === s.plan && s.maskFor.shown === shown && s.maskFor.angle === angle) return undefined;
    s.path = sectionPath(s.plan, shown, angle); s.dirty = true;
    const t = setTimeout(() => {
      const body = bodyMask(s.plan, shown, angle);
      s.F.solid = body.solid; s.maskFor = { plan: s.plan, shown, angle }; s.dirty = true;
      s.worker?.postMessage({ type: "solid", solid: body.solid });
      setStatus((q) => ({ ...q, cells: body.cells }));
    }, 30);
    return () => clearTimeout(t);
  }, [shown, angle]);

  /* the rake: a new count of nozzles starts new smoke; in a flow already disturbed it grows from the rake */
  useEffect(() => {
    const s = sim.current;
    if (!s.smoke) return;
    if (s.smoke.nozzles !== nozzles) {
      s.smoke = createSmoke({ nx: s.plan.nx, ny: s.plan.ny, speed: s.plan.speed, nozzles, pulse, pulsePeriod: s.plan.pulsePeriod });
      if (s.got) s.smoke.clear(); else s.smoke.reset(s.F.solid);
    }
    s.smoke.pulse = pulse; s.dirty = true;
  }, [nozzles, pulse]);

  /* run and pause, and no computing while the page is hidden */
  useEffect(() => {
    const s = sim.current;
    const tell = () => { s.worker?.postMessage({ type: live.current.playing && !document.hidden ? "run" : "pause" }); s.dirty = true; };
    tell();
    document.addEventListener("visibilitychange", tell);
    return () => document.removeEventListener("visibilitychange", tell);
  }, [playing]);

  useEffect(() => { sim.current.dirty = true; }, [fieldKind, smokeOn, vectors]);

  /* the canvas follows the width it is given */
  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    const fit = () => { sim.current.width = el.clientWidth; sim.current.G = null; sim.current.dirty = true; };
    fit();
    if (!window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* one frame: take the newest field, move the smoke through it, say it was taken, draw */
  const view = useRef({});
  view.current = { fieldKind, smokeOn, vectors, playing };
  useEffect(() => {
    let raf = 0, told = 0;
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const s = sim.current, cv = canvas.current, v = view.current;
      if (!cv || !s.F || !(s.width > 0)) return;
      const m = s.fresh;
      if (m) {
        s.fresh = null;
        s.F.ux = m.ux; s.F.uy = m.uy; s.F.rho = m.rho; s.total = m.total;
        if (m.restarted) { s.restarts++; s.smoke.reset(s.F.solid); } else s.smoke.advance(m.steps, s.F);
        s.got = true; s.dirty = true; s.painted = null;
        s.worker?.postMessage({ type: "ack" });
        if (t - told > 250) { told = t; setStatus((q) => (q.total === s.total && q.restarts === s.restarts ? q : { ...q, total: s.total, restarts: s.restarts })); }
      }
      if (!s.dirty && !v.playing) return;
      s.dirty = false;
      if (!s.G) {
        const G = stageGeometry(s.width, s.plan.nx, s.plan.ny, window.devicePixelRatio);
        cv.width = Math.round(G.W * G.d); cv.height = Math.round(G.H * G.d); cv.style.height = `${G.H}px`;
        s.G = G;
      }
      const G = s.G, cx = cv.getContext("2d");
      cx.setTransform(G.d, 0, 0, G.d, 0, 0);
      drawTunnel(cx, G, v.playing ? t / 160 : 0.6);
      cx.save();
      cx.beginPath(); cx.rect(G.x0, G.y0, G.nx * G.s, G.ny * G.s); cx.clip();
      if (v.fieldKind !== "none") {
        if (!s.image) { const off = document.createElement("canvas"); off.width = G.nx; off.height = G.ny; const octx = off.getContext("2d"); s.image = { off, octx, data: octx.createImageData(G.nx, G.ny) }; s.painted = null; }
        if (s.painted !== v.fieldKind) { paintField(v.fieldKind, s.F, s.image.data.data); s.image.octx.putImageData(s.image.data, 0, 0); s.painted = v.fieldKind; }
        cx.imageSmoothingEnabled = true;
        cx.drawImage(s.image.off, G.x0, G.y0, G.nx * G.s, G.ny * G.s);
      }
      drawTurntable(cx, G, s.plan);
      if (v.smokeOn) drawSmoke(cx, G, smokeLayer(s, G, s.smoke));
      if (v.vectors) drawVectors(cx, G, s.F);
      if (s.path.length) drawSection(cx, G, s.path);
      cx.restore();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const banner = pictureBanner(plan.reynolds, flightRe);
  const ramp = fieldKind === "speed" ? SPEED_RAMP : SIGNED_RAMP;
  const travelled = status.total * plan.speed / plan.chord;
  return (
    <Panel title="Wind Tunnel — Smoke Picture of a Section">
      <div data-wind-tunnel="panel">
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }} data-wt="toolbar">
          <div role="group" aria-label="Field" style={group()}>
            <span style={groupName()}>Field</span>
            {FIELDS.map(([k, name]) => <button key={k} type="button" aria-pressed={fieldKind === k} onClick={() => setFieldKind(k)} style={chip(fieldKind === k)} data-wt-field={k}>{name}</button>)}
          </div>
          <div role="group" aria-label="Show" style={group()}>
            <span style={groupName()}>Show</span>
            <button type="button" aria-pressed={smokeOn} onClick={() => setSmokeOn(!smokeOn)} style={chip(smokeOn)} data-wt="smoke">Smoke lines</button>
            <button type="button" aria-pressed={pulse} onClick={() => setPulse(!pulse)} style={chip(pulse)} data-wt="pulse">Pulsed smoke</button>
            <button type="button" aria-pressed={vectors} onClick={() => setVectors(!vectors)} style={chip(vectors)} data-wt="vectors">Arrows</button>
          </div>
          <div style={group()}>
            <button type="button" aria-pressed={playing} onClick={() => setPlaying(!playing)} style={chip(playing)} data-wt="play">{playing ? "❚❚ Pause" : "▶ Run"}</button>
            <button type="button" onClick={() => setEpoch(epoch + 1)} style={chip(false)} data-wt="reset">Reset flow</button>
            <button type="button" aria-expanded={how} onClick={() => setHow(!how)} style={chip(how)} data-wt="how">How is this made?</button>
            <button type="button" ref={guideButton} aria-label="Show the guide" title="Guide" aria-haspopup="dialog" onClick={() => setGuide(true)} style={{ ...chip(guide), minWidth: 32, fontWeight: 700 }} data-wt="guide">?</button>
          </div>
        </div>

        <div ref={wrap} style={{ background: WALL, borderRadius: 6, overflow: "hidden", minHeight: 120 }} data-wt="stage">
          <div style={{ position: "relative" }} data-wt="picture">
          <canvas ref={canvas} role="img" style={{ display: "block", width: "100%" }} data-wt="canvas"
            aria-label={`Smoke lines past ${shown.ok ? shown.label : "a section"} at ${angleWords(angle)} in a two-dimensional tunnel, at Reynolds number ${whole(plan.reynolds)}`} />
          {fieldKind !== "none" && (
            <div style={onStage({ left: CORNER.side, top: CORNER.top, ...PLATE, fontSize: 12, color: STAGE_MUTED })} data-wt="legend">
              <div style={{ color: STAGE_INK, fontWeight: 600, marginBottom: 3, whiteSpace: "nowrap" }}>{FIELD_TITLE[fieldKind]}</div>
              <div style={{ width: 180, height: 9, borderRadius: 2, background: rampCss(ramp), border: "1px solid rgba(255,255,255,.18)" }} />
              <div style={{ display: "flex", justifyContent: "space-between", width: 180, gap: 8, marginTop: 2, fontSize: 11, whiteSpace: "nowrap" }}><span>{FIELD_LEGEND[fieldKind][0]}</span><span style={{ textAlign: "right" }}>{FIELD_LEGEND[fieldKind][1]}</span></div>
            </div>
          )}
          <div style={onStage({ right: CORNER.side, top: CORNER.top, ...PLATE, color: STAGE_INK, fontSize: 13, fontWeight: 600, textAlign: "right" })} data-wt="plate">
            <div>{shown.ok ? shown.label : "No section"} · {angleWords(angle)}</div>
            <div style={{ fontWeight: 400, fontSize: 11, color: STAGE_MUTED }}>2D · Reynolds number {whole(plan.reynolds)}</div>
          </div>
          {/* on the test section's floor, not in the middle of the picture: a paused picture is one being looked at */}
          {!playing && <div style={onStage({ left: "50%", bottom: CORNER.top, transform: "translateX(-50%)", ...PLATE, padding: "6px 12px", color: STAGE_INK, fontSize: 13, whiteSpace: "nowrap" })} data-wt="paused">Paused. Press Run to start the air.</div>}
          </div>
          {/* under the picture, not on it: on a narrow screen the line takes two rows, and it would lie across the flow */}
          <div style={{ padding: "5px 12px 8px", fontFamily: SANS, fontSize: 13, lineHeight: 1.35, color: STAGE_MUTED }} data-wt="banner">{banner}</div>
        </div>

        <div style={{ ...note(), fontFamily: MONO, fontSize: T.micro, marginTop: 6 }} data-wt="status">
          {plan.nx} × {plan.ny} cells · section {whole(status.cells)} cells, chord {plan.chord} · step {whole(status.total)} · the stream has gone {travelled.toFixed(1)} chords since the start
          {status.restarts > 0 && <span style={{ color: SC.amber }} data-wt="restarted"> · the computation broke down {status.restarts === 1 ? "once" : `${status.restarts} times`} and was started again from an undisturbed stream</span>}
        </div>
        {fieldKind === "pressure" && <div style={{ ...note(), marginTop: 4 }} data-wt="pressure-note">{PRESSURE_NOTE}</div>}
        {status.error && <div style={{ ...note(), color: SC.red, marginTop: 4 }} data-wt="error">{status.error}</div>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 10, marginTop: 10 }} data-wt="controls">
          <div style={box()}>
            <div style={head()}>Section</div>
            <div role="group" aria-label="Where the section comes from" style={{ ...group(), marginBottom: 8 }}>
              <button type="button" aria-pressed={kind === "naca"} onClick={() => setKind("naca")} style={chip(kind === "naca")}>NACA number</button>
              <button type="button" aria-pressed={kind === "file"} onClick={() => setKind("file")} style={chip(kind === "file")}>Coordinate file</button>
            </div>
            {kind === "naca" ? (
              <>
                <label style={lab()}>NACA 4 or 5 digits
                  <input type="text" inputMode="numeric" value={digits} onChange={(e) => setDigits(e.target.value)} style={field()} data-wt="digits" />
                </label>
                <div style={{ ...group(), marginTop: 6 }}>
                  {QUICK.map((q) => <button key={q} type="button" aria-pressed={digits === q} onClick={() => setDigits(q)} style={chip(digits === q)}>{q}</button>)}
                </div>
              </>
            ) : (
              <label style={lab()}>A .dat file of x and y pairs (Selig or Lednicer layout)
                <input type="file" accept=".dat,.txt,text/plain" onChange={(e) => readFile(e.target.files?.[0])} style={{ fontSize: T.label, color: SC.text, fontFamily: MONO }} data-wt="file" />
              </label>
            )}
            {!section.ok && <div style={{ ...note(), color: SC.red, marginTop: 6 }} data-wt="section-error">{section.error}{shown.ok ? ` The tunnel still holds ${shown.label}.` : ""}</div>}
          </div>

          <div style={box()}>
            <div style={head()}>Angle of attack</div>
            <label style={lab()}>
              <span>Nose up from the stream: <strong style={{ color: SC.text, fontFamily: MONO }} data-wt="angle-value">{angleWords(angle)}</strong></span>
              <input type="range" min={ANGLES.min} max={ANGLES.max} step={ANGLES.step} value={angle} onChange={(e) => setAngle(clampAngle(e.target.value))} style={{ width: "100%", accentColor: SC.blue }} data-wt="angle" />
            </label>
            <div style={{ ...note(), marginTop: 6 }}>The section turns about its quarter-chord point. The cells freed behind it start as still air, so the flow takes a moment to settle after each change.</div>
          </div>

          <div style={box()}>
            <div style={head()}>Picture</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={lab()}>Reynolds number
                <select value={reynolds} onChange={(e) => setReynolds(Number(e.target.value))} style={field()} data-wt="reynolds">
                  {PICTURE_REYNOLDS.map((r) => <option key={r} value={r}>{whole(r)}</option>)}
                </select>
              </label>
              <label style={lab()}>Resolution
                <select value={grid} onChange={(e) => setGrid(e.target.value)} style={field()} data-wt="grid">
                  {GRIDS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                </select>
              </label>
            </div>
            <label style={{ ...lab(), marginTop: 8 }}>
              <span>Smoke nozzles: <strong style={{ color: SC.text, fontFamily: MONO }}>{nozzles}</strong></span>
              <input type="range" min={NOZZLES.min} max={NOZZLES.max} step={NOZZLES.step} value={nozzles} onChange={(e) => setNozzles(Number(e.target.value))} style={{ width: "100%", accentColor: SC.blue }} data-wt="nozzles" />
            </label>
            <div style={{ ...note(), marginTop: 6 }}>These set the picture only. A finer grid is sharper and runs slower; the flow starts again when either is changed.</div>
          </div>
        </div>

        <WindTunnelForces section={shown} angle={angle} SR={SR} />
        {how && <WindTunnelMethod plan={plan} cells={status.cells} flightRe={flightRe} />}
        <WindTunnelNotes reynolds={plan.reynolds} flightRe={flightRe} />
        {guide && <WindTunnelGuide onClose={() => { setGuide(false); guideButton.current?.focus(); }} />}
      </div>
    </Panel>
  );
}
