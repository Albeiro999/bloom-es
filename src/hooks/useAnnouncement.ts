export interface Announcement {
	id: string;
	severity: "info" | "warning";
	title: string;
	body: string;
	url?: string;
}

/**
 * bloom-es: the upstream announcements feed (bloom.sehaz.space) is no longer
 * fetched. Its messages are written for the English Bloom and can point to its
 * releases, which would replace this build. The hook keeps its shape so the
 * windows that read it need no change; there is never an announcement.
 */
export function useAnnouncement() {
	return {
		announcement: null as Announcement | null,
		dismissed: true,
		dismiss: () => {}
	};
}
