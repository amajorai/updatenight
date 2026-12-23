import { auditTwoStep } from "./confirm.ts";
import type { TwoStepStore } from "./store.ts";

// The two-step command of the server container: starts, moves or removes the
// rule for admins, and lets the only admin back in. It prints no name and no
// address, and changes nothing without --write.

const DAY = 24 * 60 * 60 * 1000;
const MAX_SPARED_DAYS = 30;
const USAGE = `Use one of:
  (nothing)                              show where things stand
  --start [--days 0]                     start the rule; staff of today are spared for the days
  --enforce-at <date>                    move the day until which they are spared
  --off                                  remove the rule
  --reset <email or id> --reason <text>  remove the methods of one account
Add --write to do it; without it nothing changes.`;

export interface StaffAccount {
	app: boolean;
	id: string;
}

export interface TwoStepCommandInput {
	/** The id of the account with this address or id, or null. */
	findAccount: (account: string) => Promise<string | null>;
	log: (line: string) => void;
	now?: Date;
	/** Every account with an admin or staff role. */
	staff: () => Promise<StaffAccount[]>;
	store: TwoStepStore;
}

function optionOf(args: string[], name: string): string | undefined {
	const at = args.indexOf(name);
	return at === -1 ? undefined : args[at + 1];
}

async function showStatus(
	{ log, staff, store }: TwoStepCommandInput,
	now: Date
) {
	const [policy, accounts] = await Promise.all([store.policy(), staff()]);
	const sparing = policy !== null && now < policy.enforceAt;
	log(
		policy
			? "The rule is on. Admin pages ask for a second step"
			: "The rule is off. Nothing is asked"
	);
	if (sparing) {
		log(`Some accounts are spared until ${policy.enforceAt.toISOString()}`);
	}
	for (const { app, id } of accounts) {
		const [passkeys, codes] = await Promise.all([
			store.countPasskeys(id),
			app ? null : store.countRecoveryCodes(id),
		]);
		const parts = [
			`app ${app ? "yes" : "no"}`,
			`passkeys ${passkeys}`,
			...(codes === null ? [] : [`recovery codes ${codes}`]),
			`spared ${sparing && policy.noticeUserIds.includes(id) ? "yes" : "no"}`,
		];
		log(`staff ...${id.slice(-6)}: ${parts.join(", ")}`);
	}
	return 0;
}

/** Runs one change of the command, or explains it without --write. */
async function runChange(
	input: TwoStepCommandInput,
	write: boolean,
	line: string,
	change: () => Promise<void>
): Promise<number> {
	if (!write) {
		input.log(`Would do: ${line}. Add --write to do it`);
		return 0;
	}
	await change();
	input.log(`Done: ${line}`);
	return 0;
}

async function start(
	input: TwoStepCommandInput,
	args: string[],
	write: boolean,
	now: Date
): Promise<number> {
	const { log, staff, store } = input;
	if (await store.policy()) {
		log("The rule is already on. Move it with --enforce-at");
		return 1;
	}
	const days = Number(optionOf(args, "--days") ?? 0);
	if (!(days >= 0 && days <= MAX_SPARED_DAYS)) {
		log(`--days takes 0 to ${MAX_SPARED_DAYS}`);
		return 1;
	}
	const enforceAt = new Date(now.getTime() + days * DAY);
	const noticeUserIds = (await staff()).map((account) => account.id);
	return runChange(
		input,
		write,
		days > 0
			? `start the rule, ${noticeUserIds.length} staff accounts are spared until ${enforceAt.toISOString()}`
			: `start the rule for ${noticeUserIds.length} staff accounts`,
		() => store.savePolicy({ enforceAt, noticeUserIds }, now)
	);
}

async function moveEnd(
	input: TwoStepCommandInput,
	value: string | undefined,
	write: boolean,
	now: Date
): Promise<number> {
	const { log, store } = input;
	const enforceAt = new Date(value ?? "");
	const policy = await store.policy();
	if (Number.isNaN(enforceAt.getTime()) || !policy) {
		log(policy ? "--enforce-at takes a date" : "The rule is off");
		return 1;
	}
	return runChange(
		input,
		write,
		`ask every account from ${enforceAt.toISOString()}`,
		() =>
			store.savePolicy({ enforceAt, noticeUserIds: policy.noticeUserIds }, now)
	);
}

async function resetAccount(
	input: TwoStepCommandInput,
	args: string[],
	write: boolean
): Promise<number> {
	const { findAccount, log, store } = input;
	const reason = optionOf(args, "--reason")?.trim();
	const id = await findAccount(optionOf(args, "--reset") ?? "");
	if (!(id && reason)) {
		log(id ? "--reset needs --reason" : "Account not found");
		return 1;
	}
	return runChange(
		input,
		write,
		`remove the methods and sessions of ...${id.slice(-6)}; it sets up a new method at its next sign-in`,
		async () => {
			await auditTwoStep(store, {
				action: "two_step.reset",
				// There is no admin behind the command, so the line names the
				// account itself and where it came from.
				actorId: id,
				meta: { reason, via: "server command" },
				targetId: id,
			});
			await store.reset(id);
		}
	);
}

/** Runs the command and answers its exit code. */
export function runTwoStepCommand(
	args: string[],
	input: TwoStepCommandInput
): Promise<number> {
	const now = input.now ?? new Date();
	const write = args.includes("--write");
	if (args.length === 0) {
		return showStatus(input, now);
	}
	if (args.includes("--start")) {
		return start(input, args, write, now);
	}
	if (args.includes("--enforce-at")) {
		return moveEnd(input, optionOf(args, "--enforce-at"), write, now);
	}
	if (args.includes("--off")) {
		return runChange(input, write, "remove the rule", () =>
			input.store.removePolicy()
		);
	}
	if (args.includes("--reset")) {
		return resetAccount(input, args, write);
	}
	input.log(USAGE);
	return Promise.resolve(1);
}
