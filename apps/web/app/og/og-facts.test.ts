import { afterEach, describe, expect, test } from "bun:test";
import { entryFacts, ogLogoHosts } from "./og-facts";
import { loadOgLogo, OG_LOGO_HOSTS } from "./og-logo";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function fakeFetch(answer: {
	body?: string;
	type?: string;
	url?: string;
	status?: number;
}) {
	const calls: string[] = [];
	globalThis.fetch = ((input: string | URL | Request) => {
		calls.push(String(input instanceof Request ? input.url : input));
		const res = new Response(answer.body ?? String.fromCharCode(1, 2, 3), {
			status: answer.status ?? 200,
			headers: { "content-type": answer.type ?? "image/png" },
		});
		Object.defineProperty(res, "url", {
			value: answer.url ?? String(input),
		});
		return Promise.resolve(res);
	}) as typeof fetch;
	return calls;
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
		const calls = fakeFetch({ type: "image/png" });
		const uri = await loadOgLogo("https://github.com/acme.png");
		expect(uri).toBe("data:image/png;base64,AQID");
		expect(calls).toEqual(["https://github.com/acme.png"]);
	});

	test("never requests a host outside the list, plain http or a bad address", async () => {
		const calls = fakeFetch({});
		expect(await loadOgLogo("https://169.254.169.254/latest")).toBeUndefined();
		expect(await loadOgLogo("http://github.com/acme.png")).toBeUndefined();
		expect(await loadOgLogo("javascript:alert(1)")).toBeUndefined();
		expect(await loadOgLogo(undefined)).toBeUndefined();
		expect(calls).toEqual([]);
	});

	test("drops a logo that was redirected off the allowed hosts", async () => {
		fakeFetch({ url: "https://evil.example/x.png" });
		expect(await loadOgLogo("https://github.com/acme.png")).toBeUndefined();
	});

	test("drops anything that is not a small raster image", async () => {
		fakeFetch({ type: "image/svg+xml" });
		expect(await loadOgLogo("https://github.com/a.svg")).toBeUndefined();
		fakeFetch({ type: "text/html" });
		expect(await loadOgLogo("https://github.com/a")).toBeUndefined();
		fakeFetch({ body: "x".repeat(400_001) });
		expect(await loadOgLogo("https://github.com/big.png")).toBeUndefined();
		fakeFetch({ status: 404 });
		expect(await loadOgLogo("https://github.com/gone.png")).toBeUndefined();
	});
});
