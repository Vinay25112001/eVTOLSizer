/* Where OpenVSP's script runner is, if it is here. OpenVSP is not a
   dependency of this project: a gate that needs it skips, and says so. Point
   OPENVSP_EXE at vspscript.exe to override the search. */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function findOpenVSP() {
  if (process.env.OPENVSP_EXE && existsSync(process.env.OPENVSP_EXE)) return process.env.OPENVSP_EXE;
  const home = join(process.env.USERPROFILE || "", "Downloads");
  for (const r of [home, "C:/Program Files", "C:/Program Files (x86)", "/usr/local/bin", join(home, "eVTOL")]) {
    if (!existsSync(r)) continue;
    for (const d of readdirSync(r)) {
      if (!/openvsp/i.test(d)) continue;
      /* a downloads folder holds the zip beside the unpacked tree */
      try { if (!statSync(join(r, d)).isDirectory()) continue; } catch { continue; }
      const inside = readdirSync(join(r, d), { withFileTypes: true }).filter((e) => e.isDirectory());
      for (const c of [join(r, d, "vspscript.exe"), ...inside.map((e) => join(r, d, e.name, "vspscript.exe"))])
        if (existsSync(c)) return c;
    }
  }
  return null;
}
