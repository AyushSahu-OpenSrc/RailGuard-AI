import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { ApiError, fetchDatasets, fetchTwinSpecimens } from "../api";
import type { AppView, DatasetBatch, TwinSpecimenItem } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge } from "./ui";

interface DigitalTwinViewProps {
  initialSpecimenId?: string | null;
  initialBatchId?: string | null;
  onBatchChange?: (batchId: string) => void;
  onNavigate?: (view: AppView) => void;
}

type ScenarioMode = "observed" | "linear" | "forecast" | "upper90";

function zonePosition(zone: string): { y: number; x: number } {
  if (zone === "HEAD") return { y: 0.72, x: 0.0 };
  if (zone === "WEB") return { y: 0.08, x: 0.0 };
  if (zone === "FOOT") return { y: -0.58, x: 0.0 };
  return { y: 0.12, x: 0.0 }; // WELD_ZONE
}

function isWebGlSupported(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
  } catch {
    return false;
  }
}

export function DigitalTwinView({
  initialSpecimenId = null,
  initialBatchId = null,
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
  const [transparentMode, setTransparentMode] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const crossSectionRef = useRef<(() => void) | null>(null);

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
    fetchTwinSpecimens(batchId)
      .then((res) => {
        setSpecimens(res.specimens);
        setAssumptions(res.assumptions ?? []);
        const match = initialSpecimenId
          ? res.specimens.find((s) => s.id === initialSpecimenId)
          : undefined;
        const chosen = match ?? res.specimens[0];
        if (chosen) {
          setSelectedId(chosen.id);
          setStepIdx(Math.max(0, chosen.timeline.length - 1));
        }
      })
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : "Could not load virtual specimens."),
      );
  }, [batchId, initialSpecimenId]);

  const specimen = useMemo(
    () => specimens.find((s) => s.id === selectedId) ?? specimens[0] ?? null,
    [specimens, selectedId],
  );

  const activePoint = specimen?.timeline[Math.min(stepIdx, Math.max(0, (specimen?.timeline.length ?? 1) - 1))] ?? null;

  const displayedSize = useMemo(() => {
    if (!specimen || !activePoint) return 20;
    if (scenario === "observed") return activePoint.size_index;
    const fc = specimen.forecast;
    if (scenario === "linear") return activePoint.size_index * 1.08;
    if (scenario === "forecast") return fc ? fc.predicted_size_index : activePoint.size_index * 1.15;
    return fc?.interval_upper_90 ?? activePoint.size_index * 1.3;
  }, [specimen, activePoint, scenario]);

  const flawZone = activePoint?.zone_label ?? "HEAD";
  const isWeld = specimen?.specimen_type.includes("WELD") ?? false;

  // Automated play/pause historical progression
  useEffect(() => {
    if (!isPlaying || !specimen || specimen.timeline.length <= 1) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % specimen.timeline.length);
    }, 950);
    return () => window.clearInterval(timer);
  }, [isPlaying, specimen]);

  // Interactive Three.js 3D Studio Scene (Light #F5F8FF canvas)
  useEffect(() => {
    if (viewMode !== "3d" || !mountRef.current || !specimen) return;
    const container = mountRef.current;
    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setViewMode("2d");
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xf5f8ff, 1);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(3.8, 2.2, 4.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 2.2;
    controls.maxDistance = 10;
    resetViewRef.current = () => {
      camera.position.set(3.8, 2.2, 4.4);
      controls.target.set(0, 0, 0);
      controls.update();
    };
    crossSectionRef.current = () => {
      camera.position.set(5.2, 0.25, 0.01);
      controls.target.set(0, 0, 0);
      controls.update();
    };

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const keyLight = new THREE.DirectionalLight(0xdbeafe, 1.1);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xddd6fe, 0.65);
    fillLight.position.set(-5, 3, -4);
    scene.add(fillLight);

    // Subtle pastel studio grid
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

    const railGeom = new THREE.ExtrudeGeometry(shape, { depth: 4.2, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
    railGeom.center();
    const railMat = new THREE.MeshStandardMaterial({
      color: transparentMode ? 0x94a3b8 : 0x64748b,
      metalness: transparentMode ? 0.4 : 0.65,
      roughness: transparentMode ? 0.3 : 0.28,
      transparent: transparentMode,
      opacity: transparentMode ? 0.38 : 0.92,
      depthWrite: !transparentMode,
    });
    const railMesh = new THREE.Mesh(railGeom, railMat);
    railMesh.rotation.y = Math.PI / 2;
    scene.add(railMesh);

    // Crisp subtle wireframe edges so rail contour reads clearly like CAD/NDT glass
    const edges = new THREE.EdgesGeometry(railGeom, 20);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.45 });
    const edgeLines = new THREE.LineSegments(edges, lineMat);
    edgeLines.rotation.y = Math.PI / 2;
    scene.add(edgeLines);

    if (isWeld) {
      const collarGeom = new THREE.BoxGeometry(0.48, 1.76, 1.56);
      const collarMat = new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        metalness: 0.25,
        roughness: 0.45,
        transparent: true,
        opacity: 0.32,
      });
      scene.add(new THREE.Mesh(collarGeom, collarMat));
    }

    // Simulated dimensionless flaw indicator (scaled gently by size_index)
    const radius = Math.max(0.12, Math.min(0.42, (displayedSize / 100) * 0.46));
    const zPos = zonePosition(flawZone);
    const flawGeom = new THREE.SphereGeometry(radius, 24, 24);
    const flawColor = scenario === "upper90" ? 0xfb7185 : scenario === "forecast" ? 0x6d28d9 : 0x2563eb;
    const flawMat = new THREE.MeshStandardMaterial({
      color: flawColor,
      emissive: flawColor,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.88,
    });
    const flawMesh = new THREE.Mesh(flawGeom, flawMat);
    flawMesh.position.set(isWeld ? 0 : 0.35, zPos.y, zPos.x);
    flawMesh.renderOrder = 10;
    scene.add(flawMesh);

    // Translucent uncertainty halo when forecast/upper90 active
    if (scenario !== "observed") {
      const haloGeom = new THREE.SphereGeometry(radius * 1.38, 24, 24);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xddd6fe,
        transparent: true,
        opacity: 0.4,
        wireframe: true,
      });
      const haloMesh = new THREE.Mesh(haloGeom, haloMat);
      haloMesh.position.copy(flawMesh.position);
      scene.add(haloMesh);
    }

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resetViewRef.current = null;
      crossSectionRef.current = null;
      controls.dispose();
      renderer.dispose();
    };
  }, [viewMode, specimen, displayedSize, flawZone, isWeld, scenario, transparentMode]);

  return (
    <div className="space-y-5">
      <GlassCard>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <StatusBadge tone="lavender">VIRTUAL RESEARCH SIMULATION · NOT A PHYSICAL TWIN</StatusBadge>
            <h2 className="mt-2 text-lg font-bold text-rg-ink">
              Interactive 3D Virtual Rail &amp; Weld Specimen Lab
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Conceptual geometry illustrating synthetic USFD observations, zone placement, and
              dimensionless model uncertainty bounds. Drag to rotate · scroll to zoom.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "3d" && (
              <>
                <button
                  type="button"
                  onClick={() => setTransparentMode((t) => !t)}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  {transparentMode ? "X-Ray View" : "Solid Steel"}
                </button>
                <button
                  type="button"
                  onClick={() => crossSectionRef.current?.()}
                  className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                >
                  Cross-Section
                </button>
                <button
                  type="button"
                  onClick={() => resetViewRef.current?.()}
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
                // Clear incompatible specimen selection when dataset batch changes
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
            <div ref={stageRef}>
            {viewMode === "3d" ? (
              <div
                key="twin-3d-wrap"
                ref={mountRef}
                className="h-[360px] w-full overflow-hidden rounded-2xl border border-rg-blue/60 bg-rg-canvas"
              />
            ) : (
              <div
                key="twin-2d-wrap"
                className="flex h-[360px] w-full items-center justify-center rounded-2xl border border-rg-blue/60 bg-rg-canvas p-4"
              >
                <svg viewBox="0 0 360 260" className="h-full max-w-md" role="img" aria-label="2D Rail cross section fallback schematic">
                  <path
                    d="M110 220 H250 V200 L200 185 V85 L228 68 V42 H132 V68 L160 85 V185 L110 200 Z"
                    fill="#CBD5E1"
                    stroke="#64748B"
                    strokeWidth="2"
                  />
                  {isWeld && (
                    <rect x="102" y="34" width="156" height="192" rx="8" fill="#DDD6FE" fillOpacity="0.35" stroke="#6D28D9" strokeDasharray="5 4" />
                  )}
                  <circle
                    cx={180}
                    cy={flawZone === "HEAD" ? 62 : flawZone === "FOOT" ? 198 : 132}
                    r={Math.max(12, Math.min(34, displayedSize * 0.42))}
                    fill={scenario === "upper90" ? "#FDA4AF" : scenario === "forecast" ? "#C4B5FD" : "#60A5FA"}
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
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-rg-ink">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      className="rounded-lg border border-rg-blue bg-rg-blue-soft/80 px-2.5 py-1 text-[11px] font-bold text-blue-900 hover:bg-rg-blue"
                    >
                      {isPlaying ? "Pause" : "Play"}
                    </button>
                    <span>Progression Timeline: {activePoint?.run_code ?? "—"}</span>
                  </div>
                  <span className="font-mono text-rg-primary">
                    Dimensionless Size Index: {displayedSize.toFixed(2)}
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
                      <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-xs">
                        <p className="text-[10px] font-bold uppercase text-rg-muted">
                          Baseline ({basePt.run_code})
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-rg-ink">
                          {basePt.size_index.toFixed(2)} idx
                        </p>
                        <p className="text-[10px] text-rg-muted">{basePt.zone_label} · {basePt.severity_label}</p>
                      </div>
                      <div className="rounded-xl border border-rg-blue bg-rg-blue-soft/60 px-3 py-2 text-xs">
                        <p className="text-[10px] font-bold uppercase text-blue-900">
                          Selected ({currPt.run_code})
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-rg-primary">
                          {currPt.size_index.toFixed(2)} idx
                        </p>
                        <p className="text-[10px] text-blue-900/80">{currPt.zone_label} · {currPt.severity_label}</p>
                      </div>
                      <div className="rounded-xl border border-rg-lavender bg-rg-lavender-soft/65 px-3 py-2 text-xs">
                        <p className="text-[10px] font-bold uppercase text-rg-lavender-accent">
                          Cumulative Change
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-rg-ink">
                          {delta >= 0 ? "+" : ""}{delta.toFixed(2)} idx
                        </p>
                        <p className="text-[10px] text-rg-muted">
                          {pct >= 0 ? "+" : ""}{pct.toFixed(1)}% vs baseline (dim.)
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
              <h3 className="text-sm font-bold text-rg-ink">Virtual Specimen Info</h3>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Specimen Code</dt>
                  <dd className="font-mono font-semibold text-rg-ink">{specimen.specimen_code}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Type</dt>
                  <dd className="font-semibold text-rg-ink">{specimen.specimen_type}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Zone / Side</dt>
                  <dd className="font-semibold text-rg-ink">{flawZone} · {specimen.rail_side}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Division</dt>
                  <dd className="font-semibold text-rg-ink">{specimen.division_scope}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-rg-muted">Severity Bin (Demo)</dt>
                  <dd><StatusBadge tone="blue">{activePoint?.severity_label ?? "N/A"}</StatusBadge></dd>
                </div>
              </dl>
              {specimen.timeline.length >= 2 && (
                <div className="mt-4 rounded-xl border border-rg-blue/60 bg-rg-blue-soft/35 p-3">
                  <p className="text-[11px] font-bold text-blue-900">
                    Synthetic Progression Sparkline
                  </p>
                  <svg viewBox="0 0 220 56" className="mt-1.5 h-14 w-full" aria-label="Specimen progression sparkline">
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
                      const y2 = 48 - Math.min(95, Math.max(0, specimen.forecast.predicted_size_index)) * 0.42;
                      return (
                        <>
                          <line x1={x1} y1={y1} x2={208} y2={y2} stroke="#7c3aed" strokeWidth="2" strokeDasharray="3 2" />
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
                    +{specimen.forecast.horizon_runs} cycle: {specimen.forecast.predicted_size_index.toFixed(2)} idx
                  </p>
                  <p className="text-[11px] text-rg-muted">
                    90% CI: [{specimen.forecast.interval_lower_90?.toFixed(1)}, {specimen.forecast.interval_upper_90?.toFixed(1)}]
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
