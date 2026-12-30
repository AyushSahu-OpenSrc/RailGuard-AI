import { useEffect, useState } from "react";

import { type ApiMeta, fetchPlatformMeta } from "./api";

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "connected"; meta: ApiMeta }
  | { status: "unreachable"; message: string };

export function App() {
  const [apiState, setApiState] = useState<LoadState>({ status: "idle" });

  useEffect(() => {
    const controller = new AbortController();
    setApiState({ status: "loading" });
    fetchPlatformMeta(controller.signal)
      .then((meta) => setApiState({ status: "connected", meta }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          error instanceof Error ? error.message : "Backend API is currently unreachable.";
        setApiState({ status: "unreachable", message });
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="min-h-screen px-4 py-6 sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <div
          role="status"
          aria-live="polite"
          className="rg-glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-rg-lavender px-3 py-1 text-xs font-semibold tracking-wide text-rg-lavender-accent">
              SYNTHETIC RESEARCH DATA
            </span>
            <span className="rounded-full bg-rg-blue px-3 py-1 text-xs font-semibold tracking-wide text-rg-blue-accent">
              ADVISORY ONLY — HUMAN REVIEW REQUIRED
            </span>
          </div>
          <span className="font-medium text-rg-muted">Phase 02 · Repository Baseline</span>
        </div>

        <header className="rg-glass rounded-3xl p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-rg-blue-accent">
            PS 07 · Railway Structural Health Research
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-rg-ink sm:text-4xl">
            RailGuard AI
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-rg-muted">
            Research platform foundation for run-on-run USFD inspection comparison, defect growth
            propagation modelling, predictive analytics, and human-reviewed maintenance decision
            support in rails and welds.
          </p>
        </header>

        <main className="grid gap-5 md:grid-cols-3">
          <section className="rg-glass rounded-2xl p-6" aria-labelledby="api-status-heading">
            <h2 id="api-status-heading" className="text-sm font-semibold text-rg-ink">
              API Baseline Status
            </h2>
            {apiState.status === "loading" || apiState.status === "idle" ? (
              <p className="mt-3 text-sm text-rg-muted">Checking backend metadata endpoint…</p>
            ) : apiState.status === "connected" ? (
              <div className="mt-3 space-y-2 text-sm text-rg-muted">
                <span className="inline-flex rounded-full bg-rg-mint px-2.5 py-0.5 text-xs font-semibold text-rg-mint-accent">
                  Connected · v{apiState.meta.version}
                </span>
                <p>Data mode: {apiState.meta.data_source_mode}</p>
                <p>AI provider: {apiState.meta.ai_provider}</p>
              </div>
            ) : (
              <div className="mt-3 space-y-1 text-sm text-rg-muted">
                <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  API Offline
                </span>
                <p>{apiState.message}</p>
              </div>
            )}
          </section>

          <section className="rg-glass rounded-2xl p-6" aria-labelledby="safety-heading">
            <h2 id="safety-heading" className="text-sm font-semibold text-rg-ink">
              Safety Boundary
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-rg-muted">
              Zero autonomous control of railway infrastructure. All future defect comparisons, ML
              forecasts, and reports require qualified human engineering review.
            </p>
          </section>

          <section className="rg-glass rounded-2xl p-6" aria-labelledby="ui-heading">
            <h2 id="ui-heading" className="text-sm font-semibold text-rg-ink">
              Design System Status
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-rg-muted">
              Strict light glassmorphism palette initialized (white, pastel blue, lavender, and
              mint). Interactive dashboards and the 3D Digital Twin begin in Phases 09–11.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
