"use client";

import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { useEffect, useState } from "react";
import type { UpdateRequestRow } from "./actions";
import {
	fetchEntryUpdateRequestsAction,
	resolveUpdateRequestAction,
} from "./actions";
import { REASON_LABELS } from "./entries-helpers";

// ---------------------------------------------------------------------------
// UpdateRequestsDialog
// ---------------------------------------------------------------------------

export interface UpdateRequestsDialogProps {
	entryId: string;
	entryName: string;
	onClose: () => void;
	onResolved: () => void;
	open: boolean;
}

export function getStatusClass(status: string): string {
	if (status === "pending") {
		return "bg-amber-500/15 text-amber-500";
	}
	if (status === "resolved") {
		return "bg-emerald-500/15 text-emerald-500";
	}
	return "bg-foreground/10 text-muted-foreground";
}

export function UpdateRequestsDialog({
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
		fetchEntryUpdateRequestsAction(entryId).then(setRequests);
	}, [open, entryId]);

	async function handleResolve(id: string, status: "resolved" | "dismissed") {
		await resolveUpdateRequestAction(id, status);
		const updated = await fetchEntryUpdateRequestsAction(entryId);
		setRequests(updated);
		onResolved();
	}

	return (
		<Dialog
			onOpenChange={(next) => {
				if (!next) {
					onClose();
				}
			}}
			open={open}
		>
			<DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Update requests for {entryName}</DialogTitle>
				</DialogHeader>
				{requests.length === 0 ? (
					<p className="py-4 text-center text-muted-foreground text-sm">
						No update requests for this entry.
					</p>
				) : (
					<div className="space-y-3">
						{requests.map((req) => (
							<div
								className="space-y-2 rounded-md border border-foreground/10 p-3"
								key={req._id}
							>
								<div className="flex items-center justify-between gap-2">
									<span
										className={`rounded-full px-1.5 py-0.5 font-medium text-xs ${getStatusClass(req.status)}`}
									>
										{req.status}
									</span>
									<span className="text-muted-foreground text-xs">
										{new Date(req.createdAt).toLocaleDateString()}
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
											variant="outline"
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
				<DialogFooter>
					<Button onClick={onClose} type="button" variant="ghost">
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
