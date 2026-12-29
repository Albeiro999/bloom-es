import {
	Activity,
	Suspense,
	lazy,
	useEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { GripHorizontal, X } from "lucide-react";
import { readCards, type NamedCard } from "./bloomCardSchema";
import { BloomCard } from "./components/BloomCard";
import { Calendar } from "./components/Calendar";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useSettingBool, useSettingNumber, useSettingValue } from "./hooks/useSettingStore";
import { t, useTranslation } from "./i18n";
import { listen } from "./tauriEvent";
import { initTheme } from "./theme";
import {
	keepInside,
	parseWidgets,
	saveWidgets,
	unpinWidget,
	WIDGETS_KEY,
	type DesktopWidgetPlacement
} from "./Widgets.layout";
import { createRegionSender } from "./windowRegion";
import "./App.css";
import "./Widgets.css";

const WeatherPanel = lazy(async () => ({
	default: (await import("./components/WeatherPanel")).WeatherPanel
}));
const NotesPanel = lazy(async () => ({
	default: (await import("./components/NotesPanel")).NotesPanel
}));
const SystemPanel = lazy(async () => ({
	default: (await import("./components/SystemPanel")).SystemPanel
}));

/** How far an arrow key takes a widget. */
const STEP = 16;
/** What its shadow paints around it. */
const SHADOW = 24;

function useHidden() {
	const [hidden, setHidden] = useState(document.hidden);
	useEffect(() => {
		const changed = () => setHidden(document.hidden);
		document.addEventListener("visibilitychange", changed);
		return () => document.removeEventListener("visibilitychange", changed);
	}, []);
	return hidden;
}

function useCards() {
	const [cards, setCards] = useState<NamedCard[]>([]);
	useEffect(() => {
		let told = false;
		const stop = listen("bloom-cards-update", ({ payload }) => {
			told = true;
			setCards(readCards(payload));
		});
		// The ones that came before this window.
		void stop
			.then(() => invoke("get_bloom_cards"))
			.then((sent) => told || setCards(readCards(sent)))
			.catch(console.error);
		return () => void stop.then((off) => off());
	}, []);
	return cards;
}

function useSun() {
	const sun = useSettingBool("bloom-circadian-enabled", false);
	const weather = useSettingBool("bloom-weather-tint-enabled", false);
	useEffect(() => {
		if (!sun && !weather) return;
		let stop: (() => void) | undefined;
		let wanted = true;
		import("./circadian").then(({ followTheSun }) => {
			if (wanted) stop = followTheSun({ sun, weather });
		}, console.error);
		return () => {
			wanted = false;
			stop?.();
		};
	}, [sun, weather]);
}

function Month() {
	const mondayFirst = useSettingBool("bloom-calendar-monday-first", false);
	const [month, setMonth] = useState(() => new Date());
	return <Calendar month={month} mondayFirst={mondayFirst} onMonthChange={setMonth} />;
}

const nothing = () => {};

function Content({ widget, card }: { widget: DesktopWidgetPlacement; card?: NamedCard }) {
	switch (widget.kind) {
		case "weather":
			return (
				<WeatherPanel
					onOpenSettings={() => void invoke("open_settings_window").catch(console.error)}
				/>
			);
		case "calendar":
			return <Month />;
		case "notes":
			return <NotesPanel onPinChange={nothing} />;
		case "system":
			return <SystemPanel />;
		case "card":
			return card ? (
				<BloomCard spec={card.card} titled={false} />
			) : (
				<p className="widget-note">{t("platform6b.card.waiting", { id: widget.card_id! })}</p>
			);
	}
}

/** The frame of a widget: its row above moves it, with the pointer or the arrows. */
function Widget({
	widget,
	name,
	scale,
	hidden,
	onMove,
	onDrop,
	onRemove,
	children
}: {
	widget: DesktopWidgetPlacement;
	name: string;
	scale: number;
	hidden: boolean;
	/** Where it is being taken to, with nothing saved yet. */
	onMove: (x: number, y: number) => void;
	onDrop: (x: number, y: number) => void;
	onRemove: () => void;
	children: ReactNode;
}) {
	const { x, y, width, height } = widget;
	/** From the pointer to the corner of the widget. */
	const grip = useRef<{ x: number; y: number; moved?: boolean } | null>(null);

	const onPointerDown = (e: PointerEvent<HTMLElement>) => {
		if (e.button) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		grip.current = { x: x - e.clientX, y: y - e.clientY };
	};
	const onPointerMove = (e: PointerEvent) => {
		if (!grip.current) return;
		grip.current.moved = true;
		onMove(grip.current.x + e.clientX, grip.current.y + e.clientY);
	};
	/** Also when the system takes the pointer away: it stays where it was seen last. */
	const letGo = () => {
		if (grip.current?.moved) onDrop(x, y);
		grip.current = null;
	};
	const onKeyDown = (e: KeyboardEvent) => {
		const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
			e.key
		];
		if (!step) return;
		e.preventDefault();
		onDrop(x + step[0] * STEP, y + step[1] * STEP);
	};

	return (
		<section
			className="widget"
			data-kind={widget.kind}
			aria-label={name}
			style={{ left: x, top: y, width: width * scale, height: height * scale }}
		>
			<div className="widget-frame" style={{ zoom: scale, width, height }}>
				<header className="widget-bar">
					<button
						type="button"
						className="widget-move"
						aria-label={t("platform6b.widgets.move", { name })}
						onPointerDown={onPointerDown}
						onPointerMove={onPointerMove}
						onPointerUp={letGo}
						onPointerCancel={letGo}
						onKeyDown={onKeyDown}
					>
						<span>{name}</span>
						<GripHorizontal size={14} strokeWidth={2} aria-hidden="true" />
					</button>
					<button
						type="button"
						className="widget-remove"
						aria-label={t("platform6b.widgets.remove", { name })}
						title={t("platform6b.widgets.remove", { name })}
						onClick={onRemove}
					>
						<X size={13} strokeWidth={2.4} aria-hidden="true" />
					</button>
				</header>
				<div className="widget-body">
					{/* With nobody to see it, its timers and its listeners stop; what it had stays. */}
					<Activity mode={hidden ? "hidden" : "visible"}>
						<ErrorBoundary
							name={widget.id}
							fallback={<p className="widget-note">{t("platform6b.card.broken")}</p>}
						>
							<Suspense fallback={null}>{children}</Suspense>
						</ErrorBoundary>
					</Activity>
				</div>
			</div>
		</section>
	);
}

/** The panels of the Island that rest on the desktop, and the cards of other programs. */
export function Widgets() {
	useTranslation();
	useEffect(() => initTheme(), []);
	useSun();
	const raw = useSettingValue(WIDGETS_KEY, "[]");
	const scale = useSettingNumber("bloom-scale", 1);
	const hidden = useHidden();
	const cards = useCards();
	const [taken, setTaken] = useState<{ id: string; x: number; y: number } | null>(null);
	const [room, setRoom] = useState({ width: innerWidth, height: innerHeight });
	useEffect(() => {
		const changed = () => setRoom({ width: innerWidth, height: innerHeight });
		addEventListener("resize", changed);
		return () => removeEventListener("resize", changed);
	}, []);

	const kept = useMemo(() => parseWidgets(raw), [raw]);
	/** As they are seen: on a smaller display they come closer, but keep their place. */
	const widgets = useMemo(
		() =>
			kept.map((one) => {
				const { width, height } = one;
				const at = one.id === taken?.id ? taken : one;
				const box = { x: at.x, y: at.y, width: width * scale, height: height * scale };
				return { ...one, ...keepInside(box, room) };
			}),
		[kept, taken, scale, room]
	);

	const sendRegion = useMemo(
		() =>
			createRegionSender((rects) => {
				invoke("set_window_region", { rects, scale: window.devicePixelRatio }).catch(() => {});
			}),
		[]
	);
	useEffect(() => sendRegion.dispose, [sendRegion]);
	// Outside them the desktop takes the clicks. While one is moved, the whole window.
	useEffect(() => {
		sendRegion(
			taken
				? [{ x: 0, y: 0, ...room }]
				: widgets.map(({ x, y, width, height }) => ({
						x: x - SHADOW,
						y: y - SHADOW,
						width: width * scale + SHADOW * 2,
						height: height * scale + SHADOW * 2
					}))
		);
	}, [sendRegion, widgets, taken, room, scale]);

	const save = (next: DesktopWidgetPlacement[]) => saveWidgets(next).catch(console.error);

	return (
		<main className="widgets" aria-label={t("platform6b.widgets.label")}>
			{widgets.map((widget) => {
				const { id, kind, card_id } = widget;
				const card = kind === "card" ? cards.find((one) => one.id === card_id) : undefined;
				const name =
					kind === "card"
						? (card?.card.title ?? t("platform6b.widgets.card", { id: card_id! }))
						: t(`platform6b.widgets.kind.${kind}`);
				return (
					<Widget
						key={id}
						widget={widget}
						name={name}
						scale={scale}
						hidden={hidden}
						onMove={(x, y) => setTaken({ id, x, y })}
						onDrop={(x, y) => {
							const box = { x, y, width: widget.width * scale, height: widget.height * scale };
							const place = keepInside(box, room);
							setTaken({ id, ...place });
							void save(kept.map((one) => (one.id === id ? { ...one, ...place } : one))).finally(
								() => setTaken(null)
							);
						}}
						onRemove={() => void save(unpinWidget(kept, id))}
					>
						<Content widget={widget} card={card} />
					</Widget>
				);
			})}
		</main>
	);
}
