//! Sensor Bridge communication module.
//!
//! Spawns ThermaWatch.SensorBridge.exe with Administrator elevation via ShellExecuteW.
//! Communicates using a local TCP loopback IPC channel (127.0.0.1:dynamic_port).
//!
//! Why TCP? Windows UAC security boundaries prevent stdout/stdin pipe redirection
//! from a non-elevated parent to an elevated child process. TCP loopback bypasses this.
//!
//! Architecture:
//!   Rust (this module) → ShellExecuteW (runas) → SensorBridge.exe (elevated)
//!                       ← JSON over TCP 127.0.0.1:<dynamic_port> ←

use crate::models::{
    BridgeMessage, BridgeReading, BridgeSensorInfo, CpuMetrics, DiagnosticsInfo,
    SensorConfidence, SensorInfo, SensorReading, SensorSource, SensorType,
};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::sync::mpsc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::thread;

// ─── Windows API bindings ─────────────────────────────────────────────────────

#[cfg(target_os = "windows")]
mod win32 {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    /// Converts a Rust string to a null-terminated Windows wide string.
    pub fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    extern "system" {
        pub fn ShellExecuteW(
            hwnd: *mut std::ffi::c_void,
            lp_operation: *const u16,
            lp_file: *const u16,
            lp_parameters: *const u16,
            lp_directory: *const u16,
            n_show_cmd: i32,
        ) -> isize;
    }

    pub const SW_HIDE: i32 = 0;

    /// Launches an executable with "runas" (UAC elevation request).
    /// Returns Ok(()) if ShellExecuteW accepted the launch (result > 32).
    /// Returns Err(code) if the UAC prompt was cancelled or launch failed.
    pub fn shell_execute_runas(exe: &str, params: &str) -> Result<(), isize> {
        let verb = to_wide("runas");
        let file = to_wide(exe);
        let parameters = to_wide(params);

        let result = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                parameters.as_ptr(),
                std::ptr::null(),
                SW_HIDE,
            )
        };

        if result > 32 {
            Ok(())
        } else {
            Err(result)
        }
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// Parses a sensor type string from the bridge (case-insensitive).
///
/// The C# SensorType enum serializes as e.g. "Temperature", "Fan", "Load" etc.
/// We match case-insensitively to guard against any future casing changes.
fn parse_sensor_type(s: &str) -> SensorType {
    match s.to_lowercase().as_str() {
        "temperature" => SensorType::Temperature,
        "fan" => SensorType::Fan,
        "power" => SensorType::Power,
        "clock" => SensorType::Clock,
        "load" => SensorType::Load,
        "voltage" => SensorType::Voltage,
        "throughput" => SensorType::Throughput,
        "data" => SensorType::Data,
        "smalldata" => SensorType::SmallData,
        "factor" => SensorType::Factor,
        "level" => SensorType::Level,
        _ => {
            eprintln!("[SENSORS] Unknown sensor type '{}', defaulting to Level", s);
            SensorType::Level
        }
    }
}

/// Finds the sensor bridge executable path.
/// Looks in several locations relative to the Tauri app.
pub fn find_bridge_exe(resource_path: Option<PathBuf>) -> Option<PathBuf> {
    let clean_path = |p: PathBuf| -> PathBuf {
        let p_str = p.to_string_lossy().to_string();
        if p_str.starts_with(r"\\?\") {
            PathBuf::from(p_str.replacen(r"\\?\", "", 1))
        } else {
            p
        }
    };

    if let Some(ref r_path) = resource_path {
        let cleaned = clean_path(r_path.clone());
        eprintln!("[BRIDGE] Checking Tauri resolved resource path: {}", cleaned.display());
        if cleaned.exists() {
            eprintln!("[BRIDGE] Found at Tauri resolved resource path: {}", cleaned.display());
            return Some(cleaned);
        }
    }

    let candidates = [
        // Production: next to the Tauri exe (same directory)
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("ThermaWatch.SensorBridge.exe"))),
        // Production: Tauri bundled resources directory
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("_up_\\resources\\ThermaWatch.SensorBridge.exe"))),
        // Development: in the sensor-bridge release publish directory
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
        // Bundled alongside the app (alternate layout)
        std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.join("sensor-bridge\\ThermaWatch.SensorBridge.exe"))),
    ];

    for candidate in candidates.into_iter().flatten() {
        let cleaned = clean_path(candidate);
        eprintln!("[BRIDGE] Checking: {}", cleaned.display());
        if cleaned.exists() {
            eprintln!("[BRIDGE] Found at: {}", cleaned.display());
            return Some(cleaned);
        }
    }

    eprintln!("[BRIDGE] Not found in any search path");
    None
}

/// Kills any already-running instances of ThermaWatch.SensorBridge.exe.
/// Prevents port conflicts and stale elevated processes from blocking our launch.
fn kill_existing_bridge_processes() {
    use sysinfo::{ProcessesToUpdate, System};

    let mut system = System::new();
    system.refresh_processes(ProcessesToUpdate::All);

    for (pid, process) in system.processes() {
        let name = process.name().to_string_lossy().to_lowercase();
        if name.contains("thermawatch.sensorbridge") {
            eprintln!("[BRIDGE] Killing stale bridge process PID={}", pid);
            process.kill();
        }
    }
}

/// Spawn result — distinguishes UAC cancellation from other errors.
pub enum SpawnResult {
    /// Bridge launched and TCP connection established successfully.
    Ok(SensorBridge),
    /// ShellExecuteW returned <= 32 (UAC cancelled or access denied).
    UacDenied,
    /// Some other launch or connection error.
    Err(String),
}

/// Manages the sensor bridge process and TCP IPC connection.
pub struct SensorBridge {
    receiver: mpsc::Receiver<String>,
    _reader_thread: thread::JoinHandle<()>,
    /// Write end for sending "quit" to the bridge
    stream_write: TcpStream,
    bridge_path: String,
    sensors: Vec<SensorInfo>,
    hardware_list: Vec<String>,
    error_log: String,
    /// Whether the C# bridge reported it is running as Administrator
    pub is_elevated: bool,
    /// Whether the TCP connection was successfully established
    pub is_connected: bool,
    /// The Process ID of the bridge process
    pub pid: Option<u32>,
    /// Timestamp of the last successful JSON message from the bridge
    pub last_payload_timestamp: Option<u64>,
    /// Number of JSON parse errors encountered during execution
    pub json_parse_errors: u32,
}

impl SensorBridge {
    /// Launches the sensor bridge with UAC elevation and waits for TCP connection.
    ///
    /// Flow:
    ///  1. Kill stale bridge processes.
    ///  2. Bind TcpListener on 127.0.0.1:0 (dynamic OS-assigned port).
    ///  3. Call ShellExecuteW("runas", bridge.exe, "1000 --port <port>").
    ///  4. Wait up to 15 seconds for the bridge to connect back.
    ///  5. Wrap the TcpStream in a background reader thread + channel.
    pub fn spawn(bridge_path: &PathBuf) -> SpawnResult {
        // Kill stale processes to avoid port conflicts
        kill_existing_bridge_processes();
        thread::sleep(Duration::from_millis(200)); // brief settle

        // Bind a TCP listener on a free OS port
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(l) => l,
            Err(e) => return SpawnResult::Err(format!("Failed to bind TCP listener: {}", e)),
        };
        let port = match listener.local_addr() {
            Ok(addr) => addr.port(),
            Err(e) => return SpawnResult::Err(format!("Failed to get listener port: {}", e)),
        };
        eprintln!("[BRIDGE] TCP listener bound on port {}", port);

        // Set accept timeout so we don't block forever if bridge fails to connect
        if let Err(e) = listener.set_nonblocking(false) {
            eprintln!("[BRIDGE] Warning: could not configure listener: {}", e);
        }

        let bridge_path_str = bridge_path.to_string_lossy().to_string();
        let params = format!("1000 --port {}", port);

        // Launch the bridge with elevation
        #[cfg(target_os = "windows")]
        {
            eprintln!("[BRIDGE] Launching via ShellExecuteW runas: {} {}", bridge_path_str, params);
            match win32::shell_execute_runas(&bridge_path_str, &params) {
                Ok(()) => eprintln!("[BRIDGE] ShellExecuteW accepted (UAC prompt shown)"),
                Err(code) => {
                    eprintln!("[BRIDGE] ShellExecuteW failed with code {} (UAC denied or error)", code);
                    // SE_ERR_ACCESSDENIED = 5, anything <= 32 is failure
                    return SpawnResult::UacDenied;
                }
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            // Non-Windows dev fallback: spawn without elevation (for CI/testing)
            eprintln!("[BRIDGE] Non-Windows: spawning bridge without elevation");
            use std::os::unix::process::CommandExt;
            let _ = std::process::Command::new(&bridge_path)
                .arg("1000")
                .arg("--port")
                .arg(port.to_string())
                .spawn()
                .map_err(|e| return SpawnResult::Err(format!("spawn failed: {}", e)));
        }

        // Wait up to 15 seconds for the bridge to call us back
        eprintln!("[BRIDGE] Waiting for bridge TCP connection (15s timeout)...");
        let deadline = std::time::Instant::now() + Duration::from_secs(15);

        listener.set_nonblocking(true).ok();

        let stream = loop {
            match listener.accept() {
                Ok((stream, addr)) => {
                    eprintln!("[BRIDGE] Bridge connected from {}", addr);
                    // CRITICAL: The accepted stream inherits the listener's non-blocking mode.
                    // Switch it back to blocking so the background reader thread works correctly.
                    // Without this, BufReader::read_until() returns WouldBlock (os error 10035)
                    // immediately, causing the reader thread to exit and the bridge to disconnect.
                    if let Err(e) = stream.set_nonblocking(false) {
                        eprintln!("[BRIDGE] Warning: could not set stream to blocking mode: {}", e);
                    }
                    break stream;
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    if std::time::Instant::now() >= deadline {
                        return SpawnResult::Err(
                            "Bridge did not connect within 15 seconds (UAC accepted but bridge failed to start?)".to_string()
                        );
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                Err(e) => {
                    return SpawnResult::Err(format!("TCP accept error: {}", e));
                }
            }
        };

        // Clone stream for the write end
        let stream_write = match stream.try_clone() {
            Ok(s) => s,
            Err(e) => return SpawnResult::Err(format!("Failed to clone TCP stream: {}", e)),
        };
        // Spawn background reader thread
        let (tx, rx) = mpsc::channel::<String>();
        let reader_stream = stream;
        let reader_thread = thread::spawn(move || {
            let mut reader = BufReader::new(reader_stream);
            let mut buf = Vec::new();
            eprintln!("[BRIDGE] Background reader thread started.");
            loop {
                buf.clear();
                match reader.read_until(b'\n', &mut buf) {
                    Ok(0) => {
                        eprintln!("[BRIDGE] TCP stream reached EOF (bridge disconnected).");
                        break;
                    }
                    Ok(n) => {
                        // Strip trailing \n or \r\n
                        while buf.ends_with(&[b'\n']) || buf.ends_with(&[b'\r']) {
                            buf.pop();
                        }
                        let line = String::from_utf8_lossy(&buf).into_owned();
                        eprintln!("[BRIDGE_RECV] Received raw TCP payload: {} bytes", n);
                        if tx.send(line).is_err() {
                            eprintln!("[BRIDGE] Receiver channel disconnected.");
                            break; // receiver dropped
                        }
                    }
                    Err(e) => {
                        eprintln!("[BRIDGE_ERR] TCP socket read error: {}", e);
                        break;
                    }
                }
            }
            eprintln!("[BRIDGE] Reader thread exiting (connection closed)");
        });

        SpawnResult::Ok(SensorBridge {
            receiver: rx,
            _reader_thread: reader_thread,
            stream_write,
            bridge_path: bridge_path_str,
            sensors: Vec::new(),
            hardware_list: Vec::new(),
            error_log: String::new(),
            is_elevated: false,
            is_connected: true,
            pid: None,
            last_payload_timestamp: None,
            json_parse_errors: 0,
        })
    }

    /// Reads the next JSON message with a timeout.
    /// Returns None if no message arrives within the timeout or if parsing fails.
    /// NEVER blocks indefinitely.
    pub fn read_message_timeout(&mut self, timeout: Duration) -> Option<BridgeMessage> {
        match self.receiver.recv_timeout(timeout) {
            Ok(line) => {
                let trimmed = line.trim_start_matches('\u{feff}').trim().to_string();
                if trimmed.is_empty() {
                    return None;
                }
                match serde_json::from_str::<BridgeMessage>(&trimmed) {
                    Ok(msg) => {
                        eprintln!(
                            "[BRIDGE_PARSED] JSON parsed successfully. Type={}, PID={:?}, Sensors={:?}, Readings={:?}",
                            msg.msg_type,
                            msg.pid,
                            msg.sensors.as_ref().map(|v| v.len()),
                            msg.readings.as_ref().map(|v| v.len())
                        );
                        self.pid = msg.pid;
                        if msg.timestamp.is_some() {
                            self.last_payload_timestamp = msg.timestamp;
                        } else {
                            self.last_payload_timestamp = Some(now_ms());
                        }
                        Some(msg)
                    }
                    Err(e) => {
                        eprintln!("[BRIDGE_PARSE_FAIL] JSON deserialization failed: {}", e);
                        self.json_parse_errors += 1;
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
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                eprintln!("[BRIDGE_ERR] TCP receiver channel disconnected.");
                self.is_connected = false;
                None
            }
        }
    }
    /// Reads the next JSON message (blocking, for backward compat).
    #[allow(dead_code)]
    pub fn read_message(&mut self) -> Option<BridgeMessage> {
        self.read_message_timeout(Duration::from_secs(30))
    }

    /// Checks if the TCP connection is still alive (reader thread still running).
    pub fn is_alive(&mut self) -> bool {
        self.is_connected
    }

    /// Processes a discovery message from the bridge.
    pub fn handle_discovery(&mut self, msg: &BridgeMessage) {
        // Record elevation status from the discovery message
        if let Some(elevated) = msg.is_elevated {
            self.is_elevated = elevated;
            eprintln!("[SENSORS] Bridge elevated (Administrator): {}", elevated);
        }

        if let Some(ref sensors) = msg.sensors {
            self.sensors = sensors
                .iter()
                .map(|s| bridge_sensor_to_info(s))
                .collect();

            // Log temperature sensor discovery details
            let temp_sensors: Vec<_> = self.sensors
                .iter()
                .filter(|s| s.sensor_type == SensorType::Temperature)
                .collect();

            eprintln!(
                "[SENSORS] Discovery: {} total sensors, {} temperature sensors",
                self.sensors.len(),
                temp_sensors.len()
            );

            for ts in &temp_sensors {
                eprintln!(
                    "[SENSORS]   TEMP [{:?}] [{}] {}  (id={})",
                    ts.sensor_type, ts.category, ts.name, ts.id
                );
            }

            if temp_sensors.is_empty() {
                eprintln!("[SENSORS] WARNING: No temperature sensors found in discovery!");
                eprintln!("[SENSORS] This may indicate a permissions issue (run as Administrator)");
                eprintln!("[SENSORS] or an unsupported CPU model.");
            }
        }
        if let Some(ref hardware) = msg.hardware {
            self.hardware_list = hardware
                .iter()
                .map(|h| format!("{} ({})", h.name, h.hardware_type))
                .collect();
        }
    }

    /// Converts bridge readings to frontend-compatible readings and CPU metrics.
    ///
    /// KEY FIXES vs. old version:
    /// - Extracts `cpu-total` load from any CPU load sensor whose name contains "total".
    /// - Correctly maps CPU Package temperature sensor ID for chart prioritization.
    /// - Power: looks for any sensor whose name contains "package" on a CPU sensor.
    pub fn process_readings(
        &self,
        bridge_readings: &[BridgeReading],
    ) -> (Vec<SensorReading>, CpuMetrics) {
        let timestamp = now_ms();
        let mut readings: Vec<SensorReading> = Vec::new();
        let mut clock_speeds: HashMap<String, f64> = HashMap::new();
        let mut usage: HashMap<String, f64> = HashMap::new();
        let mut package_power: Option<f64> = None;
        let mut total_cpu_load: Option<f64> = None;
        let mut cpu_load_sum = 0.0f64;
        let mut cpu_load_count = 0u32;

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
                    if self.is_cpu_sensor(&br.sensor_id) {
                        clock_speeds.insert(br.sensor_id.clone(), br.value);
                    }
                }
                SensorType::Load => {
                    if self.is_cpu_sensor(&br.sensor_id) {
                        usage.insert(br.sensor_id.clone(), br.value);

                        // Check if this is the "CPU Total" load sensor
                        if self.sensor_name_contains(&br.sensor_id, "total") {
                            total_cpu_load = Some(br.value);
                        } else {
                            // Accumulate per-core loads for manual total calculation
                            cpu_load_sum += br.value;
                            cpu_load_count += 1;
                        }
                    }
                }
                SensorType::Power => {
                    if self.is_cpu_sensor(&br.sensor_id)
                        && self.sensor_name_contains(&br.sensor_id, "package")
                    {
                        package_power = Some(br.value);
                    }
                }
                _ => {}
            }
        }

        // Synthesize a cpu-total load entry if not provided by the bridge
        // Use: explicit "total" sensor > average of per-core loads
        let effective_total = total_cpu_load.unwrap_or_else(|| {
            if cpu_load_count > 0 {
                cpu_load_sum / cpu_load_count as f64
            } else {
                0.0
            }
        });
        if !usage.contains_key("cpu-total") && cpu_load_count > 0 {
            usage.insert("cpu-total".to_string(), effective_total);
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

    /// Builds diagnostics info with extended telemetry including elevation status.
    pub fn get_diagnostics(&self, active_reading_ids: Option<&std::collections::HashSet<String>>) -> DiagnosticsInfo {
        let raw_sensor_count = self.sensors.len() as u32;
        let parsed_temperature_count = self.sensors
            .iter()
            .filter(|s| s.sensor_type == SensorType::Temperature)
            .count() as u32;

        // Compute ignored sensors: discovered but not in active readings
        let ignored_sensor_names = if let Some(active_ids) = active_reading_ids {
            self.sensors
                .iter()
                .filter(|s| !active_ids.contains(&s.id))
                .map(|s| format!("[{}] {} ({})", s.category, s.name, s.id))
                .collect()
        } else {
            Vec::new()
        };

        DiagnosticsInfo {
            bridge_running: true,
            bridge_connected: self.is_connected,
            bridge_elevated: self.is_elevated,
            bridge_failed: false,
            bridge_path: self.bridge_path.clone(),
            sensor_count: self.sensors.len() as u32,
            last_refresh: now_ms(),
            raw_sensor_names: self.sensors.iter().map(|s| s.name.clone()).collect(),
            hardware_list: self.hardware_list.clone(),
            error_log: self.error_log.clone(),
            raw_sensor_count,
            parsed_temperature_count,
            ignored_sensor_names,
            bridge_pid: self.pid,
            last_payload_timestamp: self.last_payload_timestamp,
            json_parse_errors: self.json_parse_errors,
        }
    }

    /// Sends quit command to the bridge and tears down the TCP connection.
    pub fn shutdown(&mut self) {
        // Send "quit\n" over TCP
        let _ = self.stream_write.write_all(b"quit\n");
        let _ = self.stream_write.flush();
        // Mark connection dead
        self.is_connected = false;
        // Give bridge a moment to exit gracefully, then close the socket
        thread::sleep(Duration::from_millis(500));
        let _ = self.stream_write.shutdown(std::net::Shutdown::Both);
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
