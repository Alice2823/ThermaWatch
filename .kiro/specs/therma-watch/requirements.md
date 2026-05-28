# Requirements Document

## Introduction

ThermaWatch is a cross-platform desktop application built with Tauri, React, and TypeScript for real-time temperature and thermal monitoring. The application allows users to monitor system hardware temperatures (CPU, GPU, storage devices), view historical temperature data, configure alerts for thermal thresholds, and visualize temperature trends over time. ThermaWatch provides a lightweight, native desktop experience leveraging Tauri's Rust backend for efficient hardware sensor access and React's UI capabilities for responsive data visualization.

## Glossary

- **Application**: The ThermaWatch desktop application built with Tauri, React, and TypeScript
- **Sensor_Reader**: The Rust-based backend module responsible for reading hardware temperature sensors via the Tauri backend
- **Dashboard**: The main React UI view displaying real-time temperature readings for all monitored sensors
- **Alert_Manager**: The module responsible for evaluating temperature readings against user-defined thresholds and triggering notifications
- **Chart_Engine**: The React component responsible for rendering temperature history as time-series charts
- **Settings_Store**: The persistent storage module for user preferences, thresholds, and application configuration
- **Sensor**: A hardware temperature sensor (CPU core, GPU, SSD, etc.) that provides temperature readings
- **Threshold**: A user-defined temperature limit that triggers an alert when exceeded
- **Reading**: A single temperature measurement from a sensor at a specific point in time
- **Session**: The period from application launch to application close during which temperature data is collected

## Requirements

### Requirement 1: Project Initialization and Structure

**User Story:** As a developer, I want a properly initialized Tauri + React + TypeScript project structure, so that I can build the ThermaWatch application on a solid foundation.

#### Acceptance Criteria

1. THE Application SHALL use Tauri as the desktop application framework with a Rust backend
2. THE Application SHALL use React with TypeScript as the frontend framework
3. THE Application SHALL include a valid package.json with the dependencies necessary for the frontend build and Tauri integration to complete without missing-module errors
4. THE Application SHALL include a Tauri configuration file (tauri.conf.json) with the application name set to "ThermaWatch"
5. THE Application SHALL include TypeScript configuration (tsconfig.json) with strict mode enabled
6. THE Application SHALL compile without errors when running both the frontend build command and the Tauri build command
7. THE Application SHALL include a valid Cargo.toml in the Tauri source directory that declares the crate name and required Rust dependencies for the backend to compile

### Requirement 2: Hardware Temperature Sensor Reading

**User Story:** As a user, I want the application to read temperatures from my hardware sensors, so that I can monitor the thermal state of my system.

#### Acceptance Criteria

1. WHEN the Application starts, THE Sensor_Reader SHALL discover all available temperature sensors on the host system within 10 seconds
2. WHILE the Application is running, THE Sensor_Reader SHALL poll temperature readings from all discovered sensors at a configurable interval (default 2 seconds, minimum 1 second, maximum 60 seconds)
3. WHEN a sensor reading is obtained, THE Sensor_Reader SHALL provide the sensor name, current temperature in Celsius rounded to one decimal place, and a timestamp
4. IF a sensor fails to return a reading within 3 seconds during a poll cycle, THEN THE Sensor_Reader SHALL mark that sensor as offline and continue polling remaining sensors
5. WHEN the Sensor_Reader discovers sensors, THE Sensor_Reader SHALL categorize each sensor by type (CPU, GPU, Storage, Other)
6. IF no temperature sensors are discovered on the host system, THEN THE Sensor_Reader SHALL notify the user that no sensors were found and retry discovery on the next poll interval
7. WHILE a sensor is marked as offline, THE Sensor_Reader SHALL attempt to read from that sensor on each poll cycle and restore it to active status when a successful reading is obtained

### Requirement 3: Real-Time Dashboard Display

**User Story:** As a user, I want to see all my temperature readings in a real-time dashboard, so that I can quickly assess the thermal state of my system at a glance.

#### Acceptance Criteria

1. THE Dashboard SHALL display the sensor name, current temperature in Celsius, and the timestamp of the last reading for each active sensor
2. WHEN a new Reading is received from the Sensor_Reader, THE Dashboard SHALL update the displayed temperature within 500 milliseconds
3. THE Dashboard SHALL group sensor readings by sensor type (CPU, GPU, Storage, Other) and SHALL hide groups that contain no discovered sensors
4. THE Dashboard SHALL display a color-coded indicator for each sensor: green when the temperature is below the warning threshold, yellow when the temperature is at or above the warning threshold but below the critical threshold, and red when the temperature is at or above the critical threshold
5. WHILE a sensor is marked as offline, THE Dashboard SHALL display that sensor with a distinct "offline" visual indicator and SHALL suppress the color-coded temperature indicator for that sensor
6. WHEN the Application starts and no readings have yet been received, THE Dashboard SHALL display a loading state for each discovered sensor until the first reading arrives
7. WHEN a sensor previously marked as offline provides a new Reading, THE Dashboard SHALL remove the offline indicator and resume displaying the live temperature with the appropriate color-coded indicator within 500 milliseconds

### Requirement 4: Temperature History and Charts

**User Story:** As a user, I want to view temperature history as charts, so that I can identify trends and patterns in my system's thermal behavior.

#### Acceptance Criteria

1. THE Chart_Engine SHALL render a time-series line chart for up to 4 selected sensors simultaneously, each displayed as a distinct line
2. WHEN the user selects a sensor from the Dashboard, THE Chart_Engine SHALL display the temperature history for that sensor within the current Session within 1 second of selection
3. THE Chart_Engine SHALL display temperature on the Y-axis (in Celsius, ranging from 0°C to 110°C) and elapsed time on the X-axis (showing the most recent 30 minutes of data)
4. WHEN a new Reading arrives from the Sensor_Reader, THE Chart_Engine SHALL append the data point to the chart within 2 seconds
5. WHEN the user hovers over a data point on the chart, THE Chart_Engine SHALL display a tooltip showing the temperature value (to one decimal place) and the timestamp (in HH:MM:SS format)
6. IF no temperature history data exists for a selected sensor, THEN THE Chart_Engine SHALL display an empty chart with a message indicating that data collection is in progress

### Requirement 5: Alert Threshold Configuration

**User Story:** As a user, I want to configure temperature thresholds for alerts, so that I am notified when my hardware reaches dangerous temperatures.

#### Acceptance Criteria

1. THE Alert_Manager SHALL allow the user to set a warning threshold and a critical threshold for each sensor, where the warning threshold must be lower than the critical threshold and both values must be within the range of 0°C to 150°C
2. WHEN a Reading is greater than or equal to the warning threshold for a sensor, THE Alert_Manager SHALL trigger a warning notification
3. WHEN a Reading is greater than or equal to the critical threshold for a sensor, THE Alert_Manager SHALL trigger a critical notification
4. THE Alert_Manager SHALL use default thresholds (warning: 75°C, critical: 90°C) for sensors without user-defined thresholds
5. IF a sensor temperature drops below the warning threshold after an active warning alert, THEN THE Alert_Manager SHALL clear the warning alert for that sensor
6. IF a sensor temperature drops below the critical threshold but remains at or above the warning threshold after an active critical alert, THEN THE Alert_Manager SHALL downgrade the alert from critical to warning for that sensor
7. WHEN a warning or critical alert has been cleared for a sensor and a subsequent Reading meets or exceeds that threshold again, THE Alert_Manager SHALL trigger a new notification for that sensor

### Requirement 6: System Notifications

**User Story:** As a user, I want to receive system notifications when temperatures exceed thresholds, so that I am alerted even when the application is not in focus.

#### Acceptance Criteria

1. WHEN the Alert_Manager triggers a warning notification, THE Application SHALL display a native operating system notification with the sensor name and current temperature in Celsius
2. WHEN the Alert_Manager triggers a critical notification, THE Application SHALL display a native operating system notification with high priority, including the sensor name and current temperature in Celsius
3. IF a notification was displayed for a sensor at a given threshold level within the last 60 seconds, THEN THE Application SHALL suppress duplicate notifications for that same sensor and threshold level
4. WHERE the user disables notifications in settings, THE Application SHALL suppress all system notifications and discard any pending notification triggers
5. IF the operating system denies notification permission or the notification service is unavailable, THEN THE Application SHALL log the failure and display an in-app alert indicator for the triggered threshold event

### Requirement 7: User Settings and Persistence

**User Story:** As a user, I want my settings and preferences to persist between sessions, so that I do not have to reconfigure the application each time I launch it.

#### Acceptance Criteria

1. THE Settings_Store SHALL persist user-defined thresholds (warning and critical per sensor), polling interval (minimum 1 second, maximum 60 seconds), and notification preferences (enabled/disabled, cooldown period) to local storage
2. WHEN the Application starts, THE Settings_Store SHALL load previously saved settings and apply them to the Sensor_Reader, Alert_Manager, and Dashboard within 2 seconds of application launch
3. WHEN the user modifies a setting, THE Settings_Store SHALL save the change within 1 second
4. IF the settings file is corrupted (unparseable JSON) or missing, THEN THE Settings_Store SHALL initialize with default settings (polling interval: 2 seconds, warning threshold: 75°C, critical threshold: 90°C, notifications: enabled) and display an in-app message indicating that defaults have been restored
5. THE Settings_Store SHALL store settings in a JSON file within the application's data directory
6. IF the user enters a setting value outside the permitted range, THEN THE Settings_Store SHALL reject the change and display an in-app message indicating the valid range for that setting
7. IF the Settings_Store fails to write the settings file to disk, THEN THE Settings_Store SHALL retain the current in-memory settings and display an in-app message indicating that the settings could not be saved

### Requirement 8: System Tray Integration

**User Story:** As a user, I want the application to run in the system tray, so that I can monitor temperatures without keeping the main window open.

#### Acceptance Criteria

1. THE Application SHALL display a system tray icon when running
2. WHEN the user closes the main window, THE Application SHALL continue running in the system tray
3. WHEN the user left-clicks the system tray icon, THE Application SHALL open the main window if it is hidden or bring it to focus if it is already open
4. THE Application SHALL display the highest current temperature reading (sensor name and value in Celsius) as a tooltip on the system tray icon, updated each time a new Reading is received from the Sensor_Reader
5. WHEN a critical threshold is exceeded for any sensor, THE Application SHALL change the system tray icon to a visually distinct critical-state icon that differs in color or shape from the normal icon
6. IF no sensor readings exceed the critical threshold after the system tray icon has entered the critical state, THEN THE Application SHALL revert the system tray icon to the normal icon
7. WHEN the user right-clicks the system tray icon, THE Application SHALL display a context menu with at minimum an option to open the main window and an option to quit the application
