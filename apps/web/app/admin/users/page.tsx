"use client";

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
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	KeyRoundIcon,
	MonitorIcon,
	Search,
	ShieldIcon,
	TrashIcon,
	UserIcon,
	UserXIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { authClient } from "@/src/lib/auth-client";
import { getDiceBearUrl } from "@/src/lib/avatar";
import {
	banUserAction,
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
// Component
// ---------------------------------------------------------------------------

export default function AdminUsersPage() {
	const router = useRouter();
	const { data: sessionData } = authClient.useSession();
	// biome-ignore lint/suspicious/noExplicitAny: better-auth session extended type
	const impersonatedBy = (sessionData?.session as any)?.impersonatedBy;

	const [users, setUsers] = useState<UserRow[]>([]);
	const [loading, setLoading] = useState(false);
	const [search, setSearch] = useState("");
	const [committedSearch, setCommittedSearch] = useState("");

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

	const [openRoleMenu, setOpenRoleMenu] = useState<string | null>(null);

	const loadUsers = useCallback(async (s: string) => {
		setLoading(true);
		try {
			const data = await fetchUsersAction(s || undefined);
			setUsers(data);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadUsers(committedSearch);
	}, [committedSearch, loadUsers]);

	async function handleBan() {
		if (!banTarget) {
			return;
		}
		const target = banTarget;
		setUsers((prev) =>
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
		} catch {
			loadUsers(committedSearch);
		}
	}

	async function handleUnban(userId: string) {
		setUsers((prev) =>
			prev.map((u) =>
				u.id === userId ? { ...u, banned: false, banReason: null } : u
			)
		);
		try {
			await unbanUserAction(userId);
		} catch {
			loadUsers(committedSearch);
		}
	}

	async function handleDelete() {
		if (!deleteTarget) {
			return;
		}
		const target = deleteTarget;
		setUsers((prev) => prev.filter((u) => u.id !== target.id));
		setDeleteTarget(null);
		try {
			await removeUserAction(target.id);
		} catch {
			loadUsers(committedSearch);
		}
	}

	async function handleSetRole(userId: string, role: string) {
		setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, role } : u)));
		setOpenRoleMenu(null);
		try {
			await setRoleAction(userId, role);
		} catch {
			loadUsers(committedSearch);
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
			loadUsers(committedSearch);
		} catch {
			// error silently — could add toast here
		}
	}

	async function handleOpenSessions(user: UserRow) {
		setSessionsTarget(user);
		setSessionsLoading(true);
		setSessions([]);
		try {
			const result = await listSessionsAction(user.id);
			setSessions(result);
		} finally {
			setSessionsLoading(false);
		}
	}

	async function handleRevokeSession(token: string) {
		await revokeSessionAction(token);
		setSessions((prev) => prev.filter((s) => s.token !== token));
	}

	async function handleRevokeAllSessions(userId: string) {
		try {
			await revokeAllSessionsAction(userId);
		} catch {
			// failed silently — could add toast here
		}
	}

	async function handleImpersonate(userId: string) {
		try {
			await authClient.admin.impersonateUser({ userId });
			router.refresh();
		} catch {
			// failed silently — user remains on page
		}
	}

	async function handleStopImpersonating() {
		try {
			await authClient.admin.stopImpersonating();
			router.refresh();
		} catch {
			// failed silently
		}
	}

	return (
		<div className="flex flex-col gap-4 p-4">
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
				<h1 className="font-medium text-foreground text-xl">Users</h1>
				<Button onClick={() => setCreateOpen(true)} size="sm">
					Create user
				</Button>
			</div>

			<div className="flex items-center gap-2">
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
					disabled={loading}
					onClick={() => setCommittedSearch(search)}
					size="sm"
					variant="outline"
				>
					<Search className="size-4" />
				</Button>
				<span className="ml-auto text-muted-foreground text-sm">
					{users.length} users
				</span>
			</div>

			<div className="overflow-x-auto rounded-md border border-foreground/10">
				<table className="w-full text-sm">
					<thead>
						<tr className="border-foreground/10 border-b text-foreground/50 text-xs">
							<th className="px-3 py-2 text-left font-medium">User</th>
							<th className="px-3 py-2 text-left font-medium">Name</th>
							<th className="px-3 py-2 text-left font-medium">Role</th>
							<th className="px-3 py-2 text-left font-medium">Banned</th>
							<th className="px-3 py-2 text-left font-medium">Joined</th>
							<th className="px-3 py-2 text-left font-medium">Actions</th>
						</tr>
					</thead>
					<tbody>
						{loading && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/40 text-sm"
									colSpan={6}
								>
									Loading…
								</td>
							</tr>
						)}
						{!loading && users.length === 0 && (
							<tr>
								<td
									className="px-3 py-8 text-center text-foreground/40 text-sm"
									colSpan={6}
								>
									No users found.
								</td>
							</tr>
						)}
						{users.map((user) => (
							<tr
								className="border-foreground/10 border-b last:border-0 hover:bg-foreground/3"
								key={user.id}
							>
								<td className="px-3 py-2">
									<div className="flex items-center gap-2">
										{/* biome-ignore lint/performance/noImgElement: admin page with dynamic external URLs */}
										<img
											alt={user.name || user.email}
											className="h-5 w-5 shrink-0 rounded-full object-cover"
											height={20}
											src={
												user.image ?? getDiceBearUrl(user.name || user.email)
											}
											width={20}
										/>
										<span className="max-w-[200px] truncate text-sm">
											{user.email}
										</span>
									</div>
								</td>
								<td className="px-3 py-2 text-foreground/70">{user.name}</td>
								<td className="px-3 py-2">
									<div className="relative">
										<button
											className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors hover:bg-foreground/10"
											onClick={() =>
												setOpenRoleMenu(
													openRoleMenu === user.id ? null : user.id
												)
											}
											type="button"
										>
											<ShieldIcon className="size-3" />
											{user.role}
										</button>
										{openRoleMenu === user.id && (
											<div className="absolute top-full left-0 z-10 mt-1 rounded-md border border-foreground/10 bg-background shadow-md">
												{(["user", "editor", "admin"] as const).map((r) => (
													<button
														className="flex w-full items-center px-3 py-1.5 text-xs hover:bg-foreground/5 disabled:opacity-50"
														disabled={user.role === r}
														key={r}
														onClick={() => handleSetRole(user.id, r)}
														type="button"
													>
														{r}
														{user.role === r && " ✓"}
													</button>
												))}
											</div>
										)}
									</div>
								</td>
								<td className="px-3 py-2">
									<span
										className={`font-medium text-xs ${user.banned ? "text-destructive" : "text-muted-foreground"}`}
									>
										{user.banned ? "yes" : "no"}
									</span>
								</td>
								<td className="px-3 py-2 text-muted-foreground text-xs">
									{new Date(user.createdAt).toLocaleDateString()}
								</td>
								<td className="px-3 py-2">
									<div className="flex items-center gap-1">
										{user.banned ? (
											<Button
												className="h-7 px-2 text-xs"
												onClick={() => handleUnban(user.id)}
												size="sm"
												variant="ghost"
											>
												<UserXIcon className="mr-1 size-3" />
												Unban
											</Button>
										) : (
											<Button
												className="h-7 px-2 text-xs"
												onClick={() => setBanTarget(user)}
												size="sm"
												variant="ghost"
											>
												<UserXIcon className="mr-1 size-3" />
												Ban
											</Button>
										)}
										<Button
											className="h-7 px-2 text-xs"
											onClick={() => handleRevokeAllSessions(user.id)}
											size="sm"
											variant="ghost"
										>
											<KeyRoundIcon className="mr-1 size-3" />
											Revoke sessions
										</Button>
										<Button
											className="h-7 px-2 text-xs"
											onClick={() => handleOpenSessions(user)}
											size="sm"
											variant="ghost"
										>
											<MonitorIcon className="mr-1 size-3" />
											Sessions
										</Button>
										<Button
											className="h-7 px-2 text-xs"
											onClick={() => handleImpersonate(user.id)}
											size="sm"
											variant="ghost"
										>
											<UserIcon className="mr-1 size-3" />
											Impersonate
										</Button>
										<Button
											className="h-7 px-2 text-destructive text-xs hover:text-destructive"
											onClick={() => setDeleteTarget(user)}
											size="sm"
											variant="ghost"
										>
											<TrashIcon className="mr-1 size-3" />
											Delete
										</Button>
									</div>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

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

			{openRoleMenu && (
				<button
					aria-label="Close menu"
					className="fixed inset-0 z-0"
					onClick={() => setOpenRoleMenu(null)}
					type="button"
				/>
			)}
		</div>
	);
}
