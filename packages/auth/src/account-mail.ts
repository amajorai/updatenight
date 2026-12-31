import { APIError } from "better-auth/api";

// The sign-in library's mails about an account, and what a member reads when
// one did not go out. The mail package never throws for a mail that failed: it
// answers with the status "failed", so that answer has to be read here.

/** The error code of a request whose email did not go out. */
export const EMAIL_NOT_SENT_CODE = "EMAIL_NOT_SENT";

export const EMAIL_NOT_SENT_WORDS = {
	invitation:
		"The invitation email could not be sent, so nobody was invited. Try again in a moment.",
	verification: "The email could not be sent. Try again in a moment.",
} as const;

/** What a send answers; "skipped" is a server without a mail key (local). */
interface SendAnswer {
	status: "failed" | "sent" | "skipped";
}

function notSent(message: string): APIError {
	return new APIError("SERVICE_UNAVAILABLE", {
		code: EMAIL_NOT_SENT_CODE,
		message,
	});
}

function logFailure(what: string, error: unknown): void {
	console.error(
		`[auth] ${what}: ${error instanceof Error ? error.name : "error"}`
	);
}

/** Sends one mail and says whether it failed, by its answer or by a throw. */
async function failed(send: () => Promise<SendAnswer>): Promise<boolean> {
	try {
		return (await send()).status === "failed";
	} catch (error) {
		logFailure("mail not sent", error);
		return true;
	}
}

interface InvitationMail {
	invitation: { id: string };
}

/**
 * The invitation mail of a team. better-auth logs an error of
 * sendInvitationEmail and still answers that the invitation was made, so the
 * failure is kept and told from the hook that runs right after it with the
 * same invitation. The invitation is taken back first: a pending one would
 * refuse the next try for the same address.
 */
export function invitationMail<Data extends InvitationMail>(deps: {
	cancel: (invitationId: string) => Promise<unknown>;
	send: (data: Data) => Promise<SendAnswer>;
}) {
	const unsent = new WeakSet<object>();
	return {
		afterCreateInvitation: async ({ invitation }: InvitationMail) => {
			if (!unsent.has(invitation)) {
				return;
			}
			try {
				await deps.cancel(invitation.id);
			} catch (error) {
				logFailure("unsent invitation not taken back", error);
			}
			throw notSent(EMAIL_NOT_SENT_WORDS.invitation);
		},
		sendInvitationEmail: async (data: Data) => {
			if (await failed(() => deps.send(data))) {
				unsent.add(data.invitation);
			}
		},
	};
}

/**
 * The verification mail. Only the signed-in owner of the account is told that
 * it failed: POST /send-verification-email also takes any address without a
 * session, and there an error would say that the address has an account.
 */
export function verificationMail(deps: {
	send: (email: string, url: string) => Promise<SendAnswer>;
	signedInUserId: (headers: Headers) => Promise<string | undefined>;
}) {
	return async (
		{ url, user }: { url: string; user: { email: string; id: string } },
		request?: Request
	): Promise<void> => {
		if (!(await failed(() => deps.send(user.email, url)))) {
			return;
		}
		if (request && (await deps.signedInUserId(request.headers)) === user.id) {
			throw notSent(EMAIL_NOT_SENT_WORDS.verification);
		}
	};
}
