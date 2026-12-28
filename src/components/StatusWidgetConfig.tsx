import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
	DndContext,
	DragOverlay,
	PointerSensor,
	useSensor,
	useSensors,
	useDroppable,
	useDraggable,
	rectIntersection,
	type DragEndEvent,
	type DragStartEvent
} from "@dnd-kit/core";
import {
	SortableContext,
	horizontalListSortingStrategy,
	useSortable,
	arrayMove
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { QUIET_DRAG } from "../settings/quietDrag";
import {
	CloudSun,
	BatteryFull,
	CalendarDays,
	Cpu,
	MemoryStick,
	HardDrive,
	ArrowUpDown,
	Keyboard,
	X,
	ArrowLeftRight,
	ChevronUp,
	ChevronDown
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { t, useTranslation } from "../i18n";

export interface WidgetConfig {
	left: string[];
	right: string[];
}

interface WidgetDef {
	id: string;
	labelKey: string;
	icon: ComponentType<SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }>;
	color: string;
}

const WIDGET_DEFS: WidgetDef[] = [
	{ id: "date", labelKey: "settings.widgets.date", icon: CalendarDays, color: "currentColor" },
	{ id: "weather", labelKey: "settings.widgets.weather", icon: CloudSun, color: "currentColor" },
	{ id: "battery", labelKey: "settings.widgets.battery", icon: BatteryFull, color: "currentColor" },
	{ id: "cpu", labelKey: "settings.widgets.cpu", icon: Cpu, color: "currentColor" },
	{ id: "ram", labelKey: "settings.widgets.ram", icon: MemoryStick, color: "currentColor" },
	{ id: "disk", labelKey: "settings.widgets.disk", icon: HardDrive, color: "currentColor" },
	{ id: "net", labelKey: "settings.widgets.net", icon: ArrowUpDown, color: "currentColor" },
	{ id: "keyboard", labelKey: "settings.widgets.keyboard", icon: Keyboard, color: "currentColor" }
];

const DEFAULT_CONFIG: WidgetConfig = {
	left: ["weather"],
	right: ["battery"]
};

const MAX_PER_ZONE = 2;

/* ── Pool chip: click it or drag it to a side ── */
function PoolChip({ id, onAdd }: { id: string; onAdd?: () => void }) {
	const def = WIDGET_DEFS.find((w) => w.id === id)!;
	useTranslation();
	const { listeners, setNodeRef, isDragging } = useDraggable({ id });
	const Icon = def.icon;
	return (
		<button
			type="button"
			ref={setNodeRef}
			data-widget={id}
			className={`widget-pill widget-pill--available ${isDragging ? "dragging" : ""}`}
			disabled={!onAdd}
			onClick={onAdd}
			{...listeners}
		>
			<Icon size={12} strokeWidth={2} style={{ color: def.color }} />
			<span>{t(def.labelKey)}</span>
		</button>
	);
}

/*
 * Settings applies the interface scale with CSS `zoom` on its container, but
 * dnd-kit measures rects and pointer movement in on-screen pixels, which
 * already include that zoom. A transform set inside the zoomed tree is zoomed
 * again, so it is divided by the zoom here, and the drag overlay is portalled
 * out of the tree (see StatusWidgetConfig).
 */
const CssZoomContext = createContext(1);

/* ── Sortable placed chip ── */
function SortablePlacedChip({
	id,
	idx,
	total,
	onSwap,
	onRemove,
	onMove
}: {
	id: string;
	idx: number;
	total: number;
	onSwap: (id: string) => void;
	onRemove: (id: string) => void;
	onMove: (id: string, dir: -1 | 1) => void;
}) {
	const def = WIDGET_DEFS.find((w) => w.id === id)!;
	useTranslation();
	const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
	const zoom = useContext(CssZoomContext);

	const style = {
		transform: CSS.Transform.toString(
			transform && { ...transform, x: transform.x / zoom, y: transform.y / zoom }
		),
		transition,
		opacity: isDragging ? 0.4 : 1,
		zIndex: isDragging ? 50 : ("auto" as const)
	};

	const Icon = def.icon;
	/** What a button does; for the screen reader, also to which one. */
	const says = (does: string) => ({ title: does, "aria-label": `${does}: ${t(def.labelKey)}` });

	return (
		<div
			ref={setNodeRef}
			style={style}
			data-widget={id}
			className={`widget-pill widget-pill--placed ${isDragging ? "dragging" : ""}`}
		>
			<div {...listeners} className="widget-pill-drag-handle">
				<Icon size={12} strokeWidth={2} style={{ color: def.color }} />
				<span>{t(def.labelKey)}</span>
			</div>
			<div className="widget-pill-btns">
				{idx > 0 && (
					<button
						className="widget-pill-btn"
						{...says(t("common.moveEarlier"))}
						onClick={() => onMove(id, -1)}
					>
						<ChevronUp size={9} />
					</button>
				)}
				{idx < total - 1 && (
					<button
						className="widget-pill-btn"
						{...says(t("common.moveLater"))}
						onClick={() => onMove(id, 1)}
					>
						<ChevronDown size={9} />
					</button>
				)}
				<button
					className="widget-pill-btn"
					{...says(t("common.swapSide"))}
					onClick={() => onSwap(id)}
				>
					<ArrowLeftRight size={9} />
				</button>
				<button
					className="widget-pill-btn widget-pill-btn--x"
					{...says(t("common.remove"))}
					onClick={() => onRemove(id)}
				>
					<X size={10} />
				</button>
			</div>
		</div>
	);
}

/* ── Droppable zone ── */
function DropZone({
	id,
	side,
	items,
	onSwap,
	onRemove,
	onMove
}: {
	id: string;
	side: "left" | "right";
	items: string[];
	onSwap: (id: string) => void;
	onRemove: (id: string) => void;
	onMove: (id: string, dir: -1 | 1) => void;
}) {
	const { setNodeRef, isOver } = useDroppable({ id });
	useTranslation();
	return (
		<div
			ref={setNodeRef}
			className={`widget-config-zone ${isOver ? "widget-config-zone--over" : ""}`}
		>
			<span className="widget-config-side">
				{side === "left" ? t("common.left") : t("common.right")}
			</span>
			<div className="widget-config-chips">
				<SortableContext items={items} strategy={horizontalListSortingStrategy}>
					{items.length > 0 ? (
						items.map((itemId, i) => (
							<SortablePlacedChip
								key={itemId}
								id={itemId}
								idx={i}
								total={items.length}
								onSwap={onSwap}
								onRemove={onRemove}
								onMove={onMove}
							/>
						))
					) : (
						<span className="widget-config-empty">{t("common.dropHere")}</span>
					)}
				</SortableContext>
			</div>
		</div>
	);
}

/* ── Main component ── */
interface StatusWidgetConfigProps {
	value: WidgetConfig;
	onChange: (config: WidgetConfig) => void;
}

export function StatusWidgetConfig({ value, onChange }: StatusWidgetConfigProps) {
	const [config, setConfig] = useState<WidgetConfig>(() => value || DEFAULT_CONFIG);
	const [activeId, setActiveId] = useState<string | null>(null);
	const [zoom, setZoom] = useState(1);
	const containerRef = useRef<HTMLDivElement>(null);
	const draggedFromZone = useRef<"left" | "right" | null>(null);
	const changed = useRef<string | null>(null);

	useEffect(() => {
		setConfig(value || DEFAULT_CONFIG);
	}, [value]);

	const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

	const allPlaced = new Set([...config.left, ...config.right]);
	const pool = WIDGET_DEFS.filter((w) => !allPlaced.has(w.id)).map((w) => w.id);

	const emit = (next: WidgetConfig, id: string) => {
		changed.current = id;
		setConfig(next);
		onChange(next);
	};

	// The keyboard stays on the widget that changed, wherever it went.
	useEffect(() => {
		const id = changed.current;
		changed.current = null;
		containerRef.current
			?.querySelector<HTMLElement>(`button[data-widget="${id}"], [data-widget="${id}"] button`)
			?.focus();
	}, [config]);

	const roomy = (["left", "right"] as const).find((side) => config[side].length < MAX_PER_ZONE);
	const add = (side: "left" | "right", id: string) =>
		emit({ ...config, [side]: [...config[side], id] }, id);

	const remove = (id: string) => {
		emit(
			{
				left: config.left.filter((x) => x !== id),
				right: config.right.filter((x) => x !== id)
			},
			id
		);
	};

	const swapSide = (id: string) => {
		if (config.left.includes(id)) {
			if (config.right.length >= MAX_PER_ZONE) return;
			emit({ left: config.left.filter((x) => x !== id), right: [...config.right, id] }, id);
		} else {
			if (config.left.length >= MAX_PER_ZONE) return;
			emit({ right: config.right.filter((x) => x !== id), left: [...config.left, id] }, id);
		}
	};

	const moveInSide = (id: string, dir: -1 | 1) => {
		for (const side of ["left", "right"] as const) {
			const arr = config[side];
			const idx = arr.indexOf(id);
			if (idx === -1) continue;
			const swap = idx + dir;
			if (swap < 0 || swap >= arr.length) return;
			emit({ ...config, [side]: arrayMove(arr, idx, swap) }, id);
			return;
		}
	};

	const getZoneOf = (itemId: string): "left" | "right" | "pool" | null => {
		if (config.left.includes(itemId)) return "left";
		if (config.right.includes(itemId)) return "right";
		if (pool.includes(itemId)) return "pool";
		return null;
	};

	const handleDragStart = useCallback(
		(event: DragStartEvent) => {
			const id = event.active.id as string;
			setActiveId(id);
			setZoom(containerRef.current?.currentCSSZoom || 1);
			const zone = getZoneOf(id);
			draggedFromZone.current = zone === "pool" ? null : (zone as "left" | "right" | null);
		},
		[config, pool]
	);

	const handleDragEnd = useCallback(
		(event: DragEndEvent) => {
			const { active, over } = event;
			setActiveId(null);
			if (!over) return;

			const itemId = active.id as string;
			const overId = over.id as string;
			const sourceZone = draggedFromZone.current;
			const isPoolItem = pool.includes(itemId);

			// Determine target zone
			let targetZone: "left" | "right" | null = null;
			if (overId === "zone-left" || overId === "zone-right") {
				targetZone = overId === "zone-left" ? "left" : "right";
			} else if (config.left.includes(overId)) {
				targetZone = "left";
			} else if (config.right.includes(overId)) {
				targetZone = "right";
			}

			// Pool item → add to zone
			if (isPoolItem && targetZone) {
				if (config[targetZone].length >= MAX_PER_ZONE) return;
				add(targetZone, itemId);
				return;
			}

			// Zone item → reorder or move
			if (sourceZone && targetZone) {
				if (sourceZone === targetZone) {
					// Reorder within zone
					const arr = config[sourceZone];
					const oldIdx = arr.indexOf(itemId);
					const newIdx = arr.indexOf(overId);
					if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
						emit({ ...config, [sourceZone]: arrayMove(arr, oldIdx, newIdx) }, itemId);
					}
				} else {
					// Move between zones
					if (config[targetZone].length >= MAX_PER_ZONE) return;
					const newSource = config[sourceZone].filter((x) => x !== itemId);
					const targetArr = [...config[targetZone]];
					const insertIdx = targetArr.indexOf(overId);
					if (insertIdx >= 0) {
						targetArr.splice(insertIdx, 0, itemId);
					} else {
						targetArr.push(itemId);
					}
					emit({ ...config, [sourceZone]: newSource, [targetZone]: targetArr }, itemId);
				}
				return;
			}

			// Pool item missed all zones — check pointer overlap for empty zones
			if (isPoolItem && !targetZone && active.rect.current.initial) {
				const rect = active.rect.current.initial;
				const delta = event.delta;
				const cx = rect.left + rect.width / 2 + delta.x;
				const cy = rect.top + rect.height / 2 + delta.y;

				for (const side of ["left", "right"] as const) {
					if (config[side].length >= MAX_PER_ZONE) continue;
					const el = document.getElementById(`zone-${side}`);
					if (!el) continue;
					const r = el.getBoundingClientRect();
					if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
						add(side, itemId);
						return;
					}
				}
			}
		},
		[config, pool]
	);

	const activeDef = activeId ? WIDGET_DEFS.find((w) => w.id === activeId) : null;
	useTranslation();

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={rectIntersection}
			accessibility={QUIET_DRAG}
			onDragStart={handleDragStart}
			onDragEnd={handleDragEnd}
		>
			<CssZoomContext.Provider value={zoom}>
				<div className="widget-config" ref={containerRef}>
					<DropZone
						id="zone-left"
						side="left"
						items={config.left}
						onSwap={swapSide}
						onRemove={remove}
						onMove={moveInSide}
					/>
					<DropZone
						id="zone-right"
						side="right"
						items={config.right}
						onSwap={swapSide}
						onRemove={remove}
						onMove={moveInSide}
					/>

					{pool.length > 0 && (
						<div className="widget-config-pool">
							<div className="widget-config-pool-chips">
								{pool.map((id) => (
									<PoolChip key={id} id={id} onAdd={roomy && (() => add(roomy, id))} />
								))}
							</div>
						</div>
					)}
				</div>
			</CssZoomContext.Provider>

			{/* Outside the zoomed (and backdrop-filtered) Settings tree, the
			    overlay's fixed position lines up with the pointer; the inner
			    zoom keeps the chip at the scaled size. */}
			{createPortal(
				<DragOverlay>
					{activeDef ? (
						<div
							className="widget-pill widget-pill--dragging"
							style={{ zoom, verticalAlign: "top" }}
						>
							<activeDef.icon size={12} strokeWidth={2} style={{ color: activeDef.color }} />
							<span>{t(activeDef.labelKey)}</span>
						</div>
					) : null}
				</DragOverlay>,
				document.body
			)}
		</DndContext>
	);
}
