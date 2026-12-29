import { describe, expect, it, mock } from "bun:test";
import type {
	CreatedEventWebhook,
	EventWebhookDeliveryView,
	MyEventWebhook,
} from "@updatenight/types/event-webhooks";
import { Hono } from "hono";
import {
	openWebhookSecret,
	sealWebhookSecret,
} from "../lib/event-webhooks/signing.ts";
import type { AppEnv } from "../types.ts";
import {
	createEventWebhookRoutes,
	type EventWebhookRouteDeps,
} from "./event-webhooks.ts";

const KEY = "k".repeat(32);
const ID = "a".repeat(24);
const URL_OK = "https://example.com/hook";
const AS_ADA = { "x-test-user": "ada" };
const WEBHOOK: MyEventWebhook = {
	active: true,
	createdAt: "2026-12-30T12:00:00.000Z",
	events: ["news.published"],
	id: ID,
	url: URL_OK,
};
const DELIVERY: EventWebhookDeliveryView = {
	attempts: 1,
	createdAt: "2026-12-30T12:00:00.000Z",
	event: "webhook.test",
	eventId: "webhook.test:1",
	id: "d1",
	nextTryAt: null,
	responseCode: 200,
	status: "delivered",
};

const switchedOn: EventWebhookRouteDeps["config"] = () => ({ secretKey: KEY });

function mocks() {
	return {
		addTestDelivery: mock<EventWebhookRouteDeps["addTestDelivery"]>(
			async () => "d1"
		),
		config: switchedOn,
		createWebhook: mock<EventWebhookRouteDeps["createWebhook"]>(
			async () => WEBHOOK
		),
		deleteWebhook: mock<EventWebhookRouteDeps["deleteWebhook"]>(
			async () => true
		),
		finishTestDelivery: mock<EventWebhookRouteDeps["finishTestDelivery"]>(
			async () => DELIVERY
		),
		isUrlAllowed: mock(async () => true),
		listDeliveries: mock<EventWebhookRouteDeps["listDeliveries"]>(async () => [
			DELIVERY,
		]),
		listWebhooks: mock(async () => [WEBHOOK]),
		now: () => new Date("2026-12-30T12:00:00Z"),
		overBudget: mock(async () => false),
		post: mock<EventWebhookRouteDeps["post"]>(async () => 200),
		webhookTarget: mock<EventWebhookRouteDeps["webhookTarget"]>(async () => ({
			active: true,
			secret: sealWebhookSecret("whsec_test", KEY),
			url: URL_OK,
		})),
	};
}

type Mocks = ReturnType<typeof mocks>;

function setup(overrides: Partial<Mocks> = {}) {
	const deps: Mocks = { ...mocks(), ...overrides };
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		const user = c.req.header("x-test-user");
		c.set(
			"user",
			user ? ({ email: "", id: user } as AppEnv["Variables"]["user"]) : null
		);
		c.set("session", null);
		await next();
	});
	app.route("/event-webhooks", createEventWebhookRoutes(deps));
	return { app, deps };
}

const create = (body: unknown): RequestInit => ({
	body: JSON.stringify(body),
	headers: { ...AS_ADA, "Content-Type": "application/json" },
	method: "POST",
});

const ROUTES: [string, string][] = [
	["GET", "/event-webhooks"],
	["POST", "/event-webhooks"],
	["DELETE", `/event-webhooks/${ID}`],
	["GET", `/event-webhooks/${ID}/deliveries`],
	["POST", `/event-webhooks/${ID}/test`],
];

describe("who may use event webhooks", () => {
	it("answers 404 on every route while the switch is off", async () => {
		const { app } = setup({ config: () => null });
		for (const [method, path] of ROUTES) {
			const res = await app.request(path, { headers: AS_ADA, method });
			expect(res.status).toBe(404);
			expect((await app.request(path, { method })).status).toBe(404);
		}
	});

	it("needs a signed-in member", async () => {
		const { app } = setup();
		for (const [method, path] of ROUTES) {
			expect((await app.request(path, { method })).status).toBe(401);
		}
	});
});

describe("listing and creating", () => {
	it("lists the member's own webhooks with the limit", async () => {
		const { app, deps } = setup();
		const res = await app.request("/event-webhooks", { headers: AS_ADA });
		expect(await res.json()).toEqual({ limit: 5, webhooks: [WEBHOOK] });
		expect(deps.listWebhooks).toHaveBeenCalledWith("ada");
	});

	it("shows the secret once and stores it sealed", async () => {
		const { app, deps } = setup();
		const res = await app.request(
			"/event-webhooks",
			create({ events: ["news.published", "news.published"], url: URL_OK })
		);
		expect(res.status).toBe(201);
		const answer = (await res.json()) as CreatedEventWebhook;
		expect(answer.webhook).toEqual(WEBHOOK);
		const [input] = deps.createWebhook.mock.calls[0] ?? [];
		expect(input).toMatchObject({
			events: ["news.published"],
			url: URL_OK,
			userId: "ada",
		});
		expect(input?.secret).not.toContain(answer.secret);
		expect(openWebhookSecret(input?.secret ?? "", KEY)).toBe(answer.secret);
	});

	it("refuses an unknown event, no event, and an address that is not one", async () => {
		const { app, deps } = setup();
		for (const body of [
			{ events: ["user.deleted"], url: URL_OK },
			{ events: [], url: URL_OK },
			{ events: ["news.published"], url: "hook" },
			null,
		]) {
			const res = await app.request("/event-webhooks", create(body));
			expect(res.status).toBe(400);
		}
		expect(deps.createWebhook).not.toHaveBeenCalled();
	});

	it("refuses an address that is not public, a sixth webhook, and too many tries", async () => {
		const body = create({ events: ["news.published"], url: URL_OK });
		const privateHost = setup({ isUrlAllowed: mock(async () => false) });
		expect(
			(await privateHost.app.request("/event-webhooks", body)).status
		).toBe(400);
		expect(privateHost.deps.createWebhook).not.toHaveBeenCalled();
		const full = setup({
			createWebhook: mock<EventWebhookRouteDeps["createWebhook"]>(
				async () => null
			),
		});
		expect((await full.app.request("/event-webhooks", body)).status).toBe(409);
		const busy = setup({ overBudget: mock(async () => true) });
		expect((await busy.app.request("/event-webhooks", body)).status).toBe(429);
		expect(busy.deps.isUrlAllowed).not.toHaveBeenCalled();
	});
});

describe("one webhook", () => {
	it("is a 404 when it belongs to somebody else", async () => {
		const { app, deps } = setup({
			deleteWebhook: mock<EventWebhookRouteDeps["deleteWebhook"]>(
				async () => false
			),
			listDeliveries: mock<EventWebhookRouteDeps["listDeliveries"]>(
				async () => null
			),
			webhookTarget: mock<EventWebhookRouteDeps["webhookTarget"]>(
				async () => null
			),
		});
		for (const [method, path] of ROUTES.slice(2)) {
			const res = await app.request(path, { headers: AS_ADA, method });
			expect(res.status).toBe(404);
		}
		expect(deps.deleteWebhook).toHaveBeenCalledWith("ada", ID);
		expect(deps.post).not.toHaveBeenCalled();
	});

	it("is removed, and its last deliveries are listed", async () => {
		const { app } = setup();
		const removed = await app.request(`/event-webhooks/${ID}`, {
			headers: AS_ADA,
			method: "DELETE",
		});
		expect(await removed.json()).toEqual({ deleted: true });
		const list = await app.request(`/event-webhooks/${ID}/deliveries`, {
			headers: AS_ADA,
		});
		expect(await list.json()).toEqual({ deliveries: [DELIVERY] });
	});

	it("sends one signed test and stores how it ended", async () => {
		const { app, deps } = setup();
		const res = await app.request(`/event-webhooks/${ID}/test`, {
			headers: AS_ADA,
			method: "POST",
		});
		expect(await res.json()).toEqual({ delivery: DELIVERY });
		const [sent] = deps.post.mock.calls[0] ?? [];
		expect(sent?.url).toBe(URL_OK);
		expect(sent?.headers).toMatchObject({
			"UpdateNight-Delivery": "d1",
			"UpdateNight-Event": "webhook.test",
		});
		expect(deps.finishTestDelivery).toHaveBeenCalledWith(ID, "d1", {
			nextTryAt: null,
			responseCode: 200,
			status: "delivered",
		});
	});

	it("marks a test that got no answer as failed", async () => {
		const { app, deps } = setup({
			post: mock<EventWebhookRouteDeps["post"]>(() =>
				Promise.reject(new Error("timeout"))
			),
		});
		await app.request(`/event-webhooks/${ID}/test`, {
			headers: AS_ADA,
			method: "POST",
		});
		expect(deps.finishTestDelivery).toHaveBeenCalledWith(ID, "d1", {
			nextTryAt: null,
			responseCode: null,
			status: "failed",
		});
	});
});
