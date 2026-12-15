import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchMerchantContactsAction } from "./actions";
import { MerchantContactsClient } from "./contacts-client";

export const metadata: Metadata = {
	title: "Admin - Merchant contacts",
};

export default async function AdminMerchantContactsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const { available, contacts } = await fetchMerchantContactsAction();
	return (
		<MerchantContactsClient available={available} initialContacts={contacts} />
	);
}
