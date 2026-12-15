// Sends one post to the chosen accounts through Treg and records the result
// of each, sent or failed with the reason, so the page can show it.

import type {
	SocialDispatchRecord,
	SocialDispatchResultRecord,
	TregAccountTarget,
} from "@updatenight/db/social-treg";
import { resolveTregAuth, type TregServiceDeps } from "./auth.ts";
import {
	TregApiError,
	type TregClient,
	type TregConnection,
} from "./client.ts";
import {
	buildPostCall,
	instagramPublishCall,
	POSTIZ_CHANNELS_CALL,
	postizChannelType,
	postResultFrom,
	type TregPostCall,
} from "./platforms.ts";
import { errorMessageFrom, type TregCallResult } from "./types.ts";

/** The most one call may cost; X charges $0.20 for a post with a link. */
const MAX_CALL_COST_USD = 0.5;

export interface PostRequest {
	accountIds: string[];
	linkUrl: string;
	mediaUrl: string;
	text: string;
}

function httpsUrl(raw: string, what: string): string | null {
	const clean = raw.trim();
	if (!clean) {
		return null;
	}
	try {
		const url = new URL(clean);
		if (url.protocol === "https:" && !url.username && !url.password) {
			return url.toString();
		}
	} catch {
		// Answered below.
	}
	throw new TregApiError(400, `The ${what} must be an https link.`);
}

interface SendContext {
	client: TregClient;
	connections: TregConnection[] | string | null;
	linkUrl: string | null;
	mediaUrl: string | null;
	orgSlug: string | null;
	text: string;
	token: string;
}

class AccountFailure extends Error {
	readonly costUsd: number | null;
	constructor(message: string, costUsd: number | null = null) {
		super(message);
		this.costUsd = costUsd;
	}
}

function addCost(a: number | null, b: number | null): number | null {
	return a === null && b === null ? null : (a ?? 0) + (b ?? 0);
}

async function call(
	ctx: SendContext,
	planned: TregPostCall,
	costSoFar: number | null
): Promise<TregCallResult> {
	const result = await ctx.client.callTool({
		token: ctx.token,
		orgSlug: ctx.orgSlug,
		endpointId: planned.endpointId,
		method: planned.method,
		...(planned.query ? { query: planned.query } : {}),
		...(planned.body ? { body: planned.body } : {}),
		...(planned.headers ? { headers: planned.headers } : {}),
		maxCostUsd: MAX_CALL_COST_USD,
	});
	if (!result.ok) {
		const who = result.refused ? "Treg" : "The network";
		throw new AccountFailure(
			errorMessageFrom(result.data, `${who} answered ${result.status}.`),
			addCost(costSoFar, result.costUsd)
		);
	}
	return result;
}

/** The page, author or channel id to post to, from the account or its link. */
function targetRef(ctx: SendContext, account: TregAccountTarget): string {
	if (account.tregConnectionId === null) {
		return account.resourceRef;
	}
	if (typeof ctx.connections === "string") {
		throw new AccountFailure(ctx.connections);
	}
	const link = ctx.connections?.find(
		(item) => item.id === account.tregConnectionId
	);
	if (!link) {
		throw new AccountFailure(
			"The Treg link of this account is gone. Link it again."
		);
	}
	if (link.provider !== account.platform) {
		throw new AccountFailure("The Treg link is for another network.");
	}
	return account.resourceRef || link.resourceRef || "";
}

async function sendOne(
	ctx: SendContext,
	account: TregAccountTarget
): Promise<
	Omit<
		SocialDispatchResultRecord,
		"accountId" | "label" | "platform" | "sentAt"
	>
> {
	const resourceRef = targetRef(ctx, account);
	let cost: number | null = null;
	let channelType: string | null = null;
	if (account.platform === "postiz" && resourceRef) {
		const channels = await call(ctx, POSTIZ_CHANNELS_CALL, cost);
		cost = addCost(cost, channels.costUsd);
		channelType = postizChannelType(channels.data, resourceRef);
	}
	const built = buildPostCall({
		platform: account.platform,
		text: ctx.text,
		defaultSuffix: account.defaultSuffix,
		maxLength: account.maxLength,
		resourceRef,
		linkUrl: ctx.linkUrl,
		mediaUrl: ctx.mediaUrl,
		postizChannelType: channelType,
	});
	if (!built.ok) {
		throw new AccountFailure(built.error, cost);
	}
	let result = await call(ctx, built.call, cost);
	cost = addCost(cost, result.costUsd);
	if (account.platform === "instagram") {
		const container = postResultFrom("instagram", "", result).externalId;
		if (!container) {
			throw new AccountFailure("Instagram did not stage the post.", cost);
		}
		result = await call(
			ctx,
			instagramPublishCall(resourceRef, container),
			cost
		);
		cost = addCost(cost, result.costUsd);
	}
	const posted = postResultFrom(account.platform, account.handle, result);
	return {
		status: "sent",
		externalId: posted.externalId,
		externalUrl: posted.externalUrl,
		error: null,
		costUsd: cost,
	};
}

async function loadConnections(
	client: TregClient,
	token: string,
	orgSlug: string | null
): Promise<TregConnection[] | string> {
	try {
		return await client.listConnections(token, orgSlug);
	} catch (error) {
		if (error instanceof TregApiError) {
			return error.message;
		}
		throw error;
	}
}

export async function sendPost(
	deps: TregServiceDeps,
	actorId: string,
	input: PostRequest
): Promise<SocialDispatchRecord> {
	const [store, settings] = await Promise.all([deps.store(), deps.settings()]);
	const { auth, config } = await resolveTregAuth(store, settings);
	if (!auth.token) {
		throw new TregApiError(400, auth.problem ?? "Sign in to Treg first.");
	}
	const linkUrl = httpsUrl(input.linkUrl, "link");
	const mediaUrl = httpsUrl(input.mediaUrl, "image link");
	const chosen = new Set(input.accountIds);
	const targets = config.accounts.filter(
		(account) => chosen.has(account.id) && account.enabled
	);
	if (targets.length === 0) {
		throw new TregApiError(400, "Choose at least one account that is on.");
	}
	const client = deps.clientFor(auth.baseUrl);
	const needsLinks = targets.some((t) => t.tregConnectionId !== null);
	const ctx: SendContext = {
		client,
		token: auth.token,
		orgSlug: auth.orgSlug,
		text: input.text.trim(),
		linkUrl,
		mediaUrl,
		connections: needsLinks
			? await loadConnections(client, auth.token, auth.orgSlug)
			: null,
	};
	const results = await Promise.all(
		targets.map(async (account): Promise<SocialDispatchResultRecord> => {
			const who = {
				accountId: account.id,
				platform: account.platform,
				label: account.label,
			};
			try {
				return { ...who, ...(await sendOne(ctx, account)), sentAt: new Date() };
			} catch (error) {
				if (
					!(error instanceof AccountFailure || error instanceof TregApiError)
				) {
					throw error;
				}
				return {
					...who,
					status: "failed",
					externalId: null,
					externalUrl: null,
					error: error.message,
					costUsd: error instanceof AccountFailure ? error.costUsd : null,
					sentAt: new Date(),
				};
			}
		})
	);
	const dispatch = await store.recordDispatch({
		actorId,
		text: ctx.text,
		linkUrl,
		mediaUrl,
		results,
	});
	await store.logAudit(actorId, "admin_socials.post", {
		dispatchId: dispatch.id,
		accounts: targets.length,
		sent: results.filter((result) => result.status === "sent").length,
	});
	return dispatch;
}
