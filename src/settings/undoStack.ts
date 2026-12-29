export type Values = Record<string, string | null>;

interface Step {
	/** What each setting was worth before; null when it was not saved. */
	before: Values;
	at: number;
}

const LIMIT = 20;
/** Closer than this it is the same change: a theme saves several settings one by one. */
const TOGETHER = 400;
/** A slider keeps saving the same settings while it moves. */
const SAME_SLIDER = 1500;

/** What the user made, or what another part of Bloom keeps, has its own way back. */
const LEFT_OUT =
	/^bloom-(?:profile|dock-groups|dock-extras-custom|whats-new|weather-(?:city|lat|lon|ip)|settings-)/;

const sameKeys = (a: Values, b: Values) =>
	Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((key) => key in b);

/** The last changes made in Settings, to take them back one by one. */
export class UndoStack {
	private steps: Step[] = [];

	get size() {
		return this.steps.length;
	}

	/** `moving`: it comes from a slider, or from the color picker. */
	push(before: Values, at: number, moving = false) {
		const own = Object.fromEntries(Object.entries(before).filter(([key]) => !LEFT_OUT.test(key)));
		if (!Object.keys(own).length) return;
		const last = this.steps[this.steps.length - 1] as Step | undefined;
		const one = last && sameKeys(last.before, own) ? moving && SAME_SLIDER : TOGETHER;
		if (last && at - last.at < Number(one)) {
			// What it was before the first of them.
			last.before = { ...own, ...last.before };
			last.at = at;
			return;
		}
		this.steps.push({ before: own, at });
		if (this.steps.length > LIMIT) this.steps.shift();
	}

	pop(): Values | null {
		return this.steps.pop()?.before ?? null;
	}

	clear() {
		this.steps = [];
	}
}
