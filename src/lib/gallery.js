/* =====================================================================
   THE DESIGN GALLERY'S ROWS: what a card says, what is published
   =====================================================================
   The cards said "Lift+Cruise" on every design, "6 hover rotors" and
   "D = 3 m" where the row had no number, and drew one fixed six-rotor
   aircraft whatever the design (N-54). The row published the account's
   e-mail address as the author (N-91), and took its numbers from the
   result on screen, which during typing belongs to the previous inputs.
   A failed delete, rename or update was not noticed (N-91).

   A card's layout, rotors and diameter are now those of the design's own
   inputs, read the way the app opens them; a row's numbers come from the
   design record it stores. Everything here is pure: no React, no network
   of its own (`send` is passed in), no engine run.
   ===================================================================== */

import { readDesignRecord, hashText } from "./designfile.js";
import { resolveConfiguration } from "../engine/configuration.js";
import { NO_VALUE, smPct, hasWingOf } from "./wing-borne.js";

/* The inputs a row opens with, or null when the row does not hold a design. */
export function inputsOf(raw) {
  try { return readDesignRecord(raw).inputs; } catch { return null; }
}

/* "Hybrid tilt + lift", "Multicopter": the layout's name without its note. */
export function layoutName(inputs) {
  if (!inputs) return NO_VALUE;
  return resolveConfiguration(inputs, inputs.nPropHover).label.split(" — ")[0];
}

/* Did the row itself name a layout? One that did not (saved before there
   were six) opens with today's default, which the card has to say. */
export const namesLayout = (raw) => {
  let o = raw;
  if (typeof o === "string") { try { o = JSON.parse(o); } catch { return false; } }
  return typeof (o?.inputs ?? o)?.configType === "string";
};

/* What the card and the detail panel print about the aircraft itself. */
export function factsOfInputs(raw) {
  const q = inputsOf(raw);
  if (!q) return { readable: false, layout: NO_VALUE, nProp: null, Drotor: null, hasWing: true, assumedLayout: false };
  return {
    readable: true,
    layout: layoutName(q),
    nProp: Number.isFinite(q.nPropHover) ? q.nPropHover : null,
    Drotor: Number.isFinite(q.propDiam) ? q.propDiam : null,
    hasWing: hasWingOf(q),
    assumedLayout: !namesLayout(raw),
  };
}

/* The stored tags, with the rotor count the design has. */
export const tagsOf = (stored, nProp) => [...stored.filter((t) => !/^\d+-rotor$/.test(t)), ...(nProp ? [`${nProp}-rotor`] : [])];

/* THE AUTHOR IS A NAME, NEVER AN ADDRESS. The session's display name falls
   back to the part of the e-mail address before the "@" (AuthSystem.jsx
   buildDisplayName), so only the first and the last name are used. */
export function authorOf(user) {
  const full = [user?.firstName ?? user?.first_name, user?.lastName ?? user?.last_name]
    .filter((s) => typeof s === "string").join(" ").replace(/\s+/g, " ").trim();
  return full && !full.includes("@") ? full : "Community";
}

/* A row published before this still holds an address: it is not shown. */
export const shownAuthor = (a) => (typeof a === "string" && a.trim() && !a.includes("@") ? a : "Community");

/* The columns that follow from the design. `embedded` is what is stored:
   embedRecord(makeDesignRecord(…)), whose outputs were computed from exactly
   those inputs. Null when the sizing does not converge: there is no mass to
   publish. */
export function resultColumns(embedded) {
  const out = embedded?._design?.outputs, q = inputsOf(embedded);
  if (!out || out._diverged || out.r2Converged === false || !(out.MTOW > 0) || !q) return null;
  return {
    config: layoutName(q),
    mtow: out.MTOW,
    range_km: q.range,
    bwing: +(out.bWing || 0).toFixed(1),
    n_prop: q.nPropHover,
    drotor: q.propDiam,
    payload: q.payload,
    /* a number column: 0 for a design with no margin, read back through hasWingOf */
    sm: Number.isFinite(out.SM) ? +smPct(out.SM) : 0,
    etot: +(out.Etot || 0).toFixed(1),
    tags: JSON.stringify(tagsOf(["Community"], q.nPropHover)),
    params: JSON.stringify(embedded),
  };
}

export const NOT_CONVERGED = "The sizing does not converge on these inputs, so there is no result to publish.";

/* A write, and whether it happened. The gallery answers 2xx with no rows when
   its row policies let nothing through, so a change or a deletion has happened
   only if the row came back. */
export async function galleryWrite(send, url, init, what, { wantRow = true } = {}) {
  let r;
  try { r = await send(url, { ...init, headers: { ...init.headers, Prefer: wantRow ? "return=representation" : "return=minimal" } }); }
  catch (e) { return { ok: false, message: `${what} failed: the gallery could not be reached (${e.message}).` }; }
  if (!r.ok) {
    let why = "";
    try { why = (await r.text()).slice(0, 160); } catch { /* the status says enough */ }
    return { ok: false, message: `${what} failed: the gallery answered ${r.status}${why ? ` (${why})` : ""}.` };
  }
  if (!wantRow) return { ok: true };
  let rows = null;
  try { rows = await r.json(); } catch { rows = null; }
  return Array.isArray(rows) && rows.length ? { ok: true } : { ok: false, message: `${what} failed: the gallery changed nothing.` };
}

/* The list, or why there is none. */
export async function galleryRead(send, url, init) {
  let r;
  try { r = await send(url, init); } catch (e) { return { rows: [], error: `The community designs could not be loaded (${e.message}).` }; }
  if (!r.ok) return { rows: [], error: `The community designs could not be loaded (the gallery answered ${r.status}).` };
  try {
    const rows = await r.json();
    if (Array.isArray(rows)) return { rows, error: "" };
  } catch { /* below */ }
  return { rows: [], error: "The community designs could not be loaded (the answer was not a list)." };
}

/* One drawing per stored input set: the id alone would keep an old drawing
   after the design is updated. */
export const planKey = (id, raw) => `${id}:${hashText(typeof raw === "string" ? raw : JSON.stringify(raw ?? null))}`;

/* The published numbers that today's engine does not reproduce, as printed.
   `now` is the worker's answer (gallery-plan.js); undefined until it is there. */
export function movedFrom(card, now, U) {
  if (!now) return [];
  if (!now.ok) return now.diverged ? [["Sizing", "published", "does not converge on today's engine"]] : [];
  const kWh = (v) => (Number.isFinite(v) ? (+v).toFixed(1) : NO_VALUE);
  return [
    ["MTOW", `${U.mass(card.MTOW)} ${U.massU}`, `${U.mass(now.MTOW)} ${U.massU}`],
    ["Wingspan", card.hasWing ? `${U.len(+(card.bWing || 0).toFixed(1))} ${U.lenU}` : NO_VALUE, card.hasWing ? `${U.len(+(now.bWing || 0).toFixed(1))} ${U.lenU}` : NO_VALUE],
    ["SM", card.SM == null ? NO_VALUE : `${smPct(card.SM / 100)} %`, now.SM == null ? NO_VALUE : `${smPct(now.SM)} %`],
    ["Energy", `${kWh(card.Etot)} kWh`, `${kWh(now.Etot)} kWh`],
  ].filter(([, was, is]) => was !== is);
}
