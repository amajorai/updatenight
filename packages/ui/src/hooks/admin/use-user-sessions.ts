"use client";

import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import { useAdminTask } from "@updatenight/ui/hooks/admin/use-admin-task";
import { errorMessage } from "@updatenight/ui/lib/admin/action-result";
import type { SessionRow, UserRow } from "@updatenight/ui/lib/admin/users";
import { useState } from "react";

/** The sessions dialog of the users page: whose sessions, the list, and revoking one. */
export function useUserSessions({
	list,
	revoke,
}: {
	list: (userId: string) => Promise<SessionRow[]>;
	revoke: (token: string) => Promise<unknown>;
}) {
	const { notify } = useAdminKit();
	const runTask = useAdminTask();
	const [target, setTarget] = useState<UserRow | null>(null);
	const [sessions, setSessions] = useState<SessionRow[]>([]);
	const [loading, setLoading] = useState(false);

	async function open(user: UserRow) {
		setTarget(user);
		setLoading(true);
		setSessions([]);
		try {
			setSessions(await list(user.id));
		} catch (error) {
			notify.error(errorMessage(error, "Failed to load sessions"));
		} finally {
			setLoading(false);
		}
	}

	async function revokeOne(token: string) {
		const ok = await runTask(() => revoke(token), {
			failure: "Failed to revoke session",
			success: "Session revoked",
		});
		if (ok) {
			setSessions((prev) => prev.filter((s) => s.token !== token));
		}
	}

	return { loading, open, revokeOne, sessions, setTarget, target };
}
