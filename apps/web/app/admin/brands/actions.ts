"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
	sendJson,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

interface BrandInput {
	description: string;
	name: string;
	slug: string;
	verified: boolean;
	website: string;
}

interface BrandRow {
	_id: string;
	createdAt?: string;
	description?: string;
	entryCount: number;
	logo?: string;
	name: string;
	slug: string;
	verified: boolean;
	website?: string;
}

export async function fetchAdminBrandsAction(): Promise<BrandRow[]> {
	return await fetchListOrEmpty<BrandRow>("/api/admin/brands");
}

export async function createBrandAction(
	data: BrandInput
): Promise<ActionResult> {
	return await runAction("Create failed", () =>
		sendJson("/api/brands", "POST", data)
	);
}

export async function updateBrandAction(
	id: string,
	data: Partial<BrandInput>
): Promise<ActionResult> {
	return await runAction("Update failed", () =>
		sendJson(`/api/admin/brands/${id}`, "PATCH", data)
	);
}

export async function deleteBrandAction(id: string): Promise<ActionResult> {
	return await runAction("Delete failed", () =>
		serverFetch(`/api/admin/brands/${id}`, { method: "DELETE" })
	);
}

export async function bulkDeleteBrandsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk delete failed", () =>
		sendJson("/api/admin/brands/bulk-delete", "POST", { ids })
	);
}

export async function bulkVerifyBrandsAction(
	ids: string[]
): Promise<ActionResult> {
	return await runAction("Bulk verify failed", () =>
		sendJson("/api/admin/brands/bulk-verify", "POST", { ids })
	);
}
