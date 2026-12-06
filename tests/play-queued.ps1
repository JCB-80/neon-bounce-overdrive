$ErrorActionPreference = 'Stop'
if ($env:NEON_QA_PHASE -notin @('before', 'after')) { throw 'Set NEON_QA_PHASE to before or after.' }
& node .\tests\pulse-playback.cjs
exit $LASTEXITCODE
