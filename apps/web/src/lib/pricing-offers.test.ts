import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isProjectPackAvailable } from "./pricing-offers";

describe("isProjectPackAvailable", () => {
	it("is false when the product is not configured", () => {
		expect(isProjectPackAvailable({})).toBe(false);
		expect(isProjectPackAvailable({ POLAR_PRODUCT_PROJECT_PACK: "" })).toBe(
			false
		);
		expect(isProjectPackAvailable({ POLAR_PRODUCT_PROJECT_PACK: "  " })).toBe(
			false
		);
	});

	it("is true when the product id is set", () => {
		expect(
			isProjectPackAvailable({ POLAR_PRODUCT_PROJECT_PACK: "prod_123" })
		).toBe(true);
	});

	it("does not need the server's database or auth settings", () => {
		// The web container has none of them. Reading the offer must not throw.
		expect(() =>
			isProjectPackAvailable({
				BETTER_AUTH_SECRET: undefined,
				DATABASE_URL: undefined,
			})
		).not.toThrow();
	});
});

const WEB_ROOT = path.join(import.meta.dir, "..", "..");
const SOURCE_FILE = /\.(ts|tsx)$/;
const SKIPPED_DIRS = new Set(["node_modules", ".next", "public", "e2e"]);
const SERVER_ENV_IMPORT = /from\s+["']@updatenight\/env\/server["']/;

function sourceFiles(dir: string): string[] {
	const found: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (!SKIPPED_DIRS.has(entry.name)) {
				found.push(...sourceFiles(path.join(dir, entry.name)));
			}
		} else if (SOURCE_FILE.test(entry.name) && !entry.name.includes(".test.")) {
			found.push(path.join(dir, entry.name));
		}
	}
	return found;
}

describe("web app and the server settings", () => {
	it("no page or component imports the validated server env", () => {
		const files = [
			...sourceFiles(path.join(WEB_ROOT, "app")),
			...sourceFiles(path.join(WEB_ROOT, "src")),
		];
		expect(files.length).toBeGreaterThan(50);
		const offenders = files
			.filter((file) => SERVER_ENV_IMPORT.test(readFileSync(file, "utf8")))
			.map((file) => path.relative(WEB_ROOT, file).replaceAll("\\", "/"));
		expect(offenders).toEqual([]);
	});
});
