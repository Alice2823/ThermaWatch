//! Sensor Bridge communication module.
//!
//! Spawns the ThermaWatch.SensorBridge.exe process and reads JSON from its stdout.
//! The bridge process loads LibreHardwareMonitorLib directly — no external software needed.
//!
//! Architecture:
//!   Rust (this module) → spawns → SensorBridge.exe → loads → LibreHardwareMonitorLib.dll
//!                       ← JSON stdout ←

use crate::models::{
    BridgeMessage, BridgeReading, BridgeSensorInfo, CpuMetrics, DiagnosticsInfo,
    SensorConfidence, SensorInfo, SensorReading, SensorSource, SensorType,
};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::sync::mpsc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::thread;

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn parse_sensor_type(s: &str) -> SensorType {
    match s {
        "Temperature" => SensorType::Temperature,
        "Fan" => SensorType::Fan,
        "Power" => SensorType::Power,
        "Clock" => SensorType::Clock,
        "Load" => SensorType::Load,
        "Voltage" => SensorType::Voltage,
        "Throughput" => SensorType::Throughput,
        "Data" => SensorType::Data,
        "SmallData" => SensorType::SmallData,
        "Factor" => SensorType::Factor,
        "Level" => SensorType::Level,
        _ => SensorType::Level, // Unknown types default to Level (not Temperature!)
    }
}

/// Finds the sensor bridge executable path.
/// Looks in several locations relative to the Tauri app.
pub fn find_bridge_exe() -> Option<PathBuf> {
    let candidates = [
        // Development: next to the Tauri exe
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("ThermaWatch.SensorBridge.exe"))),
        // Development: in the sensor-bridge output directory
        std::env::current_exe().ok().and_then(|p| {
            p.parent().map(|d| {
                d.join("..\\..\\..\\sensor-bridge\\bin\\Release\\net8.0\\win-x64\\publish\\ThermaWatch.SensorBridge.exe")
            })
        }),
        // Development: sensor-bridge debug build
        std::env::current_exe().ok().and_then(|p| {
            p.parent().map(|d| {
                d.join("..\\..\\..\\sensor-bridge\\bin\\Debug\\net8.0\\win-x64\\ThermaWatch.SensorBridge.exe")
            })
        }),
        // Relative to workspace root (during development)
        Some(PathBuf::from("..\\sensor-bridge\\bin\\Debug\\net8.0\\win-x64\\ThermaWatch.SensorBridge.exe")),
        Some(PathBuf::from("..\\sensor-bridge\\bin\\Release\\net8.0\\win-x64\\publish\\ThermaWatch.SensorBridge.exe")),
        // Bundled alongside the app
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("sensor-bridge\\ThermaWatch.SensorBridge.exe"))),
    ];

    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() {
            return Some(candidate);
        }
    }

    None
}

/// Manages the sensor bridge child process.
/// Uses a background reader thread + channel for non-blocking message reads.
pub struct SensorBridge {
    child: Child,
    receiver: mpsc::Receiver<String>,
    _reader_thread: thread::JoinHandle<()>,
    bridge_path: String,
    sensors: Vec<SensorInfo>,
    hardware_list: Vec<String>,
    error_log: String,
}

impl SensorBridge {
    /// Spawns the sensor bridge process with a non-blocking stdout reader.
    pub fn spawn(bridge_path: &PathBuf) -> Result<Self, String> {
        let mut child = Command::new(bridge_path)
            .arg("1000") // poll interval in ms
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped()) // Capture stderr for debug logging
            .creation_flags(0x08000000) // CREATE_NO_WINDOW on Windows
            .spawn()
            .map_err(|e| format!("Failed to spawn sensor bridge: {}", e))?;

        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to capture bridge stdout".to_string())?;

        // Spawn stderr reader that prints bridge logs to our stderr
        if let Some(stderr) = child.stderr.take() {
            thread::spawn(move || {
                let reader = BufReader::new(stderr);
                for line in reader.lines().map_while(Result::ok) {
                    eprintln!("[BRIDGE] {}", line);
                }
            });
        }

        // Spawn a background thread that reads stdout lines and sends them via channel.
        // This makes read_message_timeout() non-blocking.
        let (tx, rx) = mpsc::channel::<String>();
        let reader_thread = thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines() {
                match line {
                    Ok(l) => {
                        if tx.send(l).is_err() {
                            break; // receiver dropped
                        }
                    }
                    Err(_) => break, // pipe closed
                }
            }
        });

        Ok(SensorBridge {
            child,
            receiver: rx,
            _reader_thread: reader_thread,
            bridge_path: bridge_path.to_string_lossy().to_string(),
            sensors: Vec::new(),
            hardware_list: Vec::new(),
            error_log: String::new(),
        })
    }

    /// Reads the next JSON message with a timeout.
    /// Returns None if no message arrives within the timeout or if parsing fails.
    /// NEVER blocks indefinitely.
    pub fn read_message_timeout(&mut self, timeout: Duration) -> Option<BridgeMessage> {
        match self.receiver.recv_timeout(timeout) {
            Ok(line) => {
                let trimmed = line.trim().to_string();
                if trimmed.is_empty() {
                    return None;
                }
                match serde_json::from_str::<BridgeMessage>(&trimmed) {
                    Ok(msg) => Some(msg),
                    Err(e) => {
                        // Don't let parse errors accumulate unbounded
                        if self.error_log.len() < 4096 {
                            self.error_log.push_str(&format!(
                                "JSON parse error: {}\n",
                                e
                            ));
                        }
                        None
                    }
                }
            }
            Err(mpsc::RecvTimeoutError::Timeout) => None,
            Err(mpsc::RecvTimeoutError::Disconnected) => None,
        }
    }

    /// Reads the next JSON message (blocking, for backward compat).
    #[allow(dead_code)]
    pub fn read_message(&mut self) -> Option<BridgeMessage> {
        self.read_message_timeout(Duration::from_secs(30))
    }

    /// Checks if the bridge process is still alive.
    pub fn is_alive(&mut self) -> bool {
        match self.child.try_wait() {
            Ok(Some(_)) => false, // process exited
            Ok(None) => true,     // still running
            Err(_) => false,      // error checking = assume dead
        }
    }

    /// Processes a discovery message from the bridge.
    pub fn handle_discovery(&mut self, msg: &BridgeMessage) {
        if let Some(ref sensors) = msg.sensors {
            self.sensors = sensors
                .iter()
                .map(|s| bridge_sensor_to_info(s))
                .collect();
        }
        if let Some(ref hardware) = msg.hardware {
            self.hardware_list = hardware
                .iter()
                .map(|h| format!("{} ({})", h.name, h.hardware_type))
                .collect();
        }
    }

    /// Converts bridge readings to frontend-compatible readings and CPU metrics.
    pub fn process_readings(
        &self,
        bridge_readings: &[BridgeReading],
    ) -> (Vec<SensorReading>, CpuMetrics) {
        let timestamp = now_ms();
        let mut readings: Vec<SensorReading> = Vec::new();
        let mut clock_speeds: HashMap<String, f64> = HashMap::new();
        let mut usage: HashMap<String, f64> = HashMap::new();
        let mut package_power: Option<f64> = None;

        for br in bridge_readings {
            let sensor_type = parse_sensor_type(&br.sensor_type);

            // Build a SensorReading for the frontend
            readings.push(SensorReading {
                sensor_id: br.sensor_id.clone(),
                temperature: br.value, // "temperature" field carries the value regardless of type
                timestamp,
                confidence: SensorConfidence::High,
                source: SensorSource::LibreHardwareMonitor,
            });

            // Extract CPU metrics from specific sensor types
            match sensor_type {
                SensorType::Clock => {
                    // CPU clock readings
                    if self.is_cpu_sensor(&br.sensor_id) {
                        clock_speeds.insert(br.sensor_id.clone(), br.value);
                    }
                }
                SensorType::Load => {
                    // CPU load readings
                    if self.is_cpu_sensor(&br.sensor_id) {
                        usage.insert(br.sensor_id.clone(), br.value);
                    }
                }
                SensorType::Power => {
                    // CPU package power
                    if self.is_cpu_sensor(&br.sensor_id)
                        && self.sensor_name_contains(&br.sensor_id, "package")
                    {
                        package_power = Some(br.value);
                    }
                }
                _ => {}
            }
        }

        let cpu_metrics = CpuMetrics {
            clock_speeds,
            usage,
            package_power: package_power.unwrap_or(0.0),
            power_available: package_power.is_some(),
        };

        (readings, cpu_metrics)
    }

    /// Checks if a sensor ID belongs to a CPU sensor.
    fn is_cpu_sensor(&self, sensor_id: &str) -> bool {
        self.sensors
            .iter()
            .any(|s| s.id == sensor_id && s.category == "CPU")
    }

    /// Checks if a sensor's name contains a substring (case-insensitive).
    fn sensor_name_contains(&self, sensor_id: &str, substr: &str) -> bool {
        self.sensors
            .iter()
            .any(|s| s.id == sensor_id && s.name.to_lowercase().contains(substr))
    }

    /// Returns current sensor list.
    pub fn get_sensors(&self) -> Vec<SensorInfo> {
        self.sensors.clone()
    }

    /// Builds diagnostics info.
    pub fn get_diagnostics(&self) -> DiagnosticsInfo {
        DiagnosticsInfo {
            bridge_running: true, // if we have this struct, bridge was spawned
            bridge_path: self.bridge_path.clone(),
            sensor_count: self.sensors.len() as u32,
            last_refresh: now_ms(),
            raw_sensor_names: self.sensors.iter().map(|s| s.name.clone()).collect(),
            hardware_list: self.hardware_list.clone(),
            error_log: self.error_log.clone(),
        }
    }

    /// Sends quit command and waits for the process to exit.
    pub fn shutdown(&mut self) {
        if let Some(ref mut stdin) = self.child.stdin {
            let _ = stdin.write_all(b"quit\n");
            let _ = stdin.flush();
        }
        // Give it a moment to exit gracefully, then kill
        thread::sleep(Duration::from_millis(500));
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for SensorBridge {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// Converts a bridge sensor info DTO to the frontend SensorInfo struct.
fn bridge_sensor_to_info(s: &BridgeSensorInfo) -> SensorInfo {
    SensorInfo {
        id: s.id.clone(),
        name: s.name.clone(),
        category: s.category.clone(),
        status: "active".to_string(),
        sensor_type: parse_sensor_type(&s.sensor_type),
        source: SensorSource::LibreHardwareMonitor,
        hardware_name: s.hardware_name.clone(),
    }
}

/// Thread-safe shared sensor bridge handle.
#[allow(dead_code)]
pub type SharedBridge = Arc<Mutex<Option<SensorBridge>>>;
