/**
 * Bloom Cards (B-84): a widget described with data, sent by another program or kept in
 * the desktop. The schema is closed: what is not here is refused, never skipped nor
 * repaired. docs/LIVE_ACTIVITIES_API.md tells it to whoever writes one.
 */

export type CardTone = "normal" | "good" | "warn" | "bad";

export type CardNode =
	| { type: "text"; text: string; size?: "small" | "normal" | "large"; muted?: boolean }
	| { type: "metric"; label: string; value: string; unit?: string; tone?: CardTone }
	/** `value`: from 0 to 1. */
	| { type: "bar"; value: number; label?: string; tone?: CardTone }
	| { type: "sparkline"; values: number[]; label?: string }
	| { type: "badge"; text: string; tone?: CardTone }
	| { type: "list"; items: CardNode[]; direction?: "column" | "row" };

export interface BloomCardSpec {
	version: 1;
	title: string;
	/** #rrggbb. Without it, the accent of the theme. */
	accent?: string;
	body: CardNode[];
}

export const CARD_LIMITS = {
	bytes: 32 * 1024,
	/** Lists inside lists; what is right in the body is at depth 1. */
	depth: 6,
	nodes: 40,
	text: 200,
	points: 120
};

export type CardError =
	| { code: "size" | "format" | "version" | "depth" | "nodes" }
	/** `at`: where it is, as "body.2.items.0.text". */
	| { code: "value" | "unsafe"; at: string };

export type CardResult = { ok: true; card: BloomCardSpec } | { ok: false; error: CardError };

class Refused extends Error {
	constructor(readonly error: CardError) {
		super(error.code);
	}
}
const refuse = (error: CardError): never => {
	throw new Refused(error);
};

/** A tag, an address with its scheme (or without it: "//host"), or one that runs code. React
 * already writes them as plain text: refused, they are not even mistaken for something else. */
const UNSAFE =
	/<[a-z!/?]|&#?\w+;|[a-z][a-z0-9+.-]*:\/\/|(?:^|\s)\/\/\w|(?:javascript|vbscript|livescript)\s*:|data\s*:\s*(?:text|image|audio|video|font|application)\/|\burl\s*\(/i;
/** Characters that are not seen, and the ones that turn the text around. */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

type Check = (value: unknown, at: string) => void;

const text =
	(most = CARD_LIMITS.text): Check =>
	(value, at) => {
		if (typeof value !== "string" || !value.trim() || value.length > most)
			return refuse({ code: "value", at });
		// Without what hides in it: "java\u200bscript:" is the same address.
		if (HIDDEN.test(value) || UNSAFE.test(value.normalize("NFKC"))) refuse({ code: "unsafe", at });
	};
const oneOf =
	(...allowed: unknown[]): Check =>
	(value, at) => {
		if (!allowed.includes(value)) refuse({ code: "value", at });
	};
const number =
	(least: number, most: number): Check =>
	(value, at) => {
		if (typeof value !== "number" || !(value >= least && value <= most))
			refuse({ code: "value", at });
	};
const color: Check = (value, at) => {
	if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) refuse({ code: "value", at });
};
const points: Check = (value, at) => {
	if (!Array.isArray(value) || value.length < 2 || value.length > CARD_LIMITS.points)
		return refuse({ code: "value", at });
	value.forEach((one, i) => number(-1e12, 1e12)(one, `${at}.${i}`));
};

const tone = oneOf("normal", "good", "warn", "bad");

/** The fields of each piece, `?` in the name of the ones that can be left out. The items of a
 * list are looked at apart: they are what makes it deeper. */
const NODES: Record<CardNode["type"], Record<string, Check>> = {
	text: { text: text(), "size?": oneOf("small", "normal", "large"), "muted?": oneOf(true, false) },
	metric: { label: text(60), value: text(40), "unit?": text(12), "tone?": tone },
	bar: { value: number(0, 1), "label?": text(60), "tone?": tone },
	sparkline: { values: points, "label?": text(60) },
	badge: { text: text(40), "tone?": tone },
	list: { items: () => {}, "direction?": oneOf("column", "row") }
};

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const has = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);

function fields(value: Record<string, unknown>, checks: Record<string, Check>, at: string) {
	const names = Object.keys(checks);
	for (const key of Object.keys(value)) {
		if (!names.includes(key) && !names.includes(`${key}?`))
			refuse({ code: "value", at: `${at}${key}` });
	}
	for (const [name, check] of Object.entries(checks)) {
		const key = name.replace("?", "");
		if (has(value, key)) check(value[key], `${at}${key}`);
		else if (name === key) refuse({ code: "value", at: `${at}${key}` });
	}
}

function nodes(list: unknown, at: string, depth: number, count: { left: number }) {
	if (!Array.isArray(list) || !list.length) return refuse({ code: "value", at });
	if (depth > CARD_LIMITS.depth) refuse({ code: "depth" });
	list.forEach((node: unknown, i) => {
		const here = `${at}.${i}`;
		if (--count.left < 0) refuse({ code: "nodes" });
		if (!isObject(node)) return refuse({ code: "value", at: here });
		const { type, ...rest } = node;
		if (typeof type !== "string" || !has(NODES, type))
			return refuse({ code: "value", at: `${here}.type` });
		fields(rest, NODES[type as CardNode["type"]], `${here}.`);
		if (type === "list") nodes(rest.items, `${here}.items`, depth + 1, count);
	});
}

/** A card from outside, as text or already read, or what is wrong with it. */
export function validateCard(value: unknown): CardResult {
	try {
		// Also what came already read: its size is the one it would have written down.
		const written = typeof value === "string" ? value : JSON.stringify(value);
		if (typeof written !== "string") return refuse({ code: "format" });
		if (new TextEncoder().encode(written).length > CARD_LIMITS.bytes) refuse({ code: "size" });
		// A copy: nobody can change it after it was looked at.
		const card: unknown = JSON.parse(written);
		if (!isObject(card)) return refuse({ code: "format" });
		const { version, body, ...rest } = card;
		if (version !== 1) refuse({ code: "version" });
		fields(rest, { title: text(60), "accent?": color }, "");
		nodes(body, "body", 1, { left: CARD_LIMITS.nodes });
		return { ok: true, card: card as unknown as BloomCardSpec };
	} catch (error) {
		// Not JSON, or so deep that it cannot be written down.
		return { ok: false, error: error instanceof Refused ? error.error : { code: "format" } };
	}
}

/** A card with the name it was sent with. */
export interface NamedCard {
	id: string;
	card: BloomCardSpec;
}

const CARD_ID = /^[\w.-]{1,64}$/;
export const isCardId = (id: unknown): id is string => typeof id === "string" && CARD_ID.test(id);

/** What `bloom-cards-update` brings: the ones that pass, and the rest left out. */
export function readCards(payload: unknown): NamedCard[] {
	if (!Array.isArray(payload)) return [];
	return payload.flatMap((one: unknown) => {
		if (!isObject(one) || !isCardId(one.id)) return [];
		const found = validateCard(one.card);
		return found.ok ? [{ id: one.id, card: found.card }] : [];
	});
}
