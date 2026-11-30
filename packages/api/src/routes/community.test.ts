import { describe, expect, it } from "bun:test";

// A test database on the test port, never the dev database on 27017.
process.env.DATABASE_URL =
	"mongodb://127.0.0.1:27018/updatenight-community-tests";
process.env.BETTER_AUTH_SECRET ??=
	"community-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

const { community } = await import("./community.ts");

describe("community route boundaries", () => {
	it("requires authentication before creating public data", async () => {
		const response = await community.request("/projects", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});

		expect(response.status).toBe(401);
	});

	it("rejects feed page sizes above the API limit", async () => {
		const response = await community.request("/feed?limit=31");

		expect(response.status).toBe(400);
	});

	it("requires authentication before event registration", async () => {
		const response = await community.request(
			"/events/66db00000000000000000000/join",
			{ method: "POST" }
		);

		expect(response.status).toBe(401);
	});
});
