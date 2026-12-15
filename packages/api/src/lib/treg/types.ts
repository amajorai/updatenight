// The parts of Treg's API (https://treg.to) the admin Socials page uses.

export interface TregOrg {
	name: string;
	role?: string;
	slug: string;
}

/** An account linked on Treg (an OAuth grant); Treg never returns its key. */
export interface TregConnection {
	capability?: string;
	expiresAt: string | null;
	id: number;
	name: string;
	provider: string;
	resourceName: string | null;
	resourceRef: string | null;
	status: string;
}

export interface TregCallInput {
	body?: Record<string, unknown>;
	/** A catalog endpoint id, such as x.x.post.create. */
	endpointId: string;
	headers?: Record<string, string>;
	maxCostUsd?: number;
	method?: "GET" | "POST";
	orgSlug?: string | null;
	query?: Record<string, string>;
	token: string;
}

export interface TregCallResult {
	costUsd: number | null;
	data: unknown;
	headers: Headers;
	ok: boolean;
	/** True when Treg itself refused the call (no key, over budget, …). */
	refused: boolean;
	status: number;
}

export interface TregPairingStart {
	code: string;
	loginId: string;
	url: string;
}

export interface TregPairingPoll {
	email?: string;
	status: "approved" | "expired" | "pending";
	token?: string;
}

export interface TregClient {
	readonly baseUrl: string;
	callTool(input: TregCallInput): Promise<TregCallResult>;
	getMe(token: string): Promise<{ email: string | null }>;
	listConnections(
		token: string,
		orgSlug?: string | null
	): Promise<TregConnection[]>;
	listOrgs(token: string): Promise<TregOrg[]>;
	pollCliPairing(loginId: string): Promise<TregPairingPoll>;
	startCliPairing(): Promise<TregPairingStart>;
	startEmailLogin(email: string): Promise<{ sent: boolean }>;
	startOAuthConnection(input: {
		capability?: string;
		name?: string;
		orgSlug?: string | null;
		provider: string;
		token: string;
	}): Promise<{ consentUrl: string; state: string }>;
	verifyEmailLogin(
		email: string,
		code: string
	): Promise<{ email: string; token: string }>;
}

/** An answer of Treg (or about Treg) the admin should see, with its status. */
export class TregApiError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.name = "TregApiError";
		this.status = status;
	}
}

export function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

export function stringField(
	obj: Record<string, unknown>,
	...keys: string[]
): string {
	for (const key of keys) {
		const value = obj[key];
		if (typeof value === "string" && value.trim()) {
			return value.trim();
		}
		if (typeof value === "number" && Number.isFinite(value)) {
			return String(value);
		}
	}
	return "";
}

const MAX_ERROR_LENGTH = 300;

function firstMessage(value: unknown): string {
	if (typeof value === "string") {
		return value.trim();
	}
	if (Array.isArray(value)) {
		return firstMessage(value[0]);
	}
	const obj = asRecord(value);
	return stringField(obj, "message", "msg", "error", "detail", "title");
}

/** The error text in an answer of Treg or a network, or `fallback`. */
export function errorMessageFrom(body: unknown, fallback: string): string {
	const obj = asRecord(body);
	const found =
		firstMessage(obj.detail) ||
		firstMessage(obj.errors) ||
		firstMessage(obj.error) ||
		stringField(obj, "message", "title");
	const text = found || fallback;
	return text.length > MAX_ERROR_LENGTH
		? `${text.slice(0, MAX_ERROR_LENGTH - 1)}…`
		: text;
}
