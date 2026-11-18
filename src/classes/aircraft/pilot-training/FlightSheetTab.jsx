/* =====================================================================
   FLIGHT SHEET TAB — Aircraft Sizer · Learn
   =====================================================================
   The 3D flight sheet (flight-sheet/) as a tab of its own, beside Pilot
   training. Like the modules, it reads the TRAINING CONTEXT, never the
   sizing result, and it is shown for the light trainer only; for any
   other type it explains why and offers to switch, so a deep link or the
   render gate never meets a blank. It keeps no progress, and its 3D
   scene (three.js) is fetched only when this tab opens.
   ===================================================================== */
import { SC } from "../../../lib/theme.js";
import { T } from "../../../ui/tokens.js";
import { Card } from "../../ui-kit.jsx";
import { getTrainingAircraftContext } from "./training-context.js";
import { DISCLAIMER } from "./course.js";
import { btn } from "./lesson-kit.jsx";
import { Disclaimer } from "./SourcesPanel.jsx";
import { PILOT_TRAINING_TYPES } from "./PilotTrainingTab.jsx";
import FlightSheet from "./flight-sheet/FlightSheet.jsx";

export default function FlightSheetTab({ type, mode, result, setType }) {
  if (!PILOT_TRAINING_TYPES.includes(type)) {
    return (
      <Card title="Flight sheet">
        <p style={{ fontSize: T.body, color: SC.muted, lineHeight: 1.6 }}>The flight sheet is available for the light piston trainer only in this phase. It flies the trainer's weight, wing and load limits.</p>
        {setType && <button type="button" style={btn(true)} onClick={() => setType("trainer")}>Switch to the trainer</button>}
      </Card>
    );
  }
  const tc = getTrainingAircraftContext({ type, mode, result });
  return (
    <div style={{ maxWidth: 1180 }}>
      <Disclaimer text={DISCLAIMER} />
      <FlightSheet tc={tc} />
    </div>
  );
}
