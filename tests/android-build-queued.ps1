$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$qa = Join-Path $project '.qa'
New-Item -ItemType Directory -Path $qa -Force | Out-Null
$env:GRADLE_USER_HOME = Join-Path $qa 'gradle-home'
$env:ANDROID_USER_HOME = Join-Path $qa 'android-home'
$env:RADAM_KEYSTORE_PATH = Join-Path $qa 'no-release-key.jks'
$env:NEON_QA_KEYSTORE = Join-Path $qa 'emulator-only.jks'
$passFile = Join-Path $qa 'emulator-only.pass'
if ((Test-Path -LiteralPath $env:NEON_QA_KEYSTORE) -ne (Test-Path -LiteralPath $passFile)) {
    throw 'Incomplete isolated QA signing pair; existing files were left untouched.'
}
if (-not (Test-Path -LiteralPath $passFile)) {
    $randomBytes = [byte[]]::new(24)
    [Security.Cryptography.RandomNumberGenerator]::Fill($randomBytes)
    [IO.File]::WriteAllText($passFile, [Convert]::ToHexString($randomBytes))
    $env:NEON_QA_KEYPASS = [IO.File]::ReadAllText($passFile)
    & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -genkeypair -noprompt -keystore $env:NEON_QA_KEYSTORE `
        -storepass:env NEON_QA_KEYPASS -keypass:env NEON_QA_KEYPASS -alias neon-qa `
        -dname 'CN=Neon QA,O=Local Testing,C=US' -keyalg RSA -keysize 2048 -validity 365
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    $env:NEON_QA_KEYPASS = [IO.File]::ReadAllText($passFile)
}
Push-Location (Join-Path $project 'android')
try {
    $gradleArgs = @('--no-daemon', '--max-workers=2', '--init-script', (Join-Path $PSScriptRoot 'android-qa-init.gradle'), ':app:assembleDebug')
    if ($env:NEON_GRADLE_OFFLINE -eq '1') { $gradleArgs = @('--offline') + $gradleArgs }
    & .\gradlew.bat @gradleArgs
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
