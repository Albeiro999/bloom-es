export const NOTES_MAX_LENGTH = 5000;

export function clampNotes(text: string): string {
	const clamped = text.slice(0, NOTES_MAX_LENGTH);
	const last = clamped.charCodeAt(clamped.length - 1);
	// Don't leave half of a surrogate pair at the cut.
	return last >= 0xd800 && last <= 0xdbff ? clamped.slice(0, -1) : clamped;
}
