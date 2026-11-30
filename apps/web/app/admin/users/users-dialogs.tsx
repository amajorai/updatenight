"use client";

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
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import type { Dispatch, SetStateAction } from "react";
import type { SessionRow, UserRow } from "./users-types";

type Setter<T> = Dispatch<SetStateAction<T>>;

interface BanUserDialogProps {
	banDays: string;
	banReason: string;
	banTarget: UserRow | null;
	handleBan: () => Promise<void>;
	setBanDays: Setter<string>;
	setBanReason: Setter<string>;
	setBanTarget: Setter<UserRow | null>;
}

export function BanUserDialog({
	banDays,
	banReason,
	banTarget,
	handleBan,
	setBanDays,
	setBanReason,
	setBanTarget,
}: BanUserDialogProps) {
	return (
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
	);
}

interface DeleteUserDialogProps {
	deleteTarget: UserRow | null;
	handleDelete: () => Promise<void>;
	setDeleteTarget: Setter<UserRow | null>;
}

export function DeleteUserDialog({
	deleteTarget,
	handleDelete,
	setDeleteTarget,
}: DeleteUserDialogProps) {
	return (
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
	);
}

interface SessionsDialogProps {
	handleRevokeSession: (token: string) => Promise<void>;
	sessions: SessionRow[];
	sessionsLoading: boolean;
	sessionsTarget: UserRow | null;
	setSessionsTarget: Setter<UserRow | null>;
}

export function SessionsDialog({
	handleRevokeSession,
	sessions,
	sessionsLoading,
	sessionsTarget,
	setSessionsTarget,
}: SessionsDialogProps) {
	return (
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
	);
}

interface CreateUserForm {
	email: string;
	name: string;
	password: string;
	role: string;
}

interface CreateUserDialogProps {
	createForm: CreateUserForm;
	createOpen: boolean;
	handleCreateUser: () => Promise<void>;
	setCreateForm: Setter<CreateUserForm>;
	setCreateOpen: Setter<boolean>;
}

export function CreateUserDialog({
	createForm,
	createOpen,
	handleCreateUser,
	setCreateForm,
	setCreateOpen,
}: CreateUserDialogProps) {
	return (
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
					<NativeSelect
						aria-label="Role"
						className="w-full"
						onChange={(e) =>
							setCreateForm((f) => ({ ...f, role: e.target.value }))
						}
						value={createForm.role}
					>
						<NativeSelectOption value="user">user</NativeSelectOption>
						<NativeSelectOption value="editor">editor</NativeSelectOption>
						<NativeSelectOption value="admin">admin</NativeSelectOption>
					</NativeSelect>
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
	);
}
