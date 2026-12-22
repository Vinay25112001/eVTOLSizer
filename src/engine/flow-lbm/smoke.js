/* Smoke in the flow picture: streaklines.

   A rake of nozzles stands at the west end of the lattice. Each nozzle lets a particle go for every `spacing` cells
   the stream travels, and every particle is then carried by the flow, so a line through one nozzle's particles is
   the line smoke from that nozzle would draw (a streakline; in a steady flow it is also a streamline). A particle
   that reaches a solid cell or the edge of the lattice stops being drawn and breaks its line there.

   The velocity at a point is interpolated between the four cell centres round it (cell i, j has its centre at
   i + 0.5, j + 0.5). A particle moves by the midpoint rule: half a step with the velocity where it is, then the
   whole step with the velocity found there. The field it is moved through is the latest one the solver handed
   over, held still for the steps since the one before; nothing here goes back into the flow.

   Adds no physics: lattice units throughout (cells, steps). */

/* Velocity at (x, y) from F = { nx, ny, ux, uy, solid, speed }. Outside the cell centres it is the far stream's,
   and the answer is false; inside a solid cell the answer is false too. */
export function velocityAt(F, x, y, out) {
  const gx = x - 0.5, gy = y - 0.5, i = Math.floor(gx), j = Math.floor(gy), nx = F.nx;
  if (i < 0 || j < 0 || i >= nx - 1 || j >= F.ny - 1) { out[0] = F.speed; out[1] = 0; return false; }
  const a = gx - i, b = gy - j, n = j * nx + i, ux = F.ux, uy = F.uy;
  out[0] = (ux[n] * (1 - a) + ux[n + 1] * a) * (1 - b) + (ux[n + nx] * (1 - a) + ux[n + nx + 1] * a) * b;
  out[1] = (uy[n] * (1 - a) + uy[n + 1] * a) * (1 - b) + (uy[n + nx] * (1 - a) + uy[n + nx + 1] * a) * b;
  return !F.solid[Math.floor(y) * nx + Math.floor(x)];
}

/* createSmoke({ nx, ny, speed, nozzles, spacing, margin, most, pulse, pulsePeriod })
     speed        the stream's speed at the rake (cells per step)
     nozzles      how many lines; they are spread evenly between `margin` cells from the bottom and from the top
     spacing      cells of stream travel between two particles of a line
     most         the most particles a line keeps (the oldest go first)
     pulse        true lets smoke out for pulsePeriod steps, then holds it back for as long, and so on
   .lines[k] = { y0, n, x, y, dead }: n particles, the oldest first; dead[i] = 1 marks a break in the line.
   .reset(solid) fills every line straight across the lattice, as in a stream nothing has disturbed yet.
   .clear() empties every line: the smoke then grows from the rake, which is what a flow already disturbed needs.
   .advance(steps, F) moves every particle through F for `steps` steps and lets the new ones out.
   .moved counts the times the lines have been changed (by reset, advance or clear): a picture of them made at one
   count is still right while the count stands. */
export const SMOKE_START = 1.2;        // where a new particle appears: just inside the west column

export function createSmoke({ nx, ny, speed, nozzles = 28, spacing = 1.3, margin = 3, most = 1600, pulse = false, pulsePeriod = 400 }) {
  const lines = [];
  for (let k = 0; k < nozzles; k++) {
    lines.push({ y0: margin + (ny - 2 * margin) * (k + 0.5) / nozzles, n: 0, x: new Float64Array(most), y: new Float64Array(most), dead: new Uint8Array(most) });
  }
  const S = { nx, ny, speed, nozzles, spacing, most, pulse, pulsePeriod, lines, travelled: 0, steps: 0, moved: 0 };
  const v1 = [0, 0], v2 = [0, 0];

  const push = (L, x, y, dead) => {
    if (dead && (L.n === 0 || L.dead[L.n - 1])) return;      // a break needs something before it to break from
    if (L.n === most) { L.x.copyWithin(0, 1); L.y.copyWithin(0, 1); L.dead.copyWithin(0, 1); L.n--; }
    L.x[L.n] = x; L.y[L.n] = y; L.dead[L.n] = dead ? 1 : 0; L.n++;
  };

  S.reset = (solid) => {
    for (const L of lines) {
      L.n = 0;
      /* the particles the rake would have let out so far, the furthest (the oldest) first */
      for (let k = Math.floor((nx - 2 - SMOKE_START) / spacing); k >= 0; k--) {
        const x = SMOKE_START + k * spacing;
        push(L, x, L.y0, solid ? solid[Math.floor(L.y0) * nx + Math.floor(x)] !== 0 : false);
      }
    }
    S.travelled = 0; S.steps = 0; S.moved++;
  };

  S.advance = (steps, F) => {
    if (!(steps > 0)) return;
    S.moved++;
    const sub = Math.max(1, Math.ceil(steps / 6)), dt = steps / sub, solid = F.solid;
    for (const L of lines) {
      const X = L.x, Y = L.y, D = L.dead;
      for (let k = 0; k < L.n; k++) {
        if (D[k]) continue;
        let x = X[k], y = Y[k];
        for (let s = 0; s < sub; s++) {
          velocityAt(F, x, y, v1);
          const ok = velocityAt(F, x + v1[0] * dt / 2, y + v1[1] * dt / 2, v2);
          x += v2[0] * dt; y += v2[1] * dt;
          if (!ok || x > nx - 1.5 || x < 0 || y < 0.6 || y > ny - 0.6 || solid[Math.floor(y) * nx + Math.floor(x)]) { D[k] = 1; break; }
        }
        X[k] = x; Y[k] = y;
      }
      /* keep one break between two stretches of smoke, and none before the first */
      let m = 0;
      for (let k = 0; k < L.n; k++) {
        if (D[k] && (m === 0 || D[m - 1])) continue;
        X[m] = X[k]; Y[m] = Y[k]; D[m] = D[k]; m++;
      }
      L.n = m;
    }
    S.travelled += steps * speed;
    while (S.travelled >= spacing) {
      S.travelled -= spacing;
      const on = !S.pulse || Math.floor(S.steps / S.pulsePeriod) % 2 === 0;
      for (const L of lines) push(L, SMOKE_START + S.travelled, L.y0, !on);
    }
    S.steps += steps;
  };

  S.clear = () => { for (const L of lines) L.n = 0; S.travelled = 0; S.steps = 0; S.moved++; };

  S.count = () => { let c = 0; for (const L of lines) for (let k = 0; k < L.n; k++) if (!L.dead[k]) c++; return c; };
  S.reset(null);
  return S;
}
