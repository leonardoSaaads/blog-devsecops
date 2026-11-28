"use client";

import { Boxes, LoaderCircle, Pause, Rotate3d, Route } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { BufferGeometry, Material, Mesh, MeshStandardMaterial, Object3D } from "three";
import { useInView } from "@/hooks/use-in-view";
import {
  TRANSCEIVER_PARTS,
  TX_PATH,
  explodedPosition,
  pointOnPath,
  type TransceiverPart,
} from "@/lib/simulations/transceiver-parts";
import { cn } from "@/lib/utils";
import { InteractiveFigure, RangeField, controlButton, controlToggle } from "./interactive-figure";

interface SceneHandle {
  setExplode: (value: number) => void;
  setSelected: (id: string | null) => void;
  setTrace: (value: boolean) => void;
  setAutoRotate: (value: boolean) => void;
  setRunning: (value: boolean) => void;
  dispose: () => void;
}

const RX_PATH = [...TX_PATH].reverse().map(([x, y, z]) => [x, y, -z] as const);

async function createScene(
  host: HTMLElement,
  options: { explode: number; reducedMotion: boolean; onPick: (id: string | null) => void },
): Promise<SceneHandle> {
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
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  camera.position.set(7.4, 6, 11.6);
  scene.add(new THREE.HemisphereLight(0xe0f2fe, 0x0b1324, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x7dd3fc, 1.1);
  rim.position.set(-6, 2, -5);
  scene.add(rim);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.autoRotate = !options.reducedMotion;
  controls.autoRotateSpeed = 0.6;
  controls.target.set(0.6, 0, 0);

  const disposables: Array<BufferGeometry | Material> = [];
  const track = <T extends BufferGeometry | Material>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const meshes = new Map<
    string,
    { group: Object3D; materials: MeshStandardMaterial[]; part: TransceiverPart }
  >();
  const pickables: Mesh[] = [];

  const material = (
    color: number,
    extra: Partial<{
      metalness: number;
      roughness: number;
      transparent: boolean;
      opacity: number;
    }> = {},
  ) =>
    track(
      new THREE.MeshStandardMaterial({
        color,
        metalness: extra.metalness ?? 0.2,
        roughness: extra.roughness ?? 0.5,
        transparent: extra.transparent ?? false,
        opacity: extra.opacity ?? 1,
        depthWrite: !(extra.transparent ?? false),
      }),
    );

  for (const part of TRANSCEIVER_PARTS) {
    const group = new THREE.Group();
    const materials: MeshStandardMaterial[] = [];
    const box = (
      size: readonly [number, number, number],
      color: number,
      offset: readonly [number, number, number] = [0, 0, 0],
      extra = {},
    ) => {
      const mat = material(color, extra);
      materials.push(mat);
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(...size)), mat);
      mesh.position.set(...offset);
      mesh.userData.partId = part.id;
      pickables.push(mesh);
      group.add(mesh);
      return mesh;
    };

    if (part.shell) {
      box(part.size, part.color, [0, 0, 0], {
        metalness: 0.65,
        roughness: 0.35,
        transparent: true,
        opacity: 0.85,
      });
      // Side walls for the lower shell, cooling fins for the lid.
      if (part.id === "bottom-shell") {
        box([part.size[0], 0.6, 0.06], part.color, [0, 0.3, part.size[2] / 2], {
          metalness: 0.65,
          roughness: 0.35,
          transparent: true,
          opacity: 0.85,
        });
        box([part.size[0], 0.6, 0.06], part.color, [0, 0.3, -part.size[2] / 2], {
          metalness: 0.65,
          roughness: 0.35,
          transparent: true,
          opacity: 0.85,
        });
      } else {
        for (let k = 0; k < 9; k++) {
          box([0.08, 0.1, part.size[2] * 0.9], part.color, [-2.4 + k * 0.6, 0.11, 0], {
            metalness: 0.65,
            roughness: 0.35,
            transparent: true,
            opacity: 0.85,
          });
        }
      }
    } else if (part.id === "edge-connector") {
      box([part.size[0], part.size[1] * 0.5, part.size[2]], 0x14532d, [0, 0, 0]);
      const pad = material(part.color, { metalness: 0.9, roughness: 0.25 });
      materials.push(pad);
      const padGeometry = track(new THREE.BoxGeometry(0.5, 0.012, 0.045));
      for (const side of [1, -1]) {
        for (let k = 0; k < 19; k++) {
          const finger = new THREE.Mesh(padGeometry, pad);
          finger.position.set(k % 2 === 0 ? 0 : -0.05, side * 0.022, -0.68 + k * 0.075);
          finger.userData.partId = part.id;
          pickables.push(finger);
          group.add(finger);
        }
      }
    } else if (part.id === "lc") {
      box(part.size, part.color, [0, 0, 0], { roughness: 0.6 });
      const hole = material(0x0f172a, { roughness: 0.9 });
      const ring = (color: number) => material(color, { roughness: 0.4 });
      const holeGeometry = track(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 28));
      const ringGeometry = track(new THREE.TorusGeometry(0.2, 0.035, 10, 32));
      [
        [0.32, 0x2563eb],
        [-0.32, 0xdc2626],
      ].forEach(([z, color]) => {
        const h = new THREE.Mesh(holeGeometry, hole);
        h.rotation.z = Math.PI / 2;
        h.position.set(part.size[0] / 2 + 0.01, 0, z!);
        const r = new THREE.Mesh(ringGeometry, ring(color!));
        r.rotation.y = Math.PI / 2;
        r.position.set(part.size[0] / 2 + 0.02, 0, z!);
        for (const m of [h, r]) {
          m.userData.partId = part.id;
          pickables.push(m);
          group.add(m);
        }
      });
      materials.push(hole);
    } else if (part.id === "dsp") {
      box([part.size[0], part.size[1] * 0.45, part.size[2]], 0x0f172a, [0, -part.size[1] * 0.2, 0]);
      box(
        [part.size[0] * 0.72, part.size[1] * 0.4, part.size[2] * 0.72],
        0x94a3b8,
        [0, part.size[1] * 0.18, 0],
        { metalness: 0.8, roughness: 0.3 },
      );
    } else {
      box(part.size, part.color, [0, 0, 0], {
        metalness: part.id === "itla" ? 0.7 : 0.25,
        roughness: 0.45,
      });
    }

    group.position.set(...explodedPosition(part, options.explode));
    scene.add(group);
    meshes.set(part.id, { group, materials, part });
  }

  // Signal pulses: blue = transmit (host → line), red = receive (line → host).
  const pulseGeometry = track(new THREE.SphereGeometry(0.07, 16, 16));
  const txMaterial = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false }));
  const rxMaterial = track(new THREE.MeshBasicMaterial({ color: 0xfb7185, depthTest: false }));
  const pulses = Array.from({ length: 8 }, (_, k) => {
    const mesh = new THREE.Mesh(pulseGeometry, k % 2 === 0 ? txMaterial : rxMaterial);
    mesh.renderOrder = 20;
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, path: k % 2 === 0 ? TX_PATH : RX_PATH, offset: Math.floor(k / 2) / 4 };
  });

  let explode = options.explode;
  let explodeTarget = options.explode;
  let selected: string | null = null;
  let trace = false;

  const paint = () => {
    for (const [id, entry] of meshes) {
      const isSelected = id === selected;
      for (const mat of entry.materials) {
        mat.emissive.setHex(isSelected ? 0x0ea5e9 : 0x000000);
        mat.emissiveIntensity = isSelected ? 0.55 : 0;
        if (entry.part.shell) {
          const base = trace ? 0.12 : 0.85 - 0.6 * Math.min(1, explode * 1.5);
          mat.opacity = isSelected ? Math.max(base, 0.6) : base;
        }
      }
    }
  };
  paint();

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

  // Click (not drag) picks a part.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  const onDown = (event: PointerEvent) => {
    down = { x: event.clientX, y: event.clientY };
  };
  const onUp = (event: PointerEvent) => {
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    const visible = pickables.filter((mesh) => {
      const part = meshes.get(mesh.userData.partId as string)?.part;
      return !(part?.shell && trace);
    });
    const hit = raycaster.intersectObjects(visible, false)[0];
    options.onPick((hit?.object.userData.partId as string | undefined) ?? null);
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);

  const timer = new THREE.Timer();
  const loop = (timestamp: number) => {
    timer.update(timestamp);
    // The first frame can arrive with a slightly negative delta (rAF timestamp earlier than
    // the Timer's creation): clamp it so indices and interpolations stay in range.
    const delta = Math.min(Math.max(timer.getDelta(), 0), 0.1);
    if (Math.abs(explodeTarget - explode) > 1e-3) {
      explode += (explodeTarget - explode) * Math.min(1, delta * (options.reducedMotion ? 60 : 6));
      for (const entry of meshes.values())
        entry.group.position.set(...explodedPosition(entry.part, explode));
      paint();
    }
    const showPulses = trace && explode < 0.05;
    const elapsed = timer.getElapsed();
    for (const pulse of pulses) {
      pulse.mesh.visible = showPulses;
      if (showPulses) {
        const t = options.reducedMotion
          ? pulse.offset
          : (((elapsed * 0.25 + pulse.offset) % 1) + 1) % 1;
        pulse.mesh.position.set(...pointOnPath(pulse.path, t));
      }
    }
    controls.update();
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(loop);

  return {
    setExplode: (value) => {
      explodeTarget = value;
    },
    setSelected: (id) => {
      selected = id;
      paint();
    },
    setTrace: (value) => {
      trace = value;
      if (value) explodeTarget = 0;
      paint();
    },
    setAutoRotate: (value) => {
      controls.autoRotate = value && !options.reducedMotion;
    },
    setRunning: (value) => renderer.setAnimationLoop(value ? loop : null),
    dispose: () => {
      renderer.setAnimationLoop(null);
      timer.dispose();
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

const OBJECT_TONE: Record<TransceiverPart["object"], string> = {
  XCVR: "bg-accent/15 text-accent-strong",
  PTP: "bg-signal/15 text-signal",
  "XCVR/PTP": "bg-signal/15 text-signal",
  Host: "bg-muted text-muted-foreground",
};

export function Transceiver3D() {
  const [explode, setExplode] = useState(0.65);
  const [selected, setSelected] = useState<string | null>("dsp");
  const [trace, setTrace] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [status, setStatus] = useState<"pending" | "ready" | "error">("pending");
  const containerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const initial = useRef({ explode, selected });
  const inView = useInView(containerRef);
  const part = TRANSCEIVER_PARTS.find((item) => item.id === selected);

  useEffect(() => {
    const host = hostRef.current;
    if (!inView || !host || handleRef.current) return;
    let cancelled = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    createScene(host, {
      explode: initial.current.explode,
      reducedMotion,
      onPick: (id) => {
        setSelected(id);
        handleRef.current?.setSelected(id);
      },
    })
      .then((handle) => {
        if (cancelled) {
          handle.dispose();
          return;
        }
        handleRef.current = handle;
        handle.setSelected(initial.current.selected);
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

  const choose = (id: string) => {
    setSelected(id);
    handleRef.current?.setSelected(id);
  };
  const changeExplode = (value: number) => {
    setExplode(value);
    if (trace) {
      setTrace(false);
      handleRef.current?.setTrace(false);
    }
    handleRef.current?.setExplode(value);
  };
  const toggleTrace = () => {
    const next = !trace;
    setTrace(next);
    if (next) setExplode(0);
    handleRef.current?.setTrace(next);
  };

  return (
    <InteractiveFigure
      title="A coherent QSFP-DD pluggable, exploded"
      description="Drag to rotate, click a part (or use the list) to see what it does, and slide to assemble the module. “Trace the signal” shows the transmit (blue) and receive (red) paths between the host connector and the LC port. Proportions are approximate."
      testId="transceiver-3d"
      actions={
        <>
          <button
            type="button"
            className={controlToggle(trace)}
            aria-pressed={trace}
            onClick={toggleTrace}
            data-testid="xcvr-trace"
          >
            <Route className="size-4" aria-hidden="true" /> Trace the signal
          </button>
          <button
            type="button"
            className={controlButton}
            aria-pressed={autoRotate}
            onClick={() => {
              const next = !autoRotate;
              setAutoRotate(next);
              handleRef.current?.setAutoRotate(next);
            }}
          >
            {autoRotate ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Rotate3d className="size-4" aria-hidden="true" />
            )}
            {autoRotate ? "Stop rotation" : "Rotate"}
          </button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="space-y-3">
          <div
            ref={containerRef}
            className="relative aspect-[16/10] overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_center,#15233f,#060a14)]"
          >
            <div ref={hostRef} className="absolute inset-0" data-testid="xcvr-canvas" />
            {status !== "ready" && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-300">
                {status === "error" ? (
                  <p>
                    WebGL is unavailable in this browser. The list of parts beside it describes the
                    same module.
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-2">
                    <LoaderCircle
                      className={inView ? "size-4 animate-spin" : "size-4"}
                      aria-hidden="true"
                    />{" "}
                    loading 3D model…
                  </p>
                )}
              </div>
            )}
            <p
              className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 text-[11px] text-slate-200"
              aria-hidden="true"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-sky-400" /> transmit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-rose-400" /> receive
              </span>
              <span>host ◀ ─ ─ ▶ line</span>
            </p>
          </div>
          <RangeField
            label="Explode"
            value={Math.round(explode * 100)}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(value) => changeExplode(value / 100)}
            testId="xcvr-explode"
          />
        </div>

        <div className="space-y-3">
          <ul className="grid grid-cols-2 gap-1.5 lg:grid-cols-1" aria-label="Module parts">
            {TRANSCEIVER_PARTS.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={selected === item.id}
                  onClick={() => choose(item.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition",
                    selected === item.id
                      ? "border-accent bg-accent-soft"
                      : "border-border hover:border-accent/60",
                  )}
                  data-testid={`xcvr-part-${item.id}`}
                >
                  <Boxes className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div
        className="mt-4 min-h-24 rounded-xl bg-muted p-4 text-sm"
        aria-live="polite"
        data-testid="xcvr-info"
      >
        {part ? (
          <>
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              {part.name}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-mono text-[0.65rem]",
                  OBJECT_TONE[part.object],
                )}
              >
                {part.object}
              </span>
            </p>
            <p className="mt-1.5 leading-relaxed text-muted-foreground">{part.role}</p>
          </>
        ) : (
          <p className="text-muted-foreground">Click a part of the module to see its role.</p>
        )}
      </div>
    </InteractiveFigure>
  );
}
