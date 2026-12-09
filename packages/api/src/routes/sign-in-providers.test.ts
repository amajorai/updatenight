import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { savedEnv } from "@updatenight/config/testing/saved-env";
import { signInProviders } from "./sign-in-providers.ts";

const KEYS = [
	"GITHUB_CLIENT_ID",
	"GITHUB_CLIENT_SECRET",
	"GOOGLE_CLIENT_ID",
	"GOOGLE_CLIENT_SECRET",
] as const;
const original = savedEnv(...KEYS);

beforeEach(() => {
	for (const key of KEYS) {
		delete process.env[key];
	}
});

afterAll(original.restore);

async function providers(): Promise<unknown> {
	const response = await signInProviders.request("/");
	expect(response.status).toBe(200);
	return await response.json();
}

describe("GET /sign-in-providers", () => {
	it("lists no provider when none is set up", async () => {
		expect(await providers()).toEqual({ providers: [] });
	});

	it("lists GitHub only when both its id and secret are set", async () => {
		process.env.GITHUB_CLIENT_ID = "github-client-id";
		expect(await providers()).toEqual({ providers: [] });

		process.env.GITHUB_CLIENT_SECRET = "github-client-secret";
		expect(await providers()).toEqual({ providers: ["github"] });
	});

	it("is public, cacheable and never sends a client id or secret", async () => {
		process.env.GITHUB_CLIENT_ID = "github-client-id";
		process.env.GITHUB_CLIENT_SECRET = "github-client-secret";
		const response = await signInProviders.request("/", {
			headers: { Origin: "https://somewhere-else.example" },
		});
		const text = await response.text();

		expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
		expect(response.headers.get("Set-Cookie")).toBeNull();
		for (const leak of ["github-client-id", "github-client-secret", "CLIENT"]) {
			expect(text).not.toContain(leak);
		}
	});
});
