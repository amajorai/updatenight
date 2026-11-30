import { useQuery } from "@tanstack/react-query";
import { Button } from "@updatenight/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@updatenight/ui/components/dialog";
import { fetchEntryUpdateRequests, resolveUpdateRequest } from "@/routes/admin.entries";
import { formatEntryDate, REASON_LABELS } from "./entries-shared";

export interface UpdateRequestsDialogProps {
	entryId: string;
	entryName: string;
	open: boolean;
	onClose: () => void;
	onResolved: () => void;
}

export function UpdateRequestsDialog({ entryId, entryName, open, onClose, onResolved }: UpdateRequestsDialogProps) {
	const { data: requests = [], refetch } = useQuery({
		queryKey: ["admin", "update-requests", entryId],
		queryFn: () => fetchEntryUpdateRequests({ data: { entryId } }),
		enabled: open,
	});

	async function handleResolve(id: string, status: "resolved" | "dismissed") {
		await resolveUpdateRequest({ data: { id, status } });
		refetch();
		onResolved();
	}

	return (
		<Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
			<DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Update requests — {entryName}</DialogTitle>
				</DialogHeader>
				{requests.length === 0 ? (
					<p className="py-4 text-center text-sm text-muted-foreground">No update requests for this entry.</p>
				) : (
					<div className="space-y-3">
						{requests.map((req) => (
							<div key={req._id} className="rounded-md border border-foreground/10 p-3 space-y-2">
								<div className="flex items-center justify-between gap-2">
									<span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${req.status === "pending" ? "bg-amber-500/15 text-amber-500" : req.status === "resolved" ? "bg-emerald-500/15 text-emerald-500" : "bg-foreground/10 text-muted-foreground"}`}>
										{req.status}
									</span>
					<span className="text-xs text-muted-foreground">
						{formatEntryDate(req.createdAt)}
					</span>
								</div>
								{req.reasons.length > 0 && (
									<div className="flex flex-wrap gap-1">
										{req.reasons.map((r) => (
											<span key={r} className="rounded bg-foreground/8 px-1.5 py-0.5 text-xs text-foreground/70">
												{REASON_LABELS[r] ?? r}
											</span>
										))}
									</div>
								)}
								{req.comment && (
									<p className="text-sm text-foreground/70 leading-relaxed">{req.comment}</p>
								)}
								{req.status === "pending" && (
									<div className="flex gap-2 pt-1">
										<Button onClick={() => handleResolve(req._id, "resolved")} size="sm" variant="outline">
											Mark resolved
										</Button>
										<Button onClick={() => handleResolve(req._id, "dismissed")} size="sm" variant="ghost">
											Dismiss
										</Button>
									</div>
								)}
							</div>
						))}
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
