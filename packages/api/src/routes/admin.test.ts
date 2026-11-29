import { describe, expect, it } from "bun:test";

// A test database on the test port, never the dev database on 27017.
process.env.DATABASE_URL = "mongodb://127.0.0.1:27018/updatenight-admin-tests";
process.env.BETTER_AUTH_SECRET ??=
	"admin-route-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL ??= "http://localhost:3000";

const { admin } = await import("./admin.ts");

describe("admin event route boundaries", () => {
	it("requires an admin role to list events", async () => {
		const response = await admin.request("/events");

		expect(response.status).toBe(401);
	});

	it("checks admin authorization before validating event creation", async () => {
		const response = await admin.request("/events", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{}",
		});

		expect(response.status).toBe(401);
	});

	it("requires an admin role to import component libraries", async () => {
		const response = await admin.request("/scrape/component-library", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				componentsUrl: "https://ui.shadcn.com/docs/components",
				name: "shadcn/ui",
			}),
		});

		expect(response.status).toBe(401);
	});
});
