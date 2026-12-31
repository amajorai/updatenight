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
import { Textarea } from "@updatenight/ui/components/textarea";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	type CreateUserInput,
	type SessionRow,
	USER_ROLES,
	type UserRow,
} from "@updatenight/ui/lib/admin/users";
import {
	type Dispatch,
	type FormEvent,
	type SetStateAction,
	useState,
} from "react";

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
						The account of <strong>{deleteTarget?.email}</strong> and everything
						only this member made are deleted for good. A plan that renews ends
						at once. This cannot be undone.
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

/** The shortest and longest reason the API takes for a reset. */
const RESET_REASON_MIN = 3;
const RESET_REASON_MAX = 500;

interface ResetTwoStepDialogProps {
	/** Resolves to whether the reset worked; the dialog closes only then. */
	handleReset: (user: UserRow, reason: string) => Promise<boolean>;
	resetTarget: UserRow | null;
	setResetTarget: Setter<UserRow | null>;
}

/** Takes the two-step sign-in off an account whose person lost their device. */
export function ResetTwoStepDialog({
	handleReset,
	resetTarget,
	setResetTarget,
}: ResetTwoStepDialogProps) {
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const given = reason.trim();

	function close() {
		setResetTarget(null);
		setReason("");
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!resetTarget || busy || given.length < RESET_REASON_MIN) {
			return;
		}
		setBusy(true);
		try {
			if (await handleReset(resetTarget, given)) {
				close();
			}
		} finally {
			setBusy(false);
		}
	}

	return (
		<Credenza
			onOpenChange={(o) => !(o || busy) && close()}
			open={!!resetTarget}
		>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Reset two-step sign-in</CredenzaTitle>
					<CredenzaDescription>
						{resetTarget?.email} loses their authenticator app, passkeys and
						recovery codes, and is signed out everywhere. Check first that it is
						really them who asks.
					</CredenzaDescription>
				</CredenzaHeader>
				<form className="space-y-1" id="reset-two-step" onSubmit={submit}>
					<Label htmlFor="reset-two-step-reason">Reason</Label>
					<Textarea
						id="reset-two-step-reason"
						maxLength={RESET_REASON_MAX}
						onChange={(e) => setReason(e.target.value)}
						placeholder="Lost their phone, checked on a call"
						required
						value={reason}
					/>
					<p className="text-foreground/60 text-xs">
						It is kept in the log with your name.
					</p>
				</form>
				<CredenzaFooter>
					<Button disabled={busy} onClick={close} variant="secondary">
						Cancel
					</Button>
					<Button
						disabled={busy || given.length < RESET_REASON_MIN}
						form="reset-two-step"
						type="submit"
						variant="destructive"
					>
						Reset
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
						<p className="text-center text-foreground/60 text-sm">Loading…</p>
					)}
					{!sessionsLoading && sessions.length === 0 && (
						<p className="text-center text-foreground/60 text-sm">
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
								<p className="text-foreground/60 text-xs">
									{s.ipAddress ?? "Unknown IP"} ·{" "}
									<LocalTime format="dateTime" value={s.createdAt} />
								</p>
								<p className="text-foreground/60 text-xs">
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
					<div className="space-y-1.5">
						<Label htmlFor="create-user-email">Email</Label>
						<Input
							autoComplete="off"
							id="create-user-email"
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, email: e.target.value }))
							}
							type="email"
							value={createForm.email}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="create-user-name">Full name</Label>
						<Input
							autoComplete="off"
							id="create-user-name"
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, name: e.target.value }))
							}
							value={createForm.name}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="create-user-password">Password</Label>
						<Input
							autoComplete="new-password"
							id="create-user-password"
							onChange={(e) =>
								setCreateForm((f) => ({ ...f, password: e.target.value }))
							}
							type="password"
							value={createForm.password}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="create-user-role">Role</Label>
						<NativeSelect
							className="w-full"
							id="create-user-role"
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
