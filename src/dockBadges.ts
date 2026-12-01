// Apps like WhatsApp, Discord or Gmail put the unread count in the window
// title. Only a few shapes count, so "Factura (2024).pdf" never gets a badge.
// Gmail writes thousands as "1,234" or "1.234". A file extension right after
// the closing parenthesis ("Teams (2).docx") means it is a file name, not a count.
const AT_START = /^\s*\((\d{1,3}(?:[.,]\d{3})*)\)(?!\.\w)/;
const AFTER_KNOWN_WORD =
	/\b(?:inbox|recibidos|bandeja de entrada|whatsapp|telegram|discord|slack|messenger|signal|teams)\s*\((\d{1,3}(?:[.,]\d{3})*)\)(?!\.\w)/i;

export function badgeFromTitle(title: string): number | null {
	const match = AT_START.exec(title) ?? AFTER_KNOWN_WORD.exec(title);
	const count = match ? Number(match[1].replace(/[.,]/g, "")) : 0;
	return count > 0 ? count : null;
}

export function badgeForApp(titles: string[]): number | null {
	let total = 0;
	for (const title of titles) total += badgeFromTitle(title) ?? 0;
	return total > 0 ? total : null;
}

export function formatBadge(count: number): string {
	return count > 99 ? "99+" : String(count);
}

export function parseBadges(raw: string | null): boolean {
	return raw === "true";
}
