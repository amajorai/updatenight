/**
 * Renders every mail with its sample input and takes a screenshot of each at
 * the width of a mail pane (600) and of a phone (390), in light and in dark
 * mode.
 *
 *   bun run --cwd packages/email preview [out-dir]
 *
 * Writes <name>.html, <name>.txt and <name>-<600|390>-<light|dark>.png.
 * The logo and the fonts load from the live site and Google Fonts, as they do
 * in a mail client.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { SAMPLE_EMAILS, SAMPLE_HTML } from "../src/all.ts";

const WIDTHS = [
	{ height: 900, scale: 1, width: 600 },
	{ height: 844, scale: 2, width: 390 },
] as const;
const SCHEMES = ["light", "dark"] as const;

const outDir = resolve(
	process.argv[2] ?? join(tmpdir(), "updatenight-email-preview")
);
await mkdir(outDir, { recursive: true });

// Playwright's own Chromium when it is installed, else the Chrome or Edge of
// this machine.
async function launch() {
	for (const channel of [undefined, "chrome", "msedge"]) {
		try {
			return await chromium.launch({ channel });
		} catch {
			// Try the next browser.
		}
	}
	throw new Error("No browser: run `bunx playwright install chromium`.");
}

const browser = await launch();

async function shoot(name: string, html: string) {
	for (const { height, scale, width } of WIDTHS) {
		const page = await browser.newPage({
			deviceScaleFactor: scale,
			viewport: { height, width },
		});
		await page.setContent(html, { waitUntil: "networkidle" });
		await page.evaluate(() => document.fonts.ready);
		for (const colorScheme of SCHEMES) {
			await page.emulateMedia({ colorScheme });
			await page.screenshot({
				fullPage: true,
				path: join(outDir, `${name}-${width}-${colorScheme}.png`),
			});
		}
		await page.close();
	}
}

try {
	for (const [name, render] of Object.entries(SAMPLE_EMAILS)) {
		const email = await render();
		await writeFile(join(outDir, `${name}.html`), email.html);
		await writeFile(
			join(outDir, `${name}.txt`),
			`Subject: ${email.subject}\n\n${email.text}\n`
		);
		await shoot(name, email.html);
		console.log(`${name}: ${email.subject}`);
	}
	for (const [name, render] of Object.entries(SAMPLE_HTML)) {
		const html = await render();
		await writeFile(join(outDir, `${name}.html`), html);
		await shoot(name, html);
		console.log(name);
	}
} finally {
	await browser.close();
}
const count =
	Object.keys(SAMPLE_EMAILS).length + Object.keys(SAMPLE_HTML).length;
console.log(`Wrote ${count} mails to ${outDir}`);
