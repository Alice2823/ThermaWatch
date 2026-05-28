import { useMemo } from 'react';
import { useSensorStore } from '../stores';
import type { SensorReading } from '../types';

/**
 * Custom hook to get the history buffer of specific sensors, capped at a maximum number of points.
 * Useful for real-time charts displaying recent history (e.g., last 2 minutes).
 */
export function useSensorHistory(sensorIds: string[], maxPoints = 60): Record<string, SensorReading[]> {
  const history = useSensorStore((state) => state.history);

  return useMemo(() => {
    const slicedHistory: Record<string, SensorReading[]> = {};
    for (const id of sensorIds) {
      const sensorHistory = history[id] ?? [];
      slicedHistory[id] = sensorHistory.slice(-maxPoints);
    }
    return slicedHistory;
  }, [sensorIds, history, maxPoints]);
}
