import { serverStop } from "@updatenight/config/server-stop";

/**
 * Starts the newsletter tick inside the API server (see
 * packages/scraper/src/newsletter/scheduler.ts). Nothing is loaded unless
 * NEWSLETTER_ENABLED or NEWSLETTER_SEND_ENABLED is set, so a server without
 * them starts as before. Only the server that holds the newsletter lease in
 * the database acts on a tick, so two replicas never send twice.
 *
 * Failures reach the team: a failed tick or an overdue send emails the team
 * inbox (sendTeamNotice, on useSend), at most once per ALERT_REPEAT_MS for the
 * same subject. A production server whose public newsletter pages are on
 * but whose schedule is off says so at start, in the log and to the team:
 * that is how the weekly of 19 Dec 2026 was missed without a word (#276).
 */

type Env = Record<string, string | undefined>;

/** How long the same alert waits before it goes out again. */
export const ALERT_REPEAT_MS = 6 * 60 * 60 * 1000;

const NEWSLETTER_LOG = (line: string) => console.info(`[newsletter] ${line}`);

/**
 * Sends team alerts, each subject at most once per ALERT_REPEAT_MS. One that
 * could not be sent does not count, so the next tick tries again.
 */
export function teamAlerter(deps: {
	log: (line: string) => void;
	now?: () => number;
	send: (notice: { subject: string; text: string }) => Promise<void>;
}): (subject: string, text: string) => void {
	const last = new Map<string, number>();
	const now = deps.now ?? Date.now;
	return (subject, text) => {
		const at = now();
		const before = last.get(subject);
		if (before !== undefined && at - before < ALERT_REPEAT_MS) {
			return;
		}
		last.set(subject, at);
		deps
			.send({ subject: `[Update Night] ${subject}`, text })
			.then(() => deps.log(`team alert sent: ${subject}`))
			.catch((error: unknown) => {
				if (last.get(subject) === at) {
					last.delete(subject);
				}
				const message = error instanceof Error ? error.message : String(error);
				deps.log(`team alert NOT sent (${subject}): ${message.slice(0, 200)}`);
			});
	};
}

async function sendNotice(notice: {
	subject: string;
	text: string;
}): Promise<void> {
	const { sendTeamNotice } = await import("@updatenight/email");
	await sendTeamNotice(notice);
}

const defaultAlert = teamAlerter({ log: NEWSLETTER_LOG, send: sendNotice });

/** Whether a switch is set at all (its value is checked by the scheduler). */
function isSet(source: Env, name: string): boolean {
	return Boolean(source[name]?.trim());
}

/**
 * Why the schedule is off on a server that should send, or null. Only a
 * production server with the public newsletter pages on is expected to send.
 */
export function scheduleOffWarning(source: Env): string | null {
	if (source.NODE_ENV !== "production") {
		return null;
	}
	if (source.NEWSLETTER_PUBLIC_ENABLED?.trim() !== "true") {
		return null;
	}
	if (
		isSet(source, "NEWSLETTER_ENABLED") ||
		isSet(source, "NEWSLETTER_SEND_ENABLED")
	) {
		return null;
	}
	return "The newsletter pages are public, but NEWSLETTER_ENABLED and NEWSLETTER_SEND_ENABLED are not set on this server, so no weekly digest is made or sent. Set both to true on the server.";
}

/** Makes "one reader per account" a rule of the database when it can be. */
async function readerAccountIndex(): Promise<void> {
	const [{ connectMongo, NewsletterSubscriber }, { ensureReaderAccountIndex }] =
		await Promise.all([
			import("@updatenight/db"),
			import("@updatenight/db/newsletter-reader-index"),
		]);
	await connectMongo();
	await ensureReaderAccountIndex(
		NewsletterSubscriber.collection,
		NEWSLETTER_LOG
	);
}

export async function startNewsletterInServer(
	source: Env = process.env,
	alert: (subject: string, text: string) => void = defaultAlert
): Promise<void> {
	const off = scheduleOffWarning(source);
	if (off) {
		console.warn(`[newsletter] WARNING: ${off}`);
		alert("Newsletter schedule is off", off);
		return;
	}
	if (
		!(
			isSet(source, "NEWSLETTER_ENABLED") ||
			isSet(source, "NEWSLETTER_SEND_ENABLED")
		)
	) {
		return;
	}
	// The schedule does not wait for it, and a failure stops nothing.
	readerAccountIndex().catch(() =>
		NEWSLETTER_LOG("The reader index was not checked: no database.")
	);
	const { startNewsletterScheduler } = await import("@updatenight/scraper");
	startNewsletterScheduler(source, {
		alert,
		log: NEWSLETTER_LOG,
		setTimer: serverStop.setTimer,
		clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
	});
}
