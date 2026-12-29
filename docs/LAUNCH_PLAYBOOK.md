# Playbook de lanzamiento (B-110)

**Regla de oro: la Ola 1 no sale hasta que la Ola 0 esté completa.**

Los textos para publicar van en inglés. Sin presupuesto: la ventaja es que se puede probar en el navegador.

## Ola 0: bloqueantes

Marcá una casilla solo cuando lo hayas comprobado.

- [ ] **Idiomas.** EN y ES completos y los principales definidos. Se mira: `bun run i18n:check` y `src/i18n/locales/` (hoy `fr`, `it` y `ru` están a medias y `pt-BR` y `pt-PT`, vacíos).
- [ ] **Firma Certum (B-104).** `signtool verify /pa /v <instalador>` sobre el archivo del Release. Ver `docs/CODE_SIGNING.md`.
- [ ] **WinGet (B-105).** `winget show Albeiro999.BloomPlus` lo encuentra y se instaló en una PC limpia. Ver `packaging/winget/README.md`.
- [ ] **Portable y Scoop (B-106).** El Release trae el `-portable.zip` y `packaging/scoop/bloom-plus.json` tiene su huella real.
- [ ] **SLSA, SHA256SUMS y VirusTotal (B-107).** El Release trae `SHA256SUMS.txt` y el enlace de VirusTotal en las notas; `gh attestation verify <archivo> -R Albeiro999/bloom-es` pasa.
- [ ] **WDSI (C-68).** Instalador de **esa** versión enviado y respuesta guardada. Ver `docs/WDSI.md`.
- [ ] **Actualizador (C-47).** De la versión anterior instalada se actualiza a la nueva, en una PC de prueba. Ver `updater.rs` y el Release (`latest.json`).
- [ ] **Web con guía de SmartScreen (B-108).** Abrir https://albeiro999.github.io/bloom-es/ y https://albeiro999.github.io/bloom-es/en/ en una ventana privada: cargan, la demo anda y la guía se ve. El README no dice que la página está solo en español.
- [ ] **Estabilidad.** Una semana de uso en 3 PC sin cierres. Anotá PC, versión y fechas.
- [ ] **Video** de 45 s a 1920x1080 y 60 fps, grabado con la versión publicada.

La 4.0.0 publicada solo trae el instalador x64: sin portable ni `SHA256SUMS.txt`, y sin `--restore-taskbar`. Hace falta una versión nueva antes de la Ola 1.

### Guion del video

| Segundos | Qué se ve | Texto en pantalla |
|---|---|---|
| 0-3 | Escritorio con la barra normal, y aparece el Dock | Your taskbar, reimagined |
| 3-9 | El puntero recorre el Dock: lupa y vistas previas | A Dock for Windows |
| 9-15 | Carpeta en abanico y un grupo de apps | Folders and app groups |
| 15-22 | La Isla: música con portada y letra | An Island at the top |
| 22-28 | Centro de control: volumen y brillo | Quick controls |
| 28-34 | Alt + Space: una cuenta y abrir una app | Search everything |
| 34-40 | Flores y cambio de flor | Every app, its own flower |
| 40-45 | Logo y dirección de la web | Free and open source. Try it in your browser. |

Sin notificaciones, nombres ni archivos personales a la vista. Música solo con derecho a usarla; si no, sin audio.

## Ola 1: Reddit y Hacker News

Orden propuesto (ajustalo si no podés estar contestando ese día):

| Día | Dónde |
|---|---|
| 1 | r/desktops |
| 3 | r/Windows11 |
| 5 | r/windowsapps |
| 8 | Show HN |

El mismo día, **antes de publicar, leé las reglas de autopromoción del subreddit**: cambian. Si no lo permiten, no publiques ahí.

### r/desktops

**Title:** `I replaced my Windows taskbar with a Dock and an Island (free, open source)`

> This is Bloom Plus: a Dock at the bottom and an Island at the top with music, weather and quick controls. Every app can be drawn as its own glass flower.
> It's a fork of Bloom by sehaz / little-systems, GPL-3.0, for Windows 10/11.

**First comment:** `Try it in your browser, no install: https://albeiro999.github.io/bloom-es/en/ — Code and download: https://github.com/Albeiro999/bloom-es`

### r/Windows11

**Title:** `Bloom Plus: a free, open-source Dock and Island that replaces the Windows 11 taskbar`

> I've been building a fork of Bloom (by sehaz / little-systems). It hides the taskbar and gives you a Dock, plus an Island at the top with a control center, calendar, clipboard history and search on Alt + Space.
> New features come turned off, so you only get what you ask for. No accounts, ads or telemetry.

**First comment:** `Demo in the browser: https://albeiro999.github.io/bloom-es/en/ — Source and download: https://github.com/Albeiro999/bloom-es — Quitting Bloom from the tray brings the normal taskbar back.`

### r/windowsapps

**Title:** `[Free/OSS] Bloom Plus – Dock + Island for Windows 10/11`

> What it does: replaces the taskbar with a Dock; adds an Island with music and synced lyrics, quick controls, weather, notes and reminders; search on Alt + Space.
> Price: free, GPL-3.0. Fork of Bloom by sehaz / little-systems. I maintain this fork and I'd like to hear what breaks.

**First comment:** el mismo de r/Windows11.

### Show HN

Reglas (https://news.ycombinator.com/showhn.html): el título empieza con "Show HN"; se puede probar sin registro; lo hiciste vos y estás para conversar; está listo; **no pidas votos ni comentarios a amigos**; una versión nueva sola no suele alcanzar.

**Title:** `Show HN: Bloom Plus – a Dock and an Island that replace the Windows taskbar`
**URL:** `https://albeiro999.github.io/bloom-es/en/`

**First comment:**

> Hi HN. Bloom Plus is my fork of Bloom (https://github.com/little-systems/bloom), by sehaz and little-systems, who did the original work. It's built with Tauri v2: a Rust backend talking to Win32 and a React frontend.
> The page runs the real Dock, Island and Settings in your browser, so you can try them without installing. The app itself is Windows 10/11 only. Source (GPL-3.0): https://github.com/Albeiro999/bloom-es
> I'm around to answer questions, and bug reports are welcome.

### Respuestas preparadas

Revisá cada una contra la versión publicada antes de usarla.

**Is it a virus? Why does SmartScreen warn me?**
> SmartScreen warns about new installers with little reputation, and Defender has flagged ours heuristically (Wacatac.B!ml). The source is public, the release has SHA-256 hashes and you can build it yourself. If you're not comfortable, don't run it — try the web demo instead.

Si ya está firmado, sumá quién figura como editor. No digas que la firma quita el aviso enseguida.

**Why a fork?**
> I wanted Bloom complete in Spanish and with a few things of my own, so I maintain Bloom Plus separately. Credit for the original goes to sehaz and little-systems; if you like it, support them: https://buymeacoffee.com/sehaz

**How much memory does it use?**
> On my PC (Windows __, version __, defaults): medir antes: ____ MB idle, measured with ____. It runs on WebView2, so count those processes too.

**Does it modify Windows?**
> It hides the taskbar while it runs, reserves screen space for a fixed Dock or Island, and can start with Windows. Some buttons change Windows settings when you press them (for example, dark mode). Quitting or uninstalling gives you the taskbar back.

**Any telemetry?**
> No accounts, ads or telemetry. It goes online for weather (Open-Meteo, and GeoJS if you ask it to find your city), lyrics if you turn them on (LRCLIB), optional currency rates (Frankfurter) and to check GitHub for new versions.

**How do I get the normal taskbar back?**
> Right-click the tray icon and choose Quit Bloom, or uninstall it. If something went wrong, run `bloom --restore-taskbar`.

## Ola 2: Product Hunt, AlternativeTo y Awesome Lists

Arrancala una semana después de Show HN, si no hay motivos para pausar.

### Product Hunt

Datos de help.producthunt.com, "Build your product page": el lanzamiento programado se ve desde la medianoche, hora del Pacífico. Logo 240x240 px (hasta 2 MB), galería 1270x760 recomendada, nombre hasta 40 caracteres, tagline hasta 60, descripción hasta 500.

- **Name:** `Bloom Plus`
- **Tagline:** `A free Dock and Island that replace your Windows taskbar`
- **Description:**

```text
Bloom Plus replaces the Windows taskbar with a Dock and adds an Island at the top of your screen: music with synced lyrics, quick controls, weather, calendar, clipboard history and search on Alt + Space. New features come turned off, so you only add what you want. No accounts, ads or telemetry. Free and open source (GPL-3.0), for Windows 10 and 11. A fork of Bloom by sehaz and little-systems. Try the Dock and Island in your browser before installing.
```

**First comment:** el de Show HN, cambiando "Hi HN" por "Hi Product Hunt".

### AlternativeTo

Cargá la ficha con la descripción de arriba, licencia GPL-3.0, plataforma Windows y la web. Proponela como alternativa a **MyDockFinder, Seelen UI, NotchNook y Dropover** (Dropover por el estante de archivos). No hables mal de ellos ni digas que hace todo lo que hacen.

### Awesome Lists

Buscá listas de Windows y de apps Tauri activas, leé su guía de contribución y mandá un PR por lista:

`- [Bloom Plus](https://github.com/Albeiro999/bloom-es) - Replaces the Windows taskbar with a Dock and adds an Island. GPL-3.0.`

## Ola 3: creadores y Chocolatey

### Media Kit

Una carpeta comprimida con:

| Archivo | Medidas |
|---|---|
| `logo-240.png` y `logo-1024.png` (de `src-tauri/icons/1024x1024.png`) | 240x240 y 1024x1024 |
| 4 a 6 capturas propias: Dock, Isla, búsqueda, flores, Ajustes | 1270x760 |
| `bloom-plus-45s.mp4` | 1920x1080, 60 fps |
| `factsheet-en.txt`: descripción, versión, enlaces, licencia y crédito | - |

**Correo (inglés)**

> Subject: Bloom Plus — a free, open-source Dock for Windows
>
> Hi [name], I watched your video about [topic]. I maintain Bloom Plus, a free fork of Bloom (by sehaz / little-systems) that replaces the Windows taskbar with a Dock and an Island. You can try it in your browser: https://albeiro999.github.io/bloom-es/en/
> Media kit: [link]. No payment and no strings: cover it only if it's useful to your audience. Thanks, Albeiro

**Correo (español)**

> Asunto: Bloom Plus, un Dock gratis y de código abierto para Windows
>
> Hola [nombre], vi tu video sobre [tema]. Mantengo Bloom Plus, una versión gratuita derivada de Bloom (de sehaz / little-systems) que cambia la barra de tareas de Windows por un Dock y una Isla. Lo podés probar en el navegador: https://albeiro999.github.io/bloom-es/
> Kit de prensa: [enlace]. No hay pago ni compromiso: mostralo solo si le sirve a tu público. Gracias, Albeiro

Un correo por creador, personalizado, y como mucho un seguimiento.

### Chocolatey

Ver `packaging/chocolatey/README.md`.

## Qué medir y cuándo parar

Sin herramientas de analítica: Bloom no tiene telemetría. Mirá una vez por día durante cada ola y anotá:

```powershell
gh api repos/Albeiro999/bloom-es/releases --jq '.[] | .tag_name as $t | .assets[] | "\($t) \(.name) \(.download_count)"'
gh issue list -R Albeiro999/bloom-es --state open
```

Las descargas no son usuarios: incluyen repeticiones y actualizaciones.

**Pausá la ola siguiente si:**

- alguien no puede recuperar la barra de tareas, o pierde ajustes o archivos;
- dos o más personas reportan el mismo cierre o falla de instalación;
- Defender u otro antivirus bloquea el instalador actual;
- la web o la descarga no andan;
- se acumulan issues que no llegás a contestar en 48 horas.

Seguí cuando esté arreglado, publicado y probado.

## Qué NO hacer

- Comprar votos, estrellas o reseñas, ni usar cuentas falsas.
- Pedir votos o comentarios a amigos.
- Repetir el mismo texto por todos lados ni insistir por privado.
- Prometer cosas que no están en la versión publicada.
- Usar capturas, videos o textos de otros.
- Sacar el crédito a sehaz y little-systems.
