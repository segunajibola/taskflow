# Generates the PWA PNG icons in /public using Windows' built-in System.Drawing.
# Run from the project root:  powershell -ExecutionPolicy Bypass -File scripts/generate-icons.ps1
Add-Type -AssemblyName System.Drawing

function New-Icon([int]$size, [string]$path, [bool]$maskable, [bool]$rounded) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $bg = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#18181b'))

  if ($rounded) {
    $r = [int]($size * 0.22)
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddArc(0, 0, $r * 2, $r * 2, 180, 90)
    $gp.AddArc($size - $r * 2, 0, $r * 2, $r * 2, 270, 90)
    $gp.AddArc($size - $r * 2, $size - $r * 2, $r * 2, $r * 2, 0, 90)
    $gp.AddArc(0, $size - $r * 2, $r * 2, $r * 2, 90, 90)
    $gp.CloseFigure()
    $g.FillPath($bg, $gp)
  } else {
    $g.FillRectangle($bg, 0, 0, $size, $size)
  }

  # Maskable icons get cropped to a circle by Android, so shrink the mark
  # into the central "safe zone".
  $scale = if ($maskable) { 0.62 } else { 1.0 }
  $off = $size * (1 - $scale) / 2
  $u = $size * $scale / 64
  $pen = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#fafafa')), ([single](6 * $u))
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $pts = @(
    (New-Object System.Drawing.PointF ([single]($off + 19 * $u)), ([single]($off + 33.5 * $u))),
    (New-Object System.Drawing.PointF ([single]($off + 27.5 * $u)), ([single]($off + 42 * $u))),
    (New-Object System.Drawing.PointF ([single]($off + 45 * $u)), ([single]($off + 24.5 * $u)))
  )
  $g.DrawLines($pen, $pts)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

$pub = Join-Path $PSScriptRoot '..\public'
New-Icon 192 (Join-Path $pub 'pwa-192x192.png') $false $true
New-Icon 512 (Join-Path $pub 'pwa-512x512.png') $false $true
New-Icon 512 (Join-Path $pub 'maskable-512x512.png') $true $false
# iOS adds its own rounded corners and dislikes transparency: full square.
New-Icon 180 (Join-Path $pub 'apple-touch-icon.png') $false $false
Write-Output 'Icons written to public/'
