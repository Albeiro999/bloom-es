# Bloom Plus — Global Edition

**English** · Español, más abajo

A major release uniting **225 verified improvements** across performance, visual design, Windows taskbar parity, productivity, open platform extensibility, and **11 complete languages**.

**[Try it on the web, nothing to install](https://albeiro999.github.io/bloom-es/en/)**: the real Dock, Island and Settings running in your browser, now in **English and Spanish**.

As always, **new features come turned off by default** so your existing setup stays clean and predictable.

### ⚡ Speed, Stability & Low Memory

- **Native binary asset protocol (`bloom-asset://`)** with per-icon disk PNG cache replacing Base64/JSON pipelines.
- **Event-driven Win32 core:** WinEvents visibility, WebView2 suspend when hidden, lightweight mouse hook, `wmi` removed, `ComGuard` STA isolation, OLE/WIC leak fixes, and zero-stall UI (`App.tsx`, `useSettings.ts`, `Dock.tsx`, and `EdgeSurface v2` decoupled from frame-by-frame storms).
- **Per-window least-privilege capabilities**, Windows DPAPI encryption for private history/calendars, `bloom.exe --restore-taskbar`, and portable mode (`portable.flag`).

### 🎨 16 Complete Styles, Morphologies & Flowers 2.0

- **16 one-click styles** built on the **Bloom Look Engine** (OKLCH perceptual colors, APCA contrast, 6 orthogonal axes, shareable `.bloomlook` codes, Base16 import, 7 community palettes, 6 Bolivia + 6 world themes, wallpaper palette extraction, circadian solar cycle, and real Windows 11 DWM backdrop glass).
- **Island & Dock shapes:** move or float the Island (`notch`, `pill`, `corner-wing`, `top-bar`, `micro-line`, `split-pill`, or turn it `off`); shape the Dock (`docked`, `floating`, `full-width`, `left`/`right` vertical, `split` capsules, `shelf-3d`, or `borderless` OLED).
- **HUDs 2.0, 6 audio visualizers & 7 clock faces**, **Flowers 2.0** (10 SVG finishes, parametric shapes, Living Petals, uniform real-icon masks, folder icon pack importer), and **6 weather landscapes**.

### 🏝️ Island, Dock & Search Pro

- **Full Windows parity:** multi-monitor per-display modes, live DWM thumbnails & peek, Jump Lists, `HSHELL_FLASH`, `Win+T`/`Win+B` + Narrator ARIA, Dock folders, Workspaces, Virtual Desktops, minimize-to-icon fly animation, custom `Alt+Tab` switcher, and Dock clock/weather corner.
- **Island superpowers:** private encrypted `.ics` calendars + Next Meeting Join, World Clocks & 6 secondary calendars, Mirror, Ambient Sound mixer, Voice Memos, Teleprompter, Focus Garden, QR generator, Quick Look, Pin-to-Screen & Capture Annotator, clipboard images, WinRT notifications, call timer, DDC/CI monitor brightness, per-app mixer, and pin-to-desktop widgets.
- **Search & Open Platform:** offline pro calculator, currency converter, snippets, emoji `:`, Tab actions, browser bookmarks, Voidtools Everything (`WM_COPYDATA`), opt-in quick translator (`tr`), opt-in Live Activities (OBS, Steam, qBittorrent, interactive AI agents), local HTTP v1 Open Protocol (`127.0.0.1`), declarative local Script Commands, secure JSON Bloom Cards, and offline Community Hub.

### 🌍 11 Complete Languages, RTL & Touch 2-in-1

- **100% translated** in English, Spanish, Brazilian & European Portuguese, Simplified Chinese, Russian, German, French, Japanese, Polish, and Italian (including native tray menus and multi-language NSIS installer).
- **Full RTL layout readiness** (`dir` + CSS Logical Properties) and native **Touch / 2-in-1 / Pen** gestures.

---

# Español

Una edición mayor que reúne **225 mejoras verificadas** en rendimiento, diseño visual, paridad con la barra de Windows, productividad, plataforma abierta y **11 idiomas completos al 100%**.

**[Probala en la web, sin instalar nada](https://albeiro999.github.io/bloom-es/)**: el Dock, la Isla y los Ajustes de verdad funcionando en tu navegador, ahora en **español e inglés**.

Como siempre, **las funciones nuevas vienen apagadas de fábrica** para no alterar tu escritorio actual.

### ⚡ Velocidad, estabilidad y menor consumo

- **Protocolo binario nativo (`bloom-asset://`)** con caché PNG por ícono en disco en lugar de Base64/JSON.
- **Núcleo Win32 guiado por eventos:** WinEvents, suspensión de WebView2 al ocultarse, hook de mouse liviano, `wmi` eliminado, aislamiento STA con `ComGuard`, correcciones de fugas OLE/WIC y fin de los re-renders masivos (`App.tsx`, `useSettings.ts`, `Dock.tsx` y `EdgeSurface v2`).
- **Permisos mínimos por ventana**, cifrado Windows DPAPI para historial y calendarios privados, `bloom.exe --restore-taskbar` y modo portable (`portable.flag`).

### 🎨 16 estilos completos, nuevas formas y Flores 2.0

- **16 estilos en un clic** sobre **Bloom Look Engine** (colores perceptuales OKLCH, contraste APCA, 6 ejes independientes, códigos `.bloomlook`, importación Base16, 7 paletas comunitarias, 6 temas de Bolivia + 6 del mundo, paleta del fondo de pantalla, ciclo solar Circadiano y vidrio real DWM en Windows 11).
- **Formas de la Isla y del Dock:** mové la Isla o hacela flotar (`notch`, `pill`, `corner-wing`, `top-bar`, `micro-line`, `split-pill` o apagada `off`); Dock pegado, flotante, ancho completo, vertical izquierda/derecha, cápsulas divididas (`split`), repisa 3D (`shelf-3d`) o sin fondo (`borderless`).
- **HUDs 2.0, 6 visualizadores de audio y 7 caras de reloj**, **Flores 2.0** (10 acabados SVG, formas paramétricas, pétalos vivos, silueta pareja para íconos reales e importador de carpetas de íconos) y **6 paisajes climáticos**.

### 🏝️ Isla, Dock y Buscador Pro

- **Paridad total con Windows:** varios monitores con modo por pantalla, miniaturas DWM en vivo y Peek, Jump Lists, `HSHELL_FLASH`, `Win+T`/`Win+B` + Narrador, carpetas en el Dock, Workspaces, Escritorios Virtuales, vuelo al minimizar, cambiador `Alt+Tab` propio y reloj/clima en el Dock.
- **Superpoderes en la Isla:** calendarios `.ics` privados cifrados con «Unirse», relojes del mundo y 6 calendarios secundarios, espejo, sonidos de ambiente, notas de voz, teleprompter, jardín de concentración, códigos QR, Vista rápida, fijar/anotar capturas, imágenes en el portapapeles, avisos WinRT, cronómetro de llamadas, brillo DDC/CI, mezclador por programa y widgets fijos en el escritorio.
- **Buscador y Plataforma Abierta:** calculadora Pro sin internet, conversor de monedas, fragmentos, emojis `:`, panel `Tab`, marcadores, Voidtools Everything (`WM_COPYDATA`), traductor rápido opt-in (`tr`), Live Activities opt-in (OBS, Steam, qBittorrent, agentes IA interactivos), API abierta HTTP v1 local (`127.0.0.1`), comandos script locales, tarjetas declarativas Bloom Cards y galería Comunidad sin conexión.

### 🌍 11 idiomas completos, RTL y soporte táctil 2-en-1

- **Traducido al 100%** en español, inglés, portugués (Brasil y Portugal), chino simplificado, ruso, alemán, francés, japonés, polaco e italiano (incluyendo bandeja nativa e instalador NSIS multi-idioma).
- **Preparación completa RTL** (`dir` dinámico y propiedades lógicas CSS) y soporte nativo **táctil, 2-en-1 y lápiz**.
