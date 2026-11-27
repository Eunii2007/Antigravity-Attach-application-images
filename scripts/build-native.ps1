$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$csc = Get-ChildItem "C:\Windows\Microsoft.NET\Framework64\v4.0*\csc.exe" | Select-Object -First 1 -ExpandProperty FullName
if (-not $csc) {
    throw "csc.exe not found under C:\Windows\Microsoft.NET\Framework64"
}
$outDir = Join-Path $root "bin"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outExe = Join-Path $outDir "win-snap.exe"
$src = Join-Path $root "native\WinSnap.cs"
$manifest = Join-Path $root "native\win-snap.manifest"
& $csc /nologo /optimize+ /target:exe /win32manifest:$manifest /out:$outExe /reference:System.Drawing.dll /reference:System.Windows.Forms.dll $src
if ($LASTEXITCODE -ne 0) {
    throw "csc compilation failed with exit code $LASTEXITCODE"
}
Write-Host "Built $outExe"
