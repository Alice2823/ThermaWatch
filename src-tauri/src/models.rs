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
    pub bridge_path: String,
    pub sensor_count: u32,
    pub last_refresh: u64,
    pub raw_sensor_names: Vec<String>,
    pub hardware_list: Vec<String>,
    pub error_log: String,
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
