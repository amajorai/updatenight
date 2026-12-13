/**
 * The internal test send: ONE test email of the newest issue to ONE address
 * of NEWSLETTER_TEST_RECIPIENTS (test-recipients.ts), so the mail of the API
 * host can be checked in a real inbox (DKIM, SPF) without the useSend key
 * leaving that host. Two ways to run it:
 *
 *   docker exec <server container> bun run dist/newsletter-test-send.mjs --to auth-test@updatenight.com
 *   bun run bulk newsletter test-send --to <address>
 *
 * It refuses an address that is not on the list, and every address while
 * the list is empty. It needs the token secret and the provider as any send
 * does, and neither switch: nothing goes to readers. With no issue yet it
 * makes the weekly draft the way the tick does (a draft only). The email
 * goes through sendIssueTest, so it has the real headers and signed links.
 * It prints the issue, the address and the provider's id, nothing secret.
 *
 * The list, the arguments and the settings are checked before the database
 * or the issue code is loaded, so `--help` and a refusal need no database.
 */
import { deliveryBlockers } from "./automation.ts";
import { NewsletterSendError } from "./send-error.ts";
import { listedTestAddress, TEST_RECIPIENTS_ENV } from "./test-recipients.ts";

type Env = Record<string, string | undefined>;

export const TEST_SEND_USAGE = `Usage: newsletter test-send --to <address>
Sends ONE test email of the newest issue to ONE address of ${TEST_RECIPIENTS_ENV}.
With no issue yet it makes the weekly draft first; nothing goes to readers.`;

export const NO_ISSUE_TO_TEST =
	"There is no issue yet, and the weekly draft had too few new tools and stories to be made";

export type TestSendArgs = { help: true } | { help: false; to: string };

/** The arguments of the command, or a NewsletterSendError that says why not. */
export function parseTestSendArgs(argv: readonly string[]): TestSendArgs {
	if (argv.includes("--help") || argv.includes("-h")) {
		return { help: true };
	}
	const [flag, to, ...rest] = argv;
	if (flag !== "--to" || !to || rest.length > 0) {
		throw new NewsletterSendError(
			`test-send takes --to <address> only\n${TEST_SEND_USAGE}`
		);
	}
	return { help: false, to };
}

/** What the command needs from the database, the issue code and the provider. */
export interface InternalTestSendDeps {
	connect: () => Promise<unknown>;
	/** Makes the draft of the next weekly send, as the tick does. */
	makeWeeklyDraft: () => Promise<{ issueId: string; status: string }>;
	/** The id of the newest issue that has picks, or null when there is none. */
	newestIssueId: () => Promise<string | null>;
	send: (issueId: string, to: string) => Promise<{ providerId: string }>;
}

export interface InternalTestSendOptions {
	env?: Env;
	/** Loads the deps once the request passed the checks that need no database. */
	loadDeps?: () => Promise<InternalTestSendDeps>;
	log?: (line: string) => void;
}

/** The deps of a real run: the database, the issue builder and the provider. */
async function realDeps(env: Env): Promise<InternalTestSendDeps> {
	const [{ connectMongo, NewsletterIssue }, { ensureIssueDraft }, testSend] =
		await Promise.all([
			import("@updatenight/db"),
			import("./run.ts"),
			import("./test-send.ts"),
		]);
	return {
		connect: connectMongo,
		makeWeeklyDraft: () => ensureIssueDraft("weekly"),
		newestIssueId: async () => {
			// A skipped issue had too few picks to be written, so it shows nothing.
			const row = await NewsletterIssue.findOne({ status: { $ne: "skipped" } })
				.sort({ createdAt: -1, _id: -1 })
				.select("_id")
				.lean<{ _id: unknown } | null>();
			return row ? String(row._id) : null;
		},
		send: (issueId, to) => testSend.sendIssueTest(issueId, to, { env }),
	};
}

/** The issue the test email shows: the newest, else a new weekly draft. */
async function issueToSend(
	deps: InternalTestSendDeps,
	log: (line: string) => void
): Promise<string> {
	const newest = await deps.newestIssueId();
	if (newest) {
		return newest;
	}
	const built = await deps.makeWeeklyDraft();
	if (built.status === "empty") {
		throw new NewsletterSendError(NO_ISSUE_TO_TEST);
	}
	log(`newsletter test-send: made the weekly draft ${built.issueId}`);
	return built.issueId;
}

/**
 * The words printed for a failure. A NewsletterSendError is written for a
 * person and holds no secret; any other error (the database driver's, for
 * one) is named by its class only, since its text could quote a setting.
 */
function failureLine(error: unknown): string {
	if (error instanceof NewsletterSendError) {
		return `newsletter test-send: refused, ${error.message}`;
	}
	const name = error instanceof Error ? error.name : typeof error;
	return `newsletter test-send: failed with ${name} before the email was handed to the provider`;
}

/**
 * Runs the command. Answers the exit code: 0 when the email was handed to
 * the provider (or for --help), 1 when it was refused or failed.
 */
export async function runInternalTestSend(
	argv: readonly string[],
	options: InternalTestSendOptions = {}
): Promise<number> {
	const env = options.env ?? process.env;
	const log = options.log ?? ((line: string) => console.log(line));
	try {
		const args = parseTestSendArgs(argv);
		if (args.help) {
			log(TEST_SEND_USAGE);
			return 0;
		}
		const address = listedTestAddress(args.to, env);
		const blockers = deliveryBlockers(env);
		if (blockers.length > 0) {
			throw new NewsletterSendError(blockers.join("; "));
		}
		const deps = await (options.loadDeps ?? (() => realDeps(env)))();
		await deps.connect();
		const issueId = await issueToSend(deps, log);
		const { providerId } = await deps.send(issueId, address);
		log(
			`newsletter test-send: issue ${issueId} sent to ${address}, provider id ${providerId}`
		);
		return 0;
	} catch (error) {
		log(failureLine(error));
		return 1;
	}
}
