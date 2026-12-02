/* =====================================================================
   GEOMETRY PREVIEW — the sized aircraft's sections, to scale
   (audit F-G04, F-G12)
   =====================================================================
   The OpenVSP tab's "Geometry Preview" drew a fuselage from a five-station
   table of its own: an ellipse 1.650 m wide and 1.452 m deep at 38 % of the
   length, where the body the engine lofts (RAVEN swft_fuselage, scaled to
   the sized length and diameter) is 1.124 m wide and 1.867 m deep. It drew
   the section WIDER than deep, where the model's cabin is deeper than wide,
   and printed the invented numbers as dimensions. Its airfoil was drawn
   1.556 times taller than the chord scale and titled "NACA 15", which is not
   a NACA section; its planform was drawn at fixed pixels, so a new span
   changed only the label.

   Everything here is read from aircraftGeometry(p, SR), the description the
   3-D view lofts and the OpenVSP export writes, and is drawn at one scale on
   both axes. Nothing has a fallback value: with no sizing result there is
   nothing to draw.
   ===================================================================== */
import { aircraftGeometry } from "../engine/geometry.js";
import { ring } from "../engine/mesh.js";
import { thickness, meanLineOf } from "../engine/naca.js";

/* Divisible by four, so the section's widest and deepest points are
   vertices and the printed width and height are the polygon's own. */
export const SECTION_POINTS = 96;

/** The cross-section of a lofted body at fraction t of its length.

    loftFaces() (engine/mesh.js) joins vertex i of one station's ring to
    vertex i of the next with a straight edge, and every vertex of a ring
    sits at the same x. A plane of constant x therefore cuts every edge at
    the same fraction f, and the section is the vertex-wise blend of the two
    rings: the same cut the 3-D view makes, sampled finer. Width, height and
    the vertical offset blend linearly with it. */
export function bodySectionAt(body, t, n = SECTION_POINTS) {
  const S = body?.stations;
  if (!S || S.length < 2) return null;
  const tt = Math.min(1, Math.max(0, Number(t) || 0));
  let k = 0;
  while (k < S.length - 2 && tt > S[k + 1].t) k++;
  const a = S[k], b = S[k + 1];
  const f = b.t > a.t ? Math.min(1, Math.max(0, (tt - a.t) / (b.t - a.t))) : 0;
  const ra = ring(0, 0, a.dz || 0, a.w / 2, a.h / 2, n, a.r || 0);
  const rb = ring(0, 0, b.dz || 0, b.w / 2, b.h / 2, n, b.r || 0);
  const pts = ra.map((p, i) => [p[1] + f * (rb[i][1] - p[1]), p[2] + f * (rb[i][2] - p[2])]);
  return {
    t: tt, x: body.x0 + tt * (body.x1 - body.x0), length: body.x1 - body.x0,
    w: a.w + f * (b.w - a.w), h: a.h + f * (b.h - a.h),
    dz: (a.dz || 0) + f * ((b.dz || 0) - (a.dz || 0)), pts,
  };
}

/** The box every section of the body fits in, so the whole body is drawn
    at ONE scale and a section's size reads against the others. */
export function bodyEnvelope(body) {
  let wMax = 0, zMin = Infinity, zMax = -Infinity;
  for (const s of body.stations) {
    wMax = Math.max(wMax, s.w);
    zMin = Math.min(zMin, (s.dz || 0) - s.h / 2);
    zMax = Math.max(zMax, (s.dz || 0) + s.h / 2);
  }
  return { wMax, zMin, zMax };
}

/** The station of the largest section, where the preview opens: the cabin. */
export function largestSectionT(body) {
  let best = body.stations[0];
  for (const s of body.stations) if (s.w * s.h > best.w * best.h) best = s;
  return best.t;
}

/* ── AEROFOILS ────────────────────────────────────────────────────────
   Drawn from their defining equations (engine/naca.js, Abbott & von
   Doenhoff 1959) where those exist, and labelled for what they are where
   they do not: a 6-series section is drawn with its exact mean line and the
   4-digit thickness form at its own t/c; an A-section as the thickness form
   alone. OpenVSP generates every one of these exactly from the exported
   section (engine/airfoils.js vspSection). */
/** The outline of the named section at thickness tc, chord 1: upper surface
    from the trailing edge to the nose, then the lower back to the trailing
    edge. `exact` is true only when every ordinate comes from the section's
    own defining equations. */
export function airfoilOutline(name, tc, n = 80) {
  const ml = meanLineOf(name);
  const t = Number(tc) > 0 ? Number(tc) : ml?.tc;
  if (!(t > 0)) return null;
  const xs = Array.from({ length: n + 1 }, (_, i) => 0.5 * (1 - Math.cos((Math.PI * i) / n)));
  const yc = ml ? ml.yc : () => 0, dyc = ml ? ml.dyc : () => 0;
  const surf = (x, s) => {
    const th = Math.atan(dyc(x)), yt = thickness(x, t);
    return [x - s * yt * Math.sin(th), yc(x) + s * yt * Math.cos(th)];
  };
  const upper = xs.slice().reverse().map((x) => surf(x, 1));
  const lower = xs.slice(1).map((x) => surf(x, -1));
  const exact = !!ml?.exact && Math.abs(t - ml.tc) < 1e-9;
  let note;
  if (!ml) note = "the 4-digit thickness form at this t/c; the section's own ordinates are not in this tool";
  else if (ml.exact && exact) note = `exact: ${ml.kind} (Abbott & von Doenhoff 1959)`;
  else if (ml.exact) note = `${ml.kind}, drawn at the wing's t/c rather than the name's`;
  else if (!ml.camber) note = `${ml.kind}: the 4-digit thickness form at this t/c, camber not drawn; OpenVSP generates the exact section`;
  else note = `${ml.kind} (exact); thickness in the 4-digit form at this t/c, not the 6-series ordinates; OpenVSP generates the exact section`;
  return { pts: [...upper, ...lower], tc: t, exact, note, nameTc: ml?.tc ?? null };
}

/** Everything the preview draws, from the sized aircraft only. */
export function geometryPreviewModel(params, SR) {
  if (!SR || !params) return { ok: false, why: "no sizing result" };
  let geo;
  try { geo = aircraftGeometry(params, SR); } catch (e) { return { ok: false, why: `geometry failed: ${e?.message || e}` }; }
  const body = geo?.bodies?.find((b) => b.kind === "fuselage") || null;
  const wing = geo?.bodies?.find((b) => b.kind === "wing") || null;
  const airfoilName = SR.selAF?.name || null;
  const airfoil = wing ? airfoilOutline(airfoilName, SR.selAF?.tc ?? wing.thickRatio) : null;
  return {
    ok: !!body, why: body ? null : (geo?.note || "no fuselage in the geometry"),
    body, envelope: body ? bodyEnvelope(body) : null, openAt: body ? largestSectionT(body) : null,
    wing, airfoilName, airfoil,
    /* The 3-D wing and the drag model use the input t/c; the section the
       engine selected carries its own. Shown side by side when they part. */
    wingTc: wing ? wing.thickRatio : null,
  };
}
