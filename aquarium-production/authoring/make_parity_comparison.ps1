$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$review = Join-Path (Split-Path $PSScriptRoot) 'review'
$width = 900
$height = 403
$canvas = [Drawing.Bitmap]::new(2*$width, $height+40)
$graphics = [Drawing.Graphics]::FromImage($canvas)
$font = [Drawing.Font]::new('Segoe UI', 15)
try {
    $graphics.Clear([Drawing.Color]::FromArgb(22,32,31))
    $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $labels = @('Blender Cycles', 'Three.js WebGL')
    $names = @('parity-blender.png', 'parity-browser.png')
    foreach ($column in 0..1) {
        $x = $width*$column
        $graphics.DrawString($labels[$column], $font, [Drawing.Brushes]::White, ($x+12), 7)
        $source = [Drawing.Image]::FromFile((Join-Path $review $names[$column]))
        try {
            $graphics.DrawImage($source, [Drawing.Rectangle]::new($x,40,$width,$height))
        } finally { $source.Dispose() }
    }
    $canvas.Save((Join-Path $review 'parity-comparison.png'), [Drawing.Imaging.ImageFormat]::Png)
} finally {
    $font.Dispose()
    $graphics.Dispose()
    $canvas.Dispose()
}

