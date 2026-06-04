import { create } from 'zustand';
import type { SensorInfo, SensorReading, SensorCategory, CpuMetrics, DiagnosticsInfo } from '../types';
import { useAlertStore } from './alertStore';
import { useSettingsStore } from './settingsStore';

/**
 * Default max entries per sensor in the history buffer.
 * 900 entries = 30 minutes at 2-second polling interval.
 */
const DEFAULT_MAX_ENTRIES = 900;

interface SensorState {
  /** List of discovered sensors */
  sensors: SensorInfo[];
  /** Most recent reading per sensor (keyed by sensorId) */
  latestReadings: Record<string, SensorReading>;
  /** Circular buffer of readings per sensor (keyed by sensorId) */
  history: Record<string, SensorReading[]>;
  /** True until first readings arrive */
  isLoading: boolean;
  /** Latest CPU metrics */
  cpuMetrics: CpuMetrics | null;
  /** Maximum entries per sensor in the history buffer */
  maxEntries: number;
  /** Latest diagnostics from the backend */
  diagnostics: DiagnosticsInfo | null;
}

interface SensorActions {
  /** Updates latestReadings and appends to history, enforcing circular buffer limit */
  addReadings: (readings: SensorReading[]) => void;
  /** Sets discovered sensors */
  setSensors: (sensors: SensorInfo[]) => void;
  /** Sets loading state */
  setLoading: (loading: boolean) => void;
  /** Updates CPU metrics */
  setCpuMetrics: (metrics: CpuMetrics) => void;
  /** Updates bridge diagnostics */
  setDiagnostics: (diagnostics: DiagnosticsInfo) => void;
}

export type SensorStore = SensorState & SensorActions;

export const useSensorStore = create<SensorStore>((set, get) => ({
  sensors: [],
  latestReadings: {},
  history: {},
  isLoading: true,
  cpuMetrics: null,
  maxEntries: DEFAULT_MAX_ENTRIES,
  diagnostics: null,

  addReadings: (readings: SensorReading[]) => {
    const { latestReadings, history, maxEntries } = get();

    const newLatestReadings = { ...latestReadings };
    const newHistory = { ...history };

    for (const reading of readings) {
      const { sensorId } = reading;

      // Update latest reading
      newLatestReadings[sensorId] = reading;

      // Append to history with circular buffer enforcement
      const existing = newHistory[sensorId] ?? [];
      const updated = [...existing, reading];

      // Drop oldest entries if exceeding maxEntries
      if (updated.length > maxEntries) {
        newHistory[sensorId] = updated.slice(updated.length - maxEntries);
      } else {
        newHistory[sensorId] = updated;
      }
    }

    set({
      latestReadings: newLatestReadings,
      history: newHistory,
      isLoading: false,
    });

    // Evaluate active alerts
    const settingsState = useSettingsStore.getState();
    useAlertStore.getState().evaluateReadings(
      get().sensors,
      newLatestReadings,
      settingsState.thresholds,
      settingsState.defaultThresholds
    );
  },

  setSensors: (sensors: SensorInfo[]) => {
    set({ sensors });
  },

  setLoading: (loading: boolean) => {
    set({ isLoading: loading });
  },

  setCpuMetrics: (metrics: CpuMetrics) => {
    set({ cpuMetrics: metrics });
  },

  setDiagnostics: (diagnostics: DiagnosticsInfo) => {
    set({ diagnostics });
  },
}));

// --- Selector hooks for performance ---

/**
 * Returns sensors filtered by category.
 * Uses a selector to avoid unnecessary re-renders.
 */
export function useSensorsByCategory(category: SensorCategory): SensorInfo[] {
  return useSensorStore((state) =>
    state.sensors.filter((s) => s.category === category)
  );
}

/**
 * Returns the latest reading for a specific sensor.
 */
export function useLatestReading(sensorId: string): SensorReading | undefined {
  return useSensorStore((state) => state.latestReadings[sensorId]);
}

/**
 * Returns the history buffer for a specific sensor.
 */
export function useHistory(sensorId: string): SensorReading[] {
  return useSensorStore((state) => state.history[sensorId] ?? []);
}
