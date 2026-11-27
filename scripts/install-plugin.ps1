$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $env:USERPROFILE ".gemini\config\plugins\app-snap"

Write-Host "Building native helper, UI, and MCP server..."
powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root "scripts\build-native.ps1")
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Push-Location $root
try {
    node scripts/build-ui.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    node scripts/build-server.mjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
finally {
    Pop-Location
}

Write-Host "Installing plugin to $target..."
New-Item -ItemType Directory -Force -Path $target | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $target "bin") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $target "dist") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $target "assets") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $target "skills\snap") | Out-Null

Copy-Item -Force (Join-Path $root "plugin\plugin.json") (Join-Path $target "plugin.json")
Copy-Item -Force (Join-Path $root "plugin\mcp_config.json") (Join-Path $target "mcp_config.json")
Copy-Item -Force (Join-Path $root "plugin\assets\logo.svg") (Join-Path $target "assets\logo.svg")
Copy-Item -Force (Join-Path $root "plugin\skills\snap\SKILL.md") (Join-Path $target "skills\snap\SKILL.md")
Copy-Item -Force (Join-Path $root "bin\win-snap.exe") (Join-Path $target "bin\win-snap.exe")
Copy-Item -Force (Join-Path $root "dist\server.mjs") (Join-Path $target "dist\server.mjs")
Copy-Item -Force (Join-Path $root "dist\panel.html") (Join-Path $target "dist\panel.html")

Write-Host "Installed app-snap plugin to $target"
