import { describe, expect, it, mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

type Session = { user: { id: string; email: string; role?: string } } | null;

let session: Session = null;
let reads = 0;

mock.module("server-only", () => ({}));
mock.module("@/src/lib/auth-server", () => ({
	getServerSession: () => {
		reads += 1;
		return Promise.resolve(session);
	},
}));

const { isAdminViewer } = await import("./viewer.ts");

function signedIn(role?: string): Session {
	return { user: { id: "u1", email: "staff@example.com", role } };
}

describe("isAdminViewer", () => {
	it("is false for a visitor without a session", async () => {
		session = null;
		expect(await isAdminViewer()).toBe(false);
	});

	it("is false for every signed-in account that is not an admin", async () => {
		for (const role of [undefined, "user", "editor", "owner"]) {
			session = signedIn(role);
			expect(await isAdminViewer()).toBe(false);
		}
	});

	it("is true for a signed-in admin", async () => {
		session = signedIn("admin");
		reads = 0;
		expect(await isAdminViewer()).toBe(true);
		expect(reads).toBe(1);
	});
});

const ADMIN_DIR = import.meta.dir;
const DATA_CALL = /\b(?:serverFetch|fetch\w*)\s*[<(]/;
const DEFAULT_ASYNC = "export default async function";

function pageFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
		const path = join(dir, item.name);
		if (item.isDirectory()) {
			return pageFiles(path);
		}
		return item.name === "page.tsx" ? [path] : [];
	});
}

describe("admin pages", () => {
	// The layout and the page render at the same time, so the layout's
	// redirect does not stop a page from calling the admin API for a visitor.
	it("check the viewer before they load data on the server", () => {
		const loading = pageFiles(ADMIN_DIR).filter((file) => {
			const source = readFileSync(file, "utf8");
			const start = source.indexOf(DEFAULT_ASYNC);
			return start >= 0 && DATA_CALL.test(source.slice(start));
		});
		expect(loading.length).toBeGreaterThan(10);
		for (const file of loading) {
			const body = readFileSync(file, "utf8").split(DEFAULT_ASYNC)[1] ?? "";
			const guard = body.indexOf("isAdminViewer()");
			const firstCall = body.search(DATA_CALL);
			expect({ page: relative(ADMIN_DIR, file), guarded: guard >= 0 }).toEqual({
				page: relative(ADMIN_DIR, file),
				guarded: true,
			});
			expect(guard).toBeLessThan(firstCall);
		}
	});
});
