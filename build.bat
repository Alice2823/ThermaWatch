@echo off
title ThermaWatch Build System

echo ============================================
echo Building ThermaWatch...
echo ============================================

echo.
echo [1/5] Building SensorBridge...
cd sensor-bridge

dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true

if errorlevel 1 (
    echo SensorBridge build failed!
    pause
    exit /b 1
)

echo.
echo [2/5] Copying SensorBridge...

copy /Y "bin\Release\net8.0\win-x64\publish\ThermaWatch.SensorBridge.exe" "..\src-tauri\ThermaWatch.SensorBridge.exe"

if errorlevel 1 (
    echo Failed to copy SensorBridge!
    pause
    exit /b 1
)

cd ..

echo.
echo [3/5] Building Frontend...

call npm run build

if errorlevel 1 (
    echo Frontend build failed!
    pause
    exit /b 1
)

echo.
echo [4/5] Building Tauri App...

call npm run tauri build

if errorlevel 1 (
    echo Tauri build failed!
    pause
    exit /b 1
)

echo.
echo ============================================
echo BUILD COMPLETE
echo ============================================

echo.
echo Final build location:
echo src-tauri\target\release\bundle

pause