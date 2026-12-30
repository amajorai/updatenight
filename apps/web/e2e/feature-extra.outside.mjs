/** The logos and pictures of feature-extra.data.mjs and feature-tiles. */

import { LOGOS } from "./feature-extra.data.mjs";
import { pictureAnswer } from "./outside.picture.mjs";

export const SHOTS = "shots.example";

const svg = (content) =>
	new Response(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">${content}</svg>`,
		{ headers: { "content-type": "image/svg+xml" } }
	);

/** A black mark on nothing: it vanishes on a dark page without a tile. */
const black = () =>
	svg(
		'<path d="M48 8 88 84H8Z" fill="#000"/><circle cx="48" cy="60" r="10" fill="#fff"/>'
	);

function logo(request) {
	const { pathname } = new URL(request.url);
	if (pathname.startsWith("/missing/")) {
		return new Response("Not here", { status: 404 });
	}
	if (pathname.startsWith("/black/")) {
		return black();
	}
	const hue = [...pathname].reduce(
		(sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 360,
		7
	);
	return svg(
		`<rect width="96" height="96" rx="20" fill="hsl(${hue} 70% 45%)"/><path d="M24 66V30l24 24 24-24v36" fill="none" stroke="#fff" stroke-width="9"/>`
	);
}

export const answers = {
	[LOGOS]: logo,
	[SHOTS]: () => pictureAnswer(1200, 750, [70, 120, 190]),
	// GitHub's generated card: a wall of tiny numbers, which nobody should see.
	"opengraph.githubassets.com": () => pictureAnswer(1200, 600, [230, 60, 60]),
	// The site icon of a source without a logo.
	"www.google.com": black,
};
