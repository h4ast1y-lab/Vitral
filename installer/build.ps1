$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
  throw "Compilador C# não encontrado em $csc"
}

$iconScript = Join-Path $PSScriptRoot 'make-icon.ps1'
$iconPath = Join-Path $PSScriptRoot 'vitral.ico'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $iconScript -OutPath $iconPath

$launcherSrc = Join-Path $PSScriptRoot 'VitralLauncher.cs'
$launcherExe = Join-Path $root 'Vitral.exe'
Write-Output "Compilando $launcherExe..."
& $csc /nologo /optimize+ /target:winexe /platform:anycpu `
  "/win32icon:$iconPath" `
  "/out:$launcherExe" `
  /reference:System.Windows.Forms.dll `
  /reference:System.Drawing.dll `
  $launcherSrc
if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar Vitral.exe" }

$setupSrc = Join-Path $PSScriptRoot 'VitralSetup.cs'
$setupExe = Join-Path $root 'VitralSetup.exe'
Write-Output "Compilando $setupExe..."
& $csc /nologo /optimize+ /target:winexe /platform:anycpu `
  "/win32icon:$iconPath" `
  "/resource:$launcherExe,Vitral.exe" `
  "/out:$setupExe" `
  /reference:System.Windows.Forms.dll `
  /reference:System.Drawing.dll `
  /reference:System.IO.Compression.dll `
  /reference:System.IO.Compression.FileSystem.dll `
  /reference:System.Web.Extensions.dll `
  $setupSrc
if ($LASTEXITCODE -ne 0) { throw "Falha ao compilar VitralSetup.exe" }

Get-Item $launcherExe, $setupExe | Select-Object Name, Length, LastWriteTime
