"use server";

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
	try {
		return await serverFetch<BrandClaimRow[]>("/api/admin/brand-claims");
	} catch {
		return [];
	}
}

export async function approveClaimAction(
	claimId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/brand-claims/${claimId}/approve`, {
			method: "POST",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Approve failed.",
		};
	}
}

export async function rejectClaimAction(
	claimId: string
): Promise<{ ok: boolean; error?: string }> {
	try {
		await serverFetch(`/api/admin/brand-claims/${claimId}/reject`, {
			method: "POST",
		});
		return { ok: true };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : "Reject failed.",
		};
	}
}
