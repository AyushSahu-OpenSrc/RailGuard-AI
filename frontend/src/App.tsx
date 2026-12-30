import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { clearClientCsrf, fetchMe, fetchPlatformMeta, logoutUser } from "./api";
import { AccountMfaView } from "./components/AccountMfaView";
import { AdminAccessView } from "./components/AdminAccessView";
import { AdminAuditView } from "./components/AdminAuditView";
import { AssetRegistryView } from "./components/AssetRegistryView";
import { AuthViews } from "./components/AuthViews";
import { DatasetsView } from "./components/DatasetsView";
import { HistoricalImportView } from "./components/HistoricalImportView";
import { LandingPage } from "./components/LandingPage";
import {
  AuditIcon,
  BellIcon,
  BotIcon,
  BrainIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CompareIcon,
  CubeIcon,
  DatabaseIcon,
  HelpIcon,
  HierarchyIcon,
  HistoryIcon,
  LockIcon,
  LogoutIcon,
  MenuIcon,
  RailAssetIcon,
  ReportIcon,
  SearchIcon,
  ShieldIcon,
  TrendIcon,
  UploadIcon,
  UsersIcon,
} from "./components/Icons";
import { InspectionHistoryView } from "./components/InspectionHistoryView";
import { LocationHierarchyView } from "./components/LocationHierarchyView";
import { SecurityOverview } from "./components/SecurityOverview";
import { StatusBadge } from "./components/ui";
import { ensureGuidedDemoReady, GUIDED_WORKFLOW_STEPS } from "./guidedDemo";
import { JudgeDemoMode } from "./components/JudgeDemoMode";
import type { ApiMeta, AppView, UserProfile } from "./types";

const ComparisonDashboardView = lazy(() =>
  import("./components/ComparisonDashboardView").then((m) => ({
    default: m.ComparisonDashboardView,
  })),
);
const TrendAnalysisView = lazy(() =>
  import("./components/TrendAnalysisView").then((m) => ({
    default: m.TrendAnalysisView,
  })),
);
const PredictionsView = lazy(() => import("./components/PredictionsView"));
const DigitalTwinView = lazy(() => import("./components/DigitalTwinView"));
const AgentsView = lazy(() => import("./components/AgentsView"));
const EvidenceExplorerView = lazy(() => import("./components/EvidenceExplorerView"));
const MaintenanceSimulatorView = lazy(() => import("./components/MaintenanceSimulatorView"));
const ReportsView = lazy(() => import("./components/ReportsView"));
const HelpDemoView = lazy(() => import("./components/HelpDemoView"));

interface NavItem {
  id: AppView;
  label: string;
  group: "Command Center" | "Data & Assets" | "Research Pipeline" | "Security & Admin";
  requiredPermission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Research Overview", group: "Command Center" },
  {
    id: "hierarchy",
    label: "Track Hierarchy",
    group: "Data & Assets",
    requiredPermission: "assets:read",
  },
  {
    id: "assets",
    label: "Asset Registry",
    group: "Data & Assets",
    requiredPermission: "assets:read",
  },
  {
    id: "datasets",
    label: "Datasets & Provenance",
    group: "Data & Assets",
    requiredPermission: "analysis:read",
  },
  {
    id: "imports",
    label: "Import & Validation",
    group: "Data & Assets",
    requiredPermission: "analysis:read",
  },
  {
    id: "history",
    label: "Inspection History",
    group: "Data & Assets",
    requiredPermission: "analysis:read",
  },
  {
    id: "comparisons",
    label: "Run Comparison",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "trends",
    label: "Trend Analysis",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "predictions",
    label: "ML Predictions",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "digital_twin",
    label: "Digital Twin 3D",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "agents",
    label: "AI Research Agents",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "evidence",
    label: "Evidence Explorer",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "simulator",
    label: "Decision Simulator",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "reports",
    label: "Reports & Reviews",
    group: "Research Pipeline",
    requiredPermission: "analysis:read",
  },
  {
    id: "help_demo",
    label: "Help & Guided Demo",
    group: "Command Center",
  },
  { id: "account", label: "Account & MFA", group: "Security & Admin" },
  {
    id: "admin_users",
    label: "Access Management",
    group: "Security & Admin",
    requiredPermission: "admin:users:read",
  },
  {
    id: "admin_audit",
    label: "Audit Log",
    group: "Security & Admin",
    requiredPermission: "admin:audit:read",
  },
];

const GROUP_ORDER: NavItem["group"][] = [
  "Command Center",
  "Data & Assets",
  "Research Pipeline",
  "Security & Admin",
];

const VIEW_TITLES: Record<AppView, string> = {
  overview: "Research & Zero Trust Overview",
  hierarchy: "Authorized Virtual Track Hierarchy",
  assets: "Rail & Weld Asset Registry",
  imports: "Historical Import & Validation Pipeline",
  comparisons: "Run-on-Run Comparison & Matching",
  trends: "Defect Growth Trends & Change Detection",
  predictions: "AI/ML Research Prediction Engine",
  digital_twin: "Interactive Virtual Rail & Weld Digital Twin",
  agents: "Bounded Agentic AI Orchestration",
  evidence: "Research Evidence Explorer & PS 07 Traceability",
  simulator: "Maintenance Decision Support Simulator",
  reports: "Research Reports & Human Review Console",
  help_demo: "Help, Documentation & Guided Demo",
  datasets: "Dataset Management & Provenance",
  history: "Synthetic USFD Inspection History",
  account: "Account, MFA & Active Sessions",
  admin_users: "Access & Scope Management",
  admin_audit: "Tamper-Evident Audit Log",
};

function renderNavIcon(id: AppView) {
  const cls = "h-[18px] w-[18px] shrink-0";
  if (id === "overview") return <ShieldIcon className={cls} />;
  if (id === "hierarchy") return <HierarchyIcon className={cls} />;
  if (id === "assets") return <RailAssetIcon className={cls} />;
  if (id === "imports") return <UploadIcon className={cls} />;
  if (id === "comparisons") return <CompareIcon className={cls} />;
  if (id === "trends") return <TrendIcon className={cls} />;
  if (id === "predictions") return <BrainIcon className={cls} />;
  if (id === "digital_twin") return <CubeIcon className={cls} />;
  if (id === "agents") return <BotIcon className={cls} />;
  if (id === "evidence") return <DatabaseIcon className={cls} />;
  if (id === "simulator") return <TrendIcon className={cls} />;
  if (id === "reports") return <ReportIcon className={cls} />;
  if (id === "help_demo") return <HelpIcon className={cls} />;
  if (id === "datasets") return <DatabaseIcon className={cls} />;
  if (id === "history") return <HistoryIcon className={cls} />;
  if (id === "account") return <LockIcon className={cls} />;
  if (id === "admin_users") return <UsersIcon className={cls} />;
  return <AuditIcon className={cls} />;
}

export function App() {
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [authScreenOpen, setAuthScreenOpen] = useState(false);
  const [autoStartDemoAfterLogin, setAutoStartDemoAfterLogin] = useState(false);
  const [activeView, setActiveView] = useState<AppView>("overview");
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(null);
  const [selectedTwinSpecimenId, setSelectedTwinSpecimenId] = useState<string | null>(null);
  const [selectedTwinStepIdx, setSelectedTwinStepIdx] = useState<number | null>(null);
  const [selectedTwinBatchId, setSelectedTwinBatchId] = useState<string | null>(null);
  const [selectedSpecimenCode, setSelectedSpecimenCode] = useState<string | null>(null);
  const [selectedBatchCode, setSelectedBatchCode] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickSearch, setQuickSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [guidedStepIdx, setGuidedStepIdx] = useState<number | null>(null);
  const [judgeOpen, setJudgeOpen] = useState(false);
  const [judgeStepIdx, setJudgeStepIdx] = useState(0);
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoProgress, setDemoProgress] = useState<string | null>(null);
  const headerActionsRef = useRef<HTMLDivElement>(null);

  const syncSelectedBatch = useCallback(
    (nextBatchId: string | null, nextBatchCode: string | null = null) => {
      const current = selectedBatchId ?? selectedTwinBatchId;
      if (nextBatchId !== current) {
        setSelectedTwinSpecimenId(null);
        setSelectedSpecimenCode(null);
        setSelectedBatchCode(nextBatchCode);
      } else if (nextBatchCode !== null) {
        setSelectedBatchCode(nextBatchCode);
      }
      setSelectedBatchId(nextBatchId);
      setSelectedTwinBatchId(nextBatchId);
    },
    [selectedBatchId, selectedTwinBatchId],
  );

  const handleStartGuidedDemo = useCallback(async () => {
    if (!user) return;
    setDemoBusy(true);
    setDemoProgress("Preparing reproducible synthetic research pipeline…");
    try {
      const res = await ensureGuidedDemoReady(user, (msg) => setDemoProgress(msg));
      setSelectedBatchId(res.batchId);
      setSelectedTwinBatchId(res.batchId);
      setSelectedBatchCode(res.batchCode);
      setSelectedTwinSpecimenId(null);
      setSelectedSpecimenCode(null);
      setDemoProgress(null);
      setGuidedStepIdx(0);
      setActiveView(GUIDED_WORKFLOW_STEPS[0]!.view);
    } catch {
      setDemoProgress("Demo fixtures require analysis/dataset permissions.");
    } finally {
      setDemoBusy(false);
    }
  }, [user]);

  const refreshProfile = useCallback(async () => {
    const profile = await fetchMe();
    setUser(profile);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.allSettled([fetchPlatformMeta(controller.signal), fetchMe()])
      .then(([metaRes, meRes]) => {
        if (controller.signal.aborted) return;
        if (metaRes.status === "fulfilled") setMeta(metaRes.value);
        if (meRes.status === "fulfilled") setUser(meRes.value);
      })
      .finally(() => {
        if (!controller.signal.aborted) setInitializing(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (headerActionsRef.current && !headerActionsRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const handleOpenJudgeMode = useCallback(async () => {
    setJudgeOpen(true);
    setJudgeStepIdx(0);
    setGuidedStepIdx(null);
    if (user && !selectedBatchId && !selectedTwinBatchId) {
      try {
        const res = await ensureGuidedDemoReady(user, () => {});
        syncSelectedBatch(res.batchId, res.batchCode);
      } catch {
        // Non-blocking: Judge Mode still walks through live pages
      }
    }
  }, [user, selectedBatchId, selectedTwinBatchId, syncSelectedBatch]);

  const handleSignedOut = useCallback(() => {
    clearClientCsrf();
    setUser(null);
    setActiveView("overview");
    setGuidedStepIdx(null);
    setJudgeOpen(false);
    setJudgeStepIdx(0);
    setDemoProgress(null);
    setDrawerOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, []);

  async function handleLogoutClick() {
    await logoutUser();
    handleSignedOut();
  }

  const visibleNav = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) =>
          !item.requiredPermission || (user?.permissions.includes(item.requiredPermission) ?? false),
      ),
    [user],
  );

  const searchMatches = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return visibleNav.slice(0, 6);
    return visibleNav.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        VIEW_TITLES[item.id].toLowerCase().includes(q),
    );
  }, [quickSearch, visibleNav]);

  const currentNavMeta = visibleNav.find((n) => n.id === activeView) ?? NAV_ITEMS[0]!;

  const notifications = useMemo(() => {
    if (!user) return [];
    const list: { id: string; title: string; detail: string; tone: "blue" | "lavender" | "mint" | "amber"; action?: AppView }[] = [
      {
        id: "synthetic",
        title: "Synthetic Research Mode",
        detail: "All demo values are dimensionless synthetic records, not field measurements.",
        tone: "lavender",
      },
      {
        id: "advisory",
        title: "Advisory-Only Guardrail",
        detail: "Zero autonomous railway control. Human engineering review is required.",
        tone: "blue",
      },
    ];
    if (!user.mfa_enabled) {
      list.unshift({
        id: "mfa",
        title: "Enable Multi-Factor Auth",
        detail: "Enroll TOTP MFA to strengthen account security.",
        tone: "amber",
        action: "account",
      });
    } else {
      list.push({
        id: "api",
        title: meta ? `API Online (v${meta.version})` : "Session Active",
        detail: "Hash-chained audit logging and RBAC/ABAC boundaries active.",
        tone: "mint",
      });
    }
    return list;
  }, [user, meta]);

  const topBanners = (
    <div
      role="status"
      aria-live="polite"
      className="rg-glass flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone="lavender">SYNTHETIC RESEARCH DATA</StatusBadge>
        <StatusBadge tone="blue">ADVISORY ONLY — HUMAN REVIEW REQUIRED</StatusBadge>
      </div>
      <span className="font-medium text-rg-muted">
        RailGuard AI Research Prototype {meta ? `· v${meta.version}` : ""}
      </span>
    </div>
  );

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="rg-glass rounded-3xl px-8 py-6 text-center">
          <p className="text-sm font-semibold text-rg-ink">Initializing RailGuard AI…</p>
          <p className="mt-1 text-xs text-rg-muted">Verifying session and security policy</p>
        </div>
      </div>
    );
  }

  if (!user) {
    if (!authScreenOpen) {
      return (
        <LandingPage
          apiOnline={meta !== null}
          onOpenLogin={() => {
            setAutoStartDemoAfterLogin(false);
            setAuthScreenOpen(true);
          }}
          onStartDemoLogin={() => {
            setAutoStartDemoAfterLogin(true);
            setAuthScreenOpen(true);
          }}
        />
      );
    }
    return (
      <div className="min-h-screen px-4 py-6 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAuthScreenOpen(false)}
              className="rg-btn-secondary !px-3 !py-1.5 !text-xs"
            >
              ← Back to Landing Page
            </button>
          </div>
          {topBanners}
          {autoStartDemoAfterLogin && (
            <div className="rounded-2xl border border-rg-blue bg-rg-blue-soft/75 px-4 py-2.5 text-xs font-semibold text-blue-900">
              Sign in below to launch the 10-step Guided Demo automatically with reproducible
              synthetic fixtures.
            </div>
          )}
          <AuthViews
            apiOnline={meta !== null}
            onAuthenticated={(signedInUser) => {
              setUser(signedInUser);
              setActiveView("overview");
              if (autoStartDemoAfterLogin && signedInUser.permissions.includes("analysis:read")) {
                setAutoStartDemoAfterLogin(false);
                setGuidedStepIdx(0);
              }
            }}
          />
        </div>
      </div>
    );
  }

  function renderSidebar(activeUser: UserProfile, collapsed: boolean, mobile = false) {
    return (
      <div className="flex h-full flex-col justify-between p-3.5">
        <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
          <div
            className={`flex items-center gap-2.5 px-1.5 py-1 ${collapsed ? "justify-center" : "justify-between"}`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rg-blue bg-rg-blue/60 text-rg-primary">
                <ShieldIcon className="h-5 w-5" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-rg-ink">RailGuard AI</p>
                  <p className="truncate text-[11px] font-medium text-rg-muted">PS 07 Research</p>
                </div>
              )}
            </div>
            {!mobile && (
              <button
                type="button"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                onClick={() => setSidebarCollapsed((c) => !c)}
                className={`rounded-lg border border-slate-200/80 bg-white/80 p-1 text-rg-muted transition hover:border-rg-blue hover:text-rg-primary ${
                  collapsed ? "absolute -right-3 top-6 z-10 shadow-sm" : ""
                }`}
              >
                {collapsed ? (
                  <ChevronRightIcon className="h-3.5 w-3.5" />
                ) : (
                  <ChevronLeftIcon className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>

          <nav aria-label="Primary navigation" className="mt-5 space-y-4">
            {GROUP_ORDER.map((group) => {
              const items = visibleNav.filter((i) => i.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group}>
                  {!collapsed && (
                    <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-widest text-rg-muted/85">
                      {group}
                    </p>
                  )}
                  <div className="space-y-1">
                    {items.map((item) => {
                      const active = activeView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={collapsed ? item.label : undefined}
                          aria-label={collapsed ? item.label : undefined}
                          aria-current={active ? "page" : undefined}
                          onClick={() => {
                            setActiveView(item.id);
                            setDrawerOpen(false);
                          }}
                          className={`flex w-full items-center rounded-xl text-left text-[13px] font-semibold transition duration-150 ${
                            collapsed ? "justify-center px-2 py-2.5" : "gap-2.5 px-3 py-2"
                          } ${
                            active
                              ? "border border-rg-blue/90 bg-rg-blue/55 text-blue-900 shadow-sm"
                              : "border border-transparent text-rg-muted hover:bg-white/85 hover:text-rg-ink"
                          }`}
                        >
                          {renderNavIcon(item.id)}
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="mt-4 rounded-2xl border border-rg-blue/50 bg-white/80 p-3">
          {!collapsed && (
            <>
              <p className="truncate text-xs font-bold text-rg-ink">{activeUser.full_name}</p>
              <p className="truncate text-[11px] text-rg-muted">{activeUser.email}</p>
            </>
          )}
          <button
            type="button"
            title={collapsed ? "Sign Out" : undefined}
            aria-label={collapsed ? "Sign Out" : undefined}
            onClick={() => void handleLogoutClick()}
            className={`rg-btn-secondary w-full !py-2 !text-xs ${collapsed ? "!px-0" : "mt-2.5"}`}
          >
            <LogoutIcon className="h-3.5 w-3.5" />
            {!collapsed && "Sign Out"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-3 py-3.5 sm:px-5 lg:px-6">
      <div className="mx-auto flex max-w-[1680px] gap-4 lg:gap-5">
        {/* Strictly Light Collapsible Glass Sidebar (Desktop) */}
        <aside
          className={`rg-glass sticky top-3.5 hidden h-[calc(100vh-1.75rem)] shrink-0 rounded-3xl transition-all duration-200 lg:block ${
            sidebarCollapsed ? "w-[74px]" : "w-64"
          }`}
        >
          {renderSidebar(user, sidebarCollapsed)}
        </aside>

        {/* Light Glass Slide-Over Drawer (Tablet/Mobile) */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/15 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
            />
            <aside className="rg-glass-strong relative z-50 h-full w-72 max-w-[85vw]">
              {renderSidebar(user, false, true)}
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {topBanners}

          <header className="rg-glass relative z-20 flex flex-nowrap items-center justify-between gap-2 rounded-2xl px-3.5 py-3 sm:gap-3 sm:px-5 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => setDrawerOpen(true)}
                className="rg-btn-secondary !p-2 lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-1.5 text-[11px] font-medium text-rg-muted"
                >
                  <span>RailGuard AI</span>
                  <span aria-hidden="true">/</span>
                  <span>{currentNavMeta.group}</span>
                  <span aria-hidden="true" className="hidden sm:inline">
                    /
                  </span>
                  <span className="hidden truncate font-semibold text-rg-primary sm:inline">
                    {currentNavMeta.label}
                  </span>
                </nav>
                <h1 className="truncate text-[15px] font-bold tracking-tight text-rg-ink sm:text-xl">
                  {VIEW_TITLES[activeView]}
                </h1>
              </div>
            </div>

            <div ref={headerActionsRef} className="flex items-center gap-2 sm:gap-2.5">
              {/* Quick Navigation Search */}
              <div className="relative hidden md:block">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-rg-muted" />
                <input
                  type="search"
                  aria-label="Quick jump to page"
                  placeholder="Jump to module…"
                  value={quickSearch}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 150)}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && searchMatches[0]) {
                      setActiveView(searchMatches[0].id);
                      setQuickSearch("");
                      setSearchFocused(false);
                    }
                  }}
                  className="rg-input !w-44 !py-1.5 !pl-8 !pr-3 !text-xs xl:!w-52"
                />
                {searchFocused && (
                  <div className="rg-glass-strong absolute right-0 top-10 z-30 w-60 rounded-2xl p-1.5">
                    {searchMatches.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-rg-muted">No matching modules</p>
                    ) : (
                      searchMatches.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setActiveView(m.id);
                            setQuickSearch("");
                            setSearchFocused(false);
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-rg-ink hover:bg-rg-blue-soft"
                        >
                          <span>{m.label}</span>
                          <span className="text-[10px] font-normal text-rg-muted">{m.group}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Notifications Popover */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setProfileOpen(false);
                  }}
                  className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-rg-ink transition hover:border-rg-blue hover:bg-rg-blue-soft"
                >
                  <BellIcon className="h-4 w-4" />
                  <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-rg-primary" />
                </button>
                {notifOpen && (
                  <div className="rg-glass-strong absolute right-0 top-11 z-30 w-72 rounded-2xl p-3">
                    <p className="text-xs font-bold text-rg-ink">Workspace Notices</p>
                    <div className="mt-2 space-y-2">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl border border-slate-100 bg-white/85 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-rg-ink">{n.title}</span>
                            <StatusBadge tone={n.tone} className="!px-1.5 !py-0 !text-[10px]">
                              {n.tone === "amber" ? "Action" : "Info"}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-rg-muted">{n.detail}</p>
                          {n.action && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveView(n.action!);
                                setNotifOpen(false);
                              }}
                              className="mt-1.5 text-[11px] font-semibold text-rg-primary hover:underline"
                            >
                              Open Account &amp; MFA →
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* User Profile Menu */}
              <div className="relative">
                <button
                  type="button"
                  aria-label="User profile menu"
                  onClick={() => {
                    setProfileOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/90 px-2.5 py-1.5 text-left transition hover:border-rg-blue hover:bg-rg-blue-soft"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rg-lavender text-[11px] font-bold text-rg-lavender-accent">
                    {user.full_name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden text-xs font-semibold text-rg-ink sm:inline">
                    {user.role}
                  </span>
                </button>
                {profileOpen && (
                  <div className="rg-glass-strong absolute right-0 top-11 z-30 w-60 rounded-2xl p-3 text-xs">
                    <p className="font-bold text-rg-ink">{user.full_name}</p>
                    <p className="truncate text-[11px] text-rg-muted">{user.email}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <StatusBadge tone="mint">{user.role}</StatusBadge>
                      <StatusBadge tone="blue">L{user.clearance_level}</StatusBadge>
                    </div>
                    <div className="mt-3 space-y-1 border-t border-slate-200/70 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveView("account");
                          setProfileOpen(false);
                        }}
                        className="w-full rounded-lg px-2.5 py-1.5 text-left font-semibold text-rg-ink hover:bg-rg-blue-soft"
                      >
                        Account &amp; MFA Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLogoutClick()}
                        className="w-full rounded-lg px-2.5 py-1.5 text-left font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {guidedStepIdx !== null && GUIDED_WORKFLOW_STEPS[guidedStepIdx] && (
            <div
              role="region"
              aria-label="Guided demo tour"
              className="rg-glass-strong rounded-2xl border-rg-blue px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rg-primary text-xs font-bold text-white">
                    {GUIDED_WORKFLOW_STEPS[guidedStepIdx]!.num}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-rg-primary">
                        Guided Demo · Step {guidedStepIdx + 1} / {GUIDED_WORKFLOW_STEPS.length}
                      </span>
                      <span className="text-xs font-bold text-rg-ink">
                        {GUIDED_WORKFLOW_STEPS[guidedStepIdx]!.title}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-rg-muted">
                      {GUIDED_WORKFLOW_STEPS[guidedStepIdx]!.cue}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={guidedStepIdx === 0}
                    onClick={() => {
                      const prev = Math.max(0, guidedStepIdx - 1);
                      setGuidedStepIdx(prev);
                      setActiveView(GUIDED_WORKFLOW_STEPS[prev]!.view);
                    }}
                    className="rg-btn-secondary !px-2.5 !py-1.5 !text-xs"
                  >
                    ← Back
                  </button>
                  {guidedStepIdx < GUIDED_WORKFLOW_STEPS.length - 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = guidedStepIdx + 1;
                          setGuidedStepIdx(next);
                          setActiveView(GUIDED_WORKFLOW_STEPS[next]!.view);
                        }}
                        className="rg-btn-secondary !px-2.5 !py-1.5 !text-xs"
                      >
                        Skip
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = guidedStepIdx + 1;
                          setGuidedStepIdx(next);
                          setActiveView(GUIDED_WORKFLOW_STEPS[next]!.view);
                        }}
                        className="rg-btn-primary !px-3 !py-1.5 !text-xs"
                      >
                        Next Step →
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setGuidedStepIdx(0);
                          setActiveView(GUIDED_WORKFLOW_STEPS[0]!.view);
                        }}
                        className="rg-btn-secondary !px-2.5 !py-1.5 !text-xs"
                      >
                        Restart
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGuidedStepIdx(null);
                          setActiveView("overview");
                        }}
                        className="rg-btn-primary !px-3 !py-1.5 !text-xs"
                      >
                        Finish Tour
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setGuidedStepIdx(null)}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-rg-muted hover:bg-slate-100 hover:text-rg-ink"
                  >
                    Exit
                  </button>
                </div>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-rg-blue-soft">
                <div
                  className="h-full rounded-full bg-rg-primary transition-all duration-300"
                  style={{
                    width: `${((guidedStepIdx + 1) / GUIDED_WORKFLOW_STEPS.length) * 100}%`,
                  }}
                />
              </div>
            </div>
          )}

          <main className="pb-6">
            {(selectedTwinBatchId || selectedSpecimenCode) && activeView !== "overview" && (
              <div
                role="status"
                aria-label="Active research selection"
                className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rg-blue/70 bg-rg-blue-soft/65 px-4 py-2 text-xs text-blue-950"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold uppercase tracking-wider text-rg-primary">
                    Active Context
                  </span>
                  {selectedSpecimenCode && (
                    <span className="rounded-lg bg-white/90 px-2 py-0.5 font-mono font-semibold text-rg-ink">
                      Specimen: {selectedSpecimenCode}
                    </span>
                  )}
                  {selectedTwinBatchId && (
                    <span className="rounded-lg bg-white/90 px-2 py-0.5 font-mono text-[11px] text-rg-muted">
                      Synced Batch ID: {selectedTwinBatchId.slice(0, 8)}…
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    syncSelectedBatch(null, null);
                  }}
                  className="text-xs font-semibold text-rg-primary hover:underline"
                >
                  Clear Selection
                </button>
              </div>
            )}
            {(activeView === "comparisons" ||
              activeView === "trends" ||
              activeView === "predictions") &&
              user.permissions.includes("analysis:read") && (
                <div
                  role="navigation"
                  aria-label="Defect Growth Analytics suite"
                  className="rg-glass mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-rg-muted">
                      Defect Growth Analytics
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "comparisons", label: "Inspection Comparison" },
                          { id: "trends", label: "Growth Trends" },
                          { id: "predictions", label: "ML Forecasts & CI" },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveView(item.id)}
                          className={`rounded-xl px-3 py-1 text-xs font-semibold transition ${
                            activeView === item.id
                              ? "bg-rg-primary text-white shadow-sm"
                              : "border border-slate-200 bg-white/85 text-rg-ink hover:border-rg-blue hover:bg-rg-blue-soft/50"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveView("digital_twin")}
                      className="rounded-lg border border-rg-lavender bg-rg-lavender-soft/70 px-2.5 py-1 text-[11px] font-semibold text-rg-lavender-accent hover:bg-rg-lavender"
                    >
                      3D Digital Twin →
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveView("reports")}
                      className="rounded-lg border border-rg-blue bg-rg-blue-soft/70 px-2.5 py-1 text-[11px] font-semibold text-blue-900 hover:bg-rg-blue"
                    >
                      Reports →
                    </button>
                  </div>
                </div>
              )}
            {activeView === "overview" && (
              <SecurityOverview
                user={user}
                onNavigate={(view) => setActiveView(view)}
                onSelectSpecimenForTwin={(specimenId, batchId, specimenCode) => {
                  syncSelectedBatch(batchId, null);
                  setSelectedTwinSpecimenId(specimenId);
                  if (specimenCode) setSelectedSpecimenCode(specimenCode);
                  setActiveView("digital_twin");
                }}
                onSyncSpecimen={(specimenId, batchId, specimenCode) => {
                  syncSelectedBatch(batchId, null);
                  setSelectedTwinSpecimenId(specimenId);
                  setSelectedSpecimenCode(specimenCode);
                }}
                onStartGuidedDemo={handleStartGuidedDemo}
                onOpenJudgeMode={() => void handleOpenJudgeMode()}
                demoBusy={demoBusy}
                demoProgress={demoProgress}
              />
            )}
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
                  syncSelectedBatch(batchId, null);
                  setActiveView("history");
                }}
              />
            )}
            <Suspense
              fallback={
                <div className="rg-glass rounded-3xl p-8 text-center text-xs font-semibold text-rg-muted">
                  Loading research module…
                </div>
              }
            >
              {activeView === "comparisons" && user.permissions.includes("analysis:read") && (
                <ComparisonDashboardView
                  user={user}
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                />
              )}
              {activeView === "trends" && user.permissions.includes("analysis:read") && (
                <TrendAnalysisView
                  user={user}
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  initialSpecimenCode={selectedSpecimenCode}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                />
              )}
              {activeView === "predictions" && user.permissions.includes("analysis:read") && (
                <PredictionsView
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                />
              )}
              {activeView === "digital_twin" && user.permissions.includes("analysis:read") && (
                <DigitalTwinView
                  initialSpecimenId={selectedTwinSpecimenId}
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  initialStepIdx={selectedTwinStepIdx}
                  onBatchChange={(bid) => {
                    setSelectedTwinStepIdx(null);
                    syncSelectedBatch(bid, null);
                  }}
                  onNavigate={(view) => setActiveView(view)}
                />
              )}
              {activeView === "agents" && user.permissions.includes("analysis:read") && (
                <AgentsView
                  user={user}
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                />
              )}
              {activeView === "evidence" && user.permissions.includes("analysis:read") && (
                <EvidenceExplorerView
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                  onNavigate={(view) => setActiveView(view)}
                  onOpenTwinSpecimen={(specimenId, batchId, specimenCode, stepIdx) => {
                    syncSelectedBatch(batchId, null);
                    setSelectedTwinSpecimenId(specimenId);
                    setSelectedTwinStepIdx(stepIdx);
                    setSelectedSpecimenCode(specimenCode);
                    setActiveView("digital_twin");
                  }}
                />
              )}
              {activeView === "simulator" && user.permissions.includes("analysis:read") && (
                <MaintenanceSimulatorView
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  initialSpecimenId={selectedTwinSpecimenId}
                  onBatchChange={(bid) => syncSelectedBatch(bid, null)}
                  onSpecimenChange={(specId, specCode) => {
                    setSelectedTwinSpecimenId(specId);
                    setSelectedSpecimenCode(specCode);
                  }}
                  onNavigate={(view) => setActiveView(view)}
                />
              )}
              {activeView === "reports" && user.permissions.includes("analysis:read") && (
                <ReportsView
                  user={user}
                  initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                  initialSearch={selectedBatchId || selectedTwinBatchId ? "" : selectedBatchCode}
                />
              )}
              {activeView === "help_demo" && (
                <HelpDemoView
                  user={user}
                  onNavigate={(view) => setActiveView(view)}
                  onStartGuidedDemo={handleStartGuidedDemo}
                  demoBusy={demoBusy}
                  demoProgress={demoProgress}
                />
              )}
            </Suspense>
            {activeView === "datasets" && user.permissions.includes("analysis:read") && (
              <DatasetsView
                user={user}
                onOpenHistory={(batchId) => {
                  syncSelectedBatch(batchId, null);
                  setActiveView("history");
                }}
              />
            )}
            {activeView === "history" && user.permissions.includes("analysis:read") && (
              <InspectionHistoryView
                initialBatchId={selectedBatchId ?? selectedTwinBatchId}
                onBatchChange={(bid) => syncSelectedBatch(bid, null)}
              />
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
      <JudgeDemoMode
        open={judgeOpen}
        stepIdx={judgeStepIdx}
        onStepChange={setJudgeStepIdx}
        onClose={() => setJudgeOpen(false)}
        onNavigate={(view) => setActiveView(view)}
        activeBatchId={selectedBatchId ?? selectedTwinBatchId}
        activeBatchCode={selectedBatchCode}
      />
    </div>
  );
}
