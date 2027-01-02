import { afterAll, afterEach, beforeEach, mock, setSystemTime } from "bun:test";

// The stubs of the index.*.test.ts files. Every module that talks to a
// database, a mail provider, Polar or a sign-in provider is replaced here,
// in this one file. `betterAuth` hands back the
// options it was given, so the rules that live in those options (who may
// create an organization, what happens when an account is created, the cookie
// settings) are called directly.

export const NOW = new Date("2026-11-27T12:00:00.000Z");
export const HOUR = 60 * 60 * 1000;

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

export type Row = Record<string, unknown>;

export const env: Record<string, string | undefined> = {};

// The database of the auth adapter: every write is recorded per collection.
export let inserted: Record<string, Row[]> = {};
export let updated: Record<string, { filter: Row; update: Row }[]> = {};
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
		updateMany: (filter: Row, update: Row) => {
			if (stubs.updateManyFails) {
				return Promise.reject(new Error("the database is away"));
			}
			updated[name] = [...(updated[name] ?? []), { filter, update }];
			return Promise.resolve({ modifiedCount: 1 });
		},
		deleteMany: (filter: Row) => {
			deleted[name] = [...(deleted[name] ?? []), filter];
			return Promise.resolve({ deletedCount: 1 });
		},
		// Answers what the test put in stubs.found for the collection.
		find: (filter: Row) => ({
			toArray: () => {
				found[name] = [...(found[name] ?? []), filter];
				return Promise.resolve(stubs.found[name] ?? []);
			},
		}),
	}),
};
// The filters each find was given, per collection.
export let found: Record<string, Row[]> = {};
// The filters each deleteMany was given, per collection.
export let deleted: Record<string, Row[]> = {};

export const findSubscription = mock((_filter: Row) => ({
	lean: async () => stubs.storedSubscription,
}));

export interface SessionLike {
	// The role is whatever the database holds, so not only text.
	user?: { id: string; role?: unknown } | null;
}
export const getSession = mock(
	async (_input: { headers: Headers }) => stubs.currentSession
);

export interface AuthOptions {
	account: { accountLinking: Row };
	advanced: {
		crossSubDomainCookies?: { domain: string; enabled: boolean };
		defaultCookieAttributes: Row;
	};
	databaseHooks: {
		user: {
			create: { after: (user: Row) => Promise<void> };
			delete: { before: (user: Row) => Promise<void> };
			update: {
				after: (user: Row | null, context?: unknown) => Promise<void>;
				before: (data: Row, context: unknown) => Promise<void>;
			};
		};
	};
	emailAndPassword: {
		enabled: boolean;
		onPasswordReset: (input: { user: Row }) => Promise<void>;
		revokeSessionsOnPasswordReset?: boolean;
		sendResetPassword: (input: {
			url: string;
			user: { email: string; id: string };
		}) => Promise<void>;
	};
	emailVerification: {
		autoSignInAfterVerification?: boolean;
		sendOnSignUp?: boolean;
		sendVerificationEmail: (
			input: { url: string; user: { email: string; id: string } },
			request?: Request
		) => Promise<void>;
	};
	trustedOrigins: (request?: Request) => string[];
	user: { validateUserInfo: unknown };
}
let authOptions: AuthOptions | undefined;

export interface OrganizationOptions {
	allowUserToCreateOrganization: (user: Row) => Promise<boolean>;
	membershipLimit: number;
	organizationHooks: {
		afterAcceptInvitation: (input: {
			invitation: Row;
			member: Row;
		}) => Promise<void>;
		afterCreateInvitation: (input: {
			invitation: { id: string };
		}) => Promise<void>;
		afterDeleteOrganization: (input: {
			organization: Row & { id: string };
			user: Row;
		}) => Promise<void>;
		afterRemoveMember: (input: { member: Row }) => Promise<void>;
		afterUpdateMemberRole: (input: { member: Row }) => Promise<void>;
		beforeAcceptInvitation: (input: {
			invitation: Row;
			user: Row;
		}) => Promise<void>;
		beforeCreateInvitation: (input: { organization: Row }) => Promise<void>;
		beforeCreateOrganization: (input: {
			organization: Row;
			user: Row;
		}) => Promise<unknown>;
		beforeUpdateMemberRole: (input: {
			member: Row;
			newRole: string;
			user: Row;
		}) => Promise<void>;
	};
	sendInvitationEmail: (params: unknown) => Promise<void>;
}
export let organizationOptions: OrganizationOptions | undefined;
let checkoutOptions: Row | undefined;

export const listCustomers = mock(async (_request: { email: string }) => ({
	result: { items: stubs.polarCustomers },
}));
export const createCustomer = mock(async (_request: Row) => ({
	id: "customer-new",
}));
export const updateCustomer = mock(async (_request: Row) => ({
	id: "customer-1",
}));
export const createCheckout = mock(
	async (_request: Row, _options?: unknown) => ({
		url: "https://checkout.example.test/plan",
	})
);
// The options each Polar client was made with.
export const polarClientOptions: Row[] = [];
export class TestPolar {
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
export let checkoutClient: TestPolar | undefined;

// What the mail package answers for a mail: it never throws for a failed one.
interface MailAnswer {
	status: "failed" | "sent";
}
const SENT: MailAnswer = { status: "sent" };
export const sendWelcome = mock(async (_to: Row) => undefined);
export const sendMagicLink = mock(async (_to: Row, _url: string) => undefined);
export const sendAccountVerification = mock(
	async (_to: Row, _url: string) => SENT
);
export const sendPasswordLink = mock(
	async (_to: Row, _url: string) => undefined
);
export const sendOrganizationInvitation = mock(async (_invite: Row) => SENT);

// Every write through the adapter of the server.
export const adapterUpdate = mock(async (_write: Row) => null);

mock.module("@updatenight/db", () => ({
	client: { db: () => database },
	Subscription: { findOne: findSubscription },
}));
mock.module("@updatenight/env/server", () => ({ env }));
mock.module("@updatenight/email", () => ({
	sendAccountVerification,
	sendMagicLink,
	sendOrganizationInvitation,
	sendPasswordLink,
	sendWelcome,
}));
// The rows of the two-step rules, which mongoose keeps.
const twoStepModel = (name: string) => {
	const remove = (filter: Row) => {
		deleted[name] = [...(deleted[name] ?? []), filter];
		return Promise.resolve({ deletedCount: 1 });
	};
	return {
		deleteMany: remove,
		deleteOne: remove,
		updateOne: () => Promise.resolve({ matchedCount: 0 }),
	};
};
mock.module("@updatenight/db/models/two-step.model", () => ({
	TwoStepAccount: twoStepModel("TwoStepAccount"),
	TwoStepPolicy: twoStepModel("TwoStepPolicy"),
	TwoStepProof: twoStepModel("TwoStepProof"),
}));
// The database of the auth server itself, as its own code reaches it.
interface AdapterCall {
	model: string;
	update?: Row;
	where: Row[];
}
const authAdapter = {
	deleteMany: ({ model, where }: AdapterCall) => {
		deleted[model] = [...(deleted[model] ?? []), ...where];
		return Promise.resolve(1);
	},
	update: ({ model, update = {}, where }: AdapterCall) => {
		updated[model] = [
			...(updated[model] ?? []),
			{ filter: where[0] ?? {}, update },
		];
		return adapterUpdate({ model, update, where });
	},
};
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
		return {
			$context: Promise.resolve({ adapter: authAdapter }),
			api: { getSession },
			options,
		};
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
	twoFactor: () => ({}),
	username: () => ({}),
}));
mock.module("@better-auth/passkey", () => ({ passkey: () => ({}) }));

// What the stubs answer. The tests set these, so they live in one object
// (an imported binding cannot be assigned).
export const stubs: {
	currentSession: SessionLike | null;
	found: Record<string, Row[]>;
	polarCustomers: Row[];
	storedSubscription: Row | null;
	updateManyFails: boolean;
} = {
	currentSession: null,
	found: {},
	polarCustomers: [],
	storedSubscription: null,
	updateManyFails: false,
};

// The Polar client of the plugin is made once, when the module is imported.
// NODE_ENV production with POLAR_SANDBOX true is the mix in which the former
// rule (NODE_ENV) and the one switch (POLAR_SANDBOX) pick different servers.
Object.assign(env, {
	CORS_ORIGIN: "https://app.updatenight.test",
	NODE_ENV: "production",
	POLAR_ACCESS_TOKEN: "test-polar-token",
	POLAR_SANDBOX: "true",
});
export const { createAuth, requireRole, requireUser } = await import(
	"./index.ts"
);
// The real parser better-auth runs on the body of sign-up and update-user.
export const { parseUserInput, toZodSchema } = await import("better-auth/db");

export function configure(overrides: Record<string, string | undefined> = {}) {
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

export const request = () =>
	new Request("https://api.updatenight.test/api/library", {
		headers: { cookie: "session=opaque" },
	});

// What a guard threw: a Response is the refusal, anything else is a failure.
export async function refusal(guarded: Promise<unknown>): Promise<Response> {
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
	found = {};
	deleted = {};
	stubs.found = {};
	stubs.storedSubscription = null;
	stubs.updateManyFails = false;
	stubs.currentSession = null;
	stubs.polarCustomers = [];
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
	sendPasswordLink.mockClear();
	sendOrganizationInvitation.mockClear();
	adapterUpdate.mockClear();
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
