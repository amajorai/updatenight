"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
	Alert,
	AlertAction,
	AlertTitle,
} from "@updatenight/ui/components/alert";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	CheckIcon,
	KeyRoundIcon,
	MonitorIcon,
	Search,
	ShieldIcon,
	TrashIcon,
	UserIcon,
	UserXIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { sileo } from "sileo";
import { DataGrid } from "@/src/components/data-grid/data-grid";
import { DataGridFilterMenu } from "@/src/components/data-grid/data-grid-filter-menu";
import { getDataGridSelectColumn } from "@/src/components/data-grid/data-grid-select-column";
import { DataGridSortMenu } from "@/src/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/src/components/data-grid/data-grid-view-menu";
import { PageHeader } from "@/src/components/page-header";
import { useDataGrid } from "@/src/hooks/use-data-grid";
import { authClient } from "@/src/lib/auth-client";
import { getDiceBearUrl } from "@/src/lib/avatar";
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

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface UserRow {
	banExpires?: string | null;
	banned: boolean;
	banReason?: string | null;
	createdAt: string;
	email: string;
	emailVerified?: boolean;
	id: string;
	image?: string | null;
	name: string;
	role: string;
	username?: string;
}

interface SessionRow {
	createdAt: string;
	expiresAt: string;
	id: string;
	ipAddress?: string | null;
	token: string;
	userAgent?: string | null;
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

const USER_COLUMNS: ColumnDef<UserRow>[] = [
	getDataGridSelectColumn<UserRow>(),
	{
		accessorKey: "email",
		header: "Email",
		size: 240,
		cell: ({ row, getValue }) => (
			<div className="flex items-center gap-2 px-2">
				{/* biome-ignore lint/performance/noImgElement: admin page with dynamic external URLs */}
				<img
					alt={row.original.name || (getValue() as string)}
					className="h-5 w-5 shrink-0 rounded-full object-cover"
					height={20}
					src={
						row.original.image ??
						getDiceBearUrl(row.original.name || (getValue() as string))
					}
					width={20}
				/>
				<span className="truncate text-sm">{getValue() as string}</span>
			</div>
		),
	},
	{
		accessorKey: "name",
		header: "Name",
		size: 160,
		meta: { cell: { variant: "short-text" } },
	},
	{
		accessorKey: "username",
		header: "Username",
		size: 140,
		cell: ({ getValue }) => {
			const username = getValue() as string | undefined;
			return (
				<span className="px-2 text-muted-foreground text-xs">
					{username ? `@${username}` : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "emailVerified",
		header: "Verified",
		size: 85,
		cell: ({ getValue }) => {
			const verified = getValue() as boolean | undefined;
			return (
				<span
					className={`inline-flex px-2 text-xs ${verified ? "text-emerald-500" : "text-muted-foreground"}`}
				>
					{verified ? <CheckIcon className="size-3.5" /> : "–"}
				</span>
			);
		},
	},
	{
		accessorKey: "role",
		header: "Role",
		size: 110,
		meta: {
			cell: {
				variant: "select",
				options: [
					{ value: "user", label: "User" },
					{ value: "editor", label: "Editor" },
					{ value: "admin", label: "Admin" },
				],
			},
		},
	},
	{
		accessorKey: "banned",
		header: "Banned",
		size: 85,
		cell: ({ getValue }) => {
			const v = getValue() as boolean;
			return (
				<span
					className={`px-2 font-medium text-xs ${v ? "text-destructive" : "text-muted-foreground"}`}
				>
					{v ? "yes" : "no"}
				</span>
			);
		},
	},
	{
		accessorKey: "banReason",
		header: "Ban reason",
		size: 160,
		cell: ({ getValue }) => (
			<span className="block truncate px-2 text-muted-foreground text-xs">
				{(getValue() as string) || "–"}
			</span>
		),
	},
	{
		accessorKey: "createdAt",
		header: "Joined",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-muted-foreground text-xs">
				{new Date(getValue() as string).toLocaleDateString()}
			</span>
		),
	},
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function AdminUsersPage() {
	const router = useRouter();
	const queryClient = useQueryClient();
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
				sileo.success({ title: "Saved" });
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
				sileo.error({ title: "Failed to delete one or more users" });
				return;
			}
			sileo.success({
				title: `Deleted ${rows.length} user${rows.length === 1 ? "" : "s"}`,
			});
		},
	});

	const selectedRows = grid.table.getSelectedRowModel().rows;
	const selectedIds = selectedRows.map((r) => r.id);

	async function doBulkDelete(ids: string[]) {
		patchCache((prev) => prev.filter((r) => !ids.includes(r.id)));
		const result = await bulkDeleteUsersAction(ids);
		if (!result.ok) {
			invalidate();
			sileo.error({ title: result.error ?? "Delete failed" });
			return;
		}
		sileo.success({
			title: `Deleted ${ids.length} user${ids.length === 1 ? "" : "s"}`,
		});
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
			sileo.error({ title: result.error ?? "Unban failed" });
			return;
		}
		sileo.success({
			title: `Unbanned ${ids.length} user${ids.length === 1 ? "" : "s"}`,
		});
	}

	async function handleBulkAction(action: "delete" | "unban") {
		if (!selectedIds.length) {
			return;
		}
		if (
			action === "delete" &&
			// biome-ignore lint/suspicious/noAlert: inline confirmation for destructive bulk action
			!window.confirm(
				`Permanently delete ${selectedIds.length} user${selectedIds.length === 1 ? "" : "s"}?`
			)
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
			sileo.error({
				title:
					err instanceof Error ? err.message : "An unexpected error occurred",
			});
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
			sileo.success({ title: "User banned" });
		} catch (e) {
			invalidate();
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to ban user",
			});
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
				sileo.success({ title: "User unbanned" });
			} catch (e) {
				invalidate();
				sileo.error({
					title: e instanceof Error ? e.message : "Failed to unban user",
				});
			}
		},
		[patchCache, invalidate]
	);

	const handleRevokeAll = useCallback(async (userId: string) => {
		try {
			await revokeAllSessionsAction(userId);
			sileo.success({ title: "All sessions revoked" });
		} catch (e) {
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to revoke sessions",
			});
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
			sileo.success({ title: "User deleted" });
		} catch (e) {
			invalidate();
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to delete user",
			});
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
			sileo.success({ title: "User created" });
		} catch (e) {
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to create user",
			});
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
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to load sessions",
			});
		} finally {
			setSessionsLoading(false);
		}
	}, []);

	async function handleRevokeSession(token: string) {
		try {
			await revokeSessionAction(token);
			setSessions((prev) => prev.filter((s) => s.token !== token));
			sileo.success({ title: "Session revoked" });
		} catch (e) {
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to revoke session",
			});
		}
	}

	const handleImpersonate = useCallback(
		async (userId: string) => {
			try {
				await authClient.admin.impersonateUser({ userId });
				await refetchSession();
				router.refresh();
			} catch (e) {
				sileo.error({
					title: e instanceof Error ? e.message : "Failed to impersonate",
				});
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
			sileo.error({
				title: e instanceof Error ? e.message : "Failed to stop impersonating",
			});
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
				<>
					{(["user", "editor", "admin"] as const).map((role) => (
						<DropdownMenuItem
							disabled={row.role === role}
							key={role}
							onClick={async () => {
								patchCache((prev) =>
									prev.map((user) =>
										user.id === row.id ? { ...user, role } : user
									)
								);
								try {
									await setRoleAction(row.id, role);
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
					<DropdownMenuItem
						onClick={() => setDeleteTarget(row)}
						variant="destructive"
					>
						<TrashIcon className="mr-2 size-3.5" />
						Delete user
					</DropdownMenuItem>
					<DropdownMenuSeparator />
				</>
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

			<div className="flex items-center gap-2">
				<div className="flex gap-2">
					<Input
						className="w-64"
						onChange={(e) => setSearch(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								setCommittedSearch(search);
							}
						}}
						placeholder="Search by email…"
						value={search}
					/>
					<Button
						aria-label="Search users"
						disabled={loading}
						onClick={() => setCommittedSearch(search)}
						size="sm"
						variant="outline"
					>
						<Search className="size-4" />
					</Button>
				</div>
				<DataGridFilterMenu table={grid.table} />
				<DataGridSortMenu table={grid.table} />
				<DataGridViewMenu table={grid.table} />
				{selectedIds.length > 0 ? (
					<div className="ml-auto flex items-center gap-2" data-grid-action-bar>
						<span className="text-muted-foreground text-sm">
							{selectedIds.length} selected
						</span>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("unban")}
							size="sm"
							variant="outline"
						>
							Unban
						</Button>
						<Button
							disabled={bulkBusy}
							onClick={() => handleBulkAction("delete")}
							size="sm"
							variant="destructive"
						>
							Delete
						</Button>
					</div>
				) : (
					<span className="ml-auto text-muted-foreground text-sm">
						{data.length} users
					</span>
				)}
			</div>

			<DataGrid {...grid} contextMenuExtraItems={contextMenuExtraItems} fill />

			{/* Ban dialog */}
			<Dialog onOpenChange={(o) => !o && setBanTarget(null)} open={!!banTarget}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Ban user</DialogTitle>
						<DialogDescription>
							{banTarget?.email} will be banned and their sessions revoked.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<div className="space-y-1">
							<Label htmlFor="ban-reason">Reason (optional)</Label>
							<Input
								id="ban-reason"
								onChange={(e) => setBanReason(e.target.value)}
								placeholder="Reason for ban…"
								value={banReason}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="ban-days">
								Expires in days (blank = permanent)
							</Label>
							<Input
								id="ban-days"
								min="1"
								onChange={(e) => setBanDays(e.target.value)}
								placeholder="e.g. 7"
								type="number"
								value={banDays}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button onClick={() => setBanTarget(null)} variant="outline">
							Cancel
						</Button>
						<Button onClick={handleBan} variant="destructive">
							Ban user
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Delete dialog */}
			<Dialog
				onOpenChange={(o) => !o && setDeleteTarget(null)}
				open={!!deleteTarget}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete user</DialogTitle>
						<DialogDescription>
							Permanently delete <strong>{deleteTarget?.email}</strong>? This
							cannot be undone.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button onClick={() => setDeleteTarget(null)} variant="outline">
							Cancel
						</Button>
						<Button onClick={handleDelete} variant="destructive">
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Sessions dialog */}
			<Dialog
				onOpenChange={(o) => !o && setSessionsTarget(null)}
				open={!!sessionsTarget}
			>
				<DialogContent className="max-w-xl">
					<DialogHeader>
						<DialogTitle>Sessions</DialogTitle>
						<DialogDescription>{sessionsTarget?.email}</DialogDescription>
					</DialogHeader>
					<div className="max-h-80 space-y-2 overflow-y-auto">
						{sessionsLoading && (
							<p className="text-center text-foreground/40 text-sm">Loading…</p>
						)}
						{!sessionsLoading && sessions.length === 0 && (
							<p className="text-center text-foreground/40 text-sm">
								No active sessions.
							</p>
						)}
						{sessions.map((s) => (
							<div
								className="flex items-start justify-between gap-2 rounded-md border p-3 text-sm"
								key={s.id}
							>
								<div className="min-w-0 space-y-0.5">
									<p className="truncate text-foreground/60 text-xs">
										{s.userAgent ?? "Unknown client"}
									</p>
									<p className="text-foreground/40 text-xs">
										{s.ipAddress ?? "Unknown IP"} ·{" "}
										{new Date(s.createdAt).toLocaleString()}
									</p>
									<p className="text-foreground/40 text-xs">
										Expires {new Date(s.expiresAt).toLocaleString()}
									</p>
								</div>
								<Button
									className="shrink-0"
									onClick={() => handleRevokeSession(s.token)}
									size="sm"
									variant="destructive"
								>
									Revoke
								</Button>
							</div>
						))}
					</div>
					<DialogFooter>
						<Button onClick={() => setSessionsTarget(null)} variant="outline">
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Create user dialog */}
			<Dialog onOpenChange={setCreateOpen} open={createOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Create user</DialogTitle>
						<DialogDescription>
							Create a new user with email and password.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<Input
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, email: e.target.value }))
							}
							placeholder="Email"
							type="email"
							value={createForm.email}
						/>
						<Input
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, name: e.target.value }))
							}
							placeholder="Full name"
							value={createForm.name}
						/>
						<Input
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, password: e.target.value }))
							}
							placeholder="Password"
							type="password"
							value={createForm.password}
						/>
						<select
							className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, role: e.target.value }))
							}
							value={createForm.role}
						>
							<option value="user">user</option>
							<option value="editor">editor</option>
							<option value="admin">admin</option>
						</select>
					</div>
					<DialogFooter>
						<Button onClick={() => setCreateOpen(false)} variant="outline">
							Cancel
						</Button>
						<Button
							disabled={
								!(createForm.email && createForm.password && createForm.name)
							}
							onClick={handleCreateUser}
						>
							Create
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
