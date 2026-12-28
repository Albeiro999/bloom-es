import { tCount, t, useTranslation } from "../i18n";
import "./UndoBar.css";

/** "2 deleted · Undo", with a line that says how long is left. Nothing with zero. */
export function UndoBar({ count, onUndo }: { count: number; onUndo: () => void }) {
	useTranslation();
	if (count === 0) return null;
	return (
		<div className="undo-bar" role="status">
			<span>{tCount("notch.clipboard.removed", count)}</span>
			<button type="button" onClick={onUndo}>
				{t("notch.clipboard.undo")}
			</button>
			<i key={count} aria-hidden="true" />
		</div>
	);
}
