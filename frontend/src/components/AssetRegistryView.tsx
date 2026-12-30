import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  addAssetMaintenance,
  archiveAsset,
  createAsset,
  fetchAssetProfile,
  fetchAssets,
  fetchDivisions,
  fetchLocations,
  updateAsset,
} from "../api";
import type {
  AssetListResponse,
  AssetProfile,
  TrackLocation,
  UserProfile,
} from "../types";

interface AssetRegistryViewProps {
  user: UserProfile;
  initialLocationId: string | null;
}

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: "bg-rg-mint text-rg-mint-accent",
  MONITORED: "bg-amber-100 text-amber-800",
  SCHEDULED_REPLACEMENT: "bg-rose-100 text-rose-800",
  REPLACED: "bg-slate-200 text-slate-700",
  ARCHIVED: "bg-slate-100 text-slate-500",
};

const VERIFY_STYLE: Record<string, string> = {
  ENGINEER_VERIFIED: "bg-rg-mint text-rg-mint-accent",
  PENDING_REVIEW: "bg-rg-blue text-rg-blue-accent",
  UNVERIFIED: "bg-slate-100 text-slate-600",
};

export function AssetRegistryView({ user, initialLocationId }: AssetRegistryViewProps) {
  const [data, setData] = useState<AssetListResponse | null>(null);
  const [locations, setLocations] = useState<TrackLocation[]>([]);
  const [divisions, setDivisions] = useState<string[]>([]);
  const [profile, setProfile] = useState<AssetProfile | null>(null);

  const [query, setQuery] = useState("");
  const [divFilter, setDivFilter] = useState("");
  const [locFilter, setLocFilter] = useState(initialLocationId ?? "");
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const pageSize = 10;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newCode, setNewCode] = useState("");
  const [newLocId, setNewLocId] = useState("");
  const [newClass, setNewClass] = useState<"PLAIN_RAIL" | "AT_WELD" | "FB_WELD" | "SWITCH_CROSSING_VIRTUAL">("AT_WELD");
  const [newSide, setNewSide] = useState<"LH" | "RH" | "BOTH">("LH");
  const [newChainage, setNewChainage] = useState(115.0);
  const [newNotes, setNewNotes] = useState("");

  // Maintenance form state inside profile
  const [mntType, setMntType] = useState("PREVENTIVE_CHECK");
  const [mntSummary, setMntSummary] = useState("");

  const canWrite = user.permissions.includes("assets:write");

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, locList, divList] = await Promise.all([
        fetchAssets({
          q: query.trim() || undefined,
          division_scope: divFilter || undefined,
          location_id: locFilter || undefined,
          asset_class: classFilter || undefined,
          lifecycle_status: statusFilter || undefined,
          include_archived: includeArchived,
          limit: pageSize,
          offset,
        }),
        fetchLocations(),
        fetchDivisions(),
      ]);
      setData(res);
      setLocations(locList);
      setDivisions(divList);
      if (!newLocId) {
        const firstBlock = locList.find((l) => l.hierarchy_level === "BLOCK") ?? locList[0];
        if (firstBlock) setNewLocId(firstBlock.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load asset registry.");
    } finally {
      setLoading(false);
    }
  }, [query, divFilter, locFilter, classFilter, statusFilter, includeArchived, offset, newLocId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function openProfile(assetId: string) {
    setError(null);
    setNotice(null);
    try {
      const p = await fetchAssetProfile(assetId);
      setProfile(p);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open asset profile.");
    }
  }

  async function handleCreateAsset(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createAsset({
        asset_code: newCode.trim().toUpperCase(),
        location_id: newLocId,
        asset_class: newClass,
        rail_side: newSide,
        chainage_index: newChainage,
        profile_label: "VIRTUAL-60KG-SIM",
        lifecycle_status: "ACTIVE",
        verification_status: "PENDING_REVIEW",
        is_restricted: false,
        required_clearance: 1,
        notes: newNotes.trim(),
      });
      setNotice(`Registered virtual asset ${created.asset_code}.`);
      setShowCreate(false);
      setNewCode("");
      setNewNotes("");
      await loadList();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create asset.");
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickUpdate(
    assetId: string,
    payload: { lifecycle_status?: string; verification_status?: string },
    msg: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      const updated = await updateAsset(assetId, payload);
      setProfile(updated);
      setNotice(msg);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(assetId: string) {
    setBusy(true);
    setError(null);
    try {
      const archived = await archiveAsset(assetId);
      setProfile(archived);
      setNotice(`Asset ${archived.asset_code} soft-archived; lineage preserved.`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Archive failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogMaintenance(e: FormEvent) {
    e.preventDefault();
    if (!profile || mntSummary.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      await addAssetMaintenance(profile.id, {
        event_type: mntType,
        summary: mntSummary.trim(),
      });
      setMntSummary("");
      setNotice("Maintenance timeline event recorded.");
      const refreshed = await fetchAssetProfile(profile.id);
      setProfile(refreshed);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to log maintenance.");
    } finally {
      setBusy(false);
    }
  }

  if (profile) {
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
              <button
                type="button"
                onClick={() => setProfile(null)}
                className="mb-2 text-xs font-semibold text-blue-700 hover:underline"
              >
                ← Back to Asset Registry
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-mono text-xl font-bold text-rg-ink">{profile.asset_code}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    STATUS_STYLE[profile.lifecycle_status] ?? "bg-slate-100 text-slate-700"
                  }`}
                >
                  {profile.lifecycle_status}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    VERIFY_STYLE[profile.verification_status] ?? "bg-slate-100 text-slate-700"
                  }`}
                >
                  {profile.verification_status}
                </span>
                {profile.is_restricted && (
                  <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                    Restricted · L{profile.required_clearance}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                {profile.location_breadcrumb.join("  ›  ")}
              </p>
            </div>

            {canWrite && profile.lifecycle_status !== "ARCHIVED" && (
              <div className="flex flex-wrap gap-2">
                {profile.verification_status !== "ENGINEER_VERIFIED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleQuickUpdate(
                        profile.id,
                        { verification_status: "ENGINEER_VERIFIED" },
                        `Marked ${profile.asset_code} as Engineer Verified.`,
                      )
                    }
                    className="rg-btn-primary !px-3 !py-1.5 !text-xs"
                  >
                    Mark Verified
                  </button>
                )}
                {profile.lifecycle_status === "ACTIVE" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleQuickUpdate(
                        profile.id,
                        { lifecycle_status: "MONITORED" },
                        `Set ${profile.asset_code} lifecycle to MONITORED.`,
                      )
                    }
                    className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
                  >
                    Set Monitored
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleArchive(profile.id)}
                  className="rg-btn-danger"
                >
                  Archive
                </button>
              </div>
            )}
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-white/80 p-3.5 text-xs">
              <p className="text-slate-500">Classification</p>
              <p className="mt-0.5 font-bold text-rg-ink">{profile.asset_class}</p>
            </div>
            <div className="rounded-xl bg-white/80 p-3.5 text-xs">
              <p className="text-slate-500">Chainage Index / Side</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">
                {profile.chainage_index} · {profile.rail_side}
              </p>
            </div>
            <div className="rounded-xl bg-white/80 p-3.5 text-xs">
              <p className="text-slate-500">Virtual Profile</p>
              <p className="mt-0.5 font-mono font-bold text-rg-ink">{profile.profile_label}</p>
            </div>
            <div className="rounded-xl bg-violet-50/80 p-3.5 text-xs">
              <p className="text-violet-700">Data Provenance</p>
              <p className="mt-0.5 font-bold uppercase text-violet-950">
                {profile.data_source_type}
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl bg-amber-50/90 px-3.5 py-2.5 text-[11px] text-amber-900">
            {profile.disclaimer}
          </p>
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-12">
          <section className="rg-glass rounded-2xl p-6 lg:col-span-6">
            <h3 className="text-base font-bold text-rg-ink">Maintenance History Timeline</h3>
            {canWrite && (
              <form onSubmit={handleLogMaintenance} className="mt-4 space-y-2.5 rounded-2xl bg-white/75 p-4">
                <select
                  aria-label="Maintenance event type"
                  value={mntType}
                  onChange={(e) => setMntType(e.target.value)}
                  className="rg-input"
                >
                  <option value="PREVENTIVE_CHECK">PREVENTIVE_CHECK</option>
                  <option value="CLAMP_PROTECTION">CLAMP_PROTECTION</option>
                  <option value="REPLACEMENT_RECORDED">REPLACEMENT_RECORDED</option>
                  <option value="VERIFICATION_NOTE">VERIFICATION_NOTE</option>
                </select>
                <input
                  type="text"
                  placeholder="Enter maintenance note (human-reviewed)…"
                  value={mntSummary}
                  onChange={(e) => setMntSummary(e.target.value)}
                  className="rg-input"
                  required
                />
                <button type="submit" disabled={busy} className="rg-btn-primary !text-xs">
                  Log Maintenance Event
                </button>
              </form>
            )}

            <div className="mt-4 space-y-2.5">
              {profile.maintenance_events.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-emerald-100 bg-white/85 px-4 py-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-800">{m.event_type}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(m.event_date).toISOString().slice(0, 10)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700">{m.summary}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rg-glass rounded-2xl p-6 lg:col-span-6">
            <h3 className="text-base font-bold text-rg-ink">
              Linked USFD Inspection Observations ({profile.linked_observations.length})
            </h3>
            {profile.linked_observations.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                No virtual specimen observations are currently linked to this asset.
              </p>
            ) : (
              <div className="mt-4 space-y-2">
                {profile.linked_observations.map((obs) => (
                  <div
                    key={obs.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-white/85 px-4 py-3 text-xs"
                  >
                    <span className="font-mono font-semibold text-rg-ink">
                      R{obs.run_sequence ?? "?"} · {obs.obs_code}
                    </span>
                    <span className="tabular-nums font-mono text-slate-700">
                      Size {obs.size_index ?? "—"} · Amp {obs.amplitude_index ?? "—"} ·{" "}
                      {obs.severity_label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  const counts = data?.summary_counts ?? { total: 0, active: 0, monitored: 0, verified: 0 };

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

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Authorized Assets
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-rg-ink">{counts.total}</p>
        </div>
        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Active</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-900">
            {counts.active}
          </p>
        </div>
        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
            Monitored / Scheduled
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-900">
            {counts.monitored}
          </p>
        </div>
        <div className="rg-glass rounded-2xl p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
            Engineer Verified
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-blue-900">
            {counts.verified}
          </p>
        </div>
      </div>

      <section className="rg-glass rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-rg-ink">Rail & Weld Asset Registry</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Scoped by division, clearance level, and lifecycle state. Human verification required.
            </p>
          </div>
          {canWrite && (
            <button
              type="button"
              disabled={locations.length === 0}
              onClick={() => setShowCreate(true)}
              className="rg-btn-primary !text-xs"
            >
              Register Asset
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            aria-label="Search assets"
            placeholder="Search code, profile, notes…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOffset(0);
            }}
            className="rg-input lg:col-span-2"
          />
          <select
            aria-label="Filter by division"
            value={divFilter}
            onChange={(e) => {
              setDivFilter(e.target.value);
              setOffset(0);
            }}
            className="rg-input"
          >
            <option value="">All Divisions</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by asset class"
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setOffset(0);
            }}
            className="rg-input"
          >
            <option value="">All Classes</option>
            <option value="PLAIN_RAIL">PLAIN_RAIL</option>
            <option value="AT_WELD">AT_WELD</option>
            <option value="FB_WELD">FB_WELD</option>
            <option value="SWITCH_CROSSING_VIRTUAL">SWITCH_CROSSING_VIRTUAL</option>
          </select>
          <select
            aria-label="Filter by lifecycle status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setOffset(0);
            }}
            className="rg-input"
          >
            <option value="">All Active States</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="MONITORED">MONITORED</option>
            <option value="SCHEDULED_REPLACEMENT">SCHEDULED_REPLACEMENT</option>
            <option value="REPLACED">REPLACED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-slate-600">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setOffset(0);
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              Include archived
            </label>
            {locFilter && (
              <button
                type="button"
                onClick={() => setLocFilter("")}
                className="rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-800 hover:bg-blue-200"
              >
                Clear location filter ×
              </button>
            )}
          </div>
          <span className="font-medium text-slate-500">
            Showing {data?.items.length ?? 0} of {data?.total ?? 0}
          </span>
        </div>

        {loading ? (
          <p className="mt-5 text-sm text-slate-500">Loading asset registry…</p>
        ) : !data || data.items.length === 0 ? (
          <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-600">
            No authorized rail or weld assets match the current filters.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/90">
            <table className="min-w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-3.5 py-3">Asset Code</th>
                  <th className="px-3.5 py-3">Class / Side</th>
                  <th className="px-3.5 py-3">Location</th>
                  <th className="px-3.5 py-3">Chainage</th>
                  <th className="px-3.5 py-3">Lifecycle</th>
                  <th className="px-3.5 py-3">Verification</th>
                  <th className="px-3.5 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-blue-50/40">
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      <span className="font-mono font-semibold text-rg-ink">{a.asset_code}</span>
                      {a.is_restricted && (
                        <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800">
                          L{a.required_clearance}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-700">
                      {a.asset_class} · {a.rail_side}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600">
                      <span className="font-mono text-[11px]">{a.location_code}</span>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 font-mono tabular-nums text-slate-700">
                      {a.chainage_index}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          STATUS_STYLE[a.lifecycle_status] ?? "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {a.lifecycle_status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          VERIFY_STYLE[a.verification_status] ?? "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {a.verification_status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => void openProfile(a.id)}
                        className="rg-btn-secondary !px-2.5 !py-1 !text-[11px]"
                      >
                        Open Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > pageSize && (
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - pageSize))}
              className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={offset + pageSize >= data.total}
              onClick={() => setOffset(offset + pageSize)}
              className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
            >
              Next
            </button>
          </div>
        )}
      </section>

      {showCreate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-asset-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleCreateAsset}
            className="rg-glass-strong w-full max-w-lg space-y-3.5 rounded-3xl p-6"
          >
            <h3 id="create-asset-title" className="text-lg font-bold text-rg-ink">
              Register Virtual Rail / Weld Asset
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ast-code" className="mb-1 block text-xs font-semibold text-slate-700">
                  Asset Code
                </label>
                <input
                  id="ast-code"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="AST-NR-010"
                  className="rg-input font-mono"
                  required
                />
              </div>
              <div>
                <label htmlFor="ast-loc" className="mb-1 block text-xs font-semibold text-slate-700">
                  Location Node
                </label>
                <select
                  id="ast-loc"
                  value={newLocId}
                  onChange={(e) => setNewLocId(e.target.value)}
                  className="rg-input"
                  required
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.location_code} ({l.division_scope})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ast-class" className="mb-1 block text-xs font-semibold text-slate-700">
                  Asset Class
                </label>
                <select
                  id="ast-class"
                  value={newClass}
                  onChange={(e) =>
                    setNewClass(
                      e.target.value as
                        | "PLAIN_RAIL"
                        | "AT_WELD"
                        | "FB_WELD"
                        | "SWITCH_CROSSING_VIRTUAL",
                    )
                  }
                  className="rg-input"
                >
                  <option value="PLAIN_RAIL">PLAIN_RAIL</option>
                  <option value="AT_WELD">AT_WELD</option>
                  <option value="FB_WELD">FB_WELD</option>
                  <option value="SWITCH_CROSSING_VIRTUAL">SWITCH_CROSSING_VIRTUAL</option>
                </select>
              </div>
              <div>
                <label htmlFor="ast-side" className="mb-1 block text-xs font-semibold text-slate-700">
                  Rail Side
                </label>
                <select
                  id="ast-side"
                  value={newSide}
                  onChange={(e) => setNewSide(e.target.value as "LH" | "RH" | "BOTH")}
                  className="rg-input"
                >
                  <option value="LH">LH</option>
                  <option value="RH">RH</option>
                  <option value="BOTH">BOTH</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ast-ch" className="mb-1 block text-xs font-semibold text-slate-700">
                  Chainage Index (dimensionless)
                </label>
                <input
                  id="ast-ch"
                  type="number"
                  step="0.01"
                  value={newChainage}
                  onChange={(e) => setNewChainage(Number(e.target.value))}
                  className="rg-input font-mono"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="ast-notes" className="mb-1 block text-xs font-semibold text-slate-700">
                  Notes
                </label>
                <textarea
                  id="ast-notes"
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="rg-input"
                  placeholder="Virtual asset description (non-operational research fixture)"
                />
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
                {busy ? "Saving…" : "Register Asset"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
