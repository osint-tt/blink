# Lance Blink maintenant et à chaque ouverture de session. Sans droits administrateur.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20 ou plus est nécessaire : https://nodejs.org' }
if (-not (Test-Path "$PSScriptRoot\config.local.json")) { throw 'Configuration absente. Lance d''abord : node pc\configurer.js c1="Nom affiché"' }
$lien = Join-Path ([Environment]::GetFolderPath('Startup')) 'Blink.lnk'
$raccourci = (New-Object -ComObject WScript.Shell).CreateShortcut($lien)
$raccourci.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$raccourci.Arguments = "`"$PSScriptRoot\lancer.vbs`""
$raccourci.WorkingDirectory = $PSScriptRoot
$raccourci.Save()
Start-Process "$env:SystemRoot\System32\wscript.exe" -ArgumentList "`"$PSScriptRoot\lancer.vbs`""
Start-Sleep 2
$actif = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$PSScriptRoot\blink.js*" }
if ($actif) { "Blink est installé et tourne. Démarrage automatique : $lien" } else { throw "Blink ne s'est pas lancé. Regarde $PSScriptRoot\blink.log" }
