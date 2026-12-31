import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { organization } from "better-auth/plugins";
import {
	EMAIL_NOT_SENT_CODE,
	EMAIL_NOT_SENT_WORDS,
	invitationMail,
	verificationMail,
} from "./account-mail.ts";

// The mails of account-mail.ts inside the real better-auth server (in
// memory): what the page is told when a mail did not go out. No mail is sent;
// `answer` is what the mail package would have said.

const API = "https://api.updatenight.test";
const OWNER = "owner@example.test";
const GUEST = "guest@example.test";

type Answer = "failed" | "sent" | "skipped" | "throws";
let answer: Answer = "sent";
let mailed: string[] = [];

function send(to: string) {
	mailed.push(to);
	return answer === "throws"
		? Promise.reject(new Error("the template broke"))
		: Promise.resolve({ status: answer });
}

function makeServer() {
	let signedInUserId: (headers: Headers) => Promise<string | undefined> = () =>
		Promise.resolve(undefined);
	let cancel: (id: string) => Promise<unknown> = () => Promise.resolve();
	const invite = invitationMail({
		cancel: (id) => cancel(id),
		send: (data: { email: string; invitation: { id: string } }) =>
			send(data.email),
	});
	const auth = betterAuth({
		baseURL: API,
		database: memoryAdapter({
			account: [],
			invitation: [],
			member: [],
			organization: [],
			session: [],
			user: [],
			verification: [],
		}),
		emailAndPassword: { enabled: true },
		emailVerification: {
			sendVerificationEmail: verificationMail({
				send,
				signedInUserId: (headers) => signedInUserId(headers),
			}),
		},
		logger: { disabled: true },
		plugins: [
			organization({
				organizationHooks: {
					afterCreateInvitation: invite.afterCreateInvitation,
				},
				sendInvitationEmail: invite.sendInvitationEmail,
			}),
		],
		rateLimit: { enabled: false },
		secret: "account-mail-test-secret-with-more-than-32-characters",
	});
	signedInUserId = async (headers) =>
		(await auth.api.getSession({ headers }))?.user.id;
	// As createAuth does it.
	cancel = async (id) =>
		(await auth.$context).adapter.update({
			model: "invitation",
			update: { status: "canceled" },
			where: [{ field: "id", value: id }],
		});
	/** How many stored invitations have this status. */
	const invitationsThatAre = async (status: string) =>
		(await auth.$context).adapter.count({
			model: "invitation",
			where: [{ field: "status", value: status }],
		});

	const post = (path: string, body: object, cookie?: string) =>
		auth.handler(
			new Request(`${API}/api/auth${path}`, {
				body: JSON.stringify(body),
				headers: {
					"content-type": "application/json",
					origin: API,
					...(cookie ? { cookie } : {}),
				},
				method: "POST",
			})
		);
	/** Makes the owner's account and answers the cookie of its session. */
	const signUp = async () => {
		const response = await post("/sign-up/email", {
			email: OWNER,
			name: "Owner",
			password: "a-long-password",
		});
		expect(response.status).toBe(200);
		return response.headers
			.getSetCookie()
			.map((line) => line.split(";")[0])
			.join("; ");
	};
	return { invitationsThatAre, post, signUp };
}

async function makeTeam() {
	const server = makeServer();
	const cookie = await server.signUp();
	const made = await server.post(
		"/organization/create",
		{ name: "A Major", slug: "a-major" },
		cookie
	);
	const team = (await made.json()) as { id: string };
	return {
		invitationsThatAre: server.invitationsThatAre,
		invite: () =>
			server.post(
				"/organization/invite-member",
				{ email: GUEST, organizationId: team.id, role: "member" },
				cookie
			),
	};
}

let logged: ReturnType<typeof spyOn>;
beforeEach(() => {
	answer = "sent";
	mailed = [];
	logged = spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
	logged.mockRestore();
});

describe("an invitation to a team", () => {
	it("is pending once its email went out", async () => {
		for (const good of ["sent", "skipped"] as const) {
			answer = good;
			const { invitationsThatAre, invite } = await makeTeam();
			expect((await invite()).status).toBe(200);
			expect(await invitationsThatAre("pending")).toBe(1);
		}
		expect(mailed).toEqual([GUEST, GUEST]);
	});

	it("is refused and taken back when the email failed, and works on the next try", async () => {
		for (const bad of ["failed", "throws"] as const) {
			answer = bad;
			const { invitationsThatAre, invite } = await makeTeam();
			const refused = await invite();
			expect(refused.status).toBe(503);
			expect(await refused.json()).toMatchObject({
				code: EMAIL_NOT_SENT_CODE,
				message: EMAIL_NOT_SENT_WORDS.invitation,
			});
			expect(await invitationsThatAre("pending")).toBe(0);
			expect(await invitationsThatAre("canceled")).toBe(1);

			answer = "sent";
			expect((await invite()).status).toBe(200);
			expect(await invitationsThatAre("pending")).toBe(1);
		}
	});
});

describe("a new verification email", () => {
	const PATH = "/send-verification-email";

	it("tells the signed-in owner of the account when it failed", async () => {
		const { post, signUp } = makeServer();
		const cookie = await signUp();
		expect((await post(PATH, { email: OWNER }, cookie)).status).toBe(200);

		for (const bad of ["failed", "throws"] as const) {
			answer = bad;
			const refused = await post(PATH, { email: OWNER }, cookie);
			expect(refused.status).toBe(503);
			expect(await refused.json()).toMatchObject({
				code: EMAIL_NOT_SENT_CODE,
				message: EMAIL_NOT_SENT_WORDS.verification,
			});
		}
		expect(mailed).toEqual([OWNER, OWNER, OWNER]);
	});

	it("answers everybody else the same, with or without an account", async () => {
		const { post, signUp } = makeServer();
		await signUp();
		answer = "failed";

		const known = await post(PATH, { email: OWNER });
		const unknown = await post(PATH, { email: GUEST });

		expect(mailed).toEqual([OWNER]);
		expect(known.status).toBe(200);
		expect(unknown.status).toBe(200);
		expect(await known.json()).toEqual(await unknown.json());
	});
});
