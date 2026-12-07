import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	setSystemTime,
	spyOn,
} from "bun:test";

// Every module that talks to a database, a mail provider, Polar or a sign-in
// provider is replaced here, in this one file. `betterAuth` hands back the
// options it was given, so the rules that live in those options (who may
// create an organization, what happens when an account is created, the cookie
// settings) are called directly.

const NOW = new Date("2026-11-27T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

const ENV_KEYS = [
	"CORS_EXTENSION_ORIGINS",
	"POLAR_PRODUCT_LIFETIME",
	"POLAR_PRODUCT_PRO",
	"POLAR_PRODUCT_STUDIO",
	"POLAR_PRODUCT_TEAM",
] as const;
const originalEnv = Object.fromEntries(
	ENV_KEYS.map((key) => [key, process.env[key]])
);

type Row = Record<string, unknown>;

const env: Record<string, string | undefined> = {};

// The database of the auth adapter: every write is recorded per collection.
let inserted: Record<string, Row[]> = {};
let updated: Record<string, { filter: Row; update: Row }[]> = {};
const database = {
	collection: (name: string) => ({
		insertOne: (document: Row) => {
			inserted[name] = [...(inserted[name] ?? []), document];
			return Promise.resolve({ acknowledged: true });
		},
		updateOne: (filter: Row, update: Row) => {
			updated[name] = [...(updated[name] ?? []), { filter, update }];
			return Promise.resolve({ modifiedCount: 1 });
		},
	}),
};

let storedSubscription: Row | null = null;
const findSubscription = mock((_filter: Row) => ({
	lean: async () => storedSubscription,
}));

interface SessionLike {
	// The role is whatever the database holds, so not only text.
	user?: { id: string; role?: unknown } | null;
}
let currentSession: SessionLike | null = null;
const getSession = mock(async (_input: { headers: Headers }) => currentSession);

interface AuthOptions {
	advanced: { defaultCookieAttributes: Row };
	databaseHooks: {
		user: {
			create: { after: (user: Row) => Promise<void> };
			update: {
				after: (user: Row | null, context?: unknown) => Promise<void>;
				before: (data: Row, context: unknown) => Promise<void>;
			};
		};
	};
	emailVerification: {
		autoSignInAfterVerification?: boolean;
		sendVerificationEmail: (input: {
			url: string;
			user: { email: string };
		}) => Promise<void>;
	};
	trustedOrigins: string[];
}
let authOptions: AuthOptions | undefined;

interface OrganizationOptions {
	allowUserToCreateOrganization: (user: Row) => Promise<boolean>;
	sendInvitationEmail: (params: unknown) => Promise<void>;
}
let organizationOptions: OrganizationOptions | undefined;
let checkoutOptions: Row | undefined;

let polarCustomers: Row[] = [];
const listCustomers = mock(async (_request: { email: string }) => ({
	result: { items: polarCustomers },
}));
const createCustomer = mock(async (_request: Row) => ({ id: "customer-new" }));
const updateCustomer = mock(async (_request: Row) => ({ id: "customer-1" }));
const createCheckout = mock(async (_request: Row, _options?: unknown) => ({
	url: "https://checkout.example.test/plan",
}));
// The options each Polar client was made with.
const polarClientOptions: Row[] = [];
class TestPolar {
	checkouts = { create: createCheckout };
	customers = {
		create: createCustomer,
		list: listCustomers,
		update: updateCustomer,
	};
	constructor(options: Row) {
		polarClientOptions.push(options);
	}
}
// The client the checkout route of the plugin was given.
let checkoutClient: TestPolar | undefined;

const sendWelcome = mock(async (_to: Row) => undefined);
const sendMagicLink = mock(async (_to: Row, _url: string) => undefined);
const sendAccountVerification = mock(
	async (_to: Row, _url: string) => undefined
);
let sentEmail: { html: string; subject: string; to: string } | undefined;

mock.module("@updatenight/db", () => ({
	client: { db: () => database },
	Subscription: { findOne: findSubscription },
}));
mock.module("@updatenight/env/server", () => ({ env }));
mock.module("@updatenight/email", () => ({
	sendAccountVerification,
	sendMagicLink,
	sendWelcome,
}));
mock.module("@updatenight/email/client", () => ({
	resend: {
		emails: {
			send: (value: { html: string; subject: string; to: string }) => {
				sentEmail = value;
				return Promise.resolve({});
			},
		},
	},
}));
mock.module("@polar-sh/sdk", () => ({ Polar: TestPolar }));
mock.module("@polar-sh/better-auth", () => ({
	checkout: (options: Row) => {
		checkoutOptions = options;
		return (client: TestPolar) => {
			checkoutClient = client;
			return {};
		};
	},
	// As the plugin does: every route in `use` is given the client.
	polar: (options: {
		client: TestPolar;
		use: ((client: TestPolar) => unknown)[];
	}) => {
		for (const route of options.use) {
			route(options.client);
		}
		return {};
	},
	portal: () => () => ({}),
}));
mock.module("@better-auth/expo", () => ({ expo: () => ({}) }));
mock.module("better-auth", () => ({
	betterAuth: (options: AuthOptions) => {
		authOptions = options;
		return { api: { getSession }, options };
	},
}));
mock.module("better-auth/adapters/mongodb", () => ({
	mongodbAdapter: () => ({}),
}));
mock.module("better-auth/plugins", () => ({
	admin: () => ({}),
	bearer: () => ({}),
	deviceAuthorization: () => ({}),
	organization: (options: OrganizationOptions) => {
		organizationOptions = options;
		return {};
	},
	username: () => ({}),
}));

// The Polar client of the plugin is made once, when the module is imported.
// NODE_ENV production with POLAR_SANDBOX true is the mix in which the former
// rule (NODE_ENV) and the one switch (POLAR_SANDBOX) pick different servers.
Object.assign(env, {
	NODE_ENV: "production",
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SANDBOX: "true",
});
const { createAuth, requireRole, requireUser } = await import("./index.ts");
// The real parser better-auth runs on the body of sign-up and update-user.
const { parseUserInput, toZodSchema } = await import("better-auth/db");

function configure(overrides: Record<string, string | undefined> = {}) {
	for (const key of Object.keys(env)) {
		delete env[key];
	}
	Object.assign(env, {
		BETTER_AUTH_SECRET: "auth-test-secret-with-more-than-32-characters",
		BETTER_AUTH_URL: "https://api.updatenight.test",
		CORS_ORIGIN: "https://app.updatenight.test",
		NODE_ENV: "production",
		POLAR_SUCCESS_URL: "https://app.updatenight.test/success",
		...overrides,
	});
	checkoutClient = undefined;
	createAuth();
	// createAuth sets it through the mock, which TypeScript cannot see.
	const client = checkoutClient as TestPolar | undefined;
	if (!(authOptions && organizationOptions && checkoutOptions && client)) {
		throw new Error("createAuth did not configure the auth server");
	}
	return {
		auth: authOptions,
		checkout: checkoutOptions,
		checkoutClient: client,
		organization: organizationOptions,
	};
}

const request = () =>
	new Request("https://api.updatenight.test/api/library", {
		headers: { cookie: "session=opaque" },
	});

// What a guard threw: a Response is the refusal, anything else is a failure.
async function refusal(guarded: Promise<unknown>): Promise<Response> {
	const thrown = await guarded.then(
		() => new Error("the guard let the request through"),
		(error: unknown) => error
	);
	if (!(thrown instanceof Response)) {
		throw thrown;
	}
	return thrown;
}

beforeEach(() => {
	setSystemTime(NOW);
	inserted = {};
	updated = {};
	storedSubscription = null;
	currentSession = null;
	polarCustomers = [];
	sentEmail = undefined;
	for (const key of ENV_KEYS) {
		delete process.env[key];
	}
	findSubscription.mockClear();
	getSession.mockClear();
	listCustomers.mockClear();
	createCustomer.mockClear();
	updateCustomer.mockClear();
	createCheckout.mockClear();
	sendWelcome.mockClear();
	sendMagicLink.mockClear();
	sendAccountVerification.mockClear();
});

afterEach(() => {
	setSystemTime();
});

afterAll(() => {
	for (const key of ENV_KEYS) {
		const value = originalEnv[key];
		if (value === undefined) {
			delete process.env[key];
		} else {
			process.env[key] = value;
		}
	}
});

describe("requireUser", () => {
	it("refuses a request without a session with 401", async () => {
		currentSession = null;
		expect((await refusal(requireUser(request()))).status).toBe(401);

		currentSession = { user: null };
		expect((await refusal(requireUser(request()))).status).toBe(401);
	});

	it("returns the user of the session the request's headers belong to", async () => {
		currentSession = { user: { id: "user-1", role: "user" } };
		const incoming = request();

		expect(await requireUser(incoming)).toMatchObject({
			id: "user-1",
			role: "user",
		});
		expect(getSession.mock.calls[0]?.[0].headers.get("cookie")).toBe(
			"session=opaque"
		);
	});
});

describe("requireRole", () => {
	it("refuses a request without a session with 401, whatever role is asked", async () => {
		for (const role of ["user", "editor", "admin"] as const) {
			expect((await refusal(requireRole(request(), role))).status).toBe(401);
		}
	});

	it("orders the roles user, editor, admin and refuses a lower one with 403", async () => {
		const allowed = {
			user: ["user", "editor", "admin"],
			editor: ["editor", "admin"],
			admin: ["admin"],
		} as const;
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const held of ["user", "editor", "admin"] as const) {
				currentSession = { user: { id: "user-1", role: held } };
				const guarded = requireRole(request(), needed);
				if ((allowed[needed] as readonly string[]).includes(held)) {
					expect(await guarded).toMatchObject({ id: "user-1", role: held });
				} else {
					expect((await refusal(guarded)).status).toBe(403);
				}
			}
		}
	});

	it("treats an account without a stored role as a user", async () => {
		currentSession = { user: { id: "user-1" } };

		expect(await requireRole(request(), "user")).toMatchObject({
			id: "user-1",
		});
		expect((await refusal(requireRole(request(), "editor"))).status).toBe(403);
		expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
	});

	it("treats a stored role of null as no stored role", async () => {
		currentSession = { user: { id: "user-1", role: null } };

		expect(await requireRole(request(), "user")).toMatchObject({
			id: "user-1",
		});
		expect((await refusal(requireRole(request(), "editor"))).status).toBe(403);
		expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
	});

	// A stored role this code does not know has no rank. It used to pass every
	// check, because `undefined < rank` is false (found by tests-auth).
	it("refuses a stored role it does not know", async () => {
		for (const role of ["owner", "superadmin", "ADMIN", "", "__proto__"]) {
			currentSession = { user: { id: "user-1", role } };
			expect((await refusal(requireRole(request(), "admin"))).status).toBe(403);
		}
	});

	it("refuses a stored role it does not know for every role asked, the user role too", async () => {
		const unknownRoles = [
			"owner",
			"ADMIN",
			"Admin",
			" admin",
			"admin ",
			"admin,user",
			"",
			"0",
			"2",
		];
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of unknownRoles) {
				currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses a stored role that is named like a member of every object", async () => {
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of [
				"__proto__",
				"constructor",
				"hasOwnProperty",
				"toString",
				"valueOf",
			]) {
				currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses a stored role that is not text, even one that reads like admin", async () => {
		for (const needed of ["user", "editor", "admin"] as const) {
			for (const role of [2, 0, true, false, ["admin"], { admin: true }]) {
				currentSession = { user: { id: "user-1", role } };

				expect((await refusal(requireRole(request(), needed))).status).toBe(
					403
				);
			}
		}
	});

	it("refuses everybody when the role asked for is not one it knows", async () => {
		for (const held of ["user", "editor", "admin", undefined]) {
			for (const needed of ["owner", "ADMIN", "", "constructor"]) {
				currentSession = { user: { id: "user-1", role: held } };

				expect(
					(await refusal(requireRole(request(), needed as "admin"))).status
				).toBe(403);
			}
		}
	});
});

describe("who may create an organization", () => {
	const mayCreate = (user: Row) =>
		configure().organization.allowUserToCreateOrganization(user);

	it("lets admins and editors create one without looking at their plan", async () => {
		expect(await mayCreate({ id: "user-1", role: "admin" })).toBe(true);
		expect(await mayCreate({ id: "user-1", role: "editor" })).toBe(true);
		expect(findSubscription).not.toHaveBeenCalled();
	});

	it("lets a user on a running Team or Lifetime plan create one", async () => {
		for (const tier of ["team", "lifetime"]) {
			storedSubscription = {
				tier,
				status: "active",
				currentPeriodEnd:
					tier === "team" ? new Date(NOW.getTime() + HOUR) : null,
			};

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(true);
		}
		expect(findSubscription).toHaveBeenCalledWith({ userId: "user-1" });
	});

	it("refuses every other plan and an account without a subscription", async () => {
		expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);

		for (const tier of ["free", "pro", "studio", "enterprise", ""]) {
			storedSubscription = { tier, status: "active" };

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);
		}
	});

	it("refuses a Team plan that has ended, was canceled or is not paid", async () => {
		for (const subscription of [
			{
				tier: "team",
				status: "active",
				currentPeriodEnd: new Date(NOW.getTime() - 1),
			},
			{ tier: "team", status: "active", currentPeriodEnd: NOW },
			{
				tier: "team",
				status: "active",
				expiresAt: new Date(NOW.getTime() - 1),
			},
			{ tier: "team", status: "canceled" },
			{ tier: "team", status: "past_due" },
			{ tier: "team", status: "expired" },
			{ tier: "team" },
		]) {
			storedSubscription = subscription;

			expect(await mayCreate({ id: "user-1", role: "user" })).toBe(false);
		}
	});

	it("does not take a role it does not know for a staff role", async () => {
		for (const role of ["owner", "ADMIN", "", undefined]) {
			expect(await mayCreate({ id: "user-1", role })).toBe(false);
		}
	});
});

describe("fields of an account that a request cannot set", () => {
	const userInput = (data: Row, action: "create" | "update"): Row =>
		parseUserInput(configure().auth as never, data, action);

	// personalOrgId names the organization whose quota a user spends. When a
	// user could write it, the user could point the account at somebody
	// else's organization.
	it("refuses personalOrgId, role and welcomeClosedAt in POST /update-user", () => {
		for (const field of ["personalOrgId", "role", "welcomeClosedAt"]) {
			for (const value of ["someone-elses-org", "admin", { $ne: null }]) {
				expect(() => userInput({ [field]: value }, "update")).toThrow(
					`${field} is not allowed to be set`
				);
			}
		}
		expect(userInput({ personalOrgId: "" }, "update")).toEqual({});
	});

	// /organization/create and /organization/update build their body schema
	// with toZodSchema(..., isClientSide: true), which drops input false
	// fields, so an owner cannot reset the quota of the own organization.
	it("lets no organization request set the quota counters or isPersonal", () => {
		configure();
		const fields = (
			organizationOptions as unknown as {
				schema: { organization: { additionalFields: Row } };
			}
		).schema.organization.additionalFields;
		expect(Object.keys(fields)).toContain("searchWindowUsed");
		expect(
			Object.keys(
				toZodSchema({ fields: fields as never, isClientSide: true }).shape
			)
		).toEqual([]);
	});

	it("keeps the defaults at sign-up whatever the request sends", () => {
		expect(
			userInput({ personalOrgId: "someone-elses-org", role: "admin" }, "create")
		).toEqual({ personalOrgId: "", role: "user" });
	});
});

describe("a new account", () => {
	const user = {
		id: "AbCdEf0123456789",
		email: "ada@example.com",
		name: "Ada Lovelace",
	};
	const created = (account: Row = user) =>
		configure().auth.databaseHooks.user.create.after(account);

	it("gets a personal organization that it owns", async () => {
		await created();

		expect(inserted.organization).toHaveLength(1);
		const organization = inserted.organization?.[0] as Row;
		expect(organization).toMatchObject({
			name: "Ada Lovelace",
			slug: "personal-abcdef01",
			isPersonal: true,
			searchWindowUsed: 0,
			searchWeekUsed: 0,
			chatWindowUsed: 0,
			chatWeekUsed: 0,
			createdAt: NOW,
			updatedAt: NOW,
		});
		expect(typeof organization.id).toBe("string");
		expect(inserted.member).toHaveLength(1);
		expect(inserted.member?.[0]).toMatchObject({
			userId: user.id,
			organizationId: organization.id,
			role: "owner",
		});
		// The account points at its own organization and at no other.
		expect(updated.user).toEqual([
			{
				filter: { _id: user.id },
				update: { $set: { personalOrgId: organization.id } },
			},
		]);
	});

	it("names the organization after the mailbox when the account has no name", async () => {
		await created({ id: "user-2-id", email: "grace@example.com" });

		expect(inserted.organization?.[0]).toMatchObject({ name: "grace" });
		expect(sendWelcome).toHaveBeenCalledWith({
			email: "grace@example.com",
			name: "grace",
		});
	});

	it("is created even when the welcome email or Polar fails", async () => {
		sendWelcome.mockImplementationOnce(() =>
			Promise.reject(new Error("mail provider is down"))
		);
		listCustomers.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);

		await created();

		expect(inserted.organization).toHaveLength(1);
		expect(inserted.member).toHaveLength(1);
		expect(updated.user).toHaveLength(1);
		// The failed email did not stop the Polar step from being tried.
		expect(listCustomers).toHaveBeenCalledTimes(1);
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("gets a Polar customer that carries the account id when none exists for the email", async () => {
		await created();

		expect(listCustomers).toHaveBeenCalledWith({ email: "ada@example.com" });
		expect(createCustomer).toHaveBeenCalledTimes(1);
		expect(createCustomer).toHaveBeenCalledWith({
			email: "ada@example.com",
			name: "Ada Lovelace",
			externalId: user.id,
		});
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("never takes a Polar customer that already belongs to another account", async () => {
		polarCustomers = [{ id: "customer-1", externalId: "another-account" }];

		await created();

		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("is linked to its existing Polar customer once the email is verified", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await created({ ...user, emailVerified: true });

		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).toHaveBeenCalledTimes(1);
		expect(updateCustomer).toHaveBeenCalledWith({
			id: "customer-1",
			customerUpdate: { externalId: user.id },
		});
	});

	// Sign-up with email and password does not verify the address. Such an
	// account used to be made the owner of an existing Polar customer with that
	// address, so the customer portal and every later purchase of that customer
	// belonged to whoever typed the address first (found by tests-auth).
	it("does not take over an existing Polar customer while the email is not verified", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await created({ ...user, emailVerified: false });

		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("leaves an existing Polar customer alone unless the account says exactly that the email is verified", async () => {
		for (const emailVerified of [undefined, null, false, "true", 1, {}]) {
			polarCustomers = [{ id: "customer-1", externalId: null }];
			listCustomers.mockClear();

			await created({ ...user, emailVerified });

			// The customer was looked up, and then neither taken nor doubled.
			expect(listCustomers).toHaveBeenCalledTimes(1);
			expect(updateCustomer).not.toHaveBeenCalled();
			expect(createCustomer).not.toHaveBeenCalled();
		}
	});

	it("is still created, with its organization, when its email belongs to an existing Polar customer", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await created({ ...user, emailVerified: false });

		expect(inserted.organization).toHaveLength(1);
		expect(inserted.member).toHaveLength(1);
		expect(updated.user).toHaveLength(1);
		expect(sendWelcome).toHaveBeenCalledTimes(1);
	});

	it("gets its own Polar customer when none exists, verified or not", async () => {
		for (const emailVerified of [true, false]) {
			createCustomer.mockClear();

			await created({ ...user, emailVerified });

			expect(createCustomer).toHaveBeenCalledTimes(1);
			expect(createCustomer).toHaveBeenCalledWith({
				email: "ada@example.com",
				name: "Ada Lovelace",
				externalId: user.id,
			});
			expect(updateCustomer).not.toHaveBeenCalled();
		}
	});

	it("never takes a Polar customer of another account, even with a verified email", async () => {
		polarCustomers = [{ id: "customer-1", externalId: "another-account" }];

		await created({ ...user, emailVerified: true });

		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("is created even when Polar fails while a verified account is linked", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];
		updateCustomer.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);

		await created({ ...user, emailVerified: true });

		expect(updateCustomer).toHaveBeenCalledTimes(1);
		expect(inserted.organization).toHaveLength(1);
		expect(inserted.member).toHaveLength(1);
	});
});

describe("an account whose email becomes verified", () => {
	const user = {
		id: "AbCdEf0123456789",
		email: "ada@example.com",
		name: "Ada Lovelace",
	};
	const userUpdated = (account: Row | null) =>
		configure().auth.databaseHooks.user.update.after(account);

	it("is linked to the Polar customer that existed before it", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await userUpdated({ ...user, emailVerified: true });

		expect(listCustomers).toHaveBeenCalledTimes(1);
		expect(listCustomers).toHaveBeenCalledWith({ email: "ada@example.com" });
		expect(updateCustomer).toHaveBeenCalledTimes(1);
		expect(updateCustomer).toHaveBeenCalledWith({
			id: "customer-1",
			customerUpdate: { externalId: user.id },
		});
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("is not linked by any other change while the email is not verified, and Polar is not even asked", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		for (const emailVerified of [undefined, null, false, "true", 1, {}]) {
			await userUpdated({ ...user, name: "New Name", emailVerified });
		}

		expect(listCustomers).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("never takes a Polar customer that already belongs to another account", async () => {
		polarCustomers = [{ id: "customer-1", externalId: "another-account" }];

		await userUpdated({ ...user, emailVerified: true });

		expect(updateCustomer).not.toHaveBeenCalled();
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("leaves the customer alone that is its own already", async () => {
		polarCustomers = [{ id: "customer-1", externalId: user.id }];

		await userUpdated({ ...user, emailVerified: true });

		expect(updateCustomer).not.toHaveBeenCalled();
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("creates no Polar customer when none exists", async () => {
		await userUpdated({ ...user, emailVerified: true });

		expect(listCustomers).toHaveBeenCalledTimes(1);
		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("stays verified and signed in when Polar fails", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];
		listCustomers.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);
		// The hook resolves: a throw here would fail the verification request.
		expect(await userUpdated({ ...user, emailVerified: true })).toBeUndefined();
		expect(updateCustomer).not.toHaveBeenCalled();

		updateCustomer.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);
		expect(await userUpdated({ ...user, emailVerified: true })).toBeUndefined();
		expect(updateCustomer).toHaveBeenCalledTimes(1);
	});

	it("ignores an update that matched no account or gives no email or id", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await userUpdated(null);
		await userUpdated({ id: user.id, emailVerified: true });
		await userUpdated({ id: user.id, email: "", emailVerified: true });
		await userUpdated({ email: user.email, emailVerified: true });

		expect(listCustomers).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("writes nothing to the database and sends no email", async () => {
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await userUpdated({ ...user, emailVerified: true });

		expect(inserted).toEqual({});
		expect(updated).toEqual({});
		expect(sendWelcome).not.toHaveBeenCalled();
	});
});

// Pre-account takeover: somebody signs up with the address of somebody else
// and a password. When the owner of the address later proves it, the
// password and sessions set before must not survive.
describe("an account at the moment its address is proven", () => {
	const USER_ID = "AbCdEf0123456789";
	const stored = {
		id: USER_ID,
		email: "ada@example.com",
		name: "Ada Lovelace",
		emailVerified: true,
	};
	let accounts: { id: string; providerId: string }[] = [];
	let sessions: { token: string }[] = [];
	const findAccounts = mock((_userId: string) =>
		Promise.resolve([...accounts])
	);
	const deleteAccount = mock((accountId: string) => {
		accounts = accounts.filter((account) => account.id !== accountId);
		return Promise.resolve();
	});
	const listSessions = mock((_userId: string) =>
		Promise.resolve([...sessions])
	);
	const deleteSessions = mock((tokens: string[]) => {
		sessions = sessions.filter((session) => !tokens.includes(session.token));
		return Promise.resolve();
	});
	const setUser = mock((_userId: string, _data: Row) => Promise.resolve({}));

	// The context better-auth hands both hooks of one update in one request,
	// with the session this request has set, if any.
	const requestContext = (newSession?: { token: string; userId: string }) => ({
		context: {
			internalAdapter: {
				deleteAccount,
				deleteSessions,
				findAccounts,
				listSessions,
				updateUser: setUser,
			},
			newSession: newSession ? { session: newSession, user: {} } : null,
		},
	});

	// One write of the user through better-auth: the before hook with the
	// data, then the after hook with the user as stored.
	async function write(data: Row, user: Row, context: unknown) {
		const hooks = configure().auth.databaseHooks.user.update;
		await hooks.before(data, context);
		await hooks.after(user, context);
	}

	beforeEach(() => {
		accounts = [
			{ id: "password", providerId: "credential" },
			{ id: "github", providerId: "github" },
		];
		sessions = [{ token: "set-before-1" }, { token: "set-before-2" }];
		for (const fn of [
			findAccounts,
			deleteAccount,
			listSessions,
			deleteSessions,
			setUser,
		]) {
			fn.mockClear();
		}
	});

	it("loses its password and every other session at a provider sign-in, keeping the new session", async () => {
		sessions.push({ token: "provider-sign-in" });
		polarCustomers = [{ id: "customer-1", externalId: null }];

		await write(
			{ emailVerified: true },
			stored,
			requestContext({ token: "provider-sign-in", userId: USER_ID })
		);

		expect(accounts).toEqual([{ id: "github", providerId: "github" }]);
		expect(sessions).toEqual([{ token: "provider-sign-in" }]);
		expect(setUser).not.toHaveBeenCalled();
		// Linked to Polar only after the cleanup.
		expect(updateCustomer).toHaveBeenCalledTimes(1);
	});

	it("loses them too by the link in the email, keeping only the session of who clicked", async () => {
		sessions.push({ token: "clicked-the-link" });

		await write(
			{ emailVerified: true },
			stored,
			requestContext({ token: "clicked-the-link", userId: USER_ID })
		);

		expect(accounts.map((account) => account.providerId)).toEqual(["github"]);
		expect(sessions).toEqual([{ token: "clicked-the-link" }]);
	});

	it("keeps no session at all when the request set none for this account", async () => {
		for (const context of [
			requestContext(),
			requestContext({ token: "set-before-1", userId: "another-account" }),
		]) {
			sessions = [{ token: "set-before-1" }, { token: "set-before-2" }];

			await write({ emailVerified: true }, stored, context);

			expect(sessions).toEqual([]);
		}
		expect(accounts.map((account) => account.providerId)).toEqual(["github"]);
	});

	it("leaves an account alone when the write does not mark it verified", async () => {
		// An account verified from the start never gets such a write, and
		// neither does a name change.
		for (const data of [
			{ name: "New Name" },
			{ emailVerified: false },
			{ emailVerified: "true" },
			{ emailVerified: 1 },
		]) {
			await write(data, stored, requestContext());
		}
		await configure().auth.databaseHooks.user.create.after(stored);

		expect(findAccounts).not.toHaveBeenCalled();
		expect(listSessions).not.toHaveBeenCalled();
		expect(accounts).toHaveLength(2);
		expect(sessions).toHaveLength(2);
	});

	it("cleans up only after the write of the same request", async () => {
		const hooks = configure().auth.databaseHooks.user.update;
		await hooks.before({ emailVerified: true }, requestContext());
		await hooks.after(stored, requestContext());
		await hooks.after(stored, undefined);

		expect(findAccounts).not.toHaveBeenCalled();
		expect(sessions).toHaveLength(2);
	});

	it("refuses to mark an address verified outside an auth request", async () => {
		for (const context of [null, undefined, {}, { context: {} }]) {
			await expect(
				configure().auth.databaseHooks.user.update.before(
					{ emailVerified: true },
					context
				)
			).rejects.toThrow("only be marked verified inside an auth request");
		}
		expect(
			await configure().auth.databaseHooks.user.update.before(
				{ name: "New Name" },
				null
			)
		).toBeUndefined();
	});

	it("fails closed: when the cleanup fails, the account is set back to unverified and the request fails", async () => {
		const quiet = spyOn(console, "error").mockImplementation(() => undefined);
		const failures = [
			() =>
				findAccounts.mockImplementationOnce(() =>
					Promise.reject(new Error("db down"))
				),
			() =>
				deleteAccount.mockImplementationOnce(() =>
					Promise.reject(new Error("db down"))
				),
			() =>
				listSessions.mockImplementationOnce(() =>
					Promise.reject(new Error("db down"))
				),
			() =>
				deleteSessions.mockImplementationOnce(() =>
					Promise.reject(new Error("db down"))
				),
		];
		polarCustomers = [{ id: "customer-1", externalId: null }];
		try {
			for (const fail of failures) {
				setUser.mockClear();
				fail();

				await expect(
					write({ emailVerified: true }, stored, requestContext())
				).rejects.toThrow("db down");

				expect(setUser).toHaveBeenCalledTimes(1);
				expect(setUser).toHaveBeenCalledWith(USER_ID, { emailVerified: false });
			}
			// Polar is not linked to an account whose cleanup failed.
			expect(listCustomers).not.toHaveBeenCalled();
		} finally {
			quiet.mockRestore();
		}
	});

	it("logs it when the account cannot even be set back to unverified", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => undefined);
		deleteSessions.mockImplementationOnce(() =>
			Promise.reject(new Error("db down"))
		);
		setUser.mockImplementationOnce(() => Promise.reject(new Error("db gone")));
		try {
			await expect(
				write({ emailVerified: true }, stored, requestContext())
			).rejects.toThrow("db down");

			expect(logged).toHaveBeenCalledTimes(2);
			expect(String(logged.mock.calls[1]?.[0])).toContain(
				"could not be set back to unverified"
			);
		} finally {
			logged.mockRestore();
		}
	});
});

describe("the email verification mail", () => {
	it("says that an account was made instead of sending the sign-in link", async () => {
		const { auth } = configure();

		await auth.emailVerification.sendVerificationEmail({
			user: { email: "ada@example.com" },
			url: "https://api.updatenight.test/api/auth/verify-email?token=t",
		});

		expect(sendAccountVerification).toHaveBeenCalledWith(
			{ email: "ada@example.com" },
			"https://api.updatenight.test/api/auth/verify-email?token=t"
		);
		expect(sendMagicLink).not.toHaveBeenCalled();
	});

	it("signs in whoever proves the address, so that one session is left", () => {
		expect(configure().auth.emailVerification.autoSignInAfterVerification).toBe(
			true
		);
	});
});

describe("session cookies and trusted origins", () => {
	it("sends cookies over TLS only and never to scripts in production", () => {
		const { auth } = configure({ NODE_ENV: "production" });

		expect(auth.advanced.defaultCookieAttributes).toEqual({
			httpOnly: true,
			sameSite: "none",
			secure: true,
		});
	});

	it("keeps cookies away from scripts in development too", () => {
		const { auth } = configure({ NODE_ENV: "development" });

		expect(auth.advanced.defaultCookieAttributes).toEqual({
			httpOnly: true,
			sameSite: "lax",
			secure: false,
		});
	});

	it("trusts only the web origin, the app scheme and configured extensions in production", () => {
		process.env.CORS_EXTENSION_ORIGINS = [
			"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
			"https://evil.example",
			"chrome-extension://too-short",
		].join(",");

		const { auth } = configure({ NODE_ENV: "production" });

		expect(auth.trustedOrigins).toEqual([
			"https://app.updatenight.test",
			"updatenight://",
			"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
		]);
	});

	it("adds the Expo development origins in development only", () => {
		const development = configure({ NODE_ENV: "development" }).auth
			.trustedOrigins;
		expect(development).toContain("exp://");
		expect(development).toContain("http://localhost:8081");

		for (const mode of ["production", "test"]) {
			const origins = configure({ NODE_ENV: mode }).auth.trustedOrigins;

			expect(origins.filter((origin) => origin.startsWith("exp:"))).toEqual([]);
			expect(origins).not.toContain("http://localhost:8081");
		}
	});
});

describe("plan checkout of the auth server", () => {
	it("sells only the plans for sale, and only to signed-in users", () => {
		process.env.POLAR_PRODUCT_PRO = "pro-yearly-product";
		process.env.POLAR_PRODUCT_LIFETIME = "lifetime-product";
		process.env.POLAR_PRODUCT_STUDIO = "studio-product";
		process.env.POLAR_PRODUCT_TEAM = "team-product";

		const { checkout } = configure();

		expect(checkout.authenticatedUsersOnly).toBe(true);
		expect(checkout.products).toEqual([
			{ productId: "pro-yearly-product", slug: "pro" },
			{ productId: "lifetime-product", slug: "lifetime" },
		]);
		expect(checkout.successUrl).toBe("https://app.updatenight.test/success");
	});

	// The plugin route sends the id of the signed-in account as
	// externalCustomerId. Polar may still put the order on an older customer
	// of the same email; the metadata names the account that paid.
	it("writes the signed-in account into the checkout metadata", async () => {
		const { checkoutClient: client } = configure();

		const checkout = await client.checkouts.create({
			externalCustomerId: "user-1",
			products: ["pro-yearly-product"],
		});

		expect(checkout.url).toBe("https://checkout.example.test/plan");
		expect(createCheckout).toHaveBeenCalledTimes(1);
		expect(createCheckout.mock.calls[0]?.[0]).toEqual({
			externalCustomerId: "user-1",
			products: ["pro-yearly-product"],
			metadata: { userId: "user-1" },
		});
	});

	it("drops metadata that came with the request, whatever it names", async () => {
		const { checkoutClient: client } = configure();

		for (const metadata of [
			{ userId: "someone-else" },
			{ type: "fast-track", toolRequestId: "x", userId: "someone-else" },
			{ type: "sponsorship", slot: "platinum" },
			{ referenceId: "someone-else" },
		]) {
			await client.checkouts.create({
				externalCustomerId: "user-1",
				products: ["pro-yearly-product"],
				metadata,
			});
		}

		expect(createCheckout).toHaveBeenCalledTimes(4);
		for (const [input] of createCheckout.mock.calls) {
			expect(input.metadata).toEqual({ userId: "user-1" });
		}
	});

	it("starts no checkout without a signed-in account", async () => {
		const { checkoutClient: client } = configure();

		for (const externalCustomerId of [undefined, null, ""]) {
			await expect(
				client.checkouts.create({
					externalCustomerId,
					products: ["pro-yearly-product"],
					metadata: { userId: "someone-else" },
				})
			).rejects.toThrow("A plan checkout needs a signed-in account.");
		}
		expect(createCheckout).not.toHaveBeenCalled();
	});

	it("leaves every other call of the Polar client as it is", async () => {
		const { checkoutClient: client } = configure();

		await client.customers.list({ email: "ada@example.com" });

		expect(listCustomers).toHaveBeenCalledWith({ email: "ada@example.com" });
	});

	// POLAR_SANDBOX picks the server here and in packages/payments alike, so
	// the portal, the plugin checkout and the customer link never talk to
	// another Polar than the billing routes and webhooks.
	it("picks the Polar server by POLAR_SANDBOX, not by NODE_ENV", () => {
		expect(polarClientOptions).toEqual([
			{ accessToken: "test-polar-token", server: "sandbox" },
		]);
	});
});

describe("organization invitation email", () => {
	const invite = (params: Row) =>
		configure().organization.sendInvitationEmail(params);

	it("escapes the inviter, the organization, the role and the link", async () => {
		await invite({
			email: "member@example.com",
			inviter: { user: { name: '<img src=x onerror="alert(1)">' } },
			organization: { name: "<script>attack</script>" },
			role: "owner & editor",
			invitationUrl: 'https://site.test/invite?q=" onclick="alert(1)',
		});

		expect(sentEmail?.to).toBe("member@example.com");
		expect(sentEmail?.html).not.toContain("<img");
		expect(sentEmail?.html).not.toContain("<script>");
		expect(sentEmail?.html).toContain("&lt;img");
		expect(sentEmail?.html).toContain("&lt;script&gt;attack&lt;/script&gt;");
		expect(sentEmail?.html).toContain("owner &amp; editor");
		expect(sentEmail?.html).toContain("q=&quot; onclick=&quot;alert(1)");
	});

	it("sends a plain invitation unchanged", async () => {
		await invite({
			email: "member@example.com",
			inviter: { user: { name: "Alice" } },
			organization: { name: "Workspace" },
			role: "member",
			invitationUrl: "https://site.test/invite/123",
		});

		expect(sentEmail?.html).toBe(
			'<p>Alice has invited you to join <strong>Workspace</strong> as member.</p><p><a href="https://site.test/invite/123">Accept invitation</a></p>'
		);
		expect(sentEmail?.subject).toBe(
			"Alice invited you to Workspace on Update Night"
		);
	});
});
