using System.Runtime.InteropServices;
using LibreHardwareMonitor.Hardware;

namespace ThermaWatch.SensorBridge;

/// <summary>
/// Reads live NVIDIA metrics through the driver-level NVML API.
///
/// LibreHardwareMonitor primarily uses NVAPI for NVIDIA sensors. On some
/// Optimus laptop GPUs NVAPI can keep exposing its last valid payload after the
/// first read. NVML gives us a second live source for the common metrics, so we
/// overlay those values before emitting the one-second reading batch.
/// </summary>
sealed class NvidiaNvmlReader : IDisposable
{
    const int NvmlSuccess = 0;
    const uint NvmlTemperatureGpu = 0;
    const uint NvmlClockGraphics = 0;
    const uint NvmlClockSm = 1;
    const uint NvmlClockMemory = 2;
    const uint NvmlClockVideo = 3;

    readonly Dictionary<uint, IntPtr> _devices = new();

    IntPtr _libraryHandle;
    bool _initializationAttempted;
    bool _initialized;
    bool _loggedOverrides;
    bool _loggedDeviceFailure;

    NvmlShutdown? _shutdown;
    NvmlDeviceGetHandleByIndex? _getHandleByIndex;
    NvmlDeviceGetTemperature? _getTemperature;
    NvmlDeviceGetUtilizationRates? _getUtilizationRates;
    NvmlDeviceGetClockInfo? _getClockInfo;
    NvmlDeviceGetPowerUsage? _getPowerUsage;
    NvmlDeviceGetMemoryInfo? _getMemoryInfo;
    NvmlDeviceGetFanSpeed? _getFanSpeed;
    NvmlDeviceGetUtilization? _getEncoderUtilization;
    NvmlDeviceGetUtilization? _getDecoderUtilization;

    public IReadOnlyDictionary<string, double> ReadSensorOverrides(Computer computer)
    {
        var overrides = new Dictionary<string, double>();

        foreach (var hardware in computer.Hardware)
            CollectOverridesRecursive(hardware, overrides);

        if (!_loggedOverrides && overrides.Count > 0)
        {
            Program.Log($"[NVML] Applying {overrides.Count} live NVIDIA sensor overrides per poll.");
            _loggedOverrides = true;
        }

        return overrides;
    }

    void CollectOverridesRecursive(IHardware hardware, Dictionary<string, double> overrides)
    {
        if (hardware.HardwareType == HardwareType.GpuNvidia && EnsureInitialized())
        {
            if (TryGetDevice(hardware, out IntPtr device))
            {
                var snapshot = ReadSnapshot(device);

                foreach (var sensor in hardware.Sensors)
                {
                    if (TryGetOverride(sensor, snapshot, out double value))
                        overrides[Program.MakeSensorId(sensor.Identifier.ToString())] = value;
                }
            }
            else if (!_loggedDeviceFailure)
            {
                Program.Log($"[NVML] Could not resolve NVIDIA device for {hardware.Identifier}; using LibreHardwareMonitor values.");
                _loggedDeviceFailure = true;
            }
        }

        foreach (var subHardware in hardware.SubHardware)
            CollectOverridesRecursive(subHardware, overrides);
    }

    bool EnsureInitialized()
    {
        if (_initializationAttempted)
            return _initialized;

        _initializationAttempted = true;

        try
        {
            foreach (var candidate in GetLibraryCandidates())
            {
                if (NativeLibrary.TryLoad(candidate, out _libraryHandle))
                    break;
            }

            if (_libraryHandle == IntPtr.Zero)
            {
                Program.Log("[NVML] NVIDIA driver library not found; using LibreHardwareMonitor values.");
                return false;
            }

            var init = GetDelegate<NvmlInit>("nvmlInit_v2", "nvmlInit");
            _shutdown = GetDelegate<NvmlShutdown>("nvmlShutdown");
            _getHandleByIndex = GetDelegate<NvmlDeviceGetHandleByIndex>(
                "nvmlDeviceGetHandleByIndex_v2",
                "nvmlDeviceGetHandleByIndex");

            if (init == null || _getHandleByIndex == null || init() != NvmlSuccess)
            {
                Program.Log("[NVML] NVIDIA driver API could not initialize; using LibreHardwareMonitor values.");
                return false;
            }

            _getTemperature = GetDelegate<NvmlDeviceGetTemperature>("nvmlDeviceGetTemperature");
            _getUtilizationRates = GetDelegate<NvmlDeviceGetUtilizationRates>("nvmlDeviceGetUtilizationRates");
            _getClockInfo = GetDelegate<NvmlDeviceGetClockInfo>("nvmlDeviceGetClockInfo");
            _getPowerUsage = GetDelegate<NvmlDeviceGetPowerUsage>("nvmlDeviceGetPowerUsage");
            _getMemoryInfo = GetDelegate<NvmlDeviceGetMemoryInfo>("nvmlDeviceGetMemoryInfo");
            _getFanSpeed = GetDelegate<NvmlDeviceGetFanSpeed>("nvmlDeviceGetFanSpeed");
            _getEncoderUtilization = GetDelegate<NvmlDeviceGetUtilization>("nvmlDeviceGetEncoderUtilization");
            _getDecoderUtilization = GetDelegate<NvmlDeviceGetUtilization>("nvmlDeviceGetDecoderUtilization");

            _initialized = true;
            Program.Log("[NVML] NVIDIA live refresh initialized.");
            return true;
        }
        catch (Exception ex)
        {
            Program.Log($"[NVML] NVIDIA live refresh unavailable: {ex.Message}");
            return false;
        }
    }

    bool TryGetDevice(IHardware hardware, out IntPtr device)
    {
        device = IntPtr.Zero;

        if (!TryGetNvidiaIndex(hardware.Identifier.ToString(), out uint index))
            return false;

        if (_devices.TryGetValue(index, out device))
            return true;

        if (_getHandleByIndex == null ||
            _getHandleByIndex(index, out device) != NvmlSuccess ||
            device == IntPtr.Zero)
        {
            return false;
        }

        _devices[index] = device;
        return true;
    }

    NvmlSnapshot ReadSnapshot(IntPtr device)
    {
        var snapshot = new NvmlSnapshot();

        if (_getTemperature != null &&
            _getTemperature(device, NvmlTemperatureGpu, out uint temperature) == NvmlSuccess &&
            temperature <= 200)
        {
            snapshot.Temperature = temperature;
        }

        if (_getUtilizationRates != null &&
            _getUtilizationRates(device, out NvmlUtilization utilization) == NvmlSuccess)
        {
            snapshot.GpuUtilization = utilization.Gpu;
            snapshot.MemoryUtilization = utilization.Memory;
        }

        if (_getClockInfo != null)
        {
            snapshot.GraphicsClock = TryReadClock(device, NvmlClockGraphics);
            snapshot.SmClock = TryReadClock(device, NvmlClockSm);
            snapshot.MemoryClock = TryReadClock(device, NvmlClockMemory);
            snapshot.VideoClock = TryReadClock(device, NvmlClockVideo);
        }

        if (_getPowerUsage != null &&
            _getPowerUsage(device, out uint powerMilliwatts) == NvmlSuccess)
        {
            snapshot.Power = powerMilliwatts / 1000.0;
        }

        if (_getMemoryInfo != null &&
            _getMemoryInfo(device, out NvmlMemory memory) == NvmlSuccess &&
            memory.Total > 0)
        {
            snapshot.MemoryTotal = memory.Total / 1024.0 / 1024.0;
            snapshot.MemoryFree = memory.Free / 1024.0 / 1024.0;
            snapshot.MemoryUsed = memory.Used / 1024.0 / 1024.0;
            snapshot.MemoryLoad = memory.Used * 100.0 / memory.Total;
        }

        if (_getFanSpeed != null &&
            _getFanSpeed(device, out uint fanPercent) == NvmlSuccess)
        {
            snapshot.FanPercent = fanPercent;
        }

        snapshot.VideoUtilization = ReadVideoUtilization(device);

        return snapshot;
    }

    double? TryReadClock(IntPtr device, uint clockType)
    {
        return _getClockInfo != null &&
            _getClockInfo(device, clockType, out uint clockMhz) == NvmlSuccess
                ? clockMhz
                : null;
    }

    double? ReadVideoUtilization(IntPtr device)
    {
        double? encoder = TryReadUtilization(_getEncoderUtilization, device);
        double? decoder = TryReadUtilization(_getDecoderUtilization, device);

        if (encoder.HasValue && decoder.HasValue)
            return Math.Max(encoder.Value, decoder.Value);

        return encoder ?? decoder;
    }

    static double? TryReadUtilization(NvmlDeviceGetUtilization? reader, IntPtr device)
    {
        return reader != null &&
            reader(device, out uint utilization, out _) == NvmlSuccess
                ? utilization
                : null;
    }

    static bool TryGetOverride(ISensor sensor, NvmlSnapshot snapshot, out double value)
    {
        var name = sensor.Name.ToLowerInvariant();
        double? result = sensor.SensorType switch
        {
            SensorType.Temperature when name.Contains("core") => snapshot.Temperature,
            SensorType.Load when name.Contains("memory controller") ||
                                 name.Contains("frame buffer") => snapshot.MemoryUtilization,
            SensorType.Load when name == "gpu memory" => snapshot.MemoryLoad,
            SensorType.Load when name.Contains("video") => snapshot.VideoUtilization,
            SensorType.Load when name.Contains("core") => snapshot.GpuUtilization,
            SensorType.Clock when name.Contains("memory") => snapshot.MemoryClock,
            SensorType.Clock when name.Contains("shader") => snapshot.SmClock,
            SensorType.Clock when name.Contains("video") => snapshot.VideoClock,
            SensorType.Clock when name.Contains("core") => snapshot.GraphicsClock,
            SensorType.Power => snapshot.Power,
            SensorType.SmallData when name.Contains("memory free") => snapshot.MemoryFree,
            SensorType.SmallData when name.Contains("memory used") => snapshot.MemoryUsed,
            SensorType.SmallData when name.Contains("memory total") => snapshot.MemoryTotal,
            SensorType.Control when name.Contains("fan") => snapshot.FanPercent,
            _ => null
        };

        value = result.GetValueOrDefault();
        return result.HasValue;
    }

    static bool TryGetNvidiaIndex(string identifier, out uint index)
    {
        index = 0;
        var parts = identifier.Split('/', StringSplitOptions.RemoveEmptyEntries);
        return parts.Length >= 2 &&
            parts[^2].Equals("gpu-nvidia", StringComparison.OrdinalIgnoreCase) &&
            uint.TryParse(parts[^1], out index);
    }

    T? GetDelegate<T>(params string[] exportNames) where T : Delegate
    {
        foreach (var exportName in exportNames)
        {
            if (NativeLibrary.TryGetExport(_libraryHandle, exportName, out IntPtr address))
                return Marshal.GetDelegateForFunctionPointer<T>(address);
        }

        return null;
    }

    static IEnumerable<string> GetLibraryCandidates()
    {
        yield return "nvml.dll";

        var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if (!string.IsNullOrWhiteSpace(programFiles))
            yield return Path.Combine(programFiles, "NVIDIA Corporation", "NVSMI", "nvml.dll");

        var windowsDirectory = Environment.GetEnvironmentVariable("WINDIR");
        if (!string.IsNullOrWhiteSpace(windowsDirectory))
            yield return Path.Combine(windowsDirectory, "System32", "nvml.dll");
    }

    public void Dispose()
    {
        if (_initialized)
        {
            try { _shutdown?.Invoke(); } catch { }
        }

        if (_libraryHandle != IntPtr.Zero)
        {
            try { NativeLibrary.Free(_libraryHandle); } catch { }
            _libraryHandle = IntPtr.Zero;
        }

        _initialized = false;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct NvmlUtilization
    {
        public uint Gpu;
        public uint Memory;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct NvmlMemory
    {
        public ulong Total;
        public ulong Free;
        public ulong Used;
    }

    sealed class NvmlSnapshot
    {
        public double? Temperature { get; set; }
        public double? GpuUtilization { get; set; }
        public double? MemoryUtilization { get; set; }
        public double? GraphicsClock { get; set; }
        public double? SmClock { get; set; }
        public double? MemoryClock { get; set; }
        public double? VideoClock { get; set; }
        public double? Power { get; set; }
        public double? MemoryFree { get; set; }
        public double? MemoryUsed { get; set; }
        public double? MemoryTotal { get; set; }
        public double? MemoryLoad { get; set; }
        public double? FanPercent { get; set; }
        public double? VideoUtilization { get; set; }
    }

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlInit();

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlShutdown();

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetHandleByIndex(uint index, out IntPtr device);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetTemperature(IntPtr device, uint sensorType, out uint temperature);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetUtilizationRates(IntPtr device, out NvmlUtilization utilization);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetClockInfo(IntPtr device, uint clockType, out uint clockMhz);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetPowerUsage(IntPtr device, out uint powerMilliwatts);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetMemoryInfo(IntPtr device, out NvmlMemory memory);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetFanSpeed(IntPtr device, out uint fanPercent);

    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    delegate int NvmlDeviceGetUtilization(IntPtr device, out uint utilization, out uint samplingPeriodUs);
}
