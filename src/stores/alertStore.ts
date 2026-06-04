import { create } from 'zustand';
import type { AlertEvent, AlertLevel, Thresholds, SensorInfo, SensorReading } from '../types';

interface AlertState {
  activeAlerts: AlertEvent[];
  alertHistory: AlertEvent[];
  dismissedSensorIds: string[];
}

interface AlertActions {
  dismissAlert: (sensorId: string) => void;
  clearHistory: () => void;
  evaluateReadings: (
    sensors: SensorInfo[],
    latestReadings: Record<string, SensorReading>,
    thresholds: Record<string, Thresholds>,
    defaultThresholds: Thresholds
  ) => void;
}

export type AlertStore = AlertState & AlertActions;

function getAlertLevel(temperature: number, thresholds: Thresholds): AlertLevel {
  if (temperature >= thresholds.critical) return 'critical';
  if (temperature >= thresholds.warning) return 'warning';
  return 'normal';
}

export const useAlertStore = create<AlertStore>((set, get) => ({
  activeAlerts: [],
  alertHistory: [],
  dismissedSensorIds: [],

  dismissAlert: (sensorId: string) => {
    set((state) => ({
      activeAlerts: state.activeAlerts.filter((a) => a.sensorId !== sensorId),
      dismissedSensorIds: [...state.dismissedSensorIds, sensorId],
    }));
  },

  clearHistory: () => {
    set({ alertHistory: [] });
  },

  evaluateReadings: (sensors, latestReadings, thresholds, defaultThresholds) => {
    const { activeAlerts, dismissedSensorIds, alertHistory } = get();
    const newActiveAlerts = [...activeAlerts];
    const newAlertHistory = [...alertHistory];
    const newDismissedSensorIds = [...dismissedSensorIds];

    let changed = false;

    // Filter only temperature sensors (excluding static trip points/limits)
    const tempSensors = sensors.filter((s) => 
      s.sensorType === 'temperature' &&
      !/critical|limit|trip|threshold|warning|tjmax/i.test(s.name)
    );

    for (const sensor of tempSensors) {
      const reading = latestReadings[sensor.id];
      if (!reading) continue;

      const sensorThresholds = thresholds[sensor.id] ?? defaultThresholds;
      const currentLevel = getAlertLevel(reading.temperature, sensorThresholds);

      // Find existing active alert for this sensor
      const activeIndex = newActiveAlerts.findIndex((a) => a.sensorId === sensor.id);
      const activeAlert = activeIndex !== -1 ? newActiveAlerts[activeIndex] : null;

      if (currentLevel === 'normal') {
        // Resolve alert if it was active
        if (activeAlert) {
          newActiveAlerts.splice(activeIndex, 1);
          changed = true;
        }
        // Remove from dismissed if it's back to normal
        const dismissedIndex = newDismissedSensorIds.indexOf(sensor.id);
        if (dismissedIndex !== -1) {
          newDismissedSensorIds.splice(dismissedIndex, 1);
          changed = true;
        }
      } else {
        // Current level is warning or critical
        const isDismissed = newDismissedSensorIds.includes(sensor.id);

        if (!activeAlert) {
          // Trigger new alert if not dismissed
          if (!isDismissed) {
            const event: AlertEvent = {
              sensorId: sensor.id,
              sensorName: sensor.name,
              level: currentLevel,
              temperature: reading.temperature,
              threshold: currentLevel === 'critical' ? sensorThresholds.critical : sensorThresholds.warning,
              timestamp: Date.now(),
            };
            newActiveAlerts.push(event);
            // Prepend to history (keep last 100 entries)
            newAlertHistory.unshift(event);
            if (newAlertHistory.length > 100) {
              newAlertHistory.pop();
            }
            changed = true;
          }
        } else {
          // If level changed (e.g. warning -> critical), update the alert and add to history
          if (activeAlert.level !== currentLevel) {
            const event: AlertEvent = {
              sensorId: sensor.id,
              sensorName: sensor.name,
              level: currentLevel,
              temperature: reading.temperature,
              threshold: currentLevel === 'critical' ? sensorThresholds.critical : sensorThresholds.warning,
              timestamp: Date.now(),
            };
            // Update active alert
            newActiveAlerts[activeIndex] = event;
            // Prepend to history
            newAlertHistory.unshift(event);
            if (newAlertHistory.length > 100) {
              newAlertHistory.pop();
            }

            // If it escalated, we should allow showing it again even if previously dismissed
            const dismissedIndex = newDismissedSensorIds.indexOf(sensor.id);
            if (dismissedIndex !== -1) {
              newDismissedSensorIds.splice(dismissedIndex, 1);
            }

            changed = true;
          }
        }
      }
    }

    if (changed) {
      set({
        activeAlerts: newActiveAlerts,
        alertHistory: newAlertHistory,
        dismissedSensorIds: newDismissedSensorIds,
      });
    }
  },
}));
export type { AlertState, AlertActions };
