import type { Metadata } from "next";
import { fetchAdminReferralsAction } from "./actions";
import { AdminReferralsList } from "./referrals-client";

export const metadata: Metadata = { title: "Referrals" };

export default async function AdminReferralsPage() {
	const list = await fetchAdminReferralsAction();
	return <AdminReferralsList initial={list} />;
}
