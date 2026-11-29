"use client";

import { Send, Scissors, Zap } from "lucide-react";
import { useId, useMemo, useState } from "react";
import {
  IPG_OCTETS,
  PREAMBLE_OCTETS,
  buildFrame,
  checkFrame,
  flipBit,
  framesPerSecond,
  parseMac,
  wireEfficiency,
  type FrameVerdict,
} from "@/lib/simulations/ethernet";
import { mulberry32 } from "@/lib/simulations/random";
import { cn } from "@/lib/utils";
import {
  InteractiveFigure,
  RangeField,
  Stat,
  controlButton,
  primaryButton,
} from "./interactive-figure";

const ETHER_TYPES = [
  [0x0800, "IPv4"],
  [0x86dd, "IPv6"],
  [0x88cc, "LLDP"],
  [0x8809, "Slow protocols (LACP)"],
] as const;

const MAX_SIZES = [1518, 1522, 2000, 9216] as const;

const COUNTERS: Array<[FrameVerdict, string]> = [
  ["accepted", "in-frames (good)"],
  ["crc-error", "in-crc-errors"],
  ["undersize", "in-undersize-frames"],
  ["fragment", "in-fragment-frames"],
  ["oversize", "in-oversize-frames"],
  ["jabber", "in-jabber-frames"],
];

const VERDICT_TEXT: Record<FrameVerdict, string> = {
  accepted: "FCS matches and the size is legal: the ETTP hands the frame up to the logical port.",
  "crc-error":
    "The recomputed CRC-32 differs from the received FCS: frame discarded, in-crc-errors + 1.",
  undersize: "Shorter than 64 octets with a valid FCS: discarded as undersize.",
  fragment: "Shorter than 64 octets and a bad FCS — a collision or truncation remnant: discarded.",
  oversize:
    "Longer than the maximum frame size with a valid FCS: discarded (raise the MTU to carry it).",
  jabber: "Longer than the maximum and a bad FCS: discarded as jabber.",
};

const hex = (value: number, digits = 2) => value.toString(16).toUpperCase().padStart(digits, "0");

export function EthernetFrameLab() {
  const [destination, setDestination] = useState("00:1b:21:3a:4f:10");
  const [source, setSource] = useState("02:00:5e:10:00:01");
  const [etherType, setEtherType] = useState<number>(0x0800);
  const [payloadText, setPayloadText] = useState("Hello from the ETTP");
  const [fill, setFill] = useState(0);
  const [maxSize, setMaxSize] = useState<number>(1518);
  const [counters, setCounters] = useState<Record<FrameVerdict, number>>({
    accepted: 0,
    "crc-error": 0,
    undersize: 0,
    fragment: 0,
    oversize: 0,
    jabber: 0,
  });
  const [last, setLast] = useState<{ verdict: FrameVerdict; note: string } | null>(null);
  const [shots, setShots] = useState(1);
  const ids = { da: useId(), sa: useId(), type: useId(), payload: useId(), max: useId() };

  const da = parseMac(destination);
  const sa = parseMac(source);
  const payload = useMemo(() => {
    const bytes = [...payloadText].map((c) => c.charCodeAt(0) & 0xff);
    while (bytes.length < fill) bytes.push(0x41);
    return bytes;
  }, [payloadText, fill]);
  const frame =
    da && sa ? buildFrame({ destination: da, source: sa, etherType, payload }) : undefined;

  const deliver = (octets: number[], note: string) => {
    const verdict = checkFrame(octets, maxSize);
    setCounters((current) => ({ ...current, [verdict]: current[verdict] + 1 }));
    setLast({ verdict, note });
  };

  const segments = frame
    ? [
        { label: "Preamble", octets: PREAMBLE_OCTETS, tone: "bg-muted" },
        { label: "SFD", octets: 1, tone: "bg-muted" },
        { label: "DA", octets: 6, tone: "bg-sky-500/25" },
        { label: "SA", octets: 6, tone: "bg-violet-500/25" },
        { label: "Type", octets: 2, tone: "bg-amber-500/30" },
        { label: "Payload", octets: payload.length, tone: "bg-emerald-500/25" },
        ...(frame.padding
          ? [{ label: "Pad", octets: frame.padding, tone: "bg-emerald-500/10" }]
          : []),
        { label: "FCS", octets: 4, tone: "bg-rose-500/30" },
        { label: "IPG", octets: IPG_OCTETS, tone: "bg-transparent border-dashed" },
      ]
    : [];
  const total = segments.reduce((sum, segment) => sum + Math.log2(segment.octets + 1), 0);
  const size = frame?.octets.length ?? 0;

  return (
    <InteractiveFigure
      title="What the ETTP checks in every frame"
      description="Build a frame, send it intact or with one flipped bit, and watch the receive counters. The FCS is the CRC-32 of DA…payload, recomputed live; widths on the bar are logarithmic so short fields stay visible."
      testId="frame-lab"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor={ids.da} className="text-xs text-muted-foreground">
            Destination MAC
          </label>
          <input
            id={ids.da}
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            aria-invalid={!da}
            className={cn(
              "mt-1 w-full rounded-lg border bg-background px-2 py-1.5 font-mono text-sm",
              da ? "border-border" : "border-danger",
            )}
          />
        </div>
        <div>
          <label htmlFor={ids.sa} className="text-xs text-muted-foreground">
            Source MAC
          </label>
          <input
            id={ids.sa}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            aria-invalid={!sa}
            className={cn(
              "mt-1 w-full rounded-lg border bg-background px-2 py-1.5 font-mono text-sm",
              sa ? "border-border" : "border-danger",
            )}
          />
        </div>
        <div>
          <label htmlFor={ids.type} className="text-xs text-muted-foreground">
            EtherType
          </label>
          <select
            id={ids.type}
            value={etherType}
            onChange={(e) => setEtherType(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
          >
            {ETHER_TYPES.map(([value, label]) => (
              <option key={value} value={value}>
                0x{hex(value, 4)} · {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ids.max} className="text-xs text-muted-foreground">
            Max frame size (port MTU)
          </label>
          <select
            id={ids.max}
            value={maxSize}
            onChange={(e) => setMaxSize(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm"
            data-testid="frame-max"
          >
            {MAX_SIZES.map((value) => (
              <option key={value} value={value}>
                {value} octets
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
        <div>
          <label htmlFor={ids.payload} className="text-xs text-muted-foreground">
            Payload (ASCII)
          </label>
          <input
            id={ids.payload}
            value={payloadText}
            maxLength={200}
            onChange={(e) => setPayloadText(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-sm"
            data-testid="frame-payload"
          />
        </div>
        <RangeField
          label="Fill payload to"
          value={fill}
          min={0}
          max={9300}
          step={1}
          unit="octets"
          onChange={setFill}
          testId="frame-fill"
        />
      </div>

      {frame && (
        <>
          <div
            className="mt-5 flex h-12 w-full overflow-hidden rounded-lg border border-border text-[0.65rem]"
            aria-hidden="true"
          >
            {segments.map((segment) => (
              <div
                key={segment.label}
                className={cn(
                  "flex min-w-0 flex-col items-center justify-center border-r border-border px-0.5 last:border-r-0",
                  segment.tone,
                )}
                style={{ width: `${(Math.log2(segment.octets + 1) / total) * 100}%` }}
                title={`${segment.label}: ${segment.octets} octets`}
              >
                <span className="truncate font-semibold">{segment.label}</span>
                <span className="truncate font-mono text-muted-foreground">{segment.octets}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 font-mono text-xs text-muted-foreground" data-testid="frame-fcs">
            FCS = CRC-32 = 0x{hex(frame.fcs, 8)} → on the wire{" "}
            {frame.octets
              .slice(-4)
              .map((o) => hex(o))
              .join(" ")}{" "}
            (least significant octet first)
          </p>
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={primaryButton}
          disabled={!frame}
          onClick={() => frame && deliver(frame.octets, "Frame sent intact.")}
          data-testid="frame-send"
        >
          <Send className="size-4" aria-hidden="true" /> Send frame
        </button>
        <button
          type="button"
          className={controlButton}
          disabled={!frame}
          onClick={() => {
            if (!frame) return;
            const random = mulberry32(shots * 7919);
            const bit = Math.floor(random() * frame.octets.length * 8);
            setShots((value) => value + 1);
            deliver(
              flipBit(frame.octets, bit),
              `Bit ${bit} (octet ${Math.floor(bit / 8)}) flipped on the line.`,
            );
          }}
          data-testid="frame-flip"
        >
          <Zap className="size-4" aria-hidden="true" /> Send with one flipped bit
        </button>
        <button
          type="button"
          className={controlButton}
          disabled={!frame}
          onClick={() =>
            frame && deliver(frame.octets.slice(0, 40), "Only the first 40 octets arrived.")
          }
        >
          <Scissors className="size-4" aria-hidden="true" /> Send a truncated runt
        </button>
      </div>

      {last && (
        <p
          className={cn(
            "mt-3 rounded-lg px-3 py-2 text-sm",
            last.verdict === "accepted" ? "bg-success/10 text-success" : "bg-danger/10 text-danger",
          )}
          aria-live="polite"
          data-testid="frame-verdict"
        >
          <strong className="font-mono">{last.verdict}</strong> — {last.note}{" "}
          {VERDICT_TEXT[last.verdict]}
        </p>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <table className="w-full text-sm">
          <caption className="mb-1 text-left text-xs text-muted-foreground">
            ETTP receive counters
          </caption>
          <tbody>
            {COUNTERS.map(([verdict, label]) => (
              <tr key={verdict} className="border-b border-border/60">
                <td className="py-1 font-mono text-xs">{label}</td>
                <td
                  className={cn(
                    "py-1 text-right font-mono tabular-nums",
                    counters[verdict] > 0 && verdict !== "accepted" && "text-danger",
                  )}
                  data-testid={`counter-${verdict}`}
                >
                  {counters[verdict]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="grid grid-cols-2 gap-3">
          <Stat
            label="Frame size"
            value={<span data-testid="frame-size">{size} octets</span>}
            tone={size > maxSize ? "danger" : undefined}
            hint={frame?.padding ? `${frame.padding} octets of padding` : undefined}
          />
          <Stat
            label="Wire efficiency"
            value={`${(wireEfficiency(size) * 100).toFixed(1)} %`}
            hint="+ preamble, SFD, IPG"
          />
          <Stat
            label="Frames/s at 10 Gb/s"
            value={framesPerSecond(size, 10e9).toLocaleString("en-US", {
              maximumFractionDigits: 0,
            })}
          />
          <Stat
            label="Frames/s at 400 Gb/s"
            value={framesPerSecond(size, 400e9).toLocaleString("en-US", {
              maximumFractionDigits: 0,
            })}
          />
        </dl>
      </div>
    </InteractiveFigure>
  );
}
