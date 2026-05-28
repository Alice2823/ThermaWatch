@echo off
echo Building ThermaWatch Sensor Bridge...
echo.

cd sensor-bridge

echo [1/2] Restoring NuGet packages...
dotnet restore

echo.
echo [2/2] Publishing self-contained release...
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:PublishTrimmed=true

echo.
echo Done! Bridge exe at:
echo   sensor-bridge\bin\Release\net8.0\win-x64\publish\ThermaWatch.SensorBridge.exe
echo.
echo Copy this exe next to the ThermaWatch.exe for deployment.
pause
