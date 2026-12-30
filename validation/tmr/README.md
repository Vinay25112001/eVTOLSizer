# Test data from NASA's Turbulence Modeling Resource

The grids and the surface table here are used by `validation/rans2d.mjs` (CHG-124) only. Nothing in the app
reads them.

**Source and licence.** NASA Turbulence Modeling Resource (TMR), Turbulence Model Benchmarking Working Group
(TMBWG), https://tmbwg.github.io/turbmodels/. The site is served from the GitHub repository TMBWG/turbmodels,
whose LICENSE is CC0 1.0 Universal (public-domain dedication); the NACA 0012 grids are from NASA's own archive of
the same resource (NASA work). Credit: "NASA Turbulence Modeling Resource, TMBWG, CC0 1.0". This data is not
covered by the project's Apache-2.0 licence and is not changed except as said below.

| File | What it is | From |
|---|---|---|
| `n0012familyI.6.p2dfmt.gz` | NACA 0012 C-grid, Family I level 6: 225 x 65 points, 14,336 cells, far field about 500 chords; PLOT3D 2-D formatted | the TMR's NACA 0012 grid archive (`naca0012numerics-grids.zip` on nasa.gov), the one member read by HTTP range request, byte for byte |
| `flatplate_clust2_3levelsdown_69x49.p2dfmt.gz` | 2DZP flat-plate grid, 69 x 49 points, 3,264 cells | `FlatPlate/Grids/flatplate_clust2_3levelsdown_69x49.p2dfmt`, gzipped here |
| `flatplate_clust2_2levelsdown_137x97.p2dfmt.gz` | 2DZP flat-plate grid, 137 x 97 points, 13,056 cells | `FlatPlate/Grids/flatplate_clust2_2levelsdown_137x97.p2dfmt`, gzipped here |
| `naca0012-surface-cfl3d.json` | CFL3D's SA solution of the NACA 0012 at 10 degrees (M 0.15, Re 6e6, no point vortex) on the finest Family II grid (7169 x 2049): Cp at x = 0.02 to 0.98 and cf at x = 0.10 to 0.90 on each side, every 0.01 | derived: the grid-convergence study's files `NACA0012numerics_val/cfl3d_cp_sa_nopv_corrected.dat` (zone "CFL3D, 0 lev dn, no PV, 2nd order turb advection") and `cfl3d_cf_sa_nopv.dat` (zone "CFL3D, 0 lev dn, no PV, 1st order turb advection"), each side's points sorted by x and interpolated linearly, six significant figures |

The single values the gate uses from other TMR files (CFL3D's CL and CD on the 14,336-cell grid, FUN3D's
incompressible cf at x = 0.970084071 on the two plate grids, the peak eddy viscosity 208.32) are written in the
gate beside the file each comes from.
