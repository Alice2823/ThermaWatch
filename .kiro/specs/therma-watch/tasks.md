# Implementation Plan: ThermaWatch - Phase 1 (Frontend Foundation)

## Overview

This implementation plan covers Phase 1 of ThermaWatch: establishing the Tauri v2 + React 18 + TypeScript project foundation with a premium glassmorphism UI, mock sensor data system, and all frontend infrastructure. Phase 2 (backend integration, real sensor reading, system tray) will follow separately.

## Tasks

- [x] 1. Initialize Tauri v2 + React 18 + TypeScript project
  - [x] 1.1 Scaffold Tauri v2 project with React TypeScript template
    - Initialize a new Tauri v2 project using `create-tauri-app` with the React TypeScript template
    - Ensure `package.json` includes React 18, TypeScript, Vite, and Tauri CLI dependencies
    - Ensure `tauri.conf.json` sets the application name to "ThermaWatch" with proper window configuration (title, dimensions 1200x800, decorations enabled)
    - Ensure `tsconfig.json` has strict mode enabled
    - Ensure `Cargo.toml` in `src-tauri/` declares the crate name `thermawatch` and includes `tauri`, `serde`, `serde_json` dependencies
    - Verify both `npm run build` (frontend) and `cargo build` (backend) complete without errors
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7_

  - [x] 1.2 Install and configure frontend dependencies
    - Install Tailwind CSS v3 with PostCSS and Autoprefixer, configure `tailwind.config.js` with custom theme colors (bg-primary, accent-primary, accent-safe, accent-warning, accent-critical)
    - Install Zustand for state management
    - Install React Router v6 for client-side routing
    - Install Recharts for charting
    - Install Framer Motion for animations
    - Install `@tauri-apps/api` for Tauri IPC bindings
    - Add Inter and JetBrains Mono fonts via `@fontsource/inter` and `@fontsource/jetbrains-mono`
    - _Requirements: 1.3_

  - [x] 1.3 Set up project folder architecture
    - Create the following directory structure under `src/`:
      - `src/components/layout/` — AppLayout, Sidebar, TopNavbar
      - `src/components/dashboard/` — SensorCard, SensorGroup, TemperatureIndicator, StatusBadge
      - `src/components/charts/` — ChartPanel, TimeSeriesChart, SensorSelector
      - `src/components/settings/` — ThresholdConfig, PollingConfig, NotificationConfig
      - `src/components/common/` — GlassCard, Button, Badge, Toast
      - `src/pages/` — DashboardPage, ChartsPage, SettingsPage
      - `src/stores/` — Zustand stores
      - `src/hooks/` — Custom React hooks
      - `src/types/` — TypeScript type definitions
      - `src/utils/` — Utility functions
      - `src/mocks/` — Mock data generators
      - `src/styles/` — Global CSS and theme variables
      - `src/tests/` — Test files
    - Create an `index.ts` barrel export in each directory
    - _Requirements: 1.1, 1.2_

- [x] 2. Define core TypeScript types and theme system
  - [x] 2.1 Create TypeScript type definitions
    - Create `src/types/sensor.ts` with `SensorInfo`, `SensorCategory`, `SensorStatus`, `SensorReading` interfaces matching the design document
    - Create `src/types/alert.ts` with `Thresholds`, `AlertLevel`, `AlertEvent`, `AlertState` interfaces
    - Create `src/types/settings.ts` with `AppSettings`, `NotificationSettings`, `MiniWidgetSettings` interfaces
    - Create `src/types/index.ts` barrel export
    - _Requirements: 2.3, 2.5, 5.1_

  - [x] 2.2 Configure dark neon gaming theme with CSS custom properties
    - Create `src/styles/theme.css` with all CSS custom properties from the design (--bg-primary: #0a0e1a, --bg-secondary: #1a1f36, --accent-primary: #00d4ff, --accent-safe: #00ff88, --accent-warning: #ffaa00, --accent-critical: #ff3366, glassmorphism variables, typography variables)
    - Extend `tailwind.config.js` to reference these CSS variables for utility classes (e.g., `bg-primary`, `text-accent-primary`, `border-glass`)
    - Configure Tailwind `backdropBlur` and `backgroundOpacity` utilities for glassmorphism
    - Set up global styles in `src/styles/global.css` with base font, scrollbar styling, and selection colors
    - _Requirements: 3.4_

- [x] 3. Build layout shell and navigation
  - [x] 3.1 Create AppLayout component with sidebar and content area
    - Build `src/components/layout/AppLayout.tsx` as the root layout shell
    - Implement a fixed-width sidebar (64px) on the left with glassmorphism background
    - Implement a scrollable content area filling the remaining width
    - Apply the dark theme background gradient (bg-primary to bg-secondary)
    - Use CSS Grid or Flexbox for the two-column layout
    - _Requirements: 3.1_

  - [x] 3.2 Create Sidebar navigation component
    - Build `src/components/layout/Sidebar.tsx` with icon-based navigation links for Dashboard, Charts, and Settings
    - Use React Router `NavLink` for active state highlighting with the accent-primary color
    - Add hover animations using Framer Motion (scale + glow effect)
    - Include the ThermaWatch logo/icon at the top of the sidebar
    - Style with glassmorphism: semi-transparent background, subtle border, backdrop blur
    - _Requirements: 3.1_

  - [x] 3.3 Create TopNavbar with status indicators
    - Build `src/components/layout/TopNavbar.tsx` displaying the current page title, a connection status indicator (green dot for active, red for no sensors), and a clock showing current time
    - Add a global highest-temperature badge that shows the hottest sensor reading
    - Style with glassmorphism bottom border and subtle shadow
    - _Requirements: 3.1, 8.4_

  - [x] 3.4 Configure React Router with page routes
    - Set up `src/App.tsx` with `BrowserRouter`, wrapping routes in `AppLayout`
    - Define routes: `/` → DashboardPage, `/charts` → ChartsPage, `/settings` → SettingsPage
    - Add route transition animations using Framer Motion `AnimatePresence`
    - _Requirements: 3.1_

- [x] 4. Checkpoint - Verify project builds and layout renders
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement mock sensor data system and Zustand store
  - [x] 5.1 Create mock sensor data generator
    - Build `src/mocks/sensorMocks.ts` that generates realistic mock sensor data:
      - 4 CPU core sensors (temperatures fluctuating 45-85°C)
      - 1 GPU sensor (fluctuating 55-95°C)
      - 2 Storage sensors (fluctuating 30-55°C)
    - Each mock sensor has a proper `SensorInfo` with id, name, category, status
    - Implement a `generateMockReading(sensor: SensorInfo): SensorReading` function that produces realistic temperature fluctuations using sine waves + random noise
    - Temperature values rounded to 1 decimal place
    - _Requirements: 2.1, 2.3, 2.5_

  - [x] 5.2 Create Zustand sensor store with temperature history buffer
    - Build `src/stores/sensorStore.ts` using Zustand with the following state:
      - `sensors: SensorInfo[]` — list of discovered sensors
      - `latestReadings: Map<string, SensorReading>` — most recent reading per sensor
      - `history: Map<string, SensorReading[]>` — circular buffer per sensor (max 900 entries for 30 min at 2s interval)
      - `isLoading: boolean` — true until first readings arrive
    - Implement actions: `addReadings(readings: SensorReading[])`, `setSensors(sensors: SensorInfo[])`, `setLoading(loading: boolean)`
    - The `addReadings` action must enforce the circular buffer limit (drop oldest entries when exceeding maxEntries)
    - _Requirements: 3.2, 3.6, 4.3_

  - [x] 5.3 Create Zustand settings store
    - Build `src/stores/settingsStore.ts` with `AppSettings` state initialized to defaults (polling interval: 2s, warning: 75°C, critical: 90°C, notifications enabled, cooldown 60s)
    - Implement actions: `updatePollingInterval(seconds: number)`, `updateThreshold(sensorId: string, thresholds: Thresholds)`, `updateNotifications(settings: NotificationSettings)`
    - Include validation: polling interval 1-60, thresholds 0-150 with warning < critical
    - _Requirements: 7.1, 7.4, 7.6_

  - [x] 5.4 Create mock polling hook
    - Build `src/hooks/useMockPolling.ts` custom hook that:
      - On mount, initializes mock sensors into the sensor store
      - Sets up a `setInterval` at the configured polling interval
      - Each tick generates new mock readings for all sensors and dispatches to the store
      - Cleans up the interval on unmount
    - This hook simulates the real Tauri event-based polling that Phase 2 will implement
    - _Requirements: 2.2, 3.2_

- [x] 6. Build dashboard UI components
  - [x] 6.1 Create GlassCard reusable component
    - Build `src/components/common/GlassCard.tsx` — a reusable card wrapper with:
      - Glassmorphism styling: `background: rgba(255,255,255,0.05)`, `backdrop-filter: blur(10px)`, `border: 1px solid rgba(255,255,255,0.1)`, `border-radius: 12px`, `box-shadow: 0 8px 32px rgba(0,0,0,0.3)`
      - Accepts `children`, `className`, and optional `glowColor` prop for accent border glow on hover
      - Framer Motion hover animation (subtle scale + border glow)
    - _Requirements: 3.1_

  - [x] 6.2 Create TemperatureIndicator component
    - Build `src/components/dashboard/TemperatureIndicator.tsx` that:
      - Displays temperature value in large monospace font (JetBrains Mono)
      - Color-codes the text: green (below warning), yellow (at/above warning, below critical), red (at/above critical)
      - Animates value changes with a subtle number transition using Framer Motion
      - Accepts `temperature: number` and `thresholds: Thresholds` props
    - _Requirements: 3.4_

  - [x] 6.3 Create StatusBadge component
    - Build `src/components/dashboard/StatusBadge.tsx` that:
      - Shows a colored dot (green/yellow/red) with label text ("Normal", "Warning", "Critical")
      - Shows "Offline" state with a gray dot and distinct styling when sensor is offline
      - Includes a subtle pulse animation on the dot when in warning/critical state
    - _Requirements: 3.4, 3.5_

  - [x] 6.4 Create SensorCard component
    - Build `src/components/dashboard/SensorCard.tsx` composing GlassCard, TemperatureIndicator, and StatusBadge:
      - Displays sensor icon (based on category), sensor name, current temperature, status badge, and last-updated timestamp
      - Shows a temperature progress bar (0-110°C scale) with gradient fill matching the alert color
      - When sensor is offline, dims the card and shows offline indicator
      - Accepts `sensor: SensorInfo`, `reading: SensorReading | null`, `thresholds: Thresholds` props
      - Memoized with `React.memo` for rendering performance
    - _Requirements: 3.1, 3.4, 3.5_

  - [x] 6.5 Create SensorGroup component
    - Build `src/components/dashboard/SensorGroup.tsx` that:
      - Renders a group header (category name with icon) and a responsive grid of SensorCards
      - Only renders if the group has at least one sensor
      - Grid adapts: 4 cards at >1200px, 3 cards at 800-1200px, 2 cards at <800px
      - Framer Motion stagger animation on initial render (cards appear one by one)
    - _Requirements: 3.3_

  - [ ]* 6.6 Write property test for temperature color indicator
    - **Property 4: Temperature Color Indicator**
    - **Validates: Requirements 3.4**

  - [ ]* 6.7 Write property test for sensor grouping correctness
    - **Property 3: Sensor Grouping Correctness**
    - **Validates: Requirements 3.3**

- [x] 7. Checkpoint - Verify dashboard renders with mock data
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Build Dashboard page and Charts integration
  - [x] 8.1 Create DashboardPage with sensor groups and loading state
    - Build `src/pages/DashboardPage.tsx` that:
      - Uses the `useMockPolling` hook to start data flow
      - Reads sensors and readings from the Zustand store
      - Groups sensors by category and renders a `SensorGroup` for each non-empty group
      - Shows a loading skeleton (pulsing glass cards) when `isLoading` is true
      - Wraps content in Framer Motion for page enter/exit animations
    - _Requirements: 3.1, 3.3, 3.6_

  - [x] 8.2 Create TimeSeriesChart component with Recharts
    - Build `src/components/charts/TimeSeriesChart.tsx` that:
      - Renders a Recharts `LineChart` with responsive container
      - Y-axis: 0-110°C with grid lines at warning (75°C) and critical (90°C) thresholds shown as dashed reference lines
      - X-axis: time labels in HH:MM:SS format, showing last 30 minutes
      - Supports up to 4 sensor lines simultaneously with distinct colors (cyan, magenta, lime, orange)
      - Custom tooltip showing sensor name, temperature (1 decimal), and timestamp
      - Glassmorphism-styled chart container
      - Smooth curve interpolation (`type="monotone"`)
      - Memoized data transformation to prevent unnecessary re-renders
    - _Requirements: 4.1, 4.3, 4.4, 4.5_

  - [x] 8.3 Create SensorSelector component
    - Build `src/components/charts/SensorSelector.tsx` that:
      - Displays a list of available sensors as toggleable chips/buttons
      - Limits selection to maximum 4 sensors (disables unselected when 4 are active)
      - Each chip shows sensor name and category icon
      - Selected chips glow with the assigned chart line color
      - Emits selected sensor IDs to parent
    - _Requirements: 4.1, 4.2_

  - [x] 8.4 Create ChartsPage
    - Build `src/pages/ChartsPage.tsx` that:
      - Includes SensorSelector at the top
      - Renders TimeSeriesChart below with data from selected sensors' history
      - Shows empty state message ("Select sensors to view temperature history") when no sensors selected
      - Shows "Data collection in progress..." when a selected sensor has no history yet
      - Page enter/exit animations with Framer Motion
    - _Requirements: 4.1, 4.2, 4.6_

  - [ ]* 8.5 Write property test for highest temperature selection
    - **Property 12: Highest Temperature Selection**
    - **Validates: Requirements 8.4**

- [ ] 9. Build Settings page
  - [~] 9.1 Create SettingsPage with threshold, polling, and notification configuration
    - Build `src/pages/SettingsPage.tsx` with three sections in GlassCard containers:
      - **Polling Configuration**: Slider input for polling interval (1-60 seconds) with live value display
      - **Default Thresholds**: Number inputs for warning and critical temperatures with validation (0-150°C, warning < critical), inline error messages for invalid values
      - **Notification Settings**: Toggle switch for enable/disable, number input for cooldown period (minimum 60 seconds)
    - All changes update the Zustand settings store immediately
    - Show validation errors inline with red text below invalid fields
    - Framer Motion page transition
    - _Requirements: 5.1, 7.1, 7.6_

- [ ] 10. Implement responsive layout and polish
  - [~] 10.1 Implement responsive breakpoints and layout adaptation
    - Add Tailwind responsive classes to SensorGroup grid: `grid-cols-2 md:grid-cols-3 lg:grid-cols-4`
    - Ensure sidebar collapses to icon-only on narrow viewports (<800px)
    - Ensure charts section stacks below cards on narrow viewports
    - Test layout at 800px, 1000px, and 1200px+ widths
    - _Requirements: 3.3_

  - [~] 10.2 Add Framer Motion animations throughout
    - Add page transition animations (fade + slide) via `AnimatePresence` in App.tsx
    - Add stagger animations to SensorGroup card grid (cards appear sequentially with 50ms delay)
    - Add number transition animation to TemperatureIndicator (smooth value interpolation)
    - Add sidebar nav item hover/active animations (scale + glow)
    - Add GlassCard hover effect (subtle lift + border glow intensification)
    - Ensure all animations use `will-change` and GPU-accelerated properties for smooth 60fps
    - _Requirements: 3.2_

- [~] 11. Final checkpoint - Verify complete Phase 1 build
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Phase 1 uses mock sensor data; Phase 2 will replace the mock polling hook with real Tauri IPC events
- The Zustand store interface is designed so Phase 2 only needs to swap the data source (mock → Tauri events) without changing any UI components
- All components are memoized where appropriate for rendering performance with 2-second update intervals
- The glassmorphism theme and component architecture established here carries directly into Phase 2
- Property tests validate universal correctness properties from the design document
- Unit tests validate specific examples and edge cases

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1"] },
    { "id": 3, "tasks": ["2.2"] },
    { "id": 4, "tasks": ["3.1", "5.1"] },
    { "id": 5, "tasks": ["3.2", "3.3", "3.4", "5.2", "5.3"] },
    { "id": 6, "tasks": ["5.4", "6.1"] },
    { "id": 7, "tasks": ["6.2", "6.3"] },
    { "id": 8, "tasks": ["6.4", "6.5"] },
    { "id": 9, "tasks": ["6.6", "6.7", "8.1"] },
    { "id": 10, "tasks": ["8.2", "8.3"] },
    { "id": 11, "tasks": ["8.4", "8.5"] },
    { "id": 12, "tasks": ["9.1"] },
    { "id": 13, "tasks": ["10.1", "10.2"] }
  ]
}
```
