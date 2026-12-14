$ErrorActionPreference = 'Stop'
$quaypinRoot = $PSScriptRoot
$quaypinNode = (Get-Command node).Source
$quaypinUrl = 'http://127.0.0.1:4173'
try { $quaypinRunning = (Invoke-WebRequest -Uri "$quaypinUrl/manifest.webmanifest" -TimeoutSec 2).Content -like '*QuayPin*' } catch { $quaypinRunning = $false }
if (-not $quaypinRunning) {
    Start-Process -FilePath $quaypinNode -ArgumentList ('"' + (Join-Path $quaypinRoot 'server.mjs') + '"') -WorkingDirectory $quaypinRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $quaypinRoot 'server.log') -RedirectStandardError (Join-Path $quaypinRoot 'server-error.log')
    Start-Sleep -Milliseconds 700
}
Start-Process $quaypinUrl
