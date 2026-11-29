import { erfc } from "./optics";

/**
 * Interoperable coherent pluggable modes (OIF implementation agreements and the OpenZR+
 * MSA). `symbolRateBasis` separates values printed in the specifications from values
 * derived here by keeping the same FEC/framing overhead across modes of one family.
 */
export interface CoherentMode {
  id: string;
  label: string;
  /** Specification that defines the mode. */
  spec: string;
  /** Ethernet client(s) carried. */
  client: string;
  clientGbps: number;
  modulation: "DP-QPSK" | "DP-8QAM" | "DP-16QAM";
  /** Symbol rate per polarization, GBd. */
  symbolRateGBd: number;
  symbolRateBasis: "specified" | "derived";
  fec: string;
  /** Pre-FEC BER at which the FEC still delivers an error-free output (theoretical). */
  preFecBerThreshold: number;
  application: string;
}

export const COHERENT_MODES: readonly CoherentMode[] = [
  {
    id: "400zr",
    label: "400ZR",
    spec: "OIF 400ZR IA",
    client: "1 × 400GbE",
    clientGbps: 400,
    modulation: "DP-16QAM",
    symbolRateGBd: 59.84375,
    symbolRateBasis: "specified",
    fec: "CFEC (concatenated: staircase + Hamming)",
    preFecBerThreshold: 1.25e-2,
    application: "Single-span amplified DCI, ≈ 80–120 km",
  },
  {
    id: "ozr-400-16qam",
    label: "OpenZR+ 400G",
    spec: "OpenZR+ MSA Rev 3.0",
    client: "1 × 400GbE or 4 × 100GbE",
    clientGbps: 400,
    modulation: "DP-16QAM",
    symbolRateGBd: 60.14,
    symbolRateBasis: "specified",
    fec: "oFEC (soft-decision)",
    preFecBerThreshold: 2.0e-2,
    application: "Multi-span metro/regional through ROADMs",
  },
  {
    id: "ozr-300-8qam",
    label: "OpenZR+ 300G",
    spec: "OpenZR+ MSA Rev 3.0",
    client: "3 × 100GbE",
    clientGbps: 300,
    modulation: "DP-8QAM",
    symbolRateGBd: 60.14,
    symbolRateBasis: "derived",
    fec: "oFEC (soft-decision)",
    preFecBerThreshold: 2.0e-2,
    application: "Longer reach at 300G",
  },
  {
    id: "ozr-200-qpsk",
    label: "OpenZR+ 200G",
    spec: "OpenZR+ MSA Rev 3.0",
    client: "2 × 100GbE",
    clientGbps: 200,
    modulation: "DP-QPSK",
    symbolRateGBd: 60.14,
    symbolRateBasis: "derived",
    fec: "oFEC (soft-decision)",
    preFecBerThreshold: 2.0e-2,
    application: "Long haul at 200G",
  },
  {
    id: "800zr",
    label: "800ZR",
    spec: "OIF 800ZR IA (2024)",
    client: "1 × 800GbE or 2 × 400GbE",
    clientGbps: 800,
    modulation: "DP-16QAM",
    symbolRateGBd: 118.2,
    symbolRateBasis: "specified",
    fec: "oFEC (soft-decision)",
    preFecBerThreshold: 2.0e-2,
    application: "Single-span amplified DCI, up to ≈ 120 km",
  },
  {
    id: "1600zr",
    label: "1600ZR",
    spec: "OIF 1600ZR IA (2026)",
    client: "1 × 1.6TbE",
    clientGbps: 1600,
    modulation: "DP-16QAM",
    symbolRateGBd: 236.4,
    symbolRateBasis: "derived",
    fec: "oFEC (soft-decision)",
    preFecBerThreshold: 2.0e-2,
    application: "Single-span amplified DCI, up to 120 km",
  },
];

/** Bits per symbol per polarization (log₂ M). */
export function bitsPerSymbolPerPol(modulation: CoherentMode["modulation"]): number {
  return { "DP-QPSK": 2, "DP-8QAM": 3, "DP-16QAM": 4 }[modulation];
}

/** Line (gross) rate: 2 polarizations × log₂M × Rs, in Gb/s. */
export function lineRateGbps(mode: CoherentMode): number {
  return 2 * bitsPerSymbolPerPol(mode.modulation) * mode.symbolRateGBd;
}

/** Total overhead (FEC + framing + pilots) relative to the client rate, in %. */
export function overheadPercent(mode: CoherentMode): number {
  return (lineRateGbps(mode) / mode.clientGbps - 1) * 100;
}

/** Occupied bandwidth of a raised-cosine spectrum: Rs·(1 + β), GHz. */
export const occupiedBandwidthGHz = (symbolRateGBd: number, rollOff: number) =>
  symbolRateGBd * (1 + rollOff);

/** Smallest flex-grid slot (multiple of 12.5 GHz, ITU-T G.694.1) that holds the signal. */
export const flexSlotGHz = (bandwidthGHz: number) => Math.ceil(bandwidthGHz / 12.5 - 1e-9) * 12.5;

/** Raised-cosine spectral shape normalized to 1 in the passband (|f| in GHz). */
export function raisedCosine(fGHz: number, symbolRateGBd: number, rollOff: number): number {
  const f = Math.abs(fGHz);
  const f1 = (symbolRateGBd * (1 - rollOff)) / 2;
  const f2 = (symbolRateGBd * (1 + rollOff)) / 2;
  if (f <= f1) return 1;
  if (f >= f2) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * (f - f1)) / (f2 - f1)));
}

/**
 * Exact BER of Gray-coded square constellations per polarization in AWGN, as a function
 * of the per-symbol SNR (linear). For 16QAM each quadrature is a Gray-coded 4-PAM with
 * half-spacing x = √(SNR/5):  BER = [3Q(x) + 2Q(3x) − Q(5x)] / 4.  QPSK: BER = Q(√SNR).
 * 8QAM has no square constellation; it is left out (undefined) rather than approximated.
 */
export function berFromSnr(
  modulation: CoherentMode["modulation"],
  snrLinear: number,
): number | undefined {
  const q = (x: number) => 0.5 * erfc(x / Math.SQRT2);
  if (modulation === "DP-QPSK") return q(Math.sqrt(snrLinear));
  if (modulation === "DP-16QAM") {
    const x = Math.sqrt(snrLinear / 5);
    return (3 * q(x) + 2 * q(3 * x) - q(5 * x)) / 4;
  }
  return undefined;
}

/** Per-symbol SNR (dB) at which the BER reaches `targetBer` (bisection). */
export function requiredSnrDb(
  modulation: CoherentMode["modulation"],
  targetBer: number,
): number | undefined {
  if (berFromSnr(modulation, 1) === undefined) return undefined;
  let low = -5;
  let high = 40;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const ber = berFromSnr(modulation, 10 ** (mid / 10))!;
    if (ber > targetBer) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Theoretical OSNR (dB, 12.5 GHz reference bandwidth) needed at the FEC threshold:
 * OSNR = SNR · Rs / B_ref. Real modules need more (implementation penalty).
 */
export function requiredOsnrDb(mode: CoherentMode): number | undefined {
  const snr = requiredSnrDb(mode.modulation, mode.preFecBerThreshold);
  return snr === undefined ? undefined : snr + 10 * Math.log10(mode.symbolRateGBd / 12.5);
}
