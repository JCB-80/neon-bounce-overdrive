$ErrorActionPreference = 'Stop'
& node .\tests\chart-contract.cjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& node .\tests\audio-rate-contract.cjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$env:NEON_GRADLE_OFFLINE = '1'
& .\tests\android-build-queued.ps1
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$apk = Join-Path (Get-Location).Path 'android\app\build\outputs\apk\debug\app-debug.apk'
$proof = @{ apkSha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash }
$proof | ConvertTo-Json | Set-Content -LiteralPath '.qa\release-candidate-build.ok' -Encoding utf8
exit 0
