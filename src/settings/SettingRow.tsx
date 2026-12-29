import { useContext, useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import { settingNow, useSettingsRead } from "../hooks/useSettingStore";
import { t } from "../i18n";
import { changedFrom, ESSENTIAL, ROW_SETTINGS } from "./rowSettings";
import { InsideRow, SettingsViewContext } from "./settingsView";
import type { SettingRowProps } from "./types";

/**
 * One setting: what it is, what it does and its control. The options in `more`
 * stay in the page while closed, so the settings search finds them (revealRow).
 */
export function SettingRow({
	previewId,
	icon: Icon,
	label,
	of,
	desc,
	action,
	danger,
	onClick,
	children,
	more,
	on = true
}: SettingRowProps) {
	const id = useId();
	const row = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const view = useContext(SettingsViewContext);
	const inside = useContext(InsideRow);
	const own = (view && previewId && ROW_SETTINGS[`${view.tab}:${previewId}`]) || [];
	const changed = useSettingsRead(own, () => Object.keys(changedFrom(own, settingNow)).length > 0);

	// Turning something on shows right away what can be adjusted about it.
	const wasOn = useRef(on);
	useEffect(() => {
		if (on && !wasOn.current) setOpen(true);
		wasOn.current = on;
	}, [on]);

	// The control is named after its row, so no tab has to repeat it.
	useEffect(() => {
		const control = row.current?.querySelector("input, select, [role=radiogroup]");
		if (!control || control.hasAttribute("aria-label")) return;
		control.setAttribute("aria-labelledby", `${id}-label`);
		if (desc) control.setAttribute("aria-describedby", `${id}-desc`);
		else control.removeAttribute("aria-describedby");
	});

	if (view?.short && !inside && previewId && !ESSENTIAL.has(`${view.tab}:${previewId}`))
		return null;

	const text = (
		<>
			{Icon && (
				<span className="setting-icon">
					<Icon size={17} strokeWidth={1.75} aria-hidden="true" />
				</span>
			)}
			<span
				className="setting-info"
				onClick={more && on && !action ? () => setOpen(!open) : undefined}
			>
				<span id={`${id}-label`} className="setting-label">
					{label}
					{of && <span className="visually-hidden">({of})</span>}
				</span>
				{desc && (
					<span id={`${id}-desc`} className="setting-desc">
						{desc}
					</span>
				)}
			</span>
		</>
	);

	if (action) {
		return (
			<button
				type="button"
				data-preview-id={previewId}
				className={`setting-item action${danger ? " danger" : ""}`}
				onClick={onClick}
			>
				{text}
				<ChevronRight className="setting-go" size={15} strokeWidth={2} aria-hidden="true" />
			</button>
		);
	}
	return (
		<>
			<div ref={row} data-preview-id={previewId} className="setting-item">
				{text}
				{previewId && changed && (
					<button
						type="button"
						className="settings-icon-button setting-reset"
						aria-label={t("settings.plus.view.resetRow", { name: label })}
						title={t("settings.plus.view.resetRow", { name: label })}
						onClick={() => view?.reset(previewId)}
					>
						<RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
					</button>
				)}
				{more && on && (
					<button
						type="button"
						className="setting-more-toggle"
						aria-expanded={open}
						aria-controls={`${id}-more`}
						aria-label={t("settings.plus.options", { name: label })}
						title={t("settings.plus.options", { name: label })}
						onClick={() => setOpen(!open)}
					>
						<ChevronDown size={15} strokeWidth={2} aria-hidden="true" />
					</button>
				)}
				{children}
			</div>
			{more && (
				<div id={`${id}-more`} className="setting-more" hidden={!on || !open}>
					<InsideRow value={true}>{more}</InsideRow>
				</div>
			)}
		</>
	);
}

/**
 * The row with that id, opening the options that hide it. When something is off
 * its options are not there: the row that turns it on is the one to show.
 */
export function revealRow(root: HTMLElement, previewId: string): HTMLElement | null {
	const row = root.querySelector<HTMLElement>(`[data-preview-id="${CSS.escape(previewId)}"]`);
	if (!row) return root.querySelector<HTMLElement>("[data-preview-id]");
	const closed = row.closest<HTMLElement>(".setting-more[hidden]");
	if (!closed) return row;
	const parent = closed.previousElementSibling as HTMLElement;
	const toggle = parent.querySelector<HTMLElement>(".setting-more-toggle");
	if (!toggle) return parent;
	toggle.click();
	return row;
}
