"use server";

import {
	type AdminMerchantContactRow,
	adminErrorMessage,
	optOutContactPatch,
	unwrapItem,
	unwrapList,
} from "@/src/lib/deals-admin";
import { serverFetch } from "@/src/lib/server-api";

/**
 * The merchant contacts, read only. The contract does not list an admin
 * route for them yet; this uses GET /api/admin/merchant-contacts behind the
 * same admin guard and reports `available: false` when the call fails, so
 * the page can say so instead of showing an empty list as if it were real.
 */
export async function fetchMerchantContactsAction(): Promise<{
	available: boolean;
	contacts: AdminMerchantContactRow[];
}> {
	try {
		const response = await serverFetch<unknown>("/api/admin/merchant-contacts");
		return {
			available: true,
			contacts: unwrapList<AdminMerchantContactRow>(response, "contacts"),
		};
	} catch {
		return { available: false, contacts: [] };
	}
}

/**
 * Marks a contact as opted out. The body is always `{ optedOut: true }`:
 * admin can stop mail to a contact but never opt one back in.
 */
export async function optOutMerchantContactAction(
	id: string
): Promise<{ contact?: AdminMerchantContactRow; error?: string; ok: boolean }> {
	try {
		const response = await serverFetch<unknown>(
			`/api/admin/merchant-contacts/${encodeURIComponent(id)}`,
			{
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(optOutContactPatch()),
			}
		);
		const contact = unwrapItem<AdminMerchantContactRow>(response, "contact");
		return { ok: true, ...(contact ? { contact } : {}) };
	} catch (error) {
		return {
			ok: false,
			error: adminErrorMessage(error, "Could not opt out the contact."),
		};
	}
}
