"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaDescription,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { Input } from "@updatenight/ui/components/input";
import { Label } from "@updatenight/ui/components/label";
import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	type CreateUserInput,
	type SessionRow,
	USER_ROLES,
	type UserRow,
} from "@updatenight/ui/lib/admin/users";
import type { Dispatch, SetStateAction } from "react";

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
		<Credenza onOpenChange={(o) => !o && setBanTarget(null)} open={!!banTarget}>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Ban user</CredenzaTitle>
					<CredenzaDescription>
						{banTarget?.email} will be banned and their sessions revoked.
					</CredenzaDescription>
				</CredenzaHeader>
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
				<CredenzaFooter>
					<Button onClick={() => setBanTarget(null)} variant="secondary">
						Cancel
					</Button>
					<Button onClick={handleBan} variant="destructive">
						Ban user
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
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
		<Credenza
			onOpenChange={(o) => !o && setDeleteTarget(null)}
			open={!!deleteTarget}
		>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Delete user</CredenzaTitle>
					<CredenzaDescription>
						Permanently delete <strong>{deleteTarget?.email}</strong>? This
						cannot be undone.
					</CredenzaDescription>
				</CredenzaHeader>
				<CredenzaFooter>
					<Button onClick={() => setDeleteTarget(null)} variant="secondary">
						Cancel
					</Button>
					<Button onClick={handleDelete} variant="destructive">
						Delete
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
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
		<Credenza
			onOpenChange={(o) => !o && setSessionsTarget(null)}
			open={!!sessionsTarget}
		>
			<CredenzaContent className="max-w-xl">
				<CredenzaHeader>
					<CredenzaTitle>Sessions</CredenzaTitle>
					<CredenzaDescription>{sessionsTarget?.email}</CredenzaDescription>
				</CredenzaHeader>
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
							className="flex items-start justify-between gap-2 rounded-xl bg-foreground/[0.04] p-3 text-sm"
							key={s.id}
						>
							<div className="min-w-0 space-y-0.5">
								<p className="truncate text-foreground/60 text-xs">
									{s.userAgent ?? "Unknown client"}
								</p>
								<p className="text-foreground/40 text-xs">
									{s.ipAddress ?? "Unknown IP"} ·{" "}
									<LocalTime format="dateTime" value={s.createdAt} />
								</p>
								<p className="text-foreground/40 text-xs">
									Expires <LocalTime format="dateTime" value={s.expiresAt} />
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
				<CredenzaFooter>
					<Button onClick={() => setSessionsTarget(null)} variant="secondary">
						Close
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}

interface CreateUserDialogProps {
	createForm: CreateUserInput;
	createOpen: boolean;
	handleCreateUser: () => Promise<void>;
	setCreateForm: Setter<CreateUserInput>;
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
		<Credenza onOpenChange={setCreateOpen} open={createOpen}>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Create user</CredenzaTitle>
					<CredenzaDescription>
						Create a new user with email and password.
					</CredenzaDescription>
				</CredenzaHeader>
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
						{USER_ROLES.map((role) => (
							<NativeSelectOption key={role} value={role}>
								{role}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				<CredenzaFooter>
					<Button onClick={() => setCreateOpen(false)} variant="secondary">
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
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
