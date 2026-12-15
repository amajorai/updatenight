// A small client of Treg's API. Treg holds the keys of the linked social
// accounts and makes each call for us; we only send our Treg key.

import {
	asRecord,
	errorMessageFrom,
	stringField,
	TregApiError,
	type TregClient,
	type TregConnection,
	type TregOrg,
} from "./types.ts";

export {
	TregApiError,
	type TregCallInput,
	type TregCallResult,
	type TregClient,
	type TregConnection,
	type TregOrg,
	type TregPairingPoll,
	type TregPairingStart,
} from "./types.ts";

export const DEFAULT_TREG_BASE_URL = "https://treg.to";
const REQUEST_TIMEOUT_MS = 20_000;
const ENDPOINT_ID = /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/i;

/** The origin of a Treg site; only https addresses are used. */
export function tregBaseUrl(raw?: string | null): string {
	const candidate = raw?.trim() || DEFAULT_TREG_BASE_URL;
	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		throw new TregApiError(500, "TREG_BASE_URL is not a valid address.");
	}
	if (url.protocol !== "https:" || url.username || url.password) {
		throw new TregApiError(500, "TREG_BASE_URL must be an https address.");
	}
	return url.origin;
}

function tregHeaders(
	token: string,
	orgSlug?: string | null,
	extra?: Record<string, string>
): Record<string, string> {
	const headers: Record<string, string> = {
		Accept: "application/json",
		...extra,
		"X-Treg-Token": token,
	};
	if (orgSlug?.trim()) {
		headers["X-Treg-Org"] = orgSlug.trim();
	}
	return headers;
}

const JSON_HEADERS = {
	Accept: "application/json",
	"Content-Type": "application/json",
};

function listFrom(body: unknown, key: string): unknown[] {
	if (Array.isArray(body)) {
		return body;
	}
	const nested = asRecord(body)[key];
	return Array.isArray(nested) ? nested : [];
}

function toConnection(item: unknown): TregConnection | null {
	const obj = asRecord(item);
	const id = Number(obj.id);
	const provider = stringField(obj, "provider", "service");
	if (!(Number.isInteger(id) && provider)) {
		return null;
	}
	return {
		id,
		provider,
		name: stringField(obj, "name") || provider,
		status: stringField(obj, "status", "health") || "active",
		capability: stringField(obj, "capability") || undefined,
		expiresAt: stringField(obj, "expires_at", "expiresAt") || null,
		resourceRef: stringField(obj, "resource_ref", "resourceRef") || null,
		resourceName: stringField(obj, "resource_name", "resourceName") || null,
	};
}

export function createTregClient(
	rawBaseUrl?: string | null,
	fetchImpl: typeof fetch = fetch
): TregClient {
	const baseUrl = tregBaseUrl(rawBaseUrl);

	async function request(
		path: string,
		init: RequestInit
	): Promise<{ body: unknown; headers: Headers; ok: boolean; status: number }> {
		let res: Response;
		try {
			res = await fetchImpl(`${baseUrl}${path}`, {
				...init,
				redirect: "manual",
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch {
			throw new TregApiError(502, "Could not reach Treg.");
		}
		const text = await res.text().catch(() => "");
		let body: unknown = null;
		if (text) {
			try {
				body = JSON.parse(text);
			} catch {
				body = { message: text.slice(0, 300) };
			}
		}
		return { ok: res.ok, status: res.status, body, headers: res.headers };
	}

	function fail(
		res: { body: unknown; status: number },
		fallback: string
	): never {
		throw new TregApiError(
			res.status >= 400 ? res.status : 502,
			errorMessageFrom(res.body, fallback)
		);
	}

	return {
		baseUrl,

		async startCliPairing() {
			const res = await request("/auth/cli/start", {
				method: "POST",
				headers: { Accept: "application/json" },
			});
			if (!res.ok) {
				fail(res, "Treg did not start the sign-in.");
			}
			const obj = asRecord(res.body);
			const loginId = stringField(obj, "login_id", "loginId");
			const code = stringField(obj, "code");
			if (!(loginId && code)) {
				throw new TregApiError(502, "Treg did not start the sign-in.");
			}
			const url = `${baseUrl}/login?cli=${encodeURIComponent(loginId)}`;
			return { loginId, code, url };
		},

		async pollCliPairing(loginId) {
			const res = await request(
				`/auth/cli/poll?login_id=${encodeURIComponent(loginId)}`,
				{ method: "GET", headers: { Accept: "application/json" } }
			);
			if (res.status === 404 || res.status === 410) {
				return { status: "expired" };
			}
			if (!res.ok) {
				fail(res, "Treg did not answer the sign-in check.");
			}
			const obj = asRecord(res.body);
			const token = stringField(obj, "token", "access_token");
			if (token) {
				const email = stringField(obj, "email");
				return { status: "approved", token, ...(email ? { email } : {}) };
			}
			const status = stringField(obj, "status");
			return status === "expired" || status === "denied"
				? { status: "expired" }
				: { status: "pending" };
		},

		async startEmailLogin(email) {
			const res = await request("/auth/email/start", {
				method: "POST",
				headers: JSON_HEADERS,
				body: JSON.stringify({ email }),
			});
			if (!res.ok) {
				fail(res, "Treg did not send the code.");
			}
			return { sent: true };
		},

		async verifyEmailLogin(email, code) {
			const res = await request("/auth/email/verify", {
				method: "POST",
				headers: JSON_HEADERS,
				body: JSON.stringify({ email, code }),
			});
			if (!res.ok) {
				fail(res, "That code did not work.");
			}
			const obj = asRecord(res.body);
			const token = stringField(obj, "token");
			if (!token) {
				throw new TregApiError(502, "Treg did not send a sign-in key.");
			}
			return { token, email: stringField(obj, "email") || email };
		},

		async getMe(token) {
			const res = await request("/auth/me", {
				method: "GET",
				headers: tregHeaders(token),
			});
			if (!res.ok) {
				return { email: null };
			}
			return { email: stringField(asRecord(res.body), "email") || null };
		},

		async listOrgs(token) {
			const res = await request("/orgs", {
				method: "GET",
				headers: tregHeaders(token),
			});
			if (res.status === 401 || res.status === 403) {
				throw new TregApiError(400, "Treg did not accept that key.");
			}
			if (!res.ok) {
				fail(res, "Treg did not list the teams.");
			}
			return listFrom(res.body, "orgs")
				.map((item) => {
					const obj = asRecord(item);
					const slug = stringField(obj, "slug");
					const role = stringField(obj, "role");
					return slug
						? {
								slug,
								name: stringField(obj, "name") || slug,
								...(role ? { role } : {}),
							}
						: null;
				})
				.filter((item): item is TregOrg => item !== null);
		},

		async listConnections(token, orgSlug) {
			const res = await request("/connections", {
				method: "GET",
				headers: tregHeaders(token, orgSlug),
			});
			if (!res.ok) {
				fail(res, "Treg did not list the linked accounts.");
			}
			return listFrom(res.body, "connections")
				.map(toConnection)
				.filter((item): item is TregConnection => item !== null);
		},

		async startOAuthConnection(input) {
			const res = await request("/oauth/start", {
				method: "POST",
				headers: tregHeaders(input.token, input.orgSlug, {
					"Content-Type": "application/json",
				}),
				body: JSON.stringify({
					provider: input.provider,
					...(input.capability ? { capability: input.capability } : {}),
					...(input.name ? { name: input.name } : {}),
				}),
			});
			if (!res.ok) {
				fail(res, "Treg did not open the sign-in.");
			}
			const obj = asRecord(res.body);
			const consentUrl = stringField(obj, "consent_url", "auth_url", "url");
			if (!consentUrl.startsWith("https://")) {
				throw new TregApiError(502, "Treg did not open the sign-in.");
			}
			return { consentUrl, state: stringField(obj, "state") };
		},

		async callTool(input) {
			if (!ENDPOINT_ID.test(input.endpointId)) {
				throw new TregApiError(400, "That Treg call is not known.");
			}
			const method = input.method ?? "POST";
			const extra: Record<string, string> = { ...input.headers };
			if (method !== "GET") {
				extra["Content-Type"] = "application/json";
			}
			if (typeof input.maxCostUsd === "number" && input.maxCostUsd > 0) {
				extra["X-Treg-Route-Max-Cost"] = String(input.maxCostUsd);
			}
			const query = new URLSearchParams(input.query ?? {}).toString();
			const res = await request(
				`/call/${input.endpointId}${query ? `?${query}` : ""}`,
				{
					method,
					headers: tregHeaders(input.token, input.orgSlug, extra),
					...(method === "GET"
						? {}
						: { body: JSON.stringify(input.body ?? {}) }),
				}
			);
			const costMicro = Number(res.headers.get("X-Treg-Cost-Micro") ?? "NaN");
			return {
				ok: res.ok,
				status: res.status,
				data: res.body,
				headers: res.headers,
				refused: res.headers.get("X-Treg-Error") === "1",
				costUsd: Number.isFinite(costMicro) ? costMicro / 1_000_000 : null,
			};
		},
	};
}
