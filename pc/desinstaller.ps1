# Arrête Blink et retire le démarrage automatique. Avec -Tout : efface aussi la configuration et le téléphone virtuel.
param([switch]$Tout)
$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$PSScriptRoot\blink.js*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
$lien = Join-Path ([Environment]::GetFolderPath('Startup')) 'Blink.lnk'
if (Test-Path $lien) { Remove-Item $lien }
'Blink est arrêté et ne démarrera plus tout seul.'
if ($Tout) {
    $avd = 'E:\Blink\avd'; $nom = 'Blink'
    if (Test-Path "$PSScriptRoot\config.local.json") {
        $c = Get-Content "$PSScriptRoot\config.local.json" -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($c.dossierAvd) { $avd = $c.dossierAvd }
        if ($c.nomAvd) { $nom = $c.nomAvd }
    }
    if ((Read-Host "Effacer le téléphone virtuel $avd\$nom.avd et la configuration ? Tape OUI") -ceq 'OUI') {
        foreach ($p in "$avd\$nom.avd", "$avd\$nom.ini", "$PSScriptRoot\config.local.json", "$PSScriptRoot\etat.local.json", "$PSScriptRoot\blink.log") {
            if (Test-Path $p) { Remove-Item $p -Recurse -Force }
        }
        'Tout est effacé. Pense à déconnecter cet appareil dans les réglages Instagram.'
    }
}
