export interface Thresholds {
  warning: number;   // 0-150°C, must be < critical
  critical: number;  // 0-150°C, must be > warning
}

export type AlertLevel = "normal" | "warning" | "critical";

export interface AlertEvent {
  sensorId: string;
  sensorName: string;
  level: AlertLevel;
  temperature: number;
  threshold: number;
  timestamp: number;
}

export interface AlertState {
  sensorId: string;
  level: AlertLevel;
  since: number | null;  // timestamp when alert started, null if normal
}
