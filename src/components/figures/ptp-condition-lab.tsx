"use client";

import { Power, PowerOff } from "lucide-react";
import { useState } from "react";
import { berToQ, qToDb } from "@/lib/simulations/optics";
import {
  EXAMPLE_GREY_RECEIVER,
  HI_BER_10G,
  evaluatePtp,
  type Condition,
  type LinkBudget,
  type ReceiverSpec,
} from "@/lib/simulations/ptp";
import { cn } from "@/lib/utils";
import {
  InteractiveFigure,
  RangeField,
  Stat,
  controlButton,
  controlToggle,
} from "./interactive-figure";

type Kind = "grey" | "coherent";

/** Illustrative coherent receiver after a line pre-amplifier (power floor, not OSNR). */
const COHERENT_RECEIVER: ReceiverSpec = {
  losDbm: -30,
  sensitivityDbm: -20,
  referenceBer: 1e-12,
  overloadDbm: 3,
  lowAlarmDbm: -23,
  lowWarningDbm: -21,
  highWarningDbm: 1,
  highAlarmDbm: 3,
};

const CFEC_THRESHOLD = 1.25e-2;
const FEC_LIMIT_DBQ = qToDb(berToQ(CFEC_THRESHOLD));

const SEVERITY_TONE: Record<Condition["severity"], string> = {
  critical: "bg-danger text-white dark:text-slate-900",
  major: "bg-danger/15 text-danger",
  minor: "bg-warning/15 text-warning",
  warning: "bg-warning/15 text-warning",
};

function formatBer(ber: number | undefined) {
  if (ber === undefined) return "—";
  if (ber < 1e-15) return "< 10⁻¹⁵";
  return ber.toExponential(1);
}

function Lamp({
  label,
  state,
  detail,
}: {
  label: string;
  state: "up" | "down" | "warn";
  detail: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
      <span
        aria-hidden="true"
        className={cn(
          "size-3 shrink-0 rounded-full",
          state === "up" && "bg-success shadow-[0_0_8px_var(--success)]",
          state === "warn" && "bg-warning shadow-[0_0_8px_var(--warning)]",
          state === "down" && "bg-danger shadow-[0_0_8px_var(--danger)]",
        )}
      />
      <span className="min-w-0">
        <span className="block font-mono text-sm font-semibold">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
    </div>
  );
}

export function PtpConditionLab() {
  const [kind, setKind] = useState<Kind>("grey");
  const [txEnabled, setTxEnabled] = useState(true);
  const [txDbm, setTxDbm] = useState(-1);
  const [lengthKm, setLengthKm] = useState(10);
  const [connectors, setConnectors] = useState(4);
  const [extraLoss, setExtraLoss] = useState(0);
  const [coherentRx, setCoherentRx] = useState(-8);
  const [osnr, setOsnr] = useState(26);
  const [sd, setSd] = useState(8.5);
  const [sf, setSf] = useState(7.3);

  const receiver = kind === "grey" ? EXAMPLE_GREY_RECEIVER : COHERENT_RECEIVER;
  const link: LinkBudget =
    kind === "grey"
      ? {
          txDbm,
          lengthKm,
          attenuationDbPerKm: 0.35,
          connectors,
          connectorLossDb: 0.5,
          splices: Math.ceil(lengthKm / 2),
          spliceLossDb: 0.1,
          extraLossDb: extraLoss,
        }
      : {
          txDbm: coherentRx,
          lengthKm: 0,
          attenuationDbPerKm: 0,
          connectors: 0,
          connectorLossDb: 0,
          splices: 0,
          spliceLossDb: 0,
          extraLossDb: extraLoss,
        };
  const result = evaluatePtp({
    link,
    receiver,
    transmitterEnabled: txEnabled,
    coherent:
      kind === "coherent"
        ? {
            osnrDb: osnr,
            symbolRateGBd: 59.84375,
            modulation: "DP-16QAM",
            sdDbq: sd,
            sfDbq: Math.min(sf, sd),
            fecThresholdBer: CFEC_THRESHOLD,
          }
        : undefined,
  });

  const ptpWarn = result.conditions.some((c) => c.object === "PTP" && c.severity !== "critical");
  const ettpWarn = result.conditions.some((c) => c.object === "ETTP");
  const scale = { min: -35, max: 5 };
  const pct = (dbm: number) =>
    `${(((Math.min(scale.max, Math.max(scale.min, dbm)) - scale.min) / (scale.max - scale.min)) * 100).toFixed(2)}%`;
  const markers: Array<[string, number]> = [
    ["LOS", receiver.losDbm],
    ["low alarm", receiver.lowAlarmDbm],
    ["sensitivity", receiver.sensitivityDbm],
    ["overload", receiver.overloadDbm],
  ];

  return (
    <InteractiveFigure
      title="From photons to port state: what the PTP sees"
      description="Degrade the link and follow the conditions the PTP raises and how they reach the ETTP. Receiver values are illustrative (a 10 km grey optic; a 400ZR-class coherent receiver behind a pre-amplifier)."
      testId="ptp-lab"
      actions={
        <button
          type="button"
          className={controlButton}
          aria-pressed={!txEnabled}
          onClick={() => setTxEnabled((value) => !value)}
          data-testid="ptp-tx-toggle"
        >
          {txEnabled ? (
            <PowerOff className="size-4" aria-hidden="true" />
          ) : (
            <Power className="size-4" aria-hidden="true" />
          )}
          {txEnabled ? "Disable far-end laser" : "Enable far-end laser"}
        </button>
      }
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Port type">
        {(
          [
            ["grey", "Grey 10 km (IM-DD, no FEC)"],
            ["coherent", "Coherent DP-16QAM (CFEC)"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            className={controlToggle(kind === value)}
            onClick={() => setKind(value)}
            data-testid={`ptp-kind-${value}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row" data-testid="ptp-lamps">
        <Lamp label="XCVR" state="up" detail="present, powered" />
        <Lamp
          label="PTP"
          state={result.ptpOper === "down" ? "down" : ptpWarn ? "warn" : "up"}
          detail={`oper ${result.ptpOper}`}
        />
        <Lamp
          label="ETTP"
          state={result.ettpOper === "down" ? "down" : ettpWarn ? "warn" : "up"}
          detail={`oper ${result.ettpOper}`}
        />
        <Lamp
          label="LP → FP"
          state={result.ettpOper === "down" ? "down" : "up"}
          detail={result.ettpOper === "down" ? "services down" : "services carried"}
        />
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {kind === "grey" ? (
            <>
              <RangeField
                label="Launch power"
                value={txDbm}
                min={-8}
                max={2}
                step={0.1}
                unit="dBm"
                onChange={setTxDbm}
              />
              <RangeField
                label="Fiber length (G.652, 0.35 dB/km at 1310 nm)"
                value={lengthKm}
                min={0}
                max={40}
                step={0.5}
                unit="km"
                onChange={setLengthKm}
                testId="ptp-length"
              />
              <RangeField
                label="Mated connectors (0.5 dB each)"
                value={connectors}
                min={0}
                max={10}
                onChange={setConnectors}
              />
            </>
          ) : (
            <>
              <RangeField
                label="Received power (after pre-amplifier)"
                value={coherentRx}
                min={-25}
                max={2}
                step={0.5}
                unit="dBm"
                onChange={setCoherentRx}
              />
              <RangeField
                label="OSNR (0.1 nm)"
                value={osnr}
                min={14}
                max={32}
                step={0.25}
                unit="dB"
                onChange={setOsnr}
                testId="ptp-osnr"
              />
              <RangeField
                label="Pre-FEC SD threshold"
                value={sd}
                min={7}
                max={12}
                step={0.1}
                unit="dBQ"
                onChange={setSd}
              />
              <RangeField
                label="Pre-FEC SF threshold"
                value={sf}
                min={6}
                max={10}
                step={0.1}
                unit="dBQ"
                onChange={setSf}
              />
            </>
          )}
          <RangeField
            label="Extra loss (dirty connector, attenuator)"
            value={extraLoss}
            min={0}
            max={30}
            step={0.5}
            unit="dB"
            onChange={setExtraLoss}
            testId="ptp-extra-loss"
          />
        </div>

        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-xs text-muted-foreground">Received power on the receiver’s scale</p>
            <div className="relative mt-6 h-3 rounded-full bg-[linear-gradient(90deg,var(--danger),var(--warning)_45%,var(--success)_62%,var(--success)_88%,var(--danger))] opacity-80">
              {markers.map(([label, value], index) => (
                <span
                  key={label}
                  className="absolute top-0 h-3 w-px bg-foreground/70"
                  style={{ left: pct(value) }}
                >
                  {/* Alternate labels above and below the bar so close thresholds never overlap. */}
                  <span
                    className={cn(
                      "absolute -translate-x-1/2 whitespace-nowrap text-[0.65rem] text-muted-foreground",
                      index % 2 === 0 ? "-top-5" : "top-4",
                    )}
                  >
                    {label}
                  </span>
                </span>
              ))}
              {Number.isFinite(result.rxDbm) && (
                <span
                  className="absolute -top-1 size-5 -translate-x-1/2 rounded-full border-2 border-background bg-foreground shadow transition-[left] duration-300"
                  style={{ left: pct(result.rxDbm) }}
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="mt-5 flex justify-between font-mono text-[0.65rem] text-muted-foreground">
              <span>{scale.min} dBm</span>
              <span>{scale.max} dBm</span>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3">
            <Stat
              label="RX power"
              value={
                <span data-testid="ptp-rx">
                  {Number.isFinite(result.rxDbm) ? `${result.rxDbm.toFixed(1)} dBm` : "no light"}
                </span>
              }
              hint={
                kind === "grey" && Number.isFinite(result.marginDb)
                  ? `margin ${result.marginDb.toFixed(1)} dB to sensitivity`
                  : undefined
              }
            />
            <Stat
              label={kind === "grey" ? "BER at the PCS" : "Pre-FEC BER"}
              value={formatBer(result.ber)}
              hint={result.qDb === undefined ? undefined : `Q = ${result.qDb.toFixed(2)} dBQ`}
              tone={
                result.ber !== undefined && result.ber > (kind === "grey" ? 1e-11 : CFEC_THRESHOLD)
                  ? "danger"
                  : undefined
              }
            />
            <Stat
              label="Frames with bad FCS"
              value={
                result.frameErrorRate === 0
                  ? "≈ 0"
                  : `${(result.frameErrorRate * 100).toPrecision(2)} %`
              }
              hint="1518-octet frames"
            />
            <Stat
              label={kind === "grey" ? "PCS hi_ber at" : "FEC limit"}
              value={
                kind === "grey"
                  ? `BER ${HI_BER_10G.toExponential(1)}`
                  : `${FEC_LIMIT_DBQ.toFixed(2)} dBQ`
              }
              hint={kind === "grey" ? "16 bad sync headers / 125 µs" : "CFEC, BER 1.25·10⁻²"}
            />
          </dl>

          <ul className="space-y-1.5" aria-live="polite" data-testid="ptp-conditions">
            {result.conditions.length === 0 ? (
              <li className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
                No conditions raised: the signal is clean.
              </li>
            ) : (
              result.conditions.map((condition) => (
                <li
                  key={condition.id}
                  className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                >
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold uppercase",
                      SEVERITY_TONE[condition.severity],
                    )}
                  >
                    {condition.object}
                  </span>
                  <span>
                    <span
                      className="font-mono text-xs font-semibold"
                      data-testid="ptp-condition-id"
                    >
                      {condition.id}
                    </span>
                    <span className="block text-muted-foreground">{condition.text}</span>
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </InteractiveFigure>
  );
}
