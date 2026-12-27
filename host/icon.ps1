# Rebuild the application icon from the same polygons used in the workspace header.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$target = Join-Path (Split-Path -Parent $PSScriptRoot) 'brand.ico'
$sizes = 16,20,24,32,40,48,64,96,128,256
$images = foreach ($size in $sizes) {
    $bitmap = [Drawing.Bitmap]::new($size, $size)
    $g = [Drawing.Graphics]::FromImage($bitmap)
    $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#191d27'))
    $path = [Drawing.Drawing2D.GraphicsPath]::new()
    $image = [IO.MemoryStream]::new()
    try {
        $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $g.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
        $g.ScaleTransform($size/256.0, $size/256.0)
        $path.AddArc(0,0,112,112,180,90)
        $path.AddArc(144,0,112,112,270,90)
        $path.AddArc(144,144,112,112,0,90)
        $path.AddArc(0,144,112,112,90,90)
        $path.CloseFigure()
        $g.FillPath($brush, $path)
        $layers = @(
            @{color='#8cb1ff'; points=128,40, 218,87, 128,134, 38,87}
            @{color='#6591ed'; points=38,128, 66,114, 128,146, 190,114, 218,128, 128,175}
            @{color='#446abd'; points=38,169, 66,155, 128,187, 190,155, 218,169, 128,216}
        )
        foreach ($layer in $layers) {
            $brush.Color = [Drawing.ColorTranslator]::FromHtml($layer.color)
            $points = $layer.points
            [Drawing.Point[]]$polygon = for ($i=0; $i -lt $points.Count; $i+=2) {
                [Drawing.Point]::new($points[$i], $points[$i+1])
            }
            $g.FillPolygon($brush, $polygon)
        }
        $bitmap.Save($image, [Drawing.Imaging.ImageFormat]::Png)
        ,$image.ToArray()
    } finally {
        $image.Dispose()
        $path.Dispose()
        $brush.Dispose()
        $g.Dispose()
        $bitmap.Dispose()
    }
}
$ico = [IO.BinaryWriter]::new([IO.File]::Create($target))
try {
    $ico.Write([uint16]0)
    $ico.Write([uint16]1)
    $ico.Write([uint16]$sizes.Count)
    $offset = 6+16*$sizes.Count
    for ($i=0; $i -lt $sizes.Count; $i++) {
        $dimension = [byte]($sizes[$i] % 256)
        $ico.Write($dimension)
        $ico.Write($dimension)
        $ico.Write([uint16]0)
        $ico.Write([uint16]1)
        $ico.Write([uint16]32)
        $ico.Write([uint32]$images[$i].Length)
        $ico.Write([uint32]$offset)
        $offset += $images[$i].Length
    }
    foreach ($bytes in $images) { $ico.Write([byte[]]$bytes) }
} finally { $ico.Dispose() }
