/* =====================================================================
   ROTOR MISMATCH — the refusal every frame-reading tab shows (N-203)
   =====================================================================
   The header's frame and the Sizing tab's rotor count are two inputs.
   Picking a frame sets the count (DroneStudio.jsx), as Build step 2
   does, but the count can still be edited afterwards. A tab that flies,
   scores or exports the frame with that sizing would then describe an
   aircraft that does not exist: one design's thrust, mass and rotor
   speed on another's layout. Those tabs show this card in its place,
   with the one-click match the Build and Fly tabs already offer.
   ===================================================================== */
import { SC } from "../../lib/theme.js";
import { T, S, SANS } from "../../ui/tokens.js";
import { Card } from "../ui-kit.jsx";
import { rotorMismatchText } from "./build-fly/build-steps.js";

export default function RotorMismatch({ title, mismatch, frame, set, what }) {
  return (
    <Card title={title}>
      <p style={{ fontSize: T.body, color: SC.text, lineHeight: 1.6, margin: `0 0 ${S.sm}px` }}>
        {rotorMismatchText(mismatch, frame)} {what}
      </p>
      <button type="button" onClick={() => set("rotors")(mismatch.frame)}
        style={{ fontFamily: SANS, fontSize: T.label, padding: "5px 11px", borderRadius: 3, cursor: "pointer",
                 background: SC.inset, color: SC.text, border: `1px solid ${SC.caution}` }}>
        Size it with {mismatch.frame} rotors, as the frame has
      </button>
    </Card>
  );
}
