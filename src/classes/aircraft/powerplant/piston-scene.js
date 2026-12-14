/* =====================================================================
   PISTON SCENE — the sized piston engine in 3D (three.js, lazy-loaded;
   never server-rendered)
   =====================================================================
   mountPiston draws the plan (piston-plan.js) on the cutaway kit's stage:
   the crankcase in its two halves, the four finned cylinders (odd numbers
   on the right, seen from the rear) with their heads, valves, rockers and
   push-rod shroud tubes on top, the pistons and connecting rods on a
   four-throw crankshaft, the camshaft above it, the two magnetos on the
   accessory housing with a lead to a plug in every cylinder, the fuel
   injector on the sump with its intake pipes, the exhaust pipes, the
   cooling baffles, and the sizer's propeller and spinner on the
   crankshaft's flange. Three views: assembled, cutaway (the casings drawn
   see-through) and half section (the upper half of every cylinder taken
   away, the crankcase see-through).

   The crankshaft turns clockwise seen from the rear, and the cylinders run
   through the four strokes in the plan's firing order: each charge takes
   its stroke's colour, both plugs flash at the plan's spark angle, the
   valves lift through their strokes, air and gas markers run through the
   intake and exhaust pipes while those strokes last, and cooling air runs
   down through the fins.

   THE SCENE OWNS NO NUMBERS. The bore, stroke, crank radius, compression
   ratio, spark angle, firing angles, cylinder sides, engine size and the
   propeller are the plan's; what is added here is look only: the rod
   length, fin pitch and depth, wall thicknesses, the stagger between the
   banks, the valve lift and its timing at the dead centres, the camshaft's
   sense of turn, the routing of pipes and leads, the drawing speed of the
   crank and the markers. None of them is a figure of the engine.
   ===================================================================== */
import * as THREE from "three";
import { createStage } from "../../../panels/cutaway/kit.js";
import { STROKES, strokeAt } from "./piston-plan.js";

export const PISTON_VIEWS = Object.freeze(["assembled", "cutaway", "section"]);
const CRANK_REV_S = 0.4;           // drawn crank speed, rev/s: one four-stroke cycle in five seconds
const ROD = 3.2;                   // drawn: rod length over crank radius
const LIFT = 0.1;                  // drawn: valve lift over bore
const MARKERS = { pipe: 10, cool: 90 };
const INCIDENCE = (3 * Math.PI) / 180;
const DIRS = { assembled: [-0.55, 0.6, -1.4], cutaway: [0.85, 0.95, -1.25], section: [0.3, 1.6, -0.5] };
const deg = Math.PI / 180;

export function mountPiston({ canvas, labelLayer, plan, dark = false, onPick, onHover }) {
  const st = createStage({ canvas, labelLayer, dark, onPick, onHover, ariaLabel: "The sized piston engine, cylinder by cylinder" });
  let P = plan, view = "cutaway", hl = null, hlBox = null, S = null, isDark = dark;
  const local = [];
  const keep = (x) => (local.push(x), x);

  function build() {
    st.clear();
    for (const x of local.splice(0)) x.dispose?.();
    if (!P?.ready) { S = null; return; }
    const M = st.mats, fp = P.fp, B = fp.bore, r = fp.crank, L = fp.L, H = fp.H, see = view !== "assembled", cut = view === "section";
    const two = (m, o = {}) => { const c = keep(m.clone()); c.side = THREE.DoubleSide; Object.assign(c, o); return c; };
    const toon = (color, o = {}) => keep(new THREE.MeshToonMaterial({ color, ...o }));
    const basic = (color, o = {}) => keep(new THREE.MeshBasicMaterial({ color, ...o }));
    const mat = {
      case: two(see ? M.alGlass : M.al, see ? { opacity: 0.16 } : {}), barrel: two(see && !cut ? M.alGlass : M.nickel, see && !cut ? { opacity: 0.22 } : {}),
      head: two(see && !cut ? M.alGlass : M.al, see && !cut ? { opacity: 0.22 } : {}), cover: two(see ? M.alGlass : M.dark, see ? { opacity: 0.2 } : {}),
      steel: toon(0x8e9aa6), crank: toon(0x5f6b78), piston: toon(0xc3cbd3), rod: toon(0x7d8894), cam: toon(0xa8925e), valve: toon(0x9aa3ad),
      mag: toon(0x2f3a46), plug: toon(0xe9e4d8), lead: toon(0xb0302a), pipe: toon(0x8a8f98), hot: two(M.copper), baffle: two(M.alGlass, { opacity: 0.12 }),
      seam: toon(0x3a4048), blade: toon(0x39424b, see ? { transparent: true, opacity: 0.14, depthWrite: false } : {}), spin: two(see ? M.alGlass : M.dark, see ? { opacity: 0.12 } : {}),
    };
    const engine = new THREE.Group(); engine.position.x = -L / 2; st.root.add(engine);
    const body = new THREE.Group(); engine.add(body);
    const Rp = fp.prop.D / 2;
    st.floor(Math.max(2.6 * Rp, 3), -Math.max(Rp, 0.62 * H) - 0.08);
    const targets = {};
    const tgt = (k, o) => ((targets[k] ||= []).push(o), o);
    const pick = (o, k) => { st.pickable(o, k); tgt(k, o); return o; };

    /* ── drawn layout: the crankcase's extent, each cylinder's station along the crankshaft ── */
    const l = ROD * r, hc = 0.55 * B;
    const uTDC = r + l + hc, uCh = uTDC + fp.stroke / (fp.cr - 1);       // crown at top centre; the chamber's top from the compression ratio
    const zCase = l - 0.1 * B, uHead = Math.max(fp.W / 2 - 0.12 * B, uCh + 0.45 * B);
    const yTop = r + 0.55 * B, yBot = -(r + 0.55 * B), x0 = 0.06 * L, x1 = 0.8 * L;
    const ySump = yBot - 0.3 * H, pitch = 1.6 * B, stagger = 0.75 * B, xc1 = 0.22 * L + 0.3 * B;
    const xOf = (n) => xc1 + (n > 2 ? pitch : 0) + (n % 2 ? 0 : stagger);
    const sideOf = (c) => (c.side === "right" ? -1 : 1);                   // seen from the rear, right is −z

    /* a part revolved about its own axis: profile [[u, radius]], u along the local z axis */
    function lathe(prof, m, { closed = false, half = false, segs = 40 } = {}) {
      const pts = prof.map(([u, rad]) => new THREE.Vector2(Math.max(rad, 1e-4), u));
      if (closed) pts.push(pts[0].clone());
      const g = new THREE.Group(); g.rotation.x = Math.PI / 2;
      g.add(new THREE.Mesh(keep(new THREE.LatheGeometry(pts, segs, half ? -Math.PI / 2 : 0, half ? Math.PI : 2 * Math.PI)), m));
      return g;
    }
    /* a part revolved about the crankshaft axis (x): profile [[x, radius]] */
    function revolveX(prof, m, parent, segs = 48) {
      const g = new THREE.Group(); g.rotation.z = -Math.PI / 2;
      const pts = prof.map(([x, rad]) => new THREE.Vector2(Math.max(rad, 1e-4), x)); pts.push(pts[0].clone());
      g.add(new THREE.Mesh(keep(new THREE.LatheGeometry(pts, segs)), m)); parent.add(g); return g;
    }
    /* a finned wall: radius r0 with fins out to r1 every pitch p, from u0 to u1 */
    const finned = (u0, u1, r0, r1, p) => {
      const out = [[u0, r0]];
      for (let u = u0 + p / 2; u < u1 - p / 2; u += p) out.push([u, r0], [u, r1], [u + 0.3 * p, r1], [u + 0.3 * p, r0]);
      out.push([u1, r0]);
      return out;
    };
    const cyl3 = (rad, len, m, segs = 16) => keep(new THREE.CylinderGeometry(rad, rad, len, segs));
    const pipe = (pts, rad, m) => new THREE.Mesh(keep(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, rad, 10, false)), m);
    const bar = (a, b, rad, m, parent) => {                               // a rod from a to b
      const d = new THREE.Vector3().subVectors(b, a), o = new THREE.Mesh(cyl3(rad, 1, m), m);
      o.scale.y = d.length(); o.position.copy(a).addScaledVector(d, 0.5);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(o); return o;
    };

    /* ── crankcase: two castings joined on the centre line; the accessory housing behind; the sump below ── */
    {
      const sh = new THREE.Shape(), w = zCase, rr = 0.25 * B;
      sh.moveTo(-w + rr, yBot); sh.lineTo(w - rr, yBot); sh.quadraticCurveTo(w, yBot, w, yBot + rr); sh.lineTo(w, yTop - rr);
      sh.quadraticCurveTo(w, yTop, w - rr, yTop); sh.lineTo(-w + rr, yTop); sh.quadraticCurveTo(-w, yTop, -w, yTop - rr); sh.lineTo(-w, yBot + rr);
      sh.quadraticCurveTo(-w, yBot, -w + rr, yBot);
      const g = keep(new THREE.ExtrudeGeometry(sh, { depth: x1 - x0, bevelEnabled: false, curveSegments: 6 })); g.rotateY(Math.PI / 2); g.translate(x0, 0, 0);
      const halves = new THREE.Mesh(g, mat.case); body.add(halves); pick(halves, "crankcase");
      const seam = new THREE.Mesh(keep(new THREE.BoxGeometry(x1 - x0, yTop - yBot + 0.01, 0.006 * B + 0.002)), mat.seam);
      seam.position.set((x0 + x1) / 2, (yTop + yBot) / 2, 0); if (!see) body.add(seam);
      const nose = revolveX([[-0.01 * L, 0.3 * B], [x0, 0.3 * B], [x0 + 0.03 * L, 0.55 * B], [x0 + 0.03 * L, 0.001], [-0.01 * L, 0.001]], mat.case, body);
      pick(nose, "crankcase");
      const acc = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12 * L, 0.85 * (yTop - yBot), 1.5 * zCase)), mat.case);
      acc.position.set(x1 + 0.06 * L, (yTop + yBot) / 2, 0); pick(acc, "accessory"); body.add(acc);
      const sump = new THREE.Mesh(keep(new THREE.BoxGeometry(0.5 * L, 0.3 * H, 0.75 * zCase)), mat.case);
      sump.position.set(0.62 * L, yBot - 0.15 * H, 0); pick(sump, "sump"); body.add(sump);
    }

    /* ── crankshaft: main shaft, flange, and a throw for each cylinder placed so that it reaches the top at its firing angle ── */
    const crank = new THREE.Group(); body.add(crank);
    {
      const sh = new THREE.Mesh(cyl3(0.17 * B, x1 + 0.1 * L, mat.crank, 20), mat.crank); sh.rotation.z = Math.PI / 2; sh.position.x = (x1 + 0.1 * L) / 2 - 0.02 * L; crank.add(sh);
      const fl = new THREE.Mesh(cyl3(0.42 * B, 0.025 * L, mat.crank, 28), mat.crank); fl.rotation.z = Math.PI / 2; fl.position.x = -0.02 * L; crank.add(fl);
      pick(sh, "crankshaft"); pick(fl, "crankshaft");
      for (const c of fp.cyls) {
        const s = sideOf(c), a = c.fire * deg, py = -s * r * Math.sin(a), pz = s * r * Math.cos(a), x = xOf(c.n);
        const pin = new THREE.Mesh(cyl3(0.2 * B, 0.22 * B, mat.crank, 16), mat.crank); pin.rotation.z = Math.PI / 2; pin.position.set(x, py, pz); crank.add(pin);
        for (const dx of [-0.14 * B, 0.14 * B]) {
          const web = new THREE.Mesh(keep(new THREE.BoxGeometry(0.06 * B, 0.36 * B, r + 0.36 * B)), mat.crank);
          web.position.set(x + dx, py / 2, pz / 2); web.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, py, pz).normalize());
          crank.add(web); pick(web, "crankshaft");
        }
        pick(pin, "crankshaft");
      }
    }

    /* ── camshaft above the crankshaft, at half its speed ── */
    const cam = new THREE.Group(); cam.position.y = r + 0.4 * B; body.add(cam);
    {
      const sh = new THREE.Mesh(cyl3(0.09 * B, x1 - x0 - 0.04 * L, mat.cam, 12), mat.cam); sh.rotation.z = Math.PI / 2; sh.position.x = (x0 + x1) / 2; cam.add(sh); pick(sh, "valvetrain");
      for (const c of fp.cyls) for (const dx of [-0.22 * B, 0.22 * B]) {
        const lobe = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08 * B, 0.3 * B, 0.2 * B)), mat.cam); lobe.position.set(xOf(c.n) + dx, 0.06 * B, 0);
        lobe.rotation.x = (c.fire / 2 + (dx > 0 ? 90 : 0)) * deg; cam.add(lobe); pick(lobe, "valvetrain");
      }
    }

    /* ── cylinders, each in its own frame: local z outward along its axis, x along the crankshaft ── */
    const cylS = [];
    const strokeHex = (s) => (isDark ? s.dark : s.light);
    for (const c of fp.cyls) {
      const s = sideOf(c), x = xOf(c.n), g = new THREE.Group(); g.position.x = x; if (s < 0) g.rotation.y = Math.PI; body.add(g);
      const rb = 0.5 * B, wall = 0.06 * B;
      const barrel = lathe([...finned(zCase - 0.05 * B, uCh, rb + wall, 1.3 * rb, 0.075 * B), [uCh, rb], [zCase - 0.05 * B, rb]], mat.barrel, { closed: true, half: cut });
      const head = lathe([...finned(uCh, uHead, rb + 1.6 * wall, 1.55 * rb, 0.085 * B), [uHead, 0.001], [uCh, 0.001]], mat.head, { closed: true, half: cut });
      g.add(barrel, head); pick(barrel, "cylinders"); pick(head, "cylinders");
      const cover = new THREE.Mesh(keep(new THREE.BoxGeometry(0.85 * B, 0.7 * B, 0.12 * B)), mat.cover); cover.position.set(0, 0.12 * B, uHead + 0.06 * B);
      g.add(cover); pick(cover, "valvetrain");
      /* piston, rod and the charge above the crown */
      const piston = lathe([[0, 0.98 * rb], [0.9 * B, 0.98 * rb], [0.9 * B, 0.001], [0, 0.001]], mat.piston, { closed: true });
      g.add(piston); pick(piston, "pistons");
      const rodG = new THREE.Group(); g.add(rodG);
      const rodM = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1 * B, 0.18 * B, 1)), mat.rod); rodG.add(rodM); pick(rodM, "pistons");
      const charge = new THREE.Mesh(cyl3(0.96 * rb, 1, null, 24), basic(0xffffff, { transparent: true, opacity: 0.55, depthWrite: false }));
      charge.rotation.x = Math.PI / 2; g.add(charge);
      /* the two valves (drawn side by side), plugs top and bottom, the spark */
      const valves = [-0.22 * B, 0.22 * B].map((dx, i) => {
        const v = new THREE.Group(); v.position.x = dx; g.add(v);
        const disc = new THREE.Mesh(cyl3(0.19 * B, 0.03 * B, mat.valve, 16), mat.valve); disc.rotation.x = Math.PI / 2; disc.position.z = uCh; v.add(disc);
        const stem = new THREE.Mesh(cyl3(0.025 * B, uHead + 0.04 * B - uCh, mat.valve, 6), mat.valve); stem.rotation.x = Math.PI / 2; stem.position.z = (uCh + uHead + 0.04 * B) / 2; v.add(stem);
        pick(disc, "valvetrain"); return { g: v, kind: i ? "exhaust" : "inlet" };
      });
      const plugs = [0.62 * B, -0.62 * B].map((y) => {
        const pl = new THREE.Mesh(cyl3(0.05 * B, 0.25 * B, mat.plug, 8), mat.plug); pl.position.set(0, y, uCh + 0.12 * B); g.add(pl); pick(pl, "ignition"); return pl;
      });
      const spark = new THREE.Mesh(keep(new THREE.SphereGeometry(0.16 * B, 12, 8)), basic(0xfff3b0, { transparent: true, opacity: 0, depthWrite: false }));
      spark.position.set(0, 0, uCh - 0.05 * B); g.add(spark);
      /* push-rod shroud tubes on top, from the crankcase out to the rocker box */
      for (const dx of [-0.22 * B, 0.22 * B]) pick(bar(new THREE.Vector3(dx, yTop - 0.05 * B, zCase - 0.1 * B), new THREE.Vector3(dx, 0.5 * B, uHead), 0.05 * B, mat.steel, g), "valvetrain");
      /* intake pipe up from the sump, exhaust pipe down and aft, from the head's underside (routing drawn) */
      const inPts = [new THREE.Vector3(0, ySump + 0.25 * H, 0.3 * zCase), new THREE.Vector3(0, yBot - 0.2 * B, zCase), new THREE.Vector3(-0.15 * B, -0.85 * B, uCh - 0.1 * B), new THREE.Vector3(-0.15 * B, -0.6 * B, uCh + 0.05 * B)];
      const exPts = [new THREE.Vector3(0.18 * B, -0.6 * B, uCh + 0.15 * B), new THREE.Vector3(0.25 * B, -1.3 * B, uCh + 0.1 * B), new THREE.Vector3(0.4 * B, ySump - 0.05 * H, zCase + 0.4 * B)];
      const inPipe = pipe(inPts, 0.12 * B, mat.pipe); g.add(inPipe); pick(inPipe, "induction");
      const exPipe = pipe(exPts, 0.13 * B, mat.hot); g.add(exPipe); pick(exPipe, "exhaust");
      cylS.push({ c, s, x, g, piston, rodG, rodM, charge, valves, spark, plugs, inPts, exPts });
    }

    /* ── ignition: two magnetos on the accessory housing, each with a lead to one plug in every cylinder ── */
    {
      const mags = [-1, 1].map((s) => {
        const m = new THREE.Mesh(cyl3(0.32 * B, 0.7 * B, mat.mag, 16), mat.mag); m.rotation.z = Math.PI / 2;
        m.position.set(x1 + 0.12 * L + 0.35 * B, yTop - 0.05 * B, s * 0.45 * zCase); body.add(m); pick(m, "ignition"); return m;
      });
      body.updateWorldMatrix(true, true);
      for (const k of cylS) for (const [j, pl] of k.plugs.entries()) {
        const mg = mags[j], a = mg.position.clone(), b = new THREE.Vector3(), mid = new THREE.Vector3();
        pl.getWorldPosition(b); body.worldToLocal(b);
        mid.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 0.2 * B, (a.z + b.z) / 2);
        const w = pipe([a, mid, b], 0.014 * B, mat.lead); body.add(w); pick(w, "ignition");
      }
      /* the injector on the sump's front */
      const inj = new THREE.Mesh(keep(new THREE.BoxGeometry(0.45 * B, 0.4 * B, 0.5 * B)), mat.mag); inj.position.set(0.36 * L, ySump + 0.05 * H, 0); body.add(inj); pick(inj, "induction");
    }

    /* ── cooling baffles over each bank ── */
    for (const s of [-1, 1]) {
      const xa = Math.min(...cylS.filter((k) => k.s === s).map((k) => k.x)) - 0.85 * B, xb = Math.max(...cylS.filter((k) => k.s === s).map((k) => k.x)) + 0.85 * B;
      const sheet = new THREE.Mesh(keep(new THREE.BoxGeometry(xb - xa, 0.012 * B + 0.001, uHead - zCase)), mat.baffle);
      sheet.position.set((xa + xb) / 2, 0.95 * B, s * (zCase + uHead) / 2); body.add(sheet); pick(sheet, "baffles");
    }

    /* ── propeller and spinner on the flange ── */
    const prop = new THREE.Group(); engine.add(prop);
    {
      const pr = fp.prop, sp = fp.spinner, omega = (2 * Math.PI * pr.rpm) / 60;
      pick(revolveX([[-0.03 * L - sp.len, 0.001], [-0.03 * L - 0.7 * sp.len, 0.55 * sp.r], [-0.03 * L - 0.25 * sp.len, 0.92 * sp.r], [-0.03 * L, sp.r], [-0.03 * L, 0.001]], mat.spin, prop), "propeller");
      const r0 = 0.6 * sp.r, nS = 16, nC = 12, pos = [], idx = [];
      const chord = (f) => pr.D * (0.06 + 0.025 * Math.sin(Math.PI * f)) * (1 - 0.45 * f ** 4);
      for (let i = 0; i <= nS; i++) {
        const f = i / nS, rr = r0 + f * (Rp - r0), ch = chord(f), t = ch * (0.13 - 0.08 * f);
        const b = Math.atan((pr.V0 + pr.vi) / (omega * rr)) + INCIDENCE, cb = Math.cos(b), sb = Math.sin(b);
        for (let k = 0; k < nC; k++) {
          const th = (2 * Math.PI * k) / nC, u = 0.5 * ch * Math.cos(th), v = 0.5 * t * Math.sin(th) * (1 + 0.3 * Math.cos(th));
          pos.push(u * sb + v * cb - 0.03 * L - 0.4 * sp.len, rr, -(u * cb - v * sb));      // mirrored: this propeller turns the other way from the turboprop's
        }
      }
      for (let i = 0; i < nS; i++) for (let k = 0; k < nC; k++) { const a = i * nC + k, q = i * nC + ((k + 1) % nC); idx.push(a, q, a + nC, q, q + nC, a + nC); }
      const geo = keep(new THREE.BufferGeometry()); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      for (let i = 0; i < pr.blades; i++) { const bl = new THREE.Mesh(geo, mat.blade); bl.rotation.x = (2 * Math.PI * i) / pr.blades; prop.add(bl); pick(bl, "propeller"); }
    }

    /* ── markers: intake and exhaust gas while those strokes last; cooling air down through the fins ── */
    const dotGeo = keep(new THREE.SphereGeometry(0.06 * B, 8, 6));
    const curves = [];
    for (const k of cylS) for (const [kind, pts] of [["intake", k.inPts], ["exhaust", k.exPts]]) {
      const curve = new THREE.CatmullRomCurve3(pts), im = new THREE.InstancedMesh(dotGeo, basic(0xffffff), MARKERS.pipe);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MARKERS.pipe * 3), 3);
      const hex = strokeHex(STROKES.find((q) => q.id === kind));
      for (let i = 0; i < MARKERS.pipe; i++) im.setColorAt(i, new THREE.Color(hex));
      k.g.add(im); curves.push({ k, kind, curve, im, s: Float32Array.from({ length: MARKERS.pipe }, (_, i) => i / MARKERS.pipe) });
    }
    const cool = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.035 * B, 6, 4)), basic(0x9ad0ff, { transparent: true, opacity: 0.85 }), MARKERS.cool);
    const coolPos = Array.from({ length: MARKERS.cool }, (_, i) => {
      const k = cylS[i % 4], q = (i * 0.618034) % 1, w = (i * 0.754878) % 1;
      return { k, dx: (q - 0.5) * 1.2 * B, u: zCase + 0.2 * B + w * (uHead - zCase - 0.2 * B), y: 1.4 * B - ((i * 0.569840) % 1) * 2.8 * B };
    });
    body.add(cool);

    /* ── labels, from the plan's parts ── */
    const name = Object.fromEntries(P.parts.map((p) => [p.id, p.name]));
    const outside = new Set(["propeller", "cylinders", "exhaust", "ignition", "sump", "accessory", "baffles", "induction"]);
    const lab = (key, x, y, z) => { if (!see && !outside.has(key)) return; st.root.add(st.label(name[key] ?? key, [x - L / 2, y, z], key)); };
    const k1 = cylS[0], k4 = cylS[3];
    lab("propeller", -0.05 * L, 0.6 * Rp, 0);
    lab("crankcase", 0.45 * L, yBot - 0.05 * B, 0);
    lab("cylinders", k1.x, 1.3 * B, k1.s * uCh);
    lab("pistons", xOf(2), 0.1 * B, sideOf(k4.c) * (uTDC - 0.4 * B));
    lab("crankshaft", 0.08 * L, -0.55 * B, 0);
    lab("valvetrain", xOf(3), 1.05 * B, -(uHead));
    lab("ignition", x1 + 0.14 * L, yTop + 0.5 * B, 0);
    lab("induction", 0.36 * L, ySump - 0.05 * H, 0);
    lab("sump", 0.7 * L, ySump, 0.4 * zCase);
    lab("accessory", x1 + 0.08 * L, yBot, -0.6 * zCase);
    lab("exhaust", xOf(4), ySump - 0.05 * H, zCase + 0.5 * B);
    lab("baffles", xOf(2), 1.15 * B, uHead * 0.8);

    engine.updateMatrixWorld(true);
    S = { engine, body, crank, cam, prop, cylS, curves, cool, coolPos, targets, l, hc, uCh, zCase, uHead,
      box: new THREE.Box3().setFromObject(see ? body : engine) };
    place(0);
    st.frame(S.box, DIRS[view]);
    highlight(hl);
  }

  /* everything that moves, at crank angle th (degrees, 0 at cylinder 1's firing top centre) */
  let th = 0;
  const mtx = new THREE.Matrix4(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(1e-6, 1e-6, 1e-6);
  function place(dt) {
    if (!S) return;
    const fp = P.fp, r = fp.crank, B = fp.bore, a = th * deg;
    S.crank.rotation.x = -a; S.prop.rotation.x = -a; S.cam.rotation.x = a / 2;          // clockwise from the rear; the camshaft at half speed
    for (const k of S.cylS) {
      const s = k.s, f = k.c.fire * deg, py = -s * r * Math.sin(f), pz = s * r * Math.cos(f);
      const cy = py * Math.cos(-a) - pz * Math.sin(-a), cz = py * Math.sin(-a) + pz * Math.cos(-a);   // the crankpin, rotated with the shaft
      const along = s * cz, across = cy, uPin = along + Math.sqrt(S.l * S.l - across * across);
      k.piston.position.z = uPin - 0.35 * B;
      /* the rod in the cylinder's frame: from the crankpin (along, across) to the piston pin (uPin, 0); x mirrored with the frame */
      k.rodG.position.set(0, across / 2, (along + uPin) / 2);
      k.rodM.scale.z = Math.hypot(uPin - along, across); k.rodG.rotation.x = Math.atan2(across, uPin - along);
      const crown = uPin + S.hc, h = Math.max(S.uCh - crown, 1e-4);
      k.charge.scale.set(1, h, 1); k.charge.position.z = crown + h / 2;
      const { phi, stroke } = strokeAt(k.c, th);
      k.charge.material.color.set(isDark ? stroke.dark : stroke.light);
      const spark = phi >= 720 - fp.sparkBTC || phi < 8;
      k.spark.material.opacity = spark ? 0.95 : 0; k.charge.material.opacity = spark ? 0.85 : 0.55;
      for (const v of k.valves) {
        const open = v.kind === "inlet" ? stroke.id === "intake" : stroke.id === "exhaust";
        v.g.position.z = open ? -LIFT * B * Math.sin(((phi % 180) / 180) * Math.PI) : 0;
      }
    }
    for (const c of S.curves) {
      const active = strokeAt(c.k.c, th).stroke.id === c.kind;
      for (let i = 0; i < c.s.length; i++) {
        if (dt && active) c.s[i] = (c.s[i] + dt * 0.9) % 1;
        c.curve.getPoint(c.s[i], v3); mtx.compose(v3, q, active ? one : none); c.im.setMatrixAt(i, mtx);
      }
      c.im.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < S.coolPos.length; i++) {
      const p = S.coolPos[i];
      if (dt) p.y = 1.4 * B - ((((1.4 * B - p.y + dt * 1.8 * B) % (2.8 * B)) + 2.8 * B) % (2.8 * B));
      mtx.makeTranslation(p.k.x + p.dx, p.y, p.k.s * p.u); S.cool.setMatrixAt(i, mtx);
    }
    S.cool.instanceMatrix.needsUpdate = true;
  }

  st.onFrame((step) => {
    if (!S || st.reduced) return;
    const dt = Math.max(0, step);                 // the first frame's step can come out below zero
    th = (th + dt * CRANK_REV_S * 360) % 720;
    place(dt);
  });

  function highlight(key) {
    hl = key;
    if (hlBox) { st.root.remove(hlBox); hlBox.geometry.dispose(); hlBox = null; }
    const objs = (key && S?.targets?.[key]) || [];
    if (!objs.length) return;
    const bb = new THREE.Box3();
    for (const o of objs) { o.updateWorldMatrix(true, true); bb.expandByObject(o); }
    if (bb.isEmpty()) return;
    bb.expandByScalar(0.01);
    hlBox = new THREE.Box3Helper(bb, new THREE.Color(st.palette.pick));
    st.root.add(hlBox);
  }

  build();
  return {
    setPlan(p) { P = p; build(); },
    setView(v) { if (PISTON_VIEWS.includes(v) && v !== view) { view = v; build(); } },
    setLabels: st.setLabels, highlight, zoom: st.zoom, resetView: st.resetView, resize: st.resize,
    setDark(d) { isDark = d; st.setDark(d); build(); },
    dispose() { for (const x of local.splice(0)) x.dispose?.(); st.dispose(); S = null; },
  };
}
