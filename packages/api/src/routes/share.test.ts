import { describe, expect, it, mock } from "bun:test";
import { Hono } from "hono";
import { PublicWriteLimitError } from "../lib/public-writes.ts";
import type { ShareCard } from "../lib/share-events.ts";
import type { AppEnv } from "../types.ts";
import { createShareRoutes, type ShareRouteDeps } from "./share.ts";

const SHA256_HEX = /^[a-f0-9]{64}$/;

const CARD: ShareCard = {
	kind: "tool",
	slug: "fernwright",
	name: "Fernwright",
	tagline: "Docs that write themselves",
	saves: 12,
};

function setup(
	overrides: Partial<ShareRouteDeps> = {},
	user: { id: string } | null = null
) {
	const deps: ShareRouteDeps = {
		brandOrg: mock(async (slug: string) =>
			slug === "acme" ? { brandId: "b1", orgId: "org1" } : null
		),
		findShareCard: mock(async (kind: string, slug: string) =>
			kind === "tool" && slug === "fernwright" ? CARD : null
		),
		isOrgMember: mock(
			async (userId: string, orgId: string) =>
				userId === "member" && orgId === "org1"
		),
		publisherShareCounts: mock(async () => ({
			entries: [
				{ kind: "tool", name: "Fernwright", slug: "fernwright", total: 3 },
			],
			publisher: 2,
			total: 5,
		})),
		recordShareEvent: mock(
			async (input: { slug: string }) => input.slug === "fernwright"
		),
		...overrides,
	};
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", user as AppEnv["Variables"]["user"]);
		c.set("session", null);
		await next();
	});
	app.route("/", createShareRoutes(deps));
	return { app, deps };
}

const post = (app: Hono<AppEnv>, body: unknown, ip = "203.0.113.9") =>
	app.request("/share-events", {
		method: "POST",
		headers: { "content-type": "application/json", "x-forwarded-for": ip },
		body: JSON.stringify(body),
	});

describe("POST /share-events", () => {
	it("counts a share of a listing that exists and answers 204", async () => {
		const { app, deps } = setup();
		const res = await post(app, {
			kind: "tool",
			slug: "fernwright",
			network: "x",
		});
		expect(res.status).toBe(204);
		const [input, identity] = (deps.recordShareEvent as ReturnType<typeof mock>)
			.mock.calls[0] as [unknown, string];
		expect(input).toEqual({ kind: "tool", slug: "fernwright", network: "x" });
		// The visitor's address only reaches the counter as a one way hash.
		expect(identity).toMatch(SHA256_HEX);
		expect(identity).not.toContain("203.0.113.9");
	});

	it("answers 404 for a listing that does not exist", async () => {
		const { app } = setup();
		const res = await post(app, { kind: "tool", slug: "nope", network: "x" });
		expect(res.status).toBe(404);
	});

	it("refuses unknown networks, kinds, extra fields and odd slugs before counting", async () => {
		const { app, deps } = setup();
		const bodies = [
			{ kind: "tool", slug: "fernwright", network: "myspace" },
			{ kind: "news", slug: "fernwright", network: "x" },
			{ kind: "tool", slug: "../etc", network: "x" },
			{ kind: "tool", slug: "fernwright", network: "x", email: "a@b.test" },
		];
		for (const body of bodies) {
			expect((await post(app, body)).status).toBe(400);
		}
		expect(deps.recordShareEvent).not.toHaveBeenCalled();
	});

	it("answers 429 when the visitor or the day is over budget", async () => {
		const { app } = setup({
			recordShareEvent: mock(() =>
				Promise.reject(new PublicWriteLimitError("Too many requests"))
			),
		});
		const res = await post(app, {
			kind: "tool",
			slug: "fernwright",
			network: "copy",
		});
		expect(res.status).toBe(429);
	});
});

describe("GET /share-card/:kind/:slug", () => {
	it("returns the public card with a shared cache header", async () => {
		const { app } = setup();
		const res = await app.request("/share-card/tool/fernwright");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toContain("public");
		expect(await res.json()).toEqual(CARD);
	});

	it("answers 404 for an unknown kind or slug without a lookup", async () => {
		const { app, deps } = setup();
		expect((await app.request("/share-card/news/fernwright")).status).toBe(404);
		expect((await app.request("/share-card/tool/%2E%2E")).status).toBe(404);
		expect(deps.findShareCard).not.toHaveBeenCalled();
		expect((await app.request("/share-card/tool/missing")).status).toBe(404);
	});
});

describe("GET /share-counts/publisher/:slug", () => {
	it("needs a signed in member of the publisher's organization", async () => {
		expect(
			(await setup().app.request("/share-counts/publisher/acme")).status
		).toBe(401);
		expect(
			(
				await setup({}, { id: "stranger" }).app.request(
					"/share-counts/publisher/acme"
				)
			).status
		).toBe(403);
		expect(
			(
				await setup({}, { id: "member" }).app.request(
					"/share-counts/publisher/unclaimed"
				)
			).status
		).toBe(403);
	});

	it("gives a member the counts, never cached by a shared cache", async () => {
		const { app, deps } = setup({}, { id: "member" });
		const res = await app.request("/share-counts/publisher/acme");
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("private, no-store");
		expect((await res.json()).total).toBe(5);
		expect(deps.publisherShareCounts).toHaveBeenCalledWith("b1");
	});
});
