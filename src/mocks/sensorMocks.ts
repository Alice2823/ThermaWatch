import type { SensorInfo, SensorReading, SensorCategory } from '../types';

/**
 * Temperature range configuration per sensor category.
 */
interface TempRange {
  min: number;
  max: number;
  baseFrequency: number; // sine wave frequency multiplier
}

const TEMP_RANGES: Record<SensorCategory, TempRange> = {
  CPU: { min: 45, max: 85, baseFrequency: 0.3 },
  GPU: { min: 55, max: 95, baseFrequency: 0.2 },
  Storage: { min: 30, max: 55, baseFrequency: 0.1 },
  Motherboard: { min: 30, max: 50, baseFrequency: 0.08 },
  Other: { min: 35, max: 65, baseFrequency: 0.15 },
};

/**
 * Spike state tracked per sensor for thermal spike simulation.
 */
interface SpikeState {
  active: boolean;
  magnitude: number;
  decayRate: number;
  remaining: number;
}

const spikeStates = new Map<string, SpikeState>();

/**
 * All mock sensors available in the system.
 * NOTE: These are ONLY used in browser dev mode. In Tauri, real hardware sensors are used.
 */
export const MOCK_SENSORS: SensorInfo[] = [
  // --- CPU ---
  // Temperatures
  { id: 'cpu-core-0', name: 'CPU Core #0', category: 'CPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-core-1', name: 'CPU Core #1', category: 'CPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-core-2', name: 'CPU Core #2', category: 'CPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-core-3', name: 'CPU Core #3', category: 'CPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-package', name: 'CPU Package', category: 'CPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  // Clocks
  { id: 'cpu-clock-0', name: 'CPU Core #0 Clock', category: 'CPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-clock-1', name: 'CPU Core #1 Clock', category: 'CPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-clock-2', name: 'CPU Core #2 Clock', category: 'CPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-clock-3', name: 'CPU Core #3 Clock', category: 'CPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  // Load
  { id: 'cpu-load-0', name: 'CPU Core #0 Load', category: 'CPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-load-1', name: 'CPU Core #1 Load', category: 'CPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-load-2', name: 'CPU Core #2 Load', category: 'CPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-load-3', name: 'CPU Core #3 Load', category: 'CPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  { id: 'cpu-load-total', name: 'CPU Total Load', category: 'CPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  // Power
  { id: 'cpu-power-package', name: 'CPU Package Power', category: 'CPU', status: 'active', sensorType: 'power', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },
  // Voltage
  { id: 'cpu-voltage-vcore', name: 'CPU VCore', category: 'CPU', status: 'active', sensorType: 'voltage', source: 'libreHardwareMonitor', hardwareName: 'Mock CPU' },

  // --- GPU ---
  // Temperatures
  { id: 'gpu-temp-core', name: 'GPU Core Temp', category: 'GPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  { id: 'gpu-temp-vram', name: 'GPU VRAM Temp', category: 'GPU', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  // Clocks
  { id: 'gpu-clock-core', name: 'GPU Core Clock', category: 'GPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  { id: 'gpu-clock-memory', name: 'GPU Memory Clock', category: 'GPU', status: 'active', sensorType: 'clock', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  // Load
  { id: 'gpu-load-core', name: 'GPU Core Load', category: 'GPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  { id: 'gpu-load-vram', name: 'GPU VRAM Load', category: 'GPU', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  // Power
  { id: 'gpu-power', name: 'GPU Package Power', category: 'GPU', status: 'active', sensorType: 'power', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },
  // Fan
  { id: 'gpu-fan-rpm', name: 'GPU Fan Speed', category: 'GPU', status: 'active', sensorType: 'fan', source: 'libreHardwareMonitor', hardwareName: 'Mock GPU' },

  // --- Storage SSD ---
  { id: 'storage-ssd-temp', name: 'SSD Temperature', category: 'Storage', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },
  { id: 'storage-ssd-read', name: 'SSD Read Speed', category: 'Storage', status: 'active', sensorType: 'throughput', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },
  { id: 'storage-ssd-write', name: 'SSD Write Speed', category: 'Storage', status: 'active', sensorType: 'throughput', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },
  { id: 'storage-ssd-written', name: 'SSD Total Written', category: 'Storage', status: 'active', sensorType: 'data', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },
  { id: 'storage-ssd-health', name: 'SSD Health', category: 'Storage', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },
  { id: 'storage-ssd-spare', name: 'SSD Available Spare', category: 'Storage', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock SSD Drive' },

  // --- Storage NVMe ---
  { id: 'storage-nvme-temp', name: 'NVMe Temperature', category: 'Storage', status: 'active', sensorType: 'temperature', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },
  { id: 'storage-nvme-read', name: 'NVMe Read Speed', category: 'Storage', status: 'active', sensorType: 'throughput', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },
  { id: 'storage-nvme-write', name: 'NVMe Write Speed', category: 'Storage', status: 'active', sensorType: 'throughput', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },
  { id: 'storage-nvme-written', name: 'NVMe Total Written', category: 'Storage', status: 'active', sensorType: 'data', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },
  { id: 'storage-nvme-health', name: 'NVMe Health', category: 'Storage', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },
  { id: 'storage-nvme-spare', name: 'NVMe Available Spare', category: 'Storage', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock NVMe Drive' },

  // --- Cooling / Motherboard ---
  { id: 'cooling-fan-cpu', name: 'CPU Fan', category: 'Motherboard', status: 'active', sensorType: 'fan', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
  { id: 'cooling-fan-sys1', name: 'System Fan #1', category: 'Motherboard', status: 'active', sensorType: 'fan', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
  { id: 'cooling-fan-sys2', name: 'System Fan #2', category: 'Motherboard', status: 'active', sensorType: 'fan', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
  { id: 'cooling-pump', name: 'AIO Water Pump', category: 'Motherboard', status: 'active', sensorType: 'fan', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
  { id: 'cooling-control-cpu', name: 'CPU Fan Control', category: 'Motherboard', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
  { id: 'cooling-control-pump', name: 'Pump Control', category: 'Motherboard', status: 'active', sensorType: 'load', source: 'libreHardwareMonitor', hardwareName: 'Mock Motherboard' },
];

// Keep track of accumulated written data for storage mocks (incremental)
const mockDataAccumulators = new Map<string, number>();

/**
 * Generates a realistic mock reading for a given sensor based on its sensorType.
 *
 * @param sensor - The sensor to generate a reading for
 * @param elapsed - Elapsed time in seconds since service start
 * @returns A SensorReading with realistic fluctuation
 */
export function generateMockReading(sensor: SensorInfo, elapsed: number): SensorReading {
  let value = 0;
  const phaseOffset = hashString(sensor.id) * Math.PI * 2;
  const baseSine = Math.sin(elapsed * 0.15 + phaseOffset);
  const secondarySine = Math.sin(elapsed * 0.4 + phaseOffset * 1.3) * 0.3;
  const wave = (baseSine + secondarySine) / 1.3; // -1 to 1

  switch (sensor.sensorType) {
    case 'temperature': {
      const range = TEMP_RANGES[sensor.category] || { min: 35, max: 65, baseFrequency: 0.15 };
      const midpoint = (range.min + range.max) / 2;
      const amplitude = (range.max - range.min) / 2;
      const sBase = Math.sin(elapsed * range.baseFrequency + phaseOffset);
      const sHarmonic = Math.sin(elapsed * range.baseFrequency * 2.7 + phaseOffset * 1.3) * 0.3;
      value = midpoint + amplitude * 0.6 * (sBase + sHarmonic) / 1.3;
      value += (Math.random() - 0.5) * 4; // Noise
      value += getSpikeDelta(sensor.id); // Spikes
      value = Math.max(range.min, Math.min(range.max + 15, value));
      break;
    }

    case 'clock': {
      if (sensor.category === 'CPU') {
        // CPU Clock: Midpoint 4200 MHz, range 3200 - 5200 MHz
        value = 4200 + wave * 1000 + (Math.random() - 0.5) * 100;
        value = Math.max(3200, Math.min(5200, value));
      } else if (sensor.category === 'GPU') {
        if (sensor.id.includes('memory')) {
          // GPU Memory Clock: Midpoint 7000 MHz, range 6000 - 8000 MHz
          value = 7000 + wave * 1000 + (Math.random() - 0.5) * 50;
          value = Math.max(6000, Math.min(8000, value));
        } else {
          // GPU Core Clock: Midpoint 1800 MHz, range 1400 - 2200 MHz
          value = 1800 + wave * 400 + (Math.random() - 0.5) * 30;
          value = Math.max(1400, Math.min(2200, value));
        }
      } else {
        value = 100 + wave * 20;
      }
      break;
    }

    case 'load': {
      if (sensor.id.includes('health')) {
        // Health is stable, e.g., 98%
        value = 98 - Math.max(0, Math.floor(elapsed / 1000));
        value = Math.max(1, value);
      } else if (sensor.id.includes('spare')) {
        value = 100;
      } else if (sensor.id.includes('control')) {
        // Control percentage: fluctuates between 40% and 100%
        value = 70 + wave * 30;
        value = Math.max(0, Math.min(100, value));
      } else {
        // Standard load %: Midpoint 45%, range 5% - 95%
        value = 45 + wave * 40 + (Math.random() - 0.5) * 10;
        value = Math.max(0, Math.min(100, value));
      }
      break;
    }

    case 'power': {
      if (sensor.category === 'CPU') {
        // CPU Power: 15W - 125W
        value = 70 + wave * 55 + (Math.random() - 0.5) * 5;
        value = Math.max(15, Math.min(125, value));
      } else if (sensor.category === 'GPU') {
        // GPU Power: 30W - 320W
        value = 175 + wave * 145 + (Math.random() - 0.5) * 10;
        value = Math.max(30, Math.min(320, value));
      } else {
        value = 10 + wave * 5;
      }
      break;
    }

    case 'voltage': {
      // VCore: 1.1V - 1.4V
      value = 1.25 + wave * 0.15 + (Math.random() - 0.5) * 0.02;
      value = Math.max(0.8, Math.min(1.6, value));
      break;
    }

    case 'fan': {
      if (sensor.id.includes('cpu')) {
        // CPU fan: 800 - 2200 RPM
        value = 1500 + wave * 700 + (Math.random() - 0.5) * 50;
        value = Math.max(800, Math.min(2200, value));
      } else if (sensor.id.includes('pump')) {
        // Pump: 2000 - 4000 RPM
        value = 3000 + wave * 1000 + (Math.random() - 0.5) * 20;
        value = Math.max(2000, Math.min(4000, value));
      } else if (sensor.id.includes('gpu')) {
        // GPU fan: 0 - 3000 RPM
        value = 1500 + wave * 1500;
        value = Math.max(0, Math.min(3000, value));
      } else {
        // Sys fan: 600 - 1500 RPM
        value = 1050 + wave * 450 + (Math.random() - 0.5) * 30;
        value = Math.max(600, Math.min(1500, value));
      }
      break;
    }

    case 'throughput': {
      // Disk throughput in bytes/sec. Midpoint 100 MB/s, fluctuate from 0 to 500 MB/s
      const mbs = 250 + wave * 250 + (Math.random() - 0.5) * 20;
      value = Math.max(0, mbs) * 1024 * 1024;
      break;
    }

    case 'data': {
      // Total written in GB. Start at some base and increment slowly
      let accumulated = mockDataAccumulators.get(sensor.id);
      if (accumulated === undefined) {
        accumulated = 5000 + hashString(sensor.id) * 15000; // 5TB - 20TB base
      }
      // Add a tiny bit of written data per poll (e.g. 0.01 GB to 0.1 GB)
      accumulated += 0.01 + Math.random() * 0.09;
      mockDataAccumulators.set(sensor.id, accumulated);
      value = accumulated;
      break;
    }

    default: {
      value = 50 + wave * 25;
      break;
    }
  }

  // Round to 1 decimal place (or 3 for voltage)
  const decimalMultiplier = sensor.sensorType === 'voltage' ? 1000 : 10;
  value = Math.round(value * decimalMultiplier) / decimalMultiplier;

  return {
    sensorId: sensor.id,
    temperature: value, // Reuse temperature property for all sensor values
    timestamp: Date.now(),
    confidence: 'high' as const,
    source: 'libreHardwareMonitor' as const,
  };
}

/**
 * Gets the current spike delta for a sensor, managing spike lifecycle.
 * 5% chance of triggering a new spike per reading if no spike is active.
 */
function getSpikeDelta(sensorId: string): number {
  let spike = spikeStates.get(sensorId);

  if (!spike || !spike.active) {
    // 5% chance to trigger a new thermal spike
    if (Math.random() < 0.05) {
      spike = {
        active: true,
        magnitude: 10 + Math.random() * 5, // +10 to +15°C
        decayRate: 0.7 + Math.random() * 0.2, // decay multiplier per tick
        remaining: 10 + Math.floor(Math.random() * 5), // ticks before full decay
      };
      spikeStates.set(sensorId, spike);
    } else {
      return 0;
    }
  }

  // Apply decay
  const delta = spike.magnitude;
  spike.magnitude *= spike.decayRate;
  spike.remaining -= 1;

  if (spike.remaining <= 0 || spike.magnitude < 0.5) {
    spike.active = false;
  }

  return delta;
}

/**
 * Simple string hash to generate a consistent 0-1 value for phase offsets.
 */
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash) / 2147483647; // Normalize to 0-1
}

/**
 * Resets all spike states. Useful for testing.
 */
export function resetSpikeStates(): void {
  spikeStates.clear();
  mockDataAccumulators.clear();
}

