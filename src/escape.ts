/** The view inside a panel that Escape closes first: the last one with `data-escape`, on
 * the button that leaves it. */
const innermost = () => {
	const exits = document.querySelectorAll<HTMLElement>("[data-escape]");
	return exits.length ? exits[exits.length - 1] : undefined;
};

type EscapeKey = Pick<KeyboardEvent, "key" | "isComposing" | "keyCode" | "defaultPrevented">;

/** What Escape does in the Island: leaves the inner view, goes back to the panel it was
 * opened from or folds the Island. Null when the key is not for it. */
export function escapeStep(
	e: EscapeKey,
	mode: string,
	open: boolean,
	exit: { click(): void } | undefined = innermost()
): "exit" | "back" | "fold" | null {
	// 229: a key the input method is still using.
	if (e.key !== "Escape" || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return null;
	// The search has its own.
	if (!open || mode === "search") return null;
	if (exit) {
		exit.click();
		return "exit";
	}
	return mode === "wifi" || mode === "bluetooth" ? "back" : "fold";
}
