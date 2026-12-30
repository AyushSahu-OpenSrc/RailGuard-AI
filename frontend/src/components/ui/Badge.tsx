import type { ReactNode } from "react";

export type BadgeTone = "blue" | "lavender" | "mint" | "amber" | "rose" | "slate" | "primary";

interface StatusBadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  blue: "bg-rg-blue/70 text-blue-900 border border-rg-blue",
  lavender: "bg-rg-lavender/75 text-rg-lavender-accent border border-rg-lavender",
  mint: "bg-rg-mint/90 text-rg-mint-accent border border-teal-200/80",
  amber: "bg-amber-100/90 text-amber-900 border border-amber-200",
  rose: "bg-rose-100/90 text-rose-900 border border-rose-200",
  slate: "bg-slate-100 text-slate-700 border border-slate-200",
  primary: "bg-rg-primary text-white border border-blue-700/30",
};

export function StatusBadge({ children, tone = "blue", className = "" }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
