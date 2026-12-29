import { invoke } from "@tauri-apps/api/core";
import { m, useIsPresent } from "framer-motion";
import { Trash2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { layoutRect, popupPlace, type DockSide, type PopupAnchor } from "../dockGeometry";
import { t, tCount, useTranslation } from "../i18n";
import type { RegionRect } from "../windowRegion";
import "./WorkspacePicker.css";

export interface WorkspaceSpec {
	id: string;
	name: string;
	created_at_ms: number;
	windows: {
		exe: string;
		title: string;
		monitor_index: number;
		x: number;
		y: number;
		width: number;
		height: number;
		maximized: boolean;
	}[];
}

export interface WorkspaceLaunchResult {
	launched: number;
	positioned: number;
	missing: string[];
}

export const byNewest = (list: WorkspaceSpec[]) =>
	[...list].sort((a, b) => b.created_at_ms - a.created_at_ms);

/** The programs' names, without folder or ".exe", each once. */
export const missingNames = (paths: string[]) =>
	[...new Set(paths.map((path) => path.split(/[\\/]/).pop()!.replace(/\.exe$/i, "")))].join(", ");

interface WorkspacePickerProps {
	at: PopupAnchor;
	side: DockSide;
	/** Brings the keyboard to the dock and calls back once it is there; returns what gives it back. */
	borrowKeyboard: (focus: () => void) => () => void;
	onClose: () => void;
	onLayout: (rect: RegionRect) => void;
	onError: (error: unknown, localized?: boolean) => void;
}

const WIDTH = 260;
const MARGIN = 8;
const EASE = [0.16, 1, 0.3, 1] as const;

export function WorkspacePicker({
	at,
	side,
	borrowKeyboard,
	onClose,
	onLayout,
	onError
}: WorkspacePickerProps) {
	useTranslation();
	const present = useIsPresent();
	/** Null until the list arrives. */
	const [list, setList] = useState<WorkspaceSpec[] | null>(null);
	/** The one whose deletion is being asked. */
	const [asking, setAsking] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [saving, setSaving] = useState(false);
	const [height, setHeight] = useState(0);
	const rootRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		let gone = false;
		void invoke<WorkspaceSpec[]>("list_workspaces")
			.then((found) => {
				// One saved while it was on the way stays.
				if (!gone)
					setList((now) =>
						byNewest([
							...(now ?? []).filter((own) => !found.some((other) => other.id === own.id)),
							...found
						])
					);
			})
			.catch((error) => {
				if (!gone) onError(error);
			});
		return () => {
			gone = true;
		};
	}, []);

	const place = popupPlace(
		at,
		side,
		{ width: WIDTH, height },
		{ width: window.innerWidth, height: window.innerHeight }
	);

	useLayoutEffect(() => {
		setHeight(rootRef.current!.offsetHeight);
	}, [list]);

	useLayoutEffect(() => {
		if (height) onLayout(layoutRect(rootRef.current!));
	}, [height, place.left, place.bottom]);

	useEffect(() => {
		if (present) return borrowKeyboard(() => inputRef.current?.focus());
	}, [present]);

	useEffect(() => {
		if (!present) return;
		const onMouseDown = (e: MouseEvent) => {
			const target = e.target as Element;
			// Its own button closes it by itself.
			if (!rootRef.current!.contains(target) && !target.closest?.("[data-workspaces-button]"))
				onClose();
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (rootRef.current!.contains(e.target as Node)) e.stopPropagation();
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			if (asking) setAsking(null);
			else onClose();
		};
		window.addEventListener("mousedown", onMouseDown);
		// On the way down, before the Dock hears it.
		window.addEventListener("keydown", onKeyDown, true);
		return () => {
			window.removeEventListener("mousedown", onMouseDown);
			window.removeEventListener("keydown", onKeyDown, true);
		};
	});

	const open = async (workspace: WorkspaceSpec) => {
		onClose();
		try {
			const result = await invoke<WorkspaceLaunchResult>("launch_workspace", {
				id: workspace.id
			});
			if (result.missing.length)
				onError(
					t("dock5d.workspaces.missing", { names: missingNames(result.missing) }),
					true
				);
		} catch (error) {
			onError(error);
		}
	};

	const remove = async (id: string) => {
		if (asking !== id) return setAsking(id);
		setAsking(null);
		try {
			await invoke("delete_workspace", { id });
			setList((now) => now && now.filter((workspace) => workspace.id !== id));
		} catch (error) {
			onError(error);
		}
	};

	const save = async (e: FormEvent) => {
		e.preventDefault();
		if (!name.trim() || saving) return;
		setSaving(true);
		try {
			const saved = await invoke<WorkspaceSpec>("capture_workspace", { name: name.trim() });
			setList((now) => [saved, ...(now ?? []).filter((other) => other.id !== saved.id)]);
			setName("");
		} catch (error) {
			onError(error);
		}
		setSaving(false);
	};

	return (
		<div
			ref={rootRef}
			className="workspace-picker"
			role="dialog"
			aria-label={t("dock5d.workspaces.title")}
			tabIndex={-1}
			style={{
				left: height ? place.left : undefined,
				bottom: height ? place.bottom : undefined,
				pointerEvents: present ? undefined : "none"
			}}
			onClick={(e) => e.stopPropagation()}
		>
			<m.div
				className="workspace-panel"
				style={{
					transformOrigin:
						side === "bottom"
							? `${at.x - place.left}px calc(100% + ${MARGIN}px)`
							: `${side === "left" ? -MARGIN : WIDTH + MARGIN}px 50%`
				}}
				initial={{ opacity: 0, scale: 0.94, y: 4 }}
				animate={{ opacity: 1, scale: 1, y: 0 }}
				exit={{ opacity: 0, transition: { duration: 0.11 } }}
				transition={{ duration: 0.14, ease: EASE }}
			>
				{list?.length === 0 && (
					<p className="workspace-empty">{t("dock5d.workspaces.empty")}</p>
				)}
				{!!list?.length && (
					<div className="workspace-list">
						{list.map((workspace) => (
							<div
								key={workspace.id}
								className="workspace-row"
								onMouseLeave={() => setAsking(null)}
								onBlur={(e) => {
									if (!e.currentTarget.contains(e.relatedTarget)) setAsking(null);
								}}
							>
								<button
									type="button"
									className="workspace-open"
									aria-label={t("dock5d.workspaces.open", { name: workspace.name })}
									onClick={() => void open(workspace)}
								>
									<span>{workspace.name}</span>
									<small>
										{tCount("dock5d.workspaces.windows", workspace.windows.length)}
									</small>
								</button>
								<button
									type="button"
									className={`workspace-delete${asking === workspace.id ? " is-asking" : ""}`}
									aria-label={t("dock5d.workspaces.delete", { name: workspace.name })}
									onClick={(e) => {
										// The second click of a double click confirms nothing.
										if (e.detail <= 1) void remove(workspace.id);
									}}
								>
									{asking === workspace.id ? (
										<span aria-live="polite">{t("dock5d.workspaces.confirmDelete")}</span>
									) : (
										<Trash2 size={14} strokeWidth={1.75} />
									)}
								</button>
							</div>
						))}
					</div>
				)}
				<form className="workspace-form" onSubmit={(e) => void save(e)}>
					<input
						ref={inputRef}
						value={name}
						maxLength={40}
						spellCheck={false}
						aria-label={t("dock5d.workspaces.name")}
						placeholder={t("dock5d.workspaces.placeholder")}
						onChange={(e) => setName(e.target.value)}
					/>
					<button type="submit" disabled={!name.trim() || saving}>
						{t("dock5d.workspaces.save")}
					</button>
				</form>
			</m.div>
		</div>
	);
}
