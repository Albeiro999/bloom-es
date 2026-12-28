import "./bridge";
import "../../src/dock-main";

// A finger leaves when it lifts, but the mouse that the browser imitates stays: the
// Dock would go on showing the window under it, over the page.
addEventListener(
	"touchend",
	({ target }) => {
		setTimeout(() => target?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })), 80);
	},
	{ passive: true }
);
