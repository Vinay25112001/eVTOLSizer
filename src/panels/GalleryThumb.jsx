/* The gallery card's top view (gallery-plan.js), nose up. A design is asked
   for when its card comes into view, so opening the gallery does not size a
   hundred aircraft. */
import { useEffect, useRef, useState } from "react";
import { SC } from "../lib/theme.js";
import { boxOfShapes } from "./gallery-plan.js";
import { makePlanQueue, planOf } from "./gallery-queue.js";

export function useGalleryPlans() {
  const [, redraw] = useState(0);
  const queue = useRef(null);
  useEffect(() => () => { queue.current?.close(); queue.current = null; }, []);
  return {
    planOf,
    ask: (key, raw) => {
      queue.current ??= makePlanQueue(
        () => new Worker(new URL("./gallery-worker.js", import.meta.url), { type: "module" }),
        () => redraw((n) => n + 1));
      queue.current.ask(key, raw);
    },
  };
}

const PAD = 6;

/* The drawing alone, so a gate can render and measure it. */
export function PlanDrawing({ plan, color, w, h, title }) {
  const b = boxOfShapes(plan.shapes);
  if (!b) return null;
  const k = Math.min((w - 2 * PAD) / (b.y1 - b.y0), (h - 2 * PAD) / (b.x1 - b.x0));
  const X = (y) => +(w / 2 + (y - (b.y0 + b.y1) / 2) * k).toFixed(2);
  const Y = (x) => +(h / 2 + (x - (b.x0 + b.x1) / 2) * k).toFixed(2);
  const pts = (s) => s.pts.map(([x, y]) => `${X(y)},${Y(x)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{display:"block"}} role="img" aria-label={title}>
      <title>{title}</title>
      {plan.shapes.map((s, i) => s.kind === "disc"
        ? <circle key={i} cx={X(s.y)} cy={Y(s.x)} r={+(s.r * k).toFixed(2)} fill={`${color}18`} stroke={color}
            strokeWidth="1" strokeDasharray={s.stopped ? "3,2" : undefined}/>
        : s.kind === "line"
          ? <polyline key={i} points={pts(s)} fill="none" stroke={color} strokeWidth="1.6"/>
          : <polygon key={i} points={pts(s)} fill={s.role === "wing" ? `${color}33` : `${color}22`} stroke={color}
              strokeWidth={s.role === "member" ? 0.7 : 1}/>)}
    </svg>
  );
}

export function GalleryThumb({ plan, color, name, w = 160, h = 120, onVisible }) {
  const box = useRef(null), seen = useRef(onVisible);
  seen.current = onVisible;
  useEffect(() => {
    if (plan) return undefined;
    if (!window.IntersectionObserver || !box.current) { seen.current(); return undefined; }
    const o = new window.IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); seen.current(); } });
    o.observe(box.current);
    return () => o.disconnect();
  }, [plan]);
  const note = !plan ? "sizing this design…" : plan.ok ? null : plan.diverged ? "no drawing: the sizing does not converge" : "no drawing: this design could not be sized";
  const stops = plan?.ok && plan.shapes.some((s) => s.kind === "disc" && s.stopped);
  return (
    <div ref={box} style={{width:w,height:h,display:"flex",alignItems:"center",justifyContent:"center"}}>
      {plan?.ok
        ? <PlanDrawing plan={plan} color={color} w={w} h={h}
            title={`${name}: top view, rotors in hover${stops ? "; dashed discs stop in cruise" : ""}`}/>
        : <span title={plan && !plan.ok ? plan.why : undefined}
            style={{fontSize:10,color:SC.muted,textAlign:"center",padding:"0 10px",lineHeight:1.5,fontFamily:"'IBM Plex Mono',monospace"}}>{note}</span>}
    </div>
  );
}
