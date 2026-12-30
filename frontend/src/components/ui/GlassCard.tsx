import type { ReactNode } from "react";

type GlassVariant = "default" | "strong" | "interactive" | "blue" | "lavender" | "mint";

interface GlassCardProps {
  children: ReactNode;
  variant?: GlassVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<GlassVariant, string> = {
  default: "rg-glass",
  strong: "rg-glass-strong",
  interactive: "rg-glass rg-glass-interactive",
  blue: "rg-glass bg-rg-blue-soft/75 border-rg-blue/80",
  lavender: "rg-glass bg-rg-lavender-soft/75 border-rg-lavender/80",
  mint: "rg-glass bg-rg-mint-soft/80 border-rg-mint",
};

export function GlassCard({ children, variant = "default", className = "" }: GlassCardProps) {
  return (
    <div className={`${VARIANT_CLASSES[variant]} rounded-3xl p-5 sm:p-6 ${className}`}>
      {children}
    </div>
  );
}
