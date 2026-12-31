# PowerShell 7, JDK 17, Gradle 8.11.1, Android SDK Platform 36 and Build Tools 36.0.0
param(
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$Sdk = $env:ANDROID_HOME,
    [switch]$InitializeSigningKey
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$tools = Join-Path $project '.local/android'
$signing = Join-Path $project '.local/android-signing'
$store = Join-Path $signing 'minesh.p12'
$password = Join-Path $signing 'password.txt'
$output = Join-Path $project 'Minesh-Portfolio.apk'

if (!$JavaHome) {
    $JavaHome = (Get-ChildItem -LiteralPath $tools -Filter 'jdk-17*' -Directory | Select-Object -First 1).FullName
}
if (!$Sdk -and (Test-Path (Join-Path $tools 'sdk/platforms/android-36/android.jar'))) {
    $Sdk = Join-Path $tools 'sdk'
}
$gradle = Join-Path $tools 'gradle-8.11.1/bin/gradle.bat'
if (!(Test-Path -LiteralPath $gradle)) {
    $gradle = (Get-Command gradle -ErrorAction Stop).Source
}
if ($Sdk) {
    $buildTools = Join-Path $Sdk 'build-tools/36.0.0'
    $platform = Join-Path $Sdk 'platforms/android-36/android.jar'
} else {
    $buildTools = Join-Path $tools 'android-16'
    $platform = Join-Path $tools 'android-36/android.jar'
}
$java = Join-Path $JavaHome 'bin/java.exe'
$javac = Join-Path $JavaHome 'bin/javac.exe'
$keytool = Join-Path $JavaHome 'bin/keytool.exe'
$aapt = Join-Path $buildTools 'aapt2.exe'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$signer = Join-Path $buildTools 'lib/apksigner.jar'
$d8 = Join-Path $buildTools 'lib/d8.jar'
foreach ($path in @($java, $javac, $keytool, $aapt, $zipalign, $signer, $platform, $d8, $gradle)) {
    if (!(Test-Path -LiteralPath $path)) { throw "Missing build dependency $path" }
}

function Invoke-AndroidTool {
    param([string]$Program)
    & $Program @args
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}

# Use a fresh directory so an old class or resource can never enter a new package.
$build = Join-Path $tools ('build-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $build
$oldJava = $env:JAVA_HOME
$oldSdk = $env:ANDROID_HOME
Push-Location -LiteralPath $build
try {
    $env:JAVA_HOME = $JavaHome
    if ($Sdk) { $env:ANDROID_HOME = $Sdk }
    & $gradle --project-dir "$PSScriptRoot" :app:assembleRelease --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Gradle failed ($LASTEXITCODE)" }
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'app/build/outputs/apk/release/app-release-unsigned.apk') -Destination 'unsigned.apk'
    Invoke-AndroidTool $zipalign -f 4 unsigned.apk aligned.apk

    if ($InitializeSigningKey) {
        if (Test-Path -LiteralPath $store) {
            throw 'Signing files already exist. Rebuild without -InitializeSigningKey.'
        }
        $null = New-Item -ItemType Directory -Path $signing -Force
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl = Get-Acl -LiteralPath $signing
        if (!$acl.AreAccessRulesProtected) {
            $acl.SetAccessRuleProtection($true, $false)
            $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
                $identity, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
            Set-Acl -LiteralPath $signing -AclObject $acl
        }
        if (!(Test-Path -LiteralPath $password)) {
            [IO.File]::WriteAllText($password, [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))
        }
        $env:MINESH_SIGNING_PASS = [IO.File]::ReadAllText($password).Trim()
        Invoke-AndroidTool $keytool -genkeypair -keystore $store -alias minesh -storetype PKCS12 '-storepass:env' MINESH_SIGNING_PASS -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Minesh Portfolio' -noprompt
    }
    if (!(Test-Path -LiteralPath $store) -or !(Test-Path -LiteralPath $password)) {
        throw 'Restore the original .local/android-signing directory before releasing an update.'
    }
    $env:MINESH_SIGNING_PASS = [IO.File]::ReadAllText($password).Trim()
    Invoke-AndroidTool $java -jar $signer sign --ks $store --ks-key-alias minesh --ks-pass env:MINESH_SIGNING_PASS --v4-signing-enabled false --out signed.apk aligned.apk
    Invoke-AndroidTool $java -jar $signer verify --verbose --print-certs signed.apk
    Invoke-AndroidTool $zipalign -c 4 signed.apk
    Copy-Item -LiteralPath signed.apk -Destination $output -Force
    Get-FileHash -Algorithm SHA256 -LiteralPath $output | Format-List
} finally {
    $env:MINESH_SIGNING_PASS = $null
    $env:JAVA_HOME = $oldJava
    $env:ANDROID_HOME = $oldSdk
    Pop-Location
}
