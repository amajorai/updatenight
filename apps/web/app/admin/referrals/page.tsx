import type { Metadata } from "next";
import { isAdminViewer } from "../viewer";
import { fetchAdminReferralsAction } from "./actions";
import { AdminReferralsList } from "./referrals-client";

export const metadata: Metadata = { title: "Referrals" };

export default async function AdminReferralsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const list = await fetchAdminReferralsAction();
	return <AdminReferralsList initial={list} />;
}
