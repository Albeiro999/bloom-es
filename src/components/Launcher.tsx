import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useIsPresent } from "framer-motion";
import {
	AppWindow,
	CalendarDays,
	ClipboardPaste,
	Copy,
	CornerDownLeft,
	Ellipsis,
	FolderOpen,
	Globe,
	Languages,
	PanelTop,
	PencilLine,
	QrCode,
	RefreshCw,
	Search,
	Shield,
	Smile,
	SquarePlus,
	SquareTerminal,
	TextQuote,
	Trash2,
	X,
	type LucideIcon
} from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent
} from "react";
import { parseHistory, type ClipEntry } from "../clipboardHistory";
import type { AppInfo, TrayApp } from "../dockApps";
import { parseIconStyle, parseIconTone } from "../dockIconStyle";
import { useFlag } from "../hooks/useFlag";
import { t, useTranslation } from "../i18n";
import { startScreenshot } from "../screenshot";
import { AnswerCard } from "../search/AnswerCard";
import {
	convertCurrency,
	downloadRates,
	isStale,
	ONLINE_KEY,
	savedRates
} from "../search/currency";
import {
	addRecent,
	emojiQuery,
	loadEmoji,
	parseTone,
	readRecent,
	RECENT_KEY,
	TONE_KEY,
	type Emoji
} from "../search/emoji";
import { ACTION_ICONS, PAGE_ICONS } from "../search/icons";
import { FLOWERS_KEY, parseFlowers } from "../bloomIcons/flowers";
import { hashedText, sha256 } from "../search/proCalc";
import { ProgramIcon, type IconLook } from "../search/ProgramIcon";
import { joinPrograms, pinnedPrograms } from "../search/programs";
import { remember, type Range, type SearchHistory } from "../search/rank";
import {
	actionRows,
	buildRows,
	everythingFile,
	outputRow,
	PROCESS_QUERY,
	recentPrograms,
	SNAP_QUERY,
	suggestions,
	type Action,
	type Bookmark,
	type EverythingHit,
	type FileHit,
	type Row,
	type SearchData,
	type TopProcess
} from "../search/results";
import {
	outcomeOf,
	SCRIPTS_KEY,
	type ScriptCommand,
	type ScriptRunResult
} from "../search/scripts";
import {
	dropSnippet,
	fillSnippet,
	needsClipboard,
	parseSnippets,
	putSnippet,
	SNIPPET_MAX,
	SNIPPETS_KEY,
	type Snippet
} from "../search/snippets";
import {
	ACTION_IDS,
	ACTION_WORDS,
	CLOSES_ALL,
	isSearchUrl,
	PANEL_IDS,
	PANELS,
	SETTINGS_PAGES,
	type ActionId,
	type PanelId
} from "../search/sources";
import { readTranslator, translate } from "../search/translate";
import { parseShortcuts, SHORTCUTS_KEY } from "../search/webShortcuts";
import { ShelfTypeIcon } from "./ShelfTypeIcon";
import "./Launcher.css";

export interface LauncherProps {
	/** Closes Bloom Search; `restore` gives the keyboard back to the previous window. */
	onClose: (restore: boolean) => void;
	/** Height its content needs, in CSS px, whenever it changes (56 to 400). */
	onHeightChange: (height: number) => void;
	onStartTimer: (seconds: number) => void;
	/** Shows the text as a QR code; whoever does it changes the panel. */
	onShowQr: (text: string) => void;
	onAddReminder: (text: string, at: number, every?: string) => void;
	/** Opens a panel of the Island, after `onClose`. Without it, the window gets a
	 * cancelable "bloom-open-panel" event: whoever takes it cancels it, closes the
	 * search and opens the panel. */
	onOpenPanel?: (panel: PanelId) => void;
	/** The clipboard history as the Island has it. Without it, only the one saved in
	 * the local storage is known. */
	clipboard?: ClipEntry[];
}

// Sizes shared with Launcher.css. The height comes from them, not from
// measuring, so the notch starts to move in the same frame as the list.
const FIELD = 56;
const PAD = 8;
const ROW = 44;
/** The answer card with its gap below, over the height of a row. */
const CARD_EXTRA = 50;
/** What fades at the ends of a list that scrolls. */
const EDGE = 26;
const TRIES = 48;
const TILES = 112;
const MAX_HEIGHT = 400;

const HISTORY_KEY = "bloom-search-history";
const FILE_LIMIT = 12;
/** A key every 40 ms is somebody still typing. */
const FILE_DELAY_MS = 40;
/** How long "Copied" and "Saved" stay before it closes. */
const DONE_MS = 650;
const PROCESS_LIMIT = 40;
const PROCESS_MS = 2000;

interface Programs {
	all: AppInfo[];
	pinned: AppInfo[];
}

interface QuickState {
	mic_muted: boolean | null;
	keep_awake: boolean;
	dark_mode: boolean;
}

// What the last opening knew, so the next one is complete from its first frame.
let installed: AppInfo[] = [];
let known: Programs | null = null;
let customIcons: Record<string, string> = {};

const list = <T,>(command: string, args?: Record<string, unknown>) =>
	invoke<T[]>(command, args).catch((e): T[] => {
		console.error(`${command} failed:`, e);
		return [];
	});

/** Shows the programs as they are known; resolves once the open windows are. */
async function loadPrograms(show: (programs: Programs) => void): Promise<Programs> {
	const scan = list<AppInfo>("get_installed_apps").then((apps) => {
		if (apps.length) installed = apps;
	});
	const [windows, tray, pins] = await Promise.all([
		list<AppInfo>("get_active_windows"),
		list<TrayApp>("get_tray_apps"),
		list<AppInfo>("load_pinned_apps")
	]);
	const join = () => {
		const all = joinPrograms(installed.length ? installed : pins, windows, tray);
		known = { all, pinned: pinnedPrograms(pins, all) };
		show(known);
		return known;
	};
	// The scan takes seconds right after Windows starts: the Dock's programs go first.
	void scan.then(join);
	return join();
}

/** Learns the programs ahead, so the first opening already finds them all. */
export const warmLauncher = () => void loadPrograms(() => {});

function readHistory(): SearchHistory {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "{}");
		return saved && typeof saved === "object" ? (saved as SearchHistory) : {};
	} catch {
		return {};
	}
}

/** Kept in settings.json too, or the next start would take it out of here. */
function saveSetting(key: string, value: string) {
	localStorage.setItem(key, value);
	invoke("save_setting", { key, value }).catch((e) => console.error(`${key} not saved:`, e));
}

function savedClips(): ClipEntry[] {
	return localStorage.getItem("bloom-clipboard-persist") === "true"
		? parseHistory(localStorage.getItem("bloom-clipboard-history"))
		: [];
}

/** Same rules as a click on the Dock, except that it never minimizes. */
async function openProgram(app: AppInfo) {
	if (app.is_background && app.tray_ids) {
		for (const trayId of app.tray_ids) {
			try {
				return await invoke("activate_tray_icon", { trayId });
			} catch {
				// Another of its icons, or opening it again, brings it up.
			}
		}
	} else if (app.all_hwnds && app.all_hwnds.length > 1) {
		const hwnds = app.all_hwnds.map(([hwnd]) => hwnd);
		return invoke("focus_app_windows", { hwnds, toggle: false });
	} else if (app.hwnd) {
		return invoke("focus_window", { hwnd: app.hwnd, toggle: false });
	}
	return invoke("open_app", { appName: app.path });
}

/** With Everything (B-81) when it is wanted, there and finds something; if not, with
 * Bloom's own index. */
async function findFiles(query: string, everything: boolean): Promise<FileHit[]> {
	const args = { query, limit: FILE_LIMIT };
	const found = everything ? await list<EverythingHit>("search_everything", args) : [];
	return found.length ? found.map(everythingFile) : list<FileHit>("search_files", args);
}

const BADGE: CSSProperties = {
	marginRight: 6,
	padding: "0 5px",
	borderRadius: 5,
	background: "color-mix(in srgb, var(--bloom-text, white) 14%, transparent)",
	color: "var(--bloom-text, white)",
	fontWeight: 600
};

/** The title with the letters that match lit up. */
function Title({ text, ranges }: { text: string; ranges: Range[] }) {
	const parts = ranges.map(([start, end], i) => (
		<span key={start}>
			{text.slice(i ? ranges[i - 1][1] : 0, start)}
			<mark>{text.slice(start, end)}</mark>
		</span>
	));
	return (
		<>
			{parts}
			{text.slice(ranges.length ? ranges[ranges.length - 1][1] : 0)}
		</>
	);
}

const KIND_ICONS: Partial<Record<Action["kind"], LucideIcon>> = {
	newWindow: SquarePlus,
	admin: Shield,
	closeWindow: X,
	end: X,
	reveal: FolderOpen,
	copy: Copy,
	paste: ClipboardPaste,
	panel: PanelTop,
	snippet: TextQuote,
	saveSnippet: TextQuote,
	dropSnippet: Trash2,
	fill: PencilLine,
	kill: X,
	snap: AppWindow,
	none: AppWindow,
	qr: QrCode,
	rates: RefreshCw,
	script: SquareTerminal,
	translate: Languages,
	window: AppWindow
};
const PANEL_ICONS: Partial<Record<PanelId, LucideIcon>> = { calendar: CalendarDays };

function RowIcon({ row, look }: { row: Row; look: IconLook }) {
	const { action } = row;
	if (row.glyph) return <span className="launcher-glyph is-emoji">{row.glyph}</span>;
	if (action.kind === "program" || action.kind === "window" || action.kind === "choose") {
		return <ProgramIcon app={action.app} look={look} />;
	}
	const Icon =
		action.kind === "command"
			? ACTION_ICONS[action.id]
			: action.kind === "page"
				? PAGE_ICONS[action.id]
				: action.kind === "paste" && action.emoji
					? Smile
					: (action.kind === "panel" && PANEL_ICONS[action.id]) || KIND_ICONS[action.kind] || Globe;
	return (
		<span className="launcher-glyph">
			{action.kind === "file" ? (
				<ShelfTypeIcon name={row.title} folder={action.folder} size={16} />
			) : (
				<Icon size={15} strokeWidth={2} />
			)}
		</span>
	);
}

export function Launcher(props: LauncherProps) {
	const { locale } = useTranslation();
	const latest = useRef(props);
	latest.current = props;
	/** False while it fades out; opening it again then brings this same one back. */
	const present = useIsPresent();
	const [text, setText] = useState("");
	const [programs, setPrograms] = useState(known);
	const [found, setFound] = useState<{ query: string; files: FileHit[] }>({ query: "", files: [] });
	const [quick, setQuick] = useState<QuickState | null>(null);
	/** Null: the first row, whatever it is. */
	const [chosen, setChosen] = useState<string | null>(null);
	/** The result whose actions are shown instead of the list. */
	const [opened, setOpened] = useState<string | null>(null);
	const [emoji, setEmoji] = useState<Emoji[]>();
	const [digest, setDigest] = useState<{ text: string; hex: string }>();
	const [rates, setRates] = useState(savedRates);
	const [snippets, setSnippets] = useState<Snippet[]>([]);
	const [translator, setTranslator] = useState<SearchData["translator"]>(null);
	const [translation, setTranslation] = useState<SearchData["translation"]>();
	/** What the last script wrote, instead of the list until something else is typed. */
	const [output, setOutput] = useState<{ script: ScriptCommand; text: string }>();
	const [saved, setSaved] = useState<{ clips: ClipEntry[]; recentEmoji: string[] }>({
		clips: [],
		recentEmoji: []
	});
	const [ctrl, setCtrl] = useState(false);
	const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);
	const [history] = useState(readHistory);
	const [settings] = useState(() => ({
		files: localStorage.getItem("bloom-search-files") !== "false",
		engine:
			[localStorage.getItem("bloom-search-url") ?? ""].find(isSearchUrl) ??
			localStorage.getItem("bloom-search-engine") ??
			"google",
		hour12: localStorage.getItem("bloom-time-format-24h") !== "true",
		focusMode: localStorage.getItem("bloom-focus-mode") === "true",
		shortcuts: parseShortcuts(localStorage.getItem(SHORTCUTS_KEY)),
		tone: parseTone(localStorage.getItem(TONE_KEY)),
		clipboard: localStorage.getItem("bloom-notch-clipboard-enabled") === "true",
		panels: PANEL_IDS.filter((id) => {
			const { key, on } = PANELS[id];
			return key === null || (localStorage.getItem(key) ?? String(on)) === "true";
		})
	}));
	const [look, setLook] = useState<IconLook>(() => ({
		style: parseIconStyle(localStorage.getItem("bloom-dock-icon-style")),
		tone: parseIconTone(localStorage.getItem("bloom-dock-icon-tone")),
		custom: customIcons,
		flowers: parseFlowers(localStorage.getItem(FLOWERS_KEY))
	}));
	const [reads, setReads] = useState(0);
	const field = useRef<HTMLInputElement>(null);
	const box = useRef<HTMLDivElement>(null);
	const fresh = useRef<Promise<Programs> | null>(null);
	const closed = useRef(false);
	/** Something was opened or saved: a second Enter must not do it again. */
	const done = useRef(false);
	const closing = useRef(0);
	/** Goes up each time it opens and with what is typed: an answer that was asked for before
	 * that has nowhere to be shown. */
	const turn = useRef(0);

	const close = useRef((restore: boolean) => {
		if (closed.current) return;
		closed.current = true;
		latest.current.onClose(restore);
	}).current;

	useLayoutEffect(() => {
		if (present) field.current?.focus();
	}, [present]);

	useEffect(() => {
		if (!present) return;
		closed.current = false;
		done.current = false;
		turn.current++;
		setText("");
		setChosen(null);
		setOpened(null);
		setNotice(null);
		setOutput(undefined);
		setTranslator(readTranslator((key) => localStorage.getItem(key)));
		setSnippets(parseSnippets(localStorage.getItem(SNIPPETS_KEY)));
		setSaved({ clips: savedClips(), recentEmoji: readRecent() });
		const load = () => {
			fresh.current = loadPrograms(setPrograms);
		};
		load();
		invoke<QuickState>("get_quick_state").then(setQuick).catch(console.error);
		invoke<Record<string, string>>("get_custom_icons")
			.then((custom) => {
				customIcons = custom;
				setLook((now) => ({ ...now, custom }));
			})
			.catch(console.error);
		const scanned = listen("installed-apps-updated", load);
		// The first search is answered before every folder has been read.
		const read = listen("search-files-ready", () => setReads((count) => count + 1));
		// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
		// typing, so the window is focused too. The field is already waiting (see
		// below): the first keys are not lost while Windows answers.
		void getCurrentWebviewWindow().setFocus().catch(console.error);
		// Another window took over: the keyboard is already where the user wants it.
		const lost = () => close(false);
		window.addEventListener("blur", lost);
		return () => {
			window.removeEventListener("blur", lost);
			void scanned.then((stop) => stop());
			void read.then((stop) => stop());
			window.clearTimeout(closing.current);
		};
	}, [present, close]);

	const bookmarksOn = useFlag("bloom-search-bookmarks");
	const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
	useEffect(() => {
		if (!present || !bookmarksOn) return;
		let current = true;
		void list<Bookmark>("get_browser_bookmarks").then((all) => current && setBookmarks(all));
		return () => {
			current = false;
		};
	}, [present, bookmarksOn]);

	const scriptsOn = useFlag(SCRIPTS_KEY);
	const [scripts, setScripts] = useState<ScriptCommand[]>([]);
	useEffect(() => {
		if (!present || !scriptsOn) return;
		let current = true;
		void list<ScriptCommand>("list_script_commands").then((all) => current && setScripts(all));
		return () => {
			current = false;
		};
	}, [present, scriptsOn]);

	const everything = useFlag("bloom-search-everything");
	const query = text.trim();
	const killing = PROCESS_QUERY.test(query);
	const [processes, setProcesses] = useState<TopProcess[]>();
	const reloadProcesses = useRef(() => {});
	useEffect(() => {
		if (!killing || !present) return;
		let current = true;
		let busy = false;
		let again = false;
		let timer = 0;
		const load = async () => {
			window.clearTimeout(timer);
			// One request at a time: a sample takes a while.
			if (busy) {
				again = true;
				return;
			}
			busy = true;
			const top = await list<TopProcess>("get_top_processes", { limit: PROCESS_LIMIT });
			busy = false;
			if (!current) return;
			setProcesses(top);
			if (again) {
				again = false;
				void load();
			} else timer = window.setTimeout(load, PROCESS_MS);
		};
		reloadProcesses.current = () => void load();
		void load();
		return () => {
			current = false;
			window.clearTimeout(timer);
			setProcesses(undefined);
		};
	}, [killing, present]);
	const wantsEmoji = emojiQuery(query) !== null;
	const hashed = hashedText(query);
	const wantsFiles =
		settings.files && query.length > 1 && !wantsEmoji && !killing && !SNAP_QUERY.test(query);
	const waitingFiles = wantsFiles && found.query !== query;
	/** What is asked for is still being made: Enter must not search for it instead. */
	const waiting =
		waitingFiles || (wantsEmoji && !emoji) || (hashed !== null && digest?.text !== hashed);
	useEffect(() => {
		if (!wantsFiles || !present) return;
		let current = true;
		const timer = window.setTimeout(async () => {
			const files = await findFiles(query, everything);
			if (current) setFound({ query, files });
		}, FILE_DELAY_MS);
		return () => {
			current = false;
			window.clearTimeout(timer);
		};
	}, [query, wantsFiles, present, reads, everything]);

	useEffect(() => {
		if (!wantsEmoji || emoji) return;
		loadEmoji()
			.then(setEmoji)
			.catch((e) => {
				console.error("Emoji not loaded:", e);
				setEmoji([]);
			});
	}, [wantsEmoji, emoji]);

	useEffect(() => {
		if (hashed === null) return;
		let current = true;
		sha256(hashed)
			.then((hex) => current && setDigest({ text: hashed, hex }))
			.catch(console.error);
		return () => {
			current = false;
		};
	}, [hashed]);

	// Once a day at most, only when an exchange is asked for and the user turned it on.
	const wantsRates = present && isStale(rates) && convertCurrency(query, rates) !== null;
	useEffect(() => {
		if (wantsRates && localStorage.getItem(ONLINE_KEY) === "true")
			downloadRates().then(setRates).catch(console.error);
	}, [wantsRates]);

	const things = useMemo(() => {
		/** What each switch is set to now; one that is not known cannot be offered. */
		const states: Partial<Record<ActionId, boolean | null>> = {
			darkMode: quick?.dark_mode ?? null,
			microphone: quick?.mic_muted ?? null,
			keepAwake: quick?.keep_awake ?? null,
			focusMode: settings.focusMode
		};
		return {
			// Numbers and dates as in the user's country ("es" alone writes 0,5; Mexico, 0.5).
			locale: navigator.languages.find((language) => language.startsWith(locale)) ?? locale,
			actions: ACTION_IDS.filter((id) => states[id] !== null).map((id) => ({
				id,
				label: t(`notch.search.actions.${id}.${states[id] ? "off" : "label"}`),
				detail: t(`notch.search.actions.${id}.detail`),
				words: ACTION_WORDS[id]
			})),
			pages: SETTINGS_PAGES.map(({ id, page, words }) => ({
				id,
				uri: `ms-settings:${page}`,
				label: t(`notch.search.pages.${id}`),
				detail: t("notch.search.windowsSettings"),
				words
			})),
			panels: settings.panels.map((id) => ({
				id,
				label: t(`searchPro.panel.${id}`),
				detail: t("searchPro.panelOf"),
				words: PANELS[id].words
			}))
		};
	}, [locale, quick, settings]);

	const { clipboard } = props;
	const results = useMemo(() => {
		const data: SearchData = {
			...settings,
			...things,
			query,
			now: Date.now(),
			history,
			programs: programs?.all ?? [],
			pinned: programs?.pinned ?? [],
			files: wantsFiles ? found.files : [],
			snippets,
			clips: settings.clipboard ? (clipboard ?? saved.clips) : [],
			emoji,
			recentEmoji: saved.recentEmoji,
			rates,
			digest,
			processes,
			bookmarks: bookmarksOn ? bookmarks : [],
			scripts: scriptsOn ? scripts : [],
			translator,
			translation
		};
		return query ? buildRows(data) : [...recentPrograms(data), ...suggestions()];
	}, [
		query,
		things,
		programs,
		found,
		wantsFiles,
		history,
		settings,
		snippets,
		clipboard,
		saved,
		emoji,
		rates,
		digest,
		processes,
		bookmarks,
		bookmarksOn,
		scripts,
		scriptsOn,
		translator,
		translation
	]);
	const owner = results.find((row) => row.id === opened && row.actions?.length);
	const rows = useMemo(
		() => (owner ? actionRows(owner) : output ? [outputRow(output.script, output.text)] : results),
		[owner, output, results]
	);
	/** Rows one below the other, and not the programs shown before typing. */
	const listed = query !== "" || !!owner;

	const selected = Math.max(
		0,
		rows.findIndex((row) => row.id === chosen)
	);
	const current = rows[selected];
	const tiles = rows.length - 3;

	// A program installed since the last scan is not found until the next one.
	const unknown =
		present && query.length > 2 && !wantsEmoji && !waiting && !results.some((row) => row.strong);
	useEffect(() => {
		if (unknown) invoke("refresh_installed_apps").catch(console.error);
	}, [unknown]);

	const extra = rows[0].verb ? CARD_EXTRA : 0;
	const height = listed
		? Math.min(MAX_HEIGHT, FIELD + extra + rows.length * ROW + PAD)
		: FIELD + TRIES + (tiles || !programs ? TILES : 0);
	const shown = useRef(0);
	useLayoutEffect(() => {
		if (!present) return;
		const report = () => {
			shown.current = height;
			latest.current.onHeightChange(height);
		};
		// Files come back a moment after each key: shrinking waits for them, so
		// the notch does not go up and down.
		if (height >= shown.current || !waitingFiles) return report();
		const timer = window.setTimeout(report, 150);
		return () => window.clearTimeout(timer);
	}, [height, waitingFiles, present]);

	const enterWaits = useRef(false);
	const write = (value: string) => {
		turn.current++;
		enterWaits.current = false;
		setText(value);
		setChosen(null);
		setOpened(null);
		setNotice(null);
		setOutput(undefined);
		box.current?.scrollTo(0, 0);
	};

	const showActions = (row: Row) => {
		enterWaits.current = false;
		setOpened(row.id);
		setChosen(null);
		setNotice(null);
		box.current?.scrollTo(0, 0);
	};
	const hideActions = () => {
		setChosen(opened);
		setOpened(null);
		setNotice(null);
	};

	/** Moves with the keyboard, and keeps the row in sight. */
	const go = (index: number) => {
		setChosen(rows[index].id);
		const el = box.current;
		if (!el) return;
		const top = index ? extra + index * ROW : 0;
		const bottom = extra + (index + 1) * ROW - (height - FIELD);
		el.scrollTop = Math.max(Math.min(el.scrollTop, top - EDGE), bottom + EDGE);
	};

	// The processes change place as they are read: the selection stays on its own,
	// never on whatever took that position.
	useLayoutEffect(() => {
		if (killing && current.id.startsWith("proc:") && chosen !== current.id) setChosen(current.id);
	}, [killing, current.id, chosen]);
	// Kept in sight when a new reading moves it, not on every one: the wheel is free.
	const wasAt = useRef(0);
	useLayoutEffect(() => {
		if (killing && processes && selected !== wasAt.current) go(selected);
	}, [processes]);
	useLayoutEffect(() => {
		wasAt.current = selected;
	});

	const command = (id: ActionId) => {
		const call = (name: string, args?: Record<string, unknown>) =>
			invoke(name, args).catch((e) => console.error(`${name} failed:`, e));
		if (id === "bloomSettings") {
			close(false);
			void call("open_settings_window");
			return;
		}
		if (id === "emptyBin") {
			// Windows asks first, over the notch, which keeps the keyboard until then.
			close(false);
			void call("empty_recycle_bin").then(() =>
				call("search_focus", { active: false, restore: true })
			);
			return;
		}
		close(true);
		if (id === "lock") void call("lock_windows");
		else if (id === "sleep" || CLOSES_ALL.includes(id)) void call("power_action", { action: id });
		// Once it has folded, so the notch is not in the picture.
		else if (id === "screenshot") void startScreenshot();
		else if (id === "darkMode") void call("set_windows_dark_mode", { dark: !quick?.dark_mode });
		else if (id === "microphone") void call("set_mic_muted", { muted: !quick?.mic_muted });
		else if (id === "keepAwake") void call("set_keep_awake", { on: !quick?.keep_awake });
		else {
			const value = String(!settings.focusMode);
			localStorage.setItem("bloom-focus-mode", value);
			void call("save_setting", { key: "bloom-focus-mode", value });
		}
	};

	const askedAt = useRef(0);
	const run = (row: Row, other = false) => {
		if (closed.current || done.current) return;
		const action: Action = (other && row.secondary) || row.action;
		// A held key or a double press is not a second answer.
		if (row.danger || (action.kind === "command" && CLOSES_ALL.includes(action.id))) {
			if (notice?.id !== row.id) {
				askedAt.current = performance.now();
				setNotice({ id: row.id, text: t("notch.search.confirm") });
				return;
			}
			if (performance.now() - askedAt.current < 500) return;
		}
		const { id } = owner ?? row;
		if (/^(?:app|action|page|panel|file|script):/.test(id) && !row.danger) {
			localStorage.setItem(HISTORY_KEY, JSON.stringify(remember(readHistory(), id)));
		}
		const say = (word: string) => {
			done.current = true;
			setNotice({ id: row.id, text: word });
			closing.current = window.setTimeout(() => close(true), DONE_MS);
		};
		// The new window takes the keyboard by itself. A wrong path fails at once,
		// and says so here; a slow program does not hold the search open.
		const leave = async (opening: Promise<unknown>) => {
			done.current = true;
			closing.current = window.setTimeout(() => close(false), 200);
			try {
				await opening;
				close(false);
			} catch (e) {
				console.error(`Could not open ${row.title}:`, e);
				window.clearTimeout(closing.current);
				done.current = false;
				setNotice({ id: row.id, text: t("notch.search.failed") });
			}
		};
		const failed = (e: unknown) => {
			console.error(`${row.title} failed:`, e);
			setNotice({ id: row.id, text: t("searchPro.failed") });
		};
		/** The keyboard goes back first, and the text to the window that has it. When
		 * there is none it stays copied. `back`: how far from the end the caret goes. */
		const paste = (text: string, back = 0) => {
			close(true);
			invoke("paste_text", { text, back }).catch((e) => {
				console.error("Not pasted:", e);
				writeText(text).catch(console.error);
			});
		};
		const keepSnippets = (list: Snippet[]) => {
			setSnippets(list);
			saveSetting(SNIPPETS_KEY, JSON.stringify(list));
		};
		switch (action.kind) {
			case "kill":
				// Another Enter asks again.
				setNotice(null);
				invoke("kill_process_tree", { pid: action.pid }).then(
					() => reloadProcesses.current(),
					failed
				);
				break;
			case "snap": {
				const { hwnd, preset } = action;
				void leave(
					invoke("snap_window", { hwnd, preset }).then(() =>
						invoke("focus_window", { hwnd, toggle: false })
					)
				);
				break;
			}
			case "script": {
				if (notice?.id === row.id && notice.text === t("platform6b.search.scriptRunning")) break;
				const { script, arg = null } = action;
				const mine = turn.current;
				const here = () => mine === turn.current;
				setNotice({ id: row.id, text: t("platform6b.search.scriptRunning") });
				invoke<ScriptRunResult>("run_script_command", { id: script.id, arg }).then(
					(result) => {
						const after = outcomeOf(script.mode, result);
						if (after.kind === "copy") {
							// Also with the search closed: it is what the script is for.
							writeText(after.text).then(
								() => here() && say(t("notch.search.copied")),
								(e) => here() && failed(e)
							);
						} else if (!here()) return;
						else if (after.kind === "close") close(true);
						else if (after.kind === "show") setOutput({ script, text: after.text });
						else {
							const ended = t("platform6b.search.scriptFailed", { code: after.code });
							setNotice({ id: row.id, text: [ended, after.text].filter(Boolean).join(" · ") });
						}
					},
					(e) => here() && failed(e)
				);
				break;
			}
			case "translate": {
				if (!translator || notice?.text === t("platform6b.search.translating")) break;
				const { to, text } = action;
				const mine = turn.current;
				setNotice({ id: row.id, text: t("platform6b.search.translating") });
				translate(action, translator).then(
					(result) => {
						setTranslation({ to, text, result });
						if (mine === turn.current) setNotice(null);
					},
					(e) => mine === turn.current && failed(e)
				);
				break;
			}
			case "choose":
				showActions(row);
				break;
			case "qr":
				latest.current.onShowQr(action.text);
				break;
			case "admin":
				void leave(invoke("launch_app_as_admin", { path: action.path, args: null }));
				break;
			case "closeWindow":
				close(true);
				invoke("close_single_window", { hwnd: action.hwnd }).catch(console.error);
				break;
			case "end":
				close(true);
				invoke("terminate_app_windows", { hwnds: action.hwnds }).catch(console.error);
				break;
			case "panel": {
				const { onOpenPanel } = latest.current;
				const event = new CustomEvent("bloom-open-panel", {
					cancelable: true,
					detail: action.id
				});
				if (onOpenPanel) {
					close(false);
					onOpenPanel(action.id);
				} else if (window.dispatchEvent(event)) failed("no one opens the panels");
				break;
			}
			case "paste":
				if (action.emoji) {
					const recent = addRecent(readRecent(), action.emoji);
					localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
				}
				if (action.tone !== undefined) saveSetting(TONE_KEY, String(action.tone));
				paste(action.text);
				break;
			case "snippet": {
				const { snippet, copy } = action;
				const fill = (clipboard: string) => {
					if (closed.current) return;
					const { text, back } = fillSnippet(snippet.text, {
						now: new Date(),
						locale: things.locale,
						hour12: settings.hour12,
						clipboard
					});
					if (copy) void writeText(text).then(() => say(t("notch.search.copied")), failed);
					else paste(text, back);
				};
				if (needsClipboard(snippet.text)) readText().then(fill, failed);
				else fill("");
				break;
			}
			case "saveSnippet": {
				const list = putSnippet(snippets, action.snippet);
				if (list === snippets) {
					failed("too many snippets");
					break;
				}
				keepSnippets(list);
				say(t("notch.search.saved"));
				break;
			}
			case "dropSnippet":
				keepSnippets(dropSnippet(snippets, action.name));
				hideActions();
				break;
			case "rates":
				saveSetting(ONLINE_KEY, "true");
				setNotice({ id: row.id, text: t("searchPro.updating") });
				downloadRates().then((fresh) => {
					setRates(fresh);
					hideActions();
				}, failed);
				break;
			case "fill":
				write(action.text);
				break;
			case "copy":
				writeText(action.text)
					.then(() => say(t("notch.search.copied")))
					.catch(console.error);
				break;
			case "reminder":
				latest.current.onAddReminder(action.text, action.at, action.every);
				say(t("notch.search.saved"));
				break;
			case "timer":
				latest.current.onStartTimer(action.seconds);
				close(true);
				break;
			case "command":
				command(action.id);
				break;
			case "program": {
				const { app } = action;
				// The list may come from the last opening; its windows, from this one.
				const live = fresh.current?.then(({ all }) => all.find(({ path }) => path === app.path));
				void leave(Promise.resolve(live).then((now) => openProgram(now ?? app)));
				break;
			}
			case "newWindow":
				void leave(
					invoke("launch_new_instance", { appPath: action.app.path, appName: action.app.name })
				);
				break;
			case "window":
				void leave(invoke("focus_window", { hwnd: action.hwnd, toggle: false }));
				break;
			case "reveal":
				void leave(invoke("reveal_path", { path: action.path }));
				break;
			case "page":
				void leave(invoke("open_app", { appName: action.uri }));
				break;
			case "web":
				void leave(invoke("open_app", { appName: action.url }));
				break;
			case "file":
				void leave(invoke("open_app", { appName: action.path }));
		}
	};

	// Enter came before the files, with nothing better than the web to open yet.
	useEffect(() => {
		if (waiting || !enterWaits.current) return;
		enterWaits.current = false;
		// It was not in sight when Enter was pressed: a script is only run by who sees it.
		if (current.action.kind !== "script") run(current);
	}, [waiting]);

	// The rest of the name that is being typed. The right arrow writes it.
	const [lit] = current.ranges;
	const rest = query && lit?.[0] === 0 && lit[1] === text.length ? current.title.slice(lit[1]) : "";

	const onKeyDown = (e: KeyboardEvent) => {
		e.stopPropagation();
		// AltGr also counts as Ctrl.
		setCtrl(e.ctrlKey && !e.altKey);
		if (e.nativeEvent.isComposing || closed.current) return;
		const move = (to: number) => go((to + rows.length) % rows.length);
		/** Between the programs and the things to try, straight up or down. */
		const across = () =>
			go(
				selected < tiles
					? tiles + Math.floor((selected * 3) / tiles)
					: Math.min(tiles - 1, Math.floor(((selected - tiles + 0.5) * tiles) / 3))
			);
		if (e.key === "Escape") {
			if (owner) hideActions();
			else if (text) write("");
			else close(true);
		} else if (e.key === "Enter") {
			if (e.repeat) return e.preventDefault();
			if (waiting && !current.strong && !chosen) enterWaits.current = true;
			else run(current, e.ctrlKey);
		} else if (e.key === "Tab" || (e.key.toLowerCase() === "k" && e.ctrlKey && !e.altKey)) {
			// The same key goes back.
			if (owner) hideActions();
			else if (current.actions) showActions(current);
			if (owner || current.actions || e.key !== "Tab") return e.preventDefault();
			const { action } = current;
			// Their title is not something to search for.
			if (["kill", "none", "qr"].includes(action.kind)) return e.preventDefault();
			if (action.kind === "fill" || action.kind === "copy") write(action.text);
			else if (!current.verb && action.kind !== "web") write(current.title);
		} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			if (!listed && tiles > 0) across();
			else move(selected + (e.key === "ArrowDown" ? 1 : -1));
		} else if (rest && e.key === "ArrowRight" && field.current?.selectionStart === text.length) {
			write(current.title);
		} else if (!listed && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
			move(selected + (e.key === "ArrowRight" ? 1 : -1));
		} else return;
		e.preventDefault();
	};

	// The mouse takes the selection when it moves, not when the list moves under it.
	const pointer = useRef("");
	const option = (row: Row, index: number, className: string) => ({
		id: `launcher-option-${index}`,
		role: "option",
		"aria-selected": index === selected,
		className,
		onMouseMove: ({ clientX, clientY }: MouseEvent) => {
			const last = pointer.current;
			pointer.current = `${clientX},${clientY}`;
			if (last && last !== pointer.current) setChosen(row.id);
		},
		onClick: (e: MouseEvent) => run(row, e.ctrlKey)
	});

	return (
		<div
			className="launcher"
			onClick={(e) => e.stopPropagation()}
			onWheel={(e) => e.stopPropagation()}
			onKeyDown={onKeyDown}
			onKeyUp={(e) => setCtrl(e.ctrlKey && !e.altKey)}
			onMouseDown={(e) => {
				// The field never loses the caret to the rest.
				if (e.target !== field.current) e.preventDefault();
				void getCurrentWebviewWindow().setFocus().catch(console.error);
			}}
		>
			<div className="launcher-field">
				<Search size={18} strokeWidth={2.2} />
				<div className="launcher-input">
					{rest && (
						<div className="launcher-rest" aria-hidden="true">
							<span>{text}</span>
							{rest}
						</div>
					)}
					<input
						ref={field}
						value={text}
						placeholder={t("notch.search.placeholder")}
						aria-label={t("settings.plus.search.title")}
						role="combobox"
						aria-expanded="true"
						aria-controls="launcher-list"
						aria-activedescendant={`launcher-option-${selected}`}
						aria-autocomplete="both"
						autoComplete="off"
						spellCheck={false}
						maxLength={/^sn\s/i.test(text) ? SNIPPET_MAX + 100 : 300}
						onChange={(e) => write(e.target.value)}
					/>
				</div>
				{text && (
					<button
						type="button"
						tabIndex={-1}
						aria-label={t("notch.search.clear")}
						onClick={() => write("")}
					>
						<X size={14} strokeWidth={2.4} />
					</button>
				)}
			</div>

			<div
				ref={box}
				key={owner ? "actions" : query ? "list" : "empty"}
				id="launcher-list"
				className={listed ? "launcher-list" : "launcher-empty"}
				style={{ height: height - FIELD }}
				role="listbox"
				aria-label={
					owner ? t("searchPro.actionsOf", { name: owner.title }) : t("notch.search.results")
				}
			>
				{!listed && (
					<>
						<div className="launcher-recent" role="group">
							{rows.slice(0, tiles).map((row, index) => (
								<div key={row.id} {...option(row, index, "launcher-tile")}>
									<span className="launcher-icon">
										<RowIcon row={row} look={look} />
									</span>
									<span className="launcher-name">{row.title}</span>
								</div>
							))}
						</div>
						<div className="launcher-tries" role="group">
							{rows.slice(tiles).map((row, i) => (
								<div key={row.id} {...option(row, tiles + i, "launcher-try")}>
									{row.title}
								</div>
							))}
						</div>
					</>
				)}
				{listed &&
					rows.map((row, index) => {
						const said = notice?.id === row.id ? notice.text : undefined;
						const more = index === selected && row.actions && (
							<button
								type="button"
								tabIndex={-1}
								title={`${t("searchPro.actions")} (Tab)`}
								aria-label={t("searchPro.actions")}
								onClick={(e) => {
									e.stopPropagation();
									showActions(row);
								}}
							>
								<Ellipsis size={15} strokeWidth={2.1} />
							</button>
						);
						if (row.verb) {
							return (
								<div key={row.id} {...option(row, index, "launcher-card")}>
									<AnswerCard row={row} locale={locale} done={said} />
									{more}
								</div>
							);
						}
						const { secondary } = row;
						const reveal = secondary?.kind === "reveal";
						const also = secondary && t(`notch.search.${reveal ? "reveal" : "newWindow"}`);
						const Also = reveal ? FolderOpen : SquarePlus;
						return (
							<div
								key={row.id}
								{...option(row, index, `launcher-row${row.danger ? " is-danger" : ""}`)}
								aria-description={
									[also && `Ctrl + Enter: ${also}`, row.actions && `Tab: ${t("searchPro.actions")}`]
										.filter(Boolean)
										.join(", ") || undefined
								}
							>
								<span className="launcher-icon">
									<RowIcon row={row} look={look} />
								</span>
								<span className="launcher-text">
									<span className="launcher-title">
										<Title text={row.title} ranges={row.ranges} />
									</span>
									<span className={`launcher-sub${said ? " is-error" : ""}`}>
										{row.badge && !said && <span style={BADGE}>{row.badge}</span>}
										{said ?? row.subtitle}
									</span>
								</span>
								{index === selected && (
									<span className="launcher-hint" aria-hidden="true">
										{also &&
											(ctrl ? (
												<span>{also}</span>
											) : (
												<button
													type="button"
													tabIndex={-1}
													title={`${also} (Ctrl + Enter)`}
													onClick={(e) => {
														e.stopPropagation();
														run(row, true);
													}}
												>
													<Also size={15} strokeWidth={2.1} />
												</button>
											))}
										{more}
										<CornerDownLeft size={13} strokeWidth={2.4} />
									</span>
								)}
							</div>
						);
					})}
			</div>
		</div>
	);
}
