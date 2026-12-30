import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { ApiError, fetchDatasets, fetchTwinSpecimens } from "../api";
import type { AppView, DatasetBatch, TwinSpecimenItem } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface DigitalTwinViewProps {
  initialSpecimenId?: string | null;
  initialBatchId?: string | null;
  initialStepIdx?: number | null;
  onBatchChange?: (batchId: string) => void;
  onNavigate?: (view: AppView) => void;
}

type ScenarioMode = "observed" | "linear" | "forecast" | "upper90";

function zonePosition(zone: string): { y: number; x: number } {
  if (zone === "HEAD") return { y: 0.72, x: 0.0 };
  if (zone === "WEB") return { y: 0.08, x: 0.0 };
  if (zone === "FOOT") return { y: -0.58, x: 0.0 };
  return { y: 0.12, x: 0.0 };
}

function isWebGlSupported(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")),
    );
  } catch {
    return false;
  }
}

interface ViewportHandle {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  updateFlaw: (sizeIdx: number, zone: string, scenario: ScenarioMode) => void;
  setTransparent: (transparent: boolean) => void;
  dispose: () => void;
}

function createRailViewport(
  container: HTMLDivElement,
  options: {
    isWeld: boolean;
    transparent: boolean;
    sizeIdx: number;
    zone: string;
    scenario: ScenarioMode;
    onCameraMove?: (pos: THREE.Vector3, target: THREE.Vector3) => void;
  },
): ViewportHandle | null {
  const width = Math.max(240, container.clientWidth || 480);
  const height = Math.max(240, container.clientHeight || 340);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0xf4f8ff, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
  camera.position.set(3.9, 2.25, 4.5);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 2.0;
  controls.maxDistance = 10.5;
  controls.target.set(0, 0, 0);

  const writeCamAttr = (pos: THREE.Vector3) => {
    container.setAttribute(
      "data-cam-pos",
      `${pos.x.toFixed(2)},${pos.y.toFixed(2)},${pos.z.toFixed(2)}`,
    );
  };
  writeCamAttr(camera.position);

  controls.addEventListener("change", () => {
    writeCamAttr(camera.position);
    options.onCameraMove?.(camera.position, controls.target);
  });

  // Three-point studio lighting + soft hemisphere bounce
  const hemi = new THREE.HemisphereLight(0xffffff, 0xe0e7ff, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xf0f7ff, 1.45);
  keyLight.position.set(5.5, 8.5, 6.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.radius = 4;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 22;
  keyLight.shadow.camera.left = -4;
  keyLight.shadow.camera.right = 4;
  keyLight.shadow.camera.top = 4;
  keyLight.shadow.camera.bottom = -4;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xddd6fe, 0.95);
  rimLight.position.set(-5.5, 3.5, -4.5);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0xdcfce7, 0.45);
  fillLight.position.set(0, -3.5, 5.0);
  scene.add(fillLight);

  // Subtle shadow-catcher plane + pastel studio grid
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.ShadowMaterial({ opacity: 0.12, color: 0x334155 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.83;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const grid = new THREE.GridHelper(10, 14, 0xbfdbfe, 0xe2e8f0);
  grid.position.y = -0.82;
  scene.add(grid);

  // Vignoles-style conceptual rail profile extrusion
  const shape = new THREE.Shape();
  shape.moveTo(-0.72, -0.78);
  shape.lineTo(0.72, -0.78);
  shape.lineTo(0.72, -0.6);
  shape.lineTo(0.14, -0.45);
  shape.lineTo(0.12, 0.42);
  shape.lineTo(0.42, 0.56);
  shape.lineTo(0.38, 0.88);
  shape.lineTo(-0.38, 0.88);
  shape.lineTo(-0.42, 0.56);
  shape.lineTo(-0.12, 0.42);
  shape.lineTo(-0.14, -0.45);
  shape.lineTo(-0.72, -0.6);
  shape.closePath();

  const railGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 4.2,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    bevelSegments: 3,
  });
  railGeom.center();

  const railMat = new THREE.MeshPhysicalMaterial({
    color: options.transparent ? 0x94a3b8 : 0x64748b,
    metalness: options.transparent ? 0.55 : 0.86,
    roughness: options.transparent ? 0.22 : 0.24,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
    envMapIntensity: options.transparent ? 0.85 : 1.25,
    transparent: options.transparent,
    opacity: options.transparent ? 0.4 : 0.94,
    depthWrite: !options.transparent,
  });
  const railMesh = new THREE.Mesh(railGeom, railMat);
  railMesh.rotation.y = Math.PI / 2;
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;
  scene.add(railMesh);

  const edges = new THREE.EdgesGeometry(railGeom, 20);
  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x475569,
    transparent: true,
    opacity: options.transparent ? 0.42 : 0.2,
  });
  const edgeLines = new THREE.LineSegments(edges, edgeMat);
  edgeLines.rotation.y = Math.PI / 2;
  scene.add(edgeLines);

  if (options.isWeld) {
    const collarGeom = new THREE.BoxGeometry(0.48, 1.76, 1.56);
    const collarMat = new THREE.MeshPhysicalMaterial({
      color: 0xa78bfa,
      metalness: 0.35,
      roughness: 0.32,
      transparent: true,
      opacity: 0.34,
      envMapIntensity: 0.9,
    });
    const collarMesh = new THREE.Mesh(collarGeom, collarMat);
    collarMesh.castShadow = true;
    scene.add(collarMesh);
  }

  // Flaw sphere + uncertainty halo group
  const flawGroup = new THREE.Group();
  const baseSphereGeom = new THREE.SphereGeometry(1, 28, 28);
  const flawMat = new THREE.MeshPhysicalMaterial({
    color: 0x2563eb,
    emissive: 0x2563eb,
    emissiveIntensity: 0.28,
    metalness: 0.15,
    roughness: 0.2,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.92,
  });
  const flawMesh = new THREE.Mesh(baseSphereGeom, flawMat);
  flawMesh.castShadow = true;
  flawMesh.renderOrder = 10;
  flawGroup.add(flawMesh);

  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x8b5cf6,
    transparent: true,
    opacity: 0.36,
    wireframe: true,
  });
  const haloMesh = new THREE.Mesh(new THREE.SphereGeometry(1.38, 20, 20), haloMat);
  flawGroup.add(haloMesh);
  scene.add(flawGroup);

  const applyFlaw = (sizeIdx: number, zone: string, scenario: ScenarioMode) => {
    const radius = Math.max(0.11, Math.min(0.42, (sizeIdx / 100) * 0.46));
    const zPos = zonePosition(zone);
    const flawColor =
      scenario === "upper90" ? 0xe11d48 : scenario === "forecast" ? 0x7c3aed : 0x2563eb;
    flawMat.color.setHex(flawColor);
    flawMat.emissive.setHex(flawColor);
    flawGroup.position.set(options.isWeld ? 0 : 0.32, zPos.y, zPos.x);
    flawMesh.scale.setScalar(radius);
    haloMesh.scale.setScalar(radius);
    haloMesh.visible = scenario !== "observed";
  };

  applyFlaw(options.sizeIdx, options.zone, options.scenario);

  const onResize = () => {
    const w = Math.max(240, container.clientWidth || 480);
    const h = Math.max(240, container.clientHeight || 340);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(container);

  let rafId = 0;
  let disposed = false;
  const animate = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  };
  animate();

  return {
    camera,
    controls,
    updateFlaw: applyFlaw,
    setTransparent: (transparent: boolean) => {
      railMat.color.setHex(transparent ? 0x94a3b8 : 0x64748b);
      railMat.metalness = transparent ? 0.55 : 0.86;
      railMat.envMapIntensity = transparent ? 0.85 : 1.25;
      railMat.transparent = transparent;
      railMat.opacity = transparent ? 0.4 : 0.94;
      railMat.depthWrite = !transparent;
      railMat.needsUpdate = true;
      edgeMat.opacity = transparent ? 0.42 : 0.2;
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

export function DigitalTwinView({
  initialSpecimenId = null,
  initialBatchId = null,
  initialStepIdx = null,
  onBatchChange,
  onNavigate,
}: DigitalTwinViewProps = {}) {
  const [batches, setBatches] = useState<DatasetBatch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [specimens, setSpecimens] = useState<TwinSpecimenItem[]>([]);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [stepIdx, setStepIdx] = useState(0);
  const [scenario, setScenario] = useState<ScenarioMode>("observed");
  const [viewMode, setViewMode] = useState<"3d" | "2d">(() => (isWebGlSupported() ? "3d" : "2d"));
  const [compareDual, setCompareDual] = useState(true);
  const [transparentMode, setTransparentMode] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<0.5 | 1 | 2>(1);
  const [inspectedSide, setInspectedSide] = useState<"baseline" | "current">("current");
  const [error, setError] = useState<string | null>(null);

  const baselineMountRef = useRef<HTMLDivElement>(null);
  const currentMountRef = useRef<HTMLDivElement>(null);
  const baselineHandleRef = useRef<ViewportHandle | null>(null);
  const currentHandleRef = useRef<ViewportHandle | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    fetchDatasets()
      .then((list) => {
        setBatches(list);
        if (initialBatchId && list.some((b) => b.id === initialBatchId)) {
          setBatchId(initialBatchId);
        } else if (list[0]) {
          setBatchId(list[0].id);
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load batches."));
  }, [initialBatchId]);

  useEffect(() => {
    if (!batchId) return;
    let cancelled = false;
    fetchTwinSpecimens(batchId)
      .then((res) => {
        if (cancelled) return;
        setSpecimens(res.specimens);
        setAssumptions(res.assumptions ?? []);
        const match = initialSpecimenId
          ? res.specimens.find((s) => s.id === initialSpecimenId)
          : undefined;
        const chosen = match ?? res.specimens[0];
        if (chosen) {
          setSelectedId(chosen.id);
          if (initialStepIdx !== null && initialStepIdx >= 0 && initialStepIdx < chosen.timeline.length) {
            setStepIdx(initialStepIdx);
          } else {
            setStepIdx(Math.max(0, chosen.timeline.length - 1));
          }
        } else {
          setSelectedId("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Could not load virtual specimens.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [batchId, initialSpecimenId, initialStepIdx]);

  const specimen = useMemo(
    () => specimens.find((s) => s.id === selectedId) ?? specimens[0] ?? null,
    [specimens, selectedId],
  );

  const baselinePoint = specimen?.timeline[0] ?? null;
  const activePoint =
    specimen?.timeline[Math.min(stepIdx, Math.max(0, (specimen?.timeline.length ?? 1) - 1))] ??
    null;

  const displayedSize = useMemo(() => {
    if (!specimen || !activePoint) return 20;
    if (scenario === "observed") return activePoint.size_index;
    const fc = specimen.forecast;
    if (scenario === "linear") return activePoint.size_index * 1.08;
    if (scenario === "forecast") return fc ? fc.predicted_size_index : activePoint.size_index * 1.15;
    return fc?.interval_upper_90 ?? activePoint.size_index * 1.3;
  }, [specimen, activePoint, scenario]);

  const baselineSize = baselinePoint?.size_index ?? displayedSize;
  const baselineZone = baselinePoint?.zone_label ?? "HEAD";
  const flawZone = activePoint?.zone_label ?? "HEAD";
  const isWeld = specimen?.specimen_type.includes("WELD") ?? false;
  const hasDual = compareDual && (specimen?.timeline.length ?? 0) >= 2;

  const inspectedPoint = inspectedSide === "baseline" ? baselinePoint : activePoint;
  const inspectedSize = inspectedSide === "baseline" ? baselineSize : displayedSize;

  // Smooth automated historical playback with adjustable speed
  useEffect(() => {
    if (!isPlaying || !specimen || specimen.timeline.length <= 1) return;
    const intervalMs = Math.round(900 / playSpeed);
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % specimen.timeline.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, specimen, playSpeed]);

  // Mount dual synchronized (or single) Three.js studio viewports
  useEffect(() => {
    if (viewMode !== "3d" || !specimen || !currentMountRef.current) return;

    const syncFrom = (source: "baseline" | "current") => (pos: THREE.Vector3, target: THREE.Vector3) => {
      if (syncingRef.current) return;
      const other = source === "baseline" ? currentHandleRef.current : baselineHandleRef.current;
      if (!other) return;
      syncingRef.current = true;
      other.camera.position.copy(pos);
      other.controls.target.copy(target);
      other.controls.update();
      syncingRef.current = false;
    };

    const currentHandle = createRailViewport(currentMountRef.current, {
      isWeld,
      transparent: transparentMode,
      sizeIdx: displayedSize,
      zone: flawZone,
      scenario,
      onCameraMove: syncFrom("current"),
    });
    if (!currentHandle) {
      setViewMode("2d");
      return;
    }
    currentHandleRef.current = currentHandle;

    let baselineHandle: ViewportHandle | null = null;
    if (hasDual && baselineMountRef.current) {
      baselineHandle = createRailViewport(baselineMountRef.current, {
        isWeld,
        transparent: transparentMode,
        sizeIdx: baselineSize,
        zone: baselineZone,
        scenario: "observed",
        onCameraMove: syncFrom("baseline"),
      });
      baselineHandleRef.current = baselineHandle;
    } else {
      baselineHandleRef.current = null;
    }

    return () => {
      baselineHandle?.dispose();
      currentHandle.dispose();
      baselineHandleRef.current = null;
      currentHandleRef.current = null;
    };
    // Rebuild scenes only when specimen type, mode, or dual toggle changes.
    // Flaw size/zone/transparency update live without recreating WebGL contexts!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, specimen?.id, isWeld, hasDual]);

  useEffect(() => {
    currentHandleRef.current?.updateFlaw(displayedSize, flawZone, scenario);
  }, [displayedSize, flawZone, scenario]);

  useEffect(() => {
    baselineHandleRef.current?.updateFlaw(baselineSize, baselineZone, "observed");
  }, [baselineSize, baselineZone]);

  useEffect(() => {
    currentHandleRef.current?.setTransparent(transparentMode);
    baselineHandleRef.current?.setTransparent(transparentMode);
  }, [transparentMode]);

  const applyCameraPreset = (pos: [number, number, number]) => {
    syncingRef.current = true;
    for (const h of [baselineHandleRef.current, currentHandleRef.current]) {
      if (!h) continue;
      h.camera.position.set(pos[0], pos[1], pos[2]);
      h.controls.target.set(0, 0, 0);
      h.controls.update();
    }
    syncingRef.current = false;
  };

  return (
    <div
      className="space-y-5"
      data-judge-target="digital_twin"
      data-active-run-code={activePoint?.run_code ?? ""}
      data-active-size-idx={activePoint ? activePoint.size_index.toFixed(2) : ""}
    >
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="lavender">VIRTUAL RESEARCH SIMULATION · NOT A PHYSICAL TWIN</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Interactive 3D Virtual Rail &amp; Weld Specimen Lab
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Dual synchronized metallic studio viewports illustrating baseline vs selected
              synthetic observations. Drag either viewport to rotate both in sync.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "3d" && (
              <>
                <button
                  type="button"
                  onClick={() => setCompareDual((d) => !d)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    hasDual
                      ? "bg-rg-primary text-white shadow-sm"
                      : "border border-slate-200 bg-white/90 text-rg-ink hover:border-rg-blue"
                  }`}
                >
                  {hasDual ? "Dual Synced 3D" : "Single 3D"}
                </button>
                <button
                  type="button"
                  onClick={() => setTransparentMode((t) => !t)}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  {transparentMode ? "X-Ray View" : "Solid Steel"}
                </button>
                <button
                  type="button"
                  onClick={() => applyCameraPreset([5.2, 0.25, 0.01])}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  Cross-Section
                </button>
                <button
                  type="button"
                  onClick={() => applyCameraPreset([3.9, 2.25, 4.5])}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  Reset View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!document.fullscreenElement) {
                      void stageRef.current?.requestFullscreen?.().catch(() => null);
                    } else {
                      void document.exitFullscreen?.().catch(() => null);
                    }
                  }}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  Fullscreen
                </button>
              </>
            )}
            <div className="inline-flex rounded-xl border border-slate-200 bg-white/90 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("3d")}
                className={`rounded-lg px-3 py-1.5 ${viewMode === "3d" ? "bg-rg-blue/70 text-blue-900" : "text-rg-muted"}`}
              >
                3D WebGL
              </button>
              <button
                type="button"
                onClick={() => setViewMode("2d")}
                className={`rounded-lg px-3 py-1.5 ${viewMode === "2d" ? "bg-rg-blue/70 text-blue-900" : "text-rg-muted"}`}
              >
                2D Schematic
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Dataset Batch</span>
            <select
              value={batchId}
              onChange={(e) => {
                const nextId = e.target.value;
                setBatchId(nextId);
                setSelectedId("");
                setStepIdx(0);
                setIsPlaying(false);
                onBatchChange?.(nextId);
              }}
              className="rg-input mt-1"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Virtual Specimen</span>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setStepIdx(0);
              }}
              className="rg-input mt-1"
            >
              {specimens.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.specimen_code} ({s.specimen_type.replace("_VIRTUAL", "")})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-rg-muted">Research Scenario</span>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ScenarioMode)}
              className="rg-input mt-1"
            >
              <option value="observed">Observed Synthetic</option>
              <option value="linear">Conservative Linear (+8%)</option>
              <option value="forecast">Median ML Forecast</option>
              <option value="upper90">Upper 90% Uncertainty Bound</option>
            </select>
          </label>
        </div>

        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
      </GlassCard>

      {!specimen ? (
        <EmptyState
          title="No virtual specimens available"
          description="Generate a synthetic USFD dataset batch first in Datasets & Provenance to visualize specimens in the Digital Twin lab."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <GlassCard className="lg:col-span-2">
            <div ref={stageRef} className="space-y-3 rounded-2xl bg-rg-canvas/70 p-2 sm:p-0 sm:bg-transparent">
              {viewMode === "3d" ? (
                hasDual ? (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2" data-testid="twin-dual-viewports">
                    <div
                      onClick={() => setInspectedSide("baseline")}
                      className={`overflow-hidden rounded-2xl border bg-rg-canvas transition ${
                        inspectedSide === "baseline"
                          ? "border-rg-primary ring-2 ring-rg-blue/50"
                          : "border-rg-blue/60"
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-rg-blue/40 bg-white/80 px-3 py-1.5 text-[11px]">
                        <span className="font-bold text-rg-ink">
                          Baseline · {baselinePoint?.run_code ?? "Run 1"}
                        </span>
                        <span className="font-mono font-semibold text-rg-muted">
                          {baselineSize.toFixed(2)} idx
                        </span>
                      </div>
                      <div
                        data-testid="twin-viewport-baseline"
                        ref={baselineMountRef}
                        className="h-[300px] w-full"
                      />
                    </div>

                    <div
                      onClick={() => setInspectedSide("current")}
                      className={`overflow-hidden rounded-2xl border bg-rg-canvas transition ${
                        inspectedSide === "current"
                          ? "border-rg-primary ring-2 ring-rg-blue/50"
                          : "border-rg-blue/60"
                      }`}
                    >
                      <div className="flex items-center justify-between border-b border-rg-blue/40 bg-white/80 px-3 py-1.5 text-[11px]">
                        <span className="font-bold text-blue-900">
                          Selected · {activePoint?.run_code ?? "Latest"}
                        </span>
                        <span className="font-mono font-semibold text-rg-primary">
                          {displayedSize.toFixed(2)} idx
                        </span>
                      </div>
                      <div
                        data-testid="twin-viewport-current"
                        ref={currentMountRef}
                        className="h-[300px] w-full"
                      />
                    </div>
                  </div>
                ) : (
                  <div
                    data-testid="twin-viewport-current"
                    ref={currentMountRef}
                    className="h-[360px] w-full overflow-hidden rounded-2xl border border-rg-blue/60 bg-rg-canvas"
                  />
                )
              ) : (
                <div
                  key="twin-2d-wrap"
                  className="flex h-[320px] w-full items-center justify-center rounded-2xl border border-rg-blue/60 bg-rg-canvas p-4"
                >
                  <svg
                    viewBox="0 0 360 260"
                    className="h-full max-w-md"
                    role="img"
                    aria-label="2D Rail cross section fallback schematic"
                  >
                    <path
                      d="M110 220 H250 V200 L200 185 V85 L228 68 V42 H132 V68 L160 85 V185 L110 200 Z"
                      fill="#CBD5E1"
                      stroke="#64748B"
                      strokeWidth="2"
                    />
                    {isWeld && (
                      <rect
                        x="102"
                        y="34"
                        width="156"
                        height="192"
                        rx="8"
                        fill="#DDD6FE"
                        fillOpacity="0.35"
                        stroke="#6D28D9"
                        strokeDasharray="5 4"
                      />
                    )}
                    <circle
                      cx={180}
                      cy={flawZone === "HEAD" ? 62 : flawZone === "FOOT" ? 198 : 132}
                      r={Math.max(12, Math.min(34, displayedSize * 0.42))}
                      fill={
                        scenario === "upper90"
                          ? "#FDA4AF"
                          : scenario === "forecast"
                            ? "#C4B5FD"
                            : "#60A5FA"
                      }
                      fillOpacity="0.88"
                      stroke="#1E293B"
                      strokeWidth="1.5"
                    />
                    <text x="180" y="246" textAnchor="middle" fontSize="11" fill="#475569">
                      Conceptual Cross-Section ({flawZone}) · Size Index {displayedSize.toFixed(1)}
                    </text>
                  </svg>
                </div>
              )}

              {specimen.timeline.length > 0 && (
                <div className="pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-rg-ink">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Previous inspection cycle"
                        disabled={stepIdx <= 0}
                        onClick={() => {
                          setIsPlaying(false);
                          setStepIdx((p) => Math.max(0, p - 1));
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-rg-ink disabled:opacity-40"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPlaying((p) => !p)}
                        className="rounded-lg border border-rg-blue bg-rg-blue-soft/80 px-2.5 py-1 text-[11px] font-bold text-blue-900 hover:bg-rg-blue"
                      >
                        {isPlaying ? "Pause" : "Play"}
                      </button>
                      <button
                        type="button"
                        aria-label="Next inspection cycle"
                        disabled={stepIdx >= specimen.timeline.length - 1}
                        onClick={() => {
                          setIsPlaying(false);
                          setStepIdx((p) => Math.min(specimen.timeline.length - 1, p + 1));
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-rg-ink disabled:opacity-40"
                      >
                        →
                      </button>
                      <select
                        aria-label="Playback speed"
                        value={playSpeed}
                        onChange={(e) => setPlaySpeed(Number(e.target.value) as 0.5 | 1 | 2)}
                        className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-[10px] font-semibold text-rg-muted"
                      >
                        <option value={0.5}>0.5×</option>
                        <option value={1}>1×</option>
                        <option value={2}>2×</option>
                      </select>
                      <span className="ml-1">Cycle: {activePoint?.run_code ?? "—"}</span>
                      {hasDual && (
                        <StatusBadge tone="mint" className="!px-2 !py-0 !text-[10px]">
                          Camera Synced
                        </StatusBadge>
                      )}
                    </div>
                    <span className="font-mono text-rg-primary">
                      Size Index: {displayedSize.toFixed(2)} (dim.)
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Inspection cycle timeline"
                    min={0}
                    max={Math.max(0, specimen.timeline.length - 1)}
                    value={Math.min(stepIdx, Math.max(0, specimen.timeline.length - 1))}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setStepIdx(Number(e.target.value));
                    }}
                    className="mt-2 w-full accent-blue-600"
                  />
                  {specimen.timeline.length >= 2 && (() => {
                    const basePt = specimen.timeline[0]!;
                    const currPt = activePoint ?? specimen.timeline[specimen.timeline.length - 1]!;
                    const delta = currPt.size_index - basePt.size_index;
                    const pct = basePt.size_index > 0 ? (delta / basePt.size_index) * 100 : 0;
                    return (
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => setInspectedSide("baseline")}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                            inspectedSide === "baseline"
                              ? "border-rg-primary bg-rg-blue-soft/50"
                              : "border-slate-200/80 bg-white/85 hover:border-rg-blue"
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase text-rg-muted">
                            Baseline ({basePt.run_code})
                          </p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-rg-ink">
                            {basePt.size_index.toFixed(2)} idx
                          </p>
                          <p className="text-[10px] text-rg-muted">
                            {basePt.zone_label} · {basePt.severity_label}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectedSide("current")}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                            inspectedSide === "current"
                              ? "border-rg-primary bg-rg-blue-soft/65"
                              : "border-rg-blue bg-rg-blue-soft/45 hover:border-rg-primary"
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase text-blue-900">
                            Selected ({currPt.run_code})
                          </p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-rg-primary">
                            {currPt.size_index.toFixed(2)} idx
                          </p>
                          <p className="text-[10px] text-blue-900/80">
                            {currPt.zone_label} · {currPt.severity_label}
                          </p>
                        </button>
                        <div className="rounded-xl border border-rg-lavender bg-rg-lavender-soft/65 px-3 py-2 text-xs">
                          <p className="text-[10px] font-bold uppercase text-rg-lavender-accent">
                            Cumulative Change
                          </p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-rg-ink">
                            {delta >= 0 ? "+" : ""}
                            {delta.toFixed(2)} idx
                          </p>
                          <p className="text-[10px] text-rg-muted">
                            {pct >= 0 ? "+" : ""}
                            {pct.toFixed(1)}% vs baseline (dim.)
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </GlassCard>

          <div className="space-y-4">
            <GlassCard>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-rg-ink">Observation Details</h3>
                <StatusBadge tone={inspectedSide === "baseline" ? "slate" : "blue"}>
                  {inspectedSide === "baseline" ? "Baseline" : "Selected"}
                </StatusBadge>
              </div>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Specimen Code</dt>
                  <dd className="font-mono font-semibold text-rg-ink">{specimen.specimen_code}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Cycle Run</dt>
                  <dd className="font-mono font-semibold text-rg-ink">{inspectedPoint?.run_code ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Size Index</dt>
                  <dd className="font-mono font-semibold text-rg-primary">
                    {inspectedSize.toFixed(2)} (dim.)
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Type</dt>
                  <dd className="font-semibold text-rg-ink">{specimen.specimen_type}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Zone / Side</dt>
                  <dd className="font-semibold text-rg-ink">
                    {inspectedPoint?.zone_label ?? flawZone} · {specimen.rail_side}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Severity Bin (Demo)</dt>
                  <dd>
                    <StatusBadge tone="blue">{inspectedPoint?.severity_label ?? "N/A"}</StatusBadge>
                  </dd>
                </div>
              </dl>
              {specimen.timeline.length >= 2 && (
                <div className="mt-4 rounded-xl border border-rg-blue/60 bg-rg-blue-soft/35 p-3">
                  <p className="text-[11px] font-bold text-blue-900">
                    Synthetic Progression Sparkline
                  </p>
                  <svg
                    viewBox="0 0 220 56"
                    className="mt-1.5 h-14 w-full"
                    aria-label="Specimen progression sparkline"
                  >
                    <polyline
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="2.2"
                      points={specimen.timeline
                        .map((pt, i) => {
                          const x = 10 + (i / Math.max(1, specimen.timeline.length - 1)) * 165;
                          const y = 48 - Math.min(95, Math.max(0, pt.size_index)) * 0.42;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(" ")}
                    />
                    {specimen.forecast && (() => {
                      const lastPt = specimen.timeline[specimen.timeline.length - 1]!;
                      const x1 = 175;
                      const y1 = 48 - Math.min(95, Math.max(0, lastPt.size_index)) * 0.42;
                      const y2 =
                        48 - Math.min(95, Math.max(0, specimen.forecast.predicted_size_index)) * 0.42;
                      return (
                        <>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={208}
                            y2={y2}
                            stroke="#7c3aed"
                            strokeWidth="2"
                            strokeDasharray="3 2"
                          />
                          <circle cx={208} cy={y2} r="3.5" fill="#7c3aed" />
                        </>
                      );
                    })()}
                  </svg>
                </div>
              )}
              {specimen.forecast && (
                <div className="mt-3 rounded-xl border border-rg-lavender bg-rg-lavender-soft/80 p-3 text-xs">
                  <p className="font-bold text-rg-lavender-accent">Latest Synthetic Forecast</p>
                  <p className="mt-1 font-mono text-rg-ink">
                    +{specimen.forecast.horizon_runs} cycle:{" "}
                    {specimen.forecast.predicted_size_index.toFixed(2)} idx
                  </p>
                  <p className="text-[11px] text-rg-muted">
                    90% CI: [{specimen.forecast.interval_lower_90?.toFixed(1)},{" "}
                    {specimen.forecast.interval_upper_90?.toFixed(1)}]
                  </p>
                </div>
              )}
              {onNavigate && (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => onNavigate("trends")}
                    className="rg-btn-secondary !px-2.5 !py-1.5 !text-[11px]"
                  >
                    Growth Trends →
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("predictions")}
                    className="rg-btn-secondary !px-2.5 !py-1.5 !text-[11px]"
                  >
                    ML Forecasts →
                  </button>
                </div>
              )}
            </GlassCard>

            <GlassCard variant="mint">
              <h3 className="text-xs font-bold text-rg-mint-accent">Model Assumptions &amp; Limits</h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-rg-ink">
                {assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </GlassCard>
          </div>
        </div>
      )}
    </div>
  );
}
export default DigitalTwinView;
