// The mails that greet by name, with a name that is empty, blank or very long
// (#439). Drawn from the templates of packages/email; nothing is sent.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO, WEB } from "./real-site.stack.mjs";

const START = "MAILS-START";
const LIVE = /^https:\/\/(app\.)?updatenight\.com\//;
const SUBJECT_MAX = 160;
const GAPS = /(^|\s)(,|\.|invited you to\s+on)|undefined|null|\s{2}/;
const SCRIPT = `
	const { renderDigest } = await import("./src/templates/digest.tsx");
	const { SAMPLE_DIGEST_ITEMS } = await import("./src/templates/fixtures.ts");
	const { renderFoundingThankYou } = await import("./src/templates/founding-thank-you.tsx");
	const { renderOrganizationInvitation } = await import("./src/templates/organization-invitation.tsx");
	const { renderWelcome } = await import("./src/templates/welcome.tsx");
	const siteUrl = "https://updatenight.com";
	const long = "Maximiliana-Theodora Featherstonehaugh of the Lantern Works ".repeat(4);
	const mails = [];
	for (const [kind, name] of [["empty", ""], ["blank", "   "], ["long", long]]) {
		const add = async (what, mail) =>
			mails.push({ kind, name: what + "-" + kind, ...(await mail) });
		await add("invitation", renderOrganizationInvitation({
			inviterName: name, organizationName: name, role: "member", siteUrl,
			url: siteUrl + "/accept-invitation/made-up",
		}));
		await add("welcome", renderWelcome({ name, siteUrl }));
		await add("founding", renderFoundingThankYou({ name, siteUrl }));
		await add("digest", renderDigest({ items: SAMPLE_DIGEST_ITEMS, name, siteUrl }));
	}
	process.stdout.write("${START}" + JSON.stringify(mails));
`;

/** Each mail with its name, subject, HTML and plain text. */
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
		name: "names",
		play: async ({ open, page, shot, site, view }) => {
			const mails = site["mail-cases"];
			// The mails show pictures of the live site; here they are our own files.
			await page.route(LIVE, (route) => {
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
			for (const [nr, mail] of mails.entries()) {
				await open(`/made-up-mail/${mail.name}`);
				await shot(`${nr + 1}-${mail.name}`);
				const heading = await page.getByRole("heading").first().innerText();
				if (view.name === "1440-light") {
					console.log(`mail ${mail.name}: "${mail.subject}" / "${heading}"`);
				}
				for (const words of [mail.subject, heading]) {
					if (GAPS.test(words) || words.length > SUBJECT_MAX) {
						throw new Error(`${mail.name} reads badly: "${words}"`);
					}
				}
			}
		},
	},
];
