// The browser that takes screenshots for the picture jobs (#171), made up: it
// asks the made-up sites for their pages and answers with drawn pictures. It
// has only what cover-browser.ts and demo-browser.ts use of Playwright.

import { picture } from "./outside.picture.mjs";

const HIDDEN = /<(head|script|style)[\s>][\s\S]*?<\/\1>/g;
const TAGS = /<[^>]+>/g;
const SPACES = /\s+/g;
const TITLE = /<title>([^<]*)<\/title>/;
const OG_IMAGE = /<meta property="og:image" content="([^"]*)"/;
/** The mark of a live demo that the site's own docs pages carry. */
const DEMO = 'data-slot="preview"';

/** Every page has a colour of its own, so no two photos are the same. */
function colourOf(address) {
	let sum = 7;
	for (const letter of address) {
		sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
	}
	return [60 + (sum % 160), 60 + ((sum * 7) % 160), 60 + ((sum * 13) % 160)];
}

/** What the page's own scripts would answer, by the name of the script. */
const READS = {
	markDemos: (html) =>
		html.includes(DEMO)
			? [
					{
						code: false,
						height: 350,
						id: "0",
						outside: false,
						rule: 0,
						text: "Save",
						top: 300,
						visible: true,
						width: 700,
					},
				]
			: [],
	readPage: (html) => ({
		html,
		text: html
			.replace(HIDDEN, " ")
			.replace(TAGS, " ")
			.replace(SPACES, " ")
			.trim(),
		title: html.match(TITLE)?.[1] ?? "",
	}),
	readPageInfo: (html) => ({
		...READS.readPage(html),
		hasPasswordField: false,
		og: html.match(OG_IMAGE)?.[1] ?? "",
	}),
};

/** The pixels of a photo: dark in the middle of a white canvas. */
function demoPixels(b64) {
	const side = 40;
	const rgba = [];
	for (let y = 0; y < side; y += 1) {
		for (let x = 0; x < side; x += 1) {
			const middle = Math.max(Math.abs(x - 20), Math.abs(y - 20)) < 6;
			const shade = middle ? 0 : 255;
			rgba.push(shade, shade, shade, 255);
		}
	}
	return { height: side, rgba, webp: b64, width: side };
}

/** The pixels of a screenshot: from dark to light, so it is not blank. */
function shotPixels({ height, width }) {
	const rgba = [];
	for (let y = 0; y < height; y += 1) {
		const shade = Math.round((y / height) * 240);
		for (let x = 0; x < width; x += 1) {
			rgba.push(shade, shade, shade, 255);
		}
	}
	return rgba;
}

const nothing = () => Promise.resolve();

function newPage() {
	let address = "about:blank";
	let html = "";
	return Promise.resolve({
		close: nothing,
		evaluate: (script, given) => {
			const read = READS[script.name];
			if (read) {
				return Promise.resolve(read(html));
			}
			return Promise.resolve(
				given.sampleWidth ? demoPixels(given.b64) : shotPixels(given)
			);
		},
		goto: async (url) => {
			const answer = await fetch(url);
			address = url;
			html = await answer.text();
			return { status: () => answer.status };
		},
		locator: () => ({
			first: () => ({
				evaluate: nothing,
				screenshot: () => Promise.resolve(picture(700, 350, colourOf(address))),
			}),
		}),
		mainFrame: () => null,
		on: () => undefined,
		screenshot: () => Promise.resolve(picture(1280, 800, colourOf(address))),
		setViewportSize: nothing,
		url: () => address,
		waitForLoadState: nothing,
		waitForTimeout: nothing,
		waitForURL: nothing,
	});
}

export const camera = {
	close: nothing,
	isConnected: () => true,
	newContext: () =>
		Promise.resolve({
			close: nothing,
			newPage,
			route: nothing,
			routeWebSocket: nothing,
		}),
};
