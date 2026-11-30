import type { Metadata } from "next";
import { fetchMerchantContactsAction } from "./actions";
import { MerchantContactsClient } from "./contacts-client";

export const metadata: Metadata = {
	title: "Admin - Merchant contacts",
};

export default async function AdminMerchantContactsPage() {
	const { available, contacts } = await fetchMerchantContactsAction();
	return (
		<MerchantContactsClient available={available} initialContacts={contacts} />
	);
}
