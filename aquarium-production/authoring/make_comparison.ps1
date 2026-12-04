$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$reference = [System.Drawing.Image]::FromFile((Join-Path $root 'source/reaching-review.jpg'))
$render = [System.Drawing.Image]::FromFile((Join-Path $root 'review/02-front-color.png'))
$sheet = [System.Drawing.Bitmap]::new(1920, 526)
$graphics = [System.Drawing.Graphics]::FromImage($sheet)
$font = [System.Drawing.Font]::new('Segoe UI', 19)
try {
    $graphics.Clear([System.Drawing.Color]::FromArgb(19, 24, 22))
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.DrawString('Robertus Hartono · Reaching · published 2012 crop', $font, [System.Drawing.Brushes]::White, 28, 22)
    $graphics.DrawString('Athens Cyberpunk · environment review', $font, [System.Drawing.Brushes]::White, 974, 22)
    $refHeight = [int](918 * $reference.Height / $reference.Width)
    $renderHeight = [int](918 * $render.Height / $render.Width)
    $graphics.DrawImage($reference, 28, 73 + [int](($renderHeight-$refHeight)/2), 918, $refHeight)
    $graphics.DrawImage($render, 974, 73, 918, $renderHeight)
    $sheet.Save((Join-Path $root 'review/07-reference-comparison.png'), [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $font.Dispose()
    $graphics.Dispose()
    $sheet.Dispose()
    $render.Dispose()
    $reference.Dispose()
}
