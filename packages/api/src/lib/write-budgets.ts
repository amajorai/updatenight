// The budgets behind every public write: so many per caller per hour, so
// many per day across all callers, counted in Mongo (public_write_budgets).
// public-writes.ts names the kinds of write; this file only counts them.
import { createHash } from "node:crypto";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { clientAddress, clientNetwork } from "./client-address.ts";

export class PublicWriteLimitError extends Error {}
export const hash = (value: string) =>
	createHash("sha256").update(value).digest("hex");
// Who a request is counted for on a route the browser calls directly: the
// account when signed in, otherwise the address our own proxy saw
// (client-address.ts), which the caller cannot write. For a route the web
// server calls on behalf of a visitor use publicWriteIdentity: while the web
// server does not sign, all of its calls would share one budget here.
export function visitorIdentity(
	headers: Headers,
	userId?: string | null
): string {
	return hash(userId ? `user:${userId}` : `ip:${clientAddress(headers)}`);
}
// The wider network of an IPv6 visitor (its /48), or null for IPv4. One
// site holds 65,536 networks of the /64 size that visitorIdentity counts,
// so a budget that must hold against such a caller counts this as well.
export function visitorNetwork(headers: Headers): string | null {
	const network = clientNetwork(headers);
	return network ? hash(`network:${network}`) : null;
}
let initialization: Promise<unknown> | undefined;
// The database package loads on first use, as in the route handlers, so
// importing these schemas does not pull in every model or the env checks.
export async function collections() {
	const { connectMongo, View } = await import("@updatenight/db");
	const mongo = await connectMongo();
	const db = mongo.connection.getClient().db();
	const quotas = db.collection<{ _id: string; count: number; expiresAt: Date }>(
		"public_write_budgets"
	);
	initialization ??= Promise.all([
		quotas.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
		db
			.collection("public_view_uniqueness")
			.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
		View.collection.createIndex(
			{ dedupKey: 1 },
			{
				unique: true,
				partialFilterExpression: { dedupKey: { $type: "string" } },
			}
		),
	]).catch((error) => {
		initialization = undefined;
		throw error;
	});
	await initialization;
	return quotas;
}
export async function reserve(key: string, limit: number, expiresAt: Date) {
	const quotas = await collections();
	try {
		const result = await quotas.updateOne(
			{ _id: key, count: { $lt: limit } },
			{ $inc: { count: 1 }, $setOnInsert: { expiresAt } },
			{ upsert: true }
		);
		if (result.modifiedCount || result.upsertedCount) {
			return;
		}
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		const retry = await quotas.updateOne(
			{ _id: key, count: { $lt: limit } },
			{ $inc: { count: 1 } }
		);
		if (retry.modifiedCount) {
			return;
		}
	}
	throw new PublicWriteLimitError("Too many requests");
}
// Each kind of write has its own budget: so many per identity per hour, and
// so many per day across all callers. A kind with perNetworkPerHour also
// counts the wider network of the caller, when the route names one.
interface WriteBudget {
	globalPerDay: number;
	perIdentityPerHour: number;
	perNetworkPerHour?: number;
}
const WRITE_BUDGETS = {
	view: { perIdentityPerHour: 120, globalPerDay: 10_000 },
	request: { perIdentityPerHour: 10, globalPerDay: 500 },
	// Community writes of signed-in users, in line with the request budget.
	// Replies are short and frequent, so they get a wider one.
	"community-post": { perIdentityPerHour: 10, globalPerDay: 500 },
	"community-comment": { perIdentityPerHour: 30, globalPerDay: 2000 },
	// A like on a reply, or taking it back. Cheap, but still a write.
	"community-like": { perIdentityPerHour: 120, globalPerDay: 10_000 },
	"community-project": { perIdentityPerHour: 10, globalPerDay: 500 },
	"community-event": { perIdentityPerHour: 10, globalPerDay: 500 },
	// Following a person or publisher, or stopping. Cheap, like a like.
	"community-follow": { perIdentityPerHour: 120, globalPerDay: 10_000 },
	// Saving a post as a draft. Drafts are capped per account as well.
	"community-draft": { perIdentityPerHour: 120, globalPerDay: 20_000 },
	// Reading GitHub, links or a resume for profile suggestions. It stores
	// nothing, but each one fetches from another site or reads a file.
	"community-import": { perIdentityPerHour: 20, globalPerDay: 5000 },
	// Scheduling, moving or canceling the launch of a project.
	"community-launch": { perIdentityPerHour: 30, globalPerDay: 2000 },
	// A photo for a post, and a change of a post by its author.
	"community-upload": { perIdentityPerHour: 60, globalPerDay: 2000 },
	"community-edit": { perIdentityPerHour: 60, globalPerDay: 5000 },
	// Adding, changing, ticking or removing an item of the own todo list.
	"community-todo": { perIdentityPerHour: 120, globalPerDay: 20_000 },
	// Each one creates a checkout session at the payment provider.
	"fast-track-checkout": { perIdentityPerHour: 10, globalPerDay: 500 },
	"launch-checkout": { perIdentityPerHour: 10, globalPerDay: 500 },
	// Open to visitors, and each one stores a waiting sponsorship as well.
	"sponsor-checkout": { perIdentityPerHour: 10, globalPerDay: 300 },
	// A merchant with a valid form link; each one stores a draft deal.
	"deal-submit": { perIdentityPerHour: 10, globalPerDay: 500 },
	// Share counts: a share button press, from visitors as well. Generous per
	// visitor, and the daily cap keeps a script from inflating counts.
	share: { perIdentityPerHour: 30, globalPerDay: 20_000 },
	// A visit of an invite link looks one referral code up. Wide enough for
	// real visitors behind one address, narrow for somebody who guesses codes.
	"referral-visit": { perIdentityPerHour: 60, globalPerDay: 20_000 },
	// The attribution of a new account: a handful of tries per account.
	"referral-claim": { perIdentityPerHour: 10, globalPerDay: 5000 },
	// Closing the welcome banner of the home feed: once per account, so a
	// handful of tries is plenty. The browser cookie hides it regardless.
	"welcome-close": { perIdentityPerHour: 10, globalPerDay: 20_000 },
	// A change the chat agent proposes, or an undo of one. Each proposal
	// stores a waiting action; the change itself still meets its own budget.
	"agent-action": { perIdentityPerHour: 60, globalPerDay: 5000 },
	// Sharing a stack, or changing a shared one. A person shares a few and
	// edits them now and then; each write reads up to a hundred entries.
	"stack-share": { perIdentityPerHour: 30, globalPerDay: 2000 },
	// Linking a Bluesky or Mastodon account, unlinking one, or sending a copy
	// of a post again. Most of these ask the other network something.
	"social-link": { perIdentityPerHour: 30, globalPerDay: 5000 },
	// Adding an event webhook, or sending a test event to one: each one looks
	// up or calls an address outside.
	"event-webhook": { perIdentityPerHour: 30, globalPerDay: 5000 },
	// Join or Retry of the Pro Discord group: each one starts a sign-in at
	// Discord and ends in a few calls there.
	"pro-discord-join": { perIdentityPerHour: 10, globalPerDay: 2000 },
	// `un usage --sync` and the two usage switches. A sync replaces whole
	// days, so a few an hour is plenty even when a hook runs it often.
	"usage-write": { perIdentityPerHour: 30, globalPerDay: 50_000 },
	// The newsletter form of visitors. Each one may send a confirmation
	// email, so it is narrow per visitor and capped for the day. An IPv6
	// visitor is one /64, and one site holds 65,536 of those (a /48): without
	// the budget per network, one such caller could use up the day's budget
	// for everybody.
	"newsletter-subscribe": {
		perIdentityPerHour: 10,
		perNetworkPerHour: 30,
		globalPerDay: 3000,
	},
	// Requests with a newsletter link (confirm, change settings) and the
	// settings of members. A token cannot be guessed; this only stops a
	// caller from hammering the database.
	"newsletter-link": { perIdentityPerHour: 60, globalPerDay: 50_000 },
} as const satisfies Record<string, WriteBudget>;
type WriteKind = keyof typeof WRITE_BUDGETS;
// Gives one reserved place back: the request was refused by a later budget.
async function release(key: string) {
	const quotas = await collections();
	await quotas.updateOne(
		{ _id: key, count: { $gt: 0 } },
		{ $inc: { count: -1 } }
	);
}
export async function admission(
	kind: WriteKind,
	identity: string,
	network: string | null = null
) {
	const budget: WriteBudget = WRITE_BUDGETS[kind];
	const hour = Math.floor(Date.now() / 3_600_000);
	const day = Math.floor(hour / 24);
	const hourEnd = new Date((hour + 2) * 3_600_000);
	// The widest budget first, the narrowest last.
	const places: { expiresAt: Date; key: string; limit: number }[] = [
		{
			key: `${kind}:global:${day}`,
			limit: budget.globalPerDay,
			expiresAt: new Date((day + 2) * 86_400_000),
		},
	];
	if (network && budget.perNetworkPerHour) {
		places.push({
			key: `${kind}:network:${network}:${hour}`,
			limit: budget.perNetworkPerHour,
			expiresAt: hourEnd,
		});
	}
	places.push({
		key: `${kind}:identity:${identity}:${hour}`,
		limit: budget.perIdentityPerHour,
		expiresAt: hourEnd,
	});
	const reserved: string[] = [];
	try {
		for (const place of places) {
			await reserve(place.key, place.limit, place.expiresAt);
			reserved.push(place.key);
		}
	} catch (error) {
		// A rejected request consumes no wider capacity: the places it took
		// before the budget that refused it go back. The global reservation
		// still bounds allocations when callers rotate their identities.
		for (const key of reserved) {
			await release(key);
		}
		throw error;
	}
}
