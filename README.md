<div align="center">

<img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/public/bloom.png" width="84" alt="" />

# Bloom Plus

**A Dock and an Island for Windows 11. Lightweight, and set up your way.**

**English** · [Español](README.es.md)

[![Download](https://img.shields.io/badge/Download-Bloom%20Plus-7c4dff?style=for-the-badge)](https://github.com/Albeiro999/bloom-es/releases/latest)
[![Version](https://img.shields.io/github/v/release/Albeiro999/bloom-es?label=version&style=for-the-badge&color=2f7fe0)](https://github.com/Albeiro999/bloom-es/releases/latest)
[![License](https://img.shields.io/badge/license-GPL--3.0-1f9d4d?style=for-the-badge)](LICENSE)

<a href="https://albeiro999.github.io/bloom-es/"><img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/docs/img/web.webp" alt="A day with Bloom Plus: the Island says good morning, apps are glass flowers, and a garden with all 501 of them blooms at the end" /></a>

### [Try it on the web, nothing to install](https://albeiro999.github.io/bloom-es/)

The real Dock, Island and Settings, running in your browser. The page is in Spanish for now.

</div>

Bloom Plus replaces the Windows taskbar with a **Dock** and adds an **Island** at the top of the screen, with your music, the weather, quick controls and whatever is going on at the moment.

It is minimal on purpose: **new features come turned off**, and you turn on only the ones you want, from **Settings → What's new** or in the tab of each one.

## ⬇️ Download and install

1. Download **[the latest version](https://github.com/Albeiro999/bloom-es/releases/latest)**: the file `Bloom-Plus_…_x64-setup.exe`, under *Assets*.
2. Open it and follow the steps. If you already had Bloom, leave **Do not uninstall** selected: it installs over it and **keeps your settings**.
3. If Windows shows **"Windows protected your PC"**, choose **More info → Run anyway**. It appears because the installer has no paid digital signature; its SHA-256 hash is on the download page if you want to check it.

You need 64-bit Windows 10 or 11. When a new version comes out, Bloom lets you know in the Island.

## 🌍 Languages

Bloom Plus is complete in **English** and **Spanish**, and partly translated into French, Italian and Russian: whatever is missing shows in English. You choose the language on the welcome screen or in **Settings → General**.

Want to help with yours? Start with [TRANSLATING.md](TRANSLATING.md).

## 🌸 Every app, its own flower

<div align="center"><img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/docs/img/flores.jpg" alt="Bloom icons: every app is a flower with its own colors and symbol" /></div>

Bloom-style icons no longer look all the same: there are **501 hand-drawn flowers, one for each app**, with its colors and its symbol. If yours isn't on the list, Bloom takes the colors from its real icon. There are four finishes (color, porcelain, night and silver) and, by right-clicking in the Dock → **Change flower**, you pick the symbol and the color yourself.

## 🏝️ The Island

<div align="center"><img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/docs/img/isla.webp" alt="Island panels: Control Center, calendar, clipboard and music" /></div>

- **Control Center:** volume and brightness in large bars, audio output, Wi-Fi, Bluetooth and the buttons you choose (mute the microphone, keep the PC awake, Windows dark mode, screenshot, lock…).
- **Music:** album art, controls, visualizer and **synced lyrics**.
- **Calendar** with **reminders that understand the way you talk** ("call Ana tomorrow afternoon", "take the pill every day at 8 am and at 8 pm"), a timer and Pomodoro.
- **Weather** with the Andes in the background, by hour and by day.
- **Daily greeting:** the first time you use the PC each day, the Island shows you the weather and what you have written down for today.
- **Quick notes**, **clipboard history** (it ignores what password managers copy) and a **shelf** to keep files at hand.
- **Screenshots:** when you take one, the Island lets you copy the text in the image, save it or drag it to another app.
- **Privacy dot:** orange if something is using the microphone, green if it is using the camera.
- **Glow** in the color of your wallpaper (Wallpaper Engine too) or of the song, which can pulse with the music.

## 🔎 Search

<div align="center"><img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/docs/img/buscador.webp" alt="Bloom's Search" /></div>

Press **Alt + Space** and type: apps, open windows, files, Windows settings, math ("15% of 200"), conversions, timers, reminders and actions such as lock, sleep or shut down. It learns what you use most, and everything works from the keyboard.

## 🚢 The Dock

<div align="center"><img src="https://raw.githubusercontent.com/Albeiro999/bloom-es/plus/docs/img/bloom-plus.webp" alt="The pointer moves along the Dock and opens the Island" /></div>

- **Magnifier** as the pointer passes over, a bounce when an app opens, and window previews.
- **Folders that fan out**, **app groups** that open together, and a Recycle Bin you can empty from the Dock.
- **Unread badges** on WhatsApp, Discord and mail.
- **Focus mode** and **automatic profiles** based on the time or the app you are using.
- Drop a file on an app and it opens with it. If one stops responding, you can end it from its menu.

## ⌨️ Shortcuts

| Key | What it does |
|---|---|
| `Alt` + `Space` | Opens Search (you can change it; if another app already uses it, Bloom takes a free one) |
| `Win` + `1` … `9` | Opens that app in the Dock or brings it to the front |
| Wheel over the Island | Switches panels |

## 🔒 Privacy

Bloom has no accounts, ads or telemetry. It only goes online for what you see:

- **Weather:** [Open-Meteo](https://open-meteo.com), and [GeoJS](https://www.geojs.io) or [ipapi.co](https://ipapi.co) to find where you are if you haven't chosen a city.
- **Song lyrics** (if you turn them on): [LRCLIB](https://lrclib.net), with the title, the artist and the length.
- **New version:** it checks this repository's downloads on GitHub.

Your notes, reminders and searches stay on your PC, and they are not included when you export your settings.

## The classic version

Prefer the original Bloom, in Spanish and without the new features? Download **[Bloom 3.10.2 in Spanish](https://github.com/Albeiro999/bloom-es/releases/tag/v3.10.2-es.20)** (code in the [`main`](https://github.com/Albeiro999/bloom-es/tree/main) branch). Only one of the two can be installed at a time.

## 💻 Build it yourself

With [Rust](https://rustup.rs/), [Bun](https://bun.sh/) and the Visual Studio C++ tools:

```bash
git clone -b plus https://github.com/Albeiro999/bloom-es.git
cd bloom-es
bun install
bun run tauri dev      # try it
bun run tauri build    # create the installer
bun run web            # the web page, at http://localhost:1440
```

## ❤️ Credits

Bloom was created by **[sehaz](https://github.com/SehajveerSingh2005)** and [little-systems](https://github.com/little-systems/bloom); if you like it, [buy them a coffee](https://buymeacoffee.com/sehaz). Bloom Plus is by **[Albeiro999](https://github.com/Albeiro999)**.

[GPL-3.0](LICENSE) license, the same as the original project. The icon symbols are original drawings; trademarks belong to their owners.
