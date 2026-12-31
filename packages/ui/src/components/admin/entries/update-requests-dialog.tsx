"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Credenza,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@updatenight/ui/components/credenza";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	REASON_LABELS,
	type UpdateRequestResolution,
	type UpdateRequestRow,
} from "@updatenight/ui/lib/admin/entries";
import { useEffect, useState } from "react";

/** The app's reads and writes for the update requests of one entry. */
export interface UpdateRequestsApi {
	list: (entryId: string) => Promise<UpdateRequestRow[]>;
	resolve: (id: string, status: UpdateRequestResolution) => Promise<unknown>;
}

export interface UpdateRequestsDialogProps {
	api: UpdateRequestsApi;
	entryId: string;
	entryName: string;
	onClose: () => void;
	onResolved: () => void;
	open: boolean;
}

function getStatusClass(status: string): string {
	if (status === "pending") {
		return "bg-amber-500/15 text-amber-800 dark:text-amber-400";
	}
	if (status === "resolved") {
		return "bg-emerald-500/15 text-emerald-800 dark:text-emerald-400";
	}
	return "bg-foreground/10 text-muted-foreground";
}

export function UpdateRequestsDialog({
	api,
	entryId,
	entryName,
	open,
	onClose,
	onResolved,
}: UpdateRequestsDialogProps) {
	const [requests, setRequests] = useState<UpdateRequestRow[]>([]);

	useEffect(() => {
		if (!open) {
			return;
		}
		api.list(entryId).then(setRequests);
	}, [api, open, entryId]);

	async function handleResolve(id: string, status: UpdateRequestResolution) {
		await api.resolve(id, status);
		const updated = await api.list(entryId);
		setRequests(updated);
		onResolved();
	}

	return (
		<Credenza
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<CredenzaContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
				<CredenzaHeader>
					<CredenzaTitle>Update requests for {entryName}</CredenzaTitle>
				</CredenzaHeader>
				{requests.length === 0 ? (
					<p className="py-4 text-center text-muted-foreground text-sm">
						No update requests for this entry.
					</p>
				) : (
					<div className="space-y-3">
						{requests.map((req) => (
							<div
								className="space-y-2 rounded-xl bg-foreground/[0.04] p-3"
								key={req._id}
							>
								<div className="flex items-center justify-between gap-2">
									<span
										className={`rounded-full px-1.5 py-0.5 font-medium text-xs ${getStatusClass(req.status)}`}
									>
										{req.status}
									</span>
									<span className="text-muted-foreground text-xs">
										<LocalTime format="date" value={req.createdAt} />
									</span>
								</div>
								{req.reasons.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{req.reasons.map((r) => (
											<span
												className="rounded bg-foreground/8 px-1.5 py-0.5 text-foreground/70 text-xs"
												key={r}
											>
												{REASON_LABELS[r] ?? r}
											</span>
										))}
									</div>
								)}
								{req.comment && (
									<p className="text-foreground/70 text-sm leading-relaxed">
										{req.comment}
									</p>
								)}
								{req.status === "pending" && (
									<div className="flex gap-2 pt-1">
										<Button
											onClick={() => handleResolve(req._id, "resolved")}
											size="xs"
											type="button"
											variant="secondary"
										>
											Mark resolved
										</Button>
										<Button
											onClick={() => handleResolve(req._id, "dismissed")}
											size="xs"
											type="button"
											variant="ghost"
										>
											Dismiss
										</Button>
									</div>
								)}
							</div>
						))}
					</div>
				)}
				<CredenzaFooter>
					<Button onClick={onClose} type="button" variant="ghost">
						Close
					</Button>
				</CredenzaFooter>
			</CredenzaContent>
		</Credenza>
	);
}
