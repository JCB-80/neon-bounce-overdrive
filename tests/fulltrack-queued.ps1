$ErrorActionPreference = 'Stop'
if ($env:NEON_FULL_PHASE -notin @('before', 'after')) { throw 'Set NEON_FULL_PHASE to before or after.' }
& node .\tests\pulse-fulltrack.cjs
exit $LASTEXITCODE
