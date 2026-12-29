/* =====================================================================
   THE WIND TUNNEL'S GUIDE (CHG-118): the steps of its first-visit tour
   =====================================================================
   A short tour of the Wind tunnel tab. It opens by itself the first time
   the tab is opened in a browser, and again from the tab's "?" button.
   Each step lights one part of the tab and says what it is for; the rest
   of the page is dimmed and cannot be used until the tour ends. It goes
   down the page: the picture, the line under it, the buttons over it,
   the controls under it and the 3D view below, then back to the "?"
   button that opens it again.

   The look is the approved prototype's (the "Wind tunnel prototype" page,
   2026-12-22). How the card behaves follows the W3C's WAI-ARIA Authoring
   Practices Guide, "Dialog (Modal) Pattern": focus moves into the card
   when it opens (to Next, the button most used); Tab and Shift+Tab go
   round the card's own buttons; Escape closes it; when it closes, focus
   goes back to the "?" button; the card is role="dialog" with
   aria-modal="true" and is named by its visible title; the page under it
   is inert.

   The steps name the parts they light by a CSS selector, so the gate can
   check that every part is on the page; a part that is not on the page
   when the tour opens is left out of it. Their words say only what the
   tab does. This file is pure: the steps, the key the browser remembers
   the tour under, and where the lit box and the card go in a window of a
   given size. No physics, and nothing in the design changes.
   ===================================================================== */

/* Saved in this browser only, as the display settings are (lib/display.js); every access is guarded, so a browser
   that keeps nothing simply shows the tour again next time. */
export const GUIDE_KEY = "evtol-wind-tunnel-guide";
/* The tour waits this long after the tab opens, so the picture is on the page before a part of it is lit. */
export const GUIDE_DELAY_MS = 700;

export const GUIDE_STEPS = [
  { target: '[data-wt="stage"]', title: "The test section",
    text: "Air enters at the left and leaves at the right. Smoke leaves a rake of nozzles at the inlet, and each white line is carried by the flow the browser computes round the section. The plate at the top right names the section, its angle and the picture's Reynolds number." },
  { target: '[data-wt="banner"]', title: "A picture, not forces",
    text: "The picture is computed at a Reynolds number hundreds to thousands of times below flight, so it shows the shape of the flow and no force is read from it. The section's lift, drag and moment at the flight Reynolds number are computed apart, under the controls." },
  { target: '[data-wt="toolbar"]', title: "Choose what you see",
    text: "Field puts the air's speed, pressure or vorticity behind the smoke, or nothing. Show turns the smoke lines, pulsed smoke and arrows on and off. Run or pause the air, or start the flow again." },
  { target: '[data-wt="how"]', title: "How is this made?",
    text: "This button opens how the picture is computed, how far the solver has been checked, and why no force is read from it." },
  { target: '[data-wt="controls"]', title: "Set up the test",
    text: "Choose the section by its NACA number or from a coordinate file, set the angle of attack, and pick the picture's Reynolds number, grid and smoke nozzles. Raise the angle until the smoke lets go of the upper surface." },
  { target: '[data-wt="forces"]', title: "The section in flight",
    text: "The same section at the same angle, at the sized wing's cruise Reynolds and Mach numbers, from the solver of the Wing & Aero tab's section polar: its lift, drag and moment, the pressure along its chord with suction drawn up, and its lift and drag against the angle, which show where it stalls." },
  { target: '[data-fe="panel"]', title: "The aircraft in 3D",
    text: "Below the tunnel, the sized aircraft as the flow elements the app's own checks use: the wing as a vortex lattice, the body as a slender body and the rotors as actuator discs, in cruise or in hover. This is a picture too: no force is read from it." },
  { target: '[data-wt="guide"]', title: "Come back any time",
    text: "The guide opens again from this ? button." },
];
export const GUIDE_LAST_LABEL = "Start testing";

/* In pixels: the lit box stands this far outside the part; the card this far from it; nothing comes nearer than
   EDGE to the window's sides, and the lit box no nearer than RIM. */
export const GUIDE_PAD = 6, GUIDE_GAP = 14, GUIDE_EDGE = 8, GUIDE_RIM = 2;

/* Whether the tour has been seen in this browser. */
export function guideSeen(store = typeof window !== "undefined" ? window.localStorage : null) {
  try { return store?.getItem(GUIDE_KEY) === "seen"; } catch { return false; }
}
export function markGuideSeen(store = typeof window !== "undefined" ? window.localStorage : null) {
  try { store?.setItem(GUIDE_KEY, "seen"); } catch { /* not remembered: it shows again next time */ }
}

/* The part is seen only inside the boxes above it that cut what they hold: in the app, the scrolling area under
   its header and tab bars and beside its side bar. clip ({left, top, right, bottom}, in the window) is that box;
   left out, it is the whole window. */
const whole = (view) => ({ left: 0, top: 0, right: view.w, bottom: view.h });

/* How far to scroll before a step is shown, from the part's box r ({top, bottom, height}), the card's size
   card ({w, h}), the window's view ({w, h}) and the box the part is seen in. Nothing, when the part is wholly in
   that box already. Otherwise the part and the card under it are put in the middle of the box when both fit in
   it, and the part's top EDGE below the box's top when they do not. Positive scrolls down. */
export function guideScroll(r, card, view, clip = whole(view)) {
  const lo = Math.max(0, clip.top), hi = Math.min(view.h, clip.bottom);
  if (r.top >= lo + GUIDE_EDGE && r.bottom <= hi - GUIDE_EDGE) return 0;
  const both = r.height + GUIDE_GAP + card.h;
  const top = both + 2 * GUIDE_EDGE <= hi - lo ? lo + (hi - lo - both) / 2 : lo + GUIDE_EDGE;
  return r.top - top;
}

/* Where the lit box and the card go, for the part's box r ({left, top, right, bottom}) after any scroll. The lit
   box is the part with GUIDE_PAD round it, cut to the box the part is seen in and to the window: it never lights
   the bars over a part that runs under them. The card goes under the part as it is seen when it fits there, over
   it when it fits there, and otherwise over the part's lower edge at the window's foot; it is always wholly
   inside the window (a window smaller than the card keeps its top-left corner in and scrolls the card's text). */
export function guidePlace(r, card, view, clip = whole(view)) {
  const c = { left: Math.max(0, clip.left), top: Math.max(0, clip.top), right: Math.min(view.w, clip.right), bottom: Math.min(view.h, clip.bottom) };
  const v = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
  const left = Math.max(GUIDE_RIM, c.left, r.left - GUIDE_PAD), right = Math.min(view.w - GUIDE_RIM, c.right, r.right + GUIDE_PAD);
  const top = Math.max(GUIDE_RIM, c.top, r.top - GUIDE_PAD), bottom = Math.min(view.h - GUIDE_RIM, c.bottom, r.bottom + GUIDE_PAD);
  const hole = { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  const below = v.bottom + GUIDE_GAP, above = v.top - GUIDE_GAP - card.h;
  let side, y;
  if (below + card.h <= view.h - GUIDE_EDGE) { side = "below"; y = below; }
  else if (above >= GUIDE_EDGE) { side = "above"; y = above; }
  else { side = "over"; y = view.h - card.h - GUIDE_EDGE; }
  y = Math.max(GUIDE_EDGE, Math.min(view.h - card.h - GUIDE_EDGE, y));
  const x = Math.max(GUIDE_EDGE, Math.min(view.w - card.w - GUIDE_EDGE, v.left));
  return { hole, card: { left: x, top: y }, side };
}
