"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { settle } from "@updatenight/ui/lib/admin/action-result";
import { useCallback } from "react";

export interface AdminTaskMessages {
	/** Toast when the write fails without a message of its own. */
	failure: string;
	/** Toast when the write succeeds; none when left out. */
	success?: string;
}

/**
 * Runs one admin write (it may throw or return `{ ok: false }`, see settle)
 * and toasts the outcome. Resolves to whether the write worked.
 */
export function useAdminTask() {
	const { notify } = useAdminKit();
	return useCallback(
		async (
			request: () => Promise<unknown>,
			{ failure, success }: AdminTaskMessages
		): Promise<boolean> => {
			const result = await settle(request, failure);
			if (!result.ok) {
				notify.error(result.error ?? failure);
				return false;
			}
			if (success) {
				notify.success(success);
			}
			return true;
		},
		[notify]
	);
}
