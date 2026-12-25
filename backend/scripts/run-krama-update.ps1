$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$logDir = Join-Path $env:LOCALAPPDATA 'ArecaFarm'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$logFile = Join-Path $logDir 'krama-update.log'
Set-Location $repoRoot
"[$(Get-Date -Format o)] Starting Karnataka arecanut update" | Add-Content -LiteralPath $logFile
try {
  & node .\backend\scripts\update-krama-data.js *>> $logFile
  if ($LASTEXITCODE -ne 0) { throw "Updater exited with code $LASTEXITCODE" }
  "[$(Get-Date -Format o)] Update finished" | Add-Content -LiteralPath $logFile
} catch {
  "[$(Get-Date -Format o)] Update failed: $($_.Exception.Message)" | Add-Content -LiteralPath $logFile
  exit 1
}
