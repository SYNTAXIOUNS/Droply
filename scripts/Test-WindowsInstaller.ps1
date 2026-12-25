$ErrorActionPreference = 'Stop'
$bundle = Join-Path $PSScriptRoot '../apps/droply-desktop/src-tauri/target/release/bundle/nsis'
$setup = Get-ChildItem -LiteralPath $bundle -Filter '*-setup.exe' | Select-Object -First 1
if (-not $setup) { throw 'Installer not found' }
$dest = Join-Path $env:RUNNER_TEMP 'DroplyNativeSmoke'
$install = Start-Process -FilePath $setup.FullName -ArgumentList ('/S /D=' + $dest) -PassThru -Wait
if ($install.ExitCode -ne 0) { throw "Install failed: $($install.ExitCode)" }
$registration = Get-Item -LiteralPath 'Registry::HKEY_CLASSES_ROOT\droply\shell\open\command'
if ($registration.GetValue('') -notmatch '^"([^"]+\.exe)"' ) { throw 'Droply URI handler is missing' }
$exe = $Matches[1]
if (-not $exe.StartsWith($dest + '\', [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $exe)) { throw 'Application was not installed at the smoke-test location' }
$processName = [IO.Path]::GetFileNameWithoutExtension($exe)
$p = Start-Process -FilePath $exe -PassThru
try {
  Start-Sleep -Seconds 5
  $p.Refresh()
  if ($p.HasExited) { throw "Droply closed at startup: $($p.ExitCode)" }
  Start-Process 'droply://auth/callback?platform=youtube&state=smoke_test'
  Start-Sleep -Seconds 2
  if ($p.HasExited -or @(Get-Process -Name $processName).Count -ne 1) { throw 'Single-instance deep-link smoke failed' }
} finally {
  if (-not $p.HasExited) { Stop-Process -Id $p.Id }
}
