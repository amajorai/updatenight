import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

let creationError: { code?: number } | null = null;
const connectMongo = mock(() => undefined);
const createWaitlistEntry = mock((entry: Record<string, unknown>) => {
	if (creationError) {
		throw creationError;
	}
	return entry;
});

mock.module("@updatenight/db", () => ({
	connectMongo,
	Waitlist: { create: createWaitlistEntry },
}));

const { waitlist } = await import("./waitlist.ts");

beforeEach(() => {
	creationError = null;
	connectMongo.mockClear();
	createWaitlistEntry.mockClear();
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("waitlist signup", () => {
	it("stores a valid email and source", async () => {
		const response = await waitlist.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				email: "person@example.test",
				source: "homepage",
			}),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(connectMongo).toHaveBeenCalledTimes(1);
		expect(createWaitlistEntry).toHaveBeenCalledWith({
			email: "person@example.test",
			source: "homepage",
		});
	});

	it("rejects malformed email addresses before inserting", async () => {
		const response = await waitlist.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "not-an-email" }),
		});

		expect(response.status).toBe(400);
		expect(createWaitlistEntry).not.toHaveBeenCalled();
	});

	it("treats duplicate registrations as successful retries", async () => {
		creationError = { code: 11_000 };
		const response = await waitlist.request("/", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ email: "person@example.test" }),
		});

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
		expect(createWaitlistEntry).toHaveBeenCalledTimes(1);
	});
});
