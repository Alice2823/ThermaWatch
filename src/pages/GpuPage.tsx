import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { usePolling } from '../hooks';
import { useSensorStore, useSettingsStore } from '../stores';
import SensorCard from '../components/dashboard/SensorCard';
import { SummaryCard, LoadingSkeleton, EmptyState } from '../components/common';
import { MiniChart } from '../components/charts';
import { convertTemperature, formatSensorValue } from '../utils/sensorFormat';

const GpuPage: React.FC = () => {
  // Start polling
  usePolling();

  const sensors = useSensorStore((state) => state.sensors);
  const latestReadings = useSensorStore((state) => state.latestReadings);
  const history = useSensorStore((state) => state.history);
  const isLoading = useSensorStore((state) => state.isLoading);

  const thresholds = useSettingsStore((state) => state.thresholds);
  const defaultThresholds = useSettingsStore((state) => state.defaultThresholds);
  const temperatureUnit = useSettingsStore((state) => state.temperatureUnit);

  // Filter GPU sensors
  const gpuSensors = useMemo(() => {
    return sensors.filter((s) => s.category === 'GPU');
  }, [sensors]);

  // Group GPU sensors by type for calculations
  const groupedSensors = useMemo(() => {
    const groups = {
      temperature: [] as typeof gpuSensors,
      clock: [] as typeof gpuSensors,
      load: [] as typeof gpuSensors,
      power: [] as typeof gpuSensors,
      fan: [] as typeof gpuSensors,
    };

    for (const sensor of gpuSensors) {
      if (sensor.sensorType in groups) {
        if (sensor.sensorType === 'temperature' && /critical|limit|trip|threshold|warning|tjmax/i.test(sensor.name)) {
          continue;
        }
        groups[sensor.sensorType as keyof typeof groups].push(sensor);
      }
    }

    return groups;
  }, [gpuSensors]);

  // Find specific GPU readings for summary cards
  const stats = useMemo(() => {
    let coreTempSensor: typeof gpuSensors[number] | undefined = gpuSensors.find(s => s.id.includes('temp-core')) || groupedSensors.temperature[0];
    let isFallbackTemp = false;
    if (!coreTempSensor) {
      coreTempSensor = sensors.find(s => s.category === 'CPU' && s.sensorType === 'temperature');
      if (coreTempSensor) {
        isFallbackTemp = true;
      }
    }
    const coreLoadSensor = gpuSensors.find(s => s.id.includes('load-core')) || groupedSensors.load[0];
    const vramLoadSensor = gpuSensors.find(s => s.id.includes('load-vram')) || gpuSensors.find(s => s.id.includes('vram')) || groupedSensors.load[1];
    const powerSensor = gpuSensors.find(s => s.sensorType === 'power');
    const coreClockSensor = gpuSensors.find(s => s.id.includes('clock-core'));
    const memClockSensor = gpuSensors.find(s => s.id.includes('clock-memory'));

    const coreTemp = coreTempSensor ? (latestReadings[coreTempSensor.id]?.temperature ?? 0) : 0;
    const coreLoad = coreLoadSensor ? (latestReadings[coreLoadSensor.id]?.temperature ?? 0) : 0;
    const vramLoad = vramLoadSensor ? (latestReadings[vramLoadSensor.id]?.temperature ?? 0) : 0;
    const power = powerSensor ? (latestReadings[powerSensor.id]?.temperature ?? 0) : 0;
    const coreClock = coreClockSensor ? (latestReadings[coreClockSensor.id]?.temperature ?? 0) : 0;
    const memClock = memClockSensor ? (latestReadings[memClockSensor.id]?.temperature ?? 0) : 0;

    return {
      coreTemp: convertTemperature(coreTemp, temperatureUnit),
      coreLoad,
      vramLoad,
      power,
      coreClock,
      memClock,
      hardwareName: gpuSensors[0]?.hardwareName || 'GPU',
      isFallbackTemp,
    };
  }, [sensors, gpuSensors, groupedSensors, latestReadings, temperatureUnit]);

  // Prepare chart data (last 2 minutes / 60 points)
  const chartsData = useMemo(() => {
    let coreTempSensor: typeof gpuSensors[number] | undefined = gpuSensors.find(s => s.id.includes('temp-core')) || groupedSensors.temperature[0];
    let isFallbackTemp = false;
    if (!coreTempSensor) {
      coreTempSensor = sensors.find(s => s.category === 'CPU' && s.sensorType === 'temperature');
      if (coreTempSensor) {
        isFallbackTemp = true;
      }
    }
    const coreLoadSensor = gpuSensors.find(s => s.id.includes('load-core')) || groupedSensors.load[0];

    const tempHist = coreTempSensor ? (history[coreTempSensor.id] ?? []) : [];
    const loadHist = coreLoadSensor ? (history[coreLoadSensor.id] ?? []) : [];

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
      tempSensorName: coreTempSensor ? (isFallbackTemp ? 'GPU Temp (CPU Die)' : coreTempSensor.name) : 'GPU Temp',
      loadSensorName: coreLoadSensor ? coreLoadSensor.name : 'GPU Load',
    };
  }, [sensors, history, gpuSensors, groupedSensors, temperatureUnit]);

  if (isLoading) {
    return <LoadingSkeleton count={6} />;
  }

  const setDemoMode = useSettingsStore((state) => state.setDemoMode);

  if (gpuSensors.length === 0) {
    return (
      <EmptyState
        title="No GPU Sensors Found"
        description="We couldn't detect any GPU sensors on your hardware. Some devices only have integrated graphics with basic telemetry."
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
        <h2 className="text-xl font-bold text-white/90">{stats.hardwareName}</h2>
        <p className="text-xs text-white/40">Real-time GPU core telemetry and hardware health</p>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <SummaryCard
          label={stats.isFallbackTemp ? "GPU Temp (CPU Die)" : "GPU Temp"}
          value={`${stats.coreTemp.toFixed(1)}°${temperatureUnit}`}
          glowColor="var(--accent-critical)"
          valueColor="text-[var(--accent-critical)]"
        />
        <SummaryCard
          label="GPU Load"
          value={`${stats.coreLoad.toFixed(1)}%`}
          glowColor="var(--accent-primary)"
          valueColor="text-[var(--accent-primary)]"
        />
        <SummaryCard
          label="VRAM Load"
          value={`${stats.vramLoad.toFixed(1)}%`}
          glowColor="var(--accent-warning)"
          valueColor="text-[var(--accent-warning)]"
        />
        <SummaryCard
          label="GPU Power"
          value={`${stats.power.toFixed(1)} W`}
          glowColor="var(--accent-warning)"
          valueColor="text-[var(--accent-warning)]"
        />
        <SummaryCard
          label="Core Clock"
          value={formatSensorValue(stats.coreClock, 'clock')}
          glowColor="var(--accent-safe)"
          valueColor="text-[var(--accent-safe)]"
        />
        <SummaryCard
          label="VRAM Clock"
          value={formatSensorValue(stats.memClock, 'clock')}
          glowColor="var(--accent-safe)"
          valueColor="text-[var(--accent-safe)]"
        />
      </div>

      {/* Real-time Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass">
          <h4 className="text-xs uppercase tracking-wider text-white/40 mb-3 font-semibold">
            {chartsData.tempSensorName} Trend (Last 2 Min)
          </h4>
          <MiniChart
            data={chartsData.tempPoints}
            dataKeys={['temp']}
            colors={['var(--accent-critical)']}
            height={95}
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
            height={95}
            domain={[0, 100]}
          />
        </div>
      </div>

      {/* Sensor Cards List */}
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-3">
          🔌 GPU Telemetry Sensors
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {gpuSensors.map((sensor) => (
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

export default GpuPage;

