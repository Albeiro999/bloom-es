import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppWindow, Clock, Plus, Trash2, X } from "lucide-react";
import type { AppInfo } from "../dockApps";
import { t, useTranslation } from "../i18n";
import { errorMessage } from "../errorMessages";
import {
	NORMAL_PROFILE_ID,
	isValidTime,
	parseProfiles,
	type Profile,
	type ProfileRule
} from "../profiles";
import { useUndoableRemoval } from "../hooks/useUndoableRemoval";
import { UndoBar } from "../components/UndoBar";
import { SettingRow } from "./SettingRow";
import "./ProfilesSection.css";

interface ProfilesSectionProps {
	profiles: string;
	active: string;
	onSave: (name: string) => Promise<void>;
	onRemove: (ids: string[]) => void;
	onRules: (id: string, rules: ProfileRule[]) => void;
}

/** The open programs and the ones in the Dock: what a rule calls each → its name. */
async function loadPrograms(): Promise<Map<string, string>> {
	const lists = await Promise.all(
		["load_pinned_apps", "get_active_windows"].map((command) =>
			invoke<AppInfo[]>(command).catch(() => [])
		)
	);
	const names = new Map<string, string>();
	for (const { name, path, executable } of lists.flat()) {
		// A Store or web app goes by its id: its window belongs to a program others share.
		const file = (executable ?? path).split(/[\\/]/).pop()!;
		const id = (/!|_crx_/i.test(path) ? path : file).toLowerCase();
		if (/\.exe$|!|_crx_/.test(id) && id !== "bloom.exe" && !names.has(id)) names.set(id, name);
	}
	return new Map([...names].sort((a, b) => a[1].localeCompare(b[1])));
}

function ProgramSelect({ exe, onChange }: { exe: string; onChange: (exe: string) => void }) {
	const [programs, setPrograms] = useState(new Map<string, string>());
	const load = () => void loadPrograms().then(setPrograms);
	useEffect(load, []);
	const current = exe.toLowerCase();
	return (
		<select
			className="settings-select"
			aria-label={t("settings.general.profilesRuleApp")}
			value={current}
			// One opened just now is there too.
			onFocus={load}
			onChange={(e) => onChange(e.target.value)}
		>
			{!programs.has(current) && (
				<option value={current} disabled={!current}>
					{exe || t("settings.plus.profiles.choose")}
				</option>
			)}
			{[...programs].map(([value, name]) => (
				<option key={value} value={value}>
					{name}
				</option>
			))}
		</select>
	);
}

function RuleRow({
	rule,
	onChange,
	onRemove
}: {
	rule: ProfileRule;
	onChange: (rule: ProfileRule) => void;
	onRemove: () => void;
}) {
	const time = (label: string, value: string, set: (value: string) => ProfileRule) => (
		<label className="profile-time">
			{label}
			<input
				type="time"
				className="settings-input"
				value={value}
				onChange={(e) => isValidTime(e.target.value) && onChange(set(e.target.value))}
			/>
		</label>
	);
	const Icon = rule.kind === "time" ? Clock : AppWindow;
	return (
		<div className="extra-folder-row">
			<Icon size={14} strokeWidth={1.75} aria-hidden="true" />
			{rule.kind === "time" ? (
				<>
					{time(t("settings.general.profilesRuleFrom"), rule.from, (from) => ({ ...rule, from }))}
					{time(t("settings.general.profilesRuleTo"), rule.to, (to) => ({ ...rule, to }))}
				</>
			) : (
				<ProgramSelect exe={rule.exe} onChange={(exe) => onChange({ ...rule, exe })} />
			)}
			<button
				type="button"
				className="extra-folder-remove"
				title={t("settings.general.profilesRuleRemove")}
				aria-label={t("settings.general.profilesRuleRemove")}
				onClick={onRemove}
			>
				<X size={14} strokeWidth={2} aria-hidden="true" />
			</button>
		</div>
	);
}

function ProfileRows({
	profile,
	isActive,
	onRemove,
	onRules
}: {
	profile: Profile;
	isActive: boolean;
	onRemove: () => void;
	onRules: (rules: ProfileRule[]) => void;
}) {
	const { rules } = profile;
	const isNormal = profile.id === NORMAL_PROFILE_ID;
	return (
		<>
			<SettingRow
				label={isNormal ? t("settings.general.profilesNormal") : profile.name}
				desc={
					isNormal
						? t("settings.plus.profiles.normalDesc")
						: rules.length === 0
							? t("settings.plus.profiles.when")
							: undefined
				}
			>
				{isActive && <span className="profile-active">{t("settings.general.profilesActive")}</span>}
				{!isNormal && (
					<button
						type="button"
						className="settings-icon-button"
						title={t("settings.general.profilesDelete")}
						aria-label={`${t("settings.general.profilesDelete")}: ${profile.name}`}
						onClick={onRemove}
					>
						<Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
					</button>
				)}
			</SettingRow>
			{!isNormal && (
				<div className="setting-block">
					{rules.map((rule, index) => (
						<RuleRow
							key={index}
							rule={rule}
							onChange={(next) => onRules(rules.map((r, i) => (i === index ? next : r)))}
							onRemove={() => onRules(rules.filter((_, i) => i !== index))}
						/>
					))}
					<button
						type="button"
						className="settings-button"
						onClick={() => onRules([...rules, { kind: "time", from: "22:00", to: "06:00" }])}
					>
						<Plus size={13} strokeWidth={2} aria-hidden="true" />
						{t("settings.plus.profiles.atTime")}
					</button>
					<button
						type="button"
						className="settings-button"
						onClick={() => onRules([...rules, { kind: "app", exe: "" }])}
					>
						<Plus size={13} strokeWidth={2} aria-hidden="true" />
						{t("settings.plus.profiles.withApp")}
					</button>
				</div>
			)}
		</>
	);
}

/** The profiles with their rules, and a field to keep the current setup as a new one. */
export function ProfilesSection({
	profiles,
	active,
	onSave,
	onRemove,
	onRules
}: ProfilesSectionProps) {
	useTranslation();
	const [name, setName] = useState("");
	const [error, setError] = useState("");
	const { removing, remove, undo } = useUndoableRemoval(onRemove);
	const list = parseProfiles(profiles).filter(({ id }) => !removing.includes(id));

	const save = async (e: FormEvent) => {
		e.preventDefault();
		try {
			await onSave(name.trim());
			setName("");
			setError("");
		} catch (reason) {
			console.error("Could not save the profile:", reason);
			const why = errorMessage(reason, t("settings.general.tryAgain"));
			setError(t("settings.general.profilesSaveFailed", { error: why }));
		}
	};

	return (
		<>
			{list.length === 0 && <p className="setting-note">{t("settings.general.profilesEmpty")}</p>}
			{list.map((profile) => (
				<ProfileRows
					key={profile.id}
					profile={profile}
					isActive={profile.id === (active || NORMAL_PROFILE_ID)}
					onRemove={() => remove(profile.id)}
					onRules={(rules) => onRules(profile.id, rules)}
				/>
			))}
			<form className="setting-item profile-new" onSubmit={(e) => void save(e)}>
				<input
					type="text"
					className="settings-input"
					aria-label={t("settings.general.profilesName")}
					placeholder={t("settings.plus.profiles.names")}
					value={name}
					maxLength={40}
					onChange={(e) => setName(e.target.value)}
				/>
				<button type="submit" className="settings-button" disabled={!name.trim()}>
					{t("settings.plus.profiles.save")}
				</button>
			</form>
			{error && (
				<p className="setting-warning" role="alert">
					{error}
				</p>
			)}
			<UndoBar count={removing.length} onUndo={undo} />
		</>
	);
}
