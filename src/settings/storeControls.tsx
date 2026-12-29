import { useId, useState, type ReactNode } from "react";
import { errorMessage } from "../errorMessages";
import { setSettingValue, useSettingValue } from "../hooks/useSettingStore";
import { t } from "../i18n";
import { Range, Segments, Switch } from "./controls";
import { parseNames } from "./lists";
import { defaultOf } from "./rowSettings";
import { SettingRow } from "./SettingRow";
import type { SettingRowProps } from "./types";

/**
 * The controls of the settings that read theirs from the store: moving one draws again its
 * own row, and not the whole tab. What each is worth from the start is in rowSettings.ts.
 */

export const useStored = (name: string) => useSettingValue(name, defaultOf(name) ?? "");

export const useStoredOn = (name: string) => useStored(name) === "true";

/** A setting that is a list of names, and how to save another one. */
export function useStoredNames(name: string) {
	const names = parseNames(useStored(name));
	return [names, (next: string[]) => setSettingValue(name, JSON.stringify(next))] as const;
}

/** A row with its texts in `settings5b.rows`, by its previewId. */
export function OwnRow({
	previewId,
	...rest
}: { previewId: string } & Omit<SettingRowProps, "previewId" | "label">) {
	return (
		<SettingRow
			previewId={previewId}
			label={t(`settings5b.rows.${previewId}.title`)}
			desc={t(`settings5b.rows.${previewId}.desc`)}
			{...rest}
		/>
	);
}

export function StoredSwitch({ name, disabled }: { name: string; disabled?: boolean }) {
	const on = useStoredOn(name);
	return (
		<Switch
			checked={on && !disabled}
			disabled={disabled}
			onChange={() => void setSettingValue(name, !on)}
		/>
	);
}

interface ChoiceProps<T extends string> {
	name: string;
	options: readonly T[];
	label: (option: T) => string;
	disabled?: boolean;
}

export function StoredSegments<T extends string>({
	name,
	options,
	label,
	disabled
}: ChoiceProps<T>) {
	return (
		<Segments
			value={useStored(name)}
			options={options.map((value) => ({ value, label: label(value) }))}
			disabled={disabled}
			onChange={(value) => void setSettingValue(name, value)}
		/>
	);
}

export function StoredSelect<T extends string>({ name, options, label, disabled }: ChoiceProps<T>) {
	const value = useStored(name);
	return (
		<select
			className="settings-select"
			// One this Bloom does not know is worth its default.
			value={options.find((option) => option === value) ?? defaultOf(name) ?? ""}
			disabled={disabled}
			onChange={(e) => void setSettingValue(name, e.target.value)}
		>
			{options.map((option) => (
				<option key={option} value={option}>
					{label(option)}
				</option>
			))}
		</select>
	);
}

export function StoredRange({
	name,
	min,
	max,
	step,
	text,
	disabled
}: {
	name: string;
	min: number;
	max: number;
	step: number;
	text: (value: number) => string;
	disabled?: boolean;
}) {
	const value = Number(useStored(name));
	return (
		<Range
			value={value}
			min={min}
			max={max}
			step={step}
			text={text(value)}
			disabled={disabled}
			onChange={(next) => void setSettingValue(name, next, true)}
		/>
	);
}

/** One of several, each one with a picture of how it looks. */
export function Tiles<T extends string>({
	label,
	value,
	options,
	name,
	sample,
	onChange
}: {
	/** What is chosen, for a screen reader. */
	label: string;
	value: T;
	options: readonly T[];
	name: (option: T) => string;
	sample: (option: T) => ReactNode;
	onChange: (option: T) => void;
}) {
	const group = useId();
	return (
		<div className="icon-tones" role="radiogroup" aria-label={label}>
			{options.map((option) => (
				<label key={option} className="icon-tone">
					<input
						type="radio"
						name={group}
						checked={option === value}
						onChange={() => onChange(option)}
					/>
					<span className="icon-tone-sample" aria-hidden="true">
						{sample(option)}
					</span>
					{name(option)}
				</label>
			))}
		</div>
	);
}

/**
 * Something the backend does for a row: whether it is at it, and how it went. The error
 * itself is not logged: it may carry a private address.
 */
export function useJob() {
	const [busy, setBusy] = useState(false);
	const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
	/** `failed`: the text for when it does not work, with a place for the `error`. */
	const run = async (failed: string, job: () => Promise<string | void>) => {
		setBusy(true);
		setSaid(null);
		try {
			const text = await job();
			if (text) setSaid({ text });
		} catch (error) {
			const why = errorMessage(error, t("settings.general.tryAgain"));
			setSaid({ text: t(failed, { error: why }), bad: true });
		}
		setBusy(false);
	};
	const note = said && (
		<p
			className={said.bad ? "setting-warning" : "setting-note"}
			role={said.bad ? "alert" : "status"}
		>
			{said.text}
		</p>
	);
	return { busy, run, note };
}
