import { invoke } from "@tauri-apps/api/core";
import { ArrowUpDown, Cpu, HardDrive, MemoryStick } from "lucide-react";
import { memo, useSyncExternalStore } from "react";

export const METRICS = ["cpu", "ram", "disk", "net"] as const;
export type Metric = (typeof METRICS)[number];

const EVERY_MS = 3000;
const ICONS = { cpu: Cpu, ram: MemoryStick, disk: HardDrive, net: ArrowUpDown };

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes}B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
	return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
}

const READ: Record<Metric, () => Promise<string>> = {
	cpu: async () => `${await invoke<number>("get_cpu_usage")}%`,
	ram: async () => `${Math.round(await invoke<number>("get_ram_usage"))}%`,
	disk: async () => `${await invoke<number>("get_disk_space")}GB`,
	net: async () => {
		const [up, down] = await invoke<[number, number]>("get_network_speed");
		return `↑${formatBytes(up)} ↓${formatBytes(down)}`;
	}
};

let shown: Record<Metric, string> = { cpu: "0%", ram: "0%", disk: "0GB", net: "↑0B ↓0B" };
const watching = new Set<() => void>();

/** Reads these every three seconds, all at once, until the returned function is called. */
export function pollMetrics(ids: readonly Metric[]): () => void {
	let stopped = false;
	const read = async () => {
		const read = await Promise.all(
			ids.map((id) =>
				READ[id]().catch((error) => {
					console.warn(`${id}:`, error);
					// The last one stays.
					return shown[id];
				})
			)
		);
		if (stopped || ids.every((id, i) => shown[id] === read[i])) return;
		shown = { ...shown, ...Object.fromEntries(ids.map((id, i) => [id, read[i]])) };
		for (const tell of watching) tell();
	};
	void read();
	const timer = setInterval(() => void read(), EVERY_MS);
	return () => {
		stopped = true;
		clearInterval(timer);
	};
}

const watch = (tell: () => void) => {
	watching.add(tell);
	return () => void watching.delete(tell);
};

/** One reading of the PC beside the clock. */
export const StatusMetricsWidget = memo(function StatusMetricsWidget({ id }: { id: Metric }) {
	const Icon = ICONS[id];
	return (
		<>
			<Icon size={12} strokeWidth={2} />
			<span className="label">{useSyncExternalStore(watch, () => shown[id])}</span>
		</>
	);
});
