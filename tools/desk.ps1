# Captura a área de trabalho da tela principal (minimiza as janelas por ~3 s e restaura).
# Uso: powershell -File tools/desk.ps1 -Out arquivo.png [-X 0 -Y 0 -W 1920 -H 1080] [-Scale 1] [-NoMinimize]
param([string]$Out, [int]$X = 0, [int]$Y = 0, [int]$W = 0, [int]$H = 0, [double]$Scale = 1, [switch]$NoMinimize)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$shell = New-Object -ComObject Shell.Application
if (-not $NoMinimize) { $shell.MinimizeAll(); Start-Sleep -Seconds 3 }
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
if ($W -le 0) { $W = $b.Width }
if ($H -le 0) { $H = $b.Height }
$bmp = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($X, $Y, 0, 0, (New-Object System.Drawing.Size $W, $H))
if ($Scale -ne 1) {
  $sw = [int]($W * $Scale); $sh = [int]($H * $Scale)
  $small = New-Object System.Drawing.Bitmap $bmp, $sw, $sh
  $small.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png); $small.Dispose()
} else { $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png) }
$g.Dispose(); $bmp.Dispose()
if (-not $NoMinimize) { $shell.UndoMinimizeALL() }
