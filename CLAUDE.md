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

## Optimizaciones y cambios (2026-12-01)
- **Bloom Lite fue ELIMINADO a pedido de Albeiro** ("está horrible"): no quedó en el código, ni en el CI, ni en Releases. No volver a crearlo ni proponerlo.
- Actualizador APAGADO (`UPDATES_ENABLED = false` en `updater.rs`): el manifiesto es del upstream en inglés y pisaría la versión en español. "Acerca de" tiene "Descargar nuevas versiones" → Releases de bloom-es. Anuncios del upstream también apagados (`useAnnouncement.ts`).
- "Acerca de" muestra "Optimizado y mejorado en español por Albeiro999" (enlace al repo) debajo del crédito original, que se mantiene por GPL.
- Optimizaciones (sin quitar opciones): visualizador no procesa si está apagado y emite ~30/s solo a "main"; miniaturas solo si `dock_previews_enabled()`; métricas solo de widgets activos; tick de la música solo mientras suena. Interruptor "Visualizador de audio" en Notch.

## Limpieza del repo (2026-12-01)
- A pedido de Albeiro, se sacaron 103 archivos que no hacen falta para compilar ni para que Bloom funcione (sitio web, docs y automatizaciones del upstream, plantillas de issues, FUNDING, pruebas unitarias salvo i18n, imágenes sin uso). Están guardados en el repo **privado** https://github.com/Albeiro999/bloom-es-archivo con las mismas rutas; su README explica cada cosa.
- Se quedan: `src/`, `src-tauri/`, `integrations/` (el backend las incluye con `include_str!`), `public/` usado, los HTML, configs, `scripts/i18n-*`, `scripts/i18n.test.ts`, `scripts/bump-version.mjs`, `docs/TRANSLATION_REFERENCE.md` (lo revisa el CI), `TRANSLATING.md`, `SETTINGS.md`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `LICENSE`.

## Decisiones
- Compilar solo con GitHub Actions (windows-latest): la PC de Albeiro no tiene Rust/Bun/VS Build Tools.
- Se quitaron todos los workflows y dependabot de upstream, para que el repo solo ejecute `build-es.yml`.
- Fallback de idioma: inglés. Texto nativo (bandeja, diálogos) vía `src-tauri/src/i18n.rs` (`native_text`).
- Windows Defender marca el zip como `Trojan:Script/Wacatac.B!ml`: falso positivo heurístico (instalador NSIS sin firmar). Se le explicó; usar el `.exe` ya extraído.

## Conocido / pendiente
- `src/**/opencodeAlerts.test.ts` falla por una expectativa de ruta de Windows: **ya fallaba en upstream**, no se tocó.
- Quedan algunos errores crudos en inglés en el backend Rust (mensajes de error de bajo nivel): prioridad baja.
- Opcional: manejar `WM_ENDSESSION`, balance de `CoUninitialize`.
- 2 PRs de Dependabot abiertos (rama `dependabot/npm_and_yarn/website/...`): ya no aplican porque `website/` se sacó; Albeiro puede cerrarlos.
- Si Albeiro manda capturas con texto en inglés: buscar la cadena en `src/` y pasarla a `t("...")` agregando la clave en `en.json` y `es.json`.

## Comandos de verificación
```
bun install
bun run i18n:check
bun run i18n:reference --check
bun run i18n:test
bun run build          # frontend
```
En la PC de Albeiro (Windows 11, tiene Rust, Bun y Build Tools) también se corren en `src-tauri`: `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked`. Rama `plus`: además `bun test tests/`. `bun run tauri dev` funciona en `C:\dev\bloom-es`. La PC tuvo pantallas azules de memoria (0x1A, 0x0A, 0xBE, 0x4E) con carga alta: compilar de a uno (hay un `src-tauri/.cargo/config.toml` local con `jobs = 4`, excluido de git).

## Bloom Plus (rama `plus`, desde 2026-12-01)
- **Dos versiones en el mismo repo.** `main` = versión clásica (Release "Bloom 3.10.2 en español (compilación N)", tag `v3.10.2-es.N`). Rama `plus` = versión mejorada: su CI publica el Release **"Bloom Plus"** (tag `v3.10.2-plus.N`, instalador `Bloom-Plus_3.10.2_x64-setup.exe`, no "latest"). El README de `main` ofrece las dos descargas y una tabla comparativa.
- Plus = la clásica + funciones nuevas, todas APAGADAS de fábrica salvo lo visual que no cambia nada (principio de Albeiro: "minimalista, y el que quiera más funciones las activa en Ajustes"): papelera vaciable, desenfoque, notas, portapapeles, íconos B/N y estilo Bloom, carpetas en abanico, grupos de apps, modo concentración, perfiles automáticos, insignias de no leídos, progreso de descargas, brillo de la Island con colores/fondo (lee Wallpaper Engine)/música, fondo animado, temporizador+Pomodoro opcional (la Island queda solo con calendario por defecto). Detalle y verificación: `PLAN.md` y `PRUEBAS-PENDIENTES.md` (rama `plus`).
- Los cambios de `main` se unen a `plus` con merge (`git merge origin/main` en `plus`), nunca al revés sin que Albeiro lo pida. Commits solo de documentación en `main`: usar `[skip ci]` en el mensaje, porque cada push a `main` publica un Release clásico nuevo.
- Repo privado de pruebas: https://github.com/Albeiro999/bloom-es-pruebas (remoto `pruebas`, rama `espanol`), donde se probó todo antes de publicar.
- Tests de TS de Plus en `tests/` (raíz): `tsconfig` incluye solo `src` y no conoce `bun:test`.

## Restricciones del entorno (sesión anterior)
- El proxy del sandbox bloquea crear forks/repos y escribir ajustes del repo vía API (403); eso se hizo desde la UI de GitHub.
- Los artefactos de Actions se descargaron en la PC de Albeiro con PowerShell, no desde el sandbox.

## Próxima acción exacta
1. Que Albeiro confirme en "Acerca de" el crédito y el botón "Descargar nuevas versiones".
