"use client";

import { AdminPanel } from "@updatenight/ui/components/admin/admin-page";
import { Badge } from "@updatenight/ui/components/badge";
import { Button } from "@updatenight/ui/components/button";
import { Input } from "@updatenight/ui/components/input";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@updatenight/ui/components/input-group";
import { Label } from "@updatenight/ui/components/label";
import { type FormEvent, useId, useState } from "react";
import type { AdminMailRow } from "./actions";

function Status({ verified }: { verified: boolean | null }) {
	if (verified === true) {
		return (
			<Badge className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300">
				Verified
			</Badge>
		);
	}
	if (verified === false) {
		return (
			<Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-200">
				Waiting for verification
			</Badge>
		);
	}
	return (
		<Badge className="bg-foreground/10 text-foreground/70">Not checked</Badge>
	);
}

export function MailForm({
	busy,
	domain,
	error,
	onCancel,
	onSave,
	row,
}: {
	busy: boolean;
	domain: string;
	error: string | null;
	onCancel?: () => void;
	onSave: (handle: string, destination: string) => void;
	row: AdminMailRow;
}) {
	const id = useId();
	const [handle, setHandle] = useState(row.handle ?? "");
	const [destination, setDestination] = useState(row.destination ?? "");

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		onSave(handle, destination);
	};

	return (
		<form className="flex flex-col gap-4" onSubmit={submit}>
			<div className="grid gap-4 sm:grid-cols-2">
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-handle`}>Address</Label>
					<InputGroup>
						<InputGroupInput
							aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
							aria-invalid={error ? true : undefined}
							autoCapitalize="none"
							autoComplete="off"
							id={`${id}-handle`}
							maxLength={32}
							onChange={(event) => setHandle(event.target.value)}
							placeholder="yourname"
							required
							spellCheck={false}
							value={handle}
						/>
						<InputGroupAddon align="inline-end">@{domain}</InputGroupAddon>
					</InputGroup>
					<p className="text-foreground/60 text-xs" id={`${id}-hint`}>
						Letters, digits, dots, hyphens and underscores.
					</p>
				</div>
				<div className="flex min-w-0 flex-col gap-2">
					<Label htmlFor={`${id}-destination`}>Forward to</Label>
					<Input
						aria-describedby={`${id}-inbox-hint${error ? ` ${id}-error` : ""}`}
						aria-invalid={error ? true : undefined}
						autoComplete="email"
						id={`${id}-destination`}
						maxLength={90}
						onChange={(event) => setDestination(event.target.value)}
						placeholder="you@gmail.com"
						required
						type="email"
						value={destination}
					/>
					<p className="text-foreground/60 text-xs" id={`${id}-inbox-hint`}>
						Cloudflare mails this inbox a link to confirm it.
					</p>
				</div>
			</div>
			{error && (
				<p className="text-destructive text-sm" id={`${id}-error`} role="alert">
					{error}
				</p>
			)}
			<div className="flex flex-wrap gap-2">
				<Button disabled={busy} size="sm" type="submit">
					{busy ? "Saving" : "Save address"}
				</Button>
				{onCancel && (
					<Button
						disabled={busy}
						onClick={onCancel}
						size="sm"
						type="button"
						variant="ghost"
					>
						Cancel
					</Button>
				)}
			</div>
		</form>
	);
}

export function MailRowPanel({
	busy,
	domain,
	editing,
	error,
	isViewer,
	onCancel,
	onEdit,
	onRemove,
	onSave,
	row,
}: {
	busy: boolean;
	domain: string;
	editing: boolean;
	error: string | null;
	isViewer: boolean;
	onCancel: () => void;
	onEdit: () => void;
	onRemove: () => void;
	onSave: (handle: string, destination: string) => void;
	row: AdminMailRow;
}) {
	// The viewer's own empty row opens on the form; nothing else to do there.
	const showForm = row.canEdit && (editing || (isViewer && !row.address));

	return (
		<AdminPanel className="flex flex-col gap-5">
			<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
				<div className="min-w-0">
					<p className="truncate font-medium text-[17px] text-foreground">
						{row.name || row.email}
						{isViewer && (
							<span className="ml-2 font-normal text-foreground/60 text-sm">
								You
							</span>
						)}
					</p>
					<p className="truncate text-foreground/60 text-sm">{row.email}</p>
				</div>
				{row.address && !editing && <Status verified={row.verified} />}
			</div>

			{showForm ? (
				<MailForm
					busy={busy}
					domain={domain}
					error={error}
					onCancel={row.address || !isViewer ? onCancel : undefined}
					onSave={onSave}
					row={row}
				/>
			) : (
				<MailSummary
					busy={busy}
					error={error}
					onEdit={onEdit}
					onRemove={onRemove}
					row={row}
				/>
			)}
		</AdminPanel>
	);
}

function MailSummary({
	busy,
	error,
	onEdit,
	onRemove,
	row,
}: {
	busy: boolean;
	error: string | null;
	onEdit: () => void;
	onRemove: () => void;
	row: AdminMailRow;
}) {
	if (!row.address) {
		return (
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-foreground/60 text-sm">No address yet.</p>
				{row.canEdit && (
					<Button onClick={onEdit} size="sm" variant="secondary">
						Set address
					</Button>
				)}
			</div>
		);
	}
	return (
		<div className="flex flex-col gap-4">
			<dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
				<div className="min-w-0">
					<dt className="text-foreground/60">Address</dt>
					<dd className="truncate font-medium text-[16px] text-foreground">
						{row.address}
					</dd>
				</div>
				<div className="min-w-0">
					<dt className="text-foreground/60">Forwards to</dt>
					<dd className="truncate text-[16px] text-foreground">
						{row.destination}
					</dd>
				</div>
			</dl>
			{row.verified === false && (
				<p className="text-foreground/70 text-sm">
					Mail is not forwarded yet. Open the link Cloudflare sent to{" "}
					{row.destination}, then check again.
				</p>
			)}
			{error && (
				<p className="text-destructive text-sm" role="alert">
					{error}
				</p>
			)}
			{row.canEdit && (
				<div className="flex flex-wrap gap-2">
					<Button
						aria-label={`Change ${row.address}`}
						disabled={busy}
						onClick={onEdit}
						size="sm"
						variant="secondary"
					>
						Change
					</Button>
					<Button
						aria-label={`Remove ${row.address}`}
						disabled={busy}
						onClick={onRemove}
						size="sm"
						variant="ghost"
					>
						Remove
					</Button>
				</div>
			)}
		</div>
	);
}
