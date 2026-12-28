# Bloom Plus en WinGet

Plantillas de `Albeiro999.BloomPlus`. El primer envío se hace a mano; después lo manda el job `winget` de `build-es.yml` si existe el secreto `WINGET_TOKEN`.

## Primer envío

1. Publicá la versión y sacá las huellas de `SHA256SUMS.txt` del Release. La 4.0.0 no trae ese archivo: calculala con `Get-FileHash` sobre el instalador descargado.
2. Copiá solo los `.yaml` a una carpeta vacía y reemplazá `REEMPLAZAR_SHA256_*`. Si no hay instalador ARM64, borrá esa entrada. En otra versión, cambiá también `PackageVersion` y las URLs.
3. Revisá: `winget validate <carpeta>`.
4. **Probalo en una PC limpia** (o Windows Sandbox) antes de enviar: `winget settings --enable LocalManifestFiles` (como administrador) y `winget install --manifest <carpeta>`. Probá abrir, cerrar y desinstalar.
5. Enviá el PR a `microsoft/winget-pkgs`, en `manifests/a/Albeiro999/BloomPlus/<versión>/`. Podés usar `wingetcreate submit <carpeta>`, o armar el manifiesto de cero con `komac new Albeiro999.BloomPlus`.

## Para las versiones siguientes

El job necesita un token clásico con permiso `public_repo` en el secreto `WINGET_TOKEN` y un fork de `microsoft/winget-pkgs` en la cuenta `Albeiro999`. Si una versión sale sin ARM64 y la anterior lo tenía, revisá el PR a mano.

## Scoop

`packaging/scoop/bloom-plus.json` instala el ZIP portable. La 4.0.0 no tiene portable: su hash es el marcador `REEMPLAZAR_SHA256_PORTABLE` y no se puede instalar. Con la primera versión que lo traiga, cambiá versión, URL y hash (salen de `SHA256SUMS.txt`) y recién ahí sumalo a un bucket.
