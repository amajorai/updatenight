import { createHash } from "node:crypto";
import { ANON_QUOTAS } from "@updatenight/config";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { UPDATE_REQUEST_REASONS } from "@updatenight/types";
import { z } from "zod";
import { clientAddress, clientNetwork } from "./client-address.ts";

export class PublicWriteLimitError extends Error {}
export const entryIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/);
export const updateRequestInput = z.object({
	entryId: entryIdSchema,
	reasons: z.array(z.enum(UPDATE_REQUEST_REASONS)).min(1).max(6),
	comment: z.string().max(2000).optional(),
});
const webUrl = z
	.string()
	.max(2048)
	.url()
	// Every check runs, also on a value that is no URL at all, so this one
	// must not throw for it.
	.refine(
		(value) =>
			URL.canParse(value) &&
			["http:", "https:"].includes(new URL(value).protocol)
	);
export const toolRequestInput = z.object({
	url: webUrl,
	ogTitle: z.string().max(300).nullable().optional(),
	ogDescription: z.string().max(2000).nullable().optional(),
	ogImage: webUrl.nullable().optional(),
	note: z.string().max(1000).optional(),
});
const hash = (value: string) =>
	createHash("sha256").update(value).digest("hex");
export function publicWriteIdentity(
	headers: Headers,
	userId?: string | null
): string {
	// Forwarded addresses are only a fairness hint. Global budgets remain effective
	// even when a caller rotates or forges these headers.
	return hash(
		userId
			? `user:${userId}`
			: `ip:${(headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown").trim().slice(0, 200)}`
	);
}
// Who a request is counted for on a route the browser calls directly: the
// account when signed in, otherwise the address our own proxy saw
// (client-address.ts), which the caller cannot write. Not for a route the
// web server calls on behalf of a visitor: all of its calls come from one
// address and would share one budget.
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
async function collections() {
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
async function reserve(key: string, limit: number, expiresAt: Date) {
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
	// Each one creates a checkout session at the payment provider.
	"fast-track-checkout": { perIdentityPerHour: 10, globalPerDay: 500 },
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
<<<<<<< HEAD
	// A change the chat agent proposes, or an undo of one. Each proposal
	// stores a waiting action; the change itself still meets its own budget.
	"agent-action": { perIdentityPerHour: 60, globalPerDay: 5000 },
	// Sharing a stack, or changing a shared one. A person shares a few and
	// edits them now and then; each write reads up to a hundred entries.
	"stack-share": { perIdentityPerHour: 30, globalPerDay: 2000 },
	// `un usage --sync` and the two usage switches. A sync replaces whole
	// days, so a few an hour is plenty even when a hook runs it often.
	"usage-write": { perIdentityPerHour: 30, globalPerDay: 50_000 },
} as const;
=======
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
>>>>>>> 0a07be3e
type WriteKind = keyof typeof WRITE_BUDGETS;
// Gives one reserved place back: the request was refused by a later budget.
async function release(key: string) {
	const quotas = await collections();
	await quotas.updateOne(
		{ _id: key, count: { $gt: 0 } },
		{ $inc: { count: -1 } }
	);
}
async function admission(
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
export type SearchLimitReason =
	| "anonymous_limit"
	| "global_budget"
	| "rate_limit";
// Thrown when a caller may not search right now. It carries what the 429
// answer of the search route says.
export class SearchLimitError extends PublicWriteLimitError {
	readonly reason: SearchLimitReason;
	readonly retryAfterSeconds: number;
	constructor(reason: SearchLimitReason, retryAfterSeconds: number) {
		super("Too many requests");
		this.reason = reason;
		this.retryAfterSeconds = retryAfterSeconds;
	}
}
const secondsUntil = (time: number) =>
	Math.max(1, Math.ceil((time - Date.now()) / 1000));
// Admits one semantic search of a visitor without an account: so many per
// address per hour. The identity is the one of the other public writes
// (publicWriteIdentity), nothing here reads a header.
export async function admitAnonymousSearch(identity: string): Promise<void> {
	const hour = Math.floor(Date.now() / 3_600_000);
	try {
		await reserve(
			`search:identity:${identity}:${hour}`,
			ANON_QUOTAS.searchPerHourPerIp,
			new Date((hour + 2) * 3_600_000)
		);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			throw new SearchLimitError(
				"anonymous_limit",
				secondsUntil((hour + 1) * 3_600_000)
			);
		}
		throw error;
	}
}
// Keyword search calls no provider and is charged to no budget and no plan.
// This limit only keeps one caller from hammering the database.
export const KEYWORD_SEARCH_PER_MINUTE = 120;
// Admits one keyword search: so many per identity per minute. The identity is
// the one of the other public writes (publicWriteIdentity): the account when
// signed in, the address otherwise. There is no budget across all callers on
// purpose: the same query is free on `GET /api/entries?q=`, and a shared cap
// would let one caller switch search off for everybody.
export async function admitKeywordSearch(identity: string): Promise<void> {
	const minute = Math.floor(Date.now() / 60_000);
	try {
		await reserve(
			`keyword-search:identity:${identity}:${minute}`,
			KEYWORD_SEARCH_PER_MINUTE,
			new Date((minute + 2) * 60_000)
		);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			throw new SearchLimitError(
				"rate_limit",
				secondsUntil((minute + 1) * 60_000)
			);
		}
		throw error;
	}
}
// Takes one query embedding from the shared daily budget of all visitors
// without an account. Callers reserve here only for a query that is not in
// the cache, right before the provider call, so cached queries cost nothing
// and the budget bounds what rotating addresses can spend.
export async function reserveAnonymousEmbedding(): Promise<void> {
	const day = Math.floor(Date.now() / 86_400_000);
	try {
		await reserve(
			`search:global:${day}`,
			ANON_QUOTAS.uncachedEmbeddingsPerDay,
			new Date((day + 2) * 86_400_000)
		);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			throw new SearchLimitError(
				"global_budget",
				secondsUntil((day + 1) * 86_400_000)
			);
		}
		throw error;
	}
}
// Admits one fast-track checkout of a signed-in user, or throws
// PublicWriteLimitError when the hourly budget of that user or the daily
// budget of all users is used up.
export async function admitFastTrackCheckout(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("fast-track-checkout", hash(`user:${userId}`));
}
// Admits one counted share. The identity is the one of the other public
// writes (publicWriteIdentity), nothing here reads a header. Throws
// PublicWriteLimitError when the visitor or the whole day is over budget.
export async function admitShareEvent(identity: string): Promise<void> {
	await admission("share", identity);
}
// Admits one sponsor checkout. The identity is the one of the other public
// writes (publicWriteIdentity), nothing here reads a header.
export async function admitSponsorCheckout(identity: string): Promise<void> {
	await admission("sponsor-checkout", identity);
}
// Deal submits one form link may make in an hour.
export const DEAL_SUBMITS_PER_LINK_PER_HOUR = 5;
// Admits one deal submit of a merchant form link. The link's own budget is
// checked first, so one link can never use up the budget of all callers;
// then the budget per address and across all callers applies. `scope`
// names the link by its contact and campaign, never by the token.
export async function admitDealSubmit(
	scope: string,
	identity: string
): Promise<void> {
	const hour = Math.floor(Date.now() / 3_600_000);
	await reserve(
		`deal-submit:link:${hash(scope)}:${hour}`,
		DEAL_SUBMITS_PER_LINK_PER_HOUR,
		new Date((hour + 2) * 3_600_000)
	);
	await admission("deal-submit", identity);
}
// Admits one lookup of a referral code for the invite route. The identity is
// the one of the other public writes (publicWriteIdentity).
export async function admitReferralVisit(identity: string): Promise<void> {
	await admission("referral-visit", identity);
}
// Admits one attribution attempt of a signed-in user.
export async function admitReferralClaim(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("referral-claim", hash(`user:${userId}`));
}
// Admits one close of the welcome banner by a signed-in user.
export async function admitWelcomeClose(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("welcome-close", hash(`user:${userId}`));
}
<<<<<<< HEAD
// Admits one proposal or undo of the chat agent for a signed-in user.
export async function admitAgentWrite(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("agent-action", hash(`user:${userId}`));
}
// Admits one write of a shared stack (sharing one, or changing one) by a
// signed-in user, or throws PublicWriteLimitError when the user's hourly
// budget or the global daily budget is used up.
export async function admitStackShare(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("stack-share", hash(`user:${userId}`));
}
// Admits one usage sync or one change of the usage switches by a signed-in
// user, or throws PublicWriteLimitError when a budget is used up.
export async function admitUsageWrite(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("usage-write", hash(`user:${userId}`));
=======
// Admits one newsletter request: a subscribe, or a request with a link or
// of a member. The identity is visitorIdentity: each subscribe may send an
// email, so a visitor must not get a new budget by writing a new header,
// and the route passes no account for a subscribe, so a new account is not
// a new budget either. The network is visitorNetwork: a subscribe of an
// IPv6 visitor is also counted for its /48 (the link budget has no such
// count and ignores it). Nothing here reads a header. Unsubscribes and the
// tracking links never come here: an unsubscribe must not be turned away.
export async function admitNewsletterWrite(
	kind: "link" | "subscribe",
	identity: string,
	network: string | null = null
): Promise<void> {
	await admission(`newsletter-${kind}`, identity, network);
>>>>>>> 0a07be3e
}
export type CommunityWriteKind =
	| "post"
	| "comment"
	| "like"
	| "project"
	| "event";
// Admits one community write of a signed-in user, or throws
// PublicWriteLimitError when the user's hourly budget or the global daily
// budget for that kind of write is used up.
export async function admitCommunityWrite(
	kind: CommunityWriteKind,
	userId: string
): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission(`community-${kind}`, hash(`user:${userId}`));
}
// One thing whose opens are counted: an entry, a community post or a story.
export interface ViewTarget {
	// Adds the open to the counters of the thing.
	count: (unique: boolean) => Promise<unknown>;
	// Whether the thing may be counted now (published, visible).
	countable: () => Promise<boolean>;
	// Names the thing in the dedup and uniqueness keys.
	key: string;
	// Whether an open with this dedup key is already stored.
	seen: (dedupKey: string) => Promise<boolean>;
	// Stores the open; a duplicate key error means another request won.
	store: (dedupKey: string) => Promise<unknown>;
}
// Counts one open: at most one per identity per hour, charged to the view
// budget, and unique once per identity per 90 days. False when the thing
// may not be counted.
export async function recordViewOf(
	target: ViewTarget,
	identity: string
): Promise<boolean> {
	const { connectMongo } = await import("@updatenight/db");
	await collections();
	if (!(await target.countable())) {
		return false;
	}
	const dedupKey = hash(
		`${target.key}:${identity}:${Math.floor(Date.now() / 3_600_000)}`
	);
	if (await target.seen(dedupKey)) {
		return true;
	}
	await admission("view", identity);
	try {
		await target.store(dedupKey);
	} catch (error) {
		if (isDuplicateKeyError(error)) {
			return true;
		}
		throw error;
	}
	const mongo = await connectMongo();
	const uniqueness = await mongo.connection
		.getClient()
		.db()
		.collection<{ _id: string; expiresAt: Date }>("public_view_uniqueness")
		.updateOne(
			{ _id: hash(`${target.key}:${identity}`) },
			{ $setOnInsert: { expiresAt: new Date(Date.now() + 7_776_000_000) } },
			{ upsert: true }
		);
	await target.count(Boolean(uniqueness.upsertedCount));
	return true;
}
// The counter update of one open, unique or not.
export const viewIncrement = (unique: boolean) => ({
	$inc: { viewCount: 1, ...(unique ? { uniqueViewCount: 1 } : {}) },
});
export async function recordPublicView(
	entryId: string,
	identity: string,
	userId?: string | null
): Promise<boolean> {
	entryIdSchema.parse(entryId);
	const { Entry, View } = await import("@updatenight/db");
	const published = { _id: entryId, status: "published" };
	return recordViewOf(
		{
			key: entryId.toLowerCase(),
			countable: async () => Boolean(await Entry.exists(published)),
			seen: async (dedupKey) => Boolean(await View.exists({ dedupKey })),
			store: (dedupKey) =>
				View.create({
					entryId,
					userId: userId ?? null,
					ipHash: identity,
					dedupKey,
				}),
			count: (unique) => Entry.updateOne(published, viewIncrement(unique)),
		},
		identity
	);
}
export async function submitPublicUpdate(
	input: z.input<typeof updateRequestInput>,
	identity: string
) {
	const body = updateRequestInput.parse(input);
	const { Entry, UpdateRequest } = await import("@updatenight/db");
	await collections();
	if (!(await Entry.exists({ _id: body.entryId, status: "published" }))) {
		return false;
	}
	await admission("request", identity);
	await UpdateRequest.create({
		...body,
		reasons: [...new Set(body.reasons)],
		comment: body.comment?.trim() || undefined,
	});
	return true;
}
export async function submitPublicTool(
	input: z.input<typeof toolRequestInput>,
	userId: string,
	orgId?: string
) {
	if (!userId) {
		throw new Error("Authentication required");
	}
	const body = toolRequestInput.parse(input);
	await admission("request", hash(`user:${userId}`));
	const { ToolRequest } = await import("@updatenight/db");
	return ToolRequest.create({ ...body, userId, orgId, status: "pending" });
}
