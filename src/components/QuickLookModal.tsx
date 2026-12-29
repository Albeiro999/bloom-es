import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
	ChevronLeft,
	ChevronRight,
	ExternalLink,
	File,
	Folder,
	Pin,
	X,
	ZoomIn,
	ZoomOut
} from "lucide-react";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type KeyboardEvent,
	type WheelEvent
} from "react";
import { getFormatLocale, t, tCount, useTranslation } from "../i18n";
import {
	MIN_SCALE,
	fitScale,
	pageAfter,
	panBy,
	readableSize,
	zoomAt,
	type Size,
	type View
} from "./QuickLookModal.view";
import "./QuickLookModal.css";

interface QuickLookPayload {
	kind: "image" | "pdf" | "text" | "zip" | "media" | "unsupported";
	name: string;
	size_bytes: number;
	data_url?: string;
	text?: string;
	page?: number;
	total_pages?: number;
	zip_entries?: { name: string; size: number; is_dir: boolean }[];
}

export interface QuickLookModalProps {
	path: string;
	onClose: () => void;
}

/** A shelf file, looked at without opening it. Fills the Island. */
export function QuickLookModal(props: QuickLookModalProps) {
	// Another file starts from scratch.
	return <QuickLook key={props.path} {...props} />;
}

const size = (bytes: number) => {
	const { value, unit } = readableSize(bytes);
	return new Intl.NumberFormat(getFormatLocale(), {
		style: "unit",
		unit,
		maximumFractionDigits: 1
	}).format(value);
};

// The Island uses the wheel for something else.
const keepWheel = (e: WheelEvent) => e.stopPropagation();

const ORIGIN = { x: 0, y: 0 };

function QuickLook({ path, onClose }: QuickLookModalProps) {
	useTranslation();
	const root = useRef<HTMLElement>(null);
	/** The page asked for. None until the first flip: only a PDF has pages. */
	const [page, setPage] = useState<number>();
	const [answer, setAnswer] = useState<{
		page?: number;
		data?: QuickLookPayload;
		failed?: boolean;
	}>();
	const loading = !answer || answer.page !== page;
	const data = answer?.data;
	const failed = !loading && answer?.failed;
	const kind = failed ? undefined : data?.kind;

	const [stage, setStage] = useState<HTMLDivElement | null>(null);
	const [sizes, setSizes] = useState<{ picture: Size; box: Size }>();
	/** Null while the picture is fitted to the window. */
	const [view, setView] = useState<View | null>(null);
	const [panning, setPanning] = useState(false);
	const last = useRef<{ x: number; y: number } | null>(null);
	const fitted = { scale: sizes ? fitScale(sizes.picture, sizes.box) : 1, x: 0, y: 0 };
	const shownView = view ?? fitted;
	const picture = kind === "image" && Boolean(data?.data_url);

	useEffect(() => {
		// The notch window is WS_EX_NOACTIVATE: without focusing it no key arrives.
		void getCurrentWebviewWindow()
			.setFocus()
			.catch(console.error)
			.finally(() => root.current?.focus());
	}, []);

	useEffect(() => {
		let alive = true;
		invoke<QuickLookPayload>("quick_look_file", { path, page })
			.then((data) => {
				if (alive) setAnswer({ page, data });
			})
			.catch((error) => {
				console.error("Quick look failed:", error);
				if (alive) setAnswer((old) => ({ page, data: old?.data, failed: true }));
			});
		return () => {
			alive = false;
		};
	}, [path, page]);

	const zoom = useCallback(
		(factor: number, point = ORIGIN) => {
			if (!sizes) return;
			setView((old) => {
				const from = old ?? { scale: fitScale(sizes.picture, sizes.box), x: 0, y: 0 };
				// A huge picture fits below the minimum: zooming out must not enlarge it.
				if (factor < 1 && from.scale <= MIN_SCALE) return old;
				return panBy(zoomAt(from, factor, point), 0, 0, sizes.picture, sizes.box);
			});
		},
		[sizes]
	);

	// `clientX` and the rect come multiplied by the Island's CSS zoom.
	const zoomFactor = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1;

	useEffect(() => {
		if (!stage) return;
		// React's wheel listener is passive and could not prevent the default.
		const onWheel = (e: globalThis.WheelEvent) => {
			e.preventDefault();
			e.stopPropagation();
			const rect = stage.getBoundingClientRect();
			const k = zoomFactor(stage);
			zoom(Math.exp(-e.deltaY * 0.0015), {
				x: (e.clientX - rect.left) / k - stage.offsetWidth / 2,
				y: (e.clientY - rect.top) / k - stage.offsetHeight / 2
			});
		};
		stage.addEventListener("wheel", onWheel, { passive: false });
		return () => stage.removeEventListener("wheel", onWheel);
	}, [stage, zoom]);

	const total = data?.total_pages ?? 1;
	const current = page ?? data?.page ?? 1;
	const flip = (by: number) => {
		const next = pageAfter(current, by, total);
		if (next !== current) setPage(next);
	};

	const run = (command: "shelf_open" | "open_pinned_capture") => {
		invoke(command, { path }).then(onClose).catch(console.error);
	};

	const onKeyDown = (e: KeyboardEvent) => {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		let used: (() => void) | undefined;
		if (e.key === " ") {
			// On a button it presses the button.
			if ((e.target as HTMLElement).closest("button")) return e.stopPropagation();
			used = () => !e.repeat && onClose();
		} else if (picture) {
			if (e.key === "+") used = () => zoom(1.25);
			else if (e.key === "-") used = () => zoom(0.8);
			else if (e.key === "0") used = () => setView(null);
		} else if (kind === "pdf") {
			if (e.key === "ArrowLeft" || e.key === "PageUp") used = () => flip(-1);
			else if (e.key === "ArrowRight" || e.key === "PageDown") used = () => flip(1);
		}
		if (!used) return;
		e.preventDefault();
		e.stopPropagation();
		used();
	};

	const button = (label: string, onClick: () => void, icon: React.ReactNode, off?: boolean) => (
		<button
			type="button"
			className="ql-btn"
			aria-label={label}
			title={label}
			// Not `disabled`: that would drop the focus, and the keys with it.
			aria-disabled={off || undefined}
			onClick={onClick}
		>
			{icon}
		</button>
	);

	const openButton = (
		<button type="button" className="ql-open" onClick={() => run("shelf_open")}>
			<ExternalLink size={14} />
			{t("island5c.look.open")}
		</button>
	);

	const body = () => {
		if (failed)
			return (
				<div className="ql-empty">
					<p role="alert">{t("island5c.look.failed")}</p>
					{openButton}
				</div>
			);
		if (!data)
			return (
				<div className="ql-empty">
					<p role="status">{t("island5c.look.loading")}</p>
				</div>
			);
		if (picture)
			return (
				<div
					ref={setStage}
					className={`ql-stage ${panning ? "is-panning" : ""} ${shownView.scale > fitted.scale ? "is-zoomed" : ""}`}
					onPointerDown={(e) => {
						if (e.button !== 0) return;
						e.currentTarget.setPointerCapture(e.pointerId);
						last.current = { x: e.clientX, y: e.clientY };
						setPanning(true);
					}}
					onPointerMove={(e) => {
						const from = last.current;
						if (!from || !sizes) return;
						const k = zoomFactor(e.currentTarget);
						const dx = (e.clientX - from.x) / k;
						const dy = (e.clientY - from.y) / k;
						last.current = { x: e.clientX, y: e.clientY };
						setView((old) => panBy(old ?? fitted, dx, dy, sizes.picture, sizes.box));
					}}
					onLostPointerCapture={() => {
						last.current = null;
						setPanning(false);
					}}
				>
					<img
						src={data.data_url}
						alt={data.name}
						draggable={false}
						onLoad={(e) => {
							const img = e.currentTarget;
							const box = img.parentElement as HTMLElement;
							setSizes({
								picture: { width: img.naturalWidth, height: img.naturalHeight },
								box: { width: box.offsetWidth, height: box.offsetHeight }
							});
						}}
						style={{
							visibility: sizes ? undefined : "hidden",
							transform: `translate(${shownView.x}px, ${shownView.y}px) translate(-50%, -50%) scale(${shownView.scale})`
						}}
					/>
				</div>
			);
		if (data.kind === "pdf")
			return (
				<div className={`ql-page ${loading ? "is-loading" : ""}`} aria-busy={loading}>
					<img src={data.data_url} alt={data.name} draggable={false} />
				</div>
			);
		if (data.kind === "text")
			return (
				<pre className="ql-text" tabIndex={0} onWheel={keepWheel}>
					{data.text}
				</pre>
			);
		if (data.kind === "zip") {
			const entries = data.zip_entries ?? [];
			if (!entries.length)
				return (
					<div className="ql-empty">
						<p>{t("island5c.look.emptyZip")}</p>
					</div>
				);
			return (
				<div className="ql-zip" tabIndex={0} onWheel={keepWheel}>
					<h3>{tCount("island5c.look.entries", entries.length)}</h3>
					<ul>
						{entries.map((entry, i) => (
							<li key={i}>
								{entry.is_dir ? <Folder size={14} /> : <File size={14} />}
								<span title={entry.name}>{entry.name}</span>
								{!entry.is_dir && <small>{size(entry.size)}</small>}
							</li>
						))}
					</ul>
				</div>
			);
		}
		return (
			<div className="ql-empty">
				{data.data_url ? (
					<img src={data.data_url} alt="" draggable={false} />
				) : (
					<File size={64} strokeWidth={1.2} aria-hidden="true" />
				)}
				{!(data.kind === "media" && data.data_url) && <p>{t("island5c.look.unsupported")}</p>}
				{openButton}
			</div>
		);
	};

	return (
		<section
			ref={root}
			className="ql"
			role="dialog"
			aria-label={t("island5c.look.title")}
			tabIndex={-1}
			onClick={(e) => e.stopPropagation()}
			onKeyDown={onKeyDown}
		>
			<header className="ql-head">
				<h2 title={data?.name}>{data?.name}</h2>
				{data && <span className="ql-size">{size(data.size_bytes)}</span>}
				<div className="ql-tools">
					{picture && (
						<>
							{button(t("island5c.look.zoomOut"), () => zoom(0.8), <ZoomOut size={15} />)}
							<button
								type="button"
								className="ql-btn ql-percent"
								aria-label={t("island5c.look.zoomReset")}
								title={t("island5c.look.zoomReset")}
								onClick={() => setView(null)}
							>
								{t("island5c.look.zoom", { percent: Math.round(shownView.scale * 100) })}
							</button>
							{button(t("island5c.look.zoomIn"), () => zoom(1.25), <ZoomIn size={15} />)}
						</>
					)}
					{kind === "pdf" && (
						<>
							{button(
								t("island5c.look.previous"),
								() => flip(-1),
								<ChevronLeft size={16} />,
								current <= 1
							)}
							<span className="ql-count" aria-live="polite">
								{t("island5c.look.page", { page: current, total })}
							</span>
							{button(
								t("island5c.look.next"),
								() => flip(1),
								<ChevronRight size={16} />,
								current >= total
							)}
						</>
					)}
					{kind === "image" &&
						button(t("island5c.look.pin"), () => run("open_pinned_capture"), <Pin size={15} />)}
					{button(t("island5c.look.open"), () => run("shelf_open"), <ExternalLink size={15} />)}
					<button
						type="button"
						className="ql-btn"
						data-escape=""
						aria-label={t("island5c.look.close")}
						title={t("island5c.look.close")}
						onClick={onClose}
					>
						<X size={15} />
					</button>
				</div>
			</header>
			<div className="ql-body">{body()}</div>
		</section>
	);
}
