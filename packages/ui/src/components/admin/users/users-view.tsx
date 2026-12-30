"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useAdminKit } from "@updatenight/ui/components/admin/admin-kit";
import {
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { USER_COLUMNS } from "@updatenight/ui/components/admin/users/users-columns";
import {
	BanUserDialog,
	CreateUserDialog,
	DeleteUserDialog,
	ResetTwoStepDialog,
	SessionsDialog,
} from "@updatenight/ui/components/admin/users/users-dialogs";
import {
	type UserRowActions,
	UserRowMenuItems,
} from "@updatenight/ui/components/admin/users/users-row-menu";
import { UsersToolbar } from "@updatenight/ui/components/admin/users/users-toolbar";
import {
	Alert,
	AlertAction,
	AlertTitle,
} from "@updatenight/ui/components/alert";
import { Button } from "@updatenight/ui/components/button";
import { useAdminGrid } from "@updatenight/ui/hooks/admin/use-admin-grid";
import { useAdminRows } from "@updatenight/ui/hooks/admin/use-admin-rows";
import { useAdminTask } from "@updatenight/ui/hooks/admin/use-admin-task";
import { useBulkRunner } from "@updatenight/ui/hooks/admin/use-bulk-runner";
import {
	type ImpersonationSource,
	useImpersonation,
} from "@updatenight/ui/hooks/admin/use-impersonation";
import { useUserSessions } from "@updatenight/ui/hooks/admin/use-user-sessions";
import {
	type AdminActionResult,
	countLabel,
	settle,
} from "@updatenight/ui/lib/admin/action-result";
import { rowAt, selectedRowIds } from "@updatenight/ui/lib/admin/grid-rows";
import {
	type CreateUserInput,
	EMPTY_CREATE_USER,
	type SessionRow,
	type UserRow,
} from "@updatenight/ui/lib/admin/users";
import { useMemo, useState } from "react";

/**
 * The app's reads and writes for users. The one-user writes may throw or
 * return `{ ok: false }` on failure.
 */
export interface UsersApi {
	ban: (
		userId: string,
		reason?: string,
		expiresInDays?: number
	) => Promise<unknown>;
	bulkDelete: (ids: string[]) => Promise<AdminActionResult>;
	bulkUnban: (ids: string[]) => Promise<AdminActionResult>;
	create: (input: CreateUserInput) => Promise<unknown>;
	fetchAll: (search?: string) => Promise<UserRow[]>;
	listSessions: (userId: string) => Promise<SessionRow[]>;
	remove: (userId: string) => Promise<unknown>;
	/** Left out by an app that has no two-step sign-in. */
	resetTwoStep?: (userId: string, reason: string) => Promise<unknown>;
	revokeAllSessions: (userId: string) => Promise<unknown>;
	revokeSession: (token: string) => Promise<unknown>;
	setRole: (userId: string, role: string) => Promise<unknown>;
	unban: (userId: string) => Promise<unknown>;
}

const USERS_QUERY_ROOT = ["admin", "users"] as const;

export function UsersView({
	api,
	impersonation: impersonationSource,
}: {
	api: UsersApi;
	impersonation: ImpersonationSource;
}) {
	const {
		grid: { DataGrid },
		notify,
	} = useAdminKit();
	const queryClient = useQueryClient();
	const runTask = useAdminTask();
	const impersonation = useImpersonation(impersonationSource);
	const sessions = useUserSessions({
		list: api.listSessions,
		revoke: api.revokeSession,
	});

	const [search, setSearch] = useState("");
	const queryKey = useMemo(() => [...USERS_QUERY_ROOT, search], [search]);
	const users = useAdminRows<UserRow>({
		queryFn: () => api.fetchAll(search || undefined),
		queryKey,
	});

	const [banTarget, setBanTarget] = useState<UserRow | null>(null);
	const [banReason, setBanReason] = useState("");
	const [banDays, setBanDays] = useState("");
	const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
	const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [createForm, setCreateForm] =
		useState<CreateUserInput>(EMPTY_CREATE_USER);

	const unban = (ids: string[]) => (rows: UserRow[]) =>
		rows.map((u) =>
			ids.includes(u.id) ? { ...u, banned: false, banReason: null } : u
		);

	const grid = useAdminGrid<UserRow>({
		columns: USER_COLUMNS,
		data: users.rows,
		getRowId: (row) => row.id,
		onDataChange: async (newData) => {
			const previous = users.current();
			const roleChanges = newData.filter((row) => {
				const before = previous.find((r) => r.id === row.id);
				return before !== undefined && before.role !== row.role;
			});
			users.replace(newData);
			if (roleChanges.length > 0) {
				const failure = "Failed to set role";
				const results = await Promise.all(
					roleChanges.map((row) =>
						settle(() => api.setRole(row.id, row.role), failure)
					)
				);
				const failed = results.find((result) => !result.ok);
				if (failed) {
					notify.error(failed.error ?? failure);
				} else {
					notify.success("Saved");
				}
				users.invalidate();
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r.id);
			users.patch((prev) => prev.filter((r) => !ids.includes(r.id)));
			const failure = "Failed to delete one or more users";
			for (const row of rows) {
				const result = await settle(() => api.remove(row.id), failure);
				if (!result.ok) {
					users.invalidate();
					notify.error(result.error ?? failure);
					return;
				}
			}
			notify.success(`Deleted ${countLabel(rows.length, "user")}`);
		},
	});
	const bulk = useBulkRunner({
		onError: users.invalidate,
		onSettled: () => grid.table.resetRowSelection(),
	});
	const selectedIds = selectedRowIds(grid.table);

	async function handleBan() {
		if (!banTarget) {
			return;
		}
		const target = banTarget;
		setBanTarget(null);
		setBanReason("");
		setBanDays("");
		await users.write({
			apply: (rows) =>
				rows.map((u) =>
					u.id === target.id
						? { ...u, banned: true, banReason: banReason || null }
						: u
				),
			failure: "Failed to ban user",
			request: () =>
				api.ban(
					target.id,
					banReason || undefined,
					banDays ? Number(banDays) : undefined
				),
			success: "User banned",
		});
	}

	async function handleDelete() {
		if (!deleteTarget) {
			return;
		}
		const target = deleteTarget;
		setDeleteTarget(null);
		await users.write({
			apply: (rows) => rows.filter((u) => u.id !== target.id),
			failure: "Failed to delete user",
			request: () => api.remove(target.id),
			success: "User deleted",
		});
	}

	async function handleCreateUser() {
		const ok = await runTask(() => api.create(createForm), {
			failure: "Failed to create user",
			success: "User created",
		});
		if (ok) {
			setCreateOpen(false);
			setCreateForm(EMPTY_CREATE_USER);
			queryClient.invalidateQueries({ queryKey: USERS_QUERY_ROOT });
		}
	}

	const { resetTwoStep } = api;
	const handleReset = (user: UserRow, reason: string) =>
		runTask(async () => await resetTwoStep?.(user.id, reason), {
			failure: "Failed to reset two-step sign-in",
			success: "Two-step sign-in reset",
		});

	const rowActions: UserRowActions = {
		ban: setBanTarget,
		impersonate: impersonation.start,
		openSessions: sessions.open,
		remove: setDeleteTarget,
		resetTwoStep: resetTwoStep && setResetTarget,
		revokeAllSessions: (userId) =>
			runTask(() => api.revokeAllSessions(userId), {
				failure: "Failed to revoke sessions",
				success: "All sessions revoked",
			}),
		setRole: (user, role) =>
			users.write({
				apply: (rows) =>
					rows.map((u) => (u.id === user.id ? { ...u, role } : u)),
				failure: "Failed to set role",
				request: () => api.setRole(user.id, role),
				success: `Role set to ${role}`,
			}),
		unban: (userId) =>
			users.write({
				apply: unban([userId]),
				failure: "Failed to unban user",
				request: () => api.unban(userId),
				success: "User unbanned",
			}),
	};

	function contextMenuExtraItems(rowIndex: number | null) {
		const row = rowAt(grid.table, rowIndex);
		return row ? <UserRowMenuItems actions={rowActions} row={row} /> : null;
	}

	return (
		<AdminPage fill>
			{bulk.confirmDialog}
			{impersonation.active && (
				<Alert variant="default">
					<AlertTitle>Impersonating a user</AlertTitle>
					<AlertAction>
						<Button onClick={impersonation.stop} size="sm" variant="secondary">
							Stop impersonating
						</Button>
					</AlertAction>
				</Alert>
			)}

			<AdminPageHeader
				actions={
					<Button onClick={() => setCreateOpen(true)} size="sm">
						Create user
					</Button>
				}
				title="Users"
			/>

			<UsersToolbar
				actions={[
					{
						label: "Unban",
						variant: "secondary",
						onClick: () =>
							bulk.run(() =>
								users.write({
									apply: unban(selectedIds),
									failure: "Unban failed",
									request: () => api.bulkUnban(selectedIds),
									success: `Unbanned ${countLabel(selectedIds.length, "user")}`,
								})
							),
					},
					{
						label: "Delete",
						variant: "destructive",
						onClick: () =>
							bulk.run(
								() =>
									users.write({
										apply: (rows) =>
											rows.filter((r) => !selectedIds.includes(r.id)),
										failure: "Delete failed",
										request: () => api.bulkDelete(selectedIds),
										success: `Deleted ${countLabel(selectedIds.length, "user")}`,
									}),
								{
									title: `Delete ${countLabel(selectedIds.length, "user")}?`,
									description:
										"The accounts and everything their members made are deleted for good. Plans that renew end at once. This cannot be undone.",
									actionLabel: "Delete",
									destructive: true,
								}
							),
					},
				]}
				busy={bulk.busy}
				loading={users.loading}
				onSearch={setSearch}
				selectedCount={selectedIds.length}
				table={grid.table}
				total={users.rows.length}
			/>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			<BanUserDialog
				banDays={banDays}
				banReason={banReason}
				banTarget={banTarget}
				handleBan={handleBan}
				setBanDays={setBanDays}
				setBanReason={setBanReason}
				setBanTarget={setBanTarget}
			/>
			<DeleteUserDialog
				deleteTarget={deleteTarget}
				handleDelete={handleDelete}
				setDeleteTarget={setDeleteTarget}
			/>
			<ResetTwoStepDialog
				handleReset={handleReset}
				resetTarget={resetTarget}
				setResetTarget={setResetTarget}
			/>
			<SessionsDialog
				handleRevokeSession={sessions.revokeOne}
				sessions={sessions.sessions}
				sessionsLoading={sessions.loading}
				sessionsTarget={sessions.target}
				setSessionsTarget={sessions.setTarget}
			/>
			<CreateUserDialog
				createForm={createForm}
				createOpen={createOpen}
				handleCreateUser={handleCreateUser}
				setCreateForm={setCreateForm}
				setCreateOpen={setCreateOpen}
			/>
		</AdminPage>
	);
}
