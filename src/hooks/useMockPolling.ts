import { useEffect, useRef } from 'react';
import { useSensorStore } from '../stores/sensorStore';
import { useSettingsStore } from '../stores/settingsStore';
import { mockSensorService } from '../mocks';

/**
 * Custom hook that simulates hardware sensor polling using the mock sensor service.
 *
 * On mount:
 * - Discovers mock sensors and initializes them in the sensor store
 * - Sets up a polling interval that generates new readings each tick
 *
 * On unmount:
 * - Cleans up the interval
 *
 * Responds to polling interval changes by re-creating the interval.
 *
 * In Phase 2, this hook will be replaced by a real Tauri event-based listener.
 */
export function useMockPolling(): void {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const pollingInterval = useSettingsStore((state) => state.pollingInterval);
  const addReadings = useSensorStore((state) => state.addReadings);
  const setSensors = useSensorStore((state) => state.setSensors);
  const setLoading = useSensorStore((state) => state.setLoading);
  const setCpuMetrics = useSensorStore((state) => state.setCpuMetrics);

  // Initialize sensors on mount
  useEffect(() => {
    const sensors = mockSensorService.discoverSensors();
    setSensors(sensors);
    setLoading(false);
  }, [setSensors, setLoading]);

  // Set up polling interval, re-create when pollingInterval changes
  useEffect(() => {
    const poll = (): void => {
      const readings = mockSensorService.pollReadings();
      addReadings(readings);

      const cpuMetrics = mockSensorService.getCpuMetrics();
      setCpuMetrics(cpuMetrics);
    };

    // Perform an initial poll immediately
    poll();

    // Set up the interval
    intervalRef.current = setInterval(poll, pollingInterval * 1000);

    // Cleanup on unmount or when pollingInterval changes
    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [pollingInterval, addReadings, setCpuMetrics]);
}
