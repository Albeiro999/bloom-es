# Firmar Bloom Plus

Hoy el instalador no está firmado y Windows muestra "Windows protegió tu PC". La ruta elegida es **Certum Open Source Code Signing**.

No va por SignPath, porque no acepta versiones modificadas sin instaladores upstream firmados. Tampoco por la Microsoft Store, que Albeiro descartó.

## Qué esperar

- Firmar pone tu nombre como editor y prueba que el archivo no se modificó.
- **No quita el aviso de SmartScreen de un día para el otro**: un certificado nuevo arranca con poca reputación y la junta con las descargas.
- Para Defender está [WDSI.md](WDSI.md).

## Sacar el certificado

Precios, requisitos y plazos cambian: confirmalos en el sitio de Certum antes de pagar.

1. En la tienda de Certum, comprá el certificado **Open Source Code Signing** en su versión en la nube (**SimplySign**). Existe también con tarjeta y lector físicos.
2. Verificá tu identidad: piden un documento y datos del proyecto de código abierto (el repo público y su licencia GPL-3.0). Confirmá en Certum qué documentos aceptan para Bolivia.
3. Cuando lo aprueben, activalo e instalá la app de SimplySign en el teléfono (genera el código OTP) y **SimplySign Desktop** en la PC.
4. Fijate hasta cuándo vale y anotá la renovación.

## Firmar en tu PC

1. Abrí SimplySign Desktop e iniciá sesión con el código del teléfono. El certificado aparece en tu almacén de Windows.
2. Sacá la huella SHA-1:

   ```powershell
   Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Format-List Subject, Thumbprint, NotAfter
   ```

3. Firmá y comprobá (signtool viene con el Windows SDK):

   ```powershell
   signtool sign /sha1 <huella> /tr http://time.certum.pl /td sha256 /fd sha256 archivo.exe
   signtool verify /pa /v archivo.exe
   ```

El sello de tiempo (`/tr`) hace que la firma siga valiendo cuando venza el certificado.

## En el CI

| Secreto | Qué es |
| --- | --- |
| `CERTUM_CERT_SHA1` | La huella del certificado. No es secreta en sí, pero enciende la firma. |

Con el secreto **y** el certificado presente en la máquina, `build-es.yml` firma `bloom.exe` (antes de meterlo en el instalador), el instalador y la copia portable. ARM64 va sin firma.

**Limitación:** la clave no se puede exportar y SimplySign pide un código OTP para abrir la sesión. En un runner de GitHub (`windows-latest`) no hay sesión, así que el certificado no está: la corrida avisa y **publica sin firma**. Para firmar desde el CI hace falta un runner propio con la sesión abierta, o firmar a mano en tu PC (y entonces volver a subir los archivos, rehacer `SHA256SUMS.txt` y las huellas de las notas; la atestación deja de coincidir). Antes de prometer que las versiones salen firmadas, probalo.

## Minisign para el actualizador (más adelante, C-47)

Es otra firma, aparte de Certum: la usa el actualizador de Tauri para aceptar solo tus archivos. **Todavía no se activa**: el actualizador sigue apagado (`UPDATES_ENABLED = false`).

1. Generá las claves fuera del repo:

   ```powershell
   bun run tauri signer generate -w $HOME\.tauri\bloom-plus.key
   ```

2. La **pública** (`.key.pub`) va en `plugins.updater.pubkey` de `src-tauri/tauri.conf.json`. La que está ahora es la del upstream.
3. La **privada** y su contraseña van en los secretos `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, más una copia guardada fuera de la PC. Si se pierde, los instalados no aceptan más actualizaciones.
