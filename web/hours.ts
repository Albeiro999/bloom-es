// What happens at each hour of the page: it moves the real Island, Dock and
// Settings, once by itself when the hour comes and again with its buttons.
import { paintOf, THEMES } from "../src/settings/themes";
import type { BloomIconTone } from "../src/dockIconStyle";
import { emit, muted, newWeather, page, pinFirst, set, setLyrics, volume } from "./pc/host";
import { focusWindow, inside, isOver } from "./stage";
import { text } from "./text";
import type { World } from "./world/world";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 720px)");

// ── The Island ──

/** Folds the Island, unless somebody is using it. */
async function foldIsland() {
	if (inside("main")?.querySelector(".launcher")) emit("search-open");
	// The greeting would stay its nine seconds, whatever the hour.
	inside("main")?.querySelector<HTMLElement>(".day")?.click();
	emit("notch-pointer-left");
	await wait(80);
}

async function openPanel(panel: string) {
	await foldIsland();
	set("bloom-notch-last-panel", panel);
	await wait(80);
	inside("main")?.querySelector<HTMLElement>(".bloom")?.click();
}

/** What the Island says today, with some of it still to come. */
export function reminders(now: number): string {
	const today = (hour: number, minute: number) => new Date(now).setHours(hour, minute, 0, 0);
	return JSON.stringify(
		[
			{ id: "r1", text: text.reminders[0], at: today(10, 30) },
			{ id: "r2", text: text.reminders[1], at: today(18, 0) },
			{ id: "r3", text: text.reminders[2], at: today(21, 0) },
			{ id: "r4", text: text.reminders[3], at: today(23, 30) }
		].filter(({ at }) => at > now + 60_000)
	);
}

async function greet() {
	await foldIsland();
	set("bloom-day-greeting", "false");
	// The day it last said good morning: see dayGreeting.ts.
	localStorage.removeItem("day-greeted");
	await wait(80);
	set("bloom-day-greeting", "true");
}

let writing = 0;

/** Opens the search and writes in it, letter by letter. */
async function search(query: string) {
	const turn = ++writing;
	const field = () => inside("main")?.querySelector<HTMLInputElement>(".launcher-input input");
	// The click on the button has already closed the one that was open.
	await wait(260);
	if (turn !== writing) return;
	if (!field()) {
		emit("notch-pointer-left");
		await wait(60);
		emit("search-open");
		for (let i = 0; i < 40 && !field(); i++) await wait(50);
	}
	focusWindow("main");
	const input = field();
	if (!input) return;
	input.focus();
	const write = Object.getOwnPropertyDescriptor(
		(input.ownerDocument.defaultView as Window & typeof globalThis).HTMLInputElement.prototype,
		"value"
	)!.set!;
	for (let i = still ? query.length : 1; i <= query.length; i++) {
		if (turn !== writing || !input.isConnected) return;
		write.call(input, query.slice(0, i));
		input.dispatchEvent(new Event("input", { bubbles: true }));
		await wait(42);
	}
}

// ── The flower of a name ──

const SAMPLES = [
	"WhatsApp",
	"Spotify",
	"Steam",
	"YouTube",
	"Discord",
	"Photoshop",
	"Minecraft",
	"Excel"
];

let shownName = "";
let tone: BloomIconTone = "color";
let asked = 0;

async function showFlower(world: World | null, name: string) {
	const turn = ++asked;
	shownName = name;
	const [{ flower, glassLook, lookOf }, { default: names }] = await Promise.all([
		import("./flower"),
		import("./names.json")
	]);
	const look = await glassLook(name, tone);
	if (turn !== asked) return;
	world?.show(look);
	const { app } = lookOf(name);
	const known = app && (text.catalog[app.id] ?? (names as Record<string, string>)[app.id]);
	const title = document.createElement("b");
	title.textContent = known ?? name;
	$("#flower-said").replaceChildren(
		title,
		known ? text.inCatalog : text.madeByBloom
	);
	// The world may have gone in the middle of the visit: see main.ts.
	if (!document.documentElement.classList.contains("no-world")) return;
	const icon = new Image();
	icon.alt = "";
	icon.src = flower(name, tone);
	$("#flower-said").prepend(icon);
}

/** A picture of the flower over the landscape, with its name. */
async function savePhoto(world: World) {
	const photo = world.photo(1080);
	const pen = photo.getContext("2d")!;
	await document.fonts.load("800 90px Syne");
	pen.fillStyle = "#fff";
	pen.textAlign = "center";
	const name = $("#flower-said b").textContent!;
	let size = 92;
	do pen.font = `800 ${(size -= 4)}px Syne`;
	while (pen.measureText(name).width > 960 && size > 30);
	pen.fillText(name, 540, 930);
	pen.font = "600 30px 'Inter Variable'";
	pen.fillText("albeiro999.github.io/bloom-es", 540, 990);
	const link = document.createElement("a");
	const blob = await new Promise<Blob | null>((done) => photo.toBlob(done));
	link.href = URL.createObjectURL(blob!);
	link.download = `${name.replace(/[^\p{L}\p{N}]+/gu, "-")}-${text.photoSuffix}.png`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

function startFlowers(world: World | null) {
	const input = $<HTMLInputElement>("#flower-name");
	let sample = 0;
	let rest: ReturnType<typeof setInterval> | undefined;
	let typing: ReturnType<typeof setTimeout>;
	const next = () => {
		const name = SAMPLES[sample++ % SAMPLES.length];
		input.placeholder = name;
		void showFlower(world, name);
	};
	input.addEventListener("input", () => {
		clearInterval(rest);
		rest = undefined;
		clearTimeout(typing);
		const name = input.value.trim();
		// Only the visitor's own flowers are read aloud, not the samples that go by.
		$("#flower-said").setAttribute("aria-live", name ? "polite" : "off");
		if (name) typing = setTimeout(() => void showFlower(world, name), 260);
	});
	for (const radio of document.querySelectorAll<HTMLInputElement>("[name=tone]"))
		radio.addEventListener("change", () => set("bloom-dock-icon-tone", radio.value));
	const settings = page.setting;
	page.setting = (key, value) => {
		settings(key, value);
		if (key !== "bloom-dock-icon-tone" || value === tone || asleep) return;
		tone = value as BloomIconTone;
		$<HTMLInputElement>(`[name=tone][value=${tone}]`).checked = true;
		if (shownName) void showFlower(world, shownName);
	};
	return {
		/** One program after another, until somebody writes one. */
		come() {
			if (!shownName) next();
			if (!still && !input.value) rest ??= setInterval(next, 3200);
		},
		leave() {
			clearInterval(rest);
			rest = undefined;
		}
	};
}

// ── The music ──

type Music = typeof import("./music");
let music: Promise<Music> | undefined;
/** What the music does now, for the world to move with it. */
export let beat = 0;

const loadMusic = () =>
	(music ??= import("./music").then((loaded) => {
		const { SONG, player } = loaded;
		setLyrics(SONG.lyrics);
		player.onChange = () => {
			emit("media-update", {
				title: SONG.title,
				artist: SONG.artist,
				is_playing: player.playing,
				has_media: true,
				artwork: [SONG.cover],
				position_ms: Math.round(player.position()),
				duration_ms: SONG.durationMs,
				seek_enabled: true,
				position_updated_at: Date.now()
			});
			for (const button of document.querySelectorAll(".play"))
				button.textContent = player.playing && player.audible ? text.pause : text.play;
		};
		page.volume = (level, silent) => player.setVolume(level, silent);
		// Somebody may have moved it before the song was here.
		page.volume(volume, muted);
		page.seek = (ms) => player.seek(ms);
		// The bars of the Island, and the petals.
		setInterval(() => {
			if (!player.playing) {
				beat *= 0.8;
				return;
			}
			const frequencies = player.levels();
			beat += (Math.max(...frequencies.slice(0, 3)) - beat) * 0.5;
			emit("audio-visualization", { frequencies });
		}, 33);
		return loaded;
	}));

/** Opens the Island on the song, as pressing its cover does. */
async function showSong() {
	await foldIsland();
	for (let i = 0; i < 40; i++) {
		const cover = inside("main")?.querySelector<HTMLElement>(".album-art-activity");
		if (cover) return cover.click();
		await wait(50);
	}
}

export async function playMusic(start = false, show = true) {
	const { player } = await loadMusic();
	if (player.playing && player.audible && !start) return player.pause();
	if (!player.playing || !player.audible) player.play(true);
	player.onChange();
	if (show) void showSong();
}

// ── Each hour ──

/** The night dresses the Dock, and gives it back as it was. */
let asleep = false;

export function startHours(world: World | null) {
	const flowers = startFlowers(world);
	const done = new Set<string>();
	/** By itself, only the first time. */
	const once = (id: string, run: () => unknown) => {
		if (still || done.has(id)) return;
		done.add(id);
		void run();
	};

	const does: Record<string, () => unknown> = {
		greet,
		weather: () => openPanel("weather"),
		control: () => openPanel("command-center"),
		play: playMusic,
		save: () => world && savePhoto(world),
		pin: async () => {
			const name = $<HTMLInputElement>("#flower-name").value.trim() || shownName;
			if (name) pinFirst({ name, path: `web:${name}` }, small.matches ? 6 : 10);
		}
	};
	for (const button of document.querySelectorAll<HTMLElement>("[data-do]"))
		button.addEventListener("click", () => void does[button.dataset.do!]());
	for (const button of document.querySelectorAll<HTMLElement>("[data-search]"))
		button.addEventListener("click", () => void search(button.dataset.search!));
	// This one is pressed in the Island, which is already there.
	page.playPause = () => void playMusic(false, false);

	const chips = THEMES.map((theme) => {
		const chip = document.createElement("button");
		const { glass, ink, accent } = paintOf(theme);
		chip.type = "button";
		chip.textContent = theme.name;
		chip.style.cssText = `--glass:${glass};--on-glass:${ink};--accent:${accent}`;
		chip.setAttribute("aria-pressed", String(theme.id === "bloom"));
		chip.addEventListener("click", () => {
			for (const [key, value] of Object.entries(theme.look))
				set(`bloom-theme-${key}`, String(value));
		});
		return chip;
	});
	$("#themes").append(...chips);
	// The Settings beside them choose themes too.
	const saved = page.setting;
	page.setting = (key, value) => {
		saved(key, value);
		if (!key.startsWith("bloom-theme-")) return;
		for (const [i, { look }] of THEMES.entries()) {
			const on = Object.entries(look).every(
				([name, own]) => localStorage.getItem(`bloom-theme-${name}`) === String(own)
			);
			chips[i].setAttribute("aria-pressed", String(on));
		}
	};

	return {
		/** The page has come to an hour. */
		enter(id: string) {
			if (!isOver("main")) void foldIsland();
			// It says good morning only when asked, and goes with its hour.
			set("bloom-day-greeting", "false");
			newWeather();
			// On a phone lying down it would cover the words.
			if (id === "manana" && innerHeight > 500) once(id, async () => (await wait(500), greet()));
			if (id === "flores") flowers.come();
			else flowers.leave();
			if (id === "musica")
				once(id, async () => {
					const { player } = await loadMusic();
					if (!player.playing) player.play(false);
				});
			else
				void music?.then(({ player }) => {
					// What only the eyes were following stops when they go.
					if (!player.playing || player.audible) return;
					player.pause();
					emit("media-update", { title: "", artist: "", is_playing: false, has_media: false });
				});
			if ((id === "noche") !== asleep) {
				asleep = id === "noche";
				set("bloom-dock-icon-tone", asleep ? "night" : tone);
			}
		}
	};
}
