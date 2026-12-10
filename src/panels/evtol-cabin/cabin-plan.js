/* =====================================================================
   EVTOL CABIN VIEW — the plan (pure: no three.js, no DOM)
   =====================================================================
   The cabin inside the sized fuselage, as the Build eVTOL tab draws it:
   the seats, the doors and their glass, the support beams, the floor and
   what lies under it, every figure traced to the sizer, a rule, a paper
   or the drawing. Analysis only: nothing here feeds the sizing.

   SIZED, DERIVED, RULE, SOURCE, DRAWN. Each figure says which.
     sized    the sizer's result, read through csr() from CABIN_FIELDS:
              the fuselage length, the battery mass, the pack installation
              the sizer assumed and the mounts it booked for it.
     derived  worked here from the sized fuselage and the build's drawing:
              door openings, the exit gauge's fit, how each door can open,
              the nearest rotor disc, the depth under each seat, the pack's
              retention loads.
     rule     a regulation, quoted where it applies:
              14 CFR 27.807(a)(1), (b)(1): an exit each side, readily
              accessible to each passenger, that admits a 19-by 26-inch
              ellipse. 14 CFR 27.775: windows of a material that will not
              break into dangerous fragments. 14 CFR 27.562(b)(1): the seat's
              30 ft/s downward test, 30 g peak floor deceleration; EASA MOC
              SC-VTOL Issue 2, MOC VTOL.2270(b)(1): that 30 g "was based upon
              the typical underfloor structure of a conventional rotorcraft".
              MOC VTOL.2325(a)(4) item 4: the energy storage's ultimate load
              factors by where it sits (engine/battery-thermal.js holds them);
              item 3(f): after the drop test, fire or leakage is acceptable
              only if "contained for at least 15 minutes in non-occupied areas
              and outside the evacuation path".
     source   a paper, read in its own text (corpus copies, extracted/auto):
              Silva et al., "Aircraft Design Implications for UAM Vehicles
              Performing Public Good Missions", VFS Forum 2024 (S3369): the
              pilot front right with the baggage alongside, four passengers
              in two rows of two, large doors either side that open upward,
              fixed vertical support beams at the forward and aft ends of
              each opening, the tiltwing's trailing edge "precluding upward
              swinging doors", and the space under the passengers as the
              crash stroke a non-deforming battery there works against.
              NASA's lift + cruise crash article (S3292): a floor of carbon
              faces on a closed-cell rigid foam core, an energy-absorbing
              subfloor module under each seat, a 1/8-in acrylic windscreen.
     drawn    found in no source: the row pitch, the seat's size, the floor's
              thickness, the roof rail, the beams' width, the opening's corner
              radius, the door's open angle, the swing margin, the beltline.
              Each is named as drawn.

   F-13. The pack's retention loads rest on the battery mass, and the
   battery mass on the hover power audit finding F-13 holds open; the
   panel states the caveat, as the pack view does.
   ===================================================================== */
import { buildPlan, sectionAt, hullSectionAt } from "../evtol-build/build-plan.js";
import { cabinAdequacy, CABIN_FLOOR_PER_OCCUPANT_M2 } from "../../engine/cabin.js";
import { PACK_LOAD_FACTORS } from "../../engine/battery-thermal.js";
import { G0 } from "../../engine/constants.js";
import { convertDisplay } from "../../lib/units.js";
import { F13_CAVEAT } from "../evtol-pack/pack-plan.js";

export { F13_CAVEAT };
export const CABIN_TITLE = "Cabin — seats, doors, glass and the floor, in the sized fuselage";

/* The only sizing-result fields the cabin view reads. */
export const CABIN_FIELDS = Object.freeze(["fusLen", "Wbat", "packLocation", "packMountMassKg"]);
export function csr(SR, k) {
  if (!CABIN_FIELDS.includes(k)) throw new Error(`cabin view: sizing field "${k}" is not in CABIN_FIELDS`);
  return SR?.[k];
}

/* 14 CFR 27.807(b)(1): "an unobstructed opening that will admit a 19-by 26-inch ellipse". */
export const EXIT_ELLIPSE_M = Object.freeze([19 * 0.0254, 26 * 0.0254]);
/* 14 CFR 27.562(b)(1): 30 ft/s downward, peak floor deceleration at least 30 g within 0.031 s. */
export const SEAT_TEST = Object.freeze({ dvFtS: 30, peakG: 30, riseS: 0.031 });
/* The build's drawing (evtol-build/build-plan.js): rows 0.86 m apart, the floor 0.3 m above the keel. */
export const ROW_PITCH = 0.86, FLOOR_ABOVE_KEEL = 0.3;
/* Drawn: none of these is in any source read. */
export const DRAWN = Object.freeze({
  seatW: 0.46, seatD: 0.5,       // a seat's footprint
  floorT: 0.01,                  // the floor sandwich
  roofRail: 0.1,                 // the rail over each opening
  postW: 0.08,                   // a support beam, fore and aft
  cornerR: 0.1,                  // the opening's corner radius
  openDeg: 100,                  // an upward door, open
  margin: 0.05,                  // clearance the swing must keep
  discBand: 0.15,                // above and below a rotor disc, the blades' sweep as drawn
  belt: 0.55,                    // the beltline, above the sill: glass above it
});

const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
function shown(v, dp, unit, system) {
  if (v == null || !isFinite(v)) return { text: "—", value: null, unit };
  const c = convertDisplay(fixed(v, dp), unit, system);
  return { text: `${c.value}${c.unit ? ` ${c.unit}` : ""}`, value: c.value, unit: c.unit };
}
const list = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

/* ── The section, with its corner ──────────────────────────────────── */
/* The section the Build lab's skin passes through at x (build-plan.js
   hullSectionAt: the sized stations, smoothed between them as the loft
   smooths them), with its centre zc and superellipse exponent e. Every
   door, glass and depth figure here is measured against this skin; the
   floor is where the build lays it (sectionAt's keel line + 0.3 m). */
export const sectionFull = hullSectionAt;
/* Half the width of the section at height z: |y/a|^e + |dz/b|^e = 1. */
export function halfWidthAt(sec, z) {
  const b = sec.h / 2, u = Math.min(1, Math.abs(z - sec.zc) / b);
  return (sec.w / 2) * Math.pow(Math.max(0, 1 - Math.pow(u, sec.e)), 1 / sec.e);
}
/* The skin's underside at lateral offset y, the same curve's lower branch. */
export function bottomAt(sec, y) {
  const a = sec.w / 2, u = Math.min(1, Math.abs(y) / a);
  return sec.zc - (sec.h / 2) * Math.pow(Math.max(0, 1 - Math.pow(u, sec.e)), 1 / sec.e);
}
/* How far a point stands outside the skin at its own station, in metres
   (0 inside): the shorter of the straight drop (or rise) to the skin and
   the straight run in from the side, where each applies. */
export function outsideBy(fus, x, y, z) {
  const s = sectionFull(fus, x), a = s.w / 2, b = s.h / 2, ay = Math.abs(y), dz = z - s.zc;
  if (!(a > 0 && b > 0)) return Infinity;
  if (Math.pow(ay / a, s.e) + Math.pow(Math.abs(dz) / b, s.e) <= 1) return 0;
  const v = ay < a ? Math.abs(dz) - (s.zc - bottomAt(s, ay)) : Infinity;
  const h = Math.abs(dz) < b ? ay - halfWidthAt(s, z) : Infinity;
  return Math.max(0, Math.min(v, h));
}
/* The most a box's lower face and sides stand outside the skin, sampled
   every tenth of its length and at both edges and the middle across. */
export function boxOutside(fus, b) {
  let m = 0;
  for (let i = 0; i <= 10; i++) {
    const x = b.x - b.l / 2 + (b.l * i) / 10;
    for (const y of [b.y - b.w / 2, b.y, b.y + b.w / 2]) for (const z of [b.zLow, (b.zLow + b.zHigh) / 2]) m = Math.max(m, outsideBy(fus, x, y, z));
  }
  return m;
}
/* The highest point of the skin beneath a seat's footprint (its four
   corners and edges, every 5 cm fore and aft): the floor of the space a
   crush stroke under that seat can use. The underside rises away from
   the centreline, so the outer edge governs. */
export function skinUnder(fus, x, y) {
  const yo = Math.abs(y) + DRAWN.seatW / 2, yi = Math.max(0, Math.abs(y) - DRAWN.seatW / 2);
  let z = -Infinity;
  for (let d = -DRAWN.seatD / 2; d <= DRAWN.seatD / 2 + 1e-9; d += DRAWN.seatD / 10) {
    const s = sectionFull(fus, x + d);
    z = Math.max(z, bottomAt(s, yo), bottomAt(s, yi));
  }
  return z;
}

/* ── The exit gauge ────────────────────────────────────────────────── */
/* Does an ellipse of these axes, upright or on its side, sit inside an
   opening w × h whose corners are rounded at rc? Sampled every 2.5°. */
export function ellipseFits(w, h, rc, [minor, major] = EXIT_ELLIPSE_M) {
  const inside = (px, py) => {
    if (Math.abs(px) > w / 2 + 1e-12 || Math.abs(py) > h / 2 + 1e-12) return false;
    const dx = Math.max(0, Math.abs(px) - (w / 2 - rc)), dy = Math.max(0, Math.abs(py) - (h / 2 - rc));
    return Math.hypot(dx, dy) <= rc + 1e-12;
  };
  const fits = (a, b) => { for (let i = 0; i < 144; i++) { const t = (i / 144) * 2 * Math.PI; if (!inside(a * Math.cos(t), b * Math.sin(t))) return false; } return true; };
  if (fits(minor / 2, major / 2)) return "upright";
  if (fits(major / 2, minor / 2)) return "on its side";
  return null;
}

/* ── What an upward door's swing would meet ────────────────────────── */
/* The wing as a slab of its own thickness: how far a point lies ahead of
   its leading edge, behind its trailing edge, above or below it, or beyond
   its tip, whichever is most. */
function wingDist(b, x, y, z) {
  const half = b.span / 2, ay = Math.min(half, Math.abs(y - (b.y ?? 0)));
  const DEG = Math.PI / 180, le = b.x + ay * Math.tan((b.sweepDeg ?? 0) * DEG);
  const c = b.rootChord + (b.tipChord - b.rootChord) * (ay / half), zw = b.z + ay * Math.tan((b.dihedralDeg ?? 0) * DEG);
  return Math.max(le - x, x - (le + c), Math.abs(z - zw) - ((b.thickRatio ?? 0.12) * c) / 2, Math.abs(y - (b.y ?? 0)) - half);
}
/* The distance from (x, y, z) to the segment a–b. */
function segDist(x, y, z, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const L2 = ux * ux + uy * uy + uz * uz, t = L2 > 0 ? Math.max(0, Math.min(1, (ux * px + uy * py + uz * pz) / L2)) : 0;
  const dx = px - t * ux, dy = py - t * uy, dz = pz - t * uz;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
/* The parts of the airframe an upward door could strike: the wing, each
   rotor's disc, the booms and arms (gear legs among them), the nacelles.
   Each gives how far a point lies outside it, in metres: a point is in the
   part's way when that is at most the clearance. */
export function obstacles(bodies) {
  const out = [];
  for (const b of bodies) {
    if (b.kind === "wing") out.push({ name: "the wing", dist: (x, y, z) => wingDist(b, x, y, z) });
    else if (b.kind === "rotor") out.push({ name: `the disc of ${b.label}`,
      dist: (x, y, z) => Math.max(Math.hypot(x - b.x, y - b.y) - b.radius, Math.abs(z - b.z) - DRAWN.discBand) });
    else if (b.kind === "boom") { const a = [b.x0 ?? b.x, b.y0 ?? b.y ?? 0, b.z0 ?? b.z], e = [b.x1 ?? b.x, b.y ?? 0, b.z], r = b.radius ?? 0.1;
      out.push({ name: String(b.label ?? "a boom"), dist: (x, y, z) => segDist(x, y, z, a, e) - r }); }
    else if (b.kind === "nacelle") { const r = Math.max(...(b.stations || [{ w: 0.3, h: 0.3 }]).map((s) => Math.max(s.w, s.h))) / 2, a = [b.x0, b.y, b.z], e = [b.x1, b.y, b.z];
      out.push({ name: String(b.label ?? "a nacelle"), dist: (x, y, z) => segDist(x, y, z, a, e) - r }); }
  }
  return out;
}
/* A point of an upward door, hinged along its head: deg open, a fraction u
   of the way aft along it and v of the way down it. */
export function swingPoint(door, deg, u, v) {
  const a = (deg * Math.PI) / 180, s = (door.hingeZ - door.sill) * v;
  return [door.x0 + (door.x1 - door.x0) * u, door.side * (door.hingeY + s * Math.sin(a)), door.hingeZ - s * Math.cos(a)];
}
/* How close each part comes to the door as it swings from 5° (clear of the
   skin) to DRAWN.openDeg, over the door above its own sill plus the
   clearance (what meets the skin at the sill, a gear leg's root, is not in
   the swing). Every 2.5°, at 13 stations along the door and 11 down it;
   then, for a part that comes within half a metre of the clearance there,
   four rounds of refining around the four closest of those points, each
   round a 5 × 5 × 5 grid at 2.5 times finer spacing. Returns, for each
   part, the closest found and where (deg, u, v). */
export function swingClearance(door, obs, m = DRAWN.margin) {
  const lo = [5, 0, 0], hi = [DRAWN.openDeg, 1, 1], step = [2.5, 1 / 12, 1 / 10];
  const grid = [];
  for (let deg = lo[0]; deg <= hi[0] + 1e-9; deg += step[0]) for (let i = 0; i <= 12; i++) for (let j = 0; j <= 10; j++) {
    const q = [deg, i / 12, j / 10], p = swingPoint(door, ...q);
    if (p[2] >= door.sill + m) grid.push([q, p]);
  }
  return obs.map((o) => {
    const f = (q) => { const p = swingPoint(door, ...q); return p[2] >= door.sill + m ? o.dist(...p) : Infinity; };
    const cand = [];                                   // the four closest grid points, closest first
    for (const [q, p] of grid) {
      const d = o.dist(p[0], p[1], p[2]);
      if (cand.length < 4 || d < cand[3][0]) { cand.push([d, q]); cand.sort((a, b) => a[0] - b[0]); if (cand.length > 4) cand.pop(); }
    }
    let best = cand[0] ?? [Infinity, null];
    if (!(best[0] <= m + 0.5)) return { name: o.name, d: best[0], at: best[1] };
    for (const [d0, q0] of cand) {
      let q = q0, d = d0, h = step;
      for (let round = 0; round < 4; round++) {
        let bq = q, bd = d;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
          const t = [q[0] + (a * h[0]) / 2, q[1] + (b * h[1]) / 2, q[2] + (c * h[2]) / 2].map((v, k) => Math.min(hi[k], Math.max(lo[k], v)));
          const dd = f(t);
          if (dd < bd) { bd = dd; bq = t; }
        }
        q = bq; d = bd; h = h.map((v) => v / 2.5);
      }
      if (d < best[0]) best = [d, q];
    }
    return { name: o.name, d: best[0], at: best[1] };
  });
}
/* What an upward door's swing meets: every part that comes within the clearance. */
export function swingBlockers(door, obs, m = DRAWN.margin) {
  return swingClearance(door, obs, m).filter((c) => c.d <= m).map((c) => c.name);
}

/* ── The plan ───────────────────────────────────────────────────────── */
export function cabinPlan(params, SR, system = "SI") {
  const bp = buildPlan(params, SR);
  if (!bp.ready) return { ready: false, kind: bp.kind, layout: bp.layout,
    text: bp.kind === "not-converged" ? "The sizing has not converged, so there is no cabin to draw. Change the inputs until it converges."
      : `The cabin view has no build for this layout (${bp.layout}). Switch the layout in the sizer to one of the six the build knows.` };

  const f = (v, dp, unit) => shown(v, dp, unit, system);
  const fus = bp.fuselage, bodies = bp.geo.bodies || [], P = ROW_PITCH, D = DRAWN;
  const seats0 = bp.seats, nSeats = seats0.length;

  /* rows, front to back, and who sits where: the pilot front right, the baggage alongside (S3369) */
  const xs = [...new Set(seats0.map((s) => s.x))].sort((a, b) => a - b);
  const pilot0 = seats0.filter((s) => s.x === xs[0]).reduce((p, s) => (s.y > p.y ? s : p));   // the front row's right-hand seat
  const seats = seats0.map((s, i) => ({ ...s, i, row: xs.indexOf(s.x), role: s === pilot0 ? "pilot" : "passenger" }));
  const front = seats.filter((s) => s.row === 0);
  const baggage = nSeats > 1 && front.length === 1 ? { x: xs[0], y: -pilot0.y, floorZ: front[0].floorZ, l: D.seatD, w: D.seatW, h: 0.55 } : null;
  const nPax = seats.filter((s) => s.role === "passenger").length;

  /* the floor, row by row, and what lies under each seat */
  const pk = bp.pack, packTop = pk.z + pk.h / 2;
  const over = (s) => Math.abs(s.x - pk.x) < (D.seatD + pk.l) / 2 && Math.abs(s.y - pk.y) < (D.seatW + pk.w) / 2;
  for (const s of seats) {
    const keel = skinUnder(fus, s.x, s.y), under = s.floorZ - D.floorT;
    s.overPack = over(s);
    s.depth = Math.max(0, under - (s.overPack ? Math.max(keel, packTop) : keel));
    s.keel = keel;
    /* the seat's footprint at the floor's underside, against the skin */
    s.outside = boxOutside(fus, { x: s.x, y: s.y, l: D.seatD, w: D.seatW, zLow: under, zHigh: under });
  }
  /* the build's pack box against the skin: the sizer books the pack's mass, not its volume */
  const packOut = boxOutside(fus, { x: pk.x, y: pk.y, l: pk.l, w: pk.w, zLow: pk.z - pk.h / 2, zHigh: pk.z + pk.h / 2 });
  const seatsOut = seats.filter((s) => s.outside >= 0.005);

  /* the doors: each side, one for the front row and one for the rows behind (S3369) */
  const spans = [[xs[0] - P / 2, xs[0] + P / 2, "front"]];
  if (xs.length > 1) spans.push([xs[1] - P / 2, xs[xs.length - 1] + P / 2, "rear"]);
  const posts = [spans[0][0], ...spans.map(([, b]) => b)];   // the spans abut: one beam between two openings
  const obs = obstacles(bodies);
  const doors = [];
  for (const side of [1, -1]) for (const [a, b, which] of spans) {
    const x0 = a + D.postW / 2, x1 = b - D.postW / 2, n = 10;
    const at = Array.from({ length: n + 1 }, (_, i) => sectionFull(fus, x0 + ((x1 - x0) * i) / n));
    const sill = Math.max(...at.map((s) => s.bottom + FLOOR_ABOVE_KEEL)), head = Math.min(...at.map((s) => s.top - D.roofRail));
    const mid = sectionFull(fus, (x0 + x1) / 2), hingeZ = head + D.roofRail / 2;
    const door = { side, which, x0, x1, sill, head, width: x1 - x0, height: head - sill, hingeZ, hingeY: halfWidthAt(mid, hingeZ),
      faceY: halfWidthAt(mid, (sill + head) / 2), belt: Math.min(head - 0.15, sill + D.belt) };
    door.gauge = door.width > 0 && door.height > 0 ? ellipseFits(door.width, door.height, Math.min(D.cornerR, door.width / 2, door.height / 2)) : null;
    door.swing = swingClearance(door, obs);
    door.blockers = door.swing.filter((c) => c.d <= D.margin).map((c) => c.name);
    door.kind = door.blockers.length ? "sliding" : "upward";
    door.serves = seats.filter((s) => s.x >= a - 1e-9 && s.x <= b + 1e-9).map((s) => s.i);
    /* the nearest rotor disc, edge to the opening's outer face, and its height above the ground */
    let near = null;
    for (const r of bodies.filter((o) => o.kind === "rotor")) {
      const cx = Math.max(x0, Math.min(x1, r.x)), d = Math.hypot(r.x - cx, r.y - side * door.faceY) - r.radius;
      if (!near || d < near.clear) near = { label: String(r.label), clear: d, up: r.z - bp.zGround };
    }
    door.rotor = near;
    doors.push(door);
  }
  const doorName = (d) => `${d.side > 0 ? "right" : "left"} ${d.which === "front" ? (nSeats > 1 && baggage ? "pilot's" : "front") : "passenger"} door`;
  doors.forEach((d) => { d.name = doorName(d); });
  const everyone = seats.every((s) => [1, -1].every((side) => doors.some((d) => d.side === side && d.serves.includes(s.i))));
  const gaugeOk = doors.every((d) => d.gauge);
  const sliding = doors.filter((d) => d.kind === "sliding");
  /* named by the part they belong to: a rotor's disc, hub, motor and spacer are that rotor */
  const partOf = (nm) => { const r = /^(?:the disc of )?Rotor (\d+)/.exec(nm); return r ? `rotor ${r[1]}` : nm.replace(/^(Arm|Boom) (\d+)$/, (_, a, n) => `${a.toLowerCase()} ${n}`).replace(/^Rotor pylon$/, "the rotor pylon"); };
  const blockAll = [...new Set(sliding.flatMap((d) => d.blockers.map(partOf)))];
  const blockers = blockAll.length > 4 ? [...blockAll.slice(0, 3), `${blockAll.length - 3} more parts`] : blockAll;

  /* the cabin's own extent, and the pack's zone as drawn (MOC VTOL.2325(a)(4) item 4) */
  const cab = { x0: spans[0][0], x1: spans[spans.length - 1][1] };
  const floorAt = (x) => sectionAt(fus, x).bottom + FLOOR_ABOVE_KEEL;
  const packX = [pk.x - pk.l / 2, pk.x + pk.l / 2];
  const underCabin = packX[1] > cab.x0 && packX[0] < cab.x1;
  /* at the pack's own station, where the build places it: the build lays it level, so on a sloping keel an end can rise a little above the floor line */
  const drawnZone = underCabin ? (packTop <= floorAt(pk.x) + 1e-9 ? "adjacent" : "cabin") : "other";
  const sizerZone = PACK_LOAD_FACTORS[csr(SR, "packLocation")] ? csr(SR, "packLocation") : "other";
  const Wbat = csr(SR, "Wbat");
  const DIRS = [["down", "Downward"], ["fwd", "Forward"], ["side", "Sideward"], ["up", "Upward"], ["aft", "Rearward"]];
  const loads = (zone) => DIRS.map(([k, name]) => ({ k, name, n: PACK_LOAD_FACTORS[zone][k], kN: (PACK_LOAD_FACTORS[zone][k] * Wbat * G0) / 1000 }));
  const zoneText = { adjacent: "below the cabin floor: adjacent to the occupied compartment", cabin: "inside the cabin", other: "clear of the cabin" };
  const zoneShort = { adjacent: "under the floor", cabin: "in the cabin", other: "clear of the cabin" }[drawnZone];

  /* the cabin floor the engine checks (engine/cabin.js) */
  const adq = cabinAdequacy({ fusLen: csr(SR, "fusLen"), fusDiam: params.fusDiam, payload: params.payload, nOccupants: params.nOccupants ?? params.nSeats });

  /* glass: the windscreen ahead of the front beam, a window in each door above the beltline */
  const windX0 = fus.x0 + 0.12 * (fus.x1 - fus.x0);

  const rows = [];
  const row = (group, key, label, value, how, basis, f13 = false) => rows.push({ group, key, label, ...value, how, basis, f13 });
  const seatList = (ss) => (ss.length ? list(ss.map((s) => String(s.i + 1))) : "none");

  row("Seats", "nSeats", "Seats", { text: `${nSeats}: ${nSeats === 1 ? "the pilot" : `the pilot and ${nPax} passenger${nPax === 1 ? "" : "s"}`}` },
    "engine/cabin.js: the occupants the payload carries at NASA's 200-lb occupant, or as set", "derived");
  row("Seats", "layout", "Layout", { text: baggage ? `pilot front right, baggage alongside; ${xs.length - 1} row${xs.length === 2 ? "" : "s"} behind` : nSeats === 1 ? "one seat, on the centreline" : `pilot front right; ${xs.length} rows of two` },
    "Silva et al., VFS Forum 2024: the reference vehicles' cabin", "source");
  row("Seats", "pitch", "Row pitch", f(P, 2, "m"), "drawn: no source gives one", "drawn");
  row("Seats", "floorArea", "Cabin floor: the fuselage gives / the seats need", { text: `${f(adq.providedM2, 2, "m²").text} / ${f(adq.requiredM2, 2, "m²").text}` },
    `engine/cabin.js: fuselage length × width against ${f(CABIN_FLOOR_PER_OCCUPANT_M2, 2, "m²").text} an occupant`, "derived");

  for (const d of doors.filter((q) => q.side > 0)) {
    row("Doors and exits", `open-${d.which}`, `${d.which === "front" ? (baggage ? "Pilot's" : "Front") : "Passenger"} door opening, each side: width × height`,
      { text: `${f(d.width, 2, "m").value} × ${f(d.height, 2, "m").text}` },
      "derived: between the beams, from the floor to the roof rail, at the sized fuselage's lowest point over the span", "derived");
  }
  row("Doors and exits", "nDoors", "Doors", { text: `${doors.length}: ${spans.length === 2 ? "two" : "one"} each side` },
    "Silva et al.: large doors either side, for the pilot and baggage and for the passengers", "source");
  row("Doors and exits", "eachSide", "An exit each side, for every seat", { text: everyone ? "yes" : "no" },
    "14 CFR 27.807(a)(1): at least one exit on each side, readily accessible to each passenger", "rule");
  row("Doors and exits", "gauge", "Every opening admits the exit ellipse", { text: gaugeOk ? "yes" : `no: ${list(doors.filter((d) => !d.gauge).map((d) => d.name))}` },
    `14 CFR 27.807(b)(1): a 19-by 26-inch ellipse (${f(EXIT_ELLIPSE_M[0], 2, "m").value} × ${f(EXIT_ELLIPSE_M[1], 2, "m").text}), corners drawn ${f(D.cornerR, 2, "m").text}`, "rule");
  row("Doors and exits", "kind", "How the doors open", { text: sliding.length === 0 ? "upward, clear of the airframe"
      : sliding.length === doors.length ? `sliding aft: ${list(blockers)} ${blockers.length === 1 ? "is" : "are"} in the upward swing`
      : `${list(sliding.map((d) => d.name))} slide aft (the upward swing would strike ${list(blockers)}); the rest open upward` },
    `derived: each door swung up to ${D.openDeg}° about its head, ${f(D.margin, 2, "m").text} clear (drawn); upward as Silva et al., sliding where the swing is blocked`, "derived");
  const nr = doors.reduce((a, d) => (d.rotor && (!a || d.rotor.clear < a.rotor.clear) ? d : a), null);
  row("Doors and exits", "rotor", "Nearest rotor disc to a door", nr ? { text: nr.rotor.clear >= 0
      ? `${nr.rotor.label}: ${f(nr.rotor.clear, 2, "m").text} clear of the ${nr.name}, ${f(nr.rotor.up, 2, "m").text} above the ground`
      : `${nr.rotor.label}: over the ${nr.name} by ${f(-nr.rotor.clear, 2, "m").text}, ${f(nr.rotor.up, 2, "m").text} above the ground` } : { text: "no rotors" },
    "derived: disc edge to the opening's outer face, in plan; no rule read gives a limit", "derived");
  row("Doors and exits", "beams", "Support beams", { text: `${posts.length} each side, fixed, at each end of each opening` },
    "Silva et al.: substantial fixed vertical beams, a load path to the cabin ceiling in a crash", "source");

  row("Glass", "doorGlass", "Door windows: above the beltline", { text: `${f(doors[0].width, 2, "m").value} × ${f(doors[0].head - doors[0].belt, 2, "m").text} in the front door` },
    `drawn: the beltline ${f(D.belt, 2, "m").text} above the sill`, "drawn");
  row("Glass", "glazing", "Glazing", { text: "will not break into dangerous fragments" }, "14 CFR 27.775; NASA's crash article had a 1/8-in acrylic windscreen (S3292)", "rule");

  const zero = seats.filter((s) => s.overPack && s.depth < 0.01), over0 = seats.filter((s) => s.overPack);
  row("Floor and crash", "floor", "Floor", { text: `sandwich, drawn ${f(D.floorT * 1000, 0, "mm").text} thick` },
    "NASA's lift + cruise crash article: carbon faces on a closed-cell rigid foam core", "source");
  row("Floor and crash", "subfloor", "Crush depth under the seats", { text: seats.map((s) => `${s.i + 1}: ${f(s.depth, 2, "m").text}`).join(" · ") },
    "derived: floor underside down to the skin beneath the seat's footprint, or to the pack's top where it lies under the seat (both drawn by the build)", "derived");
  row("Floor and crash", "packSkin", "Pack box against the skin", { text: packOut < 0.005 ? "inside" : `through the skin by up to ${f(packOut, 2, "m").text}` },
    "derived: the build's drawn box against the drawn skin; the sizer books the pack's mass but models no volume, so nothing sized checks that the cells fit", "derived");
  row("Floor and crash", "seatSkin", "Seats against the skin", { text: seatsOut.length ? `seat${seatsOut.length === 1 ? "" : "s"} ${seatList(seatsOut)} through by up to ${f(Math.max(...seatsOut.map((s) => s.outside)), 2, "m").text}` : "inside" },
    "derived: each seat's footprint at the floor, as the build places it, against the drawn skin", "derived");
  row("Floor and crash", "overPack", "Seats over the pack", { text: over0.length ? `${seatList(over0)}${zero.length ? `: less than ${f(0.01, 2, "m").text} left under ${seatList(zero)}` : ""}` : "none" },
    "Silva et al.: the space under the passengers manages the crash; a non-deforming battery there works against it", "source");
  row("Floor and crash", "seatTest", "Seat test, downward", { text: `${f(SEAT_TEST.dvFtS, 0, "ft/s").text}, at least ${SEAT_TEST.peakG} g within ${fixed(SEAT_TEST.riseS, 3)} s` },
    "14 CFR 27.562(b)(1); EASA MOC VTOL.2270(b)(1): its 30 g peak assumes a conventional rotorcraft's underfloor", "rule");

  row("Pack retention", "zoneDrawn", "Where the build draws the pack", { text: zoneText[drawnZone] }, `MOC VTOL.2325(a)(4) item 4: "${PACK_LOAD_FACTORS[drawnZone].label}"`, "rule");
  row("Pack retention", "zoneSizer", "Where the sizer's mounts assume it", { text: PACK_LOAD_FACTORS[sizerZone].label }, "sizer: packLocation, its mounts sized at these factors", "sized");
  row("Pack retention", "Wbat", "Battery mass held", f(Wbat, 1, "kg"), "sizer: W_bat", "sized", true);
  for (const L of loads(drawnZone)) row("Pack retention", `load-${L.k}`, `${L.name}, as drawn (${L.n} g)`, f(L.kN, 1, "kN"), "ultimate: load factor × W_bat × g", "derived", true);
  if (sizerZone !== drawnZone) row("Pack retention", "loadSizer", `Downward, as the sizer assumed (${PACK_LOAD_FACTORS[sizerZone].down} g)`, f(PACK_LOAD_FACTORS[sizerZone].down * Wbat * G0 / 1000, 1, "kN"), "ultimate: load factor × W_bat × g", "derived", true);
  row("Pack retention", "mounts", "Mounts the sizer books", f(csr(SR, "packMountMassKg"), 1, "kg"), "sizer: engine/battery-thermal.js, a tray in bending; its minimum gauge can govern", "sized", true);
  row("Pack retention", "fire", "If the drop test breaks it", { text: drawnZone === "other" ? "either route of item 3(f) is open" : "no fire, leakage or fumes: the 15-minute containment route is not open here" },
    `MOC VTOL.2325(a)(4) item 3(f): containment counts only "in non-occupied areas and outside the evacuation path"`, "rule");

  /* the parts a click names */
  const parts = {
    pilot: { title: "Pilot's seat · front right", basis: "source", rows: [["Placed", "front right, as Silva et al.'s reference cabins"], ["Seat test", rows.find((r) => r.key === "seatTest").text], ["Depth below", f(seats.find((s) => s.role === "pilot").depth, 2, "m").text]] },
    ...(nPax ? { passenger: { title: "Passenger seats", basis: "source", rows: [["Seats", String(nPax)], ["Rows", `${xs.length - (baggage ? 1 : 0)} of two`], ["Pitch", f(P, 2, "m").text + " (drawn)"], ["Over the pack", seatList(over0.filter((s) => s.role === "passenger"))]] } } : {}),
    ...(baggage ? { baggage: { title: "Baggage compartment", basis: "source", rows: [["Placed", "alongside the pilot (Silva et al.)"], ["Size", "a seat's footprint, drawn"]] } } : {}),
    door: { title: `Doors · ${sliding.length === doors.length ? "sliding aft" : sliding.length ? "upward and sliding" : "upward"}`, basis: "derived",
      rows: [...doors.filter((d) => d.side > 0).map((d) => [d.which === "front" ? "Front opening" : "Passenger opening", `${f(d.width, 2, "m").value} × ${f(d.height, 2, "m").text}, ellipse ${d.gauge ?? "does not fit"}`]),
             ["Swing", sliding.length ? `blocked by ${list(blockers)}` : `clear to ${D.openDeg}° (drawn)`], ["Rule", "14 CFR 27.807"]] },
    gauge: { title: "Exit gauge · 19-by 26-inch ellipse", basis: "rule", rows: [["Rule", "14 CFR 27.807(b)(1)"], ["Size", `${f(EXIT_ELLIPSE_M[0], 3, "m").value} × ${f(EXIT_ELLIPSE_M[1], 3, "m").text}`], ["Fits", gaugeOk ? "every opening" : "not every opening"]] },
    beam: { title: "Support beams", basis: "source", rows: [["Where", "at each end of each opening, fixed: they do not move with the door"], ["Why", "an unyielding load path to the cabin ceiling in a crash (Silva et al.)"], ["Width", f(D.postW, 2, "m").text + " (drawn)"]] },
    glass: { title: "Windscreen and windows", basis: "rule", rows: [["Rule", "14 CFR 27.775: not to break into dangerous fragments"], ["NASA's crash article", "1/8-in acrylic windscreen (S3292)"], ["Thickness here", "drawn, not sized"]] },
    floor: { title: "Floor and subfloor", basis: "source", rows: [["Floor", "carbon faces, closed-cell rigid foam core (S3292)"], ["Subfloor", "an energy-absorbing module under each seat (S3292)"], ["Depth", rows.find((r) => r.key === "subfloor").text]] },
    pack: { title: `Battery pack · ${zoneShort}`, basis: "sized", rows: [["Mass (sized)", f(Wbat, 1, "kg").text], ["Zone, as drawn", PACK_LOAD_FACTORS[drawnZone].label], ...loads(drawnZone).map((L) => [`${L.name} (${L.n} g)`, f(L.kN, 1, "kN").text])] },
  };

  /* what the scene draws: the geometry frame (x aft, y right, z up), the drawn parts, and nothing it must work out */
  const ctx = [];
  for (const b of bodies) {
    if (b.kind === "wing") ctx.push({ kind: "wing", x: b.x, y: b.y ?? 0, z: b.z, half: b.span / 2, root: b.rootChord, tip: b.tipChord, sweepDeg: b.sweepDeg ?? 0, dihedralDeg: b.dihedralDeg ?? 0, t: (b.thickRatio ?? 0.12) * b.rootChord });
    else if (b.kind === "rotor" && Math.abs(b.y) < 4 && b.x > cab.x0 - 4 && b.x < cab.x1 + 4) ctx.push({ kind: "rotor", label: String(b.label), x: b.x, y: b.y, z: b.z, r: b.radius });
    else if (b.kind === "boom") {
      const a = [b.x0 ?? b.x, b.y0 ?? b.y ?? 0, b.z0 ?? b.z], e = [b.x1 ?? b.x, b.y ?? 0, b.z];
      if (Math.min(Math.abs(a[1]), Math.abs(e[1])) < 3 && Math.max(a[0], e[0]) > cab.x0 - 3 && Math.min(a[0], e[0]) < cab.x1 + 3) ctx.push({ kind: "boom", a, b: e, r: b.radius ?? 0.1 });
    }
  }
  const layout3d = {
    fus: { x0: fus.x0, x1: fus.x1, z: fus.z, stations: fus.stations.map((s) => ({ ...s })) },
    zGround: bp.zGround, cab, windX0, posts, ctx,
    seats: seats.map((s) => ({ i: s.i, x: s.x, y: s.y, floorZ: s.floorZ, role: s.role, depth: s.depth, overPack: s.overPack, keel: s.keel })),
    baggage, pack: { ...pk }, doors: doors.map((d) => ({ side: d.side, which: d.which, x0: d.x0, x1: d.x1, sill: d.sill, head: d.head, hingeZ: d.hingeZ, hingeY: d.hingeY, faceY: d.faceY, belt: d.belt, kind: d.kind, gauge: d.gauge })),
    seat: { w: D.seatW, d: D.seatD }, floorT: D.floorT, postW: D.postW, roofRail: D.roofRail, cornerR: D.cornerR, openDeg: D.openDeg, ellipse: EXIT_ELLIPSE_M,
    loads: loads(drawnZone).map((L) => ({ k: L.k, n: L.n })),
  };
  const labels = {
    pilot: "Pilot · front right", ...(baggage ? { baggage: "Baggage" } : {}),
    door: `${doors[0].name[0].toUpperCase()}${doors[0].name.slice(1)} · ${doors[0].kind === "upward" ? "opens upward" : "slides aft"}`,
    gauge: "Exit gauge · 19-by 26-inch", beam: "Support beam", pack: `Pack · ${f(Wbat, 0, "kg").text} · ${zoneShort}`,
    floor: "Floor · sandwich", glass: "Windscreen",
    loads: Object.fromEntries(loads(drawnZone).map((L) => [L.k, `${L.name} ${L.n} g · ${f(L.kN, 0, "kN").text}`])),
  };

  return {
    ready: true, layout: bp.layout, system, caveat: F13_CAVEAT, rows, parts, layout3d, labels,
    seats, doors, baggage, drawnZone, sizerZone, everyone, gaugeOk, adequacy: adq,
    headline: `${nSeats} seat${nSeats === 1 ? "" : "s"} · ${doors.length} doors, ${sliding.length === 0 ? "opening upward" : sliding.length === doors.length ? "sliding aft" : "upward and sliding"} · pack ${zoneText[drawnZone].split(":")[0]}`,
    notes: [
      sliding.length ? `Upward doors would strike ${list(blockers)}: ${sliding.length === doors.length ? "every door slides aft" : "those doors slide aft"}, as on the sliding-door quadrotor in Silva et al.` : null,
      !gaugeOk ? `The exit ellipse does not fit the ${list(doors.filter((d) => !d.gauge).map((d) => d.name))}: 14 CFR 27.807(b)(1) is not met as drawn.` : null,
      packOut >= 0.005 ? `As the build draws it, the pack's box passes through the skin by up to ${f(packOut, 2, "m").text} on this layout. The sizer books the pack's mass but no volume, so nothing sized checks that the cells fit under this floor.` : null,
      seatsOut.length ? `As the build places ${seatsOut.length === 1 ? "it" : "them"}, seat${seatsOut.length === 1 ? "" : "s"} ${seatList(seatsOut)} stand${seatsOut.length === 1 ? "s" : ""} partly outside the skin, where the body narrows.` : null,
      zero.length ? `As the build draws it, the pack fills the space under seat${zero.length === 1 ? "" : "s"} ${seatList(zero)}: less than ${f(0.01, 2, "m").text} of crush depth is left there, where Silva et al. place the crash stroke.` : null,
      sizerZone !== drawnZone ? `The sizer sizes the pack's mounts for "${PACK_LOAD_FACTORS[sizerZone].label}"; the build draws the pack ${zoneText[drawnZone].split(":")[0]}, where MOC VTOL.2325(a)(4) asks ${PACK_LOAD_FACTORS[drawnZone].down} g downward, not ${PACK_LOAD_FACTORS[sizerZone].down} g.` : null,
      "Row pitch, seat size, floor thickness, beams, rails, corner radius, open angle, beltline and glass thickness are drawn: no source read gives them.",
    ].filter(Boolean),
  };
}
