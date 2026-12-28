export interface JumpListItem {
	title: string;
	path: string;
	args: string;
	working_dir: string;
	icon_path?: string | null;
	category: string;
}

export interface JumpListData {
	recent: JumpListItem[];
	frequent: JumpListItem[];
	tasks: JumpListItem[];
}

/** What a program's menu shows of its jump list: recent files and then frequent ones,
 * each once, and its own actions. */
export function jumpRows(data: JumpListData | null | undefined) {
	const seen = new Set<string>();
	const recent = [...(data?.recent ?? []), ...(data?.frequent ?? [])].filter((item) => {
		const key = `${item.path}\n${item.args}`.toLowerCase();
		if (!item.title || seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	const tasks = (data?.tasks ?? []).filter((item) => item.title);
	return { recent: recent.slice(0, 5), tasks: tasks.slice(0, 4) };
}
