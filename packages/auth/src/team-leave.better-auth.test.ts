import { beforeEach, expect, it } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { organization } from "better-auth/plugins";
import { teamLeave } from "./team-leave.ts";

// Leaving a team inside the real better-auth server (in memory): the step of
// team-leave.ts runs for who left, and only when they did leave.

const API = "https://api.updatenight.test";

let left: { organizationId: string; userId: string }[] = [];

function makeServer() {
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
		logger: { disabled: true },
		plugins: [
			organization(),
			teamLeave(({ organizationId, userId }) => {
				left.push({ organizationId, userId });
				return Promise.resolve();
			}),
		],
		rateLimit: { enabled: false },
		secret: "team-leave-test-secret-with-more-than-32-characters",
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
	/** Makes an account and answers its id and the cookie of its session. */
	const signUp = async (name: string) => {
		const response = await post("/sign-up/email", {
			email: `${name}@example.test`,
			name,
			password: "a-long-password",
		});
		expect(response.status).toBe(200);
		const { user } = (await response.json()) as { user: { id: string } };
		const cookie = response.headers
			.getSetCookie()
			.map((line) => line.split(";")[0])
			.join("; ");
		return { cookie, id: user.id };
	};
	const addAdmin = async (organizationId: string, userId: string) => {
		await (await auth.$context).adapter.create({
			data: { createdAt: new Date(), organizationId, role: "admin", userId },
			model: "member",
		});
	};
	return { addAdmin, post, signUp };
}

beforeEach(() => {
	left = [];
});

it("runs the step for an admin who left, and not when leaving is refused", async () => {
	const { addAdmin, post, signUp } = makeServer();
	const owner = await signUp("owner");
	const colleague = await signUp("colleague");
	const made = await post(
		"/organization/create",
		{ name: "A Major", slug: "a-major" },
		owner.cookie
	);
	const { id: organizationId } = (await made.json()) as { id: string };
	await addAdmin(organizationId, colleague.id);
	const leave = (cookie: string) =>
		post("/organization/leave", { organizationId }, cookie);

	// The only owner cannot leave.
	expect((await leave(owner.cookie)).status).toBe(400);
	expect(left).toEqual([]);

	expect((await leave(colleague.cookie)).status).toBe(200);
	expect(left).toEqual([{ organizationId, userId: colleague.id }]);

	// Whoever is out already is told so, and nothing runs again.
	expect((await leave(colleague.cookie)).status).toBe(400);
	expect(left).toHaveLength(1);
});
