/* =====================================================================
   HEAT RAMP — the one colour scale every thermal view shares (pure)
   =====================================================================
   In absolute °C: 45 °C is the top of the cells' optimal band and 55 °C
   their limit (engine/battery-thermal.js), so the colour turns where the
   sizer's limits do. The 3D kit (kit.js) and the 2D cooling view both
   read it from here, so the two cannot drift apart.
   ===================================================================== */
export const HEAT_RAMP = Object.freeze([[20, "#3f6fb0"], [32, "#8fb4cf"], [40, "#e9d9a6"], [45, "#f2b134"], [55, "#e4572e"], [65, "#8e1b3b"]]);

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
/* The ramp's colour at T °C, as #rrggbb, linear between the stops in sRGB. (The kit's three.js colours blend in
   linear light, so a shade between two stops differs a little in 3D; the stops themselves are the same.) */
export function heatHex(T) {
  if (!(T > HEAT_RAMP[0][0])) return HEAT_RAMP[0][1];
  for (let i = 1; i < HEAT_RAMP.length; i++) {
    const [t1, h1] = HEAT_RAMP[i], [t0, h0] = HEAT_RAMP[i - 1];
    if (T <= t1) { const a = rgb(h0), b = rgb(h1), f = (T - t0) / (t1 - t0); return hex(a.map((v, k) => v + (b[k] - v) * f)); }
  }
  return HEAT_RAMP[HEAT_RAMP.length - 1][1];
}
