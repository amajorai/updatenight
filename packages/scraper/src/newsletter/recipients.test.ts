import { describe, expect, it, mock } from "bun:test";
import {
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
} from "@updatenight/config/newsletter";
import {
	dailyIncluded,
	mayReceive,
	queueRecipients,
	RECIPIENT_PAGE_SIZE,
	stillReceives,
} from "./recipients.ts";
import { MemorySendStore, NOW, newId } from "./send-store.fixtures.ts";

// These tests cover the daily digest as it works once a paid plan sells it
// (DAILY_DIGEST_SOLD). Bun runs each test file on its own (--isolate).
mock.module("@updatenight/config/newsletter", () => ({
	NEWSLETTER_PUBLIC_ENV,
	newsletterPublicEnabled,
	DAILY_DIGEST_SOLD: true,
}));

const DAY_MS = 86_400_000;

describe("dailyIncluded", () => {
	it("is true for every paid plan, sold or legacy", () => {
		for (const tier of ["pro", "lifetime", "studio", "team"]) {
			expect(dailyIncluded(tier)).toBe(true);
		}
	});

	it("is false for every plan while no plan sells the daily", () => {
		for (const tier of ["pro", "lifetime", "studio", "team", "free"]) {
			expect(dailyIncluded(tier, false)).toBe(false);
		}
	});

	it("is false for the free plan and anything unknown", () => {
		for (const tier of ["free", "", "enterprise", "PRO", "__proto__"]) {
			expect(dailyIncluded(tier)).toBe(false);
		}
	});
});

describe("mayReceive", () => {
	const active = {
		status: "active" as const,
		weekly: true,
		daily: true,
		userId: "u",
	};

	it("gives the weekly to an active reader with it on", () => {
		expect(mayReceive(active, "weekly", false)).toBe(true);
		expect(mayReceive({ ...active, weekly: false }, "weekly", false)).toBe(
			false
		);
	});

	it("never mails a reader who is not active", () => {
		for (const status of [
			"pending",
			"unsubscribed",
			"bounced",
			"complained",
		] as const) {
			expect(mayReceive({ ...active, status }, "weekly", true)).toBe(false);
			expect(mayReceive({ ...active, status }, "daily", true)).toBe(false);
		}
	});

	it("gives the daily only with an account that has a paid plan", () => {
		expect(mayReceive(active, "daily", true)).toBe(true);
		expect(mayReceive(active, "daily", false)).toBe(false);
		expect(mayReceive({ ...active, userId: null }, "daily", true)).toBe(false);
		expect(mayReceive({ ...active, daily: false }, "daily", true)).toBe(false);
	});
});

function dailySetup() {
	const store = new MemorySendStore();
	const issue = store.addIssue("daily", "sending");
	const proUser = newId();
	const freeUser = newId();
	const endedUser = newId();
	const canceledUser = newId();
	store.plans.set(proUser, { tier: "pro", status: "active" });
	store.plans.set(freeUser, { tier: "free", status: "active" });
	store.plans.set(endedUser, {
		tier: "pro",
		status: "active",
		currentPeriodEnd: new Date(NOW.getTime() - DAY_MS),
	});
	store.plans.set(canceledUser, { tier: "lifetime", status: "canceled" });
	const paid = store.addReader({ daily: true, userId: proUser });
	const free = store.addReader({ daily: true, userId: freeUser });
	const ended = store.addReader({ daily: true, userId: endedUser });
	const canceled = store.addReader({ daily: true, userId: canceledUser });
	const noAccount = store.addReader({ daily: true, userId: null });
	const off = store.addReader({ daily: false, userId: proUser });
	return { store, issue, paid, free, ended, canceled, noAccount, off, proUser };
}

describe("queueRecipients", () => {
	it("queues the daily only for readers whose plan includes it now", async () => {
		const { store, issue, paid } = dailySetup();
		const count = await queueRecipients(store, issue, NOW);
		expect(count).toBe(1);
		expect(store.deliveries.map((row) => row.subscriberId)).toEqual([paid.id]);
	});

	it("queues the weekly for every active reader with it on", async () => {
		const store = new MemorySendStore();
		const issue = store.addIssue("weekly", "sending");
		const on = store.addReader({});
		store.addReader({ weekly: false });
		store.addReader({ status: "pending" });
		store.addReader({ status: "unsubscribed" });
		store.addReader({ status: "bounced" });
		const count = await queueRecipients(store, issue, NOW);
		expect(count).toBe(1);
		expect(store.deliveries[0]?.subscriberId).toBe(on.id);
	});

	it("reads the list page by page and queues nobody twice", async () => {
		const store = new MemorySendStore();
		const issue = store.addIssue("weekly", "sending");
		for (let i = 0; i < RECIPIENT_PAGE_SIZE + 3; i++) {
			store.addReader({});
		}
		expect(await queueRecipients(store, issue, NOW)).toBe(
			RECIPIENT_PAGE_SIZE + 3
		);
		// Queueing again (a run that stopped while it queued) adds nothing.
		expect(await queueRecipients(store, issue, NOW)).toBe(
			RECIPIENT_PAGE_SIZE + 3
		);
		expect(store.deliveries).toHaveLength(RECIPIENT_PAGE_SIZE + 3);
	});
});

describe("stillReceives", () => {
	it("drops a reader whose plan ended after the send started", async () => {
		const { store, paid, proUser } = dailySetup();
		expect(await stillReceives(store, paid.id, "daily", NOW)).not.toBeNull();
		store.plans.set(proUser, { tier: "pro", status: "expired" });
		expect(await stillReceives(store, paid.id, "daily", NOW)).toBeNull();
	});

	it("drops a reader who left, and one that is gone", async () => {
		const store = new MemorySendStore();
		const reader = store.addReader({});
		expect(await stillReceives(store, reader.id, "weekly", NOW)).not.toBeNull();
		reader.status = "complained";
		expect(await stillReceives(store, reader.id, "weekly", NOW)).toBeNull();
		expect(await stillReceives(store, newId(), "weekly", NOW)).toBeNull();
	});
});
