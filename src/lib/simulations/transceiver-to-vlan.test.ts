import { buildSeriesNavigation } from "@/lib/content/series";
import {
  COHERENT_MODES,
  flexSlotGHz,
  lineRateGbps,
  occupiedBandwidthGHz,
  overheadPercent,
  raisedCosine,
  requiredOsnrDb,
  requiredSnrDb,
} from "./coherent";
import {
  DDM_QUANTITIES,
  EXAMPLE_THRESHOLDS,
  classify,
  decodeReading,
  decodeValue,
  encodeReading,
  encodeThresholds,
  encodeValue,
  mwToDbm,
} from "./ddm";
import {
  MAX_UNTAGGED_FRAME,
  buildFrame,
  checkFrame,
  crc32,
  flipBit,
  formatMac,
  framesPerSecond,
  parseMac,
  wireEfficiency,
} from "./ethernet";
import { fieldTrace, raisedCosinePulse } from "./field";
import { berToQ, qToDb } from "./optics";
import {
  PAM4_PENALTY_DB,
  bitErrorRate,
  bitsToPam4,
  eyeOpening,
  eyeTraces,
  symbolErrorRate,
} from "./pam4";
import {
  descramble,
  encode,
  initialState,
  longestRun,
  octetsToBits,
  receive,
  scramble,
  transitionDensity,
  type Bit,
} from "./pcs";
import {
  EXAMPLE_GREY_RECEIVER,
  HI_BER_10G,
  evaluatePtp,
  greyBer,
  rxPowerDbm,
  totalLossDb,
  type LinkBudget,
} from "./ptp";
import { TRANSCEIVER_PARTS, TX_PATH, explodedPosition, pointOnPath } from "./transceiver-parts";

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

describe("DDM (SFF-8472 A2h 96–105)", () => {
  it("encodes each quantity with its LSB weight, big-endian", () => {
    expect(encodeValue("temperature", 25)).toEqual([0x19, 0x00]); // 25 × 256 = 6400
    expect(encodeValue("temperature", -10)).toEqual([0xf6, 0x00]); // two's complement
    expect(encodeValue("vcc", 3.3)).toEqual([0x80, 0xe8]); // 33 000 × 100 µV
    expect(encodeValue("bias", 40)).toEqual([0x4e, 0x20]); // 20 000 × 2 µA
    expect(encodeValue("txPower", 0.5)).toEqual([0x13, 0x88]); // 5 000 × 0.1 µW
    expect(encodeValue("rxPower", 1)).toEqual([0x27, 0x10]);
  });

  it("decodes signed temperature and saturates out-of-range values", () => {
    expect(decodeValue("temperature", 0xf6, 0x00)).toBe(-10);
    expect(decodeValue("temperature", 0x7f, 0xff)).toBeCloseTo(127.996, 3);
    expect(encodeValue("txPower", 10)).toEqual([0xff, 0xff]); // max 6.5535 mW
    expect(encodeValue("bias", -1)).toEqual([0x00, 0x00]);
  });

  it("round-trips a full reading through the 10 register bytes", () => {
    const reading = { temperature: 41.5, vcc: 3.29, bias: 38.2, txPower: 0.62, rxPower: 0.0812 };
    const bytes = encodeReading(reading);
    expect(bytes).toHaveLength(10);
    const decoded = decodeReading(bytes);
    for (const quantity of DDM_QUANTITIES)
      expect(decoded[quantity]).toBeCloseTo(reading[quantity], 3);
    expect(mwToDbm(0.5)).toBeCloseTo(-3.01, 2);
    expect(mwToDbm(1)).toBe(0);
  });

  it("classifies against thresholds with alarms taking precedence", () => {
    const t = EXAMPLE_THRESHOLDS.temperature;
    expect(classify(40, t)).toBe("normal");
    expect(classify(72, t)).toBe("high-warning");
    expect(classify(80, t)).toBe("high-alarm");
    expect(classify(-6, t)).toBe("low-alarm");
    const thresholds = encodeThresholds(EXAMPLE_THRESHOLDS);
    expect(thresholds).toHaveLength(40); // A2h bytes 0–39
    expect(thresholds.slice(0, 2)).toEqual([0x4b, 0x00]); // 75 °C high alarm
  });
});

describe("coherent pluggable modes", () => {
  const byId = (id: string) => COHERENT_MODES.find((mode) => mode.id === id)!;

  it("derives line rate and overhead from the symbol rate", () => {
    expect(lineRateGbps(byId("400zr"))).toBeCloseTo(478.75, 6);
    expect(overheadPercent(byId("400zr"))).toBeCloseTo(19.69, 2);
    expect(lineRateGbps(byId("800zr"))).toBeCloseTo(945.6, 1);
    // Same oFEC framing ⇒ same baud for 200G QPSK, 300G 8QAM and 400G 16QAM.
    expect(byId("ozr-200-qpsk").symbolRateGBd).toBe(byId("ozr-400-16qam").symbolRateGBd);
    expect(byId("1600zr").symbolRateGBd).toBeCloseTo(2 * byId("800zr").symbolRateGBd, 6);
  });

  it("finds the flex-grid slot and the raised-cosine edges", () => {
    expect(occupiedBandwidthGHz(59.84375, 0.1)).toBeCloseTo(65.83, 2);
    expect(flexSlotGHz(65.83)).toBe(75);
    expect(flexSlotGHz(75)).toBe(75);
    expect(flexSlotGHz(130.02)).toBe(137.5);
    expect(raisedCosine(0, 60, 0.2)).toBe(1);
    expect(raisedCosine(30, 60, 0.2)).toBeCloseTo(0.5, 6);
    expect(raisedCosine(36, 60, 0.2)).toBe(0);
  });

  it("computes the theoretical SNR/OSNR at the FEC threshold", () => {
    // Exact Gray-coded 16QAM in AWGN: ≈ 13.55 dB for BER 1.25·10⁻² (the 400ZR IA quotes
    // 13.67 dB for its theoretical CFEC threshold — a 0.1 dB difference in convention).
    expect(requiredSnrDb("DP-16QAM", 1.25e-2)).toBeCloseTo(13.55, 1);
    expect(requiredOsnrDb(byId("400zr"))).toBeCloseTo(20.4, 0);
    expect(requiredSnrDb("DP-8QAM", 1e-2)).toBeUndefined();
    expect(requiredSnrDb("DP-QPSK", 2e-2)!).toBeLessThan(requiredSnrDb("DP-16QAM", 2e-2)!);
  });
});

describe("PTP: link budget and conditions", () => {
  const link: LinkBudget = {
    txDbm: -1,
    lengthKm: 10,
    attenuationDbPerKm: 0.35,
    connectors: 2,
    connectorLossDb: 0.5,
    splices: 0,
    spliceLossDb: 0.1,
    extraLossDb: 0,
  };

  it("adds fiber, connector and splice losses", () => {
    expect(totalLossDb(link)).toBeCloseTo(4.5, 9);
    expect(rxPowerDbm(link)).toBeCloseTo(-5.5, 9);
  });

  it("derives the 10GBASE-R hi_ber BER and the grey receiver BER", () => {
    expect(HI_BER_10G).toBeCloseTo(4.096e-4, 6);
    expect(greyBer(EXAMPLE_GREY_RECEIVER.sensitivityDbm, EXAMPLE_GREY_RECEIVER)).toBeCloseTo(
      1e-12,
      14,
    );
  });

  it("keeps a healthy link up with no conditions", () => {
    const result = evaluatePtp({ link, receiver: EXAMPLE_GREY_RECEIVER, transmitterEnabled: true });
    expect(result.conditions).toEqual([]);
    expect(result).toMatchObject({ ptpOper: "up", ettpOper: "up" });
    expect(result.marginDb).toBeCloseTo(8.9, 6);
  });

  it("walks from errored frames to hi_ber and LOS as loss grows", () => {
    const at = (extraLossDb: number) =>
      evaluatePtp({
        link: { ...link, extraLossDb },
        receiver: EXAMPLE_GREY_RECEIVER,
        transmitterEnabled: true,
      });
    const ids = (extra: number) => at(extra).conditions.map((c) => c.id);
    // −3 dB below sensitivity: BER ≈ 2·10⁻⁴ (< hi_ber) → CRC errors, link still up.
    expect(ids(11.9)).toContain("ERRORED-FRAMES");
    expect(at(11.9).ettpOper).toBe("up");
    // −4 dB: BER ≈ 2.6·10⁻³ > hi_ber → PCS local fault, ETTP down, PTP still up.
    expect(ids(12.9)).toContain("HI-BER");
    expect(at(12.9)).toMatchObject({ ptpOper: "up", ettpOper: "down" });
    expect(at(30)).toMatchObject({ ptpOper: "down", ettpOper: "down" });
    expect(ids(30)).toEqual(["LOS"]);
    const dark = evaluatePtp({ link, receiver: EXAMPLE_GREY_RECEIVER, transmitterEnabled: false });
    expect(dark.conditions.map((c) => c.id)).toEqual(["TX-DISABLED", "LOS"]);
  });

  it("raises coherent SD/SF from the pre-FEC Q", () => {
    const fecThresholdBer = 1.25e-2;
    const fecLimitDbq = qToDb(berToQ(fecThresholdBer));
    expect(fecLimitDbq).toBeCloseTo(7.01, 1);
    const coherent = (osnrDb: number) =>
      evaluatePtp({
        link,
        receiver: EXAMPLE_GREY_RECEIVER,
        transmitterEnabled: true,
        coherent: {
          osnrDb,
          symbolRateGBd: 59.84375,
          modulation: "DP-16QAM",
          sdDbq: 8.5,
          sfDbq: 7.2,
          fecThresholdBer,
        },
      });
    expect(coherent(26).conditions).toEqual([]);
    expect(coherent(21).conditions.map((c) => c.id)).toEqual(["PRE-FEC-SD"]);
    expect(coherent(19)).toMatchObject({ ptpOper: "down", ettpOper: "down" });
    expect(coherent(19).conditions.map((c) => c.id)).toContain("PRE-FEC-SF");
  });
});

describe("64B/66B PCS and the self-synchronizing scrambler", () => {
  it("descrambling inverts scrambling and only data blocks use sync header 01", () => {
    const bits = octetsToBits(ascii("ETTP-64B"));
    const { out } = scramble(bits);
    expect(descramble(out).out).toEqual(bits);
    const blocks = encode(ascii("Hello, ETTP!"));
    expect(blocks).toHaveLength(2);
    expect(blocks.every((block) => block.sync[0] === 0 && block.sync[1] === 1)).toBe(true);
    expect(receive(blocks).errors).toEqual([]);
    expect(receive(blocks).octets.slice(0, 12)).toEqual(ascii("Hello, ETTP!"));
  });

  it("multiplies one line error into three (n, n+39, n+58)", () => {
    const blocks = encode(ascii("sixteen octets!!"));
    expect(receive(blocks, new Set([10])).errors).toEqual([10, 49, 68]);
    // Near the end of the stream, the copies fall outside the window.
    expect(receive(blocks, new Set([100])).errors).toEqual([100]);
  });

  it("self-synchronizes after 58 bits from any initial state", () => {
    const bits = octetsToBits(ascii("synchronize me, please"));
    const { out } = scramble(bits, initialState());
    const wrong = descramble(out, Array<Bit>(58).fill(1)).out;
    expect(wrong.slice(58)).toEqual(bits.slice(58));
  });

  it("whitens long runs of zeros", () => {
    const zeros = Array<Bit>(256).fill(0);
    expect(longestRun(zeros)).toBe(256);
    const { out } = scramble(zeros);
    expect(transitionDensity(out)).toBeGreaterThan(0.3);
    expect(longestRun(out)).toBeLessThan(40);
  });
});

describe("NRZ vs PAM4", () => {
  it("Gray-maps bit pairs and costs 9.54 dB of SNR", () => {
    expect(bitsToPam4("00011110")).toEqual([0, 1, 2, 3]);
    expect(PAM4_PENALTY_DB).toBeCloseTo(9.54, 2);
  });

  it("predicts symbol errors and eye openings", () => {
    expect(symbolErrorRate("pam4", 0.1)).toBeCloseTo(1.5 * 4.29e-4, 5);
    expect(bitErrorRate("pam4", 0.1)).toBeCloseTo(symbolErrorRate("pam4", 0.1) / 2, 12);
    expect(symbolErrorRate("nrz", 0.1)).toBeLessThan(1e-20);
    expect(eyeOpening("nrz", 0.1)).toBeCloseTo(0.7, 9);
    expect(eyeOpening("pam4", 0.1)).toBeCloseTo(0.1, 9);
  });

  it("builds deterministic 2-UI traces", () => {
    const a = eyeTraces({ code: "pam4", sigma: 0.02, jitterUi: 0.02, traces: 5, seed: 3 });
    const b = eyeTraces({ code: "pam4", sigma: 0.02, jitterUi: 0.02, traces: 5, seed: 3 });
    expect(a).toEqual(b);
    expect(a[0]!.points[0]![0]).toBeCloseTo(-0.5, 9);
    expect(a[0]!.points.at(-1)![0]).toBeCloseTo(1.5, 9);
  });
});

describe("Ethernet frame at the ETTP", () => {
  const frame = (payload: number[]) =>
    buildFrame({
      destination: parseMac("00:1b:21:3a:4f:10")!,
      source: parseMac("02:00:5e:10:00:01")!,
      etherType: 0x0800,
      payload,
    });

  it("computes the standard CRC-32 check value", () => {
    expect(crc32(ascii("123456789"))).toBe(0xcbf43926);
  });

  it("pads short payloads to the 64-octet minimum and accepts good frames", () => {
    const built = frame(ascii("hello"));
    expect(built.octets).toHaveLength(64);
    expect(built.padding).toBe(41);
    expect(checkFrame(built.octets)).toBe("accepted");
  });

  it("detects any single flipped bit and enforces size limits", () => {
    const built = frame(ascii("frame check sequence"));
    for (const bit of [0, 7, 100, 511])
      expect(checkFrame(flipBit(built.octets, bit))).toBe("crc-error");
    const big = frame(Array<number>(1501).fill(0x41));
    expect(big.octets).toHaveLength(MAX_UNTAGGED_FRAME + 1);
    expect(checkFrame(big.octets)).toBe("oversize");
    expect(checkFrame(big.octets, 1522)).toBe("accepted");
    expect(checkFrame(flipBit(big.octets, 3), 1518)).toBe("jabber");
    expect(checkFrame(built.octets.slice(0, 40))).toBe("fragment");
  });

  it("parses MACs and computes wire efficiency", () => {
    expect(parseMac("zz:00:00:00:00:00")).toBeUndefined();
    expect(formatMac([0, 0x1b, 0x21, 0x3a, 0x4f, 0x10])).toBe("00:1b:21:3a:4f:10");
    expect(framesPerSecond(64, 10e9)).toBeCloseTo(14_880_952.38, 1);
    expect(wireEfficiency(1518)).toBeCloseTo(0.987, 3);
  });
});

describe("dual-polarization field and the transceiver model", () => {
  it("raised-cosine pulses cross zero at the other symbol instants", () => {
    expect(raisedCosinePulse(0, 0.2)).toBe(1);
    for (const k of [1, 2, 3, -4]) expect(Math.abs(raisedCosinePulse(k, 0.2))).toBeLessThan(1e-12);
    expect(Number.isFinite(raisedCosinePulse(2.5, 0.2))).toBe(true); // t = 1/(2β)
  });

  it("the shaped field passes through every constellation point (no ISI)", () => {
    const trace = fieldTrace({ modulation: "16QAM", symbols: 12, samplesPerSymbol: 8 });
    trace.x.symbols.forEach((symbol, k) => {
      expect(trace.x.i[k * 8]).toBeCloseTo(symbol.i, 9);
      expect(trace.x.q[k * 8]).toBeCloseTo(symbol.q, 9);
    });
    expect(trace.t).toHaveLength(11 * 8 + 1);
  });

  it("has unique parts and a continuous signal path", () => {
    const ids = TRANSCEIVER_PARTS.map((part) => part.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const part of TRANSCEIVER_PARTS) expect(explodedPosition(part, 0)).toEqual(part.position);
    expect(pointOnPath(TX_PATH, 0)).toEqual(TX_PATH[0]);
    expect(pointOnPath(TX_PATH, 1)).toEqual(TX_PATH.at(-1));
  });
});

describe("series navigation", () => {
  it("lists every planned part and links only the published ones", () => {
    const nav = buildSeriesNavigation("transceiver-to-vlan", 1, [
      { slug: "a", series: { id: "transceiver-to-vlan", part: 1 } },
      { slug: "b" },
    ]);
    expect(nav.total).toBe(3);
    expect(nav.entries.map((entry) => entry.slug)).toEqual(["a", undefined, undefined]);
    expect(nav.entries[0]!.scope).toBe("XCVR → PTP → ETTP");
  });
});
