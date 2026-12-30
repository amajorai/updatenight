import { describe, expect, it, mock } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

type Session = { user: { id: string; email: string; role?: string } } | null;

let session: Session = null;
let reads = 0;
let twoStepReads = 0;
let twoStep: () => Promise<{ state: string }> = () =>
	Promise.resolve({ state: "ok" });

mock.module("server-only", () => ({}));
mock.module("@/src/lib/auth-server", () => ({
	getServerSession: () => {
		reads += 1;
		return Promise.resolve(session);
	},
}));

mock.module("@/src/lib/server-api", () => ({
	serverFetch: (path: string) => {
		expect(path).toBe("/api/two-step");
		twoStepReads += 1;
		return twoStep();
	},
}));

const { isAdminViewer, pendingTwoStep } = await import("./viewer.ts");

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

	it("holds an admin back while the second step is needed", async () => {
		session = signedIn("admin");
		for (const state of ["setup", "confirm"]) {
			twoStep = () => Promise.resolve({ state });
			expect(await isAdminViewer()).toBe(false);
			expect((await pendingTwoStep())?.state as string).toBe(state);
		}
	});

	it("lets an admin in when nothing is left to do or the check fails", async () => {
		session = signedIn("admin");
		twoStep = () => Promise.resolve({ state: "ok" });
		expect(await isAdminViewer()).toBe(true);
		expect(await pendingTwoStep()).toBeNull();
		twoStep = () => Promise.reject(new Error("no answer"));
		expect(await isAdminViewer()).toBe(true);
	});

	it("does not ask about the second step of an account without the role", async () => {
		session = signedIn("editor");
		twoStepReads = 0;
		twoStep = () => Promise.resolve({ state: "setup" });
		expect(await isAdminViewer()).toBe(false);
		expect(twoStepReads).toBe(0);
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
	// The layout does not run again on a move between two admin pages, so the
	// page itself sends somebody whose session ended to the sign-in.
	it("all stand behind the gate", () => {
		const open = pageFiles(ADMIN_DIR).filter((file) => {
			const body = readFileSync(file, "utf8").split(DEFAULT_ASYNC)[1] ?? "";
			return !(
				body.includes("isAdminViewer()") &&
				body.includes("return <AdminGate />")
			);
		});
		expect(open.map((file) => relative(ADMIN_DIR, file))).toEqual([]);
	});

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
			// The set-up stands in for the page, also after a move between two
			// admin pages, when the layout does not run again.
			const gate = body.indexOf("return <AdminGate />");
			expect(gate).toBeGreaterThan(guard);
			expect(gate).toBeLessThan(firstCall);
		}
	});
});
