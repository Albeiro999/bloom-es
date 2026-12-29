import { useEffect, useId, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppWindow, Clock, Play, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { AppInfo } from "../dockApps";
import { getLocale, t, tCount, useTranslation } from "../i18n";
import { errorMessage } from "../errorMessages";
import {
	NORMAL_PROFILE_ID,
	isValidTime,
	ownProfile,
	parseProfiles,
	profileDiff,
	TRIAL_PROFILE_ID,
	type Profile,
	type ProfileRule
} from "../profiles";
import { settingNow, useSettingsRead } from "../hooks/useSettingStore";
import { useUndoableRemoval } from "../hooks/useUndoableRemoval";
import { UndoBar } from "../components/UndoBar";
import { defaultOf } from "./rowSettings";
import { SettingRow } from "./SettingRow";
import { normalizeText } from "./types";
import "./ProfilesSection.css";

interface ProfilesSectionProps {
	profiles: string;
	active: string;
	onSave: (name: string) => Promise<void>;
	onRemove: (ids: string[]) => void;
	onRules: (id: string, rules: ProfileRule[]) => void;
	/** Puts it in effect for some seconds. */
	onTry: (id: string) => Promise<void>;
	/** Keeps Bloom as it is now in that profile. */
	onUpdate: (id: string) => Promise<void>;
}

interface Program {
	/** What a rule calls it. */
	id: string;
	name: string;
	icon: string | null;
}

/** The programs of the PC, with the open ones and the ones in the Dock. */
async function loadPrograms(): Promise<Program[]> {
	const lists = await Promise.all(
		["load_pinned_apps", "get_active_windows", "get_installed_apps"].map((command) =>
			invoke<AppInfo[]>(command).catch(() => [])
		)
	);
	const programs = new Map<string, Program>();
	for (const { name, path, executable, icon } of lists.flat()) {
		// A Store or web app goes by its id: its window belongs to a program others share.
		const file = (executable ?? path).split(/[\\/]/).pop()!;
		const id = (/!|_crx_/i.test(path) ? path : file).toLowerCase();
		if (!/\.exe$|!|_crx_/.test(id) || id === "bloom.exe") continue;
		const known = programs.get(id);
		if (!known) programs.set(id, { id, name, icon });
		else known.icon ??= icon;
	}
	return [...programs.values()].sort((a, b) => a.name.localeCompare(b.name, getLocale()));
}

function ProgramSelect({ exe, onChange }: { exe: string; onChange: (exe: string) => void }) {
	const group = useId();
	const [programs, setPrograms] = useState<Program[] | null>(null);
	const [open, setOpen] = useState(!exe);
	const [search, setSearch] = useState("");
	// Again each time it opens: a program opened just now is there too.
	useEffect(() => void loadPrograms().then(setPrograms), [open]);
	const current = exe.toLowerCase();
	const query = normalizeText(search.trim());
	const found = programs?.filter(({ id, name }) => normalizeText(`${name} ${id}`).includes(query));
	const chosen = programs?.find(({ id }) => id === current);
	return (
		<div className="profile-program">
			<button
				type="button"
				className="settings-select"
				aria-label={t("settings.general.profilesRuleApp")}
				aria-expanded={open}
				onClick={() => setOpen(!open)}
			>
				{chosen?.name ?? (exe || t("settings.plus.profiles.choose"))}
			</button>
			{open && (
				<>
					<input
						type="text"
						className="settings-input"
						placeholder={t("settings.dock.groupSearch")}
						aria-label={t("settings.dock.groupSearch")}
						value={search}
						autoFocus
						onChange={(e) => setSearch(e.target.value)}
					/>
					<div className="group-app-list" role="radiogroup">
						{found?.length ? (
							found.map(({ id, name, icon }) => (
								<label key={id} className="group-app-row">
									<input
										type="radio"
										name={group}
										checked={id === current}
										onChange={() => onChange(id)}
										onClick={() => setOpen(false)}
									/>
									<span className="group-app-icon">
										{icon ? <img src={icon} alt="" draggable={false} /> : name[0]}
									</span>
									<span className="group-app-name">{name}</span>
								</label>
							))
						) : (
							<p className="setting-note">
								{t(found ? "settings.dock.groupNoResults" : "settings.dock.groupLoading")}
							</p>
						)}
					</div>
				</>
			)}
		</div>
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
	base,
	busy,
	onRemove,
	onRules,
	onTry,
	onUpdate
}: {
	profile: Profile;
	isActive: boolean;
	/** The settings of Normal, to tell what this one changes. */
	base: (key: string) => string | null;
	busy: boolean;
	onRemove: () => void;
	onRules: (rules: ProfileRule[]) => void;
	onTry: () => void;
	onUpdate: () => void;
}) {
	const { rules } = profile;
	const isNormal = profile.id === NORMAL_PROFILE_ID;
	const { count, areas } = profileDiff(profile, base);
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
					<span className="profile-diff">
						{count === 0
							? t("settings.plus.profiles.same")
							: `${tCount("settings.plus.profiles.changes", count)}: ${areas
									.map((area) => t(`settings.tabs.${area}`))
									.join(", ")}`}
					</span>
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
					<button
						type="button"
						className="settings-button"
						disabled={busy || isActive}
						title={t("settings.plus.profiles.tryDesc")}
						onClick={onTry}
					>
						<Play size={13} strokeWidth={2} aria-hidden="true" />
						{t("settings.plus.profiles.try")}
					</button>
					<button
						type="button"
						className="settings-button"
						disabled={busy}
						title={t("settings.plus.profiles.updateDesc")}
						onClick={onUpdate}
					>
						<RefreshCw size={13} strokeWidth={2} aria-hidden="true" />
						{t("settings.plus.profiles.update")}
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
	onRules,
	onTry,
	onUpdate
}: ProfilesSectionProps) {
	useTranslation();
	const [name, setName] = useState("");
	const [error, setError] = useState("");
	const { removing, remove, undo } = useUndoableRemoval(onRemove);
	const [busy, setBusy] = useState(false);
	const trying = active === TRIAL_PROFILE_ID;
	const all = parseProfiles(profiles);
	const list = all.filter(({ id }) => id !== TRIAL_PROFILE_ID && !removing.includes(id));

	// While Normal is in effect, what it holds is what is on now; its copy is from the last time.
	const normal =
		trying || ownProfile(active) ? all.find(({ id }) => id === NORMAL_PROFILE_ID) : undefined;
	const base = (key: string) => (normal ? normal.settings[key] : settingNow(key)) ?? defaultOf(key);
	const kept = [...new Set(all.flatMap(({ settings }) => Object.keys(settings)))];
	useSettingsRead(kept, () => JSON.stringify(kept.map(settingNow)));

	const run = async (job: () => Promise<void>) => {
		setBusy(true);
		try {
			await job();
			setError("");
		} catch (reason) {
			console.error("Could not save the profile:", reason);
			const why = errorMessage(reason, t("settings.general.tryAgain"));
			setError(t("settings.general.profilesSaveFailed", { error: why }));
		}
		setBusy(false);
	};
	const save = (e: FormEvent) => {
		e.preventDefault();
		void run(async () => {
			await onSave(name.trim());
			setName("");
		});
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
					base={base}
					busy={busy || trying}
					onRules={(rules) => onRules(profile.id, rules)}
					onTry={() => void run(() => onTry(profile.id))}
					onUpdate={() => void run(() => onUpdate(profile.id))}
				/>
			))}
			<form className="setting-item profile-new" onSubmit={save}>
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
