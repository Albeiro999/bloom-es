import { useRef, type KeyboardEvent } from "react";
import { t } from "../i18n";

/** On or off. The row it sits in gives it its name (see SettingRow). */
export function Switch({
	checked,
	onChange,
	disabled,
	title
}: {
	checked: boolean;
	onChange: () => void;
	disabled?: boolean;
	title?: string;
}) {
	return (
		<label className="toggle-switch" title={title}>
			<input
				type="checkbox"
				role="switch"
				checked={checked}
				disabled={disabled}
				onChange={onChange}
			/>
			<span className="slider" />
		</label>
	);
}

/** One that lives inside another feature brings it along: alone it would show nowhere. */
export const inside = (home: boolean, toggleHome: () => void, on: boolean, toggle: () => void) =>
	[
		() => {
			if (!home) toggleHome();
			if (home || !on) toggle();
		},
		home && on
	] as const;

/** For the switch of a panel: the Island needs one at least, so the last one stays on. */
export const lastPanel = (on: boolean, enabledPanelCount: number) =>
	on && enabledPanelCount <= 1
		? { disabled: true, title: t("ui.notchTab.atLeastOnePanel") }
		: undefined;

/** Two or three choices, always in sight. */
export function Segments<T extends string>({
	value,
	options,
	disabled,
	onChange
}: {
	value: T;
	options: readonly { value: T; label: string }[];
	disabled?: boolean;
	onChange: (value: T) => void;
}) {
	const group = useRef<HTMLDivElement>(null);
	const current = Math.max(
		0,
		options.findIndex((option) => option.value === value)
	);
	const onKeyDown = (e: KeyboardEvent) => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		const next = (current + step + options.length) % options.length;
		onChange(options[next].value);
		group.current?.querySelectorAll("button")[next]?.focus();
	};
	return (
		<div
			ref={group}
			className="segments"
			role="radiogroup"
			style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
			onKeyDown={onKeyDown}
		>
			<span
				className="segments-thumb"
				style={{
					width: `calc((100% - 4px) / ${options.length})`,
					transform: `translateX(${current * 100}%)`
				}}
			/>
			{options.map((option, i) => (
				<button
					key={option.value}
					type="button"
					role="radio"
					aria-checked={i === current}
					disabled={disabled}
					tabIndex={i === current ? 0 : -1}
					onClick={() => i !== current && onChange(option.value)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

/** The three ways the Island and the Dock can show, named as in the control center.
 * `off`: what not showing at all is called, for what can be turned off here. Then they are
 * four, too many to have them all in sight. */
export function ModeSegments({
	value,
	off,
	onChange
}: {
	value: string;
	off?: string;
	onChange: (mode: string) => void;
}) {
	const modes = [
		{ value: "fixed", label: t("common.behavior.fixed") },
		{ value: "smart", label: t("common.behavior.smart") },
		{ value: "peek", label: t("notch.commandCenter.hidden") }
	];
	if (!off) return <Segments value={value} options={modes} onChange={onChange} />;
	return (
		<select className="settings-select" value={value} onChange={(e) => onChange(e.target.value)}>
			{[...modes, { value: "off", label: off }].map((mode) => (
				<option key={mode.value} value={mode.value}>
					{mode.label}
				</option>
			))}
		</select>
	);
}

/** A slider with its value beside it. */
export function Range({
	value,
	min,
	max,
	step,
	text,
	disabled,
	onChange
}: {
	value: number;
	min: number;
	max: number;
	step: number;
	text: string;
	disabled?: boolean;
	onChange: (value: number) => void;
}) {
	return (
		<span className="setting-range">
			<input
				type="range"
				className="settings-slider"
				min={min}
				max={max}
				step={step}
				value={value}
				disabled={disabled}
				aria-valuetext={text}
				onChange={(e) => onChange(Number(e.target.value))}
			/>
			<span className="scale-display-value">{text}</span>
		</span>
	);
}

/** How long the pointer rests on the edge before the Island or the Dock shows. */
export function EdgeDelayRange({
	value,
	disabled,
	onChange
}: {
	value: number;
	disabled?: boolean;
	onChange: (ms: number) => void;
}) {
	return (
		<Range
			value={value}
			min={0}
			max={800}
			step={50}
			text={value === 0 ? t("settings.plus.instant") : `${value} ms`}
			disabled={disabled}
			onChange={onChange}
		/>
	);
}
