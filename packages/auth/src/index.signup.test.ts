import { describe, expect, it } from "bun:test";
import {
	configure,
	createCustomer,
	inserted,
	listCustomers,
	NOW,
	type Row,
	request,
	sendAccountVerification,
	sendMagicLink,
	sendWelcome,
	stubs,
	updateCustomer,
	updated,
} from "./index.fixtures.ts";

// A new account: what sign-up creates, and the email verification mail.
// The stubs are in index.fixtures.ts.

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
		stubs.polarCustomers = [
			{ id: "customer-1", externalId: "another-account" },
		];

		await created();

		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("is linked to its existing Polar customer once the email is verified", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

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
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

		await created({ ...user, emailVerified: false });

		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("leaves an existing Polar customer alone unless the account says exactly that the email is verified", async () => {
		for (const emailVerified of [undefined, null, false, "true", 1, {}]) {
			stubs.polarCustomers = [{ id: "customer-1", externalId: null }];
			listCustomers.mockClear();

			await created({ ...user, emailVerified });

			// The customer was looked up, and then neither taken nor doubled.
			expect(listCustomers).toHaveBeenCalledTimes(1);
			expect(updateCustomer).not.toHaveBeenCalled();
			expect(createCustomer).not.toHaveBeenCalled();
		}
	});

	it("is still created, with its organization, when its email belongs to an existing Polar customer", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];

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
		stubs.polarCustomers = [
			{ id: "customer-1", externalId: "another-account" },
		];

		await created({ ...user, emailVerified: true });

		expect(createCustomer).not.toHaveBeenCalled();
		expect(updateCustomer).not.toHaveBeenCalled();
	});

	it("is created even when Polar fails while a verified account is linked", async () => {
		stubs.polarCustomers = [{ id: "customer-1", externalId: null }];
		updateCustomer.mockImplementationOnce(() =>
			Promise.reject(new Error("Polar is down"))
		);

		await created({ ...user, emailVerified: true });

		expect(updateCustomer).toHaveBeenCalledTimes(1);
		expect(inserted.organization).toHaveLength(1);
		expect(inserted.member).toHaveLength(1);
	});
});

describe("the email verification mail", () => {
	it("says that an account was made instead of sending the sign-in link", async () => {
		const { auth } = configure();

		await auth.emailVerification.sendVerificationEmail({
			user: { email: "ada@example.com", id: "user-1" },
			url: "https://api.updatenight.test/api/auth/verify-email?token=t",
		});

		// The page with the button, not the address that confirms by itself.
		expect(sendAccountVerification).toHaveBeenCalledWith(
			{ email: "ada@example.com" },
			"https://app.updatenight.test/confirm-email?token=t"
		);
		expect(sendMagicLink).not.toHaveBeenCalled();
	});

	it("tells only the signed-in owner of the account that it failed", async () => {
		const { auth } = configure();
		const send = () => {
			sendAccountVerification.mockResolvedValueOnce({ status: "failed" });
			return auth.emailVerification.sendVerificationEmail(
				{
					user: { email: "ada@example.com", id: "user-1" },
					url: "https://api.updatenight.test/api/auth/verify-email?token=t",
				},
				request()
			);
		};

		await send();
		stubs.currentSession = { user: { id: "user-2" } };
		await send();
		stubs.currentSession = { user: { id: "user-1" } };
		await expect(send()).rejects.toThrow("could not be sent");
	});

	it("goes out with every sign-up", () => {
		expect(configure().auth.emailVerification.sendOnSignUp).toBe(true);
	});

	it("signs in whoever proves the address, so that one session is left", () => {
		expect(configure().auth.emailVerification.autoSignInAfterVerification).toBe(
			true
		);
	});
});
