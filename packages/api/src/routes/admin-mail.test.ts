import { beforeEach, describe, expect, it } from "bun:test";
import { memoryAdminMailStore } from "@updatenight/db/admin-mail-memory-store";
import { appWithViewer, type Viewer } from "../../test-fixtures/test-app.ts";
import type { CloudflareEmailClient } from "../lib/admin-mail/cloudflare.ts";

process.env.CORS_ORIGIN ??= "http://localhost:3001";
const WEB_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3001";

const { createAdminMail, MAIL_NOT_CONFIGURED } = await import(
	"./admin-mail.ts"
);

const ADA = "64f0c0ffee0ddba11c0ffee2";
const CONFIGURED = {
	CLOUDFLARE_EMAIL_ROUTING_TOKEN: "test-token",
	CLOUDFLARE_ZONE_ID: "zone1",
	CLOUDFLARE_ACCOUNT_ID: "acct1",
	MAIL_OWNER_EMAILS: "",
};

let settings: Record<string, string | undefined> = {};
let viewer: Viewer = null;
const created: string[] = [];

const client: CloudflareEmailClient = {
	addDestination: (email) => Promise.resolve({ email, verified: false }),
	createRule: (_handle, address) => {
		created.push(address);
		return Promise.resolve("own-1");
	},
	deleteRule: () => Promise.resolve(),
	listDestinations: () => Promise.resolve(new Map()),
	listRules: () => Promise.resolve([]),
	updateRule: () => Promise.resolve(true),
};

const store = memoryAdminMailStore([
	{ id: ADA, email: "ada@example.com", name: "Ada" },
]);
const app = appWithViewer(
	"/admin/mail",
	createAdminMail({
		client: () => client,
		settings: () => Promise.resolve(settings),
		store: () => Promise.resolve(store),
	}),
	() => viewer
);

const put = (path: string, body: unknown) =>
	app.request(path, {
		method: "PUT",
		headers: { "content-type": "application/json", origin: WEB_ORIGIN },
		body: JSON.stringify(body),
	});

beforeEach(() => {
	settings = { ...CONFIGURED };
	viewer = { id: ADA, email: "ada@example.com", role: "admin" };
	created.length = 0;
});

describe("admin mail routes", () => {
	it("answer that the feature is off until all three settings are set", async () => {
		for (const missing of [
			"CLOUDFLARE_EMAIL_ROUTING_TOKEN",
			"CLOUDFLARE_ZONE_ID",
			"CLOUDFLARE_ACCOUNT_ID",
		]) {
			settings = { ...CONFIGURED, [missing]: undefined };
			for (const path of ["/admin/mail", "/admin/mail/status"]) {
				const response = await app.request(path);
				expect(response.status).toBe(503);
				expect(await response.json()).toEqual(MAIL_NOT_CONFIGURED);
			}
			const write = await put(`/admin/mail/${ADA}`, {
				handle: "ada",
				destination: "ada@gmail.com",
			});
			expect(write.status).toBe(503);
		}
		expect(created).toEqual([]);
	});

	it("give the same off answer to a visitor who is not signed in", async () => {
		settings = {};
		viewer = null;
		const response = await app.request("/admin/mail/status");

		expect(response.status).toBe(503);
		expect(JSON.stringify(await response.json())).not.toContain("CLOUDFLARE");
	});

	it("are for admins only once configured", async () => {
		viewer = null;
		expect((await app.request("/admin/mail/status")).status).toBe(401);
		for (const role of ["user", "editor"]) {
			viewer = { id: ADA, email: "ada@example.com", role };
			expect((await app.request("/admin/mail")).status).toBe(403);
		}
		viewer = { id: ADA, email: "ada@example.com", role: "admin" };
		const status = await app.request("/admin/mail/status");
		expect(status.status).toBe(200);
		expect(await status.json()).toEqual({ configured: true });
	});

	it("save an admin's own address and list it", async () => {
		const saved = await put(`/admin/mail/${ADA}`, {
			handle: "ada",
			destination: "ada@gmail.com",
		});
		expect(saved.status).toBe(200);
		expect(created).toEqual(["ada@updatenight.com"]);

		const list = await (await app.request("/admin/mail")).json();
		expect(list).toMatchObject({
			domain: "updatenight.com",
			isOwner: false,
			viewerId: ADA,
			rows: [{ address: "ada@updatenight.com", verified: false }],
		});
	});

	it("refuse a write from another site", async () => {
		const response = await app.request(`/admin/mail/${ADA}`, {
			method: "DELETE",
			headers: { cookie: "session=abc", origin: "https://evil.example" },
		});

		expect(response.status).toBe(403);
	});

	it("refuse a body without a handle", async () => {
		const response = await put(`/admin/mail/${ADA}`, { destination: "x" });

		expect(response.status).toBe(400);
	});
});
