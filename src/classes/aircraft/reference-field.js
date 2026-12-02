/* The field length behind the aerodrome code number (CHG-050, F-R22).

   The code number used to come from the take-off field length REQUIRED, an input, under a source string calling it the
   aeroplane's own. The aeroplane's own is what classifies it: Airbus's A320 airport planning document (section 3-3-3,
   Jun 01/24, held in the corpus) classes the A320-200 code 3C up to 73,500 kg take-off weight and 4C above it.

   Here it is each class's own take-off line, inverted at the design's thrust-to-weight (or power-to-mass) and wing
   loading, at sea level in a standard atmosphere (sigma = 1):
     jets, Loftin's line (Scholz 5.10)    s = (m/S) k_TO / ((T/W) CLmax,TO)
     jets, the 25.109/25.113 run          takeoffFieldLength() at field elevation 0 and ISA + 0
     turboprop (Scholz & Nita)            s = s_req ((m/S) / (m/S)_line) ((P/m)_line / (P/m)); V2 comes from the
                                          landing field, so s goes as (m/S) / (P/m) on that line
   When take-off sizes the engines at a sea-level field, s is the requirement. When another case sizes them, the engines
   are larger than take-off needs and s is shorter: the business jet's initial cruise altitude gives 936 m, against
   1,091 m required. A class with no line to invert falls back to the requirement and says so. */
import { takeoffFieldLength } from "../transport/takeoff.js";

const AT = "at this design's {X} and wing loading, at sea level in a standard atmosphere";

export function referenceFieldLength(result) {
  const p = result.raw?.inputs ?? {}, c = result.raw?.constraints ?? {};
  const requiredM = p.takeoffFieldLengthM, ws = result.wingLoadingKgM2, x = result.propulsion?.toWeight;
  if (!(requiredM > 0)) return null;
  const own = (m, basis) => (Number.isFinite(m) && m > 0 ? { m, basis, requiredM, own: true } : null);
  let f = null;
  if (result.propulsion?.kind === "thrust" && ws > 0 && x > 0) {
    f = c.takeoffMethod === "far25"
      ? own(takeoffFieldLength({ ...p, fieldElevationFt: 0, fieldDeltaIsaC: 0 }, ws, x).fieldLengthM,
            "the class's 25.109/25.113 take-off run " + AT.replace("{X}", "thrust-to-weight"))
      : own(ws * p.kTakeoff / (x * p.clMaxTakeoff),
            "the class's take-off line (Loftin, Scholz 5.10) " + AT.replace("{X}", "thrust-to-weight"));
  } else if (result.propulsion?.kind === "power" && ws > 0 && x > 0 && c.pmTakeoff > 0 && c.wsTakeoff > 0) {
    f = own(requiredM * (ws / c.wsTakeoff) * (c.pmTakeoff / x),
            "the class's take-off line (Scholz & Nita) " + AT.replace("{X}", "power-to-mass"));
  }
  return f ?? { m: requiredM, basis: "this class gives no take-off line to invert", requiredM, own: false };
}
