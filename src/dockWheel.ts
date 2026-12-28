import type { AppInfo } from "./dockApps";

/** How much one notch of the wheel changes a volume. */
export const WHEEL_VOLUME_STEP = 0.02;

const plainPath = (path: string) => path.toLowerCase().replace(/\//g, "\\");
const fileName = (path: string) => plainPath(path).split("\\").pop()!;
// Their sound comes from a process that is not the one with the window.
const SHARED = /(msedge|chrome|brave|firefox|applicationframehost)(\.exe)?$|\\windowsapps\\/;

/** The audio sessions that are a program's: by its path, or else by the name of its
 * executable for browsers and packaged apps. */
export function sessionsOf<T extends { process_path: string | null }>(
	app: Pick<AppInfo, "path" | "icon_path" | "executable">,
	sessions: T[]
): T[] {
	const own = [app.path, app.icon_path, app.executable]
		.filter((value): value is string => !!value)
		.map(plainPath);
	const exact = sessions.filter((s) => s.process_path && own.includes(plainPath(s.process_path)));
	const packaged = !/[\\/]/.test(app.path);
	if (exact.length || !(packaged || own.some((path) => SHARED.test(path)))) return exact;
	const exe = app.executable ? fileName(app.executable) : packaged ? "" : fileName(app.path);
	if (!exe || exe.startsWith("applicationframehost")) return exact;
	const names = [exe, `${exe}.exe`];
	return sessions.filter((s) => s.process_path && names.includes(fileName(s.process_path)));
}
