import { MissionFlight3D } from "../panels/mission-flight-3d/MissionFlight3D.jsx";
import { EvtolBuildLab } from "../panels/evtol-build/EvtolBuildLab.jsx";
import { PackView } from "../panels/evtol-pack/PackView.jsx";
import { CoolingView } from "../panels/evtol-cooling/CoolingView.jsx";
import { PowerView } from "../panels/evtol-power/PowerView.jsx";
import { CabinView } from "../panels/evtol-cabin/CabinView.jsx";

/* Tab 29 — Build eVTOL.
   The sized aircraft put together step by step on a hangar floor ruled in
   metres, then flown through the mission it was sized for. Both panels lived
   on the OpenVSP tab; they moved here (2026-11-18, the user's call) so the
   OpenVSP tab is about the model and its export, and a student building and
   test-flying has one place to do it. Index 29 is appended, not inserted, so
   every numeric ?tab= link keeps pointing where it did; the Tools group lists
   it beside OpenVSP.

   Between them (CHG-064), the battery pack the sizing counted, module by
   module, with every figure it rests on; it follows the units toggle.
   After it (CHG-065), six ways to cool that pack, each flown through the
   whole mission: analysis only, the sizing does not change. After that
   (CHG-069), the powertrain wired from the pack to every rotor: its
   feeders sized by NASA's cable rule and the loop that cools it, again
   analysis only. Then (CHG-071) the cabin: seats as NASA's reference
   cabins seat them, the doors cut from the fuselage and how each can open,
   the exit gauge, the glass, the floor and the crush depth under each
   seat, and the loads that must hold the pack beneath; analysis only.

   Nothing here computes: the panels read the converged result and the
   engine's geometry, and the flight is positioned by engine/mission-path.js. */
export function BuildEvtolTab(ctx) {
  const { params, SR, U } = ctx;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* The build: its parts at the sizing's own dimensions, the shapes
          nothing sizes marked as drawn. It hands over to the flight below. */}
      <EvtolBuildLab params={params} SR={SR}/>
      {/* The pack inside it: cells, modules, bus bars, junction box and tray,
          the figures beside them, the F-13 caveat above. */}
      <PackView params={params} SR={SR} U={U}/>
      {/* The pack's cooling: none, air, cold plate, immersion, PCM and PCM
          with air, switched and compared through the mission. */}
      <CoolingView params={params} SR={SR} U={U}/>
      {/* The powertrain: contactors, fuse, bus, a feeder to each motor
          sized by NASA's cable rule, and the coolant loop. */}
      <PowerView params={params} SR={SR} U={U}/>
      {/* The cabin: seats, doors and glass, the exit gauge, the floor and
          what lies under it, the pack's retention loads. */}
      <CabinView params={params} SR={SR} U={U}/>
      {/* The same aircraft flying its sized mission in 3D at true scale. It
          stops at each hover/wing-borne step and says the transition is not
          modelled, rather than drawing one. */}
      <MissionFlight3D params={params} SR={SR}/>
    </div>
  );
}
