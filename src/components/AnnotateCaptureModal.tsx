import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ArrowUpRight, Grid3x3, Square, Type, Undo2, X } from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode
} from "react";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { drawShapes, type Point, type Shape } from "./AnnotateCaptureModal.draw";
import "./AnnotateCaptureModal.css";

export interface AnnotateCaptureModalProps {
	path: string;
	onClose: () => void;
	onSaved: (path: string) => void;
}

type Tool = Shape["kind"];

const TOOLS = [
	{ value: "arrow", label: "island5c.annotate.arrow", Icon: ArrowUpRight },
	{ value: "rectangle", label: "island5c.annotate.rectangle", Icon: Square },
	{ value: "text", label: "island5c.annotate.text", Icon: Type },
	{ value: "blur", label: "island5c.annotate.blur", Icon: Grid3x3 }
] as const;

const COLORS = [
	{ value: "#ff3b30", label: "island5c.annotate.red" },
	{ value: "#ffcc00", label: "island5c.annotate.yellow" },
	{ value: "#34c759", label: "island5c.annotate.green" },
	{ value: "#0a84ff", label: "island5c.annotate.blue" },
	{ value: "#ffffff", label: "island5c.annotate.white" },
	{ value: "#000000", label: "island5c.annotate.black" }
] as const;

function Radios<T extends string>({
	label,
	options,
	value,
	disabled,
	onChange
}: {
	label: string;
	options: { value: T; label: string; className: string; color?: string; icon?: ReactNode }[];
	value: T;
	disabled?: boolean;
	onChange: (value: T) => void;
}) {
	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
		const step =
			e.key === "ArrowRight" || e.key === "ArrowDown"
				? 1
				: e.key === "ArrowLeft" || e.key === "ArrowUp"
					? -1
					: 0;
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const at = options.findIndex((option) => option.value === value);
		const next = (at + step + options.length) % options.length;
		onChange(options[next].value);
		e.currentTarget.querySelectorAll("button")[next].focus();
	};
	return (
		<div className="ann-group" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					role="radio"
					aria-checked={option.value === value}
					aria-label={option.label}
					title={option.label}
					tabIndex={option.value === value ? 0 : -1}
					className={option.className}
					style={option.color ? { background: option.color } : undefined}
					disabled={disabled}
					onClick={() => onChange(option.value)}
				>
					{option.icon}
				</button>
			))}
		</div>
	);
}

/** Draws arrows, boxes, text and blurs on a screenshot, filling the Island. */
export function AnnotateCaptureModal(props: AnnotateCaptureModalProps) {
	// Another screenshot starts from scratch.
	return <Editor key={props.path} {...props} />;
}

function Editor({ path, onClose, onSaved }: AnnotateCaptureModalProps) {
	useTranslation();
	const [image, setImage] = useState<HTMLImageElement | null>(null);
	const [loadFailed, setLoadFailed] = useState(false);
	const [tool, setTool] = useState<Tool>("arrow");
	const [color, setColor] = useState<string>(COLORS[0].value);
	const [shapes, setShapes] = useState<Shape[]>([]);
	const [draft, setDraft] = useState<Shape | null>(null);
	const [typing, setTyping] = useState<{ at: Point; left: number; top: number } | null>(null);
	const [saving, setSaving] = useState<"no" | "now" | "failed">("no");
	const root = useRef<HTMLElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const press = useRef<{ from: Point; x: number; y: number } | null>(null);
	// Enter and losing focus can both end the same text: the first one takes it.
	const pending = useRef<Point | null>(null);
	const mounted = useRef(false);

	useEffect(() => {
		mounted.current = true;
		// The notch window is WS_EX_NOACTIVATE: the window is focused first.
		void getCurrentWebviewWindow()
			.setFocus()
			.catch(console.error)
			.finally(() => root.current?.focus());
		return () => {
			mounted.current = false;
		};
	}, []);

	useEffect(() => {
		let current = true;
		const fail = (error: unknown) => {
			console.error("Opening the screenshot failed:", error);
			if (current) setLoadFailed(true);
		};
		invoke<{ data_url?: string }>("quick_look_file", { path }).then(({ data_url }) => {
			if (!current) return;
			if (!data_url) return fail("no data_url");
			const picture = new Image();
			picture.onload = () => current && setImage(picture);
			picture.onerror = fail;
			// From another origin, the canvas could be drawn on but not saved.
			picture.crossOrigin = "anonymous";
			picture.src = data_url;
		}, fail);
		return () => {
			current = false;
		};
	}, [path]);

	useLayoutEffect(() => {
		const target = canvas.current;
		if (!target || !image) return;
		const ctx = target.getContext("2d", { willReadFrequently: true });
		if (!ctx) return;
		drawShapes(ctx, image, draft ? [...shapes, draft] : shapes, target.width, target.height);
	}, [image, shapes, draft]);

	const pointAt = (e: { clientX: number; clientY: number }): Point => {
		const target = canvas.current!;
		const rect = target.getBoundingClientRect();
		return {
			x: ((e.clientX - rect.left) * target.width) / rect.width,
			y: ((e.clientY - rect.top) * target.height) / rect.height
		};
	};

	/** The shape being dragged, or null while the drag is too short to count. */
	const dragged = (e: PointerEvent): Shape | null => {
		const start = press.current;
		if (!start || tool === "text") return null;
		if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return null;
		return { kind: tool, from: start.from, to: pointAt(e), color };
	};

	const endText = (text: string) => {
		const at = pending.current;
		if (!at) return;
		pending.current = null;
		setTyping(null);
		if (text.trim()) setShapes((all) => [...all, { kind: "text", at, text: text.trim(), color }]);
	};

	const save = async () => {
		setSaving("now");
		try {
			const dataUrl = canvas.current!.toDataURL("image/png");
			const saved = await invoke<string>("save_annotated_capture", { dataUrl });
			if (mounted.current) onSaved(saved);
		} catch (error) {
			console.error("Saving the screenshot failed:", error);
			setSaving("failed");
		}
	};

	const undo = () => setShapes((all) => all.slice(0, -1));

	return (
		<section
			ref={root}
			className="ann"
			role="dialog"
			aria-label={t("island5c.annotate.title")}
			tabIndex={-1}
			onClick={(e) => e.stopPropagation()}
			onKeyDown={(e) => {
				// The text box keeps its own undo.
				if (!e.ctrlKey || e.key.toLowerCase() !== "z" || e.target instanceof HTMLInputElement) {
					return;
				}
				e.preventDefault();
				e.stopPropagation();
				undo();
			}}
		>
			<div className="ann-bar">
				<Radios
					label={t("island5c.annotate.tools")}
					value={tool}
					onChange={setTool}
					options={TOOLS.map(({ value, label, Icon }) => ({
						value,
						label: t(label),
						className: "ann-btn",
						icon: <Icon size={15} />
					}))}
				/>
				<Radios<string>
					label={t("island5c.annotate.colors")}
					value={color}
					disabled={tool === "blur"}
					onChange={setColor}
					options={COLORS.map(({ value, label }) => ({
						value,
						label: t(label),
						className: "ann-color",
						color: value
					}))}
				/>
				<button
					type="button"
					className="ann-btn ann-undo"
					aria-label={t("island5c.annotate.undo")}
					title={t("island5c.annotate.undo")}
					disabled={!shapes.length}
					onClick={undo}
				>
					<Undo2 size={15} />
				</button>
				<button
					type="button"
					className="ann-btn ann-save"
					disabled={!image || !shapes.length || saving === "now"}
					onClick={save}
				>
					{saving === "now" ? t("island5c.annotate.saving") : t("island5c.annotate.save")}
				</button>
				<button
					type="button"
					className="ann-btn"
					data-escape=""
					aria-label={t("island5c.annotate.close")}
					title={t("island5c.annotate.close")}
					onClick={onClose}
				>
					<X size={15} />
				</button>
			</div>
			<div className="ann-stage">
				{loadFailed && <p role="alert">{t("island5c.annotate.loadFailed")}</p>}
				{image && (
					<canvas
						ref={canvas}
						width={image.naturalWidth}
						height={image.naturalHeight}
						className={tool === "text" ? "is-text" : ""}
						role="img"
						aria-label={t("island5c.annotate.canvas")}
						onPointerDown={(e) => {
							if (e.button !== 0 || saving === "now") return;
							e.currentTarget.setPointerCapture(e.pointerId);
							press.current = { from: pointAt(e), x: e.clientX, y: e.clientY };
						}}
						onPointerMove={(e) => {
							if (press.current) setDraft(dragged(e));
						}}
						onPointerUp={(e) => {
							const shape = dragged(e);
							press.current = null;
							setDraft(null);
							if (shape) setShapes((all) => [...all, shape]);
						}}
						onPointerCancel={() => {
							press.current = null;
							setDraft(null);
						}}
						onClick={(e) => {
							if (tool !== "text" || saving === "now") return;
							const target = e.currentTarget;
							const at = pointAt(e);
							pending.current = at;
							// In layout pixels, which a CSS zoom above doesn't change.
							setTyping({
								at,
								left: target.offsetLeft + (at.x * target.offsetWidth) / target.width,
								top: target.offsetTop + (at.y * target.offsetHeight) / target.height
							});
						}}
					/>
				)}
				{typing && (
					<input
						key={`${typing.at.x},${typing.at.y}`}
						autoFocus
						className="ann-input"
						style={{ left: `min(${typing.left}px, 100% - 180px)`, top: typing.top }}
						aria-label={t("island5c.annotate.typeHere")}
						placeholder={t("island5c.annotate.typeHere")}
						onBlur={(e) => endText(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (isImeComposing(e) || (e.key !== "Enter" && e.key !== "Escape")) return;
							e.preventDefault();
							e.stopPropagation();
							if (e.key === "Escape") {
								pending.current = null;
								setTyping(null);
							} else endText(e.currentTarget.value);
							root.current?.focus();
						}}
					/>
				)}
				{saving === "failed" && (
					<p className="ann-error" role="alert">
						{t("island5c.annotate.failed")}
					</p>
				)}
			</div>
		</section>
	);
}
