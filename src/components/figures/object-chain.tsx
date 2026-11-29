"use client";

import { ArrowLeftRight, Pause, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { InteractiveFigure, controlButton, controlToggle } from "./interactive-figure";

interface ChainObject {
  id: string;
  short: string;
  name: string;
  part: 1 | 2 | 3;
  layer: string;
  role: string;
  itu: string;
  openconfig: string;
  tapi: string;
  example: string;
}

/*
 * Roles follow Ciena's SAOS 10 documentation (saos-labs F0, ciena.saos10 modules) and the
 * public Ciena YANG models; the mappings to ITU-T, OpenConfig and TAPI are the author's
 * reading of those models, discussed in the article text.
 */
export const CHAIN: readonly ChainObject[] = [
  {
    id: "xcvr",
    short: "XCVR",
    name: "Transceiver",
    part: 1,
    layer: "Equipment (pluggable)",
    role: "The field-replaceable module: identity, power state, lanes and the management memory map (SFF-8472/8636 or CMIS).",
    itu: "Equipment, not a transport function (G.805 models functions, not boxes)",
    openconfig: "component of type TRANSCEIVER (openconfig-platform-transceiver)",
    tapi: "Equipment model (holder / equipment)",
    example: "xcvr 1/1: type QSFPDD, vendor, part-number, power-state",
  },
  {
    id: "ptp",
    short: "PTP",
    name: "Physical Termination Point",
    part: 1,
    layer: "Physical signal (optical / electrical)",
    role: "Models the physical characteristics of the signal — lanes, wavelength, power, transmitter, FEC, pre-FEC SD/SF thresholds. Provisioned automatically; references its parent XCVR.",
    itu: "Physical-layer trail termination (ETY or OTSi side) and its access point",
    openconfig: "transceiver physical-channels; optical-channel component",
    tapi: "NEP/CEP with layer PHOTONIC_MEDIA or DSR",
    example: "ptp 1/1: parent-id 1/1, transmitter enabled, pre-fec-sd-dbq / pre-fec-sf-dbq",
  },
  {
    id: "ettp",
    short: "ETTP",
    name: "Ethernet Trail Termination Point",
    part: 1,
    layer: "Ethernet MAC termination",
    role: "Abstracts the physical components and terminates the Ethernet trail: frame delineation, FCS check, size limits, speed and MAC counters.",
    itu: "ETY/ETH adaptation + ETH trail termination (G.8010, G.8021)",
    openconfig: "interface with ethernet config and counters (type ettp in SAOS 10)",
    tapi: "CEP with layer ETH",
    example: "interface 1: type ettp, speed, ptp binding, in-crc-errors",
  },
  {
    id: "lp",
    short: "LP",
    name: "Logical port",
    part: 2,
    layer: "Service-facing port",
    role: "The port abstraction used by services, bound to one ETTP (or several, for aggregation): MTU, accepted TPIDs, CoS policy.",
    itu: "Grouping of ETH flow points on an access point",
    openconfig: "— (ciena-mef-logical-port)",
    tapi: "Service Interface Point (SIP)",
    example: "logical-port 1: binding 1, mtu 9216, outer-tpid tpid-8100",
  },
  {
    id: "classifier",
    short: "CLS",
    name: "Classifier",
    part: 2,
    layer: "Frame selection",
    role: "Reusable match criteria such as a VLAN ID, a TPID or a PCP value. Inert until a flow point references it.",
    itu: "Selection of the ETH flow (ETH_FP)",
    openconfig: "— (ciena-mef-classifier)",
    tapi: "Part of the connectivity-service end point",
    example: "classifier VLAN-601: vtag-stack vlan-id 601",
  },
  {
    id: "fp",
    short: "FP",
    name: "Flow point",
    part: 3,
    layer: "Flow attachment",
    role: "Applies classifiers on a logical port and connects matching frames to a forwarding domain, with optional ingress/egress L2 transforms.",
    itu: "ETH flow point (G.8010); MEF 40 UNI/EVC managed objects",
    openconfig: "— (ciena-mef-fp)",
    tapi: "Connection End Point (ETH)",
    example: "fps fp FP-601 fd-name FD-601 logical-port 1",
  },
  {
    id: "fd",
    short: "FD",
    name: "Forwarding domain",
    part: 3,
    layer: "Layer 2 forwarding context",
    role: "The switching context of a VLAN or VPLS: learning, flooding scope, the underlay of an IP interface.",
    itu: "ETH flow domain (G.8010); ForwardingDomain (ONF TR-512)",
    openconfig: "— (ciena-mef-fd); network-instance in OpenConfig",
    tapi: "Node / connectivity service",
    example: "fds fd FD-601 mode vlan vlan-id 601",
  },
];

const STEP_MS = 900;

export function ObjectChain() {
  const [manual, setManual] = useState("ptp");
  const [direction, setDirection] = useState<"ingress" | "egress">("ingress");
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(0);
  const order = useMemo(
    () => (direction === "ingress" ? CHAIN : [...CHAIN].reverse()),
    [direction],
  );
  const last = order.length - 1;
  const running = playing && cursor < last;
  const selected = playing ? order[Math.min(cursor, last)]!.id : manual;
  const current = CHAIN.find((item) => item.id === selected) ?? CHAIN[1]!;

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(
      () => setCursor((value) => Math.min(value + 1, last)),
      STEP_MS,
    );
    return () => window.clearInterval(timer);
  }, [running, last]);

  const choose = (id: string) => {
    setPlaying(false);
    setManual(id);
  };

  const play = () => {
    if (running) {
      choose(selected);
      return;
    }
    setCursor(0);
    setPlaying(true);
  };

  const activeIndex = CHAIN.findIndex((item) => item.id === selected);

  return (
    <InteractiveFigure
      title="The managed-object chain, from light to VLAN"
      description="Each object terminates or adapts one layer of the information. Click an object, or play a frame through the chain in either direction; colors mark the part of the series that covers it. The ITU-T, OpenConfig and TAPI columns are close correspondences, not formal equivalences."
      testId="object-chain"
      actions={
        <>
          <button
            type="button"
            className={controlButton}
            onClick={() => {
              choose(selected);
              setDirection((value) => (value === "ingress" ? "egress" : "ingress"));
            }}
            aria-label={`Direction: ${direction}. Switch direction`}
          >
            <ArrowLeftRight className="size-4" aria-hidden="true" />
            {direction === "ingress" ? "Ingress (rx)" : "Egress (tx)"}
          </button>
          <button type="button" className={controlButton} onClick={play} aria-pressed={running}>
            {running ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            {running ? "Pause" : "Play frame"}
          </button>
        </>
      }
    >
      <ol className="relative grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" role="list">
        {CHAIN.map((item, index) => {
          const isActive = item.id === selected;
          return (
            <li key={item.id} className="relative">
              <button
                type="button"
                onClick={() => choose(item.id)}
                aria-pressed={isActive}
                data-testid={`chain-${item.id}`}
                className={cn(
                  "group relative flex h-full w-full flex-col items-start rounded-xl border-2 px-3 py-2.5 text-left transition",
                  isActive
                    ? "border-accent bg-accent-soft shadow-md"
                    : "border-border bg-background hover:border-accent/60",
                )}
              >
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px font-mono text-[0.65rem] font-semibold",
                    item.part === 1 && "bg-accent text-accent-foreground",
                    item.part === 2 && "bg-signal text-white dark:text-slate-900",
                    item.part === 3 && "bg-success text-white dark:text-slate-900",
                  )}
                >
                  Part {["I", "II", "III"][item.part - 1]}
                </span>
                <span className="mt-1.5 font-mono text-lg font-bold tracking-tight">
                  {item.short}
                </span>
                <span className="text-xs leading-snug text-muted-foreground">{item.name}</span>
                {/* the "frame" travelling through the chain */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute right-2 top-2 size-2.5 rounded-full bg-signal shadow-[0_0_10px_var(--signal)] transition-opacity",
                    isActive ? "opacity-100 motion-safe:animate-pulse" : "opacity-0",
                  )}
                />
              </button>
              {index < CHAIN.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -right-2 top-1/2 z-10 hidden h-0.5 w-2 lg:block",
                    index < activeIndex ? "bg-accent" : "bg-border",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>

      <div
        className="mt-5 grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
        aria-live="polite"
      >
        <div className="rounded-xl bg-muted p-4">
          <p className="text-xs text-muted-foreground">{current.layer}</p>
          <p className="mt-0.5 font-serif text-lg font-semibold">
            {current.name}{" "}
            <span className="font-mono text-sm text-accent-strong">({current.short})</span>
          </p>
          <p className="mt-2 text-sm leading-relaxed" data-testid="chain-role">
            {current.role}
          </p>
          <p className="mt-3 rounded-lg border border-border bg-background px-3 py-2 font-mono text-xs text-muted-foreground">
            {current.example}
          </p>
        </div>
        <dl className="grid gap-2 text-sm">
          {(
            [
              ["ITU-T architecture", current.itu],
              ["OpenConfig", current.openconfig],
              ["ONF / LF TAPI", current.tapi],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 leading-snug">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Jump to part">
        {[1, 2, 3].map((part) => (
          <button
            key={part}
            type="button"
            className={controlToggle(current.part === part, "text-xs")}
            onClick={() => choose(CHAIN.find((item) => item.part === part)!.id)}
          >
            Part {["I", "II", "III"][part - 1]}
          </button>
        ))}
      </div>
    </InteractiveFigure>
  );
}
