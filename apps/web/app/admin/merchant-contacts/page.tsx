import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchMerchantContactsAction } from "./actions";
import { MerchantContactsClient } from "./contacts-client";

export const metadata: Metadata = {
	title: "Admin - Merchant contacts",
};

export default async function AdminMerchantContactsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const { available, contacts } = await fetchMerchantContactsAction();
	return (
		<MerchantContactsClient available={available} initialContacts={contacts} />
	);
}
