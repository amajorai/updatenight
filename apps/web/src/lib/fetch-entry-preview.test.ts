import { afterEach, describe, expect, mock, test } from "bun:test";
import { fetchEntryPreview } from "./fetch-entry-preview";

const realFetch = globalThis.fetch;
const previousServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;
let requested: string[] = [];

function answer(respond: (url: string) => Response | Promise<Response>) {
	process.env.NEXT_PUBLIC_SERVER_URL = "https://api.example.test";
	requested = [];
	globalThis.fetch = mock((input: string | URL | Request) => {
		const url = String(input);
		requested.push(url);
		return Promise.resolve().then(() => respond(url));
	}) as unknown as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
	if (previousServerUrl === undefined) {
		delete process.env.NEXT_PUBLIC_SERVER_URL;
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = previousServerUrl;
	}
});

const RAW = {
	_id: "e1",
	kind: "skill",
	slug: "pdf",
	name: "PDF",
	tagline: "Read PDFs",
};

describe("entry preview loader", () => {
	test("reads the entry with encoded segments and fills missing fields with null or empty", async () => {
		answer(() => Response.json(RAW));

		const entry = await fetchEntryPreview("skill", "pdf/../x");

		expect(requested).toEqual([
			"https://api.example.test/api/entries/skill/pdf%2F..%2Fx",
		]);
		expect(entry).toEqual({
			...RAW,
			description: null,
			homepageUrl: null,
			repoUrl: null,
			docsUrl: null,
			installSnippet: null,
			categories: [],
			pricing: null,
			pricingNotes: null,
			discountCode: null,
			discountValue: null,
			screenshots: [],
			ogImage: null,
			body: null,
			brand: null,
		});
	});

	test("uses the embedded brand without a second request", async () => {
		const brand = { _id: "b1", name: "Acme", slug: "acme" };
		answer(() => Response.json({ ...RAW, brand, brandId: "b1" }));

		expect((await fetchEntryPreview("skill", "pdf"))?.brand).toEqual(brand);
		expect(requested).toHaveLength(1);
	});

	test("looks up a brand by id for an older API", async () => {
		answer((url) =>
			url.includes("/api/brands/by-id/")
				? Response.json({ _id: "b/2", name: "Beta", slug: "beta", x: 1 })
				: Response.json({ ...RAW, brandId: "b/2" })
		);

		expect((await fetchEntryPreview("skill", "pdf"))?.brand).toEqual({
			_id: "b/2",
			name: "Beta",
			slug: "beta",
			logo: undefined,
		});
		expect(requested[1]).toBe(
			"https://api.example.test/api/brands/by-id/b%2F2"
		);
	});

	test("a brand lookup that fails or answers an error leaves the brand out", async () => {
		answer((url) =>
			url.includes("/api/brands/")
				? new Response("", { status: 500 })
				: Response.json({ ...RAW, brandId: "b2" })
		);
		expect((await fetchEntryPreview("skill", "pdf"))?.brand).toBeNull();

		answer((url) => {
			if (url.includes("/api/brands/")) {
				throw new TypeError("fetch failed");
			}
			return Response.json({ ...RAW, brandId: "b2" });
		});
		const entry = await fetchEntryPreview("skill", "pdf");
		expect(entry?.brand).toBeNull();
		expect(entry?.name).toBe("PDF");
	});

	test("an entry that is missing, an API error and a network failure all give null", async () => {
		answer(() => new Response("", { status: 404 }));
		expect(await fetchEntryPreview("tool", "gone")).toBeNull();

		answer(() => new Response("", { status: 503 }));
		expect(await fetchEntryPreview("tool", "x")).toBeNull();

		answer(() => {
			throw new TypeError("fetch failed");
		});
		expect(await fetchEntryPreview("tool", "x")).toBeNull();

		answer(() => new Response("not json", { status: 200 }));
		expect(await fetchEntryPreview("tool", "x")).toBeNull();
	});
});
