# Plan: funciones nuevas de Bloom en español

> **Para agentes:** SUB-SKILL REQUERIDA: usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para ejecutar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** completar las 4 funciones a medias y agregar las 7 que faltan, de la más simple a la más difícil.

**Arquitectura:** cada función sigue el patrón existente: lógica pura en un módulo chico y testeable (Rust en `src-tauri/src/<modulo>.rs`, TS en `src/<modulo>.ts`), comando Tauri registrado en `generate_handler!` de `main.rs`, UI en `App.tsx` (Island), `Dock.tsx` (Dock) o `src/settings/*Tab.tsx` (Ajustes), y un ajuste `bloom-*` nuevo cuando haga falta.

**Stack:** Tauri v2, Rust (crate `windows` 0.62, features en `src-tauri/Cargo.toml`), React 19 + TS, Bun, i18next.

**Spec:** el relevamiento del 2026-12-01 (tabla Existe / A medias / Falta, en la conversación). No hay spec aparte.

## Restricciones globales

- Todo texto visible va con `t("...")`: clave nueva en `src/i18n/locales/en.json` **y** `es.json`. Después: `bun run i18n:reference`.
- Ajustes: valores string (`"true"`/`"false"`), prefijo `bloom-`, documentados en `SETTINGS.md`. Patrón de alta en `src/settings/useSettings.ts`: `useState` inicial desde `localStorage`, entrada en `apply(...)`, entrada en el mapa de setters, función `save...`.
- Comando Rust nuevo → registrarlo en `generate_handler!` (`src-tauri/src/main.rs`). Feature Win32 nueva → agregarla en `src-tauri/Cargo.toml`. Permiso de plugin nuevo → `src-tauri/capabilities/default.json`.
- Commits con conventional commits (`feat:`, `fix:`), uno por tarea, terminando en `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No tocar nada fuera de lo que pide la tarea.

## Puertas de verificación (correr al final de CADA tarea, en tu PC)

```powershell
bun run build
bun run i18n:check
bun run i18n:reference --check
bun run i18n:test
```
```powershell
cd src-tauri; cargo fmt --check; cargo clippy --locked --all-targets -- -D warnings; cargo test --locked; cd ..
```
Tests de TS puros: `bun test tests/<archivo>.test.ts` (Bun trae test runner; no hay script general). Van en `tests/` (raíz), no en `src/`: `tsconfig.json` incluye `src` y `tsc` no conoce `bun:test`. Si el módulo lee `localStorage` al cargarse, el test define un `localStorage` falso en `globalThis` y hace `await import("../src/<modulo>")`.
Prueba a mano: `bun run tauri dev` y seguir el "Cómo se verifica" de cada tarea, con Ajustes → General → Idioma → Español.

## Foco de revisión (fallos probables que ningún test cubre solo)

1. **Papelera vacía o el usuario cancela el diálogo de Windows** → no debe mostrar error. Test en Tarea 1.
2. **Carpeta enorme o sin permisos** (ej. Descargas con 5000 archivos) → abanico rápido, máximo 20 ítems, sin congelar el Dock. Test en Tarea 6.
3. **Grupo con una app que ya no existe** → abre las demás y avisa una vez. Test en Tarea 7.
4. **Portapapeles con texto gigante o contraseñas** → recortar a 2000 caracteres y no persistir en disco por defecto. Test en Tarea 8.
5. **Dos perfiles cuyas reglas coinciden a la vez** → gana el primero de la lista, sin parpadeo entre ambos. Test en Tarea 10.

---

# FASE 1 — Lo simple (una tarde cada una)

### Tarea 1: Vaciar papelera desde el Dock  (🟡 → 🟢) ✅ HECHA

**Archivos:**
- Modificar: `src-tauri/src/dock_extras.rs` (comando nuevo + test)
- Modificar: `src-tauri/src/main.rs` (registrar comando)
- Modificar: `src/Dock.tsx` (~línea 1966, menú contextual de extras)
- Modificar: `src/i18n/locales/en.json`, `es.json` (`ui.dock.emptyRecycleBin`: "Empty Recycle Bin" / "Vaciar papelera")

**Interfaces:**
- Produce: `#[tauri::command] pub async fn empty_recycle_bin() -> Result<(), String>`

- [x] **Paso 1:** test en `dock_extras.rs`: `fn empty_bin_result_ignores_already_empty()` que verifica que `map_empty_bin_hresult(S_OK)` y `map_empty_bin_hresult(E_UNEXPECTED)` (papelera ya vacía) y `HRESULT_FROM_WIN32(ERROR_CANCELLED)` devuelven `Ok(())`, y otro HRESULT devuelve `Err`.
- [x] **Paso 2:** `cargo test --locked empty_bin` → FALLA (no existe la función).
- [x] **Paso 3:** implementar `fn map_empty_bin_hresult(hr: HRESULT) -> Result<(), String>` y `empty_recycle_bin()` con `SHEmptyRecycleBinW(None, None, 0)` (flags 0 = Windows muestra su propio diálogo de confirmación; no hace falta uno nuestro). Al terminar, el Dock refresca extras con `setDockExtrasRevision`.
- [x] **Paso 4:** en `Dock.tsx`, si `contextMenu.extra.kind === "recycle-bin"`, ítem "Vaciar papelera" que llama `invoke("empty_recycle_bin")` y luego refresca.
- [x] **Paso 5:** puertas de verificación → PASAN. Commit `feat: vaciar papelera desde el Dock`.

**Cómo se verifica:** tirá un archivo a la papelera → click derecho en la papelera del Dock → "Vaciar papelera" → aparece el diálogo de Windows → aceptar → el ícono pasa a vacío. Repetí con la papelera vacía: no aparece ningún error.

### Tarea 2: Efecto vidrio ajustable  (🟡 parcial, primera mitad) ✅ HECHA

**Archivos:**
- Modificar: `src/theme.ts` (leer `bloom-theme-blur`, escribir variable CSS `--bloom-blur`)
- Modificar: `src/Dock.css` (líneas 61, 370, 425, 482), `src/App.css` (cada `backdrop-filter: blur(...)`)
- Modificar: `src/settings/useSettings.ts`, `src/settings/AppearanceTab.tsx` (slider 0–40)
- Modificar: `SETTINGS.md`, `en.json`, `es.json` (`settings.appearance.blur`, `settings.appearance.blurDesc`)
- Test: `tests/theme.test.ts`

**Interfaces:**
- Produce: `export function parseBlur(raw: string | null): number` en `theme.ts` (default 20, recorta a 0–40, basura → 20). Ajuste `bloom-theme-blur`, string de px, default `"20"`.

- [x] **Paso 1:** `tests/theme.test.ts`: `parseBlur(null) === 20`, `parseBlur("35") === 35`, `parseBlur("99") === 40`, `parseBlur("-3") === 0`, `parseBlur("abc") === 20`.
- [x] **Paso 2:** `bun test tests/theme.test.ts` → FALLA.
- [x] **Paso 3:** implementar `parseBlur`; al aplicar el tema, `document.documentElement.style.setProperty("--bloom-blur", `${px}px`)`. En el CSS: `blur(20px)` → `blur(var(--bloom-blur, 20px))`. Los blur que hoy son 25/40px se dejan proporcionales: `calc(var(--bloom-blur, 20px) * 1.25)` y `* 2`.
- [x] **Paso 4:** slider en Apariencia con el patrón de `bloom-theme-opacity`.
- [x] **Paso 5:** `bun test tests/theme.test.ts` + puertas → PASAN. Commit `feat: intensidad de vidrio ajustable`.

**Alcance real (descubierto al implementar):** las barras del Dock y de la Island no usan `backdrop-filter`; su "vidrio" es solo transparencia (`--bloom-bg`). Un `backdrop-filter` dentro de un webview no puede desenfocar el escritorio que está detrás de la ventana. Para eso haría falta el acrílico de Windows (DWM), que es otro cambio y queda fuera. El slider afecta los popups del Dock: vista previa, menú contextual, submenú, "agregar app" y aviso.

**Cómo se verifica:** Ajustes → Apariencia → mover "Desenfoque del vidrio" a 0 y a 40 → pasar el mouse por un ícono abierto (vista previa) y hacer click derecho (menú): el fondo de esos popups pasa de nítido a muy borroso.

### Tarea 3: Notas rápidas en la Island  (🔴 → 🟢) ✅ HECHA

**Archivos:**
- Crear: `src/components/NotesPanel.tsx`
- Modificar: `src/App.tsx` (líneas 85–86: `NotchPanel` y `NOTCH_PANELS` suman `"notes"`; línea ~1982: habilitado por ajuste; render del panel)
- Modificar: `src/settings/useSettings.ts`, `src/settings/NotchTab.tsx` (toggle)
- Modificar: `SETTINGS.md`, `en.json`, `es.json` (`notch.notes.title`, `notch.notes.placeholder`, `settings.notch.notes`, `settings.notch.notesDesc`)

**Interfaces:**
- Produce: ajustes `bloom-notch-notes-enabled` (default `"false"`) y `bloom-notes-text` (texto, máx. 5000 caracteres). `bloom-notch-default-panel` / `bloom-notch-last-panel` aceptan `"notes"`.

- [x] **Paso 1:** `NotesPanel` = `<textarea>` controlado; guarda con `saveSetting("bloom-notes-text", ...)` usando `useTrailingThrottle` (ya existe en `src/hooks/`) a 500 ms, y recorta a 5000.
- [x] **Paso 2:** sumar `"notes"` al tipo y a la lista; respetar la regla de "al menos un panel encendido".
- [x] **Paso 3:** puertas → PASAN. Commit `feat: panel de notas rápidas en la Island`.

**Cómo se verifica:** activar en Ajustes → Island → Notas → abrir la Island → escribir → cerrar Bloom desde la bandeja → abrirlo de nuevo: el texto sigue ahí. Escribir en la Island no debe disparar atajos del Dock.

---

# FASE 2 — Media dificultad

### Tarea 4: Pomodoro con ciclos  (🟡 → 🟢) ✅ HECHA

Supuesto: el aviso actual (sonido + la Island se asoma) ya cumple "aviso al terminar". Lo que falta son los ciclos. Valores fijos: 25 min trabajo, 5 min descanso, 15 min descanso largo cada 4 pomodoros (sin ajustes nuevos, YAGNI).

**Archivos:**
- Crear: `src/pomodoro.ts`, `tests/pomodoro.test.ts`
- Modificar: `src/App.tsx` (bloque del timer, líneas ~2018–2180 y botones ~4489–4542)
- Modificar: `en.json`, `es.json` (`notch.pomodoro.start`, `.work`, `.shortBreak`, `.longBreak`, `.round` con `{{n}}`)

**Interfaces:**
- Produce:
  - `type PomodoroPhase = "work" | "short-break" | "long-break"`
  - `interface PomodoroState { phase: PomodoroPhase; round: number }` (round 1–4)
  - `export const PHASE_SECONDS: Record<PomodoroPhase, number>` = `{ work: 1500, "short-break": 300, "long-break": 900 }`
  - `export function nextPhase(s: PomodoroState): PomodoroState`

- [x] **Paso 1:** tests: `{work,1}`→`{short-break,1}`; `{short-break,1}`→`{work,2}`; `{work,4}`→`{long-break,4}`; `{long-break,4}`→`{work,1}`.
- [x] **Paso 2:** `bun test tests/pomodoro.test.ts` → FALLA.
- [x] **Paso 3:** implementar `nextPhase`.
- [x] **Paso 4:** en `App.tsx`: botón "Pomodoro" junto al timer. Al llegar a 0 en modo Pomodoro, se mantiene el sonido + asomarse, y luego se carga `PHASE_SECONDS[next.phase]` sin arrancar solo (el usuario toca ▶). Se muestra la etiqueta de fase y "Ronda n/4". El timer manual queda igual.
- [x] **Paso 5:** `bun test` + puertas → PASAN. Commit `feat: ciclos Pomodoro en el temporizador`.

**Cómo se verifica:** para no esperar 25 minutos, cambiá temporalmente `PHASE_SECONDS.work` a 5 en tu copia (sin commitearlo): suena, la Island se asoma y muestra "Descanso corto".

### Tarea 5: Modo concentración  (🔴 → 🟢 con límite) ✅ HECHA

Límite: Windows no tiene API pública para activar "No molestar" desde una app. Este modo **oculta el Dock y silencia los avisos de Bloom** (asomarse por música, alertas de agentes, batería baja), y deja el botón para abrir la configuración de notificaciones de Windows.

**Archivos:**
- Modificar: `src/App.tsx` (botón luna ~línea 4176: un click alterna el modo y el click derecho abre la configuración de Windows; los avisos se cortan donde hoy se dispara el peek)
- Modificar: `src/Dock.tsx` (escuchar `bloom-focus-mode` → ocultarse como en modo peek)
- Modificar: `src/hooks/useAgentAlerts.ts` (no mostrar alertas con el modo activo)
- Modificar: `SETTINGS.md`, `en.json`, `es.json` (reusar `notch.commandCenter.focusDnd` con `{{state}}`)

**Interfaces:**
- Produce: ajuste `bloom-focus-mode` (`"true"`/`"false"`, default `"false"`), sincronizado por la vía normal `settings-changed`.

- [x] **Paso 1:** alternar el ajuste desde el botón; tooltip con `focusDnd` y estado.
- [x] **Paso 2:** el Dock se oculta mientras esté en `"true"` y el borde inferior no lo revela. Al apagarlo vuelve al modo previo.
- [x] **Paso 3:** cortar los peek y las alertas detrás del flag.
- [x] **Paso 4:** puertas → PASAN. Commit `feat: modo concentración`.

**Cómo se verifica:** activar con la luna → el Dock desaparece, poner música no hace asomar la Island → desactivar → todo vuelve. Reiniciar Bloom con el modo activo: arranca oculto (es lo esperado).

### Tarea 6: Carpetas en abanico/cuadrícula  (🟡 → 🟢) ✅ HECHA

**Archivos:**
- Modificar: `src-tauri/src/dock_extras.rs` (comando + test), `src-tauri/src/types.rs` (struct), `src-tauri/src/main.rs`
- Crear: `src/components/FolderStack.tsx`, `src/components/FolderStack.css`
- Modificar: `src/Dock.tsx` (`handleExtraClick`, línea ~859: carpetas → abrir el stack en vez del Explorador; Ctrl+click o "Abrir" del menú sigue abriendo el Explorador)
- Modificar: `en.json`, `es.json` (`ui.dock.openInExplorer`, `ui.dock.folderEmpty`)

**Interfaces:**
- Produce: `#[derive(Serialize)] pub struct FolderEntry { name: String, path: String, is_dir: bool, icon: Option<String> }` y `#[tauri::command] pub async fn list_folder_entries(path: String, limit: usize) -> Result<Vec<FolderEntry>, String>`. Ordena por fecha de modificación (más nuevo primero), oculta los archivos ocultos y de sistema, `limit` se recorta a 20. Íconos con `icon_for_path` (ya existe).

- [x] **Paso 1:** test Rust `fn lists_newest_first_and_caps_limit()` en un dir temporal (`std::env::temp_dir()` + subcarpeta única) con 25 archivos de mtime creciente: devuelve 20 y el primero es el más nuevo. Test `fn missing_folder_is_err()`.
- [x] **Paso 2:** `cargo test --locked folder` → FALLA.
- [x] **Paso 3:** implementar (`std::fs::read_dir`; separar la parte pura `sort_and_cap(Vec<(FolderEntry, SystemTime)>, usize)` para el test).
- [x] **Paso 4:** `FolderStack`: popup encima del ícono, en abanico si hay ≤ 8 ítems y en cuadrícula si hay más. Click → `open_dock_extra("custom", path)`. Pie: "Abrir en el Explorador". Cierra con Esc o al hacer click afuera.
- [x] **Paso 5:** `cargo test` + puertas → PASAN. Commit `feat: carpetas del Dock en abanico`.

**Cómo se verifica:** click en Descargas en el Dock → aparecen los últimos archivos → click en uno, se abre. Probar con una carpeta vacía y con una de más de 1000 archivos (tiene que abrir en menos de 1 s).

### Tarea 7: Grupos de apps  (🔴 → 🟢) ✅ HECHA

**Archivos:**
- Crear: `src/dockGroups.ts`, `tests/dockGroups.test.ts`
- Modificar: `src/Dock.tsx` (renderizar los grupos después de las apps fijadas; click = abrir todas; menú: "Abrir grupo", "Quitar grupo")
- Modificar: `src/settings/DockTab.tsx` (crear y editar grupos: nombre + elegir entre las apps fijadas)
- Modificar: `src/settings/useSettings.ts`, `SETTINGS.md`, `en.json`, `es.json` (`ui.dock.openGroup`, `ui.dock.removeGroup`, `ui.dock.groupAppMissing` con `{{name}}`, `settings.dock.groups*`)

**Interfaces:**
- Produce:
  - `interface DockGroup { id: string; name: string; apps: string[] }` (`apps` = `AppInfo.path`)
  - `parseGroups(raw: string | null): DockGroup[]` (JSON inválido → `[]`; descarta grupos sin nombre o sin apps)
  - `serializeGroups(groups: DockGroup[]): string`
  - Ajuste `bloom-dock-groups`, JSON, default `"[]"`.
- Consume: `invoke("open_app", { appName: path })` (ya existe, `Dock.tsx:759`).

- [x] **Paso 1:** tests: JSON válido → grupos; `"basura"` → `[]`; un grupo con `apps: []` se descarta; ida y vuelta parse/serialize da lo mismo.
- [x] **Paso 2:** `bun test tests/dockGroups.test.ts` → FALLA.
- [x] **Paso 3:** implementar.
- [x] **Paso 4:** UI en el Dock: ícono = mosaico 2×2 con los íconos de las primeras 4 apps. Al hacer click se abre cada app en orden. Si alguna falla, se juntan los nombres y se muestra un solo aviso `groupAppMissing`.
- [x] **Paso 5:** UI en Ajustes → Dock → Grupos.
- [x] **Paso 6:** `bun test` + puertas → PASAN. Commit `feat: grupos de apps en el Dock`.

**Cómo se verifica:** crear el grupo "Estudio" con Word, el navegador y la Calculadora → click en el Dock → abren las 3. Desinstalá o renombrá una a propósito (o editá el JSON con una ruta falsa) → abren las otras y aparece un solo aviso.

---

# FASE 3 — Más trabajo

### Tarea 8: Historial del portapapeles  (🔴 → 🟢) ✅ HECHA

**Archivos:**
- Crear: `src-tauri/src/clipboard_history.rs` (listener + pegar)
- Modificar: `src-tauri/src/main.rs` (`mod`, arrancar el listener, registrar comandos)
- Crear: `src/clipboardHistory.ts`, `tests/clipboardHistory.test.ts`, `src/components/ClipboardPanel.tsx`
- Modificar: `src/App.tsx` (panel `"clipboard"` igual que `"notes"` en la Tarea 3)
- Modificar: `src/settings/NotchTab.tsx`, `useSettings.ts`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce (Rust):
  - Evento `clipboard-changed` con payload `{ text: String }` (solo texto; las imágenes quedan fuera de alcance).
  - `#[tauri::command] pub async fn paste_text(text: String) -> Result<(), String>`: escribe el texto en el portapapeles, devuelve el foco a la última ventana real en primer plano (misma lógica que `services.rs:1414`) y manda Ctrl+V con `SendInput`.
- Produce (TS): `pushEntry(list: string[], text: string, max = 20): string[]` (sin duplicados: si ya está, sube arriba; ignora vacíos y solo-espacios; recorta cada entrada a 2000 caracteres).
- Ajustes: `bloom-notch-clipboard-enabled` (default `"false"`), `bloom-clipboard-persist` (default `"false"`; si es `"true"`, la lista se guarda en `localStorage`).

- [x] **Paso 1:** tests TS de `pushEntry`: agrega arriba, deduplica, ignora `"   "`, máximo 20, recorta a 2000.
- [x] **Paso 2:** `bun test tests/clipboardHistory.test.ts` → FALLA. Implementar. → PASA.
- [x] **Paso 3:** Rust: un hilo con ventana message-only (`HWND_MESSAGE`) + `AddClipboardFormatListener`; en `WM_CLIPBOARDUPDATE` lee `CF_UNICODETEXT` y emite el evento. Ignora el cambio que produce el propio `paste_text` (flag atómico). Agregar en Cargo.toml la feature `Win32_System_DataExchange` (hoy falta); `Win32_System_Memory` ya está.
- [x] **Paso 4:** test Rust de la parte pura: `fn should_emit(text: &str, self_write: bool) -> bool`.
- [x] **Paso 5:** `ClipboardPanel`: lista; click → `invoke("paste_text", { text })`; botón "Borrar historial".
- [x] **Paso 6:** `cargo test` + `bun test` + puertas → PASAN. Commit `feat: historial del portapapeles en la Island`.

**Cómo se verifica:** copiá 3 textos de distintas apps → aparecen en la Island → abrí el Bloc de notas, hacé click en uno → se pega ahí. Copiá el mismo texto dos veces → aparece una sola vez. Reiniciá Bloom con persistencia apagada → la lista arranca vacía.

### Tarea 9: Fondo animado  (🟡 → 🟢, segunda mitad de "vidrio") ✅ HECHA

Supuesto: "fondo animado" = un degradado que se mueve suave detrás del vidrio del Dock y de la Island, no un video ni un fondo de pantalla.

**Archivos:**
- Modificar: `src/theme.ts` (clase en `<html>` según el ajuste), `src/Dock.css`, `src/App.css` (`@keyframes` con `background-position` de un `linear-gradient` basado en `bloom-theme-color`)
- Modificar: `src/settings/AppearanceTab.tsx`, `useSettings.ts`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce: ajuste `bloom-theme-animated` = `"off"` | `"aurora"` | `"pulse"`, default `"off"`. `parseAnimated(raw): "off" | "aurora" | "pulse"` (desconocido → `"off"`), test en `tests/theme.test.ts`.

- [x] **Paso 1:** test de `parseAnimated` → FALLA → implementar → PASA.
- [x] **Paso 2:** CSS: solo animar `background-position`/`opacity` (no `filter`), para no gastar GPU. Respetar `@media (prefers-reduced-motion: reduce)` → sin animación.
- [x] **Paso 3:** puertas → PASAN. Commit `feat: fondo animado opcional`.

**Cómo se verifica:** Ajustes → Apariencia → "Aurora" → el Dock y la Island se mueven suave. Abrí el Administrador de tareas: el uso de GPU de Bloom no debería pasar de ~2% en reposo. Con "Mostrar animaciones" apagado en Windows, no se mueve.

### Tarea 10: Perfiles automáticos  (🔴 → 🟢)

**Archivos:**
- Crear: `src-tauri/src/profiles.rs` (reglas + worker), `src/settings/ProfilesSection.tsx`
- Modificar: `src-tauri/src/main.rs` (`mod`, arrancar el worker, comandos), `src-tauri/src/utils.rs` (aplicar un lote de ajustes con la misma vía que `save_setting`, que emite `settings-changed`)
- Modificar: `src/settings/GeneralTab.tsx` (sección Perfiles), `useSettings.ts`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce:
  - Ajuste `bloom-profiles` (JSON): `[{ "id": string, "name": string, "settings": { "bloom-...": string }, "pinned_apps": AppInfo[] | null, "rules": [{ "kind": "time", "from": "HH:MM", "to": "HH:MM" } | { "kind": "app", "exe": "steam.exe" }] }]`
  - Ajuste `bloom-profiles-enabled` (default `"false"`), `bloom-profile-active` (lo escribe Bloom).
  - Rust puro: `pub fn pick_profile(profiles: &[Profile], now_minutes: u16, foreground_exe: Option<&str>) -> Option<&str>` (id). Las reglas `app` ganan a las `time`; entre iguales gana el primero de la lista; `from > to` cruza la medianoche.
  - `#[tauri::command] fn save_profile_from_current(name: String) -> Result<Profile, String>` (captura las claves `bloom-dock-*`, `bloom-theme-*` y las apps fijadas actuales).
- Consume: `save_pinned_apps` (`commands.rs:2021`), la detección de ventana en primer plano (`services.rs:1414`).

- [ ] **Paso 1:** tests Rust de `pick_profile`: hora dentro y fuera del rango; rango 22:00–06:00 a las 23:30 y a las 05:00; regla de app gana a la de hora; dos perfiles que coinciden → el primero; sin coincidencia → `None`; comparación de exe sin distinguir mayúsculas.
- [ ] **Paso 2:** `cargo test --locked pick_profile` → FALLA. Implementar → PASA.
- [ ] **Paso 3:** worker cada 15 s (y cuando cambia la ventana en primer plano): si `pick_profile` cambia respecto de `bloom-profile-active`, aplica los ajustes del perfil. Sin coincidencia → vuelve al perfil "Normal", que se guarda solo la primera vez que se activa otro perfil. Antirrebote: un perfil por app se suelta recién 10 s después de cerrar la app.
- [ ] **Paso 4:** UI: lista de perfiles, "Guardar actual como perfil", editar reglas.
- [ ] **Paso 5:** `cargo test` + puertas → PASAN. Commit `feat: perfiles automáticos por hora o app`.

**Cómo se verifica:** guardar el perfil "Juegos" con otras apps fijadas y regla `app: notepad.exe` (fácil de probar) → abrir el Bloc de notas → en ≤ 15 s el Dock cambia → cerrarlo → a los ~10 s vuelve. Regla de hora: poné un rango que incluya la hora actual.

---

# FASE 4 — Lo difícil (empieza con una investigación con salida)

Las dos dependen de datos que Windows no le da a otras apps de forma directa. Cada tarea arranca con una **investigación de 1 tarea** con criterio de corte: si no se logra, se para y se te consulta antes de seguir.

### Tarea 11: Insignias de notificación  (🔴) ✅ HECHA

**Enfoque:** WhatsApp, Discord y Outlook/Gmail en el navegador ponen el contador en el título de la ventana: "(3) WhatsApp", "Discord | (2)", "Inbox (5) - …". Bloom ya tiene los títulos (`AppInfo.all_hwnds: Vec<(isize, String)>`, `types.rs:65`). Se lee el número del título. La API de Windows que lee los íconos superpuestos de la barra (`SetOverlayIcon`) no es accesible para otras apps, y `UserNotificationListener` pide que la app esté empaquetada (MSIX), cosa que Bloom no es.

**Archivos:**
- Crear: `src/dockBadges.ts`, `tests/dockBadges.test.ts`
- Modificar: `src/Dock.tsx` (insignia roja sobre el ícono), `src/Dock.css`, `useSettings.ts`, `DockTab.tsx`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce: `export function badgeFromTitle(title: string): number | null` y `badgeForApp(titles: string[]): number | null` (suma los títulos de todas las ventanas, tope `99+`). Ajuste `bloom-dock-badges` (default `"false"`, apagado de fábrica). Nota: `all_hwnds` lleva el nombre de la app, no el título de la ventana; por eso se agregó el comando `get_window_titles(hwnds)` que lee los títulos reales (sondeo cada 3 s solo si el ajuste está encendido).

- [x] **Paso 1 (investigación):** con `bun run tauri dev`, abrir WhatsApp, Discord y Gmail/Outlook con mensajes sin leer y anotar los títulos reales (console.log de `all_hwnds`). **Corte:** si ninguna de las 3 pone el número en el título, parar y consultarte.
- [x] **Paso 2:** tests con los títulos reales anotados + falsos positivos: `"Factura (2024).pdf - Adobe"` → `null`, `"Capítulo (3) - Word"` → `null`. Regla: el número tiene que estar al principio `^\((\d+)\)` o justo después de un nombre conocido de la lista de apps de mensajería.
- [x] **Paso 3:** implementar → PASA. UI de la insignia. Puertas → PASAN. Commit `feat: insignias de no leídos en el Dock`.

**Cómo se verifica:** que te manden un mensaje por WhatsApp → aparece "1" sobre su ícono → lo leés → desaparece. Un PDF con "(2024)" en el nombre no muestra insignia.

### Tarea 12: Progreso de descargas y copias  (🔴)

**Enfoque:** la barra de progreso de la barra de tareas (`ITaskbarList3::SetProgressValue`) va a Explorer y no se puede leer. Hay dos fuentes alternativas:
- **Descargas del navegador:** vigilar la carpeta Descargas buscando `.crdownload` (Chrome/Edge) y `.part` (Firefox). Se muestra el tamaño que va creciendo. El total no se conoce, así que es una barra indeterminada + MB descargados + velocidad.
- **Copias de Explorer:** la ventana de progreso de copia (clase `OperationStatusWindow`) expone su porcentaje por UI Automation.

**Archivos:**
- Crear: `src-tauri/src/transfers.rs` (watcher de Descargas + lector UIA), `src/components/TransferProgress.tsx`
- Modificar: `src-tauri/src/main.rs`, `src-tauri/Cargo.toml` (feature `Win32_UI_Accessibility` ya está; `ReadDirectoryChangesW` usa `Win32_Storage_FileSystem`, que ya está), `src/App.tsx` (vista compacta en la Island colapsada, como la de música), `useSettings.ts`, `NotchTab.tsx`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce: evento `transfer-update` con `{ id: String, kind: "download" | "copy", name: String, bytes: u64, percent: Option<u8>, done: bool }`. Rust puro: `fn classify_partial(file_name: &str) -> Option<String>` (`"x.zip.crdownload"` → `Some("x.zip")`, `"x.part"` → `Some("x")`, otro → `None`). Ajuste `bloom-notch-transfers-enabled` (default `"true"`).

- [ ] **Paso 1 (investigación, copias):** con Accessibility Insights o `inspect.exe`, copiar un archivo grande y confirmar que `OperationStatusWindow` expone un `ProgressBar` con `RangeValue`. **Corte:** si no lo expone, la tarea se hace solo con descargas y se te avisa.
- [ ] **Paso 2:** tests Rust de `classify_partial` (incluye `"Unconfirmed 123.crdownload"` → `Some("Unconfirmed 123")`, `"notas.txt"` → `None`).
- [ ] **Paso 3:** `cargo test` → FALLA → implementar watcher (`ReadDirectoryChangesW` en un hilo, sondeo de tamaño cada 1 s mientras haya parciales) → PASA.
- [ ] **Paso 4:** lector UIA (si la investigación salió bien): sondeo cada 1 s solo mientras exista una `OperationStatusWindow`.
- [ ] **Paso 5:** UI en la Island + aviso "Descarga terminada" que se asoma una vez (respeta el modo concentración de la Tarea 5).
- [ ] **Paso 6:** puertas → PASAN. Commit `feat: progreso de descargas y copias en la Island`.

**Cómo se verifica:** descargá un archivo grande con Edge → la Island muestra nombre, MB y velocidad → al terminar se asoma una vez. Copiá una carpeta grande a un pendrive → muestra el %. Sin transferencias, Bloom no debería usar CPU extra (Administrador de tareas).

---

# EXTRA — Pedido por Albeiro el 2026-12-01

### Tarea 13: Íconos minimalistas en blanco y negro  (🔴 → 🟢) ✅ HECHA

Pedido textual: "que los iconos sean minimalistas, tipo blanco y negro, con un diseño bonito, y que la gente pueda decidir si usar eso o el del sistema". Se hace después de la Tarea 3 (es chica y se ve enseguida).

**Archivos:**
- Crear: `src/dockIconStyle.ts`, `tests/dockIconStyle.test.ts`
- Modificar: `src/Dock.tsx` (clase en `.dock` según el ajuste, como `dock-icon-only`), `src/Dock.css`
- Modificar: `src/settings/useSettings.ts`, `src/settings/DockTab.tsx`, `src/Settings.tsx`, `SETTINGS.md`, `en.json`, `es.json`

**Interfaces:**
- Produce: ajuste `bloom-dock-icon-style` = `"system"` | `"mono"`, default `"system"`. `parseIconStyle(raw: string | null): "system" | "mono"` (desconocido → `"system"`).
- Estilo `mono`: los íconos de apps y extras del Dock (no el botón Inicio si es un ícono propio de Bloom) se ven en escala de grises con un poco más de contraste y algo atenuados. Al pasar el mouse o con la app enfocada, el ícono recupera el color con una transición suave (≈150 ms). Funciona igual en tema claro y oscuro, porque no convierte a silueta. Respeta `prefers-reduced-motion` (sin transición).

- [x] **Paso 1:** tests de `parseIconStyle`: `null`→`"system"`, `"mono"`→`"mono"`, `"MONO"`→`"system"`, `"x"`→`"system"`. Rojo → implementar → verde.
- [x] **Paso 2:** CSS: `.dock-icons-mono .dock-icon img { filter: grayscale(1) contrast(1.1) brightness(1.05); opacity: .9; transition: filter .15s, opacity .15s }` y `:hover` / activo → `filter: none; opacity: 1`. Ajustá los selectores a la estructura real del Dock y de los extras.
- [x] **Paso 3:** selector "Estilo de íconos: Sistema / Blanco y negro" en Ajustes → Dock (patrón de `bloom-dock-icon-only`), con vista previa si `FeaturePreview` tiene una para el Dock.
- [x] **Paso 4:** puertas → PASAN. Commit `feat: estilo de íconos en blanco y negro para el Dock`.

**Cómo se verifica:** Ajustes → Dock → Estilo de íconos → "Blanco y negro" → todos los íconos del Dock quedan grises → al pasar el mouse por uno, vuelve el color → "Sistema" deja todo como antes. Probar con tema claro y oscuro.

---

## Orden y dependencias

1 → 2 → 3 → 13 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12.
Dependencias reales: la 8 reusa el patrón de panel de la 3. La 9 extiende `theme.ts`/`theme.test.ts` de la 2. La 12 respeta el flag de la 5. El resto es independiente.

---

# SEGUNDA RONDA — Pedido de Albeiro (2026-12-01, tarde)

Principio rector, en palabras de Albeiro: **"me gusta mucho lo minimalista, pero para las personas que les gusta tener varias funciones útiles, que puedan activarlo desde la configuración"**. Todo lo nuevo viene **apagado de fábrica** y se enciende en Ajustes.

### Tarea 14: Island solo con calendario; temporizador y Pomodoro opcionales ✅ HECHA
- Ajuste `bloom-notch-timer-enabled` (default `"false"`). Apagado: el panel calendario muestra solo el calendario. No hay controles de temporizador ni Pomodoro, ni temporizador en la pastilla compacta, y el tamaño de la Island se ajusta. Encendido: todo como hoy.
- Toggle en Ajustes → Island ("Temporizador y Pomodoro").
- Si el ajuste se apaga con un temporizador corriendo, el temporizador se detiene.
- Incluye los arreglos pendientes de la re-auditoría: tocar la pastilla con un Pomodoro terminado no borra el ciclo; la etiqueta del botón principal dice "Siguiente fase"; un anuncio pendiente en modo concentración no traba la pastilla.

### Tarea 15: Íconos estilo Bloom ✅ HECHA
- `bloom-dock-icon-style` pasa a `"system" | "mono" | "bloom"`.
- `"bloom"`: cada app se dibuja como una insignia con forma de flor ondulada, la misma silueta que los íconos de Bloom (`public/bloom-settings*.png`). Relleno gris pizarra con degradado suave y un símbolo blanco, grueso y redondeado (lucide) elegido según la app: navegador → globo, Discord/WhatsApp → globo de chat, música → nota, código → `</>`, carpetas → carpeta, juegos → control, etc. Una app desconocida lleva su inicial como monograma blanco.
- Tabla de mapeo pura `glyphForApp(name, exe)` con tests.

### Tarea 16: Brillo de la Island con colores ✅ HECHA
- `bloom-notch-glow` = `"album"` (default, el de hoy) | `"accent"` (color de Windows) | `"wallpaper"` (color promedio del fondo de pantalla, calculado en Rust con WIC) | `"red"` | `"orange"` | `"pink"` | `"purple"` | `"blue"` | `"green"` | `"white"` | `"off"`.
- `bloom-notch-glow-reactive` (default `"false"`): la intensidad del brillo sigue el volumen de la música (datos del visualizador que ya existe).
- `bloom-notch-glow-always` (default `"false"`): el brillo se ve también sin música, con la Island abierta.

## Fuera de alcance (a propósito)

- Activar el "No molestar" real de Windows (no hay API pública).
- Historial de imágenes del portapapeles.
- Ciclos Pomodoro configurables (se pueden agregar después si los pedís).
- Insignias de apps que no ponen el número en el título.

## Tarea 11
- [ ] De fábrica (Ajustes → Dock → "Insignias de no leídos" apagado): nada cambia en el Dock aunque WhatsApp tenga mensajes sin leer.
- [ ] Encendé "Insignias de no leídos". Con WhatsApp de escritorio abierto, pedile a alguien (o a otro teléfono) que te mande un mensaje: en unos 3 segundos aparece una insignia roja con "1" arriba a la derecha del ícono. Leelo: la insignia desaparece.
- [ ] Mensajes de varios chats: el número sube (por ejemplo "3") y con más de 99 muestra "99+".
- [ ] Discord con mensajes o menciones sin leer: ¿aparece el número? (Discord a veces solo pone un punto en el título; si no hay número, no debe haber insignia. Anotá lo que pase.)
- [ ] Gmail abierto en el navegador con correos sin leer ("Recibidos (5) - ..."): el ícono del navegador muestra "5". Sin correos sin leer, sin insignia.
- [ ] Abrí un PDF o archivo con "(2024)" o "(2)" en el nombre (por ejemplo "Factura (2024).pdf" o "Copia (2).txt"): no aparece ninguna insignia.
- [ ] La insignia se ve bien con el estilo de íconos "Sistema", "Blanco y negro" y "Bloom" (queda roja y encima del ícono), y con "Solo íconos" encendido.
- [ ] Apagá el ajuste con la insignia visible: desaparece sin reiniciar.
- [ ] El interruptor aparece en Ajustes → Dock con los textos en español.
