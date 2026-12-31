import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { handlePageLookup } from "./page-lookup";

// The check behind the "On Update Night" card, with stand-ins for the browser
// and the directory.

const world = globalThis as unknown as { browser?: unknown };
const originalBrowser = world.browser;
const originalFetch = globalThis.fetch;
const entry = { _id: "entry-1", kind: "tool", slug: "pixel", name: "Pixel", homepageUrl: "https://pixel.example.com" };
const sender = { frameId: 0, tab: { id: 7 } } as unknown as Parameters<typeof handlePageLookup>[1];

let asked = 0;
let reply: () => Response;

beforeEach(() => {
	asked = 0;
	world.browser = {
		action: {
			setBadgeBackgroundColor: async () => undefined,
			setBadgeText: async () => undefined,
			setTitle: async () => undefined,
		},
		storage: { local: { get: async () => ({}) } },
	};
	globalThis.fetch = Object.assign(
		async () => {
			asked += 1;
			return reply();
		},
		{ preconnect: () => undefined }
	);
});

afterAll(() => {
	world.browser = originalBrowser;
	globalThis.fetch = originalFetch;
});

const listed = () => new Response(JSON.stringify({ items: [entry] }));

describe("is this page in the directory", () => {
	it("asks again after a check that got no answer", async () => {
		const visit = { url: "https://pixel.example.com" };
		reply = () => {
			throw new TypeError("Failed to fetch");
		};
		expect(await handlePageLookup(visit, sender)).toEqual({ entry: null });
		reply = () => new Response("{}", { status: 503 });
		expect(await handlePageLookup(visit, sender)).toEqual({ entry: null });
		reply = listed;
		expect(await handlePageLookup(visit, sender)).toEqual({ entry, dismissed: false });
		expect(asked).toBe(3);
	});

	it("remembers a real answer, also that the page is not listed", async () => {
		const visit = { url: "https://unlisted.example.com" };
		reply = () => new Response(JSON.stringify({ items: [] }));
		await handlePageLookup(visit, sender);
		reply = listed;
		expect(await handlePageLookup(visit, sender)).toEqual({ entry: null });
		expect(asked).toBe(1);
	});
});
