"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	Alert,
	AlertAction,
	AlertTitle,
} from "@updatenight/ui/components/alert";
import { Button } from "@updatenight/ui/components/button";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/src/components/confirm-dialog";
import { PageHeader } from "@/src/components/page-header";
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
import { USER_COLUMNS } from "./users-columns";
import {
	BanUserDialog,
	CreateUserDialog,
	DeleteUserDialog,
	SessionsDialog,
} from "./users-dialogs";
import { UserRowMenuItems } from "./users-row-menu";
import { UsersToolbar } from "./users-toolbar";
import type { SessionRow, UserRow } from "./users-types";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function AdminUsersPage() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { confirm, dialog: confirmDialog } = useConfirm();
	const { data: sessionData, refetch: refetchSession } =
		authClient.useSession();
	// biome-ignore lint/suspicious/noExplicitAny: better-auth session extended type
	const impersonatedBy = (sessionData?.session as any)?.impersonatedBy;

	const [search, setSearch] = useState("");
	const [committedSearch, setCommittedSearch] = useState("");

	const USERS_QUERY_KEY = useMemo(
		() => ["admin", "users", committedSearch] as const,
		[committedSearch]
	);

	const { data = [], isFetching: loading } = useQuery({
		queryKey: USERS_QUERY_KEY,
		queryFn: () => fetchUsersAction(committedSearch || undefined),
	});

	const [banTarget, setBanTarget] = useState<UserRow | null>(null);
	const [banReason, setBanReason] = useState("");
	const [banDays, setBanDays] = useState("");
	const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
	const [sessionsTarget, setSessionsTarget] = useState<UserRow | null>(null);
	const [sessions, setSessions] = useState<SessionRow[]>([]);
	const [sessionsLoading, setSessionsLoading] = useState(false);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [createOpen, setCreateOpen] = useState(false);
	const [createForm, setCreateForm] = useState({
		email: "",
		password: "",
		name: "",
		role: "user",
	});

	const invalidate = useCallback(() => {
		queryClient.invalidateQueries({
			queryKey: ["admin", "users", committedSearch],
		});
	}, [queryClient, committedSearch]);

	const patchCache = useCallback(
		(updater: (prev: UserRow[]) => UserRow[]) => {
			queryClient.setQueryData<UserRow[]>(USERS_QUERY_KEY, (prev) =>
				updater(prev ?? [])
			);
		},
		[queryClient, USERS_QUERY_KEY]
	);

	const grid = useDataGrid<UserRow>({
		data,
		columns: USER_COLUMNS,
		rowHeight: "short",
		enableSearch: true,
		getRowId: (row) => row.id,
		onDataChange: async (newData) => {
			const orig = queryClient.getQueryData<UserRow[]>(USERS_QUERY_KEY) ?? [];
			const tasks: Promise<unknown>[] = [];
			for (const row of newData) {
				const origRow = orig.find((r) => r.id === row.id);
				if (!origRow) {
					continue;
				}
				if (row.role !== origRow.role) {
					tasks.push(setRoleAction(row.id, row.role));
				}
			}
			queryClient.setQueryData(USERS_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				toast.success("Saved");
				invalidate();
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r.id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r.id)));
			let failed = false;
			for (const row of rows) {
				try {
					await removeUserAction(row.id);
				} catch {
					failed = true;
					break;
				}
			}
			if (failed) {
				invalidate();
				toast.error("Failed to delete one or more users");
				return;
			}
			toast.success(
				`Deleted ${rows.length} user${rows.length === 1 ? "" : "s"}`
			);
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.id);

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r.id)));
		const result = await bulkDeleteUsersAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Delete failed");
			return;
		}
		toast.success(`Deleted ${ids.length} user${ids.length === 1 ? "" : "s"}`);
	}

	async function doBulkUnban(ids: string[]) {
		patchCache((prev) =>
			prev.map((u) =>
				ids.includes(u.id) ? { ...u, banned: false, banReason: null } : u
			)
		);
		const result = await bulkUnbanUsersAction(ids);
		if (!result.ok) {
			invalidate();
			toast.error(result.error ?? "Unban failed");
			return;
		}
		toast.success(`Unbanned ${ids.length} user${ids.length === 1 ? "" : "s"}`);
	}

	async function handleBulkAction(action: "delete" | "unban") {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			!(await confirm({
				title: `Delete ${selectedIds.length} user${selectedIds.length === 1 ? "" : "s"}?`,
				description:
					"The selected accounts and their sessions are deleted permanently. This cannot be undone.",
				actionLabel: "Delete",
				destructive: true,
			}))
		) {
			return;
		}
		setBulkBusy(true);
		try {
			if (action === "delete") {
				await doBulkDelete(selectedIds);
			} else {
				await doBulkUnban(selectedIds);
			}
			grid.table.resetRowSelection();
		} catch (err) {
			invalidate();
			toast.error(
				err instanceof Error ? err.message : "An unexpected error occurred"
			);
		} finally {
			setBulkBusy(false);
		}
	}

	async function handleBan() {
		if (!banTarget) {
			return;
		}
		const target = banTarget;
		patchCache((prev) =>
			prev.map((u) =>
				u.id === target.id
					? { ...u, banned: true, banReason: banReason || null }
					: u
			)
		);
		setBanTarget(null);
		setBanReason("");
		setBanDays("");
		try {
			await banUserAction(
				target.id,
				banReason || undefined,
				banDays ? Number(banDays) : undefined
			);
			toast.success("User banned");
		} catch (e) {
			invalidate();
			toast.error(e instanceof Error ? e.message : "Failed to ban user");
		}
	}

	const handleUnban = useCallback(
		async (userId: string) => {
			patchCache((prev) =>
				prev.map((u) =>
					u.id === userId ? { ...u, banned: false, banReason: null } : u
				)
			);
			try {
				await unbanUserAction(userId);
				toast.success("User unbanned");
			} catch (e) {
				invalidate();
				toast.error(e instanceof Error ? e.message : "Failed to unban user");
			}
		},
		[patchCache, invalidate]
	);

	const handleRevokeAll = useCallback(async (userId: string) => {
		try {
			await revokeAllSessionsAction(userId);
			toast.success("All sessions revoked");
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Failed to revoke sessions");
		}
	}, []);

	async function handleDelete() {
		if (!deleteTarget) {
			return;
		}
		const target = deleteTarget;
		patchCache((prev) => prev.filter((u) => u.id !== target.id));
		setDeleteTarget(null);
		try {
			await removeUserAction(target.id);
			toast.success("User deleted");
		} catch (e) {
			invalidate();
			toast.error(e instanceof Error ? e.message : "Failed to delete user");
		}
	}

	async function handleCreateUser() {
		try {
			await createUserAction(
				createForm.email,
				createForm.password,
				createForm.name,
				createForm.role
			);
			setCreateOpen(false);
			setCreateForm({ email: "", password: "", name: "", role: "user" });
			queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
			toast.success("User created");
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Failed to create user");
		}
	}

	const handleOpenSessions = useCallback(async (user: UserRow) => {
		setSessionsTarget(user);
		setSessionsLoading(true);
		setSessions([]);
		try {
			const result = await listSessionsAction(user.id);
			setSessions(result);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Failed to load sessions");
		} finally {
			setSessionsLoading(false);
		}
	}, []);

	async function handleRevokeSession(token: string) {
		try {
			await revokeSessionAction(token);
			setSessions((prev) => prev.filter((s) => s.token !== token));
			toast.success("Session revoked");
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Failed to revoke session");
		}
	}

	const handleImpersonate = useCallback(
		async (userId: string) => {
			try {
				await authClient.admin.impersonateUser({ userId });
				await refetchSession();
				router.refresh();
			} catch (e) {
				toast.error(e instanceof Error ? e.message : "Failed to impersonate");
			}
		},
		[refetchSession, router]
	);

	async function handleStopImpersonating() {
		try {
			await authClient.admin.stopImpersonating();
			await refetchSession();
			router.refresh();
		} catch (e) {
			toast.error(
				e instanceof Error ? e.message : "Failed to stop impersonating"
			);
		}
	}

	const contextMenuExtraItems = useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) {
				return null;
			}
			const row = grid.table.getRowModel().rows[rowIndex]?.original;
			if (!row) {
				return null;
			}
			return (
				<UserRowMenuItems
					handleImpersonate={handleImpersonate}
					handleOpenSessions={handleOpenSessions}
					handleRevokeAll={handleRevokeAll}
					handleUnban={handleUnban}
					invalidate={invalidate}
					patchCache={patchCache}
					row={row}
					setBanTarget={setBanTarget}
					setDeleteTarget={setDeleteTarget}
				/>
			);
		},
		[
			grid.table,
			patchCache,
			invalidate,
			handleUnban,
			handleRevokeAll,
			handleOpenSessions,
			handleImpersonate,
		]
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
			{confirmDialog}
			{impersonatedBy && (
				<Alert variant="default">
					<AlertTitle>Impersonating a user</AlertTitle>
					<AlertAction>
						<Button
							onClick={handleStopImpersonating}
							size="sm"
							variant="outline"
						>
							Stop impersonating
						</Button>
					</AlertAction>
				</Alert>
			)}

			<div className="flex items-center justify-between">
				<PageHeader title="Users" />
				<Button onClick={() => setCreateOpen(true)} size="sm">
					Create user
				</Button>
			</div>

			<UsersToolbar
				bulkBusy={bulkBusy}
				data={data}
				handleBulkAction={handleBulkAction}
				loading={loading}
				search={search}
				selectedIds={selectedIds}
				setCommittedSearch={setCommittedSearch}
				setSearch={setSearch}
				table={grid.table}
			/>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			{/* Ban dialog */}
			<BanUserDialog
				banDays={banDays}
				banReason={banReason}
				banTarget={banTarget}
				handleBan={handleBan}
				setBanDays={setBanDays}
				setBanReason={setBanReason}
				setBanTarget={setBanTarget}
			/>

			{/* Delete dialog */}
			<DeleteUserDialog
				deleteTarget={deleteTarget}
				handleDelete={handleDelete}
				setDeleteTarget={setDeleteTarget}
			/>

			{/* Sessions dialog */}
			<SessionsDialog
				handleRevokeSession={handleRevokeSession}
				sessions={sessions}
				sessionsLoading={sessionsLoading}
				sessionsTarget={sessionsTarget}
				setSessionsTarget={setSessionsTarget}
			/>

			{/* Create user dialog */}
			<CreateUserDialog
				createForm={createForm}
				createOpen={createOpen}
				handleCreateUser={handleCreateUser}
				setCreateForm={setCreateForm}
				setCreateOpen={setCreateOpen}
			/>
		</div>
	);
}
