param(
    [ValidateRange(1, 65535)]
    [int]$Port = 5001
)

$webRoot = Split-Path -Parent $PSScriptRoot
$python = Join-Path $webRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw 'The IROS virtual environment is missing. See iros_web/README.md.'
}

# Prefer connected adapters with a gateway, then the lowest IPv4 interface metric.
$connections = Get-NetIPConfiguration -ErrorAction Stop |
    Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4Address } |
    Sort-Object @{ Expression = { -not $_.IPv4DefaultGateway } },
        @{ Expression = { $_.NetIPv4Interface.InterfaceMetric } }
$lanAddress = $connections | ForEach-Object { $_.IPv4Address } |
    Where-Object { $_.AddressState -eq 'Preferred' -and -not $_.SkipAsSource } |
    Select-Object -First 1 -ExpandProperty IPAddress

$listenAddress = '127.0.0.1'
Write-Host ''
if ($lanAddress) {
    $listenAddress = '0.0.0.0'
    Write-Host "Phone or other devices on the same network  http://${lanAddress}:$Port/"
} else {
    Write-Host 'Connect this computer to Wi-Fi or Ethernet and restart IROS to enable LAN access.'
}
Write-Host "This computer only                          http://localhost:$Port/"
Write-Host ''

$previousLanAddress = $env:FIREBASE_APP_CHECK_DEBUG_LAN_HOST
$env:FIREBASE_APP_CHECK_DEBUG_LAN_HOST = $lanAddress
Push-Location -LiteralPath $webRoot
try {
    & $python -m flask --app app run --debug --no-debugger --host $listenAddress --port $Port
    $flaskExitCode = $LASTEXITCODE
} finally {
    Pop-Location
    $env:FIREBASE_APP_CHECK_DEBUG_LAN_HOST = $previousLanAddress
}
exit $flaskExitCode
