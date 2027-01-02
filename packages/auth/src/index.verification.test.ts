import { beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import {
	configure,
	createCustomer,
	deleted,
	getSession,
	inserted,
	listCustomers,
	type Row,
	sendWelcome,
	stubs,
	updateCustomer,
	updated,
} from "./index.fixtures.ts";

// Email verification: an account whose address becomes verified, and the
// cleanup at the moment the address is proven.
// The stubs are in index.fixtures.ts.

describe("an account whose email becomes verified", () => {
	const user = {
		id: "AbCdEf0123456789",
		email: "ada@example.com",
		name: "Ada Lovelace",
	};
	const userUpdated = (account: Row | null) =>
		configure().auth.databaseHooks.user.update.after(account);

	it("is linked to the Polar customer that existed before it", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

		for (const emailVerified of [undefined, null, false, "true", 1, {}]) {
			await userUpdated({ ...user, name: "New Name", emailVerified });
		}

		expect(listCustomers).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("never takes a Polar customer that already belongs to another account", async () => {
		stubs.polarCustomers = [
			{ id: "customer-1", externalId: "another-account" },
		];

		await userUpdated({ ...user, emailVerified: true });

		expect(updateCustomer).not.toHaveBeenCalled();
		expect(createCustomer).not.toHaveBeenCalled();
	});

	it("leaves the customer alone that is its own already", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: user.id }];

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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];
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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

		await userUpdated(null);
		await userUpdated({ id: user.id, emailVerified: true });
		await userUpdated({ id: user.id, email: "", emailVerified: true });
		await userUpdated({ email: user.email, emailVerified: true });

		expect(listCustomers).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("writes nothing to the database and sends no email", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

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
	// `path` and `headers` are what a request by the emailed link has.
	const requestContext = (
		newSession?: { token: string; userId: string } | null,
		path?: string
	) => ({
		headers: new Headers(),
		path,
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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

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

	it("starts without the two-step methods added before", async () => {
		const removed = {
			passkey: [{ field: "userId", value: USER_ID }],
			TwoStepAccount: [{ _id: USER_ID }],
			TwoStepProof: [{ userId: USER_ID }],
			twoFactor: [{ field: "userId", value: USER_ID }],
		};

		await write({ emailVerified: true }, stored, requestContext());

		expect(deleted).toEqual(removed);
		expect(updated.user?.[0]).toMatchObject({
			filter: { field: "id", value: USER_ID },
			update: { twoFactorEnabled: false },
		});
	});

	it("starts without them too when a new password proves the address, and a proven account keeps them", async () => {
		const { onPasswordReset } = configure().auth.emailAndPassword;

		await onPasswordReset({ user: stored });
		expect(deleted).toEqual({});

		await onPasswordReset({ user: { ...stored, emailVerified: false } });
		expect(Object.keys(deleted).toSorted()).toEqual([
			"TwoStepAccount",
			"TwoStepProof",
			"passkey",
			"twoFactor",
		]);
		expect(updated.user?.map(({ update }) => update)).toMatchObject([
			{ twoFactorEnabled: false },
			{ emailVerified: true },
		]);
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

	it("keeps everything when the member opens the link while signed in to the account", async () => {
		stubs.currentSession = { user: { id: USER_ID } };
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

		await write(
			{ emailVerified: true },
			stored,
			requestContext(null, "/verify-email")
		);

		expect(accounts).toHaveLength(2);
		expect(sessions).toHaveLength(2);
		expect(deleted).toEqual({});
		// The proven address is still tied to its customer.
		expect(updateCustomer).toHaveBeenCalledTimes(1);
	});

	it("keeps nothing for another account, another route or a session that cannot be read", async () => {
		const cases = [
			{ path: "/verify-email", who: "another-account" },
			{ path: "/callback/:id", who: USER_ID },
			{ path: undefined, who: USER_ID },
			{ path: "/verify-email", who: null },
		];
		for (const { path, who } of cases) {
			accounts = [{ id: "password", providerId: "credential" }];
			sessions = [{ token: "set-before-1" }];
			stubs.currentSession = { user: { id: String(who) } };
			if (who === null) {
				getSession.mockImplementationOnce(() =>
					Promise.reject(new Error("db down"))
				);
			}

			await write({ emailVerified: true }, stored, requestContext(null, path));

			expect(accounts).toEqual([]);
			expect(sessions).toEqual([]);
		}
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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];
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
