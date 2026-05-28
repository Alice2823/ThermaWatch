using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using LibreHardwareMonitor.Hardware;

namespace ThermaWatch.SensorBridge;

/// <summary>
/// ThermaWatch Sensor Bridge — standalone hardware monitoring process.
/// 
/// Modes:
///   Normal: Outputs JSON to stdout for Rust backend consumption
///   --test: Prints human-readable sensor dump to console and exits
/// 
/// Ryzen Compatibility:
///   AMD Ryzen CPUs require multiple warm-up update cycles before SMU sensors
///   report valid values. This bridge performs 5 warm-up passes with 500ms delays
///   before accepting sensor readings as valid.
/// </summary>
class Program
{
    static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    static StreamWriter? _logWriter;

    /// <summary>
    /// Tracks last known valid value per sensor for stability.
    /// If a sensor returns NaN/0/Infinity, we use the last valid value.
    /// </summary>
    static readonly Dictionary<string, double> _lastValidValues = new();

    /// <summary>
    /// Tracks how many valid reads each sensor has had.
    /// Sensors need at least 2 valid reads before being considered stable.
    /// </summary>
    static readonly Dictionary<string, int> _validReadCounts = new();

    /// <summary>Minimum valid reads before a sensor is considered stable.</summary>
    const int MinStableReads = 2;

    /// <summary>Number of warm-up cycles for Ryzen SMU initialization.</summary>
    const int WarmUpCycles = 5;

    /// <summary>Delay between warm-up cycles (ms).</summary>
    const int WarmUpDelayMs = 500;

    static void Main(string[] args)
    {
        bool testMode = args.Contains("--test");
        int pollIntervalMs = 1000;

        foreach (var arg in args)
        {
            if (int.TryParse(arg, out int interval))
            {
                pollIntervalMs = Math.Max(500, Math.Min(10000, interval));
                break;
            }
        }

        // Setup file logging
        try
        {
            var logDir = Path.Combine(AppContext.BaseDirectory, "logs");
            Directory.CreateDirectory(logDir);
            var logPath = Path.Combine(logDir, "sensor-bridge.log");
            _logWriter = new StreamWriter(logPath, append: false) { AutoFlush = true };
        }
        catch { }

        Log("=== ThermaWatch Sensor Bridge Starting ===");
        Log($"Mode: {(testMode ? "TEST" : "NORMAL")}");
        Log($"Poll interval: {pollIntervalMs}ms");
        Log($"Process ID: {Environment.ProcessId}");
        Log($"Is elevated (admin): {IsElevated()}");
        Log($"Warm-up cycles: {WarmUpCycles} x {WarmUpDelayMs}ms");

        if (testMode)
            RunTestMode();
        else
            RunNormalMode(pollIntervalMs);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TEST MODE
    // ═══════════════════════════════════════════════════════════════════════════

    static void RunTestMode()
    {
        Console.WriteLine("╔══════════════════════════════════════════════════════════╗");
        Console.WriteLine("║     ThermaWatch Sensor Bridge — Diagnostic Test Mode    ║");
        Console.WriteLine("╚══════════════════════════════════════════════════════════╝");
        Console.WriteLine();
        Console.WriteLine($"  Admin: {IsElevated()}");
        Console.WriteLine($"  Warm-up: {WarmUpCycles} cycles x {WarmUpDelayMs}ms");
        Console.WriteLine();

        var sw = Stopwatch.StartNew();

        Console.WriteLine("[1/5] Creating Computer object...");
        var computer = CreateComputer();

        Console.WriteLine("[2/5] Opening hardware access...");
        try
        {
            computer.Open();
            Console.WriteLine($"       ✓ Computer.Open() succeeded ({sw.ElapsedMilliseconds}ms)");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"       ✗ Computer.Open() FAILED: {ex.Message}");
            Console.WriteLine($"         Inner: {ex.InnerException?.Message}");
            Console.WriteLine();
            Console.WriteLine("TIP: Run as Administrator for full hardware access.");
            return;
        }

        Console.WriteLine($"[3/5] Warm-up cycles ({WarmUpCycles} passes)...");
        for (int i = 0; i < WarmUpCycles; i++)
        {
            UpdateAllHardware(computer);
            Console.Write($"       Pass {i + 1}/{WarmUpCycles}");

            // Check if Ryzen temps are valid yet
            var cpuTemp = FindFirstValidCpuTemp(computer);
            if (cpuTemp.HasValue)
                Console.WriteLine($" — CPU temp: {cpuTemp.Value:F1}°C ✓");
            else
                Console.WriteLine(" — CPU temp: not yet available");

            if (i < WarmUpCycles - 1)
                Thread.Sleep(WarmUpDelayMs);
        }
        Console.WriteLine($"       ✓ Warm-up complete ({sw.ElapsedMilliseconds}ms)");

        Console.WriteLine("[4/5] Detecting AMD Ryzen specifics...");
        DetectRyzenFeatures(computer);

        Console.WriteLine("[5/5] Enumerating all sensors...");
        Console.WriteLine();

        int totalSensors = 0;
        int totalHardware = 0;
        int invalidSensors = 0;

        foreach (var hw in computer.Hardware)
        {
            totalHardware++;
            PrintHardware(hw, "", ref totalSensors, ref totalHardware, ref invalidSensors);
        }

        Console.WriteLine();
        Console.WriteLine($"═══════════════════════════════════════════════════════════");
        Console.WriteLine($"  Total hardware items:  {totalHardware}");
        Console.WriteLine($"  Total sensors:         {totalSensors}");
        Console.WriteLine($"  Invalid (NaN/0/null):  {invalidSensors}");
        Console.WriteLine($"  Valid sensors:         {totalSensors - invalidSensors}");
        Console.WriteLine($"  Scan duration:         {sw.ElapsedMilliseconds}ms");
        Console.WriteLine($"═══════════════════════════════════════════════════════════");

        computer.Close();
    }

    static void DetectRyzenFeatures(Computer computer)
    {
        bool hasTctl = false, hasCcd = false, hasSoc = false, isApu = false;
        string cpuName = "";

        foreach (var hw in computer.Hardware)
        {
            if (hw.HardwareType == HardwareType.Cpu)
            {
                cpuName = hw.Name;
                foreach (var sensor in hw.Sensors)
                {
                    var name = sensor.Name.ToLowerInvariant();
                    if (name.Contains("tctl") || name.Contains("tdie")) hasTctl = true;
                    if (name.Contains("ccd")) hasCcd = true;
                    if (name.Contains("soc")) hasSoc = true;
                }
            }
            if (hw.HardwareType == HardwareType.GpuAmd && hw.Name.ToLowerInvariant().Contains("vega"))
            {
                isApu = true;
            }
        }

        Console.WriteLine($"       CPU: {cpuName}");
        Console.WriteLine($"       Tctl/Tdie: {(hasTctl ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       CCD sensors: {(hasCcd ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       SoC sensor: {(hasSoc ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       APU mode: {(isApu ? "✓ Vega iGPU detected" : "discrete GPU")}");
    }

    static void PrintHardware(IHardware hw, string indent, ref int totalSensors, ref int totalHardware, ref int invalidSensors)
    {
        Console.WriteLine($"{indent}┌─ {hw.HardwareType}: {hw.Name}");
        Console.WriteLine($"{indent}│  Identifier: {hw.Identifier}");
        Console.WriteLine($"{indent}│  Sensors: {hw.Sensors.Length}");

        foreach (var sensor in hw.Sensors)
        {
            totalSensors++;
            bool isValid = IsValidSensorValue(sensor.Value, sensor.SensorType);
            string valueStr = sensor.Value.HasValue ? $"{sensor.Value.Value:F1}" : "null";
            string unit = GetUnit(sensor.SensorType);
            string flag = isValid ? "" : " ⚠ INVALID";
            if (!isValid) invalidSensors++;
            Console.WriteLine($"{indent}│    [{sensor.SensorType}] {sensor.Name} = {valueStr}{unit}{flag}");
        }

        foreach (var sub in hw.SubHardware)
        {
            totalHardware++;
            sub.Update();
            PrintHardware(sub, indent + "│  ", ref totalSensors, ref totalHardware, ref invalidSensors);
        }

        Console.WriteLine($"{indent}└─");
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // NORMAL MODE (JSON stdout for Rust)
    // ═══════════════════════════════════════════════════════════════════════════

    static void RunNormalMode(int pollIntervalMs)
    {
        Computer? computer = null;

        try
        {
            // Emit heartbeat immediately
            EmitJson(new BridgeMessage { Type = "heartbeat" });
            Log("Heartbeat emitted");

            // Create and open
            Log("Creating Computer object...");
            computer = CreateComputer();

            Log("Opening hardware access...");
            var sw = Stopwatch.StartNew();
            computer.Open();
            Log($"Computer.Open() completed in {sw.ElapsedMilliseconds}ms");

            // ─── Ryzen Warm-Up Phase ────────────────────────────────────────
            // AMD Ryzen SMU sensors require multiple update cycles before
            // returning valid temperature/clock/power values.
            // We perform WarmUpCycles passes with delays between them.
            Log($"Starting warm-up phase ({WarmUpCycles} cycles)...");
            sw.Restart();

            for (int i = 0; i < WarmUpCycles; i++)
            {
                UpdateAllHardware(computer);

                var cpuTemp = FindFirstValidCpuTemp(computer);
                Log($"  Warm-up {i + 1}/{WarmUpCycles}: CPU temp = {(cpuTemp.HasValue ? $"{cpuTemp.Value:F1}°C" : "N/A")}");

                // If we got a valid CPU temp, we can shorten remaining warm-up
                if (cpuTemp.HasValue && cpuTemp.Value > 10 && i >= 2)
                {
                    Log("  Early warm-up exit — valid CPU temp detected");
                    break;
                }

                if (i < WarmUpCycles - 1)
                    Thread.Sleep(WarmUpDelayMs);
            }
            Log($"Warm-up completed in {sw.ElapsedMilliseconds}ms");

            // ─── Discovery ──────────────────────────────────────────────────
            Log("Enumerating sensors...");
            var sensors = new List<SensorInfoDto>();
            var hardware = new List<HardwareInfoDto>();
            CollectAllHardware(computer, sensors, hardware);

            Log($"Discovery: {hardware.Count} hardware, {sensors.Count} sensors");
            foreach (var h in hardware)
                Log($"  HW: {h.Name} ({h.HardwareType})");

            // Emit discovery
            EmitJson(new BridgeMessage
            {
                Type = "discovery",
                Sensors = sensors,
                Hardware = hardware,
                SensorCount = sensors.Count,
                IsElevated = IsElevated()
            });
            Log("Discovery message emitted");

            // ─── Polling Loop ───────────────────────────────────────────────
            var cts = new CancellationTokenSource();

            _ = Task.Run(() =>
            {
                try
                {
                    while (!cts.Token.IsCancellationRequested)
                    {
                        var line = Console.ReadLine();
                        if (line == null || line.Trim().Equals("quit", StringComparison.OrdinalIgnoreCase))
                        {
                            cts.Cancel();
                            break;
                        }
                    }
                }
                catch { }
            });

            Log("Entering polling loop...");
            int pollCount = 0;

            while (!cts.Token.IsCancellationRequested)
            {
                Thread.Sleep(pollIntervalMs);
                if (cts.Token.IsCancellationRequested) break;

                UpdateAllHardware(computer);

                var readings = CollectStableReadings(computer);

                pollCount++;
                if (pollCount <= 5 || pollCount % 60 == 0)
                    Log($"Poll #{pollCount}: {readings.Count} readings");

                EmitJson(new BridgeMessage
                {
                    Type = "readings",
                    Readings = readings,
                    Timestamp = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
                });
            }

            Log("Shutting down.");
        }
        catch (Exception ex)
        {
            Log($"FATAL: {ex.Message}\n{ex.StackTrace}");
            EmitJson(new BridgeMessage
            {
                Type = "error",
                Error = $"{ex.Message}\n{ex.InnerException?.Message}"
            });
        }
        finally
        {
            computer?.Close();
            _logWriter?.Close();
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // HARDWARE UPDATE
    // ═══════════════════════════════════════════════════════════════════════════

    static Computer CreateComputer()
    {
        return new Computer
        {
            IsCpuEnabled = true,
            IsGpuEnabled = true,
            IsMemoryEnabled = true,
            IsMotherboardEnabled = true,
            IsStorageEnabled = true,
            IsNetworkEnabled = true,
            IsBatteryEnabled = true,
            IsPsuEnabled = true,
            IsControllerEnabled = true
        };
    }

    static void UpdateAllHardware(Computer computer)
    {
        foreach (var hw in computer.Hardware)
            UpdateHardwareRecursive(hw);
    }

    static void UpdateHardwareRecursive(IHardware hardware)
    {
        hardware.Update();
        foreach (var sub in hardware.SubHardware)
            UpdateHardwareRecursive(sub);
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // SENSOR COLLECTION
    // ═══════════════════════════════════════════════════════════════════════════

    static void CollectAllHardware(Computer computer, List<SensorInfoDto> sensors, List<HardwareInfoDto> hardware)
    {
        foreach (var hw in computer.Hardware)
            CollectHardwareRecursive(hw, sensors, hardware);
    }

    static void CollectHardwareRecursive(IHardware hw, List<SensorInfoDto> sensors, List<HardwareInfoDto> hardware)
    {
        hardware.Add(new HardwareInfoDto
        {
            Identifier = hw.Identifier.ToString(),
            Name = hw.Name,
            HardwareType = hw.HardwareType.ToString()
        });

        foreach (var sensor in hw.Sensors)
        {
            sensors.Add(new SensorInfoDto
            {
                Id = MakeSensorId(sensor.Identifier.ToString()),
                Name = sensor.Name,
                SensorType = sensor.SensorType.ToString(),
                Identifier = sensor.Identifier.ToString(),
                Parent = hw.Identifier.ToString(),
                HardwareName = hw.Name,
                Category = CategorizeHardware(hw.HardwareType)
            });
        }

        foreach (var sub in hw.SubHardware)
            CollectHardwareRecursive(sub, sensors, hardware);
    }

    /// <summary>
    /// Collects readings with stability tracking.
    /// - Filters out NaN, Infinity, and invalid zero values
    /// - Tracks valid read counts per sensor
    /// - Uses last known valid value if current read is invalid
    /// - Only reports sensors that have had at least MinStableReads valid readings
    /// </summary>
    static List<SensorReadingDto> CollectStableReadings(Computer computer)
    {
        var readings = new List<SensorReadingDto>();
        CollectStableReadingsRecursive(computer.Hardware, readings);
        return readings;
    }

    static void CollectStableReadingsRecursive(IEnumerable<IHardware> hardwareList, List<SensorReadingDto> readings)
    {
        foreach (var hw in hardwareList)
        {
            foreach (var sensor in hw.Sensors)
            {
                var id = MakeSensorId(sensor.Identifier.ToString());
                double value;
                bool currentValid = IsValidSensorValue(sensor.Value, sensor.SensorType);

                if (currentValid)
                {
                    value = Math.Round(sensor.Value!.Value, 1);
                    _lastValidValues[id] = value;
                    _validReadCounts[id] = _validReadCounts.GetValueOrDefault(id, 0) + 1;
                }
                else if (_lastValidValues.TryGetValue(id, out double lastValid))
                {
                    // Use last known valid value
                    value = lastValid;
                }
                else
                {
                    // No valid value ever recorded — skip this sensor
                    continue;
                }

                // Only emit if sensor has stabilized (at least MinStableReads valid reads)
                if (_validReadCounts.GetValueOrDefault(id, 0) < MinStableReads)
                    continue;

                readings.Add(new SensorReadingDto
                {
                    SensorId = id,
                    Value = value,
                    SensorType = sensor.SensorType.ToString(),
                    Min = sensor.Min.HasValue && IsValidFloat(sensor.Min.Value) ? Math.Round(sensor.Min.Value, 1) : null,
                    Max = sensor.Max.HasValue && IsValidFloat(sensor.Max.Value) ? Math.Round(sensor.Max.Value, 1) : null
                });
            }

            CollectStableReadingsRecursive(hw.SubHardware, readings);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // VALIDATION
    // ═══════════════════════════════════════════════════════════════════════════

    /// <summary>
    /// Checks if a sensor value is valid (not NaN, not Infinity, and not
    /// an invalid zero for sensor types that should always be non-zero).
    /// </summary>
    static bool IsValidSensorValue(float? value, SensorType sensorType)
    {
        if (!value.HasValue) return false;
        if (float.IsNaN(value.Value)) return false;
        if (float.IsInfinity(value.Value)) return false;

        // For temperature and clock sensors, 0.0 is almost always invalid
        // (no CPU runs at 0°C or 0 MHz while powered on)
        if (sensorType == SensorType.Temperature && value.Value <= 0.0f) return false;
        if (sensorType == SensorType.Clock && value.Value <= 0.0f) return false;

        // For power, 0.0 can be valid (idle) but negative is not
        if (sensorType == SensorType.Power && value.Value < 0.0f) return false;

        // Sanity bounds
        if (sensorType == SensorType.Temperature && value.Value > 200.0f) return false;
        if (sensorType == SensorType.Clock && value.Value > 10000.0f) return false;

        return true;
    }

    static bool IsValidFloat(float value)
    {
        return !float.IsNaN(value) && !float.IsInfinity(value);
    }

    /// <summary>
    /// Finds the first valid CPU temperature reading (for warm-up progress tracking).
    /// </summary>
    static float? FindFirstValidCpuTemp(Computer computer)
    {
        foreach (var hw in computer.Hardware)
        {
            if (hw.HardwareType == HardwareType.Cpu)
            {
                foreach (var sensor in hw.Sensors)
                {
                    if (sensor.SensorType == SensorType.Temperature &&
                        IsValidSensorValue(sensor.Value, sensor.SensorType))
                    {
                        return sensor.Value!.Value;
                    }
                }
            }
        }
        return null;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // HELPERS
    // ═══════════════════════════════════════════════════════════════════════════

    static string CategorizeHardware(HardwareType type)
    {
        return type switch
        {
            HardwareType.Cpu => "CPU",
            HardwareType.GpuNvidia => "GPU",
            HardwareType.GpuAmd => "GPU",
            HardwareType.GpuIntel => "GPU",
            HardwareType.Storage => "Storage",
            HardwareType.Motherboard => "Motherboard",
            HardwareType.SuperIO => "Motherboard",
            HardwareType.EmbeddedController => "Motherboard",
            HardwareType.Memory => "Other",
            HardwareType.Network => "Other",
            HardwareType.Psu => "Other",
            HardwareType.Battery => "Other",
            _ => "Other"
        };
    }

    static string MakeSensorId(string identifier)
    {
        return identifier
            .Replace("/", "-")
            .Replace("\\", "-")
            .Trim('-')
            .ToLowerInvariant();
    }

    static string GetUnit(SensorType type)
    {
        return type switch
        {
            SensorType.Temperature => "°C",
            SensorType.Fan => " RPM",
            SensorType.Voltage => " V",
            SensorType.Power => " W",
            SensorType.Clock => " MHz",
            SensorType.Load => " %",
            SensorType.Data => " GB",
            SensorType.SmallData => " MB",
            SensorType.Throughput => " B/s",
            _ => ""
        };
    }

    static bool IsElevated()
    {
        try
        {
            using var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
            var principal = new System.Security.Principal.WindowsPrincipal(identity);
            return principal.IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
        }
        catch { return false; }
    }

    static void EmitJson(BridgeMessage msg)
    {
        Console.WriteLine(JsonSerializer.Serialize(msg, JsonOptions));
        Console.Out.Flush();
    }

    static void Log(string message)
    {
        var timestamp = DateTime.Now.ToString("HH:mm:ss.fff");
        var line = $"[{timestamp}] {message}";
        _logWriter?.WriteLine(line);
        Console.Error.WriteLine(line);
    }
}

// ─── DTOs ───────────────────────────────────────────────────────────────────

class BridgeMessage
{
    public string Type { get; set; } = "";
    public List<SensorInfoDto>? Sensors { get; set; }
    public List<HardwareInfoDto>? Hardware { get; set; }
    public List<SensorReadingDto>? Readings { get; set; }
    public int? SensorCount { get; set; }
    public long? Timestamp { get; set; }
    public string? Error { get; set; }
    public bool? IsElevated { get; set; }
}

class SensorInfoDto
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string SensorType { get; set; } = "";
    public string Identifier { get; set; } = "";
    public string Parent { get; set; } = "";
    public string HardwareName { get; set; } = "";
    public string Category { get; set; } = "";
}

class HardwareInfoDto
{
    public string Identifier { get; set; } = "";
    public string Name { get; set; } = "";
    public string HardwareType { get; set; } = "";
}

class SensorReadingDto
{
    public string SensorId { get; set; } = "";
    public double Value { get; set; }
    public string SensorType { get; set; } = "";
    public double? Min { get; set; }
    public double? Max { get; set; }
}
