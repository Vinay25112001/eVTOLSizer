/* =====================================================================
   NACA SECTIONS FROM THEIR DEFINING EQUATIONS
   =====================================================================
   Used by the Geometry Preview (drawing) and the aircraft polar (zero-lift
   angle). Every equation is Abbott, I. H. & von Doenhoff, A. E., Theory of
   Wing Sections, Dover, 1959:

   Thickness, NACA 4-digit and 5-digit (the 5-digit sections use the
   4-digit thickness distribution):
     y_t = 5 t (0.29690 sqrt(x) - 0.12600 x - 0.35160 x^2 + 0.28430 x^3 - 0.10150 x^4)
   4-digit mean line, maximum camber m at p:
     y_c = m/p^2 (2 p x - x^2)                 x <  p
     y_c = m/(1-p)^2 ((1 - 2p) + 2 p x - x^2)  x >= p
   230 mean line, design CL 0.3, maximum camber at 0.15 c,
   r = 0.2025, k1 = 15.957:
     y_c = k1/6 (x^3 - 3 r x^2 + r^2 (3 - r) x)   x <  r
     y_c = k1 r^3 / 6 (1 - x)                     x >= r
   6-series a = 1.0 mean line, design CL c_li:
     y_c = -(c_li / 4 pi) ((1 - x) ln(1 - x) + x ln x)

   The 6-series thickness distributions are tabulated, not analytic, and
   the A-sections use a modified a = 0.8 mean line; neither is here, and
   callers are told so (`exact`, `camber`).
   ===================================================================== */

export const thickness = (x, t) =>
  5 * t * (0.29690 * Math.sqrt(x) - 0.12600 * x - 0.35160 * x * x + 0.28430 * x ** 3 - 0.10150 * x ** 4);

/** The named section's mean line, or null if the name is not a NACA
    designation this module can read. `exact`: every ordinate of the section
    is analytic here. `camber`: the mean line is known (false for the
    A-sections, whose modified mean line is not here). */
export function meanLineOf(name) {
  const s = String(name || "").trim();
  let m = s.match(/^NACA\s+(\d)(\d)(\d\d)$/i);
  if (m) {
    const mc = Number(m[1]) / 100, p = Number(m[2]) / 10, tc = Number(m[3]) / 100;
    if (!(mc > 0 && p > 0)) return { tc, exact: true, camber: true, kind: "symmetric 4-digit", yc: () => 0, dyc: () => 0 };
    return {
      tc, exact: true, camber: true, kind: `4-digit, ${m[1]} % camber at ${Number(m[2]) * 10} % chord`,
      yc: (x) => (x < p ? (mc / (p * p)) * (2 * p * x - x * x) : (mc / ((1 - p) ** 2)) * (1 - 2 * p + 2 * p * x - x * x)),
      dyc: (x) => (x < p ? (2 * mc / (p * p)) * (p - x) : (2 * mc / ((1 - p) ** 2)) * (p - x)),
    };
  }
  m = s.match(/^NACA\s+230(\d\d)$/i);
  if (m) {
    const r = 0.2025, k1 = 15.957;
    return {
      tc: Number(m[1]) / 100, exact: true, camber: true, kind: "5-digit, 230 mean line",
      yc: (x) => (x < r ? (k1 / 6) * (x ** 3 - 3 * r * x * x + r * r * (3 - r) * x) : (k1 * r ** 3 / 6) * (1 - x)),
      dyc: (x) => (x < r ? (k1 / 6) * (3 * x * x - 6 * r * x + r * r * (3 - r)) : -(k1 * r ** 3) / 6),
    };
  }
  m = s.match(/^NACA\s+(6[3-7])(A?)(?:\((\d)\))?-(\d)(\d\d)$/i);
  if (m) {
    const tc = Number(m[5]) / 100, cli = Number(m[4]) / 10;
    if (m[2] && cli > 0) return { tc, exact: false, camber: false, kind: `${m[1]}A-series`, yc: () => 0, dyc: () => 0 };
    if (!(cli > 0)) return { tc, exact: false, camber: true, kind: `${m[1]}-series, symmetric`, yc: () => 0, dyc: () => 0 };
    const X = (x) => Math.min(1 - 1e-12, Math.max(1e-12, x));
    return {
      tc, exact: false, camber: true, kind: `${m[1]}-series, a = 1.0 mean line, design CL ${cli.toFixed(1)}`,
      yc: (x) => (x <= 0 || x >= 1 ? 0 : -(cli / (4 * Math.PI)) * ((1 - x) * Math.log(1 - x) + x * Math.log(x))),
      dyc: (x) => (cli / (4 * Math.PI)) * (Math.log(1 - X(x)) - Math.log(X(x))),
    };
  }
  return null;
}

/** Zero-lift angle of the named section by thin-aerofoil theory (Anderson,
    Fundamentals of Aerodynamics; his worked NACA 2412 example, -2.077 deg,
    is reproduced by validation/aircraft-polar.mjs):
      alpha_L0 = -(1/pi) * integral_0^pi (dy_c/dx)(cos(theta) - 1) d(theta),
      x = (1 - cos(theta)) / 2.
    Midpoint rule; the a = 1.0 mean line's logarithmic end slopes are
    integrable and the rule never samples an end. Radians; null when the
    mean line is not known. */
export function zeroLiftAngleRad(name, n = 4000) {
  const ml = meanLineOf(name);
  if (!ml || !ml.camber) return null;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const th = ((i + 0.5) * Math.PI) / n;
    s += ml.dyc((1 - Math.cos(th)) / 2) * (Math.cos(th) - 1);
  }
  return -(s * (Math.PI / n)) / Math.PI;
}
