export const NOTES_MAX_LENGTH = 5000;

export function clampNotes(text: string): string {
	return text.slice(0, NOTES_MAX_LENGTH);
}
