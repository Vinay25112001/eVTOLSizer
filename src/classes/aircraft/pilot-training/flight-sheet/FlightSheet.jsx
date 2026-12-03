/* =====================================================================
   FLIGHT SHEET — a live 3D drafting sheet for the two modules' physics
   =====================================================================
   The React shell: controls, procedures, telemetry, the V-n panel and the
   caveats. The 3D scene (scene.js, three.js) is fetched with a dynamic
   import() only when this view opens, so the rest of the Sizer never
   downloads it, and a server render shows the shell with a placeholder.

   Every number here comes from model.js, which computes it with
   physics.js from the training context. Speeds stay in knots (KCAS) in
   both unit systems; masses, areas, lengths and pressures follow the
   studio's unit toggle. Sea level, standard day: TAS = CAS.
   ===================================================================== */
import { useEffect, useMemo, useRef, useState } from "react";
import { SC, DARK } from "../../../../lib/theme.js";
import { T, S, MONO } from "../../../../ui/tokens.js";
import { useUnitSystem } from "../../../../lib/unit-system.jsx";
import { convertDisplay, convertText } from "../../../../lib/units.js";
import { CitationList, SourceNote } from "../SourcesPanel.jsx";
import { sheetAircraft, flightState, speedRange, PROCEDURES, SHEET_REFS, SHEET_BANK_MAX_DEG, SHEET_WEIGHT_MIN_PCT, SHEET_WEIGHT_MAX_PCT } from "./model.js";

/* Panel palettes for the two sheets. Text colours clear 4.5:1 on their
   own paper (light: drafting paper; dark: blueprint). */
const UI = {
  light: { paper: "#ebe4d2", panel: "rgba(240,234,218,0.93)", ink: "#26251f", mute: "#5f5a4c", rule: "rgba(38,37,31,0.3)", grid: "rgba(38,37,31,0.07)", gridMajor: "rgba(38,37,31,0.15)",
           acc: "#a8401a", accFill: "#df5f28", olive: "#4d5c27", warn: "#b3261e", amber: "#8a5a00", warnBg: "rgba(179,38,30,0.12)", amberBg: "rgba(183,121,31,0.14)", track: "rgba(38,37,31,0.18)" },
  dark:  { paper: "#0f2238", panel: "rgba(15,34,56,0.92)", ink: "#cfe0f2", mute: "#9fb6cf", rule: "rgba(207,224,242,0.32)", grid: "rgba(207,224,242,0.06)", gridMajor: "rgba(207,224,242,0.13)",
           acc: "#ff9a66", accFill: "#ff8a4c", olive: "#b5d07a", warn: "#ff7a6e", amber: "#f0c24a", warnBg: "rgba(255,107,94,0.16)", amberBg: "rgba(240,194,74,0.14)", track: "rgba(207,224,242,0.2)" },
};
const VIEW_NAMES = [["iso", "Iso"], ["front", "Front"], ["side", "Side"], ["top", "Top"], ["chase", "Chase"]];
const RENDERS = [["shaded", "Shaded"], ["line", "Line"], ["xray", "X-ray"]];
const SHOWS = [["forces", "Forces"], ["wind", "Airflow"], ["dims", "Angles"], ["track", "Track"]];
const fx = (x, d = 1) => (typeof x === "number" && Number.isFinite(x) ? x.toFixed(d) : "—");
const grp = (x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x).toLocaleString("en-US") : "—");

const CSS = `
.fs-root{position:relative;font-family:${MONO};color:var(--fs-ink)}
.fs-root:fullscreen{background:var(--fs-paper);overflow:auto;padding:0}
.fs-stage{position:relative;overflow:hidden;border:1px solid var(--fs-rule);background-color:var(--fs-paper);
  background-image:linear-gradient(var(--fs-gridM) 1px,transparent 1px),linear-gradient(90deg,var(--fs-gridM) 1px,transparent 1px),linear-gradient(var(--fs-grid) 1px,transparent 1px),linear-gradient(90deg,var(--fs-grid) 1px,transparent 1px);
  background-size:100px 100px,100px 100px,20px 20px,20px 20px}
.fs-stage canvas.fs-gl{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}
.fs-panel{background:var(--fs-panel);border:1px solid var(--fs-rule);padding:8px 10px;font-size:11px;line-height:1.35}
.fs-h{font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--fs-mute);margin:0 0 4px;font-weight:500}
.fs-h.fs-sym{text-transform:none;letter-spacing:.03em}
.fs-btn{font:inherit;font-size:10.5px;color:var(--fs-ink);background:transparent;border:1px solid var(--fs-rule);padding:3px 7px;cursor:pointer;border-radius:2px}
.fs-btn[aria-pressed=true]{background:var(--fs-ink);color:var(--fs-paper);border-color:var(--fs-ink)}
.fs-btn:disabled{opacity:.45;cursor:default}
.fs-root :focus-visible{outline:2px solid var(--fs-acc);outline-offset:2px}
.fs-range{width:100%;accent-color:var(--fs-accFill);margin:2px 0 6px}
.fs-lbl{position:absolute;transform:translate(-50%,-50%);font:500 11px/1.25 ${MONO};color:var(--fs-ink);background:var(--fs-panel);padding:2px 6px;border:1px solid var(--fs-rule);white-space:nowrap;pointer-events:none}
.fs-lbl small{display:block;font-size:9.5px;color:var(--fs-mute);letter-spacing:.03em}
.fs-lbl.acc{color:var(--fs-acc);border-color:var(--fs-acc)}
.fs-lbl.olive{color:var(--fs-olive)}
.fs-cell{border-left:1px solid var(--fs-rule);padding:2px 8px;min-width:0}
.fs-cell b{display:block;font-size:14px;font-weight:500;white-space:nowrap}
.fs-cell b small{font-size:9.5px;color:var(--fs-mute);font-weight:400}
.fs-proc{display:grid;grid-template-columns:18px 1fr;gap:0 6px;text-align:left;width:100%;margin:0 0 3px}
.fs-proc i{grid-column:2;font-style:normal;color:var(--fs-mute);font-size:9.5px}
.fs-proc[aria-pressed=true] i{color:var(--fs-paper)}
`;

function Cell({ label, value, unit, convert = false, tone }) {
  const { system } = useUnitSystem();
  let v = value, u = unit;
  if (convert && v !== "—") ({ value: v, unit: u } = convertDisplay(v, u, system));
  return (
    <div className="fs-cell">
      <div className="fs-h fs-sym" style={{ margin: 0 }}>{label}</div>
      <b style={tone ? { color: tone } : undefined}>{v}{u ? <small> {u}</small> : null}</b>
    </div>
  );
}

function Slider({ id, label, value, shown, min, max, step, onChange }) {
  return (
    <label htmlFor={id} style={{ display: "block" }}>
      <span style={{ display: "flex", justifyContent: "space-between" }}><span className="fs-h" style={{ margin: 0 }}>{label}</span><b style={{ fontWeight: 500 }}>{shown}</b></span>
      <input id={id} className="fs-range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/* V-n panel: the stall boundary n = (V / Vs)² at design gross (dashed)
   and at the current weight (solid), the stalled region beyond it, the
   Sizer's limit load factor when it is available, and the trace. */
function drawVn(canvas, { ac, s, trail, ui, vMax }) {
  const ctx = canvas?.getContext?.("2d");
  if (!ctx || !s) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const L = 26, R = 14, Tp = 8, B = 22, NY = 4;
  const X = (v) => L + (W - L - R) * v / vMax, Y = (n) => H - B - (H - Tp - B) * n / NY;
  ctx.font = `9px ${MONO}`; ctx.lineWidth = 1;
  for (let n = 0; n <= NY; n++) { ctx.strokeStyle = ui.grid; ctx.beginPath(); ctx.moveTo(L, Y(n)); ctx.lineTo(W - R, Y(n)); ctx.stroke(); ctx.fillStyle = ui.mute; ctx.fillText(String(n), L - 10, Y(n) + 3); }
  for (let v = 0; v <= vMax; v += 20) { ctx.strokeStyle = ui.grid; ctx.beginPath(); ctx.moveTo(X(v), Tp); ctx.lineTo(X(v), H - B); ctx.stroke(); ctx.fillStyle = ui.mute; ctx.textAlign = "center"; ctx.fillText(String(v), X(v), H - B + 11); ctx.textAlign = "left"; }
  ctx.textAlign = "right"; ctx.fillText("KCAS", W - 2, H - 2); ctx.textAlign = "left";
  ctx.fillText("n", 2, Tp + 8);   /* upright: a rotated n reads as ⊂ */
  ctx.save(); ctx.beginPath(); ctx.moveTo(X(0), Y(0));
  for (let v = 0; v <= vMax; v += 1) { const n = (v / s.vsW) ** 2; if (n > NY) { ctx.lineTo(X(s.vsW * 2), Y(NY)); break; } ctx.lineTo(X(v), Y(n)); }
  ctx.lineTo(X(0), Y(NY)); ctx.closePath(); ctx.clip();
  ctx.strokeStyle = ui.warnBg; for (let k = -H; k < W; k += 6) { ctx.beginPath(); ctx.moveTo(k, H); ctx.lineTo(k + H, 0); ctx.stroke(); }
  ctx.restore();
  const curve = (vs, dash, color, lw) => {
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.beginPath(); let first = true;
    for (let v = 0; v <= vMax; v += 0.5) { const n = (v / vs) ** 2; if (n > NY) break; first ? ctx.moveTo(X(v), Y(n)) : ctx.lineTo(X(v), Y(n)); first = false; }
    ctx.stroke(); ctx.setLineDash([]);
  };
  curve(ac.stallLandingKt, [4, 3], ui.mute, 1);
  curve(s.vsW, [], ui.ink, 1.6);
  if (ac.limitLoadFactor !== null && ac.limitLoadFactor <= NY) {
    ctx.setLineDash([1, 3]); ctx.strokeStyle = ui.ink; ctx.beginPath(); ctx.moveTo(L, Y(ac.limitLoadFactor)); ctx.lineTo(W - R, Y(ac.limitLoadFactor)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = ui.mute; ctx.fillText(`limit ${ac.limitLoadFactor.toFixed(1)} · Sizer`, W - R - 84, Y(ac.limitLoadFactor) - 3);
  }
  ctx.strokeStyle = ui.accFill; ctx.globalAlpha = 0.55; ctx.beginPath();
  trail.forEach(([v, n], i) => (i ? ctx.lineTo(X(v), Y(Math.min(n, NY))) : ctx.moveTo(X(v), Y(Math.min(n, NY))))); ctx.stroke(); ctx.globalAlpha = 1;
  const px = X(s.speedKt), py = Y(Math.min(s.n, NY));
  ctx.strokeStyle = ui.mute; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(px, H - B); ctx.lineTo(px, py); ctx.lineTo(L, py); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = s.stalled ? ui.warn : ui.accFill; ctx.strokeStyle = ui.ink; ctx.beginPath(); ctx.arc(px, py, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = ui.warn; ctx.fillText("stalled", X(4), Y(3.4));
}

export default function FlightSheet({ tc }) {
  /* The training context is rebuilt on every parent render; the scene is
     keyed on the VALUES, so it remounts only when the trainer is re-sized. */
  const sa0 = sheetAircraft(tc), acKey = sa0.ok ? JSON.stringify(sa0.ac) : "";
  const sa = useMemo(() => sa0, [acKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const { system } = useUnitSystem();
  const dark = SC.bg === DARK.bg;
  const ui = UI[dark ? "dark" : "light"];
  const ac = sa.ok ? sa.ac : null;
  const range = ac ? speedRange(ac) : { min: 0, max: 0 };
  const [controls, setControls] = useState(() => ({ speedKt: ac ? Math.round(1.75 * ac.stallLandingKt) : 0, bankDeg: 30, weightPct: 100 }));
  const [show, setShow] = useState({ forces: true, wind: true, dims: true, track: true });
  const [render, setRender] = useState("shaded");
  const [view, setView] = useState("iso");
  const [paused, setPaused] = useState(false);
  const [procId, setProcId] = useState(null);
  const [snap, setSnap] = useState(null);
  const [load, setLoad] = useState({ phase: "idle", message: "" });
  const [wide, setWide] = useState(true);
  const [full, setFull] = useState(false);
  const [callout, setCallout] = useState(null);
  const rootRef = useRef(null), stageRef = useRef(null), canvasRef = useRef(null), labelRef = useRef(null), leaderRef = useRef(null), vnRef = useRef(null);
  const cellRefs = { front: useRef(null), side: useRef(null), top: useRef(null) };
  const apiRef = useRef(null), lastStall = useRef(null), calloutTimer = useRef(null);
  const ctrl = useRef({ ...controls, proc: null, procT: 0, timeScale: 1, show, render, view, dark, convert: null }).current;
  ctrl.convert = (v, u) => convertDisplay(v, u, system);
  ctrl.dark = dark;

  /* mount the scene once, lazily */
  useEffect(() => {
    if (!ac || typeof window === "undefined") return undefined;
    let cancelled = false;
    setLoad({ phase: "loading", message: "" });
    import("./scene.js").then((mod) => {
      if (cancelled) return;
      try {
        apiRef.current = mod.mountFlightScene({
          canvas: canvasRef.current, labelLayer: labelRef.current, leaderSvg: leaderRef.current, ac, ctrl,
          cells: { front: cellRefs.front.current, side: cellRefs.side.current, top: cellRefs.top.current },
          onTick: (s) => {
            setSnap(s);
            if (s.procId || s.procDone) setControls(s.controls);
            if (s.procDone) setProcId(null);
          },
        });
        setLoad({ phase: "ready", message: "" });
      } catch (e) {
        setLoad({ phase: "error", message: "The 3D view needs WebGL, which this browser did not provide. The controls, numbers and V-n panel still work." });
      }
    }).catch(() => { if (!cancelled) setLoad({ phase: "error", message: "The 3D view could not be loaded. The controls, numbers and V-n panel still work." }); });
    return () => { cancelled = true; apiRef.current?.dispose(); apiRef.current = null; };
  }, [acKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* layout: overlay panels on a wide sheet, stacked below on a narrow one */
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === "undefined" || !window.ResizeObserver) return undefined;
    const ro = new window.ResizeObserver(() => { setWide(el.clientWidth >= 980); apiRef.current?.measure(); });
    ro.observe(el);
    const onFs = () => { setFull(document.fullscreenElement === el); setTimeout(() => apiRef.current?.measure(), 60); };
    document.addEventListener("fullscreenchange", onFs);
    return () => { ro.disconnect(); document.removeEventListener("fullscreenchange", onFs); };
  }, []);
  useEffect(() => { apiRef.current?.measure(); }, [wide, full, load.phase]);
  useEffect(() => { apiRef.current?.setTheme(dark); }, [dark]);

  const live = (snap && snap.state) || (ac ? flightState(ac, controls) : null);
  useEffect(() => { if (ac && live) drawVn(vnRef.current, { ac, s: live, trail: snap?.vnTrail ?? [], ui, vMax: Math.ceil(range.max / 20) * 20 }); });
  useEffect(() => {
    const ev = snap?.stallEvent;
    if (!ev || ev.at === lastStall.current) return;
    lastStall.current = ev.at; setCallout(ev);
    clearTimeout(calloutTimer.current);
    calloutTimer.current = setTimeout(() => setCallout(null), 9000);
  }, [snap]);
  useEffect(() => () => clearTimeout(calloutTimer.current), []);

  if (!sa.ok) {
    return <div style={{ fontSize: T.body, color: SC.muted, padding: S.md, border: `1px solid ${SC.border}` }}>The flight sheet needs the trainer's sizing values. {sa.reason}</div>;
  }

  const setC = (patch) => {
    ctrl.proc = null; setProcId(null); Object.assign(ctrl, patch);
    setControls({ speedKt: ctrl.speedKt, bankDeg: ctrl.bankDeg, weightPct: ctrl.weightPct });
  };
  const toggleShow = (k) => setShow((s) => { const n = { ...s, [k]: !s[k] }; ctrl.show = n; return n; });
  const pickRender = (r) => { setRender(r); ctrl.render = r; apiRef.current?.setRender(r); };
  const pickView = (v) => { setView(v); ctrl.view = v; apiRef.current?.setView(v); };
  const pause = (p) => { setPaused(p); ctrl.timeScale = p ? 0 : 1; };
  const runProc = (p) => { ctrl.proc = p; ctrl.procT = 0; setProcId(p.id); setCallout(null); if (paused) pause(false); };
  const stopProc = () => { ctrl.proc = null; setProcId(null); };
  const running = PROCEDURES.find((p) => p.id === procId) ?? null;
  const prediction = running?.predict?.(ac) ?? null;
  const procEnd = running ? running.keys[running.keys.length - 1][0] : 1;

  const onKey = (e) => {
    const k = e.key, big = e.shiftKey ? 5 : 1, c = ctrl, tag = e.target.tagName;
    if ((tag === "INPUT" && k.startsWith("Arrow")) || (tag === "BUTTON" && (k === " " || k === "Enter")) || e.ctrlKey || e.metaKey || e.altKey) return;
    const done = () => e.preventDefault();
    if (k === "ArrowUp") { setC({ speedKt: Math.min(range.max, c.speedKt + big) }); done(); }
    else if (k === "ArrowDown") { setC({ speedKt: Math.max(range.min, c.speedKt - big) }); done(); }
    else if (k === "ArrowRight") { setC({ bankDeg: Math.min(SHEET_BANK_MAX_DEG, c.bankDeg + big) }); done(); }
    else if (k === "ArrowLeft") { setC({ bankDeg: Math.max(0, c.bankDeg - big) }); done(); }
    else if (k === "]") setC({ weightPct: Math.min(SHEET_WEIGHT_MAX_PCT, c.weightPct + 1) });
    else if (k === "[") setC({ weightPct: Math.max(SHEET_WEIGHT_MIN_PCT, c.weightPct - 1) });
    else if (/^[1-5]$/.test(k) && load.phase === "ready") runProc(PROCEDURES[Number(k) - 1]);
    else if (k === "Escape") stopProc();
    else if (k === "v" || k === "V") { const order = VIEW_NAMES.map(([v]) => v); pickView(order[(order.indexOf(view) + 1) % order.length]); }
    else if (k === " ") { pause(!paused); done(); }
    else if ("fF".includes(k)) toggleShow("forces"); else if ("aA".includes(k)) toggleShow("wind");
    else if ("dD".includes(k)) toggleShow("dims"); else if ("tT".includes(k)) toggleShow("track");
  };
  const goFull = () => { const el = rootRef.current; if (document.fullscreenElement) document.exitFullscreen?.(); else el?.requestFullscreen?.(); };

  const vars = { "--fs-paper": ui.paper, "--fs-panel": ui.panel, "--fs-ink": ui.ink, "--fs-mute": ui.mute, "--fs-rule": ui.rule, "--fs-grid": ui.grid, "--fs-gridM": ui.gridMajor,
    "--fs-acc": ui.acc, "--fs-accFill": ui.accFill, "--fs-olive": ui.olive };
  const stageH = full ? "100vh" : wide ? 700 : 440;
  const overlay = wide;
  const s = live;
  const turning = s && s.radiusFt !== null && !s.stalled;
  const wLb = ac.weightLb * controls.weightPct / 100;
  const wShown = convertDisplay(grp(wLb), "lb", system);
  const tone = s.stalled ? ui.warn : s.ratio > 0.9 ? ui.amber : undefined;
  const bankShown = snap ? snap.bankShownDeg : controls.bankDeg, alphaShown = snap ? snap.alphaDeg : s.alphaDeg;
  const hdg = snap ? String(Math.round(snap.headingDeg) % 360).padStart(3, "0") : "000";

  const controlsPanel = (
    <div className="fs-panel" style={overlay ? { position: "absolute", top: 12, left: 12, width: 262, maxHeight: "calc(100% - 24px)", overflow: "auto" } : {}}>
      <div className="fs-h">Controls · keys ← → ↑ ↓ [ ]</div>
      <Slider id="fs-speed" label="Airspeed" value={controls.speedKt} min={range.min} max={range.max} step={0.5} shown={`${fx(controls.speedKt)} KCAS`} onChange={(v) => setC({ speedKt: v })} />
      <Slider id="fs-bank" label="Bank, level turn" value={controls.bankDeg} min={0} max={SHEET_BANK_MAX_DEG} step={0.5} shown={`${fx(controls.bankDeg)}°`} onChange={(v) => setC({ bankDeg: v })} />
      <Slider id="fs-weight" label="Weight, % of design gross" value={controls.weightPct} min={SHEET_WEIGHT_MIN_PCT} max={SHEET_WEIGHT_MAX_PCT} step={1}
        shown={`${controls.weightPct} % · ${wShown.value} ${wShown.unit}`} onChange={(v) => setC({ weightPct: v })} />
      <div className="fs-h" style={{ marginTop: 6 }}>Procedures · keys 1-5</div>
      {PROCEDURES.map((p, i) => (
        <button key={p.id} type="button" className="fs-btn fs-proc" aria-pressed={procId === p.id} disabled={load.phase !== "ready"} onClick={() => (procId === p.id ? stopProc() : runProc(p))}>
          <span>{i + 1}</span><span>{p.title}</span><i>{p.note(ac)}</i>
        </button>
      ))}
      {running && (
        <div aria-live="polite" style={{ margin: "4px 0 6px" }}>
          <div style={{ height: 3, background: ui.track }}><div style={{ height: 3, width: `${Math.min(100, 100 * (snap?.procT ?? 0) / procEnd)}%`, background: ui.accFill }} /></div>
          {prediction && <div style={{ color: ui.acc, marginTop: 4 }}>{prediction.text}</div>}
        </div>
      )}
      <div className="fs-h" style={{ marginTop: 6 }}>Show</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {SHOWS.map(([k, l]) => <button key={k} type="button" className="fs-btn" aria-pressed={show[k]} onClick={() => toggleShow(k)}>{l}</button>)}
      </div>
      <div className="fs-h" style={{ marginTop: 6 }}>View · key V</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
        {VIEW_NAMES.map(([k, l]) => <button key={k} type="button" className="fs-btn" aria-pressed={view === k} onClick={() => pickView(k)}>{l}</button>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
        {RENDERS.map(([k, l]) => <button key={k} type="button" className="fs-btn" aria-pressed={render === k} onClick={() => pickRender(k)}>{l}</button>)}
        <button type="button" className="fs-btn" aria-pressed={paused} onClick={() => pause(!paused)}>{paused ? "Paused" : "Pause"}</button>
      </div>
    </div>
  );

  const telemetry = (
    <div className="fs-panel" style={overlay ? { position: "absolute", left: 286, right: 260, bottom: 12 } : { marginTop: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(104px, 1fr))", rowGap: 6 }}>
        <Cell label="Airspeed" value={fx(s.speedKt)} unit="KCAS" />
        <Cell label="Dynamic pressure q" value={fx(s.qPsf)} unit="lbf/ft²" convert />
        <Cell label="Load factor n" value={fx(s.n, 2)} unit="g" tone={s.n > 2 ? ui.amber : undefined} />
        <Cell label="CL needed" value={fx(s.clReq, 3)} unit="" tone={s.stalled ? ui.warn : undefined} />
        <Cell label={s.alphaComputed ? "α, illustrative" : "α, drawn"} value={fx(alphaShown)} unit="°" tone={tone} />
        <Cell label="Lift / weight" value={fx(s.liftOverW, 2)} unit="× W" tone={s.stalled ? ui.warn : undefined} />
        <Cell label="Vs at this weight" value={fx(s.vsW)} unit="KCAS" />
        <Cell label="Vs √n, this turn" value={fx(s.vsTurn)} unit="KCAS" />
        <Cell label="Margin V − Vs √n" value={`${s.marginKt >= 0 ? "+" : "−"}${fx(Math.abs(s.marginKt))}`} unit="KCAS" tone={s.marginKt < 0 ? ui.warn : s.marginKt < 5 ? ui.amber : undefined} />
        <Cell label="Turn radius" value={turning ? grp(s.radiusFt) : "—"} unit={turning ? "ft" : ""} convert={turning} />
        <Cell label="Rate of turn" value={turning ? fx(s.rateDegS) : "—"} unit={turning ? "°/s" : ""} />
        <Cell label="Time for 360°" value={turning ? fx(s.t360S, 0) : "—"} unit={turning ? "s" : ""} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <span className="fs-h fs-sym" style={{ margin: 0, whiteSpace: "nowrap" }}>CL needed / CLmax</span>
        <div style={{ flex: 1, height: 6, background: ui.track }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(100, 100 * s.ratio))} aria-label="CL needed as a share of CLmax">
          <div style={{ height: 6, width: `${Math.min(100, 100 * s.ratio)}%`, background: s.stalled ? ui.warn : s.ratio > 0.9 ? ui.amber : ui.ink }} />
        </div>
        <span style={{ whiteSpace: "nowrap" }}>{fx(s.clReq, 3)} / {fx(ac.clMaxLanding, 3)} = {fx(100 * s.ratio, 0)} %</span>
      </div>
    </div>
  );

  const cellBox = { position: "relative", height: 112, border: `1px solid ${ui.rule}` };
  /* The ortho views are WINDOWS onto the canvas, which clears and draws each
     cell itself, so only their caption strips are panels: a panel behind a
     cell would cover the render. */
  const vnBlock = (
    <div className="fs-panel" style={overlay ? {} : { marginTop: 8 }}>
      <div className="fs-h fs-sym">V-n · stall boundary n = (V / Vs)²</div>
      <canvas ref={vnRef} style={{ width: "100%", height: overlay ? 150 : 180, display: "block" }} role="img"
        aria-label={`V-n panel: ${fx(s.speedKt)} KCAS at load factor ${fx(s.n, 2)}; the stall boundary at this weight starts at ${fx(s.vsW)} KCAS`} />
      <div style={{ fontSize: 9.5, color: ui.mute }}>solid: this weight · dashed: design gross</div>
    </div>
  );
  const vnPanel = !overlay ? vnBlock : (
    <div style={{ position: "absolute", top: 12, right: 12, width: 236 }}>
      {[["front", "Front", `φ ${fx(bankShown)}° · L ${fx(s.liftOverW, 2)} W`], ["side", "Side", `α ${fx(alphaShown)}° · chord vs wind`],
        ["top", "Top", turning ? `R ${convertDisplay(grp(s.radiusFt), "ft", system).value} ${convertDisplay(grp(s.radiusFt), "ft", system).unit} · ${fx(s.rateDegS)}°/s` : s.stalled ? "stalled: no level turn" : "straight"]].map(([k, l, cap]) => (
        <div key={k} style={{ marginBottom: 6 }}>
          <div className="fs-panel" style={{ display: "flex", justifyContent: "space-between", padding: "3px 8px", borderBottom: 0 }}>
            <span className="fs-h" style={{ margin: 0 }}>{l} view</span><span style={{ fontSize: 10 }}>{cap}</span>
          </div>
          <div ref={cellRefs[k]} style={cellBox} />
        </div>
      ))}
      {vnBlock}
    </div>
  );

  return (
    <div ref={rootRef} className="fs-root" style={vars} tabIndex={0} onKeyDown={onKey} role="region" aria-label="Flight sheet">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div ref={stageRef} className="fs-stage" style={{ height: stageH }}>
        <canvas ref={canvasRef} className="fs-gl" aria-label="3D view of the trainer flying the controls set on this sheet" />
        <svg ref={leaderRef} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
        <div ref={labelRef} aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
        <div className="fs-panel" style={{ position: "absolute", top: 12, left: overlay ? 286 : 12, right: overlay ? 260 : 12, display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontWeight: 600, letterSpacing: ".06em" }}>TRAINER · FLIGHT SHEET</div>
            <div style={{ color: ui.mute }}>HDG {hdg}° · {fx(s.speedKt, 0)} KCAS · bank {fx(bankShown)}° · n {fx(s.n, 2)} · landing flaps · sea level ISA</div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
            <span style={{ border: `1px solid ${ui.acc}`, color: ui.acc, padding: "1px 6px", whiteSpace: "nowrap" }}>Sizer estimate — not POH data</span>
            <button type="button" className="fs-btn" onClick={goFull}>{full ? "Exit full screen" : "Full screen"}</button>
          </div>
        </div>
        {(s.stalled || s.ratio > 0.9) && (
          <div role="status" className="fs-panel" style={{ position: "absolute", top: 76, left: overlay ? 286 : 12, right: overlay ? 260 : 12, margin: "0 auto", maxWidth: 520, textAlign: "center",
            borderColor: s.stalled ? ui.warn : ui.amber, background: s.stalled ? ui.warnBg : ui.amberBg, color: s.stalled ? ui.warn : ui.amber, backdropFilter: "blur(2px)" }}>
            <b>{s.stalled ? "STALL — past the critical angle of attack" : "Approaching the critical angle of attack"}</b>
            <div style={{ color: ui.ink }}>{s.stalled
              ? `Level flight here needs CL ${fx(s.clReq, 2)}, more than CLmax ${fx(ac.clMaxLanding, 3)}. Reduce the angle of attack: less bank or more speed.`
              : `CL ${fx(100 * s.ratio, 0)} % of CLmax · ${fx(s.marginKt)} KCAS above Vs √n`}</div>
          </div>
        )}
        {callout && (
          <div role="status" className="fs-panel" style={{ position: "absolute", top: 146, left: overlay ? 286 : 12, right: overlay ? 260 : 12, margin: "0 auto", maxWidth: 520, textAlign: "center" }}>
            <b style={{ color: ui.warn }}>Stalled at φ {fx(callout.bankDeg)}°, n {fx(callout.n, 2)}</b>
            <div>Predicted φ = acos((Vs / V)²) = {fx(callout.predictedBankDeg)}°, where Vs √n = V = {fx(callout.speedKt)} KCAS at {fx(callout.weightPct, 0)} % weight</div>
          </div>
        )}
        {load.phase !== "ready" && (
          <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", color: ui.mute, textAlign: "center", maxWidth: 360 }}>
            {load.phase === "error" ? load.message : "Loading the 3D view…"}
          </div>
        )}
        {overlay && controlsPanel}
        {overlay && vnPanel}
        {overlay && telemetry}
      </div>
      {!overlay && <>{controlsPanel}{telemetry}{vnPanel}</>}
      <section style={{ fontFamily: "inherit", fontSize: T.label, color: SC.muted, lineHeight: 1.55, marginTop: S.md, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: S.lg }}>
        <div>
          <h4 style={{ fontSize: T.body, color: SC.text, margin: `0 0 ${S.xs}px` }}>Computed, from the handbook relations</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>n = 1 / cos φ, and CL needed = n W / (q S) at the Sizer's wing area.</li>
            <li>Vs at this weight = Vs √(W / W₀); in the turn Vs √n. The sheet shows a stall exactly when V &lt; Vs √n, which is CL needed &gt; CLmax.</li>
            <li>Turn radius R = V² / (g tan φ) and rate ω = g tan φ / V, at sea level on a standard day where true and calibrated airspeed agree. The 3D path is a circle of exactly that radius flown at that rate.</li>
            <li>Every Sizer value: weight, wing area, CLmax and Vs with landing flaps, and the limit load factor where it applies.</li>
          </ul>
          <SourceNote id="PHAK-5-39-a" />
        </div>
        <div>
          <h4 style={{ fontSize: T.body, color: SC.text, margin: `0 0 ${S.xs}px` }}>Drawn, not computed</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>α below the stall is read off module 1's illustrative lift curve, not this wing's polar. Past the stall, α, the nose drop, the buffet, the reduced lift and the separated wake are a picture of a stall.</li>
            <li>The airplane flies with landing flaps at every speed: it is the only configuration with a Sizer CLmax. No clean CLmax or flap speed is invented. Fly · yourself flies this trainer flaps up, on the Cessna 172S handbook's clean stall, so its stall speed reads higher than this sheet's.</li>
            <li>{convertText("Roll is smoothed to a trainer-like rate; the chord (5 ft), the airflow streaks, the propeller and the ground 500 ft below are drawing choices.", system)}</li>
            <li>No takeoff, landing, wind, engine or structural prediction.</li>
          </ul>
        </div>
        <div>
          <h4 style={{ fontSize: T.body, color: SC.text, margin: `0 0 ${S.xs}px` }}>Sources</h4>
          <CitationList refs={SHEET_REFS} compact />
        </div>
      </section>
    </div>
  );
}
