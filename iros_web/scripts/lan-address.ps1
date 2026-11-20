function Get-IrosLanAddress {
    param([string]$PreferredAddress)

    $adapters = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
        Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' }
    foreach ($adapter in $adapters) {
        $properties = $adapter.GetIPProperties()
        if (-not $PreferredAddress) {
            # An IPv4 gateway avoids selecting the isolated Docker/WSL adapters.
            $gateway = $properties.GatewayAddresses | Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' }
            if (-not $gateway -or $adapter.NetworkInterfaceType -notin @('Wireless80211', 'Ethernet', 'GigabitEthernet', 'FastEthernetFx', 'FastEthernetT')) {
                continue
            }
        }
        foreach ($entry in $properties.UnicastAddresses) {
            if ($entry.Address.AddressFamily -ne 'InterNetwork' -or $entry.DuplicateAddressDetectionState -ne 'Preferred') {
                continue
            }
            $address = $entry.Address.ToString()
            if ($address -notlike '169.254.*' -and (-not $PreferredAddress -or $address -eq $PreferredAddress)) {
                return $address
            }
        }
    }
    if ($PreferredAddress) { throw 'Pass an IPv4 address assigned to a connected Windows adapter. Check ipconfig.' }
}
