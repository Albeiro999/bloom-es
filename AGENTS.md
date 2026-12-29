# AGENTS.md

Windows-only Tauri v2 app: Rust backend + React 19/TypeScript frontend. Replaces the native Windows taskbar (dock) and adds a notch/island UI. Bun is the package manager. CI runs on `windows-latest`.

## Commands

Run from the repo root unless noted. Bun 1.4.0, Rust 1.95.0 (pinned in `rust-toolchain.toml`).

- `bun install` — deps (CI uses `bun install --frozen-lockfile`; never create a root `package-lock.json`)
- `bun run tauri dev` — full dev loop. Vite is on strict port 1420; do not start `bun run dev` separately
- `bun run build` — `tsc && vite build`; this is the frontend typecheck. `strict` + `noUnusedLocals`/`noUnusedParameters` fail the build. `bun run test` — frontend helper tests (`bun test`). There is no root lint script
- `bun run i18n:check` — validates `src/i18n/locales/*.json` and every literal `t("...")` key used in `src/`. Missing translations are warnings with a coverage report (English fallback); invalid keys/placeholders/empty values fail
- `bun run i18n:reference` — regenerate `docs/TRANSLATION_REFERENCE.md` after changing English messages; commit the generated file. CI checks it with `bun run i18n:reference --check`
- `bun run i18n:test` — localization fallback, interpolation, plural, and catalog validation tests; runs in CI
- `bun test tests/` — pure-function TypeScript tests. They live in `tests/` (not `src/`) because `tsconfig.json` type-checks `src` and does not know `bun:test`; mock `localStorage` on `globalThis` and `await import("../src/...")` when a module reads it at load time
- `cargo fmt --check`, `cargo check --locked`, `cargo clippy --locked --all-targets -- -D warnings`, and `cargo test --locked` in `src-tauri` — CI's Rust gates; warnings fail the build
- `cargo test --locked` in `src-tauri` — pure-function unit tests. Runs fast on Windows and runs in CI
- `bun run web` serves the website on port 1440 and `bun run web:build` type-checks and builds it into `dist-web`
- `bun run bump <x.y.z>` — bumps `package.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock` together

## Architecture

- Five webview windows, each a separate Vite/HTML entry: `main` = notch (`index.html` → `src/main.tsx` → `src/App.tsx`), `dock` (`dock.html` → `src/Dock.tsx`), `overlay` (`overlay.html` → `src/Overlay.tsx`), `settings` (`settings.html` → `src/Settings.tsx`), and lazy `widgets` (`widgets.html` → `src/widgets-main.tsx` → `src/Widgets.tsx`, created only when desktop widgets are pinned). Adding or renaming a window means editing `src-tauri/tauri.conf.json`, `vite.config.ts` inputs, the HTML file, and per-window capabilities in `src-tauri/capabilities/{main,dock,overlay,settings,widgets}.json`
- Rust entrypoint is `src-tauri/src/main.rs`; `lib.rs` is an empty stub. Every `#[tauri::command]` must be registered in the `generate_handler!` list in `main.rs`
- `commands.rs` = IPC surface; `services.rs` = core Win32 hooks/workers (re-exporting `hud_service.rs` for the HUD band/edge logic and `window_tracker.rs` for Dock windows/notifications); `assets.rs` = binary `bloom-asset://` (`http://bloom-asset.localhost`) protocol + disk PNG icon cache; `utils.rs` = settings cache and file IO; `state.rs`/`types.rs` = shared statics/types
- `monitors.rs` = which window goes on which display. The first notch, dock and overlay keep the labels `main`, `dock` and `overlay` (and their handles in `state.rs`); the ones of other displays are `main-2`, `dock-2`… Per-window state is keyed by label. An event for one window is sent with `emit_to`, and the frontend listens through `src/tauriEvent.ts`, never `@tauri-apps/api/event`: that one also hears the other windows' events. Search, clipboard, reminders, transfers, captures and privacy only run in `main`
- One thread (`bloom-cursor-worker`) follows the pointer for the notch, the dock and the HUDs. It uses the handles in `state.rs` (`MAIN_HWND`, `DOCK_HWND`, `OVERLAY_HWND`) and Win32, never Tauri's window getters: each of those is a round trip through the main thread. A command that changes what it depends on calls `services::wake_cursor_worker()`, and what the visualizer depends on, `services::wake_visualizer()`
- New native features get a module of their own instead of growing `commands.rs`: `launcher.rs` (search shortcut, keyboard focus, file index), `quick_actions.rs` (microphone, keep awake, dark mode, audio outputs, power, programs that hang), `captures.rs` (screenshots and their text), `privacy_watch.rs` (who uses the microphone or the camera), `system.rs`, `dock_drop.rs`, `taskbar_pins.rs`
- The search shortcut is registered by the notch once it can hear it, and again whenever its settings change (`apply_search_hotkey` from `App.tsx`). `src/searchHotkey.ts` picks a spare one when another program holds the chosen one
- The notch shows one thing at a time: `bloomMode` in `App.tsx` plus the cards that cover it (due reminder, new screenshot, greeting of the day). A panel is mounted with `panel("<mode>", …)`, which gives it its motion and an error boundary; heavy ones are `lazy`
- The Dock's pieces: `DockMenu` (right click), `DockPreview` (window thumbnails), `FolderStack`, `FlowerPicker` (change a program's flower), with their logic in `dockLens.ts` (magnifier), `dockMenuNav.ts` (keyboard) and `dockGeometry.ts` (what is drawn, what takes clicks and how the row shrinks to fit)
- The volume and brightness bars are `components/HudCard`, shared by the overlay and the Settings preview. The welcome is `components/Onboarding`; its three styles are sets of settings in `onboardingState.ts`
- Bloom icons: `src/bloomIcons/apps/*.ts` is the catalog (names, petals and colors) and `symbols/*.tsx` has the 24×24 drawing of each one, made with `var(--a)` and `var(--b)`. The Dock downloads the catalog only with the Bloom style (`catalog.ts`), and each group of drawings when one of its flowers is shown. `match.ts` picks one by program name, `flowers.ts` holds the ones the user changed. To add a program, add an entry and its drawing; `tests/bloomIcons.test.ts` checks the catalog
- Motion: `main`, `dock` and `settings` draw inside `components/Motion` (`LazyMotion` in strict mode), so use `m.div` and never `motion.div`; `layout`, `drag` and `Reorder` are not loaded. What changes place slides with `hooks/useFlip`, an icon of the Dock is dragged with `iconDrag.ts`, and the overlay has no Framer Motion at all: what leaves there waits for its CSS transition in `components/Presence`
- What leaves the PC is listed in Settings → About → Privacy & licenses (`settings/PrivacyLicenses.tsx`): a new network call needs its line there. After changing a dependency run `bun scripts/licenses.mjs`; `tests/licenses.test.ts` checks the list
- Settings tabs, their preview and the notch's panels are `lazy`, through `loadedAhead.ts` when they must be ready before they are opened
- Backend→frontend events use `app.emit`: `settings-changed`, `settings-external-changed`, `media-update`, `volume-change`, `brightness-change`, `dock-overlap`, `notch-overlap`, `windows-changed`, `update-available`, `auto-update-status`. Listen via `@tauri-apps/api/event`

## Website

- `web/` is https://albeiro999.github.io/bloom-es/, in Spanish with voseo, and `/en/` in English. The Island, the Dock and the Settings it shows are the ones in `src/`, each in an iframe (`web/pc/*.html`): `bridge.ts` stands in for Tauri and `host.ts` for the backend, with a pretend PC. A new command that a window calls at start needs its answer in `host.ts`
- One template, two languages: `index.html` has `{{key}}` markers, `en/index.html` is a stub, and `vite.config.ts` fills both with `text/es.ts` or `text/en.ts` (`render.ts`; a missing key fails the build). Scripts read the same words through `text/index.ts`, chosen by `<html lang>`; do not hardcode text. `hero.ts` has the language links, the Dock styles, the copy buttons and the download drawer (`SIGNED` hides its SmartScreen guide). `BLOOM_WINGET=no` or `BLOOM_PORTABLE=no` at build time removes what a release does not have. `bun test tests/web.test.ts` checks the words
- The page is a day: every section has its hour in `data-time`, and the scroll moves the clock, the light and the two flowers (`story.ts`). `hours.ts` is what happens at each hour, `windows.ts` the programs that open from the Dock and `music.ts` the song, made on the spot
- The 3D is plain WebGL 2 in `web/world/`: `backdrop.ts` (sky, mountain and lake), `glass.ts` (letters and flowers), `pane.ts` (the sheets behind the words) and `garden.ts` (the whole catalog). Without a graphics card, or with a browser told not to use it, the processor draws with fewer pixels and frames (`soft` in `world.ts`): `msedge --disable-gpu` shows it. Without WebGL, or when even that is too slow, the page falls back to `fondo.webp` and flat glass; with reduced motion it draws only when something changes
- The `web` job of `build-es.yml` publishes it to the `gh-pages` branch after each push to `plus`; never edit that branch by hand. Browsers keep each file for 10 minutes, so a page from before an update reloads itself when one is gone (`vite.config.ts`)

## Settings

- Stored in `%APPDATA%\com.sehaz.bloom\settings.json` as a flat object of `bloom-`-prefixed keys; all values are strings (`"true"`/`"false"` for booleans). `SETTINGS.md` documents every key
- UI write path: set `localStorage`, then `invoke("save_setting")` → backend caches it and emits `settings-changed`. External file edits are watched and emitted as `settings-external-changed`
- `src/hooks/useSettingsSync.ts` is the single sync hook for both events and normalizes string booleans/numbers
- `src/hooks/settingsBus.ts` has the only two listeners of settings per window, and what `settings.json` said at startup kept up to date (`getBootSettings()`): do not call `load_settings` to read it again
- Every window copies `settings.json` into its `localStorage` before it draws (`fillMirror` in `src/hooks/settingsMirror.ts`), so components can read a setting synchronously. A `bloom-*` key that lives only in `localStorage` must be in `LOCAL_ONLY_KEYS` there, or it is dropped at the next start
- The CSP in `tauri.conf.json` allow-lists network origins (weather, lyrics, currency, and the check for a new release) plus `http://bloom-asset.localhost`; add new origins there. New Tauri plugins also need permissions in the corresponding `capabilities/{main,dock,overlay,settings,widgets}.json`

## Localization

- Every feature or fix that adds or changes app-facing text must include the English entries in `src/i18n/locales/en.json` and use the helpers in `src/i18n`. This includes settings labels/descriptions, menus, onboarding, dialogs, notices, tooltips, placeholders, and accessibility labels. Do not hardcode new English UI text. Logs, internal identifiers, and names/content supplied by Windows or the user are not translations. The website is separate from the app catalogs: its text is in `web/`.
- Keep standard i18next JSON v4: nested message keys, `{{name}}` placeholders, and plural keys such as `message_one` / `message_other`. Use `t("semantic.key", { name })` or `tCount("semantic.message", count)`. Translate complete messages rather than concatenated sentence fragments. Do not introduce a custom catalog format or plural/interpolation engine.
- English is the complete source of truth. Other language files may be partial; missing or invalid messages must safely fall back to English, including plurals. Do not require every language to be updated for a new feature, copy untranslated English into target catalogs, or generate unreviewed translations to fill coverage. When English meaning changes, use a new semantic key or review the translations that `bun run i18n:check --outdated` lists.
- A window loads English and the language in use, not the others: `setLocale` is immediate only for a language already loaded, and otherwise must be awaited before reading `t()`. `bun run i18n:check` writes `src/i18n/coverage.json` and `scripts/i18n-sources.json`; commit them.
- Components that render localized text must call `useTranslation()` to update on language changes. Include the locale in memo dependencies when caching localized output. Use stable identifiers for program behavior, never displayed/translated labels. Keep language persistence and cross-window updates on the existing settings sync path.
- Native tray messages use the same bundled catalogs through `src-tauri/src/i18n.rs`. When adding a language, register it in `src/i18n/runtime.ts` and the native catalog list; see `TRANSLATING.md` for the workflow and layout limitations.
- After changing English, run `bun run i18n:reference` and include its output. Before finishing localization-related work, run `bun run i18n:check`, `bun run i18n:reference --check`, `bun run i18n:test`, and `bun run build`, plus appropriate Rust gates for native changes. Review dynamic translation keys manually; literal-key checks do not establish complete UI coverage.
- Contributor instructions live in `TRANSLATING.md`. Issue contributors use the generated English phrase reference; browser contributors use GitHub's normal fork-and-PR flow. Keep these instructions and the translation issue form aligned with the implementation.

## Gotchas

- The app hides the native Windows taskbar and registers AppBars while running. Any new exit/restart path must restore the taskbar and unregister AppBars, like the tray menu in `main.rs` does. A marker file restores it after a crash
- The `windows` crate is pinned to 0.62 with an explicit feature list in `Cargo.toml`; add features there when using new Win32 APIs
- After publishing, the installer is sent to Microsoft by hand: `docs/WDSI.md` (`scripts/wdsi.ps1` prepares it)
- Commits follow conventional commits (`feat:`, `fix:`); the notes of a release are `NOVEDADES.md`, rewritten for each one, first in English and then in Spanish. `README.md` is in English and `README.es.md` in Spanish: change both. A push to `plus` publishes `v<version>` once: to publish again, `bun run bump` first
