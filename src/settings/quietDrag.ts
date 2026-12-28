/**
 * Silences dnd-kit's own help for screen readers: it is in English only and
 * explains keys that these lists do not use. Each list says how it changes.
 */
export const QUIET_DRAG = {
	screenReaderInstructions: { draggable: "" },
	announcements: {
		onDragStart: () => undefined,
		onDragOver: () => undefined,
		onDragEnd: () => undefined,
		onDragCancel: () => undefined
	}
};
