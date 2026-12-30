import { lazy, Suspense } from "react";

import {
  BotIcon,
  BrainIcon,
  CubeIcon,
  ShieldIcon,
  TrendIcon,
  UploadIcon,
} from "./Icons";
import { StatusBadge } from "./ui";

const LandingRailPreview = lazy(() =>
  import("./LandingRailPreview").then((m) => ({ default: m.LandingRailPreview })),
);

interface LandingPageProps {
  apiOnline: boolean;
  onOpenLogin: () => void;
  onStartDemoLogin: () => void;
}

const MODULES = [
  {
    icon: ShieldIcon,
    title: "RailGuard Command Center",
    desc: "Interactive fictional network topology, live backend-derived KPIs, and specimen-level drilldowns.",
    tone: "blue" as const,
  },
  {
    icon: TrendIcon,
    title: "Defect Growth Analytics",
    desc: "Successive run comparison, Theil-Sen / Mann-Kendall trends, CUSUM change points, and ML uncertainty intervals.",
    tone: "lavender" as const,
  },
  {
    icon: CubeIcon,
    title: "Interactive 3D Digital Twin",
    desc: "Translucent steel rail and weld profiles with rotation, zoom, cross-section mode, play/pause timeline, and 2D fallback.",
    tone: "mint" as const,
  },
  {
    icon: BotIcon,
    title: "AI Research Agents",
    desc: "Central coordinator with 7 deterministic read-only agents, evidence references, conflict reconciliation, and human review.",
    tone: "blue" as const,
  },
];

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Ingest & Validate",
    desc: "Generate Small/Medium/Large synthetic USFD datasets or upload CSV/XLSX files with strict QA checks.",
  },
  {
    step: "02",
    title: "Match & Trend",
    desc: "Link successive observations using Exact, Greedy, and Optimal Hungarian matching; detect statistically significant shifts.",
  },
  {
    step: "03",
    title: "Forecast & Visualize",
    desc: "Compare Naive, Linear, Random Forest, and Gradient Boosting across repeated asset-grouped splits and explore in 3D.",
  },
  {
    step: "04",
    title: "Review & Report",
    desc: "Synthesize findings with 7 deterministic agents, enforce human approval, and export watermarked PDF/CSV/JSON reports.",
  },
];

const TECH_STACK = [
  "React 18 + TypeScript",
  "Vite + Tailwind CSS",
  "Three.js WebGL",
  "Recharts Analytics",
  "FastAPI (Python 3.12)",
  "SQLAlchemy + Alembic",
  "scikit-learn ML",
  "Zero Trust RBAC / ABAC",
  "Argon2id + TOTP MFA",
  "SHA-256 Audit Chain",
];

export function LandingPage({
  apiOnline,
  onOpenLogin,
  onStartDemoLogin,
}: LandingPageProps) {
  return (
    <div className="min-h-screen px-4 py-5 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-10">
        {/* Clean Light Glass Header */}
        <header className="rg-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rg-blue bg-rg-blue/60 text-rg-primary">
              <ShieldIcon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-rg-ink">RailGuard AI</p>
              <p className="text-[11px] font-medium text-rg-muted">
                PS 07 · Research Prototype
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-5 text-xs font-semibold text-rg-muted md:flex">
            <a href="#modules" className="hover:text-rg-primary">
              Modules
            </a>
            <a href="#how-it-works" className="hover:text-rg-primary">
              How It Works
            </a>
            <a href="#methodology" className="hover:text-rg-primary">
              Methodology
            </a>
            <a href="#tech-stack" className="hover:text-rg-primary">
              Tech Stack
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <StatusBadge tone={apiOnline ? "mint" : "amber"} className="hidden sm:inline-flex">
              {apiOnline ? "API Online" : "API Offline"}
            </StatusBadge>
            <button type="button" onClick={onOpenLogin} className="rg-btn-secondary !py-2 !text-xs">
              Sign In
            </button>
            <button
              type="button"
              onClick={onStartDemoLogin}
              className="rg-btn-primary !py-2 !text-xs"
            >
              Start Guided Demo
            </button>
          </div>
        </header>

        {/* Hero Section with Interactive 3D Illustrative Rail Preview */}
        <section className="rg-glass relative overflow-hidden rounded-3xl p-6 sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-rg-lavender/55 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/4 h-64 w-64 rounded-full bg-rg-mint/55 blur-3xl"
          />

          <div className="relative grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone="lavender">SYNTHETIC RESEARCH DATA ONLY</StatusBadge>
                <StatusBadge tone="blue">ADVISORY · HUMAN REVIEW REQUIRED</StatusBadge>
              </div>
              <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-rg-ink sm:text-4xl lg:text-[42px]">
                Intelligent Defect Growth Propagation Analysis in{" "}
                <span className="text-rg-primary">Rails and Welds</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-rg-muted sm:text-[15px]">
                A Zero Trust research platform for run-on-run USFD inspection comparison,
                longitudinal trend analysis, asset-grouped machine learning forecasting, interactive
                3D visualization, and bounded multi-agent advisory reporting.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onStartDemoLogin}
                  className="rg-btn-primary !px-6 !py-3 !text-sm shadow-md"
                >
                  Start Guided Demo
                </button>
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="rg-btn-secondary !px-6 !py-3 !text-sm"
                >
                  Open Workspace Login
                </button>
              </div>

              <p className="mt-4 text-[11px] font-medium text-rg-muted">
                All demonstration values are fictional, dimensionless research fixtures. Not
                certified or approved by Indian Railways or RDSO.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-rg-blue/70 bg-white/85 p-3 shadow-sm">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[11px] font-bold text-rg-ink">
                    Illustrative 3D Virtual Rail Preview
                  </span>
                  <StatusBadge tone="mint" className="!px-2 !py-0 !text-[10px]">
                    Interactive
                  </StatusBadge>
                </div>
                <Suspense
                  fallback={
                    <div className="flex h-60 items-center justify-center rounded-xl bg-rg-canvas text-xs text-rg-muted">
                      Loading 3D preview…
                    </div>
                  }
                >
                  <LandingRailPreview />
                </Suspense>
                <p className="mt-2 text-center text-[10px] text-rg-muted">
                  Conceptual Vignoles rail geometry with simulated defect marker · Drag to rotate
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Four Main Module Previews */}
        <section id="modules" className="scroll-mt-6">
          <div className="mb-4">
            <h2 className="text-xl font-extrabold tracking-tight text-rg-ink">
              Four Integrated Research Modules
            </h2>
            <p className="mt-1 text-xs text-rg-muted">
              Unified full-stack platform sharing one authenticated API, database, and provenance
              model.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.title} className="rg-glass rounded-2xl p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rg-blue bg-rg-blue-soft/80 text-rg-primary">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-sm font-bold text-rg-ink">{m.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-rg-muted">{m.desc}</p>
                  <StatusBadge tone={m.tone} className="mt-3 !px-2 !py-0 !text-[10px]">
                    Integrated Module
                  </StatusBadge>
                </div>
              );
            })}
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="scroll-mt-6">
          <div className="mb-4">
            <h2 className="text-xl font-extrabold tracking-tight text-rg-ink">How It Works</h2>
            <p className="mt-1 text-xs text-rg-muted">
              Structured 3–5 minute evaluator workflow from synthetic ingestion to human-reviewed
              PDF report.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="rg-glass rounded-2xl p-5">
                <span className="font-mono text-xs font-extrabold text-rg-primary">
                  STEP {item.step}
                </span>
                <h3 className="mt-1.5 text-sm font-bold text-rg-ink">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-rg-muted">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Research Methodology */}
        <section id="methodology" className="grid gap-4 scroll-mt-6 md:grid-cols-3">
          <div className="rg-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-rg-primary">
              <UploadIcon className="h-4 w-4" />
              <h3 className="text-sm font-bold text-rg-ink">Strict Data Provenance</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-rg-muted">
              Missing values stay NULL (never fabricated), duplicates are flagged, and every
              observation carries a SHA-256 payload hash plus synthetic provenance tags.
            </p>
          </div>
          <div className="rg-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-rg-lavender-accent">
              <BrainIcon className="h-4 w-4" />
              <h3 className="text-sm font-bold text-rg-ink">Leakage-Free ML Evaluation</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-rg-muted">
              Repeated asset-grouped 60/20/20 splits prevent track leakage. Models are selected
              strictly by validation RMSE mean; held-out test sets remain independent.
            </p>
          </div>
          <div className="rg-glass rounded-2xl p-5">
            <div className="flex items-center gap-2 text-rg-mint-accent">
              <ShieldIcon className="h-4 w-4" />
              <h3 className="text-sm font-bold text-rg-ink">Zero Trust &amp; Human Gate</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-rg-muted">
              Argon2id hashing, TOTP MFA, CSRF tokens, RBAC/ABAC division scoping, hash-chained
              audit logs, and mandatory human approval on advisory outputs.
            </p>
          </div>
        </section>

        {/* Tech Stack & Footer */}
        <section id="tech-stack" className="rg-glass rounded-2xl p-6 scroll-mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-rg-ink">Technology Stack</h2>
              <p className="mt-0.5 text-xs text-rg-muted">
                Designed for lean free-tier reproducibility with zero paid AI API dependencies.
              </p>
            </div>
            <button type="button" onClick={onOpenLogin} className="rg-btn-primary !py-2 !text-xs">
              Sign In to Explore →
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {TECH_STACK.map((t) => (
              <span
                key={t}
                className="rounded-xl border border-rg-blue/70 bg-white/90 px-3 py-1.5 text-xs font-semibold text-rg-ink"
              >
                {t}
              </span>
            ))}
          </div>
        </section>

        <footer className="pb-4 text-center text-[11px] text-rg-muted">
          RailGuard AI · PS 07 Defect Growth Propagation Analysis in Rails and Welds · Advisory
          research prototype using synthetic, dimensionless data only.
        </footer>
      </div>
    </div>
  );
}
export default LandingPage;
