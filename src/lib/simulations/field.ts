import { constellation, type Point } from "./optics";
import { gaussian, mulberry32 } from "./random";

/**
 * Complex envelope of a dual-polarization coherent signal. Each polarization carries an
 * independent QAM symbol stream a_k = I_k + jQ_k; the transmitter shapes it with a
 * raised-cosine pulse, so the field between symbols is a smooth trajectory that passes
 * exactly through each constellation point at the sampling instants (Nyquist: no ISI).
 *
 *   E(t) = x̂ · Σ a_k^X h(t − kT) + ŷ · Σ a_k^Y h(t − kT)
 */

export type FieldModulation = "QPSK" | "16QAM";

/** Raised-cosine impulse response, t in symbol periods. */
export function raisedCosinePulse(t: number, rollOff: number): number {
  if (Math.abs(t) < 1e-9) return 1;
  const sinc = Math.sin(Math.PI * t) / (Math.PI * t);
  const denominator = 1 - (2 * rollOff * t) ** 2;
  if (Math.abs(denominator) < 1e-9) return (Math.PI / 4) * sinc; // limit at t = ±1/(2β)
  return (sinc * Math.cos(Math.PI * rollOff * t)) / denominator;
}

export interface PolarizationTrace {
  symbols: Point[];
  /** Samples of I(t) and Q(t). */
  i: number[];
  q: number[];
}

export interface FieldTrace {
  samplesPerSymbol: number;
  /** Time of each sample, in symbol periods. */
  t: number[];
  x: PolarizationTrace;
  y: PolarizationTrace;
}

export function fieldTrace({
  modulation,
  symbols = 24,
  samplesPerSymbol = 16,
  rollOff = 0.2,
  span = 6,
  noiseSigma = 0,
  seed = 11,
}: {
  modulation: FieldModulation;
  symbols?: number;
  samplesPerSymbol?: number;
  rollOff?: number;
  /** Pulse truncation, in symbols on each side. */
  span?: number;
  noiseSigma?: number;
  seed?: number;
}): FieldTrace {
  const random = mulberry32(seed);
  const points = constellation(modulation);
  const draw = () =>
    Array.from({ length: symbols }, () => points[Math.floor(random() * points.length)]!);
  const streams = { x: draw(), y: draw() };
  const total = (symbols - 1) * samplesPerSymbol + 1;
  const t = Array.from({ length: total }, (_, n) => n / samplesPerSymbol);

  const shape = (stream: Point[]): PolarizationTrace => {
    const i: number[] = [];
    const q: number[] = [];
    for (const time of t) {
      let si = 0;
      let sq = 0;
      const first = Math.max(0, Math.ceil(time - span));
      const last = Math.min(stream.length - 1, Math.floor(time + span));
      for (let k = first; k <= last; k++) {
        const h = raisedCosinePulse(time - k, rollOff);
        si += stream[k]!.i * h;
        sq += stream[k]!.q * h;
      }
      i.push(si + noiseSigma * gaussian(random));
      q.push(sq + noiseSigma * gaussian(random));
    }
    return { symbols: stream, i, q };
  };

  return { samplesPerSymbol, t, x: shape(streams.x), y: shape(streams.y) };
}

/** Bits carried per symbol interval by both polarizations together. */
export const bitsPerDualPolSymbol = (modulation: FieldModulation) =>
  2 * Math.log2(modulation === "QPSK" ? 4 : 16);
