# Construit et signe l'APK, sans Gradle. À relancer seulement si la coquille Android change.
$ErrorActionPreference = 'Stop'
$racine = Split-Path $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$outils = "$sdk\build-tools\36.0.0"
$jar = "$sdk\platforms\android-35\android.jar"
$b = "$PSScriptRoot\build"
$secrets = "$racine\secrets"
function Test-Etape($nom) { if ($LASTEXITCODE -ne 0) { throw "Echec : $nom" } }

if (Test-Path $b) { Remove-Item $b -Recurse -Force }
New-Item -ItemType Directory -Force "$b\classes", $secrets | Out-Null
if (-not (Test-Path "$secrets\blink.keystore")) {
    $octets = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($octets)
    [IO.File]::WriteAllText("$secrets\blink-motdepasse.txt", ([BitConverter]::ToString($octets) -replace '-', ''))
    & keytool -genkeypair -keystore "$secrets\blink.keystore" -storetype PKCS12 -alias blink -keyalg RSA -keysize 3072 -validity 12000 -dname 'CN=Blink' -storepass:file "$secrets\blink-motdepasse.txt"
    Test-Etape 'cle de signature'
}
& "$outils\aapt2.exe" compile --dir "$PSScriptRoot\res" -o "$b\res.zip"; Test-Etape 'ressources'
& "$outils\aapt2.exe" link -o "$b\base.apk" -I $jar --manifest "$PSScriptRoot\AndroidManifest.xml" --min-sdk-version 26 --target-sdk-version 35 --version-code 6 --version-name 2.2 "$b\res.zip"; Test-Etape 'assemblage'
& javac -nowarn -encoding UTF-8 --release 11 -classpath $jar -d "$b\classes" (Get-ChildItem "$PSScriptRoot\src" -Recurse -Filter *.java | ForEach-Object FullName); Test-Etape 'compilation'
$classes = Get-ChildItem "$b\classes" -Recurse -Filter *.class | ForEach-Object FullName
& "$outils\d8.bat" --release --min-api 26 --lib $jar --output $b $classes; Test-Etape 'dex'
& "$outils\aapt.exe" version | Out-Null
Push-Location $b
& "$outils\aapt.exe" add base.apk classes.dex | Out-Null; $code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { throw 'Echec : ajout du code' }
& "$outils\zipalign.exe" -f 4 "$b\base.apk" "$b\aligne.apk"; Test-Etape 'alignement'
& "$outils\apksigner.bat" sign --ks "$secrets\blink.keystore" --ks-pass "file:$secrets\blink-motdepasse.txt" --out "$b\blink.apk" "$b\aligne.apk"; Test-Etape 'signature'
& "$outils\apksigner.bat" verify "$b\blink.apk"; Test-Etape 'verification'
"APK : $b\blink.apk ($([int]((Get-Item "$b\blink.apk").Length / 1KB)) Ko)"
