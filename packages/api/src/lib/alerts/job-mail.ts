import type { sendJobAlert } from "@updatenight/email";
import { emailAlertsConfig, jobMailsOn } from "./config.ts";
import { type MailOneDeps, mailOne } from "./email.ts";
import type { SendOutcome } from "./messages.ts";
import { readAlertAccount, readEmailOff } from "./store.ts";

/**
 * The mail about a new job that fits a member who is open to work. It has
 * its own switch on the server (JOB_ALERT_EMAILS_ENABLED, off by default) and
 * the same rules as the other alert mails: a confirmed address, not turned
 * off by the member, and a signed link that turns it off.
 */

export interface JobMailDeps extends MailOneDeps {
	sendJob: typeof sendJobAlert;
}

// The mail code reads the server settings when it loads, so it loads with
// the first mail.
const defaultDeps: JobMailDeps = {
	config: () => (jobMailsOn() ? emailAlertsConfig() : null),
	log: (line) => console.warn(line),
	readAccount: readAlertAccount,
	readEmailOff,
	sendJob: async (...args) =>
		(await import("@updatenight/email")).sendJobAlert(...args),
};

export interface JobMail {
	companyName: string;
	jobId: string;
	ownerId: string;
	/** Why the job fits, one line each. */
	reasons: string[];
	slug: string;
	title: string;
}

/** Mails a member about a new job that fits them. Never throws. */
export function mailJob(
	input: JobMail,
	deps: JobMailDeps = defaultDeps
): Promise<SendOutcome> {
	return mailOne("job", input.ownerId, deps, (to, wayOut) =>
		deps.sendJob(
			{
				companyName: input.companyName,
				reasons: input.reasons,
				slug: input.slug,
				title: input.title,
				to,
				wayOut,
			},
			{ idempotencyKey: `job:${input.jobId}:${input.ownerId}` }
		)
	);
}
