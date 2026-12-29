import { describe, expect, it } from "bun:test";
import { recordShare } from "@/src/lib/share/record-share";
import { trackContentView, trackView } from "@/src/lib/track-view";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { POST as countShare } from "../count-share/route";
import { POST as countOpen } from "./route";

const API = "https://api.test";
const ID = "0123456789abcdef01234567";
const ENTRY = { kind: "skill", slug: "x" };
const api = fakeFetch({ serverUrl: API });

function done(): Response {
	return new Response(null, { status: 204 });
}

function posted(body: unknown, headers: Record<string, string> = {}): Request {
	return new Request("https://site.test/count", {
		body: typeof body === "string" ? body : JSON.stringify(body),
		headers: { "content-type": "application/json", ...headers },
		method: "POST",
	});
}

function calledUrls(): string[] {
	return api.calls.map((call) => call.url);
}

function sentHeaders(): Headers {
	return new Headers(api.calls[0]?.init?.headers);
}

describe("what the browser sends", () => {
	it("reports each open once, to an address that never changes", async () => {
		api.answer(done);
		await trackView("tool", "pixel-editor");
		await trackContentView("news", ID);
		expect(calledUrls()).toEqual(["/count-open", "/count-open"]);
		const bodies = api.calls.map((call) => JSON.parse(String(call.init?.body)));
		expect(bodies).toEqual([
			{ kind: "tool", slug: "pixel-editor" },
			{ id: ID, kind: "news" },
		]);
	});

	it("reports a share the same way, and only a known one", async () => {
		api.answer(done);
		await recordShare({ kind: "tool", network: "copy", slug: "pixel-editor" });
		await recordShare({ kind: "tool", network: "copy", slug: "../x" });
		expect(calledUrls()).toEqual(["/count-share"]);
	});
});

describe("POST /count-open", () => {
	it("counts each kind of page at its own API address, once", async () => {
		for (const [opened, path] of [
			[{ kind: "tool", slug: "a/b" }, "/api/entries/tool/a%2Fb/view"],
			[{ id: ID, kind: "post" }, `/api/community/posts/${ID}/view`],
			[{ id: ID, kind: "news" }, `/api/news/${ID}/view`],
			[
				{ handle: "ada-l", id: ID, kind: "post-profile" },
				`/api/post-insights/${ID}/profile-visit?handle=ada-l`,
			],
		] as const) {
			api.answer(done);
			const response = await countOpen(posted(opened));
			expect(response.status).toBe(204);
			expect(calledUrls()).toEqual([`${API}${path}`]);
			expect(api.calls[0]?.init?.method).toBe("POST");
		}
	});

	it("passes on the visitor's address, session and origin", async () => {
		api.answer(done);
		await countOpen(
			posted(ENTRY, {
				cookie: "session=abc",
				origin: "https://site.test",
				"user-agent": "Mozilla/5.0 Firefox/145.0",
				"x-forwarded-for": "203.0.113.7, 192.0.2.1",
				"x-real-ip": "192.0.2.1",
			})
		);
		expect(sentHeaders().get("x-forwarded-for")).toBe("203.0.113.7, 192.0.2.1");
		expect(sentHeaders().get("cookie")).toBe("session=abc");
		// The API leaves out bots by it.
		expect(sentHeaders().get("user-agent")).toBe("Mozilla/5.0 Firefox/145.0");
		expect(sentHeaders().get("origin")).toBe("https://site.test");
	});

	it("falls back to the address the proxy names", async () => {
		api.answer(done);
		await countOpen(posted(ENTRY, { "x-real-ip": "203.0.113.7" }));
		expect(sentHeaders().get("x-forwarded-for")).toBe("203.0.113.7");
	});

	it("sends nothing on for an input that names no page", async () => {
		api.answer(done);
		for (const body of [
			"not json",
			null,
			{},
			{ kind: "tool" },
			{ kind: "tool", slug: ".." },
			{ kind: "../admin", slug: "x" },
			{ id: "1", kind: "news" },
			{ id: ID, kind: "tool" },
			{ id: ID, kind: "post-profile" },
			{ handle: "ada&x=1", id: ID, kind: "post-profile" },
		]) {
			const response = await countOpen(posted(body));
			expect(response.status).toBe(400);
		}
		expect(api.calls).toEqual([]);
	});

	it("takes only JSON, so another site cannot send counts", async () => {
		api.answer(done);
		const response = await countOpen(
			posted(ENTRY, { "content-type": "text/plain" })
		);
		expect(response.status).toBe(400);
		expect(api.calls).toEqual([]);
	});

	it("answers as usual when the API is down", async () => {
		api.answer(() => {
			throw new Error("connection refused");
		});
		const response = await countOpen(posted(ENTRY));
		expect(response.status).toBe(204);
	});
});

describe("POST /count-share", () => {
	it("passes on the share and nothing else", async () => {
		api.answer(done);
		const share = { kind: "tool", network: "copy", slug: "pixel-editor" };
		await countShare(posted({ ...share, extra: "x" }));
		expect(calledUrls()).toEqual([`${API}/api/share-events`]);
		expect(JSON.parse(String(api.calls[0]?.init?.body))).toEqual(share);
		expect(sentHeaders().get("content-type")).toBe("application/json");
	});

	it("drops an unknown network", async () => {
		api.answer(done);
		const response = await countShare(
			posted({ kind: "tool", network: "fax", slug: "x" })
		);
		expect(response.status).toBe(400);
		expect(api.calls).toEqual([]);
	});
});
