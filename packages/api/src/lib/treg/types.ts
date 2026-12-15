export interface TregOrg {
	name: string;
	role?: string;
	slug: string;
}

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

export interface TregEndUserConnection {
	expiresAt: string | null;
	handle: string | null;
	provider: string;
	resourceRef: string | null;
	status: string;
}

export interface TregCallResult {
	costUsd: number | null;
	data: unknown;
	ok: boolean;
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
	callTool(input: {
		body: Record<string, unknown>;
		endpointId: string;
		endUserId?: string;
		maxCostUsd?: number;
		orgSlug?: string | null;
		token: string;
	}): Promise<TregCallResult>;
	getEndUser(
		token: string,
		orgSlug: string | null,
		externalId: string
	): Promise<{ connections: TregEndUserConnection[]; externalId: string }>;
	getMe(token: string): Promise<{ email: string | null }>;
	listConnections(
		token: string,
		orgSlug?: string | null
	): Promise<TregConnection[]>;
	listOrgs(token: string): Promise<TregOrg[]>;
	pollCliPairing(loginId: string): Promise<TregPairingPoll>;
	removeEndUserConnection(
		token: string,
		orgSlug: string | null,
		externalId: string,
		provider: string
	): Promise<void>;
	startCliPairing(): Promise<TregPairingStart>;
	startEmailLogin(email: string): Promise<{ sent: boolean }>;
	startEndUserConnect(input: {
		capability?: string;
		externalId: string;
		label?: string;
		orgSlug?: string | null;
		provider: string;
		returnUrl: string;
		token: string;
	}): Promise<{ consentUrl: string; state: string }>;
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
	}
	return "";
}

export function errorMessageFrom(body: unknown, fallback: string): string {
	const obj = asRecord(body);
	const detail = obj.detail;
	if (typeof detail === "string" && detail.trim()) {
		return detail.trim();
	}
	if (detail && typeof detail === "object") {
		const nested = stringField(asRecord(detail), "message", "error");
		if (nested) {
			return nested;
		}
	}
	return stringField(obj, "message", "error") || fallback;
}
