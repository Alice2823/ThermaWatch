import React, { useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import TimeSeriesChart from '../components/charts/TimeSeriesChart';
import SensorSelector from '../components/charts/SensorSelector';
import { useSensorStore, useSettingsStore } from '../stores';
import { usePolling } from '../hooks';
import GlassCard from '../components/common/GlassCard';

const ChartsPage: React.FC = () => {
  // Ensure data is flowing (in case user navigates directly to /charts)
  usePolling();

  // Track selected sensor IDs
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Read from stores
  const sensors = useSensorStore((s) => s.sensors);
  const history = useSensorStore((s) => s.history);
  const defaultThresholds = useSettingsStore((s) => s.defaultThresholds);

  // Determine if selected sensors have any history data
  const hasHistoryData = useMemo(() => {
    if (selectedIds.length === 0) return false;
    return selectedIds.some(
      (id) => history[id] !== undefined && history[id].length > 0
    );
  }, [selectedIds, history]);

  return (
    <motion.div
      className="flex flex-col gap-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
    >
      {/* Sensor Selector */}
      <GlassCard className="p-4" animate={false}>
        <div className="flex flex-col gap-3">
          <span className="text-xs uppercase tracking-wider text-white/40">
            Select Sensors (max 4)
          </span>
          <SensorSelector
            sensors={sensors}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            maxSelection={4}
          />
        </div>
      </GlassCard>

      {/* Chart Area */}
      {selectedIds.length === 0 ? (
        /* Empty state: no sensors selected */
        <GlassCard className="p-8" animate={false}>
          <div className="flex flex-col items-center justify-center text-center gap-3 py-12">
            <span className="text-4xl">📊</span>
            <p className="text-white/60 text-sm">
              Select sensors to view temperature history
            </p>
          </div>
        </GlassCard>
      ) : !hasHistoryData ? (
        /* No-data state: sensors selected but no history yet */
        <GlassCard className="p-8" animate={false}>
          <div className="flex flex-col items-center justify-center text-center gap-3 py-12">
            <span className="text-4xl animate-pulse">⏳</span>
            <p className="text-white/60 text-sm">
              Data collection in progress...
            </p>
          </div>
        </GlassCard>
      ) : (
        /* Chart with data */
        <TimeSeriesChart
          sensorIds={selectedIds}
          history={history}
          sensors={sensors}
          warningThreshold={defaultThresholds.warning}
          criticalThreshold={defaultThresholds.critical}
        />
      )}
    </motion.div>
  );
};

export default ChartsPage;
