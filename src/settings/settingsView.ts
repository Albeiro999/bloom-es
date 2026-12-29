import { createContext } from "react";
import type { SettingsTab } from "./types";

/** What the rows of the open tab need to know. None outside Settings. */
export interface SettingsView {
	tab: SettingsTab;
	/** Only the essential rows. */
	short: boolean;
	/** Whether the row is away from its default. */
	isChanged: (previewId: string) => boolean;
	reset: (previewId: string) => void;
}

export const SettingsViewContext = createContext<SettingsView | null>(null);

/** Inside the options of another row, which decides for them. */
export const InsideRow = createContext(false);
