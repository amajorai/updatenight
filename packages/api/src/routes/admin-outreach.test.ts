import { beforeEach, describe, expect, it } from "bun:test";
import { hashEmail, maskEmail } from "@updatenight/scraper/outreach/address";
import {
	type OutreachEnv,
	outreachConfigFromEnv,
} from "@updatenight/scraper/outreach/config";
import type { FinderSource } from "@updatenight/scraper/outreach/finder";
import {
	FIXED_NOW,
	newTarget,
	recordingProvider,
	USESEND_TEST_ENV,
	untouchedDirectory,
	untouchedPages,
} from "@updatenight/scraper/outreach/memory-fixtures";
import { createMemoryOutreachStore } from "@updatenight/scraper/outreach/memory-store";
import { appWithViewer, type Viewer } from "../../test-fixtures/test-app.ts";
import type { OutreachLists } from "../lib/outreach/service.ts";

process.env.CORS_ORIGIN ??= "http://localhost:3001";
const WEB_ORIGIN = process.env.CORS_ORIGIN ?? "http://localhost:3001";

const { createAdminOutreach } = await import("./admin-outreach.ts");

const ADMIN = "64f0c0ffee0ddba11c0ffee2";
const PROSPECT = "founder@example-labs.dev";
const EMPTY_LISTS: OutreachLists = {
	events: [],
	rejected: [],
	replies: [],
	sends: [],
	suppressions: [],
	suppressionTotal: 0,
};

let env: OutreachEnv = {};
let viewer: Viewer = null;
let memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
let provider = recordingProvider();
const audits: string[] = [];

const app = appWithViewer(
	"/admin/outreach",
	createAdminOutreach({
		audit: (_actor, action) => {
			audits.push(action);
			return Promise.resolve();
		},
		lists: () => Promise.resolve({ lists: EMPTY_LISTS, queuedTotal: 0 }),
		now: () => FIXED_NOW,
		runtime: () =>
			Promise.resolve({
				config: outreachConfigFromEnv(env),
				directory: untouchedDirectory,
				finderSource: {} as FinderSource,
				pages: untouchedPages,
				provider,
				store: memory.store,
			}),
	}),
	() => viewer
);

const request = (path: string, method = "GET", body?: unknown) =>
	app.request(path, {
		method,
		headers: { "content-type": "application/json", origin: WEB_ORIGIN },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});

beforeEach(() => {
	env = { ...USESEND_TEST_ENV };
	viewer = { id: ADMIN, email: "ada@example.com", role: "admin" };
	memory = createMemoryOutreachStore({ now: () => FIXED_NOW });
	provider = recordingProvider();
	audits.length = 0;
});

describe("admin outreach routes", () => {
	it("are for admins only", async () => {
		viewer = { id: ADMIN, email: "ada@example.com", role: "user" };
		expect((await request("/admin/outreach")).status).toBe(403);
		viewer = null;
		expect((await request("/admin/outreach")).status).toBe(401);
	});

	it("show sending off, with the reasons, as it ships", async () => {
		const response = await request("/admin/outreach");
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body.state.sendingEnabled).toBe(false);
		expect(body.setup.sendingApproved).toBe(false);
		expect(body.stoppedBy).toContain("The first send is not approved yet.");
		expect(body.stoppedBy).toContain("The kill switch is on.");
		expect(body.sender).toBe(
			'"Jia Wei, Update Night" <jiawei@hello.updatenight.com>'
		);
	});

	it("keep the kill switch on until the first send is approved", async () => {
		const response = await request("/admin/outreach/kill-switch", "POST", {
			engaged: false,
		});

		expect(response.status).toBe(409);
		expect((await memory.store.getState()).sendingEnabled).toBe(false);
		expect(audits).toEqual([]);
	});

	it("always let an admin put the kill switch on", async () => {
		env = { ...USESEND_TEST_ENV, OUTREACH_SENDING_APPROVED: "true" };
		await memory.store.updateState({ sendingEnabled: true });

		const response = await request("/admin/outreach/kill-switch", "POST", {
			engaged: true,
		});

		expect(response.status).toBe(200);
		expect((await memory.store.getState()).sendingEnabled).toBe(false);
		expect(audits).toEqual(["outreach.kill_switch_on"]);
		expect(memory.events.at(-1)?.actorId).toBe(ADMIN);
	});

	it("refuse an approved reply while sending is off, and send nothing", async () => {
		const target = await memory.store.insertTarget(newTarget(PROSPECT));
		const reply = await memory.store.insertReply({
			actions: [],
			category: "yes",
			fromHash: hashEmail(PROSPECT),
			fromMasked: maskEmail(PROSPECT),
			inboundId: "ses-1",
			messageIdHeader: null,
			receivedAt: FIXED_NOW,
			references: null,
			subject: "Re: hi",
			targetId: target.id,
			text: "Yes",
		});

		const response = await request(
			`/admin/outreach/replies/${reply.id}/send`,
			"POST",
			{ templateId: "R2" }
		);

		expect(response.status).toBe(409);
		expect(provider.sent).toEqual([]);
		expect(memory.messages).toEqual([]);
	});

	it("suppress an address by hand and keep it masked", async () => {
		const response = await request("/admin/outreach/suppress", "POST", {
			value: PROSPECT,
		});

		expect(response.status).toBe(200);
		expect(memory.suppressions[0]?.masked).toBe(maskEmail(PROSPECT));
		expect(audits).toEqual(["outreach.suppress_address"]);
	});

	it("refuse a resume when nothing is paused", async () => {
		const response = await request("/admin/outreach/resume", "POST", {
			note: "CEO said yes",
		});
		expect(response.status).toBe(409);
	});
});
