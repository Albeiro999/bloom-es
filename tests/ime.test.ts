import { expect, test } from "bun:test";
import { isImeComposing } from "../src/ime";

const key = (isComposing: boolean, keyCode: number) => ({ isComposing, keyCode }) as KeyboardEvent;

test("a key of the input method is not for Bloom, and any other is", () => {
	expect(isImeComposing(key(true, 13))).toBe(true);
	expect(isImeComposing(key(false, 229))).toBe(true);
	expect(isImeComposing(key(false, 13))).toBe(false);
	const react = { nativeEvent: key(true, 13), keyCode: 13 };
	expect(isImeComposing(react as unknown as React.KeyboardEvent)).toBe(true);
});
