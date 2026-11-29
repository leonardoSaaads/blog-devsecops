/**
 * 64B/66B line coding and the self-synchronizing scrambler of the 10GBASE-R PCS
 * (IEEE 802.3 Clause 49), reused by the 25/40/50/100/200/400/800G PCSs.
 *
 * Each 66-bit block = 2-bit sync header + 64-bit payload. Header 01 = eight data octets;
 * header 10 = control block (the first payload octet is a block type field). Only the
 * payload is scrambled, with G(x) = 1 + x³⁹ + x⁵⁸:
 *   s[n] = d[n] ⊕ s[n−39] ⊕ s[n−58]          (scrambler)
 *   d[n] = s[n] ⊕ s[n−39] ⊕ s[n−58]          (descrambler, uses received bits)
 * The descrambler needs no reset — it synchronizes after 58 bits — at the price of error
 * multiplication: one flipped line bit corrupts three descrambled bits (n, n+39, n+58).
 */

export const SYNC_DATA = [0, 1] as const;
export const SYNC_CONTROL = [1, 0] as const;
export const SCRAMBLER_TAPS = [39, 58] as const;

export type Bit = 0 | 1;

/** Octets → bits, least significant bit first (Ethernet transmission order). */
export function octetsToBits(octets: readonly number[]): Bit[] {
  return octets.flatMap((octet) => Array.from({ length: 8 }, (_, k) => ((octet >> k) & 1) as Bit));
}

export function bitsToOctets(bits: readonly Bit[]): number[] {
  const octets: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let value = 0;
    for (let k = 0; k < 8; k++) value |= bits[i + k]! << k;
    octets.push(value);
  }
  return octets;
}

/** Splits octets into 8-octet data blocks, padding the last one with `pad`. */
export function toDataBlocks(octets: readonly number[], pad = 0x00): number[][] {
  const blocks: number[][] = [];
  for (let i = 0; i < Math.max(octets.length, 1); i += 8) {
    const block = octets.slice(i, i + 8);
    while (block.length < 8) block.push(pad);
    blocks.push(block);
  }
  return blocks;
}

/** Scrambler/descrambler state: the last 58 line bits, most recent first. */
export type ScramblerState = Bit[];

/** A fixed, non-zero initial state (any value works: the descrambler self-synchronizes). */
export function initialState(seed = 0x2b5f3c1a9d4e7): ScramblerState {
  return Array.from({ length: 58 }, (_, k) => (Math.floor(seed / 2 ** (k % 48)) & 1) as Bit);
}

export function scramble(
  bits: readonly Bit[],
  state: ScramblerState = initialState(),
): { out: Bit[]; state: ScramblerState } {
  const history = [...state];
  const out: Bit[] = [];
  for (const d of bits) {
    const s = (d ^ history[38]! ^ history[57]!) as Bit;
    out.push(s);
    history.unshift(s);
    history.length = 58;
  }
  return { out, state: history };
}

export function descramble(
  bits: readonly Bit[],
  state: ScramblerState = initialState(),
): { out: Bit[]; state: ScramblerState } {
  const history = [...state];
  const out: Bit[] = [];
  for (const s of bits) {
    out.push((s ^ history[38]! ^ history[57]!) as Bit);
    history.unshift(s);
    history.length = 58;
  }
  return { out, state: history };
}

export interface EncodedBlock {
  /** Sync header (not scrambled). */
  sync: readonly [Bit, Bit];
  /** Payload octets before scrambling. */
  octets: number[];
  /** 64 scrambled payload bits as sent on the line. */
  scrambled: Bit[];
}

/** Encodes octets as 64B/66B data blocks over a continuous scrambler. */
export function encode(octets: readonly number[], pad = 0x00): EncodedBlock[] {
  let state = initialState();
  return toDataBlocks(octets, pad).map((block) => {
    const { out, state: next } = scramble(octetsToBits(block), state);
    state = next;
    return { sync: [0, 1], octets: block, scrambled: out };
  });
}

/**
 * Receives the scrambled payloads (optionally with flipped line bits, indexed over the
 * concatenated payload stream) and returns the descrambled bits and the positions where
 * they differ from what was sent.
 */
export function receive(
  blocks: readonly EncodedBlock[],
  flipped: ReadonlySet<number> = new Set(),
): { bits: Bit[]; errors: number[]; octets: number[] } {
  const line = blocks
    .flatMap((block) => block.scrambled)
    .map((bit, index) => (flipped.has(index) ? ((bit ^ 1) as Bit) : bit));
  const { out } = descramble(line);
  const sent = blocks.flatMap((block) => octetsToBits(block.octets));
  const errors = out.flatMap((bit, index) => (bit !== sent[index] ? [index] : []));
  return { bits: out, errors, octets: bitsToOctets(out) };
}

/** Fraction of transition density: share of adjacent bit pairs that differ. */
export function transitionDensity(bits: readonly Bit[]): number {
  if (bits.length < 2) return 0;
  let transitions = 0;
  for (let i = 1; i < bits.length; i++) if (bits[i] !== bits[i - 1]) transitions++;
  return transitions / (bits.length - 1);
}

/** Longest run of identical bits (clock recovery needs transitions). */
export function longestRun(bits: readonly Bit[]): number {
  let best = 0;
  let run = 0;
  for (let i = 0; i < bits.length; i++) {
    run = i > 0 && bits[i] === bits[i - 1] ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}
