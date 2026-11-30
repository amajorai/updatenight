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
import type * as React from "react";
import type { SessionRow, UserRow } from "./users-types";

type Setter<T> = React.Dispatch<React.SetStateAction<T>>;

export function BanUserDialog({
	banTarget,
	setBanTarget,
	banReason,
	setBanReason,
	banDays,
	setBanDays,
	handleBan,
}: {
	banTarget: UserRow | null;
	setBanTarget: Setter<UserRow | null>;
	banReason: string;
	setBanReason: Setter<string>;
	banDays: string;
	setBanDays: Setter<string>;
	handleBan: () => Promise<void>;
}) {
	return (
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
	);
}

export function DeleteUserDialog({
	deleteTarget,
	setDeleteTarget,
	handleDelete,
}: {
	deleteTarget: UserRow | null;
	setDeleteTarget: Setter<UserRow | null>;
	handleDelete: () => Promise<void>;
}) {
	return (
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
	);
}

export function SessionsDialog({
	sessionsTarget,
	setSessionsTarget,
	sessions,
	sessionsLoading,
	handleRevokeSession,
}: {
	sessionsTarget: UserRow | null;
	setSessionsTarget: Setter<UserRow | null>;
	sessions: SessionRow[];
	sessionsLoading: boolean;
	handleRevokeSession: (token: string) => Promise<void>;
}) {
	return (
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
	);
}

export function CreateUserDialog({
	createOpen,
	setCreateOpen,
	createForm,
	setCreateForm,
	handleCreateUser,
}: {
	createOpen: boolean;
	setCreateOpen: Setter<boolean>;
	createForm: { email: string; password: string; name: string; role: string };
	setCreateForm: Setter<{ email: string; password: string; name: string; role: string }>;
	handleCreateUser: () => Promise<void>;
}) {
	return (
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
	);
}
