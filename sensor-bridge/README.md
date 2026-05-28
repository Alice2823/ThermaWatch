# ThermaWatch Sensor Bridge

A standalone C# process that loads LibreHardwareMonitorLib directly to read hardware sensors.
No external software (like LibreHardwareMonitor) needs to be running.

## Requirements

- .NET 8 SDK (for building)
- Windows (LibreHardwareMonitorLib is Windows-only)
- Administrator privileges (for full hardware sensor access)

## Build

```bash
# Debug build (for development)
dotnet build

# Release publish (self-contained single-file, no .NET runtime needed on target)
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
```

The published exe will be at:
`bin/Release/net8.0/win-x64/publish/ThermaWatch.SensorBridge.exe`

## How it works

1. ThermaWatch's Rust backend spawns this process
2. On startup, it initializes LibreHardwareMonitorLib and discovers all hardware
3. Outputs a JSON "discovery" message with all sensors found
4. Every 1000ms, outputs a JSON "readings" message with current values
5. Listens for "quit" on stdin to gracefully shut down

## Protocol

Each line of stdout is a JSON object:

### Discovery (first message)
```json
{
  "type": "discovery",
  "sensors": [...],
  "hardware": [...],
  "sensorCount": 42
}
```

### Readings (every 1000ms)
```json
{
  "type": "readings",
  "readings": [
    { "sensorId": "...", "value": 62.3, "sensorType": "Temperature" }
  ],
  "timestamp": 1234567890123
}
```

### Error
```json
{
  "type": "error",
  "error": "description of what went wrong"
}
```

## Supported Sensors

- CPU: Core temperatures, package temp, CCD temps, clock speeds, power, load
- GPU: Core temp, hotspot, memory temp, clock, power, load, fan
- Storage: NVMe/SSD temperatures
- Motherboard: VRM temps, chipset, fan RPMs, voltages
- Memory, PSU, Battery (if available)

Works with Intel, AMD Ryzen, NVIDIA, AMD GPUs, laptops, and desktops.
