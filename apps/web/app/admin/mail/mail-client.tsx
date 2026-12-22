"use client";

import {
	AdminNotice,
	AdminPage,
	AdminPageHeader,
} from "@updatenight/ui/components/admin/admin-page";
import { Button } from "@updatenight/ui/components/button";
import { useConfirm } from "@updatenight/ui/components/confirm-dialog";
import { useState } from "react";
import { toast } from "sonner";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	type AdminMailLoad,
	type AdminMailRow,
	fetchAdminMailAction,
	removeAdminMailAction,
	saveAdminMailAction,
} from "./actions";
import { MailRowPanel } from "./mail-row";

// The API may ask for a second step before it does these.
const guarded = guardActions({
	fetchAdminMailAction,
	removeAdminMailAction,
	saveAdminMailAction,
});

export function AdminMailPage({ initial }: { initial: AdminMailLoad }) {
	const [load, setLoad] = useState(initial);
	const [editing, setEditing] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [checking, setChecking] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const { confirm, dialog: confirmDialog } = useConfirm();

	const reload = async () => {
		const fresh = await guarded.fetchAdminMailAction();
		if (fresh.state === "ready") {
			setLoad(fresh);
		} else {
			toast.error("The addresses could not be loaded.");
		}
	};

	const checkAgain = async () => {
		setChecking(true);
		try {
			await reload();
		} finally {
			setChecking(false);
		}
	};

	const setError = (userId: string, error: string | null) =>
		setErrors((current) => {
			const { [userId]: _dropped, ...rest } = current;
			return error ? { ...rest, [userId]: error } : rest;
		});

	const save = async (
		row: AdminMailRow,
		handle: string,
		destination: string
	) => {
		setBusy(row.userId);
		setError(row.userId, null);
		try {
			const result = await guarded.saveAdminMailAction(
				row.userId,
				handle,
				destination
			);
			if (result.ok) {
				setEditing(null);
				toast.success("Address saved.");
				await reload();
			} else {
				setError(row.userId, result.error ?? "The address was not saved.");
			}
		} catch {
			setError(row.userId, "The address was not saved.");
		} finally {
			setBusy(null);
		}
	};

	const remove = async (row: AdminMailRow) => {
		const confirmed = await confirm({
			title: `Remove ${row.address}?`,
			description:
				"Mail to this address stops being forwarded. The forwarding inbox stays on the Cloudflare account.",
			actionLabel: "Remove address",
			destructive: true,
		});
		if (!confirmed) {
			return;
		}
		setBusy(row.userId);
		setError(row.userId, null);
		try {
			const result = await guarded.removeAdminMailAction(row.userId);
			if (result.ok) {
				toast.success("Address removed.");
				await reload();
			} else {
				setError(row.userId, result.error ?? "The address was not removed.");
			}
		} catch {
			setError(row.userId, "The address was not removed.");
		} finally {
			setBusy(null);
		}
	};

	if (load.state !== "ready") {
		return (
			<AdminPage width="narrow">
				<AdminPageHeader title="Mail addresses" />
				<AdminNotice
					action={
						<button onClick={checkAgain} type="button">
							Try again
						</button>
					}
				>
					The addresses could not be loaded.
				</AdminNotice>
			</AdminPage>
		);
	}

	const { list } = load;
	const subtitle = list.isOwner
		? `Each admin gets an address at ${list.domain}, forwarded to their own inbox. You can set the address of every admin.`
		: `Get an address at ${list.domain}, forwarded to your own inbox.`;

	return (
		<AdminPage width="narrow">
			<AdminPageHeader
				actions={
					<Button
						disabled={checking}
						onClick={checkAgain}
						size="sm"
						variant="secondary"
					>
						{checking ? "Checking" : "Check again"}
					</Button>
				}
				subtitle={subtitle}
				title="Mail addresses"
			/>
			{!list.cloudflareOk && (
				<AdminNotice tone="warning">
					Cloudflare did not answer, so the verified state is not shown. Check
					again in a moment.
				</AdminNotice>
			)}
			{list.rows.length === 0 && (
				<AdminNotice tone="warning">
					Your account is not listed as an admin, so it cannot have an address.
				</AdminNotice>
			)}
			<div className="flex flex-col gap-4">
				{list.rows.map((row) => (
					<MailRowPanel
						busy={busy === row.userId}
						domain={list.domain}
						editing={editing === row.userId}
						error={errors[row.userId] ?? null}
						isViewer={row.userId === list.viewerId}
						key={row.userId}
						onCancel={() => {
							setEditing(null);
							setError(row.userId, null);
						}}
						onEdit={() => {
							setEditing(row.userId);
							setError(row.userId, null);
						}}
						onRemove={() => remove(row)}
						onSave={(handle, destination) => save(row, handle, destination)}
						row={row}
					/>
				))}
			</div>
			<p className="text-foreground/55 text-sm">
				Only incoming mail is forwarded. Replies go out from the inbox that
				receives them.
			</p>
			{confirmDialog}
		</AdminPage>
	);
}
