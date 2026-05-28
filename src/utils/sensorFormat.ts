import type { SensorType, SensorInfo } from '../types';
import { useSettingsStore } from '../stores/settingsStore';

/** Convert temperature value from Celsius if unit is Fahrenheit */
export function convertTemperature(celsius: number, unit: 'C' | 'F'): number {
  if (unit === 'F') {
    return (celsius * 9) / 5 + 32;
  }
  return celsius;
}

/** Format a sensor value with the correct unit based on sensor type */
export function formatSensorValue(value: number, sensorType: SensorType): string {
  switch (sensorType) {
    case 'temperature': {
      const unit = useSettingsStore.getState().temperatureUnit;
      const converted = convertTemperature(value, unit);
      return `${converted.toFixed(1)}°${unit}`;
    }
    case 'clock':
      if (value >= 1000) return `${(value / 1000).toFixed(2)} GHz`;
      return `${value.toFixed(0)} MHz`;
    case 'power':
      return `${value.toFixed(1)} W`;
    case 'voltage':
      return `${value.toFixed(3)} V`;
    case 'load':
      return `${value.toFixed(1)}%`;
    case 'fan':
      return `${value.toFixed(0)} RPM`;
    default:
      return formatAutoUnit(value, sensorType);
  }
}

/** Format throughput/data values with appropriate scale */
function formatAutoUnit(value: number, sensorType: SensorType): string {
  // Handle throughput (bytes/sec)
  if (sensorType === 'throughput' as any) {
    if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)} GB/s`;
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} MB/s`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)} KB/s`;
    return `${value.toFixed(0)} B/s`;
  }
  // Handle data (GB)
  if (sensorType === 'data' as any) {
    if (value >= 1000) return `${(value / 1000).toFixed(1)} TB`;
    return `${value.toFixed(1)} GB`;
  }
  // Handle smallData (MB)
  if (sensorType === 'smallData' as any) {
    if (value >= 1000) return `${(value / 1000).toFixed(1)} GB`;
    return `${value.toFixed(0)} MB`;
  }
  // Fallback
  return value.toFixed(1);
}

/** Check if a sensor is a temperature sensor */
export function isTemperatureSensor(sensor: SensorInfo): boolean {
  return sensor.sensorType === 'temperature';
}

/** Check if a sensor should trigger thermal warnings */
export function isThermalSensor(sensor: SensorInfo): boolean {
  return sensor.sensorType === 'temperature' || sensor.sensorType === 'power';
}

/** Get the color class for a sensor category */
export function getSensorCategoryColor(sensorType: SensorType): string {
  switch (sensorType) {
    case 'temperature': return 'var(--accent-critical)';
    case 'power': return 'var(--accent-warning)';
    case 'clock': return 'var(--accent-primary)';
    case 'voltage': return 'var(--accent-safe)';
    case 'load': return 'var(--accent-primary)';
    case 'fan': return 'var(--accent-safe)';
    default: return 'var(--accent-primary)';
  }
}
