# Enciende los correos de la app (confirmar cuenta y recuperar contraseña) usando un Gmail.
# Pide la contraseña de aplicación aquí mismo; va directo a Supabase y no se guarda en ningún archivo.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$file = Join-Path (Get-Location) 'supabase\config.toml'
$before = [IO.File]::ReadAllText($file)
$user = [regex]::Match($before, '(?m)^user = "(.+)"').Groups[1].Value
if ($user -notmatch '@gmail\.com$') { throw "Pon el Gmail de la app en supabase\config.toml (user y admin_email). Ahora dice: $user" }

Write-Host "Contraseña de aplicación de $user (16 letras, no la clave normal)."
Write-Host 'Se crea en https://myaccount.google.com/apppasswords con la verificación en dos pasos activa.'
$secure = Read-Host 'Pégala aquí (no se verá)' -AsSecureString
$plain = [Net.NetworkCredential]::new('', $secure).Password -replace '\s', ''
if ($plain.Length -ne 16) { throw 'Debe tener 16 letras. No se cambió nada.' }

$after = $before -replace '(\[auth\.email\](?:\r?\n#[^\n]*)*\r?\nenable_confirmations = )false', '${1}true' -replace '(\[auth\.email\.smtp\]\r?\nenabled = )false', '${1}true'
try {
  [IO.File]::WriteAllText($file, $after)
  $env:GMAIL_APP_PASSWORD = $plain
  Write-Host 'Supabase mostrará los cambios y preguntará si los aplica: responde y.'
  npx supabase config push
  if ($LASTEXITCODE) {
    [IO.File]::WriteAllText($file, $before)
    throw 'Supabase no aceptó el cambio. No se modificó nada.'
  }
  Write-Host 'Si respondiste y, los correos ya están encendidos. Prueba "Crear una cuenta nueva" en la app.'
} finally { Remove-Item Env:GMAIL_APP_PASSWORD -ErrorAction SilentlyContinue; $plain = $null }
