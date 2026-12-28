# Bloom en español — traspaso para Claude Code

Fecha: 2026-12-01. Dueño: Albeiro (GitHub `Albeiro999`, Bolivia). Habla en español con voseo, tono humano y simple.

## Qué es esto
Fork **en español** de `little-systems/bloom` (v3.10.2 → 3.11+, base a62c3d7, GPL-3.0). Bloom es una app **solo Windows** (Tauri v2: backend Rust con crate `windows` 0.62 + frontend React 19/TypeScript, Vite, Bun) que reemplaza la barra de tareas por un Dock + notch/"Island". Ventanas: main/notch, dock, overlay, settings. Ajustes en `%APPDATA%/com.sehaz.bloom/settings.json` (claves `bloom-*`).

Repo del usuario: https://github.com/Albeiro999/bloom-es (rama `main`, historial huérfano). Remoto git local se llama `es`.

## Estado (verificado 2026-12-01)
- HECHO: catálogo completo `src/i18n/locales/es.json` (677/677 mensajes), +23 claves nuevas en `en.json`, textos hardcodeados pasados a `t()`, bugs de frontend y Rust corregidos (hooks de clima, búsqueda de ciudad, listeners de App.tsx, Dock togglePin con rollback, servicios de audio/appbar, etc.).
- HECHO: CI `.github/workflows/build-es.yml` (único workflow). Corrida 46520753559 sobre commit 4bc4413: **success**. Existe el tag `v3.10.2-es.2`. Verificación: `gh run list -R Albeiro999/bloom-es`.
- HECHO: README en español.
- INSTALADO en la PC de Albeiro: Bloom Plus. Para actualizar se corre el instalador nuevo encima; los ajustes quedan.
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
- Compilar localmente en la PC de Albeiro (Windows 11, Rust 1.95.0, Bun 1.4.0, VS Build Tools, con `src-tauri/.cargo/config.toml` en `jobs = 4` para evitar picos de memoria/BSOD — compilar siempre de a uno) y para releases usar GitHub Actions (`windows-latest`).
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

## Bloom Plus (rama `plus`), la versión oficial desde la 4.0
- **Dos versiones en el mismo repo.** `plus` = Bloom Plus, la oficial: Release "Bloom Plus X.Y.Z", tag `vX.Y.Z`, instalador `Bloom-Plus_X.Y.Z_x64-setup.exe`, marcado "latest". `main` = la clásica (tag `v3.10.2-es.N`, nunca "latest").
- **Publicar otra versión de Plus:** `bun run bump X.Y.Z`, reescribir `NOVEDADES.md` (son las notas del Release: primero en inglés y después en español con voseo) y subir a `plus`. El CI publica solo si el tag no existe; si existe, compila y revisa sin publicar. **`build-es.yml` va igual en `main` y en `plus`**: el de `main` decide si una clásica queda marcada "latest" por encima de Plus; si cambia, se sube **primero** a `main` con `[skip ci]` y recién después a `plus`, porque GitHub no deja que el CI cree el tag desde un commit con un workflow distinto al de la rama principal (403 al final de la corrida). Subir a `main` o a `plus` publica: **hacerlo solo con el sí de Albeiro**. Commits de documentación en `main`: `[skip ci]`.
- **La web:** https://albeiro999.github.io/bloom-es/ (carpeta `web/`; cómo está armada, en `AGENTS.md`). "Un día con Bloom puesto": un mundo 3D de vidrio con el Illimani, y la Isla, el Dock y los Ajustes de verdad funcionando adentro. Se publica sola con cada subida a `plus` (job `web` de `build-es.yml`, rama `gh-pages`: no tocarla a mano). Para verla en la PC: `bun run web` y abrir http://localhost:1440. Sus textos van en voseo.
- **Principio de Albeiro:** "minimalista, y el que quiera más funciones las activa en Ajustes". Lo nuevo viene apagado, salvo lo visual que no cambia nada. Qué trae la 4.0: `NOVEDADES.md`; cada ajuste: `SETTINGS.md`; cómo está armado: `AGENTS.md`. `PLAN.md` es el historial de la 3.10.2-plus.
- **Íconos Bloom:** cada programa es una flor propia (`src/bloomIcons/`). El catálogo es para programas conocidos; cualquier otro toma los colores de su ícono real.
- Incluye Bloom 3.11 del upstream. El identificador `com.sehaz.bloom` y el nombre `bloom` no se cambian: ahí viven los ajustes de los usuarios.
- Los cambios de `main` se unen a `plus` con merge (`git merge origin/main` en `plus`), nunca al revés sin que Albeiro lo pida.
- Repo privado de pruebas: https://github.com/Albeiro999/bloom-es-pruebas (remoto `pruebas`, rama `espanol`).
- Tests de TS de Plus en `tests/` (raíz): `tsconfig` incluye solo `src` y no conoce `bun:test`.
- Textos de la interfaz en español neutro con "tú"; `README.es.md`, la parte en español de `NOVEDADES.md` y la charla con Albeiro, en voseo (`README.md` va en inglés). El notch se llama "Isla".

## Restricciones del entorno (sesión anterior)
- El proxy del sandbox bloquea crear forks/repos y escribir ajustes del repo vía API (403); eso se hizo desde la UI de GitHub.
- Los artefactos de Actions se descargaron en la PC de Albeiro con PowerShell, no desde el sandbox.

## Pendiente y Plan Maestro Unificado (225 mejoras aprobadas)
1. **Aviso azul / SmartScreen (SIN Microsoft Store):** Albeiro **descartó la Microsoft Store / MSIX** (`C-20` excluido). SignPath tampoco aplica (versión modificada sin instaladores upstream firmados). La ruta aprobada sin Store es: **Certum Open Source Code Signing** (`B-104`) + **WinGet** (`B-105`) + **Portable ZIP / Scoop** (`B-106`) + **SLSA L2 / SHA256SUMS / VirusTotal** (`B-107`) + **WDSI** (`C-68`) + **Auto-updater Minisign** (`C-47`) + **Trust Bar & SmartScreen Drawer en `web/`** (`B-108`).
2. **Plan Unificado de 225 mejoras (`C-1..C-116` sin `C-20` + `B-01..B-110`):** aprobado completo por Albeiro. Referencias locales (excluidas de git en `.claude/`):
   - `.claude/plan-225/MASTER_PLAN_225.md` — catálogo completo por fases y carriles disjuntos.
   - `.claude/plan-225/TRACKER.md` — estado de avance por lote y worktree.
   - `.claude/plan-225/bloom_plus_plan_unificado_225.html` — vista interactiva completa.
   - `~/.claude/projects/C--dev-bloom-es/listado-de-mejoras/listado/datos.json` — detalle técnico extra por número `n` para los ítems `C-*`.
3. **Skills y modo de trabajo óptimos para este repo:**
   - Base: **Opus 5.6 (`medium`) + skill `orquestador-opus5-6`** (`haiku-reader`, `sonnet-coder`, `opus-specialist`). Escalar a `/effort high` solo en `C-9` (sync upstream), bugs Win32/COM/OLE (`B-01..03`, `B-11..13`), arquitectura `B-43`/`B-36`/`B-21`/`C-113` y seguridad `C-47`/`B-82..85`.
   - Skills activas por especialidad: `vercel-react-best-practices`, `vercel-composition-patterns`, `design-system`, `ui-ux-pro-max`, `ponytail-review`, `handoff`, `claude-security`, `hallmark` (solo `web/`). **No usar `tailwind-design-system`** (la app usa CSS nativo) ni mezclar `cavecrew` con `orquestador-opus5-6`.
   - En sesiones paralelas, usar **`git worktree`** bajo `.wt/<carril>` (ya excluido en `.git/info/exclude`), respetar el límite de **cero compilaciones `cargo` simultáneas** entre chats, y **nunca hacer `git push`** sin el sí de Albeiro.
