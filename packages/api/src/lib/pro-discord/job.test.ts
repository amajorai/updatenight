import { describe, expect, it } from "bun:test";
import {
	CONFIG,
	DISCORD_ADA,
	DISCORD_DOWN,
	GUILD,
	PRO,
	proDiscordWorld,
	ROLE,
	STAFF_ROLE,
} from "../../../test-fixtures/pro-discord.ts";
import { sealSecret } from "../secret-box.ts";
import { DiscordError } from "./discord.ts";
import {
	END_HOLD_MS,
	PAST_DUE_HOLD_MS,
	RECHECK_MS,
	retryDelayMs,
	runDueSeats,
	TOKEN_PURPOSE,
} from "./job.ts";
import type { Seat } from "./store.ts";

const HOUR = 60 * 60 * 1000;

function world(seat: Partial<Seat> = {}) {
	const made = proDiscordWorld();
	made.plans.set("ada", PRO);
	made.seats.set("ada", {
		discordName: "Ada",
		discordUserId: DISCORD_ADA,
		guildId: GUILD,
		nextCheckAt: made.clock.now,
		roleId: ROLE,
		sealedToken: sealSecret("token", CONFIG.clientSecret, TOKEN_PURPOSE),
		state: "joining",
		tokenExpiresAt: new Date("2100-01-01T00:00:00Z"),
		userId: "ada",
		...seat,
	});
	return {
		...made,
		run: () => runDueSeats(made.job),
		seat: () => made.seats.get("ada") as Seat,
	};
}

async function joinedWorld() {
	const made = world();
	await made.run();
	made.discord.calls.length = 0;
	return made;
}

describe("giving a place", () => {
	it("adds the account with the role and forgets its token", async () => {
		const w = world();
		await w.run();
		expect(w.discord.members.get(DISCORD_ADA)?.roles).toEqual([ROLE]);
		expect(w.seat()).toMatchObject({
			addedByUs: true,
			roleGiven: true,
			state: "joined",
		});
		expect(w.seat().sealedToken).toBeUndefined();
		// Nothing is due any more until the regular recheck.
		expect(await w.run()).toEqual({ checked: 0 });
	});

	it("waits for the next server when this one stops", async () => {
		const w = world();
		expect(await runDueSeats({ ...w.job, stopping: () => true })).toEqual({
			checked: 0,
		});
		expect(w.discord.calls).toEqual([]);
		expect(await w.run()).toEqual({ checked: 1 });
	});

	it("gives only the role to somebody who was in the server already", async () => {
		const w = world();
		w.discord.members.set(DISCORD_ADA, {
			joinedAt: new Date("2025-01-01T00:00:00Z"),
			roles: [],
		});
		await w.run();
		expect(w.discord.calls).toEqual([`role+ ${DISCORD_ADA}`]);
		expect(w.seat()).toMatchObject({ addedByUs: false, roleGiven: true });
	});

	it("tries again later when Discord is down, waiting longer each time", async () => {
		const w = world();
		w.discord.state.failure = DISCORD_DOWN;
		await w.run();
		expect(w.seat()).toMatchObject({
			attempts: 1,
			reason: "discord_busy",
			state: "joining",
		});
		expect(await w.run()).toEqual({ checked: 0 });
		w.discord.state.failure = null;
		w.later(retryDelayMs(1));
		await w.run();
		expect(w.seat().state).toBe("joined");
		expect(w.seat().reason).toBeUndefined();
		expect(retryDelayMs(3)).toBeGreaterThan(retryDelayMs(2));
		expect(retryDelayMs(100)).toBe(RECHECK_MS);
	});

	it("knows its own work after a try whose answer was lost", async () => {
		const w = world();
		const add = w.job.group.add;
		w.job.group.add = async (input) => {
			await add(input);
			throw new Error("The operation timed out");
		};
		await w.run();
		expect(w.seat().state).toBe("joining");
		w.later(retryDelayMs(1));
		await w.run();
		expect(w.seat()).toMatchObject({ addedByUs: true, state: "joined" });
	});

	it("stops and says why when only the member can help", async () => {
		for (const [code, reason] of [
			[40_007, "banned"],
			[30_001, "too_many_servers"],
			[50_025, "sign_in_again"],
		] as const) {
			const w = world();
			w.discord.state.failure = new DiscordError(403, code);
			await w.run();
			expect(w.seat()).toMatchObject({ reason, state: "failed" });
			// The Discord account is free again.
			expect(w.seat().discordUserId).toBeUndefined();
			expect(w.seat().nextCheckAt).toBeUndefined();
		}
	});

	it("asks for a new sign-in once the saved one is too old", async () => {
		const w = world({ tokenExpiresAt: new Date("2026-01-01T00:00:00Z") });
		await w.run();
		expect(w.seat()).toMatchObject({
			reason: "sign_in_again",
			state: "failed",
		});
		expect(w.discord.calls).toEqual([]);
	});

	it("gives nothing when Pro ended before the join was done", async () => {
		const w = world();
		w.plans.delete("ada");
		await w.run();
		expect(w.seat().state).toBe("ended");
		expect(w.discord.calls).toEqual([]);
	});

	it("stops the round when Discord asks to slow down", async () => {
		const w = world();
		w.plans.set("bob", PRO);
		w.seats.set("bob", { ...w.seat(), discordUserId: "7", userId: "bob" });
		w.discord.state.failure = new DiscordError(429);
		expect(await w.run()).toEqual({ checked: 1 });
	});
});

describe("after Pro ends", () => {
	it("holds the place for a day, then removes the member", async () => {
		const w = await joinedWorld();
		w.plans.set("ada", { ...PRO, status: "canceled" });
		w.later(RECHECK_MS);
		await w.run();
		expect(w.seat().endingSince).toEqual(w.clock.now);
		w.later(END_HOLD_MS - HOUR);
		await w.run();
		expect(w.seat().state).toBe("joined");
		w.later(HOUR);
		await w.run();
		expect(w.discord.calls).toEqual([`kick ${DISCORD_ADA}`]);
		expect(w.seat().state).toBe("ended");
		expect(w.seat().discordUserId).toBeUndefined();
	});

	it("keeps the place when the renewal comes in late", async () => {
		const w = await joinedWorld();
		w.plans.set("ada", { ...PRO, currentPeriodEnd: w.clock.now });
		w.later(RECHECK_MS);
		await w.run();
		expect(w.seat().endingSince).toBeDefined();
		w.plans.set("ada", PRO);
		w.later(RECHECK_MS);
		await w.run();
		expect(w.seat().endingSince).toBeUndefined();
		w.later(END_HOLD_MS * 3);
		await w.run();
		expect(w.seat().state).toBe("joined");
		expect(w.discord.calls).toEqual([]);
	});

	it("waits a week while a payment is overdue", async () => {
		const w = await joinedWorld();
		w.plans.set("ada", { ...PRO, status: "past_due" });
		w.later(RECHECK_MS);
		await w.run();
		w.later(PAST_DUE_HOLD_MS - HOUR);
		await w.run();
		expect(w.seat().state).toBe("joined");
		w.later(HOUR);
		await w.run();
		expect(w.seat().state).toBe("ended");
	});

	it("never ends a lifetime plan", async () => {
		const w = await joinedWorld();
		w.plans.set("ada", { status: "active", tier: "lifetime" });
		w.later(5 * 365 * 24 * HOUR);
		await w.run();
		expect(w.seat().state).toBe("joined");
		expect(w.discord.calls).toEqual([]);
	});

	it("takes only the role from an account that came another way", async () => {
		const w = world();
		w.discord.members.set(DISCORD_ADA, {
			joinedAt: new Date("2025-01-01T00:00:00Z"),
			roles: [],
		});
		await w.run();
		w.plans.delete("ada");
		w.later(RECHECK_MS);
		await w.run();
		w.later(END_HOLD_MS);
		await w.run();
		expect(w.discord.members.get(DISCORD_ADA)?.roles).toEqual([]);
	});

	it("leaves a role alone that the account had before", async () => {
		const w = world();
		w.discord.members.set(DISCORD_ADA, {
			joinedAt: new Date("2025-01-01T00:00:00Z"),
			roles: [ROLE],
		});
		await w.run();
		w.plans.delete("ada");
		w.later(RECHECK_MS);
		await w.run();
		w.later(END_HOLD_MS);
		await w.run();
		expect(w.seat().state).toBe("ended");
		expect(w.discord.calls).toEqual([]);
	});

	it("never removes somebody who became staff", async () => {
		const w = await joinedWorld();
		w.discord.members.get(DISCORD_ADA)?.roles.push(STAFF_ROLE);
		w.plans.delete("ada");
		w.later(RECHECK_MS);
		await w.run();
		w.later(END_HOLD_MS);
		await w.run();
		expect(w.discord.calls).toEqual([`role- ${DISCORD_ADA}`]);
		expect(w.discord.members.get(DISCORD_ADA)?.roles).toEqual([STAFF_ROLE]);
	});

	it("tries the removal again until Discord did it", async () => {
		const w = await joinedWorld();
		w.plans.delete("ada");
		w.later(RECHECK_MS);
		await w.run();
		w.discord.state.failure = DISCORD_DOWN;
		w.later(END_HOLD_MS);
		await w.run();
		expect(w.seat()).toMatchObject({
			attempts: 1,
			discordUserId: DISCORD_ADA,
			state: "joined",
		});
		w.discord.state.failure = null;
		w.later(retryDelayMs(1));
		await w.run();
		expect(w.discord.members.has(DISCORD_ADA)).toBe(false);
		expect(w.seat().state).toBe("ended");
	});
});

describe("the regular recheck", () => {
	it("frees the account of a member who left", async () => {
		const w = await joinedWorld();
		w.discord.members.delete(DISCORD_ADA);
		w.later(RECHECK_MS);
		await w.run();
		expect(w.seat().state).toBe("left");
		expect(w.seat().discordUserId).toBeUndefined();
	});

	it("gives the role back to a member who left and came back alone", async () => {
		const w = await joinedWorld();
		w.discord.members.set(DISCORD_ADA, {
			joinedAt: new Date("2027-01-01T01:00:00Z"),
			roles: [],
		});
		w.later(RECHECK_MS);
		await w.run();
		expect(w.discord.calls).toEqual([`role+ ${DISCORD_ADA}`]);
		// The site did not bring them in this time, so it never removes them.
		expect(w.seat()).toMatchObject({ addedByUs: false, state: "joined" });
	});

	it("does not give back a role the staff took away", async () => {
		const w = await joinedWorld();
		const member = w.discord.members.get(DISCORD_ADA);
		if (member) {
			member.roles = [];
		}
		w.later(RECHECK_MS);
		await w.run();
		expect(w.discord.calls).toEqual([]);
	});

	it("looks again right after the paid period ends", async () => {
		const w = world();
		const end = new Date(w.clock.now.getTime() + HOUR);
		w.plans.set("ada", { ...PRO, currentPeriodEnd: end });
		await w.run();
		const next = w.seat().nextCheckAt?.getTime() ?? 0;
		expect(next).toBeGreaterThan(end.getTime());
		expect(next).toBeLessThan(end.getTime() + HOUR);
	});

	it("leaves a place alone that another server works on", async () => {
		const w = world();
		await w.store.claim(
			"ada",
			w.clock.now,
			new Date(w.clock.now.getTime() + HOUR)
		);
		expect(await w.run()).toEqual({ checked: 0 });
	});
});
