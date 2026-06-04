export type SensorCategory = "CPU" | "GPU" | "Storage" | "Motherboard" | "Other";
export type SensorStatus = "active" | "offline" | "unavailable";
export type SensorSource = "libreHardwareMonitor" | "openHardwareMonitor" | "acpiThermalZone" | "sysinfo" | "unavailable";
export type SensorConfidence = "high" | "medium" | "none";
export type SensorType = "temperature" | "fan" | "power" | "clock" | "load" | "voltage" | "throughput" | "data" | "smallData" | "factor" | "level";

export interface SensorInfo {
  id: string;
  name: string;
  category: SensorCategory;
  status: SensorStatus;
  sensorType: SensorType;
  source: SensorSource;
  hardwareName: string;
}

export interface SensorReading {
  sensorId: string;
  temperature: number;    // Value: °C for temp, RPM for fan, W for power
  timestamp: number;      // Unix timestamp in milliseconds
  confidence: SensorConfidence;
  source: SensorSource;
}

export interface CpuMetrics {
  clockSpeeds: Record<string, number>;  // Real MHz from sysinfo
  usage: Record<string, number>;        // Real % from sysinfo (0-100)
  packagePower: number;                 // Real watts from WMI, or 0 if unavailable
  powerAvailable: boolean;              // Whether power reading is real
}

export interface DiagnosticsInfo {
  bridgeRunning: boolean;
  /** Whether the TCP IPC connection to the bridge is active */
  bridgeConnected: boolean;
  /** Whether the bridge process has Administrator privileges */
  bridgeElevated: boolean;
  /** Whether the bridge launch failed (e.g. UAC cancelled) */
  bridgeFailed: boolean;
  bridgePath: string;
  sensorCount: number;
  lastRefresh: number;
  rawSensorNames: string[];
  hardwareList: string[];
  errorLog: string;
  /** Total sensors discovered by the bridge */
  rawSensorCount: number;
  /** Sensors that parsed as Temperature type */
  parsedTemperatureCount: number;
  /** Sensors discovered but not currently emitting readings */
  ignoredSensorNames: string[];
  /** Process ID of the bridge process */
  bridgePid: number | null;
  /** Timestamp of the last successful JSON message payload */
  lastPayloadTimestamp: number | null;
  /** Number of JSON parse errors encountered */
  jsonParseErrors: number;
}
