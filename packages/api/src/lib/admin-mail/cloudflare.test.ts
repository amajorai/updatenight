import { beforeEach, describe, expect, it } from "bun:test";
import {
	CloudflareError,
	createCloudflareEmailClient,
	ForeignRuleError,
	ruleName,
} from "./cloudflare.ts";

const CONFIG = { token: "test-token", zoneId: "zone1", accountId: "acct1" };
const ZONE = "https://api.cloudflare.com/client/v4/zones/zone1/email/routing";
const ACCOUNT =
	"https://api.cloudflare.com/client/v4/accounts/acct1/email/routing";

interface Rule {
	actions: { type: string; value: string[] }[];
	id: string;
	matchers: { field?: string; type: string; value?: string }[];
	name: string;
}

interface Call {
	body: unknown;
	headers: Record<string, string>;
	method: string;
	url: string;
}

// A small stand-in for the Cloudflare API: the three hand-made rules of the
// zone and the shared destination addresses of the account.
let rules: Map<string, Rule>;
let addresses: { email: string; verified: string | null }[];
let calls: Call[];
let nextId = 1;
let failNext: number | null = null;

const literal = (to: string) => [{ type: "literal", field: "to", value: to }];
const forward = (to: string) => [{ type: "forward", value: [to] }];

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

function ok(result: unknown, info?: unknown) {
	return json(200, {
		success: true,
		errors: [],
		messages: [],
		result,
		...(info ? { result_info: info } : {}),
	});
}

function fakeFetch(input: string, init?: RequestInit): Promise<Response> {
	const method = init?.method ?? "GET";
	const body = init?.body ? JSON.parse(String(init.body)) : undefined;
	calls.push({
		url: input,
		method,
		body,
		headers: { ...(init?.headers as Record<string, string>) },
	});
	if (failNext !== null) {
		const status = failNext;
		failNext = null;
		return Promise.resolve(
			json(status, {
				success: false,
				errors: [{ code: 1000, message: "Something broke" }],
			})
		);
	}
	const url = new URL(input);
	const path = `${url.origin}${url.pathname}`;
	if (path === `${ZONE}/rules` && method === "GET") {
		return Promise.resolve(ok([...rules.values()], { total_pages: 1 }));
	}
	if (path === `${ZONE}/rules` && method === "POST") {
		const rule = { id: `new-${nextId++}`, ...body } as Rule;
		rules.set(rule.id, rule);
		return Promise.resolve(ok(rule));
	}
	if (path.startsWith(`${ZONE}/rules/`)) {
		const id = decodeURIComponent(path.slice(`${ZONE}/rules/`.length));
		const rule = rules.get(id);
		if (!rule) {
			return Promise.resolve(
				json(404, { success: false, errors: [{ message: "Not found" }] })
			);
		}
		if (method === "GET") {
			return Promise.resolve(ok(rule));
		}
		if (method === "PUT") {
			rules.set(id, { ...body, id });
			return Promise.resolve(ok({ ...body, id }));
		}
		if (method === "DELETE") {
			rules.delete(id);
			return Promise.resolve(ok({ id }));
		}
	}
	if (path === `${ACCOUNT}/addresses` && method === "GET") {
		const page = Number(url.searchParams.get("page"));
		const size = Number(url.searchParams.get("per_page"));
		const slice = addresses.slice((page - 1) * size, page * size);
		return Promise.resolve(
			ok(slice, { total_pages: Math.ceil(addresses.length / size) })
		);
	}
	if (path === `${ACCOUNT}/addresses` && method === "POST") {
		const row = { email: body.email, verified: null };
		addresses.push(row);
		return Promise.resolve(ok(row));
	}
	return Promise.resolve(json(405, { success: false }));
}

const client = () => createCloudflareEmailClient(CONFIG, fakeFetch);
const HAND_MADE = ["test-inbox", "outreach-replies", "catch-all-jiawei"];

beforeEach(() => {
	calls = [];
	nextId = 1;
	failNext = null;
	rules = new Map<string, Rule>([
		[
			"test-inbox",
			{
				id: "test-inbox",
				name: "Test inbox",
				matchers: literal("test@updatenight.com"),
				actions: forward("tests@gmail.com"),
			},
		],
		[
			"outreach-replies",
			{
				id: "outreach-replies",
				name: "Outreach replies",
				matchers: literal("outreach@updatenight.com"),
				actions: forward("owner@example.com"),
			},
		],
		[
			"catch-all-jiawei",
			{
				id: "catch-all-jiawei",
				name: "Catch-all to Jia Wei",
				matchers: [{ type: "all" }],
				actions: forward("owner@example.com"),
			},
		],
		[
			"own-1",
			{
				id: "own-1",
				name: ruleName("ada"),
				matchers: literal("ada@updatenight.com"),
				actions: forward("ada@gmail.com"),
			},
		],
	]);
	addresses = [
		{ email: "owner@example.com", verified: "2026-01-01T00:00:00Z" },
		{ email: "titan@gmail.com", verified: "2026-02-01T00:00:00Z" },
		{ email: "ada@gmail.com", verified: null },
	];
});

function untouched() {
	for (const id of HAND_MADE) {
		expect(rules.has(id)).toBe(true);
	}
	expect(
		calls.filter(
			(call) =>
				call.method !== "GET" &&
				HAND_MADE.some((id) => call.url.endsWith(`/rules/${id}`))
		)
	).toEqual([]);
}

describe("Cloudflare email client", () => {
	it("creates a literal forward rule with a recognisable name", async () => {
		const id = await client().createRule(
			"bob",
			"bob@updatenight.com",
			"bob@gmail.com"
		);

		expect(rules.get(id)).toEqual({
			id,
			name: "un-admin-mail:bob",
			enabled: true,
			matchers: literal("bob@updatenight.com"),
			actions: forward("bob@gmail.com"),
		} as Rule);
		expect(calls[0]?.headers.authorization).toBe("Bearer test-token");
		untouched();
	});

	it("updates its own rule in place", async () => {
		const updated = await client().updateRule(
			"own-1",
			"ada.l",
			"ada.l@updatenight.com",
			"ada.new@gmail.com"
		);

		expect(updated).toBe(true);
		expect(rules.get("own-1")?.name).toBe("un-admin-mail:ada.l");
		expect(rules.get("own-1")?.matchers).toEqual(
			literal("ada.l@updatenight.com")
		);
		expect(rules.get("own-1")?.actions).toEqual(forward("ada.new@gmail.com"));
		untouched();
	});

	it("says so when its rule is gone, instead of writing", async () => {
		rules.delete("own-1");

		expect(
			await client().updateRule("own-1", "ada", "ada@updatenight.com", "a@b.co")
		).toBe(false);
		expect(calls.filter((call) => call.method === "PUT")).toEqual([]);
	});

	it("deletes its own rule, and a rule that is gone is fine", async () => {
		await client().deleteRule("own-1");
		expect(rules.has("own-1")).toBe(false);

		await client().deleteRule("own-1");
		untouched();
	});

	it("never updates or deletes a hand-made rule, whatever id it is given", async () => {
		for (const id of HAND_MADE) {
			await expect(client().deleteRule(id)).rejects.toBeInstanceOf(
				ForeignRuleError
			);
			await expect(
				client().updateRule(id, "x", "x@updatenight.com", "x@gmail.com")
			).rejects.toBeInstanceOf(ForeignRuleError);
		}
		expect(
			calls.filter((call) => call.method === "PUT" || call.method === "DELETE")
		).toEqual([]);
		untouched();
	});

	it("lists rules with the literal address each one matches", async () => {
		const listed = await client().listRules();

		expect(listed.map((rule) => [rule.id, rule.address])).toEqual([
			["test-inbox", "test@updatenight.com"],
			["outreach-replies", "outreach@updatenight.com"],
			["catch-all-jiawei", null],
			["own-1", "ada@updatenight.com"],
		]);
	});

	it("reads the verified state of every destination, across pages", async () => {
		for (let i = 0; i < 60; i++) {
			addresses.push({ email: `extra${i}@gmail.com`, verified: null });
		}
		const destinations = await client().listDestinations();

		expect(destinations.size).toBe(63);
		expect(destinations.get("owner@example.com")?.verified).toBe(true);
		expect(destinations.get("ada@gmail.com")?.verified).toBe(false);
		expect(calls.filter((call) => call.url.includes("/addresses")).length).toBe(
			2
		);
	});

	it("adds a destination once and gives its state", async () => {
		const added = await client().addDestination("New@Gmail.com");
		expect(added).toEqual({ email: "new@gmail.com", verified: false });
		expect(addresses.at(-1)?.email).toBe("New@Gmail.com");

		const known = await client().addDestination("owner@example.com");
		expect(known.verified).toBe(true);
		expect(
			calls.filter(
				(call) => call.method === "POST" && call.url.endsWith("/addresses")
			).length
		).toBe(1);
	});

	it("never deletes or changes a destination address", async () => {
		const c = client();
		await c.addDestination("someone@gmail.com");
		await c.createRule("bob", "bob@updatenight.com", "bob@gmail.com");
		await c.updateRule("own-1", "ada", "ada@updatenight.com", "x@gmail.com");
		await c.deleteRule("own-1");

		expect(
			calls.filter(
				(call) =>
					call.url.includes("/addresses") &&
					(call.method === "DELETE" || call.method === "PATCH")
			)
		).toEqual([]);
		expect(addresses.map((row) => row.email)).toContain("titan@gmail.com");
	});

	it("turns a refusal into an error without the token in it", async () => {
		failNext = 403;
		const error = await client()
			.createRule("bob", "bob@updatenight.com", "bob@gmail.com")
			.catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(CloudflareError);
		expect((error as CloudflareError).status).toBe(403);
		expect((error as Error).message).toBe("Cloudflare: Something broke");
		expect((error as Error).message).not.toContain("test-token");
	});

	it("turns a network failure into a Cloudflare error", async () => {
		const broken = createCloudflareEmailClient(CONFIG, () =>
			Promise.reject(new Error("socket hang up test-token"))
		);
		const error = await broken.listRules().catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(CloudflareError);
		expect((error as Error).message).not.toContain("test-token");
	});
});
