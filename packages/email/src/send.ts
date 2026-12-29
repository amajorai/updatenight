import { env } from "@updatenight/env/server";
import {
	type DeliveryResult,
	EmailDeliveryError,
	sendWithUseSend,
	type UseSendConfig,
} from "./provider.ts";
import type { RenderedEmail } from "./render.ts";

/** What a caller may say about one send. */
export interface SendOptions {
	/**
	 * A stable key for this mail, for example `verify:<userId>:<tokenHash>`.
	 * Each sender has a default built from its inputs (hashed when they carry
	 * a link or token); pass one when the caller knows a better identity.
	 */
	idempotencyKey?: string;
}

/** The useSend settings of this process, read from the server env. */
export function readUseSendConfig(): UseSendConfig {
	return {
		apiKey: env.USESEND_API_KEY,
		from: env.EMAIL_FROM,
		replyTo: env.EMAIL_REPLY_TO,
		url: env.USESEND_URL,
	};
}

/** What a send came to: sent, skipped without a key, or failed. */
export type SendResult =
	| DeliveryResult
	| { reason: string; status: "failed"; statusCode: number | null };

/**
 * Send one rendered mail to one address through useSend. It never throws on
 * a refusal or a failed delivery: as with the Resend client before it, mail
 * must not break sign-up, verification or a webhook. The provider has logged
 * the failure (template and domain only); the result says what happened.
 */
export async function deliver(
	to: string,
	email: RenderedEmail,
	meta: {
		/** Extra headers of the mail itself, such as List-Unsubscribe. */
		headers?: Record<string, string>;
		idempotencyKey: string;
		template: string;
	}
): Promise<SendResult> {
	try {
		return await sendWithUseSend(
			{
				...(meta.headers ? { headers: meta.headers } : {}),
				html: email.html,
				idempotencyKey: meta.idempotencyKey,
				subject: email.subject,
				template: meta.template,
				text: email.text,
				to,
			},
			readUseSendConfig()
		);
	} catch (error) {
		if (error instanceof EmailDeliveryError) {
			return {
				reason: error.message,
				status: "failed",
				statusCode: error.status,
			};
		}
		throw error;
	}
}
