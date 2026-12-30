// The other sites of the picture jobs (#171), all made up: websites of tools
// with and without a preview picture, a component library with a registry, one
// with nothing on it, and the docs pages whose demos are photographed. The
// screenshot browser of the API is a made-up one too (feature-covers.camera).

import path from "node:path";
import { pictureAnswer } from "./outside.picture.mjs";

/** Only the locked down browser of the picture jobs is started with this. */
const LOCKED = "--host-resolver-rules=MAP * ~NOTFOUND";

/** The components of the library that is filled, as its registry names them. */
export const COVE = [
	{
		description: "Starts a voyage with one press.",
		name: "anchor-button",
		title: "Anchor Button",
	},
	{
		description: "Holds a picture, a title and one action.",
		name: "beacon-card",
		title: "Beacon Card",
	},
	{
		description: "Draws the tide of a week as a line.",
		// Its page names a picture that is not there.
		gone: true,
		name: "current-chart",
		title: "Current Chart",
	},
	{
		description: "Opens a list of places to go to.",
		name: "drift-menu",
		plain: true,
		title: "Drift Menu",
	},
];

const missing = () => new Response("Nothing here", { status: 404 });
const json = (value) => Response.json(value);

const page = ({ body = "", description, image, title }) =>
	new Response(
		`<!doctype html><html lang="en"><head><title>${title}</title>
		<meta name="description" content="${description}">
		${image ? `<meta property="og:image" content="${image}">` : ""}
		</head><body><h1>${title}</h1><p>${description} This page belongs to a made-up site of the test, and it has enough words on it to be read as a real page.</p>${body}</body></html>`,
		{ headers: { "content-type": "text/html; charset=utf-8" } }
	);

/**
 * The website of a tool. Its page names a preview picture, which is there only
 * when it has a colour.
 */
const toolSite = (title, colour) => (request) => {
	const { origin, pathname } = new URL(request.url);
	if (pathname === "/") {
		return page({
			description: "Reads long logs and says what went wrong.",
			image: `${origin}/cover.png`,
			title,
		});
	}
	return colour && pathname === "/cover.png"
		? pictureAnswer(1200, 630, colour)
		: missing();
};

function coveSite(request) {
	const { origin, pathname } = new URL(request.url);
	if (pathname === "/r/registry.json") {
		return json({
			homepage: origin,
			items: COVE.map(({ description, name, title }) => ({
				description,
				name,
				title,
				type: "registry:ui",
			})),
			name: "covelight",
		});
	}
	if (pathname === "/sitemap.xml") {
		const pages = COVE.map(
			({ name }) => `<url><loc>${origin}/docs/components/${name}</loc></url>`
		);
		return new Response(
			`<?xml version="1.0"?><urlset>${pages.join("")}</urlset>`,
			{ headers: { "content-type": "application/xml" } }
		);
	}
	const nr = COVE.findIndex(({ name }) => pathname.includes(`/${name}`));
	const component = COVE[nr];
	if (!component) {
		return missing();
	}
	if (pathname.startsWith("/r/")) {
		return json({ name: component.name, type: "registry:ui" });
	}
	if (pathname.startsWith("/shots/")) {
		return component.gone
			? missing()
			: pictureAnswer(1200, 750, [70 + nr * 90, 130, 190 - nr * 60]);
	}
	return page({
		description: component.description,
		image: component.plain
			? undefined
			: `${origin}/shots/${component.name}.png`,
		title: component.title,
	});
}

/** Docs pages of components: every one but plain-note shows a live demo. */
function demoSite(request) {
	const { pathname } = new URL(request.url);
	const name = pathname.split("/docs/components/")[1];
	if (!name) {
		return missing();
	}
	return page({
		body:
			name === "plain-note"
				? "<p>Copy the code and look at it in your own app.</p>"
				: '<div data-slot="preview"><button>Save</button></div>',
		description: "How to add this component and what it takes.",
		title: name.replace("-", " "),
	});
}

export const answers = {
	"cove-ui.example": coveSite,
	// The website of this tool is out of order.
	"cover-dune.example": () => new Response("", { status: 503 }),
	// Its page names a picture that is not there, so a screenshot is taken.
	"cover-harbour.example": toolSite("Harbour"),
	"cover-lamp.example": toolSite("Lamp", [240, 170, 60]),
	"cover-reef.example": toolSite("Reef", [230, 90, 120]),
	"cover-tide.example": toolSite("Tide", [60, 170, 200]),
	"demo-ui.example": demoSite,
	"empty-ui.example": (request) =>
		new URL(request.url).pathname === "/"
			? page({ description: "A library in the making.", title: "Empty" })
			: missing(),
};

// The API starts Playwright's Chromium for a screenshot. Here it gets the
// made-up one; any other start is left alone.
if (globalThis.Bun) {
	const scraper = path.join(
		import.meta.dirname,
		"../../../packages/scraper/src"
	);
	const [{ chromium }, { camera }] = await Promise.all([
		import(globalThis.Bun.resolveSync("playwright", scraper)),
		import("./feature-covers.camera.mjs"),
	]);
	const { launch } = chromium;
	chromium.launch = (options) =>
		options?.args?.includes(LOCKED)
			? Promise.resolve(camera)
			: launch.call(chromium, options);
}
