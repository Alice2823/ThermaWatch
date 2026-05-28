import type { Thresholds } from './alert';

export interface NotificationSettings {
  enabled: boolean;
  cooldownSeconds: number;  // minimum 60
}

export interface MiniWidgetSettings {
  enabled: boolean;
  position: { x: number; y: number };
  opacity: number;  // 0.5 - 1.0
}

export interface AppSettings {
  pollingInterval: number;        // seconds (1-60)
  thresholds: Record<string, Thresholds>;  // per-sensor overrides
  defaultThresholds: Thresholds;  // { warning: 75, critical: 90 }
  notifications: NotificationSettings;
  miniWidget: MiniWidgetSettings;
  temperatureUnit: 'C' | 'F';
  startWithWindows: boolean;
  minimizeToTray: boolean;
  theme: 'dark' | 'midnight' | 'cyberpunk';
  demoMode: boolean;
}
