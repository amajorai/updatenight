"use server";

import {
	type AdminDealRow,
	adminDealsPath,
	adminErrorMessage,
	type DealEditPatch,
	type DealFilters,
	type DealRejectStatus,
	nextDealsPage,
	publishDealPatch,
	rejectDealPatch,
	unwrapItem,
	unwrapList,
} from "@/src/lib/deals-admin";
import { serverFetch } from "@/src/lib/server-api";

type DealPatchBody =
	| DealEditPatch
	| ReturnType<typeof publishDealPatch>
	| ReturnType<typeof rejectDealPatch>;

/**
 * Every deal that matches the status and campaign filters. The admin API
 * serves at most 200 deals a page, so this follows its total page by page.
 * A failure returns what was read so far, or an empty list.
 */
export async function fetchAdminDealsAction(
	filters: Pick<DealFilters, "campaign" | "status"> = {}
): Promise<AdminDealRow[]> {
	const deals: AdminDealRow[] = [];
	let page: number | null = 1;
	try {
		while (page !== null) {
			const response: unknown = await serverFetch<unknown>(
				adminDealsPath(filters, page)
			);
			const rows = unwrapList<AdminDealRow>(response, "deals");
			deals.push(...rows);
			page = nextDealsPage(response, page, rows.length);
		}
	} catch {
		return deals;
	}
	return deals;
}

/**
 * One deal for the edit page. The contract has no single-deal route yet,
 * so this tries GET /api/admin/deals/:id first and falls back to finding
 * the id in the full list.
 */
export async function fetchAdminDealAction(
	id: string
): Promise<AdminDealRow | null> {
	try {
		const response = await serverFetch<unknown>(
			`/api/admin/deals/${encodeURIComponent(id)}`
		);
		const deal = unwrapItem<AdminDealRow>(response, "deal");
		if (deal && deal._id === id) {
			return deal;
		}
	} catch {
		// No single-deal route (or not found there): use the list below.
	}
	const deals = await fetchAdminDealsAction();
	return deals.find((deal) => deal._id === id) ?? null;
}

async function patchDeal(
	id: string,
	body: DealPatchBody
): Promise<AdminDealRow | null> {
	const response = await serverFetch<unknown>(
		`/api/admin/deals/${encodeURIComponent(id)}`,
		{
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		}
	);
	return unwrapItem<AdminDealRow>(response, "deal");
}

export async function updateDealAction(
	id: string,
	data: DealEditPatch
): Promise<{ deal?: AdminDealRow; error?: string; ok: boolean }> {
	try {
		const deal = await patchDeal(id, data);
		return { ok: true, ...(deal ? { deal } : {}) };
	} catch (error) {
		return {
			ok: false,
			error: adminErrorMessage(error, "Could not save the deal."),
		};
	}
}

/**
 * Publishes or rejects each deal with its own PATCH (the contract has no
 * bulk route). Returns the ids that failed, so the list can show them.
 */
export async function bulkDealStatusAction(
	ids: string[],
	action: "publish" | DealRejectStatus
): Promise<{ failed: string[]; ok: boolean }> {
	const body =
		action === "publish" ? publishDealPatch() : rejectDealPatch(action);
	const results = await Promise.allSettled(
		ids.map((id) => patchDeal(id, body))
	);
	const failed = ids.filter(
		(_, index) => results[index]?.status === "rejected"
	);
	return { failed, ok: failed.length === 0 };
}
