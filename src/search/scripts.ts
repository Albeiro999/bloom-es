// Bloom Script Commands (B-83): the user's own scripts, from the folder of Bloom. Here they
// are only found and described. They run in the backend, and only with Enter or a click on
// their own row (`run` in Launcher.tsx).
import { plain } from "./math";
import { keywordScore, match, type Range } from "./rank";

export const SCRIPTS_KEY = "bloom-scripts-enabled";

export interface ScriptCommand {
	id: string;
	title: string;
	keywords: string[];
	/** What is done with what it writes: nothing, show it or copy it. */
	mode: "silent" | "toast" | "clipboard";
	/** What it asks for, if it does: "Nombre". */
	arg1?: string | null;
	filename: string;
	kind: "ps1" | "py" | "js" | "bat";
}

export interface ScriptRunResult {
	ok: boolean;
	stdout: string;
	stderr: string;
	exit_code: number;
}

export interface FoundScript {
	script: ScriptCommand;
	score: number;
	ranges: Range[];
	/** What was written after its name. */
	arg?: string;
}

/** What is typed starts words of its name: less than that only brings noise. */
const BY_WORDS = 0.75;

/** A script found by its title or its other names; what follows them is its argument. */
export function findScript(query: string, script: ScriptCommand): FoundScript | null {
	const { title, keywords, arg1 } = script;
	const typed = plain(query);
	if (arg1) {
		// The longest name first: "ip publica" before "ip".
		const names = [title, ...keywords].sort((a, b) => b.length - a.length);
		const name = names.find((one) => one.trim() && typed.startsWith(`${plain(one)} `));
		const arg = name && query.slice(name.length).trim();
		if (arg) return { script, score: 1, ranges: [], arg };
	}
	const own = match(query, title);
	if (own.score >= BY_WORDS) return { script, score: own.score, ranges: own.ranges };
	const score = keywordScore(query, `${title} ${keywords.join(" ")}`);
	return score ? { script, score, ranges: [] } : null;
}

/** What to do once it has run. */
export type ScriptOutcome =
	| { kind: "close" }
	| { kind: "copy"; text: string }
	| { kind: "show"; text: string }
	/** `text`: the first line of what it complained about, if it said anything. */
	| { kind: "failed"; code: number; text: string };

export function outcomeOf(mode: ScriptCommand["mode"], result: ScriptRunResult): ScriptOutcome {
	const said = result.stdout.trim();
	if (!result.ok) {
		const [text = ""] = (result.stderr.trim() || said).split(/\r?\n/);
		return { kind: "failed", code: result.exit_code, text };
	}
	// With nothing to show nor to copy, it is done.
	if (!said || mode === "silent") return { kind: "close" };
	return { kind: mode === "clipboard" ? "copy" : "show", text: said };
}
