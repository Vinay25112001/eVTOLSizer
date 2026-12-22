/* =====================================================================
   WIND TUNNEL TAB (index 30, appended; CHG-091)
   =====================================================================
   A 2D smoke picture of the flow past a wing section, computed in the
   browser. It is a picture at a Reynolds number hundreds to thousands of
   times below flight and says so on the picture itself: no force is read
   from it. The section's lift, drag and moment at the flight Reynolds
   number are the Wing & Aero tab's section polar.

   The tab reads the sized wing only for two things: the section it starts
   with (when the design has a wing and its section is a NACA 4- or 5-digit
   one) and the flight Reynolds number it names beside the picture's. It
   changes nothing in the design.
   ===================================================================== */
import { WindTunnelPanel } from "../panels/WindTunnelPanel.jsx";

export function WindTunnelTab(ctx) {
  const { SR } = ctx;
  return (
    <div data-wind-tunnel="tab">
      <WindTunnelPanel SR={SR} />
    </div>
  );
}
