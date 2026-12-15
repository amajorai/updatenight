import { describe, expect, it } from "bun:test";
import { createTregClient, TregApiError, tregBaseUrl } from "./client.ts";

interface Seen {
	body: string | null;
	headers: Headers;
	method: string;
	url: string;
}

function fakeFetch(answer: (seen: Seen) => Response | Promise<Response>): {
	fetch: typeof fetch;
	seen: Seen[];
} {
	const seen: Seen[] = [];
	const impl = (input: RequestInfo | URL, init?: RequestInit) => {
		const entry: Seen = {
			url: String(input),
			method: init?.method ?? "GET",
			headers: new Headers(init?.headers),
			body: typeof init?.body === "string" ? init.body : null,
		};
		seen.push(entry);
		return Promise.resolve(answer(entry));
	};
	return { fetch: impl as typeof fetch, seen };
}

const json = (
	body: unknown,
	status = 200,
	headers: Record<string, string> = {}
) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});

describe("Treg base address", () => {
	it("uses treg.to unless an https address is set", () => {
		expect(tregBaseUrl(undefined)).toBe("https://treg.to");
		expect(tregBaseUrl(" https://treg.example.com/api/ ")).toBe(
			"https://treg.example.com"
		);
		expect(() => tregBaseUrl("http://treg.example.com")).toThrow(TregApiError);
		expect(() => tregBaseUrl("https://user:pw@treg.to")).toThrow(TregApiError);
		expect(() => tregBaseUrl("not a url")).toThrow(TregApiError);
	});
});

describe("Treg client", () => {
	it("starts a sign-in and builds the page to approve it on", async () => {
		const { fetch, seen } = fakeFetch(() =>
			json({ login_id: "abc 1", code: "WXYZ-9876" })
		);
		const started = await createTregClient(undefined, fetch).startCliPairing();
		expect(started).toEqual({
			loginId: "abc 1",
			code: "WXYZ-9876",
			url: "https://treg.to/login?cli=abc%201",
		});
		expect(seen[0]?.url).toBe("https://treg.to/auth/cli/start");
		expect(seen[0]?.method).toBe("POST");
	});

	it("reads the sign-in check", async () => {
		const answers = [
			json({ status: "pending" }),
			json({ token: "tok", email: "a@example.com" }),
			json({ detail: "gone" }, 410),
		];
		const { fetch } = fakeFetch(() => answers.shift() ?? json({}));
		const client = createTregClient(undefined, fetch);
		expect(await client.pollCliPairing("id")).toEqual({ status: "pending" });
		expect(await client.pollCliPairing("id")).toEqual({
			status: "approved",
			token: "tok",
			email: "a@example.com",
		});
		expect(await client.pollCliPairing("id")).toEqual({ status: "expired" });
	});

	it("sends the key and team, and says when Treg refuses the key", async () => {
		const { fetch, seen } = fakeFetch((entry) =>
			entry.url.endsWith("/orgs")
				? json({ detail: "invalid token" }, 401)
				: json([{ id: 3, provider: "x", name: "X", resource_name: "@un" }])
		);
		const client = createTregClient(undefined, fetch);
		const links = await client.listConnections("key-1", "un");
		expect(links).toEqual([
			{
				id: 3,
				provider: "x",
				name: "X",
				status: "active",
				capability: undefined,
				expiresAt: null,
				resourceRef: null,
				resourceName: "@un",
			},
		]);
		expect(seen[0]?.headers.get("X-Treg-Token")).toBe("key-1");
		expect(seen[0]?.headers.get("X-Treg-Org")).toBe("un");
		await expect(client.listOrgs("bad")).rejects.toThrow(
			"Treg did not accept that key."
		);
	});

	it("makes a catalog call with its query, headers, cost and refusal", async () => {
		const { fetch, seen } = fakeFetch(() =>
			json({ detail: "over budget" }, 402, {
				"X-Treg-Cost-Micro": "15000",
				"X-Treg-Error": "1",
			})
		);
		const result = await createTregClient(undefined, fetch).callTool({
			token: "key-1",
			endpointId: "facebook.facebook.page.post.create",
			query: { page_id: "123" },
			body: { message: "hi" },
			headers: { "LinkedIn-Version": "202610" },
			maxCostUsd: 0.5,
		});
		expect(seen[0]?.url).toBe(
			"https://treg.to/call/facebook.facebook.page.post.create?page_id=123"
		);
		expect(seen[0]?.body).toBe(JSON.stringify({ message: "hi" }));
		expect(seen[0]?.headers.get("X-Treg-Route-Max-Cost")).toBe("0.5");
		expect(seen[0]?.headers.get("LinkedIn-Version")).toBe("202610");
		expect(result).toMatchObject({
			ok: false,
			status: 402,
			refused: true,
			costUsd: 0.015,
			data: { detail: "over budget" },
		});
	});

	it("refuses an unknown call name and reports a network failure", async () => {
		const { fetch, seen } = fakeFetch(() => json({}));
		const client = createTregClient(undefined, fetch);
		await expect(
			client.callTool({ token: "k", endpointId: "../orgs" })
		).rejects.toThrow(TregApiError);
		expect(seen).toEqual([]);
		const down = createTregClient(undefined, (() =>
			Promise.reject(
				new Error("socket hang up")
			)) as unknown as typeof globalThis.fetch);
		await expect(down.startEmailLogin("a@example.com")).rejects.toThrow(
			"Could not reach Treg."
		);
	});

	it("only accepts an https page to link an account", async () => {
		const { fetch } = fakeFetch(() =>
			json({ consent_url: "http://evil.example.com", state: "s" })
		);
		await expect(
			createTregClient(undefined, fetch).startOAuthConnection({
				token: "k",
				provider: "x",
			})
		).rejects.toThrow("Treg did not open the sign-in.");
	});
});
