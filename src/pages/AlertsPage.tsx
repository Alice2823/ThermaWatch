import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAlertStore, useSettingsStore } from '../stores';
import { usePolling } from '../hooks';
import { GlassCard, EmptyState } from '../components/common';
import { convertTemperature } from '../utils/sensorFormat';

const AlertsPage: React.FC = () => {
  // Ensure data flows so active alerts evaluate
  usePolling();

  const activeAlerts = useAlertStore((state) => state.activeAlerts);
  const alertHistory = useAlertStore((state) => state.alertHistory);
  const dismissAlert = useAlertStore((state) => state.dismissAlert);
  const clearHistory = useAlertStore((state) => state.clearHistory);
  const temperatureUnit = useSettingsStore((state) => state.temperatureUnit);

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const getAlertColor = (level: string) => {
    if (level === 'critical') return 'var(--accent-critical)';
    if (level === 'warning') return 'var(--accent-warning)';
    return 'var(--accent-safe)';
  };

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-bold text-white/90">Alert Center</h2>
          <p className="text-xs text-white/40">Active thermal alerts and threshold event logs</p>
        </div>
        {alertHistory.length > 0 && (
          <button
            onClick={clearHistory}
            className="px-3 py-1.5 rounded-lg border border-glass-border bg-white/5 hover:bg-white/10 text-xs font-medium text-white/70 hover:text-white transition-all"
          >
            Clear History
          </button>
        )}
      </div>

      {/* Active Alerts */}
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50">
          ⚠️ Active Alerts ({activeAlerts.length})
        </h3>
        
        {activeAlerts.length === 0 ? (
          <GlassCard className="p-8" animate={false} glowColor="var(--accent-safe)">
            <div className="flex flex-col items-center justify-center text-center gap-3 py-6">
              <span className="text-5xl text-[var(--accent-safe)] filter drop-shadow-[0_0_10px_var(--accent-safe)] animate-pulse">✓</span>
              <h3 className="text-lg font-medium text-white/80 mt-2">All Systems Nominal</h3>
              <p className="text-sm text-white/40 max-w-sm">
                No active thermal warnings or critical events detected in the system.
              </p>
            </div>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatePresence>
              {activeAlerts.map((alert) => {
                const currentTemp = convertTemperature(alert.temperature, temperatureUnit);
                const limitTemp = convertTemperature(alert.threshold, temperatureUnit);
                const color = getAlertColor(alert.level);

                return (
                  <motion.div
                    key={alert.sensorId}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    layout
                  >
                    <GlassCard
                      className="p-4 flex flex-col gap-3 border-l-4"
                      style={{ borderLeftColor: color }}
                      glowColor={color}
                      animate={false}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-white/90 truncate">{alert.sensorName}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-bold tracking-wider font-mono ${
                          alert.level === 'critical' 
                            ? 'bg-[var(--accent-critical)]/10 text-[var(--accent-critical)] border border-[var(--accent-critical)]/20' 
                            : 'bg-[var(--accent-warning)]/10 text-[var(--accent-warning)] border border-[var(--accent-warning)]/20'
                        }`}>
                          {alert.level}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between py-1">
                        <div className="flex items-baseline gap-1">
                          <span className="text-2xl font-mono font-bold" style={{ color }}>
                            {currentTemp.toFixed(1)}°{temperatureUnit}
                          </span>
                          <span className="text-xs text-white/40 font-mono">
                            / Limit: {limitTemp.toFixed(0)}°{temperatureUnit}
                          </span>
                        </div>
                        <span className="text-xs text-white/30 font-mono">
                          Since {formatTime(alert.timestamp)}
                        </span>
                      </div>

                      <div className="flex justify-end gap-2 mt-1">
                        <button
                          onClick={() => dismissAlert(alert.sensorId)}
                          className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-medium text-white/70 hover:text-white transition-all border border-glass-border"
                        >
                          Dismiss Alert
                        </button>
                      </div>
                    </GlassCard>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Alert Event History Log */}
      <div className="flex flex-col gap-3 mt-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-white/50">
          📜 Event Log History ({alertHistory.length})
        </h3>

        {alertHistory.length === 0 ? (
          <EmptyState
            icon="📋"
            title="Event Log Empty"
            description="Historical thermal events will be logged here if thresholds are breached."
          />
        ) : (
          <div className="rounded-xl border border-glass-border bg-glass-bg shadow-glass overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-glass-border bg-white/5 text-[10px] uppercase tracking-wider font-semibold text-white/40">
                    <th className="p-3">Time</th>
                    <th className="p-3">Sensor</th>
                    <th className="p-3">Event Severity</th>
                    <th className="p-3 text-right">Value</th>
                    <th className="p-3 text-right">Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {alertHistory.map((event, index) => {
                    const temp = convertTemperature(event.temperature, temperatureUnit);
                    const limit = convertTemperature(event.threshold, temperatureUnit);
                    const color = getAlertColor(event.level);

                    return (
                      <tr
                        key={`${event.sensorId}-${event.timestamp}-${index}`}
                        className="border-b border-glass-border/30 hover:bg-white/5 transition-all text-xs font-mono"
                      >
                        <td className="p-3 text-white/40">
                          <span className="block text-white/80">{formatTime(event.timestamp)}</span>
                          <span className="text-[10px] text-white/30">{formatDate(event.timestamp)}</span>
                        </td>
                        <td className="p-3 font-semibold text-white/80">{event.sensorName}</td>
                        <td className="p-3">
                          <span
                            className="inline-block w-2 h-2 rounded-full mr-2"
                            style={{ backgroundColor: color }}
                          />
                          <span className="capitalize" style={{ color }}>{event.level}</span>
                        </td>
                        <td className="p-3 text-right font-bold text-white/80">
                          {temp.toFixed(1)}°{temperatureUnit}
                        </td>
                        <td className="p-3 text-right text-white/40">
                          {limit.toFixed(0)}°{temperatureUnit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default AlertsPage;

