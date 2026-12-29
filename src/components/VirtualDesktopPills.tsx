import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import type { DockSide } from "../dockGeometry";
import { wheelSteps } from "../hudSide";
import { t, useTranslation } from "../i18n";
import { listen } from "../tauriEvent";
import "./VirtualDesktopPills.css";

export interface VirtualDesktopsState {
	desktops: { id: string; index: number; name: string }[];
	active_index: number;
}

export function VirtualDesktopPills({
	side,
	onError
}: {
	side: DockSide;
	onError: (error: unknown) => void;
}) {
	useTranslation();
	const [state, setState] = useState<VirtualDesktopsState | null>(null);
	/** Only the newest answer counts. */
	const asked = useRef(0);
	/** Ahead of the drawing, for wheel events that come faster than it. */
	const latest = useRef(state);
	latest.current = state;
	const rest = useRef(0);
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let gone = false;
		const load = () => {
			const request = ++asked.current;
			void invoke<VirtualDesktopsState>("get_virtual_desktops")
				.then((value) => {
					if (!gone && request === asked.current) setState(value);
				})
				.catch((error) => console.warn("Could not list virtual desktops:", error));
		};
		const unlisten = listen<Partial<VirtualDesktopsState> | null>(
			"virtual-desktops-changed",
			({ payload }) => {
				if (!payload?.desktops) return load();
				asked.current++;
				setState(payload as VirtualDesktopsState);
			}
		);
		load();
		return () => {
			gone = true;
			void unlisten.then((stop) => stop());
		};
	}, []);

	const go = (index: number) => {
		const now = latest.current;
		if (!now || index === now.active_index) return;
		const before = now.active_index;
		latest.current = { ...now, active_index: index };
		asked.current++;
		setState(latest.current);
		void invoke("switch_virtual_desktop", { index }).catch((error) => {
			setState((current) => current && { ...current, active_index: before });
			onError(error);
		});
	};

	const shown = !!state?.desktops.length;
	// By hand: React's onWheel runs at the window's root, too late for the Dock's own listeners.
	const wheel = useRef((_: WheelEvent) => {});
	wheel.current = (e) => {
		e.stopPropagation();
		const [steps, left] = wheelSteps(rest.current, e.deltaY);
		rest.current = left;
		const now = latest.current;
		if (!steps || !now) return;
		// Up is positive there; down goes to the next desktop.
		const at = now.desktops.findIndex((desktop) => desktop.index === now.active_index);
		const next = now.desktops[at - Math.sign(steps)];
		if (next) go(next.index);
	};
	useEffect(() => {
		const root = rootRef.current;
		if (!root) return;
		const onWheel = (e: WheelEvent) => wheel.current(e);
		root.addEventListener("wheel", onWheel);
		return () => root.removeEventListener("wheel", onWheel);
	}, [shown]);

	if (!state || !shown) return null;

	return (
		<div
			ref={rootRef}
			className={`dock-desktops${side === "bottom" ? "" : " dock-desktops-side"}`}
			data-dock-room
			role="group"
			aria-label={t("dock5d.desktops.label")}
		>
			{state.desktops.map(({ id, index, name }) => {
				const active = index === state.active_index;
				const label = name || t("dock5d.desktops.number", { number: index + 1 });
				return (
					<button
						key={id}
						type="button"
						tabIndex={-1}
						className={`dock-desktop-pill${active ? " is-active" : ""}`}
						aria-current={active || undefined}
						aria-label={label}
						title={label}
						onClick={(e) => {
							e.stopPropagation();
							go(index);
						}}
					>
						<span>{side === "bottom" && name ? name : index + 1}</span>
					</button>
				);
			})}
		</div>
	);
}
