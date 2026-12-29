$ErrorActionPreference = 'Stop'

# El desinstalador NSIS ya cierra Bloom (y con eso vuelve la barra de tareas)
# antes de borrar: src-tauri/windows/hooks.nsh.
[array]$keys = Get-UninstallRegistryKey -SoftwareName 'Bloom Plus'

if ($keys.Count -eq 1) {
  $packageArgs = @{
    packageName    = $env:ChocolateyPackageName
    fileType       = 'exe'
    file           = $keys[0].UninstallString.Trim('"')
    silentArgs     = '/S'
    validExitCodes = @(0)
  }
  Uninstall-ChocolateyPackage @packageArgs
} elseif ($keys.Count -eq 0) {
  Write-Warning "Bloom Plus no figura como instalado para este usuario: no hay nada que desinstalar."
} else {
  Write-Warning "Hay $($keys.Count) instalaciones que coinciden; no se desinstala ninguna:"
  $keys | ForEach-Object { Write-Warning "- $($_.DisplayName): $($_.UninstallString)" }
}
