"use client";

import { useState } from "react";
import {
  DDM_ENCODING,
  DDM_QUANTITIES,
  EXAMPLE_THRESHOLDS,
  classify,
  dbmToMw,
  decodeReading,
  encodeReading,
  mwToDbm,
  toHex,
  type DdmQuantity,
  type ThresholdState,
} from "@/lib/simulations/ddm";
import { cn } from "@/lib/utils";
import { InteractiveFigure, RangeField, controlToggle } from "./interactive-figure";

interface Inputs {
  temperature: number;
  vcc: number;
  bias: number;
  txDbm: number;
  rxDbm: number;
}

const PRESETS: Record<string, { label: string; note: string; inputs: Inputs }> = {
  healthy: {
    label: "Healthy",
    note: "Everything inside the warning window: the module reports normal.",
    inputs: { temperature: 38, vcc: 3.3, bias: 36, txDbm: -1.5, rxDbm: -6.2 },
  },
  aging: {
    label: "Aging laser",
    note: "The automatic power control holds TX power by pushing more bias current: rising bias at constant power is the classic end-of-life signature.",
    inputs: { temperature: 41, vcc: 3.3, bias: 79, txDbm: -2.1, rxDbm: -6.8 },
  },
  dirty: {
    label: "Dirty connector",
    note: "The far end transmits normally, but a contaminated ferrule adds loss: only RX power drops.",
    inputs: { temperature: 37, vcc: 3.31, bias: 35, txDbm: -1.4, rxDbm: -16.6 },
  },
  hot: {
    label: "Hot cage",
    note: "Poor airflow in the host cage: temperature crosses the warning threshold before anything else.",
    inputs: { temperature: 72.5, vcc: 3.29, bias: 44, txDbm: -1.9, rxDbm: -6.4 },
  },
};

const COLORS: Record<DdmQuantity, string> = {
  temperature: "bg-orange-500/15 border-orange-500/50",
  vcc: "bg-violet-500/15 border-violet-500/50",
  bias: "bg-sky-500/15 border-sky-500/50",
  txPower: "bg-emerald-500/15 border-emerald-500/50",
  rxPower: "bg-rose-500/15 border-rose-500/50",
};

const STATE_LABEL: Record<ThresholdState, string> = {
  "high-alarm": "high alarm",
  "high-warning": "high warning",
  normal: "normal",
  "low-warning": "low warning",
  "low-alarm": "low alarm",
};

function stateTone(state: ThresholdState) {
  if (state.endsWith("alarm")) return "bg-danger/15 text-danger";
  if (state.endsWith("warning")) return "bg-warning/15 text-warning";
  return "bg-success/15 text-success";
}

function formatValue(quantity: DdmQuantity, value: number): string {
  switch (quantity) {
    case "temperature":
      return `${value.toFixed(2)} °C`;
    case "vcc":
      return `${value.toFixed(4)} V`;
    case "bias":
      return `${value.toFixed(3)} mA`;
    default:
      return `${(value * 1000).toFixed(1)} µW (${mwToDbm(value).toFixed(2)} dBm)`;
  }
}

export function DdmRegisterLab() {
  const [inputs, setInputs] = useState<Inputs>(PRESETS.healthy!.inputs);
  const [preset, setPreset] = useState<string | null>("healthy");
  const set = (key: keyof Inputs) => (value: number) => {
    setPreset(null);
    setInputs((current) => ({ ...current, [key]: value }));
  };

  const bytes = encodeReading({
    temperature: inputs.temperature,
    vcc: inputs.vcc,
    bias: inputs.bias,
    txPower: dbmToMw(inputs.txDbm),
    rxPower: dbmToMw(inputs.rxDbm),
  });
  const decoded = decodeReading(bytes);

  return (
    <InteractiveFigure
      title="Inside the DDM registers of an SFP (SFF-8472, page A2h)"
      description="Move the physical quantities and watch the ten bytes the host reads over I²C. Values are quantized by the LSB of each field; thresholds are an illustrative vendor table (real ones are factory-programmed in bytes 0–39)."
      testId="ddm-lab"
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario">
        {Object.entries(PRESETS).map(([id, item]) => (
          <button
            key={id}
            type="button"
            aria-pressed={preset === id}
            className={controlToggle(preset === id)}
            onClick={() => {
              setPreset(id);
              setInputs(item.inputs);
            }}
            data-testid={`ddm-preset-${id}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {preset && <p className="mt-2 text-sm text-muted-foreground">{PRESETS[preset]!.note}</p>}

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <RangeField
            label="Temperature"
            value={inputs.temperature}
            min={-20}
            max={90}
            step={0.5}
            unit="°C"
            onChange={set("temperature")}
            testId="ddm-temperature"
          />
          <RangeField
            label="Supply voltage (Vcc)"
            value={inputs.vcc}
            min={2.9}
            max={3.7}
            step={0.01}
            unit="V"
            onChange={set("vcc")}
          />
          <RangeField
            label="TX bias current"
            value={inputs.bias}
            min={0}
            max={100}
            step={0.5}
            unit="mA"
            onChange={set("bias")}
          />
          <RangeField
            label="TX output power"
            value={inputs.txDbm}
            min={-12}
            max={4}
            step={0.1}
            unit="dBm"
            onChange={set("txDbm")}
          />
          <RangeField
            label="RX input power"
            value={inputs.rxDbm}
            min={-30}
            max={3}
            step={0.1}
            unit="dBm"
            onChange={set("rxDbm")}
            testId="ddm-rx"
          />
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Page A2h, bytes 96–105 (big-endian)
            </p>
            <ol className="mt-2 grid grid-cols-5 gap-1.5 sm:grid-cols-10" data-testid="ddm-bytes">
              {bytes.map((byte, index) => {
                const quantity = DDM_QUANTITIES[Math.floor(index / 2)]!;
                return (
                  <li
                    key={index}
                    className={cn("rounded-lg border px-1 py-1.5 text-center", COLORS[quantity])}
                    title={`${DDM_ENCODING[quantity].label}, ${index % 2 === 0 ? "MSB" : "LSB"}`}
                  >
                    <span className="block font-mono text-[0.6rem] text-muted-foreground">
                      {96 + index}
                    </span>
                    <span className="font-mono text-sm font-semibold">{toHex(byte)}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">Field</th>
                  <th className="py-1.5 pr-2 font-medium">Raw</th>
                  <th className="py-1.5 pr-2 font-medium">Decoded</th>
                  <th className="py-1.5 font-medium">State</th>
                </tr>
              </thead>
              <tbody>
                {DDM_QUANTITIES.map((quantity, index) => {
                  const encoding = DDM_ENCODING[quantity];
                  const word = (bytes[2 * index]! << 8) | bytes[2 * index + 1]!;
                  const state = classify(decoded[quantity], EXAMPLE_THRESHOLDS[quantity]);
                  return (
                    <tr key={quantity} className="border-b border-border/60 align-top">
                      <td className="py-1.5 pr-2">
                        <span className="font-medium">{encoding.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {encoding.signed ? "s16" : "u16"} ×{" "}
                          {quantity === "temperature"
                            ? "1/256 °C"
                            : quantity === "vcc"
                              ? "100 µV"
                              : quantity === "bias"
                                ? "2 µA"
                                : "0.1 µW"}
                        </span>
                      </td>
                      <td className="py-1.5 pr-2 font-mono text-xs">
                        0x{word.toString(16).toUpperCase().padStart(4, "0")}
                      </td>
                      <td
                        className="py-1.5 pr-2 font-mono text-xs tabular-nums"
                        data-testid={`ddm-value-${quantity}`}
                      >
                        {formatValue(quantity, decoded[quantity])}
                      </td>
                      <td className="py-1.5">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-medium",
                            stateTone(state),
                          )}
                          data-testid={`ddm-state-${quantity}`}
                        >
                          {STATE_LABEL[state]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Power in dBm = 10·log₁₀(P / 1 mW). The register stores linear power with a 0.1 µW LSB,
            so its resolution in dB coarsens as power falls: near 1 mW one LSB is 0.0004 dB, while
            the floor (one LSB) is −40 dBm and the next step is 3 dB above it.
          </p>
        </div>
      </div>
    </InteractiveFigure>
  );
}
