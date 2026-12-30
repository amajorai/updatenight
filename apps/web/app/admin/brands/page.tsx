import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { BrandsClient } from "./brands-client";

export const metadata: Metadata = { title: "Admin - Publishers" };

export default async function AdminBrandsPage() {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	return <BrandsClient />;
}
