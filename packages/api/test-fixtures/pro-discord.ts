// A Discord server and a table of places, both in memory. The tests of the
// Pro Discord group never talk to Discord or to a database.

import type { SubscriptionAccess } from "@updatenight/config";
import type { ProDiscordConfig } from "../src/lib/pro-discord/config.ts";
import {
	DiscordError,
	type DiscordGroup,
	type DiscordSignIn,
	type GroupMember,
} from "../src/lib/pro-discord/discord.ts";
import type { JobDeps } from "../src/lib/pro-discord/job.ts";
import type {
	Seat,
	SeatPatch,
	SeatStore,
} from "../src/lib/pro-discord/store.ts";

export const GUILD = "222222222222222222";
export const ROLE = "333333333333333333";
export const STAFF_ROLE = "444444444444444444";
export const DISCORD_ADA = "555555555555555555";
export const DISCORD_BOB = "666666666666666666";

export const CONFIG: ProDiscordConfig = {
	botToken: "bot-token",
	clientId: "111111111111111111",
	clientSecret: "s".repeat(32),
	guildId: GUILD,
	roleId: ROLE,
	siteOrigin: "https://updatenight.example",
};

export const PRO: SubscriptionAccess = {
	currentPeriodEnd: null,
	status: "active",
	tier: "pro",
};

type Stored = Seat & {
	leaseUntil?: Date;
	stateExpiresAt?: Date;
	stateHash?: string;
};

/** A table of places with the same rules as the real one. */
export function memorySeats() {
	const seats = new Map<string, Stored>();
	const isFree = (seat: Stored, now: Date) =>
		!seat.leaseUntil || seat.leaseUntil <= now;
	const apply = (seat: Stored, patch: SeatPatch) => {
		const row = seat as unknown as Record<string, unknown>;
		for (const [field, value] of Object.entries(patch)) {
			if (value === null) {
				delete row[field];
			} else if (value !== undefined) {
				row[field] = value;
			}
		}
	};
	const store: SeatStore = {
		claim: (userId, now, leaseUntil) => {
			const seat = seats.get(userId);
			if (!(seat && isFree(seat, now))) {
				return Promise.resolve(null);
			}
			seat.leaseUntil = leaseUntil;
			return Promise.resolve({ ...seat });
		},
		claimDue: (now, leaseUntil) => {
			const [seat] = [...seats.values()]
				.filter((s) => s.nextCheckAt && s.nextCheckAt <= now && isFree(s, now))
				.sort((a, b) => Number(a.nextCheckAt) - Number(b.nextCheckAt));
			if (!seat) {
				return Promise.resolve(null);
			}
			seat.leaseUntil = leaseUntil;
			return Promise.resolve({ ...seat });
		},
		counts: () => Promise.resolve({ due: 0, joined: 0, joining: 0 }),
		fail: (userId, reason) => {
			const seat = seats.get(userId);
			if (seat && seat.state !== "joined" && seat.state !== "joining") {
				apply(seat, { reason, state: "failed" });
			}
			return Promise.resolve();
		},
		find: (userId) => {
			const seat = seats.get(userId);
			return Promise.resolve(seat ? { ...seat } : null);
		},
		markDue: (userId, now) => {
			const seat = seats.get(userId);
			if (seat && (seat.state === "joined" || seat.state === "joining")) {
				seat.nextCheckAt = now;
			}
			return Promise.resolve();
		},
		save: (userId, leaseUntil, patch, release = false) => {
			const seat = seats.get(userId);
			if (seat?.leaseUntil?.getTime() !== leaseUntil.getTime()) {
				return Promise.resolve("lost");
			}
			const account = patch.discordUserId;
			const taken = [...seats.values()].some(
				(other) =>
					other.userId !== userId && account && other.discordUserId === account
			);
			if (taken) {
				return Promise.resolve("taken");
			}
			apply(seat, patch);
			if (release) {
				seat.leaseUntil = undefined;
			}
			return Promise.resolve("saved");
		},
		saveSignIn: (userId, stateHash, stateExpiresAt) => {
			const seat: Stored = seats.get(userId) ?? { state: "none", userId };
			seats.set(userId, { ...seat, stateExpiresAt, stateHash });
			return Promise.resolve();
		},
		takeSignIn: (userId, stateHash, now) => {
			const seat = seats.get(userId);
			if (
				!(seat?.stateExpiresAt && seat.stateExpiresAt > now) ||
				seat.stateHash !== stateHash
			) {
				return Promise.resolve(false);
			}
			seat.stateHash = undefined;
			seat.stateExpiresAt = undefined;
			return Promise.resolve(true);
		},
	};
	return { seats, store };
}

/** A Discord server in memory, with a log of what it was asked to change. */
export function fakeDiscord(now: () => Date) {
	const members = new Map<string, GroupMember>();
	const calls: string[] = [];
	const state = {
		/** Thrown by the next calls that change something. */
		failure: null as Error | null,
		signIn: {
			accessToken: "member-access-token",
			expiresAt: new Date("2100-01-01T00:00:00Z"),
			id: DISCORD_ADA,
			name: "Ada",
		} as DiscordSignIn | Error,
	};
	const change = (call: string) => {
		calls.push(call);
		if (state.failure) {
			throw state.failure;
		}
	};
	// Each step is async, so a failure is a rejected promise as in real life.
	const group: DiscordGroup = {
		add: async ({ roleId, userId }) => {
			await Promise.resolve();
			change(`add ${userId}`);
			if (members.has(userId)) {
				return null;
			}
			const member = { joinedAt: now(), roles: [roleId] };
			members.set(userId, member);
			return member;
		},
		addRole: async (_guild, userId, roleId) => {
			await Promise.resolve();
			change(`role+ ${userId}`);
			members.get(userId)?.roles.push(roleId);
		},
		kick: async (_guild, userId) => {
			await Promise.resolve();
			change(`kick ${userId}`);
			members.delete(userId);
		},
		member: (_guild, userId) => {
			const member = members.get(userId);
			return Promise.resolve(
				member ? { ...member, roles: [...member.roles] } : null
			);
		},
		removeRole: async (_guild, userId, roleId) => {
			await Promise.resolve();
			change(`role- ${userId}`);
			const member = members.get(userId);
			if (member) {
				member.roles = member.roles.filter((role) => role !== roleId);
			}
		},
		signIn: () =>
			state.signIn instanceof Error
				? Promise.reject(state.signIn)
				: Promise.resolve(state.signIn),
	};
	return { calls, group, members, state };
}

/** The job with everything around it in memory and a clock to move. */
export function proDiscordWorld() {
	const clock = { now: new Date("2027-01-01T00:00:00Z") };
	const now = () => clock.now;
	const discord = fakeDiscord(now);
	const { seats, store } = memorySeats();
	const plans = new Map<string, SubscriptionAccess>();
	const job: JobDeps = {
		config: CONFIG,
		group: discord.group,
		log: () => undefined,
		now,
		store,
		subscription: (userId) => Promise.resolve(plans.get(userId) ?? null),
	};
	return {
		clock,
		discord,
		job,
		later: (ms: number) => {
			clock.now = new Date(clock.now.getTime() + ms);
		},
		plans,
		seats,
		store,
	};
}

export const DISCORD_DOWN = new DiscordError(503);
