import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { usePolling } from '../hooks';
import { useSensorStore, useSettingsStore } from '../stores';
import SensorCard from '../components/dashboard/SensorCard';
import { SummaryCard, LoadingSkeleton, EmptyState } from '../components/common';
import { MiniChart } from '../components/charts';
import { convertTemperature, formatSensorValue } from '../utils/sensorFormat';

const StoragePage: React.FC = () => {
  // Start polling
  usePolling();

  const sensors = useSensorStore((state) => state.sensors);
  const latestReadings = useSensorStore((state) => state.latestReadings);
  const history = useSensorStore((state) => state.history);
  const isLoading = useSensorStore((state) => state.isLoading);

  const thresholds = useSettingsStore((state) => state.thresholds);
  const defaultThresholds = useSettingsStore((state) => state.defaultThresholds);
  const temperatureUnit = useSettingsStore((state) => state.temperatureUnit);

  // Filter storage sensors
  const storageSensors = useMemo(() => {
    return sensors.filter((s) => s.category === 'Storage');
  }, [sensors]);

  // Group sensors by drive (hardwareName)
  const drives = useMemo(() => {
    const grouped: Record<string, typeof storageSensors> = {};
    for (const sensor of storageSensors) {
      const driveName = sensor.hardwareName || 'Unknown Drive';
      if (sensor.sensorType === 'temperature' && /critical|limit|trip|threshold|warning|tjmax/i.test(sensor.name)) {
        continue;
      }
      if (!grouped[driveName]) {
        grouped[driveName] = [];
      }
      grouped[driveName].push(sensor);
    }
    return grouped;
  }, [storageSensors]);

  // Generate chart and card statistics helper per drive
  const driveStats = useMemo(() => {
    const stats: Record<string, {
      temp: number;
      readSpeed: number;
      writeSpeed: number;
      written: number;
      health: number;
      spare: number;
      throughputData: any[];
      sensors: typeof storageSensors;
    }> = {};

    // Preprocess: Separate motherboard/system sensors from real physical drives to support temperature fallback/borrowing
    const realDrives: Record<string, typeof storageSensors> = {};
    const systemSensors: typeof storageSensors = [];

    const isSystemNode = (name: string) => 
      /motherboard|mainboard|superio|embeddedcontroller|system|acpi|asus|gigabyte|msi|asrock|biostar|evga|nzxt|lenovo|dell|hp|acer|apple/i.test(name);

    for (const [driveName, driveSensors] of Object.entries(drives)) {
      if (isSystemNode(driveName)) {
        systemSensors.push(...driveSensors);
      } else {
        realDrives[driveName] = [...driveSensors];
      }
    }

    const systemTempSensors = systemSensors.filter(s => s.sensorType === 'temperature');
    const usedSystemTempIds = new Set<string>();

    if (Object.keys(realDrives).length > 0 && systemTempSensors.length > 0) {
      for (const [driveName, driveSensors] of Object.entries(realDrives)) {
        const hasTemp = driveSensors.some(s => s.sensorType === 'temperature');
        if (!hasTemp) {
          const nameLower = driveName.toLowerCase();
          const isNvme = nameLower.includes('nvme') || nameLower.includes('m.2');
          const isSsd = nameLower.includes('ssd');
          const isHdd = nameLower.includes('hdd') || nameLower.includes('hard') || nameLower.includes('wd') || nameLower.includes('seagate');

          // First pass: match by name keywords
          let borrowed = systemTempSensors.find(s => {
            if (usedSystemTempIds.has(s.id)) return false;
            const sNameLower = s.name.toLowerCase();
            if (isNvme && (sNameLower.includes('nvme') || sNameLower.includes('ssd'))) return true;
            if (isSsd && sNameLower.includes('ssd')) return true;
            if (isHdd && sNameLower.includes('hdd')) return true;
            return false;
          });

          // Second pass: fallback to first unused system temp sensor
          if (!borrowed) {
            borrowed = systemTempSensors.find(s => !usedSystemTempIds.has(s.id));
          }

          if (borrowed) {
            usedSystemTempIds.add(borrowed.id);
            driveSensors.push(borrowed);
          }
        }
      }

      // Collect unused system sensors to display them separately
      const unusedSystemSensors = systemTempSensors.filter(s => !usedSystemTempIds.has(s.id));
      if (unusedSystemSensors.length > 0) {
        realDrives['System Storage Sensors'] = unusedSystemSensors;
      }
    } else if (Object.keys(realDrives).length === 0) {
      // Fallback to original drives list if no real drives are detected
      for (const [driveName, driveSensors] of Object.entries(drives)) {
        realDrives[driveName] = [...driveSensors];
      }
    }

    for (const [driveName, driveSensors] of Object.entries(realDrives)) {
      const tempSensor = driveSensors.find(s => s.sensorType === 'temperature');
      const readSensor = driveSensors.find(s => s.sensorType === 'throughput' && s.id.includes('read'));
      const writeSensor = driveSensors.find(s => s.sensorType === 'throughput' && s.id.includes('write'));
      const writtenSensor = driveSensors.find(s => s.sensorType === 'data');
      const healthSensor = driveSensors.find(s => s.sensorType === 'load' && s.id.includes('health'));
      const spareSensor = driveSensors.find(s => s.sensorType === 'load' && s.id.includes('spare'));

      const temp = tempSensor ? (latestReadings[tempSensor.id]?.temperature ?? 0) : 0;
      const readSpeed = readSensor ? (latestReadings[readSensor.id]?.temperature ?? 0) : 0;
      const writeSpeed = writeSensor ? (latestReadings[writeSensor.id]?.temperature ?? 0) : 0;
      const written = writtenSensor ? (latestReadings[writtenSensor.id]?.temperature ?? 0) : 0;
      const health = healthSensor ? (latestReadings[healthSensor.id]?.temperature ?? 100) : 100;
      const spare = spareSensor ? (latestReadings[spareSensor.id]?.temperature ?? 100) : 100;

      // Throughput chart merge (last 2 minutes / 60 points) in MB/s
      const readHist = readSensor ? (history[readSensor.id] ?? []) : [];
      const writeHist = writeSensor ? (history[writeSensor.id] ?? []) : [];

      const readMap = new Map<number, number>();
      for (const r of readHist) {
        readMap.set(r.timestamp, r.temperature / (1024 * 1024)); // B/s -> MB/s
      }

      const timestamps = Array.from(new Set([
        ...readHist.map(r => r.timestamp),
        ...writeHist.map(r => r.timestamp)
      ])).sort((a, b) => a - b).slice(-60);

      const throughputData = timestamps.map(ts => {
        const writeReading = writeHist.find(r => r.timestamp === ts);
        const writeVal = writeReading ? writeReading.temperature / (1024 * 1024) : 0;
        return {
          time: ts,
          read: readMap.get(ts) ?? 0,
          write: writeVal,
        };
      });

      stats[driveName] = {
        temp,
        readSpeed,
        writeSpeed,
        written,
        health,
        spare,
        throughputData,
        sensors: driveSensors,
      };
    }

    return stats;
  }, [drives, latestReadings, history]);

  if (isLoading) {
    return <LoadingSkeleton count={4} />;
  }

  const setDemoMode = useSettingsStore((state) => state.setDemoMode);

  if (storageSensors.length === 0) {
    return (
      <EmptyState
        title="No Storage Sensors Found"
        description="We couldn't detect any storage sensors (SSD/NVMe) on your hardware."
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
      className="flex flex-col gap-8"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {Object.entries(driveStats).map(([driveName, data]) => {
        const driveTemp = convertTemperature(data.temp, temperatureUnit);

        return (
          <div key={driveName} className="flex flex-col gap-4 border-b border-glass-border pb-6 last:border-b-0 last:pb-0">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <h3 className="text-lg font-bold text-white/90">{driveName}</h3>
                <span className="text-xs text-white/40">NVMe/SSD Disk Drive Telemetry</span>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full border border-glass-border bg-glass-bg font-mono font-bold ${
                data.health < 80 ? 'text-[var(--accent-critical)] border-[var(--accent-critical)]/30' : 'text-[var(--accent-safe)] border-[var(--accent-safe)]/30'
              }`}>
                Health: {data.health.toFixed(0)}%
              </span>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              <SummaryCard
                label="Drive Temp"
                value={`${driveTemp.toFixed(1)}°${temperatureUnit}`}
                glowColor={data.temp > 50 ? 'var(--accent-warning)' : 'var(--accent-safe)'}
                valueColor={data.temp > 50 ? 'text-[var(--accent-warning)]' : 'text-[var(--accent-safe)]'}
              />
              <SummaryCard
                label="Read Speed"
                value={formatSensorValue(data.readSpeed, 'throughput')}
                glowColor="var(--accent-primary)"
                valueColor="text-[var(--accent-primary)]"
              />
              <SummaryCard
                label="Write Speed"
                value={formatSensorValue(data.writeSpeed, 'throughput')}
                glowColor="var(--accent-primary)"
                valueColor="text-[var(--accent-primary)]"
              />
              <SummaryCard
                label="Total Written"
                value={formatSensorValue(data.written, 'data')}
                glowColor="var(--accent-warning)"
              />
              <SummaryCard
                label="Health Status"
                value={`${data.health}%`}
                glowColor={data.health < 90 ? 'var(--accent-warning)' : 'var(--accent-safe)'}
              />
              <SummaryCard
                label="Available Spare"
                value={`${data.spare}%`}
                glowColor="var(--accent-safe)"
              />
            </div>

            {/* Throughput Graph */}
            {data.throughputData.length > 0 && (
              <div className="p-4 rounded-xl border border-glass-border bg-glass-bg shadow-glass">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs uppercase tracking-wider text-white/40 font-semibold">
                    Real-time Throughput (Last 2 Min)
                  </h4>
                  <div className="flex gap-4 text-[10px] font-mono">
                    <span className="flex items-center gap-1.5 text-[var(--accent-primary)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
                      Read (MB/s)
                    </span>
                    <span className="flex items-center gap-1.5 text-[#ff3366]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#ff3366]" />
                      Write (MB/s)
                    </span>
                  </div>
                </div>
                <MiniChart
                  data={data.throughputData}
                  dataKeys={['read', 'write']}
                  colors={['var(--accent-primary)', '#ff3366']}
                  height={95}
                  domain={[0, 'dataMax + 50']}
                />
              </div>
            )}

            {/* All Drive Sensors */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-2">
              {data.sensors.map((sensor) => (
                <SensorCard
                  key={sensor.id}
                  sensor={sensor}
                  reading={latestReadings[sensor.id] ?? null}
                  thresholds={thresholds[sensor.id] ?? defaultThresholds}
                />
              ))}
            </div>
          </div>
        );
      })}
    </motion.div>
  );
};

export default StoragePage;

