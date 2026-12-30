import type { ReactNode } from "react";

interface AlertBannerProps {
  tone: "error" | "success" | "warning" | "info";
  children: ReactNode;
  className?: string;
}

const ALERT_STYLES = {
  error: "border-rose-200 bg-rose-50/90 text-rose-900",
  success: "border-teal-200 bg-rg-mint-soft/90 text-rg-mint-accent",
  warning: "border-amber-200 bg-amber-50/90 text-amber-900",
  info: "border-rg-blue bg-rg-blue-soft/90 text-blue-900",
};

export function AlertBanner({ tone, children, className = "" }: AlertBannerProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-2.5 text-xs font-medium leading-relaxed ${ALERT_STYLES[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="rg-glass rounded-3xl px-6 py-10 text-center">
      <p className="text-sm font-bold text-rg-ink">{title}</p>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-rg-muted">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
