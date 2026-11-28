/**
 * Digital Diagnostic Monitoring (DDM/DOM) of SFP-class transceivers, SFF-8472.
 *
 * The module exposes two 256-byte pages on the I²C (two-wire) bus: A0h (serial ID: vendor,
 * part number, compliance codes) and A2h (diagnostics). With internal calibration, the
 * real-time values live in A2h bytes 96–105, big-endian, with fixed LSB weights:
 *
 *   96–97  temperature    signed 16-bit, 1/256 °C
 *   98–99  supply voltage unsigned 16-bit, 100 µV
 *   100–101 TX bias       unsigned 16-bit, 2 µA
 *   102–103 TX power      unsigned 16-bit, 0.1 µW
 *   104–105 RX power      unsigned 16-bit, 0.1 µW
 *
 * Alarm/warning thresholds (A2h bytes 0–39) use the same encodings, in the order
 * high alarm, low alarm, high warning, low warning for each quantity. Their values are
 * programmed by the vendor at the factory, not by the standard.
 */

export type DdmQuantity = "temperature" | "vcc" | "bias" | "txPower" | "rxPower";

export interface DdmReading {
  /** °C */
  temperature: number;
  /** V */
  vcc: number;
  /** mA */
  bias: number;
  /** mW */
  txPower: number;
  /** mW */
  rxPower: number;
}

interface Encoding {
  /** First byte of the value in page A2h. */
  offset: number;
  /** First byte of the four thresholds in page A2h. */
  thresholdOffset: number;
  /** Physical value of one LSB, in the reading's unit. */
  lsb: number;
  signed: boolean;
  unit: string;
  label: string;
}

export const DDM_ENCODING: Record<DdmQuantity, Encoding> = {
  temperature: {
    offset: 96,
    thresholdOffset: 0,
    lsb: 1 / 256,
    signed: true,
    unit: "°C",
    label: "Temperature",
  },
  vcc: {
    offset: 98,
    thresholdOffset: 8,
    lsb: 100e-6,
    signed: false,
    unit: "V",
    label: "Supply voltage",
  },
  bias: {
    offset: 100,
    thresholdOffset: 16,
    lsb: 2e-3,
    signed: false,
    unit: "mA",
    label: "TX bias current",
  },
  txPower: {
    offset: 102,
    thresholdOffset: 24,
    lsb: 1e-4,
    signed: false,
    unit: "mW",
    label: "TX output power",
  },
  rxPower: {
    offset: 104,
    thresholdOffset: 32,
    lsb: 1e-4,
    signed: false,
    unit: "mW",
    label: "RX input power",
  },
};

export const DDM_QUANTITIES = Object.keys(DDM_ENCODING) as DdmQuantity[];

/** Encodes one physical value into its two register bytes (MSB first), saturating. */
export function encodeValue(quantity: DdmQuantity, value: number): [number, number] {
  const { lsb, signed } = DDM_ENCODING[quantity];
  const min = signed ? -32768 : 0;
  const max = signed ? 32767 : 65535;
  const raw = Math.min(max, Math.max(min, Math.round(value / lsb)));
  const word = raw & 0xffff;
  return [word >> 8, word & 0xff];
}

/** Decodes two register bytes (MSB first) into the physical value. */
export function decodeValue(quantity: DdmQuantity, msb: number, lsbByte: number): number {
  const { lsb, signed } = DDM_ENCODING[quantity];
  let raw = ((msb & 0xff) << 8) | (lsbByte & 0xff);
  if (signed && raw >= 0x8000) raw -= 0x10000;
  return raw * lsb;
}

/** A2h bytes 96–105 for a reading. */
export function encodeReading(reading: DdmReading): number[] {
  return DDM_QUANTITIES.flatMap((quantity) => encodeValue(quantity, reading[quantity]));
}

/** Inverse of `encodeReading` (expects 10 bytes, A2h 96–105). */
export function decodeReading(bytes: readonly number[]): DdmReading {
  if (bytes.length !== 10) throw new Error("expected 10 bytes (A2h 96–105)");
  const entries = DDM_QUANTITIES.map((quantity, index) => [
    quantity,
    decodeValue(quantity, bytes[2 * index]!, bytes[2 * index + 1]!),
  ]);
  return Object.fromEntries(entries) as DdmReading;
}

export const mwToDbm = (mw: number) => (mw > 0 ? 10 * Math.log10(mw) : -Infinity);
export const dbmToMw = (dbm: number) => 10 ** (dbm / 10);

export const toHex = (byte: number) => byte.toString(16).toUpperCase().padStart(2, "0");

// --------------------------------------------------------------- thresholds

export interface Thresholds {
  highAlarm: number;
  highWarning: number;
  lowWarning: number;
  lowAlarm: number;
}

export type ThresholdState = "high-alarm" | "high-warning" | "normal" | "low-warning" | "low-alarm";

/** Classifies a value against its four thresholds (alarms take precedence). */
export function classify(value: number, t: Thresholds): ThresholdState {
  if (value >= t.highAlarm) return "high-alarm";
  if (value <= t.lowAlarm) return "low-alarm";
  if (value >= t.highWarning) return "high-warning";
  if (value <= t.lowWarning) return "low-warning";
  return "normal";
}

/**
 * Illustrative thresholds for a 10 km SFP+ (1310 nm, uncooled DFB). Real values are
 * factory-programmed in A2h bytes 0–39 and differ between vendors and part numbers.
 * Powers in mW (the register unit); the comments give the dBm equivalent.
 */
export const EXAMPLE_THRESHOLDS: Record<DdmQuantity, Thresholds> = {
  temperature: { highAlarm: 75, highWarning: 70, lowWarning: 0, lowAlarm: -5 },
  vcc: { highAlarm: 3.6, highWarning: 3.5, lowWarning: 3.1, lowAlarm: 3.0 },
  bias: { highAlarm: 85, highWarning: 75, lowWarning: 10, lowAlarm: 5 },
  // +2 / +1 / −7 / −8.2 dBm
  txPower: { highAlarm: 1.585, highWarning: 1.259, lowWarning: 0.1995, lowAlarm: 0.1514 },
  // +1 / 0 / −16 / −18 dBm
  rxPower: { highAlarm: 1.259, highWarning: 1, lowWarning: 0.0251, lowAlarm: 0.0158 },
};

/** The A2h threshold block (bytes 0–39) encoded from a threshold table. */
export function encodeThresholds(table: Record<DdmQuantity, Thresholds>): number[] {
  return DDM_QUANTITIES.flatMap((quantity) => {
    const t = table[quantity];
    return [t.highAlarm, t.lowAlarm, t.highWarning, t.lowWarning].flatMap((value) =>
      encodeValue(quantity, value),
    );
  });
}
