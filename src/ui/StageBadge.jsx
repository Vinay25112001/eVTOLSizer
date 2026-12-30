/* A small fixed badge that says which stage this copy of the site is:
   DEVELOPMENT on the local dev server, STAGING on the test copy, nothing on
   evtolsizer.live. A 14-pixel tab at the top centre, in the gap above the
   header. It is rendered next to the app root (src/main.jsx), not inside it, so it adds nothing to the app's own layout or to any render the
   gates check, and it takes no clicks (pointer-events: none). */
import { STAGE, stageBadgeText } from "../config/env.js";
import { buildStamp } from "../lib/designfile.js";
import { T, MONO } from "./tokens.js";

export function StageBadge({ stage = STAGE, build = buildStamp() }) {
  const text = stageBadgeText(stage, build);
  if (!text) return null;
  return (
    <div role="status" aria-label={`This is the ${stage} copy of the site`} data-stage={stage}
      style={{ position: "fixed", top: 0, left: "50%", transform: "translateX(-50%)", zIndex: 2147483000,
        pointerEvents: "none", padding: "1px 10px", borderRadius: "0 0 3px 3px", background: "rgba(17,17,17,0.88)",
        color: "#fff", font: `600 ${T.micro}px/12px ${MONO}`, letterSpacing: "0.06em", whiteSpace: "nowrap" }}>
      {text}
    </div>
  );
}
