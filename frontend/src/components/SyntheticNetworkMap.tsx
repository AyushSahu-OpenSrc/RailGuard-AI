import { useMemo, useState } from "react";

import type { AppView, NetworkSpecimenNode } from "../types";
import { GlassCard, StatusBadge } from "./ui";

interface SyntheticNetworkMapProps {
  specimens: NetworkSpecimenNode[];
  onNavigate: (view: AppView) => void;
  onSelectSpecimenForTwin?: (specimenId: string, batchId: string, specimenCode?: string) => void;
  onSyncSpecimen?: (specimenId: string, batchId: string, specimenCode: string) => void;
}

function severityColor(sev: string): { fill: string; stroke: string; badge: "blue" | "lavender" | "amber" | "rose" | "mint" } {
  if (sev === "IMR_DEMO") return { fill: "#fecdd3", stroke: "#e11d48", badge: "rose" };
  if (sev === "REM_DEMO") return { fill: "#ddd6fe", stroke: "#7c3aed", badge: "lavender" };
  if (sev === "OBS_DEMO") return { fill: "#bfdbfe", stroke: "#2563eb", badge: "blue" };
  return { fill: "#ccfbf1", stroke: "#0d9488", badge: "mint" };
}

export function SyntheticNetworkMap({
  specimens,
  onNavigate,
  onSelectSpecimenForTwin,
  onSyncSpecimen,
}: SyntheticNetworkMapProps) {
  const [selectedId, setSelectedId] = useState<string>(specimens[0]?.id ?? "");

  const divisions = useMemo(() => {
    const groups: Record<string, NetworkSpecimenNode[]> = {};
    for (const sp of specimens) {
      const key = sp.division_scope || "NR";
      if (!groups[key]) groups[key] = [];
      groups[key].push(sp);
    }
    return Object.entries(groups).slice(0, 3);
  }, [specimens]);

  const active = useMemo(
    () => specimens.find((s) => s.id === selectedId) ?? specimens[0] ?? null,
    [specimens, selectedId],
  );

  if (specimens.length === 0) {
    return null;
  }

  return (
    <GlassCard>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-rg-ink">
              Interactive Synthetic Network Topology
            </h2>
            <StatusBadge tone="lavender">FICTIONAL DEMO SCHEMATIC</StatusBadge>
          </div>
          <p className="mt-0.5 text-xs text-rg-muted">
            Select any virtual rail or weld specimen below to inspect live backend statistics and
            jump directly into Defect Growth Analytics, 3D Digital Twin, or AI Research Agents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-rg-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border border-blue-600 bg-blue-200" />
            OBS_DEMO
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border border-violet-600 bg-violet-200" />
            REM_DEMO
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border border-rose-600 bg-rose-200" />
            IMR_DEMO
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        {/* Fictional Schematic SVG Network */}
        <div className="overflow-x-auto rounded-2xl border border-rg-blue/60 bg-gradient-to-br from-white/95 via-rg-blue-soft/35 to-rg-lavender-soft/35 p-3 xl:col-span-8">
          <svg
            viewBox="0 0 760 220"
            className="h-auto w-full min-w-[560px]"
            role="img"
            aria-label="Fictional synthetic railway corridor diagram showing virtual rail and weld specimens"
          >
            {/* Subtle background guide grid */}
            <defs>
              <pattern id="rgNetGrid" width="38" height="38" patternUnits="userSpaceOnUse">
                <path d="M 38 0 L 0 0 0 38" fill="none" stroke="#dbeafe" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect width="760" height="220" rx="14" fill="url(#rgNetGrid)" opacity="0.65" />

            {/* Virtual Root Hub */}
            <rect
              x="18"
              y="84"
              width="96"
              height="52"
              rx="14"
              fill="#ffffff"
              stroke="#2563eb"
              strokeWidth="1.8"
            />
            <text x="66" y="106" textAnchor="middle" fontSize="11" fontWeight="700" fill="#1e293b">
              VIRTUAL HUB
            </text>
            <text x="66" y="122" textAnchor="middle" fontSize="9" fill="#64748b">
              {specimens[0]?.batch_code}
            </text>

            {divisions.map(([divName, nodes], dIdx) => {
              const laneY =
                divisions.length === 1
                  ? 110
                  : divisions.length === 2
                    ? dIdx === 0
                      ? 66
                      : 154
                    : 46 + dIdx * 64;
              const startX = 166;
              const endX = 724;
              const step =
                nodes.length > 1 ? (endX - (startX + 64)) / (nodes.length - 1) : 0;

              return (
                <g key={divName}>
                  {/* Branch from Hub to Division */}
                  <path
                    d={`M 114 110 C 138 110, 140 ${laneY}, ${startX - 18} ${laneY}`}
                    fill="none"
                    stroke="#93c5fd"
                    strokeWidth="2.4"
                  />
                  {/* Corridor rail track line */}
                  <line
                    x1={startX + 34}
                    y1={laneY}
                    x2={endX}
                    y2={laneY}
                    stroke="#cbd5e1"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <line
                    x1={startX + 34}
                    y1={laneY}
                    x2={endX}
                    y2={laneY}
                    stroke="#60a5fa"
                    strokeWidth="1.5"
                    strokeDasharray="6 4"
                  />
                  {/* Division Pill */}
                  <rect
                    x={startX - 18}
                    y={laneY - 16}
                    width="56"
                    height="32"
                    rx="10"
                    fill="#eff6ff"
                    stroke="#60a5fa"
                    strokeWidth="1.5"
                  />
                  <text
                    x={startX + 10}
                    y={laneY + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="#1e40af"
                  >
                    {divName}
                  </text>

                  {/* Clickable Virtual Specimen Nodes */}
                  {nodes.map((sp, sIdx) => {
                    const cx = nodes.length > 1 ? startX + 64 + sIdx * step : startX + 200;
                    const isSelected = active?.id === sp.id;
                    const isWeld = sp.specimen_type.includes("WELD");
                    const tone = severityColor(sp.latest_severity);
                    const shortLabel = sp.specimen_code.split("-").slice(-1)[0] ?? sp.specimen_code;
                    return (
                      <g
                        key={sp.id}
                        className="cursor-pointer"
                        onClick={() => {
                          setSelectedId(sp.id);
                          onSyncSpecimen?.(sp.id, sp.batch_id, sp.specimen_code);
                        }}
                        role="button"
                        tabIndex={0}
                        aria-label={`Select virtual specimen ${sp.specimen_code}`}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(sp.id);
                          }
                        }}
                      >
                        {isSelected && (
                          <circle
                            cx={cx}
                            cy={laneY}
                            r="18"
                            fill="none"
                            stroke="#2563eb"
                            strokeWidth="2"
                            strokeDasharray="3 2"
                          />
                        )}
                        {isWeld ? (
                          <rect
                            x={cx - 10}
                            y={laneY - 10}
                            width="20"
                            height="20"
                            rx="4"
                            transform={`rotate(45 ${cx} ${laneY})`}
                            fill={tone.fill}
                            stroke={tone.stroke}
                            strokeWidth={isSelected ? "2.6" : "1.8"}
                          />
                        ) : (
                          <circle
                            cx={cx}
                            cy={laneY}
                            r="11"
                            fill={tone.fill}
                            stroke={tone.stroke}
                            strokeWidth={isSelected ? "2.6" : "1.8"}
                          />
                        )}
                        <text
                          x={cx}
                          y={laneY + 3.5}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fill="#1e293b"
                        >
                          {shortLabel}
                        </text>
                        <text
                          x={cx}
                          y={laneY + 28}
                          textAnchor="middle"
                          fontSize="8"
                          fill="#475569"
                        >
                          {sp.latest_size_index !== null ? `${sp.latest_size_index.toFixed(0)} idx` : "—"}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
          <p className="mt-1.5 text-center text-[10px] font-medium text-rg-muted">
            Circle = Virtual Plain Rail · Diamond = Virtual Weld · Fictional coordinates only (not live railway locations)
          </p>
        </div>

        {/* Selected Virtual Specimen Details & Deep Links */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/85 p-4 xl:col-span-4">
          {active && (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-rg-ink">
                    {active.specimen_code}
                  </span>
                  <StatusBadge tone={severityColor(active.latest_severity).badge}>
                    {active.latest_severity}
                  </StatusBadge>
                </div>
                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-rg-muted">Type</dt>
                    <dd className="font-semibold text-rg-ink">{active.specimen_type}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-rg-muted">Division / Corridor</dt>
                    <dd className="font-semibold text-rg-ink">
                      {active.division_scope} · {active.corridor_label}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-rg-muted">Pattern Profile</dt>
                    <dd className="font-mono text-[11px] text-rg-primary">
                      {active.pattern_profile}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-rg-muted">Latest Size Index</dt>
                    <dd className="font-mono font-bold text-rg-ink">
                      {active.latest_size_index !== null
                        ? `${active.latest_size_index.toFixed(2)} (dim.)`
                        : "Missing (NULL)"}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (onSelectSpecimenForTwin) {
                      onSelectSpecimenForTwin(active.id, active.batch_id, active.specimen_code);
                    } else {
                      onNavigate("digital_twin");
                    }
                  }}
                  className="rg-btn-primary !py-2 !text-xs"
                >
                  Open Specimen in 3D Twin →
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSyncSpecimen?.(active.id, active.batch_id, active.specimen_code);
                      onNavigate("trends");
                    }}
                    className="rg-btn-secondary !px-2.5 !py-1.5 !text-[11px]"
                  >
                    Growth Analytics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSyncSpecimen?.(active.id, active.batch_id, active.specimen_code);
                      onNavigate("agents");
                    }}
                    className="rg-btn-secondary !px-2.5 !py-1.5 !text-[11px]"
                  >
                    AI Agents
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </GlassCard>
  );
}
