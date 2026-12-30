import type { Metadata } from "next";
import { AdminGate } from "../two-step-gate";
import { isAdminViewer } from "../viewer";
import { UsersClient } from "./users-client";

export const metadata: Metadata = { title: "Admin - Users" };

export default async function AdminUsersPage() {
	if (!(await isAdminViewer())) {
		return <AdminGate />;
	}
	return <UsersClient />;
}
