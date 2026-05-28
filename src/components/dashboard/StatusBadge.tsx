import React from "react";
import type { AlertLevel } from "../../types";

interface StatusBadgeProps {
  level: AlertLevel;
  isOffline?: boolean;
}

const levelConfig: Record<AlertLevel, { colorClass: string; label: string; pulse: boolean }> = {
  normal: { colorClass: "bg-accent-safe", label: "Normal", pulse: false },
  warning: { colorClass: "bg-accent-warning", label: "Warning", pulse: true },
  critical: { colorClass: "bg-accent-critical", label: "Critical", pulse: true },
};

export const StatusBadge = React.memo(function StatusBadge({ level, isOffline }: StatusBadgeProps) {
  if (isOffline) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="relative flex h-2.5 w-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
        </span>
        <span className="text-xs text-white/30">Offline</span>
      </span>
    );
  }

  const { colorClass, label, pulse } = levelConfig[level];

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="relative flex h-2.5 w-2.5">
        {pulse && (
          <span
            className={`absolute inset-0 rounded-full ${colorClass} animate-ping opacity-75`}
          />
        )}
        <span className={`relative h-2.5 w-2.5 rounded-full ${colorClass}`} />
      </span>
      <span className="text-xs text-white/70">{label}</span>
    </span>
  );
});
