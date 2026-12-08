/**
 * The internal test send: ONE test email of the newest issue to ONE address
 * of NEWSLETTER_TEST_RECIPIENTS (test-recipients.ts), so the mail of the API
 * host can be checked in a real inbox (DKIM, SPF) without the Resend key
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
 * It prints the provider's id and nothing secret.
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

export type TestSendArgs = { help: true } | { help: false; to: string };

/** The arguments of the command, or an Error that says what is wrong. */
export function parseTestSendArgs(argv: readonly string[]): TestSendArgs {
	if (argv.includes("--help") || argv.includes("-h")) {
		return { help: true };
	}
	const [flag, to, ...rest] = argv;
	if (flag !== "--to" || !to || rest.length > 0) {
		throw new Error(`test-send takes --to <address> only\n${TEST_SEND_USAGE}`);
	}
	return { help: false, to };
}

export interface InternalTestSendDeps {
	connect: () => Promise<unknown>;
	env: Env;
	log: (line: string) => void;
	/** Makes the draft of the next weekly send, as the tick does. */
	makeWeeklyDraft: () => Promise<{ issueId: string; status: string }>;
	/** The id of the newest issue in any state, or null when there is none. */
	newestIssueId: () => Promise<string | null>;
	send: (issueId: string, to: string) => Promise<{ providerId: string }>;
}

/** The deps of a real run: the database, the issue builder and the provider. */
async function realDeps(): Promise<InternalTestSendDeps> {
	const [{ connectMongo, NewsletterIssue }, { ensureIssueDraft }, testSend] =
		await Promise.all([
			import("@updatenight/db"),
			import("./run.ts"),
			import("./test-send.ts"),
		]);
	return {
		connect: connectMongo,
		env: process.env,
		log: (line) => console.log(line),
		makeWeeklyDraft: () => ensureIssueDraft("weekly"),
		newestIssueId: async () => {
			const row = await NewsletterIssue.findOne({})
				.sort({ createdAt: -1, _id: -1 })
				.select("_id")
				.lean<{ _id: unknown } | null>();
			return row ? String(row._id) : null;
		},
		send: (issueId, to) => testSend.sendIssueTest(issueId, to),
	};
}

/** The issue the test email shows: the newest, else a new weekly draft. */
async function issueToSend(deps: InternalTestSendDeps): Promise<string> {
	const newest = await deps.newestIssueId();
	if (newest) {
		return newest;
	}
	const built = await deps.makeWeeklyDraft();
	if (built.status === "empty") {
		throw new NewsletterSendError(
			"There is no issue yet, and the weekly draft had too few new tools and stories to be made"
		);
	}
	deps.log(`newsletter test-send: made the weekly draft ${built.issueId}`);
	return built.issueId;
}

/**
 * Runs the command. Answers the exit code: 0 when the email was handed to
 * the provider (or for --help), 1 when it was refused or failed.
 */
export async function runInternalTestSend(
	argv: readonly string[],
	overrides: Partial<InternalTestSendDeps> = {}
): Promise<number> {
	const env = overrides.env ?? process.env;
	const log = overrides.log ?? ((line: string) => console.log(line));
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
		const deps: InternalTestSendDeps = {
			...(await realDeps()),
			env,
			log,
			...overrides,
		};
		await deps.connect();
		const issueId = await issueToSend(deps);
		const { providerId } = await deps.send(issueId, address);
		log(
			`newsletter test-send: issue ${issueId} sent to ${address}, provider id ${providerId}`
		);
		return 0;
	} catch (error) {
		if (error instanceof NewsletterSendError || error instanceof Error) {
			log(`newsletter test-send: refused, ${error.message}`);
			return 1;
		}
		throw error;
	}
}
