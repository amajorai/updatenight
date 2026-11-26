param(
	[string]$FramePath = (Join-Path $PSScriptRoot "cli-opentui-proof.frame.json"),
	[string]$OutputPath = (Join-Path $PSScriptRoot "cli-opentui-proof.png")
)

Add-Type -AssemblyName System.Drawing

$frame = Get-Content -Encoding UTF8 -LiteralPath $FramePath -Raw | ConvertFrom-Json
$cellWidth = 10
$lineHeight = 22
$padding = 28
$width = [int]($frame.cols * $cellWidth + 2 * $padding)
$height = [int]($frame.rows * $lineHeight + 2 * $padding)
$bitmap = [System.Drawing.Bitmap]::new($width, $height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([System.Drawing.Color]::FromArgb(17, 19, 26))
$graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$regularFont = [System.Drawing.Font]::new("Consolas", 14, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$boldFont = [System.Drawing.Font]::new("Consolas", 14, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)

try {
	for ($row = 0; $row -lt $frame.lines.Count; $row += 1) {
		$x = [single]$padding
		$y = [single]($padding + $row * $lineHeight)
		foreach ($span in $frame.lines[$row].spans) {
			$spanWidth = [single]($span.width * $cellWidth)
			$background = $span.bg
			if ($background[3] -gt 0) {
				$backgroundColor = [System.Drawing.Color]::FromArgb(
					[int]$background[3],
					[int]$background[0],
					[int]$background[1],
					[int]$background[2]
				)
				$backgroundBrush = [System.Drawing.SolidBrush]::new($backgroundColor)
				$graphics.FillRectangle($backgroundBrush, $x, $y, $spanWidth, $lineHeight)
				$backgroundBrush.Dispose()
			}

			if ($span.text.Length -gt 0) {
				$foreground = $span.fg
				$foregroundColor = [System.Drawing.Color]::FromArgb(
					[int]$foreground[3],
					[int]$foreground[0],
					[int]$foreground[1],
					[int]$foreground[2]
				)
				$foregroundBrush = [System.Drawing.SolidBrush]::new($foregroundColor)
				$font = if (($span.attributes -band 1) -ne 0) { $boldFont } else { $regularFont }
				$graphics.DrawString([string]$span.text, $font, $foregroundBrush, $x, $y)
				$foregroundBrush.Dispose()
			}
			$x += $spanWidth
		}
	}

	$absoluteOutputPath = [System.IO.Path]::GetFullPath($OutputPath)
	$outputDirectory = [System.IO.Path]::GetDirectoryName($absoluteOutputPath)
	[System.IO.Directory]::CreateDirectory($outputDirectory) | Out-Null
	$bitmap.Save($absoluteOutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
	Write-Output $absoluteOutputPath
}
finally {
	$boldFont.Dispose()
	$regularFont.Dispose()
	$graphics.Dispose()
	$bitmap.Dispose()
}
