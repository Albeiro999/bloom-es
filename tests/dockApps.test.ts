import { expect, test } from "bun:test";
import { canMatchByProgram, type AppInfo } from "../src/dockApps";

const app = (name: string, path: string): AppInfo => ({
	name,
	path,
	icon: null,
	is_running: false,
	executable: path.split("\\").pop()
});

test("two programs whose file has the same name are not the same one", () => {
	const adobe = "C:\\Program Files\\Adobe\\Adobe Photoshop";
	const old = app("Adobe Photoshop 2023", `${adobe} 2023\\Photoshop.exe`);
	const latest = app("Adobe Photoshop 2024", `${adobe} 2024\\Photoshop.exe`);
	expect(canMatchByProgram(old, latest)).toBe(false);
	expect(canMatchByProgram(latest, latest)).toBe(true);
	expect(
		canMatchByProgram(
			app("Juego A", "C:\\Juegos\\A\\Launcher.exe"),
			app("Juego B", "\\\\nas\\Juegos\\B\\Launcher.exe")
		)
	).toBe(false);
});

test("a program that an update moved is still the same one", () => {
	const local = "C:\\Users\\x\\AppData\\Local";
	const discord = (version: string) =>
		app("Discord", `${local}\\Discord\\app-${version}\\Discord.exe`);
	expect(canMatchByProgram(discord("1.0.9001"), discord("1.0.9002"))).toBe(true);
	// The window names itself another way, in the folder of its version.
	const window = app("Figma Desktop", `${local}\\Figma\\app-124.1.0\\Figma.exe`);
	expect(canMatchByProgram(app("Figma", `${local}\\Figma\\app-123.2.0\\Figma.exe`), window)).toBe(
		true
	);
	expect(canMatchByProgram(app("Figma", `${local}\\Figma\\Figma.exe`), window)).toBe(true);
	expect(
		canMatchByProgram(
			app("Epic Games Launcher", "C:\\Epic Games\\Win32\\EpicGamesLauncher.exe"),
			app("EpicGamesLauncher", "C:\\Epic Games\\Win64\\EpicGamesLauncher.exe")
		)
	).toBe(true);
	expect(
		canMatchByProgram(
			app("VLC media player", "C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe"),
			app("VLC media player", "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe")
		)
	).toBe(true);
});

test("a shortcut stands for its program under another name", () => {
	const pin = { ...app("Word", "C:\\Menu\\Word.lnk"), executable: "WINWORD.EXE" };
	expect(canMatchByProgram(pin, app("Microsoft Word", "C:\\Office\\WINWORD.EXE"))).toBe(true);
});
