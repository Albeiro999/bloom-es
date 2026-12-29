import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { setLocale } from "../src/i18n";
import { buildRows, type SearchData } from "../src/search/results";
import {
	isTranslatorUrl,
	readTranslator,
	targetFor,
	translate,
	translateQuery,
	TRANSLATOR_KEY,
	TRANSLATOR_SECRET,
	TRANSLATOR_URL_KEY
} from "../src/search/translate";

beforeAll(() => setLocale("es"));

const saved = (values: Record<string, string>) => (key: string) => values[key] ?? null;
const chosen = (provider: string, url = "", key = "") =>
	readTranslator(
		saved({ [TRANSLATOR_KEY]: provider, [TRANSLATOR_URL_KEY]: url, [TRANSLATOR_SECRET]: key })
	);

test("what is asked for: the language by its name or its code, and the text as it is", () => {
	expect(translateQuery("tr en buenos días")).toEqual({ to: "en", text: "buenos días" });
	expect(translateQuery("TR Inglés Buenos Días")).toEqual({ to: "en", text: "Buenos Días" });
	expect(translateQuery("tr francés uno\ndos")).toEqual({ to: "fr", text: "uno\ndos" });
	for (const other of ["tr", "tr en", "tr klingon hola", "tren en hora", "traducir en hola"]) {
		expect(translateQuery(other)).toBeNull();
	}
	// Names that every object has are not languages.
	expect(translateQuery("tr constructor hola")).toBeNull();
});

describe("which translator", () => {
	test("none until one is chosen", () => {
		expect(readTranslator(saved({}))).toBeNull();
		expect(chosen("off")).toBeNull();
		expect(chosen("another")).toBeNull();
	});

	test("the ones of this PC need nothing else", () => {
		expect(chosen("libretranslate")).toMatchObject({ url: "http://localhost:5000", ready: true });
		expect(chosen("ollama")).toMatchObject({ url: "http://localhost:11434", ready: true });
		expect(chosen("ollama", "http://example.com")).toMatchObject({ ready: false });
	});

	test("DeepL needs a key, that says which of its two addresses it is for", () => {
		expect(chosen("deepl")).toMatchObject({ ready: false });
		expect(chosen("deepl", "", "k:fx")).toMatchObject({
			url: "https://api-free.deepl.com",
			ready: true
		});
		// The address of another translator is not where the key goes.
		expect(chosen("deepl", "https://example.com", "k")).toMatchObject({
			url: "https://api.deepl.com"
		});
	});

	test("without encryption, only in this PC or its network", () => {
		for (const good of [
			"https://translate.example.com",
			"http://localhost:5000",
			"http://127.0.0.1:5000",
			"http://192.168.1.20:5000",
			"http://172.20.0.2",
			"http://nas.local"
		]) {
			expect(isTranslatorUrl(good)).toBe(true);
		}
		for (const bad of [
			"http://example.com",
			"http://192.168.1.20.example.com",
			"http://172.32.0.2",
			"https://user:pass@example.com",
			"file:///c:/x",
			"javascript:alert(1)",
			"localhost"
		]) {
			expect(isTranslatorUrl(bad)).toBe(false);
		}
	});

	test("each one is told the language its own way", () => {
		expect(targetFor("deepl", "en")).toBe("EN-US");
		expect(targetFor("deepl", "fr")).toBe("FR");
		expect(targetFor("libretranslate", "en")).toBe("en");
		expect(targetFor("ollama", "pt")).toBe("Portuguese");
	});
});

describe("asking for it", () => {
	const webview = globalThis as Record<string, unknown>;
	const windowBefore = webview.window;
	const backend = (invoke: (command: string, args: unknown) => Promise<string>) => {
		webview.window = { __TAURI_INTERNALS__: { invoke } };
	};
	afterAll(() => {
		if (windowBefore === undefined) delete webview.window;
		else webview.window = windowBefore;
	});
	const config = chosen("libretranslate")!;
	const ask = { to: "en", text: "hola" };

	test("goes through the backend, with only what it needs", async () => {
		const calls: unknown[] = [];
		backend(async (command, args) => {
			calls.push([command, args]);
			return " hello\n";
		});
		expect(await translate(ask, config)).toBe("hello");
		const sent = { provider: "libretranslate", url: config.url, key: "", target: "en" };
		expect(calls).toEqual([["translate_text", { ...sent, text: "hola" }]]);
	});

	test("an empty answer is a failure, and what is not set up is not even asked", async () => {
		let asked = 0;
		backend(async () => {
			asked++;
			return "";
		});
		await expect(translate(ask, config)).rejects.toThrow();
		await expect(translate(ask, chosen("deepl")!)).rejects.toThrow();
		expect(asked).toBe(1);
	});
});

describe("its row", () => {
	const row = (query: string, extra: Partial<SearchData>) =>
		buildRows({
			query,
			now: 0,
			locale: "es-BO",
			hour12: false,
			history: {},
			programs: [],
			pinned: [],
			actions: [],
			pages: [],
			files: [],
			engine: "google",
			...extra
		})[0];
	const translator = chosen("ollama");

	test("first what would be sent, and once it was, what came back", () => {
		expect(row("tr en hola", { translator }).action).toEqual({
			kind: "translate",
			to: "en",
			text: "hola"
		});
		const translation = { to: "en", text: "hola", result: "hello" };
		expect(row("tr en hola", { translator, translation })).toMatchObject({
			title: "hello",
			action: { kind: "copy", text: "hello" }
		});
		// The answer to something else is not the answer to this.
		expect(row("tr en chau", { translator, translation }).action.kind).toBe("translate");
	});

	test("off, it is a search like any other; not set up, it leads to Settings", () => {
		expect(row("tr en hola", { translator: null }).id).not.toBe("translate");
		expect(row("tr en hola", { translator: chosen("deepl") }).action).toEqual({
			kind: "command",
			id: "bloomSettings"
		});
	});
});
