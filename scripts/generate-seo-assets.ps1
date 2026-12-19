# Генерация иконок и OG-обложки Kosti-Hudo (favicon, PWA-иконки, og-cover.png).
# Запуск: pwsh -File scripts/generate-seo-assets.ps1
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Drawing.Common -ErrorAction SilentlyContinue

$root = Split-Path -Parent $PSScriptRoot
$public = Join-Path $root "public"
if (-not (Test-Path $public)) { throw "public directory not found: $public" }

function New-IconBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $radius = [float]($size * 16 / 64)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [float]($radius * 2)
  $w = [float]$size
  $path.AddArc(0, 0, $d, $d, 180, 90)
  $path.AddArc($w - $d, 0, $d, $d, 270, 90)
  $path.AddArc($w - $d, $w - $d, $d, $d, 0, 90)
  $path.AddArc(0, $w - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  $bg = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#61efbd"))
  $g.FillPath($bg, $path)
  $k = [float]($size / 64)
  $points = @(
    (New-Object System.Drawing.PointF((20 * $k), (14 * $k))),
    (New-Object System.Drawing.PointF((30 * $k), (14 * $k))),
    (New-Object System.Drawing.PointF((30 * $k), (27 * $k))),
    (New-Object System.Drawing.PointF((43 * $k), (14 * $k))),
    (New-Object System.Drawing.PointF((54 * $k), (14 * $k))),
    (New-Object System.Drawing.PointF((38 * $k), (32 * $k))),
    (New-Object System.Drawing.PointF((55 * $k), (50 * $k))),
    (New-Object System.Drawing.PointF((43 * $k), (50 * $k))),
    (New-Object System.Drawing.PointF((30 * $k), (36 * $k))),
    (New-Object System.Drawing.PointF((30 * $k), (50 * $k))),
    (New-Object System.Drawing.PointF((20 * $k), (50 * $k)))
  )
  $fg = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#092118"))
  $g.FillPolygon($fg, [System.Drawing.PointF[]]$points)
  $g.Dispose()
  return $bmp
}

function Save-Png([System.Drawing.Bitmap]$bmp, [string]$path) {
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
}

# Иконки
$sizes = @(
  @{ Size = 32;  Name = "favicon-32x32.png" },
  @{ Size = 180; Name = "apple-touch-icon.png" },
  @{ Size = 192; Name = "icon-192.png" },
  @{ Size = 512; Name = "icon-512.png" }
)
foreach ($item in $sizes) {
  $bmp = New-IconBitmap $item.Size
  Save-Png $bmp (Join-Path $public $item.Name)
  $bmp.Dispose()
  Write-Host ("icon: " + $item.Name + " " + $item.Size + "x" + $item.Size)
}

# favicon.ico: PNG 32x32 внутри ICO-контейнера
$icoBmp = New-IconBitmap 32
$ms = New-Object System.IO.MemoryStream
$icoBmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$icoBmp.Dispose()
$png = $ms.ToArray()
$ms.Dispose()
$ico = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter($ico)
$writer.Write([UInt16]0)            # reserved
$writer.Write([UInt16]1)            # type: icon
$writer.Write([UInt16]1)            # count
$writer.Write([Byte]32)             # width
$writer.Write([Byte]32)             # height
$writer.Write([Byte]0)              # palette
$writer.Write([Byte]0)              # reserved
$writer.Write([UInt16]1)            # planes
$writer.Write([UInt16]32)           # bpp
$writer.Write([UInt32]$png.Length)  # bytes in resource
$writer.Write([UInt32]22)           # offset
$writer.Write($png)
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $public "favicon.ico"), $ico.ToArray())
$writer.Dispose(); $ico.Dispose()
Write-Host "icon: favicon.ico (32x32 png-in-ico)"

# OG-обложка 1200x630
$og = New-Object System.Drawing.Bitmap(1200, 630, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($og)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$bgColor = [System.Drawing.ColorTranslator]::FromHtml("#151210")
$g.Clear($bgColor)
# мятный акцент слева
$mark = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#61efbd"))
$g.FillRectangle($mark, 86, 196, 112, 112)
$letterFont = New-Object System.Drawing.Font("Segoe UI", 62, [System.Drawing.FontStyle]::Bold)
$dark = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#092118"))
$g.DrawString("K", $letterFont, $dark, 112, 202)
# заголовок
$titleFont = New-Object System.Drawing.Font("Segoe UI", 78, [System.Drawing.FontStyle]::Bold)
$light = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#ede6da"))
$g.DrawString("KOSTI-HUDO", $titleFont, $light, 232, 186)
# подзаголовок
$subFont = New-Object System.Drawing.Font("Segoe UI", 27, [System.Drawing.FontStyle]::Regular)
$muted = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#c9a75f"))
$g.DrawString("Онлайн-казино и игры · 12 столов клуба", $subFont, $muted, 90, 366)
$muted2 = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#a79d8e"))
$smallFont = New-Object System.Drawing.Font("Segoe UI", 22, [System.Drawing.FontStyle]::Regular)
$g.DrawString("www.kosti-hudo.online  ·  18+  ·  играйте ответственно", $smallFont, $muted2, 90, 520)
$g.Dispose()
$og.Save((Join-Path $public "og-cover.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$og.Dispose()
Write-Host "og: og-cover.png 1200x630"

Get-ChildItem $public -File | Where-Object { $_.Name -in @("favicon.ico","favicon-32x32.png","apple-touch-icon.png","icon-192.png","icon-512.png","og-cover.png") } |
  Select-Object Name, Length | Format-Table -AutoSize | Out-String | Write-Host
