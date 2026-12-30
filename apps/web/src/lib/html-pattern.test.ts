import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Browsers compile an input's `pattern` attribute with the `v` flag and wrap it
// in ^(?:...)$. A pattern that is not valid under `v` (for example a bare `-`
// at the end of a class) is thrown away, so the field is never checked. These
// checks only help the user: the server schema stays the source of truth.

const REPO_ROOT = join(import.meta.dirname, "../../../..");
const ROOTS = ["apps/web/app", "apps/web/src", "packages"];
const JSX_FILE = /\.(?:tsx|jsx)$/;
const ATTRIBUTE =
	/\bpattern=(?:"([^"]*)"|\{\s*"([^"]*)"\s*\}|\{\s*'([^']*)'\s*\})/g;

function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (entry.name !== "node_modules" && !entry.name.startsWith(".")) {
				out.push(...sourceFiles(path));
			}
		} else if (JSX_FILE.test(entry.name)) {
			out.push(path);
		}
	}
	return out;
}

function htmlPatterns(): { file: string; pattern: string }[] {
	const found: { file: string; pattern: string }[] = [];
	for (const root of ROOTS) {
		for (const path of sourceFiles(join(REPO_ROOT, root))) {
			const text = readFileSync(path, "utf8");
			for (const match of text.matchAll(ATTRIBUTE)) {
				const raw = match[1] ?? match[2] ?? match[3] ?? "";
				// JSX string attributes keep backslashes as typed; JS strings in
				// braces turn "\\" into one backslash.
				const pattern =
					match[1] === undefined ? raw.replaceAll("\\\\", "\\") : raw;
				found.push({ file: relative(REPO_ROOT, path), pattern });
			}
		}
	}
	return found;
}

function browserRegExp(pattern: string): RegExp {
	return new RegExp(`^(?:${pattern})$`, "v");
}

describe("HTML pattern attributes", () => {
	const patterns = htmlPatterns();

	test("the handle field is among them", () => {
		expect(patterns.some(({ file }) => file.endsWith("profile-form.tsx"))).toBe(
			true
		);
	});

	test("every one compiles with the v flag, as browsers compile it", () => {
		const broken: string[] = [];
		for (const { file, pattern } of patterns) {
			try {
				new RegExp(pattern, "v");
			} catch {
				broken.push(`${file}: ${pattern}`);
			}
		}
		expect(broken).toEqual([]);
	});

	test("the handle pattern allows what the API does", () => {
		const handle = patterns.find(({ file }) =>
			file.endsWith("profile-form.tsx")
		);
		const re = browserRegExp(handle?.pattern ?? "");
		for (const ok of ["jia", "Build_er-1", "a-b_c"]) {
			expect(re.test(ok)).toBe(true);
		}
		for (const bad of ["a b", "a.b", "@me", "na\u00efve", ""]) {
			expect(re.test(bad)).toBe(false);
		}
		for (const edge of ["-jia", "jia-", "_jia", "jia_", "---"]) {
			expect(re.test(edge)).toBe(false);
		}
	});
});
