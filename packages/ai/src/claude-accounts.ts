import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

/**
 * Pool of signed-in Claude subscription logins for the Claude Agent SDK.
 *
 * Each account is a Claude config folder (the folder `claude login` writes to,
 * holding `.credentials.json`). Calls are spread over the accounts, and an
 * account that reports its subscription limit rests until the limit resets.
 *
 * Billing rule: this module only ever uses subscription logins. API keys are
 * never passed to the Claude process, and a call that would be billed to an
 * API key is refused (see `assertSubscriptionAuth`).
 *
 * Configuration (all optional, read from the process environment):
 * - CLAUDE_ACCOUNT_DIRS: config folders, separated like PATH (`;` on Windows)
 * - CLAUDE_ACCOUNTS_ROOT: a folder whose subfolders are config folders
 * - CLAUDE_ACCOUNT_EXCLUDE: comma separated folder names to leave out
 * - CLAUDE_ACCOUNT_CONCURRENCY: parallel calls per account (default 2)
 * With none set, the machine's default Claude login is the only account.
 */

const CREDENTIALS_FILE = ".credentials.json";
const DEFAULT_PER_ACCOUNT = 2;
const SESSION_COOLDOWN_MS = 30 * 60 * 1000;
const WEEKLY_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const HALF_DAY_HOURS = 12;
const DAY_MS = 24 * 60 * 60 * 1000;

const LIMIT_RE = /hit your (?:\w+ )?limit|usage limit|limit reached/i;
const RATE_RE = /rate limit|\b429\b/i;
const RATE_COOLDOWN_MS = 60 * 1000;
const WEEKLY_RE = /weekly limit/i;
const AUTH_RE =
	/not logged in|please run \/login|invalid api key|authentication|unauthorized|\b401\b|oauth token (?:has )?expired/i;
const RESET_RE = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i;

/**
 * Environment names the Claude process may inherit. Everything else,
 * including every ANTHROPIC_ and CLAUDE variable and the app's own secrets,
 * is left out.
 */
const INHERITED_ENV = [
	"PATH",
	"Path",
	"PATHEXT",
	"SystemRoot",
	"SYSTEMROOT",
	"SystemDrive",
	"windir",
	"ComSpec",
	"USERPROFILE",
	"USERNAME",
	"HOMEDRIVE",
	"HOMEPATH",
	"APPDATA",
	"LOCALAPPDATA",
	"ProgramData",
	"ProgramFiles",
	"TEMP",
	"TMP",
	"TMPDIR",
	"HOME",
	"USER",
	"LOGNAME",
	"SHELL",
	"LANG",
	"LC_ALL",
	"TZ",
	"HTTPS_PROXY",
	"HTTP_PROXY",
	"NO_PROXY",
	"https_proxy",
	"http_proxy",
	"no_proxy",
	"NODE_EXTRA_CA_CERTS",
	"SSL_CERT_FILE",
] as const;

/** Auth sources that mean "subscription login", as reported by the SDK. */
const SUBSCRIPTION_SOURCES = new Set(["none", "oauth"]);

export class ClaudeLimitError extends Error {
	readonly retryAt: Date;

	constructor(retryAt: Date) {
		super(
			`Every Claude subscription account is at its limit. Retry after ${retryAt.toISOString()}.`
		);
		this.name = "ClaudeLimitError";
		this.retryAt = retryAt;
	}
}

/** Thrown when a call would be billed to an API key. Never retried. */
export class ClaudeBillingError extends Error {
	constructor(apiKeySource: string) {
		super(
			`Refusing to run: Claude would bill an API key (source "${apiKeySource}"). Only subscription logins are allowed.`
		);
		this.name = "ClaudeBillingError";
	}
}

export class ClaudeAuthError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ClaudeAuthError";
	}
}

export interface ClaudeAccount {
	/** Config folder, or null for the machine's default login. */
	configDir: string | null;
	/** Epoch ms until which the account rests. Infinity means disabled. */
	coolUntil: number;
	/** Short label for logs. Never a credential. */
	id: string;
	inFlight: number;
}

interface PoolState {
	accounts: ClaudeAccount[];
	perAccount: number;
	waiters: Array<() => void>;
}

let pool: PoolState | null = null;

function splitList(value: string | undefined, separator: string): string[] {
	return (value ?? "")
		.split(separator)
		.map((part) => part.trim())
		.filter(Boolean);
}

const PATH_SEPARATOR_RE = /[\\/]/;

function folderName(dir: string): string {
	const parts = dir.split(PATH_SEPARATOR_RE).filter(Boolean);
	return parts.at(-1) ?? dir;
}

function hasCredentials(dir: string): boolean {
	return existsSync(join(dir, CREDENTIALS_FILE));
}

function listRoot(root: string): string[] {
	try {
		return readdirSync(root, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(root, entry.name))
			.filter(hasCredentials)
			.sort();
	} catch {
		return [];
	}
}

export function discoverAccountDirs(
	source: Record<string, string | undefined> = process.env
): string[] {
	const excluded = new Set(splitList(source.CLAUDE_ACCOUNT_EXCLUDE, ","));
	const explicit = splitList(source.CLAUDE_ACCOUNT_DIRS, delimiter).filter(
		hasCredentials
	);
	const fromRoot = source.CLAUDE_ACCOUNTS_ROOT
		? listRoot(source.CLAUDE_ACCOUNTS_ROOT)
		: [];
	const seen = new Set<string>();
	const dirs: string[] = [];
	for (const dir of [...explicit, ...fromRoot]) {
		if (seen.has(dir) || excluded.has(folderName(dir))) {
			continue;
		}
		seen.add(dir);
		dirs.push(dir);
	}
	return dirs;
}

/**
 * True when a Claude subscription login can be found on this machine. It
 * looks where `createPool` and `buildClaudeEnv` look, in the same order: a
 * configured account folder that holds credentials, else a subscription
 * token, else the credentials file of the default login. A server without
 * any login (production has none) gives false, so a route can answer "not
 * available" before it charges a quota or starts a call that cannot succeed.
 * It only checks that a login is there and reads no credential.
 *
 * macOS keeps the default login in the Keychain and not in a file, so there
 * a missing file says nothing: the answer is true and the call itself
 * decides.
 */
export function claudeLoginAvailable(
	source: Record<string, string | undefined> = process.env,
	platform: string = process.platform
): boolean {
	if (discoverAccountDirs(source).length > 0) {
		return true;
	}
	if (source.CLAUDE_CODE_OAUTH_TOKEN?.trim()) {
		return true;
	}
	const defaultDir =
		source.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), ".claude");
	return hasCredentials(defaultDir) || platform === "darwin";
}

function createPool(): PoolState {
	const dirs = discoverAccountDirs();
	const configured = Number(process.env.CLAUDE_ACCOUNT_CONCURRENCY);
	const perAccount =
		Number.isInteger(configured) && configured > 0
			? configured
			: DEFAULT_PER_ACCOUNT;
	const accounts: ClaudeAccount[] =
		dirs.length > 0
			? dirs.map((dir) => ({
					configDir: dir,
					coolUntil: 0,
					id: folderName(dir),
					inFlight: 0,
				}))
			: [{ configDir: null, coolUntil: 0, id: "default", inFlight: 0 }];
	return { accounts, perAccount, waiters: [] };
}

function getPool(): PoolState {
	pool ??= createPool();
	return pool;
}

/** Test seam: replace or reset the pool. */
export function resetClaudeAccountPool(accounts?: ClaudeAccount[]): void {
	pool = accounts
		? { accounts, perAccount: DEFAULT_PER_ACCOUNT, waiters: [] }
		: null;
}

export function claudeAccountCount(): number {
	return getPool().accounts.length;
}

/** Total parallel calls the pool allows right now. */
export function claudeCapacity(): number {
	const state = getPool();
	const now = Date.now();
	const ready = state.accounts.filter((account) => account.coolUntil <= now);
	return ready.length * state.perAccount;
}

/**
 * Environment for the Claude process: OS basics plus the account's config
 * folder. No API key can reach the process through here.
 */
export function buildClaudeEnv(
	account: ClaudeAccount,
	source: Record<string, string | undefined> = process.env
): Record<string, string> {
	const childEnv: Record<string, string> = {};
	for (const name of INHERITED_ENV) {
		const value = source[name];
		if (value) {
			childEnv[name] = value;
		}
	}
	if (account.configDir) {
		childEnv.CLAUDE_CONFIG_DIR = account.configDir;
	} else if (source.CLAUDE_CODE_OAUTH_TOKEN) {
		// A subscription token from `claude setup-token`, for hosts with no
		// interactive login. This is subscription billing, not an API key.
		childEnv.CLAUDE_CODE_OAUTH_TOKEN = source.CLAUDE_CODE_OAUTH_TOKEN;
	} else if (source.CLAUDE_CONFIG_DIR) {
		childEnv.CLAUDE_CONFIG_DIR = source.CLAUDE_CONFIG_DIR;
	}
	return childEnv;
}

/**
 * Refuses a session that would be billed to an API key. Call it with the
 * `apiKeySource` of the SDK's init message.
 */
export function assertSubscriptionAuth(apiKeySource: string | undefined): void {
	if (apiKeySource !== undefined && !SUBSCRIPTION_SOURCES.has(apiKeySource)) {
		throw new ClaudeBillingError(apiKeySource);
	}
}

export function isLimitMessage(message: string): boolean {
	return LIMIT_RE.test(message);
}

export function isRateMessage(message: string): boolean {
	return RATE_RE.test(message);
}

export function isAuthMessage(message: string): boolean {
	return AUTH_RE.test(message);
}

/**
 * When the limit in `message` resets. Reads "resets 11:10pm" as the next time
 * the local clock shows that time, else falls back to a fixed rest.
 */
export function limitResetTime(message: string, now = new Date()): Date {
	const fallback = WEEKLY_RE.test(message)
		? WEEKLY_COOLDOWN_MS
		: SESSION_COOLDOWN_MS;
	const match = RESET_RE.exec(message);
	if (!match) {
		return new Date(now.getTime() + fallback);
	}
	const hour12 = Number(match[1]) % HALF_DAY_HOURS;
	const minutes = Number(match[2] ?? 0);
	const isPm = match[3]?.toLowerCase() === "pm";
	const reset = new Date(now);
	reset.setHours(isPm ? hour12 + HALF_DAY_HOURS : hour12, minutes, 30, 0);
	if (reset.getTime() <= now.getTime()) {
		reset.setTime(reset.getTime() + DAY_MS);
	}
	return reset;
}

function pickAccount(state: PoolState): ClaudeAccount | null {
	const now = Date.now();
	let best: ClaudeAccount | null = null;
	for (const account of state.accounts) {
		const isReady =
			account.coolUntil <= now && account.inFlight < state.perAccount;
		if (isReady && (best === null || account.inFlight < best.inFlight)) {
			best = account;
		}
	}
	return best;
}

function earliestReset(state: PoolState): number {
	let earliest = Number.POSITIVE_INFINITY;
	for (const account of state.accounts) {
		earliest = Math.min(earliest, account.coolUntil);
	}
	return earliest;
}

async function acquire(state: PoolState): Promise<ClaudeAccount> {
	for (;;) {
		const account = pickAccount(state);
		if (account) {
			account.inFlight++;
			return account;
		}
		const now = Date.now();
		const anyAwake = state.accounts.some((a) => a.coolUntil <= now);
		if (!anyAwake) {
			const earliest = earliestReset(state);
			if (!Number.isFinite(earliest)) {
				throw new ClaudeAuthError(
					"AI processing runs on the operator machine with a Claude subscription login. No usable login was found here."
				);
			}
			throw new ClaudeLimitError(new Date(earliest));
		}
		await new Promise<void>((resolve) => {
			state.waiters.push(resolve);
		});
	}
}

function release(state: PoolState, account: ClaudeAccount): void {
	account.inFlight = Math.max(0, account.inFlight - 1);
	const next = state.waiters.shift();
	if (next) {
		next();
	}
}

function wakeAll(state: PoolState): void {
	const waiting = state.waiters.splice(0);
	for (const wake of waiting) {
		wake();
	}
}

/**
 * Runs `work` on one account. A subscription limit or a broken login rests
 * that account and the call moves to the next one. Other errors are thrown
 * unchanged. Throws ClaudeLimitError once every account is resting.
 */
export async function withClaudeAccount<T>(
	work: (account: ClaudeAccount) => Promise<T>
): Promise<T> {
	const state = getPool();
	for (;;) {
		const account = await acquire(state);
		try {
			return await work(account);
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			if (err instanceof ClaudeBillingError) {
				throw err;
			}
			if (isLimitMessage(message)) {
				account.coolUntil = limitResetTime(message).getTime();
			} else if (isRateMessage(message)) {
				account.coolUntil = Date.now() + RATE_COOLDOWN_MS;
			} else if (isAuthMessage(message)) {
				account.coolUntil = Number.POSITIVE_INFINITY;
			} else {
				throw err;
			}
		} finally {
			release(state, account);
			wakeAll(state);
		}
	}
}
