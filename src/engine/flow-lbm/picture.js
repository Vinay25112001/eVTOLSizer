/* The flow picture's colours: what is painted behind the smoke when the reader asks for the speed, the pressure or
   the vorticity. One colour per cell, written into the bytes of a canvas image (four per cell, the top row first).
   Adds no physics: it reads the fields the solver handed over, in lattice units.

   Speed is one hue from the tunnel's own dark to light, 0 to 1.8 times the stream. Pressure and vorticity have a
   sign, so they run from blue through the dark of the tunnel to orange, zero in the middle. The pressure is counted
   from the stream's own, where it enters. */
export const SPEED_RAMP = [[11, 14, 17], [20, 52, 82], [33, 102, 154], [74, 163, 214], [176, 226, 250]];
export const SIGNED_RAMP = [[60, 140, 235], [40, 70, 105], [20, 22, 26], [120, 50, 30], [255, 110, 60]];
export const SOLID_COLOUR = [11, 14, 17];
export const SPEED_TOP = 1.8;            // times the stream: the light end of the speed ramp
export const SUCTION_TOP = 2.5;          // the blue end of the pressure ramp is Cp = -2.5; the orange end is Cp = +1
export const VORTICITY_TOP = 30;         // stream speeds per chord: both ends of the vorticity ramp

/* A colour from a ramp at t in 0..1, written to out[o..o+2]. */
export function rampInto(stops, t, out, o) {
  t = (t > 0 ? (t < 1 ? t : 1) : 0) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t)), f = t - i, a = stops[i], b = stops[i + 1];
  out[o] = a[0] + (b[0] - a[0]) * f; out[o + 1] = a[1] + (b[1] - a[1]) * f; out[o + 2] = a[2] + (b[2] - a[2]) * f;
}

/* Where on its ramp (0..1) a value falls. */
export const speedLevel = (u, v, stream) => Math.hypot(u, v) / (SPEED_TOP * stream);
/* Cp = (p - p of the stream) / (1/2 rho U^2), with p = rho / 3 in lattice units; `far` is the density of the stream
   the coefficient is counted from. */
export const pressureCoefficient = (rho, stream, far = 1) => 2 * (rho - far) / (3 * stream * stream);
/* The density of the stream as it arrives: the mean over the flow cells of the first column. The solver holds the
   outlet at density 1, and the pressure where the stream enters stands above that by what the section's drag takes
   out of the flow, and moves as the eddies are shed. A coefficient counted from 1 would colour the whole stream. */
export function streamDensity(F) {
  let sum = 0, cells = 0;
  for (let j = 0; j < F.ny; j++) { const n = j * F.nx; if (!F.solid[n]) { sum += F.rho[n]; cells++; } }
  return cells > 0 ? sum / cells : 1;
}
export const pressureLevel = (cp) => (cp < 0 ? 0.5 + 0.5 * Math.max(-1, cp / SUCTION_TOP) : 0.5 + 0.5 * Math.min(1, cp));
/* Vorticity d(uy)/dx - d(ux)/dy by central differences, in stream speeds per chord: positive is anticlockwise.
   The square root spreads the weak vorticity of a wake over more of the ramp. */
export function vorticityAt(F, n) {
  const nx = F.nx, i = n % nx, j = (n - i) / nx;
  if (i === 0 || j === 0 || i === nx - 1 || j === F.ny - 1) return 0;
  return (F.uy[n + 1] - F.uy[n - 1] - F.ux[n + nx] + F.ux[n - nx]) / 2 * F.chord / F.speed;
}
export const vorticityLevel = (w) => 0.5 + 0.5 * Math.sign(w) * Math.min(1, Math.sqrt(Math.abs(w) / VORTICITY_TOP));

/* Paint F = { nx, ny, ux, uy, rho, solid, speed, chord } as `kind` ("speed", "pressure" or "vorticity") into data,
   the bytes of an nx by ny image. Lattice row 0 is the bottom of the picture. */
export function paintField(kind, F, data) {
  const { nx, ny, ux, uy, rho, solid, speed } = F, far = kind === "pressure" ? streamDensity(F) : 1;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i, o = ((ny - 1 - j) * nx + i) * 4;
      if (solid[n]) { data[o] = SOLID_COLOUR[0]; data[o + 1] = SOLID_COLOUR[1]; data[o + 2] = SOLID_COLOUR[2]; }
      else if (kind === "speed") rampInto(SPEED_RAMP, speedLevel(ux[n], uy[n], speed), data, o);
      else if (kind === "pressure") rampInto(SIGNED_RAMP, pressureLevel(pressureCoefficient(rho[n], speed, far)), data, o);
      else rampInto(SIGNED_RAMP, vorticityLevel(vorticityAt(F, n)), data, o);
      data[o + 3] = 255;
    }
  }
  return data;
}

/* The words under a ramp: its two ends. */
export const FIELD_LEGEND = {
  speed: ["at rest", `${SPEED_TOP} × the stream`],
  pressure: [`suction, Cp −${SUCTION_TOP}`, "pressure, Cp +1"],
  vorticity: ["turning clockwise", "anticlockwise"],
};
export const rampCss = (stops) => `linear-gradient(90deg,${stops.map((c) => `rgb(${c.join(",")})`).join(",")})`;
