// The Cloudflare Email Routing calls of the admin mail addresses.
//
// Two rules keep the hand-made setup of the zone safe:
// - Only rules this feature created are changed or deleted. Their name starts
//   with RULE_NAME_PREFIX, and before every update or delete the rule is read
//   back and refused when its name does not. A wrong stored id can never reach
//   the test inbox, outreach or catch-all rules.
// - Destination addresses are only listed and added, never changed or
//   deleted. They are shared by every zone of the account.
//
// The token is sent in the Authorization header only; it is never part of an
// error, a log line or an answer.

import type { MailConfig } from "./access.ts";

const API = "https://api.cloudflare.com/client/v4";
export const RULE_NAME_PREFIX = "un-admin-mail:";
const PAGE_SIZE = 50;
const MAX_PAGES = 20;
const TIMEOUT_MS = 10_000;

export function ruleName(handle: string): string {
	return `${RULE_NAME_PREFIX}${handle}`;
}

export function isOwnRuleName(name: unknown): boolean {
	return typeof name === "string" && name.startsWith(RULE_NAME_PREFIX);
}

export class CloudflareError extends Error {
	readonly status: number;
	constructor(message: string, status: number) {
		super(message);
		this.name = "CloudflareError";
		this.status = status;
	}
}

/** Thrown when a stored rule id points at a rule this feature did not make. */
export class ForeignRuleError extends Error {
	constructor() {
		super("That routing rule was not made by this page, so it is left alone.");
		this.name = "ForeignRuleError";
	}
}

export interface RoutingRule {
	/** The literal address the rule matches, when it has one. */
	address: string | null;
	id: string;
	name: string;
}

export interface Destination {
	email: string;
	verified: boolean;
}

export interface CloudflareEmailClient {
	/** Adds the destination unless the account has it; gives its state. */
	addDestination(email: string): Promise<Destination>;
	createRule(handle: string, address: string, to: string): Promise<string>;
	/** Deletes one of this feature's rules. A rule that is gone is fine. */
	deleteRule(ruleId: string): Promise<void>;
	/** The account's destination addresses by lowercased email. */
	listDestinations(): Promise<Map<string, Destination>>;
	listRules(): Promise<RoutingRule[]>;
	/**
	 * Points one of this feature's rules at a new address and inbox. False
	 * when the rule is gone, so the caller can create a new one.
	 */
	updateRule(
		ruleId: string,
		handle: string,
		address: string,
		to: string
	): Promise<boolean>;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

interface Envelope {
	errors?: { code?: number; message?: string }[];
	result?: unknown;
	result_info?: { page?: number; total_pages?: number };
	success?: boolean;
}

interface RawRule {
	id?: unknown;
	matchers?: { field?: unknown; type?: unknown; value?: unknown }[];
	name?: unknown;
}

interface RawAddress {
	email?: unknown;
	verified?: unknown;
}

function toRule(raw: RawRule): RoutingRule | null {
	if (typeof raw.id !== "string") {
		return null;
	}
	const literal = raw.matchers?.find(
		(matcher) => matcher.type === "literal" && matcher.field === "to"
	);
	return {
		id: raw.id,
		name: typeof raw.name === "string" ? raw.name : "",
		address:
			typeof literal?.value === "string" ? literal.value.toLowerCase() : null,
	};
}

function toDestination(raw: RawAddress): Destination | null {
	if (typeof raw.email !== "string") {
		return null;
	}
	// `verified` is the time of verification, or null while it is pending.
	return {
		email: raw.email.toLowerCase(),
		verified: typeof raw.verified === "string" && raw.verified !== "",
	};
}

function errorText(body: Envelope | null, status: number): string {
	const message = body?.errors?.find((error) => error.message)?.message;
	return message
		? `Cloudflare: ${message.slice(0, 200)}`
		: `Cloudflare answered ${status}.`;
}

export function createCloudflareEmailClient(
	config: MailConfig,
	fetcher: Fetch = fetch
): CloudflareEmailClient {
	const zone = `${API}/zones/${encodeURIComponent(config.zoneId)}/email/routing`;
	const account = `${API}/accounts/${encodeURIComponent(config.accountId)}/email/routing`;

	async function call(
		url: string,
		init: { body?: unknown; method?: string } = {}
	): Promise<{ body: Envelope | null; status: number }> {
		let response: Response;
		try {
			response = await fetcher(url, {
				method: init.method ?? "GET",
				headers: {
					authorization: `Bearer ${config.token}`,
					...(init.body === undefined
						? {}
						: { "content-type": "application/json" }),
				},
				body: init.body === undefined ? undefined : JSON.stringify(init.body),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
		} catch {
			throw new CloudflareError("Cloudflare did not answer.", 0);
		}
		const body = (await response.json().catch(() => null)) as Envelope | null;
		return { status: response.status, body };
	}

	async function ok(
		url: string,
		init: { body?: unknown; method?: string } = {}
	): Promise<Envelope> {
		const { status, body } = await call(url, init);
		if (status < 200 || status >= 300 || !body || body.success === false) {
			throw new CloudflareError(errorText(body, status), status);
		}
		return body;
	}

	async function listAll<T>(
		base: string,
		map: (raw: never) => T | null
	): Promise<T[]> {
		const items: T[] = [];
		for (let page = 1; page <= MAX_PAGES; page++) {
			const body = await ok(`${base}?page=${page}&per_page=${PAGE_SIZE}`);
			const rows = Array.isArray(body.result) ? body.result : [];
			for (const row of rows) {
				const item = map(row as never);
				if (item) {
					items.push(item);
				}
			}
			const pages = body.result_info?.total_pages;
			if (rows.length < PAGE_SIZE || (pages !== undefined && page >= pages)) {
				break;
			}
		}
		return items;
	}

	/** The rule, null when it is gone; refuses a rule this feature did not make. */
	async function ownRule(ruleId: string): Promise<RoutingRule | null> {
		const { status, body } = await call(
			`${zone}/rules/${encodeURIComponent(ruleId)}`
		);
		if (status === 404) {
			return null;
		}
		if (status < 200 || status >= 300 || !body || body.success === false) {
			throw new CloudflareError(errorText(body, status), status);
		}
		const rule = toRule((body.result ?? {}) as RawRule);
		if (!(rule && isOwnRuleName(rule.name))) {
			throw new ForeignRuleError();
		}
		return rule;
	}

	function ruleBody(handle: string, address: string, to: string) {
		return {
			name: ruleName(handle),
			enabled: true,
			matchers: [{ type: "literal", field: "to", value: address }],
			actions: [{ type: "forward", value: [to] }],
		};
	}

	const client: CloudflareEmailClient = {
		async addDestination(email) {
			const known = (await client.listDestinations()).get(email.toLowerCase());
			if (known) {
				return known;
			}
			// Cloudflare sends the verification mail when the address is added.
			const body = await ok(`${account}/addresses`, {
				method: "POST",
				body: { email },
			});
			return (
				toDestination((body.result ?? {}) as RawAddress) ?? {
					email: email.toLowerCase(),
					verified: false,
				}
			);
		},
		async createRule(handle, address, to) {
			const body = await ok(`${zone}/rules`, {
				method: "POST",
				body: ruleBody(handle, address, to),
			});
			const rule = toRule((body.result ?? {}) as RawRule);
			if (!rule) {
				throw new CloudflareError("Cloudflare gave no rule id.", 502);
			}
			return rule.id;
		},
		async deleteRule(ruleId) {
			const rule = await ownRule(ruleId);
			if (!rule) {
				return;
			}
			const { status, body } = await call(
				`${zone}/rules/${encodeURIComponent(rule.id)}`,
				{ method: "DELETE" }
			);
			if (status === 404) {
				return;
			}
			if (status < 200 || status >= 300 || body?.success === false) {
				throw new CloudflareError(errorText(body, status), status);
			}
		},
		async listDestinations() {
			const rows = await listAll(`${account}/addresses`, toDestination);
			return new Map(rows.map((row) => [row.email, row]));
		},
		listRules() {
			return listAll(`${zone}/rules`, toRule);
		},
		async updateRule(ruleId, handle, address, to) {
			const rule = await ownRule(ruleId);
			if (!rule) {
				return false;
			}
			await ok(`${zone}/rules/${encodeURIComponent(rule.id)}`, {
				method: "PUT",
				body: ruleBody(handle, address, to),
			});
			return true;
		},
	};
	return client;
}
