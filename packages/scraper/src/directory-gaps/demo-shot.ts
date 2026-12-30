/**
 * Which part of a component's docs page is its live demo, and what the photo
 * of it looks like. No browser here: demo-browser.ts reads the page.
 */

/** Where docs sites put a demo, the surest sign first. */
export const DEMO_SELECTORS: readonly string[] = [
	'[data-slot="preview"], [data-slot="component-preview"], [data-component-preview]',
	'[class*="component-preview" i], [class*="componentpreview" i]',
	'iframe[src*="preview" i], iframe[src*="/demo" i], iframe[src*="/view/" i], iframe[src*="example" i], iframe[src*="storybook" i]',
	'[role="tabpanel"]',
	'main [data-preview], main [class*="preview" i], article [class*="preview" i]',
	'main [class*="demo" i], article [class*="demo" i], main [id*="demo" i]',
	'main [class*="example" i], article [class*="example" i], .sb-story, .docs-story',
];

/** One element of the page that matched a selector. */
export interface DemoBox {
	/** Shows a code block. */
	code: boolean;
	height: number;
	id: string;
	/** In the menu, the header, the footer or a side column of the site. */
	outside: boolean;
	/** The place of its selector in DEMO_SELECTORS. */
	rule: number;
	/** For a tab panel: the name of its tab. */
	tab?: string;
	/** The start of its text. */
	text: string;
	top: number;
	visible: boolean;
	width: number;
}

const MIN_WIDTH = 240;
const MIN_HEIGHT = 100;
/** Taller than this it is the page, not one demo. */
export const MAX_DEMO_HEIGHT = 1200;
const DEMO_TAB_RE = /preview|demo|example/i;
const NOT_READY_RE =
	/^(?:loading|please wait|something went wrong|error)\b.{0,40}$/i;

function isDemo(box: DemoBox): boolean {
	return (
		box.visible &&
		!box.outside &&
		!box.code &&
		box.width >= MIN_WIDTH &&
		box.height >= MIN_HEIGHT &&
		box.height <= MAX_DEMO_HEIGHT &&
		(box.tab === undefined || DEMO_TAB_RE.test(box.tab)) &&
		!NOT_READY_RE.test(box.text.trim())
	);
}

/** The first demo of the page by the surest sign it has, or undefined. */
export function pickDemo(boxes: readonly DemoBox[]): DemoBox | undefined {
	return boxes
		.filter(isDemo)
		.sort(
			(a, b) =>
				a.rule - b.rule ||
				a.top - b.top ||
				b.width * b.height - a.width * a.height
		)[0];
}

export interface DemoColours {
	/** The colour around the demo, as #rrggbb. */
	background: string;
	/** Share of the pixels that are not the background, 0 to 1. */
	drawn: number;
}

/** A button on a wide canvas draws about one pixel in a hundred. */
export const MIN_DRAWN = 0.003;
const NEAR = 24;
/** The edge itself is often a border line, so it is read a little inside. */
const EDGE_INSET = 0.03;

const hex = (value: number) => Math.round(value).toString(16).padStart(2, "0");

/** The most common colour near the edge, and how much is drawn on it. */
export function demoColours(
	rgba: ArrayLike<number>,
	width: number,
	height: number
): DemoColours {
	const at = (x: number, y: number): [number, number, number] => {
		const index = (y * width + x) * 4;
		return [rgba[index] ?? 0, rgba[index + 1] ?? 0, rgba[index + 2] ?? 0];
	};
	const inset = Math.max(2, Math.round(Math.min(width, height) * EDGE_INSET));
	const sums = new Map<string, [number, number, number, number]>();
	const count = (x: number, y: number) => {
		const [r, g, b] = at(x, y);
		const key = [r, g, b].map((value) => Math.floor(value / 8)).join();
		const sum = sums.get(key) ?? [0, 0, 0, 0];
		sums.set(key, [sum[0] + r, sum[1] + g, sum[2] + b, sum[3] + 1]);
	};
	for (let x = inset; x < width - inset; x++) {
		count(x, inset);
		count(x, height - 1 - inset);
	}
	for (let y = inset; y < height - inset; y++) {
		count(inset, y);
		count(width - 1 - inset, y);
	}
	const [r, g, b, pixels] = [...sums.values()].sort(
		(a, c) => c[3] - a[3]
	)[0] ?? [0, 0, 0, 1];
	const colour = [r / pixels, g / pixels, b / pixels];
	let drawn = 0;
	for (let y = inset; y < height - inset; y++) {
		for (let x = inset; x < width - inset; x++) {
			const pixel = at(x, y);
			if (
				pixel.some(
					(value, part) => Math.abs(value - (colour[part] ?? 0)) > NEAR
				)
			) {
				drawn++;
			}
		}
	}
	return {
		background: `#${colour.map(hex).join("")}`,
		drawn: drawn / Math.max(1, width * height),
	};
}
