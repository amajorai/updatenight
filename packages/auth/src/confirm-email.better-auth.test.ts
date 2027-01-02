import { describe, expect, it } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { verificationMail } from "./account-mail.ts";
import { confirmPageUrl } from "./confirm-page.ts";
import { verifiedAddressHooks } from "./verified-address.ts";

// Confirming an address inside the real better-auth server (in memory), from
// the sign-up to the press on the button of the page: the mail goes out by
// itself, and a member who is signed in keeps the password (#728).

const API = "https://api.updatenight.test";
const WEB = "https://app.updatenight.test";
const EMAIL = "ada@example.test";
const PASSWORD = "first-password-123";

type Row = Record<string, unknown>;

function makeServer() {
	const db: Record<string, Row[]> = {
		account: [],
		session: [],
		user: [],
		verification: [],
	};
	const links: string[] = [];
	let signedInUserId: (headers: Headers) => Promise<string | undefined> = () =>
		Promise.resolve(undefined);
	const auth = betterAuth({
		baseURL: API,
		database: memoryAdapter(db),
		databaseHooks: {
			user: {
				update: verifiedAddressHooks({
					forgetMethods: async () => undefined,
					signedInUserId: (headers) => signedInUserId(headers),
					syncCustomer: async () => undefined,
				}),
			},
		},
		emailAndPassword: { enabled: true },
		emailVerification: {
			autoSignInAfterVerification: true,
			sendOnSignUp: true,
			sendVerificationEmail: verificationMail({
				send: (_email, url) => {
					links.push(confirmPageUrl(url, WEB));
					return Promise.resolve({ status: "sent" });
				},
				signedInUserId: (headers) => signedInUserId(headers),
			}),
		},
		logger: { disabled: true },
		rateLimit: { enabled: false },
		secret: "confirm-email-test-secret-with-more-than-32-characters",
		trustedOrigins: [WEB],
	});
	signedInUserId = async (headers) =>
		(await auth.api.getSession({ headers }))?.user.id;

	const cookieOf = (response: Response) =>
		response.headers
			.getSetCookie()
			.map((line) => line.split(";")[0])
			.join("; ");
	const post = (path: string, body: Row) =>
		auth.handler(
			new Request(`${API}/api/auth${path}`, {
				body: JSON.stringify(body),
				headers: { "content-type": "application/json", origin: WEB },
				method: "POST",
			})
		);
	return {
		/** What the button of the page asks, with the token of the mail. */
		confirm: (cookie = "") => {
			const token = new URL(links.at(-1) ?? "").searchParams.get("token") ?? "";
			return auth.handler(
				new Request(
					`${API}/api/auth/verify-email?via=web&token=${encodeURIComponent(token)}`,
					{ headers: { cookie } }
				)
			);
		},
		cookieOf,
		db,
		links,
		signIn: async () =>
			(await post("/sign-in/email", { email: EMAIL, password: PASSWORD }))
				.status,
		signUp: async (email = EMAIL) =>
			cookieOf(
				await post("/sign-up/email", { email, name: "Ada", password: PASSWORD })
			),
		userId: async (cookie: string) =>
			await signedInUserId(new Headers({ cookie })),
	};
}

describe("confirming the address of a new account", () => {
	it("starts with a mail that the sign-up sends by itself", async () => {
		const server = makeServer();
		await server.signUp();

		expect(server.links).toHaveLength(1);
		expect(server.links[0]).toStartWith(`${WEB}/confirm-email?token=`);
		expect(server.db.user?.[0]?.emailVerified).toBe(false);
	});

	it("keeps the password and the session of a member who is signed in", async () => {
		const server = makeServer();
		const cookie = await server.signUp();

		const answer = await server.confirm(cookie);

		expect(answer.status).toBe(200);
		expect(server.db.user?.[0]?.emailVerified).toBe(true);
		expect(server.db.session).toHaveLength(1);
		expect(await server.userId(cookie)).toBe(String(server.db.user?.[0]?.id));
		expect(await server.signIn()).toBe(200);
	});

	it("removes the password and the sessions for somebody who is not signed in", async () => {
		const server = makeServer();
		const before = await server.signUp();

		const answer = await server.confirm();

		expect(answer.status).toBe(200);
		expect(server.db.user?.[0]?.emailVerified).toBe(true);
		expect(await server.userId(before)).toBeUndefined();
		expect(await server.userId(server.cookieOf(answer))).toBe(
			String(server.db.user?.[0]?.id)
		);
		expect(await server.signIn()).toBe(401);
	});

	it("removes them too for a session of another account", async () => {
		const server = makeServer();
		const other = await server.signUp("other@example.test");
		await server.signUp();

		await server.confirm(other);

		expect(await server.signIn()).toBe(401);
	});

	it("signs nobody in when the link is used a second time", async () => {
		const server = makeServer();
		await server.confirm(await server.signUp());

		const again = await server.confirm();

		expect(again.status).toBe(200);
		expect(server.cookieOf(again)).toBe("");
		expect(await server.signIn()).toBe(200);
	});
});
