# Bloom en español — traspaso para Claude Code

Fecha: 2026-12-01. Dueño: Albeiro (GitHub `Albeiro999`, Bolivia). Habla en español con voseo, tono humano y simple.

## Qué es esto
Fork **en español** de `little-systems/bloom` (v3.10.2, base a62c3d7, GPL-3.0). Bloom es una app **solo Windows** (Tauri v2: backend Rust con crate `windows` 0.61 + frontend React 19/TypeScript, Vite, Bun) que reemplaza la barra de tareas por un Dock + notch/"Island". Ventanas: main/notch, dock, overlay, settings. Ajustes en `%APPDATA%/bloom/settings.json` (claves `bloom-*`).

Repo del usuario: https://github.com/Albeiro999/bloom-es (rama `main`, historial huérfano). Remoto git local se llama `es`.

## Estado (verificado 2026-12-01)
- HECHO: catálogo completo `src/i18n/locales/es.json` (677/677 mensajes), +23 claves nuevas en `en.json`, textos hardcodeados pasados a `t()`, bugs de frontend y Rust corregidos (hooks de clima, búsqueda de ciudad, listeners de App.tsx, Dock togglePin con rollback, servicios de audio/appbar, etc.).
- HECHO: CI `.github/workflows/build-es.yml` (único workflow). Corrida 46520753559 sobre commit 4bc4413: **success**. Existe el tag `v3.10.2-es.2`. Verificación: `gh run list -R Albeiro999/bloom-es`.
- HECHO: README en español.
- INSTALADO en la PC de Albeiro: `bloom_3.10.2_x64-setup.exe` (SHA256 E2B5454E27CC0917410AD4519268FC8A7FAE27CF781071739BF9D24B4A674787) en `C:\Users\ALBEIRO\Downloads\bloom-es\`. Él estaba en la pantalla "Already Installed" del instalador; se le dijo "Add/Reinstall components".
- VERIFICADO por Albeiro (2026-12-01): la UI instalada se ve toda en español (su PC, su laptop y la laptop de un amigo). (Corrección: el Release SÍ existe, "Bloom 3.10.2 en español (compilación 2)", verificado 2026-12-01 con `gh api repos/Albeiro999/bloom-es/releases`; `gh release list` no sirve porque GraphQL está bloqueado.)

## Bloom Lite y optimizaciones (2026-12-01)
- **Bloom Lite** = misma app, compilada con `--config src-tauri/tauri.lite.conf.json` (productName "Bloom Lite", identifier `io.github.albeiro999.bloomlite`, `mainBinaryName` "bloom" porque el código se reconoce por `bloom.exe`). App aparte: otra carpeta de instalación y de ajustes. Comparte el mutex de instancia única con la normal (no corren juntas, a propósito).
- Valores livianos: `utils::seed_lite_defaults` (llamado en `main.rs` antes de `init_settings_cache`) escribe `LITE_DEFAULTS` en settings.json **solo si faltan**. No se quita ninguna función; todo se reactiva en Ajustes. Albeiro pidió explícitamente no quitar opciones.
- Actualizador APAGADO en ambas (`UPDATES_ENABLED = false` en `updater.rs`): el manifiesto es del upstream en inglés y pisaría la versión en español. "Acerca de" ahora tiene "Descargar nuevas versiones" → Releases de bloom-es. Anuncios del upstream también apagados (`useAnnouncement.ts`).
- "Acerca de" muestra "Optimizado y mejorado en español por Albeiro999" (enlace al repo) debajo del crédito original, que se mantiene por GPL.
- Optimizaciones: visualizador no procesa si está apagado y emite ~30/s solo a "main"; miniaturas solo si `dock_previews_enabled()`; métricas solo de widgets activos; tick de la música solo mientras suena. Nuevo interruptor "Visualizador de audio" en Notch.
- El CI compila los dos instaladores y los publica juntos.

## Decisiones
- Compilar solo con GitHub Actions (windows-latest): la PC de Albeiro no tiene Rust/Bun/VS Build Tools.
- Se quitaron todos los workflows y dependabot de upstream, para que el repo solo ejecute `build-es.yml`.
- Fallback de idioma: inglés. Texto nativo (bandeja, diálogos) vía `src-tauri/src/i18n.rs` (`native_text`).
- Windows Defender marca el zip como `Trojan:Script/Wacatac.B!ml`: falso positivo heurístico (instalador NSIS sin firmar). Se le explicó; usar el `.exe` ya extraído.

## Conocido / pendiente
- `src/**/opencodeAlerts.test.ts` falla por una expectativa de ruta de Windows: **ya fallaba en upstream**, no se tocó.
- Quedan algunos errores crudos en inglés en el backend Rust (mensajes de error de bajo nivel): prioridad baja.
- Opcional: manejar `WM_ENDSESSION`, balance de `CoUninitialize`.
- 2 PRs de Dependabot abiertos (rama `dependabot/npm_and_yarn/website/...`): Albeiro puede cerrarlos.
- Si Albeiro manda capturas con texto en inglés: buscar la cadena en `src/` y pasarla a `t("...")` agregando la clave en `en.json` y `es.json`.

## Comandos de verificación
```
bun install
bun run i18n:check
bun run i18n:reference --check
bun run i18n:test
bun run build          # frontend
```
Rust y el instalador solo se validan en CI (Windows). No intentes `cargo build` en Linux.

## Restricciones del entorno (sesión anterior)
- El proxy del sandbox bloquea crear forks/repos y escribir ajustes del repo vía API (403); eso se hizo desde la UI de GitHub.
- Los artefactos de Actions se descargaron en la PC de Albeiro con PowerShell, no desde el sandbox.

## Próxima acción exacta
1. Que Albeiro pruebe Bloom Lite en una PC de pocos recursos y en "Acerca de" confirme el crédito y el botón de descarga.
