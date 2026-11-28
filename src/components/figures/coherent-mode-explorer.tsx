"use client";

import { useId, useState } from "react";
import {
  COHERENT_MODES,
  flexSlotGHz,
  lineRateGbps,
  occupiedBandwidthGHz,
  overheadPercent,
  raisedCosine,
  requiredOsnrDb,
} from "@/lib/simulations/coherent";
import { berToQ, qToDb } from "@/lib/simulations/optics";
import { linearScale, polyline } from "./chart-utils";
import { InteractiveFigure, RangeField, Stat, controlToggle } from "./interactive-figure";

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { left: 16, right: 16, top: 18, bottom: 34 };

const fmt = (value: number, digits = 1) =>
  value.toLocaleString("en-US", { maximumFractionDigits: digits });

export function CoherentModeExplorer() {
  const [modeId, setModeId] = useState("400zr");
  const [rollOff, setRollOff] = useState(0.1);
  // SVG references need a plain identifier (no characters CSS would have to escape).
  const gradientId = `cme${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const mode = COHERENT_MODES.find((item) => item.id === modeId) ?? COHERENT_MODES[0]!;

  const bandwidth = occupiedBandwidthGHz(mode.symbolRateGBd, rollOff);
  const slot = flexSlotGHz(bandwidth);
  const span = Math.max(1.6 * slot, 120);
  const x = linearScale([-span, span], [PAD.left, WIDTH - PAD.right]);
  const y = linearScale([0, 1.15], [HEIGHT - PAD.bottom, PAD.top]);
  const samples = Array.from({ length: 401 }, (_, k) => -span + (2 * span * k) / 400);
  const shape = (center: number) =>
    samples.map(
      (f) => [x(f), y(raisedCosine(f - center, mode.symbolRateGBd, rollOff))] as [number, number],
    );
  const area = (center: number) =>
    `${polyline(shape(center))} L${x(span)},${y(0)} L${x(-span)},${y(0)} Z`;
  const gridTicks = Array.from(
    { length: Math.floor(span / 12.5) * 2 + 1 },
    (_, k) => (k - Math.floor(span / 12.5)) * 12.5,
  );
  const thresholdDbq = qToDb(berToQ(mode.preFecBerThreshold));
  const osnr = requiredOsnrDb(mode);

  return (
    <InteractiveFigure
      title="Coherent pluggable modes on the flex grid"
      description="Pick a mode and a pulse-shaping roll-off. The spectrum is a raised cosine of width Rs·(1 + β); the dashed box is the smallest ITU-T G.694.1 slot (a multiple of 12.5 GHz) that holds it, repeated for the neighboring channels."
      testId="coherent-explorer"
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Coherent mode">
        {COHERENT_MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === modeId}
            className={controlToggle(item.id === modeId, "text-xs")}
            onClick={() => setModeId(item.id)}
            data-testid={`mode-${item.id}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-background">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block h-auto w-full"
          role="img"
          aria-label={`${mode.label} spectrum: ${fmt(bandwidth)} GHz occupied, ${slot} GHz slot`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          {gridTicks.map((tick) => (
            <line
              key={tick}
              x1={x(tick)}
              x2={x(tick)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="var(--border)"
              strokeWidth={tick % 50 === 0 ? 1 : 0.5}
              strokeDasharray={tick % 50 === 0 ? undefined : "2 3"}
            />
          ))}
          {[-slot, slot].map((center) => (
            <path key={center} d={area(center)} fill="var(--muted-foreground)" opacity={0.12} />
          ))}
          <path d={area(0)} fill={`url(#${gradientId})`} />
          <path d={polyline(shape(0))} fill="none" stroke="var(--accent)" strokeWidth={2} />
          {[-slot, 0, slot].map((center) => (
            <rect
              key={center}
              x={x(center - slot / 2)}
              y={PAD.top - 6}
              width={x(slot / 2) - x(-slot / 2)}
              height={HEIGHT - PAD.bottom - PAD.top + 6}
              fill="none"
              stroke={center === 0 ? "var(--signal)" : "var(--border)"}
              strokeWidth={center === 0 ? 1.5 : 1}
              strokeDasharray="5 4"
            />
          ))}
          <line x1={x(-span)} x2={x(span)} y1={y(0)} y2={y(0)} stroke="var(--muted-foreground)" />
          {gridTicks
            .filter((tick) => tick % 50 === 0)
            .map((tick) => (
              <text
                key={tick}
                x={x(tick)}
                y={HEIGHT - 12}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {tick > 0 ? `+${tick}` : tick}
              </text>
            ))}
          <text
            x={WIDTH - PAD.right - 4}
            y={PAD.top + 6}
            textAnchor="end"
            className="fill-muted-foreground text-[11px]"
          >
            GHz from the channel center
          </text>
          <text
            x={x(0)}
            y={PAD.top + 4}
            textAnchor="middle"
            className="fill-[var(--signal)] text-[11px] font-semibold"
          >
            {slot} GHz slot
          </text>
        </svg>
      </div>

      <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,15rem)_1fr]">
        <div className="space-y-3">
          <RangeField
            label="Roll-off β"
            value={rollOff}
            min={0.01}
            max={0.3}
            step={0.01}
            onChange={setRollOff}
            testId="mode-rolloff"
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">{mode.spec}.</span> {mode.application}.
            Client: {mode.client}.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat
            label="Symbol rate"
            value={<span data-testid="mode-baud">{fmt(mode.symbolRateGBd, 3)} GBd</span>}
            hint={mode.symbolRateBasis === "specified" ? "as specified" : "derived (same overhead)"}
          />
          <Stat
            label="Modulation"
            value={mode.modulation}
            hint={`${2 * { "DP-QPSK": 2, "DP-8QAM": 3, "DP-16QAM": 4 }[mode.modulation]} bits per symbol`}
          />
          <Stat
            label="Line rate"
            value={`${fmt(lineRateGbps(mode), 2)} Gb/s`}
            hint={`overhead ≈ ${fmt(overheadPercent(mode))} %`}
          />
          <Stat
            label="Occupied / slot"
            value={
              <span data-testid="mode-slot">
                {fmt(bandwidth)} / {slot} GHz
              </span>
            }
            hint={`${fmt(mode.clientGbps / slot, 2)} b/s/Hz net`}
          />
          <Stat
            label="FEC threshold"
            value={mode.preFecBerThreshold.toExponential(2)}
            hint={`${mode.fec} · Q ≈ ${fmt(thresholdDbq, 2)} dBQ`}
          />
          <Stat
            label="OSNR at threshold"
            value={osnr === undefined ? "—" : `${fmt(osnr)} dB`}
            hint={
              osnr === undefined
                ? "no closed form for 8QAM"
                : "theory, AWGN; add implementation penalty"
            }
          />
        </dl>
      </div>
    </InteractiveFigure>
  );
}
