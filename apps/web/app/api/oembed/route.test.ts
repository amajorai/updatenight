import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { SITE_URL } from "@/src/lib/site";
import { GET } from "./route";

const SERVER = "http://api.test";
const LISTING = new URL("/tools/fernwright", SITE_URL).href;

const realFetch = globalThis.fetch;
const realServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;
const apiCalls: string[] = [];

beforeEach(() => {
	apiCalls.length = 0;
	process.env.NEXT_PUBLIC_SERVER_URL = SERVER;
	globalThis.fetch = mock((url: string | URL | Request) => {
		apiCalls.push(String(url));
		if (String(url).endsWith("/api/share-card/tool/fernwright")) {
			return Promise.resolve(
				Response.json({
					kind: "tool",
					name: "Fernwright",
					slug: "fernwright",
					tagline: "A test tool",
				})
			);
		}
		return Promise.resolve(new Response(null, { status: 404 }));
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	process.env.NEXT_PUBLIC_SERVER_URL = realServerUrl;
});

function oembed(query: Record<string, string>) {
	const url = new URL("/api/oembed", SITE_URL);
	for (const [key, value] of Object.entries(query)) {
		url.searchParams.set(key, value);
	}
	return GET(new Request(url));
}

describe("GET /api/oembed", () => {
	it("answers format=xml with an XML oEmbed document", async () => {
		const response = await oembed({ url: LISTING, format: "xml" });
		const body = await response.text();

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe(
			"text/xml; charset=utf-8"
		);
		expect(body).toStartWith('<?xml version="1.0" encoding="utf-8"');
		expect(body).toContain("<oembed><version>1.0</version><type>rich</type>");
		expect(body).toContain("<title>Fernwright</title>");
		expect(body).toContain("<width>400</width><height>168</height>");
		expect(body).toContain("&lt;iframe src=&quot;");
	});

	it("answers format=XML in XML too", async () => {
		const response = await oembed({ url: LISTING, format: "XML" });

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe(
			"text/xml; charset=utf-8"
		);
	});

	it("answers format=json, and no format, with JSON", async () => {
		for (const query of [{ url: LISTING, format: "json" }, { url: LISTING }]) {
			const response = await oembed(query);
			const body = (await response.json()) as Record<string, unknown>;

			expect(response.status).toBe(200);
			expect(response.headers.get("content-type")).toContain(
				"application/json"
			);
			expect(body.version).toBe("1.0");
			expect(body.type).toBe("rich");
			expect(body.title).toBe("Fernwright");
			expect(String(body.html)).toStartWith("<iframe src=");
		}
	});

	it("is 501 for a format it cannot answer, without asking the API", async () => {
		const response = await oembed({ url: LISTING, format: "yaml" });

		expect(response.status).toBe(501);
		expect(apiCalls).toEqual([]);
	});

	it("is 404 in XML for an address that is not a listing", async () => {
		const response = await oembed({
			url: "https://elsewhere.example/tools/fernwright",
			format: "xml",
		});

		expect(response.status).toBe(404);
		expect(response.headers.get("content-type")).toBe(
			"text/xml; charset=utf-8"
		);
		expect(await response.text()).toContain("<error>");
		expect(apiCalls).toEqual([]);
	});

	it("is 404 for a listing the API does not have", async () => {
		const response = await oembed({
			url: new URL("/tools/missing", SITE_URL).href,
			format: "xml",
		});

		expect(response.status).toBe(404);
	});

	it("is 400 without a url", async () => {
		const response = await oembed({ format: "xml" });

		expect(response.status).toBe(400);
	});
});
