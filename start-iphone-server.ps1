$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Port = 4173
$DataDir = Join-Path $Root "data"
$DataFile = Join-Path $DataDir "workout-log.json"
$AccountName = "$([char]0x9B41)$([char]0x4EBA)"
$DefaultData = @{
  account = $AccountName
  records = @{}
  bodyParts = @(
    @{ id = "chest"; label = "$([char]0x80F8)"; color = "#d94d4d"; exercises = @("$([char]0x30D9)$([char]0x30F3)$([char]0x30C1)$([char]0x30D7)$([char]0x30EC)$([char]0x30B9)", "$([char]0x30DE)$([char]0x30B7)$([char]0x30F3)$([char]0x30DA)$([char]0x30C3)$([char]0x30AF)$([char]0x30D5)$([char]0x30E9)$([char]0x30A4)"); targetPerWeek = 2 }
    @{ id = "shoulder"; label = "$([char]0x80A9)"; color = "#2f75c9"; exercises = @("$([char]0x30A4)$([char]0x30F3)$([char]0x30AF)$([char]0x30E9)$([char]0x30A4)$([char]0x30F3)$([char]0x30B5)$([char]0x30A4)$([char]0x30C9)$([char]0x30EC)$([char]0x30A4)$([char]0x30BA)", "$([char]0x30EA)$([char]0x30A2)$([char]0x30EC)$([char]0x30A4)$([char]0x30BA)"); targetPerWeek = 2 }
    @{ id = "back"; label = "$([char]0x80CC)"; color = "#cf9f2e"; exercises = @("$([char]0x30C1)$([char]0x30F3)$([char]0x30CB)$([char]0x30F3)$([char]0x30B0)", "$([char]0x30DE)$([char]0x30B7)$([char]0x30F3)$([char]0x30ED)$([char]0x30FC)"); targetPerWeek = 2 }
  )
  updatedAt = $null
}

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css" = "text/css; charset=utf-8"
  ".js" = "text/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".txt" = "text/plain; charset=utf-8"
}

function ConvertTo-JsonBytes($Data) {
  $json = $Data | ConvertTo-Json -Depth 40
  return [System.Text.Encoding]::UTF8.GetBytes($json)
}

function Normalize-Data($Data) {
  if ($null -eq $Data -or $null -eq $Data.records) {
    return $DefaultData
  }

  return @{
    account = $AccountName
    records = $Data.records
    bodyParts = if ($null -ne $Data.bodyParts) { $Data.bodyParts } else { $DefaultData.bodyParts }
    updatedAt = $Data.updatedAt
  }
}

function Read-WorkoutData {
  if (-not (Test-Path -LiteralPath $DataFile)) {
    return $DefaultData
  }

  try {
    $raw = Get-Content -LiteralPath $DataFile -Raw -Encoding UTF8
    return Normalize-Data ($raw | ConvertFrom-Json)
  } catch {
    return $DefaultData
  }
}

function Write-Response($Stream, [int]$Status, [string]$ContentType, [byte[]]$Body) {
  $statusText = if ($Status -eq 200) { "OK" } elseif ($Status -eq 404) { "Not Found" } elseif ($Status -eq 405) { "Method Not Allowed" } else { "Error" }
  $headers = @(
    "HTTP/1.1 $Status $statusText",
    "Content-Type: $ContentType",
    "Content-Length: $($Body.Length)",
    "Cache-Control: no-store",
    "X-Content-Type-Options: nosniff",
    "Connection: close",
    "",
    ""
  ) -join "`r`n"

  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if ($Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
}

function Read-Request($Stream) {
  $buffer = New-Object byte[] 1048576
  $read = $Stream.Read($buffer, 0, $buffer.Length)
  if ($read -le 0) {
    return $null
  }

  $text = [System.Text.Encoding]::UTF8.GetString($buffer, 0, $read)
  $parts = $text -split "`r`n`r`n", 2
  $headerLines = $parts[0] -split "`r`n"
  $requestLine = $headerLines[0] -split " "
  $body = if ($parts.Length -gt 1) { $parts[1] } else { "" }

  return @{
    Method = $requestLine[0]
    Path = $requestLine[1]
    Body = $body
  }
}

if (-not (Test-Path -LiteralPath $DataDir)) {
  New-Item -ItemType Directory -Path $DataDir | Out-Null
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
$listener.Start()
Write-Host "Workout Log running on http://0.0.0.0:$Port"

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $request = Read-Request $stream
    if ($null -eq $request) {
      continue
    }

    $pathOnly = ($request.Path -split "\?", 2)[0]
    $pathOnly = [System.Uri]::UnescapeDataString($pathOnly)

    if ($pathOnly -eq "/api/data") {
      if ($request.Method -eq "GET") {
        Write-Response $stream 200 "application/json; charset=utf-8" (ConvertTo-JsonBytes (Read-WorkoutData))
      } elseif ($request.Method -eq "PUT") {
        $incoming = if ([string]::IsNullOrWhiteSpace($request.Body)) { $DefaultData } else { $request.Body | ConvertFrom-Json }
        $data = Normalize-Data $incoming
        $data.updatedAt = (Get-Date).ToUniversalTime().ToString("o")
        $json = $data | ConvertTo-Json -Depth 40
        Set-Content -LiteralPath $DataFile -Value $json -Encoding UTF8
        Write-Response $stream 200 "application/json; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes($json))
      } else {
        Write-Response $stream 405 "application/json; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes('{"error":"Method not allowed"}'))
      }
      continue
    }

    if ($request.Method -ne "GET" -and $request.Method -ne "HEAD") {
      Write-Response $stream 405 "application/json; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes('{"error":"Method not allowed"}'))
      continue
    }

    $relativePath = if ($pathOnly -eq "/") { "index.html" } else { $pathOnly.TrimStart("/") }
    $filePath = [System.IO.Path]::GetFullPath((Join-Path $Root $relativePath))
    if (-not $filePath.StartsWith([System.IO.Path]::GetFullPath($Root)) -or $filePath.Contains("\data\")) {
      Write-Response $stream 404 "text/plain; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes("Not found"))
      continue
    }

    if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
      Write-Response $stream 404 "text/plain; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes("Not found"))
      continue
    }

    $extension = [System.IO.Path]::GetExtension($filePath)
    $contentType = if ($MimeTypes.ContainsKey($extension)) { $MimeTypes[$extension] } else { "application/octet-stream" }
    $bytes = if ($request.Method -eq "HEAD") { New-Object byte[] 0 } else { [System.IO.File]::ReadAllBytes($filePath) }
    Write-Response $stream 200 $contentType $bytes
  } catch {
    try {
      Write-Response $stream 500 "application/json; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes('{"error":"Server error"}'))
    } catch {}
  } finally {
    $client.Close()
  }
}
