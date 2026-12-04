param([string]$SourceDirectory, [string]$OutputPath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$w=480
$h=410
$margin=24
$columns=@('distance-source','distance-runtime','detail-source','detail-runtime')
$labels=@('Source at tank distance','Runtime at tank distance','Source close-up','Runtime close-up')
$rows=@('Stone','Moss','Carpet','Broadleaf')
$canvas=[Drawing.Bitmap]::new(4*$w+2*$margin,4*($h+37)+96)
$g=[Drawing.Graphics]::FromImage($canvas)
$title=[Drawing.Font]::new('Segoe UI',18)
$small=[Drawing.Font]::new('Segoe UI',13)
try {
    $g.Clear([Drawing.Color]::FromArgb(37,43,43))
    $g.DrawString('Representative specimen review', $title,[Drawing.Brushes]::White,$margin,7)
    for($i=0;$i -lt 4;$i++) {
        $g.DrawString($labels[$i],$small,[Drawing.Brushes]::White,($margin+$w*$i),54)
    }
    for($j=0;$j -lt $rows.Count;$j++) {
        $y=87+$j*($h+37)
        $g.DrawString($rows[$j],$small,[Drawing.Brushes]::White,$margin,$y)
        for($i=0;$i -lt $columns.Count;$i++) {
            $file=Join-Path $SourceDirectory ($rows[$j]+'-'+$columns[$i]+'.png')
            $im=[Drawing.Image]::FromFile($file)
            try {
                $x=$margin+$i*$w
                $g.FillRectangle([Drawing.Brushes]::DimGray,$x,($y+28),$w,$h)
                $box=[Drawing.Rectangle]::new($x,$y+28,$w,$h)
                $g.DrawImage($im,$box,0,0,$im.Width,$im.Height,[Drawing.GraphicsUnit]::Pixel)
            } finally { $im.Dispose() }
        }
    }
    $canvas.Save($OutputPath,[Drawing.Imaging.ImageFormat]::Png)
} finally { $g.Dispose();$canvas.Dispose();$small.Dispose();$title.Dispose() }

