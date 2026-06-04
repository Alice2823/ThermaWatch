import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useSettingsStore } from '../stores';
import { GlassCard } from '../components/common';

const SettingsPage: React.FC = () => {
  const settings = useSettingsStore();

  const unit = settings.temperatureUnit;

  // Convert default thresholds for display
  const getDisplayValue = (celsiusVal: number) => {
    if (unit === 'F') {
      return Math.round((celsiusVal * 9) / 5 + 32).toString();
    }
    return celsiusVal.toString();
  };

  // Local state for thresholds to allow typing without immediate validation errors
  const [warningInput, setWarningInput] = useState(() => {
    const warning = settings.defaultThresholds.warning;
    return settings.temperatureUnit === 'F' ? Math.round((warning * 9) / 5 + 32).toString() : warning.toString();
  });
  const [criticalInput, setCriticalInput] = useState(() => {
    const critical = settings.defaultThresholds.critical;
    return settings.temperatureUnit === 'F' ? Math.round((critical * 9) / 5 + 32).toString() : critical.toString();
  });
  const [thresholdError, setThresholdError] = useState<string | null>(null);

  // Sync inputs with settings store changes or unit changes
  useEffect(() => {
    setWarningInput(getDisplayValue(settings.defaultThresholds.warning));
    setCriticalInput(getDisplayValue(settings.defaultThresholds.critical));
  }, [settings.defaultThresholds, unit]);

  // Handle threshold updates on blur or press enter
  const handleThresholdChange = () => {
    let warning = parseFloat(warningInput);
    let critical = parseFloat(criticalInput);

    if (isNaN(warning) || isNaN(critical)) {
      setThresholdError('Thresholds must be numeric values.');
      return;
    }

    // Convert back to Celsius if in Fahrenheit mode
    if (unit === 'F') {
      warning = ((warning - 32) * 5) / 9;
      critical = ((critical - 32) * 5) / 9;
    }

    try {
      settings.updateDefaultThresholds({ warning, critical });
      setThresholdError(null);
    } catch (err: any) {
      setThresholdError(err.message || 'Invalid thresholds.');
    }
  };

  return (
    <motion.div
      className="flex flex-col gap-6 max-w-4xl"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-white/90">Settings & Configuration</h2>
        <p className="text-xs text-white/40">Adjust application behavior, alerting limits and theme styling</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* General Hardware Monitoring Settings */}
        <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-primary)] mb-2">
            📊 Hardware Monitoring
          </h3>

          {/* Polling Interval Slider */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-white/70 font-medium">Sensor Polling Interval</span>
              <span className="font-mono font-semibold text-[var(--accent-primary)] bg-white/5 px-2 py-0.5 rounded">
                {settings.pollingInterval} seconds
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="30"
              step="1"
              value={settings.pollingInterval}
              onChange={(e) => settings.updatePollingInterval(parseInt(e.target.value))}
              className="w-full accent-[var(--accent-primary)] cursor-pointer h-1.5 bg-white/10 rounded-lg appearance-none"
            />
            <span className="text-[10px] text-white/30">
              Low interval updates faster but uses slightly more CPU resources.
            </span>
          </div>

          {/* Temperature Unit selection */}
          <div className="flex flex-col gap-2 mt-2">
            <span className="text-xs text-white/70 font-medium">Temperature Unit</span>
            <div className="flex bg-white/5 p-1 rounded-lg border border-glass-border w-max">
              <button
                onClick={() => settings.setTemperatureUnit('C')}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold font-mono transition-all ${
                  settings.temperatureUnit === 'C'
                    ? 'bg-[var(--accent-primary)] text-bg-primary shadow-md'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                Celsius (°C)
              </button>
              <button
                onClick={() => settings.setTemperatureUnit('F')}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold font-mono transition-all ${
                  settings.temperatureUnit === 'F'
                    ? 'bg-[var(--accent-primary)] text-bg-primary shadow-md'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                Fahrenheit (°F)
              </button>
            </div>
          </div>
        </GlassCard>

        {/* Global Alerting Limits */}
        <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-critical)] mb-2">
            🚨 Global Thermal Thresholds
          </h3>

          <div className="grid grid-cols-2 gap-4">
            {/* Warning Threshold */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-white/70 font-medium">Warning Limit (°{unit})</label>
              <input
                type="number"
                value={warningInput}
                onChange={(e) => setWarningInput(e.target.value)}
                onBlur={handleThresholdChange}
                onKeyDown={(e) => e.key === 'Enter' && handleThresholdChange()}
                className="w-full bg-white/5 border border-glass-border rounded-lg p-2 font-mono text-sm text-white focus:outline-none focus:border-[var(--accent-warning)]"
              />
            </div>

            {/* Critical Threshold */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-white/70 font-medium">Critical Limit (°{unit})</label>
              <input
                type="number"
                value={criticalInput}
                onChange={(e) => setCriticalInput(e.target.value)}
                onBlur={handleThresholdChange}
                onKeyDown={(e) => e.key === 'Enter' && handleThresholdChange()}
                className="w-full bg-white/5 border border-glass-border rounded-lg p-2 font-mono text-sm text-white focus:outline-none focus:border-[var(--accent-critical)]"
              />
            </div>
          </div>

          {thresholdError ? (
            <span className="text-[10px] text-[var(--accent-critical)] font-medium">
              ⚠ {thresholdError}
            </span>
          ) : (
            <span className="text-[10px] text-white/30">
              Only temperature sensors trigger warnings. Warning limit must be less than critical limit.
            </span>
          )}
        </GlassCard>

        {/* Desktop Application Options */}
        <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-safe)] mb-2">
            🖥 Desktop Application Settings
          </h3>

          {/* Start with Windows */}
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs text-white/80 font-medium">Launch on Startup</span>
              <span className="text-[10px] text-white/40">Automatically start ThermaWatch with Windows.</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.startWithWindows}
                onChange={(e) => settings.setStartWithWindows(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white/80 after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-safe)]" />
            </label>
          </div>

          {/* Minimize to Tray */}
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs text-white/80 font-medium">Minimize to System Tray</span>
              <span className="text-[10px] text-white/40">Close action keeps app running in system tray.</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.minimizeToTray}
                onChange={(e) => settings.setMinimizeToTray(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white/80 after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-safe)]" />
            </label>
          </div>

          {/* Demo Mode / Simulation */}
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/5">
            <div className="flex flex-col">
              <span className="text-xs text-white/80 font-medium">Demo Mode (Simulated Data)</span>
              <span className="text-[10px] text-white/40">Use simulated telemetry if hardware lacks sensors.</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.demoMode}
                onChange={(e) => settings.setDemoMode(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white/80 after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-safe)]" />
            </label>
          </div>

          {/* Warning badge for web browser runtime */}
          <div className="mt-1 bg-white/5 border border-glass-border p-2 rounded-lg flex items-center gap-2">
            <span className="text-xs">ℹ</span>
            <span className="text-[10px] text-white/50">
              Desktop integrations require running inside the native Tauri application wrapper.
            </span>
          </div>
        </GlassCard>

        {/* Notifications Configuration */}
        <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-[var(--accent-warning)] mb-2">
            🔔 System Notifications
          </h3>

          {/* Enable Notifications */}
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs text-white/80 font-medium">Enable Desktop Notifications</span>
              <span className="text-[10px] text-white/40">Receive Windows system alerts on threshold breach.</span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications.enabled}
                onChange={(e) => settings.updateNotifications({ enabled: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white/80 after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--accent-warning)]" />
            </label>
          </div>

          {/* Cooldown period slider */}
          <div className="flex flex-col gap-2 mt-1">
            <div className="flex justify-between items-center text-xs">
              <span className="text-white/70">Notification Cooldown</span>
              <span className="font-mono text-white/40">{settings.notifications.cooldownSeconds} seconds</span>
            </div>
            <input
              type="range"
              min="60"
              max="600"
              step="30"
              value={settings.notifications.cooldownSeconds}
              onChange={(e) => settings.updateNotifications({ cooldownSeconds: parseInt(e.target.value) })}
              className="w-full accent-[var(--accent-warning)] cursor-pointer h-1 bg-white/10 rounded-lg appearance-none"
            />
            <span className="text-[10px] text-white/30">
              Prevents duplicate alerts from firing within a short period of time.
            </span>
          </div>
        </GlassCard>
      </div>

      {/* Theme selection card */}
      <GlassCard className="p-5 flex flex-col gap-4" animate={false}>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50 mb-2">
          🎨 Theme Customization
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Dark Theme */}
          <button
            onClick={() => settings.setTheme('dark')}
            className={`p-4 rounded-xl border flex flex-col gap-3 text-left transition-all ${
              settings.theme === 'dark'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/5 shadow-[0_0_15px_rgba(0,212,255,0.15)]'
                : 'border-glass-border bg-white/5 hover:bg-white/10'
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-white/90">Neon Dark</span>
              <div className="flex gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0a0e1a] border border-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#00d4ff]" />
              </div>
            </div>
            <span className="text-[10px] text-white/40">
              Cyberpunk high contrast neon blue aesthetic with standard glass indicators. (Default)
            </span>
          </button>

          {/* Midnight Theme */}
          <button
            onClick={() => settings.setTheme('midnight')}
            className={`p-4 rounded-xl border flex flex-col gap-3 text-left transition-all ${
              settings.theme === 'midnight'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/5 shadow-[0_0_15px_rgba(139,92,246,0.15)]'
                : 'border-glass-border bg-white/5 hover:bg-white/10'
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-white/90">Deep Midnight</span>
              <div className="flex gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#030712] border border-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#8b5cf6]" />
              </div>
            </div>
            <span className="text-[10px] text-white/40">
              Clean, deep purple theme with obsidian backgrounds and refined typography.
            </span>
          </button>

          {/* Cyberpunk Theme */}
          <button
            onClick={() => settings.setTheme('cyberpunk')}
            className={`p-4 rounded-xl border flex flex-col gap-3 text-left transition-all ${
              settings.theme === 'cyberpunk'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/5 shadow-[0_0_15px_rgba(255,0,127,0.15)]'
                : 'border-glass-border bg-white/5 hover:bg-white/10'
            }`}
          >
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-white/90">Retrowave Neon</span>
              <div className="flex gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#1a0b2e] border border-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff007f]" />
              </div>
            </div>
            <span className="text-[10px] text-white/40">
              A dynamic retrowave theme featuring electric pink highlights and dark violet panels.
            </span>
          </button>
        </div>
      </GlassCard>
    </motion.div>
  );
};

export default SettingsPage;

