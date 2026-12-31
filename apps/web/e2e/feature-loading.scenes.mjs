// What a page shows while it loads (#256): boxes in the shape of what comes,
// no spinner and no empty page. The answers are held back until the picture
// is taken, then the page itself is taken for comparison.

import { write } from "./feature-messages.people.mjs";
import { WEB } from "./real-site.stack.mjs";

const BARS = '[style*="--skullet-base"]';
/** Pages that the router opens, and the loading page that belongs to each. */
const PAGES = (site) => [
	["home", "/", "the feed"],
	["news", "/news", "the news"],
	["story", `/news/${site.news}`, "the story"],
	["directory", "/directory", "the directory"],
	["directory-tools", "/directory?type=tools", "the directory"],
	["publishers", "/publishers", "the publishers"],
	["search", "/search?q=harbour", "the results"],
	["jobs", "/jobs", "the jobs"],
	["job", `/jobs/${site.job}`, "the job"],
	["insights", "/insights", "insights"],
	["launches", "/launches", "the launches"],
	["stacks", "/stacks", "the stacks"],
	["events", "/events", "the challenges"],
	["projects", "/projects", "the projects"],
	["people", "/talent", "the people"],
	["deals", "/deals", "the deals"],
	["security", "/security", "the security incidents"],
];
/** Parts that a page asks the API for after it is there. */
const PARTS = [
	["ada", "account", "/account"],
	["ada", "library", "/library"],
	["ada", "stack", "/stacks/yours"],
	["ada", "messages", "/messages"],
	["ada", "team", "/settings/organizations"],
	["ada", "deal", "/deals/submit"],
	["root", "reports", "/admin/reports"],
];

/** Two people who write to each other and are used nowhere else. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const lou = new Person("Lou Loading", "lou-loading");
	const max = new Person("Max Loading", "max-loading");
	for (const person of [lou, max]) {
		await person.join();
		await person.profile();
	}
	people.lou = lou;
	return { conversation: await write(max, lou, "Hello Lou, a question") };
}

/** Answers can only be held back when no service worker asks for them. */
const NO_WORKER = { serviceWorkers: "block" };

/** Holds back what `fits` says until go() is called. */
async function gate(page, fits) {
	let go;
	let held = 0;
	const opened = new Promise((resolve) => {
		go = resolve;
	});
	const handler = async (route) => {
		if (fits(route.request())) {
			held += 1;
			await opened;
		}
		await route.fallback().catch(() => null);
	};
	await page.route(`${WEB}/**`, handler);
	return {
		go: async () => {
			go();
			await page.waitForTimeout(300);
			await page.unroute(`${WEB}/**`, handler);
		},
		held: () => held,
	};
}

/** Runs in the page: what of the loading page a person sees. */
function readLoading(bars) {
	const seen = (node) => {
		const box = node.getBoundingClientRect();
		return (
			box.height > 0 &&
			box.top < window.innerHeight &&
			box.bottom > 0 &&
			node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
		);
	};
	const main = document.querySelector("main") ?? document.body;
	const heading = [...document.querySelectorAll("h1")].find(seen);
	return {
		bars: [...document.querySelectorAll(bars)].filter(seen).map((node) => {
			const box = node.getBoundingClientRect();
			return `${Math.round(box.left)},${Math.round(box.top)} ${Math.round(box.width)}x${Math.round(box.height)}`;
		}),
		heading: heading
			? Math.round(heading.getBoundingClientRect().top)
			: undefined,
		spinners: [...document.querySelectorAll(".animate-spin")].filter(seen)
			.length,
		wide: main.scrollWidth - main.clientWidth,
	};
}

const held = (request) => {
	const headers = request.headers();
	return Boolean(headers.rsc) && !headers["next-router-prefetch"];
};

/** What the router asks for ahead of a click, after the shape of the page. */
const ahead = (address) => (request) => {
	const headers = request.headers();
	return (
		new URL(request.url()).pathname === address &&
		Boolean(headers.rsc && headers["next-router-prefetch"]) &&
		headers["next-router-segment-prefetch"] !== "/_tree"
	);
};

/** Until the loading page shows; the page itself may be there at once. */
async function firstBars(page, waiting) {
	for (let tries = 0; tries < 40; tries++) {
		const { bars } = await page.evaluate(readLoading, BARS);
		if (bars.length > 0 || waiting.held() === 0) {
			return;
		}
		await page.waitForTimeout(250);
	}
}

async function look({ page, shot, view }, name, waiting) {
	const loading = await page.evaluate(readLoading, BARS);
	await shot(`${name}-1-loading`);
	const kept = waiting.held();
	await waiting.go();
	await page
		.waitForFunction(
			(bars) =>
				![...document.querySelectorAll(bars)].some(
					(node) =>
						node.getAttribute("aria-hidden") !== "true" &&
						node.getBoundingClientRect().height > 0 &&
						node.getBoundingClientRect().top < window.innerHeight &&
						node.checkVisibility({ checkVisibilityCSS: true })
				),
			BARS
		)
		.catch(() => null);
	await page.waitForTimeout(500);
	const ready = await page.evaluate(readLoading, BARS);
	await shot(`${name}-2-ready`);
	console.log(
		`loading ${view.name} ${name}: held ${kept}, bars ${loading.bars.join(" | ") || "none"}, heading ${loading.heading} to ${ready.heading}, spinners ${loading.spinners}`
	);
	const wrong = [];
	if (loading.spinners > 0) {
		wrong.push(`${name} shows ${loading.spinners} spinners`);
	}
	if (loading.wide > 1) {
		wrong.push(`${name} is ${loading.wide}px too wide while it loads`);
	}
	const empty = loading.bars.length === 0 && loading.heading === undefined;
	return { bars: loading.bars.length, empty, kept, wrong };
}

/** Opens each page the way a link does and looks at what comes first. */
async function openEach(tools, pages) {
	const { open, page, quiet } = tools;
	const wrong = [];
	for (const [name, address, label] of pages) {
		await open("/pricing");
		// The router asks for the loading page when it sees a link.
		await page.evaluate(
			(to) => window.next.router.prefetch(to, { kind: "auto" }),
			address
		);
		await page.waitForTimeout(1200);
		await quiet();
		const waiting = await gate(page, held);
		await page.evaluate((to) => window.next.router.push(to), address);
		await page.waitForTimeout(700);
		await firstBars(page, waiting);
		const said = await page.evaluate(
			() => document.body.innerHTML.match(/Loading (?:the )?[a-z ]+/g) ?? []
		);
		const found = await look(tools, name, waiting);
		wrong.push(...found.wrong);
		// With nothing left to ask for, the page itself is there at once.
		if (found.kept > 0 && found.bars === 0) {
			wrong.push(`${name} shows no loading page`);
		} else if (found.kept > 0 && !said.includes(`Loading ${label}`)) {
			wrong.push(`${name} shows another page's boxes: ${said.join(", ")}`);
		}
	}
	if (wrong.length > 0) {
		throw new Error(wrong.join("\n"));
	}
}

/**
 * A click while the loading page is still on its way. Next drew an empty page
 * then, until patches/next@16.4.5.patch. Now the loading page shows, or the
 * old page stays until the new one is there.
 */
async function openEarly(tools, pages) {
	const { open, page, quiet } = tools;
	const wrong = [];
	let tried = 0;
	for (const [name, address] of pages) {
		await open("/pricing");
		await quiet();
		const waiting = await gate(page, held);
		const early = await gate(page, ahead(address));
		await page.evaluate(
			(to) => window.next.router.prefetch(to, { kind: "auto" }),
			address
		);
		for (let tries = 0; tries < 40 && early.held() === 0; tries++) {
			await page.waitForTimeout(50);
		}
		const caught = early.held() > 0;
		await page.evaluate((to) => window.next.router.push(to), address);
		await page.waitForTimeout(200);
		await early.go();
		await page.waitForTimeout(500);
		await firstBars(page, waiting);
		const found = await look(tools, `early-${name}`, waiting);
		wrong.push(...found.wrong);
		if (caught && found.kept > 0) {
			tried += 1;
			if (found.empty) {
				wrong.push(`${name} is empty after an early click`);
			}
		}
	}
	if (tried === 0) {
		wrong.push("no click came before its loading page");
	}
	if (wrong.length > 0) {
		throw new Error(wrong.join("\n"));
	}
}

export const scenes = [
	{
		context: NO_WORKER,
		name: "early",
		play: (tools) =>
			openEarly(tools, [
				["events", "/events"],
				["projects", "/projects"],
				["people", "/talent"],
			]),
	},
	{
		as: "ada",
		context: NO_WORKER,
		name: "pages",
		play: (tools) => openEach(tools, PAGES(tools.site)),
	},
	{
		as: "lou",
		context: NO_WORKER,
		name: "messages",
		play: (tools) =>
			openEach(tools, [
				["inbox", "/messages", "your messages"],
				[
					"conversation",
					`/messages/${tools.site.loading.conversation}`,
					"the conversation",
				],
			]),
	},
	...["ada", "root"].map((person) => ({
		as: person,
		context: NO_WORKER,
		name: `parts-${person}`,
		play: async (tools) => {
			const { open, page } = tools;
			const wrong = [];
			for (const [who, name, address] of PARTS) {
				if (who !== person) {
					continue;
				}
				const waiting = await gate(page, (request) => {
					const { pathname } = new URL(request.url());
					return (
						(pathname.startsWith("/api/") &&
							!pathname.includes("get-session")) ||
						request.method() === "POST"
					);
				});
				await open(address);
				await page.waitForTimeout(700);
				wrong.push(...(await look(tools, name, waiting)).wrong);
			}
			if (wrong.length > 0) {
				throw new Error(wrong.join("\n"));
			}
		},
	})),
];
