import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts';
import { usePolling } from '../hooks';
import { useSensorStore, useSettingsStore } from '../stores';
import SensorGroup from '../components/dashboard/SensorGroup';
import GlassCard from '../components/common/GlassCard';
import type { SensorCategory, SensorInfo, SensorReading } from '../types/sensor';
import type { Thresholds } from '../types/alert';

const CATEGORIES: SensorCategory[] = ['CPU', 'GPU', 'Storage', 'Motherboard', 'Other'];

function getAlertLevel(temperature: number, thresholds: Thresholds) {
  if (temperature >= thresholds.critical) return 'critical';
  if (temperature >= thresholds.warning) return 'warning';
  return 'normal';
}

/** Skeleton loading grid */
function LoadingSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="bg-glass-bg border border-glass-border rounded-card p-4 h-36 animate-pulse"
          style={{ animationDelay: `${i * 100}ms` }}
        >
          <div className="h-3 w-20 bg-white/10 rounded mb-4" />
          <div className="h-8 w-16 bg-white/10 rounded mx-auto mb-4" />
          <div className="h-2 w-full bg-white/10 rounded" />
        </div>
      ))}
    </div>
  );
}

/** No sensors detected state */
function NoSensorsState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-4">
      <span className="text-5xl">🔍</span>
      <h3 className="text-lg font-medium text-white/70">No Sensors Detected</h3>
      <p className="text-sm text-white/40 text-center max-w-md">
        The sensor bridge is initializing or no hardware sensors were found.
        Sensors will appear automatically once detected.
      </p>
      <p className="text-xs text-white/30 text-center">
        Check the Diagnostics page for details.
      </p>
    </div>
  );
}

/** Thermal warning banner */
function ThermalWarningBanner({ warnings }: { warnings: { name: string; level: string; temp: number }[] }) {
  if (warnings.length === 0) return null;

  const hasCritical = warnings.some((w) => w.level === 'critical');
  const borderColor = hasCritical ? 'border-[var(--accent-critical)]' : 'border-[var(--accent-warning)]';
  const glowColor = hasCritical ? 'var(--accent-critical)' : 'var(--accent-warning)';

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`bg-glass-bg backdrop-blur-glass border ${borderColor} rounded-card p-3 shadow-glass`}
      style={{ boxShadow: `0 0 20px ${glowColor}33` }}
    >
      <div className="flex items-center gap-3">
        <span className="text-lg">⚠️</span>
        <div className="flex flex-wrap gap-2">
          {warnings.map((w) => (
            <span
              key={w.name}
              className={`text-xs font-mono px-2 py-1 rounded-full border ${
                w.level === 'critical'
                  ? 'border-[var(--accent-critical)] text-[var(--accent-critical)] bg-[var(--accent-critical)]/10'
                  : 'border-[var(--accent-warning)] text-[var(--accent-warning)] bg-[var(--accent-warning)]/10'
              }`}
            >
              {w.name}: {w.temp.toFixed(1)}°C
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/** Mini sparkline chart for the hottest sensor */
function HottestSensorChart({ history }: { history: SensorReading[] }) {
  // Show last ~60 readings (2 minutes at 2s interval)
  const data = useMemo(() => {
    const recent = history.slice(-60);
    return recent.map((r) => ({ temp: r.temperature, time: r.timestamp }));
  }, [history]);

  if (data.length < 2) return null;

  return (
    <div className="h-12 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <YAxis domain={['dataMin - 2', 'dataMax + 2']} hide />
          <Line
            type="monotone"
            dataKey="temp"
            stroke="var(--accent-critical)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const DashboardPage: React.FC = () => {
  // Start data polling (real hardware or mock depending on environment)
  usePolling();

  // Read from stores
  const sensors = useSensorStore((s) => s.sensors);
  const latestReadings = useSensorStore((s) => s.latestReadings);
  const history = useSensorStore((s) => s.history);
  const isLoading = useSensorStore((s) => s.isLoading);
  const cpuMetrics = useSensorStore((s) => s.cpuMetrics);
  const thresholds = useSettingsStore((s) => s.thresholds);
  const defaultThresholds = useSettingsStore((s) => s.defaultThresholds);

  // Group sensors by category
  const sensorsByCategory = useMemo(() => {
    const groups: Record<SensorCategory, SensorInfo[]> = {
      CPU: [],
      GPU: [],
      Storage: [],
      Motherboard: [],
      Other: [],
    };
    for (const sensor of sensors) {
      if (groups[sensor.category]) {
        groups[sensor.category].push(sensor);
      } else {
        groups['Other'].push(sensor);
      }
    }
    return groups;
  }, [sensors]);

  // Compute system stats
  const stats = useMemo(() => {
    // STRICT: Only temperature sensors with valid readings (finite, > 0, < 150°C)
    const tempSensors = sensors.filter(s => s.sensorType === 'temperature');
    const tempReadings = tempSensors
      .map(s => latestReadings[s.id])
      .filter((r): r is SensorReading =>
        r !== undefined &&
        Number.isFinite(r.temperature) &&
        r.temperature > 0 &&
        r.temperature < 150
      );

    if (tempReadings.length === 0) {
      return { totalSensors: sensors.filter(s => s.status === 'active').length, highestTemp: 0, highestName: '—', avgTemp: 0 };
    }

    let highest = tempReadings[0];
    let sum = 0;
    for (const r of tempReadings) {
      sum += r.temperature;
      if (r.temperature > highest.temperature) highest = r;
    }
    const highestSensor = sensors.find(s => s.id === highest.sensorId);
    return {
      totalSensors: sensors.filter(s => s.status === 'active').length,
      highestTemp: highest.temperature,
      highestName: highestSensor?.name ?? highest.sensorId,
      avgTemp: sum / tempReadings.length,
    };
  }, [latestReadings, sensors]);

  // Determine thermal warnings
  const thermalWarnings = useMemo(() => {
    const warnings: { name: string; level: string; temp: number }[] = [];
    for (const sensor of sensors) {
      // STRICT: Only temperature sensors with valid values
      if (sensor.sensorType !== 'temperature') continue;
      const reading = latestReadings[sensor.id];
      if (!reading) continue;
      if (!Number.isFinite(reading.temperature) || reading.temperature <= 0 || reading.temperature >= 150) continue;
      const sensorThresholds = thresholds[sensor.id] ?? defaultThresholds;
      const level = getAlertLevel(reading.temperature, sensorThresholds);
      if (level !== 'normal') {
        warnings.push({ name: sensor.name, level, temp: reading.temperature });
      }
    }
    return warnings;
  }, [sensors, latestReadings, thresholds, defaultThresholds]);

  // Find hottest sensor history for mini chart
  const hottestHistory = useMemo(() => {
    if (stats.highestTemp === 0) return [];
    const tempSensors = sensors.filter(s => s.sensorType === 'temperature');
    const hottestSensor = tempSensors.find(s => latestReadings[s.id]?.temperature === stats.highestTemp);
    if (!hottestSensor) return [];
    return history[hottestSensor.id] ?? [];
  }, [sensors, latestReadings, history, stats.highestTemp]);

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      {/* Thermal Warning Banner */}
      <ThermalWarningBanner warnings={thermalWarnings} />

      {/* Loading State */}
      {isLoading ? (
        <LoadingSkeleton />
      ) : sensors.length === 0 ? (
        <NoSensorsState />
      ) : (
        <>
          {/* System Stats Row */}
          <motion.div
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.3 }}
          >
            {/* Total Sensors */}
            <GlassCard className="p-4" animate={false}>
              <div className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-wider text-white/40">Active Sensors</span>
                <span className="text-2xl font-mono font-bold text-[var(--accent-primary)]">
                  {stats.totalSensors}
                </span>
              </div>
            </GlassCard>

            {/* Highest Temperature */}
            <GlassCard className="p-4" animate={false}>
              <div className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-wider text-white/40">Hottest</span>
                <span className="text-2xl font-mono font-bold text-[var(--accent-critical)]">
                  {stats.highestTemp.toFixed(1)}°C
                </span>
                <span className="text-xs text-white/50 truncate">{stats.highestName}</span>
              </div>
            </GlassCard>

            {/* Average Temperature */}
            <GlassCard className="p-4" animate={false}>
              <div className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-wider text-white/40">Average</span>
                <span className="text-2xl font-mono font-bold text-[var(--accent-safe)]">
                  {stats.avgTemp.toFixed(1)}°C
                </span>
              </div>
            </GlassCard>

            {/* Power Draw */}
            <GlassCard className="p-4" animate={false}>
              <div className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-wider text-white/40">CPU Power</span>
                <span className="text-2xl font-mono font-bold text-[var(--accent-warning)]">
                  {cpuMetrics?.powerAvailable ? `${cpuMetrics.packagePower.toFixed(0)}W` : 'N/A'}
                </span>
                {cpuMetrics && !cpuMetrics.powerAvailable && (
                  <span className="text-[10px] text-white/30">No sensor</span>
                )}
              </div>
            </GlassCard>
          </motion.div>

          {/* Mini Chart - Hottest Sensor Trend */}
          {hottestHistory.length > 1 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.3 }}
            >
              <GlassCard className="p-4" animate={false}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs uppercase tracking-wider text-white/40">
                    Hottest Sensor Trend (last 2 min)
                  </span>
                  <span className="text-xs font-mono text-[var(--accent-critical)]">
                    {stats.highestName}
                  </span>
                </div>
                <HottestSensorChart history={hottestHistory} />
              </GlassCard>
            </motion.div>
          )}

          {/* Health Status Indicators */}
          <motion.div
            className="flex items-center gap-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.15, duration: 0.3 }}
          >
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  thermalWarnings.some((w) => w.level === 'critical')
                    ? 'bg-[var(--accent-critical)] animate-pulse'
                    : thermalWarnings.length > 0
                    ? 'bg-[var(--accent-warning)] animate-pulse'
                    : 'bg-[var(--accent-safe)]'
                }`}
              />
              <span className="text-xs text-white/50">
                {thermalWarnings.some((w) => w.level === 'critical')
                  ? 'Critical'
                  : thermalWarnings.length > 0
                  ? 'Warning'
                  : 'All Systems Normal'}
              </span>
            </div>
            <span className="text-white/20">|</span>
            <span className="text-xs text-white/40">
              {sensors.filter((s) => s.status === 'active').length}/{sensors.length} sensors online
            </span>
          </motion.div>

          {/* Sensor Groups */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.3 }}
          >
            {CATEGORIES.map((category) => (
              <SensorGroup
                key={category}
                category={category}
                sensors={sensorsByCategory[category]}
                readings={latestReadings}
                thresholds={thresholds}
                defaultThresholds={defaultThresholds}
              />
            ))}
          </motion.div>
        </>
      )}
    </motion.div>
  );
};

export default DashboardPage;
