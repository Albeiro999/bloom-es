import { m, useIsPresent } from "framer-motion";
import { ImagePlus, Search } from "lucide-react";
import {
	memo,
	useDeferredValue,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type MouseEvent as ReactMouseEvent
} from "react";
import { PETAL_COLORS, REAL_ICON, type FlowerChoice } from "../bloomIcons/flowers";
import {
	BLOOM_APPS,
	BLOOM_GROUPS,
	bloomLook,
	findFlowers,
	programKey,
	type BloomLook
} from "../bloomIcons/match";
import type { BloomApp } from "../bloomIcons/types";
import { layoutRect } from "../dockGeometry";
import type { BloomIconTone } from "../dockIconStyle";
import { useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import type { RegionRect } from "../windowRegion";
import { BloomBadge } from "./BloomBadge";
import "./FlowerPicker.css";

interface FlowerPickerProps {
	name: string;
	path: string;
	/** The program's real icon. */
	icon?: string | null;
	tone: BloomIconTone;
	choice: FlowerChoice;
	onChange: (choice: FlowerChoice) => void;
	/** Shown with an image of the user's instead of a flower. */
	image: boolean;
	onImage: () => void;
	/** Center of the icon it opens from, and distance from the window's bottom, in window pixels. */
	x: number;
	bottom: number;
	/** Brings the keyboard to the dock and calls back once it is there; returns what gives it back. */
	borrowKeyboard: (focus: () => void) => () => void;
	onClose: () => void;
	/** Its box, for the dock's click area. */
	onLayout: (rect: RegionRect) => void;
}

const MARGIN = 8;
const WIDTH = 340;
const GROUPS = Object.entries(BLOOM_GROUPS);
/** Groups drawn with the picker: they fill it. The others follow once it is open. */
const GROUPS_AT_FIRST = 2;

const nameOf = (app: BloomApp) => {
	const known = app.names[0].replace(/^=/, "");
	return known.charAt(0).toUpperCase() + known.slice(1);
};

/** A symbol of the catalog. There are hundreds: only the ones that change are drawn again. */
const Flower = memo(function Flower(props: { app: BloomApp; tone: BloomIconTone; on: boolean }) {
	return <Cell {...props} symbol={props.app.id} label={nameOf(props.app)} look={props} />;
});

function Cell({
	symbol,
	label,
	look,
	icon,
	tone,
	on
}: {
	symbol?: string;
	label: string;
	look: BloomLook;
	icon?: string | null;
	tone: BloomIconTone;
	on: boolean;
}) {
	return (
		<button
			type="button"
			className="flower-cell"
			data-symbol={symbol}
			title={label}
			aria-label={label}
			aria-pressed={on}
		>
			<BloomBadge look={look} icon={icon} tone={tone} />
		</button>
	);
}

/** Gives a program's Bloom icon the symbol and the petals the user likes. Every
 * choice shows at once in the Dock. */
export function FlowerPicker({
	name,
	path,
	icon,
	tone,
	choice,
	onChange,
	image,
	onImage,
	x,
	bottom,
	borrowKeyboard,
	onClose,
	onLayout
}: FlowerPickerProps) {
	const { t } = useTranslation();
	const id = useId();
	const present = useIsPresent();
	const rootRef = useRef<HTMLDivElement>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState("");
	// Typing never waits for what it finds.
	const shown = useDeferredValue(query).trim();
	const [groups, setGroups] = useState(0);

	// Over the icon and inside the window.
	const left = Math.max(MARGIN, Math.min(x - WIDTH / 2, window.innerWidth - WIDTH - MARGIN));

	// One group at a time, in between frames, so none is late.
	useEffect(() => {
		if (groups === 0 || groups >= GROUPS.length) return;
		const next = requestIdleCallback(() => setGroups(groups + 1));
		return () => cancelIdleCallback(next);
	}, [groups]);

	useEffect(() => {
		if (present) return borrowKeyboard(() => searchRef.current?.focus());
	}, [present]);

	useLayoutEffect(() => onLayout(layoutRect(rootRef.current!)), [left, bottom]);

	const onKeyDown = (e: KeyboardEvent) => {
		if (isImeComposing(e)) return;
		const active = document.activeElement as HTMLElement;
		const search = searchRef.current!;
		const cells = [...listRef.current!.querySelectorAll<HTMLElement>(".flower-cell")];
		const at = cells.indexOf(active);
		// Its three parts, from top to bottom: Tab goes around them.
		const color = rootRef.current!.querySelector<HTMLElement>(".flower-colors :checked");
		const parts = [color, search, cells.find((cell) => cell.ariaPressed === "true") ?? cells[0]];
		const part = at >= 0 ? 2 : active === search ? 1 : 0;
		let next: HTMLElement | null | undefined;

		if (e.key === "Escape") {
			if (query) setQuery("");
			else onClose();
		} else if (e.key === "Tab") {
			next = parts[(part + (e.shiftKey ? 2 : 1)) % 3] ?? color;
		} else if (e.key === "Enter" && active === search) {
			// The first one found, or into the flowers when nothing was typed.
			if (query) cells[0]?.click();
			else next = cells[0];
		} else if (e.key === "ArrowDown" && at < 0) {
			next = part === 0 ? search : cells[0];
		} else if (e.key === "ArrowUp" && active === search) {
			next = color;
		} else if (at >= 0 && e.key === "ArrowRight") {
			next = cells[at + 1];
		} else if (at >= 0 && e.key === "ArrowLeft") {
			next = cells[at - 1];
		} else if (at >= 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
			// The nearest one of the next row, which may be in another group.
			const down = e.key === "ArrowDown";
			const beyond = (down ? cells.slice(at) : cells.slice(0, at).reverse()).filter((cell) =>
				down ? cell.offsetTop > active.offsetTop : cell.offsetTop < active.offsetTop
			);
			const away = (cell: HTMLElement) => Math.abs(cell.offsetLeft - active.offsetLeft);
			next = beyond
				.filter((cell) => cell.offsetTop === beyond[0].offsetTop)
				.sort((a, b) => away(a) - away(b))[0];
			if (!next && !down) next = search;
		} else {
			// Typing goes to the search from anywhere in the picker.
			const types = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey;
			if (types) search.focus();
			return;
		}
		e.preventDefault();
		next?.focus();
	};

	useEffect(() => {
		if (!present) return;
		// Presses outside the dock's window reach it as "dock-dismiss-menu".
		const onMouseDown = (e: MouseEvent) => {
			if (!rootRef.current!.contains(e.target as Node)) onClose();
		};
		window.addEventListener("mousedown", onMouseDown);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mousedown", onMouseDown);
			window.removeEventListener("keydown", onKeyDown);
		};
	});

	const pick = (e: ReactMouseEvent) => {
		const cell = (e.target as Element).closest<HTMLElement>(".flower-cell");
		if (cell && "image" in cell.dataset) onImage();
		else if (cell) onChange({ ...choice, symbol: cell.dataset.symbol });
	};

	const grid = (apps: readonly BloomApp[]) => (
		<div className="flower-grid">
			{apps.map((app) => (
				<Flower key={app.id} app={app} tone={tone} on={!image && choice.symbol === app.id} />
			))}
		</div>
	);
	const found = shown ? findFlowers(shown) : [];
	const program = programKey(name);
	const known = BLOOM_APPS.some((app) => app.id === choice.symbol);
	/** Its own flowers, with the petals chosen: the ones it goes back to and, without
	 * looking for it below, the symbol it has now. */
	const own: [string | undefined, string][] = [
		[undefined, t("flowers.auto")],
		[REAL_ICON, t("flowers.real")]
	];
	if (known) own.push([choice.symbol, nameOf(BLOOM_APPS.find((app) => app.id === choice.symbol)!)]);

	return (
		<div
			ref={rootRef}
			className="flower-picker"
			role="dialog"
			aria-label={t("flowers.title", { name })}
			style={{
				left,
				bottom,
				width: WIDTH,
				maxHeight: `calc(100vh - ${bottom + MARGIN}px)`,
				pointerEvents: present ? undefined : "none"
			}}
			onClick={(e) => e.stopPropagation()}
		>
			<m.div
				className="flower-panel"
				style={{ transformOrigin: `${x - left}px calc(100% + ${MARGIN}px)` }}
				initial={{ opacity: 0, scale: 0.94, y: 4 }}
				animate={{ opacity: 1, scale: 1, y: 0 }}
				exit={{ opacity: 0, transition: { duration: 0.11 } }}
				transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
				onAnimationComplete={() => setGroups((n) => n || GROUPS_AT_FIRST)}
			>
				<header className="flower-head">
					<BloomBadge look={bloomLook(name, path, { [program]: choice })} icon={icon} tone={tone} />
					<div>
						<h2>{name}</h2>
						<div className="flower-colors" role="radiogroup" aria-label={t("flowers.color")}>
							{["", ...Object.keys(PETAL_COLORS)].map((color) => (
								<label key={color} title={t(`flowers.colors.${color || "auto"}`)}>
									<input
										type="radio"
										name={`${id}color`}
										aria-label={t(`flowers.colors.${color || "auto"}`)}
										checked={(choice.color ?? "") === color}
										onChange={() => onChange({ ...choice, color: color || undefined })}
									/>
									<span
										style={
											color
												? { background: `linear-gradient(135deg, ${PETAL_COLORS[color].colors})` }
												: undefined
										}
									/>
								</label>
							))}
						</div>
					</div>
				</header>
				<label className="flower-search">
					<Search size={14} strokeWidth={2} aria-hidden="true" />
					<input
						ref={searchRef}
						value={query}
						placeholder={t("flowers.search", { count: BLOOM_APPS.length })}
						aria-label={t("flowers.search", { count: BLOOM_APPS.length })}
						spellCheck={false}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</label>
				<div ref={listRef} className="flower-list" onClick={pick}>
					{shown ? (
						found.length > 0 ? (
							grid(found)
						) : (
							<p className="flower-none">{t("flowers.none")}</p>
						)
					) : (
						<>
							<section className="flower-group">
								<h3>{t("flowers.own")}</h3>
								<div className="flower-grid">
									{own.map(([symbol, label]) => (
										<Cell
											key={symbol ?? "auto"}
											symbol={symbol}
											label={label}
											look={bloomLook(name, path, { [program]: { ...choice, symbol } })}
											icon={icon}
											tone={tone}
											on={!image && choice.symbol === symbol}
										/>
									))}
									{/* One more cell, for the arrows and Tab. */}
									<button
										type="button"
										className="flower-cell flower-image"
										data-image=""
										aria-pressed={image}
									>
										<ImagePlus size={15} strokeWidth={1.75} aria-hidden="true" />
										{t("wire3c.dock.ownImage")}
									</button>
								</div>
							</section>
							{GROUPS.slice(0, Math.max(groups, GROUPS_AT_FIRST)).map(([group, apps]) => (
								<section className="flower-group" key={group}>
									<h3>{t(`flowers.groups.${group}`)}</h3>
									{grid(apps)}
								</section>
							))}
						</>
					)}
				</div>
			</m.div>
		</div>
	);
}
