// Fills the one template of the site (index.html) with the words of a language. vite.config.ts
// does it for each page, and tests/web.test.ts checks that no marker is left.

/** What this release has: a command or a file that is not there is never offered. */
export interface Offer {
	winget: boolean;
	portable: boolean;
}

export function render(template: string, words: object, { winget, portable }: Offer): string {
	let html = template;
	// <!--winget-->…<!--/winget--> stays only when there is winget.
	for (const [name, on] of Object.entries({ winget, portable, noportable: !portable }))
		html = html.replace(
			new RegExp(`<!--${name}-->([\\s\\S]*?)<!--/${name}-->`, "g"),
			on ? "$1" : ""
		);
	return html.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
		const value = (words as Record<string, unknown>)[key];
		if (typeof value !== "string") throw new Error(`web/index.html: no text for {{${key}}}`);
		return value;
	});
}
