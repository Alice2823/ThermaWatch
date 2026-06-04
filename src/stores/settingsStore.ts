import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppSettings, NotificationSettings } from '../types/settings';
import type { Thresholds } from '../types/alert';

interface SettingsState extends AppSettings {
  updatePollingInterval: (seconds: number) => void;
  updateThreshold: (sensorId: string, thresholds: Thresholds) => void;
  updateDefaultThresholds: (thresholds: Thresholds) => void;
  updateNotifications: (settings: Partial<NotificationSettings>) => void;
  setTemperatureUnit: (unit: 'C' | 'F') => void;
  setStartWithWindows: (val: boolean) => void;
  setMinimizeToTray: (val: boolean) => void;
  setTheme: (theme: 'dark' | 'midnight' | 'cyberpunk') => void;
  setDemoMode: (val: boolean) => void;
  getThresholdsForSensor: (sensorId: string) => Thresholds;
}

function validatePollingInterval(seconds: number): void {
  if (seconds < 1 || seconds > 60) {
    throw new Error('Polling interval must be between 1 and 60 seconds');
  }
  if (!Number.isFinite(seconds)) {
    throw new Error('Polling interval must be a finite number');
  }
}

function validateThresholds(thresholds: Thresholds): void {
  const { warning, critical } = thresholds;

  if (!Number.isFinite(warning) || !Number.isFinite(critical)) {
    throw new Error('Threshold values must be finite numbers');
  }
  if (warning < 0 || warning > 150) {
    throw new Error('Warning threshold must be between 0 and 150°C');
  }
  if (critical < 0 || critical > 150) {
    throw new Error('Critical threshold must be between 0 and 150°C');
  }
  if (warning >= critical) {
    throw new Error('Warning threshold must be less than critical threshold');
  }
}

function validateCooldown(cooldownSeconds: number): void {
  if (!Number.isFinite(cooldownSeconds)) {
    throw new Error('Cooldown must be a finite number');
  }
  if (cooldownSeconds < 60) {
    throw new Error('Notification cooldown must be at least 60 seconds');
  }
}

const defaultSettings: AppSettings = {
  pollingInterval: 2,
  thresholds: {},
  defaultThresholds: { warning: 75, critical: 90 },
  notifications: { enabled: true, cooldownSeconds: 60 },
  miniWidget: { enabled: false, position: { x: 0, y: 0 }, opacity: 0.85 },
  temperatureUnit: 'C',
  startWithWindows: false,
  minimizeToTray: false,
  theme: 'dark',
  demoMode: false,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      ...defaultSettings,

      updatePollingInterval: (seconds: number) => {
        validatePollingInterval(seconds);
        set({ pollingInterval: seconds });
      },

      updateThreshold: (sensorId: string, thresholds: Thresholds) => {
        validateThresholds(thresholds);
        set((state) => ({
          thresholds: { ...state.thresholds, [sensorId]: thresholds },
        }));
      },

      updateDefaultThresholds: (thresholds: Thresholds) => {
        validateThresholds(thresholds);
        set({ defaultThresholds: thresholds });
      },

      updateNotifications: (settings: Partial<NotificationSettings>) => {
        if (settings.cooldownSeconds !== undefined) {
          validateCooldown(settings.cooldownSeconds);
        }
        set((state) => ({
          notifications: { ...state.notifications, ...settings },
        }));
      },

      setTemperatureUnit: (unit: 'C' | 'F') => {
        set({ temperatureUnit: unit });
      },

      setStartWithWindows: (val: boolean) => {
        set({ startWithWindows: val });
        const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
        if (isTauri) {
          import('@tauri-apps/api/core').then(({ invoke }) => {
            invoke('set_autostart', { enable: val }).catch(console.error);
          });
        }
      },

      setMinimizeToTray: (val: boolean) => {
        set({ minimizeToTray: val });
        const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
        if (isTauri) {
          import('@tauri-apps/api/core').then(({ invoke }) => {
            invoke('set_minimize_to_tray', { enable: val }).catch(console.error);
          });
        }
      },

      setTheme: (theme: 'dark' | 'midnight' | 'cyberpunk') => {
        set({ theme });
      },

      setDemoMode: (val: boolean) => {
        set({ demoMode: val });
      },

      getThresholdsForSensor: (sensorId: string): Thresholds => {
        const state = get();
        return state.thresholds[sensorId] ?? state.defaultThresholds;
      },
    }),
    {
      name: 'thermawatch-settings',
      // Only persist the non-function settings fields
      partialize: (state) => ({
        pollingInterval: state.pollingInterval,
        thresholds: state.thresholds,
        defaultThresholds: state.defaultThresholds,
        notifications: state.notifications,
        miniWidget: state.miniWidget,
        temperatureUnit: state.temperatureUnit,
        startWithWindows: state.startWithWindows,
        minimizeToTray: state.minimizeToTray,
        theme: state.theme,
        demoMode: state.demoMode,
      }),
    }
  )
);

