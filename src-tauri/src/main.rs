// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod models;
mod sensors;

use models::{CpuMetrics, DiagnosticsInfo, SensorInfo, SensorReading};
use sensors::{find_bridge_exe, SensorBridge};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::Emitter;

// ─── Thread-Safe Cached State ───────────────────────────────────────────────

#[derive(Debug, Clone)]
struct SensorCache {
    sensors: Vec<SensorInfo>,
    readings: Vec<SensorReading>,
    cpu_metrics: CpuMetrics,
    diagnostics: DiagnosticsInfo,
    /// Whether the backend has finished initial setup (bridge found or fallback started)
    initialized: bool,
}

impl Default for SensorCache {
    fn default() -> Self {
        SensorCache {
            sensors: Vec::new(),
            readings: Vec::new(),
            cpu_metrics: CpuMetrics {
                clock_speeds: HashMap::new(),
                usage: HashMap::new(),
                package_power: 0.0,
                power_available: false,
            },
            diagnostics: DiagnosticsInfo {
                bridge_running: false,
                bridge_path: String::new(),
                sensor_count: 0,
                last_refresh: 0,
                raw_sensor_names: Vec::new(),
                hardware_list: Vec::new(),
                error_log: "Initializing...".to_string(),
            },
            initialized: false,
        }
    }
}

type SharedCache = Arc<Mutex<SensorCache>>;

// ─── Tauri Commands ─────────────────────────────────────────────────────────

#[tauri::command]
fn get_sensors(cache: tauri::State<SharedCache>) -> Vec<SensorInfo> {
    cache.lock().unwrap().sensors.clone()
}

#[tauri::command]
fn get_readings(cache: tauri::State<SharedCache>) -> Vec<SensorReading> {
    cache.lock().unwrap().readings.clone()
}

#[tauri::command]
fn get_cpu_metrics(cache: tauri::State<SharedCache>) -> CpuMetrics {
    cache.lock().unwrap().cpu_metrics.clone()
}

#[tauri::command]
fn get_diagnostics(cache: tauri::State<SharedCache>) -> DiagnosticsInfo {
    cache.lock().unwrap().diagnostics.clone()
}

/// Returns whether the backend has completed initialization.
/// Frontend uses this to know when to stop showing loading state.
#[tauri::command]
fn is_initialized(cache: tauri::State<SharedCache>) -> bool {
    cache.lock().unwrap().initialized
}

// ─── Main ───────────────────────────────────────────────────────────────────

fn main() {
    let cache: SharedCache = Arc::new(Mutex::new(SensorCache::default()));

    tauri::Builder::default()
        .manage(cache.clone())
        .invoke_handler(tauri::generate_handler![
            get_sensors,
            get_readings,
            get_cpu_metrics,
            get_diagnostics,
            is_initialized
        ])
        .setup(move |app| {
            let app_handle = app.handle().clone();
            let poll_cache = cache.clone();

            // Immediately emit an "initializing" status so frontend knows we're alive
            let _ = app_handle.emit("backend-status", "initializing");

            // Spawn dedicated thread for sensor bridge communication.
            // This thread NEVER blocks the main Tauri thread.
            thread::spawn(move || {
                run_sensor_loop(poll_cache, app_handle);
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Main sensor polling loop. Runs on a dedicated thread.
/// NEVER blocks the main Tauri thread or the UI.
fn run_sensor_loop(cache: SharedCache, app_handle: tauri::AppHandle) {
    let start = Instant::now();

    // Find the bridge executable
    let bridge_path = match find_bridge_exe() {
        Some(path) => {
            eprintln!("[MAIN] Found sensor bridge at: {}", path.display());
            path
        }
        None => {
            let err = "Sensor bridge not found. Running in fallback mode (CPU usage only).";
            eprintln!("[MAIN] {}", err);

            // Mark as initialized immediately so UI doesn't hang
            {
                let mut c = cache.lock().unwrap();
                c.diagnostics.error_log = err.to_string();
                c.diagnostics.bridge_running = false;
                c.initialized = true;
            }
            let _ = app_handle.emit("backend-status", "ready");

            run_sysinfo_fallback(cache, app_handle);
            return;
        }
    };

    // Spawn the bridge process
    let mut bridge = match SensorBridge::spawn(&bridge_path) {
        Ok(b) => {
            eprintln!("[MAIN] Sensor bridge spawned successfully");
            b
        }
        Err(e) => {
            eprintln!("[MAIN] Failed to spawn sensor bridge: {}", e);
            {
                let mut c = cache.lock().unwrap();
                c.diagnostics.error_log = format!("Bridge spawn failed: {}", e);
                c.diagnostics.bridge_running = false;
                c.initialized = true;
            }
            let _ = app_handle.emit("backend-status", "ready");

            run_sysinfo_fallback(cache, app_handle);
            return;
        }
    };

    // Wait for discovery message WITH TIMEOUT (max 15 seconds)
    // The bridge may take time to scan hardware, but we don't block forever.
    eprintln!("[MAIN] Waiting for discovery (timeout: 15s)...");
    let discovery_timeout = Duration::from_secs(15);
    let mut got_discovery = false;

    while start.elapsed() < discovery_timeout {
        match bridge.read_message_timeout(Duration::from_millis(500)) {
            Some(msg) => {
                if msg.msg_type == "discovery" {
                    bridge.handle_discovery(&msg);
                    let sensors = bridge.get_sensors();
                    eprintln!(
                        "[MAIN] Discovery complete: {} sensors ({:.1}s)",
                        sensors.len(),
                        start.elapsed().as_secs_f64()
                    );

                    {
                        let mut c = cache.lock().unwrap();
                        c.sensors = sensors;
                        c.diagnostics = bridge.get_diagnostics();
                        c.initialized = true;
                    }
                    let _ = app_handle.emit("backend-status", "ready");
                    got_discovery = true;
                    break;
                } else if msg.msg_type == "heartbeat" {
                    eprintln!("[MAIN] Bridge heartbeat received — scanning hardware...");
                } else if msg.msg_type == "error" {
                    eprintln!(
                        "[MAIN] Bridge error: {}",
                        msg.error.as_deref().unwrap_or("unknown")
                    );
                    {
                        let mut c = cache.lock().unwrap();
                        c.diagnostics.error_log = msg.error.unwrap_or_default();
                        c.initialized = true;
                    }
                    let _ = app_handle.emit("backend-status", "ready");
                    return;
                }
            }
            None => {
                // No message yet — check if bridge process died
                if !bridge.is_alive() {
                    eprintln!("[MAIN] Bridge process died during startup");
                    {
                        let mut c = cache.lock().unwrap();
                        c.diagnostics.error_log = "Bridge crashed during hardware scan".to_string();
                        c.initialized = true;
                    }
                    let _ = app_handle.emit("backend-status", "ready");
                    return;
                }
                // Otherwise just loop and try again
            }
        }
    }

    if !got_discovery {
        eprintln!("[MAIN] Discovery timeout — proceeding without sensors");
        {
            let mut c = cache.lock().unwrap();
            c.diagnostics.error_log = "Bridge did not respond within 15 seconds".to_string();
            c.initialized = true;
        }
        let _ = app_handle.emit("backend-status", "ready");
    }

    // Main reading loop — read JSON lines from the bridge
    let mut consecutive_failures = 0u32;

    loop {
        match bridge.read_message_timeout(Duration::from_secs(3)) {
            Some(msg) => {
                consecutive_failures = 0;

                if msg.msg_type == "readings" {
                    if let Some(ref bridge_readings) = msg.readings {
                        let (readings, cpu_metrics) = bridge.process_readings(bridge_readings);

                        {
                            let mut c = cache.lock().unwrap();
                            c.readings = readings.clone();
                            c.cpu_metrics = cpu_metrics.clone();
                            c.diagnostics = bridge.get_diagnostics();
                        }

                        let _ = app_handle.emit("sensor-readings", &readings);
                        let _ = app_handle.emit("cpu-metrics", &cpu_metrics);
                    }
                } else if msg.msg_type == "error" {
                    eprintln!(
                        "[MAIN] Bridge error: {}",
                        msg.error.as_deref().unwrap_or("unknown")
                    );
                }
            }
            None => {
                consecutive_failures += 1;

                if !bridge.is_alive() || consecutive_failures > 5 {
                    eprintln!(
                        "[MAIN] Bridge disconnected (failures: {}). Restarting...",
                        consecutive_failures
                    );
                    thread::sleep(Duration::from_secs(2));

                    match SensorBridge::spawn(&bridge_path) {
                        Ok(new_bridge) => {
                            bridge = new_bridge;
                            consecutive_failures = 0;

                            // Wait for re-discovery (with short timeout)
                            if let Some(msg) =
                                bridge.read_message_timeout(Duration::from_secs(10))
                            {
                                if msg.msg_type == "discovery" {
                                    bridge.handle_discovery(&msg);
                                    let mut c = cache.lock().unwrap();
                                    c.sensors = bridge.get_sensors();
                                    c.diagnostics = bridge.get_diagnostics();
                                }
                            }
                        }
                        Err(e) => {
                            eprintln!("[MAIN] Bridge restart failed: {}", e);
                            thread::sleep(Duration::from_secs(5));
                        }
                    }
                }
            }
        }
    }
}

/// Fallback mode using only sysinfo (CPU usage/frequency, no temperatures).
fn run_sysinfo_fallback(cache: SharedCache, app_handle: tauri::AppHandle) {
    use sysinfo::System;

    eprintln!("[MAIN] Running in sysinfo-only fallback mode");

    let mut system = System::new_all();
    system.refresh_all();
    thread::sleep(Duration::from_millis(500));

    loop {
        system.refresh_cpu_all();

        let mut clock_speeds: HashMap<String, f64> = HashMap::new();
        let mut usage: HashMap<String, f64> = HashMap::new();
        let cpus = system.cpus();
        let mut total_usage = 0.0;
        let cpu_count = cpus.len() as f64;

        for (i, cpu) in cpus.iter().enumerate() {
            let core_id = format!("cpu-core-{}", i);
            let cpu_usage = cpu.cpu_usage() as f64;
            usage.insert(core_id.clone(), (cpu_usage * 10.0).round() / 10.0);
            total_usage += cpu_usage;
            let freq = cpu.frequency() as f64;
            clock_speeds.insert(core_id, freq);
        }

        if cpu_count > 0.0 {
            usage.insert(
                "cpu-total".to_string(),
                ((total_usage / cpu_count) * 10.0).round() / 10.0,
            );
        }

        let cpu_metrics = CpuMetrics {
            clock_speeds,
            usage,
            package_power: 0.0,
            power_available: false,
        };

        {
            let mut c = cache.lock().unwrap();
            c.cpu_metrics = cpu_metrics.clone();
        }

        let _ = app_handle.emit("cpu-metrics", &cpu_metrics);
        thread::sleep(Duration::from_millis(1000));
    }
}
