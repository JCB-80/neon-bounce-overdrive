$ErrorActionPreference = 'Stop'
$emulator = Join-Path $env:ANDROID_HOME 'emulator\emulator.exe'
& $emulator -accel-check
exit $LASTEXITCODE
