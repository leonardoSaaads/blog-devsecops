"use client";

import { RotateCcw, Zap } from "lucide-react";
import { useId, useMemo, useState, type MouseEvent } from "react";
import {
  encode,
  longestRun,
  octetsToBits,
  receive,
  transitionDensity,
  type Bit,
} from "@/lib/simulations/pcs";
import { cn } from "@/lib/utils";
import { InteractiveFigure, Stat, controlButton, controlToggle } from "./interactive-figure";

const MAX_CHARS = 24;
const CELL = 8;
const LABEL = 92;
const ROW_GAP = 4;
const BLOCK_GAP = 16;

type Source = "text" | "zeros";

function Row({
  y,
  label,
  bits,
  sync,
  marks,
  tone,
}: {
  y: number;
  label: string;
  bits: readonly Bit[];
  sync?: readonly [Bit, Bit];
  marks?: ReadonlySet<number>;
  tone: "raw" | "line" | "rx";
}) {
  const offset = LABEL + 2 * CELL + 4;
  return (
    <g>
      <text x={0} y={y + CELL - 1} className="fill-muted-foreground text-[8px]">
        {label}
      </text>
      {sync?.map((bit, k) => (
        <rect
          key={`s${k}`}
          x={LABEL + k * CELL}
          y={y}
          width={CELL - 1}
          height={CELL - 1}
          rx={1.5}
          fill={bit ? "var(--signal)" : "var(--signal-soft)"}
          stroke="var(--signal)"
          strokeWidth={0.6}
        />
      ))}
      {bits.map((bit, k) => {
        const marked = marks?.has(k);
        const fill = marked
          ? "var(--danger)"
          : bit
            ? tone === "raw"
              ? "var(--muted-foreground)"
              : "var(--accent)"
            : "var(--muted)";
        return (
          <rect
            key={k}
            data-bit={tone === "line" ? k : undefined}
            x={offset + k * CELL + Math.floor(k / 8) * 2}
            y={y}
            width={CELL - 1}
            height={CELL - 1}
            rx={1.5}
            fill={fill}
            stroke={marked ? "var(--danger)" : "var(--border)"}
            strokeWidth={0.5}
            className={tone === "line" ? "cursor-pointer" : undefined}
          />
        );
      })}
    </g>
  );
}

export function PcsScramblerLab() {
  const [source, setSource] = useState<Source>("text");
  const [text, setText] = useState("Hello, ETTP! 64B/66B ok");
  const [flipped, setFlipped] = useState<Set<number>>(new Set());
  const [bitToFlip, setBitToFlip] = useState(10);
  const inputId = useId();
  const flipId = useId();

  const octets = useMemo(
    () =>
      source === "zeros"
        ? Array<number>(MAX_CHARS).fill(0)
        : [...text.slice(0, MAX_CHARS)].map((c) => c.charCodeAt(0) & 0xff),
    [source, text],
  );
  const blocks = useMemo(() => encode(octets), [octets]);
  const totalBits = blocks.length * 64;
  const received = receive(blocks, flipped);
  const errors = new Set(received.errors);
  const rawBits = blocks.flatMap((block) => octetsToBits(block.octets));
  const lineBits = blocks.flatMap((block) => block.scrambled);
  const receivedText = received.octets
    .slice(0, octets.length)
    .map((o) => (o >= 32 && o < 127 ? String.fromCharCode(o) : "·"))
    .join("");

  const toggle = (bit: number) => {
    if (bit < 0 || bit >= totalBits) return;
    setFlipped((current) => {
      const next = new Set(current);
      if (next.has(bit)) next.delete(bit);
      else next.add(bit);
      return next;
    });
  };

  const onSvgClick = (event: MouseEvent<SVGSVGElement>) => {
    const target = event.target as SVGElement;
    const bit = target.getAttribute("data-bit");
    const block = target.closest("[data-block]")?.getAttribute("data-block");
    if (bit !== null && block) toggle(Number(block) * 64 + Number(bit));
  };

  const height = blocks.length * (3 * (CELL + ROW_GAP) + BLOCK_GAP);
  const width = LABEL + 2 * CELL + 4 + 64 * CELL + 7 * 2;

  return (
    <InteractiveFigure
      title="64B/66B blocks and the self-synchronizing scrambler"
      description="Each block is a 2-bit sync header (01 = data) plus 64 payload bits scrambled by 1 + x³⁹ + x⁵⁸. Click a bit on the line (middle row) to flip it and watch the descrambler turn one error into three."
      testId="pcs-lab"
      actions={
        <button
          type="button"
          className={controlButton}
          onClick={() => setFlipped(new Set())}
          disabled={flipped.size === 0}
        >
          <RotateCcw className="size-4" aria-hidden="true" /> Clear errors
        </button>
      }
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Payload">
          <button
            type="button"
            aria-pressed={source === "text"}
            className={controlToggle(source === "text")}
            onClick={() => {
              setSource("text");
              setFlipped(new Set());
            }}
          >
            Text
          </button>
          <button
            type="button"
            aria-pressed={source === "zeros"}
            className={controlToggle(source === "zeros")}
            onClick={() => {
              setSource("zeros");
              setFlipped(new Set());
            }}
            data-testid="pcs-zeros"
          >
            All zeros (worst case)
          </button>
        </div>
        {source === "text" && (
          <div className="min-w-[14rem] flex-1">
            <label htmlFor={inputId} className="text-xs text-muted-foreground">
              Payload ({MAX_CHARS} octets max)
            </label>
            <input
              id={inputId}
              value={text}
              maxLength={MAX_CHARS}
              onChange={(event) => {
                setText(event.target.value);
                setFlipped(new Set());
              }}
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-sm"
              data-testid="pcs-input"
            />
          </div>
        )}
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor={flipId} className="text-xs text-muted-foreground">
              Line bit
            </label>
            <input
              id={flipId}
              type="number"
              min={0}
              max={totalBits - 1}
              value={bitToFlip}
              onChange={(event) => setBitToFlip(Number(event.target.value))}
              className="mt-1 w-20 rounded-lg border border-border bg-background px-2 py-1.5 font-mono text-sm"
            />
          </div>
          <button
            type="button"
            className={controlButton}
            onClick={() => toggle(bitToFlip)}
            data-testid="pcs-flip"
          >
            <Zap className="size-4" aria-hidden="true" /> Flip
          </button>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-background p-3">
        {/* Mouse users click bits directly; the numeric field above is the keyboard path. */}
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full min-w-[34rem]"
          onClick={onSvgClick}
          role="img"
          aria-label={`${blocks.length} blocks; ${flipped.size} line bits flipped; ${errors.size} bits wrong after descrambling`}
        >
          {blocks.map((block, b) => {
            const top = b * (3 * (CELL + ROW_GAP) + BLOCK_GAP);
            const local = (set: ReadonlySet<number>) =>
              new Set(
                [...set].filter((n) => n >= b * 64 && n < (b + 1) * 64).map((n) => n - b * 64),
              );
            return (
              <g key={b} data-block={b}>
                <Row
                  y={top}
                  label={`block ${b} · payload`}
                  bits={rawBits.slice(b * 64, (b + 1) * 64)}
                  tone="raw"
                />
                <Row
                  y={top + CELL + ROW_GAP}
                  label="on the line"
                  bits={lineBits.slice(b * 64, (b + 1) * 64)}
                  sync={block.sync}
                  marks={local(flipped)}
                  tone="line"
                />
                <Row
                  y={top + 2 * (CELL + ROW_GAP)}
                  label="descrambled"
                  bits={received.bits.slice(b * 64, (b + 1) * 64)}
                  marks={local(errors)}
                  tone="rx"
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="rounded-xl bg-muted p-3 text-sm">
          <p className="text-xs text-muted-foreground">Received octets</p>
          <p
            className={cn("mt-1 break-all font-mono", errors.size > 0 && "text-danger")}
            data-testid="pcs-received"
          >
            {source === "zeros"
              ? received.octets
                  .slice(0, octets.length)
                  .map((o) => o.toString(16).padStart(2, "0"))
                  .join(" ")
              : receivedText}
          </p>
          {flipped.size > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Wrong bits at {received.errors.slice(0, 9).join(", ")}
              {received.errors.length > 9 ? "…" : ""} — each flip shows up at n, n+39 and n+58.
            </p>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <Stat
            label="Longest run (payload → line)"
            value={`${longestRun(rawBits)} → ${longestRun(lineBits)}`}
            hint="CDR needs transitions"
          />
          <Stat
            label="Transition density"
            value={`${(transitionDensity(lineBits) * 100).toFixed(0)} %`}
            hint={`payload: ${(transitionDensity(rawBits) * 100).toFixed(0)} %`}
          />
          <Stat label="Line errors" value={<span data-testid="pcs-flipped">{flipped.size}</span>} />
          <Stat
            label="Errors after descrambler"
            value={<span data-testid="pcs-errors">{errors.size}</span>}
            tone={errors.size > 0 ? "danger" : "success"}
            hint={flipped.size > 0 ? `× ${(errors.size / flipped.size).toFixed(1)}` : undefined}
          />
        </dl>
      </div>
    </InteractiveFigure>
  );
}
