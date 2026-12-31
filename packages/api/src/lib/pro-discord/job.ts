import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";
import type { ProDiscordReason } from "@updatenight/types/pro-discord";
import { openSecret, SecretBoxError } from "../secret-box.ts";
import type { ProDiscordConfig } from "./config.ts";
import {
	DiscordError,
	type DiscordGroup,
	finalReason,
	type GroupMember,
} from "./discord.ts";
import type { Seat, SeatPatch, SeatStore } from "./store.ts";

/**
 * Gives and takes away places in the private Discord group. Every step is
 * saved before Discord is asked, so a try that broke off is simply done
 * again. The rules:
 *
 * - Pro counts as everywhere else (tierOfSubscription), lifetime included.
 * - After Pro ends the place stays for a while, so a renewal that is paid or
 *   reported a little late costs nobody their place.
 * - Only what the site gave is taken away: its role, and the membership when
 *   the site added the account itself. An account that was in the server
 *   already, that left and came back by itself, or that got another role
 *   from the staff is never removed from the server.
 */

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** How long a place stays after Pro ended. */
export const END_HOLD_MS = 24 * HOUR_MS;
/** The same while a renewal payment is overdue and may still come. */
export const PAST_DUE_HOLD_MS = 7 * 24 * HOUR_MS;
/** How often a place is looked at when no event says something changed. */
export const RECHECK_MS = 6 * HOUR_MS;
/** One worker's time for one place; all its Discord calls fit in it. */
export const LEASE_MS = 3 * MINUTE_MS;
/** Discord's clock and ours may differ by a little. */
const CLOCK_SKEW_MS = 10 * 1000;
const BATCH = 50;

export const TOKEN_PURPOSE = "pro-discord-token";

export interface JobDeps {
	config: ProDiscordConfig;
	group: DiscordGroup;
	log: (line: string) => void;
	now: () => Date;
	/** Whether the server stops: no other place is taken then. */
	stopping?: () => boolean;
	store: SeatStore;
	subscription: (userId: string) => Promise<SubscriptionAccess | null>;
}

/** What is left of a place whose Discord account is free again. */
export const FREED: SeatPatch = {
	absentAt: null,
	addedByUs: null,
	attempts: 0,
	discordName: null,
	discordUserId: null,
	endingSince: null,
	guildId: null,
	memberSince: null,
	nextCheckAt: null,
	reason: null,
	roleGiven: null,
	roleId: null,
	sealedToken: null,
	tokenExpiresAt: null,
};

export function isPro(subscription: SubscriptionAccess | null, now: Date) {
	return tierOfSubscription(subscription, now.getTime()) !== "free";
}

export function holdMs(subscription: SubscriptionAccess | null): number {
	return subscription?.status === "past_due" ? PAST_DUE_HOLD_MS : END_HOLD_MS;
}

/** The next look at a joined place: soon after the period ends, or in 6 h. */
function nextCheck(subscription: SubscriptionAccess | null, now: Date): Date {
	const usual = now.getTime() + RECHECK_MS;
	const ends = [subscription?.expiresAt, subscription?.currentPeriodEnd]
		.map((end) => (end ? new Date(end).getTime() + MINUTE_MS : usual))
		.filter((end) => end > now.getTime());
	return new Date(Math.min(usual, ...ends));
}

export function retryDelayMs(attempts: number): number {
	return Math.min(RECHECK_MS, MINUTE_MS * 2 ** Math.min(attempts, 10));
}

/** What the site gave this account, told from what Discord says now. */
function givenTo(seat: Seat, member: GroupMember) {
	const joinedAt = member.joinedAt.getTime();
	if (seat.memberSince) {
		// Another join time: they left and came back without us.
		const sameJoin = seat.memberSince.getTime() === joinedAt;
		return {
			membership: sameJoin && seat.addedByUs === true,
			role: seat.roleGiven === true,
		};
	}
	// A join that broke off before its answer was saved. The account was not
	// in the server when we asked, and holds our role since: we added it.
	const byUs =
		!!seat.absentAt &&
		joinedAt >= seat.absentAt.getTime() - CLOCK_SKEW_MS &&
		member.roles.includes(seat.roleId ?? "");
	return { membership: byUs, role: byUs || seat.roleGiven === true };
}

/** Takes back what the site gave; done already when they are gone. */
export async function takeAway(
	seat: Seat,
	group: DiscordGroup
): Promise<"kept" | "nothing" | "removed"> {
	const { discordUserId, guildId, roleId } = seat;
	if (!(discordUserId && guildId && roleId)) {
		return "nothing";
	}
	const member = await group.member(guildId, discordUserId);
	if (!member) {
		return "nothing";
	}
	const given = givenTo(seat, member);
	const otherRoles = member.roles.some((role) => role !== roleId);
	if (given.membership && !otherRoles) {
		await group.kick(guildId, discordUserId);
		return "removed";
	}
	if (given.role && member.roles.includes(roleId)) {
		await group.removeRole(guildId, discordUserId, roleId);
	}
	return "kept";
}

/** Raised when another server took the place over; nothing more is done. */
class LostSeatError extends Error {}

/** The member has to sign in to Discord again before they can be added. */
class SignInAgainError extends Error {}

function accessToken(seat: Seat, deps: JobDeps): string {
	const alive =
		seat.tokenExpiresAt && seat.tokenExpiresAt.getTime() > deps.now().getTime();
	if (!(seat.sealedToken && alive)) {
		throw new SignInAgainError();
	}
	try {
		return openSecret(
			seat.sealedToken,
			deps.config.clientSecret,
			TOKEN_PURPOSE
		);
	} catch (error) {
		if (error instanceof SecretBoxError) {
			throw new SignInAgainError();
		}
		throw error;
	}
}

type Save = (patch: SeatPatch, release?: boolean) => Promise<void>;

/** Gives the role to an account that is in the server; answers what we gave. */
async function giveRole(
	seat: Seat,
	member: GroupMember,
	ids: { discordUserId: string; guildId: string; roleId: string },
	save: Save,
	group: DiscordGroup
): Promise<boolean> {
	if (member.roles.includes(ids.roleId)) {
		return seat.roleGiven === true;
	}
	// Written down first: a role given by a try that broke off is still ours.
	await save({ roleGiven: true });
	await group.addRole(ids.guildId, ids.discordUserId, ids.roleId);
	return true;
}

/** Brings the account in with the role, or finds it there; what is ours. */
async function give(seat: Seat, save: Save, deps: JobDeps): Promise<SeatPatch> {
	const { discordUserId, guildId, roleId } = seat;
	if (!(discordUserId && guildId && roleId)) {
		throw new SignInAgainError();
	}
	const ids = { discordUserId, guildId, roleId };
	let member = await deps.group.member(guildId, discordUserId);
	if (!member) {
		const token = accessToken(seat, deps);
		await save({ absentAt: deps.now() });
		const added = await deps.group.add({
			accessToken: token,
			guildId,
			roleId,
			userId: discordUserId,
		});
		if (added) {
			return { addedByUs: true, memberSince: added.joinedAt, roleGiven: true };
		}
		// They came in between the two calls, by another way.
		await save({ absentAt: null });
		seat.absentAt = null;
		member = await deps.group.member(guildId, discordUserId);
		if (!member) {
			throw new DiscordError(404);
		}
	}
	const given = givenTo(seat, member);
	if (given.membership) {
		return { addedByUs: true, memberSince: member.joinedAt, roleGiven: true };
	}
	const roleGiven = await giveRole(seat, member, ids, save, deps.group);
	return { addedByUs: false, memberSince: member.joinedAt, roleGiven };
}

/** A joined place of a member with Pro: still there, left, or came back. */
async function look(
	seat: Seat,
	save: Save,
	deps: JobDeps
): Promise<SeatPatch | "left"> {
	const { discordUserId, guildId, roleId } = seat;
	if (!(discordUserId && guildId && roleId)) {
		return "left";
	}
	const member = await deps.group.member(guildId, discordUserId);
	if (!member) {
		return "left";
	}
	if (seat.memberSince?.getTime() === member.joinedAt.getTime()) {
		// A role the staff took away stays away.
		return {};
	}
	// Leaving took the role away. The new join time is saved only after the
	// role is back, so a try that breaks off is done again.
	const roleGiven = await giveRole(
		seat,
		member,
		{ discordUserId, guildId, roleId },
		save,
		deps.group
	);
	return { addedByUs: false, memberSince: member.joinedAt, roleGiven };
}

/** A place whose member has no Pro: held for a while, then taken back. */
async function end(
	seat: Seat,
	subscription: SubscriptionAccess | null,
	save: Save,
	deps: JobDeps
): Promise<void> {
	const now = deps.now();
	const since = seat.endingSince ?? now;
	const endsAt = new Date(since.getTime() + holdMs(subscription));
	// A place that was never given has nothing to hold on to.
	if (seat.state === "joined" && endsAt > now) {
		const later = new Date(now.getTime() + RECHECK_MS);
		await save(
			{
				attempts: 0,
				checkedAt: now,
				endingSince: since,
				nextCheckAt: endsAt < later ? endsAt : later,
			},
			true
		);
		return;
	}
	const done = await takeAway(seat, deps.group);
	await save({ ...FREED, checkedAt: now, state: "ended" }, true);
	deps.log(`place ended (${done})`);
}

async function work(seat: Seat, save: Save, deps: JobDeps): Promise<void> {
	const now = deps.now();
	const subscription = await deps.subscription(seat.userId);
	if (!isPro(subscription, now)) {
		await end(seat, subscription, save, deps);
		return;
	}
	const steady: SeatPatch = {
		attempts: 0,
		checkedAt: now,
		endingSince: null,
		nextCheckAt: nextCheck(subscription, now),
		reason: null,
	};
	if (seat.state === "joining") {
		const given = await give(seat, save, deps);
		await save(
			{
				...steady,
				...given,
				absentAt: null,
				sealedToken: null,
				state: "joined",
				tokenExpiresAt: null,
			},
			true
		);
		deps.log("a member joined");
		return;
	}
	const seen = await look(seat, save, deps);
	await save(
		seen === "left"
			? { ...FREED, checkedAt: now, state: "left" }
			: { ...steady, ...seen },
		true
	);
}

function reasonOf(error: unknown): ProDiscordReason | null {
	return error instanceof SignInAgainError
		? "sign_in_again"
		: finalReason(error);
}

/**
 * Does what one claimed place needs and gives the place back. Never throws
 * for a Discord failure: the place waits longer after each one, or tells the
 * member what they have to do. Answers false when Discord asked to slow down.
 */
export async function workOnSeat(
	seat: Seat,
	leaseUntil: Date,
	deps: JobDeps
): Promise<boolean> {
	const save: Save = async (patch, release = false) => {
		const wrote = await deps.store.save(
			seat.userId,
			leaseUntil,
			patch,
			release
		);
		if (wrote !== "saved") {
			throw new LostSeatError();
		}
	};
	try {
		await work(seat, save, deps);
		return true;
	} catch (error) {
		if (error instanceof LostSeatError) {
			return true;
		}
		// Only adding an account that is not in the server can fail for good,
		// so a place that failed never has anything to take away.
		const reason = seat.state === "joining" ? reasonOf(error) : null;
		if (reason) {
			await deps.store.save(
				seat.userId,
				leaseUntil,
				{ ...FREED, reason, state: "failed" },
				true
			);
			return true;
		}
		const attempts = (seat.attempts ?? 0) + 1;
		await deps.store.save(
			seat.userId,
			leaseUntil,
			{
				attempts,
				nextCheckAt: new Date(deps.now().getTime() + retryDelayMs(attempts)),
				...(seat.state === "joining" && { reason: "discord_busy" as const }),
			},
			true
		);
		deps.log(
			`try ${attempts} failed: ${error instanceof Error ? error.message : "unknown error"}`
		);
		return !(error instanceof DiscordError && error.status === 429);
	}
}

/** Works through the places that are due; the rest waits for the next run. */
export async function runDueSeats(
	deps: JobDeps,
	batch = BATCH
): Promise<{ checked: number }> {
	let checked = 0;
	while (checked < batch && !deps.stopping?.()) {
		const now = deps.now();
		const leaseUntil = new Date(now.getTime() + LEASE_MS);
		const seat = await deps.store.claimDue(now, leaseUntil);
		if (!seat) {
			break;
		}
		checked++;
		if (!(await workOnSeat(seat, leaseUntil, deps))) {
			break;
		}
	}
	return { checked };
}
