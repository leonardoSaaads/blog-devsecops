import { berFromSnr } from "./coherent";
import { berToQ, qToBer, qToDb } from "./optics";

/**
 * A Physical Termination Point (PTP) models the physical characteristics of the signal on
 * a port: optical power per lane, transmitter state, FEC and, on coherent ports, pre-FEC
 * quality thresholds (Signal Degrade / Signal Fail in dBQ). This module derives the PTP
 * conditions from a link budget and propagates their consequences to the ETTP above it.
 */

export interface LinkBudget {
  /** Launch power, dBm. */
  txDbm: number;
  lengthKm: number;
  /** Fiber attenuation, dB/km (G.652: ≈ 0.33 at 1310 nm, ≈ 0.19 at 1550 nm, typical). */
  attenuationDbPerKm: number;
  connectors: number;
  connectorLossDb: number;
  splices: number;
  spliceLossDb: number;
  /** Patch panels, attenuators, a dirty connector… */
  extraLossDb: number;
}

export function totalLossDb(link: LinkBudget): number {
  return (
    link.lengthKm * link.attenuationDbPerKm +
    link.connectors * link.connectorLossDb +
    link.splices * link.spliceLossDb +
    link.extraLossDb
  );
}

export function rxPowerDbm(link: LinkBudget): number {
  return link.txDbm - totalLossDb(link);
}

export interface ReceiverSpec {
  /** Below this the receiver declares Loss of Signal. */
  losDbm: number;
  /** Minimum average power for the reference BER. */
  sensitivityDbm: number;
  /** BER guaranteed at the sensitivity (10⁻¹² for 10GBASE-R PMDs without FEC). */
  referenceBer: number;
  /** Maximum average power before the receiver saturates. */
  overloadDbm: number;
  /** DDM RX power thresholds (dBm). */
  lowAlarmDbm: number;
  lowWarningDbm: number;
  highWarningDbm: number;
  highAlarmDbm: number;
}

export interface CoherentQuality {
  /** OSNR in 0.1 nm (12.5 GHz), dB. */
  osnrDb: number;
  symbolRateGBd: number;
  modulation: "DP-QPSK" | "DP-16QAM";
  /** Pre-FEC Signal Degrade / Signal Fail thresholds, dBQ (20·log10 Q). */
  sdDbq: number;
  sfDbq: number;
  /** Pre-FEC BER the FEC can still correct to an error-free output. */
  fecThresholdBer: number;
}

export type ConditionId =
  | "TX-DISABLED"
  | "LOS"
  | "RX-LOW-ALARM"
  | "RX-LOW-WARNING"
  | "RX-HIGH-WARNING"
  | "RX-HIGH-ALARM"
  | "OVERLOAD"
  | "PRE-FEC-SF"
  | "PRE-FEC-SD"
  | "HI-BER"
  | "ERRORED-FRAMES";

export interface Condition {
  id: ConditionId;
  severity: "critical" | "major" | "minor" | "warning";
  /** Raised on the PTP (physical layer) or seen by the ETTP (Ethernet layer). */
  object: "PTP" | "ETTP";
  text: string;
}

export interface PtpEvaluation {
  rxDbm: number;
  /** Margin to the receiver sensitivity, dB. */
  marginDb: number;
  /** BER seen by the PCS (grey) or pre-FEC BER (coherent). */
  ber?: number;
  qDb?: number;
  /** Probability that a 1518-octet frame arrives with a bad FCS. */
  frameErrorRate: number;
  conditions: Condition[];
  ptpOper: "up" | "down";
  ettpOper: "up" | "down";
}

/** 10GBASE-R PCS line rate, b/s (64B/66B over 10 Gb/s). */
export const PCS_10G_BAUD = 10.3125e9;

/**
 * BER at which the 10GBASE-R PCS asserts `hi_ber`: 16 invalid sync headers within 125 µs
 * (IEEE 802.3 Clause 49). A sync header is invalid if either of its 2 bits flips, so the
 * header error rate is ≈ 2·BER and one header arrives every 66 bits:
 *   2·BER · (baud/66) · 125 µs = 16  ⇒  BER = 16·66 / (2 · baud · 125 µs) ≈ 4.1·10⁻⁴.
 */
export const HI_BER_10G = (16 * 66) / (2 * PCS_10G_BAUD * 125e-6);

const FRAME_BITS = 1518 * 8;
const frameErrorRate = (ber: number) => 1 - (1 - Math.min(ber, 0.5)) ** FRAME_BITS;

/**
 * Thermal-noise-limited PIN receiver: Q grows linearly with the received optical power,
 * so a power deficit of Δ dB divides Q by 10^(Δ/10).
 */
export function greyBer(rxDbm: number, receiver: ReceiverSpec): number {
  const qRef = berToQ(receiver.referenceBer);
  return qToBer(qRef * 10 ** ((rxDbm - receiver.sensitivityDbm) / 10));
}

export function evaluatePtp({
  link,
  receiver,
  transmitterEnabled,
  coherent,
}: {
  link: LinkBudget;
  receiver: ReceiverSpec;
  transmitterEnabled: boolean;
  coherent?: CoherentQuality;
}): PtpEvaluation {
  const conditions: Condition[] = [];
  const rxDbm = transmitterEnabled ? rxPowerDbm(link) : -Infinity;
  const marginDb = rxDbm - receiver.sensitivityDbm;
  const raise = (condition: Condition) => conditions.push(condition);

  if (!transmitterEnabled) {
    raise({
      id: "TX-DISABLED",
      severity: "minor",
      object: "PTP",
      text: "Far-end transmitter disabled: no light is launched.",
    });
  }

  const los = rxDbm < receiver.losDbm;
  if (los) {
    raise({
      id: "LOS",
      severity: "critical",
      object: "PTP",
      text: "Loss of Signal: received power below the LOS threshold.",
    });
    return { rxDbm, marginDb, frameErrorRate: 1, conditions, ptpOper: "down", ettpOper: "down" };
  }

  if (rxDbm <= receiver.lowAlarmDbm)
    raise({
      id: "RX-LOW-ALARM",
      severity: "major",
      object: "PTP",
      text: "RX power low alarm (DDM threshold crossed).",
    });
  else if (rxDbm <= receiver.lowWarningDbm)
    raise({
      id: "RX-LOW-WARNING",
      severity: "warning",
      object: "PTP",
      text: "RX power low warning (DDM threshold crossed).",
    });
  if (rxDbm >= receiver.highAlarmDbm)
    raise({
      id: "RX-HIGH-ALARM",
      severity: "major",
      object: "PTP",
      text: "RX power high alarm (DDM threshold crossed).",
    });
  else if (rxDbm >= receiver.highWarningDbm)
    raise({
      id: "RX-HIGH-WARNING",
      severity: "warning",
      object: "PTP",
      text: "RX power high warning (DDM threshold crossed).",
    });

  const overload = rxDbm > receiver.overloadDbm;
  if (overload)
    raise({
      id: "OVERLOAD",
      severity: "major",
      object: "PTP",
      text: "Receiver overload: the photodiode/TIA saturates and distorts the eye.",
    });

  let ber: number;
  let qDb: number;
  let ptpOper: "up" | "down" = "up";
  let ettpOper: "up" | "down" = "up";
  let errored: boolean;

  if (coherent) {
    const snrLinear = 10 ** (coherent.osnrDb / 10) * (12.5 / coherent.symbolRateGBd);
    ber = Math.min(0.4999, Math.max(1e-300, berFromSnr(coherent.modulation, snrLinear) ?? 0.5));
    qDb = qToDb(berToQ(Math.max(ber, 1e-300)));
    if (qDb < coherent.sfDbq) {
      raise({
        id: "PRE-FEC-SF",
        severity: "critical",
        object: "PTP",
        text: "Pre-FEC Signal Fail: Q below the SF threshold.",
      });
      ptpOper = "down";
      ettpOper = "down";
    } else if (qDb < coherent.sdDbq) {
      raise({
        id: "PRE-FEC-SD",
        severity: "minor",
        object: "PTP",
        text: "Pre-FEC Signal Degrade: Q below the SD threshold — margin is eroding.",
      });
    }
    // Past the FEC threshold the output is no longer error-free.
    errored = ber > coherent.fecThresholdBer;
  } else {
    // Overload distorts the eye: model it as a power penalty mirrored around the limit.
    const effective = overload ? receiver.overloadDbm - (rxDbm - receiver.overloadDbm) * 3 : rxDbm;
    const effectiveDbm = Math.min(effective, receiver.overloadDbm);
    ber = greyBer(effectiveDbm, receiver);
    // Q directly from the power ratio (the BER underflows long before Q stops growing).
    qDb = qToDb(
      berToQ(receiver.referenceBer) * 10 ** ((effectiveDbm - receiver.sensitivityDbm) / 10),
    );
    if (ber > HI_BER_10G) {
      raise({
        id: "HI-BER",
        severity: "critical",
        object: "ETTP",
        text: "PCS hi_ber: ≥ 16 bad sync headers in 125 µs — local fault, link down.",
      });
      ettpOper = "down";
    }
    errored = ber > receiver.referenceBer * 10;
  }

  const fer = errored ? frameErrorRate(ber) : 0;
  if (errored && ettpOper === "up") {
    raise({
      id: "ERRORED-FRAMES",
      severity: "major",
      object: "ETTP",
      text: "Errored frames reach the MAC: in-crc-errors climbs at the ETTP.",
    });
  }

  return { rxDbm, marginDb, ber, qDb, frameErrorRate: fer, conditions, ptpOper, ettpOper };
}

/** Illustrative 10 km grey receiver (1310 nm). Real values: PMD clause and datasheet. */
export const EXAMPLE_GREY_RECEIVER: ReceiverSpec = {
  losDbm: -30,
  sensitivityDbm: -14.4,
  referenceBer: 1e-12,
  overloadDbm: 0.5,
  lowAlarmDbm: -18,
  lowWarningDbm: -16,
  highWarningDbm: 0,
  highAlarmDbm: 1,
};
