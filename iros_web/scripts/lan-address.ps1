function Get-IrosLanAddress {
    # Prefer connected adapters with a gateway, then the lowest IPv4 interface metric.
    $connections = Get-NetIPConfiguration -ErrorAction Stop |
        Where-Object { $_.NetAdapter.Status -eq 'Up' -and $_.IPv4Address } |
        Sort-Object @{ Expression = { -not $_.IPv4DefaultGateway } },
            @{ Expression = { $_.NetIPv4Interface.InterfaceMetric } }
    $connections | ForEach-Object { $_.IPv4Address } |
        Where-Object { $_.AddressState -eq 'Preferred' -and -not $_.SkipAsSource } |
        Select-Object -First 1 -ExpandProperty IPAddress
}
