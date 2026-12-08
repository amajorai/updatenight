/**
 * The Resend client of one key, for every sender of Update Night that does
 * not use the account mail's client (client.ts, made from RESEND_KEY when
 * the server starts). The newsletter makes its client here only when it has
 * a key, so a server without one never builds a client.
 */
import { Resend } from "resend";

/** What a sender needs of the client; the tests pass a fake of it. */
export interface ResendClient {
	emails: Pick<Resend["emails"], "send">;
}

/** An error Resend answered: its code name, its status and its text. */
export interface ResendSendError {
	message?: string;
	name: string;
	statusCode?: number;
}

export function resendClient(apiKey: string): ResendClient {
	return new Resend(apiKey);
}
