// The programs the search can open: what is installed, joined with the windows
// and the notification icon of what is running.
import { canMatchByProgram, mergeTrayApps, type AppInfo, type TrayApp } from "../dockApps";
import { plain } from "./math";

const fold = (name: string) => plain(name).trim();
const fileOf = (path: string) => fold(path.split(/[\\/]/).pop()!).replace(/\.(?:exe|lnk)$/, "");

/**
 * Whether an entry of the Start menu is the program of a running window. Both
 * carry the Start menu's name in most cases. When the names differ a little
 * ("Rocket League®"), the file or the shell id has to say so too: many entries
 * share one file (every command prompt runs cmd.exe).
 */
function sameProgram(entry: AppInfo, name: string, other: AppInfo): boolean {
	// "Settings" is also the name of the one in Windows.
	if ([entry.path, other.path].includes("bloom-settings")) return entry.path === other.path;
	const otherName = fold(other.name);
	if (name === otherName) return true;
	if (!canMatchByProgram(entry, other)) return false;
	if (entry.path.toLowerCase() === other.path.toLowerCase()) return true;
	if (!name || !otherName || !(name.includes(otherName) || otherName.includes(name))) return false;
	const file = fileOf(other.executable ?? other.path);
	const isId = !/[\\/]/.test(entry.path);
	return isId
		? file.length > 2 && entry.path.toLowerCase().includes(file)
		: fileOf(entry.executable ?? entry.path) === file;
}

const HELPER_WORDS =
	/(?<![\p{L}\p{N}])(?:uninstall|deinstall\p{L}*|desinstal\p{L}*|desinstall\p{L}*|disinstall\p{L}*|удал(?:ить|ение)|деинстал\p{L}*|readme|read me|leeme|leame|lisez[- ]?moi|liesmich|leggimi|manual|manuale|manuel|handbuch|руководство|help|ayuda|ajuda|aide|hilfe|guida|справка|licen[cs]e|licencia|licenza|licenca|lizenz|лицензия|website|web site|sitio web|site web|sito web)(?![\p{L}\p{N}])/u;
/** A document, or the file that uninstalls ("unins000.exe"). */
const HELPER_FILE = /\.(?:chm|hlp|txt|html?|rtf|pdf)$|(?:^|[\\/])unins[^\\/]*\.exe$/i;

/** What a program leaves in the Start menu beside itself: its uninstaller, its
 * manual, its license. The backend already leaves out the ones named in English. */
export function isHelper({ name, path, executable }: AppInfo): boolean {
	// Store apps bring none, and "Get Help" is one of them.
	if (/![^\\/]+$/.test(path)) return false;
	return HELPER_WORDS.test(plain(name)) || [path, executable].some((f) => f && HELPER_FILE.test(f));
}

export function joinPrograms(installed: AppInfo[], windows: AppInfo[], tray: TrayApp[]): AppInfo[] {
	// What is running comes only from the windows and the tray.
	const programs: AppInfo[] = installed.map((app) => ({
		...app,
		is_running: false,
		hwnd: undefined,
		all_hwnds: undefined
	}));
	const names = programs.map((app) => fold(app.name));
	for (const running of mergeTrayApps(windows, tray)) {
		const own = programs.find((app, i) => sameProgram(app, names[i], running));
		if (!own) {
			// The tray also holds Windows' own icons, which are not programs.
			if (!running.is_background) programs.push(running);
		} else if (!own.hwnd && !own.tray_ids) {
			own.is_running = true;
			own.is_background = running.is_background;
			own.hwnd = running.hwnd;
			own.all_hwnds = running.all_hwnds;
			own.tray_ids = running.tray_ids;
		} else {
			// The same program again: a browser window and a web app without a name of its own.
			own.all_hwnds = [...(own.all_hwnds ?? []), ...(running.all_hwnds ?? [])];
		}
	}
	return programs.filter((app) => app.is_running || !isHelper(app));
}

/** The Dock's pins as entries of `programs`, so one that is open comes to the front. */
export function pinnedPrograms(pins: AppInfo[], programs: AppInfo[]): AppInfo[] {
	const names = programs.map((app) => fold(app.name));
	return pins
		.filter((pin) => pin.path !== "start")
		.map((pin) => programs.find((app, i) => sameProgram(app, names[i], pin)) ?? pin);
}

/** Title of a window without the program's name at the end: "Informe.docx - Word". */
export function windowTitle(title: string, program: string): string {
	const clean = title.replace(/\u200b/g, "").trim();
	const cut = /^(.*\S)(?:\s+[-–—|]|:)\s+(\S.*)$/.exec(clean);
	if (!cut) return clean;
	const [name, end] = [fold(program), fold(cut[2])];
	return end.includes(name) || (end.length > 2 && name.includes(end)) ? cut[1] : clean;
}
