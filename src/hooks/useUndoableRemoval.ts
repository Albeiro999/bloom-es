import { useIsPresent } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** As long as the line of UndoBar.css. */
const UNDO_MS = 5000;

const settlers = new Set<() => void>();

/** Deletes at once what could still be undone: the window is about to close. */
export const settleRemovals = () => settlers.forEach((settle) => settle());

/**
 * Deletes only when it can no longer be undone: after a while, or when the list
 * goes away. Until then `removing` has what the list must hide.
 */
export function useUndoableRemoval(onRemove: (ids: string[]) => void) {
	const [removing, setRemoving] = useState<string[]>([]);
	const latest = useRef({ removing, onRemove });
	latest.current = { removing, onRemove };

	const settle = useCallback(() => {
		const { removing, onRemove } = latest.current;
		if (removing.length === 0) return;
		latest.current.removing = [];
		setRemoving([]);
		onRemove(removing);
	}, []);

	useEffect(() => {
		if (removing.length === 0) return;
		const timer = window.setTimeout(settle, UNDO_MS);
		return () => window.clearTimeout(timer);
	}, [removing, settle]);

	// Also as soon as its panel starts to leave.
	const present = useIsPresent();
	useLayoutEffect(() => {
		settlers.add(settle);
		return () => {
			settlers.delete(settle);
			settle();
		};
	}, [present, settle]);

	return {
		removing,
		remove: (id: string) => setRemoving((ids) => [...ids, id]),
		undo: () => setRemoving([])
	};
}
