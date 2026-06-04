import React, { useCallback } from 'react';
import { motion } from 'framer-motion';
import type { SensorInfo, SensorCategory } from '../../types';

/** Line colors matching the chart */
const LINE_COLORS = [
  '#00d4ff', // Electric Cyan
  '#ff3366', // Neon Pink
  '#00ff88', // Spring Green
  '#ffaa00', // Amber Gold
  '#a855f7', // Purple/Violet
  '#ec4899', // Pink
  '#3b82f6', // Bright Blue
  '#10b981', // Emerald
  '#f43f5e', // Rose Red
  '#f59e0b', // Amber/Yellow
  '#06b6d4', // Cyan
  '#8b5cf6', // Indigo
];

interface SensorSelectorProps {
  sensors: SensorInfo[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  maxSelection?: number;
}

/** Returns a short category label for the chip */
function getCategoryIcon(category: SensorCategory): string {
  switch (category) {
    case 'CPU':
      return '🔥';
    case 'GPU':
      return '🎮';
    case 'Storage':
      return '💾';
    case 'Motherboard':
      return '🔧';
    case 'Other':
      return '🌡';
  }
}

const SensorSelector = React.memo<SensorSelectorProps>(function SensorSelector({
  sensors,
  selectedIds,
  onSelectionChange,
  maxSelection = 12,
}) {
  const isMaxReached = selectedIds.length >= maxSelection;

  const handleToggle = useCallback(
    (sensorId: string) => {
      const isSelected = selectedIds.includes(sensorId);
      if (isSelected) {
        onSelectionChange(selectedIds.filter((id) => id !== sensorId));
      } else if (!isMaxReached) {
        onSelectionChange([...selectedIds, sensorId]);
      }
    },
    [selectedIds, onSelectionChange, isMaxReached]
  );

  return (
    <div className="flex flex-wrap gap-2">
      {sensors.map((sensor) => {
        const selectionIndex = selectedIds.indexOf(sensor.id);
        const isSelected = selectionIndex !== -1;
        const isDisabled = !isSelected && isMaxReached;
        const color = isSelected ? LINE_COLORS[selectionIndex % LINE_COLORS.length] : undefined;

        return (
          <motion.button
            key={sensor.id}
            type="button"
            whileTap={!isDisabled ? { scale: 0.95 } : undefined}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            onClick={() => handleToggle(sensor.id)}
            disabled={isDisabled}
            aria-pressed={isSelected}
            className={`
              inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium
              transition-colors duration-150 select-none border-[1.5px]
              ${isSelected
                ? 'bg-white/10 text-white'
                : 'bg-white/5 text-white/60 border-white/10 hover:border-white/20 hover:text-white/80'
              }
              ${isDisabled ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}
            `}
            style={
              isSelected && color
                ? {
                    borderColor: color,
                    boxShadow: `0 0 8px ${color}40, inset 0 0 6px ${color}20`,
                  }
                : undefined
            }
          >
            <span className="text-xs">{getCategoryIcon(sensor.category)}</span>
            <span>{sensor.name}</span>
          </motion.button>
        );
      })}
    </div>
  );
});

export default SensorSelector;
