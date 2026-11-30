import { useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, ShieldIcon, UserXIcon, KeyRoundIcon, MonitorIcon, UserIcon, TrashIcon } from "lucide-react";
import * as React from "react";

import { authClient } from "@/lib/auth-client";
import { DataGrid } from "@updatenight/ui/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@updatenight/ui/components/data-grid/filter/data-grid-filter-menu";
import { DataGridSortMenu } from "@updatenight/ui/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@updatenight/ui/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@updatenight/ui/hooks/data-grid/use-data-grid";
import { Alert, AlertAction, AlertTitle } from "@updatenight/ui/components/alert";
import { Button } from "@updatenight/ui/components/button";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { sileo } from "sileo";
import {
	banUserFn,
	createUserFn,
	fetchUsers,
	listSessionsFn,
	removeUserFn,
	revokeAllSessionsFn,
	revokeSessionFn,
	setRole,
	unbanUserFn,
} from "@/routes/admin.users";
import { USER_COLUMNS } from "./users-columns";
import {
	BanUserDialog,
	CreateUserDialog,
	DeleteUserDialog,
	SessionsDialog,
} from "./users-dialogs";
import type { SessionRow, UserRow } from "./users-types";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AdminUsers() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const [search, setSearch] = React.useState("");
	const [committedSearch, setCommittedSearch] = React.useState("");
	const USERS_QUERY_KEY = ["admin", "users", committedSearch] as const;

	const { data = [], isFetching: loading } = useQuery({
		queryKey: USERS_QUERY_KEY,
		queryFn: () => fetchUsers({ data: { search: committedSearch || undefined } }),
	});

	const invalidate = React.useCallback(() => {
		return queryClient.invalidateQueries({ queryKey: ["admin", "users", committedSearch] });
	}, [queryClient, committedSearch]);

	const patchCache = React.useCallback((updater: (prev: UserRow[]) => UserRow[]) => {
		queryClient.setQueryData<UserRow[]>(USERS_QUERY_KEY, (prev) => updater(prev ?? []));
	}, [queryClient, committedSearch]);

	// Dialog state
	const [banTarget, setBanTarget] = React.useState<UserRow | null>(null);
	const [banReason, setBanReason] = React.useState("");
	const [banDays, setBanDays] = React.useState("");
	const [deleteTarget, setDeleteTarget] = React.useState<UserRow | null>(null);
	const [sessionsTarget, setSessionsTarget] = React.useState<UserRow | null>(null);
	const [sessions, setSessions] = React.useState<SessionRow[]>([]);
	const [sessionsLoading, setSessionsLoading] = React.useState(false);
	const [createOpen, setCreateOpen] = React.useState(false);
	const [createForm, setCreateForm] = React.useState({ email: "", password: "", name: "", role: "user" });

	// Impersonation
	const { data: sessionData, refetch: refetchSession } = authClient.useSession();
	// biome-ignore lint/suspicious/noExplicitAny: better-auth session extended type
	const impersonatedBy = (sessionData?.session as any)?.impersonatedBy;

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
				if (!origRow) continue;
				if (row.role !== origRow.role) {
					tasks.push(setRole({ data: { userId: row.id, role: row.role } }));
				}
				if (row.name !== origRow.name) {
					// name update not directly exposed; handled via context menu / dialogs
				}
			}
			queryClient.setQueryData(USERS_QUERY_KEY, newData);
			if (tasks.length > 0) {
				await Promise.all(tasks);
				sileo.success({ title: "Saved" });
				invalidate();
			}
		},
		onRowsDelete: async (rows) => {
			const ids = rows.map((r) => r.id);
			patchCache((prev) => prev.filter((r) => !ids.includes(r.id)));
			let failed = false;
			for (const row of rows) {
				const result = await removeUserFn({ data: { userId: row.id } });
				if (!result.ok) { failed = true; break; }
			}
			if (failed) {
				invalidate();
				sileo.error({ title: "Failed to delete one or more users" });
				return;
			}
			sileo.success({ title: `Deleted ${rows.length} user${rows.length === 1 ? "" : "s"}` });
		},
	});

	function doSearch(q: string) {
		React.startTransition(() => setCommittedSearch(q));
	}

	async function handleBan() {
		if (!banTarget) return;
		const target = banTarget;
		patchCache((prev) => prev.map((u) => u.id === target.id ? { ...u, banned: true, banReason: banReason || null } : u));
		setBanTarget(null);
		setBanReason("");
		setBanDays("");
		try {
			const result = await banUserFn({
				data: {
					userId: target.id,
					reason: banReason || undefined,
					expiresInDays: banDays ? Number(banDays) : undefined,
				},
			});
			if (!result.ok) {
				invalidate();
				sileo.error({ title: "Failed to ban user" });
				return;
			}
			sileo.success({ title: "User banned" });
		} catch (e) {
			invalidate();
			sileo.error({ title: e instanceof Error ? e.message : "Failed to ban user" });
		}
	}

	async function handleUnban(userId: string) {
		patchCache((prev) => prev.map((u) => u.id === userId ? { ...u, banned: false, banReason: null } : u));
		try {
			const result = await unbanUserFn({ data: { userId } });
			if (!result.ok) {
				invalidate();
				sileo.error({ title: "Failed to unban user" });
				return;
			}
			sileo.success({ title: "User unbanned" });
		} catch (e) {
			invalidate();
			sileo.error({ title: e instanceof Error ? e.message : "Failed to unban user" });
		}
	}

	async function handleRevokeAll(userId: string) {
		try {
			await revokeAllSessionsFn({ data: { userId } });
			sileo.success({ title: "All sessions revoked" });
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to revoke sessions" });
		}
	}

	async function handleDelete() {
		if (!deleteTarget) return;
		const target = deleteTarget;
		patchCache((prev) => prev.filter((u) => u.id !== target.id));
		setDeleteTarget(null);
		try {
			const result = await removeUserFn({ data: { userId: target.id } });
			if (!result.ok) {
				invalidate();
				sileo.error({ title: "Failed to delete user" });
				return;
			}
			sileo.success({ title: "User deleted" });
		} catch (e) {
			invalidate();
			sileo.error({ title: e instanceof Error ? e.message : "Failed to delete user" });
		}
	}

	async function handleCreateUser() {
		try {
			await createUserFn({ data: createForm });
			setCreateOpen(false);
			setCreateForm({ email: "", password: "", name: "", role: "user" });
			queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
			sileo.success({ title: "User created" });
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to create user" });
		}
	}

	async function handleOpenSessions(user: UserRow) {
		setSessionsTarget(user);
		setSessionsLoading(true);
		setSessions([]);
		try {
			const result = await listSessionsFn({ data: { userId: user.id } });
			setSessions(result);
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to load sessions" });
		} finally {
			setSessionsLoading(false);
		}
	}

	async function handleRevokeSession(token: string) {
		try {
			await revokeSessionFn({ data: { sessionToken: token } });
			setSessions((prev) => prev.filter((s) => s.token !== token));
			sileo.success({ title: "Session revoked" });
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to revoke session" });
		}
	}

	async function handleImpersonate(userId: string) {
		try {
			await authClient.admin.impersonateUser({ userId });
			await refetchSession();
			router.invalidate();
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to impersonate" });
		}
	}

	async function handleStopImpersonating() {
		try {
			await authClient.admin.stopImpersonating();
			await refetchSession();
			router.invalidate();
		} catch (e) {
			sileo.error({ title: e instanceof Error ? e.message : "Failed to stop impersonating" });
		}
	}

	const contextMenuExtraItems = React.useCallback(
		(rowIndex: number | null) => {
			if (rowIndex === null) return null;
			const row = grid.table.getRowModel().rows[rowIndex]?.original;
			if (!row) return null;
			return (
				<>
					{(["user", "editor", "admin"] as const).map((role) => (
						<DropdownMenuItem
							key={role}
							disabled={row.role === role}
							onClick={async () => {
							patchCache((prev) =>
								prev.map((user) =>
									user.id === row.id ? { ...user, role } : user
								)
							);
							try {
								const result = await setRole({
									data: { userId: row.id, role },
								});
								if (!result.ok) {
								invalidate();
									sileo.error({ title: "Failed to set role" });
									return;
								}
								await invalidate();
								sileo.success({ title: `Role set to ${role}` });
							} catch (error) {
								invalidate();
								sileo.error({
									title:
										error instanceof Error
										? error.message
										: "Failed to set role",
								});
							}
						}}
						>
							<ShieldIcon className="mr-2 size-3.5" />
							Set role to {role}
						</DropdownMenuItem>
					))}
					<DropdownMenuSeparator />
					{row.banned ? (
						<DropdownMenuItem onClick={() => handleUnban(row.id)}>
							<UserXIcon className="mr-2 size-3.5" />
							Unban
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem onClick={() => setBanTarget(row)}>
							<UserXIcon className="mr-2 size-3.5" />
							Ban user
						</DropdownMenuItem>
					)}
					<DropdownMenuItem onClick={() => handleRevokeAll(row.id)}>
						<KeyRoundIcon className="mr-2 size-3.5" />
						Revoke all sessions
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => handleOpenSessions(row)}>
						<MonitorIcon className="mr-2 size-3.5" />
						View sessions
					</DropdownMenuItem>
					<DropdownMenuItem onClick={() => handleImpersonate(row.id)}>
						<UserIcon className="mr-2 size-3.5" />
						Impersonate
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(row)}>
						<TrashIcon className="mr-2 size-3.5" />
						Delete user
					</DropdownMenuItem>
					<DropdownMenuSeparator />
				</>
			);
		},
		[grid.table, patchCache, invalidate, handleUnban, handleRevokeAll, handleOpenSessions, handleImpersonate],
	);

	return (
		<div className="flex flex-col gap-4 p-4">
			{/* Impersonation banner */}
			{impersonatedBy && (
				<Alert variant="default">
					<AlertTitle>Impersonating a user</AlertTitle>
					<AlertAction>
						<Button size="sm" variant="outline" onClick={handleStopImpersonating}>
							Stop impersonating
						</Button>
					</AlertAction>
				</Alert>
			)}

			{/* Header */}
			<div className="flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Users</h1>
				<Button size="sm" onClick={() => setCreateOpen(true)}>
					Create user
				</Button>
			</div>

			{/* Search + toolbar */}
			<div className="flex items-center gap-2">
				<div className="flex gap-2">
					<Input
						className="w-64"
						placeholder="Search by email…"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						onKeyDown={(e) => { if (e.key === "Enter") doSearch(search); }}
					/>
					<Button aria-busy={loading} aria-label="Search users" size="sm" variant="outline" onClick={() => doSearch(search)}>
						<Search className="size-4" />
					</Button>
				</div>
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				<span className="ml-auto text-muted-foreground text-sm">{data.length} users</span>
			</div>

			{/* Grid */}
			<DataGrid
				{...grid}
				height={600}
				contextMenuExtraItems={contextMenuExtraItems}
			/>

			{/* Ban dialog */}
			<BanUserDialog
				banTarget={banTarget}
				setBanTarget={setBanTarget}
				banReason={banReason}
				setBanReason={setBanReason}
				banDays={banDays}
				setBanDays={setBanDays}
				handleBan={handleBan}
			/>

			{/* Delete dialog */}
			<DeleteUserDialog
				deleteTarget={deleteTarget}
				setDeleteTarget={setDeleteTarget}
				handleDelete={handleDelete}
			/>

			{/* Sessions dialog */}
			<SessionsDialog
				sessionsTarget={sessionsTarget}
				setSessionsTarget={setSessionsTarget}
				sessions={sessions}
				sessionsLoading={sessionsLoading}
				handleRevokeSession={handleRevokeSession}
			/>

			{/* Create user dialog */}
			<CreateUserDialog
				createOpen={createOpen}
				setCreateOpen={setCreateOpen}
				createForm={createForm}
				setCreateForm={setCreateForm}
				handleCreateUser={handleCreateUser}
			/>
		</div>
	);
}
