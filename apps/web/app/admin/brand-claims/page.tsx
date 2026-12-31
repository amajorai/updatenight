import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { fetchBrandClaimsAction } from "./actions";
import { BrandClaimsList } from "./claims-client";

export const metadata: Metadata = { title: "Admin - Brand claims" };

export default async function AdminBrandClaimsPage() {
	// The second step for an admin who has to do it, nothing for a visitor.
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	const items = await fetchBrandClaimsAction();
	return <BrandClaimsList items={items} />;
}
