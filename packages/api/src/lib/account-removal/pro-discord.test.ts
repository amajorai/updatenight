import { describe, expect, it } from "bun:test";
import {
	DISCORD_ADA,
	DISCORD_BOB,
	DISCORD_DOWN,
	GUILD,
	proDiscordWorld,
	ROLE,
} from "../../../test-fixtures/pro-discord.ts";
import type { Seat } from "../pro-discord/store.ts";
import { leaveProDiscord } from "./pro-discord.ts";

// The place in the private Discord group of an account that is being deleted.
// Discord and the places are in memory.

function world() {
	const { discord, seats, store } = proDiscordWorld();
	for (const [userId, discordUserId] of [
		["ada", DISCORD_ADA],
		["bob", DISCORD_BOB],
	] as const) {
		const memberSince = new Date("2026-01-01T00:00:00Z");
		discord.members.set(discordUserId, {
			joinedAt: memberSince,
			roles: [ROLE],
		});
		seats.set(userId, {
			addedByUs: true,
			discordName: userId,
			discordUserId,
			guildId: GUILD,
			memberSince,
			nextCheckAt: memberSince,
			roleGiven: true,
			roleId: ROLE,
			state: "joined",
			userId,
		} as Seat);
	}
	return { discord, live: { group: discord.group, store }, seats, store };
}

describe("leaving the Discord group", () => {
	it("takes the place of that person only, and the job leaves it alone", async () => {
		const { discord, live, seats } = world();
		await leaveProDiscord("ada", live);
		expect(discord.calls).toEqual([`kick ${DISCORD_ADA}`]);
		expect([...discord.members.keys()]).toEqual([DISCORD_BOB]);
		expect(seats.get("ada")?.state).toBe("ended");
		expect(seats.get("ada")?.nextCheckAt).toBeUndefined();
		expect(seats.get("ada")?.discordUserId).toBeUndefined();
		expect(seats.get("bob")).toMatchObject({
			discordUserId: DISCORD_BOB,
			state: "joined",
		});
	});

	it("stops when Discord is down, and a second try finishes", async () => {
		const { discord, live, seats } = world();
		discord.state.failure = DISCORD_DOWN;
		await expect(leaveProDiscord("ada", live)).rejects.toThrow();
		expect(seats.get("ada")?.discordUserId).toBe(DISCORD_ADA);
		discord.state.failure = null;
		await leaveProDiscord("ada", live);
		await leaveProDiscord("ada", live);
		expect([...discord.members.keys()]).toEqual([DISCORD_BOB]);
	});

	it("stops while the job works on the place", async () => {
		const { discord, live, store } = world();
		const now = new Date();
		await store.claim("ada", now, new Date(now.getTime() + 60_000));
		await expect(leaveProDiscord("ada", live)).rejects.toThrow("worked on");
		expect(discord.calls).toEqual([]);
	});

	it("does nothing without a place or with the group switched off", async () => {
		const { discord, live } = world();
		await leaveProDiscord("cleo", live);
		await leaveProDiscord("ada", null);
		expect(discord.calls).toEqual([]);
	});

	it("touches nobody without a user id", async () => {
		const { discord, live } = world();
		await expect(leaveProDiscord("", live)).rejects.toThrow();
		expect(discord.calls).toEqual([]);
	});
});
