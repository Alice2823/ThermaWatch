import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Thresholds } from '../../types/alert';
import { useSettingsStore } from '../../stores/settingsStore';
import { convertTemperature } from '../../utils/sensorFormat';

interface TemperatureIndicatorProps {
  temperature: number;
  thresholds: Thresholds;
  size?: 'sm' | 'md' | 'lg';
  showUnit?: boolean;
}

function getTemperatureColor(temperature: number, thresholds: Thresholds): string {
  if (temperature >= thresholds.critical) {
    return 'var(--accent-critical)';
  }
  if (temperature >= thresholds.warning) {
    return 'var(--accent-warning)';
  }
  return 'var(--accent-safe)';
}

function getTextShadow(color: string): string {
  // Soft, crisp, and high-end tech glow that is highly legible and premium
  return `0 2px 8px ${color}25, 0 0 4px ${color}35`;
}

const sizeClasses: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'text-lg',
  md: 'text-3xl',
  lg: 'text-5xl',
};

const TemperatureIndicator = React.memo<TemperatureIndicatorProps>(
  function TemperatureIndicator({
    temperature,
    thresholds,
    size = 'md',
    showUnit = true,
  }) {
    const color = getTemperatureColor(temperature, thresholds);
    const textShadow = getTextShadow(color);
    const sizeClass = sizeClasses[size];
    const unit = useSettingsStore((s) => s.temperatureUnit);
    const converted = convertTemperature(temperature, unit);

    return (
      <span
        className={`font-mono font-bold ${sizeClass} inline-flex items-baseline`}
        style={{ color, textShadow }}
        aria-label={`Temperature: ${converted.toFixed(1)} degrees ${unit === 'F' ? 'Fahrenheit' : 'Celsius'}`}
      >
        <AnimatePresence mode="wait">
          <motion.span
            key={converted.toFixed(1)}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
          >
            {converted.toFixed(1)}
          </motion.span>
        </AnimatePresence>
        {showUnit && <span className="ml-0.5">°{unit}</span>}
      </span>
    );
  }
);

export default TemperatureIndicator;

