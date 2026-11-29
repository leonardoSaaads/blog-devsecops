/**
 * The Ethernet MAC frame as the ETTP sees it (IEEE 802.3 Clause 3) and the checks that
 * terminate the Ethernet trail: frame delineation, FCS, size limits.
 *
 *   preamble (7) · SFD (1) · DA (6) · SA (6) · EtherType/length (2) · payload (46–1500) · FCS (4)
 *
 * The FCS is CRC-32 (generator 0x04C11DB7), computed over DA…payload; in the reflected
 * form used here (0xEDB88320) the four octets are sent least significant first.
 */

export const PREAMBLE_OCTETS = 7;
export const SFD = 0xd5;
export const MIN_FRAME = 64; // DA … FCS
export const MAX_UNTAGGED_FRAME = 1518;
export const MIN_PAYLOAD = 46;
/** Inter-packet gap: 96 bit times. */
export const IPG_OCTETS = 12;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 as used by the Ethernet FCS (check value of "123456789" = 0xCBF43926). */
export function crc32(octets: ArrayLike<number>): number {
  let crc = 0xffffffff;
  for (let i = 0; i < octets.length; i++) {
    crc = CRC_TABLE[(crc ^ octets[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Parses "aa:bb:cc:dd:ee:ff" (or with dashes). Returns undefined when invalid. */
export function parseMac(text: string): number[] | undefined {
  const parts = text.trim().split(/[:-]/);
  if (parts.length !== 6 || parts.some((part) => !/^[0-9a-fA-F]{2}$/.test(part))) return undefined;
  return parts.map((part) => parseInt(part, 16));
}

export const formatMac = (octets: readonly number[]) =>
  octets.map((o) => o.toString(16).padStart(2, "0")).join(":");

export interface FrameInput {
  destination: number[];
  source: number[];
  etherType: number;
  payload: number[];
}

export interface BuiltFrame {
  /** DA … FCS (what the MAC counts as the frame). */
  octets: number[];
  /** Padding octets added to reach the 46-octet minimum payload. */
  padding: number;
  fcs: number;
}

export function buildFrame({ destination, source, etherType, payload }: FrameInput): BuiltFrame {
  const padding = Math.max(0, MIN_PAYLOAD - payload.length);
  const body = [
    ...destination,
    ...source,
    (etherType >> 8) & 0xff,
    etherType & 0xff,
    ...payload,
    ...Array<number>(padding).fill(0),
  ];
  const fcs = crc32(body);
  const fcsOctets = [fcs & 0xff, (fcs >>> 8) & 0xff, (fcs >>> 16) & 0xff, (fcs >>> 24) & 0xff];
  return { octets: [...body, ...fcsOctets], padding, fcs };
}

export type FrameVerdict =
  "accepted" | "crc-error" | "undersize" | "fragment" | "oversize" | "jabber";

/**
 * Receive-side checks of the Ethernet trail termination. Counter names follow the
 * OpenConfig Ethernet model (RFC 2819 semantics): undersize = shorter than 64 octets with a
 * good FCS; fragment = shorter with a bad FCS; oversize = longer than the maximum with a
 * good FCS; jabber = longer with a bad FCS.
 */
export function checkFrame(
  octets: readonly number[],
  maxFrameSize = MAX_UNTAGGED_FRAME,
): FrameVerdict {
  const body = octets.slice(0, -4);
  const received = octets.slice(-4);
  const fcs = crc32(body);
  const fcsOk =
    received.length === 4 &&
    received[0] === (fcs & 0xff) &&
    received[1] === ((fcs >>> 8) & 0xff) &&
    received[2] === ((fcs >>> 16) & 0xff) &&
    received[3] === ((fcs >>> 24) & 0xff);
  if (octets.length < MIN_FRAME) return fcsOk ? "undersize" : "fragment";
  if (octets.length > maxFrameSize) return fcsOk ? "oversize" : "jabber";
  return fcsOk ? "accepted" : "crc-error";
}

/** Flips one bit (index over the frame octets, LSB-first within each octet). */
export function flipBit(octets: readonly number[], bitIndex: number): number[] {
  const copy = [...octets];
  const octet = Math.floor(bitIndex / 8);
  if (octet >= 0 && octet < copy.length) copy[octet] = copy[octet]! ^ (1 << (bitIndex % 8));
  return copy;
}

/** Share of the line used by the frame itself (preamble/SFD and IPG are overhead). */
export function wireEfficiency(frameOctets: number): number {
  return frameOctets / (frameOctets + PREAMBLE_OCTETS + 1 + IPG_OCTETS);
}

/** Frames per second at a MAC rate (b/s). 64-octet frames at 10 Gb/s → 14 880 952. */
export function framesPerSecond(frameOctets: number, rateBps: number): number {
  return rateBps / ((frameOctets + PREAMBLE_OCTETS + 1 + IPG_OCTETS) * 8);
}
