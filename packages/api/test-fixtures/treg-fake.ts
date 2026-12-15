// A stand-in for Treg's API in the admin Socials tests: it signs in with one
// known key, lists the teams and links it is given, and answers each catalog
// call from `reply`, recording every call.

import {
	TregApiError,
	type TregCallInput,
	type TregClient,
	type TregConnection,
	type TregOrg,
} from "../src/lib/treg/types.ts";

export const GOOD_TREG_KEY = "treg_test_key_0001";

export interface FakeReply {
	data?: unknown;
	headers?: Record<string, string>;
	status?: number;
}

export interface FakeTreg {
	calls: TregCallInput[];
	client: TregClient;
	connections: TregConnection[];
	orgs: TregOrg[];
	pairing: "approved" | "expired" | "pending";
	reply: Record<string, (input: TregCallInput) => FakeReply>;
}

export function fakeTreg(): FakeTreg {
	const state = {
		calls: [] as TregCallInput[],
		connections: [] as TregConnection[],
		orgs: [{ slug: "un", name: "Update Night" }] as TregOrg[],
		pairing: "pending" as FakeTreg["pairing"],
		reply: {} as FakeTreg["reply"],
	};
	const signedIn = (token: string): Promise<void> =>
		token === GOOD_TREG_KEY
			? Promise.resolve()
			: Promise.reject(new TregApiError(400, "Treg did not accept that key."));

	const client: TregClient = {
		baseUrl: "https://treg.to",
		startCliPairing: () =>
			Promise.resolve({
				code: "ABCD-1234",
				loginId: "login-1",
				url: "https://treg.to/login?cli=login-1",
			}),
		pollCliPairing: () =>
			Promise.resolve(
				state.pairing === "approved"
					? {
							status: "approved" as const,
							token: GOOD_TREG_KEY,
							email: "ops@example.com",
						}
					: { status: state.pairing }
			),
		startEmailLogin: () => Promise.resolve({ sent: true }),
		verifyEmailLogin: (email, code) =>
			code === "123456"
				? Promise.resolve({ email, token: GOOD_TREG_KEY })
				: Promise.reject(new TregApiError(400, "That code did not work.")),
		getMe: () => Promise.resolve({ email: "ops@example.com" }),
		listOrgs: (token) => signedIn(token).then(() => state.orgs),
		listConnections: (token) => signedIn(token).then(() => state.connections),
		startOAuthConnection: (input) =>
			signedIn(input.token).then(() => ({
				consentUrl: `https://treg.to/oauth/consent?provider=${input.provider}`,
				state: "state-1",
			})),
		callTool: (input) => {
			state.calls.push(input);
			const answer = state.reply[input.endpointId]?.(input) ?? {
				status: 404,
				data: { detail: "unknown endpoint" },
			};
			const status = answer.status ?? 200;
			return Promise.resolve({
				ok: status < 300,
				status,
				data: answer.data ?? null,
				headers: new Headers(answer.headers ?? {}),
				refused: false,
				costUsd: 0.015,
			});
		},
	};
	return Object.assign(state, { client });
}
