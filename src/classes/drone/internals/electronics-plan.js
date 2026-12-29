/* =====================================================================
   DRONE FLIGHT ELECTRONICS — the plan (pure: no React, no DOM)
   =====================================================================
   The sized drone wired to a flight controller the reader picks, and the
   throttle command that controller sends each speed controller at the
   sized hover. Every number, sentence and colour slot the panel shows is
   made here; FlightElectronicsView.jsx only draws it.

   WHERE EACH FIGURE COMES FROM, by its basis tag (as the power path's):
     sized     the sizer's result, read through droneSized()
     source    a published value: a catalogue entry, a guide, a driver
     derived   worked out here from those, the rule beside it
     assumed   a choice this view makes where nothing is published
     drawn     sized by nothing: the shapes and the layout

   THE SIZING CHOOSES NO FLIGHT CONTROLLER. It books the avionics as a
   declared mass and power (design-state.js). The board is the panel's own
   choice, as the motor panel's operating point is, and the sizing reads
   none of it.

   THE WIRING, BY ROLE (PX4 User Guide and ArduPilot documentation, read
   2026-12-28):
     - each speed controller takes the pack's power on its own two leads,
       and from the board a signal wire with its ground: "There is no setup
       that does not require signal ground to be connected!" (PX4, PWM
       Servos and ESCs);
     - DShot ESCs "can only be connected to the FMU, and usually only to
       some subset of pins"; boards with both an FMU and an IO processor
       "usually label them as AUX (FMU) and MAIN (IO)", and the DShot ESCs
       go to AUX (PX4, DShot ESCs); "The 8 "MAIN" outputs of autopilots
       using an IOMCU (like PixHawk and Cube), cannot be used for DShot"
       (ArduPilot, DShot ESCs, which adds the 4.5 firmware's BRD_IO_DSHOT
       for some F103 IO processors); a PWM ESC may take either group: PX4's
       Pixhawk 6X quick start puts the motors on I/O PWM OUT (MAIN), which is
       drawn, and PX4's actuator guide says "PWM AUX outputs are preferred
       over the PWM MAIN outputs for controlling motors (they have lower
       latency)", which the plan says;
     - boards without an IO processor have one output group, MAIN;
     - the power module's readings go where their kind says: an analog or
       an I2C module to the board's power port (PX4's Pixhawk 6X quick
       start: the power port "takes in I2C digital signal from the PM02D"),
       a DroneCAN one to a CAN port; a module with no readings sends none.
   Connector names, pin order and how many outputs carry DShot are each
   board's own; the plan says so where the catalogue does not give them.

   THE DSHOT FRAME (PX4-Autopilot at commit 58453d9, 2026-12-04, BSD-3-
   Clause; read, nothing copied): dshot.c gives the frame as "bits 1-11 -
   throttle value (0-47 are reserved for commands, 48-2047 give 2000 steps
   of throttle resolution)", "bit 12 - dshot telemetry enable/disable",
   "bits 13-16 - XOR checksum"; the checksum is the XOR of the three
   nibbles above it (inverted for bidirectional DShot, which this view does
   not draw); the 16 bits go out most significant first; a frame lasts
   16 × 10⁶ ÷ rate µs. px4_arch/dshot.h holds a one high for 75 % of its
   bit and a zero for 37.5 %. The rate is the number in the name, in
   kilobits a second (PX4, DShot ESCs; ArduPilot: "DShot1200 at
   1200kbaud"). No standard publishes DShot; this is the frame PX4 sends.

   THE PWM PULSE (PX4, ESC Calibration): calibration sets "a fixed maximum
   (2000us) and minimum (1000us) PWM input"; "the default range can differ
   even between ESCs of the same model". One ESC here publishes its own
   range (the ALPHA 60A: "Throttle Pos. Range 1100-1940 us"); the rest take
   PX4's. The pulse repeats at PX4's default output rate, 400 Hz (Actuator
   Configuration and Testing).

   THE COMMAND AT HOVER is the sizer's hover duty mapped onto the command's
   range in a straight line (assumed: no ESC maker states its map from the
   command to the duty).

   ANALYSIS ONLY. Nothing in the sizing reads this.
   ===================================================================== */
import { FLIGHT_CONTROLLERS } from "../../../data/drone-components.js";
import { droneSized, boardsOf } from "./power-path-plan.js";

export const ELEC_TITLE = "Flight electronics — the sized drone wired to a flight controller, and the throttle command it sends";
export const ELEC_CAVEAT = "Analysis only. The sizing chooses no flight controller: it books the avionics as a declared mass "
  + "and power. Pick a board to see the sized drone wired to it. The wiring is drawn by role, as PX4's and ArduPilot's guides "
  + "describe it; each board's connector names and pin order are its own and are not drawn.";

export const PX4_COMMIT = "58453d9a20067aa6be057bc39ed757deeb9e71a3";
export const SOURCES = Object.freeze({
  px4Dshot: "PX4 User Guide, DShot ESCs (docs.px4.io, read 2026-12-28)",
  px4Pwm: "PX4 User Guide, PWM Servos and ESCs (docs.px4.io, read 2026-12-28)",
  px4Cal: "PX4 User Guide, ESC Calibration (docs.px4.io, read 2026-12-28)",
  px4Act: "PX4 User Guide, Actuator Configuration and Testing (docs.px4.io, read 2026-12-28)",
  px4Wiring: "PX4 User Guide, Holybro Pixhawk 6X Wiring Quick Start (docs.px4.io, read 2026-12-28)",
  apDshot: "ArduPilot Copter documentation, DShot ESCs (ardupilot.org, read 2026-12-28)",
  px4Driver: `PX4-Autopilot ${PX4_COMMIT.slice(0, 7)} (2026-12-04, BSD-3-Clause): dshot.c and px4_arch/dshot.h`,
});

/* ── DShot ── */
export const DSHOT = Object.freeze({
  bits: 16, throttleBits: 11, telemetryBits: 1, checksumBits: 4,
  firstThrottle: 48, lastValue: 2047, steps: 2000, high1: 0.75, high0: 0.375,
  kbps: Object.freeze({ DShot150: 150, DShot300: 300, DShot600: 600, DShot1200: 1200 }),
});
/* The frame's three fields, first bit to last; the view colours them by slot. */
export const DSHOT_FIELDS = Object.freeze([
  Object.freeze({ key: "throttle", name: "throttle value", from: 0, to: 11, slot: 0 }),
  Object.freeze({ key: "telemetry", name: "telemetry request", from: 11, to: 12, slot: 2 }),
  Object.freeze({ key: "checksum", name: "checksum", from: 12, to: 16, slot: 4 }),
]);
export function dshotFrame(value, telemetry = false) {
  if (!Number.isInteger(value) || value < 0 || value > DSHOT.lastValue) throw new Error(`a DShot value is a whole number from 0 to ${DSHOT.lastValue}, not ${value}`);
  const p = (value << 1) | (telemetry ? 1 : 0);
  const checksum = (p ^ (p >> 4) ^ (p >> 8)) & 0xf;
  const packet = (p << 4) | checksum;
  const bits = Array.from({ length: DSHOT.bits }, (_, i) => (packet >> (DSHOT.bits - 1 - i)) & 1);
  return { value, telemetry: !!telemetry, checksum, packet, bits };
}
/* The duty, 0 to 1, onto the 2000 throttle steps 48 to 2047, in a straight line (assumed). */
export const dshotCommand = (duty) => DSHOT.firstThrottle + Math.round(Math.min(1, Math.max(0, duty)) * (DSHOT.steps - 1));
export function dshotTiming(kbps) {
  const bitUs = 1000 / kbps;
  return { bitUs, frameUs: DSHOT.bits * bitUs, high1Us: DSHOT.high1 * bitUs, high0Us: DSHOT.high0 * bitUs };
}

/* ── PWM ── */
export const PWM = Object.freeze({ minUs: 1000, maxUs: 2000, rateHz: 400 });
export function escPwmRange(esc) {
  const m = /(\d{3,4})\s*-\s*(\d{3,4})\s*us\b/i.exec(esc?.protocol_note ?? "");
  return m ? { minUs: +m[1], maxUs: +m[2], from: "esc" } : { minUs: PWM.minUs, maxUs: PWM.maxUs, from: "px4" };
}
export const pwmPulseUs = (range, duty) => range.minUs + Math.min(1, Math.max(0, duty)) * (range.maxUs - range.minUs);

/* ── What the sized ESC takes ── */
export function escProtocols(esc) {
  const list = Array.isArray(esc?.protocol_support) ? esc.protocol_support : null;
  if (!list || !list.length) return { published: false, choices: [["PWM", "PWM (assumed)"]], others: [], fallback: "PWM" };
  const found = new Set(), others = [];
  for (const s of list) {
    const d = /^DShot(150|300|600|1200)\b/.exec(s);
    if (d) found.add(`DShot${d[1]}`);
    else if (/^PWM\b/.test(s)) found.add("PWM");
    else others.push(s);
  }
  const order = ["PWM", "DShot150", "DShot300", "DShot600", "DShot1200"];
  const choices = order.filter((k) => found.has(k)).map((k) => [k, k]);
  const dshots = choices.filter(([k]) => k.startsWith("DShot"));
  /* PX4: "set the parameter to the highest speed supported by your ESC". */
  const fallback = dshots.length ? dshots[dshots.length - 1][0] : choices.length ? choices[0][0] : null;
  return { published: true, choices, others, fallback };
}

/* ── The board ── */
export const shortBoard = (c) => c.model.replace(/\s*\(.*\)\s*$/, "");
export function boardOutputs(fc, protocol, motors) {
  const io = fc.io_processor, dshot = protocol.startsWith("DShot"), total = fc.pwm_outputs ?? null;
  const split = /(\d+) from IO, (\d+) from FMU/.exec(fc.pwm_detail ?? ""), motorOut = /(\d+) motor outputs/.exec(fc.pwm_detail ?? "");
  let hasIO, group, groupText, count = null, countText;
  if (io === undefined) {
    /* With no word on an IO processor, a PWM ESC may take any output; how many carry DShot is not known. */
    hasIO = null; group = null; groupText = "the catalogue does not say whether it has an IO processor";
    count = dshot ? null : total;
    countText = dshot ? `how many carry DShot: not in the catalogue${total != null ? ` (${total} outputs in all)` : ""}`
      : total != null ? `${total} outputs in all` : "how many outputs: not published";
  } else if (io) {
    hasIO = true; group = dshot ? "AUX" : "MAIN";
    groupText = dshot ? "AUX, the FMU's outputs: DShot needs the FMU"
      : "MAIN, the IO processor's outputs, where PX4's Pixhawk 6X quick start wires the motor signals; PX4's actuator guide prefers AUX for motors (lower latency), and a PWM ESC can take either";
    if (split) { count = dshot ? +split[2] : +split[1]; countText = `${count} in that group (${fc.pwm_detail})`; }
    else countText = `how many are in that group: not in the catalogue${total != null ? ` (${total} outputs in all)` : ""}`;
  } else {
    hasIO = false; group = "MAIN"; groupText = "MAIN, its one output group";
    count = motorOut ? +motorOut[1] : total;
    countText = count != null ? `${count} ${motorOut ? "motor outputs" : "outputs"}` : "how many outputs: not published";
  }
  const fits = count != null ? motors <= count : null;
  return { hasIO, group, groupText, count, countText, total, fits };
}
export function moduleLink(mod, fc) {
  const t = mod?.output_type ?? "";
  const kind = /^analog/i.test(t) ? "analog" : /I2C/.test(t) ? "I2C" : /DroneCAN/.test(t) ? "DroneCAN" : /^none/i.test(t) ? "none" : "unstated";
  const can = fc.can_count;
  let to, ok = null, text;
  if (kind === "analog" || kind === "I2C") {
    to = "power port";
    text = `${kind === "analog" ? "its voltage and current as analog voltages" : "its voltage and current over I2C"} to the board's power port`;
    if (fc.power_inputs) text += `; the board's power ports, as its entry gives them: "${fc.power_inputs}"`;
  } else if (kind === "DroneCAN") {
    to = "CAN port"; ok = can == null ? null : can > 0;
    text = can == null ? "its readings over DroneCAN, to a CAN port; the catalogue does not say how many this board has"
      : can > 0 ? `its readings over DroneCAN, to one of the board's ${can} CAN port${can > 1 ? "s" : ""}`
      : "its readings over DroneCAN, but this board has no CAN port: they have nowhere to go";
  } else if (kind === "none") { to = null; text = "no readings: the module only carries and regulates the power"; }
  else { to = null; text = "the catalogue does not say how it reports"; }
  return { kind, to, ok, text, label: mod?.model ?? "none" };
}

const fixed = (v, dp) => Number(v).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
export const ELEC_DEFAULTS = Object.freeze({ board: 0, protocol: null });

export function electronicsPlan(design, settings = {}) {
  const status = droneSized(design, "result", "status");
  if (typeof status !== "string" || !status.startsWith("converged"))
    return { ready: false, kind: "unsized", text: "The flight electronics are drawn for a converged design. Close the sizing (Review & fly shows why it has not) and the wiring appears here." };

  const N = droneSized(design, "result", "rotors"), H = droneSized(design, "result", "hover");
  const esc = droneSized(design, "selection", "esc"), mod = droneSized(design, "selection", "powerModule");
  const prot = escProtocols(esc);
  const boardIdx = Number.isInteger(settings.board) && FLIGHT_CONTROLLERS[settings.board] ? settings.board : 0;
  const protocol = prot.choices.some(([k]) => k === settings.protocol) ? settings.protocol : prot.fallback;
  const st = { board: boardIdx, protocol };
  const fc = FLIGHT_CONTROLLERS[boardIdx];
  const duty = H.esc.duty, out = boardOutputs(fc, protocol, N), link = moduleLink(mod, fc);
  const escBoards = boardsOf(esc, N);
  const facts = [];
  const fact = (key, label, value, how, basis) => facts.push({ key, label, value, how, basis });

  /* ── the throttle command ── */
  const range = escPwmRange(esc), pulseUs = pwmPulseUs(range, duty), periodUs = 1e6 / PWM.rateHz;
  const rangeHow = range.from === "esc" ? `the ESC's own range, "${/Throttle Pos\. Range[^;.]*/.exec(esc.protocol_note)?.[0] ?? ""}"`
    : `PX4's calibrated range, ${PWM.minUs} to ${PWM.maxUs} µs (${SOURCES.px4Cal}); the ESC publishes none`;
  let frame, headline;
  if (protocol.startsWith("DShot")) {
    const kbps = DSHOT.kbps[protocol], tm = dshotTiming(kbps), value = dshotCommand(duty), f = dshotFrame(value, false);
    const ck = f.checksum.toString(2).padStart(4, "0");
    frame = { kind: "dshot", protocol, kbps, ...tm, value, bits: f.bits, checksum: f.checksum, checksumText: ck, packet: f.packet, fields: DSHOT_FIELDS,
      pwmUs: pulseUs, ratio: pulseUs / tm.frameUs,
      labels: {
        fields: { throttle: `throttle value ${value}`, telemetry: "telemetry 0", checksum: `checksum ${ck}` },
        start: "0 µs", end: `${fixed(tm.frameUs, 2)} µs`,
        timing: `a bit every ${fixed(tm.bitUs, 3)} µs · a one is high ${fixed(tm.high1Us, 3)} µs (75 %), a zero ${fixed(tm.high0Us, 3)} µs (37.5 %) · most significant bit first`,
        scale: "On one time scale: the same command as a PWM pulse, and this frame",
        pwm: `PWM ${fixed(pulseUs, 0)} µs`, dshot: `${protocol} ${fixed(tm.frameUs, 1)} µs`,
        aria: `One ${protocol} frame at the sized hover: bits ${f.bits.join("")}, value ${value}, checksum ${ck}, ${fixed(tm.frameUs, 2)} µs`,
      } };
    headline = `Each of the ${N} speed controllers takes its throttle as ${protocol}: a 16-bit frame of ${fixed(tm.frameUs, 1)} µs, `
      + `value ${value} at the sized hover. The same command as a PWM pulse would last ${fixed(pulseUs, 0)} µs, ${fixed(pulseUs / tm.frameUs, 0)} times longer.`;
    fact("rate", "Rate", `${kbps} kbit/s · a bit every ${fixed(tm.bitUs, 3)} µs`, `the number in the name is kilobits a second (${SOURCES.px4Dshot}; ${SOURCES.apDshot})`, "source");
    fact("frame", "One frame", `16 bits · ${fixed(tm.frameUs, 2)} µs`, `16 bits, most significant first, lasting 16 × 10⁶ ÷ rate µs (${SOURCES.px4Driver})`, "source");
    fact("highs", "A one and a zero", `high ${fixed(tm.high1Us, 3)} µs · high ${fixed(tm.high0Us, 3)} µs`, `a one is high for 75 % of its bit and a zero for 37.5 % (${SOURCES.px4Driver})`, "source");
    fact("value", "Throttle value at the sized hover", `${value} of 48 to 2047`, `48 + the hover duty ${fixed(duty, 3)} × 1999, in a straight line (assumed: no ESC maker states its map); 0 to 47 are commands (${SOURCES.px4Driver})`, "assumed");
    fact("checksum", "Checksum", ck, `the XOR of the three nibbles above it, the telemetry bit 0 (${SOURCES.px4Driver})`, "derived");
    fact("resolution", "Throttle resolution", "2000 steps", `48 to 2047 (${SOURCES.px4Driver})`, "source");
  } else {
    frame = { kind: "pwm", protocol, minUs: range.minUs, maxUs: range.maxUs, from: range.from, pulseUs, periodUs, rateHz: PWM.rateHz,
      labels: {
        range: `the command's range: the pulse ends between ${range.minUs} and ${range.maxUs} µs`,
        pulse: `${fixed(pulseUs, 0)} µs at the sized hover`, start: "0 µs", end: `${fixed(periodUs, 0)} µs · ${PWM.rateHz} Hz`,
        note: "the width of the high pulse is the command; the rest of the period is low",
        aria: `One PWM period at the sized hover: a ${fixed(pulseUs, 0)} µs pulse in a ${fixed(periodUs, 0)} µs period; the pulse ends between ${range.minUs} and ${range.maxUs} µs`,
      } };
    headline = `Each of the ${N} speed controllers takes its throttle as a PWM pulse: ${fixed(pulseUs, 0)} µs wide at the sized hover, `
      + `once every ${fixed(periodUs, 0)} µs at PX4's default ${PWM.rateHz} Hz.`;
    fact("range", "Pulse range", `${range.minUs} to ${range.maxUs} µs`, rangeHow, "source");
    fact("pulse", "Pulse at the sized hover", `${fixed(pulseUs, 0)} µs`, `${range.minUs} + the hover duty ${fixed(duty, 3)} × ${range.maxUs - range.minUs} µs, in a straight line (assumed: no ESC maker states its map)`, "assumed");
    fact("period", "Repeated every", `${fixed(periodUs, 0)} µs · ${PWM.rateHz} Hz`, `PX4's default output rate (${SOURCES.px4Act}); the ESC's own limit is its entry's`, "source");
    fact("resolution", "Throttle resolution", "not fixed", `"PWM interfaces are not formally standardised" (${SOURCES.px4Pwm})`, "source");
  }
  fact("escTakes", "What the sized ESC takes", prot.published ? prot.choices.map(([k]) => k).concat(prot.others).join(" · ") : "not published",
    prot.published ? `${esc.model}'s catalogue entry${prot.others.length ? `; ${prot.others.join(", ")} not drawn here` : ""}` : `${esc.model}'s entry names no protocol; PWM is drawn (assumed)`,
    prot.published ? "source" : "assumed");
  fact("duty", "Hover duty", fixed(duty, 3), "the sizer's hover point (esc.js escPoint)", "sized");

  /* ── the board ── */
  const imus = fc.imu_parts?.length ? fc.imu_parts.join(", ") : "not published";
  fact("board", "Flight controller", `${fc.manufacturer} ${fc.model}`, "the panel's choice: the sizing chooses none", "assumed");
  fact("fmu", "Flight processor (FMU)", fc.fmu_processor ?? "not published", fc.fmu_processor_detail ?? "the catalogue's entry", fc.fmu_processor ? "source" : "drawn");
  fact("io", "IO processor", out.hasIO === null ? "not stated" : fc.io_processor || "none",
    out.hasIO === null ? "the catalogue's entry does not say" : out.hasIO ? (fc.io_processor_detail ?? "the catalogue's entry") : (fc.io_processor_note ?? "the catalogue's entry: none"), out.hasIO === null ? "drawn" : "source");
  fact("sensors", "Sensors", `${fc.imu_count ?? "?"} IMU · ${imus}`, `barometer ${fc.barometer_parts?.join(", ") ?? "not published"}; magnetometer ${fc.magnetometer ?? "not published"}`, "source");
  fact("group", "Motor signals go to", out.group ?? "not stated", `${out.groupText} (${SOURCES.px4Dshot}; ${SOURCES.apDshot}; ${SOURCES.px4Wiring}; ${SOURCES.px4Act})`, out.group ? "derived" : "drawn");
  fact("count", "Outputs for the motors", out.fits === null ? `${N} needed` : out.fits ? `${N} of ${out.count}` : `${N} needed, ${out.count} there`, out.countText, out.fits === null ? "drawn" : "derived");
  fact("module", "Power module's readings", link.kind === "unstated" ? "not stated" : link.kind, `${link.label}: ${link.text}`, link.kind === "unstated" ? "drawn" : "derived");
  fact("signal", "Each signal wire", "signal + ground", `"There is no setup that does not require signal ground to be connected!" (${SOURCES.px4Pwm})`, "source");

  const notes = [
    "The wiring is drawn by role. Each board names its own connectors and orders its own pins; the catalogue holds neither.",
    `The receiver, the GPS with its compass and the telemetry radio are drawn where PX4's Pixhawk 6X quick start puts them (RC IN, GPS1, TELEM1); the design chooses none of them.`,
    "DShot needs no ESC calibration and checks every frame with its checksum; bidirectional DShot sends the motor's speed back on the same wire, on boards whose timers can capture it (PX4, DShot ESCs). It is not drawn.",
    "Nothing here changes the sizing: it reads the sized design and draws it.",
  ];
  if (out.fits === false) notes.unshift(`This board has ${out.count} outputs where the motors' signals go, and the design has ${N} motors: it cannot drive them all.`);
  if (link.ok === false) notes.unshift(`The power module reports over DroneCAN and this board has no CAN port: the pack's voltage and current would not reach it.`);

  return {
    ready: true, settings: st, title: ELEC_TITLE, caveat: ELEC_CAVEAT, headline,
    boards: FLIGHT_CONTROLLERS.map((c, i) => [i, shortBoard(c)]), protocols: prot.choices,
    board: { label: `${fc.manufacturer} ${fc.model}`,
      /* the name in the board's box: past 40 characters without its trailing bracket (the Matek's family list) */
      boxLabel: `${fc.manufacturer} ${fc.model}`.length > 40 ? `${fc.manufacturer} ${fc.model}`.replace(/\s*\([^)]*\)$/, "") : `${fc.manufacturer} ${fc.model}`, fmu: fc.fmu_processor ?? "not published",
      io: out.hasIO ? (fc.io_processor.split(" ").find((w) => /^STM32/.test(w)) ?? (/co-processor/i.test(fc.io_processor) ? "failsafe co-processor" : "IO processor")) : null,
      hasIO: out.hasIO, sensors: [`${fc.imu_count ?? "?"} × IMU`, fc.barometer_parts?.length ? "barometer" : null, fc.magnetometer ? "magnetometer" : null].filter(Boolean),
      group: out.group, fits: out.fits, source: fc.source_url ?? null },
    wiring: { motors: N, escBoards: escBoards, esc: esc.model, module: link, protocol,
      peripherals: [["Receiver", "RC input"], ["GPS + compass", "GPS port"], ["Telemetry radio", "telemetry port"]],
      signalNote: `signal + ground, one per motor · ${protocol}`,
      senseLabel: link.ok === false ? `⚠ ${link.kind}: no CAN port` : link.to ? `readings · ${link.kind} → ${link.to}` : link.kind === "none" ? "no readings" : "readings · not stated",
      aria: `The wiring: the pack through the ${link.label} to the bus and ${N} speed controllers, each taking a signal wire from the `
        + `${fc.manufacturer} ${fc.model}'s ${out.group ? `${out.group} outputs` : "outputs"}` },
    frame, facts, notes,
  };
}
