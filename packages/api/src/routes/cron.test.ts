import { afterAll, beforeAll, describe, expect, it } from "bun:test";

const originalNodeEnv = process.env.NODE_ENV;
const originalCronSecret = process.env.CRON_SECRET;

beforeAll(() => {
	process.env.NODE_ENV = "production";
	delete process.env.CRON_SECRET;
});

afterAll(() => {
	if (originalNodeEnv === undefined) {
		delete process.env.NODE_ENV;
	} else {
		process.env.NODE_ENV = originalNodeEnv;
	}

	if (originalCronSecret === undefined) {
		delete process.env.CRON_SECRET;
	} else {
		process.env.CRON_SECRET = originalCronSecret;
	}
});

const { cron } = await import("./cron.ts");

describe("cron route access", () => {
	it("fails closed when the production secret and request header are both missing", async () => {
		const response = await cron.request("/unconfigured-route", {
			method: "POST",
		});

		expect(response.status).toBe(401);
	});
});
