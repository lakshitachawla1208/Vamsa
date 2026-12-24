param(
  [int]$Port = 8765
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Prefix = "http://127.0.0.1:$Port/"

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".md"   = "text/markdown; charset=utf-8"
  ".png"  = "image/png"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".svg"  = "image/svg+xml"
  ".ico"  = "image/x-icon"
}

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "BioScan & BLAST Studio is running at $Prefix" -ForegroundColor Green
Write-Host "Serving folder: $Root" -ForegroundColor Gray
Write-Host "Press Ctrl+C to stop." -ForegroundColor Gray

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    $Req = $Context.Request
    $Res = $Context.Response

    $RelPath = $Req.Url.AbsolutePath.TrimStart("/")
    if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = "index.html" }

    # Prevent path traversal
    $SafeRel = $RelPath -replace "/", "\"
    $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $SafeRel))
    $RootFull = [System.IO.Path]::GetFullPath($Root)

    if (-not $FullPath.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      $Res.StatusCode = 403
      $Bytes = [System.Text.Encoding]::UTF8.GetBytes("Forbidden")
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
      $Res.Close()
      continue
    }

    if (Test-Path -Path $FullPath -PathType Leaf) {
      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $Res.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
      $Res.AddHeader("Cache-Control", "no-store")
      $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
      $Res.ContentLength64 = $Bytes.Length
      $Res.StatusCode = 200
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } else {
      $Res.StatusCode = 404
      $Bytes = [System.Text.Encoding]::UTF8.GetBytes("Not found: $RelPath")
      $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
    }
    $Res.Close()
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
