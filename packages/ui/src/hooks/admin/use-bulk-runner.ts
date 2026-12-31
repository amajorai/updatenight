"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	type ConfirmOptions,
	useConfirm,
} from "@updatenight/ui/components/confirm-dialog";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import { useCallback, useState } from "react";

/**
 * Runs one action on the selected rows of an admin table: asks first when
 * `confirmOptions` is given, keeps `busy` while it runs, clears the selection
 * when it ends and toasts an unexpected error after `onError` (a refetch).
 * `run` answers false when the question was cancelled. Render `confirmDialog`
 * once in the view.
 */
export function useBulkRunner({
	onError,
	onSettled,
}: {
	onError: () => void;
	onSettled: () => void;
}) {
	const { notify } = useAdminKit();
	const { confirm, dialog: confirmDialog } = useConfirm();
	const [busy, setBusy] = useState(false);

	const run = useCallback(
		async (task: () => Promise<unknown>, confirmOptions?: ConfirmOptions) => {
			if (confirmOptions && !(await confirm(confirmOptions))) {
				return false;
			}
			setBusy(true);
			try {
				await task();
				onSettled();
			} catch (error) {
				onError();
				notify.error(errorMessage(error, "An unexpected error occurred"));
			} finally {
				setBusy(false);
			}
			return true;
		},
		[confirm, notify, onError, onSettled]
	);

	return { busy, confirm, confirmDialog, run };
}
