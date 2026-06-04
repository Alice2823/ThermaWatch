import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useSensorStore } from '../stores/sensorStore';
import type { SensorInfo, SensorReading, CpuMetrics, DiagnosticsInfo } from '../types';

/**
 * Custom hook that connects to the real Tauri backend for hardware sensor data.
 *
 * Key behaviors:
 * - Immediately sets loading=false after 5 seconds regardless of sensor state
 * - Polls get_sensors every 3 seconds until sensors arrive (then every 30s)
 * - Listens to sensor-readings and cpu-metrics events
 * - Never blocks the UI
 */
export function useSensorPolling(): void {
  const unlistenReadingsRef = useRef<(() => void) | null>(null);
  const unlistenMetricsRef = useRef<(() => void) | null>(null);
  const unlistenStatusRef = useRef<(() => void) | null>(null);
  const unlistenDiagnosticsRef = useRef<(() => void) | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addReadings = useSensorStore((state) => state.addReadings);
  const setSensors = useSensorStore((state) => state.setSensors);
  const setLoading = useSensorStore((state) => state.setLoading);
  const setCpuMetrics = useSensorStore((state) => state.setCpuMetrics);
  const setDiagnostics = useSensorStore((state) => state.setDiagnostics);

  // Force loading to end after 10s to prevent infinite loading.
  // This is a safety net; normally the backend-status 'ready' event ends loading first.
  useEffect(() => {
    timeoutRef.current = setTimeout(() => {
      setLoading(false);
    }, 10000);

    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [setLoading]);

  // Listen for backend-status event to know when initialization is complete
  useEffect(() => {
    let cancelled = false;

    async function setupStatusListener() {
      try {
        const unlisten = await listen<string>('backend-status', (event) => {
          if (!cancelled && event.payload === 'ready') {
            // Backend is ready — try to get sensors now
            invoke<SensorInfo[]>('get_sensors').then((sensors) => {
              if (!cancelled) {
                setSensors(sensors);
                setLoading(false);
              }
            }).catch(() => {
              if (!cancelled) setLoading(false);
            });
          }
        });

        if (cancelled) {
          unlisten();
        } else {
          unlistenStatusRef.current = unlisten;
        }
      } catch (err) {
        console.error('[useSensorPolling] Failed to listen for backend-status:', err);
      }
    }

    setupStatusListener();

    return () => {
      cancelled = true;
      if (unlistenStatusRef.current) {
        unlistenStatusRef.current();
        unlistenStatusRef.current = null;
      }
    };
  }, [setSensors, setLoading]);

  // Poll for sensors — start fast (every 3s), slow down once found (every 30s)
  useEffect(() => {
    let cancelled = false;
    let hasSensors = false;

    async function discoverSensors() {
      try {
        const sensors = await invoke<SensorInfo[]>('get_sensors');
        if (!cancelled && sensors.length > 0) {
          setSensors(sensors);
          setLoading(false);
          hasSensors = true;

          // Switch to slow polling now that we have sensors
          if (pollIntervalRef.current !== null) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = setInterval(discoverSensors, 30000);
          }
        }
      } catch (err) {
        console.error('[useSensorPolling] Failed to discover sensors:', err);
      }
    }

    // Initial attempt
    discoverSensors();

    // Fast poll until sensors arrive
    pollIntervalRef.current = setInterval(() => {
      if (!hasSensors) {
        discoverSensors();
      }
    }, 3000);

    return () => {
      cancelled = true;
      if (pollIntervalRef.current !== null) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
  }, [setSensors, setLoading]);

  // Listen to real-time sensor-readings events
  useEffect(() => {
    let cancelled = false;

    async function setupListener() {
      try {
        const unlisten = await listen<SensorReading[]>('sensor-readings', (event) => {
          if (!cancelled) {
            addReadings(event.payload);
          }
        });

        if (cancelled) {
          unlisten();
        } else {
          unlistenReadingsRef.current = unlisten;
        }
      } catch (err) {
        console.error('[useSensorPolling] Failed to listen for sensor-readings:', err);
      }
    }

    setupListener();

    return () => {
      cancelled = true;
      if (unlistenReadingsRef.current) {
        unlistenReadingsRef.current();
        unlistenReadingsRef.current = null;
      }
    };
  }, [addReadings]);

  // Listen to cpu-metrics events
  useEffect(() => {
    let cancelled = false;

    async function setupMetricsListener() {
      try {
        const unlisten = await listen<CpuMetrics>('cpu-metrics', (event) => {
          if (!cancelled) {
            setCpuMetrics(event.payload);
          }
        });

        if (cancelled) {
          unlisten();
        } else {
          unlistenMetricsRef.current = unlisten;
        }
      } catch (err) {
        console.error('[useSensorPolling] Failed to listen for cpu-metrics:', err);
      }
    }

    setupMetricsListener();

    return () => {
      cancelled = true;
      if (unlistenMetricsRef.current) {
        unlistenMetricsRef.current();
        unlistenMetricsRef.current = null;
      }
    };
  }, [setCpuMetrics]);

  // Listen to diagnostics-update events for live UAC/bridge status
  useEffect(() => {
    let cancelled = false;

    async function setupDiagnosticsListener() {
      try {
        const unlisten = await listen<DiagnosticsInfo>('diagnostics-update', (event) => {
          if (!cancelled) {
            setDiagnostics(event.payload);
          }
        });

        if (cancelled) {
          unlisten();
        } else {
          unlistenDiagnosticsRef.current = unlisten;
        }
      } catch (err) {
        console.error('[useSensorPolling] Failed to listen for diagnostics-update:', err);
      }
    }

    setupDiagnosticsListener();

    return () => {
      cancelled = true;
      if (unlistenDiagnosticsRef.current) {
        unlistenDiagnosticsRef.current();
        unlistenDiagnosticsRef.current = null;
      }
    };
  }, [setDiagnostics]);
}
