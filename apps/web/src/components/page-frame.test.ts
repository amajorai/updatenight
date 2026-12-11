import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Every page of the site sits in the one page frame (PAGE_FRAME in
// packages/ui/src/lib/site-nav.ts, through PageShell or NetworkLayout): the
// width of the home feed, 1152px at most with 16px and then 32px of side room.
// No page draws a frame of its own. The files below are the deliberate
// exceptions, each with its reason.

const WEB_ROOT = join(import.meta.dirname, "../..");

const OWN_WIDTH_ALLOWED: Record<string, string> = {
	"app/admin/layout.tsx": "the admin console, with its own sidebar shell",
	"app/dev/ui/page.dev.tsx": "the component sheet, only served in development",
	"app/layout.tsx": "the shell around the rail and the frame",
};

/** A centred page-wide box that is not the shared frame. */
const OWN_FRAME =
	/\bcontainer\b(?=[^"`]*\bmx-auto\b)|\bmx-auto\b(?=[^"`]*\bmax-w-(?:6xl|7xl|screen-\w+|\[\d{4}px\]))/;

function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name !== "node_modules") {
				out.push(...sourceFiles(path));
			}
		} else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) {
			out.push(path);
		}
	}
	return out;
}

describe("the page frame", () => {
	test("no page draws a frame of its own", () => {
		const offenders: string[] = [];
		for (const file of [
			...sourceFiles(join(WEB_ROOT, "app")),
			...sourceFiles(join(WEB_ROOT, "src")),
		]) {
			const name = relative(WEB_ROOT, file).split(sep).join("/");
			if (name in OWN_WIDTH_ALLOWED) {
				continue;
			}
			const lines = readFileSync(file, "utf8").split("\n");
			lines.forEach((line, at) => {
				if (OWN_FRAME.test(line)) {
					offenders.push(`${name}:${at + 1}`);
				}
			});
		}
		expect(offenders).toEqual([]);
	});

	test("the allowed exceptions still exist", () => {
		for (const name of Object.keys(OWN_WIDTH_ALLOWED)) {
			expect(() => readFileSync(join(WEB_ROOT, name), "utf8")).not.toThrow();
		}
	});
});
