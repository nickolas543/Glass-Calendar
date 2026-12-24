# Compila el APK para celulares ARM64 y lo firma. Resultado: release\<nombre>-<versión>.apk
# Necesita src-tauri\gen\android\keystore.properties con storeFile, keyAlias y password (nunca se sube a GitHub).
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
# Rutas de esta PC; si faltan variables se usan estas.
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = (Get-ChildItem 'C:\Program Files\Microsoft' -Filter 'jdk-17*' | Select-Object -Last 1).FullName }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = 'C:\Android\Sdk' }
if (-not $env:NDK_HOME) { $env:NDK_HOME = (Get-ChildItem "$env:ANDROID_HOME\ndk" | Select-Object -Last 1).FullName }
$bt = (Get-ChildItem "$env:ANDROID_HOME\build-tools" | Sort-Object { [version]$_.Name } | Select-Object -Last 1).FullName
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:JAVA_HOME\bin;$env:PATH"

Push-Location $root
try {
  $props = @{}
  Get-Content 'src-tauri\gen\android\keystore.properties' | ForEach-Object { $k, $v = $_ -split '=', 2; $props[$k.Trim()] = "$v".Trim() }
  npx tauri android build --apk --target aarch64
  if ($LASTEXITCODE) { throw 'Falló la compilación del APK' }

  $conf = Get-Content -Raw -Encoding UTF8 'src-tauri\tauri.conf.json' | ConvertFrom-Json
  $in = (Get-ChildItem -Recurse 'src-tauri\gen\android\app\build\outputs\apk' -Filter *release*.apk | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
  New-Item -ItemType Directory -Force 'release' | Out-Null
  $aligned = 'release\aligned.apk'
  $out = "release\$($conf.productName -replace '\s', '-')-$($conf.version).apk"
  & "$bt\zipalign.exe" -f -p 4 $in $aligned
  if ($LASTEXITCODE) { throw 'No se pudo alinear el APK' }
  $env:APP_KS_PASS = $props['password']
  & "$bt\apksigner.bat" sign --ks $props['storeFile'] --ks-key-alias $props['keyAlias'] --ks-pass env:APP_KS_PASS --key-pass env:APP_KS_PASS --out $out $aligned
  if ($LASTEXITCODE) { throw 'No se pudo firmar el APK' }
  Remove-Item $aligned, "$out.idsig" -ErrorAction SilentlyContinue
  & "$bt\apksigner.bat" verify $out
  if ($LASTEXITCODE) { throw 'La firma no se pudo verificar' }
  Write-Host "Listo: $out"
} finally {
  Remove-Item Env:APP_KS_PASS -ErrorAction SilentlyContinue
  # Cierra el proceso de Gradle que queda en segundo plano.
  if (Test-Path 'src-tauri\gen\android\gradlew.bat') { & 'src-tauri\gen\android\gradlew.bat' -p 'src-tauri\gen\android' --stop | Out-Null }
  Pop-Location
}
