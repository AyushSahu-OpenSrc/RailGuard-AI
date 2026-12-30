import type { ReactNode } from "react";

export type KpiTone = "default" | "blue" | "lavender" | "mint" | "amber" | "rose";

interface KpiTileProps {
  label: string;
  value: string | number;
  caption?: ReactNode;
  badge?: ReactNode;
  tone?: KpiTone;
}

const TONE_ACCENT: Record<KpiTone, string> = {
  default: "rg-glass",
  blue: "rg-glass border-rg-blue/90 bg-rg-blue-soft/65",
  lavender: "rg-glass border-rg-lavender/90 bg-rg-lavender-soft/65",
  mint: "rg-glass border-teal-200/80 bg-rg-mint-soft/75",
  amber: "rg-glass border-amber-200/80 bg-amber-50/70",
  rose: "rg-glass border-rose-200/80 bg-rose-50/65",
};

export function KpiTile({ label, value, caption, badge, tone = "default" }: KpiTileProps) {
  return (
    <div className={`${TONE_ACCENT[tone]} rounded-2xl p-4 sm:p-5`}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-rg-muted">{label}</p>
      <p className="mt-1.5 text-2xl font-bold tabular-nums tracking-tight text-rg-ink">{value}</p>
      {badge && <div className="mt-2">{badge}</div>}
      {caption && <div className="mt-1.5 text-xs text-rg-muted">{caption}</div>}
    </div>
  );
}
