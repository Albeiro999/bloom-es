import { invoke } from "@tauri-apps/api/core";
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FLOWERS_KEY, parseFlowers } from "../bloomIcons/flowers";
import { parseIconStyle, parseIconTone } from "../dockIconStyle";
import { t, useTranslation } from "../i18n";
import type { IconLook } from "../search/ProgramIcon";
import { listen } from "../tauriEvent";
import { Presence } from "./Presence";
import "./AltTabOverlay.css";

export interface AltTabWindow {
	hwnd: number;
	title: string;
	exe: string;
	app_name: string;
	icon_url: string | null;
	thumb_url: string | null;
	minimized: boolean;
}

export interface AltTabState {
	windows: AltTabWindow[];
	at: number;
}

export function openSwitcher(payload: {
	windows: AltTabWindow[];
	selected_index: number;
}): AltTabState | null {
	const { windows, selected_index } = payload;
	if (!windows.length) return null;
	return { windows, at: Math.max(0, Math.min(windows.length - 1, selected_index)) };
}

export function stepSwitcher(state: AltTabState, delta: number): AltTabState {
	const count = state.windows.length;
	return { ...state, at: (((state.at + delta) % count) + count) % count };
}

export function rowStep(state: AltTabState, key: string, columns: number): number | null {
	if (key === "ArrowRight" || key === "Tab") return 1;
	if (key === "ArrowLeft") return -1;
	if (key === "ArrowDown") return state.at + columns < state.windows.length ? columns : 0;
	if (key === "ArrowUp") return state.at - columns >= 0 ? -columns : 0;
	return null;
}

// The catalog of Bloom icons is heavy: it only loads with the switcher.
const ProgramIcon = lazy(() =>
	import("../search/ProgramIcon").then((module) => ({ default: module.ProgramIcon }))
);

const idOf = (hwnd: number) => `alt-tab-${hwnd}`;

function Icon({ window: item, look }: { window: AltTabWindow; look: IconLook | null }) {
	return (
		<span className="alt-tab-icon">
			{look && (
				<Suspense fallback={null}>
					<ProgramIcon
						app={{
							name: item.app_name,
							path: item.exe,
							icon: item.icon_url,
							is_running: true,
							hwnd: item.hwnd
						}}
						look={look}
					/>
				</Suspense>
			)}
		</span>
	);
}

interface CardProps {
	window: AltTabWindow;
	look: IconLook | null;
	selected: boolean;
	onHover: () => void;
	onPick: () => void;
}

function Card({ window: item, look, selected, onHover, onPick }: CardProps) {
	const [failed, setFailed] = useState<string | null>(null);
	const thumb = item.thumb_url !== failed ? item.thumb_url : null;
	return (
		<div
			id={idOf(item.hwnd)}
			className={item.minimized ? "alt-tab-card is-minimized" : "alt-tab-card"}
			role="option"
			aria-selected={selected}
			onMouseMove={onHover}
			onClick={onPick}
		>
			<div className="alt-tab-head">
				<Icon window={item} look={look} />
				<span className="alt-tab-title">{item.title || item.app_name}</span>
			</div>
			<div className="alt-tab-view">
				{thumb ? (
					<img src={thumb} alt="" draggable={false} onError={() => setFailed(thumb)} />
				) : (
					<Icon window={item} look={look} />
				)}
				{item.minimized && (
					<span className="alt-tab-note">{t("dock5d.altTab.minimized")}</span>
				)}
			</div>
		</div>
	);
}

export function AltTabOverlay({ onOpen }: { onOpen: (open: boolean) => void }) {
	useTranslation();
	const [state, setState] = useState<AltTabState | null>(null);
	const [look, setLook] = useState<IconLook | null>(null);
	// A commit may arrive right after a show or a step, with no render in between.
	const stateRef = useRef<AltTabState | null>(null);
	// The last list shown, still drawn on the way out.
	const shownRef = useRef<AltTabState | null>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const onOpenRef = useRef(onOpen);
	onOpenRef.current = onOpen;
	if (state) shownRef.current = state;
	const open = state !== null;

	const apply = (next: AltTabState | null) => {
		stateRef.current = next;
		setState(next);
	};
	const close = () => {
		if (!stateRef.current) return;
		apply(null);
		// Never drawn, so there is no way out to wait for.
		if (!rootRef.current) onOpenRef.current(false);
	};
	const commit = () => {
		const current = stateRef.current;
		if (!current) return;
		const { hwnd } = current.windows[current.at];
		invoke("focus_window", { hwnd, toggle: false }).catch(console.error);
		close();
	};
	const step = (delta: number) => {
		if (stateRef.current) apply(stepSwitcher(stateRef.current, delta));
	};
	const select = (at: number) => {
		const current = stateRef.current;
		if (current && current.at !== at) apply({ ...current, at });
	};

	// Everything these use is a ref or a state setter, so the first ones stay good.
	useEffect(() => {
		const listeners = [
			listen<{ windows: AltTabWindow[]; selected_index: number }>(
				"alt-tab-show",
				({ payload }) => {
					const next = openSwitcher(payload);
					if (!next) return close();
					apply(next);
					onOpenRef.current(true);
				}
			),
			listen<{ delta: number }>("alt-tab-step", ({ payload }) => step(payload.delta)),
			listen("alt-tab-commit", commit),
			listen("alt-tab-cancel", close)
		];
		return () => {
			for (const listener of listeners) void listener.then((unlisten) => unlisten());
		};
	}, []);

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			const current = stateRef.current;
			if (!current) return;
			if (event.key === "Enter") commit();
			else if (event.key === "Escape") close();
			else {
				const cards = [...(panelRef.current?.children ?? [])] as HTMLElement[];
				const columns = cards.filter((card) => card.offsetTop === cards[0].offsetTop).length;
				const key = event.key === "Tab" && event.shiftKey ? "ArrowLeft" : event.key;
				const delta = rowStep(current, key, columns);
				if (delta === null) return;
				step(delta);
			}
			event.preventDefault();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open]);

	// Icons look as they do in the Dock.
	useEffect(() => {
		if (!open) return;
		let current = true;
		invoke<Record<string, string>>("get_custom_icons")
			.catch(() => ({}))
			.then((custom) => {
				if (!current) return;
				setLook({
					style: parseIconStyle(localStorage.getItem("bloom-dock-icon-style")),
					tone: parseIconTone(localStorage.getItem("bloom-dock-icon-tone")),
					custom,
					flowers: parseFlowers(localStorage.getItem(FLOWERS_KEY))
				});
			});
		return () => {
			current = false;
		};
	}, [open]);

	useLayoutEffect(() => {
		if (!state) return;
		panelRef.current?.children[state.at]?.scrollIntoView({ block: "nearest" });
	}, [state]);

	return (
		<Presence
			show={open}
			ms={120}
			onGone={() => {
				if (!stateRef.current) onOpenRef.current(false);
			}}
		>
			{(leave) => {
				const shown = shownRef.current!;
				return (
					<div
						ref={rootRef}
						className="alt-tab"
						{...leave}
						onClick={(event) => {
							if (event.target === event.currentTarget) close();
						}}
					>
						<div
							ref={panelRef}
							className="alt-tab-panel"
							role="listbox"
							aria-label={t("dock5d.altTab.label")}
							aria-activedescendant={idOf(shown.windows[shown.at].hwnd)}
						>
							{shown.windows.map((item, i) => (
								<Card
									key={item.hwnd}
									window={item}
									look={look}
									selected={i === shown.at}
									onHover={() => select(i)}
									onPick={() => {
										select(i);
										commit();
									}}
								/>
							))}
						</div>
					</div>
				);
			}}
		</Presence>
	);
}
