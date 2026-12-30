import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  decideHumanReview,
  downloadCentralReport,
  fetchHumanReviews,
  fetchReportCatalog,
} from "../api";
import type { HumanReviewItem, ReportCatalogItem, UserProfile } from "../types";
import { AlertBanner, EmptyState, GlassCard, StatusBadge, TabBar } from "./ui";

interface ReportsViewProps {
  user: UserProfile;
  initialBatchId?: string | null;
  initialSearch?: string | null;
}

type RepTab = "catalog" | "reviews";

const TYPE_TONE: Record<string, "blue" | "lavender" | "mint" | "amber"> = {
  provenance: "mint",
  comparison: "blue",
  trend: "lavender",
  model: "amber",
};

export function ReportsView({
  user,
  initialBatchId = null,
  initialSearch = null,
}: ReportsViewProps) {
  const canReview = user.permissions.includes("review:write");
  const [tab, setTab] = useState<RepTab>("catalog");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [search, setSearch] = useState(initialSearch ?? "");
  const [batchFilter, setBatchFilter] = useState(initialBatchId ?? "ALL");

  useEffect(() => {
    setSearch(initialSearch ?? "");
  }, [initialSearch]);

  useEffect(() => {
    setBatchFilter(initialBatchId ?? "ALL");
    if (initialBatchId) {
      setSearch("");
    }
  }, [initialBatchId]);
  const [items, setItems] = useState<ReportCatalogItem[]>([]);
  const [reviews, setReviews] = useState<HumanReviewItem[]>([]);
  const [rationales, setRationales] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    try {
      const res = await fetchReportCatalog({
        report_type: typeFilter,
        // Never combine an outdated text search with an explicit batch_id filter automatically
        search,
        batch_id: batchFilter,
      });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load reports.");
    }
  }, [typeFilter, search, batchFilter]);

  const loadReviews = useCallback(async () => {
    try {
      setReviews(await fetchHumanReviews());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load review queue.");
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    void loadReviews();
  }, [loadCatalog, loadReviews]);

  async function handleExport(item: ReportCatalogItem, format: "pdf" | "csv" | "json") {
    setError(null);
    try {
      await downloadCentralReport(item.report_type, item.id, item.code, format);
      setNotice(`Downloaded ${item.code}_${item.report_type}.${format} with provenance watermark.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Export failed.");
    }
  }

  async function handleReviewDecision(
    reviewId: string,
    decision: "ACKNOWLEDGED" | "DISMISSED_ARTIFACT",
  ) {
    const text = (rationales[reviewId] ?? "").trim();
    if (text.length < 5) {
      setError("Enter a rationale (at least 5 characters) before submitting your review decision.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await decideHumanReview(reviewId, decision, text);
      setNotice(`Updated human review record to ${decision} (demo review — not certification).`);
      await loadReviews();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Review update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <GlassCard>
        <StatusBadge tone="lavender">DEMO REPORTS &amp; REVIEWS · NOT ENGINEERING CERTIFICATION</StatusBadge>
        <h2 className="mt-2 text-lg font-bold text-rg-ink">
          Centralized Research Reports &amp; Human Review Console
        </h2>
        <p className="mt-1 text-xs text-rg-muted">
          Download watermarked PDF, formula-neutralized CSV, and structured JSON reports separating
          synthetic observations, unvalidated model outputs, and human review status.
        </p>
        {error && <AlertBanner tone="error" className="mt-3">{error}</AlertBanner>}
        {notice && <AlertBanner tone="success" className="mt-3">{notice}</AlertBanner>}
      </GlassCard>

      <TabBar<RepTab>
        ariaLabel="Reports sections"
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: "catalog", label: `Report Catalog (${items.length})` },
          { id: "reviews", label: `Human Review Queue (${reviews.length})` },
        ]}
      />

      {tab === "catalog" && (
        <GlassCard>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              placeholder="Search code, title, or summary…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rg-input !w-64 !py-1.5 !text-xs"
            />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rg-input !w-44 !py-1.5 !text-xs"
            >
              <option value="ALL">All Report Types</option>
              <option value="provenance">Dataset Provenance</option>
              <option value="comparison">Inspection Comparison</option>
              <option value="trend">Trend Analysis</option>
              <option value="model">ML Model Evaluation</option>
            </select>
          </div>

          {items.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="No matching reports yet"
                description="Generate synthetic datasets or run Comparison, Trend, or ML Forecast analyses to populate downloadable PDF/CSV/JSON reports."
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-rg-muted">
                    <th className="py-2.5 pr-3">Code / Title</th>
                    <th className="py-2.5 pr-3">Type</th>
                    <th className="py-2.5 pr-3">Validation Status</th>
                    <th className="py-2.5 pr-3">Summary</th>
                    <th className="py-2.5 text-right">Exports</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it) => (
                    <tr key={`${it.report_type}-${it.id}`} className="hover:bg-rg-blue-soft/40">
                      <td className="py-2.5 pr-3">
                        <p className="font-mono font-bold text-rg-ink">{it.code}</p>
                        <p className="text-[11px] text-rg-muted">{it.title}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge tone={TYPE_TONE[it.report_type] ?? "blue"}>
                          {it.report_type}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[10px] text-rg-muted">
                        {it.validation_status}
                      </td>
                      <td className="py-2.5 pr-3 text-rg-muted">{it.summary}</td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleExport(it, "pdf")}
                            className="rounded-lg border border-rg-blue bg-rg-blue/60 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-rg-blue"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExport(it, "csv")}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rg-ink hover:bg-slate-50"
                          >
                            CSV
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExport(it, "json")}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rg-ink hover:bg-slate-50"
                          >
                            JSON
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      )}

      {tab === "reviews" && (
        <GlassCard>
          <h3 className="text-sm font-bold text-rg-ink">Human Review Records</h3>
          {reviews.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="Review queue is empty"
                description="Flag a track from Trend Analysis or review an ambiguous match from Run Comparison to add an item here."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {reviews.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-rg-ink">
                      {r.specimen_code ?? r.specimen_id.slice(0, 8)} · {r.division_scope}
                    </span>
                    <StatusBadge
                      tone={
                        r.review_status === "ACKNOWLEDGED"
                          ? "mint"
                          : r.review_status === "DISMISSED_ARTIFACT"
                            ? "slate"
                            : "amber"
                      }
                    >
                      {r.review_status}
                    </StatusBadge>
                  </div>
                  <p className="mt-1.5 text-rg-muted">{r.rationale}</p>
                  {canReview && r.review_status === "PENDING_REVIEW" && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <input
                        type="text"
                        placeholder="Decision rationale (min 5 chars)…"
                        value={rationales[r.id] ?? ""}
                        onChange={(e) =>
                          setRationales((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        className="rg-input !w-72 !py-1.5 !text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewDecision(r.id, "ACKNOWLEDGED")}
                        className="rg-btn-primary !py-1.5 !text-xs"
                      >
                        Acknowledge
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewDecision(r.id, "DISMISSED_ARTIFACT")}
                        className="rg-btn-secondary !py-1.5 !text-xs"
                      >
                        Dismiss Artifact
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}
    </div>
  );
}
export default ReportsView;
