/**
 * Parts of a QSFP-DD coherent DCO module (a 400ZR-class pluggable), for the exploded 3D
 * model. Geometry is in scene units of ≈ 10 mm with approximate proportions (the MSA body
 * is ≈ 18 mm wide and ≈ 8.5 mm tall); positions are the assembled state, and `explode`
 * is the displacement applied at full explosion.
 */

export type Vec3 = readonly [number, number, number];

export interface TransceiverPart {
  id: string;
  name: string;
  /** What the part does, in one or two sentences. */
  role: string;
  /** Where it sits in the managed-object chain of the article. */
  object: "XCVR" | "PTP" | "XCVR/PTP" | "Host";
  position: Vec3;
  size: Vec3;
  color: number;
  explode: Vec3;
  /** Rendered as a translucent shell (housings). */
  shell?: boolean;
}

export const TRANSCEIVER_PARTS: readonly TransceiverPart[] = [
  {
    id: "top-shell",
    name: "Top housing",
    role: "Die-cast metal lid. The host cage presses a riding heat sink against it: a coherent QSFP-DD dissipates on the order of 20 W.",
    object: "XCVR",
    position: [0, 0.36, 0],
    size: [7.8, 0.12, 1.84],
    color: 0x9aa7b8,
    explode: [0, 1.5, 0],
    shell: true,
  },
  {
    id: "bottom-shell",
    name: "Bottom housing",
    role: "Lower shell and EMI enclosure; the guide rails fit the QSFP-DD cage on the host board.",
    object: "XCVR",
    position: [0, -0.36, 0],
    size: [7.8, 0.12, 1.84],
    color: 0x7d8899,
    explode: [0, -1.4, 0],
    shell: true,
  },
  {
    id: "pcb",
    name: "Module PCB",
    role: "Carries the DSP, power regulation and the management controller, and routes the 8 host lanes from the edge connector.",
    object: "XCVR",
    position: [0.1, -0.2, 0],
    size: [7.2, 0.06, 1.6],
    color: 0x14532d,
    explode: [0, -0.35, 0],
  },
  {
    id: "edge-connector",
    name: "Host edge connector",
    role: "Two rows of gold pads (76 contacts): power, I²C management and 8 differential lanes in each direction — 400GAUI-8, 53.125 Gb/s PAM4 per lane for a 400GbE client.",
    object: "Host",
    position: [-3.85, -0.2, 0],
    size: [0.6, 0.07, 1.5],
    color: 0xe6b422,
    explode: [-1.2, -0.35, 0],
  },
  {
    id: "mcu",
    name: "Management controller (CMIS)",
    role: "Implements the CMIS memory map and state machines the host reads over I²C: identity, DDM, Application selection, data-path control.",
    object: "XCVR",
    position: [-2.6, -0.08, 0.45],
    size: [0.55, 0.12, 0.45],
    color: 0x334155,
    explode: [-0.3, 0.6, 0.6],
  },
  {
    id: "power",
    name: "Power regulation",
    role: "DC-DC converters that turn the host 3.3 V into the low-voltage rails of the DSP and the optics.",
    object: "XCVR",
    position: [-2.6, -0.08, -0.45],
    size: [0.6, 0.14, 0.45],
    color: 0x475569,
    explode: [-0.3, 0.6, -0.6],
  },
  {
    id: "dsp",
    name: "Coherent DSP (with DACs/ADCs)",
    role: "Frames and FEC-encodes the client, maps bits to DP-16QAM symbols and drives the DACs; on receive it samples with ADCs and undoes dispersion, PMD and phase noise before FEC decoding.",
    object: "PTP",
    position: [-0.9, 0.02, 0],
    size: [1.5, 0.28, 1.25],
    color: 0x1e293b,
    explode: [0, 1.0, 0],
  },
  {
    id: "itla",
    name: "Tunable laser (ITLA)",
    role: "Narrow-linewidth laser tunable across the C-band. It provides the transmit carrier and, in many designs, the local oscillator of the coherent receiver.",
    object: "PTP",
    position: [1.25, 0.04, 0.45],
    size: [1.3, 0.34, 0.6],
    color: 0xb45309,
    explode: [0.2, 1.25, 0.7],
  },
  {
    id: "cosa",
    name: "Coherent optical sub-assembly",
    role: "Silicon photonics: dual-polarization I/Q modulator (nested Mach-Zehnders) with drivers, and the integrated coherent receiver — 90° hybrids, balanced photodiodes and TIAs.",
    object: "PTP",
    position: [1.25, 0.0, -0.45],
    size: [1.3, 0.26, 0.6],
    color: 0x0e7490,
    explode: [0.2, 1.25, -0.7],
  },
  {
    id: "lc",
    name: "Duplex LC receptacle",
    role: "The optical port: one fiber transmits, the other receives. Everything to the right of the DSP is the line side the PTP describes.",
    object: "PTP",
    position: [3.45, 0, 0],
    size: [0.9, 0.62, 1.3],
    color: 0xe2e8f0,
    explode: [1.4, 0, 0],
  },
  {
    id: "pull-tab",
    name: "Pull tab and latch",
    role: "Releases the module from the cage. Hot-pluggable: the host detects insertion and walks the CMIS state machine.",
    object: "XCVR",
    position: [4.55, -0.25, 0],
    size: [1.3, 0.05, 0.9],
    color: 0x2563eb,
    explode: [1.9, -0.3, 0],
  },
];

/** Signal path for the animated pulses (transmit direction), in assembled coordinates. */
export const TX_PATH: readonly Vec3[] = [
  [-3.85, -0.1, 0.25],
  [-0.9, 0.2, 0.25],
  [1.25, 0.2, -0.45],
  [1.25, 0.2, 0.45],
  [3.45, 0.1, 0.25],
  [4.6, 0.1, 0.25],
];

/** Point along a polyline at fraction t ∈ [0, 1] (uniform in arc length). */
export function pointOnPath(path: readonly Vec3[], t: number): Vec3 {
  const lengths = path
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1], p[2] - path[i]![2]));
  const total = lengths.reduce((a, b) => a + b, 0);
  let target = Math.min(1, Math.max(0, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i]!;
    if (target <= length || i === lengths.length - 1) {
      const f = length === 0 ? 0 : Math.min(1, target / length);
      const a = path[i]!;
      const b = path[i + 1]!;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
    target -= length;
  }
  return path[path.length - 1]!;
}

/** Position of a part at an explosion factor e ∈ [0, 1]. */
export function explodedPosition(part: TransceiverPart, e: number): Vec3 {
  return [
    part.position[0] + part.explode[0] * e,
    part.position[1] + part.explode[1] * e,
    part.position[2] + part.explode[2] * e,
  ];
}
