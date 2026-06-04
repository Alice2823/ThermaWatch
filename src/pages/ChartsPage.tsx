import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import TimeSeriesChart from '../components/charts/TimeSeriesChart';
import SensorSelector from '../components/charts/SensorSelector';
import { useSensorStore, useSettingsStore } from '../stores';
import { usePolling } from '../hooks';
import GlassCard from '../components/common/GlassCard';
import type { SensorInfo, SensorReading, SensorCategory } from '../types';
import { formatSensorValue } from '../utils/sensorFormat';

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
    default:
      return '🌡';
  }
}

interface SensorPanelProps {
  sensor: SensorInfo;
  history: SensorReading[];
  latestReading?: SensorReading;
  sensors: SensorInfo[];
  defaultThresholds: { warning: number; critical: number };
}

const SensorPanel: React.FC<SensorPanelProps> = ({
  sensor,
  history,
  latestReading,
  sensors,
  defaultThresholds,
}) => {
  const currentVal = latestReading?.temperature;

  const temps = useMemo(() => history.map((r) => r.temperature), [history]);
  const minVal = useMemo(() => (temps.length > 0 ? Math.min(...temps) : currentVal), [temps, currentVal]);
  const maxVal = useMemo(() => (temps.length > 0 ? Math.max(...temps) : currentVal), [temps, currentVal]);

  const isTemp = sensor.sensorType === 'temperature';
  
  // Styling based on alert status
  let valueColor = 'text-white';
  let glowColor = 'rgba(255, 255, 255, 0.1)';

  if (isTemp && currentVal !== undefined) {
    if (currentVal >= defaultThresholds.critical) {
      valueColor = 'text-[var(--accent-critical)]';
      glowColor = 'var(--accent-critical)';
    } else if (currentVal >= defaultThresholds.warning) {
      valueColor = 'text-[var(--accent-warning)]';
      glowColor = 'var(--accent-warning)';
    } else {
      valueColor = 'text-[var(--accent-safe)]';
      glowColor = 'var(--accent-safe)';
    }
  } else {
    valueColor = 'text-[var(--accent-primary)]';
    glowColor = 'var(--accent-primary)';
  }

  return (
    <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xl leading-none">{getCategoryIcon(sensor.category)}</span>
          <div className="flex flex-col">
            <h4 className="font-bold text-white/95 text-sm md:text-base">{sensor.name}</h4>
            <span className="text-[10px] text-white/40 uppercase tracking-widest font-mono">
              {sensor.hardwareName} • {sensor.sensorType}
            </span>
          </div>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/50 font-mono uppercase">
          {sensor.source === 'libreHardwareMonitor' ? 'LHM' : 'Sys'}
        </span>
      </div>

      {/* Grid Layout: Chart vs. Readings */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Graph (3/4 width on desktop) */}
        <div className="lg:col-span-3 h-[240px]">
          <TimeSeriesChart
            sensorIds={[sensor.id]}
            history={{ [sensor.id]: history }}
            sensors={sensors}
            warningThreshold={defaultThresholds.warning}
            criticalThreshold={defaultThresholds.critical}
            height={240}
            showReferenceLines={true}
            borderless={true}
          />
        </div>

        {/* Reading Section (1/4 width on desktop) */}
        <div className="flex flex-col justify-between gap-4 p-4 rounded-xl border border-glass-border bg-white/5 backdrop-blur-sm">
          {/* Current Value Display */}
          <div className="flex flex-col items-center justify-center text-center py-2 flex-grow">
            <span className="text-[10px] uppercase tracking-widest text-white/45 font-bold mb-1">
              Current Reading
            </span>
            {currentVal !== undefined ? (
              <span
                className={`text-3xl md:text-4xl font-mono font-bold tracking-tight ${valueColor}`}
                style={{ textShadow: `0 0 20px ${glowColor}50` }}
              >
                {formatSensorValue(currentVal, sensor.sensorType)}
              </span>
            ) : (
              <span className="text-2xl font-mono text-white/20 font-bold">N/A</span>
            )}
          </div>

          {/* Separator / Details */}
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-center">
            <div className="flex flex-col">
              <span className="text-[9px] uppercase tracking-wider text-white/35 font-semibold mb-0.5">Min</span>
              {minVal !== undefined && minVal !== null ? (
                <span className="text-sm font-mono font-bold text-white/70">
                  {formatSensorValue(minVal, sensor.sensorType)}
                </span>
              ) : (
                <span className="text-xs font-mono text-white/20">N/A</span>
              )}
            </div>
            <div className="flex flex-col border-l border-white/10">
              <span className="text-[9px] uppercase tracking-wider text-white/35 font-semibold mb-0.5">Max</span>
              {maxVal !== undefined && maxVal !== null ? (
                <span className="text-sm font-mono font-bold text-white/70">
                  {formatSensorValue(maxVal, sensor.sensorType)}
                </span>
              ) : (
                <span className="text-xs font-mono text-white/20">N/A</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </GlassCard>
  );
};

const ChartsPage: React.FC = () => {
  // Ensure data is flowing (in case user navigates directly to /charts)
  usePolling();

  // Track selected sensor IDs
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // Track layout view mode: combined chart vs separate panels
  const [viewMode, setViewMode] = useState<'combined' | 'separate'>('combined');

  // Read from stores
  const sensors = useSensorStore((s) => s.sensors);
  const latestReadings = useSensorStore((s) => s.latestReadings);
  const history = useSensorStore((s) => s.history);
  const defaultThresholds = useSettingsStore((s) => s.defaultThresholds);

  // Determine if selected sensors have any history data
  const hasHistoryData = useMemo(() => {
    if (selectedIds.length === 0) return false;
    return selectedIds.some(
      (id) => history[id] !== undefined && history[id].length > 0
    );
  }, [selectedIds, history]);

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      {/* Sensor Selector & View Options Header */}
      <div className="flex flex-col gap-4">
        {selectedIds.length > 0 && (
          <div className="flex items-center justify-between">
            <h3 className="text-sm uppercase tracking-wider font-semibold text-white/50">
              Telemetry Charts
            </h3>
            {/* View Mode Switcher */}
            <div className="flex items-center gap-1.5 p-1 rounded-lg border border-glass-border bg-glass-bg">
              <button
                onClick={() => setViewMode('combined')}
                className={`text-xs px-3 py-1.5 rounded-md font-semibold transition-all select-none cursor-pointer ${
                  viewMode === 'combined'
                    ? 'bg-[var(--accent-primary)] text-bg-primary shadow-md'
                    : 'text-white/60 hover:text-white/90 hover:bg-white/5'
                }`}
              >
                Combined Chart
              </button>
              <button
                onClick={() => setViewMode('separate')}
                className={`text-xs px-3 py-1.5 rounded-md font-semibold transition-all select-none cursor-pointer ${
                  viewMode === 'separate'
                    ? 'bg-[var(--accent-primary)] text-bg-primary shadow-md'
                    : 'text-white/60 hover:text-white/90 hover:bg-white/5'
                }`}
              >
                Separate Panels
              </button>
            </div>
          </div>
        )}

        <GlassCard className="p-4" animate={false}>
          <div className="flex flex-col gap-3">
            <span className="text-xs uppercase tracking-wider text-white/40">
              Select Sensors (max 12)
            </span>
            <SensorSelector
              sensors={sensors}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              maxSelection={12}
            />
          </div>
        </GlassCard>
      </div>

      {/* Dynamic Main Chart Area */}
      {selectedIds.length === 0 ? (
        /* Empty state: no sensors selected */
        <GlassCard className="p-8" animate={false}>
          <div className="flex flex-col items-center justify-center text-center gap-3 py-12">
            <span className="text-4xl">📊</span>
            <p className="text-white/60 text-sm">
              Select sensors to view temperature history
            </p>
          </div>
        </GlassCard>
      ) : !hasHistoryData ? (
        /* No-data state: sensors selected but no history yet */
        <GlassCard className="p-8" animate={false}>
          <div className="flex flex-col items-center justify-center text-center gap-3 py-12">
            <span className="text-4xl animate-pulse">⏳</span>
            <p className="text-white/60 text-sm">
              Data collection in progress...
            </p>
          </div>
        </GlassCard>
      ) : viewMode === 'combined' ? (
        /* Combined Chart View */
        <TimeSeriesChart
          sensorIds={selectedIds}
          history={history}
          sensors={sensors}
          warningThreshold={defaultThresholds.warning}
          criticalThreshold={defaultThresholds.critical}
        />
      ) : (
        /* Separate Panels View */
        <div className="flex flex-col gap-6">
          {selectedIds.map((id) => {
            const sensor = sensors.find((s) => s.id === id);
            if (!sensor) return null;
            return (
              <SensorPanel
                key={id}
                sensor={sensor}
                history={history[id] ?? []}
                latestReading={latestReadings[id]}
                sensors={sensors}
                defaultThresholds={defaultThresholds}
              />
            );
          })}
        </div>
      )}
    </motion.div>
  );
};

export default ChartsPage;
