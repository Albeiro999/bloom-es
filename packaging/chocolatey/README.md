# Bloom Plus en Chocolatey

Paquete `bloom-plus`. No trae el instalador: lo baja del Release oficial y comprueba su SHA-256.

## Probarlo

1. Sacá la huella del instalador x64 (de `SHA256SUMS.txt` del Release; la 4.0.0 no lo trae: usá `Get-FileHash`) y reemplazá `REEMPLAZAR_SHA256_X64` en `tools/chocolateyinstall.ps1`.
2. En **Windows Sandbox**, instalá Chocolatey, copiá esta carpeta y, en una consola de administrador:

   ```powershell
   choco pack
   choco install bloom-plus -s . -y
   ```

3. Probá abrir Bloom, cerrarlo y `choco uninstall bloom-plus -y`: la barra de tareas tiene que volver.

## Enviarlo

Con una cuenta en community.chocolatey.org y tu clave de API:

```powershell
choco apikey add --key <tu-clave> --source https://push.chocolatey.org/
choco push bloom-plus.4.0.0.nupkg --source https://push.chocolatey.org/
```

Después pasa por revisión; contestá lo que te pidan en la página del paquete.

En otra versión cambiá `version`, `iconUrl` y `licenseUrl` en el nuspec, y la URL y la huella en el script de instalación.

## Límite: instala por usuario

Chocolatey se usa desde una consola elevada y el instalador instala para el usuario actual. Si elevás con **otra** cuenta de administrador, Bloom queda en el perfil de esa cuenta, y desinstalar solo lo encuentra desde ella. Usalo desde tu propia cuenta.
