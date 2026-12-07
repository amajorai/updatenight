import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
	applyUpdate,
	type Doc,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import { signedInGuards } from "../../test-fixtures/test-app.ts";
import type { AppEnv } from "../types.ts";

// POST /api/profile/welcome-closed: the signed-in account remembers that it
// closed the welcome banner of the home feed. The user collection is a plain
// array here, filtered and updated the way MongoDB does.

class PublicWriteLimitError extends Error {}

const ADA = { id: "user-ada", email: "ada@example.test" };
const GRACE = { id: "user-grace", email: "grace@example.test" };

let currentUser: AppEnv["Variables"]["user"] = ADA;
let users: Doc[] = [];
let overBudget = false;

const admitWelcomeClose = mock((userId: string) => {
	if (!userId) {
		return Promise.reject(new Error("Authentication required"));
	}
	if (overBudget) {
		return Promise.reject(new PublicWriteLimitError("Too many requests"));
	}
	return Promise.resolve();
});
const updateOne = mock((filter: Doc, update: Doc) => {
	const row = users.find((user) => matchesFilter(user, filter));
	if (row) {
		applyUpdate(row, update);
	}
	const count = row ? 1 : 0;
	return Promise.resolve({ matchedCount: count, modifiedCount: count });
});

mock.module("../middleware/guards.ts", () => signedInGuards(() => currentUser));
mock.module("../lib/public-writes.ts", () => ({
	admitWelcomeClose,
	PublicWriteLimitError,
}));
mock.module("@updatenight/db", () => ({ User: { updateOne } }));
const { profile } = await import("./profile.ts");

function close(body?: unknown) {
	return profile.request("/welcome-closed", {
		method: "POST",
		...(body === undefined
			? {}
			: {
					body: JSON.stringify(body),
					headers: { "Content-Type": "application/json" },
				}),
	});
}

function closedAt(id: string): unknown {
	return users.find((user) => user._id === id)?.welcomeClosedAt;
}

beforeEach(() => {
	currentUser = ADA;
	overBudget = false;
	users = [
		{ _id: ADA.id, email: ADA.email },
		{ _id: GRACE.id, email: GRACE.email },
	];
});

afterEach(() => {
	mock.clearAllMocks();
});

describe("closing the welcome banner for the account", () => {
	it("marks only the signed-in account as closed", async () => {
		const response = await close();

		expect(response.status).toBe(204);
		expect(closedAt(ADA.id)).toBeInstanceOf(Date);
		expect(closedAt(GRACE.id)).toBeUndefined();
		expect(admitWelcomeClose).toHaveBeenCalledWith(ADA.id);
	});

	it("never takes the account from the body", async () => {
		const response = await close({
			_id: GRACE.id,
			id: GRACE.id,
			userId: GRACE.id,
		});

		expect(response.status).toBe(204);
		expect(closedAt(GRACE.id)).toBeUndefined();
		expect(closedAt(ADA.id)).toBeInstanceOf(Date);
		for (const [filter] of updateOne.mock.calls) {
			expect(filter._id).toBe(ADA.id);
		}
	});

	it("refuses a visitor who is not signed in and writes nothing", async () => {
		currentUser = null;

		const response = await close();

		expect(response.status).toBe(401);
		expect(updateOne).not.toHaveBeenCalled();
		expect(admitWelcomeClose).not.toHaveBeenCalled();
		expect(closedAt(ADA.id)).toBeUndefined();
		expect(closedAt(GRACE.id)).toBeUndefined();
	});

	it("keeps the first close when it is called again", async () => {
		await close();
		const first = closedAt(ADA.id) as Date;
		await new Promise((resolve) => setTimeout(resolve, 5));

		const again = await close();

		expect(again.status).toBe(204);
		expect(closedAt(ADA.id)).toBe(first);
		expect((closedAt(ADA.id) as Date).getTime()).toBe(first.getTime());
	});

	it("answers 429 and writes nothing when the account is over its budget", async () => {
		overBudget = true;

		const response = await close();

		expect(response.status).toBe(429);
		expect(await response.json()).toEqual({ error: "Too many requests" });
		expect(updateOne).not.toHaveBeenCalled();
		expect(closedAt(ADA.id)).toBeUndefined();
	});
});
