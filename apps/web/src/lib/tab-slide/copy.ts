/**
 * A still copy of what a tab shows. The page itself turns to the new tab at
 * once, so the copy is what slides away.
 */

/** Names that must not be on the page twice, and what would load again. */
const DROPPED = [
	"autofocus",
	"data-hold-menu",
	"data-hold-trigger",
	"data-swipe-tabs",
	"data-tab",
	"data-tab-row",
	"data-tab-slide",
	"href",
	"id",
	"name",
];

/** What the slide itself adds to a tab. */
const ADDED = "[data-tab-beside], [data-tab-leaving]";

/** What is further out of view than this is copied as an empty box. */
const SPARE_PX = 200;

/** Makes a copied element harmless: no names, no links, nothing that loads. */
export function quiet(copy: Element) {
	for (const element of [copy, ...copy.querySelectorAll("*")]) {
		for (const name of DROPPED) {
			element.removeAttribute(name);
		}
		if (element.matches("video, audio, iframe, source")) {
			element.removeAttribute("src");
			element.removeAttribute("autoplay");
		}
		if (element instanceof HTMLImageElement) {
			element.loading = "eager";
			element.decoding = "sync";
		}
	}
}

/** How far the boxes inside were scrolled, and what was typed in them. */
function carryOver(from: Element, to: Element, later: (() => void)[]) {
	const copies = [to, ...to.querySelectorAll("*")];
	const sources = [from, ...from.querySelectorAll("*")];
	for (const [index, source] of sources.entries()) {
		const copy = copies[index];
		if (!copy) {
			return;
		}
		if (
			(source instanceof HTMLInputElement &&
				copy instanceof HTMLInputElement &&
				source.type !== "file") ||
			(source instanceof HTMLTextAreaElement &&
				copy instanceof HTMLTextAreaElement)
		) {
			copy.value = source.value;
		}
		const { scrollLeft, scrollTop } = source;
		if (scrollLeft !== 0 || scrollTop !== 0) {
			later.push(() => {
				copy.scrollLeft = scrollLeft;
				copy.scrollTop = scrollTop;
			});
		}
	}
}

function copyInto(
	parent: Element,
	source: Element,
	view: { bottom: number; top: number },
	later: (() => void)[]
) {
	for (const node of source.childNodes) {
		if (!(node instanceof Element)) {
			parent.append(node.cloneNode());
			continue;
		}
		if (node.matches(ADDED)) {
			continue;
		}
		const box = node.getBoundingClientRect();
		const inside = box.top >= view.top && box.bottom <= view.bottom;
		const outside = box.bottom < view.top || box.top > view.bottom;
		if (box.height > 0 && inside) {
			const copy = node.cloneNode(true) as Element;
			carryOver(node, copy, later);
			parent.append(copy);
			continue;
		}
		const copy = node.cloneNode() as Element;
		parent.append(copy);
		if (box.height > 0 && outside && copy instanceof HTMLElement) {
			copy.style.boxSizing = "border-box";
			copy.style.height = `${box.height}px`;
			copy.style.width = `${box.width}px`;
			continue;
		}
		copyInto(copy, node, view, later);
		const { scrollLeft, scrollTop } = node;
		if (scrollLeft !== 0 || scrollTop !== 0) {
			later.push(() => {
				copy.scrollLeft = scrollLeft;
				copy.scrollTop = scrollTop;
			});
		}
	}
}

export interface StillCopy {
	box: HTMLElement;
	/** Once it is on the page: lists in it go where the reader had them. */
	settle: () => void;
	/** Where the first thing in it was on the screen, null when it is empty. */
	top: number | null;
}

/** Copies what is inside `source`, only its frame where it is out of view. */
export function stillCopy(source: HTMLElement): StillCopy {
	const box = document.createElement("div");
	const first = [...source.children].find(
		(child) => child.getBoundingClientRect().height > 0
	);
	const later: (() => void)[] = [];
	copyInto(
		box,
		source,
		{ bottom: window.innerHeight + SPARE_PX, top: -SPARE_PX },
		later
	);
	quiet(box);
	box.inert = true;
	box.setAttribute("aria-hidden", "true");
	box.dataset.tabLeaving = "";
	box.className = source.className;
	return {
		box,
		settle: () => {
			for (const run of later) {
				run();
			}
		},
		top: first ? first.getBoundingClientRect().top : null,
	};
}
