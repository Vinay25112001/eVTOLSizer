/* The Structure tab's flight-envelope title (CHG-048, F-R08).

   When a type gives no V_C, flight-envelope.js SETS it to the lowest value 25.335(a)(2) allows, V_B + 1.32 U_ref, and
   V_D to V_C / 0.8. Every gust load factor rises with V_C: the one at V_C directly, the one at V_B because 25.335(d)(1)
   builds V_B from the gust at V_C, and the one at V_D through V_D. The 25.337(b) manoeuvre limit does not. So the margin
   computed at that V_C is the largest the rule allows, and the title said "manoeuvre governs, by 22 %" as if it were the
   design's. It now says at which V_C. */
const pct = (x) => (Number.isFinite(x) ? x.toLocaleString("en-US", { maximumFractionDigits: 0, minimumFractionDigits: 0 }) : "—");

export function envelopeTitle(env) {
  if (!env || env.unavailable) return "Flight envelope";
  return `Flight envelope — ${env.governing} governs, by ${pct(100 * env.margin)} %`
    + (env.speeds?.vcIsAssumed ? " at the lowest V_C the rule allows" : "");
}
