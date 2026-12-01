import { describe, expect, test } from "bun:test";
import { fakeFetch } from "../../src/testing/fake-fetch";
import { entryFacts, ogLogoHosts } from "./og-facts";
import { loadOgLogo, OG_LOGO_HOSTS } from "./og-logo";

const fetchStub = fakeFetch();

// The URLs fetched since the last answerLogo call.
const requestedUrls = () => fetchStub.calls.map((call) => call.url);

// Answers every logo request with one image (a 3 byte PNG unless told
// otherwise), served from `url` when given, else from the requested URL.
function answerLogo(logo: {
	body?: string;
	type?: string;
	url?: string;
	status?: number;
}) {
	fetchStub.answer((requestUrl) => {
		const res = new Response(logo.body ?? String.fromCharCode(1, 2, 3), {
			status: logo.status ?? 200,
			headers: { "content-type": logo.type ?? "image/png" },
		});
		Object.defineProperty(res, "url", { value: logo.url ?? requestUrl });
		return res;
	});
}

describe("entryFacts", () => {
	test("states the pricing the entry has and nothing it does not", () => {
		expect(entryFacts({ pricing: "open-source" })).toEqual(["Open source"]);
		expect(entryFacts({ pricing: "unknown" })).toEqual([]);
		expect(entryFacts({})).toEqual([]);
	});
});

describe("ogLogoHosts", () => {
	test("adds the app's own https image host, ignores anything else", () => {
		expect(ogLogoHosts("https://images.example/bucket")).toEqual([
			...OG_LOGO_HOSTS,
			"images.example",
		]);
		expect(ogLogoHosts("http://images.example")).toEqual([...OG_LOGO_HOSTS]);
		expect(ogLogoHosts("not a url")).toEqual([...OG_LOGO_HOSTS]);
		expect(ogLogoHosts(undefined)).toEqual([...OG_LOGO_HOSTS]);
	});
});

describe("loadOgLogo", () => {
	test("fetches an allowed https logo and returns a data URI", async () => {
		answerLogo({ type: "image/png" });
		const uri = await loadOgLogo("https://github.com/acme.png");
		expect(uri).toBe("data:image/png;base64,AQID");
		expect(requestedUrls()).toEqual(["https://github.com/acme.png"]);
	});

	test("never requests a host outside the list, plain http or a bad address", async () => {
		answerLogo({});
		expect(await loadOgLogo("https://169.254.169.254/latest")).toBeUndefined();
		expect(await loadOgLogo("http://github.com/acme.png")).toBeUndefined();
		expect(await loadOgLogo("javascript:alert(1)")).toBeUndefined();
		expect(await loadOgLogo(undefined)).toBeUndefined();
		expect(requestedUrls()).toEqual([]);
	});

	test("drops a logo that was redirected off the allowed hosts", async () => {
		answerLogo({ url: "https://evil.example/x.png" });
		expect(await loadOgLogo("https://github.com/acme.png")).toBeUndefined();
	});

	test("drops anything that is not a small raster image", async () => {
		answerLogo({ type: "image/svg+xml" });
		expect(await loadOgLogo("https://github.com/a.svg")).toBeUndefined();
		answerLogo({ type: "text/html" });
		expect(await loadOgLogo("https://github.com/a")).toBeUndefined();
		answerLogo({ body: "x".repeat(400_001) });
		expect(await loadOgLogo("https://github.com/big.png")).toBeUndefined();
		answerLogo({ status: 404 });
		expect(await loadOgLogo("https://github.com/gone.png")).toBeUndefined();
	});
});
