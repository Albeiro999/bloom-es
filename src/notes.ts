// The quick note is saved as plain text, with tasks as "[ ] " or "[x] " at the
// start of a line. While it is edited each checkbox is one character, so the
// caret goes over it in one step.
export const NOTES_MAX_LENGTH = 5000;

const OPEN = "☐";
const DONE = "☑";
/** A space as wide as a digit: room after the box that is drawn. */
const GAP = "\u2007";
const TASK = /^([ \t]*)([☐☑])\s?/;

export function clampNotes(text: string): string {
	const clamped = text.slice(0, NOTES_MAX_LENGTH);
	const last = clamped.charCodeAt(clamped.length - 1);
	// Don't leave half of a surrogate pair at the cut.
	return last >= 0xd800 && last <= 0xdbff ? clamped.slice(0, -1) : clamped;
}

export function toEditor(saved: string): string {
	return saved.replace(
		/^([ \t]*)\[([ xX])\] /gm,
		(_, indent: string, mark: string) => `${indent}${mark === " " ? OPEN : DONE}${GAP}`
	);
}

export function toSaved(text: string): string {
	return text.replace(
		/^([ \t]*)([☐☑])[^\S\n]?/gm,
		(_, indent: string, box: string) => `${indent}[${box === OPEN ? " " : "x"}] `
	);
}

export interface NoteLine {
	/** Where the line starts in the text. */
	start: number;
	/** Spaces before the checkbox. */
	indent: string;
	/** The checkbox and its gap; empty in a line that is not a task. */
	box: string;
	done: boolean;
	text: string;
}

export function noteLines(text: string): NoteLine[] {
	let start = 0;
	return text.split("\n").map((line) => {
		const [prefix, indent, mark] = TASK.exec(line) ?? ["", "", ""];
		const at = start;
		start += line.length + 1;
		return {
			start: at,
			indent,
			box: prefix.slice(indent.length),
			done: mark === DONE,
			text: line.slice(prefix.length)
		};
	});
}

/** A replacement of text[start, end) by `insert`, made with the field's own undo. */
export interface NotesEdit {
	start: number;
	end: number;
	insert: string;
}

export function applyEdit(text: string, edit: NotesEdit): string {
	return text.slice(0, edit.start) + edit.insert + text.slice(edit.end);
}

/** Flips the checkbox of a line between open and done. */
export function toggleTask({ start, indent, done }: NoteLine): NotesEdit {
	const box = start + indent.length;
	return { start: box, end: box + 1, insert: done ? OPEN : DONE };
}

/** "- ", "[] ", "[ ] " or "[x] " just typed at the start of a line becomes a checkbox. */
export function typedTask(text: string, caret: number): NotesEdit | null {
	const start = text.lastIndexOf("\n", caret - 1) + 1;
	const match = /^([ \t]*)(?:-|\[([ xX]?)\]) $/.exec(text.slice(start, caret));
	if (!match) return null;
	const box = /x/i.test(match[2] ?? "") ? DONE : OPEN;
	return { start: start + match[1].length, end: caret, insert: box + GAP };
}

/** A new empty task: in the caret's line when nothing is written there, or below it. */
export function addTask(text: string, caret: number): NotesEdit {
	const start = text.lastIndexOf("\n", caret - 1) + 1;
	const next = text.indexOf("\n", caret);
	const end = next === -1 ? text.length : next;
	const empty = text.slice(start, end).trim() === "";
	return empty
		? { start, end, insert: OPEN + GAP }
		: { start: end, end, insert: `\n${OPEN}${GAP}` };
}

/** Enter in a task opens the next one; in an empty task it ends the list. */
export function nextTask(text: string, caret: number): NotesEdit | null {
	const start = text.lastIndexOf("\n", caret - 1) + 1;
	const end = text.indexOf("\n", caret);
	const line = text.slice(start, end === -1 ? undefined : end);
	const match = TASK.exec(line);
	if (!match || caret < start + match[0].length) return null;
	if (line.length === match[0].length) return { start, end: caret, insert: "" };
	return { start: caret, end: caret, insert: `\n${match[1]}${OPEN}${GAP}` };
}

/** Backspace right after a checkbox takes all of it away. */
export function dropTask(text: string, caret: number): NotesEdit | null {
	const start = text.lastIndexOf("\n", caret - 1) + 1;
	const match = TASK.exec(text.slice(start, caret));
	if (!match || start + match[0].length !== caret) return null;
	return { start: start + match[1].length, end: caret, insert: "" };
}
