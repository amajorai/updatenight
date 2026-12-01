"use client";

import {
	type UsersApi,
	UsersView,
} from "@updatenight/ui/components/admin/users/users-view";
import type { ImpersonationSource } from "@updatenight/ui/hooks/admin/use-impersonation";
import { useRouter } from "next/navigation";
import { authClient } from "@/src/lib/auth-client";
import {
	banUserAction,
	bulkDeleteUsersAction,
	bulkUnbanUsersAction,
	createUserAction,
	fetchUsersAction,
	listSessionsAction,
	removeUserAction,
	revokeAllSessionsAction,
	revokeSessionAction,
	setRoleAction,
	unbanUserAction,
} from "./actions";

const usersApi: UsersApi = {
	ban: banUserAction,
	bulkDelete: bulkDeleteUsersAction,
	bulkUnban: bulkUnbanUsersAction,
	create: ({ email, name, password, role }) =>
		createUserAction(email, password, name, role),
	fetchAll: fetchUsersAction,
	listSessions: listSessionsAction,
	remove: removeUserAction,
	revokeAllSessions: revokeAllSessionsAction,
	revokeSession: revokeSessionAction,
	setRole: setRoleAction,
	unban: unbanUserAction,
};

function useImpersonationSource(): ImpersonationSource {
	const router = useRouter();
	const { data, refetch } = authClient.useSession();
	return {
		// biome-ignore lint/suspicious/noExplicitAny: better-auth session extended type
		active: Boolean((data?.session as any)?.impersonatedBy),
		impersonate: (userId) => authClient.admin.impersonateUser({ userId }),
		refreshSession: async () => {
			await refetch();
			router.refresh();
		},
		stopImpersonating: () => authClient.admin.stopImpersonating(),
	};
}

export default function AdminUsersPage() {
	const impersonation = useImpersonationSource();
	return <UsersView api={usersApi} impersonation={impersonation} />;
}
