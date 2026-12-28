import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
	DndContext,
	PointerSensor,
	closestCenter,
	useSensor,
	useSensors,
	type DragEndEvent
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import {
	Bell,
	Coffee,
	Crop,
	LayoutGrid,
	Leaf,
	Lock,
	Mic,
	Minus,
	Moon,
	Plus,
	Power,
	RotateCw,
	Settings,
	SunMoon,
	Sunset,
	type LucideIcon
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { t, useTranslation } from "../i18n";
import { QUIET_DRAG } from "./quietDrag";
import { CONTROL_BUTTON_IDS, MAX_CONTROL_BUTTONS } from "./types";

type ButtonId = (typeof CONTROL_BUTTON_IDS)[number];

/** The same drawings the control center uses. */
const ICONS: Record<ButtonId, LucideIcon> = {
	focus: Moon,
	battery: Leaf,
	tray: LayoutGrid,
	bell: Bell,
	settings: Settings,
	restart: RotateCw,
	mic: Mic,
	awake: Coffee,
	dark: SunMoon,
	capture: Crop,
	lock: Lock,
	night: Sunset,
	power: Power
};

const COLUMNS = 4;
const STEPS: Record<string, number> = {
	ArrowRight: 1,
	ArrowLeft: -1,
	ArrowDown: COLUMNS,
	ArrowUp: -COLUMNS
};

const nameOf = (id: ButtonId) => t(`settings.plus.controls.names.${id}`);

function TileFace({ id, shown }: { id: ButtonId; shown: boolean }) {
	const Icon = ICONS[id];
	const Badge = shown ? Minus : Plus;
	return (
		<>
			<span className="control-tile-icon">
				<Icon size={16} strokeWidth={2.1} aria-hidden="true" />
				<span className="control-tile-badge">
					<Badge size={10} strokeWidth={3} aria-hidden="true" />
				</span>
			</span>
			<span className="control-tile-name">{nameOf(id)}</span>
		</>
	);
}

function ShownTile({
	id,
	onToggle,
	onStep
}: {
	id: ButtonId;
	onToggle: () => void;
	onStep: (step: number) => void;
}) {
	const { listeners, setNodeRef, node, transform, transition, isDragging } = useSortable({ id });
	// Settings scales with CSS zoom, and dnd-kit moves things in screen pixels.
	const zoom = node.current?.currentCSSZoom || 1;
	const onKeyDown = (e: KeyboardEvent) => {
		const step = STEPS[e.key];
		if (step) onStep(step);
		else if (e.key === "Delete" || e.key === "Backspace") onToggle();
		else return;
		e.preventDefault();
	};
	return (
		<li
			ref={setNodeRef}
			className={`control-tile${isDragging ? " is-dragging" : ""}`}
			style={{
				transform: transform
					? `translate(${transform.x / zoom}px, ${transform.y / zoom}px)`
					: undefined,
				transition
			}}
		>
			<button
				type="button"
				data-control={id}
				aria-pressed="true"
				title={t("settings.plus.controls.remove")}
				{...listeners}
				onKeyDown={onKeyDown}
				onClick={onToggle}
			>
				<TileFace id={id} shown />
			</button>
		</li>
	);
}

/** The control center's round buttons as they look there: drag to sort, click to add or take away. */
export function ControlButtons({
	value,
	onChange
}: {
	value: string;
	onChange: (ids: string[]) => void;
}) {
	useTranslation();
	const root = useRef<HTMLDivElement>(null);
	const changed = useRef<ButtonId | null>(null);
	const dragging = useRef(false);
	const [said, setSaid] = useState("");
	const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
	const shown = value.split(",").filter(Boolean) as ButtonId[];
	// Windows doesn't always let Night light be controlled.
	const [hasNight, setHasNight] = useState(false);
	useEffect(() => {
		invoke<{ night_light?: boolean | null }>("get_quick_state")
			.then((quick) => setHasNight(quick.night_light != null))
			.catch((e) => console.error("get_quick_state failed:", e));
	}, []);
	const rest = CONTROL_BUTTON_IDS.filter(
		(id) => !shown.includes(id) && (id !== "night" || hasNight)
	);
	const full = shown.length >= MAX_CONTROL_BUTTONS;

	// The keyboard stays on the button that moved, wherever it went.
	useEffect(() => {
		if (!changed.current) return;
		root.current?.querySelector<HTMLElement>(`[data-control="${changed.current}"]`)?.focus();
		changed.current = null;
	}, [value]);

	const apply = (id: ButtonId, next: ButtonId[]) => {
		changed.current = id;
		const place = next.indexOf(id);
		setSaid(
			place < 0
				? t("settings.plus.controls.removed", { name: nameOf(id) })
				: t("settings.plus.controls.placed", {
						name: nameOf(id),
						place: place + 1,
						total: next.length
					})
		);
		onChange(next);
	};
	const toggle = (id: ButtonId) =>
		apply(id, shown.includes(id) ? shown.filter((other) => other !== id) : [...shown, id]);
	const step = (id: ButtonId, by: number) => {
		const from = shown.indexOf(id);
		const to = from + by;
		if (to >= 0 && to < shown.length) apply(id, arrayMove(shown, from, to));
	};
	const onDragEnd = ({ active, over }: DragEndEvent) => {
		dragging.current = false;
		const from = shown.indexOf(active.id as ButtonId);
		const to = over ? shown.indexOf(over.id as ButtonId) : -1;
		if (to >= 0 && to !== from) apply(active.id as ButtonId, arrayMove(shown, from, to));
	};

	return (
		<div
			className="control-buttons"
			ref={root}
			// While dragging, Esc drops the button where it was instead of closing Settings.
			onKeyDown={(e) => {
				if (e.key === "Escape" && dragging.current) e.preventDefault();
			}}
		>
			<DndContext
				sensors={sensors}
				collisionDetection={closestCenter}
				accessibility={QUIET_DRAG}
				onDragStart={() => {
					dragging.current = true;
				}}
				onDragEnd={onDragEnd}
				onDragCancel={() => {
					dragging.current = false;
				}}
			>
				<SortableContext items={shown} strategy={rectSortingStrategy}>
					<ul className="control-tiles" aria-label={t("settings.plus.controls.shownLabel")}>
						{shown.map((id) => (
							<ShownTile
								key={id}
								id={id}
								onToggle={() => toggle(id)}
								onStep={(by) => step(id, by)}
							/>
						))}
						{Array.from({ length: MAX_CONTROL_BUTTONS - shown.length }, (_, i) => (
							<li key={i} className="control-tile is-free" aria-hidden="true">
								<span className="control-tile-icon" />
							</li>
						))}
					</ul>
				</SortableContext>
			</DndContext>
			{rest.length > 0 && (
				<ul className="control-tiles is-rest" aria-label={t("settings.plus.controls.hiddenLabel")}>
					{rest.map((id) => (
						<li key={id} className="control-tile">
							<button
								type="button"
								data-control={id}
								aria-pressed="false"
								disabled={full}
								title={t(full ? "settings.plus.controls.full" : "settings.plus.controls.add")}
								onClick={() => toggle(id)}
							>
								<TileFace id={id} shown={false} />
							</button>
						</li>
					))}
				</ul>
			)}
			<span className="visually-hidden" role="status">
				{said}
			</span>
		</div>
	);
}
