// Builds the list the search shows for what is typed. The order: the direct
// answer, what matches well (programs, open windows, actions, Windows' settings),
// files, and the web always last.
import { searchEntries, type ClipEntry } from "../clipboardHistory";
import type { AppInfo } from "../dockApps";
import { t, tCount } from "../i18n";
import { QR_MAX_CHARS } from "../qr";
import { everyText, readDraft } from "../reminders";
import { convertCurrency, type Rates } from "./currency";
import { emojiQuery, findEmoji, withTone, type Emoji } from "./emoji";
import { calculate, convertUnits, plain } from "./math";
import { proAnswer, type ProAnswer, type ProContext } from "./proCalc";
import { windowTitle } from "./programs";
import { habit, keywordScore, match, type Range, type SearchHistory } from "./rank";
import { findScript, type ScriptCommand } from "./scripts";
import { draftSnippet, editSnippet, findSnippets, snippetQuery, type Snippet } from "./snippets";
import { siteAddress, webSearch, type ActionId, type PanelId } from "./sources";
import { askedWithoutTime, parseTimer } from "./time";
import {
	languageName,
	translateQuery,
	TRANSLATOR_NAMES,
	type ToTranslate,
	type TranslatorConfig
} from "./translate";
import { findShortcut, type WebShortcut } from "./webShortcuts";

export interface FileHit {
	path: string;
	name: string;
	folder: string;
	is_dir: boolean;
	/** Unix ms; 0 when unknown. */
	modified: number;
}

/** What `search_everything` answers with. */
export interface EverythingHit {
	name: string;
	path: string;
	is_dir: boolean;
}

export const everythingFile = ({ name, path, is_dir }: EverythingHit): FileHit => ({
	name,
	path,
	folder: path.replace(/\\[^\\]*$/, ""),
	is_dir,
	modified: 0
});

/** A page of Windows Settings or a quick action, with its translated name. */
export interface Named {
	id: string;
	label: string;
	detail: string;
	words: string;
}

export interface TopProcess {
	pid: number;
	name: string;
	exe: string;
	cpu_percent: number;
	memory_mb: number;
	critical: boolean;
}

export interface Bookmark {
	title: string;
	url: string;
	browser: string;
	folder: string;
}

/** "kill chrome": the running processes instead of the usual list. */
export const PROCESS_QUERY = /^(?:kill|matar|procesos?|process(?:es)?)(?:\s+(.*))?$/i;
/** "snap word": the open windows, to put one somewhere. */
export const SNAP_QUERY = /^(?:snap|ajustar|acomodar)(?:\s+(.*))?$/i;

export const SNAP_PRESETS = [
	"left",
	"right",
	"top",
	"bottom",
	"top-left",
	"top-right",
	"bottom-left",
	"bottom-right",
	"left-third",
	"center-third",
	"right-third",
	"left-two-thirds",
	"right-two-thirds",
	"center-75",
	"maximize",
	"next-monitor"
] as const;
export type SnapPreset = (typeof SNAP_PRESETS)[number];
/** The ones every window offers beside its other actions. */
const QUICK_SNAPS: SnapPreset[] = ["left", "right", "maximize", "next-monitor"];

export type Action =
	| { kind: "program"; app: AppInfo }
	| { kind: "newWindow"; app: AppInfo }
	| { kind: "window"; app: AppInfo; hwnd: number }
	| { kind: "command"; id: ActionId }
	| { kind: "page"; id: string; uri: string }
	| { kind: "file"; path: string; folder: boolean }
	| { kind: "reveal"; path: string }
	| { kind: "web"; url: string }
	| { kind: "copy"; text: string }
	| { kind: "timer"; seconds: number }
	| { kind: "reminder"; text: string; at: number; every?: string }
	| { kind: "admin"; path: string }
	| { kind: "closeWindow"; hwnd: number }
	/** Ends the program of these windows, with what it had not saved. */
	| { kind: "end"; hwnds: number[] }
	| { kind: "panel"; id: PanelId }
	/** In the window that had the keyboard. `emoji`: the one to remember, without its
	 * tone; `tone`: the one to use from now on. */
	| { kind: "paste"; text: string; emoji?: string; tone?: number }
	| { kind: "snippet"; snippet: Snippet; copy?: boolean }
	| { kind: "saveSnippet"; snippet: Snippet }
	| { kind: "dropSnippet"; name: string }
	/** Downloads the exchange rates, now and once a day from then on. */
	| { kind: "rates" }
	/** Writes in the search field instead of opening anything. */
	| { kind: "fill"; text: string }
	| { kind: "kill"; pid: number }
	| { kind: "snap"; hwnd: number; preset: SnapPreset }
	/** Enter shows the row's own actions. */
	| { kind: "choose"; app: AppInfo }
	| { kind: "qr"; text: string }
	/** Runs a file of the user's: only with Enter or a click on its own row. */
	| { kind: "script"; script: ScriptCommand; arg?: string }
	/** Sends the text to the translator that was chosen. */
	| ({ kind: "translate" } & ToTranslate)
	/** A row that only says something. */
	| { kind: "none" };

/** One of the things that can be done with a result (Tab). */
export interface RowAction {
	id: string;
	label: string;
	action: Action;
	/** It loses something: asked twice, in red. */
	danger?: boolean;
	glyph?: string;
}

export interface Row {
	/** Stays the same while typing, so the selection and the element survive new results. */
	id: string;
	/** Only the direct answer has it, and shows as a card: what Enter does with it. */
	verb?: string;
	title: string;
	/** Letters of the title that match what is typed. */
	ranges: Range[];
	subtitle: string;
	action: Action;
	/** Ctrl+Enter. */
	secondary?: Action;
	/** Tab or Ctrl+K. */
	actions?: RowAction[];
	danger?: boolean;
	/** An emoji or a symbol drawn as the icon. */
	glyph?: string;
	/** What it is, before what it says: a program of Windows is not a script. */
	badge?: string;
	/** Of the direct answer: what it is about, and the color it shows. */
	about?: ProAnswer["kind"] | "currency";
	swatch?: string;
	/** A sure thing: files that arrive later never go above it. */
	strong: boolean;
}

export interface SearchData {
	query: string;
	now: number;
	/** For numbers and dates. */
	locale: string;
	hour12: boolean;
	history: SearchHistory;
	programs: AppInfo[];
	pinned: AppInfo[];
	actions: (Named & { id: ActionId })[];
	pages: (Named & { uri: string })[];
	files: FileHit[];
	engine: string;
	panels?: (Named & { id: PanelId })[];
	snippets?: Snippet[];
	shortcuts?: WebShortcut[];
	/** What was copied; empty when its history is off. */
	clips?: ClipEntry[];
	/** Undefined until ":" is typed and they are loaded. */
	emoji?: Emoji[];
	recentEmoji?: string[];
	tone?: number;
	rates?: Rates;
	digest?: ProContext["digest"];
	/** Undefined until the first list arrives. */
	processes?: TopProcess[];
	bookmarks?: Bookmark[];
	scripts?: ScriptCommand[];
	/** Null when it is off. */
	translator?: TranslatorConfig | null;
	/** The last one that came back. */
	translation?: ToTranslate & { result: string };
}

const STRONG = 0.6;
/** What is typed starts words of the label. */
const BY_WORDS = 0.75;
const LIMITS = {
	program: 6,
	window: 4,
	action: 4,
	page: 5,
	snippet: 3,
	bookmark: 4,
	script: 4,
	clip: 3,
	asked: 12
};
export const RECENT_PROGRAMS = 5;
const DAY_MS = 86_400_000;

export const programId = (app: AppInfo) => `app:${app.path}`;

/** Whether a file found for a previous text still fits this one (the same rule
 * as the file search: every word is somewhere in the name). */
export function fileFits(query: string, file: FileHit): boolean {
	const name = plain(file.name);
	return plain(query)
		.trim()
		.split(/\s+/)
		.every((part) => name.includes(part));
}

const act = (id: string, label: string, action: Action): RowAction => ({ id, label, action });
const danger = (id: string, label: string, action: Action): RowAction => ({
	...act(id, label, action),
	danger: true
});
const inFolder = (path: string): RowAction[] => [
	act("reveal", t("notch.search.reveal"), { kind: "reveal", path }),
	act("copyPath", t("searchPro.do.copyPath"), { kind: "copy", text: path })
];

const snapActions = (hwnd: number, presets: readonly SnapPreset[] = QUICK_SNAPS) =>
	presets.map((preset) =>
		act(`snap:${preset}`, t(`wire3c.search.snap.${preset}`), { kind: "snap", hwnd, preset })
	);
const qrActions = (text: string) =>
	text.length <= QR_MAX_CHARS ? [act("qr", t("wire3c.search.showQr"), { kind: "qr", text })] : [];

/** What can be done with a result, as a list of its own. */
export const actionRows = (row: Row): Row[] =>
	(row.actions ?? []).map(({ id, label, ...rest }) => ({
		id: `${row.id}/${id}`,
		title: label,
		ranges: [],
		subtitle: row.title,
		strong: true,
		...rest
	}));

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** Digits enough to be right and few enough to read; the tiny keep their size. */
function numberText(value: number, locale: string, decimals: number, useGrouping = true): string {
	const digits =
		Math.abs(value) < 1
			? { maximumSignificantDigits: decimals }
			: { maximumFractionDigits: decimals };
	return value.toLocaleString(locale, { ...digits, useGrouping });
}

function durationText(seconds: number): string {
	const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
	return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(" ");
}

const daysFromNow = (at: number, now: number) =>
	Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS);

/** "ayer", "mañana", "lunes, 28 de diciembre": the closest days by their name. */
function dayText(at: number, d: SearchData, style: Intl.DateTimeFormatOptions): string {
	const days = daysFromNow(at, d.now);
	if (Math.abs(days) < 2) {
		return new Intl.RelativeTimeFormat(d.locale, { numeric: "auto" }).format(days, "day");
	}
	const date = new Date(at);
	const year = date.getFullYear() === new Date(d.now).getFullYear() ? undefined : "numeric";
	return date.toLocaleDateString(d.locale, { day: "numeric", year, ...style });
}

const timeText = (at: number, d: SearchData) =>
	new Date(at).toLocaleTimeString(d.locale, {
		hour: "numeric",
		minute: "2-digit",
		hour12: d.hour12
	});

/** Words that name an hour: with them "recuérdame" can be left out. A bare
 * "1:50" needs a day beside it, or "escala 1:50" would be a reminder. */
const NAMES_HOUR = /\ba las?\b|\bat \d|\d ?[ap]\.? ?m\b|[a-z]{3}.*\d:\d|\d:\d\d.*[a-z]{3}/;
/** So does "en 10 minutos" when the text starts with it: at the end it may be
 * "recetas en 10 minutos". */
const NAMES_WAIT = /^(?:en|dentro de|in|within) (?!la |the )/;

/** The direct answer: a timer, a reminder, a sum or a conversion. */
function answer(d: SearchData, text: string): Row | null {
	const card = (title: string, subtitle: string, verb: string, action: Action): Row => ({
		id: "answer",
		verb,
		title,
		ranges: [],
		subtitle,
		action,
		strong: true
	});

	const pro = proAnswer(text, d);
	if (pro) {
		const { kind, title, copy, also = [], swatch } = pro;
		const said =
			pro.subtitle ??
			(kind === "uuid"
				? t("searchPro.answer.uuid")
				: kind === "password"
					? t("searchPro.answer.password")
					: `${text} =`);
		return {
			...card(title, said, t("notch.search.copy"), { kind: "copy", text: copy }),
			about: kind,
			swatch,
			actions: [
				act("copy", t("notch.search.copy"), { kind: "copy", text: copy }),
				// Pasted, it is not left in the history of what is copied.
				act("paste", t("searchPro.do.paste"), { kind: "paste", text: copy }),
				...also.map((other) =>
					act(`copy:${other}`, t("searchPro.do.copyThis", { text: other }), {
						kind: "copy",
						text: other
					})
				)
			]
		};
	}
	const seconds = parseTimer(text);
	if (seconds) {
		const subtitle = t("notch.search.timerEnds", { time: timeText(d.now + seconds * 1000, d) });
		const action: Action = { kind: "timer", seconds };
		return card(durationText(seconds), subtitle, t("notch.search.start"), action);
	}
	const asked = askedWithoutTime(text);
	const { text: named, at, every, said } = readDraft(text, new Date(d.now));
	const when = plain(said.map(([from, to]) => text.slice(from, to)).join(" "));
	// "cada 8 horas" is a wait too.
	const waits = NAMES_WAIT.test(when) || every?.startsWith("minutes");
	const saysWhen = NAMES_HOUR.test(when) || (said[0]?.[0] === 0 && waits);
	if (at !== null && (asked?.kind === "reminder" || (named && saysWhen))) {
		const what = named || t("notch.search.reminder");
		const clock = (at: number) => timeText(at, d);
		const says = every
			? everyText({ at, every }, clock)
			: `${dayText(at, d, { weekday: "long", month: "long" })}, ${clock(at)}`;
		const action: Action = { kind: "reminder", text: what, at, every };
		return card(what, capital(says), t("notch.search.save"), action);
	}
	if (asked?.text) {
		const time = t("notch.search.exampleTime");
		// An hour of today already gone makes room for another.
		const what = named === capital(asked.text) ? asked.text : named;
		const request = text.slice(0, -asked.text.length) + what;
		const action: Action = { kind: "fill", text: `${request.trim()} ${time}` };
		const title = capital(what) || t("notch.search.reminder");
		return card(title, t("notch.search.when"), capital(time), action);
	}
	if (asked) {
		const timer = asked.kind === "timer";
		const example = t(timer ? "notch.search.suggestions.timer" : "notch.search.exampleReminder");
		const action: Action = { kind: "fill", text: timer ? example : `${text} ${example}` };
		return card(capital(example), t("notch.search.forExample"), t("notch.search.use"), action);
	}
	const value = calculate(text, d.locale);
	if (value !== null) {
		const action: Action = { kind: "copy", text: numberText(value, d.locale, 8, false) };
		const sum = `${text.replace(/\s*=$/, "")} =`;
		return card(numberText(value, d.locale, 8), sum, t("notch.search.copy"), action);
	}
	const units = convertUnits(text, d.locale);
	if (units) {
		const action: Action = { kind: "copy", text: numberText(units.result, d.locale, 4, false) };
		const from = `${numberText(units.value, d.locale, 8)} ${units.from} =`;
		const to = `${numberText(units.result, d.locale, 4)} ${units.to}`;
		return card(to, from, t("notch.search.copy"), action);
	}
	const money = d.rates && convertCurrency(text, d.rates, d.locale);
	if (d.rates && money) {
		const { date, at } = d.rates;
		const amount = (useGrouping: boolean) =>
			numberText(money.result, d.locale, Math.abs(money.result) < 1 ? 4 : 2, useGrouping);
		const day = new Date(`${date}T12:00`).toLocaleDateString(d.locale, { dateStyle: "medium" });
		const from = `${numberText(money.value, d.locale, 8)} ${money.from} =`;
		const title = `${amount(true)} ${money.to}`;
		const copy: Action = { kind: "copy", text: amount(false) };
		return {
			...card(
				title,
				`${from} · ${t(at ? "searchPro.answer.rates" : "searchPro.answer.savedRates", { date: day })}`,
				t("notch.search.copy"),
				copy
			),
			about: "currency",
			actions: [
				act("copy", t("notch.search.copy"), copy),
				act("copyAll", t("searchPro.do.copyThis", { text: title }), { kind: "copy", text: title }),
				act("rates", t("searchPro.do.rates"), { kind: "rates" })
			]
		};
	}
	return null;
}

const KNOWN_FOLDERS: Record<string, string> = {
	desktop: "ui.dockExtras.desktop",
	documents: "ui.dockExtras.documents",
	downloads: "ui.dockExtras.downloads",
	pictures: "ui.dockExtras.pictures",
	music: "ui.dockExtras.music",
	videos: "ui.dockExtras.videos"
};

/** "C:\Users\ana\Documents\Notas\2026" → "Documentos › Notas › 2026"; a long one
 * keeps its ends. */
export function folderText(folder: string): string {
	const parts = folder
		.replace(/^[a-z]:\\users\\[^\\]+\\/i, "")
		.split("\\")
		.filter(Boolean)
		.map((part) =>
			KNOWN_FOLDERS[part.toLowerCase()] ? t(KNOWN_FOLDERS[part.toLowerCase()]) : part
		);
	return (parts.length > 3 ? [parts[0], "…", parts[parts.length - 1]] : parts).join(" › ");
}

/** Where a program is on disk; nothing for Store and web apps. As on the Dock. */
const fileOfApp = (app: AppInfo) =>
	[app.path, app.icon_path, app.executable].find(
		(path) => path && /^[a-z]:[\\/]/i.test(path) && !/applicationframehost/i.test(path)
	);

function programRow(app: AppInfo, ranges: Range[], strong: boolean): Row {
	const windows = app.all_hwnds?.length ?? 0;
	const running = app.is_running && !app.is_background;
	const file = fileOfApp(app);
	const hwnds = (app.all_hwnds ?? []).map(([hwnd]) => hwnd);
	return {
		id: programId(app),
		title: app.name,
		ranges,
		subtitle: app.is_background
			? t("ui.dock.runningInBackground")
			: windows > 1
				? tCount("notch.search.openWindows", windows)
				: t(running ? "notch.search.isOpen" : "notch.search.program"),
		action: { kind: "program", app },
		secondary: running ? { kind: "newWindow", app } : undefined,
		actions: [
			act("open", t("searchPro.do.open"), { kind: "program", app }),
			...(running
				? [act("newWindow", t("notch.search.newWindow"), { kind: "newWindow", app })]
				: []),
			...(file
				? [act("admin", t("searchPro.do.admin"), { kind: "admin", path: file }), ...inFolder(file)]
				: []),
			...(hwnds.length === 1 ? snapActions(hwnds[0]) : []),
			...(hwnds.length ? [danger("end", t("searchPro.do.end"), { kind: "end", hwnds })] : [])
		],
		strong
	};
}

/** With the Dock's that are not in the Start menu: a portable program, a game. */
const allPrograms = (d: SearchData) =>
	[...new Set([...d.programs, ...d.pinned])].filter(({ path }) => path !== "bloom-settings");

/** Before anything is typed: the programs opened most, filled up with the Dock's. */
export function recentPrograms(d: SearchData): Row[] {
	const used = allPrograms(d)
		.map((app) => ({ app, habit: habit(d.history, programId(app), d.now) }))
		.filter((item) => item.habit > 0)
		.sort((a, b) => b.habit - a.habit)
		.map((item) => item.app);
	return [...new Set([...used, ...d.pinned])]
		.slice(0, RECENT_PROGRAMS)
		.map((app) => programRow(app, [], true));
}

/** Things to try, ready to tap. */
export function suggestions(): Row[] {
	const row = (id: string, title: string, text = title): Row => ({
		id: `try:${id}`,
		title,
		ranges: [],
		subtitle: "",
		action: { kind: "fill", text },
		strong: true
	});
	return [
		row("sum", t("notch.search.suggestions.sum")),
		row("timer", t("notch.search.suggestions.timer")),
		row(
			"remind",
			t("notch.search.suggestions.remind"),
			`${t("notch.search.suggestions.remindText")} `
		)
	];
}

/** "configuración de sonido" → "sonido": the rest names no page. A small word at
 * the end stays, as it may be the start of another. */
const SETTINGS_WORDS =
	/(?<!\p{L})(?:configuracion|ajustes?|opciones|permisos?|settings?|options|permissions?|(?:de|del|la|el|los|las|of|the)(?=\s))(?!\p{L})/gu;

/** A text on one line, as much of it as a row can show. */
const oneLine = (text: string) => text.trim().slice(0, 200).replace(/\s+/g, " ");

function emojiRows(d: SearchData, asked: string): Row[] {
	const spanish = d.locale.startsWith("es");
	return findEmoji(d.emoji ?? [], asked, d.recentEmoji ?? []).map((emoji): Row => {
		const { char, tones } = emoji;
		const text = withTone(emoji, d.tone ?? 0);
		const [name, other] = spanish ? [emoji.es, emoji.en] : [emoji.en, emoji.es];
		// A kaomoji does not fit where the icon goes: it is the title.
		const wide = char.length > 3 && !/^[\p{Extended_Pictographic}\p{RI}\d#*]/u.test(char);
		return {
			id: `emoji:${char}`,
			title: wide ? char : capital(name),
			ranges: wide ? [] : match(asked, name).ranges,
			subtitle: wide ? capital(name) : other,
			glyph: wide ? undefined : text,
			action: { kind: "paste", text, emoji: char },
			strong: true,
			actions: [
				act("paste", t("searchPro.do.paste"), { kind: "paste", text, emoji: char }),
				act("copy", t("notch.search.copy"), { kind: "copy", text }),
				...(tones
					? [0, 1, 2, 3, 4, 5].map((tone) => {
							const toned = withTone(emoji, tone);
							const label = t(`searchPro.tone.${tone}`);
							const action: Action = { kind: "paste", text: toned, emoji: char, tone };
							return { ...act(`tone${tone}`, label, action), glyph: toned };
						})
					: [])
			]
		};
	});
}

function snippetRow(snippet: Snippet, ranges: Range[] = []): Row {
	const action: Action = { kind: "snippet", snippet };
	return {
		id: `snippet:${snippet.name}`,
		title: snippet.name,
		ranges,
		subtitle: oneLine(snippet.text),
		action,
		strong: true,
		actions: [
			act("paste", t("searchPro.do.paste"), action),
			act("copy", t("notch.search.copy"), { ...action, copy: true }),
			act("edit", t("searchPro.do.edit"), { kind: "fill", text: editSnippet(snippet) }),
			danger("drop", t("searchPro.do.drop"), { kind: "dropSnippet", name: snippet.name })
		]
	};
}

/** "sn firma": the ones found, or how to write a new one. "sn firma = …" saves it. */
function askedSnippets(d: SearchData, asked: string): Row[] {
	const draft = draftSnippet(asked);
	if (draft) {
		return [
			{
				id: "snippet-save",
				title: t("searchPro.snippet.save", { name: draft.name }),
				ranges: [],
				subtitle: oneLine(draft.text),
				action: { kind: "saveSnippet", snippet: draft },
				strong: true
			}
		];
	}
	const found = findSnippets(d.snippets ?? [], asked).slice(0, LIMITS.asked);
	if (found.length) {
		return found.map((snippet) => snippetRow(snippet, match(asked, snippet.name).ranges));
	}
	const name = asked.replace(/\s*=.*$/, "");
	return [
		{
			id: "snippet-new",
			title: t("searchPro.snippet.new", { name }),
			ranges: [],
			subtitle: t("searchPro.snippet.how"),
			action: { kind: "fill", text: `sn ${name} = ` },
			strong: true
		}
	];
}

function clipRow({ text }: ClipEntry, words: string): Row {
	const title = oneLine(text);
	const action: Action = { kind: "paste", text };
	return {
		id: `clip:${text}`,
		title,
		ranges: match(words, title).ranges,
		subtitle: t("searchPro.clip"),
		action,
		strong: false,
		actions: [
			act("paste", t("searchPro.do.paste"), action),
			act("copy", t("notch.search.copy"), { kind: "copy", text }),
			...qrActions(text)
		]
	};
}

const note = (id: string, title: string): Row => ({
	id,
	title,
	ranges: [],
	subtitle: "",
	action: { kind: "none" },
	strong: true
});

function processRows(d: SearchData, asked: string): Row[] {
	if (!d.processes) return [note("proc-none", t("wire3c.search.loading"))];
	const words = plain(asked).trim();
	const rows = d.processes
		.filter(({ name, exe }) => plain(name).includes(words) || plain(exe).includes(words))
		.slice(0, LIMITS.asked)
		.map(({ pid, name, cpu_percent, memory_mb, critical }): Row => {
			const cpu = (cpu_percent / 100).toLocaleString(d.locale, { style: "percent" });
			const memory = memory_mb.toLocaleString(d.locale, { maximumFractionDigits: 0 });
			return {
				id: `proc:${pid}`,
				title: name,
				ranges: match(asked, name).ranges,
				subtitle: critical ? t("wire3c.search.critical") : `${cpu} CPU · ${memory} MB`,
				action: critical ? { kind: "none" } : { kind: "kill", pid },
				danger: !critical,
				strong: true
			};
		});
	return rows.length ? rows : [note("proc-none", t("wire3c.search.noProcesses"))];
}

/** The backend does not say which window was in front, so it is asked for. */
function snapRows(d: SearchData, asked: string): Row[] {
	const words = plain(asked).trim();
	const rows = d.programs.flatMap((app) =>
		(app.all_hwnds ?? []).flatMap(([hwnd, full]): Row[] => {
			const title = windowTitle(full, app.name);
			if (!plain(`${title} ${app.name}`).includes(words)) return [];
			return [
				{
					id: `snap:${hwnd}`,
					title,
					ranges: match(asked, title).ranges,
					subtitle: t("wire3c.search.chooseSpot", { app: app.name }),
					action: { kind: "choose", app },
					actions: snapActions(hwnd, SNAP_PRESETS),
					strong: true
				}
			];
		})
	);
	return rows.length ? rows : [note("snap-none", t("wire3c.search.noWindows"))];
}

/** Favorites found by their title or their domain; only web addresses. */
function bookmarkRows(d: SearchData, query: string): Row[] {
	if (query.length < 2) return [];
	const seen = new Set<string>();
	return (d.bookmarks ?? [])
		.flatMap(({ title, url, browser }) => {
			let address: URL;
			try {
				address = new URL(url);
			} catch {
				return [];
			}
			if (!/^https?:$/.test(address.protocol) || seen.has(url)) return [];
			const host = address.hostname.replace(/^www\./, "");
			const own = match(query, title);
			const byTitle = own.score >= BY_WORDS;
			const byHost =
				host.startsWith(query.toLowerCase()) ||
				match(query, host.replace(/\.[^.]+$/, "")).score >= BY_WORDS;
			if (!byTitle && !byHost) return [];
			seen.add(url);
			const action: Action = { kind: "web", url };
			const row: Row = {
				id: `bookmark:${url}`,
				title: title || host,
				ranges: byTitle ? own.ranges : [],
				subtitle: `${host} · ${browser}`,
				action,
				actions: [
					act("open", t("searchPro.do.open"), action),
					act("copy", t("wire3c.search.copyAddress"), { kind: "copy", text: url }),
					...qrActions(url)
				],
				strong: false
			};
			return [{ row, score: byTitle ? own.score : BY_WORDS }];
		})
		.sort((a, b) => b.score - a.score)
		.slice(0, LIMITS.bookmark)
		.map(({ row }) => row);
}

/** "tr en hola": first what would be sent, and once it was, what came back. */
function translateRow(d: SearchData, query: string): Row | null {
	const asked = d.translator ? translateQuery(query) : null;
	if (!d.translator || !asked) return null;
	const { to, text } = asked;
	const language = languageName(to, d.locale);
	const provider = TRANSLATOR_NAMES[d.translator.provider];
	const base = { id: "translate", ranges: [], strong: true };
	const subtitle = t("platform6b.search.translateTo", { language, provider });
	if (!d.translator.ready) {
		return {
			...base,
			title: t("platform6b.search.translateSetup"),
			subtitle: provider,
			action: { kind: "command", id: "bloomSettings" }
		};
	}
	const { translation: last } = d;
	if (last?.to !== to || last.text !== text) {
		const verb = t("platform6b.search.translate");
		return { ...base, verb, title: text, subtitle, action: { kind: "translate", to, text } };
	}
	const copy: Action = { kind: "copy", text: last.result };
	return {
		...base,
		verb: t("notch.search.copy"),
		title: last.result,
		subtitle,
		action: copy,
		actions: [
			act("copy", t("notch.search.copy"), copy),
			act("paste", t("searchPro.do.paste"), { kind: "paste", text: last.result })
		]
	};
}

function scriptRow(script: ScriptCommand, ranges: Range[], arg?: string): Row {
	const { id, title, filename, arg1 } = script;
	// Without what it asks for, Enter leaves its name written to go on.
	const asks = arg1 && !arg;
	return {
		id: `script:${id}`,
		title: arg ? `${title}: ${arg}` : title,
		ranges,
		badge: t("platform6b.search.script"),
		subtitle: asks ? t("platform6b.search.scriptAsks", { what: arg1 }) : filename,
		action: asks ? { kind: "fill", text: `${title} ` } : { kind: "script", script, arg },
		strong: true
	};
}

/** What a script wrote, to read it. */
export const outputRow = (script: ScriptCommand, output: string): Row => ({
	id: "script-output",
	verb: t("notch.search.copy"),
	title: oneLine(output),
	ranges: [],
	subtitle: script.title,
	action: { kind: "copy", text: output },
	strong: true
});

export function buildRows(d: SearchData): Row[] {
	const query = d.query.trim();
	const processes = PROCESS_QUERY.exec(query);
	if (processes) return processRows(d, processes[1] ?? "");
	const snap = SNAP_QUERY.exec(query);
	if (snap) return snapRows(d, snap[1] ?? "");
	const topic = plain(query).replace(SETTINGS_WORDS, " ").trim() || query;
	type Found = { row: Row; score: number };
	const found: Found[] = [];
	const best = (a: Found, b: Found) => b.score - a.score || a.row.title.length - b.row.title.length;
	/** Keeps the best of one kind, as many as fit. */
	const add = (limit: number, items: Found[]) => found.push(...items.sort(best).slice(0, limit));
	const used = (id: string) => habit(d.history, id, d.now);

	add(
		LIMITS.program,
		allPrograms(d).flatMap((app) => {
			const { score, ranges } = match(query, app.name);
			if (!score) return [];
			// Open or on the Dock wins a tie until there are habits.
			const near = (app.is_running ? 0.03 : 0) + (d.pinned.includes(app) ? 0.02 : 0);
			return {
				row: programRow(app, ranges, score >= STRONG),
				score: score + near + used(programId(app))
			};
		})
	);
	add(
		LIMITS.window,
		d.programs.flatMap((app) =>
			(app.all_hwnds ?? []).flatMap(([hwnd, full]) => {
				const title = windowTitle(full, app.name);
				const { score, ranges } = match(query, title);
				if (score < STRONG || plain(title) === plain(app.name)) return [];
				const subtitle = t("notch.search.windowOf", { app: app.name });
				const action: Action = { kind: "window", app, hwnd };
				return {
					row: {
						id: `win:${hwnd}`,
						title,
						ranges,
						subtitle,
						action,
						strong: true,
						actions: [
							act("open", t("searchPro.do.open"), action),
							act("close", t("searchPro.do.close"), { kind: "closeWindow", hwnd }),
							...snapActions(hwnd)
						]
					},
					score: score * 0.97
				};
			})
		)
	);
	const named = (id: string, item: Named, text: string, action: Action) => {
		const own = match(text, item.label);
		// Initials and pieces of words are for names of programs; here they only bring noise.
		const byName = own.score >= BY_WORDS;
		const score = byName ? own.score : keywordScore(text, `${item.label} ${item.words}`);
		if (!score) return [];
		return {
			row: {
				id,
				title: item.label,
				ranges: byName ? own.ranges : [],
				subtitle: item.detail,
				action,
				strong: true
			},
			score: score * 0.95 + used(id)
		};
	};
	add(LIMITS.action, [
		...d.actions.flatMap((item) =>
			named(`action:${item.id}`, item, query, { kind: "command", id: item.id })
		),
		...(d.panels ?? []).flatMap((item) =>
			named(`panel:${item.id}`, item, query, { kind: "panel", id: item.id })
		)
	]);
	add(
		LIMITS.snippet,
		(query.length > 1 ? (d.snippets ?? []) : []).flatMap((snippet) => {
			const { score, ranges } = match(query, snippet.name);
			return score < BY_WORDS ? [] : { row: snippetRow(snippet, ranges), score: score * 0.95 };
		})
	);
	add(
		LIMITS.page,
		d.pages.flatMap((item) =>
			named(`page:${item.id}`, item, topic, { kind: "page", id: item.id, uri: item.uri })
		)
	);

	add(
		LIMITS.script,
		(d.scripts ?? []).flatMap((one) => {
			const hit = findScript(query, one);
			if (!hit) return [];
			const row = scriptRow(one, hit.ranges, hit.arg);
			return { row, score: hit.score * 0.95 + used(row.id) };
		})
	);

	const rows = found.sort(best).map(({ row }) => row);
	const strong = rows.filter((row) => row.strong);
	const files = d.files
		.filter((file) => fileFits(query, file))
		.map((file): Row => {
			const date = file.modified ? dayText(file.modified, d, { month: "short" }) : "";
			return {
				id: `file:${file.path}`,
				title: file.name,
				ranges: match(query, file.name).ranges,
				subtitle: [folderText(file.folder), date].filter(Boolean).join(" · "),
				action: { kind: "file", path: file.path, folder: file.is_dir },
				secondary: { kind: "reveal", path: file.path },
				actions: [
					act("open", t("searchPro.do.open"), {
						kind: "file",
						path: file.path,
						folder: file.is_dir
					}),
					...inFolder(file.path),
					act("copyName", t("searchPro.do.copyName"), { kind: "copy", text: file.name })
				],
				strong: false
			};
		})
		.sort((a, b) => used(b.id) - used(a.id));

	const direct = answer(d, query);
	const site = siteAddress(query);
	const { engine, url } = webSearch(d.engine, query);
	const web = (
		id: string,
		name: (typed: string) => string,
		subtitle: string,
		address: string
	): Row => {
		const at = name("\0").indexOf("\0");
		return {
			id,
			title: name(query),
			ranges: [[at, at + query.length]],
			subtitle,
			action: { kind: "web", url: address },
			strong: id === "site"
		};
	};
	const webRow = web("web", (typed) => t("notch.search.web", { query: typed }), engine, url);
	const emoji = emojiQuery(query);
	if (emoji !== null) return [...emojiRows(d, emoji), webRow];
	const translated = translateRow(d, query);
	if (translated) return [translated, webRow];

	const words = /^cb\s+(\S.*)$/i.exec(query)?.[1];
	const clips = searchEntries(query.length > 1 ? (d.clips ?? []) : [], words ?? query)
		.slice(0, words ? LIMITS.asked : LIMITS.clip)
		.map((entry) => clipRow(entry, words ?? query));

	const hit = findShortcut(query, d.shortcuts ?? [], d.locale);
	const shortcut: Row[] = [];
	if (hit) {
		const { name, url } = hit.shortcut;
		const title = (typed: string) =>
			hit.words
				? t("searchPro.shortcut.search", { query: typed, name })
				: t("searchPro.do.openThis", { name });
		const at = title("\0").indexOf("\0");
		shortcut.push({
			id: `shortcut:${plain(hit.shortcut.word)}`,
			title: title(hit.words),
			ranges: hit.words ? [[at, at + hit.words.length]] : [],
			subtitle: hit.web ? new URL(hit.target).hostname.replace(/^www\./, "") : url,
			action: hit.web
				? { kind: "web", url: hit.target }
				: { kind: "file", path: hit.target, folder: true },
			strong: true
		});
	}
	// "g hub" is the program that starts so, before a search for "hub".
	const isProgram = strong[0]?.id.startsWith("app:") && match(query, strong[0].title).score >= 0.9;
	const [before, after] = isProgram ? [[], shortcut] : [shortcut, []];
	const snippets = snippetQuery(query);

	const coded = /^qr\s+(\S.*)$/i.exec(query)?.[1];
	const qr: Row[] =
		coded && coded.length <= QR_MAX_CHARS
			? [
					{
						id: "qr",
						title: t("wire3c.search.qrFor", { text: coded }),
						ranges: [],
						subtitle: t("wire3c.search.showQr"),
						action: { kind: "qr", text: coded },
						strong: true
					}
				]
			: [];

	return [
		...qr,
		...(direct ? [direct] : []),
		...(snippets ? askedSnippets(d, snippets) : []),
		...(words ? clips : []),
		...before,
		...(site
			? [
					{
						...web(
							"site",
							(typed) => t("notch.search.goTo", { site: typed }),
							t("notch.search.site"),
							site
						),
						actions: [
							act("open", t("searchPro.do.open"), { kind: "web", url: site }),
							...qrActions(site)
						]
					}
				]
			: []),
		...strong,
		...after,
		...bookmarkRows(d, query),
		...files,
		...(words ? [] : clips),
		// Far-fetched matches only when nothing better turned up.
		...(strong.length || direct ? [] : rows),
		webRow
	];
}
