import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * Whether the key belongs to an input method still composing (Chinese, Japanese,
 * Korean): its Enter, Escape and arrows choose the characters, not what is on
 * screen. 229 is the code of a key that the method has already taken.
 */
export function isImeComposing(event: KeyboardEvent | ReactKeyboardEvent): boolean {
	const { isComposing, keyCode } = "nativeEvent" in event ? event.nativeEvent : event;
	return isComposing || keyCode === 229;
}
