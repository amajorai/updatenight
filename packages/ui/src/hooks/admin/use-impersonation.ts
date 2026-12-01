"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";

/**
 * The app's auth client calls behind "Impersonate" and "Stop impersonating".
 * `refreshSession` refetches the session and reloads the route data.
 */
export interface ImpersonationSource {
	/** Whether the current session is an admin impersonating someone. */
	active: boolean;
	impersonate: (userId: string) => Promise<unknown>;
	refreshSession: () => Promise<unknown>;
	stopImpersonating: () => Promise<unknown>;
}

/** Starts and stops impersonation, refreshing the session after each change. */
export function useImpersonation(source: ImpersonationSource) {
	const { notify } = useAdminKit();

	async function change(task: () => Promise<unknown>, failure: string) {
		try {
			await task();
			await source.refreshSession();
		} catch (error) {
			notify.error(errorMessage(error, failure));
		}
	}

	return {
		active: source.active,
		start: (userId: string) =>
			change(() => source.impersonate(userId), "Failed to impersonate"),
		stop: () =>
			change(source.stopImpersonating, "Failed to stop impersonating"),
	};
}
