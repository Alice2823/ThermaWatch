import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { usePolling } from '../hooks';
import { useSensorStore, useSettingsStore } from '../stores';
import SensorCard from '../components/dashboard/SensorCard';
import { GaugeIndicator, LoadingSkeleton, EmptyState } from '../components/common';
import { MiniChart } from '../components/charts';

const CoolingPage: React.FC = () => {
  // Start polling
  usePolling();

  const sensors = useSensorStore((state) => state.sensors);
  const latestReadings = useSensorStore((state) => state.latestReadings);
  const history = useSensorStore((state) => state.history);
  const isLoading = useSensorStore((state) => state.isLoading);

  const thresholds = useSettingsStore((state) => state.thresholds);
  const defaultThresholds = useSettingsStore((state) => state.defaultThresholds);

  // Filter cooling related sensors (fan speeds & control loads)
  const coolingSensors = useMemo(() => {
    return sensors.filter(
      (s) =>
        s.sensorType === 'fan' ||
        s.id.includes('cooling') ||
        s.name.toLowerCase().includes('fan') ||
        s.name.toLowerCase().includes('pump')
    );
  }, [sensors]);

  const fanSensors = useMemo(() => {
    return coolingSensors.filter((s) => s.sensorType === 'fan');
  }, [coolingSensors]);

  const controlSensors = useMemo(() => {
    return coolingSensors.filter((s) => s.sensorType === 'load');
  }, [coolingSensors]);

  // Max RPM Helper
  const getMaxRpm = (id: string): number => {
    if (id.includes('pump')) return 4000;
    if (id.includes('cpu')) return 2200;
    if (id.includes('gpu')) return 3000;
    return 1500; // system fans
  };

  // Color Helper for fans
  const getFanColor = (id: string): string => {
    if (id.includes('cpu')) return 'var(--accent-primary)';
    if (id.includes('pump')) return '#ff3366'; // Pinkish-red for pump
    if (id.includes('gpu')) return 'var(--accent-warning)';
    return 'var(--accent-safe)'; // Green for sys fans
  };

  // Combined Fan RPM Chart Data (last 2 minutes / 60 points)
  const chartData = useMemo(() => {
    if (fanSensors.length === 0) return [];

    const timestampSet = new Set<number>();
    for (const fs of fanSensors) {
      const hist = history[fs.id] ?? [];
      for (const r of hist) {
        timestampSet.add(r.timestamp);
      }
    }

    const sortedTimestamps = Array.from(timestampSet).sort((a, b) => a - b).slice(-60);

    return sortedTimestamps.map((ts) => {
      const point: any = { time: ts };
      for (const fs of fanSensors) {
        const hist = history[fs.id] ?? [];
        const match = hist.find((r) => r.timestamp === ts);
        if (match) {
          point[fs.id] = match.temperature;
        }
      }
      return point;
    });
  }, [fanSensors, history]);

  if (isLoading) {
    return <LoadingSkeleton count={4} />;
  }

  const setDemoMode = useSettingsStore((state) => state.setDemoMode);

  if (coolingSensors.length === 0) {
    return (
      <EmptyState
        title="No Cooling Sensors Found"
        description="We couldn't detect any fan speed or pump sensors on your hardware. Laptops and virtual machines often do not expose fan telemetry."
        action={
          <button
            onClick={() => setDemoMode(true)}
            className="px-4 py-2 mt-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/80 text-bg-primary rounded-lg text-xs font-semibold font-sans shadow-lg transition-all"
          >
            Enable Demo Mode (Simulate Sensors)
          </button>
        }
      />
    );
  }

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex flex-col gap-1 -mb-2">
        <h2 className="text-xl font-bold text-white/90">Cooling & Fan Speed Telemetry</h2>
        <p className="text-xs text-white/40">Real-time status of cooling fans, water pump speeds and pwm controllers</p>
      </div>

      {/* RPM Gauges */}
      {fanSensors.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-4">
            🌀 Active Fan Gauges
          </h3>
          <div className="flex flex-wrap gap-6 justify-start">
            {fanSensors.map((sensor) => {
              const reading = latestReadings[sensor.id]?.temperature ?? 0;
              const maxRpm = getMaxRpm(sensor.id);
              const color = getFanColor(sensor.id);

              return (
                <GaugeIndicator
                  key={sensor.id}
                  value={reading}
                  max={maxRpm}
                  label={sensor.name}
                  unit="RPM"
                  color={color}
                  size={130}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Combined RPM Trend Graph */}
      {chartData.length > 0 && (
        <div className="p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass">
          <div className="flex flex-wrap items-center justify-between mb-4 gap-2">
            <h4 className="text-xs uppercase tracking-wider text-white/40 font-semibold">
              RPM Trend (Last 2 Min)
            </h4>
            <div className="flex flex-wrap gap-4 text-[10px] font-mono">
              {fanSensors.map((fs) => (
                <span key={fs.id} className="flex items-center gap-1.5" style={{ color: getFanColor(fs.id) }}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: getFanColor(fs.id) }} />
                  {fs.name}
                </span>
              ))}
            </div>
          </div>
          <MiniChart
            data={chartData}
            dataKeys={fanSensors.map((fs) => fs.id)}
            colors={fanSensors.map((fs) => getFanColor(fs.id))}
            height={110}
            domain={[0, 'dataMax + 200']}
          />
        </div>
      )}

      {/* Fan Controllers / Duty Cycle */}
      {controlSensors.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
            ⚙ PWM Controllers
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {controlSensors.map((sensor) => (
              <SensorCard
                key={sensor.id}
                sensor={sensor}
                reading={latestReadings[sensor.id] ?? null}
                thresholds={thresholds[sensor.id] ?? defaultThresholds}
              />
            ))}
          </div>
        </div>
      )}

      {/* Individual Sensor Cards */}
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
          🔌 All Cooling Sensors
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {coolingSensors.map((sensor) => (
            <SensorCard
              key={sensor.id}
              sensor={sensor}
              reading={latestReadings[sensor.id] ?? null}
              thresholds={thresholds[sensor.id] ?? defaultThresholds}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
};

export default CoolingPage;

