import { polarClient } from "./lib/payments";

interface PolarAccount {
	email: string;
	emailVerified?: boolean | null;
	id: string;
	name?: string | null;
}

// Ties an account to the Polar customer of its email address. The customer
// that carries the account id as its external id is the account's customer:
// the customer portal opens by that id and every plan event names the account
// by it, and Polar does not let an external id be changed once it is set.
//
// The Polar organization is shared with other products, and sign-up with
// email and password does not verify the address. So a customer that existed
// before the account is linked only when the account's address is verified:
// otherwise anybody could type the address of an existing customer and get
// that customer's orders, invoices and later plans. A customer that already
// carries an external id is never touched.
export async function syncPolarCustomer(
	user: PolarAccount,
	options: { createMissing: boolean }
): Promise<void> {
	const { result } = await polarClient.customers.list({ email: user.email });
	const existing = result.items[0];
	if (!existing) {
		if (options.createMissing) {
			await polarClient.customers.create({
				email: user.email,
				name: user.name ?? undefined,
				externalId: user.id,
			});
		}
		return;
	}
	if (!existing.externalId && user.emailVerified === true) {
		await polarClient.customers.update({
			id: existing.id,
			customerUpdate: { externalId: user.id },
		});
	}
}
