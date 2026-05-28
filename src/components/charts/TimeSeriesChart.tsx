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

const LINE_COLORS = ['#00d4ff', '#ff3366', '#00ff88', '#ffaa00'];

interface TimeSeriesChartProps {
  sensorIds: string[];
  history: Record<string, SensorReading[]>;
  sensors: SensorInfo[];
  warningThreshold?: number;
  criticalThreshold?: number;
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
}

function CustomTooltipContent({ active, payload, label, sensors }: CustomTooltipProps) {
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
        return (
          <p key={sensorId} className="text-sm font-mono" style={{ color: entry.color }}>
            {name}: {typeof entry.value === 'number' ? entry.value.toFixed(1) : entry.value}°C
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
}) {
  const chartData = useMemo<ChartDataPoint[]>(() => {
    // Collect all unique timestamps across selected sensors
    const timestampSet = new Set<number>();
    const activeSensorIds = sensorIds.slice(0, 4);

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
          point[sensorId] = temp;
        }
      }
      return point;
    });
  }, [sensorIds, history]);

  const activeSensorIds = sensorIds.slice(0, 4);

  return (
    <div
      className="w-full rounded-xl border border-glass-border p-4 shadow-glass"
      style={{
        background: 'rgba(255, 255, 255, 0.05)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
          <XAxis
            dataKey="timeLabel"
            stroke="rgba(255,255,255,0.5)"
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
            interval="preserveStartEnd"
          />
          <YAxis
            domain={[0, 110]}
            ticks={[0, 25, 50, 75, 90, 110]}
            stroke="rgba(255,255,255,0.5)"
            tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
            unit="°C"
          />
          <ReferenceLine
            y={warningThreshold}
            stroke="#ffaa00"
            strokeDasharray="6 4"
            strokeOpacity={0.7}
            label={{ value: 'Warning', fill: '#ffaa00', fontSize: 10, position: 'right' }}
          />
          <ReferenceLine
            y={criticalThreshold}
            stroke="#ff3366"
            strokeDasharray="6 4"
            strokeOpacity={0.7}
            label={{ value: 'Critical', fill: '#ff3366', fontSize: 10, position: 'right' }}
          />
          <Tooltip
            content={
              <CustomTooltipContent
                sensors={sensors}
              />
            }
          />
          {activeSensorIds.map((sensorId, index) => (
            <Line
              key={sensorId}
              type="monotone"
              dataKey={sensorId}
              stroke={LINE_COLORS[index]}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});

export default TimeSeriesChart;
