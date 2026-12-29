/* =====================================================================
   THE WIND TUNNEL'S GUIDE (CHG-118): the tour itself
   =====================================================================
   Lights one part of the Wind tunnel tab at a time, with a card that says
   what it is for (the steps, and where things go: lib/wind-tunnel-guide.js).
   It is drawn on the page's body, over everything, so no card or panel it
   sits in can clip it or move it. While it is open the app under it is
   inert (it takes no click, focus or key), every key pressed in the card
   stays in the card (the app's own keys, the arrows that change tab among
   them, do nothing; a click on the dimmed page leaves focus where it was),
   Tab goes round the card's buttons, Escape ends it,
   and the arrow keys step through it. Ending it, by Skip, Escape or the
   last step, remembers it in this browser and hands focus back to the
   tab's "?" button (WindTunnelPanel.jsx).
   It adds no physics and changes nothing in the design.
   ===================================================================== */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SC } from "../lib/theme.js";
import { T, SANS } from "../ui/tokens.js";
import { GUIDE_STEPS, GUIDE_LAST_LABEL, guidePlace, guideScroll, markGuideSeen } from "../lib/wind-tunnel-guide.js";

const btn = (on) => ({ padding: "5px 12px", fontSize: T.label, borderRadius: 6, cursor: "pointer", fontFamily: SANS, fontWeight: on ? 700 : 500,
  background: on ? SC.blue : "transparent", color: on ? "#06121c" : SC.text, border: `1px solid ${on ? SC.blue : SC.border}` });
/* The box moves from part to part unless the reader asked for less motion, here or in the app's display settings. */
const calm = () => typeof window !== "undefined" && (!!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
  || document.documentElement.dataset.motion === "calm");
/* The element that scrolls the part: the nearest one above it that scrolls, else the page. */
function scroller(el) {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const o = window.getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement || document.documentElement;
}
/* The box the part is seen in: the window, cut to every box above it that cuts what it holds (the app's scrolling
   area, under its header and tab bars, among them). */
function clipOf(el) {
  let b = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const s = window.getComputedStyle(n);
    if ((s.overflowX === "visible" && s.overflowY === "visible") || s.display === "inline" || s.display === "contents") continue;
    const q = n.getBoundingClientRect(), l = q.left + n.clientLeft, t = q.top + n.clientTop;
    b = { left: Math.max(b.left, l), top: Math.max(b.top, t), right: Math.min(b.right, l + n.clientWidth), bottom: Math.min(b.bottom, t + n.clientHeight) };
  }
  return b;
}
const appRoot = () => document.getElementById("root");

export function WindTunnelGuide({ onClose }) {
  /* the steps whose part is on the page now */
  const [steps] = useState(() => (typeof document === "undefined" ? [] : GUIDE_STEPS.filter((s) => document.querySelector(s.target))));
  const [i, setI] = useState(0);
  const [at, setAt] = useState(null);
  const dialog = useRef(null), card = useRef(null), next = useRef(null), done = useRef(false);
  const step = steps[i], last = i === steps.length - 1;

  /* Measure the part (scrolling it into view first when the step has just changed) and put the box and card. */
  const place = (scroll) => {
    const el = step && document.querySelector(step.target), c = card.current;
    if (!el || !c) return;
    const view = { w: window.innerWidth, h: window.innerHeight }, size = { w: c.offsetWidth, h: c.offsetHeight };
    if (scroll) { const d = guideScroll(el.getBoundingClientRect(), size, view, clipOf(el)); if (d) scroller(el).scrollBy({ top: d, behavior: "instant" }); }
    setAt(guidePlace(el.getBoundingClientRect(), size, view, clipOf(el)));
  };
  const finish = () => {
    if (done.current) return;
    done.current = true;
    markGuideSeen();
    appRoot()?.removeAttribute("inert");
    onClose();
  };

  useEffect(() => {
    if (!steps.length) { finish(); return undefined; }
    const root = appRoot();
    root?.setAttribute("inert", "");
    return () => root?.removeAttribute("inert");
  }, []);
  useLayoutEffect(() => { place(true); }, [i]);
  /* Focus goes to Next once the card is shown: the card is hidden until it is first put in place, and a hidden
     button takes no focus. */
  const shown = at !== null;
  useLayoutEffect(() => { if (shown) next.current?.focus({ preventScroll: true }); }, [i, shown]);
  useEffect(() => {
    const again = () => place(false), ro = typeof window.ResizeObserver === "function" ? new window.ResizeObserver(again) : null;
    const el = step && document.querySelector(step.target);
    if (ro && el) ro.observe(el);
    if (ro && card.current) ro.observe(card.current);
    window.addEventListener("resize", again);
    window.addEventListener("scroll", again, true);
    return () => { ro?.disconnect(); window.removeEventListener("resize", again); window.removeEventListener("scroll", again, true); };
  }, [i]);
  /* A native listener on the card's layer, so no key reaches the app's own (it listens on the window). */
  useEffect(() => {
    const d = dialog.current;
    if (!d) return undefined;
    const key = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); finish(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setI((k) => Math.min(steps.length - 1, k + 1)); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setI((k) => Math.max(0, k - 1)); }
      else if (e.key === "Tab") {
        const f = [...d.querySelectorAll("button:not([disabled])")];
        if (!f.length) return;
        const k = f.indexOf(document.activeElement);
        e.preventDefault();
        f[e.shiftKey ? (k <= 0 ? f.length - 1 : k - 1) : (k < 0 || k === f.length - 1 ? 0 : k + 1)].focus();
      }
    };
    d.addEventListener("keydown", key);
    return () => d.removeEventListener("keydown", key);
  }, [steps.length]);

  if (!step || typeof document === "undefined") return null;
  const move = calm() ? "none" : "left .25s ease, top .25s ease, width .25s ease, height .25s ease";
  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="wt-guide-title" aria-describedby="wt-guide-text" tabIndex={-1}
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.preventDefault(); }}
      style={{ position: "fixed", inset: 0, zIndex: 1200, outline: "none" }} data-wt-guide="tour">
      <div style={{ position: "fixed", ...(at ? at.hole : { left: 0, top: 0, width: 0, height: 0 }), borderRadius: 8, pointerEvents: "none",
        boxShadow: "0 0 0 9999px rgba(0,0,0,.62)", outline: `2px solid ${SC.red}`, transition: move }} data-wt-guide="hole" />
      <div ref={card} className="gc-dialog" style={{ position: "fixed", left: at ? at.card.left : 8, top: at ? at.card.top : 8,
        width: "min(340px, calc(100vw - 16px))", maxHeight: "calc(100vh - 16px)", padding: "14px 16px", boxSizing: "border-box",
        visibility: at ? "visible" : "hidden" }} data-wt-guide="card" data-wt-guide-side={at?.side}>
        <div style={{ fontSize: T.label, color: SC.muted, fontFamily: SANS }} data-wt-guide="count">{i + 1} of {steps.length}</div>
        <h3 id="wt-guide-title" style={{ fontSize: 17, margin: "4px 0 6px", fontFamily: SANS, color: SC.text }}>{step.title}</h3>
        <p id="wt-guide-text" style={{ fontSize: 14, lineHeight: 1.5, margin: "0 0 12px", fontFamily: SANS, color: SC.text }}>{step.text}</p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button type="button" onClick={finish} style={btn(false)} data-wt-guide="skip">Skip</button>
          <button type="button" onClick={() => setI(i - 1)} disabled={i === 0} style={{ ...btn(false), opacity: i === 0 ? 0.45 : 1, cursor: i === 0 ? "default" : "pointer" }} data-wt-guide="back">Back</button>
          <button ref={next} type="button" onClick={() => (last ? finish() : setI(i + 1))} style={btn(true)} data-wt-guide="next">{last ? GUIDE_LAST_LABEL : "Next"}</button>
        </div>
      </div>
    </div>,
    document.body);
}
