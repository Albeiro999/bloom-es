import { describe, expect, test } from "bun:test";
import type { AppInfo, TrayApp } from "../src/dockApps";
import { joinPrograms, pinnedPrograms, windowTitle } from "../src/search/programs";

const app = (name: string, path: string, extra: Partial<AppInfo> = {}): AppInfo => ({
	name,
	path,
	icon: null,
	is_running: false,
	...extra
});
const open = (name: string, path: string, ...titles: string[]): AppInfo =>
	app(name, path, {
		is_running: true,
		executable: path.split("\\").pop(),
		hwnd: 1,
		all_hwnds: titles.map((title, i) => [i + 1, title])
	});

const brave = app("Brave", "Brave");
const rocket = app("Rocket League®", "C:\\Menu\\Rocket League.lnk", {
	executable: "RocketLeague.exe"
});
const installed = [brave, app("Word", "Microsoft.Office.WINWORD.EXE.15"), rocket];

describe("programs", () => {
	test("an open one is the installed one, not another", () => {
		const list = joinPrograms(installed, [open("Brave", "C:\\brave\\brave.exe", "a", "b")], []);
		expect(list.map(({ name }) => name)).toEqual(["Brave", "Word", "Rocket League®"]);
		expect(list[0]).toMatchObject({ path: "Brave", is_running: true, hwnd: 1 });
		expect(list[0].all_hwnds).toHaveLength(2);
		expect(list[1].is_running).toBe(false);
	});
	test("also when the name changes a little, if the file is the same", () => {
		const list = joinPrograms(
			installed,
			[open("Rocket League", "D:\\Games\\RocketLeague.exe", "x")],
			[]
		);
		expect(list).toHaveLength(3);
		expect(list[2].is_running).toBe(true);
	});
	test("Bloom's settings are not the ones in Windows, though they share the name", () => {
		const windows = app("Ajustes", "windows.immersivecontrolpanel_cw5n1h2txyewy!App");
		const own = app("Ajustes", "bloom-settings");
		const list = joinPrograms([windows], [{ ...own, is_running: true, hwnd: 7 }], []);
		expect(list.map(({ path }) => path)).toEqual([windows.path, "bloom-settings"]);
		expect(pinnedPrograms([own], [windows])).toEqual([own]);
	});
	test("one that is not in the Start menu is added", () => {
		const list = joinPrograms(installed, [open("Portable", "E:\\portable.exe", "x")], []);
		expect(list[3]).toMatchObject({ name: "Portable", is_running: true });
	});
	test("one that is only in the notification area runs in the background", () => {
		const tray: TrayApp[] = [
			{
				name: "Word",
				path: "C:\\WINWORD.EXE",
				tray_ids: ["t1"],
				tray_names: [],
				window_handles: []
			},
			{
				name: "Windows",
				path: "C:\\x\\explorer.exe",
				tray_ids: ["t2"],
				tray_names: [],
				window_handles: []
			}
		];
		const list = joinPrograms(installed, [], tray);
		expect(list).toHaveLength(3);
		expect(list[1]).toMatchObject({ is_background: true, tray_ids: ["t1"] });
	});
	test("the Dock's pins are the same entries, so an open one comes to the front", () => {
		const list = joinPrograms(installed, [open("Brave", "C:\\brave\\brave.exe", "a")], []);
		const pins = [
			app("Inicio", "start"),
			app("Brave", "C:\\brave\\brave.exe"),
			app("Otro", "C:\\otro.exe")
		];
		const pinned = pinnedPrograms(pins, list);
		expect(pinned.map(({ name }) => name)).toEqual(["Brave", "Otro"]);
		expect(pinned[0]).toBe(list[0]);
	});
});

test("titles of windows lose the name of the program", () => {
	expect(windowTitle("Informe.docx - Word", "Word")).toBe("Informe.docx");
	expect(windowTitle("GitHub - Brave", "Brave")).toBe("GitHub");
	expect(windowTitle("main.rs - bloom-es - Visual Studio Code", "Visual Studio Code")).toBe(
		"main.rs - bloom-es"
	);
	expect(windowTitle("7-Zip", "7-Zip File Manager")).toBe("7-Zip");
	expect(windowTitle("Ana - Luis", "Notas")).toBe("Ana - Luis");
});
