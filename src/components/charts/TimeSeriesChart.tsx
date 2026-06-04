import React, { useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import type { SensorInfo, SensorReading } from '../../types';
import { convertTemperature, formatSensorValue } from '../../utils/sensorFormat';
import { useSettingsStore } from '../../stores';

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

interface TimeSeriesChartProps {
  sensorIds: string[];
  history: Record<string, SensorReading[]>;
  sensors: SensorInfo[];
  warningThreshold?: number;
  criticalThreshold?: number;
  height?: number;
  showReferenceLines?: boolean;
  borderless?: boolean;
}

interface ChartDataPoint {
  time: number;
  timeLabel: string;
  [key: string]: number | string;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const h = date.getHours().toString().padStart(2, '0');
  const m = date.getMinutes().toString().padStart(2, '0');
  const s = date.getSeconds().toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function getSensorName(sensorId: string, sensors: SensorInfo[]): string {
  const sensor = sensors.find((s) => s.id === sensorId);
  return sensor?.name ?? sensorId;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey: string;
    value: number;
    color: string;
  }>;
  label?: string;
  sensors: SensorInfo[];
  temperatureUnit: 'C' | 'F';
}

function CustomTooltipContent({ active, payload, label, sensors, temperatureUnit }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      className="rounded-lg border border-glass-border px-3 py-2 shadow-glass"
      style={{
        background: 'rgba(10, 14, 26, 0.9)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <p className="mb-1 text-xs text-gray-400">{label}</p>
      {payload.map((entry) => {
        const sensorId = entry.dataKey;
        const name = getSensorName(sensorId, sensors);
        const sensor = sensors.find((s) => s.id === sensorId);
        
        let formattedValue = '';
        if (sensor) {
          if (sensor.sensorType === 'temperature') {
            formattedValue = `${entry.value.toFixed(1)}°${temperatureUnit}`;
          } else {
            formattedValue = formatSensorValue(entry.value, sensor.sensorType);
          }
        } else {
          formattedValue = entry.value.toString();
        }

        return (
          <p key={sensorId} className="text-sm font-mono" style={{ color: entry.color }}>
            {name}: {formattedValue}
          </p>
        );
      })}
    </div>
  );
}

const TimeSeriesChart = React.memo<TimeSeriesChartProps>(function TimeSeriesChart({
  sensorIds,
  history,
  sensors,
  warningThreshold = 75,
  criticalThreshold = 90,
  height = 320,
  showReferenceLines = true,
  borderless = false,
}) {
  const temperatureUnit = useSettingsStore((s) => s.temperatureUnit);

  const chartData = useMemo<ChartDataPoint[]>(() => {
    // Collect all unique timestamps across selected sensors (max 12)
    const timestampSet = new Set<number>();
    const activeSensorIds = sensorIds.slice(0, 12);

    for (const sensorId of activeSensorIds) {
      const readings = history[sensorId];
      if (readings) {
        for (const reading of readings) {
          timestampSet.add(reading.timestamp);
        }
      }
    }

    if (timestampSet.size === 0) return [];

    // Sort timestamps chronologically
    const timestamps = Array.from(timestampSet).sort((a, b) => a - b);

    // Filter to last 30 minutes
    const now = timestamps[timestamps.length - 1];
    const thirtyMinAgo = now - 30 * 60 * 1000;
    const filteredTimestamps = timestamps.filter((t) => t >= thirtyMinAgo);

    // Build lookup maps for each sensor: timestamp → temperature
    const sensorMaps: Record<string, Map<number, number>> = {};
    for (const sensorId of activeSensorIds) {
      const map = new Map<number, number>();
      const readings = history[sensorId];
      if (readings) {
        for (const reading of readings) {
          map.set(reading.timestamp, reading.temperature);
        }
      }
      sensorMaps[sensorId] = map;
    }

    // Build chart data points
    return filteredTimestamps.map((timestamp) => {
      const point: ChartDataPoint = {
        time: timestamp,
        timeLabel: formatTime(timestamp),
      };
      for (const sensorId of activeSensorIds) {
        const temp = sensorMaps[sensorId].get(timestamp);
        if (temp !== undefined) {
          const sensor = sensors.find((s) => s.id === sensorId);
          const isTemp = sensor ? sensor.sensorType === 'temperature' : false;
          point[sensorId] = isTemp ? convertTemperature(temp, temperatureUnit) : temp;
        }
      }
      return point;
    });
  }, [sensorIds, history, temperatureUnit, sensors]);

  const activeSensorIds = sensorIds.slice(0, 12);
  const firstSensorId = sensorIds[0];
  const firstSensor = sensors.find((s) => s.id === firstSensorId);
  const isTemp = firstSensor ? firstSensor.sensorType === 'temperature' : true;
  const isPercent = firstSensor ? (firstSensor.sensorType === 'load' || firstSensor.name.toLowerCase().includes('health') || firstSensor.name.toLowerCase().includes('spare')) : false;

  const convertedWarning = convertTemperature(warningThreshold, temperatureUnit);
  const convertedCritical = convertTemperature(criticalThreshold, temperatureUnit);

  let yDomain: [any, any] = ['auto', 'auto'];
  let yTicks: number[] | undefined = undefined;
  let yUnit = '';

  if (isTemp) {
    yDomain = temperatureUnit === 'F' ? [32, 230] : [0, 110];
    yTicks = temperatureUnit === 'F' ? [32, 75, 120, 165, 200, 230] : [0, 25, 50, 75, 90, 110];
    yUnit = `°${temperatureUnit}`;
  } else if (isPercent) {
    yDomain = [0, 100];
    yTicks = [0, 25, 50, 75, 100];
    yUnit = '%';
  } else if (firstSensor) {
    switch (firstSensor.sensorType) {
      case 'fan': yUnit = ' RPM'; break;
      case 'power': yUnit = ' W'; break;
      case 'voltage': yUnit = ' V'; break;
      case 'clock': yUnit = ' MHz'; break;
      default: break;
    }
  }

  const renderChartContent = () => (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
        <XAxis
          dataKey="timeLabel"
          stroke="rgba(255,255,255,0.5)"
          tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
          interval="preserveStartEnd"
        />
        <YAxis
          domain={yDomain}
          ticks={yTicks}
          stroke="rgba(255,255,255,0.5)"
          tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
          unit={yUnit}
        />
        {showReferenceLines && isTemp && (
          <>
            <ReferenceLine
              y={convertedWarning}
              stroke="#ffaa00"
              strokeDasharray="6 4"
              strokeOpacity={0.7}
              label={{ value: 'Warning', fill: '#ffaa00', fontSize: 10, position: 'right' }}
            />
            <ReferenceLine
              y={convertedCritical}
              stroke="#ff3366"
              strokeDasharray="6 4"
              strokeOpacity={0.7}
              label={{ value: 'Critical', fill: '#ff3366', fontSize: 10, position: 'right' }}
            />
          </>
        )}
        <Tooltip
          content={
            <CustomTooltipContent
              sensors={sensors}
              temperatureUnit={temperatureUnit}
            />
          }
        />
        {activeSensorIds.map((sensorId, index) => (
          <Line
            key={sensorId}
            type="monotone"
            dataKey={sensorId}
            stroke={LINE_COLORS[index % LINE_COLORS.length]}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );

  if (borderless) {
    return (
      <div className="w-full h-full">
        {renderChartContent()}
      </div>
    );
  }

  return (
    <div
      className="w-full rounded-xl border border-glass-border p-4 shadow-glass"
      style={{
        background: 'rgba(255, 255, 255, 0.05)',
        backdropFilter: 'blur(10px)',
      }}
    >
      {renderChartContent()}
    </div>
  );
});

export default TimeSeriesChart;
