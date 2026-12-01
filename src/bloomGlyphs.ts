export type BloomIconName =
	| "Globe"
	| "MessageCircle"
	| "Music"
	| "Play"
	| "Code2"
	| "Folder"
	| "Terminal"
	| "FileText"
	| "Sheet"
	| "Presentation"
	| "Gamepad2"
	| "Settings"
	| "Calculator"
	| "NotebookPen"
	| "Image"
	| "Mail"
	| "Camera"
	| "ShoppingBag"
	| "Sparkles"
	| "CalendarCheck"
	| "Clock"
	| "Disc"
	| "Activity"
	| "Video"
	| "Database"
	| "Box"
	| "Mouse"
	| "Wallpaper"
	| "Archive"
	| "HardDrive"
	| "Trash2";

export type BloomGlyph =
	| { kind: "icon"; icon: BloomIconName }
	| { kind: "monogram"; letter: string };

// El orden importa: gana la primera fila que coincide.
const TABLE: [BloomIconName, string[]][] = [
	["Globe", ["chrome", "edge", "msedge", "firefox", "brave", "opera", "vivaldi", "arc"]],
	["MessageCircle", ["discord", "whatsapp", "telegram", "signal", "messenger", "slack", "teams"]],
	["Music", ["spotify", "youtube music", "music", "itunes", "tidal", "deezer"]],
	["Play", ["youtube", "netflix", "vlc", "media player", "reproductor", "mpc"]],
	[
		"Code2",
		[
			"code",
			"visual studio",
			"antigravity",
			"netbeans",
			"intellij",
			"pycharm",
			"android studio",
			"cursor",
			"zed",
			"sublime",
			"notepad++",
		],
	],
	["Folder", ["explorer", "explorador", "files", "filee"]],
	["Terminal", ["terminal", "powershell", "cmd", "simbolo del sistema", "git bash", "wsl"]],
	["FileText", ["word", "winword"]],
	["Sheet", ["excel", "sheets", "spreadsheet"]],
	["Presentation", ["powerpoint", "slides"]],
	[
		"Gamepad2",
		[
			"steam",
			"epic",
			"riot",
			"valorant",
			"roblox",
			"xbox",
			"ea app",
			"battle.net",
			"gog",
			"game",
			"counter-strike",
			"tekken",
		],
	],
	["Settings", ["settings", "configuracion", "control panel", "panel de control"]],
	["Calculator", ["calculator", "calculadora"]],
	["NotebookPen", ["notepad", "bloc de notas", "notas", "notes", "obsidian", "notion", "onenote"]],
	["Image", ["photos", "fotos", "paint", "photoshop", "gimp", "figma", "canva"]],
	["Mail", ["mail", "correo", "outlook", "thunderbird", "gmail"]],
	["Camera", ["camera", "camara"]],
	["ShoppingBag", ["store", "tienda"]],
	["Sparkles", ["claude", "chatgpt", "copilot", "gemini"]],
	["CalendarCheck", ["calendar", "calendario", "to do"]],
	["Clock", ["clock", "reloj", "alarm"]],
	["Disc", ["obs", "recorder", "grabadora"]],
	["Activity", ["nvidia", "task manager", "administrador de tareas", "monitor"]],
	["Video", ["zoom", "meet", "skype"]],
	["Database", ["mysql", "workbench", "database"]],
	["Box", ["virtualbox", "vmware"]],
	["Mouse", ["logitech", "g hub", "lghub", "armoury"]],
	["Wallpaper", ["wallpaper engine"]],
	["Archive", ["winrar", "7-zip"]],
];

function normalize(s: string): string {
	return s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase();
}

function exeStem(exe: string): string {
	const file = exe.split(/[\\/]/).pop() ?? "";
	return file.replace(/\.[a-z0-9]+$/i, "");
}

// Palabras de hasta 4 letras (code, obs, arc…) solo cuentan como palabra
// entera; las más largas pueden aparecer dentro de otra ("msedge").
function matches(hay: string, tokens: Set<string>, keyword: string): boolean {
	return keyword.length <= 4 ? tokens.has(keyword) : hay.includes(keyword);
}

const NORMALIZED_TABLE = TABLE.map(([icon, words]) => [icon, words.map(normalize)] as const);

function findIcon(text: string): BloomIconName | null {
	const hay = normalize(text);
	const tokens = new Set(hay.split(/[^a-z0-9+]+/).filter(Boolean));
	for (const [icon, words] of NORMALIZED_TABLE) {
		if (words.some((w) => matches(hay, tokens, w))) return icon;
	}
	return null;
}

// Primero el nombre; el exe solo si el nombre no coincide con nada (las PWAs
// corren bajo chrome.exe/msedge.exe y no deben quedar todas como Globe).
export function glyphForApp(name: string, exe?: string | null): BloomGlyph {
	const stem = exe ? exeStem(exe) : "";
	const icon = findIcon(name) ?? findIcon(stem);
	if (icon) return { kind: "icon", icon };
	const hay = normalize(`${name} ${stem}`);
	const letter = hay.match(/[\p{L}\p{N}]/u)?.[0];
	return { kind: "monogram", letter: letter ? letter.toUpperCase() : "?" };
}

export function extraGlyph(kind: "drive" | "folder" | "recycle-bin" | "custom"): BloomGlyph {
	if (kind === "drive") return { kind: "icon", icon: "HardDrive" };
	if (kind === "recycle-bin") return { kind: "icon", icon: "Trash2" };
	return { kind: "icon", icon: "Folder" };
}
