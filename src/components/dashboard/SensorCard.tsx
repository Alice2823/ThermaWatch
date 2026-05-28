import React from 'react';
import GlassCard from '../common/GlassCard';
import TemperatureIndicator from './TemperatureIndicator';
import { StatusBadge } from './StatusBadge';
import { formatSensorValue, getSensorCategoryColor } from '../../utils/sensorFormat';
import type { SensorInfo, SensorReading, SensorSource, SensorConfidence } from '../../types/sensor';
import type { Thresholds, AlertLevel } from '../../types/alert';

interface SensorCardProps {
  sensor: SensorInfo;
  reading: SensorReading | null;
  thresholds: Thresholds;
}

/** Maps source enum to a human-readable label */
function getSourceLabel(source: SensorSource): string {
  switch (source) {
    case 'libreHardwareMonitor': return 'LHM';
    case 'openHardwareMonitor': return 'OHM';
    case 'acpiThermalZone': return 'ACPI';
    case 'sysinfo': return 'SysInfo';
    case 'unavailable': return 'N/A';
  }
}

/** Maps confidence to a colored dot indicator */
function getConfidenceColor(confidence: SensorConfidence): string {
  switch (confidence) {
    case 'high': return 'bg-accent-safe';
    case 'medium': return 'bg-accent-warning';
    case 'none': return 'bg-white/30';
  }
}

function getAlertLevel(temperature: number, thresholds: Thresholds): AlertLevel {
  if (temperature >= thresholds.critical) return 'critical';
  if (temperature >= thresholds.warning) return 'warning';
  return 'normal';
}

function getGlowColor(level: AlertLevel): string {
  switch (level) {
    case 'critical':
      return 'var(--accent-critical)';
    case 'warning':
      return 'var(--accent-warning)';
    default:
      return 'var(--accent-safe)';
  }
}

function getBarGradient(level: AlertLevel): string {
  switch (level) {
    case 'critical':
      return 'linear-gradient(to right, var(--accent-safe), var(--accent-warning), var(--accent-critical))';
    case 'warning':
      return 'linear-gradient(to right, var(--accent-safe), var(--accent-warning))';
    default:
      return 'linear-gradient(to right, var(--accent-safe), var(--accent-safe))';
  }
}

function formatTimestamp(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function CategoryIcon({ category }: { category: SensorInfo['category'] }) {
  const className = 'w-4 h-4 text-white/60';

  switch (category) {
    case 'CPU':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="6" y="6" width="12" height="12" rx="1" />
          <path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4" />
          <rect x="9" y="9" width="6" height="6" rx="0.5" />
        </svg>
      );
    case 'GPU':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="8" cy="12" r="3" />
          <circle cx="16" cy="12" r="3" />
          <path d="M2 10h2M2 14h2M20 10h2M20 14h2" />
        </svg>
      );
    case 'Storage':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="4" y="4" width="16" height="16" rx="8" />
          <circle cx="12" cy="12" r="3" />
          <circle cx="12" cy="12" r="0.5" fill="currentColor" />
        </svg>
      );
    case 'Motherboard':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <rect x="7" y="7" width="4" height="4" rx="0.5" />
          <rect x="13" y="13" width="4" height="4" rx="0.5" />
          <path d="M11 9h6M9 11v6" />
        </svg>
      );
    default:
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M12 2C6.48 2 2 6 2 6v12s4.48 4 10 4 10-4 10-4V6s-4.48-4-10-4z" />
          <path d="M2 12h20" />
          <ellipse cx="12" cy="6" rx="4" ry="2" />
        </svg>
      );
  }
}

const SensorCard = React.memo<SensorCardProps>(function SensorCard({
  sensor,
  reading,
  thresholds,
}) {
  const isOffline = sensor.status === 'offline' || sensor.status === 'unavailable';
  const isUnavailable = sensor.status === 'unavailable' || (!reading && !isOffline);
  const alertLevel = reading && sensor.sensorType === 'temperature'
    ? getAlertLevel(reading.temperature, thresholds)
    : 'normal';
  const glowColor = isOffline
    ? 'rgba(255,255,255,0.1)'
    : sensor.sensorType === 'temperature'
      ? getGlowColor(alertLevel)
      : getSensorCategoryColor(sensor.sensorType);

  // Temperature as percentage of 0-110°C scale (only for temperature sensors)
  const isTemperature = sensor.sensorType === 'temperature';
  const tempPercent = reading && isTemperature
    ? Math.min(Math.max((reading.temperature / 110) * 100, 0), 100)
    : 0;

  return (
    <GlassCard
      className={`p-4 flex flex-col gap-3 ${isOffline ? 'opacity-50' : ''}`}
      glowColor={glowColor}
    >
      {/* Top row: icon + sensor name + source badge */}
      <div className="flex items-center gap-2">
        <CategoryIcon category={sensor.category} />
        <span className="text-sm font-medium text-white/90 truncate flex-1">
          {sensor.name}
        </span>
        {/* Source label */}
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-white/40 font-mono shrink-0">
          {getSourceLabel(sensor.source)}
        </span>
      </div>

      {/* Hardware name */}
      {sensor.hardwareName && sensor.hardwareName !== 'Unknown Hardware' && (
        <span className="text-[10px] text-white/30 truncate -mt-2">
          {sensor.hardwareName}
        </span>
      )}

      {/* Center: Value display */}
      <div className="flex justify-center py-2">
        {isUnavailable || (!reading && isOffline) ? (
          <span className="text-sm font-mono text-white/30">Sensor Unavailable</span>
        ) : reading && isTemperature ? (
          <TemperatureIndicator
            temperature={reading.temperature}
            thresholds={thresholds}
            size="md"
          />
        ) : reading ? (
          <span className="text-2xl font-mono font-bold" style={{ color: getSensorCategoryColor(sensor.sensorType) }}>
            {formatSensorValue(reading.temperature, sensor.sensorType)}
          </span>
        ) : (
          <span className="text-sm font-mono text-white/30">Sensor Unavailable</span>
        )}
      </div>

      {/* Temperature progress bar (only for temperature sensors with readings) */}
      {isTemperature && (
        <div className="w-full h-[3px] rounded-full bg-white/5 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${tempPercent}%`,
              background: reading ? getBarGradient(alertLevel) : 'transparent',
            }}
          />
        </div>
      )}

      {/* Bottom row: status + confidence + timestamp */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <StatusBadge level={alertLevel} isOffline={isOffline} />
          {/* Confidence indicator */}
          {reading && (
            <span className={`w-1.5 h-1.5 rounded-full ${getConfidenceColor(reading.confidence)}`}
              title={`Confidence: ${reading.confidence}`}
            />
          )}
        </div>
        {reading && (
          <span className="text-xs text-white/40 font-mono">
            {formatTimestamp(reading.timestamp)}
          </span>
        )}
      </div>
    </GlassCard>
  );
});

export default SensorCard;
