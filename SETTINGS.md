# Bloom Settings Reference

## Agent notifications

`bloom-agent-alerts-enabled` is a string boolean, default `"true"`, controlling
Claude Code, Codex and OpenCode live activities and notch notifications. Each agent must also be
connected in Settings → Tools. Hooks/plugins live in the agent's own user
configuration; bridge details live under `agents/` in Bloom's app config directory.
See [agent integration details](integrations/README.md).

All settings are stored in `%APPDATA%\com.sehaz.bloom\settings.json`, in the app config directory. The file is a flat JSON object with `bloom-` prefixed keys. Bloom watches this file for external changes and applies them in real-time.

## Quick Start

Edit `settings.json` with any text editor while Bloom is running. Changes are applied immediately — no restart required.

```json
{
	"bloom-dock-enabled": "true",
	"bloom-dock-mode": "smart",
	"bloom-theme-mode": "dark",
	"bloom-scale": "1.0"
}
```

## Language

`bloom-language` is a string: `"system"` (default), `"en"`, `"ru"`, `"fr"`, `"es"`, `"it"`, `"pt-BR"`, or `"pt-PT"`. Set it in Settings → General → Language. Changes apply live across the webviews and native tray. Removing the key restores System default. Unsupported languages use English. Exact regional matches are preferred; Brazilian and European Portuguese are distinct. Missing or invalid translated messages use English individually, and no network connection is needed. Starter language catalogs may be empty until contributors translate them.

## Settings Keys

### Dock

`bloom-dock-show-hidden-icons` (`"true"` / `"false"`, default `"false"`) adds an upward-arrow button at the right end of the dock. Its attached popup shows tray icons not already represented in the dock. Left-click activates an icon; right-click opens its native tray menu. It reuses the existing tray refresh and Windows 11 tray discovery, including its exclusion of Explorer-hosted system icons. When enabled, unpinned apps that only run in the background move to this popup instead of staying in the dock; pin an app to keep it in the dock.

| Key                                | Type                             | Default       | Description                                                                                                                                                                      |
| ---------------------------------- | -------------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bloom-dock-show-hidden-icons`     | `"true"` / `"false"`             | `"false"`     | Add the hidden-tray button. Unpinned background apps move into its popup.                                                                                                        |
| `bloom-dock-hidden-background-paths` | JSON array                     | `"[]"`        | Lowercase app paths kept out of the dock while they have no open window. Set from an unpinned app's context menu; clear with Bloom Options → Show Hidden Background Apps.        |
| `bloom-dock-enabled`               | `"true"` / `"false"`             | `"true"`      | Show or hide the Bloom Dock (taskbar replacement).                                                                                                                               |
| `bloom-dock-mode`                  | `"fixed"` / `"smart"` / `"peek"` | `"smart"`     | Dock visibility behavior. **fixed** = always visible as AppBar. **smart** = auto-hide when overlapped by fullscreen apps. **peek** = hidden until cursor approaches bottom edge. |
| `bloom-dock-edge-delay`            | milliseconds `"0"`–`"2000"`      | `"200"`       | In smart/peek mode, how long the cursor must rest against the bottom screen edge before the dock appears. `"0"` reveals instantly.                                               |
| `bloom-dock-preview-enabled`       | `"true"` / `"false"`             | `"true"`      | Show window thumbnail previews when hovering dock icons.                                                                                                                         |
| `bloom-dock-show-background-apps`  | `"true"` / `"false"`             | `"true"`      | Keep apps in the dock after they close to the system tray. When disabled, unpinned tray-only apps disappear and pinned apps lose their gray dot.                                 |
| `bloom-dock-icon-only`             | `"true"` / `"false"`             | `"false"`     | Minimal icon-only style (no background/padding around icons).                                                                                                                    |
| `bloom-dock-badges`                | `"true"` / `"false"`             | `"false"`     | Red badge with the unread count on dock apps whose window title starts with `(N)` or has `(N)` after a known inbox or messaging name (WhatsApp, Discord, Gmail...). Reads titles every 3 s while on. |
| `bloom-dock-icon-style`            | `"system"` / `"mono"` / `"bloom"` | `"system"`  | Dock icon look: `system` keeps each app's own colors; `mono` shows apps and extras in minimal black and white and restores the color on hover; `bloom` draws every program as a flower of its own, with its brand color, petals and symbol (programs outside the catalog take the colors of their real icon and keep it in the middle). The Start icon keeps its look, and so does the one of Settings in the other two styles. |
| `bloom-dock-icon-tone`             | `"color"` / `"porcelain"` / `"night"` / `"silver"` | `"color"` | Material of the `bloom` icon style: petals in each program's colors, white or black petals with the symbol in color, or silver petals with a dark symbol. The other six finishes are kept in `bloom-look-recipe`, and here the tone closest to them. |
| `bloom-dock-active-style`          | `"line"` / `"dot"` / `"pill"` / `"glow"` / `"none"` | `"line"` | How the dock marks the program in front: a long line under it, a larger dot, a pill behind its icon, a glow around it, or nothing. |
| `bloom-dock-flowers`               | JSON object                      | `"{}"`        | Flowers changed by hand (right click in the Dock → Change flower): `{"<program name>": {"symbol": "<id in src/bloomIcons, or real>", "color": "<key of PETAL_COLORS>"}}`. Either part may be missing and stays automatic. |
| `bloom-dock-lens`                  | `"true"` / `"false"`             | `"false"`     | Magnifier: dock icons grow as the pointer passes over them.                                                                                                                      |
| `bloom-dock-separator-enabled`     | `"true"` / `"false"`             | `"true"`      | Show a divider between pinned and unpinned dock apps when unpinned apps are present. Unpinned apps remain on the right when disabled.                                            |
| `bloom-start-icon`                 | icon key / `custom:<data URI>`   | `"default"`   | Start button icon: `default`, `bloom-colorful`, `bloom-golden`, `bloom-biscuit`, `windows`, or `custom:` followed by an uploaded image's data URI.                               |
| `bloom-dock-task-view`             | `"true"` / `"false"`             | `"false"`     | Show a Task View button beside Start that opens Task View, like the taskbar's. Right-click it to hide it again.                                                                  |
| `bloom-dock-adaptive`              | `"true"` / `"false"`             | `"false"`     | Fixed dock only. Stretch the dock to full width like a traditional taskbar while a window is maximized, and contract back when it's restored.                                    |
| `bloom-dock-win-number-enabled`    | `"true"` / `"false"`             | `"true"`      | When the taskbar is replaced, Win+1 through Win+9 activate the matching pinned dock app (focus/minimize if running, launch otherwise) instead of the native taskbar slots.       |
| `bloom-dock-extras-position`       | `"off"` / `"left"` / `"right"`   | `"off"`       | Show a dock extras section with drives, folders and the Recycle Bin beside the app icons, on the left or right side of the dock.                                                 |
| `bloom-dock-extras-drives`         | `"true"` / `"false"`             | `"true"`      | Show fixed, removable (with media) and connected mapped network drives in the dock extras. Empty card readers and unloaded discs are hidden.                                     |
| `bloom-dock-extras-hidden-drives`  | comma-separated letters          | `""`          | Drives left out of the dock extras, e.g. `"D,E"`. Drives not listed appear, including newly connected ones. Right-clicking a drive and choosing Remove from Dock adds it here. |
| `bloom-dock-extras-recycle-bin`    | `"true"` / `"false"`             | `"true"`      | Show the Recycle Bin in the dock extras. The icon reflects whether the bin holds anything.                                                                                       |
| `bloom-dock-extras-folders`        | comma-separated ids              | `"downloads"` | Known folders in the dock extras: any of `desktop`, `downloads`, `documents`, `pictures`, `music`, `videos`, or `"none"` for no folders.                                         |
| `bloom-dock-extras-custom-folders` | JSON array                       | `"[]"`        | User-added folders, e.g. `[{"name":"Projects","path":"D:\\Projects"}]`. Folders that no longer exist are skipped until they return.                                              |
| `bloom-dock-folder-stack`          | `"true"` / `"false"`             | `"false"`     | Clicking a folder in the dock extras (known or custom) opens a popup with its newest files instead of opening Explorer. Ctrl+click always opens Explorer.                        |
| `bloom-dock-groups`                | JSON array                       | `"[]"`        | App groups shown in the dock after the pinned apps, e.g. `[{"id":"g1","name":"Study","apps":["C:\\Apps\\word.exe"]}]`. `apps` are pinned app paths (max 40). A click opens them all, or unfolds the group to choose one when it has `"folder":true`, as new groups do; right-click it to change that. Dropping a pinned icon on the middle of another makes a group, and `pins` keeps what was dragged in, to pin it again when it leaves. |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-dock-flash-alerts` | `"true"` / `"false"` | `"true"` | Mark the icon of an app that asks for attention (what the taskbar would flash). |
| `bloom-dock-jumplist-enabled` | `"true"` / `"false"` | `"true"` | Recent files and the app's own actions on right click. Follows Windows' switch for recent items. |
| `bloom-dock-wheel-volume` | `"true"` / `"false"` | `"false"` | The mouse wheel over the Dock changes the volume. |
| `bloom-dock-middle-click` | `"new"` / `"close"` | `"new"` | What a middle click on an app does. |
| `bloom-dock-live-preview` | `"true"` / `"false"` | `"true"` | Window previews move; a still picture when that is not possible or the window is minimized. |
| `bloom-dock-live-peek` | `"true"` / `"false"` | `"false"` | Resting on a preview shows the window at its real size. |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-dock-shape` | `"docked"` / `"floating"` / `"full-width"` / `"split"` / `"shelf-3d"` / `"borderless"` | `"docked"` | Attached to the edge, floating, side to side, split capsules, 3D glass shelf, or borderless for OLED. |
| `bloom-dock-radius` | px string `"0"`–`"32"` | `"18"` | How round the corners of the Dock are. |
| `bloom-dock-side` | `"bottom"` / `"left"` / `"right"` | `"bottom"` | Side of the screen. At the left or the right the Dock is upright. |
| `bloom-dock-scale` | float string `"0.5"`–`"2"` | `"1"` | Size of the Dock, on top of `bloom-scale`. |
| `bloom-dock-lens-mode` | `"wave"` / `"pop-lift"` / `"flat-glow"` | `"wave"` | What the magnifier (`bloom-dock-lens`) does: a wave of icons that grow, the icon under the pointer rises, or only a light. |
| `bloom-dock-lens-peak` | float string `"1.1"`–`"1.8"` | `"1.35"` | How much the icon under the pointer grows with the magnifier. |
| `bloom-dock-labels` | `"icons"` / `"names"` / `"ungrouped"` | `"icons"` | Icons only, with the name beside each open app, or a button per window. The magnifier rests unless it is `icons`. |
| `bloom-dock-separators` | JSON `string[]` | `"[]"` | Icons with a line of their own after them, by id. Added and removed from the right-click menu of the Dock. |
| `bloom-dock-aura` | `"true"` / `"false"` | `"false"` | A soft light with the colors of the icon behind each open app. |
| `bloom-dock-launch-anim` | `"spring-hop"` / `"bloom-unfold"` / `"ripple-ring"` / `"levitate"` / `"specular-flash"` | `"spring-hop"` | How an icon moves while its app starts. |
| `bloom-dock-badge-style` | `"classic"` / `"accent"` / `"calm-dot"` | `"classic"` | The unread badge (`bloom-dock-badges`): red, in the accent color, or a dot without the number. |
| `bloom-dock-progress` | `"true"` / `"false"` | `"true"` | Draw the progress of downloads and copies over the icon of their app. |
| `bloom-dock-audio-badge` | `"true"` / `"false"` | `"false"` | Mark the app that is playing sound. A click on the mark mutes it. |
| `bloom-dock-swipe-preview` | `"true"` / `"false"` | `"false"` | Two fingers sideways over an icon go from one of its windows to the next. |
| `bloom-dock-minimize-fly` | `"true"` / `"false"` | `"false"` | A window minimized from the Dock flies down to its icon. |
| `bloom-alt-tab-enabled` | `"true"` / `"false"` | `"false"` | Bloom's own Alt+Tab, with a card per window. In full screen games and in elevated windows, the one of Windows stays. |
| `bloom-dock-desktops` | `"true"` / `"false"` | `"false"` | A button per virtual desktop. The wheel over them changes desktop. |
| `bloom-dock-workspaces` | `"true"` / `"false"` | `"false"` | Save the open windows with their places, and bring them back. |
| `bloom-dock-clock-corner` | `"auto"` / `"always"` / `"off"` | `"auto"` | Clock, battery and weather in a corner of the Dock. **auto** = only while the Island is off (`bloom-notch-mode` `"off"`). |
| `bloom-dock-icon-mask` | `"off"` / `"circle"` / `"squircle"` / `"flower"` / `"natural"` | `"off"` | One silhouette for the real icons. **natural** = one of its own for each app. |
| `bloom-flower-living` | `"true"` / `"false"` | `"false"` | The Bloom flower under the pointer leans toward it. |

### Profiles

Off by default. Turn it on in Settings → General → Automatic profiles. A profile is a named set of settings plus the pinned apps; Bloom applies one by itself when its time rule or app rule matches. Rules: `{"kind":"time","from":"22:00","to":"06:00"}` (`from` after `to` crosses midnight) and `{"kind":"app","exe":"steam.exe"}` (the program of the foreground window, any case: its executable or, for a Store or web app, its AppUserModelID, such as `microsoft.windowscalculator_8wekyb3d8bbwe!app`). An app rule beats a time rule; between equals the first profile in the list wins. Bloom checks every 15 s and whenever the foreground window changes; an app profile is released 10 s after its app stops matching. The first time another profile takes over, Bloom saves your current setup as the **Normal** profile (`"normal"`) and returns to it when no rule matches; Normal is refreshed each time Bloom leaves it. Switching writes the settings the same way as Settings does, so every window updates; settings that another profile sets but the new one lacks take their value from Normal (a setting Normal never had goes back to its default), and only values that differ are written. Turning the feature off while a profile is in effect, or deleting that profile, returns to Normal once. While one of your profiles is in effect, Settings asks where to keep what you change: in that profile (default) or in Normal. "Try now" puts a profile in effect as a temporary copy (id `"trial"`) that goes back to Normal by itself some seconds later; "Update with the current settings" captures Bloom as it is into the profile, and its name and rules stay. Never part of a profile: `bloom-settings-*`, `bloom-profiles*`, `bloom-profile-active`, `bloom-notes-text`, `bloom-first-run`, `bloom-app-version`, `bloom-language`, `bloom-auto-update`, `bloom-focus-mode`, `bloom-weather-city`/`-lat`/`-lon`/`-cached-*`, `bloom-device-looks`, `bloom-shelf-items`, `bloom-notch-last-panel`, `bloom-timer-last-duration`, `bloom-announcement-*` and every `bloom-*-history`.

| Key                      | Type                 | Default   | Description |
| ------------------------ | -------------------- | --------- | ----------- |
| `bloom-profiles-enabled` | `"true"` / `"false"` | `"false"` | Apply profiles automatically. Off: nothing switches (a profile in effect is swapped for Normal once) and the saved profiles stay as they are. |
| `bloom-profiles`         | JSON array           | `"[]"`    | Profiles, e.g. `[{"id":"p1","name":"Games","settings":{"bloom-dock-mode":"fixed"},"pinned_apps":null,"rules":[{"kind":"app","exe":"steam.exe"}]}]`. `settings` holds the captured `bloom-*` values; `pinned_apps` is the pinned list to restore (`null`: the default pins). |
| `bloom-profile-active`   | profile id           | (unset)   | Written by Bloom: the profile in effect. Unset or `"normal"` = none; `"trial"` = one being tried. |

### Notch

| Key                      | Type                             | Default   | Description                                                                                                                    |
| ------------------------ | -------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `bloom-notch-mode`       | `"fixed"` / `"smart"` / `"peek"` / `"off"` | `"fixed"` | Notch (top bar) visibility behavior. Same modes as dock. **peek** shows the notch briefly on media events and notifications. **off** never shows it, and leaves its room to the windows; the Search, the reminders and the timer still come out. |
| `bloom-notch-edge-delay` | milliseconds `"0"`–`"2000"`      | `"200"`   | In smart/peek mode, how long the cursor must rest against the top screen edge before the notch peeks. `"0"` reveals instantly. |
| `bloom-privacy-indicator` | `"true"` / `"false"`            | `"false"` | Show a small microphone (orange) or camera (green) in the notch while an app uses it.                                       |
| `bloom-captures-enabled` | `"true"` / `"false"`             | `"false"` | Show each new screenshot in the notch, to open it, copy its text, keep it on the shelf or drag it out.                         |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-notch-wheel-mode` | `"panels"` / `"volume"` | `"panels"` | What the mouse wheel does over the Island. |
| `bloom-notch-offline-badge` | `"true"` / `"false"` | `"true"` | Show on the Island that there is no internet. |
| `bloom-notice-charger` | `"true"` / `"false"` | `"true"` | Notice when the charger is plugged or unplugged. |
| `bloom-notice-low-battery` | `"true"` / `"false"` | `"true"` | Low battery notice. |
| `bloom-notice-devices` | `"true"` / `"false"` | `"true"` | Notice when a device connects or leaves. |
| `bloom-notice-music` | `"true"` / `"false"` | `"true"` | Notice of a new song while the Island is hidden. |
| `bloom-notice-caps-lock` | `"true"` / `"false"` | `"true"` | Caps Lock notice, with the keyboard language beside the clock. Reminders and the timer always sound. |
| `bloom-notch-hidden-until` | string (number) | `"0"` | Unix time in ms until which the Island stays hidden; written by its right-click menu. |
| `bloom-hide-from-capture` | `"true"` / `"false"` | `"false"` | Keep Bloom out of screen sharing, recordings and your own screenshots. Not total protection. |
| `bloom-battery-saver-auto` | `"true"` / `"false"` | `"true"` | Do less while Windows' battery saver is on. |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-notch-position` | `"left"` / `"center"` / `"right"` | `"center"` | Where on the top edge the Island is. |
| `bloom-notch-offset-x` | px string `"-400"`–`"400"` | `"0"` | Moves it sideways from there. Negative is to the left. |
| `bloom-notch-shape` | `"notch"` / `"pill"` / `"corner-wing"` / `"top-bar"` / `"micro-line"` / `"split-pill"` | `"notch"` | Attached notch, floating pill, corner wing, full top bar, micro glow line, or split pill. |
| `bloom-notch-reserve-space` | `"true"` / `"false"` | `"true"` | In `fixed` mode, maximized windows start below the Island. Off, it stays over them. |
| `bloom-clock-face` | `"classic"` / `"bold"` / `"thin"` / `"flip"` / `"analog"` / `"pixel"` / `"words"` | `"classic"` | How the time is written in the Island. |
| `bloom-oled-shift` | `"true"` / `"false"` | `"false"` | The Island shifts a pixel every so often, so that nothing is left marked on an OLED screen. |
| `bloom-oled-dim-idle` | `"true"` / `"false"` | `"false"` | The Island loses brightness when the PC has not been used for a while. |
| `bloom-notch-notifications-enabled` | `"true"` / `"false"` | `"false"` | Show the notices of other programs in the Island for a moment. Windows has to allow it: when it does not, Settings leaves this off. Their text is not kept. |
| `bloom-call-indicator` | `"true"` / `"false"` | `"false"` | Show how long the call in progress has lasted, with a button to mute the microphone. |
| `bloom-privacy-ignored` | JSON `string[]` of `.exe` names | `"[]"` | Programs whose use of the microphone or the camera is not shown, e.g. `["obs64.exe"]`. |
| `bloom-live-obs` | `"true"` / `"false"` | `"false"` | Show OBS Studio REC/LIVE status from localhost WebSocket. |
| `bloom-live-steam` | `"true"` / `"false"` | `"false"` | Show active Steam download progress by reading local `appmanifest_*.acf` files. |
| `bloom-live-qbit` | `"true"` / `"false"` | `"false"` | Show active qBittorrent transfers from local WebUI (`127.0.0.1:8080`). |
| `bloom-agent-interactive` | `"true"` / `"false"` | `"false"` | Allow approving or denying Claude Code permission prompts directly from the Island live activity. |
| `bloom-desktop-widgets` | JSON array | `"[]"` | Pinned desktop widgets (weather, calendar, notes, system, or Bloom Cards), up to 12 placements. |
| `bloom-open-api-enabled` | `"true"` / `"false"` | `"false"` | Open the local HTTP/JSON v1 Live Activities & Cards server on `127.0.0.1` (token in `api.json`). |
| `bloom-scripts-enabled` | `"true"` / `"false"` | `"false"` | Scan `%APPDATA%\com.sehaz.bloom\scripts\` for declarative Bloom Script Commands in Search. |
| `bloom-search-everything` | `"true"` / `"false"` | `"false"` | Query Voidtools Everything via `WM_COPYDATA` when installed, falling back to Bloom's index. |
| `bloom-search-translate` | `"off"` / `"libretranslate"` / `"deepl"` / `"ollama"` | `"off"` | Quick `tr <lang> <text>` translator provider in Search. Off by default. |
| `bloom-search-translate-url` | URL string | `""` | Custom endpoint URL for LibreTranslate or Ollama. |
| `bloom-touch-mode` | `"auto"` / `"on"` / `"off"` | `"auto"` | Touch and 2-in-1 gestures (44 px targets, swipe, 450 ms long press). **auto** = activates on touch/pen input or tablet mode. |

### Search

Opens with a global shortcut, or from the magnifier in the notch. Finds apps, open windows, actions, Windows settings pages and files, and answers sums, conversions, timers and reminders. Turn it on in Settings → Tools.

| Key                    | Type                                                                                             | Default       | Description                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `bloom-search-enabled` | `"true"` / `"false"`                                                                             | `"false"`     | Turn the search and its shortcut on. Off: the shortcut is not registered.                                                                |
| `bloom-search-hotkey`  | `"alt+space"` / `"ctrl+space"` / `"ctrl+alt+space"` / `"win+alt+space"` / `"ctrl+shift+space"`, or your own | `"alt+space"` | Global shortcut that opens it. Your own is `ctrl`, `alt`, `shift` and `win` (one at least that is not `shift`) and a letter, a digit, `f1`–`f12`, `space` or `tab`, joined with `+`. If another program already uses it, turning the search on takes the first free one of `ctrl+alt+space`, `win+alt+space` and `ctrl+shift+space` and saves it. A busy one chosen by hand is kept: Settings says so beside it and the search opens only from the notch. |
| `bloom-search-url`     | address with `%s`                                                                                | `""`          | A search engine of your own, used instead of `bloom-search-engine`: `%s` is where the words go. Ignored when it is not an `http(s)` address with `%s`. |
| `bloom-search-engine`  | `"google"` / `"bing"` / `"duckduckgo"` / `"brave"`                                               | `"google"`    | Where "Search the web" opens the query, in the default browser. Nothing is sent before that option is chosen.                            |
| `bloom-search-files`   | `"true"` / `"false"`                                                                             | `"true"`      | Include files, by name.                                                                                                                  |
| `bloom-search-shortcuts` | JSON array `[{"word","name","url"}]`                                                           | `"[]"`        | Custom search shortcuts (e.g. `yt`, `gh`). Only `https://…%s` URLs, local folders, and documents are accepted.                           |
| `bloom-search-snippets` | JSON array `[{"name","text"}]`                                                                  | `"[]"`        | Reusable text snippets inserted from Search (`sn`), supporting `{date}`, `{time}`, `{clipboard}` and `{cursor}` placeholders. Excluded from profiles and support reports. |
| `bloom-search-emoji-tone` | `"0"`–`"5"`                                                                                   | `"0"`         | Preferred emoji skin tone modifier for the `:` picker.                                                                                   |
| `bloom-search-currency-online` | `"true"` / `"false"`                                                                     | `"false"`     | Allow Search to refresh currency exchange rates from `api.frankfurter.dev` on demand. Off: uses the bundled offline table.               |
| `bloom-search-extra-roots` | JSON array of folder paths                                                                   | `"[]"`        | Additional local folders or drives indexed by Search alongside Windows user folders.                                                     |
| `bloom-search-bookmarks` | `"true"` / `"false"`                                                                           | `"false"`     | Include local browser bookmarks (Chrome, Edge, Brave) in Search results. Nothing leaves the PC.                                          |
| `bloom-search-win-key` | `"true"` / `"false"` | `"false"` | The Windows key, pressed alone, opens the Search instead of the Start menu. Its shortcuts (Win+E, Win+D…) stay the same. |
| `bloom-look-recipe` | JSON (`BloomLookRecipe` v1)                                                                         | (default)     | Six-axis Bloom Look Engine recipe (material, geometry, palette, font, flower finish, motion). Individual axis keys take precedence.      |
| `bloom-font` | `"bloom"` / `"system"` / `"condensed"` / `"custom:<family>"`                                               | `"bloom"`     | Global typeface applied across Island, Dock, Overlay and Settings (`--bloom-font`).                                                      |
| `bloom-motion-profile` | `"normal"` / `"crisp-apple"` / `"playful-spring"` / `"snappy-pro"` / `"silk-slow"` / `"zero-motion"` / `"off"` | `"normal"` | Spring physics and motion intensity profile applied across Framer Motion and CSS transitions.                                            |

### Displays

Bloom keeps a separate notch window per selected display, a dock window per selected display and an overlay window for the primary display and each one with a notch or a dock. These settings only appear in Settings with more than one display connected. Displays are identified by their Windows device name (`\\.\DISPLAY1`, `\\.\DISPLAY2`, …), so selections survive restarts and display-id numbering changes. A selected display that is disconnected is kept in the setting and falls back to the primary display until it returns. When `Selected Displays` has no connected selection, Bloom uses the primary display. Each notch, dock and overlay targets its own display's origin, resolution, DPI and WebView scaling; `bloom-scale`, Windows display scaling and Windows text scaling apply per window.

| Key                             | Type                                | Default | Description                                                                                                      |
| ------------------------------- | ----------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `bloom-notch-monitors`          | `"all"` / `"primary"` / `"selected"` | `"primary"` | Displays that show the notch.                                                                                    |
| `bloom-notch-monitor-ids`       | JSON array of display ids           | `"[]"`  | Displays used when `bloom-notch-monitors` is `"selected"`.                                                       |
| `bloom-dock-monitors`           | `"all"` / `"primary"` / `"selected"` | `"primary"` | Displays that show the dock while the dock is enabled.                                                           |
| `bloom-dock-monitor-ids`        | JSON array of display ids           | `"[]"`  | Displays used when `bloom-dock-monitors` is `"selected"`.                                                        |
| `bloom-dock-per-monitor-apps`   | `"true"` / `"false"`                | `"true"` | Limit unpinned running apps and window dots to windows on that dock's display. Pinned apps stay on every dock; background/tray-only apps, and the windows of displays without a dock, are on the first dock. When `"false"`, every dock shows every running app. |
| `bloom-notch-monitor-modes`     | JSON object of display id → `"fixed"` / `"smart"` / `"peek"` | `"{}"` | Per-display notch behavior overrides. Displays without an entry use `bloom-notch-mode`. Disconnected display ids are preserved. |
| `bloom-dock-monitor-modes`      | JSON object of display id → `"fixed"` / `"smart"` / `"peek"`  | `"{}"` | Per-display dock behavior overrides. Displays without an entry use `bloom-dock-mode`. Disconnected display ids are preserved. |
| `bloom-notch-media-all-displays` | `"true"` / `"false"`               | `"true"` | Show the media widget and media peeks on every notch. When `"false"`, only the primary display's notch shows media and media peeks. |

A fixed notch reserves a 40px top AppBar strip on each display showing it; a fixed dock reserves the bottom AppBar strip on each display showing a dock. Smart/peek notches and non-fixed docks do not reserve work area. Explorer's native taskbar is hidden on every display while the dock is on, as it always was; once `bloom-dock-monitors` is chosen, it is hidden only on the displays with a dock. Volume and brightness HUDs open on the display under the pointer, or on the primary one if that has no overlay; splash, updater and onboarding always use the primary display's overlay.

### Weather

| Key                              | Type                         | Default     | Description                                                                        |
| -------------------------------- | ---------------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `bloom-weather-enabled`          | `"true"` / `"false"`         | `"true"`    | Show the temperature next to the clock. Settings → Island → Next to the clock writes it when its Weather widget is added or removed. |
| `bloom-notch-weather-enabled`    | `"true"` / `"false"`         | `"false"`   | Show the Weather panel in the notch: the next hours and days (Open-Meteo).         |
| `bloom-weather-city`             | string                       | `""`        | City of the weather. Without one there is no weather, unless `bloom-weather-ip-allowed` is on. |
| `bloom-weather-ip-allowed`       | `"true"` / `"false"`         | `"false"`   | Ask GeoJS, once a day, for the city of the internet connection. Turned on by "Find it by my connection" in the welcome or in Settings → Island → Weather; clearing the city turns it off. Not set, it counts as on for who already had a city found that way. |
| `bloom-weather-lat`              | number string                | (auto)      | Latitude coordinate for weather. Set automatically when a city is selected.        |
| `bloom-weather-lon`              | number string                | (auto)      | Longitude coordinate for weather. Set automatically when a city is selected.       |
| `bloom-weather-cached-temp`      | number string                | (none)      | Cached temperature value shown before next API fetch.                              |
| `bloom-weather-cached-condition` | string                       | (none)      | Cached weather condition text (e.g. "Partly Cloudy").                              |
| `bloom-temp-unit`                | `"celsius"` / `"fahrenheit"` | `"celsius"` | Temperature display unit.                                                          |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-weather-wind-unit` | `"auto"` / `"kmh"` / `"mph"` / `"ms"` | `"auto"` | Wind speed in the Weather panel; `auto` follows Windows. When Open-Meteo does not answer, the weather comes from MET Norway. |
| `bloom-weather-landscape` | `"andes"` / `"coast"` / `"city"` / `"desert"` / `"forest"` / `"plains"` | `"andes"` | What is seen behind the forecast. |

### Modules

| Key                         | Type                              | Default  | Description                                                                                              |
| --------------------------- | --------------------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `bloom-calendar-enabled`    | `"true"` / `"false"`              | `"true"` | Enable the calendar panel in the notch.                                                                 |
| `bloom-notch-timer-enabled` | `"true"` / `"false"` | `"false"` | Show the timer and Pomodoro cycles next to the calendar in the notch. Off: the calendar panel is the calendar alone, the compact pill never shows a timer, and turning it off stops a running timer. |
| `bloom-timer-sound-enabled` | `"true"` / `"false"` | `"true"` | Play a chime when the notch timer finishes and with each reminder. |
| `bloom-reminders-enabled` | `"true"` / `"false"` | `"false"` | Show reminders under the calendar and announce each one in the notch when its time comes. Off: nothing is announced and the saved reminders stay as they are. |
| `bloom-reminders` | JSON array | `"[]"` | The reminders, soonest first: `[{"id":"r1","text":"Call home","at":1798750800000}]` (`at` in Unix milliseconds; up to 100, texts up to 200 characters). One that repeats also has `every`, and `at` is its next time: `"minutes 480"` (every 8 hours), `"days 15 8:00"` (every 15 days), `"week 12345 8:00,20:00"` (those days of the week, 0 is Sunday, at those times) or `"months 1 31 8:00"` (every month on that day, or the last one of a shorter month; every 12, once a year); left untouched, it is announced again at its next one. Kept by Reset to Defaults, left out of exports and profiles. |
| `bloom-day-greeting` | `"true"` / `"false"` | `"false"` | Once a day (days start at 4:00), the first time the PC is used, the notch says good morning with the date, the weather if it is in use and what is left of today's reminders. |
| `bloom-calendar-monday-first` | `"true"` / `"false"` | `"false"` | Start calendar weeks on Monday; Sunday remains the default. Grid padding and notch height follow this setting. |
| `bloom-notch-command-center-enabled` | `"true"` / `"false"` | `"true"` | Show the Control Center panel in the notch. |
| `bloom-control-buttons` | comma-separated list | `"focus,battery,tray,bell,settings,restart"` | Round buttons of the Control Center, in order, up to 8: `focus`, `battery` (power saver), `tray`, `bell` (notifications), `settings`, `restart`, `mic` (mute the microphone), `awake` (keep the PC awake), `dark` (Windows dark mode), `capture` (screenshot), `lock`, `night` (Windows' Night light; hidden when Windows' state for it is missing or not understood), `power` (sleep, sign out, restart, shut down). Unknown and repeated names are skipped; `""` shows none. |
| `bloom-notch-devices-enabled` | `"true"` / `"false"` | `"false"` | Show the Connected devices panel in the notch. Settings keeps at least one of the panels (calendar, Control Center, Weather, System, Connected devices, Quick notes, Clipboard history) on; if all are off, the notch shows Control Center. |
| `bloom-notch-system-enabled` | `"true"` / `"false"` | `"false"` | Show the System panel (live CPU, memory, storage, network, and GPU). CPU, memory, storage and network status widgets open it. |
| `bloom-notch-notes-enabled` | `"true"` / `"false"` | `"false"` | Show the Quick notes panel in the notch. |
| `bloom-notes-text` | string (max 5000 characters) | (unset) | Text of the Quick notes panel. Saved while typing; no control in Settings. |
| `bloom-notch-clipboard-enabled` | `"true"` / `"false"` | `"false"` | Show the Clipboard history panel in the notch: the last 20 copied texts (texts over 2000 characters are not saved), pasted with a click. Nothing is collected while it is off. Copies that apps mark as private (password managers) are never read. |
| `bloom-clipboard-persist` | `"true"` / `"false"` | `"false"` | Keep the clipboard history across restarts (in a file encrypted for the Windows user, not in `settings.json`; it replaces the old `bloom-clipboard-history`, which is gone). Off = the history lives only in memory. |
| `bloom-music-mode-enabled`  | `"true"` / `"false"`              | `"true"` | Enable interactive music media widget.                                                                   |
| `bloom-music-compact-notch` | `"true"` / `"false"`              | `"true"` | Show compact music display (visualizer + artwork) in collapsed notch.                                    |
| `bloom-notch-remember-panel` | `"true"` / `"false"` | `"true"` | Click opens the last-used panel when on; when off, click opens `bloom-notch-default-panel`. Settings shows both keys as one choice, Island → When you open it. |
| `bloom-notch-default-panel` | `"calendar"` / `"command-center"` / `"weather"` / `"devices"` / `"system"` / `"notes"` / `"clipboard"` | `"calendar"` | Fixed panel opened on click when panel memory is off. If that panel is turned off, the first panel that's on opens instead. |
| `bloom-notch-last-panel`    | `"calendar"` / `"command-center"` / `"weather"` / `"devices"` / `"system"` / `"notes"` / `"clipboard"` | (unset)  | Last panel the notch was left on, saved by Bloom while panel memory is on. |
| `bloom-notch-click-to-open` | `"true"` / `"false"` | (legacy) | Old setting read only when `bloom-notch-remember-panel` is absent; `"false"` now selects fixed-panel behavior. |
| `bloom-device-looks` | JSON object, device name → `"headphones"` / `"round-buds"` / `"stem-buds"` / `"neckband"` / `"speaker"` for Bluetooth audio; `"headphones-wired"` / `"earbuds-usbc"` / `"earbuds-jack"` / `"speaker"` / `"microphone"` for wired and USB audio | (unset) | The drawing an audio device's connection popup uses, picked under "Looks like" in the notch's Connected devices panel (or, for Bluetooth, its Bluetooth view). Devices without a pick are guessed from their name and class. |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-notch-next-meeting` | `"true"` / `"false"` | `"true"` | Say when the next meeting starts, with a button to join. It needs a calendar (see below). |
| `bloom-calendar-clocks-enabled` | `"true"` / `"false"` | `"false"` | World clocks and a second calendar under the calendar. |
| `bloom-calendar-clocks` | JSON `string[]` of time zones | `"[]"` | The cities of the world clocks, at most 3, e.g. `["Asia/Tokyo"]`. Chosen in the calendar itself. |
| `bloom-calendar-second` | `""` / `"chinese"` / `"islamic-civil"` / `"hebrew"` / `"persian"` / `"indian"` / `"buddhist"` | `""` | The date of another calendar beside each day. Empty = none. |
| `bloom-notch-garden-enabled` | `"true"` / `"false"` | `"false"` | Each finished focus round of the timer grows a flower. It needs `bloom-notch-timer-enabled`. |
| `bloom-control-picker` | `"true"` / `"false"` | `"false"` | A button in the Control Center to copy any color of the screen. |
| `bloom-notch-mirror-enabled` | `"true"` / `"false"` | `"false"` | Mirror panel. The camera is on only while the panel is seen. |
| `bloom-notch-ambient-enabled` | `"true"` / `"false"` | `"false"` | Background sounds panel: rain, wind, a café. |
| `bloom-notch-prompter-enabled` | `"true"` / `"false"` | `"false"` | Teleprompter panel, right below the camera. |
| `bloom-notch-voice-enabled` | `"true"` / `"false"` | `"false"` | Voice notes panel. The audio goes to the Shelf and stays on this PC. |
| `bloom-clipboard-images` | `"true"` / `"false"` | `"false"` | Keep copied pictures in the clipboard history too. It needs `bloom-notch-clipboard-enabled`; Settings turns both on. |

The private `.ics` addresses of the calendars are **not** in `settings.json`: whoever has one can read that calendar. Bloom keeps them encrypted for the Windows user, out of the profiles, the backups and the support report. Add them in **Island → Calendar → Your calendars**, where only the site of each one is shown.

### Shelf

| Key                   | Type                 | Default   | Description                                                                                                    |
| --------------------- | -------------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `bloom-shelf-persist` | `"true"` / `"false"` | `"false"` | Keep notch shelf items across restarts. Off = items are cleared when Bloom closes. Max 10 items, newest first. |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-shelf-actions` | `"true"` / `"false"` | `"false"` | Compress, convert, share or see a file from the Shelf. |
| `bloom-shelf-shake` | `"true"` / `"false"` | `"false"` | Shaking a file while it is dragged brings out the Shelf. |

### Music Appearance

| Key                                | Type                      | Default     | Description                                                                                     |
| ---------------------------------- | ------------------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| `bloom-media-layout`               | `"classic"` / `"compact"` | `"classic"` | Expanded player style. **classic** = large album art. **compact** = small thumbnail + controls. |
| `bloom-lyrics-enabled`             | `"true"` / `"false"`      | `"false"`   | Show the line being sung in the expanded player. To find it, the song's title, artist and length are sent to [LRCLIB](https://lrclib.net). While off, nothing is sent. |
| `bloom-media-ambience-enabled`     | `"true"` / `"false"`      | `"true"`    | Colored ambient glow behind expanded album art. Off hides every Island glow (see `bloom-notch-glow`). |
| `bloom-notch-glow`                 | `"album"`, `"accent"`, `"wallpaper"`, `"red"`, `"orange"`, `"pink"`, `"purple"`, `"blue"`, `"green"`, `"white"`, `"off"` | `"album"` | Color of the Island glow. **album** = the album art (as before). **accent** = Windows accent color. **wallpaper** = average color of the desktop wallpaper. The others are fixed colors; **off** never shows it. Unknown values fall back to `album`. |
| `bloom-notch-glow-reactive`        | `"true"` / `"false"`      | `"false"`   | The glow's brightness follows the music volume (audio visualizer levels). Disabled by `prefers-reduced-motion`. |
| `bloom-notch-glow-always`          | `"true"` / `"false"`      | `"false"`   | Show the flat-color glow whenever the Island is open, not only with music. Has no effect with `album` (it needs artwork) or `off`. |
| `bloom-notch-transfers-enabled`    | `"true"` / `"false"`      | `"false"`   | Show the progress of browser downloads (`.crdownload` / `.part` in the Downloads folder: name, MB and speed) and Explorer file operations (percentage, when Windows exposes it) in the collapsed Island, and a "Download finished" notice once (muted by focus mode). While off, Bloom watches nothing. |
| `bloom-media-compact-glow-enabled` | `"true"` / `"false"`      | `"true"`    | Glow effect around the collapsed compact thumbnail.                                             |
| `bloom-media-visualizer-enabled`   | `"true"` / `"false"`      | `"true"`    | Audio visualizer bars in music mode. Also accepts `bloom-visualizer-enabled` (legacy alias).    |
| `bloom-media-album-art-enabled`    | `"true"` / `"false"`      | `"true"`    | Show album artwork in the notch music display.                                                  |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-notch-closed-media` | `"cover"` / `"title"` / `"lyrics"` | `"cover"` | What the closed Island shows of the song. **lyrics** needs `bloom-lyrics-enabled`. |
| `bloom-visualizer-style` | `""` / `"equalizer-pro"` / `"liquid-wave"` / `"halo-spectrum"` / `"spinning-vinyl"` / `"ambient-pulse"` / `"dot-matrix-vu"` | `""` | What moves with the sound in the closed Island. Empty = the five bars. It needs `bloom-media-visualizer-enabled`. |
| `bloom-notch-swipe-media` | `"true"` / `"false"` | `"false"` | Two fingers sideways, or the tilt of the wheel, over the music change the song. |

### Overlays

| Key                                 | Type                 | Default   | Description                                                                       |
| ----------------------------------- | -------------------- | --------- | --------------------------------------------------------------------------------- |
| `bloom-volume-overlay-enabled`      | `"true"` / `"false"` | `"true"`  | Show Bloom volume HUD when volume changes (replaces native Windows OSD).          |
| `bloom-volume-overlay-position`     | `"left"` / `"right"` | `"left"`  | Screen edge the vertical volume HUD sits on. Any other value means `"left"`.      |
| `bloom-volume-edge-enabled`         | `"true"` / `"false"` | `"true"`  | Trigger volume HUD by hovering the screen edge it sits on.                        |
| `bloom-brightness-overlay-enabled`  | `"true"` / `"false"` | `"true"`  | Show Bloom brightness HUD when brightness changes.                                |
| `bloom-brightness-overlay-position` | `"left"` / `"right"` | `"right"` | Screen edge the vertical brightness HUD sits on. Any other value means `"right"`. |
| `bloom-brightness-edge-enabled`     | `"true"` / `"false"` | `"true"`  | Trigger brightness HUD by hovering the screen edge it sits on.                    |
| `bloom-overlay-edge-delay`          | milliseconds `"0"`–`"2000"` | `"300"` | How long the pointer must rest against a side edge (at card height, with no mouse button held and not parked at `x = 0`) before a volume or brightness HUD opens. `"0"` opens immediately. |

With the `side-reflective` shape both HUDs are vertical; the position only chooses the screen edge, and both can share one. Change them with **Volume and brightness → Side of the screen**; they apply immediately. A HUD held by the pointer on its edge lets go when the pointer has not moved for 6 seconds. A HUD can be opened from its edge only while both its overlay and its edge hover are on, and an opened HUD stays while the pointer is on its card. When both HUDs sit on the same edge, they stack as a centred pair, volume above brightness, and hovering that edge opens every HUD that can be opened from it. If the pair doesn't fit the screen's height at the current scale, both stay centred and only one shows at a time: hovering the edge opens the volume HUD, or the brightness HUD while the volume HUD can't be opened from it, and either HUD's keys replace the other. The other edge then opens neither. Edge hover is evaluated per display: an edge counts only on a display whose overlay is on, and each display uses its own DPI and scale.

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-hud-layout` | `"side-reflective"` / `"horizontal-pill"` / `"radial-dial"` / `"hairline"` / `"island-unified"` | `"side-reflective"` | Shape of both HUDs: a bar at the side, a capsule, a dial, a thin line, or inside the Island (at the side when the Island is not there). |
| `bloom-hud-meter` | `"fluid"` / `"steps-16"` / `"dot-matrix"` / `"thermal"` | `"fluid"` | How the level fills up: continuous, in 16 steps, in dots, or from cool to hot colors. |
| `bloom-hud-edge` | `"top"` / `"bottom"` | `"bottom"` | Where the capsule (`horizontal-pill`) comes out. |

### Appearance

`bloom-edge-shine-enabled` (`"true"` / `"false"`, default `"true"`) controls the reflective hairline around both the dock and notch. Change it with **Appearance → Display → Edge shine**; it applies immediately to both windows.

| Key                      | Type                                             | Default     | Description                                                                                                                                                 |
| ------------------------ | ------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bloom-theme-mode`       | `"dark"` / `"light"` / `"system"` / `"custom"` / `"adaptive"` / `"wallpaper"` | `"dark"`    | Theme mode. **dark** = dark translucent. **light** = light translucent (at the default opacity it is drawn at 94 %, so it does not look gray). **system** = light or dark, as Windows is for its apps. **custom** = user-picked color. **adaptive** = follows Windows system accent color. **wallpaper** = follows the color of the desktop wallpaper. |
| `bloom-theme-color`      | hex string                                       | `"#007aff"` | Custom theme color (used in `custom` and `adaptive` modes).                                                                                                 |
| `bloom-theme-opacity`    | float string                                     | `"0.80"`    | Background opacity (0.1 to 1.0).                                                                                                                            |
| `bloom-theme-blur`       | px string                                        | `"20"`      | Glass blur of the dock and island popups (`"0"` to `"40"` px).                                                                                              |
| `bloom-theme-animated`   | `"off"`, `"aurora"`, `"pulse"`                   | `"off"`     | Slow animated gradient behind the dock and island. Disabled by `prefers-reduced-motion`.                                                                    |
| `bloom-theme-saturation` | float string                                     | `"0.50"`    | Color saturation for custom/adaptive themes (0.0 to 1.0).                                                                                                   |
| `bloom-theme-brightness` | float string                                     | `"0.15"`    | Background brightness for custom/adaptive themes (0.0 to 1.0).                                                                                              |
| `bloom-corners-enabled`  | `"true"` / `"false"`                             | `"false"`   | Render rounded screen corner overlays on top edges.                                                                                                         |

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `bloom-backdrop-mode` | `"none"` / `"acrylic"` / `"mica"` / `"mica-alt"` | `"none"` | The glass of Windows 11 behind the Island and the Dock. It needs its transparency effects on, and rests in battery saver. On Windows 10 Bloom keeps its own glass. |
| `bloom-circadian-enabled` | `"true"` / `"false"` | `"false"` | Bloom's colors turn warmer as the sun goes down. |
| `bloom-weather-tint-enabled` | `"true"` / `"false"` | `"false"` | A touch of color from the sky of the city of the weather. |

### Status Widgets

| Key                    | Type        | Default                                    | Description                                                                                                 |
| ---------------------- | ----------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `bloom-notch-status-always` | `"true"` / `"false"` | `"false"` | Keep those widgets beside the clock all the time, not only while the pointer is over the notch. A song on screen still takes their place. |
| `bloom-status-widgets` | JSON string | `{"left":["weather"],"right":["battery"]}` | Widget layout in collapsed notch. Available: `"date"`, `"weather"`, `"battery"`, `"cpu"`, `"ram"`, `"disk"`, `"net"`, `"keyboard"`. |

Example:

```json
{
	"bloom-status-widgets": "{\"left\":[\"cpu\",\"ram\"],\"right\":[\"battery\",\"net\"]}"
}
```

### System

| Key                            | Type                 | Default   | Description                                                                                          |
| ------------------------------ | -------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `bloom-scale`                  | float string         | `"1.0"`   | UI scale factor (0.8 to 1.3). Changing this re-registers AppBars to resize the reserved screen area. |
| `bloom-low-battery-threshold`  | integer string       | `"20"`    | Battery percentage that triggers the low-battery alert pulse (5 to 50, step 5).                      |
| `bloom-focus-mode`             | `"true"` / `"false"` | `"false"` | Focus mode: hides the Dock (no AppBar reserved, edge doesn't reveal it) and silences Bloom's notices (peeks, agent alerts, low battery). Timer end still alerts. Toggled by the moon button in the Control Center. |
| `bloom-auto-update`            | `"true"` / `"false"` | `"false"` | Check for and download updates automatically on startup.                                             |
| `bloom-show-update-indicator`  | `"true"` / `"false"` | `"true"`  | Show a green dot on the notch when an update is available.                                           |
| `bloom-audio-hidden-outputs` | JSON `string[]` | `"[]"` | Sound outputs left out of the ones to choose from, by the id Windows gives them. **Tools → Sound outputs** brings them back. |
| `bloom-time-format-24h`        | `"true"` / `"false"` | `"false"` | Use 24-hour clock format in the notch. When `"false"`, displays 12-hour format with AM/PM.           |

### Internal (Do Not Edit Manually)

| Key                 | Type     | Description                                                                           |
| ------------------- | -------- | ------------------------------------------------------------------------------------- |
| `bloom-first-run`   | sentinel | Set to `"done"` after first launch. If absent, Bloom's flower opens at startup: as a splash, or as the start of the welcome in a new installation. |
| `bloom-app-version` | string   | Last known app version. If it differs from current, splash screen is shown on update. |
| `bloom-whats-new-seen` | string | Version whose What's new page was already shown. If it differs from current, Settings opens on that page once. A new installation saves it when the welcome ends or is skipped. |
| `bloom-search-history` | JSON object | What was opened from the search before, to rank it. Only in the webview's local storage, never in `settings.json`. |

## Event System

Bloom uses two Tauri events for settings synchronization:

### `settings-changed`

- **Emitted by:** `save_setting` command (frontend or backend)
- **Payload:** `{ "key": "bloom-...", "value": ... }`
- **Purpose:** Broadcasts changes made through the Bloom UI to all windows
- **Key format:** Bloom-prefixed keys as-is (e.g. `"bloom-dock-mode"`)

### `settings-external-changed`

- **Emitted by:** File watcher (detects external edits to `settings.json`)
- **Payload:** `{ "key": "bloom-...", "value": ... }` or `{ "key": "bloom-...", "value": null }` for removed keys
- **Purpose:** Broadcasts changes made by external editors (VS Code, notepad, scripts)
- **Key format:** Bloom-prefixed keys as-is
- **Behavior:** Also syncs values to `localStorage` for instant frontend reads

### Flow

```
External editor saves settings.json
    ↓
File watcher detects change (ReadDirectoryChangesW)
    ↓
Diffs against SETTINGS_CACHE
    ↓
Emits settings-external-changed for each changed/removed key
    ↓
useSettingsSync hook updates React state + localStorage
    ↓
useSettingsSync hook updates React state
    ↓
UI re-renders with new values
```

## Example: Changing Dock Mode via Script

```powershell
# PowerShell: switch dock to smart mode
$json = Get-Content "$env:APPDATA\com.sehaz.bloom\settings.json" | ConvertFrom-Json
$json.'bloom-dock-mode' = 'smart'
$json | ConvertTo-Json | Set-Content "$env:APPDATA\com.sehaz.bloom\settings.json"
```

```python
# Python: disable dock
import json, os
path = os.path.join(os.environ['APPDATA'], 'com.sehaz.bloom', 'settings.json')
with open(path) as f: settings = json.load(f)
settings['bloom-dock-enabled'] = 'false'
with open(path, 'w') as f: json.dump(settings, f)
```

### Settings window

| Key                       | Type                 | Default  | Description |
| ------------------------- | -------------------- | -------- | ----------- |
| `bloom-settings-advanced` | `"true"` / `"false"` | `"true"` | `"false"`: Essential, each tab shows only its most used settings and a button for the rest. The search always looks through all of them. The welcome of a new installation sets `"false"`; whoever updates keeps seeing everything. |
| `bloom-settings-looks` | JSON array | `"[]"` | The styles the user kept, at most 24, newest first: recipes like `bloom-look-recipe`, with a name. Not part of the profiles. |

Whether the preview is open and what it is seen over are kept only by the Settings window (`settings-preview`, `settings-preview-backdrop` in its `localStorage`), not in `settings.json`. Ctrl+Z in Settings takes back up to the last 20 changes made there; the arrow on a row, and "Restore this tab", go back to the defaults of this file.

## Notes

- All boolean values are strings (`"true"` / `"false"`) for consistency with `localStorage`.
- The `useSettingsSync` hook auto-converts `"true"` / `"false"` strings to booleans.
- `auto-hide` mode values in `bloom-dock-mode` and `bloom-notch-mode` are legacy aliases for `smart` — they are mapped automatically.
- Changing `bloom-scale` triggers AppBar re-registration to adjust reserved screen space.
- Settings → General → Reset to Defaults removes every `bloom-` key from `settings.json` and `localStorage` (except the lifecycle sentinels `bloom-first-run`, `bloom-app-version` and `bloom-whats-new-seen`, what you wrote: `bloom-notes-text` and `bloom-reminders`, and what you arranged in the dock: `bloom-dock-groups` and `bloom-dock-flowers`), then restarts Bloom. The saved profiles are removed too; one in effect goes back to Normal first. Pinned apps (`pinned_apps.json`) and uploaded icons (`custom_icons/`) are preserved.
- Theme changes (`bloom-theme-*`) are applied by reading all theme values from `localStorage` and calling `applyTheme()` — the theme system depends on all five theme keys being in sync.
