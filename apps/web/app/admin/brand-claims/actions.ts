"use server";

import {
	type ActionResult,
	fetchListOrEmpty,
	runAction,
} from "@/src/lib/server-action";
import { serverFetch } from "@/src/lib/server-api";

export interface BrandClaimRow {
	_id: string;
	brandId: string;
	brandName: string;
	brandSlug: string;
	createdAt: string;
	note?: string;
	orgId: string;
	status: string;
	userId: string;
}

export async function fetchBrandClaimsAction(): Promise<BrandClaimRow[]> {
	return await fetchListOrEmpty<BrandClaimRow>("/api/admin/brand-claims");
}

export async function approveClaimAction(
	claimId: string
): Promise<ActionResult> {
	return await runAction("Approve failed.", () =>
		serverFetch(`/api/admin/brand-claims/${claimId}/approve`, {
			method: "POST",
		})
	);
}

export async function rejectClaimAction(
	claimId: string
): Promise<ActionResult> {
	return await runAction("Reject failed.", () =>
		serverFetch(`/api/admin/brand-claims/${claimId}/reject`, {
			method: "POST",
		})
	);
}
