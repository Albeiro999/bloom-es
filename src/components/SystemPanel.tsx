import { t, tCount, useTranslation } from "../i18n";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpDown, Cpu, HardDrive, MemoryStick, MonitorCog } from "lucide-react";
import { formatBytes, formatPercent } from "../regional";
import "./SystemPanel.css";

interface SystemSnapshot {
	cpu_percent: number;
	cpu_cores: number;
	memory_used_bytes: number;
	memory_total_bytes: number;
	disk_free_bytes: number;
	disk_total_bytes: number;
	net_down_bps: number;
	net_up_bps: number;
	gpu_percent: number | null;
}

/** One reading a second: the lines are of the last minute. */
export const SAMPLES = 60;
/** The least a line is wide for: the panel is often open just for a few seconds. */
const FIRST_SAMPLES = 12;
export const DISK_SEGMENTS = 12;
/** What fills the height of the network's line at least, so a quiet one looks quiet. */
const QUIET_BPS = 100_000;

/** How busy the processor or the memory is. */
export function alertOf(percent: number): "warm" | "hot" | null {
	if (percent > 90) return "hot";
	return percent > 75 ? "warm" : null;
}

const share = (part: number, whole: number) =>
	whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 0;

/** How many pieces of the disk's bar are lit: one as soon as there is something in it, and all
 * of them only when it is full. */
export function litSegments(used: number): number {
	if (used <= 0) return 0;
	if (used >= 1) return DISK_SEGMENTS;
	return Math.min(DISK_SEGMENTS - 1, Math.max(1, Math.round(used * DISK_SEGMENTS)));
}

/** The points of a line in a box of 100 by 100, with the newest at the right. */
export function sparkPoints(values: readonly number[], max: number): [number, number][] {
	const step = 100 / (Math.max(FIRST_SAMPLES, values.length) - 1);
	return values.map((value, i) => [
		100 - (values.length - 1 - i) * step,
		97 - share(value, max) * 94
	]);
}

function gpuDetail(percent: number | null | undefined): string | undefined {
	if (percent == null) return undefined;
	if (percent < 15) return t("notch.system.quiet");
	if (percent < 60) return t("notch.system.active");
	return t("notch.system.busy");
}

/** Each of `lines` under the ones before it. */
function Sparkline({
	lines,
	max,
	label
}: {
	lines: readonly (readonly number[])[];
	max: number;
	label: string;
}) {
	return (
		<svg
			className="sys-spark"
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			role="img"
			aria-label={t("surfaces4c.system.lastMinute", { label })}
		>
			{lines
				.map((values, i) => {
					const points = sparkPoints(values, max);
					if (points.length < 2) return null;
					const line = `M${points.join("L")}`;
					return (
						<g key={i} className={i ? "sys-spark-second" : undefined}>
							<path className="sys-spark-area" d={`${line}V100H${points[0][0]}Z`} />
							<path className="sys-spark-line" d={line} />
						</g>
					);
				})
				.reverse()}
		</svg>
	);
}

/** A ring with its percentage inside. */
function Ring({ percent, label }: { percent: number | undefined; label: string }) {
	const text = percent === undefined ? "—" : formatPercent(percent / 100);
	return (
		<div
			className="sys-ring"
			role="meter"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(percent ?? 0)}
			aria-valuetext={text}
		>
			<svg viewBox="0 0 48 48" aria-hidden="true">
				<circle className="sys-ring-track" cx="24" cy="24" r="21" />
				<circle
					className="sys-ring-level"
					cx="24"
					cy="24"
					r="21"
					pathLength={100}
					strokeDasharray={`${percent ?? 0} 200`}
					// A round end with no length would still leave its dot.
					opacity={percent ? 1 : 0}
				/>
			</svg>
			<span>{text}</span>
		</div>
	);
}

function Tile({
	name,
	icon: Icon,
	label,
	percent,
	children
}: {
	name: string;
	icon: typeof Cpu;
	label: string;
	/** With it, the tile says when it is high. */
	percent?: number;
	children: ReactNode;
}) {
	const alert = percent === undefined ? null : alertOf(percent);
	return (
		<div className={`sys-tile sys-tile--${name}`} data-alert={alert ?? undefined}>
			<div className="sys-tile-head">
				<Icon className="sys-tile-icon" size={11} strokeWidth={2.2} />
				<span className="sys-tile-label">{label}</span>
				{alert && <span className="sys-alert">{t(`surfaces4c.system.${alert}`)}</span>}
			</div>
			{children}
		</div>
	);
}

export function SystemPanel() {
	useTranslation();
	const [history, setHistory] = useState<readonly SystemSnapshot[]>([]);
	const now: SystemSnapshot | undefined = history[history.length - 1];

	useEffect(() => {
		let alive = true;
		let timer = 0;

		const tick = async () => {
			try {
				const next = await invoke<SystemSnapshot>("get_system_snapshot");
				if (!alive) return;
				setHistory((before) => [...before, next].slice(-SAMPLES));
			} catch (error) {
				console.warn("[system] snapshot failed:", error);
			}
			if (alive) timer = window.setTimeout(() => void tick(), 1000);
		};

		void tick();
		return () => {
			alive = false;
			window.clearTimeout(timer);
		};
	}, []);

	const cpuLabel = t("notch.system.processor");
	const memoryLabel = t("notch.system.memory");
	const networkLabel = t("notch.system.network");
	const diskLabel = t("notch.system.storage");
	const memory = now && share(now.memory_used_bytes, now.memory_total_bytes) * 100;
	const diskUsed = now ? Math.max(0, now.disk_total_bytes - now.disk_free_bytes) : 0;
	const disk = now ? share(diskUsed, now.disk_total_bytes) : 0;
	const down = history.map((one) => one.net_down_bps);
	const up = history.map((one) => one.net_up_bps);

	return (
		<div className="sys-panel" role="region" aria-label={t("notch.system.title")}>
			<div className="sys-header">
				<span className="sys-title">{t("notch.system.title")}</span>
			</div>

			<div className="sys-grid">
				<Tile name="cpu" icon={Cpu} label={cpuLabel} percent={now?.cpu_percent}>
					<Ring percent={now?.cpu_percent} label={cpuLabel} />
					<Sparkline lines={[history.map((one) => one.cpu_percent)]} max={100} label={cpuLabel} />
					<div className="sys-tile-detail">
						{now && tCount("notch.system.coreCount", now.cpu_cores)}
					</div>
				</Tile>
				<Tile name="memory" icon={MemoryStick} label={memoryLabel} percent={memory}>
					<Ring percent={memory} label={memoryLabel} />
					<div className="sys-tile-value">{now ? formatBytes(now.memory_used_bytes) : "—"}</div>
					<div className="sys-tile-detail">
						{now && t("notch.system.ofTotal", { total: formatBytes(now.memory_total_bytes) })}
					</div>
				</Tile>
				<Tile name="network" icon={ArrowUpDown} label={networkLabel}>
					<Sparkline
						lines={[down, up]}
						max={Math.max(QUIET_BPS, ...down, ...up)}
						label={networkLabel}
					/>
					<div className="sys-tile-value">
						{now ? t("notch.system.download", { value: formatBytes(now.net_down_bps, true) }) : "—"}
					</div>
					<div className="sys-tile-detail">
						{now && t("notch.system.upload", { value: formatBytes(now.net_up_bps, true) })}
					</div>
				</Tile>
				<Tile name="disk" icon={HardDrive} label={diskLabel}>
					<div
						className="sys-segments"
						role="meter"
						aria-label={diskLabel}
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(disk * 100)}
						aria-valuetext={t("surfaces4c.system.diskUsed", { value: formatBytes(diskUsed) })}
					>
						{Array.from({ length: DISK_SEGMENTS }, (_, i) => (
							<i key={i} className={i < litSegments(disk) ? "is-lit" : undefined} />
						))}
					</div>
					<div className="sys-tile-value">{now ? formatBytes(now.disk_free_bytes) : "—"}</div>
					<div className="sys-tile-detail">
						{now && t("notch.system.freeOfTotal", { total: formatBytes(now.disk_total_bytes) })}
					</div>
				</Tile>
				<Tile name="gpu" icon={MonitorCog} label={t("notch.system.graphics")}>
					<div className="sys-tile-value">
						{now?.gpu_percent == null ? "—" : formatPercent(now.gpu_percent / 100)}
					</div>
					<div className="sys-tile-detail">{gpuDetail(now?.gpu_percent)}</div>
				</Tile>
			</div>
		</div>
	);
}
