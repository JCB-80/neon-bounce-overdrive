$ErrorActionPreference = 'Stop'
$proofPath = '.qa\release-candidate-build.ok'
$apk = 'android\app\build\outputs\apk\debug\app-debug.apk'
if (-not (Test-Path -LiteralPath $proofPath) -or -not (Test-Path -LiteralPath $apk)) {
    throw 'The candidate build has not completed successfully.'
}
$proof = Get-Content -LiteralPath $proofPath -Raw | ConvertFrom-Json
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash -ne $proof.apkSha256) {
    throw 'The candidate APK no longer matches the successful build.'
}
switch ($env:NEON_POST_BUILD_CHECK) {
    'ui' { & .\tests\play-queued.ps1 }
    'full' { & .\tests\fulltrack-queued.ps1 }
    'android' { & .\tests\android-virtual-queued.ps1 }
    'lobby' { & .\tests\lobby-art-queued.ps1 }
    default { throw 'Set NEON_POST_BUILD_CHECK to ui, full, android, or lobby.' }
}
exit $LASTEXITCODE
