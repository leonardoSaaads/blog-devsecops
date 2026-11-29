"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/hooks/use-theme";
import {
  PAM4_PENALTY_DB,
  bitErrorRate,
  eyeOpening,
  eyeTraces,
  levels,
  symbolErrorRate,
  type LineCode,
} from "@/lib/simulations/pam4";
import { InteractiveFigure, RangeField, Stat, controlToggle } from "./interactive-figure";

const WIDTH = 560;
const HEIGHT = 300;

function formatRate(value: number) {
  if (value < 1e-15) return "< 10⁻¹⁵";
  return value.toExponential(1);
}

export function EyeDiagramLab() {
  const [code, setCode] = useState<LineCode>("pam4");
  const [sigma, setSigma] = useState(0.04);
  const [jitter, setJitter] = useState(0.04);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();

  const traces = useMemo(
    () => eyeTraces({ code, sigma, jitterUi: jitter, traces: 220 }),
    [code, sigma, jitter],
  );
  const opening = eyeOpening(code, sigma);
  const ser = symbolErrorRate(code, sigma);
  const ber = bitErrorRate(code, sigma);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--accent").trim();
    const signal = styles.getPropertyValue("--signal").trim();
    const border = styles.getPropertyValue("--border").trim();
    const muted = styles.getPropertyValue("--muted-foreground").trim();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, WIDTH, HEIGHT);

    const px = (t: number) => ((t + 0.5) / 2) * WIDTH;
    const py = (v: number) => HEIGHT / 2 - v * (HEIGHT * 0.38);

    // Unit-interval grid.
    context.strokeStyle = border;
    context.lineWidth = 1;
    for (const t of [-0.5, 0, 0.5, 1, 1.5]) {
      context.beginPath();
      context.moveTo(px(t), 0);
      context.lineTo(px(t), HEIGHT);
      context.stroke();
    }

    context.strokeStyle = accent;
    context.globalAlpha = 0.16;
    context.lineWidth = 1.2;
    for (const trace of traces) {
      context.beginPath();
      trace.points.forEach(([t, v], index) =>
        index === 0 ? context.moveTo(px(t), py(v)) : context.lineTo(px(t), py(v)),
      );
      context.stroke();
    }
    context.globalAlpha = 1;

    // Decision thresholds midway between levels.
    const lv = levels(code);
    context.setLineDash([5, 4]);
    context.strokeStyle = signal;
    context.lineWidth = 1.4;
    for (let k = 1; k < lv.length; k++) {
      const threshold = (lv[k]! + lv[k - 1]!) / 2;
      context.beginPath();
      context.moveTo(0, py(threshold));
      context.lineTo(WIDTH, py(threshold));
      context.stroke();
    }
    context.setLineDash([]);
    context.fillStyle = muted;
    context.font = "11px ui-monospace, monospace";
    context.fillText("1 UI", px(0) + 4, HEIGHT - 8);
    if (code === "pam4") {
      ["00", "01", "11", "10"].forEach((label, k) => context.fillText(label, 6, py(lv[k]!) + 4));
    } else {
      context.fillText("1", 6, py(1) + 4);
      context.fillText("0", 6, py(-1) + 4);
    }
  }, [traces, code, theme]);

  return (
    <InteractiveFigure
      title="Eye diagram: NRZ versus PAM4"
      description="Hundreds of 2-UI slices of a noisy signal folded on top of each other. PAM4 sends two bits per symbol (Gray-coded labels on the left) but, for the same swing, each of its three eyes is a third as tall."
      testId="eye-lab"
    >
      <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
        <canvas
          ref={canvasRef}
          style={{ width: "100%", maxWidth: WIDTH, aspectRatio: `${WIDTH} / ${HEIGHT}` }}
          className="mx-auto rounded-xl border border-border bg-background"
          role="img"
          aria-label={`${code === "nrz" ? "NRZ" : "PAM4"} eye with noise σ ${sigma} and jitter ${jitter} UI: vertical opening ${(Math.max(0, opening) * 100).toFixed(0)} %`}
        />
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Line code">
            {(["nrz", "pam4"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={code === value}
                className={controlToggle(code === value)}
                onClick={() => setCode(value)}
                data-testid={`eye-${value}`}
              >
                {value === "nrz" ? "NRZ (PAM2)" : "PAM4"}
              </button>
            ))}
          </div>
          <RangeField
            label="Noise σ (relative to peak amplitude)"
            value={sigma}
            min={0}
            max={0.15}
            step={0.005}
            onChange={setSigma}
            testId="eye-sigma"
          />
          <RangeField
            label="Timing jitter (RMS)"
            value={jitter}
            min={0}
            max={0.15}
            step={0.005}
            unit="UI"
            onChange={setJitter}
          />
          <dl className="grid grid-cols-2 gap-3">
            <Stat
              label="Eye opening (±3σ)"
              value={
                <span data-testid="eye-opening">
                  {opening > 0 ? `${(opening * 100).toFixed(0)} %` : "closed"}
                </span>
              }
              tone={opening > 0.3 ? "success" : opening > 0 ? "warning" : "danger"}
              hint="of the level spacing"
            />
            <Stat
              label="Bits per symbol"
              value={code === "nrz" ? "1" : "2"}
              hint={code === "pam4" ? "Gray: 00 01 11 10" : "0 / 1"}
            />
            <Stat label="Symbol error rate" value={formatRate(ser)} />
            <Stat
              label="Bit error rate"
              value={<span data-testid="eye-ber">{formatRate(ber)}</span>}
              hint={code === "pam4" ? `PAM4 penalty ${PAM4_PENALTY_DB.toFixed(2)} dB` : undefined}
            />
          </dl>
        </div>
      </div>
    </InteractiveFigure>
  );
}
