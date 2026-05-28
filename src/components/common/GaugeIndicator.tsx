import React from 'react';

interface GaugeIndicatorProps {
  value: number;
  min?: number;
  max?: number;
  label: string;
  unit: string;
  color?: string;
  size?: number;
}

const GaugeIndicator: React.FC<GaugeIndicatorProps> = ({
  value,
  min = 0,
  max = 100,
  label,
  unit,
  color = 'var(--accent-primary)',
  size = 120,
}) => {
  // Calculate percentage
  const percentage = Math.min(Math.max(((value - min) / (max - min)) * 100, 0), 100);

  // SVG calculations for a circular track
  const radius = size * 0.4;
  const strokeWidth = size * 0.08;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2 p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass backdrop-blur-glass min-w-[140px]">
      <div className="relative" style={{ width: size, height: size }}>
        {/* Glow effect */}
        <div
          className="absolute inset-0 rounded-full blur-xl opacity-10 transition-all duration-300"
          style={{ backgroundColor: color }}
        />

        <svg className="w-full h-full transform -rotate-90">
          {/* Background circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            className="stroke-white/5 fill-none"
            strokeWidth={strokeWidth}
          />
          {/* Foreground circle */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            className="fill-none transition-all duration-300 ease-out"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            style={{
              filter: `drop-shadow(0 0 4px ${color}88)`,
            }}
          />
        </svg>

        {/* Center content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-mono font-bold text-white/90">
            {value.toFixed(0)}
          </span>
          <span className="text-[10px] text-white/40 uppercase tracking-wider">
            {unit}
          </span>
        </div>
      </div>

      <span className="text-xs text-white/70 font-medium text-center truncate w-full">
        {label}
      </span>
      <span className="text-[10px] text-white/30 font-mono">
        Max: {max.toFixed(0)} {unit}
      </span>
    </div>
  );
};

export default React.memo(GaugeIndicator);
