import type { SensorInfo, SensorReading, CpuMetrics } from '../types';
import { MOCK_SENSORS, generateMockReading, resetSpikeStates } from './sensorMocks';

/**
 * Mock sensor service that simulates hardware sensor polling.
 *
 * Designed as a singleton service that can be swapped for a real Tauri IPC
 * backend in Phase 2. The interface mirrors what the real sensor backend
 * would provide via Tauri commands/events.
 */
class MockSensorService {
  private startTime: number;
  private sensors: SensorInfo[];

  constructor() {
    this.startTime = Date.now();
    this.sensors = [...MOCK_SENSORS];
  }

  /**
   * Discover available sensors on the system.
   * In production, this would call a Tauri command.
   */
  discoverSensors(): SensorInfo[] {
    return [...this.sensors];
  }

  /**
   * Poll all active sensors for current temperature readings.
   * In production, this would receive data via Tauri events.
   */
  pollReadings(): SensorReading[] {
    const elapsed = this.getElapsedSeconds();
    return this.sensors
      .filter((s) => s.status === 'active')
      .map((sensor) => generateMockReading(sensor, elapsed));
  }

  /**
   * Get simulated CPU clock speeds per core (MHz).
   * Fluctuates between 3200-5200 MHz using sine waves + noise.
   */
  getCpuClockSpeeds(): Record<string, number> {
    const elapsed = this.getElapsedSeconds();
    const speeds: Record<string, number> = {};

    const cpuCores = this.sensors.filter(
      (s) => s.category === 'CPU' && s.id.startsWith('cpu-core')
    );

    for (const core of cpuCores) {
      const phase = hashId(core.id) * Math.PI * 2;
      const base = 4200; // midpoint MHz
      const amplitude = 1000; // ±1000 MHz range

      const sine = Math.sin(elapsed * 0.4 + phase);
      const noise = (Math.random() - 0.5) * 200;
      const speed = Math.round(base + amplitude * sine + noise);

      speeds[core.id] = Math.max(3200, Math.min(5200, speed));
    }

    return speeds;
  }

  /**
   * Get simulated CPU usage per core and total (%).
   * Fluctuates between 5-95% with occasional load spikes.
   */
  getCpuUsage(): Record<string, number> {
    const elapsed = this.getElapsedSeconds();
    const usage: Record<string, number> = {};

    const cpuCores = this.sensors.filter(
      (s) => s.category === 'CPU' && s.id.startsWith('cpu-core')
    );

    let totalUsage = 0;

    for (const core of cpuCores) {
      const phase = hashId(core.id) * Math.PI * 2;
      const sine = Math.sin(elapsed * 0.25 + phase);
      const noise = (Math.random() - 0.5) * 10;

      // Base usage around 35% with ±30% swing
      let coreUsage = 35 + 30 * sine + noise;

      // Occasional load spike (8% chance)
      if (Math.random() < 0.08) {
        coreUsage += 20 + Math.random() * 30;
      }

      coreUsage = Math.round(Math.max(5, Math.min(95, coreUsage)) * 10) / 10;
      usage[core.id] = coreUsage;
      totalUsage += coreUsage;
    }

    // Total is average of all cores
    usage['cpu-total'] = Math.round((totalUsage / cpuCores.length) * 10) / 10;

    return usage;
  }

  /**
   * Get simulated CPU package power draw (Watts).
   * Fluctuates between 15-125W, correlated with usage.
   */
  getCpuPowerDraw(): number {
    const elapsed = this.getElapsedSeconds();
    const basePower = 55; // midpoint watts
    const amplitude = 40;

    const sine = Math.sin(elapsed * 0.2);
    const noise = (Math.random() - 0.5) * 10;

    let power = basePower + amplitude * sine + noise;

    // Occasional power spike correlated with load
    if (Math.random() < 0.05) {
      power += 15 + Math.random() * 20;
    }

    power = Math.round(Math.max(15, Math.min(125, power)) * 10) / 10;
    return power;
  }

  /**
   * Get all CPU metrics in a single call.
   */
  getCpuMetrics(): CpuMetrics {
    return {
      clockSpeeds: this.getCpuClockSpeeds(),
      usage: this.getCpuUsage(),
      packagePower: this.getCpuPowerDraw(),
      powerAvailable: true,
    };
  }

  /**
   * Reset the service state. Useful for testing.
   */
  reset(): void {
    this.startTime = Date.now();
    this.sensors = [...MOCK_SENSORS];
    resetSpikeStates();
  }

  /**
   * Get elapsed time in seconds since service start.
   */
  private getElapsedSeconds(): number {
    return (Date.now() - this.startTime) / 1000;
  }
}

/**
 * Simple ID hash for generating consistent phase offsets.
 */
function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    const char = id.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash) / 2147483647;
}

/**
 * Singleton instance of the mock sensor service.
 * In Phase 2, this export will be replaced by a real Tauri IPC service
 * with the same interface.
 */
export const mockSensorService = new MockSensorService();

export type { MockSensorService };
