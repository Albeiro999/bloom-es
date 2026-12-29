// The computer this page pretends to be. The Island, the Dock and the Settings on
// screen are Bloom's own windows, each in its iframe: here they get the answers
// that Windows gives them in the real program.
import type { AppInfo } from "../../src/dockApps";
import type { RegionRect } from "../../src/windowRegion";
import { text } from "../text";

/** The windows of Bloom that the page shows. */
export type Label = "main" | "dock" | "settings";

export interface PretendWindow {
	hwnd: number;
	program: Program;
	title: string;
	minimized: boolean;
}

export interface Program {
	name: string;
	path: string;
}

/** What an iframe hands over when it starts, see bridge.ts. */
export interface Guest {
	deliver: (event: string, payload: unknown) => void;
	/** The clock on screen, right now instead of on its next second. */
	tick: () => void;
}

const guests = new Map<Label, Guest>();

/** An event of the backend, for every window. */
export function emit(event: string, payload: unknown = null) {
	for (const guest of guests.values()) guest.deliver(event, payload);
}

/** What the page does with what Bloom asks for. */
export const page = {
	ready: (_label: Label) => {},
	region: (_label: Label, _rects: RegionRect[]) => {},
	dock: (_rect: RegionRect, _hovered: boolean) => {},
	windows: (_list: readonly PretendWindow[], _opened?: PretendWindow) => {},
	volume: (_level: number, _muted: boolean) => {},
	brightness: (_percent: number) => {},
	playPause: () => {},
	seek: (_ms: number) => {},
	settings: () => {},
	open: (_url: string) => {},
	recycle: () => {},
	setting: (_key: string, _value: string) => {}
};

// ── The clock of the story ──

let storyMinutes: number | null = null;

/** Today, at the hour the page is telling. */
export function now(): number {
	const real = Date.now();
	if (storyMinutes === null) return real;
	return new Date(real).setHours(Math.floor(storyMinutes / 60), storyMinutes % 60, 0, 0);
}

export function setClock(minutes: number) {
	if (minutes === storyMinutes) return;
	storyMinutes = minutes;
	for (const guest of guests.values()) guest.tick();
}

// ── Programs and windows ──

const program = (name: string, path: string): Program => ({ name, path });
const FILES = "C:\\Program Files\\";

export const EXPLORER = program(text.explorer, "C:\\Windows\\explorer.exe");
export const CHROME = program("Google Chrome", `${FILES}Google\\Chrome\\Application\\chrome.exe`);
export const WHATSAPP = program("WhatsApp", "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App");
export const SPOTIFY = program("Spotify", "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify");
export const NOTEPAD = program(text.notepad, "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App");
export const CODE = program("Visual Studio Code", `${FILES}Microsoft VS Code\\Code.exe`);

const PINNED = [
	EXPLORER,
	CHROME,
	WHATSAPP,
	SPOTIFY,
	CODE,
	NOTEPAD,
	program("Discord", "C:\\Apps\\Discord\\Discord.exe"),
	program("Steam", `${FILES}Steam\\steam.exe`),
	program("Word", `${FILES}Microsoft Office\\root\\Office16\\WINWORD.EXE`),
	program("Photoshop", `${FILES}Adobe\\Photoshop.exe`)
];

const INSTALLED = [
	...PINNED,
	...[
		"Excel",
		"PowerPoint",
		"Outlook",
		"OneNote",
		"Teams",
		"Zoom",
		"Slack",
		"Telegram",
		"Notion",
		"Obsidian",
		"Figma",
		"Canva",
		"Blender",
		"OBS Studio",
		"DaVinci Resolve",
		"CapCut",
		"Audacity",
		"GIMP",
		"Krita",
		"Illustrator",
		"Premiere Pro",
		"VLC",
		"Netflix",
		"YouTube",
		"Firefox",
		"Microsoft Edge",
		"Brave",
		"Opera",
		"Minecraft",
		"Roblox Player",
		"League of Legends",
		"Valorant",
		"Epic Games Launcher",
		"Unity Hub",
		"Android Studio",
		"PyCharm",
		"Docker Desktop",
		"Postman",
		text.calculator,
		"Paint",
		text.photos,
		text.camera,
		"7-Zip",
		"WinRAR",
		"Claude",
		"ChatGPT",
		"PowerToys",
		"Everything"
	].map((name) =>
		program(name, `C:\\Apps\\${name.replace(/ /g, "")}\\${name.replace(/ /g, "")}.exe`)
	)
];

let pins: Program[] = PINNED;
let open: PretendWindow[] = [];
let nextWindow = 100;

/** The window in front of the others, or 0. */
const frontWindow = () => [...open].reverse().find(({ minimized }) => !minimized)?.hwnd ?? 0;

const windowsChanged = (opened?: PretendWindow) => {
	page.windows(open, opened);
	emit("windows-changed");
	emit("active-window-changed", frontWindow());
};

const asApp = (item: Program): AppInfo & { minimized_hwnds: number[] } => {
	const own = open.filter(({ program: { path } }) => path === item.path);
	return {
		...item,
		icon: null,
		is_running: own.length > 0,
		executable: item.path.split("\\").pop(),
		hwnd: own[0]?.hwnd,
		all_hwnds: own.map(({ hwnd, title }) => [hwnd, title]),
		minimized_hwnds: own.filter(({ minimized }) => minimized).map(({ hwnd }) => hwnd)
	};
};

/** Adds a window without the page's own ones knowing: what was already open. */
export function startWith(windows: [Program, string][]) {
	open = windows.map(([item, title]) => ({
		hwnd: nextWindow++,
		program: item,
		title,
		minimized: true
	}));
}

export function openProgram(item: Program, title = item.name) {
	const own = open.find(({ program: { path } }) => path === item.path);
	if (own) return showWindow(own.hwnd);
	const opened = { hwnd: nextWindow++, program: item, title, minimized: false };
	open = [...open, opened];
	windowsChanged(opened);
}

export function showWindow(hwnd: number) {
	const shown = open.find((window) => window.hwnd === hwnd);
	if (!shown) return;
	open = [
		...open.filter((window) => window !== shown),
		{ ...shown, title: shown.title.replace(/^\(\d+\) /, ""), minimized: false }
	];
	windowsChanged(open[open.length - 1]);
}

export function minimizeWindow(hwnd: number) {
	open = open.map((window) => (window.hwnd === hwnd ? { ...window, minimized: true } : window));
	windowsChanged();
}

export function closeWindow(hwnd: number) {
	open = open.filter((window) => window.hwnd !== hwnd);
	windowsChanged();
}

/** The windows that showing the desktop put away, to bring them back. */
let putAway: number[] = [];
const toggleDesktop = () => {
	const shown = open.filter(({ minimized }) => !minimized).map(({ hwnd }) => hwnd);
	if (shown.length) shown.forEach(minimizeWindow);
	else putAway.forEach(showWindow);
	putAway = shown;
};

/** Back in front, or out of the way when it already is, as the taskbar does. */
const toggleWindow = (hwnd: number, toggle = true) => {
	if (toggle && frontWindow() === hwnd) minimizeWindow(hwnd);
	else showWindow(hwnd);
};

const launch = (target: string, name?: string) => {
	if (/^https?:/.test(target)) return page.open(target);
	// Pages of the Windows settings have nowhere to go here.
	if (/^ms-/.test(target)) return;
	const known = [...pins, ...INSTALLED].find(({ path }) => path === target);
	openProgram(known ?? program(name ?? target.split("\\").pop()!, target));
};

/** Puts a program in the Dock, first of all, and keeps the rest that fits. */
export function pinFirst({ name, path }: Program, limit: number) {
	const same = (other: Program) => other.name.toLowerCase() === name.toLowerCase();
	const item = [...pins, ...INSTALLED].find(same) ?? { name, path };
	pins = [item, ...pins.filter((other) => !same(other) && !/^web:/.test(other.path))].slice(
		0,
		limit
	);
	emit("pinned-apps-changed");
}

export const limitPins = (count: number) => {
	pins = pins.slice(0, count);
};

// ── What the page has of a computer ──

export let volume = 0.6;
export let muted = false;
let brightness = 100;
let recycled = true;
let wifiOn = true;
let bluetoothOn = true;
const quick: Record<string, boolean> = {
	mic_muted: false,
	keep_awake: false,
	dark_mode: true,
	night_light: false
};

export function setVolume(level: number) {
	volume = level;
	muted = false;
	page.volume(volume, muted);
	emit("volume-change", { volume, is_muted: muted });
}

const local = (date: Date) =>
	new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** A dry-season week in La Paz, as Open-Meteo would tell it. */
function forecast() {
	const today = new Date(now());
	const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
	const at = (hours: number) => new Date(midnight.getTime() + hours * 3600000);
	const warmth = (hour: number) => 9.5 - 6.5 * Math.cos(((hour - 3) / 24) * 2 * Math.PI);
	const codes = [0, 2, 1, 61, 3, 0];
	const hours = Array.from({ length: 144 }, (_, i) => i);
	const days = codes.map((_, i) => at(i * 24));
	const hour = today.getHours() + today.getMinutes() / 60;
	const isDay = (h: number) => (h % 24 >= 6 && h % 24 < 18.6 ? 1 : 0);
	return {
		latitude: -16.5,
		longitude: -68.15,
		// The panel reads the time of the place with this: it follows the story.
		utc_offset_seconds: (now() - Date.now()) / 1000 - today.getTimezoneOffset() * 60,
		current: {
			temperature_2m: warmth(hour),
			apparent_temperature: warmth(hour) - 1,
			relative_humidity_2m: 46,
			wind_speed_10m: 11,
			weather_code: 0,
			is_day: isDay(hour)
		},
		hourly: {
			time: hours.map((h) => local(at(h))),
			temperature_2m: hours.map(warmth),
			weather_code: hours.map((h) => (h % 24 > 12 && h % 24 < 17 ? 2 : codes[Math.floor(h / 24)])),
			is_day: hours.map(isDay)
		},
		daily: {
			time: days.map((day) => local(day).slice(0, 10)),
			weather_code: codes,
			temperature_2m_max: [16, 15, 17, 12, 13, 16],
			temperature_2m_min: [3, 4, 3, 5, 4, 2],
			sunrise: days.map((day) => `${local(day).slice(0, 10)}T06:02`),
			sunset: days.map((day) => `${local(day).slice(0, 10)}T18:36`)
		}
	};
}

/** The verses of the song, in the format LRCLIB answers. */
let lyrics = "";
export const setLyrics = (lrc: string) => {
	lyrics = lrc;
};

/** The addresses Bloom asks for, answered here: this page makes no requests of its own. */
export function answer(url: string): unknown {
	// Whatever the city, it is there, with the weather of this one.
	if (url.includes("geocoding-api"))
		return {
			results: [{ name: new URL(url).searchParams.get("name"), latitude: -16.5, longitude: -68.15 }]
		};
	if (url.includes("open-meteo.com")) return forecast();
	if (url.includes("lrclib.net")) return { duration: 0, instrumental: false, syncedLyrics: lyrics };
	if (url.includes("api.github.com")) return [];
	return null;
}

const DOCUMENTS = text.files;

const file = (name: string, i: number) => ({
	name,
	path: `C:\\Users\\${text.user}\\${text.documents}\\${name}`,
	folder: text.documents,
	is_dir: !name.includes("."),
	icon: null,
	modified: Date.now() - i * 86400000
});

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** A small picture of a window, for the Dock's preview. */
const thumbnail = (title: string) => {
	const hue = [...title].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 360;
	const line = (y: number, width: number) =>
		`<rect x='26' y='${y}' width='${width}' height='9' rx='4.5' fill='#fff' opacity='.28'/>`;
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><linearGradient id='g' x2='1' y2='1'><stop stop-color='hsl(${hue} 45% 34%)'/><stop offset='1' stop-color='hsl(${(hue + 40) % 360} 50% 16%)'/></linearGradient><rect width='320' height='200' fill='url(#g)'/><rect width='320' height='24' fill='#0004'/>${line(46, 170)}${line(68, 230)}${line(90, 200)}${line(112, 120)}</svg>`
	)}`;
};

/** La Paz. Bloom's windows never keep these two, so they are here. */
const place: Record<string, string> = {
	"bloom-weather-lat": "-16.5",
	"bloom-weather-lon": "-68.15"
};

/** Asks for the weather of the hour. A forecast lasts half an hour for Bloom, so
 * it is asked for a spot some centimeters away. */
export function newWeather() {
	place["bloom-weather-lat"] = String(Number(place["bloom-weather-lat"]) - 1e-6);
	emit("weather-refresh");
}

const readSettings = () => ({
	...Object.fromEntries(
		Object.keys(localStorage)
			.filter((key) => key.startsWith("bloom-"))
			.map((key) => [key, localStorage.getItem(key)])
	),
	...place
});

/** Changes a setting as the backend does: saved, and every window told. */
export function set(key: string, value: string) {
	if (key in place) place[key] = value;
	else localStorage.setItem(key, value);
	page.setting(key, value);
	emit("settings-changed", { key, value });
}

// ── What Bloom asks the backend ──

const keyboard = () => ({
	tag: document.documentElement.lang,
	short_label: document.documentElement.lang.slice(0, 2).toUpperCase(),
	display_name: "",
	count: 1,
	ime_mode: null,
	caps_lock: false
});

let dockRect: RegionRect = { x: 0, y: 0, width: 0, height: 0 };
let dockHovered = false;

/** The windows told to stay on top, only to answer the next toggle. */
const onTop = new Set<number>();

/** A made-up path for what Bloom would have saved. */
const saved = (name: string) => `C:\\Users\\${text.user}\\${text.documents}\\${name}`;

/** Bloom's workspaces and Windows' desktops, while the page is open. */
const asWorkspace = (id: string, name: string, programs: Program[]) => ({
	id,
	name,
	created_at_ms: Date.now(),
	windows: programs.map((item, i) => ({
		exe: item.path,
		title: item.name,
		monitor_index: 0,
		x: 80 + i * 60,
		y: 60 + i * 40,
		width: 1200,
		height: 760,
		maximized: false
	}))
});
let workspaces = [asWorkspace("workspace-1", text.documents, PINNED.slice(0, 3))];
let activeDesktop = 0;
const desktops = () => ({
	// Windows does not name them until the user does.
	desktops: [0, 1, 2].map((index) => ({ id: `desktop-${index}`, index, name: "" })),
	active_index: activeDesktop
});

/** The scripts of the search, while the page is open. */
const SCRIPTS = `C:\\Users\\${text.user}\\AppData\\Roaming\\com.sehaz.bloom\\scripts`;
let scripts: Record<string, unknown>[] = [];

/** Every command brings its own arguments, checked by the program itself. */
type Args = any;

const COMMANDS: Record<string, (args: Args, from: Label) => unknown> = {
	load_settings: readSettings,
	settings_file_readable: () => true,
	save_setting: ({ key, value }) => set(key, String(value)),
	save_settings_batch: ({ entries }) => {
		for (const [key, value] of Object.entries(entries)) set(key, String(value));
	},
	get_onboarding_completed: () => true,
	user_is_here: () => true,

	set_window_region: ({ rects }, from) => page.region(from, rects),
	update_dock_rect: ({ rect }) => {
		dockRect = rect;
		page.dock(dockRect, dockHovered);
	},
	set_dock_hovered: ({ hovered }) => {
		dockHovered = hovered;
		page.dock(dockRect, dockHovered);
	},

	load_pinned_apps: () => pins.map((pin) => ({ ...asApp(pin), is_running: false })),
	save_pinned_apps: ({ apps }) => {
		pins = apps.map(({ name, path }: Program) => program(name, path));
		emit("pinned-apps-changed");
	},
	refresh_pinned_apps: ({ apps }) => apps,
	get_installed_apps: () => INSTALLED.map(asApp),
	get_active_windows: () =>
		[...new Set(open.map((window) => window.program))]
			.filter((item, i, all) => all.findIndex(({ path }) => path === item.path) === i)
			.map(asApp),
	get_window_titles: ({ hwnds }) =>
		open.filter(({ hwnd }) => hwnds.includes(hwnd)).map(({ hwnd, title }) => [hwnd, title]),
	get_tray_apps: () => [],
	get_custom_icons: () => ({}),
	get_app_icon: async ({ path, name }) => {
		const known = [...pins, ...INSTALLED].find((item) => item.path === path);
		const { tile } = await import("../flower");
		return tile(known?.name ?? name ?? path);
	},
	capture_window_thumbnail: ({ hwnd }) => {
		const window = open.find((item) => item.hwnd === hwnd);
		return window ? [thumbnail(window.program.name), false] : null;
	},
	open_app: ({ appName }) => launch(appName),
	launch_new_instance: ({ appPath, appName }) => launch(appPath, appName),
	focus_window: ({ hwnd, toggle }) => toggleWindow(hwnd, toggle),
	focus_app_windows: ({ hwnds, toggle }) => toggleWindow(hwnds[0], toggle),
	close_window: ({ hwnd }) => closeWindow(hwnd),
	close_single_window: ({ hwnd }) => closeWindow(hwnd),
	terminate_app_windows: ({ hwnds }) => hwnds.forEach(closeWindow),
	launch_app_as_admin: ({ path }) => launch(path),
	get_active_window_hwnd: frontWindow,
	toggle_desktop: toggleDesktop,
	hide_notch_for_capture: () => null,
	get_dock_extras: async () => {
		const { tile } = await import("../flower");
		return [
			{
				id: "downloads",
				kind: "folder",
				name: text.downloads,
				path: `C:\\Users\\${text.user}\\${text.downloads}`,
				icon: tile(text.downloads),
				removable: false
			},
			{
				id: "recycle-bin",
				kind: "recycle-bin",
				name: text.recycleBin,
				path: "",
				icon: tile(text.recycleBin),
				removable: false,
				full: recycled
			}
		];
	},
	get_dock_drives: () => [],
	get_monitors: () => [],
	get_window_monitor: () => null,
	empty_recycle_bin: () => {
		recycled = false;
		page.recycle();
	},
	list_folder_entries: () =>
		["Bloom-Plus-setup.exe", ...DOCUMENTS].slice(0, 6).map((name, i) => file(name, i)),
	open_dock_extra: () => openProgram(EXPLORER),
	open_settings_window: () => page.settings(),
	search_files: ({ query }) =>
		DOCUMENTS.filter((name) => plain(name).includes(plain(query))).map(file),

	get_volume_state: () => ({ volume, is_muted: muted }),
	set_volume: ({ volume: level }) => {
		volume = level;
		page.volume(volume, muted);
	},
	set_volume_muted: ({ muted: silent }) => {
		muted = silent;
		page.volume(volume, muted);
		emit("volume-change", { volume, is_muted: muted });
	},
	get_brightness: () => brightness,
	set_brightness: ({ brightness: percent }) => {
		brightness = percent;
		page.brightness(brightness);
	},
	get_audio_outputs: () => [
		{ id: "speakers", name: text.speakers, is_default: true },
		{ id: "buds", name: text.headphones, is_default: false }
	],
	get_audio_sessions: () => [],
	media_play_pause: () => page.playPause(),
	media_seek: ({ positionMs }) => page.seek(positionMs),
	media_next: () => page.seek(0),
	media_previous: () => page.seek(0),

	get_system_accent_color: () => "#7d6bff",
	get_wallpaper_color: () => "#a45cf0",
	get_wifi_status: () => ({
		enabled: wifiOn,
		connected: wifiOn,
		ssid: wifiOn ? text.wifiHome : null
	}),
	set_wifi_state: ({ enabled }) => {
		wifiOn = enabled;
	},
	wifi_list_networks: () => ({
		location_denied: false,
		networks: [
			{ ssid: text.wifiHome, signal: 92, security: "wpa2", connected: true, saved: true },
			{ ssid: text.wifiNeighbors, signal: 48, security: "wpa2", connected: false, saved: false },
			{ ssid: text.wifiSquare, signal: 30, security: "open", connected: false, saved: false }
		]
	}),
	get_bluetooth_state: () => bluetoothOn,
	set_bluetooth_state: ({ enabled }) => {
		bluetoothOn = enabled;
	},
	bluetooth_list_devices: () => [
		{
			id: "buds",
			name: text.headphones,
			kind: "audio",
			form: "stem-buds",
			connected: true,
			battery: 74,
			can_connect: true
		},
		{
			id: "mouse",
			name: text.mouse,
			kind: "mouse",
			form: null,
			connected: true,
			battery: 61,
			can_connect: false
		}
	],
	usb_list_devices: () => [],
	jack_list_devices: () => [],
	get_battery_details: () => ({
		present: true,
		has_battery: true,
		percent: 86,
		plugged_in: false,
		charging: false,
		seconds_left: 17400,
		seconds_to_full: null,
		health_percent: 96,
		power_mode: "Balanced"
	}),
	recent_events: () => [],
	get_battery_saver_state: () => false,
	get_quick_state: () => quick,
	get_privacy_use: () => ({ mic: [], camera: [] }),
	get_cpu_usage: () => 6 + Math.round(Math.random() * 5),
	get_ram_usage: () => 38,
	get_disk_space: () => 412,
	get_network_speed: () => [18000, 420000],
	get_system_snapshot: () => ({
		cpu_percent: Math.round(6 + Math.random() * 6),
		cpu_cores: 8,
		memory_used_bytes: 6.1e9,
		memory_total_bytes: 16e9,
		disk_free_bytes: 412e9,
		disk_total_bytes: 512e9,
		net_down_bps: 3.4e6,
		net_up_bps: 2.1e5,
		gpu_percent: 9
	}),
	check_for_updates: () => ({ available: false }),

	// Windows' own formats, chosen so the page looks as it always has.
	get_system_locale_defaults: () => ({
		locale_tag: document.documentElement.lang,
		use_24h: false,
		first_day_of_week: 0,
		temp_unit: "c",
		wind_unit: "kmh"
	}),
	get_jump_list: ({ exePath }) => ({
		recent:
			exePath === NOTEPAD.path || exePath === CODE.path
				? DOCUMENTS.filter((name) => name.includes("."))
						.slice(0, 3)
						.map((name, i) => ({
							title: name,
							path: exePath,
							args: file(name, i).path,
							working_dir: "",
							icon_path: null,
							category: "recent"
						}))
				: [],
		frequent: [],
		tasks: []
	}),
	launch_jump_list_item: ({ path }) => launch(path),
	get_keyboard_layout: keyboard,
	cycle_keyboard_layout: keyboard,
	get_network_status: () => ({ kind: "wifi", internet: true, name: text.wifiHome }),
	get_battery_saver_active: () => false,
	set_hide_from_capture: () => null,
	// Refused, so the Dock keeps its still picture.
	register_live_thumbnail: () => {
		throw new Error("no live thumbnails on a web page");
	},
	update_live_thumbnail: () => null,
	unregister_live_thumbnail: () => null,
	clear_live_thumbnails: () => null,
	fetch_weather_met_norway: () => {
		throw new Error("the page's weather never fails");
	},
	export_full_backup: () => null,
	inspect_full_backup: () => null,
	apply_full_backup: () => null,
	load_clipboard_history: () => [],
	save_clipboard_history: () => null,
	agent_alert_status: () => ({
		error: null,
		integrations: ["claude", "codex", "opencode"].map((agent) => ({
			agent,
			installed: false,
			needs_update: false,
			verified_at: null,
			path: `C:\\Users\\${text.user}\\.${agent}`
		}))
	}),
	agent_alerts_quiet: () => false,
	dock_pins_for_dropped: () => [],
	shelf_prune: ({ paths }) => paths,
	shelf_thumbnail: () => ({ thumb: null, text: null, folder: false }),

	// A simple laptop: its own screen, one microphone, no external monitor.
	get_brightness_capabilities: () => ({ has_internal: true, monitors: [] }),
	set_monitor_brightness: () => null,
	set_monitor_contrast: () => null,
	set_monitor_input: () => null,
	get_audio_meters: () => [],
	set_app_muted: () => null,
	list_audio_inputs: () => [
		{ id: "mic", name: "Microphone", is_default: true, volume: 0.8, muted: quick.mic_muted }
	],
	set_mic_volume: () => null,
	set_app_audio_output: () => false,

	// Windows and processes: nothing to see on the page.
	snap_window: () => null,
	toggle_always_on_top: ({ hwnd }) => {
		if (onTop.delete(hwnd)) return false;
		onTop.add(hwnd);
		return true;
	},
	set_window_opacity: () => null,
	get_top_processes: ({ limit }) =>
		(
			[
				[CHROME, "chrome.exe", 7.4, 912],
				[CODE, "Code.exe", 3.1, 640],
				[SPOTIFY, "Spotify.exe", 1.8, 285],
				[WHATSAPP, "WhatsApp.exe", 0.6, 198],
				[EXPLORER, "explorer.exe", 0.4, 156]
			] as const
		)
			.map(([{ name }, exe, cpu_percent, memory_mb], i) => ({
				pid: 4100 + i * 312,
				name,
				exe,
				cpu_percent,
				memory_mb,
				critical: exe === "explorer.exe"
			}))
			.slice(0, limit ?? 5),
	kill_process_tree: () => null,

	// The Shelf, the captures and the voice notes: nothing is really written.
	shelf_zip_files: ({ paths }) => `${paths[0]}.zip`,
	shelf_convert_image: ({ path, format }) => `${path.replace(/\.[^.\\]*$/, "")}-copy.${format}`,
	shelf_file_hash: () => "a45cf0".padEnd(64, "0"),
	shelf_file_base64: () => "",
	share_shelf_files: () => null,
	quick_look_file: ({ path }) => ({
		kind: "unsupported",
		name: path.split("\\").pop(),
		size_bytes: 24576
	}),
	open_pinned_capture: () => "pin-1",
	save_annotated_capture: () => saved("capture.png"),
	save_voice_memo: ({ ext }) => saved(`memo.${ext}`),
	capture_pixel_grid: ({ radius }) => {
		const size = Math.min(radius ?? 7, 32) * 2 + 1;
		return {
			hex: "#a45cf0",
			r: 164,
			g: 92,
			b: 240,
			size,
			pixels: Array.from({ length: size * size }, () => [164, 92, 240, 255]).flat()
		};
	},

	// Calendar, notifications, clipboard and looks: empty or unavailable here.
	get_browser_bookmarks: () => [],
	set_ics_calendar_urls: () => null,
	get_ics_calendar_urls: () => [],
	get_calendar_events: () => [],
	refresh_calendar_ics: () => 0,
	set_app_notifications_enabled: () => false,
	save_clipboard_rich_history: () => null,
	load_clipboard_rich_history: () => [],
	get_wallpaper_palette: () => ({
		dominant: "#a45cf0",
		surface: "#1d1230",
		accent: "#a45cf0",
		colors: ["#a45cf0", "#7d6bff", "#d17bf0"]
	}),
	apply_window_backdrop: () => false,
	preview_icon_pack: () => [],
	apply_icon_pack: () => 0,
	restore_icon_pack_backup: () => 0,
	copy_clipboard_image: () => null,
	// Pictures are already data: here.
	asset_data_url: ({ url }) => url,
	hold_profile: () => null,
	set_audio_input: () => null,

	// The Dock's workspaces, desktops and the window that flies to its icon.
	list_workspaces: () => workspaces,
	capture_workspace: ({ name }) => {
		const programs = [...new Set(open.map((window) => window.program))];
		const saved = asWorkspace(`workspace-${Date.now()}`, name, programs);
		workspaces = [saved, ...workspaces];
		return saved;
	},
	launch_workspace: ({ id }) => {
		const windows = workspaces.find((workspace) => workspace.id === id)?.windows ?? [];
		for (const { exe, title } of windows) launch(exe, title);
		return { launched: windows.length, positioned: windows.length, missing: [] };
	},
	delete_workspace: ({ id }) => {
		workspaces = workspaces.filter((workspace) => workspace.id !== id);
	},
	get_virtual_desktops: desktops,
	switch_virtual_desktop: ({ index }) => {
		activeDesktop = index;
		emit("virtual-desktops-changed", desktops());
	},
	// The page draws its windows, so there is no picture of them to fly.
	minimize_window_with_capture: ({ hwnd }) => {
		minimizeWindow(hwnd);
		return { image_url: "", x: 0, y: 0, width: 0, height: 0 };
	},

	// What is going on, Everything, the local API and the scripts: nothing runs on a page.
	get_live_activities: () => [],
	respond_live_activity_action: () => null,
	is_everything_available: () => true,
	search_everything: ({ query, limit }) =>
		DOCUMENTS.filter((name) => plain(name).includes(plain(query)))
			.map((name, i) => file(name, i))
			.map(({ name, path, is_dir }) => ({ name, path, is_dir }))
			.slice(0, limit ?? 20),
	get_open_api_info: () => ({
		enabled: localStorage.getItem("bloom-open-api-enabled") === "true",
		port: 47820,
		token_path: `C:\\Users\\${text.user}\\AppData\\Roaming\\com.sehaz.bloom\\api.json`
	}),
	rotate_open_api_token: () => "0".repeat(32),
	list_script_commands: () => scripts,
	run_script_command: ({ id }) => {
		const known = scripts.some((script) => script.id === id);
		return { ok: known, stdout: "", stderr: "", exit_code: known ? 0 : 1 };
	},
	install_script_command: ({ filename }) => {
		const [, title, kind] = /^(.+)\.(ps1|py|js|bat)$/.exec(filename) ?? [];
		if (!kind) throw new Error(`not a script: ${filename}`);
		const added = { id: filename, title, keywords: [], mode: "silent", filename, kind };
		scripts = [...scripts.filter((script) => script.id !== filename), added];
		return `${SCRIPTS}\\${filename}`;
	},
	open_scripts_folder: () => openProgram(EXPLORER),

	// The widgets on the desktop have a window of their own, which the page does not show.
	open_desktop_widgets: () => null,
	close_desktop_widgets: () => null,
	sync_desktop_widgets: () => null,
	is_tablet_mode: () => false,

	"plugin:opener|open_url": ({ url }) => page.open(url),
	"plugin:clipboard-manager|write_text": ({ text }) => {
		void navigator.clipboard?.writeText(text).catch(() => {});
		emit("clipboard-changed", { text });
	},
	"plugin:autostart|is_enabled": () => true,
	"plugin:app|version": () => __BLOOM_VERSION__,
	"plugin:window|scale_factor": () => devicePixelRatio,
	"plugin:window|is_visible": () => true
};

/** The switches of the control center that Bloom keeps itself. */
for (const [command, key] of [
	["set_mic_muted", "mic_muted"],
	["set_keep_awake", "keep_awake"],
	["set_dark_mode", "dark_mode"],
	["set_night_light", "night_light"]
])
	COMMANDS[command] = (args: Record<string, boolean>) => {
		quick[key] = Object.values(args)[0];
	};

/** What bridge.ts finds in the page around it. */
export const host = {
	join(label: Label, guest: Guest) {
		guests.set(label, guest);
	},
	call: (label: Label, command: string, args: Args): unknown =>
		COMMANDS[command]?.(args ?? {}, label) ?? null,
	emit,
	now,
	answer,
	ready: (label: Label) => page.ready(label)
};

export type Host = typeof host;
