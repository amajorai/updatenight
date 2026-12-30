// The line "The social network for builders." and the second lines chosen in
// #140, on every page, menu, dialog and mail that says one: the exact words,
// nothing cut, no single word alone on the last line, and enough contrast.

import { existsSync } from "node:fs";
import path from "node:path";
import { prepare as drawMails } from "./feature-mails.scenes.mjs";
import { REPO, WEB } from "./real-site.stack.mjs";

/** Our own addresses, where a mail asks for its pictures. */
const LIVE_SITE = /^https:\/\/(app\.)?updatenight\.com\//;
const TAGLINE = "The social network for builders.";
const LINES = {
	home: "Show what you're building. See what others ship.",
	launch: "Ship in public. Get found. Pick a project and the day it launches.",
	login: "Discover what builders are shipping, and share your own.",
	projects: "Find great projects. Get yours found.",
	signup: "Post your progress. Meet the people who care.",
};
const RAIL_LINE = "Social network for builders";
const HOME_TITLE = "The social network for builders | Update Night";
const HOME_DESCRIPTION =
	"Update Night is the social network for builders. Show what you're building, see what others ship, find tools and stay up to date on AI.";
const DIALOG = '[data-testid="auth-dialog"]';
const BANNER = "[data-welcome-banner]";
/** One mail of each kind of footer: account, newsletter, deal. */
const MAILS = ["welcome", "newsletter-weekly", "deal-invite"];
/** WCAG AA, for normal text and for text of 24 px and more. */
const CONTRAST = { big: 3, normal: 4.5 };
const BIG_PX = 24;
const MOVE_MS = 700;
const TITLE_MS = 5000;

function must(holds, message) {
	if (!holds) {
		throw new Error(message);
	}
}

/** Runs in the page: the lines as they are drawn, and what is wrong there. */
function readLines(node) {
	const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
	const words = [];
	while (walker.nextNode()) {
		const text = walker.currentNode;
		let at = 0;
		for (const word of text.data.split(" ")) {
			const range = document.createRange();
			range.setStart(text, at);
			range.setEnd(text, at + word.length);
			at += word.length + 1;
			if (word.trim()) {
				const pieces = range.getClientRects().length;
				words.push({ box: range.getBoundingClientRect(), pieces, word });
			}
		}
	}
	const frames = [];
	for (let up = node; up; up = up.parentElement) {
		if (getComputedStyle(up).overflowX !== "visible") {
			frames.push(up.getBoundingClientRect());
		}
	}
	const isCut = ({ left, right }) =>
		left < -1 ||
		right > document.documentElement.clientWidth + 1 ||
		frames.some((frame) => left < frame.left - 1 || right > frame.right + 1);
	const isCovered = ({ height, left, top, width }) => {
		const hit = document.elementFromPoint(left + width / 2, top + height / 2);
		return !(hit && (node.contains(hit) || hit.contains(node)));
	};
	const lines = [];
	let last = Number.POSITIVE_INFINITY;
	for (const { box, word } of words) {
		if (box.left < last) {
			lines.push([]);
		}
		last = box.left;
		lines.at(-1).push(word);
	}
	const named = (list) => list.map(({ word }) => word);
	return {
		broken: named(words.filter(({ pieces }) => pieces > 1)),
		covered: named(words.filter(({ box }) => isCovered(box))),
		cut: named(words.filter(({ box }) => isCut(box))),
		lines: lines.map((line) => line.join(" ")),
	};
}

/** Runs in the page: how each part of the text stands out. */
function readContrast(node) {
	const canvas = document.createElement("canvas");
	canvas.width = 1;
	canvas.height = 1;
	const brush = canvas.getContext("2d", { willReadFrequently: true });
	const paint = (colour, alpha) => {
		brush.globalAlpha = alpha;
		brush.fillStyle = colour;
		brush.fillRect(0, 0, 1, 1);
	};
	const brightness = () => {
		const parts = [...brush.getImageData(0, 0, 1, 1).data.slice(0, 3)];
		const [red, green, blue] = parts.map((part) => {
			const share = part / 255;
			return share <= 0.040_45
				? share / 12.92
				: ((share + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	};
	const measure = (part) => {
		const parents = [];
		for (let up = part; up; up = up.parentElement) {
			parents.unshift(getComputedStyle(up));
		}
		paint("#fff", 1);
		let alpha = 1;
		for (const { backgroundColor, opacity } of parents) {
			alpha *= Number(opacity);
			paint(backgroundColor, alpha);
		}
		const behind = brightness();
		const { color, fontSize } = parents.at(-1);
		paint(color, alpha);
		const front = brightness();
		const [dark, light] = [behind, front].sort((a, b) => a - b);
		return {
			ratio: (light + 0.05) / (dark + 0.05),
			size: Number.parseFloat(fontSize),
		};
	};
	return [node, ...node.querySelectorAll("*")]
		.filter((part) =>
			[...part.childNodes].some(
				(child) => child.nodeType === Node.TEXT_NODE && child.data.trim()
			)
		)
		.map(measure);
}

/** The words are there, whole, on good lines and readable. */
async function check(line, words, { place, view, mail = false }) {
	const at = `${place} ${view.name}`;
	await line.waitFor();
	await line.evaluate((node) =>
		node.scrollIntoView({ behavior: "instant", block: "center" })
	);
	await line.page().waitForTimeout(200);
	let read = await line.evaluate(readLines);
	// What lies on the words for a moment while the page loads is no fault.
	for (let tries = 0; tries < 20 && read.covered.length > 0; tries++) {
		await line.page().waitForTimeout(200);
		read = await line.evaluate(readLines);
	}
	const { broken, covered, cut, lines } = read;
	const said = mail ? lines[0] : lines.join(" ");
	console.log(`tagline ${at}: ${lines.join(" / ")}`);
	must(said === words, `${at} says "${said}", not "${words}"`);
	must(cut.length === 0, `${at}: cut at ${cut.join(", ")}`);
	must(covered.length === 0, `${at}: something covers ${covered.join(", ")}`);
	must(broken.length === 0, `${at}: broken inside ${broken.join(", ")}`);
	must(
		mail || lines.length === 1 || lines.at(-1).includes(" "),
		`${at}: "${lines.at(-1)}" is alone on the last line`
	);
	for (const { ratio, size } of await line.evaluate(readContrast)) {
		const need = size >= BIG_PX ? CONTRAST.big : CONTRAST.normal;
		must(ratio >= need, `${at}: contrast ${ratio.toFixed(2)}, needs ${need}`);
	}
}

/** The title can come a moment after the page. */
async function checkTitle(page, title) {
	const end = Date.now() + TITLE_MS;
	while ((await page.title()) !== title && Date.now() < end) {
		await page.waitForTimeout(100);
	}
	const found = await page.title();
	must(found === title, `the title is "${found}", not "${title}"`);
}

async function checkMeta(page, name, words) {
	const found = await page
		.locator(`meta[name="${name}"], meta[property="${name}"]`)
		.first()
		.getAttribute("content");
	must(found === words, `${name} is "${found}", not "${words}"`);
}

const says = (part, words) =>
	part.locator("p").filter({ hasText: words }).first();

async function checkBanner(page, view, place) {
	const banner = page.locator(BANNER);
	await check(banner.locator("h2").first(), TAGLINE, {
		place: `${place} headline`,
		view,
	});
	await check(says(banner, LINES.home), LINES.home, { place, view });
}

async function toTop(page) {
	await page.evaluate(() => window.scrollTo({ behavior: "instant", top: 0 }));
}

/** The left menu says it only while it is open. */
async function checkRail(page, shot, view) {
	const rail = page.locator("[data-site-rail]");
	const line = rail.getByText(RAIL_LINE, { exact: true });
	const seen = () =>
		line.evaluate((node) => node.checkVisibility({ checkOpacity: true }));
	await page.mouse.move(view.width / 2, view.height / 2);
	await page.waitForTimeout(MOVE_MS);
	must(!(await seen()), "the closed left menu shows its line");
	await rail.locator("a").first().hover();
	await page.waitForTimeout(MOVE_MS);
	must(await seen(), "the open left menu hides its line");
	await check(line, RAIL_LINE, { place: "left menu", view });
	await shot("menu-left-open");
}

/** The phone menu has no line of its own: a picture to look at. */
async function lookAtPhoneMenu(page, shot) {
	await page
		.locator('nav[aria-label="Mobile navigation"]')
		.getByRole("button", { name: "Browse" })
		.click();
	await page.getByRole("dialog").first().waitFor();
	await shot("menu-phone-open");
}

/** Our own pictures for a mail, which asks the live site for them. */
async function serveMails(page, mails) {
	await page.route(LIVE_SITE, (route) => {
		const { pathname } = new URL(route.request().url());
		const file = path.join(REPO, "apps/web/public", pathname);
		return existsSync(file) ? route.fulfill({ path: file }) : route.abort();
	});
	await page.route(`${WEB}/made-up-mail/*`, (route) => {
		const name = new URL(route.request().url()).pathname.split("/").at(-1);
		return route.fulfill({
			body: mails.find((one) => one.name === name).html,
			contentType: "text/html; charset=utf-8",
		});
	});
}

/** A person of our own, and every mail with the line in its footer. */
export async function prepare(site) {
	const Person = site.people.blank.constructor;
	const tia = new Person("Tia Tagline", "tia-tagline");
	await tia.join();
	await tia.profile();
	site.people.tagline = tia;
	const mails = drawMails();
	const without = mails.filter(({ html }) => !html.includes(TAGLINE));
	must(
		without.length === 0,
		`mails without the line: ${without.map(({ name }) => name).join(", ")}`
	);
	return mails;
}

export const scenes = [
	{
		name: "home-signed-out",
		play: async ({ open, page, shot, view }) => {
			await open("/");
			await checkBanner(page, view, "home signed out");
			await page
				.locator(BANNER)
				.getByRole("link", { name: "Join Update Night" })
				.waitFor();
			await checkTitle(page, HOME_TITLE);
			await checkMeta(page, "description", HOME_DESCRIPTION);
			await checkMeta(page, "og:title", TAGLINE.slice(0, -1));
			await checkMeta(page, "twitter:title", TAGLINE.slice(0, -1));
			const manifest = await page.request.get(`${WEB}/site.webmanifest`);
			const { description } = await manifest.json();
			must(
				description === `${TAGLINE} ${LINES.home}`,
				`the app says "${description}"`
			);
			await toTop(page);
			await shot("home-signed-out");
			await page
				.getByRole("button", { name: "Close and do not show again" })
				.click();
			await page.locator(BANNER).waitFor({ state: "detached" });
			await page.reload({ waitUntil: "load" });
			await page.waitForTimeout(MOVE_MS);
			must(
				(await page.locator(BANNER).count()) === 0,
				"the closed banner is back after a reload"
			);
			await shot("home-banner-closed");
		},
	},
	{
		as: "tagline",
		name: "home-signed-in",
		play: async ({ open, page, shot, view }) => {
			await open("/");
			await checkBanner(page, view, "home signed in");
			await page
				.locator(BANNER)
				.getByRole("button", { name: "Post an update" })
				.waitFor();
			await toTop(page);
			await shot("home-signed-in");
		},
	},
	{
		name: "brand",
		play: async ({ open, page, shot, view }) => {
			await open("/brand");
			await checkTitle(page, "Brand kit | Update Night");
			await checkMeta(
				page,
				"description",
				"Download the Update Night logo, app icons, colours, type and wallpapers for press, reviews and videos."
			);
			const line = page.locator("#tagline p.font-display").first();
			await check(line, TAGLINE, { place: "brand page", view });
			await shot("brand-tagline");
			const footer = page.locator("footer").last();
			await check(says(footer, TAGLINE), TAGLINE, {
				place: "footer headline",
				view,
			});
			await check(says(footer, LINES.home), LINES.home, {
				place: "footer",
				view,
			});
			await shot("footer");
		},
	},
	{
		name: "menu",
		play: async ({ open, page, shot, view }) => {
			await open("/news");
			if (view.width < 500) {
				await lookAtPhoneMenu(page, shot);
			} else {
				await checkRail(page, shot, view);
			}
		},
	},
	...[undefined, "tagline"].map((as) => {
		const who = as ? "signed-in" : "signed-out";
		return {
			as,
			name: `projects-${who}`,
			play: async ({ open, page, shot, view }) => {
				await open("/projects");
				await check(says(page, LINES.projects), LINES.projects, {
					place: `projects ${who}`,
					view,
				});
				await checkTitle(page, "Projects | Update Night");
				await checkMeta(
					page,
					"description",
					"Discover apps, developer tools, websites, and open-source work made by builders."
				);
				await toTop(page);
				await shot(`projects-${who}`);
			},
		};
	}),
	{
		as: "ada",
		name: "schedule-a-launch",
		play: async ({ open, page, shot, view }) => {
			await open("/launches/new");
			await check(says(page, LINES.launch), LINES.launch, {
				place: "schedule a launch",
				view,
			});
			await checkTitle(page, "Schedule a launch | Update Night");
			await checkMeta(
				page,
				"description",
				"Pick a project and the day it launches."
			);
			await toTop(page);
			await shot("schedule-a-launch");
		},
	},
	{
		name: "login-and-sign-up-pages",
		play: async ({ open, page, shot, view }) => {
			// A visitor who wants to launch signs in first.
			await open("/launches/new");
			const { pathname, searchParams } = new URL(page.url());
			must(
				pathname === "/login" &&
					searchParams.get("redirect") === "/launches/new",
				`a visitor lands on ${page.url()}`
			);
			await check(says(page, LINES.login), LINES.login, {
				place: "login page",
				view,
			});
			await checkTitle(page, "Sign in | Update Night");
			await toTop(page);
			await shot("login-page");
			await open("/signup");
			await check(says(page, LINES.signup), LINES.signup, {
				place: "sign-up page",
				view,
			});
			await checkTitle(page, "Create account | Update Night");
			await toTop(page);
			await shot("sign-up-page");
		},
	},
	{
		name: "login-and-sign-up-dialogs",
		play: async ({ open, page, shot, view }) => {
			await open("/projects");
			// A click before the page works opens the full page instead.
			await page
				.waitForLoadState("networkidle", { timeout: TITLE_MS })
				.catch(() => null);
			await page
				.getByRole("link", { exact: true, name: "Sign in" })
				.filter({ visible: true })
				.first()
				.click();
			const dialog = page.locator(DIALOG);
			await dialog.waitFor();
			await page.waitForTimeout(MOVE_MS);
			await check(says(dialog, LINES.login), LINES.login, {
				place: "login dialog",
				view,
			});
			await shot("login-dialog");
			await dialog.locator('a[href^="/signup"]').click();
			await dialog.getByRole("heading", { name: "Create account" }).waitFor();
			await page.waitForTimeout(MOVE_MS);
			await check(says(dialog, LINES.signup), LINES.signup, {
				place: "sign-up dialog",
				view,
			});
			await shot("sign-up-dialog");
		},
	},
	{
		name: "mail-footers",
		play: async ({ open, page, shot, site, view }) => {
			await serveMails(page, site.tagline);
			for (const name of MAILS) {
				await open(`/made-up-mail/${name}`);
				await check(says(page, TAGLINE), TAGLINE, {
					mail: true,
					place: `mail ${name}`,
					view,
				});
				await shot(`mail-${name}`);
			}
		},
	},
	{
		name: "share-picture",
		play: async ({ open, shot, view }) => {
			// The picture is the same in every view.
			if (view.name === "1440-light") {
				await open("/og");
				await shot("share-picture");
			}
		},
	},
];
