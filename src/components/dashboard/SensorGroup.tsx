import React from "react";
import { motion } from "framer-motion";
import type { SensorCategory, SensorInfo, SensorReading } from "../../types/sensor";
import type { Thresholds } from "../../types/alert";
import SensorCard from "./SensorCard";

interface SensorGroupProps {
  category: SensorCategory;
  sensors: SensorInfo[];
  readings: Record<string, SensorReading>;
  thresholds: Record<string, Thresholds>;
  defaultThresholds: Thresholds;
}

const categoryIcons: Record<SensorCategory, string> = {
  CPU: "🔲",
  GPU: "🎮",
  Storage: "💾",
  Motherboard: "🔧",
  Other: "🌡",
};

const containerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.05,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

const SensorGroup = React.memo<SensorGroupProps>(function SensorGroup({
  category,
  sensors,
  readings,
  thresholds,
  defaultThresholds,
}) {
  if (sensors.length === 0) {
    return null;
  }

  return (
    <div className="mb-6">
      <h3 className="text-sm uppercase tracking-wider text-white/50 mb-3 flex items-center gap-2">
        <span>{categoryIcons[category]}</span>
        <span>{category}</span>
      </h3>
      <motion.div
        className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        {sensors.map((sensor) => (
          <motion.div key={sensor.id} variants={itemVariants}>
            <SensorCard
              sensor={sensor}
              reading={readings[sensor.id] ?? null}
              thresholds={thresholds[sensor.id] ?? defaultThresholds}
            />
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
});

export default SensorGroup;
