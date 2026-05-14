import { createFileRoute, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Search } from "lucide-react";
import { useState } from "react";

import { authMiddleware } from "@/middleware/auth";
import { authClient } from "@/lib/auth-client";
import { getDiceBearUrl } from "@/lib/avatar";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import {
	Card,
	CardDescription,
	CardHeader,
} from "@updatenight/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@updatenight/ui/components/dropdown-menu";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";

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
				limit: data.limit ?? 100,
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
				banExpiresIn: data.expiresInDays
					? data.expiresInDays * 60 * 60 * 24
					: undefined,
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
		await auth.api.unbanUser({
			body: { userId: data.userId },
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.unban",
			targetId: data.userId,
		});
		return { ok: true };
	});

const revokeAllSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.revokeUserSessions({
			body: { userId: data.userId },
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.revokeAllSessions",
			targetId: data.userId,
		});
		return { ok: true };
	});

const removeUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		await auth.api.removeUser({
			body: { userId: data.userId },
			headers: context.headers,
		});
		await connectMongo();
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.delete",
			targetId: data.userId,
		});
		return { ok: true };
	});

const createUserFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(
		(data: { email: string; password: string; name: string; role: string }) => data,
	)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const { connectMongo, AuditLog } = await import("@updatenight/db");
		// biome-ignore lint/suspicious/noExplicitAny: role string not narrowed to union
		const result = await (auth.api as any).createUser({
			body: {
				email: data.email,
				password: data.password,
				name: data.name,
				role: data.role,
			},
			headers: context.headers,
		});
		await connectMongo();
		// biome-ignore lint/suspicious/noExplicitAny: better-auth untyped result
		const userId = (result as any)?.user?.id ?? "unknown";
		await AuditLog.create({
			actorId: context.session.user.id,
			action: "user.create",
			targetId: userId,
			meta: { email: data.email, role: data.role },
		});
		return { ok: true };
	});

const listSessionsFn = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator((data: { userId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) throw new Error("Unauthorized");
		const { auth } = await import("@updatenight/auth");
		const result = await auth.api.listUserSessions({
			body: { userId: data.userId },
			headers: context.headers,
		});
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
		await auth.api.revokeUserSession({
			body: { sessionToken: data.sessionToken },
			headers: context.headers,
		});
		return { ok: true };
	});

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export const Route = createFileRoute("/admin/users")({
	loader: () => fetchUsers({ data: {} }),
	component: AdminUsers,
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PAGE_SIZE = 20;

function roleBadgeVariant(role: string) {
	if (role === "admin") return "destructive" as const;
	if (role === "editor") return "secondary" as const;
	return "outline" as const;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function AdminUsers() {
	const initialUsers = Route.useLoaderData();
	const router = useRouter();

	const [users, setUsers] = useState<UserRow[]>(initialUsers);
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Dialogs
	const [banTarget, setBanTarget] = useState<UserRow | null>(null);
	const [banReason, setBanReason] = useState("");
	const [banDays, setBanDays] = useState("");
	const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
	const [sessionsTarget, setSessionsTarget] = useState<UserRow | null>(null);
	const [sessions, setSessions] = useState<SessionRow[]>([]);
	const [sessionsLoading, setSessionsLoading] = useState(false);
	const [createOpen, setCreateOpen] = useState(false);
	const [createForm, setCreateForm] = useState({
		email: "",
		password: "",
		name: "",
		role: "user",
	});

	// Session data for impersonation detection
	const { data: sessionData } = authClient.useSession();
	// biome-ignore lint/suspicious/noExplicitAny: better-auth session extended type
	const impersonatedBy = (sessionData?.session as any)?.impersonatedBy;

	// Pagination
	const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginated = users.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

	async function doSearch(q: string) {
		setLoading(true);
		setError(null);
		try {
			const result = await fetchUsers({ data: { search: q || undefined } });
			setUsers(result);
			setPage(1);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to load users");
		} finally {
			setLoading(false);
		}
	}

	async function handleSetRole(userId: string, role: string) {
		setError(null);
		try {
			await setRole({ data: { userId, role } });
			setUsers((prev) =>
				prev.map((u) => (u.id === userId ? { ...u, role } : u)),
			);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to set role");
		}
	}

	async function handleBan() {
		if (!banTarget) return;
		setError(null);
		try {
			await banUserFn({
				data: {
					userId: banTarget.id,
					reason: banReason || undefined,
					expiresInDays: banDays ? Number(banDays) : undefined,
				},
			});
			setUsers((prev) =>
				prev.map((u) =>
					u.id === banTarget.id
						? { ...u, banned: true, banReason: banReason || null }
						: u,
				),
			);
			setBanTarget(null);
			setBanReason("");
			setBanDays("");
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to ban user");
		}
	}

	async function handleUnban(userId: string) {
		setError(null);
		try {
			await unbanUserFn({ data: { userId } });
			setUsers((prev) =>
				prev.map((u) =>
					u.id === userId ? { ...u, banned: false, banReason: null } : u,
				),
			);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to unban user");
		}
	}

	async function handleRevokeAll(userId: string) {
		setError(null);
		try {
			await revokeAllSessionsFn({ data: { userId } });
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to revoke sessions");
		}
	}

	async function handleDelete() {
		if (!deleteTarget) return;
		setError(null);
		try {
			await removeUserFn({ data: { userId: deleteTarget.id } });
			setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
			setDeleteTarget(null);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to delete user");
		}
	}

	async function handleCreateUser() {
		setError(null);
		try {
			await createUserFn({ data: createForm });
			setCreateOpen(false);
			setCreateForm({ email: "", password: "", name: "", role: "user" });
			await doSearch(search);
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to create user");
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
			setError(e instanceof Error ? e.message : "Failed to load sessions");
		} finally {
			setSessionsLoading(false);
		}
	}

	async function handleRevokeSession(token: string) {
		setError(null);
		try {
			await revokeSessionFn({ data: { sessionToken: token } });
			setSessions((prev) => prev.filter((s) => s.token !== token));
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to revoke session");
		}
	}

	async function handleImpersonate(userId: string) {
		setError(null);
		try {
			await authClient.admin.impersonateUser({ userId });
			router.invalidate();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to impersonate");
		}
	}

	async function handleStopImpersonating() {
		setError(null);
		try {
			await authClient.admin.stopImpersonating();
			router.invalidate();
		} catch (e) {
			setError(e instanceof Error ? e.message : "Failed to stop impersonating");
		}
	}

	return (
		<div className="max-w-3xl">
			{/* Impersonation banner */}
			{impersonatedBy && (
				<div className="mb-4 flex items-center justify-between rounded-md border border-yellow-500/40 bg-yellow-500/10 px-4 py-2 text-sm text-yellow-700 dark:text-yellow-400">
					<span>Impersonating a user</span>
					<Button size="sm" variant="outline" onClick={handleStopImpersonating}>
						Stop impersonating
					</Button>
				</div>
			)}

			{/* Header */}
			<div className="mb-6 flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="font-medium text-foreground text-xl">Users</h1>
					<span className="text-foreground/40 text-sm">{users.length} total</span>
				</div>
				<Button size="sm" variant="default" onClick={() => setCreateOpen(true)}>
					Create user
				</Button>
			</div>

			{/* Search */}
			<div className="mb-4 flex gap-2">
				<Input
					className="flex-1"
					inputSize="lg"
					placeholder="Search by email..."
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter") doSearch(search);
					}}
				/>
				<Button
					disabled={loading}
					size="lg"
					variant="outline"
					onClick={() => doSearch(search)}
				>
					<Search className="size-4" />
				</Button>
			</div>

			{/* Error */}
			{error && (
				<div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">
					{error}
				</div>
			)}

			{/* User list */}
			<div className="space-y-2">
				{paginated.map((user) => (
					<Card
						key={user.id}
						size="sm"
						className="ring-0 shadow-none bg-foreground/[0.03]"
					>
						<CardHeader className="flex flex-row items-center justify-between gap-3">
							<div className="flex items-center gap-3 min-w-0">
								{/* Avatar */}
								<img
									alt={user.name || user.email}
									className="h-8 w-8 shrink-0 rounded-full object-cover"
									src={user.image ?? getDiceBearUrl(user.name || user.email)}
								/>
								{/* Info */}
								<div className="min-w-0 flex-1">
									<div className="flex items-center gap-2 flex-wrap">
										<span className="text-sm font-medium truncate">
											{user.email}
										</span>
										<Badge variant={roleBadgeVariant(user.role)} className="text-xs">
											{user.role}
										</Badge>
										{user.banned && (
											<Badge variant="destructive" className="text-xs">
												banned
											</Badge>
										)}
									</div>
									{user.name && (
										<CardDescription className="text-xs truncate">
											{user.name}
											{user.username ? ` · @${user.username}` : ""}
										</CardDescription>
									)}
								</div>
							</div>

							{/* Actions */}
							<div className="flex items-center gap-2 shrink-0">
								<span className="text-foreground/40 text-xs tabular-nums">
									{new Date(user.createdAt).toLocaleDateString("en-SG")}
								</span>
								<DropdownMenu>
									<DropdownMenuTrigger>
										<Button size="sm" variant="outline">
											Actions
										</Button>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end" className="w-48">
										<DropdownMenuGroup>
											<DropdownMenuLabel className="text-xs text-foreground/50">
												{user.email}
											</DropdownMenuLabel>
										</DropdownMenuGroup>
										<DropdownMenuSeparator />

										{/* Set Role */}
										<DropdownMenuSub>
											<DropdownMenuSubTrigger className="text-sm">
												Set role
											</DropdownMenuSubTrigger>
											<DropdownMenuSubContent>
												{(["user", "editor", "admin"] as const).map((r) => (
													<DropdownMenuItem
														key={r}
														className="text-sm"
														disabled={user.role === r}
														onClick={() => handleSetRole(user.id, r)}
													>
														{r}
														{user.role === r && " ✓"}
													</DropdownMenuItem>
												))}
											</DropdownMenuSubContent>
										</DropdownMenuSub>

										<DropdownMenuSeparator />

										{/* Ban / Unban */}
										{user.banned ? (
											<DropdownMenuItem
												className="text-sm"
												onClick={() => handleUnban(user.id)}
											>
												Unban
											</DropdownMenuItem>
										) : (
											<DropdownMenuItem
												className="text-sm"
												onClick={() => setBanTarget(user)}
											>
												Ban user
											</DropdownMenuItem>
										)}

										{/* Revoke sessions */}
										<DropdownMenuItem
											className="text-sm"
											onClick={() => handleRevokeAll(user.id)}
										>
											Revoke all sessions
										</DropdownMenuItem>

										{/* View sessions */}
										<DropdownMenuItem
											className="text-sm"
											onClick={() => handleOpenSessions(user)}
										>
											View sessions
										</DropdownMenuItem>

										{/* Impersonate */}
										<DropdownMenuItem
											className="text-sm"
											onClick={() => handleImpersonate(user.id)}
										>
											Impersonate
										</DropdownMenuItem>

										<DropdownMenuSeparator />

										{/* Delete */}
										<DropdownMenuItem
											className="text-sm text-destructive focus:text-destructive"
											onClick={() => setDeleteTarget(user)}
										>
											Delete user
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							</div>
						</CardHeader>
					</Card>
				))}
				{users.length === 0 && !loading && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No users found.
					</div>
				)}
			</div>

			{/* Pagination */}
			{totalPages > 1 && (
				<div className="mt-4 flex items-center justify-between">
					<span className="text-foreground/40 text-xs">
						Page {safePage} of {totalPages} · {users.length} total
					</span>
					<div className="flex items-center gap-1">
						<Button
							disabled={safePage === 1}
							onClick={() => setPage(1)}
							size="sm"
							variant="ghost"
						>
							«
						</Button>
						<Button
							disabled={safePage === 1}
							onClick={() => setPage((p) => p - 1)}
							size="sm"
							variant="ghost"
						>
							‹ Prev
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage((p) => p + 1)}
							size="sm"
							variant="ghost"
						>
							Next ›
						</Button>
						<Button
							disabled={safePage === totalPages}
							onClick={() => setPage(totalPages)}
							size="sm"
							variant="ghost"
						>
							»
						</Button>
					</div>
				</div>
			)}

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
								placeholder="Reason for ban..."
								value={banReason}
								onChange={(e) => setBanReason(e.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor="ban-days">Expires in days (optional, blank = permanent)</Label>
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
						<Button variant="outline" onClick={() => setBanTarget(null)}>
							Cancel
						</Button>
						<Button variant="destructive" onClick={handleBan}>
							Ban user
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Delete dialog */}
			<Dialog
				open={!!deleteTarget}
				onOpenChange={(o) => !o && setDeleteTarget(null)}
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
						<Button variant="outline" onClick={() => setDeleteTarget(null)}>
							Cancel
						</Button>
						<Button variant="destructive" onClick={handleDelete}>
							Delete
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Sessions dialog */}
			<Dialog
				open={!!sessionsTarget}
				onOpenChange={(o) => !o && setSessionsTarget(null)}
			>
				<DialogContent className="max-w-xl">
					<DialogHeader>
						<DialogTitle>Sessions</DialogTitle>
						<DialogDescription>{sessionsTarget?.email}</DialogDescription>
					</DialogHeader>
					<div className="max-h-80 space-y-2 overflow-y-auto">
						{sessionsLoading && (
							<p className="text-center text-sm text-foreground/40">Loading...</p>
						)}
						{!sessionsLoading && sessions.length === 0 && (
							<p className="text-center text-sm text-foreground/40">
								No active sessions.
							</p>
						)}
						{sessions.map((s) => (
							<div
								key={s.id}
								className="flex items-start justify-between gap-2 rounded-md border p-3 text-sm"
							>
								<div className="space-y-0.5 min-w-0">
									<p className="truncate text-xs text-foreground/60">
										{s.userAgent ?? "Unknown client"}
									</p>
									<p className="text-xs text-foreground/40">
										{s.ipAddress ?? "Unknown IP"} ·{" "}
										{new Date(s.createdAt).toLocaleString("en-SG")}
									</p>
									<p className="text-xs text-foreground/40">
										Expires {new Date(s.expiresAt).toLocaleString("en-SG")}
									</p>
								</div>
								<Button
									className="shrink-0"
									size="sm"
									variant="destructive"
									onClick={() => handleRevokeSession(s.token)}
								>
									Revoke
								</Button>
							</div>
						))}
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setSessionsTarget(null)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			{/* Create user dialog */}
			<Dialog open={createOpen} onOpenChange={setCreateOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Create user</DialogTitle>
						<DialogDescription>
							Create a new user with email and password.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<Input
							inputSize="lg"
							placeholder="Email"
							type="email"
							value={createForm.email}
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, email: e.target.value }))
							}
						/>
						<Input
							inputSize="lg"
							placeholder="Full name"
							value={createForm.name}
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, name: e.target.value }))
							}
						/>
						<Input
							inputSize="lg"
							placeholder="Password"
							type="password"
							value={createForm.password}
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, password: e.target.value }))
							}
						/>
						<select
							className="flex h-11 w-full rounded-3xl border border-transparent bg-input/50 px-3 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
							value={createForm.role}
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, role: e.target.value }))
							}
						>
							<option value="user">user</option>
							<option value="editor">editor</option>
							<option value="admin">admin</option>
						</select>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setCreateOpen(false)}>
							Cancel
						</Button>
						<Button
							variant="default"
							disabled={
								!createForm.email || !createForm.password || !createForm.name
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
