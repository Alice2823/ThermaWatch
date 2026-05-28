import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { invoke } from '@tauri-apps/api/core';
import GlassCard from '../components/common/GlassCard';
import type { DiagnosticsInfo } from '../types';

function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const DiagnosticsPage: React.FC = () => {
  const [diagnostics, setDiagnostics] = useState<DiagnosticsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    if (!isTauriEnvironment()) {
      setError('Not running in Tauri environment. Diagnostics only available in desktop app.');
      return;
    }

    async function fetchDiagnostics() {
      try {
        const info = await invoke<DiagnosticsInfo>('get_diagnostics');
        setDiagnostics(info);
        setError(null);
      } catch (err) {
        setError(`Failed to fetch diagnostics: ${err}`);
      }
    }

    fetchDiagnostics();
    const interval = setInterval(() => {
      fetchDiagnostics();
      setRefreshCount((c) => c + 1);
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      <h2 className="text-lg font-semibold text-white/90">Sensor Bridge Diagnostics</h2>

      {error && (
        <GlassCard className="p-4" animate={false}>
          <span className="text-accent-critical text-sm">{error}</span>
        </GlassCard>
      )}

      {diagnostics && (
        <>
          {/* Bridge Status */}
          <GlassCard className="p-4" animate={false}>
            <div className="flex flex-col gap-3">
              <h3 className="text-sm uppercase tracking-wider text-white/50">Sensor Bridge</h3>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-xs text-white/40">Status</span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`w-2.5 h-2.5 rounded-full ${diagnostics.bridgeRunning ? 'bg-accent-safe' : 'bg-accent-critical'}`} />
                    <span className="text-sm text-white/80">
                      {diagnostics.bridgeRunning ? 'Running' : 'Not Running'}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-xs text-white/40">Sensors Found</span>
                  <p className="text-2xl font-mono font-bold text-white/90 mt-1">
                    {diagnostics.sensorCount}
                  </p>
                </div>
                <div className="col-span-2">
                  <span className="text-xs text-white/40">Bridge Path</span>
                  <p className="text-xs font-mono text-accent-primary mt-1 break-all">
                    {diagnostics.bridgePath || 'Not found'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-white/40">Last Refresh</span>
                  <p className="text-sm font-mono text-white/60 mt-1">
                    {diagnostics.lastRefresh > 0
                      ? new Date(diagnostics.lastRefresh).toLocaleTimeString()
                      : 'Never'}
                  </p>
                  <p className="text-xs text-white/30">Poll #{refreshCount}</p>
                </div>
              </div>
            </div>
          </GlassCard>

          {/* Hardware List */}
          <GlassCard className="p-4" animate={false}>
            <div className="flex flex-col gap-3">
              <h3 className="text-sm uppercase tracking-wider text-white/50">
                Detected Hardware ({diagnostics.hardwareList.length})
              </h3>
              <div className="max-h-48 overflow-y-auto">
                {diagnostics.hardwareList.length === 0 ? (
                  <p className="text-sm text-white/30 italic">No hardware detected</p>
                ) : (
                  <ul className="space-y-1">
                    {diagnostics.hardwareList.map((hw, i) => (
                      <li key={i} className="text-xs font-mono text-white/70 py-0.5 px-2 rounded bg-white/5">
                        {hw}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </GlassCard>

          {/* Sensor Names */}
          <GlassCard className="p-4" animate={false}>
            <div className="flex flex-col gap-3">
              <h3 className="text-sm uppercase tracking-wider text-white/50">
                All Sensors ({diagnostics.rawSensorNames.length})
              </h3>
              <div className="max-h-64 overflow-y-auto">
                {diagnostics.rawSensorNames.length === 0 ? (
                  <p className="text-sm text-white/30 italic">No sensors discovered</p>
                ) : (
                  <ul className="space-y-1">
                    {diagnostics.rawSensorNames.map((name, i) => (
                      <li key={i} className="text-xs font-mono text-white/70 py-0.5 px-2 rounded bg-white/5">
                        {name}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </GlassCard>

          {/* Error Log */}
          {diagnostics.errorLog && diagnostics.errorLog !== 'Initializing...' && (
            <GlassCard className="p-4" animate={false}>
              <div className="flex flex-col gap-3">
                <h3 className="text-sm uppercase tracking-wider text-white/50">Error Log</h3>
                <pre className="text-xs font-mono text-accent-warning whitespace-pre-wrap bg-black/30 rounded p-3 max-h-48 overflow-y-auto">
                  {diagnostics.errorLog}
                </pre>
              </div>
            </GlassCard>
          )}
        </>
      )}

      {!diagnostics && !error && (
        <GlassCard className="p-4" animate={false}>
          <div className="flex items-center gap-3">
            <span className="animate-pulse text-2xl">⏳</span>
            <span className="text-sm text-white/60">Loading diagnostics...</span>
          </div>
        </GlassCard>
      )}
    </motion.div>
  );
};

export default DiagnosticsPage;
