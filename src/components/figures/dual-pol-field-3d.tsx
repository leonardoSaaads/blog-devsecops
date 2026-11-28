"use client";

import { Eye, LoaderCircle, Pause, Play, Waves, Box } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { BufferGeometry, Material, Object3D } from "three";
import { useInView } from "@/hooks/use-in-view";
import {
  bitsPerDualPolSymbol,
  fieldTrace,
  type FieldModulation,
  type FieldTrace,
} from "@/lib/simulations/field";
import { constellation } from "@/lib/simulations/optics";
import {
  InteractiveFigure,
  RangeField,
  Stat,
  controlButton,
  controlToggle,
} from "./interactive-figure";

type View = "perspective" | "side" | "end";

interface SceneHandle {
  setTrace: (trace: FieldTrace, modulation: FieldModulation) => void;
  setView: (view: View) => void;
  setPlaying: (value: boolean) => void;
  setRunning: (value: boolean) => void;
  dispose: () => void;
}

const SYMBOLS = 24;
const SPS = 16;
const UNIT_T = 0.5; // scene units per symbol period
const AMP = 0.9; // scene units per field unit
const LANE = 1.5; // vertical offset of each polarization lane
const X0 = -((SYMBOLS - 1) * UNIT_T) / 2;

const CAMERA: Record<View, [number, number, number]> = {
  perspective: [9, 5.5, 13],
  side: [0, 0, 15],
  end: [15, 0, 0.0001],
};

async function createScene(host: HTMLElement, reducedMotion: boolean): Promise<SceneHandle> {
  const THREE = await import("three");
  const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.className = "block h-full w-full";
  renderer.domElement.style.touchAction = "pan-y";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(...CAMERA.perspective);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;

  const disposables: Array<BufferGeometry | Material> = [];
  const track = <T extends BufferGeometry | Material>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Static frame: time axes and the end planes where the constellation appears.
  const axisMaterial = track(
    new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.7 }),
  );
  const planeMaterial = track(
    new THREE.MeshBasicMaterial({
      color: 0x1e3a5f,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const xEnd = -X0 + 0.6;
  for (const lane of [LANE, -LANE]) {
    const axis = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(X0 - 0.4, lane, 0),
      new THREE.Vector3(xEnd, lane, 0),
    ]);
    scene.add(new THREE.Line(track(axis), axisMaterial));
    const plane = new THREE.Mesh(track(new THREE.PlaneGeometry(2.2, 2.2)), planeMaterial);
    plane.rotation.y = Math.PI / 2;
    plane.position.set(xEnd, lane, 0);
    scene.add(plane);
  }

  let dynamic: Object3D[] = [];
  let dynamicDisposables: Array<BufferGeometry | Material> = [];
  const heads: Array<{ mesh: Object3D; points: Array<[number, number, number]> }> = [];
  const colors = { x: 0x38bdf8, y: 0xfbbf24 };

  const setTrace = (trace: FieldTrace, modulation: FieldModulation) => {
    dynamic.forEach((object) => scene.remove(object));
    dynamicDisposables.forEach((item) => item.dispose());
    dynamic = [];
    dynamicDisposables = [];
    heads.length = 0;
    const own = <T extends BufferGeometry | Material>(item: T): T => {
      dynamicDisposables.push(item);
      return item;
    };
    const markerGeometry = own(new THREE.SphereGeometry(0.055, 12, 12));
    const idealGeometry = own(new THREE.SphereGeometry(0.045, 10, 10));
    const idealMaterial = own(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    (["x", "y"] as const).forEach((pol, laneIndex) => {
      const lane = laneIndex === 0 ? LANE : -LANE;
      const data = trace[pol];
      const points = trace.t.map(
        (t, n) =>
          [X0 + t * UNIT_T, lane + data.i[n]! * AMP, data.q[n]! * AMP] as [number, number, number],
      );
      const line = new THREE.Line(
        own(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...p)))),
        own(new THREE.LineBasicMaterial({ color: colors[pol] })),
      );
      const markerMaterial = own(new THREE.MeshBasicMaterial({ color: colors[pol] }));
      const markers = new THREE.Group();
      for (let k = 0; k < data.symbols.length; k++) {
        const p = points[k * trace.samplesPerSymbol]!;
        const marker = new THREE.Mesh(markerGeometry, markerMaterial);
        marker.position.set(...p);
        markers.add(marker);
      }
      // Ideal constellation on the end plane.
      const ideal = new THREE.Group();
      for (const point of constellation(modulation)) {
        const dot = new THREE.Mesh(idealGeometry, idealMaterial);
        dot.position.set(xEnd + 0.01, lane + point.i * AMP, point.q * AMP);
        ideal.add(dot);
      }
      const head = new THREE.Mesh(
        own(new THREE.SphereGeometry(0.11, 16, 16)),
        own(new THREE.MeshBasicMaterial({ color: 0xffffff })),
      );
      head.position.set(...points[0]!);
      heads.push({ mesh: head, points });
      for (const object of [line, markers, ideal, head]) {
        scene.add(object);
        dynamic.push(object);
      }
    });
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  let playing = !reducedMotion;
  let cursor = 0;
  let tween: { from: [number, number, number]; to: [number, number, number]; t: number } | null =
    null;
  const timer = new THREE.Timer();
  const loop = (timestamp: number) => {
    timer.update(timestamp);
    // The first frame can arrive with a slightly negative delta (rAF timestamp earlier than
    // the Timer's creation): clamp it so indices and interpolations stay in range.
    const delta = Math.min(Math.max(timer.getDelta(), 0), 0.1);
    if (tween) {
      tween.t = Math.min(1, tween.t + delta / 0.8);
      const e = 1 - (1 - tween.t) ** 3;
      camera.position.set(
        tween.from[0] + (tween.to[0] - tween.from[0]) * e,
        tween.from[1] + (tween.to[1] - tween.from[1]) * e,
        tween.from[2] + (tween.to[2] - tween.from[2]) * e,
      );
      if (tween.t >= 1) tween = null;
    }
    if (playing && heads.length) {
      const length = heads[0]!.points.length;
      cursor = (((cursor + delta * SPS * 2.2) % length) + length) % length;
    }
    for (const head of heads) head.mesh.position.set(...head.points[Math.floor(cursor)]!);
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(loop);

  return {
    setTrace,
    setView: (view) => {
      const to = CAMERA[view];
      if (reducedMotion) camera.position.set(...to);
      else tween = { from: [camera.position.x, camera.position.y, camera.position.z], to, t: 0 };
      controls.target.set(0, 0, 0);
    },
    setPlaying: (value) => {
      playing = value;
    },
    setRunning: (value) => renderer.setAnimationLoop(value ? loop : null),
    dispose: () => {
      renderer.setAnimationLoop(null);
      timer.dispose();
      observer.disconnect();
      controls.dispose();
      dynamicDisposables.forEach((item) => item.dispose());
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export function DualPolField3D() {
  const [modulation, setModulation] = useState<FieldModulation>("QPSK");
  const [rollOff, setRollOff] = useState(0.2);
  const [noise, setNoise] = useState(0);
  const [view, setView] = useState<View>("perspective");
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState<"pending" | "ready" | "error">("pending");
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const inView = useInView(containerRef);

  const trace = useMemo(
    () =>
      fieldTrace({
        modulation,
        symbols: SYMBOLS,
        samplesPerSymbol: SPS,
        rollOff,
        noiseSigma: noise,
      }),
    [modulation, rollOff, noise],
  );
  const latest = useRef({ trace, modulation });
  useEffect(() => {
    latest.current = { trace, modulation };
    handleRef.current?.setTrace(trace, modulation);
  }, [trace, modulation]);

  useEffect(() => {
    const host = hostRef.current;
    if (!inView || !host || handleRef.current) return;
    let cancelled = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    createScene(host, reducedMotion)
      .then((handle) => {
        if (cancelled) {
          handle.dispose();
          return;
        }
        handleRef.current = handle;
        handle.setTrace(latest.current.trace, latest.current.modulation);
        if (reducedMotion) setPlaying(false);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [inView]);

  useEffect(() => {
    handleRef.current?.setRunning(inView);
  }, [inView]);

  useEffect(
    () => () => {
      handleRef.current?.dispose();
      handleRef.current = null;
    },
    [],
  );

  const chooseView = (value: View) => {
    setView(value);
    handleRef.current?.setView(value);
  };

  return (
    <InteractiveFigure
      title="The optical field of a dual-polarization signal in 3D"
      description="Time runs left to right; each polarization (X in blue, Y in amber) is a ribbon whose height is the in-phase component I and whose depth is the quadrature Q. Seen from the side it is a waveform; seen down the time axis, the sampled points collapse onto the constellation."
      testId="field-3d"
      actions={
        <button
          type="button"
          className={controlButton}
          aria-pressed={playing}
          onClick={() => {
            const next = !playing;
            setPlaying(next);
            handleRef.current?.setPlaying(next);
          }}
        >
          {playing ? (
            <Pause className="size-4" aria-hidden="true" />
          ) : (
            <Play className="size-4" aria-hidden="true" />
          )}
          {playing ? "Pause" : "Play"}
        </button>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div
          ref={containerRef}
          className="relative aspect-[16/10] overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_center,#13203d,#050912)]"
        >
          <div ref={hostRef} className="absolute inset-0" data-testid="field-canvas" />
          {status !== "ready" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-300">
              {status === "error" ? (
                <p>
                  WebGL is unavailable in this browser. The constellation viewer in the DWDM article
                  shows the end view of this figure.
                </p>
              ) : (
                <p className="inline-flex items-center gap-2">
                  <LoaderCircle
                    className={inView ? "size-4 animate-spin" : "size-4"}
                    aria-hidden="true"
                  />{" "}
                  loading 3D field…
                </p>
              )}
            </div>
          )}
          <p
            className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-200"
            aria-hidden="true"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-sky-400" /> X polarization
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-amber-400" /> Y polarization
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-slate-200" /> ideal points
            </span>
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Camera">
            {(
              [
                ["perspective", "3D", Box],
                ["side", "Waveform", Waves],
                ["end", "Constellation", Eye],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                className={controlToggle(view === value, "text-xs")}
                onClick={() => chooseView(value)}
                data-testid={`field-view-${value}`}
              >
                <Icon className="size-3.5" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Modulation">
            {(["QPSK", "16QAM"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={modulation === value}
                className={controlToggle(modulation === value)}
                onClick={() => setModulation(value)}
                data-testid={`field-${value}`}
              >
                DP-{value}
              </button>
            ))}
          </div>
          <RangeField
            label="Roll-off β"
            value={rollOff}
            min={0.05}
            max={1}
            step={0.05}
            onChange={setRollOff}
          />
          <RangeField
            label="Noise σ"
            value={noise}
            min={0}
            max={0.15}
            step={0.01}
            onChange={setNoise}
            testId="field-noise"
          />
          <dl className="grid grid-cols-2 gap-2">
            <Stat
              label="Bits per symbol"
              value={bitsPerDualPolSymbol(modulation)}
              hint="both polarizations"
            />
            <Stat label="Dimensions" value="4" hint="I and Q on X and Y" />
          </dl>
        </div>
      </div>
    </InteractiveFigure>
  );
}
