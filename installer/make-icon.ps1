param(
  [string]$OutPath = (Join-Path $PSScriptRoot 'vitral.ico')
)

Add-Type -AssemblyName System.Drawing

function New-VitralBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  $pad = [Math]::Max(1, [int][Math]::Round($size * 0.06))
  $w = $size - ($pad * 2)
  $r = [Math]::Max(2, [int][Math]::Round($size * 0.22))

  $bgPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $bgPath.AddArc($pad, $pad, $d, $d, 180, 90)
  $bgPath.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
  $bgPath.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
  $bgPath.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
  $bgPath.CloseFigure()

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF($pad, $pad)),
    (New-Object System.Drawing.PointF(($pad + $w), ($pad + $w))),
    ([System.Drawing.Color]::FromArgb(255, 24, 22, 38)),
    ([System.Drawing.Color]::FromArgb(255, 14, 14, 24))
  )
  $g.FillPath($bgBrush, $bgPath)

  $g.SetClip($bgPath)

  $inset = $pad + [int][Math]::Round($w * 0.14)
  $inner = $w - [int][Math]::Round($w * 0.28)
  $gap = [Math]::Max(1, [int][Math]::Round($size * 0.05))
  $halfW = [int][Math]::Floor(($inner - $gap) / 2)
  $halfH = [int][Math]::Floor(($inner - $gap) / 2)
  $cr = [Math]::Max(1, [int][Math]::Round($size * 0.08))

  function Fill-Tile($x, $y, $tw, $th, $c1, $c2) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $td = [Math]::Min($cr * 2, [Math]::Min($tw, $th))
    $p.AddArc($x, $y, $td, $td, 180, 90)
    $p.AddArc($x + $tw - $td, $y, $td, $td, 270, 90)
    $p.AddArc($x + $tw - $td, $y + $th - $td, $td, $td, 0, 90)
    $p.AddArc($x, $y + $th - $td, $td, $td, 90, 90)
    $p.CloseFigure()
    $br = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
      (New-Object System.Drawing.PointF($x, $y)),
      (New-Object System.Drawing.PointF(($x + $tw), ($y + $th))),
      $c1, $c2
    )
    $g.FillPath($br, $p)
    $br.Dispose()
    $p.Dispose()
  }

  # Quatro paineis de vidro colorido (estilo vitral)
  Fill-Tile $inset $inset $halfW $halfH ([System.Drawing.Color]::FromArgb(235, 139, 124, 246)) ([System.Drawing.Color]::FromArgb(235, 99, 102, 241))
  Fill-Tile ($inset + $halfW + $gap) $inset $halfW $halfH ([System.Drawing.Color]::FromArgb(235, 56, 189, 248)) ([System.Drawing.Color]::FromArgb(235, 59, 130, 246))
  Fill-Tile $inset ($inset + $halfH + $gap) $halfW $halfH ([System.Drawing.Color]::FromArgb(235, 52, 211, 153)) ([System.Drawing.Color]::FromArgb(235, 16, 185, 129))
  Fill-Tile ($inset + $halfW + $gap) ($inset + $halfH + $gap) $halfW $halfH ([System.Drawing.Color]::FromArgb(235, 244, 114, 182)) ([System.Drawing.Color]::FromArgb(235, 168, 85, 247))

  $g.ResetClip()

  $borderPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(140, 255, 255, 255)), ([Math]::Max(1, [float]($size * 0.03)))
  $g.DrawPath($borderPen, $bgPath)

  $borderPen.Dispose()
  $bgBrush.Dispose()
  $bgPath.Dispose()
  $g.Dispose()
  return $bmp
}

$sizes = @(16, 20, 24, 32, 40, 48, 64, 256)
$pngBytesList = New-Object System.Collections.Generic.List[byte[]]

foreach ($s in $sizes) {
  $bmp = New-VitralBitmap $s
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngBytesList.Add($ms.ToArray())
  $ms.Dispose()
  $bmp.Dispose()
}

$fs = [System.IO.File]::Create($OutPath)
$bw = New-Object System.IO.BinaryWriter($fs)

# ICONDIR header
$bw.Write([uint16]0)
$bw.Write([uint16]1)
$bw.Write([uint16]$sizes.Count)

$offset = 6 + (16 * $sizes.Count)
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $bytes = $pngBytesList[$i]
  $dim = if ($s -ge 256) { [byte]0 } else { [byte]$s }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([uint16]1)
  $bw.Write([uint16]32)
  $bw.Write([uint32]$bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $bytes.Length
}

foreach ($bytes in $pngBytesList) {
  $bw.Write($bytes)
}

$bw.Flush()
$bw.Dispose()
$fs.Dispose()
Write-Output "Icone criado em $OutPath"
