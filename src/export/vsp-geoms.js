/* =====================================================================
   WHAT IS IN THE .vsp3 — read back from the file itself (CHG-027)
   =====================================================================
   The OpenVSP tab used to describe the download from its own formulas: a
   V-tail on layouts that have a fin and a stabilator, a CG and a neutral
   point marker that were never written, rotor stations the geometry does
   not use, a parent-child tree although every geom has no parent. A list
   kept beside the exporter drifts from it, so this reads the file that is
   downloaded. Lengths are in metres and angles in degrees, as in the file. */

const VALUE = (s, k) => {
  const m = s.match(new RegExp(`<${k} Value="([^"]*)"`));
  return m ? Number(m[1]) : null;
};
/* The last value of a parm: a wing geom's first section is the stub that
   OpenVSP keeps in front of the real one. */
const LAST = (s, k) => {
  const all = [...s.matchAll(new RegExp(`<${k} Value="([^"]*)"`, "g"))];
  return all.length ? Number(all[all.length - 1][1]) : null;
};
const MAX = (s, k) => {
  const all = [...s.matchAll(new RegExp(`<${k} Value="([^"]*)"`, "g"))].map((m) => Number(m[1]));
  return all.length ? Math.max(...all) : null;
};

/** Every geom in the file, in the file's order. */
export function vspGeoms(xml) {
  return String(xml).split(/<Geom>\s*(?=<ParmContainer>|<CustomGeom>)/).slice(1).map((s) => {
    const type = s.match(/<TypeName>([^<]*)<\/TypeName>/)?.[1] ?? "";
    const g = {
      name: s.match(/<Name>([^<]*)<\/Name>/)?.[1] ?? "", type,
      parent: s.match(/<ParentID>([^<]*)<\/ParentID>/)?.[1] ?? "",
      x: VALUE(s, "X_Location"), y: VALUE(s, "Y_Location"), z: VALUE(s, "Z_Location"),
      rx: VALUE(s, "X_Rotation"), ry: VALUE(s, "Y_Rotation"), rz: VALUE(s, "Z_Rotation"),
      mirrored: VALUE(s, "Sym_Planar_Flag") === 2,
      controls: [...s.matchAll(/<SubSurface>\s*<ParmContainer>\s*<ID>[^<]*<\/ID><Name>([^<]*)<\/Name>/g)].map((m) => m[1]),
    };
    if (type === "Wing") Object.assign(g, {
      span: LAST(s, "Span"), root: LAST(s, "Root_Chord"), tip: LAST(s, "Tip_Chord"),
      sweep: LAST(s, "Sweep"), dihedral: LAST(s, "Dihedral"), twist: LAST(s, "Twist"), tc: LAST(s, "ThickChord"),
    });
    else if (type === "Fuselage") Object.assign(g, {
      length: VALUE(s, "Length"), width: MAX(s, "(?:Ellipse|Super)_Width"), height: MAX(s, "(?:Ellipse|Super)_Height"),
      sections: (s.match(/<GroupName>XSec<\/GroupName>/g) || []).length,
      capped: VALUE(s, "CapUMinOption") === 1 && VALUE(s, "CapUMaxOption") === 1,
    });
    else if (VALUE(s, "Diameter") != null) g.diameter = VALUE(s, "Diameter");
    return g;
  });
}

/** The lines of the comment at the end of the file. */
export function vspNotes(xml) {
  const m = String(xml).match(/<!--([\s\S]*?)-->\s*<\/Vsp_Geometry>/);
  return m ? m[1].split("\n").map((l) => l.trim()).filter(Boolean) : [];
}

/** The area of a surface's panels, both sides when it is mirrored. */
export const vspArea = (w) => ((w.mirrored ? 2 : 1) * w.span * (w.root + w.tip)) / 2;

/* Two geoms that are each other's image in the plane y = 0. */
const eq = (a, b) => Math.abs(a - b) < 1e-5, turn = (a, b) => eq(Math.cos(((a - b) * Math.PI) / 180), 1);
/* A body's image is turned -rx about x. A wing panel's span runs +y in its own
   frame, so its image is turned 180 - rx (CHG-137, the winglets): that flips the
   section, the same shape only for a symmetric one, and changes the twist's sign. */
const twins = (a, b) => a.type === b.type && eq(a.x, b.x) && eq(a.y, -b.y) && eq(a.z, b.z)
  && (a.type === "Wing" ? turn(a.rx, 180 - b.rx) && eq(a.twist ?? 0, -(b.twist ?? 0)) && eq(a.sweep, b.sweep) && eq(a.dihedral, b.dihedral) && eq(a.tc, b.tc)
    : turn(a.rx, -b.rx)) && turn(a.ry, b.ry) && turn(a.rz, -b.rz)
  && ["length", "width", "height", "diameter", "span", "root", "tip"].every((k) => (a[k] == null ? b[k] == null : eq(a[k], b[k])));
/** The geoms off the centreline that have no image on the other side. */
export const vspUnpaired = (geoms) =>
  geoms.filter((g) => Math.abs(g.y) > 1e-5 && !g.mirrored && !geoms.some((h) => twins(g, h)));

const HUB = / (hub|spacer|motor)$/, WINGLET = /^Winglet[RL]$/;
/** The surfaces, bodies and discs a reader looks for, counted from the file. */
export function vspSummary(xml) {
  const all = vspGeoms(xml);
  return {
    count: all.length,
    fuselage: all.find((g) => g.name === "Fuselage") ?? null,
    wing: all.find((g) => g.name === "MainWing") ?? null,
    /* the winglets (CHG-137) are the wing's, one geom per tip */
    winglets: all.filter((g) => g.type === "Wing" && WINGLET.test(g.name)),
    tail: all.filter((g) => g.type === "Wing" && g.name !== "MainWing" && !WINGLET.test(g.name)),
    unpaired: vspUnpaired(all),
    open: all.filter((g) => g.type === "Fuselage" && !g.capped),
    discs: all.filter((g) => g.diameter != null),
    stacks: all.filter((g) => HUB.test(g.name)),
    bodies: all.filter((g) => g.type === "Fuselage" && g.name !== "Fuselage" && !HUB.test(g.name)),
    controls: all.flatMap((g) => g.controls.map((c) => ({ on: g.name, name: c }))),
  };
}

/** The name the file is downloaded under: the layout it holds. */
export const vspFileName = (configType) =>
  `eVTOL_${String(configType || "design").replace(/[^A-Za-z0-9_-]/g, "")}.vsp3`;
