import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Doc } from "@updatenight/db/testing/memory-mongo";
import { memoryModel } from "../../../test-fixtures/memory-model.ts";

// The alerts about a digest that went out: everybody hears of it once, also
// when the server stops halfway or the database is away for a moment.
const SENT_AT = new Date("2026-06-01T12:00:00.000Z");
const NEXT_LOOK_MS = 5 * 60 * 1000;

const issues: Doc[] = [];
let members: string[] = [];
let membersUnreadable = false;
/** The delivery to this member never ends, as when the server stops there. */
let stopsAt: string | null = null;
let told: string[] = [];
let now = SENT_AT;

mock.module("@updatenight/db", () => ({
	NewsletterIssue: memoryModel(issues),
}));
mock.module("../../routes/community-visibility.ts", () => ({
	publicProfileOf: () => Promise.resolve(null),
}));
mock.module("./config.ts", () => ({
	alertsOn: () => true,
	availableAlertTypes: () => ["digest"],
}));
mock.module("./email.ts", () => ({
	mailFollow: () => Promise.resolve(),
	mailReply: () => Promise.resolve(),
	mailsAlerts: () => false,
}));
mock.module("./store.ts", () => ({
	membersWithAlerts: () =>
		membersUnreadable
			? Promise.reject(new Error("database away"))
			: Promise.resolve([...members]),
}));
mock.module("./deliver.ts", () => ({
	deliverAlert: (userId: string) => {
		if (userId === stopsAt) {
			return new Promise(() => undefined);
		}
		told.push(userId);
		return Promise.resolve({ push: 1, telegram: false });
	},
	outcomeOf: () => "sent",
}));

const { alertNewDigests } = await import("./events.ts");

const clock = () => now;
const names = (count: number) =>
	Array.from({ length: count }, (_, i) => `m${String(i).padStart(4, "0")}`);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
	issues.splice(0, issues.length, {
		_id: "issue-1",
		content: { subject: "This week" },
		kind: "weekly",
		sentAt: SENT_AT,
		slug: "weekly-2026-05-30",
		status: "sent",
	});
	members = names(45);
	membersUnreadable = false;
	stopsAt = null;
	told = [];
	now = SENT_AT;
});

describe("the alerts about a new digest", () => {
	it("reach every member once, however many there are", async () => {
		members = names(2045).reverse();
		expect(await alertNewDigests(clock)).toBe(1);
		expect(told).toEqual(names(2045));
		expect(await alertNewDigests(clock)).toBe(0);
		expect(told).toHaveLength(2045);
		expect(issues[0]?.alertsSentAt).toEqual(SENT_AT);
		expect(issues[0]?.alertsLockUntil).toBeUndefined();
	});

	it("go out on the next look when the members could not be read", async () => {
		membersUnreadable = true;
		await expect(alertNewDigests(clock)).rejects.toThrow("database away");
		membersUnreadable = false;
		now = new Date(SENT_AT.getTime() + NEXT_LOOK_MS);
		expect(await alertNewDigests(clock)).toBe(1);
		expect(told).toEqual(names(45));
	});

	it("go on after a restart where they stopped, telling nobody twice", async () => {
		stopsAt = "m0025";
		// Never settles: this server stopped in its second batch.
		alertNewDigests(clock).catch(() => undefined);
		await settle();
		stopsAt = null;
		// Another server leaves the issue alone while the lock holds.
		expect(await alertNewDigests(clock)).toBe(0);
		now = new Date(SENT_AT.getTime() + NEXT_LOOK_MS);
		expect(await alertNewDigests(clock)).toBe(1);
		expect(told).toEqual(names(45).filter((name) => name !== "m0025"));
	});

	it("go on at once in the next server when this one stops", async () => {
		// The stop comes while the first batch goes out.
		expect(await alertNewDigests(clock, () => told.length > 0)).toBe(1);
		const first = told.length;
		expect(first).toBeGreaterThan(0);
		expect(first).toBeLessThan(45);
		expect(issues[0]?.alertsSentAt).toBeUndefined();
		// No wait for the lock: the clock did not move.
		expect(await alertNewDigests(clock)).toBe(1);
		expect(told).toEqual(names(45));
	});

	it("go out once when two servers look at the same time", async () => {
		await Promise.all([alertNewDigests(clock), alertNewDigests(clock)]);
		expect(told).toEqual(names(45));
	});
});
