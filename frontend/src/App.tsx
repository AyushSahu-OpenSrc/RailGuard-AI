import { useCallback, useEffect, useState } from "react";

import { clearClientCsrf, fetchMe, fetchPlatformMeta, logoutUser } from "./api";
import { AccountMfaView } from "./components/AccountMfaView";
import { AdminAccessView } from "./components/AdminAccessView";
import { AdminAuditView } from "./components/AdminAuditView";
import { AssetRegistryView } from "./components/AssetRegistryView";
import { AuthViews } from "./components/AuthViews";
import { ComparisonDashboardView } from "./components/ComparisonDashboardView";
import { DatasetsView } from "./components/DatasetsView";
import { HistoricalImportView } from "./components/HistoricalImportView";
import {
  AuditIcon,
  CompareIcon,
  DatabaseIcon,
  HierarchyIcon,
  HistoryIcon,
  LockIcon,
  LogoutIcon,
  MenuIcon,
  RailAssetIcon,
  ShieldIcon,
  TrendIcon,
  UploadIcon,
  UsersIcon,
} from "./components/Icons";
import { InspectionHistoryView } from "./components/InspectionHistoryView";
import { LocationHierarchyView } from "./components/LocationHierarchyView";
import { SecurityOverview } from "./components/SecurityOverview";
import { TrendAnalysisView } from "./components/TrendAnalysisView";
import type { ApiMeta, AppView, UserProfile } from "./types";

interface NavItem {
  id: AppView;
  label: string;
  requiredPermission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Security Overview" },
  { id: "hierarchy", label: "Track Hierarchy", requiredPermission: "assets:read" },
  { id: "assets", label: "Asset Registry", requiredPermission: "assets:read" },
  { id: "imports", label: "Import & Validation", requiredPermission: "analysis:read" },
  { id: "comparisons", label: "Run Comparison", requiredPermission: "analysis:read" },
  { id: "trends", label: "Trend Analysis", requiredPermission: "analysis:read" },
  { id: "datasets", label: "Datasets & Provenance", requiredPermission: "analysis:read" },
  { id: "history", label: "Inspection History", requiredPermission: "analysis:read" },
  { id: "account", label: "Account & MFA" },
  { id: "admin_users", label: "Access Management", requiredPermission: "admin:users:read" },
  { id: "admin_audit", label: "Audit Log", requiredPermission: "admin:audit:read" },
];

const VIEW_TITLES: Record<AppView, string> = {
  overview: "Zero Trust Security Overview",
  hierarchy: "Authorized Virtual Track Hierarchy",
  assets: "Rail & Weld Asset Registry",
  imports: "Historical Import & Validation Pipeline",
  comparisons: "Run-on-Run Comparison & Matching",
  trends: "Defect Growth Trends & Change Detection",
  datasets: "Dataset Management & Provenance",
  history: "Synthetic USFD Inspection History",
  account: "Account, MFA & Active Sessions",
  admin_users: "Access & Scope Management",
  admin_audit: "Tamper-Evident Audit Log",
};

function renderNavIcon(id: AppView) {
  if (id === "overview") return <ShieldIcon className="h-4 w-4" />;
  if (id === "hierarchy") return <HierarchyIcon className="h-4 w-4" />;
  if (id === "assets") return <RailAssetIcon className="h-4 w-4" />;
  if (id === "imports") return <UploadIcon className="h-4 w-4" />;
  if (id === "comparisons") return <CompareIcon className="h-4 w-4" />;
  if (id === "trends") return <TrendIcon className="h-4 w-4" />;
  if (id === "datasets") return <DatabaseIcon className="h-4 w-4" />;
  if (id === "history") return <HistoryIcon className="h-4 w-4" />;
  if (id === "account") return <LockIcon className="h-4 w-4" />;
  if (id === "admin_users") return <UsersIcon className="h-4 w-4" />;
  return <AuditIcon className="h-4 w-4" />;
}

export function App() {
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [activeView, setActiveView] = useState<AppView>("overview");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const refreshProfile = useCallback(async () => {
    const profile = await fetchMe();
    setUser(profile);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([fetchPlatformMeta(controller.signal), fetchMe()])
      .then(([metaRes, meRes]) => {
        if (controller.signal.aborted) return;
        if (metaRes.status === "fulfilled") {
          setMeta(metaRes.value);
        }
        if (meRes.status === "fulfilled") {
          setUser(meRes.value);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitializing(false);
        }
      });
    return () => controller.abort();
  }, []);

  const handleSignedOut = useCallback(() => {
    clearClientCsrf();
    setUser(null);
    setActiveView("overview");
    setDrawerOpen(false);
  }, []);

  async function handleLogoutClick() {
    await logoutUser();
    handleSignedOut();
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) =>
      !item.requiredPermission || (user?.permissions.includes(item.requiredPermission) ?? false),
  );

  const topBanners = (
    <div
      role="status"
      aria-live="polite"
      className="rg-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-rg-lavender px-3 py-1 font-semibold tracking-wide text-rg-lavender-accent">
          SYNTHETIC RESEARCH DATA
        </span>
        <span className="rounded-full bg-rg-blue px-3 py-1 font-semibold tracking-wide text-rg-blue-accent">
          ADVISORY ONLY — HUMAN REVIEW REQUIRED
        </span>
      </div>
      <span className="font-medium text-rg-muted">
        Phase 08 · Growth & Trend Analysis {meta ? `· v${meta.version}` : ""}
      </span>
    </div>
  );

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="rg-glass rounded-3xl px-8 py-6 text-center">
          <p className="text-sm font-semibold text-rg-ink">Initializing RailGuard AI…</p>
          <p className="mt-1 text-xs text-slate-500">Verifying session and security policy</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen px-4 py-6 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-6">
          {topBanners}
          <AuthViews
            apiOnline={meta !== null}
            onAuthenticated={(signedInUser) => {
              setUser(signedInUser);
              setActiveView("overview");
            }}
          />
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-5">
      <div>
        <div className="flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
            <ShieldIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-rg-ink">RailGuard AI</p>
            <p className="text-[11px] font-medium text-slate-500">PS 07 Security Core</p>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="mt-7 space-y-1.5">
          {visibleNav.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setActiveView(item.id);
                  setDrawerOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${
                  active
                    ? "bg-blue-100/90 text-blue-800 shadow-sm"
                    : "text-slate-600 hover:bg-white/80 hover:text-slate-900"
                }`}
              >
                {renderNavIcon(item.id)}
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="rounded-2xl border border-slate-200/75 bg-white/75 p-4">
        <p className="truncate text-sm font-bold text-rg-ink">{user.full_name}</p>
        <p className="truncate text-xs text-slate-500">{user.email}</p>
        <button
          type="button"
          onClick={() => void handleLogoutClick()}
          className="rg-btn-secondary mt-3 w-full !py-2 !text-xs"
        >
          <LogoutIcon className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen px-3 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl gap-5">
        {/* Strictly Light Glass Sidebar (Desktop) */}
        <aside className="rg-glass sticky top-4 hidden h-[calc(100vh-2rem)] w-64 shrink-0 rounded-3xl lg:block">
          {sidebarContent}
        </aside>

        {/* Light Glass Slide-Over Drawer (Tablet/Mobile) */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/15 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
            />
            <aside className="rg-glass-strong relative z-50 h-full w-72 max-w-[85vw]">
              {sidebarContent}
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {topBanners}

          <header className="rg-glass flex items-center justify-between gap-3 rounded-2xl px-5 py-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setDrawerOpen(true)}
                className="rg-btn-secondary !p-2 lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-blue-700">
                  PS 07 · Defect Growth Propagation
                </p>
                <h1 className="text-xl font-bold text-rg-ink sm:text-2xl">
                  {VIEW_TITLES[activeView]}
                </h1>
              </div>
            </div>
            <span className="hidden rounded-full bg-rg-mint px-3 py-1 text-xs font-semibold text-rg-mint-accent sm:inline-flex">
              {user.role}
            </span>
          </header>

          <main className="pb-6">
            {activeView === "overview" && <SecurityOverview user={user} />}
            {activeView === "hierarchy" && user.permissions.includes("assets:read") && (
              <LocationHierarchyView
                user={user}
                onViewAssetsAtLocation={(locId) => {
                  setSelectedLocationId(locId);
                  setActiveView("assets");
                }}
              />
            )}
            {activeView === "assets" && user.permissions.includes("assets:read") && (
              <AssetRegistryView user={user} initialLocationId={selectedLocationId} />
            )}
            {activeView === "imports" && user.permissions.includes("analysis:read") && (
              <HistoricalImportView
                user={user}
                onBatchCommitted={(batchId) => {
                  setSelectedBatchId(batchId);
                  setActiveView("history");
                }}
              />
            )}
            {activeView === "comparisons" && user.permissions.includes("analysis:read") && (
              <ComparisonDashboardView user={user} />
            )}
            {activeView === "trends" && user.permissions.includes("analysis:read") && (
              <TrendAnalysisView user={user} />
            )}
            {activeView === "datasets" && user.permissions.includes("analysis:read") && (
              <DatasetsView
                user={user}
                onOpenHistory={(batchId) => {
                  setSelectedBatchId(batchId);
                  setActiveView("history");
                }}
              />
            )}
            {activeView === "history" && user.permissions.includes("analysis:read") && (
              <InspectionHistoryView initialBatchId={selectedBatchId} />
            )}
            {activeView === "account" && (
              <AccountMfaView
                user={user}
                onUserUpdated={refreshProfile}
                onSignedOut={handleSignedOut}
              />
            )}
            {activeView === "admin_users" && user.permissions.includes("admin:users:read") && (
              <AdminAccessView />
            )}
            {activeView === "admin_audit" && user.permissions.includes("admin:audit:read") && (
              <AdminAuditView />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
