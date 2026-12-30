import { ANON_QUOTAS } from "@updatenight/config";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { UPDATE_REQUEST_REASONS } from "@updatenight/types";
import { TOOL_REQUEST_KINDS } from "@updatenight/types/tool-request";
import { z } from "zod";
import { callerAddress } from "./caller-address.ts";
import { urlKey } from "./tool-request-dedupe.ts";
import { requestDraft } from "./tool-request-state.ts";
import {
	admission,
	collections,
	hash,
	PublicWriteLimitError,
	reserve,
} from "./write-budgets.ts";

export {
	PublicWriteLimitError,
	visitorIdentity,
	visitorNetwork,
} from "./write-budgets.ts";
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
	name: z.string().trim().max(80).optional(),
	kind: z.enum(TOOL_REQUEST_KINDS).optional(),
});
// Who a public write is counted for: the account when signed in, otherwise
// the visitor's address (caller-address.ts), also on a route the web server
// calls on behalf of a visitor.
export function publicWriteIdentity(
	headers: Headers,
	userId?: string | null
): string {
	return hash(
		userId
			? `user:${userId}`
			: `ip:${callerAddress(headers, () => forwardedHint(headers))}`
	);
}
// The address a request without a signature names. Only a fairness hint: the
// global budgets hold whatever it says. Used while the web server does not
// sign (VISITOR_ADDRESS_SECRET), so its visitors never share one budget.
function forwardedHint(headers: Headers): string {
	const address =
		headers.get("x-forwarded-for")?.split(",")[0] ??
		headers.get("x-real-ip") ??
		"unknown";
	return address.trim().slice(0, 200);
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
// The same for the checkout of a paid launch day.
export async function admitLaunchCheckout(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("launch-checkout", hash(`user:${userId}`));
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
// Admits one deal submit of a merchant form link or of a signed-in member.
// The link's own budget is checked first, so one link can never use up the
// budget of all callers; then the budget per caller and across all callers
// applies. `scope` names the link by its contact and campaign, never by the
// token, or the member by its account and campaign.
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
// Admits one join (or retry) of the Pro Discord group by a signed-in user.
export async function admitProDiscordJoin(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("pro-discord-join", hash(`user:${userId}`));
}
// Admits one usage sync or one change of the usage switches by a signed-in
// user, or throws PublicWriteLimitError when a budget is used up.
export async function admitUsageWrite(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("usage-write", hash(`user:${userId}`));
}
// Admits one change of the linked accounts, or one more try of a copy, by a
// signed-in user, or throws PublicWriteLimitError when a budget is used up.
export async function admitSocialLinkWrite(userId: string): Promise<void> {
	if (!userId) {
		throw new Error("Authentication required");
	}
	await admission("social-link", hash(`user:${userId}`));
}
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
}
export type CommunityWriteKind =
	| "post"
	| "comment"
	| "like"
	| "project"
	| "event"
	| "follow"
	| "draft"
	| "import"
	| "launch"
	| "todo"
	| "upload"
	| "edit";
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
/** Someone looking at a page does not change its "Updated" date. */
export const VIEW_WRITE = { timestamps: false };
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
			count: (unique) =>
				Entry.updateOne(published, viewIncrement(unique), VIEW_WRITE),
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
	// The first draft comes from the request, so an admin can approve it
	// even when the AI check never runs.
	return ToolRequest.create({
		...body,
		urlKey: urlKey(body.url),
		draft: requestDraft(body),
		draftSource: "request",
		userId,
		orgId,
		status: "pending",
	});
}
