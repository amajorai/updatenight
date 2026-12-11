import { afterEach, describe, expect, test } from "bun:test";
import { resolveBrandLogo } from "./extract-brand";

const realFetch = globalThis.fetch;

/** Answers each URL with the given status and content type. */
function serve(answers: Record<string, [number, string]>) {
	globalThis.fetch = ((input: string | URL | Request) => {
		const url = typeof input === "string" ? input : input.toString();
		const [status, type] = answers[url] ?? [404, "text/html"];
		return Promise.resolve(
			new Response(null, { status, headers: { "content-type": type } })
		);
	}) as typeof fetch;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("resolveBrandLogo", () => {
	test("uses the GitHub owner's avatar when it is an image", async () => {
		serve({ "https://github.com/acme.png": [200, "image/png"] });
		expect(
			await resolveBrandLogo("https://acme.com", "https://github.com/acme/tool")
		).toBe("https://github.com/acme.png");
	});

	test("skips a GitHub owner that no longer exists", async () => {
		serve({ "https://acme.com/apple-touch-icon.png": [200, "image/png"] });
		expect(
			await resolveBrandLogo("https://acme.com", "https://github.com/gone/tool")
		).toBe("https://acme.com/apple-touch-icon.png");
	});

	test("skips a favicon URL that answers with an HTML page", async () => {
		serve({
			"https://www.example.com/favicon.ico": [200, "text/html; charset=utf-8"],
			"https://www.example.com/apple-touch-icon.png": [200, "image/png"],
		});
		expect(await resolveBrandLogo("https://www.example.com/about")).toBe(
			"https://www.example.com/apple-touch-icon.png"
		);
	});

	test("returns nothing when no candidate is an image", async () => {
		serve({});
		expect(await resolveBrandLogo("https://acme.com")).toBeUndefined();
	});
});
