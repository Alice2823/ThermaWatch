use serde::{Deserialize, Serialize};
use std::collections::HashMap;

// ─── Enums ──────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum SensorSource {
    LibreHardwareMonitor,
    OpenHardwareMonitor,
    AcpiThermalZone,
    Sysinfo,
    Unavailable,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum SensorConfidence {
    High,
    Medium,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum SensorType {
    Temperature,
    Fan,
    Power,
    Clock,
    Load,
    Voltage,
    Throughput,
    Data,
    SmallData,
    Factor,
    Level,
}

// ─── Frontend-facing structs ────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SensorInfo {
    pub id: String,
    pub name: String,
    pub category: String,
    pub status: String,
    pub sensor_type: SensorType,
    pub source: SensorSource,
    pub hardware_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SensorReading {
    pub sensor_id: String,
    pub temperature: f64,
    pub timestamp: u64,
    pub confidence: SensorConfidence,
    pub source: SensorSource,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuMetrics {
    pub clock_speeds: HashMap<String, f64>,
    pub usage: HashMap<String, f64>,
    pub package_power: f64,
    pub power_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsInfo {
    pub bridge_running: bool,
    /// Whether the bridge TCP IPC connection is active
    pub bridge_connected: bool,
    /// Whether the bridge is running with Administrator privileges
    pub bridge_elevated: bool,
    /// Whether the bridge launch failed (e.g. UAC cancelled)
    pub bridge_failed: bool,
    pub bridge_path: String,
    pub sensor_count: u32,
    pub last_refresh: u64,
    pub raw_sensor_names: Vec<String>,
    pub hardware_list: Vec<String>,
    pub error_log: String,
    /// Total count of sensors discovered by the bridge
    pub raw_sensor_count: u32,
    /// Count of sensors that parsed as Temperature type
    pub parsed_temperature_count: u32,
    /// Names of sensors discovered but NOT emitting readings (stabilizing or invalid)
    pub ignored_sensor_names: Vec<String>,
    /// The Process ID of the running SensorBridge
    pub bridge_pid: Option<u32>,
    /// Timestamp of the last successfully processed JSON payload from the bridge
    pub last_payload_timestamp: Option<u64>,
    /// Number of JSON parse errors encountered during execution
    pub json_parse_errors: u32,
}

// ─── Bridge protocol DTOs (deserialized from C# stdout) ─────────────────────

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeMessage {
    #[serde(rename = "type")]
    pub msg_type: String,
    pub sensors: Option<Vec<BridgeSensorInfo>>,
    pub hardware: Option<Vec<BridgeHardwareInfo>>,
    pub readings: Option<Vec<BridgeReading>>,
    pub sensor_count: Option<u32>,
    pub timestamp: Option<u64>,
    pub error: Option<String>,
    /// Whether the C# bridge process is running as Administrator
    #[serde(default)]
    pub is_elevated: Option<bool>,
    /// The Process ID of the bridge process emitting this message
    pub pid: Option<u32>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeSensorInfo {
    pub id: String,
    pub name: String,
    pub sensor_type: String,
    pub identifier: String,
    pub parent: String,
    pub hardware_name: String,
    /// Hardware type string from C# (e.g. "Cpu", "GpuNvidia", "Motherboard")
    #[serde(default)]
    pub hardware_type: String,
    pub category: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeHardwareInfo {
    pub identifier: String,
    pub name: String,
    pub hardware_type: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeReading {
    pub sensor_id: String,
    pub value: f64,
    pub sensor_type: String,
    pub min: Option<f64>,
    pub max: Option<f64>,
}
