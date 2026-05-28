# ThermaWatch - Technical Design Document

## Overview

ThermaWatch is a desktop hardware temperature monitoring application built with **Tauri v2** (Rust backend) and **React + TypeScript** (frontend). The application provides real-time temperature monitoring with a premium, futuristic UI inspired by modern hardware monitoring tools (HWiNFO, NZXT CAM, MSI Afterburner).

### Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Desktop Framework | Tauri v2 | Lightweight native binaries, Rust backend for hardware access, WebView for UI |
| Frontend | React 18 + TypeScript | Component-based UI, strong typing, rich ecosystem |
| Charting | Recharts | React-native SVG charts, good real-time performance, lightweight |
| Sensor Access (Windows) | WMI via `windows` crate + LibreHardwareMonitor WMI bridge | Reliable temperature data on Windows |
| State Management | Zustand | Minimal boilerplate, excellent TypeScript support, performant |
| Styling | Tailwind CSS + CSS custom properties | Utility-first for glassmorphism effects, theming support |
| Settings Storage | JSON file via Tauri `app_data_dir` | Simple, human-readable, cross-platform path resolution |
| System Tray | Tauri built-in tray API | Native integration, no additional dependencies |

### Research Findings

- **Tauri IPC**: Tauri provides two IPC mechanisms — Commands (request/response) for fetching data, and Events (pub/sub) for streaming real-time sensor data from Rust to the frontend. Events are ideal for the temperature polling use case.
- **Windows Temperature Sensors**: On Windows, hardware temperature data requires either WMI queries (limited to some sensors) or integration with LibreHardwareMonitor's WMI interface. The `windows` crate provides safe Rust bindings for WMI. For broader sensor coverage, the `hw` crate or direct WMI queries to LibreHardwareMonitor's namespace are used.
- **Recharts Performance**: For real-time data at 0.5-2 second intervals with 30 minutes of history (~900-1800 data points per sensor), Recharts handles this well with proper memoization and data windowing.
- **System Tray**: Tauri v2 has built-in system tray support with icon management, tooltip updates, and context menus via the `tray-icon` module.

---

## Architecture

### High-Level Architecture Diagram

```mermaid
graph TB
    subgraph "Tauri Application"
        subgraph "Frontend (WebView)"
            UI[React UI Layer]
            SM[State Management<br/>Zustand]
            CE[Chart Engine<br/>Recharts]
            TH[Theme System<br/>Glassmorphism]
        end

        subgraph "Rust Backend"
            SR[Sensor Reader]
            AM[Alert Manager]
            SS[Settings Store]
            TI[Tray Integration]
            WM[Window Manager]
        end

        subgraph "IPC Layer"
            CMD[Tauri Commands<br/>Request/Response]
            EVT[Tauri Events<br/>Pub/Sub Streaming]
        end
    end

    subgraph "System"
        HW[Hardware Sensors<br/>WMI / LibreHWMonitor]
        OS[OS Notifications]
        FS[File System<br/>Settings JSON]
        ST[System Tray]
    end

    UI --> CMD
    CMD --> SR
    CMD --> SS
    CMD --> AM
    SR --> EVT
    EVT --> SM
    SM --> UI
    SM --> CE
    SR --> HW
    AM --> OS
    SS --> FS
    TI --> ST
    SR --> AM
    SR --> TI
```

### Data Flow

```mermaid
sequenceDiagram
    participant HW as Hardware Sensors
    participant SR as Sensor Reader (Rust)
    participant AM as Alert Manager (Rust)
    participant TI as Tray Icon (Rust)
    participant EVT as Tauri Event Bus
    participant FE as Frontend (React)

    Note over SR: Poll timer fires (every N seconds)
    SR->>HW: Query temperature sensors
    HW-->>SR: Raw sensor readings
    SR->>SR: Format readings (name, temp, timestamp, category)
    SR->>AM: Evaluate thresholds
    AM->>AM: Check warning/critical levels
    alt Threshold exceeded
        AM->>FE: Emit alert event
        AM->>OS: Trigger OS notification
    end
    SR->>TI: Update tooltip with highest temp
    alt Critical threshold exceeded
        SR->>TI: Switch to critical icon
    end
    SR->>EVT: Emit "sensor-readings" event
    EVT->>FE: Deliver readings payload
    FE->>FE: Update Zustand store
    FE->>FE: Re-render Dashboard + Charts
```

---

## Components and Interfaces

### Frontend Component Architecture

```mermaid
graph TB
    App[App.tsx]
    App --> Layout[AppLayout]
    Layout --> Sidebar[Sidebar Navigation]
    Layout --> Content[Content Area]

    Content --> Dashboard[DashboardView]
    Content --> Charts[ChartsView]
    Content --> Settings[SettingsView]
    Content --> MiniWidget[FloatingMiniWidget]

    Dashboard --> SensorGroup[SensorGroup]
    SensorGroup --> SensorCard[SensorCard]
    SensorCard --> TempIndicator[TemperatureIndicator]
    SensorCard --> StatusBadge[StatusBadge]

    Charts --> ChartPanel[ChartPanel]
    ChartPanel --> TimeSeriesChart[TimeSeriesChart]
    ChartPanel --> SensorSelector[SensorSelector]

    Settings --> ThresholdConfig[ThresholdConfig]
    Settings --> PollingConfig[PollingConfig]
    Settings --> NotificationConfig[NotificationConfig]

    MiniWidget --> CompactTemp[CompactTempDisplay]
```

### Frontend Components

| Component | Responsibility |
|-----------|---------------|
| `AppLayout` | Glassmorphism shell with sidebar navigation and content area |
| `Sidebar` | Navigation between Dashboard, Charts, Settings views |
| `DashboardView` | Grid of sensor cards grouped by type (CPU, GPU, Storage, Other) |
| `SensorCard` | Individual sensor display with temperature, status indicator, glassmorphism card |
| `TemperatureIndicator` | Color-coded temperature display (green/yellow/red) with animated transitions |
| `TimeSeriesChart` | Recharts-based real-time line chart with 30-minute rolling window |
| `SensorSelector` | Multi-select (up to 4) for choosing which sensors to chart |
| `ThresholdConfig` | Per-sensor warning/critical threshold editor with validation |
| `PollingConfig` | Polling interval slider (1-60 seconds) |
| `NotificationConfig` | Toggle notifications, set cooldown period |
| `FloatingMiniWidget` | Always-on-top compact temperature display |

### Rust Backend Modules

| Module | Responsibility |
|--------|---------------|
| `sensor_reader` | Hardware sensor discovery, polling, categorization |
| `alert_manager` | Threshold evaluation, alert state machine, notification dispatch |
| `settings_store` | JSON persistence, validation, default initialization |
| `tray_manager` | System tray icon, tooltip, context menu, critical state icon |
| `window_manager` | Main window and mini-widget window lifecycle |

### Tauri Command Interface

```typescript
// Commands (Frontend → Backend, request/response)
interface TauriCommands {
  // Sensor operations
  get_sensors(): Promise<SensorInfo[]>;
  get_current_readings(): Promise<SensorReading[]>;

  // Settings operations
  get_settings(): Promise<AppSettings>;
  update_settings(settings: Partial<AppSettings>): Promise<void>;
  reset_settings(): Promise<void>;

  // Alert operations
  get_alert_states(): Promise<AlertState[]>;
  set_threshold(sensorId: string, warning: number, critical: number): Promise<void>;

  // Window operations
  show_mini_widget(): Promise<void>;
  hide_mini_widget(): Promise<void>;
  toggle_main_window(): Promise<void>;
}

// Events (Backend → Frontend, streaming)
interface TauriEvents {
  "sensor-readings": SensorReading[];
  "alert-triggered": AlertEvent;
  "alert-cleared": AlertEvent;
  "sensor-status-changed": SensorStatusEvent;
  "settings-loaded": AppSettings;
}
```

### Rust Trait Definitions

```rust
/// Core trait for reading hardware sensors
pub trait SensorProvider: Send + Sync {
    fn discover_sensors(&mut self) -> Result<Vec<SensorInfo>, SensorError>;
    fn read_temperatures(&self) -> Result<Vec<SensorReading>, SensorError>;
}

/// Alert evaluation interface
pub trait AlertEvaluator: Send + Sync {
    fn evaluate(&mut self, reading: &SensorReading, thresholds: &Thresholds) -> Option<AlertEvent>;
    fn get_state(&self, sensor_id: &str) -> AlertLevel;
    fn clear_alert(&mut self, sensor_id: &str);
}

/// Settings persistence interface
pub trait SettingsPersistence: Send + Sync {
    fn load(&self) -> Result<AppSettings, SettingsError>;
    fn save(&self, settings: &AppSettings) -> Result<(), SettingsError>;
    fn get_path(&self) -> PathBuf;
}
```

---

## Data Models

### Core Data Structures

```typescript
// Frontend TypeScript types

interface SensorInfo {
  id: string;
  name: string;
  category: SensorCategory;
  status: SensorStatus;
}

type SensorCategory = "CPU" | "GPU" | "Storage" | "Other";
type SensorStatus = "active" | "offline";

interface SensorReading {
  sensorId: string;
  temperature: number;  // Celsius, 1 decimal place
  timestamp: number;    // Unix timestamp in milliseconds
}

interface Thresholds {
  warning: number;   // 0-150°C, must be < critical
  critical: number;  // 0-150°C, must be > warning
}

type AlertLevel = "normal" | "warning" | "critical";

interface AlertEvent {
  sensorId: string;
  sensorName: string;
  level: AlertLevel;
  temperature: number;
  threshold: number;
  timestamp: number;
}

interface AlertState {
  sensorId: string;
  level: AlertLevel;
  since: number | null;  // timestamp when alert started, null if normal
}

interface AppSettings {
  pollingInterval: number;        // seconds (1-60)
  thresholds: Record<string, Thresholds>;  // per-sensor overrides
  defaultThresholds: Thresholds;  // { warning: 75, critical: 90 }
  notifications: NotificationSettings;
  miniWidget: MiniWidgetSettings;
}

interface NotificationSettings {
  enabled: boolean;
  cooldownSeconds: number;  // minimum 60
}

interface MiniWidgetSettings {
  enabled: boolean;
  position: { x: number; y: number };
  opacity: number;  // 0.5 - 1.0
}
```

### Rust Data Structures

```rust
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorInfo {
    pub id: String,
    pub name: String,
    pub category: SensorCategory,
    pub status: SensorStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum SensorCategory {
    CPU,
    GPU,
    Storage,
    Other,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum SensorStatus {
    Active,
    Offline,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorReading {
    pub sensor_id: String,
    pub temperature: f64,  // Celsius, rounded to 1 decimal
    pub timestamp: u64,    // Unix timestamp ms
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Thresholds {
    pub warning: f64,   // 0.0..=150.0
    pub critical: f64,  // 0.0..=150.0, must be > warning
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum AlertLevel {
    Normal,
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertEvent {
    pub sensor_id: String,
    pub sensor_name: String,
    pub level: AlertLevel,
    pub temperature: f64,
    pub threshold: f64,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub polling_interval: u32,  // seconds, 1..=60
    pub thresholds: HashMap<String, Thresholds>,
    pub default_thresholds: Thresholds,
    pub notifications: NotificationSettings,
    pub mini_widget: MiniWidgetSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationSettings {
    pub enabled: bool,
    pub cooldown_seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MiniWidgetSettings {
    pub enabled: bool,
    pub position: (f64, f64),
    pub opacity: f64,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            polling_interval: 2,
            thresholds: HashMap::new(),
            default_thresholds: Thresholds { warning: 75.0, critical: 90.0 },
            notifications: NotificationSettings { enabled: true, cooldown_seconds: 60 },
            mini_widget: MiniWidgetSettings { enabled: false, position: (0.0, 0.0), opacity: 0.85 },
        }
    }
}
```

### Settings File Schema

Settings are stored at `{app_data_dir}/thermawatch/settings.json`:

```json
{
  "polling_interval": 2,
  "thresholds": {
    "cpu-core-0": { "warning": 80.0, "critical": 95.0 },
    "gpu-0": { "warning": 75.0, "critical": 90.0 }
  },
  "default_thresholds": { "warning": 75.0, "critical": 90.0 },
  "notifications": { "enabled": true, "cooldown_seconds": 60 },
  "mini_widget": { "enabled": false, "position": [100.0, 100.0], "opacity": 0.85 }
}
```

### Temperature History Buffer

In-memory ring buffer on the frontend (Zustand store):

```typescript
interface TemperatureHistory {
  // Map of sensorId → circular buffer of readings
  // Retains last 30 minutes of data per sensor
  // At 2-second polling: 900 entries per sensor max
  data: Map<string, SensorReading[]>;
  maxEntries: number;  // calculated from 30min / pollingInterval
}
```


---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Temperature Rounding Precision

*For any* raw floating-point temperature value, the Sensor_Reader's formatting function SHALL produce a value that, when represented as a string, has exactly one digit after the decimal point, and the numeric value differs from the input by no more than 0.05.

**Validates: Requirements 2.3**

### Property 2: Sensor Categorization Completeness

*For any* discovered sensor with a name/identifier string, the categorization function SHALL assign exactly one category from {CPU, GPU, Storage, Other}, and sensors whose names contain known CPU patterns (e.g., "Core", "CPU", "Package") SHALL be categorized as CPU, GPU patterns as GPU, and storage patterns as Storage.

**Validates: Requirements 2.5**

### Property 3: Sensor Grouping Correctness

*For any* set of sensor readings with assigned categories, the grouping function SHALL produce groups where every sensor in a group has the matching category, no sensor appears in more than one group, all sensors appear in exactly one group, and groups with zero sensors are excluded from the output.

**Validates: Requirements 3.3**

### Property 4: Temperature Color Indicator

*For any* temperature value `t` and valid thresholds (warning `w`, critical `c` where `w < c`), the color indicator function SHALL return "green" when `t < w`, "yellow" when `w <= t < c`, and "red" when `t >= c`.

**Validates: Requirements 3.4**

### Property 5: Threshold Validation

*For any* pair of numeric values (warning, critical), the threshold validation function SHALL accept the pair if and only if `0 <= warning < critical <= 150`, and SHALL reject all other combinations.

**Validates: Requirements 5.1**

### Property 6: Alert Level Determination

*For any* sensor reading with temperature `t` and valid thresholds (warning `w`, critical `c`), the alert evaluation function SHALL return "normal" when `t < w`, "warning" when `w <= t < c`, and "critical" when `t >= c`.

**Validates: Requirements 5.2, 5.3**

### Property 7: Alert State Machine Transitions

*For any* sequence of temperature readings for a sensor with fixed thresholds, the alert state machine SHALL transition correctly: from Normal to Warning when temperature rises to/above warning, from Warning to Critical when temperature rises to/above critical, from Critical to Warning when temperature drops below critical but remains at/above warning, from Warning to Normal when temperature drops below warning, and from any cleared state back to the appropriate alert level when thresholds are exceeded again.

**Validates: Requirements 5.5, 5.6, 5.7**

### Property 8: Notification Cooldown Suppression

*For any* sequence of alert events for the same sensor and threshold level, if two consecutive events have timestamps less than `cooldown_seconds` apart, the second notification SHALL be suppressed. If the timestamps are at least `cooldown_seconds` apart, the second notification SHALL be delivered.

**Validates: Requirements 6.3**

### Property 9: Settings Serialization Round-Trip

*For any* valid `AppSettings` object, serializing to JSON and then deserializing SHALL produce an object equal to the original.

**Validates: Requirements 7.1**

### Property 10: Corrupted Settings Recovery

*For any* byte sequence that is not valid JSON (or valid JSON that does not conform to the AppSettings schema), the Settings_Store load function SHALL return the default settings without error.

**Validates: Requirements 7.4**

### Property 11: Settings Range Validation

*For any* numeric setting value, the validation function SHALL accept values within the permitted range (polling interval: 1-60, thresholds: 0-150, cooldown: >= 60) and SHALL reject values outside those ranges.

**Validates: Requirements 7.6, 2.2**

### Property 12: Highest Temperature Selection

*For any* non-empty set of sensor readings, the tray tooltip function SHALL select the reading with the maximum temperature value, and the displayed value SHALL equal that maximum.

**Validates: Requirements 8.4**

---

## Error Handling

### Error Categories and Strategies

| Error Category | Source | Strategy | User Impact |
|---------------|--------|----------|-------------|
| Sensor Discovery Failure | No sensors found on system | Display "no sensors" message, retry on next poll | Informational message |
| Sensor Read Timeout | Individual sensor unresponsive | Mark sensor offline, continue polling others | Offline indicator on card |
| Sensor Read Error | Hardware/driver error | Log error, mark offline, retry next cycle | Offline indicator |
| Settings File Missing | First launch or deleted | Initialize with defaults, notify user | Info toast |
| Settings File Corrupted | Invalid JSON | Initialize with defaults, notify user | Warning toast |
| Settings Write Failure | Disk full, permissions | Retain in-memory settings, notify user | Error toast |
| Notification Permission Denied | OS blocks notifications | Log failure, show in-app indicator | In-app alert badge |
| Notification Service Unavailable | OS service down | Log failure, show in-app indicator | In-app alert badge |
| Threshold Validation Error | Invalid user input | Reject change, show valid range | Inline validation message |
| Tray Icon Failure | OS tray unavailable | Log error, continue without tray | App runs without tray |

### Error Handling Patterns

```rust
/// Sensor errors - non-fatal, per-sensor isolation
#[derive(Debug, thiserror::Error)]
pub enum SensorError {
    #[error("Sensor {sensor_id} timed out after {timeout_ms}ms")]
    Timeout { sensor_id: String, timeout_ms: u64 },

    #[error("Sensor {sensor_id} read failed: {reason}")]
    ReadFailed { sensor_id: String, reason: String },

    #[error("No sensors discovered on this system")]
    NoSensorsFound,

    #[error("WMI query failed: {0}")]
    WmiError(String),
}

/// Settings errors - recoverable with defaults
#[derive(Debug, thiserror::Error)]
pub enum SettingsError {
    #[error("Settings file not found at {path}")]
    NotFound { path: String },

    #[error("Settings file corrupted: {reason}")]
    Corrupted { reason: String },

    #[error("Failed to write settings: {reason}")]
    WriteFailed { reason: String },

    #[error("Validation failed for {field}: {reason}")]
    ValidationFailed { field: String, reason: String },
}
```

### Frontend Error Boundaries

- Each major view (Dashboard, Charts, Settings) wrapped in React Error Boundary
- Toast notification system for transient errors
- Inline validation messages for settings input errors
- Graceful degradation: if charts fail, dashboard still works; if one sensor fails, others continue

---

## Testing Strategy

### Dual Testing Approach

ThermaWatch uses both unit/example tests and property-based tests for comprehensive coverage.

### Property-Based Testing

**Library**: `fast-check` (TypeScript) for frontend logic, `proptest` (Rust) for backend logic

**Configuration**:
- Minimum 100 iterations per property test
- Each test tagged with: `Feature: therma-watch, Property {N}: {description}`

**Frontend Properties (fast-check)**:
- Property 3: Sensor grouping correctness
- Property 4: Temperature color indicator
- Property 12: Highest temperature selection

**Backend Properties (proptest)**:
- Property 1: Temperature rounding precision
- Property 2: Sensor categorization completeness
- Property 5: Threshold validation
- Property 6: Alert level determination
- Property 7: Alert state machine transitions
- Property 8: Notification cooldown suppression
- Property 9: Settings serialization round-trip
- Property 10: Corrupted settings recovery
- Property 11: Settings range validation

### Unit/Example Tests

**Frontend (Vitest + React Testing Library)**:
- Dashboard renders loading state before first reading (3.6)
- Offline sensor displays offline indicator (3.5)
- Chart limits to 4 simultaneous sensors (4.1)
- Chart shows empty state message when no history (4.6)
- Settings form rejects invalid input with error message (7.6)
- Notification toggle suppresses all notifications (6.4)

**Backend (Rust #[test])**:
- Sensor marked offline after timeout (2.4)
- No-sensors-found triggers notification and retry (2.6)
- Offline sensor restored on successful read (2.7)
- Default thresholds applied for unconfigured sensors (5.4)
- Settings write failure preserves in-memory state (7.7)
- Tray icon changes to critical state (8.5)
- Tray icon reverts when no critical alerts (8.6)

### Integration Tests

- Full sensor discovery and reading cycle on real hardware
- Settings file persistence across app restart
- System tray icon lifecycle (create, update tooltip, change icon, context menu)
- OS notification delivery (manual verification)
- Window management (close to tray, restore from tray)

### Test Organization

```
src/
├── tests/                    # Frontend tests
│   ├── properties/           # Property-based tests (fast-check)
│   │   ├── color-indicator.property.test.ts
│   │   ├── sensor-grouping.property.test.ts
│   │   └── highest-temp.property.test.ts
│   ├── unit/                 # Unit/example tests
│   │   ├── dashboard.test.tsx
│   │   ├── chart-panel.test.tsx
│   │   └── settings-form.test.tsx
│   └── integration/          # Integration tests
│       └── tauri-commands.test.ts
src-tauri/
├── src/
│   ├── tests/                # Rust tests (inline mod tests + integration)
│   │   ├── sensor_reader_test.rs
│   │   ├── alert_manager_test.rs
│   │   └── settings_store_test.rs
│   └── properties/           # Property-based tests (proptest)
│       ├── temperature_rounding.rs
│       ├── categorization.rs
│       ├── threshold_validation.rs
│       ├── alert_evaluation.rs
│       ├── alert_state_machine.rs
│       ├── notification_cooldown.rs
│       ├── settings_roundtrip.rs
│       ├── settings_recovery.rs
│       └── settings_validation.rs
```

---

## UI/UX Design

### Design Language: Futuristic Glassmorphism

The UI follows a premium hardware monitoring aesthetic with:
- **Dark base**: Deep navy/charcoal background (#0a0e1a to #1a1f36)
- **Glassmorphism cards**: Semi-transparent panels with backdrop blur, subtle borders
- **Accent colors**: Cyan (#00d4ff) for primary, neon green (#00ff88) for safe, amber (#ffaa00) for warning, red (#ff3366) for critical
- **Typography**: Inter or JetBrains Mono for a technical, modern feel
- **Animations**: Subtle glow effects on temperature changes, smooth transitions

### Layout Structure

```
┌─────────────────────────────────────────────────────────┐
│  ThermaWatch                              ─  □  ✕       │
├────────┬────────────────────────────────────────────────┤
│        │                                                │
│  ◉ ──  │   ┌─────────┐  ┌─────────┐  ┌─────────┐     │
│  Dashboard  │  CPU #1  │  │  CPU #2  │  │  GPU    │     │
│        │   │  62.3°C  │  │  58.7°C  │  │  71.2°C │     │
│  ◉ ──  │   │  ●green  │  │  ●green  │  │  ●green │     │
│  Charts │   └─────────┘  └─────────┘  └─────────┘     │
│        │                                                │
│  ◉ ──  │   ┌─────────┐  ┌─────────┐                   │
│  Settings   │  SSD #1  │  │  NVMe   │                   │
│        │   │  45.1°C  │  │  52.8°C  │                   │
│        │   │  ●green  │  │  ●green  │                   │
│        │   └─────────┘  └─────────┘                    │
│        │                                                │
│        │   ┌────────────────────────────────────────┐  │
│        │   │  Temperature History (30 min)           │  │
│        │   │  110°C ┤                                │  │
│        │   │   75°C ┤─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  │  │
│        │   │   40°C ┤      ╱──╲    ╱╲               │  │
│        │   │    0°C ┤─────╱────╲──╱──╲──────────    │  │
│        │   │        └──────────────────────────→     │  │
│        │   └────────────────────────────────────────┘  │
└────────┴────────────────────────────────────────────────┘
```

### Sensor Card Design

```
┌─────────────────────────────┐
│  ┌──┐                       │
│  │🔥│  CPU Core #1          │  ← Glassmorphism card
│  └──┘                       │     background: rgba(255,255,255,0.05)
│                             │     backdrop-filter: blur(10px)
│      62.3°C                 │     border: 1px solid rgba(255,255,255,0.1)
│                             │
│  ● Normal    12:34:56       │  ← Status dot + timestamp
│  ▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░  │  ← Temperature bar (0-110 scale)
└─────────────────────────────┘
```

### Floating Mini Widget

```
┌──────────────────────┐
│  🌡 CPU: 62.3°C      │  ← Always-on-top, draggable
│  🎮 GPU: 71.2°C      │     Semi-transparent (configurable opacity)
│  💾 SSD: 45.1°C      │     Compact, borderless window
└──────────────────────┘
```

### CSS Theme Variables

```css
:root {
  /* Base colors */
  --bg-primary: #0a0e1a;
  --bg-secondary: #1a1f36;
  --bg-card: rgba(255, 255, 255, 0.05);
  --border-card: rgba(255, 255, 255, 0.1);

  /* Accent colors */
  --accent-primary: #00d4ff;
  --accent-safe: #00ff88;
  --accent-warning: #ffaa00;
  --accent-critical: #ff3366;

  /* Glassmorphism */
  --glass-blur: 10px;
  --glass-bg: rgba(255, 255, 255, 0.05);
  --glass-border: rgba(255, 255, 255, 0.1);
  --glass-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);

  /* Typography */
  --font-primary: 'Inter', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;

  /* Spacing */
  --sidebar-width: 64px;
  --card-gap: 16px;
  --card-radius: 12px;
}
```

### System Tray Behavior

- **Normal state**: Standard app icon in tray
- **Critical state**: Red-tinted icon variant
- **Tooltip**: Shows highest temperature sensor name and value, updated on each poll
- **Left-click**: Toggle main window visibility
- **Right-click**: Context menu → "Open ThermaWatch" | "Show Mini Widget" | separator | "Quit"

### Responsive Dashboard Sections

The dashboard adapts to window size:
- **Wide (>1200px)**: 4 cards per row, chart below
- **Medium (800-1200px)**: 3 cards per row, chart below
- **Narrow (<800px)**: 2 cards per row, chart in separate tab
- Sensor groups collapse/expand with smooth animations

