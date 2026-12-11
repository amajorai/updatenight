import { describe, expect, test } from "bun:test";
import { fakeFetch } from "../testing/fake-fetch";
import { publicApiUrl, publicFetch } from "./public-api";

const { answer, calls } = fakeFetch();

function setServerUrl(value: string | undefined) {
	if (value === undefined) {
		Reflect.deleteProperty(process.env, "NEXT_PUBLIC_SERVER_URL");
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = value;
	}
}

describe("publicFetch", () => {
	test("asks the API host and returns the JSON", async () => {
		answer(() => Response.json({ items: [1] }));
		setServerUrl("https://api.example.test");

		expect(
			await publicFetch("/api/sitemap.json?part=index", { revalidate: 60 })
		).toEqual({ items: [1] });
		expect(calls.map((call) => call.url)).toEqual([
			"https://api.example.test/api/sitemap.json?part=index",
		]);
	});

	// Next.js keys every unparsable address the same and keeps that key locked
	// after the failure, so a build hung on the second such request.
	for (const value of [undefined, "", "  ", "undefined", "api.example.test"]) {
		test(`never calls fetch without an absolute API address (${JSON.stringify(value)})`, async () => {
			answer(() => Response.json({}));
			setServerUrl(value);

			const results = await Promise.allSettled([
				publicFetch("/api/sitemap.json?part=index", { revalidate: 60 }),
				publicFetch("/api/landings/sitemap", { revalidate: 60 }),
			]);
			expect(results.map((result) => result.status)).toEqual([
				"rejected",
				"rejected",
			]);
			expect(calls).toEqual([]);
		});
	}
});

describe("publicApiUrl", () => {
	test("joins the trimmed API host and the path", () => {
		setServerUrl(" https://api.example.test ");
		expect(publicApiUrl("/api/x")).toBe("https://api.example.test/api/x");
	});
});
