/**
 * Approved replies from the inbox. GTM (staff or admin) picks one of
 * GTM's approved replies (REPLIES.md R1 to R6), may edit the filled-in
 * text, and sends it in the thread through useSend with the same sender.
 * The edited text passes the same template rules as every other email.
 * A suppressed address gets nothing, except the one R4 answer to "where
 * did you get my address".
 */
import { maskAddresses } from "./address.ts";
import type { OutreachRuntimeConfig } from "./config.ts";
import type { OutreachDirectory } from "./directory.ts";
import { killSwitchReason } from "./kill-switch.ts";
import { OPT_OUT_MISSING_REASON, optOutHeaders } from "./opt-out.ts";
import { checkRendered } from "./render-check.ts";
import type { InboxReply, OutreachStore } from "./store.ts";
import { type Rendered, renderReply, targetFillIns } from "./templates.ts";
import type { ReplyId } from "./templates-data.ts";
import type { OutreachTarget } from "./types.ts";
import type { MailProvider } from "./usesend.ts";

const RE_PREFIX_RE = /^re:\s*/i;
const MAX_REPLY_SUBJECT = 200;
const CRLF_RE = /\r\n/g;

export interface ReplyDeps {
	config: OutreachRuntimeConfig;
	directory: OutreachDirectory;
	now: Date;
	provider: MailProvider | null;
	store: OutreachStore;
}

export function replySubject(subject: string): string {
	const clean = subject.trim().replace(RE_PREFIX_RE, "");
	return `Re: ${clean || "Update Night"}`.slice(0, MAX_REPLY_SUBJECT);
}

async function replyContext(
	deps: ReplyDeps,
	replyId: string
): Promise<
	| { ok: true; reply: InboxReply; target: OutreachTarget }
	| { ok: false; reason: string }
> {
	const reply = await deps.store.getReply(replyId);
	if (!reply) {
		return { ok: false, reason: "reply not found" };
	}
	const target = reply.targetId
		? await deps.store.getTarget(reply.targetId)
		: null;
	if (!(target && target.emailHash === reply.fromHash)) {
		return {
			ok: false,
			reason:
				"the sender is not a contacted address; Jia Wei answers this one by hand",
		};
	}
	return { ok: true, reply, target };
}

/** R1 only goes once the listing exists and is published. */
async function listingReady(
	deps: ReplyDeps,
	target: OutreachTarget
): Promise<boolean> {
	if (!target.listingUrl) {
		return false;
	}
	const entry = await deps.directory.entryByListingUrl(target.listingUrl);
	return Boolean(entry?.published);
}

/** The filled-in approved reply, for the inbox preview. */
export async function previewReply(
	deps: ReplyDeps,
	input: { replyId: string; templateId: ReplyId }
): Promise<Rendered> {
	const context = await replyContext(deps, input.replyId);
	if (!context.ok) {
		return { ok: false, reason: context.reason, templateId: input.templateId };
	}
	if (
		input.templateId === "R1" &&
		!(await listingReady(deps, context.target))
	) {
		return {
			ok: false,
			reason: "add the listing first: the target has no published listing",
			templateId: input.templateId,
		};
	}
	return renderReply(
		input.templateId,
		context.target,
		{ siteUrl: deps.config.publicSiteUrl },
		replySubject(context.reply.subject)
	);
}

export type ReplySendResult =
	| { ok: true; providerId: string }
	| { ok: false; reason: string };

/** Sends one approved reply in its thread. */
export async function sendApprovedReply(
	deps: ReplyDeps,
	input: {
		actorId: string;
		/** The edited text; null sends the template as filled in. */
		body: string | null;
		replyId: string;
		templateId: ReplyId;
	}
): Promise<ReplySendResult> {
	const switched = killSwitchReason(deps.config, await deps.store.getState());
	if (switched) {
		return { ok: false, reason: switched };
	}
	if (!deps.provider) {
		return { ok: false, reason: "useSend secrets are not set" };
	}
	if (!deps.config.optOut) {
		return { ok: false, reason: OPT_OUT_MISSING_REASON };
	}
	const preview = await previewReply(deps, input);
	if (!preview.ok) {
		return { ok: false, reason: preview.reason };
	}
	const context = await replyContext(deps, input.replyId);
	if (!context.ok) {
		return { ok: false, reason: context.reason };
	}
	const { reply, target } = context;
	if (reply.answeredAt) {
		return { ok: false, reason: "this reply was already answered" };
	}
	const suppressed = await deps.store.isSuppressed(
		target.emailHash,
		target.domain
	);
	if (suppressed && input.templateId !== "R4") {
		return { ok: false, reason: "the address is suppressed; only R4 may go" };
	}
	const body = (input.body ?? preview.body).replace(CRLF_RE, "\n").trim();
	const footer =
		targetFillIns(target, { siteUrl: deps.config.publicSiteUrl }).footer ?? "";
	const problems = checkRendered({
		body,
		footer,
		kind: "reply",
		subject: preview.subject,
	});
	if (problems.length > 0) {
		return { ok: false, reason: problems.join("; ") };
	}
	const headers = optOutHeaders(deps.config, target.id);
	if (reply.messageIdHeader) {
		headers["In-Reply-To"] = reply.messageIdHeader;
		headers.References = [reply.references, reply.messageIdHeader]
			.filter(Boolean)
			.join(" ");
	}
	try {
		const { providerId } = await deps.provider.send({
			from: deps.config.sender.from,
			replyTo: deps.config.sender.address,
			to: target.email,
			subject: preview.subject,
			text: body,
			headers,
			inReplyToId: null,
			idempotencyKey: `outreach-reply-${reply.id}`,
		});
		await deps.store.insertMessage({
			targetId: target.id,
			kind: "reply",
			segment: target.segment,
			templateId: input.templateId,
			toHash: target.emailHash,
			toMasked: target.emailMasked,
			domain: target.domain,
			subject: preview.subject,
			status: "sent",
			providerId,
			sentAt: deps.now,
			sentBy: input.actorId,
		});
		await deps.store.updateReply(reply.id, {
			answeredAt: deps.now,
			answeredWith: input.templateId,
			handled: true,
			handledBy: input.actorId,
		});
		await deps.store.logEvent(
			"reply-sent",
			`${input.templateId} to ${target.emailMasked}${input.body ? " (edited)" : ""}`,
			input.actorId
		);
		return { ok: true, providerId };
	} catch (error) {
		const detail = maskAddresses(
			error instanceof Error ? error.message : String(error)
		).slice(0, 200);
		await deps.store.logEvent("reply-failed", detail, input.actorId);
		return { ok: false, reason: `send failed: ${detail}` };
	}
}
