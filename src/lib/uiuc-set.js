// The UIUC Airfoil Coordinates Database, bundled with the app (CHG-094).
//
// The 1,679 coordinate files of the database's Selig-format set (coord_seligFmt.zip) sit unchanged in
// public/airfoils/uiuc/ and are fetched only when a user picks one; src/data/uiuc-index.js lists their
// names and first lines for the search, and is itself loaded only when the set is chosen. The data are
// used with permission, given in December 2026 on the condition that the source, the database's
// campus page, is credited, and that the credit reads "Data used with permission". They are not
// covered by this project's Apache-2.0 licence (see NOTICE and public/airfoils/uiuc/README.txt).
import { parseAirfoilFile } from "./airfoil-file.js";

export const UIUC_SET = {
  name: "UIUC Airfoil Coordinates Database",
  site: "m-selig.ae.illinois.edu",
  campus: "https://m-selig.ae.illinois.edu",
  page: "https://m-selig.ae.illinois.edu/ads/coord_database.html",
  permission: "Data used with permission",
  dir: "airfoils/uiuc/",
};
export const UIUC_CREDIT = `${UIUC_SET.name} (${UIUC_SET.site}) — ${UIUC_SET.permission}`;
export const SHOW = 20;

const squash = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
const words = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const stemOf = (file) => file.replace(/\.dat$/i, "");

/* The rows of the index a query finds, best first, and how many there are in all.
   Letters and digits only are compared, case aside, so "NACA 6412", "naca-6412" and "naca6412" are one
   query. A file whose name is the query comes first; then names that begin with it; then names that
   hold it; then the rest, whose name and first line together hold it, or hold every word of it.
   Alphabetical within each. An empty query finds nothing. */
export function searchSet(index, query, limit = SHOW) {
  const q = squash(query), ws = words(query);
  if (!q) return { matches: [], total: 0 };
  const hits = [];
  for (const [file, title] of index) {
    const stem = squash(stemOf(file)), all = `${stemOf(file)} ${title}`.toLowerCase();
    let rank;
    if (stem === q) rank = 0;
    else if (stem.startsWith(q)) rank = 1;
    else if (stem.includes(q)) rank = 2;
    else if (squash(all).includes(q) || ws.every((w) => all.includes(w))) rank = 3;
    else continue;
    hits.push([rank, file, title]);
  }
  hits.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return { matches: hits.slice(0, limit).map(([, f, t]) => [f, t]), total: hits.length };
}

/* Where the app serves one of the set's files, under the site's base path. */
export function setFileUrl(base, file) {
  const b = String(base ?? "/");
  return `${b.endsWith("/") ? b : `${b}/`}${UIUC_SET.dir}${encodeURIComponent(file)}`;
}

/* Fetches one of the set's files and reads it exactly as an uploaded file is read.
   Returns parseAirfoilFile's result with the file's name added, or { ok: false, file, error }. */
export async function readSetFile(file, base, get = globalThis.fetch) {
  let text;
  try {
    const r = await get(setFileUrl(base, file));
    if (!r.ok) return { ok: false, file, error: `${file} could not be fetched (HTTP ${r.status}).` };
    text = await r.text();
  } catch (e) {
    return { ok: false, file, error: `${file} could not be fetched: ${e?.message ?? e}` };
  }
  const p = parseAirfoilFile(text);
  return p.ok ? { ...p, file } : { ok: false, file, error: `${file}: ${p.error}` };
}

/* The line a result computed from one of the set's files carries with it. */
export function usedSentence(file) {
  return `Coordinates ${file} from the ${UIUC_SET.name} (${UIUC_SET.site}): ${UIUC_SET.permission.toLowerCase()}.`;
}
