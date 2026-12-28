import { useEffect, useRef, useState, type ReactNode, type TransitionEvent } from "react";

/** What the leaving element needs: CSS moves it by `data-leaving`, and says when it ended. */
export interface Leave {
	"data-leaving"?: "";
	onTransitionEnd?: (event: TransitionEvent) => void;
}

interface PresenceProps {
	show: boolean;
	/** What its way out lasts, in ms: it goes then even if no transition ran. */
	ms: number;
	onGone?: () => void;
	children: (leave: Leave) => ReactNode;
}

/** Keeps something drawn until its way out ends. It is all CSS: `@starting-style` for
 * the way in and `[data-leaving]` for the way out, so it turns back halfway. */
export function Presence({ show, ms, onGone, children }: PresenceProps) {
	const [drawn, setDrawn] = useState(show);
	if (show && !drawn) setDrawn(true);
	const leaving = drawn && !show;
	const gone = useRef(onGone);
	gone.current = onGone;
	const finish = () => {
		setDrawn(false);
		gone.current?.();
	};
	useEffect(() => {
		if (!leaving) return;
		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const timer = setTimeout(finish, still ? 0 : ms + 80);
		return () => clearTimeout(timer);
	}, [leaving]);
	if (!show && !drawn) return null;
	return children(
		leaving
			? {
					"data-leaving": "",
					onTransitionEnd: (event) => {
						if (event.target === event.currentTarget) finish();
					}
				}
			: {}
	);
}
