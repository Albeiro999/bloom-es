import { t, useTranslation } from "../i18n";

interface ClipboardPanelProps {
	/** Copied texts, newest first. */
	items: string[];
	onPaste: (text: string) => void;
	onClear: () => void;
}

export function ClipboardPanel({ items, onPaste, onClear }: ClipboardPanelProps) {
	useTranslation();

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<span className="qp-title">{t("notch.clipboard.title")}</span>
				<button type="button" className="qp-btn" disabled={items.length === 0} onClick={onClear}>
					{t("notch.clipboard.clear")}
				</button>
			</div>
			{items.length === 0 ? (
				<div className="qp-empty">{t("notch.clipboard.empty")}</div>
			) : (
				<ul className="qp-list qp-clip-list" onWheel={(e) => e.stopPropagation()}>
					{items.map((text) => (
						<li key={text} className="qp-row">
							<button
								type="button"
								className="qp-row-main"
								title={text}
								onClick={() => onPaste(text)}
							>
								<span className="qp-clip-text">{text}</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
