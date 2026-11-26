import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import type { ColumnDef } from "@tanstack/react-table";
import { Search, ShieldIcon, UserXIcon, KeyRoundIcon, MonitorIcon, UserIcon, TrashIcon } from "lucide-react";
import * as React from "react";

import { authMiddleware } from "@/middleware/auth";
import { authClient } from "@/lib/auth-client";
import { getDiceBearUrl } from "@/lib/avatar";
import { DataGrid } from "@/components/data-grid/data-grid";
import { getDataGridSelectColumn } from "@/components/data-grid/data-grid-select-column";
import { DataGridFilterMenu } from "@/components/data-grid/data-grid-filter-menu";
import { DataGridSortMenu } from "@/components/data-grid/data-grid-sort-menu";
import { DataGridViewMenu } from "@/components/data-grid/data-grid-view-menu";
import { useDataGrid } from "@/hooks/use-data-grid";
import { Alert, AlertAction, AlertTitle } from "@updatenight/ui/components/alert";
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
import { sileo } from "sileo";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface UserRow {
	id: string;
	email: string;
	name: string;
	username?: string;
	image?: string | null;
	role: string;
	banned: boolean;
	banReason?: string | null;
	banExpires?: string | null;
	createdAt: string;
}

interface SessionRow {
	id: string;
	token: string;
	ipAddress?: string | null;
	userAgent?: string | null;
	expiresAt: string;
	createdAt: string;
}

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------

const fetchUsers = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator((data: { search?: string; offset?: number; limit?: number }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const result = await auth.api.listUsers({
			query: {
				searchValue: data.search || undefined,
				searchField: data.search ? "email" : undefined,
				searchOperator: data.search ? "contains" : undefined,
				limit: data.limit ?? 200,
				offset: data.offset ?? 0,
				sortBy: "createdAt",
				sortDirection: "desc",
			},
			headers: context.headers,
		});
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped list result
		const users = (result as any)?.users ?? [];
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped user
		return users.map((u: any): UserRow => ({
			id: u.id,
			email: u.email,
			name: u.name ?? "",
			username: u.username ?? undefined,
			image: u.image ?? null,
			role: u.role ?? "user",
			banned: u.banned ?? false,
			banReason: u.banReason ?? null,
			banExpires: u.banExpires ? new Date(u.banExpires).toISOString() : null,
			createdAt: new Date(u.createdAt).toISOString(),
		})) as UserRow[];
	});

const setRole = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string; role: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		// biome-ignore lint/suspicious/noExplicitAny: role is validated upstream
		await (auth.api as any).setRole({
			body: { userId: data.userId, role: data.role },
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.setRole",
			targetId: data.userId,
			meta: { role: data.role },
		});
		return { ok: true };
	});

const banUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string; reason?: string; expiresInDays?: number }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.banUser({
			body: {
				userId: data.userId,
				banReason: data.reason || undefined,
				banExpiresIn: data.expiresInDays ? data.expiresInDays * 60 * 60 * 24 : undefined,
			},
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.ban",
			targetId: data.userId,
			meta: { reason: data.reason, expiresInDays: data.expiresInDays },
		});
		return { ok: true };
	});

const unbanUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.unbanUser({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.unban", targetId: data.userId });
		return { ok: true };
	});

const revokeAllSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.revokeUserSessions({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.revokeAllSessions", targetId: data.userId });
		return { ok: true };
	});

const removeUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.removeUser({ body: { userId: data.userId }, headers: context.headers });
		await connectMongo();
		await AuditLog.create({ actorId: context.session.user.id, action: "user.delete", targetId: data.userId });
		return { ok: true };
	});

const createUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { email: string; password: string; name: string; role: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
		const result = await (auth.api as any).createUser({
			body: { email: data.email, password: data.password, name: data.name, role: data.role },
			headers: context.headers,
		});
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
		const userId = (result as any)?.user?.id ?? "unknown";
		await AuditLog.create({ actorId: context.session.user.id, action: "user.create", targetId: userId, meta: { email: data.email, role: data.role } });
		return { ok: true };
	});

const listSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const result = await auth.api.listUserSessions({ body: { userId: data.userId }, headers: context.headers });
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
		const sessions = (result as any)?.sessions ?? [];
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped session
		return sessions.map((s: any): SessionRow => ({
			id: s.id,
			token: s.token,
			ipAddress: s.ipAddress ?? null,
			userAgent: s.userAgent ?? null,
			expiresAt: new Date(s.expiresAt).toISOString(),
			createdAt: new Date(s.createdAt).toISOString(),
		})) as SessionRow[];
	});

const revokeSessionFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { sessionToken: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		await auth.api.revokeUserSession({ body: { sessionToken: data.sessionToken }, headers: context.headers });
		return { ok: true };
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/users")({
	component: AdminUsers,
});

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
				<img
					alt={row.original.name || (getValue() as string)}
					className="h-5 w-5 shrink-0 rounded-full object-cover"
					src={row.original.image ?? getDiceBearUrl(row.original.name || (getValue() as string))}
				/>
				<span className="text-sm truncate">{getValue() as string}</span>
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
				<span className={`px-2 text-xs font-medium ${v ? "text-destructive" : "text-muted-foreground"}`}>
					{v ? "yes" : "no"}
				</span>
			);
		},
	},
	{
		accessorKey: "createdAt",
		header: "Joined",
		size: 110,
		cell: ({ getValue }) => (
			<span className="px-2 text-xs text-muted-foreground">
				{new Intl.DateTimeFormat("en-US", {
					dateStyle: "short",
					timeZone: "UTC",
				}).format(new Date(getValue() as string))}
			</span>
		),
	},
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminUsers() {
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
			<Dialog open={!!banTarget} onOpenChange={(o) => !o && setBanTarget(null)}>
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
								placeholder="Reason for ban…"
								value={banReason}
								onChange={(e) => setBanReason(e.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="ban-days">Expires in days (blank = permanent)</Label>
							<Input
								id="ban-days"
								min="1"
								placeholder="e.g. 7"
								type="number"
								value={banDays}
								onChange={(e) => setBanDays(e.target.value)}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setBanTarget(null)}>Cancel</Button>
						<Button variant="destructive" onClick={handleBan}>Ban user</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Delete dialog */}
			<Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Delete user</DialogTitle>
						<DialogDescription>
							Permanently delete <strong>{deleteTarget?.email}</strong>? This cannot be undone.
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
						<Button variant="destructive" onClick={handleDelete}>Delete</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Sessions dialog */}
			<Dialog open={!!sessionsTarget} onOpenChange={(o) => !o && setSessionsTarget(null)}>
				<DialogContent className="max-w-xl">
					<DialogHeader>
						<DialogTitle>Sessions</DialogTitle>
						<DialogDescription>{sessionsTarget?.email}</DialogDescription>
					</DialogHeader>
					<div className="max-h-80 space-y-2 overflow-y-auto">
						{sessionsLoading && <p className="text-center text-sm text-foreground/40">Loading…</p>}
						{!sessionsLoading && sessions.length === 0 && (
							<p className="text-center text-sm text-foreground/40">No active sessions.</p>
						)}
						{sessions.map((s) => (
							<div key={s.id} className="flex items-start justify-between gap-2 rounded-md border p-3 text-sm">
								<div className="min-w-0 space-y-0.5">
									<p className="truncate text-xs text-foreground/60">{s.userAgent ?? "Unknown client"}</p>
									<p className="text-xs text-foreground/40">
										{s.ipAddress ?? "Unknown IP"} · {new Date(s.createdAt).toLocaleString()}
									</p>
									<p className="text-xs text-foreground/40">Expires {new Date(s.expiresAt).toLocaleString()}</p>
								</div>
								<Button className="shrink-0" size="sm" variant="destructive" onClick={() => handleRevokeSession(s.token)}>
									Revoke
								</Button>
							</div>
						))}
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setSessionsTarget(null)}>Close</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Create user dialog */}
			<Dialog open={createOpen} onOpenChange={setCreateOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Create user</DialogTitle>
						<DialogDescription>Create a new user with email and password.</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<Input
							placeholder="Email"
							type="email"
							value={createForm.email}
							onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
						/>
						<Input
							placeholder="Full name"
							value={createForm.name}
							onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
						/>
						<Input
							placeholder="Password"
							type="password"
							value={createForm.password}
							onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
						/>
						<select
							className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
							value={createForm.role}
							onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
						>
							<option value="user">user</option>
							<option value="editor">editor</option>
							<option value="admin">admin</option>
						</select>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
						<Button
							disabled={!createForm.email || !createForm.password || !createForm.name}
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
