# Builds nudge\build\homehq-nudge.apk: an empty package (no code) that Home HQ toggles as root to
# make Android 6's accessibility manager re-read its services. Same tools and key as ..\build.ps1.
#   .\build.ps1
# Install: adb install -r build\homehq-nudge.apk     Remove: adb uninstall com.wesbos.homehq.nudge
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "$env:LOCALAPPDATA\Android\Sdk" }
$bt  = "$sdk\build-tools\34.0.0"
$jar = "$sdk\platforms\android-34\android.jar"
$ks  = "$env:USERPROFILE\.android\debug.keystore"
if (-not (Test-Path $jar)) { throw "android.jar not found at $jar" }
if (-not (Test-Path $ks)) { throw "Build ..\build.ps1 first; it creates the debug key at $ks" }

if (Test-Path build) { Remove-Item build -Recurse -Force }
New-Item -ItemType Directory build | Out-Null

function Run($exe, [string[]]$a) {
  & $exe @a
  if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)" }
}

Run "$bt\aapt2.exe" @('link', '-o', 'build\base.apk', '-I', $jar, '--manifest', 'AndroidManifest.xml',
  '--min-sdk-version', '23', '--target-sdk-version', '28', '--version-code', '1', '--version-name', '1.0')
Run "$bt\zipalign.exe" @('-f', '4', 'build\base.apk', 'build\aligned.apk')
Run "$bt\apksigner.bat" @('sign', '--ks', $ks, '--ks-pass', 'pass:android', '--key-pass', 'pass:android', '--out', 'build\homehq-nudge.apk', 'build\aligned.apk')
Write-Output "Built nudge\build\homehq-nudge.apk"
