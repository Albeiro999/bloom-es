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
- NO VERIFICADO: que la UI instalada se vea toda en español en runtime (nadie lo probó en Windows; el sandbox es Linux y no compila Rust/Windows). (Corrección: el Release SÍ existe, "Bloom 3.10.2 en español (compilación 2)", verificado 2026-12-01 con `gh api repos/Albeiro999/bloom-es/releases`; `gh release list` no sirve porque GraphQL está bloqueado.)

## Decisiones
- ~~Compilar solo con GitHub Actions~~ (superado 2026-12-01, ver "Entorno local"). El CI `build-es.yml` sigue siendo el que genera el instalador del Release.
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
En la PC de Albeiro también se pueden correr las puertas de Rust (en `src-tauri`): `cargo fmt --check`, `cargo check --locked`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked`.

## Entorno local (desde 2026-12-01)
- La PC de Albeiro (Windows 11) ya compila: tiene Rust, Bun y Build Tools de C++ instalados.
- Repo local en `C:\dev\bloom-es`. `bun run tauri dev` funciona ahí (Vite en puerto 1420; no correr `bun run dev` aparte).
- Ya no hace falta depender del CI para probar cambios: se prueban en local con `bun run tauri dev`.

## Restricciones del entorno (sesión anterior)
- El proxy del sandbox bloquea crear forks/repos y escribir ajustes del repo vía API (403); eso se hizo desde la UI de GitHub.
- Los artefactos de Actions se descargaron en la PC de Albeiro con PowerShell, no desde el sandbox.

## Funciones nuevas (PLAN.md), desde 2026-12-01
- **NADA A bloom-es** hasta que Albeiro lo apruebe ("es un proyecto de prueba nomás"). Las funciones nuevas se suben SOLO al repo privado de pruebas **https://github.com/Albeiro999/bloom-es-pruebas** (remoto local `pruebas`): `git push pruebas espanol`. El push a `origin` (bloom-es) está bloqueado a propósito con `remote.origin.pushurl` inválido; no quitarlo sin permiso explícito. La rama `espanol` que se había subido a bloom-es se borró (2026-12-01). Cuando todo esté probado y sin errores, recién ahí se pasa a bloom-es.
- Ojo: cada push a `main` crea un Release "latest" (`v3.10.2-es.N`) por el CI.
- El remoto se llama `origin` (no `es`). La identidad de git es local del repo (Albeiro).
- Los tests de TS van en `tests/` (raíz): `tsconfig` incluye solo `src` y no conoce `bun:test`.
- Avance: el ✅ de cada tarea en PLAN.md. Lo que solo Albeiro puede probar a mano va en `PRUEBAS-PENDIENTES.md`.

## Próxima acción exacta
1. Seguir PLAN.md con la primera tarea sin ✅.
2. Pedirle a Albeiro una captura de Bloom ya instalado (Ajustes → General → Idioma → Español) y corregir lo que quede en inglés.
