/**
 * Outreach delivery feedback and received replies, mounted at
 * /api/outreach/webhooks. Every feed is verified before anything is
 * read: useSend's HMAC signature, SNS's signed messages from the allowed
 * topics only, and the HMAC signature of our Cloudflare Email Worker, which
 * posts the raw replies (docs/ops/outreach-mail.md). A route whose secret is not set refuses every call.
 * Bounces and complaints suppress at once and run the auto-pause check.
 */

import type { OutreachRuntimeConfig } from "@updatenight/scraper/outreach/config";
import {
	applyFeedback,
	feedbackFromUseSend,
	sesFeedback,
} from "@updatenight/scraper/outreach/feedback";
import {
	type InboundSource,
	ingestReceived,
	sesReceived,
} from "@updatenight/scraper/outreach/inbound";
import {
	freshMailTimestamp,
	inboundMailId,
	MAIL_SIGNATURE_HEADER,
	MAIL_TIMESTAMP_HEADER,
	readMailBody,
	verifyMailSignature,
} from "@updatenight/scraper/outreach/inbound-mail";
import { noteSentMailId } from "@updatenight/scraper/outreach/mail-match";
import {
	confirmSnsSubscription,
	fetchPemCertificate,
} from "@updatenight/scraper/outreach/page-reader";
import {
	createSnsVerifier,
	isSnsSubscribeUrl,
	type SnsVerdict,
} from "@updatenight/scraper/outreach/sns";
import type { OutreachStore } from "@updatenight/scraper/outreach/store";
import { verifyUseSendSignature } from "@updatenight/scraper/outreach/usesend";
import { Hono } from "hono";
import { outreachConfig } from "../lib/outreach/runtime.ts";
import type { AppEnv } from "../types.ts";

const MAX_BODY_CHARS = 512 * 1024;

export interface OutreachWebhookDeps {
	config(): OutreachRuntimeConfig;
	confirmSubscription(url: string): Promise<void>;
	inbound(config: OutreachRuntimeConfig): InboundSource | null;
	now(): Date;
	store(): Promise<OutreachStore>;
	verifySns(
		config: OutreachRuntimeConfig
	): (body: string, now: Date) => Promise<SnsVerdict>;
}

function s3Inbound(config: OutreachRuntimeConfig): InboundSource | null {
	const inbox = config.inbox;
	if (!inbox) {
		return null;
	}
	return {
		async readObject(location) {
			if (location.bucket !== inbox.bucket) {
				throw new Error("Received mail is not in the outreach inbox bucket");
			}
			const { GetObjectCommand, S3Client } = await import("@aws-sdk/client-s3");
			const client = new S3Client({
				region: inbox.region,
				...(inbox.credentials ? { credentials: inbox.credentials } : {}),
			});
			const result = await client.send(
				new GetObjectCommand({ Bucket: location.bucket, Key: location.key })
			);
			if (!result.Body) {
				throw new Error("Received mail object is empty");
			}
			return await result.Body.transformToByteArray();
		},
	};
}

let cachedVerifier: {
	key: string;
	verify: (body: string, now: Date) => Promise<SnsVerdict>;
} | null = null;

const defaultDeps: OutreachWebhookDeps = {
	config: () => outreachConfig(),
	confirmSubscription: confirmSnsSubscription,
	inbound: s3Inbound,
	now: () => new Date(),
	async store() {
		const { mongoOutreachStore } = await import(
			"../lib/outreach/mongo-store.ts"
		);
		return mongoOutreachStore();
	},
	verifySns(config) {
		// One verifier per topic list, so its certificate cache is kept.
		const key = config.snsTopicArns.join(",");
		if (cachedVerifier?.key !== key) {
			cachedVerifier = {
				key,
				verify: createSnsVerifier({
					allowedTopics: config.snsTopicArns,
					fetchCert: fetchPemCertificate,
				}),
			};
		}
		return cachedVerifier.verify;
	},
};

/** Mail that came inline never reads the bucket. */
const NO_BUCKET: InboundSource = {
	readObject: () => Promise.reject(new Error("no inbox")),
};

interface WebhookAnswer {
	body: Record<string, unknown>;
	status: 200 | 503;
}

/** A verified SES notification: a bounce or complaint, or a received reply. */
async function handleSesNotification(
	deps: OutreachWebhookDeps,
	config: OutreachRuntimeConfig,
	notification: unknown,
	now: Date
): Promise<WebhookAnswer> {
	const store = await deps.store();
	await noteSentMailId(store, notification);
	const feedback = sesFeedback(notification);
	if (feedback) {
		const result = await applyFeedback(store, feedback, now);
		return { status: 200, body: { ok: true, ...result } };
	}
	const received = sesReceived(notification);
	if (!received) {
		return { status: 200, body: { ok: true, ignored: true } };
	}
	const inbound = deps.inbound(config);
	if (received.kind === "s3" && !inbound) {
		await store.logEvent(
			"inbound-dropped",
			"reply in S3 but the inbox bucket is not set"
		);
		return { status: 503, body: { error: "Inbox not configured" } };
	}
	const result = await ingestReceived(
		{
			now,
			source: inbound ?? NO_BUCKET,
			store,
		},
		received
	);
	return {
		status: 200,
		body: { ok: true, status: result.status, category: result.category },
	};
}

/** A verified mail from the Email Worker; a mail sent twice counts once. */
async function handleWorkerMail(
	deps: OutreachWebhookDeps,
	raw: Uint8Array,
	now: Date
): Promise<WebhookAnswer> {
	const store = await deps.store();
	const inboundId = inboundMailId(raw);
	try {
		const result = await ingestReceived(
			{ now, source: NO_BUCKET, store },
			{ inboundId, kind: "inline", raw, spam: false, virus: false }
		);
		return {
			status: 200,
			body: { ok: true, status: result.status, category: result.category },
		};
	} catch (error) {
		// The same mail arrived twice at one time: the other post stored it.
		if (await store.findReplyByInboundId(inboundId)) {
			return {
				status: 200,
				body: { ok: true, status: "duplicate", category: null },
			};
		}
		throw error;
	}
}

export function createOutreachWebhooks(
	deps: OutreachWebhookDeps = defaultDeps
) {
	const route = new Hono<AppEnv>();

	// useSend: email.bounced, email.complained and email.delivered.
	route.post("/usesend", async (c) => {
		const config = deps.config();
		if (!config.usesendWebhookSecret) {
			return c.json({ error: "Not configured" }, 503);
		}
		const raw = await c.req.text();
		if (raw.length > MAX_BODY_CHARS) {
			return c.json({ error: "Too large" }, 413);
		}
		const valid = verifyUseSendSignature({
			body: raw,
			now: deps.now().getTime(),
			secret: config.usesendWebhookSecret,
			signature: c.req.header("x-usesend-signature") ?? null,
			timestamp: c.req.header("x-usesend-timestamp") ?? null,
		});
		if (!valid) {
			return c.json({ error: "Bad signature" }, 401);
		}
		let envelope: unknown;
		try {
			envelope = JSON.parse(raw);
		} catch {
			return c.json({ error: "Bad body" }, 400);
		}
		const event = feedbackFromUseSend(envelope);
		if (!event) {
			return c.json({ ok: true, ignored: true });
		}
		const result = await applyFeedback(await deps.store(), event, deps.now());
		return c.json({ ok: true, ...result });
	});

	// SES through SNS: bounces, complaints and received replies.
	route.post("/ses", async (c) => {
		const config = deps.config();
		if (config.snsTopicArns.length === 0) {
			return c.json({ error: "Not configured" }, 503);
		}
		const raw = await c.req.text();
		if (raw.length > MAX_BODY_CHARS) {
			return c.json({ error: "Too large" }, 413);
		}
		const now = deps.now();
		const verdict = await deps.verifySns(config)(raw, now);
		if (!verdict.ok) {
			return c.json({ error: "Not verified" }, 401);
		}
		const message = verdict.message;
		if (message.Type === "SubscriptionConfirmation") {
			if (!(message.SubscribeURL && isSnsSubscribeUrl(message.SubscribeURL))) {
				return c.json({ error: "Bad subscribe URL" }, 400);
			}
			await deps.confirmSubscription(message.SubscribeURL);
			return c.json({ ok: true, confirmed: true });
		}
		if (message.Type !== "Notification") {
			return c.json({ ok: true, ignored: true });
		}
		let notification: unknown;
		try {
			notification = JSON.parse(message.Message);
		} catch {
			return c.json({ ok: true, ignored: true });
		}
		const answer = await handleSesNotification(deps, config, notification, now);
		return c.json(answer.body, answer.status);
	});

	// Our Cloudflare Email Worker: the raw bytes of one received reply. The
	// time and the size are checked before the body is held in memory.
	route.post("/mail", async (c) => {
		const secret = deps.config().inboundSecret;
		if (!secret) {
			return c.json({ error: "Not configured" }, 503);
		}
		const now = deps.now();
		const timestamp = c.req.header(MAIL_TIMESTAMP_HEADER);
		if (!freshMailTimestamp(timestamp, now)) {
			return c.json({ error: "Bad signature" }, 401);
		}
		const raw = await readMailBody(c.req.raw);
		if (!raw) {
			return c.json({ error: "Too large" }, 413);
		}
		const valid = verifyMailSignature({
			body: raw,
			secret,
			signature: c.req.header(MAIL_SIGNATURE_HEADER),
			timestamp,
		});
		if (!valid) {
			return c.json({ error: "Bad signature" }, 401);
		}
		const answer = await handleWorkerMail(deps, raw, now);
		return c.json(answer.body, answer.status);
	});

	return route;
}

export const outreachWebhooks = createOutreachWebhooks();
