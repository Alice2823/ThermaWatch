using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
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
/// Intel 12th Gen / Hybrid CPU Compatibility:
///   Intel Alder Lake / Raptor Lake CPUs expose temperatures via:
///     - "CPU Package" sensor on the CPU hardware node
///     - "Core #N" (P-cores) and "Core #N" (E-cores, numbered higher)
///     - "CPU Package" may also appear on the EmbeddedController or SuperIO node
///   This bridge handles ALL of these via intelligent categorization.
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
    static readonly NvidiaNvmlReader _nvidiaNvml = new();

    // ─── TCP IPC (cross-UAC-boundary communication) ──────────────────────────
    // When launched with --port <N>, the bridge connects to 127.0.0.1:N
    // and sends JSON over the stream instead of stdout.
    static TcpClient? _tcpClient;
    static StreamWriter? _tcpWriter;
    static StreamReader? _tcpReader;

    /// <summary>
    /// Tracks last known valid value per sensor for stability.
    /// If a sensor returns NaN/0/Infinity, we use the last valid value.
    /// </summary>
    static readonly Dictionary<string, double> _lastValidValues = new();

    /// <summary>
    /// Tracks how many valid reads each sensor has had.
    /// Temperature sensors need at least 1 valid read; other sensors need 2.
    /// </summary>
    static readonly Dictionary<string, int> _validReadCounts = new();

    /// <summary>Minimum valid reads before a sensor is considered stable (non-temperature).</summary>
    const int MinStableReads = 2;

    /// <summary>Minimum valid reads before a temperature sensor is considered stable.</summary>
    const int MinTempStableReads = 1;

    /// <summary>Number of warm-up cycles for Ryzen SMU initialization.</summary>
    const int WarmUpCycles = 5;

    /// <summary>Delay between warm-up cycles (ms).</summary>
    const int WarmUpDelayMs = 500;

    /// <summary>
    /// CPU-related keywords for ACPI/EmbeddedController/SuperIO temperature sensor categorization.
    /// Used to find CPU temperatures from non-CPU hardware nodes (e.g., motherboard, EC).
    /// </summary>
    static readonly string[] CpuTempKeywords = [
        "cpu package",
        "cpu",
        "core",
        "peci",
        "tctl",
        "tdie",
        "ccd",
        "soc",
        "package",
        "thermal zone",
        "tz0",
        "tz1",
        "tz2",
        "acpitz",
        "core max",
    ];

    /// <summary>
    /// Storage-related keywords for ACPI/EmbeddedController/SuperIO temperature sensor categorization.
    /// Used to find Storage temperatures from non-Storage hardware nodes (e.g., motherboard, EC).
    /// </summary>
    static readonly string[] StorageTempKeywords = [
        "hdd",
        "ssd",
        "nvme",
        "drive",
        "storage",
        "sata",
        "disk"
    ];


    static void Main(string[] args)
    {
        bool testMode = args.Contains("--test");
        int pollIntervalMs = 1000;
        int tcpPort = 0;

        // Parse arguments: poll interval (numeric), --port N, --test
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i].Equals("--port", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
            {
                int.TryParse(args[i + 1], out tcpPort);
                i++; // skip value
            }
            else if (int.TryParse(args[i], out int interval))
            {
                pollIntervalMs = Math.Max(500, Math.Min(10000, interval));
            }
        }

        // Setup file logging first so we capture TCP connection attempts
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

        // ─── TCP IPC Setup ────────────────────────────────────────────────────
        if (tcpPort > 0)
        {
            int maxAttempts = 10;
            int attemptDelayMs = 300;
            bool connected = false;

            for (int attempt = 1; attempt <= maxAttempts; attempt++)
            {
                try
                {
                    Log($"[BRIDGE] TCP connection attempt {attempt}/{maxAttempts} to 127.0.0.1:{tcpPort}...");
                    _tcpClient = new TcpClient();
                    _tcpClient.Connect("127.0.0.1", tcpPort);
                    var stream = _tcpClient.GetStream();
                    _tcpWriter = new StreamWriter(stream, System.Text.Encoding.UTF8) { AutoFlush = true, NewLine = "\n" };
                    _tcpReader = new StreamReader(stream, System.Text.Encoding.UTF8);
                    connected = true;
                    Log($"[BRIDGE] TCP connection established successfully on attempt {attempt}");
                    break;
                }
                catch (Exception ex)
                {
                    Log($"[BRIDGE] TCP connection attempt {attempt} failed: {ex.Message}");
                    _tcpClient?.Close();
                    _tcpClient = null;
                    _tcpWriter = null;
                    _tcpReader = null;
                    
                    if (attempt < maxAttempts)
                    {
                        Thread.Sleep(attemptDelayMs);
                    }
                }
            }

            if (!connected)
            {
                Log($"[BRIDGE] TCP connection to port {tcpPort} failed completely after {maxAttempts} attempts. Falling back to stdout mode.");
            }
        }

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

            // Check if CPU temps are valid yet
            var cpuTemp = FindFirstValidCpuTemp(computer);
            if (cpuTemp.HasValue)
                Console.WriteLine($" — CPU temp: {cpuTemp.Value:F1}°C ✓");
            else
                Console.WriteLine(" — CPU temp: not yet available");

            if (i < WarmUpCycles - 1)
                Thread.Sleep(WarmUpDelayMs);
        }
        Console.WriteLine($"       ✓ Warm-up complete ({sw.ElapsedMilliseconds}ms)");

        Console.WriteLine("[4/5] Detecting CPU specifics...");
        DetectCpuFeatures(computer);

        Console.WriteLine("[5/5] Enumerating all sensors...");
        Console.WriteLine();

        int totalSensors = 0;
        int totalHardware = 0;
        int invalidSensors = 0;
        int tempSensors = 0;

        foreach (var hw in computer.Hardware)
        {
            totalHardware++;
            PrintHardware(hw, "", ref totalSensors, ref totalHardware, ref invalidSensors, ref tempSensors);
        }

        Console.WriteLine();
        Console.WriteLine($"═══════════════════════════════════════════════════════════");
        Console.WriteLine($"  Total hardware items:  {totalHardware}");
        Console.WriteLine($"  Total sensors:         {totalSensors}");
        Console.WriteLine($"  Temperature sensors:   {tempSensors}");
        Console.WriteLine($"  Invalid (NaN/null):    {invalidSensors}");
        Console.WriteLine($"  Valid sensors:         {totalSensors - invalidSensors}");
        Console.WriteLine($"  Scan duration:         {sw.ElapsedMilliseconds}ms");
        Console.WriteLine($"═══════════════════════════════════════════════════════════");

        computer.Close();
    }

    static void DetectCpuFeatures(Computer computer)
    {
        bool hasTctl = false, hasCcd = false, hasSoc = false, hasPackage = false, hasPeci = false;
        bool isApu = false;
        string cpuName = "";

        foreach (var hw in computer.Hardware)
        {
            if (hw.HardwareType == HardwareType.Cpu)
            {
                cpuName = hw.Name;
                foreach (var sensor in hw.Sensors)
                {
                    var name = sensor.Name.ToLowerInvariant();
                    if (sensor.SensorType == SensorType.Temperature)
                    {
                        if (name.Contains("tctl") || name.Contains("tdie")) hasTctl = true;
                        if (name.Contains("ccd")) hasCcd = true;
                        if (name.Contains("soc")) hasSoc = true;
                        if (name.Contains("package")) hasPackage = true;
                        if (name.Contains("peci")) hasPeci = true;
                    }
                }
            }
            if (hw.HardwareType == HardwareType.GpuAmd && hw.Name.ToLowerInvariant().Contains("vega"))
                isApu = true;
        }

        Console.WriteLine($"       CPU: {cpuName}");
        Console.WriteLine($"       Tctl/Tdie: {(hasTctl ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       CPU Package: {(hasPackage ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       PECI: {(hasPeci ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       CCD sensors: {(hasCcd ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       SoC sensor: {(hasSoc ? "✓ detected" : "✗ not found")}");
        Console.WriteLine($"       APU mode: {(isApu ? "✓ Vega iGPU detected" : "discrete GPU")}");
    }

    static void PrintHardware(IHardware hw, string indent, ref int totalSensors, ref int totalHardware, ref int invalidSensors, ref int tempSensors)
    {
        Console.WriteLine($"{indent}┌─ {hw.HardwareType}: {hw.Name}");
        Console.WriteLine($"{indent}│  Identifier: {hw.Identifier}");
        Console.WriteLine($"{indent}│  Sensors: {hw.Sensors.Length}");

        foreach (var sensor in hw.Sensors)
        {
            totalSensors++;
            if (sensor.SensorType == SensorType.Temperature) tempSensors++;
            bool isValid = IsValidSensorValue(sensor.Value, sensor.SensorType);
            string valueStr = sensor.Value.HasValue ? $"{sensor.Value.Value:F1}" : "null";
            string unit = GetUnit(sensor.SensorType);
            string category = CategorizeSensor(hw, sensor.SensorType);
            string flag = isValid ? "" : " ⚠ INVALID";
            if (!isValid) invalidSensors++;
            Console.WriteLine($"{indent}│    [{sensor.SensorType}] [{category}] {sensor.Name} = {valueStr}{unit}{flag}");
        }

        foreach (var sub in hw.SubHardware)
        {
            totalHardware++;
            sub.Update();
            PrintHardware(sub, indent + "│  ", ref totalSensors, ref totalHardware, ref invalidSensors, ref tempSensors);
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

            // ─── Warm-Up Phase ────────────────────────────────────────────────
            // AMD Ryzen SMU sensors require multiple update cycles.
            // Intel CPUs also benefit from warm-up to stabilize DTS readings.
            Log($"Starting warm-up phase ({WarmUpCycles} cycles)...");
            sw.Restart();

            for (int i = 0; i < WarmUpCycles; i++)
            {
                UpdateAllHardware(computer);

                var cpuTemp = FindFirstValidCpuTemp(computer);
                Log($"  Warm-up {i + 1}/{WarmUpCycles}: CPU temp = {(cpuTemp.HasValue ? $"{cpuTemp.Value:F1}°C" : "N/A")}");

                // If we got a valid CPU temp, we can shorten remaining warm-up
                if (cpuTemp.HasValue && cpuTemp.Value > 5 && i >= 2)
                {
                    Log("  Early warm-up exit — valid CPU temp detected");
                    break;
                }

                if (i < WarmUpCycles - 1)
                    Thread.Sleep(WarmUpDelayMs);
            }
            Log($"Warm-up completed in {sw.ElapsedMilliseconds}ms");

            // ─── Discovery ────────────────────────────────────────────────────
            Log("Enumerating sensors...");
            var sensors = new List<SensorInfoDto>();
            var hardware = new List<HardwareInfoDto>();
            CollectAllHardware(computer, sensors, hardware);

            Log($"Discovery: {hardware.Count} hardware, {sensors.Count} sensors");

            // Log all hardware items
            foreach (var h in hardware)
                Log($"  HW: {h.Name} ({h.HardwareType})");

            // Log ALL temperature sensors found with details
            var tempSensors = sensors.Where(s => s.SensorType == "Temperature").ToList();
            Log($"  Temperature sensors found: {tempSensors.Count}");
            foreach (var ts in tempSensors)
                Log($"    TEMP: [{ts.Category}] [{ts.HardwareName}] {ts.Name} (id={ts.Id})");

            if (tempSensors.Count == 0)
                Log("  WARNING: No temperature sensors found! Check admin rights and LHM support.");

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

            // ─── Polling Loop ─────────────────────────────────────────────────
            var cts = new CancellationTokenSource();

            _ = Task.Run(() =>
            {
                try
                {
                    while (!cts.Token.IsCancellationRequested)
                    {
                        // Read commands from TCP stream if connected, else from stdin
                        string? line = _tcpReader != null
                            ? _tcpReader.ReadLine()
                            : Console.ReadLine();

                        if (line == null || line.Trim().Equals("quit", StringComparison.OrdinalIgnoreCase))
                        {
                            cts.Cancel();
                            break;
                        }
                    }
                }
                catch { cts.Cancel(); }
            });

            Log("Entering polling loop...");
            int pollCount = 0;

            while (!cts.Token.IsCancellationRequested)
            {
                Thread.Sleep(pollIntervalMs);
                if (cts.Token.IsCancellationRequested) break;

                UpdateAllHardware(computer);

                var nvidiaOverrides = _nvidiaNvml.ReadSensorOverrides(computer);
                var readings = CollectStableReadings(computer, nvidiaOverrides);

                pollCount++;

                // Log temperature sensor readings for the first 3 polls, then every 60
                if (pollCount <= 3 || pollCount % 60 == 0)
                {
                    var tempReadings = readings.Where(r => r.SensorType == "Temperature").ToList();
                    Log($"Poll #{pollCount}: {readings.Count} total readings, {tempReadings.Count} temperature readings");
                    foreach (var tr in tempReadings)
                        Log($"  TEMP READING: [{tr.SensorId}] = {tr.Value:F1}°C");

                    if (tempReadings.Count == 0 && pollCount <= 3)
                        Log("  WARNING: No temperature readings yet — sensors may still be stabilizing");
                }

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
            _nvidiaNvml.Dispose();
            _logWriter?.Close();
            try { _tcpWriter?.Close(); } catch { }
            try { _tcpClient?.Close(); } catch { }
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
            if (sensor.SensorType == SensorType.Temperature)
            {
                var nameLower = sensor.Name.ToLowerInvariant();
                if (nameLower.Contains("critical") || 
                    nameLower.Contains("limit") || 
                    nameLower.Contains("trip") || 
                    nameLower.Contains("threshold") ||
                    nameLower.Contains("warning") ||
                    nameLower.Contains("tjmax"))
                {
                    continue;
                }
            }

            var category = CategorizeSensor(hw, sensor.SensorType, sensor.Name);
            sensors.Add(new SensorInfoDto
            {
                Id = MakeSensorId(sensor.Identifier.ToString()),
                Name = sensor.Name,
                SensorType = sensor.SensorType.ToString(),
                Identifier = sensor.Identifier.ToString(),
                Parent = hw.Identifier.ToString(),
                HardwareName = hw.Name,
                HardwareType = hw.HardwareType.ToString(),
                Category = category
            });
        }

        foreach (var sub in hw.SubHardware)
            CollectHardwareRecursive(sub, sensors, hardware);
    }

    /// <summary>
    /// Collects readings with stability tracking.
    ///
    /// KEY FIXES vs. old version:
    /// - Temperature sensors only need 1 valid read (MinTempStableReads=1) to report.
    ///   The old MinStableReads=2 requirement caused the FIRST valid temp reading to be
    ///   silently dropped, which is particularly painful when readings stabilize slowly.
    /// - The temperature validity check now allows values > -100°C and < 200°C.
    ///   The old check rejected 0.0 which is a valid initial value on some platforms.
    /// - Uses last known valid value if current read is temporarily invalid.
    /// </summary>
    static List<SensorReadingDto> CollectStableReadings(
        Computer computer,
        IReadOnlyDictionary<string, double>? sensorOverrides = null)
    {
        var readings = new List<SensorReadingDto>();
        CollectStableReadingsRecursive(computer.Hardware, readings, sensorOverrides);
        return readings;
    }

    static void CollectStableReadingsRecursive(
        IEnumerable<IHardware> hardwareList,
        List<SensorReadingDto> readings,
        IReadOnlyDictionary<string, double>? sensorOverrides)
    {
        foreach (var hw in hardwareList)
        {
            foreach (var sensor in hw.Sensors)
            {
                if (sensor.SensorType == SensorType.Temperature)
                {
                    var nameLower = sensor.Name.ToLowerInvariant();
                    if (nameLower.Contains("critical") || 
                        nameLower.Contains("limit") || 
                        nameLower.Contains("trip") || 
                        nameLower.Contains("threshold") ||
                        nameLower.Contains("warning") ||
                        nameLower.Contains("tjmax"))
                    {
                        continue;
                    }
                }

                var id = MakeSensorId(sensor.Identifier.ToString());
                double value;
                float? currentValue = sensorOverrides != null &&
                    sensorOverrides.TryGetValue(id, out double overrideValue)
                        ? (float)overrideValue
                        : sensor.Value;
                bool currentValid = IsValidSensorValue(currentValue, sensor.SensorType);
                bool isTemp = sensor.SensorType == SensorType.Temperature;

                if (currentValid)
                {
                    value = Math.Round(currentValue!.Value, 1);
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

                // Temperature sensors only need 1 valid read; all others need MinStableReads
                int minReads = isTemp ? MinTempStableReads : MinStableReads;
                if (_validReadCounts.GetValueOrDefault(id, 0) < minReads)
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

            CollectStableReadingsRecursive(hw.SubHardware, readings, sensorOverrides);
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // VALIDATION
    // ═══════════════════════════════════════════════════════════════════════════

    /// <summary>
    /// Checks if a sensor value is valid.
    ///
    /// FIXED vs. old version:
    /// - Temperature sensors: allow values from -100°C to 200°C.
    ///   The old check rejected anything &lt;= 0.0°C which would drop valid 0.1°C readings
    ///   or pre-warmed sensor readings right at room temperature bounds.
    /// - Clock sensors: still reject 0.0 (no CPU runs at 0 MHz while powered on).
    /// - Power: still reject negative values.
    /// </summary>
    static bool IsValidSensorValue(float? value, SensorType sensorType)
    {
        if (!value.HasValue) return false;
        if (float.IsNaN(value.Value)) return false;
        if (float.IsInfinity(value.Value)) return false;

        // Temperature: allow -100°C to 200°C
        // (some ACPI zones report 0°C when inactive, which is valid)
        if (sensorType == SensorType.Temperature)
        {
            if (value.Value < -100.0f) return false;
            if (value.Value > 200.0f) return false;
            return true;
        }

        // For clock sensors, 0.0 is always invalid (CPU can't be at 0 MHz)
        if (sensorType == SensorType.Clock && value.Value <= 0.0f) return false;
        if (sensorType == SensorType.Clock && value.Value > 10000.0f) return false;

        // For power, 0.0 can be valid (idle) but negative is not
        if (sensorType == SensorType.Power && value.Value < 0.0f) return false;

        return true;
    }

    static bool IsValidFloat(float value)
    {
        return !float.IsNaN(value) && !float.IsInfinity(value);
    }

    /// <summary>
    /// Finds the first valid CPU temperature reading (for warm-up progress tracking).
    /// Searches both CPU hardware nodes AND motherboard/EC nodes for CPU-labeled temp sensors.
    /// </summary>
    static float? FindFirstValidCpuTemp(Computer computer)
    {
        // First, try the actual CPU hardware node
        foreach (var hw in computer.Hardware)
        {
            if (hw.HardwareType == HardwareType.Cpu)
            {
                // Prioritize "CPU Package" sensor
                foreach (var sensor in hw.Sensors)
                {
                    if (sensor.SensorType == SensorType.Temperature &&
                        sensor.Name.Contains("Package", StringComparison.OrdinalIgnoreCase) &&
                        IsValidSensorValue(sensor.Value, sensor.SensorType))
                    {
                        return sensor.Value!.Value;
                    }
                }
                // Fallback to any valid temperature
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

        // Fallback: look for CPU-labeled temperatures on any hardware
        foreach (var hw in computer.Hardware)
        {
            foreach (var sensor in hw.Sensors)
            {
                if (sensor.SensorType == SensorType.Temperature &&
                    IsCpuTemperatureSensor(sensor.Name) &&
                    IsValidSensorValue(sensor.Value, sensor.SensorType))
                {
                    return sensor.Value!.Value;
                }
            }
        }

        return null;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // CATEGORIZATION
    // ═══════════════════════════════════════════════════════════════════════════

    /// <summary>
    /// Determines the category of a sensor based on hardware type and sensor name.
    ///
    /// KEY FEATURE: Sensors on SuperIO, EmbeddedController, and Motherboard hardware nodes
    /// that have CPU-related names (e.g. "CPU Package", "PECI 0", "Core Max", "ACPI TZ0")
    /// are re-categorized as "CPU" so the frontend correctly picks them up as CPU temperatures.
    ///
    /// This is critical for:
    ///   - Intel 12th/13th Gen laptops where CPU Package may be on the EC node
    ///   - Systems where LHM cannot access ring-0 CPU registers (non-admin mode)
    ///   - ACPI thermal zone fallback on any platform
    /// </summary>
    static string CategorizeSensor(IHardware hw, SensorType sensorType, string sensorName = "")
    {
        // Direct CPU hardware — always CPU
        if (hw.HardwareType == HardwareType.Cpu)
            return "CPU";

        // Direct GPU hardware
        if (hw.HardwareType == HardwareType.GpuNvidia ||
            hw.HardwareType == HardwareType.GpuAmd ||
            hw.HardwareType == HardwareType.GpuIntel)
            return "GPU";

        // Storage
        if (hw.HardwareType == HardwareType.Storage)
            return "Storage";

        // For temperature sensors on non-CPU/non-Storage hardware, check the sensor name
        // to see if it's CPU or storage-related (e.g., on SuperIO, EmbeddedController, Motherboard)
        if (sensorType == SensorType.Temperature && !string.IsNullOrEmpty(sensorName))
        {
            if (IsCpuTemperatureSensor(sensorName))
                return "CPU";
            if (IsStorageTemperatureSensor(sensorName))
                return "Storage";
        }

        // Motherboard-family hardware
        if (hw.HardwareType == HardwareType.Motherboard ||
            hw.HardwareType == HardwareType.SuperIO ||
            hw.HardwareType == HardwareType.EmbeddedController)
            return "Motherboard";

        // Memory, Network, Battery, PSU
        if (hw.HardwareType == HardwareType.Memory) return "Other";
        if (hw.HardwareType == HardwareType.Network) return "Other";
        if (hw.HardwareType == HardwareType.Psu) return "Other";
        if (hw.HardwareType == HardwareType.Battery) return "Other";

        return "Other";
    }

    /// <summary>
    /// Checks if a temperature sensor name refers to a CPU temperature.
    /// Uses case-insensitive substring matching against known CPU-related keywords.
    /// </summary>
    static bool IsCpuTemperatureSensor(string sensorName)
    {
        var nameLower = sensorName.ToLowerInvariant();
        foreach (var keyword in CpuTempKeywords)
        {
            if (nameLower.Contains(keyword))
                return true;
        }
        return false;
    }

    /// <summary>
    /// Checks if a temperature sensor name refers to a storage (HDD/SSD/NVMe) temperature.
    /// Uses case-insensitive substring matching against known storage-related keywords.
    /// </summary>
    static bool IsStorageTemperatureSensor(string sensorName)
    {
        var nameLower = sensorName.ToLowerInvariant();
        foreach (var keyword in StorageTempKeywords)
        {
            if (nameLower.Contains(keyword))
                return true;
        }
        return false;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // HELPERS
    // ═══════════════════════════════════════════════════════════════════════════

    internal static string MakeSensorId(string identifier)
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
        msg.Pid ??= Environment.ProcessId;
        var json = JsonSerializer.Serialize(msg, JsonOptions);
        if (_tcpWriter != null)
        {
            try
            {
                _tcpWriter.WriteLine(json);
            }
            catch (Exception ex)
            {
                // TCP broken — log but don't crash; Rust will detect disconnect
                Console.Error.WriteLine($"[BRIDGE] TCP write failed: {ex.Message}");
            }
        }
        else
        {
            Console.WriteLine(json);
            Console.Out.Flush();
        }
    }

    internal static void Log(string message)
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
    public int? Pid { get; set; }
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
    public string HardwareType { get; set; } = "";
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
