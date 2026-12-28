import { startDrag } from "@crabnebula/tauri-plugin-drag";
import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Archive, Check, ScanText, X } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { t, useTranslation } from "../i18n";
import "./CaptureCard.css";

/** Payload of `capture-added`. */
export interface Capture {
	path: string;
	width: number;
	height: number;
	/** Small preview as a data URL. */
	thumbnail: string;
}

export interface CaptureCardProps {
	capture: Capture;
	/** Puts it on the notch's shelf, ready to drag. */
	onKeep: () => void;
	onClose: () => void;
	/** True while the screenshot is being dragged out to another program. */
	onDragChange?: (dragging: boolean) => void;
}

/** Height of the preview. Its width follows the screenshot, from square to 16:9. */
const PREVIEW = 96;

/** A screenshot that was just taken: preview, copy its text, keep it or drag it out. */
export function CaptureCard({ capture, onKeep, onClose, onDragChange }: CaptureCardProps) {
	useTranslation();
	const { path, width, height, thumbnail } = capture;
	const [reading, setReading] = useState<"no" | "now" | "copied" | "empty" | "failed">("no");
	const [words, setWords] = useState("");
	const [dragging, setDragging] = useState(false);
	const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

	const copyText = async () => {
		if (reading === "now") return;
		setReading("now");
		try {
			const text = (await invoke<string>("ocr_image", { path })).trim();
			if (text) await writeText(text);
			setWords(text);
			setReading(text ? "copied" : "empty");
		} catch (error) {
			console.error("Reading the screenshot failed:", error);
			setReading("failed");
		}
	};

	// Like the shelf: past a few pixels the press becomes a native drag.
	const onPointerMove = (e: PointerEvent) => {
		const from = press.current;
		if (!from || from.moved || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 6) return;
		from.moved = true;
		const change = (on: boolean) => {
			setDragging(on);
			onDragChange?.(on);
		};
		change(true);
		startDrag({ item: [path], icon: thumbnail })
			.catch((error) => console.error("Dragging the screenshot failed:", error))
			.finally(() => change(false));
	};

	const ratio = width / height;
	return (
		<section className="cap" aria-label={t("notch.capture.title")}>
			<button
				type="button"
				className={`cap-preview ${dragging ? "is-dragging" : ""} ${reading === "now" ? "is-read" : ""}`}
				style={{ width: PREVIEW * Math.min(16 / 9, Math.max(1, ratio)) }}
				aria-label={t("notch.capture.open")}
				onPointerDown={(e) => {
					if (e.button !== 0) return;
					e.currentTarget.setPointerCapture(e.pointerId);
					press.current = { x: e.clientX, y: e.clientY, moved: false };
				}}
				onPointerMove={onPointerMove}
				onClick={() => {
					const dragged = press.current?.moved;
					press.current = null;
					if (!dragged) invoke("shelf_open", { path }).catch(console.error);
				}}
			>
				<img
					src={thumbnail}
					alt=""
					draggable={false}
					// A long strip or a tall column is shown whole.
					style={{ objectFit: ratio > 2.6 || ratio < 0.6 ? "contain" : "cover" }}
				/>
			</button>
			<div className="cap-side">
				<h2>{t("notch.capture.title")}</h2>
				<p title={words || undefined}>{words || t("notch.capture.hint")}</p>
				<button
					type="button"
					className="cap-action"
					disabled={reading === "empty"}
					aria-live="polite"
					onClick={copyText}
				>
					{reading === "copied" ? <Check size={14} /> : <ScanText size={14} />}
					{reading === "no" && t("notch.capture.copyText")}
					{reading === "now" && t("notch.capture.reading")}
					{reading === "copied" && t("notch.capture.copied")}
					{reading === "empty" && t("notch.capture.noText")}
					{reading === "failed" && t("notch.capture.failed")}
				</button>
				<button type="button" className="cap-action" onClick={onKeep}>
					<Archive size={14} />
					{t("notch.capture.keep")}
				</button>
			</div>
			<button
				type="button"
				className="cap-close"
				aria-label={t("notch.capture.close")}
				title={t("notch.capture.close")}
				onClick={onClose}
			>
				<X size={13} strokeWidth={2.4} />
			</button>
		</section>
	);
}
