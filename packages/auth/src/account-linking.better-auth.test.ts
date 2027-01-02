import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import {
	accountLinkingOptions,
	SOCIAL_SIGNUP_EMAIL_UNVERIFIED,
	validateSocialUserInfo,
} from "./account-linking";
import { passwordResetOptions } from "./password-reset";
import { verifiedAddressHooks } from "./verified-address";

// One address is one account, inside the real better-auth server (in
// memory) with the options createAuth gives it: a GitHub sign-in joins the
// account made with a password, and an account made with GitHub gets a
// password by the emailed link. GitHub itself is stubbed: its token
// endpoint answers through fetch, its profile through getUserInfo.

const API = "https://api.updatenight.test";
const WEB = "https://app.updatenight.test";
const ADDRESS = "ada@example.com";
const PASSWORD = "first-password-123";
const NEW_PASSWORD = "second-password-456";

type Row = Record<string, unknown>;

interface GitHubProfile {
	email: string;
	emailVerified: boolean;
	id: string;
}

function makeServer() {
	const db: Record<string, Row[]> = {
		account: [],
		session: [],
		user: [],
		verification: [],
	};
	const mailed: string[] = [];
	// The accounts whose two-step methods were removed.
	const forgotten: string[] = [];
	const forgetMethods = (userId: string) => {
		forgotten.push(userId);
		return Promise.resolve();
	};
	const github: { profile: GitHubProfile } = {
		profile: { email: ADDRESS, emailVerified: true, id: "4242" },
	};
	// The database of the server, for the callback in its options.
	let database:
		| (() => Promise<{
				adapter: {
					update: (input: {
						model: "user";
						update: Row;
						where: { field: string; value: string }[];
					}) => Promise<unknown>;
				};
		  }>)
		| undefined;

	const server = betterAuth({
		account: { accountLinking: accountLinkingOptions },
		baseURL: API,
		database: memoryAdapter(db),
		databaseHooks: {
			user: {
				update: verifiedAddressHooks({
					forgetMethods,
					signedInUserId: async () => undefined,
					syncCustomer: async () => 0,
				}),
			},
		},
		emailAndPassword: {
			enabled: true,
			...passwordResetOptions({
				forgetMethods,
				markVerified: async (userId) => {
					const auth = await database?.();
					await auth?.adapter.update({
						model: "user",
						update: { emailVerified: true },
						where: [{ field: "id", value: userId }],
					});
				},
				sendLink: (_user, url) => {
					mailed.push(url);
					return Promise.resolve();
				},
				syncCustomer: async () => 0,
			}),
		},
		logger: { disabled: true },
		secret: "account-linking-test-secret-with-more-than-32-characters",
		socialProviders: {
			github: {
				clientId: "client-id",
				clientSecret: "client-secret",
				// The profile of GitHub as the provider reads it, cut to what
				// sign-in uses.
				getUserInfo: (async () => ({
					data: { id: github.profile.id },
					user: {
						email: github.profile.email,
						emailVerified: github.profile.emailVerified,
						id: github.profile.id,
						name: "Ada",
					},
				})) as never,
			},
		},
		trustedOrigins: [WEB],
		user: { validateUserInfo: validateSocialUserInfo },
	});
	database = () => server.$context;
	return { db, forgotten, github, mailed, server };
}

type Server = ReturnType<typeof makeServer>;

const cookieOf = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");

const post = (server: Server, path: string, body: Row, cookie = "") =>
	server.server.handler(
		new Request(`${API}/api/auth${path}`, {
			body: JSON.stringify(body),
			headers: { "content-type": "application/json", cookie, origin: WEB },
			method: "POST",
		})
	);

/** "Continue with GitHub", through GitHub and back: where it lands. */
async function continueWithGitHub(server: Server): Promise<{
	cookie: string;
	location: URL;
}> {
	const start = await post(server, "/sign-in/social", {
		callbackURL: `${WEB}/`,
		errorCallbackURL: `${WEB}/login`,
		provider: "github",
	});
	const { url } = (await start.json()) as { url: string };
	const state = new URL(url).searchParams.get("state") ?? "";
	const back = await server.server.handler(
		new Request(
			`${API}/api/auth/callback/github?code=from-github&state=${state}`,
			{ headers: { cookie: cookieOf(start) } }
		)
	);
	return {
		cookie: cookieOf(back),
		location: new URL(back.headers.get("location") ?? "", WEB),
	};
}

const signIn = async (server: Server, password: string) =>
	(await post(server, "/sign-in/email", { email: ADDRESS, password })).status;

const usersOf = (server: Server) => server.db.user ?? [];
const providersOf = (server: Server) =>
	(server.db.account ?? []).map((account) => account.providerId).sort();

let fetchSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
	const realFetch = globalThis.fetch;
	fetchSpy = spyOn(globalThis, "fetch").mockImplementation(((
		input: RequestInfo | URL,
		init?: RequestInit
	) => {
		const url = input instanceof Request ? input.url : String(input);
		if (url.startsWith("https://github.com/login/oauth/access_token")) {
			return Promise.resolve(
				Response.json({
					access_token: "github-token",
					scope: "read:user,user:email",
					token_type: "bearer",
				})
			);
		}
		return realFetch(input, init);
	}) as typeof fetch);
});
afterEach(() => {
	fetchSpy.mockRestore();
});

describe("GitHub sign-in with the address of an account made with a password", () => {
	test("joins that account: one user, both ways in, address verified", async () => {
		const server = makeServer();
		await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: PASSWORD,
		});

		const { location, cookie } = await continueWithGitHub(server);

		expect(location.pathname).toBe("/");
		expect(location.searchParams.get("error")).toBeNull();
		expect(cookie).toContain("session_token");
		expect(usersOf(server)).toHaveLength(1);
		expect(usersOf(server)[0]?.emailVerified).toBe(true);
		expect(providersOf(server)).toContain("github");
		expect(server.forgotten).toEqual([String(usersOf(server)[0]?.id)]);
	});

	test("removes the unproven password and signs out every earlier session", async () => {
		const server = makeServer();
		const signUp = await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: PASSWORD,
		});
		const earlier = cookieOf(signUp);

		await continueWithGitHub(server);

		// Anybody could have typed the address and that password.
		expect(providersOf(server)).toEqual(["github"]);
		expect(await signIn(server, PASSWORD)).toBe(401);
		const session = await server.server.api.getSession({
			headers: new Headers({ cookie: earlier }),
		});
		expect(session).toBeNull();
	});

	test("is refused when GitHub has not verified the address, and nothing is joined", async () => {
		const server = makeServer();
		await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: PASSWORD,
		});
		server.github.profile.emailVerified = false;

		const { location } = await continueWithGitHub(server);

		expect(location.pathname).toBe("/login");
		expect(location.searchParams.get("error")).toBe("account_not_linked");
		expect(providersOf(server)).toEqual(["credential"]);
		expect(await signIn(server, PASSWORD)).toBe(200);
	});
});

describe("an account made with GitHub", () => {
	test("cannot be made when GitHub has not verified the address", async () => {
		const server = makeServer();
		server.github.profile.emailVerified = false;

		const { location } = await continueWithGitHub(server);

		expect(location.searchParams.get("error")).toBe(
			SOCIAL_SIGNUP_EMAIL_UNVERIFIED
		);
		expect(usersOf(server)).toHaveLength(0);
	});

	test("gets a password by the emailed link and then signs in with either, as one user", async () => {
		const server = makeServer();
		await continueWithGitHub(server);
		expect(await signIn(server, NEW_PASSWORD)).toBe(401);

		// Sign-up with the same address does not make a second account.
		const twice = await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: NEW_PASSWORD,
		});
		expect(twice.status).toBe(422);
		expect(usersOf(server)).toHaveLength(1);

		await post(server, "/request-password-reset", {
			email: ADDRESS,
			redirectTo: `${WEB}/reset-password`,
		});
		expect(server.mailed).toHaveLength(1);
		const link = await server.server.handler(
			new Request(server.mailed[0] ?? "")
		);
		const token =
			new URL(link.headers.get("location") ?? "", WEB).searchParams.get(
				"token"
			) ?? "";
		const reset = await post(server, "/reset-password", {
			newPassword: NEW_PASSWORD,
			token,
		});
		expect(reset.status).toBe(200);

		expect(await signIn(server, NEW_PASSWORD)).toBe(200);
		expect(server.forgotten).toEqual([]);
		expect(providersOf(server)).toEqual(["credential", "github"]);
		const { location } = await continueWithGitHub(server);
		expect(location.pathname).toBe("/");
		expect(usersOf(server)).toHaveLength(1);
	});
});

describe("an account made with a password that sets a new one by the emailed link", () => {
	test("is verified by it, so a later GitHub sign-in keeps the new password", async () => {
		const server = makeServer();
		await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: PASSWORD,
		});
		await post(server, "/request-password-reset", {
			email: ADDRESS,
			redirectTo: `${WEB}/reset-password`,
		});
		const link = await server.server.handler(
			new Request(server.mailed[0] ?? "")
		);
		const token =
			new URL(link.headers.get("location") ?? "", WEB).searchParams.get(
				"token"
			) ?? "";
		await post(server, "/reset-password", { newPassword: NEW_PASSWORD, token });
		expect(usersOf(server)[0]?.emailVerified).toBe(true);
		expect(server.forgotten).toEqual([String(usersOf(server)[0]?.id)]);

		await continueWithGitHub(server);

		// The address was proven before, so nothing more is removed.
		expect(server.forgotten).toHaveLength(1);
		expect(providersOf(server)).toEqual(["credential", "github"]);
		expect(await signIn(server, NEW_PASSWORD)).toBe(200);
		expect(await signIn(server, PASSWORD)).toBe(401);
	});
});

describe("the ways into one account", () => {
	const disconnect = async (server: Server, provider: string, cookie: string) =>
		(
			await post(
				server,
				"/unlink-account",
				{
					accountId: server.db.account?.find(
						(account) => account.providerId === provider
					)?.id,
				},
				cookie
			)
		).status;

	test("the only one cannot be removed", async () => {
		const server = makeServer();
		const { cookie } = await continueWithGitHub(server);

		expect(await disconnect(server, "github", cookie)).toBe(400);
		expect(providersOf(server)).toEqual(["github"]);
	});

	test("one of two can be removed by its own account, and the other then stays", async () => {
		const server = makeServer();
		await continueWithGitHub(server);
		await server.server.api.requestPasswordReset({ body: { email: ADDRESS } });
		const token = new URL(server.mailed[0] ?? "").pathname.split("/").pop();
		await post(server, "/reset-password", { newPassword: NEW_PASSWORD, token });
		const { cookie } = await continueWithGitHub(server);

		expect(await disconnect(server, "github", "")).toBe(401);
		expect(providersOf(server)).toEqual(["credential", "github"]);
		expect(await disconnect(server, "github", cookie)).toBe(200);
		expect(providersOf(server)).toEqual(["credential"]);
		expect(await disconnect(server, "credential", cookie)).toBe(400);
		expect(await signIn(server, NEW_PASSWORD)).toBe(200);
	});

	test("an address in other capitals is the same address", async () => {
		const server = makeServer();
		await post(server, "/sign-up/email", {
			email: ADDRESS,
			name: "Ada",
			password: PASSWORD,
		});
		server.github.profile.email = "Ada@Example.com";

		const { location } = await continueWithGitHub(server);

		expect(location.searchParams.get("error")).toBeNull();
		expect(usersOf(server)).toHaveLength(1);
		expect(providersOf(server)).toContain("github");
	});
});
