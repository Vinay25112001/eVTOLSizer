/* =====================================================================
   FOCUS IN THE FLY ARENA (Drone Sizer · Fly · yourself), CHG-088
   =====================================================================
   The arena is the stage (the 3D view, which takes the flying keys, with
   its HUD buttons and the "Click to fly" overlay) and the control bar
   under it (camera, mode, Restart, Pause, the on-screen sticks).

   React's onBlur is the DOM's focusout and it bubbles: a handler on the
   arena hears every element in it lose focus. The event's relatedTarget
   is the element taking focus, or null when nothing focusable does
   (react.dev, "Handling focus events"; MDN, FocusEvent.relatedTarget).
   So focus moving between the arena's own parts is not leaving it, and
   only focus going outside the arena, or to nothing, pauses the flight.

   Before CHG-088 the stage paused on every focusout it heard, its own
   buttons' included (N-204): "Click to fly" and "Fly again" focused the
   stage and so paused the flight they had just resumed, a camera or mode
   chip or a rotor click paused a flight in progress, and the Pause chip
   took focus, paused, then toggled the flight straight back on.

   The flying keys are let go whenever the stage itself loses focus,
   because their key-up would land on whatever took it.
   ===================================================================== */

/** What a focusout in the arena does. `next` is the event's relatedTarget. */
export function arenaFocusOut(arena, stage, next) {
  const inside = (el) => !!(el && next && el.contains(next));
  return { releaseKeys: !inside(stage), pause: !inside(arena) };
}
