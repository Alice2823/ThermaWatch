import React from 'react';
import GlassCard from './GlassCard';

interface SummaryCardProps {
  label: string;
  value: string | number;
  subText?: string;
  icon?: React.ReactNode;
  glowColor?: string;
  valueColor?: string;
}

const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  subText,
  icon,
  glowColor = 'var(--accent-primary)',
  valueColor = 'text-white/90',
}) => {
  return (
    <GlassCard className="p-4 flex items-center justify-between gap-4" glowColor={glowColor} animate={false}>
      <div className="flex flex-col gap-1 min-w-0 flex-1">
        <span className="text-xs uppercase tracking-wider text-white/40 font-medium truncate">
          {label}
        </span>
        <span className={`text-2xl font-mono font-bold truncate ${valueColor}`}>
          {value}
        </span>
        {subText && (
          <span className="text-xs text-white/50 truncate">
            {subText}
          </span>
        )}
      </div>
      {icon && (
        <div className="flex items-center justify-center p-2 rounded-lg bg-white/5 text-white/60">
          {icon}
        </div>
      )}
    </GlassCard>
  );
};

export default React.memo(SummaryCard);
