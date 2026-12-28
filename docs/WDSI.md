# Enviar el instalador a Microsoft (WDSI)

Defender a veces marca el instalador como `Trojan:Script/Wacatac.B!ml`: es una sospecha automática, porque no está firmado y casi nadie lo descargó todavía. Microsoft lo revisa si se lo mandás. Hay que hacerlo **con cada versión**: el archivo cambia y la revisión no pasa de una a otra.

Lo enviás vos, con tu cuenta de Microsoft. No va en `build-es.yml`: el formulario pide iniciar sesión y no tiene una vía automática pública.

## Pasos, después de publicar

1. Bajá el instalador del Release, sacá su huella y abrí el formulario:

   ```powershell
   ./scripts/wdsi.ps1
   ```

   Sin nada más usa la última versión publicada; para otra, `./scripts/wdsi.ps1 -Version 4.0.0`. Deja el archivo en Descargas y copia al portapapeles el texto para el formulario.
2. En la página, entrá con tu cuenta y elegí **Software developer**.
3. Subí el instalador y marcá que se detectó por error (**Incorrectly detected as malware/malicious**). Si Defender te mostró un nombre de detección, ponelo; si no, dejalo vacío.
4. Pegá el texto en la información adicional y enviá.
5. Guardá el enlace del envío. Cuando diga que no es malware, actualizá Defender y probá de nuevo.

Esto ayuda con **Defender**. El aviso azul de SmartScreen es otra cosa: se va con la firma del instalador y con las descargas.
