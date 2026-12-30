import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  createLocation,
  fetchDivisions,
  fetchLocationHierarchy,
  fetchLocations,
  seedVirtualHierarchy,
} from "../api";
import type { LocationTreeNode, TrackLocation, UserProfile } from "../types";

interface LocationHierarchyViewProps {
  user: UserProfile;
  onViewAssetsAtLocation: (locationId: string) => void;
}

const LEVEL_STYLES: Record<string, string> = {
  ZONE: "bg-rg-lavender text-rg-lavender-accent",
  DIVISION: "bg-rg-blue text-rg-blue-accent",
  SECTION: "bg-cyan-100 text-cyan-800",
  BLOCK: "bg-rg-mint text-rg-mint-accent",
};

export function LocationHierarchyView({
  user,
  onViewAssetsAtLocation,
}: LocationHierarchyViewProps) {
  const [tree, setTree] = useState<LocationTreeNode[]>([]);
  const [flat, setFlat] = useState<TrackLocation[]>([]);
  const [divisions, setDivisions] = useState<string[]>(["NR", "CR"]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const canWrite = user.permissions.includes("assets:write");

  // Create form state
  const [locCode, setLocCode] = useState("");
  const [locName, setLocName] = useState("");
  const [level, setLevel] = useState<"ZONE" | "DIVISION" | "SECTION" | "BLOCK">("BLOCK");
  const [division, setDivision] = useState("NR");
  const [parentId, setParentId] = useState("");
  const [trackLine, setTrackLine] = useState<"UP" | "DOWN" | "SINGLE" | "NA">("UP");
  const [sensitivity, setSensitivity] = useState("STANDARD");
  const [isRestricted, setIsRestricted] = useState(false);
  const [clearance, setClearance] = useState(1);

  const loadTree = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [t, f, divs] = await Promise.all([
        fetchLocationHierarchy(),
        fetchLocations(),
        fetchDivisions(),
      ]);
      setTree(t);
      setFlat(f);
      const allowed = user.division_scopes.includes("*")
        ? divs
        : divs.filter((d) => user.division_scopes.includes(d));
      const choices = allowed.length > 0 ? allowed : divs;
      setDivisions(choices);
      setDivision((prev) => (choices.includes(prev) ? prev : (choices[0] ?? "NR")));
      const autoExpand: Record<string, boolean> = {};
      for (const node of f) {
        autoExpand[node.id] = true;
      }
      setExpanded((prev) => ({ ...autoExpand, ...prev }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load track hierarchy.");
    } finally {
      setLoading(false);
    }
  }, [user.division_scopes]);

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  async function handleSeed() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await seedVirtualHierarchy();
      setNotice(res.message);
      await loadTree();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Seeding virtual hierarchy failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createLocation({
        location_code: locCode.trim().toUpperCase(),
        parent_id: parentId || null,
        hierarchy_level: level,
        division_scope: division,
        name: locName.trim(),
        track_line: trackLine,
        sensitivity_tag: sensitivity,
        is_restricted: isRestricted,
        required_clearance: clearance,
      });
      setNotice(`Created virtual location ${created.location_code}.`);
      setShowCreate(false);
      setLocCode("");
      setLocName("");
      await loadTree();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create location.");
    } finally {
      setBusy(false);
    }
  }

  function toggleNode(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function renderNode(node: LocationTreeNode, depth = 0) {
    const isOpen = expanded[node.id] ?? true;
    const hasChildren = node.children.length > 0;
    return (
      <div key={node.id} className={depth > 0 ? "ml-4 border-l border-blue-100 pl-3 sm:ml-6" : ""}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/85 px-4 py-3 transition hover:border-blue-200">
          <div className="flex min-w-0 items-center gap-2.5">
            {hasChildren ? (
              <button
                type="button"
                aria-label={isOpen ? `Collapse ${node.location_code}` : `Expand ${node.location_code}`}
                onClick={() => toggleNode(node.id)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 hover:bg-blue-100 hover:text-blue-700"
              >
                {isOpen ? "−" : "+"}
              </button>
            ) : (
              <span className="h-6 w-6 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    LEVEL_STYLES[node.hierarchy_level] ?? "bg-slate-100 text-slate-700"
                  }`}
                >
                  {node.hierarchy_level}
                </span>
                <span className="font-mono text-xs font-semibold text-rg-ink">
                  {node.location_code}
                </span>
                <span className="truncate text-sm font-medium text-slate-700">{node.name}</span>
                {node.is_restricted && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                    Restricted · L{node.required_clearance}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Division {node.division_scope} · Line {node.track_line} · {node.sensitivity_tag} ·{" "}
                <span className="uppercase">{node.data_source_type}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {node.hierarchy_level === "BLOCK" && (
              <>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-blue-700">
                  {node.asset_count} {node.asset_count === 1 ? "asset" : "assets"}
                </span>
                <button
                  type="button"
                  onClick={() => onViewAssetsAtLocation(node.id)}
                  className="rg-btn-secondary !px-2.5 !py-1 !text-xs"
                >
                  View Assets
                </button>
              </>
            )}
          </div>
        </div>

        {hasChildren && isOpen && node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-rg-ink">
              Authorized Virtual Track Hierarchy
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Fictional zones, divisions, corridors, and blocks filtered server-side by your ABAC
              division scope and clearance level. Real railway defect locations are never exposed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canWrite && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSeed()}
                  className="rg-btn-secondary !text-xs"
                >
                  Seed Virtual Demo
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="rg-btn-primary !text-xs"
                >
                  Add Location
                </button>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-slate-500">Loading track hierarchy…</p>
        ) : tree.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-600">
            No authorized virtual track locations found yet.
            {canWrite ? " Click 'Seed Virtual Demo' to populate sample fictional corridors." : ""}
          </div>
        ) : (
          <div className="mt-5 space-y-2">{tree.map((root) => renderNode(root))}</div>
        )}
      </section>

      {showCreate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-loc-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreate}
            className="rg-glass-strong w-full max-w-lg space-y-3.5 rounded-3xl p-6"
          >
            <h3 id="create-loc-title" className="text-lg font-bold text-rg-ink">
              Create Virtual Location Node
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="loc-code" className="mb-1 block text-xs font-semibold text-slate-700">
                  Location Code
                </label>
                <input
                  id="loc-code"
                  value={locCode}
                  onChange={(e) => setLocCode(e.target.value)}
                  placeholder="BLK-V-NR-B01"
                  className="rg-input font-mono"
                  required
                />
              </div>
              <div>
                <label htmlFor="loc-level" className="mb-1 block text-xs font-semibold text-slate-700">
                  Hierarchy Level
                </label>
                <select
                  id="loc-level"
                  value={level}
                  onChange={(e) =>
                    setLevel(e.target.value as "ZONE" | "DIVISION" | "SECTION" | "BLOCK")
                  }
                  className="rg-input"
                >
                  <option value="ZONE">ZONE</option>
                  <option value="DIVISION">DIVISION</option>
                  <option value="SECTION">SECTION</option>
                  <option value="BLOCK">BLOCK</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="loc-name" className="mb-1 block text-xs font-semibold text-slate-700">
                  Virtual Name
                </label>
                <input
                  id="loc-name"
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="Virtual Block NR-B01"
                  className="rg-input"
                  required
                />
              </div>
              <div>
                <label htmlFor="loc-div" className="mb-1 block text-xs font-semibold text-slate-700">
                  Division Scope
                </label>
                <select
                  id="loc-div"
                  value={division}
                  onChange={(e) => setDivision(e.target.value)}
                  className="rg-input"
                >
                  {divisions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="loc-parent" className="mb-1 block text-xs font-semibold text-slate-700">
                  Parent Node
                </label>
                <select
                  id="loc-parent"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className="rg-input"
                >
                  <option value="">None (Root)</option>
                  {flat.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.location_code} ({f.hierarchy_level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="loc-line" className="mb-1 block text-xs font-semibold text-slate-700">
                  Track Line
                </label>
                <select
                  id="loc-line"
                  value={trackLine}
                  onChange={(e) =>
                    setTrackLine(e.target.value as "UP" | "DOWN" | "SINGLE" | "NA")
                  }
                  className="rg-input"
                >
                  <option value="UP">UP</option>
                  <option value="DOWN">DOWN</option>
                  <option value="SINGLE">SINGLE</option>
                  <option value="NA">NA</option>
                </select>
              </div>
              <div>
                <label htmlFor="loc-sens" className="mb-1 block text-xs font-semibold text-slate-700">
                  Sensitivity Tag
                </label>
                <select
                  id="loc-sens"
                  value={sensitivity}
                  onChange={(e) => setSensitivity(e.target.value)}
                  className="rg-input"
                >
                  <option value="STANDARD">STANDARD</option>
                  <option value="BRIDGE_ZONE">BRIDGE_ZONE</option>
                  <option value="TUNNEL_ZONE">TUNNEL_ZONE</option>
                  <option value="RAIL_END_ZONE">RAIL_END_ZONE</option>
                  <option value="RESTRICTED_DEMO">RESTRICTED_DEMO</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={isRestricted}
                  onChange={(e) => setIsRestricted(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                Restricted record
              </label>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Clearance:</span>
                <select
                  aria-label="Required clearance level"
                  value={clearance}
                  onChange={(e) => setClearance(Number(e.target.value))}
                  className="rg-input !w-24 !py-1.5"
                >
                  <option value={1}>L1</option>
                  <option value={2}>L2</option>
                  <option value={3}>L3</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rg-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rg-btn-primary">
                {busy ? "Creating…" : "Create Location"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
