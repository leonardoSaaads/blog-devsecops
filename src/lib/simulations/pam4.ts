import { erfc } from "./optics";
import { gaussian, mulberry32 } from "./random";

/**
 * NRZ (PAM2) and PAM4 signaling as used on the host electrical lanes and grey optics of
 * 50G-per-lane Ethernet and above. PAM4 uses Gray coding (IEEE 802.3 Clause 120):
 * 00 → 0, 01 → 1, 11 → 2, 10 → 3 (levels −3, −1, +1, +3 before normalization), so that a
 * decision error between neighboring levels costs one bit, not two.
 */

export type LineCode = "nrz" | "pam4";

export const PAM4_GRAY: Record<string, number> = { "00": 0, "01": 1, "11": 2, "10": 3 };

/** Normalized levels in [−1, +1]. */
export function levels(code: LineCode): number[] {
  return code === "nrz" ? [-1, 1] : [-1, -1 / 3, 1 / 3, 1];
}

/** Maps a bit string to PAM4 symbols (level indices), two bits at a time, Gray-coded. */
export function bitsToPam4(bits: string): number[] {
  const symbols: number[] = [];
  for (let i = 0; i + 1 < bits.length; i += 2) symbols.push(PAM4_GRAY[bits.slice(i, i + 2)]!);
  return symbols;
}

/**
 * Same peak-to-peak swing: the PAM4 eye height is one third of the NRZ eye, an SNR
 * penalty of 20·log10(3) ≈ 9.54 dB — the price of doubling bits per symbol.
 */
export const PAM4_PENALTY_DB = 20 * Math.log10(3);

const qFunc = (x: number) => 0.5 * erfc(x / Math.SQRT2);

/** Symbol error rate with Gaussian noise σ (normalized swing, decisions at mid-levels). */
export function symbolErrorRate(code: LineCode, sigma: number): number {
  const m = code === "nrz" ? 2 : 4;
  const halfSpacing = 1 / (m - 1); // distance from a level to its decision threshold
  return 2 * (1 - 1 / m) * qFunc(halfSpacing / sigma);
}

/** BER with Gray coding (one bit per symbol error at high SNR). */
export function bitErrorRate(code: LineCode, sigma: number): number {
  return symbolErrorRate(code, sigma) / (code === "nrz" ? 1 : 2);
}

/**
 * Vertical eye opening per eye, normalized to the level spacing, at ±k·σ (k = 3 ≈ 10⁻³
 * statistics). Negative means the eye is closed.
 */
export function eyeOpening(code: LineCode, sigma: number, k = 3): number {
  const spacing = 2 / (code === "nrz" ? 1 : 3);
  return (spacing - 2 * k * sigma) / spacing;
}

export interface EyeTrace {
  points: Array<[number, number]>;
}

/**
 * Synthetic eye: random symbols, raised-cosine-like transitions (rise time in UI),
 * Gaussian amplitude noise and timing jitter, folded into a 2-UI window.
 */
export function eyeTraces({
  code,
  sigma,
  jitterUi,
  traces = 160,
  samplesPerUi = 24,
  riseUi = 0.45,
  seed = 7,
}: {
  code: LineCode;
  sigma: number;
  jitterUi: number;
  traces?: number;
  samplesPerUi?: number;
  riseUi?: number;
  seed?: number;
}): EyeTrace[] {
  const random = mulberry32(seed);
  const lv = levels(code);
  const pick = () => lv[Math.floor(random() * lv.length)]!;
  const smooth = (x: number) => {
    // 0 → 1 over the rise time, centered on the symbol boundary.
    const t = Math.min(1, Math.max(0, x / riseUi + 0.5));
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  };
  const result: EyeTrace[] = [];
  for (let n = 0; n < traces; n++) {
    const symbols = [pick(), pick(), pick(), pick()];
    const jitter = jitterUi * gaussian(random);
    const points: Array<[number, number]> = [];
    for (let s = 0; s <= 2 * samplesPerUi; s++) {
      // Window from −0.5 UI to 1.5 UI: symbol 1 centered at 0, symbol 2 at 1.
      const t = s / samplesPerUi - 0.5;
      const u = t + jitter;
      let value = symbols[0]!;
      for (let k = 1; k < symbols.length; k++) {
        const boundary = k - 1.5; // boundaries at −0.5, 0.5, 1.5
        value += (symbols[k]! - symbols[k - 1]!) * smooth(u - boundary);
      }
      points.push([t, value + sigma * gaussian(random)]);
    }
    result.push({ points });
  }
  return result;
}
