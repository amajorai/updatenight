// How every mail of the site looks (#148), drawn from the samples of
// packages/email in the browser. Nothing is sent.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO, WEB } from "./real-site.stack.mjs";

const START = "MAILS-START";
const LIVE = /^https:\/\/(app\.)?updatenight\.com\//;
const SCRIPT = `
	const { SAMPLE_EMAILS, SAMPLE_HTML } = await import("./src/all.ts");
	const mails = [];
	for (const [name, render] of Object.entries(SAMPLE_EMAILS)) {
		mails.push({ name, ...(await render()) });
	}
	for (const [name, render] of Object.entries(SAMPLE_HTML)) {
		mails.push({ html: await render(), name });
	}
	process.stdout.write("${START}" + JSON.stringify(mails));
`;

/** Every mail: its name, HTML and, for most, subject and plain text. */
export function prepare() {
	const { status, stderr, stdout } = spawnSync("bun", ["-e", SCRIPT], {
		cwd: path.join(REPO, "packages/email"),
		encoding: "utf8",
		env: { ...process.env, SKIP_ENV_VALIDATION: "1" },
		maxBuffer: 64 * 1024 * 1024,
	});
	if (status !== 0 || !stdout.includes(START)) {
		throw new Error(`the mails were not drawn: ${stderr || stdout}`);
	}
	return JSON.parse(stdout.split(START)[1]);
}

export const scenes = [
	{
		name: "every-mail",
		play: async ({ open, page, shot, site, view }) => {
			const asked = new Set();
			// The mails show pictures of the live site; here they are our own files.
			await page.route(LIVE, (route) => {
				const { pathname } = new URL(route.request().url());
				const file = path.join(REPO, "apps/web/public", pathname);
				asked.add(`${pathname} ${existsSync(file) ? "found" : "missing"}`);
				return existsSync(file) ? route.fulfill({ path: file }) : route.abort();
			});
			await page.route(`${WEB}/made-up-mail/*`, (route) => {
				const name = new URL(route.request().url()).pathname.split("/").at(-1);
				const mail = site.mails.find((one) => one.name === name);
				return route.fulfill({
					body: mail.html,
					contentType: "text/html; charset=utf-8",
				});
			});
			for (const [nr, mail] of site.mails.entries()) {
				await open(`/made-up-mail/${mail.name}`);
				await shot(`${nr + 1}-${mail.name}`, { fullPage: true });
				const links = await page
					.locator("a[href]")
					.evaluateAll((all) => all.map((one) => one.getAttribute("href")));
				if (links.length === 0 || links.some((href) => href === "#")) {
					throw new Error(`${mail.name} has a link that goes nowhere`);
				}
				if (view.name === "1440-light") {
					console.log(
						`mail ${mail.name}: "${mail.subject ?? ""}" ${links.length} links, ${mail.text?.length ?? 0} letters of text`
					);
				}
			}
			console.log(`mail pictures ${view.name}: ${[...asked].join(", ")}`);
			const missing = [...asked].some((one) => one.endsWith("missing"));
			if (missing || asked.size === 0) {
				throw new Error(`a mail misses a picture: ${[...asked].join(", ")}`);
			}
		},
	},
];
