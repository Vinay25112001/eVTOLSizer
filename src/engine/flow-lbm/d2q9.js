/* Two-dimensional lattice-Boltzmann flow on a square lattice (D2Q9), single relaxation time, in the form whose steady
   state is the incompressible Navier-Stokes equations.

   Sources, each read for this work:
   - Lattice, equilibrium, viscosity and the flow boundaries: Q. Zou and X. He, "On pressure and velocity flow boundary
     conditions and bounceback for the lattice Boltzmann BGK model", arXiv comp-gas/9611001 (Phys. Fluids 9, 1591, 1997).
     Eq. 1-3 give the lattice, nu = (2 tau - 1)/6 and cs^2 = 1/3 in lattice units. The equilibrium is their Eq. 10
     (the model they call d2q9i, from their reference [1]): f_eq = t_i [rho + 3 e.v + 4.5 (e.v)^2 - 1.5 v.v], with
     the velocity v = sum f e (Eq. 11) and the pressure p = cs^2 rho for a fluid of density 1. Its steady state is
     their Eq. 12-13, the incompressible equations; with the ordinary equilibrium (Eq. 3) a channel's density falls
     along its length and the speed rises with it, which they describe and which was measured here before the choice.
     Eq. 22-23 with 29 are the pressure (density) condition on a straight boundary. The numbering of the nine
     velocities is theirs: 0 rest, 1 = +x, 2 = +y, 3 = -x, 4 = -y, 5 = (+,+), 6 = (-,+), 7 = (-,-), 8 = (+,-).
     The east form used here is those equations turned to face the other way (the gate checks the density and
     both momenta it produces).
   - Walls and the body: bounce-back on the link, the surface half-way between a flow node and a solid node, and the
     force a link hands to the body: A. J. C. Ladd, arXiv comp-gas/9306004 (J. Fluid Mech. 271, 285, 1994), Eq. 3.2
     and 3.12. With a body at rest and no fluid inside it, Eq. 3.12 leaves 2 f c for each cut link, f being the
     population that leaves the flow node towards the body after the collision.
   - The west boundary, where the stream comes in, is Ladd's moving boundary node (Eq. 3.1 and 3.3): the population
     is turned back and 2 a1 rho (u_b . c) is added, u_b being the stream's velocity at the middle of the link and
     a1 the coefficient of u.c in the equilibrium, 3 t_i here. The inlet plane is therefore half a cell west of the
     first column. Zou and He's velocity condition (Eq. 17-18) was tried first: at tau 0.53 (the cylinder case at
     Reynolds number 100, 20 cells to the diameter) it grew without bound from the first column within 300 steps,
     with the stream still almost at rest. Their pressure condition is kept for the east boundary, behind a stretch
     of raised viscosity (the sponge): without that stretch it failed too, when the first vortices reached it.
   - The calm rule (an option, CHG-120). A cell may relax the energy moment e, its square epsilon and the two energy
     fluxes qx, qy at a rate r of their own while the two shear moments keep 1/tau. These are the moments of the D2Q9
     multiple-relaxation-time model as Lin, Scalo and Hesselink write it, arXiv 1707.05876 (2017), Appendix A.2, read
     as HTML: the matrix M (A9a), the rates S = diag(0, s2, s3, 0, s5, 0, s7, s8, s9) (A10), the shear viscosity
     (2/s8 - 1)/6 (A11) and the bulk viscosity (2/s2 - 1)/6 (A12), s2 being the rate of e. With every rate 1/tau it
     is the single relaxation time above, whose bulk viscosity is therefore its shear one. A larger bulk viscosity
     damps sound and leaves a shear flow alone: Dellar, Phys. Rev. E 64, 031203 (2001), abstract (read), proposes it
     for suppressing artifacts in simulations of nearly incompressible shear flows; Raghunathan and Sudhakar, arXiv
     2403.03475 (2024, read as HTML), trace the false pressure waves of weakly compressible methods, this one among
     them, to the start and damp them by a bulk viscosity. M's rows are orthogonal, so the collision is
     f* = f_eq + (1 - r)(f - f_eq) + (r - 1/tau) P, P being the part of f - f_eq in the two shear moments,
     (Nxx/4)(0,1,-1,1,-1,0,0,0,0) + (Nxy/4)(0,0,0,0,0,1,-1,1,-1), Nxx and Nxy their values in f - f_eq. At r = 1
     the four moments go to their equilibrium and the bulk viscosity is 1/6. The rule is used outside the box that
     holds the body's cells widened on every side, so that the air next to the body, and the force on it, are the
     single relaxation time's; the gate (validation/flow-calm.mjs) measures both viscosities and those forces.
   - The speed (CHG-121). A cell's nine populations sit side by side in one array, cell n's at 9 n to 9 n + 8, so the
     step reads and writes two arrays and not eighteen; the equilibrium is multiplied by 1/9 and 1/36 where it was
     divided by 9 and 36; and the departures f - f_eq the eddy viscosity sums are worked out once and used again by
     the collision. The physics is unchanged: the gate (validation/flow-speed.mjs) runs this solver beside a copy of
     CHG-120's, kept for the purpose in validation/lib, and finds the same populations to rounding, the reciprocals
     being the only change that moves a bit, and more steps a second.

   Everything is in lattice units: one cell, one step, density near 1. A caller turns a Reynolds number into tau with
   tauFor(). Nothing here knows about wings: it moves a fluid past whatever cells are marked solid. */

export const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
export const CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
export const WEIGHT = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
export const OPPOSITE = [0, 3, 4, 1, 2, 7, 8, 5, 6];
export const FLUID = 0, WALL = 1, BODY = 2;

/* Relaxation time for a speed (cells per step), a length (cells) and a Reynolds number: nu = U L / Re, tau = 3 nu + 1/2. */
export const tauFor = (speed, length, reynolds) => 3 * speed * length / reynolds + 0.5;

export function equilibrium(rho, u, v, out) {
  const uu = 1.5 * (u * u + v * v);
  for (let i = 0; i < 9; i++) {
    const eu = CX[i] * u + CY[i] * v;
    out[i] = WEIGHT[i] * (rho + 3 * eu + 4.5 * eu * eu - uu);
  }
  return out;
}

/* East boundary, density given and no cross flow: populations 3, 6, 7 are the unknown ones. Returns the x velocity. */
export function eastPressure(p, rho) {
  const ux = p[0] + p[2] + p[4] + 2 * (p[1] + p[5] + p[8]) - rho;
  const half = 0.5 * (p[2] - p[4]);
  p[3] = p[1] - (2 / 3) * ux;
  p[7] = p[5] + half - ux / 6;
  p[6] = p[8] - half - ux / 6;
  return ux;
}

/* createD2Q9({ nx, ny, tau, sides, outlet, farSpeed, smagorinsky, sponge, spongeTau })
     sides   "walls": rows 0 and ny-1 are solid, no-slip, the wall half a cell inside them.
             "open":  what enters through the top and bottom rows is the far stream's equilibrium.
             "slip":  the top and bottom of the lattice are smooth walls half a cell outside the first and last
                      rows: a population that leaves towards one comes back with its cross velocity turned round
                      and its velocity along the wall kept (the mirror image), so nothing crosses the wall and
                      nothing is slowed along it. A body touching such a wall turns the link back and the force
                      on that link is not counted.
     outlet  "pressure": density 1 and no cross flow on the last column (Zou and He).
             "carry":    what would enter from beyond the last column is what the node itself sent that way.
     farSpeed     the far stream's speed (cells per step); the west column's speed unless setInlet() gives a profile.
     smagorinsky  C in nu_t = C |S| (cells), 0 for none.
     sponge       how many columns before the east boundary have their viscosity raised (0 for none); spongeTau
                  is the relaxation time reached at the boundary.
     calm         -1 for none; else the calm rule (above) on every flow cell outside the box that holds the body's
                  cells widened by calm cells on every side, and on every flow cell when there is no body. reset()
                  and remask() find the box again. calmRate is the rule's rate r, 1 unless a test asks for another.
     plain        true sends every flow cell through the general pull, with none taking the short way an interior
                  cell has; the gate holds the two to the same bits.
   The caller marks cells in .solid (WALL or BODY), then calls reset(). */
export function createD2Q9({ nx, ny, tau = 0.6, sides = "walls", outlet = "pressure", farSpeed = 0.05, smagorinsky = 0, sponge = 0, spongeTau = 1, calm = -1, calmRate = 1, plain = false }) {
  const N = nx * ny;
  const solid = new Uint8Array(N);
  /* The populations before (cur) and after (nxt) a step: cell n's population i at 9 n + i. */
  let cur = new Float64Array(9 * N);
  let nxt = new Float64Array(9 * N);
  const rho = new Float64Array(N), ux = new Float64Array(N), uy = new Float64Array(N);
  /* The stream's x velocity on the inlet plane, at every half row: inlet[2 y] at row y, inlet[2 y + 1] half a row above. */
  const inlet = new Float64Array(2 * ny + 1).fill(farSpeed);
  const far = equilibrium(1, farSpeed, 0, new Float64Array(9));
  const p = new Float64Array(9), feq = new Float64Array(9);
  const tauAt = new Float64Array(nx);
  /* 0 a solid cell; 1 a flow cell whose eight neighbours are flow cells inside the lattice; 2 every other flow cell. */
  const kind = new Uint8Array(N);
  /* 1 on a flow cell where the calm rule applies: outside the body's box widened by calm cells, everywhere with no body. */
  const calmAt = new Uint8Array(N);
  const S = { nx, ny, N, solid, rho, ux, uy, inlet, tau, sides, outlet, farSpeed, smagorinsky, sponge, spongeTau, calm, calmRate, calmAt, tauAt, steps: 0, forceX: 0, forceY: 0 };

  S.setInlet = (profile) => { for (let k = 0; k <= 2 * ny; k++) inlet[k] = profile(k / 2); };

  /* The relaxation time column by column: tau everywhere, rising as the square of the distance into the last
     `sponge` columns up to spongeTau (when that is the larger), so that what reaches the east boundary is smooth. */
  S.setTau = (t) => {
    S.tau = t;
    for (let x = 0; x < nx; x++) {
      const d = S.sponge > 0 ? Math.max(0, (x - (nx - 1 - S.sponge)) / S.sponge) : 0;
      tauAt[x] = t + (S.spongeTau > t ? (S.spongeTau - t) * d * d : 0);
    }
  };

  const prepare = () => {
    if (S.sides === "walls") for (let x = 0; x < nx; x++) { solid[x] = solid[x] || WALL; solid[(ny - 1) * nx + x] = solid[(ny - 1) * nx + x] || WALL; }
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const n = y * nx + x;
      if (solid[n]) { kind[n] = 0; continue; }
      kind[n] = !plain && x > 0 && x < nx - 1 && y > 0 && y < ny - 1
        && !(solid[n - 1] | solid[n + 1] | solid[n - nx] | solid[n + nx] | solid[n - nx - 1] | solid[n - nx + 1] | solid[n + nx - 1] | solid[n + nx + 1]) ? 1 : 2;
    }
    calmAt.fill(0);
    if (S.calm >= 0) {
      let x0 = nx, x1 = -1, y0 = ny, y1 = -1;
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (solid[y * nx + x] === BODY) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const m = S.calm;
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        const n = y * nx + x;
        if (!solid[n] && (x1 < 0 || x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m)) calmAt[n] = 1;
      }
    }
  };

  S.reset = () => {
    prepare();
    equilibrium(1, S.farSpeed, 0, far);
    S.setTau(S.tau);
    for (let y = 0; y < ny; y++) {
      equilibrium(1, inlet[2 * y], 0, feq);
      for (let x = 0; x < nx; x++) {
        const n = y * nx + x, s = solid[n] !== FLUID;
        for (let i = 0; i < 9; i++) cur[9 * n + i] = nxt[9 * n + i] = s ? WEIGHT[i] : feq[i];
        rho[n] = 1; ux[n] = s ? 0 : inlet[2 * y]; uy[n] = 0;
      }
    }
    S.steps = 0; S.forceX = 0; S.forceY = 0;
  };

  /* A new body in a flow that keeps running: next holds the new marks (BODY or 0; the walls stay). A cell the body
     has left starts as fluid at rest. */
  S.remask = (next) => {
    for (let n = 0; n < N; n++) {
      const was = solid[n], now = was === WALL ? WALL : next[n] ? BODY : FLUID;
      if (now === was) continue;
      solid[n] = now;
      if (now === FLUID) for (let i = 0; i < 9; i++) cur[9 * n + i] = WEIGHT[i];
      rho[n] = 1; ux[n] = 0; uy[n] = 0;
    }
    prepare();
  };

  /* False once any flow cell holds a speed no flow here should reach (half a cell per step) or something that is not
     a number: the caller starts again. */
  S.healthy = () => {
    for (let n = 0; n < N; n++) if (!(ux[n] * ux[n] + uy[n] * uy[n] < 0.25)) return false;
    return true;
  };

  S.step = () => {
    const F = cur, G = nxt;
    const kS = 18 * Math.SQRT2 * S.smagorinsky, carry = S.outlet === "carry", slip = S.sides === "slip";
    const calmOn = S.calm >= 0, cr = S.calmRate, ch = 1 - cr;
    const lastX = nx - 1, lastY = ny - 1;
    let fx = 0, fy = 0;
    let t, v, p1, p2, p3, p4, p5, p6, p7, p8;
    for (let y = 0; y < ny; y++) {
      const hasS = y > 0, hasN = y < lastY;
      for (let x = 0; x < nx; x++) {
        const n = y * nx + x, kd = kind[n];
        if (kd === 0) continue;
        const p0 = F[9 * n + 0];
        if (kd === 1) {
          p1 = F[9 * (n - 1) + 1]; p3 = F[9 * (n + 1) + 3]; p2 = F[9 * (n - nx) + 2]; p4 = F[9 * (n + nx) + 4];
          p5 = F[9 * (n - nx - 1) + 5]; p6 = F[9 * (n - nx + 1) + 6]; p7 = F[9 * (n + nx + 1) + 7]; p8 = F[9 * (n + nx - 1) + 8];
        } else {
          const hasW = x > 0, hasE = x < lastX;
          /* Each population arrives from the node it left, n - c. From a solid node it is the one this node sent that
             way, turned back; if that solid is the body, twice its momentum is what the body received (Ladd, Eq. 3.12).
             Beyond the west column it is turned back with the stream's momentum added (Ladd, Eq. 3.3). Beyond the
             first or last row it is the far stream's, or with smooth walls the mirror image: the population the
             neighbour along the wall sent towards the wall. In a corner of the west column the mirror image is itself
             a link from the inlet, so it is turned back with the stream's momentum added, the stream's speed there
             taken as the row's own. */
          if (hasW) { t = solid[n - 1]; if (t) { v = F[9 * n + 3]; if (t === BODY) fx -= 2 * v; } else v = F[9 * (n - 1) + 1]; } else v = F[9 * n + 3] + (2 / 3) * inlet[2 * y];
          p1 = v;
          if (hasE) { t = solid[n + 1]; if (t) { v = F[9 * n + 1]; if (t === BODY) fx += 2 * v; } else v = F[9 * (n + 1) + 3]; } else v = carry ? F[9 * n + 3] : 0;
          p3 = v;
          if (hasS) { t = solid[n - nx]; if (t) { v = F[9 * n + 4]; if (t === BODY) fy -= 2 * v; } else v = F[9 * (n - nx) + 2]; } else v = slip ? F[9 * n + 4] : far[2];
          p2 = v;
          if (hasN) { t = solid[n + nx]; if (t) { v = F[9 * n + 2]; if (t === BODY) fy += 2 * v; } else v = F[9 * (n + nx) + 4]; } else v = slip ? F[9 * n + 2] : far[4];
          p4 = v;
          if (hasW && hasS) { t = solid[n - nx - 1]; if (t) { v = F[9 * n + 7]; if (t === BODY) { fx -= 2 * v; fy -= 2 * v; } } else v = F[9 * (n - nx - 1) + 5]; } else v = hasS ? F[9 * n + 7] + inlet[2 * y - 1] / 6 : !slip ? far[5] : !hasW ? F[9 * n + 7] + inlet[2 * y] / 6 : solid[n - 1] ? F[9 * n + 7] : F[9 * (n - 1) + 8];
          p5 = v;
          if (hasE && hasS) { t = solid[n - nx + 1]; if (t) { v = F[9 * n + 8]; if (t === BODY) { fx += 2 * v; fy -= 2 * v; } } else v = F[9 * (n - nx + 1) + 6]; } else v = !hasE ? (carry ? F[9 * n + 6] : far[6]) : slip ? (solid[n + 1] ? F[9 * n + 8] : F[9 * (n + 1) + 7]) : far[6];
          p6 = v;
          if (hasE && hasN) { t = solid[n + nx + 1]; if (t) { v = F[9 * n + 5]; if (t === BODY) { fx += 2 * v; fy += 2 * v; } } else v = F[9 * (n + nx + 1) + 7]; } else v = !hasE ? (carry ? F[9 * n + 7] : far[7]) : slip ? (solid[n + 1] ? F[9 * n + 5] : F[9 * (n + 1) + 6]) : far[7];
          p7 = v;
          if (hasW && hasN) { t = solid[n + nx - 1]; if (t) { v = F[9 * n + 6]; if (t === BODY) { fx -= 2 * v; fy += 2 * v; } } else v = F[9 * (n + nx - 1) + 8]; } else v = hasN ? F[9 * n + 6] + inlet[2 * y + 1] / 6 : !slip ? far[8] : !hasW ? F[9 * n + 6] + inlet[2 * y] / 6 : solid[n - 1] ? F[9 * n + 6] : F[9 * (n - 1) + 5];
          p8 = v;
          if (!hasE && !carry) {
            p[0] = p0; p[1] = p1; p[2] = p2; p[4] = p4; p[5] = p5; p[8] = p8;
            eastPressure(p, 1);
            p3 = p[3]; p6 = p[6]; p7 = p[7];
          }
        }
        const r = p0 + p1 + p2 + p3 + p4 + p5 + p6 + p7 + p8;
        const u = p1 - p3 + p5 - p6 - p7 + p8, w = p2 - p4 + p5 + p6 - p7 - p8;
        rho[n] = r; ux[n] = u; uy[n] = w;
        const base = r - 1.5 * (u * u + w * w), d1 = u + w, d2 = u - w;
        const e0 = (4 / 9) * base;
        const e1 = (base + 3 * u + 4.5 * u * u) * (1 / 9), e3 = (base - 3 * u + 4.5 * u * u) * (1 / 9);
        const e2 = (base + 3 * w + 4.5 * w * w) * (1 / 9), e4 = (base - 3 * w + 4.5 * w * w) * (1 / 9);
        const e5 = (base + 3 * d1 + 4.5 * d1 * d1) * (1 / 36), e7 = (base - 3 * d1 + 4.5 * d1 * d1) * (1 / 36);
        const e8 = (base + 3 * d2 + 4.5 * d2 * d2) * (1 / 36), e6 = (base - 3 * d2 + 4.5 * d2 * d2) * (1 / 36);
        const tau0 = tauAt[x];
        let om = 1 / tau0;
        /* The departures from equilibrium, which the eddy viscosity sums and the collision relaxes. */
        const n0 = p0 - e0, n1 = p1 - e1, n2 = p2 - e2, n3 = p3 - e3, n4 = p4 - e4, n5 = p5 - e5, n6 = p6 - e6, n7 = p7 - e7, n8 = p8 - e8;
        if (kS > 0) {
          const pxx = n1 + n3 + n5 + n6 + n7 + n8, pyy = n2 + n4 + n5 + n6 + n7 + n8, pxy = n5 - n6 + n7 - n8;
          om = 2 / (tau0 + Math.sqrt(tau0 * tau0 + kS * Math.sqrt(pxx * pxx + pyy * pyy + 2 * pxy * pxy)));
        }
        if (calmOn && calmAt[n] === 1) {
          /* The calm rule: the two shear moments relax at om as before, the energy, its square and the two energy
             fluxes at cr; mass and momentum are kept. */
          const g = 0.25 * (cr - om), A = g * (p1 - e1 - p2 + e2 + p3 - e3 - p4 + e4), B = g * (p5 - e5 - p6 + e6 + p7 - e7 - p8 + e8);
          G[9 * n + 0] = e0 + ch * (p0 - e0); G[9 * n + 1] = e1 + ch * (p1 - e1) + A; G[9 * n + 2] = e2 + ch * (p2 - e2) - A;
          G[9 * n + 3] = e3 + ch * (p3 - e3) + A; G[9 * n + 4] = e4 + ch * (p4 - e4) - A; G[9 * n + 5] = e5 + ch * (p5 - e5) + B;
          G[9 * n + 6] = e6 + ch * (p6 - e6) - B; G[9 * n + 7] = e7 + ch * (p7 - e7) + B; G[9 * n + 8] = e8 + ch * (p8 - e8) - B;
          continue;
        }
        /* p - om n is p + om (e - p) to the bit: e - p is -(p - e) exactly, and so are the product and the sum. */
        const o = 9 * n;
        G[o] = p0 - om * n0; G[o + 1] = p1 - om * n1; G[o + 2] = p2 - om * n2; G[o + 3] = p3 - om * n3; G[o + 4] = p4 - om * n4;
        G[o + 5] = p5 - om * n5; G[o + 6] = p6 - om * n6; G[o + 7] = p7 - om * n7; G[o + 8] = p8 - om * n8;
      }
    }
    const swap = cur; cur = nxt; nxt = swap;
    S.forceX = fx; S.forceY = fy; S.steps++;
  };

  /* The populations at a node as they stand between steps (after the collision), for tests. */
  S.populations = (n) => Array.from({ length: 9 }, (_, i) => cur[9 * n + i]);
  /* For tests: a node's populations set to the equilibrium of a density and a velocity. */
  S.place = (n, r, u, v) => { equilibrium(r, u, v, feq); for (let i = 0; i < 9; i++) cur[9 * n + i] = feq[i]; rho[n] = r; ux[n] = u; uy[n] = v; };
  return S;
}
