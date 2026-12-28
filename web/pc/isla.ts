import "./bridge";
import "../../src/main";

// Open, the wheel is the Island's: the page would move behind it. The program stops the
// event on its way up, so this one looks first.
addEventListener(
	"wheel",
	(event) => {
		if (!document.querySelector(".bloom.expanded")) return;
		for (let at = event.target as Element | null; at; at = at.parentElement)
			if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY))
				return;
		event.preventDefault();
	},
	{ capture: true, passive: false }
);
