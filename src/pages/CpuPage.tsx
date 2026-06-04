import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { usePolling } from '../hooks';
import { useSensorStore, useSettingsStore } from '../stores';
import SensorCard from '../components/dashboard/SensorCard';
import { SummaryCard, LoadingSkeleton, EmptyState } from '../components/common';
import { MiniChart } from '../components/charts';
import { convertTemperature } from '../utils/sensorFormat';

const CpuPage: React.FC = () => {
  // Start polling
  usePolling();

  const sensors = useSensorStore((state) => state.sensors);
  const latestReadings = useSensorStore((state) => state.latestReadings);
  const history = useSensorStore((state) => state.history);
  const cpuMetrics = useSensorStore((state) => state.cpuMetrics);
  const isLoading = useSensorStore((state) => state.isLoading);

  const thresholds = useSettingsStore((state) => state.thresholds);
  const defaultThresholds = useSettingsStore((state) => state.defaultThresholds);
  const temperatureUnit = useSettingsStore((state) => state.temperatureUnit);

  // Filter CPU sensors
  const cpuSensors = useMemo(() => {
    return sensors.filter((s) => s.category === 'CPU');
  }, [sensors]);

  // Group CPU sensors by type
  const groupedSensors = useMemo(() => {
    const groups = {
      temperature: [] as typeof cpuSensors,
      clock: [] as typeof cpuSensors,
      load: [] as typeof cpuSensors,
      power: [] as typeof cpuSensors,
      voltage: [] as typeof cpuSensors,
    };

    for (const sensor of cpuSensors) {
      if (sensor.sensorType in groups) {
        if (sensor.sensorType === 'temperature' && /critical|limit|trip|threshold|warning|tjmax/i.test(sensor.name)) {
          continue;
        }
        groups[sensor.sensorType as keyof typeof groups].push(sensor);
      }
    }

    return groups;
  }, [cpuSensors]);

  // Calculate CPU Stats
  const stats = useMemo(() => {
    const tempSensors = groupedSensors.temperature;
    const tempReadings = tempSensors
      .map((s) => latestReadings[s.id])
      .filter((r) => r !== undefined);

    let avgTemp = 0;
    let maxTemp = 0;

    if (tempReadings.length > 0) {
      const sum = tempReadings.reduce((acc, r) => acc + r.temperature, 0);
      avgTemp = sum / tempReadings.length;
      maxTemp = Math.max(...tempReadings.map((r) => r.temperature));
    }

    // Usage: fallback to cpuMetrics or average of core load sensors
    let usage = 0;
    if (cpuMetrics && cpuMetrics.usage['cpu-total'] !== undefined) {
      usage = cpuMetrics.usage['cpu-total'];
    } else {
      const loadReadings = groupedSensors.load
        .map((s) => latestReadings[s.id])
        .filter((r) => r !== undefined);
      if (loadReadings.length > 0) {
        usage = loadReadings.reduce((acc, r) => acc + r.temperature, 0) / loadReadings.length;
      }
    }

    // Package power: cpuMetrics or power sensor
    let power = 0;
    if (cpuMetrics && cpuMetrics.packagePower !== undefined) {
      power = cpuMetrics.packagePower;
    } else {
      const powerReading = groupedSensors.power.length > 0 ? latestReadings[groupedSensors.power[0].id] : null;
      if (powerReading) {
        power = powerReading.temperature;
      }
    }

    return {
      avgTemp: convertTemperature(avgTemp, temperatureUnit),
      maxTemp: convertTemperature(maxTemp, temperatureUnit),
      usage,
      power,
    };
  }, [groupedSensors, latestReadings, cpuMetrics, temperatureUnit]);

  // Prepare chart data (last 2 minutes / 60 points)
  const chartsData = useMemo(() => {
    // Find package temp or first core temp
    const tempSensorId = sensors.find(s => 
      s.category === 'CPU' && s.sensorType === 'temperature' &&
      /package|core max|peci|enhanced cpu/i.test(s.name)
    )?.id || groupedSensors.temperature[0]?.id;
    const loadSensorId = sensors.find(s => s.id === 'cpu-load-total' && s.category === 'CPU')?.id || groupedSensors.load[0]?.id;

    const tempHist = tempSensorId ? (history[tempSensorId] ?? []) : [];
    const loadHist = loadSensorId ? (history[loadSensorId] ?? []) : [];

    const tempPoints = tempHist.slice(-60).map((r) => ({
      time: r.timestamp,
      temp: convertTemperature(r.temperature, temperatureUnit),
    }));

    const loadPoints = loadHist.slice(-60).map((r) => ({
      time: r.timestamp,
      load: r.temperature,
    }));

    return {
      tempPoints,
      loadPoints,
      tempSensorName: tempSensorId ? (sensors.find(s => s.id === tempSensorId)?.name || 'CPU Package') : 'CPU Temp',
      loadSensorName: loadSensorId ? (sensors.find(s => s.id === loadSensorId)?.name || 'CPU Total Load') : 'CPU Load',
    };
  }, [history, groupedSensors, sensors, temperatureUnit]);

  if (isLoading) {
    return <LoadingSkeleton count={6} />;
  }

  if (cpuSensors.length === 0) {
    return (
      <EmptyState
        title="No CPU Sensors Found"
        description="We couldn't detect any CPU sensors. Please verify the hardware bridge status on the Diagnostics page."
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
      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="Average Core Temp"
          value={`${stats.avgTemp.toFixed(1)}°${temperatureUnit}`}
          glowColor="var(--accent-safe)"
          valueColor="text-[var(--accent-safe)]"
        />
        <SummaryCard
          label="Max Core Temp"
          value={`${stats.maxTemp.toFixed(1)}°${temperatureUnit}`}
          glowColor="var(--accent-critical)"
          valueColor="text-[var(--accent-critical)]"
        />
        <SummaryCard
          label="CPU Usage"
          value={`${stats.usage.toFixed(1)}%`}
          glowColor="var(--accent-primary)"
          valueColor="text-[var(--accent-primary)]"
        />
        <SummaryCard
          label="Package Power"
          value={`${stats.power.toFixed(1)} W`}
          glowColor="var(--accent-warning)"
          valueColor="text-[var(--accent-warning)]"
        />
      </div>

      {/* Real-time Trend Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass">
          <h4 className="text-xs uppercase tracking-wider text-white/40 mb-3 font-semibold">
            {chartsData.tempSensorName} Trend (Last 2 Min)
          </h4>
          <MiniChart
            data={chartsData.tempPoints}
            dataKeys={['temp']}
            colors={['var(--accent-critical)']}
            height={90}
            domain={temperatureUnit === 'F' ? [32, 230] : [0, 110]}
          />
        </div>
        <div className="p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass">
          <h4 className="text-xs uppercase tracking-wider text-white/40 mb-3 font-semibold">
            {chartsData.loadSensorName} Trend (Last 2 Min)
          </h4>
          <MiniChart
            data={chartsData.loadPoints}
            dataKeys={['load']}
            colors={['var(--accent-primary)']}
            height={90}
            domain={[0, 100]}
          />
        </div>
      </div>

      {/* Grouped CPU Sensors */}
      <div className="flex flex-col gap-6">
        {groupedSensors.temperature.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
              🌡 Temperature Sensors
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {groupedSensors.temperature.map((sensor) => (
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

        {groupedSensors.clock.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
              ⚡ Core Clocks
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {groupedSensors.clock.map((sensor) => (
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

        {groupedSensors.load.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
              📊 Core Utilization
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {groupedSensors.load.map((sensor) => (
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

        {groupedSensors.power.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
              🔌 Power Consumption
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {groupedSensors.power.map((sensor) => (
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

        {groupedSensors.voltage.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
              🔋 Voltage Sensors
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {groupedSensors.voltage.map((sensor) => (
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
      </div>
    </motion.div>
  );
};

export default CpuPage;

