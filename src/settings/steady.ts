import { useRef } from "react";

type Call = (...args: unknown[]) => unknown;

const sameFields = (a: object, b: object) => {
	const names = Object.keys(a);
	return (
		names.length === Object.keys(b).length &&
		names.every((name) => Object.is(a[name as keyof typeof a], b[name as keyof typeof b]))
	);
};

/**
 * The same object while no value in it changes, for `memo` to tell. Its functions are
 * always the same ones, and do what those of the last render do: one whose answer is
 * drawn has to be asked through the store (useSettingStore.ts), not only through here.
 */
export function useSteady<T extends object>(next: T): T {
	const latest = useRef(next);
	latest.current = next;
	const calls = useRef<Record<string, Call>>({});
	const kept = useRef<T | null>(null);
	const steady = Object.fromEntries(
		Object.entries(next).map(([name, value]) => [
			name,
			typeof value === "function"
				? (calls.current[name] ??= (...args) =>
						(latest.current as Record<string, Call>)[name](...args))
				: value
		])
	) as T;
	if (!kept.current || !sameFields(kept.current, steady)) kept.current = steady;
	return kept.current;
}
