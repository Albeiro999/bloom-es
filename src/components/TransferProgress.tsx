import { motion, useReducedMotion } from "framer-motion";
import { t, useTranslation } from "../i18n";
import { formatMB, type Transfer } from "../transfers";
import "./TransferProgress.css";

/**
 * Compact view of a download or copy in the collapsed Island. `notice` is the
 * name of a download that just finished: it shows "Download finished" once.
 */
export function TransferProgress({
	transfer,
	notice
}: {
	transfer: Transfer | null;
	notice: string | null;
}) {
	useTranslation();
	const reducedMotion = useReducedMotion();
	let name = "";
	let meta = "";
	let percent: number | null = null;
	if (notice !== null) {
		name = notice;
		meta = t("notch.transfers.finished");
	} else if (transfer) {
		percent = transfer.percent;
		if (transfer.kind === "download") {
			name = transfer.name;
			meta =
				transfer.speed === null
					? t("notch.transfers.downloadNoSpeed", { mb: formatMB(transfer.bytes) })
					: t("notch.transfers.download", {
							mb: formatMB(transfer.bytes),
							speed: formatMB(transfer.speed)
						});
		} else {
			name = transfer.name || t("notch.transfers.copying");
			meta = percent !== null ? t("notch.transfers.percent", { percent }) : "";
		}
	}
	return (
		<motion.div
			className="transfer-progress"
			role={notice !== null ? "status" : undefined}
			aria-live={notice !== null ? "polite" : "off"}
			aria-label={meta ? `${name}: ${meta}` : name}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0 }}
			transition={{ duration: reducedMotion ? 0 : 0.15 }}
		>
			<span className="transfer-name">{name}</span>
			<span className="transfer-meta">{meta}</span>
			{notice === null && (
				<span className="transfer-bar" aria-hidden="true">
					<span
						className={percent === null ? "transfer-bar-fill indeterminate" : "transfer-bar-fill"}
						style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }}
					/>
				</span>
			)}
		</motion.div>
	);
}
