"use server";

import {
	ADMIN_DEALS_PAGE_SIZE,
	type AdminMerchantContactRow,
	adminErrorMessage,
	nextDealsPage,
	optOutContactPatch,
	unwrapItem,
	unwrapList,
} from "@/src/lib/deals-admin";
import {
	type ActionResult,
	runActionWith,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

/**
 * Every merchant contact. The API serves at most 200 a page, so this follows
 * its total page by page. Reports `available: false` when a page fails, so
 * the page can say so instead of showing part of the list as if it were all.
 */
export async function fetchMerchantContactsAction(): Promise<{
	available: boolean;
	contacts: AdminMerchantContactRow[];
}> {
	// By id: a contact added meanwhile moves a row to the next page again.
	const contacts = new Map<string, AdminMerchantContactRow>();
	let page: number | null = 1;
	try {
		while (page !== null) {
			const response: unknown = await serverFetch<unknown>(
				`/api/admin/merchant-contacts?page=${page}&limit=${ADMIN_DEALS_PAGE_SIZE}`
			);
			const rows = unwrapList<AdminMerchantContactRow>(response, "contacts");
			for (const row of rows) {
				contacts.set(row._id, row);
			}
			page = nextDealsPage(response, page, rows.length);
		}
		return { available: true, contacts: [...contacts.values()] };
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
): Promise<ActionResult & { contact?: AdminMerchantContactRow }> {
	return await runActionWith(
		"Could not opt out the contact.",
		async () => {
			const response = await sendJson<unknown>(
				`/api/admin/merchant-contacts/${encodeURIComponent(id)}`,
				"PATCH",
				optOutContactPatch()
			);
			const contact = unwrapItem<AdminMerchantContactRow>(response, "contact");
			return contact ? { contact } : {};
		},
		adminErrorMessage
	);
}
