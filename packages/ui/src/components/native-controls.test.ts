import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Dropdowns, dates, checkboxes and radio buttons are the app's own
 * everywhere: the browser's look different on every system, ignore the theme
 * and do not open in the phone drawer. So no screen may draw one.
 */

const ROOT = fileURLToPath(new URL("../../../..", import.meta.url));

const SOURCE_FILE = /\.tsx?$/;
const TEST_FILE = /\.test\.tsx?$/;

/** Build output and installed packages are not the app's own code. */
const SKIP = new Set([".next", ".output", ".turbo", "dist", "node_modules"]);

interface Rule {
	/** Files that may have it, by the end of their path. */
	allowed?: string[];
	found: RegExp;
	instead: string;
	name: string;
}

const RULES: Rule[] = [
	{
		found: /<select[\s>]|\bNativeSelect/,
		instead: "SelectField from @updatenight/ui/components/select-field",
		name: "browser dropdown",
	},
	{
		found: /\btype=(?:\{[^}]*)?["'](?:date|datetime-local|month|time|week)["']/,
		instead: "DateField from @updatenight/ui/components/date-field",
		name: "browser date or time field",
	},
	{
		// The extension has no shared parts and draws its own radio buttons.
		allowed: ["apps/extension/entrypoints/popup/views/SuggestView.tsx"],
		found: /\btype=(?:\{[^}]*)?["'](?:checkbox|radio)["']/,
		instead: "Checkbox and RadioGroup from @updatenight/ui/components",
		name: "browser checkbox or radio button",
	},
	{
		// The list itself has no phone drawer; these two bring their own.
		allowed: ["/select-field.tsx", "/composer/pill-select.tsx"],
		found: /@updatenight\/ui\/components\/select["']/,
		instead: "SelectField from @updatenight/ui/components/select-field",
		name: "desktop-only select",
	},
];

function sourceFiles(dir: string, files: string[] = []): string[] {
	for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
		const path = `${dir}/${entry.name}`;
		if (entry.isDirectory()) {
			if (!(SKIP.has(entry.name) || entry.name.startsWith("."))) {
				sourceFiles(path, files);
			}
		} else if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)) {
			files.push(path);
		}
	}
	return files;
}

describe("screens use the app's own controls", () => {
	const files = [...sourceFiles("apps"), ...sourceFiles("packages")];

	test("the scan finds the app's code", () => {
		expect(files.length).toBeGreaterThan(100);
	});

	for (const { allowed = [], found, instead, name } of RULES) {
		test(`no ${name}: use ${instead}`, () => {
			const users = files.filter(
				(file) =>
					!allowed.some((end) => file.endsWith(end)) &&
					found.test(readFileSync(join(ROOT, file), "utf8"))
			);
			expect(users).toEqual([]);
		});
	}

	test("the rules know a browser control when they see one", () => {
		const caught = (source: string) =>
			RULES.filter(({ found }) => found.test(source)).map(({ name }) => name);
		expect(caught('<select name="a">')).toEqual(["browser dropdown"]);
		expect(caught('<input type="date" />')).toHaveLength(1);
		expect(caught('<Input type={time ? "datetime-local" : "date"} />')).toEqual(
			["browser date or time field"]
		);
		expect(caught('<input\n\ttype="radio"\n/>')).toHaveLength(1);
		expect(caught('<SelectField /><Input type="number" />')).toEqual([]);
	});
});
