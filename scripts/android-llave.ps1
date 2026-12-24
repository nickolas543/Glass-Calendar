# Crea, una sola vez, la llave con la que se firma la app de Android. Tú eliges la contraseña; no se muestra ni sale de esta PC.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dir = "$env:USERPROFILE\.glass-calendar-keys"
$key = "$dir\glass-calendar.jks"
$props = "$root\src-tauri\gen\android\keystore.properties"
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = (Get-ChildItem 'C:\Program Files\Microsoft' -Filter 'jdk-17*' | Select-Object -Last 1).FullName }
if (Test-Path $key) { Write-Host "La llave ya existe en $dir. No se cambia nada: reemplazarla impediría actualizar la app."; exit 0 }

function Read-Secret($text) { (New-Object Net.NetworkCredential('', (Read-Host $text -AsSecureString))).Password }
while ($true) {
  $one = Read-Secret 'Elige una contraseña (8 o más letras y números, no se verá al escribir)'
  if ($one -cnotmatch '^[!-~]{8,}$') { Write-Host 'Usa 8 o más caracteres, sin espacios, tildes ni ñ.'; continue }
  if ($one -cne (Read-Secret 'Escríbela otra vez')) { Write-Host 'No coinciden. Probemos de nuevo.'; continue }
  break
}

New-Item -ItemType Directory -Force $dir | Out-Null
try {
  $env:GLASS_KS_PASS = $one
  # keytool escribe sus avisos como si fueran errores.
  $ErrorActionPreference = 'Continue'
  & "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore $key -storetype PKCS12 -alias glass-calendar -keyalg RSA -keysize 4096 -validity 10000 -dname 'CN=Glass Calendar' -storepass:env GLASS_KS_PASS
  if ($LASTEXITCODE -or -not (Test-Path $key)) { Write-Host 'No se pudo crear la llave.'; exit 1 }
  $text = "storeFile=$($key -replace '\\', '/')`nkeyAlias=glass-calendar`npassword=$one`n"
  [IO.File]::WriteAllText($props, $text, (New-Object Text.UTF8Encoding $false))
} finally { Remove-Item Env:GLASS_KS_PASS -ErrorAction SilentlyContinue }
Write-Host ''
Write-Host "Listo. La llave está en $dir"
Write-Host 'Guarda una copia de ese archivo y de la contraseña fuera de esta PC: sin ellas no podrás actualizar la app.'
