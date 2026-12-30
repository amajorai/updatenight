import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const APP = path.join(import.meta.dir, "../../app");
const ROUTE_FILE = /^(page|layout)\.tsx$/;

/** Every page and layout file under app/. */
function routeFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			return routeFiles(full);
		}
		return ROUTE_FILE.test(entry.name) ? [full] : [];
	});
}

const LOGIN_REDIRECT = /redirect\(\s*[`"]\/login([^`"]*)[`"]/g;

describe("a signed-out visitor comes back to the page they asked for", () => {
	const guards = routeFiles(APP).flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(LOGIN_REDIRECT)].map((match) => ({
			file: path.relative(APP, file),
			query: match[1] ?? "",
		}))
	);

	test("the private pages are found", () => {
		const files = guards.map((guard) => guard.file.replaceAll("\\", "/"));
		expect(files).toContain("account/layout.tsx");
		expect(files).toContain("people/[handle]/page.tsx");
		expect(files).toContain("admin/layout.tsx");
	});

	test("every redirect to sign in says where to go back to", () => {
		for (const guard of guards) {
			expect(`${guard.file}: ${guard.query}`).toContain(
				`${guard.file}: ?redirect=`
			);
		}
	});

	test("the admin area names the page that was asked for", () => {
		const admin = guards.filter((guard) => guard.file.startsWith("admin"));
		for (const guard of admin) {
			expect(guard.query).toContain("askedAdminPage(");
		}
	});

	test("the account pages name the page that was asked for", () => {
		const account = guards.filter((guard) => guard.file.startsWith("account"));
		for (const guard of account) {
			expect(guard.query).toContain("accountReturnPath(");
		}
	});
});
