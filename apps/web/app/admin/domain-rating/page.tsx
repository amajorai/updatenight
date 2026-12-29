import type { DomainRatingOverview } from "@updatenight/types/domain-rating";
import { DomainRatingView } from "@updatenight/ui/components/admin/domain-rating/domain-rating-view";
import type { Metadata } from "next";
import { serverFetch } from "@/src/lib/server-api";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";

export const metadata: Metadata = {
	title: "Admin - Domain rating",
};

export default async function AdminDomainRatingPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const data = await serverFetch<DomainRatingOverview>(
		"/api/admin/domain-rating"
	);
	return <DomainRatingView data={data} />;
}
