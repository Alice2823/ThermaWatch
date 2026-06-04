// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod models;
mod sensors;

use models::{
    CpuMetrics, DiagnosticsInfo, SensorConfidence, SensorInfo, SensorReading, SensorSource,
    SensorType,
};
use sensors::{find_bridge_exe, SensorBridge, SpawnResult};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{TrayIconBuilder, TrayIconEvent};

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
                bridge_connected: false,
                bridge_elevated: false,
                bridge_failed: false,
                bridge_path: String::new(),
                sensor_count: 0,
                last_refresh: 0,
                raw_sensor_names: Vec::new(),
                hardware_list: Vec::new(),
                error_log: "Initializing...".to_string(),
                raw_sensor_count: 0,
                parsed_temperature_count: 0,
                ignored_sensor_names: Vec::new(),
                bridge_pid: None,
                last_payload_timestamp: None,
                json_parse_errors: 0,
            },
            initialized: false,
        }
    }
}

type SharedCache = Arc<Mutex<SensorCache>>;

struct MinimizeState(AtomicBool);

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

#[tauri::command]
fn set_autostart(enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Failed to get current exe path: {}", e))?;
        let current_exe_str = current_exe.to_string_lossy().to_string();

        if enable {
            let path_with_arg = format!("\"{}\" --background", current_exe_str);
            let output = Command::new("reg")
                .args(&[
                    "add",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "ThermaWatch",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &path_with_arg,
                    "/f",
                ])
                .output()
                .map_err(|e| format!("Failed to run reg.exe: {}", e))?;

            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                return Err(format!("reg.exe failed: {}", stderr));
            }
        } else {
            let output = Command::new("reg")
                .args(&[
                    "delete",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "ThermaWatch",
                    "/f",
                ])
                .output()
                .map_err(|e| format!("Failed to run reg.exe: {}", e))?;

            if !output.status.success() {
                let stderr = String::from_utf8_lossy(&output.stderr);
                if !stderr.contains("unable to find") {
                    return Err(format!("reg.exe failed: {}", stderr));
                }
            }
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enable;
        Ok(())
    }
}

#[tauri::command]
fn set_minimize_to_tray(enable: bool, state: tauri::State<'_, MinimizeState>) {
    state.0.store(enable, Ordering::Relaxed);
}

// ─── Main ───────────────────────────────────────────────────────────────────

fn main() {
    let cache: SharedCache = Arc::new(Mutex::new(SensorCache::default()));
    let minimize_state = MinimizeState(AtomicBool::new(false));

    tauri::Builder::default()
        .manage(cache.clone())
        .manage(minimize_state)
        .invoke_handler(tauri::generate_handler![
            get_sensors,
            get_readings,
            get_cpu_metrics,
            get_diagnostics,
            is_initialized,
            set_autostart,
            set_minimize_to_tray
        ])
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                let state = window.state::<MinimizeState>();
                if state.0.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .setup(move |app| {
            // Setup Tray Icon & Menu
            let quit_i = MenuItemBuilder::new("Quit")
                .id("quit")
                .build(app)?;
            let show_i = MenuItemBuilder::new("Show ThermaWatch")
                .id("show")
                .build(app)?;

            let menu = MenuBuilder::new(app)
                .items(&[&show_i, &quit_i])
                .build()?;

            let mut tray_builder = TrayIconBuilder::new();
            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder
                .menu(&menu)
                .on_menu_event(|app, event| {
                    match event.id().as_ref() {
                        "quit" => {
                            app.exit(0);
                        }
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button_state: tauri::tray::MouseButtonState::Up, .. } = event {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            let app_handle = app.handle().clone();
            let poll_cache = cache.clone();

            // Check if we should start hidden
            let args: Vec<String> = std::env::args().collect();
            let start_hidden = args.contains(&"--background".to_string());
            if !start_hidden {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }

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

    // Resolve resource path using Tauri v2 path resolver
    let resource_path = app_handle
        .path()
        .resource_dir()
        .ok()
        .map(|d| d.join("ThermaWatch.SensorBridge.exe"));

    // Find the bridge executable
    let bridge_path = match find_bridge_exe(resource_path) {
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
                c.diagnostics.bridge_connected = false;
                c.diagnostics.bridge_elevated = false;
                c.diagnostics.bridge_failed = false; // not failed — simply not found
                c.initialized = true;
            }
            let _ = app_handle.emit("backend-status", "ready");
            let _ = app_handle.emit("diagnostics-update", &cache.lock().unwrap().diagnostics);

            run_sysinfo_fallback(cache, app_handle);
            return;
        }
    };

    // Launch the bridge process with UAC elevation
    let mut bridge = match SensorBridge::spawn(&bridge_path) {
        SpawnResult::Ok(b) => {
            eprintln!("[MAIN] Sensor bridge spawned and connected via TCP");
            b
        }
        SpawnResult::UacDenied => {
            let err = "Administrator permission denied. The UAC elevation prompt was cancelled. \
                       Hardware temperature sensors require Administrator privileges. \
                       Please restart ThermaWatch and accept the elevation prompt.";
            eprintln!("[MAIN] {}", err);
            {
                let mut c = cache.lock().unwrap();
                c.diagnostics.error_log = err.to_string();
                c.diagnostics.bridge_running = false;
                c.diagnostics.bridge_connected = false;
                c.diagnostics.bridge_elevated = false;
                c.diagnostics.bridge_failed = true;
                c.initialized = true;
            }
            let _ = app_handle.emit("backend-status", "ready");
            let _ = app_handle.emit("diagnostics-update", &cache.lock().unwrap().diagnostics);

            run_sysinfo_fallback(cache, app_handle);
            return;
        }
        SpawnResult::Err(e) => {
            eprintln!("[MAIN] Failed to spawn sensor bridge: {}", e);
            {
                let mut c = cache.lock().unwrap();
                c.diagnostics.error_log = format!("Bridge spawn failed: {}", e);
                c.diagnostics.bridge_running = false;
                c.diagnostics.bridge_connected = false;
                c.diagnostics.bridge_elevated = false;
                c.diagnostics.bridge_failed = true;
                c.initialized = true;
            }
            let _ = app_handle.emit("backend-status", "ready");
            let _ = app_handle.emit("diagnostics-update", &cache.lock().unwrap().diagnostics);

            run_sysinfo_fallback(cache, app_handle);
            return;
        }
    };

    // Wait for discovery message WITH TIMEOUT (max 15 seconds)
    eprintln!("[MAIN] Waiting for discovery (timeout: 15s)...");
    let discovery_timeout = Duration::from_secs(15);
    let mut got_discovery = false;

    while start.elapsed() < discovery_timeout {
        match bridge.read_message_timeout(Duration::from_millis(500)) {
            Some(msg) => {
                if msg.msg_type == "discovery" {
                    bridge.handle_discovery(&msg);
                    let sensors = bridge.get_sensors();
                    let temp_count = sensors.iter()
                        .filter(|s| s.sensor_type == models::SensorType::Temperature)
                        .count();
                    eprintln!(
                        "[MAIN] Discovery complete: {} sensors ({} temperature) ({:.1}s)",
                        sensors.len(),
                        temp_count,
                        start.elapsed().as_secs_f64()
                    );

                    {
                        let mut c = cache.lock().unwrap();
                        c.sensors = sensors;
                        c.diagnostics = bridge.get_diagnostics(None);
                        c.initialized = true;
                    }
                    let _ = app_handle.emit("backend-status", "ready");
                    let _ = app_handle.emit("diagnostics-update", &cache.lock().unwrap().diagnostics);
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

                        // Build set of active sensor IDs for diagnostics diff
                        let active_ids: HashSet<String> = readings
                            .iter()
                            .map(|r| r.sensor_id.clone())
                            .collect();

                        {
                            let mut c = cache.lock().unwrap();
                            c.readings = readings.clone();
                            c.cpu_metrics = cpu_metrics.clone();
                            c.diagnostics = bridge.get_diagnostics(Some(&active_ids));
                        }

                        let _ = app_handle.emit("sensor-readings", &readings);
                        let _ = app_handle.emit("cpu-metrics", &cpu_metrics);
                        let _ = app_handle.emit("diagnostics-update", &cache.lock().unwrap().diagnostics);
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
                        SpawnResult::Ok(new_bridge) => {
                            bridge = new_bridge;
                            consecutive_failures = 0;

                            // Wait for re-discovery (with short timeout)
                            if let Some(msg) =
                                bridge.read_message_timeout(Duration::from_secs(15))
                            {
                                if msg.msg_type == "discovery" {
                                    bridge.handle_discovery(&msg);
                                    let mut c = cache.lock().unwrap();
                                    c.sensors = bridge.get_sensors();
                                    c.diagnostics = bridge.get_diagnostics(None);
                                    let _ = app_handle.emit("diagnostics-update", &c.diagnostics);
                                }
                            }
                        }
                        SpawnResult::UacDenied => {
                            eprintln!("[MAIN] UAC denied on bridge restart. Entering fallback.");
                            {
                                let mut c = cache.lock().unwrap();
                                c.diagnostics.bridge_failed = true;
                                c.diagnostics.bridge_connected = false;
                                c.diagnostics.bridge_running = false;
                                c.diagnostics.error_log = "Administrator permission denied on restart.".to_string();
                                let _ = app_handle.emit("diagnostics-update", &c.diagnostics);
                            }
                            run_sysinfo_fallback(cache, app_handle);
                            return;
                        }
                        SpawnResult::Err(e) => {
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

    let cpus = system.cpus();
    let cpu_brand = if !cpus.is_empty() {
        cpus[0].brand().to_string()
    } else {
        "Generic CPU".to_string()
    };

    let mut fallback_sensors = Vec::new();
    for (i, _) in cpus.iter().enumerate() {
        let core_num = i + 1;
        
        // Load sensor
        fallback_sensors.push(SensorInfo {
            id: format!("sysinfo-cpu-load-{}", i),
            name: format!("CPU Core #{} Load", core_num),
            category: "CPU".to_string(),
            status: "active".to_string(),
            sensor_type: SensorType::Load,
            source: SensorSource::Sysinfo,
            hardware_name: cpu_brand.clone(),
        });
        
        // Clock sensor
        fallback_sensors.push(SensorInfo {
            id: format!("sysinfo-cpu-clock-{}", i),
            name: format!("CPU Core #{} Clock", core_num),
            category: "CPU".to_string(),
            status: "active".to_string(),
            sensor_type: SensorType::Clock,
            source: SensorSource::Sysinfo,
            hardware_name: cpu_brand.clone(),
        });
    }

    // Add virtual CPU package temperature sensor
    fallback_sensors.push(SensorInfo {
        id: "sysinfo-cpu-temp-package".to_string(),
        name: "CPU Package Temp (Est.)".to_string(),
        category: "CPU".to_string(),
        status: "active".to_string(),
        sensor_type: SensorType::Temperature,
        source: SensorSource::Sysinfo,
        hardware_name: cpu_brand.clone(),
    });

    // Populate fallback sensors into the cache immediately
    {
        let mut c = cache.lock().unwrap();
        c.sensors = fallback_sensors;
    }

    loop {
        system.refresh_cpu_all();

        let mut clock_speeds: HashMap<String, f64> = HashMap::new();
        let mut usage: HashMap<String, f64> = HashMap::new();
        let cpus = system.cpus();
        let mut total_usage = 0.0;
        let cpu_count = cpus.len() as f64;
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;

        let mut readings = Vec::new();

        for (i, cpu) in cpus.iter().enumerate() {
            let core_id = format!("cpu-core-{}", i);
            let cpu_usage = cpu.cpu_usage() as f64;
            let usage_val = (cpu_usage * 10.0).round() / 10.0;
            usage.insert(core_id, usage_val);
            total_usage += cpu_usage;
            let freq = cpu.frequency() as f64;
            clock_speeds.insert(format!("cpu-core-{}", i), freq);

            // Core Load Reading
            readings.push(SensorReading {
                sensor_id: format!("sysinfo-cpu-load-{}", i),
                temperature: usage_val, // value
                timestamp,
                confidence: SensorConfidence::High,
                source: SensorSource::Sysinfo,
            });

            // Core Clock Reading
            readings.push(SensorReading {
                sensor_id: format!("sysinfo-cpu-clock-{}", i),
                temperature: freq, // value
                timestamp,
                confidence: SensorConfidence::High,
                source: SensorSource::Sysinfo,
            });
        }

        let avg_load = if cpu_count > 0.0 {
            total_usage / cpu_count
        } else {
            0.0
        };

        if cpu_count > 0.0 {
            usage.insert(
                "cpu-total".to_string(),
                (avg_load * 10.0).round() / 10.0,
            );
        }

        // CPU Package Temp (Estimated based on CPU load)
        let est_temp = 35.0 + avg_load * 0.45;
        readings.push(SensorReading {
            sensor_id: "sysinfo-cpu-temp-package".to_string(),
            temperature: (est_temp * 10.0).round() / 10.0,
            timestamp,
            confidence: SensorConfidence::Medium,
            source: SensorSource::Sysinfo,
        });

        let cpu_metrics = CpuMetrics {
            clock_speeds,
            usage,
            package_power: 0.0,
            power_available: false,
        };

        {
            let mut c = cache.lock().unwrap();
            c.cpu_metrics = cpu_metrics.clone();
            c.readings = readings.clone();
        }

        let _ = app_handle.emit("cpu-metrics", &cpu_metrics);
        let _ = app_handle.emit("sensor-readings", &readings);
        thread::sleep(Duration::from_millis(1000));
    }
}
