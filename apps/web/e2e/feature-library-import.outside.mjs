// The website of the component library that is imported in
// feature-library-import.scenes.mjs: an index page and a page per component.

import { pictureAnswer } from "./outside.picture.mjs";

export const SITE = "fern-ui.example";
/** What the website says; the site has its own words for most of it. */
export const THEIR_WORDS = "Words of the website of the library";

/** The last one says nothing about itself and has no picture. */
const COMPONENTS = {
	"fern-button": "Fern Button",
	"fern-card": "Fern Card",
	"fern-menu": "Fern Menu",
};

const html = (title, body, head = "") =>
	new Response(
		`<!doctype html><html lang="en"><head><title>${title}</title>${head}</head>
		<body><h1>${title}</h1>${body}</body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } }
	);

const about = (words) =>
	`<meta name="description" content="${words}">
	<meta property="og:image" content="https://${SITE}/theirs.png">`;

function answer(request) {
	const { pathname } = new URL(request.url);
	if (pathname === "/theirs.png") {
		return pictureAnswer(1200, 630, [70, 150, 110]);
	}
	if (pathname === "/docs/components") {
		const links = Object.entries(COMPONENTS).map(
			([slug, name]) => `<a href="${pathname}/${slug}">${name}</a>`
		);
		return html("Fern UI", links.join(" "), about(THEIR_WORDS));
	}
	const slug = pathname.replace("/docs/components/", "");
	const name = COMPONENTS[slug];
	if (!name) {
		return new Response("Nothing here", { status: 404 });
	}
	return html(
		name,
		"<p>Copy the code into your app.</p>",
		slug === "fern-menu" ? "" : about(`${THEIR_WORDS}: ${name}`)
	);
}

export const answers = { [SITE]: answer };
