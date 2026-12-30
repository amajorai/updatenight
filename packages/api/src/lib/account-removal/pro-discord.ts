import { accountId } from "@updatenight/db/account-removal";
import { proDiscordConfig } from "../pro-discord/config.ts";
import {
	createDiscordGroup,
	type DiscordGroup,
} from "../pro-discord/discord.ts";
import { FREED, LEASE_MS, takeAway } from "../pro-discord/job.ts";
import { type SeatStore, seatStore } from "../pro-discord/store.ts";

export interface ProDiscordRemoval {
	group: DiscordGroup;
	store: SeatStore;
}

function liveRemoval(): ProDiscordRemoval | null {
	const config = proDiscordConfig();
	return config && { group: createDiscordGroup(config), store: seatStore };
}

/**
 * Gives the place in the private Discord group back, as the end of a plan
 * does. The row goes later, with the other rows of the person.
 */
export async function leaveProDiscord(
	userId: string,
	live: ProDiscordRemoval | null = liveRemoval()
): Promise<void> {
	const id = accountId(userId);
	if (!(live && (await live.store.find(id)))) {
		return;
	}
	const now = new Date();
	const leaseUntil = new Date(now.getTime() + LEASE_MS);
	const seat = await live.store.claim(id, now, leaseUntil);
	if (!seat) {
		throw new Error("The place in Discord is being worked on");
	}
	try {
		await takeAway(seat, live.group);
	} catch (error) {
		await live.store.save(id, leaseUntil, {}, true);
		throw error;
	}
	// Nothing is due any more, so the job does not give the place again.
	await live.store.save(
		id,
		leaseUntil,
		{ ...FREED, checkedAt: now, state: "ended" },
		true
	);
}
