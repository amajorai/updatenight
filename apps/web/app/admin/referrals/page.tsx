import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchAdminReferralsAction } from "./actions";
import { AdminReferralsList } from "./referrals-client";

export const metadata: Metadata = { title: "Referrals" };

export default async function AdminReferralsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const list = await fetchAdminReferralsAction();
	return <AdminReferralsList initial={list} />;
}
