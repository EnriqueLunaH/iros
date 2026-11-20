param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8443,
    [string]$OsbiPath,
    [switch]$TrustCertificate,
    [string]$LanAddress
)

$ErrorActionPreference = 'Stop'
if ($Port -eq 5001) { throw 'Port 5001 is reserved for the local Stripe CLI webhook.' }
$webRoot = Split-Path -Parent $PSScriptRoot
$docker = (Get-Command docker).Source
$mkcert = (Get-Command mkcert).Source
$engine = & $docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0 -or $engine -ne 'linux') {
    throw 'Start Docker Desktop with the Linux containers engine and try again.'
}

if (-not $OsbiPath) { $OsbiPath = Join-Path $webRoot '.build\osbi' }
$osbiProject = Join-Path $OsbiPath 'pyproject.toml'
if (-not (Test-Path -LiteralPath $osbiProject -PathType Leaf)) {
    throw 'The Flask-OSBI source is missing. Pass -OsbiPath with the path to your local Flask-OSBI package.'
}
$OsbiPath = (Resolve-Path -LiteralPath $OsbiPath).Path.Replace('\', '/')

. (Join-Path $PSScriptRoot 'lan-address.ps1')
$lanAddress = Get-IrosLanAddress -PreferredAddress $LanAddress
$publicHost = 'localhost'
$certificateNames = @('localhost', '127.0.0.1')
if ($lanAddress) {
    $publicHost = $lanAddress
    $certificateNames = @($lanAddress)
} else {
    Write-Warning 'No LAN IPv4 address was detected. This run is only available on this computer. Use -LanAddress to select an active adapter.'
}
$publicOrigin = "https://${publicHost}:$Port"

$tlsDirectory = Join-Path $webRoot '.build\https'
$serverDirectory = Join-Path $tlsDirectory 'server'
$caDirectory = Join-Path $tlsDirectory 'ca'
New-Item -ItemType Directory -Path $serverDirectory, $caDirectory, (Join-Path $webRoot 'instance') -Force | Out-Null
$serverCertificate = Join-Path $serverDirectory 'iros.pem'
$serverKey = Join-Path $serverDirectory 'iros-key.pem'
$rootCertificate = Join-Path $caDirectory 'rootCA.pem'
$publicCertificate = Join-Path $tlsDirectory 'iros-local-ca.crt'
$namesFile = Join-Path $tlsDirectory 'certificate-names.txt'
$expectedNames = $certificateNames -join ' '
$existingNames = if (Test-Path -LiteralPath $namesFile) { (Get-Content -LiteralPath $namesFile -Raw).Trim() }

$previousCaRoot = $env:CAROOT
$previousTrustStores = $env:TRUST_STORES
$env:CAROOT = $caDirectory
try {
    $certificateValid = $false
    if ($existingNames -eq $expectedNames -and (Test-Path -LiteralPath $serverCertificate) -and
        (Test-Path -LiteralPath $serverKey) -and (Test-Path -LiteralPath $rootCertificate)) {
        $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($serverCertificate)
        try { $certificateValid = $certificate.NotAfter -gt (Get-Date).AddDays(7) }
        finally { $certificate.Dispose() }
    }
    if (-not $certificateValid) {
        & $mkcert -cert-file $serverCertificate -key-file $serverKey @certificateNames
        if ($LASTEXITCODE -ne 0) { throw 'mkcert could not create the IROS server certificate.' }
        Set-Content -LiteralPath $namesFile -Value $expectedNames -Encoding Ascii
    }
    if ($TrustCertificate) {
        $env:TRUST_STORES = 'system'
        & $mkcert -install
        if ($LASTEXITCODE -ne 0) { throw 'mkcert could not install the IROS CA in the Windows trust store.' }
    }
} finally {
    $env:CAROOT = $previousCaRoot
    $env:TRUST_STORES = $previousTrustStores
}
Copy-Item -LiteralPath $rootCertificate -Destination $publicCertificate -Force

$composeEnvironment = Join-Path $tlsDirectory 'compose.env'
$certificateFingerprint = (Get-FileHash -LiteralPath $serverCertificate).Hash
@(
    "IROS_HTTPS_PORT=$Port"
    "IROS_LAN_ADDRESS=$lanAddress"
    "IROS_PUBLIC_ORIGIN=$publicOrigin"
    "IROS_CERTIFICATE_FINGERPRINT=$certificateFingerprint"
    "IROS_OSBI_DIR='$OsbiPath'"
) | Set-Content -LiteralPath $composeEnvironment -Encoding utf8

$composeFile = Join-Path $webRoot 'compose.yml'
& $docker compose --env-file $composeEnvironment -f $composeFile up --build --wait --wait-timeout 120
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ''
Write-Host "IROS sandbox                                $publicOrigin/"
Write-Host "Stripe Connect redirect URI                 $publicOrigin/payments/connect/return"
Write-Host "Public CA certificate for test devices      $publicCertificate"
